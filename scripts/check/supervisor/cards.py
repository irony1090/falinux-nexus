#!/usr/bin/env python3
# supervisor 탁자·카드 API 확인 — 약속 문서(obsidian-vault/REF-react-rework-s1.md)대로 도는지. 임시 DB·supervisor 5051을 직접 띄워 항목별 PASS/FAIL을 낸다
# 실행: python3 scripts/check/supervisor/cards.py   (필요: docker postgres15, python websockets, go)
# 환경변수: ONLY=boards,open,place,size,go,close,signal,name,race(골라 실행) SUPERVISOR_BIN(빌드 건너뜀) KEEP=1(작업 폴더 남김) RACE_ROUNDS=30(동시 묶음의 경합 반복 수)
# 기준 = 약속 문서. 값(크기·간격·상한)은 서버 상수를 읽지 않고 이 파일에 직접 적었다. 문서에 없는 동작은 "(약속 밖)" 표시 + 끝의 NOTE로 따로 모은다
import http.cookiejar, itertools, json, os, random, re, shutil, signal, subprocess, sys, tempfile, threading, time, traceback, urllib.error, urllib.request
from pathlib import Path

from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

CORE = Path(__file__).resolve().parents[3] / "apps" / "core"
PORT = 5051
BASE = f"http://127.0.0.1:{PORT}"
API = BASE + "/api"
DB = "nexus_supervisorchk_tmp"
PW = "pw-1234-check"
UA = "supervisorchk/1.0"
MAIN = "supervisorchk-dev"
INST = MAIN + "#abcd0001"
ONLY = [s for s in os.environ.get("ONLY", "").split(",") if s]
RACE_ROUNDS = int(os.environ.get("RACE_ROUNDS", "30"))
VIEW_WAIT = 0.4  # TAB:VIEW는 응답이 없어 구독이 걸릴 시간을 둔다
SLOW = 0.9  # 경합 요청 하나가 이보다 오래 걸리면 서로 기다린 것(PostgreSQL deadlock 감지 = 1초 뒤 한쪽을 끊음)
RACE_RNG = random.Random(13)  # 경합 시작 시각을 엇갈리는 양(재현용 고정)

# ---- 약속 문서의 값 ----
GAP = 32  # 자리 간격·비켜 놓는 양
DEFAULT = {"folder": (480, 420), "device": (560, 420), "image": (480, 360), "video": (640, 400), "root": (420, 480)}
MINSIZE = {"folder": (240, 160), "device": (240, 160), "image": (160, 120), "video": (240, 160), "root": (240, 160)}
MAXSIZE = 4000
MAXCOORD = 1_000_000
HISTMAX = 20
BOARDMAX = 50
CARD_KEYS = {"id", "boardId", "kind", "parentId", "x", "y", "w", "h", "z", "rev", "zoneId", "nodeId", "processUid", "instance", "path", "state", "createdBy", "updatedAt", "name"}

RESULTS = []  # (묶음, 항목, PASS|FAIL|SKIP, 상세, 약속밖)
NOTES = []  # (묶음, 글)
SERVER_ERRORS = []  # 5xx를 받은 요청(방법, 경로, 코드, 본문 앞부분)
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


