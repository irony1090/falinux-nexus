#!/usr/bin/env bash
# supervisor의 이메일 인증·업데이트 app·updater API 확인 4개를 차례로. 임시 DB·supervisor 5051을 직접 띄우고 끝나면 지운다(개발·빌드본은 안 건드림)
# 필요: docker postgres15, go, python3. 실행: bash scripts/check/supervisor/api-run.sh [email-api updates-api updater-run updater-deploy] (인자 없으면 전부)
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
export CHECK_DB=nexus_supervisorapi_tmp
export BASE=http://127.0.0.1:5051
all=(email-api updates-api updater-run updater-deploy) # 순서 의존: email-api는 첫 계정(관리자) 확인이 있어 빈 DB에서 맨 먼저
picked=("$@")
[[ ${#picked[@]} -gt 0 ]] || picked=("${all[@]}")
for t in "${picked[@]}"; do
    [[ " ${all[*]} " == *" $t "* ]] || { echo "모르는 시험: $t (${all[*]})" >&2; exit 2; }
done
if ss -ltn | grep -q ':5051\b'; then echo "5051 사용 중" >&2; exit 1; fi # trap 앞: 남이 쓰는 중이면 아무것도 안 지움
psql() { docker exec postgres15 psql -U irony -d "$1" -v ON_ERROR_STOP=1 -qAtc "$2"; }

work="$(mktemp -d)"
export SUPERVISOR_LOG="$work/supervisor.log" # email-api가 발송 꺼짐 모드 메일(로그)을 읽는다
supervisor=""
cleanup() {
    [[ -n "$supervisor" ]] && kill "$supervisor" 2>/dev/null && wait "$supervisor" 2>/dev/null || true
    psql workspace "DROP DATABASE IF EXISTS $CHECK_DB" || true
    rm -rf "$work"
}
trap cleanup EXIT

mkdir "$work/web" "$work/view" "$work/store" "$work/tmp"
(cd "$root/apps/core" && go build -o "$work/supervisor" ./cmd/supervisor && go build -o "$work/updater" ./cmd/updater)
sed -E -e 's/^PORT=.*/PORT=5051/' -e 's/^IP=.*/IP=127.0.0.1/' -e "s/^DB_NAME=.*/DB_NAME=$CHECK_DB/" "$root/apps/core/cmd/supervisor/dev.env" > "$work/supervisor.env"
printf '\nWEB_DIR="%s/web"\nVIEW_CACHE_DIR="%s/view"\nUPDATE_STORE_DIR="%s/store"\n' "$work" "$work" "$work" >> "$work/supervisor.env"
# 치환이 안 먹으면 개발 DB에 붙거나 실제 메일이 나가므로 띄우기 전에 멈춘다
for want in PORT=5051 IP=127.0.0.1 "DB_NAME=$CHECK_DB"; do
    grep -qx "$want" "$work/supervisor.env" || { echo "env 치환 실패: $want" >&2; exit 1; }
done
if grep -E '^BREVO_API_KEY=' "$work/supervisor.env" | grep -qvE '^BREVO_API_KEY=("")?[[:space:]]*$'; then echo "dev.env에 메일 발송 키가 있음 — 중단" >&2; exit 1; fi
psql workspace "DROP DATABASE IF EXISTS $CHECK_DB"
psql workspace "CREATE DATABASE $CHECK_DB OWNER irony"
TMPDIR="$work/tmp" "$work/supervisor" -env "$work/supervisor.env" > "$SUPERVISOR_LOG" 2>&1 & # TMPDIR: 업로드 임시 폴더도 작업 폴더 안에
supervisor=$!
for _ in $(seq 1 40); do curl -s -o /dev/null "$BASE/" && break; sleep 0.25; done
kill -0 "$supervisor" 2>/dev/null && curl -s -o /dev/null "$BASE/" || { echo "supervisor가 안 뜸" >&2; tail -20 "$SUPERVISOR_LOG"; exit 1; }

failed=()
for t in "${all[@]}"; do
    [[ " ${picked[*]} " == *" $t "* ]] || continue
    echo "== $t"
    UPDATER="$work/updater" python3 "$here/$t.py" || { failed+=("$t"); tail -5 "$SUPERVISOR_LOG"; }
done
echo "== secret-mask"
# 로그 비밀값 가림: supervisor 로그에 env의 비밀값 원문이 없어야 함. 값·로그 줄은 절대 출력하지 않는다
python3 -I - "$work/supervisor.env" "$SUPERVISOR_LOG" <<'PY' || failed+=(secret-mask)
import re, sys, urllib.parse

env = {}
for line in open(sys.argv[1], encoding="utf-8"):
    m = re.match(r"\s*(?:export\s+)?([A-Z_]+)\s*=\s*(.*?)\s*$", line)
    if m:
        v = m.group(2)
        env[m.group(1)] = v[1:-1] if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'" else v
log = open(sys.argv[2], encoding="utf-8", errors="replace").read()
loaded = [l for l in log.splitlines() if "Loaded {" in l]
fails = 0


def ok(name, cond):
    global fails
    print(("PASS " if cond else "FAIL ") + name)
    fails += not cond


ok("Loaded 줄이 있음", bool(loaded))
ok("대조: 비밀 아닌 DB_NAME 값은 Loaded 줄에서 찾아짐(비교 방법 확인)", bool(env.get("DB_NAME")) and all(env["DB_NAME"] in l for l in loaded))
ok("Loaded 줄에 *** 3개 이상", bool(loaded) and all(l.count("***") >= 3 for l in loaded))
for key in ("DB_PASS", "SESSION_KEY", "KEY_SECRET"):
    v = env.get(key, "")
    in_loaded = any(v in l for l in loaded)
    in_log = v in log or urllib.parse.quote(v, safe="") in log # DB 접속 문자열은 퍼센트 인코딩될 수 있음
    state = "값을 못 읽음" if not v else f"Loaded 줄 {'들어 있음' if in_loaded else '없음'} · 로그 전체 {'들어 있음' if in_log else '없음'}"
    ok(f"{key}: {state}", bool(v) and not in_loaded and not in_log)
sys.exit(1 if fails else 0)
PY
if [[ ${#failed[@]} -gt 0 ]]; then echo "실패: ${failed[*]}" >&2; exit 1; fi
echo "전부 통과"
