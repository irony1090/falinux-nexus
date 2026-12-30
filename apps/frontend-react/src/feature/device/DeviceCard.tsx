import { Box, ButtonBase, ListItemIcon, ListItemText, Menu, MenuItem, Typography } from '@mui/material'
import {
  mdiArrowTopRight, mdiCheckboxBlankOutline, mdiCheckboxMarkedOutline, mdiConsoleNetworkOutline, mdiDotsVertical, mdiDownload, mdiHarddisk, mdiPencilOutline, mdiPlayBoxMultipleOutline,
} from '@mdi/js'
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react'
import { alertDialog } from '@/common/dialog/dialog'
import { tabReady } from '@/common/util/tabId.util'
import { useStore, useStoreSel } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { busyStore, EDITOR_CMD, execFile, execFilePreset, goIn, openFrom, runOn, SHELL_CMD } from '@/feature/desk/cardActs'
import { folderIdOf } from '@/feature/desk/api/desk.api'
import type { CardBodyProps } from '@/feature/desk/cardBody'
import { CardFrame } from '@/feature/desk/component/CardFrame'
import { CardNav, CardScroll, Crumb, CrumbSep, PathBar } from '@/feature/desk/component/dir/CardBody'
import { RowMenu, type RowMenuItem } from '@/feature/desk/component/dir/RowMenu'
import { useDirKeys } from '@/feature/desk/component/dir/useDirKeys'
import { useItemPress } from '@/feature/desk/component/dir/useItemPress'
import { dragView, useCellDrag, useDropTarget, type NewCard } from '@/feature/desk/drag/cellDrag'
import { LEVEL } from '@/feature/desk/kinds'
import { probeWorkerFile, suggestWorkerDir, type DirEntry } from '@/feature/worker/api/worker.api'
import { isGuest } from '@/feature/user/store/auth.store'
import { useWorkerDir } from '@/feature/worker/hook/useWorkerDir'
import { instanceOnline, useWorkerRoster } from '@/feature/worker/store/roster'
import { byCard, copyTo, download, setSpot, transfersStore, upload, type DeviceSpot } from '@/feature/worker/store/transfers'
import { viewIcon, viewKindOf } from '@/feature/worker/util/fileKind'
import { entryIcon, isDirLike, isFileLike, linkDest, parentPathOf } from '@/feature/worker/util/workerDir'
import { DeviceTools } from './DeviceTools'
import { DirMarks } from './DirMarks'
import { EntryGrid, EntryHead, type EntryAct } from './EntryGrid'
import { downloadable, openAs, viewPath } from './entryText'
import { NewFileDialog } from './NewFileDialog'
import { isWinPath, sepAfter, sepEnd, splitPath, submitPath } from './pathText'
import { CardTransfers } from '@/feature/worker/component/CardTransfers'
import { UnregisteredDialog } from './UnregisteredDialog'

// 장비 디렉토리 카드(Vue DeviceTileBody.vue·DeviceTile.vue를 옮김, REF-react-rework-f4.md "범위"의 장비 줄).
// 단계: 보기 = 목록만 / 조작 = 이동·실행·편집·내려받기·새 카드·보내기 / 편집 = 올리기·받기. 서버가 최종 판정

const LOAD_MORE_PX = 300 // 바닥까지 이만큼 남으면 다음 페이지
const SUGGEST_MAX = 50

