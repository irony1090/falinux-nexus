#!/usr/bin/env python3
# DROPPED(내려 둠) 상태 확인 — 임시 DB·supervisor 5051·worker 하나를 직접 띄워 worker 끊기·재접속 시나리오를 돌리고 항목별 PASS/FAIL 표를 낸다
# 실행: python3 scripts/check/dropped/dropped.py   (필요: docker postgres15, python websockets, go)
# 환경변수: ONLY=1a,1b,1c,2,3,4,5,6,7(골라 실행) RACE_N=20(1c 반복 횟수) RACE_OFFSETS=3,4,5,6,7,8,9(1c에서 kill을 SIGTERM보다 몇 ms 늦게, 음수 = 먼저. -5~+2는 kill이 먼저 끝나 중복이 안 나옴) TRACE=1(1a 타임라인) SHORT_SEC=10 LONG_SEC=45(끊긴 시간) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1(작업 폴더 남김)
import http.cookiejar, json, os, signal, shutil, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
from collections import namedtuple
from pathlib import Path

from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

CORE = Path(__file__).resolve().parents[3] / "apps" / "core"
PORT = 5051
BASE = f"http://127.0.0.1:{PORT}"
API = BASE + "/api"
DB = "nexus_dropchk_tmp"
MAIN = "dropchk"
PW = "pw-1234-check"
UA = "dropchk/1.0"
SHORT = float(os.environ.get("SHORT_SEC", "10"))  # 30초 안
LONG = float(os.environ.get("LONG_SEC", "45"))  # 30초 넘어
ONLY = [s for s in os.environ.get("ONLY", "").split(",") if s]
DROPPED_CODE = 4
TRACE = bool(os.environ.get("TRACE"))  # 1이면 1a의 타임라인·supervisor 로그 줄을 출력(STATUS 4 중복 원인 확인용)

Row = namedtuple("Row", "status exit_code finished kill_forced kill_requested pid")
RESULTS = []  # (시나리오, 항목, 통과, 상세)
UIDS = {}  # 시나리오 -> uid 목록(실패 로그 요점용)


def chk(scn, name, cond, detail=""):
    RESULTS.append((scn, name, bool(cond), str(detail)))
    print(f"  {'PASS' if cond else 'FAIL'}  {name}" + (f"  -- {detail}" if detail else ""), flush=True)
    return bool(cond)


def wait_until(cond, timeout, step=0.2):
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

    def call(self, method, path, body=None, tab="", timeout=20):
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
        try:
            return code, (json.loads(raw) if raw else None)
        except ValueError:
            return code, raw


class Tab:
    # 브라우저 탭 하나 = 구독 소켓. 받은 프레임을 모은다
    def __init__(self, client):
        cookie = "; ".join(f"{c.name}={c.value}" for c in client.jar)
        self.ws = connect(f"ws://127.0.0.1:{PORT}/api/subscribe", additional_headers={"Cookie": cookie}, user_agent_header=UA, open_timeout=5, max_size=None)
        self.frames, self.times, self.tab_id, self.lock = [], [], "", threading.Lock()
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
                    self.times.append(time.time())
                    if f.get("t") == "TAB:ID":
                        self.tab_id = f["d"]["tabId"]
        except (ConnectionClosed, OSError):
            pass

    def statuses(self, uid):
        with self.lock:
            return [f["d"]["status"] for f in self.frames if f.get("t") == "STATUS" and (f.get("d") or {}).get("uid") == uid]

    def status_times(self, uid):
        with self.lock:
            return [(t, f["d"]["status"]) for f, t in zip(self.frames, self.times) if f.get("t") == "STATUS" and (f.get("d") or {}).get("uid") == uid]

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass


