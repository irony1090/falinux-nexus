import { mdiPlay, mdiArrowTopRight } from '@mdi/js'
import type { SyntheticEvent } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import { DgBtn, DgLbl, DirCell, DirGrid } from '@/feature/desk/component/dir/DirGrid'
import { InfoRows, RowMenu, type RowMenuItem } from '@/feature/desk/component/dir/RowMenu'
import type { useItemPress } from '@/feature/desk/component/dir/useItemPress'
import type { DirEntry } from '@/feature/worker/api/worker.api'
import { entryIcon, isDirLike } from '@/feature/worker/util/workerDir'
import { infoRows } from './entryText'

export type EntryAct = 'select' | 'execPreset' | 'view' | 'edit' | 'download' | 'goto'

interface Props {
  entries: readonly DirEntry[]
  selected: ReadonlySet<string>
  selecting: boolean
  press: ReturnType<typeof useItemPress<DirEntry, string>>
  canRun: boolean
  menuItems(e: DirEntry): RowMenuItem<EntryAct>[]
  onAct(act: EntryAct, e: DirEntry): void
  onRun(e: DirEntry): void
  onContext(ev: React.MouseEvent, e: DirEntry): void
  onDown?(ev: React.PointerEvent, e: DirEntry): void // 칸 끌기(F4-5c(장비 칸 끌기))
  moving?: ReadonlySet<string> // 끄는 중인 칸(흐리게)
  lifted?: string // 터치로 길게 눌러 들린 칸(움직이면 끌기, 떼면 체크)
}

export const EntryHead = ({ entry }: { entry: DirEntry }) => <InfoRows name={entry.name} rows={infoRows(entry)} mono />

// 재발 방지: React 이벤트는 portal(⋮ 메뉴·바깥 덮개)에서도 칸으로 올라옴 -> 칸 DOM 안에서 난 것만 칸 누르기로
const own = (ev: SyntheticEvent) => ev.currentTarget.contains(ev.target as Node)

export function EntryGrid({ entries, selected, selecting, press, canRun, menuItems, onAct, onRun, onContext, onDown, moving, lifted }: Props) {
  return (
    <DirGrid>
      {entries.map((e) => {
        const broken = e.kind === 'link' && !e.targetPath
        return (
          <DirCell
            key={e.path}
            data-entry-path={e.path}
            data-entry-kind={e.kind}
            data-exec={e.exec ? '' : undefined}
            icon={entryIcon(e)}
            tone={isDirLike(e) ? 'warning' : broken ? 'error' : 'text'}
            dim={!isDirLike(e) && !e.exec}
            name={e.name}
            title={e.path}
            checking={selecting}
            checked={selected.has(e.path)}
            focused={press.focused === e.path}
            onClick={(ev) => own(ev) && press.onClick(ev, e)}
            onPointerDown={(ev) => {
              if (!own(ev)) return
              press.onPointerDown(ev, e)
              onDown?.(ev, e)
            }}
            data-drag={moving?.has(e.path) ? 'slot' : undefined}
            sx={moving?.has(e.path) ? { opacity: 0.4 } : lifted === e.path ? (t) => ({ scale: '1.06', '& .dg-box': { boxShadow: `0 6px 18px rgba(0,0,0,0.18), inset 0 0 0 1px ${t.palette.primary.main}` } }) : undefined}
            onPointerMove={press.onPointerMove}
            onPointerUp={press.cancelPress}
            onPointerCancel={press.cancelPress}
            onContextMenu={(ev) => own(ev) && onContext(ev, e)}
            action={
              e.exec && (
                <DgBtn side="l" tone="primary" data-act="exec" title="새 터미널 카드에서 실행" disabled={!canRun} onClick={() => onRun(e)}>
                  <MdiIcon path={mdiPlay} size={11} />
                  실행
                </DgBtn>
              )
            }
            menu={<RowMenu items={menuItems(e)} onAct={(a) => onAct(a, e)} head={<EntryHead entry={e} />} />}
            left={
              e.kind === 'link' &&
              (broken ? (
                <DgLbl side="l" tone="error">
                  ! 끊김
                </DgLbl>
              ) : (
                <DgLbl side="l" tone="info">
                  <MdiIcon path={mdiArrowTopRight} size={10} />
                  링크
                </DgLbl>
              ))
            }
          />
        )
      })}
    </DirGrid>
  )
}