export function DeviceCard({ card, selected: cardSelected, copy, onClose }: CardBodyProps) {
  const { instance, level } = card
  const folderId = folderIdOf(card)
  const { entries, cur, crumbs, parent, total, loading, error, reload, loadMore } = useWorkerDir(instance, folderId, card.path ?? '')

  const { devices, loaded } = useWorkerRoster()
  const online = !!instance && instanceOnline(devices, instance)
  const ready = useStore(tabReady)
  const busy = useSyncExternalStore(busyStore.subscribe, () => busyStore.get().has(card.id))

  const guest = isGuest() // 손님은 북마크 없음(서버도 회원만)
  const canNav = level >= LEVEL.operate
  const canOpenCard = level >= LEVEL.operate
  const canRun = online && ready && !busy && level >= LEVEL.operate
  // 지금 보는 폴더 = 올리기·내려받기·장비 사이 전송의 출발·도착. 드라이브 목록("")·읽기 실패·끊김이면 없음
  const here: DeviceSpot | undefined = online && cur && !error && instance ? { cardId: card.id, instance, folderId, dir: cur } : undefined
  const canDownload = !!here && level >= LEVEL.operate
  const canUpload = !!here && level >= LEVEL.edit
  const canShell = canRun && !!cur && !error

  // 다시 접속하면 오류였던 목록을 다시 읽음
  const errorRef = useRef(error)
  errorRef.current = error
  const wasOnline = useRef<boolean | null>(null)
  useEffect(() => {
    if (!loaded) return
    if (online && wasOnline.current === false && errorRef.current) void reload()
    wasOnline.current = online
  }, [online, loaded, reload])

  // 이 폴더로 올린·받은 전송이 끝나면(어느 탭에서든) 다시 읽음. 마운트 전에 끝난 것은 무시
  const lastDone = useSyncExternalStore(transfersStore.subscribe, () => transfersStore.get().lastDone)
  const seenDone = useRef(lastDone)
  useEffect(() => {
    if (lastDone === seenDone.current) return
    seenDone.current = lastDone
    if (lastDone && lastDone.instanceKey === instance && lastDone.dir === cur) void reload()
  }, [lastDone, instance, cur, reload])

  // 받을 곳 등록(올릴 수 있을 때만), 카드가 없어지면 지움
  const spotDir = canUpload ? cur : null
  useEffect(() => {
    if (!spotDir || !instance) return
    setSpot(card.id, { cardId: card.id, instance, folderId, dir: spotDir })
    return () => setSpot(card.id, undefined)
  }, [card.id, instance, folderId, spotDir])

  // ===== 선택 =====
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set<string>())
  const selEntries = entries.filter((e) => checked.has(e.path))
  const selecting = selEntries.length > 0
  const toggle = (e: DirEntry) =>
    setChecked((s) => {
      const next = new Set(s)
      if (!next.delete(e.path)) next.add(e.path)
      return next
    })
  const clearSel = () => setChecked(new Set<string>())

  // ===== 열기 =====
  const go = (path: string) => void goIn(card, { path })
  const runFile = (e: DirEntry) => void execFile(card, e.path, parentPathOf(e.path))
  const editFile = (path: string) => void execFile(card, EDITOR_CMD, parentPathOf(path), [path])
  // 이미지·영상 = 보기 카드(같은 파일 카드가 있으면 그리로 — F4-Q3(같은 파일 카드))
  const viewEntry = (e: DirEntry) => {
    const path = viewPath(e)
    if (!canOpenCard || !path || !instance) return
    void openFrom(card, { kind: viewKindOf(path)!, nodeId: card.nodeId ?? undefined, instance, path })
  }
  // 그 밖 파일: 앞 8KB에 NUL이 없으면 편집기, 있으면 안내
  const openOther = async (e: DirEntry) => {
    if (!instance) return
    const r = await runOn(card.id, () => probeWorkerFile(instance, folderId, e.path))
    if (!r) return
    if (!r.binary) editFile(e.path)
    else void alertDialog([`바이너리 파일입니다: ${e.name}`, '편집하려면 칸 메뉴의 "편집"을 쓰세요.'], { tone: 'warning' })
  }

  const openEntry = (e: DirEntry) => {
    switch (openAs(e)) {
      case 'enter':
        if (canNav) go(e.path)
        break
      case 'run':
        if (canRun) runFile(e)
        break
      case 'view':
        viewEntry(e)
        break
      case 'probe':
        if (canRun) void openOther(e)
    }
  }
  const press = useItemPress<DirEntry, string>({
    hold: false, // 터치 길게 누르기 = 끌기가 맡음(안 움직이고 떼면 체크, 칸끌기-A)
    key: (e) => e.path,
    selecting: () => selecting,
    check: toggle,
    open: openEntry,
  })

  const scroll = useRef<HTMLDivElement>(null)
  useDirKeys<DirEntry, string>({
    on: cardSelected && !copy,
    card,
    root: () => scroll.current,
    items: entries,
    key: (e) => e.path,
    focused: press.focused,
    setFocused: press.setFocused,
    open: openEntry,
    check: selecting ? toggle : undefined,
    up: canNav && parent !== null ? () => go(parent) : undefined,
    more: () => void loadMore(),
  })
  // ===== 끌기(F4-5c(장비 칸 끌기)·F4-5d(끌어서 새 카드)) — 끌기-Q1 = 폴더와 같은 포인터 끌기(터치 지원) =====
  // 다른 장비 카드에 놓기 = 그 폴더로 보내기(파일만), 빈 곳 = 하나면 새 카드(디렉토리 = 장비 카드, 이미지·영상 = 보기 카드)
  const newCardOf = (items: DirEntry[]): NewCard | null => {
    const e = items.length === 1 ? items[0]! : null
    if (!e || !canOpenCard || !instance) return null
    if (isDirLike(e)) return { kind: 'device', nodeId: card.nodeId ?? undefined, instance, path: e.path }
    const vp = viewPath(e)
    const k = vp ? viewKindOf(vp) : null
    return vp && k ? { kind: k, nodeId: card.nodeId ?? undefined, instance, path: vp } : null
  }
  const [moving, setMoving] = useState<ReadonlySet<string>>()
  const cellDrag = useCellDrag<DirEntry>({
    card,
    root: () => scroll.current,
    group: (e) => (checked.has(e.path) ? selEntries : [e]),
    chip: (items) => ({ icon: entryIcon(items[0]!), color: isDirLike(items[0]!) ? 'warning' : 'text', name: items[0]!.name }),
    payload: (items) => ({ type: 'entries', src: here!, entries: items }),
    newCard: newCardOf,
    check: toggle,
    begin: (items) => setMoving(new Set(items.map((e) => e.path))),
    end: () => setMoving(undefined),
  })
  const dirName = (cur ?? '').split(/[\\/]/).filter(Boolean).pop() || cur || ''
  useDropTarget({
    cardId: card.id,
    el: () => scroll.current,
    judge: (p) => {
      if (p.type !== 'entries' || !here || !canUpload) return null // 끌기-Q3(섞인 놓기) = 막음
      if (p.src.instance === here.instance && p.src.dir === here.dir) return null // 같은 장비의 같은 폴더
      if (!p.entries.some(isFileLike)) return null
      const dst = here
      return { cardId: card.id, key: 'card', label: `${dirName}(으)로 보내기`, run: () => copyTo(p.src, p.entries, dst) }
    },
  })
  const dragInto = useStoreSel(dragView, (v) => v.into?.cardId === card.id)

  // ===== 내려받기·보내기·올리기 =====
  // 선택된 칸이면 선택 전부, 아니면 그 칸 하나
  const downloadList = (e: DirEntry) => (checked.has(e.path) ? selEntries : [e])
  const downloadEntries = (list: DirEntry[]) => {
    if (canDownload && here) void download(here, list)
  }
  const onDownloadFrom = (e: DirEntry) => {
    const list = downloadList(e)
    downloadEntries(list)
    if (list.length > 1 || checked.has(e.path)) clearSel()
  }
  const onSend = (dst: DeviceSpot) => {
    if (!here) return
    void copyTo(here, selEntries, dst)
    clearSel()
  }

  const fileInput = useRef<HTMLInputElement>(null)
  const send = (files: File[]) => {
    if (canUpload && here) void upload(here, files)
  }

  // OS 파일 끌어 놓기 — 파일만(Q26(폴더째 올리기) = 나중에)
  const [dropping, setDropping] = useState(false)
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault() // 못 올리는 카드에 놓아도 브라우저가 그 파일을 열지 않게
    e.dataTransfer.dropEffect = canUpload ? 'copy' : 'none'
    if (canUpload) setDropping(true)
  }
  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false)
  }
  const onDrop = async (e: DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    setDropping(false)
    if (!canUpload) return
    const files: File[] = [], dirs: string[] = []
    // dataTransfer는 이 이벤트 안에서만 읽을 수 있음(await 앞에서 다 꺼냄)
    for (const item of Array.from(e.dataTransfer.items)) {
      const f = item.getAsFile()
      if (!f) continue
      if (item.webkitGetAsEntry?.()?.isDirectory) dirs.push(f.name)
      else files.push(f)
    }
    // 알림을 닫은 뒤 올림 — 창은 한 번에 하나라 겹침 확인 창이 이 안내를 덮음
    if (dirs.length) await alertDialog(`폴더는 아직 올릴 수 없습니다(파일만): ${dirs.join(', ')}`, { tone: 'warning' })
    send(files)
  }

  // ===== 칸 메뉴(⋮·우클릭) =====
  const menuItems = (e: DirEntry): RowMenuItem<EntryAct>[] => {
    const view = viewPath(e)
    const n = downloadList(e).length
    return [
      { act: 'select', icon: checked.has(e.path) ? mdiCheckboxBlankOutline : mdiCheckboxMarkedOutline, title: checked.has(e.path) ? '선택 해제' : '선택' },
      // 프리셋 골라 실행 = ▸ 실행이 있는 파일만, 켜짐도 같음(REF-user-env.md E7(메뉴 위치))
      ...(e.exec ? [{ act: 'execPreset' as const, icon: mdiPlayBoxMultipleOutline, title: '프리셋 골라 실행…', disabled: !canRun }] : []),
      ...(view ? [{ act: 'view' as const, icon: viewIcon(view), title: '보기', disabled: !online || !canOpenCard }] : []),
      ...(isFileLike(e) ? [{ act: 'edit' as const, icon: mdiPencilOutline, title: '편집', disabled: !canRun }] : []),
      ...(downloadable(e) ? [{ act: 'download' as const, icon: mdiDownload, title: n > 1 ? `내려받기(선택 ${n}개)` : '내려받기', disabled: !canDownload }] : []),
      ...(linkDest(e) ? [{ act: 'goto' as const, icon: mdiArrowTopRight, title: '원본 위치로', disabled: !canNav }] : []),
    ]
  }
  const onAct = (act: EntryAct, e: DirEntry) => {
    if (act === 'select') toggle(e)
    else if (act === 'execPreset') void execFilePreset(card, e.path, e.name, parentPathOf(e.path))
    else if (act === 'view') viewEntry(e)
    else if (act === 'edit') editFile(e.path)
    else if (act === 'download') onDownloadFrom(e)
    else go(linkDest(e)!)
  }
  const [ctx, setCtx] = useState<{ entry: DirEntry; at: [number, number] } | null>(null)
  const onContext = (ev: React.MouseEvent, entry: DirEntry) => {
    ev.preventDefault()
    if (press.lastPointer() !== 'mouse') return // 터치 길게 누르기 = 선택
    setCtx({ entry, at: [ev.clientX, ev.clientY] })
  }

  // ===== 스크롤·폴더 바뀜 =====
  const onScroll = (el: HTMLDivElement) => {
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - LOAD_MORE_PX) void loadMore()
  }
  // 다른 폴더로 가면 맨 위부터, 선택·고름은 비움
  useEffect(() => {
    scroll.current?.scrollTo({ top: 0 })
    setChecked(new Set<string>())
    setCtx(null)
    press.setFocused(null)
  }, [card.path, instance, folderId, press.setFocused])
  const onBodyClick = (e: React.MouseEvent) => {
    if (e.currentTarget.contains(e.target as Node) && !(e.target as Element).closest('[data-dir-cell]')) press.setFocused(null)
  }

  // ===== 경로 줄 =====
  const herePath = cur ?? card.path ?? '' // 읽기 실패면 요청한 경로
  const win = isWinPath(cur, herePath)
  const edit =
    canNav && instance
      ? {
          value: herePath,
          suggest: async (text: string) => {
            const { dir, prefix } = splitPath(text, win)
            const r = await suggestWorkerDir(instance, folderId, { dir, prefix, max: SUGGEST_MAX })
            return { items: r.items.map((i) => ({ key: i.path, label: i.name, fill: sepEnd(i.path, win) })), more: r.more }
          },
          submit: (text: string) => submitPath(text, win, async (dir) => (await suggestWorkerDir(instance, folderId, { dir })).dir, go),
        }
      : undefined

  const [newFile, setNewFile] = useState(false)
  const onNewFile = (name: string) => {
    setNewFile(false)
    if (cur) editFile(sepEnd(cur, win) + name)
  }
  const [unreg, setUnreg] = useState(false)

  return (
    <CardFrame card={card} onClose={onClose} actions={level >= LEVEL.owner ? <HeadMenu onUnregistered={() => setUnreg(true)} /> : undefined}>
      <Box
        data-board-ui=""
        data-drop={dropping || dragInto ? '' : undefined}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={(e) => void onDrop(e)}
        sx={(t) => ({
          position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0, userSelect: 'none',
          ...((dropping || dragInto) && { '&::after': { content: '""', position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none', border: `2px dashed ${t.palette.primary.main}` } }),
        })}
      >
        <Box sx={{ flex: 1, minHeight: 0 }}>
          <CardScroll
            ref={scroll}
            card={card}
            busy={loading}
            onScroll={onScroll}
            onClick={onBodyClick}
            data-device-list=""
            bar={
              <PathBar
                selected={cardSelected}
                edit={edit}
                nav={
                  <CardNav card={card} busy={loading} onRefresh={() => void reload()}>
                    {instance && !guest && <DirMarks cardId={card.id} instance={instance} folderId={folderId} cur={error ? null : cur} win={win} disabled={!canNav} onGo={go} />}
                  </CardNav>
                }
                crumbs={crumbs.map((c, i) => (
                  <Fragment key={c.path}>
                    {i > 0 && sepAfter(crumbs[i - 1]!.name) && <CrumbSep />}
                    <Crumb
                      text={c.name || '드라이브'}
                      icon={c.name ? undefined : <MdiIcon path={mdiHarddisk} size={13} sx={{ display: 'inline-block', verticalAlign: '-2px' }} />}
                      cur={i === crumbs.length - 1}
                      onGo={canNav ? () => go(c.path) : undefined}
                    />
                  </Fragment>
                ))}
                tools={
                  <DeviceTools
                    cardId={card.id}
                    online={online}
                    selCount={selEntries.length}
                    canDownload={canDownload}
                    canSend={canDownload && selEntries.some(isFileLike)}
                    canShell={canShell}
                    canUpload={canUpload}
                    onDownload={() => {
                      downloadEntries(selEntries)
                      clearSel()
                    }}
                    onSend={onSend}
                    onClear={clearSel}
                    onShell={() => cur && void execFile(card, SHELL_CMD, cur)}
                    onNewFile={() => setNewFile(true)}
                    onUpload={() => fileInput.current?.click()}
                  />
                }
              />
            }
          >
            {error ? (
              <Box data-list-error={error.status ?? ''} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, m: 1.5, color: 'error.main' }}>
                <Typography variant="body2">{error.status === 409 ? '인스턴스 접속이 끊겼습니다. 다시 접속하면 다시 읽습니다.' : error.message || '목록을 불러오지 못했습니다'}</Typography>
                <CtGroup size="sm">
                  {parent !== null && error.status !== 409 && (
                    <CtSeg data-act="up" disabled={!canNav} onClick={() => go(parent)}>
                      상위로
                    </CtSeg>
                  )}
                  <CtSeg data-act="retry" disabled={loading} onClick={() => void reload()}>
                    다시 시도
                  </CtSeg>
                </CtGroup>
              </Box>
            ) : (
              <>
                {entries.length > 0 && (
                  <EntryGrid
                    entries={entries}
                    selected={checked}
                    selecting={selecting}
                    press={press}
                    canRun={canRun}
                    menuItems={menuItems}
                    onAct={onAct}
                    onRun={runFile}
                    onContext={onContext}
                    onDown={(ev, e) => {
                      if (here && level >= LEVEL.operate) cellDrag.down(ev, e)
                    }}
                    moving={moving}
                    lifted={cellDrag.lifted?.path}
                  />
                )}
                {!loading && !entries.length && (
                  <Typography data-list-empty="" variant="body2" sx={{ m: 1.5, opacity: 0.6 }}>
                    비어 있음
                  </Typography>
                )}
                {total > entries.length && (
                  <Box data-list-more="" sx={{ display: 'flex', alignItems: 'center', gap: 1, m: 1.5, fontSize: 12 }}>
                    <Box component="span" sx={{ opacity: 0.6 }}>
                      {total}개 중 {entries.length}개
                    </Box>
                    <CtGroup size="sm">
                      <CtSeg data-act="more" disabled={loading} onClick={() => void loadMore()}>
                        더 보기
                      </CtSeg>
                    </CtGroup>
                  </Box>
                )}
              </>
            )}
          </CardScroll>
        </Box>
        <CardTransfers cardId={card.id} />
      </Box>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        data-upload-input=""
        onChange={(e) => {
          send(Array.from(e.target.files ?? []))
          e.target.value = '' // 같은 파일을 다시 고를 수 있게
        }}
      />
      {ctx && <RowMenu at={ctx.at} open items={menuItems(ctx.entry)} onAct={(a) => onAct(a, ctx.entry)} onClose={() => setCtx(null)} head={<EntryHead entry={ctx.entry} />} />}
      {newFile && <NewFileDialog win={win} onClose={() => setNewFile(false)} onSubmit={onNewFile} />}
      {unreg && <UnregisteredDialog card={card} onClose={() => setUnreg(false)} />}
    </CardFrame>
  )
}

// 머리 띠 ⋮(F4-Q6(장비 카드 메뉴)): 미등록 process만. supervisor 주소 변경은 F7(관리 화면)
function HeadMenu({ onUnregistered }: { onUnregistered(): void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <ButtonBase
        data-act="menu"
        title="메뉴"
        aria-label="장비 카드 메뉴"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ minWidth: 32, pl: 1.25, pr: 0.5, color: 'text.secondary', '&:hover': { bgcolor: 'action.selected' } }}
      >
        <MdiIcon path={mdiDotsVertical} />
      </ButtonBase>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} onKeyDown={(e) => e.stopPropagation()} slotProps={{ list: { dense: true } }}>
        <MenuItem
          data-act="unregistered"
          onClick={() => {
            setAnchor(null)
            onUnregistered()
          }}
        >
          <ListItemIcon>
            <MdiIcon path={mdiConsoleNetworkOutline} size={18} />
          </ListItemIcon>
          <ListItemText>미등록 process</ListItemText>
        </MenuItem>
      </Menu>
    </>
  )
}