class Env:
    def __init__(self):
        # 보관 프로세스 소켓 경로가 107바이트 제한이라 scratchpad(경로가 김) 대신 짧은 /tmp 폴더를 쓴다
        self.work = tempfile.mkdtemp(prefix="dropchk-", dir="/tmp")
        for d in ("bin", "sup", "wrk", "t", "store"):
            os.makedirs(f"{self.work}/{d}")
        self.sup_log, self.wrk_log = f"{self.work}/sup.log", f"{self.work}/wrk.log"
        self.sup = self.worker = self.admin = self.tab = None
        self.script_id = None
        self.pids = set()
        self.t_off = self.t_stop_req = 0.0
        self.sup_starts, self.kill_calls = [], []  # TRACE용 시각

    # ---- 준비·정리 ----
    def build(self):
        for name in ("supervisor", "worker"):
            given = os.environ.get(name.upper() + "_BIN")
            if given:
                setattr(self, name + "_bin", given)
                continue
            out = f"{self.work}/bin/{name}"
            subprocess.run(["go", "build", "-o", out, f"./cmd/{name}"], cwd=CORE, check=True)
            setattr(self, name + "_bin", out)

    def prepare(self):
        psql(f"DROP DATABASE IF EXISTS {DB}", "workspace")
        psql(f"CREATE DATABASE {DB} OWNER irony", "workspace")
        dev = (CORE / "cmd/supervisor/dev.env").read_text().splitlines()
        keep = [l for l in dev if not l.startswith(("PORT=", "IP=", "DB_NAME=", "#PORT="))]
        keep += [f"PORT={PORT}", "IP=127.0.0.1", f"DB_NAME={DB}", 'VIEW_CACHE_DIR=""', f'UPDATE_STORE_DIR="{self.work}/store"']
        self.sup_env = f"{self.work}/sup.env"
        Path(self.sup_env).write_text("\n".join(keep) + "\n")
        os.chmod(self.sup_env, 0o600)

    def cleanup(self):
        self.stop_worker(quiet=True)
        self.stop_sup()
        try:
            pids = [int(p) for p in psql("SELECT DISTINCT pid FROM processes WHERE pid IS NOT NULL").split()]
        except Exception:
            pids = []
        for pid in set(pids) | self.pids:
            if alive(pid) and cmdline(pid).startswith("sleep 3600"):
                os.kill(pid, signal.SIGKILL)
        for p in os.listdir("/proc"):  # 이 작업 폴더의 보관 프로세스·스크립트(명령줄에 폴더 경로가 있는 것)
            if p.isdigit() and int(p) != os.getpid() and self.work in cmdline(int(p)):
                try:
                    os.kill(int(p), signal.SIGKILL)
                except ProcessLookupError:
                    pass
        try:
            psql(f"DROP DATABASE IF EXISTS {DB}", "workspace")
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

    def start_sup(self):
        log = open(self.sup_log, "ab")
        self.sup = subprocess.Popen([self.supervisor_bin, "-env", self.sup_env], cwd=f"{self.work}/sup", stdout=log, stderr=subprocess.STDOUT)
        self.sup_starts.append(time.time())
        if not wait_until(self.http_up, 20):
            raise RuntimeError("supervisor가 안 뜸: " + self.log_tail(self.sup_log))

    def stop_sup(self):
        if self.sup and self.sup.poll() is None:
            self.sup.terminate()
            try:
                self.sup.wait(10)
            except subprocess.TimeoutExpired:
                self.sup.kill()
                self.sup.wait()
        self.sup = None

    def log_tail(self, path, n=8):
        try:
            return " | ".join(Path(path).read_text(errors="replace").splitlines()[-n:])
        except OSError:
            return ""

    # ---- 계정·장비·노드 ----
    def login(self):
        if self.tab:
            self.tab.close()
        self.admin = Client()
        s, b = self.admin.call("POST", "/users/session", {"identification": self.ident, "password": PW})
        assert s == 200, (s, b)
        self.tab = Tab(self.admin)

    def setup(self):
        self.ident = f"drop-{int(time.time())}"
        c = Client()
        s, b = c.call("POST", "/users", {"identification": self.ident, "nickname": self.ident, "password": PW, "email": f"{self.ident}@check.test"})
        assert s == 200, (s, b)
        psql(f"UPDATE users SET perms = '{{admin,worker_register}}', signup_expires_at = NULL, email_verified_at = NOW() WHERE nickname = '{self.ident}'")
        self.login()
        s, b = self.admin.call("POST", "/devices", {"mainKey": MAIN})
        assert s == 200, ("장비 만들기", s, b)
        self.wrk_env = f"{self.work}/wrk/env"
        Path(self.wrk_env).write_text(f'WS_SCHEME="ws"\nWS_HOST="127.0.0.1:{PORT}"\nSQLITE="{self.work}/wrk/worker.db"\nNAME="{MAIN}"\nAPI_KEY="{b["apiKey"]}"\n')
        os.chmod(self.wrk_env, 0o600)
        s, folder = self.admin.call("POST", "/nodes", {"kind": "FOLDER", "name": "dropchk", "deviceKey": MAIN})
        assert s == 200, ("폴더", s, folder)
        s, script = self.admin.call("POST", "/nodes", {"kind": "SCRIPT", "name": "hang.sh", "parentId": folder["id"], "content": "#!/bin/sh\nexec sleep 3600\n"})
        assert s == 200, ("스크립트", s, script)
        self.script_id, self.folder_id = script["id"], folder["id"]

    # ---- worker ----
    def instance_key(self):
        s, b = self.admin.call("GET", f"/workers?nodeId={self.script_id}")
        return b[0]["instanceKey"] if s == 200 and b else ""

    def start_worker(self):
        log = open(self.wrk_log, "ab")
        self.worker = subprocess.Popen([self.worker_bin, "-env", self.wrk_env], cwd=f"{self.work}/wrk", env=dict(os.environ, TMPDIR=f"{self.work}/t"), stdout=log, stderr=subprocess.STDOUT)
        if not wait_until(self.instance_key, 20):
            raise RuntimeError("worker가 접속 안 함: " + self.log_tail(self.wrk_log))
        time.sleep(0.7)  # SYNC 처리 여유

    def stop_worker(self, sig=signal.SIGTERM, quiet=False):
        self.t_stop_req = time.time()
        if self.worker and self.worker.poll() is None:
            self.worker.send_signal(sig)
            try:
                self.worker.wait(10)
            except subprocess.TimeoutExpired:
                self.worker.kill()
                self.worker.wait()
        if not quiet and not wait_until(lambda: not self.instance_key(), 8):
            print("  (경고: supervisor가 worker 끊김을 8초 안에 못 봄)")
        self.t_off = time.time()

    def wait_off_since(self, sec):
        time.sleep(max(0.0, self.t_off + sec - time.time()))

    # ---- process ----
    def row(self, uid):
        out = psql(f"SELECT status, COALESCE(exit_code::text,''), (finished_at IS NOT NULL), kill_forced, (kill_requested_at IS NOT NULL), COALESCE(pid::text,'') FROM processes WHERE uid='{uid}'")
        if not out:
            return None
        st, ec, fin, kf, kr, pid = out.split("|")
        return Row(st, ec, fin == "t", kf == "t", kr == "t", pid)

    def start_process(self, scn):
        s, b = self.admin.call("POST", "/processes/exec", {"nodeId": self.script_id, "authKey": self.instance_key()}, tab=self.tab.tab_id)
        if s != 200:
            raise RuntimeError(f"exec 실패 {s} {b}")
        uid = b["uid"]
        UIDS.setdefault(scn, []).append(uid)
        r = wait_until(lambda: (lambda r: r if r and r.status == "PROCESS" and r.pid else None)(self.row(uid)), 15)
        if not r:
            raise RuntimeError(f"process가 PROCESS가 안 됨 uid={uid} row={self.row(uid)}")
        pid = int(r.pid)
        self.pids.add(pid)
        if not cmdline(pid).startswith("sleep"):
            print(f"  (경고: DB pid {pid}가 스크립트가 아님: {cmdline(pid)!r})")
        return uid, pid

    def kill(self, uid, force):
        t0 = time.time()
        res = self.admin.call("POST", f"/processes/kill/{uid}", {"force": force}, tab=self.tab.tab_id)
        self.kill_calls.append((uid, t0, time.time()))
        return res

    def live_uids(self):
        s, b = self.admin.call("GET", "/processes", tab=self.tab.tab_id)
        return [p["uid"] for p in b] if s == 200 and isinstance(b, list) else None

    def close_tile(self, uid):
        s, b = self.admin.call("GET", "/tiles", tab=self.tab.tab_id)
        tree = b["tree"]
        gone = [k for k, t in tree["tiles"].items() if t.get("uid") == uid and t["type"] == "terminal"]
        for k in gone:
            del tree["tiles"][k]
        tree["order"] = [i for i in tree["order"] if i in tree["tiles"]]
        s2, b2 = self.admin.call("PUT", "/tiles", {"tree": tree, "version": b["version"]}, tab=self.tab.tab_id)
        return bool(gone) and s2 == 200

    def unregistered(self):
        key = self.instance_key()
        main, sub = key.rsplit("#", 1)
        s, b = self.admin.call("GET", f"/workers/{main}/{sub}/unregistered?folderId={self.folder_id}")
        return [x["uid"] for x in b] if s == 200 and isinstance(b, list) else None

    def restore(self):
        # 다음 시나리오를 위해 supervisor·worker를 켜고 남은 process를 치운다
        if not self.sup or self.sup.poll() is not None:
            self.start_sup()
            self.login()
        if not self.worker or self.worker.poll() is not None:
            self.start_worker()
        for pid in list(self.pids):
            if alive(pid):
                wait_until(lambda: not alive(pid), 3)
            if alive(pid):
                os.kill(pid, signal.SIGKILL)
        self.pids.clear()
        wait_until(lambda: psql("SELECT count(*) FROM processes WHERE status IN ('PENDING','PROCESS')") == "0", 6)


