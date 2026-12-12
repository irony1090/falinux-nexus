#!/usr/bin/env python3
# supervisor 프로세스 카드(S2) 확인 — 약속 문서(obsidian-vault/REF-react-rework-s2.md)대로 도는지. 임시 DB·supervisor 5051·시험용 worker를 직접 띄워 항목별 PASS/FAIL을 낸다
# 실행: python3 scripts/check/supervisor/procs.py   (필요: docker postgres15, python websockets, go)
# 환경변수: ONLY=exec,close,size,runs,board,orphan,kill,race,purge(골라 실행) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1(작업 폴더 남김) RACE_ROUNDS=20(경합 반복 수)
# 기준 = 약속 문서. 값(크기·시간)은 서버 상수를 읽지 않고 이 파일에 직접 적었다. 문서에 없는 동작은 "(약속 밖)" 표시 + 끝의 NOTE로 따로 모은다
# 자동 삭제 묶음(purge)은 supervisor를 5052에 따로(다른 임시 DB·worker, 삭제 시간을 줄여) 띄워 돌린다 — 같은 서버면 다른 묶음의 끝난 카드가 중간에 사라진다
import http.cookiejar, itertools, json, os, random, re, shutil, signal, subprocess, sys, tempfile, threading, time, traceback, urllib.error, urllib.request
from pathlib import Path

from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

CORE = Path(__file__).resolve().parents[3] / "apps" / "core"
PW = "pw-1234-check"
UA = "procschk/1.0"
ONLY = [s for s in os.environ.get("ONLY", "").split(",") if s]
RACE_ROUNDS = int(os.environ.get("RACE_ROUNDS", "20"))
VIEW_WAIT = 0.4  # TAB:VIEW는 응답이 없어 구독이 걸릴 시간을 둔다

# ---- 약속 문서의 값 ----
GAP = 32  # 자리 간격(S1)
TERM = (720, 450)  # 터미널 카드 기본 크기
TERM_MIN = (320, 200)  # 터미널 카드 최소 크기
MAXSIZE = 4000
FOLDER = (480, 420)  # 폴더 카드 기본 크기(부모로 쓰는 카드)
ROOT = (420, 480)  # 모아 보기 카드
KILL_GRACE = 10  # 종료 유예(초, REF-process-kill.md)
ORPHAN_GRACE = os.environ.get("SUPERVISOR_ORPHAN_GRACE", "4s")  # 문서 기본 15초 — 시험은 줄여 쓴다(env)
PURGE_BARE, PURGE_CARD, PURGE_EVERY = 5, 15, 1  # 자동 삭제(문서 기본 24시간·7일·1시간) — 시험용으로 줄인 초
CARD_KEYS = {"id", "boardId", "kind", "parentId", "x", "y", "w", "h", "z", "rev", "zoneId", "nodeId", "processUid", "instance", "path", "state", "createdBy", "updatedAt"}

LOOP = "#!/bin/sh\nwhile true; do sleep 0.2; done\n"  # SIGTERM에 143
TRAP = "#!/bin/sh\ntrap 'echo got-term' TERM\nwhile true; do sleep 0.2; done\n"  # SIGTERM에 안 끝남
QUICK = "#!/bin/sh\necho done\nexit 0\n"  # 바로 끝남

RESULTS = []  # (묶음, 항목, PASS|FAIL|SKIP, 상세, 약속밖)
NOTES = []
SERVER_ERRORS = []
GROUP = [""]
_seq = itertools.count(1)


def chk(name, cond, detail="", extra=False):
    st = "PASS" if cond else "FAIL"
    RESULTS.append((GROUP[0], name, st, str(detail), extra))
    print(f"  {st}  {name}" + ("  (약속 밖)" if extra else "") + (f"  -- {detail}" if detail and not cond else ""), flush=True)
    return bool(cond)


def skip(name, reason):
    RESULTS.append((GROUP[0], name, "SKIP", reason, False))
    print(f"  SKIP  {name}  -- {reason}", flush=True)


def note(text):
    NOTES.append((GROUP[0], text))
    print(f"  NOTE  {text}", flush=True)


def ok(s):
    return isinstance(s, int) and 200 <= s < 300


def reject(s):
    return isinstance(s, int) and 400 <= s < 500


def D(b):
    return b if isinstance(b, dict) else {}


def uniq(prefix):
    return f"{prefix}{next(_seq)}"


def wait_until(cond, timeout, step=0.1):
    end = time.time() + max(timeout, 0.01)
    while True:
        v = cond()
        if v:
            return v
        if time.time() >= end:
            return None
        time.sleep(step)


def psql(sql, db):
    r = subprocess.run(["docker", "exec", "postgres15", "psql", "-U", "irony", "-d", db, "-v", "ON_ERROR_STOP=1", "-qAtF", "|", "-c", sql], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.strip()


def alive(pid):
    try:
        with open(f"/proc/{pid}/stat") as f:
            return f.read().rsplit(")", 1)[1].split()[0] != "Z"
    except FileNotFoundError:
        return False


def cmdline(pid):
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            return f.read().replace(b"\0", b" ").decode(errors="replace").strip()
    except FileNotFoundError:
        return ""


class Client:
    def __init__(self, env):
        self.env = env
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.uid = 0

    def call(self, method, path, body=None, tab="", timeout=30):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.env.api + path, data=data, method=method)
        req.add_header("User-Agent", UA)
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if tab:
            req.add_header("X-Tab-Id", tab)
        try:
            with self.op.open(req, timeout=timeout) as r:
                code, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, raw = e.code, e.read()
        except Exception as e:  # 시간 초과 등
            return 0, str(e)
        if code >= 500:
            SERVER_ERRORS.append((method, path, code, raw[:120].decode(errors="replace")))
        try:
            return code, (json.loads(raw) if raw else None)
        except ValueError:
            return code, raw.decode(errors="replace")


class Tab:
    # 브라우저 탭 하나 = 구독 소켓. 받은 프레임을 모은다
    def __init__(self, client):
        cookie = "; ".join(f"{c.name}={c.value}" for c in client.jar)
        self.ws = connect(f"ws://127.0.0.1:{client.env.port}/api/subscribe", additional_headers={"Cookie": cookie}, user_agent_header=UA, open_timeout=5, max_size=None)
        self.frames, self.tab_id, self.lock = [], "", threading.Lock()
        threading.Thread(target=self._read, daemon=True).start()
        if not wait_until(lambda: self.tab_id, 5):
            raise RuntimeError("TAB:ID를 못 받음")

    def _read(self):
        try:
            for msg in self.ws:
                try:
                    f = json.loads(msg)
                except ValueError:
                    continue
                with self.lock:
                    self.frames.append(f)
                    if f.get("t") == "TAB:ID":
                        self.tab_id = f["d"]["tabId"]
        except (ConnectionClosed, OSError):
            pass

    def view(self, h):
        self.ws.send(json.dumps({"k": 2, "t": "TAB:VIEW", "d": {"hash": h}}))  # k 2 = EVENT
        time.sleep(VIEW_WAIT)

    def mark(self):
        with self.lock:
            return len(self.frames)

    def since(self, mark, t):
        with self.lock:
            return [f.get("d") or {} for f in self.frames[mark:] if f.get("t") == t]

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass


BIN = {}  # 빌드한 supervisor·worker 경로
BIN_DIR = [""]


def build():
    BIN_DIR[0] = tempfile.mkdtemp(prefix="procschk-bin-", dir="/tmp")
    for name in ("supervisor", "worker"):
        given = os.environ.get(name.upper() + "_BIN")
        if given:
            BIN[name] = given
            continue
        BIN[name] = f"{BIN_DIR[0]}/{name}"
        subprocess.run(["go", "build", "-o", BIN[name], f"./cmd/{name}"], cwd=CORE, check=True)


