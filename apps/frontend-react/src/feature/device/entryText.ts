import type { DirEntry } from '@/feature/worker/api/worker.api'
import { viewKindOf } from '@/feature/worker/util/fileKind'
import { isDirLike, isFileLike, sizeText, timeText } from '@/feature/worker/util/workerDir'

// 장비 목록 칸 하나를 어떻게 보여 주고 열지(Vue DeviceTileBody.vue를 옮김)

// 이미지·영상으로 볼 경로. 링크는 이름에 확장자가 없으면 원본 경로로(서버가 확장자로 형식을 고름)
export const viewPath = (e: DirEntry) =>
  !isFileLike(e) ? undefined : viewKindOf(e.path) ? e.path : e.targetPath && viewKindOf(e.targetPath) ? e.targetPath : undefined

// 두 번 누름 = 들어가기 / 실행 / 보기 카드 / 텍스트면 편집기(probe)
export type OpenAs = 'enter' | 'run' | 'view' | 'probe' | 'none'
export const openAs = (e: DirEntry): OpenAs => (isDirLike(e) ? 'enter' : e.exec ? 'run' : viewPath(e) ? 'view' : isFileLike(e) ? 'probe' : 'none')

// 끊긴 링크는 받을 게 없음
export const downloadable = (e: DirEntry) => e.kind !== 'link' || !!e.targetPath

export const kindText = (e: DirEntry) => {
  if (e.kind === 'dir') return '디렉토리'
  if (e.kind === 'link') return !e.targetPath ? '끊긴 링크' : e.targetDir ? '링크 → 디렉토리' : '링크 → 파일'
  return e.exec ? '실행 파일' : '파일'
}

// 칸 메뉴 맨 위 정보 칸(크기·수정 시각·링크 원본은 여기서만 보임)
export const infoRows = (e: DirEntry): [string, string][] => {
  const rows: [string, string][] = [['종류', kindText(e)]]
  if (e.kind === 'link') rows.push(['원본', e.targetPath ?? `${e.linkTarget ?? ''} (없음)`])
  if (e.kind === 'file') rows.push(['크기', sizeText(e.size)])
  if (e.modTime) rows.push(['수정', timeText(e.modTime)])
  return rows
}
