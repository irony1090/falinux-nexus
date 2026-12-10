#!/usr/bin/env python3
# 이메일 인증번호(6자리)·비밀번호 재설정·아이디 찾기 API 확인 — supervisor 임시 DB·5051에서만(api-run.sh가 띄움). REF-email.md · REF-email-pin.md
# 메일은 발송이 꺼진 supervisor가 로그에 남긴다 -> 그 로그(SUPERVISOR_LOG)에서 번호를 읽는다. 첫 계정 확인이 있어 DB가 빈 상태에서 맨 먼저 돌아야 한다
# 틀린 시도가 다른 시나리오의 하루 20번에 걸리지 않게 시나리오마다 새 회원을 쓴다. 번호는 문자열 그대로(앞자리 0) 다룬다
# 실행: BASE=http://127.0.0.1:5051 CHECK_DB=<임시 DB> SUPERVISOR_LOG=<supervisor 로그> python3 scripts/check/supervisor/email-api.py
import http.cookiejar, itertools, json, os, re, subprocess, sys, threading, time, urllib.error, urllib.parse, urllib.request

BASE = os.environ.get("BASE", "http://127.0.0.1:5051")
API = BASE + "/api"
DB = os.environ.get("CHECK_DB", "")
LOG = os.environ.get("SUPERVISOR_LOG", "")
PW = "pw-1234-check"
NEWPW = "new-" + PW
fails = passes = skips = 0
RUN = int(time.time() * 1000)
seq = itertools.count(1)

VERIFY, RESET, FINDID = "이메일 인증번호", "비밀번호 재설정 인증번호", "아이디 안내"  # 메일 제목(앞의 "[Nexus] " 뒤)
BAD_SHAPE = "인증번호 6자리를 입력하세요"
CODE_GONE = "5번 틀렸거나 30분이 지났습니다. 새 번호를 받으세요"
DAY_OVER = "오늘은 더 시도할 수 없습니다. 내일 다시 시도하세요"
RESET_FAIL = "인증번호가 맞지 않거나 만료되었습니다"
NOUSER = "존재하지 않는 계정입니다"


