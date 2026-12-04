import { mdiContentCopy, mdiDownload, mdiUpload } from '@mdi/js'
import type { TransferInfo } from '@/feature/worker/api/transfer.api'
import { sizeText } from '@/feature/worker/util/workerDir'

// 전송 한 줄의 글자·%(Vue worker/util/transfer.util.ts를 옮김)

const PHASE_TEXT: Record<TransferInfo['phase'], string> = { upload: '올리는 중', send: '장비로 보내는 중', download: '내려받는 중' }
const CODE_TEXT: Record<string, string> = { exists: '같은 이름 파일 있음', is_dir: '같은 이름 폴더 있음', no_parent: '받을 폴더 없음', bad_path: '잘못된 경로' }
export const KIND_ICON: Record<TransferInfo['kind'], string> = { upload: mdiUpload, download: mdiDownload, copy: mdiContentCopy }

// 한 줄 단계 표시 — Q25(진행률 구간)
export const transferLabel = (t: TransferInfo) => {
  switch (t.state) {
    case 'done': return '완료'
    case 'aborted': return '중단됨'
    case 'failed': return CODE_TEXT[t.code ?? ''] ?? '실패'
  }
  return PHASE_TEXT[t.phase]
}

// 크기를 모르면(zip) undefined — 진행 막대는 움직이는 막대
export const transferPercent = (t: TransferInfo) => (t.state === 'done' ? 100 : t.size < 0 ? undefined : t.size ? Math.floor((t.done * 100) / t.size) : 0)

// 크기를 모르면 옮긴 양만
export const transferSize = (t: TransferInfo) => sizeText(t.size < 0 ? t.done : t.size)

export const transferDest = (t: TransferInfo) => `${t.fromKey ? `${t.fromKey} → ` : ''}${t.instanceKey} : ${t.dir}`

// 아래 줄 알약에 보일 수
export const transferCounts = (list: readonly TransferInfo[]) => ({
  running: list.filter((t) => t.state === 'running').length,
  failed: list.filter((t) => t.state === 'failed').length,
})
