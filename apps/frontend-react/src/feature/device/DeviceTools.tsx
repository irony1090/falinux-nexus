import { Box, ListItemText, Menu, MenuItem } from '@mui/material'
import { mdiClose, mdiConsole, mdiContentCopy, mdiDownload, mdiFilePlusOutline, mdiUpload } from '@mdi/js'
import { useState, useSyncExternalStore } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { transfersStore, type DeviceSpot } from '@/feature/worker/store/transfers'
import { instanceLabel, useWorkerRoster } from '@/feature/worker/store/roster'
import { HScroll } from '@/feature/desk/component/dir/HScroll'

// 장비 카드 경로 줄 도구: 선택 묶음 | 접속 점·셸·새 파일 | 오른쪽 벽 끝 올리기. 좁으면 가운데 묶음만 가로 스크롤(HScroll)

interface Props {
  cardId: number
  online: boolean
  selCount: number
  canDownload: boolean
  canSend: boolean // 내려받을 수 있고 고른 것에 파일이 있음
  canShell: boolean // 셸·새 파일
  canUpload: boolean
  onDownload(): void
  onSend(dst: DeviceSpot): void
  onClear(): void
  onShell(): void
  onNewFile(): void
  onUpload(): void
}

const icon = { minWidth: 34 } as const

export function DeviceTools(p: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <HScroll>
        {p.selCount > 0 && (
          <CtGroup data-sel-bar="">
            <CtSeg tone="txt">{p.selCount}개</CtSeg>
            <CtSeg data-tool="download" title="내려받기(여러 개·폴더는 zip)" aria-label="내려받기" disabled={!p.canDownload} onClick={p.onDownload} sx={icon}>
              <MdiIcon path={mdiDownload} />
            </CtSeg>
            <CtSeg data-tool="send" title="다른 장비로 보내기(파일만)" aria-label="다른 장비로 보내기" disabled={!p.canSend} onClick={(e) => setAnchor(e.currentTarget)} sx={icon}>
              <MdiIcon path={mdiContentCopy} size={15} />
            </CtSeg>
            <CtSeg data-tool="clear" title="선택 해제" aria-label="선택 해제" onClick={p.onClear} sx={icon}>
              <MdiIcon path={mdiClose} />
            </CtSeg>
          </CtGroup>
        )}
        <CtGroup>
          <CtSeg title={p.online ? '접속 중' : '접속 끊김'} data-online={p.online ? '1' : '0'}>
            <Box component="i" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: p.online ? 'success.main' : 'action.disabled' }} />
          </CtSeg>
          <CtSeg data-tool="shell" title="여기서 셸 열기(새 터미널 카드)" aria-label="여기서 셸" disabled={!p.canShell} onClick={p.onShell} sx={icon}>
            <MdiIcon path={mdiConsole} size={15} />
          </CtSeg>
          <CtSeg data-tool="new-file" title="새 파일(편집기로 열기)" aria-label="새 파일" disabled={!p.canShell} onClick={p.onNewFile} sx={icon}>
            <MdiIcon path={mdiFilePlusOutline} size={15} />
          </CtSeg>
        </CtGroup>
      </HScroll>
      <CtGroup edge="r">
        <CtSeg tone="primary" data-tool="upload" title="이 폴더에 올리기" disabled={!p.canUpload} onClick={p.onUpload} sx={{ '&.Mui-disabled': { opacity: 0.4 } }}>
          <MdiIcon path={mdiUpload} size={15} />
          올리기
        </CtSeg>
      </CtGroup>
      <SendMenu cardId={p.cardId} anchor={anchor} onClose={() => setAnchor(null)} onSend={p.onSend} />
    </>
  )
}

// 받을 곳 = 탁자에 열린 다른 장비 카드가 보는 폴더(올릴 수 있을 때만, Q34(worker 간 전송 시작 방법))
function SendMenu({ cardId, anchor, onClose, onSend }: { cardId: number; anchor: HTMLElement | null; onClose(): void; onSend(dst: DeviceSpot): void }) {
  const spots = useSyncExternalStore(transfersStore.subscribe, () => transfersStore.get().spots)
  const { devices } = useWorkerRoster()
  const targets = Object.values(spots).filter((s) => s.cardId !== cardId)
  return (
    // onClick 멈춤: 메뉴·바깥 덮개 누름이 React 트리를 타고 경로 줄로 가면 경로 입력이 열림
    <Menu anchorEl={anchor} open={!!anchor} onClose={onClose} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} slotProps={{ list: { dense: true } }}>
      {targets.map((s) => (
        <MenuItem
          key={s.cardId}
          data-send-target={s.cardId}
          onClick={() => {
            onClose()
            onSend(s)
          }}
        >
          <ListItemText primary={instanceLabel(devices, s.instance) ?? s.instance} secondary={s.dir} />
        </MenuItem>
      ))}
      {!targets.length && <MenuItem disabled>탁자에 받을 장비 카드가 없습니다</MenuItem>}
    </Menu>
  )
}
