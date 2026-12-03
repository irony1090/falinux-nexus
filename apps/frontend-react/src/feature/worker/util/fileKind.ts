import { mdiImageOutline, mdiMovieOpenOutline } from '@mdi/js'

// V1(확장자) — 서버 workerFile.go viewTypes와 같은 목록. 두 번 누름·칸 메뉴 "보기"가 같이 씀(REF-file-view.md)
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'])
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov'])

export type ViewKind = 'image' | 'video'

export const fileName = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)

export const viewKindOf = (path: string): ViewKind | undefined => {
  const name = fileName(path)
  const i = name.lastIndexOf('.')
  if (i <= 0) return undefined
  const ext = name.slice(i + 1).toLowerCase()
  return IMAGE_EXT.has(ext) ? 'image' : VIDEO_EXT.has(ext) ? 'video' : undefined
}

export const viewIcon = (path: string) => (viewKindOf(path) === 'video' ? mdiMovieOpenOutline : mdiImageOutline)
