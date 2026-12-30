import { alpha, Box, ButtonBase, CircularProgress, Dialog, DialogContent, DialogTitle, Typography, useMediaQuery } from '@mui/material'
import { mdiArrowExpandAll, mdiChevronDoubleDown, mdiChevronDoubleUp, mdiDockTop, mdiFitToScreenOutline, mdiKeyboardOffOutline, mdiKeyboardOutline } from '@mdi/js'
import { useEffect, useState } from 'react'
import { useStore, useStoreSel } from '@/common/util/useStore'
import { deskKeysText } from '@/feature/desk/modeKeys'
import { settingsStore } from '@/feature/settings/settings.store'
import { CtActions, CtGroup, CtSeg, type CtTone } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import type { Card } from '@/feature/desk/api/desk.api'
import { CardFrame } from '@/feature/desk/component/CardFrame'
import { LEVEL, withName, type CardTitle } from '@/feature/desk/kinds'
import { closeCard, notify } from '@/feature/desk/store/desk.store'
import { isGuest } from '@/feature/user/store/auth.store'
import type { ProcessResponse, ProcessStatus } from '../api/process.api'
import { kbModeStore, kbStore, setKbMode } from '../store/kb.store'
import { focusTerm, isRunning, kill, sendText, takeSize, termStore } from '../store/term.store'
import { keysOffStore, setKeysOff } from '../util/keysOff'
import { termBoxOf } from '../util/xtermDom'
import { AgentHead } from './AgentHead'
import { TermView } from './TermView'

// 터미널 카드(F3, vault REF-react-rework-f3.md "머리 띠·닫기"): 머리 띠 = 이름 · 경로 | 상태 칩 … [단축키 | 크기 가져오기 | X]

export type Pill = { text: string; color?: Extract<CtTone, 'success' | 'warning' | 'error'> }
const STATUS_PILL: Record<ProcessStatus, Pill> = {
  PENDING: { text: 'WAIT', color: 'warning' }, // worker 연결이 끊겨 기다리는 중(프로세스는 살아 있음)
  PROCESS: { text: 'RUN', color: 'success' },
  COMPLETED: { text: 'DONE' },
  FAILED: { text: 'FAIL', color: 'error' },
  DROPPED: { text: '내려 둠' },
}
// 종료 요청된 실행 중 process는 상태 값이 그대로라 칩만 바꾼다(KP2(상태 표현))
export const pillOf = (p?: ProcessResponse): Pill => (!p ? { text: '-' } : isRunning(p.status) && p.terminating ? { text: '종료 중', color: 'warning' } : STATUS_PILL[p.status])

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const SHELL_CMD = '{WORKER_SHELL}' // protocol.PlaceholderWorkerShell — 장비 카드 "여기서 셸"
const EDITOR_CMD = '{WORKER_EDITOR}' // protocol.PlaceholderWorkerEditor — 장비 파일 편집
// 장비 파일 실행(nodeId 없음): 이름 = 파일 이름, 경로 = 실행한 폴더
const fileLabel = (cmd: string, args: string[] = []) => (cmd === SHELL_CMD ? '셸' : cmd === EDITOR_CMD ? `편집 ${baseName(args[0] ?? '')}`.trimEnd() : baseName(cmd))

const titleOf = (card: Card, p: ProcessResponse | undefined): CardTitle => withName(card, autoOf(card, p))
const autoOf = (card: Card, p: ProcessResponse | undefined): CardTitle => {
  if (!p) return { main: '터미널', sub: card.processUid?.slice(0, 8) }
  if (p.nodeId === null) return { main: fileLabel(p.cmd, p.args), sub: p.cwd || undefined }
  // 노드 이름은 process 응답에 실려 온다(노드를 못 읽는 방문자도 같은 제목 — 시험-F3-2)
  return { main: p.nodeName || `노드 ${p.nodeId}`, sub: p.deviceKey || undefined }
}

// 모아 보기 목록의 터미널 줄 제목(카드 머리 띠와 같은 이름)
export function TermListTitle({ card }: { card: Card }) {
  const proc = useStore(termStore).procs[card.processUid ?? '']
  const t = titleOf(card, proc)
  return (
    <>
      {t.main}
      {t.sub && (
        <Box component="span" sx={{ ml: 1, color: 'text.secondary' }}>
          {t.sub}
        </Box>
      )}
    </>
  )
}

// 모아 보기 목록의 터미널 줄 끝 상태 칩(머리 띠 칩과 같은 모양) — 치운 카드도 상태 이벤트를 받아 바뀜
export function TermListPill({ card }: { card: Card }) {
  const pill = pillOf(useStore(termStore).procs[card.processUid ?? ''])
  return (
    <CtGroup data-list-pill="" size="sm" sx={{ height: 20, flex: 'none' }}>
      <CtSeg tone={pill.color ?? 'txt'}>{pill.text}</CtSeg>
    </CtGroup>
  )
}

const headBtn = { minWidth: 32, px: 0.75, color: 'text.secondary', '&:hover': { bgcolor: 'action.selected' } } as const

