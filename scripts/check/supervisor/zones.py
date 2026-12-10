#!/usr/bin/env python3
# supervisor 구역·방문자·판정(S3) 확인 — 약속 문서(obsidian-vault/REF-react-rework-s3.md)대로 도는지, 막혀야 할 것이 막히는지(새는 곳이 없는지).
# 임시 DB·supervisor 5051(·시험용 worker)을 직접 띄워 항목별 PASS/FAIL을 낸다
# 실행: python3 scripts/check/supervisor/zones.py   (필요: docker postgres15, python websockets, go)
# 환경변수: ONLY=api,cards,read,perm,root,open,signal,name,snap,move,swap,fling,area,race,device,proc(골라 실행)
#          worker 없이 도는 묶음 = api · cards · read · root · open · signal · name · snap · move · swap / worker가 필요한 묶음 = device · proc · fling·area(터미널 항목),
#          그리고 perm(실행·종료 줄)·race(사람 빼기 대 실행)는 그 항목을 만날 때만 worker를 띄움(go build ./cmd/worker + 시험용 worker 한 개)
#          SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀 — 변이 빌드로 시험이 결함을 잡는지 볼 때도 씀) KEEP=1(작업 폴더 남김) RACE_ROUNDS=20(동시 묶음 반복 수)
# 기준 = 약속 문서(REF-react-rework-s3.md·wants.md·s1·s2 · snap 묶음 = f5.md "S5(서버 보강) 약속" · fling 묶음 = REF-fling.md · area 묶음 = REF-fling-area.md "API"). 값(크기·한계·칸 식)은 서버 상수를 읽지 않고 이 파일에 직접 적었다.
# 문서에 없는 동작은 "(약속 밖)" 표시 + 끝의 NOTE로 따로 모은다. 막혀야 할 것이 되면 항목 이름에 [새는 곳]을 붙여 실패로 센다
# 계정: A = 탁자 주인 · B = 구역의 보기(10) · C = 조작(20) · D = 편집(30) · X = 어느 구역에도 없는 사람
import base64, contextlib, http.cookiejar, itertools, json, math, os, random, re, shutil, signal, subprocess, sys, tempfile, threading, time, traceback, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from types import SimpleNamespace

from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

CORE = Path(__file__).resolve().parents[3] / "apps" / "core"
PORT = 5051
BASE = f"http://127.0.0.1:{PORT}"
API = BASE + "/api"
DB = "nexus_zoneschk_tmp"
PW = "pw-1234-check"
UA = "zoneschk/1.0"
MAIN = "zoneschk-dev"
ONLY = [s for s in os.environ.get("ONLY", "").split(",") if s]
RACE_ROUNDS = int(os.environ.get("RACE_ROUNDS", "20"))
VIEW_WAIT = 0.4  # TAB:VIEW는 응답이 없어 구독이 걸릴 시간을 둔다
SLOW = 0.9  # 경합 요청 하나가 이보다 오래 걸리면 서로 기다린 것(PostgreSQL deadlock 감지 = 1초)
RACE_RNG = random.Random(31)

# ---- 약속 문서의 값 ----
LV = {"A": 40, "B": 10, "C": 20, "D": 30, "X": 0}  # 계정 -> 단계(보기 10·조작 20·편집 30·주인 40·없음 0)
ZONE_MIN, ZONE_MAX, ZONE_COUNT = 200, 20000, 50
MAXCOORD = 1_000_000
DEFAULT = {"folder": (480, 420), "device": (560, 420), "image": (480, 360), "video": (640, 400)}
MINSIZE = {"folder": (240, 160), "device": (240, 160), "image": (160, 120), "video": (240, 160), "terminal": (320, 200)}
LOOP = "#!/bin/sh\nwhile true; do sleep 0.2; done\n"  # SIGTERM에 143
TRAP = "#!/bin/sh\ntrap 'echo got-term' TERM\nwhile true; do sleep 0.2; done\n"  # SIGTERM에 안 끝남
QUICK = "#!/bin/sh\necho done\nexit 0\n"  # 바로 끝남
TICK = "#!/bin/sh\nwhile true; do echo tick-$$; sleep 0.3; done\n"  # 계속 출력
READ = "#!/bin/sh\nwhile read l; do echo \"got:$l\"; done\n"  # 입력을 받아 got:...을 출력
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==")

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


def L(b):
    return b if isinstance(b, list) else []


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


def psql(sql, db=DB):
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
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.uid = 0
        self.name = ""

    def call(self, method, path, body=None, tab="", timeout=30):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(API + path, data=data, method=method)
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
        self.ws = connect(f"ws://127.0.0.1:{PORT}/api/subscribe", additional_headers={"Cookie": cookie}, user_agent_header=UA, open_timeout=5, max_size=None)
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

    def send(self, typ, data):
        self.ws.send(json.dumps({"k": 2, "t": typ, "d": data}))  # k 2 = EVENT

    def view(self, h):
        self.send("TAB:VIEW", {"hash": h})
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


BIN = {}
BIN_DIR = [""]


def build(which):
    if BIN.get(which):
        return
    given = os.environ.get(which.upper() + "_BIN")
    if given:
        BIN[which] = given
        return
    if not BIN_DIR[0]:
        BIN_DIR[0] = tempfile.mkdtemp(prefix="zoneschk-bin-", dir="/tmp")
    BIN[which] = f"{BIN_DIR[0]}/{which}"
    subprocess.run(["go", "build", "-o", BIN[which], f"./cmd/{which}"], cwd=CORE, check=True)


class Env:
    def __init__(self):
        # 보관 프로세스 소켓 경로 제한(107바이트)을 피하려 짧은 /tmp 폴더를 쓴다
        self.work = tempfile.mkdtemp(prefix="zoneschk-", dir="/tmp")
        for d in ("t", "wrk", "files", "view-cache", "update-store"):
            os.makedirs(f"{self.work}/{d}")
        self.W = f"{self.work}/files"  # 장비 시험의 폴더 뿌리
        self.log, self.wrk_log = f"{self.work}/supervisor.log", f"{self.work}/wrk.log"
        self.proc = self.worker = None
        self.tabs = []
        self.U = {}
        self.T = {}
        self.A = None
        self.instkey = ""

    # ---- 준비·정리 ----
    def prepare(self):
        psql(f"DROP DATABASE IF EXISTS {DB} WITH (FORCE)", "workspace")
        psql(f"CREATE DATABASE {DB} OWNER irony", "workspace")
        dev = (CORE / "cmd/supervisor/dev.env").read_text().splitlines()
        keep = [l for l in dev if l.startswith(("DB_USER=", "DB_PASS=", "DB_HOST=", "DB_PORT=", "SESSION_KEY=", "KEY_SECRET=", "WORKER_PATH="))]
        # BREVO_API_KEY 비움 = 메일은 로그로만(실제 메일을 보내지 않음)
        keep += [f"PORT={PORT}", "IP=127.0.0.1", f"DB_NAME={DB}", f'VIEW_CACHE_DIR="{self.work}/view-cache"', f'UPDATE_STORE_DIR="{self.work}/update-store"', "BREVO_API_KEY=", f"PUBLIC_URL={BASE}"]
        self.env_file = f"{self.work}/supervisor.env"
        Path(self.env_file).write_text("\n".join(keep) + "\n")
        os.chmod(self.env_file, 0o600)
        self.editor = f"{self.work}/editor.sh"
        Path(self.editor).write_text(LOOP)
        os.chmod(self.editor, 0o755)

    def cleanup(self):
        for t in self.tabs:
            t.close()
        self.stop_worker(quiet=True)
        self.stop_supervisor()
        try:
            pids = [int(p) for p in psql("SELECT DISTINCT pid FROM processes WHERE pid IS NOT NULL").split()]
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
            psql(f"DROP DATABASE IF EXISTS {DB} WITH (FORCE)", "workspace")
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
            urllib.request.urlopen(BASE + "/", timeout=1)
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
        c = Client()
        s, b = c.call("POST", "/users", {"identification": name, "nickname": name, "password": PW, "email": f"{name}@check.test"})
        assert s == 200, ("가입", name, s, b)
        if D(b).get("signupPending"):  # 첫 회원 뒤로는 이메일 인증 대기 -> DB에서 인증 처리
            psql(f"UPDATE users SET signup_expires_at = NULL, email_verified_at = NOW() WHERE identification = '{name}'")
        s, b = c.call("POST", "/users/session", {"identification": name, "password": PW})
        assert s == 200, ("로그인", name, s, b)
        c.uid, c.name = b["id"], name
        return c

    def setup(self):
        for k in "ABCDX":
            self.U[k] = self.make_user(f"zchk-{k.lower()}")  # A = 첫 회원(관리자)
        self.A = self.U["A"]
        for k, c in self.U.items():
            self.T[k] = Tab(c)  # 요청에 붙일 탭 id(아무 탁자도 안 봄)
            self.tabs.append(self.T[k])
        s, b = self.A.call("POST", "/devices", {"mainKey": MAIN})
        assert s == 200, ("장비 만들기", s, b)
        self.apikey = b["apiKey"]
        self.dev = mk_node(self.A, "FOLDER", "dev", dev=MAIN)  # 장비 키를 아래 폴더들이 이어받음
        self.dev_sub = mk_node(self.A, "FOLDER", "dev-sub", parent=self.dev)
        self.b_folder = mk_node(self.U["B"], "FOLDER", "b-own")
        self.s_loop = mk_node(self.A, "SCRIPT", "loop.sh", parent=self.dev, content=LOOP)
        self.s_trap = mk_node(self.A, "SCRIPT", "trap.sh", parent=self.dev, content=TRAP)
        self.s_quick = mk_node(self.A, "SCRIPT", "quick.sh", parent=self.dev, content=QUICK)
        self.s_tick = mk_node(self.A, "SCRIPT", "tick.sh", parent=self.dev, content=TICK)
        self.s_read = mk_node(self.A, "SCRIPT", "read.sh", parent=self.dev, content=READ)

    # ---- worker(필요한 묶음이 부를 때 처음 띄움) ----
    def fetch_inst(self):
        s, b = self.A.call("GET", f"/workers?nodeId={self.s_loop}")
        self.instkey = b[0]["instanceKey"] if s == 200 and isinstance(b, list) and b else ""
        return self.instkey

    def start_worker(self):
        build("worker")
        Path(f"{self.work}/wrk/env").write_text(f'WS_SCHEME="ws"\nWS_HOST="127.0.0.1:{PORT}"\nSQLITE="{self.work}/wrk/worker.db"\nNAME="{MAIN}"\nAPI_KEY="{self.apikey}"\n')
        os.chmod(f"{self.work}/wrk/env", 0o600)
        e = self.clean_env()
        e["VISUAL"] = e["EDITOR"] = self.editor
        log = open(self.wrk_log, "ab")
        self.worker = subprocess.Popen([BIN["worker"], "-env", f"{self.work}/wrk/env"], cwd=f"{self.work}/wrk", env=e, stdout=log, stderr=subprocess.STDOUT)
        if not wait_until(self.fetch_inst, 20):
            raise RuntimeError("worker가 접속 안 함")
        time.sleep(0.7)  # SYNC 처리 여유

    def stop_worker(self, quiet=False):
        if self.worker and self.worker.poll() is None:
            self.worker.terminate()
            try:
                self.worker.wait(10)
            except subprocess.TimeoutExpired:
                self.worker.kill()
                self.worker.wait()
        self.worker = None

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


E = Env()


def ensure_worker():
    if E.worker is None or E.worker.poll() is not None:
        E.start_worker()
        mk_tree()


def mk_tree():
    # 장비 시험용 파일 트리. 뿌리 = W/share
    W = Path(E.W)
    (W / "share/sub/deep").mkdir(parents=True)
    (W / "share/up").mkdir()
    (W / "share/big").mkdir()
    (W / "share-evil").mkdir()
    (W / "shar").mkdir()
    (W / "sibling").mkdir()
    (W / "outside_big").mkdir()
    (W / "share/a.txt").write_text("aaa")
    (W / "share/sub/b.txt").write_text("bbb")
    (W / "share/sub/deep/c.txt").write_text("ccc")
    (W / "share/img1.png").write_bytes(PNG)
    (W / "share/img2.png").write_bytes(PNG)
    (W / "share/run.sh").write_text(LOOP)
    os.chmod(W / "share/run.sh", 0o755)
    (W / "share-evil/x.txt").write_text("x")
    (W / "share-evil/run.sh").write_text(LOOP)
    os.chmod(W / "share-evil/run.sh", 0o755)
    (W / "shar/x.txt").write_text("x")
    (W / "sibling/secret.txt").write_text("secret")
    (W / "sibling/secret.png").write_bytes(PNG)
    (W / "sibling/run.sh").write_text(LOOP)
    os.chmod(W / "sibling/run.sh", 0o755)
    for i in range(520):
        (W / f"share/big/f{i:03d}").write_text("")
        (W / f"outside_big/f{i:03d}").write_text("")


# ---- API 도우미 ----
def new_board(c=None, name="chk"):
    s, b = (c or E.A).call("POST", "/boards", {"name": name})
    assert ok(s), ("탁자 만들기", s, b)
    return b["hash"]


def board_of(c, h):
    s, b = c.call("GET", f"/boards/{h}")
    assert s == 200, ("탁자 읽기", h, s, b)
    return b


def cards_of(c, h):
    return {x["id"]: x for x in board_of(c, h)["cards"]}


def root_of(h):
    return next(x for x in board_of(E.A, h)["cards"] if x["kind"] == "root")


def openc(h, c=None, tab="", **body):
    return (c or E.A).call("POST", f"/boards/{h}/cards", body, tab=tab)


def must_open(h, c=None, tab="", **body):
    s, b = openc(h, c=c, tab=tab, **body)
    assert ok(s), ("카드 열기 실패", body, s, b)
    return b


def getc(i, c=None):
    return (c or E.A).call("GET", f"/cards/{i}")


def patchc(i, c=None, tab="", **body):
    return (c or E.A).call("PATCH", f"/cards/{i}", body, tab=tab)


def goc(i, c=None, tab="", **body):
    return (c or E.A).call("POST", f"/cards/{i}/go", body, tab=tab)


def closec(i, c=None, tab="", all_=False):
    return (c or E.A).call("DELETE", f"/cards/{i}" + ("?all=1" if all_ else ""), tab=tab)


def pos(c):
    return (c["x"], c["y"])


def rect(c):
    return (c["x"], c["y"], c["w"], c["h"])


def U(k):
    return E.U[k]


def uid_of(k):
    return E.U[k].uid


# ---- 구역 도우미 ----
def zpost(h, x, y, w, hh, name=None, c=None):
    body = {"x": x, "y": y, "w": w, "h": hh}
    if name is not None:
        body["name"] = name
    return (c or E.A).call("POST", f"/boards/{h}/zones", body)


def zput(zid, mem, c=None):
    # mem = [("B", 10), ("C", 20)] 또는 {"nickname"/"userId"/"level"} 딕셔너리
    ms = [m if isinstance(m, dict) else {"userId": uid_of(m[0]), "level": m[1]} for m in mem]
    return (c or E.A).call("PUT", f"/zones/{zid}/members", {"members": ms})


def zpatch(zid, c=None, tab="", **body):
    return (c or E.A).call("PATCH", f"/zones/{zid}", body, tab=tab)


def zdel(zid, c=None, tab=""):
    return (c or E.A).call("DELETE", f"/zones/{zid}", tab=tab)


def mkzone(h, x, y, w, hh, mem=(), name="", c=None):
    s, b = zpost(h, x, y, w, hh, name, c=c)
    assert s == 201, ("구역 만들기", (x, y, w, hh), s, b)
    if mem:
        s2, b2 = zput(b["id"], list(mem), c=c)
        assert ok(s2), ("구역 사람", s2, b2)
    return SimpleNamespace(id=b["id"], x=x, y=y, w=w, h=hh)


def zones_of(c, h):
    return {z["id"]: z for z in board_of(c, h)["zones"]}


def ocard(h, x, y, kind="folder", w=None, hh=None, c=None, **kw):
    # 주인이 (x,y)에 카드를 열고, 크기를 주면 고친다
    cd = must_open(h, c=c, kind=kind, at={"x": x, "y": y}, **kw)
    if w or hh:
        s, cd = patchc(cd["id"], w=w or cd["w"], h=hh or cd["h"])
        assert ok(s), ("크기 고치기", s, cd)
    return cd


def dev_kw(path="", node=None):
    # 장비 카드 열기 인자 — 가짜 인스턴스(실제 worker와 안 겹침). 실제 worker는 장비 묶음에서만 쓴다
    return dict(nodeId=node or E.dev, instance=MAIN + "#fake0001", path=path)


# ---- 판정 기준 구현(약속 문서를 그대로 옮김) ----
def share(card, z):
    # 카드 넓이 중 구역 위에 있는 부분이 50% 이상인가 (구역-6)
    w = min(card[0] + card[2], z["x"] + z["w"]) - max(card[0], z["x"])
    h = min(card[1] + card[3], z["y"] + z["h"]) - max(card[1], z["y"])
    return w > 0 and h > 0 and w * h * 2 >= card[2] * card[3]


def expected_zone(r, zones):
    for z in zones:
        if share(r, z):
            return z["id"]
    return None


def inv(h, label):
    # 불변식: 탁자의 모든 카드의 zoneId == 구역 자리와 카드 자리로 직접 계산한 값
    b = board_of(E.A, h)
    bad = []
    for c in b["cards"]:
        exp = expected_zone(rect(c), b["zones"])
        if c["zoneId"] != exp:
            bad.append((c["id"], c["kind"], rect(c), c["zoneId"], exp))
    zs = b["zones"]
    over = [(a["id"], z["id"]) for i, a in enumerate(zs) for z in zs[i + 1:] if a["x"] < z["x"] + z["w"] and z["x"] < a["x"] + a["w"] and a["y"] < z["y"] + z["h"] and z["y"] < a["y"] + a["h"]]
    chk(f"불변식 [{label}]: 카드 {len(b['cards'])}장의 zoneId = 계산한 값 · 구역끼리 안 겹침", not bad and not over, f"어긋난 카드 {bad[:3]} 겹친 구역 {over[:3]}")


def visitor_view(h):
    # 주인 데이터로 계산한 방문자별 기대: {사용자: {카드 id: 단계}} (목록에 보여야 하는 카드와 그 단계)
    b = board_of(E.A, h)
    zl = {z["id"]: {m["userId"]: m["level"] for m in z.get("members", [])} for z in b["zones"]}
    out = {}
    for k in "BCDX":
        out[k] = {}
        for c in b["cards"]:
            if c["kind"] == "root" or (c["kind"] == "folder" and c["rootNodeId"] is None) or c["zoneId"] is None:
                continue
            lv = zl.get(c["zoneId"], {}).get(uid_of(k), 0)
            if lv:
                out[k][c["id"]] = lv
    return b, out


def leak_check(h, label):
    # 방문자마다: 목록 = 기대 · 카드 하나씩 GET도 기대(보이면 200 + level, 아니면 404) — 새는 곳 검사
    b, exp = visitor_view(h)
    bad = []
    for k in "BCDX":
        s, vb = U(k).call("GET", f"/boards/{h}")
        if not exp[k]:
            if s == 200 and D(vb).get("cards"):
                bad.append((k, "카드 목록이 비어야 하는데", [c["id"] for c in vb["cards"]][:3]))
            continue
        got = {c["id"]: c["level"] for c in D(vb).get("cards", [])} if s == 200 else None
        if got != exp[k]:
            bad.append((k, "목록", got, exp[k]))
        for c in b["cards"]:
            s2, cb = getc(c["id"], U(k))
            want = exp[k].get(c["id"])
            if want is None and s2 != 404:
                bad.append((k, "카드", c["id"], c["kind"], "404여야 하는데", s2))
            if want is not None and not (s2 == 200 and D(cb).get("level") == want):
                bad.append((k, "카드", c["id"], "200·level", want, "인데", s2, D(cb).get("level")))
    chk(f"[새는 곳] 방문자 B·C·D·X의 탁자 읽기·카드 읽기가 기대와 같음 [{label}]", not bad, bad[:4])


def view_tab(c, h):
    t = Tab(c)
    E.tabs.append(t)
    t.view(h)
    return t


def sigs(t, mark, typ, h=None):
    return [f for f in t.since(mark, typ) if h is None or f.get("hash") == h]


def ids_of(frames):
    return {i for f in frames for i in (f.get("ids") or [])}


def watch(label, act, yes, no, typ, h, want_ids=None, exact=1):
    # act를 실행하고 yes 탭은 typ 신호를 받고(exact번씩, None = 한 번 이상), no 탭은 못 받는지 본다
    time.sleep(0.4)  # 앞 일의 늦은 신호가 먼저 도착하게
    marks = {id(t): t.mark() for t in yes + no}
    r = act()
    wait_until(lambda: all(sigs(t, marks[id(t)], typ, h) for t in yes), 3)
    time.sleep(0.5)  # 중복·잘못 간 신호가 올 시간
    problems = []
    for i, t in enumerate(yes):
        fr = sigs(t, marks[id(t)], typ, h)
        if not fr or (exact is not None and len(fr) != exact):
            problems.append(f"받아야 할 탭{i}: {len(fr)}번")
        elif want_ids is not None and not set(want_ids) <= ids_of(fr):
            problems.append(f"받아야 할 탭{i}: ids={sorted(ids_of(fr))} 기대⊇{sorted(want_ids)}")
    if yes:
        chk(f"{label} -> 받아야 할 탭 {len(yes)}개가 {typ}" + (f" {exact}번씩" if exact else ""), not problems, "; ".join(problems))
    stray = [(i, len(sigs(t, marks[id(t)], typ, h))) for i, t in enumerate(no) if sigs(t, marks[id(t)], typ, h)]
    if no:
        chk(f"[새는 곳] {label} -> 받으면 안 되는 탭 {len(no)}개는 {typ}를 못 받음", not stray, f"받은 탭 (번호,횟수) = {stray}")
    return r


def run_threads(fns, barrier=True):
    out = [None] * len(fns)
    bar = threading.Barrier(len(fns), timeout=15) if barrier else None

    def w(i, f):
        try:
            if bar:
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


def timed(fn):
    def w():
        t0 = time.time()
        return fn(), time.time() - t0

    return w


def race(fns):
    # fns를 장벽으로 동시에 시작(한 쪽은 몇 ms 늦춰 먼저 가는 쪽이 매번 같지 않게) -> [(상태, 본문, 걸린 초)]. 예외·시간 초과 = 상태 -1
    delays = [0.0] * len(fns)
    delays[RACE_RNG.randrange(len(fns))] = RACE_RNG.uniform(0, 0.004)

    def late(f, d):
        def w():
            if d:
                time.sleep(d)
            return f()

        return w

    out = []
    for x in run_threads([late(timed(f), d) for f, d in zip(fns, delays)]):
        if isinstance(x, tuple) and len(x) == 2 and isinstance(x[1], float) and isinstance(x[0], tuple) and len(x[0]) == 2:
            out.append((x[0][0], x[0][1], x[1]))
        else:
            out.append((-1, x, 0.0))
    return out


def table(label, exp, fn, ctl=True, ctl_ok=True):
    # 권한 표 한 줄: B(10)·C(20)·D(30)·X(없음)가 fn(계정)을 했을 때 기대 코드(숫자 또는 "ok")와 같은지. 주인 통제 = 요청 모양이 맞는지
    if ctl:
        s = fn("A")
        chk(f"{label} / 주인(통제): 요청 모양이 맞아 성공", ok(s) == ctl_ok, f"실제 {s}")
    for u in "BCDX":
        s = fn(u)
        want = exp[u]
        good = ok(s) if want == "ok" else s == want
        tag = "[새는 곳] " if want != "ok" and ok(s) else ""
        chk(f"{tag}{label} / {u}({LV[u]}) = {want}", good, f"실제 {s}")


def X4(b, c, d, x=404):
    return {"B": b, "C": c, "D": d, "X": x}


def prow(uid):
    out = psql(f"SELECT status, COALESCE(exit_code::text,''), kill_forced, (kill_requested_at IS NOT NULL), COALESCE(pid::text,''), owner_user_id, COALESCE(started_by,0) FROM processes WHERE uid='{uid}'")
    if not out:
        return None
    st, ec, kf, kr, pid, ow, sb = out.split("|")
    return dict(status=st, exit=ec, forced=kf == "t", requested=kr == "t", pid=int(pid) if pid else 0, owner=int(ow), started_by=int(sb))


def live_row(r):
    return bool(r) and r["status"] in ("PENDING", "PROCESS")


# ============================================================ 구역 API
def api_basic():
    A, B = E.A, U("B")
    h = new_board(A, "api")
    s, z = zpost(h, 1000, 1000, 600, 400, "첫 구역")
    z = D(z)
    chk("구역 만들기 = 201", s == 201, (s, z))
    need = {"id", "name", "x", "y", "w", "h", "level"}
    chk("응답 = {id, name, x, y, w, h, level} · 값이 보낸 그대로 · level = 40(주인)", need <= set(z) and (z.get("name"), z.get("x"), z.get("y"), z.get("w"), z.get("h"), z.get("level")) == ("첫 구역", 1000, 1000, 600, 400, 40), z)
    chk("사람 없는 구역도 주인 응답의 members = [](키가 빠지지 않음)", z.get("members") == [], z)
    s, g = A.call("GET", f"/boards/{h}")
    zz = D(g).get("zones") or []
    chk("GET /boards/:hash의 zones[]에 방금 만든 구역(주인 level 40)", len(zz) == 1 and zz[0]["id"] == z.get("id") and zz[0]["level"] == 40, zz)
    s, z2 = zpost(h, 5000, 5000, 300, 300)
    chk("이름 없이 만들기 = 201 · name = 빈 글자", s == 201 and D(z2).get("name") == "", (s, z2))
    s, z3 = zpost(h, 6000, 5000, 300, 300, "  앞뒤 공백  ")
    chk("이름 앞뒤 공백은 잘림", s == 201 and D(z3).get("name") == "앞뒤 공백", (s, z3), extra=True)
    s, _ = zpost(h, 7000, 5000, 300, 300, "가" * 65)
    chk("이름 65자 = 400", s == 400, s, extra=True)
    s, _ = zpost(h, 7000, 5000, 300, 300, "가" * 64)
    chk("이름 64자 = 201", s == 201, s, extra=True)
    for why, body in {"x 빠짐": {"y": 0, "w": 300, "h": 300}, "w 빠짐": {"x": 0, "y": 0, "h": 300}, "본문 없음": {}}.items():
        s, _ = A.call("POST", f"/boards/{h}/zones", body)
        chk(f"자리·크기가 모자란 구역 만들기({why}) = 400", s == 400, s, extra=True)
    s, _ = A.call("POST", "/boards/nonexistent/zones", {"x": 0, "y": 0, "w": 300, "h": 300})
    chk("없는 탁자에 구역 만들기 = 404", s == 404, s)

    # 이름·자리·크기 고치기
    zid = z["id"]
    s, p = zpatch(zid, name="바뀐 이름")
    chk("PATCH 이름만 = 200 · 이름이 바뀜 · 자리·크기 그대로", s == 200 and D(p).get("name") == "바뀐 이름" and (p["x"], p["y"], p["w"], p["h"]) == (1000, 1000, 600, 400), (s, p))
    s, p = zpatch(zid, x=1100, y=1200)
    chk("PATCH 자리만 = 200 · x·y만 바뀜", s == 200 and (p["x"], p["y"], p["w"], p["h"], p["name"]) == (1100, 1200, 600, 400, "바뀐 이름"), (s, p))
    s, p = zpatch(zid, w=700, h=500)
    chk("PATCH 크기만 = 200 · w·h만 바뀜", s == 200 and (p["x"], p["y"], p["w"], p["h"]) == (1100, 1200, 700, 500), (s, p))
    s, p = zpatch(zid, name="셋", x=1000, y=1000, w=600, h=400)
    chk("PATCH 이름·자리·크기 한꺼번에 = 200", s == 200 and (p["name"], p["x"], p["y"], p["w"], p["h"]) == ("셋", 1000, 1000, 600, 400), (s, p))
    chk("고친 값이 탁자 읽기에도", (lambda zs: zs.get(zid, {}).get("name") == "셋" and zs[zid]["w"] == 600)(zones_of(A, h)), "")
    s, p = zpatch(zid)
    chk("빈 PATCH(본문 {}) = 200 · 그대로", s == 200 and (p["name"], p["x"], p["w"]) == ("셋", 1000, 600), (s, p), extra=True)

    # 같은 값으로 고치면 변화 없음(신호·카드 rev도 그대로)
    tab = view_tab(A, h)
    card = ocard(h, 1100, 1100)  # 구역 위 카드
    chk("전제: 구역 위에 연 카드의 zoneId = 구역", card["zoneId"] == zid, card["zoneId"])
    time.sleep(0.6)  # 카드 열기 신호가 먼저 도착하게
    m0 = tab.mark()
    s, p = zpatch(zid, x=1000, y=1000, w=600, h=400, name="셋")
    time.sleep(0.5)
    chk("같은 값으로 고치기 = 200 · 변화 없음: ZONES:CHANGE·CARDS:CHANGE 신호가 안 감", s == 200 and not sigs(tab, m0, "ZONES:CHANGE", h) and not sigs(tab, m0, "CARDS:CHANGE", h), (s, len(sigs(tab, m0, "ZONES:CHANGE", h)), len(sigs(tab, m0, "CARDS:CHANGE", h))))
    chk("같은 값으로 고쳐도 카드 rev 그대로", getc(card["id"])[1]["rev"] == card["rev"], "")
    s, _ = zpatch(99999999, name="x")
    chk("없는 구역 고치기 = 404", s == 404, s)
    s, _ = A.call("PATCH", "/zones/abc", {"name": "x"})
    chk("id가 숫자가 아닌 구역 고치기 = 400", s == 400, s, extra=True)
    inv(h, "구역 API 기본")


def api_limits():
    A = E.A
    h = new_board(A, "api-limit")
    far = itertools.count(0)

    def at():
        return 100000 + next(far) * 30000  # 서로 안 겹치게 멀리

    for why, (w, hh), want in [("w 199", (199, 300), 400), ("h 199", (300, 199), 400), ("w 200", (200, 300), 201), ("h 200", (300, 200), 201), ("w 20000", (20000, 300), 201),
                               ("h 20000", (300, 20000), 201), ("w 20001", (20001, 300), 400), ("h 20001", (300, 20001), 400), ("w 0", (0, 300), 400), ("w 음수", (-5, 300), 400)]:
        s, b = zpost(h, at(), 0, w, hh)
        chk(f"구역 크기 한계(200 ~ 20000): {why} = {want}", s == want, (s, b))
    for why, (x, y), want in [("x 1000000", (MAXCOORD, 0), 201), ("x 1000001", (MAXCOORD + 1, 0), 400), ("x -1000000", (-MAXCOORD, 0), 201), ("x -1000001", (-MAXCOORD - 1, 0), 400),
                              ("y 1000000", (0, MAXCOORD), 201), ("y 1000001", (0, MAXCOORD + 1), 400), ("y -1000000", (0, -MAXCOORD), 201), ("y -1000001", (0, -MAXCOORD - 1), 400)]:
        s, b = zpost(h, x, y, 300, 300)
        chk(f"구역 자리 범위(±1,000,000): {why} = {want}", s == want, (s, b))
    n = len(board_of(A, h)["zones"])
    chk("거절된 구역은 만들어지지 않음(구역 수 = 성공한 것 여덟 개)", n == 8, n)
    s, p = zpost(h, at(), 0, 300, 300)
    z = D(p)
    s2, _ = zpatch(z["id"], w=199)
    s3, _ = zpatch(z["id"], w=20001)
    s4, _ = zpatch(z["id"], x=MAXCOORD + 1)
    s5, _ = zpatch(z["id"], y=-MAXCOORD - 1)
    chk("PATCH도 같은 한계: w 199·w 20001·x 1000001·y -1000001 = 모두 400", (s2, s3, s4, s5) == (400, 400, 400, 400), (s2, s3, s4, s5))
    chk("거절된 PATCH 뒤 구역은 그대로", (lambda q: (q["x"], q["w"], q["h"]) == (z["x"], 300, 300))(zones_of(A, h)[z["id"]]), "")

    # 겹침 — 변만 닿는 것은 허용
    h2 = new_board(A, "api-overlap")
    base = mkzone(h2, 3000, 3000, 400, 400)
    # 위아래는 라벨 띠(40) 때문에 40 띄움(S5(서버 보강)) — 닿거나 39인 경우는 snap 묶음에서
    for why, (x, y), want in [("겹침(안쪽 일부)", (3200, 3200), 400), ("겹침(완전히 포함)", (3050, 3050), 400), ("1px 겹침(오른쪽)", (3399, 3000), 400), ("1px 겹침(아래)", (3000, 3399), 400),
                              ("오른쪽 변만 닿음", (3400, 3000), 201), ("아래로 라벨 띠만큼 띄움", (3000, 3440), 201), ("왼쪽 변만 닿음", (2600, 3000), 201), ("위로 라벨 띠만큼 띄움", (3000, 2560), 201)]:
        s, b = zpost(h2, x, y, 400, 400)
        chk(f"구역끼리 안 겹침: {why} = {want}", s == want, (s, b))
    # 꼭지점 닿기는 옆 구역의 아래(라벨 띠)와 안 부딪히게 따로 만든 탁자에서
    hk = new_board(A, "api-corner")
    mkzone(hk, 3000, 3000, 400, 400)
    s, b = zpost(hk, 3400, 3400, 400, 400)
    chk("구역끼리 안 겹침: 꼭지점만 닿음 = 201", s == 201, (s, b))
    chk("완전히 같은 자리에 또 만들기 = 400", zpost(h2, 3000, 3000, 400, 400)[0] == 400, "")
    chk("더 큰 구역으로 감싸기 = 400", zpost(h2, 2900, 2900, 2000, 2000)[0] == 400, "")
    p1 = mkzone(h2, 20000, 0, 400, 400)
    p2 = mkzone(h2, 20400, 0, 400, 400)
    s, _ = zpatch(p2.id, x=20399)
    chk("PATCH로 옆 구역에 1px 겹치게 옮기기 = 400", s == 400, s)
    s, _ = zpatch(p1.id, w=401)
    chk("PATCH로 옆 구역에 1px 겹치게 키우기 = 400", s == 400, s)
    s, b = zpatch(p1.id, w=400, x=20000)
    chk("PATCH 같은 값 = 200(자기 자신과는 안 겹침)", s == 200, (s, b))
    s, b = zpatch(p1.id, x=19900, w=500)
    chk("PATCH 자기 자리를 안에 두고 키우기(옆 구역과 변만 닿음) = 200", s == 200, (s, b))
    s, _ = zpatch(p2.id, x=20400, y=100)
    chk("PATCH 옆 구역과 변만 닿게 옮기기(아래로 밀기) = 200", s == 200, s)
    z2 = zones_of(A, h2)
    chk("거절된 PATCH들은 구역을 안 바꿈", (z2[p2.id]["x"], z2[p2.id]["y"]) == (20400, 100) and z2[p1.id]["w"] == 500, (z2[p2.id], z2[p1.id]))
    inv(h2, "겹침 시험 뒤")

    # 탁자마다 50개
    h3 = new_board(A, "api-50")
    codes = [zpost(h3, i * 200, 0, 200, 200)[0] for i in range(ZONE_COUNT)]
    chk(f"구역 {ZONE_COUNT}개까지 만들어짐(변만 닿게 이어 붙임)", codes == [201] * ZONE_COUNT, [c for c in codes if c != 201][:3])
    s, b = zpost(h3, 100000, 0, 200, 200)
    chk(f"{ZONE_COUNT + 1}번째 = 400", s == 400, (s, b))
    n1 = len(board_of(A, h3)["zones"])
    zs = list(zones_of(A, h3))
    s, _ = zdel(zs[0])
    s2, b2 = zpost(h3, 100000, 0, 200, 200)
    chk("하나 지우면 다시 만들 수 있음", ok(s) and s2 == 201 and n1 == ZONE_COUNT, (s, s2, n1))
    h4 = new_board(A, "api-50b")
    s, b = zpost(h4, 0, 0, 200, 200)
    chk("다른 탁자는 50개 한도가 따로(별개 탁자에 만들기)", s == 201, (s, b))


def api_members():
    A, B, C, D_ = E.A, U("B"), U("C"), U("D")
    h = new_board(A, "api-mem")
    z = mkzone(h, 1000, 1000, 800, 800)
    nick = {k: U(k).name for k in "BCDX"}

    def members():
        return {m["userId"]: m["level"] for m in D(zones_of(A, h).get(z.id)).get("members", [])}

    s, b = zput(z.id, [("B", 10), ("C", 20), ("D", 30)])
    chk("PUT 사람(userId): 200 · 응답 members에 세 사람과 닉네임·단계", s == 200 and {(m["userId"], m["nickname"], m["level"]) for m in D(b).get("members", [])} == {(uid_of("B"), nick["B"], 10), (uid_of("C"), nick["C"], 20), (uid_of("D"), nick["D"], 30)}, (s, b))
    chk("탁자 읽기 zones[].members도 같음", members() == {uid_of("B"): 10, uid_of("C"): 20, uid_of("D"): 30}, members())
    s, b = zput(z.id, [{"nickname": nick["B"].upper(), "level": 10}, {"nickname": nick["C"].lower(), "level": 20}, {"nickname": nick["D"].title(), "level": 30}])
    chk("PUT 사람(nickname 대소문자 바꿔서) = 200 · 같은 사람으로 찾음", s == 200 and members() == {uid_of("B"): 10, uid_of("C"): 20, uid_of("D"): 30}, (s, members()))
    s, b = zput(z.id, [{"nickname": f"  {nick['B']}  ", "level": 30}])
    chk("nickname 앞뒤 공백은 잘림", s == 200 and members() == {uid_of("B"): 30}, (s, members()), extra=True)
    s, b = zput(z.id, [])
    chk("PUT 빈 목록 = 200 · 사람이 모두 빠짐(통째로 바꿈)", s == 200 and members() == {}, (s, members()))
    zput(z.id, [("B", 10)])
    s, b = zput(z.id, [("C", 20)])
    chk("PUT은 통째로 바꿈: B 대신 C만 남음", s == 200 and members() == {uid_of("C"): 20}, members())
    zput(z.id, [("B", 10), ("C", 20)])
    before = members()
    bad = {
        "없는 userId": [{"userId": 99999999, "level": 10}],
        "없는 nickname": [{"nickname": "nobody-xyz-123", "level": 10}],
        "탁자 주인(userId)": [{"userId": uid_of("A"), "level": 10}],
        "탁자 주인(nickname)": [{"nickname": nick["A"] if "A" in nick else "zchk-a", "level": 10}],
        "같은 userId 두 번": [{"userId": uid_of("B"), "level": 10}, {"userId": uid_of("B"), "level": 20}],
        "userId와 nickname이 같은 사람": [{"userId": uid_of("B"), "level": 10}, {"nickname": nick["B"], "level": 20}],
        "단계 0": [{"userId": uid_of("B"), "level": 0}],
        "단계 5": [{"userId": uid_of("B"), "level": 5}],
        "단계 15": [{"userId": uid_of("B"), "level": 15}],
        "단계 40(주인 단계)": [{"userId": uid_of("B"), "level": 40}],
        "단계 -10": [{"userId": uid_of("B"), "level": -10}],
        "단계 31": [{"userId": uid_of("B"), "level": 31}],
        "단계 빠짐": [{"userId": uid_of("B")}],
        "userId·nickname 둘 다 없음": [{"level": 10}],
        "빈 nickname": [{"nickname": "   ", "level": 10}],
        "앞은 맞고 뒤가 틀림(통째로 거절)": [{"userId": uid_of("D"), "level": 10}, {"userId": 99999999, "level": 10}],
    }
    for why, ms in bad.items():
        s, b = A.call("PUT", f"/zones/{z.id}/members", {"members": ms})
        chk(f"사람 넣기 거절: {why} = 400 · 사람 목록 그대로", s == 400 and members() == before, (s, members()))
    s, b = A.call("PUT", f"/zones/{z.id}/members", {"members": [{"userId": uid_of("B"), "level": 10}] * 101})
    chk("사람 101명 = 400", s == 400, s, extra=True)
    skip("사람 100명까지 들어감(경계)", "계정 100개를 만들어야 해서 건너뜀 — 101명 거절만 확인")
    s, _ = A.call("PUT", f"/zones/{z.id}/members", {})
    chk("members 키 없는 PUT = 400 · 사람 목록 그대로(빈 목록 []만 모두 빼기)", s == 400 and members() == before, (s, members()))
    zput(z.id, [("B", 10), ("C", 20)])
    s, _ = zput(99999999, [("B", 10)])
    chk("없는 구역에 사람 넣기 = 404", s == 404, s)

    # 한 계정이 구역마다 다른 단계 · 탁자 읽기 모양
    z2 = mkzone(h, 5000, 1000, 800, 800, [("B", 30), ("D", 10)])
    z3 = mkzone(h, 9000, 1000, 800, 800, [("C", 20)])
    s, g = B.call("GET", f"/boards/{h}")
    bz = {x["id"]: x for x in D(g).get("zones", [])}
    chk("방문자 B의 zones[] = B가 든 두 구역(단계 10·30) · 든 적 없는 세 번째 구역은 없음", s == 200 and set(bz) == {z.id, z2.id} and (bz[z.id]["level"], bz[z2.id]["level"]) == (10, 30), (s, bz))
    chk("방문자의 zones[]에는 members가 없음(다른 사람 목록을 안 보여 줌)", all("members" not in x for x in bz.values()), list(bz.values())[:1])
    chk("방문자의 구역 JSON = id·name·x·y·w·h·level", all({"id", "name", "x", "y", "w", "h", "level"} <= set(x) for x in bz.values()), list(bz.values())[:1])
    s, g = C.call("GET", f"/boards/{h}")
    cz = {x["id"]: x["level"] for x in D(g).get("zones", [])}
    chk("방문자 C의 zones[] = 자기 구역 둘(20·20)", cz == {z.id: 20, z3.id: 20}, cz)
    s, g = U("X").call("GET", f"/boards/{h}")
    chk("[새는 곳] X는 탁자 읽기 = 404", s == 404, s)
    oz = zones_of(A, h)
    chk("주인의 zones[] = 구역 셋 전부 + 각 구역의 members(level 40)", set(oz) == {z.id, z2.id, z3.id} and all(x["level"] == 40 for x in oz.values()) and {m["userId"] for m in oz[z2.id]["members"]} == {uid_of("B"), uid_of("D")}, oz)

    # 나를 넣은 탁자 · 내 탁자 목록
    s, sh = B.call("GET", "/boards/shared")
    me = [x for x in L(sh) if x["hash"] == h]
    chk("GET /boards/shared: B에게 이 탁자가 한 번만(구역 둘에 들었어도) · {hash,name,isDefault,ownerId,ownerNickname}", s == 200 and len(me) == 1 and {"hash", "name", "isDefault", "ownerId", "ownerNickname"} <= set(me[0]) and me[0]["ownerId"] == uid_of("A") and me[0]["ownerNickname"] == "zchk-a", (s, me))
    s, sh = U("X").call("GET", "/boards/shared")
    chk("GET /boards/shared: X(어느 구역에도 없음) = 빈 목록", s == 200 and sh == [], (s, sh))
    s, sh = A.call("GET", "/boards/shared")
    chk("GET /boards/shared: 주인 자신의 탁자는 안 나옴", s == 200 and h not in [x["hash"] for x in L(sh)], sh)
    s, lst = B.call("GET", "/boards")
    chk("GET /boards는 내 탁자만: B의 목록에 A의 탁자가 없음", s == 200 and h not in [x["hash"] for x in L(lst)], [x["hash"] for x in L(lst)])
    hb = new_board(B, "b-own")
    zb = mkzone(hb, 0, 1000, 400, 400, [], c=B)
    s, rr = B.call("PUT", f"/zones/{zb.id}/members", {"members": [{"userId": uid_of("A"), "level": 20}]})
    s, sh = A.call("GET", "/boards/shared")
    s2, lst = A.call("GET", "/boards")
    chk("반대로 B의 탁자에 A를 넣으면 A의 shared에 B의 탁자 · A의 GET /boards에는 안 섞임", hb in [x["hash"] for x in L(sh)] and hb not in [x["hash"] for x in L(lst)], (L(sh), [x["hash"] for x in L(lst)]))
    zput(z.id, [])
    zput(z2.id, [])
    s, sh = B.call("GET", "/boards/shared")
    chk("구역에서 모두 빠지면 shared에서도 빠짐", h not in [x["hash"] for x in L(sh)], L(sh))
    s, g = B.call("GET", f"/boards/{h}")
    chk("[새는 곳] 구역에서 빠진 B의 탁자 읽기 = 404", s == 404, s)


def api_auth():
    A, B, C, D_, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "api-auth")
    z = mkzone(h, 1000, 1000, 800, 800, [("B", 10), ("C", 20), ("D", 30)])
    other = mkzone(h, 5000, 1000, 800, 800, [("B", 10)])
    card = ocard(h, 1100, 1100)
    snap = zones_of(A, h)
    for u in "BCDX":
        want = 403 if u != "X" else 404
        c = U(u)
        r = {
            "구역 만들기": c.call("POST", f"/boards/{h}/zones", {"x": 9000, "y": 9000, "w": 300, "h": 300})[0],
            "이름·자리 고치기": zpatch(z.id, c=c, name="해킹", x=1)[0],
            "크기 고치기": zpatch(z.id, c=c, w=5000)[0],
            "사람 넣기(자기를 편집으로)": zput(z.id, [(u, 30)] if u != "X" else [("X", 30)], c=c)[0],
            "사람 비우기": zput(z.id, [], c=c)[0],
            "구역 지우기": zdel(z.id, c=c)[0],
            "탁자 이름 바꾸기": c.call("PATCH", f"/boards/{h}", {"name": "해킹"})[0],
            "탁자 지우기": c.call("DELETE", f"/boards/{h}")[0],
        }
        for what, s in r.items():
            chk(f"{'[새는 곳] ' if ok(s) else ''}주인 아님 {u}({LV[u]}): {what} = {want}", s == want, f"실제 {s}")
        chk(f"주인 아님 {u}: 시도한 뒤에도 구역·탁자가 그대로", zones_of(A, h) == snap and board_of(A, h)["board"]["name"] == "api-auth", "")
    chk("남의 구역 id로 요청해도 구역 존재를 안 알림: 모르는 id(404)와 X의 404가 같은 코드", zpatch(99999999, c=X, name="x")[0] == zpatch(z.id, c=X, name="x")[0] == 404, "")
    s, _ = zdel(z.id)
    chk("주인은 지울 수 있음(응답 200)", s == 200, s)
    chk("지운 구역: 탁자 읽기에서 사라짐 · 카드의 zoneId = null", z.id not in zones_of(A, h) and getc(card["id"])[1]["zoneId"] is None, "")
    n = psql(f"SELECT count(*) FROM zone_members WHERE zone_id = {z.id}")
    chk("지운 구역의 사람 행도 DB에서 사라짐", n == "0", n)
    s, b = zdel(z.id)
    chk("지운 구역을 또 지우기 = 404", s == 404, s)
    s, b = zdel(other.id)
    chk("DELETE 응답 본문 = {}", s == 200 and b == {}, (s, b))
    s, g = B.call("GET", f"/boards/{h}")
    chk("모든 구역이 지워진 뒤 방문자 B의 탁자 읽기 = 404", s == 404, s)
    inv(h, "구역 지운 뒤")


# ============================================================ 카드의 구역
def cards_zone():
    A = E.A
    h = new_board(A, "cz")
    z1 = mkzone(h, 2000, 2000, 1000, 1000)
    z2 = mkzone(h, 3500, 2000, 1000, 1000)
    fw, fh = DEFAULT["folder"]  # 480 x 420
    c_in = ocard(h, 2100, 2100)
    chk("구역 안에 연 카드 = zoneId 구역1", c_in["zoneId"] == z1.id, c_in["zoneId"])
    c_out = ocard(h, 100, 100)
    chk("구역 밖에 연 카드 = zoneId null", c_out["zoneId"] is None, c_out["zoneId"])
    c_z2 = ocard(h, 3600, 2100)
    chk("다른 구역에 연 카드 = zoneId 구역2", c_z2["zoneId"] == z2.id, c_z2["zoneId"])
    inv(h, "카드 열기")

    # 50% 경계 — 카드 480x420(넓이 201600). 구역1의 왼쪽 변 x=2000, 위쪽 변 y=2000
    cases = [
        ("가로 정확히 50%(겹침 240/480) = 구역 위", (2000 - 240, 2100), z1.id),
        ("가로 49.79%(겹침 239/480) = 구역 아님", (2000 - 241, 2100), None),
        ("가로 49%쯤(겹침 235/480 = 48.96%) = 구역 아님", (2000 - 245, 2100), None),
        ("세로 정확히 50%(겹침 210/420) = 구역 위", (2100, 2000 - 210), z1.id),
        ("세로 49.76%(겹침 209/420) = 구역 아님", (2100, 2000 - 211), None),
        ("오른쪽 변: 정확히 50% = 구역 위", (3000 - 240, 2100), z1.id),
        ("오른쪽 변: 49.79% = 구역 아님", (3000 - 239, 2100), None),
        ("아래쪽 변: 정확히 50% = 구역 위", (2100, 3000 - 210), z1.id),
        ("아래쪽 변: 49.76% = 구역 아님", (2100, 3000 - 209), None),
        ("꼭지점 쪽 겹침 340x297 = 50.09% = 구역 위", (2000 - (480 - 340), 2000 - (420 - 297)), z1.id),
        ("꼭지점 쪽 겹침 339x297 = 49.95% = 구역 아님", (2000 - (480 - 339), 2000 - (420 - 297)), None),
    ]
    for label, (x, y), want in cases:
        c = ocard(h, x, y)
        # 계산 기준 자체도 확인: 손으로 센 숫자와 expected_zone이 같아야 한다
        calc = expected_zone(rect(c), list(zones_of(A, h).values()))
        chk(f"카드 열 때 {label}", c["zoneId"] == want and calc == want, f"서버 {c['zoneId']} 손계산 {want} 함수 {calc}")
        closec(c["id"])
        # 자리를 바꿔서도 같은 값(PATCH)
        c2 = ocard(h, 0, 6000)
        s, c2 = patchc(c2["id"], x=x, y=y)
        chk(f"카드 자리를 바꿀 때 {label}", ok(s) and c2["zoneId"] == want, (s, c2.get("zoneId")))
        closec(c2["id"])
    inv(h, "50% 경계")

    # 크기를 바꿀 때
    c = ocard(h, 2100, 2100)
    r0 = c["rev"]
    s, c = patchc(c["id"], w=4000)
    chk("가로로 4000까지 키우면(구역 위 넓이 < 50%) zoneId = null · rev +1", ok(s) and c["zoneId"] is None and c["rev"] == r0 + 1, (s, c.get("zoneId"), c.get("rev"), r0))
    inv(h, "키움")
    s, c = patchc(c["id"], w=480)
    chk("다시 줄이면 zoneId = 구역1 · rev +1", ok(s) and c["zoneId"] == z1.id and c["rev"] == r0 + 2, (s, c.get("zoneId"), c.get("rev")))
    s, c = patchc(c["id"], x=2100 + 300)
    chk("같은 구역 안에서 옮기면 zoneId 그대로 · rev +1", ok(s) and c["zoneId"] == z1.id and c["rev"] == r0 + 3, (s, c.get("zoneId"), c.get("rev")))
    s, c = patchc(c["id"], x=3600)
    chk("구역1에서 구역2로 옮기면 zoneId = 구역2(구역 둘 사이 이동)", ok(s) and c["zoneId"] == z2.id, (s, c.get("zoneId")))
    s, c = patchc(c["id"], x=3100)
    chk("두 구역 사이 빈 곳(어느 구역 위도 50% 미만)으로 옮기면 null", ok(s) and c["zoneId"] is None, (s, c.get("zoneId"), pos(c)))
    inv(h, "구역 사이 이동")

    # 구역을 옮길 때: 그 위 카드가 같은 양만큼 같이 옮겨진다(F5-Q3(구역을 옮길 때 카드)) — zoneId 그대로, rev +1
    h2 = new_board(A, "cz-move")
    za = mkzone(h2, 2000, 2000, 1000, 1000)
    k1 = ocard(h2, 2100, 2100)
    k2 = ocard(h2, 2100 + 500, 2100)
    k_far = ocard(h2, 9000, 9000)
    start = {i: (rect(c), c["rev"]) for i, c in cards_of(A, h2).items()}

    def shifted(cards, k, dx, dy, revs):
        (x, y, w, hh), rev = start[k["id"]]
        c = cards[k["id"]]
        return c["zoneId"] == za.id and rect(c) == (x + dx, y + dy, w, hh) and c["rev"] == rev + revs

    s, zb = zpatch(za.id, x=8000)
    after = cards_of(A, h2)
    chk("구역을 옮기면 위 카드 둘이 같은 양(+6000, 0)만큼 같이 옮겨짐 · zoneId·크기 그대로 · rev +1", ok(s) and shifted(after, k1, 6000, 0, 1) and shifted(after, k2, 6000, 0, 1), [(rect(after[k["id"]]), after[k["id"]]["zoneId"], after[k["id"]]["rev"]) for k in (k1, k2)])
    chk("구역이 안 건드린 먼 카드는 자리·rev 그대로", (rect(after[k_far["id"]]), after[k_far["id"]]["rev"]) == start[k_far["id"]], (after[k_far["id"]], start[k_far["id"]]))
    inv(h2, "구역을 카드와 함께 옮김")
    s, zb = zpatch(za.id, x=2000)
    after = cards_of(A, h2)
    chk("구역을 되돌리면 두 카드도 같은 만큼 되돌아옴 · zoneId 그대로 · rev +1", ok(s) and shifted(after, k1, 0, 0, 2) and shifted(after, k2, 0, 0, 2), [(rect(after[k["id"]]), after[k["id"]]["zoneId"], after[k["id"]]["rev"]) for k in (k1, k2)])
    s, zb = zpatch(za.id, name="이름만")
    chk("구역 이름만 고치면 카드 rev 그대로", shifted(cards_of(A, h2), k1, 0, 0, 2), cards_of(A, h2)[k1["id"]])
    # 카드가 구역을 나감 = 카드를 직접 옮김(구역을 옮기거나 줄여서는 안 나감) / 들어옴 = 밖에 둔 카드를 구역을 키워 덮음
    kx = ocard(h2, 2100, 2550)
    chk("전제: 구역 위의 카드", kx["zoneId"] == za.id, kx["zoneId"])
    s, c = patchc(kx["id"], x=100, y=7000)
    chk("카드를 직접 구역 밖으로 옮기면 zoneId = null · rev +1", ok(s) and c["zoneId"] is None and c["rev"] == kx["rev"] + 1, (s, c))
    s, c = patchc(kx["id"], x=3300, y=2550)
    chk("전제: 구역 오른쪽 밖에 둔 카드는 zoneId null", ok(s) and c["zoneId"] is None, (s, c))
    r_out = D(c).get("rev", 0)
    s, zb = zpatch(za.id, w=1800)
    c = cards_of(A, h2)[kx["id"]]
    chk("밖에 둔 카드를 구역을 키워 덮으면 zoneId = 구역 · 자리·크기 그대로(밀지 않음) · rev +1", ok(s) and c["zoneId"] == za.id and rect(c) == (3300, 2550, 480, 420) and c["rev"] == r_out + 1, (s, c, r_out))
    inv(h2, "밖의 카드를 구역을 키워 덮음")
    zpatch(za.id, w=1000)
    closec(kx["id"])
    # 키워서 카드가 들어옴
    far_c = ocard(h2, 3100, 2100)  # 구역(2000~3000) 오른쪽 밖 — 겹침 100/480 = 20.8% (구역 아님)
    chk("전제: 구역에 20%만 걸친 카드는 zoneId null", far_c["zoneId"] is None, far_c["zoneId"])
    s, zb = zpatch(za.id, w=1400)
    c = cards_of(A, h2)[far_c["id"]]
    chk("구역을 키워 카드가 들어오면(100% 안) zoneId = 구역 · rev +1", ok(s) and c["zoneId"] == za.id and c["rev"] == far_c["rev"] + 1, (c["zoneId"], c["rev"], far_c["rev"]))
    s, zb = zpatch(za.id, w=1000)
    c = cards_of(A, h2)[far_c["id"]]
    chk("구역을 줄이면 맞추지 않은 카드는 크기 그대로 안으로 밀려 들어옴(x = 3000 - 8 - 480) · zoneId 그대로 · rev +1", ok(s) and rect(c) == (2512, 2100, 480, 420) and c["zoneId"] == za.id and c["rev"] == far_c["rev"] + 2, (s, c, far_c["rev"]))
    deny("카드가 안 들어가는 폭(400)으로 구역 줄이기", 400, h2, lambda: zpatch(za.id, w=400))
    deny("카드가 안 들어가는 높이(400)로 구역 줄이기", 400, h2, lambda: zpatch(za.id, h=400))
    inv(h2, "구역 키움·줄임")
    # 구역 둘 사이 이동: 한 구역을 다른 구역 자리로
    zc = mkzone(h2, 5000, 2000, 1000, 1000)
    kc = ocard(h2, 5100, 2100)
    chk("전제: 구역 c 위의 카드", kc["zoneId"] == zc.id, kc["zoneId"])
    s, _ = zpatch(zc.id, y=4000)
    c = cards_of(A, h2)[kc["id"]]
    chk("구역 c를 아래로 옮기면 그 카드도 +2000 아래로 · zoneId 그대로 · rev +1", ok(s) and rect(c) == (5100, 4100, 480, 420) and c["zoneId"] == zc.id and c["rev"] == kc["rev"] + 1, (s, c, kc["rev"]))
    # 구역 만들기가 이미 있는 카드를 덮음
    kd = ocard(h2, 9000, 5000)
    r_before = getc(kd["id"])[1]["rev"]
    ze = mkzone(h2, 8900, 4900, 1000, 1000)
    c = getc(kd["id"])[1]
    chk("카드가 있는 곳에 구역을 새로 만들면 그 카드 zoneId = 새 구역 · rev +1", c["zoneId"] == ze.id and c["rev"] == r_before + 1, (c["zoneId"], c["rev"], r_before))
    # 구역 지우기
    s, _ = zdel(ze.id)
    c = getc(kd["id"])[1]
    chk("구역을 지우면 카드는 남고 zoneId = null · rev +1", s == 200 and c["zoneId"] is None and c["rev"] == r_before + 2, (s, c["zoneId"], c["rev"]))
    inv(h2, "구역 지움")
    # 모아 보기 카드도 같은 규칙(zoneId는 계산되지만 방문자에게는 안 줌)
    zr = mkzone(h2, -300, -300, 1000, 1000, [("B", 20)])
    root = root_of(h2)
    chk("모아 보기 카드(0,0 420x480)가 구역 위면 zoneId = 구역(약속은 일반 카드와 같은 계산)", root["zoneId"] == zr.id, root["zoneId"], extra=True)
    inv(h2, "모아 보기 카드가 구역 위")
    s, rv = U("B").call("GET", f"/boards/{h2}")
    chk("[새는 곳] 그래도 모아 보기 카드는 방문자에게 안 보임(목록·읽기 404)", s == 200 and root["id"] not in [c["id"] for c in rv["cards"]] and getc(root["id"], U("B"))[0] == 404, (s, [c["kind"] for c in D(rv).get("cards", [])]))
    s, _ = patchc(root["id"], x=5000)
    chk("모아 보기 카드를 옮기면 zoneId 다시 계산(null)", getc(root["id"])[1]["zoneId"] is None, "")
    inv(h2, "모아 보기 카드를 옮김")


def cards_visitor_zone():
    # 방문자가 카드를 옮길 때 zoneId·구역 사이 이동
    A = E.A
    tr = mktree()
    h = new_board(A, "cz-v")
    z1 = mkzone(h, 2000, 2000, 1500, 1500, [("C", 20), ("D", 30)])
    z2 = mkzone(h, 4000, 2000, 1500, 1500, [("C", 20)])
    c1 = ocard(h, 2100, 2100, nodeId=tr.shr)
    c2 = ocard(h, 4100, 2100, nodeId=tr.shr)
    for u, cid in (("C", c1["id"]), ("D", c1["id"])):
        s, c = patchc(cid, c=U(u), x=2400, y=2300)
        chk(f"{u}가 구역 안에서 카드를 옮김 = 200 · zoneId 그대로 · rev +1", ok(s) and c["zoneId"] == z1.id, (s, c))
    s, c = patchc(c1["id"], c=U("C"), x=4100)
    chk("[새는 곳] 방문자 C(두 구역 모두 조작)가 카드를 다른 구역으로 옮김 = 400(구역 사이 이동은 주인만)", s == 400, (s, D(c).get("zoneId")))
    s, c = patchc(c1["id"], c=U("C"), x=100, y=100)
    chk("[새는 곳] 방문자가 카드를 구역 밖으로 옮김 = 400", s == 400, s)
    s, c = patchc(c1["id"], c=U("C"), x=2000 - 241)
    chk("[새는 곳] 방문자가 카드를 구역에 49.79%만 걸치게 옮김(겹침 239/480) = 400", s == 400, s)
    s, c = patchc(c1["id"], c=U("C"), x=2000 - 240)
    chk("방문자가 카드를 구역에 정확히 50% 걸치게 옮김(겹침 240/480) = 200(아직 구역 위)", ok(s) and c["zoneId"] == z1.id, (s, D(c).get("zoneId")))
    s, c = patchc(c1["id"], c=U("C"), x=2400, y=2300)
    s, c = patchc(c1["id"], c=U("C"), w=4000)
    chk("[새는 곳] 방문자가 카드를 구역 밖으로 넘치게 키움(구역 위 50% 미만) = 400", s == 400, s)
    chk("거절된 요청 뒤 카드 자리·구역 그대로", (lambda q: (q["x"], q["y"], q["zoneId"]) == (2400, 2300, z1.id))(getc(c1["id"])[1]), getc(c1["id"])[1])
    s, c = patchc(c1["id"], x=4100, y=2100)
    chk("주인은 구역 사이로 옮길 수 있음(구역 2)", ok(s) and c["zoneId"] == z2.id, (s, c.get("zoneId")))
    s, c = patchc(c1["id"], c=U("C"), x=4200)
    chk("카드가 구역 2로 간 뒤 C는 구역 2 안에서 옮길 수 있음", ok(s) and c["zoneId"] == z2.id, (s, c))
    s, c = patchc(c1["id"], c=U("D"), x=4200)
    chk("[새는 곳] D는 구역 2에 없으므로 구역 2의 카드를 못 옮김 = 404", s == 404, s)
    inv(h, "방문자 이동 뒤")
    leak_check(h, "방문자 이동 뒤")


def mktree():
    # 폴더 구조: par -> [shr(공유 뿌리) -> [shr_f -> deep -> leaf.sh, s.sh], sib(형제) -> sib.sh] · top = 루트 폴더(어느 것의 아래도 아님)
    A = E.A
    t = SimpleNamespace()
    t.dev = mk_node(A, "FOLDER", uniq("dev"), dev=MAIN)  # 트리마다 장비 폴더를 따로(다른 시험의 공유가 위로 이어지지 않게)
    t.par = mk_node(A, "FOLDER", "par", parent=t.dev)
    t.shr = mk_node(A, "FOLDER", "shr", parent=t.par)
    t.shr_f = mk_node(A, "FOLDER", "shr_f", parent=t.shr)
    t.deep = mk_node(A, "FOLDER", "deep", parent=t.shr_f)
    t.leaf = mk_node(A, "SCRIPT", "leaf.sh", parent=t.deep, content=LOOP)
    t.shr_s = mk_node(A, "SCRIPT", "s.sh", parent=t.shr, content=LOOP)
    t.sib = mk_node(A, "FOLDER", "sib", parent=t.par)
    t.sib_s = mk_node(A, "SCRIPT", "sib.sh", parent=t.sib, content=LOOP)
    t.top = mk_node(A, "FOLDER", "top")
    t.inside = [t.shr, t.shr_f, t.deep, t.leaf, t.shr_s]
    t.outside = [t.par, t.sib, t.sib_s, t.top, t.dev]
    return t


def pv(**kw):
    # PATCH /nodes 본문: 필드마다 {valid, value} 모양(patch.Field)
    return {k: {"valid": True, "value": v} for k, v in kw.items()}


def nstatus(u, nid):
    return U(u).call("GET", f"/nodes/{nid}")[0]


# ============================================================ 방문자의 탁자 읽기
def read_visitor():
    A = E.A
    tr = mktree()
    h = new_board(A, "read")
    z1 = mkzone(h, 2000, 2000, 3500, 1500, [("B", 10), ("C", 20), ("D", 30)])
    z2 = mkzone(h, 7000, 2000, 1500, 1500, [("B", 30)])
    z3 = mkzone(h, 9500, 2000, 1500, 1500, [("D", 10)])
    f1 = ocard(h, 2100, 2100, nodeId=tr.shr)
    fdev = ocard(h, 2700, 2100, kind="device", **dev_kw("/data"))
    fimg = ocard(h, 3400, 2100, kind="image", **dev_kw("/data/a.png"))
    fvid = ocard(h, 4000, 2100, kind="video", **dev_kw("/data/a.mp4"))
    f2 = ocard(h, 7100, 2100, nodeId=tr.shr_f)
    f3 = ocard(h, 100, 2100, nodeId=tr.top)
    f_list = ocard(h, 2100, 2700)  # 루트 목록을 보는 폴더 카드(nodeId 없음) — S3-Q2
    f_z3 = ocard(h, 9600, 2100, nodeId=tr.deep)
    root = root_of(h)
    s, root = patchc(root["id"], x=3000, y=2700)  # 모아 보기 카드를 구역 1 위로
    chk("전제: 루트 목록 카드·모아 보기 카드가 구역 1 위(zoneId = 구역 1)", f_list["zoneId"] == z1.id and root["zoneId"] == z1.id and f3["zoneId"] is None, (f_list["zoneId"], root["zoneId"], f3["zoneId"]))
    chk("전제: 루트 목록 카드의 rootNodeId = null(공유 뿌리 없음)", f_list["rootNodeId"] is None and f_list["nodeId"] is None, (f_list["rootNodeId"], f_list["nodeId"]))
    chk("주인이 보는 카드 JSON: level = 40 · rootNodeId·rootPath 키가 있음", all(c["level"] == 40 and "rootNodeId" in c and "rootPath" in c for c in board_of(A, h)["cards"]), "")
    b, exp = visitor_view(h)
    ids = {"f1": f1["id"], "fdev": fdev["id"], "fimg": fimg["id"], "fvid": fvid["id"], "f2": f2["id"], "f3": f3["id"], "f_list": f_list["id"], "f_z3": f_z3["id"], "root": root["id"]}
    chk("방문자 B가 보는 카드 = 구역 1의 네 카드(10) + 구역 2의 카드(30) — 계산한 기대", exp["B"] == {ids["f1"]: 10, ids["fdev"]: 10, ids["fimg"]: 10, ids["fvid"]: 10, ids["f2"]: 30}, exp["B"])
    sb, vb = U("B").call("GET", f"/boards/{h}")
    got = {c["id"]: c for c in D(vb).get("cards", [])}
    chk("B의 탁자 읽기 = 위 다섯 카드만 · 각 카드의 level", sb == 200 and {i: c["level"] for i, c in got.items()} == exp["B"], {i: c["level"] for i, c in got.items()})
    chk("[새는 곳] 구역 밖 카드·루트 목록 카드·모아 보기 카드·남의 구역 카드(구역 3)는 목록에 없음", not ({ids["f3"], ids["f_list"], ids["root"], ids["f_z3"]} & set(got)), set(got))
    for nm in ("f3", "f_list", "root", "f_z3"):
        chk(f"[새는 곳] B가 {nm}를 GET /cards/:id = 404", getc(ids[nm], U("B"))[0] == 404, getc(ids[nm], U("B"))[0])
    s, cb = getc(ids["f1"], U("B"))
    chk("보이는 카드 GET = 200 · 목록의 항목과 같음 · level 10 · rootNodeId = 뿌리 폴더", s == 200 and cb == got[ids["f1"]] and cb["level"] == 10 and cb["rootNodeId"] == tr.shr, (s, cb))
    chk("장비 카드의 rootPath = 연 자리('/data') · 이미지 카드의 rootPath = 그 파일", got[ids["fdev"]]["rootPath"] == "/data" and got[ids["fimg"]]["rootPath"] == "/data/a.png", (got[ids["fdev"]]["rootPath"], got[ids["fimg"]]["rootPath"]))
    chk("방문자 B의 zones[]에 zones 1·2만 · 구역 3 없음", {z["id"] for z in D(vb).get("zones", [])} == {z1.id, z2.id}, D(vb).get("zones"))
    sc, vc = U("C").call("GET", f"/boards/{h}")
    chk("C(구역 1 조작)의 카드 = 구역 1의 네 카드(20)만", {c["id"]: c["level"] for c in D(vc).get("cards", [])} == {ids["f1"]: 20, ids["fdev"]: 20, ids["fimg"]: 20, ids["fvid"]: 20}, {c["id"]: c["level"] for c in D(vc).get("cards", [])})
    sd, vd = U("D").call("GET", f"/boards/{h}")
    chk("D(구역 1 편집·구역 3 보기)의 카드 = 구역 1의 네 카드(30) + 구역 3의 카드(10)", {c["id"]: c["level"] for c in D(vd).get("cards", [])} == {ids["f1"]: 30, ids["fdev"]: 30, ids["fimg"]: 30, ids["fvid"]: 30, ids["f_z3"]: 10}, {c["id"]: c["level"] for c in D(vd).get("cards", [])})
    sx, vx = U("X").call("GET", f"/boards/{h}")
    chk("[새는 곳] X는 탁자 읽기 404 · 모든 카드 GET 404", sx == 404 and all(getc(i, U("X"))[0] == 404 for i in ids.values()), (sx, [getc(i, U("X"))[0] for i in ids.values()]))
    leak_check(h, "처음")

    # 카드가 구역을 드나드는 순간
    s, _ = patchc(f1["id"], x=100, y=100)
    chk("[새는 곳] 주인이 카드를 구역 밖으로 빼면 B·C·D 모두 그 카드가 바로 404", all(getc(f1["id"], U(k))[0] == 404 for k in "BCD"), [getc(f1["id"], U(k))[0] for k in "BCD"])
    leak_check(h, "카드를 구역 밖으로")
    s, _ = patchc(f1["id"], x=2100, y=2100)
    chk("다시 구역 안으로 넣으면 B가 바로 읽음(level 10)", D(getc(f1["id"], U("B"))[1]).get("level") == 10, getc(f1["id"], U("B")))
    # 구역 사이 이동 · 구역 삭제 · 사람 빼기
    s, _ = patchc(f1["id"], x=7100, y=2700)
    chk("카드를 구역 1에서 구역 2로 옮기면 B 단계 = 30 · C·D는 404(구역 2에 없음)", D(getc(f1["id"], U("B"))[1]).get("level") == 30 and getc(f1["id"], U("C"))[0] == 404 and getc(f1["id"], U("D"))[0] == 404, [getc(f1["id"], U(k))[0] for k in "BCD"])
    s, _ = patchc(f1["id"], x=2100, y=2100)
    s, _ = zdel(z3.id)
    chk("[새는 곳] 구역 3을 지우면 D의 구역 3 카드가 바로 404", getc(f_z3["id"], U("D"))[0] == 404, getc(f_z3["id"], U("D"))[0])
    zput(z1.id, [("B", 10), ("D", 30)])
    chk("[새는 곳] 구역 1에서 C를 빼면 C는 구역 1 카드가 바로 404 · 탁자 읽기도 404", getc(f1["id"], U("C"))[0] == 404 and U("C").call("GET", f"/boards/{h}")[0] == 404, (getc(f1["id"], U("C"))[0], U("C").call("GET", f"/boards/{h}")[0]))
    zput(z1.id, [("B", 10), ("C", 10), ("D", 30)])
    chk("구역 1의 C를 보기(10)로 바꾸면 C가 보는 level = 10", D(getc(f1["id"], U("C"))[1]).get("level") == 10, getc(f1["id"], U("C")))
    closec(f2["id"])
    chk("카드를 닫으면(지워지면) B가 바로 404", getc(f2["id"], U("B"))[0] == 404, "")
    leak_check(h, "여러 변화 뒤")
    inv(h, "읽기 시험 뒤")


# ============================================================ 권한 표(폴더)
def perm_nodes():
    A = E.A
    tr = mktree()
    h = new_board(A, "perm-n")
    mkzone(h, 2000, 2000, 3000, 1500, [("B", 10), ("C", 20), ("D", 30)])
    ocard(h, 2100, 2100, nodeId=tr.shr)
    c = lambda u: U(u)

    # 읽기 — 보기(10) 이상
    table("노드 목록 GET /nodes?parentId=뿌리(shr)", X4("ok", "ok", "ok"), lambda u: c(u).call("GET", f"/nodes?parentId={tr.shr}")[0])
    table("노드 목록 GET /nodes?parentId=아래 폴더(shr_f)", X4("ok", "ok", "ok"), lambda u: c(u).call("GET", f"/nodes?parentId={tr.shr_f}")[0])
    table("노드 읽기 GET /nodes/:id 뿌리(shr)", X4("ok", "ok", "ok"), lambda u: nstatus(u, tr.shr))
    table("노드 읽기 GET /nodes/:id 깊은 스크립트(leaf)", X4("ok", "ok", "ok"), lambda u: nstatus(u, tr.leaf))
    s, lst = U("B").call("GET", f"/nodes?parentId={tr.shr}")
    chk("B의 뿌리 목록 = 자식 shr_f·s.sh 둘만(형제·부모는 없음)", {x["id"] for x in L(lst)} == {tr.shr_f, tr.shr_s}, [x["id"] for x in L(lst)])
    s, n = U("B").call("GET", f"/nodes/{tr.shr}")
    chk("뿌리 노드 읽기: permission = 10 · 부모는 못 봄(parentVisible = false)", D(n).get("permission") == 10 and D(n).get("parentVisible") is False, (s, D(n).get("permission"), D(n).get("parentVisible")))
    chk("아래 노드의 permission = 구역 단계(C 20·D 30) · 소유자 닉네임이 보임", D(U("C").call("GET", f"/nodes/{tr.shr_f}")[1]).get("permission") == 20 and D(U("D").call("GET", f"/nodes/{tr.shr_f}")[1]).get("permission") == 30 and D(U("D").call("GET", f"/nodes/{tr.shr_f}")[1]).get("ownerNickname") == "zchk-a", "")
    s, root_list = U("B").call("GET", "/nodes")
    chk("방문자의 GET /nodes(parentId 없음) = 자기 루트만(주인의 노드가 안 섞임)", s == 200 and {x["id"] for x in L(root_list)} == {E.b_folder}, [x["id"] for x in L(root_list)])
    # 뿌리 위·뿌리 밖 노드 = 404 (주인은 통제로 성공 확인)
    for nm, nid in [("뿌리 위(par)", tr.par), ("뿌리 밖 형제(sib)", tr.sib), ("뿌리 밖 스크립트(sib.sh)", tr.sib_s), ("다른 루트 폴더(top)", tr.top), ("장비 폴더(dev)", tr.dev)]:
        table(f"[뿌리 밖] 노드 읽기 {nm}", X4(404, 404, 404), lambda u, n=nid: nstatus(u, n))
        if nid != tr.sib_s:
            table(f"[뿌리 밖] 노드 목록 parentId={nm}", X4(404, 404, 404), lambda u, n=nid: c(u).call("GET", f"/nodes?parentId={n}")[0])

    # 쓰기 — 편집(30)
    table("노드 만들기(폴더, 부모 shr_f)", X4(403, 403, "ok"), lambda u: c(u).call("POST", "/nodes", {"kind": "FOLDER", "name": uniq("nf"), "parentId": tr.shr_f})[0])
    table("노드 만들기(스크립트, 부모 shr)", X4(403, 403, "ok"), lambda u: c(u).call("POST", "/nodes", {"kind": "SCRIPT", "name": uniq("ns"), "parentId": tr.shr, "content": "x"})[0])
    for nm, nid in [("par", tr.par), ("sib", tr.sib), ("top", tr.top)]:
        table(f"[뿌리 밖] 노드 만들기 부모 = {nm}", X4(404, 404, 404), lambda u, n=nid: c(u).call("POST", "/nodes", {"kind": "FOLDER", "name": uniq("no"), "parentId": n})[0])
    s, made = U("D").call("POST", "/nodes", {"kind": "FOLDER", "name": "d-made", "parentId": tr.shr_f})
    chk("방문자(D)가 만든 노드의 소유자 = 부모 소유자(주인 A) · 만든 사람 = D", ok(s) and D(made).get("ownerUserId") == uid_of("A"), (s, D(made).get("ownerUserId")))

    def fresh(parent=None):
        return mk_node(A, "FOLDER", uniq("fr"), parent=parent or tr.shr_f)

    made = {}

    def rename(u):
        made[u] = fresh()
        return c(u).call("PATCH", f"/nodes/{made[u]}", pv(name=uniq("renamed")))[0]

    table("노드 이름 고치기 PATCH /nodes/:id {name}", X4(403, 403, "ok"), rename)
    chk("거절된 이름 고치기 뒤 노드 이름이 그대로(B·C·X)", all(not A.call("GET", f"/nodes/{made[u]}")[1]["name"].startswith("renamed") for u in "BCX"), "")

    def edit(u):
        return c(u).call("PATCH", f"/nodes/{tr.shr_s}", pv(content=f"#!/bin/sh\n# {uniq('e')}\nexit 0\n"))[0]

    s_before = A.call("GET", f"/nodes/{tr.shr_s}")[1]["content"]
    table("스크립트 내용 고치기 PATCH /nodes/:id {content}", X4(403, 403, "ok"), edit, ctl=False)
    table("[뿌리 밖] 스크립트 내용 고치기(sib.sh)", X4(404, 404, 404), lambda u: c(u).call("PATCH", f"/nodes/{tr.sib_s}", pv(content="hack"))[0], ctl=False)
    chk("[새는 곳] 뿌리 밖 스크립트 내용은 그대로", A.call("GET", f"/nodes/{tr.sib_s}")[1]["content"] == LOOP, "")
    table("[뿌리 밖] 노드 이름 고치기(sib)", X4(404, 404, 404), lambda u: c(u).call("PATCH", f"/nodes/{tr.sib}", pv(name="hack"))[0], ctl=False)

    made2 = {}

    def delete(u):
        made2[u] = fresh()
        return c(u).call("DELETE", f"/nodes/{made2[u]}")[0]

    table("노드 지우기 DELETE /nodes/:id", X4(403, 403, "ok"), delete)
    chk("[새는 곳] 거절된 지우기 뒤 노드가 남아 있음(B·C·X)", all(A.call("GET", f"/nodes/{made2[u]}")[0] == 200 for u in "BCX"), [A.call("GET", f"/nodes/{made2[u]}")[0] for u in "BCX"])
    chk("D가 지운 노드는 사라짐", A.call("GET", f"/nodes/{made2['D']}")[0] == 404, "")
    table("[뿌리 밖] 노드 지우기(sib.sh)", X4(404, 404, 404), lambda u: c(u).call("DELETE", f"/nodes/{tr.sib_s}")[0], ctl=False)
    chk("[새는 곳] 뿌리 밖 노드는 그대로(sib.sh 있음)", A.call("GET", f"/nodes/{tr.sib_s}")[0] == 200, "")

    # 이동 — 뿌리 안 -> 밖 / 밖 -> 안
    mv = {}

    def move_out(u):
        mv[u] = fresh()
        return c(u).call("PATCH", f"/nodes/{mv[u]}", pv(parentId=tr.sib))[0]

    table("노드 옮기기: 뿌리 안 노드를 뿌리 밖 폴더(sib)로", X4(403, 403, 404), move_out)
    chk("[새는 곳] 거절된 이동 뒤 노드가 그대로 shr_f 아래(B·C·D·X)", all(A.call("GET", f"/nodes/{mv[u]}")[1]["parentId"] == tr.shr_f for u in "BCDX"), [A.call("GET", f"/nodes/{mv[u]}")[1]["parentId"] for u in "BCDX"])

    def move_in(u):
        n = fresh(tr.sib)
        return c(u).call("PATCH", f"/nodes/{n}", pv(parentId=tr.shr_f))[0]

    table("[뿌리 밖] 노드 옮기기: 뿌리 밖 노드를 뿌리 안(shr_f)으로", X4(404, 404, 404), move_in)

    moved_root = {}

    def move_root(u):
        n = moved_root[u] = fresh()
        return c(u).call("PATCH", f"/nodes/{n}", pv(parentId=None))[0]

    table("노드를 루트로 옮기기(소유자만)", X4(403, 403, 403), move_root)
    chk("[새는 곳] 거절된 루트 이동 뒤 노드가 그대로 shr_f 아래(B·C·D·X)", all(A.call("GET", f"/nodes/{moved_root[u]}")[1]["parentId"] == tr.shr_f for u in "BCDX"), [A.call("GET", f"/nodes/{moved_root[u]}")[1]["parentId"] for u in "BCDX"])

    # 복사
    table("노드 복사 POST /nodes/:id/copy: 뿌리 안 스크립트를 뿌리 안 폴더로", X4(403, 403, "ok"), lambda u: c(u).call("POST", f"/nodes/{tr.shr_s}/copy", {"parentId": tr.shr_f})[0])
    table("[뿌리 밖] 노드 복사: 뿌리 밖 스크립트를 뿌리 안으로", X4(404, 404, 404), lambda u: c(u).call("POST", f"/nodes/{tr.sib_s}/copy", {"parentId": tr.shr_f})[0])
    table("[뿌리 밖] 노드 복사: 뿌리 안 스크립트를 뿌리 밖(sib)으로", X4(404, 404, 404), lambda u: c(u).call("POST", f"/nodes/{tr.shr_s}/copy", {"parentId": tr.sib})[0])
    for u in "BCD":
        s, b = c(u).call("POST", f"/nodes/{tr.shr_s}/copy", {})
        note(f"방문자 {u}({LV[u]})가 뿌리 안 스크립트를 자기 루트로 복사 = {s}" + (" (복사본은 방문자 자신의 것)" if ok(s) else ""))
    # 장비 후보 목록
    table("GET /workers?nodeId=뿌리 안 스크립트", X4(403, "ok", "ok"), lambda u: c(u).call("GET", f"/workers?nodeId={tr.shr_s}")[0])
    table("[뿌리 밖] GET /workers?nodeId=sib.sh", X4(404, 404, 404), lambda u: c(u).call("GET", f"/workers?nodeId={tr.sib_s}")[0])
    s, runs = U("B").call("GET", f"/nodes/{tr.shr}/runs")
    note(f"GET /nodes/:id/runs(뿌리 노드) = B {s}") if s != 200 else None
    for nm, nid in [("sib", tr.sib), ("par", tr.par)]:
        table(f"[뿌리 밖] GET /nodes/{nm}/runs", X4(404, 404, 404), lambda u, n=nid: c(u).call("GET", f"/nodes/{n}/runs")[0], ctl=False)


# ============================================================ 권한 표(카드)
def perm_cards():
    A = E.A
    tr = mktree()
    h = new_board(A, "perm-c")
    z = mkzone(h, 2000, 2000, 5400, 20000, [("B", 10), ("C", 20), ("D", 30)])
    zb = mkzone(h, 8000, 2000, 2000, 2000, [("B", 10), ("C", 20), ("D", 30)])
    slot = itertools.count(0)

    def card(node=None):
        i = next(slot)
        return ocard(h, 2100 + (i % 10) * 530, 2100 + (i // 10) * 450, nodeId=node or tr.shr)

    c = lambda u: U(u)
    table("카드 읽기 GET /cards/:id", X4("ok", "ok", "ok"), lambda u: getc(card()["id"], c(u))[0])
    table("카드 안 이동(아래 폴더) POST /cards/:id/go {nodeId: shr_f}", X4(403, "ok", "ok"), lambda u: goc(card()["id"], c=c(u), nodeId=tr.shr_f)[0])
    for nm, nid in [("뿌리 위(par)", tr.par), ("뿌리 밖 형제(sib)", tr.sib), ("다른 루트 폴더(top)", tr.top)]:
        table(f"[뿌리 밖] 카드 안 이동 {nm}", X4(403, 403, 403), lambda u, n=nid: goc(card()["id"], c=c(u), nodeId=n)[0])
    table("[뿌리 밖] 카드 안 이동: 루트 목록({root: true})", X4(403, 403, 403), lambda u: goc(card()["id"], c=c(u), root=True)[0])

    def back(u):
        cd = card()
        goc(cd["id"], nodeId=tr.shr_f)  # 주인이 아래로 갔다가
        goc(cd["id"], nodeId=tr.shr)  # 돌아옴 -> 기록 back = [shr, shr_f] · 뿌리 shr
        return goc(cd["id"], c=c(u), step="back")[0]

    table("카드 안 뒤로 {step: back}(기록 = 뿌리 안)", X4(403, "ok", "ok"), back)
    table("카드 자리 PATCH {x: +10}(구역 안)", X4(403, "ok", "ok"), lambda u: (lambda cd: patchc(cd["id"], c=c(u), x=cd["x"] + 10)[0])(card()))
    table("카드 크기 PATCH {w, h}(구역 안)", X4(403, "ok", "ok"), lambda u: patchc(card()["id"], c=c(u), w=600, h=500)[0])
    table("카드 맨 앞으로 PATCH {front: true}", X4(403, "ok", "ok"), lambda u: patchc(card()["id"], c=c(u), front=True)[0])
    table("[구역 밖] 카드를 구역 밖으로 옮기기 PATCH {x: 100}", X4(403, 400, 400), lambda u: patchc(card()["id"], c=c(u), x=100, y=100)[0])
    table("[구역 밖] 카드를 다른 구역(구역 b)으로 옮기기", X4(403, 400, 400), lambda u: patchc(card()["id"], c=c(u), x=8100, y=2100)[0])
    table("[구역 밖] 카드를 구역 밖으로 넘치게 키우기 PATCH {x: 6000, w: 4000}", X4(403, 400, 400), lambda u: patchc(card()["id"], c=c(u), x=6000, w=4000)[0])
    table("새 카드 열기(폴더 카드 위에서, 뿌리 아래 shr_f)", X4(403, "ok", "ok"), lambda u: openc(h, c=c(u), kind="folder", nodeId=tr.shr_f, parentId=card()["id"])[0])
    table("새 카드 열기(폴더 카드 위에서, 뿌리 자체 shr)", X4(403, "ok", "ok"), lambda u: openc(h, c=c(u), kind="folder", nodeId=tr.shr, parentId=card()["id"])[0])
    for nm, nid in [("뿌리 위(par)", tr.par), ("뿌리 밖 형제(sib)", tr.sib), ("다른 루트 폴더(top)", tr.top), ("장비 폴더(dev)", tr.dev)]:
        table(f"[뿌리 밖] 새 카드 열기 {nm}", X4(403, 403, 403), lambda u, n=nid: openc(h, c=c(u), kind="folder", nodeId=n, parentId=card()["id"])[0])
    table("[뿌리 밖] 새 카드 열기: 루트 목록(nodeId 없음)", X4(403, 403, 403), lambda u: openc(h, c=c(u), kind="folder", parentId=card()["id"])[0])
    table("새 카드를 부모 없이 열기(방문자는 부모 필요, 주인은 됨)", X4(403, 403, 403), lambda u: openc(h, c=c(u), kind="folder", nodeId=tr.shr_f)[0])
    table("카드 닫기 DELETE /cards/:id", X4(403, "ok", "ok"), lambda u: closec(card()["id"], c=c(u))[0])
    # 거절된 뒤 카드가 안 바뀜
    cd = card()
    before = getc(cd["id"])[1]
    for u in "BX":
        patchc(cd["id"], c=c(u), x=cd["x"] + 77)
        goc(cd["id"], c=c(u), nodeId=tr.shr_f)
        closec(cd["id"], c=c(u))
    chk("[새는 곳] 보기(B)·없는 사람(X)의 이동·자리·닫기 시도 뒤 카드가 그대로(rev 포함)", getc(cd["id"])[1] == before, (getc(cd["id"])[1], before))
    leak_check(h, "권한 표 뒤")
    inv(h, "권한 표 뒤")


def perm_exec():
    # 실행·종료 — worker가 필요하다
    ensure_worker()
    A = E.A
    tr = mktree()
    h = new_board(A, "perm-x")
    z = mkzone(h, 2000, 2000, 5400, 20000, [("B", 10), ("C", 20), ("D", 30)])
    slot = itertools.count(0)

    def card(node=None):
        i = next(slot)
        return ocard(h, 2100 + (i % 10) * 530, 2100 + (i // 10) * 450, nodeId=node or tr.shr)

    def run(u, node, parent=None, typ="", place=True):
        body = {"nodeId": node, "authKey": E.instkey}
        if typ:
            body["type"] = typ
        if place:
            body["place"] = {"hash": h, "parentId": (parent or card())["id"]}
        return U(u).call("POST", "/processes/exec", body, tab=E.T[u].tab_id)

    uids = []

    def rec(u, **kw):
        s, b = run(u, **kw)
        if ok(s):
            uids.append(b["process"]["uid"])
        return s

    table("실행 POST /processes/exec(뿌리 안 스크립트)", X4(403, "ok", "ok"), lambda u: rec(u, node=tr.shr_s))
    table("편집 실행(type EDIT)은 편집(30) 이상", X4(403, 403, "ok"), lambda u: rec(u, node=tr.shr_s, typ="EDIT"))
    table("[뿌리 밖] 실행: 뿌리 밖 스크립트(sib.sh)", X4(404, 404, 404), lambda u: rec(u, node=tr.sib_s), ctl=False)
    small = ocard(h, 6300, 4500, nodeId=tr.deep)  # 뿌리 = deep (s.sh는 그 아래가 아님)
    table("[뿌리 밖] 실행: 부모 카드의 뿌리(deep) 밖 스크립트(s.sh)", X4(403, 403, 403), lambda u: rec(u, node=tr.shr_s, parent=small), ctl=False)
    table("[구역 밖] 실행: 부모 카드 없이(place 없음)", X4(403, 400, 400), lambda u: rec(u, node=tr.shr_s, place=False), ctl=False)

    def own_board(u):
        s, lst = U(u).call("GET", "/boards")
        body = {"nodeId": tr.shr_s, "authKey": E.instkey, "place": {"hash": lst[0]["hash"], "parentId": None}}
        return U(u).call("POST", "/processes/exec", body, tab=E.T[u].tab_id)[0]

    table("[구역 밖] 실행: 방문자가 자기 탁자(hash)에 놓기", X4(403, 400, 400), own_board, ctl=False)
    # 소유·실행한 사람
    s, b = run("C", tr.shr_s)
    row = prow(D(D(b).get("process")).get("uid")) if ok(s) else None
    chk("방문자(C)가 실행한 process: 소유자 = 노드 주인(A) · 실행한 사람 = C", bool(row) and row["owner"] == uid_of("A") and row["started_by"] == uid_of("C"), row)
    if ok(s):
        uids.append(b["process"]["uid"])
        tc = b["card"]
        chk("그 터미널 카드: 부모 카드의 구역에 놓임 · createdBy = C · level 20", tc["kind"] == "terminal" and tc["zoneId"] == z.id and tc["createdBy"] == uid_of("C") and tc["level"] == 20, tc)
    inv(h, "방문자 실행 뒤")
    leak_check(h, "방문자 실행 뒤")

    # 종료
    pr = {u: D(run("A", tr.shr_s)[1]).get("process", {}).get("uid") for u in "ABCDX"}
    uids += [v for v in pr.values() if v]
    table("종료 요청 POST /processes/kill/:uid", X4(403, "ok", "ok"), lambda u: U(u).call("POST", f"/processes/kill/{pr[u]}", {"force": False}, tab=E.T[u].tab_id)[0], ctl=False)
    chk("거절된 종료 뒤 process는 계속 실행 중(B·X의 것)", all(live_row(prow(pr[u])) and not prow(pr[u])["requested"] for u in "BX"), [prow(pr[u]) for u in "BX"])
    for u in uids:  # 정리: 아직 도는 것은 주인이 끝낸다
        if live_row(prow(u)):
            A.call("POST", f"/processes/kill/{u}", {"force": True}, tab=E.T["A"].tab_id)


# ============================================================ 공유 뿌리
def reach_report(tr, who="B"):
    # who가 닿는 노드(200)와 못 닿는 노드(404)
    names = {tr.par: "par", tr.shr: "shr", tr.shr_f: "shr_f", tr.deep: "deep", tr.leaf: "leaf", tr.shr_s: "shr_s", tr.sib: "sib", tr.sib_s: "sib_s", tr.top: "top"}
    return {names[n]: nstatus(who, n) for n in names}


def reach_is(tr, yes, who="B"):
    got = reach_report(tr, who)
    bad = {k: v for k, v in got.items() if (k in yes) != (v == 200) or (k not in yes and v != 404)}
    return not bad, bad


def root_follow():
    A = E.A
    tr = mktree()
    h = new_board(A, "root-follow")
    z = mkzone(h, 2000, 2000, 3000, 2000, [("B", 10), ("C", 20), ("D", 30)])
    F = ocard(h, 2100, 2100, nodeId=tr.shr)
    chk("전제: 카드의 rootNodeId = 연 폴더(shr)", F["rootNodeId"] == tr.shr and F["nodeId"] == tr.shr, (F["rootNodeId"], F["nodeId"]))
    good, bad = reach_is(tr, {"shr", "shr_f", "deep", "leaf", "shr_s"})
    chk("처음: B가 닿는 노드 = shr와 그 아래 전부 · par·sib·sib.sh·top은 404", good, bad)
    for u in "CD":
        good, bad = reach_is(tr, {"shr", "shr_f", "deep", "leaf", "shr_s"}, u)
        chk(f"처음: {u}도 같은 범위", good, bad)
    good, bad = reach_is(tr, set(), "X")
    chk("[새는 곳] X는 아무 노드도 못 읽음(전부 404)", good, bad)

    # 주인이 카드 안에서 이동 -> 뿌리가 따라가고 방문자가 닿는 범위도 바뀜
    s, c = goc(F["id"], nodeId=tr.shr_f)
    chk("주인이 shr_f로 이동: 카드의 nodeId·rootNodeId = shr_f(뿌리가 따라감)", ok(s) and c["nodeId"] == tr.shr_f and c["rootNodeId"] == tr.shr_f, (s, c.get("nodeId"), c.get("rootNodeId")))
    good, bad = reach_is(tr, {"shr_f", "deep", "leaf"})
    chk("[새는 곳] 주인이 shr_f로 가면 B가 닿는 범위 = shr_f 아래만(shr·s.sh는 404)", good, bad)
    s, c = goc(F["id"], nodeId=tr.sib)
    chk("주인이 뿌리 밖 형제(sib)로 이동: rootNodeId = sib", ok(s) and c["rootNodeId"] == tr.sib, (s, c.get("rootNodeId")))
    good, bad = reach_is(tr, {"sib", "sib_s"})
    chk("그때 B가 닿는 범위 = sib와 그 아래(이전 범위는 404)", good, bad)
    s, c = goc(F["id"], nodeId=tr.par)
    good, bad = reach_is(tr, {"par", "shr", "shr_f", "deep", "leaf", "shr_s", "sib", "sib_s"})
    chk("주인이 위(par)로 이동: B가 닿는 범위 = par와 그 아래 전부(top은 404)", good, bad)
    s, c = goc(F["id"], nodeId=tr.shr)
    good, bad = reach_is(tr, {"shr", "shr_f", "deep", "leaf", "shr_s"})
    chk("다시 shr로: 원래 범위", good, bad)

    # 방문자가 이동하면 뿌리 그대로
    s, c = goc(F["id"], c=U("C"), nodeId=tr.deep)
    chk("방문자 C가 deep으로 이동(뿌리 아래) = 200 · nodeId = deep · rootNodeId는 shr 그대로", ok(s) and c["nodeId"] == tr.deep and c["rootNodeId"] == tr.shr and c["level"] == 20, (s, c.get("nodeId"), c.get("rootNodeId")))
    good, bad = reach_is(tr, {"shr", "shr_f", "deep", "leaf", "shr_s"})
    chk("방문자가 이동해도 B가 닿는 범위는 그대로(shr_s도 200)", good, bad)
    s, c = goc(F["id"], c=U("D"), nodeId=tr.shr_s)
    chk("방문자는 스크립트 노드로는 못 감(폴더가 아님) = 거절(400대)", reject(s), s, extra=True)
    s, c = goc(F["id"], c=U("D"), nodeId=tr.shr)
    chk("방문자는 뿌리 자체로 돌아갈 수 있음", ok(s) and c["rootNodeId"] == tr.shr, (s, c.get("rootNodeId")))

    # 루트 목록으로 -> 카드가 방문자에게 안 보이고 아래 노드도 404
    s, c = goc(F["id"], root=True)
    chk("주인이 루트 목록으로 이동: nodeId = null · rootNodeId = null", ok(s) and c["nodeId"] is None and c["rootNodeId"] is None, (s, c.get("nodeId"), c.get("rootNodeId")))
    for u in "BCD":
        chk(f"[새는 곳] 루트 목록이 된 카드: {u}의 GET /cards/:id = 404 · 목록에 없음", getc(F["id"], U(u))[0] == 404 and F["id"] not in [x["id"] for x in D(U(u).call("GET", f"/boards/{h}")[1]).get("cards", [])], getc(F["id"], U(u))[0])
    good, bad = reach_is(tr, set())
    chk("[새는 곳] 루트 목록이 된 뒤 B는 어떤 노드도 못 읽음(공유 끊김)", good, bad)
    s, c = U("C").call("GET", f"/nodes?parentId={tr.shr}")
    chk("[새는 곳] 루트 목록이 된 뒤 C의 노드 목록 = 404", s == 404, s)
    s, c = goc(F["id"], c=U("C"), nodeId=tr.shr)
    chk("[새는 곳] 루트 목록이 된 카드를 C가 움직이려 하면 404", s == 404, s)
    leak_check(h, "루트 목록 상태")
    s, c = goc(F["id"], nodeId=tr.shr)
    good, bad = reach_is(tr, {"shr", "shr_f", "deep", "leaf", "shr_s"})
    chk("주인이 다시 shr로: 공유가 돌아옴", ok(s) and good, bad)
    inv(h, "공유 뿌리 이동")


def root_history():
    A = E.A
    tr = mktree()
    h = new_board(A, "root-hist")
    mkzone(h, 2000, 2000, 5000, 2000, [("B", 10), ("C", 20), ("D", 30)])
    # 뒤로 기록에 뿌리 밖(sib)이 있음
    F = ocard(h, 2100, 2100, nodeId=tr.shr)
    goc(F["id"], nodeId=tr.sib)
    goc(F["id"], nodeId=tr.shr)
    s0, c0 = getc(F["id"])
    chk("전제: 기록 back = [shr, sib] · 지금 shr", c0["state"]["back"] == [str(tr.shr), str(tr.sib)] and c0["nodeId"] == tr.shr, c0["state"])
    s, c = goc(F["id"], c=U("C"), step="back")
    chk("[새는 곳] C의 뒤로가 뿌리 밖(sib)을 가리키면 403", s == 403, (s, D(c).get("nodeId")))
    s1, c1 = getc(F["id"])
    chk("그때 카드의 기록(state)·위치·rev가 안 바뀜", c1["state"] == c0["state"] and c1["nodeId"] == c0["nodeId"] and c1["rev"] == c0["rev"], (c1["state"], c0["state"]))
    s, c = goc(F["id"], c=U("D"), step="back")
    chk("[새는 곳] D도 마찬가지로 403 · 기록 그대로", s == 403 and getc(F["id"])[1]["state"] == c0["state"], s)
    # 앞으로 기록에 뿌리 밖
    G = ocard(h, 2700, 2100, nodeId=tr.shr)
    goc(G["id"], nodeId=tr.sib)
    goc(G["id"], step="back")
    g0 = getc(G["id"])[1]
    chk("전제: 기록 fwd = [sib] · 지금 shr · 뿌리 shr", g0["state"]["fwd"] == [str(tr.sib)] and g0["nodeId"] == tr.shr and g0["rootNodeId"] == tr.shr, g0["state"])
    s, c = goc(G["id"], c=U("C"), step="fwd")
    chk("[새는 곳] C의 앞으로가 뿌리 밖(sib)을 가리키면 403 · 기록 그대로", s == 403 and getc(G["id"])[1]["state"] == g0["state"] and getc(G["id"])[1]["rev"] == g0["rev"], (s, getc(G["id"])[1]["state"]))
    s, c = goc(G["id"], step="fwd")
    chk("주인은 같은 앞으로가 됨(뿌리 sib로 따라감)", ok(s) and c["nodeId"] == tr.sib and c["rootNodeId"] == tr.sib, (s, c.get("nodeId")))
    # 뿌리 안 기록은 방문자도 이동
    H = ocard(h, 3300, 2100, nodeId=tr.shr)
    goc(H["id"], nodeId=tr.shr_f)
    goc(H["id"], nodeId=tr.shr)  # 기록 back = [shr, shr_f] · 뿌리 shr
    s, c = goc(H["id"], c=U("C"), step="back")
    chk("뿌리 안 기록(back = [shr, shr_f])은 C가 뒤로 감(shr_f로) · 뿌리는 shr 그대로", ok(s) and c["nodeId"] == tr.shr_f and c["rootNodeId"] == tr.shr, (s, c.get("nodeId"), c.get("rootNodeId")))
    s, c = goc(H["id"], c=U("D"), step="fwd")
    chk("뿌리 안 기록(fwd = [shr])은 D가 앞으로 감(shr로)", ok(s) and c["nodeId"] == tr.shr, (s, c.get("nodeId")))
    s, c = goc(H["id"], c=U("C"), step="fwd")
    chk("더 갈 곳이 없으면 400", s == 400, s)
    s, c = goc(H["id"], c=U("B"), step="back")
    chk("보기(B)는 뒤로도 못 감 = 403", s == 403, s)
    inv(h, "기록 시험")


def root_levels():
    # 같은 폴더가 구역 둘에 있고 단계가 다르면 높은 쪽(S3-Q1), 카드가 구역을 나가면 그 순간 노드 404
    A = E.A
    tr = mktree()
    h = new_board(A, "root-levels")
    z1 = mkzone(h, 2000, 2000, 1500, 1500, [("B", 10), ("C", 30)])
    z2 = mkzone(h, 5000, 2000, 1500, 1500, [("B", 30), ("C", 10)])
    f1 = ocard(h, 2100, 2100, nodeId=tr.shr)
    f2 = ocard(h, 5100, 2100, nodeId=tr.shr)
    chk("전제: 같은 폴더(shr)를 보는 카드가 구역 1·2에 하나씩", f1["zoneId"] == z1.id and f2["zoneId"] == z2.id, (f1["zoneId"], f2["zoneId"]))
    for u in "BC":
        s, n = U(u).call("GET", f"/nodes/{tr.shr_f}")
        chk(f"{u}: 같은 폴더가 구역마다 단계가 달라도(10·30) 노드 단계 = 높은 쪽 30", D(n).get("permission") == 30, (s, D(n).get("permission")))
    table("높은 쪽 단계가 적용되는 쓰기: 노드 만들기(B·C 둘 다 30이 됨)", {"B": "ok", "C": "ok", "D": 404, "X": 404}, lambda u: U(u).call("POST", "/nodes", {"kind": "FOLDER", "name": uniq("lv"), "parentId": tr.shr_f})[0], ctl=True)
    # 카드 단계는 카드마다(이동 같은 카드 조작은 카드가 놓인 구역의 단계)
    s1, _ = goc(f1["id"], c=U("B"), nodeId=tr.shr_f)
    s2, c2 = goc(f2["id"], c=U("B"), nodeId=tr.shr_f)
    chk("카드 조작은 그 카드의 구역 단계: B는 구역 1 카드(10)에서 403 · 구역 2 카드(30)에서 이동 성공", s1 == 403 and ok(s2), (s1, s2))
    s, _ = goc(f2["id"], c=U("B"), nodeId=tr.shr)
    # 구역 2의 카드가 구역을 나가면 B의 노드 단계가 10으로 돌아감
    s, _ = patchc(f2["id"], x=100, y=100)
    s, n = U("B").call("POST", "/nodes", {"kind": "FOLDER", "name": uniq("lv"), "parentId": tr.shr_f})
    chk("[새는 곳] 높은 단계 카드가 구역을 나가면 B의 쓰기가 바로 403(남은 카드는 10)", s == 403, s)
    s, n = U("B").call("GET", f"/nodes/{tr.shr_f}")
    chk("그래도 읽기는 됨(구역 1의 10)", s == 200 and n["permission"] == 10, (s, n.get("permission")))

    # 카드가 구역을 나가는 그 순간 노드 404 (카드 하나뿐)
    h2 = new_board(A, "root-leave")
    mkzone(h2, 2000, 2000, 1500, 1500, [("B", 20)])
    z2b = mkzone(h2, 5000, 2000, 1500, 1500, [("B", 20)])
    f = ocard(h2, 2100, 2100, nodeId=tr.top)
    good, bad = reach_is(tr, {"top"})
    chk("전제: 카드가 구역 안에 있으면 B가 top 노드를 읽음", nstatus("B", tr.top) == 200, nstatus("B", tr.top))
    patchc(f["id"], x=100, y=100)
    chk("[새는 곳] 카드가 구역을 나가면 그 순간 노드 읽기 404 · 목록 404", nstatus("B", tr.top) == 404 and U("B").call("GET", f"/nodes?parentId={tr.top}")[0] == 404, (nstatus("B", tr.top), U("B").call("GET", f"/nodes?parentId={tr.top}")[0]))
    patchc(f["id"], x=2100, y=2100)
    chk("다시 들어오면 읽음", nstatus("B", tr.top) == 200, nstatus("B", tr.top))
    patchc(f["id"], x=5100, y=2100)
    chk("다른 구역(B도 20)으로 가도 읽음(구역이 바뀌어도 단계가 있으면)", nstatus("B", tr.top) == 200, nstatus("B", tr.top))
    zput(z2b.id, [])
    chk("[새는 곳] 카드가 있는 구역에서 B를 빼면 그 순간 노드 404", nstatus("B", tr.top) == 404, nstatus("B", tr.top))
    zput(z2b.id, [("B", 10)])
    chk("[새는 곳] 구역에 다시 넣으면 읽음 · 단계는 새 단계(10): 쓰기 403", nstatus("B", tr.top) == 200 and U("B").call("PATCH", f"/nodes/{tr.top}", pv(name="x"))[0] == 403, "")
    zdel(z2b.id)
    chk("[새는 곳] 구역을 지우면 그 순간 노드 404", nstatus("B", tr.top) == 404, nstatus("B", tr.top))
    inv(h2, "뿌리 시험 뒤")


def root_own():
    # 방문자가 연 카드는 자기 뿌리(연 자리)를 가짐 — 약속 "알고 둘 동작"
    A = E.A
    tr = mktree()
    h = new_board(A, "root-own")
    z = mkzone(h, 2000, 2000, 4000, 2000, [("B", 10), ("C", 20)])
    F = ocard(h, 2100, 2100, nodeId=tr.shr)
    s, G = openc(h, c=U("C"), kind="folder", nodeId=tr.deep, parentId=F["id"])
    chk("방문자 C가 deep을 가리키는 카드를 열음 = 201", s == 201, (s, G))
    chk("새 카드의 뿌리 = 연 자리(deep) · createdBy = C · 부모 = F", G.get("rootNodeId") == tr.deep and G.get("nodeId") == tr.deep and G.get("createdBy") == uid_of("C") and G.get("parentId") == F["id"], G)
    # 주인이 부모 카드를 뿌리 밖(sib)으로 옮김
    s, _ = goc(F["id"], nodeId=tr.sib)
    good, bad = reach_is(tr, {"sib", "sib_s", "deep", "leaf"})
    chk("부모 카드가 sib로 가도 방문자가 연 카드(deep)의 공유는 남음 — B가 닿는 범위 = sib 아래 + deep 아래", good, bad)
    note("알고 둘 동작 확인: 방문자가 연 카드는 부모와 별개로 자기 뿌리를 가져, 주인이 부모 카드를 다른 폴더로 옮겨도 그 카드의 공유(deep)는 남음") if good else None
    # 그 카드를 닫거나 구역 밖으로 빼면 끊김
    patchc(G["id"], x=100, y=100)
    good, bad = reach_is(tr, {"sib", "sib_s"})
    chk("그 카드를 구역 밖으로 빼면 deep 공유가 끊김", good, bad)
    patchc(G["id"], x=2800, y=2100)
    closec(G["id"])
    good, bad = reach_is(tr, {"sib", "sib_s"})
    chk("그 카드를 닫으면 deep 공유가 끊김(이미 끊긴 뒤)", good, bad)
    # 방문자가 연 카드는 부모와 같은 구역
    goc(F["id"], nodeId=tr.shr)  # 부모 카드를 다시 shr 뿌리로
    s, G2 = openc(h, c=U("C"), kind="folder", nodeId=tr.shr_f, parentId=F["id"], at={"x": 100, "y": 100})
    chk("[새는 곳] `at`을 구역 밖으로 줘도 방문자가 연 카드는 구역 안(zoneId = 부모의 구역)", s == 201 and G2["zoneId"] == z.id, (s, G2.get("zoneId"), pos(G2) if s == 201 else None))
    inv(h, "방문자가 연 카드")


# ============================================================ 방문자의 열기
def open_visitor():
    A = E.A
    tr = mktree()
    h = new_board(A, "open")
    z = mkzone(h, 2000, 2000, 4500, 3000, [("B", 10), ("C", 20), ("D", 30)])
    zo = mkzone(h, 9000, 2000, 1500, 1500, [("C", 10), ("D", 30)])  # C는 보기
    zn = mkzone(h, 12000, 2000, 1500, 1500, [("D", 20)])  # C·B 없음
    F = ocard(h, 2100, 2100, nodeId=tr.shr)
    Fdev = ocard(h, 2700, 2100, kind="device", **dev_kw("/data"))
    Fimg = ocard(h, 3400, 2100, kind="image", **dev_kw("/data/a.png"))
    F_o = ocard(h, 9100, 2100, nodeId=tr.shr)
    F_n = ocard(h, 12100, 2100, nodeId=tr.shr)
    Fn_img = ocard(h, 12700, 2100, kind="image", **dev_kw("/data/a.png"))
    root = root_of(h)
    cu = lambda u: U(u)
    kw = lambda **a: a

    def op(u, parent=None, **body):
        if parent is not None:
            body["parentId"] = parent["id"] if isinstance(parent, dict) else parent
        return openc(h, c=cu(u), **body)[0]

    table("부모 없이 열기(방문자는 열려 있는 카드에서만)", X4(403, 403, 403), lambda u: op(u, kind="folder", nodeId=tr.shr))
    table("부모 카드에서 열기(뿌리 아래 shr_f)", X4(403, "ok", "ok"), lambda u: op(u, F, kind="folder", nodeId=tr.shr_f))

    def closed_parent(u):
        p = ocard(h, 2100, 4200, nodeId=tr.shr)
        closec(p["id"])
        return op(u, p, kind="folder", nodeId=tr.shr_f)

    table("닫힌 부모 카드로 열기", X4(404, 404, 404), closed_parent)
    table("없는 부모 id로 열기", X4(404, 404, 404), lambda u: op(u, 99999999, kind="folder", nodeId=tr.shr_f))
    table("[구역 밖] 부모가 내가 '보기'인 구역의 카드(C는 10, D는 30)", X4(404, 403, "ok"), lambda u: op(u, F_o, kind="folder", nodeId=tr.shr_f))
    table("[구역 밖] 부모가 내가 없는 구역의 카드(D만 20)", X4(404, 404, "ok"), lambda u: op(u, F_n, kind="folder", nodeId=tr.shr_f))
    table("[구역 밖] 모아 보기 카드를 부모로 열기", X4(404, 404, 404), lambda u: op(u, root, kind="folder", nodeId=tr.shr_f))
    # 보이지 않는 카드의 종류가 새지 않는지: 이미지 카드는 부모가 될 수 없는 종류(400)지만, 못 보는 사람에게는 404여야 한다
    table("[새는 곳] [구역 밖] 부모가 못 보는 구역의 이미지 카드(부모가 될 수 없는 종류) — 카드 존재·종류가 새지 않고 404", {"B": 404, "C": 404, "D": 400, "X": 404}, lambda u: op(u, Fn_img, kind="folder", nodeId=tr.shr_f), ctl=True, ctl_ok=False)
    for u in "CD":
        s = op(u, Fimg, kind="folder", nodeId=tr.shr_f)
        chk(f"보이는 이미지 카드를 부모로 열기({u}) = 400(다른 카드를 열 수 없는 카드)", s == 400, s)
    for nm, nid in [("뿌리 위(par)", tr.par), ("뿌리 밖 형제(sib)", tr.sib), ("다른 루트 폴더(top)", tr.top), ("장비 폴더(dev)", tr.dev), ("뿌리 밖 스크립트의 부모", tr.par)]:
        table(f"[뿌리 밖] 열기 {nm}", X4(403, 403, 403), lambda u, n=nid: op(u, F, kind="folder", nodeId=n))
    table("[뿌리 밖] 열기: 루트 목록(nodeId 없음)", X4(403, 403, 403), lambda u: op(u, F, kind="folder"))
    table("뿌리 자체(shr)와 깊은 아래(deep) 열기", X4(403, "ok", "ok"), lambda u: op(u, F, kind="folder", nodeId=tr.shr) if u != "D" else op(u, F, kind="folder", nodeId=tr.deep))
    # 종류가 안 맞는 열기(폴더 카드에서 장비 카드 등)
    table("[종류] 폴더 카드에서 장비 카드 열기", X4(403, 403, 403), lambda u: op(u, F, kind="device", **dev_kw("/data/x")))
    table("[종류] 폴더 카드에서 이미지 카드 열기", X4(403, 403, 403), lambda u: op(u, F, kind="image", **dev_kw("/data/x.png")))
    table("[종류] 폴더 카드에서 영상 카드 열기", X4(403, 403, 403), lambda u: op(u, F, kind="video", **dev_kw("/data/x.mp4")))
    table("[종류] 장비 카드에서 폴더 카드 열기", X4(403, 403, 403), lambda u: op(u, Fdev, kind="folder", nodeId=tr.shr_f))
    # 장비 카드의 뿌리 경로 — 방문자의 열기가 성공하려면 인스턴스가 접속해 있어야 한다(밖 링크 확인, 꺼져 있으면 409 = links.py)
    ensure_worker()
    live_kw = lambda path: dict(nodeId=E.dev, instance=E.instkey, path=path)
    Flive = ocard(h, 4100, 2100, kind="device", **live_kw(E.W))
    table("장비 카드에서 뿌리 아래 장비 카드 열기(뿌리/sub)", X4(403, "ok", "ok"), lambda u: op(u, Flive, kind="device", **live_kw(f"{E.W}/sub")))
    table("장비 카드에서 뿌리 자체 열기", X4(403, "ok", "ok"), lambda u: op(u, Flive, kind="device", **live_kw(E.W)))
    table("장비 카드에서 뿌리 아래 이미지 열기(뿌리/x.png)", X4(403, "ok", "ok"), lambda u: op(u, Flive, kind="image", **live_kw(f"{E.W}/x.png")))
    table("장비 카드에서 뿌리 아래 영상 열기(뿌리/sub/x.mp4)", X4(403, "ok", "ok"), lambda u: op(u, Flive, kind="video", **live_kw(f"{E.W}/sub/x.mp4")))
    for why, p in [("뿌리 위('/')", "/"), ("형제 폴더('/other')", "/other"), ("이름 앞부분만 같은 폴더('/data2')", "/data2"), ("`..`로 나가기('/data/../etc')", "/data/../etc"), ("뿌리 안에서 `..`('/data/sub/..')", "/data/sub/.."), ("대소문자가 다른 뿌리('/DATA')", "/DATA"),
                   ("빈 경로('')", ""), ("역슬래시 `..`('\\\\data\\\\..\\\\etc')", "\\data\\..\\etc")]:
        table(f"[뿌리 밖] 장비 카드 열기: {why}", X4(403, 403, 403), lambda u, p=p: op(u, Fdev, kind="device", **dev_kw(p)))
        if p != "":  # 이미지 카드는 빈 경로가 애초에 잘못된 참조(400)
            table(f"[뿌리 밖] 이미지 카드 열기: {why}", X4(403, 403, 403), lambda u, p=p: op(u, Fdev, kind="image", **dev_kw(p)), ctl=False)
    table("[뿌리 밖] 다른 인스턴스의 장비로 열기", X4(403, 403, 403), lambda u: op(u, Fdev, kind="device", nodeId=E.dev, instance=MAIN + "#other0002", path="/data/sub"), ctl=False)
    table("[뿌리 밖] 다른 폴더(같은 장비)의 장비로 열기", X4(403, 403, 403), lambda u: op(u, Fdev, kind="device", nodeId=E.dev_sub, instance=MAIN + "#fake0001", path="/data/sub"), ctl=False)
    table("[뿌리 밖] 이미지 카드의 파일 자리에서 다른 파일 열기(이미지 카드는 부모가 못 됨 — 보기 단계는 그 전에 403)", X4(403, 400, 400), lambda u: op(u, Fimg, kind="image", **dev_kw("/data/a.png")), ctl=False)
    table("직접 열 수 없는 종류(terminal·root·모르는 종류)", X4(400, 400, 400), lambda u: op(u, F, kind="terminal"), ctl=False)
    table("직접 열 수 없는 종류(root)", X4(400, 400, 400), lambda u: op(u, F, kind="root"), ctl=False)
    for u in "CD":
        s = op(u, F, kind="folder", nodeId=E.b_folder)
        chk(f"[새는 곳] {u}가 남(B)의 폴더를 주인 탁자에 열려 함 = 거절(4xx)", reject(s), s)

    # 새 카드의 모양: 같은 구역·createdBy·뿌리
    s, c = openc(h, c=U("C"), kind="folder", nodeId=tr.shr_f, parentId=F["id"])
    chk("C가 연 카드: 201 · zoneId = 부모의 구역 · createdBy = C · parentId = 부모 · rootNodeId = nodeId = 연 폴더 · level 20", s == 201 and c["zoneId"] == z.id and c["createdBy"] == uid_of("C") and c["parentId"] == F["id"] and c["rootNodeId"] == tr.shr_f and c["nodeId"] == tr.shr_f and c["level"] == 20, c)
    s, c = openc(h, c=U("C"), kind="folder", nodeId=tr.shr_f, parentId=F["id"], at={"x": 4000, "y": 4000})
    chk("`at`이 구역 안이면 그 자리(4000,4000)", s == 201 and pos(c) == (4000, 4000) and c["zoneId"] == z.id, (s, pos(c) if s == 201 else c))
    zr = (z.x, z.y, z.w, z.h)
    for why, at in [("구역 왼쪽 위 밖", {"x": 100, "y": 100}), ("구역 아래 멀리", {"x": 3000, "y": 90000}), ("구역 오른쪽 위 밖", {"x": 90000, "y": -90000}), ("다른 구역 안", {"x": 9100, "y": 2100}), ("구역 가장자리를 넘는 자리", {"x": 6400, "y": 4900})]:
        s, c = openc(h, c=U("C"), kind="folder", nodeId=tr.shr_f, parentId=F["id"], at=at)
        inside = s == 201 and c["x"] >= zr[0] and c["y"] >= zr[1] and c["x"] + c["w"] <= zr[0] + zr[2] and c["y"] + c["h"] <= zr[1] + zr[3]
        chk(f"[구역 밖] `at`을 {why}로 줘도 새 카드는 부모의 구역 안(zoneId·자리 모두)", s == 201 and c["zoneId"] == z.id and inside, (s, rect(c) if s == 201 else c, z.id))
    inv(h, "열기 시험 뒤")
    leak_check(h, "열기 시험 뒤")

    # 작은 구역(200x200)
    h2 = new_board(A, "open-small")
    zs = mkzone(h2, 8000, 2000, 200, 200, [("C", 20)])
    zs2 = mkzone(h2, 8400, 2000, 200, 200, [("C", 20)])
    zs3 = mkzone(h2, 8800, 2000, 200, 200, [("C", 20)])
    Fs = ocard(h2, 8000, 2000, w=240, hh=160, nodeId=tr.shr)
    Fsd = ocard(h2, 8400, 2000, kind="device", w=240, hh=160, **live_kw(E.W))
    Fsi = ocard(h2, 8800, 2000, kind="device", w=240, hh=160, **live_kw(E.W))
    chk("전제: 종류 최소 크기로 줄인 카드가 200x200 구역 위(zoneId = 구역)", Fs["zoneId"] == zs.id and Fsd["zoneId"] == zs2.id and Fsi["zoneId"] == zs3.id, (Fs["zoneId"], Fsd["zoneId"], Fsi["zoneId"]))
    s, c = openc(h2, c=U("C"), kind="folder", nodeId=tr.shr_f, parentId=Fs["id"])
    chk("작은 구역(200x200)에서 폴더 열기: 크기가 구역에 맞춰 줄되 종류 최소(240x160) 이상 = 240x200 · 자리 = 구역 왼쪽 위 · zoneId = 그 구역", s == 201 and (c["w"], c["h"]) == (240, 200) and pos(c) == (8000, 2000) and c["zoneId"] == zs.id, (s, rect(c) if s == 201 else c))
    s, c = openc(h2, c=U("C"), kind="image", parentId=Fsd["id"], **live_kw(f"{E.W}/x.png"))
    chk("작은 구역에서 이미지 열기: 기본 480x360 -> 구역에 맞춰 200x200(이미지 최소 160x120 이상) · zoneId = 그 구역", s == 201 and (c["w"], c["h"]) == (200, 200) and pos(c) == (8400, 2000) and c["zoneId"] == zs2.id, (s, rect(c) if s == 201 else c))
    s, c = openc(h2, c=U("C"), kind="video", parentId=Fsi["id"], **live_kw(f"{E.W}/x.mp4"))
    chk("작은 구역에서 영상 열기: 기본 640x400 -> 240x200(영상 최소 240x160) · zoneId = 그 구역", s == 201 and (c["w"], c["h"]) == (240, 200) and c["zoneId"] == zs3.id, (s, rect(c) if s == 201 else c))
    chk("그 모든 카드의 크기가 종류 최소 이상", all((c["w"], c["h"]) >= MINSIZE[c["kind"]] for c in board_of(A, h2)["cards"] if c["kind"] in MINSIZE and c["parentId"]), "")
    inv(h2, "작은 구역")
    # 접속한 인스턴스의 장비 카드(Flive·Fsd·Fsi)를 남기면 뒤 장비 묶음의 방문자에게 그 뿌리가 열려 있으므로 탁자를 지움
    for bh in (h, h2):
        A.call("DELETE", f"/boards/{bh}")


# ============================================================ 신호
def signal_cards():
    A = E.A
    tr = mktree()
    h = new_board(A, "sig")
    z1 = mkzone(h, 2000, 2000, 2500, 1500, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5500, 2000, 1500, 1500, [("D", 20)])
    c1 = ocard(h, 2100, 2100, nodeId=tr.shr)
    c3 = ocard(h, 3000, 2100, nodeId=tr.shr_f)
    c2 = ocard(h, 5600, 2100, nodeId=tr.deep)
    c_out = ocard(h, 100, 100, nodeId=tr.top)
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    T = lambda *ks: [tab[k] for k in ks]
    cc = lambda ids: ids  # ids 목록
    watch("주인이 구역 1 카드를 옮김", lambda: patchc(c1["id"], x=2150), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c1["id"]])
    watch("주인이 구역 밖 카드를 옮김", lambda: patchc(c_out["id"], x=150), T("A"), T("B", "C", "D", "X"), "CARDS:CHANGE", h, [c_out["id"]])
    watch("주인이 구역 2 카드를 옮김", lambda: patchc(c2["id"], x=5650), T("A", "D"), T("B", "C", "X"), "CARDS:CHANGE", h, [c2["id"]])
    watch("방문자 C가 구역 1 카드를 옮김", lambda: patchc(c1["id"], c=U("C"), x=2200, tab=E.T["C"].tab_id), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c1["id"]])
    watch("방문자 C가 구역 1에서 새 카드를 엶", lambda: openc(h, c=U("C"), kind="folder", nodeId=tr.shr_f, parentId=c1["id"]), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h)
    watch("방문자 D(구역 2)가 구역 2 카드를 옮김", lambda: patchc(c2["id"], c=U("D"), x=5700), T("A", "D"), T("B", "C", "X"), "CARDS:CHANGE", h, [c2["id"]])
    # 막힌 요청은 신호도 안 감
    watch("보기(B)의 자리 바꾸기 시도(403)", lambda: patchc(c1["id"], c=U("B"), x=3000), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    watch("X의 자리 바꾸기·닫기 시도(404)", lambda: (patchc(c1["id"], c=U("X"), x=3000), closec(c1["id"], c=U("X"))), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    watch("D(구역 2 조작)의 구역 1 카드 이동·닫기 시도(404)", lambda: (patchc(c1["id"], c=U("D"), x=3000), closec(c1["id"], c=U("D"))), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    # 카드가 구역을 나감 / 들어옴 / 구역 사이 이동 / 닫힘
    watch("카드가 구역 1을 나감(옛 구역의 사람이 받음)", lambda: patchc(c1["id"], x=100, y=900), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c1["id"]])
    chk("[새는 곳] 나간 카드를 B가 다시 읽으면 404(화면에서 지움)", getc(c1["id"], U("B"))[0] == 404, getc(c1["id"], U("B"))[0])
    watch("카드가 구역 1로 들어옴", lambda: patchc(c1["id"], x=2150, y=2100), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c1["id"]])
    watch("카드가 구역 1에서 구역 2로 옮겨짐(옛 구역 사람 + 새 구역 사람)", lambda: patchc(c1["id"], x=6200, y=2800), T("A", "B", "C", "D"), T("X"), "CARDS:CHANGE", h, [c1["id"]])
    c6 = ocard(h, 5600, 2700, nodeId=tr.shr)  # 구역 2의 자식 없는 카드
    watch("카드가 닫힘(지워짐)", lambda: closec(c6["id"]), T("A", "D"), T("B", "C", "X"), "CARDS:CHANGE", h, [c6["id"]])
    watch("구역 1의 카드를 닫음(방문자 C가 닫음)", lambda: closec(c3["id"], c=U("C")), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c3["id"]])
    # 카드 안 이동·구역 크기로 카드가 들어옴
    c4 = ocard(h, 2300, 3000, nodeId=tr.shr)
    watch("방문자 C가 카드 안에서 이동", lambda: goc(c4["id"], c=U("C"), nodeId=tr.shr_f), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c4["id"]])
    c5 = ocard(h, 4600, 2100, nodeId=tr.deep)  # 구역 1 오른쪽 밖(구역 1은 4500까지) — 걸치지 않음
    watch("구역 1을 키워 카드 c5가 들어옴 -> 카드 신호도", lambda: zpatch(z1.id, w=3300), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c5["id"]], exact=None)
    sig_check("구역 1을 줄여 c5가 안으로 밀림(자리만 바뀌고 구역 그대로)", lambda: zpatch(z1.id, w=2500), tab, h, zones="ABC")
    k5 = card(c5["id"])
    chk("  c5는 크기 그대로 안으로(x = 4500 - 8 - 480) · 구역 1 그대로", rect(k5) == (4012, 2100, 480, 420) and k5["zoneId"] == z1.id, k5)
    watch("c5를 직접 구역 1 밖으로 옮김(옛 구역의 사람이 받음)", lambda: patchc(c5["id"], x=100, y=4000), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c5["id"]])
    chk("[새는 곳] 나간 c5를 B가 다시 읽으면 404", getc(c5["id"], U("B"))[0] == 404, getc(c5["id"], U("B"))[0])
    watch("구역 2를 지움 -> 그 위 카드가 구역을 나감: 구역 2 사람(D)이 카드 신호를 받음", lambda: zdel(z2.id), T("A", "D"), T("B", "C", "X"), "CARDS:CHANGE", h, [c2["id"]], exact=None)
    chk("X의 탭은 시험 내내 이 탁자의 카드·구역 신호를 하나도 못 받음", not sigs(tab["X"], 0, "CARDS:CHANGE") and not sigs(tab["X"], 0, "ZONES:CHANGE"), (len(sigs(tab["X"], 0, "CARDS:CHANGE")), len(sigs(tab["X"], 0, "ZONES:CHANGE"))))
    inv(h, "신호 시험 뒤")


def signal_zones():
    A = E.A
    tr = mktree()
    h = new_board(A, "sig-z")
    z1 = mkzone(h, 2000, 2000, 2500, 1500, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5500, 2000, 1500, 1500, [("D", 20)])
    c1 = ocard(h, 2100, 2100, nodeId=tr.shr)
    c2 = ocard(h, 5600, 2100, nodeId=tr.shr_f)
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    tB2, tC2, tD2, tX2 = (Tab(U(k)) for k in "BCDX")  # 이 탁자를 안 보는 다른 탭
    E.tabs += [tB2, tC2, tD2, tX2]
    T = lambda *ks: [tab[k] for k in ks]
    watch("구역 1 이름 바꿈", lambda: zpatch(z1.id, name="새 이름"), T("A", "B", "C"), T("D", "X") + [tB2, tC2], "ZONES:CHANGE", h)
    watch("구역 1 자리 바꿈(카드는 그대로 안)", lambda: zpatch(z1.id, x=1990), T("A", "B", "C"), T("D", "X"), "ZONES:CHANGE", h)
    mk = {k: t.mark() for k, t in tab.items()}
    mk2 = {id(t): t.mark() for t in (tB2, tC2, tD2, tX2)}
    zpatch(z1.id, name="이름 셋")
    time.sleep(0.5)
    chk("이름·자리만 바꾸면 BOARDS:CHANGE는 아무에게도 안 감", all(not t.since(m, "BOARDS:CHANGE") for t, m in [(tab[k], mk[k]) for k in "ABCDX"] + [(t, mk2[id(t)]) for t in (tB2, tC2, tD2, tX2)]), "")
    # 사람 바꾸기: C 빼고 D 넣기
    marks = {k: t.mark() for k, t in tab.items()}
    marks2 = {id(t): t.mark() for t in (tB2, tC2, tD2, tX2)}
    s, _ = zput(z1.id, [("B", 10), ("D", 10)])
    time.sleep(0.7)
    chk("사람 바꾸기(C 빠짐·D 들어옴): ZONES:CHANGE를 주인·B·C(빠진 사람, 마지막 신호)가 받음", all(sigs(tab[k], marks[k], "ZONES:CHANGE", h) for k in "ABC"), [(k, len(sigs(tab[k], marks[k], "ZONES:CHANGE", h))) for k in "ABC"])
    chk("[새는 곳] 구역에 없던 X의 탭은 ZONES:CHANGE·BOARDS:CHANGE를 못 받음", not sigs(tab["X"], marks["X"], "ZONES:CHANGE", h) and not tab["X"].since(marks["X"], "BOARDS:CHANGE") and not tX2.since(marks2[id(tX2)], "BOARDS:CHANGE"), "")
    chk("BOARDS:CHANGE(나를 넣은 탁자 목록이 바뀜): 빠진 C와 들어온 D의 모든 탭(이 탁자를 안 보는 탭도)이 받음", all(t.since(m, "BOARDS:CHANGE") for t, m in [(tab["C"], marks["C"]), (tC2, marks2[id(tC2)]), (tab["D"], marks["D"]), (tD2, marks2[id(tD2)])]), "")
    chk("BOARDS:CHANGE는 단계·소속이 안 바뀐 B(구역 1에 그대로)와 주인에게는 안 감", not tab["B"].since(marks["B"], "BOARDS:CHANGE") and not tB2.since(marks2[id(tB2)], "BOARDS:CHANGE") and not tab["A"].since(marks["A"], "BOARDS:CHANGE"), "")
    chk("새로 들어온 D도(이미 이 탁자를 보던 탭) ZONES:CHANGE를 받음 — 계정 토픽으로 옴", bool(sigs(tab["D"], marks["D"], "ZONES:CHANGE", h)), len(sigs(tab["D"], marks["D"], "ZONES:CHANGE", h)))
    # 빠진 C는 이후 구역 1 신호를 못 받고 들어온 D는 받음
    watch("카드 이동(구역 1): 빠진 C는 못 받고 · 들어온 D는 받음", lambda: patchc(c1["id"], x=2250), T("A", "B", "D"), T("C", "X"), "CARDS:CHANGE", h, [c1["id"]])
    chk("[새는 곳] 빠진 C는 구역 1 카드를 읽으면 404 · 탁자 읽기도 404", getc(c1["id"], U("C"))[0] == 404 and U("C").call("GET", f"/boards/{h}")[0] == 404, "")
    s, vd = U("D").call("GET", f"/boards/{h}")
    chk("들어온 D는 구역 1(10)과 구역 2(20)가 다 보임 · 구역 1 카드 level 10", s == 200 and {z["id"]: z["level"] for z in vd["zones"]} == {z1.id: 10, z2.id: 20} and {c["id"]: c["level"] for c in vd["cards"]}.get(c1["id"]) == 10, (s, D(vd).get("zones")))
    # 단계만 바꿈(B 10 -> 30)
    m = {k: t.mark() for k, t in tab.items()}
    zput(z1.id, [("B", 30), ("D", 10)])
    time.sleep(0.6)
    chk("단계만 바꿔도 ZONES:CHANGE(주인·B·D가 받음)", all(sigs(tab[k], m[k], "ZONES:CHANGE", h) for k in "ABD") and not sigs(tab["X"], m["X"], "ZONES:CHANGE", h) and not sigs(tab["C"], m["C"], "ZONES:CHANGE", h), "")
    # 구역 지우기
    m = {k: t.mark() for k, t in tab.items()}
    m2 = {id(t): t.mark() for t in (tB2, tC2, tD2, tX2)}
    zdel(z1.id)
    time.sleep(0.7)
    chk("구역 1을 지우면 ZONES:CHANGE를 주인·B·D가 받음 · BOARDS:CHANGE는 B·D(목록이 바뀜)의 탭이 받음", all(sigs(tab[k], m[k], "ZONES:CHANGE", h) for k in "ABD") and tB2.since(m2[id(tB2)], "BOARDS:CHANGE") and tD2.since(m2[id(tD2)], "BOARDS:CHANGE"), "")
    watch("구역을 지운 뒤 그 구역 카드 이동: 이제 구역 밖이라 B가 신호를 못 받음", lambda: patchc(c1["id"], x=2300), T("A"), T("B", "C", "X"), "CARDS:CHANGE", h)
    # 탁자 지우기
    h2 = new_board(A, "sig-del")
    zz = mkzone(h2, 2000, 2000, 1500, 1500, [("B", 10), ("C", 20)])
    cz = ocard(h2, 2100, 2100, nodeId=tr.shr)
    tb, tc, tx = view_tab(U("B"), h2), view_tab(U("C"), h2), view_tab(U("X"), h2)
    ta = view_tab(A, h2)
    m = {id(t): t.mark() for t in (ta, tb, tc, tx)}
    mb = tB2.mark()
    s, _ = A.call("DELETE", f"/boards/{h2}")
    time.sleep(0.8)
    chk("탁자 지우기 = 200 · 구역 방문자 B·C의 탭이 ZONES:CHANGE(탁자를 다시 읽으면 404) + BOARDS:CHANGE를 받음", s == 200 and all(sigs(t, m[id(t)], "ZONES:CHANGE", h2) for t in (tb, tc)) and tB2.since(mb, "BOARDS:CHANGE"), (s, [len(sigs(t, m[id(t)], "ZONES:CHANGE", h2)) for t in (tb, tc)]))
    chk("[새는 곳] 지운 탁자: 방문자 B·C의 탁자 읽기·카드 읽기 = 404 · X의 탭은 아무 신호도 못 받음", U("B").call("GET", f"/boards/{h2}")[0] == 404 and getc(cz["id"], U("C"))[0] == 404 and not sigs(tx, m[id(tx)], "ZONES:CHANGE", h2) and not sigs(tx, m[id(tx)], "CARDS:CHANGE", h2), "")
    s, sh = U("B").call("GET", "/boards/shared")
    chk("지운 탁자는 B의 shared에서도 빠짐", h2 not in [x["hash"] for x in L(sh)], L(sh))
    chk("X의 탭은 시험 내내 이 탁자의 카드·구역 신호를 하나도 못 받음", not sigs(tab["X"], 0, "CARDS:CHANGE") and not sigs(tab["X"], 0, "ZONES:CHANGE"), "")
    inv(h, "구역 신호 시험 뒤")


# ============================================================ 카드 이름 (REF-react-rework-s1.md "카드 이름": 주인만 바꿈, 방문자는 보기만)
def namec(i, c=None, tab="", name=""):
    return (c or E.A).call("PUT", f"/cards/{i}/name", {"name": name}, tab=tab)


def name_visitor():
    # 구역 1 = B 보기(10)·C 조작(20)·D 편집(30) / 구역 2 = D만 보기 / 구역 밖 카드 / X = 어느 구역에도 없음
    A = E.A
    tr = mktree()
    h = new_board(A, "name-v")
    z1 = mkzone(h, 2000, 2000, 3500, 1500, [("B", 10), ("C", 20), ("D", 30)])
    z2 = mkzone(h, 7000, 2000, 1500, 1500, [("D", 10)])
    c_in = ocard(h, 2100, 2100, nodeId=tr.shr)
    c_dev = ocard(h, 2700, 2100, kind="device", **dev_kw("/data"))
    c_z2 = ocard(h, 7100, 2100, nodeId=tr.shr_f)
    c_out = ocard(h, 100, 2100, nodeId=tr.top)
    chk("전제: 카드 구역 = 구역 1 · 구역 1 · 구역 2 · 구역 밖", (c_in["zoneId"], c_dev["zoneId"], c_z2["zoneId"], c_out["zoneId"]) == (z1.id, z1.id, z2.id, None), (c_in["zoneId"], c_dev["zoneId"], c_z2["zoneId"], c_out["zoneId"]))
    names = {c_in["id"]: "공개 카드", c_dev["id"]: "공개 장비", c_z2["id"]: "구역2 카드", c_out["id"]: "구역 밖 카드"}
    for i, nm in names.items():
        s, r = namec(i, name=nm)
        chk(f"주인(통제): 카드 {nm} 이름 붙임 = 200", s == 200 and D(r).get("name") == nm, (s, r))

    # 1) 구역 안 카드의 name이 방문자에게 보임(카드 하나 읽기·탁자 읽기)
    for k in "BCD":
        s, cb = getc(c_in["id"], U(k))
        chk(f"{k}({LV[k]}): 구역 안 카드 GET의 name = 주인이 붙인 이름 · level {LV[k]}", s == 200 and D(cb).get("name") == "공개 카드" and D(cb).get("level") == LV[k], (s, D(cb).get("name"), D(cb).get("level")))
        s, cd = getc(c_dev["id"], U(k))
        chk(f"{k}({LV[k]}): 구역 안 장비 카드 GET의 name", s == 200 and D(cd).get("name") == "공개 장비", (s, D(cd).get("name")))
        sb, vb = U(k).call("GET", f"/boards/{h}")
        got = {c["id"]: c.get("name", "<없음>") for c in D(vb).get("cards", [])}
        want = {c_in["id"]: "공개 카드", c_dev["id"]: "공개 장비"}
        if k == "D":
            want[c_z2["id"]] = "구역2 카드"
        chk(f"{k}({LV[k]}): 탁자 읽기 카드 목록의 name = 보이는 카드마다 주인이 붙인 이름", sb == 200 and got == want, got)
    # 이름 없는 카드는 null로 보임
    c_plain = ocard(h, 3600, 2100, nodeId=tr.shr_f)
    chk("이름 안 붙인 카드 = 방문자에게도 name null(키는 있음)", all(("name" in D(getc(c_plain["id"], U(k))[1])) and D(getc(c_plain["id"], U(k))[1])["name"] is None for k in "BCD"), [D(getc(c_plain["id"], U(k))[1]).get("name", "<없음>") for k in "BCD"])

    # 2) 방문자가 이름을 바꾸려 하면 403(보기·조작·편집 모두), 이름은 그대로
    before = {i: D(getc(i)[1]) for i in names}
    cid = c_in["id"]
    table("구역 안 카드 이름 바꾸기 PUT /cards/:id/name", X4(403, 403, 403), lambda u: namec(cid, c=U(u), name="공개 카드" if u == "A" else "침입")[0])
    table("구역 안 장비 카드 이름 바꾸기", X4(403, 403, 403), lambda u: namec(c_dev["id"], c=U(u), name="공개 장비" if u == "A" else "침입")[0])
    table("구역 안 카드 이름 지우기(\"\" = 자동 제목으로)", X4(403, 403, 403), lambda u: namec(cid, c=U(u), name="공개 카드" if u == "A" else "")[0])
    for k in "BCD":
        chk(f"{k}({LV[k]}): 구역 안 카드에 65자 이름도 403(권한 판정이 길이 검사보다 먼저)", namec(cid, c=U(k), name="x" * 65)[0] == 403, namec(cid, c=U(k), name="x" * 65)[0], extra=True)
    after = {i: D(getc(i)[1]) for i in names}
    chk("[새는 곳] 방문자들의 시도 뒤 모든 카드의 이름·rev 그대로(주인 통제 요청의 같은 값은 변화 없음)", all(after[i].get("name") == before[i].get("name") and after[i].get("rev") == before[i].get("rev") for i in names), {i: (before[i].get("name"), after[i].get("name"), before[i].get("rev"), after[i].get("rev")) for i in names if after[i].get("name") != before[i].get("name") or after[i].get("rev") != before[i].get("rev")})
    for k in "BCD":
        chk(f"{k}({LV[k]}): 시도 뒤에도 방문자 눈에 보이는 이름 = 주인이 붙인 이름", D(getc(cid, U(k))[1]).get("name") == "공개 카드", D(getc(cid, U(k))[1]).get("name"))

    # 3) 방문자가 못 보는 카드 = 404(이름도 새지 않음)
    table("[구역 2] 구역 2(D만 보기)의 카드 이름 바꾸기", X4(404, 404, 403), lambda u: namec(c_z2["id"], c=U(u), name="구역2 카드" if u == "A" else "침입")[0])
    table("[구역 밖] 구역 밖 카드 이름 바꾸기", X4(404, 404, 404), lambda u: namec(c_out["id"], c=U(u), name="구역 밖 카드" if u == "A" else "침입")[0])
    table("[구역 밖] 구역 밖 카드 이름 지우기(\"\")", X4(404, 404, 404), lambda u: namec(c_out["id"], c=U(u), name="구역 밖 카드" if u == "A" else "")[0])
    for k in "BCD":
        s, b = getc(c_out["id"], U(k))
        chk(f"[새는 곳] {k}({LV[k]}): 구역 밖 카드 GET = 404 · 본문에 이름이 없음", s == 404 and "구역 밖 카드" not in json.dumps(b, ensure_ascii=False), (s, b))
        sb, vb = U(k).call("GET", f"/boards/{h}")
        chk(f"[새는 곳] {k}({LV[k]}): 탁자 읽기에 구역 밖 카드·그 이름이 없음", "구역 밖 카드" not in json.dumps(vb, ensure_ascii=False), "")
    for k in "BC":
        chk(f"[새는 곳] {k}({LV[k]}): 구역 2 카드·이름이 안 보임(404 · 탁자 읽기에 없음)", getc(c_z2["id"], U(k))[0] == 404 and "구역2 카드" not in json.dumps(U(k).call("GET", f"/boards/{h}")[1], ensure_ascii=False), "")
    # X = 어느 구역에도 없음: 탁자 읽기부터 404
    sx, bx = U("X").call("GET", f"/boards/{h}")
    chk("[새는 곳] X: 탁자 읽기 404 · 카드 이름이 안 새는 본문", sx == 404 and all(nm not in json.dumps(bx, ensure_ascii=False) for nm in names.values()), (sx, bx))
    # 없는 카드
    chk("없는 카드 id에 이름 바꾸기 = 404(주인도)", namec(999999999)[0] == 404, "")
    after = {i: D(getc(i)[1]) for i in names}
    chk("[새는 곳] 막힌 요청들 뒤 모든 카드의 이름·rev 그대로", all(after[i].get("name") == before[i].get("name") and after[i].get("rev") == before[i].get("rev") for i in names), {i: (before[i].get("name"), after[i].get("name")) for i in names if after[i].get("name") != before[i].get("name")})

    # 4) 카드가 구역을 드나들어도 이름이 따라다님
    s, _ = patchc(c_in["id"], x=100, y=900)
    chk("카드를 구역 밖으로 빼면 방문자 B는 404 · 주인에게는 이름 그대로", getc(c_in["id"], U("B"))[0] == 404 and D(getc(c_in["id"])[1]).get("name") == "공개 카드", (getc(c_in["id"], U("B"))[0], D(getc(c_in["id"])[1]).get("name")))
    s, _ = patchc(c_in["id"], x=2150, y=2100)
    chk("카드를 구역 안으로 되돌리면 B 눈에 이름이 다시 보임", D(getc(c_in["id"], U("B"))[1]).get("name") == "공개 카드", getc(c_in["id"], U("B")))
    leak_check(h, "카드 이름 시험 뒤")
    inv(h, "카드 이름 시험 뒤")


def name_signal():
    A = E.A
    tr = mktree()
    h = new_board(A, "name-sig")
    z1 = mkzone(h, 2000, 2000, 2500, 1500, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5500, 2000, 1500, 1500, [("D", 20)])
    c1 = ocard(h, 2100, 2100, nodeId=tr.shr)
    c2 = ocard(h, 5600, 2100, nodeId=tr.deep)
    c_out = ocard(h, 100, 100, nodeId=tr.top)
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    T = lambda *ks: [tab[k] for k in ks]
    watch("주인이 구역 1 카드에 이름을 붙임", lambda: namec(c1["id"], name="1번 카드", tab=E.T["A"].tab_id), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c1["id"]])
    chk("신호를 받은 방문자 B·C가 다시 읽으면 새 이름이 보임", all(D(getc(c1["id"], U(k))[1]).get("name") == "1번 카드" for k in "BC"), [D(getc(c1["id"], U(k))[1]).get("name") for k in "BC"])
    watch("주인이 구역 2 카드에 이름을 붙임", lambda: namec(c2["id"], name="2번 카드"), T("A", "D"), T("B", "C", "X"), "CARDS:CHANGE", h, [c2["id"]])
    watch("주인이 구역 밖 카드에 이름을 붙임", lambda: namec(c_out["id"], name="밖 카드"), T("A"), T("B", "C", "D", "X"), "CARDS:CHANGE", h, [c_out["id"]])
    watch("주인이 구역 1 카드 이름을 지움(\"\")", lambda: namec(c1["id"], name=""), T("A", "B", "C"), T("D", "X"), "CARDS:CHANGE", h, [c1["id"]])
    chk("지운 뒤 방문자 B·C가 읽는 name = null", all(D(getc(c1["id"], U(k))[1]).get("name", "<없음>") is None for k in "BC"), [D(getc(c1["id"], U(k))[1]).get("name", "<없음>") for k in "BC"])
    # 막힌 요청 = 신호 없음
    watch("보기(B)의 이름 바꾸기 시도(403)", lambda: namec(c1["id"], c=U("B"), name="침입"), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    watch("조작(C)의 이름 바꾸기 시도(403)", lambda: namec(c1["id"], c=U("C"), name="침입"), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    watch("X·D(구역 2)의 구역 1 카드 이름 바꾸기 시도(404)", lambda: (namec(c1["id"], c=U("X"), name="침입"), namec(c1["id"], c=U("D"), name="침입")), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    watch("같은 이름을 다시(변화 없음)", lambda: namec(c2["id"], name="2번 카드"), [], T("A", "B", "C", "D", "X"), "CARDS:CHANGE", h)
    chk("X의 탭은 시험 내내 이 탁자의 카드 신호를 하나도 못 받음", not sigs(tab["X"], 0, "CARDS:CHANGE"), len(sigs(tab["X"], 0, "CARDS:CHANGE")))
    inv(h, "이름 신호 시험 뒤")


# ============================================================ 장비 (worker 필요)
def dpath(u, kind, folder, **q):
    return U(u).call("GET", f"/workers/{MAIN}/{E.sub()}/{kind}?folderId={folder}" + "".join(f"&{k}={urllib.parse.quote(str(v), safe='')}" for k, v in q.items()))


def dpost(u, kind, body):
    return U(u).call("POST", f"/workers/{MAIN}/{E.sub()}/{kind}", body, tab=E.T[u].tab_id)


def device_main():
    ensure_worker()
    A = E.A
    W = E.W
    S = f"{W}/share"
    h = new_board(A, "dev")
    z = mkzone(h, 2000, 2000, 5000, 20000, [("B", 10), ("C", 20), ("D", 30)])
    cd = lambda **kw: ocard(h, kw.pop("x"), kw.pop("y"), kind="device", nodeId=E.dev, instance=E.instkey, path=kw.pop("path", S), **kw)
    Cd = cd(x=2100, y=2100)
    chk("전제: 장비 카드가 구역 위 · 뿌리 경로 = 공유 폴더", Cd["zoneId"] == z.id and Cd["rootPath"] == S, (Cd["zoneId"], Cd["rootPath"]))
    s, lst = dpath("A", "dir", E.dev, path=S)
    chk("전제: 주인이 공유 폴더를 목록으로 봄(worker 연결 정상)", s == 200 and {x["name"] for x in D(lst).get("entries", [])} >= {"a.txt", "sub", "img1.png", "run.sh", "big"}, (s, [x.get("name") for x in D(lst).get("entries", [])][:8]))
    ents = D(lst).get("entries", [])
    note("DIR_LIST 항목 모양: " + (str(sorted(ents[0].keys())) if ents else "없음"))

    # ---- 읽기(보기 10 이상) ----
    table("목록 GET /workers/:main/:sub/dir (뿌리)", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir", E.dev, path=S)[0])
    table("목록: 뿌리 아래 폴더(sub/deep)", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir", E.dev, path=f"{S}/sub/deep")[0])
    table("목록: `.` 조각이 낀 뿌리 아래(share/./sub)", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir", E.dev, path=f"{S}/./sub")[0], ctl=True)
    table("파일 보기 GET .../file (이미지)", X4("ok", "ok", "ok"), lambda u: dpath(u, "file", E.dev, path=f"{S}/img1.png")[0])
    table("파일 보기 probe GET .../file/probe", X4("ok", "ok", "ok"), lambda u: dpath(u, "file/probe", E.dev, path=f"{S}/a.txt")[0])
    table("경로 자동완성 GET .../dir/suggest (뿌리)", X4("ok", "ok", "ok"), lambda u: dpath(u, "dir/suggest", E.dev, dir=S, prefix="su", max=10)[0])
    table("이름 겹침 확인 POST .../dir/exists", X4("ok", "ok", "ok"), lambda u: dpost(u, "dir/exists", {"folderId": E.dev, "path": S, "names": ["a.txt"]})[0])
    # ---- 뿌리 밖 경로는 전부 거절 ----
    outs = [("뿌리 위(share의 부모 files)", W), ("형제 폴더(sibling)", f"{W}/sibling"), ("이름 앞부분만 같은 폴더(share-evil)", f"{W}/share-evil"), ("뿌리 이름이 접두인 폴더(shar)", f"{W}/shar"),
            ("`..`로 나가기(share/../sibling)", f"{S}/../sibling"), ("뿌리 안에서 `..`로 되돌아오기(share/sub/..)", f"{S}/sub/.."), ("깊은 `..`(share/sub/../../sibling)", f"{S}/sub/../../sibling"),
            ("역슬래시 `..`(share\\..\\sibling)", f"{S}\\..\\sibling"), ("대소문자가 다른 뿌리(SHARE)", f"{W}/SHARE"), ("빈 경로(최상위)", ""), ("파일 시스템 루트(/)", "/"), ("뿌리 위의 파일(sibling/secret.txt)", f"{W}/sibling/secret.txt")]
    codes = {}
    for nm, p in outs:
        for u in "BCD":
            s = dpath(u, "dir", E.dev, path=p)[0]
            codes.setdefault(nm, {})[u] = s
            chk(f"[새는 곳] 목록 뿌리 밖: {nm} / {u}({LV[u]})는 거절(4xx)", reject(s), f"실제 {s}")
        sx = dpath("X", "dir", E.dev, path=p)[0]
        chk(f"[새는 곳] 목록 뿌리 밖: {nm} / X는 404", sx == 404, sx)
    note("뿌리 밖 장비 경로의 거절 코드(목록): " + ", ".join(f"{k}={sorted(set(v.values()))}" for k, v in codes.items() if len(set(v.values())) > 0)[:300])
    for nm, p in [("뿌리 위 파일 보기", f"{W}/sibling/secret.png"), ("`..`로 나간 파일 보기", f"{S}/../sibling/secret.png")]:
        for u in "BCD":
            s = dpath(u, "file", E.dev, path=p)[0]
            chk(f"[새는 곳] {nm} / {u}는 거절", reject(s), f"실제 {s}")
        for u in "BCD":
            s = dpath(u, "file/probe", E.dev, path=p)[0]
            chk(f"[새는 곳] {nm}(probe) / {u}는 거절", reject(s), f"실제 {s}")
    for nm, p in [("뿌리 위", W), ("형제", f"{W}/sibling"), ("`..`", f"{S}/../sibling")]:
        for u in "BCD":
            s = dpath(u, "dir/suggest", E.dev, dir=p, prefix="", max=10)[0]
            chk(f"[새는 곳] 경로 자동완성 뿌리 밖({nm}) / {u}는 거절", reject(s), f"실제 {s}")
            s = dpost(u, "dir/exists", {"folderId": E.dev, "path": p, "names": ["secret.txt"]})[0]
            chk(f"[새는 곳] 이름 겹침 확인 뿌리 밖({nm}) / {u}는 거절", reject(s), f"실제 {s}")
    # ---- 다음 페이지(cursor) ----
    s, p1 = dpath("C", "dir", E.dev, path=f"{S}/big")
    p1 = D(p1)
    chk("큰 폴더 첫 페이지(C): 200 · 총 520 · 500개 · cursor 있음", s == 200 and p1.get("total") == 520 and len(p1.get("entries", [])) == 500 and bool(p1.get("cursor")), (s, p1.get("total"), len(p1.get("entries", []))))
    for u in "BCD":
        s, p2 = dpath(u, "dir", E.dev, cursor=p1.get("cursor", ""), offset=500)
        chk(f"다음 페이지(cursor) {u}: 200 · 남은 20개", s == 200 and len(D(p2).get("entries", [])) == 20, (s, len(D(p2).get("entries", []))))
    s, pa = dpath("A", "dir", E.dev, path=f"{W}/outside_big")
    pa = D(pa)
    for u in "BCD":
        s, p2 = dpath(u, "dir", E.dev, cursor=pa.get("cursor", ""), offset=500)
        chk(f"[새는 곳] 뿌리 밖 폴더의 cursor를 가져다 쓰기 {u}: 거절(응답 경로가 뿌리 밖)", reject(s) and not D(p2).get("entries"), (s, len(D(p2).get("entries", []))))
    s, p2 = dpath("X", "dir", E.dev, cursor=p1.get("cursor", ""), offset=500)
    chk("[새는 곳] X는 cursor가 있어도 404", s == 404, s)
    # ---- 단계별 일: 내려받기·실행·올리기·장비 간 전송 ----
    def download(u, path=None, dir_=None, names=None):
        body = {"folderId": E.dev, "dir": dir_ if dir_ is not None else S, "names": names or ["a.txt"], "path": path if path is not None else f"{S}/a.txt"}
        s, b = dpost(u, "downloads", body)
        if ok(s):
            U(u).call("DELETE", f"/transfers/{b['id']}")
        return s

    table("내려받기 POST .../downloads (파일 하나)", X4(403, "ok", "ok"), download)
    table("내려받기: 폴더를 zip으로(path 없음, dir=뿌리)", X4(403, "ok", "ok"), lambda u: download(u, path="", names=["sub"]))
    for nm, kw in [("뿌리 위 파일", dict(path=f"{W}/sibling/secret.txt", dir_=f"{W}/sibling", names=["secret.txt"])), ("`..`로 나간 파일", dict(path=f"{S}/../sibling/secret.txt")), ("뿌리 위 폴더 zip", dict(path="", dir_=W, names=["sibling"])),
                   ("이름 앞부분만 같은 폴더", dict(path=f"{W}/share-evil/x.txt", dir_=f"{W}/share-evil", names=["x.txt"]))]:
        for u in "CD":
            s = download(u, **kw)
            chk(f"[새는 곳] 내려받기 뿌리 밖: {nm} / {u}는 거절", reject(s), f"실제 {s}")

    def run_file(u, cmd=None, cwd=None, parent=None, args=None):
        p = parent or Cd
        body = {"folderId": E.dev, "cmd": cmd or f"{S}/run.sh", "cwd": cwd or S, "place": {"hash": h, "parentId": p["id"]}}
        if args is not None:
            body["args"] = args
        s, b = dpost(u, "exec", body)
        if ok(s):
            RUNS.append((u, b))
        return s

    RUNS = []
    table("실행 POST .../exec (공유 폴더의 run.sh)", X4(403, "ok", "ok"), run_file)
    table("여기서 셸({WORKER_SHELL}, cwd = 뿌리)", X4(403, "ok", "ok"), lambda u: run_file(u, cmd="{WORKER_SHELL}"))
    for nm, kw in [("cmd가 뿌리 밖(sibling/run.sh)", dict(cmd=f"{W}/sibling/run.sh")), ("cwd가 뿌리 밖(sibling)", dict(cwd=f"{W}/sibling")), ("cmd가 `..`로 나감", dict(cmd=f"{S}/../sibling/run.sh")), ("cmd가 이름 앞부분만 같은 폴더(share-evil/run.sh)", dict(cmd=f"{W}/share-evil/run.sh")),
                   ("cwd가 뿌리 위(files)", dict(cwd=W)), ("여기서 셸인데 cwd가 뿌리 밖", dict(cmd="{WORKER_SHELL}", cwd=f"{W}/sibling")), ("여기서 셸인데 cwd가 `..`", dict(cmd="{WORKER_SHELL}", cwd=f"{S}/../sibling"))]:
        for u in "CD":
            s = run_file(u, **kw)
            chk(f"[새는 곳] 실행 뿌리 밖: {nm} / {u}는 거절", reject(s), f"실제 {s}")
    # 방문자가 실행한 process
    mine = [b for u, b in RUNS if u == "C"]
    if mine:
        b = mine[0]
        row = prow(b["process"]["uid"])
        card = b["card"]
        chk("방문자(C)가 실행한 장비 파일 process: 소유자 = 폴더 주인(A) · 실행한 사람 = C", bool(row) and row["owner"] == uid_of("A") and row["started_by"] == uid_of("C"), row)
        chk("그 터미널 카드: 실행한 장비 카드와 같은 구역 · 부모 = 그 장비 카드 · createdBy = C · level 20", card["zoneId"] == z.id and card["parentId"] == Cd["id"] and card["createdBy"] == uid_of("C") and card["level"] == 20, card)
        s, cb = getc(card["id"], U("B"))
        chk("B(보기)는 그 터미널 카드를 읽음(level 10)", s == 200 and cb["level"] == 10, (s, cb.get("level")))
    else:
        chk("방문자(C)가 실행한 process가 있어야 함", False, "RUNS 비어 있음")
    # 실행 자리 규칙
    for nm, place in [("place 없음", None), ("hash만(부모 없음)", {"hash": h}), ("부모가 닫힌 카드", {"hash": h, "parentId": 99999999})]:
        for u in "CD":
            body = {"folderId": E.dev, "cmd": f"{S}/run.sh", "cwd": S}
            if place:
                body["place"] = place
            s, b = dpost(u, "exec", body)
            chk(f"[새는 곳] 실행 자리 규칙: {nm} / {u} = 거절(400·403·404)", reject(s), f"실제 {s}")
            if ok(s):
                RUNS.append((u, b))
    s, lst = U("C").call("GET", "/boards")
    s2, b2 = dpost("C", "exec", {"folderId": E.dev, "cmd": f"{S}/run.sh", "cwd": S, "place": {"hash": lst[0]["hash"]}})
    chk("[새는 곳] 방문자가 실행하면서 자기 탁자에 카드를 놓으려 함 = 거절", reject(s2), s2)
    # 폴더 카드가 놓인 구역에서 장비 실행 시도(부모가 폴더 카드)
    Fold = ocard(h, 4500, 2100, nodeId=E.dev_sub)
    s = run_file("C", parent=Fold)
    chk("[새는 곳] 부모가 장비 카드가 아니라 폴더 카드면 실행 거절", reject(s), s)
    # 올리기·전송
    def upload(u, path=None):
        s, b = dpost(u, "uploads", {"folderId": E.dev, "path": path or f"{S}/up", "name": uniq("u") + ".txt", "size": 3})
        if ok(s):
            U(u).call("DELETE", f"/transfers/{b['id']}")
        return s

    table("올리기 POST .../uploads (뿌리 아래 up/)", X4(403, 403, "ok"), upload)
    table("올리기: 뿌리 자체", X4(403, 403, "ok"), lambda u: upload(u, S))
    for nm, p in [("뿌리 위", W), ("형제", f"{W}/sibling"), ("`..`", f"{S}/../sibling"), ("이름 앞부분만 같은 폴더", f"{W}/share-evil")]:
        s = upload("D", p)
        chk(f"[새는 곳] 올리기 뿌리 밖({nm}) / D(편집)도 거절", reject(s), f"실제 {s}")

    def copy_(u, src=None, dst=None):
        body = {"from": {"folderId": E.dev, "mainKey": MAIN, "subKey": E.sub(), "path": src or f"{S}/a.txt"}, "to": {"folderId": E.dev, "mainKey": MAIN, "subKey": E.sub(), "dir": dst or f"{S}/up"}}
        s, b = U(u).call("POST", "/transfers/copies", body, tab=E.T[u].tab_id)
        if ok(s):
            U(u).call("DELETE", f"/transfers/{b['id']}")
        return s

    table("장비 간 전송 POST /transfers/copies (보내기 20 + 받기 30)", X4(403, 403, "ok"), copy_)
    for nm, kw in [("보내는 쪽이 뿌리 밖", dict(src=f"{W}/sibling/secret.txt")), ("받는 쪽이 뿌리 밖", dict(dst=f"{W}/sibling")), ("보내는 쪽 `..`", dict(src=f"{S}/../sibling/secret.txt")), ("받는 쪽 `..`", dict(dst=f"{S}/../sibling"))]:
        s = copy_("D", **kw)
        chk(f"[새는 곳] 장비 간 전송 {nm} / D도 거절", reject(s), f"실제 {s}")

    # ---- 카드 안 이동 ----
    slot = itertools.count(0)

    def fresh():
        i = next(slot)
        return cd(x=2100 + (i % 8) * 590, y=2700 + (i // 8) * 450)

    table("카드 안 이동(뿌리 아래 share/sub)", X4(403, "ok", "ok"), lambda u: goc(fresh()["id"], c=U(u), path=f"{S}/sub")[0])
    table("카드 안 이동(뿌리 아래 아래, sub/deep)", X4(403, "ok", "ok"), lambda u: goc(fresh()["id"], c=U(u), path=f"{S}/sub/deep")[0])
    for nm, p in [("뿌리 위(files)", W), ("형제(sibling)", f"{W}/sibling"), ("이름 앞부분만 같은 폴더", f"{W}/share-evil"), ("`..`로 나가기", f"{S}/../sibling"), ("역슬래시 `..`", f"{S}\\..\\sibling"), ("대소문자가 다른 뿌리", f"{W}/SHARE"), ("빈 경로(최상위)", "")]:
        table(f"[뿌리 밖] 카드 안 이동 {nm}", X4(403, 403, 403), lambda u, p=p: goc(fresh()["id"], c=U(u), path=p)[0])
    inv(h, "장비 시험 뒤")
    leak_check(h, "장비 시험 뒤")

    # ---- 장비 카드 열기(방문자) ----
    for nm, p, want in [("뿌리 아래(share/sub)", f"{S}/sub", True), ("뿌리 자체", S, True), ("뿌리 위", W, False), ("형제", f"{W}/sibling", False), ("`..`", f"{S}/../sibling", False), ("이름 앞부분만 같은 폴더", f"{W}/share-evil", False)]:
        for u in "CD":
            s, b = openc(h, c=U(u), kind="device", nodeId=E.dev, instance=E.instkey, path=p, parentId=Cd["id"])
            chk(f"방문자 {u}가 장비 카드 열기: {nm} = {'성공' if want else '[새는 곳] 거절'}", ok(s) == want and (not want or (b["rootPath"] == p and b["zoneId"] == z.id)), (s, D(b).get("rootPath")))
    # ---- 아래는 장비 카드가 하나뿐인 새 탁자에서(앞 탁자의 카드들이 같은 뿌리를 또 열어 주지 않게) ----
    A.call("DELETE", f"/boards/{h}")
    h = new_board(A, "dev-root")
    z = mkzone(h, 2000, 2000, 3000, 2000, [("B", 10), ("C", 20), ("D", 30)])
    Cd = cd(x=2100, y=2100)
    chk("전제: 새 탁자의 장비 카드 하나가 뿌리(share)를 엶 — B가 목록을 봄", Cd["zoneId"] == z.id and dpath("B", "dir", E.dev, path=S)[0] == 200, (Cd["zoneId"],))
    # ---- 주인이 이동하면 뿌리가 따라감 ----
    s, c = goc(Cd["id"], nodeId=None, path=f"{S}/sub")
    chk("주인이 장비 카드를 share/sub로 이동: rootPath가 따라감", ok(s) and c["rootPath"] == f"{S}/sub" and c["path"] == f"{S}/sub", (s, c.get("rootPath")))
    chk("그 뒤 B: share/sub는 보임 · 위(share)는 거절", dpath("B", "dir", E.dev, path=f"{S}/sub")[0] == 200 and reject(dpath("B", "dir", E.dev, path=S)[0]), (dpath("B", "dir", E.dev, path=f"{S}/sub")[0], dpath("B", "dir", E.dev, path=S)[0]))
    chk("[새는 곳] 그때 C가 위(share)로 이동 = 403 · 아래(sub/deep)로 이동 = 200", goc(Cd["id"], c=U("C"), path=S)[0] == 403 and ok(goc(Cd["id"], c=U("C"), path=f"{S}/sub/deep")[0]), "")
    s, c = goc(Cd["id"], path=S)
    chk("주인이 share로 돌아오면 B가 다시 share를 봄", ok(s) and dpath("B", "dir", E.dev, path=S)[0] == 200, "")
    s, c = goc(Cd["id"], path="/")
    chk("주인이 파일 시스템 루트(/)로 가면 공유 범위가 넓어짐(주인 기준 · 약속 구역-14)", ok(s) and dpath("B", "dir", E.dev, path=W)[0] == 200, (s, dpath("B", "dir", E.dev, path=W)[0]))
    goc(Cd["id"], path=S)
    # ---- 구역에서 빠지면 닿지 못함 ----
    zput(z.id, [("B", 10), ("D", 30)])
    for nm, f in [("목록", lambda: dpath("C", "dir", E.dev, path=S)[0]), ("파일 보기", lambda: dpath("C", "file", E.dev, path=f"{S}/img1.png")[0]), ("실행", lambda: run_file("C")), ("내려받기", lambda: download("C"))]:
        chk(f"[새는 곳] 구역에서 빠진 C의 {nm} = 404", f() == 404, f())
    zput(z.id, [("B", 10), ("C", 20), ("D", 30)])
    # 카드가 구역을 나가면
    patchc(Cd["id"], x=100, y=100)
    chk("[새는 곳] 장비 카드가 구역을 나가면 B의 목록 = 404", dpath("B", "dir", E.dev, path=S)[0] == 404, dpath("B", "dir", E.dev, path=S)[0])
    patchc(Cd["id"], x=2100, y=2100)
    chk("다시 들어오면 B가 봄", dpath("B", "dir", E.dev, path=S)[0] == 200, "")
    inv(h, "장비 뿌리 시험 뒤")

    # ---- 링크(symlink): 공유 뿌리 밖을 가리키면 방문자는 거절(자세한 확인은 links.py) ----
    os.symlink("../sibling", f"{S}/link_out")
    os.symlink("../sibling/secret.png", f"{S}/link.png")
    os.symlink("../sibling/secret.txt", f"{S}/link.txt")
    s = dpath("B", "dir", E.dev, path=f"{S}/link_out")[0]
    chk("[새는 곳] B가 공유 폴더 안의 뿌리 밖 링크 폴더(link_out -> ../sibling)를 목록 = 404", s == 404, s)
    s = dpath("B", "file", E.dev, path=f"{S}/link.png")[0]
    chk("[새는 곳] B가 뿌리 밖 파일을 가리키는 링크(link.png -> ../sibling/secret.png)를 파일 보기 = 404", s == 404, s)
    s, dl = dpost("C", "downloads", {"folderId": E.dev, "dir": S, "names": ["link.txt"], "path": f"{S}/link.txt"})
    chk("[새는 곳] C가 뿌리 밖 파일을 가리키는 링크(link.txt -> ../sibling/secret.txt)를 내려받기 등록 = 404", s == 404, (s, dl))
    if ok(s):
        U("C").call("DELETE", f"/transfers/{dl['id']}")
    for u, hidden in (("B", True), ("A", False)):
        s, ls = dpath(u, "dir", E.dev, path=S)
        got = {x["name"]: x.get("targetPath", "") for x in D(ls).get("entries", []) if x["name"].startswith("link")}
        chk(f"{u} 목록: 뿌리 밖 링크 항목은 남고 targetPath는 " + ("빔" if hidden else "그대로(주인)"), s == 200 and set(got) == {"link_out", "link.png", "link.txt"} and all(bool(v) != hidden for v in got.values()), (s, got))
    for u, b in RUNS:  # 정리: 아직 도는 것은 주인이 끝낸다
        uid = b["process"]["uid"]
        if live_row(prow(uid)):
            A.call("POST", f"/processes/kill/{uid}", {"force": True}, tab=E.T["A"].tab_id)


def device_image():
    # 이미지·영상 카드 = 그 파일 하나만. 이 계정(B)이 다른 장비 카드 공유를 안 갖게 앞 묶음의 구역을 모두 치운다
    ensure_worker()
    A = E.A
    S = f"{E.W}/share"
    for bd in L(A.call("GET", "/boards")[1]):
        for zid in zones_of(A, bd["hash"]):
            zdel(zid)
    h = new_board(A, "dev-img")
    z = mkzone(h, 2000, 2000, 4000, 2000, [("B", 10), ("C", 20), ("D", 30)])
    Ci = ocard(h, 2100, 2100, kind="image", nodeId=E.dev, instance=E.instkey, path=f"{S}/img1.png")
    chk("전제: 이미지 카드 = 구역 위 · rootPath = 그 파일", Ci["zoneId"] == z.id and Ci["rootPath"] == f"{S}/img1.png", (Ci["zoneId"], Ci["rootPath"]))
    table("이미지 카드: 그 파일 보기", X4("ok", "ok", "ok"), lambda u: dpath(u, "file", E.dev, path=f"{S}/img1.png")[0])
    table("[새는 곳] 이미지 카드: 같은 폴더의 다른 파일(img2.png) 보기", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S}/img2.png")[0], ctl=True)
    table("[새는 곳] 이미지 카드: 같은 폴더의 다른 파일(a.txt) probe", X4(404, 404, 404), lambda u: dpath(u, "file/probe", E.dev, path=f"{S}/a.txt")[0], ctl=True)
    table("[새는 곳] 이미지 카드: 폴더 목록(share)", X4(404, 404, 404), lambda u: dpath(u, "dir", E.dev, path=S)[0])
    table("이미지 카드: 그 파일 자신을 폴더처럼 목록 = 400(폴더가 아님 — 파일 자신은 뿌리 안이라 인가는 통과, 내용은 못 봄)", X4(400, 400, 400), lambda u: dpath(u, "dir", E.dev, path=f"{S}/img1.png")[0], ctl=False)
    table("[새는 곳] 이미지 카드: 그 파일 아래 경로(img1.png/x)", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S}/img1.png/x")[0], ctl=False)
    table("[새는 곳] 이미지 카드: 위 폴더 파일(`..`로 img2.png)", X4(404, 404, 404), lambda u: dpath(u, "file", E.dev, path=f"{S}/img1.png/../img2.png")[0], ctl=False)
    table("이미지 카드: 그 파일 내려받기(조작 20 이상)", X4(403, "ok", "ok"), lambda u: (lambda s, b: (U(u).call("DELETE", f"/transfers/{b['id']}") if ok(s) else None, s)[1])(*dpost(u, "downloads", {"folderId": E.dev, "dir": S, "names": ["img1.png"], "path": f"{S}/img1.png"})))
    table("[새는 곳] 이미지 카드: 다른 파일 내려받기", X4(404, 404, 404), lambda u: dpost(u, "downloads", {"folderId": E.dev, "dir": S, "names": ["img2.png"], "path": f"{S}/img2.png"})[0], ctl=False)
    table("[새는 곳] 이미지 카드: 올리기", X4(404, 404, 404), lambda u: dpost(u, "uploads", {"folderId": E.dev, "path": f"{S}/up", "name": "u.txt", "size": 3})[0], ctl=False)
    table("[새는 곳] 이미지 카드: 그 폴더에서 실행", X4(404, 404, 404), lambda u: dpost(u, "exec", {"folderId": E.dev, "cmd": f"{S}/run.sh", "cwd": S, "place": {"hash": h, "parentId": Ci["id"]}})[0], ctl=False)
    table("[새는 곳] 이미지 카드: 자동완성(share)", X4(404, 404, 404), lambda u: dpath(u, "dir/suggest", E.dev, dir=S, prefix="", max=10)[0], ctl=False)
    for u in "CD":
        s, b = openc(h, c=U(u), kind="image", nodeId=E.dev, instance=E.instkey, path=f"{S}/img2.png", parentId=Ci["id"])
        chk(f"[새는 곳] 이미지 카드는 부모가 못 됨: {u}가 그 카드에서 다른 파일 카드를 열기 = 거절", reject(s), s)
    # 주인이 파일을 바꾸는 것(이미지 카드는 이동 없음)
    s, c = goc(Ci["id"], path=f"{S}/img2.png")
    note(f"이미지 카드에 카드 안 이동(go) = {s} (주인)")
    inv(h, "이미지 카드 시험")
    leak_check(h, "이미지 카드 시험")


# ============================================================ 프로세스 카드 (worker 필요)
def frames_data(t, mark, uid):
    out = b""
    for d in t.since(mark, "DATA"):
        if d.get("uid") == uid:
            try:
                out += base64.b64decode(d.get("data") or "")
            except Exception:
                pass
    return out


def proc_run(h, node, at, c=None, typ=""):
    # 주인이 실행해 터미널 카드를 at 자리에 놓는다 -> (process uid, card)
    body = {"nodeId": node, "authKey": E.instkey, "place": {"hash": h, "at": {"x": at[0], "y": at[1]}}}
    if typ:
        body["type"] = typ
    cl = c or E.A
    s, b = cl.call("POST", "/processes/exec", body, tab=E.T["A"].tab_id)
    assert s == 200, ("실행 실패", s, b)
    return b["process"]["uid"], b["card"]


def proc_visibility():
    ensure_worker()
    A = E.A
    tr = mktree()
    h = new_board(A, "proc-vis")
    z = mkzone(h, 2000, 2000, 3000, 2000, [("B", 10), ("C", 20)])
    tabB, tabC, tabX = view_tab(U("B"), h), view_tab(U("C"), h), view_tab(U("X"), h)
    uid, card = proc_run(h, E.s_tick, (7000, 2100))  # 구역 밖에서 계속 출력하는 process
    chk("전제: 구역 밖에 놓인 터미널 카드(zoneId null)", card["zoneId"] is None and card["kind"] == "terminal", card["zoneId"])
    time.sleep(1.0)
    cid = card["id"]
    for u in "BCX":
        chk(f"[새는 곳] 구역 밖 터미널 카드: {u}의 GET /cards/:id = 404", getc(cid, U(u))[0] == 404, getc(cid, U(u))[0])
    lk = lambda u: L(U(u).call("GET", f"/processes/lookup?uids={uid}")[1])
    ls = lambda u: [p["uid"] for p in L(U(u).call("GET", "/processes")[1])]
    for u in "BC":
        chk(f"[새는 곳] 구역 밖 터미널 카드: {u}의 process 조회(lookup) 없음 · 목록에 없음 · 화면 복원(snapshot) 404", lk(u) == [] and uid not in ls(u) and U(u).call("GET", f"/processes/snapshot/{uid}")[0] == 404, (lk(u), uid in ls(u), U(u).call("GET", f"/processes/snapshot/{uid}")[0]))
    mB, mC, mX = tabB.mark(), tabC.mark(), tabX.mark()
    time.sleep(1.5)
    chk("[새는 곳] 구역 밖: 출력(DATA)이 B·C·X의 탭에 안 옴", not frames_data(tabB, mB, uid) and not frames_data(tabC, mC, uid) and not frames_data(tabX, mX, uid), (len(frames_data(tabB, mB, uid)), len(frames_data(tabC, mC, uid))))
    # 구역으로 옮김 -> 보이고 출력이 옴
    s, c = patchc(cid, x=2100, y=2100)
    chk("터미널 카드를 구역으로 옮김: zoneId = 구역", ok(s) and c["zoneId"] == z.id, (s, c.get("zoneId")))
    mB, mC, mX = tabB.mark(), tabC.mark(), tabX.mark()
    time.sleep(1.5)
    chk("구역으로 옮기면 B·C의 탭에 출력(DATA)이 옴 · X는 안 옴", frames_data(tabB, mB, uid) and frames_data(tabC, mC, uid) and not frames_data(tabX, mX, uid), (len(frames_data(tabB, mB, uid)), len(frames_data(tabC, mC, uid)), len(frames_data(tabX, mX, uid))))
    for u in "BC":
        chk(f"구역 안: {u}의 카드 읽기 200(level) · process 조회 있음 · 목록에 있음 · snapshot 200", getc(cid, U(u))[0] == 200 and len(lk(u)) == 1 and uid in ls(u) and U(u).call("GET", f"/processes/snapshot/{uid}")[0] == 200, (getc(cid, U(u))[0], lk(u), uid in ls(u)))
    chk("방문자가 보는 process의 permission = 구역 단계(B 10 · C 20)", D(lk("B")[0] if lk("B") else {}).get("permission") == 10 and D(lk("C")[0] if lk("C") else {}).get("permission") == 20, ([x.get("permission") for x in lk("B")], [x.get("permission") for x in lk("C")]))
    chk("[새는 곳] X는 구역 안이어도 process 조회·카드 읽기 안 됨", lk("X") == [] and getc(cid, U("X"))[0] == 404, "")
    # 다시 뺌 -> 끊김
    s, c = patchc(cid, x=7000, y=2100)
    time.sleep(0.6)
    mB, mC = tabB.mark(), tabC.mark()
    time.sleep(1.5)
    chk("[새는 곳] 구역 밖으로 다시 빼면 B·C의 출력(DATA)이 끊김", not frames_data(tabB, mB, uid) and not frames_data(tabC, mC, uid), (len(frames_data(tabB, mB, uid)), len(frames_data(tabC, mC, uid))))
    chk("[새는 곳] 다시 뺀 뒤 카드 404 · process 조회 없음", getc(cid, U("B"))[0] == 404 and lk("B") == [] and lk("C") == [], "")
    # 구역 지우기·구역 사람 빼기·구역 옮김으로도 끊김
    patchc(cid, x=2100, y=2100)
    time.sleep(0.6)
    zput(z.id, [("B", 10)])
    time.sleep(0.6)
    mB, mC = tabB.mark(), tabC.mark()
    time.sleep(1.5)
    chk("[새는 곳] 구역에서 C를 빼면 C의 출력(DATA)이 끊김 · B는 계속 받음", not frames_data(tabC, mC, uid) and frames_data(tabB, mB, uid), (len(frames_data(tabC, mC, uid)), len(frames_data(tabB, mB, uid))))
    zput(z.id, [("B", 10), ("C", 20)])
    time.sleep(0.6)
    mC = tabC.mark()
    time.sleep(1.5)
    chk("구역에 C를 다시 넣으면 C가 출력을 다시 받음", bool(frames_data(tabC, mC, uid)), len(frames_data(tabC, mC, uid)))
    zdel(z.id)
    time.sleep(0.6)
    mB, mC = tabB.mark(), tabC.mark()
    time.sleep(1.5)
    chk("[새는 곳] 구역을 지우면 B·C의 출력(DATA)이 끊김 · 카드 404", not frames_data(tabB, mB, uid) and not frames_data(tabC, mC, uid) and getc(cid, U("B"))[0] == 404, "")
    A.call("POST", f"/processes/kill/{uid}", {"force": True}, tab=E.T["A"].tab_id)
    inv(h, "프로세스 보임 시험")


def proc_input():
    ensure_worker()
    A = E.A
    h = new_board(A, "proc-in")
    z = mkzone(h, 2000, 2000, 3000, 2000, [("B", 10), ("C", 20), ("D", 30)])
    uid, card = proc_run(h, E.s_read, (2100, 2100))
    chk("전제: 터미널 카드가 구역 위", card["zoneId"] == z.id, card["zoneId"])
    tabs = {k: view_tab(U(k), h) for k in "BCD"}
    time.sleep(1.0)
    b64 = lambda s: base64.b64encode(s.encode()).decode()

    def type_(u, word):
        m = tabs[u].mark() if u in tabs else 0
        ms = {k: t.mark() for k, t in tabs.items()}
        tabs[u].send("PROCESS:INPUT", {"uid": uid, "data": b64(word + "\r")}) if u in tabs else None
        time.sleep(1.0)
        return {k: frames_data(t, ms[k], uid) for k, t in tabs.items()}

    out = type_("B", "FROMB")
    chk("[새는 곳] 보기(B)의 입력은 process에 안 들어감(got:FROMB 출력이 없음)", all(b"got:FROMB" not in v for v in out.values()), {k: v[-60:] for k, v in out.items()})
    out = type_("C", "FROMC")
    chk("조작(C)의 입력은 들어감: got:FROMC가 구역 사람 모두의 탭에 출력됨", all(b"got:FROMC" in v for v in out.values()), {k: v[-60:] for k, v in out.items()})
    out = type_("D", "FROMD")
    chk("편집(D)의 입력도 들어감", all(b"got:FROMD" in v for v in out.values()), {k: v[-60:] for k, v in out.items()})
    tX = view_tab(U("X"), h)
    mX = tX.mark()
    tX.send("PROCESS:INPUT", {"uid": uid, "data": b64("FROMX\r")})
    time.sleep(1.0)
    out = {k: frames_data(t, 0, uid) for k, t in tabs.items()}
    chk("[새는 곳] X의 입력은 들어가지 않음(got:FROMX 없음)", all(b"got:FROMX" not in v for v in out.values()), "")
    # 구역 밖의 process에는 방문자 입력이 안 들어감
    uid2, card2 = proc_run(h, E.s_read, (9000, 2100))
    chk("전제: 구역 밖 터미널 카드", card2["zoneId"] is None, card2["zoneId"])
    tabs["C"].send("PROCESS:INPUT", {"uid": uid2, "data": b64("OUTSIDE\r")})
    A_tab = view_tab(A, h)
    A_tab.send("PROCESS:INPUT", {"uid": uid2, "data": b64("OWNERIN\r")})
    time.sleep(1.0)
    got = frames_data(A_tab, 0, uid2)
    chk("[새는 곳] 구역 밖 process에 방문자(C)의 입력은 안 들어가고(got:OUTSIDE 없음) 주인의 입력은 들어감(got:OWNERIN)", b"got:OUTSIDE" not in got and b"got:OWNERIN" in got, got[-80:])
    # 크기: 가져오기·바꾸기
    cid = card["id"]
    for nm, f in [("크기 가져오기(size-owner)", lambda c, t: c.call("POST", f"/processes/size-owner/{uid}", None, tab=t)), ("크기 바꾸기(resize)", lambda c, t: c.call("POST", f"/processes/resize/{uid}", {"rows": 30, "cols": 90}, tab=t))]:
        sB = f(U("B"), tabs["B"].tab_id)[0]
        chk(f"[새는 곳] 보기(B)의 {nm} = 403", sB == 403, sB)
        sX = f(U("X"), tX.tab_id)[0]
        chk(f"[새는 곳] X의 {nm} = 404", sX == 404, sX)
    sC = U("C").call("POST", f"/processes/size-owner/{uid}", None, tab=tabs["C"].tab_id)[0]
    chk("조작(C)의 크기 가져오기 = 200(주인이 탁자를 안 보는 동안 구역 안 조작 이상 탭이 후보)", sC == 200, sC)
    sR = U("C").call("POST", f"/processes/resize/{uid}", {"rows": 30, "cols": 90}, tab=tabs["C"].tab_id)[0]
    chk("조작(C)의 크기 바꾸기 = 200(크기 주인이 된 뒤)", sR == 200, sR)
    # 종료
    sB = U("B").call("POST", f"/processes/kill/{uid}", {"force": False}, tab=tabs["B"].tab_id)[0]
    sX = U("X").call("POST", f"/processes/kill/{uid}", {"force": False}, tab=tX.tab_id)[0]
    chk("[새는 곳] 보기(B)의 종료 요청 = 403 · X = 404", sB == 403 and sX == 404, (sB, sX))
    chk("거절된 종료 뒤 process는 계속 실행 중(종료 요청 기록 없음)", live_row(prow(uid)) and not prow(uid)["requested"], prow(uid))
    sC = U("C").call("POST", f"/processes/kill/{uid}", {"force": False}, tab=tabs["C"].tab_id)[0]
    chk("조작(C)의 종료 요청 = 200 · 곧 끝남", sC == 200 and wait_until(lambda: not live_row(prow(uid)), 8), (sC, prow(uid)))
    A.call("POST", f"/processes/kill/{uid2}", {"force": True}, tab=E.T["A"].tab_id)
    inv(h, "프로세스 입력 시험")


def proc_hide():
    # 각자 닫음: C가 치우면 C만 hidden · A에게 watchers · 모두 치우면 카드 삭제 · 보기(B)는 실행 중에도 닫기 가능 · 조작·주인은 종료 요청 전 400
    ensure_worker()
    A = E.A
    h = new_board(A, "proc-hide")
    z = mkzone(h, 2000, 2000, 3000, 2000, [("B", 10), ("C", 20)])
    uid, card = proc_run(h, E.s_quick, (2100, 2100))
    cid = card["id"]
    wait_until(lambda: not live_row(prow(uid)), 5)
    chk("전제: 끝난 process의 카드가 구역 위 · 모두 안 치움 · 주인에게 watchers = 2(B·C)", card["zoneId"] == z.id and getc(cid)[1]["hidden"] is False and getc(cid)[1]["watchers"] == 2, getc(cid)[1])
    s, b = closec(cid, c=U("C"))
    chk("C가 닫음 = 200 · 카드는 남고 C에게 hidden true", s == 200 and D(b).get("hidden") is True and D(b).get("id") == cid, (s, b))
    chk("[각자] C만 치움: B에게는 hidden false · 주인 A에게는 hidden false · 카드가 남음", getc(cid, U("B"))[1]["hidden"] is False and getc(cid)[1]["hidden"] is False and getc(cid, U("C"))[1]["hidden"] is True, "")
    chk("A에게 watchers = 1(B가 아직 봄) · 방문자(B·C)의 카드 JSON에는 watchers가 없음", getc(cid)[1]["watchers"] == 1 and "watchers" not in getc(cid, U("B"))[1] and "watchers" not in getc(cid, U("C"))[1], (getc(cid)[1].get("watchers"), getc(cid, U("B"))[1].get("watchers")))
    s, b = closec(cid, c=U("B"))
    chk("B도 닫음 = 200 · 카드가 남음(A가 아직 안 치움) · A의 watchers = 0", s == 200 and getc(cid)[0] == 200 and getc(cid)[1]["watchers"] == 0, (s, getc(cid)[1].get("watchers")))
    s, b = U("C").call("POST", f"/cards/{cid}/show")
    chk("C가 다시 보기(show) = 200 · hidden false · A의 watchers = 1", s == 200 and D(b).get("hidden") is False and getc(cid)[1]["watchers"] == 1, (s, b))
    s, b = U("X").call("POST", f"/cards/{cid}/show")
    chk("[새는 곳] X의 다시 보기 = 404 · X의 닫기 = 404", s == 404 and closec(cid, c=U("X"))[0] == 404, s)
    s, b = closec(cid, c=U("C"))
    s, b = closec(cid)
    chk("A(주인)가 마지막으로 닫음 = 모두 치움 -> 카드 삭제(200 {id, raised: []})", s == 200 and D(b).get("id") == cid and getc(cid)[0] == 404, (s, b, getc(cid)[0]))
    chk("지운 카드: 방문자도 404", all(getc(cid, U(u))[0] == 404 for u in "BC"), "")
    # 실행 중: 보기(B)는 닫기 가능, 조작·주인은 종료 요청 전 400
    uid2, card2 = proc_run(h, E.s_loop, (2100, 2700))
    cid2 = card2["id"]
    s, b = closec(cid2, c=U("B"))
    chk("실행 중 터미널: 보기(B)는 자기 화면에서 닫기 가능 = 200 · hidden true", s == 200 and D(b).get("hidden") is True, (s, b))
    s, b = closec(cid2, c=U("C"))
    chk("실행 중 터미널: 조작(C)의 닫기 = 400(먼저 종료해야 함)", s == 400, (s, b))
    s, b = closec(cid2)
    chk("실행 중 터미널: 주인(A)의 닫기 = 400(먼저 종료해야 함)", s == 400, (s, b))
    s, b = closec(cid2, c=U("X"))
    chk("[새는 곳] 실행 중 터미널: X의 닫기 = 404", s == 404, s)
    s, b = closec(cid2, all_=True, c=U("C"))
    chk("[새는 곳] 방문자(C)의 ?all=1(모두에게서 치우기, 주인만) = 403", s == 403, s)
    chk("그 뒤 카드가 그대로 남음", getc(cid2)[0] == 200, "")
    # 종료 요청 뒤에는 조작도 닫을 수 있음
    A.call("POST", f"/processes/kill/{uid2}", {"force": False}, tab=E.T["A"].tab_id)
    wait_until(lambda: not live_row(prow(uid2)), 8)
    s, b = closec(cid2, c=U("C"))
    chk("종료 요청 뒤(끝남)에는 C가 닫음 = 200", s == 200 and D(b).get("hidden") is True, (s, b))
    # 사람이 빠져 남은 사람이 모두 치운 상태가 되면 카드 삭제
    uid3, card3 = proc_run(h, E.s_quick, (2100, 3300))
    cid3 = card3["id"]
    wait_until(lambda: not live_row(prow(uid3)), 5)
    closec(cid3)  # 주인
    closec(cid3, c=U("B"))
    chk("전제: A·B가 치웠고 C가 아직 안 치움 -> 카드가 남음", getc(cid3)[0] == 200, getc(cid3)[0])
    zput(z.id, [("B", 10)])
    time.sleep(0.8)
    chk("구역에서 C(아직 안 치운 사람)가 빠지면 남은 A·B가 모두 치운 상태 -> 카드 삭제", getc(cid3)[0] == 404, getc(cid3)[0])
    zput(z.id, [("B", 10), ("C", 20)])
    inv(h, "각자 닫음")


def proc_kill():
    # 강제 종료 ①: 종료 요청 뒤 조작 이상(주인 + 구역의 조작 이상)이 모두 치우면 보기(B)가 보고 있어도 강제 종료
    ensure_worker()
    A = E.A
    h = new_board(A, "proc-kill")
    zs = {k: mkzone(h, 2000 + i * 1500, 2000, 1200, 1200, [("B", 10), ("C", 20)] if k != "e" else [("B", 10)]) for i, k in enumerate("abcde")}
    P = {}
    for i, k in enumerate("abcde"):
        P[k] = proc_run(h, E.s_trap, (2100 + i * 1500, 2100))
        chk(f"전제: 프로세스 {k}의 카드가 구역 {k} 위", P[k][1]["zoneId"] == zs[k].id, P[k][1]["zoneId"])
    t0 = time.time()
    for k in P:
        s, b = A.call("POST", f"/processes/kill/{P[k][0]}", {"force": False}, tab=E.T["A"].tab_id)
        assert s == 200, (s, b)
    time.sleep(1.2)
    # a: A만 치움(C는 봄) -> 안 죽음 / 나중에 C도 치움 -> 죽음(B가 안 치워도)
    # b: A만 치움 -> C를 구역에서 뺌 -> 죽음 / c: A만 치움 -> C를 보기로 내림 -> 죽음 / d: A·C 모두 치움(B는 봄) -> 10초 뒤 주기 검사로 죽음
    for k in "abcd":
        s, b = closec(P[k][1]["id"])
        assert s == 200, ("A 닫기", k, s, b)
    s, b = closec(P["e"][1]["id"], c=U("B"))  # e: 구역에 B(보기)만 · B가 치움 · 주인 A는 안 치움
    assert s == 200, ("B 닫기", s, b)
    s, b = closec(P["d"][1]["id"], c=U("C"))
    chk("[강제 종료 ①] 종료 요청 뒤 A·C가 치움 · B는 아직 봄: 카드 d가 남음(B가 안 치움)", s == 200 and getc(P["d"][1]["id"])[0] == 200, (s, getc(P["d"][1]["id"])[0]))
    time.sleep(max(0.0, t0 + 11.5 - time.time()))
    rows = {k: prow(P[k][0]) for k in P}
    chk("[강제 종료 ①] 종료 요청 11.5초 뒤: C가 아직 보는 process a·b·c는 안 죽음(주인이 치웠어도 조작 이상이 봄)", all(live_row(rows[k]) and not rows[k]["forced"] for k in "abc"), {k: rows[k] for k in "abc"})
    chk("[강제 종료 ①] 주인(A)이 안 치웠으면 방문자(B)가 모두 치워도 안 죽음(e)", live_row(rows["e"]) and not rows["e"]["forced"], rows["e"])
    chk("[강제 종료 ①] 종료 요청 10초 뒤 주기 검사: A·C가 모두 치운 d는 B가 보고 있어도 강제 종료(137·forced)", rows["d"]["forced"] and rows["d"]["status"] == "FAILED" and rows["d"]["exit"] == "137", rows["d"])
    tc = time.time()
    s, b = closec(P["a"][1]["id"], c=U("C"))
    wait_until(lambda: not live_row(prow(P["a"][0])), 4, 0.1)
    ra = prow(P["a"][0])
    chk("[강제 종료 ①] a: C가 마지막으로 치우면(유예 지난 뒤) 곧바로 강제 종료 · B는 안 치웠어도", s == 200 and ra["forced"] and ra["exit"] == "137" and time.time() - tc <= 3, (s, ra, round(time.time() - tc, 1)))
    zput(zs["b"].id, [("B", 10)])
    wait_until(lambda: not live_row(prow(P["b"][0])), 4, 0.1)
    rb = prow(P["b"][0])
    chk("[강제 종료 ①] b: 아직 보던 C를 구역에서 빼면 강제 종료(조작 이상이 모두 치운 상태)", rb["forced"] and rb["exit"] == "137", rb)
    zput(zs["c"].id, [("B", 10), ("C", 10)])
    wait_until(lambda: not live_row(prow(P["c"][0])), 4, 0.1)
    rc = prow(P["c"][0])
    chk("[강제 종료 ①] c: 아직 보던 C를 보기(10)로 내리면 강제 종료", rc["forced"] and rc["exit"] == "137", rc)
    uidz = P["e"][0]
    s, b = U("B").call("POST", f"/processes/kill/{uidz}", {"force": True}, tab=E.T["B"].tab_id)
    chk("[새는 곳] 보기(B)의 강제 종료 요청(force:true) = 403", s == 403, s)
    A.call("POST", f"/processes/kill/{uidz}", {"force": True}, tab=E.T["A"].tab_id)
    for k in "abcde":
        if live_row(prow(P[k][0])):
            A.call("POST", f"/processes/kill/{P[k][0]}", {"force": True}, tab=E.T["A"].tab_id)
    inv(h, "강제 종료")


# ============================================================ 동시
def inv_bad(h):
    b = board_of(E.A, h)
    bad = [(c["id"], c["kind"], rect(c), c["zoneId"], expected_zone(rect(c), b["zones"])) for c in b["cards"] if c["zoneId"] != expected_zone(rect(c), b["zones"])]
    zs = b["zones"]
    over = [(a["id"], z["id"]) for i, a in enumerate(zs) for z in zs[i + 1:] if a["x"] < z["x"] + z["w"] and z["x"] < a["x"] + a["w"] and a["y"] < z["y"] + z["h"] and z["y"] < a["y"] + a["h"]]
    return bad, over, len(b["cards"])


def race_zone_card():
    # 구역 옮기기 대 카드 옮기기(여러 번) — 매 판 끝에 불변식
    A, C = E.A, U("C")
    tr = mktree()
    h = new_board(A, "race-zc")
    z = mkzone(h, 2000, 2000, 1400, 1400, [("C", 20)])
    cards = [ocard(h, 2050 + (i % 3) * 450, 2050 + (i // 3) * 450, nodeId=tr.shr) for i in range(6)]
    recs = []
    for r in range(RACE_ROUNDS):
        zx = 2600 if r % 2 == 0 else 2000
        k1, k2 = cards[r % 6], cards[(r + 3) % 6]
        res = race([lambda: zpatch(z.id, x=zx), lambda: patchc(k1["id"], x=2050 + RACE_RNG.randrange(0, 1300), y=2050 + RACE_RNG.randrange(0, 1300)), lambda: patchc(k2["id"], c=C, x=2050 + RACE_RNG.randrange(0, 1300), y=2050 + RACE_RNG.randrange(0, 1300))])
        bad, over, n = inv_bad(h)
        recs.append(dict(codes=[x[0] for x in res], dt=max(x[2] for x in res), bad=bad, over=over))
    R = len(recs)
    chk(f"구역 옮기기 대 카드 옮기기(주인·방문자) {R}번 동시: 구역·주인의 카드 이동은 200 · 방문자는 200·400·403·404만 · 5xx 없음", all(r["codes"][0] == 200 and r["codes"][1] == 200 and r["codes"][2] in (200, 400, 403, 404) for r in recs), [r["codes"] for r in recs if not (r["codes"][0] == 200 and r["codes"][1] == 200 and r["codes"][2] in (200, 400, 403, 404))][:4])
    slow = max(r["dt"] for r in recs)
    chk(f"구역 옮기기 대 카드 옮기기: 가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}초")
    badr = [(i, r["bad"][:2]) for i, r in enumerate(recs) if r["bad"]]
    chk(f"구역 옮기기 대 카드 옮기기: 매 판 끝 불변식(카드 zoneId = 계산한 값) {R}판 모두 통과", not badr, f"어긋난 판 {len(badr)}개 {badr[:2]}")
    chk("구역 옮기기 대 카드 옮기기: 구역끼리 안 겹침", not any(r["over"] for r in recs), "")
    ok_c = sum(r["codes"][2] == 200 for r in recs)
    note(f"구역 옮기기 대 방문자 카드 이동 {R}번 중 방문자 성공 {ok_c} · 거절 {R - ok_c}")
    leak_check(h, "구역 대 카드 경합 뒤")


def race_zone_zone():
    A = E.A
    # 같은 자리에 동시에 구역 만들기: 정확히 하나만 성공
    wins = []
    for r in range(max(5, RACE_ROUNDS // 4)):
        h = new_board(A, f"race-zz{r}")
        res = race([lambda: zpost(h, 2000, 2000, 400, 400) for _ in range(8)])
        codes = sorted(x[0] for x in res)
        bad, over, n = inv_bad(h)
        wins.append((codes.count(201), codes.count(400), len(board_of(A, h)["zones"]), bool(over)))
        A.call("DELETE", f"/boards/{h}")
    chk("같은 자리에 구역 만들기 8개 동시: 정확히 하나만 201 · 나머지 400 · 구역 하나 · 겹침 없음", all(w == (1, 7, 1, False) for w in wins), [w for w in wins if w != (1, 7, 1, False)][:3])
    # 서로 겹치게 두 구역을 동시에 옮김
    outs = []
    for r in range(max(5, RACE_ROUNDS // 4)):
        h = new_board(A, f"race-zm{r}")
        z1, z2 = mkzone(h, 0, 5000, 400, 400), mkzone(h, 10000, 5000, 400, 400)
        res = race([lambda: zpatch(z1.id, x=5000), lambda: zpatch(z2.id, x=5100)])
        bad, over, n = inv_bad(h)
        outs.append((sorted(x[0] for x in res), bool(over)))
        A.call("DELETE", f"/boards/{h}")
    chk("서로 겹치는 자리로 구역 둘을 동시에 옮김: 하나는 200 · 하나는 400 · 겹침 없음", all(o == ([200, 400], False) for o in outs), [o for o in outs if o != ([200, 400], False)][:3])
    # 50개 한도 경합: 48개 + 동시에 6개 -> 2개만 성공
    h = new_board(A, "race-z50")
    for i in range(48):
        zpost(h, i * 200, 0, 200, 200)
    res = race([lambda i=i: zpost(h, 100000 + i * 300, 0, 200, 200) for i in range(6)])
    codes = sorted(x[0] for x in res)
    n = len(board_of(A, h)["zones"])
    chk("구역 48개인 탁자에 6개를 동시에 만들기: 정확히 2개만 201 · 합계 50 · 5xx 없음", codes == [201, 201, 400, 400, 400, 400] and n == 50, (codes, n))
    # 사람 넣기 대 구역 지우기
    h = new_board(A, "race-zp")
    outs = []
    for r in range(RACE_ROUNDS):
        z = mkzone(h, 2000, 2000, 400, 400)
        res = race([lambda: zput(z.id, [("B", 10), ("C", 20)]), lambda: zdel(z.id)])
        outs.append(([x[0] for x in res], max(x[2] for x in res)))
        bad, over, n = inv_bad(h)
    chk(f"사람 넣기 대 구역 지우기 {RACE_ROUNDS}번 동시: 지우기 200 · 사람 넣기 200 또는 404 · 5xx 없음", all(o[0][1] == 200 and o[0][0] in (200, 404) for o in outs), [o for o in outs if not (o[0][1] == 200 and o[0][0] in (200, 404))][:3])
    chk("사람 넣기 대 구역 지우기: 가장 느린 요청 ≤ 0.9초", max(o[1] for o in outs) <= SLOW, max(o[1] for o in outs))
    left = psql("SELECT count(*) FROM zone_members m LEFT JOIN zones z ON z.id = m.zone_id WHERE z.id IS NULL")
    chk("사람 넣기 대 구역 지우기: 구역 없는 사람 행이 남지 않음", left == "0", left)


def race_member():
    # 사람 빼기 대 그 사람의 요청(이동·열기·카드 안 이동) — 빠진 것을 확인한 뒤 보낸 요청은 전부 거절
    A, C = E.A, U("C")
    tr = mktree()
    h = new_board(A, "race-mem")
    z = mkzone(h, 2000, 2000, 2400, 1500, [("C", 20)])
    F = ocard(h, 2100, 2100, nodeId=tr.shr)
    G = ocard(h, 3100, 2100, nodeId=tr.shr)
    summary = []
    for r in range(RACE_ROUNDS):
        zput(z.id, [("C", 20)])
        done, reqs = {}, []

        def removal():
            time.sleep(RACE_RNG.uniform(0, 0.05))
            s, _ = zput(z.id, [])
            done["s"], done["t"] = s, time.time()

        def requests():
            i, start = 0, time.time()
            while True:
                t = time.time()
                if ("t" in done and t > done["t"] + 0.3) or t > start + 4:
                    break
                if i % 3 == 0:
                    s, _ = patchc(G["id"], c=C, x=3100 + (i % 9) * 3)
                elif i % 3 == 1:
                    s, _ = openc(h, c=C, kind="folder", nodeId=tr.shr_f, parentId=F["id"])
                else:
                    s, _ = goc(F["id"], c=C, nodeId=tr.shr_f if (i // 3) % 2 else tr.shr)
                reqs.append((t, i % 3, s))
                i += 1

        run_threads([removal, requests])
        after = [x for x in reqs if "t" in done and x[0] > done["t"]]
        before_ok = sum(1 for x in reqs if "t" in done and x[0] <= done["t"] and ok(x[2]))
        summary.append(dict(rem=done.get("s"), after=after, n=len(reqs), before_ok=before_ok, leaked=[x for x in after if ok(x[2])], five=[x for x in reqs if x[2] >= 500 or x[2] <= 0]))
    chk(f"사람 빼기 대 그 사람의 요청 {RACE_ROUNDS}번: 사람 빼기 200 · 5xx·시간 초과 없음", all(s["rem"] == 200 and not s["five"] for s in summary), [(s["rem"], s["five"][:2]) for s in summary if s["rem"] != 200 or s["five"]][:3])
    chk("[새는 곳] 빠진 것을 확인한 뒤 보낸 요청(이동·열기·카드 안 이동)은 전부 거절(성공이 하나도 없음)", all(not s["leaked"] for s in summary), [(s["leaked"][:2]) for s in summary if s["leaked"]][:3])
    chk("요청이 실제로 오가며 경합했음(빠진 뒤 요청 수 > 0 · 빠지기 전 성공 > 0)", sum(len(s["after"]) for s in summary) > 0 and sum(s["before_ok"] for s in summary) > 0, (sum(len(s["after"]) for s in summary), sum(s["before_ok"] for s in summary)))
    chk("빠진 C: 카드 읽기 404 · 탁자 읽기 404", getc(G["id"], C)[0] == 404 and C.call("GET", f"/boards/{h}")[0] == 404, "")
    inv(h, "사람 빼기 경합 뒤")
    leak_check(h, "사람 빼기 경합 뒤")


def race_member_exec():
    # 사람 빼기 대 그 사람의 실행·장비 목록(worker)
    ensure_worker()
    A, C = E.A, U("C")
    S = f"{E.W}/share"
    h = new_board(A, "race-mx")
    z = mkzone(h, 2000, 2000, 2400, 1500, [("C", 20)])
    Cd = ocard(h, 2100, 2100, kind="device", nodeId=E.dev, instance=E.instkey, path=S)
    summary, started = [], []
    for r in range(max(8, RACE_ROUNDS // 2)):
        zput(z.id, [("C", 20)])
        done, reqs = {}, []

        def removal():
            time.sleep(RACE_RNG.uniform(0.02, 0.1))
            s, _ = zput(z.id, [])
            done["s"], done["t"] = s, time.time()

        def requests():
            i, start = 0, time.time()
            while True:
                t = time.time()
                if ("t" in done and t > done["t"] + 0.3) or t > start + 5:
                    break
                if i % 2 == 0:
                    s, b = dpost("C", "exec", {"folderId": E.dev, "cmd": f"{S}/run.sh", "cwd": S, "place": {"hash": h, "parentId": Cd["id"]}})
                    if ok(s):
                        started.append(b["process"]["uid"])
                else:
                    s, _ = dpath("C", "dir", E.dev, path=S)
                reqs.append((t, i % 2, s))
                i += 1

        run_threads([removal, requests])
        after = [x for x in reqs if "t" in done and x[0] > done["t"]]
        summary.append(dict(rem=done.get("s"), after=after, leaked=[x for x in after if ok(x[2])], five=[x for x in reqs if x[2] >= 500 or x[2] <= 0], okn=sum(ok(x[2]) for x in reqs)))
    chk("사람 빼기 대 그 사람의 실행·장비 목록: 사람 빼기 200 · 5xx·시간 초과 없음", all(s["rem"] == 200 and not s["five"] for s in summary), [(s["rem"], s["five"][:2]) for s in summary if s["rem"] != 200 or s["five"]][:3])
    chk("[새는 곳] 빠진 것을 확인한 뒤 보낸 실행·장비 목록 요청은 전부 거절", all(not s["leaked"] for s in summary), [s["leaked"][:2] for s in summary if s["leaked"]][:3])
    chk("실행·목록이 실제로 오가며 경합했음(성공한 요청 > 0)", sum(s["okn"] for s in summary) > 0, sum(s["okn"] for s in summary))
    late = [u for u in started if psql(f"SELECT 1 FROM processes WHERE uid = '{u}' AND started_by = {uid_of('C')}") != "1"]
    chk("방문자가 실행한 process의 소유자는 모두 A · 실행한 사람 = C", all(prow(u)["owner"] == uid_of("A") and prow(u)["started_by"] == uid_of("C") for u in started), len(started))
    for u in started:
        if live_row(prow(u)):
            A.call("POST", f"/processes/kill/{u}", {"force": True}, tab=E.T["A"].tab_id)
    inv(h, "실행 경합 뒤")


def race_open_zone():
    # 방문자 열기 대 구역 지우기·줄이기
    A, C = E.A, U("C")
    tr = mktree()
    h = new_board(A, "race-oz")
    mem = [("C", 20)]
    z = mkzone(h, 2000, 2000, 1600, 1200, mem)
    P = ocard(h, 2100, 2100, nodeId=tr.shr)
    recs = []
    for r in range(RACE_ROUNDS):
        res = race([lambda: openc(h, c=C, kind="folder", nodeId=tr.shr_f, parentId=P["id"]), lambda: zdel(z.id)])
        bad, over, n = inv_bad(h)
        kid = res[0][1] if res[0][0] == 201 else None
        recs.append(dict(codes=[x[0] for x in res], dt=max(x[2] for x in res), bad=bad, kid=(getc(kid["id"])[1] if kid else None)))
        z = mkzone(h, 2000, 2000, 1600, 1200, mem)
    R = len(recs)
    chk(f"방문자 열기 대 구역 지우기 {R}번 동시: 열기는 201·403·404만 · 지우기 200 · 5xx 없음", all(r["codes"][0] in (201, 403, 404) and r["codes"][1] == 200 for r in recs), [r["codes"] for r in recs if not (r["codes"][0] in (201, 403, 404) and r["codes"][1] == 200)][:4])
    chk("방문자 열기 대 구역 지우기: 가장 느린 요청 ≤ 0.9초", max(r["dt"] for r in recs) <= SLOW, max(r["dt"] for r in recs))
    badr = [(i, r["bad"][:2]) for i, r in enumerate(recs) if r["bad"]]
    chk(f"방문자 열기 대 구역 지우기: 매 판 끝 불변식 {R}판 모두 통과(열린 카드의 zoneId도 지워진 구역에 안 남음)", not badr, badr[:2])
    first = sum(r["codes"][0] == 201 for r in recs)
    note(f"방문자 열기-구역 지우기 경합 {R}번 중 열기가 먼저(201) {first}번 · 지우기가 먼저 {R - first}번")
    # 방문자 이동 대 구역 줄이기
    recs = []
    z = zones_of(A, h)
    zid = next(iter(z))
    for r in range(RACE_ROUNDS):
        w = 700 if r % 2 == 0 else 1600
        res = race([lambda: patchc(P["id"], c=C, x=2100 + (r % 5) * 7), lambda: zpatch(zid, w=w)])
        bad, over, n = inv_bad(h)
        recs.append(dict(codes=[x[0] for x in res], dt=max(x[2] for x in res), bad=bad))
    chk(f"방문자 카드 이동 대 구역 줄이기·키우기 {R}번 동시: 이동은 200·400·403·404 · 구역 200 · 5xx 없음", all(r["codes"][0] in (200, 400, 403, 404) and r["codes"][1] == 200 for r in recs), [r["codes"] for r in recs if not (r["codes"][0] in (200, 400, 403, 404) and r["codes"][1] == 200)][:4])
    chk("방문자 카드 이동 대 구역 줄이기: 매 판 끝 불변식 통과 · 가장 느린 요청 ≤ 0.9초", not any(r["bad"] for r in recs) and max(r["dt"] for r in recs) <= SLOW, (max(r["dt"] for r in recs), [r["bad"][:1] for r in recs if r["bad"]][:2]))
    leak_check(h, "열기 경합 뒤")


# ============================================================ 맞춤·경계선·구역 옮기기 — S5(서버 보강), REF-react-rework-f5.md "S5(서버 보강) 약속"
# 아래 값·칸 식은 약속 표를 따로 옮긴 것(서버 board/snap.go를 부르거나 읽지 않음)
SNAP_GAP, SPLIT_SHARE, LABEL_H = 8, 0.15, 40
SLOTS = {"l": (1, 0), "r": (2, 0), "full": (0, 0), "tl": (1, 1), "tr": (2, 1), "bl": (1, 2), "br": (2, 2)}  # 칸 -> (열, 행), 0 = 전체
SLOTS_ROW = {"t": (1, 0), "b": (2, 0), "full": (0, 0), "tl": (1, 1), "tr": (1, 2), "bl": (2, 1), "br": (2, 2)}  # 위아래 먼저 나눈 구역: 칸 -> (행, 열)
KMIN = {**MINSIZE, "root": (240, 160)}
SNAP_NODE = [None]


def cut(length, ratio):
    # 경계선 자리 = round(변 길이 * 비율), 0.5는 올림
    return math.floor(length * ratio + 0.5)


def slot_rect(z, slot):
    # 벽에서 8, 경계선 양옆 4씩. 가로 경계선 = 왼쪽 열 splitYl · 오른쪽 열 splitYr
    half = SNAP_GAP // 2
    if z.get("splitDir") == "row":  # FL: 가로 경계선 = splitY(높이), 세로 경계선 = 위 행 splitXt · 아래 행 splitXb(폭)
        row, col = SLOTS_ROW[slot]
        x0, x1 = z["x"] + SNAP_GAP, z["x"] + z["w"] - SNAP_GAP
        y0, y1 = z["y"] + SNAP_GAP, z["y"] + z["h"] - SNAP_GAP
        if row == 1:
            y1 = z["y"] + cut(z["h"], z["splitY"]) - half
        if row == 2:
            y0 = z["y"] + cut(z["h"], z["splitY"]) + half
        rx = z["splitXb"] if row == 2 else z["splitXt"]
        if col == 1:
            x1 = z["x"] + cut(z["w"], rx) - half
        if col == 2:
            x0 = z["x"] + cut(z["w"], rx) + half
        return (x0, y0, x1 - x0, y1 - y0)
    col, row = SLOTS[slot]
    x0, x1 = z["x"] + SNAP_GAP, z["x"] + z["w"] - SNAP_GAP
    if col == 1:
        x1 = z["x"] + cut(z["w"], z["splitX"]) - half
    if col == 2:
        x0 = z["x"] + cut(z["w"], z["splitX"]) + half
    ry = z["splitYr"] if col == 2 else z["splitYl"]
    y0, y1 = z["y"] + SNAP_GAP, z["y"] + z["h"] - SNAP_GAP
    if row == 1:
        y1 = z["y"] + cut(z["h"], ry) - half
    if row == 2:
        y0 = z["y"] + cut(z["h"], ry) + half
    return (x0, y0, x1 - x0, y1 - y0)


def end_lo(length, need):
    # 경계선의 앞쪽 끝: 앞 칸 = max(종류 최소, 구역의 15%) + 벽 8 + 경계선 쪽 4
    return (max(need, math.ceil(length * SPLIT_SHARE)) + SNAP_GAP + SNAP_GAP // 2) / length


def end_hi(length, need):
    return (length - max(need, math.ceil(length * SPLIT_SHARE)) - SNAP_GAP - SNAP_GAP // 2) / length


def snap_node():
    # 방문자에게 보이는 폴더 카드가 되도록 뿌리 노드를 하나 만들어 둠
    if SNAP_NODE[0] is None:
        SNAP_NODE[0] = mk_node(E.A, "FOLDER", uniq("snapdir"), dev=MAIN)
    return SNAP_NODE[0]


def put(h, x, y, w, hh, kind="folder"):
    # 정확히 그 자리·크기의 카드(열 때는 서버가 비켜 놓을 수 있어 PATCH로 다시 놓음). 이미지·영상 = 가짜 인스턴스(worker 없음)
    kw = dict(nodeId=snap_node()) if kind == "folder" else dict(nodeId=E.dev, instance=MAIN + "#fake0001", path="/s5/file")
    cd = must_open(h, kind=kind, at={"x": x, "y": y}, **kw)
    s, cd = patchc(cd["id"], x=x, y=y, w=w, h=hh)
    assert ok(s) and rect(cd) == (x, y, w, hh), ("카드 놓기", kind, (x, y, w, hh), s, cd)
    return cd["id"]


def snapc(cid, zid, slot, c=None, tab=""):
    return patchc(cid, c=c, tab=tab, snap={"zoneId": zid, "slot": slot})


def must_snap(cid, zid, slot):
    s, b = snapc(cid, zid, slot)
    assert ok(s), ("맞춤 실패", cid, zid, slot, s, b)
    return b


def zsplit(zid, c=None, tab="", **body):
    return (c or E.A).call("PATCH", f"/zones/{zid}/split", body, tab=tab)


def card(cid):
    # 저장된 값(다시 읽기)
    s, b = getc(cid)
    assert s == 200, ("카드 읽기", cid, s, b)
    return b


def getz(h, zid):
    return zones_of(E.A, h)[zid]


def snap_of(c):
    sn = D(c).get("snap")
    return None if sn is None else (sn.get("slot"), sn.get("preW"), sn.get("preH"))


def db_snap(cid):
    return psql(f"SELECT COALESCE(snap_slot,''), COALESCE(pre_w::text,''), COALESCE(pre_h::text,'') FROM cards WHERE id = {cid}")


def splits(z):
    return (D(z).get("splitX"), D(z).get("splitYl"), D(z).get("splitYr"))


def near(a, b):
    return all(x is not None and abs(x - y) < 1e-9 for x, y in zip(a, b))


def state(h):
    # 저장된 값 전체: 카드(자리·크기·구역·맞춤·rev) + 구역(자리·크기·방향·비율)
    b = board_of(E.A, h)
    cards = {c["id"]: (rect(c), c["zoneId"], snap_of(c), c["rev"]) for c in b["cards"]}
    zones = {z["id"]: (rect(z), splits(z), nsplit(z)) for z in b["zones"]}
    return cards, zones


def diff(before, after):
    # 실패 상세용: 달라진 것만
    return {(kind, i): (before[n].get(i), after[n].get(i)) for n, kind in enumerate(("카드", "구역")) for i in set(before[n]) | set(after[n]) if before[n].get(i) != after[n].get(i)}


def deny(label, want, h, act, extra=False):
    # 거절: 응답 코드 + 저장된 값이 전부 그대로
    before = state(h)
    s, b = act()
    after = state(h)
    tag = "[새는 곳] " if want in (403, 404) and ok(s) else ""
    chk(f"{tag}{label} = {want} · 저장된 카드·구역 그대로", s == want and after == before, (s, b, diff(before, after)), extra=extra)


def snap_problems(h):
    b = board_of(E.A, h)
    zs = {z["id"]: z for z in b["zones"]}
    bad = []
    for c in b["cards"]:
        if "snap" not in c:
            bad.append((c["id"], "snap 키 없음"))
            continue
        sn = c["snap"]
        if sn is None:
            continue
        z = zs.get(c["zoneId"])
        if z is None:
            bad.append((c["id"], "맞춤인데 zoneId", c["zoneId"]))
            continue
        if sn["slot"] not in (SLOTS_ROW if z.get("splitDir") == "row" else SLOTS):
            bad.append((c["id"], "구역 방향에 없는 칸", sn["slot"], z.get("splitDir")))
            continue
        want = slot_rect(z, sn["slot"])
        if rect(c) != want:
            bad.append((c["id"], sn["slot"], rect(c), "식", want))
        if c["w"] < KMIN[c["kind"]][0] or c["h"] < KMIN[c["kind"]][1]:
            bad.append((c["id"], "종류 최소보다 작음", rect(c)))
    n = psql(f"SELECT count(*) FROM cards c JOIN boards b ON b.id = c.board_id WHERE b.hash = '{h}' AND ((c.snap_slot IS NULL) <> (c.pre_w IS NULL) OR (c.snap_slot IS NULL) <> (c.pre_h IS NULL) OR (c.snap_slot IS NOT NULL AND c.zone_id IS NULL))")
    if n != "0":
        bad.append(("DB의 snap_slot·pre·zone_id가 어긋난 행", n))
    return bad


def snap_inv(h, label):
    bad = snap_problems(h)
    zbad, over, n = inv_bad(h)
    chk(f"불변식 [{label}]: 카드 {n}장 — 맞춘 카드는 zoneId가 있고 자리·크기 = 식 · 안 맞춘 카드는 pre 없음 · zoneId = 계산한 값 · 구역 안 겹침", not bad and not zbad and not over, f"맞춤 {bad[:3]} zoneId {zbad[:3]} 겹침 {over[:3]}")


def guest_of(zid):
    s, b = E.A.call("POST", f"/zones/{zid}/invites", {"level": 10, "expiresIn": 3600, "allowGuest": True})
    assert ok(s), ("링크 만들기", s, b)
    g = Client()
    s2, b2 = g.call("POST", f"/invites/{b['token']}/accept", {"guestName": uniq("손님")})
    assert ok(s2), ("손님 들어오기", s2, b2)
    return g


def snap_shape():
    A, B = E.A, U("B")
    h = new_board(A, "s5-shape")
    s, z = zpost(h, 2000, 2000, 1200, 900, "모양")
    z = D(z)
    zid = z["id"]
    chk("구역 만들기 응답에 splitX·splitYl·splitYr = 0.5", s == 201 and splits(z) == (0.5, 0.5, 0.5), (s, z))
    chk("탁자 읽기의 구역·저장(DB)도 비율 0.5", splits(getz(h, zid)) == (0.5, 0.5, 0.5) and psql(f"SELECT split_x, split_yl, split_yr FROM zones WHERE id = {zid}") == "0.5|0.5|0.5", splits(getz(h, zid)))
    s, p = zpatch(zid, name="모양 2")
    chk("PATCH /zones/:id 응답에도 비율 셋", s == 200 and splits(p) == (0.5, 0.5, 0.5), (s, p))
    zput(zid, [("B", 10)])
    s, o = openc(h, kind="folder", nodeId=snap_node(), at={"x": 2100, "y": 2100})
    chk("카드 열기 응답에 snap 키 = null", s == 201 and "snap" in D(o) and o["snap"] is None, (s, o))
    cid = o["id"]
    s, p = patchc(cid, x=2120)
    g = card(cid)
    chk("안 맞춘 카드: 고치기·읽기 응답도 snap = null", s == 200 and "snap" in D(p) and p["snap"] is None and "snap" in g and g["snap"] is None, (p, g))
    bd = board_of(A, h)
    chk("탁자 읽기의 모든 카드에 snap 키(모아 보기 카드 포함) = null", all("snap" in c and c["snap"] is None for c in bd["cards"]), bd["cards"])
    s, r = snapc(cid, zid, "l")
    want = {"slot": "l", "preW": 480, "preH": 420}
    chk("맞춘 카드의 snap = {slot, preW, preH} (고치기 응답)", s == 200 and D(r).get("snap") == want, (s, r))
    chk("카드 읽기·탁자 읽기의 snap도 같음", card(cid).get("snap") == want and cards_of(A, h)[cid].get("snap") == want, card(cid).get("snap"))
    chk("DB 저장 = snap_slot l · pre 480x420", db_snap(cid) == "l|480|420", db_snap(cid))
    s, vb = B.call("GET", f"/boards/{h}")
    vz = L(D(vb).get("zones"))
    vc = {c["id"]: c for c in L(D(vb).get("cards"))}
    chk("방문자(보기) 탁자 읽기: 구역에 splitX·splitYl·splitYr · members 없음", s == 200 and len(vz) == 1 and splits(vz[0]) == (0.5, 0.5, 0.5) and "members" not in vz[0], (s, vz))
    chk("방문자 탁자 읽기·카드 읽기에도 snap", D(vc.get(cid)).get("snap") == want and D(getc(cid, B)[1]).get("snap") == want, (vc.get(cid), getc(cid, B)))
    snap_inv(h, "응답 모양")


def snap_fit():
    A = E.A
    h = new_board(A, "s5-fit")
    z = mkzone(h, 2000, 2000, 1200, 900)
    zz = getz(h, z.id)
    hand = {"l": (2008, 2008, 588, 884), "br": (2604, 2454, 588, 438), "full": (2008, 2008, 1184, 884)}
    chk("스크립트의 칸 식 = 약속 표를 손으로 계산한 값(l·br·full)", all(slot_rect(zz, k) == v for k, v in hand.items()), {k: slot_rect(zz, k) for k in hand})
    cid = put(h, 2100, 2100, 480, 420)
    rev = card(cid)["rev"]
    for slot in ("l", "r", "full", "tl", "tr", "bl", "br"):
        s, r = snapc(cid, z.id, slot)
        g = card(cid)
        want = slot_rect(getz(h, z.id), slot)
        rev += 1
        chk(f"맞춤 {slot}: 200 · 자리·크기 = 식 {want} · zoneId = 구역 · snap = 칸 + 처음 크기(480x420) · rev +1 (응답 = 저장)",
            s == 200 and rect(r) == want == rect(g) and r["zoneId"] == g["zoneId"] == z.id and snap_of(r) == snap_of(g) == (slot, 480, 420) and r["rev"] == g["rev"] == rev,
            (s, D(r), rect(g), snap_of(g), g["rev"], rev))
        rev = g["rev"]
    chk("맞추기 전 크기는 DB에도 처음 것", db_snap(cid) == "br|480|420", db_snap(cid))

    before = state(h)
    s, r = snapc(cid, z.id, "br")
    chk("같은 칸 다시 = 200 · rev·자리·크기 그대로", s == 200 and r["rev"] == rev and state(h) == before, (s, D(r).get("rev"), rev, diff(before, state(h))))
    snap_inv(h, "칸 일곱")

    # 홀수 크기 구역: 반올림
    z1 = mkzone(h, 6000, 2000, 1001, 901)
    odd = {"l": (6008, 2008, 489, 885), "r": (6505, 2008, 488, 885), "tl": (6008, 2008, 489, 439), "bl": (6008, 2455, 489, 438)}
    oc = put(h, 6100, 2100, 300, 200)
    for slot, want in odd.items():
        s, r = snapc(oc, z1.id, slot)
        chk(f"홀수 크기 구역(1001x901) {slot} = {want} (경계선 자리 round)", s == 200 and rect(r) == want == rect(card(oc)), (s, rect(card(oc))))

    # 구역 밖 카드를 주인이 맞춤
    out = put(h, 100, 6000, 300, 200)
    rv = card(out)["rev"]
    s, r = snapc(out, z.id, "tr")
    g = card(out)
    chk("구역 밖 카드를 주인이 맞춤 = 200 · zoneId = 그 구역 · 자리 = 식 · pre = 300x200 · rev +1", s == 200 and g["zoneId"] == z.id and rect(g) == slot_rect(getz(h, z.id), "tr") and snap_of(g) == ("tr", 300, 200) and g["rev"] == rv + 1, (s, g))
    # 맞춘 채 다른 구역의 칸으로(주인)
    z2 = mkzone(h, 4000, 2000, 800, 800)
    s, r = snapc(out, z2.id, "full")
    g = card(out)
    chk("맞춘 카드를 주인이 다른 구역에 맞춤 = zoneId 새 구역 · 자리 = 그 구역의 칸 · pre는 처음 것(300x200)", s == 200 and g["zoneId"] == z2.id and rect(g) == slot_rect(getz(h, z2.id), "full") and snap_of(g) == ("full", 300, 200), (s, g))
    # pre는 맞추기 전 크기
    pc = put(h, 2400, 2400, 300, 250)
    got = []
    for slot in ("l", "r", "full", "l"):
        s, r = snapc(pc, z.id, slot)
        got.append((s, snap_of(card(pc))))
    chk("크기 300x250 카드: l -> r -> full -> l 내내 pre = 300x250", got == [(200, (k, 300, 250)) for k in ("l", "r", "full", "l")], got)

    # 거절
    ho = new_board(A, "s5-fit-other")
    zo = mkzone(ho, 2000, 2000, 800, 800)
    g = card(cid)
    sn = {"zoneId": z.id, "slot": "l"}
    for why, body, want, extra in [
        ("없는 칸 'x'", {"snap": {"zoneId": z.id, "slot": "x"}}, 400, False),
        ("빈 칸 이름", {"snap": {"zoneId": z.id, "slot": ""}}, 400, True),
        ("대문자 'L'", {"snap": {"zoneId": z.id, "slot": "L"}}, 400, True),
        ("slot 빠짐", {"snap": {"zoneId": z.id}}, 400, True),
        ("snap + x(지금 값)", {"snap": sn, "x": g["x"]}, 400, False),
        ("snap + y", {"snap": sn, "y": 2100}, 400, False),
        ("snap + w", {"snap": sn, "w": 300}, 400, False),
        ("snap + h", {"snap": sn, "h": 300}, 400, False),
        ("snap + x·y·w·h", {"snap": sn, "x": 2100, "y": 2100, "w": 300, "h": 300}, 400, False),
        ("없는 구역", {"snap": {"zoneId": 99999999, "slot": "l"}}, 404, False),
        ("다른 탁자의 구역", {"snap": {"zoneId": zo.id, "slot": "l"}}, 404, False),
        ("zoneId 빠짐", {"snap": {"slot": "l"}}, 404, True),
    ]:
        deny(f"맞춤 거절: {why}", want, h, lambda body=body: A.call("PATCH", f"/cards/{cid}", body), extra=extra)
    # 약속 표에 없는 것
    s, r = A.call("PATCH", f"/cards/{pc}", {"snap": {"zoneId": z.id, "slot": "r"}, "front": True})
    top = max(c["z"] for c in board_of(A, h)["cards"])
    chk("snap + front 같이 = 200 · 맞춤 + 맨 앞", s == 200 and snap_of(card(pc)) == ("r", 300, 250) and card(pc)["z"] == top, (s, r), extra=True)
    s, r = snapc(oc, z1.id, "r")
    s2, r2 = snapc(cid, z1.id, "r")
    note(f"같은 칸에 카드 둘 맞추기 = {s}·{s2} (겹쳐 놓임, 약속에 규칙 없음)")
    snap_inv(h, "맞춤 거절 뒤")


def snap_perm():
    A, B, C, D_, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "s5-perm")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20), ("D", 30)])
    z2 = mkzone(h, 4000, 2000, 1200, 900, [("C", 20)])
    z3 = mkzone(h, 6000, 2000, 1200, 900, [("B", 10)])
    c1 = put(h, 2100, 2100, 300, 200)
    c3 = put(h, 6100, 2100, 300, 200)
    cout = put(h, 100, 6000, 300, 200)
    for label, want, who, cid, zid in [
        ("보기(B)가 자기 구역 카드를 맞춤", 403, B, c1, z1.id),
        ("X(어느 구역에도 없음)가 맞춤", 404, X, c1, z1.id),
        ("조작(C)이 자기가 든 다른 구역에 맞춤", 400, C, c1, z2.id),
        ("편집(D)이 자기가 안 든 구역에 맞춤", 404, D_, c1, z2.id),
        ("조작(C)이 자기가 안 든 구역에 맞춤", 404, C, c1, z3.id),
        ("조작(C)이 없는 구역에 맞춤", 404, C, c1, 99999999),
        ("조작(C)이 구역 밖 카드를 자기 구역에 맞춤", 404, C, cout, z1.id),
        ("편집(D)이 구역 밖 카드를 자기 구역에 맞춤", 404, D_, cout, z1.id),
        ("조작(C)이 안 든 구역의 카드를 자기 구역에 맞춤", 404, C, c3, z1.id),
        ("보기(B)가 보기로 든 구역의 카드를 맞춤", 403, B, c3, z3.id),
    ]:
        deny(f"맞춤 권한: {label}", want, h, lambda who=who, cid=cid, zid=zid: snapc(cid, zid, "l", c=who))
    s, r = snapc(c1, z1.id, "l", c=C)
    chk("조작(C)이 자기 카드가 놓인 구역에 맞춤 = 200 · level 20 · 저장 = 식", s == 200 and r["level"] == 20 and rect(card(c1)) == slot_rect(getz(h, z1.id), "l") and snap_of(card(c1)) == ("l", 300, 200), (s, r))
    s, r = snapc(c1, z1.id, "r", c=D_)
    chk("편집(D)도 = 200 · level 30 · 저장 = 식 · pre는 처음 것", s == 200 and r["level"] == 30 and rect(card(c1)) == slot_rect(getz(h, z1.id), "r") and snap_of(card(c1)) == ("r", 300, 200), (s, r))
    deny("맞춤 권한: 맞춰 둔 카드를 보기(B)가 다른 칸으로", 403, h, lambda: snapc(c1, z1.id, "l", c=B))
    g = guest_of(z1.id)
    s, vb = g.call("GET", f"/boards/{h}")
    chk("전제: 초대 링크 손님이 그 구역 카드를 읽음(snap 포함)", s == 200 and any(c["id"] == c1 and snap_of(c) == ("r", 300, 200) for c in D(vb).get("cards", [])), (s, vb))
    deny("맞춤 권한: 손님", 403, h, lambda: snapc(c1, z1.id, "l", c=g))
    deny("경계선 권한: 손님", 403, h, lambda: zsplit(z1.id, c=g, x=0.4))
    leak_check(h, "맞춤 권한 뒤")
    snap_inv(h, "맞춤 권한")


def snap_narrow():
    A, C = E.A, U("C")
    h = new_board(A, "s5-narrow")
    # 폭: 구역 500 — 왼쪽 칸 238 < 폴더 최소 240
    z = mkzone(h, 2000, 2000, 500, 600, [("C", 20)])
    img = put(h, 2100, 2100, 200, 150, kind="image")
    fld = put(h, 2150, 2300, 300, 200)
    s, r = snapc(img, z.id, "r")
    chk("좁은 구역(500): 이미지(최소 160) r = 238 폭 · 경계선 그대로 0.5", s == 200 and rect(card(img)) == (2254, 2008, 238, 584) and splits(getz(h, z.id)) == (0.5, 0.5, 0.5), (s, rect(card(img)), splits(getz(h, z.id))))
    rv = card(img)["rev"]
    s, r = snapc(fld, z.id, "l")
    zz = getz(h, z.id)
    chk("폴더 l(칸 238 < 최소 240): 200 · 경계선만 필요한 만큼(252/500) · yl·yr 그대로", s == 200 and near(splits(zz), (252 / 500, 0.5, 0.5)), (s, r, splits(zz)))
    chk("  -> 폴더 폭 = 240(종류 최소) · 응답 = 저장 = 식", s == 200 and rect(r) == rect(card(fld)) == (2008, 2008, 240, 584) == slot_rect(zz, "l"), (rect(card(fld)),))
    g = card(img)
    chk("  -> 이웃 맞춘 카드(r)의 자리·크기도 바뀌고 rev +1 · 칸·pre 그대로", rect(g) == (2256, 2008, 236, 584) == slot_rect(zz, "r") and g["rev"] == rv + 1 and snap_of(g) == ("r", 200, 150), (rect(g), g["rev"], rv, snap_of(g)))
    # 방문자도 같은 일
    hv = new_board(A, "s5-narrow-v")
    zv = mkzone(hv, 2000, 2000, 500, 600, [("C", 20)])
    vi = put(hv, 2100, 2100, 200, 150, kind="image")
    vf = put(hv, 2150, 2300, 300, 200)
    must_snap(vi, zv.id, "r")
    s, r = snapc(vf, zv.id, "l", c=C)
    chk("방문자 조작(C)의 맞춤도 경계선을 옮기고 이웃(주인이 맞춘 카드)이 같이 바뀜", s == 200 and near(splits(getz(hv, zv.id)), (252 / 500, 0.5, 0.5)) and rect(card(vi)) == (2256, 2008, 236, 584) and rect(card(vf)) == (2008, 2008, 240, 584), (s, r, splits(getz(hv, zv.id)), rect(card(vi))))
    snap_inv(hv, "방문자의 좁은 칸")

    # 양쪽 다 못 채움: 구역 480
    z2 = mkzone(h, 5000, 2000, 480, 600)
    fa = put(h, 5100, 2100, 300, 200)
    fb = put(h, 5120, 2300, 300, 200)
    s, r = snapc(fa, z2.id, "r")
    zz = getz(h, z2.id)
    chk("구역 480: 폴더 r(칸 228) -> 경계선 228/480 · 폭 240", s == 200 and near(splits(zz), (228 / 480, 0.5, 0.5)) and rect(card(fa)) == (5232, 2008, 240, 584), (s, splits(zz), rect(card(fa))))
    deny("구역 480: 두 번째 폴더 l(양쪽 다 240을 못 채움)", 400, h, lambda: snapc(fb, z2.id, "l"))
    cout = put(h, 100, 6000, 300, 200)
    deny("  구역 밖 카드로 해도(그대로 구역 밖)", 400, h, lambda: snapc(cout, z2.id, "l"))

    # 높이: 구역 600x340
    z3 = mkzone(h, 8000, 2000, 600, 340)
    ft = put(h, 8010, 2010, 300, 200)
    fb2 = put(h, 8200, 2100, 300, 200)
    im = put(h, 8300, 2150, 200, 150, kind="image")
    s, r = snapc(ft, z3.id, "tl")
    zz = getz(h, z3.id)
    chk("높이 340: 폴더 tl(칸 158 < 160) -> 왼쪽 가로 경계선만 172/340 · 높이 160", s == 200 and near(splits(zz), (0.5, 172 / 340, 0.5)) and rect(card(ft)) == (8008, 2008, 288, 160), (s, splits(zz), rect(card(ft))))
    deny("높이 340: 폴더 bl(아래 칸 156 < 160, 위 폴더 때문에 못 옮김)", 400, h, lambda: snapc(fb2, z3.id, "bl"))
    s, r = snapc(im, z3.id, "bl")
    chk("이미지(최소 120) bl = 200 · 높이 156 · 경계선 그대로", s == 200 and rect(card(im)) == (8008, 2176, 288, 156) and near(splits(getz(h, z3.id)), (0.5, 172 / 340, 0.5)), (s, rect(card(im))))
    s, r = snapc(fb2, z3.id, "tr")
    chk("폴더 tr -> 오른쪽 가로 경계선만 172/340(왼쪽 그대로)", s == 200 and near(splits(getz(h, z3.id)), (0.5, 172 / 340, 172 / 340)) and rect(card(fb2))[3] == 160, (s, splits(getz(h, z3.id))))

    # 꽉 칸의 폭은 경계선으로 못 맞춤: 255 / 256
    z4 = mkzone(h, 11000, 2000, 255, 600)
    f4 = put(h, 11005, 2100, 240, 200)
    deny("구역 폭 255: 폴더 full(칸 239 < 240)", 400, h, lambda: snapc(f4, z4.id, "full"))
    zpatch(z4.id, w=256)
    s, r = snapc(f4, z4.id, "full")
    chk("구역 폭 256: 폴더 full = 200 · 폭 240", s == 200 and rect(card(f4)) == (11008, 2008, 240, 584), (s, r))

    # 빈 쪽 칸도 구역의 15% 이상
    z5 = mkzone(h, 14000, 2000, 300, 600)
    f5 = put(h, 14020, 2100, 240, 200)
    deny("구역 폭 300: 폴더 l(빈 오른쪽 15% = 45를 남기면 왼쪽 240이 안 됨)", 400, h, lambda: snapc(f5, z5.id, "l"))
    z6 = mkzone(h, 17000, 2000, 320, 600)
    f6 = put(h, 17020, 2100, 240, 200)
    s, r = snapc(f6, z6.id, "l")
    chk("구역 폭 320: 폴더 l = 200 · 경계선 252/320", s == 200 and near(splits(getz(h, z6.id)), (252 / 320, 0.5, 0.5)) and rect(card(f6))[2] == 240, (s, splits(getz(h, z6.id))))
    snap_inv(h, "좁은 칸")


def snap_release():
    A, B, C = E.A, U("B"), U("C")
    h = new_board(A, "s5-rel")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    cid = put(h, 2100, 2100, 300, 200)
    put(h, 100, 6000, 300, 200)  # 위에 얹힌 카드(front가 실제로 바뀌게)
    must_snap(cid, z.id, "l")
    base = card(cid)
    x, y, w, hh = rect(base)
    for why, body in [("x·y·w·h 같은 값", dict(x=x, y=y, w=w, h=hh)), ("x만 같은 값", dict(x=x)), ("y만 같은 값", dict(y=y)), ("x·y 같은 값", dict(x=x, y=y)), ("w·h만 같은 값", dict(w=w, h=hh))]:
        s, r = patchc(cid, **body)
        g = card(cid)
        chk(f"맞춘 카드에 {why} = 200 · 맞춤·자리·크기·rev 그대로", s == 200 and snap_of(g) == ("l", 300, 200) and rect(g) == rect(base) and g["rev"] == base["rev"], (s, snap_of(g), rect(g), g["rev"], base["rev"]))
    put(h, 200, 6300, 300, 200)
    s, r = patchc(cid, front=True)
    g = card(cid)
    chk("front만 = 맞춤·자리·크기 그대로 · 맨 앞", s == 200 and snap_of(g) == ("l", 300, 200) and rect(g) == rect(base) and g["z"] > base["z"], (s, snap_of(g), rect(g), g["z"], base["z"]))
    s, r = patchc(cid, x=x, y=y, w=w, h=hh, front=True)
    chk("front + 같은 자리·크기 = 맞춤 그대로", s == 200 and snap_of(card(cid)) == ("l", 300, 200), (s, snap_of(card(cid))))

    # 자리만 다르게(w·h 없음) = 맞추기 전 크기로(시험-S5-2(큰 맞춘 카드를 풀 때 크기)) / w·h를 주면 준 값(안 준 쪽은 지금 값)
    for why, body in [("x만 다름", dict(x=x + 40)), ("y만 다름", dict(y=y + 40)), ("x·y 다름", dict(x=x + 40, y=y + 40)), ("x는 다르고 y는 같은 값", dict(x=x + 40, y=y)),
                      ("front + 새 자리", dict(x=x + 60, front=True)), ("w만 다름", dict(w=w - 40)), ("h만 다름", dict(h=hh - 40)),
                      ("새 자리 + 맞추기 전 크기", dict(x=2500, y=2300, w=300, h=200))]:
        patchc(cid, x=2100, y=2100, w=300, h=200)  # 맞추기 전 크기를 칸 크기와 다르게
        must_snap(cid, z.id, "l")
        before = card(cid)
        s, r = patchc(cid, **body)
        g = card(cid)
        sized = "w" in body or "h" in body
        want = (body.get("x", before["x"]), body.get("y", before["y"]), body.get("w", before["w"]) if sized else 300, body.get("h", before["h"]) if sized else 200)
        chk(f"맞춘 카드에 {why} = 200 · snap null(pre도 없음) · 크기 = {'준 값' if sized else '맞추기 전(300x200)'} · rev + · 응답 = 저장", s == 200 and r["snap"] is None and g["snap"] is None and db_snap(cid) == "||" and rect(g) == want == rect(r) and g["rev"] > before["rev"], (s, snap_of(g), db_snap(cid), rect(g), want))
    patchc(cid, x=2300, y=2200, w=350, h=260)
    must_snap(cid, z.id, "r")
    chk("푼 뒤 다시 맞추면 pre = 그때의 크기(350x260)", snap_of(card(cid)) == ("r", 350, 260), snap_of(card(cid)))
    s, r = patchc(cid, x=100, y=6600)
    g = card(cid)
    chk("맞춘 카드를 주인이 구역 밖으로 = snap null · zoneId null", s == 200 and g["snap"] is None and g["zoneId"] is None, (s, g))
    patchc(cid, x=2100, y=2100, w=300, h=200)

    # 방문자
    must_snap(cid, z.id, "l")
    deny("보기(B)가 맞춘 카드를 옮김", 403, h, lambda: patchc(cid, c=B, x=2200))
    deny("조작(C)이 맞춘 카드를 구역 밖으로", 400, h, lambda: patchc(cid, c=C, x=100, y=100))
    s, r = patchc(cid, c=C, x=2200, y=2200, w=300, h=200)
    g = card(cid)
    chk("조작(C)이 맞춘 카드를 구역 안에서 옮김 = 200 · snap null · zoneId 그대로", s == 200 and g["snap"] is None and g["zoneId"] == z.id and rect(g) == (2200, 2200, 300, 200), (s, g))
    must_snap(cid, z.id, "l")
    s, r = patchc(cid, c=C, x=2300)
    g = card(cid)
    chk("조작(C)이 맞춘 카드에 x만 다르게 = 200 · snap null · 크기 = 맞추기 전(300x200) · zoneId 그대로", s == 200 and g["snap"] is None and g["zoneId"] == z.id and rect(g) == (2300, 2008, 300, 200), (s, r))

    # 맞춘 크기가 종류 최대(4000)를 넘는 카드
    zb = mkzone(h, 20000, 2000, 12000, 6000)
    bc = put(h, 20100, 2100, 480, 420)
    s, r = snapc(bc, zb.id, "full")
    chk("큰 구역의 full: 칸 크기 11984x5984 (종류 최대 4000을 넘을 수 있음)", s == 200 and rect(card(bc)) == (20008, 2008, 11984, 5984), (s, r))
    before = card(bc)
    s, r = patchc(bc, x=20008, y=2008)
    chk("  자리만 같은 값 = 맞춤·크기·rev 그대로(4000으로 안 줄임)", s == 200 and snap_of(card(bc)) == ("full", 480, 420) and rect(card(bc)) == rect(before) and card(bc)["rev"] == before["rev"], (s, card(bc)))
    s, r = patchc(bc, x=20008, y=2008, w=11984, h=5984)
    chk("  x·y·w·h 같은 값 = 맞춤·크기·rev 그대로", s == 200 and snap_of(card(bc)) == ("full", 480, 420) and card(bc)["rev"] == before["rev"], (s, card(bc)))
    s, r = patchc(bc, x=20100)
    g = card(bc)
    chk("  4000보다 큰 맞춘 카드에 x만 다르게 = 200 · 맞춤 풀림(DB pre 없음) · 크기 = 맞추기 전(480x420) · rev +1", s == 200 and r["snap"] is None and g["snap"] is None and db_snap(bc) == "||" and rect(g) == (20100, 2008, 480, 420) == rect(r) and g["zoneId"] == zb.id and g["rev"] == before["rev"] + 1, (s, g, before["rev"]))
    for why, body, want in [("y만 다르게", dict(y=2100), (20008, 2100, 480, 420)),
                            ("새 자리 + w·h = 준 값", dict(x=20100, w=600, h=300), (20100, 2008, 600, 300)),
                            ("w·h를 4000 넘게 = 4000으로 맞춤", dict(w=5000, h=4500), (20008, 2008, 4000, 4000)),
                            ("w·h를 최소보다 작게 = 종류 최소", dict(w=10, h=10), (20008, 2008) + MINSIZE["folder"])]:
        must_snap(bc, zb.id, "full")
        s, r = patchc(bc, **body)
        g = card(bc)
        chk(f"  4000보다 큰 맞춘 카드에 {why} = 200 · 맞춤 풀림 · {want[2]}x{want[3]}", s == 200 and g["snap"] is None and rect(g) == want == rect(r), (s, rect(g), snap_of(g), want))
    must_snap(bc, zb.id, "full")
    s, r = patchc(bc, x=20100, w=11984, h=5984)
    g = card(bc)
    note(f"4000보다 큰 맞춘 카드에 새 x + 지금 칸과 같은 w·h(11984x5984)를 주면 {s}: snap={g['snap']} 크기 {g['w']}x{g['h']} — 맞춤은 풀리는데 종류 최대(4000)로 안 맞춰짐('지금 크기와 다를 때만' 한계 적용)")
    patchc(bc, w=480, h=420)
    snap_inv(h, "풀기")


def split_step(h, zid, label, body, want, c=None, extra=False):
    # 경계선 요청 하나: 200 · 저장 비율 = want · 맞춘 카드 = 식 · 자리가 바뀐 카드만 rev + 1 · 그 밖의 카드 그대로
    before = state(h)
    s, r = zsplit(zid, c=c, **body)
    after = state(h)
    zz = getz(h, zid)
    bad = []
    for i, (rc, zone, sn, rev) in before[0].items():
        wrc = slot_rect(zz, sn[0]) if sn and zone == zid else rc
        wrev = rev + 1 if wrc != rc else rev
        if after[0][i] != (wrc, zone, sn, wrev):
            bad.append((i, "기대", (wrc, zone, sn, wrev), "실제", after[0][i]))
    chk(f"경계선 {label}: 200 · 비율 = {tuple(round(v, 4) for v in want)}(응답 = 저장) · 맞춘 카드 = 식 · 바뀐 카드만 rev +1",
        s == 200 and near(splits(r), want) and near(splits(zz), want) and not bad, (s, r if s != 200 else splits(r), splits(zz), bad[:3]), extra=extra)
    return r


def snap_split():
    A, B, C, D_, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "s5-split")
    z = mkzone(h, 2000, 2000, 1000, 800, [("B", 10), ("C", 20), ("D", 30)])
    z2 = mkzone(h, 4000, 2000, 1000, 800, [("C", 20)])
    fl = put(h, 2100, 2100, 300, 200)
    ti = put(h, 2300, 2100, 200, 150, kind="image")
    bv = put(h, 2300, 2400, 300, 200, kind="video")
    free = put(h, 2400, 2300, 300, 200)
    must_snap(fl, z.id, "l")
    must_snap(ti, z.id, "tr")
    must_snap(bv, z.id, "br")
    snap_inv(h, "경계선 시험 준비")
    free0 = card(free)

    split_step(h, z.id, "x만", {"x": 0.4}, (0.4, 0.5, 0.5))
    split_step(h, z.id, "yr만(오른쪽 열만 바뀜)", {"yr": 0.3}, (0.4, 0.5, 0.3))
    split_step(h, z.id, "yl만(왼쪽 열에 위·아래 칸 카드 없음)", {"yl": 0.7}, (0.4, 0.7, 0.3))
    split_step(h, z.id, "셋 한꺼번에", {"x": 0.6, "yl": 0.4, "yr": 0.6}, (0.6, 0.4, 0.6))
    split_step(h, z.id, "같은 값(변화 없음)", {"x": 0.6, "yl": 0.4, "yr": 0.6}, (0.6, 0.4, 0.6))
    split_step(h, z.id, "빈 본문(변화 없음)", {}, (0.6, 0.4, 0.6), extra=True)
    split_step(h, z.id, "x null = 안 준 것", {"x": None}, (0.6, 0.4, 0.6), extra=True)
    chk("맞추지 않은 카드는 경계선과 상관없이 그대로", (rect(card(free)), card(free)["rev"]) == (rect(free0), free0["rev"]), (card(free), free0))

    # 범위 밖 = 범위 끝. 왼쪽 열 = 폴더(최소 240), 오른쪽 열 = 이미지·영상(최소 폭 중 큰 240), tr 이미지 높이 120, br 영상 높이 160
    split_step(h, z.id, "x 0.01 -> 왼쪽 끝(폴더 240)", {"x": 0.01}, (end_lo(1000, 240), 0.4, 0.6))
    chk("  왼쪽 폴더 폭 = 240", card(fl)["w"] == 240, rect(card(fl)))
    split_step(h, z.id, "x 0.99 -> 오른쪽 끝(영상 240)", {"x": 0.99}, (end_hi(1000, 240), 0.4, 0.6))
    chk("  오른쪽 카드 폭 = 240", card(ti)["w"] == 240 and card(bv)["w"] == 240, (rect(card(ti)), rect(card(bv))))
    x1 = end_hi(1000, 240)
    split_step(h, z.id, "yr 0.01 -> 위 끝(위 칸 = 이미지 120 = 15%)", {"yr": 0.01}, (x1, 0.4, end_lo(800, 120)))
    chk("  위 이미지 높이 = 120", card(ti)["h"] == 120, rect(card(ti)))
    split_step(h, z.id, "yr 0.99 -> 아래 끝(아래 칸 = 영상 160)", {"yr": 0.99}, (x1, 0.4, end_hi(800, 160)))
    chk("  아래 영상 높이 = 160", card(bv)["h"] == 160, rect(card(bv)))
    y1 = end_hi(800, 160)
    split_step(h, z.id, "yl 0.01 -> 카드 없는 열은 15%", {"yl": 0.01}, (x1, end_lo(800, 0), y1))
    split_step(h, z.id, "yl 0.99 -> 15%", {"yl": 0.99}, (x1, end_hi(800, 0), y1))
    snap_inv(h, "경계선 범위 끝")

    for why, body in [("x 0", {"x": 0}), ("x 1", {"x": 1}), ("x 음수", {"x": -0.2}), ("x 1.5", {"x": 1.5}), ("yl 0", {"yl": 0}), ("yr 1", {"yr": 1}),
                      ("글자 \"0.4\"", {"x": "0.4"}), ("글자 abc", {"yl": "abc"}), ("참·거짓", {"yr": True}), ("하나는 맞고 하나는 틀림", {"x": 0.4, "yr": 2})]:
        deny(f"경계선 잘못된 값: {why}", 400, h, lambda body=body: zsplit(z.id, **body))

    # 권한
    s, r = zsplit(z.id, c=C, x=0.5)
    chk("경계선 권한: 조작(C) = 200 · level 20 · members 없음 · 저장됨", s == 200 and r["level"] == 20 and "members" not in r and getz(h, z.id)["splitX"] == 0.5 and rect(card(fl)) == slot_rect(getz(h, z.id), "l"), (s, r))
    s, r = zsplit(z.id, c=D_, x=0.45)
    chk("경계선 권한: 편집(D) = 200 · level 30 · members 없음 · 저장됨", s == 200 and r["level"] == 30 and "members" not in r and getz(h, z.id)["splitX"] == 0.45 and rect(card(fl)) == slot_rect(getz(h, z.id), "l"), (s, r))
    s, r = zsplit(z.id, x=0.5)
    chk("경계선 권한: 주인 = 200 · level 40", s == 200 and r["level"] == 40 and getz(h, z.id)["splitX"] == 0.5, (s, r))
    deny("경계선 권한: 보기(B)", 403, h, lambda: zsplit(z.id, c=B, x=0.4))
    deny("경계선 권한: X", 404, h, lambda: zsplit(z.id, c=X, x=0.4))
    deny("경계선 권한: 같은 탁자의 다른 구역에만 든 사람(D -> 구역 2)", 404, h, lambda: zsplit(z2.id, c=D_, x=0.4))
    deny("경계선: 없는 구역", 404, h, lambda: zsplit(99999999, x=0.4))

    # 맞춘 카드가 없는 구역: 15% 규칙만
    z4 = mkzone(h, 8000, 2000, 1000, 800)
    loose = put(h, 8100, 2100, 480, 420)
    split_step(h, z4.id, "(맞춘 카드 없음) 범위 안 0.3 저장", {"x": 0.3}, (0.3, 0.5, 0.5))
    split_step(h, z4.id, "(맞춘 카드 없음) 0.01 -> 15%", {"x": 0.01, "yl": 0.01, "yr": 0.01}, (end_lo(1000, 0), end_lo(800, 0), end_lo(800, 0)))
    split_step(h, z4.id, "(맞춘 카드 없음) 0.99 -> 15%", {"x": 0.99, "yl": 0.99, "yr": 0.99}, (end_hi(1000, 0), end_hi(800, 0), end_hi(800, 0)))
    chk("  그 구역의 안 맞춘 카드는 그대로", rect(card(loose)) == (8100, 2100, 480, 420), rect(card(loose)))

    snap_inv(h, "경계선")


def snap_move():
    A = E.A
    h = new_board(A, "s5-move")
    z = mkzone(h, 2000, 2000, 1500, 1200, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 6000, 2000, 800, 800, [("D", 20)])
    root = root_of(h)["id"]
    patchc(root, x=2050, y=2050)
    sn = put(h, 2600, 2100, 300, 200)
    must_snap(sn, z.id, "r")
    free = put(h, 2100, 2700, 300, 200)
    part = put(h, 1900, 2500, 300, 200)  # 66%가 구역 위
    barely = put(h, 1840, 2900, 300, 200)  # 46% -> 밖
    far = put(h, 100, 6000, 300, 200)
    other = put(h, 6100, 2100, 300, 200)
    dest = put(h, 3520, 2300, 240, 160)  # 지금은 밖, 옮긴 자리 안
    zsplit(z.id, x=0.55, yl=0.4, yr=0.6)
    inside = [root, sn, free, part]
    st = state(h)
    chk("전제: 모아 보기·맞춘·안 맞춘·걸친 카드는 구역 위, 나머지 넷은 아님", all(st[0][i][1] == z.id for i in inside) and all(st[0][i][1] != z.id for i in (barely, far, other, dest)), {i: st[0][i][1] for i in inside + [barely, far, other, dest]})

    def moved(label, body, delta, ids, joined=()):
        before = state(h)
        s, r = zpatch(z.id, **body)
        after = state(h)
        dx, dy = delta
        bad = []
        for i, (rc, zone, snp, rev) in before[0].items():
            if i in ids:
                want = ((rc[0] + dx, rc[1] + dy, rc[2], rc[3]), z.id, snp, rev + 1)
            elif i in joined:
                want = (rc, z.id, None, rev + 1)
            else:
                want = (rc, zone, snp, rev)
            if after[0][i] != want:
                bad.append((i, "기대", want, "실제", after[0][i]))
        chk(f"{label}: 200 · 그 구역 카드 {len(ids)}장이 ({dx:+},{dy:+}) 같이 · zoneId·snap·크기 그대로 · rev +1 · 그 밖은 그대로" + (f" · 덮인 바깥 카드 {len(joined)}장이 구역에 듦" if joined else ""), s == 200 and not bad, (s, bad[:3]))
        chk(f"  {label}: 구역 비율 그대로", splits(getz(h, z.id)) == (0.55, 0.4, 0.6), splits(getz(h, z.id)))
        snap_inv(h, label)

    moved("구역 옮기기", dict(x=2300, y=2150), (300, 150), inside, joined=[dest])
    inside.append(dest)
    moved("x만(왼쪽으로, 음수 이동)", dict(x=2000), (-300, 0), inside)
    moved("x·y + 같은 w·h = 옮기기", dict(x=2000, y=2000, w=1500, h=1200), (0, -150), inside)
    moved("이름 + 자리 = 옮기기", dict(name="옮김", x=2100, y=2100), (100, 100), inside)
    deny("다른 구역과 겹치게 옮기기(카드도 안 움직임)", 400, h, lambda: zpatch(z.id, x=5000))
    leak_check(h, "구역을 옮긴 뒤")
    # 약속 표에 없는 것: 같이 옮기면 카드가 자리 범위를 넘는 경우
    zf = mkzone(h, MAXCOORD - 600, 9000, 400, 400)
    put(h, MAXCOORD - 500, 9100, 240, 160)
    deny("옮기면 위 카드가 자리 범위(±1,000,000)를 넘음(구역·카드 안 바뀜)", 400, h, lambda: zpatch(zf.id, x=MAXCOORD), extra=True)


def snap_resize():
    A = E.A
    h = new_board(A, "s5-size")
    # 키우기
    z = mkzone(h, 2000, 2000, 1000, 800)
    fl = put(h, 2100, 2100, 300, 200)
    ti = put(h, 2300, 2100, 200, 150, kind="image")
    bv = put(h, 2300, 2400, 300, 200, kind="video")
    must_snap(fl, z.id, "l")
    must_snap(ti, z.id, "tr")
    must_snap(bv, z.id, "br")
    zsplit(z.id, x=0.4, yr=0.3)
    free = put(h, 2400, 2300, 300, 200)
    edge = put(h, 2002, 2500, 240, 160)
    out = put(h, 3300, 2100, 300, 200)
    far = put(h, 100, 6000, 300, 200)
    before = state(h)
    chk("전제: out은 구역 밖", before[0][out][1] is None, before[0][out])
    s, r = zpatch(z.id, w=1600, h=1200)
    after = state(h)
    zz = getz(h, z.id)
    chk("키우기 = 200 · 비율 그대로", s == 200 and splits(zz) == (0.4, 0.5, 0.3), (s, r, splits(zz)))
    chk("  맞춘 카드 셋 = 새 크기 + 비율의 칸 · snap 그대로 · rev +1", all(after[0][i] == (slot_rect(zz, before[0][i][2][0]), z.id, before[0][i][2], before[0][i][3] + 1) for i in (fl, ti, bv)), [(after[0][i], slot_rect(zz, before[0][i][2][0])) for i in (fl, ti, bv)])
    chk("  벽에서 8 이상 안쪽인 안 맞춘 카드는 그대로(rev도) · 구역 밖 먼 카드도", after[0][free] == before[0][free] and after[0][far] == before[0][far], (before[0][free], after[0][free], after[0][far]))
    chk("  벽에서 8보다 가까운 안 맞춘 카드는 벽에서 8로(크기 그대로)", after[0][edge][0] == (2008, 2500, 240, 160), after[0][edge])
    chk("  키워서 덮인 바깥 카드는 밀지 않고 구역에 듦", after[0][out][:3] == ((3300, 2100, 300, 200), z.id, None), after[0][out])
    snap_inv(h, "키우기")

    # 줄이기: 맞춘 카드가 종류 최소보다 작아짐
    z2 = mkzone(h, 5000, 2000, 600, 600)
    f2 = put(h, 5050, 2050, 300, 200)
    i2 = put(h, 5300, 2050, 200, 150, kind="image")
    must_snap(f2, z2.id, "l")
    must_snap(i2, z2.id, "r")
    # 한계 = 경계선을 옮겨도 폴더 240 + 이미지 160 + 벽·경계선 간격 24가 안 들어가는 폭(424 미만)
    deny("폭 423으로 줄이기(경계선을 옮겨도 폴더 240 + 이미지 160이 안 들어감)", 400, h, lambda: zpatch(z2.id, w=423))
    deny("  이름·자리와 같이 줘도(전부 안 바뀜)", 400, h, lambda: zpatch(z2.id, name="x", x=5010, w=423))
    s, r = zpatch(z2.id, w=502)
    zz = getz(h, z2.id)
    chk("폭 502 = 200 · 세로 경계선이 252/502로(응답 = 저장) · 폴더 l 폭 240 · 이웃도 식대로", s == 200 and near(splits(r), (252 / 502, 0.5, 0.5)) and near(splits(zz), (252 / 502, 0.5, 0.5)) and card(f2)["w"] == 240 and rect(card(f2)) == slot_rect(zz, "l") and rect(card(i2)) == slot_rect(zz, "r"), (s, splits(r), splits(zz), rect(card(f2)), rect(card(i2))))
    s, r = zpatch(z2.id, w=424)
    zz = getz(h, z2.id)
    chk("폭 424 = 200 · 경계선 252/424 · 폴더 240 · 이미지 160", s == 200 and near(splits(zz), (252 / 424, 0.5, 0.5)) and rect(card(f2))[2] == 240 and rect(card(i2))[2] == 160 and rect(card(i2)) == slot_rect(zz, "r"), (s, splits(zz), rect(card(f2)), rect(card(i2))))
    z3 = mkzone(h, 7000, 2000, 600, 600)
    f3 = put(h, 7050, 2050, 300, 200)
    i3 = put(h, 7300, 2300, 200, 150, kind="image")
    must_snap(f3, z3.id, "tr")
    must_snap(i3, z3.id, "br")
    deny("높이 303으로 줄이기(경계선을 옮겨도 폴더 160 + 이미지 120이 안 들어감)", 400, h, lambda: zpatch(z3.id, h=303))
    s, r = zpatch(z3.id, h=342)
    zz = getz(h, z3.id)
    chk("높이 342 = 200 · 오른쪽 가로 경계선만 172/342(응답 = 저장) · 폴더 높이 160 · 아래 이미지도 식대로", s == 200 and near(splits(r), (0.5, 0.5, 172 / 342)) and near(splits(zz), (0.5, 0.5, 172 / 342)) and card(f3)["h"] == 160 and rect(card(i3)) == slot_rect(zz, "br"), (s, splits(r), splits(zz), rect(card(f3)), rect(card(i3))))
    s, r = zpatch(z3.id, h=304)
    chk("높이 304 = 200 · 폴더 160 · 이미지 120", s == 200 and card(f3)["h"] == 160 and card(i3)["h"] == 120 and rect(card(i3)) == slot_rect(getz(h, z3.id), "br"), (s, rect(card(f3)), rect(card(i3))))
    z4 = mkzone(h, 9000, 2000, 600, 600)
    f4 = put(h, 9050, 2050, 300, 200)
    must_snap(f4, z4.id, "full")
    deny("꽉 칸: 폭 255로 줄이기", 400, h, lambda: zpatch(z4.id, w=255))
    s, r = zpatch(z4.id, w=256)
    chk("꽉 칸: 폭 256 = 200 · 폭 240", s == 200 and rect(card(f4)) == (9008, 2008, 240, 584), (s, rect(card(f4))))
    snap_inv(h, "맞춘 카드 줄이기")

    # 안 맞춘 카드 밀어 넣기
    z5 = mkzone(h, 12000, 2000, 1200, 1000)
    rb = put(h, 12900, 2800, 240, 160)
    mid = put(h, 12100, 2100, 300, 200)
    lp = put(h, 11900, 2300, 300, 200)
    before = state(h)
    chk("전제: 셋 다 구역 위(lp는 왼쪽 벽 밖으로 1/3 걸침)", all(before[0][i][1] == z5.id for i in (rb, mid, lp)), [before[0][i] for i in (rb, mid, lp)])
    s, r = zpatch(z5.id, w=800, h=700)
    after = state(h)
    chk("줄이기 = 200 · 오른쪽 아래 카드는 크기 그대로 안으로(벽에서 8) · rev +1", s == 200 and after[0][rb] == ((12552, 2532, 240, 160), z5.id, None, before[0][rb][3] + 1), (s, r, after[0][rb]))
    chk("  이미 안에 있는 카드는 그대로(rev도)", after[0][mid] == before[0][mid], (before[0][mid], after[0][mid]))
    chk("  왼쪽에 걸친 카드는 벽에서 8로", after[0][lp][:2] == ((12008, 2300, 300, 200), z5.id), after[0][lp])
    snap_inv(h, "밀어 넣기")

    # 줄인 축에서 안 들어감
    z6 = mkzone(h, 15000, 2000, 1200, 1000)
    s6 = put(h, 15050, 2050, 300, 200)  # 먼저 만든 맞춘 카드: 뒤 카드에서 거절돼도 되돌려져야 함
    must_snap(s6, z6.id, "tl")
    big = put(h, 15100, 2300, 800, 500)
    deny("폭 815(800짜리 카드가 안 들어감): 먼저 계산된 맞춘 카드까지 그대로", 400, h, lambda: zpatch(z6.id, w=815))
    deny("높이 515(500짜리 카드가 안 들어감)", 400, h, lambda: zpatch(z6.id, h=515))
    s, r = zpatch(z6.id, w=816)
    chk("폭 816 = 200 · 카드 x = 벽에서 8 · 크기 그대로", s == 200 and rect(card(big)) == (15008, 2300, 800, 500), (s, r, rect(card(big))))
    s, r = zpatch(z6.id, h=516)
    chk("높이 516 = 200 · 카드 y = 벽에서 8 · 크기 그대로", s == 200 and rect(card(big)) == (15008, 2008, 800, 500), (s, r, rect(card(big))))
    snap_inv(h, "줄인 축")

    # 안 줄인 축이 원래 구역보다 큰 카드
    z7 = mkzone(h, 18000, 2000, 600, 600)
    wide = put(h, 17850, 2100, 900, 200)
    chk("전제: 구역보다 넓은 카드(66%가 위)", card(wide)["zoneId"] == z7.id, card(wide))
    for label, body in [("높이만 키우기", {"h": 800}), ("폭 키우기(그래도 안 들어감)", {"w": 700}), ("폭은 두고 높이만 줄이기", {"h": 500})]:
        s, r = zpatch(z7.id, **body)
        chk(f"넓은 카드: {label} = 200 · 카드의 그 축(x·w)·자리 그대로 · 구역 위", s == 200 and rect(card(wide)) == (17850, 2100, 900, 200) and card(wide)["zoneId"] == z7.id, (s, r, card(wide)))
    deny("넓은 카드: 그 축(폭)을 줄이기", 400, h, lambda: zpatch(z7.id, w=650))

    # 왼쪽·위 변을 움직이는 크기 변경
    z8 = mkzone(h, 21000, 2000, 1200, 1000)
    s8 = put(h, 21100, 2100, 300, 200)
    must_snap(s8, z8.id, "l")
    mid8 = put(h, 21700, 2500, 300, 200)
    near8 = put(h, 21020, 2020, 300, 200)
    before = state(h)
    s, r = zpatch(z8.id, x=21200, y=2100, w=1000, h=900)
    after = state(h)
    chk("왼쪽·위 변 줄이기(x·y·w·h) = 200 · 맞춘 카드 = 새 구역의 칸", s == 200 and after[0][s8][0] == slot_rect(getz(h, z8.id), "l") == (21208, 2108, 488, 884), (s, r, after[0][s8]))
    chk("  안에 있는 안 맞춘 카드는 구역을 따라 움직이지 않음", after[0][mid8] == before[0][mid8], (before[0][mid8], after[0][mid8]))
    chk("  새 벽 밖이 된 카드는 안으로 밀림(40%만 걸쳐도 그 구역 카드였으므로)", after[0][near8][:2] == ((21208, 2108, 300, 200), z8.id), after[0][near8])
    before = state(h)
    s, r = zpatch(z8.id, x=21000, w=1200)
    after = state(h)
    chk("왼쪽 변 키우기(x·w) = 200 · 안 맞춘 카드 그대로 · 맞춘 카드 = 칸", s == 200 and after[0][mid8] == before[0][mid8] and after[0][near8] == before[0][near8] and after[0][s8][0] == slot_rect(getz(h, z8.id), "l"), (s, diff(before, after)))
    snap_inv(h, "왼쪽·위 변")


def snap_resplit():
    # 시험-S5-3(줄인 구역의 경계선이 막힘): 크기를 바꾸면 경계선 비율을 새 크기에 맞춰(Clamp) 다시 저장
    A = E.A
    h = new_board(A, "s5-resplit")
    z = mkzone(h, 2000, 2000, 1000, 800)
    nf = put(h, 2100, 2100, 300, 200)
    must_snap(nf, z.id, "l")
    zsplit(z.id, x=0.99)
    chk("전제: 왼쪽에만 맞춘 폴더 · 경계선 = 오른쪽 끝 838/1000", near(splits(getz(h, z.id)), (838 / 1000, 0.5, 0.5)), splits(getz(h, z.id)))
    deny("그 구역을 폭 302로 줄이기(왼쪽 240 + 빈 오른쪽 15%가 같이 안 들어감)", 400, h, lambda: zpatch(z.id, w=302))
    deny("  폭 310(1 모자람)", 400, h, lambda: zpatch(z.id, w=310))
    s, r = zpatch(z.id, w=311)
    zz = getz(h, z.id)
    chk("  폭 311 = 200 · 경계선 252/311(응답 = 저장) · 폴더 240", s == 200 and near(splits(r), (252 / 311, 0.5, 0.5)) and near(splits(zz), (252 / 311, 0.5, 0.5)) and rect(card(nf)) == (2008, 2008, 240, 784) == slot_rect(zz, "l"), (s, r, splits(zz), rect(card(nf))))
    s, r = zsplit(z.id, yl=0.4)
    chk("  줄인 뒤 경계선 변경 = 200(안 막힘)", s == 200 and near(splits(getz(h, z.id)), (252 / 311, 0.4, 0.5)), (s, r))
    rv = card(nf)["rev"]
    s, r = snapc(nf, z.id, "l")
    chk("  줄인 뒤 같은 칸 다시 맞춤 = 200 · rev 그대로", s == 200 and card(nf)["rev"] == rv, (s, r))
    s, r = snapc(nf, z.id, "tl")
    chk("  줄인 뒤 다른 칸(tl)으로 맞춤 = 200 · 식", s == 200 and rect(card(nf)) == slot_rect(getz(h, z.id), "tl"), (s, r))

    # 맞춘 카드가 없는 구역: 15% 규칙만으로 새 크기에 맞춤(두 축 한꺼번에)
    z2 = mkzone(h, 5000, 2000, 1000, 800)
    zsplit(z2.id, x=0.99, yl=0.01, yr=0.99)
    s, r = zpatch(z2.id, w=500, h=400)
    want = (413 / 500, 72 / 400, 328 / 400)
    chk("맞춘 카드 없는 구역도 줄이면 비율 셋을 새 크기의 15% 끝으로(응답 = 저장)", s == 200 and near(splits(r), want) and near(splits(getz(h, z2.id)), want), (s, splits(r), splits(getz(h, z2.id)), want))
    s, r = zpatch(z2.id, w=1000, h=800)
    chk("  다시 키워도(범위 안) 비율 그대로", s == 200 and near(splits(getz(h, z2.id)), want), (s, splits(getz(h, z2.id))))
    zsplit(z2.id, x=0.5, yl=0.5, yr=0.5)
    zsplit(z2.id, x=0.99, yr=0.99)
    s, r = zpatch(z2.id, h=400)
    chk("  높이만 줄이면 가로 경계선만 다시(세로 경계선 838/1000 그대로)", s == 200 and near(splits(getz(h, z2.id)), (838 / 1000, 0.5, 328 / 400)), (s, splits(getz(h, z2.id))))
    s, r = zpatch(z2.id, x=5100, w=500)
    chk("  자리와 크기를 같이 바꿔도 새 크기로 맞춤", s == 200 and near(splits(getz(h, z2.id)), (413 / 500, 0.5, 328 / 400)), (s, splits(getz(h, z2.id))))

    # 자리만 옮길 때(크기 같음)는 비율을 안 건드림 — API로 못 만드는 범위 밖 값을 DB에 직접 넣어 확인
    psql(f"UPDATE zones SET split_x = 0.99, split_yl = 0.01, split_yr = 0.97 WHERE id = {z2.id}")
    cur = getz(h, z2.id)
    for why, body in [("자리만", dict(x=cur["x"] + 100, y=cur["y"] + 100)), ("자리 + 같은 w·h", dict(x=cur["x"], w=cur["w"], h=cur["h"])), ("이름만", dict(name="이름"))]:
        s, r = zpatch(z2.id, **body)
        chk(f"  {why} 바꾸면 비율 그대로(범위 밖 값도)", s == 200 and near(splits(getz(h, z2.id)), (0.99, 0.01, 0.97)), (s, splits(getz(h, z2.id))))

    # 거절되면 비율도 그대로: 맞춘 카드의 경계선은 들어가는데 안 맞춘 카드가 안 들어감
    z3 = mkzone(h, 8000, 2000, 1000, 800)
    sn = put(h, 8100, 2050, 300, 200)
    big = put(h, 8100, 2200, 700, 300)
    must_snap(sn, z3.id, "l")
    zsplit(z3.id, x=0.99)
    deny("경계선을 다시 맞춘 뒤 큰 카드에서 거절(폭 600) = 비율까지 되돌림", 400, h, lambda: zpatch(z3.id, w=600))
    s, r = zpatch(z3.id, w=716)
    chk("  폭 716 = 200 · 경계선 = 새 크기의 오른쪽 끝(596/716)", s == 200 and near(splits(getz(h, z3.id)), (596 / 716, 0.5, 0.5)) and rect(card(big))[2:] == (700, 300), (s, splits(getz(h, z3.id)), rect(card(big))))
    snap_inv(h, "크기를 바꾼 구역의 경계선")
    A.call("DELETE", f"/boards/{h}")  # 탁자 50개 한도: 이 묶음이 만든 탁자는 지움


class BoardHold:
    # psql 세션 하나가 탁자 행을 잠근 채 sql을 실행하고 기다린다 -> 요청이 lockBoard에서 멈춘 사이 자격이 바뀐 상황을 정확히 만든다
    def __init__(self, h, sql):
        self.p = subprocess.Popen(["docker", "exec", "-i", "postgres15", "psql", "-U", "irony", "-d", DB, "-v", "ON_ERROR_STOP=1", "-qAt"], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        self.p.stdin.write(f"SET application_name = 'zchk_hold';\nBEGIN;\nSELECT id FROM boards WHERE hash = '{h}' FOR UPDATE;\n{sql};\nSELECT 'held';\n")
        self.p.stdin.flush()
        if not wait_until(lambda: psql(f"SELECT count(*) FROM pg_stat_activity WHERE datname = '{DB}' AND application_name = 'zchk_hold' AND state = 'idle in transaction' AND query LIKE '%held%'") != "0", 10):
            self.close()
            raise RuntimeError("잠금 세션이 준비 안 됨")

    def close(self, commit=False):
        if self.p.poll() is None:
            try:
                self.p.communicate("COMMIT;\n" if commit else "ROLLBACK;\n", timeout=10)
            except subprocess.TimeoutExpired:
                self.p.kill()
                self.p.wait()


def held(h, sql, act):
    # (요청이 잠금에서 기다렸는지, act 결과): 잠금 -> 요청 시작 -> 기다리는 것 확인 -> sql 커밋
    hold, out = BoardHold(h, sql), []
    th = threading.Thread(target=lambda: out.append(act()))
    try:
        th.start()
        waited = bool(wait_until(lambda: psql(f"SELECT count(*) FROM pg_stat_activity WHERE datname = '{DB}' AND wait_event_type = 'Lock'") != "0", 5))
        hold.close(commit=True)
    finally:
        hold.close()
        th.join(40)
    return waited, (out[0] if out else (0, "응답 없음"))


def snap_recheck():
    # 시험-S5-4(맞춤·이동의 잠금 전 자격): 잠금 전에는 자격이 있었고 잠그는 사이 빠지거나 낮아지면 거절. 터미널 닫기·다시 보기는 worker가 필요해 여기 없음
    A, C = E.A, U("C")
    h = new_board(A, "s5-recheck")
    z = mkzone(h, 2000, 2000, 1500, 1000, [("C", 20)])
    top = snap_node()
    sub = mk_node(A, "FOLDER", uniq("recheck-sub"), parent=top)
    cid = put(h, 2100, 2100, 300, 200)
    other = put(h, 2600, 2100, 300, 200)
    who = f"zone_id = {z.id} AND user_id = {uid_of('C')}"
    acts = [("카드 자리", lambda: patchc(cid, c=C, x=2200)),
            ("맞춤", lambda: snapc(cid, z.id, "r", c=C)),
            ("카드 안 이동", lambda: goc(cid, c=C, nodeId=sub)),
            ("닫기", lambda: closec(other, c=C)),
            ("경계선", lambda: zsplit(z.id, c=C, x=0.4))]
    for why, sql, want in [("구역에서 빠짐", f"DELETE FROM zone_members WHERE {who}", 404), ("보기로 낮아짐", f"UPDATE zone_members SET level = 10 WHERE {who}", 403)]:
        for name, act in acts:
            zput(z.id, [("C", 20)])
            before = state(h)
            waited, (s, b) = held(h, sql, act)
            after = state(h)
            tag = "[새는 곳] " if ok(s) else ""
            chk(f"{tag}잠금을 기다리는 사이 {why} -> {name} = {want} · 저장된 카드·구역 그대로", waited and s == want and after == before, ("기다림", waited, s, b, diff(before, after)))
    # 대조: 같은 방법으로 기다리게만 하고 자격을 안 바꾸면 전부 성공(거절의 원인이 시험 방법이 아님)
    zput(z.id, [("C", 20)])
    for name, act in acts:
        waited, (s, b) = held(h, "SELECT 1", act)
        chk(f"대조: 잠금을 기다렸지만 자격 그대로 -> {name} = 200", waited and s == 200, ("기다림", waited, s, b))
    snap_inv(h, "잠금 뒤 자격")
    A.call("DELETE", f"/boards/{h}")


def snap_overlap():
    A = E.A

    def place(x, y):
        h = new_board(A, "s5-ov")
        mkzone(h, 3000, 3000, 400, 400)
        s, _ = zpost(h, x, y, 400, 400)
        n = len(board_of(A, h)["zones"])
        A.call("DELETE", f"/boards/{h}")
        return s, n

    for why, (x, y), want in [("바로 아래(위 변이 닿음)", (3000, 3400), 400), ("39px 아래", (3000, 3439), 400), ("40px 아래", (3000, 3440), 201),
                              ("바로 위(닿음)", (3000, 2600), 400), ("39px 위", (3000, 2561), 400), ("40px 위", (3000, 2560), 201),
                              ("오른쪽에 붙임", (3400, 3000), 201), ("왼쪽에 붙임", (2600, 3000), 201), ("오른쪽에 붙이고 20 위로", (3400, 2980), 201), ("오른쪽에 붙이고 20 아래로", (3400, 3020), 201),
                              ("꼭지점만 닿음(오른쪽 아래)", (3400, 3400), 201), ("아래 20px · 가로 100px만 걸침", (3300, 3420), 400), ("위 20px · 가로 1px 걸침", (3399, 2580), 400)]:
        s, n = place(x, y)
        chk(f"구역 겹침(라벨 띠 {LABEL_H}): {why} = {want}", s == want and n == (2 if want == 201 else 1), (s, n))

    h = new_board(A, "s5-ov-patch")
    a = mkzone(h, 3000, 3000, 400, 400)
    b = mkzone(h, 3000, 3600, 400, 400)
    inner = put(h, 3050, 3650, 300, 200)
    deny("PATCH로 위 구역에 39px까지 올리기(띠가 덮음, 위 카드도 그대로)", 400, h, lambda: zpatch(b.id, y=3439))
    s, r = zpatch(b.id, y=3440)
    chk("PATCH로 40px까지 올리기 = 200 · 위 카드도 같이", s == 200 and rect(card(inner)) == (3050, 3490, 300, 200), (s, r, rect(card(inner))))
    zpatch(b.id, y=3600)
    deny("PATCH로 위 구역 높이를 키워 아래 구역 띠를 덮기(561)", 400, h, lambda: zpatch(a.id, h=561))
    s, r = zpatch(a.id, h=560)
    chk("높이 560(띠 바로 위) = 200", s == 200 and getz(h, a.id)["h"] == 560, (s, r))
    zpatch(a.id, h=400)
    deny("PATCH로 위 구역을 내려 아래 구역 띠를 덮기(y 3161)", 400, h, lambda: zpatch(a.id, y=3161))
    s, r = zpatch(a.id, y=3160)
    chk("y 3160 = 200", s == 200 and getz(h, a.id)["y"] == 3160, (s, r))
    snap_inv(h, "구역 겹침")


def snap_delete():
    A = E.A
    h = new_board(A, "s5-del")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a1 = put(h, 2100, 2100, 300, 200)
    a2 = put(h, 2150, 2400, 300, 200)
    free = put(h, 2600, 2300, 300, 200)
    far = put(h, 100, 6000, 300, 200)
    must_snap(a1, z.id, "l")
    must_snap(a2, z.id, "br")
    before = state(h)
    s, _ = zdel(z.id)
    after = state(h)
    chk("구역 지우기 = 200", s == 200, s)
    for nm, i in (("l", a1), ("br", a2)):
        chk(f"  맞춘 카드({nm}): snap null · zoneId null · 자리·크기 그대로 · rev +1 · DB pre 없음", after[0][i] == (before[0][i][0], None, None, before[0][i][3] + 1) and db_snap(i) == "||", (before[0][i], after[0][i], db_snap(i)))
    chk("  안 맞춘 위 카드: zoneId null · rev +1 / 밖의 카드는 그대로", after[0][free] == (before[0][free][0], None, None, before[0][free][3] + 1) and after[0][far] == before[0][far], (after[0][free], after[0][far]))
    snap_inv(h, "구역 지우기")
    h2 = new_board(A, "s5-del-board")
    z2 = mkzone(h2, 2000, 2000, 1200, 900)
    b1 = put(h2, 2100, 2100, 300, 200)
    must_snap(b1, z2.id, "l")
    s, r = A.call("DELETE", f"/boards/{h2}")
    chk("맞춘 카드가 있는 탁자 지우기 = 200 · 카드·구역 행이 사라짐", s == 200 and psql(f"SELECT count(*) FROM cards WHERE id = {b1}") == "0" and psql(f"SELECT count(*) FROM zones WHERE id = {z2.id}") == "0", (s, r), extra=True)


def sig_check(label, act, tab, h, cards="", zones="", ids=None, extra=False):
    # act 뒤 CARDS:CHANGE는 cards에 든 계정만, ZONES:CHANGE는 zones에 든 계정만 한 번씩 — 반환 (act 결과, 받은 프레임)
    time.sleep(0.5)
    marks = {k: t.mark() for k, t in tab.items()}
    res = act()
    wait_until(lambda: all(sigs(tab[k], marks[k], "CARDS:CHANGE", h) for k in cards) and all(sigs(tab[k], marks[k], "ZONES:CHANGE", h) for k in zones), 3)
    time.sleep(0.5)
    got = {}
    for typ, want in (("CARDS:CHANGE", cards), ("ZONES:CHANGE", zones)):
        got[typ] = {k: sigs(t, marks[k], typ, h) for k, t in tab.items()}
        miss = [k for k in want if len(got[typ][k]) != 1]
        if ids and typ == "CARDS:CHANGE":
            miss += [f"{k}:ids" for k in want if not set(ids) <= ids_of(got[typ][k])]
        stray = [k for k in tab if k not in want and got[typ][k]]
        tag = "[새는 곳] " if set(stray) & set("BCDX") else ""
        chk(f"{tag}신호 {label}: {typ} = {'·'.join(want) + ' 한 번씩' if want else '아무도 안 받음'}", not miss and not stray, {k: len(v) for k, v in got[typ].items()}, extra=extra)
    return res, got


def snap_signal():
    A, C = E.A, U("C")
    h = new_board(A, "s5-sig")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5000, 2000, 800, 800, [("D", 20)])
    z3 = mkzone(h, 8000, 2000, 500, 600, [("B", 10), ("C", 20)])
    c1 = put(h, 2100, 2100, 300, 200)
    c2 = put(h, 5100, 2100, 300, 200)
    img = put(h, 8100, 2100, 200, 150, kind="image")
    fld = put(h, 8150, 2300, 300, 200)
    must_snap(img, z3.id, "r")
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    mine = {k: f"s5tab-{k}" for k in "ABC"}  # 요청에 붙이는 탭 id

    sig_check("주인의 맞춤(경계선 안 옮김)", lambda: snapc(c1, z1.id, "l", tab=mine["A"]), tab, h, cards="ABC", ids=[c1])
    sig_check("방문자 C의 맞춤", lambda: snapc(c1, z1.id, "r", c=C, tab=mine["C"]), tab, h, cards="ABC", ids=[c1])
    sig_check("구역 2에 맞춤(구역 1 사람은 못 받음)", lambda: snapc(c2, z2.id, "l"), tab, h, cards="AD", ids=[c2])
    sig_check("같은 칸 다시", lambda: snapc(c1, z1.id, "r"), tab, h, extra=True)
    _, got = sig_check("주인의 경계선", lambda: zsplit(z1.id, tab=mine["A"], x=0.4), tab, h, zones="ABC")
    chk("  경계선 ZONES:CHANGE의 by = 요청한 탭", all(f.get("by") == mine["A"] for f in got["ZONES:CHANGE"]["A"]), got["ZONES:CHANGE"]["A"], extra=True)
    sig_check("방문자 C의 경계선", lambda: zsplit(z1.id, c=C, tab=mine["C"], x=0.5), tab, h, zones="ABC")
    sig_check("경계선 같은 값", lambda: zsplit(z1.id, x=0.5), tab, h, extra=True)
    sig_check("거절된 경계선(400)·맞춤(403)", lambda: (zsplit(z1.id, x=2), snapc(c1, z1.id, "l", c=U("B"))), tab, h)
    sig_check("구역 1 옮기기(카드는 ZONES:CHANGE로 — CARDS:CHANGE 따로 없음)", lambda: zpatch(z1.id, x=1990, y=2010), tab, h, zones="ABC")
    chk("  옮긴 뒤 방문자 B가 다시 읽으면 새 자리", D(getc(c1, U("B"))[1]).get("x") == card(c1)["x"] and rect(card(c1)) == slot_rect(getz(h, z1.id), "r"), getc(c1, U("B")))
    sig_check("구역 1 크기(맞춘 카드가 다시 놓임)", lambda: zpatch(z1.id, w=1300), tab, h, zones="ABC")
    sig_check("구역 2 옮기기(다른 구역 방문자는 못 받음)", lambda: zpatch(z2.id, x=5010), tab, h, zones="AD")
    sig_check("거절된 구역 옮기기(겹침)", lambda: zpatch(z2.id, x=2000), tab, h)

    # 맞춤이 경계선을 옮김
    res, got = sig_check("맞춤이 경계선을 옮김(주인, 탭 id 붙임)", lambda: snapc(fld, z3.id, "l", tab=mine["A"]), tab, h, cards="ABC", zones="ABC", ids=[fld])
    chk("  전제: 경계선이 옮겨짐", res[0] == 200 and near((getz(h, z3.id)["splitX"],), (252 / 500,)), (res[0], getz(h, z3.id)))
    frames = [f for k in "ABC" for f in got["ZONES:CHANGE"][k]]
    chk("  이때 ZONES:CHANGE에는 by가 없음(맞춘 탭도 다시 읽게)", bool(frames) and all(not f.get("by") for f in frames), frames)
    patchc(fld, x=8100, y=2300, w=300, h=200)
    zsplit(z3.id, x=0.5)
    res, got = sig_check("맞춤이 경계선을 옮김(방문자 C)", lambda: snapc(fld, z3.id, "l", c=C, tab=mine["C"]), tab, h, cards="ABC", zones="ABC", ids=[fld])
    frames = [f for k in "ABC" for f in got["ZONES:CHANGE"][k]]
    chk("  방문자의 맞춤이 옮긴 ZONES:CHANGE도 by 없음", res[0] == 200 and bool(frames) and all(not f.get("by") for f in frames), (res[0], frames))
    sig_check("맞춤 풀기(자리·크기)", lambda: patchc(fld, x=8100, y=2300, w=300, h=200), tab, h, cards="ABC", ids=[fld])
    chk("X의 탭은 내내 이 탁자의 카드·구역 신호를 하나도 못 받음", not sigs(tab["X"], 0, "CARDS:CHANGE", h) and not sigs(tab["X"], 0, "ZONES:CHANGE", h), "")
    snap_inv(h, "신호 뒤")


def snap_race():
    A, C = E.A, U("C")
    h = new_board(A, "s5-race")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    cards = [put(h, 2050, 2050, 300, 200), put(h, 2400, 2050, 200, 150, kind="image"), put(h, 2050, 2400, 300, 200), put(h, 2400, 2400, 300, 200, kind="video")]
    for i, slot in enumerate(("tl", "tr", "bl")):
        must_snap(cards[i], z.id, slot)
    rounds = max(12, RACE_ROUNDS)
    rng = RACE_RNG
    recs = []
    for r in range(rounds):
        zz = getz(h, z.id)
        for cid in cards:  # 밖으로 나간 카드는 다시 안으로
            if card(cid)["zoneId"] != z.id:
                patchc(cid, x=zz["x"] + 20, y=zz["y"] + 20, w=300, h=200)
        k = rng.sample(cards, 4)
        who = C if r % 2 else A
        slot1, slot2 = rng.choice(list(SLOTS)), rng.choice(list(SLOTS))
        size = dict(w=rng.choice([520, 700, 1200]), h=rng.choice([360, 600, 900]))
        ratio = dict(x=rng.uniform(0.05, 0.95), yl=rng.uniform(0.05, 0.95), yr=rng.uniform(0.05, 0.95))
        px, py = zz["x"] + rng.randrange(10, 200), zz["y"] + rng.randrange(10, 150)
        newx = 2000 if r % 2 else 2300
        kinds = ["주인 맞춤", "방문자 맞춤", "경계선", "구역 크기", "카드 자리", "구역 옮기기"]
        fns = [lambda: snapc(k[0], z.id, slot1), lambda: snapc(k[1], z.id, slot2, c=C), lambda: zsplit(z.id, c=who, **ratio),
               lambda: zpatch(z.id, **size), lambda: patchc(k[2], x=px, y=py, w=300, h=200), lambda: zpatch(z.id, x=newx)]
        res = race(fns)
        bad = snap_problems(h)
        zbad, over, _ = inv_bad(h)
        recs.append(dict(kinds=kinds, res=res, dt=max(x[2] for x in res), bad=bad + zbad + over))
    allowed = {"주인 맞춤": (200, 400), "방문자 맞춤": (200, 400), "경계선": (200, 400), "구역 크기": (200, 400), "카드 자리": (200,), "구역 옮기기": (200,)}
    odd = [(i, n, x[0], x[1]) for i, rec in enumerate(recs) for n, x in zip(rec["kinds"], rec["res"]) if x[0] not in allowed[n]]
    chk(f"맞춤·경계선·구역 크기·카드 자리·구역 옮기기 여섯 요청 {rounds}판 동시: 응답이 정해진 코드뿐(5xx·시간 초과 없음)", not odd, odd[:4])
    slow = max(x["dt"] for x in recs)
    chk(f"  가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}")
    badr = [(i, x["bad"][:2]) for i, x in enumerate(recs) if x["bad"]]
    chk(f"  매 판 끝 불변식(맞춘 카드 = 식 · zoneId · 겹침) {rounds}판 모두 통과", not badr, f"어긋난 판 {len(badr)}개 {badr[:2]}")
    oks = {n: sum(x["res"][i][0] == 200 for x in recs) for i, n in enumerate(recs[0]["kinds"])}
    chk("  여섯 요청 모두 성공한 판이 있음(실제로 섞여 돌았음)", all(oks.values()), oks)
    note(f"S5 동시 {rounds}판 성공 수: {oks}")
    leak_check(h, "S5 동시 뒤")
    snap_inv(h, "S5 동시 뒤")


# ============================================================ 같이 옮기기(작업E 선택 모드) — POST /boards/:hash/cards/move
# S3(같이 옮길 때 맞춤 안 함) · S4(구역 = 놓인 자리) · Q4(카드마다 조작 이상) · Q5(한 장이라도 거절 = 전부 되돌림)
def movec(h, moves, c=None, tab=""):
    return (c or E.A).call("POST", f"/boards/{h}/cards/move", {"moves": moves}, tab=tab)


def mv(cid, x, y):
    return {"id": cid, "x": x, "y": y}


def move_owner():
    A = E.A
    h = new_board(A, "e-move")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    z2 = mkzone(h, 5000, 2000, 1200, 900)
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2500, 2100, 300, 200)
    c = put(h, 100, 6000, 300, 200)
    d = put(h, 2100, 2500, 300, 200)  # 같은 자리를 받는 카드
    before = {i: card(i) for i in (a, b, c, d)}
    want = {c: (5100, 2100), a: (2140, 2140), b: (100, 6400), d: (2100, 2500)}
    s, r = movec(h, [mv(i, *want[i]) for i in (c, a, b, d)])
    got = {i: card(i) for i in want}
    rc = D(r).get("cards") or []
    chk("주인이 4장 같이 옮김 = 200 · 응답 cards = 요청 순서", s == 200 and [x.get("id") for x in rc] == [c, a, b, d], (s, r))
    chk("자리 = 받은 x·y 그대로 · 크기 그대로(300x200)", all(rect(got[i]) == (*want[i], 300, 200) for i in want), {i: rect(got[i]) for i in want})
    chk("S4(구역): 밖 -> 구역2 = 구역2 · 구역1 안 = 구역1 · 구역1 -> 밖 = null", (got[c]["zoneId"], got[a]["zoneId"], got[b]["zoneId"]) == (z2.id, z1.id, None), (got[c]["zoneId"], got[a]["zoneId"], got[b]["zoneId"]))
    chk("옮긴 카드 rev +1 · 자리가 안 바뀐 카드 rev 그대로", all(got[i]["rev"] == before[i]["rev"] + 1 for i in (a, b, c)) and got[d]["rev"] == before[d]["rev"], {i: (before[i]["rev"], got[i]["rev"]) for i in want})
    chk("응답 카드 = 저장된 값(자리·크기·구역·rev·level·snap)", all((rect(x), x["zoneId"], x["rev"], x["snap"]) == (rect(got[x["id"]]), got[x["id"]]["zoneId"], got[x["id"]]["rev"], got[x["id"]]["snap"]) and x["level"] == 40 for x in rc), rc[:2])
    chk("응답 카드의 키 = 카드 읽기(GET /cards/:id)와 같음", bool(rc) and all(set(x) == set(got[x["id"]]) for x in rc), (sorted(rc[0]) if rc else None, sorted(got[a])))
    chk("z(앞뒤)는 그대로(맨 앞으로 없음)", all(got[i]["z"] == before[i]["z"] for i in want), {i: (before[i]["z"], got[i]["z"]) for i in want})
    s, r = movec(h, [mv(a, z1.x + 9, z1.y + 9), mv(c, 5000 + 9, 2000 + 9)])
    chk("S3(같이 옮길 때 맞춤 안 함): 구역 벽 바로 옆으로 옮겨도 snap null · 받은 자리 그대로", s == 200 and all(card(i)["snap"] is None for i in (a, c)) and pos(card(a)) == (z1.x + 9, z1.y + 9) and pos(card(c)) == (5009, 2009), (s, rect(card(a)), card(a)["snap"]))
    s, r = movec(h, [mv(a, 2003, 2007)])
    chk("한 장만 줘도 됨 · 격자에 안 맞춤(2003, 2007 그대로)", s == 200 and pos(card(a)) == (2003, 2007), (s, pos(card(a))))
    inv(h, "같이 옮긴 뒤")


def move_snapped():
    A = E.A
    h = new_board(A, "e-move-snap")
    z = mkzone(h, 2000, 2000, 1200, 900)
    s1 = put(h, 2100, 2100, 300, 200)
    s2 = put(h, 100, 6000, 320, 240)
    must_snap(s1, z.id, "l")
    base = card(s1)
    chk("전제: 맞춘 카드의 크기 = 칸 크기(맞추기 전 300x200과 다름)", (base["w"], base["h"]) != (300, 200) and snap_of(base) == ("l", 300, 200), (rect(base), snap_of(base)))
    s, r = movec(h, [mv(s1, base["x"] + 40, base["y"] + 40), mv(s2, 140, 6040)])
    g = card(s1)
    rs = next((x for x in D(r).get("cards") or [] if x.get("id") == s1), {})
    chk("맞춘 카드를 같이 옮기면 snap null(pre도 없음) · 크기 = 맞추기 전(300x200) · 자리 = 받은 값 · 응답 = 저장", s == 200 and g["snap"] is None and db_snap(s1) == "||" and rect(g) == (base["x"] + 40, base["y"] + 40, 300, 200) == rect(rs) and rs.get("snap") is None and g["rev"] > base["rev"], (s, rect(g), g["snap"], db_snap(s1), rs))
    chk("같이 옮긴 안 맞춘 카드는 크기 그대로(320x240)", rect(card(s2)) == (140, 6040, 320, 240), rect(card(s2)))
    patchc(s1, x=2100, y=2100, w=300, h=200)
    must_snap(s1, z.id, "l")
    base = card(s1)
    s, r = movec(h, [mv(s1, base["x"], base["y"]), mv(s2, 180, 6080)])
    g = card(s1)
    chk("맞춘 카드를 같은 자리로 = 맞춤·자리·크기·rev 그대로(다른 카드만 바뀜)", s == 200 and snap_of(g) == ("l", 300, 200) and rect(g) == rect(base) and g["rev"] == base["rev"] and pos(card(s2)) == (180, 6080), (s, snap_of(g), rect(g), g["rev"], base["rev"]))
    snap_inv(h, "같이 옮기기 맞춤 뒤")


def move_visitor():
    A, B, C, Dd, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "e-move-v")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5000, 2000, 1200, 900, [("C", 10)])
    z3 = mkzone(h, 8000, 2000, 1200, 900, [("D", 20)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2500, 2100, 300, 200)
    v = put(h, 5100, 2100, 300, 200)  # C는 보기(10)만
    o = put(h, 8100, 2100, 300, 200)  # C가 안 든 구역
    out = put(h, 100, 6000, 300, 200)  # 구역 밖 = 방문자에게 안 보임
    s, r = movec(h, [mv(a, 2140, 2140), mv(b, 2540, 2140)], c=C)
    rc = D(r).get("cards") or []
    chk("방문자 C(구역1 조작)가 구역 안에서 2장 같이 옮김 = 200 · 자리 반영 · 응답 level = 20", s == 200 and pos(card(a)) == (2140, 2140) and pos(card(b)) == (2540, 2140) and [x.get("level") for x in rc] == [20, 20], (s, r))
    deny("Q5: 조작할 수 있는 카드 + 보기만 하는 카드(403) 섞음 -> 전부 되돌림", 403, h, lambda: movec(h, [mv(a, 2180, 2180), mv(v, 5140, 2140)], c=C))
    deny("Q5: 앞 카드는 되고 뒤 카드는 C가 안 든 구역(404) -> 전부 되돌림", 404, h, lambda: movec(h, [mv(a, 2180, 2180), mv(o, 8140, 2140)], c=C))
    deny("Q5: 구역 밖 카드(방문자에게 안 보임) 섞음 = 404", 404, h, lambda: movec(h, [mv(out, 140, 6040), mv(a, 2180, 2180)], c=C))
    deny("방문자가 한 장을 구역 밖으로 = 400(다른 한 장도 그대로)", 400, h, lambda: movec(h, [mv(a, 2180, 2180), mv(b, 100, 7000)], c=C))
    s, r = movec(h, [mv(a, 2180, 2180), mv(b, 100, 7000)], c=C)
    chk("  그 400의 문구 = 카드를 구역 밖으로 옮길 수 없습니다", s == 400 and "구역 밖으로 옮길 수 없습니다" in json.dumps(r, ensure_ascii=False), (s, r))
    deny("방문자가 구역1 -> 구역2로(구역2에도 듦) = 400(구역 사이는 주인만)", 400, h, lambda: movec(h, [mv(a, 5300, 2100)], c=C))
    deny("방문자가 구역에 49.67%만 걸치게(겹침 149/300, x = 2000 - 151) = 400", 400, h, lambda: movec(h, [mv(a, 2000 - 151, 2140)], c=C))
    s, r = movec(h, [mv(a, 2000 - 150, 2140)], c=C)
    chk("방문자가 구역에 정확히 50% 걸치게(겹침 150/300, x = 2000 - 150) = 200 · 구역1 그대로", s == 200 and card(a)["zoneId"] == z1.id, (s, r))
    movec(h, [mv(a, 2140, 2140)], c=C)
    deny("보기(10)인 B가 옮김 = 403", 403, h, lambda: movec(h, [mv(a, 2180, 2180)], c=B))
    deny("D(다른 구역에만 듦)가 구역1 카드를 옮김 = 404", 404, h, lambda: movec(h, [mv(a, 2180, 2180)], c=Dd))
    deny("X(이 탁자에 없음) = 404", 404, h, lambda: movec(h, [mv(a, 2180, 2180)], c=X))
    s, r = movec(h, [mv(o, 8300, 2300)], c=Dd)
    chk("D는 자기 구역(구역3) 카드는 옮길 수 있음", s == 200 and card(o)["zoneId"] == z3.id and pos(card(o)) == (8300, 2300), (s, r))
    inv(h, "방문자 같이 옮기기 뒤")
    leak_check(h, "방문자 같이 옮기기 뒤")


def move_bad():
    A = E.A
    h = new_board(A, "e-move-bad")
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2500, 2100, 300, 200)
    h2 = new_board(A, "e-move-other")
    oc = put(h2, 2100, 2100, 300, 200)
    oc0 = card(oc)
    many = [mv(a + 100000 + i, 0, 0) for i in range(65)]
    for label, body, want in [
        ("빈 배열", {"moves": []}, 400),
        ("moves 없음", {}, 400),
        ("65장(상한 64 넘음)", {"moves": many}, 400),
        ("id 중복", {"moves": [mv(a, 2140, 2140), mv(b, 2540, 2140), mv(a, 2180, 2180)]}, 400),
        ("x 없음", {"moves": [mv(a, 2140, 2140), {"id": b, "y": 2140}]}, 400),
        ("y 없음", {"moves": [{"id": b, "x": 2140}]}, 400),
        ("범위 밖(x = 2,000,000)", {"moves": [mv(a, 2140, 2140), mv(b, 2_000_000, 0)]}, 400),
        ("범위 밖(y = -2,000,000)", {"moves": [mv(b, 0, -2_000_000)]}, 400),
        ("다른 탁자의 카드 섞음", {"moves": [mv(a, 2140, 2140), mv(oc, 2140, 2140)]}, 404),
        ("없는 카드 섞음", {"moves": [mv(a, 2140, 2140), mv(a + 9_000_000, 0, 0)]}, 404),
        ("id가 문자열", {"moves": [{"id": "x", "x": 0, "y": 0}]}, 400),
    ]:
        deny(label, want, h, lambda body=body: A.call("POST", f"/boards/{h}/cards/move", body))
    g = card(oc)
    chk("다른 탁자의 카드는 자리·rev 그대로", (rect(g), g["rev"]) == (rect(oc0), oc0["rev"]), (rect(g), g["rev"], oc0["rev"]))
    s, _ = A.call("POST", "/boards/nosuchboard00/cards/move", {"moves": [mv(a, 0, 0)]})
    chk("없는 탁자 = 404", s == 404, s)
    ids = [a, b] + [must_open(h, kind="folder", nodeId=snap_node(), at={"x": 3000 + 40 * i, "y": 8000})["id"] for i in range(62)]
    start = {i: card(i) for i in ids}
    s, r = movec(h, [mv(i, start[i]["x"] + 10, start[i]["y"] - 10) for i in ids])
    after = cards_of(A, h)
    chk("64장(상한) = 200 · 모두 (+10, -10) 옮김 · 응답 64장", s == 200 and len(D(r).get("cards") or []) == 64 and all(pos(after[i]) == (start[i]["x"] + 10, start[i]["y"] - 10) for i in ids), (s, len(D(r).get("cards") or [])))


def move_signal():
    A, C = E.A, U("C")
    h = new_board(A, "e-move-sig")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5000, 2000, 1200, 900, [("D", 20)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 5100, 2100, 300, 200)
    c = put(h, 100, 6000, 300, 200)
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    _, got = sig_check("주인이 구역1·구역2·밖 카드를 같이 옮김", lambda: movec(h, [mv(a, 2140, 2140), mv(b, 5140, 2140), mv(c, 140, 6040)], tab="emove-A"), tab, h, cards="ABCD")
    chk("  주인 탭이 받은 한 번의 CARDS:CHANGE에 세 카드 id가 다 있음", {a, b, c} <= ids_of(got["CARDS:CHANGE"]["A"]), got["CARDS:CHANGE"]["A"])
    sig_check("주인이 구역1 카드를 밖으로(옛 구역 사람도 받음)", lambda: movec(h, [mv(a, 140, 6400)]), tab, h, cards="ABC", ids=[a])
    movec(h, [mv(a, 2140, 2140)])
    sig_check("방문자 C가 구역1 안에서", lambda: movec(h, [mv(a, 2180, 2180)], c=C, tab="emove-C"), tab, h, cards="ABC", ids=[a])
    sig_check("같은 자리만 받음(바뀐 카드 없음)", lambda: movec(h, [mv(a, 2180, 2180), mv(b, 5140, 2140)]), tab, h)
    sig_check("거절된 같이 옮기기(403)", lambda: movec(h, [mv(a, 2200, 2200), mv(b, 5200, 2200)], c=C), tab, h)


def move_race():
    # 같이 옮기기 둘(카드 순서 반대) + 한 장 옮기기가 동시에 — 교착·서버 오류 없이 모두 끝나고 불변식 유지
    A = E.A
    h = new_board(A, "e-move-race")
    mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2500, 2100, 300, 200)
    c = put(h, 2100, 2500, 300, 200)
    rounds = max(1, min(RACE_ROUNDS, 10))
    bad, slow = [], []
    for k in range(rounds):
        d = 10 * (k % 2)
        res = race([lambda: movec(h, [mv(a, 2110 + d, 2110), mv(b, 2510 + d, 2110), mv(c, 2110 + d, 2510)]),
                    lambda: movec(h, [mv(c, 2120 - d, 2520), mv(b, 2520 - d, 2120), mv(a, 2120 - d, 2120)], c=U("C")),
                    lambda: patchc(b, x=2530, y=2130)])
        bad += [(k, s) for s, _, _ in res if s != 200]
        slow += [(k, round(t, 2)) for _, _, t in res if t > SLOW]
    chk(f"동시 {rounds}판: 세 요청 모두 200", not bad, bad[:5])
    chk(f"동시 {rounds}판: 서로 기다려 끊긴 요청 없음(각 {SLOW}초 안)", not slow, slow[:5])
    inv(h, "같이 옮기기 동시 뒤")


# ============================================================ 맞춘 카드끼리 칸 바꾸기(작업N) — POST /cards/:id/swap {with}
# NQ2(크기 다른 칸) 1/2 <-> 1/4도, 경계선 옮김(Clamp) · NQ3(둘 다 맞춘 카드) · NQ4(겹친 칸 = 맨 위 하나와만, 아니면 409) · A만 맨 앞으로
def swapc(a, b, c=None, tab=""):
    return (c or E.A).call("POST", f"/cards/{a}/swap", {"with": b}, tab=tab)


def max_z(h):
    return max(c["z"] for c in board_of(E.A, h)["cards"])


def swap_basic():
    A = E.A
    h = new_board(A, "n-swap")
    z = mkzone(h, 2000, 2000, 1200, 900)
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2600, 2100, 320, 240)
    must_snap(a, z.id, "l")
    must_snap(b, z.id, "r")
    before = {i: card(i) for i in (a, b)}
    zb = getz(h, z.id)
    s, r = swapc(a, b)
    got = {i: card(i) for i in (a, b)}
    zz = getz(h, z.id)
    rc = D(r).get("cards") or []
    chk("1/2 <-> 1/2: 200 · 응답 cards = [A, B]", s == 200 and [x.get("id") for x in rc] == [a, b], (s, r))
    chk("  A = r 칸(식) · B = l 칸(식) · 맞추기 전 크기 각자 그대로", rect(got[a]) == slot_rect(zz, "r") and rect(got[b]) == slot_rect(zz, "l") and snap_of(got[a]) == ("r", 300, 200) and snap_of(got[b]) == ("l", 320, 240), (rect(got[a]), snap_of(got[a]), rect(got[b]), snap_of(got[b])))
    chk("  경계선 그대로(0.5) · 구역 자리 그대로", splits(zz) == splits(zb) == (0.5, 0.5, 0.5) and rect(zz) == rect(zb), (splits(zz), rect(zz)))
    chk("  A = 맨 앞(z = 탁자 최대) · B의 z 그대로", got[a]["z"] == max_z(h) and got[a]["z"] > before[a]["z"] and got[b]["z"] == before[b]["z"], {i: (before[i]["z"], got[i]["z"]) for i in (a, b)})
    chk("  rev: A·B 모두 올라감 · zoneId 그대로", got[a]["rev"] > before[a]["rev"] and got[b]["rev"] == before[b]["rev"] + 1 and got[a]["zoneId"] == got[b]["zoneId"] == z.id, {i: (before[i]["rev"], got[i]["rev"]) for i in (a, b)})
    chk("  응답 카드 = 저장된 값(자리·크기·snap·z·rev·level) · 키 = 카드 읽기와 같음", len(rc) == 2 and all((rect(x), x["snap"], x["z"], x["rev"]) == (rect(got[x["id"]]), got[x["id"]]["snap"], got[x["id"]]["z"], got[x["id"]]["rev"]) and x["level"] == 40 and set(x) == set(got[x["id"]]) for x in rc), rc)
    s, r = swapc(a, b)
    got2 = {i: card(i) for i in (a, b)}
    chk("다시 바꾸면 원래 칸으로(A = l · B = r)", s == 200 and snap_of(got2[a]) == ("l", 300, 200) and snap_of(got2[b]) == ("r", 320, 240) and rect(got2[a]) == slot_rect(zz, "l"), (s, snap_of(got2[a]), snap_of(got2[b])))
    snap_inv(h, "1/2 바꾸기")


def swap_quarter():
    A = E.A
    h = new_board(A, "n-swap-q")
    z = mkzone(h, 2000, 2000, 1200, 900)
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2700, 2100, 300, 200)
    c = put(h, 2700, 2500, 300, 200)
    must_snap(a, z.id, "l")
    must_snap(b, z.id, "tr")
    must_snap(c, z.id, "br")
    c0 = card(c)
    s, r = swapc(a, b)
    zz = getz(h, z.id)
    ga, gb, gc = card(a), card(b), card(c)
    chk("1/2(l) <-> 1/4(tr): 200 · A = tr 칸(식) · B = l 칸(식)", s == 200 and snap_of(ga)[0] == "tr" and snap_of(gb)[0] == "l" and rect(ga) == slot_rect(zz, "tr") and rect(gb) == slot_rect(zz, "l"), (s, r, snap_of(ga), rect(ga), snap_of(gb), rect(gb)))
    chk("  그 구역의 다른 맞춘 카드(br)는 자리·rev 그대로", (rect(gc), gc["rev"], snap_of(gc)) == (rect(c0), c0["rev"], snap_of(c0)), (rect(gc), gc["rev"], c0["rev"]))
    s, r = swapc(c, b)
    chk("1/4(br) <-> 1/2(l) 반대 방향도 200 · br 카드 = l · l 카드 = br", s == 200 and snap_of(card(c))[0] == "l" and snap_of(card(b))[0] == "br" and rect(card(b)) == slot_rect(getz(h, z.id), "br"), (s, r))
    snap_inv(h, "1/4 바꾸기")


def swap_split():
    A = E.A
    h = new_board(A, "n-swap-split")
    # 폭 500: 이미지(최소 160) r 뒤 폴더(최소 240) l -> 경계선 252/500. 바꾸면 폴더 r(240)을 위해 248/500으로
    z = mkzone(h, 2000, 2000, 500, 600)
    img = put(h, 2100, 2100, 200, 150, kind="image")
    fld = put(h, 2150, 2300, 300, 200)
    must_snap(img, z.id, "r")
    must_snap(fld, z.id, "l")
    chk("전제: 경계선 252/500", near(splits(getz(h, z.id)), (252 / 500, 0.5, 0.5)), splits(getz(h, z.id)))
    s, r = swapc(fld, img)
    zz = getz(h, z.id)
    chk("최소가 큰 종류(폴더)를 좁은 쪽으로: 200 · 경계선 248/500(필요한 만큼) · yl·yr 그대로", s == 200 and near(splits(zz), (248 / 500, 0.5, 0.5)), (s, r, splits(zz)))
    chk("  폴더 = r 폭 240 · 이미지 = l 폭 236 · 둘 다 식", rect(card(fld)) == (2252, 2008, 240, 584) == slot_rect(zz, "r") and rect(card(img)) == (2008, 2008, 236, 584) == slot_rect(zz, "l"), (rect(card(fld)), rect(card(img))))
    rs = {x["id"]: x for x in D(r).get("cards") or []}
    chk("  응답 카드 자리 = 새 경계선 기준", rect(rs.get(fld, {})) == (2252, 2008, 240, 584) and rect(rs.get(img, {})) == (2008, 2008, 236, 584), rs)
    snap_inv(h, "경계선 옮겨 바꾸기")
    # 폭 300: 폴더 full + 이미지 l은 되지만, 바꾸면 폴더 l(240 + 빈 오른쪽 15%)이 안 들어감
    z2 = mkzone(h, 5000, 2000, 300, 600)
    f2 = put(h, 5020, 2100, 240, 200)
    i2 = put(h, 5030, 2350, 200, 150, kind="image")
    must_snap(f2, z2.id, "full")
    must_snap(i2, z2.id, "l")
    deny("구역 폭 300: 폴더 full <-> 이미지 l(폴더가 l에 안 들어감)", 400, h, lambda: swapc(f2, i2))
    snap_inv(h, "좁아서 못 바꿈")


def swap_bad():
    A = E.A
    h = new_board(A, "n-swap-bad")
    z = mkzone(h, 2000, 2000, 1200, 900)
    z2 = mkzone(h, 4000, 2000, 1200, 900)
    a = put(h, 2100, 2100, 300, 200)
    b1 = put(h, 2600, 2100, 300, 200)
    b2 = put(h, 2650, 2150, 300, 200)  # b1보다 나중에 열어 z가 큼
    l2 = put(h, 2150, 2450, 300, 200)
    free = put(h, 2300, 2600, 300, 200)
    o = put(h, 4100, 2100, 300, 200)
    for cid, slot in ((a, "l"), (b1, "r"), (b2, "r"), (l2, "l")):
        must_snap(cid, z.id, slot)
    must_snap(o, z2.id, "l")
    h2 = new_board(A, "n-swap-other")
    zo = mkzone(h2, 2000, 2000, 1200, 900)
    oc = put(h2, 2600, 2100, 300, 200)
    must_snap(oc, zo.id, "r")
    chk("전제: 겹친 r 칸 = b2가 위(z 큼)", card(b2)["z"] > card(b1)["z"], (card(b1)["z"], card(b2)["z"]))
    for label, want, act in [
        ("맞추지 않은 카드(A)", 400, lambda: swapc(free, b2)),
        ("맞추지 않은 카드(B)", 400, lambda: swapc(a, free)),
        ("다른 구역의 맞춘 카드", 400, lambda: swapc(a, o)),
        ("같은 칸(l)의 맞춘 카드", 400, lambda: swapc(a, l2)),
        ("겹친 칸의 맨 위가 아닌 카드(b1)", 409, lambda: swapc(a, b1)),
        ("자기 자신", 400, lambda: swapc(a, a)),
        ("with 없음", 400, lambda: A.call("POST", f"/cards/{a}/swap", {})),
        ("없는 카드", 404, lambda: swapc(a, a + 9_000_000)),
        ("없는 카드(:id)", 404, lambda: swapc(a + 9_000_000, a)),
        ("다른 탁자의 맞춘 카드", 400, lambda: swapc(a, oc)),
    ]:
        deny(f"바꾸기 거절: {label}", want, h, act)
    s, r = swapc(a, b2)
    chk("겹친 칸의 맨 위(b2)와는 200 · A = r · b2 = l · b1은 r 그대로", s == 200 and snap_of(card(a))[0] == "r" and snap_of(card(b2))[0] == "l" and snap_of(card(b1))[0] == "r", (s, r))
    chk("  A가 맨 앞이 되어 이제 r 칸 맨 위 = A", card(a)["z"] > card(b1)["z"], (card(a)["z"], card(b1)["z"]))
    deny("바꾸기 거절: 이제 r 칸 맨 위가 아닌 b1", 409, h, lambda: swapc(l2, b1))
    snap_inv(h, "바꾸기 거절 뒤")


def swap_perm():
    A, B, C, D_, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "n-swap-perm")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 4000, 2000, 1200, 900, [("D", 20)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2600, 2100, 300, 200)
    o = put(h, 4100, 2100, 300, 200)
    must_snap(a, z.id, "l")
    must_snap(b, z.id, "r")
    must_snap(o, z2.id, "l")
    deny("바꾸기 권한: 보기(B)", 403, h, lambda: swapc(a, b, c=B))
    deny("바꾸기 권한: X(어느 구역에도 없음)", 404, h, lambda: swapc(a, b, c=X))
    deny("바꾸기 권한: D(다른 구역에만 조작)", 404, h, lambda: swapc(a, b, c=D_))
    deny("바꾸기 권한: C가 안 든 구역의 카드와(B 카드가 안 보임)", 404, h, lambda: swapc(a, o, c=C))
    s, r = swapc(a, b, c=C)
    rc = D(r).get("cards") or []
    chk("조작(C) = 200 · 응답 level 20 · A = r · B = l", s == 200 and [x.get("level") for x in rc] == [20, 20] and snap_of(card(a))[0] == "r" and snap_of(card(b))[0] == "l", (s, r))
    g = guest_of(z.id)
    deny("바꾸기 권한: 초대 링크 손님(보기)", 403, h, lambda: swapc(a, b, c=g))
    leak_check(h, "바꾸기 권한 뒤")
    snap_inv(h, "바꾸기 권한")


def swap_signal():
    A, C = E.A, U("C")
    h = new_board(A, "n-swap-sig")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    mkzone(h, 5000, 2000, 800, 800, [("D", 20)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2600, 2100, 300, 200)
    must_snap(a, z.id, "l")
    must_snap(b, z.id, "r")
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    sig_check("주인이 바꿈", lambda: swapc(a, b, tab="nswap-A"), tab, h, cards="ABC", ids=[a, b])
    sig_check("조작(C)이 바꿈", lambda: swapc(a, b, c=C, tab="nswap-C"), tab, h, cards="ABC", ids=[a, b])
    sig_check("거절된 바꾸기(같은 카드)", lambda: swapc(a, a), tab, h)


def swap_race():
    # 같은 두 카드를 반대 순서로 바꾸기 둘 + 같이 옮기기(id 반대 순서)가 동시에 — 교착 없이 정해진 코드로 끝나고 불변식 유지
    A = E.A
    h = new_board(A, "n-swap-race")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 2600, 2100, 300, 200)
    rounds = max(1, min(RACE_ROUNDS, 10))
    odd, slow = [], []
    for k in range(rounds):
        must_snap(a, z.id, "l")
        must_snap(b, z.id, "r")
        res = race([lambda: swapc(a, b), lambda: swapc(b, a, c=U("C")), lambda: movec(h, [mv(b, 2610, 2110), mv(a, 2110, 2110)])])
        odd += [(k, i, s) for i, (s, _, _) in enumerate(res) if s not in ((200, 400) if i < 2 else (200,))]
        slow += [(k, round(t, 2)) for _, _, t in res if t > SLOW]
        bad = snap_problems(h)
        if bad:
            odd.append((k, "불변식", bad[:2]))
    chk(f"동시 {rounds}판: 바꾸기 = 200 또는 400(먼저 옮겨져 맞춤이 풀림) · 같이 옮기기 = 200 · 매 판 불변식", not odd, odd[:5])
    chk(f"동시 {rounds}판: 서로 기다려 끊긴 요청 없음(각 {SLOW}초 안)", not slow, slow[:5])
    snap_inv(h, "바꾸기 동시 뒤")


# ============================================================ 던져 맞추기 — FL(던져 맞추기), vault REF-fling.md · POST /cards/:id/fling
# 칸 식(SLOTS_ROW·slot_rect)과 규칙의 기대값은 약속 표를 따로 옮긴 것. 값 표(board/testdata/fling.json)는 Go·vitest와 같이 쓰는 시험 값
def flingc(cid, zid, side, tilt=0, c=None, tab=""):
    return (c or E.A).call("POST", f"/cards/{cid}/fling", {"zoneId": zid, "side": side, "tilt": tilt}, tab=tab)


def nsplit(z):
    return (D(z).get("splitDir"), D(z).get("splitY"), D(z).get("splitXt"), D(z).get("splitXb"))


def push_in(x, y, w, hh, z):
    # 다시 나눔에서 맞춤이 풀린 카드: 제자리에서 맞추기 전 크기로, 구역 안(벽 8)으로 밀어 넣음. 구역보다 큰 축은 그대로
    def axis(pos, size, lo, length):
        return pos if size > length - 2 * SNAP_GAP else max(lo + SNAP_GAP, min(pos, lo + length - SNAP_GAP - size))

    return (axis(x, w, z["x"], z["w"]), axis(y, hh, z["y"], z["h"]), w, hh)


def arranged(h, zid, cid, before, after, d, slot, moves, free, out):
    # 배치 뒤 저장된 값이 규칙대로인지 -> 어긋난 것 목록. before·after = state(h)
    zones = board_of(E.A, h)["zones"]
    zz = next(z for z in zones if z["id"] == zid)
    bad = []
    if zz.get("splitDir") != d:
        bad.append(("splitDir", zz.get("splitDir"), "기대", d))
        return bad
    for i, (rc, zone, sn, rev) in before[0].items():
        pw, ph = (sn[1], sn[2]) if sn else (rc[2], rc[3])
        if i == cid:
            want = (slot_rect(zz, slot), zid, (slot, pw, ph))
        elif i in moves:
            want = (slot_rect(zz, moves[i]), zid, (moves[i], pw, ph))
        elif i in free:
            p = push_in(rc[0], rc[1], pw, ph, zz)
            want = (p, expected_zone(p, zones), None)
        elif i == out:
            src = before[0][cid][0]
            p = (src[0], src[1], pw, ph)
            want = (p, expected_zone(p, zones), None)
        elif sn and zone == zid:
            want = (slot_rect(zz, sn[0]), zid, sn)
        else:
            want = (rc, zone, sn)
        got = after[0].get(i, (None,) * 4)
        if got[:3] != want:
            bad.append((i, "던진 카드" if i == cid else "", "기대", want, "실제", got[:3]))
        elif (want != (rc, zone, sn) and got[3] <= rev) or (i != cid and want == (rc, zone, sn) and got[3] != rev):
            bad.append((i, "rev", rev, "->", got[3]))
    return bad


def fling_check(label, h, zid, cid, side, tilt, d, slot, moves=None, free=(), out=None, c=None, extra=False):
    # 던지기 하나: 200 · 저장된 모든 카드 = 규칙대로 · 던진 카드 맨 앞 · 응답(cards·zone) = 저장
    moves = moves or {}
    before = state(h)
    s, r = flingc(cid, zid, side, tilt, c=c)
    after = state(h)
    name = f"{label}: 200 · 칸 = {slot}({d}) · 이웃·밀려난·풀린 카드까지 규칙대로 · 응답 = 저장"
    if s != 200:
        chk(name, False, (s, r), extra=extra)
        return None
    bad = arranged(h, zid, cid, before, after, d, slot, moves, free, out)
    full, zones = cards_of(E.A, h), zones_of(E.A, h)
    if full[cid]["z"] != max(x["z"] for x in full.values()):
        bad.append(("던진 카드가 맨 앞이 아님", full[cid]["z"], max(x["z"] for x in full.values())))
    rc = L(D(r).get("cards"))
    changed = {i for i in before[0] if i != cid and after[0][i][:3] != before[0][i][:3]}
    ids = [x["id"] for x in rc]
    if not ids or ids[0] != cid or set(ids[1:]) != changed or len(ids) != len(set(ids)):
        bad.append(("응답 cards의 id", ids, "기대: 던진 카드 먼저 + 바뀐 카드", cid, sorted(changed)))
    lv = 40 if c is None else None
    for x in rc:
        g = full.get(x["id"])
        if g is None or (rect(x), x["zoneId"], snap_of(x), x["z"], x["rev"]) != (rect(g), g["zoneId"], snap_of(g), g["z"], g["rev"]) or set(x) != set(g):
            bad.append(("응답 카드 != 저장", x, g))
        if lv and x["level"] != lv:
            bad.append(("level", x["id"], x["level"]))
    rz, z = D(r).get("zone"), zones[zid]
    if (D(rz).get("id"), splits(rz), nsplit(rz)) != (zid, splits(z), nsplit(z)) or rect(rz) != rect(z):
        bad.append(("응답 zone != 저장", rz, z))
    bad += snap_problems(h)
    chk(name, not bad, bad[:4], extra=extra)
    return r


def stay_check(label, h, zid, cid, to, d, moves=None, free=(), c=None, extra=False):
    # 머물러 맞추기(PATCH snap): 방향이 바뀌는 경우 — 저장된 모든 카드 = 규칙대로
    moves = moves or {}
    before = state(h)
    s, r = snapc(cid, zid, to, c=c)
    after = state(h)
    bad = [(s, r)] if s != 200 else arranged(h, zid, cid, before, after, d, to, moves, free, None)
    if s == 200:
        g = card(cid)
        if (rect(r), snap_of(r), r["rev"]) != (rect(g), snap_of(g), g["rev"]):
            bad.append(("응답 != 저장", r, g))
        bad += snap_problems(h)
    chk(f"{label}: 200 · 방향 {d} · 칸 {to} · 이웃 규칙대로", not bad, bad[:4], extra=extra)


def scene(name, d, others, frm="", mem=(), zw=1200, zh=900, tat=None):
    # 구역 하나 + 던질 카드(z 맨 아래) + others = [(표의 id, 칸)] — 표의 순서 = 위에 그려진 것 먼저라 뒤에서부터 연다
    h = new_board(E.A, name)
    z = mkzone(h, 2000, 2000, zw, zh, mem)
    if d == "row":
        psql(f"UPDATE zones SET split_dir = 'row' WHERE id = {z.id}")
    t = put(h, *(tat or (100, 6000)), 300, 200)
    ids = {}
    for k, (oid, slot) in enumerate(reversed(others)):
        ids[oid] = put(h, 100 + 500 * k, 5000, 320 + 10 * k, 200 + 10 * k)
        must_snap(ids[oid], z.id, slot)
    if frm:
        must_snap(t, z.id, frm)
    return h, z, t, ids


def drop(h):
    E.A.call("DELETE", f"/boards/{h}")  # 탁자 50개 한도


def row_split_step(h, zid, label, body, want, c=None, extra=False):
    # row 구역의 경계선 요청: 200 · 저장 (y, xt, xb) = want · 맞춘 카드 = 식 · 바뀐 카드만 rev + 1
    before = state(h)
    s, r = zsplit(zid, c=c, **body)
    after = state(h)
    zz = getz(h, zid)
    bad = []
    for i, (rc, zone, sn, rev) in before[0].items():
        wrc = slot_rect(zz, sn[0]) if sn and zone == zid else rc
        wrev = rev + 1 if wrc != rc else rev
        if after[0][i] != (wrc, zone, sn, wrev):
            bad.append((i, "기대", (wrc, zone, sn, wrev), "실제", after[0][i]))
    chk(f"row 경계선 {label}: 200 · y·xt·xb = {tuple(round(v, 4) for v in want)}(응답 = 저장) · 맞춘 카드 = 식",
        s == 200 and near(nsplit(r)[1:], want) and near(nsplit(zz)[1:], want) and nsplit(zz)[0] == "row" and not bad, (s, r if s != 200 else nsplit(r), nsplit(zz), bad[:3]), extra=extra)


def fling_shape():
    A, B, C, X = E.A, U("B"), U("C"), U("X")
    h = new_board(A, "fl-shape")
    s, z = zpost(h, 2000, 2000, 1200, 900, "모양")
    zid = D(z)["id"]
    dflt = ("col", 0.5, 0.5, 0.5)
    chk("구역 만들기 응답: splitDir col · splitY·Xt·Xb 0.5", s == 201 and nsplit(z) == dflt, (s, z))
    chk("탁자 읽기·DB도 col·0.5", nsplit(getz(h, zid)) == dflt and psql(f"SELECT split_dir, split_y, split_xt, split_xb FROM zones WHERE id = {zid}") == "col|0.5|0.5|0.5", nsplit(getz(h, zid)))
    s, p = zpatch(zid, name="모양 2")
    chk("PATCH /zones/:id 응답에도 새 칸", s == 200 and nsplit(p) == dflt, (s, p))
    zput(zid, [("B", 10), ("C", 20)])
    s, vb = B.call("GET", f"/boards/{h}")
    chk("방문자 탁자 읽기의 구역에도 새 칸 · members 없음", s == 200 and len(vb["zones"]) == 1 and nsplit(vb["zones"][0]) == dflt and "members" not in vb["zones"][0], (s, vb))

    # col 구역에 다른 방향 값: 지금 방향의 셋만 맞춘다 = y·xt·xb는 준 그대로 저장
    cl = put(h, 2100, 2100, 300, 200)
    must_snap(cl, zid, "l")
    g0 = card(cl)
    s, r = zsplit(zid, y=0.99, xt=0.01, xb=0.97)
    chk("col 구역의 y·xt·xb = 200 · 준 그대로 저장(지금 방향이 아니라 안 맞춤) · 맞춘 카드 그대로", s == 200 and nsplit(r) == ("col", 0.99, 0.01, 0.97) == nsplit(getz(h, zid)) and (rect(card(cl)), card(cl)["rev"]) == (rect(g0), g0["rev"]), (s, nsplit(r), card(cl)))
    for why, body in [("y 0", {"y": 0}), ("y 1", {"y": 1}), ("xt 음수", {"xt": -0.1}), ("xb 1.5", {"xb": 1.5}), ("y 글자", {"y": "0.4"}), ("xt 참", {"xt": True}), ("x는 맞고 xb가 틀림", {"x": 0.4, "xb": 2})]:
        deny(f"경계선 잘못된 값: {why}", 400, h, lambda body=body: zsplit(zid, **body))
    s, r = zsplit(zid, splitDir="row", dir="row")
    chk("PATCH split으로는 방향을 못 바꿈(모르는 칸은 무시)", getz(h, zid)["splitDir"] == "col", (s, r), extra=True)
    # 그 값이 남은 채 방향이 바뀌면 새 방향의 셋을 맞춘 카드에 맞춰 저장
    s, r = snapc(cl, zid, "t")
    zz = getz(h, zid)
    chk("  이어서 t로 맞춤: row · 남아 있던 y 0.99 -> 15% 끝(맞춘 카드 t = 폴더 160) · 카드 = 식", s == 200 and zz["splitDir"] == "row" and near((zz["splitY"],), (end_hi(900, 0),)) and rect(card(cl)) == slot_rect(zz, "t"), (s, nsplit(zz), rect(card(cl))))
    drop(h)

    # row 구역의 칸 자리
    h = new_board(A, "fl-row")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    psql(f"UPDATE zones SET split_dir = 'row' WHERE id = {z.id}")
    zz = getz(h, z.id)
    hand = {"t": (2008, 2008, 1184, 438), "b": (2008, 2454, 1184, 438), "tl": (2008, 2008, 588, 438), "tr": (2604, 2008, 588, 438), "bl": (2008, 2454, 588, 438), "br": (2604, 2454, 588, 438), "full": (2008, 2008, 1184, 884)}
    chk("스크립트의 row 칸 식 = 손으로 계산한 값(일곱 칸)", all(slot_rect(zz, k) == v for k, v in hand.items()), {k: slot_rect(zz, k) for k in hand})
    cid = put(h, 2100, 2100, 480, 420)
    for slot, want in hand.items():
        s, r = snapc(cid, z.id, slot)
        chk(f"row 구역 맞춤 {slot} = {want} · 방향 그대로 · pre 480x420", s == 200 and rect(r) == want == rect(card(cid)) and snap_of(card(cid)) == (slot, 480, 420) and getz(h, z.id)["splitDir"] == "row", (s, rect(card(cid)), snap_of(card(cid))))
    drop(h)

    # row 구역의 경계선: t 폴더(240x160) · bl 이미지(160x120) · br 영상(240x160)
    h = new_board(A, "fl-row-split")
    z = mkzone(h, 2000, 2000, 1000, 800, [("B", 10), ("C", 20)])
    psql(f"UPDATE zones SET split_dir = 'row' WHERE id = {z.id}")
    fo = put(h, 2100, 2100, 300, 200)
    im = put(h, 2300, 2100, 200, 150, kind="image")
    vd = put(h, 2300, 2400, 300, 200, kind="video")
    must_snap(fo, z.id, "t")
    must_snap(im, z.id, "bl")
    must_snap(vd, z.id, "br")
    row_split_step(h, z.id, "y만", {"y": 0.4}, (0.4, 0.5, 0.5))
    row_split_step(h, z.id, "xb만(아래 행만)", {"xb": 0.3}, (0.4, 0.5, 0.3))
    row_split_step(h, z.id, "xt만(위 행에 좌우 칸 없음)", {"xt": 0.7}, (0.4, 0.7, 0.3))
    row_split_step(h, z.id, "셋 한꺼번에", {"y": 0.6, "xt": 0.4, "xb": 0.6}, (0.6, 0.4, 0.6))
    row_split_step(h, z.id, "y 0.01 -> 위 끝(폴더 160)", {"y": 0.01}, (end_lo(800, 160), 0.4, 0.6))
    row_split_step(h, z.id, "y 0.99 -> 아래 끝(영상 160)", {"y": 0.99}, (end_hi(800, 160), 0.4, 0.6))
    y1 = end_hi(800, 160)
    row_split_step(h, z.id, "xb 0.01 -> 왼쪽 끝(이미지 160)", {"xb": 0.01}, (y1, 0.4, end_lo(1000, 160)))
    row_split_step(h, z.id, "xb 0.99 -> 오른쪽 끝(영상 240)", {"xb": 0.99}, (y1, 0.4, end_hi(1000, 240)))
    x2 = end_hi(1000, 240)
    row_split_step(h, z.id, "xt 0.01 -> 카드 없는 행은 15%", {"xt": 0.01}, (y1, end_lo(1000, 0), x2))
    row_split_step(h, z.id, "xt 0.99 -> 15%", {"xt": 0.99}, (y1, end_hi(1000, 0), x2))
    s, r = zsplit(z.id, x=0.99, yl=0.01)
    chk("row 구역의 x·yl = 200 · 준 그대로 저장(맞춘 카드와 상관없음)", s == 200 and splits(getz(h, z.id)) == (0.99, 0.01, 0.5), (s, splits(getz(h, z.id))))
    s, r = zsplit(z.id, c=C, y=0.5)
    chk("row 경계선: 조작(C) = 200 · level 20 · members 없음", s == 200 and r["level"] == 20 and "members" not in r and getz(h, z.id)["splitY"] == 0.5, (s, r))
    deny("row 경계선: 보기(B)", 403, h, lambda: zsplit(z.id, c=B, y=0.4))
    deny("row 경계선: X", 404, h, lambda: zsplit(z.id, c=X, y=0.4))
    snap_inv(h, "row 경계선")
    drop(h)


def fling_rules():
    # (가) 지시문의 약속 표를 손으로 옮긴 것: (이름, 처음 방향, others, side, tilt, from, 방향, 칸, moves, out)
    Q = {"l": ("tl", "bl"), "r": ("tr", "br"), "t": ("tl", "tr"), "b": ("bl", "br")}  # 쪽 -> (앞 칸, 뒤 칸)
    for side in "lrtb":
        d = "col" if side in "lr" else "row"
        h, z, t, ids = scene(f"fl-e{side}", d, [])
        fling_check(f"약속 표 [빈 구역 {side}]", h, z.id, t, side, 0, d, side)
        drop(h)
        front, back = Q[side]
        for tilt in (-1, 0, 1):
            h, z, t, ids = scene(f"fl-h{side}", d, [(1, side)])
            mine, theirs = (front, back) if tilt < 0 else (back, front)
            fling_check(f"약속 표 [{side} 1/2 참 · tilt {tilt} = 둘 다 1/4]", h, z.id, t, side, tilt, d, mine, {ids[1]: theirs})
            drop(h)
            h, z, t, ids = scene(f"fl-q{side}", d, [(1, front), (2, back)])
            mine, y = (front, 1) if tilt < 0 else (back, 2)
            fling_check(f"약속 표 [{side} 1/4 둘 다 참 · tilt {tilt} = {mine}와 맞바꿈, 자유 위치에서]", h, z.id, t, side, tilt, d, mine, out=ids[y])
            drop(h)
        for slot, other in ((front, back), (back, front)):
            h, z, t, ids = scene(f"fl-o{side}", d, [(1, slot)])
            fling_check(f"약속 표 [{side} 1/4 하나({slot})만 참 = 빈 {other}]", h, z.id, t, side, -1 if other == back else 1, d, other)
            drop(h)
    # (나) 값 표 전부를 API로
    cases = json.loads((CORE / "internal/supervisor/board/testdata/fling.json").read_text())
    for n, case in enumerate(cases):
        h, z, t, ids = scene(f"fl-j{n}", case["dir"], [(o["id"], o["slot"]) for o in case["others"]], case["from"])
        w = case["want"]
        fling_check(f"값 표 [{case['name']}]", h, z.id, t, case["side"], case["tilt"], w["dir"], w["slot"],
                    {ids[m["id"]]: m["slot"] for m in w["moves"]}, [ids[i] for i in w["free"]], ids[w["out"]] if w["out"] else None)
        drop(h)


def fling_out():
    # 맞바꿈으로 밀려난 카드가 갈 곳 — FL-Q14(맞바꿀 때 밀려난 카드)
    A = E.A

    def prepare(name, tw=1000, th=800, tkind="folder", tslot="bl", extra_slot=None):
        h = new_board(A, name)
        z1 = mkzone(h, 2000, 2000, 1200, 900)
        z2 = mkzone(h, 5000, 2000, tw, th)
        t = put(h, 5100, 2100, *((200, 150) if tkind == "image" else (300, 200)), kind=tkind)
        must_snap(t, z2.id, tslot)
        a = put(h, 100, 5000, 320, 210)
        must_snap(a, z1.id, "tr")
        b = put(h, 600, 5000, 330, 220)
        must_snap(b, z1.id, "br")
        e = None
        if extra_slot:
            e = put(h, 5150, 2300, 300, 200)
            must_snap(e, z2.id, extra_slot)
        return h, z1, z2, t, a, b, e

    def run(label, h, z1, z2, t, a, b, e, want_a, want_split, extra=False):
        t0, b0 = card(t), card(b)
        s, r = flingc(t, z1.id, "r", -1)
        g, ga, zz1, zz2 = card(t), card(a), getz(h, z1.id), getz(h, z2.id)
        wa = want_a(zz2, t0)
        good = (s == 200 and rect(g) == slot_rect(zz1, "tr") and g["zoneId"] == z1.id and snap_of(g) == ("tr", *(t0["snap"][k] for k in ("preW", "preH")))
                and (rect(ga), ga["zoneId"], snap_of(ga)) == wa and (rect(card(b)), card(b)["rev"]) == (rect(b0), b0["rev"])
                and near((zz2["splitX"],), (want_split,)) and [x["id"] for x in L(D(r).get("cards"))] == [t, a] and not snap_problems(h))
        chk(label, good, (s, "던진", rect(g), snap_of(g), "밀려난", rect(ga), ga["zoneId"], snap_of(ga), "기대", wa, "구역2 splitX", zz2["splitX"], snap_problems(h)[:2]), extra=extra)

    def in_zone2(slot, h_):
        return lambda z, t0: (slot_rect(z, slot), z["id"], (slot, 320, 210))

    h, z1, z2, t, a, b, e = prepare("fl-out-a")
    run("다른 구역 칸(bl)에 맞춰 둔 카드를 던짐 -> 밀려난 카드 = 그 구역 bl(pre는 자기 것)", h, z1, z2, t, a, b, e, in_zone2("bl", h), 0.5)
    drop(h)
    h, z1, z2, t, a, b, e = prepare("fl-out-b", tw=500, th=600, tkind="image", tslot="l")
    run("  그 칸이 밀려난 카드 최소보다 좁으면 그 구역 경계선을 옮겨(252/500) 맞춤", h, z1, z2, t, a, b, e, in_zone2("l", h), 252 / 500)
    drop(h)
    h, z1, z2, t, a, b, e = prepare("fl-out-c", tw=480, th=600, tkind="image", tslot="l", extra_slot="r")
    ex0 = card(e)
    def aside(z, t0):
        p = (t0["x"], t0["y"], 320, 210)
        return (p, expected_zone(p, [z]), None)
    run("  경계선을 옮겨도 안 들어가면 = 던진 카드가 있던 자리에 맞추기 전 크기(맞춤 풀림)", h, z1, z2, t, a, b, e, aside, 228 / 480)
    chk("  그 구역의 다른 맞춘 카드는 그대로", (rect(card(e)), card(e)["rev"]) == (rect(ex0), ex0["rev"]), (card(e), ex0))
    drop(h)

    # 던진 카드가 대상 구역 안의 자유 위치에서 -> 밀려난 카드는 그 자리(구역 안)
    h, z, t, ids = scene("fl-out-in", "col", [(1, "tr"), (2, "br")], tat=(2100, 2100))
    fling_check("구역 안 자유 위치에서 던짐 -> 밀려난 카드 = 그 자리 · zoneId 그대로", h, z.id, t, "r", -1, "col", "tr", out=ids[1])
    drop(h)
    # 다른 구역 칸 -> 빈 1/2: 옛 구역의 다른 카드는 그대로, pre 유지
    h = new_board(A, "fl-move")
    z1 = mkzone(h, 2000, 2000, 1200, 900)
    z2 = mkzone(h, 5000, 2000, 1000, 800)
    t = put(h, 5100, 2100, 300, 200)
    o = put(h, 5150, 2300, 320, 210)
    must_snap(t, z2.id, "l")
    must_snap(o, z2.id, "r")
    fling_check("다른 구역 칸에서 빈 1/2로 던짐 = pre 유지 · 옛 구역의 이웃 그대로", h, z1.id, t, "l", 0, "col", "l")
    drop(h)

    # (약속 밖) 방문자가 맞바꿀 때 밀려난 카드의 맞추기 전 크기가 그 자리에서 구역 밖으로 나가면
    h = new_board(A, "fl-out-v")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 100, 5000, 900, 700)
    must_snap(a, z.id, "tr")
    b = put(h, 1500, 5000, 320, 200)
    must_snap(b, z.id, "br")
    t = put(h, 2890, 2690, 300, 200)  # 구역 오른쪽 아래 구석
    before = state(h)
    s, r = flingc(t, z.id, "r", -1, c=U("C"))
    note(f"방문자 던지기의 밀려난 카드가 그 자리에서 구역 밖이 되는 경우 = {s} {D(r).get('message', '')} (저장 {'그대로' if state(h) == before else '바뀜'})")
    chk("  방문자 요청으로 카드가 구역 밖으로 나가지 않음", card(a)["zoneId"] == z.id, card(a), extra=True)
    s, r = flingc(t, z.id, "r", -1)
    chk("  같은 던지기를 주인이 하면 = 200 · 밀려난 카드는 구역 밖(맞춤 풀림)", s == 200 and card(a)["zoneId"] is None and snap_of(card(a)) is None and rect(card(a)) == (2890, 2690, 900, 700), (s, card(a)), extra=True)
    drop(h)


def fling_narrow():
    A = E.A
    h = new_board(A, "fl-narrow")
    z = mkzone(h, 2000, 2000, 500, 600, [("C", 20)])
    img = put(h, 2100, 2100, 200, 150, kind="image")
    fld = put(h, 100, 6000, 300, 200)
    must_snap(img, z.id, "r")
    fling_check("좁은 구역(500): 폴더를 l로 던짐 = 경계선 252/500(필요한 만큼) · 이웃 이미지도 다시", h, z.id, fld, "l", 0, "col", "l")
    chk("  경계선 = 252/500 · 폴더 폭 240", near((getz(h, z.id)["splitX"],), (252 / 500,)) and rect(card(fld))[2] == 240, (splits(getz(h, z.id)), rect(card(fld))))
    z2 = mkzone(h, 5000, 2000, 480, 600)
    fa = put(h, 100, 7000, 300, 200)
    fb = put(h, 600, 7000, 300, 200)
    must_snap(fa, z2.id, "r")
    deny("구역 480: 두 번째 폴더를 l로(양쪽 240이 안 들어감)", 400, h, lambda: flingc(fb, z2.id, "l"))
    z3 = mkzone(h, 8000, 2000, 600, 340)
    f1 = put(h, 100, 8000, 300, 200)
    f2 = put(h, 600, 8000, 300, 200)
    fling_check("높이 340: 폴더를 t로 = row · 가로 경계선 172/340 · 높이 160", h, z3.id, f1, "t", 0, "row", "t")
    chk("  splitY = 172/340", near((getz(h, z3.id)["splitY"],), (172 / 340,)), nsplit(getz(h, z3.id)))
    # 다시 나눔이 안 들어가면 방향까지 그대로(전부 되돌림)
    z4 = mkzone(h, 11000, 2000, 600, 320)
    g1 = put(h, 100, 9000, 300, 200)
    g2 = put(h, 600, 9000, 300, 200)
    must_snap(g1, z4.id, "l")
    deny("높이 320: 좌우 구역에 위로 던짐(위아래 160 둘 = 344 필요) = 방향·칸 그대로", 400, h, lambda: flingc(g2, z4.id, "t"))
    # 1/2이 차 있는데 1/4로 나누면 좁음
    z5 = mkzone(h, 14000, 2000, 600, 340)
    k1 = put(h, 100, 10000, 300, 200)
    k2 = put(h, 600, 10000, 300, 200)
    must_snap(k1, z5.id, "r")
    deny("높이 340: r 1/2에 던짐(1/4 둘 = 344 필요)", 400, h, lambda: flingc(k2, z5.id, "r"))
    deny("  머물러 맞추기로 방향이 바뀌어 안 들어가는 칸(t, 높이 320)도 400 · 전부 그대로", 400, h, lambda: snapc(g2, z4.id, "t"))
    snap_inv(h, "좁은 구역 던지기")
    drop(h)


def fling_stay():
    # 머물러 맞추기 — 구역과 다른 방향의 반 칸: 새 방향에 없는 칸이 있을 때만 다시 나눔
    cases = [
        ("빈 구역 t", "col", [], "t", "row", {}, []),
        ("빈 구역 b", "col", [], "b", "row", {}, []),
        ("tl·bl만 + t = 방향만", "col", ["tl", "bl"], "t", "row", {}, []),
        ("네 귀 + b = 방향만", "col", ["tl", "tr", "bl", "br"], "b", "row", {}, []),
        ("꽉 + t = 방향만(꽉 그대로)", "col", ["full"], "t", "row", {}, []),
        ("l + t = l은 b로", "col", ["l"], "t", "row", {0: "b"}, []),
        ("l + b = l은 t로", "col", ["l"], "b", "row", {0: "t"}, []),
        ("l·r + t = 아래 1/4 둘", "col", ["l", "r"], "t", "row", {0: "bl", 1: "br"}, []),
        ("l·tr·br + t = 둘만 남고 br은 풀림", "col", ["l", "tr", "br"], "t", "row", {0: "bl", 1: "br"}, [2]),
        ("r·tl + b = 위 1/4 둘", "col", ["r", "tl"], "b", "row", {0: "tr"}, []),
        ("row의 t + l = t는 r로", "row", ["t"], "l", "col", {0: "r"}, []),
        ("row의 t·b + r = 왼쪽 1/4 둘", "row", ["t", "b"], "r", "col", {0: "tl", 1: "bl"}, []),
        ("row의 tl·br + l = 방향만", "row", ["tl", "br"], "l", "col", {}, []),
        ("row 구역에 tl = 방향 그대로", "row", ["b"], "tl", "row", {}, []),
        ("row 구역에 full = 방향 그대로", "row", ["t"], "full", "row", {}, []),
        ("col 구역에 l(tl 있음) = 그대로", "col", ["tl"], "l", "col", {}, []),
    ]
    for n, (label, d0, slots, to, d1, moves, free) in enumerate(cases):
        h, z, t, ids = scene(f"fl-s{n}", d0, list(enumerate(slots)))
        stay_check(f"머물러 [{label}]", h, z.id, t, to, d1, {ids[k]: v for k, v in moves.items()}, [ids[k] for k in free])
        drop(h)
    h, z, t, ids = scene("fl-s-self", "col", [], frm="l")
    stay_check("머물러 [자기만 l로 맞춰 둔 채 t로] = row · pre 유지", h, z.id, t, "t", "row")
    drop(h)
    h, z, t, ids = scene("fl-s-v", "col", [(1, "l")], mem=[("C", 20)], tat=(2800, 2100))
    stay_check("머물러 [방문자 조작(C)의 t] = row · 주인이 맞춘 l 카드는 b로", h, z.id, t, "t", "row", {ids[1]: "b"}, c=U("C"))
    drop(h)

    # (약속 밖) 방향을 바꿨다 돌아오면 처음 방향의 경계선 값이 남아 있음
    h, z, t, ids = scene("fl-s-keep", "col", [])
    zsplit(z.id, x=0.4, yl=0.3, yr=0.6)
    snapc(t, z.id, "t")
    zsplit(z.id, y=0.45)
    snapc(t, z.id, "l")
    zz = getz(h, z.id)
    chk("col -> row -> col: x·yl·yr(0.4·0.3·0.6)와 y(0.45)가 각각 남아 있음", splits(zz) == (0.4, 0.3, 0.6) and nsplit(zz)[:2] == ("col", 0.45), (splits(zz), nsplit(zz)), extra=True)
    drop(h)


def fling_perm():
    A, B, C, D_, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "fl-perm")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20), ("D", 30)])
    z2 = mkzone(h, 4000, 2000, 1200, 900, [("C", 20)])
    z3 = mkzone(h, 6000, 2000, 1200, 900, [("B", 10)])
    ho = new_board(A, "fl-perm-other")
    zo = mkzone(ho, 2000, 2000, 800, 800)
    c1 = put(h, 2100, 2100, 300, 200)
    c3 = put(h, 6100, 2100, 300, 200)
    cout = put(h, 100, 6000, 300, 200)
    for label, want, who, cid, zid in [
        ("보기(B)가 자기 구역 카드를 던짐", 403, B, c1, z1.id),
        ("X(어느 구역에도 없음)", 404, X, c1, z1.id),
        ("조작(C)이 구역 카드를 자기가 든 다른 구역으로(카드를 구역 밖으로)", 400, C, c1, z2.id),
        ("편집(D)이 자기가 안 든 구역으로", 404, D_, c1, z2.id),
        ("조작(C)이 자기가 안 든 구역으로", 404, C, c1, z3.id),
        ("조작(C)이 없는 구역으로", 404, C, c1, 99999999),
        ("조작(C)이 구역 밖 카드를(안 보이는 카드)", 404, C, cout, z1.id),
        ("편집(D)이 구역 밖 카드를", 404, D_, cout, z1.id),
        ("조작(C)이 안 든 구역의 카드를", 404, C, c3, z1.id),
        ("보기(B)가 보기로 든 구역의 카드를", 403, B, c3, z3.id),
        ("주인이 없는 구역으로", 404, None, c1, 99999999),
        ("주인이 다른 탁자의 구역으로", 404, None, c1, zo.id),
    ]:
        deny(f"던지기 자격: {label}", want, h, lambda who=who, cid=cid, zid=zid: flingc(cid, zid, "l", c=who))
    g = guest_of(z1.id)
    deny("던지기 자격: 손님(보기)", 403, h, lambda: flingc(c1, z1.id, "l", c=g))
    deny("던지기: 없는 카드", 404, h, lambda: flingc(99999999, z1.id, "l"))
    base = {"zoneId": z1.id, "side": "l", "tilt": 0}
    for why, body, want, extra in [
        ("side 'x'", {**base, "side": "x"}, 400, False), ("side 빈 글자", {**base, "side": ""}, 400, False), ("side full", {**base, "side": "full"}, 400, False),
        ("side tl", {**base, "side": "tl"}, 400, False), ("side 대문자 L", {**base, "side": "L"}, 400, False), ("side 빠짐", {"zoneId": z1.id, "tilt": 0}, 400, False),
        ("tilt 2", {**base, "tilt": 2}, 400, False), ("tilt -2", {**base, "tilt": -2}, 400, False), ("tilt 0.5", {**base, "tilt": 0.5}, 400, False),
        ("tilt 글자", {**base, "tilt": "1"}, 400, False), ("tilt 참", {**base, "tilt": True}, 400, False), ("zoneId 글자", {**base, "zoneId": str(z1.id)}, 400, True),
        ("zoneId 빠짐", {"side": "l", "tilt": 0}, 404, True),
    ]:
        deny(f"던지기 본문: {why}", want, h, lambda body=body: A.call("POST", f"/cards/{c1}/fling", body), extra=extra)
    s, r = A.call("POST", f"/cards/{c1}/fling", {"zoneId": z1.id, "side": "l"})
    chk("tilt 빠짐 = 200(0으로)", s == 200 and snap_of(card(c1))[0] == "l", (s, r), extra=True)

    for who, k, level in ((C, "C", 20), (D_, "D", 30)):
        s, r = flingc(c1, z1.id, "r" if k == "C" else "l", c=who)
        rz = D(D(r).get("zone"))
        chk(f"자기 구역 안에서 던짐: {k} = 200 · level {level} · 응답 구역에 members 없음 · 저장 = 식",
            s == 200 and r["cards"][0]["level"] == level and rz.get("level") == level and "members" not in rz and rect(card(c1)) == slot_rect(getz(h, z1.id), "r" if k == "C" else "l"), (s, r))
    c1b = put(h, 2500, 2500, 320, 210)
    must_snap(c1b, z1.id, "r")
    fling_check("방문자(C)가 위로 던져 다시 나눔(주인이 맞춘 이웃이 아래로)", h, z1.id, c1, "t", 0, "row", "t", {c1b: "b"}, c=C)
    leak_check(h, "던지기 자격 뒤")

    # 잠금을 기다리는 사이 자격이 바뀜
    who = f"zone_id = {z1.id} AND user_id = {uid_of('C')}"
    for why, sql, want in [("구역에서 빠짐", f"DELETE FROM zone_members WHERE {who}", 404), ("보기로 낮아짐", f"UPDATE zone_members SET level = 10 WHERE {who}", 403)]:
        zput(z1.id, [("B", 10), ("C", 20)])
        before = state(h)
        waited, (s, b) = held(h, sql, lambda: flingc(c1, z1.id, "l", c=C))
        tag = "[새는 곳] " if ok(s) else ""
        chk(f"{tag}잠금을 기다리는 사이 {why} -> 던지기 = {want} · 저장 그대로", waited and s == want and state(h) == before, ("기다림", waited, s, b))
    zput(z1.id, [("B", 10), ("C", 20)])
    waited, (s, b) = held(h, "SELECT 1", lambda: flingc(c1, z1.id, "l", c=C))
    chk("대조: 잠금을 기다렸지만 자격 그대로 = 200", waited and s == 200, ("기다림", waited, s, b))
    snap_inv(h, "던지기 자격")
    drop(h)
    drop(ho)


def fling_leak():
    # 방문자의 던지기 응답에 방문자가 못 보는 카드(같이 밀린 이웃)가 담기면 안 됨
    A, C = E.A, U("C")

    def hidden_card(h, kind):
        if kind == "root":
            return root_of(h)["id"]
        return must_open(h, kind="image", instance=MAIN + "#fake0001", path="/s5/secret.png", at={"x": 100, "y": 9000})["id"]

    for kind, label in (("root", "모아 보기 카드"), ("image", "폴더 없는 이미지 카드")):
        for how, slots, side in (("1/4로 나눔", ["r"], "r"), ("다시 나눔", ["l"], "t"), ("맞바꿈", ["tr", "br"], "r")):
            h = new_board(A, f"fl-leak-{kind}")
            z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
            hid = hidden_card(h, kind)
            if how == "맞바꿈":
                must_snap(put(h, 100, 5000, 320, 200), z.id, "br")
                must_snap(hid, z.id, "tr")
            else:
                must_snap(hid, z.id, slots[0])
            t = put(h, 2100, 2100, 300, 200)
            visible = set(cards_of(C, h))
            assert hid not in visible and getc(hid, C)[0] == 404, ("전제: 방문자에게 안 보이는 카드", hid, visible)
            s, r = flingc(t, z.id, side, -1 if how == "맞바꿈" else 0, c=C)
            leaked = [{k: x.get(k) for k in ("id", "kind", "level", "instance", "path", "nodeId")} for x in L(D(r).get("cards")) if x["id"] not in visible]
            tag = "[새는 곳] " if leaked else ""
            chk(f"{tag}방문자(C)의 던지기 응답({how})에 못 보는 {label}가 없음", s == 200 and not leaked, (s, leaked))
            drop(h)


def fling_signal():
    A, C = E.A, U("C")
    h = new_board(A, "fl-sig")
    z1 = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    z2 = mkzone(h, 5000, 2000, 1200, 900, [("D", 20)])
    c = [put(h, 2050 + 20 * i, 2100, 300, 200) for i in range(4)]
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    mine = {k: f"fltab-{k}" for k in "ABC"}
    sig_check("빈 1/2로 던짐(경계선 안 옮김) = CARDS만", lambda: flingc(c[0], z1.id, "r", tab=mine["A"]), tab, h, cards="ABC", ids=[c[0]])
    sig_check("1/2이 찬 곳에 = 던진 카드 + 이웃이 한 신호", lambda: flingc(c[1], z1.id, "r"), tab, h, cards="ABC", ids=[c[0], c[1]])
    sig_check("맞바꿈 = 던진 + 밀려난이 한 신호", lambda: flingc(c[2], z1.id, "r", -1), tab, h, cards="ABC", ids=[c[0], c[2]])
    sig_check("방문자(C)의 던지기", lambda: flingc(c[3], z1.id, "l", c=C, tab=mine["C"]), tab, h, cards="ABC", ids=[c[3]])
    sig_check("같은 칸으로 다시(이미 맨 앞) = 아무 신호 없음", lambda: flingc(c[3], z1.id, "l"), tab, h, extra=True)
    sig_check("거절(400·403·404) = 아무 신호 없음", lambda: (flingc(c[3], z1.id, "x"), flingc(c[3], z1.id, "r", c=U("B")), flingc(c[3], 99999999, "r")), tab, h)
    must_snap(c[0], z1.id, "bl")  # 구역 1 = bl·br·tr + 던질 카드(l) -> 다시 나눌 때 한 장이 풀림(c0은 bl 그대로라 안 바뀜)
    res, got = sig_check("다시 나눔(풀린 카드까지) = CARDS 한 번 + ZONES", lambda: flingc(c[3], z1.id, "t", tab=mine["A"]), tab, h, cards="ABC", zones="ABC", ids=c[1:])
    changed = [x["id"] for x in res[1]["cards"]]
    chk("  전제: 던진 카드 + 바뀐 이웃 둘(하나는 칸 바뀜·하나는 풀림)", sorted(changed) == sorted(c[1:]) and sum(card(x)["snap"] is None for x in c) == 1, (changed, [snap_of(card(x)) for x in c]))
    frames = [f for k in "ABC" for f in got["ZONES:CHANGE"][k]]
    chk("  이때 ZONES:CHANGE에는 by가 없음(던진 탭도 다시 읽게)", bool(frames) and all(not f.get("by") for f in frames), frames)
    sig_check("구역 2로 던짐(구역 1에서 나감) = 두 구역 사람 + 주인", lambda: flingc(c[3], z2.id, "l"), tab, h, cards="ABCD", ids=[c[3]])
    sig_check("구역 2에 위로 던짐 = 방향만 = CARDS + ZONES(구역 2 사람 + 주인)", lambda: flingc(c[3], z2.id, "t"), tab, h, cards="AD", zones="AD", ids=[c[3]])
    sig_check("머물러 맞추기로 방향만 바뀜 = CARDS + ZONES", lambda: snapc(c[3], z2.id, "l"), tab, h, cards="AD", zones="AD", ids=[c[3]])
    # 두 구역의 나눔이 한 번에 바뀌는 맞바꿈
    h2 = new_board(A, "fl-sig2")
    y1 = mkzone(h2, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    y2 = mkzone(h2, 5000, 2000, 500, 600, [("D", 20)])
    t = put(h2, 5100, 2100, 200, 150, kind="image")
    must_snap(t, y2.id, "l")
    must_snap(put(h2, 100, 5000, 320, 210), y1.id, "tr")
    must_snap(put(h2, 600, 5000, 330, 220), y1.id, "br")
    for k in tab:
        tab[k].view(h2)
    marks = {k: x.mark() for k, x in tab.items()}
    s, r = flingc(t, y1.id, "r", -1)
    time.sleep(1.0)
    ncards = {k: len(sigs(x, marks[k], "CARDS:CHANGE", h2)) for k, x in tab.items()}
    nzones = {k: len(sigs(x, marks[k], "ZONES:CHANGE", h2)) for k, x in tab.items()}
    chk("다른 구역 칸으로 밀려나며 그 구역 경계선이 옮겨짐: CARDS 한 번씩(A·B·C·D)", s == 200 and ncards == {"A": 1, "B": 1, "C": 1, "D": 1, "X": 0}, (s, ncards))
    chk("  ZONES:CHANGE는 나눔이 바뀐 구역 사람(D)과 주인 · X는 없음", nzones["D"] >= 1 and nzones["A"] >= 1 and nzones["X"] == 0, nzones)
    note(f"위 경우 ZONES:CHANGE 횟수 = {nzones}")
    chk("[새는 곳] X의 탭은 내내 카드·구역 신호 없음", not sigs(tab["X"], 0, "CARDS:CHANGE", h) and not sigs(tab["X"], 0, "ZONES:CHANGE", h), "")
    drop(h)
    drop(h2)


def fling_row():
    # 위아래로 나눈 구역에서도 기존 약속(풀기·크기·옮기기·바꾸기·지우기)이 그대로인지
    A = E.A
    h = new_board(A, "fl-rowold")
    z = mkzone(h, 2000, 2000, 1000, 800, [("C", 20)])
    fo = put(h, 2100, 2100, 300, 200)
    im = put(h, 2300, 2100, 200, 150, kind="image")
    vd = put(h, 2300, 2400, 300, 200, kind="video")
    for cid, slot in ((fo, "t"), (im, "bl"), (vd, "br")):
        s, r = flingc(cid, z.id, {"t": "t", "bl": "b", "br": "b"}[slot], 1 if slot == "br" else 0)
        assert s == 200, ("던지기", slot, s, r)
    slots = {x: snap_of(card(x))[0] for x in (fo, im, vd)}
    chk("전제: row 구역에 t · bl · br", slots == {fo: "t", im: "bl", vd: "br"} and getz(h, z.id)["splitDir"] == "row", (slots, getz(h, z.id)["splitDir"]))
    s, r = zpatch(z.id, x=2100, y=2100)
    chk("row 구역 옮기기 = 맞춘 카드가 같은 양만큼", s == 200 and rect(card(fo)) == slot_rect(getz(h, z.id), "t") and not snap_problems(h), (s, snap_problems(h)[:3]))
    zsplit(z.id, xb=0.99)
    deny("row 구역 폭 423으로(이미지 160 + 영상 240 + 간격이 안 들어감)", 400, h, lambda: zpatch(z.id, w=423))
    s, r = zpatch(z.id, w=424)
    chk("  폭 424 = 200 · 아래 세로 경계선 172/424 · 카드 = 식", s == 200 and near((getz(h, z.id)["splitXb"],), (172 / 424,)) and not snap_problems(h), (s, nsplit(getz(h, z.id)), snap_problems(h)[:3]))
    deny("row 구역 높이 343으로(위 160 + 아래 160 + 간격)", 400, h, lambda: zpatch(z.id, h=343))
    s, r = zpatch(z.id, h=344)
    chk("  높이 344 = 200 · 가로 경계선 172/344", s == 200 and near((getz(h, z.id)["splitY"],), (172 / 344,)) and not snap_problems(h), (s, nsplit(getz(h, z.id))))
    zpatch(z.id, w=1000, h=800)
    s, r = swapc(fo, im)
    chk("row 구역의 두 카드 칸 바꾸기 = 200 · t <-> bl · 식", s == 200 and snap_of(card(fo))[0] == "bl" and snap_of(card(im))[0] == "t" and not snap_problems(h), (s, r, snap_problems(h)[:3]))
    pre = card(vd)["snap"]
    s, r = patchc(vd, x=card(vd)["x"] + 8)
    chk("row 구역의 맞춘 카드 자리 바꿈 = 맞춤 풀림 · 맞추기 전 크기", s == 200 and card(vd)["snap"] is None and rect(card(vd))[2:] == (pre["preW"], pre["preH"]), (s, card(vd)))
    s, r = movec(h, [mv(fo, 2200, 2300)])
    chk("같이 옮기기 = 맞춤 풀림", s == 200 and card(fo)["snap"] is None, (s, card(fo)))
    s, r = zdel(z.id)
    chk("row 구역 지우기 = 맞춤 풀림(DB pre 없음)", ok(s) and db_snap(im) == "||", (s, db_snap(im)))
    drop(h)


def fling_race():
    A, C = E.A, U("C")
    h = new_board(A, "fl-race")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    cards = [put(h, 2050 + 30 * i, 2050, 300, 200) for i in range(5)]
    rounds, rng = max(20, RACE_ROUNDS), RACE_RNG

    def back():
        zz = getz(h, z.id)
        for cid in cards:
            if card(cid)["zoneId"] != z.id:
                patchc(cid, x=zz["x"] + 20, y=zz["y"] + 20, w=300, h=200)

    recs, dirs = [], set()
    for r in range(rounds):
        back()
        a, b = rng.sample(cards, 2)
        sa, sb, ta, tb = rng.choice("lrtb"), rng.choice("lrtb"), rng.choice((-1, 0, 1)), rng.choice((-1, 0, 1))
        res = race([lambda: flingc(a, z.id, sa, ta), lambda: flingc(b, z.id, sb, tb, c=C)])
        dirs.add(getz(h, z.id)["splitDir"])
        zbad, over, _ = inv_bad(h)
        recs.append(dict(codes=(res[0][0], res[1][0]), dt=max(x[2] for x in res), bad=snap_problems(h) + zbad + over, what=(sa, sb, ta, tb)))
    odd = [(i, x["codes"], x["what"]) for i, x in enumerate(recs) if x["codes"][0] not in (200, 400) or x["codes"][1] not in (200, 400, 404)]
    chk(f"두 사람(주인·조작)이 같은 구역에 동시에 던짐 {rounds}판: 응답이 정해진 코드뿐(5xx 없음)", not odd, odd[:4])
    slow = max(x["dt"] for x in recs)
    chk(f"  가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(교착 없음)", slow <= SLOW, f"{slow:.2f}")
    badr = [(i, x["what"], x["bad"][:2]) for i, x in enumerate(recs) if x["bad"]]
    chk(f"  매 판 끝: 맞춘 카드의 칸이 구역 방향의 칸 · 자리 = 식 · zoneId 맞음", not badr, f"어긋난 판 {len(badr)}개 {badr[:2]}")
    both = sum(x["codes"] == (200, 200) for x in recs)
    chk("  둘 다 성공한 판이 있고 두 방향을 다 거침", both > 0 and dirs == {"col", "row"}, (both, dirs))

    recs = []
    for r in range(rounds):
        back()
        k = rng.sample(cards, 4)
        who = C if r % 2 else A
        sa, sb = rng.choice("lrtb"), rng.choice("lrtb")
        slot = rng.choice(["l", "r", "t", "b", "full", "tl", "br"])
        ratio = {n: rng.uniform(0.05, 0.95) for n in ("x", "yl", "yr", "y", "xt", "xb")}
        size = dict(w=rng.choice([520, 700, 1200]), h=rng.choice([360, 600, 900]))
        zz = getz(h, z.id)
        px, py = zz["x"] + rng.randrange(10, 200), zz["y"] + rng.randrange(10, 150)
        res = race([lambda: flingc(k[0], z.id, sa, rng.choice((-1, 0, 1))), lambda: flingc(k[1], z.id, sb, 1, c=C), lambda: snapc(k[2], z.id, slot),
                    lambda: zsplit(z.id, c=who, **ratio), lambda: zpatch(z.id, **size), lambda: patchc(k[3], x=px, y=py, w=300, h=200)])
        zbad, over, _ = inv_bad(h)
        recs.append(dict(codes=[x[0] for x in res], dt=max(x[2] for x in res), bad=snap_problems(h) + zbad + over))
    allowed = [(200, 400), (200, 400, 404), (200, 400), (200, 400), (200, 400), (200,)]
    odd = [(i, x["codes"]) for i, x in enumerate(recs) if any(c not in a for c, a in zip(x["codes"], allowed))]
    chk(f"던지기 둘 + 맞춤·경계선·구역 크기·카드 자리 {rounds}판 동시: 정해진 코드뿐", not odd, odd[:4])
    slow = max(x["dt"] for x in recs)
    chk(f"  가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초", slow <= SLOW, f"{slow:.2f}")
    badr = [(i, x["bad"][:2]) for i, x in enumerate(recs) if x["bad"]]
    chk("  매 판 끝 불변식(칸 방향·식·zoneId·겹침)", not badr, f"어긋난 판 {len(badr)}개 {badr[:2]}")
    leak_check(h, "던지기 동시 뒤")
    drop(h)

    # 두 구역을 서로 엇갈려 던짐 + 칸 바꾸기
    h = new_board(A, "fl-race2")
    z1 = mkzone(h, 2000, 2000, 1200, 900)
    z2 = mkzone(h, 5000, 2000, 1200, 900)
    cs = [put(h, 100 + 400 * i, 6000, 300, 200) for i in range(4)]
    odd, slow, bad = [], 0.0, []
    for r in range(rounds):
        for i, cid in enumerate(cs):
            flingc(cid, (z1 if i < 2 else z2).id, "r")
        res = race([lambda: flingc(cs[0], z2.id, rng.choice("lrtb")), lambda: flingc(cs[2], z1.id, rng.choice("lrtb")), lambda: swapc(cs[1], cs[3])])
        odd += [(r, i, x[0]) for i, x in enumerate(res) if x[0] not in (200, 400)]
        slow = max(slow, *(x[2] for x in res))
        zbad, over, _ = inv_bad(h)
        bad += [(r, p) for p in (snap_problems(h) + zbad + over)[:2]]
    chk(f"두 구역을 엇갈려 던짐 + 칸 바꾸기 {rounds}판: 200·400뿐 · 가장 느린 {slow:.2f}초 · 매 판 불변식", not odd and slow <= SLOW and not bad, (odd[:4], slow, bad[:3]))
    drop(h)


def fling_migration():
    # 00010까지 Down(00011도 같이) -> up. 서버가 쓰는 임시 DB는 두고 복사본에서만
    goose = shutil.which("goose") or os.path.expanduser("~/go/bin/goose")
    if not os.access(goose, os.X_OK):
        return skip("마이그레이션 00010 down·up", "goose 실행 파일 없음")
    h, z, t, ids = scene("fl-mig", "col", [(1, "tl"), (2, "br")])
    zr = mkzone(h, 4000, 2000, 1200, 900)
    a = put(h, 100, 7000, 320, 210)
    b = put(h, 600, 7000, 330, 220)
    must_snap(a, zr.id, "t")
    must_snap(b, zr.id, "b")
    zq = mkzone(h, 6000, 2000, 1200, 900)
    psql(f"UPDATE zones SET split_dir = 'row' WHERE id = {zq.id}")
    q = put(h, 100, 8000, 340, 230)
    must_snap(q, zq.id, "tr")
    keep = db_snap(ids[1])
    mig = DB + "_mig"
    psql(f"DROP DATABASE IF EXISTS {mig} WITH (FORCE)", "workspace")
    psql(f"CREATE DATABASE {mig} OWNER irony", "workspace")
    try:
        r = subprocess.run(["docker", "exec", "postgres15", "sh", "-c", f"pg_dump -U irony {DB} | psql -q -v ON_ERROR_STOP=1 -U irony -d {mig}"], capture_output=True, text=True)
        assert r.returncode == 0, ("DB 복사", r.stderr[-400:])
        cfg = {k: v.strip().strip('"') for k, v in (l.split("=", 1) for l in (CORE / "cmd/supervisor/dev.env").read_text().splitlines() if l.startswith("DB_"))}
        env = {**os.environ, "GOOSE_DRIVER": "postgres", "GOOSE_DBSTRING": f"host={cfg['DB_HOST']} port={cfg['DB_PORT']} user={cfg['DB_USER']} password={cfg['DB_PASS']} dbname={mig} sslmode=disable"}
        run = lambda *cmd: subprocess.run([goose, "-dir", str(CORE / "internal/supervisor/db/migrations"), *cmd], env=env, capture_output=True, text=True, timeout=60)
        q_ = lambda sql: psql(sql, mig)
        ver = lambda: q_("SELECT max(version_id) FROM goose_db_version WHERE is_applied")
        one = lambda cid: q_(f"SELECT COALESCE(snap_slot,''), COALESCE(pre_w::text,''), COALESCE(pre_h::text,''), w, h FROM cards WHERE id = {cid}")
        cols = lambda: q_("SELECT count(*) FROM information_schema.columns WHERE table_name = 'zones' AND column_name IN ('split_dir','split_y','split_xt','split_xb')")
        assert ver() == "11" and cols() == "4", ("전제", ver(), cols())
        r = run("down-to", "9")
        chk("마이그레이션 00010까지 down = 성공 · 버전 9 · 새 칸 넷 없음", r.returncode == 0 and ver() == "9" and cols() == "0", (r.returncode, r.stderr[-300:], ver(), cols()))
        chk("  t·b로 맞춘 카드 = 맞춤 풀림 · 맞추기 전 크기", one(a) == "|||320|210" and one(b) == "|||330|220", (one(a), one(b)))
        chk("  다른 칸(tl·br·row의 tr)은 맞춤 그대로", one(ids[1]).startswith("tl|") and one(ids[2]).startswith("br|") and one(q).startswith("tr|"), (one(ids[1]), one(ids[2]), one(q), keep))
        bad = subprocess.run(["docker", "exec", "postgres15", "psql", "-U", "irony", "-d", mig, "-c", f"UPDATE cards SET snap_slot = 't', pre_w = 1, pre_h = 1 WHERE id = {a}"], capture_output=True, text=True)
        chk("  옛 제약: snap_slot 't'는 거절", bad.returncode != 0, bad.stdout + bad.stderr)
        r = run("up")
        chk("  다시 up = 성공 · 버전 11 · 구역은 col·0.5", r.returncode == 0 and ver() == "11" and q_("SELECT DISTINCT split_dir, split_y, split_xt, split_xb FROM zones") == "col|0.5|0.5|0.5", (r.returncode, r.stderr[-300:], ver()))
        note("마이그레이션 down+up 뒤 row 구역이던 구역은 col이 되고, 남은 네 귀 카드의 저장 자리는 row 식 그대로(다음 구역 변경 때 맞춰짐 — 파일 주석과 같음)")
    finally:
        psql(f"DROP DATABASE IF EXISTS {mig} WITH (FORCE)", "workspace")
    drop(h)


def fling_proc():
    # 던지기·맞바꿈으로 터미널 카드가 구역을 드나들면 방문자의 출력 구독도 같이 바뀌는지
    ensure_worker()
    A = E.A
    h = new_board(A, "fl-proc")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    tabB, tabC = view_tab(U("B"), h), view_tab(U("C"), h)
    uid, cd = proc_run(h, E.s_tick, (2100, 2100))
    cid = cd["id"]
    must_snap(cid, z.id, "tr")
    must_snap(put(h, 100, 5000, 320, 200), z.id, "br")
    out = put(h, 7000, 2100, 300, 200)

    def got():
        time.sleep(0.6)
        mB, mC = tabB.mark(), tabC.mark()
        time.sleep(1.5)
        return len(frames_data(tabB, mB, uid)), len(frames_data(tabC, mC, uid))

    n = got()
    chk("전제: 구역에 맞춘 터미널 카드의 출력이 B·C에 옴", all(n), n)
    s, r = flingc(out, z.id, "r", -1)
    n = got()
    tag = "[새는 곳] " if any(n) else ""
    chk(f"{tag}맞바꿈으로 터미널 카드가 구역 밖으로 밀려남 -> B·C의 출력(DATA)이 끊김 · 카드 404", s == 200 and card(cid)["zoneId"] is None and not any(n) and getc(cid, U("B"))[0] == 404, (s, card(cid)["zoneId"], n))
    s, r = flingc(cid, z.id, "l")
    n = got()
    chk("터미널 카드를 구역으로 던져 넣음 -> B·C가 출력을 다시 받음", s == 200 and card(cid)["zoneId"] == z.id and all(n), (s, n))
    z2 = mkzone(h, 5000, 2000, 1200, 900)
    s, r = flingc(cid, z2.id, "l")
    n = got()
    tag = "[새는 곳] " if any(n) else ""
    chk(f"{tag}터미널 카드를 B·C가 없는 구역으로 던짐 -> 출력 끊김", s == 200 and not any(n), (s, n))
    A.call("POST", f"/processes/kill/{uid}", {"force": True}, tab=E.T["A"].tab_id)


# ============================================================ 위치 영역(FL-6a(카드의 영역 기억)) — POST /boards/:hash/cards/area
# 기준 = REF-fling-area.md "API". 영역은 브라우저에만 있으므로 key·자리·크기는 시험이 아무 값이나 준다
def areac(h, items=(), free=(), key="spotA", front=None, c=None, tab=""):
    body = {"items": list(items), "free": list(free)}
    if key is not None:
        body["key"] = key
    if front is not None:
        body["front"] = front
    return (c or E.A).call("POST", f"/boards/{h}/cards/area", body, tab=tab)


def ai(cid, x, y, w, hh, slot="l"):
    return {"id": cid, "x": x, "y": y, "w": w, "h": hh, "slot": slot}


def af(cid, x=None, y=None):
    return {"id": cid} if x is None else {"id": cid, "x": x, "y": y}


def must_area(h, items=(), free=(), **kw):
    s, b = areac(h, items, free, **kw)
    assert ok(s), ("영역 요청 실패", items, free, kw, s, b)
    return b["cards"]


def area_of(c):
    a = D(c).get("area")
    return None if a is None else (a.get("key"), a.get("slot"), a.get("preW"), a.get("preH"))


def db_area(cid):
    return psql(f"SELECT COALESCE(area_key,''), COALESCE(area_slot,''), COALESCE(area_pre_w::text,''), COALESCE(area_pre_h::text,'') FROM cards WHERE id = {cid}")


def astate(h):
    # state(h) + 영역 기억·z
    cards, zones = state(h)
    return {c["id"]: (cards[c["id"]], area_of(c), c["z"]) for c in board_of(E.A, h)["cards"]}, zones


def adeny(label, want, h, act, extra=False):
    before = astate(h)
    s, b = act()
    after = astate(h)
    tag = "[새는 곳] " if want in (401, 403, 404) and ok(s) else ""
    chk(f"{tag}{label} = {want} · 카드·구역·영역 기억 그대로", s == want and after == before, (s, b, diff(before, after)), extra=extra)


def area_problems(h):
    n = psql(f"SELECT count(*) FROM cards c JOIN boards b ON b.id = c.board_id WHERE b.hash = '{h}' AND (num_nonnulls(c.area_key, c.area_slot, c.area_pre_w, c.area_pre_h) NOT IN (0, 4) OR (c.area_key IS NOT NULL AND c.snap_slot IS NOT NULL))")
    bad = [] if n == "0" else [("DB의 영역 기억이 어긋난 행(넷이 같이 안 참 또는 snap과 같이 참)", n)]
    for c in board_of(E.A, h)["cards"]:
        if "area" not in c:
            bad.append((c["id"], "area 키 없음"))
        elif c["area"] and c["snap"]:
            bad.append((c["id"], "area·snap 같이 참", c["area"], c["snap"]))
    return bad


def area_inv(h, label):
    bad = area_problems(h) + snap_problems(h)
    zbad, over, n = inv_bad(h)
    chk(f"불변식 [{label}]: 카드 {n}장 — area 넷이 같이 차고 빔 · snap과 같이 안 참 · 맞춘 카드 = 식 · zoneId = 계산한 값", not bad and not zbad and not over, f"{bad[:3]} zoneId {zbad[:3]} 겹침 {over[:3]}")


def area_place():
    A = E.A
    h = new_board(A, "area-place")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 100, 6000, 300, 200)
    before = card(a)
    s, r = areac(h, [ai(a, 5000, 6000, 640, 480, "r")])
    got, rc = card(a), D(r).get("cards") or []
    chk("주인이 items로 놓음 = 200 · x·y·w·h = 준 값 · area = {key, slot, preW·preH = 놓기 직전 크기} · snap null",
        s == 200 and rect(got) == (5000, 6000, 640, 480) and area_of(got) == ("spotA", "r", 300, 200) and got["snap"] is None, (s, r, rect(got), area_of(got), got["snap"]))
    chk("DB의 area 네 칸이 같이 참", db_area(a) == "spotA|r|300|200", db_area(a))
    keys = ("zoneId", "rev", "z", "snap", "area")
    chk("응답 cards = 저장된 값(자리·크기·area·snap·zoneId·rev·z) · level 40 · 키 = GET /cards/:id와 같음",
        len(rc) == 1 and set(rc[0]) == set(got) and rect(rc[0]) == rect(got) and all(rc[0][k] == got[k] for k in keys) and rc[0]["level"] == 40, (rc, got))
    chk("rev +1 · 구역 밖이면 zoneId null · front를 안 주면 z 그대로", got["rev"] == before["rev"] + 1 and got["zoneId"] is None and got["z"] == before["z"], (before, got))
    for label, rc_, want in (("구역 안", (2100, 2100, 600, 400), z.id), ("정확히 절반", (1700, 2100, 600, 400), z.id), ("절반 바로 밑", (1699, 2100, 600, 400), None)):
        must_area(h, [ai(a, *rc_)])
        g = card(a)
        chk(f"zoneId = 그 자리가 덮는 구역(50% 규칙) — {label}", g["zoneId"] == want and rect(g) == rc_ and area_of(g) == ("spotA", "l", 300, 200), (g["zoneId"], rect(g), area_of(g)))
    for label, send, want in (("폴더 최소보다 작게", (50, 40), (240, 160)), ("0", (0, 0), (240, 160)), ("음수", (-100, -100), (240, 160)), ("4000 넘게", (5000, 9000), (4000, 4000))):
        s, r = areac(h, [ai(a, 100, 7000, *send, "full")])
        chk(f"크기를 {label}({send[0]}x{send[1]}) 줌 = 200 · {want[0]}x{want[1]}로 맞춰짐", s == 200 and rect(card(a))[2:] == want, (s, r, rect(card(a))))
    im = put(h, 100, 9000, 200, 150, kind="image")
    s, r = areac(h, [ai(im, 600, 9000, 10, 10, "tl")])
    chk("이미지 카드는 최소 160x120으로 맞춰짐 · pre = 200x150", s == 200 and rect(card(im)) == (600, 9000, 160, 120) and area_of(card(im)) == ("spotA", "tl", 200, 150), (s, r))
    bad = []
    for slot in sorted(set(SLOTS) | set(SLOTS_ROW)):
        s, r = areac(h, [ai(a, 3000, 7000, 400, 300, slot)])
        if s != 200 or area_of(card(a)) != ("spotA", slot, 300, 200):
            bad.append((slot, s, r))
    chk("칸 9가지(l·r·t·b·full·tl·tr·bl·br) 모두 받아 그대로 기억", not bad, bad[:3])
    s, r = areac(h, [ai(a, -1000000, 1000000, 400, 300)])
    chk("자리 범위 끝(±1,000,000) = 200", s == 200 and pos(card(a)) == (-1000000, 1000000), (s, r), extra=True)
    must_area(h, [ai(a, 3000, 7000, 400, 300)])
    area_inv(h, "영역에 놓은 뒤")


def area_pre():
    A = E.A
    h = new_board(A, "area-pre")
    z = mkzone(h, 2000, 2000, 1200, 900)
    a = put(h, 100, 6000, 320, 210)
    must_area(h, [ai(a, 5000, 6000, 640, 480, "l")])
    must_area(h, [ai(a, 5650, 6000, 640, 480, "r")])
    chk("영역 칸 -> 다른 칸(items 다시): preW·preH = 처음 것(320x210)", area_of(card(a)) == ("spotA", "r", 320, 210), area_of(card(a)))
    must_area(h, [ai(a, 100, 100, 700, 500, "tl")], key="spotB")
    chk("다른 영역(key)의 칸으로: pre = 처음 것 · key는 새 것", area_of(card(a)) == ("spotB", "tl", 320, 210), area_of(card(a)))
    r0 = card(a)
    s, r = areac(h, [ai(a, 100, 100, 700, 500, "tl")], key="spotB")
    chk("같은 key·칸·자리·크기로 다시 = 200 · rev 그대로 · 응답에는 그 카드", s == 200 and card(a)["rev"] == r0["rev"] and [c["id"] for c in D(r).get("cards") or []] == [a], (s, r, r0["rev"]))
    s, r = areac(h, [ai(a, 100, 100, 700, 500, "bl")], key="spotB")
    chk("자리 같고 칸만 다름 = 칸이 바뀜 · rev +1", s == 200 and area_of(card(a)) == ("spotB", "bl", 320, 210) and card(a)["rev"] == r0["rev"] + 1, (area_of(card(a)), card(a)["rev"]))
    s, r = areac(h, [ai(a, 100, 100, 700, 500, "bl")], key="spotC")
    chk("자리·칸 같고 key만 다름 = key가 바뀜", s == 200 and area_of(card(a)) == ("spotC", "bl", 320, 210), area_of(card(a)))

    b = put(h, 2100, 2100, 330, 220)
    c2 = put(h, 2500, 2100, 340, 230)
    must_snap(b, z.id, "l")
    must_snap(c2, z.id, "r")
    other = (rect(card(c2)), snap_of(card(c2)), card(c2)["rev"])
    s, r = areac(h, [ai(b, 5000, 100, 600, 400, "l")])
    g = card(b)
    chk("구역에 맞춘 카드를 items로 놓음 = snap 풀림 · pre = 구역 맞춤의 pre(330x220) · 자리 = 준 값",
        s == 200 and g["snap"] is None and db_snap(b) == "||" and area_of(g) == ("spotA", "l", 330, 220) and rect(g) == (5000, 100, 600, 400) and g["zoneId"] is None, (s, r, g))
    chk("  그 구역의 다른 맞춘 카드(c2)는 그대로", (rect(card(c2)), snap_of(card(c2)), card(c2)["rev"]) == other, (rect(card(c2)), snap_of(card(c2))))
    d = put(h, 2100, 2500, 300, 200)
    must_snap(d, z.id, "bl")
    s, r = areac(h, [ai(d, 2200, 2200, 400, 300, "full")])
    g = card(d)
    chk("맞춘 카드를 같은 구역 위의 영역 자리로 = snap 풀림 · zoneId = 구역 · pre = 구역의 pre(300x200)",
        s == 200 and g["snap"] is None and g["zoneId"] == z.id and rect(g) == (2200, 2200, 400, 300) and area_of(g) == ("spotA", "full", 300, 200), (s, r, g))
    area_inv(h, "놓기 전 크기 시험 뒤")


def area_free():
    A = E.A
    h = new_board(A, "area-free")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 100, 6000, 320, 210)
    b = put(h, 600, 6000, 330, 220)
    n = put(h, 1100, 6000, 340, 230)
    must_area(h, [ai(a, 5000, 6000, 640, 480), ai(b, 5700, 6000, 640, 480, "r")])
    rev = card(a)["rev"]
    s, r = areac(h, free=[af(a)])
    g = card(a)
    chk("free(x·y 없음) = 제자리에서 놓기 전 크기(320x210) · area null · DB 비움 · rev +1",
        s == 200 and rect(g) == (5000, 6000, 320, 210) and area_of(g) is None and db_area(a) == "|||" and g["rev"] == rev + 1, (s, r, rect(g), area_of(g)))
    s, r = areac(h, free=[af(b, 123, 457)])
    chk("free(x·y) = 그 자리(격자에 안 맞춤) · 놓기 전 크기 · area null", s == 200 and rect(card(b)) == (123, 457, 330, 220) and area_of(card(b)) is None, (s, r, rect(card(b))))
    before = card(n)
    s, r = areac(h, free=[af(n)])
    chk("기억 없는 카드를 free = 200 · 그대로(rev·자리·크기·z)", s == 200 and (rect(card(n)), card(n)["rev"], card(n)["z"]) == (rect(before), before["rev"], before["z"]), (s, r, card(n)))
    s, r = areac(h, free=[af(n, 5000, 5000)])
    chk("기억 없는 카드를 free(x·y) = 그대로(옮기지 않음)", s == 200 and (rect(card(n)), card(n)["rev"]) == (rect(before), before["rev"]), (s, r, rect(card(n))))
    must_area(h, [ai(a, 5000, 6000, 640, 480)])
    s, r = areac(h, free=[af(a)], key="spotZ")
    chk("free는 요청 key가 카드의 key와 달라도 뺌", s == 200 and area_of(card(a)) is None, (s, r, area_of(card(a))), extra=True)
    must_area(h, [ai(a, 2100, 2100, 600, 400)])
    s, r = areac(h, free=[af(a, 100, 100)])
    chk("free로 구역 밖으로 = zoneId null · 놓기 전 크기", s == 200 and card(a)["zoneId"] is None and rect(card(a)) == (100, 100, 320, 210), (s, card(a)))
    must_area(h, [ai(a, 100, 100, 600, 400)])
    s, r = areac(h, free=[af(a, 2100, 2100)])
    chk("free로 구역 안으로 = zoneId 구역", s == 200 and card(a)["zoneId"] == z.id and rect(card(a)) == (2100, 2100, 320, 210), (s, card(a)))
    must_area(h, [ai(a, 5000, 6000, 640, 480)])
    s, r = (A.call("POST", f"/boards/{h}/cards/area", {"key": "spotA", "free": [{"id": a, "x": 7000}]}))
    chk("free에 x만 줌(y 없음) = 제자리에서 풀림(x 무시)", s == 200 and rect(card(a)) == (5000, 6000, 320, 210) and area_of(card(a)) is None, (s, r, rect(card(a))), extra=True)
    patchc(a, w=900, h=700)
    must_area(h, [ai(a, 5000, 6000, 300, 200)])
    areac(h, free=[af(a)])
    chk("놓기 전 크기가 칸보다 커도(900x700) free = 그 크기", rect(card(a)) == (5000, 6000, 900, 700), rect(card(a)))
    area_inv(h, "빼기 뒤")


def area_release():
    A = E.A
    h = new_board(A, "area-rel")
    z = mkzone(h, 2000, 2000, 1200, 900)
    a = put(h, 100, 6000, 320, 210)

    def reset():
        must_area(h, [ai(a, 100, 6000, 320, 210)])  # 지금 크기 = pre가 되게
        patchc(a, x=100, y=6000, w=320, h=210)
        areac(h, free=[af(a)])
        patchc(a, x=100, y=6000, w=320, h=210)
        must_area(h, [ai(a, 5000, 6000, 640, 480)])
        assert area_of(card(a)) == ("spotA", "l", 320, 210) and rect(card(a)) == (5000, 6000, 640, 480), ("전제", card(a))

    for label, body, want in (
        ("PATCH {x, y}", dict(x=5100, y=6100), (5100, 6100, 320, 210)),
        ("PATCH {x}만", dict(x=5100), (5100, 6000, 320, 210)),
        ("PATCH {y}만", dict(y=6100), (5000, 6100, 320, 210)),
        ("PATCH {w, h}", dict(w=500, h=400), (5000, 6000, 500, 400)),
        ("PATCH {w}만", dict(w=500), (5000, 6000, 500, 480)),
        ("PATCH {x, y, w, h}", dict(x=5100, y=6100, w=500, h=400), (5100, 6100, 500, 400)),
        ("PATCH {x, y, w, h}에서 크기는 지금 값(자리만 다름)", dict(x=5100, y=6100, w=640, h=480), (5100, 6100, 640, 480)),
    ):
        reset()
        s, r = patchc(a, **body)
        g = card(a)
        chk(f"{label} = {'x'.join(map(str, want[2:]))} · area null · DB 비움 · 응답 = 저장",
            s == 200 and rect(g) == want and area_of(g) is None and db_area(a) == "|||" and rect(r) == want and D(r).get("area") is None, (s, rect(g), area_of(g)))

    for label, body in (("지금과 같은 x·y", dict(x=5000, y=6000)), ("지금과 같은 w·h", dict(w=640, h=480)), ("넷 다 지금 값", dict(x=5000, y=6000, w=640, h=480)),
                        ("빈 몸", {}), ("{front: true}만(이미 맨 앞)", dict(front=True))):
        reset()
        patchc(a, front=True)
        before = card(a)
        s, r = patchc(a, **body)
        g = card(a)
        chk(f"PATCH {label} = 그대로(area 유지 · 자리·크기·rev 같음)", s == 200 and area_of(g) == ("spotA", "l", 320, 210) and rect(g) == rect(before) and g["rev"] == before["rev"], (s, rect(g), area_of(g), g["rev"], before["rev"]))
    reset()
    over = put(h, 5000, 6000, 300, 200)
    before = card(a)
    s, r = patchc(a, front=True)
    g = card(a)
    chk("PATCH {front: true}(맨 앞 아님) = z만 올라감 · area 유지", s == 200 and g["z"] > card(over)["z"] and g["z"] > before["z"] and area_of(g) == ("spotA", "l", 320, 210) and rect(g) == rect(before), (before["z"], g["z"], area_of(g)))
    reset()
    s, r = A.call("PUT", f"/cards/{a}/name", {"name": "영역 카드"})
    chk("카드 이름 바꾸기 = area 유지", s == 200 and area_of(card(a)) == ("spotA", "l", 320, 210), (s, area_of(card(a))), extra=True)

    reset()
    s, r = movec(h, [mv(a, 5200, 6200)])
    g = card(a)
    rc = (D(r).get("cards") or [{}])[0]
    chk("POST /cards/move(새 자리) = 놓기 전 크기 · area null · 응답 = 저장", s == 200 and rect(g) == (5200, 6200, 320, 210) and area_of(g) is None and db_area(a) == "|||" and rect(rc) == rect(g) and rc.get("area") is None, (s, r))
    reset()
    before = card(a)
    s, r = movec(h, [mv(a, 5000, 6000)])
    g = card(a)
    chk("POST /cards/move(같은 자리) = area 유지 · 크기·rev 같음", s == 200 and area_of(g) == ("spotA", "l", 320, 210) and rect(g) == rect(before) and g["rev"] == before["rev"], (s, g))
    b = put(h, 600, 7000, 330, 220)
    c2 = put(h, 1100, 7000, 340, 230)
    d = put(h, 2100, 2100, 350, 240)
    must_snap(d, z.id, "l")
    must_area(h, [ai(b, 6000, 7000, 500, 500, "r")])
    reset()
    s, r = movec(h, [mv(a, 5300, 6300), mv(b, 6300, 7300), mv(c2, 1200, 7100), mv(d, card(d)["x"] + 16, card(d)["y"])])
    chk("여러 장 /cards/move: 영역 두 장 = 각자 놓기 전 크기 · 일반 카드 크기 그대로 · 맞춘 카드 = 맞추기 전 크기 · 모두 area·snap null",
        s == 200 and rect(card(a))[2:] == (320, 210) and rect(card(b))[2:] == (330, 220) and rect(card(c2))[2:] == (340, 230) and rect(card(d))[2:] == (350, 240)
        and all(area_of(card(i)) is None and card(i)["snap"] is None for i in (a, b, c2, d)), (s, [rect(card(i)) for i in (a, b, c2, d)]))
    patchc(a, w=500, h=400)
    must_area(h, [ai(a, 5000, 6000, 640, 480)])
    chk("풀린 뒤 다시 놓으면 pre = 풀린 뒤의 크기(500x400)", area_of(card(a)) == ("spotA", "l", 500, 400), area_of(card(a)))
    area_inv(h, "영역 표시 없이 옮긴 뒤")


def area_to_zone():
    A, C = E.A, U("C")
    h = new_board(A, "area-zone")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 100, 6000, 320, 210)

    def reset(rc=(5000, 6000, 640, 480)):
        areac(h, free=[af(a)])
        patchc(a, x=100, y=6000, w=320, h=210)
        must_area(h, [ai(a, *rc)])
        assert area_of(card(a)) == ("spotA", "l", 320, 210), ("전제", card(a))

    for label, who, act, slot in (
        ("PATCH snap(주인)", A, lambda: snapc(a, z.id, "r"), "r"),
        ("POST fling(주인)", A, lambda: flingc(a, z.id, "l"), "l"),
    ):
        reset()
        s, r = act()
        g = card(a)
        chk(f"영역 카드를 {label} = snap.preW·preH = 영역의 놓기 전 크기(320x210) · area null · DB 비움",
            s == 200 and snap_of(g) == (slot, 320, 210) and area_of(g) is None and db_area(a) == "|||" and rect(g) == slot_rect(getz(h, z.id), slot), (s, r, snap_of(g), area_of(g), db_area(a)))
        s, r = patchc(a, x=100, y=6000)
        chk(f"  거기서 끌어내면 처음 크기(320x210)", rect(card(a)) == (100, 6000, 320, 210), rect(card(a)))
    # 구역 안 영역 카드 -> 방문자의 맞춤·던지기
    for label, act, slot in (("PATCH snap(방문자 C)", lambda: snapc(a, z.id, "r", c=C), "r"), ("POST fling(방문자 C)", lambda: flingc(a, z.id, "l", c=C), "l")):
        patchc(a, x=100, y=6000)
        reset((2100, 2100, 600, 400))
        s, r = act()
        g = card(a)
        chk(f"구역 안 영역 카드를 {label} = snap pre = 320x210 · area null", s == 200 and snap_of(g) == (slot, 320, 210) and area_of(g) is None, (s, r, snap_of(g), area_of(g)))
    area_inv(h, "구역으로 간 뒤")

    h2 = new_board(A, "area-zone-swap")
    z2 = mkzone(h2, 2000, 2000, 1200, 900)
    p = put(h2, 100, 5000, 320, 200)
    q = put(h2, 600, 5000, 330, 220)
    must_snap(p, z2.id, "tr")
    must_snap(q, z2.id, "br")
    t = put(h2, 100, 8000, 340, 230)
    must_area(h2, [ai(t, 5000, 6000, 640, 480)])
    s, r = flingc(t, z2.id, "r", -1)
    g, o = card(t), card(p)
    chk("영역 카드를 던져 맞바꿈: 던진 카드 = tr · snap pre = 영역의 놓기 전 크기(340x230) · area null",
        s == 200 and snap_of(g) == ("tr", 340, 230) and area_of(g) is None, (s, r, snap_of(g), area_of(g)))
    chk("  밀려난 카드 = 던진 카드가 있던 자리 + 자기 맞추기 전 크기(320x200) · snap·area 없음", rect(o) == (5000, 6000, 320, 200) and o["snap"] is None and area_of(o) is None, (rect(o), o["snap"], area_of(o)))
    area_inv(h2, "던져 맞바꿈 뒤")


def area_multi():
    A = E.A
    h = new_board(A, "area-multi")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    mkzone(h, 5000, 2000, 1200, 900, [("D", 20)])
    ids = [put(h, 100 + 400 * i, 6000, 300, 200) for i in range(5)]
    a, b, c3, d, e = ids
    must_area(h, [ai(d, 7000, 100, 400, 300)])
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}

    res, got = sig_check("items 셋 + free + front를 한 번에", lambda: areac(h, [ai(c3, 5100, 2100, 600, 400), ai(b, 7000, 6000, 640, 480), ai(a, 2100, 2100, 600, 400)], [af(d)], front=a, tab="area-A"), tab, h, cards="ABCD")
    chk("  200 · 응답 cards = 요청한 카드 넷 · id 오름차순", res[0] == 200 and [x["id"] for x in D(res[1]).get("cards") or []] == sorted([a, b, c3, d]), res)
    seen = {k: sorted(ids_of(got["CARDS:CHANGE"][k])) for k in "ABCD"}
    chk("  주인 신호의 ids = 바뀐 넷 · 방문자 신호에는 그 구역 카드 id가 있음", seen["A"] == sorted([a, b, c3, d]) and a in seen["B"] and a in seen["C"] and c3 in seen["D"], seen)
    note(f"한 신호에 담긴 ids(받는 사람마다 같음, 못 보는 카드의 id도 들어감 — /cards/move와 같은 모양): {seen}")
    after = {i: card(i) for i in ids}
    chk("  저장: a = 구역1·c = 구역2·b = 밖 · d = 놓기 전 크기 · front한 a가 맨 앞",
        (after[a]["zoneId"], after[c3]["zoneId"] is not None, after[b]["zoneId"]) == (z.id, True, None) and rect(after[d]) == (7000, 100, 300, 200) and after[a]["z"] == max_z(h), (after[a], after[d]))

    res, _ = sig_check("바뀐 게 없는 요청(같은 items + 기억 없는 free + 이미 맨 앞)", lambda: areac(h, [ai(a, 2100, 2100, 600, 400), ai(b, 7000, 6000, 640, 480)], [af(e)], front=a), tab, h)
    chk("  200 · 응답 = 요청한 카드 셋 id 오름차순", res[0] == 200 and [x["id"] for x in D(res[1]).get("cards") or []] == sorted([a, b, e]), res)
    res, got = sig_check("같은 items + 새 items 하나 = 바뀐 것만", lambda: areac(h, [ai(a, 2100, 2100, 600, 400), ai(e, 8000, 100, 400, 300)]), tab, h, cards="ABC")
    chk("  ids = 바뀐 e만", sorted(ids_of(got["CARDS:CHANGE"]["A"])) == [e], got["CARDS:CHANGE"]["A"])
    # 요청에 든 구역 카드(a)는 안 바뀌어도 그 구역이 받는 쪽에 들어간다(board.go "이 요청이 건드린 카드가 있던 구역") -> B·C도 b의 id만 받음
    res, got = sig_check("front만 바뀜(items는 같음, 구역 밖 b를 맨 앞으로) — 안 바뀐 구역 카드 a가 같이 든 요청", lambda: areac(h, [ai(a, 2100, 2100, 600, 400), ai(b, 7000, 6000, 640, 480)], front=b), tab, h, cards="ABC", extra=True)
    chk("  b가 맨 앞 · ids = [b] · 응답 b의 z = 저장 · B는 b를 못 읽음", card(b)["z"] == max_z(h) and sorted(ids_of(got["CARDS:CHANGE"]["A"])) == [b] and getc(b, U("B"))[0] == 404, (card(b)["z"], max_z(h), got["CARDS:CHANGE"]["A"]))
    _, got = sig_check("(대조) /cards/move에 안 바뀐 구역 카드 a + 옮기는 밖 카드 b — 영역 요청과 같은 모양", lambda: movec(h, [mv(a, 2100, 2100), mv(b, 7008, 6000)]), tab, h, cards="ABC", extra=True)
    note(f"요청에 안 바뀐 구역 카드가 섞이면 그 구역 방문자도 바뀐(못 보는) 카드의 id만 담긴 CARDS:CHANGE를 받음 — /cards/move도 같음: B가 받은 ids = {sorted(ids_of(got['CARDS:CHANGE']['B']))}, 못 보는 b = {b}")
    sig_check("구역 밖 카드만 놓음 = 방문자는 신호 없음", lambda: areac(h, [ai(e, 8100, 100, 400, 300)]), tab, h, cards="A")
    sig_check("구역에서 영역 자리로 나감 = 옛 구역 사람도 받음", lambda: areac(h, [ai(a, 100, 9000, 600, 400)]), tab, h, cards="ABC")
    sig_check("거절된 영역 요청(400·403·404)", lambda: (areac(h, [ai(a, 100, 9000, 600, 400, "x")]), areac(h, [ai(a, 200, 9000, 600, 400)], c=U("C")), areac(h, [ai(999999999, 1, 1, 400, 300)])), tab, h)
    area_inv(h, "여러 장 뒤")

    h64 = new_board(A, "area-64")
    many = [must_open(h64, kind="folder", nodeId=snap_node(), at={"x": 3000 + 40 * i, "y": 8000})["id"] for i in range(64)]
    s, r = areac(h64, [ai(i, 100 + 500 * (k % 8), 100 + 400 * (k // 8), 480, 380) for k, i in enumerate(many[:32])], [af(i) for i in many[32:]])
    chk("64장(items 32 + free 32) = 200 · 응답 64장 id 오름차순", s == 200 and [x["id"] for x in D(r).get("cards") or []] == sorted(many), (s, str(r)[:200]))
    s, r = areac(h64, [ai(i, 100 + 500 * (k % 8), 100 + 400 * (k // 8), 480, 380) for k, i in enumerate(many)])
    chk("items 64장 = 200 · 모두 기억됨", s == 200 and all(c["area"] for c in board_of(A, h64)["cards"] if c["id"] in many), (s, str(r)[:200]))


def area_perm():
    A, X = E.A, U("X")
    h = new_board(A, "area-perm")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20), ("D", 30)])
    a = put(h, 2100, 2100, 300, 200)
    b = put(h, 100, 6000, 300, 200)
    h2 = new_board(A, "area-other")
    oc = put(h2, 100, 100, 300, 200)
    must_area(h, [ai(a, 2200, 2200, 400, 300)])
    guest = guest_of(z.id)
    for u in "BCD":
        adeny(f"{u}({LV[u]})가 구역 안 카드에 영역 items", 403, h, lambda u=u: areac(h, [ai(a, 2300, 2300, 400, 300)], c=U(u)))
        adeny(f"{u}({LV[u]})가 free", 403, h, lambda u=u: areac(h, free=[af(a)], c=U(u)))
    adeny("손님(링크로 들어온 보기)", 403, h, lambda: areac(h, [ai(a, 2300, 2300, 400, 300)], c=guest))
    adeny("X(탁자를 못 봄)", 404, h, lambda: areac(h, [ai(a, 2300, 2300, 400, 300)], c=X))
    adeny("로그인 안 함", 401, h, lambda: areac(h, [ai(a, 2300, 2300, 400, 300)], c=Client()), extra=True)
    s, _ = areac("nosuchboard00", [ai(a, 1, 1, 400, 300)])
    chk("없는 탁자 = 404", s == 404, s)

    good = [ai(b, 5000, 6000, 400, 300)]
    for label, key in (("빈 값", ""), ("공백 하나", " "), ("가운데 공백", "a b"), ("65자", "k" * 65), ("한글", "영역"), ("빗금", "a/b"), ("마침표", "a.b"), ("줄바꿈 끝", "abc\n"), ("key 없음", None)):
        adeny(f"key {label}", 400, h, lambda key=key: areac(h, good, key=key))
    for label, key in (("64자", "k" * 64), ("-와 _와 영숫자", "A-z_09"), ("1자", "k")):
        s, r = areac(h, good, key=key)
        chk(f"key {label} = 200 · 그대로 기억", s == 200 and area_of(card(b))[0] == key, (s, r))
    areac(h, free=[af(b, 100, 6000)])
    for label, slot in (("x", "x"), ("빈 값", ""), ("대문자 L", "L"), ("null", None)):
        adeny(f"slot {label}", 400, h, lambda slot=slot: areac(h, [ai(b, 5000, 6000, 400, 300, slot)]))
    adeny("slot 없음", 400, h, lambda: areac(h, [{"id": b, "x": 5000, "y": 6000, "w": 400, "h": 300}]))
    for k in "xywh":
        adeny(f"items에 {k} 없음", 400, h, lambda k=k: areac(h, [{kk: v for kk, v in good[0].items() if kk != k}]))
    adeny("같은 id 두 번(items 둘)", 400, h, lambda: areac(h, [good[0], ai(b, 5500, 6000, 400, 300)]))
    adeny("같은 id 두 번(free 둘)", 400, h, lambda: areac(h, free=[af(a), af(a)]))
    adeny("같은 id 두 번(items + free)", 400, h, lambda: areac(h, [ai(a, 5500, 6000, 400, 300)], [af(a)]))
    adeny("0장(items·free 빈 배열)", 400, h, lambda: areac(h))
    adeny("0장(key만)", 400, h, lambda: A.call("POST", f"/boards/{h}/cards/area", {"key": "k"}))
    fake = [b + 100000 + i for i in range(65)]
    adeny("65장(items)", 400, h, lambda: areac(h, [ai(i, 0, 0, 400, 300) for i in fake]))
    adeny("65장(items 33 + free 32)", 400, h, lambda: areac(h, [ai(i, 0, 0, 400, 300) for i in fake[:33]], [af(i) for i in fake[33:]]))
    adeny("다른 탁자의 카드(items)", 404, h, lambda: areac(h, [good[0], ai(oc, 5000, 6000, 400, 300)]))
    adeny("다른 탁자의 카드(free)", 404, h, lambda: areac(h, good, [af(oc)]))
    adeny("없는 카드", 404, h, lambda: areac(h, [ai(b + 9_000_000, 0, 0, 400, 300)]))
    adeny("front가 목록에 없음(같은 탁자의 다른 카드)", 400, h, lambda: areac(h, good, front=a))
    adeny("front가 없는 id", 400, h, lambda: areac(h, good, front=b + 9_000_000))
    g = card(oc)
    chk("다른 탁자의 카드는 자리·기억 그대로", rect(g) == (100, 100, 300, 200) and area_of(g) is None, g)
    for label, items, free in (
        ("items x = 2,000,000", [ai(b, 2_000_000, 0, 400, 300)], []),
        ("items y = -2,000,000", [ai(b, 0, -2_000_000, 400, 300)], []),
        ("free x = 2,000,000(기억 있는 카드)", [], [af(a, 2_000_000, 0)]),
        ("items x = 2^32 + 100(int32를 넘는 값)", [ai(b, 2**32 + 100, 6000, 400, 300)], []),
        ("items y = -(2^32) + 100", [ai(b, 5000, -(2**32) + 100, 400, 300)], []),
        ("free x = 2^32 + 100", [], [af(a, 2**32 + 100, 100)]),
    ):
        adeny(f"자리가 탁자 범위 밖: {label}", 400, h, lambda items=items, free=free: areac(h, items, free))
    s, r = areac(h, [ai(b, 5000, 6000, 2**32 + 500, 2**32 + 400)])
    chk("크기 = 2^32 + 500(int32를 넘는 값) = 4000으로 맞춰지거나 400", (s == 200 and rect(card(b))[2:] == (4000, 4000)) or s == 400, (s, rect(card(b))))
    areac(h, free=[af(b, 100, 6000)])
    patchc(b, w=300, h=200)
    adeny("x가 문자열", 400, h, lambda: areac(h, [{**good[0], "x": "10"}]))
    adeny("id가 문자열", 400, h, lambda: areac(h, [{**good[0], "id": "1"}]))
    adeny("x가 소수", 400, h, lambda: areac(h, [{**good[0], "x": 10.5}]), extra=True)
    adeny("앞 카드는 되고 뒤 카드의 자리가 범위 밖 = 전부 안 됨", 400, h, lambda: areac(h, [ai(a, 5000, 100, 400, 300), ai(b, 2_000_000, 0, 400, 300)]))
    must_area(h, [ai(a, 2200, 2200, 400, 300)])  # a에 기억이 있어야 free 자리를 검사함
    adeny("items는 되고 free 자리가 범위 밖 = 전부 안 됨", 400, h, lambda: areac(h, good, [af(a, 2_000_000, 0)], front=b))
    adeny("items는 되고 뒤 카드의 칸이 잘못 = 전부 안 됨", 400, h, lambda: areac(h, [ai(a, 5000, 100, 400, 300), ai(b, 5000, 6000, 400, 300, "x")]))
    area_inv(h, "자격·검증 뒤")


def area_visitor():
    A, B, C, Dd, X = E.A, U("B"), U("C"), U("D"), U("X")
    h = new_board(A, "area-visit")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    mkzone(h, 8000, 2000, 1200, 900, [("D", 20)])
    a = put(h, 100, 6000, 320, 210)
    must_area(h, [ai(a, 2100, 2100, 600, 400)])
    note(f"구역 안 영역 카드를 방문자(C)가 읽으면 area = {area_of(getc(a, C)[1])} (영역 열쇠·놓기 전 크기가 방문자에게도 실림)")
    s, r = patchc(a, c=C, x=2150, y=2150)
    chk("방문자 C(조작)가 영역 카드를 PATCH {x, y} = 놓기 전 크기(320x210) · area null · 응답 level 20",
        s == 200 and rect(card(a)) == (2150, 2150, 320, 210) and area_of(card(a)) is None and D(r).get("area") is None and D(r).get("level") == 20, (s, r, rect(card(a))))
    must_area(h, [ai(a, 2100, 2100, 600, 400)])
    s, r = movec(h, [mv(a, 2160, 2160)], c=C)
    chk("방문자 C의 /cards/move도 놓기 전 크기 · area null", s == 200 and rect(card(a)) == (2160, 2160, 320, 210) and area_of(card(a)) is None, (s, r, rect(card(a))))
    must_area(h, [ai(a, 2100, 2100, 600, 400)])
    s, r = patchc(a, c=C, w=500, h=300)
    chk("방문자 C가 영역 카드의 크기를 바꿈 = 준 크기 · area null", s == 200 and rect(card(a)) == (2100, 2100, 500, 300) and area_of(card(a)) is None, (s, r, rect(card(a))))
    must_area(h, [ai(a, 2100, 2100, 600, 400)])
    s, r = patchc(a, c=C, x=2100, y=2100)
    chk("방문자 C가 같은 자리로 = 그대로(area 유지)", s == 200 and area_of(card(a)) is not None and rect(card(a)) == (2100, 2100, 600, 400), (s, area_of(card(a))))
    adeny("B(보기)가 영역 카드를 옮김", 403, h, lambda: patchc(a, c=B, x=2150, y=2150))
    adeny("D(다른 구역)가 옮김", 404, h, lambda: patchc(a, c=Dd, x=2150, y=2150))
    adeny("X가 옮김", 404, h, lambda: patchc(a, c=X, x=2150, y=2150))

    patchc(a, x=100, y=6000, w=1000, h=800)
    must_area(h, [ai(a, 2900, 2100, 300, 400)])
    assert card(a)["zoneId"] == z.id and area_of(card(a)) == ("spotA", "l", 1000, 800), card(a)
    adeny("풀린 크기(1000x800)로 구역에 절반이 못 남는 자리 = PATCH 400", 400, h, lambda: patchc(a, c=C, x=2910, y=2100))
    adeny("  /cards/move도 400", 400, h, lambda: movec(h, [mv(a, 2910, 2100)], c=C))
    s, r = patchc(a, c=C, x=2100, y=2100)
    chk("  절반 넘게 남는 자리면 200 · 1000x800 · area null", s == 200 and rect(card(a)) == (2100, 2100, 1000, 800) and area_of(card(a)) is None, (s, r, rect(card(a))))

    # 신호·응답에 못 보는 카드가 새지 않는지
    d = snap_node()
    hidden = must_open(h, kind="folder", nodeId=d, at={"x": 100, "y": 9000})["id"]
    out = put(h, 4000, 9000, 300, 200)
    patchc(a, x=100, y=6000, w=320, h=210)
    tab = {k: view_tab(U(k), h) for k in "ABCDX"}
    res, got = sig_check("주인이 구역 밖 카드 둘을 영역에 놓음 = 방문자는 신호 없음", lambda: areac(h, [ai(hidden, 100, 9500, 600, 400), ai(out, 4000, 9500, 600, 400)]), tab, h, cards="A")
    res, got = sig_check("주인이 구역 안(a)과 밖(hidden)을 한 번에", lambda: areac(h, [ai(a, 2100, 2100, 600, 400), ai(hidden, 100, 9900, 600, 400)]), tab, h, cards="ABC", ids=[a])
    note(f"한 요청에 구역 안·밖 카드를 같이 놓았을 때 방문자 B가 받은 ids = {sorted(ids_of(got['CARDS:CHANGE']['B']))} (hidden = {hidden}) — /cards/move와 같은 모양(id만, 읽으면 404)")
    for k in "BC":
        s, vb = U(k).call("GET", f"/boards/{h}")
        ids = {c["id"] for c in D(vb).get("cards", [])}
        chk(f"[새는 곳] {k}의 탁자 읽기에 구역 밖 영역 카드가 없음 · GET = 404", a in ids and hidden not in ids and out not in ids and getc(hidden, U(k))[0] == 404, (sorted(ids), getc(hidden, U(k))[0]))
    leak_check(h, "영역에 놓은 뒤")
    sig_check("영역 free로 구역 밖으로 = 옛 구역 사람이 신호를 받음", lambda: areac(h, free=[af(a, 100, 100)]), tab, h, cards="ABC")
    chk("  뒤 B는 404", getc(a, B)[0] == 404, getc(a, B)[0])
    must_area(h, [ai(a, 100, 100, 600, 400)])
    sig_check("영역 free로 구역 안으로 = 새 구역 사람이 신호를 받음", lambda: areac(h, free=[af(a, 2100, 2100)]), tab, h, cards="ABC")
    leak_check(h, "영역에서 뺀 뒤")
    area_inv(h, "방문자 뒤")


def area_zone_push():
    A = E.A
    h = new_board(A, "area-push")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    a = put(h, 100, 6000, 320, 210)
    must_area(h, [ai(a, 2100, 2100, 600, 400)])
    s, r = zpatch(z.id, x=2200, y=2100)
    g = card(a)
    chk("구역을 옮기면 영역 카드가 같이 밀림(+200, +100) · area 유지(FL-E5(구역이 영역 카드를 밀 때))", s == 200 and rect(g) == (2300, 2200, 600, 400) and area_of(g) == ("spotA", "l", 320, 210), (s, rect(g), area_of(g)), extra=True)
    patchc(a, x=2320, y=2220)
    chk("  밀린 뒤 끌면 놓기 전 크기(320x210)", rect(card(a)) == (2320, 2220, 320, 210) and area_of(card(a)) is None, rect(card(a)), extra=True)
    patchc(a, x=100, y=6000)
    must_area(h, [ai(a, 2790, 2200, 600, 400)])
    s, r = zpatch(z.id, h=1000)
    chk("구역을 키움(카드가 안 밀림) = 자리·크기·area 그대로", s == 200 and rect(card(a)) == (2790, 2200, 600, 400) and area_of(card(a)) == ("spotA", "l", 320, 210), (s, rect(card(a)), area_of(card(a))), extra=True)
    s, r = zpatch(z.id, w=900)
    g = card(a)
    chk("구역 폭을 줄여 영역 카드가 밀려 들어감 = 크기 600x400 그대로 · 자리만 바뀜", s == 200 and rect(g)[2:] == (600, 400) and rect(g)[0] < 2790 and g["zoneId"] == z.id, (s, r, rect(g)), extra=True)
    chk("  기억(area)은 남음(FL-E5(구역이 영역 카드를 밀 때) · REF '지킬 것': UpdateCardPlace를 부를 때 남길 값을 넘길 것)", area_of(g) == ("spotA", "l", 320, 210), (area_of(g), db_area(a)))
    patchc(a, x=rect(g)[0] - 10, y=rect(g)[1])
    chk("  그 뒤 끌면 놓기 전 크기(320x210)", rect(card(a))[2:] == (320, 210), rect(card(a)))
    patchc(a, x=100, y=6000, w=320, h=210)
    must_area(h, [ai(a, 2300, 2200, 400, 300)])
    s, r = zsplit(z.id, x=0.4)
    chk("경계선 이동 = 맞추지 않은 영역 카드는 그대로", s == 200 and rect(card(a)) == (2300, 2200, 400, 300) and area_of(card(a)) is not None, (s, rect(card(a))), extra=True)
    s, r = zdel(z.id)
    chk("구역 지우기 = 영역 카드의 기억·자리 그대로 · zoneId null", ok(s) and area_of(card(a)) == ("spotA", "l", 320, 210) and rect(card(a)) == (2300, 2200, 400, 300) and card(a)["zoneId"] is None, (s, card(a)), extra=True)
    z2 = mkzone(h, 2000, 2000, 1200, 900)
    chk("영역 카드 위에 구역을 만듦 = area 그대로 · zoneId = 새 구역", area_of(card(a)) == ("spotA", "l", 320, 210) and card(a)["zoneId"] == z2.id, card(a), extra=True)
    area_inv(h, "구역이 민 뒤")


def area_proc():
    ensure_worker()
    A = E.A
    h = new_board(A, "area-proc")
    z = mkzone(h, 2000, 2000, 1200, 900, [("B", 10), ("C", 20)])
    tabB, tabC = view_tab(U("B"), h), view_tab(U("C"), h)
    uid, cd = proc_run(h, E.s_tick, (7000, 2100))
    cid, pre = cd["id"], (cd["w"], cd["h"])

    def got():
        time.sleep(0.6)
        mB, mC = tabB.mark(), tabC.mark()
        time.sleep(1.5)
        return len(frames_data(tabB, mB, uid)), len(frames_data(tabC, mC, uid))

    n = got()
    chk("전제: 구역 밖 터미널 카드의 출력은 B·C에 안 옴", not any(n), n)
    must_area(h, [ai(cid, 2100, 2100, 600, 400)])
    n = got()
    chk("터미널 카드를 구역 안 영역 자리로 = B·C가 출력(DATA)을 받음", all(n) and card(cid)["zoneId"] == z.id, n)
    must_area(h, [ai(cid, 7000, 2100, 600, 400)])
    n = got()
    chk(f"{'[새는 곳] ' if any(n) else ''}구역 밖 영역 자리로 = B·C의 출력 끊김 · 카드 404", not any(n) and getc(cid, U("B"))[0] == 404, (n, getc(cid, U("B"))[0]))
    areac(h, free=[af(cid, 2100, 2100)])
    n = got()
    chk("free로 구역 안에 = 다시 받음 · 놓기 전 크기", all(n) and rect(card(cid)) == (2100, 2100, *pre) and area_of(card(cid)) is None, (n, rect(card(cid)), pre))
    must_area(h, [ai(cid, 2100, 2100, 600, 400)])
    patchc(cid, x=7000, y=2100)
    n = got()
    chk(f"{'[새는 곳] ' if any(n) else ''}영역 카드를 PATCH {{x, y}}로 구역 밖에 = 출력 끊김", not any(n) and rect(card(cid))[2:] == pre, (n, rect(card(cid))))
    h2 = new_board(A, "area-proc2")
    uid2, cd2 = proc_run(h2, E.s_tick, (100, 100))
    cid2, pre2 = cd2["id"], (cd2["w"], cd2["h"])
    must_area(h2, [ai(cid2, 5000, 100, 900, 700)])
    s, r = A.call("DELETE", f"/boards/{h2}")
    g = card(cid2)
    chk("영역에 놓인 살아 있는 터미널 카드의 탁자를 지움 = 기본 탁자로 · 놓기 전 크기 · area null · DB 비움",
        ok(s) and rect(g)[2:] == pre2 and area_of(g) is None and db_area(cid2) == "|||", (s, r, rect(g), pre2, area_of(g)))
    for u in (uid, uid2):
        A.call("POST", f"/processes/kill/{u}", {"force": True}, tab=E.T["A"].tab_id)


def area_race():
    A, C = E.A, U("C")
    h = new_board(A, "area-race")
    z = mkzone(h, 2000, 2000, 1200, 900, [("C", 20)])
    cards = [put(h, 2050 + 30 * i, 2050, 300, 200) for i in range(5)]
    rounds, rng = max(20, RACE_ROUNDS), RACE_RNG

    def back():
        zz = getz(h, z.id)
        for cid in cards:
            if card(cid)["zoneId"] != z.id:
                areac(h, free=[af(cid)])
                patchc(cid, x=zz["x"] + 20, y=zz["y"] + 20, w=300, h=200)

    recs = []
    for r in range(rounds):
        back()
        k0, k1 = rng.sample(cards, 2)
        who = C if r % 2 else A
        zz = getz(h, z.id)
        rx, ry = zz["x"] + rng.randrange(10, 300), zz["y"] + rng.randrange(10, 200)
        side, slot = rng.choice("lrtb"), rng.choice(["l", "r", "full", "tl", "br"])
        fns = [lambda: areac(h, [ai(k0, rx, ry, 500, 400, "l"), ai(k1, rx + 40, ry + 40, 500, 400, "r")]),
               lambda: areac(h, [ai(k1, rx + 10, ry + 10, 600, 400, "t")], [af(k0)], key="spotB", front=k1),
               lambda: patchc(k0, c=who, x=rx + 20, y=ry + 30),
               lambda: movec(h, [mv(k1, rx + 40, ry + 40), mv(k0, rx + 60, ry + 60)], c=who),
               lambda: flingc(k0, z.id, side),
               lambda: snapc(k1, z.id, slot)]
        res = race(fns)
        zbad, over, _ = inv_bad(h)
        recs.append(dict(codes=[x[0] for x in res], dt=max(x[2] for x in res), bad=area_problems(h) + snap_problems(h) + zbad + over))
    allowed = [(200,), (200,), (200, 400, 404), (200, 400, 404), (200, 400), (200, 400)]
    odd = [(i, x["codes"]) for i, x in enumerate(recs) if any(c not in a for c, a in zip(x["codes"], allowed))]
    chk(f"area 둘 + PATCH + move + fling + snap을 같은 카드에 {rounds}판 동시: 정해진 코드뿐(5xx·시간 초과 없음)", not odd, odd[:4])
    slow = max(x["dt"] for x in recs)
    chk(f"  가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(교착 없음)", slow <= SLOW, f"{slow:.2f}")
    badr = [(i, x["bad"][:2]) for i, x in enumerate(recs) if x["bad"]]
    chk("  매 판 끝 불변식(area 넷 같이 · snap과 같이 안 참 · 맞춘 카드 = 식 · zoneId)", not badr, f"어긋난 판 {len(badr)}개 {badr[:2]}")
    both = {n: sum(x["codes"][i] == 200 for x in recs) for i, n in enumerate(("area1", "area2", "patch", "move", "fling", "snap"))}
    chk("  여섯 요청 모두 성공한 판이 있음(실제로 섞여 돌았음)", all(both.values()), both)
    note(f"area 동시 {rounds}판 성공 수: {both}")
    leak_check(h, "area 동시 뒤")

    # 카드 순서를 거꾸로 준 area 둘 + move + 구역 옮기기·크기
    recs = []
    for r in range(rounds):
        back()
        k0, k1, k2 = rng.sample(cards, 3)
        zz = getz(h, z.id)
        rx, ry = zz["x"] + rng.randrange(10, 200), zz["y"] + rng.randrange(10, 150)
        newx = 2000 if r % 2 else 2300
        size = rng.choice([700, 1200])
        res = race([lambda: areac(h, [ai(k0, rx, ry, 400, 300), ai(k1, rx + 20, ry + 20, 400, 300), ai(k2, rx + 40, ry + 40, 400, 300)]),
                    lambda: areac(h, [ai(k2, rx + 5, ry + 5, 400, 300, "r"), ai(k1, rx + 25, ry + 25, 400, 300, "r"), ai(k0, rx + 45, ry + 45, 400, 300, "r")]),
                    lambda: movec(h, [mv(k2, rx + 8, ry + 8), mv(k0, rx + 48, ry + 48)]),
                    lambda: zpatch(z.id, x=newx),
                    lambda: zpatch(z.id, w=size)])
        zbad, over, _ = inv_bad(h)
        recs.append(dict(codes=[x[0] for x in res], dt=max(x[2] for x in res), bad=area_problems(h) + zbad + over))
    odd = [(i, x["codes"]) for i, x in enumerate(recs) if any(c not in (200, 400) for c in x["codes"])]
    chk(f"카드 순서 거꾸로인 area 둘 + move + 구역 옮기기·크기 {rounds}판 동시: 200·400뿐", not odd, odd[:4])
    slow = max(x["dt"] for x in recs)
    chk(f"  가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(교착 없음)", slow <= SLOW, f"{slow:.2f}")
    badr = [(i, x["bad"][:2]) for i, x in enumerate(recs) if x["bad"]]
    chk("  매 판 끝 불변식", not badr, f"어긋난 판 {len(badr)}개 {badr[:2]}")


def area_migration():
    # 00011 Down 한 단계 -> up. 서버가 쓰는 임시 DB는 두고 복사본에서만
    goose = shutil.which("goose") or os.path.expanduser("~/go/bin/goose")
    if not os.access(goose, os.X_OK):
        return skip("마이그레이션 00011 down·up", "goose 실행 파일 없음")
    h = new_board(E.A, "area-mig")
    z = mkzone(h, 2000, 2000, 1200, 900)
    a = put(h, 100, 6000, 320, 210)
    must_area(h, [ai(a, 2100, 2100, 600, 400, "r")])
    s_ = put(h, 600, 6000, 330, 220)
    must_snap(s_, z.id, "l")
    snapped = (db_snap(s_), rect(card(s_)))
    with migration_copy("area") as (q_, run):
        ver = lambda: q_("SELECT max(version_id) FROM goose_db_version WHERE is_applied")
        cols = lambda: q_("SELECT count(*) FROM information_schema.columns WHERE table_name = 'cards' AND column_name IN ('area_key','area_slot','area_pre_w','area_pre_h')")
        assert ver() == "11" and cols() == "4", ("전제", ver(), cols())
        r = run("down")
        chk("마이그레이션 down 한 단계 = 성공 · 버전 10 · area 칸 넷 없음", r.returncode == 0 and ver() == "10" and cols() == "0", (r.returncode, r.stderr[-300:], ver(), cols()))
        chk("  영역에 놓았던 카드는 칸 자리·크기 그대로 · 맞춘 카드의 맞춤 그대로",
            q_(f"SELECT x, y, w, h FROM cards WHERE id = {a}") == "2100|2100|600|400" and q_(f"SELECT COALESCE(snap_slot,''), COALESCE(pre_w::text,''), COALESCE(pre_h::text,'') FROM cards WHERE id = {s_}") == snapped[0], q_(f"SELECT x, y, w, h FROM cards WHERE id = {a}"))
        r = run("up")
        chk("  다시 up = 성공 · 버전 11 · 칸 넷 · 모두 비어 있음", r.returncode == 0 and ver() == "11" and cols() == "4" and q_("SELECT count(*) FROM cards WHERE area_key IS NOT NULL OR area_slot IS NOT NULL OR area_pre_w IS NOT NULL OR area_pre_h IS NOT NULL") == "0", (r.returncode, r.stderr[-300:], ver()))
        for label, sql in (("area 넷 중 일부만", f"UPDATE cards SET area_key = 'k' WHERE id = {a}"),
                           ("snap과 area 같이", f"UPDATE cards SET area_key = 'k', area_slot = 'l', area_pre_w = 1, area_pre_h = 1 WHERE id = {s_}"),
                           ("key에 공백", f"UPDATE cards SET area_key = 'a b', area_slot = 'l', area_pre_w = 1, area_pre_h = 1 WHERE id = {a}"),
                           ("slot이 칸 이름 아님", f"UPDATE cards SET area_key = 'k', area_slot = 'x', area_pre_w = 1, area_pre_h = 1 WHERE id = {a}")):
            bad = subprocess.run(["docker", "exec", "postgres15", "psql", "-U", "irony", "-d", DB + "_area", "-c", sql], capture_output=True, text=True)
            chk(f"  DB 제약: {label}는 거절", bad.returncode != 0, bad.stdout + bad.stderr)


@contextlib.contextmanager
def migration_copy(suffix):
    # 임시 DB의 복사본을 만들어 (psql 함수, goose 실행 함수)를 줌. 끝나면 지움
    goose = shutil.which("goose") or os.path.expanduser("~/go/bin/goose")
    mig = f"{DB}_{suffix}"
    psql(f"DROP DATABASE IF EXISTS {mig} WITH (FORCE)", "workspace")
    psql(f"CREATE DATABASE {mig} OWNER irony", "workspace")
    try:
        r = subprocess.run(["docker", "exec", "postgres15", "sh", "-c", f"pg_dump -U irony {DB} | psql -q -v ON_ERROR_STOP=1 -U irony -d {mig}"], capture_output=True, text=True)
        assert r.returncode == 0, ("DB 복사", r.stderr[-400:])
        cfg = {k: v.strip().strip('"') for k, v in (l.split("=", 1) for l in (CORE / "cmd/supervisor/dev.env").read_text().splitlines() if l.startswith("DB_"))}
        env = {**os.environ, "GOOSE_DRIVER": "postgres", "GOOSE_DBSTRING": f"host={cfg['DB_HOST']} port={cfg['DB_PORT']} user={cfg['DB_USER']} password={cfg['DB_PASS']} dbname={mig} sslmode=disable"}
        run = lambda *cmd: subprocess.run([goose, "-dir", str(CORE / "internal/supervisor/db/migrations"), *cmd], env=env, capture_output=True, text=True, timeout=60)
        yield (lambda sql: psql(sql, mig)), run
    finally:
        psql(f"DROP DATABASE IF EXISTS {mig} WITH (FORCE)", "workspace")


# ============================================================ 실행
GROUPS = [
    ("api", "구역 API", [api_basic, api_limits, api_members, api_auth]),
    ("cards", "카드의 구역", [cards_zone, cards_visitor_zone]),
    ("read", "방문자의 탁자 읽기", [read_visitor]),
    ("perm", "권한 표(폴더)", [perm_nodes, perm_cards, perm_exec]),
    ("root", "공유 뿌리", [root_follow, root_history, root_levels, root_own]),
    ("open", "방문자의 열기", [open_visitor]),
    ("signal", "신호", [signal_cards, signal_zones]),
    ("name", "카드 이름", [name_visitor, name_signal]),
    ("snap", "맞춤·경계선·구역 옮기기(S5)", [snap_shape, snap_fit, snap_perm, snap_narrow, snap_release, snap_split, snap_move, snap_resize, snap_resplit, snap_overlap, snap_delete, snap_signal, snap_recheck, snap_race]),
    ("move", "같이 옮기기(작업E)", [move_owner, move_snapped, move_visitor, move_bad, move_signal, move_race]),
    ("swap", "맞춘 카드끼리 칸 바꾸기(작업N)", [swap_basic, swap_quarter, swap_split, swap_bad, swap_perm, swap_signal, swap_race]),
    ("fling", "던져 맞추기(FL)", [fling_shape, fling_rules, fling_out, fling_narrow, fling_stay, fling_perm, fling_leak, fling_signal, fling_row, fling_race, fling_migration, fling_proc]),
    ("area", "위치 영역(FL-6a)", [area_place, area_pre, area_free, area_release, area_to_zone, area_multi, area_perm, area_visitor, area_zone_push, area_proc, area_race, area_migration]),
    ("race", "동시", [race_zone_card, race_zone_zone, race_member, race_open_zone, race_member_exec]),
    ("device", "장비(worker)", [device_main, device_image]),
    ("proc", "프로세스 카드(worker)", [proc_visibility, proc_input, proc_hide, proc_kill]),
]


def a_boards():
    # 계정 A가 가진 탁자 hash 집합(실패 시 None)
    s, lst = E.A.call("GET", "/boards")
    return {x["hash"] for x in L(lst)} if ok(s) else None


def drop_new_boards(before):
    now = a_boards()
    if before is None or now is None:
        return
    for h in now - before:
        E.A.call("DELETE", f"/boards/{h}")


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
    leaks = [r for r in bad if "[새는 곳]" in r[1]]
    if leaks:
        print("\n----- [새는 곳] 실패(막혀야 하는데 되는 것) -----")
        for g, n, _, d, ex in leaks:
            print(f"[{g}] {n}\n      {d[:400]}")
    other = [r for r in bad if "[새는 곳]" not in r[1]]
    if other:
        print("\n----- 그 밖의 실패 -----")
        for g, n, _, d, ex in other:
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
    if subprocess.run(["ss", "-ltn", f"sport = :{PORT}"], capture_output=True, text=True).stdout.count("LISTEN"):
        sys.exit(f"{PORT} 사용 중")
    t0 = time.time()
    times = {}
    try:
        build("supervisor")
        E.prepare()
        E.start_supervisor()
        E.setup()
        for key, title, fns in GROUPS:
            if ONLY and key not in ONLY:
                continue
            GROUP[0] = title
            print(f"\n[{title}]", flush=True)
            g0 = time.time()
            for fn in fns:
                before = a_boards()
                try:
                    fn()
                except Exception as e:
                    tb = traceback.extract_tb(e.__traceback__)[-1]
                    chk(f"{fn.__name__} 실행 중 예외", False, f"{e!r} (줄 {tb.lineno})")
                finally:
                    drop_new_boards(before)  # 함수가 만든 탁자는 끝날 때 지움(계정 A 탁자 50개 한도)
            times[title] = time.time() - g0
            print(f"  [{title}] 끝: 계정 A 탁자 {len(a_boards() or [])}개 남음", flush=True)
        GROUP[0] = "전체"
        print("\n[전체]", flush=True)
        chk("시험 내내 서버 오류(5xx) 응답이 한 번도 없었음", not SERVER_ERRORS, SERVER_ERRORS[:5])
        print_table()
        lines = [l for l in Path(E.log).read_text(errors="replace").splitlines() if "panic" in l.lower()]
        if lines:
            print("\n----- supervisor 로그(panic 줄, 마지막 12) -----")
            print("\n".join(l[:240] for l in lines[-12:]))
        print("\n묶음별 걸린 시간: " + " · ".join(f"{k} {v:.0f}초" for k, v in times.items()))
        print(f"걸린 시간 {time.time() - t0:.0f}초")
    finally:
        E.cleanup()
        print(f"정리: 남은 프로세스 {E.leftovers()}개", flush=True)
        if BIN_DIR[0] and not os.environ.get("KEEP"):
            shutil.rmtree(BIN_DIR[0], ignore_errors=True)
    sys.exit(1 if any(r[2] == "FAIL" for r in RESULTS) else 0)


if __name__ == "__main__":
    main()