# ---- 시나리오 ----
def fmt_t(t):
    return time.strftime("%H:%M:%S", time.localtime(t)) + f".{int(t % 1 * 1000):03d}"


def timeline(env, scn, uid):
    # 시각 순서로 이벤트를 모은다: supervisor 시작 · worker 끄기 요청/관측 · kill 요청 · 소켓 STATUS 수신
    ev = [(t, "supervisor 시작(프로세스 띄움)") for t in env.sup_starts]
    ev += [(env.t_stop_req, "worker 끄기 요청(SIGTERM 보냄)"), (env.t_off, "supervisor가 worker 끊김을 관측(GET /workers에서 사라짐)")]
    for u, t0, t1 in env.kill_calls:
        if u == uid:
            ev += [(t0, "kill 요청 보냄"), (t1, "kill 응답 받음")]
    ev += [(t, f"소켓 STATUS {st} 수신") for t, st in env.tab.status_times(uid)]
    print(f"  [타임라인 {scn} uid={uid[:8]}]")
    for t, label in sorted(ev):
        print(f"    {fmt_t(t)}  {label}")
    lines = [l for l in Path(env.sup_log).read_text(errors="replace").splitlines() if uid in l]
    print(f"    supervisor 로그: '내려 둠 uid=' {sum('내려 둠 uid=' in l for l in lines)}번, applyStatus:DROPPED {sum('applyStatus:' + uid + ':DROPPED' in l for l in lines)}번")
    for l in lines:
        print("    | " + l[:180])
    first = Path(env.sup_log).read_text(errors="replace").splitlines()[:1]
    print("    supervisor 로그 첫 줄:", first[0][:120] if first else "(없음)")


