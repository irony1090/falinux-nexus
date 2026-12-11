#!/usr/bin/env python3
# supervisor 초대 링크·손님·누가 와 있나(S4) 확인 — 기준 = 약속 문서 obsidian-vault/REF-react-rework-s4.md (초대-1 ~ 초대-7, S4-Q1 ~ Q4)
# 격리 환경(임시 DB·supervisor 5051·정리)과 도우미는 zones.py를 그대로 import한다(zones.py·links.py와 동시에 돌리지 않는다). worker는 안 쓴다
# 실행: python3 scripts/check/supervisor/invites.py   (필요: docker postgres15, python websockets, go)
# 환경변수: ONLY=make,info,member,guest,wall,end,members,presence,race(골라 실행)  SUPERVISOR_BIN(빌드 건너뜀·변이 빌드)  KEEP=1  RACE_ROUNDS=20
#          SETUP_ONLY=1 (S4 구현 없이 환경 띄우기·도우미·정리만 확인)
# 계정: A = 탁자 주인(첫 회원 = 관리자) · B·C·D = 구역에 넣어 보는 회원 · X = 구역에 없는 회원 · 손님 = 링크로 만든 계정
# 문서에 없는 동작을 가정한 항목은 "(약속 밖)"으로 표시한다. 막혀야 할 것이 되면 항목 이름에 [새는 곳]을 붙인다
# 문서에 없던 모양(응답·열림 목록·상태 코드)은 2단계 답(brief-s4-4-stage2.md)으로 확정해 그대로 판정한다
import copy, json, os, re, secrets, shutil, signal, subprocess, sys, threading, time, traceback, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from types import SimpleNamespace

for _k in [k for k in os.environ if k.startswith("CLAUDE")]:  # 띄우는 프로세스(go·docker·supervisor)에 안 넘어가게
    del os.environ[_k]
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import zones as Z  # noqa: E402
from zones import D, E, L, LOOP, U, chk, mk_node, mkzone, new_board, note, ocard, ok, patchc, psql, race, reject, uid_of, uniq, wait_until, zdel, zput  # noqa: E402

# ---- 약속 문서의 값 ----
TTL_MIN, TTL_MAX, TTL_DEF = 600, 30 * 86400, 3600  # 기간 10분 ~ 30일(S4-Q2)
LINK_MAX, GUEST_MAX, MEMBER_MAX, NAME_MAX = 10, 30, 100, 20
SWEEP_WAIT = 75  # 정리 고루틴 = 많아야 1분 뒤에 깸(초대-6)
# ---- 문서에 없어 2단계에서 확정한 이름 ----
SESSION_END = "SESSION:END"  # internal/protocol MsgSessionEnd
PRESENCE = "BOARD:PRESENCE"  # 새 신호 {hash}
ZONES_CHANGE, BOARDS_CHANGE, CARDS_CHANGE = "ZONES:CHANGE", "BOARDS:CHANGE", "CARDS:CHANGE"
LINK_KEYS = {"id", "token", "level", "allowGuest", "expiresAt", "guests"}  # 만들기 응답·목록 항목
NOT_FOUND = {"message": "링크를 찾을 수 없습니다", "type": "CLIENT"}  # 없음·지남·끊김(supervisor 공통 오류 모양)
NONAME = object()


def expires_in(seconds):
    return int(seconds)  # expiresIn 단위 = 초


def parse_time(v):
    # expiresAt = unix 초 숫자
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v < 1e11 else None


# ============================================================ HTTP·소켓 도우미
def anon():
    return Z.Client()


def clone(c):
    # 같은 쿠키의 사본 — 로그아웃 응답이 원본의 쿠키를 지워도 옛 쿠키로 다시 찔러 본다
    n = Z.Client()
    for ck in c.jar:
        n.jar.set_cookie(copy.copy(ck))
    n.uid, n.name = c.uid, c.name
    return n


def raw(c, method, path, body=None):
    # (상태, 본문 바이트) — "본문까지 같은 404" 비교용
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(Z.API + path, data=data, method=method)
    req.add_header("User-Agent", Z.UA)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with c.op.open(req, timeout=30) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        b = e.read()
        if e.code >= 500:
            Z.SERVER_ERRORS.append((method, path, e.code, b[:120].decode(errors="replace")))
        return e.code, b


def as_json(b):
    try:
        return json.loads(b)
    except ValueError:
        return None


def me_of(c):
    return c.call("GET", "/users/session")


def dead(c, timeout=3.0):
    # 그 쿠키가 401이 되었는지(끊기는 커밋 뒤라 잠깐 기다림)
    return wait_until(lambda: me_of(c)[0] == 401, timeout) is not None


class LTab(Z.Tab):
    # 끊김까지 기록하는 탭
    def __init__(self, client):
        self.closed = threading.Event()
        super().__init__(client)

    def _read(self):
        try:
            super()._read()
        finally:
            self.closed.set()


def tab(c, h=None):
    t = LTab(c)
    E.tabs.append(t)
    if h:
        t.view(h)
    return t


def check_ended(label, t, timeout=5.0):
    wait_until(t.closed.is_set, timeout)
    n = len(t.since(0, SESSION_END))
    return chk(f"{label}: 소켓에 {SESSION_END} 후 끊김", n >= 1 and t.closed.is_set(), f"{SESSION_END} {n}번 · 끊김 {t.closed.is_set()}")


def tab_alive(t):
    return not t.closed.is_set() and not t.since(0, SESSION_END)


def socket_refused(c):
    try:
        t = LTab(c)
    except Exception:
        return True
    E.tabs.append(t)
    return False


def got(t, mark, typ, h, timeout=3.0):
    return wait_until(lambda: Z.sigs(t, mark, typ, h), timeout) or []


def quiet(label, act, tabs, typ, h, extra=False):
    # act 뒤에 tabs 누구도 typ 신호를 안 받는지
    time.sleep(0.5)
    marks = [t.mark() for t in tabs]
    act()
    time.sleep(1.0)
    stray = [(i, len(Z.sigs(t, m, typ, h))) for i, (t, m) in enumerate(zip(tabs, marks)) if Z.sigs(t, m, typ, h)]
    chk(f"{label} -> {typ} 신호 없음", not stray, f"받은 탭 (번호,횟수) = {stray}", extra=extra)


# ============================================================ 초대 API 도우미
def link_post(zid, c=None, **body):
    return (c or E.A).call("POST", f"/zones/{zid}/invites", body)


def mklink(zid, level=10, allow=True, ttl=TTL_DEF):
    s, b = link_post(zid, level=level, expiresIn=expires_in(ttl), allowGuest=allow)
    assert ok(s) and D(b).get("token") and D(b).get("id"), ("링크 만들기", s, b)
    return SimpleNamespace(id=b["id"], token=b["token"], zid=zid, raw=b)


def link_list(zid, c=None):
    # (상태, 배열 — 배열이 아니면 None)
    s, b = (c or E.A).call("GET", f"/zones/{zid}/invites")
    return s, b if isinstance(b, list) else None


def link_ids(zid):
    s, items = link_list(zid)
    return {x["id"] for x in items} if s == 200 and items is not None else None


def link_del(lid, c=None):
    return (c or E.A).call("DELETE", f"/invites/{lid}")


def kick(zid, uid, c=None):
    return (c or E.A).call("DELETE", f"/zones/{zid}/guests/{uid}")


def info(token, c=None):
    return (c or anon()).call("GET", f"/invites/{urllib.parse.quote(token, safe='')}")


def accept(token, c=None, name=NONAME):
    body = {} if name is NONAME else {"guestName": name}
    return (c or anon()).call("POST", f"/invites/{urllib.parse.quote(token, safe='')}/accept", body)


def join(link, name=None):
    # 세션 없이 손님으로 들어온 Client
    c = anon()
    s, b = accept(link.token, c, name or uniq("손님"))
    assert ok(s), ("손님 들어오기", s, b)
    s, me = me_of(c)
    assert s == 200, ("손님 세션", s, me)
    c.uid, c.name = me["id"], me["nickname"]
    return c


def accept_cookies(token, name):
    # 세션 없는 손님 들어오기 -> (상태, Set-Cookie 헤더들, 받은 쿠키를 든 Client)
    c = anon()
    req = urllib.request.Request(Z.API + f"/invites/{urllib.parse.quote(token, safe='')}/accept", data=json.dumps({"guestName": name}).encode(), method="POST")
    req.add_header("User-Agent", Z.UA)
    req.add_header("Content-Type", "application/json")
    try:
        with c.op.open(req, timeout=30) as r:
            return r.status, r.headers.get_all("Set-Cookie") or [], c
    except urllib.error.HTTPError as e:
        e.read()
        if e.code >= 500:
            Z.SERVER_ERRORS.append(("POST", "/invites/accept", e.code, ""))
        return e.code, e.headers.get_all("Set-Cookie") or [], c


def full_refused(label, token, h):
    # 찾음-F5-1(가득 찬 구역의 손님 쿠키): 409에는 세션 쿠키가 없고, 로그인 안 된 것으로 남으며, 계정·세션 행이 안 남는다
    mark, sessions = last_id(), count("user_sessions")
    s, cookies, c = accept_cookies(token, uniq("가득"))
    chk(f"{label} = 409 · 손님 계정·로그인 세션 행이 안 남음", s == 409 and new_guests(mark) == 0 and count("user_sessions") == sessions, (s, new_guests(mark), sessions, count("user_sessions")))
    chk(f"[새는 곳] {label}: 그 응답에 세션 쿠키(Set-Cookie)가 없음", not cookies and not list(c.jar), ([x.split("=", 1)[0] for x in cookies], [k.name for k in c.jar]))
    got_s = (me_of(c)[0], c.call("GET", f"/boards/{h}")[0], c.call("GET", f"/boards/{h}/presence")[0])
    chk(f"[새는 곳] {label}: 받은 것으로 손님 요청(내 세션·탁자·누가 와 있나)을 해도 401", got_s == (401, 401, 401), got_s)


def guest_cookie_ok(label, token, h):
    # 대조: 가득 차지 않으면 쿠키가 생기고 그 쿠키로 탁자를 본다
    s, cookies, c = accept_cookies(token, uniq("쿠키"))
    got_s = (me_of(c)[0], c.call("GET", f"/boards/{h}")[0])
    chk(f"{label} = 2xx · 세션 쿠키가 생기고 그 쿠키로 내 세션·탁자 읽기 200", ok(s) and bool(cookies) and bool(list(c.jar)) and got_s == (200, 200), (s, len(cookies), got_s))


# ============================================================ DB 도우미(임시 DB만)
def zrows(zid):
    # 구역 사람 행 {user_id: (level, invite_id 또는 None)}
    out = psql(f"SELECT user_id, level, COALESCE(invite_id, 0) FROM zone_members WHERE zone_id = {zid}")
    return {int(a): (int(b), int(c) or None) for a, b, c in (line.split("|") for line in out.splitlines())}


def count(sql_from):
    return int(psql(f"SELECT count(*) FROM {sql_from}"))


def count_val(sql):
    return int(psql(sql))


def last_id():
    return count_val("SELECT COALESCE(max(id), 0) FROM users")


def new_guests(mark):
    # mark 뒤에 생긴 손님 수. 전체 수 비교는 앞 묶음의 구역 없는 손님을 정리 고루틴이 아무 때나 지워 흔들린다
    return count(f"users WHERE is_guest AND id > {mark}")


def user_row(uid):
    out = psql(f"SELECT is_guest, nickname, identification = '', password = '', email = '' FROM users WHERE id = {uid}")
    if not out:
        return None
    g, nick, i, p, m = out.split("|")
    return dict(guest=g == "t", nickname=nick, no_ident=i == "t", no_password=p == "t", no_email=m == "t")


def sessions_of(uid):
    return count(f"user_sessions WHERE user_id = {uid}")


def link_rows(lid):
    return count(f"zone_invites WHERE id = {lid}")


def expire(lid):
    psql(f"UPDATE zone_invites SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = {lid}")


def orphan_guests(prefix):
    # 닉네임이 prefix로 시작하는 손님 중 어느 구역에도 안 든 것
    return count(f"users u WHERE u.is_guest AND u.nickname LIKE '{prefix}%' AND NOT EXISTS (SELECT 1 FROM zone_members m WHERE m.user_id = u.id)")


# ============================================================ 탁자 도우미
def stage(name, mem=()):
    h = new_board(E.A, name)
    return h, mkzone(h, 2000, 2000, 2000, 1500, mem, name=name)


def zone2(h, mem=()):
    return mkzone(h, 6000, 2000, 2000, 1500, mem, name="둘째")


def board(c, h):
    s, b = c.call("GET", f"/boards/{h}")
    return s, D(b)


def shared_of(c):
    s, b = c.call("GET", "/boards/shared")
    return {x.get("hash") for x in L(b)} if s == 200 else {f"상태 {s}"}


def zlevels(c, h):
    s, b = board(c, h)
    return {z["id"]: z["level"] for z in b.get("zones", [])} if s == 200 else s


def members(h, zid):
    # 주인이 보는 구역 사람 {userId: 항목}
    return {m["userId"]: m for m in Z.zones_of(E.A, h)[zid].get("members", [])}


def drop_boards():
    # 묶음 사이 정리: A의 탁자(기본 제외)를 지워 앞 묶음의 구역·카드 권한이 남지 않게
    for bd in L(E.A.call("GET", "/boards")[1]):
        if not bd["isDefault"]:
            E.A.call("DELETE", f"/boards/{bd['hash']}")


