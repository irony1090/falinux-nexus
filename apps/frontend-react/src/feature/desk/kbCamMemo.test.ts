import { beforeEach, describe, expect, it } from 'vitest'
import { dropKbCam, kbCamOf, memoCam, putMemo, saveKbCam, seen, toMemo, type KbCamMemo } from './kbCamMemo'

const AREA = { w: 390, top: 0, bottom: 464 } // 폰 390x844, 키보드 340 + 키 줄 40
const CARD = { x: 100, y: 200, w: 720, h: 448 }

describe('kbCamMemo', () => {
  it('저장한 카메라를 같은 자리에서 그대로 돌려줌', () => {
    const k = { s: 0.8, tx: -90, ty: -150 }
    const m = toMemo(CARD, k, AREA, 1)!
    expect(m).toMatchObject({ s: 0.8, ox: -10, oy: 10, w: 720, h: 448, vw: 390 })
    const back = memoCam(m, CARD, AREA) as { s: number; tx: number; ty: number }
    expect(back.s).toBe(0.8)
    expect(back.tx).toBeCloseTo(-90)
    expect(back.ty).toBeCloseTo(-150)
  })

  it('카드가 옮겨지면 카드의 화면 자리가 같게 따라감', () => {
    const m = toMemo(CARD, { s: 0.8, tx: -90, ty: -150 }, AREA, 1)!
    const moved = { ...CARD, x: 1000, y: -300 }
    const k = memoCam(m, moved, AREA) as { s: number; tx: number; ty: number }
    expect(moved.x * k.s + k.tx).toBeCloseTo(-10)
    expect(moved.y * k.s + k.ty).toBeCloseTo(10)
  })

  it('보이는 영역 위 끝이 달라지면 그만큼 따라감(iOS 화면 밀림)', () => {
    const m = toMemo(CARD, { s: 0.8, tx: -90, ty: -150 }, AREA, 1)!
    const k = memoCam(m, CARD, { ...AREA, top: 60, bottom: 524 }) as { ty: number }
    expect(CARD.y * 0.8 + k.ty).toBeCloseTo(70)
  })

  it('카드 크기가 바뀌면 drop, 화면 폭이 다르면 이번만 안 씀', () => {
    const m = toMemo(CARD, { s: 0.8, tx: -90, ty: -150 }, AREA, 1)!
    expect(memoCam(m, { ...CARD, w: 800 }, AREA)).toBe('drop')
    expect(memoCam(m, { ...CARD, h: 400 }, AREA)).toBe('drop')
    expect(memoCam(m, CARD, { ...AREA, w: 430 })).toBeUndefined()
  })

  it('카드가 보이는 영역 밖이면 저장도 적용도 안 함', () => {
    expect(seen(CARD, { s: 0.8, tx: -90, ty: -150 }, AREA)).toBe(true)
    expect(toMemo(CARD, { s: 0.8, tx: 2000, ty: -150 }, AREA, 1)).toBeUndefined() // 오른쪽 밖
    expect(toMemo(CARD, { s: 0.8, tx: -90, ty: 290 }, AREA, 1)).toBeUndefined() // 키보드 뒤(위 끝이 450, 14px만 보임)
    const m: KbCamMemo = { s: 0.8, ox: -10, oy: 440, w: 720, h: 448, vw: 390, t: 1 }
    expect(memoCam(m, CARD, AREA)).toBeUndefined()
    expect(memoCam(m, CARD, { ...AREA, bottom: 504 })).toMatchObject({ s: 0.8 }) // 키 줄이 없어져 영역이 커지면 다시 씀
  })

  it('작은 카드는 카드 크기만큼만 겹치면 보이는 것', () => {
    expect(seen({ x: 0, y: 0, w: 100, h: 100 }, { s: 0.3, tx: 10, ty: 10 }, AREA)).toBe(true)
  })

  it('상한을 넘으면 오래된 것부터 지움', () => {
    const m = (t: number): KbCamMemo => ({ s: 1, ox: 0, oy: 0, w: 1, h: 1, vw: 390, t })
    let all = {}
    for (let i = 1; i <= 3; i++) all = putMemo(all, String(i), m(i), 3)
    all = putMemo(all, '9', m(10), 3)
    expect(Object.keys(all).sort()).toEqual(['2', '3', '9'])
    all = putMemo(all, '2', m(11), 3) // 있는 카드 갱신 = 개수 그대로
    expect(Object.keys(all).sort()).toEqual(['2', '3', '9'])
  })
})

describe('kbCamMemo 화면 폭마다 따로(KQ2)', () => {
  const mem = new Map<string, string>()
  beforeEach(() => {
    mem.clear()
    globalThis.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } as Storage
  })
  const card = { ...CARD, id: '7' }
  const BIG = { w: 884, top: 0, bottom: 1200 } // 펼친 화면
  it('접음·펼침 기억이 서로 덮지 않음', () => {
    saveKbCam(card, { s: 0.8, tx: -90, ty: -150 }, AREA)
    saveKbCam(card, { s: 1, tx: -60, ty: -100 }, BIG)
    expect(kbCamOf(card, AREA)).toMatchObject({ s: 0.8 })
    expect(kbCamOf(card, BIG)).toMatchObject({ s: 1 })
    expect(kbCamOf(card, { ...AREA, w: 391 })).toMatchObject({ s: 0.8 }) // 1px 차이는 같은 폭
  })
  it('예전 모양(카드 id 키)도 읽고, 저장하면 새 키로 바뀜', () => {
    const old = toMemo(CARD, { s: 0.8, tx: -90, ty: -150 }, AREA, 1)!
    mem.set('nexus.user.desk.kbCam', JSON.stringify({ 7: old }))
    expect(kbCamOf(card, AREA)).toMatchObject({ s: 0.8 })
    expect(kbCamOf(card, BIG)).toBeUndefined()
    saveKbCam(card, { s: 0.9, tx: -90, ty: -150 }, AREA)
    expect(Object.keys(JSON.parse(mem.get('nexus.user.desk.kbCam')!))).toEqual(['7@390'])
  })
  it('다른 폭에서 저장·지워도 예전 모양 기억(다른 폭)은 남음', () => {
    const old = toMemo(CARD, { s: 0.8, tx: -90, ty: -150 }, AREA, 1)!
    mem.set('nexus.user.desk.kbCam', JSON.stringify({ 7: old }))
    saveKbCam(card, { s: 1, tx: -60, ty: -100 }, BIG)
    dropKbCam('7', 884)
    expect(Object.keys(JSON.parse(mem.get('nexus.user.desk.kbCam')!))).toEqual(['7'])
    expect(kbCamOf(card, AREA)).toMatchObject({ s: 0.8 })
  })
  it('폭을 주면 그 폭만 지우고, 카드 크기가 바뀌면 모든 폭을 지움', () => {
    saveKbCam(card, { s: 0.8, tx: -90, ty: -150 }, AREA)
    saveKbCam(card, { s: 1, tx: -60, ty: -100 }, BIG)
    dropKbCam('7', 390)
    expect(kbCamOf(card, AREA)).toBeUndefined()
    expect(kbCamOf(card, BIG)).toMatchObject({ s: 1 })
    expect(kbCamOf({ ...card, w: 800 }, BIG)).toBeUndefined()
    expect(mem.get('nexus.user.desk.kbCam')).toBe('{}')
  })
})
