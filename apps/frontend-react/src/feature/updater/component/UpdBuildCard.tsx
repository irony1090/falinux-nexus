import { useState } from 'react'
import { CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import type { AdminCardProps } from '@/feature/admin/spec'
import { createBundle, deleteBundle, patchBundle, useBundle } from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { confirmUpd, useUpdRun } from '../hook/useUpdActions'
import { NAME_PATTERN, NAME_PATTERN_MSG } from '../util/updCommon'
import { buildKey, commonKey, filesKey, runKey, shortSha, sizeText, stepsKey, timeText, trialKey, updTargetOf } from '../util/updKey'
import { InlineField } from './InlineField'
import { CardBox, Empty, ErrorLine, Fields, Foot, Full, Lbl, monoSx, Scroll, Tag, Val, WallSet } from './parts'
import { UpdDeployDialog } from './UpdDeployDialog'
import { usePrompt } from './UpdPrompt'
import { UpdZipMenu } from './UpdZipMenu'

// 빌드 카드 — 상세 + 열기 줄 [Files | steps.json | 시험 | Run · Log] + 삭제·새 버전·전체 받기·배포(vault REF-update-deploy.md "화면" 순서 2~4)
export function UpdBuildCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const bundle = updTargetOf(cardKey).ref!
  const desk = useAdminDesk()
  const { busy, message, run } = useUpdRun()
  const [promptNode, prompt] = usePrompt()
  const [deploying, setDeploying] = useState(false)

  const q = useBundle(bundle)
  const b = q.data
  useCloseOnMissing(cardKey, q.error, copy)
  const open = (key: string) => desk.open(key, cardKey)

  const files = b?.files ?? []
  const common = (b?.uses ?? []).reduce((n, u) => n + u.files.length, 0)
  const total = files.reduce((n, f) => n + f.size, 0) + (b?.uses ?? []).reduce((n, u) => n + u.files.reduce((m, f) => m + f.size, 0), 0)

  const newVersion = async () => {
    const v = await prompt({
      title: `${bundle.owner}/${bundle.version} 복사해 새 버전`, ok: '만들기',
      note: '파일·steps.json·uses를 그대로 복사합니다. 잠긴 빌드도 복사할 수 있습니다',
      fields: [{ key: 'version', label: '새 버전', placeholder: '예: 261104_a', pattern: NAME_PATTERN, patternMsg: NAME_PATTERN_MSG }],
    })
    if (!v) return
    await run(() => createBundle('build', bundle.owner, v.version!, '', { owner: bundle.owner, version: bundle.version }), () => open(buildKey(bundle.owner, v.version!)))
  }
  const remove = async () => {
    const locked = b?.locked ? '잠긴 빌드입니다. ' : ''
    if (!(await confirmUpd(`${bundle.owner}/${bundle.version} 삭제`, [`${locked}서버의 파일이 지워져 다시 배포할 수 없습니다.`, '배포 이력(이름·sha)은 남고, 장비에 깔린 설치본·백업은 그대로입니다.'], '삭제', 'error'))) return
    await run(() => deleteBundle(bundle), () => desk.close(cardKey))
  }

  return (
    <AdminFrame cardKey={cardKey} title={bundle.version} sub={`장비 / ${bundle.owner}`} onClose={onClose}>
      <CardBox onPick={onPick}>
        <Scroll>
          {!b && q.isError && <Empty>빌드를 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
          {b && (
            <Fields>
              <Lbl>장비</Lbl>
              <Val>{b.owner}</Val>
              <Lbl>올린 때</Lbl>
              <Val>{timeText(b.createdAt)} · {b.createdByName || '—'}</Val>
              <Lbl>sha</Lbl>
              <Val mono title={b.sha}>{shortSha(b.sha)}</Val>
              <Lbl>상태</Lbl>
              <Val>
                {b.updatedAt !== b.createdAt && <>고침 {timeText(b.updatedAt)} </>}
                <Tag tone={b.locked ? 'primary' : 'dim'}>{b.locked ? '잠김' : '수정 가능'}</Tag>
              </Val>
              <Lbl>설명</Lbl>
              <InlineField label="설명" value={b.note} maxLength={500} placeholder="설명 달기(잠긴 뒤에도 고칠 수 있음)" disabled={busy} onSave={(v) => run(() => patchBundle(bundle, v))} />
              <Lbl>uses</Lbl>
              {b.uses.length ? (
                <WallSet>
                  {b.uses.map((u) => (
                    <CtSeg key={u.name} data-act="use-open" data-row={commonKey(u.name, u.version)} tone="accent" title={`${u.name}@${u.version} 공용 묶음 열기`} sx={monoSx} onClick={() => open(commonKey(u.name, u.version))}>
                      {u.name}@{u.version}
                    </CtSeg>
                  ))}
                </WallSet>
              ) : (
                <Val>없음</Val>
              )}
              <Lbl>파일</Lbl>
              <Val>
                공용 {common} · 메인키 {files.filter((f) => f.scope === 'main').length} · 서브키 {files.filter((f) => f.scope === 'sub').length} · {sizeText(total)}
              </Val>
              <Lbl>열기</Lbl>
              <WallSet>
                <CtSeg data-act="open-files" tone="accent" onClick={() => open(filesKey(b.owner, b.version))}>Files</CtSeg>
                <CtSeg data-act="open-steps" tone="accent" onClick={() => open(stepsKey(b.owner, b.version))}>steps.json</CtSeg>
                <CtSeg data-act="open-trial" tone="accent" title="배포 전에 단계를 하나씩 실행" onClick={() => open(trialKey(b.owner, b.version))}>시험</CtSeg>
                <CtSeg data-act="open-run" tone="accent" disabled={!b.lastDeployId} title={b.lastDeployId ? `마지막 배포 #${b.lastDeployId}` : '배포한 적이 없습니다'} onClick={() => open(runKey(b.lastDeployId))}>
                  Run · Log
                </CtSeg>
              </WallSet>
              {message && (
                <Full>
                  <ErrorLine>{message}</ErrorLine>
                </Full>
              )}
            </Fields>
          )}
        </Scroll>
        {b && (
          <Foot note={b.locked ? '잠겨 있어 파일을 고칠 수 없습니다. 복사해 새 버전을 만듭니다' : '잠그기 전에는 수정할 수 있습니다'}>
            <CtSeg data-act="delete" tone="danger" disabled={busy} onClick={() => void remove()}>삭제</CtSeg>
            <CtSeg data-act="new-version" disabled={busy} onClick={() => void newVersion()}>새 버전</CtSeg>
            <UpdZipMenu bundle={bundle} detail={b} />
            <CtSeg data-act="deploy" tone="primary" disabled={busy} onClick={() => setDeploying(true)}>배포</CtSeg>
          </Foot>
        )}
      </CardBox>
      {promptNode}
      {deploying && <UpdDeployDialog bundle={bundle} onStarted={open} onClose={() => setDeploying(false)} />}
    </AdminFrame>
  )
}
