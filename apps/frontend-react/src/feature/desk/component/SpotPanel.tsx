import { Box, ButtonBase, useMediaQuery } from '@mui/material'
import { alpha, type Theme } from '@mui/material/styles'
import { mdiClose, mdiFitToScreenOutline, mdiMapMarkerMultipleOutline, mdiPlus } from '@mdi/js'
import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { bounds, type BoardHandle, type Rect } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore } from '@/common/util/useStore'
import type { CardKind } from '../api/desk.api'
import { closeSpotPanel, dropSpotBy, goSpotBy, pickSpot, setSpotPick, spotRect, spotStore, type CamSpot } from '../camSpots'
import { camStore, centerOn, type MapCard } from './CameraTools'

// 작업Q(위치 판, vault REF-cam-spots.md "작업Q"): 알약 [위치] 위에 뜨는 판 = 머리 줄 · 지도(카드·보이는 영역·등록 위치) · 칩 줄 + [전체 | + 등록], 폰 등록은 A~Z 글자 판
const MAP_H = 196, MAP_PAD = 40, SPOT_MIN = 30 // 지도 높이 / 둘레 여백(탁자 좌표) / 등록 상자 최소 크기(지도 px)
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const keepFocus = (e: { preventDefault(): void }) => e.preventDefault() // 판 단추가 터미널 포커스를 가져가지 않음

