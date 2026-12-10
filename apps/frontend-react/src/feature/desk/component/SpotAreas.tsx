import { alpha, Box, useTheme } from '@mui/material'
import { useStore } from '@/common/util/useStore'
import { camStore } from './CameraTools'
import { spotStore } from '../camSpots'
import { spotAreas } from '../spotSnap'

// 위치 영역(FL-5·FL-6): 이동 모드에서 등록한 위치를 탁자 위에 늘 흐리게 그림 — FL-Q15(위치 영역 표시): 내가 보통 어디서 일하는지 보이게.
// 보드 좌표 층(카드 아래)에 놓는다. 크기 = 등록한 순간의 화면 ÷ 등록 배율(창 크기가 바뀌어도 그대로, spotSnap.ts)
const KEEP = 'calc(1 / max(var(--board-s, 1), 0.5))' // 글자표는 화면 px 크기로(구역 이름표와 같음)

export function SpotAreas() {
  useStore(spotStore)
  const ready = !!useStore(camStore) // 보드가 뜬 뒤 다시 그림: 옛 저장값은 화면 크기를 알아야 영역이 생김
  const t = useTheme(), ink = t.palette.text.primary
  if (!ready) return null
  return (
    <>
      {spotAreas().map(({ letter: l, rect: r }) => (
        <Box key={l} data-spot-area={l} style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
          sx={{ position: 'absolute', boxSizing: 'border-box', borderRadius: 3, border: `2px dashed ${alpha(ink, 0.2)}`, bgcolor: alpha(ink, 0.015), pointerEvents: 'none' }}>
          <Box sx={{ position: 'absolute', left: 10, top: 8, transformOrigin: '0 0', transform: `scale(${KEEP})`, px: 0.9, height: 20, borderRadius: 999, bgcolor: alpha(ink, 0.08), color: alpha(ink, 0.45), font: `600 12px/20px ${t.mono}`, whiteSpace: 'nowrap' }}>
            {l}
          </Box>
        </Box>
      ))}
    </>
  )
}
