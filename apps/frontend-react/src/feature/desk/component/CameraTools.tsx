import { Box, ButtonBase, Typography } from '@mui/material'
import { alpha, keyframes, type Theme } from '@mui/material/styles'
import { mdiCameraOutline, mdiCheck, mdiClose, mdiFitToScreenOutline, mdiFullscreen, mdiFullscreenExit, mdiMapMarkerMultipleOutline, mdiMinus, mdiPlus, mdiSelectionDrag, mdiSelectionMultiple, mdiUndoVariant } from '@mdi/js'
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { bounds, type BoardHandle, type Cam, type Rect } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { createStore } from '@/common/util/store'
import { useStore } from '@/common/util/useStore'
import type { Card, CardKind } from '../api/desk.api'
import { deskKeysOffAt } from '@/feature/process/util/keysOff'
import { HOLD_FIRE_MS, HOLD_SHOW_MS, watchKeyHold, type KeyHold } from '../keyHold'
import { camModeStore, clearPicks, deskMode, keyHoldStore, selModeStore, setDeskMode, type CamMode, type DeskMode } from '../deskMode'
import { KINDS } from '../kinds'
import { spotRect, spotStore, toggleSpotPanel } from '../camSpots'
import { useCardTitle } from '../useCardTitle'

// 탁자 카메라 도구(12-01 사용자가 넣기로 함): 배율 알약 [전체 화면 | - % + | 위치(관리 탁자 = 전체) | 카메라] · 축소 지도 · 50% 아래 이름표.
// 카메라는 매 프레임 바뀌므로 Table 상태가 아니라 이 저장소로 받아, 이 도구들만 다시 그린다
export const camStore = createStore<Cam | undefined>(undefined)

// 배율 칸(12-05 사용자): 왼쪽·오른쪽 반 누름 = 아래·위 고정 단계(지금 배율과 상관없이), 좌우로 끌기 = 잡았을 때 배율에서 이어서, 두 번 누름 = 100%
const PRESETS = [0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5]
const DRAG_PX = 150, DRAG_SLOP = 4 // 끌기: 150px = e배 / 4px 넘어야 끌기
const AIM_MS = 400 // 단계 누름이 이어지면 움직이는 중 배율 말고 직전 목표에서 다음 단계
const DBL_MS = 300
export const stepZoom = (s: number, up: boolean) => (up ? PRESETS.find((p) => p > s + 0.005) : [...PRESETS].reverse().find((p) => p < s - 0.005)) ?? s
const FAR = 0.5 // 이보다 작게 보면 이름표
const ZMIN = 0.2, ZMAX = 2.5 // 보드 DEFAULT_ZOOM과 같게
const FIT_SIDE = 12 // 영역 맞춤·가로 맞춤의 옆(영역 맞춤은 아래도) 여백(화면 px). 위는 0

// 축소 지도·배율 알약이 보는 카드(관리 탁자 카드도 같이 씀). 색 = 종류 색, 없는 종류면 color
export type MapCard = { id: number | string; x: number; y: number; w: number; h: number; kind: string; color?: string }
const cardRects = (cards: readonly MapCard[]): Rect[] => cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }))

// 화면 가운데 기준으로 배율을 바꿈. instant = 애니메이션 없이(끄는 중)
export function zoomTo(h: BoardHandle | null, s: number, instant = false) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const ns = Math.min(ZMAX, Math.max(ZMIN, s))
  const cx = v.x + v.w / 2, cy = v.y + v.h / 2, vw = v.w * k.s, vh = v.h * k.s
  const next = { s: ns, tx: vw / 2 - cx * ns, ty: vh / 2 - cy * ns }
  if (instant) h.jump(next)
  else h.restoreCam(next)
}

