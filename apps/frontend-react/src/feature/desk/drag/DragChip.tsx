import { Box } from '@mui/material'
import { createPortal } from 'react-dom'
import { useStore } from '@/common/util/useStore'
import { MdiIcon } from '@/components/MdiIcon'
import { dragPos, dragView, type DragView } from './cellDrag'

// 끄는 동안 손가락·커서 옆 작은 표시(Vue TileDragChip.vue의 칸 표시): 아이콘·이름(외 N개) + 놓으면 일어날 일. Table에 한 번
// 칸 끌기 애니메이션 공용(폴더 칸 머무르기 테두리 차오름·넣은 칸 줄어듦·받은 칸 젤리) — @property는 sx 안에 못 둬서 전역으로
const DRAG_CSS =
  "@property --dg-dwell{syntax:'<percentage>';inherits:false;initial-value:0%}" +
  '@keyframes dg-dwell{to{--dg-dwell:100%}}@keyframes dg-land{to{opacity:0;scale:0.4}}' +
  '@keyframes dg-jelly{0%{scale:1}35%{scale:1.1}65%{scale:0.96}100%{scale:1}}' +
  '.cell-dragging,.cell-dragging *{cursor:grabbing!important}'

export function DragChip() {
  const { chip, to } = useStore(dragView)
  return (
    <>
      <style>{DRAG_CSS}</style>
      {chip && <Chip chip={chip} to={to} />}
    </>
  )
}

function Chip({ chip, to }: { chip: NonNullable<DragView['chip']>; to: string }) {
  const p = useStore(dragPos)
  return createPortal(
    <Box
      data-drag-chip=""
      aria-hidden
      style={{ left: p.x, top: p.y }} // 자리는 style로 — sx에 두면 움직일 때마다 새 CSS 클래스가 생김
      sx={(t) => ({
        position: 'fixed', zIndex: 2100, maxWidth: 240, display: 'flex', flexDirection: 'column', gap: '2px',
        p: '4px 12px 4px 8px', border: `1px solid ${t.palette.primary.main}`, borderRadius: '14px', bgcolor: 'background.paper',
        boxShadow: '0 6px 18px rgba(0,0,0,0.18)', fontSize: 13, pointerEvents: 'none',
        transform: 'translate(14px, -120%)', // 손가락에 가리지 않게 오른쪽 위로
      })}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
        <MdiIcon path={chip.icon} size={16} sx={(t) => ({ flex: 'none', color: chip.color === 'text' ? t.palette.text.secondary : t.palette[chip.color as 'warning'].main })} />
        <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {chip.name}
        </Box>
        {chip.more > 0 && (
          <Box component="span" sx={{ flex: 'none', color: 'text.secondary' }}>
            외 {chip.more}개
          </Box>
        )}
      </Box>
      {to && (
        <Box data-drag-to="" sx={{ fontSize: 12, fontWeight: 500, color: 'primary.main' }}>
          → {to}
        </Box>
      )}
    </Box>,
    document.body,
  )
}