export function SpotPanel({ board, cards, onFitAll }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[]; onFitAll(): void }) {
  const spot = useStore(spotStore)
  const keys = useMediaQuery('(hover: hover) and (pointer: fine)', { noSsr: true }) // 키보드로 쓰는 기기 = 키 안내·Shift 표시
  if (!spot.open) return null
  const letters = Object.keys(spot.spots).sort()
  const hint = spot.pick ? '지금 화면을 저장' : !keys ? '눌러서 이동' : spot.shift ? '글자 = 덮어써서 등록' : '글자 = 이동 · 없으면 등록'
  const ink = (t: Theme) => t.palette.secondary.dark
  return (
    <Box
      data-board-ui="" data-spot-panel=""
      sx={(t) => ({
        position: 'absolute', bottom: 46, left: { xs: 8, sm: '50%' }, right: { xs: 8, sm: 'auto' }, width: { sm: 440 }, transform: { sm: 'translateX(-50%)' },
        borderRadius: '12px', overflow: 'hidden', bgcolor: 'background.paper', boxShadow: '0 8px 24px rgba(0,0,0,.22)', border: t.palette.mode === 'dark' ? 1 : 0, borderColor: 'divider',
      })}
    >
      <Box sx={{ height: 40, display: 'flex', alignItems: 'center', borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={(t) => ({ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.75, pl: 1.5, fontSize: 14, fontWeight: 600, color: ink(t), whiteSpace: 'nowrap', overflow: 'hidden' })}>
          <MdiIcon path={mdiMapMarkerMultipleOutline} size={18} />
          {spot.pick ? '등록할 글자' : '위치'}
          <Box component="span" data-spot-hint="" sx={{ fontSize: 12, fontWeight: 400, color: 'text.secondary', overflow: 'hidden', textOverflow: 'ellipsis' }}>{hint}</Box>
        </Box>
        {keys && !spot.pick && (
          <Box
            data-spot-shift="" data-on={spot.shift ? '' : undefined} title="Shift를 누른 채 글자 = 지금 화면으로 덮어써서 등록"
            sx={(t) => ({
              display: { xs: 'none', sm: 'inline-flex' }, alignItems: 'center', gap: 0.5, height: 24, px: 1, mr: 1, borderRadius: 999, fontSize: 11.5, whiteSpace: 'nowrap',
              ...(spot.shift ? { bgcolor: 'secondary.main', color: 'secondary.contrastText', fontWeight: 600 } : { bgcolor: t.palette.action.hover, color: 'text.secondary' }),
            })}
          >
            <Box component="span" sx={(t) => ({ fontFamily: t.mono, fontWeight: 700 })}>Shift</Box>덮어쓰기
          </Box>
        )}
        <ButtonBase data-spot-close="" aria-label="위치 판 닫기" title="닫기(Esc)" onMouseDown={keepFocus} onClick={() => closeSpotPanel(true)} sx={(t) => ({ height: 40, width: 52, flex: 'none', borderRadius: '999px 0 0 999px', bgcolor: t.palette.action.hover })}>
          <MdiIcon path={mdiClose} size={18} />
        </ButtonBase>
      </Box>
      {spot.pick ? (
        <>
          <Box data-spot-pick="" sx={{ p: '10px 12px 12px', display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.75 }}>
            {LETTERS.map((l) => {
              const used = !!spot.spots[l]
              return (
                <ButtonBase
                  key={l} data-spot-letter={l} data-used={used ? '' : undefined} aria-label={used ? `${l} 덮어쓰기` : `${l}에 등록`} onMouseDown={keepFocus} onClick={() => pickSpot(l)}
                  sx={(t) => ({ height: 40, borderRadius: 999, fontFamily: t.mono, fontSize: 15, fontWeight: 700, ...(used ? { bgcolor: 'secondary.main', color: 'secondary.contrastText' } : { bgcolor: t.palette.action.hover }) })}
                >
                  {l}
                </ButtonBase>
              )
            })}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', height: 40, borderTop: 1, borderColor: 'divider' }}>
            <Box component="span" sx={{ flex: 1, pl: 1.5, fontSize: 12, color: 'text.secondary' }}>청록 글자 = 이미 등록됨(고르면 덮어씀)</Box>
            <ButtonBase data-spot-pick-cancel="" onMouseDown={keepFocus} onClick={() => setSpotPick(false)} sx={(t) => ({ height: 40, px: 2, borderRadius: '999px 0 0 999px', bgcolor: t.palette.action.hover, fontSize: 13 })}>
              취소
            </ButtonBase>
          </Box>
        </>
      ) : (
        <>
          <SpotMap board={board} cards={cards} spots={spot.spots} />
          <Box sx={{ height: 48, mt: 1.25, display: 'flex', alignItems: 'center', borderTop: 1, borderColor: 'divider' }}>
            <Box sx={{ flex: 1, minWidth: 0, display: 'flex', gap: 0.75, px: 1.5, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
              {letters.map((l) => (
                <Box
                  key={l} data-spot-chip={l} role="button" aria-label={`${l} 위치로 이동`} onMouseDown={keepFocus} onClick={() => goSpotBy(l)}
                  sx={(t) => ({ display: 'inline-flex', alignItems: 'center', height: 32, flex: 'none', borderRadius: 999, overflow: 'hidden', cursor: 'pointer', bgcolor: alpha(t.palette.secondary.main, 0.16), color: ink(t) })}
                >
                  <Box component="span" sx={(t) => ({ minWidth: 40, pl: 1.5, pr: 1.25, fontFamily: t.mono, fontSize: 14, fontWeight: 700, textAlign: 'center' })}>{l}</Box>
                  <ButtonBase
                    data-spot-del={l} aria-label={`${l} 등록 지우기`} title={`${l} 등록 지우기`} onMouseDown={keepFocus}
                    onClick={(e) => (e.stopPropagation(), dropSpotBy(l))}
                    sx={(t) => ({ width: 28, height: 32, color: 'inherit', boxShadow: `inset 1px 0 0 ${alpha(ink(t), 0.25)}`, '&:hover': { bgcolor: alpha(t.palette.secondary.main, 0.2) } })}
                  >
                    <MdiIcon path={mdiClose} size={15} />
                  </ButtonBase>
                </Box>
              ))}
              {!letters.length && <Box component="span" data-spot-empty="" sx={{ fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap' }}>등록된 위치 없음</Box>}
            </Box>
            <Box sx={{ display: 'flex', height: 48, flex: 'none', borderRadius: '999px 0 0 999px', overflow: 'hidden' }}>
              <ButtonBase data-spot-fit="" title="모든 카드가 보이게" onMouseDown={keepFocus} onClick={onFitAll} sx={(t) => ({ gap: 0.5, pl: 1.75, pr: 1.5, fontSize: 13, bgcolor: t.palette.action.hover })}>
                <MdiIcon path={mdiFitToScreenOutline} size={18} />전체
              </ButtonBase>
              <ButtonBase data-spot-add="" title="지금 화면을 글자에 등록" onMouseDown={keepFocus} onClick={() => setSpotPick(true)} sx={{ gap: 0.5, pl: 1.5, pr: 1.75, fontSize: 13, fontWeight: 600, bgcolor: 'secondary.main', color: 'secondary.contrastText' }}>
                <MdiIcon path={mdiPlus} size={18} />등록
              </ButtonBase>
            </Box>
          </Box>
        </>
      )}
    </Box>
  )
}

// 지도 배치: 카드·보이는 영역·등록 위치가 다 들어가게, 가운데 정렬
export function mapFit(rects: readonly Rect[], W: number, H: number, pad: number) {
  const b = bounds([...rects])!
  const x1 = b.x - pad, y1 = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2
  const k = Math.min(W / w, H / h)
  return { x1, y1, k, ox: (W - w * k) / 2, oy: (H - h * k) / 2 }
}
// 등록 위치 상자(지도 px): 최소 크기 보장, 큰 상자부터(작은 것이 위)
export function spotBoxes(spots: Readonly<Record<string, CamSpot>>, sw: number, sh: number, m: ReturnType<typeof mapFit>, min: number) {
  return Object.entries(spots)
    .map(([l, p]) => {
      const r = spotRect(p, sw, sh)
      const w = Math.max(min, r.w * m.k), h = Math.max(min, r.h * m.k)
      const cx = m.ox + (p.x - m.x1) * m.k, cy = m.oy + (p.y - m.y1) * m.k
      return { l, left: cx - w / 2, top: cy - h / 2, width: w, height: h }
    })
    .sort((a, b) => b.width * b.height - a.width * a.height)
}

function SpotMap({ board, cards, spots }: { board: RefObject<BoardHandle | null>; cards: readonly MapCard[]; spots: Readonly<Record<string, CamSpot>> }) {
  const cam = useStore(camStore)
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const view = cam ? board.current?.view() : undefined
  const sw = view && cam ? view.w * cam.s : 0, sh = view && cam ? view.h * cam.s : 0
  const m = view && W ? mapFit([...cards, view, ...Object.values(spots).map((p) => spotRect(p, sw, sh))], W, MAP_H, MAP_PAD) : undefined
  const go = (e: ReactPointerEvent) => {
    const r = box.current?.getBoundingClientRect()
    if (r && m) centerOn(board.current, m.x1 + (e.clientX - r.left - m.ox) / m.k, m.y1 + (e.clientY - r.top - m.oy) / m.k)
  }
  return (
    <Box
      ref={box} data-spot-map="" title="눌러서 그곳으로"
      onMouseDown={keepFocus}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        go(e)
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && go(e)}
      sx={(t) => ({ position: 'relative', height: MAP_H, m: '10px 12px 0', borderRadius: 2, overflow: 'hidden', cursor: 'pointer', touchAction: 'none', bgcolor: t.palette.action.hover, border: 1, borderColor: 'divider' })}
    >
      {m && cards.map((c) => (
        <Box
          key={c.id}
          style={{ left: m.ox + (c.x - m.x1) * m.k, top: m.oy + (c.y - m.y1) * m.k, width: c.w * m.k, height: c.h * m.k }}
          sx={(t) => ({ position: 'absolute', borderRadius: '2px', bgcolor: c.color ?? t.kind[c.kind as CardKind] ?? t.palette.primary.main, opacity: 0.7, pointerEvents: 'none' })}
        />
      ))}
      {m && view && (
        <Box
          data-spot-view=""
          style={{ left: m.ox + (view.x - m.x1) * m.k, top: m.oy + (view.y - m.y1) * m.k, width: view.w * m.k, height: view.h * m.k }}
          sx={(t) => ({ position: 'absolute', border: `1.5px solid ${t.palette.primary.main}`, bgcolor: alpha(t.palette.primary.main, 0.1), borderRadius: '2px', pointerEvents: 'none' })}
        />
      )}
      {m && spotBoxes(spots, sw, sh, m, SPOT_MIN).map((b) => (
        <ButtonBase
          key={b.l} data-spot-box={b.l} aria-label={`${b.l} 위치로 이동`}
          style={{ left: b.left, top: b.top, width: b.width, height: b.height }}
          onPointerDown={(e) => e.stopPropagation()} onMouseDown={keepFocus} onClick={() => goSpotBy(b.l)}
          sx={(t) => ({ position: 'absolute', display: 'block', border: `1.5px dashed ${t.palette.secondary.dark}`, bgcolor: alpha(t.palette.secondary.main, 0.1), borderRadius: '3px' })}
        >
          <Box
            component="span"
            sx={(t) => ({ position: 'absolute', left: -1, top: -1, minWidth: 22, height: 22, px: '5px', boxSizing: 'border-box', borderRadius: '2px 0 8px 0', bgcolor: 'secondary.main', color: 'secondary.contrastText', fontFamily: t.mono, fontSize: 13, fontWeight: 700, lineHeight: '22px', textAlign: 'center' })}
          >
            {b.l}
          </Box>
        </ButtonBase>
      ))}
    </Box>
  )
}
