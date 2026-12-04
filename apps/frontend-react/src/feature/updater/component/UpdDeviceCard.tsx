import { Box, ButtonBase, TextField } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { useEffect, useState } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import type { AdminCardProps } from '@/feature/admin/spec'
import {
  createBundle, deleteInstance, deleteUpdDevice, patchInstance, patchUpdDevice, reissueUpdKey, showUpdKey, updaterConfigText, useUpdDevice, UPD_KEY_PREFIX, type Updater,
} from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { confirmUpd, useUpdRun } from '../hook/useUpdActions'
import { freshKeys } from '../store/updUi'
import { copyText, NAME_PATTERN, NAME_PATTERN_MSG } from '../util/updCommon'
import { buildKey, runKey, shortSha, timeText, updTargetOf } from '../util/updKey'
import { InlineField } from './InlineField'
import { CardBox, Dot, Empty, ErrorLine, Fields, Foot, Full, Hint, Lbl, Row, RowText, Scroll, Sec, Tag, Val, WallSet } from './parts'
import { usePrompt } from './UpdPrompt'

const ABS_PATH = /^(\/|[A-Za-z]:[\\/])/
const instSub = (i: Updater) =>
  [i.subKey, i.os && `${i.os}/${i.arch}`, `설치본 ${i.installedVersion || '없음'}`, i.installDir ? `경로 ${i.installDir}` : '경로 없음', i.online && i.version, i.deploying ? `배포 중 #${i.deploying}` : i.running && `실행 중 #${i.running}`]
    .filter(Boolean)
    .join(' · ')

