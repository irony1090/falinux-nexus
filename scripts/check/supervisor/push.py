#!/usr/bin/env python3
# supervisor 웹 푸시 서버 API 확인 — 기준 = 약속 문서 obsidian-vault/REF-web-push-api.md (결정·배경 = REF-web-push.md)
# 임시 DB(nexus_pushchk_tmp)·supervisor 5051·가짜 푸시 서버 5053(push_fake.py)을 혼자 띄워 항목별 PASS/FAIL을 내고 끝나면 지운다. worker는 안 쓴다
# 격리 환경·계정·손님 도우미는 zones.py·invites.py를 import한다(zones.py·invites.py·links.py·api-run.sh와 동시에 돌리지 않는다: 5051 공유)
# 실행: python3 scripts/check/supervisor/push.py   (필요: docker postgres15, go, python websockets·cryptography — cryptography가 없으면 복호·서명 항목은 SKIP)
# 환경변수: ONLY=keys,send,allow,prefs,sub,owner,inbox,guest,signal,targets,limit,members(골라 실행)  SUPERVISOR_BIN(빌드 건너뜀)  KEEP=1  SETUP_ONLY=1(환경·-vapid만)
#          LIMIT_WAIT=1(분당 제한이 1분 뒤 풀리는지까지 — 70초 더 걸림)
# 계정: A = 탁자 주인(첫 회원 = 관리자) · B·C = 같은 구역 z1 · D = 다른 구역 z2 · X = 어느 구역에도 없는 회원 · G = 링크로 들어온 손님
# 값(한계 숫자)은 서버 상수를 읽지 않고 이 파일에 직접 적었다. 문서에 없는 동작을 가정한 항목은 "(약속 밖)" 표시 + 끝의 NOTE
# 푸시 전송은 응답 뒤에 따로 나가므로 가짜 서버 확인은 최대 3초(0.05초 간격) 기다리며 본다. 한계가 있는 시험은 함수마다 supervisor를 다시 띄워 횟수 제한을 비운다(fresh)
import hashlib, json, os, re, secrets, shutil, signal, subprocess, sys, tempfile, time, traceback, urllib.error, urllib.request
from pathlib import Path
from types import SimpleNamespace

for _k in [k for k in os.environ if k.startswith("CLAUDE")]:  # 띄우는 프로세스(go·docker·supervisor)에 안 넘어가게
    del os.environ[_k]
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import invites as I  # noqa: E402
import push_fake as F  # noqa: E402
import zones as Z  # noqa: E402
from zones import D, E, L, chk, note, ok, psql, skip, uniq, wait_until  # noqa: E402

DB = "nexus_pushchk_tmp"
Z.DB = DB
Z.psql.__defaults__ = (DB,)  # psql(sql, db=DB)의 기본값은 정의 때 굳으므로 같이 바꾼다(E.prepare·cleanup·make_user가 이 DB를 보게)
Z.UA = "pushchk/1.0"

# ---- 약속 문서의 값 ----
FAKE_PORT = 5053
SUBJECT = "mailto:pushchk@check.test"
KEY_MAX, KEY_NAME_MAX = 16, 40  # 사람마다 송신 키 개수 · 이름 길이
TITLE_MAX, BODY_MAX, LINK_MAX, TO_MAX = 80, 2000, 512, 20
RATE_MIN = 30  # 보내는 사람마다 분당(시간당 600은 분당에 막혀 못 채움)
SIZE_DEF, SIZE_MAX = 30, 100
SUB_MAX = 20  # 사람마다 구독 개수(메인 알림 12-09)
PUSH_JSON_MAX, TTL = 3000, "86400"
GHOST = "nxp_" + "0" * 32  # 없는 수신 공개키
# ---- 응답 모양 ----
CFG_KEYS = {"vapidPublicKey", "pushKey", "pushOn", "mutedZones", "unread"}
ITEM_KEYS = {"id", "name", "createdAt", "lastUsedAt"}
KEY_RESP = ITEM_KEYS | {"key"}
HIDDEN = {"key", "keyHash", "key_hash", "hash"}
INBOX_KEYS = {"id", "senderName", "title", "body", "link", "readAt", "createdAt"}
TARGET_KEYS = {"pushKey", "nickname", "self", "zones"}
PUSH_KEYS = {"id", "title", "body", "link", "sender"}
SIG = "PUSH:CHANGE"
OMIT = object()

FAKE = F.Fake(FAKE_PORT)
SK = {}  # 계정 글자 -> (id, 송신 키 원문) — fresh()가 비우고 필요할 때 만든다
PK = {"없는키": GHOST}  # 글자 -> 수신 공개키
LET = {GHOST: "없는키"}  # 수신 공개키 -> 글자
ALL_KEYS = []  # 시험 중 만든 송신 키 원문(끝에 supervisor 로그에 새지 않았는지 본다)
V = {"pub": "", "priv": ""}
BASE_ENV = [""]


# ============================================================ 도우미
def U(k):
    return E.U[k]


def cfg(c):
    return c.call("GET", "/push/config")


def bcall(key, method, path, body=None, raw=None, auth=None):
    # 세션 쿠키 없이 부르는 요청(송신 키). auth = Authorization 헤더 원문(key 대신). 5xx는 Z.SERVER_ERRORS에 모은다
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(Z.API + path, data=data, method=method)
    req.add_header("User-Agent", Z.UA)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if auth is not None:
        req.add_header("Authorization", auth)
    elif key:
        req.add_header("Authorization", "Bearer " + key)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            code, buf = r.status, r.read()
    except urllib.error.HTTPError as e:
        code, buf = e.code, e.read()
    except Exception as e:
        return 0, str(e)
    if code >= 500:
        Z.SERVER_ERRORS.append((method, path, code, buf[:120].decode(errors="replace")))
    try:
        return code, (json.loads(buf) if buf else None)
    except ValueError:
        return code, buf.decode(errors="replace")


def mk(k, name=None):
    s, b = U(k).call("POST", "/push/send-keys", {"name": name or uniq("k")})
    b = D(b)
    assert ok(s) and b.get("key"), ("송신 키 만들기", k, s, sorted(b))
    ALL_KEYS.append(b["key"])
    return b["id"], b["key"]


def skey(k):
    if k not in SK:
        SK[k] = mk(k, "기본")
    return SK[k][1]


def skid(k):
    skey(k)
    return SK[k][0]


def snd(frm, to=OMIT, title="제목", key=None, **kw):
    # frm 계정의 송신 키로 POST /push/send. to = 계정 글자·공개키 목록. kw = body·link 등(OMIT = 칸 빼기)
    payload = {}
    if title is not OMIT:
        payload["title"] = title
    if to is not OMIT:
        payload["to"] = [PK.get(t, t) if isinstance(t, str) else t for t in to] if isinstance(to, (list, tuple)) else to
    for k, v in kw.items():
        if v is not OMIT:
            payload[k] = v
    s, b = bcall(key or skey(frm), "POST", "/push/send", payload)
    bd = D(b)
    sent, rej = bd.get("sent"), bd.get("rejected")
    r = SimpleNamespace(s=s, b=b, payload=payload)
    r.shape = set(bd) == {"sent", "rejected"} and isinstance(sent, list) and isinstance(rej, list)
    r.sent_list = sent if isinstance(sent, list) else []
    r.sent = {LET.get(x, x) for x in r.sent_list}
    r.rej = {LET.get(x, x) for x in rej} if isinstance(rej, list) else set()
    return r


def exp_send(label, frm, to, sent, rej, extra=False, **kw):
    r = snd(frm, to, **kw)
    chk(label, r.s == 200 and r.shape and r.sent == set(sent) and r.rej == set(rej), f"상태 {r.s} · sent {sorted(r.sent)} · rejected {sorted(r.rej)} (기대 {sorted(sent)} / {sorted(rej)})", extra=extra)
    return r


def inbox(c, **q):
    qs = "&".join(f"{k}={v}" for k, v in q.items())
    s, b = c.call("GET", "/push/inbox" + ("?" + qs if qs else ""))
    return s, D(b)


def items_of(c, **q):
    return L(inbox(c, **q)[1].get("items"))


def titles(c, **q):
    return [x.get("title") for x in items_of(c, **q)]


def n_items(c):
    s, b = inbox(c, size=SIZE_MAX)
    return len(L(b.get("items"))) if s == 200 else -1


def unread_of(c):
    return D(cfg(c)[1]).get("unread")


def subs_of(uid):
    return int(psql(f"SELECT count(*) FROM push_subscriptions WHERE user_id = {uid}"))


def new_sub(prefix="s"):
    return F.Sub(uniq(prefix), FAKE_PORT)


def put_sub(c, sub, **over):
    return c.call("PUT", "/push/subscription", sub.body(**over))


def relogin(k):
    c = Z.Client()
    name = f"pchk-{k.lower()}"
    s, b = c.call("POST", "/users/session", {"identification": name, "password": Z.PW})
    assert s == 200, ("다시 로그인", k, s, b)
    c.uid, c.name, c.pk = b["id"], name, PK.get(k)
    return c


def new_guest(zid, name=None):
    c = I.join(I.mklink(zid), name or uniq("손님"))
    s, b = cfg(c)
    assert s == 200, ("손님 config", s, b)
    c.pk = D(b).get("pushKey")
    PK["G"], LET[c.pk] = c.pk, "G"
    return c


def world(name, z1=(("B", 10), ("C", 20)), z2=(("D", 10),)):
    # A의 탁자 + 구역 z1·z2(z2 = None이면 만들지 않음)
    h = Z.new_board(E.A, name)
    a = Z.mkzone(h, 2000, 2000, 2000, 1500, list(z1), name="z1")
    b = Z.mkzone(h, 6000, 2000, 2000, 1500, list(z2), name="z2") if z2 is not None else None
    return SimpleNamespace(h=h, z1=a, z2=b)


def reset_push():
    SK.clear()
    try:
        psql("DELETE FROM push_inbox; DELETE FROM push_subscriptions; DELETE FROM push_send_keys; DELETE FROM push_zone_mutes; UPDATE users SET push_on = TRUE")
    except Exception as e:
        chk("푸시 상태 초기화(SQL) — 테이블·열 이름이 약속 초안과 같음", False, repr(e)[:300])


def fresh(name=None, **kw):
    # 함수마다: 푸시 상태·가짜 서버 기록·탁자를 비우고 supervisor를 다시 띄워 횟수 제한(메모리)도 비운다
    I.close_extra_tabs()
    reset_push()
    FAKE.reset()
    I.drop_boards()
    I.restart_supervisor()
    return world(name, **kw) if name else None


def write_env(vapid=True):
    lines = [f'PUSH_EXTRA_HOSTS="127.0.0.1:{FAKE_PORT}"', f'VAPID_PUBLIC="{V["pub"] if vapid else ""}"', f'VAPID_PRIVATE="{V["priv"] if vapid else ""}"', f'VAPID_SUBJECT="{SUBJECT if vapid else ""}"']
    Path(E.env_file).write_text(BASE_ENV[0] + "\n".join(lines) + "\n")
    os.chmod(E.env_file, 0o600)


def sig_watch(label, act, yes, no, want=None):
    # act 뒤에 yes 탭 모두 PUSH:CHANGE를 받고(want = 마지막 신호의 unread), no 탭은 못 받는지
    time.sleep(0.4)
    marks = {id(t): t.mark() for t in yes + no}
    r = act()
    wait_until(lambda: all(t.since(marks[id(t)], SIG) for t in yes), 3)
    time.sleep(0.5)
    if yes:
        miss = [i for i, t in enumerate(yes) if not t.since(marks[id(t)], SIG)]
        last = [(t.since(marks[id(t)], SIG) or [{}])[-1].get("unread") for t in yes]
        chk(f"{label} -> 받는 탭 {len(yes)}개가 모두 {SIG}" + (f" (unread = {want})" if want is not None else ""), not miss and (want is None or all(u == want for u in last)), f"못 받은 탭 {miss} · 마지막 unread {last}")
    stray = [(i, len(t.since(marks[id(t)], SIG))) for i, t in enumerate(no) if t.since(marks[id(t)], SIG)]
    if no:
        chk(f"[새는 곳] {label} -> 받으면 안 되는 탭 {len(no)}개는 {SIG}를 못 받음", not stray, f"받은 탭 (번호,횟수) = {stray}")
    return r