export function TermCard({ card, selected }: { card: Card; selected: boolean }) {
  const uid = card.processUid ?? ''
  const { procs, owners, takenBy, gone } = useStore(termStore)
  const keysOff = useStore(keysOffStore).includes(uid)
  const { moveKey, selKey, footKey } = useStore(settingsStore).value
  const deskKeys = deskKeysText({ move: moveKey, sel: selKey, foot: footKey })
  const touch = useMediaQuery('(pointer: coarse)', { noSsr: true }) // 가상 키보드가 뜨는 기기에서만 방식 버튼
  const kbMode = useStore(kbModeStore)
  const kbHere = useStoreSel(kbStore, (k) => k.open && k.termUid === uid) // 키 줄이 PgUp·PgDn을 맡음
  const proc = procs[uid]
  const title = titleOf(card, proc)
  const auto = autoOf(card, proc)
  const [ask, setAsk] = useState<'kill' | 'force' | null>(null)
  const [taking, setTaking] = useState(false)

  const canOp = card.level >= LEVEL.operate
  const running = isRunning(proc?.status)
  const terminating = running && !!proc?.terminating
  const pill = pillOf(proc)
  const canTake = proc?.status === 'PROCESS' && canOp && !owners[uid] // PENDING은 서버 메모리에 없어 가져올 수 없다

  // 종료 요청이 끝나 process가 내려가면 확인창을 닫는다
  useEffect(() => {
    if (!running) setAsk(null)
  }, [running])

  const fail = (fallback: string) => (err: { message?: string }) => notify(err?.message || fallback)
  // X: 실행 중이면 종료 확인(종료 요청 뒤엔 강제 종료·닫기). 보기 단계는 종료할 수 없어 그냥 닫는다(내 화면에서만)
  const onX = () => {
    if (running && canOp && !gone[uid]) setAsk(terminating ? 'force' : 'kill')
    else void closeCard(card.id)
  }
  const onTake = () => {
    setTaking(true)
    takeSize(uid).catch(fail('크기를 가져오지 못했습니다')).finally(() => setTaking(false))
  }
  const page = (code: 5 | 6) => sendText(uid, `\x1b[${code}~`)
  // 관찰-F3-3(주인 아닌 탭의 빈 자리): xterm이 몸통보다 작으면(주인 칸 수로 그림) 남는 자리를 눌러도 입력이 터미널로 가게
  const onBodyDown = (e: React.MouseEvent) => {
    if (gone[uid] || termBoxOf(e.target)) return
    e.preventDefault() // 기본 동작이 포커스를 몸통으로 옮기지 않게
    focusTerm(uid)
  }

  return (
    <CardFrame
      card={card}
      title={card.agentOpened ? { ...auto, sub: ['AI가 엶', auto.sub].filter(Boolean).join(' · ') } : auto} // CardFrame이 주인이 붙인 이름을 얹음
      pill={
        <CtGroup data-term-pill="" size="sm" sx={{ height: 20, mr: 0.5 }}>
          <CtSeg tone={pill.color ?? 'txt'}>{pill.text}</CtSeg>
        </CtGroup>
      }
      actions={
        <>
          <AgentHead card={card} running={running} />
          {touch && (
            // pointerdown 기본 동작을 막아 터미널 포커스(= 열린 키보드)를 지킨다
            <ButtonBase data-act="kb-mode" data-kb-mode={kbMode} title={kbMode === 'float' ? '키보드가 열리면: 띄우기 (누르면 카메라 맞춤으로)' : '키보드가 열리면: 카메라 맞춤 (누르면 띄우기로)'} onPointerDown={(e) => e.preventDefault()} onClick={() => setKbMode(kbMode === 'float' ? 'cam' : 'float')} sx={headBtn}>
              <MdiIcon path={kbMode === 'float' ? mdiDockTop : mdiFitToScreenOutline} />
            </ButtonBase>
          )}
          <ButtonBase data-act="keys" aria-pressed={keysOff} title={keysOff ? '이 카드에서 탁자 단축키 꺼짐 (누르면 켬)' : `이 카드에서 탁자 단축키 끄기${deskKeys && ` (${deskKeys}를 터미널로)`}`} onClick={() => setKeysOff(uid, !keysOff)} sx={{ ...headBtn, color: keysOff ? 'warning.main' : 'text.secondary' }}>
            <MdiIcon path={keysOff ? mdiKeyboardOffOutline : mdiKeyboardOutline} />
          </ButtonBase>
          {canTake && (
            <ButtonBase data-act="take-size" title="이 탭 크기로 맞추기" disabled={taking} onClick={onTake} sx={headBtn}>
              {taking ? <CircularProgress size={14} /> : <MdiIcon path={mdiArrowExpandAll} />}
            </ButtonBase>
          )}
        </>
      }
      closeTitle={running && canOp ? (terminating ? '강제 종료·닫기…' : '종료…') : '닫기'}
      onClose={isGuest() ? undefined : onX} // 손님은 치움도 못 함(서버 403) -> X 없음(GT1)
    >
      <Box data-board-ui="" onMouseDown={onBodyDown} sx={(t) => ({ position: 'absolute', inset: 0, bgcolor: t.color.terminal, pt: 0.5, pl: 1, userSelect: 'text' })}>
        {gone[uid] ? (
          <Box sx={{ height: '100%', display: 'grid', placeItems: 'center' }}>
            <Typography variant="caption" sx={(t) => ({ color: t.color.onTerminal })}>
              볼 수 없는 터미널입니다
            </Typography>
          </Box>
        ) : (
          <TermView uid={uid} />
        )}
        {takenBy[uid] && (
          // 찰떡: 카드 오른쪽 벽에 붙는 라벨(벽 쪽 끝 곧게)
          <CtGroup data-term-taken="" edge="r" size="sm" sx={{ position: 'absolute', top: 8, right: 0, zIndex: 1, pointerEvents: 'none' }}>
            <CtSeg sx={(t) => ({ bgcolor: t.palette.warning.main, color: t.palette.warning.contrastText })}>
              <MdiIcon path={mdiArrowExpandAll} size={13} />
              {takenBy[uid]}님이 크기를 가져갔습니다
            </CtSeg>
          </CtGroup>
        )}
        {selected && proc?.status === 'PROCESS' && canOp && !kbHere && (
          // 찰떡: 카드 오른쪽 벽에 붙는 묶음 하나. pointerdown 기본 동작을 막아 xterm 포커스를 지킨다
          <CtGroup edge="r" sx={{ position: 'absolute', right: 0, bottom: 8, zIndex: 1, opacity: 0.6, '&:hover': { opacity: 1 } }}>
            {([[5, 'pgup', 'Page Up', mdiChevronDoubleUp], [6, 'pgdn', 'Page Down', mdiChevronDoubleDown]] as const).map(([code, act, label, icon]) => (
              <CtSeg key={act} data-act={act} title={label} onPointerDown={(e) => e.preventDefault()} onClick={() => page(code)} sx={(t) => ({ color: t.color.onTerminal, bgcolor: 'rgba(255,255,255,0.14)', '&:is(button):hover': { bgcolor: 'rgba(255,255,255,0.26)' } })}>
                <MdiIcon path={icon} />
              </CtSeg>
            ))}
          </CtGroup>
        )}
      </Box>
      <Dialog open={!!ask} onClose={() => setAsk(null)} maxWidth="xs" fullWidth slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
        <DialogTitle sx={{ fontSize: 16 }}>{ask === 'force' ? '종료 요청을 보냈지만 아직 실행 중입니다' : '이 터미널을 종료할까요?'}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {ask === 'force' ? '강제 종료하면 프로그램이 저장하지 못한 내용을 잃을 수 있습니다. 닫기는 내 화면에서만 치웁니다.' : `${title.main} — 종료는 카드를 남깁니다. 종료하고 닫기는 카드를 바로 치우고, 10초 뒤에도 안 끝나면 강제 종료합니다.`}
          </Typography>
        </DialogContent>
        <CtActions>
          <CtSeg big data-act="ask-cancel" onClick={() => setAsk(null)}>
            취소
          </CtSeg>
          {ask === 'force' && (
            <CtSeg big data-act="ask-close" onClick={() => (setAsk(null), void closeCard(card.id))}>
              닫기
            </CtSeg>
          )}
          {/* 서버는 종료 요청 전의 실행 중 카드 닫기를 거절(400) -> 요청이 끝난 뒤 닫음. 안 끝나면 서버 유예 10초 뒤 강제 종료 */}
          {ask === 'kill' && (
            <CtSeg big data-act="ask-kill-close" onClick={() => (setAsk(null), void kill(uid).then(() => closeCard(card.id), fail('종료하지 못했습니다')))}>
              종료하고 닫기
            </CtSeg>
          )}
          <CtSeg big tone="danger" data-act="ask-ok" onClick={() => (kill(uid, ask === 'force').catch(fail('종료하지 못했습니다')), ask === 'force' || setAsk(null))}>
            {ask === 'force' ? '강제 종료' : '종료'}
          </CtSeg>
        </CtActions>
      </Dialog>
    </CardFrame>
  )
}

// 주인 자리 표시: 내가 치웠는데 다른 사람이 아직 보는 터미널 카드(서버-4(프로세스 카드 자리))
export function TermSeat({ card, onShow }: { card: Card; onShow(): void }) {
  return (
    <Box data-term-seat="" sx={(t) => ({ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', border: `1px dashed ${t.card.border}`, borderRadius: `${t.radii.card[0]}px`, bgcolor: alpha(t.color.surface, 0.35), textAlign: 'center' })}>
      <Box data-board-ui="">
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          내가 치운 터미널 · {card.watchers}명이 아직 봄
        </Typography>
        <CtGroup>
          <CtSeg tone="txt" data-act="seat-show" onClick={onShow}>
            다시 보기
          </CtSeg>
          <CtSeg tone="error" data-act="seat-clear" onClick={() => void closeCard(card.id, true)}>
            모두에게서 치우기
          </CtSeg>
        </CtGroup>
      </Box>
    </Box>
  )
}