// 장비 카드(메인키) — 접속 키·updater.json · 인스턴스(별칭·메모·설치 경로) · 빌드 목록(빌드마다 열기 / Run·Log) · 새 빌드
// vault REF-update-deploy.md "화면" 순서 1~2 · REF-update-p2.md 단위-2(키·권한 화면)·단위-7(인스턴스 화면)
export function UpdDeviceCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const { mainKey } = updTargetOf(cardKey)
  const desk = useAdminDesk()
  const { busy, message, run } = useUpdRun()
  const [promptNode, prompt] = usePrompt()

  const q = useUpdDevice(mainKey)
  const d = q.data
  useCloseOnMissing(cardKey, q.error, copy)

  // 키 — 다시 보기 가능, 재발급하면 옛 키는 다음 접속부터 거절(정-1(접속 인증))
  const [key, setKey] = useState<string | undefined>(() => freshKeys.get(mainKey))
  useEffect(() => {
    if (!copy) freshKeys.delete(mainKey)
  }, [copy, mainKey])
  const [copied, setCopied] = useState<'key' | 'json'>()
  const toggleKey = () => (key ? setKey(undefined) : void run(() => showUpdKey(mainKey), (r) => setKey(r.apiKey)))
  const copyIt = (what: 'key' | 'json') =>
    run(async () => {
      const k = key ?? (await showUpdKey(mainKey)).apiKey
      await copyText(what === 'key' ? k : updaterConfigText(mainKey, k))
      setCopied(what)
      setTimeout(() => setCopied(undefined), 1500)
    })
  const reissue = async () => {
    if (!(await confirmUpd(`${mainKey} 키 ${d?.hasKey ? '재발급' : '발급'}`, ['새 키를 발급합니다.', '지금 붙어 있는 updater는 그대로지만, 다시 접속할 때는 updater.json에 새 키가 있어야 합니다.'], '발급'))) return
    await run(() => reissueUpdKey(mainKey), (r) => setKey(r.apiKey))
  }

  const editInstance = async (i: Updater) => {
    const free = i.online && !i.running && !i.deploying
    const v = await prompt({
      title: `${mainKey}#${i.subKey} 설정`, ok: '저장',
      note: i.online ? (free ? '설치 경로를 바꾸면 updater가 설정 파일(updater.json)을 고쳐 씁니다. 되돌리기는 백업 때 경로로 복원합니다' : '단계·배포가 실행 중이라 설치 경로는 바꿀 수 없습니다') : 'updater가 접속해 있지 않아 설치 경로는 바꿀 수 없습니다',
      fields: [
        { key: 'label', label: '별칭', value: i.label, optional: true, placeholder: '예: 3번 라인 지그' },
        { key: 'memo', label: '메모', value: i.memo, optional: true },
        ...(free ? [{ key: 'targetDir', label: '설치 경로(TARGET_DIR)', value: i.installDir, optional: true, placeholder: '예: /opt/nexus-worker', pattern: ABS_PATH, patternMsg: '절대 경로로 적습니다' }] : []),
      ],
    })
    if (!v) return
    const body: { label: string; memo: string; targetDir?: string } = { label: v.label ?? '', memo: v.memo ?? '' }
    if (v.targetDir !== undefined && v.targetDir !== i.installDir) body.targetDir = v.targetDir
    await run(() => patchInstance(mainKey, i.subKey, body))
  }
  const removeInstance = async (i: Updater) => {
    if (!(await confirmUpd(`${i.label || i.subKey} 지우기`, ['명부에서 지웁니다. 같은 updater가 다시 접속하면 새로 생깁니다.'], '지우기', 'error'))) return
    await run(() => deleteInstance(mainKey, i.subKey))
  }

  const openBuild = (version: string) => desk.open(buildKey(mainKey, version), cardKey)
  // 새 빌드 = 빈 빌드 또는 기존 빌드 복사(잠긴 빌드는 고칠 수 없으니 복사가 주로 쓰는 길)
  const addBuild = async () => {
    const builds = d?.builds ?? []
    const v = await prompt({
      title: `${mainKey} 새 빌드`, ok: '만들기',
      note: '버전 이름은 이 장비 안에서만 겹치지 않으면 됩니다',
      fields: [
        { key: 'version', label: '버전', placeholder: '예: 261103_a', pattern: NAME_PATTERN, patternMsg: NAME_PATTERN_MSG },
        { key: 'from', label: '시작 내용', value: builds[0]?.version ?? '', items: [{ title: '빈 빌드', value: '' }, ...builds.map((b) => ({ title: `${b.version} 복사${b.locked ? ' (잠김)' : ''}`, value: b.version }))] },
      ],
    })
    if (!v) return
    const from = v.from ? { owner: mainKey, version: v.from } : undefined
    await run(() => createBundle('build', mainKey, v.version!, '', from), () => openBuild(v.version!))
  }
  const remove = async () => {
    if (!(await confirmUpd(`${mainKey} 삭제`, ['장비 루트와 접속 키를 지웁니다. 빌드가 남아 있으면 지울 수 없습니다.', '붙어 있던 updater는 끊기고 다시 접속하지 못합니다.'], '삭제', 'error'))) return
    await run(() => deleteUpdDevice(mainKey), () => desk.close(cardKey))
  }

  return (
    <AdminFrame cardKey={cardKey} title={mainKey} sub="장비" onClose={onClose}>
      <CardBox onPick={onPick}>
        <Scroll>
          {!d && q.isError && <Empty>장비를 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
          {d && (
            <>
              <Fields>
                <Lbl>메모</Lbl>
                <InlineField label="메모" value={d.memo} maxLength={200} placeholder="메모 달기" disabled={busy} onSave={(v) => run(() => patchUpdDevice(mainKey, v))} />
                <Lbl>만든 때</Lbl>
                <Val>{timeText(d.createdAt)}{d.keyIssuedAt ? ` · 키 발급 ${timeText(d.keyIssuedAt)}` : ''}</Val>
                <Lbl>접속 키</Lbl>
                {d.hasKey ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0, gap: 0.5 }}>
                    <TextField
                      size="small"
                      value={key ?? `${UPD_KEY_PREFIX}${'•'.repeat(18)}`}
                      onKeyDown={(e) => e.stopPropagation()}
                      slotProps={{
                        input: { readOnly: true, sx: (t) => ({ borderRadius: '999px 0 0 999px', fontFamily: t.mono, fontSize: 12, opacity: key ? 1 : 0.6 }) },
                        htmlInput: { 'aria-label': key ? '접속 키' : '접속 키(가림)', 'data-upd-key': key ? 'shown' : 'hidden', tabIndex: key ? 0 : -1 },
                      }}
                      sx={{ flex: 1, minWidth: 0 }}
                    />
                    <CtGroup edge="r" size="sm" sx={{ height: 32 }}>
                      <CtSeg data-act="key-toggle" disabled={busy} onClick={toggleKey}>{key ? '숨기기' : '보기'}</CtSeg>
                      <CtSeg data-act="key-copy" disabled={busy} onClick={() => void copyIt('key')}>{copied === 'key' ? '복사됨' : '복사'}</CtSeg>
                      <CtSeg data-act="key-reissue" tone="accent" disabled={busy} onClick={() => void reissue()}>재발급</CtSeg>
                    </CtGroup>
                  </Box>
                ) : (
                  <WallSet>
                    <CtSeg data-act="key-issue" tone="primary" disabled={busy} onClick={() => void reissue()}>키 발급</CtSeg>
                  </WallSet>
                )}
                {key && (
                  <Full>
                    <Box sx={(t) => ({ position: 'relative', border: `1px solid ${t.palette.divider}`, borderRadius: '10px', bgcolor: alpha(t.palette.text.primary, 0.035), overflow: 'hidden' })}>
                      <Box component="pre" data-upd-conf="" sx={(t) => ({ m: 0, px: 1.75, pt: 1.5, pb: 1.5, fontFamily: t.mono, fontSize: 12, lineHeight: 1.6, overflowX: 'auto', userSelect: 'text' })}>
                        {updaterConfigText(mainKey, key)}
                      </Box>
                      {/* 상자 오른쪽 위 모서리에 붙는 끝 블록(찰떡) — 곡선은 상자가 자른다 */}
                      <ButtonBase data-act="conf-copy" onClick={() => void copyIt('json')} sx={{ position: 'absolute', top: 0, right: 0, height: 26, pl: 1.75, pr: 1.5, borderRadius: '0 0 0 999px', bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 12, fontWeight: 500 }}>
                        {copied === 'json' ? '복사됨' : 'updater.json 복사'}
                      </ButtonBase>
                    </Box>
                  </Full>
                )}
                {message && (
                  <Full>
                    <ErrorLine>{message}</ErrorLine>
                  </Full>
                )}
              </Fields>

              <Sec sub="· OS와 CPU는 updater가 알린 값입니다">인스턴스 {d.instances.length}</Sec>
              {d.instances.map((i) => (
                <Row key={i.subKey} data-row={i.subKey}>
                  <Dot on={i.online} />
                  <RowText main={<>{i.label || i.subKey}{i.memo && <Box component="span" sx={{ fontWeight: 400, opacity: 0.75 }}> · {i.memo}</Box>}</>} sub={instSub(i)} />
                  <CtGroup edge="r" size="sm">
                    <CtSeg data-act="inst-edit" tone="accent" disabled={busy} onClick={() => void editInstance(i)}>설정</CtSeg>
                    {!i.online && <CtSeg data-act="inst-delete" tone="error" disabled={busy} onClick={() => void removeInstance(i)}>지우기</CtSeg>}
                  </CtGroup>
                </Row>
              ))}
              {!d.instances.length && <Hint>updater.json(supervisor·메인키·키·설치 경로)을 넣고 updater를 실행하면 여기에 인스턴스가 나타납니다</Hint>}

              <Sec sub="· 이름은 이 장비 안에서만 고유하면 됩니다">빌드 {d.builds.length}</Sec>
              {d.builds.map((b) => (
                <Row key={b.version} data-row={buildKey(mainKey, b.version)} open={desk.cards.some((c) => c.key === buildKey(mainKey, b.version))}>
                  <RowText
                    mono
                    main={<>{b.version} <Tag tone={b.locked ? 'primary' : 'dim'}>{b.locked ? '잠김' : '수정 가능'}</Tag></>}
                    sub={`${b.fileCount}개 파일 · sha ${shortSha(b.sha)} · ${timeText(b.updatedAt)}`}
                  />
                  <CtGroup edge="r" size="sm">
                    <CtSeg data-act="build-open" tone="accent" onClick={() => openBuild(b.version)}>열기</CtSeg>
                    <CtSeg data-act="build-run" tone="accent" disabled={!b.lastDeployId} title={b.lastDeployId ? `마지막 배포 #${b.lastDeployId}` : '배포한 적이 없습니다'} onClick={() => desk.open(runKey(b.lastDeployId), cardKey)}>
                      Run · Log
                    </CtSeg>
                  </CtGroup>
                </Row>
              ))}
              {!d.builds.length && <Empty>빌드가 없습니다. 아래 + 새 빌드로 만듭니다</Empty>}
            </>
          )}
        </Scroll>
        {d && (
          <Foot note="빌드를 열면 파일·steps.json을 고칠 수 있습니다">
            <CtSeg data-act="delete" tone="danger" disabled={busy || d.builds.length > 0} title={d.builds.length ? '빌드를 먼저 지웁니다' : undefined} onClick={() => void remove()}>
              삭제
            </CtSeg>
            <CtSeg data-act="add-build" tone="primary" disabled={busy} onClick={() => void addBuild()}>
              + 새 빌드
            </CtSeg>
          </Foot>
        )}
      </CardBox>
      {promptNode}
    </AdminFrame>
  )
}
