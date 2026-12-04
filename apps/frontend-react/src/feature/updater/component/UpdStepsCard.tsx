import { Box, ButtonBase } from '@mui/material'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { checkSteps, invalidateUpdates, saveText, useBundle, useUpdDevice, type CodeIssue, type SaveError } from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { guardClose } from '../hook/guardClose'
import { useLiveText } from '../hook/useLiveText'
import { confirmUpd, errText, useUpdRun } from '../hook/useUpdActions'
import { isDeskKey } from '@/feature/process/util/keysOff'
import { updTargetOf } from '../util/updKey'
import { osSetOf, stepsExt, stepsTemplate } from '../util/updSteps'
import { CodeArea, type CodeAreaHandle } from './CodeArea'
import { CardBox, Empty, ErrorLine, Foot, Hint } from './parts'

// steps.json 카드 — 원문 편집 + 서버 검증(줄 단위 오류, 오류가 있으면 서버가 저장 거절). vault REF-update-deploy.md "steps.json"
export function UpdStepsCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const bundle = updTargetOf(cardKey).ref!
  const { busy, setBusy, message, setMessage, run } = useUpdRun()

  const q = useBundle(bundle)
  const b = q.data
  useCloseOnMissing(cardKey, q.error, copy)
  const sha = b?.files.find((f) => f.scope === 'main' && f.path === 'steps.json')?.sha
  const exists = !!sha
  const locked = !!b?.locked

  // 틀 확장자 = 같은 메인키 설치본 os. windows만 = .ps1, 섞임·없음 = .sh
  const dq = useUpdDevice(bundle.owner, bundle.kind === 'build')
  const osSet = osSetOf(dq.data?.instances)
  const mixedOs = osSet.has('windows') && osSet.size > 1
  const osReady = bundle.kind !== 'build' || !dq.isPending

  const [issues, setIssues] = useState<CodeIssue[]>([])
  const [checked, setChecked] = useState(false)
  const { original, text, setText, dirty, stale, load, init, saved } = useLiveText({ cardKey, copy }, bundle, 'steps.json', sha, setMessage, () => {
    setIssues([])
    setChecked(false)
  })
  const editor = useRef<CodeAreaHandle>(null)

  // 처음 한 번 불러온다(없으면 틀). 틀은 설치본 os를 받은 뒤 채워야 확장자가 맞다. 끄는 사본은 요청하지 않음
  const started = useRef(false)
  useEffect(() => {
    if (copy || !b || started.current) return
    if (!exists) {
      if (!osReady) return
      started.current = true
      init(stepsTemplate(stepsExt(osSet)))
      return
    }
    started.current = true
    void load(sha)
  }, [copy, b, osReady]) // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (v: string) => {
    setText(v)
    setChecked(false)
  }
  // 다른 곳에서 바뀐 뒤 고치던 것을 버리고 다시 읽기
  const reload = async () => {
    if (await confirmUpd('다시 불러오기', '고치던 내용을 버리고 저장된 내용을 불러옵니다.', '버리고 불러오기', 'error')) await load(sha)
  }
  const check = () => void run(() => checkSteps(bundle, text), (r) => {
    setIssues(r.issues)
    setChecked(true)
  })
  const save = async () => {
    if (busy || locked || original === undefined || (!dirty && exists)) return
    const content = text
    setBusy(true)
    setMessage(undefined)
    try {
      const r = await saveText(bundle, 'steps.json', content)
      setIssues(r.issues)
      saved(content, r.file?.sha)
      setChecked(true)
      await invalidateUpdates()
    } catch (e) {
      const err = e as SaveError
      if (err.issues) {
        setIssues(err.issues)
        setChecked(true)
      }
      setMessage(errText(err, '저장하지 못했습니다'))
    } finally {
      setBusy(false)
    }
  }
  const close = guardClose(dirty, '저장하지 않은 steps.json', '저장하지 않고 닫으면 고친 내용이 사라집니다.', onClose)

  const onKey = (e: KeyboardEvent) => {
    if (isDeskKey(e.nativeEvent)) return // 탁자 단축키(Ctrl+Alt+화살표)는 그대로 넘김
    e.stopPropagation()
    if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyS') return
    e.preventDefault()
    void save()
  }
  const errors = issues.filter((i) => i.level === 'error').length
  const note = locked ? '잠겨 있어 고칠 수 없습니다' : stale ? '다른 곳에서 steps.json이 바뀌었습니다' : checked ? `오류 ${errors}건 · 경고 ${issues.length - errors}건` : 'Ctrl+S 저장 · 오류가 있으면 저장되지 않습니다'

  return (
    <AdminFrame cardKey={cardKey} title="steps.json" sub={`${bundle.owner} / ${bundle.version}`} onClose={close}>
      <CardBox onPick={onPick} onKeyDown={onKey}>
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', pb: 1.25 }}>
          {!b && q.isError && <Empty>빌드를 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
          {original !== undefined && (
            <>
              <Hint sx={{ flex: 'none', py: 1 }}>
                {exists ? '원문 편집 · 시각 편집은 다음 단계' : '아직 steps.json이 없습니다. 틀을 고쳐 저장하면 만들어집니다'}
                {!exists && mixedOs && <Box component="span" sx={{ color: 'warning.main' }}> · Linux·Windows 설치본이 섞여 있음(.sh 틀)</Box>}
                {dirty && <Box component="span" data-dirty="" sx={{ color: 'warning.main' }}> · 수정됨</Box>}
              </Hint>
              <CodeArea ref={editor} label="steps.json" value={text} onChange={edit} readOnly={locked} />
              {issues.length > 0 && (
                <Box data-upd-issues="" data-board-scroll="" sx={{ flex: 'none', maxHeight: '30%', overflowY: 'auto', mx: 1.25, mt: 1 }}>
                  {issues.map((i, n) => (
                    <ButtonBase
                      key={n}
                      data-issue={i.level}
                      onClick={() => editor.current?.goto(i.line, i.col)}
                      sx={{ display: 'block', width: '100%', px: 1.25, py: 0.5, borderRadius: '8px', textAlign: 'left', fontSize: 12, '&:hover': { bgcolor: 'action.hover' } }}
                    >
                      <Box component="b" sx={{ color: i.level === 'error' ? 'error.main' : 'warning.main' }}>{i.line}행</Box> {i.msg}
                    </ButtonBase>
                  ))}
                </Box>
              )}
              {message && <ErrorLine sx={{ flex: 'none', mx: 1.25, mt: 1 }}>{message}</ErrorLine>}
            </>
          )}
          {original === undefined && message && <ErrorLine sx={{ m: 1.25 }}>{message}</ErrorLine>}
        </Box>
        {original !== undefined && (
          <Foot note={note}>
            {stale && <CtSeg data-act="reload" disabled={busy} onClick={() => void reload()}>다시 불러오기</CtSeg>}
            <CtSeg data-act="check" disabled={busy} onClick={check}>검증</CtSeg>
            <CtSeg data-act="save" tone="primary" disabled={busy || locked || (!dirty && exists)} onClick={() => void save()}>저장</CtSeg>
          </Foot>
        )}
      </CardBox>
    </AdminFrame>
  )
}
