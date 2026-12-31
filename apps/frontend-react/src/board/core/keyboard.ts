// 모바일 키보드 열림 판정(N7) = 기준 높이 방식, 브라우저별 실측 → vault REF-mobile-viewport.md 2·3절
export const KB_GAP = 120 // 기준보다 이만큼 줄면 열림 · 열린 동안 가장 낮았던 높이에서 이만큼 커지면 닫힘
const FS_GAP = 200 // 전체 화면을 켜고 끈 직후: 막대가 한꺼번에 바뀌어(삼성 135) 120을 넘는다. 키보드는 250 이상
const FS_MS = 1000
export const KB_SETTLE = 1000 // 닫힌 채 이만큼 그대로면 지금 높이를 기준으로(kbSettle)

export interface KbJudge { base: number; w: number; open: boolean; low: number; fs: boolean; fsUntil: number }
export const newKbJudge = (): KbJudge => ({ base: 0, w: 0, open: false, low: 0, fs: false, fsUntil: 0 })

// 높이가 바뀔 때마다 부름. 바뀐 것만 알림(그대로면 undefined)
// 재발 방지(KB1): 기준은 닫힌 동안 올라가기만 해서(열리는 도중의 높이를 기준으로 삼지 않게) 막대가 숨었을 때 높이가 남으면
// 키보드를 내려도 기준에 못 미쳐 열림으로 굳었다 -> 닫힘은 low로도 보고, 닫힌 채 멈추면 기준을 다시 잡는다
export function kbJudge(b: KbJudge, full: number, w: number, fs: boolean, touch: boolean, now: number): 'open' | 'close' | undefined {
  if (fs !== b.fs) {
    b.fs = fs
    b.fsUntil = now + FS_MS
  }
  if (Math.abs(w - b.w) > 1) {
    b.w = w
    if (b.open) b.low = full
    else b.base = full
  }
  if (!b.open) {
    if (full >= b.base - (now < b.fsUntil ? FS_GAP : KB_GAP)) return void (b.base = Math.max(b.base, full))
    if (!touch) return void (b.base = full) // 터치 기기가 아니면 키보드가 아니라 창 크기 변화
    b.open = true
    b.low = full
    return 'open'
  }
  b.low = Math.min(b.low, full)
  if (full < b.base - KB_GAP && full < b.low + KB_GAP) return
  b.open = false
  b.base = full
  return 'close'
}

export const kbSettle = (b: KbJudge, full: number) => {
  if (!b.open) b.base = full
}

// KB2: 삼성 인터넷은 전체 화면에서도 키보드 위에 얇은 주소 줄(24px)을 남기는데 어떤 높이 값에서도 빼지 않는다(기본 화면은 뺌, 2026-12-31 실측)
// KB4: 넓은 화면(폴드 펼침 704)만. 접은 폭(480)은 브라우저가 이미 빼서 또 빼면 틈이 벌어진다
const STRIP_W = 600
export const kbStrip = (ua: string, fs: boolean, open: boolean, w: number) => (open && fs && w >= STRIP_W && ua.includes('SamsungBrowser/') ? 24 : 0)
export const kbStripNow = (open: boolean) => kbStrip(navigator.userAgent, !!document.fullscreenElement, open, document.documentElement.clientWidth)
