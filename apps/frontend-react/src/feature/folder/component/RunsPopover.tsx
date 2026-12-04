import { Box, ButtonBase, Popover, Typography } from '@mui/material'
import { useNavigate } from 'react-router'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg, type CtTone } from '@/components/Chaltteok'
import { revealCard } from '@/feature/desk/cardActs'
import { boardName, boardPath } from '@/feature/desk/component/DeskFooter'
import { boardsStore, deskStore } from '@/feature/desk/store/desk.store'
import type { RunResponse } from '@/feature/node/api/node.api'
import { isLive } from '../util/text'

const STATUS: Record<string, { text: string; tone: CtTone }> = {
  PENDING: { text: 'WAIT', tone: 'warning' },
  PROCESS: { text: 'RUN', tone: 'success' },
  COMPLETED: { text: 'DONE', tone: 'txt' },
  FAILED: { text: 'FAIL', tone: 'error' },
  DROPPED: { text: '내려 둠', tone: 'txt' },
}
const statusOf = (r: RunResponse) => (isLive(r.status) && r.terminating ? { text: '종료 중', tone: 'warning' as const } : (STATUS[r.status] ?? { text: r.status, tone: 'txt' as const }))

// 스크립트 칸의 실행 목록(Vue ScriptRunList·RunRow). 줄 = 상태·이름·위치·실행한 사람, 누르면 그 터미널 카드로. 카드 없음 = 흐리게
export function RunsPopover({ anchor, runs, onClose }: { anchor: HTMLElement; runs: readonly RunResponse[]; onClose(): void }) {
  const navigate = useNavigate()
  const { hash } = useStore(deskStore)
  const { mine, shared } = useStore(boardsStore)
  const where = (r: RunResponse) => {
    if (r.cardId === null) return '카드 없음'
    if (r.boardHash === hash) return r.hidden ? '이 탁자(치움)' : '이 탁자'
    const b = mine.find((x) => x.hash === r.boardHash) ?? shared.find((x) => x.hash === r.boardHash)
    return b ? boardName(b) : '다른 탁자'
  }
  const go = (r: RunResponse) => {
    if (r.cardId === null) return
    onClose()
    if (r.boardHash && r.boardHash !== hash) navigate(boardPath(r.boardHash))
    revealCard(r.cardId) // 다른 탁자면 그 탁자의 카드가 온 뒤에 Table이 고름
  }
  return (
    <Popover
      open
      anchorEl={anchor}
      onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { sx: { overflow: 'hidden', minWidth: 240, maxWidth: 340 } } }}
    >
      <Box data-run-list="" sx={{ maxHeight: 280, overflowY: 'auto' }}>
        {runs.map((r) => {
          const s = statusOf(r)
          return (
            <ButtonBase
              key={r.uid}
              data-run={r.uid}
              data-run-card={r.cardId ?? ''}
              disabled={r.cardId === null}
              onClick={() => go(r)}
              sx={(t) => ({
                width: '100%', display: 'flex', justifyContent: 'flex-start', gap: 1, minHeight: 36, pr: 1.5, textAlign: 'left', fontFamily: 'inherit', // button은 글꼴을 안 물려받음
                borderBottom: `1px solid ${t.palette.divider}`, '&:hover': { bgcolor: 'action.hover' }, '&.Mui-disabled': { opacity: 0.45 },
              })}
            >
              <CtGroup edge="l" size="sm" sx={{ minWidth: 56, '& > *': { flex: 1 } }}>
                <CtSeg tone={s.tone}>{s.text}</CtSeg>
              </CtGroup>
              <Typography noWrap component="span" sx={{ flex: 1, minWidth: 0, fontSize: 12 }}>
                {r.name}
                <Box component="span" sx={{ color: 'text.secondary' }}>
                  {` · ${where(r)} · ${r.startedByMe ? '나' : r.startedBy}`}
                </Box>
              </Typography>
            </ButtonBase>
          )
        })}
        {!runs.length && <Typography sx={{ px: 1.5, py: 1, fontSize: 12, color: 'text.secondary' }}>터미널이 없습니다</Typography>}
      </Box>
    </Popover>
  )
}