// ---- 카메라 모드(12-05, vault REF-camera-mode.md) · 선택 모드(12-06, REF-select-mode.md) — 상태는 deskMode.ts ----
export { camModeStore, type CamMode }
const BACK_MAX = 10
const patchMode = (p: Partial<CamMode>) => camModeStore.set({ ...camModeStore.get(), ...p })
// refocus = 탁자 메뉴로 켬: 메뉴를 연 오른쪽 클릭이 뺏은 포커스를 원래 포커스로 넘김(모드에서 나올 때 되돌림, 작업K)
// 켜면 다른 모드는 꺼짐(K3(서로 바꾸기)), 끄면 그 모드일 때만 기본으로
const setModeOf = (m: Exclude<DeskMode, 'normal'>) => (on: boolean, refocus = false) => {
  if (on) setDeskMode(m, refocus ? takeLost() : null)
  else if (deskMode() === m) setDeskMode('normal')
}
export const setCamMode = setModeOf('cam')
export const setSelMode = setModeOf('sel')
// 바탕 오른쪽 클릭(메뉴)이 카드 안 포커스를 body로 뺏음 -> 마우스로 방금(LOST_MS 안) 빠진 카드 안 포커스 = 모드에서 나올 때 되돌릴 곳
const LOST_MS = 5000
let lost: { el: HTMLElement; t: number } | null = null
let mouseDown = false
function takeLost() {
  const l = lost
  lost = null
  return l && l.el.isConnected && performance.now() - l.t < LOST_MS ? l.el : null
}
function watchLost(): () => void {
  const down = (e: PointerEvent) => void (mouseDown = e.pointerType === 'mouse')
  const out = (e: FocusEvent) => {
    const t = e.target
    if (t instanceof HTMLElement && !e.relatedTarget && t.closest('[data-board-item]')) lost = mouseDown ? { el: t, t: performance.now() } : null
  }
  const inn = () => void (lost = null)
  window.addEventListener('pointerdown', down, true)
  document.addEventListener('focusout', out, true)
  document.addEventListener('focusin', inn, true)
  return () => {
    window.removeEventListener('pointerdown', down, true)
    document.removeEventListener('focusout', out, true)
    document.removeEventListener('focusin', inn, true)
  }
}
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault() // 단추가 포커스를 가져가지 않음(켤 때 원래 포커스를 기억, 끌 때 되돌릴 자리를 비워 둠)
export const armArea = (arm: boolean) => patchMode({ arm })
// Alt 누르는 동안의 일시 카메라 모드(G2): 켠 모드(on)와 따로 둠 -> 메뉴·단추·길게 누르기로 켠 상태에선 Alt를 떼도 안 꺼짐(Q-B)
const altHeld = (k: KeyHold) => k.key === 'alt' && k.held
export const camActive = () => camModeStore.get().on || altHeld(keyHoldStore.get())
let cancelHold = () => {}
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]' // xterm도 숨은 textarea가 포커스를 받음
export const watchModeKeys = () =>
  watchKeyHold(
    (k) => {
      keyHoldStore.set(k)
      const m = camModeStore.get()
      if (!altHeld(k) && !m.on && (m.arm || m.back.length)) patchMode({ arm: false, back: [] }) // 일시 모드의 [영역]·[이전] 기록은 떼면 버림
    },
    {
      // 단축키를 끈 터미널 = Ctrl+Alt 카드 이동과 같은 규칙. 위치 판이 열린 동안은 Ctrl+Alt(판 닫기)만 — Shift는 판의 덮어쓰기 키라 선택 모드 게이지가 뜨면 안 됨
      // 창(Dialog) 안 키도 안 받음: 창 capture에서 세므로 창이 막기 전에 돎(12-08 시험 BT1: 이름 창에서 Ctrl+Alt 길게 -> 뒤에서 위치 판·글자 등록)
      skip: (e) => deskKeysOffAt(e.target) || (e.target instanceof Element && !!e.target.closest('[role="dialog"]')) || (spotStore.get().open && !(e.ctrlKey && e.altKey)),
      // 뗄 때 전환 = Ctrl+Alt는 늘(작업Q PQ1: 다 찬 뒤 떼면 판, 그 전 다른 키는 취소), Shift는 글자 입력 중(OQ8(입력 중 길게 누르기), 찾음-E1(입력칸 Shift)을 대신함: 다 찬 뒤 대문자를 쳐도 안 켜짐)
      onRelease: (key, e) => key === 'ctrlalt' || (key === 'shift' && e.target instanceof Element && !!e.target.closest(TYPING)),
      fire: (key) => (key === 'alt' ? setCamMode(deskMode() !== 'cam') : key === 'shift' ? setSelMode(deskMode() !== 'sel') : toggleSpotPanel()),
      bindCancel: (c) => (cancelHold = c),
    },
  )
