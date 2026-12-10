import { mdiConsole, mdiFolder, mdiFolderNetwork, mdiImageOutline, mdiMovieOpenOutline, mdiPlus, mdiServer, mdiViewDashboardOutline } from '@mdi/js'
import type { Card, CardKind } from './api/desk.api'

// 카드 종류 표(프론트). 서버 internal/supervisor/board/kind.go와 같게 — 종류를 비교하지 말고 능력으로 묻는다(MEMORY "타일 종류")
export interface KindInfo {
  label: string
  icon: string // mdi 경로
  canParent: boolean // 다른 카드를 열 수 있음
  closable: boolean // 닫기 버튼(모아 보기 카드는 못 닫음)
  holdsProc: boolean // process를 담음(닫기 = 각자 닫음)
  min: { w: number; h: number } // 서버 최소 크기
  def: { w: number; h: number } // 서버 기본 크기(끌어 놓아 열 자리 미리보기)
}

export const KINDS: Record<CardKind, KindInfo> = {
  root: { label: '모아 보기', icon: mdiViewDashboardOutline, canParent: true, closable: false, holdsProc: false, min: { w: 240, h: 160 }, def: { w: 420, h: 480 } },
  folder: { label: '폴더', icon: mdiFolder, canParent: true, closable: true, holdsProc: false, min: { w: 240, h: 160 }, def: { w: 480, h: 420 } },
  device: { label: '장비 디렉토리', icon: mdiFolderNetwork, canParent: true, closable: true, holdsProc: false, min: { w: 240, h: 160 }, def: { w: 560, h: 420 } },
  image: { label: '이미지', icon: mdiImageOutline, canParent: false, closable: true, holdsProc: false, min: { w: 160, h: 120 }, def: { w: 480, h: 360 } },
  video: { label: '영상', icon: mdiMovieOpenOutline, canParent: false, closable: true, holdsProc: false, min: { w: 240, h: 160 }, def: { w: 640, h: 400 } },
  terminal: { label: '터미널', icon: mdiConsole, canParent: false, closable: true, holdsProc: true, min: { w: 320, h: 200 }, def: { w: 720, h: 450 } },
  // 내 장비 카드(주인만 보임): 모아 보기 카드 `내 장비` 탭에서 엶 — 몸통 = 내 장비 페이지 카드(feature/member)
  devinfo: { label: '장비 상세', icon: mdiServer, canParent: false, closable: true, holdsProc: false, min: { w: 368, h: 288 }, def: { w: 480, h: 432 } },
  devnew: { label: '장비 등록', icon: mdiPlus, canParent: false, closable: true, holdsProc: false, min: { w: 368, h: 288 }, def: { w: 480, h: 432 } },
}

export const GRID = 16 // 최소 이동·크기 단위(약속-5, 12-01 사용자 16px)
export const CARD_MAX = 4000 // 서버 최대 크기

// 보드 크기 한도: 최소는 격자 배수로 올림(격자에 맞춘 크기가 서버 최소보다 작아 서버가 다시 늘리지 않게)
export const sizeLimit = (kind: CardKind) => {
  const m = KINDS[kind].min, up = (v: number) => Math.ceil(v / GRID) * GRID
  return { minW: up(m.w), minH: up(m.h), maxW: CARD_MAX, maxH: CARD_MAX }
}

export const LEVEL = { view: 10, operate: 20, edit: 30, owner: 40 } as const

const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p

// 폴더 없는 주인 전용 장비·이미지·영상 카드(nodeId 없음) — 구역 위에 놓여도 구역 사람에게 안 감(서버 Kind.Folderless, REF-root-devices.md)
export const folderless = (c: Pick<Card, 'kind' | 'nodeId'>) => (c.kind === 'device' || c.kind === 'image' || c.kind === 'video') && c.nodeId === null

// 머리 띠 제목. 폴더 이름·장비 이름은 F4(폴더·장비·이미지·영상 카드)에서 노드·장비 정보를 읽어 바꿈
export type CardTitle = { main: string; sub?: string; auto?: string }

// 주인이 붙인 이름이 있으면 그것이 제목, 자동 제목은 auto(툴팁)로 남긴다
export const withName = (c: Card, t: CardTitle): CardTitle => (c.name ? { main: c.name, sub: t.sub, auto: t.main } : t)

export const cardTitle = (c: Card): CardTitle => withName(c, autoTitle(c))

function autoTitle(c: Card): CardTitle {
  switch (c.kind) {
    case 'root':
      return { main: '모아 보기' }
    case 'folder':
      return c.nodeId === null ? { main: '내 루트' } : { main: `폴더 ${c.nodeId}` }
    case 'device':
      return { main: c.instance ?? '장비', sub: c.path || '/' }
    case 'image':
    case 'video':
      return { main: baseName(c.path ?? ''), sub: c.instance ?? undefined }
    case 'terminal':
      return { main: '터미널', sub: c.processUid?.slice(0, 8) }
    case 'devinfo':
      return { main: c.instance ?? '장비', sub: '내 장비' }
    case 'devnew':
      return { main: '장비 등록', sub: '내 장비' }
  }
}