def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(op, method, path, body=None, headers=None, timeout=30):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with op.open(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except Exception as e:  # 시간 초과·연결 끊김 = 상태 0
        return 0, f"{type(e).__name__}: {e}".encode()


def js(b):
    try:
        return json.loads(b)
    except Exception:
        return None


def ok(name, cond, extra=""):
    global fails, passes
    print(("PASS " if cond else "FAIL ") + name + (f"  -- {extra}" if extra and not cond else ""))
    if cond:
        passes += 1
    else:
        fails += 1


def skip(name, why):
    global skips
    skips += 1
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
        m["body"] = "\n".join(m["lines"]).strip("\n")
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


def paras(m):
    return m["body"].split("\n\n") if m else []


def code_of(m):
    """메일 본문에서 번호 — 한 줄에 6자리만 있는 줄이 정확히 하나일 때만(문자열 그대로)"""
    c = re.findall(r"^(\d{6})$", m["body"], re.M) if m else []
    return c[0] if len(c) == 1 else None


def check_code_mail(label, m, subject, screen=None, nick=None):
    sub = "[Nexus] " + subject
    ok(f"{label}: 제목 = {sub} · 제목에 번호 없음", m is not None and m["subject"] == sub and not re.search(r"\d{6}", m["subject"]), m and m["subject"])
    ps = paras(m)
    ok(f"{label}: 문단이 빈 줄로 나뉘고 번호가 한 줄에 6자리만", len(ps) == 4 and re.fullmatch(r"\d{6}", ps[1]) is not None, ps)
    low = (m["body"] + " " + m["subject"]).lower() if m else ""
    ok(f"{label}: 본문·제목에 링크(http)·token 없음", m is not None and "http" not in low and "token" not in low)
    first = ps[0].split("\n")[0] if ps else ""
    if screen:
        ok(f"{label}: 첫 줄에 '{screen}' 안내", screen in first, first)
    if nick:
        ok(f"{label}: 첫 줄에 닉네임", nick in first, first)


def settle(sec=1.0):
    time.sleep(sec)


def wrong_code(real, k=0):
    """실제 번호와 다른 6자리 문자열(앞자리 0도 문자열로) — k가 다르면 다른 번호"""
    c = f"{(100003 + k * 7919) % 1000000:06d}"
    return c if c != real else f"{(100004 + k * 7919) % 1000000:06d}"


# ---- DB 도우미 ----
def uid_sql(ident):
    return f"(SELECT id FROM users WHERE identification = '{ident}')"


def n_attempts(ident):
    return int(psql(f"SELECT count(*) FROM email_attempts WHERE user_id = {uid_sql(ident)}"))


def tok_attempts(ident, kind="verify"):
    v = psql(f"SELECT attempts FROM email_tokens WHERE kind = '{kind}' AND user_id = {uid_sql(ident)}")
    return int(v) if v != "" else None


def tok_ttl(ident, kind="verify"):
    """번호가 만료되기까지 남은 초"""
    return int(psql(f"SELECT EXTRACT(EPOCH FROM (expires_at - NOW()))::int FROM email_tokens WHERE kind = '{kind}' AND user_id = {uid_sql(ident)}"))


def fill_attempts(ident, n, age="0 seconds"):
    psql(f"INSERT INTO email_attempts (user_id, created_at) SELECT id, NOW() - interval '{age}' FROM users, generate_series(1, {n}) WHERE identification = '{ident}'")


# ---- 계정·번호 도우미 ----
def signup(tag, email=None, nickname=None):
    ident = f"{tag}-{RUN}-{next(seq)}"
    email = email or f"{ident}@check.test"
    since = mark()
    s, b = call(client(), "POST", "/users", {"identification": ident, "nickname": nickname or ident, "password": PW, "email": email})
    return {"ident": ident, "email": email, "pw": PW, "status": s, "body": js(b), "since": since}


def sign_in(ident, pw):
    op = client()
    s, b = call(op, "POST", "/users/session", {"identification": ident, "password": pw})
    return op, s, js(b)


def verify(u, code, op=None, pw=None):
    op = op or client()
    s, b = call(op, "POST", "/users/verify", {"identification": u["ident"], "password": pw or PW, "code": code})
    return op, s, js(b)


def resend_code(u, pw=None):
    since = mark()
    s, b = call(client(), "POST", "/users/verify/resend", {"identification": u["ident"], "password": pw or PW})
    m = wait_mail(u["email"], since, VERIFY) if s == 200 else None
    return s, js(b), m, code_of(m)


def pending(tag, **kw):
    """가입 -> 번호 메일 읽기(인증 전 계정). u["code"] = 메일의 번호"""
    u = signup(tag, **kw)
    assert u["status"] == 200 and u["body"]["signupPending"], u
    m = wait_mail(u["email"], u["since"], VERIFY)
    u["mail"], u["code"] = m, code_of(m)
    assert u["code"], (u, m)
    return u


def verified_user(tag, **kw):
    """가입 -> 번호 -> verify(바로 로그인). u["op"] = 그때 받은 로그인 쿠키"""
    u = pending(tag, **kw)
    op, s, j = verify(u, u["code"])
    assert s == 200 and j.get("emailVerified") is True, (s, j)
    u["op"] = op
    return u


def me(op):
    s, b = call(op, "GET", "/users/session")
    return s, js(b)


def avail(email):
    s, b = call(client(), "GET", "/users/available?email=" + urllib.parse.quote(email, safe=""))
    return s, js(b)


def ask_reset(email):
    since = mark()
    s, b = call(client(), "POST", "/users/password/reset-request", {"email": email})
    m = wait_mail(email, since, RESET) if s == 200 else None
    return s, js(b), m, code_of(m)


def do_reset(email, code, pw=NEWPW):
    s, b = call(client(), "POST", "/users/password/reset", {"email": email, "code": code, "password": pw})
    return s, b, js(b)


def ask_change(op, email):
    since = mark()
    s, b = call(op, "PUT", "/users/email", {"email": email})
    m = wait_mail(email, since, VERIFY) if s == 200 else None
    return s, js(b), m, code_of(m)


def tab_verify(op, code):
    s, b = call(op, "POST", "/users/email/verify", {"code": code})
    return s, js(b)


def burst(jobs):
    """jobs(함수 목록)를 배리어로 한꺼번에 시작해 [(결과, 걸린 초)]를 순서대로 돌려준다"""
    res = [None] * len(jobs)
    bar = threading.Barrier(len(jobs))

    def run(i):
        bar.wait()
        t0 = time.time()
        res[i] = (jobs[i](), time.time() - t0)

    ths = [threading.Thread(target=run, args=(i,)) for i in range(len(jobs))]
    for t in ths:
        t.start()
    for t in ths:
        t.join()
    return res


def vjob(u, code):
    return lambda: call(client(), "POST", "/users/verify", {"identification": u["ident"], "password": PW, "code": code}, timeout=15)


RF = {}  # 재설정 실패 사유 -> 응답 본문 원문(끝에서 전부 같은지 본다)

# ---- 0. 격리 확인 ----
assert LOG and os.path.exists(LOG), "SUPERVISOR_LOG(supervisor 로그 경로)가 필요합니다"
with open(LOG, encoding="utf-8", errors="replace") as f:
    ok("메일 발송 꺼짐 모드(키 없음) — 이 확인은 로그 모드에서만 돈다", "[mail] 발송 켜짐=false" in f.read())

# ---- 1. 첫 계정(관리자) = 인증 면제 ----
exempt = None  # 주소는 있고 인증은 안 한, 가입 대기도 아닌 계정(첫 관리자와 같은 상태)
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
    ok("첫 계정 = 번호 메일 안 감", not mails_to(u["email"], u["since"]), mails_to(u["email"], u["since"]))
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

# ---- 3. 새 가입 -> 번호 메일 -> 428 -> 재발송 -> verify(바로 로그인) ----
cl = pending("clean")
settle(0.5)
ok("깨끗한 흐름: 가입 메일 = 그 주소로 1통", len(mails_to(cl["email"], cl["since"])) == 1, mails_to(cl["email"], cl["since"]))
op, s, j = verify(cl, cl["code"])
ok("깨끗한 흐름: verify 200 · user 응답(인증됨·대기 해제·주소 그대로)", s == 200 and j.get("emailVerified") is True and j.get("signupPending") is False and j.get("email") == cl["email"], (s, j))
s, j = me(op)
ok("깨끗한 흐름: verify가 준 로그인 쿠키로 바로 /users/session 200", s == 200 and j.get("email") == cl["email"], (s, j))
ok("깨끗한 흐름: email_attempts 0행 · 번호 행 없음", n_attempts(cl["ident"]) == 0 and tok_attempts(cl["ident"]) is None)

p = pending("pend")
m1, c1 = p["mail"], p["code"]
ok("가입(일반) = 200 · signupPending true · emailVerified false", p["status"] == 200 and p["body"]["signupPending"] is True and p["body"]["emailVerified"] is False and "admin" not in p["body"]["perms"], (p["status"], p["body"]))
settle(0.5)
ok("가입 메일 = 그 주소로 1통", len(mails_to(p["email"], p["since"])) == 1, mails_to(p["email"], p["since"]))
check_code_mail("가입 메일", m1, VERIFY, "가입 화면", p["ident"])
op, s, j = sign_in(p["ident"], PW)
ok("인증 전 로그인 = 428 + {message,type,email}(번호 안내)", s == 428 and j.get("email") == p["email"] and j.get("type") and "인증번호" in j.get("message", ""), (s, j))
op, s, j = sign_in(p["ident"], "wrong-" + PW)
ok("인증 전 · 틀린 비밀번호 = 400 (428로 존재 여부를 알리지 않음)", s == 400 and j.get("message") == NOUSER, (s, j))

before = mark()
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"], "password": "wrong-" + PW})
ok("재발송: 틀린 비밀번호 400", s == 400, (s, b))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": f"nobody-{RUN}", "password": PW})
ok("재발송: 없는 아이디 400(같은 안내)", s == 400 and js(b).get("message") == NOUSER, (s, b))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"]})
ok("재발송: 비밀번호 없음 400", s == 400, (s, b))
settle(0.6)
ok("재발송 거절 = 메일 안 감", not mails_to(p["email"], before), mails_to(p["email"], before))

s, j, m2, c2 = resend_code(p)
while s == 200 and c2 == c1:  # 100만분의 1로 같은 번호면 다시
    s, j, m2, c2 = resend_code(p)
ok("재발송 200 · 응답 {}", s == 200 and j == {}, (s, j))
check_code_mail("재발송 메일", m2, VERIFY, "로그인 화면", p["ident"])
ok("재발송 = 새 번호 · 횟수 0부터", c2 is not None and c2 != c1 and tok_attempts(p["ident"]) == 0, (c1, c2, tok_attempts(p["ident"])))

for name, code in [("빈 번호", ""), ("5자리", "12345"), ("7자리", "1234567"), ("문자", "abcdef"), ("전각 숫자", "１２３４５６"), ("가운데 공백", "12 456"), ("부호", "+12345")]:
    op, s, j = verify(p, code)
    ok(f"verify: 번호 모양 아님({name}) 400 '{BAD_SHAPE}'", s == 400 and j.get("message") == BAD_SHAPE and "left" not in j and "lock" not in j, (s, j))
s, b = call(client(), "POST", "/users/verify", {"identification": p["ident"], "password": PW})
ok("verify: 번호 없음 400", s == 400 and js(b).get("message") == BAD_SHAPE, (s, b))
s, b = call(client(), "POST", "/users/verify", {"identification": p["ident"], "password": PW, "code": 123456})
ok("verify: 번호를 숫자 타입으로 보내면 400", s == 400, (s, b))
s, b = call(client(), "POST", "/users/verify", {"token": "x" * 43})
ok("verify: 옛 {token} 요청 400", s == 400, (s, b))
ok("번호 모양이 틀린 요청은 횟수를 안 씀(attempts 0 · 시도 행 0)", tok_attempts(p["ident"]) == 0 and n_attempts(p["ident"]) == 0, (tok_attempts(p["ident"]), n_attempts(p["ident"])))

op, s, j = verify(p, c2, pw="wrong-" + PW)
ok("verify: 틀린 비밀번호 400 존재하지 않는 계정(번호는 맞아도)", s == 400 and j.get("message") == NOUSER, (s, j))
op, s, j = verify({"ident": f"nobody-{RUN}"}, c2)
ok("verify: 없는 아이디 400 존재하지 않는 계정", s == 400 and j.get("message") == NOUSER, (s, j))
ok("아이디·비밀번호가 틀린 verify는 횟수를 안 씀", tok_attempts(p["ident"]) == 0 and n_attempts(p["ident"]) == 0, (tok_attempts(p["ident"]), n_attempts(p["ident"])))

op, s, j = verify(p, c1)
ok("verify: 첫 메일 번호는 새 번호가 나온 뒤 무효 400 · 틀림(4번 남음)", s == 400 and j.get("left") == 4 and j.get("message") == "인증번호가 맞지 않습니다 · 4번 남음" and "lock" not in j, (s, j))
op, s, j = verify(p, f" {c2} ")
ok("verify: 최신 번호(앞뒤 공백 있어도) 200 · 로그인 쿠키", s == 200 and j.get("emailVerified") is True and j.get("signupPending") is False and j.get("email") == p["email"] and me(op)[0] == 200, (s, j))
ok("verify 성공: 맞은 시도 행은 지워지고 틀린 1개만 남음 · 번호 행 없음", n_attempts(p["ident"]) == 1 and tok_attempts(p["ident"]) is None, (n_attempts(p["ident"]), tok_attempts(p["ident"])))
op, s, j = verify(p, c2)
ok("verify: 쓴 번호 다시 = 400 이미 인증", s == 400 and "이미 인증" in j.get("message", ""), (s, j))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": p["ident"], "password": PW})
ok("재발송: 이미 인증된 계정 400", s == 400 and "이미 인증" in js(b).get("message", ""), (s, b))
p_op, s, j = sign_in(p["ident"], PW)
ok("인증 뒤 로그인 200", s == 200, (s, j))
s, j = me(p_op)
ok("인증 뒤 계정 = emailVerified true · signupPending false · 주소 그대로", s == 200 and j["emailVerified"] is True and j["signupPending"] is False and j["email"] == p["email"], (s, j))

# 앞자리 0 번호 = 문자열 그대로(새 번호를 받아 0으로 시작할 때까지)
z0 = pending("zero")
tries = 0
while not z0["code"].startswith("0") and tries < 150:
    s, j, mz, cz = resend_code(z0)
    z0["code"] = cz or z0["code"]
    tries += 1
if z0["code"].startswith("0"):
    op, s, j = verify(z0, z0["code"])
    ok(f"앞자리 0 번호({z0['code']}, 재발송 {tries}번째)도 문자열로 verify 200", s == 200 and j.get("emailVerified") is True, (s, j))
else:
    skip("앞자리 0 번호", "재발송 150번에도 0으로 시작하는 번호가 안 나옴")

# ---- 4. 기한 ----
x = pending("expired")
psql(f"UPDATE users SET signup_expires_at = NOW() - interval '1 minute' WHERE identification = '{x['ident']}'")
op, s, j = sign_in(x["ident"], PW)
ok("기한 지난 가입 로그인 = 400 존재하지 않는 계정", s == 400 and j.get("message") == NOUSER, (s, j))
s, b = call(client(), "POST", "/users/verify/resend", {"identification": x["ident"], "password": PW})
ok("기한 지난 가입 재발송 = 400", s == 400 and js(b).get("message") == NOUSER, (s, b))
op, s, j = verify(x, x["code"])
ok("기한 지난 가입 verify(번호는 맞음) = 400 존재하지 않는 계정", s == 400 and j.get("message") == NOUSER, (s, j))

y = pending("tokexp")
ok("번호 기한 = 약 30분", 29 * 60 <= tok_ttl(y["ident"]) <= 30 * 60 + 5, tok_ttl(y["ident"]))
psql(f"UPDATE email_tokens SET expires_at = NOW() - interval '1 minute' WHERE user_id = {uid_sql(y['ident'])}")
op, s, j = verify(y, y["code"])
ok("verify: 기한 지난 번호(맞는 번호) 400 lock code", s == 400 and j.get("lock") == "code" and j.get("message") == CODE_GONE and "left" not in j, (s, j))
op, s, j = sign_in(y["ident"], PW)
ok("번호 기한이 지나도 가입 기한 안이면 계속 428", s == 428, (s, j))
s, j, my2, cy2 = resend_code(y)
op, s2, j2 = verify(y, cy2) if cy2 else (None, 0, {})
ok("번호 기한이 지나도 새 번호를 받으면 인증됨", s == 200 and s2 == 200, (s, s2, j2))

t10 = pending("tail")
psql(f"UPDATE users SET signup_expires_at = NOW() + interval '10 minutes' WHERE identification = '{t10['ident']}'")
s, j, mt, ct = resend_code(t10)
ok("가입 기한이 10분 남은 계정의 번호 expires_at <= signup_expires_at", s == 200 and psql(f"SELECT t.expires_at <= u.signup_expires_at FROM email_tokens t JOIN users u ON u.id = t.user_id WHERE u.identification = '{t10['ident']}'") == "t", (s, j))
ok("그 번호 기한 = 약 10분(30분이 아님)", 9 * 60 <= tok_ttl(t10["ident"]) <= 10 * 60 + 5, tok_ttl(t10["ident"]))
op, s, j = verify(t10, ct)
ok("가입 기한 10분 남은 번호로 verify 200", s == 200, (s, j))

# ---- 5. 번호 5번 틀림 ----
k5 = pending("five")
real = k5["code"]
got = [verify(k5, wrong_code(real, i))[1:] for i in range(1, 5)]
ok("틀림 1~4번째 = 400 left 4,3,2,1 · lock 없음", [(s, j.get("left"), "lock" in j) for s, j in got] == [(400, 4, False), (400, 3, False), (400, 2, False), (400, 1, False)], got)
ok("틀림 문구 '인증번호가 맞지 않습니다 · n번 남음'", [j.get("message") for s, j in got] == [f"인증번호가 맞지 않습니다 · {n}번 남음" for n in (4, 3, 2, 1)], [j.get("message") for s, j in got])
op, s, j = verify(k5, wrong_code(real, 5))
ok("5번째 틀림이 바로 lock code(left 없음)", s == 400 and j.get("lock") == "code" and j.get("message") == CODE_GONE and "left" not in j, (s, j))
op, s, j = verify(k5, real)
ok("5번 다 쓴 뒤에는 맞는 번호도 lock code", s == 400 and j.get("lock") == "code" and j.get("message") == CODE_GONE, (s, j))
ok("틀린 시도 행 5개 · 번호 attempts 5(맞는 번호 시도는 안 셈)", n_attempts(k5["ident"]) == 5 and tok_attempts(k5["ident"]) == 5, (n_attempts(k5["ident"]), tok_attempts(k5["ident"])))
op, s, j = sign_in(k5["ident"], PW)
ok("5번 다 쓴 뒤에도 가입 대기는 그대로 428", s == 428, (s, j))
s, j, mk, ck = resend_code(k5)
ok("새 번호 받으면 횟수 0부터", s == 200 and ck is not None and tok_attempts(k5["ident"]) == 0, (s, tok_attempts(k5["ident"])))
op, s, j = verify(k5, wrong_code(ck, 7))
ok("새 번호의 첫 틀림 = left 4", s == 400 and j.get("left") == 4, (s, j))
op, s, j = verify(k5, ck)
ok("새 번호로 verify 200 · 시도 행 = 틀린 6개만(맞은 행은 지움)", s == 200 and n_attempts(k5["ident"]) == 6, (s, j, n_attempts(k5["ident"])))

# ---- 6. 비밀번호 재설정 ----
r = verified_user("reset")
jar_a, s1, _ = sign_in(r["ident"], PW)
jar_b, s2, _ = sign_in(r["ident"], PW)
ok("재설정 준비: 같은 계정 세 기기(인증 직후 쿠키 포함) 로그인", s1 == 200 and s2 == 200 and me(jar_a)[0] == 200 and me(jar_b)[0] == 200 and me(r["op"])[0] == 200)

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
r1m = wait_mail(r["email"], before, RESET)
settle(0.6)
ok("재설정 요청: 없는 주소에는 메일 안 감", not mails_to(unknown, before), mails_to(unknown, before))
ok("재설정 요청: 인증된 주소에 메일 1통", r1m is not None and len(mails_to(r["email"], before)) == 1, mails_to(r["email"], before))
r1 = code_of(r1m)
check_code_mail("재설정 메일", r1m, RESET, nick=r["ident"])

s, j, r2m, r2 = ask_reset(r["email"])
while s == 200 and r2 == r1:
    s, j, r2m, r2 = ask_reset(r["email"])
ok("재설정 두 번째 요청 = 새 번호", s == 200 and r2 and r2 != r1, (s, r1, r2))
s, raw, j = do_reset(r["email"], r1)
RF["첫 번호(새 번호가 나온 뒤)"] = raw
ok("재설정: 첫 메일 번호는 무효 400 · 실패 문구 · left·lock 없음", s == 400 and j == {"message": RESET_FAIL, "type": "CLIENT"}, (s, raw))
a0 = (tok_attempts(r["ident"], "reset"), n_attempts(r["ident"]))
ok("재설정 틀림 1번 = attempts 1 · 시도 행 1", a0 == (1, 1), a0)
s, raw, j = do_reset(r["email"], "12345")
ok("재설정: 번호 5자리 400 '인증번호 6자리를 입력하세요'", s == 400 and j.get("message") == BAD_SHAPE, (s, raw))
s, raw, j = do_reset(r["email"], "abcdef")
ok("재설정: 번호 문자 400 '인증번호 6자리를 입력하세요'", s == 400 and j.get("message") == BAD_SHAPE, (s, raw))
s, raw, j = do_reset(r["email"], r2, pw="")
ok("재설정: 새 비밀번호 빈 값 400", s == 400, (s, raw))
s, raw, j = do_reset(r["email"], r2, pw="a" * 73)
ok("재설정: 새 비밀번호 72바이트 초과 400", s == 400, (s, raw))
ok("모양 오류·새 비밀번호 오류는 횟수를 안 씀(attempts 1 · 시도 행 1 그대로)", (tok_attempts(r["ident"], "reset"), n_attempts(r["ident"])) == a0, (tok_attempts(r["ident"], "reset"), n_attempts(r["ident"])))
s, b = call(client(), "POST", "/users/verify", {"identification": r["ident"], "password": PW, "code": r2})
ok("verify 자리에 재설정 번호 = 400(이미 인증된 계정이라 거절)", s == 400, (s, b))

s, raw, j = do_reset(r["email"], f" {r2} ")
ok("재설정: 최신 번호(앞뒤 공백 있어도) + 새 비밀번호 200 · {}", s == 200 and j == {}, (s, raw))
ok("재설정 뒤 첫 기기 세션 = 401", me(jar_a)[0] == 401, me(jar_a))
ok("재설정 뒤 둘째 기기 세션 = 401(모든 기기 로그아웃)", me(jar_b)[0] == 401 and me(r["op"])[0] == 401, (me(jar_b), me(r["op"])))
ok("재설정 뒤 세션 행 0개", psql(f"SELECT count(*) FROM user_sessions WHERE user_id = {uid_sql(r['ident'])}") == "0")
op, s, j = sign_in(r["ident"], PW)
ok("재설정 뒤 옛 비밀번호 거절 400", s == 400, (s, j))
op, s, j = sign_in(r["ident"], NEWPW)
ok("재설정 뒤 새 비밀번호 로그인 200", s == 200, (s, j))
s, raw, j = do_reset(r["email"], r2, pw="again-" + PW)
RF["쓴 번호 다시"] = raw
ok("재설정: 쓴 번호 다시 = 400(1회용) · 실패 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
op, s, j = sign_in(r["ident"], NEWPW)
ok("재설정: 거절된 재사용은 비밀번호를 안 바꿈", s == 200, (s, j))

# 5번 틀리면 잠김(실패 본문은 계속 같음)
rw = verified_user("rlock")
s, j, m, cw = ask_reset(rw["email"])
res5 = [do_reset(rw["email"], wrong_code(cw, i)) for i in range(5)]
ok("재설정 틀림 5번: 전부 400 · 본문 같음 · left·lock 없음", all(s == 400 and j == {"message": RESET_FAIL, "type": "CLIENT"} for s, raw, j in res5) and len({raw for s, raw, j in res5}) == 1, [(s, raw) for s, raw, j in res5])
RF["틀림(1~5번째)"] = res5[0][1]
s, raw, j = do_reset(rw["email"], cw)
RF["5번 잠김 뒤 맞는 번호"] = raw
ok("재설정 5번 잠김 뒤 맞는 번호 = 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
ok("재설정 잠김: 틀린 시도 행 5개 · attempts 5", n_attempts(rw["ident"]) == 5 and tok_attempts(rw["ident"], "reset") == 5, (n_attempts(rw["ident"]), tok_attempts(rw["ident"], "reset")))
op, s, j = sign_in(rw["ident"], PW)
ok("재설정 잠김 동안 비밀번호는 그대로", s == 200, (s, j))

# 번호 기한(30분) 지남
re_ = verified_user("rexp")
s, j, m, ce_ = ask_reset(re_["email"])
ok("재설정 번호 기한 = 약 30분", 29 * 60 <= tok_ttl(re_["ident"], "reset") <= 30 * 60 + 5, tok_ttl(re_["ident"], "reset"))
psql(f"UPDATE email_tokens SET expires_at = NOW() - interval '1 minute' WHERE kind = 'reset' AND user_id = {uid_sql(re_['ident'])}")
s, raw, j = do_reset(re_["email"], ce_)
RF["기한(30분) 지남"] = raw
ok("재설정: 기한 지난 번호 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))

# 요청한 뒤 주소가 바뀌면 그 번호는 무효
z = verified_user("moved")
s, j, m, cz_ = ask_reset(z["email"])
moved = f"moved-{RUN}@check.test"
psql(f"UPDATE users SET email = '{moved}' WHERE identification = '{z['ident']}'")
s, raw, j = do_reset(moved, cz_, pw="moved-" + PW)
RF["요청 뒤 주소 바뀜(새 주소로)"] = raw
ok("재설정: 요청 뒤 주소가 바뀌었으면(새 주소로) 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
s, raw, j = do_reset(z["email"], cz_, pw="moved-" + PW)
RF["요청 뒤 주소 바뀜(옛 주소로)"] = raw
ok("재설정: 요청 뒤 주소가 바뀌었으면(옛 주소로) 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
op, s, jj = sign_in(z["ident"], PW)
ok("주소가 바뀐 재설정 거절은 비밀번호를 안 바꿈", s == 200, (s, jj))

# 정지 · 없는 주소 · 번호 없음 · 인증 전 주소
sus = verified_user("susp")
s, j, m, cs = ask_reset(sus["email"])
psql(f"UPDATE users SET suspended_at = NOW() WHERE identification = '{sus['ident']}'")
op, s, j = sign_in(sus["ident"], PW)
ok("정지 계정 로그인 = 403(정지 안내)", s == 403, (s, j))
s, raw, j = do_reset(sus["email"], cs)
RF["정지 계정(맞는 번호)"] = raw
ok("재설정: 정지 계정 맞는 번호도 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
before = mark()
s1, b1 = call(client(), "POST", "/users/password/reset-request", {"email": sus["email"]})
s2, b2_ = call(client(), "POST", "/users/identification/find", {"email": sus["email"]})
ok("정지 계정: 재설정·찾기 요청 = 200 · 같은 문구", s1 == 200 and s2 == 200 and js(b1).get("message") == msg_unknown and js(b2_).get("message") == msg_unknown, (s1, b1, s2, b2_))
settle()
ok("정지 계정 = 재설정·찾기 메일 안 감", not mails_to(sus["email"], before), mails_to(sus["email"], before))

s, raw, j = do_reset(unknown, "123456")
RF["없는 주소"] = raw
ok("재설정: 없는 주소 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
nr = verified_user("rnone")
s, raw, j = do_reset(nr["email"], "123456")
RF["번호 없음(요청 안 함)"] = raw
ok("재설정: 번호를 요청한 적 없음 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
before = mark()
s, b = call(client(), "POST", "/users/password/reset-request", {"email": exempt["email"]})
ok("재설정 요청: 인증 전 주소(첫 관리자) 200 · 같은 문구", s == 200 and js(b).get("message") == msg_unknown, (s, b))
s, b = call(client(), "POST", "/users/identification/find", {"email": exempt["email"]})
ok("아이디 찾기: 인증 전 주소 200", s == 200, (s, b))
settle()
ok("인증 전 주소 = 재설정·찾기 메일 안 감", not mails_to(exempt["email"], before), mails_to(exempt["email"], before))
s, raw, j = do_reset(exempt["email"], "123456")
RF["인증 전 주소"] = raw
ok("재설정: 인증 전 주소 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))

# ---- 7. 아이디 찾기 ----
f = verified_user("findme")
before = mark()
s, b = call(client(), "POST", "/users/identification/find", {"email": f["email"].upper()})
fm = wait_mail(f["email"], before, FINDID)
ok("아이디 찾기: 200 · 같은 문구", s == 200 and js(b).get("message") == msg_unknown, (s, b))
ok("아이디 찾기 메일 제목 = [Nexus] 아이디 안내", fm is not None and fm["subject"] == "[Nexus] " + FINDID, fm and fm["subject"])
ok("아이디 찾기 메일: 로그인 아이디가 한 줄에 단독", fm is not None and f["ident"] in fm["body"].split("\n"), fm and fm["body"])
ok("아이디 찾기 메일: 문단이 빈 줄로 나뉨(3문단) · 링크·token 없음", fm is not None and len(paras(fm)) == 3 and "http" not in fm["body"].lower() and "token" not in fm["body"].lower(), fm and fm["body"])
before = mark()
s, b = call(client(), "POST", "/users/identification/find", {"email": unknown})
settle(0.6)
ok("아이디 찾기: 없는 주소 200 · 같은 문구 · 메일 안 감", s == 200 and js(b).get("message") == msg_unknown and not mails_to(unknown, before), (s, b))
s, b = call(client(), "POST", "/users/identification/find", {})
ok("아이디 찾기: 주소 없음 400", s == 400, (s, b))

# ---- 8. 계정 탭(PUT /users/email · POST /users/email/verify · DELETE /users/email/pending) ----
s, b = call(client(), "PUT", "/users/email", {"email": f"anon-{RUN}@check.test"})
ok("이메일 변경: 로그인 없이 401", s == 401, (s, b))
s, b = call(client(), "POST", "/users/email/verify", {"code": "123456"})
ok("계정 탭 번호 확인: 로그인 없이 401", s == 401, (s, b))
s, b = call(client(), "DELETE", "/users/email/pending")
ok("계정 탭 취소: 로그인 없이 401", s == 401, (s, b))
s, j = me(exempt_op)
ok("첫 관리자 = 주소 있음 · 미인증 표시", s == 200 and j["email"] == exempt["email"] and j["emailVerified"] is False, (s, j))
s, j, em, ce = ask_change(exempt_op, exempt["email"])
ok("미인증 주소를 같은 주소로 다시 등록 = 200 · {} · 번호 메일", s == 200 and j == {} and em is not None and ce is not None, (s, j, em))
check_code_mail("계정 탭 메일", em, VERIFY, "설정의 계정 화면", exempt["ident"])
s, j = tab_verify(exempt_op, "12345")
ok("계정 탭: 번호 5자리 400 '인증번호 6자리를 입력하세요'", s == 400 and j.get("message") == BAD_SHAPE, (s, j))
s, j = tab_verify(exempt_op, wrong_code(ce))
ok("계정 탭: 틀린 번호 400 left 4", s == 400 and j.get("left") == 4, (s, j))
s, j = tab_verify(exempt_op, ce)
ok("계정 탭: 맞는 번호 200 · user 응답(인증됨 · 주소 그대로)", s == 200 and j.get("emailVerified") is True and j.get("email") == exempt["email"], (s, j))
s, b = call(exempt_op, "PUT", "/users/email", {"email": exempt["email"].upper()})
ok("이메일 변경: 이미 인증된 같은 주소 400", s == 400 and "이미 인증" in js(b).get("message", ""), (s, b))
s, b = call(exempt_op, "PUT", "/users/email", {"email": r["email"]})
ok("이메일 변경: 다른 회원이 쓰는 주소 400", s == 400 and js(b).get("message") == "이미 쓰는 이메일입니다", (s, b))
s, b = call(exempt_op, "PUT", "/users/email", {"email": "nope"})
ok("이메일 변경: 형식 오류 400", s == 400, (s, b))
s, j = tab_verify(exempt_op, "123456")
ok("계정 탭: 보낸 번호가 없을 때 번호 확인 = 400 lock code", s == 400 and j.get("lock") == "code" and j.get("message") == CODE_GONE, (s, j))

new_email = f"changed-{RUN}@check.test"
before = mark()
s, j, cm, cc = ask_change(exempt_op, new_email)
ok("이메일 변경: 새 주소로 번호 메일 200 · {}", s == 200 and j == {} and cm is not None and cc is not None, (s, j, cm))
ok("이메일 변경: 옛 주소로는 메일 안 감", not mails_to(exempt["email"], before), mails_to(exempt["email"], before))
s, j = me(exempt_op)
ok("이메일 변경: 번호 확인 전까지 계정은 옛 주소 · 인증됨 그대로", s == 200 and j["email"] == exempt["email"] and j["emailVerified"] is True, (s, j))
s, jv = avail(new_email)
ok("이메일 변경 대기 중인 새 주소는 아직 남이 쓸 수 있음(번호 행에만 있음)", s == 200 and jv["available"] is True, (s, jv))
s, j = tab_verify(exempt_op, wrong_code(cc))
ok("계정 탭: 틀린 번호로는 주소가 안 바뀜(left 4)", s == 400 and j.get("left") == 4 and me(exempt_op)[1]["email"] == exempt["email"], (s, j))
s, j = tab_verify(exempt_op, cc)
ok("계정 탭: 맞는 번호 200 · 새 주소 · 인증됨", s == 200 and j.get("email") == new_email and j.get("emailVerified") is True, (s, j))
s, j = me(exempt_op)
ok("번호 확인 뒤 계정 = 새 주소 · 인증됨", s == 200 and j["email"] == new_email and j["emailVerified"] is True, (s, j))
s, jv = avail(exempt["email"])
ok("옛 주소는 다시 쓸 수 있음", s == 200 and jv["available"] is True, (s, jv))
s, jv = avail(new_email)
ok("새 주소는 이제 못 씀", s == 200 and jv["available"] is False, (s, jv))
before = mark()
call(client(), "POST", "/users/identification/find", {"email": new_email})
ok("바꾼 새 주소로 찾기 메일", wait_mail(new_email, before, FINDID) is not None)

# 취소(DELETE pending): 보낸 번호도 못 쓰고, 재설정 번호는 그대로
ck = verified_user("cancel")
s, j, m, rc_ = ask_reset(ck["email"])
cancel_to = f"cancel-{RUN}@check.test"
s, j, m, vc = ask_change(ck["op"], cancel_to)
s, b = call(ck["op"], "DELETE", "/users/email/pending")
ok("취소: 200 · {}", s == 200 and js(b) == {}, (s, b))
s, j = tab_verify(ck["op"], vc)
ok("취소 뒤 그 번호 = 400 lock code(번호 없음)", s == 400 and j.get("lock") == "code" and j.get("message") == CODE_GONE, (s, j))
ok("취소 뒤 계정 주소는 그대로", me(ck["op"])[1]["email"] == ck["email"])
s, raw, j = do_reset(ck["email"], rc_)
ok("취소는 인증번호만 지움 — 재설정 번호는 그대로 쓸 수 있음", s == 200, (s, raw))

# 변경 대기 중에 남이 그 주소로 가입하면, 번호 확인에서 거절(시도 행은 400으로 되돌려져도 남음)
rcu = verified_user("race")
race = f"race-{RUN}@check.test"
s, j, m, tr = ask_change(rcu["op"], race)
w = signup("racer", email=race)
ok("변경 대기 중인 주소로 남이 가입 = 200(번호 단계에선 안 막음)", w["status"] == 200, (w["status"], w["body"]))
s, j = tab_verify(rcu["op"], tr)
ok("그 뒤 변경 번호 확인 = 400 이미 쓰는 이메일입니다", s == 400 and j.get("message") == "이미 쓰는 이메일입니다", (s, j))
ok("거절됐으니 계정 주소는 그대로", me(rcu["op"])[1]["email"] == rcu["email"])
ok("400으로 되돌려져도 맞은 시도 행은 남음(시도 행 1)", n_attempts(rcu["ident"]) == 1, n_attempts(rcu["ident"]))

# ---- 9. 다른 종류 · 다른 회원의 번호 ----
ku = verified_user("kind")
s, j, m, rcode = ask_reset(ku["email"])
s, j, m, vcode = ask_change(ku["op"], f"kind-{RUN}@check.test")
s, raw, j = do_reset(ku["email"], vcode)
RF["다른 종류(인증 번호)"] = raw
ok("재설정에 계정 탭 인증 번호 = 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
s, j = tab_verify(ku["op"], rcode)
ok("계정 탭에 재설정 번호 = 400 틀림(left 4)", s == 400 and j.get("left") == 4 and "lock" not in j, (s, j))
s, raw, j = do_reset(ku["email"], rcode)
ok("종류가 달라 틀린 시도는 그 번호를 안 없앰 — 재설정 번호 그대로 200", s == 200, (s, raw))
op2, s, jj = sign_in(ku["ident"], NEWPW)
s, j = tab_verify(op2, vcode)
ok("계정 탭 인증 번호도 그대로 쓸 수 있음(200 · 새 주소)", s == 200 and j.get("email") == f"kind-{RUN}@check.test", (s, j))

pa, pb = pending("mema"), pending("memb")
op, s, j = verify(pa, pb["code"]) if pb["code"] != pa["code"] else (None, 400, {"left": 4})
ok("다른 회원의 번호로는 verify 안 됨(400 left 4)", s == 400 and j.get("left") == 4, (s, j))
op, s, j = verify(pa, pa["code"])
ok("자기 번호는 그대로 200(남의 번호 시도가 번호를 안 없앰)", s == 200, (s, j))
ra_, rb_ = verified_user("memc"), verified_user("memd")
s, j, m, ca_ = ask_reset(ra_["email"])
s, j, m, cb_ = ask_reset(rb_["email"])
s, raw, j = do_reset(ra_["email"], cb_) if cb_ != ca_ else (400, b'{"message":"%s","type":"CLIENT"}\n' % RESET_FAIL.encode(), {"message": RESET_FAIL})
RF["다른 회원의 번호"] = raw
ok("재설정에 다른 회원의 번호 = 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
s, raw, j = do_reset(ra_["email"], ca_)
ok("재설정: 자기 번호는 그대로 200", s == 200, (s, raw))

# ---- 10. 하루 20번(인증 + 재설정 합침) ----
mu = verified_user("mix")
mix_res = []
for rnd in range(4):  # 라운드마다 번호를 새로 받음(번호당 5번까지) — 재설정 2번 + 계정 탭 3번 = 5번 x 4 = 20번
    s, j, m, rcm = ask_reset(mu["email"])
    s, j, m, vcm = ask_change(mu["op"], f"mix{rnd}-{RUN}@check.test")
    for i in range(2):
        s, raw, j = do_reset(mu["email"], wrong_code(rcm, i))
        mix_res.append(("reset", s, j))
    for i in range(3):
        s, j = tab_verify(mu["op"], wrong_code(vcm, i))
        mix_res.append(("tab", s, j))
tab_res = [(j.get("left"), j.get("lock")) for k, s, j in mix_res if k == "tab"]
ok("합쳐 세기: 재설정 시도가 섞여도 계정 탭 20번째 틀림에서 lock day", tab_res[-1] == (None, "day") and tab_res[:3] == [(4, None), (3, None), (2, None)], tab_res)
ok("합쳐 세기: 인증 12 + 재설정 8 = 시도 행 20개", n_attempts(mu["ident"]) == 20, n_attempts(mu["ident"]))
s, j = tab_verify(mu["op"], vcm)
ok("하루 20번 뒤 맞는 번호도 lock day · 문구", s == 400 and j.get("lock") == "day" and j.get("message") == DAY_OVER and "left" not in j, (s, j))
before = mark()
s, b = call(mu["op"], "PUT", "/users/email", {"email": f"mixday-{RUN}@check.test"})
ok("day 상태에서 PUT /users/email = 400 lock day", s == 400 and js(b).get("lock") == "day" and js(b).get("message") == DAY_OVER, (s, b))
settle(0.6)
ok("day 상태에서 PUT /users/email = 메일 안 감", not mails_to(f"mixday-{RUN}@check.test", before), mails_to(f"mixday-{RUN}@check.test", before))
s, j, m, rcd = ask_reset(mu["email"])
ok("day 상태에서도 재설정 요청은 그대로 200 · 같은 문구", s == 200 and j.get("message") == msg_unknown, (s, j))
s, raw, j = do_reset(mu["email"], rcd) if rcd else (0, b"", {})
RF["하루 20번 뒤 맞는 번호(합쳐서 20)"] = raw
ok("day 상태에서 재설정 맞는 번호도 400 같은 문구", s == 400 and j == {"message": RESET_FAIL, "type": "CLIENT"}, (s, raw))
ok("day 상태에서는 시도 행이 더 안 늘어남", n_attempts(mu["ident"]) == 20, n_attempts(mu["ident"]))
psql(f"UPDATE email_attempts SET created_at = NOW() - interval '25 hours' WHERE user_id = {uid_sql(mu['ident'])}")
before = mark()
s, j, m, vcn = ask_change(mu["op"], f"mixok-{RUN}@check.test")
ok("24시간 지난 시도 행은 안 셈 — 다시 PUT /users/email 200 · 메일", s == 200 and vcn is not None, (s, j))
s, j = tab_verify(mu["op"], vcn)
ok("24시간 지난 뒤 맞는 번호 200", s == 200 and j.get("email") == f"mixok-{RUN}@check.test", (s, j))

dp = pending("dayp")
fill_attempts(dp["ident"], 20)
before = mark()
s, b = call(client(), "POST", "/users/verify/resend", {"identification": dp["ident"], "password": PW})
ok("day 상태에서 재발송 = 400 lock day", s == 400 and js(b).get("lock") == "day" and js(b).get("message") == DAY_OVER, (s, b))
settle(0.6)
ok("day 상태에서 재발송 = 메일 안 감", not mails_to(dp["email"], before), mails_to(dp["email"], before))
op, s, j = verify(dp, dp["code"])
ok("day 상태에서 verify(맞는 번호) = 400 lock day", s == 400 and j.get("lock") == "day" and j.get("message") == DAY_OVER and "left" not in j, (s, j))
ok("day 상태에서는 번호 attempts·시도 행이 안 늘어남", tok_attempts(dp["ident"]) == 0 and n_attempts(dp["ident"]) == 20, (tok_attempts(dp["ident"]), n_attempts(dp["ident"])))
op, s, j = sign_in(dp["ident"], PW)
ok("day 상태에서도 로그인 428은 그대로", s == 428, (s, j))

dq = pending("dayq")
fill_attempts(dq["ident"], 19, "23 hours")
fill_attempts(dq["ident"], 10, "25 hours")
op, s, j = verify(dq, dq["code"])
ok("23시간 전 19행은 세고 25시간 전 10행은 안 셈 — 맞는 번호 200", s == 200, (s, j))

dw = pending("dayw")
fill_attempts(dw["ident"], 19)
op, s, j = verify(dw, wrong_code(dw["code"]))
ok("19행 + 틀림 = 20번째 틀림이 바로 lock day(left 없음)", s == 400 and j.get("lock") == "day" and j.get("message") == DAY_OVER and "left" not in j, (s, j))
ok("20번째 틀림의 시도 행이 남음(20행)", n_attempts(dw["ident"]) == 20, n_attempts(dw["ident"]))
op, s, j = verify(dw, dw["code"])
ok("그 뒤 맞는 번호도 lock day", s == 400 and j.get("lock") == "day", (s, j))

rd = verified_user("rday")
s, j, m, cd = ask_reset(rd["email"])
fill_attempts(rd["ident"], 19)
s, raw, j = do_reset(rd["email"], wrong_code(cd))
RF["day 20번째 틀림"] = raw
ok("재설정: 20번째 틀림 = 400 같은 문구 · lock·left 없음", s == 400 and j == {"message": RESET_FAIL, "type": "CLIENT"}, (s, raw))
s, raw, j = do_reset(rd["email"], cd)
RF["day 뒤 맞는 번호"] = raw
ok("재설정: day 뒤 맞는 번호 400 같은 문구", s == 400 and j.get("message") == RESET_FAIL, (s, raw))
ok("재설정 day: 시도 행 20개", n_attempts(rd["ident"]) == 20, n_attempts(rd["ident"]))
s, j, m, _c = ask_reset(rd["email"])
ok("재설정 day: 재설정 요청은 그대로 200", s == 200 and j.get("message") == msg_unknown, (s, j))

# ---- 11. 정지된 가입 대기 계정 ----
sp = pending("suspp")
psql(f"UPDATE users SET suspended_at = NOW() WHERE identification = '{sp['ident']}'")
op, s, j = verify(sp, sp["code"])
ok("정지된 가입 대기 계정 verify(맞는 번호) = 403", s == 403, (s, j))
ok("정지된 가입 대기 계정은 로그인 쿠키 안 받음", me(op)[0] == 401)

# ---- 12. 동시 시도 ----
t_all = time.time()
k1 = pending("cc1")
res = burst([vjob(k1, wrong_code(k1["code"], i)) for i in range(30)])
bodies = [js(r[0][1]) or {} for r in res]
sts = [r[0][0] for r in res]
lefts = sorted(b["left"] for b in bodies if "left" in b)
locks = [b.get("lock") for b in bodies if "lock" in b]
slow = max(r[1] for r in res)
ok(f"동시 30(한 회원, 틀린 번호): 전부 응답 400(멈춤·시간 초과 없음, 가장 느린 {slow:.1f}초)", all(s == 400 for s in sts), sorted(set(sts)))
ok("동시 30: 센 시도 5 이하 — left 1,2,3,4 + 나머지 26개 lock code", lefts == [1, 2, 3, 4] and locks == ["code"] * 26, (lefts, len(locks)))
ok("동시 30: 번호 attempts 5 · email_attempts 5행", tok_attempts(k1["ident"]) == 5 and n_attempts(k1["ident"]) == 5, (tok_attempts(k1["ident"]), n_attempts(k1["ident"])))
op, s, j = verify(k1, k1["code"])
ok("동시 30 뒤 맞는 번호도 lock code", s == 400 and j.get("lock") == "code", (s, j))

k2 = pending("cc2")
fill_attempts(k2["ident"], 19)
res = burst([vjob(k2, wrong_code(k2["code"], i)) for i in range(30)])
sts = [r[0][0] for r in res]
bodies = [js(r[0][1]) or {} for r in res]
ok(f"동시 30(day, 19행에서 시작): 전부 400 lock day · 멈춤 없음(가장 느린 {max(r[1] for r in res):.1f}초)", all(s == 400 for s in sts) and all(b.get("lock") == "day" for b in bodies), (sorted(set(sts)), [b for b in bodies if b.get("lock") != "day"][:2]))
ok("동시 30(day): 시도 행이 20을 안 넘음(정확히 20행)", n_attempts(k2["ident"]) == 20, n_attempts(k2["ident"]))

k3 = pending("cc3")
res = burst([vjob(k3, k3["code"]) for _ in range(10)])
sts = sorted(r[0][0] for r in res)
ok("동시 10(맞는 번호 verify): 성공 정확히 1개 · 나머지 400", sts == [200] + [400] * 9, (sts, [r[0][1][:90] for r in res if r[0][0] not in (200, 400)][:1]))
op, s, j = sign_in(k3["ident"], PW)
ok("동시 10 뒤 계정 = 인증됨 · 로그인 200", s == 200, (s, j))

k4 = verified_user("cc4")
s, j, m, c4 = ask_reset(k4["email"])
res = burst([(lambda: call(client(), "POST", "/users/password/reset", {"email": k4["email"], "code": c4, "password": NEWPW}, timeout=15)) for _ in range(10)])
sts = sorted(r[0][0] for r in res)
ok("동시 10(맞는 번호 재설정): 성공 정확히 1개 · 나머지 400", sts == [200] + [400] * 9, (sts, [r[0][1][:90] for r in res if r[0][0] not in (200, 400)][:1]))
bodies = [js(r[0][1]) or {} for r in res if r[0][0] != 200]
ok("동시 10(재설정): 진 쪽 9개 본문이 모두 같은 실패 문구", len(bodies) == 9 and all(b == {"message": RESET_FAIL, "type": "CLIENT"} for b in bodies), bodies[:2])
op, s, j = sign_in(k4["ident"], NEWPW)
ok("동시 10 뒤 새 비밀번호 로그인 200", s == 200, (s, j))

k6 = verified_user("cc6")
s, j, m, c6 = ask_change(k6["op"], f"cc6-{RUN}@check.test")
res = burst([(lambda: call(k6["op"], "POST", "/users/email/verify", {"code": c6}, timeout=15)) for _ in range(10)])
sts = sorted(r[0][0] for r in res)
ok("동시 10(맞는 번호 계정 탭): 성공 정확히 1개 · 나머지 400", sts == [200] + [400] * 9, (sts, [r[0][1][:90] for r in res if r[0][0] not in (200, 400)][:1]))
s, j = me(k6["op"])
ok("동시 10 뒤 계정 탭 = 새 주소 · 인증됨", s == 200 and j.get("email") == f"cc6-{RUN}@check.test" and j.get("emailVerified") is True, (s, j))

k5c = verified_user("cc5")
s, j, m, c5 = ask_reset(k5c["email"])
res = burst([(lambda i=i: call(client(), "POST", "/users/password/reset", {"email": k5c["email"], "code": wrong_code(c5, i), "password": NEWPW}, timeout=15)) for i in range(30)])
sts = [r[0][0] for r in res]
ok("동시 30(재설정, 틀린 번호): 전부 400 · 멈춤 없음", all(s == 400 for s in sts), sorted(set(sts)))
ok("동시 30(재설정): 센 시도 5 · 시도 행 5", tok_attempts(k5c["ident"], "reset") == 5 and n_attempts(k5c["ident"]) == 5, (tok_attempts(k5c["ident"], "reset"), n_attempts(k5c["ident"])))

N = 20
members = [pending(f"cm{i}") for i in range(N)]
jobs = []
for u in members:
    jobs += [vjob(u, wrong_code(u["code"], i)) for i in range(4)]
res = burst(jobs)
bad = [r for r in res if r[0][0] != 400]
ok(f"회원 {N}명 x 4번 동시({len(jobs)}개): 전부 응답 400 · 멈춤 없음(가장 느린 {max(r[1] for r in res):.1f}초)", not bad, [(r[0][0], r[0][1][:80]) for r in bad[:3]])
ok(f"회원 {N}명 동시: 회원마다 센 시도 = 4 · 시도 행 4", all(tok_attempts(u["ident"]) == 4 and n_attempts(u["ident"]) == 4 for u in members), [(tok_attempts(u["ident"]), n_attempts(u["ident"])) for u in members if tok_attempts(u["ident"]) != 4])
owner = [u["ident"] for u in members for _ in range(4)]  # 응답 순서 = 회원마다 4개씩
per = {u["ident"]: sorted((js(r[0][1]) or {}).get("left", 0) for r, who in zip(res, owner) if who == u["ident"]) for u in members}
ok(f"회원 {N}명 동시: 회원마다 left 1,2,3,4", all(v == [1, 2, 3, 4] for v in per.values()), [v for v in per.values() if v != [1, 2, 3, 4]][:2])
res = burst([vjob(u, u["code"]) for u in members])
ok(f"회원 {N}명 맞는 번호 동시: 전부 200", all(r[0][0] == 200 for r in res), sorted(r[0][0] for r in res))
t0 = time.time()
s, jv = avail(f"alive-{RUN}@check.test")
ok("동시 시도가 다 끝난 뒤 서버가 바로 응답(DB 연결 고갈 없음)", s == 200 and time.time() - t0 < 3, (s, time.time() - t0))
print(f"(동시 시나리오 전체 {time.time() - t_all:.1f}초)")

# ---- 13. 재설정 실패 사유별 응답 본문 ----
want = (json.dumps({"message": RESET_FAIL, "type": "CLIENT"}, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
distinct = {raw for raw in RF.values()}
ok(f"재설정 실패 {len(RF)}가지 사유의 응답 본문이 완전히 같음(한 가지 문구)", len(distinct) == 1, {k: v for k, v in RF.items() if v != want})
ok("그 본문 = {message: 인증번호가 맞지 않거나 만료되었습니다, type} 뿐(left·lock 없음)", distinct == {want} or all(js(v) == {"message": RESET_FAIL, "type": "CLIENT"} for v in distinct), distinct)

print(f"\nPASS {passes} · FAIL {fails} · SKIP {skips}")
print("OK" if fails == 0 else f"{fails} FAIL")
sys.exit(1 if fails else 0)