# ============================================================ keys: 송신 키 만들기·목록·이름·지우기·한계
def keys_basic():
    fresh()
    B = U("B")
    s, b = B.call("GET", "/push/send-keys")
    chk("송신 키 목록(처음) = 200 · 빈 배열", s == 200 and b == [], (s, b))
    t0 = time.time()
    s, k1 = B.call("POST", "/push/send-keys", {"name": "빌드 알림"})
    k1 = D(k1)
    chk("송신 키 만들기 = 2xx · 응답에 {id, name, createdAt, lastUsedAt, key}", ok(s) and KEY_RESP <= set(k1), (s, sorted(k1)))
    key1 = str(k1.get("key", ""))
    ALL_KEYS.append(key1)
    chk("key = nxs_ + base64url 43자(32바이트)", bool(re.fullmatch(r"nxs_[A-Za-z0-9_-]{43}", key1)), f"앞 4자 {key1[:4]} · 길이 {len(key1)}")
    chk("name = 보낸 값 · lastUsedAt = null(안 썼음) · createdAt = 지금(±30초)", k1.get("name") == "빌드 알림" and k1.get("lastUsedAt") is None and abs((k1.get("createdAt") or 0) - t0) < 30, {k: v for k, v in k1.items() if k != "key"})
    s, k2 = B.call("POST", "/push/send-keys", {"name": "배포"})
    k2 = D(k2)
    key2 = str(k2.get("key", ""))
    ALL_KEYS.append(key2)
    chk("두 번째 키: 키 값·id가 다름", bool(key2) and key2 != key1 and k2.get("id") != k1.get("id"), (k1.get("id"), k2.get("id")))
    s, lst = B.call("GET", "/push/send-keys")
    items = {x.get("id"): x for x in L(lst)}
    chk("목록 = 200 · 만든 둘 · 항목에 {id, name, createdAt, lastUsedAt}", s == 200 and set(items) == {k1.get("id"), k2.get("id")} and all(ITEM_KEYS <= set(x) for x in items.values()), (s, [sorted(x) for x in items.values()]))
    dump = json.dumps(lst)
    chk("[새는 곳] 목록에 키 원문·해시가 안 실림(key·keyHash 칸 없음)", all(not (set(x) & HIDDEN) for x in items.values()) and key1 not in dump and key2 not in dump, [sorted(set(x) & HIDDEN) for x in items.values()])
    n = int(psql(f"SELECT count(*) FROM push_send_keys k WHERE strpos(k::text, '{key1}') > 0 OR strpos(k::text, '{key2}') > 0"))
    chk("[새는 곳] DB push_send_keys 어느 열에도 키 원문이 없음(해시만)", n == 0, n)
    if isinstance(k1.get("id"), int):
        n = int(psql(f"SELECT count(*) FROM push_send_keys WHERE id = {k1['id']} AND key_hash = '{hashlib.sha256(key1.encode()).hexdigest()}'"))
        chk("key_hash = sha256(키 문자열 전체) 16진 소문자(가정)", n == 1, n, extra=True)
    chk("만든 키로 부르기 = 200 (GET /push/targets)", bcall(key1, "GET", "/push/targets")[0] == 200)
    s, k3 = B.call("POST", "/push/send-keys", {"name": "빌드 알림"})
    ALL_KEYS.append(str(D(k3).get("key", "")))
    chk("같은 이름으로 또 만들기 = 2xx(이름은 유일하지 않음)", ok(s), s, extra=True)


def keys_edit():
    fresh()
    B, C = U("B"), U("C")
    kid, key = mk("B", "원래 이름")
    cid, ckey = mk("C", "C의 키")
    s, b = B.call("PATCH", f"/push/send-keys/{kid}", {"name": "새 이름"})
    b = D(b)
    chk("이름 바꾸기 = 2xx · 목록 항목 모양(키 원문 없음) · 이름·id", ok(s) and ITEM_KEYS <= set(b) and not (set(b) & HIDDEN) and b.get("name") == "새 이름" and b.get("id") == kid, (s, sorted(b)))
    chk("목록에 바뀐 이름", [x.get("name") for x in L(B.call("GET", "/push/send-keys")[1])] == ["새 이름"])
    chk("이름을 바꿔도 키는 그대로 쓸 수 있음", bcall(key, "GET", "/push/targets")[0] == 200)
    for label, body in (("빈 이름", {"name": ""}), (f"{KEY_NAME_MAX + 1}자 이름", {"name": "a" * (KEY_NAME_MAX + 1)}), ("name 칸 없음", {})):
        s = B.call("PATCH", f"/push/send-keys/{kid}", body)[0]
        chk(f"이름 바꾸기: {label} = 400", s == 400, s)
    chk("거절된 시도 뒤 이름 그대로", [x.get("name") for x in L(B.call("GET", "/push/send-keys")[1])] == ["새 이름"])
    # 남의 id·없는 id
    ghost = 999999999
    res = {
        "남의 id 이름 바꾸기": B.call("PATCH", f"/push/send-keys/{cid}", {"name": "해킹"}),
        "없는 id 이름 바꾸기": B.call("PATCH", f"/push/send-keys/{ghost}", {"name": "해킹"}),
        "남의 id 지우기": B.call("DELETE", f"/push/send-keys/{cid}"),
        "없는 id 지우기": B.call("DELETE", f"/push/send-keys/{ghost}"),
    }
    for label, (s, b) in res.items():
        chk(f"{label} = 404", s == 404, (s, b))
    chk("[새는 곳] 남의 id와 없는 id의 404가 같은 응답(키 존재 여부를 안 알림)", res["남의 id 이름 바꾸기"] == res["없는 id 이름 바꾸기"] and res["남의 id 지우기"] == res["없는 id 지우기"], {k: v for k, v in res.items()})
    chk("남의 키는 그대로: 이름·목록·사용", [x.get("name") for x in L(C.call("GET", "/push/send-keys")[1])] == ["C의 키"] and bcall(ckey, "GET", "/push/targets")[0] == 200)
    s, b = B.call("DELETE", f"/push/send-keys/{kid}")
    chk("지우기 = 2xx · {}", ok(s) and b == {}, (s, b))
    chk("지운 키는 목록에서 사라짐", B.call("GET", "/push/send-keys")[1] == [])
    r = bcall(key, "POST", "/push/send", {"title": "t"})
    chk("[새는 곳] 지운 키로 보내기 = 401", r[0] == 401, r)
    chk("같은 키 다시 지우기 = 404", B.call("DELETE", f"/push/send-keys/{kid}")[0] == 404)


def keys_scope():
    w = fresh("keys-scope")
    G = new_guest(w.z1.id)
    kid, key = mk("B")
    for who, c, want in (("로그인 없음", I.anon(), 401), ("손님", G, 403)):
        for label, m, p, body in (("목록", "GET", "/push/send-keys", None), ("만들기", "POST", "/push/send-keys", {"name": "x"}), ("이름 바꾸기", "PATCH", f"/push/send-keys/{kid}", {"name": "x"}), ("지우기", "DELETE", f"/push/send-keys/{kid}", None)):
            s = c.call(m, p, body)[0]
            chk(f"{'[새는 곳] ' if ok(s) else ''}{who}의 송신 키 {label} = {want}", s == want, s)
    for label, m, p, body in (("목록", "GET", "/push/send-keys", None), ("만들기", "POST", "/push/send-keys", {"name": "x"}), ("지우기", "DELETE", f"/push/send-keys/{kid}", None)):
        s = bcall(key, m, p, body)[0]
        chk(f"{'[새는 곳] ' if ok(s) else ''}송신 키(Bearer)만으로 키 {label} = 401(키 관리는 세션만)", s == 401, s)
    chk("거절된 시도 뒤 B의 키는 하나 그대로", len(L(U("B").call("GET", "/push/send-keys")[1])) == 1)


def keys_limits():
    fresh()
    Dd, C = U("D"), U("C")
    for label, name, good, extra in (
        ("1자", "k", True, False), (f"{KEY_NAME_MAX}자", "a" * KEY_NAME_MAX, True, False), (f"{KEY_NAME_MAX + 1}자", "a" * (KEY_NAME_MAX + 1), False, False),
        ("빈 이름", "", False, False), ("name 칸 없음", OMIT, False, False),
        (f"한글 {KEY_NAME_MAX}자(글자 수로 셈)", "가" * KEY_NAME_MAX, True, True), (f"한글 {KEY_NAME_MAX + 1}자", "가" * (KEY_NAME_MAX + 1), False, True),
        ("name = null", None, False, True), ("name = 숫자", 123, False, True),
    ):
        body = {} if name is OMIT else {"name": name}
        s, b = Dd.call("POST", "/push/send-keys", body)
        if ok(s):
            ALL_KEYS.append(str(D(b).get("key", "")))
        chk(f"이름 {label} = {'2xx' if good else '400'}", ok(s) if good else s == 400, (s, b if not ok(s) else ""), extra=extra)
    s, b = Dd.call("POST", "/push/send-keys", {"name": "   "})
    note(f"이름이 공백뿐일 때 만들기 상태 = {s}(약속에 없음)")
    made = [mk("C")[0] for _ in range(KEY_MAX)]
    s, b = C.call("POST", "/push/send-keys", {"name": "넘침"})
    n = int(psql(f"SELECT count(*) FROM push_send_keys WHERE user_id = {C.uid}"))
    chk(f"한 사람 송신 키 {KEY_MAX}개 뒤 하나 더 = 400 · 행 수 그대로", s == 400 and n == KEY_MAX, (s, b, n))
    chk("한계는 사람마다: 다른 사람(B)은 만들어짐", ok(U("B").call("POST", "/push/send-keys", {"name": "B"})[0]))
    C.call("DELETE", f"/push/send-keys/{made[0]}")
    s, b = C.call("POST", "/push/send-keys", {"name": "다시"})
    chk("하나 지우면 다시 만들 수 있음", ok(s), (s, b))
    if ok(s):
        ALL_KEYS.append(D(b).get("key", ""))


# ============================================================ send: 본인에게 보내기·모양·한계·키 인증
def send_basic():
    fresh("send-basic")
    A = E.A
    r = snd("A", title="s1")
    chk("본인에게(to 없음) = 200 · 응답은 {sent, rejected}뿐 · sent = [내 공개키] · rejected = []", r.s == 200 and r.shape and r.sent_list == [PK["A"]] and r.b.get("rejected") == [], (r.s, r.b))
    r = snd("A", [], title="s2")
    chk("to = [] 도 본인", r.s == 200 and r.sent_list == [PK["A"]], (r.s, r.b))
    r = snd("A", ["A"], title="s3", body="본문", link="/x?y=1#z")
    chk("to = [내 공개키] 도 본인", r.s == 200 and r.sent_list == [PK["A"]], (r.s, r.b))
    its = items_of(A)
    chk("받은 알림: 최신순 s3, s2, s1", [x.get("title") for x in its] == ["s3", "s2", "s1"], [x.get("title") for x in its])
    top, last = (its + [{}, {}])[0], (its + [{}, {}, {}])[2]
    chk("알림 항목 = {id, senderName, title, body, link, readAt, createdAt} · 값 = 보낸 것 · 안 읽음", INBOX_KEYS <= set(top) and (top.get("senderName"), top.get("title"), top.get("body"), top.get("link"), top.get("readAt")) == ("pchk-a", "s3", "본문", "/x?y=1#z", None) and abs((top.get("createdAt") or 0) - time.time()) < 30, top)
    chk("body·link를 안 보내면 빈 값(body = 빈 문자열 · link = 비어 있음)", last.get("body") == "" and not last.get("link"), last)
    w = world("send-basic-2")
    n0 = n_items(U("B"))
    r = snd("A", ["B", "B", "A", "A"], title="겹침")
    chk("겹친 키는 한 번: [B, B, A, A] -> sent 둘 · B의 알림 +1", r.s == 200 and len(r.sent_list) == 2 and r.sent == {"A", "B"} and n_items(U("B")) == n0 + 1, (r.s, r.b, n_items(U("B")) - n0))
    k2id, k2 = mk("A", "둘째")
    by = {x.get("id"): x for x in L(A.call("GET", "/push/send-keys")[1])}
    first, second = by.get(skid("A"), {}), by.get(k2id, {})
    chk("last_used_at: 쓴 키 = 지금(±30초) · 안 쓴 키 = null", abs((first.get("lastUsedAt") or 0) - time.time()) < 30 and second.get("lastUsedAt") is None, (first.get("lastUsedAt"), second.get("lastUsedAt")))
    r = snd("A", key=k2, title="둘째 키")
    by = {x.get("id"): x for x in L(A.call("GET", "/push/send-keys")[1])}
    chk("둘째 키로 보내기 = 200 · 그 키의 last_used_at도 갱신", r.s == 200 and abs((by.get(k2id, {}).get("lastUsedAt") or 0) - time.time()) < 30, (r.s, by.get(k2id)))


