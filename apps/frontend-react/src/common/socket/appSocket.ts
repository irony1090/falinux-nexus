import { getBaseURL } from '../api/api.util'
import { buildSocketURL } from '../api/apiUrl'
import { readTabId } from '../util/tabId.util'
import { createSocket } from './socket'

// 앱 소켓 하나(/api/subscribe). 재연결 횟수 제한 없음 — 옛 maxRetries: 2는 모바일 복귀 때 두 번 다 실패하면 영영 끊긴 채였음
export const appSocket = createSocket(() => buildSocketURL(getBaseURL(), readTabId()))
