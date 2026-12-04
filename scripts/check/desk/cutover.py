#!/usr/bin/env python3
# 집 서버 갈아타기 리허설(Linux) — 업데이트 app 배포 흐름 그대로: 옛 supervisor(임시 DB) + updater + 묶음(build/home-update/261204-desk의 steps.json, ps1은 sh로 옮김)
# 실행: python3 scripts/check/desk/cutover.py   (필요: docker postgres15, go, curl, build/261124-pin, build/261204-desk, build/supervisor.env)
# 환경변수: ONLY=1,2,3a,3b,4,5,6,7(골라 실행) KEEP=1(작업 폴더·DB 남김)
# 포트 5071, DB nexus_cut_old·nexus_cut_new만 씀. envdesk·envback이 보관소·사본 폴더의 주인 표시(.nexus-db)를 지움(찾음-A 고침)
import hashlib, http.cookiejar, json, os, re, shutil, signal, subprocess, sys, tempfile, threading, time, traceback, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CORE = ROOT / "apps" / "core"
OLD_BIN = ROOT / "build/261124-pin/supervisor"
OLD_WEB = ROOT / "build/261124-pin/web"
OLD_STEPS_DIR = ROOT / "build/home-update/261124-pin/nexus-steps"  # 집 서버에 지금 있는 nexus-steps
NEW_BIN = ROOT / "build/261204-desk/desk"
DESKMOVE = ROOT / "build/261204-desk/deskmove"
NEW_WEB = ROOT / "build/261204-desk/web"
ENV_SRC = ROOT / "build/supervisor.env"
REAL_BUNDLE = ROOT / "build/home-update/261204-desk"

PORT = 5071
BASE = f"http://127.0.0.1:{PORT}"
OLD_DB, NEW_DB, SRC_DB = "nexus_cut_old", "nexus_cut_new", "nexus_build"
VER = "v1"
PW = "pw-1234-check"
ONLY = [s for s in os.environ.get("ONLY", "").split(",") if s]
KEEP = os.environ.get("KEEP") == "1"
LIMIT = 19 * 60

# sh 판의 원본. 실제 ps1이 바뀌면 sh 판도 맞춰야 함(달라지면 NOTE)
PORTED_FROM = {  # 이름: 옮길 때 본 ps1의 sha256 앞 12자
    "00-stop": "84497ac84b2e",
    "01-dbdump": "a593cbc52bb2",
    "03-start": "04fbad9215f1",
    "05-precheck": "4d88a08a6d39",
    "06-move": "44cebf814274",
    "07-env-desk": "712b9ab336bd",
    "08-verify-desk": "cde1fd9e9014",
    "90-prune-old": "50141f52b27e",
    "desk-common": "8391ff968a31",
    "r0-guard": "e4b2e4f529a7",
    "r1-env-back": "2c46c1dcee13",
}

RESULTS = []  # (시나리오, 항목, PASS|FAIL|SKIP, 상세, 추가)
NOTES = []
GROUP = ["-"]
STATE = {"store_broken": False, "downtime": None}


# ───────────────────────── 결과 ─────────────────────────
def chk(name, cond, detail="", extra=False):
    st = "PASS" if cond else "FAIL"
    RESULTS.append((GROUP[0], name, st, str(detail), extra))
    tail = f"  -- {detail}" if detail not in ("", None) and not cond else ""
    print(f"  {st}  {name}{'  (추가)' if extra else ''}{tail}", flush=True)
    return bool(cond)


def skip(name, why):
    RESULTS.append((GROUP[0], name, "SKIP", why, False))
    print(f"  SKIP  {name}  -- {why}", flush=True)


def note(text):
    NOTES.append((GROUP[0], text))
    print(f"  NOTE  {text}", flush=True)


def wait(cond, timeout, step=0.2):
    end = time.time() + timeout
    while True:
        v = cond()
        if v:
            return v
        if time.time() >= end:
            return None
        time.sleep(step)


# ───────────────────────── DB ─────────────────────────
def psql(sql, db="postgres", check=True):
    r = subprocess.run(["docker", "exec", "postgres15", "psql", "-U", "irony", "-d", db, "-v", "ON_ERROR_STOP=1", "-qAtF", "|", "-c", sql],
                       capture_output=True, text=True, timeout=120)
    if r.returncode and check:
        raise RuntimeError(r.stderr.strip())
    return r.stdout.strip()


def drop_db(name):
    assert name.startswith("nexus_cut_"), name
    psql(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)")


def make_old_db():
    drop_db(OLD_DB)
    drop_db(NEW_DB)
    try:
        psql(f"CREATE DATABASE {OLD_DB} TEMPLATE {SRC_DB}")
    except RuntimeError:  # 원본에 접속이 있으면 덤프로
        psql(f"CREATE DATABASE {OLD_DB}")
        subprocess.run(f"docker exec postgres15 pg_dump -U irony -d {SRC_DB} | docker exec -i postgres15 psql -q -U irony -d {OLD_DB} -v ON_ERROR_STOP=1",
                       shell=True, check=True, capture_output=True, timeout=180)


def row_counts(db):
    tables = psql("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1", db).split()
    q = " UNION ALL ".join(f"SELECT '{t}', count(*) FROM \"{t}\"" for t in tables)
    return dict(line.split("|") for line in psql(q, db).splitlines())


# ───────────────────────── 프로세스 ─────────────────────────
def proc_link(pid, what):
    try:
        return os.readlink(f"/proc/{pid}/{what}")
    except OSError:
        return ""


def all_pids():
    return [int(d) for d in os.listdir("/proc") if d.isdigit() and int(d) != os.getpid()]


def pids_under(work):
    """exe·cwd·명령줄이 작업 폴더를 가리키는 프로세스 = 이 시험이 띄운 것"""
    out = []
    for pid in all_pids():
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                cmd = f.read().decode(errors="replace")
            with open(f"/proc/{pid}/stat") as f:
                if f.read().rsplit(")", 1)[1].split()[0] == "Z":
                    continue
        except OSError:
            continue
        if proc_link(pid, "exe").startswith(work) or proc_link(pid, "cwd").startswith(work) or work in cmd:
            out.append(pid)
    return out


def clean_env():
    return {k: v for k, v in os.environ.items() if not k.startswith(("CLAUDE", "HERDR_")) and k not in ("BACKUP_DIR", "TARGET_DIR", "DEPLOY_ID")}


def listening():
    r = subprocess.run(["ss", "-ltnH"], capture_output=True, text=True)
    ports = {int(m.group(1)) for line in r.stdout.splitlines() if (m := re.search(r":(\d+)\s", line + " "))}
    return sorted(p for p in ports if 5071 <= p <= 5079)


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