def expect_dropped(env, scn, uid, pid, tab_status=True):
    r = wait_until(lambda: (lambda r: r if r and r.status == "DROPPED" else None)(env.row(uid)), 6) or env.row(uid)
    chk(scn, "DB status=DROPPED", r.status == "DROPPED", f"status={r.status}")
    chk(scn, "finished_at 채워짐", r.finished)
    chk(scn, "OS 프로세스는 안 죽임", alive(pid), f"pid={pid}")
    live = env.live_uids()
    chk(scn, "실행 중 목록(GET /processes)에서 빠짐", live is not None and uid not in live, f"live={live}")
    st = env.tab.statuses(uid)
    chk(scn, f"소켓에 STATUS {DROPPED_CODE}", DROPPED_CODE in st, f"받은 STATUS={st}")


def sc1a(env, scn):
    uid, pid = env.start_process(scn)
    env.stop_worker()
    s, _ = env.kill(uid, True)
    chk(scn, "kill force:true 요청 = 200", s == 200, s)
    expect_dropped(env, scn, uid, pid)
    if TRACE:
        time.sleep(1)  # 늦게 오는 중복 이벤트까지 모은다
        timeline(env, scn, uid)
        chk(scn, "소켓 STATUS 4가 한 번만 옴", env.tab.statuses(uid).count(DROPPED_CODE) == 1, f"STATUS={env.tab.statuses(uid)}")


