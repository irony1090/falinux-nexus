import { measureFling, type FlingMotion } from './fling'
import { flingStart, flingStep, type Inertia } from './motion'
import { closestIn, foreign, gripTarget, screenScale } from './scale'
import type { Pt } from './types'

// 포인터 입력 -> 동작 신호. 시작 동작 E1(탭)~E5(핀치·휠) = vault REF-util-board-gesture-def.md 0·1절
// 누름 -> N 전에 뗌 = 탭 / N 전에 8px 넘게 움직임 = 화면 이동(이동·크기 상태 항목은 끌기) / N 동안 누르고 있음 = 드래그 유지(hold)
// DOM 표시 속성: data-board-item(항목) · data-board-grip(누르면 그 항목의 data-board-grip-to를 누른 것, NL1) · data-board-resize(크기 손잡이, data-board-corner = 모서리, + data-board-zone = 8px 움직인 뒤에야 크기·그 전엔 바탕 누름) · data-board-ui(보드가 무시)
//   · data-board-scroll(안에서 스크롤 먼저) · data-board-tap(누르면 집기 없이 탭만, 예: 카드 안 링크 글귀)
// 이동·크기 상태 항목(carry) 안의 글자 입력칸·버튼 = 탭은 그 칸, 8px 넘게 끌면 항목 끌기(수정 상태의 제목 칸, 2026-11-16). 글 편집(contenteditable)은 늘 브라우저
// 두 번 탭 끌기(R4): 탭 직후 같은 자리를 다시 눌러 끌면(방향 무관, HP E3) 확대(아래)/축소(위), 끌지 않고 떼면 dblTap(DE2)
// 탁자 끌기(휠-B, 2026-12-04): 마우스 휠 버튼 또는 Alt+왼쪽 버튼으로 누르면 어디서든(카드·입력칸 위도) 바로 화면 이동
// 카메라 모드(2026-12-05): 카드 위 누름도 바탕 누름으로(카드는 반응 없음), 휠 = 늘 확대, 영역 그리기 = [영역] 단추 또는 누르고 있기 뒤 끌기(REF-camera-mode.md)
// 선택 모드(2026-12-06): 카드 안 누름을 전부 가져감 — 탭 = tap(id), carry 자리(머리 띠) 끌기 = 끌기, 그 밖 끌기 = 고르기 사각형, 두 번 탭 없음(REF-select-mode.md)
// 끌기 중 둘째 손가락(TR1, 2026-12-10, REF-card-touch.md): 터치로 항목을 끄는 중 둘째 손가락을 대면 항목을 그 자리에 놓고 크기 조절(두 손가락 간격의 가로 변화 = 폭, 세로 = 높이).
//   둘째 손가락이 닿은 동안 = 크기만(자리 그대로), 떼면 첫 손가락으로 다시 끌기
// 누르고 있기 뒤 첫 방향(HP, 2026-12-18, REF-hold-pick.md): N 동안 누르면 메뉴가 뜨고, 그 뒤 처음 DECIDE_PX 움직인 방향이
//   메뉴 쪽 = 메뉴 고르기 / 그 밖 = 사각형(고르기·카메라 모드 영역)으로 뗄 때까지 고정. 움직이지 않고 떼면 메뉴가 남음(holdEnd 'stay').
//   메뉴가 없는 자리(카드 몸통)는 N 뒤 어느 방향이든 사각형. 사각형이 되는 누름 = rectOk()
// 탭 포커스(TF, 2026-12-27, REF-tap-focus.md): 고르지 않은 항목(opt.guard) 안의 브라우저 몫 누름(몸통 data-board-ui·입력칸·컨트롤)도 보드가 받음 —
//   끌기 = 화면 이동, 움직이지 않고 뗌 = tap(고름, 그 요소의 click은 그대로 감), 터치로 N 동안 누름 = 고르고 그 누름을 항목에 넘김

export interface GestureHandlers {
  down(dbl: boolean): void // 누르는 순간(관성·애니메이션 멈춤). dbl = 두 번 탭 후보(앞 탭에 이어 누름)
  release(): void // 손가락·버튼이 모두 떨어짐(어떤 동작이었든 마지막에)
  pressStart(id: string | undefined, target: Element | null, at: Pt, touch: boolean, dbl: boolean, rect?: boolean): void // 누름 지시자를 띄울 때. dbl = 두 번째 누름(확대 끌기 안내), rect = 누르고 있으면 사각형으로 갈 수 있는 누름(HP)
  pressEnd(zoom?: boolean): void // 누름이 탭·hold 아닌 것으로 끝남(화면 이동·핀치·취소·두 번째 누름). zoom = 두 번째 누름을 끌어 확대 끌기로 넘어감
  hold(id: string | undefined, target: Element | null, at: Pt, rect?: boolean): boolean // N 지남. true = 메뉴가 열림(뗄 때까지 holdMove·holdEnd). rect = 첫 방향에 따라 사각형으로 갈 수 있음(HP)
  holdMove(at: Pt): void
  // how(HP): 'stay' = 방향을 정하기 전에 뗌(메뉴를 남겨 탭으로 고르게), 'rect' = 사각형으로 넘어감(메뉴를 바로 닫음, cancel = true)
  holdEnd(at: Pt, cancel: boolean, how?: 'stay' | 'rect'): void
  holdAim?(a: Pt, b: Pt): 'menu' | 'rect' | undefined // HP: a에서 b로 옮긴 첫 방향이 메뉴 쪽인지. undefined = 아직 모름(메뉴 자리를 못 잼) -> 다음 움직임에 다시 물음. 없으면 늘 메뉴
  rectReady?(id: string | undefined, target: Element | null, at: Pt): void // HP: 메뉴 없는 자리에서 N 지남 = 다음 움직임이 사각형(떼면 탭 그대로)
  grabAt?(id: string, at: Pt, first: boolean): void // 바로 끌리는 자리를 누름(first) · 끌기 전에 움직임. 누르고만 있어도 시간을 재는 사용처용
  grabLost?(): void // 그 누름이 두 손가락 동작이 됨
  lift(id: string, at: Pt, target: Element | null): void // 끌기 시작(carry 항목만)
  dragMove(at: Pt): void
  drop(m?: FlingMotion): void // m = 놓기 직전 움직임(던지기 판정은 사용처)
  tap(id: string | undefined, target: Element | null, at: Pt, client?: Pt): void // client = 브라우저 화면 좌표(뗀 자리)
  dblTap?(id: string | undefined, target: Element | null, at: Pt, client: Pt): void // DE2: 두 번째 누름을 끌지 않고 뗌(client = 브라우저 화면 좌표)
  pan(dx: number, dy: number): void
  panEnd(v: Pt): void // 끌기를 뗄 때 속도(px/s), 멈췄다 떼면 0 (R2 관성)
  zoom(factor: number, at: Pt, px?: number): void // px = 터치로 만든 확대의 손가락 거리(걸림 세기를 px로 잼). 마우스·휠은 없음
  wheel?(d: Pt, ctrl: boolean, at: Pt): boolean // true = 처리함(기본 확대 안 함). 자석 모드 휠 이동(M5)
  resizeStart(id: string, corner: string | undefined, at: Pt): void // at = 누른 곳(GR2 잡기 표시 자리)
  resizeMove(dx: number, dy: number): void // 누른 곳부터 끈 거리(화면 px)
  resizeEnd(): void
  // TR1: 끄는 중(또는 크기 조절을 막 끝낸 id 항목)에 둘째 손가락이 닿음. 'size' = 끌던 항목을 놓고 크기 조절 시작(이후 resizeMove·resizeEnd),
  // 'end' = 놓기만 하고 크기 조절은 없음(끌기 끝), undefined = 아무 일 없음(끌기 그대로)
  sizeStart?(id: string | undefined, at: Pt, anchor?: string): 'size' | 'end' | undefined // at = 첫 손가락 자리(TR2 잡은 쪽 고정), anchor = 누른 표의 data-board-grip-anchor(NL4)
  rectMove?(a: Pt, b: Pt, pick: boolean): void // 사각형 그리기: a = 누른 곳, b = 지금(보드 기준 px). pick = 고르기 사각형(아니면 카메라 모드 영역)
  rectEnd?(a: Pt, b: Pt, cancel: boolean, pick: boolean): void
  pick?(id: string): void // TF: 탭 없이 그 항목을 고름(몸통의 오른쪽 클릭 · 터치로 누르고 있기 · guard가 아닌 항목의 몸통 누름)
}

