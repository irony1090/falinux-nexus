import { Box, ButtonBase, Popover, Typography, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiRobot, mdiRobotOffOutline, mdiRobotOutline } from '@mdi/js'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type SyntheticEvent } from 'react'
import { useStore, useStoreSel } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { revealCard, runOn } from '@/feature/desk/cardActs'
import type { AgentAccess, Card } from '@/feature/desk/api/desk.api'
import { NARROW_HEAD } from '@/feature/desk/component/CardFrame'
import { LEVEL } from '@/feature/desk/kinds'
import { applyCard, deskStore } from '@/feature/desk/store/desk.store'
import { blurOtherCard } from '@/feature/desk/tapFocus'
import { getAgentLog, setAgentAccess, type AgentLogItem } from '../api/agent.api'
import { agentStateOf, agentStore, type AgentState } from '../store/agent.store'
import { focusTerm } from '../store/term.store'

// 터미널 카드 머리의 AI 표시(AM6, vault REF-agent-mcp.md): 창 버튼 묶음의 첫 단추. 주인 = 허용 값 창을 여는 단추, 남 = 상태가 있을 때만 라벨

const STATE_TEXT: Record<AgentState, string> = { read: '읽는 중', write: '입력 중', ask: '질문' }
const ACCESS_TEXT: Record<AgentAccess, string> = { block: '막기', read: '읽기', write: '읽기+쓰기' }
const ACCESS_ICON: Record<AgentAccess, string> = { block: mdiRobotOffOutline, read: mdiRobotOutline, write: mdiRobot }
const ACCESS_COLOR: Record<AgentAccess, string> = { block: 'error.main', read: 'text.secondary', write: 'primary.main' }

const headSx = (state: AgentState | '', access: AgentAccess | null) => (t: Theme) => ({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, minWidth: 32, pl: 1.5, pr: 0.75,
  font: 'inherit', fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap',
  ...(state === 'write'
    ? { bgcolor: t.palette.primary.main, color: t.palette.primary.contrastText, '&:is(button):hover': { bgcolor: alpha(t.palette.primary.main, 0.85) } }
    : state === 'ask'
      ? { bgcolor: alpha(t.palette.warning.main, 0.18), color: t.palette.warning.main, '&:is(button):hover': { bgcolor: alpha(t.palette.warning.main, 0.28) } }
      : state === 'read'
        ? { bgcolor: alpha(t.palette.text.primary, 0.13), color: t.palette.text.primary, '&:is(button):hover': { bgcolor: alpha(t.palette.text.primary, 0.2) } }
        : { color: access ? ACCESS_COLOR[access] : 'text.secondary', '&:hover': { bgcolor: 'action.selected' } }),
})

// 포털이어도 React 사건은 카드 머리로 올라감 -> 창에서 멈춤(DirMarks와 같음)
const stop = (e: SyntheticEvent) => e.stopPropagation()
const still = { onClick: stop, onPointerDown: stop, onPointerUp: stop, onMouseDown: stop, onKeyDown: stop }

export function AgentHead({ card, running }: { card: Card; running: boolean }) {
  const uid = card.processUid ?? ''
  const state = useStoreSel(agentStore, (s) => agentStateOf(s[uid], card.agentAsk))
  const access = card.level >= LEVEL.owner ? (card.agentAccess ?? null) : null
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const goTo = useRef<number | null>(null)
  if (!running || (!access && !state)) return null

  const label = state ? STATE_TEXT[state] : `다른 터미널 허용: ${ACCESS_TEXT[access!]}`
  const face = (
    <>
      <MdiIcon path={state ? mdiRobot : ACCESS_ICON[access!]} />
      {state && (
        <Box component="span" data-agent-word="" sx={{ [NARROW_HEAD]: { display: 'none' } }}>
          {STATE_TEXT[state]}
        </Box>
      )}
    </>
  )
  if (!access)
    return (
      <Box component="span" data-agent-label="" data-agent-state={state} title={label} aria-label={label} sx={headSx(state, null)}>
        {face}
      </Box>
    )

  // 순서 의존: 창이 닫히며 포커스를 이 터미널로 되돌린 뒤(exited)에 옮김 — 누른 즉시 옮기면 입력·카메라가 이 카드로 돌아옴
  const exited = () => {
    const id = goTo.current
    goTo.current = null
    if (id === null) return
    const to = deskStore.get().cards.get(id)?.processUid
    if (window.matchMedia('(pointer: coarse)').matches || !to || !focusTerm(to)) blurOtherCard(String(id))
    revealCard(id)
  }
  return (
    <>
      <ButtonBase
        data-act="agent"
        data-agent-state={state}
        data-agent-access={access}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        onPointerDown={(e) => e.preventDefault()} // 터미널 포커스(= 열린 키보드)를 지킴
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={headSx(state, access)}
      >
        {face}
      </ButtonBase>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        {...still}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { role: 'dialog', 'aria-label': '다른 터미널 허용', sx: { width: 330, maxWidth: 'calc(100% - 32px)', overflow: 'hidden', mt: 0.5, cursor: 'default' } }, transition: { onExited: exited } }}
      >
        <AgentPanel card={card} access={access} onGo={(id) => ((goTo.current = id), setAnchor(null))} />
      </Popover>
    </>
  )
}

