// 보드 공통 타입. 보드는 탁자·DB·API를 모른다(REF-util-board.md G3).

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

/** 보드 위 항목 하나의 배치. 내용은 사용처가 renderItem으로 그린다. */
export interface BoardItem extends Rect {
  id: string
  z: number
  instant?: boolean // 자리가 바뀌어도 부드럽게 옮기지 않음(사용처가 매 프레임 자리를 줌, 예: 창을 따라가는 흐림)
  follow?: string // 대장 항목 id: 대장이 끌리면 같이 움직이고, 이 항목을 집으면 대장을 집는다(한 단계만)
  limit?: { minW: number; minH: number; maxW: number; maxH: number } // 이 항목만의 크기 한도(없으면 보드 size)
}

/** 카메라: 화면 = 보드 좌표 * s + (tx, ty) */
export interface Cam { s: number; tx: number; ty: number }

export type LineStyle = 'elbow' | 'curve' | 'straight'

/** 연결선. anchor = from 항목 안 `data-board-anchor` 값, 목록이면 보이는 첫 값(없으면 항목 가장자리에서 나감). toAnchor = 끝 쪽 같은 방식 */
export interface BoardEdge {
  id: string
  from: string
  to: string
  anchor?: string | readonly string[]
  toAnchor?: string // 선 끝 = to 항목 안 `data-board-anchor` 요소(없거나 안 보이면 항목 가장자리)
  dashed?: boolean
  over?: boolean // 카드 위 층에 그림(기본 = 카드 아래)
  dim?: boolean // 닿는 항목이 focus가 아니면 늘 흐리게(focus가 비어 있어도)
  hot?: boolean // 강조(굵게·진하게 + 흐르는 점선 = look.edge.dashHot·flowMs), 예: 글귀에 마우스를 올림
  // 끝이 이 보드 항목이 아님(탁자 위 창, 창 안 보드 카드 등) = 그 DOM 요소 사각형. from·to 이름은 focus 판정용으로 그대로 씀.
  // clip = 그 요소가 이 영역 밖이면 영역 가장자리에 붙임(창 안 카드가 창 밖으로 스크롤됨). 있으면 매 프레임 다시 잼(창 안 카메라는 이 보드 렌더를 안 거침)
  fromEl?: () => EdgeEnd | undefined
  toEl?: () => EdgeEnd | undefined
}

export interface EdgeEnd { el: Element | null | undefined; clip?: Element | null }

export type BoardMode = 'edit' | 'view'
