import { mdiDeleteOutline, mdiDownload } from '@mdi/js'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { fileUrl, modeText, openDownload, type Ref, type UpdFile } from '../api/updater.api'
import { isExec } from '../hook/useUpdActions'
import { dimSx, monoSx, stop } from './parts'

// 파일 행 오른쪽 묶음 [실행 권한 | 755 | 받기 | 삭제](Files·공용 묶음 카드)
export function FileActs({ bundle, file, disabled, onExec, onMode, onDelete }: { bundle: Ref; file: UpdFile; disabled: boolean; onExec(): void; onMode(): void; onDelete(): void }) {
  const exec = isExec(file)
  return (
    <CtGroup edge="r" size="sm" onClick={stop} sx={{ ml: 'auto' }}>
      <CtSeg
        data-act="exec"
        tone={exec ? 'accent' : 'plain'}
        aria-pressed={exec}
        title={exec ? '실행 권한 끄기(장비에 깔릴 때 실행 비트 뺌, 지금 실행하지 않음)' : '실행 권한 켜기(장비에 깔릴 때 실행 비트 줌, 지금 실행하지 않음)'}
        disabled={disabled}
        sx={exec ? undefined : dimSx}
        onClick={onExec}
      >
        실행 권한
      </CtSeg>
      <CtSeg data-act="mode" title="권한(8진수)" disabled={disabled} sx={monoSx} onClick={onMode}>
        {modeText(file.mode)}
      </CtSeg>
      <CtSeg data-act="download" title="받기" aria-label="받기" onClick={() => openDownload(fileUrl(bundle, file.path))}>
        <MdiIcon path={mdiDownload} size={15} />
      </CtSeg>
      <CtSeg data-act="delete-file" tone="error" title="삭제" aria-label="삭제" disabled={disabled} onClick={onDelete}>
        <MdiIcon path={mdiDeleteOutline} size={15} />
      </CtSeg>
    </CtGroup>
  )
}
