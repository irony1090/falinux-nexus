import { flingCard } from './zone.store'

// FL(던져 맞추기): 던진 카드를 공유 구역 칸에 자석 배치 — 규칙 = vault REF-fling.md
export type FlingSide = 'l' | 'r' | 't' | 'b' // 맞출 1/2 쪽(안에서 던짐 = 진행 방향 쪽, 밖에서 = 들어간 벽 쪽)
export type FlingTilt = -1 | 0 | 1 // 던진 방향 기울기: -1 = 위·왼쪽, +1 = 아래·오른쪽, 0 = 기준 각도 안쪽

// 처리했으면 true(부른 쪽은 자리 저장을 하지 않음). false = 못 놓음 -> 그냥 놓기로
export const flingIntoZone = (cardId: number, zoneId: number, side: FlingSide, tilt: FlingTilt): boolean => flingCard(cardId, zoneId, side, tilt)