// 시각: 오늘 = 시:분, 그 밖 = 월/일 시:분
const clock = (sec: number) => {
  const d = new Date(sec * 1000)
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return d.toDateString() === new Date().toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`
}
const logText = ({ kind, text }: AgentLogItem) => (kind === 'open' ? '이 터미널을 엶' : kind === 'read' ? '화면 읽음' : `${kind === 'write' ? '입력' : kind === 'place' ? '자리' : '보고'}: ${text}`)

// 이어진 같은 터미널의 일을 한 묶음으로(머리 줄 하나 + 그 아래 일들)
const bySender = (items: readonly AgentLogItem[]) =>
  items.reduce<AgentLogItem[][]>((out, it) => {
    const last = out[out.length - 1]
    if (last && last[0]!.fromUid === it.fromUid) last.push(it)
    else out.push([it])
    return out
  }, [])

const note = { px: 1.5, py: 1, fontSize: 13, color: 'text.secondary' } as const

// 창 내용: 열 때마다 새로 뜨므로 기록도 그때 다시 읽음
function AgentPanel({ card, access, onGo }: { card: Card; access: AgentAccess; onGo(cardId: number): void }) {
  const { cards } = useStore(deskStore)
  const { data: items, isError } = useQuery({ queryKey: ['AGENT_LOG', card.id], queryFn: () => getAgentLog(card.id), refetchOnMount: 'always' })
  const [saving, setSaving] = useState(false)
  const [openLog, setOpenLog] = useState<AgentLogItem | null>(null) // 누른 줄은 전문을 펼침(터치에는 title이 없음)
  const pick = (next: AgentAccess) => {
    if (next === access || saving) return
    setSaving(true)
    void runOn(card.id, () => setAgentAccess(card.id, next)).then((c) => {
      if (c) applyCard(c)
      setSaving(false)
    })
  }
  return (
    <Box data-agent-panel="">
      <Typography sx={{ px: 1.5, py: 1, fontSize: 13, fontWeight: 700 }}>다른 터미널이 이 카드를</Typography>
      {/* 찰떡: 양쪽 벽에 닿는 묶음이라 끝이 곧음 */}
      <CtGroup sx={{ display: 'flex', width: '100%', height: 40, borderRadius: 0, fontSize: 13 }}>
        {(Object.keys(ACCESS_TEXT) as AgentAccess[]).map((v) => (
          <CtSeg key={v} data-agent-set={v} aria-pressed={access === v} tone={access === v ? 'primary' : 'plain'} onClick={() => pick(v)} sx={{ flex: 1 }}>
            {ACCESS_TEXT[v]}
          </CtSeg>
        ))}
      </CtGroup>
      {access === 'write' && <Typography sx={note}>이 장비에서 명령을 실행하고, 카드의 자리와 크기를 바꿀 수 있게 됩니다.</Typography>}
      <Box sx={{ borderTop: 1, borderColor: 'divider', mt: access === 'write' ? 0 : 1 }}>
        <Typography sx={{ ...note, pb: 0.5 }}>최근 한 일</Typography>
        <Box sx={{ maxHeight: 240, overflowY: 'auto', pb: 1 }}>
          {!items?.length && <Typography sx={{ ...note, py: 0.5 }}>{isError ? '기록을 불러오지 못했습니다' : items ? '아직 없습니다' : '불러오는 중'}</Typography>}
          {bySender(items ?? []).map((group, i) => {
            const { fromCardId, fromTitle, fromUid } = group[0]!
            const self = fromUid === card.processUid
            const there = fromCardId !== null && cards.has(fromCardId)
            return (
              <Box key={i} data-agent-from={fromUid}>
                <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 32 }}>
                  <Typography noWrap component="span" sx={{ flex: 1, minWidth: 0, px: 1.5, fontSize: 13, fontWeight: 700 }}>
                    {self ? '이 터미널' : fromTitle || '터미널'}의 AI
                  </Typography>
                  {!self && fromCardId !== null && (
                    <CtGroup edge="r">
                      <CtSeg data-agent-go={fromCardId} tone="accent" disabled={!there} title={there ? undefined : '이 탁자에 없는 터미널입니다'} onClick={() => onGo(fromCardId)}>
                        카드로 가기
                      </CtSeg>
                    </CtGroup>
                  )}
                </Box>
                {group.map((it, j) => (
                  <ButtonBase
                    key={j}
                    data-agent-log={it.kind}
                    aria-expanded={openLog === it}
                    disabled={!it.text}
                    onClick={() => setOpenLog(openLog === it ? null : it)}
                    sx={{ display: 'flex', alignItems: 'flex-start', width: '100%', gap: 1.25, px: 1.5, font: 'inherit', fontSize: 13, lineHeight: 1.7, textAlign: 'left', userSelect: 'text', '&:hover': { bgcolor: 'action.hover' } }}
                  >
                    <Box component="time" sx={{ flex: 'none', color: 'text.secondary' }}>
                      {clock(it.at)}
                    </Box>
                    <Typography
                      noWrap={openLog !== it}
                      component="span"
                      title={openLog === it ? undefined : logText(it)}
                      sx={{ flex: 1, minWidth: 0, font: 'inherit', ...(openLog === it && { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }) }}
                    >
                      {logText(it)}
                    </Typography>
                  </ButtonBase>
                ))}
              </Box>
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}