// 영역을 뗌: 맞추기 전 카메라를 기록하고 그 영역이 화면에 다 보이게(배율 상한 = 탁자 최대)
export function fitArea(h: BoardHandle | null, r: Rect | null) {
  patchMode({ arm: false })
  const k = h?.cam()
  if (!h || !k || !r) return
  patchMode({ back: [...camModeStore.get().back, k].slice(-BACK_MAX) })
  const v = h.view()
  if (!v) return
  // 작업H(맞춤 여백, REF-camera-mode.md): 위 0·옆·아래 FIT_SIDE, 늘 위에 붙임(보드 show는 사방 48px라 덜 확대돼 보였음)
  const vw = v.w * k.s, vh = v.h * k.s
  const s = Math.min(ZMAX, Math.max(ZMIN, Math.min((vw - 2 * FIT_SIDE) / (r.w || 1), (vh - FIT_SIDE) / (r.h || 1))))
  h.restoreCam({ s, tx: vw / 2 - (r.x + r.w / 2) * s, ty: -r.y * s })
}
export function backCam(h: BoardHandle | null) {
  const b = camModeStore.get().back
  if (!h || !b.length) return
  patchMode({ back: b.slice(0, -1) })
  h.restoreCam(b[b.length - 1])
}

// 보드 좌표 한 점을 화면 가운데로(배율 s, 없으면 지금 배율)
export function centerOn(h: BoardHandle | null, x: number, y: number, s?: number) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const ns = s ?? k.s, vw = v.w * k.s, vh = v.h * k.s
  h.restoreCam({ s: ns, tx: vw / 2 - x * ns, ty: vh / 2 - y * ns })
}

// 초점-1(머리 띠 두 번 누르기 = 가로 맞춤): 카드가 화면 가로를 채우게(최대 200%). 머리 띠는 늘 화면 맨 위(작업H: 위 여백 0)
export function fitWidthOn(h: BoardHandle | null, r: { x: number; y: number; w: number; h: number }) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const vw = v.w * k.s
  const s = Math.min(2, (vw - 2 * FIT_SIDE) / r.w)
  h.restoreCam({ s, tx: vw / 2 - (r.x + r.w / 2) * s, ty: -r.y * s })
}

const segSx = { minWidth: { xs: 30, sm: 34 }, px: 1, height: '100%', color: 'text.primary', '&:hover': { bgcolor: 'action.hover' } } as const

// 모든 카드가 보이게(알약 [전체]·위치 판 [전체])
export function fitAllOn(h: BoardHandle | null, cards: readonly MapCard[]) {
  const b = bounds(cardRects(cards))
  if (b) h?.show(b, 1)
}

// camera = 사용자 탁자(카메라 모드 단추 + [전체] 자리에 [위치](작업Q MQ1(버튼 자리)), 관리 탁자는 없음)
export function ZoomPill({ board, cards, camera = false }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[]; camera?: boolean }) {
  const mode = useStore(camModeStore)
  const sel = useStore(selModeStore)
  const hold = useStore(keyHoldStore)
  const spot = useStore(spotStore)
  if (camera && hold.gauge) return <GaugePill hold={hold} from={mode.on ? 'cam' : sel.on ? 'sel' : 'normal'} open={spot.open} />
  if (camera && (mode.on || (hold.key === 'alt' && hold.used))) return <CamPill board={board} mode={mode} />
  if (camera && sel.on) return <SelPill n={sel.picked.size} />
  return (
    <Box data-board-ui="" sx={pillSx}>
      {FS_OK && <FullscreenSeg />}
      <ZoomSeg board={board} first={!FS_OK} />
      {camera ? (
        <ButtonBase
          data-spot-btn="" aria-pressed={spot.open} aria-label="위치" title="위치 판(Ctrl+Alt 길게)" onMouseDown={keepFocus} onClick={toggleSpotPanel}
          sx={(t) => ({ ...segSx, gap: 0.5, ...(spot.open && { bgcolor: alpha(t.palette.secondary.main, 0.2), color: t.palette.secondary.dark, '&:hover': { bgcolor: alpha(t.palette.secondary.main, 0.28) } }) })}
        >
          <MdiIcon path={mdiMapMarkerMultipleOutline} size={18} />
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>위치</Box>
        </ButtonBase>
      ) : (
        <ButtonBase title="모든 카드가 보이게" sx={{ ...segSx, gap: 0.5, pr: 1.5, fontSize: 12 }} onClick={() => fitAllOn(board.current, cards)}>
          <MdiIcon path={mdiFitToScreenOutline} />
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>전체</Box>
        </ButtonBase>
      )}
      {camera && (
        <ButtonBase data-cam-toggle="" aria-label="카메라 모드" title="카메라 모드" sx={{ ...segSx, pr: 1.5 }} onMouseDown={keepFocus} onClick={() => setCamMode(true)}>
          <MdiIcon path={mdiCameraOutline} />
        </ButtonBase>
      )}
    </Box>
  )
}

