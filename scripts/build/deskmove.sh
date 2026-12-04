#!/usr/bin/env bash
# deskmove(옛 supervisor DB -> desk DB 복사 도구) 빌드: build/<폴더명>/deskmove[.exe] — 인자 = common.sh. embed env 없음(태그 없음)
set -euo pipefail
source "$(dirname "$0")/common.sh"
build_parse "$@"

bin="$out/deskmove$ext"
refuse_exists "$bin"
mkdir -p "$out"
echo "[deskmove] go build ${goos:-이 PC}/${goarch:-이 PC}"
if ! go_build deskmove "$bin" "$goos" "$goarch"; then
    fail_clean "$bin" "[deskmove] 실패 -> $bin 지움"
fi
echo "[deskmove] 완료: $bin"