class Env:
    # supervisor 하나 + 시험용 worker 하나(+ 임시 DB·폴더). main = 5051, purge = 5052(삭제 시간을 줄인 supervisor)
    def __init__(self, tag, port, db, main_key, extra=None):
        self.tag, self.port, self.db, self.main = tag, port, db, main_key
        self.base = f"http://127.0.0.1:{port}"
        self.api = self.base + "/api"
        self.extra = extra or []
        # 보관 프로세스 소켓 경로 제한(107바이트)을 피하려 짧은 /tmp 폴더를 쓴다
        self.work = tempfile.mkdtemp(prefix=f"procschk-{tag}-", dir="/tmp")
        for d in ("t", "wrk", "files", "view-cache", "update-store"):
            os.makedirs(f"{self.work}/{d}")
        self.log, self.wrk_log = f"{self.work}/supervisor.log", f"{self.work}/wrk.log"
        self.proc = self.worker = None
        self.tabs = []
        self.A = self.B = self.T0 = None
        self.instkey = ""

    def sql(self, q):
        return psql(q, self.db)

    # ---- 준비·정리 ----
    def prepare(self):
        psql(f"DROP DATABASE IF EXISTS {self.db} WITH (FORCE)", "workspace")
        psql(f"CREATE DATABASE {self.db} OWNER irony", "workspace")
        dev = (CORE / "cmd/supervisor/dev.env").read_text().splitlines()
        keep = [l for l in dev if l.startswith(("DB_USER=", "DB_PASS=", "DB_HOST=", "DB_PORT=", "SESSION_KEY=", "KEY_SECRET=", "WORKER_PATH="))]
        # BREVO_API_KEY 비움 = 메일은 로그로만(실제 메일을 보내지 않음)
        keep += [f"PORT={self.port}", "IP=127.0.0.1", f"DB_NAME={self.db}", f'VIEW_CACHE_DIR="{self.work}/view-cache"', f'UPDATE_STORE_DIR="{self.work}/update-store"', "BREVO_API_KEY=", f"PUBLIC_URL={self.base}"]
        keep += self.extra
        self.env_file = f"{self.work}/supervisor.env"
        Path(self.env_file).write_text("\n".join(keep) + "\n")
        os.chmod(self.env_file, 0o600)
        self.editor = f"{self.work}/files/editor.sh"  # EDIT 실행이 여는 편집기 = 안 끝나는 스크립트
        Path(self.editor).write_text(LOOP)
        os.chmod(self.editor, 0o755)
        self.runfile = f"{self.work}/files/runfile.sh"  # 장비 파일 실행 대상
        Path(self.runfile).write_text(LOOP)
        os.chmod(self.runfile, 0o755)

    def cleanup(self):
        for t in self.tabs:
            t.close()
        self.stop_worker(quiet=True)
        self.stop_supervisor()
        try:
            pids = [int(p) for p in self.sql("SELECT DISTINCT pid FROM processes WHERE pid IS NOT NULL").split()]
        except Exception:
            pids = []
        for pid in pids:  # DB가 아는 pid 중 이 작업 폴더의 스크립트만
            if alive(pid) and self.work in cmdline(pid):
                os.kill(pid, signal.SIGKILL)
        for p in os.listdir("/proc"):  # 이 작업 폴더의 보관 프로세스·스크립트(명령줄에 폴더 경로가 있는 것)
            if p.isdigit() and int(p) != os.getpid() and self.work in cmdline(int(p)):
                try:
                    os.kill(int(p), signal.SIGKILL)
                except ProcessLookupError:
                    pass
        try:
            psql(f"DROP DATABASE IF EXISTS {self.db} WITH (FORCE)", "workspace")
        except Exception as e:
            print("임시 DB 삭제 실패:", e)
        if os.environ.get("KEEP"):
            print("작업 폴더 남김:", self.work)
        else:
            shutil.rmtree(self.work, ignore_errors=True)

    def leftovers(self):
        return sum(1 for p in os.listdir("/proc") if p.isdigit() and int(p) != os.getpid() and self.work in cmdline(int(p)))

    # ---- supervisor ----
    def http_up(self):
        try:
            urllib.request.urlopen(self.base + "/", timeout=1)
            return True
        except urllib.error.HTTPError:
            return True
        except Exception:
            return False

    def clean_env(self):
        e = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE")}
        e["TMPDIR"] = f"{self.work}/t"
        return e

    def start_supervisor(self):
        log = open(self.log, "ab")
        self.proc = subprocess.Popen([BIN["supervisor"], "-env", self.env_file], cwd=self.work, env=self.clean_env(), stdout=log, stderr=subprocess.STDOUT)
        if not wait_until(self.http_up, 20, 0.2):
            raise RuntimeError("supervisor가 안 뜸: " + self.log_tail())

    def stop_supervisor(self):
        p, self.proc = self.proc, None
        if p and p.poll() is None:
            p.terminate()
            try:
                p.wait(10)
            except subprocess.TimeoutExpired:
                p.kill()
                p.wait()

    def log_tail(self, n=8):
        try:
            return " | ".join(Path(self.log).read_text(errors="replace").splitlines()[-n:])
        except OSError:
            return ""

    # ---- 계정·노드 ----
    def make_user(self, name):
        c = Client(self)
        s, b = c.call("POST", "/users", {"identification": name, "nickname": name, "password": PW, "email": f"{name}@check.test"})
        assert s == 200, ("가입", name, s, b)
        if D(b).get("signupPending"):  # 첫 회원 뒤로는 이메일 인증 대기 -> DB에서 인증 처리
            self.sql(f"UPDATE users SET signup_expires_at = NULL, email_verified_at = NOW() WHERE identification = '{name}'")
        s, b = c.call("POST", "/users/session", {"identification": name, "password": PW})
        assert s == 200, ("로그인", name, s, b)
        c.uid = b["id"]
        return c

    def setup(self):
        self.A = self.make_user(f"procschk-a-{self.tag}")  # 첫 회원(관리자)
        self.B = self.make_user(f"procschk-b-{self.tag}")
        s, b = self.A.call("POST", "/devices", {"mainKey": self.main})
        assert s == 200, ("장비 만들기", s, b)
        Path(f"{self.work}/wrk/env").write_text(f'WS_SCHEME="ws"\nWS_HOST="127.0.0.1:{self.port}"\nSQLITE="{self.work}/wrk/worker.db"\nNAME="{self.main}"\nAPI_KEY="{b["apiKey"]}"\n')
        os.chmod(f"{self.work}/wrk/env", 0o600)
        self.dev = mk_node(self.A, "FOLDER", "dev", dev=self.main)
        self.s_loop = mk_node(self.A, "SCRIPT", "loop.sh", parent=self.dev, content=LOOP)
        self.s_trap = mk_node(self.A, "SCRIPT", "trap.sh", parent=self.dev, content=TRAP)
        self.s_quick = mk_node(self.A, "SCRIPT", "quick.sh", parent=self.dev, content=QUICK)
        self.T0 = Tab(self.A)  # 실행·종료 같은 요청을 보내는 탭(아무 탁자도 안 봄)
        self.tabs.append(self.T0)

    # ---- worker ----
    def fetch_inst(self):
        s, b = self.A.call("GET", f"/workers?nodeId={self.s_loop}")
        self.instkey = b[0]["instanceKey"] if s == 200 and isinstance(b, list) and b else ""
        return self.instkey

    def start_worker(self):
        e = self.clean_env()
        e["VISUAL"] = e["EDITOR"] = self.editor
        log = open(self.wrk_log, "ab")
        self.worker = subprocess.Popen([BIN["worker"], "-env", f"{self.work}/wrk/env"], cwd=f"{self.work}/wrk", env=e, stdout=log, stderr=subprocess.STDOUT)
        if not wait_until(self.fetch_inst, 20):
            raise RuntimeError("worker가 접속 안 함")
        time.sleep(0.7)  # SYNC 처리 여유

    def stop_worker(self, sig=signal.SIGTERM, quiet=False):
        if self.worker and self.worker.poll() is None:
            self.worker.send_signal(sig)
            try:
                self.worker.wait(10)
            except subprocess.TimeoutExpired:
                self.worker.kill()
                self.worker.wait()
        self.worker = None
        if not quiet and self.A and not wait_until(lambda: not self.fetch_inst(), 8):
            print("  (경고: supervisor가 worker 끊김을 8초 안에 못 봄)")

    def sub(self):
        return self.instkey.split("#", 1)[1]


def mk_node(c, kind, name, parent=None, dev=None, content=None):
    body = {"kind": kind, "name": name}
    if parent is not None:
        body["parentId"] = parent
    if dev:
        body["deviceKey"] = dev
    if content is not None:
        body["content"] = content
    s, b = c.call("POST", "/nodes", body)
    assert s == 200, ("노드 만들기", name, s, b)
    return b["id"]


E = Env("main", 5051, "nexus_procschk_tmp", "procs-chk", [f"SUPERVISOR_ORPHAN_GRACE={ORPHAN_GRACE}"])
E2 = Env("purge", 5052, "nexus_procschk_purge_tmp", "procs-chk-p", [f"SUPERVISOR_ORPHAN_GRACE={ORPHAN_GRACE}", f"SUPERVISOR_PURGE_BARE_AGE={PURGE_BARE}s", f"SUPERVISOR_PURGE_CARD_AGE={PURGE_CARD}s", f"SUPERVISOR_PURGE_EVERY={PURGE_EVERY}s"])


def run_threads(fns):
    # fns를 장벽으로 동시에 시작하고 반환값 목록을 돌려준다
    out = [None] * len(fns)
    bar = threading.Barrier(len(fns), timeout=15)

    def w(i, f):
        try:
            bar.wait()
            out[i] = f()
        except Exception as e:
            out[i] = ("예외", repr(e))

    ths = [threading.Thread(target=w, args=(i, f)) for i, f in enumerate(fns)]
    for t in ths:
        t.start()
    for t in ths:
        t.join(90)
    return out


def staggered(fns, delays):
    # 장벽 뒤 fns[i]를 delays[i]초 늦게 시작 — 실행(worker 왕복 ~0.1초) 도중에 다른 요청이 끼어드는 자리를 넓힌다
    def late(f, d):
        def w():
            if d:
                time.sleep(d)
            return f()

        return w

    return run_threads([late(f, d) for f, d in zip(fns, delays)])


_LAT = []
RNG = random.Random(24)


def exec_latency():
    # 실행 한 번이 걸리는 시간(초, 중간값 — 경합 시작을 이 안쪽으로 흩뿌린다)
    if not _LAT:
        h = new_board(E.A, "latency")
        ts = []
        for _ in range(3):
            t0 = time.time()
            must_run(E.s_quick, {"hash": h})
            ts.append(time.time() - t0)
        _LAT.append(sorted(ts)[1])
    return _LAT[0]


def skew():
    # 두 요청의 시작 어긋남: 60% = 두 번째가 실행 시간의 1.4배 안에서 늦게, 40% = 첫 번째(실행)가 8ms 안에서 늦게
    return [0, RNG.uniform(0, 1.4 * exec_latency())] if RNG.random() < 0.6 else [RNG.uniform(0, 0.008), 0]


def retire(h, *uids):
    # 한 회차가 끝나면 그 process를 끝내고 탁자를 지워 탁자 수(계정당 50개)를 돌려놓는다
    for u in uids:
        if u:
            kill(u)
    for u in uids:
        if u:
            wait_done(u, 5)
    E.A.call("DELETE", f"/boards/{h}")


def codes_of(res):
    return [r[0] if isinstance(r, tuple) and isinstance(r[0], int) else -1 for r in res]


# ---- API 도우미(env 기본 = E) ----
def new_board(c=None, name="chk", env=None):
    env = env or E
    s, b = (c or env.A).call("POST", "/boards", {"name": name})
    assert ok(s), ("탁자 만들기", s, b)
    return b["hash"]


def default_board(c=None, env=None):
    env = env or E
    s, b = (c or env.A).call("GET", "/boards")
    assert s == 200, ("탁자 목록", s, b)
    return next(x for x in b if x["isDefault"])


def board_of(c, h):
    s, b = c.call("GET", f"/boards/{h}")
    assert s == 200, ("탁자 읽기", h, s, b)
    return b


def cards_of(c, h):
    return {x["id"]: x for x in board_of(c, h)["cards"]}


def root_of(c, h):
    return next(x for x in board_of(c, h)["cards"] if x["kind"] == "root")


def openc(h, c=None, tab="", env=None, **body):
    return ((c or (env or E).A)).call("POST", f"/boards/{h}/cards", body, tab=tab)


def must_open(h, c=None, tab="", env=None, **body):
    s, b = openc(h, c=c, tab=tab, env=env, **body)
    assert ok(s), ("카드 열기 실패", body, s, b)
    return b


def getc(i, c=None, env=None):
    return (c or (env or E).A).call("GET", f"/cards/{i}")


def patchc(i, c=None, tab="", env=None, **body):
    return (c or (env or E).A).call("PATCH", f"/cards/{i}", body, tab=tab)


def goc(i, c=None, tab="", env=None, **body):
    return (c or (env or E).A).call("POST", f"/cards/{i}/go", body, tab=tab)


def closec(i, c=None, tab="", env=None, all_=False):
    return (c or (env or E).A).call("DELETE", f"/cards/{i}" + ("?all=1" if all_ else ""), tab=tab)


def showc(i, c=None, tab="", env=None):
    return (c or (env or E).A).call("POST", f"/cards/{i}/show", tab=tab)


def pos(c):
    return (c["x"], c["y"])


def rect(c):
    return (c["x"], c["y"], c["w"], c["h"])


def run(node, place=None, typ="", tab=None, c=None, env=None):
    env = env or E
    body = {"nodeId": node, "authKey": env.instkey}
    if typ:
        body["type"] = typ
    if place is not None:
        body["place"] = place
    return (c or env.A).call("POST", "/processes/exec", body, tab=(tab or env.T0).tab_id)


def must_run(node, place=None, typ="", tab=None, env=None):
    s, b = run(node, place, typ, tab, env=env)
    assert s == 200, ("실행 실패", s, b)
    return b


def kill(uid, force=False, c=None, env=None, tab=None):
    env = env or E
    return (c or env.A).call("POST", f"/processes/kill/{uid}", {"force": force}, tab=(tab or env.T0).tab_id)


def prow(uid, env=None):
    env = env or E
    out = env.sql(f"SELECT status, COALESCE(exit_code::text,''), kill_forced, (kill_requested_at IS NOT NULL), COALESCE(pid::text,''), (finished_at IS NOT NULL) FROM processes WHERE uid='{uid}'")
    if not out:
        return None
    st, ec, kf, kr, pid, fin = out.split("|")
    return dict(status=st, exit=ec, forced=kf == "t", requested=kr == "t", pid=int(pid) if pid else 0, finished=fin == "t")


def live_row(r):
    return bool(r) and r["status"] in ("PENDING", "PROCESS")


def wait_done(uid, timeout=10, env=None):
    return wait_until(lambda: (lambda r: r if r and not live_row(r) else None)(prow(uid, env)), timeout)


def nproc(env=None):
    return int((env or E).sql("SELECT count(*) FROM processes"))


def lookup(uid, c=None, env=None):
    s, b = (c or (env or E).A).call("GET", f"/processes/lookup?uids={uid}")
    return b if s == 200 and isinstance(b, list) else None


def view_tab(c, h, env=None):
    t = Tab(c)
    (env or E).tabs.append(t)
    t.view(h)
    return t


def ids_in(t, mark, h):
    return [f for f in t.since(mark, "CARDS:CHANGE") if f.get("hash") == h]