export interface GestureOptions {
  holdMs?(): number // 드래그 유지 시간(N). 기본 HOLD_MS
  dblMs?(): number // 두 번 탭 판정 시간. 기본 DBL_MS
  canHold?(id: string | undefined, target: Element | null): boolean // false = 오래 눌러도 탭(로그인 보드). 없으면 false
  carry?(id: string, target: Element | null): boolean // true = 누르고 움직이면 바로 끌기(이동·크기 상태 항목)
  liftSlop?(id: string, target: Element | null): number // 그 항목은 이만큼(px) 움직여야 끌기 시작(기본 = MOVE_TOL). 그 전엔 누름 그대로(떼면 탭)
  inertia?(): Inertia | undefined // 스크롤 칸 관성(보드 관성과 같은 값)
  isolateScroll?(): boolean // false = 스크롤 칸 끝에서 남은 끌기·휠을 보드로 넘김(자석 화면). 기본 true
  panFromControls?(): boolean // true = 버튼 등 컨트롤 위에서(글자 입력칸 제외) 시작한 끌기도 보드 이동(자석 가입 화면). 탭은 그대로 그 컨트롤에
  camera?(): boolean // 카메라 모드
  rectArmed?(): boolean // 카메라 모드 [영역] 단추: 다음 한 번 끌기 = 영역 그리기
  select?(): boolean // 선택 모드(카메라 모드가 먼저)
  holdRect?(): boolean // HP: 카메라·선택 모드가 아닌 누름도 누르고 있기 뒤 끌면 고르기 사각형(선택 모드 들어가기)
  panKey?(e: { altKey: boolean }): boolean // 화면 이동 키를 누르는 중(없으면 Alt). 키를 바꾸는 사용처가 줌
  wheelPan?(): boolean // WP(REF-wheel-pan.md): Ctrl 없는 휠 = 카메라 이동(Ctrl+휠·핀치 = 확대)
  guard?(id: string, target: Element | null): boolean // TF: true = 이 항목은 고르지 않은 항목 -> 몸통 누름도 보드가 받음(끌기 = 화면 이동, 탭 = 고름)
  wheelInto?(target: Element | null): boolean // WP: true = 이 휠은 그 카드 안으로(고른 카드·창) = 예전 처리, 끝이면 아무 일 없음
}

export const HOLD_MS = 400 // E3(드래그 유지) N(2026-11-15 사용자 600 -> 400)
export const DBL_MS = 300 // 두 번 탭 판정
const DBL_TOL = 40 // 두 번째 누름이 첫 탭에서 이 안이면 두 번 탭 후보(px)
const DTZOOM_GAIN = 0.01 // 두 번 탭 끌기: 1px당 log 배율
export const PC_ZOOM_SENS = 0.25 // PC 확대 감도(12-18 사용자 "PC에선 너무 감도가 높아" 0.5 -> "절반?" 0.25, 폰은 적정): Ctrl+휠·터치패드 핀치·마우스 두 번 클릭 끌기의 log 배율에 곱함
export const VEL_WINDOW = 80, STILL_MS = 50 // 뗄 때 속도 = 최근 80ms, 50ms 이상 멈췄다 떼면 0
// 관성 튕김 막기(2026-12-04): 기록이 MIN_VEL_MS보다 짧으면 속도 0(몇 ms에 몇 px = 수천 px/s로 부풂).
// 두 손가락 동작에서 한 손가락이 남은 끌기는 AFTER_PINCH_MS 넘게 끌어야 그 손가락 속도로 관성(남은 손가락의 핀치 움직임이 관성으로 가지 않게).
// 그 전에 다 떼면 = 두 손가락 동작을 뗀 것 -> 이동으로 정해졌으면 첫 손가락을 떼기 직전의 가운데 점 속도로 관성, 확대·축소면 0(Q6·Q7)
// 두 손가락 판정(Q8(판정 고정)): 처음 DECIDE_PX 움직이는 동안 화면은 그대로, 넘으면 거리 변화 > 가운데 점 이동 = 확대·축소만(Q9(확대 중 이동) = 이동 없음), 아니면 이동만. 다 뗄 때까지 고정
const MIN_VEL_MS = 20, AFTER_PINCH_MS = 150, PINCH_SAMPLE_MS = 40, DECIDE_PX = 16
const MOVE_TOL = 8
export const WHEEL_GAIN = 0.0022
const TRACKPAD_GAIN = 0.01, LINE_PX = 16
const NOTCH_LOG = WHEEL_GAIN * 100 // 마우스 휠 한 칸(100px)의 확대량(log)
/** 휠 1px당 확대 배율(log). 창 확대(BoardWindow)도 같이 씀.
 *  휠-A: 터치패드 핀치(브라우저가 작은 값의 Ctrl+휠로 보냄)는 크게, Ctrl+마우스 휠 한 칸은 Ctrl 없이와 같게.
 *  한 번 확대량 = min(TRACKPAD·d, max(한 칸, WHEEL·d)) — d가 커져도 확대량이 줄지 않게 이음(Q5(40 경계), 옛 40px 문턱은 39 -> 40에서 확대량이 뚝 떨어짐) */
export const wheelGain = (e: Pick<WheelEvent, 'ctrlKey' | 'deltaMode' | 'deltaY'>) => {
  const d = Math.abs(e.deltaY)
  if (!e.ctrlKey || e.deltaMode !== 0 || !d) return WHEEL_GAIN
  return Math.min(TRACKPAD_GAIN * d, Math.max(NOTCH_LOG, WHEEL_GAIN * d)) / d
}
/** 터치패드 핀치(브라우저가 작은 Ctrl+휠로 보냄) = 가속 없이 wheelGain 그대로(WA4).
 *  WT2: 경계 = wheelGain이 "마우스 한 칸" 양으로 바뀌는 값(약 22). 100이면 한 칸이 53·80으로 오는 마우스의 Ctrl+휠이 옛 큰 배율로 감 */
const PINCH_MAX_D = NOTCH_LOG / TRACKPAD_GAIN
const isPinchWheel = (e: Pick<WheelEvent, 'ctrlKey' | 'deltaMode' | 'deltaY'>) =>
  e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) > 0 && Math.abs(e.deltaY) < PINCH_MAX_D
