import { isMovedPress } from '@/feature/desk/component/dir/pressTarget'
import { Box } from '@mui/material'
import { mdiConsole, mdiFolder, mdiFolderAccount, mdiPlay } from '@mdi/js'
import type { ComponentProps, MouseEvent, ReactNode, SyntheticEvent } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import { DgBtn, DgLbl, DirCell } from '@/feature/desk/component/dir/DirGrid'
import { InfoRows, RowMenu, type RowMenuItem } from '@/feature/desk/component/dir/RowMenu'
import type { NodeResponse, RunResponse } from '@/feature/node/api/node.api'
import type { NodeAct } from '../util/rules'
import { isLive, runsText } from '../util/text'
import { Dot } from './Dot'

// 폴더 카드의 칸 하나(Vue DirGridCell + FolderTileBody의 칸 슬롯): 위 버튼 + ⋮ + 왼쪽 장비 라벨 + 오른쪽 실행 목록 표식

export interface FolderCellProps {
  node: NodeResponse
  drag?: string // 끌기 모양(useFolderDrag CellDrag) — 격자 sx가 data-drag로 그림
  checking: boolean
  checked: boolean
  focused: boolean
  cut: boolean // 잘라낸 것만 흐리게(CP2(표시 구분))
  canOpen: boolean // 새 카드
  canExec: boolean
  device?: { online: number; title: string; onEdit?(): void } // node.deviceKey가 있을 때
  runs: readonly RunResponse[]
  items: RowMenuItem<NodeAct>[]
  info: [string, string][]
  press: Pick<ComponentProps<'div'>, 'onClick' | 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onContextMenu'>
  onOpenCard(): void
  onExec(): void
  onAct(act: NodeAct): void
  onRuns(anchor: HTMLElement): void
}

// ⋮ 메뉴는 포털이지만 React 사건은 칸으로 올라온다 -> 메뉴 안 누름이 칸 누름(포커스·길게 누르기)이 되지 않게 여기서 멈춤
const stop = (e: SyntheticEvent) => void (isMovedPress(e) || e.stopPropagation()) // BZP3: 터치 보정으로 옮겨진 누름은 칸까지 올림
const Contain = ({ children }: { children: ReactNode }) => (
  <Box sx={{ display: 'contents' }} onClick={stop} onPointerDown={stop} onPointerUp={stop} onContextMenu={(e) => (e.preventDefault(), e.stopPropagation())}>
    {children}
  </Box>
)

export function FolderCell(p: FolderCellProps) {
  const n = p.node
  const live = p.runs.filter((r) => isLive(r.status)).length
  // 라벨 누르기: 선택 모드·Ctrl이면 칸 누르기(체크)에 맡김
  const label = (run: (el: HTMLElement) => void) => (e: MouseEvent<HTMLElement>) => {
    if (!p.checking && !e.ctrlKey && !e.metaKey) run(e.currentTarget)
  }
  const dev = p.device
  return (
    <DirCell
      {...p.press}
      data-node-id={n.id}
      data-node-kind={n.kind}
      data-drag={p.drag}
      icon={n.kind === 'FOLDER' ? (n.ownerNickname ? mdiFolderAccount : mdiFolder) : mdiConsole}
      tone={n.kind === 'FOLDER' ? 'warning' : 'primary'}
      name={n.name}
      checking={p.checking}
      checked={p.checked}
      focused={p.focused}
      sx={p.cut ? { opacity: 0.45 } : undefined}
      action={
        n.kind === 'FOLDER' ? (
          <DgBtn side="l" tone="warning" data-act="open-card" title="새 카드에서 열기" disabled={!p.canOpen} onClick={p.onOpenCard}>
            새 카드
          </DgBtn>
        ) : (
          <DgBtn side="l" tone="primary" data-act="exec" title="새 터미널 카드에서 실행" disabled={!p.canExec} onClick={p.onExec}>
            <MdiIcon path={mdiPlay} size={11} />
            실행
          </DgBtn>
        )
      }
      menu={
        <Contain>
          <RowMenu items={p.items} onAct={p.onAct} head={<InfoRows name={n.name} rows={p.info} />} />
        </Contain>
      }
      right={
        p.runs.length > 0 && (
          <DgLbl side="r" data-runs={p.runs.length} tone={live ? 'success' : 'text'} solid={live > 0} title={`이 스크립트의 터미널 — ${runsText(p.runs)}`} onClick={label(p.onRuns)}>
            <MdiIcon path={mdiPlay} size={10} />
            {p.runs.length}
          </DgLbl>
        )
      }
      left={
        n.deviceKey &&
        dev && (
          // title은 감싼 칸에: DgLbl은 누를 수 없을 때(span) 남은 속성을 안 넘김
          <Box component="span" title={dev.title} data-device-lbl={n.deviceKey} sx={{ display: 'flex' }}>
            <DgLbl side="l" tone={dev.online ? 'success' : 'text'} onClick={dev.onEdit ? label(() => dev.onEdit!()) : undefined}>
              <Dot on={dev.online > 0} size={5} />
              <span className="k">{n.deviceKey}</span>
              {dev.online || ''}
            </DgLbl>
          </Box>
        )
      }
    />
  )
}
