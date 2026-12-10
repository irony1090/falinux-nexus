import { alpha, Box, useTheme } from '@mui/material'
import type { RefObject } from 'react'
import type { BoardHandle } from '@/board'
import { useStore } from '@/common/util/useStore'
import { spotRect, spotScreen, spotStore } from '../camSpots'

// FL-5(위치 영역): 이동 모드에서 등록한 위치를 탁자 위에 늘 흐리게 그림 — FL-Q15(위치 영역 표시): 내가 보통 어디서 일하는지 보이게.
// 보드 좌표 층(카드 아래)에 놓는다. 크기 = 지금 화면 크기 ÷ 등록 배율(위치 판 지도의 상자와 같은 식)
const KEEP = 'calc(1 / max(var(--board-s, 1), 0.5))' // 글자표는 화면 px 크기로(구역 이름표와 같음)

export function SpotAreas({ board }: { board: RefObject<BoardHandle | null> }) {
  const { spots } = useStore(spotStore)
  const t = useTheme(), scr = spotScreen(board.current), ink = t.palette.text.primary
  if (!scr) return null
  return (
    <>
      {Object.entries(spots).map(([l, p]) => {
        const r = spotRect(p, scr.sw, scr.sh)
        return (
          <Box key={l} data-spot-area={l} style={{ left: Math.round(r.x), top: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) }}
            sx={{ position: 'absolute', boxSizing: 'border-box', borderRadius: 3, border: `2px dashed ${alpha(ink, 0.2)}`, bgcolor: alpha(ink, 0.015), pointerEvents: 'none' }}>
            <Box sx={{ position: 'absolute', left: 10, top: 8, transformOrigin: '0 0', transform: `scale(${KEEP})`, px: 0.9, height: 20, borderRadius: 999, bgcolor: alpha(ink, 0.08), color: alpha(ink, 0.45), font: `600 12px/20px ${t.mono}`, whiteSpace: 'nowrap' }}>
              {l}
            </Box>
          </Box>
        )
      })}
    </>
  )
}