// 작업 9 휠 가속(WA1~WA3, REF-desk-1208): 한 칸(100px)만 = 약 8%, 최근 ACCEL_MS 휠 속도가 빠를수록 칸당 최대 약 30%.
// 방향이 바뀌거나 ACCEL_REST 쉬면 처음부터. 속도 = 최근 ACCEL_MS 안 휠 양 합(지금 것 포함) / ACCEL_MS
const ACCEL_MS = 200, ACCEL_REST = 250
const SLOW_LOG = Math.log(1.08) / 100, FAST_LOG = Math.log(1.3) / 100 // 1px당 log 배율: 한 칸만 / 최대
const V_SLOW = 0.5, V_FAST = 2 // px/ms: 한 칸(100/200) 이하 = 가속 없음, 0.2초에 네 칸(초당 약 20칸) 이상 = 최대
/** 휠 이벤트마다 확대량(log, 부호 = 휠 방향)을 돌려준다. t = 이벤트 시각(ms) */
export const wheelAccel = () => {
  let hist: { t: number; d: number }[] = []
  return (dy: number, t: number) => {
    const prev = hist[hist.length - 1]
    if (!prev || t - prev.t > ACCEL_REST || Math.sign(prev.d) !== Math.sign(dy)) hist = []
    hist = hist.filter((h) => t - h.t < ACCEL_MS)
    hist.push({ t, d: dy })
    const v = hist.reduce((a, h) => a + Math.abs(h.d), 0) / ACCEL_MS
    const r = Math.min(1, Math.max(0, (v - V_SLOW) / (V_FAST - V_SLOW)))
    return dy * (SLOW_LOG + (FAST_LOG - SLOW_LOG) * r)
  }
}
// WP 휠 카메라 이동 가속(감각 숫자, 사용자와 조절 중 12-18): 1px 휠 = PAN_BASE px 화면(12-18 사용자 "32px을 기준으로" = 한 칸 32px), 최근 ACCEL_MS 속도(가로+세로)가 PAN_V_SLOW 이하 = 1배, PAN_V_FAST 이상 = PAN_GAIN_MAX배
export const PAN_BASE = 0.32, PAN_GAIN_MAX = 3
const PAN_V_SLOW = 0.5, PAN_V_FAST = 2 // px/ms
/** 휠 양 d마다 가속을 곱한 양을 돌려준다(부호 = 휠 방향). 방향이 반대로 바뀌거나 ACCEL_REST 쉬면 처음부터. t = 이벤트 시각(ms) */
export const wheelPanAccel = () => {
  let hist: { t: number; d: Pt }[] = []
  return (d: Pt, t: number): Pt => {
    const prev = hist[hist.length - 1]
    if (!prev || t - prev.t > ACCEL_REST || prev.d.x * d.x + prev.d.y * d.y < 0) hist = []
    hist = hist.filter((h) => t - h.t < ACCEL_MS)
    hist.push({ t, d })
    const v = hist.reduce((a, h) => a + Math.abs(h.d.x) + Math.abs(h.d.y), 0) / ACCEL_MS
    const k = PAN_BASE * (1 + (PAN_GAIN_MAX - 1) * Math.min(1, Math.max(0, (v - PAN_V_SLOW) / (PAN_V_FAST - PAN_V_SLOW))))
    return { x: d.x * k, y: d.y * k }
  }
}
// TR1 두 손가락 크기 조절: 간격 변화가 느리면 1:1, 빠를수록 최대 SIZE_GAIN_MAX배(사용자 12-10 "약간의 가속"). 속도 = 최근 SIZE_ACCEL_MS 안 변화량 합 / SIZE_ACCEL_MS
const SIZE_ACCEL_MS = 120, SIZE_V_SLOW = 0.3, SIZE_V_FAST = 1.2, SIZE_GAIN_MAX = 2 // px/ms: 초당 300px 이하 = 가속 없음, 1200px 이상 = 최대
const SIZE_SIDE = 24 // 둘째 손가락이 첫 손가락보다 이만큼 넘게 왼쪽(위)에 닿았으면 그 축은 왼쪽(위)으로 벌릴 때 커짐, 아니면 오른쪽(아래)
/** 간격 변화(dx, dy)마다 가속을 곱한 변화를 돌려준다. t = 이벤트 시각(ms) */
export const sizeAccel = () => {
  let hist: { t: number; d: number }[] = []
  return (dx: number, dy: number, t: number): Pt => {
    hist = hist.filter((h) => t - h.t < SIZE_ACCEL_MS)
    hist.push({ t, d: Math.hypot(dx, dy) })
    const v = hist.reduce((a, h) => a + h.d, 0) / SIZE_ACCEL_MS
    const k = 1 + (SIZE_GAIN_MAX - 1) * Math.min(1, Math.max(0, (v - SIZE_V_SLOW) / (SIZE_V_FAST - SIZE_V_SLOW)))
    return { x: dx * k, y: dy * k }
  }
}
// 입력칸·버튼 등은 브라우저 기본 동작에 맡긴다(가입 폼 카드, H5)
// 늘 브라우저에 맡김(글 편집·스크롤 칸) / 컨트롤 = panFromControls면 끌기만 보드가 가져감
const NATIVE = 'textarea, [contenteditable=""], [contenteditable="true"], [data-board-ui]'
const CONTROL = 'input, select, button, a[href], label'
// 글자 입력칸: 누르기·끌기 = 브라우저(끌어서 글자 선택, 2026-11-14 사용자). 휠은 그대로 보드
const TEXT = 'input:not([type]), input[type=text], input[type=search], input[type=email], input[type=password], input[type=url], input[type=tel], input[type=number]'

const FOCUSABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]' // TF: 마우스 탭이 포커스를 직접 줄 칸(pointerdown을 막아 브라우저가 안 줌)
const POPUP = '[role="combobox"]' // TF: mousedown에 열리는 펼침 목록(MUI Select·Autocomplete). 마우스 탭이 mousedown을 대신 보냄

// DQ11: 카드 안 이미지·글자 위 오른쪽 클릭 = 브라우저 메뉴(복사). 글자 = 누른 점이 글자 줄 사각형 안
const textUnder = (x: number, y: number) => {
  const d = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node } | null }
  const node = d.caretPositionFromPoint?.(x, y)?.offsetNode ?? document.caretRangeFromPoint?.(x, y)?.startContainer
  if (!node || node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) return false
  const r = document.createRange()
  r.selectNodeContents(node)
  return [...r.getClientRects()].some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
}
const copyable = (e: MouseEvent) => {
  const t = e.target instanceof Element ? e.target : null
  return !!t?.closest('[data-board-item]') && (!!t.closest('img') || textUnder(e.clientX, e.clientY))
}
const canScroll = (sc: HTMLElement, dy: number) => (dy < 0 ? sc.scrollTop > 0 : sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1)

type Mode = 'idle' | 'press' | 'pan' | 'drag' | 'resize' | 'pinch' | 'dtzoom' | 'hold' | 'rect' | 'size' | 'sized' // size = TR1 크기 조절 중, sized = 그 뒤 첫 손가락만 남음(움직이면 다시 끌기)