def send_fields():
    fresh("send-fields")
    A = E.A
    n_ok = 0
    cases = [
        ("title 없음", dict(title=OMIT), False, False), ("title 빈 문자열", dict(title=""), False, False), ("title 1자", dict(title="a"), True, False),
        (f"title {TITLE_MAX}자", dict(title="a" * TITLE_MAX), True, False), (f"title {TITLE_MAX + 1}자", dict(title="a" * (TITLE_MAX + 1)), False, False),
        ("title 숫자", dict(title=123), False, False), ("title = null", dict(title=None), False, False),
        (f"title 한글 {TITLE_MAX}자(글자 수로 셈)", dict(title="가" * TITLE_MAX), True, True), (f"title 한글 {TITLE_MAX + 1}자", dict(title="가" * (TITLE_MAX + 1)), False, True),
        ("body 없음", dict(body=OMIT), True, False), (f"body {BODY_MAX}자", dict(body="b" * BODY_MAX), True, False), (f"body {BODY_MAX + 1}자", dict(body="b" * (BODY_MAX + 1)), False, False),
        ("body 숫자", dict(body=5), False, False), ("body = null", dict(body=None), True, True),
    ]
    for label, kw, good, extra in cases:
        title = kw.pop("title", "t")
        r = snd("A", ["A"], title=title, **kw)
        n_ok += ok(r.s)
        chk(f"{label} = {'200' if good else '400'}", (r.s == 200 and r.shape) if good else r.s == 400, (r.s, r.b), extra=extra)
    note_s = snd("A", ["A"], title="   ").s
    n_ok += ok(note_s)
    note(f"title이 공백뿐일 때 상태 = {note_s}(약속에 없음)")
    for label, raw in (("JSON이 아닌 본문", b"{not json"), ("JSON이 객체가 아님([])", b"[]"), ("빈 본문", b"")):
        s, b = bcall(skey("A"), "POST", "/push/send", raw=raw)
        chk(f"{label} = 400", s == 400, (s, b))
    chk("거절된 요청은 알림을 안 남김: A의 알림 수 = 성공한 보내기 수", n_items(A) == n_ok, (n_items(A), n_ok))


def send_link():
    fresh("send-link")
    A = E.A
    good = ["/", "/x", "/a/b?x=1&y=2#frag", "/" + "a" * (LINK_MAX - 1)]
    # (이름, 값, 바깥으로 나가는 길인가 = [새는 곳], 약속 밖인가)
    bad = [
        ("//evil.example/x(바깥 주소로 보내는 알림)", "//evil.example/x", True, False), ("http://evil.example/x", "http://evil.example/x", True, False), ("https://evil.example/x", "https://evil.example/x", True, False),
        ("javascript:alert(1)", "javascript:alert(1)", True, False), ("경로가 아닌 값(evil)", "evil", False, False), ("/로 시작하지 않는 경로(x/y)", "x/y", False, False),
        (f"{LINK_MAX + 1}자", "/" + "a" * LINK_MAX, False, False), ("link = 숫자", 5, False, False),
        ("/\\evil.example(역슬래시 — 브라우저는 //로 읽음)", "/\\evil.example", True, True), ("/탭/evil.example(탭은 URL 해석 때 지워져 //가 됨)", "/\t/evil.example", True, True),
    ]
    n_ok = 0
    for g in good:
        r = snd("A", ["A"], link=g)
        n_ok += ok(r.s)
        chk(f"link {g[:30] + ('… (' + str(len(g)) + '자)' if len(g) > 30 else '')} = 200", r.s == 200, (r.s, r.b))
    for label, v, leak, extra in bad:
        r = snd("A", ["A"], link=v)
        n_ok += ok(r.s)
        chk(f"{'[새는 곳] ' if leak else ''}link {label} = 400", r.s == 400, (r.s, r.b), extra=extra)
    r = snd("A", ["A"], link="")
    n_ok += ok(r.s)
    note(f"link가 빈 문자열일 때 상태 = {r.s}(약속에 없음 — 없는 것으로 보는지 400인지)")
    chk("link 거절 뒤 알림은 성공한 만큼만", n_items(A) == n_ok, (n_items(A), n_ok))


def send_to():
    fresh("send-to")
    ghosts = ["nxp_" + secrets.token_hex(16) for _ in range(TO_MAX + 1)]
    r = snd("A", ghosts[:TO_MAX])
    chk(f"to {TO_MAX}개(모두 없는 키) = 200 · 전부 rejected", r.s == 200 and r.shape and r.sent_list == [] and len(r.b.get("rejected", [])) == TO_MAX, (r.s, str(r.b)[:120]))
    r = snd("A", ghosts)
    chk(f"to {TO_MAX + 1}개 = 400", r.s == 400, (r.s, r.b))
    for label, v in (("to가 배열이 아님(문자열)", "abc"), ("to 안에 숫자", [1]), ("to 안에 null", [None])):
        r = snd("A", v)
        chk(f"{label} = 400", r.s == 400, (r.s, r.b))
    r = snd("A", ["A"] * (TO_MAX + 5))
    note(f"겹친 키만 {TO_MAX + 5}개(합치면 1개)일 때 상태 = {r.s}(약속에 없음 — 한계를 합치기 전 길이로 세는지)")
    r = snd("A", ["not-a-key", ""])
    note(f"모양이 틀린 공개키 문자열을 to에 넣었을 때 = 상태 {r.s} · rejected {D(r.b).get('rejected')}(약속에 없음)")
    chk("모양이 틀린 공개키는 sent에 안 들어감(서버 오류 없음)", r.s in (200, 400) and r.sent_list == [], (r.s, r.b), extra=True)


def send_auth():
    w = fresh("send-auth")
    A = E.A
    key = skey("A")
    bad_key = key[:-1] + ("A" if key[-1] != "A" else "B")
    kid2, key2 = mk("A", "지울 키")
    chk("대조: 둘째 키로 보내기 = 200", snd("A", key=key2).s == 200)
    A.call("DELETE", f"/push/send-keys/{kid2}")
    rs = {
        "Authorization 헤더 없음": bcall(None, "POST", "/push/send", {"title": "t"}),
        "틀린 키(끝 한 글자 바꿈)": bcall(bad_key, "POST", "/push/send", {"title": "t"}),
        "접두어만(nxs_)": bcall("nxs_", "POST", "/push/send", {"title": "t"}),
        "수신 공개키(nxp_)를 키로": bcall(PK["A"], "POST", "/push/send", {"title": "t"}),
        "지운 키": bcall(key2, "POST", "/push/send", {"title": "t"}),
        "Basic 방식 헤더": bcall(None, "POST", "/push/send", {"title": "t"}, auth="Basic " + "YTpi"),
        "Bearer만(키 없음)": bcall(None, "POST", "/push/send", {"title": "t"}, auth="Bearer"),
        "세션 쿠키만(키 없음)": A.call("POST", "/push/send", {"title": "t"}),
    }
    for label, (s, b) in rs.items():
        chk(f"[새는 곳] {label} = 401", s == 401, (s, b))
    bodies = {json.dumps(b, sort_keys=True) for s, b in rs.values()}
    note(f"401 응답 본문이 이유마다 {'같음' if len(bodies) == 1 else f'다름({len(bodies)}종)'}(키 없음·틀림·지운 키 구분 여부, 약속에 없음)")
    chk("거절된 시도 뒤 A의 알림은 대조 1건뿐", n_items(A) == 1, n_items(A))
    # 정지된 회원 = 401 (X로 시험: 정지하면 그 회원 세션이 끊기므로 끝나고 다시 로그인)
    xk = skey("X")
    x = U("X")
    s = A.call("POST", f"/admin/users/{x.uid}/suspend", {"suspended": True})[0]
    chk("관리자가 X를 정지 = 2xx", ok(s), s)
    r = snd("X", ["X"])
    chk("[새는 곳] 정지된 회원의 송신 키 = 401", r.s == 401, (r.s, r.b))
    r = snd("A", ["X"])
    note(f"정지된 회원에게 보내기 = 상태 {r.s} · sent {sorted(r.sent)} · rejected {sorted(r.rej)}(약속에 없음)")
    s = A.call("POST", f"/admin/users/{x.uid}/suspend", {"suspended": False})[0]
    r = snd("X", ["X"])
    chk("정지를 풀면 같은 송신 키가 다시 쓰임(가정)", ok(s) and r.s == 200 and r.sent == {"X"}, (s, r.s, r.b), extra=True)
    E.U["X"] = relogin("X")


# ============================================================ allow: 허용 판정
def allow_matrix():
    fresh("allow")
    pairs = [
        ("A", "B", 1), ("B", "A", 1), ("B", "C", 1), ("C", "B", 1), ("A", "C", 1), ("C", "A", 1), ("A", "D", 1), ("D", "A", 1),
        ("B", "D", 0), ("D", "B", 0), ("C", "D", 0), ("D", "C", 0),
        ("X", "A", 0), ("X", "B", 0), ("X", "D", 0), ("A", "X", 0), ("B", "X", 0), ("D", "X", 0), ("X", "X", 1),
    ]
    for frm, to, good in pairs:
        if good:
            exp_send(f"{frm} -> {to}: 허용(sent)", frm, [to], [to], [])
        else:
            r = exp_send(f"[새는 곳] {frm} -> {to}: 거절(rejected)", frm, [to], [], [to])
    exp_send("없는 키 -> rejected", "A", ["없는키"], [], ["없는키"])
    chk("거절된 B -> D · X -> A는 받는 사람에게 알림을 안 남김", n_items(U("D")) == 1 and n_items(E.A) == 3, (n_items(U("D")), n_items(E.A)))


def allow_mixed():
    fresh("allow-mixed")
    n0 = {k: n_items(U(k)) for k in "BCDX"}
    exp_send("A -> [B, C, D, X, 없는키] = sent {B, C, D} · rejected {X, 없는키}", "A", ["B", "C", "D", "X", "없는키"], "BCD", ["X", "없는키"])
    chk("알림은 sent인 사람에게만 +1(B·C·D) · X는 안 쌓임", all(n_items(U(k)) == n0[k] + 1 for k in "BCD") and n_items(U("X")) == n0["X"], {k: n_items(U(k)) - n0[k] for k in "BCDX"})
    exp_send("B -> [A, C, D, X, B, 없는키] = sent {A, C, B} · rejected {D, X, 없는키}", "B", ["A", "C", "D", "X", "B", "없는키"], "ACB", ["D", "X", "없는키"])
    r = exp_send("X -> [A, B, C, D] (모두 거절) = 200 · sent 비어 있음", "X", ["A", "B", "C", "D"], [], "ABCD")


def allow_hidden():
    fresh("allow-hidden")
    U("D").call("PUT", "/push/on", {"on": False})
    rs = {"없는 키": snd("A", ["없는키"]), "관계 없는 사람(B -> X)": snd("B", ["X"]), "받는 사람이 수신을 꺼 둠(A -> D)": snd("A", ["D"])}
    norm = {}
    for label, r in rs.items():
        keys = r.b.get("rejected") if isinstance(r.b, dict) else None
        chk(f"거절 사유 [{label}] = 200 · {{sent: [], rejected: [그 키 하나]}}뿐", r.s == 200 and r.shape and r.sent_list == [] and isinstance(keys, list) and len(keys) == 1, (r.s, r.b))
        norm[label] = json.dumps({**D(r.b), "rejected": ["K"]}, sort_keys=True)
    chk("[새는 곳] 세 사유의 응답이 모양까지 같음(키 존재·관계·수신 설정을 구분해 알려 주지 않음)", len(set(norm.values())) == 1, norm)


def allow_change():
    w = fresh("allow-change")
    h, z1, z2 = w.h, w.z1, w.z2
    exp_send("대조: B -> C 허용", "B", ["C"], ["C"], [])
    Z.zput(z1.id, [("C", 20)])
    exp_send("[새는 곳] B를 z1에서 빼면 바로: B -> C 거절", "B", ["C"], [], ["C"])
    exp_send("[새는 곳] 빼고 나면 C -> B 거절", "C", ["B"], [], ["B"])
    exp_send("[새는 곳] 빼고 나면 주인 A -> B 거절", "A", ["B"], [], ["B"])
    Z.zput(z1.id, [("B", 10), ("C", 20)])
    exp_send("다시 넣으면 바로: B -> C 허용", "B", ["C"], ["C"], [])
    Z.zput(z1.id, [("B", 10), ("C", 30), ("D", 20)])
    exp_send("D를 z1에도 넣으면 B -> D 허용(같은 구역이 생김)", "B", ["D"], ["D"], [])
    exp_send("단계는 안 봄: B(보기 10) -> C(편집 30) 허용", "B", ["C"], ["C"], [])
    exp_send("단계는 안 봄: C(편집 30) -> B(보기 10) 허용", "C", ["B"], ["B"], [])
    Z.zput(z1.id, [("B", 10), ("C", 30)])
    Z.zput(z2.id, [("D", 10)])
    exp_send("D를 z1에서 다시 빼면 B -> D 거절", "B", ["D"], [], ["D"], extra=False)
    s = Z.zdel(z2.id)[0]
    exp_send("[새는 곳] 구역 z2를 지우면 D는 누구에게도 안 닿음: A -> D 거절", "A", ["D"], [], ["D"])
    exp_send("구역을 지워도 D는 본인에게 보내기 가능", "D", ["D"], ["D"], [])
    s = E.A.call("DELETE", f"/boards/{h}")[0]
    exp_send("[새는 곳] 탁자를 지우면 구역·관계도 사라짐: B -> C 거절", "B", ["C"], [], ["C"])


