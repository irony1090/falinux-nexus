#!/usr/bin/env bash
# desk의 이메일 인증·업데이트 app·updater API 확인 4개를 차례로. 임시 DB·desk 5051을 직접 띄우고 끝나면 지운다(개발·빌드본은 안 건드림)
# 필요: docker postgres15, go, python3. 실행: bash scripts/check/desk/api-run.sh [email-api updates-api updater-run updater-deploy] (인자 없으면 전부)
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
export CHECK_DB=nexus_deskapi_tmp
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
export DESK_LOG="$work/desk.log" # email-api가 발송 꺼짐 모드 메일(로그)을 읽는다
desk=""
cleanup() {
    [[ -n "$desk" ]] && kill "$desk" 2>/dev/null && wait "$desk" 2>/dev/null || true
    psql workspace "DROP DATABASE IF EXISTS $CHECK_DB" || true
    rm -rf "$work"
}
trap cleanup EXIT

mkdir "$work/web" "$work/view" "$work/store" "$work/tmp"
(cd "$root/apps/core" && go build -o "$work/desk" ./cmd/desk && go build -o "$work/updater" ./cmd/updater)
sed -E -e 's/^PORT=.*/PORT=5051/' -e 's/^IP=.*/IP=127.0.0.1/' -e "s/^DB_NAME=.*/DB_NAME=$CHECK_DB/" "$root/apps/core/cmd/desk/dev.env" > "$work/desk.env"
printf '\nWEB_DIR="%s/web"\nVIEW_CACHE_DIR="%s/view"\nUPDATE_STORE_DIR="%s/store"\n' "$work" "$work" "$work" >> "$work/desk.env"
# 치환이 안 먹으면 개발 DB에 붙거나 실제 메일이 나가므로 띄우기 전에 멈춘다
for want in PORT=5051 IP=127.0.0.1 "DB_NAME=$CHECK_DB"; do
    grep -qx "$want" "$work/desk.env" || { echo "env 치환 실패: $want" >&2; exit 1; }
done
if grep -E '^BREVO_API_KEY=' "$work/desk.env" | grep -qvE '^BREVO_API_KEY=("")?[[:space:]]*$'; then echo "dev.env에 메일 발송 키가 있음 — 중단" >&2; exit 1; fi
psql workspace "DROP DATABASE IF EXISTS $CHECK_DB"
psql workspace "CREATE DATABASE $CHECK_DB OWNER irony"
TMPDIR="$work/tmp" "$work/desk" -env "$work/desk.env" > "$DESK_LOG" 2>&1 & # TMPDIR: 업로드 임시 폴더도 작업 폴더 안에
desk=$!
for _ in $(seq 1 40); do curl -s -o /dev/null "$BASE/" && break; sleep 0.25; done
kill -0 "$desk" 2>/dev/null && curl -s -o /dev/null "$BASE/" || { echo "desk가 안 뜸" >&2; tail -20 "$DESK_LOG"; exit 1; }

failed=()
for t in "${all[@]}"; do
    [[ " ${picked[*]} " == *" $t "* ]] || continue
    echo "== $t"
    UPDATER="$work/updater" python3 "$here/$t.py" || { failed+=("$t"); tail -5 "$DESK_LOG"; }
done
if [[ ${#failed[@]} -gt 0 ]]; then echo "실패: ${failed[*]}" >&2; exit 1; fi
echo "전부 통과"
