#!/usr/bin/env python3
# 이메일 인증·비밀번호 재설정·아이디 찾기 API 확인 — 임시 DB·5051에서만(run.sh가 띄움). REF-email.md
# 메일은 발송이 꺼진 supervisor가 로그에 남긴다 -> 그 로그(SUP_LOG)에서 읽는다. 첫 계정 확인이 있어 DB가 빈 상태에서 맨 먼저 돌아야 한다
# 실행: BASE=http://127.0.0.1:5051 CHECK_DB=<임시 DB> SUP_LOG=<supervisor 로그> python3 scripts/check/email-api.py
import http.cookiejar, itertools, json, os, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

BASE = os.environ.get("BASE", "http://127.0.0.1:5051")
API = BASE + "/api"
DB = os.environ.get("CHECK_DB", "")
LOG = os.environ.get("SUP_LOG", "")
PW = "pw-1234-check"
fails = 0
RUN = int(time.time() * 1000)
seq = itertools.count(1)


def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(op, method, path, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with op.open(req) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def js(b):
    try:
        return json.loads(b)
    except Exception:
        return None


def ok(name, cond, extra=""):
    global fails
    print(("PASS " if cond else "FAIL ") + name + (f"  -- {extra}" if extra and not cond else ""))
    if not cond:
        fails += 1


def skip(name, why):
    print(f"SKIP {name}  -- {why}")


def psql(sql):
    r = subprocess.run(["docker", "exec", "postgres15", "psql", "-U", "irony", "-d", DB, "-v", "ON_ERROR_STOP=1", "-qAtc", sql], check=True, capture_output=True, text=True)
    return r.stdout.strip()


# ---- 메일 = supervisor 로그 ----
TS = re.compile(r"^\d{4}/\d{2}/\d{2} \d{2}:\d{2}:\d{2}(\.\d+)? ")
HEAD = re.compile(r"\[mail\] \(발송 꺼짐\) to=(\S+) subject=(.*)$")


def mails():
    out, cur = [], None
    with open(LOG, encoding="utf-8", errors="replace") as f:
        for line in f.read().split("\n"):
            if TS.match(line):
                m = HEAD.search(line)
                cur = {"to": m.group(1), "subject": m.group(2), "lines": []} if m else None
                if cur:
                    out.append(cur)
            elif cur is not None:
                cur["lines"].append(line)
    for m in out:
        m["body"] = "\n".join(m["lines"])
    return out


def mark():
    return len(mails())


def wait_mail(to, since, kind=None, timeout=3.0):
    """since 이후 to 앞으로 온 메일(제목에 kind) — 발송이 커밋 뒤 비동기라 잠깐 기다린다"""
    end = time.time() + timeout
    while True:
        for m in mails()[since:]:
            if m["to"].lower() == to.lower() and (kind is None or kind in m["subject"]):
                return m
        if time.time() >= end:
            return None
        time.sleep(0.1)


def mails_to(to, since):
    return [m for m in mails()[since:] if m["to"].lower() == to.lower()]


def token_of(m, kind):
    r = re.search(rf"(https?://\S+?)/{kind}\?token=([A-Za-z0-9_-]{{43}})(?![A-Za-z0-9_-])", m["body"]) if m else None
    return r.group(2) if r else None


def link_base(m, kind):
    r = re.search(rf"(https?://\S+?)/{kind}\?token=", m["body"]) if m else None
    return r.group(1) if r else None


def settle(sec=1.0):
    time.sleep(sec)


# ---- 계정 도우미 ----
def signup(tag, email=None, origin=None, nickname=None):
    ident = f"{tag}-{RUN}-{next(seq)}"
    email = email or f"{ident}@check.test"
    since = mark()
    s, b = call(client(), "POST", "/users", {"identification": ident, "nickname": nickname or ident, "password": PW, "email": email},
                {"Origin": origin} if origin else None)
    return {"ident": ident, "email": email, "pw": PW, "status": s, "body": js(b), "since": since}


def sign_in(ident, pw):
    op = client()
    s, b = call(op, "POST", "/users/session", {"identification": ident, "password": pw})
    return op, s, js(b)


def verified_user(tag):
    """가입 -> 메일의 링크 토큰으로 인증 -> 로그인 가능한 계정"""
    u = signup(tag)
    assert u["status"] == 200 and u["body"]["signupPending"], u
    m = wait_mail(u["email"], u["since"], "이메일 인증")
    t = token_of(m, "verify")
    assert t, (u, m)
    s, b = call(client(), "POST", "/users/verify", {"token": t})
    assert s == 200 and js(b) == {"signup": True}, (s, b)
    return u


def me(op):
    s, b = call(op, "GET", "/users/session")
    return s, js(b)


def avail(email):
    s, b = call(client(), "GET", "/users/available?email=" + urllib.parse.quote(email, safe=""))
    return s, js(b)


# ---- 0. 격리 확인 ----
assert LOG and os.path.exists(LOG), "SUP_LOG(supervisor 로그 경로)가 필요합니다"
with open(LOG, encoding="utf-8", errors="replace") as f:
    ok("메일 발송 꺼짐 모드(키 없음) — 이 확인은 로그 모드에서만 돈다", "[mail] 발송 켜짐=false" in f.read())

# ---- 1. 첫 계정(관리자) = 인증 면제 ----
exempt = None   # 주소는 있고 인증은 안 한, 가입 대기도 아닌 계정(첫 관리자와 같은 상태)
users0 = int(psql("SELECT count(*) FROM users"))
if users0 == 0:
    u = signup("first")
    j = u["body"] or {}
    ok("첫 계정 가입 200 · signupPending false", u["status"] == 200 and j.get("signupPending") is False, (u["status"], j))
    ok("첫 계정 = 관리자 권한", "admin" in (j.get("perms") or []), j)
    ok("첫 계정 = 주소 저장 · 아직 미인증 표시", j.get("email") == u["email"] and j.get("emailVerified") is False, j)
    op, s, jj = sign_in(u["ident"], PW)
    ok("첫 계정 = 인증 없이 로그인 200", s == 200 and (jj or {}).get("signupPending") is False, (s, jj))
    settle()
    ok("첫 계정 = 인증 메일 안 감", not mails_to(u["email"], u["since"]), mails_to(u["email"], u["since"]))
    exempt = u
else:
    skip("첫 계정 면제(관리자·인증 없이 로그인·메일 없음)", f"DB에 회원이 이미 {users0}명")
    u = signup("exempt")
    assert u["status"] == 200, u
    psql(f"UPDATE users SET signup_expires_at = NULL, email_verified_at = NULL WHERE identification = '{u['ident']}'")
    exempt = u
exempt_op, s, _ = sign_in(exempt["ident"], PW)
assert s == 200, s

# ---- 2. 가입 검사 ----
s, b = call(client(), "POST", "/users", {"identification": f"nomail-{RUN}", "nickname": f"nomail-{RUN}", "password": PW})
ok("가입: 이메일 없음 400 + 안내", s == 400 and js(b) and js(b).get("message") == "이메일을 입력하세요", (s, b))
s, b = call(client(), "POST", "/users", {"identification": f"nomail2-{RUN}", "nickname": f"nomail2-{RUN}", "password": PW, "email": "   "})
ok("가입: 공백 이메일 400", s == 400, (s, b))
for bad in ["not-an-email", "a@b", "Name <a@b.co>", "a b@c.co", "@check.test"]:
    u = signup("badmail", email=bad)
    ok(f"가입: 잘못된 이메일 '{bad}' 400", u["status"] == 400 and "형식" in ((u["body"] or {}).get("message", "")), (u["status"], u["body"]))
u = signup("longmail", email="a" * 250 + "@check.test")
ok("가입: 254자 넘는 이메일 400", u["status"] == 400, (u["status"], u["body"]))
ok("가입 실패한 계정은 안 만들어짐", psql(f"SELECT count(*) FROM users WHERE identification LIKE 'badmail-{RUN}-%' OR identification LIKE 'longmail-{RUN}-%'") == "0")

dup_email = f"Dup.{RUN}@Check.Test"
a = signup("dup-a", email=dup_email)
ok("가입: 대문자 섞인 이메일 200 · 대기", a["status"] == 200 and a["body"]["signupPending"] is True and a["body"]["email"] == dup_email, (a["status"], a["body"]))
b2 = signup("dup-b", email=dup_email.lower())
ok("가입: 같은 이메일(대소문자만 다름) 400 + 안내", b2["status"] == 400 and (b2["body"] or {}).get("message") == "이미 쓰는 이메일입니다", (b2["status"], b2["body"]))
s, j = avail(dup_email.lower())
ok("available: 가입 대기 중인 주소 = 못 씀 + 이유", s == 200 and j["available"] is False and j["message"] == "이미 쓰는 이메일입니다", (s, j))
s, j = avail(f"free-{RUN}@check.test")
ok("available: 안 쓰는 주소 = 쓸 수 있음", s == 200 and j["available"] is True and j["message"] == "", (s, j))
s, j = avail("nope")
ok("available: 형식 오류 = 못 씀 + 이유", s == 200 and j["available"] is False and "형식" in j["message"], (s, j))
s, j = avail("")
ok("available: 빈 값 = 못 씀 + 이유", s == 200 and j["available"] is False and j["message"] != "", (s, j))
s, j = avail(f"plus+tag-{RUN}@check.test")
ok("available: + 들어간 주소 = 쓸 수 있음", s == 200 and j["available"] is True, (s, j))

# ---- 3. 새 가입 = 인증 전 로그인 428 -> 재발송 -> 인증 ----
p = signup("pend", origin="https://nexus.example.test")
ok("가입(일반) = 200 · signupPending true · emailVerified false", p["status"] == 200 and p["body"]["signupPending"] is True and p["body"]["emailVerified"] is False and "admin" not in p["body"]["perms"], (p["status"], p["body"]))
m1 = wait_mail(p["email"], p["since"], "이메일 인증")
ok("가입 메일 = 그 주소로 1통(제목 이메일 인증)", m1 is not None and len(mails_to(p["email"], p["since"])) == 1, m1)
t1 = token_of(m1, "verify")
ok("메일에 /verify?token= 링크(43자 base64url)", t1 is not None, m1 and m1["body"])
ok("링크 앞부분 = 요청 Origin", link_base(m1, "verify") == "https://nexus.example.test", link_base(m1, "verify"))
ok("메일 본문에 인증 안내 문구", m1 is not None and "인증" in m1["body"])
op, s, j = sign_in(p["ident"], PW)
ok("인증 전 로그인 = 428 + 안내", s == 428 and "인증" in (j or {}).get("message", ""), (s, j))
op, s, j = sign_in(p["ident"], "wrong-" + PW)
ok("인증 전 · 틀린 비밀번호 = 400 (428로 존재 여부를 알리지 않음)", s == 400 and j.get("message") == "존재하지 않는 계정입니다", (s, j))

before = mark()
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"], "password": "wrong-" + PW})
ok("재발송: 틀린 비밀번호 400", s == 400, (s, b))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": f"nobody-{RUN}", "password": PW})
ok("재발송: 없는 아이디 400(같은 안내)", s == 400 and js(b).get("message") == "존재하지 않는 계정입니다", (s, b))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"]})
ok("재발송: 비밀번호 없음 400", s == 400, (s, b))
settle(0.6)
ok("재발송 거절 = 메일 안 감", not mails_to(p["email"], before), mails_to(p["email"], before))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"], "password": PW})
ok("재발송 200", s == 200, (s, b))
m2 = wait_mail(p["email"], before, "이메일 인증")
t2 = token_of(m2, "verify")
ok("재발송 메일 = 새 토큰", t2 is not None and t2 != t1, (t1, t2))
ok("재발송 링크 앞부분 = 요청 Host(Origin 없음)", link_base(m2, "verify") == BASE, link_base(m2, "verify"))

s, b = call(client(), "POST", "/users/verify", {"token": t1})
ok("verify: 첫 메일 토큰은 새 토큰이 나온 뒤 무효 400", s == 400 and "만료" in js(b).get("message", ""), (s, b))
for name, body in [("빈 토큰", {"token": ""}), ("토큰 없음", {}), ("엉뚱한 토큰", {"token": "x" * 43})]:
    s, b = call(client(), "POST", "/users/verify", body)
    ok(f"verify: {name} 400", s == 400, (s, b))
s, b = call(client(), "POST", "/users/verify", {"token": t2})
ok("verify: 최신 토큰 200 · signup true", s == 200 and js(b) == {"signup": True}, (s, b))
s, b = call(client(), "POST", "/users/verify", {"token": t2})
ok("verify: 쓴 토큰 다시 = 400(1회용)", s == 400, (s, b))
p_op, s, j = sign_in(p["ident"], PW)
ok("인증 뒤 로그인 200", s == 200, (s, j))
s, j = me(p_op)
ok("인증 뒤 계정 = emailVerified true · signupPending false · 주소 그대로", s == 200 and j["emailVerified"] is True and j["signupPending"] is False and j["email"] == p["email"], (s, j))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"], "password": PW})
ok("재발송: 이미 인증된 계정 400", s == 400 and "이미 인증" in js(b).get("message", ""), (s, b))
ok("인증된 계정의 토큰 행 없음(1회용으로 지움)", psql(f"SELECT count(*) FROM email_tokens t JOIN users u ON u.id = t.user_id WHERE u.identification = '{p['ident']}'") == "0")

# ---- 4. 기한 지난 가입 = 없는 계정 ----
x = signup("expired")
wait_mail(x["email"], x["since"], "이메일 인증")
psql(f"UPDATE users SET signup_expires_at = NOW() - interval '1 minute' WHERE identification = '{x['ident']}'")
op, s, j = sign_in(x["ident"], PW)
ok("기한 지난 가입 로그인 = 400 존재하지 않는 계정", s == 400 and j.get("message") == "존재하지 않는 계정입니다", (s, j))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": x["ident"], "password": PW})
ok("기한 지난 가입 재발송 = 400", s == 400 and js(b).get("message") == "존재하지 않는 계정입니다", (s, b))

# 링크 기한(토큰 expires_at)
y = signup("tokexp")
my = wait_mail(y["email"], y["since"], "이메일 인증")
ty = token_of(my, "verify")
psql(f"UPDATE email_tokens SET expires_at = NOW() - interval '1 minute' WHERE user_id = (SELECT id FROM users WHERE identification = '{y['ident']}')")
s, b = call(client(), "POST", "/users/verify", {"token": ty})
ok("verify: 기한 지난 토큰 400", s == 400 and "만료" in js(b).get("message", ""), (s, b))
op, s, j = sign_in(y["ident"], PW)
ok("토큰 기한 지나 인증 못 한 가입은 계속 428(기한은 가입 쪽)", s == 428, (s, j))

# ---- 5. 비밀번호 재설정 ----
r = verified_user("reset")
jar_a, s1, _ = sign_in(r["ident"], PW)
jar_b, s2, _ = sign_in(r["ident"], PW)
ok("재설정 준비: 같은 계정 두 기기 로그인", s1 == 200 and s2 == 200 and me(jar_a)[0] == 200 and me(jar_b)[0] == 200)

before = mark()
unknown = f"unknown-{RUN}@check.test"
s, b = call(client(), "POST", "/users/password/reset-request", {"email": unknown})
msg_unknown = (js(b) or {}).get("message")
ok("재설정 요청: 없는 주소 200 + 안내 문구", s == 200 and bool(msg_unknown), (s, b))
s, b = call(client(), "POST", "/users/password/reset-request", {"email": r["email"].upper()})
msg_known = (js(b) or {}).get("message")
ok("재설정 요청: 있는 주소(대문자로) 200 · 없는 주소와 같은 문구", s == 200 and msg_known == msg_unknown, (s, msg_known, msg_unknown))
s, b = call(client(), "POST", "/users/password/reset-request", {"email": "nope"})
ok("재설정 요청: 형식 오류 400", s == 400, (s, b))
r1m = wait_mail(r["email"], before, "비밀번호 재설정")
settle(0.6)
ok("재설정 요청: 없는 주소에는 메일 안 감", not mails_to(unknown, before), mails_to(unknown, before))
ok("재설정 요청: 인증된 주소에 메일 1통(제목 비밀번호 재설정)", r1m is not None and len(mails_to(r["email"], before)) == 1, mails_to(r["email"], before))
r1 = token_of(r1m, "reset")
ok("재설정 메일에 /reset?token= 링크", r1 is not None, r1m and r1m["body"])

before2 = mark()
s, b = call(client(), "POST", "/users/password/reset-request", {"email": r["email"]})
r2m = wait_mail(r["email"], before2, "비밀번호 재설정")
r2 = token_of(r2m, "reset")
ok("재설정 두 번째 요청 = 새 토큰", s == 200 and r2 and r2 != r1, (s, r1, r2))
s, b = call(client(), "POST", "/users/password/reset", {"token": r1, "password": "new-" + PW})
ok("재설정: 첫 메일 토큰은 무효 400", s == 400 and "만료" in js(b).get("message", ""), (s, b))
s, b = call(client(), "POST", "/users/password/reset", {"token": r2, "password": ""})
ok("재설정: 빈 비밀번호 400", s == 400, (s, b))
s, b = call(client(), "POST", "/users/password/reset", {"token": "y" * 43, "password": "new-" + PW})
ok("재설정: 엉뚱한 토큰 400", s == 400, (s, b))
s, b = call(client(), "POST", "/users/verify", {"token": r2})
ok("verify에 재설정 토큰 = 400(종류가 다름)", s == 400, (s, b))
ok("나쁜 시도 뒤에도 재설정 토큰은 그대로", psql(f"SELECT count(*) FROM email_tokens WHERE kind = 'reset' AND user_id = (SELECT id FROM users WHERE identification = '{r['ident']}')") == "1")

NEWPW = "new-" + PW
s, b = call(client(), "POST", "/users/password/reset", {"token": r2, "password": NEWPW})
ok("재설정: 최신 토큰 + 새 비밀번호 200", s == 200, (s, b))
ok("재설정 뒤 첫 기기 세션 = 401", me(jar_a)[0] == 401, me(jar_a))
ok("재설정 뒤 둘째 기기 세션 = 401(모든 기기 로그아웃)", me(jar_b)[0] == 401, me(jar_b))
ok("재설정 뒤 세션 행 0개", psql(f"SELECT count(*) FROM user_sessions WHERE user_id = (SELECT id FROM users WHERE identification = '{r['ident']}')") == "0")
op, s, j = sign_in(r["ident"], PW)
ok("재설정 뒤 옛 비밀번호 거절 400", s == 400, (s, j))
op, s, j = sign_in(r["ident"], NEWPW)
ok("재설정 뒤 새 비밀번호 로그인 200", s == 200, (s, j))
s, b = call(client(), "POST", "/users/password/reset", {"token": r2, "password": "again-" + PW})
ok("재설정: 쓴 토큰 다시 = 400(1회용)", s == 400, (s, b))
op, s, j = sign_in(r["ident"], NEWPW)
ok("재설정: 거절된 재사용은 비밀번호를 안 바꿈", s == 200, (s, j))

before = mark()
call(client(), "POST", "/users/password/reset-request", {"email": r["email"]})
r3 = token_of(wait_mail(r["email"], before, "비밀번호 재설정"), "reset")
psql(f"UPDATE email_tokens SET expires_at = NOW() - interval '1 minute' WHERE kind = 'reset' AND user_id = (SELECT id FROM users WHERE identification = '{r['ident']}')")
s, b = call(client(), "POST", "/users/password/reset", {"token": r3, "password": "late-" + PW})
ok("재설정: 기한(30분) 지난 토큰 400", s == 400 and "만료" in js(b).get("message", ""), (s, b))

# 요청한 뒤 주소가 바뀌면 그 링크는 무효
z = verified_user("moved")
before = mark()
call(client(), "POST", "/users/password/reset-request", {"email": z["email"]})
tz = token_of(wait_mail(z["email"], before, "비밀번호 재설정"), "reset")
psql(f"UPDATE users SET email = 'moved-{RUN}@check.test' WHERE identification = '{z['ident']}'")
s, b = call(client(), "POST", "/users/password/reset", {"token": tz, "password": "moved-" + PW})
ok("재설정: 요청 뒤 주소가 바뀌었으면 400", s == 400, (s, b))

# ---- 6. 인증 안 한 주소(첫 관리자) · 정지 계정 = 메일 안 감 ----
before = mark()
s, b = call(client(), "POST", "/users/password/reset-request", {"email": exempt["email"]})
ok("재설정 요청: 인증 전 주소(첫 관리자) 200 · 같은 문구", s == 200 and js(b).get("message") == msg_unknown, (s, b))
s, b = call(client(), "POST", "/users/identification/find", {"email": exempt["email"]})
ok("아이디 찾기: 인증 전 주소 200", s == 200, (s, b))
settle()
ok("인증 전 주소 = 재설정·찾기 메일 안 감", not mails_to(exempt["email"], before), mails_to(exempt["email"], before))

sus = verified_user("susp")
psql(f"UPDATE users SET suspended_at = NOW() WHERE identification = '{sus['ident']}'")
op, s, j = sign_in(sus["ident"], PW)
ok("정지 계정 로그인 = 403(정지 안내)", s == 403, (s, j))
before = mark()
s1, b1 = call(client(), "POST", "/users/password/reset-request", {"email": sus["email"]})
s2, b2_ = call(client(), "POST", "/users/identification/find", {"email": sus["email"]})
ok("정지 계정: 재설정·찾기 요청 = 200 · 같은 문구", s1 == 200 and s2 == 200 and js(b1).get("message") == msg_unknown and js(b2_).get("message") == msg_unknown, (s1, b1, s2, b2_))
settle()
ok("정지 계정 = 재설정·찾기 메일 안 감", not mails_to(sus["email"], before), mails_to(sus["email"], before))

# ---- 7. 아이디 찾기 ----
f = verified_user("findme")
before = mark()
s, b = call(client(), "POST", "/users/identification/find", {"email": f["email"].upper()})
fm = wait_mail(f["email"], before, "아이디")
ok("아이디 찾기: 200 · 같은 문구", s == 200 and js(b).get("message") == msg_unknown, (s, b))
ok("아이디 찾기 메일 본문에 로그인 아이디", fm is not None and f["ident"] in fm["body"], fm and fm["body"])
ok("아이디 찾기 메일에는 토큰 링크 없음", fm is not None and "token=" not in fm["body"], fm and fm["body"])
before = mark()
s, b = call(client(), "POST", "/users/identification/find", {"email": unknown})
settle(0.6)
ok("아이디 찾기: 없는 주소 200 · 같은 문구 · 메일 안 감", s == 200 and js(b).get("message") == msg_unknown and not mails_to(unknown, before), (s, b))
s, b = call(client(), "POST", "/users/identification/find", {})
ok("아이디 찾기: 주소 없음 400", s == 400, (s, b))

# ---- 8. 계정 이메일 변경(PUT /users/email) ----
s, b = call(client(), "PUT", "/users/email", {"email": f"anon-{RUN}@check.test"})
ok("이메일 변경: 로그인 없이 401", s == 401, (s, b))
s, j = me(exempt_op)
ok("첫 관리자 = 주소 있음 · 미인증 표시", s == 200 and j["email"] == exempt["email"] and j["emailVerified"] is False, (s, j))
before = mark()
s, b = call(exempt_op, "PUT", "/users/email", {"email": exempt["email"]})
em = wait_mail(exempt["email"], before, "이메일 인증")
ok("미인증 주소를 같은 주소로 다시 등록 = 200 · 인증 메일", s == 200 and em is not None, (s, b, em))
te = token_of(em, "verify")
s, b = call(client(), "POST", "/users/verify", {"token": te})
ok("verify(주소 등록) = 200 · signup false", s == 200 and js(b) == {"signup": False}, (s, b))
s, j = me(exempt_op)
ok("인증 뒤 계정 = emailVerified true · 주소 그대로", s == 200 and j["emailVerified"] is True and j["email"] == exempt["email"], (s, j))
s, b = call(exempt_op, "PUT", "/users/email", {"email": exempt["email"].upper()})
ok("이메일 변경: 이미 인증된 같은 주소 400", s == 400 and "이미 인증" in js(b).get("message", ""), (s, b))
s, b = call(exempt_op, "PUT", "/users/email", {"email": r["email"]})
ok("이메일 변경: 다른 회원이 쓰는 주소 400", s == 400 and js(b).get("message") == "이미 쓰는 이메일입니다", (s, b))
s, b = call(exempt_op, "PUT", "/users/email", {"email": "nope"})
ok("이메일 변경: 형식 오류 400", s == 400, (s, b))

new_email = f"changed-{RUN}@check.test"
before = mark()
s, b = call(exempt_op, "PUT", "/users/email", {"email": new_email})
cm = wait_mail(new_email, before, "이메일 인증")
ok("이메일 변경: 새 주소로 인증 메일 200", s == 200 and cm is not None, (s, b, cm))
ok("이메일 변경: 옛 주소로는 메일 안 감", not mails_to(exempt["email"], before), mails_to(exempt["email"], before))
s, j = me(exempt_op)
ok("이메일 변경: 인증 전까지 계정은 옛 주소 · 인증됨 그대로", s == 200 and j["email"] == exempt["email"] and j["emailVerified"] is True, (s, j))
s, jv = avail(new_email)
ok("이메일 변경 대기 중인 새 주소는 아직 남이 쓸 수 있음(토큰에만 있음)", s == 200 and jv["available"] is True, (s, jv))
tc = token_of(cm, "verify")
s, b = call(client(), "POST", "/users/verify", {"token": tc})
ok("verify(주소 변경) = 200 · signup false", s == 200 and js(b) == {"signup": False}, (s, b))
s, j = me(exempt_op)
ok("인증 뒤 계정 = 새 주소 · 인증됨", s == 200 and j["email"] == new_email and j["emailVerified"] is True, (s, j))
s, jv = avail(exempt["email"])
ok("옛 주소는 다시 쓸 수 있음", s == 200 and jv["available"] is True, (s, jv))
s, jv = avail(new_email)
ok("새 주소는 이제 못 씀", s == 200 and jv["available"] is False, (s, jv))
before = mark()
call(client(), "POST", "/users/identification/find", {"email": new_email})
ok("바꾼 새 주소로 찾기 메일", wait_mail(new_email, before, "아이디") is not None)

# 변경 대기 중에 남이 그 주소로 가입하면, 인증할 때 거절
race = f"race-{RUN}@check.test"
before = mark()
call(exempt_op, "PUT", "/users/email", {"email": race})
tr = token_of(wait_mail(race, before, "이메일 인증"), "verify")
w = signup("racer", email=race)
ok("변경 대기 중인 주소로 남이 가입 = 200(토큰 단계에선 안 막음)", w["status"] == 200, (w["status"], w["body"]))
s, b = call(client(), "POST", "/users/verify", {"token": tr})
ok("그 뒤 변경 인증 = 400(주소를 남이 씀)", s == 400 and js(b).get("message") == "이미 쓰는 이메일입니다", (s, b))
s, j = me(exempt_op)
ok("거절됐으니 계정 주소는 그대로", j["email"] == new_email, j)

print(f"\n{'OK' if fails == 0 else f'{fails} FAIL'}")
sys.exit(1 if fails else 0)
