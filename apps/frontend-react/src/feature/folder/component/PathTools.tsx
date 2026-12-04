import { Box } from '@mui/material'
import { mdiClose, mdiContentCopy, mdiContentCut, mdiContentPaste, mdiDotsHorizontal, mdiFolderMoveOutline, mdiFolderNetwork, mdiPencilOutline, mdiPlus, mdiTrashCanOutline } from '@mdi/js'
import { Fragment, type MouseEvent, type ReactNode } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import type { ClipMode } from '../util/rules'
import { Dot } from './Dot'
import { HScroll } from '@/feature/desk/component/dir/HScroll'

// 폴더 카드 경로 줄 도구. 묶음은 쪼개지 않고, 맨 끝 묶음만 카드 오른쪽 벽에 붙어 곧게(찰떡, edge="r")

export type ToolGroup = { key: string; render(edge: 'r' | undefined): ReactNode }

// pinLast = 맨 끝 묶음(새로)은 늘 보이게 두고 앞 묶음만 가로 스크롤. 아니면 줄 전체를 가로 스크롤
export function ToolRow({ groups, pinLast }: { groups: ToolGroup[]; pinLast: boolean }) {
  const pinned = pinLast ? groups[groups.length - 1] : undefined
  const rest = pinned ? groups.slice(0, -1) : groups
  return (
    <>
      {rest.length > 0 && (
        <HScroll>
          {rest.map((g, i) => (
            <Fragment key={g.key}>{g.render(!pinned && i === rest.length - 1 ? 'r' : undefined)}</Fragment>
          ))}
        </HScroll>
      )}
      {pinned && (
        <Box key={pinned.key} sx={{ flex: 'none', display: 'flex' }}>
          {pinned.render('r')}
        </Box>
      )}
    </>
  )
}

// 꺼진 칸도 title(막는 이유)이 보이게
const keepTitle = { '&.Mui-disabled': { pointerEvents: 'auto' } } as const

// [● 장비 접속/명부 (상속) | 장비 디렉토리 열기]
export function DeviceChip(p: {
  edge?: 'r'
  deviceKey: string | null
  online: boolean
  count: string
  inherited: boolean
  title: string
  onEdit?(): void // 없으면 라벨만(편집 단계 미만)
  openDir?: { disabled: boolean; title: string; onOpen(): void }
}) {
  return (
    <CtGroup edge={p.edge}>
      <CtSeg data-tool="device" title={p.title} onClick={p.onEdit} sx={{ gap: '4px', fontSize: 11 }}>
        <Dot on={p.online} size={6} />
        <Box component="span" sx={{ maxWidth: 84, overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.4 }}>
          {p.deviceKey ?? '장비 없음'}
        </Box>
        {p.count && (
          <Box component="span" sx={(t) => ({ fontFamily: t.mono, color: p.online ? t.palette.success.main : undefined })}>
            {p.count}
          </Box>
        )}
        {p.inherited && <span>(상속)</span>}
      </CtSeg>
      {p.openDir && (
        <CtSeg data-tool="open-dir" tone={p.openDir.disabled ? 'plain' : 'success'} title={p.openDir.title} aria-label="장비 디렉토리 열기" disabled={p.openDir.disabled} onClick={p.openDir.onOpen} sx={keepTitle}>
          <MdiIcon path={mdiFolderNetwork} size={15} />
        </CtSeg>
      )}
    </CtGroup>
  )
}

// [붙여넣기 n | 클립보드 비우기]
export function PasteGroup(p: { edge?: 'r'; mode: ClipMode; count: number; label?: string; title: string; disabled: boolean; onPaste(): void; onClear(): void }) {
  return (
    <CtGroup edge={p.edge}>
      <CtSeg data-tool="paste" tone="accent" title={p.title} aria-label="붙여넣기" disabled={p.disabled} onClick={p.onPaste} sx={keepTitle}>
        <MdiIcon path={p.mode === 'cut' ? mdiFolderMoveOutline : mdiContentPaste} size={15} />
        {p.label && <span>{p.label}</span>}
        <span>{p.count}</span>
      </CtSeg>
      <CtSeg data-tool="clear-clip" title="클립보드 비우기" aria-label="클립보드 비우기" onClick={p.onClear}>
        <MdiIcon path={mdiClose} size={13} />
      </CtSeg>
    </CtGroup>
  )
}

export function NewGroup({ edge, disabled, onOpen }: { edge?: 'r'; disabled?: boolean; onOpen(e: MouseEvent<HTMLElement>): void }) {
  return (
    <CtGroup edge={edge}>
      <CtSeg data-tool="new" tone="primary" title="새로 만들기" disabled={disabled} onClick={onOpen}>
        <MdiIcon path={mdiPlus} size={15} />
        새로
      </CtSeg>
    </CtGroup>
  )
}

// 선택 묶음 [n개 | (1개: 이름·더보기) | 복사 | 잘라내기 | 삭제 | 해제] — 선택은 이 카드 것만(F4-Q4(선택 범위)). compact = 좁은 카드는 아이콘만
export function SelectBar(p: {
  edge?: 'r'
  compact: boolean
  count: number
  readOnly: boolean // 편집 단계 미만이 섞임 -> 잘라내기·삭제 비활성
  busy: boolean
  onRename?(): void // 1개일 때만
  onMore?(e: MouseEvent<HTMLElement>): void
  onCopy(): void
  onCut(): void
  onRemove(): void
  onExit(): void
}) {
  const none = p.count === 0
  const face = (text: string, icon: string) => (p.compact ? <MdiIcon path={icon} size={15} /> : text)
  const named = (title: string) => ({ title, 'aria-label': title })
  return (
    <CtGroup edge={p.edge} data-sel-bar="" sx={{ '& > *': { px: p.compact ? 0.75 : 0.875 } }}>
      <CtSeg tone="accent" data-sel-count={p.count}>{`${p.count}개`}</CtSeg>
      {p.onRename && (
        <CtSeg data-act="rename" {...named('이름 변경')} disabled={p.readOnly || p.busy} onClick={p.onRename}>
          {face('이름', mdiPencilOutline)}
        </CtSeg>
      )}
      {p.onMore && (
        <CtSeg data-act="more" {...named('더보기')} onClick={p.onMore}>
          <MdiIcon path={mdiDotsHorizontal} size={15} />
        </CtSeg>
      )}
      <CtSeg data-act="copy" {...named('복사')} disabled={none} onClick={p.onCopy}>
        {face('복사', mdiContentCopy)}
      </CtSeg>
      <CtSeg data-act="cut" {...named('잘라내기')} disabled={none || p.readOnly} onClick={p.onCut}>
        {face('잘라내기', mdiContentCut)}
      </CtSeg>
      <CtSeg data-act="remove" tone="error" {...named('삭제')} disabled={none || p.readOnly || p.busy} onClick={p.onRemove}>
        {face('삭제', mdiTrashCanOutline)}
      </CtSeg>
      <CtSeg data-act="done" {...named('선택 끝내기(Esc)')} onClick={p.onExit}>
        {face('해제', mdiClose)}
      </CtSeg>
    </CtGroup>
  )
}
