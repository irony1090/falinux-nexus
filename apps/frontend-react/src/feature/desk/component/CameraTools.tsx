import { Box, ButtonBase, Typography } from '@mui/material'
import { alpha, keyframes, type Theme } from '@mui/material/styles'
import { mdiCameraOutline, mdiCheck, mdiClose, mdiCursorMove, mdiFitToScreenOutline, mdiFullscreen, mdiFullscreenExit, mdiMinus, mdiPlus, mdiSelectionDrag, mdiSelectionMultiple, mdiUndoVariant } from '@mdi/js'
import { memo, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { bounds, type BoardHandle, type Cam, type Rect } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { createStore } from '@/common/util/store'
import { useStore } from '@/common/util/useStore'
import type { Card, CardKind } from '../api/desk.api'
import { kbStore } from '@/feature/process/store/kb.store'
import { termStore } from '@/feature/process/store/term.store'
import { pillOf } from '@/feature/process/component/TermCard'
import { deskKeysOffAt, isDeskKey } from '@/feature/process/util/keysOff'
import { getSettings, settingsStore } from '@/feature/settings/settings.store'
import { isMoveArrow, keyName, matchKey, moveNavKey, type ModeKeys } from '../modeKeys'
import { HOLD_FIRE_MS, HOLD_SHOW_MS, watchKeyHold, type KeyHold } from '../keyHold'
import { camModeStore, clearPicks, deskMode, keyHoldStore, quickModeStore, selModeStore, setDeskMode, type CamMode, type DeskMode } from '../deskMode'
import { FOOT_LAYER, footOn, leaveFoot, toggleFoot } from '../footFocus'
import { endQuick, useQuickPress } from './QuickPad'
import { KINDS } from '../kinds'
import { spotRect, spotStore } from '../camSpots'
import { getBaseZoom, useBaseZoom } from '../baseZoom'
import { DESK_ZOOM } from '../deskZoom'
import { keepFocus } from '../deskFocus'
import { useCardTitle } from '../useCardTitle'
import { fitCam } from '../zone/zoneCam'

// 탁자 카메라 도구(12-01 사용자가 넣기로 함): 배율 알약 [전체 화면 | - % + | 이동 모드(관리 탁자 = 전체)] · 축소 지도 · 50% 아래 이름표.
// 카메라는 매 프레임 바뀌므로 Table 상태가 아니라 이 저장소로 받아, 이 도구들만 다시 그린다
export const camStore = createStore<Cam | undefined>(undefined)

// 배율 칸(12-05 사용자): 왼쪽·오른쪽 반 누름 = 아래·위 고정 단계(지금 배율과 상관없이), 좌우로 끌기 = 잡았을 때 배율에서 이어서, 두 번 누름 = BZ 기준 배율(12-19 전엔 100%)
const ZMIN = DESK_ZOOM.min, ZMAX = DESK_ZOOM.max
const PRESETS = [0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25].filter((p) => p >= ZMIN && p <= ZMAX)
const DRAG_PX = 150, DRAG_SLOP = 4 // 끌기: 150px = e배 / 4px 넘어야 끌기
const AIM_MS = 400 // 단계 누름이 이어지면 움직이는 중 배율 말고 직전 목표에서 다음 단계
const DBL_MS = 300
export const stepZoom = (s: number, up: boolean) => (up ? PRESETS.find((p) => p > s + 0.005) : [...PRESETS].reverse().find((p) => p < s - 0.005)) ?? s
const FAR = 0.5 // 이보다 작게 보면 이름표
const FIT_SIDE = 12 // 가로 맞춤의 옆 여백(화면 px). 위는 0
const FIT_BOTTOM = 12 // 영역 맞춤의 아래 여백(화면 px). 위·옆은 0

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
// 켜면 다른 모드는 꺼짐(K3(서로 바꾸기)), 끄면 그 모드일 때만 기본으로. 포커스 규칙은 deskFocus.ts
const setModeOf = (m: Exclude<DeskMode, 'normal'>) => (on: boolean) => {
  if (on) setDeskMode(m)
  else if (deskMode() === m) setDeskMode('normal')
}
export const setCamMode = setModeOf('cam')
export const setSelMode = setModeOf('sel')
export const armArea = (arm: boolean) => patchMode({ arm })
// Alt 누르는 동안의 간이 이동 모드(G2): 켠 모드(on)와 따로 둠 -> 메뉴·단추·길게 누르기로 켠 상태에선 Alt를 떼도 안 꺼짐(Q-B)
const altHeld = (k: KeyHold) => k.key === 'move' && k.held
const modeKeys = (): ModeKeys => ({ move: getSettings().moveKey, sel: getSettings().selKey, foot: getSettings().footKey })
// 간이 이동 모드의 화살표(이동 모드 키 + 화살표)
export const isMoveChord = (e: KeyboardEvent) => isMoveArrow(modeKeys().move, e)
// 이동 모드 키 + PgUp·PgDn·Home·End(KL4)
export const navChord = (e: KeyboardEvent) => moveNavKey(modeKeys().move, e)
// 보드의 Alt+끌기·Alt+휠 자리: 이동 모드 키를 누르는 중인가. Alt로 바꿔 쓰면 이벤트 표시 그대로
export const panKeyHeld = (e: { altKey: boolean }) => (modeKeys().move === 'AltLeft' ? e.altKey : altHeld(keyHoldStore.get()))
// 이동 모드 키가 Ctrl이어도 디렉토리 칸의 Ctrl+누름(여러 개 고르기)·Ctrl+끌기(복사)는 그대로
const plainPress = (e: Event) => e.type === 'pointerdown' && (e as PointerEvent).ctrlKey && e.target instanceof Element && !!e.target.closest('[data-dir-cell]')
export const camActive = () => camModeStore.get().on || quickModeStore.get().on || altHeld(keyHoldStore.get())
let cancelHold = () => {}
// 단축키를 끈 터미널 = 탁자 키를 안 받음. 창(Dialog) 안 키도 안 받음: 창 capture에서 세므로 창이 막기 전에 돎(12-08 시험 BT1(창 안 길게 누르기))
// 아래 알약에서 연 메뉴·알림 패널 안에서는 알약 포커스 키(돌아가기)만 받음
const skipKey = (e: KeyboardEvent) => {
  if (footOn() && e.target instanceof Element && e.target.closest(FOOT_LAYER)) return !matchKey(modeKeys().foot, e)
  return skipAt(e)
}
const skipAt = (e: KeyboardEvent) => deskKeysOffAt(e.target) || (e.target instanceof Element && !!e.target.closest('[role="dialog"]'))
// 간이 이동 모드의 키(CM4)를 탁자가 받을 곳: 터미널이 아닌 입력칸(카드 이름 고치기 등) 안은 안 받음 — 화살표 = 글자 커서(⑥ 시험)
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
const chordAt = (e: KeyboardEvent) => !(e.target instanceof Element && e.target.closest(TYPING) && !e.target.closest('[data-term-uid]'))
// 빠른 Alt+←/→(탁자가 안 받은 것)가 브라우저 뒤로·앞으로 가기가 되지 않게 기본 동작만 막음(CM4a). 터미널은 그대로 받음(xterm은 defaultPrevented를 안 봄)
function blockAltBack() {
  const f = (e: KeyboardEvent) => void (isDeskKey(e) && (e.code === 'ArrowLeft' || e.code === 'ArrowRight') && e.preventDefault())
  window.addEventListener('keydown', f, true)
  return () => window.removeEventListener('keydown', f, true)
}
// 이동 모드 키(기본 왼쪽 Shift) 길게·두 번 = 이동 모드, 선택 모드 키(기본 Ctrl) 길게·두 번 = 선택 모드(CM2·CM8), 알약 포커스 키(기본 왼쪽 Alt) 길게·두 번 = 아래 알약(REF-pill-focus.md), chord = 간이 이동 모드의 화살표(CM4). 키는 설정에서 그때 읽음
export function watchModeKeys(chord: (e: KeyboardEvent) => boolean) {
  const unblock = blockAltBack()
  const unwatch = watchKeyHold(
    (k) => {
      keyHoldStore.set(k)
      const m = camModeStore.get()
      if (!altHeld(k) && !m.on && (m.arm || m.back.length)) patchMode({ arm: false, back: [] }) // 간이 이동 모드의 [영역]·[이전] 기록은 떼면 버림
    },
    {
      keys: modeKeys,
      plain: plainPress,
      skip: skipKey,
      fire: (key) => (key === 'foot' ? toggleFoot() : key === 'move' ? setCamMode(deskMode() !== 'cam') : setSelMode(deskMode() !== 'sel')),
      tap: (key) => key === 'foot' && footOn() && (leaveFoot(true), true),
      chord: (e) => (deskMode() === 'normal' || deskMode() === 'quick') && chordAt(e) && chord(e), // 이동·선택 모드 안에서는 카드를 안 고름(간이 이동 모드는 고름)
      bindCancel: (c) => (cancelHold = c),
    },
  )
  return () => (unwatch(), unblock())
}
// 영역을 뗌: 맞추기 전 카메라를 기록하고 그 영역이 화면에 다 보이게(배율 상한 = 탁자 최대)
export function fitArea(h: BoardHandle | null, r: Rect | null) {
  patchMode({ arm: false })
  const k = h?.cam()
  if (!h || !k || !r) return
  patchMode({ back: [...camModeStore.get().back, k].slice(-BACK_MAX) })
  const v = h.view()
  if (!v) return
  // 12-18 사용자(REF-camera-mode.md): 화면에서 아래 FIT_BOTTOM만 뺀 칸에 가득 + 그 칸 가운데(전 = 작업H 위에 붙임·옆 12)
  const vw = v.w * k.s, vh = v.h * k.s - FIT_BOTTOM
  const s = Math.min(ZMAX, Math.max(ZMIN, Math.min(vw / (r.w || 1), vh / (r.h || 1))))
  h.restoreCam({ s, tx: vw / 2 - (r.x + r.w / 2) * s, ty: vh / 2 - (r.y + r.h / 2) * s })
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

// HD1(머리 띠 두 번 = 기준 배율 가운데, vault REF-move-mode.md): BZ 기준 배율로 다 들어가면 그 배율, 아니면 카드 전체가 들어가게. 옛 초점-1(가로 맞춤) 대신
export function fitCardOn(h: BoardHandle | null, r: { x: number; y: number; w: number; h: number }) {
  const k = h?.cam(), v = h?.view()
  if (h && k && v) h.restoreCam(fitCam(r, v.w * k.s, v.h * k.s, 0, getBaseZoom()))
}

const segSx = { minWidth: { xs: 30, sm: 34 }, px: 1, height: '100%', color: 'text.primary', '&:hover': { bgcolor: 'action.hover' } } as const

// 모든 카드가 보이게(알약 [전체]·위치 판 [전체])
export function fitAllOn(h: BoardHandle | null, cards: readonly MapCard[]) {
  const b = bounds(cardRects(cards))
  if (b) h?.show(b) // 상한 = BZ 기준 배율(Board 기본값)
}

// camera = 사용자 탁자: [이동 모드] 단추, [전체]는 위치 판 안에만(CM7(알약 단추)). 관리 탁자 = [전체], 이동 모드 단추 없음
export function ZoomPill({ board, cards, camera = false }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[]; camera?: boolean }) {
  const mode = useStore(camModeStore)
  const sel = useStore(selModeStore)
  const hold = useStore(keyHoldStore)
  const quick = useStore(quickModeStore).on
  const press = useQuickPress(() => setCamMode(true))
  const moveKey = useStore(settingsStore).value.moveKey
  if (camera && hold.gauge) return <GaugePill hold={hold} from={mode.on ? 'cam' : sel.on ? 'sel' : 'normal'} />
  if (camera && (mode.on || (hold.key === 'move' && hold.used))) return <CamPill board={board} mode={mode} />
  if (camera && sel.on) return <SelPill n={sel.picked.size} />
  if (camera && quick) return <QuickPill board={board} />
  return (
    <Box data-board-ui="" sx={pillSx}>
      {FS_OK && <FullscreenSeg />}
      <ZoomSeg board={board} first={!FS_OK} />
      {camera ? (
        <ButtonBase data-cam-toggle="" aria-label="이동 모드" title={`이동 모드${moveKey === 'none' ? '' : `(${keyName(moveKey)} 길게 · 두 번)`} · 길게 누르면 간이 이동`} sx={{ ...segSx, gap: 0.5, pr: 1.5, touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }} onMouseDown={keepFocus} {...press}>
          <MdiIcon path={mdiCameraOutline} />
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>이동</Box>
        </ButtonBase>
      ) : (
        <ButtonBase title="모든 카드가 보이게" sx={{ ...segSx, gap: 0.5, pr: 1.5, fontSize: 12 }} onClick={() => fitAllOn(board.current, cards)}>
          <MdiIcon path={mdiFitToScreenOutline} />
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>전체</Box>
        </ButtonBase>
      )}
    </Box>
  )
}

const pillSx = (t: Theme) => ({
  display: 'inline-flex', alignItems: 'stretch', height: 30, mb: 1, borderRadius: 999, overflow: 'hidden', fontSize: 12, fontWeight: 500,
  bgcolor: 'background.paper', boxShadow: t.card.shadow, '& > * + *': { boxShadow: `inset 1px 0 0 ${t.palette.divider}` },
})

// 이동 모드가 켜진 동안의 알약(C안, 12-05 사용자): 파란 바탕 [- % + | 이전 | 영역 | 이동 모드 X]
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
      <ButtonBase data-cam-toggle="" aria-label="이동 모드 끝내기" title="이동 모드 끝내기(Esc)" sx={{ ...btn, gap: 0.5, pr: { xs: 1, sm: 1.25 }, fontWeight: 600 }} onMouseDown={keepFocus} onClick={() => (setCamMode(false), cancelHold())}>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline-flex' } }}><MdiIcon path={mdiCameraOutline} /></Box>
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>이동 모드</Box>
        <MdiIcon path={mdiClose} />
      </ButtonBase>
    </Box>
  )
}