const pillSx = (t: Theme) => ({
  display: 'inline-flex', alignItems: 'stretch', height: 30, mb: 1, borderRadius: 999, overflow: 'hidden', fontSize: 12, fontWeight: 500,
  bgcolor: 'background.paper', boxShadow: t.card.shadow, '& > * + *': { boxShadow: `inset 1px 0 0 ${t.palette.divider}` },
})

// 카메라 모드가 켜진 동안의 알약(C안, 12-05 사용자): 파란 바탕 [- % + | 이전 | 영역 | 카메라 모드 X]
function CamPill({ board, mode }: { board: RefObject<BoardHandle | null>; mode: CamMode }) {
  const ink = { color: 'primary.contrastText', '&:hover': { bgcolor: 'rgba(255,255,255,.14)' } } as const
  const btn = { ...segSx, ...ink, px: { xs: 0.75, sm: 1 } } // 360px 폭에서 왼쪽 알약과 1px밖에 안 남아 단추 여백을 줄임(시험 ⑥)
  return (
    <Box data-board-ui="" data-cam-pill="" sx={(t) => ({ ...pillSx(t), bgcolor: 'primary.main', '& > * + *': { boxShadow: `inset 1px 0 0 ${alpha(t.palette.primary.contrastText, 0.3)}` } })}>
      <ZoomSeg board={board} first sx={ink} />
      <ButtonBase data-cam-back="" disabled={!mode.back.length} title="영역 맞추기 전 카메라로" sx={{ ...btn, gap: 0.5, '&.Mui-disabled': { color: 'primary.contrastText', opacity: 0.45 } }} onMouseDown={keepFocus} onClick={() => backCam(board.current)}>
        <MdiIcon path={mdiUndoVariant} />
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>이전</Box>
      </ButtonBase>
      <ButtonBase data-cam-area="" aria-pressed={mode.arm} title="끌어서 그린 영역을 화면에 맞춤" sx={{ ...btn, gap: 0.5, ...(mode.arm && { bgcolor: 'rgba(255,255,255,.24)' }) }} onMouseDown={keepFocus} onClick={() => armArea(!mode.arm)}>
        <MdiIcon path={mdiSelectionDrag} />
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>영역</Box>
      </ButtonBase>
      <ButtonBase data-cam-toggle="" aria-label="카메라 모드 끝내기" title="카메라 모드 끝내기(Esc)" sx={{ ...btn, gap: 0.5, pr: { xs: 1, sm: 1.25 }, fontWeight: 600 }} onMouseDown={keepFocus} onClick={() => (setCamMode(false), cancelHold())}>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline-flex' } }}><MdiIcon path={mdiCameraOutline} /></Box>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>카메라 모드</Box>
        <MdiIcon path={mdiClose} />
      </ButtonBase>
    </Box>
  )
}

