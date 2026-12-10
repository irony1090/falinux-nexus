import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import type { SnapSlot, SplitDir } from '../api/desk.api'
import { fling, type FlingPlan, type Placed } from './fling'
import type { FlingSide, FlingTilt } from './flingZone'
import { slotIn } from './snap'

// 서버 internal/supervisor/board/fling_test.go와 같은 파일을 읽는다 — 규칙이 한쪽만 바뀌면 둘 중 하나가 깨진다
interface Case { name: string; dir: SplitDir; others: Placed[]; side: FlingSide; tilt: FlingTilt; from: SnapSlot | ''; want: { dir: SplitDir; slot: SnapSlot; moves: Placed[]; free: number[]; out: number } }
const cases: Case[] = JSON.parse(readFileSync(resolve(__dirname, '../../../../../core/internal/supervisor/board/testdata/fling.json'), 'utf8'))

it('시험 값 파일을 읽음', () => expect(cases.length).toBeGreaterThan(20))

it.each(cases.map((c) => [c.name, c] as const))('fling: %s', (_name, c) => {
  const got: FlingPlan = fling(c.dir, c.others, c.side, c.tilt, c.from || null)
  expect({ ...got, out: got.out ?? 0 }).toEqual(c.want)
  for (const slot of [got.slot, ...got.moves.map((m) => m.slot)]) expect(slotIn(got.dir, slot)).toBe(true) // 결과 칸은 모두 결과 방향의 칸
})
