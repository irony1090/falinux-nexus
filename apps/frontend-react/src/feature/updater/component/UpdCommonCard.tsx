import { Box } from '@mui/material'
import { useRef, type ChangeEvent } from 'react'
import { CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import type { AdminCardProps } from '@/feature/admin/spec'
import { createBundle, deleteBundle, deleteFile, patchBundle, useBundle, type UpdFile } from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { confirmUpd, useUpdMode, useUpdRun, useUpdUpload } from '../hook/useUpdActions'
import { NAME_PATTERN, NAME_PATTERN_MSG } from '../util/updCommon'
import { pickedItems } from '../util/updDrop'
import { buildKey, commonKey, shortSha, sizeText, textKey, timeText, updTargetOf } from '../util/updKey'
import { FileActs } from './FileActs'
import { InlineField } from './InlineField'
import { CardBox, Empty, ErrorLine, Fields, Foot, Full, Hint, Lbl, Row, RowText, Scroll, Sec, Tag, Val } from './parts'
import { usePrompt } from './UpdPrompt'
import { UpdZipMenu } from './UpdZipMenu'

// 공용 묶음 카드 — 상세 + 파일 목록(업로드·텍스트) + 쓰는 빌드. 쓰는 빌드가 있으면 삭제 불가, 잠기면 파일 수정 불가(REF-update-rules.md "삭제"·"잠금")
export function UpdCommonCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const bundle = updTargetOf(cardKey).ref!
  const desk = useAdminDesk()
  const ctx = useUpdRun()
  const { busy, message, progress, run } = ctx
  const [promptNode, prompt] = usePrompt()
  const { upload, newText } = useUpdUpload(ctx, prompt)
  const { toggleExec, editMode } = useUpdMode(bundle, ctx, prompt)

  const q = useBundle(bundle)
  const b = q.data
  useCloseOnMissing(cardKey, q.error, copy)
  const locked = !!b?.locked
  const open = (key: string) => desk.open(key, cardKey)
  const isOpen = (key: string) => desk.cards.some((c) => c.key === key)

  const pick = useRef<HTMLInputElement>(null)
  const onPickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    if (input.files?.length) await upload(bundle, pickedItems(input.files), b?.files ?? [])
    input.value = ''
  }
  const removeFile = async (f: UpdFile) => {
    if (!(await confirmUpd(`${f.path} 삭제`, ['이 묶음을 쓰는 모든 빌드에서 이 파일이 빠집니다.'], '삭제', 'error'))) return
    await run(() => deleteFile(bundle, f.path))
  }
  const newVersion = async () => {
    const v = await prompt({
      title: `${bundle.owner} 새 버전`, ok: '만들기', note: `${bundle.version}의 파일을 그대로 복사합니다. 빌드의 uses를 새 버전으로 바꿔야 쓰입니다`,
      fields: [{ key: 'version', label: '새 버전', placeholder: '예: 261104_a', pattern: NAME_PATTERN, patternMsg: NAME_PATTERN_MSG }],
    })
    if (!v) return
    await run(() => createBundle('common', bundle.owner, v.version!, '', { owner: bundle.owner, version: bundle.version }), () => open(commonKey(bundle.owner, v.version!)))
  }
  const remove = async () => {
    if (!(await confirmUpd(`${bundle.owner}@${bundle.version} 삭제`, ['서버의 파일이 지워집니다.'], '삭제', 'error'))) return
    await run(() => deleteBundle(bundle), () => desk.close(cardKey))
  }

  const note = progress ?? (b?.users.length ? `쓰는 빌드 ${b.users.length}개 · 삭제 불가 · 수정하면 이 빌드들의 내용이 바뀝니다` : '쓰는 빌드 없음')

  return (
    <AdminFrame cardKey={cardKey} title={bundle.version} sub={`공용 묶음 / ${bundle.owner}`} onClose={onClose}>
      <CardBox onPick={onPick}>
        <Scroll>
          {!b && q.isError && <Empty>공용 묶음을 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
          {b && (
            <>
              <Fields>
                <Lbl>올린 때</Lbl>
                <Val>{timeText(b.createdAt)}</Val>
                <Lbl>sha</Lbl>
                <Val mono title={b.sha}>{shortSha(b.sha)}</Val>
                <Lbl>상태</Lbl>
                <Val>
                  <Tag tone={locked ? 'primary' : 'dim'}>{locked ? '잠김' : '수정 가능'}</Tag>
                </Val>
                <Lbl>설명</Lbl>
                <InlineField label="설명" value={b.note} maxLength={500} placeholder="설명 달기" disabled={busy} onSave={(v) => run(() => patchBundle(bundle, v))} />
                {locked && (
                  <Full>
                    <Hint sx={{ px: 0, py: 0.5 }}>쓰는 빌드가 잠겨서 이 묶음도 같이 잠겼습니다. 파일과 이름은 고칠 수 없습니다.</Hint>
                  </Full>
                )}
                {message && (
                  <Full>
                    <ErrorLine>{message}</ErrorLine>
                  </Full>
                )}
              </Fields>
              <Sec>파일 {b.files.length} · {sizeText(b.files.reduce((n, f) => n + f.size, 0))}</Sec>
              {b.files.map((f) => (
                <Row
                  key={f.path}
                  data-row={f.path}
                  open={isOpen(textKey(bundle, f.path))}
                  onClick={f.text ? () => open(textKey(bundle, f.path)) : undefined}
                >
                  <RowText mono main={f.path} sub={`${sizeText(f.size)}${f.text ? '' : ' · 바이너리'}`} />
                  <FileActs bundle={bundle} file={f} disabled={busy || locked} onExec={() => void toggleExec(f)} onMode={() => void editMode(f)} onDelete={() => void removeFile(f)} />
                </Row>
              ))}
              {!b.files.length && <Empty>파일이 없습니다</Empty>}
              <Sec>사용 중인 빌드 {b.users.length}</Sec>
              {b.users.map((u) => (
                <Row key={`${u.mainKey}/${u.version}`} data-row={buildKey(u.mainKey, u.version)} open={isOpen(buildKey(u.mainKey, u.version))} onClick={() => open(buildKey(u.mainKey, u.version))}>
                  <RowText mono main={`${u.mainKey}/${u.version}`} />
                  <Tag wall tone={u.locked ? 'primary' : 'dim'}>{u.locked ? '잠김' : '수정 가능'}</Tag>
                </Row>
              ))}
              {!b.users.length && <Hint>쓰는 빌드가 없습니다(지울 수 있습니다)</Hint>}
            </>
          )}
        </Scroll>
        {b && (
          <Foot note={note}>
            <CtSeg data-act="delete" tone="danger" disabled={busy || b.users.length > 0} onClick={() => void remove()}>삭제</CtSeg>
            <CtSeg data-act="new-version" disabled={busy} onClick={() => void newVersion()}>새 버전</CtSeg>
            <UpdZipMenu bundle={bundle} />
            {!locked && <CtSeg data-act="new-text" disabled={busy} onClick={() => void newText(bundle, (p) => open(textKey(bundle, p)))}>텍스트 파일 추가</CtSeg>}
            {!locked && <CtSeg data-act="upload" tone="primary" disabled={busy} onClick={() => pick.current?.click()}>업로드</CtSeg>}
          </Foot>
        )}
        <Box component="input" type="file" multiple hidden data-upd-input="files" ref={pick} onChange={onPickFiles} />
      </CardBox>
      {promptNode}
    </AdminFrame>
  )
}