// 간이 이동 모드 알약(P2(켜진 알약), 12-09): 파란 [- % + | 간이 이동 X]. 이동 모드의 [이전]·[영역]은 없음
function QuickPill({ board }: { board: RefObject<BoardHandle | null> }) {
  const ink = { color: 'primary.contrastText', '&:hover': { bgcolor: 'rgba(255,255,255,.14)' } } as const
  return (
    <Box data-board-ui="" data-quick-pill="" sx={(t) => ({ ...pillSx(t), bgcolor: 'primary.main', '& > * + *': { boxShadow: `inset 1px 0 0 ${alpha(t.palette.primary.contrastText, 0.3)}` } })}>
      <ZoomSeg board={board} first sx={ink} />
      <ButtonBase data-quick-end="" aria-label="간이 이동 모드 끝내기" title="간이 이동 모드 끝내기(Esc)" sx={{ ...segSx, ...ink, gap: 0.5, px: { xs: 0.75, sm: 1 }, pr: { xs: 1, sm: 1.25 }, fontWeight: 600 }} onMouseDown={keepFocus} onClick={endQuick}>
        <MdiIcon path={mdiCursorMove} />
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>간이 이동</Box>
        <MdiIcon path={mdiClose} />
      </ButtonBase>
    </Box>
  )
}

