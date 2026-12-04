import { Box } from '@mui/material'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { cancelDeployment, cancelRun, getBundle, lockBuild, rollbackDeployment, startStepRun, useDeployment, type StepDef, type StepList, type UpdRun } from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { confirmUpd, useUpdRun } from '../hook/useUpdActions'
import { useUpdLog, useUpdNow } from '../hook/useUpdLog'
import { shortSha, timeText, updTargetOf } from '../util/updKey'
import { RUN_TEXT, runText } from '../util/updRun'
import { CardBox, Empty, Fields, Foot, Hint, Lbl, Row, RowText, Scroll, Sec, stop, Tag, Val, type TagTone } from './parts'
import { ListSwitch, LogBox, RunIcon } from './runParts'

const RES: Record<string, string> = { running: '진행 중', ok: '성공', fail: '실패', cancel: '취소' }
const TONE: Record<string, TagTone> = { running: 'primary', ok: 'success', fail: 'error', cancel: 'plain' }
type StepRow = { id: string; def?: StepDef; run?: UpdRun }

// Run · Log 카드 — 배포 하나 × 인스턴스 하나(REF-update-p3.md "합의한 해석"). 단계 행 `실행`(개별 실행) · 로그(입력 받는 단계는 입력) · 되돌리기 · 잠그기
// 단계 상태 = 이 배포의 기록, 개별 실행은 아래 따로
export function UpdRunCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const deployId = updTargetOf(cardKey).deployId!
  const { busy, message, run } = useUpdRun()
  const q = useDeployment(deployId)
  const d = q.data
  useCloseOnMissing(cardKey, q.error, copy)

  // 되돌리기가 시작되면 rollback 목록으로
  const [list, setList] = useState<StepList>('deploy')
  const rollbackRunning = d?.rollbackResult === 'running'
  useEffect(() => {
    if (rollbackRunning) setList('rollback')
  }, [rollbackRunning])

  const rows = useMemo<StepRow[]>(() => {
    if (!d) return []
    const runs = d.runs.filter((r) => r.list === list)
    const defs = list === 'deploy' ? d.deploy : d.rollback
    const last = (id: string) => runs.filter((r) => r.stepId === id).at(-1)
    if (defs.length) return defs.map((def) => ({ id: def.id, def, run: last(def.id) }))
    // 빌드가 지워졌거나 steps.json에 오류 — 기록만으로
    return [...new Set(runs.map((r) => r.stepId))].map((id) => ({ id, run: last(id) }))
  }, [d, list])

  const now = useUpdNow()
  const rowSub = (row: StepRow) => [row.def ? `${row.def.kind} ${row.def.name}` : row.run?.kind, runText(now, row.run, row.def)].filter(Boolean).join(' · ')

  const running = d?.result === 'running' || d?.rollbackResult === 'running'
  const manualRunning = d?.manual.find((r) => r.result === 'running')
  const canRun = !!d?.build && !!d.online && !d.busy && !busy
  const target = d ? `${d.mainKey}#${d.subKey}` : ''

  const defOf = (r?: UpdRun) => (r && d ? (r.list === 'deploy' ? d.deploy : d.rollback).find((s) => s.id === r.stepId) : undefined)
  const allRuns = useMemo(() => (d ? [...d.runs, ...d.manual] : undefined), [d])
  const log = useUpdLog({ runs: allRuns, interactive: (r) => !!defOf(r)?.interactive, copy })
  const shownDef = defOf(log.shown)

  const runStep = (row: StepRow) =>
    d && void run(() => startStepRun(d.mainKey, d.subKey, { version: d.version, list, stepId: row.id, deployId: `d${d.id}`, ...log.size() }), (r) => log.follow(r.runId))
  const rollback = async () => {
    if (!d) return
    const names = d.rollback.filter((s) => !s.manual).map((s) => s.id).join(' -> ')
    if (!(await confirmUpd(`되돌리기 · ${target}`, [
      `이 배포(#${d.id} ${d.version})를 취소하고 배포 직전 상태로 돌아갑니다. ${d.version}으로 가는 것이 아닙니다.`,
      `rollback 목록을 순서대로 실행합니다: ${names}`,
      '특정 버전으로 가려면 되돌리기 대신 그 빌드를 다시 배포하세요.',
    ], '되돌리기'))) return
    await run(() => rollbackDeployment(d.id, log.size()), () => {
      setList('rollback')
      log.unpin()
    })
  }
  const cancel = () => {
    if (!d) return
    if (running) void run(() => cancelDeployment(d.id))
    else if (manualRunning) void run(() => cancelRun(manualRunning.id))
  }
  const locking = useRef(false)
  const lock = async () => {
    if (!d || locking.current) return
    locking.current = true
    try {
      const ref = { kind: 'build' as const, owner: d.mainKey, version: d.version }
      const uses = (await getBundle(ref).catch(() => undefined))?.uses ?? []
      if (!(await confirmUpd(`잠그기 · ${d.mainKey}/${d.version}`, [
        `지금 내용(sha ${shortSha(d.buildSha)})과 같은 내용으로 성공한 배포가 있어 잠글 수 있습니다.`,
        uses.length ? `같이 잠기는 공용 묶음: ${uses.map((u) => `${u.name}@${u.version}`).join(', ')}` : '같이 잠기는 공용 묶음은 없습니다.',
        '잠그면 이 빌드와 공용 묶음의 파일·이름을 고칠 수 없습니다. 배포는 계속할 수 있습니다.',
      ], '잠그기'))) return
      await run(() => lockBuild(ref))
    } finally {
      locking.current = false
    }
  }

  const note = (() => {
    if (!d) return ''
    if (message) return message
    if (!d.build) return '빌드가 지워져 단계 실행·되돌리기를 할 수 없습니다(기록은 남음)'
    if (!d.online) return 'updater가 접속해 있지 않습니다'
    if (running) return d.result === 'running' ? '배포 진행 중 · 개별 실행은 잠금 판정에 들어가지 않습니다' : '되돌리기 진행 중'
    if (d.rollbackBlock) return d.rollbackBlock
    if (d.buildLocked) return '잠긴 빌드입니다. 배포는 계속할 수 있습니다'
    if (!d.lockable) return d.sha !== d.buildSha ? '배포 뒤 빌드를 고쳐 지금 내용으로 성공한 기록이 없습니다' : '끝까지 성공한 배포가 있어야 잠글 수 있습니다'
    return '같은 내용으로 성공한 배포가 있어 잠글 수 있습니다'
  })()

  return (
    <AdminFrame cardKey={cardKey} title={`Run · Log #${deployId}`} sub={d ? `${d.mainKey} / ${d.version}` : undefined} onClose={onClose}>
      <CardBox onPick={onPick}>
        <Scroll>
          {!d && q.isError && <Empty>배포 기록을 찾을 수 없습니다</Empty>}
          {d && (
            <>
              <Fields>
                <Lbl>배포 id</Lbl>
                <Val mono>#{d.id}</Val>
                <Lbl>대상</Lbl>
                <Val>{target}</Val>
                <Lbl>sha</Lbl>
                <Val mono>{shortSha(d.sha)}{d.build && d.buildSha !== d.sha && <> · 지금 {shortSha(d.buildSha)}</>}</Val>
                <Lbl>시작</Lbl>
                <Val>{timeText(d.startedAt)} · {d.startedByName || '—'}</Val>
                <Lbl>결과</Lbl>
                <Val>
                  <Tag tone={TONE[d.result]}>배포 {RES[d.result]}</Tag>
                  {d.rollbackResult && (
                    <Box component="span" sx={{ ml: 0.75 }}>
                      <Tag tone={TONE[d.rollbackResult]}>되돌리기 {RES[d.rollbackResult]}</Tag>
                    </Box>
                  )}
                </Val>
              </Fields>
              {d.msg && <Box sx={{ px: 2, pb: 0.75, fontSize: 12, color: 'error.main', overflowWrap: 'anywhere' }}>{d.msg}</Box>}
              <ListSwitch value={list} onChange={setList} rollbackExtra={d.autoRollback ? ' · 자동' : undefined} />
              {rows.map((row) => (
                <Row key={row.id} data-row={row.id} open={!!row.run && row.run.id === log.selected} onClick={() => log.pick(row.run)}>
                  <RunIcon result={row.run?.result} />
                  <RowText mono main={row.id} sub={rowSub(row)} />
                  <CtGroup edge="r" size="sm" onClick={stop}>
                    <CtSeg data-act="run-step" tone="accent" disabled={!canRun || !row.def} title={row.def ? '이 단계만 실행(잠금 판정에 안 들어감)' : undefined} onClick={() => runStep(row)}>
                      실행
                    </CtSeg>
                  </CtGroup>
                </Row>
              ))}
              {!rows.length && <Hint>{list === 'rollback' ? 'rollback 목록이 없습니다' : '단계가 없습니다'}</Hint>}
              {list === 'rollback' && !!rows.length && <Hint>아래 줄의 되돌리기가 이 목록을 순서대로 실행합니다(manual 단계 빼고)</Hint>}

              <Sec sub={`${log.shown ? `· ${log.shown.list} ${log.shown.stepId} · ${RUN_TEXT[log.shown.result]}` : ''}${log.shown?.result === 'running' && shownDef?.interactive ? ' · 터미널을 누르고 입력' : ''}`}>
                로그
              </Sec>
              <LogBox boxRef={log.boxRef} />

              {!!d.manual.length && (
                <>
                  <Sec sub="· 잠금 판정에 들어가지 않습니다">시험·단독 실행 {d.manual.length}</Sec>
                  {d.manual.map((r) => (
                    <Row key={r.id} data-row={`m${r.id}`} open={r.id === log.selected} onClick={() => log.pick(r)}>
                      <RunIcon result={r.result} />
                      <RowText mono main={`${r.list} ${r.stepId}`} sub={`${timeText(r.startedAt)} · ${runText(now, r)}`} />
                    </Row>
                  ))}
                </>
              )}
            </>
          )}
        </Scroll>
        {d && (
          <Foot note={note}>
            {(running || manualRunning) && <CtSeg data-act="cancel" tone="danger" disabled={busy} onClick={cancel}>취소</CtSeg>}
            <CtSeg data-act="rollback" disabled={!canRun || running || !!d.rollbackBlock || !d.rollback.some((s) => !s.manual)} title={d.rollbackBlock || '이 배포를 취소하고 배포 직전 상태로'} onClick={() => void rollback()}>
              되돌리기
            </CtSeg>
            <CtSeg data-act="lock" tone="primary" disabled={busy || !d.lockable || d.buildLocked} onClick={() => void lock()}>
              {d.buildLocked ? '잠김' : '잠그기'}
            </CtSeg>
          </Foot>
        )}
      </CardBox>
    </AdminFrame>
  )
}