def sc1b(env, scn):
    uid, pid = env.start_process(scn)
    env.stop_worker()
    s, _ = env.kill(uid, False)
    chk(scn, "kill force:false 요청 = 200", s == 200, s)
    chk(scn, "타일 닫음", env.close_tile(uid))
    r = wait_until(lambda: (lambda r: r if r and r.status == "DROPPED" else None)(env.row(uid)), 25)
    chk(scn, "유예 10초 뒤 판정으로 DROPPED(25초 안)", bool(r), f"row={env.row(uid)}")
    expect_dropped(env, scn, uid, pid)


def spin_until(t):
    d = t - time.time()
    if d > 0.003:
        time.sleep(d - 0.002)
    while time.time() < t:
        pass


def uid_log(env, uid):
    return [l for l in Path(env.sup_log).read_text(errors="replace").splitlines() if uid in l]


def order_of(lines):
    # supervisor 로그 줄을 순서 표지로 줄인다(PROCESS 상태 줄은 뺌)
    out = []
    for l in lines:
        if "[POST:/api/processes/kill/" in l:
            out.append("K끝" if "E N D" in l else "K시작")
        elif "종료 전달 실패" in l:
            out.append("전달실패")
        elif "applyStatus:" in l and l.endswith(":PENDING"):
            out.append("끊김PENDING")
        elif "applyStatus:" in l and l.endswith(":DROPPED"):
            out.append("DROPPED기록")
        elif "내려 둠 uid=" in l:
            out.append("내려둠로그")
    return ">".join(out)