def psql(sql, db=DB):
    r = subprocess.run(["docker", "exec", "postgres15", "psql", "-U", "irony", "-d", db, "-v", "ON_ERROR_STOP=1", "-qAtF", "|", "-c", sql], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.strip()


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.uid = 0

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


class Env:
    def __init__(self):
        # 보관 프로세스 소켓 경로 제한을 피하려 짧은 /tmp 폴더를 쓴다
        self.work = tempfile.mkdtemp(prefix="supervisorchk-", dir="/tmp")
        for d in ("bin", "t", "view-cache", "update-store"):
            os.makedirs(f"{self.work}/{d}")
        self.log = f"{self.work}/supervisor.log"
        self.proc = None
        self.tabs = []
        self.A = self.B = None

    # ---- 준비·정리 ----
    def build(self):
        given = os.environ.get("SUPERVISOR_BIN")
        if given:
            self.bin = given
            return
        self.bin = f"{self.work}/bin/supervisor"
        subprocess.run(["go", "build", "-o", self.bin, "./cmd/supervisor"], cwd=CORE, check=True)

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

    def cleanup(self):
        for t in self.tabs:
            t.close()
        self.stop()
        try:
            psql(f"DROP DATABASE IF EXISTS {DB} WITH (FORCE)", "workspace")
        except Exception as e:
            print("임시 DB 삭제 실패:", e)
        if os.environ.get("KEEP"):
            print("작업 폴더 남김:", self.work)
        else:
            shutil.rmtree(self.work, ignore_errors=True)

    # ---- supervisor ----
    def http_up(self):
        try:
            urllib.request.urlopen(BASE + "/", timeout=1)
            return True
        except urllib.error.HTTPError:
            return True
        except Exception:
            return False

    def start(self):
        clean = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE")}
        clean["TMPDIR"] = f"{self.work}/t"
        log = open(self.log, "ab")
        self.proc = subprocess.Popen([self.bin, "-env", self.env_file], cwd=self.work, env=clean, stdout=log, stderr=subprocess.STDOUT)
        if not wait_until(self.http_up, 20, 0.2):
            raise RuntimeError("supervisor가 안 뜸: " + self.log_tail())

    def stop(self):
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
        c.uid = b["id"]
        return c

    def setup(self):
        self.A = self.make_user("supervisorchk-a")  # 첫 회원(관리자)
        self.B = self.make_user("supervisorchk-b")
        s, b = self.A.call("POST", "/devices", {"mainKey": MAIN})
        assert s == 200, ("장비 만들기", s, b)
        self.dev = mk_node(self.A, "FOLDER", "dev", dev=MAIN)
        self.dev_sub = mk_node(self.A, "FOLDER", "sub", parent=self.dev)  # 장비 키를 위 폴더에서 이어받음
        self.script = mk_node(self.A, "SCRIPT", "s.sh", parent=self.dev, content="#!/bin/sh\necho x\n")
        self.nf = [mk_node(self.A, "FOLDER", f"n{i:02d}") for i in range(25)]  # 이동 시험용 일반 폴더
        self.b_folder = mk_node(self.B, "FOLDER", "b-folder")
        s, b = self.B.call("POST", "/devices", {"mainKey": MAIN + "-b"})
        assert s == 200, ("B 장비 만들기", s, b)
        self.b_dev = mk_node(self.B, "FOLDER", "b-dev", dev=MAIN + "-b")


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


def root_of(c, h):
    return next(x for x in board_of(c, h)["cards"] if x["kind"] == "root")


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


def closec(i, c=None, tab=""):
    return (c or E.A).call("DELETE", f"/cards/{i}", tab=tab)


def pos(c):
    return (c["x"], c["y"])


def rect(c):
    return (c["x"], c["y"], c["w"], c["h"])


def dev_card(h, kind="device", path="", **kw):
    return must_open(h, kind=kind, nodeId=E.dev, instance=INST, path=path, **kw)


def run_threads(fns, barrier=True):
    # fns를 동시에 시작(장벽)하고 반환값 목록을 돌려준다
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
        t.join(60)
    return out


def view_tab(c, h):
    t = Tab(c)
    E.tabs.append(t)
    t.view(h)
    return t


def ids_in(t, mark, h):
    return [f for f in t.since(mark, "CARDS:CHANGE") if f.get("hash") == h]


def union_ids(frames):
    return {i for f in frames for i in (f.get("ids") or [])}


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


def count_frames(t, mark, h, cid):
    return sum(cid in (f.get("ids") or []) for f in ids_in(t, mark, h))


# ---- 자리 계산 기준 구현(약속 문서 "자리 계산"을 그대로 옮김) ----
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


# ============================================================ 탁자
def boards_basic():
    U = E.make_user(uniq("supervisorchk-u"))
    s, lst = U.call("GET", "/boards")
    chk("처음 GET /boards = 200 · 탁자 하나", s == 200 and isinstance(lst, list) and len(lst) == 1, (s, lst))
    d = lst[0] if isinstance(lst, list) and lst else {}
    chk("그 탁자 = 기본 탁자(isDefault) · hash 있음", d.get("isDefault") is True and bool(d.get("hash")), d)
    s, rb = U.call("GET", f"/boards/{d.get('hash')}")
    cards = D(rb).get("cards") or []
    chk("GET /boards/:hash = {board, cards, zones} 세 키", s == 200 and {"board", "cards", "zones"} <= set(D(rb)), (s, list(D(rb))))
    chk("zones = 빈 목록(S1은 표만)", D(rb).get("zones") == [], D(rb).get("zones"))
    roots = [c for c in cards if c.get("kind") == "root"]
    chk("카드는 모아 보기 카드(root) 한 장뿐", len(cards) == 1 and len(roots) == 1, [c.get("kind") for c in cards])
    r = roots[0] if roots else {}
    chk("모아 보기 카드: 부모 없음 · 기본 크기 420x480", r.get("parentId") is None and (r.get("w"), r.get("h")) == (420, 480), r)
    s2, lst2 = U.call("GET", "/boards")
    chk("GET /boards를 또 불러도 탁자 하나 그대로(기본 탁자를 또 만들지 않음)", s2 == 200 and len(lst2) == 1 and lst2[0]["hash"] == d.get("hash"), lst2)
    h0 = d["hash"]

    # 만들기
    s, b1 = U.call("POST", "/boards", {"name": "두번째"})
    chk("POST /boards = 2xx · 이름 · isDefault=false · hash 있음", ok(s) and D(b1).get("name") == "두번째" and D(b1).get("isDefault") is False and bool(D(b1).get("hash")), (s, b1))
    h1 = D(b1).get("hash")
    s, rb1 = U.call("GET", f"/boards/{h1}")
    cs = D(rb1).get("cards") or []
    chk("새 탁자에도 모아 보기 카드 한 장이 같이 생김", s == 200 and len(cs) == 1 and cs[0].get("kind") == "root", (s, cs))
    s, lst = U.call("GET", "/boards")
    chk("목록 = 기본 탁자, 새 탁자 순", [x["hash"] for x in lst] == [h0, h1], lst)
    s, b2 = U.call("POST", "/boards", {"name": "셋째"})
    h2 = D(b2).get("hash")

    # 이름
    s, r = U.call("PATCH", f"/boards/{h1}", {"name": "바뀐 이름"})
    chk("PATCH /boards/:hash = 2xx · 이름이 바뀜", ok(s) and D(r).get("name") == "바뀐 이름", (s, r))
    s, lst = U.call("GET", "/boards")
    chk("목록에도 바뀐 이름", {x["hash"]: x["name"] for x in lst}.get(h1) == "바뀐 이름", lst)
    chk("없는 hash 이름 바꾸기 = 404", U.call("PATCH", "/boards/nonexistent", {"name": "x"})[0] == 404)
    s, r = U.call("PATCH", f"/boards/{h1}", {"name": "x" * 65})
    chk("이름 65자 = 거절", reject(s), s, extra=True)
    s, r = U.call("PATCH", f"/boards/{h1}", {"name": "  앞뒤 공백  "})
    chk("이름 앞뒤 공백은 잘림", ok(s) and D(r).get("name") == "앞뒤 공백", (s, r), extra=True)

    # 순서
    hA = E.A.call("GET", "/boards")[1][0]["hash"]
    bad = {"빈 목록": [], "하나 빠짐": [h0, h1], "중복": [h0, h1, h1], "없는 hash": [h0, h1, "nonexistenthash"], "한 개 더": [h0, h1, h2, h2], "남의 hash": [h0, h1, hA]}
    for why, hs in bad.items():
        s, _ = U.call("POST", "/boards/order", {"hashes": hs})
        s2, lst = U.call("GET", "/boards")
        chk(f"틀린 순서 목록({why}) = 거절 · 순서 그대로", reject(s) and [x["hash"] for x in lst] == [h0, h1, h2], (s, [x["hash"] for x in lst]))
    s, _ = U.call("POST", "/boards/order", {"hashes": [h2, h1, h0]})
    s2, lst = U.call("GET", "/boards")
    chk("맞는 순서 목록 = 2xx · 목록 순서가 바뀜", ok(s) and [x["hash"] for x in lst] == [h2, h1, h0], (s, [x["hash"] for x in lst]))
    chk("순서를 바꿔도 기본 탁자는 그대로", [x["hash"] for x in lst if x["isDefault"]] == [h0], lst)

    # 지우기
    c_in = must_open(h2, c=U, kind="folder")
    root2 = root_of(U, h2)
    s, _ = U.call("DELETE", f"/boards/{h2}")
    chk("탁자 지우기 = 2xx", ok(s), s)
    chk("지운 탁자 읽기 = 404", U.call("GET", f"/boards/{h2}")[0] == 404)
    chk("지운 탁자의 카드도 사라짐(카드 GET = 404)", getc(c_in["id"], U)[0] == 404 and getc(root2["id"], U)[0] == 404)
    s, lst = U.call("GET", "/boards")
    chk("목록에서 빠짐", [x["hash"] for x in lst] == [h1, h0], [x["hash"] for x in lst])
    s, _ = U.call("DELETE", f"/boards/{h0}")
    chk("기본 탁자 지우기 = 거절", reject(s), s)
    s, rb = U.call("GET", f"/boards/{h0}")
    chk("기본 탁자와 그 모아 보기 카드는 그대로", s == 200 and any(c["kind"] == "root" for c in rb["cards"]), s)
    chk("없는 탁자 지우기 = 404", U.call("DELETE", "/boards/nonexistent")[0] == 404)


def boards_limit():
    C = E.make_user(uniq("supervisorchk-c"))
    s, lst = C.call("GET", "/boards")
    created = []
    fail = None
    for i in range(BOARDMAX - 1):
        s, b = C.call("POST", "/boards", {"name": f"b{i}"})
        if not ok(s):
            fail = (i, s, b)
            break
        created.append(b["hash"])
    s, lst = C.call("GET", "/boards")
    chk(f"탁자 {BOARDMAX}개(기본 탁자 포함)까지 만들어짐", fail is None and len(lst) == BOARDMAX, (fail, len(lst)))
    s, b = C.call("POST", "/boards", {"name": "넘침"})
    s2, lst = C.call("GET", "/boards")
    chk(f"{BOARDMAX + 1}번째 만들기 = 거절 · 목록 {BOARDMAX}개 그대로", reject(s) and len(lst) == BOARDMAX, (s, len(lst)))
    if created:
        C.call("DELETE", f"/boards/{created[-1]}")
        s, b = C.call("POST", "/boards", {"name": "다시"})
        chk("하나 지우면 다시 만들 수 있음", ok(s), (s, b))


def boards_foreign():
    A, B = E.A, E.B
    hA = new_board(A, "mine")
    cA = must_open(hA, kind="folder")
    rootA = root_of(A, hA)
    hB = B.call("GET", "/boards")[1][0]["hash"]
    chk("남의 탁자 GET = 404", B.call("GET", f"/boards/{hA}")[0] == 404)
    chk("남의 탁자 이름 바꾸기 = 404", B.call("PATCH", f"/boards/{hA}", {"name": "hack"})[0] == 404)
    chk("남의 탁자 지우기 = 404", B.call("DELETE", f"/boards/{hA}")[0] == 404)
    chk("남의 탁자에 카드 열기 = 404", openc(hA, c=B, kind="folder")[0] == 404)
    chk("남의 카드 GET = 404", getc(cA["id"], B)[0] == 404)
    chk("남의 카드 자리 바꾸기 = 404", patchc(cA["id"], c=B, x=1)[0] == 404)
    chk("남의 카드 이동 = 404", goc(cA["id"], c=B, root=True)[0] == 404)
    chk("남의 카드 닫기 = 404", closec(cA["id"], c=B)[0] == 404)
    chk("남의 모아 보기 카드 닫기도 404", closec(rootA["id"], c=B)[0] == 404)
    s, lst = B.call("GET", "/boards")
    chk("내 목록에 남의 탁자가 없음", hA not in [x["hash"] for x in lst] and hB in [x["hash"] for x in lst], lst)
    chk("없는 탁자 GET = 404", A.call("GET", "/boards/nonexistent")[0] == 404)
    s, c2 = getc(cA["id"], A)
    chk("남의 요청이 모두 막힌 뒤에도 내 카드는 그대로", s == 200 and rect(c2) == rect(cA) and c2["rev"] == cA["rev"], (s, c2))


# ============================================================ 카드 열기
def open_shape():
    A = E.A
    h = new_board(A, "open")
    cases = [
        ("folder", dict(kind="folder")),
        ("folder(nodeId)", dict(kind="folder", nodeId=E.nf[0])),
        ("device", dict(kind="device", nodeId=E.dev, instance=INST, path="")),
        ("device(하위 폴더·path)", dict(kind="device", nodeId=E.dev_sub, instance=INST, path="/home/x")),
        ("image", dict(kind="image", nodeId=E.dev, instance=INST, path="/a.png")),
        ("video", dict(kind="video", nodeId=E.dev, instance=INST, path="/a.mp4")),
    ]
    for name, body in cases:
        s, c = openc(h, **body)
        c = D(c)
        k = body["kind"]
        chk(f"{name} 열기 = 2xx · 종류 · 기본 크기 {DEFAULT[k][0]}x{DEFAULT[k][1]}", ok(s) and c.get("kind") == k and (c.get("w"), c.get("h")) == DEFAULT[k], (s, c))
        miss = CARD_KEYS - set(c)
        chk(f"{name}: 응답에 카드 JSON 키 전부", not miss, f"빠진 키 {sorted(miss)}")
        extra = set(c) - CARD_KEYS
        if extra:
            note(f"{name} 응답에 문서에 없는 키 {sorted(extra)}")
        chk(f"{name}: 새 카드의 name = null(키는 있고 값이 없음 = 자동 제목)", "name" in c and c["name"] is None, c.get("name", "<없음>"))
        exp = {"nodeId": body.get("nodeId"), "processUid": None, "instance": body.get("instance"), "path": body.get("path")}
        got = {k2: c.get(k2, "<없음>") for k2 in exp}
        chk(f"{name}: 참조 값이 그대로 · 빈 참조는 null(빼지 않음)", got == exp, got)
        chk(f"{name}: parentId·zoneId = null · createdBy = 나 · id·boardId·rev 정수", c.get("parentId", "<없음>") is None and c.get("zoneId", "<없음>") is None and c.get("createdBy") == A.uid
            and all(isinstance(c.get(k2), int) for k2 in ("id", "boardId", "x", "y", "z", "rev")), c)
        chk(f"{name}: updatedAt = 시각 글자(RFC3339)", bool(re.match(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d", str(c.get("updatedAt")))), c.get("updatedAt"))
        st = c.get("state")
        if k in ("folder", "device"):
            chk(f"{name}: 연 직후 state = 정확히 {{back: [], fwd: []}}(두 키가 늘 있음)", st == {"back": [], "fwd": []}, st)
        else:
            chk(f"{name}: 연 직후 state = 정확히 {{}}", st == {}, st)
        s2, c2 = getc(c.get("id"))
        chk(f"{name}: GET /cards/:id가 열기 응답과 같음", s2 == 200 and c2 == c, (s2, c2))
    cs = board_of(A, h)["cards"]
    ids_list = {c["id"]: c for c in cs}
    s, one = getc(cs[-1]["id"])
    chk("GET /boards/:hash의 카드 항목이 GET /cards/:id와 같음", ids_list[cs[-1]["id"]] == one, one)
    bad_state = [(c["id"], c["kind"], c["state"]) for c in cs if c["state"] != ({"back": [], "fwd": []} if c["kind"] in ("folder", "device") else {})]
    chk("GET /boards/:hash 카드 목록의 state: 폴더·장비 = {back: [], fwd: []} · 나머지(이미지·영상·모아 보기) = {}", not bad_state, bad_state[:3])
    root = next(c for c in cs if c["kind"] == "root")
    miss = CARD_KEYS - set(root)
    chk("모아 보기 카드 JSON도 키 전부", not miss, sorted(miss))
    chk("모아 보기 카드: 참조 전부 null · state = 빈 객체", all(root.get(k2, "<없음>") is None for k2 in ("nodeId", "processUid", "instance", "path", "parentId")) and root.get("state") == {}, root)
    chk("모아 보기 카드: name = null(키는 있고 값이 없음)", "name" in root and root["name"] is None, root.get("name", "<없음>"))
    s, b = openc("nonexistent", kind="folder")
    chk("없는 탁자에 열기 = 404", s == 404, s)
    s, b = A.call("POST", f"/boards/{h}/cards", {})
    chk("kind 없이 열기 = 400", s == 400, s)


def open_refs():
    A = E.A
    h = new_board(A, "refs")
    before = len(board_of(A, h)["cards"])
    rej = [
        ("folder + instance", dict(kind="folder", instance=INST)),
        ("folder + path", dict(kind="folder", path="/x")),
        ("folder + nodeId + instance + path", dict(kind="folder", nodeId=E.nf[0], instance=INST, path="")),
        ("device: nodeId 없음 + 남의 장비", dict(kind="device", instance=MAIN + "-b#abcd0001", path="")),
        ("device: nodeId 0", dict(kind="device", nodeId=0, instance=INST, path="")),
        ("device: instance 없음", dict(kind="device", nodeId=E.dev, path="")),
        ("device: instance에 # 없음", dict(kind="device", nodeId=E.dev, instance="nohash", path="")),
        ("device: path 없음(null)", dict(kind="device", nodeId=E.dev, instance=INST, path=None)),
        ("device: path 키 빠짐", dict(kind="device", nodeId=E.dev, instance=INST)),
        ("device: 참조 전부 없음", dict(kind="device")),
        ("image: nodeId 없음 + 남의 장비", dict(kind="image", instance=MAIN + "-b#abcd0001", path="/a.png")),
        ("image: nodeId 0", dict(kind="image", nodeId=0, instance=INST, path="/a.png")),
        ("image: instance 없음", dict(kind="image", nodeId=E.dev, path="/a.png")),
        ("image: instance에 # 없음", dict(kind="image", nodeId=E.dev, instance="nohash", path="/a.png")),
        ("image: path 없음", dict(kind="image", nodeId=E.dev, instance=INST)),
        ("image: path가 빈 문자열(파일이 아님)", dict(kind="image", nodeId=E.dev, instance=INST, path="")),
        ("video: nodeId 없음 + 남의 장비", dict(kind="video", instance=MAIN + "-b#abcd0001", path="/a.mp4")),
        ("video: nodeId 0", dict(kind="video", nodeId=0, instance=INST, path="/a.mp4")),
        ("video: instance 없음", dict(kind="video", nodeId=E.dev, path="/a.mp4")),
        ("video: instance에 # 없음", dict(kind="video", nodeId=E.dev, instance="nohash", path="/a.mp4")),
        ("video: path 없음", dict(kind="video", nodeId=E.dev, instance=INST)),
        ("video: path가 빈 문자열(파일이 아님)", dict(kind="video", nodeId=E.dev, instance=INST, path="")),
        ("terminal 직접 열기", dict(kind="terminal")),
        ("terminal + processUid", dict(kind="terminal", processUid="abc")),
        ("root 직접 열기", dict(kind="root")),
        ("알 수 없는 종류", dict(kind="xyz")),
        ("종류가 빈 글자", dict(kind="")),
    ]
    for why, body in rej:
        s, b = openc(h, **body)
        chk(f"참조·종류 검사: {why} = 거절", reject(s), (s, b))
    chk("거절된 열기는 카드를 만들지 않음", len(board_of(A, h)["cards"]) == before, len(board_of(A, h)["cards"]))
    hb = new_board(E.B, "refs-b")
    for kind, path in (("device", ""), ("image", "/a.png"), ("video", "/a.mp4")):
        # 폴더 없는 카드(nodeId 없음) = 장비 주인만(REF-root-devices.md)
        s, b = openc(h, kind=kind, instance=INST, path=path)
        chk(f"{kind}: nodeId 없음 + 주인의 장비 = 열림(201, nodeId = null)", s == 201 and D(b).get("nodeId") is None and D(b).get("instance") == INST, (s, b))
        s, b = openc(hb, c=E.B, kind=kind, instance=INST, path=path)
        chk(f"{kind}: nodeId 없음 + 다른 회원이 남의 장비 = 404", s == 404, (s, b))
    skip("process를 담지 않는 종류에 processUid가 차 있으면 거절", "열기 본문에 processUid 칸이 없어 API로 만들 수 없는 조합(terminal 카드 = S2 이후)")


def open_nodes():
    A, B = E.A, E.B
    h = new_board(A, "nodes")
    before = len(board_of(A, h)["cards"])
    ghost = 2_000_000_000
    cases = [
        ("folder + 남의 폴더", dict(kind="folder", nodeId=E.b_folder)),
        ("folder + 없는 노드", dict(kind="folder", nodeId=ghost)),
        ("folder + 스크립트 노드", dict(kind="folder", nodeId=E.script)),
        ("device + 남의 폴더(내 장비 이름)", dict(kind="device", nodeId=E.b_dev, instance=INST, path="")),
        ("device + 없는 노드", dict(kind="device", nodeId=ghost, instance=INST, path="")),
        ("device + 스크립트 노드", dict(kind="device", nodeId=E.script, instance=INST, path="")),
        ("device + 장비가 안 묶인 폴더", dict(kind="device", nodeId=E.nf[0], instance=INST, path="")),
        ("image + 남의 폴더", dict(kind="image", nodeId=E.b_dev, instance=INST, path="/a.png")),
        ("image + 없는 노드", dict(kind="image", nodeId=ghost, instance=INST, path="/a.png")),
        ("video + 남의 폴더", dict(kind="video", nodeId=E.b_dev, instance=INST, path="/a.mp4")),
        ("video + 스크립트 노드", dict(kind="video", nodeId=E.script, instance=INST, path="/a.mp4")),
    ]
    codes = {}
    for why, body in cases:
        s, b = openc(h, **body)
        codes[why] = s
        chk(f"{why} = 거절", reject(s), (s, b))
    chk("거절된 열기는 카드를 만들지 않음", len(board_of(A, h)["cards"]) == before)
    chk("남의 폴더와 없는 폴더가 같은 응답 코드(남의 노드 존재를 안 알림)", codes["folder + 남의 폴더"] == codes["folder + 없는 노드"], codes, extra=True)
    # 반대로 B가 자기 탁자에 A의 노드를 열기 = 거절(재공유 막음)
    hb = new_board(B, "b-nodes")
    s, b = openc(hb, c=B, kind="folder", nodeId=E.nf[0])
    chk("남의 탁자가 아니어도 내 탁자에 남의 폴더 카드 열기 = 거절", reject(s), (s, b))
    s, b = openc(hb, c=B, kind="device", nodeId=E.dev, instance=INST, path="")
    chk("내 탁자에 남의 장비 폴더 카드 열기 = 거절", reject(s), (s, b))
    s, b = openc(h, kind="device", nodeId=E.dev, instance="other-main#x", path="")
    chk("instance의 장비 이름이 그 폴더의 장비와 다르면 거절", reject(s), (s, b), extra=True)
    s, b = openc(h, kind="device", nodeId=E.dev, instance=INST, path="a" * 5000)
    chk("path 4096자 넘으면 거절", reject(s), s, extra=True)
    s, b = openc(h, kind="folder", nodeId=E.nf[1])
    chk("전제 확인: 내 폴더·내 노드는 열림", ok(s), (s, b))


# ============================================================ 자리 계산
def place_dirs():
    A = E.A
    h = new_board(A, "place")
    P = must_open(h, kind="folder", at={"x": 5000, "y": 5000})
    chk("at만 줌 = 그 자리 (5000,5000)", pos(P) == (5000, 5000), pos(P))
    # 부모 (5000,5000) 480x420, 새 카드 480x420, 간격 32
    steps = [("오른쪽", (5512, 5000)), ("아래", (5000, 5452)), ("왼쪽", (4488, 5000)), ("위", (5000, 4548)),
             ("네 곳이 참 -> 계단 1(+32,+32)", (5544, 5032)), ("계단 2", (5576, 5064)), ("계단 3", (5608, 5096))]
    zs = [P["z"]]
    for name, exp in steps:
        s, c = openc(h, kind="folder", parentId=P["id"])
        c = D(c)
        chk(f"부모 주변: {name} = {exp}", ok(s) and pos(c) == exp and c.get("parentId") == P["id"], (s, pos(c) if c else c))
        zs.append(c.get("z", 0))
    chk("z가 열 때마다 커짐", all(a < b for a, b in zip(zs, zs[1:])), zs)

    # 새 카드 크기가 후보 좌표에 반영됨(영상 640x400): 오른쪽·아래·왼쪽(-32-640)·위(-32-400)
    P2 = must_open(h, kind="folder", at={"x": 30000, "y": 30000})
    for name, exp in [("오른쪽", (30512, 30000)), ("아래", (30000, 30452)), ("왼쪽", (29328, 30000)), ("위", (30000, 29568))]:
        c = must_open(h, kind="video", nodeId=E.dev, instance=INST, path="/v.mp4", parentId=P2["id"])
        chk(f"영상(640x400) 카드를 부모 {name}에 = {exp}", pos(c) == exp, pos(c))

    # 닿기만 하면 겹침이 아님 / 1px 겹치면 겹침
    P3 = must_open(h, kind="folder", at={"x": 9000, "y": 9000})  # 오른쪽 후보 = (9512, 9000) ~ 9992
    must_open(h, kind="folder", at={"x": 9992, "y": 9000})  # 후보와 딱 닿는 카드
    c = must_open(h, kind="folder", parentId=P3["id"])
    chk("후보 자리에 딱 닿기만 하는 카드가 있어도 오른쪽을 씀", pos(c) == (9512, 9000), pos(c))
    P4 = must_open(h, kind="folder", at={"x": 20000, "y": 20000})  # 오른쪽 후보 = (20512, 20000) ~ 20992
    must_open(h, kind="folder", at={"x": 20991, "y": 20000})  # 1px 겹침
    c = must_open(h, kind="folder", parentId=P4["id"])
    chk("후보와 1px이라도 겹치면 건너뛰고 아래 = (20000,20452)", pos(c) == (20000, 20452), pos(c))

    # 부모가 닫힌 뒤 그 id로 열기 / 못 여는 종류 / 모아 보기 카드를 부모로
    h3 = new_board(A, "parent-closed")
    X = must_open(h3, kind="folder")
    chk("부모·at 없이 열기 = 모아 보기 카드 오른쪽 (452,0)", pos(X) == (452, 0) and X["parentId"] is None, (pos(X), X["parentId"]))
    closec(X["id"])
    s, Y = openc(h3, kind="folder", parentId=X["id"])
    Y = D(Y)
    chk("닫힌 부모 id로 열기 = 2xx · 부모 null · 모아 보기 카드 주변 (452,0)", ok(s) and Y.get("parentId") is None and pos(Y) == (452, 0), (s, Y))
    root = root_of(A, h3)
    s, Z = openc(h3, kind="folder", parentId=root["id"])
    chk("모아 보기 카드를 부모로 열 수 있음(자식 가능 종류)", ok(s) and D(Z).get("parentId") == root["id"], (s, Z))

    h4 = new_board(A, "no-child")
    img = dev_card(h4, kind="image", path="/a.png")
    vid = dev_card(h4, kind="video", path="/a.mp4")
    n0 = len(board_of(A, h4)["cards"])
    for nm, par in (("image", img), ("video", vid)):
        s, b = openc(h4, kind="folder", parentId=par["id"])
        chk(f"{nm} 카드를 부모로 열기 = 거절", reject(s), (s, b))
    chk("거절된 열기는 카드를 만들지 않음", len(board_of(A, h4)["cards"]) == n0)
    dv = dev_card(h4, kind="device")
    s, b = openc(h4, kind="folder", parentId=dv["id"])
    chk("device 카드는 부모가 될 수 있음", ok(s) and D(b).get("parentId") == dv["id"], (s, b))
    # 다른 탁자의 카드를 부모로
    oth = must_open(h3, kind="folder")
    s, b = openc(h4, kind="folder", parentId=oth["id"])
    chk("같은 계정의 다른 탁자 카드를 부모로 주면 부모 없이 놓임", ok(s) and D(b).get("parentId") is None, (s, b), extra=True)
    hb = new_board(E.B, "b-parent")
    bc = must_open(hb, c=E.B, kind="folder")
    s, b = openc(h4, kind="folder", parentId=bc["id"])
    chk("남의 탁자 카드를 부모로 주면 부모 없이 놓임(남의 카드 존재를 안 알림)", ok(s) and D(b).get("parentId") is None, (s, b), extra=True)


def place_at():
    A = E.A
    h = new_board(A, "place-at")
    c = must_open(h, kind="folder", at={"x": 700, "y": 900})
    chk("at 지정 = 그 자리 (700,900)", pos(c) == (700, 900), pos(c))
    c = must_open(h, kind="folder", at={"x": -5000, "y": -7000})
    chk("at 음수 좌표 = 그대로 (-5000,-7000)", pos(c) == (-5000, -7000), pos(c))
    P = must_open(h, kind="folder", at={"x": 100000, "y": 100000})
    c = must_open(h, kind="folder", parentId=P["id"], at={"x": 20000, "y": 20000})
    chk("at과 parentId를 같이 주면 at이 먼저 · parentId는 저장", pos(c) == (20000, 20000) and c["parentId"] == P["id"], (pos(c), c["parentId"]))
    # at이 카드를 70% 이상 덮으면 (+32,+32) 계단
    exp = [(3000, 3000), (3032, 3032), (3064, 3064), (3096, 3096)]
    got = [pos(must_open(h, kind="folder", at={"x": 3000, "y": 3000})) for _ in exp]
    chk("같은 at을 계속 주면 (+32,+32) 계단: (3000,3000)(3032,3032)(3064,3064)(3096,3096)", got == exp, got)
    # 70% 경계: 480x420 카드 위에서 dx=140이면 70.8% 덮음 -> 비킴 / dx=150이면 68.75% -> 그대로
    must_open(h, kind="folder", at={"x": 60000, "y": 60000})
    c = must_open(h, kind="folder", at={"x": 60140, "y": 60000})
    chk("at이 카드 넓이의 70.8%를 덮음 -> (+32,+32)로 비킴 (60032,60032)", pos(c) == (60032, 60032), pos(c))
    must_open(h, kind="folder", at={"x": 80000, "y": 80000})
    c = must_open(h, kind="folder", at={"x": 80150, "y": 80000})
    chk("at이 카드 넓이의 68.75%만 덮음 -> 그대로 (80150,80000)", pos(c) == (80150, 80000), pos(c))
    for nm, body in (("x 1000001", {"x": MAXCOORD + 1, "y": 0}), ("y -1000001", {"x": 0, "y": -MAXCOORD - 1}), ("x 정수 범위 밖", {"x": 99999999999, "y": 0})):
        s, b = openc(h, kind="folder", at=body)
        chk(f"at 범위 밖({nm}) = 400", s == 400, (s, b))
    c = must_open(h, kind="folder", at={"x": MAXCOORD, "y": -MAXCOORD})
    chk("at 범위 끝(±1,000,000) = 허용", pos(c) == (MAXCOORD, -MAXCOORD), pos(c))

    # 부모 없음 = 모아 보기 카드(0,0,420x480) 주변
    h2 = new_board(A, "place-root")
    exp = [("오른쪽", (452, 0)), ("아래", (0, 512)), ("왼쪽", (-512, 0)), ("위", (0, -452)), ("계단 1", (484, 32)), ("계단 2", (516, 64))]
    for nm, e in exp:
        c = must_open(h2, kind="folder")
        chk(f"부모·at 없음: 모아 보기 카드 {nm} = {e}", pos(c) == e and c["parentId"] is None, (pos(c), c["parentId"]))
    c = must_open(h2, kind="folder")
    root = root_of(A, h2)
    zmax = max(x["z"] for x in cards_of(A, h2).values())
    chk("z = 그 탁자 최대 + 1", c["z"] == zmax, (c["z"], zmax))
    chk("모아 보기 카드를 옮겨도 그 새 자리를 기준으로 삼음", patchc(root["id"], x=7000, y=7000)[0] == 200 and pos(must_open(h2, kind="folder")) == (7452, 7000), "")


def place_random():
    A = E.A
    h = new_board(A, "rand")
    rng = random.Random(7)
    bad, first = 0, None
    for i in range(30):
        cs = cards_of(A, h)
        others = [rect(c) for c in cs.values()]
        root = next(c for c in cs.values() if c["kind"] == "root")
        k = rng.choice(["folder", "device", "image", "video"])
        body = {"kind": k}
        if k == "device":
            body.update(nodeId=E.dev, instance=INST, path="")
        if k in ("image", "video"):
            body.update(nodeId=E.dev, instance=INST, path="/f.bin")
        par = None
        if rng.random() < 0.7:
            par = rng.choice([c for c in cs.values() if c["kind"] in ("folder", "device", "root")])
            body["parentId"] = par["id"]
        at = None
        if rng.random() < 0.3:
            at = (rng.randrange(0, 3000), rng.randrange(0, 3000))
            body["at"] = {"x": at[0], "y": at[1]}
        exp = ref_place(DEFAULT[k], rect(par) if par else rect(root), at, others)
        s, c = openc(h, **body)
        got = pos(c) if ok(s) else None
        if not (ok(s) and got == exp and c["z"] == max(x["z"] for x in cs.values()) + 1):
            bad += 1
            first = first or (i, k, par and par["id"], at, exp, got, s)
    chk("무작위 30번 열기(부모·at 섞음): 자리·z가 문서 규칙 계산과 같음", bad == 0, f"어긋남 {bad}번, 첫 번째 (회차,종류,부모,at,기대,실제,상태) = {first}")


# ============================================================ 자리·크기
def size_basic():
    A = E.A
    h = new_board(A, "size")
    cards = {"folder": must_open(h, kind="folder", at={"x": 0, "y": 100000}),
             "device": dev_card(h, at={"x": 10000, "y": 100000}),
             "image": dev_card(h, kind="image", path="/a.png", at={"x": 20000, "y": 100000}),
             "video": dev_card(h, kind="video", path="/a.mp4", at={"x": 30000, "y": 100000}),
             "root": root_of(A, h)}
    for k, c in cards.items():
        mw, mh = MINSIZE[k]
        s, r = patchc(c["id"], w=1, h=1)
        chk(f"{k}: 크기 1x1 -> 종류 최소 {mw}x{mh}로 맞춰 저장(거절 아님)", ok(s) and (D(r).get("w"), D(r).get("h")) == (mw, mh), (s, r))
        s, r = patchc(c["id"], w=-50, h=0)
        chk(f"{k}: 크기 음수·0 -> 최소 {mw}x{mh}", ok(s) and (D(r).get("w"), D(r).get("h")) == (mw, mh), (s, r))
        s, r = patchc(c["id"], w=99999, h=99999)
        chk(f"{k}: 크기 99999 -> 최대 {MAXSIZE}x{MAXSIZE}", ok(s) and (D(r).get("w"), D(r).get("h")) == (MAXSIZE, MAXSIZE), (s, r))
        rev0 = D(r).get("rev")
        s, r = patchc(c["id"], w=MAXSIZE, h=MAXSIZE + 1)
        chk(f"{k}: 이미 {MAXSIZE}x{MAXSIZE}인데 4000/4001을 주면 그대로 · rev 그대로", ok(s) and D(r).get("rev") == rev0 and (D(r).get("w"), D(r).get("h")) == (MAXSIZE, MAXSIZE), (s, r))

    c = cards["folder"]
    s, r = patchc(c["id"], x=1, y=2, w=300, h=200)
    chk("x·y·w·h를 한꺼번에 = 그 값 그대로", ok(s) and rect(D(r)) == (1, 2, 300, 200), (s, r))
    s, r = patchc(c["id"], x=123)
    chk("x만 주면 x만 바뀜", ok(s) and rect(D(r)) == (123, 2, 300, 200), (s, r))
    s, r = patchc(c["id"], y=-456)
    chk("y만 주면 y만 바뀜", ok(s) and rect(D(r)) == (123, -456, 300, 200), (s, r))
    s, r = patchc(c["id"], w=500)
    chk("w만 주면 w만 바뀜", ok(s) and rect(D(r)) == (123, -456, 500, 200), (s, r))
    s, r = patchc(c["id"], h=333)
    chk("h만 주면 h만 바뀜", ok(s) and rect(D(r)) == (123, -456, 500, 333), (s, r))
    rev = D(r).get("rev")
    z0 = D(r).get("z")
    s, r = patchc(c["id"], x=124)
    chk("바뀐 PATCH마다 rev가 정확히 +1", ok(s) and D(r).get("rev") == rev + 1, (s, r))
    chk("자리·크기만 바꾸면 z 그대로", D(r).get("z") == z0, (z0, D(r).get("z")))
    s, g = getc(c["id"])
    chk("PATCH 응답 = 바뀐 카드 JSON(GET과 같음)", g == r, (r, g))
    rev = D(r).get("rev")
    for nm, body in (("같은 x", {"x": 124}), ("같은 x·y·w·h 전부", {"x": 124, "y": -456, "w": 500, "h": 333}), ("빈 본문", {}), ("front:false", {"front": False})):
        s, r = patchc(c["id"], **body)
        chk(f"바뀐 게 없는 PATCH({nm}) = 2xx · rev 그대로", ok(s) and D(r).get("rev") == rev, (s, r))
    s, r = patchc(c["id"], w=1, h=1)
    s2, r2 = patchc(c["id"], w=2, h=3)
    chk("최소 크기로 맞춰지는 같은 결과(1x1 뒤 2x3) = rev 그대로", ok(s) and ok(s2) and D(r2).get("rev") == D(r).get("rev"), (r, r2))

    # 범위
    s, r0 = getc(c["id"])
    r0 = D(r0)
    for nm, body in (("x = 1,000,001", {"x": MAXCOORD + 1}), ("x = -1,000,001", {"x": -MAXCOORD - 1}), ("y = 1,000,001", {"y": MAXCOORD + 1}), ("y = -1,000,001", {"y": -MAXCOORD - 1}),
                     ("x 정수 범위 밖", {"x": 99999999999}), ("범위 밖 x와 w를 같이", {"x": MAXCOORD + 1, "w": 700})):
        s, r = patchc(c["id"], **body)
        s2, r1 = getc(c["id"])
        chk(f"범위 밖 자리({nm}) = 400 · 카드는 그대로", s == 400 and r1 == r0, (s, r1))
    for nm, body in (("x = 1,000,000", {"x": MAXCOORD}), ("x = -1,000,000", {"x": -MAXCOORD}), ("y = 1,000,000", {"y": MAXCOORD}), ("y = -1,000,000", {"y": -MAXCOORD})):
        s, r = patchc(c["id"], **body)
        chk(f"범위 끝({nm}) = 허용", ok(s) and all(D(r).get(k2) == v for k2, v in body.items()), (s, r))
    chk("없는 카드 PATCH = 404", patchc(2_000_000_000, x=1)[0] == 404)
    s, r = A.call("PATCH", f"/cards/{c['id']}", {"x": "abc"})
    chk("x가 숫자가 아니면 400", s == 400, s, extra=True)


def size_front():
    A = E.A
    h = new_board(A, "front")
    a = must_open(h, kind="folder", at={"x": 0, "y": 100000})
    b = must_open(h, kind="folder", at={"x": 10000, "y": 100000})
    c = must_open(h, kind="folder", at={"x": 20000, "y": 100000})
    top = max(x["z"] for x in cards_of(A, h).values())
    s, r = patchc(a["id"], front=True)
    r = D(r)
    chk("front = 그 탁자 최대 z + 1 · rev + 1", ok(s) and r.get("z") == top + 1 and r.get("rev") == a["rev"] + 1, (s, r, top))
    rev = r.get("rev")
    s, r = patchc(a["id"], front=True)
    chk("이미 맨 앞이면 그대로(z·rev)", ok(s) and D(r).get("z") == top + 1 and D(r).get("rev") == rev, (s, r))
    s, r = patchc(b["id"], front=True)
    chk("다른 카드 front = 다시 최대 + 1", ok(s) and D(r).get("z") == top + 2, (s, r))
    s, r = patchc(c["id"], front=True, x=111)
    chk("front와 x를 같이 = 둘 다 적용 · rev가 오름", ok(s) and D(r).get("z") == top + 3 and D(r).get("x") == 111 and D(r).get("rev", 0) > c["rev"], (s, r))
    chk("front와 x를 같이 = rev가 정확히 2 오름(갱신이 둘, 약속 API 표)", D(r).get("rev") == c["rev"] + 2, (D(r).get("rev"), c["rev"]))
    zs = [x["z"] for x in cards_of(A, h).values()]
    chk("front를 거친 뒤에도 z가 겹치지 않음", len(set(zs)) == len(zs), zs)
    s, r = patchc(root_of(A, h)["id"], front=True)
    chk("모아 보기 카드도 front로 맨 앞에 올 수 있음", ok(s) and D(r).get("z") == top + 4, (s, r))
    s, r = patchc(a["id"], x=5)
    chk("자리만 바꾸면 z 그대로(앞으로 안 올림)", ok(s) and D(r).get("z") == top + 1, (s, r))


# ============================================================ 카드 안 이동
class Hist:
    # 약속: 이동 기록은 뒤로·앞으로 합쳐 20개. 새 곳 = 지금 자리를 back에 쌓고 fwd 비움, 같은 곳 = 변화 없음
    def __init__(self, cur):
        self.cur, self.back, self.fwd = cur, [], []

    def go(self, to):
        if to == self.cur:
            return False
        self.back = (self.back + [self.cur])[-HISTMAX:]
        self.fwd, self.cur = [], to
        return True

    def step(self, kind):
        src, dst = (self.back, self.fwd) if kind == "back" else (self.fwd, self.back)
        if not src:
            return None
        to = src.pop()
        dst.append(self.cur)
        self.cur = to
        over = len(self.back) + len(self.fwd) - HISTMAX
        if over > 0:
            self.back = self.back[over:]
        return to


def entry(card):
    if card["kind"] == "folder":
        return "" if card["nodeId"] is None else str(card["nodeId"])
    return card["path"]


def state_of(card):
    st = D(card.get("state"))
    return st.get("back") or [], st.get("fwd") or []


def shape_ok(card):
    st = card.get("state")
    return isinstance(st, dict) and set(st) == {"back", "fwd"} and isinstance(st["back"], list) and isinstance(st["fwd"], list)


def same_as(card, m):
    b, f = state_of(card)
    return shape_ok(card) and entry(card) == m.cur and b == m.back and f == m.fwd


def go_mixed(label, cid, h, t, body):
    before = D(getc(cid)[1])
    mk = t.mark()
    s, b = goc(cid, tab=t.tab_id, **body)
    time.sleep(0.3)
    after = D(getc(cid)[1])
    sig = ids_in(t, mk, h)
    chk(f"{label} = 400 · 카드 그대로(rev·nodeId·path·state) · 신호 없음", s == 400 and after == before and not sig, (s, b, "카드가 바뀜" if after != before else "", sig))


def go_folder():
    A = E.A
    nf = [str(i) for i in E.nf]
    h = new_board(A, "go-folder")
    F = must_open(h, kind="folder", nodeId=E.nf[0])
    cid = F["id"]
    chk("처음(기록 없음) 뒤로 = 400", goc(cid, step="back")[0] == 400)
    chk("처음(기록 없음) 앞으로 = 400", goc(cid, step="fwd")[0] == 400)
    m = Hist(nf[0])
    s, c = goc(cid, nodeId=E.nf[1])
    m.go(nf[1])
    chk("노드로 이동 = 2xx · nodeId 바뀜 · back=[처음] · rev+1", ok(s) and same_as(D(c), m) and D(c).get("rev") == F["rev"] + 1, (s, D(c).get("nodeId"), state_of(D(c)), D(c).get("rev")))
    chk("이동 뒤에도 state에 back·fwd 두 키가 늘 있음(fwd가 비어도 [])", shape_ok(D(c)), D(c).get("state"))
    s, c = goc(cid, nodeId=E.nf[2])
    m.go(nf[2])
    chk("한 번 더 이동 = back에 쌓임", ok(s) and same_as(D(c), m), (state_of(D(c)), m.back))
    s, c = goc(cid, root=True)
    m.go("")
    chk("root로 이동 = nodeId null(루트 목록) · back에 직전 폴더", ok(s) and D(c).get("nodeId") is None and same_as(D(c), m), (s, D(c).get("nodeId"), state_of(D(c))))
    rev = D(c)["rev"]
    s, c = goc(cid, root=True)
    chk("이미 루트 목록인데 root = 변화 없음(rev 그대로)", ok(s) and D(c).get("rev") == rev and same_as(D(c), m), (s, D(c).get("rev"), rev))
    s, c = goc(cid, step="back")
    m.step("back")
    chk("뒤로 = 직전 폴더 · fwd에 루트 목록(\"\") 쌓임", ok(s) and same_as(D(c), m) and state_of(D(c))[1] == [""], (s, entry(D(c)) if c else c, state_of(D(c))))
    s, c = goc(cid, step="back")
    m.step("back")
    chk("뒤로 한 번 더", ok(s) and same_as(D(c), m), (state_of(D(c)), m.back, m.fwd))
    s, c = goc(cid, step="fwd")
    m.step("fwd")
    chk("앞으로 = 방금 나온 곳 · back에 지금 자리 쌓임", ok(s) and same_as(D(c), m), (state_of(D(c)), m.back, m.fwd))
    rev = D(c)["rev"]
    s, c = goc(cid, nodeId=E.nf[3])
    m.go(nf[3])
    b, f = state_of(D(c))
    chk("새 곳으로 가면 fwd가 비워짐", ok(s) and f == [] and same_as(D(c), m), (b, f, m.back))
    s, c = goc(cid, nodeId=E.nf[3])
    chk("같은 곳으로 이동 = 변화 없음(2xx · rev·기록 그대로)", ok(s) and D(c).get("rev") == rev + 1 and same_as(D(c), m), (s, D(c).get("rev"), rev + 1))

    # 갈 곳 없음 / 이상한 본문
    cases = [("본문 비어 있음", {}), ("nodeId와 root를 같이", {"nodeId": E.nf[4], "root": True}), ("root:false만", {"root": False}), ("폴더 카드에 path", {"path": "/x"}),
             ("step이 이상한 값", {"step": "sideways"}), ("남의 폴더", {"nodeId": E.b_folder}), ("없는 노드", {"nodeId": 2_000_000_000}), ("스크립트 노드", {"nodeId": E.script})]
    st0 = D(getc(cid)[1])
    for why, body in cases:
        s, b = goc(cid, **body)
        chk(f"이동 거절: {why}", reject(s), (s, b))
    chk("거절된 이동은 카드를 바꾸지 않음", D(getc(cid)[1]) == st0)
    # step과 갈 곳을 같이 주면 400(뒤로·앞으로 둘 다 갈 수 있는 기록을 만들어 두고 본다)
    t = view_tab(A, h)
    Fm = must_open(h, kind="folder", nodeId=E.nf[0], at={"x": 90000, "y": 0})
    goc(Fm["id"], nodeId=E.nf[1])
    goc(Fm["id"], nodeId=E.nf[2])
    goc(Fm["id"], step="back")
    b, f = state_of(D(getc(Fm["id"])[1]))
    chk("전제: 뒤로·앞으로 기록이 둘 다 있는 폴더 카드", b == [nf[0]] and f == [nf[2]], (b, f))
    for why, body in (("step back + nodeId", {"step": "back", "nodeId": E.nf[5]}), ("step fwd + nodeId", {"step": "fwd", "nodeId": E.nf[5]}),
                      ("step back + root:true", {"step": "back", "root": True}), ("step fwd + root:true", {"step": "fwd", "root": True}),
                      ("step back + path", {"step": "back", "path": "/x"}), ("step back + nodeId + root", {"step": "back", "nodeId": E.nf[5], "root": True})):
        go_mixed(f"폴더 이동 본문 섞임({why})", Fm["id"], h, t, body)
    chk("없는 카드 이동 = 404", goc(2_000_000_000, root=True)[0] == 404)

    # 기록 20개 상한
    F2 = must_open(h, kind="folder", nodeId=E.nf[0], at={"x": 50000, "y": 0})
    m2 = Hist(nf[0])
    good = True
    last = None
    for i in range(1, 25):
        s, last = goc(F2["id"], nodeId=E.nf[i])
        m2.go(nf[i])
        good = good and ok(s) and same_as(D(last), m2)
    b, f = state_of(D(last))
    chk(f"24번 이동: 기록은 가장 오래된 것부터 버려져 {HISTMAX}개", good and len(b) == HISTMAX and b[0] == nf[4] and b[-1] == nf[23], (len(b), b[:2], b[-2:]))
    n = 0
    for _ in range(HISTMAX):
        s, c = goc(F2["id"], step="back")
        n += ok(s)
    s_end, _ = goc(F2["id"], step="back")
    b, f = state_of(D(getc(F2["id"])[1]))
    chk(f"뒤로 {HISTMAX}번은 되고 {HISTMAX + 1}번째는 400 · 합 {HISTMAX}", n == HISTMAX and s_end == 400 and b == [] and len(f) == HISTMAX, (n, s_end, len(b), len(f)))

    # 무작위 이동·뒤로·앞으로를 모델과 비교(기록·합 20 이하)
    F3 = must_open(h, kind="folder", nodeId=E.nf[0], at={"x": 60000, "y": 0})
    m3 = Hist(nf[0])
    rng = random.Random(11)
    bad = None
    for i in range(80):
        op = rng.choice(["go", "go", "back", "fwd", "root"])
        if op == "go":
            t = rng.randrange(0, 6)
            s, c = goc(F3["id"], nodeId=E.nf[t])
            m3.go(nf[t])
        elif op == "root":
            s, c = goc(F3["id"], root=True)
            m3.go("")
        else:
            s, c = goc(F3["id"], step=op)
            if m3.step(op) is None:
                if s != 400:
                    bad = bad or (i, op, "기록이 비었는데 400이 아님", s)
                continue
        if not ok(s) or not same_as(D(c), m3):
            bad = bad or (i, op, state_of(D(c)), entry(D(c)) if c else None, m3.back, m3.fwd, m3.cur)
    chk("무작위 이동 80번(이동·root·뒤로·앞으로): 매번 모델과 같음", bad is None, bad)

    # 기록에 있던 폴더를 지운 뒤 뒤로/앞으로 = 건너뜀
    a, b_, c_, d_ = (mk_node(A, "FOLDER", uniq("hist")) for _ in range(4))
    H = must_open(h, kind="folder", nodeId=a, at={"x": 70000, "y": 0})
    for t in (b_, c_, d_):
        goc(H["id"], nodeId=t)
    s, r = A.call("DELETE", f"/nodes/{b_}")
    chk("전제: 기록에만 있는 폴더 지우기 = 2xx · 그 폴더를 안 보여 주는 카드는 안 사라짐", ok(s) and getc(H["id"])[0] == 200, s)
    s, c = goc(H["id"], step="back")
    chk("뒤로 1: 끝이 살아 있으면 그곳(c)", ok(s) and entry(D(c)) == str(c_), (s, entry(D(c)) if c else c))
    s, c = goc(H["id"], step="back")
    b, f = state_of(D(c))
    chk("뒤로 2: 지워진 b는 건너뛰고 a로 · 기록에서도 빠짐", ok(s) and entry(D(c)) == str(a) and b == [] and f == [str(d_), str(c_)], (s, entry(D(c)) if c else c, b, f))
    A.call("DELETE", f"/nodes/{d_}")
    s, c = goc(H["id"], step="fwd")
    chk("앞으로 1: 끝이 살아 있으면 그곳(c)", ok(s) and entry(D(c)) == str(c_), (s, entry(D(c)) if c else c))
    s, c = goc(H["id"], step="fwd")
    chk("앞으로 2: 지워진 d뿐이라 갈 곳 없음 = 400 · 카드는 그대로", s == 400 and entry(D(getc(H["id"])[1])) == str(c_), (s, entry(D(getc(H["id"])[1]))))
    x, y = mk_node(A, "FOLDER", uniq("hist")), mk_node(A, "FOLDER", uniq("hist"))
    H2 = must_open(h, kind="folder", nodeId=x, at={"x": 80000, "y": 0})
    goc(H2["id"], nodeId=y)
    A.call("DELETE", f"/nodes/{x}")
    s, c = goc(H2["id"], step="back")
    chk("뒤로 갈 곳이 전부 지워졌으면 400 · 카드는 그대로(y)", s == 400 and entry(D(getc(H2["id"])[1])) == str(y), (s, entry(D(getc(H2["id"])[1]))))


def go_device():
    A = E.A
    h = new_board(A, "go-device")
    Dv = dev_card(h)
    cid = Dv["id"]
    m = Hist("")
    chk("장비 카드 처음 뒤로 = 400", goc(cid, step="back")[0] == 400)
    for p in ("/a", "/a/b"):
        s, c = goc(cid, path=p)
        m.go(p)
        chk(f"장비 path 이동 {p} = 2xx · path 바뀜 · 기록", ok(s) and D(c).get("path") == p and same_as(D(c), m), (s, D(c).get("path"), state_of(D(c))))
    b, f = state_of(D(c))
    chk("장비 기록 항목 = 경로(처음 \"\" = 최상위)", b == ["", "/a"], b)
    chk("장비 이동 뒤에도 state에 back·fwd 두 키가 늘 있음(fwd가 비어도 [])", shape_ok(D(c)), D(c).get("state"))
    rev = D(c)["rev"]
    s, c = goc(cid, path="/a/b")
    chk("같은 path로 이동 = 변화 없음(rev 그대로)", ok(s) and D(c).get("rev") == rev, (s, D(c).get("rev"), rev))
    s, c = goc(cid, path="")
    m.go("")
    chk("path \"\"(최상위)로 이동", ok(s) and D(c).get("path") == "" and same_as(D(c), m), (s, D(c).get("path"), state_of(D(c))))
    s, c = goc(cid, step="back")
    m.step("back")
    chk("장비 뒤로", ok(s) and same_as(D(c), m), (state_of(D(c)), m.back, m.fwd))
    s, c = goc(cid, step="fwd")
    m.step("fwd")
    chk("장비 앞으로", ok(s) and same_as(D(c), m), (state_of(D(c)), m.back, m.fwd))
    for why, body in (("본문 비어 있음", {}), ("장비 카드에 nodeId", {"nodeId": E.nf[0]}), ("장비 카드에 root", {"root": True}), ("path와 nodeId를 같이", {"path": "/x", "nodeId": E.nf[0]}), ("step이 이상한 값", {"step": "up"})):
        s, b = goc(cid, **body)
        chk(f"장비 이동 거절: {why}", reject(s), (s, b))
    chk("장비 path 4096자 넘으면 거절", reject(goc(cid, path="a" * 5000)[0]), "", extra=True)
    chk("장비 path에 NUL 글자가 있으면 거절", reject(goc(cid, path="a\u0000b")[0]), "", extra=True)
    # 무작위 이동을 모델과 비교
    paths = ["", "/a", "/a/b", "/c", "/home", "/home/x"]
    rng = random.Random(5)
    Dv2 = dev_card(h, at={"x": 50000, "y": 0})
    m2 = Hist("")
    bad = None
    for i in range(60):
        op = rng.choice(["go", "go", "back", "fwd"])
        if op == "go":
            t = rng.choice(paths)
            s, c = goc(Dv2["id"], path=t)
            m2.go(t)
        else:
            s, c = goc(Dv2["id"], step=op)
            if m2.step(op) is None:
                if s != 400:
                    bad = bad or (i, op, "기록이 비었는데 400이 아님", s)
                continue
        if not ok(s) or not same_as(D(c), m2):
            bad = bad or (i, op, state_of(D(c)), D(c).get("path"), m2.back, m2.fwd, m2.cur)
    chk("장비 무작위 이동 60번: 매번 모델과 같음", bad is None, bad)
    # 이동할 수 없는 종류
    img = dev_card(h, kind="image", path="/a.png", at={"x": 60000, "y": 0})
    vid = dev_card(h, kind="video", path="/a.mp4", at={"x": 61000, "y": 0})
    root = root_of(A, h)
    for nm, card in (("image", img), ("video", vid), ("root", root)):
        for body in ({"path": "/x"}, {"step": "back"}, {"root": True}):
            s, b = goc(card["id"], **body)
            chk(f"{nm} 카드 안 이동({list(body)[0]}) = 400", s == 400, (s, b))
    # step과 갈 곳을 같이 주면 400
    t = view_tab(A, h)
    Dm = dev_card(h, at={"x": 70000, "y": 0})
    goc(Dm["id"], path="/a")
    goc(Dm["id"], path="/b")
    goc(Dm["id"], step="back")
    b, f = state_of(D(getc(Dm["id"])[1]))
    chk("전제: 뒤로·앞으로 기록이 둘 다 있는 장비 카드", b == [""] and f == ["/b"], (b, f))
    for why, body in (("step back + path", {"step": "back", "path": "/x"}), ("step fwd + path", {"step": "fwd", "path": "/x"}),
                      ("step back + path \"\"(최상위)", {"step": "back", "path": ""}), ("step back + nodeId", {"step": "back", "nodeId": E.nf[0]}),
                      ("step back + root:true", {"step": "back", "root": True})):
        go_mixed(f"장비 이동 본문 섞임({why})", Dm["id"], h, t, body)
    skip("worker에 실제로 디렉토리를 묻는 이동", "worker를 띄우지 않음 — 서버의 go는 path·기록만 저장하고 worker를 부르지 않음")


# ============================================================ 닫기
def close_chain():
    A = E.A
    h = new_board(A, "close")
    a = must_open(h, kind="folder")
    b = must_open(h, kind="folder", parentId=a["id"])
    c = must_open(h, kind="folder", parentId=b["id"])
    d = must_open(h, kind="folder", parentId=b["id"])
    c_rev = c["rev"]
    s, r = closec(b["id"])
    chk("닫기 = 2xx · 응답 {id, raised}", ok(s) and D(r).get("id") == b["id"] and isinstance(D(r).get("raised"), list), (s, r))
    chk("raised = 부모가 올라간 자식 두 장", sorted(D(r).get("raised") or []) == sorted([c["id"], d["id"]]), r)
    chk("닫은 카드 GET = 404", getc(b["id"])[0] == 404)
    c2, d2 = D(getc(c["id"])[1]), D(getc(d["id"])[1])
    chk("자식의 부모 = 닫은 카드의 부모(a)로 올라감", c2.get("parentId") == a["id"] and d2.get("parentId") == a["id"], (c2.get("parentId"), d2.get("parentId")))
    chk("올라간 자식의 rev + 1", c2.get("rev") == c_rev + 1, (c2.get("rev"), c_rev))
    chk("닫은 카드는 탁자 목록에서도 빠짐", b["id"] not in cards_of(A, h))
    s, r = closec(a["id"])
    chk("부모 없는 카드를 닫으면 자식의 부모가 null", ok(s) and sorted(D(r).get("raised") or []) == sorted([c["id"], d["id"]]) and D(getc(c["id"])[1]).get("parentId") is None and D(getc(d["id"])[1]).get("parentId") is None, (s, r))
    s, r = closec(d["id"])
    chk("자식 없는 카드 닫기 = raised가 빈 배열([])", ok(s) and D(r).get("raised") == [], (s, r))
    chk("이미 닫은 카드 닫기 = 404", closec(d["id"])[0] == 404)
    chk("없는 카드 닫기 = 404", closec(2_000_000_000)[0] == 404)

    # 손자까지 이어진 사슬 v1 -> v2 -> v3 -> v4 -> v5
    v = [must_open(h, kind="folder", at={"x": 200000, "y": 0})]
    for _ in range(4):
        v.append(must_open(h, kind="folder", parentId=v[-1]["id"]))
    s, r = closec(v[2]["id"])
    chk("사슬 v1>v2>v3>v4>v5: v3 닫기 -> v4의 부모 = v2", ok(s) and D(r).get("raised") == [v[3]["id"]] and D(getc(v[3]["id"])[1]).get("parentId") == v[1]["id"], (s, r))
    s, r = closec(v[1]["id"])
    chk("이어서 v2 닫기 -> v4의 부모 = v1(조부모·증조부모까지 이어서 올라감)", ok(s) and D(getc(v[3]["id"])[1]).get("parentId") == v[0]["id"] and D(getc(v[4]["id"])[1]).get("parentId") == v[3]["id"], (s, r))
    s, r = closec(v[0]["id"])
    chk("v1 닫기 -> v4의 부모 null · v5의 부모는 v4 그대로", ok(s) and D(getc(v[3]["id"])[1]).get("parentId") is None and D(getc(v[4]["id"])[1]).get("parentId") == v[3]["id"], (s, r))

    # 모아 보기 카드
    root = root_of(A, h)
    k = must_open(h, kind="folder", parentId=root["id"])
    kc = must_open(h, kind="folder", parentId=k["id"])
    s, r = closec(k["id"])
    chk("모아 보기 카드가 부모인 카드를 닫으면 자식의 부모 = 모아 보기 카드", ok(s) and D(getc(kc["id"])[1]).get("parentId") == root["id"], (s, r))
    s, r = closec(root["id"])
    chk("모아 보기 카드 닫기 = 거절", reject(s), (s, r))
    chk("거절 뒤에도 모아 보기 카드는 그대로", getc(root["id"])[0] == 200)
    skip("terminal 카드 닫기(실행 중 막기·각자 닫음)", "terminal 카드는 API로 만들 수 없음 — S2(프로세스 카드)")


def close_node_delete():
    A = E.A
    h = new_board(A, "node-del")
    top = mk_node(A, "FOLDER", uniq("del-top"))
    sub = mk_node(A, "FOLDER", uniq("del-sub"), parent=top)
    subsub = mk_node(A, "FOLDER", uniq("del-subsub"), parent=sub)
    keep = mk_node(A, "FOLDER", uniq("del-keep"))
    c_top = must_open(h, kind="folder", nodeId=top)
    c_sub = must_open(h, kind="folder", nodeId=sub)
    c_subsub = must_open(h, kind="folder", nodeId=subsub)
    c_keep = must_open(h, kind="folder", nodeId=keep)
    child = must_open(h, kind="folder", nodeId=keep, parentId=c_top["id"])
    s, r = A.call("DELETE", f"/nodes/{top}")
    chk("폴더 노드 지우기 = 200", s == 200, (s, r))
    chk("그 폴더를 보여 주던 카드가 사라짐", getc(c_top["id"])[0] == 404)
    chk("하위 폴더를 보여 주던 카드도 사라짐", getc(c_sub["id"])[0] == 404 and getc(c_subsub["id"])[0] == 404)
    chk("상관없는 폴더의 카드는 그대로", getc(c_keep["id"])[0] == 200)
    ch = D(getc(child["id"])[1])
    chk("사라진 카드의 자식 = 살아 있고 부모가 null(조부모로 안 올라감)", ch.get("parentId") is None and ch.get("id") == child["id"], ch)
    chk("탁자 목록에서도 사라짐", {c_top["id"], c_sub["id"], c_subsub["id"]}.isdisjoint(cards_of(A, h)))
    chk("모아 보기 카드는 남음", any(c["kind"] == "root" for c in board_of(A, h)["cards"]))
    chk("사라진 카드의 자식: rev가 정확히 + 1", ch.get("rev") == child["rev"] + 1, (ch.get("rev"), child["rev"]))

    # 장비 폴더·이미지·영상
    devf = mk_node(A, "FOLDER", uniq("del-dev"), dev=MAIN)
    devsub = mk_node(A, "FOLDER", uniq("del-devsub"), parent=devf)
    cd1 = must_open(h, kind="device", nodeId=devsub, instance=INST, path="")
    cd2 = must_open(h, kind="device", nodeId=devf, instance=INST, path="/x")
    ci = must_open(h, kind="image", nodeId=devf, instance=INST, path="/a.png")
    cv = must_open(h, kind="video", nodeId=devf, instance=INST, path="/a.mp4")
    other = must_open(h, kind="device", nodeId=E.dev, instance=INST, path="")
    s, r = A.call("DELETE", f"/nodes/{devf}")
    chk("장비 폴더 지우기 = 200", s == 200, (s, r))
    gone = [getc(c["id"])[0] == 404 for c in (cd1, cd2, ci, cv)]
    chk("그 폴더(와 하위)를 보여 주던 장비·이미지·영상 카드가 사라짐", all(gone), gone)
    chk("다른 장비 폴더의 카드는 그대로", getc(other["id"])[0] == 200)
    # 스크립트 노드를 지워도 폴더 카드는 안 사라짐
    s1 = mk_node(A, "SCRIPT", uniq("del-s"), parent=keep, content="#!/bin/sh\n")
    A.call("DELETE", f"/nodes/{s1}")
    chk("폴더 안의 스크립트를 지워도 그 폴더 카드는 그대로", getc(c_keep["id"])[0] == 200)
    # 카드가 없는 노드 지우기도 문제없음
    lone = mk_node(A, "FOLDER", uniq("del-lone"))
    chk("카드가 하나도 없는 폴더 지우기 = 200", A.call("DELETE", f"/nodes/{lone}")[0] == 200)


def same_but(a, b, skip_keys):
    return {k: v for k, v in a.items() if k not in skip_keys} == {k: v for k, v in b.items() if k not in skip_keys}


def close_node_orphans():
    A = E.A
    h = new_board(A, "node-orphan")
    t = view_tab(A, h)
    # 1) 폴더 카드 a(노드 N) -> 자식 c(다른 노드를 봄, 부모 = a) -> c의 자식 g
    N, M = mk_node(A, "FOLDER", uniq("or-n")), mk_node(A, "FOLDER", uniq("or-m"))
    a = must_open(h, kind="folder", nodeId=N, at={"x": 1000, "y": 300000})
    c = must_open(h, kind="folder", nodeId=M, parentId=a["id"])
    g = must_open(h, kind="folder", nodeId=M, parentId=c["id"])
    c0, g0 = D(getc(c["id"])[1]), D(getc(g["id"])[1])
    s, _ = A.call("DELETE", f"/nodes/{N}")
    c1, g1 = D(getc(c["id"])[1]), D(getc(g["id"])[1])
    chk("노드 지우기 = 200 · 그 노드를 보던 카드 a = 404", s == 200 and getc(a["id"])[0] == 404, s)
    chk("a의 자식 c: 살아 있고 parentId = null(조부모로 안 올라감)", c1.get("id") == c["id"] and c1.get("parentId") is None, c1.get("parentId"))
    chk("c의 rev가 정확히 1 오름", c1.get("rev") == c0["rev"] + 1, (c1.get("rev"), c0["rev"]))
    chk("c의 나머지 값(자리·크기·z·nodeId·state)은 그대로", same_but(c1, c0, {"parentId", "rev", "updatedAt"}), (c0, c1))
    chk("c의 자식 g는 건드리지 않음(parentId = c · rev·값 그대로)", g1 == g0 and g1.get("parentId") == c["id"], (g0, g1))

    # 2) 사슬: a(N2) -> b(N2의 하위 폴더) -> c, c2(다른 노드, 부모 = b)
    N2 = mk_node(A, "FOLDER", uniq("or-n2"))
    S2 = mk_node(A, "FOLDER", uniq("or-s2"), parent=N2)
    a2 = must_open(h, kind="folder", nodeId=N2, at={"x": 1000, "y": 310000})
    b2 = must_open(h, kind="folder", nodeId=S2, parentId=a2["id"])
    cc = [must_open(h, kind="folder", nodeId=M, parentId=b2["id"]) for _ in range(2)]
    before = [D(getc(x["id"])[1]) for x in cc]
    s, _ = A.call("DELETE", f"/nodes/{N2}")
    after = [D(getc(x["id"])[1]) for x in cc]
    chk("사슬: N2를 지우면 a·b 모두 404", s == 200 and getc(a2["id"])[0] == 404 and getc(b2["id"])[0] == 404, s)
    chk("사슬: 남는 자식 둘의 parentId = null", all(x.get("parentId") is None for x in after), [x.get("parentId") for x in after])
    chk("사슬: 남는 자식 둘의 rev가 각각 정확히 1(한 번만) 오름", [x.get("rev") for x in after] == [x["rev"] + 1 for x in before], ([x.get("rev") for x in after], [x["rev"] for x in before]))
    chk("사슬: 남는 자식의 나머지 값은 그대로", all(same_but(x, y, {"parentId", "rev", "updatedAt"}) for x, y in zip(after, before)), (before, after))

    # 3) 지워지는 카드끼리의 부모 관계(a3 -> b3, 둘 다 N3을 봄 / a3 -> b3 -> d3(하위 폴더를 봄))
    N3 = mk_node(A, "FOLDER", uniq("or-n3"))
    S3 = mk_node(A, "FOLDER", uniq("or-s3"), parent=N3)
    a3 = must_open(h, kind="folder", nodeId=N3, at={"x": 1000, "y": 320000})
    b3 = must_open(h, kind="folder", nodeId=N3, parentId=a3["id"])
    d3 = must_open(h, kind="folder", nodeId=S3, parentId=b3["id"])
    s, _ = A.call("DELETE", f"/nodes/{N3}")
    chk("지워지는 카드끼리(a -> b -> d)의 부모 관계: 노드 지우기 = 200 · 셋 다 404", s == 200 and all(getc(x["id"])[0] == 404 for x in (a3, b3, d3)), s)
    cs = cards_of(A, h)
    chk("그 뒤 탁자 읽기 정상 · 없는 카드를 부모로 가리키는 카드가 없음", all(x["parentId"] is None or x["parentId"] in cs for x in cs.values()), [x["id"] for x in cs.values() if x["parentId"] not in (None, *cs)][:5])

    # 4) 카드가 없는 노드 = 정상, 카드 신호 없음
    lone = mk_node(A, "FOLDER", uniq("or-lone"))
    s, _ = watch("카드가 하나도 없는 노드 지우기", lambda: A.call("DELETE", f"/nodes/{lone}", tab=t.tab_id), h, [], [t])
    chk("카드가 하나도 없는 노드 지우기 = 200 · 노드가 사라짐 · 다른 카드는 그대로", s == 200 and A.call("GET", f"/nodes/{lone}")[0] == 404 and getc(c["id"])[0] == 200, s)


# ============================================================ 신호
def watch(label, act, h, yes, no, want_ids=None, by="", kind="CARDS:CHANGE", count=1):
    marks = {id(t): t.mark() for t in yes + no}

    def got(t):
        fr = t.since(marks[id(t)], kind)
        return [f for f in fr if kind != "CARDS:CHANGE" or f.get("hash") == h]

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
        if kind == "CARDS:CHANGE" and f.get("hash") != h:
            problems.append(f"보는 탭{i}: hash={f.get('hash')}")
        if (f.get("by") or "") != by:
            problems.append(f"보는 탭{i}: by={f.get('by')!r} 기대={by!r}")
    if yes:
        chk(f"{label} -> 보는 탭 {len(yes)}개가 {kind} 한 번씩({'ids·by' if kind == 'CARDS:CHANGE' else 'by'} 맞음)", not problems, "; ".join(problems))
    stray = [(i, len(t.since(marks[id(t)], kind))) for i, t in enumerate(no) if t.since(marks[id(t)], kind)]
    if no:
        chk(f"{label} -> 안 보는 탭 {len(no)}개는 {kind}를 못 받음", not stray, f"받은 탭 (번호,횟수) = {stray}")
    return r


def signal_cards():
    A, B = E.A, E.B
    t1, t2, t3, t4, tb = Tab(A), Tab(A), Tab(A), Tab(A), Tab(B)
    E.tabs += [t1, t2, t3, t4, tb]
    hx, hy = new_board(A, "sigX"), new_board(A, "sigY")
    hb = B.call("GET", "/boards")[1][0]["hash"]
    t1.view(hx)
    t2.view(hx)
    t4.view(hy)  # 다른 탁자
    tb.view(hx)  # 남의 탁자 hash(받으면 안 됨)
    # t3 = TAB:VIEW를 안 보냄
    yes, no = [t1, t2], [t3, t4, tb]
    T1 = t1.tab_id
    chk("탭 id 5개가 서로 다름", len({t.tab_id for t in (t1, t2, t3, t4, tb)}) == 5)

    res = {}
    watch("카드 열기", lambda: res.update(c=must_open(hx, tab=T1, kind="folder", at={"x": 0, "y": 5000})), hx, yes, no, want_ids=None, by=T1)
    c1 = res["c"]
    fr = [f for f in t2.since(0, "CARDS:CHANGE") if f.get("hash") == hx]
    chk("열기 신호의 ids = [새 카드 id]", bool(fr) and fr[-1].get("ids") == [c1["id"]], fr[-1:] if fr else fr)
    watch("자리 바꾸기(PATCH x)", lambda: patchc(c1["id"], tab=T1, x=77), hx, yes, no, want_ids=[c1["id"]], by=T1)
    watch("크기 바꾸기(PATCH w·h)", lambda: patchc(c1["id"], tab=T1, w=333, h=222), hx, yes, no, want_ids=[c1["id"]], by=T1)
    must_open(hx, kind="folder", at={"x": 20000, "y": 5000})  # c1이 맨 앞이 아니게
    time.sleep(0.5)
    watch("맨 앞으로(front)", lambda: patchc(c1["id"], tab=T1, front=True), hx, yes, no, want_ids=[c1["id"]], by=T1)
    must_open(hx, kind="folder", at={"x": 30000, "y": 5000})  # c1이 맨 앞이 아니게
    time.sleep(0.5)
    watch("자리(x)와 front를 한 PATCH에(갱신 둘, 신호는 한 번)", lambda: patchc(c1["id"], tab=T1, x=79, front=True), hx, yes, no, want_ids=[c1["id"]], by=T1)
    watch("카드 안 이동(go)", lambda: goc(c1["id"], tab=T1, nodeId=E.nf[0]), hx, yes, no, want_ids=[c1["id"]], by=T1)
    watch("카드 안 뒤로(go step)", lambda: goc(c1["id"], tab=T1, step="back"), hx, yes, no, want_ids=[c1["id"]], by=T1)
    # 변화 없는 요청 = 신호 없음
    cur = D(getc(c1["id"])[1])
    watch("변화 없는 PATCH(같은 x)", lambda: patchc(c1["id"], tab=T1, x=cur["x"]), hx, [], [t1, t2, t3, t4, tb])
    watch("변화 없는 PATCH(빈 본문)", lambda: patchc(c1["id"], tab=T1), hx, [], [t1, t2, t3, t4, tb])
    watch("이미 맨 앞인 카드 front", lambda: patchc(c1["id"], tab=T1, front=True), hx, [], [t1, t2, t3, t4, tb])
    watch("같은 곳으로 go", lambda: goc(c1["id"], tab=T1, nodeId=cur["nodeId"]) if cur["nodeId"] is not None else goc(c1["id"], tab=T1, root=True), hx, [], [t1, t2, t3, t4, tb])
    watch("거절된 요청(범위 밖 자리)", lambda: patchc(c1["id"], tab=T1, x=MAXCOORD + 1), hx, [], [t1, t2, t3, t4, tb])
    watch("거절된 요청(없는 종류로 열기)", lambda: openc(hx, tab=T1, kind="xyz"), hx, [], [t1, t2, t3, t4, tb])
    # by 없음
    watch("X-Tab-Id 없이 PATCH", lambda: patchc(c1["id"], x=88), hx, yes, no, want_ids=[c1["id"]], by="")
    # 닫기: ids = 닫은 카드 + 부모가 올라간 자식
    kid = must_open(hx, kind="folder", parentId=c1["id"])
    time.sleep(0.5)
    watch("닫기(자식 하나가 올라감)", lambda: closec(c1["id"], tab=T1), hx, yes, no, want_ids=[c1["id"], kid["id"]], by=T1)
    # 노드 삭제 = 그 카드가 사라짐
    nd = mk_node(A, "FOLDER", uniq("sig-del"))
    nds = mk_node(A, "FOLDER", uniq("sig-del-sub"), parent=nd)
    cn1 = must_open(hx, kind="folder", nodeId=nd, at={"x": 40000, "y": 5000})
    cn2 = must_open(hx, kind="folder", nodeId=nds, at={"x": 60000, "y": 5000})
    time.sleep(0.5)
    watch("노드 지우기(그 노드·하위를 보여 주던 카드 두 장)", lambda: A.call("DELETE", f"/nodes/{nd}", tab=T1), hx, yes, no, want_ids=[cn1["id"], cn2["id"]], by=T1)

    # 탁자를 바꿔 보면 앞 탁자 신호가 끊김
    t1.view(hy)
    watch("t1이 Y로 옮겨 본 뒤 X에서 열기", lambda: must_open(hx, tab=T1, kind="folder", at={"x": 80000, "y": 5000}), hx, [t2], [t1, t3, t4, tb], by=T1)
    watch("t1이 Y로 옮겨 본 뒤 Y에서 열기", lambda: must_open(hy, tab=T1, kind="folder"), hy, [t1, t4], [t2, t3, tb], by=T1)
    t1.view("")
    watch("t1이 TAB:VIEW \"\"(보는 탁자 없음) 뒤 Y에서 열기", lambda: must_open(hy, tab=T1, kind="folder"), hy, [t4], [t1, t2, t3, tb], by=T1)
    t1.view(hx)
    watch("t1이 X로 돌아온 뒤 X에서 열기", lambda: must_open(hx, tab=T1, kind="folder", at={"x": 90000, "y": 5000}), hx, [t1, t2], [t3, t4, tb], by=T1)

    # 대조: tb는 위에서 남의 탁자 hash로 TAB:VIEW를 보내 X 신호를 못 받았다. 자기 탁자를 보면 받는다
    tb.view(hb)
    watch("B가 자기 탁자를 보는 중 B가 카드 열기", lambda: must_open(hb, c=B, tab=tb.tab_id, kind="folder"), hb, [tb], [t1, t2, t3, t4], by=tb.tab_id)


def signal_node_delete():
    A, B = E.A, E.B
    hx, hy = new_board(A, "sigND-x"), new_board(A, "sigND-y")
    t1, t2, t0 = view_tab(A, hx), view_tab(A, hy), Tab(A)  # t0 = TAB:VIEW를 안 보냄
    E.tabs.append(t0)
    # 1) 사슬 a(N) -> b(N의 하위 폴더) -> c(다른 노드): a·b 사라짐 + c 부모 비움
    N = mk_node(A, "FOLDER", uniq("snd-n"))
    S = mk_node(A, "FOLDER", uniq("snd-s"), parent=N)
    M = mk_node(A, "FOLDER", uniq("snd-m"))
    a = must_open(hx, kind="folder", nodeId=N, at={"x": 1000, "y": 5000})
    b = must_open(hx, kind="folder", nodeId=S, parentId=a["id"])
    c = must_open(hx, kind="folder", nodeId=M, parentId=b["id"])
    time.sleep(0.5)
    m1, m2a, m0 = t1.mark(), t2.mark(), t0.mark()
    A.call("DELETE", f"/nodes/{N}", tab=t1.tab_id)
    want = {a["id"], b["id"], c["id"]}
    wait_until(lambda: want <= union_ids(ids_in(t1, m1, hx)), 3)
    time.sleep(0.5)
    fr = ids_in(t1, m1, hx)
    chk("노드 지우기(사슬): 받은 CARDS:CHANGE ids의 합집합에 a·b·c가 모두 있고 다른 id는 없음", union_ids(fr) == want, (sorted(union_ids(fr)), sorted(want)))
    chk("노드 지우기(사슬): 받은 신호의 by = 요청 탭", bool(fr) and all(f.get("by") == t1.tab_id for f in fr), [f.get("by") for f in fr])
    chk("노드 지우기(사슬): 탁자마다 신호 하나(약속 \"탁자마다 신호 하나\")", len(fr) == 1, [f.get("ids") for f in fr])
    chk("노드 지우기(사슬): 다른 탁자를 보는 탭·TAB:VIEW 안 보낸 탭은 못 받음", not t2.since(m2a, "CARDS:CHANGE") and not t0.since(m0, "CARDS:CHANGE"), "")

    # 2) 같은 노드를 보는 카드가 탁자 둘에 있음 -> 각 탭은 자기 탁자의 id만
    N2 = mk_node(A, "FOLDER", uniq("snd-n2"))
    ax = must_open(hx, kind="folder", nodeId=N2, at={"x": 1000, "y": 15000})
    ay = must_open(hy, kind="folder", nodeId=N2, at={"x": 1000, "y": 15000})
    cx = must_open(hx, kind="folder", nodeId=M, parentId=ax["id"])
    cy = must_open(hy, kind="folder", nodeId=M, parentId=ay["id"])
    time.sleep(0.5)
    m1, m2, m0 = t1.mark(), t2.mark(), t0.mark()
    A.call("DELETE", f"/nodes/{N2}", tab=t1.tab_id)
    wx, wy = {ax["id"], cx["id"]}, {ay["id"], cy["id"]}
    wait_until(lambda: wx <= union_ids(ids_in(t1, m1, hx)) and wy <= union_ids(ids_in(t2, m2, hy)), 3)
    time.sleep(0.5)
    f1, f2 = ids_in(t1, m1, hx), ids_in(t2, m2, hy)
    chk("같은 노드를 보는 카드가 탁자 둘에: X를 보는 탭 = X의 id(a·자식)만", union_ids(f1) == wx, (sorted(union_ids(f1)), sorted(wx)))
    chk("같은 노드를 보는 카드가 탁자 둘에: Y를 보는 탭 = Y의 id(a·자식)만", union_ids(f2) == wy, (sorted(union_ids(f2)), sorted(wy)))
    chk("탁자마다 신호 하나씩(X 한 번 · Y 한 번) · by = 요청 탭", len(f1) == 1 and len(f2) == 1 and all(f.get("by") == t1.tab_id for f in f1 + f2), (len(f1), len(f2), [f.get("by") for f in f1 + f2]))
    chk("TAB:VIEW 안 보낸 탭은 못 받음", not t0.since(m0, "CARDS:CHANGE"), "")


def signal_boards():
    A, B = E.A, E.B
    t1, t2, t3, t4, tb = Tab(A), Tab(A), Tab(A), Tab(A), Tab(B)
    E.tabs += [t1, t2, t3, t4, tb]
    h1 = new_board(A, "sigB")  # 만들기 신호는 이 시험 전에 끝남
    t1.view(h1)
    t4.view("")  # 아무 탁자도 안 봄 — 그래도 계정 토픽은 받아야 함
    T1 = t1.tab_id
    yes, no = [t1, t2, t3, t4], [tb]
    res = {}
    watch("탁자 만들기", lambda: res.update(r=A.call("POST", "/boards", {"name": "신호"}, tab=T1)), "", yes, no, by=T1, kind="BOARDS:CHANGE")
    hn = D(res["r"][1]).get("hash")
    watch("탁자 이름 바꾸기", lambda: A.call("PATCH", f"/boards/{hn}", {"name": "신호2"}, tab=T1), "", yes, no, by=T1, kind="BOARDS:CHANGE")
    lst = [x["hash"] for x in A.call("GET", "/boards")[1]]
    watch("탁자 순서 바꾸기", lambda: A.call("POST", "/boards/order", {"hashes": list(reversed(lst))}, tab=T1), "", yes, no, by=T1, kind="BOARDS:CHANGE")
    watch("탁자 지우기", lambda: A.call("DELETE", f"/boards/{hn}", tab=T1), "", yes, no, by=T1, kind="BOARDS:CHANGE")
    watch("거절된 탁자 요청(기본 탁자 지우기)", lambda: A.call("DELETE", f"/boards/{[x['hash'] for x in A.call('GET', '/boards')[1] if x['isDefault']][0]}", tab=T1), "", [], [t1, t2, t3, t4, tb], kind="BOARDS:CHANGE")
    watch("B가 탁자 만들기(A의 탭은 못 받음)", lambda: B.call("POST", "/boards", {"name": "b"}, tab=tb.tab_id), "", [tb], [t1, t2, t3, t4], by=tb.tab_id, kind="BOARDS:CHANGE")


# ============================================================ 동시
def race_open():
    A = E.A
    h = new_board(A, "race-open")
    P = must_open(h, kind="folder", at={"x": 5000, "y": 5000})
    before = cards_of(A, h)
    zmax = max(c["z"] for c in before.values())
    res = run_threads([lambda: openc(h, kind="folder", parentId=P["id"]) for _ in range(20)])
    codes = [r[0] if isinstance(r, tuple) else r for r in res]
    cs = [D(r[1]) for r in res if isinstance(r, tuple) and ok(r[0])]
    chk("동시에 20번 열기: 전부 2xx(5xx 없음)", len(cs) == 20, codes)
    chk("자리 20개가 전부 다름", len({pos(c) for c in cs}) == 20, sorted(pos(c) for c in cs))
    chk("z 20개가 전부 다름", len({c["z"] for c in cs}) == 20, sorted(c["z"] for c in cs))
    chk("z가 빈틈 없이 이어짐(기존 최대 + 1 ~ + 20)", sorted(c["z"] for c in cs) == list(range(zmax + 1, zmax + 21)), sorted(c["z"] for c in cs))
    others = [rect(c) for c in before.values()]
    expect = []
    for _ in range(20):
        p = ref_place(DEFAULT["folder"], rect(P), None, others)
        expect.append(p)
        others.append((p[0], p[1], *DEFAULT["folder"]))
    chk("20장의 자리 집합 = 하나씩 차례로 열었을 때와 같음", sorted(pos(c) for c in cs) == sorted(expect), (sorted(pos(c) for c in cs)[:3], sorted(expect)[:3]))
    chk("탁자에 카드가 21+1(모아 보기)장", len(cards_of(A, h)) == 22, len(cards_of(A, h)))


def race_front():
    A = E.A
    h = new_board(A, "race-front")
    cs = [must_open(h, kind="folder", at={"x": i * 10000, "y": 100000}) for i in range(5)]
    F = cs[0]
    fns = [lambda: patchc(F["id"], front=True) for _ in range(20)] + [lambda i=i: openc(h, kind="folder", at={"x": i * 10000, "y": 200000}) for i in range(10)]
    res = run_threads(fns)
    codes = [r[0] if isinstance(r, tuple) else r for r in res]
    chk("front 20번 + 다른 카드 열기 10번을 동시에: 전부 2xx", all(isinstance(c, int) and ok(c) for c in codes), codes)
    zs = [c["z"] for c in cards_of(A, h).values()]
    chk("그 탁자의 z가 전부 다름(중복 없음)", len(set(zs)) == len(zs) == 16, (len(set(zs)), len(zs), sorted(zs)))
    chk("front를 누른 카드의 z가 가장 앞 쪽(그 시점 최대)에 있음", D(getc(F["id"])[1]).get("z", 0) > max(c["z"] for c in cs[1:]), D(getc(F["id"])[1]).get("z"))


def race_front_many():
    A = E.A
    h = new_board(A, "race-front-many")
    cs = [must_open(h, kind="folder", at={"x": i * 10000, "y": 100000}) for i in range(12)]
    bad = []
    for rnd in range(3):
        fns = [lambda c=c: patchc(c["id"], front=True) for c in cs] + [lambda i=i, rnd=rnd: openc(h, kind="folder", at={"x": i * 10000, "y": 200000 + rnd * 10000}) for i in range(8)]
        res = run_threads(fns)
        codes = [r[0] if isinstance(r, tuple) else r for r in res]
        zs = [c["z"] for c in cards_of(A, h).values()]
        if not all(isinstance(c, int) and ok(c) for c in codes) or len(set(zs)) != len(zs):
            bad.append((rnd, codes, len(set(zs)), len(zs)))
    chk("서로 다른 카드 12장에 front + 새 카드 8장 열기를 동시에(3번 반복): 전부 2xx · z가 겹치지 않음", not bad, bad[:2])


def race_close_open():
    A = E.A
    h = new_board(A, "race-close")
    first_parent, parent_closed, bad, errors = 0, 0, [], []
    rng = random.Random(3)
    for i in range(RACE_ROUNDS):
        gp = must_open(h, kind="folder", at={"x": 100000 + i * 6000, "y": 0})
        p = must_open(h, kind="folder", parentId=gp["id"])
        delay = (rng.random() < 0.5, rng.uniform(0, 0.004))

        def do_close():
            if delay[0]:
                time.sleep(delay[1])
            return closec(p["id"])

        def do_open():
            if not delay[0]:
                time.sleep(delay[1])
            return openc(h, kind="folder", parentId=p["id"])

        rc, ro = run_threads([do_close, do_open])
        if not (isinstance(rc, tuple) and isinstance(ro, tuple)) or rc[0] != 200 or ro[0] != 201:
            errors.append((i, rc, ro))
            continue
        x = D(ro[1])
        final = D(getc(x["id"])[1]).get("parentId")
        if x.get("parentId") == p["id"]:
            first_parent += 1
            want = gp["id"]
        else:
            parent_closed += 1
            want = None
        if final != want or final == p["id"]:
            bad.append((i, "열기 응답 parentId", x.get("parentId"), "나중 parentId", final, "기대", want))
        if getc(p["id"])[0] != 404:
            bad.append((i, "닫은 카드가 남아 있음"))
    chk(f"닫기와 '그 카드를 부모로 열기'를 동시에 {RACE_ROUNDS}번: 서버 오류(5xx)·예외 없음(닫기 200 · 열기 201)", not errors, errors[:3])
    chk("남은 자식의 parentId가 닫힌 카드 id로 안 남음(조부모 또는 null)", not bad, bad[:3])
    note(f"닫기-열기 경합 {RACE_ROUNDS}번 중 열기가 먼저(부모=조부모로 올라감) {first_parent}번 · 닫기가 먼저(부모 null) {parent_closed}번")
    ids = cards_of(A, h)
    dangling = [c["id"] for c in ids.values() if c["parentId"] is not None and c["parentId"] not in ids]
    chk("탁자 전체에 없는 카드를 부모로 가리키는 카드가 없음", not dangling, dangling[:5])


def race_go():
    A = E.A
    nf = [str(i) for i in E.nf]
    h = new_board(A, "race-go")
    F = must_open(h, kind="folder", nodeId=E.nf[0])
    targets = E.nf[1:21]
    res = run_threads([lambda t=t: goc(F["id"], nodeId=t) for t in targets])
    codes = [r[0] if isinstance(r, tuple) else r for r in res]
    chk("같은 카드를 동시에 20번 이동: 전부 2xx", all(isinstance(c, int) and ok(c) for c in codes), codes)
    cur = D(getc(F["id"])[1])
    b, f = state_of(cur)
    chk(f"기록 합이 {HISTMAX} 이하 · fwd는 비어 있음", len(b) + len(f) <= HISTMAX and f == [], (len(b), len(f)))
    chk("rev가 이동 횟수만큼(+20) 올랐고 응답의 rev가 서로 다름", cur.get("rev") == F["rev"] + 20 and len({D(r[1]).get("rev") for r in res if isinstance(r, tuple)}) == 20, (cur.get("rev"), F["rev"]))
    seen = [entry(cur)]
    ends = None
    for _ in range(40):
        s, c = goc(F["id"], step="back")
        if not ok(s):
            ends = s
            break
        seen.append(entry(D(c)))
    want = {nf[0]} | {str(t) for t in targets}
    chk("뒤로를 끝까지 누르면 지나온 곳 21곳이 빠짐없이·겹치지 않게 나옴(처음 폴더가 마지막)", ends == 400 and set(seen) == want and len(seen) == len(want) and seen[-1] == nf[0], (ends, len(seen), sorted(want - set(seen))))
    # 같은 카드에서 뒤로·앞으로·이동을 섞어 동시에 -> 기록 모양이 깨지지 않음
    F2 = must_open(h, kind="folder", nodeId=E.nf[0], at={"x": 50000, "y": 0})
    for t in E.nf[1:6]:
        goc(F2["id"], nodeId=t)
    fns = [lambda: goc(F2["id"], step="back") for _ in range(4)] + [lambda: goc(F2["id"], step="fwd") for _ in range(4)] + [lambda t=t: goc(F2["id"], nodeId=t) for t in E.nf[6:10]]
    res = run_threads(fns)
    codes = [r[0] if isinstance(r, tuple) else r for r in res]
    cur = D(getc(F2["id"])[1])
    b, f = state_of(cur)
    allowed = {nf[i] for i in range(0, 10)} | {""}
    chk("이동·뒤로·앞으로를 섞어 동시에: 서버 오류(5xx) 없음 · 기록 합 20 이하 · 기록에 모르는 값 없음", all(isinstance(c, int) and (ok(c) or c == 400) for c in codes) and len(b) + len(f) <= HISTMAX and set(b + f + [entry(cur)]) <= allowed, (codes, len(b), len(f)))


# ---- 노드 삭제와의 경합(잠금 순서: 탁자 행 -> 카드 행 -> 노드 행). 5xx와 요청 시간(SLOW) 둘 다 본다 ----
def race_go_vs_delete():
    A = E.A
    h = new_board(A, "race-go-del")
    t = view_tab(A, h)
    M = mk_node(A, "FOLDER", uniq("rgd-m"))
    recs = []
    for i in range(RACE_ROUNDS):
        n = mk_node(A, "FOLDER", uniq("rgd-n"))
        sub = mk_node(A, "FOLDER", uniq("rgd-s"), parent=n)
        x = must_open(h, kind="folder", nodeId=M, at={"x": 300000 + i * 600, "y": 0})
        time.sleep(0.05)  # 준비 신호가 다 온 뒤에 표시
        m0 = t.mark()
        (sg, _, dg), (sd, _, dd) = race([lambda: goc(x["id"], tab=t.tab_id, nodeId=sub), lambda: A.call("DELETE", f"/nodes/{n}", tab=t.tab_id)])
        s2, c2 = getc(x["id"])
        recs.append(dict(x=x["id"], m0=m0, go=sg, dele=sd, after=s2, node=D(c2).get("nodeId"), dt=max(dg, dd)))
    time.sleep(0.8)
    R = len(recs)
    chk(f"이동 대 노드 삭제 {R}번 동시: go 응답은 200·404만 · 노드 삭제 200 · 5xx 없음", all(r["go"] in (200, 404) and r["dele"] == 200 for r in recs), [(r["go"], r["dele"]) for r in recs if not (r["go"] in (200, 404) and r["dele"] == 200)][:5])
    slow = max(r["dt"] for r in recs)
    chk(f"이동 대 노드 삭제: 가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}초")
    wrong = [(r["x"], r["go"], r["after"], r["node"]) for r in recs if not ((r["after"] == 404 and r["go"] == 200) or (r["after"] == 200 and r["go"] == 404 and r["node"] == M))]
    chk("이동 대 노드 삭제: X가 남았으면 nodeId = 살아 있는 폴더(M)·go 404 / 사라졌으면 GET 404·go 200", not wrong, wrong[:3])
    gone = [r for r in recs if r["after"] == 404]
    miss = [(r["x"], count_frames(t, r["m0"], h, r["x"])) for r in gone if count_frames(t, r["m0"], h, r["x"]) < 2]
    chk("이동 대 노드 삭제: X가 사라진 경우 탭이 X의 id가 든 CARDS:CHANGE를 이동·사라짐 두 번 받음", not miss, miss[:3])
    stray = [r["x"] for r in recs if r["after"] == 200 and count_frames(t, r["m0"], h, r["x"])]
    chk("이동 대 노드 삭제: X가 남은 경우(이동이 거절됨) X의 신호 없음", not stray, stray[:3])
    note(f"이동-노드 삭제 경합 {R}번 중 이동이 먼저(카드가 사라짐) {len(gone)}번 · 삭제가 먼저(이동 404) {R - len(gone)}번")


def race_back_vs_delete():
    A = E.A
    h = new_board(A, "race-back-del")
    t = view_tab(A, h)
    M, M2 = mk_node(A, "FOLDER", uniq("rbd-m")), mk_node(A, "FOLDER", uniq("rbd-m2"))
    recs = []
    for i in range(RACE_ROUNDS):
        n = mk_node(A, "FOLDER", uniq("rbd-n"))
        v = i % 3  # 0: 기록 [n] / 1: 기록 [M, n] / 2: 기록 ["", n](루트 목록)
        at = {"x": 300000 + i * 600, "y": 0}
        x = must_open(h, kind="folder", nodeId=(n if v == 0 else M if v == 1 else None), at=at)
        if v == 0:
            goc(x["id"], nodeId=M2)
        elif v == 1:
            goc(x["id"], nodeId=n)
            goc(x["id"], nodeId=M2)
        else:
            goc(x["id"], nodeId=n)
            goc(x["id"], nodeId=M2)
        time.sleep(0.05)
        m0 = t.mark()
        (ss, _, ds), (sd, _, dd) = race([lambda: goc(x["id"], tab=t.tab_id, step="back"), lambda: A.call("DELETE", f"/nodes/{n}", tab=t.tab_id)])
        s2, c2 = getc(x["id"])
        recs.append(dict(x=x["id"], m0=m0, step=ss, dele=sd, after=s2, node=D(c2).get("nodeId"), dt=max(ds, dd), v=v, n=n))
    time.sleep(0.8)
    R = len(recs)
    ok_codes = lambda r: r["step"] in (200, 400, 404) and r["dele"] == 200
    chk(f"뒤로 대 노드 삭제 {R}번 동시: step 응답은 200·400·404만 · 노드 삭제 200 · 5xx 없음", all(ok_codes(r) for r in recs), [(r["step"], r["dele"]) for r in recs if not ok_codes(r)][:5])
    slow = max(r["dt"] for r in recs)
    chk(f"뒤로 대 노드 삭제: 가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}초")
    alive = {M, M2, None}
    wrong = [(r["x"], r["v"], r["step"], r["after"], r["node"]) for r in recs if r["after"] == 200 and r["node"] not in alive]
    chk("뒤로 대 노드 삭제: X가 남았으면 nodeId = 살아 있는 폴더이거나 null(루트 목록) — 지워진 폴더가 아님", not wrong, wrong[:3])
    gone = [r for r in recs if r["after"] == 404]
    chk("뒤로 대 노드 삭제: X가 사라진 경우는 뒤로가 먼저 성공해 지워질 폴더로 돌아간 때뿐(step 200)", all(r["step"] == 200 for r in gone), [(r["x"], r["step"]) for r in gone if r["step"] != 200][:3])
    miss = [(r["x"], count_frames(t, r["m0"], h, r["x"])) for r in gone if count_frames(t, r["m0"], h, r["x"]) < 2]
    chk("뒤로 대 노드 삭제: X가 사라진 경우 탭이 X의 id가 든 CARDS:CHANGE를 뒤로·사라짐 두 번 받음", not miss, miss[:3])
    note(f"뒤로-노드 삭제 경합 {R}번 중 뒤로가 먼저(카드가 사라짐) {len(gone)}번 · 삭제가 먼저 {R - len(gone)}번 (기록 모양 3가지를 돌아가며)")


def race_open_vs_delete():
    A = E.A
    h = new_board(A, "race-open-del")
    t = view_tab(A, h)
    recs = []
    for i in range(RACE_ROUNDS):
        n = mk_node(A, "FOLDER", uniq("rod-n"))
        time.sleep(0.05)
        m0 = t.mark()
        (so, bo, do), (sd, _, dd) = race([lambda: openc(h, tab=t.tab_id, kind="folder", nodeId=n, at={"x": 300000 + i * 600, "y": 0}), lambda: A.call("DELETE", f"/nodes/{n}", tab=t.tab_id)])
        cid = D(bo).get("id") if so == 201 else None
        recs.append(dict(open=so, dele=sd, cid=cid, m0=m0, n=n, dt=max(do, dd), after=getc(cid)[0] if cid else None))
    time.sleep(0.8)
    R = len(recs)
    chk(f"열기 대 노드 삭제 {R}번 동시: 열기는 201·404만 · 노드 삭제 200 · 5xx 없음", all(r["open"] in (201, 404) and r["dele"] == 200 for r in recs), [(r["open"], r["dele"]) for r in recs if not (r["open"] in (201, 404) and r["dele"] == 200)][:5])
    slow = max(r["dt"] for r in recs)
    chk(f"열기 대 노드 삭제: 가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}초")
    left = [(c["id"], c["nodeId"]) for c in board_of(A, h)["cards"] if c["nodeId"] in {r["n"] for r in recs}]
    chk("열기 대 노드 삭제: 끝난 뒤 그 탁자에 지워진 노드를 보는 카드가 없음", not left, left[:3])
    opened = [r for r in recs if r["open"] == 201]
    chk("열기 대 노드 삭제: 열기가 201이었던 카드는 모두 사라졌음(GET 404)", all(r["after"] == 404 for r in opened), [(r["cid"], r["after"]) for r in opened if r["after"] != 404][:3])
    miss = [(r["cid"], count_frames(t, r["m0"], h, r["cid"])) for r in opened if count_frames(t, r["m0"], h, r["cid"]) < 2]
    chk("열기 대 노드 삭제: 201이었던 카드의 id가 든 CARDS:CHANGE를 열림·사라짐 두 번 받음", not miss, miss[:3])
    note(f"열기-노드 삭제 경합 {R}번 중 열기가 먼저(201 뒤 사라짐) {len(opened)}번 · 삭제가 먼저(열기 404) {R - len(opened)}번")


def race_delete_two():
    A = E.A
    hx, hy = new_board(A, "race-del2-x"), new_board(A, "race-del2-y")
    recs = []
    for i in range(RACE_ROUNDS):
        n1, n2 = mk_node(A, "FOLDER", uniq("rd2-a")), mk_node(A, "FOLDER", uniq("rd2-b"))
        at = {"x": 300000 + i * 1200, "y": 0}
        cs = [must_open(hx, kind="folder", nodeId=n1, at=at), must_open(hx, kind="folder", nodeId=n2, at={"x": at["x"], "y": 600}),
              must_open(hy, kind="folder", nodeId=n1, at=at), must_open(hy, kind="folder", nodeId=n2, at={"x": at["x"], "y": 600})]
        (s1, _, d1), (s2, _, d2) = race([lambda: A.call("DELETE", f"/nodes/{n1}"), lambda: A.call("DELETE", f"/nodes/{n2}")])
        recs.append(dict(codes=(s1, s2), dt=max(d1, d2), left=[c["id"] for c in cs if getc(c["id"])[0] != 404]))
    R = len(recs)
    chk(f"노드 삭제 둘(카드가 탁자 둘 모두에) {R}번 동시: 둘 다 200 · 5xx 없음", all(r["codes"] == (200, 200) for r in recs), [r["codes"] for r in recs if r["codes"] != (200, 200)][:5])
    slow = max(r["dt"] for r in recs)
    chk(f"노드 삭제 둘: 가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}초")
    chk("노드 삭제 둘: 카드 넷이 모두 사라짐", all(not r["left"] for r in recs), [r["left"] for r in recs if r["left"]][:3])
    chk("노드 삭제 둘: 두 탁자에 남은 카드 = 모아 보기 카드뿐", [c["kind"] for c in board_of(A, hx)["cards"]] == ["root"] and [c["kind"] for c in board_of(A, hy)["cards"]] == ["root"], "")


def race_close_vs_delete():
    A = E.A
    h = new_board(A, "race-close-del")
    M = mk_node(A, "FOLDER", uniq("rcd-m"))
    recs = []
    for i in range(RACE_ROUNDS):
        n = mk_node(A, "FOLDER", uniq("rcd-n"))
        gp = must_open(h, kind="folder", nodeId=M, at={"x": 300000 + i * 4000, "y": 0})
        a = must_open(h, kind="folder", nodeId=n, parentId=gp["id"])
        c = must_open(h, kind="folder", nodeId=M, parentId=a["id"])
        (sc, _, dc), (sd, _, dd) = race([lambda: closec(a["id"]), lambda: A.call("DELETE", f"/nodes/{n}")])
        sc2, cc = getc(c["id"])
        recs.append(dict(close=sc, dele=sd, parent=D(cc).get("parentId"), cs=sc2, a=a["id"], gp=gp["id"], a_after=getc(a["id"])[0], dt=max(dc, dd)))
    R = len(recs)
    chk(f"닫기 대 노드 삭제 {R}번 동시: 닫기는 200·404만 · 노드 삭제 200 · 5xx 없음", all(r["close"] in (200, 404) and r["dele"] == 200 for r in recs), [(r["close"], r["dele"]) for r in recs if not (r["close"] in (200, 404) and r["dele"] == 200)][:5])
    slow = max(r["dt"] for r in recs)
    chk(f"닫기 대 노드 삭제: 가장 느린 요청 {slow:.2f}초 ≤ {SLOW}초(서로 기다리다 멈추지 않음)", slow <= SLOW, f"{slow:.2f}초")
    chk("닫기 대 노드 삭제: 끝난 뒤 닫으려던 카드 a는 사라졌음", all(r["a_after"] == 404 for r in recs), [r["a"] for r in recs if r["a_after"] != 404][:3])
    bad = [(r["a"], r["parent"], r["gp"]) for r in recs if r["cs"] != 200 or r["parent"] not in (r["gp"], None) or r["parent"] == r["a"]]
    chk("닫기 대 노드 삭제: 남은 자식 c의 parentId = a의 부모(닫기가 먼저) 또는 null(노드 삭제가 먼저) — a의 id로 안 남음", not bad, bad[:3])
    mism = [(r["a"], r["close"], r["parent"], r["gp"]) for r in recs if (r["close"] == 200) != (r["parent"] == r["gp"])]
    chk("닫기 대 노드 삭제: 닫기 200이면 c의 부모 = a의 부모 · 닫기 404(노드 삭제가 먼저)면 null", not mism, mism[:3])
    first = sum(r["close"] == 200 for r in recs)
    note(f"닫기-노드 삭제 경합 {R}번 중 닫기가 먼저 {first}번 · 노드 삭제가 먼저 {R - first}번")


def race_first_boards():
    D_ = E.make_user(uniq("supervisorchk-d"))
    res = run_threads([lambda: D_.call("GET", "/boards") for _ in range(10)])
    ok_all = all(isinstance(r, tuple) and r[0] == 200 and len(r[1]) == 1 for r in res)
    hashes = {r[1][0]["hash"] for r in res if isinstance(r, tuple) and r[0] == 200 and r[1]}
    chk("새 계정이 처음 GET /boards를 동시에 10번: 전부 200 · 탁자 하나 · 모두 같은 hash", ok_all and len(hashes) == 1, [(r[0], len(r[1])) if isinstance(r, tuple) and isinstance(r[1], list) else r for r in res])
    rb = board_of(D_, next(iter(hashes))) if hashes else {}
    roots = [c for c in rb.get("cards", []) if c["kind"] == "root"]
    chk("그 탁자의 모아 보기 카드는 한 장뿐", len(rb.get("cards", [])) == 1 and len(roots) == 1, [c["kind"] for c in rb.get("cards", [])])
    n = psql(f"SELECT count(*) FROM boards WHERE owner_user_id = {D_.uid}")
    chk("DB에도 그 계정의 탁자가 하나", n == "1", n)


# ============================================================ 카드 이름 (REF-react-rework-s1.md "카드 이름")
def namec(i, c=None, tab="", name=""):
    return (c or E.A).call("PUT", f"/cards/{i}/name", {"name": name}, tab=tab)


def name_basic():
    A = E.A
    h = new_board(A, "name-basic")
    c0 = must_open(h, kind="folder", at={"x": 0, "y": 5000})
    c9 = must_open(h, kind="folder", at={"x": 20000, "y": 5000})  # 이름이 옮겨 붙지 않는지 보는 다른 카드
    cid = c0["id"]
    chk("새 카드의 name = null(키는 있고 값이 없음)", "name" in c0 and c0["name"] is None, c0.get("name", "<없음>"))
    s, c1 = namec(cid, name="서류함")
    c1 = D(c1)
    chk("주인이 이름 붙임 = 200 · 응답 name = 붙인 이름", s == 200 and c1.get("name") == "서류함", (s, c1))
    chk("이름을 붙이면 rev +1", c1.get("rev") == c0["rev"] + 1, (c1.get("rev"), c0["rev"]))
    keep = ("id", "boardId", "kind", "parentId", "x", "y", "w", "h", "z", "zoneId", "nodeId", "processUid", "instance", "path", "state", "createdBy")
    chk("이름 말고 다른 값(자리·크기·종류·참조·기록)은 그대로", all(c1.get(k) == c0.get(k) for k in keep), {k: (c0.get(k), c1.get(k)) for k in keep if c1.get(k) != c0.get(k)})
    s, g = getc(cid)
    chk("GET /cards/:id에도 name · 응답과 같음", s == 200 and D(g).get("name") == "서류함" and g == c1, (s, g))
    lst = cards_of(A, h)
    chk("GET /boards/:hash 카드 목록에도 name · GET /cards/:id와 같음", lst.get(cid, {}).get("name") == "서류함" and lst.get(cid) == g, lst.get(cid))
    chk("다른 카드의 name은 그대로 null(이름이 옮겨 붙지 않음)", lst[c9["id"]]["name"] is None and all(x["name"] is None for i, x in lst.items() if i != cid), {i: x["name"] for i, x in lst.items()})
    s, c2 = namec(cid, name="바꾼 이름")
    chk("이름을 다시 바꿈 = 200 · 새 이름 · rev +1", s == 200 and D(c2).get("name") == "바꾼 이름" and D(c2).get("rev") == c1["rev"] + 1, (s, c2))
    # 글자 그대로 저장(따옴표·꺾쇠·& · 이모지 · 글자 사이 공백)
    for label, nm in (("따옴표·꺾쇠·&", "<b>\"x\" & 'y'</b>"), ("이모지", "작업 🚀 메모"), ("글자 사이 공백 두 칸", "가  나"), ("슬래시·역슬래시", "a/b\\c")):
        s, c3 = namec(cid, name=nm)
        chk(f"이름 글자가 그대로 저장됨: {label}", s == 200 and D(c3).get("name") == nm and D(getc(cid)[1]).get("name") == nm, (s, D(c3).get("name"), nm))
    # 종류마다 붙음(모아 보기 카드 포함)
    cards = {
        "folder": c9,
        "device": dev_card(h),
        "image": dev_card(h, kind="image", path="/a.png"),
        "video": dev_card(h, kind="video", path="/a.mp4"),
        "root": root_of(A, h),
    }
    for k, cd in cards.items():
        before = D(getc(cd["id"])[1])
        s, r = namec(cd["id"], name=f"이름-{k}")
        chk(f"{k} 카드도 이름이 붙음 = 200 · name · rev +1", s == 200 and D(r).get("name") == f"이름-{k}" and D(r).get("rev") == before.get("rev", -9) + 1, (s, r))
    lst2 = cards_of(A, h)
    chk("한 탁자의 종류마다 따로 저장(서로 안 섞임)", all(lst2[cd["id"]]["name"] == f"이름-{k}" for k, cd in cards.items()), {k: lst2[cd["id"]]["name"] for k, cd in cards.items()})


def name_trim():
    A = E.A
    h = new_board(A, "name-trim")
    cid = must_open(h, kind="folder", at={"x": 0, "y": 5000})["id"]
    s, b = namec(cid, name="   앞뒤 공백   ")
    chk("앞뒤 공백을 지우고 저장", s == 200 and D(b).get("name") == "앞뒤 공백" and D(getc(cid)[1]).get("name") == "앞뒤 공백", (s, D(b).get("name")))
    s, b = namec(cid, name="  가  나  ")
    chk("가운데 공백은 그대로(\"  가  나  \" -> \"가  나\")", s == 200 and D(b).get("name") == "가  나", (s, D(b).get("name")))
    s, b = namec(cid, name="\t탭·줄바꿈\n ")
    chk("앞뒤의 탭·줄바꿈도 공백으로 보고 지움", s == 200 and D(b).get("name") == "탭·줄바꿈", (s, D(b).get("name")), extra=True)
    rev = D(getc(cid)[1])["rev"]
    s, b = namec(cid, name="     ")
    chk("공백만 보냄 = 200 · name = null(자동 제목) · rev +1", s == 200 and D(b).get("name", "<없음>") is None and D(b).get("rev") == rev + 1, (s, b))
    chk("공백만 보낸 뒤 GET·목록도 null", D(getc(cid)[1]).get("name", "<없음>") is None and cards_of(A, h)[cid]["name"] is None, "")
    namec(cid, name="다시 붙임")
    rev = D(getc(cid)[1])["rev"]
    s, b = namec(cid, name="")
    chk("\"\" 를 보냄 = 200 · name = null(자동 제목으로 되돌림) · rev +1", s == 200 and D(b).get("name", "<없음>") is None and D(b).get("rev") == rev + 1, (s, b))
    chk("\"\" 뒤 GET·목록도 null", D(getc(cid)[1]).get("name", "<없음>") is None and cards_of(A, h)[cid]["name"] is None, "")
    rev = D(getc(cid)[1])["rev"]
    s, b = namec(cid, name="")
    chk("이미 null인 카드에 \"\" = 200 · rev 그대로(바뀐 게 없음)", s == 200 and D(b).get("rev") == rev and D(b).get("name", "<없음>") is None, (s, b))
    # 이름 칸이 없거나 null인 본문(약속에 없음 — 서버가 어떻게 하는지만 적어 둠)
    namec(cid, name="지울 이름")
    s1, b1 = A.call("PUT", f"/cards/{cid}/name", {})
    note(f"본문 {{}}(name 칸 없음) -> {s1} · name={D(b1).get('name', '<없음>')!r}")
    namec(cid, name="지울 이름")
    s2, b2 = A.call("PUT", f"/cards/{cid}/name", {"name": None})
    note(f"본문 {{name: null}} -> {s2} · name={D(b2).get('name', '<없음>')!r}")
    s3, b3 = A.call("PUT", f"/cards/{cid}/name", {"name": 5})
    chk("name이 글자가 아닌 값(숫자) = 400", s3 == 400, (s3, b3), extra=True)


def name_limit():
    A = E.A
    h = new_board(A, "name-limit")
    cid = must_open(h, kind="folder", at={"x": 0, "y": 5000})["id"]
    s, b = namec(cid, name="a" * 64)
    chk("영문 64자 = 200 · 그대로 저장", s == 200 and D(b).get("name") == "a" * 64, (s, len(str(D(b).get("name")))))
    cur = D(getc(cid)[1])
    s, b = namec(cid, name="a" * 65)
    chk("영문 65자 = 400", s == 400, (s, b))
    after = D(getc(cid)[1])
    chk("거절된 뒤 이름·rev 그대로(64자 이름이 남음)", after.get("name") == "a" * 64 and after.get("rev") == cur.get("rev"), (after.get("name"), after.get("rev"), cur.get("rev")))
    s, b = namec(cid, name="가" * 64)
    chk("한글 64자(192바이트) = 200 · 그대로 저장(바이트가 아니라 글자 수)", s == 200 and D(b).get("name") == "가" * 64, (s, len(str(D(b).get("name")))))
    cur = D(getc(cid)[1])
    s, b = namec(cid, name="가" * 65)
    chk("한글 65자 = 400", s == 400, (s, b))
    after = D(getc(cid)[1])
    chk("거절된 뒤(한글) 이름·rev 그대로", after.get("name") == "가" * 64 and after.get("rev") == cur.get("rev"), (after.get("name"), after.get("rev")))
    s, b = namec(cid, name="😀" * 64)
    chk("이모지 64개(글자 하나 = 4바이트) = 200 · 그대로 저장", s == 200 and D(b).get("name") == "😀" * 64, (s, len(str(D(b).get("name")))), extra=True)
    s, b = namec(cid, name="😀" * 65)
    chk("이모지 65개 = 400", s == 400, s, extra=True)
    s, b = namec(cid, name="가" * 1000)
    chk("1000자 = 400", s == 400, s)
    # 앞뒤 공백을 지우기 전 길이로 재는지(약속에 없음 — 관찰만)
    s, b = namec(cid, name=" " + "나" * 64 + " ")
    note(f"공백 둘 + 64자(지우면 64자, 지우기 전 66자) -> {s} · 저장된 길이 {len(D(b).get('name') or '')}")


def name_same():
    A = E.A
    h = new_board(A, "name-same")
    cid = must_open(h, kind="folder", at={"x": 0, "y": 5000})["id"]
    t1, t2, t3 = Tab(A), Tab(A), Tab(A)
    E.tabs += [t1, t2, t3]
    t1.view(h)
    t2.view(h)
    # t3 = TAB:VIEW를 안 보냄
    T1 = t1.tab_id
    namec(cid, tab=T1, name="같은 값")
    time.sleep(0.5)
    before = D(getc(cid)[1])
    r = watch("같은 이름을 다시 보냄", lambda: namec(cid, tab=T1, name="같은 값"), h, [], [t1, t2, t3])
    chk("같은 이름을 다시 보냄 = 200 · rev 그대로 · 응답이 카드 그대로", r[0] == 200 and D(r[1]).get("rev") == before["rev"] and r[1] == before, (r[0], D(r[1]).get("rev"), before["rev"]))
    r = watch("앞뒤 공백만 다른 같은 이름", lambda: namec(cid, tab=T1, name="  같은 값  "), h, [], [t1, t2, t3])
    chk("공백만 다른 같은 이름 = 200 · rev 그대로", r[0] == 200 and D(r[1]).get("rev") == before["rev"], (r[0], D(r[1]).get("rev"), before["rev"]))
    after = D(getc(cid)[1])
    chk("같은 값을 두 번 보낸 뒤 updatedAt도 그대로", after.get("updatedAt") == before.get("updatedAt"), (after.get("updatedAt"), before.get("updatedAt")), extra=True)
    # null -> "" / 공백 = 같은 값(null)
    namec(cid, tab=T1, name="")
    time.sleep(0.5)
    cur = D(getc(cid)[1])
    r = watch("이름 없는 카드에 \"\"", lambda: namec(cid, tab=T1, name=""), h, [], [t1, t2, t3])
    chk("이름 없는 카드에 \"\" = 200 · rev 그대로", r[0] == 200 and D(r[1]).get("rev") == cur["rev"], (r[0], D(r[1]).get("rev"), cur["rev"]))
    r = watch("이름 없는 카드에 공백만", lambda: namec(cid, tab=T1, name="  "), h, [], [t1, t2, t3])
    chk("이름 없는 카드에 공백만 = 200 · rev 그대로", r[0] == 200 and D(r[1]).get("rev") == cur["rev"], (r[0], D(r[1]).get("rev"), cur["rev"]))


def name_signal():
    A, B = E.A, E.B
    t1, t2, t3, t4, tb = Tab(A), Tab(A), Tab(A), Tab(A), Tab(B)
    E.tabs += [t1, t2, t3, t4, tb]
    hx, hy = new_board(A, "name-sigX"), new_board(A, "name-sigY")
    cx = must_open(hx, kind="folder", at={"x": 0, "y": 5000})["id"]
    t1.view(hx)
    t2.view(hx)
    t4.view(hy)  # 다른 탁자
    tb.view(hx)  # 남의 탁자 hash(받으면 안 됨)
    # t3 = TAB:VIEW를 안 보냄
    yes, no = [t1, t2], [t3, t4, tb]
    T1 = t1.tab_id
    watch("이름 붙이기", lambda: namec(cx, tab=T1, name="첫 이름"), hx, yes, no, want_ids=[cx], by=T1)
    watch("이름 바꾸기", lambda: namec(cx, tab=T1, name="둘째 이름"), hx, yes, no, want_ids=[cx], by=T1)
    watch("공백이 붙은 새 이름", lambda: namec(cx, tab=T1, name="  셋째 이름 "), hx, yes, no, want_ids=[cx], by=T1)
    watch("이름 지우기(\"\" = 자동 제목으로)", lambda: namec(cx, tab=T1, name=""), hx, yes, no, want_ids=[cx], by=T1)
    watch("다른 탭(t2)이 이름을 바꿈 -> 요청 탭이 아닌 쪽 by", lambda: namec(cx, tab=t2.tab_id, name="t2가 바꿈"), hx, yes, no, want_ids=[cx], by=t2.tab_id)
    watch("X-Tab-Id 없이 이름 바꾸기", lambda: namec(cx, name="탭 없이"), hx, yes, no, want_ids=[cx], by="")
    # 신호가 없어야 하는 것
    watch("같은 이름 다시", lambda: namec(cx, tab=T1, name="탭 없이"), hx, [], [t1, t2, t3, t4, tb])
    watch("거절된 이름(65자)", lambda: namec(cx, tab=T1, name="x" * 65), hx, [], [t1, t2, t3, t4, tb])
    watch("남(B)의 이름 바꾸기 시도(404)", lambda: namec(cx, c=B, tab=tb.tab_id, name="침입"), hx, [], [t1, t2, t3, t4, tb])
    # 이름을 바꾸면 그 사이 카드 자리는 신호에 안 섞임(ids = 그 카드 하나)
    cz = must_open(hx, kind="folder", at={"x": 30000, "y": 5000})["id"]
    time.sleep(0.5)
    watch("카드가 둘인 탁자에서 한 카드만 이름 바꿈 -> ids에 그 카드만", lambda: namec(cz, tab=T1, name="이쪽만"), hx, yes, no, want_ids=[cz], by=T1)
    # 탁자를 읽어도 새 이름이 보임(신호를 놓친 탭이 다시 읽는 경우)
    chk("신호 뒤 다시 읽은 탁자의 이름 = 방금 이름", cards_of(A, hx)[cz]["name"] == "이쪽만" and cards_of(A, hx)[cx]["name"] == "탭 없이", {i: x["name"] for i, x in cards_of(A, hx).items()})


def name_keep():
    A = E.A
    h = new_board(A, "name-keep")
    f = must_open(h, kind="folder", at={"x": 0, "y": 5000})
    cid = f["id"]
    namec(cid, name="남아야 함")

    def named():
        return D(getc(cid)[1]).get("name")

    s, c = patchc(cid, x=77)
    chk("자리 바꾸기(PATCH x) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    s, c = patchc(cid, w=333, h=222)
    chk("크기 바꾸기(PATCH w·h) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    must_open(h, kind="folder", at={"x": 20000, "y": 5000})  # cid가 맨 앞이 아니게
    time.sleep(0.3)
    s, c = patchc(cid, front=True)
    chk("맨 앞으로(front) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    s, c = goc(cid, nodeId=E.nf[0])
    chk("폴더 카드 안 이동(go nodeId) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    s, c = goc(cid, nodeId=E.nf[1])
    s, c = goc(cid, step="back")
    chk("폴더 카드 뒤로(go step back) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    s, c = goc(cid, step="fwd")
    chk("폴더 카드 앞으로(go step fwd) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    s, c = goc(cid, root=True)
    chk("폴더 카드 루트 목록으로(go root) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "남아야 함" and named() == "남아야 함", (s, D(c).get("name")))
    d = dev_card(h)
    namec(d["id"], name="장비 이름")
    s, c = goc(d["id"], path="/a")
    chk("장비 카드 안 이동(go path) 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "장비 이름" and D(getc(d["id"])[1]).get("name") == "장비 이름", (s, D(c).get("name")))
    s, c = goc(d["id"], step="back")
    chk("장비 카드 뒤로 뒤에도 이름이 남음", ok(s) and D(c).get("name") == "장비 이름", (s, D(c).get("name")))
    # 이름 -> rev는 이름·자리 모두 한 줄(rev가 모든 변경에서 오름)
    r0 = D(getc(cid)[1])["rev"]
    s, c = namec(cid, name="rev 확인")
    r1 = D(c).get("rev")
    s, c = patchc(cid, x=88)
    chk("이름 -> 자리 순서로 바꿔도 rev가 매번 +1", r1 == r0 + 1 and D(c).get("rev") == r1 + 1, (r0, r1, D(c).get("rev")))
    # 닫으면 이름도 같이 사라지고, 같은 자리에 다시 열면 이름 없음
    chk("카드를 닫음 = 200 · 목록에서 사라짐", ok(closec(cid)[0]) and cid not in cards_of(A, h), "")
    again = must_open(h, kind="folder", at={"x": 0, "y": 5000})
    chk("같은 자리에 새로 연 카드의 name = null(이전 이름이 안 남음)", again["name"] is None, again.get("name"))
    # 닫기(자식이 올라감)에서도 자식의 이름은 그대로
    p = must_open(h, kind="folder", at={"x": 40000, "y": 5000})
    k = must_open(h, kind="folder", parentId=p["id"])
    namec(k["id"], name="자식 이름")
    closec(p["id"])
    chk("부모 카드를 닫아도 자식 카드의 이름이 남음", D(getc(k["id"])[1]).get("name") == "자식 이름", getc(k["id"]))


def name_foreign():
    A, B = E.A, E.B
    h = new_board(A, "name-foreign")
    cid = must_open(h, kind="folder", at={"x": 0, "y": 5000})["id"]
    namec(cid, name="주인이 붙임")
    cur = D(getc(cid)[1])
    s, b = namec(cid, c=B, name="침입")
    chk("다른 계정(구역 없음)이 이름 바꾸기 = 404(다른 카드 API와 같은 판정)", s == 404, (s, b))
    after = D(getc(cid)[1])
    chk("거절 뒤 이름·rev 그대로", after.get("name") == "주인이 붙임" and after.get("rev") == cur.get("rev"), (after.get("name"), after.get("rev"), cur.get("rev")))
    chk("다른 계정이 \"\"로 지우려 해도 404 · 이름 그대로", namec(cid, c=B, name="")[0] == 404 and D(getc(cid)[1]).get("name") == "주인이 붙임", "")
    s, b = namec(999999999, name="없는 카드")
    chk("없는 카드 id에 이름 바꾸기 = 404", s == 404, (s, b))
    s, b = A.call("PUT", "/cards/abc/name", {"name": "x"})
    chk("카드 id가 숫자가 아님(abc) = 4xx", reject(s), (s, b), extra=True)
    # 세션 없는 요청
    anon = Client()
    s, b = anon.call("PUT", f"/cards/{cid}/name", {"name": "비로그인"})
    chk("로그인 안 한 요청 = 401", s == 401, (s, b), extra=True)
    chk("로그인 안 한 요청 뒤에도 이름 그대로", D(getc(cid)[1]).get("name") == "주인이 붙임", "")
    # 남의 탁자의 카드 id를 내 탁자 것처럼: B도 자기 카드에는 붙일 수 있음(대조)
    hb = B.call("GET", "/boards")[1][0]["hash"]
    cb = must_open(hb, c=B, kind="folder", at={"x": 0, "y": 5000})["id"]
    s, b = namec(cb, c=B, name="B의 이름")
    chk("대조: B는 자기 탁자의 카드에 이름을 붙임 = 200", s == 200 and D(b).get("name") == "B의 이름", (s, b))
    chk("대조: A가 B의 카드에 이름 바꾸기 = 404 · B의 이름 그대로", namec(cb, name="침입")[0] == 404 and D(getc(cb, B)[1]).get("name") == "B의 이름", "")
    # 종류가 다른 요청 방식(PATCH·POST)은 이름 길이 아님: PATCH 본문의 name은 무시되고 이름이 바뀌지 않음(약속 밖)
    s, b = patchc(cid, name="PATCH로")
    chk("PATCH /cards/:id 본문의 name으로는 이름이 안 바뀜(전용 PUT만)", D(getc(cid)[1]).get("name") == "주인이 붙임", (s, D(getc(cid)[1]).get("name")), extra=True)


GROUPS = [
    ("boards", "탁자", [boards_basic, boards_limit, boards_foreign]),
    ("open", "카드 열기", [open_shape, open_refs, open_nodes]),
    ("place", "자리 계산", [place_dirs, place_at, place_random]),
    ("size", "자리·크기", [size_basic, size_front]),
    ("go", "카드 안 이동", [go_folder, go_device]),
    ("close", "닫기", [close_chain, close_node_delete, close_node_orphans]),
    ("signal", "신호", [signal_cards, signal_boards, signal_node_delete]),
    ("name", "카드 이름", [name_basic, name_trim, name_limit, name_same, name_signal, name_keep, name_foreign]),
    ("race", "동시", [race_open, race_front, race_front_many, race_close_open, race_go, race_first_boards, race_go_vs_delete, race_back_vs_delete, race_open_vs_delete, race_delete_two, race_close_vs_delete]),
]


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
    if subprocess.run(["ss", "-ltn", f"sport = :{PORT}"], capture_output=True, text=True).stdout.count("LISTEN"):
        sys.exit(f"{PORT} 사용 중")
    t0 = time.time()
    try:
        E.build()
        E.prepare()
        E.start()
        E.setup()
        for key, title, fns in GROUPS:
            if ONLY and key not in ONLY:
                continue
            GROUP[0] = title
            print(f"\n[{title}]", flush=True)
            for fn in fns:
                try:
                    fn()
                except Exception as e:
                    tb = traceback.extract_tb(e.__traceback__)[-1]
                    chk(f"{fn.__name__} 실행 중 예외", False, f"{e!r} (줄 {tb.lineno})")
        GROUP[0] = "전체"
        print("\n[전체]", flush=True)
        chk("시험 내내 서버 오류(5xx) 응답이 한 번도 없었음", not SERVER_ERRORS, SERVER_ERRORS[:5])
        print_table()
        lines = [l for l in Path(E.log).read_text(errors="replace").splitlines() if "panic" in l.lower()]
        if lines:
            print("\n----- supervisor 로그(panic 줄, 마지막 12) -----")
            print("\n".join(l[:240] for l in lines[-12:]))
        print(f"\n걸린 시간 {time.time() - t0:.0f}초")
    finally:
        E.cleanup()
    sys.exit(1 if any(r[2] == "FAIL" for r in RESULTS) else 0)


if __name__ == "__main__":
    main()