export function attachGestures(el: HTMLElement, h: GestureHandlers, opt: GestureOptions = {}): () => void {
  const panKey = (e: { altKey: boolean }) => opt.panKey?.(e) ?? e.altKey
  // GT1: 표시 속성은 이 보드 안에서만 찾는다(창 안 보드가 창 바깥의 data-board-ui·항목을 자기 것으로 보지 않게)
  const attr = (t: EventTarget | null, name: string) => closestIn(el, t, `[${name}]`)?.getAttribute(name) ?? undefined
  const isNative = (t: EventTarget | null) => !!closestIn(el, t, NATIVE)
  const isControl = (t: EventTarget | null) => !!closestIn(el, t, CONTROL)
  const isText = (t: EventTarget | null) => !!closestIn(el, t, TEXT)
  // 실제로 넘치는 스크롤 칸만(안 넘치는 카드 본문 위 끌기는 보드 이동 그대로)
  const scrollerOf = (t: EventTarget | null) => {
    const sc = closestIn(el, t, '[data-board-scroll]') as HTMLElement | null
    return sc && sc.scrollHeight > sc.clientHeight + 1 ? sc : null
  }
  // 보드 기준 레이아웃 px(확대된 부모 안이면 화면 px를 그 배율로 나눔, GT1)
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const b = el.getBoundingClientRect(), q = screenScale(el)
    return { x: (e.clientX - b.left) / q, y: (e.clientY - b.top) / q }
  }
  const pts = new Map<number, Pt>()
  const spare = new Map<number, Pt>() // 보드가 안 가져간 터치(입력칸·컨트롤·data-board-ui 위). 둘째 손가락이 오면 같이 가져감(제스처-1)
  let mode: Mode = 'idle'
  let start: Pt = { x: 0, y: 0 }, last: Pt = { x: 0, y: 0 }
  let itemId: string | undefined
  let gripAnchor: string | undefined // 이번 누름이 대신 잡는 표에서 시작했으면 그 표가 정한 크기 조절 고정 쪽(NL4)
  let target: Element | null = null
  let scroller: HTMLElement | null = null
  let timer = 0
  let pinch = { d: 1, m: { x: 0, y: 0 } }
  let lastTap = { t: -Infinity, at: { x: 0, y: 0 } }
  let dtCandidate = false // 이번 누름이 두 번 탭 후보
  let fromControl = false // 이번 누름이 컨트롤 위에서 시작
  let carryCtl = false // 이동·크기 상태 항목 안의 글자 입력칸·컨트롤 위 = 탭은 그 칸, 끌면 항목 끌기
  let zone: { id: string; corner?: string } | undefined // CH1 꼭짓점 zone 누름(움직이면 크기, 탭·hold = 바탕)
  let downType = '' // 마지막 누름의 포인터 종류(터치 길게 누르기 메뉴는 늘 막음)
  const dtSens = () => (downType === 'mouse' ? PC_ZOOM_SENS : 1)
  let scrollK = 1 // 스크롤 칸의 화면 px / 레이아웃 px(보드 배율): 손가락과 내용이 같이 움직이게
  let scrolled = false // 이번 끌기가 스크롤 칸을 움직임 -> 뗄 때 보드 관성 없음
  let pinchLeft = 0 // 두 손가락 중 하나를 뗀 시각(그 뒤 남은 손가락 끌기), 0 = 아님
  let pinchV: Pt = { x: 0, y: 0 } // 그때의 두 손가락 끌기 속도(가운데 점)
  let pinchKind: 'wait' | 'pan' | 'zoom' = 'wait' // 두 손가락 판정(Q8), wait = 아직 DECIDE_PX 안
  // 판정·속도 기록은 두 손가락이 다 움직인 상태로만(또는 PINCH_SAMPLE_MS 지남, 한 손가락이 가만히 있는 핀치).
  // pointermove는 손가락마다 따로(실제로 약 10ms 어긋나게도) 와서, 한 손가락만 움직인 반쪽 상태를 보면 나란히 끌기도 거리가 바뀐 것으로 읽힘(f6-gesture F)
  const pinchMoved = new Set<number>()
  let camPress = false // 이번 누름을 카메라 모드가 가져감(카드 위여도 바탕 누름)
  let selPress = false // 이번 누름을 선택 모드가 가져감(카드 몸통 위여도 보드 누름, itemId는 그대로)
  let rectPick = false // 이번 사각형 = 고르기(아니면 카메라 모드 영역)
  // TF: 이번 누름 = 고르지 않은 항목의 몸통(guardDown). guardPid = 그 터치(쥔 동안 브라우저 쓸기를 막음, 넘겨주면 -1), forwarding = 넘겨주는 pointerdown을 보내는 중
  let guardPress = false, guardPid = -1, forwarding = false
  let panPick: string | undefined // TF: 화면 이동 누름(휠 버튼·이동 키)이 닿은 항목. 끌지 않고 떼면 고름(MOVE_TOL을 넘으면 버림)
  let downClient: Pt = { x: 0, y: 0 } // 누른 브라우저 화면 좌표(넘겨줄 때 그대로)
  let holdAim: 'wait' | 'menu' = 'menu' // hold 중(HP): wait = 메뉴가 떴고 첫 방향을 기다림, menu = 메뉴 고르기로 고정
  let rectReady = false // 메뉴 없는 자리에서 N 지남(HP): 누름 그대로, 다음 움직임 = 사각형
  let pinchRoundT = 0 // 이번 차례(두 손가락이 다 움직이기를 기다리는 동안) 첫 움직임 시각. 시간 기준은 여기서 잼(핀치 시작부터 재면 늦게 온 첫 반쪽 상태로 판정함, f6 F)
  // TR1: 끄는 손가락(dragPid)과 크기 손가락(sizePid). 끄는 중엔 dragPid의 움직임만 항목을 옮긴다(다른 손가락이 항목을 가로채지 않게)
  let dragPid = -1, dragTouch = false, sizePid = -1
  let sizeSign: Pt = { x: 1, y: 1 }, size0: Pt = { x: 0, y: 0 } // 축마다 커지는 방향 · 시작 간격
  let sizeBase: { x?: number; y?: number } = {} // 축이 풀린 순간의 문턱 값(그 전엔 그 축 안 바뀜, DECIDE_PX)
  let sizeLast: Pt = { x: 0, y: 0 }, sizeOut: Pt = { x: 0, y: 0 } // 문턱을 뺀 간격 변화 · 가속을 곱해 쌓은 값(resizeMove로 보냄)
  let sizeGain = sizeAccel()
  // TD1(터치 헤더 바로 끌기, vault REF-card-touch.md): 브라우저가 누름 대상을 옮긴 터치(touchTarget이 되돌린 것).
  // 브라우저의 쓸기 허용(touch-action)은 손가락 자리가 아니라 옮겨진 대상으로 정해진다 -> 그 대상이 쓸기 칸(목록 등)이면
  // 보드가 끄는 중 브라우저가 쓸기를 가져가 pointercancel로 끊긴다. 보드가 그 손가락을 쥔 동안 touchmove를 막아 쓸기를 못 하게 한다
  const shifted = new Set<number>()
  // HK(머리 띠 키보드, vault REF-edge-snap.md): 손가락은 머리 띠(data-board-grip-to)에 있는데 브라우저가 대상을 그 밖(바로 아래 터미널·입력칸)으로 옮긴 터치.
  // 그대로 두면 뗀 뒤의 mousedown이 그 칸에 포커스를 줘 가상 키보드가 뜸 -> 그 손가락의 touchend를 막아 마우스 사건을 안 만들게 함. 순서 의존: pointerup(end)이 같은 손가락의 touchend보다 먼저 옴
  const strayHead = new Set<number>()
  let strayUp = false
  const holdsShifted = () => {
    if (guardPid >= 0 && pts.has(guardPid)) return true // TF: 고르지 않은 항목 위 터치 = 그 항목의 쓸기(목록·터미널)가 아니라 화면 이동
    for (const id of shifted) if (pts.has(id)) return true
    return false
  }
  const isolate = () => opt.isolateScroll?.() ?? true
  // 스크롤 칸 관성(2026-11-14 사용자): 칸 안에서만 미끄러지고 끝에 닿거나 다시 누르면 멈춤. 멈추려고 누른 탭은 클릭으로 안 보냄
  let coast = 0
  let stopTap = false // 이번 누름이 관성을 멈춤 -> 그대로 떼면 탭·클릭 없음
  const stopCoast = () => {
    const was = coast !== 0
    cancelAnimationFrame(coast)
    coast = 0
    return was
  }
  const coastScroll = (sc: HTMLElement, vy: number, k: number) => {
    let v = flingStart({ x: 0, y: vy }, opt.inertia?.())
    if (!v) return
    let t = performance.now()
    const step = (now: number) => {
      const r = flingStep(v!, (now - t) / 1000, opt.inertia?.())
      t = now
      const before = sc.scrollTop
      sc.scrollTop -= r.d.y / k
      if (!r.v || sc.scrollTop === before) return void (coast = 0)
      v = r.v
      coast = requestAnimationFrame(step)
    }
    coast = requestAnimationFrame(step)
  }
  // 다음 click 하나를 먹음. 다음 누름이 오면 남은 먹기를 버림(끌기 뒤엔 click이 안 올 수 있어 창·손잡이 누름을 먹지 않게)
  let uneat = () => {}
  const eatClick = () => {
    uneat()
    const on = (e: Event) => (e.preventDefault(), e.stopPropagation(), uneat())
    const t = window.setTimeout(() => uneat(), 400)
    const next = () => uneat()
    el.addEventListener('click', on, { capture: true })
    el.addEventListener('pointerdown', next, { capture: true })
    uneat = () => (clearTimeout(t), el.removeEventListener('click', on, { capture: true }), el.removeEventListener('pointerdown', next, { capture: true }), (uneat = () => {}))
  }
  let samples: { t: number; p: Pt }[] = []
  // 속도 표본의 시각 = 이벤트가 생긴 시각(e.timeStamp). 처리한 때(performance.now)로 재면 화면이 바빠 이벤트가 몰려 처리될 때
  // 간격이 틀어져 던지기·관성이 안 걸린다(FL-B3). 표본·놓기 판정은 전부 이 값만 쓴다(시각 기준을 섞지 않음). 없으면 처리한 때
  let evT = 0
  const stamp = (e: { timeStamp?: number }) => void (evT = typeof e.timeStamp === 'number' && Number.isFinite(e.timeStamp) && e.timeStamp > 0 ? e.timeStamp : performance.now())
  const sample = (p: Pt) => {
    const t = evT
    samples.push({ t, p })
    while (samples.length > 2 && t - samples[0].t > VEL_WINDOW) samples.shift()
  }
  const velocity = (): Pt => {
    const t = evT, a = samples[0], b = samples[samples.length - 1]
    if (!a || !b || a === b || t - b.t > STILL_MS || b.t - a.t < MIN_VEL_MS) return { x: 0, y: 0 }
    const dt = (b.t - a.t) / 1000
    return { x: (b.p.x - a.p.x) / dt, y: (b.p.y - a.p.y) / dt }
  }

  // 누름을 탭·hold 아닌 것으로 끝냄(지시자 닫힘)
  const clearPress = (zoom = false) => {
    if (timer) clearTimeout(timer)
    timer = 0
    rectReady = false
    if (mode === 'press') h.pressEnd(zoom)
  }
  const startPinch = () => {
    h.grabLost?.()
    mode = 'pinch'
    pinch = two()
    pinchKind = 'wait'
    pinchMoved.clear()
    samples = [{ t: evT, p: pinch.m }]
  }
  const two = () => {
    const [a, b] = [...pts.values()]
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }

  // 제스처-1(두 손가락 = 어디서든 탁자): 터치가 둘이 되면 어디를 눌렀든 둘 다 보드가 가져가 확대·이동.
  // 보드 리스너(el)는 React(루트)보다 먼저 받으므로 여기서 멈추면 카드 안 요소(이미지 등)는 둘째 손가락을 못 받는다.
  // 먼저 누른 손가락을 쥔 요소는 포인터 잡기를 잃는다(lostpointercapture) -> 그 요소는 그때 자기 끌기를 버려야 한다
  const takeTwo = (e: PointerEvent, p: Pt) => {
    const fresh = pts.size === 0
    for (const [id, q] of spare) {
      try { el.setPointerCapture(id) } catch { continue } // 이미 뗀 손가락
      pts.set(id, q)
    }
    spare.clear()
    if (pts.size !== 1) return false
    el.setPointerCapture(e.pointerId)
    e.stopPropagation()
    if (fresh) h.down(false)
    else clearPress()
    pts.set(e.pointerId, p)
    startPinch()
    return true
  }
  // 휠-B(탁자 끌기): 카드 안 동작(글자 선택·xterm 누름·항목 끌기)보다 먼저 가져감. pointerdown을 막으면 뒤따르는 mousedown·mouseup도 안 감
  const grabPan = (e: PointerEvent, p: Pt, id?: string) => {
    panPick = id
    e.preventDefault()
    e.stopPropagation()
    el.setPointerCapture(e.pointerId)
    h.down(false)
    pts.set(e.pointerId, p)
    start = last = p
    samples = [{ t: evT, p }]
    itemId = undefined
    target = null
    scroller = null
    scrolled = false
    fromControl = false
    mode = 'pan'
  }
  // 작게 볼 때 터치는 브라우저가 누름 대상을 가까운 버튼으로 옮겨 준다(찾음-F5-3(작게 볼 때 터치로 카드 끌기)) -> 손가락 자리의 요소로 되돌림
  const touchTarget = (e: PointerEvent): EventTarget | null => {
    const doc = el.ownerDocument
    if (!doc || e.pointerType !== 'touch' || !(e.target instanceof Element)) return e.target
    const under = doc.elementFromPoint(e.clientX, e.clientY)
    return under && el.contains(under) && !e.target.contains(under) ? under : e.target
  }

  // TR1: 어디에 닿았든(다른 카드·단추 위도) 보드가 가져간다. 아래 요소는 이 손가락의 누름·click을 못 받음(뗄 때 eatClick)
  const startSize = (e: PointerEvent, p: Pt) => {
    const a = pts.get(dragPid)
    if (!a) return false
    const r = h.sizeStart?.(itemId, a, gripAnchor)
    if (!r) return false
    e.preventDefault()
    e.stopPropagation()
    spare.delete(e.pointerId)
    if (r === 'end') return (mode = 'idle'), true // 놓기만 됨: 남은 손가락은 뗄 때까지 아무 일 없음
    try { el.setPointerCapture(e.pointerId) } catch { /* 이미 뗀 손가락 */ }
    pts.set(e.pointerId, p)
    sizePid = e.pointerId
    sizeSign = { x: p.x - a.x < -SIZE_SIDE ? -1 : 1, y: p.y - a.y < -SIZE_SIDE ? -1 : 1 }
    size0 = { x: (p.x - a.x) * sizeSign.x, y: (p.y - a.y) * sizeSign.y }
    sizeBase = {}
    sizeLast = { x: 0, y: 0 }
    sizeOut = { x: 0, y: 0 }
    sizeGain = sizeAccel()
    mode = 'size'
    return true
  }
  // 문턱(DECIDE_PX)을 넘은 축만, 넘은 만큼부터 이어서(튀지 않게)
  const sizeAxis = (raw: number, k: 'x' | 'y') => {
    if (sizeBase[k] === undefined) {
      if (Math.abs(raw) < DECIDE_PX) return 0
      sizeBase[k] = Math.sign(raw) * DECIDE_PX
    }
    return raw - sizeBase[k]!
  }

  const onDown = (e0: PointerEvent) => {
    if (forwarding || foreign(el, e0.target)) return // 넘겨주는 누름(TF) · 안쪽 창 보드의 입력
    stamp(e0)
    const under = touchTarget(e0)
    if (pts.size === 0 && spare.size === 0) {
      shifted.clear()
      strayHead.clear()
    }
    strayUp = false
    if (under !== e0.target) {
      shifted.add(e0.pointerId)
      const head = closestIn(el, gripTarget(el, under), '[data-board-grip-to]')
      if (head && !head.contains(e0.target as Node)) strayHead.add(e0.pointerId)
    }
    if (e0.pointerType === 'touch' && dragTouch && (mode === 'drag' || mode === 'sized') && pts.size === 1 && pts.has(dragPid) && startSize(e0, local(e0))) return
    const e = { pointerId: e0.pointerId, pointerType: e0.pointerType, button: e0.button, clientX: e0.clientX, clientY: e0.clientY, target: gripTarget(el, under) }
    if (pts.size === 0 && spare.size === 0) stopTap = stopCoast()
    if (pts.size === 0) {
      camPress = selPress = rectReady = guardPress = false
      guardPid = -1
      panPick = undefined
    }
    downType = e.pointerType
    if (e.pointerType === 'touch') {
      const p = local(e)
      if (pts.size + spare.size === 1 && (pts.size === 0 || mode === 'press' || mode === 'pan' || mode === 'idle') && takeTwo(e0, p)) return
      spare.set(e.pointerId, p) // 보드가 아래에서 가져가면 지움
    }
    // 카메라 모드가 가져가는 곳 = 카드 안 전부 + 바탕(카드 밖 data-board-ui·컨트롤 = 창·구역 손잡이는 그대로). Alt 끌기보다 먼저(Alt 누르는 동안 = 카메라 모드, 두 번 누르기 영역까지)
    const takes = pts.size === 0 && !(e.pointerType === 'mouse' && e.button !== 0) && (!!closestIn(el, e.target, '[data-board-item]') || !(isNative(e.target) || isControl(e.target)))
    if (takes && opt.camera?.()) return takeDown(e0, local(e))
    if (e.pointerType === 'mouse' && pts.size === 0 && (e.button === 1 || (e.button === 0 && panKey(e0)))) return grabPan(e0, local(e), attr(e.target, 'data-board-item'))
    if (takes && opt.select?.()) return takeDown(e0, local(e), e.target)
    const tid = attr(e.target, 'data-board-item'), tel = e.target instanceof Element ? e.target : null
    // TF: 고르지 않은 항목 안의 브라우저 몫 누름. 오른쪽 클릭 = 고르기만 하고 그대로 브라우저에(메뉴), 휠 버튼은 위에서 이미 화면 이동
    if (pts.size === 0 && tid && (isNative(e.target) || isControl(e.target) || isText(e.target))) {
      if (!opt.guard?.(tid, tel)) h.pick?.(tid) // 지키지 않는 항목(고른 항목·띄운 항목)의 몸통 = 누르는 순간 고름(이미 골랐으면 사용처가 건너뜀), 누름은 아래 그대로
      else if (e.pointerType !== 'mouse' || e.button === 0) return guardDown(e0, local(e), tel)
      else return void (e.button === 2 && h.pick?.(tid))
    }
    if (isNative(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return
    carryCtl = pts.size === 0 && (isText(e.target) || isControl(e.target)) && !!tid && !!opt.carry?.(tid, e.target instanceof Element ? e.target : null)
    if (isText(e.target) && !carryCtl) return
    const ctl = isControl(e.target) || carryCtl
    const ctlScroll = ctl && pts.size === 0 && !!scrollerOf(e.target) // SB1: 넘치는 스크롤 칸 안 컨트롤 = 끌면 그 칸 스크롤, 탭은 컨트롤
    if (ctl && (pts.size > 0 || !(opt.panFromControls?.() || carryCtl || ctlScroll))) return
    // 컨트롤 위: 움직이기 전엔 잡지 않아 탭(포커스·클릭)은 컨트롤이 받는다
    if (!ctl) el.setPointerCapture(e.pointerId)
    fromControl = ctl
    const p = local(e)
    const dbl = pts.size === 0 && isDbl(p)
    if (pts.size === 0) h.down(dbl)
    pts.set(e.pointerId, p)
    spare.delete(e.pointerId)
    if (pts.size === 2) {
      if (mode === 'press' || mode === 'pan' || mode === 'idle') {
        clearPress()
        startPinch()
      }
      return
    }
    if (pts.size > 2) return
    start = last = p
    samples = [{ t: evT, p }]
    dtCandidate = dbl
    const rid = attr(e.target, 'data-board-resize')
    zone = rid && attr(e.target, 'data-board-zone') !== undefined ? { id: rid, corner: attr(e.target, 'data-board-corner') } : undefined
    if (rid && !zone) {
      mode = 'resize'
      h.resizeStart(rid, attr(e.target, 'data-board-corner'), p)
      return
    }
    itemId = attr(e.target, 'data-board-item')
    gripAnchor = attr(under, 'data-board-grip-anchor')
    target = e.target instanceof Element ? e.target : null
    scroller = scrollerOf(e.target)
    scrolled = false
    scrollK = scroller ? scroller.getBoundingClientRect().height / (scroller.offsetHeight || 1) / screenScale(el) || 1 : 1
    mode = 'press'
    if (ctl || stopTap) return
    h.pressStart(itemId, target, p, e.pointerType !== 'mouse', dtCandidate, !dtCandidate && rectOk())
    if (itemId && liftable()) h.grabAt?.(itemId, p, true)
    armHold()
  }
  const liftable = () => !!itemId && !guardPress && !dtCandidate && !zone && (!fromControl || carryCtl) && !!opt.carry?.(itemId, target)
  // HP: 누르고 있기 뒤 사각형이 되는 누름. 컨트롤·스크롤 칸·바로 끄는 자리(머리 띠)는 자기 동작 그대로
  const rectOk = () => (camPress || selPress || !!opt.holdRect?.()) && !fromControl && !scroller && !liftable()
  const armHold = () => {
    if (dtCandidate) return // 두 번째 누름 = 확대 끌기 후보만(hold 없음)
    const menu = !!opt.canHold?.(itemId, target), rect = rectOk()
    if (!menu && !rect) return
    const id = itemId, tg = target
    timer = window.setTimeout(() => {
      timer = 0
      if (mode !== 'press') return
      if (menu && h.hold(id, tg, last, rect)) {
        mode = 'hold'
        holdAim = rect ? 'wait' : 'menu'
        navigator.vibrate?.(15)
        return
      }
      if (!rect) return // 메뉴 없음 = 그대로 누름(떼면 탭)
      rectReady = true
      h.rectReady?.(id, tg, last)
      navigator.vibrate?.(15)
    }, opt.holdMs?.() ?? HOLD_MS)
  }
  const isDbl = (p: Pt) => performance.now() - lastTap.t < (opt.dblMs?.() ?? DBL_MS) && Math.hypot(p.x - lastTap.at.x, p.y - lastTap.at.y) < DBL_TOL
  // 카메라·선택 모드: 카드 위 누름도 보드가 가져감. pointerdown을 막아 카드가 mousedown(글자 선택·xterm 누름)·포커스를 못 받음
  // sel(선택 모드의 누른 요소)이 없으면 카메라 모드 = 카드 위여도 바탕 누름. 선택 모드 = 누른 항목은 그대로 두고 두 번 탭은 안 봄
  const takeDown = (e: PointerEvent, p: Pt, sel?: EventTarget | null) => {
    const cam = sel === undefined
    e.preventDefault()
    e.stopPropagation()
    el.setPointerCapture(e.pointerId)
    spare.delete(e.pointerId)
    const dbl = cam && isDbl(p)
    h.down(dbl)
    pts.set(e.pointerId, p)
    start = last = p
    samples = [{ t: evT, p }]
    itemId = cam ? undefined : attr(sel, 'data-board-item')
    gripAnchor = undefined
    target = sel instanceof Element ? sel : null
    scroller = null
    scrolled = false
    fromControl = false
    carryCtl = false
    zone = undefined
    dtCandidate = dbl
    camPress = cam
    selPress = !cam
    mode = 'press'
    if (stopTap) return
    h.pressStart(itemId, target, p, e.pointerType !== 'mouse', dbl, !dbl && rectOk())
    armHold()
  }

  // TF(탭 포커스): 고르지 않은 항목의 몸통 누름을 보드가 받음. 잡지(capture) 않음 = 탭의 click이 누른 요소로 그대로 감(움직이면 그때 잡음).
  // 순서 의존: 마우스·펜만 pointerdown 기본 동작을 막음(mousedown이 없어져 포커스·글자 선택·xterm 누름이 안 생김 = 포커스는 뗄 때 end가 줌).
  //   터치는 막지 않음 — 터치의 포커스·click은 뗀 뒤에 오므로 그대로 두고, 쓸기만 guardPid로 막음(shiftMove). 막으면 탭해도 입력칸 포커스·키보드가 안 옴
  // 전파를 멈춤 = 항목의 pointerdown 처리기(이미지 끌기·칸 길게 누르기)가 시작하지 않음(React 거품 단계는 root라 보드 뒤)
  const guardDown = (e: PointerEvent, p: Pt, tg: Element | null) => {
    const touch = e.pointerType === 'touch'
    if (!touch) e.preventDefault()
    e.stopPropagation()
    spare.delete(e.pointerId)
    h.down(false)
    pts.set(e.pointerId, p)
    start = last = p
    samples = [{ t: evT, p }]
    downClient = { x: e.clientX, y: e.clientY }
    itemId = attr(tg, 'data-board-item')
    gripAnchor = undefined
    target = tg
    scroller = null
    scrolled = false
    fromControl = false
    carryCtl = false
    zone = undefined
    dtCandidate = false
    guardPress = true
    guardPid = touch ? e.pointerId : -1
    mode = 'press'
    if (!touch || stopTap) return
    // 터치로 N 동안 누름 = 일부러 누른 것: 그 항목을 고르고 누름을 항목에 넘김(같은 자리 pointerdown을 다시 보냄 -> 칸 길게 누르기 등 항목 동작이 거기서 시작)
    const pid = e.pointerId
    timer = window.setTimeout(() => {
      timer = 0
      if (mode !== 'press' || !guardPress || !pts.has(pid)) return
      pts.delete(pid)
      spare.set(pid, last) // 둘째 손가락이 오면 같이 가져감(제스처-1)
      guardPress = false
      guardPid = -1
      mode = 'idle'
      if (itemId) h.pick?.(itemId)
      h.release()
      navigator.vibrate?.(15)
      if (!tg || typeof PointerEvent !== 'function') return
      forwarding = true
      try {
        tg.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, pointerId: pid, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: downClient.x, clientY: downClient.y }))
      } finally {
        forwarding = false
      }
    }, opt.holdMs?.() ?? HOLD_MS)
  }

  // 스크롤 칸 위에서 시작한 끌기 = 그 칸 스크롤만. 끝에 닿아도·비스듬해도 보드엔 안 넘김(2026-11-14 사용자, 관성도 없음)
  const panBy = (dx: number, dy: number) => {
    if (scroller) {
      const before = scroller.scrollTop
      scroller.scrollTop -= dy / scrollK
      if (scroller.scrollTop !== before) scrolled = true
      if (isolate()) return
      dy += (scroller.scrollTop - before) * scrollK
    }
    if (dx || dy) h.pan(dx, dy)
  }

  const onMove = (e: PointerEvent) => {
    if (spare.has(e.pointerId)) spare.set(e.pointerId, local(e))
    if (!pts.has(e.pointerId)) return
    stamp(e)
    const p = local(e)
    pts.set(e.pointerId, p)
    if (panPick !== undefined && Math.hypot(p.x - start.x, p.y - start.y) >= MOVE_TOL) panPick = undefined
    if (mode === 'pinch') {
      if (pts.size < 2) return
      const n = two(), now = performance.now()
      if (!pinchMoved.size) pinchRoundT = now
      pinchMoved.add(e.pointerId)
      const full = pinchMoved.size >= pts.size || now - pinchRoundT >= PINCH_SAMPLE_MS
      if (full) pinchMoved.clear()
      if (pinchKind === 'wait') {
        // pinch = 시작 상태 그대로 둠 -> 정해지는 순간 시작부터의 움직임을 한 번에 반영(잃는 움직임 없음)
        const dd = Math.abs(n.d - pinch.d), dm = Math.hypot(n.m.x - pinch.m.x, n.m.y - pinch.m.y)
        if (!full || Math.max(dd, dm) < DECIDE_PX) return
        pinchKind = dd > dm ? 'zoom' : 'pan'
      }
      if (pinchKind === 'zoom') h.zoom(n.d / pinch.d, n.m, n.d - pinch.d)
      else {
        h.pan(n.m.x - pinch.m.x, n.m.y - pinch.m.y)
        if (full) sample(n.m)
      }
      pinch = n
      return
    }
    if (mode === 'size') {
      const a = pts.get(dragPid), b = pts.get(sizePid)
      if (!a || !b) return
      const x = sizeAxis((b.x - a.x) * sizeSign.x - size0.x, 'x'), y = sizeAxis((b.y - a.y) * sizeSign.y - size0.y, 'y')
      const g = sizeGain(x - sizeLast.x, y - sizeLast.y, evT)
      sizeLast = { x, y }
      sizeOut = { x: sizeOut.x + g.x, y: sizeOut.y + g.y }
      h.resizeMove(sizeOut.x, sizeOut.y)
      return
    }
    if (mode === 'sized') {
      // 크기 조절 뒤 첫 손가락만 남음: MOVE_TOL 넘게 움직이면 그 자리에서 다시 듦(카드가 튀지 않게 뗀 순간의 손가락 자리가 기준)
      if (e.pointerId !== dragPid || !itemId || Math.hypot(p.x - start.x, p.y - start.y) < MOVE_TOL) return
      mode = 'drag'
      samples = [{ t: evT, p }]
      h.lift(itemId, start, target)
      h.dragMove(p)
      last = p
      return
    }
    if (mode === 'drag' && e.pointerId !== dragPid) return // 끄는 손가락만 항목을 옮김
    if (mode === 'press') {
      last = p
      const far = Math.hypot(p.x - start.x, p.y - start.y)
      if (far < MOVE_TOL) return
      if (itemId && liftable()) h.grabAt?.(itemId, p, false)
      const toRect = (pick: boolean) => {
        clearPress()
        mode = 'rect'
        rectPick = pick
        h.rectMove?.(start, p, pick)
      }
      if (rectReady) return toRect(!camPress)
      if (camPress && !dtCandidate && !!opt.rectArmed?.()) return toRect(false)
      const lifts = liftable()
      if (selPress && !lifts) return toRect(true)
      if (lifts && far < (opt.liftSlop?.(itemId!, target) ?? 0)) return
      clearPress(dtCandidate && !fromControl)
      if (fromControl || guardPress) el.setPointerCapture(e.pointerId)
      if (dtCandidate && !fromControl) {
        mode = 'dtzoom'
        h.zoom(Math.exp((p.y - start.y) * DTZOOM_GAIN * dtSens()), start, downType === 'mouse' ? undefined : p.y - start.y) // 아래 = 확대(첫 프레임도 아래 줄과 같은 부호, 옛 부호 반대 = 첫 프레임 축소·위 꺾쇠 번쩍)
        return
      }
      if (zone && !fromControl) {
        mode = 'resize'
        h.resizeStart(zone.id, zone.corner, start)
        h.resizeMove(p.x - start.x, p.y - start.y)
        return
      }
      if (lifts && itemId) {
        mode = 'drag'
        dragPid = e.pointerId
        dragTouch = e.pointerType === 'touch'
        samples = [{ t: evT, p }]
        h.lift(itemId, start, target)
        h.dragMove(p)
        return
      }
      mode = 'pan'
      sample(p)
      panBy(p.x - start.x, p.y - start.y)
      return
    }
    if (mode === 'hold' && holdAim === 'wait') {
      // 첫 방향 판정(HP): 한 번 정하면 뗄 때까지 고정. 재발 방지 = 메뉴와 사각형이 한 누름에서 오가지 않게 여기서만 가름
      if (pts.size > 1) return // 다른 손가락의 움직임으로 방향을 정하지 않음
      last = p
      if (Math.hypot(p.x - start.x, p.y - start.y) < DECIDE_PX) return
      const aim = h.holdAim ? h.holdAim(start, p) : 'menu'
      if (!aim) return
      if (aim === 'rect') {
        h.holdEnd(p, true, 'rect')
        mode = 'rect'
        rectPick = !camPress
        h.rectMove?.(start, p, rectPick)
        return
      }
      holdAim = 'menu'
    }
    if (mode === 'dtzoom') h.zoom(Math.exp((p.y - last.y) * DTZOOM_GAIN * dtSens()), start, downType === 'mouse' ? undefined : p.y - last.y) // 아래 = 확대, 위 = 축소(2026-11-13 사용자)
    else if (mode === 'pan') {
      sample(p)
      panBy(p.x - last.x, p.y - last.y)
    }
    else if (mode === 'drag') {
      sample(p)
      h.dragMove(p)
    }
    else if (mode === 'rect') h.rectMove?.(start, p, rectPick)
    else if (mode === 'hold') h.holdMove(p)
    else if (mode === 'resize') h.resizeMove(p.x - start.x, p.y - start.y)
    last = p
  }

  // 펼침 목록이 첫 클릭에 열리게 누름·뗌을 대신 보냄. 순서 의존: tap(고르기·다른 카드 포커스 풀기) 뒤. mouseup까지 = MUI Select가 열면서 단 mouseup 대기가 남지 않게
  const pressPopup = (e: PointerEvent) => {
    if (!target || !closestIn(el, target, POPUP) || typeof MouseEvent !== 'function') return
    for (const type of ['mousedown', 'mouseup']) target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 0, buttons: type === 'mousedown' ? 1 : 0, detail: 1, clientX: e.clientX, clientY: e.clientY }))
  }

  const end = (e: PointerEvent, cancel: boolean) => {
    spare.delete(e.pointerId)
    shifted.delete(e.pointerId)
    strayUp = strayHead.delete(e.pointerId) && !cancel
    if (!pts.has(e.pointerId)) return
    stamp(e)
    pts.delete(e.pointerId)
    if (mode === 'pinch') {
      if (pts.size === 1) {
        pinchV = pinchKind === 'pan' ? velocity() : { x: 0, y: 0 }
        mode = 'pan'
        pinchLeft = performance.now()
        scroller = null
        last = [...pts.values()][0]
        samples = [{ t: evT, p: last }]
      } else if (pts.size === 0) {
        mode = 'idle'
        pinchLeft = 0
        h.release()
      }
      return
    }
    if (e.pointerId === sizePid) {
      sizePid = -1
      eatClick() // 크기 손가락이 닿았던 요소(단추 등)로 click이 가지 않게
    }
    if (mode === 'size') {
      // 어느 손가락을 떼든 크기 조절 끝. 첫 손가락이 남았으면 다시 끌기를 기다림(sized), 첫 손가락을 뗐으면 남은 손가락은 아무 일 없음
      h.resizeEnd()
      const a = pts.get(dragPid)
      if (a) {
        mode = 'sized'
        start = last = a
        return
      }
      mode = 'idle'
    } else if (mode === 'drag' && e.pointerId === dragPid && pts.size > 0) {
      // 끄는 손가락을 먼저 뗌(다른 손가락이 남음) = 그때 놓음
      h.drop(cancel ? undefined : measureFling(samples, evT, start, last, { win: VEL_WINDOW, minMs: MIN_VEL_MS, stillMs: STILL_MS }))
      mode = 'idle'
    }
    if (pts.size > 0) return
    if (camPress || selPress || (guardPress && mode !== 'press')) eatClick() // 터치는 pointerdown preventDefault로도 click이 카드 단추에 감(시험 ①). TF: 화면 이동으로 끝난 누름의 click도 먹음
    if (mode === 'press' && stopTap) {
      clearPress()
      if (fromControl || guardPress) eatClick()
    } else if (mode === 'press' && (cancel || fromControl || dtCandidate)) {
      clearPress() // 두 번째 누름을 끌지 않고 뗌 = dblTap만(E4 + DE2)
      if (dtCandidate && !cancel && !fromControl && !camPress) h.dblTap?.(itemId, target, start, { x: e.clientX, y: e.clientY })
      lastTap = { t: -Infinity, at: start } // 세 번째 누름이 다시 후보가 되지 않게
    } else if (mode === 'press' && camPress) {
      clearPress() // 카메라 모드 탭 = 아무 일 없음(고르기·풀기도 없음), 두 번 탭 판정만
      lastTap = { t: performance.now(), at: start }
    } else if (mode === 'press') {
      if (timer) clearTimeout(timer)
      timer = 0
      // TF: 마우스 탭은 누른 입력칸에 포커스를 직접 줌(guardDown이 mousedown을 막음). tap보다 먼저 = 사용처가 고른 뒤 포커스 자리를 봄
      if (guardPress && downType !== 'touch') (closestIn(el, target, FOCUSABLE) as HTMLElement | null)?.focus?.()
      h.tap(itemId, target, start, { x: e.clientX, y: e.clientY })
      if (guardPress && downType !== 'touch') pressPopup(e)
      lastTap = { t: selPress || guardPress ? -Infinity : performance.now(), at: start } // 선택 모드 탭·고르는 탭(TF)은 두 번 탭으로 안 이어짐
    } else if (mode === 'hold') h.holdEnd(last, cancel, !cancel && holdAim === 'wait' ? 'stay' : undefined)
    else if (mode === 'pan') {
      const v = velocity()
      const early = pinchLeft !== 0 && performance.now() - pinchLeft < AFTER_PINCH_MS
      h.panEnd(cancel || scrolled || (scroller && isolate()) ? { x: 0, y: 0 } : early ? pinchV : v)
      if (scroller && isolate() && !cancel) coastScroll(scroller, v.y, scrollK)
      if (panPick !== undefined && !cancel) h.pick?.(panPick)
    }
    else if (mode === 'drag') h.drop(cancel ? undefined : measureFling(samples, evT, start, last, { win: VEL_WINDOW, minMs: MIN_VEL_MS, stillMs: STILL_MS }))
    else if (mode === 'rect') h.rectEnd?.(start, last, cancel, rectPick)
    else if (mode === 'resize') h.resizeEnd()
    mode = 'idle'
    rectReady = false
    pinchLeft = 0
    h.release()
  }
  const onUp = (e: PointerEvent) => end(e, false)
  const onCancel = (e: PointerEvent) => end(e, true)
  const dropSpare = (e: PointerEvent) => void (spare.delete(e.pointerId), shifted.delete(e.pointerId)) // 보드 밖(창 등)에서 뗀 손가락도 지움
  // TD1: 옮겨진 터치를 보드가 쥔 동안 = 브라우저 쓸기 없음(touchmove 막음) + 옮겨진 대상의 터치 처리(터미널 쓸기 touchScroll 등)도 못 받게 capture에서 멈춤.
  // 순서 의존: pointerdown(onDown)이 같은 손가락의 touchstart보다 먼저 온다 -> touchstart 때 이미 shifted·pts에 들어 있음. 탭의 click은 그대로 감(touchstart는 안 막음)
  // 재발 방지: 보드(el)가 아니라 창에 단다 — 카드를 들면 터미널 DOM이 잠깐 보드 밖으로 옮겨져, 그 터치의 touchmove가 el을 안 지나간다(12-11 실측)
  const shiftStart = (e: TouchEvent) => {
    if (holdsShifted()) e.stopPropagation()
  }
  const shiftMove = (e: TouchEvent) => {
    if (!holdsShifted()) return
    if (e.cancelable) e.preventDefault()
    e.stopPropagation()
  }

  const strayEnd = (e: TouchEvent) => {
    if (strayUp && e.cancelable) e.preventDefault()
    strayUp = false
  }

  const accel = wheelAccel(), panAccel = wheelPanAccel()
  // WP: 이 휠이 카메라 이동인가 = Ctrl 없음 + 이동 켠 보드 + (Alt·카메라 모드 또는 카드 안으로 넘기지 않는 곳)
  const panWheel = (e: WheelEvent) => !e.ctrlKey && !!opt.wheelPan?.() && (panKey(e) || !!opt.camera?.() || !opt.wheelInto?.(e.target instanceof Element ? e.target : null))
  const onWheel = (e: WheelEvent) => {
    if (foreign(el, e.target)) return
    stopCoast()
    if (panWheel(e)) {
      e.preventDefault()
      const k = e.deltaMode === 1 ? LINE_PX : 1, d = panAccel({ x: e.deltaX * k, y: e.deltaY * k }, e.timeStamp)
      return void h.pan(-d.x, -d.y)
    }
    const into = !e.ctrlKey && !!opt.wheelPan?.() // 여기까지 온 Ctrl 없는 휠 = 고른 카드·창 안(WS2: 끝이면 아무 일 없음, 확대로 넘기지 않음)
    const zk = e.ctrlKey || panKey(e) || !!opt.camera?.() // 탁자 확대 키: Ctrl(터치패드 핀치 포함) · Alt(휠-B Alt 끌기와 짝, 2026-12-04) · 카메라 모드 = 늘
    if (isNative(e.target) && !zk) return // 입력칸 위 휠은 보드가 처리(입력칸은 스크롤 안 함)
    const sc = scrollerOf(e.target)
    if (sc && !zk && canScroll(sc, e.deltaY)) return
    if (sc && !zk && isolate()) return void e.preventDefault() // 스크롤 칸 끝의 휠 = 아무것도 안 함(보드로 안 넘김). 핀치(ctrl+휠)는 보드
    e.preventDefault()
    if (into) return
    const k = e.deltaMode === 1 ? LINE_PX : 1
    if (h.wheel?.({ x: e.deltaX * k, y: e.deltaY * k }, zk, local(e))) return
    h.zoom(Math.exp(PC_ZOOM_SENS * (isPinchWheel(e) ? -e.deltaY * k * wheelGain(e) : -accel(e.deltaY * k, e.timeStamp))), local(e))
  }
  // 휠-C(카드 위 Ctrl+휠·Alt+휠): 카드 안 요소보다 먼저 받는다(xterm 스크롤 칸 등이 휠을 멈춰도 탁자 확대).
  // 창(data-board-window) 안은 그 창이 받는다(IC2 창 크기) -> 거기선 지금처럼 거품 단계
  const onCtrlWheel = (e: WheelEvent) => {
    if (!(e.ctrlKey || panKey(e) || opt.camera?.() || panWheel(e)) || e.target === el || foreign(el, e.target) || closestIn(el, e.target, '[data-board-window]')) return
    e.stopPropagation()
    onWheel(e)
  }
  // 휠-B: 휠 버튼 누름의 브라우저 기본 동작(자동 스크롤·리눅스 붙여넣기·새 탭) 막기
  const noAux = (e: MouseEvent) => {
    if (e.button === 1 && !foreign(el, e.target)) e.preventDefault()
  }
  // 입력칸 길게 눌러 붙여넣기 메뉴는 살림. 마우스 오른쪽 클릭은 카드 안 이미지·글자 위만(DQ11), 터치 길게 누르기는 막음(E3와 겹침)
  const noMenu = (e: MouseEvent) => {
    if (foreign(el, e.target)) return
    if (isNative(e.target) || isControl(e.target)) return
    if (downType === 'mouse' && copyable(e)) return
    e.preventDefault()
  }

  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onCancel)
  el.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('wheel', onCtrlWheel, { passive: false, capture: true })
  el.addEventListener('contextmenu', noMenu)
  for (const t of ['mousedown', 'mouseup', 'auxclick'] as const) el.addEventListener(t, noAux, true)
  const win = el.ownerDocument?.defaultView // 단위 시험의 가짜 요소엔 없음
  win?.addEventListener('pointerup', dropSpare, true)
  win?.addEventListener('pointercancel', dropSpare, true)
  win?.addEventListener('touchstart', shiftStart, { passive: true, capture: true })
  win?.addEventListener('touchmove', shiftMove, { passive: false, capture: true })
  win?.addEventListener('touchend', strayEnd, { passive: false, capture: true })
  return () => {
    win?.removeEventListener('pointerup', dropSpare, true)
    win?.removeEventListener('pointercancel', dropSpare, true)
    win?.removeEventListener('touchstart', shiftStart, { capture: true })
    win?.removeEventListener('touchmove', shiftMove, { capture: true })
    win?.removeEventListener('touchend', strayEnd, { capture: true })
    clearPress()
    stopCoast()
    el.removeEventListener('pointerdown', onDown)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onCancel)
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('wheel', onCtrlWheel, { capture: true })
    el.removeEventListener('contextmenu', noMenu)
    for (const t of ['mousedown', 'mouseup', 'auxclick'] as const) el.removeEventListener(t, noAux, true)
  }
}
