import { appSocket } from '../common/socket/appSocket'
import { bindSocketWake } from '../common/socket/socketWake'
import { bindTabId } from '../common/util/tabId.util'
import { bindDesk } from '../feature/desk/store/desk.store'
import { bindPresence } from '../feature/desk/zone/presence.store'
import { bindNodes } from '../feature/node/store/nodeSignals'
import { bindDevices } from '../feature/worker/store/roster'
import { bindTransfers } from '../feature/worker/store/transfers'
import { bindTerm, resetTerms } from '../feature/process/store/term.store'
import { bindAgent, resetAgents } from '../feature/process/store/agent.store'
import { authStore, bindSessionEnd, getAuth } from '../feature/user/store/auth.store'
import { bindSettings } from '../feature/settings/settings.store'
import { bindPush } from '../feature/push/push.store'

// 앱 시작 때 한 번(컴포넌트 밖 — StrictMode가 효과를 두 번 돌려도 한 번만 묶인다)
let bound = false
export function bootstrap() {
  if (bound) return
  bound = true
  bindTabId(appSocket)
  bindSocketWake(appSocket)
  bindSessionEnd(appSocket)
  bindSettings(appSocket)
  bindPush(appSocket)
  bindDesk(appSocket)
  bindPresence(appSocket)
  bindTerm(appSocket)
  bindAgent(appSocket)
  bindNodes(appSocket)
  bindDevices(appSocket)
  bindTransfers(appSocket)
  // 로그인 중이면 어느 페이지든 소켓 연결, 로그아웃이면 끊음. 로그인 여부가 바뀔 때만(값만 새로 읽을 때는 건드리지 않음)
  let on = false
  authStore.subscribe(() => {
    const next = !!getAuth()
    if (next === on) return
    on = next
    if (next) appSocket.connect()
    else {
      appSocket.disconnect()
      resetTerms() // 이전 계정의 터미널 화면을 비움
      resetAgents()
    }
  })
}