// 배율 칸 [- 100% +]: 왼쪽 반 = 아래 단계, 오른쪽 반 = 위 단계, 좌우 끌기 = 이어서 조절, 두 번 누름 = 100%
// 선택 모드 알약(M3(알약 모양), 12-06): 초록 [✓ N장 고름 | 모두 풀기 | 선택 모드 X], 0장이면 모두 풀기 흐림
function SelPill({ n }: { n: number }) {
  const btn = (t: Theme) => ({ ...segSx, px: { xs: 0.75, sm: 1 }, gap: 0.5, color: t.color.onSelect, '&:hover': { bgcolor: alpha(t.color.onSelect, 0.14) }, '&.Mui-disabled': { color: t.color.onSelect, opacity: 0.45 } })
  return (
    <Box data-board-ui="" data-sel-pill="" sx={(t) => ({ ...pillSx(t), bgcolor: t.color.select, '& > * + *': { boxShadow: `inset 1px 0 0 ${alpha(t.color.onSelect, 0.3)}` } })}>
      <Box data-sel-count={n} sx={(t) => ({ ...btn(t), display: 'inline-flex', alignItems: 'center', pl: 1.25, fontWeight: 600, '&:hover': {} })}>
        <MdiIcon path={mdiCheck} />
        {n}장<Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>&nbsp;고름</Box>
      </Box>
      <ButtonBase data-sel-clear="" disabled={!n} title="고른 카드를 모두 풂" sx={btn} onMouseDown={keepFocus} onClick={clearPicks}>
        모두 풀기
      </ButtonBase>
      <ButtonBase data-sel-toggle="" aria-label="선택 모드 끝내기" title="선택 모드 끝내기(Esc)" sx={(t) => ({ ...btn(t), pr: { xs: 1, sm: 1.25 }, fontWeight: 600 })} onMouseDown={keepFocus} onClick={() => (setSelMode(false), cancelHold())}>
        <Box component="span" sx={{ display: { xs: 'inline-flex' } }}><MdiIcon path={mdiSelectionMultiple} /></Box>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>선택 모드</Box>
        <MdiIcon path={mdiClose} />
      </ButtonBase>
    </Box>
  )
}

