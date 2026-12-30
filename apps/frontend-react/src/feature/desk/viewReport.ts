import type { BoardHandle } from '@/board/view/Board'
import { appSocket } from '@/common/socket/appSocket'
import { camStore } from './component/CameraTools'
import { PILL_BAND } from './zone/zoneCam'

// 이 탭이 비추는 탁자 영역을 서버에 알림(TAB:CAMERA) — 터미널의 AI가 "보는 화면 안"에 카드를 놓을 때 씀(vault REF-agent-mcp.md "자리 도구").
// 움직이는 동안은 안 보냄: 카메라·창 크기가 멈췄을 때, 다시 붙었을 때, 한동안 만에 만졌을 때만

const SETTLE_MS = 300
const TOUCH_GAP_MS = 3000 // 만지는 동안 "마지막으로 만진 화면"을 새로 알리는 간격

let touched = 0 // 마지막으로 만진 시각, 0 = 아직 없음

export function watchDeskView(hash: string, board: () => BoardHandle | null) {
  let timer = 0, late = 0, sent = 0
  const send = () => {
    const v = board()?.view(), s = board()?.cam()?.s
    if (!v || !s || appSocket.status.get() !== 'CONNECTED') return
    clearTimeout(late)
    late = 0
    sent = Date.now()
    const r = Math.round
    // 아래 알약 띠에 가리는 만큼은 보이는 영역에서 뺌
    appSocket.emit('TAB:CAMERA', {
      hash, x: r(v.x), y: r(v.y), w: r(v.w), h: r(v.h - PILL_BAND / s), zoom: s, vw: r(v.w * s), vh: r(v.h * s),
      idle: touched ? Math.max(0, sent - touched) : -1,
    })
  }
  const soon = () => {
    clearTimeout(timer)
    timer = window.setTimeout(send, SETTLE_MS)
  }
  const touch = () => {
    touched = Date.now()
    const wait = sent + TOUCH_GAP_MS - touched
    if (wait <= 0) send()
    else if (!late) late = window.setTimeout(send, wait) // 간격 안의 만짐도 버리지 않음
  }
  const acts = ['pointerdown', 'keydown', 'wheel'] as const
  const opt = { capture: true, passive: true }
  acts.forEach((n) => window.addEventListener(n, touch, opt))
  window.addEventListener('resize', soon)
  const offs = [camStore.subscribe(soon), appSocket.status.subscribe(soon)]
  soon()
  return () => {
    clearTimeout(timer)
    clearTimeout(late)
    acts.forEach((n) => window.removeEventListener(n, touch, opt))
    window.removeEventListener('resize', soon)
    offs.forEach((off) => off())
  }
}