def sc1c(env, scn):
    # 끊김 처리(reconcileDisconnect)와 kill 요청(sendKill->dropIfOffline)이 둘 다 내려 두는 순서를 노린다
    n = int(os.environ.get("RACE_N", "20"))
    offs = [float(x) for x in os.environ.get("RACE_OFFSETS", "3,4,5,6,7,8,9").split(",")]
    sys.setswitchinterval(0.0001)  # 스레드 전환 지연을 줄여 시각을 맞춘다
    rounds = []
    for i in range(n):
        off = offs[i % len(offs)]  # 음수 = kill을 SIGTERM보다 먼저
        uid, pid = env.start_process(scn)
        res = {}
        base = time.time() + 0.1
        tk, tw = (base, base - off / 1000) if off < 0 else (base + off / 1000, base)

        def do_kill():
            spin_until(tk)
            res["k0"] = time.time()
            res["code"] = env.kill(uid, True)[0]
            res["k1"] = time.time()

        def do_sig():
            spin_until(tw)
            res["w0"] = time.time()
            env.worker.send_signal(signal.SIGTERM)

        ths = [threading.Thread(target=do_kill), threading.Thread(target=do_sig)]
        for t in ths:
            t.start()
        for t in ths:
            t.join(30)
        try:
            env.worker.wait(10)
        except subprocess.TimeoutExpired:
            env.worker.kill()
            env.worker.wait()
        wait_until(lambda: not env.instance_key(), 8)
        wait_until(lambda: (lambda r: r and r.status not in ("PENDING", "PROCESS"))(env.row(uid)), 6)
        time.sleep(1.0)  # 늦게 오는 중복 이벤트까지 모은다
        lines = uid_log(env, uid)
        n_log = sum("내려 둠 uid=" in l for l in lines)
        n_sock = env.tab.statuses(uid).count(DROPPED_CODE)
        r = env.row(uid)
        kind = "중복" if (n_log > 1 or n_sock > 1) else "정상" if (n_log, n_sock) == (1, 1) else "무효" if (n_log, n_sock) == (0, 0) else "불일치"
        rounds.append(dict(i=i + 1, uid=uid, off=off, res=res, n_log=n_log, n_sock=n_sock, kind=kind, status=r.status, lines=lines))
        actual = (res["k0"] - res["w0"]) * 1000 if "k0" in res and "w0" in res else float("nan")
        print(f"  회차 {i + 1:2d}  요청 어긋남 {off:+g}ms 실제 {actual:+6.1f}ms  kill={res.get('code')}  내려둠로그={n_log} STATUS4={n_sock}  최종={r.status}  [{kind}]  순서: {order_of(lines)}", flush=True)
        try:
            env.restore()
        except Exception as e:
            chk(scn, "회차 사이 복구", False, repr(e))
            break
    cnt = {k: sum(1 for x in rounds if x["kind"] == k) for k in ("정상", "중복", "무효", "불일치")}
    summary = f"{len(rounds)}회: 정상 {cnt['정상']} / 중복 {cnt['중복']} / 무효(내려 둠 없음, kill이 worker에 먼저 닿음) {cnt['무효']} / 불일치 {cnt['불일치']}"
    chk(scn, "경합 유효 회차(내려 둠 발생) 확보", cnt["정상"] + cnt["중복"] >= 1, summary)
    chk(scn, "중복·불일치 회차 0(내려 둠 로그 1 · STATUS 4 1)", cnt["중복"] + cnt["불일치"] == 0, summary)
    for x in rounds:
        if x["kind"] in ("중복", "불일치"):
            res = x["res"]
            ev = [(res.get("w0", 0), "worker SIGTERM 보냄"), (res.get("k0", 0), "kill 요청 보냄"), (res.get("k1", 0), "kill 응답 받음")]
            ev += [(t, f"소켓 STATUS {st} 수신") for t, st in env.tab.status_times(x["uid"])]
            print(f"  [재현 회차 {x['i']} ({x['kind']}) uid={x['uid'][:8]} 요청 어긋남 {x['off']:+g}ms]")
            for t, label in sorted(e for e in ev if e[0]):
                print(f"    {fmt_t(t)}  {label}")
            for l in x["lines"]:
                print("    | " + l[:180])


def drop_then_off(env, scn):
    uid, pid = env.start_process(scn)
    env.stop_worker()
    env.kill(uid, True)
    r = wait_until(lambda: (lambda r: r if r and r.status == "DROPPED" else None)(env.row(uid)), 6)
    chk(scn, "전제: 끊긴 채 강제 종료 = DROPPED", bool(r), f"row={env.row(uid)}")
    return uid, pid


def sc2(env, scn):
    uid, pid = drop_then_off(env, scn)
    env.wait_off_since(SHORT)
    env.start_worker()
    chk(scn, f"끊긴 지 {SHORT:g}초 뒤 재접속 -> 프로세스 죽음", wait_until(lambda: not alive(pid), 10), f"pid={pid} alive={alive(pid)}")
    time.sleep(3)  # worker의 종료 STATUS가 행을 덮어쓰는지 볼 여유
    r = env.row(uid)
    chk(scn, "행은 DROPPED 그대로", r.status == "DROPPED", f"status={r.status} exit={r.exit_code}")


