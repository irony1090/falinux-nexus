import { Box, ButtonBase, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiFitToScreenOutline, mdiFullscreen, mdiFullscreenExit, mdiMinus, mdiPlus } from '@mdi/js'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { bounds, type BoardHandle, type Cam, type Rect } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { createStore } from '@/common/util/store'
import { useStore } from '@/common/util/useStore'
import type { Card, CardKind } from '../api/desk.api'
import { KINDS } from '../kinds'
import { useCardTitle } from '../useCardTitle'

// 탁자 카메라 도구(12-01 사용자가 넣기로 함): 배율 알약 [- | % | + | 전체 | 전체 화면] · 축소 지도 · 50% 아래 이름표.
// 카메라는 매 프레임 바뀌므로 Table 상태가 아니라 이 저장소로 받아, 이 도구들만 다시 그린다
export const camStore = createStore<Cam | undefined>(undefined)

const STEP = 1.25 // + / - 한 번
const FAR = 0.5 // 이보다 작게 보면 이름표
const ZMIN = 0.2, ZMAX = 2.5 // 보드 DEFAULT_ZOOM과 같게

// 축소 지도·배율 알약이 보는 카드(관리 탁자 카드도 같이 씀). 색 = 종류 색, 없는 종류면 color
export type MapCard = { id: number | string; x: number; y: number; w: number; h: number; kind: string; color?: string }
const cardRects = (cards: readonly MapCard[]): Rect[] => cards.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }))

// 화면 가운데 기준으로 배율을 바꿈
export function zoomTo(h: BoardHandle | null, s: number) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const ns = Math.min(ZMAX, Math.max(ZMIN, s))
  const cx = v.x + v.w / 2, cy = v.y + v.h / 2, vw = v.w * k.s, vh = v.h * k.s
  h.restoreCam({ s: ns, tx: vw / 2 - cx * ns, ty: vh / 2 - cy * ns })
}

// 보드 좌표 한 점을 화면 가운데로(배율 s, 없으면 지금 배율)
export function centerOn(h: BoardHandle | null, x: number, y: number, s?: number) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const ns = s ?? k.s, vw = v.w * k.s, vh = v.h * k.s
  h.restoreCam({ s: ns, tx: vw / 2 - x * ns, ty: vh / 2 - y * ns })
}

// 초점-1(머리 띠 두 번 누르기 = 가로 맞춤): 카드가 화면 가로를 채우게(최대 200%). 세로가 넘치면 머리 띠가 화면 위에 오게
export function fitWidthOn(h: BoardHandle | null, r: { x: number; y: number; w: number; h: number }) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const pad = 12, vw = v.w * k.s, vh = v.h * k.s
  const s = Math.min(2, (vw - 2 * pad) / r.w)
  const ty = r.h * s <= vh - 2 * pad ? vh / 2 - (r.y + r.h / 2) * s : pad - r.y * s
  h.restoreCam({ s, tx: vw / 2 - (r.x + r.w / 2) * s, ty })
}

const segSx = { minWidth: 34, px: 1, height: '100%', color: 'text.primary', '&:hover': { bgcolor: 'action.hover' } } as const

export function ZoomPill({ board, cards }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[] }) {
  const cam = useStore(camStore)
  const pct = Math.round((cam?.s ?? 1) * 100)
  const fitAll = () => {
    const b = bounds(cardRects(cards))
    if (b) board.current?.show(b, 1)
  }
  return (
    <Box
      data-board-ui=""
      sx={(t) => ({
        display: 'inline-flex', alignItems: 'stretch', height: 30, mb: 1, borderRadius: 999, overflow: 'hidden', fontSize: 12, fontWeight: 500,
        bgcolor: 'background.paper', boxShadow: t.card.shadow, '& > * + *': { boxShadow: `inset 1px 0 0 ${t.palette.divider}` },
      })}
    >
      <ButtonBase aria-label="축소" title="축소" sx={{ ...segSx, pl: 1.5 }} onClick={() => zoomTo(board.current, (cam?.s ?? 1) / STEP)}>
        <MdiIcon path={mdiMinus} />
      </ButtonBase>
      <ButtonBase title="100%로" sx={(t) => ({ ...segSx, minWidth: 54, fontFamily: t.mono, fontSize: 12 })} onClick={() => zoomTo(board.current, 1)}>
        {pct}%
      </ButtonBase>
      <ButtonBase aria-label="확대" title="확대" sx={segSx} onClick={() => zoomTo(board.current, (cam?.s ?? 1) * STEP)}>
        <MdiIcon path={mdiPlus} />
      </ButtonBase>
      <ButtonBase title="모든 카드가 보이게" sx={{ ...segSx, gap: 0.5, pr: FS_OK ? 1 : 1.5, fontSize: 12 }} onClick={fitAll}>
        <MdiIcon path={mdiFitToScreenOutline} />
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
          전체
        </Box>
      </ButtonBase>
      {FS_OK && <FullscreenSeg />}
    </Box>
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
    <ButtonBase data-fullscreen={on ? 'on' : 'off'} aria-label={label} title={label} sx={{ ...segSx, pr: 1.5 }} onClick={toggle}>
      <MdiIcon path={on ? mdiFullscreenExit : mdiFullscreen} />
    </ButtonBase>
  )
}

const MW = 172, MH = 108, MPAD = 40

// 축소 지도: 카드 + 지금 보이는 영역. 누르거나 끌면 그곳이 화면 가운데로
export function MiniMap({ board, cards }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[] }) {
  const cam = useStore(camStore)
  const box = useRef<HTMLDivElement>(null)
  const view = cam ? board.current?.view() : undefined
  if (!cards.length || !view) return null
  const b = bounds([...cardRects(cards), view])!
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
      title="탁자 전체 — 눌러서 이동"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        go(e)
      }}
      onPointerMove={(e) => e.buttons && go(e)}
      sx={(t) => ({
        position: 'absolute', right: 10, bottom: 46, width: MW, height: MH, borderRadius: 2, overflow: 'hidden', cursor: 'pointer', touchAction: 'none',
        border: 1, borderColor: t.palette.divider, bgcolor: alpha(t.palette.background.paper, 0.86), display: { xs: 'none', sm: 'block' },
      })}
    >
      {cards.map((c) => (
        <Box
          key={c.id}
          sx={(t) => ({ position: 'absolute', left: ox + (c.x - x1) * k, top: oy + (c.y - y1) * k, width: c.w * k, height: c.h * k, borderRadius: '1.5px', bgcolor: c.color ?? t.kind[c.kind as CardKind] ?? t.palette.primary.main, opacity: 0.75 })}
        />
      ))}
      <Box
        sx={(t) => ({
          position: 'absolute', left: ox + (view.x - x1) * k, top: oy + (view.y - y1) * k, width: view.w * k, height: view.h * k,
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
            sx={(th) => ({
              position: 'absolute', left: c.x, top: c.y, zIndex: c.z, transformOrigin: '0 0', transform: `scale(${1 / s})`, pointerEvents: 'none',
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
