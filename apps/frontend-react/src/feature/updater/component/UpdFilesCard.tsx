import { Box } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiCheck, mdiChevronRight, mdiDeleteOutline, mdiFileCogOutline, mdiFileDocumentOutline, mdiFolderOutline, mdiMinus } from '@mdi/js'
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import type { AdminCardProps } from '@/feature/admin/spec'
import { getUpdDevice, saveText, setReplace, useBundle, type Ref, type SaveError, type UpdFile } from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { useHoldSelect } from '../hook/useHoldSelect'
import { confirmUpd, useUpdMode, useUpdRemove, useUpdRun, useUpdUpload } from '../hook/useUpdActions'
import { pickedItems, readDropped, takeDropped } from '../util/updDrop'
import { commonKey, sizeText, stepsKey, textKey, updTargetOf } from '../util/updKey'
import { osSetOf, stepsExt, stepsTemplate } from '../util/updSteps'
import { buildTree, filesUnder, parentDir, treeRows, type TreeRow } from '../util/updTree'
import { FileActs } from './FileActs'
import { CardBox, dimSx, Empty, ErrorLine, Fields, Foot, Hint, Lbl, monoSx, Row, RowText, Scroll, stop, Val, WallSet } from './parts'
import { usePrompt } from './UpdPrompt'

type Scope = 'common' | 'main' | 'sub'