def sc3(env, scn):
    uid, pid = drop_then_off(env, scn)
    env.wait_off_since(LONG)
    env.start_worker()
    time.sleep(5)
    chk(scn, f"끊긴 지 {LONG:g}초 뒤 재접속 -> 안 죽임", alive(pid), f"pid={pid}")
    un = wait_until(lambda: (lambda u: u if u and uid in u else None)(env.unregistered()), 8)
    chk(scn, "미등록 process 목록에 uid가 보임", bool(un), f"목록={env.unregistered()}")
    r = env.row(uid)
    chk(scn, "행은 DROPPED 그대로", r.status == "DROPPED", f"status={r.status}")


def sc4(env, scn):
    uid, pid = env.start_process(scn)
    os.kill(env.worker.pid, signal.SIGSTOP)  # 멈춘 worker는 강제 종료를 못 받는다
    th = threading.Thread(target=lambda: env.kill(uid, True), daemon=True)
    th.start()
    r = wait_until(lambda: (lambda r: r if r and r.kill_forced else None)(env.row(uid)), 5)
    chk(scn, "전제: 강제 종료가 기록됐고 프로세스는 아직 삶", bool(r) and alive(pid), f"row={env.row(uid)}")
    env.stop_worker(signal.SIGKILL)
    r = wait_until(lambda: (lambda r: r if r and r.status != "PROCESS" else None)(env.row(uid)), 6) or env.row(uid)
    chk(scn, "끊김 처리에서 PENDING 아닌 DROPPED", r.status == "DROPPED", f"status={r.status}")
    chk(scn, "finished_at 채워짐", r.finished)
    chk(scn, "OS 프로세스는 안 죽임", alive(pid))
    th.join(30)


def sc5(env, scn):
    uid, pid = env.start_process(scn)
    env.stop_worker()
    r = wait_until(lambda: (lambda r: r if r and r.status == "PENDING" else None)(env.row(uid)), 5)
    chk(scn, "전제: 끊김 = PENDING", bool(r), f"row={env.row(uid)}")
    env.stop_sup()
    psql(f"UPDATE processes SET kill_requested_at = NOW(), kill_forced = true, updated_at = NOW() WHERE uid = '{uid}'")
    env.start_sup()
    t0 = time.time()
    env.login()
    time.sleep(8)
    r = env.row(uid)
    chk(scn, "시작 8초 뒤 = 아직 PENDING(30초 전엔 안 훑음)", r.status == "PENDING", f"status={r.status}")
    r = wait_until(lambda: (lambda r: r if r and r.status == "DROPPED" else None)(env.row(uid)), t0 + 40 - time.time())
    r = env.row(uid)
    chk(scn, "시작 40초 안에 DROPPED", r.status == "DROPPED", f"status={r.status} 경과={time.time() - t0:.0f}초")
    chk(scn, "finished_at 채워짐", r.finished)
    chk(scn, "OS 프로세스는 안 죽임", alive(pid))


def sc6(env, scn):
    uid, pid = env.start_process(scn)
    env.kill(uid, True)
    r = wait_until(lambda: (lambda r: r if r and r.status not in ("PENDING", "PROCESS") else None)(env.row(uid)), 10) or env.row(uid)
    chk(scn, "COMPLETED/FAILED로 끝남(DROPPED 아님)", r.status in ("COMPLETED", "FAILED"), f"status={r.status}")
    chk(scn, "exit_code = 137", r.exit_code == "137", f"exit={r.exit_code}")
    chk(scn, "프로세스 죽음", not alive(pid))


