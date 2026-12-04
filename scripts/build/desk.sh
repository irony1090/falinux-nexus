#!/usr/bin/env bash
# desk(supervisor, 탁자·카드 방식) 빌드: build/<폴더명>/desk[.exe] — 인자 = common.sh
set -euo pipefail
source "$(dirname "$0")/common.sh"
build_parse "$@"
build_go_target desk