# ============================================================ prefs: 수신 설정
def prefs_config():
    fresh("prefs-config")
    chk("로그인 없이 config = 401", I.anon().call("GET", "/push/config")[0] == 401)
    s, b = cfg(U("D"))
    chk("config = 200 · {vapidPublicKey, pushKey, pushOn, mutedZones, unread}", s == 200 and CFG_KEYS <= set(D(b)), (s, sorted(D(b))))
    b = D(b)
    chk("값: vapidPublicKey = 서버 env의 공개키 · pushKey = nxp_ + 32자 hex · pushOn = true · mutedZones = [] · unread = 0", (b.get("vapidPublicKey"), b.get("pushOn"), b.get("mutedZones"), b.get("unread")) == (V["pub"], True, [], 0) and bool(re.fullmatch(r"nxp_[0-9a-f]{32}", str(b.get("pushKey")))), {k: b.get(k) for k in b if k != "vapidPublicKey"})
    snd("A", ["D"])
    snd("A", ["D"])
    chk("알림이 오면 config.unread 증가", unread_of(U("D")) == 2, unread_of(U("D")))


def prefs_on():
    fresh("prefs-on")
    B = U("B")
    snd("A", ["B"], title="먼저 온 것")
    for label, body in (("on 칸 없음", {}), ("on = 문자열", {"on": "no"}), ("on = null", {"on": None})):
        chk(f"PUT /push/on {label} = 400", B.call("PUT", "/push/on", body)[0] == 400, extra=True)
    chk("로그인 없이 PUT /push/on = 401", I.anon().call("PUT", "/push/on", {"on": False})[0] == 401)
    s, b = B.call("PUT", "/push/on", {"on": False})
    chk("PUT /push/on {on: false} = 200 · config 모양 · pushOn = false", s == 200 and CFG_KEYS <= set(D(b)) and D(b).get("pushOn") is False, (s, b))
    exp_send("[새는 곳] 꺼 두면 A -> B 거절", "A", ["B"], [], ["B"])
    exp_send("[새는 곳] 꺼 두면 C -> B 거절", "C", ["B"], [], ["B"])
    exp_send("[새는 곳] 꺼 두면 본인에게 보내기도 거절(B -> B)", "B", ["B"], [], ["B"])
    exp_send("꺼도 B가 보내는 건 됨: B -> A 허용(받는 사람 A는 켜 둠)", "B", ["A"], ["A"], [])
    chk("꺼도 이미 받은 알림은 목록에 남음", "먼저 온 것" in titles(B))
    s, b = B.call("PUT", "/push/on", {"on": True})
    chk("다시 켬 = 200 · pushOn = true", s == 200 and D(b).get("pushOn") is True, (s, b))
    exp_send("켜면 바로 A -> B 허용", "A", ["B"], ["B"], [])


def prefs_mute():
    w = fresh("prefs-mute", z1=(("B", 10), ("C", 20)), z2=(("B", 10), ("C", 20), ("D", 10)))
    B, C = U("B"), U("C")
    # 단일: D는 z2에만 -> A·B·C가 D에게 닿는 구역은 z2 하나
    s, b = U("D").call("PUT", f"/push/zones/{w.z2.id}/mute", {"muted": True})
    chk("구역 끄기 = 200 · config 모양 · mutedZones = [그 구역]", s == 200 and CFG_KEYS <= set(D(b)) and D(b).get("mutedZones") == [w.z2.id], (s, b))
    s, b = U("D").call("PUT", f"/push/zones/{w.z2.id}/mute", {"muted": True})
    chk("같은 구역을 또 끄기 = 200 · 목록에 한 번만", s == 200 and D(b).get("mutedZones") == [w.z2.id], (s, b))
    exp_send("[새는 곳] 같이 닿는 구역이 그 하나뿐이면 거절: A -> D", "A", ["D"], [], ["D"])
    exp_send("[새는 곳] B -> D(z2에서만 닿음) 거절", "B", ["D"], [], ["D"])
    exp_send("D가 구역을 꺼도 D가 보내는 건 됨: D -> A 허용", "D", ["A"], ["A"], [])
    exp_send("D의 본인에게 보내기는 구역과 상관없이 허용", "D", ["D"], ["D"], [])
    s, b = U("D").call("PUT", f"/push/zones/{w.z2.id}/mute", {"muted": False})
    chk("구역 켜기 = 200 · mutedZones = []", s == 200 and D(b).get("mutedZones") == [], (s, b))
    exp_send("켜면 바로 A -> D 허용", "A", ["D"], ["D"], [])
    # 다중: C는 z1·z2 둘 다에 B와 같이 있음
    C.call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": True})
    exp_send("다른 구역(z2)으로도 닿으면 허용: C가 z1만 끔 -> B -> C", "B", ["C"], ["C"], [])
    exp_send("다른 구역으로도 닿으면 허용: C가 z1만 끔 -> A -> C", "A", ["C"], ["C"], [])
    C.call("PUT", f"/push/zones/{w.z2.id}/mute", {"muted": True})
    exp_send("[새는 곳] C가 z1·z2를 다 끄면 B -> C 거절", "B", ["C"], [], ["C"])
    exp_send("[새는 곳] C가 z1·z2를 다 끄면 A -> C 거절(주인도)", "A", ["C"], [], ["C"])
    C.call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": False})
    exp_send("z1을 다시 켜면 B -> C 허용", "B", ["C"], ["C"], [])
    chk("config.mutedZones = 끈 구역(z2)만", D(cfg(C)[1]).get("mutedZones") == [w.z2.id], D(cfg(C)[1]).get("mutedZones"))
    # 주인: A는 z1·z2의 주인 — z1만 끄면 B -> A는 z2로 닿음
    E.A.call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": True})
    exp_send("주인도 구역을 끌 수 있음: A가 z1만 끔 -> B -> A는 z2로 닿아 허용", "B", ["A"], ["A"], [])
    E.A.call("PUT", f"/push/zones/{w.z2.id}/mute", {"muted": True})
    exp_send("[새는 곳] A가 z1·z2를 다 끄면 B -> A 거절", "B", ["A"], [], ["A"])
    exp_send("[새는 곳] A가 다 꺼도 A의 본인에게 보내기는 허용", "A", ["A"], ["A"], [])


