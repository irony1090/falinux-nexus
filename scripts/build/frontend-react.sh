#!/usr/bin/env bash
# React 탁자 프론트 빌드: build/<폴더명>/web/ — 인자 = common.sh(--os·--arch는 상관없음). 옛 Vue(frontend.sh, M-5에서 지움)와 같은 web/ 자리라 한 폴더에 하나만
set -euo pipefail
source "$(dirname "$0")/common.sh"
build_parse "$@"

dir="$out/web"
refuse_exists "$dir"
mkdir -p "$out"
echo "[frontend-react] 타입 검사 + vite build"
# VITE_API_URL을 비워 같은 출처로 요청한다(supervisor가 web/과 /api를 같이 내보냄)
if ! (cd "$root/apps/frontend-react" && npx tsc -b && VITE_API_URL= npx vite build --outDir "$dir" --emptyOutDir); then
    fail_clean "$dir" "[frontend-react] 실패 -> $dir 지움"
fi
echo "[frontend-react] 완료: $dir"
