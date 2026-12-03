import { Box, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material'
import { mdiDotsVertical } from '@mdi/js'
import { useState, type ReactNode, type SyntheticEvent } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import { DgBtn } from './DirGrid'

// 목록 칸 메뉴(Vue NodeRowMenu.vue): ⋮ = 칸 오른쪽 위 버튼, at이 있으면 그 화면 좌표에 뜸(우클릭). head = 맨 위 정보 칸(InfoRows)
export type RowMenuItem<A extends string = string> = { act: A; icon: string; title: string; disabled?: boolean; danger?: boolean }

interface Props<A extends string> {
  items: RowMenuItem<A>[]
  onAct(act: A): void
  head?: ReactNode
  at?: [number, number] // 우클릭 자리. 있으면 ⋮ 없이 open·onClose로 다룸
  open?: boolean
  onClose?(): void
}

const stop = (e: SyntheticEvent) => e.stopPropagation()

export function RowMenu<A extends string>({ items, onAct, head, at, open: openProp, onClose }: Props<A>) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const open = at ? !!openProp : !!anchor
  const close = () => (at ? onClose?.() : setAnchor(null))
  return (
    <>
      {!at && (
        <DgBtn side="r" data-row-menu="" title="메뉴" onClick={(e) => setAnchor(e.currentTarget)} sx={anchor ? { bgcolor: 'action.selected' } : undefined}>
          <MdiIcon path={mdiDotsVertical} size={14} />
        </DgBtn>
      )}
      <Menu
        open={open}
        onClose={close}
        anchorEl={at ? undefined : anchor}
        anchorReference={at ? 'anchorPosition' : 'anchorEl'}
        anchorPosition={at ? { left: at[0], top: at[1] } : undefined}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: at ? 'left' : 'right' }}
        slotProps={{ list: { dense: true, sx: { minWidth: 180 } } }}
        onKeyDown={(e) => e.stopPropagation()}
        // 재발 방지: 포털이어도 React 사건은 칸(누르기·길게 누르기)·경로 줄(직접 입력 열기)로 올라감 -> 메뉴·바깥 덮개에서 멈춤
        onClick={stop}
        onPointerDown={stop}
        onPointerUp={stop}
        onMouseDown={stop}
        onContextMenu={(e) => (e.preventDefault(), e.stopPropagation())}
      >
        {head}
        {items.map((it) => (
          <MenuItem
            key={it.act}
            data-act={it.act}
            disabled={it.disabled}
            onClick={() => {
              close()
              onAct(it.act)
            }}
            sx={it.danger ? { color: 'error.main' } : undefined}
          >
            <ListItemIcon sx={{ color: 'inherit' }}>
              <MdiIcon path={it.icon} size={18} />
            </ListItemIcon>
            <ListItemText>{it.title}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

// 메뉴 맨 위 정보 칸(판 D′, hover 대신): 이름 + 키·값 줄
export function InfoRows({ name, rows, mono }: { name: string; rows: [string, string][]; mono?: boolean }) {
  return (
    <Box
      data-row-info=""
      sx={(t) => ({
        display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '4px 10px', maxWidth: 280, px: 2, pt: 0.75, pb: 1, mb: 0.5,
        fontSize: 11, borderBottom: `1px solid ${t.palette.divider}`,
      })}
    >
      <Box sx={{ gridColumn: '1 / -1', fontSize: 12, fontWeight: 500, overflowWrap: 'anywhere' }}>{name}</Box>
      {rows.map(([k, v]) => (
        <Box key={k} sx={{ display: 'contents' }}>
          <Box sx={{ opacity: 0.6 }}>{k}</Box>
          <Box sx={(t) => ({ overflowWrap: 'anywhere', fontFamily: mono ? t.mono : undefined })}>{v}</Box>
        </Box>
      ))}
    </Box>
  )
}