// Files 카드 — 범위 탭 [공용 | 메인키 | 서브키]. 메인키 = 목록·업로드·삭제·새 텍스트 파일, 텍스트 파일을 누르면 Script 카드(steps.json = steps.json 카드).
// 공용 = 읽기 전용(고치려면 공용 묶음을 연다). 서브키 = 자리만 — vault REF-update-files-tile.md
export function UpdFilesCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const bundle = updTargetOf(cardKey).ref!
  const desk = useAdminDesk()
  const ctx = useUpdRun()
  const { busy, message, progress, run } = ctx
  const [promptNode, prompt] = usePrompt()
  const { upload, newText } = useUpdUpload(ctx, prompt)
  const removeMany = useUpdRemove(ctx)
  const { toggleExec, editMode } = useUpdMode(bundle, ctx, prompt)

  const q = useBundle(bundle)
  const b = q.data
  useCloseOnMissing(cardKey, q.error, copy)

  const [scope, setScope] = useState<Scope>('main')
  const mainFiles = useMemo(() => (b?.files ?? []).filter((f) => f.scope === 'main'), [b])
  const subCount = (b?.files ?? []).filter((f) => f.scope === 'sub').length
  const commonCount = (b?.uses ?? []).reduce((n, u) => n + u.files.length, 0)
  const locked = !!b?.locked
  const isOpen = (key: string) => desk.cards.some((c) => c.key === key)
  const open = (key: string) => desk.open(key, cardKey)

  const keyOf = (f: UpdFile, r: Ref) => (r.kind === 'build' && f.path === 'steps.json' ? stepsKey(r.owner, r.version) : textKey(r, f.path))
  const openFile = (f: UpdFile) => {
    if (f.text) open(keyOf(f, bundle))
  }

  const pick = useRef<HTMLInputElement>(null)
  const pickDir = useRef<HTMLInputElement>(null)
  const onPickFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    if (input.files?.length) await upload(bundle, pickedItems(input.files), b?.files ?? [])
    input.value = ''
  }

  // 폴더 트리(결정-3(폴더 트리)) — 처음엔 모두 펼침, 접힘 상태는 카드를 닫으면 잊는다
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set<string>())
  const rows = useMemo(() => treeRows(buildTree(mainFiles), closed), [mainFiles, closed])
  const pathsOf = (r: TreeRow) => (r.kind === 'dir' ? filesUnder(r.dir) : [r.path])
  const fold = (path: string) =>
    setClosed((s) => {
      const next = new Set(s)
      if (!next.delete(path)) next.add(path)
      return next
    })

  // 선택 삭제(결정-1(선택 방식)) — 잠긴 빌드는 선택 모드에 들어가지 않는다(결정-7(잠긴 빌드))
  const sel = useHoldSelect()
  const selCount = sel.picked.size
  const { keepOnly, clear } = sel
  useEffect(() => keepOnly(mainFiles.map((f) => f.path)), [mainFiles, keepOnly])
  useEffect(() => clear(), [scope, locked, clear])
  const onRowDown = (e: PointerEvent, r: TreeRow) => {
    if (!locked) sel.onPointerDown(e, () => sel.start(pathsOf(r)))
  }
  const onRowClick = (r: TreeRow) => {
    if (sel.consumeClick()) return
    if (sel.selecting) sel.toggle(pathsOf(r))
    else if (r.kind === 'dir') fold(r.path)
    else openFile(r.file)
  }
  const removePicked = async () => {
    const paths = mainFiles.map((f) => f.path).filter((p) => sel.picked.has(p))
    if (await removeMany(bundle, paths, `${paths.length}개 파일 삭제`)) sel.clear()
  }

  // PC 탐색기 끌어 놓기(결정-5(끌어 놓기 규칙)) — 폴더 행 = 그 폴더, 파일 행 = 그 파일이 든 폴더, 빈 곳 = 루트. 메인키 탭·안 잠김·선택 모드 아님·올리는 중 아님일 때만
  const [dropDir, setDropDir] = useState<string>()
  const canDrop = scope === 'main' && !locked && !sel.selecting && !busy && !!b
  const dropping = canDrop && dropDir !== undefined
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  const dirAt = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-drop-dir]')?.dataset.dropDir : undefined) ?? ''
  // 못 받는 때도 기본 동작(브라우저가 파일을 열어 페이지를 떠남)은 막고 '안 됨' 커서만 보인다
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = canDrop ? 'copy' : 'none'
    if (canDrop) setDropDir(dirAt(e.target))
  }
  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropDir(undefined)
  }
  const onDrop = async (e: DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    setDropDir(undefined)
    if (!canDrop) return
    const dir = dirAt(e.target), taken = takeDropped(e.dataTransfer) // dataTransfer는 await 전에 다 꺼냄
    await upload(bundle, await readDropped(taken, dir), b?.files ?? [])
  }

  // 갈아치우기(결정-8(갈아치우기의 뜻)·결정-15(토글 모양)) — 켜진 폴더 = steps.json replace. 부모가 켜져 있으면 자식은 켜진 채 흐림(확인-1(토글 깊이))
  const replace = b?.replace ?? []
  const under = (p: string, d: string) => p.startsWith(`${d}/`)
  const repOf = (path: string): 'own' | 'parent' | undefined => (replace.some((d) => under(path, d)) ? 'parent' : replace.includes(path) ? 'own' : undefined)
  const setReplaceOn = async (path: string, on: boolean) => {
    if (on && !(await confirmUpd(`${path}/ 를 갈아치우기로 바꿀까요?`, [`배포 때 장비의 ${path}/ 안 기존 파일을 모두 지우고 새 파일로 채웁니다.`, '지워질 파일도 배포 전에 백업됩니다.'], '갈아치우기로 바꾸기'))) return
    // 부모를 켜면 자식 항목은 지운다(부모가 이미 비우므로)
    const next = on ? [...replace.filter((d) => !under(d, path)), path] : replace.filter((d) => d !== path)
    const hasSteps = mainFiles.some((f) => f.path === 'steps.json')
    await run(async () => {
      try {
        // steps.json이 없으면 틀부터(결정-9(저장 위치)) — 확장자는 설치본 os로
        if (!hasSteps) await saveText(bundle, 'steps.json', stepsTemplate(stepsExt(osSetOf((await getUpdDevice(bundle.owner)).instances))), true)
        await setReplace(bundle, next)
      } catch (e) {
        const err = e as SaveError
        throw err.status === 422 ? { message: 'steps.json에 오류가 있어 바꾸지 못했습니다 — steps.json 카드에서 먼저 고쳐 주세요' } : err
      }
    })
  }
  const removeDir = (r: TreeRow & { kind: 'dir' }) => removeMany(bundle, filesUnder(r.dir), `${r.path}/ 삭제`)

  const note = progress ?? (sel.selecting ? `${selCount}개 선택` : locked ? '잠겨 있어 파일을 고칠 수 없습니다' : replace.length ? `갈아치우기 ${replace.length}곳` : '깔리는 순서: 공용, 메인키, 서브키')

  return (
    <AdminFrame cardKey={cardKey} title="Files" sub={`${bundle.owner} / ${bundle.version}`} onClose={onClose}>
      <CardBox onPick={onPick}>
        <Scroll
          data-upd-drop={dropping ? dropDir : undefined}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={(e) => void onDrop(e)}
          sx={(t) => ({ position: 'relative', outline: dropping ? `2px dashed ${t.palette.primary.main}` : 'none', outlineOffset: -2 })}
        >
          {!b && q.isError && <Empty>빌드를 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
          {b && (
            <>
              <WallSet sx={{ pt: 1 }}>
                {(['common', 'main', 'sub'] as const).map((s) => (
                  <CtSeg key={s} data-tab={s} tone={scope === s ? 'primary' : 'accent'} aria-pressed={scope === s} onClick={() => setScope(s)}>
                    {s === 'common' ? `공용 ${commonCount}` : s === 'main' ? `메인키 ${mainFiles.length}` : `서브키 ${subCount}`}
                  </CtSeg>
                ))}
              </WallSet>
              <Fields>
                <Lbl>경로</Lbl>
                <Val mono>{b.owner}/{b.version}</Val>
              </Fields>
              {message && <ErrorLine sx={{ mx: 2, mb: 1 }}>{message}</ErrorLine>}

              {scope === 'main' && (
                <>
                  <Box sx={{ userSelect: 'none', WebkitTouchCallout: 'none' }}>
                    {rows.map((r) => {
                      const rep = r.kind === 'dir' ? repOf(r.path) : undefined
                      const picked = sel.selecting && sel.state(pathsOf(r)) !== 'none'
                      const target = dropping && r.kind === 'dir' && r.path === dropDir
                      return (
                        <Row
                          key={r.kind + r.path}
                          data-row={r.path}
                          data-kind={r.kind}
                          data-drop-dir={r.kind === 'dir' ? r.path : parentDir(r.path)}
                          data-picked={picked ? '' : undefined}
                          open={r.kind === 'file' && isOpen(keyOf(r.file, bundle))}
                          onPointerDown={(e) => onRowDown(e, r)}
                          onPointerMove={sel.onPointerMove}
                          onPointerUp={sel.cancelPress}
                          onPointerCancel={sel.cancelPress}
                          onContextMenu={sel.onContextMenu}
                          onClick={r.kind === 'dir' || r.file.text || sel.selecting ? () => onRowClick(r) : undefined}
                          sx={[
                            { gap: 0.75, pl: `${10 + r.depth * 16}px` },
                            !!rep && ((t) => ({ bgcolor: alpha(t.palette.warning.main, 0.08) })),
                            picked && ((t) => ({ bgcolor: alpha(t.palette.primary.main, 0.1) })),
                            target && ((t) => ({ bgcolor: alpha(t.palette.primary.main, 0.18), boxShadow: `inset 0 0 0 2px ${t.palette.primary.main}` })),
                          ]}
                        >
                          {sel.selecting && <CheckDot state={sel.state(pathsOf(r))} />}
                          {r.kind === 'dir' ? (
                            <>
                              <MdiIcon path={mdiChevronRight} size={18} sx={{ opacity: 0.6, transform: closed.has(r.path) ? 'none' : 'rotate(90deg)', transition: 'transform .12s' }} />
                              <MdiIcon path={mdiFolderOutline} size={18} sx={{ color: 'primary.main' }} />
                              <RowText mono main={`${r.name}/`} sub={`${r.dir.count}개 파일${rep === 'own' ? ` · 배포 때 장비의 ${r.path}/ 를 비우고 채움` : rep ? ' · 상위 폴더 갈아치우기를 따름' : ''}`} />
                              {target ? (
                                <Box component="span" sx={{ flex: 'none', pr: 1.25, fontSize: 12, color: 'primary.main', whiteSpace: 'nowrap' }}>여기에 놓기</Box>
                              ) : (
                                !sel.selecting && (
                                  <CtGroup edge="r" size="sm" onClick={stop}>
                                    <CtSeg data-act="merge" tone={rep ? 'plain' : 'txt'} sx={rep ? dimSx : undefined} aria-pressed={!rep} title="합치기 — 배포 때 겹치는 파일만 바꾸고 나머지는 둠" disabled={busy || locked || rep === 'parent'} onClick={() => rep === 'own' && void setReplaceOn(r.path, false)}>
                                      합치기
                                    </CtSeg>
                                    <CtSeg data-act="replace" tone={rep ? 'warning' : 'plain'} sx={rep ? undefined : dimSx} aria-pressed={!!rep} title="갈아치우기 — 배포 때 장비의 이 폴더를 비우고 채움" disabled={busy || locked || rep === 'parent'} onClick={() => !rep && void setReplaceOn(r.path, true)}>
                                      갈아치우기
                                    </CtSeg>
                                    <CtSeg data-act="delete-dir" tone="error" title="폴더 삭제(안의 파일 전부)" aria-label="폴더 삭제" disabled={busy || locked} onClick={() => void removeDir(r)}>
                                      <MdiIcon path={mdiDeleteOutline} size={15} />
                                    </CtSeg>
                                  </CtGroup>
                                )
                              )}
                            </>
                          ) : (
                            <>
                              <Box component="span" sx={{ flex: 'none', width: 18 }} />
                              <MdiIcon path={r.file.text ? mdiFileDocumentOutline : mdiFileCogOutline} size={18} sx={{ opacity: 0.7 }} />
                              <RowText mono title={r.path} main={r.name} sub={`${sizeText(r.file.size)}${r.file.text ? '' : ' · 바이너리'}`} />
                              {!sel.selecting && (
                                <FileActs
                                  bundle={bundle}
                                  file={r.file}
                                  disabled={busy || locked}
                                  onExec={() => void toggleExec(r.file)}
                                  onMode={() => void editMode(r.file)}
                                  onDelete={() => void removeMany(bundle, [r.path], `${r.path} 삭제`)}
                                />
                              )}
                            </>
                          )}
                        </Row>
                      )
                    })}
                  </Box>
                  {!mainFiles.length && <Empty>파일이 없습니다. 아래에서 올리거나 텍스트 파일을 만듭니다</Empty>}
                </>
              )}

              {scope === 'common' && (
                <>
                  <Hint>읽기 전용입니다. 여러 빌드가 함께 쓰는 파일이라, 고치려면 공용 묶음을 엽니다.</Hint>
                  {b.uses.map((u) => (
                    <Box key={u.name}>
                      <Row data-row={commonKey(u.name, u.version)}>
                        <RowText mono main={`${u.name}@${u.version}`} sub={`${u.files.length}개 파일${u.locked ? ' · 잠김' : ''}`} />
                        <CtGroup edge="r" size="sm">
                          <CtSeg data-act="use-open" tone="accent" onClick={() => open(commonKey(u.name, u.version))}>공용 묶음 열기</CtSeg>
                        </CtGroup>
                      </Row>
                      {u.files.map((f) => (
                        <Row key={f.path} sx={{ pl: '34px', minHeight: 34 }}>
                          <RowText mono main={f.path} sub={`${u.name} · ${sizeText(f.size)} · ${f.mode.toString(8).padStart(3, '0')}`} />
                        </Row>
                      ))}
                    </Box>
                  ))}
                  {!b.uses.length && <Empty>steps.json의 uses에 공용 묶음이 없습니다</Empty>}
                </>
              )}

              {scope === 'sub' && (
                <Empty>
                  서브키 탭은 한 인스턴스에만 줄 파일을 두는 자리입니다.
                  <br />
                  이번 범위에서는 자리만 있습니다.
                </Empty>
              )}
            </>
          )}
          {dropping && (
            <Box sx={{ position: 'sticky', bottom: 8, mx: 1.5, my: 1, px: 1.25, py: 0.75, borderRadius: '6px', bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 12, pointerEvents: 'none' }}>
              놓으면 <Box component="span" sx={monoSx}>{dropDir ? `${dropDir}/` : '맨 위(루트)'}</Box> 안으로 올라갑니다(폴더 이름 유지)
            </Box>
          )}
        </Scroll>
        {b && (
          <Foot note={note}>
            {scope === 'main' && sel.selecting && (
              <>
                <CtSeg data-act="pick-all" disabled={busy} onClick={() => sel.toggle(mainFiles.map((f) => f.path))}>
                  {selCount === mainFiles.length ? '전체 해제' : '전체 선택'}
                </CtSeg>
                <CtSeg data-act="cancel-select" disabled={busy} onClick={sel.clear}>취소</CtSeg>
                <CtSeg data-act="delete-picked" tone="danger" disabled={busy || !selCount} onClick={() => void removePicked()}>삭제 {selCount}</CtSeg>
              </>
            )}
            {scope === 'main' && !sel.selecting && (
              <>
                <CtSeg data-act="new-text" disabled={busy || locked} onClick={() => void newText(bundle, (p) => open(textKey(bundle, p)))}>텍스트 파일 추가</CtSeg>
                <CtSeg data-act="upload-dir" disabled={busy || locked} onClick={() => pickDir.current?.click()}>폴더 업로드</CtSeg>
                <CtSeg data-act="upload" tone="primary" disabled={busy || locked} onClick={() => pick.current?.click()}>업로드</CtSeg>
              </>
            )}
          </Foot>
        )}
        <Box component="input" type="file" multiple hidden data-upd-input="files" ref={pick} onChange={onPickFiles} />
        <Box component="input" type="file" hidden data-upd-input="dir" ref={pickDir} onChange={onPickFiles} {...{ webkitdirectory: '' }} />
      </CardBox>
      {promptNode}
    </AdminFrame>
  )
}

function CheckDot({ state }: { state: 'none' | 'some' | 'all' }) {
  const on = state !== 'none'
  return (
    <Box
      component="span"
      data-check={state}
      sx={(t) => ({
        flex: 'none', display: 'grid', placeItems: 'center', width: 18, height: 18, mr: 0.25, borderRadius: '50%',
        border: `1.5px solid ${on ? t.palette.primary.main : t.palette.text.disabled}`, bgcolor: on ? t.palette.primary.main : 'transparent', color: on ? t.palette.primary.contrastText : 'transparent',
      })}
    >
      <MdiIcon path={state === 'some' ? mdiMinus : mdiCheck} size={12} />
    </Box>
  )
}