def union_ids(frames):
    return {i for f in frames for i in (f.get("ids") or [])}


def watch(label, act, h, yes, no, want_ids=None, by="", count=1):
    # act를 실행하고 보는 탭(yes)이 CARDS:CHANGE를 count번씩, 안 보는 탭(no)은 못 받는지 본다
    marks = {id(t): t.mark() for t in yes + no}

    def got(t):
        return ids_in(t, marks[id(t)], h)

    r = act()
    wait_until(lambda: all(len(got(t)) >= count for t in yes), 3)
    time.sleep(0.5)  # 중복·잘못 간 신호가 올 시간
    problems = []
    for i, t in enumerate(yes):
        fr = got(t)
        if len(fr) != count:
            problems.append(f"보는 탭{i}: {len(fr)}번 받음")
            continue
        f = fr[0]
        if want_ids is not None and sorted(f.get("ids") or []) != sorted(want_ids):
            problems.append(f"보는 탭{i}: ids={f.get('ids')} 기대={want_ids}")
        if (f.get("by") or "") != by:
            problems.append(f"보는 탭{i}: by={f.get('by')!r} 기대={by!r}")
    if yes:
        chk(f"{label} -> 보는 탭 {len(yes)}개가 CARDS:CHANGE {count}번씩(ids·by 맞음)", not problems, "; ".join(problems))
    stray = [(i, len(got(t))) for i, t in enumerate(no) if got(t)]
    if no:
        chk(f"{label} -> 안 보는 탭 {len(no)}개는 CARDS:CHANGE를 못 받음", not stray, f"받은 탭 (번호,횟수) = {stray}")
    return r


# ---- 자리 계산 기준 구현(S1 약속 "자리 계산"을 그대로 옮김) ----
def r_overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def r_covers(r, o):
    w = min(r[0] + r[2], o[0] + o[2]) - max(r[0], o[0])
    h = min(r[1] + r[3], o[1] + o[3]) - max(r[1], o[1])
    return w > 0 and h > 0 and w * h * 10 >= 7 * o[2] * o[3]  # 70% 이상


def ref_place(size, anchor, at, others):
    if at is not None:
        base = at
    else:
        px, py, pw, ph = anchor
        cands = [(px + pw + GAP, py), (px, py + ph + GAP), (px - GAP - size[0], py), (px, py - GAP - size[1])]
        for c in cands:
            if not any(r_overlap((c[0], c[1], size[0], size[1]), o) for o in others):
                return c
        base = cands[0]
    seen, p = [False] * len(others), base
    for _ in range(20):
        cur = (p[0], p[1], size[0], size[1])
        pick = -1
        for i, o in enumerate(others):
            if seen[i] or not r_covers(cur, o):
                continue
            seen[i] = True
            if pick < 0 or o[0] + o[1] > others[pick][0] + others[pick][1]:
                pick = i
        if pick < 0:
            return p
        p = (others[pick][0] + GAP, others[pick][1] + GAP)
    return p


def term_ok(card, uid, board_id=None):
    # 터미널 카드의 고정 모양(약속 "실행 -> 카드"·"카드 JSON")
    base = card.get("kind") == "terminal" and card.get("processUid") == uid and card.get("state") == {} and card.get("hidden") is False and card.get("watchers") == 0
    refs = all(card.get(k, "<없음>") is None for k in ("nodeId", "instance", "path", "zoneId"))
    return base and refs and (card.get("w"), card.get("h")) == TERM and (board_id is None or card.get("boardId") == board_id)


# ============================================================ 실행 -> 카드
def exec_first_default():
    A = E.A
    dflt = default_board()
    cs0 = cards_of(A, dflt["hash"])
    chk("전제: 이 계정의 기본 탁자에는 모아 보기 카드 한 장뿐", len(cs0) == 1 and next(iter(cs0.values()))["kind"] == "root", [c["kind"] for c in cs0.values()])
    s, r = run(E.s_loop)
    r = D(r)
    card, proc = D(r.get("card")), D(r.get("process"))
    chk("place 없이 실행 = 200 · 응답 = {process, card} 두 키", s == 200 and set(r) == {"process", "card"}, (s, list(r)))
    chk("place 없음: 카드 = 기본 탁자에 놓임", card.get("boardId") == dflt["id"], card.get("boardId"))
    chk("place 없음: 모아 보기 카드(0,0,420x480) 오른쪽 (452, 0) · 부모 null", pos(card) == (ROOT[0] + GAP, 0) and card.get("parentId") is None, (pos(card), card.get("parentId")))
    chk("터미널 카드 모양: kind·processUid·720x450·state {}·hidden false·watchers 0·나머지 참조 null", term_ok(card, proc.get("uid"), dflt["id"]), card)
    chk("process 응답: uid 있음 · 실행 중(PENDING/PROCESS)", bool(proc.get("uid")) and proc.get("status") in ("PENDING", "PROCESS"), proc.get("status"))
    # EDIT도 카드가 생김 + 기본 탁자
    s, r = run(E.s_loop, typ="EDIT")
    r = D(r)
    chk("type EDIT 실행 = 200 · 터미널 카드가 같이 생김", s == 200 and term_ok(D(r.get("card")), D(r.get("process")).get("uid")), (s, r))
    chk("EDIT process 응답 type = EDIT", D(r.get("process")).get("type") == "EDIT", D(r.get("process")).get("type"))