# ───────────────────────── HTTP ─────────────────────────
class Client:
    def __init__(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.ident = ""  # 있으면 401일 때 한 번 다시 로그인(새 서버가 옛 쿠키를 안 받아도 나머지 항목을 보려고)
        self.relogins = 0

    def call(self, method, path, body=None, raw=None, timeout=20):
        code, b = self.send(method, path, body, raw, timeout)
        if code == 401 and self.ident and self.send("POST", "/users/session", {"identification": self.ident, "password": PW})[0] == 200:
            self.relogins += 1
            code, b = self.send(method, path, body, raw, timeout)
        return code, b

    def send(self, method, path, body=None, raw=None, timeout=20):
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        req = urllib.request.Request(BASE + "/api" + path, data=data, method=method)
        if data is not None:
            req.add_header("Content-Type", "application/octet-stream" if raw is not None else "application/json")
        try:
            with self.op.open(req, timeout=timeout) as r:
                code, b = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, b = e.code, e.read()
        except Exception as e:  # 서버가 꺼진 동안
            return 0, str(e)
        try:
            return code, (json.loads(b) if b else None)
        except ValueError:
            return code, b.decode(errors="replace")

    def must(self, method, path, body=None, raw=None):
        s, b = self.call(method, path, body, raw)
        if s != 200:
            raise RuntimeError(f"{method} {path} -> {s} {str(b)[:300]}")
        return b


def probe():
    """로그인 없이: 새 서버(desk) = 401, 옛 서버 = 404, 꺼짐 = down"""
    s, _ = Client().call("GET", "/zones/1/invites", timeout=2)
    return {401: "new", 404: "old", 0: "down"}.get(s, str(s))


def page():
    try:
        with urllib.request.urlopen(BASE + "/", timeout=5) as r:
            return r.read()
    except Exception:
        return b""


class Watch(threading.Thread):
    """0.1초마다 포트의 서버가 무엇인지 — 바뀐 시각만 기록"""

    def __init__(self):
        super().__init__(daemon=True)
        self.marks, self.stop_ev = [], threading.Event()

    def run(self):
        last = None
        while not self.stop_ev.is_set():
            s = probe()
            if s != last:
                self.marks.append((time.time(), s))
                last = s
            time.sleep(0.1)

    def stop(self):
        self.stop_ev.set()
        self.join(5)

    def downtime(self):
        down = next((t for t, s in self.marks if s == "down"), None)
        up = next((t for t, s in self.marks if s == "new" and down and t > down), None)
        return (up - down) if down and up else None


# ───────────────────────── 묶음(sh 판) ─────────────────────────
COMMON = r"""# desk-common.ps1
NEW_DB=@NEW_DB@
T="$TARGET_DIR"
[ -n "$T" ] || { echo 'TARGET_DIR is not set'; exit 1; }
ENVFILE="$T/supervisor.env"
[ -f "$ENVFILE" ] || { echo "not found: $ENVFILE"; exit 1; }
ENVBAK="$ENVFILE.bak-desk-$DEPLOY_ID"
TOOL="$(dirname "$(dirname "$0")")/deskmove"
get_env() { sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENVFILE" | head -n1 | sed 's/[[:space:]]*$//; s/^"*//; s/"*$//'; }
# rehearsal safety: never touch a database that is not nexus_cut_*
case "$(get_env DB_NAME)" in nexus_cut_*) ;; *) echo 'refusing: DB_NAME is not a rehearsal database'; exit 1 ;; esac
# Get-Process -Name supervisor, limited to this TARGET_DIR
sup_pids() {
  for p in /proc/[0-9]*; do
    e=$(readlink "$p/exe" 2>/dev/null) || continue
    case "$e" in "$T/supervisor"|"$T/supervisor (deleted)") echo "${p#/proc/}" ;; esac
  done
}
# Clear-StoreMarks: remove .nexus-db owner marks that name one of the given DB names
clear_marks() {
  for pair in UPDATE_STORE_DIR:update-store VIEW_CACHE_DIR:view-cache; do
    v=$(get_env "${pair%%:*}"); def="${pair##*:}"
    case "$v" in "") cand="" ;; /*) cand="$v" ;; *) cand="$T/$v" ;; esac
    for d in "$cand" "$T/$def" "$(dirname "$T")/$def"; do
      [ -n "$d" ] && [ -f "$d/.nexus-db" ] || continue
      owner=$(tr -d '[:space:]' < "$d/.nexus-db"); db="${owner##*/}"; hit=0
      for n in "$@"; do [ "$db" = "$n" ] && hit=1; done
      if [ $hit = 1 ]; then rm -f "$d/.nexus-db" && echo "store mark removed: $d/.nexus-db (was $owner)"; else echo "store mark kept: $d/.nexus-db (owner $owner)"; fi
    done
  done
}
"""

HEAD = '#!/bin/sh\n. "$(dirname "$0")/desk-common.sh"\n'

STEPS_SH = {
    "00-stop": HEAD + r"""n=0
for p in $(sup_pids); do echo "stop supervisor pid $p"; kill -KILL "$p" 2>/dev/null; n=$((n+1)); done
sleep 3
[ -z "$(sup_pids)" ] || { echo "supervisor is still running"; exit 1; }
echo "stopped (supervisor: $n)"
""",
    "01-dbdump": HEAD + r"""for k in DB_HOST DB_PORT DB_USER DB_PASS DB_NAME; do [ -n "$(get_env $k)" ] || { echo "$k missing in $ENVFILE"; exit 1; }; done
dir="$T/updater/db-backups"
mkdir -p "$dir"
db=$(get_env DB_NAME)
file="$dir/$db-$(date +%Y%m%d-%H%M%S)-$VERSION.dump"
echo "pg_dump db=$db -> $file"
docker exec postgres15 pg_dump -U "$(get_env DB_USER)" -d "$db" -F c > "$file" || { echo "pg_dump failed"; exit 1; }
[ -s "$file" ] || { echo "dump file is empty: $file"; exit 1; }
echo "dump OK: $(stat -c %s "$file") bytes"
ls -1t "$dir"/*.dump | tail -n +4 | while read -r o; do echo "remove old dump $o"; rm -f "$o"; done
""",
    "03-start": HEAD + r"""port=$(get_env PORT)
[ -n "$port" ] || { echo "PORT not found in supervisor.env"; exit 1; }
before=" $(sup_pids | tr '\n' ' ') "
echo "start (port $port)"
"$T/start.sh"
up=0; i=0; new=""
while [ $i -lt 30 ]; do
  sleep 2; i=$((i+1)); new=""
  for p in $(sup_pids); do case "$before" in *" $p "*) ;; *) new=$p ;; esac; done
  [ -n "$new" ] || continue
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://localhost:$port/api/nope")
  [ "$code" = 404 ] && { up=1; break; }
done
[ $up = 1 ] || { echo "supervisor did not answer on port $port within 60s (see $T/supervisor.log)"; exit 1; }
echo "supervisor is up (pid $new)"
""",
    "05-precheck": HEAD + r"""cur=$(get_env DB_NAME)
echo "supervisor.env DB_NAME = $cur, new DB = $NEW_DB"
[ "$cur" != "$NEW_DB" ] || { echo "supervisor.env already points to $NEW_DB: the move was done before. Do not deploy this bundle again (roll back first if you really want to redo it)."; exit 1; }
[ -f "$TOOL" ] || { echo "not found: $TOOL"; exit 1; }
"$TOOL" -env "$ENVFILE" -to "$NEW_DB" -check || { echo "deskmove -check failed. Nothing was changed."; exit 1; }
echo 'precheck OK'
""",
    "06-move": HEAD + r"""cur=$(get_env DB_NAME)
[ "$cur" != "$NEW_DB" ] || { echo "supervisor.env already points to $NEW_DB: refusing to drop the live desk DB."; exit 1; }
[ -z "$(sup_pids)" ] || { echo 'supervisor is still running: stop it first'; exit 1; }
"$TOOL" -env "$ENVFILE" -to "$NEW_DB" -drop || { echo "deskmove failed"; exit 1; }
echo "move OK: $cur -> $NEW_DB"
""",
    "07-env-desk": HEAD + r"""cur=$(get_env DB_NAME)
[ "$cur" != "$NEW_DB" ] || { echo "DB_NAME is already $NEW_DB"; exit 0; }
[ -e "$ENVBAK" ] || cp -p "$ENVFILE" "$ENVBAK"
sed -i -E "s/^([ \t]*DB_NAME[ \t]*=[ \t]*)[^\r]*(\r?)$/\1$NEW_DB\2/" "$ENVFILE"
now=$(get_env DB_NAME)
[ "$now" = "$NEW_DB" ] || { echo "DB_NAME is '$now' after the edit"; exit 1; }
clear_marks "$cur" "$NEW_DB"
echo "supervisor.env DB_NAME: $cur -> $now (backup $ENVBAK)"
""",
    "08-verify-desk": HEAD + r"""port=$(get_env PORT)
[ -n "$port" ] || { echo 'PORT not found in supervisor.env'; exit 1; }
code=0; i=0
while [ $i -lt 15 ]; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://localhost:$port/api/zones/1/invites")
  [ "$code" = 401 ] && break
  sleep 2; i=$((i+1))
done
[ "$code" = 401 ] || { echo "desk did not answer as expected on port $port (/api/zones/1/invites -> $code, want 401)"; exit 1; }
pg=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://localhost:$port/")
[ "$pg" = 200 ] || { echo "web page did not answer 200 on port $port (got $pg)"; exit 1; }
echo "desk is answering on port $port (api 401, page 200), DB_NAME = $(get_env DB_NAME)"
""",
    "90-prune-old": HEAD + r"""n=0
for it in $(find "$T" -maxdepth 1 -name '*.old-*'; [ -d "$T/web" ] && find "$T/web" -name '*.old-*'); do rm -rf "$it" && { echo "removed $it"; n=$((n+1)); }; done
echo "prune: removed $n"
""",
    "r0-guard": r"""#!/bin/sh
b="$BACKUP_DIR"
if [ -z "$b" ] && [ -n "$TARGET_DIR" ] && [ -n "$DEPLOY_ID" ]; then
  guess="$TARGET_DIR/updater/backups/$DEPLOY_ID"
  [ -f "$guess/manifest.json" ] && b="$guess"
fi
[ -n "$b" ] || { echo 'no backup for this deployment: nothing was changed, rollback is not needed'; exit 1; }
echo "backup found: $b"
""",
    "r1-env-back": HEAD + r"""[ -e "$ENVBAK" ] || { echo "no $ENVBAK: supervisor.env was not changed by this deployment (DB_NAME = $(get_env DB_NAME))"; exit 0; }
cp -pf "$ENVBAK" "$ENVFILE"
clear_marks "$NEW_DB" "$(get_env DB_NAME)" || echo "WARNING: store marks not cleared"
rm -f "$ENVBAK"
echo "supervisor.env restored, DB_NAME = $(get_env DB_NAME)"
""",
}

def bundle_scripts(variant):
    sc = {f"nexus-steps/{k}.sh": v for k, v in STEPS_SH.items()}
    sc["nexus-steps/desk-common.sh"] = COMMON.replace("@NEW_DB@", NEW_DB)
    if "verify-fail" in variant:  # 실제 08처럼 한동안 기다린 뒤 실패
        sc["nexus-steps/08-verify-desk.sh"] = HEAD + 'echo "injected verify failure (after 30s)"\nsleep 30\nexit 1\n'
    if "move-fail" in variant:  # precheck 뒤에 모르는 표가 생김 -> move만 실패
        sc["nexus-steps/01-dbdump.sh"] += ('docker exec postgres15 psql -U irony -d "$db" -qAtc "CREATE TABLE zz_cut_extra (id int)"'
                                           ' && echo "injected: unknown table in $db"\n')
    return sc


def steps_json():
    real = json.loads((REAL_BUNDLE / "steps.json").read_text())
    for lst in ("deploy", "rollback"):
        for s in real[lst]:
            if "script" in s:
                s["script"] = s["script"].replace(".ps1", ".sh")
                assert Path(s["script"]).stem in STEPS_SH, f"sh 판이 없는 단계: {s['script']}"
    return real


DEPLOY_IDS = [s["id"] for s in steps_json()["deploy"]]
ROLLBACK_IDS = [s["id"] for s in steps_json()["rollback"]]


# ───────────────────────── 환경 ─────────────────────────
def read_env(path):
    out = {}
    for line in Path(path).read_text(errors="replace").splitlines():
        m = re.match(r"^\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$", line)
        if m:
            out[m.group(1)] = m.group(2).strip('"')
    return out


class Env:
    def __init__(self, updater_bin, variant=""):
        self.variant, self.updater_bin = variant, updater_bin
        self.work = os.path.realpath(tempfile.mkdtemp(prefix="cutover-"))
        self.target = os.path.join(self.work, "target")
        self.store = os.path.join(self.work, "update-store")
        self.view = os.path.join(self.work, "view-cache")
        self.updater = None
        self.admin = Client()
        self.pre = Client()  # 갈아타기 전에 받은 쿠키 그대로(다시 로그인 안 함) — 쿠키 항목 판정용
        self.main = f"cut-jig-{int(time.time())}"
        self.sub = ""
        self.nodes = []

    def env_value(self, key):
        return read_env(os.path.join(self.target, "supervisor.env")).get(key, "")

    def write_env(self):
        src = read_env(ENV_SRC)
        assert src.get("DB_HOST") in ("localhost", "127.0.0.1"), "build/supervisor.env의 DB_HOST가 로컬이 아님"
        over = {"PORT": str(PORT), "IP": "127.0.0.1", "DB_NAME": OLD_DB, "UPDATE_STORE_DIR": f'"{self.store}"', "VIEW_CACHE_DIR": f'"{self.view}"',
                "WEB_DIR": "web", "BREVO_API_KEY": '""', "MAIL_FROM": '""', "PUBLIC_URL": '""'}  # 메일 = 로그 모드(실제 발송 금지)
        keep = [l for l in ENV_SRC.read_text().splitlines() if not re.match(r"^\s*(export\s+)?(%s)\s*=" % "|".join(over), l)]
        p = os.path.join(self.target, "supervisor.env")
        fd = os.open(p, os.O_WRONLY | os.O_CREAT, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write("\n".join(keep + [f"{k}={v}" for k, v in over.items()]) + "\n")
        assert self.env_value("DB_NAME") == OLD_DB

    def server_pids(self):
        exe = os.path.join(self.target, "supervisor")
        return sorted(p for p in all_pids() if proc_link(p, "exe") in (exe, exe + " (deleted)"))

    def server_log(self, pattern):
        """서버 로그에서 고른 줄만 — 'Loaded {…}' 줄(비밀번호 평문)은 절대 내지 않음"""
        try:
            lines = Path(self.target, "supervisor.log").read_text(errors="replace").splitlines()
        except FileNotFoundError:
            return []
        return [l for l in lines if re.search(pattern, l) and "Loaded " not in l]

    def setup(self):
        make_old_db()
        os.makedirs(os.path.join(self.target, "updater"))
        os.makedirs(os.path.join(self.work, "tmp"))
        shutil.copy2(OLD_BIN, os.path.join(self.target, "supervisor"))
        shutil.copytree(OLD_WEB, os.path.join(self.target, "web"))
        shutil.copytree(OLD_STEPS_DIR, os.path.join(self.target, "nexus-steps"))
        self.write_env()
        start = os.path.join(self.target, "start.sh")
        with open(start, "w") as f:  # 예약 작업 Nexus 역할. TMPDIR: 실행 파일이 임시 폴더 아래면 개발 모드로 판정되는 것을 피함
            f.write('#!/bin/sh\ncd "$(dirname "$0")"\n'
                    "for v in $(env | sed -n 's/^\\(CLAUDE[A-Za-z0-9_]*\\)=.*/\\1/p; s/^\\(HERDR_[A-Za-z0-9_]*\\)=.*/\\1/p'); do unset \"$v\"; done\n"
                    f"export TMPDIR='{self.work}/tmp'\n"
                    "setsid nohup ./supervisor -env supervisor.env >> supervisor.log 2>&1 < /dev/null &\n")
        os.chmod(start, 0o755)
        subprocess.run([start], env=clean_env(), check=True, timeout=20)
        if not wait(lambda: probe() == "old", 20):
            raise RuntimeError("옛 서버가 안 뜸: " + " / ".join(self.server_log(r"(?i)panic|error|fail|실패")[-5:]))
        self.login()
        key = self.admin.must("POST", "/admin/updates/devices", {"mainKey": self.main})["apiKey"]
        cfg = os.path.join(self.target, "updater", "updater.json")
        fd = os.open(cfg, os.O_WRONLY | os.O_CREAT, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump({"supervisor": BASE.replace("http", "ws"), "mainKey": self.main, "apiKey": key, "targetDir": self.target}, f)
        log = open(os.path.join(self.work, "updater.out"), "ab")
        self.updater = subprocess.Popen([self.updater_bin, "-c", cfg], stdout=log, stderr=log, env=clean_env(), cwd=self.work, start_new_session=True)
        log.close()
        ins = wait(lambda: (lambda i: i if i.get("online") else None)(self.instance()), 20)
        if not ins:
            raise RuntimeError("updater가 접속하지 않음")
        self.sub = ins["subKey"]
        self.make_nodes()
        self.upload_bundle()

    def login(self):
        ident = f"cutadm{int(time.time() * 1000) % 10**10}"
        self.admin.must("POST", "/users", {"identification": ident, "nickname": ident, "password": PW, "email": f"{ident}@check.test"})
        psql(f"UPDATE users SET perms = '{{admin,worker_register}}', signup_expires_at = NULL, email_verified_at = NOW() WHERE nickname = '{ident}'", OLD_DB)
        self.admin.must("POST", "/users/session", {"identification": ident, "password": PW})
        self.pre.must("POST", "/users/session", {"identification": ident, "password": PW})
        self.admin.ident = ident

    def pre_cookie(self):
        return (self.pre.call("GET", "/users/session")[0], self.pre.call("GET", "/admin/updates/devices")[0])

    def make_node(self, kind, name, parent=None, content=None):
        body = {"kind": kind, "name": name}
        if parent:
            body["parentId"] = parent
        if content:
            body["content"] = content
        return self.admin.must("POST", "/nodes", body)["id"]

    def make_nodes(self):
        a = self.make_node("FOLDER", "cut-folder")
        self.make_node("SCRIPT", "cut-script-1.sh", a, "#!/bin/sh\necho 하나\n")
        b = self.make_node("FOLDER", "cut-sub", a)
        self.make_node("SCRIPT", "cut-script-2.sh", b, "#!/bin/sh\necho 둘\n")
        self.nodes = self.tree()
        assert len(self.nodes) == 4, self.nodes

    def tree(self, parent=None):
        s, b = self.admin.call("GET", "/nodes" + (f"?parentId={parent}" if parent else ""))
        if s != 200:
            return [("error", s)]
        out = []
        for n in sorted(b, key=lambda x: x["id"]):
            out.append((n["id"], n["kind"], n["name"], n.get("parentId"), n.get("content")))
            if n["kind"] == "FOLDER":
                out += self.tree(n["id"])
        return out

    def upload(self, bundle, rel, path, chunk=512 << 10):
        size = os.path.getsize(path)
        uid = self.admin.must("POST", f"{bundle}/uploads", {"path": rel, "size": size, "overwrite": False})["id"]
        off = 0
        with open(path, "rb") as f:
            while True:
                f.seek(off)
                r = self.admin.must("PUT", f"/admin/updates/uploads/{uid}?offset={off}", raw=f.read(chunk))
                if r.get("done"):
                    return
                off = r["received"]

    @property
    def bundle(self):
        return f"/admin/updates/bundles/build/{self.main}/{VER}"

    def upload_bundle(self):
        self.admin.must("POST", f"/admin/updates/bundles/build/{self.main}", {"version": VER})
        server = NEW_BIN
        if "broken-server" in self.variant:  # 새 서버가 켜지자마자 죽음
            server = os.path.join(self.work, "broken-supervisor")
            Path(server).write_text("#!/bin/sh\necho 'injected: desk fails to start' >&2\nexit 1\n")
        self.upload(self.bundle, "supervisor", server)
        self.upload(self.bundle, "deskmove", DESKMOVE)
        for p in sorted(NEW_WEB.rglob("*")):
            if p.is_file():
                self.upload(self.bundle, "web/" + p.relative_to(NEW_WEB).as_posix(), p)
        for rel, body in bundle_scripts(self.variant).items():
            self.admin.must("PUT", f"{self.bundle}/text", {"path": rel, "content": body})
        r = self.admin.must("PUT", f"{self.bundle}/text", {"path": "steps.json", "content": json.dumps(steps_json(), indent=2) + "\n"})
        if r.get("issues"):
            note(f"steps.json 검사 경고: {r['issues']}")
        for rel in ("supervisor", "deskmove"):  # Linux 실행 권한(Windows엔 없음)
            self.admin.must("PATCH", f"{self.bundle}/mode", {"path": rel, "mode": 0o755})

    # ───── 배포 ─────
    def instance(self):
        s, b = self.admin.call("GET", f"/admin/updates/devices/{self.main}")
        return b["instances"][0] if s == 200 and b["instances"] else {}

    def dep(self, did):
        s, b = self.admin.call("GET", f"/admin/updates/deployments/{did}")
        return b if s == 200 else None

    def deploy(self):
        s, b = self.admin.call("POST", f"{self.bundle}/deploy", {"subKeys": [self.sub]})
        if s == 200 and b["items"][0].get("deployId") and not b["items"][0].get("error"):
            return b["items"][0]["deployId"], ""
        return None, f"{s} {str(b)[:200]}"

    def done(self, did, timeout=150):
        def f():
            d = self.dep(did)
            return d if d and d["result"] != "running" and d["rollbackResult"] != "running" and not d["busy"] and d["online"] else None
        d = wait(f, timeout, 0.5)
        if d:
            time.sleep(1.5)  # 늦게 도착하는 단계 결과·로그
            return self.dep(did)
        return None

    def run_log(self, rid):
        s, b = self.admin.call("GET", f"/admin/updates/runs/{rid}")
        return (b.get("log") or "") if s == 200 else ""

    def step_log(self, d, step, lst="deploy"):
        return next((self.run_log(r["id"]) for r in (d or {}).get("runs", []) if r["list"] == lst and r["stepId"] == step), "")

    def diagnose(self, did):
        d = self.dep(did)
        if not d:
            st, b = self.admin.call("GET", f"/admin/updates/deployments/{did}")
            note(f"배포 {did}를 읽을 수 없음, 서버 = {probe()}, 응답 {st} {str(b)[:200]}")
        else:
            note(f"배포 {did}: result={d['result']} rollback={d['rollbackResult']!r} busy={d['busy']} online={d['online']} msg={d['msg']}")
            note("deploy " + str(runs_of(d, "deploy")))
            note("rollback " + str(runs_of(d, "rollback")))
            for r in d["runs"]:
                if r["result"] == "fail":
                    note(f"{r['list']} {r['stepId']} 로그 끝: " + " / ".join(self.run_log(r["id"]).strip().splitlines()[-4:]))
        try:
            lines = Path(self.work, "updater.out").read_text(errors="replace").splitlines()
            note("updater 로그 끝: " + " / ".join(lines[-5:]))
        except OSError:
            pass

    def teardown(self):
        for line in self.server_log(r"결과 저장 실패"):
            note("서버 로그: " + line.split(" ", 2)[-1][:220])
        if KEEP:
            note(f"KEEP: 작업 폴더 {self.work} (프로세스는 끔)")
        if self.updater and self.updater.poll() is None:
            self.updater.terminate()
            try:
                self.updater.wait(5)
            except subprocess.TimeoutExpired:
                self.updater.kill()
                self.updater.wait()
        for _ in range(3):
            for pid in pids_under(self.work):
                try:
                    os.kill(pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            time.sleep(0.5)
        if not KEEP:
            drop_db(OLD_DB)
            drop_db(NEW_DB)
            shutil.rmtree(self.work, ignore_errors=True)


def runs_of(d, lst):
    return [(r["stepId"], r["result"]) for r in (d or {}).get("runs", []) if r["list"] == lst]


# ───────────────────────── 공통 판정 ─────────────────────────
MARKERS = {"precheck": "precheck OK", "backup": "backup ", "stop": "stopped", "dbdump": "dump OK", "move": "MOVE OK",
           "copy": "copy ", "envdesk": "DB_NAME", "start": "supervisor is up", "verify": "desk is answering", "prune": "prune:"}


def switch(env, main_checks):
    """성공 배포 한 번. main_checks = 리-1의 전체 항목, 아니면 이어지는 시나리오의 준비로서 핵심만. 반환 (배포 id, 배포 상세)"""
    watch = Watch()
    watch.start()
    did, err = env.deploy()
    if not did:
        watch.stop()
        chk("배포 시작", False, err)
        return None, None
    base_counts = row_counts(OLD_DB)  # 배포·단계 기록 행이 만들어진 직후
    nodes_md5 = psql("SELECT md5(string_agg(n::text, ',' ORDER BY id)) FROM nodes n", OLD_DB)
    d = env.done(did)
    watch.stop()
    if not d:
        chk("배포가 끝남(150초 안)", False, "시간 초과")
        env.diagnose(did)
        return did, env.dep(did)
    ok = chk("배포 결과 ok가 새 DB 쪽 서버에서 읽힘", d["result"] == "ok" and probe() == "new", f"result={d['result']} msg={d['msg']} server={probe()}")
    if not ok:
        env.diagnose(did)
    if not main_checks:
        return did, d
    dt = watch.downtime()
    STATE["downtime"] = dt
    print("  TIME  서버 상태 변화: " + ", ".join(f"+{t - watch.marks[0][0]:.1f}s {s}" for t, s in watch.marks), flush=True)
    print(f"  TIME  옛 서버가 꺼진 때 -> 새 서버가 답함 = {dt:.1f}초" if dt else "  TIME  끊긴 시간을 재지 못함", flush=True)
    chk(f"deploy 단계 {len(DEPLOY_IDS)}개 전부 ok", runs_of(d, "deploy") == [(s, "ok") for s in DEPLOY_IDS], runs_of(d, "deploy"))
    missing = [s for s in DEPLOY_IDS if MARKERS.get(s, "") not in env.step_log(d, s)]
    chk("모든 단계에 로그가 있음(꺼진 동안 돈 단계 포함)", not missing, f"빠진 단계 {missing}")
    chk("포트의 서버 = 새 서버(zones invites 401)", probe() == "new", probe())
    chk("supervisor.env DB_NAME = 새 DB", env.env_value("DB_NAME") == NEW_DB, env.env_value("DB_NAME"))
    chk("target/supervisor = 새 실행 파일", sha(os.path.join(env.target, "supervisor")) == sha(NEW_BIN))
    chk("화면 = 새 web index.html", page() == (NEW_WEB / "index.html").read_bytes())
    ins = env.instance()
    chk("updater가 새 서버에 접속 중", ins.get("online") is True, ins)
    chk("설치본 이름 = 이 버전", ins.get("installedVersion") == VER, ins.get("installedVersion"))
    chk("잠금 풀림(실행 중·배포 중 없음)", ins.get("online") and not ins.get("running") and not ins.get("deploying") and not d["busy"], ins)
    st = env.pre_cookie()
    chk("갈아타기 전 관리자 쿠키로 새 서버 API가 됨(다시 로그인 없이)", st == (200, 200), f"GET /users/session, /admin/updates/devices -> {st}")
    chk("만들어 둔 노드가 새 서버에 그대로", env.tree() == env.nodes, env.tree())
    now = row_counts(OLD_DB)
    diff = {t: (base_counts.get(t), now.get(t)) for t in set(base_counts) | set(now) if base_counts.get(t) != now.get(t)}
    chk("옛 DB 행 수가 배포 시작 직후와 같음(표마다)", not diff, diff)
    chk("옛 DB nodes 내용 같음", psql("SELECT md5(string_agg(n::text, ',' ORDER BY id)) FROM nodes n", OLD_DB) == nodes_md5, extra=True)
    s, b = env.admin.call("GET", "/boards")
    chk("새 서버 GET /api/boards = 200", s == 200, (s, b))
    store_checks(env)
    return did, d


def store_checks(env):
    s, b = env.admin.call("GET", f"{env.bundle}/file?path=steps.json")
    if not chk("새 서버에서 업데이트 보관소가 켜져 있음(배포·되돌리기 API 가능)", s == 200, f"{s} {b}", extra=True):
        STATE["store_broken"] = True
    warn = env.server_log(r"\[(update|view)\] 경고")
    chk("새 서버 시작 로그에 보관소·사본 폴더 경고 없음", not warn, " / ".join(w.split(" ", 2)[-1] for w in warn), extra=True)


def old_state_checks(env, did, rollback_ids_expected=True):
    """자동 되돌리기 뒤의 끝 상태(리-2·리-3b)"""
    d = env.done(did)
    if not d:
        chk("배포·되돌리기가 끝남(150초 안)", False, "시간 초과")
        env.diagnose(did)
        return None
    ok = chk("rollback 단계 전부 ok(guard·stop·envback·restore·start) — 옛 서버의 기록 기준", runs_of(d, "rollback") == [(s, "ok") for s in ROLLBACK_IDS], runs_of(d, "rollback"))
    chk("포트의 서버 = 옛 서버(zones 404)", probe() == "old", probe())
    chk("supervisor.env DB_NAME = 옛 DB", env.env_value("DB_NAME") == OLD_DB, env.env_value("DB_NAME"))
    chk("target/supervisor = 옛 실행 파일(sha)", sha(os.path.join(env.target, "supervisor")) == sha(OLD_BIN))
    chk("화면 = 옛 web index.html", page() == (OLD_WEB / "index.html").read_bytes(), extra=True)
    chk("배포 = 실패 + 되돌리기 ok가 옛 서버에서 읽힘", d["result"] == "fail" and d["rollbackResult"] == "ok" and probe() == "old", (d["result"], d["rollbackResult"], d["msg"]))
    st = env.pre_cookie()
    chk("관리자 쿠키 그대로 됨", st == (200, 200), st)
    chk("만들어 둔 노드 그대로", env.tree() == env.nodes, env.tree(), extra=True)
    chk("updater 접속 중", env.instance().get("online") is True, env.instance())
    if not ok:
        env.diagnose(did)
    note(f"옛 서버에 남은 deploy 단계 기록: {runs_of(d, 'deploy')}")
    note(f"옛 서버에 남은 rollback 단계 기록: {runs_of(d, 'rollback')} / msg={d['msg']}")
    stale = [r for r in d["runs"] if r["result"] in ("skip", "cancel")]
    ran = {}
    for r in stale:  # updater 폴더 logs/<기록 id>.log = 실제로 돈 단계만 생김
        f = Path(env.target, "updater", "logs", f"{r['id']}.log")
        if f.exists():
            ran[f"{r['list']}.{r['stepId']}"] = f.read_text(errors="replace").strip().splitlines()[-1][:90]
    if ran:
        note(f"기록은 skip·cancel이지만 updater 로컬 로그가 있는 단계(실제로 돎): {ran}")
        if psql(f"SELECT count(*) FROM pg_database WHERE datname='{NEW_DB}'") == "1":
            rows = psql(f"SELECT list || '.' || step_id || '=' || result FROM update_step_runs WHERE deployment_id = {did} AND result IN ('ok','fail') ORDER BY id", NEW_DB)
            note(f"새 DB에 남은 같은 배포의 ok·fail 기록: {rows.split()}")
    return d


# ───────────────────────── 시나리오 ─────────────────────────
def s1(env):
    switch(env, main_checks=True)


def s2(env):
    did, err = env.deploy()
    if not chk("배포 시작", did, err):
        return
    seen_new = wait(lambda: probe() == "new", 90, 0.3)
    chk("verify 전에 새 서버가 떴었음", seen_new, extra=True)
    d = old_state_checks(env, did)
    if d:
        v = dict(runs_of(d, "deploy")).get("verify")
        chk("실패한 verify 단계가 옛 서버 기록에 fail로 남음", v == "fail", f"verify={v} (그 결과는 새 DB로 감)", extra=True)


def nothing_changed(env, did, pids, need_text):
    d = env.done(did)
    if not d:
        chk("배포가 끝남", False, "시간 초과")
        env.diagnose(did)
        return None
    dr, rr = runs_of(d, "deploy"), runs_of(d, "rollback")
    chk("배포 결과 = 실패(precheck에서)", d["result"] == "fail" and d["msg"].startswith("precheck"), (d["result"], d["msg"]))
    chk("단계 기록 = precheck fail, 뒤는 skip", dr[0] == ("precheck", "fail") and all(r == "skip" for _, r in dr[1:]), dr)
    chk("precheck 로그에 거절 이유", need_text in env.step_log(d, "precheck"), env.step_log(d, "precheck")[-300:])
    chk("옛 서버가 한 번도 안 꺼짐(PID 그대로)", env.server_pids() == pids and probe() == "old", (pids, env.server_pids(), probe()))
    chk("rollback은 guard 실패로 멈춤(stop 안 돎)", rr[:2] == [("guard", "fail"), ("stop", "skip")] and all(r == "skip" for _, r in rr[1:]), rr)
    chk("실행 파일·web 그대로", sha(os.path.join(env.target, "supervisor")) == sha(OLD_BIN) and page() == (OLD_WEB / "index.html").read_bytes(), extra=True)
    chk("updater 접속 중", env.instance().get("online") is True, extra=True)
    note(f"rollbackResult = {d['rollbackResult']!r} (guard가 일부러 실패 -> 화면에는 '되돌리기 실패'로 보임)")
    return d


def s3a(env):
    psql("CREATE TABLE zz_cut_extra (id int)", OLD_DB)
    pids = env.server_pids()
    did, err = env.deploy()
    if not chk("배포 시작", did, err):
        return
    d = nothing_changed(env, did, pids, "not in the copy list")
    if d:
        chk("새 DB가 만들어지지 않음", psql(f"SELECT count(*) FROM pg_database WHERE datname='{NEW_DB}'") == "0")
        note("모르는 표는 move가 아니라 precheck에서 걸림 -> 아무것도 안 바뀜")


def s3b(env):
    did, err = env.deploy()
    if not chk("배포 시작", did, err):
        return
    d = old_state_checks(env, did)
    if d:
        dr = runs_of(d, "deploy")
        chk("실패 단계 = move, 뒤는 skip", dict(dr).get("move") == "fail" and dict(dr).get("copy") == "skip", dr)
        chk("move 로그에 deskmove 거절 이유", "not in the copy list" in env.step_log(d, "move"), env.step_log(d, "move")[-300:])


def s4(env):
    p = os.path.join(env.target, "supervisor.env")
    orig = Path(p).read_text()
    Path(p).write_text(orig.replace(f"DB_NAME={OLD_DB}", f"DB_NAME={NEW_DB}"))
    assert env.env_value("DB_NAME") == NEW_DB
    pids = env.server_pids()
    did, err = env.deploy()
    if not chk("배포 시작", did, err):
        return
    nothing_changed(env, did, pids, "already points to")
    chk("env를 아무 단계도 안 고침", env.env_value("DB_NAME") == NEW_DB, extra=True)
    Path(p).write_text(orig)


def s5(env):
    d1, d = switch(env, main_checks=False)
    if not d or d["result"] != "ok":
        skip("다시 배포", "첫 배포가 실패")
        return
    after = env.make_node("FOLDER", "made-after-switch")
    pids = env.server_pids()
    did, err = env.deploy()
    if not chk("다시 배포 요청이 받아들여짐(precheck까지 감)", did, err):
        for n in ("precheck가 거절('이미 옮김')", "새 서버 그대로(PID)", "새 DB 데이터 그대로", "리-1 배포의 손 되돌리기가 아직 가능"):
            skip(n, "배포 API가 막혀 확인 못 함")
        chk("(참고) 새 서버·새 데이터는 그대로", env.server_pids() == pids and any(n[0] == after for n in env.tree()), extra=True)
        return
    d2 = env.done(did)
    if not d2:
        chk("다시 배포가 끝남", False, "시간 초과")
        env.diagnose(did)
        return
    dr, rr = runs_of(d2, "deploy"), runs_of(d2, "rollback")
    chk("precheck가 거절('이미 옮김')", dr[0] == ("precheck", "fail") and "already points to" in env.step_log(d2, "precheck"), dr)
    chk("rollback은 guard에서 멈춤", rr[:2] == [("guard", "fail"), ("stop", "skip")], rr)
    chk("새 서버 그대로(PID 그대로)", env.server_pids() == pids and probe() == "new", (pids, env.server_pids()))
    chk("새 DB 데이터 그대로(갈아탄 뒤 만든 노드 남음 = -drop 안 돎)", any(n[0] == after for n in env.tree()), env.tree())
    blk = (env.dep(d1) or {}).get("rollbackBlock", "?")
    chk("리-1 배포의 손 되돌리기가 아직 가능(리-5 뒤 리-6)", blk == "", blk)
    if blk:
        s, b = env.admin.call("POST", f"/admin/updates/deployments/{did}/rollback", {})
        if s == 200:
            wait(lambda: (lambda x: x and x["rollbackResult"] != "running" and not x["busy"])(env.dep(did)), 60, 0.5)
        x = env.dep(did) or {}
        note(f"거절된 재배포 #{did}를 먼저 되돌려 보기 -> {s}, rollbackResult={x.get('rollbackResult')!r}, "
             f"그 뒤 #{d1}의 막는 이유 = {(env.dep(d1) or {}).get('rollbackBlock')!r}")


def s6(env):
    d1, d = switch(env, main_checks=False)
    if not d or d["result"] != "ok":
        skip("손 되돌리기", "첫 배포가 실패")
        return
    after = env.make_node("FOLDER", "made-after-switch")
    s, b = env.admin.call("POST", f"/admin/updates/deployments/{d1}/rollback", {})
    if not chk("되돌리기 API = 200", s == 200, f"{s} {b}"):
        for n in ("옛 서버·옛 DB·옛 실행 파일로 돌아옴", "되돌린 뒤 다시 배포 성공"):
            skip(n, "되돌리기 API가 막혀 확인 못 함")
        return
    chk("옛 서버가 다시 답함", wait(lambda: probe() == "old", 90, 0.3), probe())
    done = wait(lambda: (lambda x: x if x and x["rollbackResult"] in ("ok", "fail", "cancel") and not x["busy"] and x["online"] else None)(env.dep(d1)), 120, 0.5)
    if not done:
        env.diagnose(d1)
    time.sleep(1.5)
    x = env.dep(d1) or {}
    chk("되돌리기 ok가 옛 서버에서 읽힘", x.get("rollbackResult") == "ok", x.get("rollbackResult"))
    chk("포트의 서버 = 옛 서버(zones 404)", probe() == "old", probe())
    chk("supervisor.env DB_NAME = 옛 DB", env.env_value("DB_NAME") == OLD_DB, env.env_value("DB_NAME"))
    chk("target/supervisor = 옛 실행 파일(sha)", sha(os.path.join(env.target, "supervisor")) == sha(OLD_BIN))
    chk("화면 = 옛 web index.html", page() == (OLD_WEB / "index.html").read_bytes(), extra=True)
    chk("옛 nexus-steps 복원·새 파일(deskmove) 지움", (Path(env.target) / "nexus-steps/03-start.ps1").exists() and not (Path(env.target) / "deskmove").exists(), extra=True)
    st = env.pre_cookie()
    chk("갈아타기 전 쿠키가 되돌린 옛 서버에서 됨", st == (200, 200), st, extra=True)
    chk("노드 = 갈아타기 전 것(그 뒤 만든 것은 옛 DB에 없음)", env.tree() == env.nodes, env.tree(), extra=True)
    chk("옛 서버에서 그 배포가 '실행 중'으로 남지 않음", x.get("result") != "running", f"result={x.get('result')}", extra=True)
    note(f"옛 서버에 남은 #{d1}: result={x.get('result')!r} rollback={x.get('rollbackResult')!r} deploy={runs_of(x, 'deploy')} rollback 단계={runs_of(x, 'rollback')}")

    did, err = env.deploy()
    if not chk("되돌린 뒤 다시 배포 시작", did, err):
        return
    d2 = env.done(did)
    if not d2:
        chk("다시 배포가 끝남", False, "시간 초과")
        env.diagnose(did)
        return
    ok = chk("다시 배포 = 성공(단계 전부 ok)", d2["result"] == "ok" and runs_of(d2, "deploy") == [(s, "ok") for s in DEPLOY_IDS], (d2["result"], runs_of(d2, "deploy")))
    if not ok:
        env.diagnose(did)
    chk("다시 새 서버·새 DB", probe() == "new" and env.env_value("DB_NAME") == NEW_DB, (probe(), env.env_value("DB_NAME")))
    tree = env.tree()
    chk("새 DB = -drop으로 다시 복사(앞서 새 서버에서 만든 노드 없음, 원래 노드 있음)", tree == env.nodes and not any(n[0] == after and n[2] == "made-after-switch" for n in tree), tree)
    y = env.dep(d1) or {}
    note(f"다시 갈아탄 뒤 #{d1}: result={y.get('result')!r} rollback={y.get('rollbackResult')!r} msg={y.get('msg')!r}")


def s7(env):
    watch = Watch()
    watch.start()
    did, err = env.deploy()
    if not chk("배포 시작", did, err):
        watch.stop()
        return
    d = old_state_checks(env, did)
    watch.stop()
    down = next((t for t, s in watch.marks if s == "down"), None)
    back = next((t for t, s in watch.marks if s == "old" and down and t > down), None)
    if down and back:
        STATE["broken_downtime"] = back - down
        print(f"  TIME  옛 서버가 꺼진 때 -> 옛 서버가 다시 답함 = {back - down:.1f}초", flush=True)
    chk("새 서버는 한 번도 답하지 않음", all(s != "new" for _, s in watch.marks), watch.marks)
    if d:
        dr = dict(runs_of(d, "deploy"))
        chk("실패 단계 = start", dr.get("start") == "fail" and dr.get("verify") == "skip", runs_of(d, "deploy"))


def with_store(fn):
    def run(env):
        fn(env)
        if probe() == "new":
            store_checks(env)
    return run


SCENARIOS = [
    ("1", "리-1(성공)", "", s1),
    ("2", "리-2(확인 단계 실패 -> 자동 되돌리기)", "verify-fail", s2),
    ("3a", "리-3a(옮기기 실패 예시: 모르는 표를 미리 둠)", "", s3a),
    ("3b", "리-3b(옮기기 실패: precheck 뒤에 모르는 표)", "move-fail", s3b),
    ("4", "리-4(미리 보기 실패)", "", s4),
    ("5", "리-5(성공 뒤 다시 배포)", "", with_store(s5)),
    ("6", "리-6(성공 뒤 손으로 되돌리기)", "", with_store(s6)),
    ("7", "추-7(새 서버가 아예 안 뜸 -> 자동 되돌리기, 지시 밖)", "broken-server", s7),
]


# ───────────────────────── 사전 확인 ─────────────────────────
def precheck_static():
    GROUP[0] = "사전"
    print("\n== 사전 확인", flush=True)
    for p in (OLD_BIN, OLD_WEB, NEW_BIN, DESKMOVE, NEW_WEB / "index.html", ENV_SRC, REAL_BUNDLE / "steps.json"):
        if not Path(p).exists():
            raise SystemExit(f"필요한 파일이 없음: {p}")
    ps1 = {p.stem: sha(p)[:12] for p in (REAL_BUNDLE / "nexus-steps").glob("*.ps1")}
    changed = sorted(n for n in set(ps1) | set(PORTED_FROM) if ps1.get(n) != PORTED_FROM.get(n))
    if changed:
        note(f"실제 ps1이 sh 판을 옮길 때와 다름 -> sh 판을 맞춰야 함: {changed}")
    for name in ("supervisor.exe", "deskmove.exe", "worker.exe", "web/index.html"):
        if not (REAL_BUNDLE / name).exists():
            note(f"실제 묶음 {REAL_BUNDLE.relative_to(ROOT)}에 {name} 없음")
    for name in ("mail-logo.png", "robots.txt"):
        if (OLD_WEB / name).exists() and not (NEW_WEB / name).exists():
            note(f"옛 web에는 있고 build/261204-desk/web에는 없음: {name}")


def deskmove_streams():
    """deskmove가 표준 오류에 쓰는 줄(PowerShell 5.1 위험 판단용)"""
    work = tempfile.mkdtemp(prefix="cutover-dm-")
    try:
        make_old_db()
        e = Env.__new__(Env)
        e.target, e.store, e.view = work, work + "/store", work + "/view"
        e.write_env()
        r = subprocess.run([str(DESKMOVE), "-env", work + "/supervisor.env", "-to", NEW_DB], capture_output=True, text=True, timeout=120)
        err = r.stderr.strip().splitlines()
        note(f"deskmove 성공 실행(exit {r.returncode}): stdout {len(r.stdout.splitlines())}줄, stderr {len(err)}줄" + (f" — 예: {err[0][:100]!r}" if err else ""))
    finally:
        drop_db(OLD_DB)
        drop_db(NEW_DB)
        shutil.rmtree(work, ignore_errors=True)


def main():
    def stop(signum, _):
        raise KeyboardInterrupt(f"신호 {signum}(제한 시간 {LIMIT}초 포함)")

    signal.signal(signal.SIGALRM, stop)
    signal.signal(signal.SIGTERM, stop)
    signal.alarm(LIMIT)
    began = time.time()
    if listening():
        raise SystemExit(f"5071~5079 사용 중: {listening()}")
    leftover = psql("SELECT datname FROM pg_database WHERE datname LIKE 'nexus_cut\\_%'").split()
    if leftover:
        print(f"남아 있던 임시 DB를 지우고 시작: {leftover}", flush=True)
        for n in leftover:
            drop_db(n)
    tools = tempfile.mkdtemp(prefix="cutover-bin-")
    env = None
    try:
        precheck_static()
        updater_bin = os.path.join(tools, "updater")
        subprocess.run(["go", "build", "-o", updater_bin, "./cmd/updater"], cwd=CORE, check=True, timeout=600)
        if not ONLY or "1" in ONLY:
            deskmove_streams()
        for key, title, variant, fn in SCENARIOS:
            if ONLY and key not in ONLY:
                continue
            if not ONLY and key.startswith("d") and not STATE["store_broken"]:
                continue
            GROUP[0] = key
            t0 = time.time()
            print(f"\n== {title}", flush=True)
            try:
                env = Env(updater_bin, variant)
                env.setup()
                fn(env)
            except Exception as e:
                chk("시나리오가 끝까지 돎", False, f"{type(e).__name__}: {e}")
                traceback.print_exc()
            finally:
                if env:
                    env.teardown()
                    env = None
            print(f"  ({time.time() - t0:.0f}초)", flush=True)
    except KeyboardInterrupt as e:
        chk("제한 시간·중단 없이 끝남", False, str(e))
    finally:
        signal.alarm(0)
        if env:
            env.teardown()
        shutil.rmtree(tools, ignore_errors=True)

    print("\n== 합계")
    titles = {k: t for k, t, _, _ in SCENARIOS}
    for key in dict.fromkeys(r[0] for r in RESULTS):
        rs = [r for r in RESULTS if r[0] == key]
        n = lambda st, extra: sum(1 for r in rs if r[2] == st and r[4] == extra)
        print(f"  {titles.get(key, key)}: 지시 항목 PASS {n('PASS', False)} FAIL {n('FAIL', False)} SKIP {n('SKIP', False)}"
              f" / 추가 항목 PASS {n('PASS', True)} FAIL {n('FAIL', True)}")
    fails = [r for r in RESULTS if r[2] == "FAIL"]
    print(f"  전체: PASS {sum(r[2] == 'PASS' for r in RESULTS)} · FAIL {len(fails)} · SKIP {sum(r[2] == 'SKIP' for r in RESULTS)} · {time.time() - began:.0f}초")
    if STATE["downtime"]:
        print(f"  리-1 끊긴 시간: {STATE['downtime']:.1f}초")
    if STATE.get("broken_downtime"):
        print(f"  추-7 끊긴 시간(옛 서버 복귀까지): {STATE['broken_downtime']:.1f}초")
    if not KEEP:
        dbs = psql("SELECT count(*) FROM pg_database WHERE datname LIKE 'nexus_cut\\_%'")
        mine = [p for p in all_pids() if "/cutover-" in proc_link(p, "exe") or "/cutover-" in proc_link(p, "cwd")]
        print(f"  뒷정리: 5071~5079 LISTEN {len(listening())} · nexus_cut_ DB {dbs} · 남은 프로세스 {len(mine)}")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