def close_extra_tabs():
    for t in E.tabs[len(E.T):]:
        t.close()
    del E.tabs[len(E.T):]


def restart_supervisor(between=None):
    E.stop_supervisor()
    if between:
        between()
    E.start_supervisor()


def people_in(obj):
    # 응답 어디에 있든 닉네임을 가진 항목을 모두(응답 모양에 안 기댐)
    if isinstance(obj, dict):
        if "nickname" in obj:
            yield obj
        for v in obj.values():
            yield from people_in(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from people_in(v)


# ============================================================ make: 링크 만들기·목록·끊기
def make_basic():
    h, z = stage("make", [("B", 10)])
    t0 = time.time()
    s, b = link_post(z.id, level=20, expiresIn=expires_in(TTL_DEF))
    b = D(b)
    chk("링크 만들기(주인) = 201", s == 201, (s, b))
    chk("응답 = {id, token, level, allowGuest, expiresAt, guests: 0}", set(b) == LINK_KEYS and b.get("guests") == 0 and isinstance(b.get("id"), int), b if set(b) != LINK_KEYS else b.get("guests"))
    chk("allowGuest를 안 보내면 꺼짐(S4-Q1)", b.get("allowGuest") is False, b.get("allowGuest"))
    chk("level = 보낸 값", b.get("level") == 20, b.get("level"))
    exp = parse_time(b.get("expiresAt"))
    chk("expiresAt = 지금 + expiresIn(±30초)", exp is not None and abs(exp - (t0 + TTL_DEF)) < 30, b.get("expiresAt"))
    tok = str(b.get("token", ""))
    shaped = bool(re.fullmatch(r"[A-Za-z0-9_-]{43}", tok))
    chk("토큰 = base64url 43자(무작위 32바이트)", shaped, f"길이 {len(tok)}")
    l1 = SimpleNamespace(id=b.get("id"), token=tok)
    if shaped:
        chk("[새는 곳] DB의 zone_invites 어느 열에도 토큰 원문이 없음(hash + 암호화 보관)", count(f"zone_invites i WHERE strpos(i::text, '{tok}') > 0") == 0)
    l2 = mklink(z.id, level=10, allow=True)
    chk("토큰은 만들 때마다 다름", l2.token != l1.token)
    chk("allowGuest: true가 응답에 그대로", l2.raw.get("allowGuest") is True, l2.raw.get("allowGuest"))
    s, items = link_list(z.id)
    by = {x["id"]: x for x in items or []}
    chk("목록 = 200 · 만든 링크 둘", s == 200 and set(by) == {l1.id, l2.id}, (s, items))
    chk("목록에 토큰이 다시 보임(S4-Q3)", by.get(l1.id, {}).get("token") == l1.token and by.get(l2.id, {}).get("token") == l2.token)
    chk("목록의 level·allowGuest·expiresAt = 만들 때 값", by.get(l1.id, {}).get("level") == 20 and by.get(l1.id, {}).get("allowGuest") is False and by.get(l2.id, {}).get("allowGuest") is True and parse_time(by.get(l1.id, {}).get("expiresAt")) is not None and abs(parse_time(by[l1.id]["expiresAt"]) - (exp or 0)) < 2, by)
    G = join(l2)
    s2, _ = accept(l2.token, U("X"))
    assert ok(s2), ("회원 들어오기", s2)
    s, items = link_list(z.id)
    by = {x["id"]: x for x in items or []}
    chk("목록 항목 = {id, token, level, allowGuest, expiresAt, guests}", bool(by) and all(set(x) == LINK_KEYS for x in by.values()), [sorted(x) for x in by.values()])
    chk("목록에 링크마다 손님 수: 손님 1명 링크 = 1(회원 들어옴은 안 셈) · 손님 없는 링크 = 0", by.get(l2.id, {}).get("guests") == 1 and by.get(l1.id, {}).get("guests") == 0, {k: v.get("guests") for k, v in by.items()})
    s, _ = link_del(l1.id)
    chk("끊기(주인) = 2xx", ok(s), s)
    chk("끊은 링크는 목록·DB에 없음 · 다른 링크는 남음", link_ids(z.id) == {l2.id} and link_rows(l1.id) == 0, (link_ids(z.id), link_rows(l1.id)))
    chk("같은 링크 다시 끊기 = 404", link_del(l1.id)[0] == 404)
    chk("다른 링크를 끊어도 손님은 그대로", me_of(G)[0] == 200)


def make_auth():
    h, z = stage("make-auth", [("B", 10), ("C", 20), ("D", 30)])
    z2 = zone2(h)
    link = mklink(z.id)
    G = join(link)
    body = {"level": 10, "expiresIn": expires_in(TTL_DEF), "allowGuest": True}
    for who, c, want in (("B(구역 보기)", U("B"), 403), ("C(조작)", U("C"), 403), ("D(편집)", U("D"), 403), ("X(남)", U("X"), 404), ("손님", G, 403), ("로그인 없음", anon(), 401)):
        for act, fn in (("만들기", lambda: c.call("POST", f"/zones/{z.id}/invites", body)), ("목록", lambda: c.call("GET", f"/zones/{z.id}/invites")), ("끊기", lambda: link_del(link.id, c))):
            s = fn()[0]
            chk(f"{'[새는 곳] ' if ok(s) else ''}{who}의 링크 {act} = {want}", s == want, s)
    s = link_post(z2.id, c=U("B"), **body)[0]
    chk("같은 탁자의 방문자(그 구역에는 없음)의 링크 만들기 = 403", s == 403, s)
    chk("거절된 시도 뒤 링크는 그대로 하나 · 손님도 그대로", link_ids(z.id) == {link.id} and link_ids(z2.id) == set() and me_of(G)[0] == 200, (link_ids(z.id), link_ids(z2.id)))
    chk("없는 구역에 만들기·목록 = 404", link_post(999999999, **body)[0] == 404 and link_list(999999999)[0] == 404, (link_post(999999999, **body)[0], link_list(999999999)[0]))
    chk("없는 링크 끊기 = 404", link_del(999999999)[0] == 404, link_del(999999999)[0])


def make_limits():
    h, z = stage("make-limit")
    for lv in (10, 20, 30):
        s, b = link_post(z.id, level=lv, expiresIn=expires_in(TTL_DEF), allowGuest=True)
        chk(f"단계 {lv} 링크 만들기 = 2xx", ok(s) and D(b).get("level") == lv, (s, b))
        if ok(s):
            link_del(b["id"])
    for lv in (0, 5, 15, 25, 40, -10):
        s = link_post(z.id, level=lv, expiresIn=expires_in(TTL_DEF))[0]
        chk(f"단계 {lv} = 400", s == 400, s)
    s = link_post(z.id, expiresIn=expires_in(TTL_DEF))[0]
    chk("level 빠짐 = 400", s == 400, s, extra=True)
    for ttl, good in ((TTL_MIN, True), (TTL_MAX, True), (TTL_MIN - 1, False), (TTL_MAX + 1, False), (0, False), (-1, False)):
        s, b = link_post(z.id, level=10, expiresIn=expires_in(ttl))
        chk(f"expiresIn {ttl}초 = {'2xx' if good else 400}", ok(s) if good else s == 400, (s, b))
        if ok(s):
            link_del(b["id"])
    s = link_post(z.id, level=10, allowGuest=True)[0]
    chk("expiresIn 빠짐 = 400(꼭 정해야 함, S4-Q2)", s == 400, s)
    chk("거절된 시도가 링크를 남기지 않음", link_ids(z.id) == set(), link_ids(z.id))
    made = [mklink(z.id) for _ in range(LINK_MAX)]
    s, b = link_post(z.id, level=10, expiresIn=expires_in(TTL_DEF))
    chk(f"살아 있는 링크 {LINK_MAX}개 뒤 하나 더 = 400", s == 400 and len(link_ids(z.id) or ()) == LINK_MAX, (s, b))
    other = zone2(h)
    chk("한계는 구역마다: 다른 구역에는 만들어짐", ok(link_post(other.id, level=10, expiresIn=expires_in(TTL_DEF))[0]))
    link_del(made[0].id)
    s = link_post(z.id, level=10, expiresIn=expires_in(TTL_DEF))[0]
    chk("하나 끊으면 다시 만들 수 있음", ok(s), s)
    expire(made[1].id)
    ids = link_ids(z.id)
    chk("지난 링크는 (정리 전이어도) 목록에 없음", ids is not None and made[1].id not in ids, ids)
    s = link_post(z.id, level=10, expiresIn=expires_in(TTL_DEF))[0]
    chk("지난 링크는 한계에 안 셈: 새로 만들어짐", ok(s), s)


# ============================================================ info: GET /invites/:token
def info_values():
    h = new_board(E.A, "info")
    z = mkzone(h, 2000, 2000, 2000, 1500, [("B", 10)], name="초대 구역")
    l20 = mklink(z.id, level=20, allow=False)
    lg = mklink(z.id, level=10, allow=True)
    mark = last_id()
    c = anon()
    s, b = info(l20.token, c)
    b = D(b)
    chk("로그인 없이 링크 정보 = 200", s == 200, (s, b))
    chk("응답 = {ownerNickname, zoneName, level, allowGuest, expiresAt, me}", {"ownerNickname", "zoneName", "level", "allowGuest", "expiresAt", "me"} <= set(b), sorted(b))
    chk("값: 주인 닉네임·구역 이름·단계·allowGuest 꺼짐", (b.get("ownerNickname"), b.get("zoneName"), b.get("level"), b.get("allowGuest")) == (E.A.name, "초대 구역", 20, False), b)
    chk("expiresAt = 링크의 값", parse_time(b.get("expiresAt")) is not None and abs(parse_time(b["expiresAt"]) - (parse_time(l20.raw.get("expiresAt")) or 0)) < 2, (b.get("expiresAt"), l20.raw.get("expiresAt")))
    chk("allowGuest 켠 링크는 true", D(info(lg.token)[1]).get("allowGuest") is True)
    chk("로그인 없음 -> me = none", b.get("me") == "none", b.get("me"))
    G = join(lg)
    h2, z2 = stage("info-other")
    G2 = join(mklink(z2.id))
    for who, cl, want in (("주인", E.A, "owner"), ("구역에 든 회원", U("B"), "member"), ("구역에 없는 회원(가정: 로그인한 회원이면 member)", U("X"), "member"), ("이 링크로 들어온 손님", G, "guest"), ("다른 링크의 손님", G2, "guest")):
        s, x = info(l20.token, cl)
        chk(f"{who} -> me = {want}", s == 200 and D(x).get("me") == want, (s, x))
    chk("링크 정보 읽기는 세션·계정·사람 행을 만들지 않음", me_of(c)[0] == 401 and new_guests(mark) == 2 and uid_of("X") not in zrows(z.id), (me_of(c)[0], new_guests(mark)))
    s, body = raw(anon(), "GET", f"/invites/{lg.token}")
    chk("[새는 곳] 링크 정보에 탁자 hash·사람 목록이 안 실림", s == 200 and h.encode() not in body and b"members" not in body and b"zchk-b" not in body, body[:200], extra=True)


def info_404():
    h, z = stage("info-404")
    cut = mklink(z.id)
    link_del(cut.id)
    old = mklink(z.id)
    expire(old.id)
    h2, z2 = stage("info-404-zone")
    gone = mklink(z2.id)
    zdel(z2.id)
    bad = {"없는 토큰": secrets.token_urlsafe(32), "끊긴 링크": cut.token, "지난 링크": old.token, "지워진 구역의 링크": gone.token, "짧은 토큰": "abc"}
    mark = last_id()
    for who, cl in (("로그인 없음", anon()), ("회원 X", U("X"))):
        res = {k: raw(cl, "GET", f"/invites/{t}") for k, t in bad.items()}
        chk(f"{who}: 정보 읽기 {len(bad)}종 모두 404", all(s == 404 for s, _ in res.values()), {k: s for k, (s, _) in res.items()})
        chk(f"{who}: 404 본문까지 모두 같음", len({b for _, b in res.values()}) == 1, {k: b[:80] for k, (_, b) in res.items()})
        chk(f"{who}: 404 본문 = {{message: 링크를 찾을 수 없습니다, type: CLIENT}}", all(as_json(b) == NOT_FOUND for _, b in res.values()), {k: b[:80] for k, (_, b) in res.items()})
    for who, cl, body in (("로그인 없음·이름 없음", anon(), {}), ("로그인 없음·이름 있음", anon(), {"guestName": "늦은손님"}), ("회원 X", U("X"), {})):
        res = {k: raw(cl, "POST", f"/invites/{t}/accept", body) for k, t in bad.items()}
        chk(f"{who}: 들어오기도 모두 404", all(s == 404 for s, _ in res.values()), {k: s for k, (s, _) in res.items()})
        chk(f"{who}: 들어오기 404 본문까지 모두 같음", len({b for _, b in res.values()}) == 1, {k: b[:80] for k, (_, b) in res.items()})
    chk("[새는 곳] 404가 된 들어오기는 아무것도 안 만듦", new_guests(mark) == 0 and uid_of("X") not in zrows(z.id), (new_guests(mark), zrows(z.id)))


# ============================================================ member: 로그인 회원이 들어오기
def member_join():
    h, z = stage("member", [("B", 10), ("C", 20), ("D", 30)])
    X = U("X")
    l20 = mklink(z.id, level=20, allow=False)
    mark = last_id()
    tA, tX = tab(E.A, h), tab(X)
    mA, mX = tA.mark(), tX.mark()
    s, b = accept(l20.token, X)
    b = D(b)
    chk("회원 X가 들어오기(손님 불허 링크) = 2xx", ok(s), (s, b))
    chk("응답 = {boardHash, zoneId, guest: false}", (b.get("boardHash"), b.get("zoneId"), b.get("guest")) == (h, z.id, False), b)
    chk("구역 사람 행: X = 링크 단계 20 · invite_id 없음", zrows(z.id).get(X.uid) == (20, None), zrows(z.id).get(X.uid))
    chk("손님 계정은 안 생김 · X의 세션은 그대로 회원", new_guests(mark) == 0 and D(me_of(X)[1]).get("id") == X.uid and not D(me_of(X)[1]).get("guest"), me_of(X))
    chk("X가 탁자 읽기 가능(자기 구역 단계 20)", zlevels(X, h) == {z.id: 20}, zlevels(X, h))
    chk("X의 '나를 넣은 탁자'에 나옴", h in [x["hash"] for x in L(X.call("GET", "/boards/shared")[1])])
    m = members(h, z.id).get(X.uid, {})
    chk("주인의 사람 목록에 X(단계 20 · 손님 아님 · inviteId 없음)", m.get("level") == 20 and not m.get("guest") and not m.get("inviteId"), m)
    chk("신호: 주인 탁자 탭에 ZONES:CHANGE", bool(got(tA, mA, ZONES_CHANGE, h)), extra=True)
    chk("신호: 들어온 X의 탭에 BOARDS:CHANGE", wait_until(lambda: tX.since(mX, BOARDS_CHANGE), 3) is not None, extra=True)
    s = accept(l20.token, X)[0]
    chk("같은 링크 다시 들어오기 = 2xx · 행 하나 그대로", ok(s) and zrows(z.id).get(X.uid) == (20, None), (s, zrows(z.id)))
    l10, l30 = mklink(z.id, level=10), mklink(z.id, level=30)
    for key, link, want, why in (("B", l30, 30, "보기 + 편집 링크"), ("C", l10, 20, "조작 + 보기 링크(안 낮아짐)"), ("D", l10, 30, "편집 + 보기 링크"), ("X", l10, 20, "조작 + 보기 링크"), ("X", l30, 30, "조작 + 편집 링크"), ("B", l10, 30, "올라간 뒤 낮은 링크")):
        s = accept(link.token, U(key))[0]
        row = zrows(z.id).get(uid_of(key))
        chk(f"이미 든 회원 = 높은 쪽(S4-Q4) {key}: {why} -> {want}", ok(s) and row == (want, None), (s, row))
    rows = zrows(z.id)
    s, b = accept(l30.token, E.A)
    chk("주인이 들어오기 = 2xx · boardHash = 그 탁자", ok(s) and D(b).get("boardHash") == h, (s, b))
    chk("주인이 들어오기 = 사람 행이 하나도 안 바뀜(주인은 안 들어감)", zrows(z.id) == rows and E.A.uid not in rows, (rows, zrows(z.id)))
    s, b = accept(mklink(z.id, level=10).token, X, "이름무시")
    chk("회원이 guestName을 보내도 회원으로 처리(손님 안 생김)", ok(s) and D(b).get("guest") is False and new_guests(mark) == 0, (s, b), extra=True)
    for lid in list(link_ids(z.id) or ()):
        link_del(lid)
    rows2 = zrows(z.id)
    chk("링크를 모두 끊어도 들어온 회원은 남음(구역-Q20-3)", rows2 == rows, (rows, rows2))
    chk("남은 X는 계속 탁자를 읽음", zlevels(X, h) == {z.id: 30}, zlevels(X, h))
    chk("끊긴 링크로 들어오기 = 404", accept(l20.token, X)[0] == 404)
    old = mklink(z.id, level=30)
    zput(z.id, [])
    expire(old.id)
    s = accept(old.token, X)[0]
    chk("지난 링크로 들어오기 = 404 · 행 안 생김", s == 404 and X.uid not in zrows(z.id), (s, zrows(z.id)))


def member_full():
    h, z = stage("member-full", [("B", 10)])
    tag = uniq("fill")
    psql(f"INSERT INTO users (identification, password, nickname) SELECT '{tag}-' || g, '', '{tag}-' || g FROM generate_series(1, {MEMBER_MAX - 1}) g;"
         f"INSERT INTO zone_members (zone_id, user_id, level) SELECT {z.id}, id, 10 FROM users WHERE nickname LIKE '{tag}-%'")
    try:
        chk(f"전제: 구역 사람 {MEMBER_MAX}명", len(zrows(z.id)) == MEMBER_MAX, len(zrows(z.id)))
        link = mklink(z.id, level=30)
        s = accept(link.token, U("X"))[0]
        chk("가득 찬 구역에 새 회원 = 409", s == 409 and uid_of("X") not in zrows(z.id), s)
        full_refused(f"사람 {MEMBER_MAX}명이 찬 구역에 새 손님", link.token, h)
        h_free, z_free = stage("member-free")
        guest_cookie_ok("대조: 안 찬 구역에 새 손님", mklink(z_free.id).token, h_free)
        s = accept(link.token, U("B"))[0]
        chk("가득 차도 이미 든 회원은 들어오기 됨(단계 올림, 행 수 그대로)", ok(s) and zrows(z.id).get(uid_of("B")) == (30, None) and len(zrows(z.id)) == MEMBER_MAX, (s, zrows(z.id).get(uid_of("B"))), extra=True)
        chk("가득 차도 주인의 들어오기 = 2xx", ok(accept(link.token, E.A)[0]))
    finally:
        psql(f"DELETE FROM users WHERE nickname LIKE '{tag}-%'")


# ============================================================ guest: 손님으로 들어오기
def guest_refuse():
    h, z = stage("guest-no")
    closed, opened = mklink(z.id, allow=False), mklink(z.id, allow=True)
    mark = last_id()
    c = anon()
    s = accept(closed.token, c, "막힌손님")[0]
    chk(f"{'[새는 곳] ' if ok(s) else ''}allowGuest 꺼진 링크 + 이름 = 401 · 세션 안 생김", s == 401 and me_of(c)[0] == 401, (s, me_of(c)[0]))
    s = accept(closed.token)[0]
    chk("allowGuest 꺼진 링크 + 이름 없음 = 401", s == 401, s)
    s = accept(opened.token)[0]
    chk("손님 허용 링크 + 이름 없음(키 없음) = 401(화면이 고르게 함)", s == 401, s)
    for label, nm in (("빈 값", ""), ("공백만", "   "), (f"{NAME_MAX + 1}자", "a" * (NAME_MAX + 1)), (f"한글 {NAME_MAX + 1}자", "가" * (NAME_MAX + 1))):
        c = anon()
        s = accept(opened.token, c, nm)[0]
        chk(f"손님 이름 {label} = 400", s == 400 and me_of(c)[0] == 401, s)
    chk("거절된 시도가 손님 계정·사람 행을 남기지 않음", new_guests(mark) == 0 and zrows(z.id) == {}, (new_guests(mark), zrows(z.id)))


def guest_join():
    h, z = stage("guest")
    z2 = zone2(h)
    on = ocard(h, 2100, 2100, nodeId=E.dev_sub)
    off = ocard(h, 6100, 2100, nodeId=E.dev_sub)
    link = mklink(z.id, level=10)
    c = anon()
    s, b = accept(link.token, c, "손님하나")
    b = D(b)
    chk("손님 들어오기 = 2xx · {boardHash, zoneId, guest: true}", ok(s) and (b.get("boardHash"), b.get("zoneId"), b.get("guest")) == (h, z.id, True), (s, b))
    chk("쿠키를 받음", len(list(c.jar)) > 0)
    s, me = me_of(c)
    me = D(me)
    chk("그 쿠키로 내 세션 보기 = 200", s == 200, (s, me))
    uid, nick = me.get("id"), str(me.get("nickname", ""))
    c.uid, c.name = uid, nick
    chk("닉네임 = '적은 이름 #xxxx'", bool(re.fullmatch(r"손님하나 #\S{4}", nick)), nick)
    chk("손님 응답에 guest: true", me.get("guest") is True, me)
    chk("회원 응답은 guest가 참이 아님", not D(me_of(E.A)[1]).get("guest"), me_of(E.A)[1])
    row = user_row(uid) if uid else None
    chk("users 행: is_guest · 아이디·비밀번호·이메일 빈 값(초대-1)", bool(row) and row["guest"] and row["no_ident"] and row["no_password"] and row["no_email"], row)
    chk("zone_members 행: 단계 10 · invite_id = 이 링크(초대-3)", zrows(z.id).get(uid) == (10, link.id), zrows(z.id))
    chk("로그인 세션 행 1개", sessions_of(uid) == 1, sessions_of(uid))
    s, bd = board(c, h)
    chk("손님의 탁자 읽기 = 200 · 구역은 자기 것만(단계 10) · members 키 없음", s == 200 and [(x["id"], x["level"]) for x in bd.get("zones", [])] == [(z.id, 10)] and all("members" not in x for x in bd.get("zones", [])), (s, bd.get("zones")))
    got_cards = {x["id"]: x["level"] for x in bd.get("cards", [])}
    chk("[새는 곳] 손님에게 보이는 카드 = 자기 구역 위 카드만(단계 10, 다른 구역 카드 없음)", got_cards == {on["id"]: 10}, (got_cards, on["id"], off["id"]))
    chk("[새는 곳] 다른 구역 위 카드 GET = 404", c.call("GET", f"/cards/{off['id']}")[0] == 404)
    for label, nm in (("1자", "a"), (f"{NAME_MAX}자", "b" * NAME_MAX), (f"한글 {NAME_MAX}자", "가" * NAME_MAX)):
        a = anon()
        s = accept(link.token, a, nm)[0]
        n = str(D(me_of(a)[1]).get("nickname", ""))
        chk(f"손님 이름 {label} = 2xx · 닉네임이 그 이름 + ' #'", ok(s) and n.startswith(nm + " #"), (s, n))
    a = anon()
    accept(link.token, a, "  앞뒤  ")
    n = str(D(me_of(a)[1]).get("nickname", ""))
    chk("손님 이름 앞뒤 공백은 잘림", n.startswith("앞뒤 #"), n, extra=True)
    g1, g2 = join(link, "같은이름"), join(link, "같은이름")
    chk("같은 이름 둘 = 서로 다른 계정·닉네임(빈 아이디끼리 안 부딪힘)", g1.uid != g2.uid and g1.name != g2.name, (g1.name, g2.name))
    g = join(link, E.U["B"].name)
    chk("회원 닉네임과 같은 이름을 적어도 그 닉네임이 되지 않음", g.name != E.U["B"].name and g.name.startswith(E.U["B"].name + " #"), g.name)
    for lv in (20, 30):
        g = join(mklink(z.id, level=lv))
        levels = {x["id"]: x["level"] for x in board(g, h)[1].get("cards", [])}
        chk(f"[새는 곳] {lv} 링크로 들어와도 손님은 늘 10(행·구역·카드)", zrows(z.id).get(g.uid, (None,))[0] == 10 and zlevels(g, h) == {z.id: 10} and set(levels.values()) == {10}, (zrows(z.id).get(g.uid), zlevels(g, h), levels))


def guest_second():
    h1, z1 = stage("guest-2a")
    z2 = zone2(h1)
    h2, z3 = stage("guest-2b")
    l1, l2, l3 = mklink(z1.id), mklink(z2.id, level=30), mklink(z3.id)
    g = join(l1, "두구역")
    mark = last_id()
    s, b = accept(l2.token, g)
    chk("손님이 둘째 구역 링크로 들어오기(이름 없이) = 2xx · guest: true · zoneId", ok(s) and D(b).get("guest") is True and D(b).get("zoneId") == z2.id, (s, b))
    chk("계정은 새로 안 생김 · 같은 사람", new_guests(mark) == 0 and D(me_of(g)[1]).get("id") == g.uid, (new_guests(mark), me_of(g)))
    chk("구역마다 손님 행(단계 10 · 각 링크의 invite_id)", zrows(z1.id).get(g.uid) == (10, l1.id) and zrows(z2.id).get(g.uid) == (10, l2.id), (zrows(z1.id), zrows(z2.id)))
    chk("탁자 읽기에 두 구역(둘 다 10)", zlevels(g, h1) == {z1.id: 10, z2.id: 10}, zlevels(g, h1))
    chk("손님의 '나를 넣은 탁자' = 그 탁자 하나", shared_of(g) == {h1}, shared_of(g))
    s, b = accept(l3.token, g, "다른이름")
    chk("다른 탁자의 링크도 같은 계정으로 · 이름은 안 바뀜", ok(s) and D(me_of(g)[1]).get("id") == g.uid and D(me_of(g)[1]).get("nickname") == g.name and zlevels(g, h2) == {z3.id: 10}, (s, me_of(g)[1]), extra=True)
    chk("그 뒤 '나를 넣은 탁자' = 두 탁자", shared_of(g) == {h1, h2}, shared_of(g))
    s = accept(l1.token, g)[0]
    chk("같은 링크 다시 = 2xx · 행 그대로", ok(s) and zrows(z1.id).get(g.uid) == (10, l1.id), (s, zrows(z1.id)), extra=True)
    h4, z4 = stage("guest-closed")
    closed = mklink(z4.id, allow=False)
    s = accept(closed.token, g)[0]
    chk(f"{'[새는 곳] ' if ok(s) else ''}이미 손님이어도 allowGuest 꺼진 링크 = 401", s == 401 and g.uid not in zrows(z4.id) and me_of(g)[0] == 200, (s, zrows(z4.id)))


def guest_same_zone():
    # 시험-S4-3: 같은 구역의 다른 링크 = 더 늦게 끝나는 링크로 옮겨 묶음(더 일찍 끝나는 링크를 열면 그대로)
    for key, label in (("early", "이른 링크로 들어와 늦은 링크를 엶"), ("late", "늦은 링크로 들어와 이른 링크를 엶")):
        h, z = stage(f"same-{key}")
        late, early = mklink(z.id, ttl=7200), mklink(z.id, ttl=3600)  # 늦게 끝나는 쪽을 먼저 만듦(번호 순서로 고르면 걸리게)
        first, second = (early, late) if key == "early" else (late, early)
        g = join(first, uniq("둘째"))
        t = tab(g, h)
        s = accept(second.token, g)[0]
        chk(f"{label}: 2xx · 행 하나, 늦게 끝나는 링크에 묶임", ok(s) and zrows(z.id) == {g.uid: (10, late.id)}, (s, zrows(z.id), "early", early.id, "late", late.id))
        s = link_del(early.id)[0]
        time.sleep(0.7)
        chk(f"{label} -> 이른 링크 끊기: 손님 그대로(탁자 읽기 200·소켓)", ok(s) and me_of(g)[0] == 200 and zlevels(g, h) == {z.id: 10} and tab_alive(t), (s, me_of(g)[0], zlevels(g, h), tab_alive(t)))
        s = link_del(late.id)[0]
        chk(f"[새는 곳] {label} -> 늦은 링크도 끊기: 손님 끝(401)", ok(s) and dead(g), (s, me_of(g)[0]))
        check_ended(f"{label} -> 두 링크가 다 끊긴 손님", t)
        chk(f"{label} -> 사람 행·계정이 안 남음", zrows(z.id) == {} and user_row(g.uid) is None, (zrows(z.id), user_row(g.uid)))


def guest_limit():
    h, z = stage("guest-max")
    zo = zone2(h)
    link, lo = mklink(z.id), mklink(zo.id)
    gs = [join(link, uniq("한도")) for _ in range(GUEST_MAX)]
    chk(f"손님 {GUEST_MAX}명까지 들어옴", len(zrows(z.id)) == GUEST_MAX, len(zrows(z.id)))
    mark = last_id()
    s, b = accept(link.token, anon(), "서른하나")
    chk(f"{GUEST_MAX + 1}번째 손님 = 409", s == 409 and len(zrows(z.id)) == GUEST_MAX and new_guests(mark) == 0, (s, b, len(zrows(z.id))))
    go = join(lo, "옆손님")
    s = accept(link.token, go)[0]
    chk("다른 구역의 손님도 가득 찬 구역에는 못 듦 = 409", s == 409 and len(zrows(z.id)) == GUEST_MAX, (s, len(zrows(z.id))))
    s = accept(link.token, U("X"))[0]
    chk("손님이 가득 차도 회원은 들어옴(손님 한도는 손님만)", ok(s) and uid_of("X") in zrows(z.id), s)
    full_refused(f"손님 {GUEST_MAX}명이 찬 구역에 새 손님", link.token, h)
    guest_cookie_ok("대조: 안 찬 다른 구역에 새 손님", lo.token, h)
    link_del(link.id)
    chk("링크를 끊으면 그 손님 행이 모두 사라지고 계정도 안 남음", set(zrows(z.id)) == {uid_of("X")} and count(f"users WHERE id IN ({','.join(str(g.uid) for g in gs)})") == 0, (len(zrows(z.id)), count(f"users WHERE id IN ({','.join(str(g.uid) for g in gs)})")))
    s = accept(mklink(z.id).token, anon(), "새손님")[0]
    chk("자리가 나면 새 손님이 들어옴", ok(s), s)


# ============================================================ wall: 손님 세션의 경계(읽기만)
WALL = [None]


def wall_stage():
    if WALL[0]:
        return WALL[0]
    h, z = stage("wall", [("B", 10)])
    folder = mk_node(E.A, "FOLDER", uniq("wall-in"), parent=E.dev)
    script = mk_node(E.A, "SCRIPT", uniq("w") + ".sh", parent=folder, content=LOOP)
    secret = mk_node(E.A, "FOLDER", uniq("wall-out"), parent=E.dev)
    card = ocard(h, 2100, 2100, nodeId=folder)
    off = ocard(h, 12000, 2100, nodeId=secret)
    link = mklink(z.id, level=30)
    G = join(link, "벽손님")
    WALL[0] = SimpleNamespace(h=h, z=z, folder=folder, script=script, secret=secret, card=card["id"], off=off["id"], link=link, G=G)
    return WALL[0]


def wall_open():
    w = wall_stage()
    G, h = w.G, w.h
    for label, path in (("내 세션 보기", "/users/session"), ("탁자 읽기", f"/boards/{h}"), ("카드 읽기", f"/cards/{w.card}"), ("누가 와 있나", f"/boards/{h}/presence"),
                        ("폴더 목록", f"/nodes?parentId={w.folder}"), ("실행 목록", f"/nodes/{w.folder}/runs"), ("영상 위치 읽기", "/viewers/video/position?instance=x%23y&path=/p"),
                        ("나를 넣은 탁자 목록", "/boards/shared"), ("worker 인스턴스 목록", "/workers/instances"), ("process 목록(GT1)", "/processes"), ("process 조회(GT1)", "/processes/lookup?uids=none"), ("노드 하나 읽기(공유 폴더)", f"/nodes/{w.folder}"), ("노드 하나 읽기(그 안의 스크립트)", f"/nodes/{w.script}"), ("루트 노드 목록", "/nodes")):
        s, b = G.call("GET", path)
        chk(f"손님에게 열림: {label} = 200", s == 200, (s, b))
    names = [n.get("name") for n in L(G.call("GET", f"/nodes?parentId={w.folder}")[1])]
    chk("폴더 목록에 공유 폴더의 스크립트가 보임", len(names) == 1, names)
    chk("[새는 곳] 손님의 '나를 넣은 탁자' = 이 탁자 하나", shared_of(G) == {h}, shared_of(G))
    procs = G.call("GET", "/processes")[1]
    chk("[새는 곳] 손님의 process 목록 = 빈 배열(구역에 터미널 없음, 주인 process가 안 섞임)", procs == [], str(procs)[:200])
    root = G.call("GET", "/nodes")[1]
    chk("[새는 곳] 손님의 루트 노드 목록 = 빈 배열(주인 노드가 안 섞임)", root == [], str(root)[:200])
    for label, path in (("공유 안 한 폴더 목록", f"/nodes?parentId={w.secret}"), ("공유 폴더의 위 폴더 목록", f"/nodes?parentId={E.dev}"), ("공유 안 한 폴더의 실행 목록", f"/nodes/{w.secret}/runs"), ("구역 밖 카드", f"/cards/{w.off}"),
                        ("공유 안 한 폴더 노드 하나 읽기", f"/nodes/{w.secret}"), ("공유 폴더의 위 폴더 노드 하나 읽기", f"/nodes/{E.dev}")):
        s = G.call("GET", path)[0]
        chk(f"[새는 곳] 열린 API도 단계 판정은 그대로: {label} = 404", s == 404, s)
    other = new_board(E.A, "wall-other")
    chk("[새는 곳] 다른 탁자 읽기·누가 와 있나 = 404", G.call("GET", f"/boards/{other}")[0] == 404 and G.call("GET", f"/boards/{other}/presence")[0] == 404, (G.call("GET", f"/boards/{other}")[0], G.call("GET", f"/boards/{other}/presence")[0]))
    try:
        tg = tab(G, h)
    except Exception as e:
        chk("손님에게 열림: /subscribe(TAB:ID를 받음)", False, repr(e))
        return
    chk("손님에게 열림: /subscribe(TAB:ID를 받음)", bool(tg.tab_id) and tab_alive(tg))
    m = tg.mark()
    patchc(w.card, x=2150, y=2150)
    chk("손님 탭에 자기 구역 카드의 CARDS:CHANGE가 옴", bool(got(tg, m, CARDS_CHANGE, h)))


def wall_probes(w, gid):
    # (이름, 메서드, 경로, 손님 본문, 대조 본문) — 대조 본문이 None이 아니면 회원 X의 같은 요청은 401·403이 아니어야 함(요청이 벽 말고는 안 막힌다는 확인)
    h, cid, zid, lid = w.h, w.card, w.z.id, w.link.id
    x = U("X")
    return [
        ("내 탁자 목록", "GET", "/boards", None, {}),
        ("탁자 만들기", "POST", "/boards", {"name": "g"}, {"name": "x-own"}),
        ("탁자 순서", "POST", "/boards/order", {"hashes": [h]}, {"hashes": [h]}),
        ("탁자 이름 바꾸기", "PATCH", f"/boards/{h}", {"name": "g"}, None),
        ("탁자 지우기", "DELETE", f"/boards/{h}", None, None),
        ("카드 열기", "POST", f"/boards/{h}/cards", {"kind": "folder", "nodeId": w.folder, "parentId": cid}, None),
        ("카드 옮기기", "PATCH", f"/cards/{cid}", {"x": 2200, "y": 2200}, None),
        ("카드 안 이동", "POST", f"/cards/{cid}/go", {"nodeId": w.folder}, None),
        ("카드 이름", "PUT", f"/cards/{cid}/name", {"name": "g"}, None),
        ("카드 보이기", "POST", f"/cards/{cid}/show", {}, None),
        ("카드 닫기(각자 치움 포함)", "DELETE", f"/cards/{cid}", None, None),
        ("구역 만들기", "POST", f"/boards/{h}/zones", {"x": 20000, "y": 20000, "w": 300, "h": 300}, None),
        ("구역 고치기", "PATCH", f"/zones/{zid}", {"name": "g"}, None),
        ("구역 사람 바꾸기", "PUT", f"/zones/{zid}/members", {"members": []}, None),
        ("구역 지우기", "DELETE", f"/zones/{zid}", None, None),
        ("노드 만들기(자기 루트)", "POST", "/nodes", {"kind": "FOLDER", "name": "g-root"}, {"kind": "FOLDER", "name": "x-root"}),
        ("노드 만들기(공유 폴더 안)", "POST", "/nodes", {"kind": "SCRIPT", "name": "g.sh", "parentId": w.folder, "content": "x"}, None),
        ("노드 고치기", "PATCH", f"/nodes/{w.script}", {"name": "g2.sh"}, None),
        ("노드 지우기", "DELETE", f"/nodes/{w.script}", None, None),
        ("노드 복사", "POST", f"/nodes/{w.script}/copy", {"parentId": None}, None),
        ("노드 순서", "POST", "/nodes/order", {"parentId": w.folder, "ids": [w.script], "after": None}, None),
        ("노드 자동완성", "POST", "/nodes/suggest", {"baseId": 0, "names": [], "prefix": "", "max": 10}, {"baseId": 0, "names": [], "prefix": "", "max": 10}),
        ("닉네임 바꾸기", "PUT", "/users/nickname", {"nickname": "바뀐손님"}, {"nickname": x.name}),
        ("비밀번호 바꾸기", "PUT", "/users/password", {"current": "x", "next": "new-pw-1234"}, {"current": "wrong-pw", "next": "new-pw-1234"}),
        ("이메일 바꾸기", "PUT", "/users/email", {"email": "g@check.test", "password": "x"}, None),
        ("로그인 기기 목록", "GET", "/users/sessions", None, {}),
        ("설정 읽기", "GET", "/settings", None, {}),
        ("설정 쓰기", "PUT", "/settings/guestKey", {"value": 1}, {"value": 1}),
        ("영상 위치 저장", "PUT", "/viewers/video/position", {"instance": "x#y", "path": "/p", "pos": 3}, {"instance": "x#y", "path": "/p", "pos": 3}),
        ("회원 찾기", "GET", "/users/lookup?identification=zchk-b", None, {}),
        ("회원 접속 상태", "GET", f"/users/presence?ids={E.A.uid}", None, {}),
        ("관리자 회원 목록", "GET", "/admin/users", None, None),
        ("관리자 장비 목록", "GET", "/admin/devices", None, None),
        ("업데이트 관리", "GET", "/admin/updates/devices", None, None),
        ("내 장비 목록", "GET", "/devices", None, {}),
        ("장비 만들기", "POST", "/devices", {"mainKey": "guest-dev"}, None),
        ("worker 목록", "GET", f"/workers?nodeId={w.folder}", None, None),
        ("worker 인스턴스 지우기", "DELETE", "/workers/instances/zoneschk-dev/none0000", None, None),
        ("실행", "POST", "/processes/exec", {"nodeId": w.script, "authKey": "x#y", "place": {"hash": h, "parentId": cid}}, None),
        ("종료", "POST", "/processes/kill/none", {"force": False}, None),
        ("크기 바꾸기", "POST", "/processes/resize/none", {"rows": 10, "cols": 10}, None),
        ("전송 목록", "GET", "/transfers", None, {}),
        ("장비 간 복사", "POST", "/transfers/copies", {}, None),
        ("링크 만들기", "POST", f"/zones/{zid}/invites", {"level": 10, "expiresIn": expires_in(TTL_DEF), "allowGuest": True}, None),
        ("링크 목록", "GET", f"/zones/{zid}/invites", None, None),
        ("링크 끊기", "DELETE", f"/invites/{lid}", None, None),
        ("손님 내보내기", "DELETE", f"/zones/{zid}/guests/{gid}", None, None),
        ("기기 하나 로그아웃", "DELETE", "/users/sessions/0000000000000000", None, None),
        ("모든 기기 로그아웃", "DELETE", "/users/sessions", None, None),
    ]


def owner_snapshot(w):
    s, b = board(E.A, w.h)
    return dict(
        cards=sorted((c["id"], c["x"], c["y"], c.get("nodeId"), c.get("name")) for c in b.get("cards", [])),
        zones=[(z["id"], z["name"], z["x"], z["y"], sorted((m["userId"], m["level"]) for m in z.get("members", []))) for z in b.get("zones", [])],
        nodes=sorted(n["name"] for n in L(E.A.call("GET", f"/nodes?parentId={w.folder}")[1])),
        links=link_ids(w.z.id), name=b.get("board", {}).get("name"),
    )


def wall_closed():
    w = wall_stage()
    G = w.G
    probes = wall_probes(w, G.uid)
    before = owner_snapshot(w)
    for label, method, path, body, _ in probes:
        s, b = G.call(method, path, body)
        chk(f"{'[새는 곳] ' if ok(s) else ''}손님 -> {label} = 403", s == 403, (method, path, s, str(b)[:100]))
    chk(f"회원 전용 대표 {len(probes)}개를 찌른 뒤에도 손님 세션은 살아 있음(거절이 로그아웃이 아님)", me_of(G)[0] == 200, me_of(G)[0])
    after = owner_snapshot(w)
    chk("[새는 곳] 주인의 탁자·구역·노드·링크가 그대로", before == after, (before, after))
    own = {t: count(f"{t} WHERE {col} = {G.uid}") for t, col in (("boards", "owner_user_id"), ("nodes", "owner_user_id"), ("user_settings", "user_id"), ("video_positions", "user_id"))}
    chk("[새는 곳] 손님 소유의 탁자·노드·설정·영상 위치가 하나도 없음 · 닉네임 그대로", not any(own.values()) and (user_row(G.uid) or {}).get("nickname") == G.name, (own, user_row(G.uid)))
    for label, method, path, _, ctl in probes:
        if ctl is not None:
            s, b = U("X").call(method, path, None if method == "GET" else ctl)
            chk(f"대조: 회원 X -> {label}는 401·403이 아님(막은 것이 손님 벽임)", s not in (0, 401, 403), (s, str(b)[:100]))


def wall_login():
    w = wall_stage()
    before = count("user_sessions s JOIN users u ON u.id = s.user_id WHERE u.is_guest")
    for ident in (" ", "   ", w.G.name):
        for pw in ("x", Z.PW):
            c = anon()
            s = c.call("POST", "/users/session", {"identification": ident, "password": pw})[0]
            chk(f"[새는 곳] 손님 계정으로 로그인할 수 없음(아이디 {ident!r}, 비밀번호 {'맞는 회원 것' if pw == Z.PW else '아무 값'})", not ok(s) and me_of(c)[0] == 401, s)
    chk("로그인 시도가 손님 세션을 늘리지 않음", count("user_sessions s JOIN users u ON u.id = s.user_id WHERE u.is_guest") <= before)


def wall_leave():
    w = wall_stage()
    g = join(w.link, "나갈손님")
    t1, t2 = tab(g, w.h), tab(g, w.h)
    old = clone(g)
    s = g.call("DELETE", "/users/session")[0]
    chk("손님이 나가기(DELETE /users/session) = 2xx", ok(s), s)
    chk("[새는 곳] 나간 뒤 옛 쿠키: 내 세션 401", dead(old), me_of(old)[0])
    got_s = (old.call("GET", f"/boards/{w.h}")[0], old.call("GET", f"/nodes?parentId={w.folder}")[0])
    chk("[새는 곳] 나간 뒤 옛 쿠키: 탁자 읽기·폴더 목록 401", got_s == (401, 401), got_s)
    check_ended("나간 손님의 탭 1", t1)
    check_ended("나간 손님의 탭 2", t2)
    chk("[새는 곳] 나간 뒤 옛 쿠키로 소켓을 못 엶", socket_refused(old))
    chk("나간 손님의 사람 행·세션 행·계정이 안 남음(초대-6)", g.uid not in zrows(w.z.id) and sessions_of(g.uid) == 0 and user_row(g.uid) is None, (zrows(w.z.id).get(g.uid), sessions_of(g.uid), user_row(g.uid)))
    chk("링크는 남고 다른 손님은 그대로 · 새로 들어올 수 있음", link_rows(w.link.id) == 1 and me_of(w.G)[0] == 200 and ok(accept(w.link.token, anon(), "다음손님")[0]))


def wall_restart():
    w = wall_stage()
    restart_supervisor()
    chk("supervisor를 다시 띄워도 손님 세션이 살아 있음", me_of(w.G)[0] == 200 and board(w.G, w.h)[0] == 200, (me_of(w.G)[0], board(w.G, w.h)[0]))
    chk("다시 띄운 뒤에도 guest: true", D(me_of(w.G)[1]).get("guest") is True, me_of(w.G)[1])
    for label, method, path, body in (("탁자 만들기", "POST", "/boards", {"name": "g"}), ("내 탁자 목록", "GET", "/boards", None), ("닉네임 바꾸기", "PUT", "/users/nickname", {"nickname": "재시작손님"}),
                                      ("노드 만들기(자기 루트)", "POST", "/nodes", {"kind": "FOLDER", "name": "g-root2"}), ("설정 읽기", "GET", "/settings", None), ("로그인 기기 목록", "GET", "/users/sessions", None)):
        s = w.G.call(method, path, body)[0]
        chk(f"[새는 곳] 다시 띄운 뒤에도 손님 -> {label} = 403(서버 기억을 DB에서 읽음)", s == 403, s)
    chk("회원 세션은 지금처럼 회원 API를 씀", U("X").call("GET", "/boards")[0] == 200, U("X").call("GET", "/boards")[0])


def instances(c, main=""):
    # (상태, 보이는 "main#sub" 집합 — 배열이 아니면 본문 그대로)
    s, b = c.call("GET", "/workers/instances" + (f"?mainKey={main}" if main else ""))
    return s, {x.get("instanceKey") for x in b} if isinstance(b, list) else b


def wall_instances():
    # 찾음-F5-2(손님에게 403인 요청): 손님도 200, 보이는 범위 = 회원과 같음. worker 없이 명부 행을 임시 DB에 직접 넣는다
    A, B, X = E.A, U("B"), U("X")
    folder_dev, card_dev, hidden_dev = "invchk-folder", "invchk-card", "invchk-hidden"
    psql(f"UPDATE users SET worker_limit = 10 WHERE id = {A.uid}")  # 장비 등록 한도를 넘지 않게(임시 DB)
    for key in (folder_dev, card_dev, hidden_dev):
        s, b = A.call("POST", "/devices", {"mainKey": key})
        assert s == 200, ("장비 만들기", key, s, b)
    nf = mk_node(A, "FOLDER", uniq("inst-folder"), dev=folder_dev)
    nc = mk_node(A, "FOLDER", uniq("inst-card"), dev=card_dev)
    mk_node(A, "FOLDER", uniq("inst-hidden"), dev=hidden_dev)
    psql(f"INSERT INTO worker_instances (main_key, sub_key, os) VALUES ('{folder_dev}', 'aaaa0001', 'linux'), ('{card_dev}', 'bbbb0002', 'linux'), ('{hidden_dev}', 'cccc0003', 'linux')")
    fkey, ckey = f"{folder_dev}#aaaa0001", f"{card_dev}#bbbb0002"
    try:
        h, z = stage("wall-inst", [("B", 10)])
        z2 = zone2(h)
        z3 = mkzone(h, 10000, 2000, 2000, 1500, name="빈 구역")
        empty = join(mklink(z3.id), "빈손님")
        got_e = instances(empty)
        chk("손님 -> worker 인스턴스 목록 = 200 · 공유된 장비가 없으면 빈 배열", got_e == (200, set()), got_e)
        fc = ocard(h, 2100, 2100, nodeId=nf)  # 장비가 지정된 폴더를 뿌리로 한 폴더 카드
        G = join(mklink(z.id), "명부손님")
        got_g, got_b, got_a = instances(G), instances(B), instances(A)
        chk("장비 폴더 카드를 둔 구역의 손님 = 그 장비의 인스턴스만 · 같은 구역 회원 B와 같음", got_g == (200, {fkey}) == got_b, (got_g, got_b))
        chk("전제: 주인은 세 장비 모두 보임", got_a[0] == 200 and {fkey, ckey, f"{hidden_dev}#cccc0003"} <= got_a[1], got_a)
        s, body = G.call("GET", "/workers/instances")
        item = D(L(body)[0] if L(body) else None)
        chk("손님이 받는 항목 = 회원과 같은 모양(instanceKey·os·online) · 꺼진 것으로", s == 200 and {"mainKey", "subKey", "instanceKey", "os", "online"} <= set(item) and item.get("online") is False, item)
        got_h = (instances(G, hidden_dev), instances(G, card_dev), instances(G, folder_dev))
        chk("[새는 곳] 손님이 mainKey로 물어도 볼 수 없는 장비는 빈 배열", got_h == ((200, set()), (200, set()), (200, {fkey})), got_h)
        got_o = (instances(empty), instances(X))
        chk("[새는 곳] 카드 없는 구역의 손님·구역에 없는 회원 X에게는 안 보임", got_o == ((200, set()), (200, set())), got_o)
        chk("로그인 없음 = 401", instances(anon())[0] == 401, instances(anon()))
        # 장비 카드만 둔 구역
        dc = ocard(h, 6100, 2100, kind="device", nodeId=nc, instance=ckey, path="")
        G2 = join(mklink(z2.id), "장비카드손님")
        s, bd = board(G2, h)
        chk("전제: 둘째 구역의 손님에게 장비 카드가 보임", s == 200 and [c["id"] for c in bd.get("cards", [])] == [dc["id"]], (s, bd.get("cards")))
        got_c = instances(G2)
        zput(z2.id, [("C", 10)])
        note(f"장비 카드만 둔 구역의 인스턴스 목록: 손님 {sorted(got_c[1])} · 같은 구역 회원 C {sorted(instances(U('C'))[1])}")
        chk("장비 카드만 둔 구역의 손님 = 그 장비 카드의 장비가 보임(켜짐·꺼짐을 그리려면 필요)", got_c == (200, {ckey}), got_c)
        got_n = instances(G)
        chk("[새는 곳] 다른 구역의 손님에게는 그 장비가 안 보임", got_n == (200, {fkey}), got_n)
        patchc(fc["id"], x=100, y=6000)
        got_g, got_b = instances(G), instances(B)
        chk("[새는 곳] 폴더 카드를 구역 밖으로 빼면 손님·B의 목록에서 사라짐", got_g == (200, set()) == got_b, (got_g, got_b))
    finally:
        psql(f"DELETE FROM worker_instances WHERE main_key IN ('{folder_dev}', '{card_dev}', '{hidden_dev}')")


# ============================================================ end: 끝나는 때
def end_delete():
    h, z = stage("end-del", [("B", 10)])
    link, keep = mklink(z.id, level=20), mklink(z.id)
    g1, g2, gk = join(link), join(link), join(keep)
    X = U("X")
    assert ok(accept(link.token, X)[0])
    t1, t2, tk, tB, tX, tA = tab(g1, h), tab(g2, h), tab(gk, h), tab(U("B"), h), tab(X, h), tab(E.A, h)
    old = clone(g1)
    mA = tA.mark()
    s = link_del(link.id)[0]
    chk("주인이 링크 끊기 = 2xx", ok(s), s)
    chk("[새는 곳] 그 링크 손님 둘의 쿠키 = 401", dead(g1) and dead(g2), (me_of(g1)[0], me_of(g2)[0]))
    check_ended("끊긴 링크의 손님 1", t1)
    check_ended("끊긴 링크의 손님 2", t2)
    chk("[새는 곳] 끝난 손님의 옛 쿠키: 탁자 읽기 401 · 소켓 못 엶", old.call("GET", f"/boards/{h}")[0] == 401 and socket_refused(old))
    chk("다른 링크의 손님·회원 B·X의 소켓과 세션은 그대로", tab_alive(tk) and tab_alive(tB) and tab_alive(tX) and me_of(gk)[0] == 200, (tab_alive(tk), tab_alive(tB), tab_alive(tX), me_of(gk)[0]))
    chk("링크로 들어온 회원은 남음(구역-Q20-3)", zrows(z.id).get(X.uid) == (20, None) and zlevels(X, h) == {z.id: 20}, (zrows(z.id).get(X.uid), zlevels(X, h)))
    chk("끝난 손님의 사람 행·세션 행·users 행이 안 남음", not ({g1.uid, g2.uid} & set(zrows(z.id))) and sessions_of(g1.uid) + sessions_of(g2.uid) == 0 and user_row(g1.uid) is None and user_row(g2.uid) is None, (zrows(z.id), user_row(g1.uid)))
    chk("주인의 사람 목록에서 빠짐(남는 것 = B·X·다른 링크 손님)", set(members(h, z.id)) == {uid_of("B"), X.uid, gk.uid}, set(members(h, z.id)))
    chk("주인 탁자 탭에 구역 바뀜 신호(ZONES:CHANGE)", bool(got(tA, mA, ZONES_CHANGE, h)))


def end_kick():
    h, z = stage("end-kick", [("B", 10)])
    z2 = zone2(h)
    link = mklink(z.id)
    g1, g2 = join(link), join(link)
    for who, c, want in (("방문자 B", U("B"), 403), ("남 X", U("X"), 404), ("다른 손님", g2, 403), ("로그인 없음", anon(), 401)):
        s = kick(z.id, g1.uid, c)[0]
        chk(f"{'[새는 곳] ' if ok(s) else ''}{who}의 손님 내보내기 = {want}", s == want, s)
    s = kick(z.id, uid_of("B"))[0]
    chk("손님 내보내기로 회원은 못 뺌(거절 · 회원 남음)", reject(s) and uid_of("B") in zrows(z.id), (s, zrows(z.id)), extra=True)
    for label, zid, uid in (("주인 자신", z.id, E.A.uid), ("없는 사람", z.id, 999999999), ("그 구역에 없는 손님(다른 구역 번호로)", z2.id, g1.uid)):
        s = kick(zid, uid)[0]
        chk(f"내보내기 {label} = 거절", reject(s), s, extra=True)
    chk("거절된 시도 뒤 손님은 그대로", me_of(g1)[0] == 200 and g1.uid in zrows(z.id))
    t1, t2 = tab(g1, h), tab(g2, h)
    s = kick(z.id, g1.uid)[0]
    chk("주인이 손님 내보내기 = 2xx", ok(s), s)
    chk("[새는 곳] 내보낸 손님의 쿠키 = 401", dead(g1), me_of(g1)[0])
    check_ended("내보낸 손님", t1)
    chk("같은 링크의 다른 손님은 그대로 · 링크도 남음", me_of(g2)[0] == 200 and tab_alive(t2) and link_rows(link.id) == 1, (me_of(g2)[0], tab_alive(t2), link_rows(link.id)))
    chk("내보낸 손님의 행·계정이 안 남음", g1.uid not in zrows(z.id) and user_row(g1.uid) is None, (zrows(z.id), user_row(g1.uid)))
    chk("다시 내보내기 = 거절", reject(kick(z.id, g1.uid)[0]), extra=True)
    chk("링크가 살아 있으니 새 손님은 들어옴", ok(accept(link.token, anon(), "다시손님")[0]))
    l2 = mklink(z2.id)
    assert ok(accept(l2.token, g2)[0])
    s = kick(z.id, g2.uid)[0]
    chk("두 구역 손님을 한 구역에서 내보내면 다른 구역은 남음(세션·소켓 그대로)", ok(s) and me_of(g2)[0] == 200 and tab_alive(t2) and zlevels(g2, h) == {z2.id: 10}, (s, me_of(g2)[0], zlevels(g2, h)))
    s = kick(z2.id, g2.uid)[0]
    chk("남은 구역에서도 내보내면 끝남", ok(s) and dead(g2), (s, me_of(g2)[0]))
    check_ended("두 구역에서 모두 내보낸 손님", t2)


def end_two_zones():
    h, z = stage("end-two")
    z2 = zone2(h)
    l1, l2 = mklink(z.id), mklink(z2.id)
    g = join(l1)
    assert ok(accept(l2.token, g)[0])
    t = tab(g, h)
    link_del(l1.id)
    time.sleep(0.7)
    chk("첫 링크가 끝나도 둘째 구역이 남은 손님은 남음(세션·소켓)", me_of(g)[0] == 200 and tab_alive(t), (me_of(g)[0], tab_alive(t)))
    chk("[새는 곳] 첫 구역은 사라지고 둘째 구역만 보임", zlevels(g, h) == {z2.id: 10} and g.uid not in zrows(z.id) and zrows(z2.id).get(g.uid) == (10, l2.id), (zlevels(g, h), zrows(z.id), zrows(z2.id)))
    link_del(l2.id)
    chk("둘째 링크도 끝나면 손님 끝(401)", dead(g), me_of(g)[0])
    check_ended("두 링크가 모두 끝난 손님", t)
    chk("계정이 안 남음", user_row(g.uid) is None, user_row(g.uid))


def end_sweep():
    # 구역 삭제·탁자 삭제·기간 지남 = 정리 고루틴을 한 번에 기다린다
    ha, za = stage("end-zone")
    ga = join(mklink(za.id))
    hb, zb = stage("end-board")
    gb = join(mklink(zb.id))
    hc, zc = stage("end-expire")
    zk = zone2(hc)
    lc, lk = mklink(zc.id), mklink(zk.id)
    gc, gc2 = join(lc), join(lc)
    X = U("X")
    assert ok(accept(lk.token, gc2)[0]) and ok(accept(lc.token, X)[0])
    zs = mkzone(hc, 10000, 2000, 2000, 1500)
    ls1, ls2 = mklink(zs.id, ttl=3600), mklink(zs.id, ttl=7200)
    gs = join(ls1)
    assert ok(accept(ls2.token, gs)[0])
    ta, tb, tc, tc2, tA = tab(ga, ha), tab(gb, hb), tab(gc, hc), tab(gc2, hc), tab(E.A, hc)
    time.sleep(0.7)
    mA = tA.mark()
    expire(ls1.id)  # lc보다 먼저 — lc를 지우는 정리가 ls1도 같이 보게
    expire(lc.id)
    got_s = (info(lc.token)[0], accept(lc.token, anon(), "지각")[0])
    chk("[새는 곳] 기간이 지나면 정리 전에도 링크 정보·들어오기 404", got_s == (404, 404), got_s)
    s1 = zdel(za.id)[0]
    s2 = E.A.call("DELETE", f"/boards/{hb}")[0]
    chk("구역 지우기·탁자 지우기 = 2xx", ok(s1) and ok(s2), (s1, s2))
    got_s = (ga.call("GET", f"/boards/{ha}")[0], gb.call("GET", f"/boards/{hb}")[0])
    chk("[새는 곳] 구역·탁자를 지운 직후 손님은 못 읽음(401·404)", all(x in (401, 404) for x in got_s), got_s)
    print(f"  (정리 고루틴을 최대 {SWEEP_WAIT}초 기다림)", flush=True)
    t0 = time.time()
    wait_until(lambda: all(me_of(g)[0] == 401 for g in (ga, gb, gc)), SWEEP_WAIT, 1.0)
    waited = time.time() - t0
    note(f"세 손님이 모두 끝날 때까지 {waited:.0f}초")
    for label, g, t in (("구역을 지운", ga, ta), ("탁자를 지운", gb, tb), ("기간이 지난", gc, tc)):
        s = me_of(g)[0]
        chk(f"{label} 손님 = 401({SWEEP_WAIT}초 안)", s == 401, s)
        check_ended(f"{label} 손님", t, 3)
        chk(f"{label} 손님의 계정·세션 행이 안 남음", user_row(g.uid) is None and sessions_of(g.uid) == 0, (user_row(g.uid), sessions_of(g.uid)))
    chk("지난 링크 행은 지워짐", link_rows(lc.id) == 0, link_rows(lc.id))
    chk("같은 구역의 늦은 링크로 옮겨 묶인 손님은 이른 링크가 지나도 남음(시험-S4-3)", link_rows(ls1.id) == 0 and me_of(gs)[0] == 200 and zrows(zs.id) == {gs.uid: (10, ls2.id)}, (link_rows(ls1.id), me_of(gs)[0], zrows(zs.id)))
    chk("기간 지남: 그 탁자를 보던 주인이 신호를 받고 목록에서 손님이 빠짐", bool(got(tA, mA, PRESENCE, hc)) and absent(hc, E.A, gc.uid), (len(Z.sigs(tA, mA, PRESENCE, hc)), who(hc, E.A)))
    chk("그 링크로 들어온 회원은 남음", zrows(zc.id).get(X.uid) == (10, None) and zlevels(X, hc) == {zc.id: 10}, (zrows(zc.id), zlevels(X, hc)))
    chk("둘째 구역이 남은 손님은 남음(세션·소켓, 첫 구역만 사라짐)", me_of(gc2)[0] == 200 and tab_alive(tc2) and zlevels(gc2, hc) == {zk.id: 10} and gc2.uid not in zrows(zc.id), (me_of(gc2)[0], tab_alive(tc2), zlevels(gc2, hc)))


def end_restart():
    h, z = stage("end-restart")
    zk = zone2(h)
    le, lk = mklink(z.id), mklink(zk.id)
    ge, gl = join(le), join(lk)
    X = U("X")
    assert ok(accept(le.token, X)[0])
    restart_supervisor(between=lambda: expire(le.id))  # supervisor가 꺼진 동안 지남 -> 시작 때 정리가 세션보다 먼저
    s = me_of(ge)[0]
    chk("[새는 곳] supervisor 시작 직후 지난 링크의 손님 쿠키 = 401", s == 401, s)
    chk("지난 링크·손님 계정이 시작 때 지워짐", link_rows(le.id) == 0 and user_row(ge.uid) is None, (link_rows(le.id), user_row(ge.uid)))
    chk("살아 있는 링크의 손님은 그대로", me_of(gl)[0] == 200 and zlevels(gl, h) == {zk.id: 10}, (me_of(gl)[0], zlevels(gl, h)))
    chk("지난 링크로 들어온 회원은 남음", zrows(z.id).get(X.uid) == (10, None) and zlevels(X, h) == {z.id: 10}, (zrows(z.id), zlevels(X, h)))


# ============================================================ members: 사람 목록과 손님
def members_stage(name):
    h, z = stage(name, [("B", 10)])
    link = mklink(z.id)
    g = join(link, uniq("구성"))
    return h, z, link, g


def members_put():
    h, z, link, g = members_stage("members-put")
    z2 = zone2(h)
    g2 = join(mklink(z2.id))
    tg = tab(g, h)
    s, b = zput(z.id, [("C", 20)])
    chk("PUT 사람 목록 = 2xx · 회원만 바뀌고 손님 행은 그대로", ok(s) and zrows(z.id) == {uid_of("C"): (20, None), g.uid: (10, link.id)}, (s, zrows(z.id)))
    note(f"PUT 응답의 사람 목록에 손님이 {'있음' if g.uid in {m['userId'] for m in D(b).get('members', [])} else '없음'}")
    s = zput(z.id, [])[0]
    chk("PUT [] = 회원 모두 빼기 · 손님은 남음", ok(s) and zrows(z.id) == {g.uid: (10, link.id)}, (s, zrows(z.id)))
    chk("PUT 뒤에도 손님은 그대로 읽음 · 소켓 안 끊김", me_of(g)[0] == 200 and zlevels(g, h) == {z.id: 10} and tab_alive(tg), (me_of(g)[0], zlevels(g, h), tab_alive(tg)))
    zput(z.id, [("C", 20)])
    cm = {"userId": uid_of("C"), "level": 30}
    for label, mem in (("손님 id", [{"userId": g.uid, "level": 10}]), ("회원 + 손님 id", [cm, {"userId": g.uid, "level": 10}]), ("손님을 편집(30)으로", [{"userId": g.uid, "level": 30}]),
                       ("다른 구역의 손님 id", [{"userId": g2.uid, "level": 10}]), ("손님 닉네임", [{"nickname": g.name, "level": 10}])):
        before = (zrows(z.id), zrows(z2.id))
        s = zput(z.id, mem)[0]
        chk(f"{'[새는 곳] ' if ok(s) else ''}PUT에 {label} = 400 · 아무것도 안 바뀜", s == 400 and (zrows(z.id), zrows(z2.id)) == before, (s, zrows(z.id)))


def members_list():
    h, z, link, g = members_stage("members-list")
    assert ok(accept(link.token, U("X"))[0])
    m = members(h, z.id)
    chk("주인의 사람 목록 = 회원 B·들어온 회원 X·손님", set(m) == {uid_of("B"), uid_of("X"), g.uid}, set(m))
    gm = m.get(g.uid, {})
    chk("손님 항목 = {userId, nickname, level 10, guest: true, inviteId = 링크}", (gm.get("nickname"), gm.get("level"), gm.get("guest"), gm.get("inviteId")) == (g.name, 10, True, link.id), gm)
    for k in "BX":
        x = m.get(uid_of(k), {})
        chk(f"회원 {k} 항목 = guest 참 아님 · inviteId 없음", bool(x) and not x.get("guest") and not x.get("inviteId"), x)
    for who, c in (("방문자 B", U("B")), ("손님", g)):
        zs = board(c, h)[1].get("zones", [])
        chk(f"[새는 곳] {who}의 탁자 읽기에는 사람 목록이 없음", bool(zs) and all("members" not in x for x in zs), zs)


def members_hidden():
    h, z, link, g = members_stage("members-hidden")
    for q in ("%20", "%20%20%20"):
        s, b = E.A.call("GET", f"/users/lookup?identification={q}")
        chk(f"[새는 곳] 회원 찾기(아이디가 공백 {q})에 손님(빈 아이디)이 안 나옴", s != 200, (s, b))
    s = E.A.call("GET", f"/users/lookup?identification={urllib.parse.quote(g.name)}")[0]
    chk("회원 찾기에 손님 닉네임 = 404", s == 404, s)
    chk("대조: 회원 찾기는 회원을 찾음", E.A.call("GET", "/users/lookup?identification=zchk-b")[0] == 200)
    for label, path in (("손님 닉네임으로 검색", f"/admin/users?q={urllib.parse.quote(g.name)}"), ("검색 없이", "/admin/users")):
        s, b = E.A.call("GET", path)
        ids = {p.get("id") for p in people_in(b)}
        chk(f"[새는 곳] 관리자 회원 목록({label})에 손님이 없음", s == 200 and g.uid not in ids, (s, g.uid in ids))
    s, b = E.A.call("GET", "/admin/users?q=zchk-b")
    chk("대조: 관리자 검색은 회원을 찾음", uid_of("B") in {p.get("id") for p in people_in(b)}, (s, str(b)[:200]))
    s = E.A.call("GET", f"/admin/users/{g.uid}")[0]
    chk("관리자의 손님 한 명 읽기 = 404", s == 404, s, extra=True)


# ============================================================ presence: 누가 와 있나
def presence(h, c):
    # (상태, 배열 — 배열이 아니면 None)
    s, b = c.call("GET", f"/boards/{h}/presence")
    return s, b if isinstance(b, list) else None


def who(h, c):
    # 와 있는 userId 집합. 읽기에 실패하면 {"상태 N"} — 어느 비교도 통과하지 않게
    s, items = presence(h, c)
    return {x.get("userId") for x in items} if s == 200 and items is not None else {f"상태 {s}"}


def absent(h, c, uid):
    w = who(h, c)
    return all(isinstance(x, int) for x in w) and uid not in w


def becomes(h, c, want, timeout=3.0):
    wait_until(lambda: who(h, c) == want, timeout)
    return who(h, c)


def presence_stage(name):
    h, z = stage(name, [("B", 10), ("D", 30)])
    z2 = zone2(h, [("C", 20)])
    link = mklink(z.id)
    g = join(link, uniq("보는"))
    return h, z, z2, link, g


def presence_list():
    h, z, z2, link, g = presence_stage("presence")
    A, B, C, Dd, X = E.A, U("B"), U("C"), U("D"), U("X")
    got_s = (presence(h, anon())[0], presence(h, X)[0], presence("nonexistent00", A)[0])
    chk("로그인 없음 401 · 남 X 404 · 없는 탁자 404", got_s == (401, 404, 404), got_s)
    s, items = presence(h, A)
    chk("아무도 안 보고 있으면 빈 목록", s == 200 and items == [], (s, items))
    tA, tB, tC, tG, tX = tab(A), tab(B), tab(C), tab(g), tab(X)
    chk("소켓만 열고 TAB:VIEW를 안 보낸 사람은 안 나옴", who(h, A) == set(), who(h, A))
    for t in (tA, tB, tC, tG, tX):
        t.view(h)
    all4 = {A.uid, B.uid, C.uid, g.uid}
    got_a = becomes(h, A, all4)
    chk("주인 = 보고 있는 사람 전부(보지 않는 D는 없음)", got_a == all4, got_a)
    chk("[새는 곳] 자격 없는 X는 TAB:VIEW를 보내도 목록에 없음", absent(h, A, X.uid), got_a)
    items = {x.get("userId"): x for x in presence(h, A)[1] or []}
    chk("항목 = {userId, nickname, guest, owner, zoneIds}", all({"userId", "nickname", "guest", "owner", "zoneIds"} <= set(x) for x in items.values()) and bool(items), list(items.values()))
    flags = {uid: (x.get("nickname"), x.get("guest"), x.get("owner")) for uid, x in items.items()}
    chk("값: 주인만 owner · 손님만 guest · 닉네임", flags == {A.uid: (A.name, False, True), B.uid: (B.name, False, False), C.uid: (C.name, False, False), g.uid: (g.name, True, False)}, flags)
    for label, c, want in (("B(첫 구역)", B, {A.uid, B.uid, g.uid}), ("C(둘째 구역)", C, {A.uid, C.uid}), ("손님(첫 구역)", g, {A.uid, B.uid, g.uid}), ("D(첫 구역, 안 보고 있음)", Dd, {A.uid, B.uid, g.uid})):
        got_w = who(h, c)
        chk(f"[새는 곳] {label} = 주인 + 같은 구역 사람만", got_w == want, (got_w, want))
    for label, c in (("주인", A), ("방문자 B", B), ("손님", g)):
        first = (presence(h, c)[1] or [{}])[0]
        chk(f"{label}가 받는 목록은 주인이 먼저", first.get("userId") == A.uid and first.get("owner") is True, presence(h, c)[1])
    tB2 = tab(B, h)
    ids = [x.get("userId") for x in presence(h, A)[1] or []]
    chk("같은 사람의 탭이 둘이어도 한 번만", ids.count(B.uid) == 1, ids)
    tB.close()
    time.sleep(0.5)
    chk("탭 하나를 닫아도 다른 탭이 보고 있으면 남음", B.uid in who(h, A), who(h, A))
    tB2.close()
    got_w = becomes(h, A, all4 - {B.uid})
    chk("마지막 탭을 닫으면 빠짐", got_w == all4 - {B.uid}, got_w)
    tA.view("")
    got_w = becomes(h, C, {C.uid})
    chk("주인이 다른 곳을 보면 방문자 목록에서도 주인이 빠짐", got_w == {C.uid}, got_w)
    tG.close()
    got_w = becomes(h, A, {C.uid})
    chk("손님이 소켓을 닫으면 빠짐", got_w == {C.uid}, got_w)


def presence_zones():
    # 사람마다 zoneIds: 주인 행 = 빈 배열 / 주인이 물으면 그 사람의 구역 전부 / 방문자가 물으면 그중 나도 든 구역만
    h, z1 = stage("presence-zones", [("B", 10), ("C", 20)])
    z2 = zone2(h, [("C", 20), ("D", 30)])
    z3 = mkzone(h, 10000, 2000, 2000, 1500, [("D", 10)], name="셋째")
    g = join(mklink(z1.id), uniq("구역들"))
    s = accept(mklink(z2.id).token, g)[0]
    chk("전제: 손님이 구역 둘에 듦", ok(s) and g.uid in zrows(z1.id) and g.uid in zrows(z2.id), s)
    A, B, C, Dd = E.A, U("B"), U("C"), U("D")
    for c in (A, B, C, Dd, g):
        tab(c, h)
    everyone = {A.uid, B.uid, C.uid, Dd.uid, g.uid}
    got_w = becomes(h, A, everyone)
    chk("전제: 다섯이 모두 보고 있음", got_w == everyone, got_w)

    def zids(label, viewer, want):
        s, items = presence(h, viewer)
        items = items or []
        shape = all(isinstance(x.get("zoneIds"), list) and all(isinstance(i, int) for i in x["zoneIds"]) and len(set(x["zoneIds"])) == len(x["zoneIds"]) for x in items)
        got_z = {x.get("userId"): sorted(x.get("zoneIds") or []) for x in items} if shape else items
        chk(label, s == 200 and shape and got_z == {k: sorted(v) for k, v in want.items()}, (s, got_z, "기대", want))

    a, b, c, d = A.uid, B.uid, C.uid, Dd.uid
    zids("주인이 받는 zoneIds = 그 사람이 든 구역 전부 · 주인 행은 빈 배열", A, {a: [], b: [z1.id], c: [z1.id, z2.id], d: [z2.id, z3.id], g.uid: [z1.id, z2.id]})
    zids("[새는 곳] B(구역 1)가 받는 zoneIds = 구역 1만(C·손님의 구역 2는 안 보임) · D는 목록에 없음", B, {a: [], b: [z1.id], c: [z1.id], g.uid: [z1.id]})
    zids("[새는 곳] C(구역 1·2)가 받는 zoneIds = 1·2만(D의 구역 3은 안 보임)", C, {a: [], b: [z1.id], c: [z1.id, z2.id], d: [z2.id], g.uid: [z1.id, z2.id]})
    zids("[새는 곳] D(구역 2·3)가 받는 zoneIds = 2·3만(C·손님의 구역 1은 안 보임) · B는 목록에 없음", Dd, {a: [], c: [z2.id], d: [z2.id, z3.id], g.uid: [z2.id]})
    zids("[새는 곳] 손님(구역 1·2)이 받는 zoneIds = 1·2만", g, {a: [], b: [z1.id], c: [z1.id, z2.id], d: [z2.id], g.uid: [z1.id, z2.id]})
    zput(z2.id, [("D", 30)])  # C를 구역 2에서 뺌(손님 행은 그대로)
    zids("C를 구역 2에서 빼면 주인이 받는 C의 zoneIds = [구역 1]", A, {a: [], b: [z1.id], c: [z1.id], d: [z2.id, z3.id], g.uid: [z1.id, z2.id]})
    zids("[새는 곳] 그 뒤 D의 목록에 C가 없음", Dd, {a: [], d: [z2.id, z3.id], g.uid: [z2.id]})


def presence_signal():
    h, z, z2, link, g = presence_stage("presence-sig")
    A, B, C, Dd, X = E.A, U("B"), U("C"), U("D"), U("X")
    other = new_board(A, "presence-other")
    tA, tB, tC = tab(A, h), tab(B, h), tab(C, h)
    tX, tOff = tab(X), tab(A, other)
    quiet("[새는 곳] 자격 없는 X가 처음 TAB:VIEW(보는 사람 집합이 안 바뀜)", lambda: tX.view(h), [tA, tB], PRESENCE, h)
    tD = tab(Dd)
    time.sleep(0.5)
    mC = tC.mark()
    Z.watch("방문자 D가 보기 시작", lambda: tD.view(h), [tA, tB], [tX], PRESENCE, h, exact=None)
    note(f"다른 구역 C의 탭이 그 신호를 받음 = {bool(Z.sigs(tC, mC, PRESENCE, h))}")
    chk("신호 뒤 다시 읽으면 D가 있음", Dd.uid in who(h, A), who(h, A))
    tD2 = tab(Dd)
    quiet("같은 사람(D)의 둘째 탭이 같은 탁자를 봄", lambda: tD2.view(h), [tA, tB], PRESENCE, h)
    quiet("같은 탭이 TAB:VIEW를 다시 보냄", lambda: tD.view(h), [tA, tB], PRESENCE, h, extra=True)
    quiet("D의 탭 둘 중 하나를 닫음", tD2.close, [tA, tB], PRESENCE, h)
    Z.watch("D의 마지막 탭이 닫힘", tD.close, [tA, tB], [tX], PRESENCE, h, exact=None)
    chk("닫힌 뒤 D가 없음", absent(h, A, Dd.uid), who(h, A))
    tD = tab(Dd, h)
    Z.watch("D가 다른 곳을 봄(TAB:VIEW \"\")", lambda: tD.view(""), [tA, tB], [tX], PRESENCE, h, exact=None)
    quiet("그 탁자를 안 보는 탭은 신호를 안 받음", lambda: tD.view(h), [tOff], PRESENCE, h, extra=True)
    tG = tab(g)
    Z.watch("손님이 보기 시작", lambda: tG.view(h), [tA, tB], [tX], PRESENCE, h, exact=None)
    m = tG.mark()
    tD.view("")
    chk("보고 있는 손님도 신호를 받음", bool(got(tG, m, PRESENCE, h)))
    Z.watch("손님이 끝남(링크 끊기)", lambda: link_del(link.id), [tA, tB], [tX], PRESENCE, h, exact=None)
    chk("끝난 손님이 목록에 없음", absent(h, A, g.uid), who(h, A))
    Z.watch("보고 있는 B를 구역에서 뺌(사람 목록 바꾸기)", lambda: zput(z.id, [("D", 30)]), [tA], [tB, tX], PRESENCE, h, exact=None)
    chk("[새는 곳] 구역에서 빠진 B는 (탭이 열려 있어도) 다시 읽은 목록에 없음", absent(h, A, B.uid), who(h, A))
    Z.watch("B가 빠진 뒤 D가 보기 시작(B는 이제 주인·방문자가 아님)", lambda: tD.view(h), [tA], [tB], PRESENCE, h, exact=None)


def presence_changes():
    # 시험-S4-2: 보고 있는 사람이 구역에 들거나 빠지면 보는 사람에게 신호 + 다시 읽은 목록에 반영
    h, z, z2, link, g = presence_stage("presence-chg")
    A, B, X = E.A, U("B"), U("X")
    tA, tB, tX = tab(A, h), tab(B, h), tab(X, h)
    got_w = becomes(h, A, {A.uid, B.uid})
    chk("시작: 주인 목록 = A·B(보고 있어도 구역 밖 X는 없음)", got_w == {A.uid, B.uid}, got_w)

    def step(label, act, yes, no, want):
        Z.watch(label, act, yes, no, PRESENCE, h, exact=None)
        got_w = becomes(h, A, want)
        chk(f"{label} -> 다시 읽은 주인 목록에 반영", got_w == want, (got_w, want))

    step("보고 있는 B를 사람 목록에서 뺌", lambda: zput(z.id, [("D", 30)]), [tA], [tB, tX], {A.uid})
    step("보고 있던 B를 사람 목록에 다시 넣음", lambda: zput(z.id, [("B", 10), ("D", 30)]), [tA], [tX], {A.uid, B.uid})
    step("보고 있던 X가 링크로 들어옴", lambda: accept(link.token, X), [tA, tB], [], {A.uid, B.uid, X.uid})
    tab(g, h)
    got_w = becomes(h, A, {A.uid, B.uid, X.uid, g.uid})
    chk("손님이 보기 시작하면 목록에 있음", g.uid in got_w, got_w)
    step("보고 있는 손님 내보내기", lambda: kick(z.id, g.uid), [tA, tB], [], {A.uid, B.uid, X.uid})
    g2 = join(link, uniq("나감"))
    tab(g2, h)
    got_w = becomes(h, A, {A.uid, B.uid, X.uid, g2.uid})
    chk("둘째 손님이 보기 시작하면 목록에 있음", g2.uid in got_w, got_w)
    step("보고 있는 손님이 나감(DELETE /users/session)", lambda: g2.call("DELETE", "/users/session"), [tA, tB], [], {A.uid, B.uid, X.uid})
    step("구역 지우기(B·X가 빠짐)", lambda: zdel(z.id), [tA], [tB, tX], {A.uid})


# ============================================================ race: 동시
def race_accept_delete():
    h, z = stage("race-del")
    X = U("X")
    recs = []
    for r in range(Z.RACE_ROUNDS):
        zput(z.id, [])  # 회원 행만 비움
        link = mklink(z.id, level=20)
        c, name = anon(), f"r{r}x"
        res = race([lambda: accept(link.token, c, name), lambda: accept(link.token, X), lambda: link_del(link.id)])
        codes = [x[0] for x in res]
        recs.append(dict(r=r, codes=codes, dt=max(x[2] for x in res), left=count(f"zone_members WHERE invite_id = {link.id}"), users=count(f"users WHERE is_guest AND nickname LIKE '{name} #%'"),
                         cookie=dead(c, 2) if ok(codes[0]) else me_of(c)[0] == 401, member=zrows(z.id).get(X.uid)))
    R = len(recs)
    odd = [(x["r"], x["codes"]) for x in recs if not ((ok(x["codes"][0]) or x["codes"][0] in (401, 404)) and (ok(x["codes"][1]) or x["codes"][1] == 404) and ok(x["codes"][2]))]
    chk(f"들어오기(손님·회원) 대 끊기 {R}번 동시: 응답은 성공 또는 404(손님은 401도)·끊기는 성공", not odd, odd[:4])
    chk(f"[새는 곳] {R}판 모두 끝난 뒤 끊긴 링크의 invite_id를 가진 행이 0", not any(x["left"] for x in recs), [(x["r"], x["left"]) for x in recs if x["left"]][:4])
    chk(f"[새는 곳] 끊긴 링크의 손님 users 행이 안 남음 · 손님 쿠키는 401", not any(x["users"] for x in recs) and all(x["cookie"] for x in recs), [(x["r"], x["codes"], x["users"], x["cookie"]) for x in recs if x["users"] or not x["cookie"]][:4])
    bad = [(x["r"], x["codes"][1], x["member"]) for x in recs if x["member"] != ((20, None) if ok(x["codes"][1]) else None)]
    chk("회원은 성공 응답이면 남고(invite_id 없음) 404면 행이 없음", not bad, bad[:4])
    chk(f"가장 느린 요청 ≤ {Z.SLOW}초(서로 기다림 없음)", max(x["dt"] for x in recs) <= Z.SLOW, max(x["dt"] for x in recs))
    note(f"{R}번 중 손님이 먼저 들어옴 {sum(ok(x['codes'][0]) for x in recs)}번 · 회원이 먼저 {sum(ok(x['codes'][1]) for x in recs)}번")


def race_second_zone():
    h, z = stage("race-2nd")
    z2 = zone2(h)
    recs = []
    for r in range(Z.RACE_ROUNDS):
        l1, l2 = mklink(z.id), mklink(z2.id)
        g = join(l1, f"s{r}z")
        res = race([lambda: accept(l2.token, g), lambda: link_del(l1.id)])
        code = res[0][0]
        time.sleep(0.2)
        state = (me_of(g)[0], zrows(z.id).get(g.uid), zrows(z2.id).get(g.uid), user_row(g.uid) is not None)
        good = state == (200, None, (10, l2.id), True) if ok(code) else code == 401 and state == (401, None, None, False)
        recs.append(dict(r=r, codes=[code, res[1][0]], dt=max(x[2] for x in res), good=good, state=state))
        link_del(l2.id)
    R = len(recs)
    chk(f"손님의 둘째 구역 들어오기 대 첫 링크 끊기 {R}번 동시: 성공이면 둘째 구역에 남고, 401이면 흔적 없음", all(x["good"] for x in recs), [(x["r"], x["codes"], x["state"]) for x in recs if not x["good"]][:4])
    chk(f"끊기는 모두 성공 · 가장 느린 요청 ≤ {Z.SLOW}초", all(ok(x["codes"][1]) for x in recs) and max(x["dt"] for x in recs) <= Z.SLOW, (max(x["dt"] for x in recs), [x["codes"] for x in recs if not ok(x["codes"][1])][:4]))
    note(f"{R}번 중 둘째 구역 들어오기가 성공 {sum(ok(x['codes'][0]) for x in recs)}번")


def race_names():
    h, z = stage("race-name")
    for r in range(3):
        link = mklink(z.id)
        name = f"동시{r}"
        cs = [anon() for _ in range(20)]
        res = race([lambda c=c: accept(link.token, c, name) for c in cs])
        codes = [x[0] for x in res]
        nicks = [str(D(me_of(c)[1]).get("nickname", "")) for c in cs]
        chk(f"같은 손님 이름 20개 동시 들어오기({r + 1}판): 모두 성공 · 닉네임 안 겹침", all(ok(s) for s in codes) and len(set(nicks)) == 20 and all(n.startswith(name + " #") for n in nicks), (sorted(set(codes)), len(set(nicks))))
        link_del(link.id)


def race_limits():
    h, z = stage("race-max")
    res = race([lambda: link_post(z.id, level=10, expiresIn=expires_in(TTL_DEF), allowGuest=True) for _ in range(20)])
    n = count(f"zone_invites WHERE zone_id = {z.id}")
    chk(f"링크 만들기 20개 동시: 살아 있는 링크 ≤ {LINK_MAX} · 성공 응답 수 = 행 수", n <= LINK_MAX and sum(ok(x[0]) for x in res) == n, (n, sorted(x[0] for x in res)))
    z2 = zone2(h)
    link = mklink(z2.id)
    cs = [anon() for _ in range(40)]
    res = race([lambda c=c, i=i: accept(link.token, c, f"정원{i}") for i, c in enumerate(cs)])
    n = len(zrows(z2.id))
    chk(f"손님 40명 동시 들어오기: 손님 행 ≤ {GUEST_MAX} · 성공 응답 수 = 행 수 · 구역 없는 손님 계정 0", n <= GUEST_MAX and sum(ok(x[0]) for x in res) == n and orphan_guests("정원") == 0, (n, sum(ok(x[0]) for x in res), orphan_guests("정원"), sorted({x[0] for x in res})))
    z3 = mkzone(h, 10000, 2000, 2000, 1500)
    link = mklink(z3.id, level=20)
    res = race([lambda: accept(link.token, U("X")) for _ in range(5)])
    chk("같은 회원이 같은 링크를 동시에 5번: 모두 성공 · 행 하나", all(ok(x[0]) for x in res) and zrows(z3.id) == {uid_of("X"): (20, None)}, ([x[0] for x in res], zrows(z3.id)), extra=True)


# ============================================================ 환경·도우미 확인(SETUP_ONLY=1, S4 구현이 없어도 도는 것)
def selfcheck():
    chk("supervisor가 뜸 · 계정 5개·노드 준비", E.http_up() and len(E.U) == 5 and E.dev > 0)
    cols = psql("SELECT table_name || '.' || column_name FROM information_schema.columns WHERE (table_name, column_name) IN (('users','is_guest'),('zone_members','invite_id'),('zone_invites','token_hash')) ORDER BY 1").split()
    note(f"S4 migration 열: {cols or '없음'}")
    h, z = stage("self", [("B", 10)])
    cd = ocard(h, 2100, 2100, nodeId=E.dev)
    chk("구역·카드 도우미", cd["zoneId"] == z.id and zlevels(U("B"), h) == {z.id: 10} and set(members(h, z.id)) == {uid_of("B")}, (cd["zoneId"], zlevels(U("B"), h)))
    tA = tab(E.A, h)
    Z.watch("신호 도우미(구역 이름 고침)", lambda: Z.zpatch(z.id, name="새 이름"), [tA], [], ZONES_CHANGE, h, exact=None)
    quiet("조용함 도우미(아무것도 안 함)", lambda: None, [tA], ZONES_CHANGE, h)
    c = anon()
    s = c.call("POST", "/users/session", {"identification": "zchk-b", "password": Z.PW})[0]
    c.uid, c.name = uid_of("B"), "zchk-b"
    old = clone(c)
    t = tab(c, h)
    chk("사본 쿠키로 같은 세션", s == 200 and me_of(old)[0] == 200 and tab_alive(t), (s, me_of(old)[0]))
    c.call("DELETE", "/users/session")
    chk("끊김 도우미: 로그아웃 뒤 옛 쿠키 401", dead(old), me_of(old)[0])
    check_ended("끊김 도우미", t)
    chk("소켓 거절 도우미: 옛 쿠키는 거절, 산 쿠키는 열림", socket_refused(old) and not socket_refused(U("B")))
    s, body = raw(anon(), "GET", "/users/session")
    chk("원문 요청 도우미", s == 401 and isinstance(body, bytes), (s, body[:80]))
    res = race([lambda: E.A.call("GET", "/users/session"), lambda: U("B").call("GET", "/users/session")])
    chk("동시 도우미", [x[0] for x in res] == [200, 200], res)
    chk("관리자 목록 도우미", uid_of("B") in {p.get("id") for p in people_in(E.A.call("GET", "/admin/users?q=zchk-b")[1])})
    chk("시각 도우미", parse_time(1_700_000_000) == 1_700_000_000 and parse_time(1_700_000_000_000) is None and parse_time("2023-11-14T22:13:20Z") is None)
    note(f"링크 정보 경로의 지금 상태 = {info('abc')[0]}")
    restart_supervisor()
    chk("supervisor 다시 띄우기: 회원 세션 유지", me_of(E.A)[0] == 200, me_of(E.A)[0])
    close_extra_tabs()
    drop_boards()
    chk("묶음 사이 정리: 기본 탁자만 남음", [b["isDefault"] for b in L(E.A.call("GET", "/boards")[1])] == [True])


# ============================================================ 실행
GROUPS = [
    ("make", "링크 만들기·목록·끊기", [make_basic, make_auth, make_limits]),
    ("info", "링크 정보", [info_values, info_404]),
    ("member", "회원 들어오기", [member_join, member_full]),
    ("guest", "손님 들어오기", [guest_refuse, guest_join, guest_second, guest_same_zone, guest_limit]),
    ("wall", "손님의 경계", [wall_open, wall_closed, wall_instances, wall_login, wall_leave, wall_restart]),
    ("end", "끝나는 때", [end_delete, end_kick, end_two_zones, end_sweep, end_restart]),
    ("members", "사람 목록과 손님", [members_put, members_list, members_hidden]),
    ("presence", "누가 와 있나", [presence_list, presence_zones, presence_signal, presence_changes]),
    ("race", "동시", [race_accept_delete, race_second_zone, race_names, race_limits]),
]


def port_busy():
    return "LISTEN" in subprocess.run(["ss", "-ltn", f"sport = :{Z.PORT}"], capture_output=True, text=True).stdout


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


def main():
    unknown = [k for k in Z.ONLY if k not in {g[0] for g in GROUPS}]
    if unknown or port_busy():
        shutil.rmtree(E.work, ignore_errors=True)  # import 때 만든 빈 작업 폴더
        sys.exit(f"모르는 묶음: {unknown}" if unknown else f"{Z.PORT} 사용 중")
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))  # 끊겨도 finally로 정리
    t0 = time.time()
    times = {}
    try:
        Z.build("supervisor")
        E.prepare()
        E.start_supervisor()
        E.setup()
        if os.environ.get("SETUP_ONLY"):
            Z.GROUP[0] = "환경·도우미"
            print("\n[환경·도우미]", flush=True)
            run_fn(selfcheck)
        else:
            for key, title, fns in GROUPS:
                if Z.ONLY and key not in Z.ONLY:
                    continue
                Z.GROUP[0] = title
                print(f"\n[{title}]", flush=True)
                g0 = time.time()
                for fn in fns:
                    run_fn(fn)
                times[title] = time.time() - g0
                WALL[0] = None
                close_extra_tabs()
                drop_boards()
        Z.GROUP[0] = "전체"
        print("\n[전체]", flush=True)
        chk("시험 내내 서버 오류(5xx) 응답이 한 번도 없었음", not Z.SERVER_ERRORS, Z.SERVER_ERRORS[:5])
        Z.print_table()
        lines = [l for l in Path(E.log).read_text(errors="replace").splitlines() if "panic" in l.lower()]
        print(f"\nsupervisor 로그 panic 줄 {len(lines)}개(거절 응답도 panic 경로를 씀)")
        print("묶음별 걸린 시간: " + " · ".join(f"{k} {v:.0f}초" for k, v in times.items()))
        print(f"걸린 시간 {time.time() - t0:.0f}초")
    finally:
        E.cleanup()
        if Z.BIN_DIR[0] and not os.environ.get("KEEP"):
            shutil.rmtree(Z.BIN_DIR[0], ignore_errors=True)
        left_db = psql(f"SELECT count(*) FROM pg_database WHERE datname = '{Z.DB}'", "workspace")
        print(f"정리: 남은 프로세스 {E.leftovers()}개 · 임시 DB {left_db}개 · {Z.PORT} {'사용 중' if port_busy() else '비어 있음'} · 작업 폴더 {'남음' if os.path.exists(E.work) else '지움'}", flush=True)
    sys.exit(1 if any(r[2] == "FAIL" for r in Z.RESULTS) else 0)


if __name__ == "__main__":
    main()