def exec_basic():
    A = E.A
    hx = new_board(A, "exec-x")
    P = must_open(hx, kind="folder", at={"x": 5000, "y": 5000})
    t_yes, t_no = view_tab(A, hx), Tab(A)
    E.tabs.append(t_no)
    res = {}
    watch("실행(place = 탁자 + 부모 카드)", lambda: res.update(r=run(E.s_loop, {"hash": hx, "parentId": P["id"]})), hx, [t_yes], [t_no], by=E.T0.tab_id)
    s, r = res["r"]
    r = D(r)
    card, proc = D(r.get("card")), D(r.get("process"))
    xb = board_of(A, hx)["board"]
    chk("실행 = 200 · {process, card}", s == 200 and set(r) == {"process", "card"}, (s, list(r)))
    lk = D((lookup(proc.get("uid")) or [None])[0])
    chk("스크립트 실행 process 응답에 노드 이름(nodeName = loop.sh): 실행 응답 · lookup", proc.get("nodeName") == "loop.sh" and lk.get("nodeName") == "loop.sh", (proc.get("nodeName"), lk.get("nodeName")))
    chk("터미널 카드 모양: kind·processUid·720x450·state {}·hidden false·watchers 0·나머지 참조 null", term_ok(card, proc.get("uid"), xb["id"]), card)
    miss = (CARD_KEYS | {"hidden", "watchers"}) - set(card)
    chk("카드 JSON에 약속한 키 전부(공통 18개 + hidden·watchers)", not miss, f"빠진 키 {sorted(miss)}")
    chk("createdBy = 나 · updatedAt = 시각 글자", card.get("createdBy") == A.uid and bool(re.match(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d", str(card.get("updatedAt")))), (card.get("createdBy"), card.get("updatedAt")))
    chk("place.parentId = 부모 카드 · 부모 오른쪽 (5512, 5000)(부모 5000,5000 480x420 + 간격 32)", card.get("parentId") == P["id"] and pos(card) == (5512, 5000), (card.get("parentId"), pos(card)))
    ids = [card.get("id")]
    s1, g = getc(card.get("id"))
    chk("GET /cards/:id에 카드가 있고 hidden 값(false)이 있음", s1 == 200 and g.get("hidden") is False and g.get("watchers") == 0 and g.get("processUid") == proc.get("uid"), (s1, g))
    lst = {c["id"]: c for c in board_of(A, hx)["cards"]}
    chk("GET /boards/:hash의 카드 목록에도 있고 hidden 값(false)이 있음", card.get("id") in lst and lst[card["id"]].get("hidden") is False, lst.get(card.get("id")))
    chk("터미널이 아닌 카드(폴더·모아 보기)에는 hidden·watchers가 없음", all("hidden" not in c and "watchers" not in c for c in lst.values() if c["kind"] != "terminal"), "")
    # 자리: 오른쪽 -> 아래 -> 왼쪽 -> 위 -> 계단
    zs = [card.get("z")]
    steps = [("아래", (5000, 5452)), ("왼쪽", (4248, 5000)), ("위", (5000, 4518)), ("네 곳이 참 -> 계단 (+32,+32)", (5544, 5032))]
    for name, exp in steps:
        s, r = run(E.s_loop, {"hash": hx, "parentId": P["id"]})
        c2 = D(D(r).get("card"))
        ids.append(c2.get("id"))
        zs.append(c2.get("z", 0))
        chk(f"부모 주변: {name} = {exp}", s == 200 and pos(c2) == exp and c2.get("parentId") == P["id"], (s, pos(c2) if c2 else r))
    chk("z가 실행할 때마다 정확히 1씩 커짐", all(b == a + 1 for a, b in zip(zs, zs[1:])), zs)
    n = E.sql(f"SELECT count(*), count(DISTINCT process_uid) FROM cards WHERE board_id = {xb['id']} AND kind = 'terminal'")
    chk("process 1 : 카드 1 — 실행 다섯 번 = 카드 다섯 장 · process_uid 다섯 개(DB)", n == "5|5", n)
    # at
    s, r = run(E.s_loop, {"hash": hx, "at": {"x": 70000, "y": 70000}})
    c3 = D(D(r).get("card"))
    chk("place.at만 = 그 자리 (70000, 70000) · 부모 null", s == 200 and pos(c3) == (70000, 70000) and c3.get("parentId") is None, (s, pos(c3) if c3 else r))
    s, r = run(E.s_loop, {"hash": hx, "parentId": P["id"], "at": {"x": 90000, "y": 90000}})
    c4 = D(D(r).get("card"))
    chk("place.at과 parentId를 같이 = at이 먼저 · 부모는 저장", s == 200 and pos(c4) == (90000, 90000) and c4.get("parentId") == P["id"], (s, pos(c4) if c4 else r, c4.get("parentId")))
    s, r = run(E.s_loop, {"hash": hx, "at": {"x": 70000, "y": 70000}})
    c5 = D(D(r).get("card"))
    chk("같은 at을 또 주면 (+32,+32) 계단 (70032, 70032)", s == 200 and pos(c5) == (70032, 70032), (s, pos(c5) if c5 else r))
    # 장비 파일 실행
    s, r = E.A.call("POST", f"/workers/{E.main}/{E.sub()}/exec", {"folderId": E.dev, "cmd": E.runfile, "cwd": f"{E.work}/files", "place": {"hash": hx, "at": {"x": 110000, "y": 110000}}}, tab=E.T0.tab_id)
    r = D(r)
    card, proc = D(r.get("card")), D(r.get("process"))
    chk("장비 파일 실행(POST /workers/:mainKey/:subKey/exec) = 200 · {process, card}", s == 200 and set(r) == {"process", "card"}, (s, r))
    chk("장비 파일 실행: 터미널 카드 · place.at 자리 · nodeId 없는 process", term_ok(card, proc.get("uid"), xb["id"]) and pos(card) == (110000, 110000) and proc.get("nodeId") is None, (card, proc.get("nodeId")))
    chk("장비 파일 실행 process 응답에는 nodeName이 없음", "nodeName" not in proc, proc.get("nodeName"))
    s, r = E.A.call("POST", f"/workers/{E.main}/{E.sub()}/exec", {"folderId": E.dev, "cmd": E.runfile, "cwd": f"{E.work}/files", "place": {"hash": hx, "parentId": P["id"], "at": {"x": 120000, "y": 120000}}}, tab=E.T0.tab_id)
    card = D(D(r).get("card"))
    chk("장비 파일 실행 + place.parentId·at = 부모 저장", s == 200 and card.get("parentId") == P["id"] and pos(card) == (120000, 120000), (s, card.get("parentId"), pos(card) if card else r))
    dflt = default_board()
    s, r = E.A.call("POST", f"/workers/{E.main}/{E.sub()}/exec", {"folderId": E.dev, "cmd": E.runfile, "cwd": f"{E.work}/files"}, tab=E.T0.tab_id)
    card = D(D(r).get("card"))
    chk("장비 파일 실행: place 없음 = 기본 탁자 · 부모 null", s == 200 and card.get("boardId") == dflt["id"] and card.get("parentId") is None, (s, card.get("boardId"), dflt["id"]))
    # 열기 API로 terminal은 여전히 거절
    n0 = len(board_of(A, hx)["cards"])
    s1, _ = openc(hx, kind="terminal")
    s2, _ = openc(hx, kind="terminal", processUid=proc.get("uid"))
    chk("열기 API(POST /boards/:hash/cards)로 terminal = 거절(실행 API만)", reject(s1) and reject(s2), (s1, s2))
    chk("거절된 열기는 카드를 만들지 않음", len(board_of(A, hx)["cards"]) == n0)
    skip("카드 넣기가 실패하면 process를 강제 종료(카드 없는 process를 남기지 않음)", "카드 저장 실패(DB 오류)를 일으킬 방법이 없음 — 서버 코드 수정 없이 만들 수 없는 상황")


def exec_errors():
    A, B = E.A, E.B
    hx = new_board(A, "exec-err")
    hb = default_board(B)["hash"]
    img = must_open(hx, kind="image", nodeId=E.dev, instance=E.instkey, path="/a.png")
    r = must_run(E.s_loop, {"hash": hx})
    term = r["card"]
    cases = [("없는 hash", {"hash": "nonexistent"}, 404), ("남의 탁자 hash", {"hash": hb}, 404),
             ("범위 밖 at(x = 1,000,001)", {"hash": hx, "at": {"x": 1_000_001, "y": 0}}, 400), ("범위 밖 at(y = -1,000,001)", {"hash": hx, "at": {"x": 0, "y": -1_000_001}}, 400),
             ("이미지 카드를 부모로", {"hash": hx, "parentId": img["id"]}, 400), ("터미널 카드를 부모로", {"hash": hx, "parentId": term["id"]}, 400)]
    for why, place, want in cases:
        n0, c0 = nproc(), len(board_of(A, hx)["cards"])
        s, b = run(E.s_loop, place)
        chk(f"실행 거절: {why} = {want} · process가 안 생김 · 카드도 안 생김", s == want and nproc() == n0 and len(board_of(A, hx)["cards"]) == c0, (s, nproc() - n0))
    n0, tb = nproc(), Tab(B)
    E.tabs.append(tb)
    s, b = run(E.s_loop, {"hash": hx}, c=B, tab=tb)
    chk("남의 스크립트 실행 = 거절 · process가 안 생김", reject(s) and nproc() == n0, (s, nproc() - n0))
    # 부모가 이 탁자에 없음(다른 탁자·닫힘·없는 id) = 부모 없이, 모아 보기 카드 주변
    other = new_board(A, "exec-other")
    oc = must_open(other, kind="folder")
    closed = must_open(hx, kind="folder", at={"x": 3000, "y": 3000})
    closec(closed["id"])
    for why, pid in (("다른 탁자의 카드", oc["id"]), ("이미 닫힌 카드", closed["id"]), ("없는 카드 id", 2_000_000_000)):
        h = new_board(A, "exec-noparent")
        s, b = run(E.s_loop, {"hash": h, "parentId": pid})
        c = D(D(b).get("card"))
        chk(f"parentId가 이 탁자에 없음({why}) = 200 · 부모 null · 모아 보기 카드 주변 (452, 0)", s == 200 and c.get("parentId") is None and pos(c) == (452, 0), (s, c.get("parentId"), pos(c) if c else b))


# ============================================================ 닫기
def close_states():
    A = E.A
    h = new_board(A, "close-states")
    t = view_tab(A, h)
    # 실행 중(종료 요청 전) = 400
    r = must_run(E.s_loop, {"hash": h})
    cid, uid = r["card"]["id"], r["process"]["uid"]
    before = D(getc(cid)[1])
    s, b = watch("실행 중 닫기(거절)", lambda: closec(cid, tab=t.tab_id), h, [], [t])
    chk("실행 중(종료 요청 전) 닫기 = 400 · 카드 그대로 · process 그대로 실행 중", s == 400 and D(getc(cid)[1]) == before and live_row(prow(uid)) and not prow(uid)["requested"], (s, b))
    s, b = closec(cid, all_=True)
    chk("실행 중 닫기 ?all=1도 400 · 카드 그대로", s == 400 and D(getc(cid)[1]) == before, (s, b))
    # 종료 요청 뒤(아직 실행 중)
    r = must_run(E.s_trap, {"hash": h})
    cid2, uid2 = r["card"]["id"], r["process"]["uid"]
    before2 = D(getc(cid2)[1])
    s, _ = watch("종료 요청(process 상태만 바뀜)", lambda: kill(uid2), h, [], [t])
    chk("종료 요청(force:false) = 200 · 요청됨 기록 · 카드는 안 바뀜(rev·값 그대로, 카드 신호 없음)", s == 200 and prow(uid2)["requested"] and D(getc(cid2)[1]) == before2, s)
    res = {}
    watch("종료 요청된(아직 실행 중) 카드 닫기", lambda: res.update(r=closec(cid2, tab=t.tab_id)), h, [t], [], want_ids=[cid2], by=t.tab_id)
    s, b = res["r"]
    chk("종료 요청 뒤(아직 실행 중) 닫기 = 200 · 응답 = 카드 JSON hidden true(끝날 때까지 남김, 12-12)", s == 200 and D(b).get("id") == cid2 and D(b).get("hidden") is True, (s, b))
    chk("끝날 때까지 남김: 닫은 카드 GET = 200 hidden true · 탁자 목록에도 hidden true로 있음", getc(cid2)[0] == 200 and D(getc(cid2)[1]).get("hidden") is True and cards_of(A, h).get(cid2, {}).get("hidden") is True, getc(cid2))
    chk("process는 닫아도 아직 실행 중(유예 10초 안)", live_row(prow(uid2)), prow(uid2))
    gone2 = wait_until(lambda: getc(cid2)[0] == 404 or None, 15, 0.2)
    chk("유예 뒤 강제 종료로 끝나면 치운 카드가 지워짐(GET 404 · 탁자 목록에서도 빠짐)", bool(gone2) and cid2 not in cards_of(A, h) and not live_row(prow(uid2)), prow(uid2))
    r = must_run(E.s_trap, {"hash": h})
    cid3, uid3 = r["card"]["id"], r["process"]["uid"]
    kill(uid3)
    s, b = closec(cid3, all_=True)
    chk("종료 요청 뒤 닫기 ?all=1(주인) = 200 · {id, raised: []} · 카드 404", s == 200 and b == {"id": cid3, "raised": []} and getc(cid3)[0] == 404, (s, b))
    # 끝난 process
    r = must_run(E.s_quick, {"hash": h})
    cid4, uid4 = r["card"]["id"], r["process"]["uid"]
    done = wait_done(uid4)
    chk("전제: 바로 끝나는 스크립트가 끝남(COMPLETED · exit 0)", bool(done) and done["status"] == "COMPLETED" and done["exit"] == "0", done)
    chk("끝난 process의 카드는 카드로 남아 있음(hidden false)", D(getc(cid4)[1]).get("hidden") is False, getc(cid4)[1])
    res = {}
    watch("끝난 process의 카드 닫기", lambda: res.update(r=closec(cid4, tab=t.tab_id)), h, [t], [], want_ids=[cid4], by=t.tab_id)
    s, b = res["r"]
    chk("끝난 process 닫기 = 200 · {id, raised: []} · 카드 404", s == 200 and b == {"id": cid4, "raised": []} and getc(cid4)[0] == 404, (s, b))
    r = must_run(E.s_quick, {"hash": h})
    cid5, uid5 = r["card"]["id"], r["process"]["uid"]
    wait_done(uid5)
    s, b = closec(cid5, all_=True)
    chk("끝난 process 닫기 ?all=1 = 200 · {id, raised: []} · 카드 404", s == 200 and b == {"id": cid5, "raised": []} and getc(cid5)[0] == 404, (s, b))
    chk("이미 닫은 카드 닫기 = 404", closec(cid5)[0] == 404)
    # 다시 보기
    r = must_run(E.s_loop, {"hash": h})
    cid6 = r["card"]["id"]
    before = D(getc(cid6)[1])
    s, b = showc(cid6)
    chk("POST /cards/:id/show = 200(치운 기록이 없어도) · 카드 JSON(hidden false) · 카드 그대로", s == 200 and D(b).get("hidden") is False and D(b).get("id") == cid6 and D(getc(cid6)[1]) == before, (s, b))
    f = must_open(h, kind="folder")
    for nm, c in (("폴더 카드", f), ("모아 보기 카드", root_of(A, h))):
        s, b = showc(c["id"])
        chk(f"터미널이 아닌 카드({nm})에 show = 400", s == 400, (s, b))
    chk("없는 카드 show = 404 · 닫은 카드 show = 404", showc(2_000_000_000)[0] == 404 and showc(cid5)[0] == 404)
    B = E.B
    chk("남의 터미널 카드 닫기·show = 404", closec(cid6, c=B)[0] == 404 and showc(cid6, c=B)[0] == 404)
    skip("다른 사람이 치운 카드·watchers > 0(주인에게 아직 보는 사람 수)", "볼 수 있는 사람이 여럿인 탁자는 S4(구역·방문자) 전이라 만들 수 없음 — 주인 혼자라 닫으면 카드 행이 지워짐(실행 중이면 끝날 때)")


def close_hidden_state():
    A, B = E.A, E.B
    h = new_board(A, "close-hidden")
    ta, tb = view_tab(A, h), Tab(B)
    E.tabs.append(tb)
    r = must_run(E.s_trap, {"hash": h})
    cid, uid = r["card"]["id"], r["process"]["uid"]
    kill(uid)
    # 주인 혼자 볼 수 있는 탁자에서는 닫으면 카드 행이 지워져 치운 기록이 안 남는다 — 치운 상태를 DB에 직접 넣어 문서의 읽기·다시 보기 규칙을 본다
    E.sql(f"INSERT INTO card_hides (card_id, user_id) VALUES ({cid}, {A.uid})")
    g = D(getc(cid)[1])
    lst = {c["id"]: c for c in board_of(A, h)["cards"]}
    chk("내가 치운 카드: GET /cards/:id = hidden true", g.get("hidden") is True and g.get("watchers") == 0, g)
    chk("내가 치운 카드: GET /boards/:hash도 그 카드를 hidden true로 돌려줌(카드는 목록에 있음)", lst.get(cid, {}).get("hidden") is True, lst.get(cid))
    res = {}
    watch("다시 보기(치운 기록 있음)", lambda: res.update(r=showc(cid, tab=ta.tab_id)), h, [ta, E.T0], [tb], want_ids=[cid], by=ta.tab_id)
    s, b = res["r"]
    chk("다시 보기 = 200 · 카드 JSON hidden false · 치운 기록이 지워짐(DB)", s == 200 and D(b).get("hidden") is False and E.sql(f"SELECT count(*) FROM card_hides WHERE card_id = {cid}") == "0", (s, b))
    watch("다시 보기(치운 기록 없음)", lambda: showc(cid, tab=ta.tab_id), h, [], [ta, E.T0, tb])
    # 치운 카드는 자리 계산이 피함(카드 행이 있으므로)
    E.sql(f"INSERT INTO card_hides (card_id, user_id) VALUES ({cid}, {A.uid})")
    root = root_of(A, h)
    n = must_run(E.s_loop, {"hash": h})
    others = [rect(c) for c in cards_of(A, h).values() if c["id"] != n["card"]["id"]]
    chk("자리 계산은 치운 카드도 피함(카드 행이 있으므로)", pos(n["card"]) == ref_place(TERM, rect(root), None, others) and not r_overlap(rect(n["card"]), rect(D(getc(cid)[1]))), (pos(n["card"]), ref_place(TERM, rect(root), None, others)))
    kill(n["process"]["uid"])
    E.sql(f"DELETE FROM card_hides WHERE card_id = {cid}")


def close_terminal_card():
    A, B = E.A, E.B
    h = new_board(A, "close-term")
    r = must_run(E.s_loop, {"hash": h, "at": {"x": 10000, "y": 10000}})
    c, uid = r["card"], r["process"]["uid"]
    cid = c["id"]
    s, r1 = patchc(cid, w=1, h=1)
    chk(f"터미널 카드 크기 1x1 -> 최소 {TERM_MIN[0]}x{TERM_MIN[1]}로 맞춰 저장(거절 아님)", ok(s) and (D(r1).get("w"), D(r1).get("h")) == TERM_MIN, (s, r1))
    s, r1 = patchc(cid, w=99999, h=99999)
    chk(f"터미널 카드 크기 99999 -> 최대 {MAXSIZE}x{MAXSIZE}", ok(s) and (D(r1).get("w"), D(r1).get("h")) == (MAXSIZE, MAXSIZE), (s, r1))
    s, r1 = patchc(cid, x=123, y=-456, w=700, h=400)
    chk("터미널 카드 자리·크기 바꾸기 = 그 값 그대로", ok(s) and rect(D(r1)) == (123, -456, 700, 400) and D(r1).get("hidden") is False, (s, r1))
    s, r1 = patchc(cid, front=True)
    chk("터미널 카드 front = 2xx", ok(s), (s, r1))
    for body in ({"root": True}, {"step": "back"}, {"path": "/x"}, {"nodeId": E.dev}):
        s, b = goc(cid, **body)
        chk(f"터미널 카드 안 이동({list(body)[0]}) = 400", s == 400, (s, b))
    n0 = len(board_of(A, h)["cards"])
    s, b = openc(h, kind="folder", parentId=cid)
    chk("터미널 카드를 부모로 열기 = 400 · 카드가 안 생김", s == 400 and len(board_of(A, h)["cards"]) == n0, (s, b))
    chk("남의 터미널 카드 자리 바꾸기·이동 = 404", patchc(cid, c=B, x=1)[0] == 404 and goc(cid, c=B, root=True)[0] == 404)
    # 부모 카드를 닫으면 터미널 카드의 부모가 올라감(조부모 -> null)
    gp = must_open(h, kind="folder", at={"x": 200000, "y": 0})
    pf = must_open(h, kind="folder", parentId=gp["id"], at={"x": 210000, "y": 0})
    r = must_run(E.s_loop, {"hash": h, "parentId": pf["id"]})
    t = r["card"]
    chk("전제: 터미널 카드의 부모 = 폴더 카드(손자)", t["parentId"] == pf["id"], t["parentId"])
    s, b = closec(pf["id"])
    t2 = D(getc(t["id"])[1])
    chk("부모 카드를 닫으면 터미널 카드의 부모 = 닫은 카드의 부모(조부모)로 올라감", ok(s) and t["id"] in D(b).get("raised", []) and t2.get("parentId") == gp["id"], (s, b, t2.get("parentId")))
    chk("올라간 터미널 카드의 rev + 1 · hidden 값 유지", t2.get("rev") == t["rev"] + 1 and t2.get("hidden") is False, (t2.get("rev"), t["rev"]))
    s, b = closec(gp["id"])
    chk("조부모도 닫으면 터미널 카드의 부모 = null", ok(s) and D(getc(t["id"])[1]).get("parentId") is None, (s, b))


# ============================================================ 크기 주인·보는 중
def size_presence():
    A, B = E.A, E.B
    hx, hy = new_board(A, "size-x"), new_board(A, "size-y")
    t1, t2, t3 = Tab(A), Tab(A), Tab(A)
    E.tabs += [t1, t2, t3]
    t1.view(hx)
    t2.view(hy)  # 다른 탁자
    # t3 = TAB:VIEW를 안 보냄
    r = must_run(E.s_loop, {"hash": hx}, tab=t3)
    uid, cid = r["process"]["uid"], r["card"]["id"]

    def take(t, c=None):
        return (c or A).call("POST", f"/processes/size-owner/{uid}", tab=t.tab_id)[0]

    chk("다른 탁자를 보는 탭 = 크기 주인 가져오기 403", take(t2) == 403, take(t2))
    chk("TAB:VIEW를 안 보낸 탭 = 403", take(t3) == 403, take(t3))
    chk("그 카드가 놓인 탁자를 보는 탭 = 200", take(t1) == 200, take(t1))
    tb = Tab(B)
    E.tabs.append(tb)
    s_b = B.call("POST", f"/processes/size-owner/{uid}", tab=tb.tab_id)[0]
    chk("남의 계정(볼 수 없는 process)이 크기 주인 가져오기 = 거절", reject(s_b), s_b)

    def viewing():
        s, b = A.call("GET", f"/processes/{uid}/presence")
        tabs = [t for acc in (b if isinstance(b, list) else []) for ses in acc.get("sessions", []) for t in ses.get("tabs", []) if t.get("connected")]
        return s, tabs

    s, tabs = viewing()
    nv = sum(1 for t in tabs if t["viewing"])
    chk("presence = 200 · 탭별 viewing: 그 탁자를 보는 탭 하나만 true", s == 200 and nv == 1 and len(tabs) >= 4, (s, nv, len(tabs)))
    chk("presence: sizeOwner가 true인 탭은 크기 주인으로 가져간 탭 하나", sum(1 for t in tabs if t["sizeOwner"]) == 1, [t["sizeOwner"] for t in tabs])
    t2.view(hx)
    s, tabs = viewing()
    chk("다른 탭도 그 탁자를 보면 viewing이 둘", sum(1 for t in tabs if t["viewing"]) == 2, sum(1 for t in tabs if t["viewing"]))
    t1.view(hy)
    t2.view(hy)
    s, tabs = viewing()
    chk("모두 다른 탁자로 옮겨 보면 viewing이 하나도 없음", s == 200 and sum(1 for t in tabs if t["viewing"]) == 0, sum(1 for t in tabs if t["viewing"]))
    chk("다른 탁자로 옮겨 간 탭 = 크기 주인 가져오기 403", take(t1) == 403, "")
    t1.view(hx)
    chk("그 탁자로 돌아온 탭 = 200", take(t1) == 200, "")
    E.sql(f"INSERT INTO card_hides (card_id, user_id) VALUES ({cid}, {A.uid})")  # 내가 치웠으면 보는 중이 아님
    s, tabs = viewing()
    chk("내가 치운 카드면 그 탁자를 봐도 viewing이 아님", s == 200 and sum(1 for t in tabs if t["viewing"]) == 0, sum(1 for t in tabs if t["viewing"]))
    chk("내가 치운 카드면 크기 주인 가져오기 = 403", take(t1) == 403, "")
    showc(cid)
    s, tabs = viewing()
    chk("다시 보기 뒤에는 다시 viewing · 크기 주인 가져오기 200", sum(1 for t in tabs if t["viewing"]) >= 1 and take(t1) == 200, sum(1 for t in tabs if t["viewing"]))
    E.sql(f"DELETE FROM cards WHERE id = {cid}")  # 카드가 없으면 어느 탭도 보는 중이 아님
    s, tabs = viewing()
    chk("카드가 없으면(행 삭제) 어느 탭도 viewing이 아님", s == 200 and sum(1 for t in tabs if t["viewing"]) == 0, sum(1 for t in tabs if t["viewing"]))
    chk("카드가 없으면 크기 주인 가져오기 = 403", take(t1) == 403, "")
    kill(uid)  # 고아 안전망이 다시 붙이지 않게 종료 요청


# ============================================================ 실행 목록
def runs_list():
    A = E.A
    h = new_board(A, "runs")
    live = must_run(E.s_loop, {"hash": h})
    fin = must_run(E.s_quick, {"hash": h})
    wait_done(fin["process"]["uid"])
    for path, label in ((f"/nodes/{E.dev}/runs", "폴더"), (f"/nodes/{E.dev}/runs?deep=1", "?deep=1"), ("/nodes/0/runs?deep=1", "루트 ?deep=1")):
        s, rows = A.call("GET", path)
        by = {r["uid"]: r for r in rows} if isinstance(rows, list) else {}
        lv, fn = by.get(live["process"]["uid"], {}), by.get(fin["process"]["uid"], {})
        chk(f"실행 목록({label}): 살아 있는 process에 cardId·boardHash·hidden(false)", s == 200 and lv.get("cardId") == live["card"]["id"] and lv.get("boardHash") == h and not lv.get("hidden"), (s, lv))
        chk(f"실행 목록({label}): 끝났어도 카드가 있으면 목록에 남음(COMPLETED)", fn.get("status") == "COMPLETED" and fn.get("cardId") == fin["card"]["id"] and fn.get("boardHash") == h, fn)
    closec(fin["card"]["id"])
    for path, label in ((f"/nodes/{E.dev}/runs", "폴더"), (f"/nodes/{E.dev}/runs?deep=1", "?deep=1")):
        s, rows = A.call("GET", path)
        uids = {r["uid"] for r in rows} if isinstance(rows, list) else set()
        chk(f"실행 목록({label}): 카드를 닫으면 끝난 process는 목록에서 빠짐 · 살아 있는 것은 그대로", fin["process"]["uid"] not in uids and live["process"]["uid"] in uids, (s, sorted(uids)))
    # 살아 있는데 카드가 없는 process = cardId·boardHash null(고아 안전망이 붙이기 전)
    nc = must_run(E.s_trap, {"hash": h})
    E.sql(f"DELETE FROM cards WHERE id = {nc['card']['id']}")
    s, rows = A.call("GET", f"/nodes/{E.dev}/runs")
    row = next((r for r in rows if r["uid"] == nc["process"]["uid"]), {}) if isinstance(rows, list) else {}
    chk("실행 목록: 살아 있는데 카드가 없는 process = cardId·boardHash null", bool(row) and row.get("cardId") is None and row.get("boardHash") is None, row)
    kill(nc["process"]["uid"])  # 고아 안전망이 다시 붙이지 않게 종료 요청
    runs_terminating = next((r for r in A.call("GET", f"/nodes/{E.dev}/runs")[1] if r["uid"] == nc["process"]["uid"]), {})
    chk("종료 요청된 process = 목록에 terminating", runs_terminating.get("terminating") is True, runs_terminating)


# ============================================================ 탁자 지우기
def board_delete():
    A = E.A
    dflt = default_board()
    hb = new_board(A, "to-delete")
    P = must_open(hb, kind="folder", at={"x": 8000, "y": 8000})
    live1 = must_run(E.s_loop, {"hash": hb, "parentId": P["id"]})
    live2 = must_run(E.s_trap, {"hash": hb})
    kill(live2["process"]["uid"])  # 종료 요청됐지만 아직 실행 중인 것도 살아 있는 process
    fin = must_run(E.s_quick, {"hash": hb})
    wait_done(fin["process"]["uid"])
    lv1 = D(getc(live1["card"]["id"])[1])
    lv2 = D(getc(live2["card"]["id"])[1])
    pid1 = prow(live1["process"]["uid"])["pid"]
    before = cards_of(A, dflt["hash"])
    t_def = view_tab(A, dflt["hash"])
    mark = t_def.mark()
    s, _ = A.call("DELETE", f"/boards/{hb}")
    time.sleep(0.6)
    chk("탁자 지우기 = 200 · 지운 탁자 읽기 404", s == 200 and A.call("GET", f"/boards/{hb}")[0] == 404, s)
    n1, n2 = D(getc(live1["card"]["id"])[1]), D(getc(live2["card"]["id"])[1])
    chk("살아 있는 process의 카드 = 기본 탁자로 옮겨짐(boardId 바뀜)", n1.get("boardId") == dflt["id"] and n2.get("boardId") == dflt["id"], (n1.get("boardId"), n2.get("boardId"), dflt["id"]))
    chk("옮겨진 카드: 부모 null · rev + 1 · hidden false", n1.get("parentId") is None and n1.get("rev") == lv1["rev"] + 1 and n2.get("rev") == lv2["rev"] + 1 and n1.get("hidden") is False, (n1.get("parentId"), n1.get("rev"), lv1["rev"]))
    others = [rect(c) for c in before.values()]
    exp1 = ref_place(TERM, rect(next(c for c in before.values() if c["kind"] == "root")), None, others)
    exp2 = ref_place(TERM, rect(next(c for c in before.values() if c["kind"] == "root")), None, others + [(exp1[0], exp1[1], *TERM)])
    chk("옮겨진 카드 자리 = 기본 탁자 모아 보기 카드 주변(S1 자리 규칙, 먼저 열린 카드부터)", pos(n1) == exp1 and pos(n2) == exp2, (pos(n1), exp1, pos(n2), exp2))
    chk("옮겨진 카드는 맨 앞(z = 그 탁자 최대 + 1씩)", n1.get("z", 0) > max(c["z"] for c in before.values()) and n2.get("z", 0) > n1.get("z", 0), (n1.get("z"), n2.get("z")))
    chk("process는 그대로 실행 중 · OS 프로세스도 살아 있음", live_row(prow(live1["process"]["uid"])) and live_row(prow(live2["process"]["uid"])) and alive(pid1), (prow(live1["process"]["uid"]), pid1))
    chk("끝난 process의 카드는 탁자와 같이 사라짐(404) · process 행은 남음", getc(fin["card"]["id"])[0] == 404 and prow(fin["process"]["uid"]) is not None, "")
    fr = ids_in(t_def, mark, dflt["hash"])
    chk("기본 탁자를 보는 탭이 옮겨진 카드 id가 든 CARDS:CHANGE를 받음(by 없음)", union_ids(fr) == {live1["card"]["id"], live2["card"]["id"]} and all(not f.get("by") for f in fr), [(f.get("ids"), f.get("by")) for f in fr])
    chk("기본 탁자 읽기에 옮겨진 카드가 있음", live1["card"]["id"] in cards_of(A, dflt["hash"]), "")
    chk("기본 탁자는 못 지움(400)", reject(A.call("DELETE", f"/boards/{dflt['hash']}")[0]))
    # 프로세스가 없는 탁자는 그냥 지워짐 + 끝난 process만 있는 탁자
    h2 = new_board(A, "to-delete-2")
    f2 = must_run(E.s_quick, {"hash": h2})
    wait_done(f2["process"]["uid"])
    s, _ = A.call("DELETE", f"/boards/{h2}")
    chk("끝난 process 카드만 있는 탁자 지우기 = 200 · 카드 404 · 기본 탁자로 안 옮겨짐", s == 200 and getc(f2["card"]["id"])[0] == 404, s)


# ============================================================ 고아 안전망
def orphan_net():
    A = E.A
    dflt = default_board()
    t_def = view_tab(A, dflt["hash"])
    t_other = Tab(A)
    E.tabs.append(t_other)
    hx = new_board(A, "orphan-x")
    p1 = must_run(E.s_loop, {"hash": hx})
    p2 = must_run(E.s_trap, {"hash": hx})
    p3 = must_run(E.s_loop, {"hash": hx})
    kill(p2["process"]["uid"])  # 종료 요청된 것 = 다시 안 붙임
    for p in (p1, p2, p3):
        E.sql(f"DELETE FROM cards WHERE process_uid = '{p['process']['uid']}'")
    has = lambda uids: [c for c in cards_of(A, dflt["hash"]).values() if c.get("processUid") in uids]
    uids = {p["process"]["uid"] for p in (p1, p2, p3)}
    t0 = float(E.sql(f"SELECT EXTRACT(EPOCH FROM created_at) FROM processes WHERE uid = '{p1['process']['uid']}'"))
    grace = float(ORPHAN_GRACE.rstrip("s"))
    s, _ = A.call("GET", "/boards")
    inside = time.time() - t0 < grace - 0.5
    chk(f"유예({ORPHAN_GRACE}) 안에 GET /boards = 카드가 아직 안 생김", inside and not has(uids), (round(time.time() - t0, 1), [c["processUid"][:6] for c in has(uids)]))
    before = {c["id"]: c for c in board_of(A, dflt["hash"])["cards"]}
    wait_until(lambda: False, max(0.0, t0 + grace + 0.8 - time.time()))
    mark = t_def.mark()
    s, lst = A.call("GET", "/boards")
    time.sleep(0.6)
    mine = has({p1["process"]["uid"], p3["process"]["uid"]})
    c1 = next((c for c in mine if c["processUid"] == p1["process"]["uid"]), {})
    root = next(c for c in before.values() if c["kind"] == "root")
    exp1 = ref_place(TERM, rect(root), None, [rect(c) for c in before.values()])
    chk("유예가 지난 뒤 GET /boards = 살아 있는 process의 카드가 기본 탁자에 다시 생김", s == 200 and bool(c1) and c1["boardId"] == dflt["id"], (s, [c["processUid"][:6] for c in mine]))
    chk("다시 생긴 카드: 부모 null · 모아 보기 카드 주변 자리 · 720x450 · hidden false", bool(c1) and c1.get("parentId") is None and pos(c1) == exp1 and term_ok(c1, p1["process"]["uid"], dflt["id"]), (pos(c1) if c1 else None, exp1))
    fr = ids_in(t_def, mark, dflt["hash"])
    chk("그 기본 탁자를 보는 탭이 새 카드 id가 든 CARDS:CHANGE를 받음(by 없음)", bool(c1) and c1["id"] in union_ids(fr) and all(not f.get("by") for f in fr), [(f.get("ids"), f.get("by")) for f in fr])
    chk("그 탁자를 안 보는 탭은 못 받음", not t_other.since(0, "CARDS:CHANGE") or all(f.get("hash") != dflt["hash"] for f in t_other.since(0, "CARDS:CHANGE")), "")
    c3 = next((c for c in mine if c["processUid"] == p3["process"]["uid"]), None)
    chk("GET /boards 한 번에 카드 없는 살아 있는 process가 모두 다시 붙음(둘)", bool(c3), [c["processUid"][:6] for c in mine])
    chk("종료 요청된 process는 카드가 다시 안 생김", not has({p2["process"]["uid"]}), "")
    # 두 번 불러도 카드는 하나, GET /boards/:hash도 같음
    A.call("GET", "/boards")
    board_of(A, dflt["hash"])
    time.sleep(0.3)
    n = E.sql(f"SELECT count(*) FROM cards WHERE process_uid IN ('{p1['process']['uid']}', '{p3['process']['uid']}')")
    chk("두 번 이상 불러도(GET /boards · GET /boards/:hash) process마다 카드는 하나", n == "2", n)
    # GET /boards/:hash로도 붙는다
    p4 = must_run(E.s_loop, {"hash": hx})
    E.sql(f"DELETE FROM cards WHERE process_uid = '{p4['process']['uid']}'")
    t0 = float(E.sql(f"SELECT EXTRACT(EPOCH FROM created_at) FROM processes WHERE uid = '{p4['process']['uid']}'"))
    wait_until(lambda: False, max(0.0, t0 + grace + 0.8 - time.time()))
    cs = cards_of(A, dflt["hash"])
    chk("유예가 지난 뒤 GET /boards/:hash도 같음 — 응답에 카드가 있음", any(c.get("processUid") == p4["process"]["uid"] for c in cs.values()), "")
    for p in (p1, p3, p4):
        kill(p["process"]["uid"])


# ============================================================ 종료
def kill_flow():
    A = E.A
    h = new_board(A, "kill")
    tab = view_tab(A, h)
    k1 = must_run(E.s_trap, {"hash": h})  # 종료 요청 -> 카드 닫기 -> 10초 뒤 주기 검사가 강제 종료
    k2 = must_run(E.s_trap, {"hash": h})  # 카드를 안 닫음 -> 13초가 지나도 살아 있음 -> 두 번째 종료(force)
    k3 = must_run(E.s_trap, {"hash": h})  # 종료 요청 뒤 11초 기다렸다 닫기 -> 닫자마자 강제 종료
    k4 = must_run(E.s_loop, {"hash": h})  # SIGTERM에 끝나는 스크립트 -> 143, 카드는 남음
    k5 = must_run(E.s_trap, {"hash": h})  # 카드가 있지만 내가 치움(DB) -> 요청 10초 뒤 강제 종료
    ks = [k1, k2, k3, k4, k5]
    t0 = time.time()
    for k in ks:
        s, b = kill(k["process"]["uid"])
        k["t"] = time.time()
        assert s == 200, (s, b)
    uid = [k["process"]["uid"] for k in ks]
    cid = [k["card"]["id"] for k in ks]
    E.sql(f"INSERT INTO card_hides (card_id, user_id) VALUES ({k5['card']['id']}, {A.uid})")
    chk("전제: 카드를 치운(hidden) trap process의 카드는 카드로 남아 있음", D(getc(k5['card']['id'])[1]).get("hidden") is True, getc(k5['card']['id'])[1])
    chk("종료 요청 응답: terminating true · forced false(force:false)", D(b).get("terminating") is True and not D(b).get("forced"), b)
    r4 = wait_done(uid[3], 5)
    chk("plain 스크립트: 종료 요청(SIGTERM) = 143으로 끝남 · FAILED · forced 아님", bool(r4) and r4["status"] == "FAILED" and r4["exit"] == "143" and not r4["forced"], r4)
    chk("plain 스크립트: 끝난 카드는 남아 있음(hidden false)", getc(cid[3])[0] == 200 and D(getc(cid[3])[1]).get("hidden") is False, "")
    time.sleep(max(0.0, k1["t"] + 1 - time.time()))
    s, b = closec(cid[0], tab=tab.tab_id)
    chk("trap 스크립트: 종료 요청 뒤 카드 닫기 = 200 · 카드 JSON hidden true(끝날 때까지 남김)", s == 200 and D(b).get("id") == cid[0] and D(b).get("hidden") is True, (s, b))
    time.sleep(max(0.0, k1["t"] + 8 - time.time()))
    r1, r2, r3, r5 = prow(uid[0]), prow(uid[1]), prow(uid[2]), prow(uid[4])
    chk("종료 요청 8초 뒤에도 trap 스크립트 넷 다 아직 살아 있음(유예 10초)", all(live_row(r) and not r["forced"] for r in (r1, r2, r3, r5)), (r1, r2, r3, r5))
    time.sleep(max(0.0, k3["t"] + 11.2 - time.time()))
    tc = time.time()
    r3 = prow(uid[2])
    chk("종료 요청 11초 뒤에도 카드가 있으면(주인이 봄) 안 죽음", live_row(r3) and not r3["forced"], r3)
    closec(cid[2], tab=tab.tab_id)
    d3 = wait_until(lambda: (lambda r: r if r and not live_row(r) else None)(prow(uid[2])), 4, 0.1)
    el = time.time() - tc
    chk("유예(10초)가 지난 뒤 닫기 = 닫자마자 강제 종료(2초 안): FAILED · 137 · forced", bool(d3) and el <= 2.0 and d3["status"] == "FAILED" and d3["exit"] == "137" and d3["forced"], (round(el, 2), d3))
    time.sleep(max(0.0, k1["t"] + 13.5 - time.time()))
    r1, r2 = prow(uid[0]), prow(uid[1])
    chk("카드를 닫은 trap 스크립트: 요청 10초 뒤 주기 검사에서 강제 종료(FAILED · 137 · forced)", bool(r1) and r1["status"] == "FAILED" and r1["exit"] == "137" and r1["forced"], r1)
    r5 = prow(uid[4])
    chk("카드를 내가 치운(조작 이상이 모두 치움) trap 스크립트: 요청 10초 뒤 강제 종료(FAILED · 137 · forced)", bool(r5) and r5["status"] == "FAILED" and r5["exit"] == "137" and r5["forced"], r5)
    gone = wait_until(lambda: all(getc(c)[0] == 404 for c in (cid[0], cid[2], k5["card"]["id"])) or None, 3, 0.1)
    chk("치운 채 끝난 카드 셋(닫기 둘 · 치움 기록 하나)은 끝나면 지워짐(GET 404)", bool(gone), [getc(c)[0] for c in (cid[0], cid[2], k5["card"]["id"])])
    fin = float(E.sql(f"SELECT EXTRACT(EPOCH FROM finished_at - kill_requested_at) FROM processes WHERE uid = '{uid[0]}'") or 0)
    chk("그 강제 종료는 종료 요청 10초 이후에(9.5~13.5초)", 9.5 <= fin <= 13.5, f"{fin:.1f}초")
    chk("카드를 안 닫은 trap 스크립트: 13초가 지나도 살아 있음(주인이 아직 봄) · terminating true", live_row(r2) and not r2["forced"] and r2["requested"], r2)
    s, b = kill(uid[1], force=True)
    d2 = wait_done(uid[1], 5)
    chk("두 번째 종료(force:true) = 200 · 137로 끝남 · forced", s == 200 and D(b).get("forced") is True and bool(d2) and d2["status"] == "FAILED" and d2["exit"] == "137" and d2["forced"], (s, d2))
    chk("카드를 안 닫은 쪽의 카드는 남아 있음(끝난 카드)", getc(cid[1])[0] == 200, "")
    chk("끝난 process를 또 종료 요청 = 404", kill(uid[1])[0] == 404, "")
    skip("보기 사본·영상 위치 정리(이미지·영상 카드가 가리키지 않는 사본 지우기)", "주기 1시간(줄일 수 없음) — 지시문대로 건너뜀")
    skip("강제 종료 ①에서 다른 사람(조작 이상)이 카드를 보는 경우", "볼 수 있는 사람이 여럿인 탁자는 S4(구역·방문자) 전이라 만들 수 없음 — S2는 주인만 셈")


# ============================================================ 동시
def race_exec8():
    A = E.A
    h = new_board(A, "race-exec8")
    P = must_open(h, kind="folder", at={"x": 300000, "y": 300000})
    before = cards_of(A, h)
    zmax = max(c["z"] for c in before.values())
    res = run_threads([lambda: run(E.s_loop, {"hash": h, "parentId": P["id"]}) for _ in range(8)])
    codes = codes_of(res)
    cs = [D(D(r[1]).get("card")) for r in res if isinstance(r, tuple) and r[0] == 200]
    ps = [D(D(r[1]).get("process")) for r in res if isinstance(r, tuple) and r[0] == 200]
    chk("같은 부모로 동시에 실행 8번: 전부 200(5xx 없음)", len(cs) == 8, codes)
    chk("카드 8장 자리가 전부 다름", len({pos(c) for c in cs}) == 8, sorted(pos(c) for c in cs))
    chk("z 8개가 전부 다르고 빈틈 없이 이어짐(기존 최대 + 1 ~ + 8)", sorted(c["z"] for c in cs) == list(range(zmax + 1, zmax + 9)), sorted(c["z"] for c in cs))
    others = [rect(c) for c in before.values()]
    expect = []
    for _ in range(8):
        p = ref_place(TERM, rect(P), None, others)
        expect.append(p)
        others.append((p[0], p[1], *TERM))
    chk("8장의 자리 집합 = 하나씩 차례로 실행했을 때와 같음(S1 자리 규칙)", sorted(pos(c) for c in cs) == sorted(expect), (sorted(pos(c) for c in cs)[:3], sorted(expect)[:3]))
    n = E.sql(f"SELECT count(*), count(DISTINCT process_uid) FROM cards WHERE board_id = {P['boardId']} AND kind = 'terminal'")
    chk("process마다 카드 하나(DB: 터미널 카드 8장 · process_uid 8개)", n == "8|8", n)
    chk("응답의 process uid 8개가 서로 다르고 카드의 processUid와 짝이 맞음", len({p.get("uid") for p in ps}) == 8 and {c.get("processUid") for c in cs} == {p.get("uid") for p in ps}, "")
    chk("카드가 놓인 탁자의 카드 전부 부모 = P(닫히지 않음)", all(c.get("parentId") == P["id"] for c in cs), "")


def race_exec_vs_close_parent():
    A = E.A
    first, bad, errors = 0, [], []
    for i in range(RACE_ROUNDS):
        h = new_board(A, f"race-close-parent-{i}")
        GP = must_open(h, kind="folder", at={"x": 100000, "y": 100000})
        P = must_open(h, kind="folder", parentId=GP["id"], at={"x": 200000, "y": 200000})
        r = staggered([lambda: run(E.s_loop, {"hash": h, "parentId": P["id"]}), lambda: closec(P["id"])], skew())
        (se, be), (sc, bc) = [(x[0], x[1]) if isinstance(x, tuple) and isinstance(x[0], int) else (-1, x) for x in r]
        if se != 200 or sc != 200:
            errors.append((i, se, sc))
            continue
        card = D(D(be).get("card"))
        final = D(getc(card.get("id"))[1])
        ex_a, ex_b = (200000 + FOLDER[0] + GAP, 200000), (ROOT[0] + GAP, 0)  # 부모가 있던 자리 오른쪽 / 모아 보기 카드 오른쪽(부모가 요청 전에 이미 닫힘)
        par = final.get("parentId")
        if par == GP["id"]:
            first += 1
        if par not in (GP["id"], None) or par == P["id"] or (par == GP["id"] and pos(final) != ex_a) or (par is None and pos(final) not in (ex_a, ex_b)):
            bad.append((i, "parentId", par, "자리", pos(final), "기대", ex_a))
        if getc(P["id"])[0] != 404:
            bad.append((i, "닫은 부모가 남아 있음"))
        retire(h, card.get("processUid"))
    chk(f"실행 대 부모 카드 닫기 동시 {RACE_ROUNDS}번: 실행 200 · 닫기 200 · 5xx 없음", not errors, errors[:3])
    chk("터미널 카드의 부모 = 조부모(열린 뒤 닫혀 올라감) 또는 null — 닫은 카드 id가 안 남고, 자리는 부모가 있던 자리(또는 이미 닫혔으면 모아 보기 카드) 기준", not bad, bad[:3])
    note(f"실행-부모 닫기 경합 {RACE_ROUNDS}번(시작을 실행 시간 {exec_latency() * 1000:.0f}ms 안팎에서 어긋나게 함) 중 카드가 먼저 열려 부모가 조부모로 올라감 {first}번 · 부모가 먼저 닫혀 부모 null {RACE_ROUNDS - first - len(errors)}번")


def _pair(f, g):
    r = run_threads([f, g])
    return [(x[0], x[1]) if isinstance(x, tuple) and isinstance(x[0], int) else (-1, x) for x in r]


def race_exec_vs_board_delete():
    A = E.A
    dflt = default_board()
    recs, errors, n_moved = [], [], 0
    for i in range(RACE_ROUNDS):
        hb = new_board(A, f"race-board-{i}")
        n0 = nproc()
        r = staggered([lambda: run(E.s_loop, {"hash": hb}), lambda: A.call("DELETE", f"/boards/{hb}")], skew())
        (se, be), (sd, bd) = [(x[0], x[1]) if isinstance(x, tuple) and isinstance(x[0], int) else (-1, x) for x in r]
        n1 = nproc()
        if se not in (200, 404) or sd != 200:
            errors.append((i, se, sd))
            continue
        if se == 404:
            if n1 != n0:
                errors.append((i, "실행 404인데 process가 생김", n1 - n0))
            continue
        uid, cid = D(D(be).get("process")).get("uid"), D(D(be).get("card")).get("id")
        final = D(getc(cid)[1])
        n_moved += 1
        recs.append((i, uid, cid, final))
        if n1 - n0 != 1 or final.get("boardId") != dflt["id"] or final.get("parentId") is not None or not live_row(prow(uid)):
            errors.append((i, "기본 탁자에 카드가 없음", final.get("boardId"), "기본", dflt["id"], n1 - n0))
        if E.sql(f"SELECT count(*) FROM cards WHERE process_uid = '{uid}'") != "1":
            errors.append((i, "process마다 카드 하나가 아님"))
    for _, uid, _, _ in recs:
        kill(uid)  # 기본 탁자로 옮겨진 살아 있는 process를 정리
    chk(f"실행 대 탁자 지우기 동시 {RACE_ROUNDS}번: 실행은 200·404만 · 지우기 200 · 5xx 없음", not [e for e in errors if len(e) == 3 and isinstance(e[1], int)], [e for e in errors if len(e) == 3 and isinstance(e[1], int)][:3])
    chk("실행이 200이면 살아 있는 process의 카드가 기본 탁자에 있음(부모 null · 카드 하나) — 카드 없는 살아 있는 process 없음", not [e for e in errors if not (len(e) == 3 and isinstance(e[1], int))], [e for e in errors if not (len(e) == 3 and isinstance(e[1], int))][:3])
    note(f"실행-탁자 지우기 경합 {RACE_ROUNDS}번 중 실행이 200으로 카드가 기본 탁자에 남은 {n_moved}번 · 탁자가 먼저 지워져 실행 404 {RACE_ROUNDS - n_moved - len(errors)}번")


def race_close_vs_show():
    A = E.A
    h = new_board(A, "race-close-show")
    cs = []
    for i in range(RACE_ROUNDS):
        r = must_run(E.s_quick, {"hash": h, "at": {"x": 300000 + i * 800, "y": 0}})
        cs.append(r)
    for r in cs:
        wait_done(r["process"]["uid"])
    bad, codes = [], []
    first = 0
    for r in cs:
        cid = r["card"]["id"]
        (sc, bc), (ss, bs) = _pair(lambda: closec(cid), lambda: showc(cid))
        codes.append((sc, ss))
        if sc != 200 or ss not in (200, 404) or getc(cid)[0] != 404:
            bad.append((cid, sc, ss, getc(cid)[0]))
        if ss == 200:
            first += 1
    chk(f"닫기 대 다시 보기 동시 {RACE_ROUNDS}번: 5xx 없음 · 닫기 200 · 다시 보기 200 또는 404 · 끝난 뒤 카드 404", not bad, bad[:3])
    note(f"닫기-다시 보기 경합 {RACE_ROUNDS}번 중 다시 보기가 먼저(200) {first}번 · 닫기가 먼저(404) {RACE_ROUNDS - first}번")


def race_orphan_vs_exec():
    A = E.A
    dflt = default_board()
    bad, errors = [], []
    for i in range(RACE_ROUNDS):
        h = new_board(A, f"race-orphan-{i}")
        P = must_open(h, kind="folder", at={"x": 5000, "y": 5000})
        fns = [lambda: run(E.s_loop, {"hash": h, "parentId": P["id"]})] + [lambda: A.call("GET", "/boards") for _ in range(5)] + [lambda: A.call("GET", f"/boards/{dflt['hash']}") for _ in range(3)]
        res = staggered(fns, [0] + sorted(RNG.uniform(0, 1.2 * exec_latency()) for _ in range(8)))
        codes = codes_of(res)
        if codes[0] != 200 or any(c != 200 for c in codes[1:]):
            errors.append((i, codes))
            continue
        card = D(D(res[0][1]).get("card"))
        final = D(getc(card.get("id"))[1])
        n = E.sql(f"SELECT count(*) FROM cards WHERE process_uid = '{card.get('processUid')}'")
        if final.get("boardId") != P["boardId"] or final.get("parentId") != P["id"] or pos(final) != (5512, 5000) or n != "1":
            bad.append((i, "기본 탁자로 샘", final.get("boardId"), "실행한 탁자", P["boardId"], pos(final), n))
        retire(h, card.get("processUid"))
    chk(f"고아 안전망 대 실행: 실행 직후 GET /boards·GET /boards/:hash를 동시에 {RACE_ROUNDS}번: 전부 200(5xx 없음)", not errors, errors[:3])
    chk("그때 카드가 실행한 탁자·부모 자리(부모 오른쪽 (5512, 5000))에 있음 — 기본 탁자로 새지 않음 · 카드는 하나", not bad, bad[:3])


# ============================================================ 자동 삭제(따로 띄운 supervisor) + 미등록 process 가져오기
def unregistered_uids(env):
    s, b = env.A.call("GET", f"/workers/{env.main}/{env.sub()}/unregistered?folderId={env.dev}")
    return [x["uid"] for x in b] if s == 200 and isinstance(b, list) else None


def adopt_unregistered(env):
    A = env.A
    h = new_board(A, "adopt", env=env)
    r = must_run(env.s_loop, {"hash": h}, env=env)
    uid = r["process"]["uid"]
    pid = prow(uid, env)["pid"]
    env.stop_worker()
    # DB에서 그 process 행을 지워 "이 supervisor가 모르는 process"로 만든다(supervisor를 옮긴 상황과 같음). 카드는 FK로 같이 지워짐
    env.sql(f"DELETE FROM processes WHERE uid = '{uid}'")
    env.start_worker()
    un = wait_until(lambda: (lambda u: u if u and uid in u else None)(unregistered_uids(env)), 10)
    chk("미등록 process 목록에 uid가 보임(worker만 아는 process) · OS 프로세스는 살아 있음", bool(un) and alive(pid), (unregistered_uids(env), alive(pid)))
    path = f"/workers/{env.main}/{env.sub()}/unregistered/{uid}/adopt"
    s, b = A.call("POST", path, {"folderId": env.dev, "place": {"hash": h, "at": {"x": 40000, "y": 40000}}}, tab=env.T0.tab_id)
    b = D(b)
    card, proc = D(b.get("card")), D(b.get("process"))
    chk("미등록 process 가져오기(adopt) = 200 · {process, card}", s == 200 and set(b) == {"process", "card"}, (s, list(b)))
    chk("가져온 카드: 터미널 카드 · processUid = 가져온 uid · place.at 자리 · 그 탁자", term_ok(card, uid) and pos(card) == (40000, 40000), (card, uid))
    chk("가져온 process: 실행 중으로 등록됨 · OS 프로세스는 그대로", proc.get("uid") == uid and live_row(prow(uid, env)) and alive(pid), (proc.get("status"), prow(uid, env)))
    chk("가져온 뒤 미등록 목록에서 빠짐 · 또 가져오기 = 404", uid not in (unregistered_uids(env) or []) and A.call("POST", path, {"folderId": env.dev}, tab=env.T0.tab_id)[0] == 404, "")
    s, g = getc(card.get("id"), env=env)
    chk("가져온 카드를 GET /cards/:id로 읽을 수 있음", s == 200 and D(g).get("processUid") == uid, s)


def purge_flow(env):
    A = env.A
    h = new_board(A, "purge", env=env)
    t = view_tab(A, h, env=env)
    p1 = must_run(env.s_quick, {"hash": h, "at": {"x": 1000, "y": 0}}, env=env)  # 끝남 + 카드 남김
    p2 = must_run(env.s_quick, {"hash": h, "at": {"x": 3000, "y": 0}}, env=env)  # 끝남 + 카드 닫음
    p3 = must_run(env.s_loop, {"hash": h, "at": {"x": 5000, "y": 0}}, env=env)  # 살아 있음
    u1, u2, u3 = (p["process"]["uid"] for p in (p1, p2, p3))
    d1, d2 = wait_done(u1, 10, env), wait_done(u2, 10, env)
    chk("전제: 바로 끝나는 두 process가 끝남", bool(d1) and bool(d2), (d1, d2))
    fin = float(env.sql(f"SELECT EXTRACT(EPOCH FROM finished_at) FROM processes WHERE uid = '{u1}'"))
    s, b = closec(p2["card"]["id"], env=env)
    chk("전제: 끝난 process의 카드를 닫음 = 200(카드 삭제)", s == 200, (s, b))
    mark = t.mark()
    time.sleep(max(0.0, fin + PURGE_BARE + 2.5 - time.time()))
    gone2, has1, has3 = lookup(u2, env=env), lookup(u1, env=env), lookup(u3, env=env)
    chk(f"카드를 닫은 끝난 process: 카드 없는 쪽 기간({PURGE_BARE}초)이 지나 사라짐(lookup에서 빠짐)", gone2 == [], gone2)
    chk(f"카드가 남은 끝난 process: 카드 없는 쪽 기간({PURGE_BARE}초)이 지나도 남음 · 카드도 그대로", bool(has1) and getc(p1["card"]["id"], env=env)[0] == 200, (has1, getc(p1["card"]["id"], env=env)[0]))
    chk("살아 있는 process는 안 지워짐", bool(has3) and live_row(prow(u3, env)), has3)
    time.sleep(max(0.0, fin + PURGE_CARD + 2.5 - time.time()))
    chk(f"카드가 남은 끝난 process: 카드 쪽 기간({PURGE_CARD}초)이 지나면 process가 사라짐(lookup에서 빠짐)", lookup(u1, env=env) == [], lookup(u1, env=env))
    chk("그때 카드(404)도 같이 사라짐", getc(p1["card"]["id"], env=env)[0] == 404, getc(p1["card"]["id"], env=env)[0])
    fr = ids_in(t, mark, h)
    chk("그 탁자를 보는 탭이 사라진 카드 id가 든 CARDS:CHANGE를 받음(by 없음)", p1["card"]["id"] in union_ids(fr) and all(not f.get("by") for f in fr), [(f.get("ids"), f.get("by")) for f in fr])
    chk("자동 삭제 뒤에도 살아 있는 process는 그대로(process·카드)", live_row(prow(u3, env)) and getc(p3["card"]["id"], env=env)[0] == 200, prow(u3, env))
    chk("process 행이 DB에서도 사라짐(u1·u2)", env.sql(f"SELECT count(*) FROM processes WHERE uid IN ('{u1}', '{u2}')") == "0", "")


# ============================================================
GROUPS = [
    ("exec", "실행 -> 카드", [exec_first_default, exec_basic, exec_errors]),
    ("close", "닫기", [close_states, close_hidden_state, close_terminal_card]),
    ("size", "크기 주인·보는 중", [size_presence]),
    ("runs", "실행 목록", [runs_list]),
    ("board", "탁자 지우기", [board_delete]),
    ("orphan", "고아 안전망", [orphan_net]),
    ("kill", "종료", [kill_flow]),
    ("race", "동시", [race_exec8, race_exec_vs_close_parent, race_exec_vs_board_delete, race_close_vs_show, race_orphan_vs_exec]),
]


def run_group(title, fns):
    GROUP[0] = title
    print(f"\n[{title}]", flush=True)
    for fn in fns:
        try:
            fn()
        except Exception as e:
            tb = traceback.extract_tb(e.__traceback__)[-1]
            chk(f"{fn.__name__} 실행 중 예외", False, f"{e!r} (줄 {tb.lineno})")


def print_table():
    print("\n===== 결과 =====")
    titles = list(dict.fromkeys(r[0] for r in RESULTS))
    print("| 묶음 | 항목 | 통과 | 실패 | 건너뜀 | 약속 밖(항목 중) |\n|---|---|---|---|---|---|")
    tot = [0, 0, 0, 0, 0]
    for t in titles:
        rs = [r for r in RESULTS if r[0] == t]
        row = [len(rs), sum(r[2] == "PASS" for r in rs), sum(r[2] == "FAIL" for r in rs), sum(r[2] == "SKIP" for r in rs), sum(r[4] for r in rs)]
        tot = [a + b for a, b in zip(tot, row)]
        print(f"| {t} | " + " | ".join(map(str, row)) + " |")
    print("| 합계 | " + " | ".join(map(str, tot)) + " |")
    bad = [r for r in RESULTS if r[2] == "FAIL"]
    if bad:
        print("\n----- 실패 -----")
        for g, n, _, d, ex in bad:
            print(f"[{g}] {n}{'  (약속 밖)' if ex else ''}\n      {d[:400]}")
    if NOTES:
        print("\n----- NOTE(약속에 없는 동작·관찰) -----")
        for g, t in NOTES:
            print(f"[{g}] {t}")
    sk = [r for r in RESULTS if r[2] == "SKIP"]
    if sk:
        print("\n----- 건너뜀 -----")
        for g, n, _, d, _ in sk:
            print(f"[{g}] {n} -- {d}")


def main():
    for port in (E.port, E2.port):
        if subprocess.run(["ss", "-ltn", f"sport = :{port}"], capture_output=True, text=True).stdout.count("LISTEN"):
            sys.exit(f"{port} 사용 중")
    t0 = time.time()
    want_purge = not ONLY or "purge" in ONLY
    try:
        build()
        E.prepare()
        E.start_supervisor()
        E.setup()
        E.start_worker()
        for key, title, fns in GROUPS:
            if ONLY and key not in ONLY:
                continue
            run_group(title, fns)
        if want_purge:
            E2.prepare()
            E2.start_supervisor()
            E2.setup()
            E2.start_worker()
            run_group("실행 -> 카드", [lambda: adopt_unregistered(E2)])
            run_group("자동 삭제", [lambda: purge_flow(E2)])
        GROUP[0] = "전체"
        print("\n[전체]", flush=True)
        chk("시험 내내 서버 오류(5xx) 응답이 한 번도 없었음", not SERVER_ERRORS, SERVER_ERRORS[:5])
        print_table()
        for env in (E, E2):
            try:
                lines = [l for l in Path(env.log).read_text(errors="replace").splitlines() if "panic" in l.lower()]
            except OSError:
                lines = []
            if lines:
                print(f"\n----- supervisor 로그({env.tag}, panic 줄, 마지막 12) -----")
                print("\n".join(l[:240] for l in lines[-12:]))
        print(f"\n걸린 시간 {time.time() - t0:.0f}초")
    finally:
        for env in (E, E2):
            if env.proc or env.worker or env.A:
                env.cleanup()
                print(f"정리({env.tag}): 남은 프로세스 {env.leftovers()}개", flush=True)
            else:
                shutil.rmtree(env.work, ignore_errors=True)
        if BIN_DIR[0] and not os.environ.get("KEEP"):
            shutil.rmtree(BIN_DIR[0], ignore_errors=True)
    sys.exit(1 if any(r[2] == "FAIL" for r in RESULTS) else 0)


if __name__ == "__main__":
    main()