// 게이지 알약(G3(게이지 모양), 12-06): 키를 HOLD_SHOW_MS 넘게 누르면 알약이 이것으로 바뀌고 남은 시간 동안 모드 색이 왼쪽부터 참.
// 끄기(G4) = 지금 모드 색이 오른쪽부터 줄어듦. 다 차는 순간 keyHold가 전환함(같은 시간이라 따로 맞추지 않음). 뗄 때 전환하는 누름(Ctrl+Alt·입력 중 Shift)은 다 차면 "떼면 …"
const fillUp = keyframes`from { width: 0% } to { width: 100% }`
const fillDown = keyframes`from { width: 100% } to { width: 0% }`
const MODE_NAME = { cam: '카메라 모드', sel: '선택 모드' } as const
type GaugeTone = DeskMode | 'spot'
function GaugePill({ hold, from, open }: { hold: KeyHold; from: DeskMode; open: boolean }) {
  const color = (t: Theme, m: GaugeTone) => (m === 'cam' ? t.palette.primary.main : m === 'sel' ? t.color.select : m === 'spot' ? t.palette.secondary.main : t.palette.background.paper)
  const ink = (t: Theme, m: GaugeTone) => (m === 'cam' ? t.palette.primary.contrastText : m === 'sel' ? t.color.onSelect : m === 'spot' ? t.palette.secondary.contrastText : t.palette.text.primary)
  let label: string, to: string, base: GaugeTone, fill: GaugeTone
  if (hold.key === 'ctrlalt') {
    // 위치 판(작업Q)은 다른 모드와 따로: 지금 모드 색 위에 청록이 참
    label = open ? '위치 판 닫기' : '위치 판 열기'
    to = open ? 'spot-off' : 'spot'
    base = from
    fill = 'spot'
  } else {
    const mine = hold.key === 'alt' ? 'cam' : 'sel'
    const t: DeskMode = from === mine ? 'normal' : mine
    label = t === 'normal' ? `${MODE_NAME[mine]} 끄기` : from === 'normal' ? `${MODE_NAME[mine]} 켜기` : `${MODE_NAME[mine]}로 바꾸기`
    to = t
    base = t === 'normal' ? 'normal' : from
    fill = t === 'normal' ? from : t
  }
  label = hold.ready ? `떼면 ${label}` : `${label}…`
  const W = { xs: 180, sm: 200 }
  const text = { width: W, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' } as const
  return (
    <Box data-board-ui="" data-hold-gauge={hold.key} data-hold-to={to} data-hold-ready={hold.ready ? '' : undefined} role="status" sx={(t) => ({ ...pillSx(t), position: 'relative', width: W, bgcolor: color(t, base) })}>
      <Box sx={(t) => ({ ...text, color: ink(t, base) })}>{label}</Box>
      <Box sx={(t) => ({ position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden', bgcolor: color(t, fill), animation: `${to === 'normal' || to === 'spot-off' ? fillDown : fillUp} ${HOLD_FIRE_MS - HOLD_SHOW_MS}ms linear forwards` })}>
        <Box sx={(t) => ({ ...text, color: ink(t, fill) })}>{label}</Box>
      </Box>
    </Box>
  )
}

function ZoomSeg({ board, first = false, sx }: { board: RefObject<BoardHandle | null>; first?: boolean; sx?: object }) {
  const cam = useStore(camStore)
  const s = cam?.s ?? 1
  const drag = useRef<{ id: number; x: number; s: number; moved: boolean; up: boolean } | null>(null)
  const aim = useRef({ s: 1, t: -Infinity }) // 직전 단계 누름의 목표(움직이는 중에 또 누르면 여기서 다음 단계)
  const tapT = useRef(-Infinity)
  const step = (up: boolean) => {
    const now = performance.now(), base = now - aim.current.t < AIM_MS ? aim.current.s : s
    const next = stepZoom(base, up)
    aim.current = { s: next, t: now }
    zoomTo(board.current, next)
  }
  const reset = () => {
    aim.current = { s: 1, t: performance.now() }
    zoomTo(board.current, 1)
  }
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    drag.current = { id: e.pointerId, x: e.clientX, s, moved: false, up: e.clientX - r.left >= r.width / 2 }
  }
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < DRAG_SLOP) return
    d.moved = true
    zoomTo(board.current, d.s * Math.exp(dx / DRAG_PX), true)
  }
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (d.moved) return void (tapT.current = -Infinity)
    const now = performance.now()
    if (now - tapT.current < DBL_MS) {
      tapT.current = -Infinity
      return reset() // 첫 누름의 단계는 이미 갔음 -> 100%가 덮어씀(기다림 없이 바로 반응)
    }
    tapT.current = now
    step(d.up)
  }
  const key = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') step(false)
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') step(true)
    else if (e.key === 'Home' || e.key === '0') reset()
    else return
    e.preventDefault()
  }
  const pct = `${Math.round(s * 100)}%`
  return (
    <Box
      data-zoom-seg="" role="slider" tabIndex={0} aria-label="배율" aria-valuemin={ZMIN * 100} aria-valuemax={ZMAX * 100} aria-valuenow={Math.round(s * 100)} aria-valuetext={pct}
      title="왼쪽 = 축소 · 오른쪽 = 확대 · 좌우로 끌기 = 조절 · 두 번 = 100%"
      onMouseDown={keepFocus} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (drag.current = null)} onKeyDown={key}
      sx={(t) => ({
        ...segSx, display: 'inline-flex', alignItems: 'center', gap: 0.5, pl: first ? 1.25 : 1, pr: 1, cursor: 'ew-resize', touchAction: 'none', userSelect: 'none', outline: 'none',
        '&:focus-visible': { boxShadow: `inset 0 0 0 2px ${t.palette.primary.main}` }, ...sx,
      })}
    >
      <MdiIcon path={mdiMinus} size={16} />
      <Box component="span" sx={(t) => ({ fontFamily: t.mono, fontSize: 12, minWidth: 34, textAlign: 'center' })}>{pct}</Box>
      <MdiIcon path={mdiPlus} size={16} />
    </Box>
  )
}

