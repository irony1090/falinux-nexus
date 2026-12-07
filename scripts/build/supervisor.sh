#!/usr/bin/env bash
# supervisor(탁자·카드 방식, 12-07 cmd/desk에서 이름 바꿈) 빌드: build/<폴더명>/supervisor[.exe] — 인자 = common.sh
set -euo pipefail
source "$(dirname "$0")/common.sh"
build_parse "$@"
build_go_target supervisor