// 배율 칸 [- 100% +]: 왼쪽 반 = 아래 단계, 오른쪽 반 = 위 단계, 좌우 끌기 = 이어서 조절, 두 번 누름 = BZ 기준 배율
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
// 끄기(G4) = 지금 모드 색이 오른쪽부터 줄어듦. Alt는 다 차는 순간 keyHold가 전환함(같은 시간이라 따로 맞추지 않음), Ctrl은 다 차면 "떼면 …"(CM8)
const fillUp = keyframes`from { width: 0% } to { width: 100% }`
const fillDown = keyframes`from { width: 100% } to { width: 0% }`
const MODE_NAME = { cam: '이동 모드', sel: '선택 모드' } as const
function GaugePill({ hold, from }: { hold: KeyHold; from: DeskMode }) {
  const color = (t: Theme, m: DeskMode | 'foot') => (m === 'foot' ? t.palette.text.secondary : m === 'cam' ? t.palette.primary.main : m === 'sel' ? t.color.select : t.palette.background.paper)
  const ink = (t: Theme, m: DeskMode | 'foot') => (m === 'foot' ? t.palette.background.paper : m === 'cam' ? t.palette.primary.contrastText : m === 'sel' ? t.color.onSelect : t.palette.text.primary)
  const foot = hold.key === 'foot' // 아래 알약으로 가기·돌아가기: 모드가 아니라 회색으로 참
  const mine = hold.key === 'move' ? 'cam' : 'sel'
  const to: DeskMode | 'foot' = foot ? 'foot' : from === mine ? 'normal' : mine
  let label = foot ? (footOn() ? '탁자로 돌아가기' : '아래 알약으로') : to === 'normal' ? `${MODE_NAME[mine]} 끄기` : from === 'normal' ? `${MODE_NAME[mine]} 켜기` : `${MODE_NAME[mine]}로 바꾸기`
  const base: DeskMode = to === 'normal' ? 'normal' : from
  const fill: DeskMode | 'foot' = to === 'normal' ? from : to
  label = hold.ready ? `떼면 ${label}` : `${label}…`
  const W = { xs: 180, sm: 200 }
  const text = { width: W, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' } as const
  return (
    <Box data-board-ui="" data-hold-gauge={hold.key} data-hold-to={to} data-hold-ready={hold.ready ? '' : undefined} role="status" sx={(t) => ({ ...pillSx(t), position: 'relative', width: W, bgcolor: color(t, base) })}>
      <Box sx={(t) => ({ ...text, color: ink(t, base) })}>{label}</Box>
      <Box sx={(t) => ({ position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden', bgcolor: color(t, fill), animation: `${to === 'normal' ? fillDown : fillUp} ${HOLD_FIRE_MS - HOLD_SHOW_MS}ms linear forwards` })}>
        <Box sx={(t) => ({ ...text, color: ink(t, fill) })}>{label}</Box>
      </Box>
    </Box>
  )
}

function ZoomSeg({ board, first = false, sx }: { board: RefObject<BoardHandle | null>; first?: boolean; sx?: object }) {
  const cam = useStore(camStore)
  const s = cam?.s ?? 1
  const bz = useBaseZoom() // BZ: 두 번 누름·Home/0 = 이 배율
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
    aim.current = { s: bz, t: performance.now() }
    zoomTo(board.current, bz)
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
      return reset() // 첫 누름의 단계는 이미 갔음 -> 기준 배율이 덮어씀(기다림 없이 바로 반응)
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
      title={`왼쪽 = 축소 · 오른쪽 = 확대 · 좌우로 끌기 = 조절 · 두 번 = ${Math.round(bz * 100)}%`}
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
  const quick = useStore(quickModeStore).on
  const hold = useStore(keyHoldStore)
  const alt = hold.key === 'move' && hold.used
  const [hint, setHint] = useState(false)
  useEffect(() => {
    if (!on && !sel && !quick) return
    setHint(true)
    const t = window.setTimeout(() => setHint(false), 3000)
    return () => clearTimeout(t)
  }, [on, sel, quick])
  if (!on && !alt && !sel && !quick) return null
  const cam = on || alt || quick
  return (
    <>
      <Box data-cam-frame={cam ? '' : undefined} data-sel-frame={cam ? undefined : ''} data-cam-alt={on || !alt ? undefined : ''} data-cam-quick={quick && !on ? '' : undefined} sx={(t) => ({ position: 'absolute', inset: 0, pointerEvents: 'none', boxShadow: `inset 0 0 0 3px ${cam ? t.palette.primary.main : t.color.select}` })} />
      {(on || sel || quick) && hint && (
        <Typography
          data-cam-hint={on ? '' : undefined}
          data-sel-hint={sel ? '' : undefined}
          data-quick-hint={quick ? '' : undefined}
          sx={{ position: 'absolute', top: 14, left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100% - 24px)', textAlign: 'center', px: 1.75, py: 0.75, borderRadius: 999, fontSize: 12, pointerEvents: 'none', color: '#fff', bgcolor: 'rgba(27,32,39,.88)' }}
        >
          {on ? '이동 모드 · 끌기·휠 = 이동 · 길게 누른 뒤 끌면 영역 맞춤' : quick ? '간이 이동 · 화살표 = 카드 고르기 · 가운데 끌기 = 옮기기' : '선택 모드 · 누르기 = 고르기 · 바탕 끌기 = 사각형 · 고른 카드 헤더 끌기 = 같이 옮기기'}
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

// 카드 표시는 보드 좌표 그대로 두고 묶음(transform) 하나만 움직임 -> 끌 때 카드 요소의 style은 안 바뀜(G7). cards가 같으면 다시 그리지 않음
const MAP_R = 1.5 // 카드 표시 모서리 둥글기(화면 px)
const roundK = (k: number) => 1.05 ** Math.round(Math.log(k) / Math.log(1.05)) // 5% 단위로 묶어 --mr이 거의 안 바뀌게(둥글기 오차 2.5% 이내)
const MapCards = memo(function MapCards({ cards }: { cards: readonly MapCard[] }) {
  return (
    <>
      {cards.map((c) => (
        <Box
          key={c.id}
          style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
          sx={(t) => ({ position: 'absolute', borderRadius: 'var(--mr)', bgcolor: c.color ?? t.kind[c.kind as CardKind] ?? t.palette.primary.main, opacity: 0.75 })}
        />
      ))}
    </>
  )
})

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
      <Box style={{ transform: `translate(${ox - x1 * k}px, ${oy - y1 * k}px) scale(${k})`, '--mr': `${MAP_R / roundK(k)}px` } as CSSProperties} sx={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0' }}>
        <MapCards cards={cards} />
      </Box>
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
// 누르기·끌기 = 그 카드 머리 띠를 누른 것(data-board-grip, NL1) — 권한·두 번 누름도 머리 띠와 같음
// NL3(이름표 오른쪽 위, vault REF-card-touch.md): 작게 볼 때 카드 오른쪽 위 = 이름·상태(터미널)를 잡으면 머리 띠 끌기(NL1 gripTarget) + 닫기.
// 이름표가 머리 띠 오른쪽 단추를 덮으므로 닫기만 여기로 옮김. 닫기 = 그 카드 머리 띠의 닫기 단추를 대신 누름(종료 확인 창 등 종류마다 다른 동작을 그대로)
// NL4(보이는 부분 오른쪽 위): 카드가 화면 밖으로 일부 나가면 이름표가 보이는 부분의 오른쪽 위로 들어옴. 자리 = 보드가 over 층에 주는
// --board-vl·vt·vr(지금 보이는 영역, 이동마다 DOM에서 바뀜)을 CSS min()·max()로 — React를 다시 그리지 않고 따라감. 다 보이는 카드는 값이 예전과 같음.
// 이름표는 카드 밖으로 안 나감(보이는 폭이 TAG_MIN보다 좁으면 카드와 같이 화면 끝에 잘림). 크기는 묶인 배율 s만(REF-pinch-flicker.md)
const TAG_H = 26, TAG_MIN = 64 // 화면 px: 높이 · 좁아도 남기는 폭(아이콘 + 닫기)
function tagPlace(c: { x: number; y: number; w: number; h: number }, s: number) {
  const r = c.x + c.w, m = Math.min(TAG_MIN / s, c.w), right = `min(${r}px, var(--board-vr, ${r}px))`
  return {
    left: `max(${right}, ${c.x + m}px)`,
    top: `min(max(${c.y}px, var(--board-vt, ${c.y}px)), ${c.y + Math.max(0, c.h - TAG_H / s)}px)`,
    maxWidth: `max(${m * s}px, calc((${right} - max(${c.x}px, var(--board-vl, ${c.x}px))) * ${s}))`,
  }
}
export function NameTags({ cards, s, canClose }: { cards: readonly Card[]; s: number; canClose: (c: Card) => boolean }) {
  if (s >= FAR) return null
  return (
    <>
      {cards.map((c) => (
        <Box
          key={c.id}
          data-name-tag={String(c.id)}
          style={{ ...tagPlace(c, s), zIndex: c.z, transform: `translateX(-100%) scale(${1 / s})` }} // 자주 바뀌는 값은 style로(sx면 값마다 새 클래스가 쌓임). 오른쪽 벽 고정, 폭은 보이는 폭까지
          sx={(th) => ({
            position: 'absolute', transformOrigin: '100% 0', display: 'flex', alignItems: 'stretch', height: TAG_H, borderRadius: '999px 0 0 999px', overflow: 'hidden',
            bgcolor: `color-mix(in srgb, ${th.kind[c.kind]} 72%, #000)`, color: '#fff',
          })}
        >
          <Box
            data-board-grip={String(c.id)}
            data-board-grip-anchor="right"
            onMouseDown={(e) => kbStore.get().open && document.activeElement?.closest('[data-board-item]')?.getAttribute('data-board-item') === String(c.id) && e.preventDefault()} // 머리 띠와 같이 키보드 포커스를 지킴(JQ5)
            sx={{ flex: '0 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.75, pl: 1.5, pr: canClose(c) ? 0.5 : 1.125, pointerEvents: 'auto', cursor: 'grab', userSelect: 'none', whiteSpace: 'nowrap' }}
          >
            <MdiIcon path={KINDS[c.kind].icon} sx={{ flex: 'none' }} />
            <TagText card={c} />
            {c.kind === 'terminal' && <TagStatus card={c} />}
          </Box>
          {canClose(c) && (
            <ButtonBase
              data-board-ui=""
              data-act="tag-close"
              aria-label="닫기"
              title="닫기"
              onClick={() => (document.querySelector(`[data-board-item="${c.id}"] [data-act="close"]`) as HTMLElement | null)?.click()}
              sx={{ flex: 'none', minWidth: 30, px: 0.75, color: 'inherit', pointerEvents: 'auto', boxShadow: 'inset 1px 0 0 rgba(255,255,255,.25)', '&:hover': { bgcolor: 'rgba(255,255,255,.15)' } }}
            >
              <MdiIcon path={mdiClose} />
            </ButtonBase>
          )}
        </Box>
      ))}
    </>
  )
}

function TagText({ card }: { card: Card }) {
  return <Typography sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 12.5, fontWeight: 700 }}>{useCardTitle(card).main}</Typography>
}
function TagStatus({ card }: { card: Card }) {
  const p = pillOf(useStore(termStore).procs[card.processUid ?? ''])
  return (
    <Box component="span" sx={(t) => ({ flex: 'none', px: 0.75, lineHeight: '16px', borderRadius: 999, fontSize: 11, fontWeight: 700, bgcolor: p.color ? t.palette[p.color].main : 'rgba(255,255,255,.22)', color: p.color ? t.palette[p.color].contrastText : '#fff' })}>
      {p.text}
    </Box>
  )
}