// 카메라 모드 표시(12-05): 화면 가장자리 파란 테두리 + 켠 뒤 3초 안내. 누름은 지나감
// 모드 테두리 + 켤 때 3초 안내: 카메라 = 파랑, 선택 = 초록(12-06)
export function CamFrame() {
  const on = useStore(camModeStore).on
  const sel = useStore(selModeStore).on
  const hold = useStore(keyHoldStore)
  const alt = hold.key === 'alt' && hold.used
  const [hint, setHint] = useState(false)
  useEffect(watchLost, [])
  useEffect(() => {
    if (!on && !sel) return
    setHint(true)
    const t = window.setTimeout(() => setHint(false), 3000)
    return () => clearTimeout(t)
  }, [on, sel])
  if (!on && !alt && !sel) return null
  const cam = on || alt
  return (
    <>
      <Box data-cam-frame={cam ? '' : undefined} data-sel-frame={cam ? undefined : ''} data-cam-alt={on || !alt ? undefined : ''} sx={(t) => ({ position: 'absolute', inset: 0, pointerEvents: 'none', boxShadow: `inset 0 0 0 3px ${cam ? t.palette.primary.main : t.color.select}` })} />
      {(on || sel) && hint && (
        <Typography
          data-cam-hint={on ? '' : undefined}
          data-sel-hint={on ? undefined : ''}
          sx={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', px: 1.75, py: 0.75, borderRadius: 999, fontSize: 12, whiteSpace: 'nowrap', pointerEvents: 'none', color: '#fff', bgcolor: 'rgba(27,32,39,.88)' }}
        >
          {on ? '카메라 모드 · 끌면 이동 · 두 번 탭 후 옆으로 끌면 영역 맞춤' : '선택 모드 · 누르기 = 고르기 · 바탕 끌기 = 사각형 · 고른 카드 헤더 끌기 = 같이 옮기기'}
        </Typography>
      )}
    </>
  )
}

// 전체 화면 칸: 폰 브라우저의 주소창 막대를 없애는 수단(12-03 사용자, REF-mobile-viewport.md 8절). iPhone Safari 등 미지원이면 칸 없음
const FS_OK = typeof document !== 'undefined' && document.fullscreenEnabled
function FullscreenSeg() {
  const [on, setOn] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const f = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])
  const label = on ? '전체 화면 나가기' : '전체 화면'
  const toggle = () => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
  return (
    <ButtonBase data-fullscreen={on ? 'on' : 'off'} aria-label={label} title={label} sx={{ ...segSx, pl: 1.25 }} onClick={toggle}>
      <MdiIcon path={on ? mdiFullscreenExit : mdiFullscreen} />
    </ButtonBase>
  )
}

const MW = 172, MH = 108, MPAD = 40
const PEEK_MS = 1200 // 작업Q(PC 미니맵): 카메라가 멈춘 뒤 이만큼 지나면 숨김

