import { Box } from '@mui/material'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { invalidateUpdates, saveText, useBundle } from '../api/updater.api'
import { guardClose } from '../hook/guardClose'
import { useLiveText } from '../hook/useLiveText'
import { confirmUpd, errText, useUpdRun } from '../hook/useUpdActions'
import { isDeskKey } from '@/feature/process/util/keysOff'
import { updTargetOf } from '../util/updKey'
import { CodeArea } from './CodeArea'
import { CardBox, Empty, ErrorLine, Foot, Hint, monoSx } from './parts'

// Script 카드 — 빌드·공용 묶음의 텍스트 파일 하나 편집(Files 목록에서 연다). `.sh`는 서버가 LF로 저장
export function UpdTextCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const t = updTargetOf(cardKey)
  const bundle = t.ref!, path = t.path!
  const { busy, setBusy, message, setMessage } = useUpdRun()

  const q = useBundle(bundle)
  const b = q.data
  const meta = b?.files.find((f) => f.scope === 'main' && f.path === path)
  const locked = !!b?.locked
  const sha = meta?.sha
  const { original, text, setText, dirty, stale, load, saved } = useLiveText({ cardKey, copy }, bundle, path, sha, setMessage)

  // 처음 한 번 불러온다. 끄는 사본은 요청하지 않음
  const [missing, setMissing] = useState(false)
  const started = useRef(false)
  useEffect(() => {
    if (copy || !b || started.current) return
    started.current = true
    if (!meta) return setMissing(true)
    void load(sha)
  }, [copy, b]) // eslint-disable-line react-hooks/exhaustive-deps
  // 다른 곳에서 바뀐 뒤 고치던 것을 버리고 다시 읽기
  const reload = async () => {
    if (await confirmUpd('다시 불러오기', '고치던 내용을 버리고 저장된 내용을 불러옵니다.', '버리고 불러오기', 'error')) await load(sha)
  }

  const lines = text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0
  const eol = text.includes('\r\n') ? 'CRLF' : 'LF'

  const save = async () => {
    if (busy || locked || !dirty) return
    // .sh는 서버가 LF로 바꿔 저장하므로 화면도 같게
    const sent = text
    const kept = path.toLowerCase().endsWith('.sh') ? sent.replace(/\r\n/g, '\n') : sent
    setBusy(true)
    setMessage(undefined)
    try {
      const r = await saveText(bundle, path, sent)
      setText((now) => (now === sent ? kept : now))
      saved(kept, r.file?.sha)
      await invalidateUpdates()
    } catch (e) {
      setMessage(errText(e, '저장하지 못했습니다'))
    } finally {
      setBusy(false)
    }
  }
  const close = guardClose(dirty, '저장하지 않은 파일', `${path} — 저장하지 않고 닫으면 고친 내용이 사라집니다.`, onClose)

  const note = locked ? '잠겨 있어 고칠 수 없습니다' : stale ? '다른 곳에서 이 파일이 바뀌었습니다' : '저장하면 sha가 바뀝니다 · 잠그기 전에는 언제든 수정할 수 있습니다'

  return (
    <AdminFrame cardKey={cardKey} title={path} tip={path} sub={`${bundle.owner} / ${bundle.version}`} onClose={close}>
      <CardBox
        onPick={onPick}
        onKeyDown={(e: KeyboardEvent) => {
          if (isDeskKey(e.nativeEvent)) return // 탁자 단축키(Ctrl+Alt+화살표)는 그대로 넘김
          e.stopPropagation()
          if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyS') return
          e.preventDefault()
          void save()
        }}
      >
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', pb: 1.25 }}>
          {missing && <Empty>파일이 없습니다(지워졌거나 이름이 바뀌었습니다)</Empty>}
          {!b && q.isError && <Empty>빌드를 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
          {!missing && original !== undefined && (
            <>
              <Hint sx={{ flex: 'none', py: 1 }}>
                <Box component="span" sx={monoSx}>{eol} · {lines}줄</Box>
                {bundle.kind === 'common' && ' · 공용 묶음 — 이 묶음을 쓰는 모든 빌드에 적용됩니다'}
                {dirty && <Box component="span" data-dirty="" sx={{ color: 'warning.main' }}> · 수정됨</Box>}
              </Hint>
              <CodeArea label={path} value={text} onChange={setText} readOnly={locked} />
            </>
          )}
          {message && <ErrorLine sx={{ flex: 'none', mx: 1.25, mt: 1 }}>{message}</ErrorLine>}
        </Box>
        <Foot note={note}>
          {missing && onClose && <CtSeg data-act="close-missing" onClick={onClose}>닫기</CtSeg>}
          {!missing && stale && <CtSeg data-act="reload" disabled={busy} onClick={() => void reload()}>다시 불러오기</CtSeg>}
          {!missing && <CtSeg data-act="save" tone="primary" disabled={busy || locked || !dirty} onClick={() => void save()}>저장</CtSeg>}
        </Foot>
      </CardBox>
    </AdminFrame>
  )
}
