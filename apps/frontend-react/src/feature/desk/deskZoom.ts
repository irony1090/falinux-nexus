import type { Zoom } from '@/board'

// 탁자 배율 한도는 여기 한 곳(ZM1): Board의 zoom · 배율 칸 · 화면 위치 · 폰 키보드 맞춤이 같이 읽음
export const DESK_ZOOM: Zoom = { min: 0.2, max: 1.25 }