def prefs_mute_scope():
    w = fresh("prefs-scope", z2=(("D", 10),))
    G = new_guest(w.z1.id)
    nz = 999999999
    for label, c, zid, want in (
        ("내가 안 든 구역(B -> z2)", U("B"), w.z2.id, 404), ("없는 구역", U("B"), nz, 404), ("어느 구역에도 없는 X -> z1", U("X"), w.z1.id, 404),
        ("내가 든 구역(B -> z1)", U("B"), w.z1.id, 200), ("주인이 자기 구역(A -> z2)", E.A, w.z2.id, 200), ("손님이 든 구역(G -> z1)", G, w.z1.id, 200), ("손님이 안 든 구역(G -> z2)", G, w.z2.id, 404),
    ):
        s = c.call("PUT", f"/push/zones/{zid}/mute", {"muted": True})[0]
        chk(f"구역 끄기: {label} = {want}", s == want, s)
    s = U("D").call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": True})[0]
    chk("[새는 곳] 구역 끄기: 다른 구역 사람(D -> z1) = 404", s == 404, s)
    chk("남의 구역을 못 끈 뒤 D의 mutedZones는 비어 있음", D(cfg(U("D"))[1]).get("mutedZones") == [], D(cfg(U("D"))[1]).get("mutedZones"))
    chk("body 칸 없음 = 400", U("B").call("PUT", f"/push/zones/{w.z1.id}/mute", {})[0] == 400, extra=True)
    chk("로그인 없이 구역 끄기 = 401", I.anon().call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": True})[0] == 401)
    chk("B가 끈 z1이 config.mutedZones에 있음", D(cfg(U("B"))[1]).get("mutedZones") == [w.z1.id], D(cfg(U("B"))[1]).get("mutedZones"))
    Z.zdel(w.z1.id)
    chk("구역을 지우면 끈 표시도 같이 사라짐(config.mutedZones = [])", D(cfg(U("B"))[1]).get("mutedZones") == [], D(cfg(U("B"))[1]).get("mutedZones"))


# ============================================================ sub: 구독 등록·전송·실패 처리·호스트 제한
def sub_deliver():
    w = fresh("sub-deliver")
    B = U("B")
    s1 = new_sub("b")
    s, b = put_sub(B, s1)
    chk("구독 등록(B) = 200 · {}", s == 200 and b == {}, (s, b))
    chk("구독 행 1개(B)", subs_of(B.uid) == 1, subs_of(B.uid))
    r = snd("A", ["B"], title="안녕", body="본문입니다", link="/x?a=1")
    chk("A -> B = 200 · sent = [B]", r.s == 200 and r.sent == {"B"} and not r.rej, (r.s, r.b))
    chk("가짜 푸시 서버가 3초 안에 B의 endpoint로 요청을 받음", FAKE.wait(s1.path, 1), f"받은 요청 {FAKE.total()}개")
    c = (FAKE.reqs(s1.path) or [None])[0]
    if c is None:
        return
    h = c.headers
    chk("요청 헤더: Content-Encoding = aes128gcm", h.get("content-encoding") == "aes128gcm", h.get("content-encoding"))
    chk("요청 헤더: TTL = 86400(24시간)", h.get("ttl") == TTL, h.get("ttl"))
    chk("요청 헤더: Authorization = vapid …", (h.get("authorization") or "").lower().startswith("vapid "), (h.get("authorization") or "")[:10])
    chk("본문 = 암호문(비어 있지 않음 · 4096바이트 이하 · 제목 평문이 안 보임)", 0 < len(c.body) <= 4096 and "안녕".encode() not in c.body, len(c.body))
    pr = F.vapid_problems(h.get("authorization"), V["pub"], s1.endpoint, SUBJECT)
    chk("VAPID: 서명이 VAPID_PUBLIC으로 맞음 · k = 공개키 · aud = endpoint 주소 · exp 24시간 안 · sub = VAPID_SUBJECT", not pr, pr, extra=True)
    if not F.HAVE_CRYPTO:
        skip("본문 복호(RFC 8291) · JSON 내용", "python cryptography가 없음")
        return
    try:
        m = s1.message(c)
    except Exception as e:
        chk("본문을 구독 키로 복호(RFC 8291 aes128gcm)해 JSON으로 읽음", False, repr(e)[:200])
        return
    chk("본문을 구독 키로 복호(RFC 8291 aes128gcm)해 JSON으로 읽음", isinstance(m, dict), type(m))
    chk("복호한 JSON = {id, title, body, link, sender} · 값 = 보낸 것 · sender = 보낸 사람 닉네임", set(m) == PUSH_KEYS and (m.get("title"), m.get("body"), m.get("link"), m.get("sender")) == ("안녕", "본문입니다", "/x?a=1", "pchk-a"), m)
    top = (items_of(B) or [{}])[0]
    chk("복호한 id = 받은 알림 목록의 그 알림 id", m.get("id") == top.get("id") and top.get("title") == "안녕", (m.get("id"), top.get("id")))


def sub_multi():
    fresh("sub-multi")
    B, C = U("B"), U("C")
    sb1, sb2, sc = new_sub("b"), new_sub("b"), new_sub("c")
    put_sub(B, sb1)
    put_sub(B, sb2)
    put_sub(C, sc)
    r = snd("A", ["B", "C"], title="둘에게")
    chk("A -> [B, C] = 둘 다 sent", r.s == 200 and r.sent == {"B", "C"}, (r.s, r.b))
    got = [FAKE.wait(x.path, 1) for x in (sb1, sb2, sc)]
    time.sleep(0.5)
    cnt = [len(FAKE.reqs(x.path)) for x in (sb1, sb2, sc)]
    chk("B의 구독 둘이 모두 1번씩 · C의 구독은 1번(사람 1 : 구독 N 전부)", all(got) and cnt == [1, 1, 1], cnt)
    if not F.HAVE_CRYPTO or cnt != [1, 1, 1]:
        return
    mb1, mb2, mc = (x.message(FAKE.reqs(x.path)[0]) for x in (sb1, sb2, sc))
    chk("서로 안 섞임: B의 두 구독은 같은 알림(B의 것) · C의 구독은 C의 알림", mb1.get("id") == mb2.get("id") == (items_of(B) or [{}])[0].get("id") and mc.get("id") == (items_of(C) or [{}])[0].get("id") and mb1.get("id") != mc.get("id"), (mb1.get("id"), mb2.get("id"), mc.get("id")))
    U("B").call("PUT", "/push/on", {"on": False})
    FAKE.reset()
    snd("A", ["B"], title="꺼진 뒤")
    chk("[새는 곳] 받는 사람이 꺼 두면(rejected) 그 사람의 구독으로 아무것도 안 감", FAKE.quiet(sb1.path, 0) and FAKE.quiet(sb2.path, 0), FAKE.total())


def sub_gone():
    fresh("sub-gone")
    B = U("B")
    ss = {"정상 201": new_sub("g"), "410": new_sub("g"), "404": new_sub("g"), "500": new_sub("g")}
    FAKE.status[ss["410"].path], FAKE.status[ss["404"].path], FAKE.status[ss["500"].path] = 410, 404, 500
    for sb in ss.values():
        put_sub(B, sb)
    chk("구독 4개 등록 = 4행", subs_of(B.uid) == 4, subs_of(B.uid))
    snd("A", ["B"], title="1번째")
    got = {k: FAKE.wait(sb.path, 1) for k, sb in ss.items()}
    chk("첫 보내기: 네 구독 모두 요청을 받음", all(got.values()), got)
    wait_until(lambda: subs_of(B.uid) == 2, 3)
    left = {r for r in psql(f"SELECT endpoint FROM push_subscriptions WHERE user_id = {B.uid}").split()}
    chk("410·404를 받은 구독은 지워지고 정상·500은 남음", left == {ss["정상 201"].endpoint, ss["500"].endpoint}, f"남은 {len(left)}개")
    snd("A", ["B"], title="2번째")
    FAKE.wait(ss["정상 201"].path, 2)
    FAKE.wait(ss["500"].path, 2)
    time.sleep(0.8)
    cnt = {k: len(FAKE.reqs(sb.path)) for k, sb in ss.items()}
    chk("둘째 보내기: 지운 구독(410·404)에는 더 안 감(1번 그대로)", cnt["410"] == 1 and cnt["404"] == 1, cnt)
    chk("둘째 보내기: 정상·500 구독은 또 받음", cnt["정상 201"] >= 2 and cnt["500"] >= 2, cnt)
    chk("500이면 구독이 남음(둘째 뒤에도 2행)", subs_of(B.uid) == 2, subs_of(B.uid))


BAD_ENDPOINTS = [
    ("http + 허용 목록 밖 호스트", "http://push.example.test/x"),
    ("https지만 푸시 서비스가 아닌 호스트", "https://example.com/push/x"),
    ("안쪽 주소 https://127.0.0.1(목록 밖 포트)", "https://127.0.0.1/x"),
    (f"허용 호스트와 다른 포트(127.0.0.1:{FAKE_PORT + 1})", f"http://127.0.0.1:{FAKE_PORT + 1}/sub/x"),
    ("localhost", f"http://localhost:{FAKE_PORT}/sub/x"),
    ("사용자 정보로 호스트 속이기(허용호스트@evil)", f"http://127.0.0.1:{FAKE_PORT}@evil.example.test/x"),
    ("사용자 정보로 호스트 속이기(fcm@evil)", "https://fcm.googleapis.com@evil.example.test/x"),
    ("이름 끝만 비슷(fcm.googleapis.com.evil…)", "https://fcm.googleapis.com.evil.example.test/x"),
    ("이름 앞만 비슷(evilfcm.googleapis.com)", "https://evilfcm.googleapis.com/x"),
    ("apple 앞 점 없음(evilpush.apple.com)", "https://evilpush.apple.com/x"),
    ("mozilla 뒤에 다른 도메인", "https://push.services.mozilla.com.evil.example.test/x"),
    ("file:", "file:///etc/passwd"),
    ("ftp:", "ftp://fcm.googleapis.com/x"),
    ("빈 endpoint", ""),
    ("endpoint 칸 없음", OMIT),
]
OK_ENDPOINTS = [
    "https://fcm.googleapis.com/fcm/send/pchk-1", "https://updates.push.services.mozilla.com/wpush/v2/pchk-1", "https://web.push.apple.com/pchk-1",
    "https://wns2-par02p.notify.windows.com/w/?token=pchk-1", f"http://127.0.0.1:{FAKE_PORT}/sub/pchk-extra",
]


def sub_hosts():
    # 주의: 허용 호스트에 진짜 푸시 서비스가 있으므로 등록 직후 지우고, 이 함수는 보내기를 하지 않는다
    fresh("sub-hosts")
    B = U("B")
    sb = new_sub("h")
    for label, ep in BAD_ENDPOINTS:
        body = sb.body()
        if ep is OMIT:
            del body["endpoint"]
        else:
            body["endpoint"] = ep
        s, b = B.call("PUT", "/push/subscription", body)
        chk(f"[새는 곳] 구독 endpoint {label} = 400", s == 400, (s, b))
    chk("[새는 곳] 거절된 endpoint는 DB에 안 남음", subs_of(B.uid) == 0, subs_of(B.uid))
    for ep in OK_ENDPOINTS:
        s, b = B.call("PUT", "/push/subscription", sb.body(endpoint=ep))
        chk(f"허용 호스트 {ep.split('/')[2]} 등록 = 200", s == 200, (s, b))
        B.call("DELETE", "/push/subscription", {"endpoint": ep})
    chk("허용 호스트로 등록했던 구독은 지움(실제 푸시 서비스로 안 나가게) = 0행", subs_of(B.uid) == 0, subs_of(B.uid))
    # 키 모양(약속 밖): 서버가 암호화할 수 없는 키는 등록 때 막는 편이 안전
    bad_keys = [
        ("p256dh가 65바이트가 아님", {"p256dh": F.b64u(os.urandom(10)), "auth": F.b64u(sb.auth)}), ("auth가 16바이트가 아님", {"p256dh": F.b64u(sb.pub), "auth": F.b64u(os.urandom(15))}),
        ("p256dh가 base64url이 아님", {"p256dh": "!!!", "auth": F.b64u(sb.auth)}), ("keys 비어 있음", {}),
    ]
    for label, keys in bad_keys:
        s, b = B.call("PUT", "/push/subscription", sb.body(keys=keys))
        chk(f"구독 키 {label} = 400", s == 400, (s, b), extra=True)
    s, b = B.call("PUT", "/push/subscription", {"endpoint": sb.endpoint})
    chk("구독 keys 칸 없음 = 400", s == 400, (s, b), extra=True)
    chk("로그인 없이 구독 등록 = 401", I.anon().call("PUT", "/push/subscription", sb.body())[0] == 401)
    chk("로그인 없이 구독 지우기 = 401", I.anon().call("DELETE", "/push/subscription", {"endpoint": sb.endpoint})[0] == 401)
    chk("거절된 것들 뒤 B의 구독 0행", subs_of(B.uid) == 0, subs_of(B.uid))


def sub_limit():
    fresh("sub-limit")
    B, C = U("B"), U("C")
    subs = [new_sub("l") for _ in range(SUB_MAX)]
    res = [put_sub(B, x)[0] for x in subs]
    chk(f"사람마다 구독 {SUB_MAX}개까지 등록 = 모두 200", all(s == 200 for s in res), res)
    s, b = put_sub(B, new_sub("l"))
    chk(f"{SUB_MAX}개 뒤 하나 더 = 400 · 행 수 그대로", s == 400 and subs_of(B.uid) == SUB_MAX, (s, b, subs_of(B.uid)))
    chk("같은 endpoint를 다시 등록(갱신)은 한계 뒤에도 200", put_sub(B, subs[0])[0] == 200, extra=True)
    chk("한계는 사람마다: 다른 사람(C)은 등록됨", put_sub(C, new_sub("l"))[0] == 200)
    B.call("DELETE", "/push/subscription", {"endpoint": subs[1].endpoint})
    chk("하나 지우면 다시 등록 가능", put_sub(B, new_sub("l"))[0] == 200 and subs_of(B.uid) == SUB_MAX, subs_of(B.uid))


def sub_payload():
    fresh("sub-payload")
    B = U("B")
    sb = new_sub("p")
    put_sub(B, sb)
    long_body = "가나다라마바사아자차" * (BODY_MAX // 10)
    title, link = "가" * TITLE_MAX, "/" + "a" * (LINK_MAX - 1)
    r = snd("A", ["B"], title=title, body=long_body, link=link)
    chk(f"한계 안쪽 최대값(title {TITLE_MAX}자·body {BODY_MAX}자·link {LINK_MAX}자) = 200", r.s == 200 and r.sent == {"B"}, (r.s, r.b))
    FAKE.wait(sb.path, 1)
    c = (FAKE.reqs(sb.path) or [None])[0]
    if c is None:
        chk("긴 알림도 푸시가 나감", False, FAKE.total())
        return
    chk("암호문 ≤ 4096바이트(푸시 서비스 한도)", len(c.body) <= 4096, len(c.body))
    inb = (items_of(B) or [{}])[0]
    chk("받은 알림 목록에는 body 전체가 남음", inb.get("body") == long_body and inb.get("title") == title and inb.get("link") == link, len(str(inb.get("body"))))
    if not F.HAVE_CRYPTO:
        skip("긴 알림의 푸시 본문(복호 JSON 3000바이트 이내·body 잘림)", "python cryptography가 없음")
        return
    raw = sb.decrypt(c.body)
    m = json.loads(raw)
    chk(f"복호한 JSON ≤ {PUSH_JSON_MAX}바이트", len(raw) <= PUSH_JSON_MAX, len(raw))
    chk("푸시의 body는 잘림: 원본의 앞부분이고 원본보다 짧음(… 같은 끝 표시는 허용)", 0 < len(m.get("body", "")) < len(long_body) and long_body.startswith(m["body"].rstrip("…")), len(m.get("body", "")))
    chk("title·link는 안 잘림", m.get("title") == title and m.get("link") == link, (len(m.get("title", "")), len(m.get("link", ""))))
    FAKE.reset()
    odd = '따옴표 " 역슬래시 \\ 줄\n바꿈 탭\t 😀 <b>태그</b>'
    snd("A", ["B"], title=odd, body=odd)
    FAKE.wait(sb.path, 1)
    c = (FAKE.reqs(sb.path) or [None])[0]
    m = sb.message(c) if c else {}
    chk("특수 문자(따옴표·역슬래시·줄바꿈·이모지·꺾쇠)가 푸시·알림 목록 모두에서 그대로", m.get("title") == odd and m.get("body") == odd and (items_of(B) or [{}])[0].get("title") == odd, {k: m.get(k) for k in ("title",)})


def sub_vapid_off():
    fresh("sub-vapid-off")
    B = U("B")
    sb = new_sub("v")
    put_sub(B, sb)
    try:
        write_env(vapid=False)
        I.restart_supervisor()
        s, b = cfg(B)
        chk("VAPID 비움: config.vapidPublicKey = \"\"(서버 푸시 끔)", s == 200 and D(b).get("vapidPublicKey") == "", (s, b))
        r = snd("A", ["B"], title="푸시 끔")
        chk("VAPID 비움: 보내기 = 200 · sent = [B](받은 알림 목록은 동작)", r.s == 200 and r.sent == {"B"}, (r.s, r.b))
        chk("VAPID 비움: 받은 알림 목록에 들어옴", "푸시 끔" in titles(B), titles(B))
        chk("[새는 곳] VAPID 비움: 가짜 푸시 서버로는 아무것도 안 나감", FAKE.quiet(sb.path, 0, 1.0), FAKE.total())
    finally:
        write_env(vapid=True)
        I.restart_supervisor()
    chk("VAPID를 다시 넣으면 config.vapidPublicKey가 돌아옴", D(cfg(B)[1]).get("vapidPublicKey") == V["pub"])


# ============================================================ owner: 구독 주인(N5)
def owner_transfer():
    fresh("owner")
    B, C = U("B"), U("C")
    e1 = new_sub("o")
    put_sub(B, e1)
    s, b = put_sub(C, e1)
    chk("같은 endpoint를 다른 계정(C)이 등록 = 200", s == 200 and b == {}, (s, b))
    n = int(psql(f"SELECT count(*) FROM push_subscriptions WHERE endpoint = '{e1.endpoint}'"))
    chk("endpoint는 유일: 행 1개 · 주인 = C", n == 1 and subs_of(C.uid) == 1 and subs_of(B.uid) == 0, (n, subs_of(C.uid), subs_of(B.uid)))
    snd("A", ["B"], title="앞 사람")
    chk("[새는 곳] 앞 사람(B)에게 보내도 그 endpoint로 안 감", FAKE.quiet(e1.path, 0, 1.0), len(FAKE.reqs(e1.path)))
    snd("A", ["C"], title="새 주인")
    chk("새 주인(C)에게 보내면 그 endpoint로 감", FAKE.wait(e1.path, 1), len(FAKE.reqs(e1.path)))
    s, b = B.call("DELETE", "/push/subscription", {"endpoint": e1.endpoint})
    chk("DELETE /push/subscription = 200 · {} (내 것이 아니어도 에러 없음)", s == 200 and b == {}, (s, b))
    snd("A", ["C"], title="B가 지워 본 뒤")
    chk("[새는 곳] 남(B)이 지우려 해도 C의 구독은 그대로 — 또 감", FAKE.wait(e1.path, 2) and subs_of(C.uid) == 1, (len(FAKE.reqs(e1.path)), subs_of(C.uid)))
    C.call("DELETE", "/push/subscription", {"endpoint": e1.endpoint})
    chk("주인(C)이 지우면 행이 사라짐", subs_of(C.uid) == 0, subs_of(C.uid))
    snd("A", ["C"], title="지운 뒤")
    chk("지운 뒤에는 안 감", FAKE.quiet(e1.path, 2, 1.0), len(FAKE.reqs(e1.path)))
    s, b = B.call("DELETE", "/push/subscription", {"endpoint": "http://127.0.0.1:%d/sub/none" % FAKE_PORT})
    chk("없는 endpoint 지우기도 200 · {}", s == 200 and b == {}, (s, b))


def owner_logout():
    fresh("owner-logout")
    Bc = relogin("B")
    e2 = new_sub("o")
    put_sub(Bc, e2)
    snd("A", ["B"], title="로그인 중")
    chk("로그인 중에는 그 구독으로 감", FAKE.wait(e2.path, 1), len(FAKE.reqs(e2.path)))
    s = Bc.call("DELETE", "/users/session")[0]
    chk("로그아웃 = 2xx", ok(s), s)
    chk("로그아웃하면 그 세션의 구독 행이 지워짐", subs_of(U("B").uid) == 0, subs_of(U("B").uid))
    snd("A", ["B"], title="로그아웃 뒤")
    chk("[새는 곳] 로그아웃 뒤에는 그 endpoint로 안 감", FAKE.quiet(e2.path, 1, 1.0), len(FAKE.reqs(e2.path)))
    chk("로그아웃해도 받은 알림 목록에는 들어옴(sent)", "로그아웃 뒤" in titles(U("B")), titles(U("B")))


def owner_device():
    fresh("owner-device")
    B = U("B")
    Bc = relogin("B")
    e3, e4 = new_sub("o"), new_sub("o")
    put_sub(Bc, e3)
    put_sub(B, e4)
    chk("두 기기가 각자 구독을 등록 = 2행", subs_of(B.uid) == 2, subs_of(B.uid))
    s, b = B.call("GET", "/users/sessions")
    other = [x for x in L(D(b).get("items")) if not x.get("current")]
    chk("기기 목록에 다른 기기(current 아님) 1개", s == 200 and len(other) == 1, (s, len(other)))
    if len(other) != 1:
        return
    s = B.call("DELETE", f"/users/sessions/{other[0]['key']}")[0]
    chk("다른 기기에서 세션 끊기 = 2xx", ok(s), s)
    chk("끊긴 세션의 구독만 지워짐(2행 -> 1행 · 남은 것 = 이 기기 것)", subs_of(B.uid) == 1 and psql(f"SELECT endpoint FROM push_subscriptions WHERE user_id = {B.uid}") == e4.endpoint, subs_of(B.uid))
    snd("A", ["B"], title="기기 끊은 뒤")
    chk("이 기기(e4)로는 가고", FAKE.wait(e4.path, 1), len(FAKE.reqs(e4.path)))
    chk("[새는 곳] 끊긴 기기(e3)로는 안 감", FAKE.quiet(e3.path, 0, 1.0), len(FAKE.reqs(e3.path)))


def owner_session_row():
    fresh("owner-row")
    x = U("X")
    Xc = relogin("X")
    e5 = new_sub("o")
    put_sub(Xc, e5)
    sid = psql(f"SELECT id FROM user_sessions WHERE user_id = {x.uid} ORDER BY created_at DESC LIMIT 1")
    chk("방금 로그인한 세션 행을 찾음", bool(sid), sid)
    if not sid:
        return
    psql(f"DELETE FROM user_sessions WHERE id = '{sid}'")
    chk("세션 행을 DB에서 지우면(만료·정리 흉내) 구독 행도 같이 지워짐(참조 CASCADE)", subs_of(x.uid) == 0, subs_of(x.uid))
    snd("X", ["X"], title="세션 정리 뒤")
    chk("[새는 곳] 그 뒤에는 그 endpoint로 안 감", FAKE.quiet(e5.path, 0, 1.0), len(FAKE.reqs(e5.path)))


# ============================================================ inbox: 받은 알림 목록·읽음·지우기
def inbox_list():
    fresh("inbox-list")
    B = U("B")
    for i in range(1, 37):
        snd("A" if i % 2 else "C", ["B"], title=f"m{i}")
    s, b = inbox(B)
    its = L(b.get("items"))
    chk(f"목록 = 200 · 기본 {SIZE_DEF}개 · 최신순(m36 ... m7)", s == 200 and [x.get("title") for x in its] == [f"m{i}" for i in range(36, 6, -1)], (s, len(its), [x.get("title") for x in its[:3]]))
    chk("응답에 unread = 안 읽은 전체(쪽이 아니라 36)", b.get("unread") == 36, b.get("unread"))
    ids = [x.get("id") for x in its]
    chk("id는 내림차순(최신 = 큰 id)", ids == sorted(ids, reverse=True) and len(set(ids)) == len(ids), ids[:4])
    chk("항목마다 {id, senderName, title, body, link, readAt, createdAt}", all(INBOX_KEYS <= set(x) for x in its))
    chk("senderName = 보낸 사람(A·C) 닉네임", {x.get("senderName") for x in its} == {"pchk-a", "pchk-c"}, {x.get("senderName") for x in its})
    page1 = items_of(B, size=5)
    chk("size=5 = 5개(m36 ... m32)", [x.get("title") for x in page1] == [f"m{i}" for i in range(36, 31, -1)], [x.get("title") for x in page1])
    page2 = items_of(B, size=5, before=page1[-1].get("id") if page1 else 0)
    chk("before = 앞쪽 마지막 id -> 그보다 오래된 5개(m31 ... m27)", [x.get("title") for x in page2] == [f"m{i}" for i in range(31, 26, -1)], [x.get("title") for x in page2])
    chk("size=100 = 있는 만큼(36개)", len(items_of(B, size=100)) == 36)
    oldest = items_of(B, size=100)[-1].get("id")
    chk("가장 오래된 id를 before로 주면 빈 목록", items_of(B, before=oldest) == [], items_of(B, before=oldest)[:1])
    for q in ("size=0", "size=-1", "size=abc", "before=abc"):
        s, _ = B.call("GET", "/push/inbox?" + q)
        note(f"?{q} -> 상태 {s}(약속에 없음)")
        chk(f"?{q}: 서버 오류가 아님(200 또는 400)", s in (200, 400), s, extra=True)
    chk("로그인 없이 목록 = 401", I.anon().call("GET", "/push/inbox")[0] == 401)


def inbox_size():
    fresh("inbox-size")
    A = E.A
    n = 0
    while n < SIZE_MAX + 5:  # 분당 제한에 걸리지 않게 30개씩 보내고 supervisor를 다시 띄움
        for _ in range(min(RATE_MIN - 2, SIZE_MAX + 5 - n)):
            n += 1
            snd("A", ["A"], title=f"n{n}")
        if n < SIZE_MAX + 5:
            I.restart_supervisor()
    total = int(psql(f"SELECT count(*) FROM push_inbox WHERE user_id = {A.uid}"))
    chk(f"A에게 {SIZE_MAX + 5}개를 쌓음(DB 행 수)", total == SIZE_MAX + 5, total)
    chk(f"기본 size = {SIZE_DEF}개", len(items_of(A)) == SIZE_DEF, len(items_of(A)))
    chk(f"size={SIZE_MAX} = {SIZE_MAX}개", len(items_of(A, size=SIZE_MAX)) == SIZE_MAX, len(items_of(A, size=SIZE_MAX)))
    for sz in (SIZE_MAX + 1, 1000):
        s, b = inbox(A, size=sz)
        chk(f"size={sz} = 400이거나 {SIZE_MAX}개로 잘림(최대 {SIZE_MAX})", s == 400 or (s == 200 and len(L(b.get("items"))) <= SIZE_MAX), (s, len(L(b.get("items")))))
    s, b = inbox(A, size=SIZE_MAX)
    rest = items_of(A, size=SIZE_MAX, before=L(b.get("items"))[-1].get("id"))
    chk("100개 뒤 before로 이어서 읽으면 나머지 5개", len(rest) == 5 and rest[0].get("title") == "n5", (len(rest), [x.get("title") for x in rest[:1]]))


def inbox_read():
    fresh("inbox-read")
    B, A = U("B"), E.A
    for i in range(1, 6):
        snd("A", ["B"], title=f"r{i}")
    snd("A", ["A"], title="A의 것")
    its = items_of(B)
    chk("시작: B의 unread = 5", unread_of(B) == 5, unread_of(B))
    s, b = B.call("POST", "/push/inbox/read", {"ids": [its[0]["id"], its[1]["id"]]})
    chk("일부 읽음 = 200 · {unread: 3}", s == 200 and D(b).get("unread") == 3, (s, b))
    after = {x["id"]: x for x in items_of(B)}
    chk("읽은 둘은 readAt(숫자) · 나머지는 null", all(isinstance(after[i].get("readAt"), (int, float)) for i in (its[0]["id"], its[1]["id"])) and all(after[x["id"]].get("readAt") is None for x in its[2:]), {i: x.get("readAt") for i, x in after.items()})
    a_item = items_of(A)[0]
    s, b = B.call("POST", "/push/inbox/read", {"ids": [a_item["id"]]})
    chk("[새는 곳] 남(A)의 알림 id로 읽음 요청 = 에러 없이 무시 · A의 알림은 그대로 안 읽음", s in (200, 404) and items_of(A)[0].get("readAt") is None and unread_of(B) == 3, (s, items_of(A)[0].get("readAt"), unread_of(B)))
    s, b = B.call("POST", "/push/inbox/read", {"ids": [999999999]})
    note(f"없는 id로 읽음 요청 = 상태 {s}(약속에 없음)")
    chk("없는 id로 읽음 요청: 서버 오류 아님 · unread 그대로", s in (200, 404) and unread_of(B) == 3, (s, unread_of(B)), extra=True)
    s, b = B.call("POST", "/push/inbox/read", {"ids": "x"})
    chk("ids가 배열이 아니면 400", s == 400, (s, b), extra=True)
    s, b = B.call("POST", "/push/inbox/read", {})
    chk("ids 없음 = 전부 읽음 = 200 · {unread: 0}", s == 200 and D(b).get("unread") == 0, (s, b))
    chk("전부 읽은 뒤 모든 항목에 readAt", all(isinstance(x.get("readAt"), (int, float)) for x in items_of(B)))
    chk("남(A)의 안 읽은 알림은 그대로", unread_of(A) == 1, unread_of(A))
    chk("로그인 없이 읽음 = 401", I.anon().call("POST", "/push/inbox/read", {})[0] == 401)


def inbox_delete():
    fresh("inbox-delete")
    B, A, C = U("B"), E.A, U("C")
    for i in range(1, 5):
        snd("A", ["B"], title=f"d{i}")
    snd("A", ["A"], title="A의 것")
    snd("A", ["C"], title="C의 것")
    its = items_of(B)
    s, b = B.call("DELETE", f"/push/inbox/{its[0]['id']}")
    chk("하나 지우기 = 200 · {unread: 3}", s == 200 and D(b).get("unread") == 3, (s, b))
    chk("지운 알림은 목록에서 사라짐(3개 남음)", its[0]["id"] not in {x["id"] for x in items_of(B)} and n_items(B) == 3, n_items(B))
    s, b = B.call("DELETE", f"/push/inbox/{items_of(A)[0]['id']}")
    note(f"남의 알림 id로 지우기 = 상태 {s}(약속에 없음)")
    chk("[새는 곳] 남(A)의 알림 id로 지워도 A의 알림은 그대로", n_items(A) == 1 and s in (200, 404), (s, n_items(A)))
    s, b = B.call("DELETE", "/push/inbox/999999999")
    note(f"없는 id 지우기 = 상태 {s}(약속에 없음)")
    chk("없는 id 지우기: 서버 오류 아님", s in (200, 404), s, extra=True)
    s, b = B.call("DELETE", "/push/inbox")
    chk("전부 지우기 = 200 · {unread: 0}", s == 200 and D(b).get("unread") == 0, (s, b))
    chk("전부 지운 뒤 B의 목록은 비어 있음", items_of(B) == [])
    chk("[새는 곳] 남의 알림은 그대로(A 1개 · C 1개)", n_items(A) == 1 and n_items(C) == 1, (n_items(A), n_items(C)))
    chk("로그인 없이 지우기 = 401", I.anon().call("DELETE", "/push/inbox")[0] == 401 and I.anon().call("DELETE", "/push/inbox/1")[0] == 401)


def inbox_privacy():
    fresh("inbox-privacy")
    snd("A", ["B"], title="A가 B에게")
    snd("B", ["B"], title="B가 B에게")
    snd("B", ["D"], title="거절될 것")
    seen = {k: titles(U(k)) for k in "ABCDX"}
    chk("B의 목록 = 받은 둘(본인에게 보낸 것 포함)", set(seen["B"]) == {"A가 B에게", "B가 B에게"}, seen["B"])
    chk("[새는 곳] 보낸 사람(A)에게는 안 생김(A는 받은 게 없음)", seen["A"] == [], seen["A"])
    chk("[새는 곳] 남(C·X)의 목록에 안 보임", seen["C"] == [] and seen["X"] == [], (seen["C"], seen["X"]))
    chk("거절된 대상(D)에게는 기록 안 함", seen["D"] == [], seen["D"])
    its = items_of(U("B"), size=100, before=999999999)
    chk("before를 크게 줘도 남의 알림은 안 섞임", {x.get("title") for x in its} == {"A가 B에게", "B가 B에게"}, [x.get("title") for x in its])


# ============================================================ guest: 초대 링크 손님
def guest_all():
    w = fresh("guest")
    G = new_guest(w.z1.id)
    s, b = cfg(G)
    chk("손님 config = 200 · pushKey = nxp_ + 32자 hex", s == 200 and CFG_KEYS <= set(D(b)) and bool(re.fullmatch(r"nxp_[0-9a-f]{32}", str(D(b).get("pushKey")))), (s, sorted(D(b))))
    sb = new_sub("g")
    s, b = put_sub(G, sb)
    chk("손님 구독 등록 = 200", s == 200 and b == {}, (s, b))
    chk("손님 PUT /push/on = 200", G.call("PUT", "/push/on", {"on": False})[0] == 200 and G.call("PUT", "/push/on", {"on": True})[0] == 200)
    chk("손님 구역 끄기·켜기 = 200(든 구역)", G.call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": True})[0] == 200 and G.call("PUT", f"/push/zones/{w.z1.id}/mute", {"muted": False})[0] == 200)
    chk("손님 송신 키 만들기 = 403", G.call("POST", "/push/send-keys", {"name": "x"})[0] == 403)
    chk("손님 세션만으로 POST /push/send = 401(키가 있어야 함)", G.call("POST", "/push/send", {"title": "t"})[0] == 401)
    exp_send("A -> G(같은 구역 주인이 손님에게) 허용", "A", ["G"], ["G"], [])
    exp_send("B -> G(같은 구역) 허용", "B", ["G"], ["G"], [])
    exp_send("[새는 곳] D -> G(다른 구역) 거절", "D", ["G"], [], ["G"])
    chk("손님에게 간 푸시: 손님의 endpoint로 2번(A·B)", FAKE.wait(sb.path, 2), len(FAKE.reqs(sb.path)))
    its = items_of(G)
    chk("손님 받은 알림 목록 = 2개 · config.unread = 2", len(its) == 2 and unread_of(G) == 2, (len(its), unread_of(G)))
    s, b = G.call("POST", "/push/inbox/read", {"ids": [its[0]["id"]]}) if its else (0, None)
    chk("손님 읽음 = 200 · unread 1", s == 200 and D(b).get("unread") == 1, (s, b))
    s, b = G.call("DELETE", f"/push/inbox/{its[0]['id']}") if its else (0, None)
    chk("손님 지우기 = 200", s == 200, (s, b))
    s, b = G.call("GET", "/push/targets")
    note(f"손님이 세션으로 GET /push/targets = 상태 {s}(약속에 없음 — 손님은 보내지 못하지만 목록은 줄 수 있음)")
    chk("손님: 서버 오류 아님", s in (200, 401, 403), s, extra=True)


def guest_leave():
    w = fresh("guest-leave")
    G1, G2 = new_guest(w.z1.id), None
    s1 = new_sub("g")
    put_sub(G1, s1)
    s = G1.call("DELETE", "/users/session")[0]
    chk("손님이 나가기(로그아웃) = 2xx", ok(s), s)
    chk("나가면 그 손님의 구독 행이 지워짐", subs_of(G1.uid) == 0, subs_of(G1.uid))
    r = snd("A", ["G"], title="나간 뒤")
    note(f"나간 손님(구역에는 남음)에게 보내기 = sent {sorted(r.sent)} · rejected {sorted(r.rej)}(약속에 없음)")
    chk("[새는 곳] 나간 손님의 endpoint로는 안 감", FAKE.quiet(s1.path, 0, 1.0), len(FAKE.reqs(s1.path)))
    G2 = new_guest(w.z1.id)
    s2 = new_sub("g")
    put_sub(G2, s2)
    I.kick(w.z1.id, G2.uid)
    I.dead(G2)
    chk("주인이 손님을 내보내면 그 구독 행도 지워짐", subs_of(G2.uid) == 0, subs_of(G2.uid))
    r = snd("A", ["G"], title="내보낸 뒤")
    chk("[새는 곳] 내보낸 손님에게 보내기 = 거절(구역에서 빠짐)", r.s == 200 and r.sent == set() and r.rej == {"G"}, (r.s, r.b))
    chk("[새는 곳] 내보낸 손님의 endpoint로는 안 감", FAKE.quiet(s2.path, 0, 1.0), len(FAKE.reqs(s2.path)))


# ============================================================ signal: 소켓 PUSH:CHANGE {unread}
def signal_all():
    fresh("signal")
    A, B, C, Dd, X = E.A, U("B"), U("C"), U("D"), U("X")
    tA, tB1, tB2, tC, tD, tX = I.tab(A), I.tab(B), I.tab(B), I.tab(C), I.tab(Dd), I.tab(X)
    others = lambda *mine: [t for t in (tA, tB1, tB2, tC, tD, tX) if t not in mine]
    sig_watch("A가 B에게 보냄", lambda: snd("A", ["B"], title="s1"), [tB1, tB2], others(tB1, tB2), want=1)
    sig_watch("A가 B에게 또 보냄", lambda: snd("A", ["B"], title="s2"), [tB1, tB2], others(tB1, tB2), want=2)
    sig_watch("A가 자기에게 보냄", lambda: snd("A"), [tA], others(tA), want=1)
    sig_watch("보낸 사람(B)에게는 신호 없음: B -> A", lambda: snd("B", ["A"]), [tA], others(tA), want=2)
    sig_watch("거절된 보내기(B -> D)는 D에게 신호 없음", lambda: snd("B", ["D"]), [], [tD, tX, tC])
    sig_watch("[B, C]에게 한꺼번에", lambda: snd("A", ["B", "C"], title="둘"), [tB1, tB2, tC], others(tB1, tB2, tC))
    its = items_of(B)
    sig_watch("B가 일부 읽음", lambda: B.call("POST", "/push/inbox/read", {"ids": [its[0]["id"]]}), [tB1, tB2], others(tB1, tB2), want=2)
    sig_watch("B가 전부 읽음", lambda: B.call("POST", "/push/inbox/read", {}), [tB1, tB2], others(tB1, tB2), want=0)
    sig_watch("B가 하나 지움", lambda: B.call("DELETE", f"/push/inbox/{its[1]['id']}"), [tB1, tB2], others(tB1, tB2), want=0)
    sig_watch("B가 전부 지움", lambda: B.call("DELETE", "/push/inbox"), [tB1, tB2], others(tB1, tB2), want=0)
    sig_watch("C의 읽음은 B·A에게 신호 없음", lambda: C.call("POST", "/push/inbox/read", {}), [tC], others(tC), want=0)


# ============================================================ targets: GET /push/targets
def targets_all():
    w = fresh("targets", z1=(("B", 10), ("C", 20)), z2=(("B", 10), ("D", 10)))
    expect = {  # 보는 사람 -> {상대: 같이 닿는 구역 이름}
        "A": {"B": {"z1", "z2"}, "C": {"z1"}, "D": {"z2"}}, "B": {"A": {"z1", "z2"}, "C": {"z1"}, "D": {"z2"}},
        "C": {"A": {"z1"}, "B": {"z1"}}, "D": {"A": {"z2"}, "B": {"z2"}}, "X": {},
    }
    for who, want in expect.items():
        for mode, call in (("송신 키", lambda: bcall(skey(who), "GET", "/push/targets")), ("세션", lambda: U(who).call("GET", "/push/targets"))):
            s, b = call()
            rows = L(b)
            by = {LET.get(x.get("pushKey"), x.get("pushKey")): x for x in rows}
            selfs = [LET.get(x.get("pushKey")) for x in rows if x.get("self")]
            ok_shape = s == 200 and all(TARGET_KEYS <= set(x) for x in rows)
            chk(f"{who}의 보낼 수 있는 사람({mode}) = 본인 + {sorted(want) or '없음'} · self는 본인만", ok_shape and set(by) == set(want) | {who} and selfs == [who], (s, sorted(by), selfs))
            chk(f"{who}의 목록({mode}): 같이 닿는 구역 이름이 맞음 · 닉네임 = pchk-글자", ok_shape and all({z for z in by[k].get("zones", [])} == v and by[k].get("nickname") == f"pchk-{k.lower()}" for k, v in want.items() if k in by), {k: by[k].get("zones") for k in by})
    for label, call in (("키 없음", lambda: bcall(None, "GET", "/push/targets")), ("틀린 키", lambda: bcall("nxs_" + "x" * 43, "GET", "/push/targets")), ("세션도 키도 없음", lambda: I.anon().call("GET", "/push/targets"))):
        s = call()[0]
        chk(f"targets {label} = 401", s == 401, s)
    U("C").call("PUT", "/push/on", {"on": False})
    s, b = bcall(skey("B"), "GET", "/push/targets")
    note(f"C가 수신을 껐을 때 B의 targets에 C가 {'있음' if any(LET.get(x.get('pushKey')) == 'C' for x in L(b)) else '없음'}(약속에 없음)")


def targets_auth():
    fresh("targets-auth")
    r = snd("A", ["B"])
    chk("targets의 공개키로 보내면 sent(목록이 보내기와 같은 판정)", r.sent == {"B"}, (r.s, r.b))
    rows = L(bcall(skey("A"), "GET", "/push/targets")[1])
    keys = [x.get("pushKey") for x in rows]
    r2 = snd("A", keys, title="전부")
    chk("targets 목록의 모든 공개키에게 보내면 전부 sent(= 허용 판정과 targets가 같은 함수)", r2.s == 200 and set(r2.sent_list) == set(keys) and r2.rej == set(), (r2.s, len(keys), r2.b))


# ============================================================ limit: 보내기 횟수 제한
def limit_rate():
    fresh("limit")
    k1, k2 = skey("A"), mk("A", "둘째")[1]
    codes = [snd("A", key=(k1, k2)[i % 2], title=f"n{i}").s for i in range(RATE_MIN)]
    chk(f"분당 {RATE_MIN}번까지는 모두 200(키 둘을 번갈아)", codes == [200] * RATE_MIN, codes)
    r = snd("A", key=k2, title="31번째")
    chk(f"{RATE_MIN + 1}번째 = 429(제한은 키가 아니라 보내는 사람마다 합산)", r.s == 429, (r.s, r.b))
    r = snd("A", key=k1, title="31번째 다른 키")
    chk("429 상태에서 다른 키로도 429", r.s == 429, r.s)
    chk("[새는 곳] 429로 막힌 보내기는 알림을 안 남김: A의 알림 30개", n_items(E.A) == RATE_MIN, n_items(E.A))
    r = snd("B", ["B"], title="다른 사람")
    chk("다른 사람(B)은 따로 셈: 200", r.s == 200, (r.s, r.b))
    s, b = bcall(k1, "GET", "/push/targets")
    chk("제한은 보내기에만: 같은 키로 GET /push/targets는 200", s == 200, s, extra=True)
    skip("시간당 600번 제한", "분당 30에 막혀 한 시간 600번을 빠르게 못 채움")
    if os.environ.get("LIMIT_WAIT"):
        time.sleep(65)
        r = snd("A", key=k1, title="1분 뒤")
        chk("1분 뒤에는 다시 200", r.s == 200, (r.s, r.b))
    else:
        skip("분당 제한이 1분 뒤 풀림", "LIMIT_WAIT=1일 때만(65초 더 걸림)")


# ============================================================ members: 수신 공개키가 구역 사람·누가 와 있나 응답에 실림
def members_keys():
    w = fresh("members")
    G = new_guest(w.z1.id)
    pks = {k: D(cfg(U(k))[1]).get("pushKey") for k in "ABCDX"}
    pks["G"] = G.pk
    chk("회원·손님 6명의 수신 공개키가 모두 nxp_ + 32자 hex · 서로 다름", all(re.fullmatch(r"nxp_[0-9a-f]{32}", str(v)) for v in pks.values()) and len(set(pks.values())) == 6, {k: str(v)[:8] for k, v in pks.items()})
    row = psql("SELECT count(*), count(DISTINCT push_key), count(*) FILTER (WHERE push_key IS NULL OR push_key = '') FROM users").split("|")
    chk("DB users.push_key: 모든 행이 값이 있고 서로 다름", row[0] == row[1] and row[2] == "0", row)
    chk("config.pushKey = DB users.push_key", all(psql(f"SELECT push_key FROM users WHERE id = {(G if k == 'G' else U(k)).uid}") == v for k, v in pks.items()), pks.keys())
    chk("다시 로그인해도 같은 공개키(사람마다 고정)", D(cfg(relogin("B"))[1]).get("pushKey") == pks["B"])
    s, b = E.A.call("GET", f"/boards/{w.h}")
    zs = {z["name"]: {m["userId"]: m for m in z.get("members", [])} for z in D(b).get("zones", [])}
    z1 = zs.get("z1", {})
    chk("주인이 보는 구역 사람 응답: 구성원마다 pushKey가 있고 그 사람의 공개키", s == 200 and z1 and all(m.get("pushKey") == {U("B").uid: pks["B"], U("C").uid: pks["C"], G.uid: pks["G"]}.get(uid) for uid, m in z1.items()) and len(z1) == 3, {uid: str(m.get("pushKey"))[:8] for uid, m in z1.items()})
    s, b = Z.zput(w.z1.id, [("B", 10), ("C", 20)])
    people = list(I.people_in(b))
    if people:
        chk("구역 사람 바꾸기(PUT) 응답의 구성원에도 pushKey", all(m.get("pushKey") for m in people), [sorted(m) for m in people[:2]], extra=True)
    else:
        skip("구역 사람 바꾸기(PUT) 응답의 pushKey", "응답에 구성원 목록이 없음")


def members_views():
    w = fresh("members-presence")
    G = new_guest(w.z1.id)
    tabs = [I.tab(c, w.h) for c in (E.A, U("B"), U("C"), G, U("D"))]
    pks = {E.A.uid: PK["A"], U("B").uid: PK["B"], U("C").uid: PK["C"], G.uid: G.pk, U("D").uid: PK["D"]}
    z1_side = {E.A.uid, U("B").uid, U("C").uid, G.uid}
    for label, c, ids in (("주인 A", E.A, set(pks)), ("B(z1)", U("B"), z1_side), ("손님 G(z1)", G, z1_side)):
        wait_until(lambda: {x.get("userId") for x in L(c.call("GET", f"/boards/{w.h}/presence")[1])} == ids, 4)
        s, b = c.call("GET", f"/boards/{w.h}/presence")
        rows = L(b)
        chk(f"누가 와 있나({label}) = 200 · 항목마다 pushKey = 그 사람의 공개키", s == 200 and bool(rows) and all(x.get("pushKey") == pks.get(x.get("userId")) for x in rows), [(x.get("userId"), str(x.get("pushKey"))[:8]) for x in rows])
        chk(f"[새는 곳] 누가 와 있나({label}) = 주인 + 같은 구역 사람만(다른 구역 D의 공개키가 안 보임)", {x.get("userId") for x in rows} == ids, sorted(x.get("userId") for x in rows))


# ============================================================ 환경·도우미
def make_vapid():
    r = subprocess.run([Z.BIN["supervisor"], "-vapid"], capture_output=True, text=True, timeout=60, cwd=E.work, env=E.clean_env())
    got = F.vapid_lines(r.stdout + "\n" + r.stderr)
    chk("supervisor -vapid = 'VAPID_PUBLIC=…' 'VAPID_PRIVATE=…' 두 줄을 내고 끝남", r.returncode == 0 and bool(got), f"종료 {r.returncode} · 출력 {len(r.stdout)}+{len(r.stderr)}바이트(비밀키라 원문은 안 찍음)")
    if got:
        chk("공개키 = 압축 안 한 P-256 점 65바이트(첫 바이트 4) · 비밀키 = 32바이트(base64url)", F.vapid_shape_ok(*got), (len(got[0]), len(got[1])))
        V["pub"], V["priv"] = got
    elif F.HAVE_CRYPTO:
        V["pub"], V["priv"] = F.new_vapid()
        note("-vapid가 안 돼 시험용 VAPID 키쌍을 직접 만들어 씀")
    else:
        sys.exit("-vapid 실패 + python cryptography 없음 — VAPID 키를 만들 수 없음")


def setup_checks():
    chk("python cryptography가 있음(복호·서명 확인 가능)", F.HAVE_CRYPTO, "없으면 복호 항목은 SKIP", extra=True)
    sub = new_sub("self")
    try:
        urllib.request.urlopen(urllib.request.Request(sub.endpoint, data=b"x", method="POST"), timeout=3)
        got = FAKE.wait(sub.path, 1, 1)
    except Exception:
        got = False
    chk(f"가짜 푸시 서버 127.0.0.1:{FAKE_PORT}가 POST를 받아 기록함", got)
    tables = set(psql("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'push\\_%'").split())
    chk("마이그레이션: push_inbox·push_subscriptions·push_send_keys·push_zone_mutes 테이블", {"push_inbox", "push_subscriptions", "push_send_keys", "push_zone_mutes"} <= tables, sorted(tables))
    cols = set(psql("SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name IN ('push_key', 'push_on')").split())
    chk("마이그레이션: users.push_key·users.push_on 열", cols == {"push_key", "push_on"}, sorted(cols))
    chk("계정 5개(A~X)가 만들어지고 각자 config.pushKey가 있음", len(E.U) == 5 and all(PK.get(k) for k in "ABCDX"), PK.keys())
    FAKE.reset()


GROUPS = [
    ("keys", "송신 키", [keys_basic, keys_edit, keys_scope, keys_limits]),
    ("send", "보내기", [send_basic, send_fields, send_link, send_to, send_auth]),
    ("allow", "허용 판정", [allow_matrix, allow_mixed, allow_hidden, allow_change]),
    ("prefs", "수신 설정", [prefs_config, prefs_on, prefs_mute, prefs_mute_scope]),
    ("sub", "구독·전송", [sub_deliver, sub_multi, sub_gone, sub_hosts, sub_limit, sub_payload, sub_vapid_off]),
    ("owner", "구독 주인(N5)", [owner_transfer, owner_logout, owner_device, owner_session_row]),
    ("inbox", "받은 알림", [inbox_list, inbox_size, inbox_read, inbox_delete, inbox_privacy]),
    ("guest", "손님", [guest_all, guest_leave]),
    ("signal", "소켓 신호", [signal_all]),
    ("targets", "보낼 수 있는 사람", [targets_all, targets_auth]),
    ("limit", "횟수 제한", [limit_rate]),
    ("members", "수신 공개키 노출", [members_keys, members_views]),
]


def run_fn(fn):
    try:
        fn()
    except Exception as e:
        tb = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == __file__] or traceback.extract_tb(e.__traceback__)
        chk(f"{fn.__name__} 실행 중 예외", False, f"{e!r} (줄 {tb[-1].lineno})")
    if E.proc is None or E.proc.poll() is not None:
        chk(f"{fn.__name__} 뒤에 supervisor가 살아 있음", False, E.log_tail())
        E.proc = None
        E.start_supervisor()


def port_busy(port):
    return "LISTEN" in subprocess.run(["ss", "-ltn", f"sport = :{port}"], capture_output=True, text=True).stdout


def build_supervisor():
    given = os.environ.get("SUPERVISOR_BIN")
    if given:
        Z.BIN["supervisor"] = given
        return
    if not Z.BIN_DIR[0]:
        Z.BIN_DIR[0] = tempfile.mkdtemp(prefix="pushchk-bin-", dir="/tmp")
    Z.BIN["supervisor"] = f"{Z.BIN_DIR[0]}/supervisor"
    subprocess.run(["go", "build", "-o", Z.BIN["supervisor"], "./cmd/supervisor"], cwd=Z.CORE, check=True)


def main():
    unknown = [k for k in Z.ONLY if k not in {g[0] for g in GROUPS}]
    busy = [p for p in (Z.PORT, FAKE_PORT) if port_busy(p)]
    if unknown or busy:
        shutil.rmtree(E.work, ignore_errors=True)  # import 때 만든 빈 작업 폴더
        sys.exit(f"모르는 묶음: {unknown}" if unknown else f"포트 사용 중: {busy}")
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))  # 끊겨도 finally로 정리
    t0 = time.time()
    times = {}
    try:
        Z.GROUP[0] = "환경·도우미"
        print("\n[환경·도우미]", flush=True)
        build_supervisor()
        make_vapid()
        E.prepare()
        BASE_ENV[0] = Path(E.env_file).read_text()
        write_env(vapid=True)
        FAKE.start()
        E.start_supervisor()
        for k in "ABCDX":
            E.U[k] = E.make_user(f"pchk-{k.lower()}")
        E.A = E.U["A"]
        for k, c in E.U.items():
            c.pk = D(cfg(c)[1]).get("pushKey")
            PK[k], LET[c.pk] = c.pk, k
        run_fn(setup_checks)
        if not os.environ.get("SETUP_ONLY"):
            for key, title, fns in GROUPS:
                if Z.ONLY and key not in Z.ONLY:
                    continue
                Z.GROUP[0] = title
                print(f"\n[{title}]", flush=True)
                g0 = time.time()
                for fn in fns:
                    run_fn(fn)
                times[title] = time.time() - g0
                I.close_extra_tabs()
        Z.GROUP[0] = "전체"
        print("\n[전체]", flush=True)
        chk("시험 내내 서버 오류(5xx) 응답이 한 번도 없었음", not Z.SERVER_ERRORS, Z.SERVER_ERRORS[:5])
        log = Path(E.log).read_text(errors="replace")
        leaked = [i for i, k in enumerate(ALL_KEYS) if k and k in log]
        chk("[새는 곳] supervisor 로그에 송신 키 원문이 없음", not leaked, f"새어 나간 키 {len(leaked)}개(원문은 안 찍음)", extra=True)
        chk("[새는 곳] supervisor 로그에 VAPID 비밀키 원문이 없음", not V["priv"] or V["priv"] not in log, "있음", extra=True)
        Z.print_table()
        lines = [l for l in log.splitlines() if "panic" in l.lower()]
        print(f"\nsupervisor 로그 panic 줄 {len(lines)}개(거절 응답도 panic 경로를 씀)")
        print("묶음별 걸린 시간: " + " · ".join(f"{k} {v:.0f}초" for k, v in times.items()))
        print(f"걸린 시간 {time.time() - t0:.0f}초")
    finally:
        FAKE.stop()
        E.cleanup()
        if Z.BIN_DIR[0] and not os.environ.get("KEEP"):
            shutil.rmtree(Z.BIN_DIR[0], ignore_errors=True)
        left_db = psql(f"SELECT count(*) FROM pg_database WHERE datname = '{DB}'", "workspace")
        print(f"정리: 남은 프로세스 {E.leftovers()}개 · 임시 DB {left_db}개 · {Z.PORT} {'사용 중' if port_busy(Z.PORT) else '비어 있음'} · {FAKE_PORT} {'사용 중' if port_busy(FAKE_PORT) else '비어 있음'} · 작업 폴더 {'남음' if os.path.exists(E.work) else '지움'}", flush=True)
    sys.exit(1 if any(r[2] == "FAIL" for r in Z.RESULTS) else 0)


if __name__ == "__main__":
    main()
