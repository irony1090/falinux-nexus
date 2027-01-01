import { alpha, Box as Div, useTheme } from '@mui/material'
import { useStore } from '@/common/util/useStore'
import { dotAt, isHalf, type Box, type EdgeSlot } from './edgeSnap'
import { edgeLiveStore } from './edgeSnap.store'

// ES(화면 가장자리 맞춤)의 표시: 화면 맨 끝 가는 선 + 한가운데 점, 고른 칸의 미리보기. 화면 좌표 층(보드 위), 누름은 안 받음
const THIN = 4, PAD = 6, DOT = 12

// 각 변을 귀(1/4)·가운데(1/2)·귀로 나눈 선
function bars(w: number, h: number): { k: EdgeSlot; b: Box }[] {
  const cut = (len: number) => [[PAD, len / 4 - PAD * 1.5], [len / 4 + PAD / 2, len / 2 - PAD], [len * 0.75 + PAD / 2, len / 4 - PAD * 1.5]] as const
  const xs = cut(w), ys = cut(h)
  const row = (y: number, ks: readonly EdgeSlot[]) => ks.map((k, i) => ({ k, b: { x: xs[i][0], y, w: xs[i][1], h: THIN } }))
  const col = (x: number, ks: readonly EdgeSlot[]) => ks.map((k, i) => ({ k, b: { x, y: ys[i][0], w: THIN, h: ys[i][1] } }))
  return [...row(0, ['tl', 't', 'tr']), ...row(h - THIN, ['bl', 'b', 'br']), ...col(0, ['tl', 'l', 'bl']), ...col(w - THIN, ['tr', 'r', 'br'])]
}

export function EdgeMarks() {
  const e = useStore(edgeLiveStore), t = useTheme(), c = t.color.share
  if (!e) return null
  const { w, h } = e.view, hit = e.hit, d = dotAt(e.view)
  const mark = (k: EdgeSlot, b: Box, i: number, dim: number) => (
    <Div key={i} data-edge-mark={k} style={{ left: b.x, top: b.y, width: b.w, height: b.h, opacity: hit?.slot === k ? 1 : dim }} sx={{ position: 'absolute', borderRadius: 999, bgcolor: c, transition: 'opacity .12s' }} />
  )
  return (
    <Div data-edge-snap={hit?.slot ?? ''} sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', '@keyframes edge-in': { from: { opacity: 0 } }, animation: 'edge-in .15s' }}>
      {hit && (
        <Div data-edge-cell={hit.slot} style={{ left: hit.box.x, top: hit.box.y, width: hit.box.w, height: hit.box.h }}
          sx={{ position: 'absolute', boxSizing: 'border-box', borderRadius: 2, border: `2px solid ${c}`, bgcolor: alpha(c, 0.16), display: 'grid', placeItems: 'center' }}>
          <Div sx={{ px: 1.5, height: 22, borderRadius: 999, bgcolor: c, color: t.palette.getContrastText(c), font: `600 13px/22px ${t.mono}` }}>{isHalf(hit.slot) ? '1/2' : '1/4'}</Div>
        </Div>
      )}
      {bars(w, h).map(({ k, b }, i) => mark(k, b, i, 0.55))}
      {mark('c', { x: d.x - DOT / 2, y: d.y - DOT / 2, w: DOT, h: DOT }, 12, 0.35)}
    </Div>
  )
}
