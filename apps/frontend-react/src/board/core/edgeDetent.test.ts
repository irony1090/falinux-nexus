import { describe, expect, it } from 'vitest'
import { ED_PUSH as P, edgeLines, edgePress, edgeStays, edgeStep, newEdge, type EdgeLines } from './edgeDetent'

const run = (pos: number, ds: number[], lines: EdgeLines, gap = 16, e = newEdge(), pass = false) => {
  let t = 1000, hits = 0
  for (const d of ds) {
    const r = edgeStep(e, pos, d, lines, (t += gap), pass)
    if (r.hit) hits++
    pos += r.d
  }
  return { pos, hits, e }
}

describe('edgeStep', () => {
  const L: EdgeLines = [0, 500]
  it('선을 안 지나면 그대로', () => expect(run(100, [-50], L)).toMatchObject({ pos: 50, hits: 0 }))
  it('지나면 선에 멈추고 넘친 양은 버림', () => expect(run(100, [-130], L)).toMatchObject({ pos: 0, hits: 1 }))
  it('문턱까지 머물고 넘친 만큼 나감', () => {
    expect(run(100, [-100, -P / 2, -P / 2], L).pos).toBe(0)
    expect(run(100, [-100, -P / 2, -P / 2 - 20], L).pos).toBe(-20)
    expect(run(100, [-100, P / 2, P / 2 + 20], L).pos).toBe(20)
  })
  it('쉬면 밀어 둔 양을 잊음', () => expect(run(100, [-100, -P / 2 - 10, -P / 2 - 10], L, 500).pos).toBe(0))
  it('밖에서 들어올 때도 걸림', () => expect(run(-100, [150], L)).toMatchObject({ pos: 0, hits: 1 }))
  it('선 위·24 안에서 출발하면 안 걸림, 벗어났다 돌아오면 걸림', () => {
    expect(run(0, [-10, 20], L)).toMatchObject({ pos: 10, hits: 0 })
    expect(run(10, [-20], L).hits).toBe(0)
    expect(run(0, [-30, 40], L)).toMatchObject({ pos: 0, hits: 1 })
  })
  it('풀린 직후 24 안에서 떨면 다시 안 걸림', () => expect(run(100, [-100, -P - 10, 20], L)).toMatchObject({ pos: 10, hits: 1 }))
  it('걸린 채 떼고 다시 눌러도 양쪽 다 걸림, 누를 때마다 0부터', () => {
    for (const dir of [1, -1]) {
      const e = edgePress(run(100, [-100, -P / 2], L).e)
      expect(run(0, [dir * (P - 10)], L, 16, e).pos).toBe(0)
      const e2 = edgePress(e)
      expect(run(0, [dir * (P - 10), dir * 30], L, 16, e2).pos).toBe(dir * 20)
    }
  })
  it('안 걸린 채 새로 누르면 새 출발', () => expect(edgePress(run(0, [-10], L).e)).toEqual(newEdge()))
  it('뗄 때: 걸린 채 누른 것은 빨라도 머묾, 이번에 걸린 것은 느릴 때만', () => {
    const { e } = run(100, [-100], L)
    expect([edgeStays(e, 300), edgeStays(e, 2000), edgeStays(edgePress(e), 2000), edgeStays(newEdge(), 0)]).toEqual([true, false, true, false])
  })
  it('카메라가 밖에서 바뀌면 걸림을 버림', () => {
    const { e } = run(100, [-100], L)
    expect(run(5, [-20], L, 16, e)).toMatchObject({ pos: -15, hits: 0 })
  })
  it('빠른 관성은 지나감, 걸린 채여도', () => {
    expect(run(100, [-150], L, 16, newEdge(), true)).toMatchObject({ pos: -50, hits: 0 })
    const { e } = run(100, [-100], L)
    expect(run(0, [-15], L, 16, e, true).pos).toBe(-15)
  })
  it('거의 겹친 두 선은 한 번만', () => expect(run(100, [-100, -P - 20, -30], [0, -10])).toMatchObject({ pos: -50, hits: 1 }))
  it('선이 없으면 그대로', () => expect(edgeStep(newEdge(), 0, 7, undefined, 0)).toEqual({ d: 7 }))
})

describe('edgeLines', () => {
  const vp = { w: 1000, h: 832 }, r = { x: 100, y: 50, w: 500, h: 200 }
  it('다른 축으로 화면 밖이면 선 없음', () => {
    expect(edgeLines({ s: 1, tx: 0, ty: 900 }, r, vp, 32).x).toBeUndefined()
    expect(edgeLines({ s: 1, tx: 1000, ty: 0 }, r, vp, 32).y).toBeUndefined()
  })
})
