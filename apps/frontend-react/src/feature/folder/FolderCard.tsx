import { Box, Typography } from '@mui/material'
import { mdiFilePlusOutline, mdiFolderPlusOutline, mdiPlay } from '@mdi/js'
import { Fragment, useEffect, useRef, useState, type MouseEvent } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { queryClient } from '@/common/api/queryClient'
import { tabReady } from '@/common/util/tabId.util'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import type { Card } from '@/feature/desk/api/desk.api'
import { busyStore, execScript, execScriptPreset, goIn, openDeviceDir, openFrom, runOn } from '@/feature/desk/cardActs'
import type { CardBodyProps } from '@/feature/desk/cardBody'
import { CardFrame } from '@/feature/desk/component/CardFrame'
import { CardNav, CardScroll, Crumb, CrumbSep, PathBar, type PathEdit } from '@/feature/desk/component/dir/CardBody'
import { DirGrid } from '@/feature/desk/component/dir/DirGrid'
import { ZoneNote } from '@/feature/desk/component/ZoneNote'
import { useFlip } from '@/feature/desk/drag/useFlip'
import { InfoRows, RowMenu, type RowMenuItem } from '@/feature/desk/component/dir/RowMenu'
import { useDirKeys } from '@/feature/desk/component/dir/useDirKeys'
import { useItemPress } from '@/feature/desk/component/dir/useItemPress'
import { LEVEL } from '@/feature/desk/kinds'
import {
  createNode,
  invalidateNode,
  NODE_KEY,
  patchNode,
  suggestNodes,
  useGetNode,
  useListChildren,
  useNodePath,
  useNodeRuns,
  type NodeKind,
  type NodeResponse,
  type RunResponse,
} from '@/feature/node/api/node.api'
import { useWorkerRoster } from '@/feature/worker/store/roster'
import { DeviceDialog } from './component/DeviceDialog'
import { FolderCell } from './component/FolderCell'
import { NameDialog } from './component/NameDialog'
import { DeviceChip, NewGroup, PasteGroup, SelectBar, ToolRow, type ToolGroup } from './component/PathTools'
import { RunsPopover } from './component/RunsPopover'
import { useFolderDrag } from './hook/useFolderDrag'
import { useSelection } from './hook/useSelection'
import { clearClip, clipStore, copyNodes, cutNodes, removeClipIds } from './store/clipboard'
import { openScriptEdit } from './store/scriptEdit'
import { confirmRemove, pasteNodes, removeNodes } from './store/nodeOps'
import { pathTextOf, picksOf, resolveBase, ROOT_NAME, SUGGEST_MAX, submitTarget, suggestCands, type SuggestCand } from './util/path'
import { levelOf, nodeActItems, pasteBlock, type NodeAct } from './util/rules'
import { deviceTitle, runsText } from './util/text'

// 폴더 카드 — F4-2(폴더 카드). 동작 원본 = Vue FolderTileBody.vue, 약속 = vault REF-react-rework-f4.md
// 칸 끌기 = F4-5b(폴더 칸 끌기) hook/useFolderDrag(순서·머물러 넣기·다른 카드·빈 곳 = 새 카드)
export function FolderCard({ card, selected, copy, onPick, onClose }: CardBodyProps) {
  return (
    <CardFrame card={card} onClose={onClose}>
      <FolderBody card={card} selected={selected} copy={copy} onPick={onPick} />
    </CardFrame>
  )
}

type NameDlg = { type: 'new'; kind: NodeKind; parentId: number | null } | { type: 'rename'; node: NodeResponse }
type Dlg = NameDlg | { type: 'device'; node: NodeResponse }

type Menu = { type: 'cell'; nodeId: number; at: [number, number] } | { type: 'new'; at: [number, number] } | { type: 'more'; at: [number, number] }