def sc7(env, scn):
    uid, pid = env.start_process(scn)
    env.stop_worker()
    r = wait_until(lambda: (lambda r: r if r and r.status == "PENDING" else None)(env.row(uid)), 5)
    chk(scn, "전제: 끊김 = PENDING", bool(r), f"row={env.row(uid)}")
    s, _ = env.kill(uid, False)
    chk(scn, "kill force:false 요청 = 200", s == 200, s)
    time.sleep(12)  # 종료 유예 10초를 넘겨도 타일이 있어 강제로 안 바뀐다
    r = env.row(uid)
    chk(scn, "PENDING 유지(유예 뒤에도)", r.status == "PENDING" and not r.kill_forced, f"status={r.status} forced={r.kill_forced}")
    chk(scn, "프로세스 아직 삶", alive(pid))
    env.start_worker()
    r = wait_until(lambda: (lambda r: r if r and r.status not in ("PENDING", "PROCESS") else None)(env.row(uid)), 15) or env.row(uid)
    chk(scn, "재접속하면 COMPLETED/FAILED", r.status in ("COMPLETED", "FAILED"), f"status={r.status}")
    chk(scn, "exit_code = 143", r.exit_code == "143", f"exit={r.exit_code}")


SCENARIOS = [
    ("1a", "1a 강제 종료 요청(force:true)·worker 없음", sc1a),
    ("1b", "1b 종료 요청 10초 유예 판정(타일 닫음)·worker 없음", sc1b),
    ("1c", "1c 경합: worker 끄기와 거의 동시에 kill force", sc1c),
    ("2", "2 끊긴 지 짧게(30초 안) 재접속 -> 강제 종료 전달", sc2),
    ("3", "3 끊긴 지 길게(30초 넘어) 재접속 -> 미등록", sc3),
    ("4", "4 강제 종료 보낸 뒤 프로세스가 안 끝났는데 worker 끊김", sc4),
    ("5", "5 supervisor 시작 30초 뒤 훑기(PENDING+강제 종료)", sc5),
    ("6", "6 worker 접속 중 강제 종료(기존 동작)", sc6),
    ("7", "7 SIGTERM 요청 중 worker 끊김(기존 동작)", sc7),
]


def print_table():
    print("\n===== 결과 =====")
    width = max(len(s) for s, *_ in RESULTS)
    last = None
    for scn, name, ok, detail in RESULTS:
        if scn != last:
            print(f"\n[{scn}]")
            last = scn
        print(f"  {'PASS' if ok else 'FAIL'}  {name}" + ("" if ok or not detail else f"  -- {detail}"))
    bad = [(s, n) for s, n, ok, _ in RESULTS if not ok]
    print(f"\n합계: {len(RESULTS) - len(bad)} PASS / {len(bad)} FAIL")


def log_points(env):
    bad = {s for s, _, ok, _ in RESULTS if not ok}
    for scn in bad:
        if scn.startswith("1c"):
            continue  # 1c는 회차별로 직접 출력한다
        for uid in UIDS.get(scn, []):
            lines = [l for l in Path(env.sup_log).read_text(errors="replace").splitlines() if uid in l][-8:]
            if lines:
                print(f"\n--- supervisor 로그({scn}, uid={uid[:8]}) ---")
                print("\n".join(l[:200] for l in lines))


def main():
    if subprocess.run(["ss", "-ltn", f"sport = :{PORT}"], capture_output=True, text=True).stdout.count("LISTEN"):
        sys.exit(f"{PORT} 사용 중")
    env = Env()
    try:
        env.build()
        env.prepare()
        env.start_sup()
        mig = psql("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'processes_status_check'")
        chk("준비", "임시 DB에 00023 적용(status 제약에 DROPPED)", "DROPPED" in mig, mig)
        env.setup()
        env.start_worker()
        for sid, title, fn in SCENARIOS:
            if ONLY and sid not in ONLY:
                continue
            print(f"\n[{title}]", flush=True)
            try:
                fn(env, title)
            except Exception as e:
                chk(title, "시나리오 실행 중 예외", False, repr(e))
            try:
                env.restore()
            except Exception as e:
                print("  복구 실패:", repr(e))
                chk(title, "다음 시나리오 준비(복구)", False, repr(e))
        print_table()
        log_points(env)
    finally:
        env.cleanup()
    sys.exit(1 if any(not ok for _, _, ok, _ in RESULTS) else 0)


if __name__ == "__main__":
    main()