// 축소 지도: 카드 + 지금 보이는 영역(+ 등록 위치). 누르거나 끌면 그곳이 화면 가운데로
// peek = 카메라가 움직일 때만 보임(마우스를 올리면 유지, 위치 판이 열린 동안 숨김) — 사용자 탁자
export function MiniMap({ board, cards, peek = false }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[]; peek?: boolean }) {
  const cam = useStore(camStore)
  const spot = useStore(spotStore)
  const box = useRef<HTMLDivElement>(null)
  const [moving, setMoving] = useState(false)
  const st = useRef({ last: cam, hover: false, timer: 0 })
  const hideLater = () => {
    clearTimeout(st.current.timer)
    st.current.timer = window.setTimeout(() => !st.current.hover && setMoving(false), PEEK_MS)
  }
  useEffect(() => {
    const prev = st.current.last
    st.current.last = cam
    if (!peek || !prev || !cam || (prev.s === cam.s && prev.tx === cam.tx && prev.ty === cam.ty)) return
    setMoving(true)
    hideLater()
  }, [cam, peek])
  useEffect(() => () => clearTimeout(st.current.timer), [])
  const view = cam ? board.current?.view() : undefined
  if (!cards.length || !view || (peek && (!moving || spot.open))) return null
  const sw = view.w * cam!.s, sh = view.h * cam!.s
  const spots = peek ? Object.entries(spot.spots).map(([l, p]) => ({ l, r: spotRect(p, sw, sh) })) : []
  const b = bounds([...cardRects(cards), view, ...spots.map((x) => x.r)])!
  const x1 = b.x - MPAD, y1 = b.y - MPAD, w = b.w + MPAD * 2, h = b.h + MPAD * 2
  const k = Math.min(MW / w, MH / h), ox = (MW - w * k) / 2, oy = (MH - h * k) / 2
  const go = (e: ReactPointerEvent) => {
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    centerOn(board.current, x1 + (e.clientX - r.left - ox) / k, y1 + (e.clientY - r.top - oy) / k)
  }
  return (
    <Box
      ref={box}
      data-board-ui=""
      data-minimap=""
      title="탁자 전체 — 눌러서 이동"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        go(e)
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && go(e)} // 지도에서 누른 끌기만(다른 데서 시작한 끌기가 지나가면 카메라가 뜀, 12-05 시험)
      onMouseEnter={() => void (st.current.hover = true)}
      onMouseLeave={() => {
        st.current.hover = false
        if (peek) hideLater()
      }}
      sx={(t) => ({
        position: 'absolute', right: 8, bottom: 50, width: MW, height: MH, borderRadius: 2, overflow: 'hidden', cursor: 'pointer', touchAction: 'none',
        border: 1, borderColor: t.palette.divider, bgcolor: alpha(t.palette.background.paper, 0.86), display: { xs: 'none', sm: 'block' },
      })}
    >
      {cards.map((c) => (
        <Box
          key={c.id}
          style={{ left: ox + (c.x - x1) * k, top: oy + (c.y - y1) * k, width: c.w * k, height: c.h * k }}
          sx={(t) => ({ position: 'absolute', borderRadius: '1.5px', bgcolor: c.color ?? t.kind[c.kind as CardKind] ?? t.palette.primary.main, opacity: 0.75 })}
        />
      ))}
      {spots.map(({ l, r }) => (
        <Box
          key={l}
          data-minimap-spot={l}
          style={{ left: ox + (r.x - x1) * k, top: oy + (r.y - y1) * k, width: Math.max(6, r.w * k), height: Math.max(6, r.h * k) }}
          sx={(t) => ({ position: 'absolute', border: `1px dashed ${t.palette.secondary.dark}`, borderRadius: '1.5px', pointerEvents: 'none' })}
        />
      ))}
      <Box
        style={{ left: ox + (view.x - x1) * k, top: oy + (view.y - y1) * k, width: view.w * k, height: view.h * k }}
        sx={(t) => ({
          position: 'absolute',
          border: `1.5px solid ${t.palette.primary.main}`, bgcolor: alpha(t.palette.primary.main, 0.1), borderRadius: '2px',
        })}
      />
    </Box>
  )
}

// 이름표: 50% 아래로 보면 카드 왼쪽 위에 종류 색 알약(배율을 거꾸로 곱해 읽을 크기 유지). 보드 over 층(보드 좌표)에 그림
export function NameTags({ cards, s }: { cards: readonly Card[]; s: number }) {
  if (s >= FAR) return null
  return (
    <>
      {cards.map((c) => {
        return (
          <Box
            key={c.id}
            style={{ left: c.x, top: c.y, zIndex: c.z, transform: `scale(${1 / s})` }} // 자주 바뀌는 값은 style로(sx면 값마다 새 클래스가 쌓임)
            sx={(th) => ({
              position: 'absolute', transformOrigin: '0 0', pointerEvents: 'none',
              display: 'flex', alignItems: 'center', gap: 0.75, height: 26, pl: 1.125, pr: 1.5, borderRadius: '0 999px 999px 0',
              bgcolor: `color-mix(in srgb, ${th.kind[c.kind]} 72%, #000)`, color: '#fff', whiteSpace: 'nowrap',
            })}
          >
            <MdiIcon path={KINDS[c.kind].icon} />
            <TagText card={c} />
          </Box>
        )
      })}
    </>
  )
}

function TagText({ card }: { card: Card }) {
  return <Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>{useCardTitle(card).main}</Typography>
}