const COMPACT_W = 380 // 카드 폭(보드 px)이 이보다 좁으면 선택 묶음 = 아이콘만
const NONE: NodeResponse[] = []
const NO_RUNS: RunResponse[] = []
const errStatus = (e: unknown) => (e as CatchErrorResponse | null)?.status
const errText = (e: unknown, fallback: string) => (e as CatchErrorResponse | null)?.message || fallback
const below = (e: MouseEvent<HTMLElement>): [number, number] => {
  const r = e.currentTarget.getBoundingClientRect()
  return [r.left, r.bottom + 2]
}

function FolderBody({ card, selected, copy, onPick }: { card: Card; selected: boolean; copy?: boolean; onPick(): void }) {
  const nodeId = card.nodeId // null = 내 루트 목록
  const listQ = useListChildren(nodeId)
  const pathQ = useNodePath(nodeId)
  const selfQ = useGetNode(nodeId)
  const runsQ = useNodeRuns(nodeId)
  const { devices, refetch: refetchRoster } = useWorkerRoster()
  const clip = useStore(clipStore)
  const ready = useStore(tabReady)
  const reqBusy = useStore(busyStore).has(card.id)

  const gone = nodeId !== null && [selfQ.error, listQ.error, pathQ.error].some((e) => errStatus(e) === 404)
  const path = (gone ? undefined : pathQ.data) ?? NONE
  const current = path[path.length - 1]
  const children = listQ.data ?? NONE
  const error = listQ.error ?? pathQ.error
  const busy = listQ.isFetching || pathQ.isFetching

  const isOwner = card.level >= LEVEL.owner
  const canGo = card.level >= LEVEL.operate // 보기(10) = 구경만(서버 go가 조작 이상)
  const curLevel = nodeId === null ? card.level : levelOf(card.level, current?.permission)
  const canEditHere = !gone && (nodeId === null || !!current) && curLevel >= LEVEL.edit

  // 지금 폴더에 적용되는 장비(자기 것, 없으면 가장 가까운 상위 폴더 것)
  const deviceOwner = [...path].reverse().find((p) => !!p.deviceKey)
  const onlineOf = (key: string | null | undefined) => (key ? (devices.get(key)?.online ?? 0) : 0)

  // ===== 선택 · 클립보드 =====
  const sel = useSelection(listQ.data, nodeId, selected)
  const cutIds = new Set(clip.mode === 'cut' ? clip.nodes.map((n) => n.id) : [])
  const [pasting, setPasting] = useState(false)
  const pasteReason = pasteBlock(clip.mode, clip.nodes, { id: nodeId, node: current && { ...current, permission: curLevel }, path }) || (curLevel < LEVEL.edit ? '이 폴더에 넣을 권한이 없습니다' : '')
  const doPaste = async () => {
    const { mode, nodes } = clip
    setPasting(true)
    try {
      const done = await pasteNodes(mode, nodes, nodeId)
      if (mode !== 'cut') return
      removeClipIds(done) // CP4(붙여넣은 뒤): 잘라내기만 비움, 실패한 건 남겨 다시 시도
      if (done.length) sel.exit() // SM5(끝낸 뒤): 이동 뒤 모드 종료
    } finally {
      setPasting(false)
    }
  }

  // ===== 창 · 메뉴 =====
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [runsAt, setRunsAt] = useState<{ el: HTMLElement; nodeId: number } | null>(null)

  const runsOf = (id: number) => {
    const list = runsQ.data?.filter((r) => r.nodeId === id)
    return list?.length ? list : NO_RUNS
  }

  const remove = async (nodes: NodeResponse[]) => {
    if (!(await confirmRemove(nodes))) return
    await runOn(card.id, () => removeNodes(nodes))
    sel.exit()
  }
  const submitName = async (d: NameDlg, name: string) => {
    const res = await runOn(card.id, async () => {
      if (d.type === 'rename') {
        await patchNode(d.node.id, { name })
        invalidateNode(d.node)
        return { made: undefined }
      }
      const made = await createNode({ kind: d.kind, name, parentId: d.parentId })
      invalidateNode(made)
      return { made }
    })
    // 새 스크립트는 바로 내용 편집으로 — 결정 I(새 스크립트 직후 동작)
    if (!res) return
    setDlg(null)
    if (res.made?.kind === 'SCRIPT') openScriptEdit(res.made, false)
  }
  const submitDevice = async (node: NodeResponse, deviceKey: string | null) => {
    const ok = await runOn(card.id, async () => {
      await patchNode(node.id, { deviceKey })
      invalidateNode(node)
      return true
    })
    if (ok) setDlg(null)
  }

  // ===== 칸 =====
  const canExecNode = (n: NodeResponse) => ready && !reqBusy && levelOf(card.level, n.permission) >= LEVEL.operate
  // 장비 디렉토리 열기 = 내 폴더 + 적용 장비(칸에 없으면 지금 경로에서 상속)
  const rowDevice = (n: NodeResponse) => (n.kind === 'FOLDER' && n.permission === LEVEL.owner && canGo ? (n.deviceKey ?? deviceOwner?.deviceKey) : undefined)
  const itemsOf = (n: NodeResponse): RowMenuItem<NodeAct>[] => {
    const key = rowDevice(n)
    return nodeActItems(n, { level: levelOf(card.level, n.permission), ready: ready && !reqBusy, selected: sel.has(n.id), openDir: key ? { online: onlineOf(key) > 0 } : undefined, canExec: canExecNode(n) })
  }
  const infoOf = (n: NodeResponse) => {
    const rows: [string, string][] = [['종류', n.kind === 'SCRIPT' ? '스크립트' : '폴더']]
    const owner = n.ownerNickname ?? current?.ownerNickname // 남의 노드만
    if (owner) rows.push(['소유자', owner])
    if (n.deviceKey) {
      const d = devices.get(n.deviceKey)
      rows.push(['장비', `${n.deviceKey} · ${d ? `접속 ${d.online} / ${d.instances.length}` : '접속한 적 없음'}`])
    }
    const runs = runsOf(n.id)
    if (n.kind === 'SCRIPT' && runs.length) rows.push(['터미널', runsText(runs)])
    return rows
  }
  const openCardOf = (n: NodeResponse) => void openFrom(card, { kind: 'folder', nodeId: n.id })
  const exec = (n: NodeResponse) => void execScript(card, n)
  const onAct = (act: NodeAct, n: NodeResponse) => {
    switch (act) {
      case 'select': return sel.toggle(n)
      case 'open': return openCardOf(n)
      case 'exec': return exec(n)
      case 'execPreset': return void execScriptPreset(card, n)
      case 'vi': return void execScript(card, n, 'EDIT')
      case 'edit': return openScriptEdit(n, levelOf(card.level, n.permission) < LEVEL.edit)
      case 'copy': return copyNodes([n])
      case 'cut': return cutNodes([n])
      case 'rename': return setDlg({ type: 'rename', node: n })
      case 'device': return setDlg({ type: 'device', node: n })
      case 'openDir': return void openDeviceDir(card, n)
      case 'remove': return void remove([n])
    }
  }

  // 누르기 규칙: 두 번 = 폴더는 이 카드 안에서 들어감(F4-Q1(폴더 두 번 누름)), 스크립트는 실행
  const openNode = (n: NodeResponse) => {
    if (n.kind === 'FOLDER') {
      if (canGo) void goIn(card, { nodeId: n.id })
    } else if (canExecNode(n)) exec(n)
  }
  const press = useItemPress<NodeResponse, number>({
    hold: false, // 터치 길게 누르기 = 끌기가 맡음(안 움직이고 떼면 체크, 칸끌기-A)
    key: (n) => n.id,
    selecting: () => sel.on,
    check: sel.toggle,
    open: openNode,
  })
  const { setFocused } = press
  useEffect(() => setFocused(null), [nodeId, setFocused])

  // ===== 끌기 =====
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const hereDest = nodeId === null ? { id: null, path: [] } : current ? { id: nodeId, node: { ...current, permission: curLevel }, path } : null
  const drag = useFolderDrag({
    card,
    root: rootEl,
    list: children,
    here: hereDest,
    path,
    canOrder: canEditHere,
    group: (n) => (sel.on && sel.has(n.id) ? sel.nodes : [n]),
    check: sel.toggle,
    done: (mode, ids) => {
      if (mode === 'cut' && ids.length) sel.exit()
    },
  })
  const gridEl = rootEl?.querySelector<HTMLElement>('[data-folder-list]') ?? null
  useFlip(gridEl, 'data-node-id', drag.shown.map((n) => n.id).join(','))

  // ===== 경로 줄 =====
  const picked = useRef(new Map<string, number>()) // 자동완성에서 고른 단계(입력이 끝나면 버림)
  useEffect(() => picked.current.clear(), [nodeId])
  const picksNow = () => new Map([...picksOf(path), ...picked.current])
  const edit: PathEdit | undefined =
    canGo && !gone
      ? {
          value: pathTextOf(path),
          suggest: async (t) => {
            const { baseId, names } = resolveBase(picksNow(), t, false)
            const prefix = names.pop() ?? ''
            const r = await suggestNodes({ baseId, names, prefix, max: SUGGEST_MAX })
            return { items: suggestCands(t, r.items), more: r.more }
          },
          onPick: (c) => picked.current.set(c.fill.slice(0, -1), (c as SuggestCand).id),
          submit: async (t) => {
            const target = submitTarget(picksNow(), t)
            if ('root' in target) {
              await goIn(card, { root: true })
              return undefined
            }
            try {
              const { id } = await suggestNodes(target)
              await goIn(card, id === null ? { root: true } : { nodeId: id })
              return undefined
            } catch (e) {
              return errText(e, '이동할 수 없습니다')
            }
          },
        }
      : undefined

  const refresh = () => {
    // 경로는 노드 DETAIL 캐시로 이으므로 먼저 버림
    path.forEach((p) => void queryClient.invalidateQueries({ queryKey: NODE_KEY.detail(p.id), exact: true }))
    void listQ.refetch()
    void pathQ.refetch()
    void runsQ.refetch()
    void refetchRoster()
  }

  // 방문자는 공유 뿌리 위로 못 감 — 그 위 조각은 글자만
  const rootIdx = isOwner ? 0 : path.findIndex((p) => p.id === card.rootNodeId)
  // 상위 폴더(Ctrl+위): 경로 조각을 누를 수 있는 곳까지만
  const upTo = path.length - 2
  const up = !canGo || nodeId === null || current?.id !== nodeId ? undefined
    : upTo >= 0 ? (rootIdx >= 0 && upTo >= rootIdx ? () => void goIn(card, { nodeId: path[upTo]!.id }) : undefined)
    : isOwner ? () => void goIn(card, { root: true }) : undefined
  useDirKeys<NodeResponse, number>({
    on: selected && !copy,
    card,
    root: () => rootEl,
    items: gone || error ? NONE : drag.shown,
    key: (n) => n.id,
    focused: press.focused,
    setFocused,
    open: openNode,
    check: sel.on ? sel.toggle : undefined,
    up,
  })
  const crumbs = (
    <>
      {isOwner && <Crumb text={ROOT_NAME} cur={nodeId === null} onGo={nodeId !== null && canGo ? () => void goIn(card, { root: true }) : undefined} />}
      {path.map((p, i) => (
        <Fragment key={p.id}>
          {(i > 0 || isOwner) && <CrumbSep />}
          <Crumb text={p.name} cur={i === path.length - 1} onGo={i < path.length - 1 && canGo && rootIdx >= 0 && i >= rootIdx ? () => void goIn(card, { nodeId: p.id }) : undefined} />
        </Fragment>
      ))}
      {nodeId !== null && !path.length && <CrumbSep text="/ …" />}
    </>
  )

  // ===== 경로 줄 도구 =====
  const groups: ToolGroup[] = []
  if (!sel.on && current) {
    const key = deviceOwner?.deviceKey ?? null
    const dev = key ? devices.get(key) : undefined
    const inherited = !!deviceOwner && deviceOwner.id !== current.id
    const online = onlineOf(key) > 0
    const canDevice = curLevel >= LEVEL.edit
    const title = deviceTitle(devices, key, inherited ? deviceOwner?.name : undefined)
    const openDir =
      current.permission === LEVEL.owner && key && canGo
        ? { disabled: !online || reqBusy, title: online ? '장비 디렉토리 열기' : '접속 중인 인스턴스 없음', onOpen: () => void openDeviceDir(card, current) }
        : undefined
    groups.push({
      key: 'device',
      render: (edge) => (
        <DeviceChip
          edge={edge}
          deviceKey={key}
          online={online}
          count={dev ? `${dev.online}/${dev.instances.length}` : ''}
          inherited={inherited}
          title={canDevice ? `${title}\n(눌러서 장비 지정)` : title}
          onEdit={canDevice ? () => setDlg({ type: 'device', node: current }) : undefined}
          openDir={openDir}
        />
      ),
    })
  }
  // 좁은 카드의 선택 모드 = 선택 묶음만(해제하면 붙여넣기가 다시 보임)
  if (clip.nodes.length && !gone && !(sel.on && card.w < COMPACT_W)) {
    const names = clip.nodes.map((n) => n.name).join(', ')
    groups.push({
      key: 'paste',
      render: (edge) => (
        <PasteGroup
          edge={edge}
          mode={clip.mode}
          count={clip.nodes.length}
          label={sel.on ? (clip.mode === 'cut' ? '여기로' : '여기에') : undefined}
          title={`${clip.mode === 'cut' ? '잘라냄' : '복사됨'} ${clip.nodes.length}개: ${names}\n${pasteReason || '눌러서 이 폴더에 붙여넣기'}`}
          disabled={pasting || reqBusy || !!pasteReason}
          onPaste={() => void doPaste()}
          onClear={clearClip}
        />
      ),
    })
  }
  const compact = card.w < COMPACT_W
  const one = sel.nodes.length === 1 ? sel.nodes[0]! : null
  const readOnlySel = sel.nodes.some((n) => levelOf(card.level, n.permission) < LEVEL.edit)
  if (sel.on) {
    groups.push({
      key: 'select',
      render: (edge) => (
        <SelectBar
          edge={edge}
          compact={compact}
          count={sel.nodes.length}
          readOnly={readOnlySel}
          busy={reqBusy}
          onRename={one ? () => setDlg({ type: 'rename', node: one }) : undefined}
          onMore={one ? (e) => setMenu({ type: 'more', at: below(e) }) : undefined}
          onCopy={() => copyNodes(sel.nodes)}
          onCut={() => cutNodes(sel.nodes)}
          onRemove={() => void remove(sel.nodes)}
          onExit={sel.exit}
        />
      ),
    })
  } else if (canEditHere) {
    groups.push({ key: 'new', render: (edge) => <NewGroup edge={edge} disabled={reqBusy} onOpen={(e) => setMenu({ type: 'new', at: below(e) })} /> })
  }

  // 선택 1개의 더보기 = 그 하나만 되는 동작
  const moreItems = (n: NodeResponse): RowMenuItem<NodeAct>[] => {
    const rest = itemsOf(n).filter((i) => !['select', 'copy', 'cut', 'rename', 'remove'].includes(i.act))
    return n.kind === 'SCRIPT' ? [{ act: 'exec', icon: mdiPlay, title: '실행', disabled: !canExecNode(n) }, ...rest] : rest
  }

  const menuNode = menu?.type === 'cell' ? children.find((n) => n.id === menu.nodeId) : undefined
  const runsList = runsAt && children.some((n) => n.id === runsAt.nodeId) ? runsOf(runsAt.nodeId) : NO_RUNS

  return (
    <>
      <CardScroll
        ref={setRootEl}
        card={card}
        busy={busy || pasting}
        onPick={onPick}
        note={isOwner && nodeId === null && card.zoneId !== null ? <ZoneNote text="구역 사람에게 보이지 않는 카드입니다. 폴더 안으로 들어가면 공유됩니다." /> : undefined}
        sx={drag.cardInto ? (t) => ({ boxShadow: `inset 0 0 0 2px ${t.palette.primary.main}` }) : undefined}
        bar={
          <Box
            onBlurCapture={(e) => {
              if ((e.target as Element).closest('[data-path-input]')) picked.current.clear()
            }}
          >
            <PathBar
              selected={selected}
              edit={edit}
              nav={<CardNav card={card} busy={busy} onRefresh={refresh} />}
              crumbs={crumbs}
              tools={groups.length ? <ToolRow groups={groups} pinLast={groups.at(-1)!.key === 'new'} /> : undefined}
            />
          </Box>
        }
      >
        {gone ? (
          <State text="볼 수 없는 폴더 — 지워졌거나 더 이상 볼 수 없습니다" />
        ) : error ? (
          <State text={errText(error, '목록을 불러오지 못했습니다')} onRetry={refresh} busy={busy} />
        ) : (
          <DirGrid
            data-folder-list={nodeId ?? ''}
            // isolation: 칸 안 버튼의 z-index를 격자 안에 가둠(경로 입력 후보 목록 위로 올라오지 않게)
            sx={[{ minHeight: '100%', boxSizing: 'border-box', alignContent: 'start', isolation: 'isolate' }, dragSx]}
            onClick={(e) => {
              if (!(e.target as Element).closest('[data-dir-cell]')) setFocused(null)
            }}
          >
            {drag.shown.map((n) => (
              <FolderCell
                key={n.id}
                node={n}
                drag={drag.dragOf(n)}
                checking={sel.on}
                checked={sel.has(n.id)}
                focused={press.focused === n.id}
                cut={cutIds.has(n.id)}
                canOpen={canGo && !reqBusy}
                canExec={canExecNode(n)}
                device={
                  n.deviceKey
                    ? {
                        online: onlineOf(n.deviceKey),
                        title: `${deviceTitle(devices, n.deviceKey)}${levelOf(card.level, n.permission) >= LEVEL.edit ? '\n(눌러서 장비 지정)' : ''}`,
                        onEdit: levelOf(card.level, n.permission) >= LEVEL.edit ? () => setDlg({ type: 'device', node: n }) : undefined,
                      }
                    : undefined
                }
                runs={runsOf(n.id)}
                items={itemsOf(n)}
                info={infoOf(n)}
                press={{
                  onClick: (e) => press.onClick(e, n),
                  onPointerDown: (e) => {
                    press.onPointerDown(e, n)
                    drag.down(e, n)
                  },
                  onPointerMove: press.onPointerMove,
                  onPointerUp: press.cancelPress,
                  onPointerCancel: press.cancelPress,
                  // 우클릭 = 칸 메뉴를 그 자리에. 터치 길게 누르기가 일으키는 contextmenu는 선택으로 처리했으므로 막기만
                  onContextMenu: (e) => {
                    e.preventDefault()
                    if (press.lastPointer() === 'mouse') setMenu({ type: 'cell', nodeId: n.id, at: [e.clientX, e.clientY] })
                  },
                }}
                onOpenCard={() => openCardOf(n)}
                onExec={() => exec(n)}
                onAct={(a) => onAct(a, n)}
                onRuns={(el) => setRunsAt({ el, nodeId: n.id })}
              />
            ))}
            {!listQ.isPending && !children.length && <Typography sx={{ gridColumn: '1 / -1', p: 0.5, fontSize: 13, color: 'text.secondary' }}>비어 있음</Typography>}
          </DirGrid>
        )}
      </CardScroll>

      {/* 창·메뉴는 CardScroll 밖: 포털이어도 React 사건은 위로 올라가 경로 줄·칸 누름이 되기 때문 */}
      {menuNode && menu?.type === 'cell' && (
        <RowMenu at={menu.at} open items={itemsOf(menuNode)} head={<InfoRows name={menuNode.name} rows={infoOf(menuNode)} />} onClose={() => setMenu(null)} onAct={(a) => onAct(a, menuNode)} />
      )}
      {menu?.type === 'more' && one && <RowMenu at={menu.at} open items={moreItems(one)} onClose={() => setMenu(null)} onAct={(a) => onAct(a, one)} />}
      {menu?.type === 'new' && (
        <RowMenu
          at={menu.at}
          open
          items={[
            { act: 'new-folder', icon: mdiFolderPlusOutline, title: '새 폴더' },
            { act: 'new-script', icon: mdiFilePlusOutline, title: '새 스크립트' },
          ]}
          onClose={() => setMenu(null)}
          onAct={(a) => setDlg({ type: 'new', kind: a === 'new-folder' ? 'FOLDER' : 'SCRIPT', parentId: nodeId })}
        />
      )}
      {runsAt && runsList.length > 0 && <RunsPopover anchor={runsAt.el} runs={runsList} onClose={() => setRunsAt(null)} />}

      {(dlg?.type === 'new' || dlg?.type === 'rename') && (
        <NameDialog
          title={dlg.type === 'rename' ? '이름 변경' : dlg.kind === 'FOLDER' ? '새 폴더' : '새 스크립트'}
          initial={dlg.type === 'rename' ? dlg.node.name : ''}
          onSubmit={(name) => submitName(dlg, name)}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg?.type === 'device' && <DeviceDialog name={dlg.node.name} initial={dlg.node.deviceKey ?? ''} onSubmit={(key) => submitDevice(dlg.node, key)} onClose={() => setDlg(null)} />}
    </>
  )
}

// 칸 끌기 모양 — 칸Q5(애니메이션), Vue FolderTileBody.vue. 빈 자리 = 내용 숨김 + 불투명 바탕(반투명이면 GPU 잔상, REF-tile-drag-impl.md 함정)
const dragSx = (t: import('@mui/material').Theme) => ({
  // 애니메이션 이름(dg-dwell·dg-land·dg-jelly)은 DragChip이 전역 <style>로 둠
  '& > [data-dir-cell]': { transition: 'scale 150ms ease' },
  '& > [data-drag=slot] .dg-box': {
    background: `color-mix(in srgb, ${t.palette.primary.main} 8%, ${t.palette.background.paper})`, boxShadow: 'none',
    outline: `1.5px dashed color-mix(in srgb, ${t.palette.primary.main} 60%, transparent)`, outlineOffset: '-1.5px',
  },
  '& > [data-drag=slot] .dg-box > *': { visibility: 'hidden' },
  '& > [data-drag=lifted]': { scale: '1.06' }, // 터치: 길게 눌러 들림 — 움직이면 끌기, 떼면 체크
  '& > [data-drag=lifted] .dg-box': { boxShadow: `0 6px 18px rgba(0,0,0,0.18), inset 0 0 0 1px ${t.palette.primary.main}` },
  // 머무는 중 = 테두리가 0.6초 동안 차오름(useFolderDrag DWELL_MS와 같게)
  '& > [data-drag=dwell]::after': {
    content: '""', position: 'absolute', inset: 0, zIndex: 3, borderRadius: '10px', padding: '2px', pointerEvents: 'none',
    background: `conic-gradient(${t.palette.primary.main} var(--dg-dwell), transparent 0)`,
    mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)', animation: 'dg-dwell 600ms linear forwards',
  },
  '& > [data-drag=into]': { scale: '1.05' },
  '& > [data-drag=into] .dg-box': { background: `color-mix(in srgb, ${t.palette.primary.main} 13%, ${t.palette.background.paper})`, boxShadow: `inset 0 0 0 2px ${t.palette.primary.main}` },
  '& > [data-drag=landing]': { animation: 'dg-land 240ms ease-in forwards', pointerEvents: 'none' },
  '& > [data-drag=land]': { animation: 'dg-jelly 420ms ease-out' },
})

function State({ text, onRetry, busy }: { text: string; onRetry?(): void; busy?: boolean }) {
  return (
    <Box data-folder-state="" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, p: 1.25 }}>
      <Typography sx={{ fontSize: 13, color: 'error.main' }}>{text}</Typography>
      {onRetry && (
        <CtGroup size="sm">
          <CtSeg disabled={busy} onClick={onRetry}>
            다시 시도
          </CtSeg>
        </CtGroup>
      )}
    </Box>
  )
}
