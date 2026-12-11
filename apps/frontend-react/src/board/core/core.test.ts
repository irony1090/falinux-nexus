import { describe, expect, it } from 'vitest'
import { clampToContent, expandCam, fit, reveal, toScreen, toWorld, zoomAt } from './camera'
import { dropTargetAt, innerRect } from './drop'
import { bounds, bringToFront, resizedFrom, snapResize, snapTo } from './layout'
import { clampRect, endClip, minusRect, route } from './route'
import { resizeCorner } from './place'
import { formatCam, parseCam, readUrl, writeUrl } from './url'

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6)

describe('camera', () => {
  it('toWorld와 toScreen은 서로 반대', () => {
    const k = { s: 1.7, tx: 33, ty: -12 }
    const w = toWorld(k, toScreen(k, { x: 10, y: 20 }))
    near(w.x, 10)
    near(w.y, 20)
  })

  it('zoomAt은 누른 화면 지점을 고정하고 한도를 지킨다', () => {
    const k = { s: 1, tx: 0, ty: 0 }
    const at = { x: 200, y: 100 }
    const z = zoomAt(k, 2, at)
    const before = toWorld(k, at), after = toWorld(z, at)
    near(before.x, after.x)
    near(before.y, after.y)
    expect(zoomAt(k, 100, at).s).toBe(2.5)
    expect(zoomAt(k, 0.001, at).s).toBe(0.2)
  })

  it('expandCam은 배율 1로 가리지 않는 폭 가운데·윗변 top에 둔다', () => {
    const r = { x: 100, y: 50, w: 400, h: 900 }
    expect(expandCam(r, { w: 1000, h: 800 }, { top: 80 })).toEqual({ s: 1, tx: 300 - 100, ty: 80 - 50 })
    expect(expandCam(r, { w: 1000, h: 800 }, { top: 80, right: 400 })).toEqual({ s: 1, tx: 100 - 100, ty: 30 }) // 서랍 400 = 보이는 폭 600의 가운데
    expect(expandCam(r, { w: 300, h: 800 }, { top: 0, left: 16 }).tx).toBe(16 - 100) // 좁으면 왼쪽 맞춤
    expect(expandCam(r, { w: 1000, h: 800 }, { top: 0 }, { min: 0.2, max: 0.8 }).s).toBe(0.8)
  })

  it('fit은 사각형을 화면 가운데에 넣는다', () => {
    const k = fit({ x: 0, y: 0, w: 1000, h: 500 }, { w: 1200, h: 800 }, 1)
    const c = toScreen(k, { x: 500, y: 250 })
    near(c.x, 600)
    near(c.y, 400)
    expect(k.s).toBeLessThanOrEqual(1)
  })

  it('clampToContent: 작은 내용은 가운데 고정, 큰 내용은 가장자리 넘어 못 감', () => {
    const vp = { w: 1000, h: 800 }
    const small = clampToContent({ s: 1, tx: -900, ty: 0 }, { x: 0, y: 0, w: 400, h: 200 }, vp, 1)
    near(toScreen(small, { x: 200, y: 100 }).x, 500)
    const big = { x: 0, y: 0, w: 3000, h: 3000 }
    const left = clampToContent({ s: 1, tx: 500, ty: 0 }, big, vp, 0.2)
    expect(left.tx).toBe(0) // 내용 왼쪽 끝이 화면 왼쪽보다 안으로 못 들어옴
    const right = clampToContent({ s: 1, tx: -5000, ty: 0 }, big, vp, 0.2)
    expect(right.tx).toBe(1000 - 3000)
    expect(clampToContent({ s: 0.1, tx: 0, ty: 0 }, big, vp, 0.3).s).toBe(0.3) // 맞춤 배율보다 작게 못 줄임
  })

  it('reveal: 잘린 만큼만 안쪽 여백까지, 배율 그대로', () => {
    const vp = { w: 1000, h: 800 }, k = { s: 2, tx: 0, ty: 0 }
    expect(reveal(k, { x: 100, y: 100, w: 100, h: 100 }, vp, 24)).toEqual(k) // 다 보임 = 그대로
    expect(reveal(k, { x: 450, y: 100, w: 100, h: 100 }, vp, 24)).toEqual({ s: 2, tx: 1000 - 24 - 1100, ty: 0 }) // 오른쪽 잘림
    expect(reveal(k, { x: -50, y: -30, w: 100, h: 100 }, { ...vp, top: 40 }, 24)).toEqual({ s: 2, tx: 124, ty: 124 }) // 왼쪽·위(막대 아래)
  })

  it('reveal: 화면보다 긴 축은 누른 칸, 그것도 길면 시작 쪽', () => {
    const vp = { w: 1000, h: 800 }, k = { s: 1, tx: 0, ty: 0 }
    const tall = { x: 100, y: 0, w: 200, h: 3000 }
    expect(reveal(k, tall, vp, 24, { x: 100, y: 2000, w: 200, h: 20 }).ty).toBe(800 - 24 - 2020)
    expect(reveal(k, tall, vp, 24, { x: 100, y: 100, w: 200, h: 20 }).ty).toBe(0) // 누른 칸이 보이면 그대로
    expect(reveal(k, tall, vp, 24).ty).toBe(24)
  })
})

describe('layout', () => {
  const items = [
    { id: 'a', x: 0, y: 0, w: 100, h: 50, z: 1 },
    { id: 'b', x: 200, y: -40, w: 100, h: 50, z: 3 },
  ]
  it('bounds', () => {
    expect(bounds(items)).toEqual({ x: 0, y: -40, w: 300, h: 90 })
    expect(bounds([])).toBeUndefined()
  })
  it('bringToFront는 맨 앞이 아닐 때만 z를 올린다', () => {
    expect(bringToFront(items, 'a')).toEqual({ id: 'a', z: 4 })
    expect(bringToFront(items, 'b')).toBeUndefined()
  })
  it('resizedFrom: 반대 모서리 고정, 한도 안으로', () => {
    const r0 = { x: 100, y: 100, w: 200, h: 100 }
    expect(resizedFrom(r0, 'se', -500, 30)).toEqual({ x: 100, y: 100, w: 120, h: 130 })
    expect(resizedFrom(r0, 'nw', -40, -20)).toEqual({ x: 60, y: 80, w: 240, h: 120 })
    expect(resizedFrom(r0, 'nw', 500, 500)).toEqual({ x: 180, y: 120, w: 120, h: 80 }) // 최소에 닿으면 위치도 멈춤
    expect(resizedFrom(r0, 'ne', 10, -10)).toEqual({ x: 100, y: 90, w: 210, h: 110 })
    expect(resizedFrom(r0, 'sw', -10, 10)).toEqual({ x: 90, y: 100, w: 210, h: 110 })
  })
  it('snapResize: 움직인 변만 격자에', () => {
    const r0 = { x: 96, y: 96, w: 200, h: 104 }
    expect(snapResize(r0, { x: 61, y: 79, w: 235, h: 121 }, 'nw', 8)).toEqual({ x: 64, y: 80, w: 232, h: 120 })
    expect(snapResize(r0, { x: 96, y: 96, w: 203, h: 109 }, 'se', 8)).toEqual({ x: 96, y: 96, w: 200, h: 112 })
    expect(snapResize(r0, { x: 96, y: 90, w: 211, h: 110 }, 'ne', 8)).toEqual({ x: 96, y: 88, w: 208, h: 112 })
    // T-TR2a: 격자 반올림이 한도 밖이면 한도 안(격자에 맞춘 값)으로, 반대 변은 그대로
    const lim = { minW: 180, minH: 100, maxW: 250, maxH: 300 }
    expect(snapResize(r0, { x: 120, y: 96, w: 178, h: 120 }, 'sw', 8, lim)).toEqual({ x: 112, y: 96, w: 184, h: 120 })
    expect(snapResize(r0, { x: 96, y: 96, w: 178, h: 120 }, 'se', 8, lim)).toEqual({ x: 96, y: 96, w: 184, h: 120 })
    expect(snapResize(r0, { x: 96, y: 96, w: 253, h: 120 }, 'se', 8, lim)).toEqual({ x: 96, y: 96, w: 248, h: 120 })
  })
  it('snapTo: grid 배수로 반올림(0.5 = 올림, Go snap과 같음), -0 없음, grid 없으면 1px', () => {
    expect([3.9, 4, -4, -4.1, -140, 1100].map((v) => snapTo(v, 8))).toEqual([0, 8, 0, -8, -136, 1104])
    expect(Object.is(snapTo(-0.5, 8), 0)).toBe(true)
    expect(snapTo(12.4)).toBe(12)
  })
})

describe('resizeCorner(PW-D3 창 모서리 점)', () => {
  const a = { x: 0, y: 0, w: 200, h: 100 }
  it('끈 모서리만 움직이고 반대 모서리는 제자리, 최소 크기에서 멈춤', () => {
    expect(resizeCorner(a, 'se', 10, 20, 50, 50)).toEqual({ x: 0, y: 0, w: 210, h: 120 })
    expect(resizeCorner(a, 'nw', 10, 20, 50, 50)).toEqual({ x: 10, y: 20, w: 190, h: 80 })
    expect(resizeCorner(a, 'ne', 0, 90, 50, 50)).toEqual({ x: 0, y: 50, w: 200, h: 50 })
    expect(resizeCorner(a, 'sw', 300, 0, 50, 50)).toEqual({ x: 150, y: 0, w: 50, h: 100 })
  })
})

describe('route', () => {
  const A = { x: 0, y: 0, w: 100, h: 100 }
  it('clampRect: 겹치면 겹친 부분, 밖이면 가장 가까운 가장자리 점(GP-0 창 밖 카드)', () => {
    expect(clampRect({ x: 50, y: 50, w: 100, h: 100 }, A)).toEqual({ x: 50, y: 50, w: 50, h: 50 })
    expect(clampRect({ x: 200, y: 20, w: 40, h: 20 }, A)).toEqual({ x: 100, y: 30, w: 0, h: 0 })
    expect(clampRect({ x: -80, y: -80, w: 20, h: 20 }, A)).toEqual({ x: 0, y: 0, w: 0, h: 0 })
  })
  it('대상이 오른쪽이면 오른쪽 가장자리에서 앵커 높이로 나간다', () => {
    const r = route(A, { x: 300, y: 0, w: 100, h: 100 }, 'elbow', { x: 50, y: 30 })
    expect(r.side).toBe('r')
    expect(r.s).toEqual({ x: 100, y: 30 })
    expect(r.e).toEqual({ x: 300, y: 30 })
    expect(r.d).toBe('M100,30 H200 V30 H300')
  })
  it('대상이 아래면 아래로, 끝은 대상 모서리에서 떨어진다', () => {
    const r = route(A, { x: 0, y: 300, w: 100, h: 100 }, 'straight', { x: 0, y: 50 })
    expect(r.side).toBe('b')
    expect(r.e).toEqual({ x: 16, y: 300 })
  })
  it('gap만큼 path가 일찍 끝나고 끝점(화살표 꼭짓점)은 그대로', () => {
    const B = { x: 300, y: 0, w: 100, h: 100 }
    expect(route(A, B, 'elbow', { x: 50, y: 30 }, 6).d).toBe('M100,30 H200 V30 H294')
    expect(route(A, B, 'elbow', { x: 50, y: 30 }, 6).e).toEqual({ x: 300, y: 30 })
    expect(route(A, { x: 0, y: 300, w: 100, h: 100 }, 'elbow', { x: 50, y: 50 }, 6).d).toBe('M50,100 V200 H50 V294')
  })
  it('minusRect: 안 겹치면 그대로, 겹치면 겹친 곳을 뺀 조각(서로 안 겹침, 넓이 합 = 원래 - 겹침)', () => {
    const r = { x: 0, y: 0, w: 100, h: 100 }
    expect(minusRect(r, { x: 100, y: 0, w: 50, h: 50 })).toEqual([r]) // 맞닿기만 함
    expect(minusRect(r, { x: -10, y: -10, w: 200, h: 200 })).toEqual([]) // 통째로 덮임
    const cut = minusRect(r, { x: 60, y: 70, w: 100, h: 100 }) // 오른쪽 아래 40x30 겹침
    expect(cut).toEqual([{ x: 0, y: 0, w: 100, h: 70 }, { x: 0, y: 70, w: 60, h: 30 }])
    const mid = minusRect(r, { x: 40, y: 40, w: 20, h: 20 }) // 가운데 구멍 = 위·아래·왼쪽·오른쪽 4조각
    expect(mid).toHaveLength(4)
    expect(mid.reduce((a, x) => a + x.w * x.h, 0)).toBe(100 * 100 - 20 * 20)
  })
  it('endClip: 테두리(양 끝을 감싼 사각형 + pad) + A + B 구멍, B는 A와 겹친 곳을 뺌', () => {
    const A = { x: 0, y: 0, w: 100, h: 100 }
    expect(endClip(A, { x: 300, y: 50, w: 100, h: 100 }, 8)).toBe('M-8,-8H408V158H-8Z' + 'M0,0H100V100H0Z' + 'M300,50H400V150H300Z')
    expect(endClip(A, { x: 60, y: 0, w: 100, h: 100 }, 8)).toBe('M-8,-8H168V108H-8Z' + 'M0,0H100V100H0Z' + 'M100,0H160V100H100Z') // 겹친 60~100은 A 구멍만
    expect(endClip(A, { x: 10, y: 10, w: 20, h: 20 }, 0)).toBe('M0,0H100V100H0Z' + 'M0,0H100V100H0Z') // B가 A 안 = B 구멍 없음
  })
})

describe('url', () => {
  it('cam 형식', () => {
    expect(formatCam({ tx: 10.4, ty: -3.6, s: 1.23456 })).toBe('10,-4,1.235')
    expect(parseCam('10,-4,1.235')).toEqual({ tx: 10, ty: -4, s: 1.235 })
    for (const bad of ['', 'a,b,c', '1,2', '1,2,0', '1,,2']) expect(parseCam(bad)).toBeUndefined()
  })
  it('writeUrl은 다른 칸을 건드리지 않고, undefined는 지운다', () => {
    const p = new URLSearchParams('x=1&open=P-a&sel=P-b')
    const q = writeUrl(p, { open: undefined, cam: { tx: 1, ty: 2, s: 1 } })
    expect(q.toString()).toBe('x=1&sel=P-b&cam=1%2C2%2C1')
    expect(readUrl(q)).toEqual({ open: undefined, sel: 'P-b', cam: { tx: 1, ty: 2, s: 1 } })
  })
})

describe('motion', async () => {
  const { flingStart, flingStep, nearestInDirection } = await import('./motion')
  it('관성: 느리면 없음, 빠르면 상한, 지수 감속 후 멈춤', () => {
    expect(flingStart({ x: 50, y: 50 })).toBeUndefined()
    const v = flingStart({ x: 10000, y: 0 })!
    expect(v.x).toBe(5000)
    let cur: { x: number; y: number } | undefined = v, total = 0, steps = 0
    while (cur && steps < 1000) {
      const r = flingStep(cur, 1 / 60)
      total += r.d.x
      cur = r.v
      steps++
    }
    expect(cur).toBeUndefined()
    expect(total).toBeGreaterThan(5000 * 0.35 * 0.95) // 이동 거리 ~ 속도 x tau
    expect(total).toBeLessThan(5000 * 0.35)
  })
  it('자석: 방향 ±45도 안의 가장 가까운 카드', () => {
    const mk = (id: string, x: number, y: number) => ({ id, x, y, w: 100, h: 100, z: 1 })
    const items = [mk('a', 0, 0), mk('r1', 400, 0), mk('side', 300, 330), mk('far', 900, 0), mk('up', 0, -400)]
    expect(nearestInDirection(items, 'a', { x: 1, y: 0 })?.id).toBe('r1') // side는 48도라 제외, far는 더 멂
    expect(nearestInDirection([...items, mk('near', 300, 250)], 'a', { x: 1, y: 0 })?.id).toBe('near') // 40도 안 + 더 가까움
    expect(nearestInDirection(items, 'a', { x: 0, y: -1 })?.id).toBe('up')
    expect(nearestInDirection(items, 'a', { x: -1, y: 0 })).toBeUndefined()
  })
})

describe('자석 2차(N1~N6, 맞춤 방식·축 고정 풀림)', async () => {
  const { magnetFit, magnetRange, magnetScale, rubber, magnetExit, axisUnlocked, magnetUnits, unitOf, nearestInDirection, DEFAULT_MAGNET } = await import('./motion')
  const { DEFAULT_ZOOM } = await import('./camera')
  const vp = { w: 360, h: 640 }
  const Z = DEFAULT_ZOOM
  it('맞춤 방식: 기본 = scale 1(카드 기준), maxWidth만 = 화면 기준, 둘 다 = scale 우선', () => {
    const r = { x: 0, y: 0, w: 300, h: 200 }
    expect(magnetScale(r, vp, { margin: 16 }, Z)).toBe(1)
    near(300 * magnetScale(r, vp, { margin: 16, maxWidth: 999 }, Z), 328) // 화면이 좁으면 화면 가로 - 마진 x 2
    near(300 * magnetScale(r, { w: 1200 }, { margin: 16, maxWidth: 480 }, Z), 480)
    expect(magnetScale(r, vp, { margin: 16, maxWidth: 480, scale: 2 }, Z)).toBe(2)
  })
  it('N2: 안 넘치는 축 = 가운데, 넘치는 축 = start(왼쪽·위끝)/end(오른쪽·아래끝)에서 시작', () => {
    const short = magnetFit({ x: 0, y: 0, w: 300, h: 200 }, vp, { margin: 16 }, Z)
    near(toScreen(short, { x: 150, y: 100 }).x, 180)
    near(toScreen(short, { x: 150, y: 100 }).y, 320)
    const big = { x: 0, y: 0, w: 500, h: 1000 } // scale 1: 가로·세로 둘 다 넘침
    const a = magnetFit(big, vp, { margin: 16 }, Z), e = magnetFit(big, vp, { margin: 16 }, Z, { x: 'end', y: 'end' })
    expect(toScreen(a, { x: 0, y: 0 })).toEqual({ x: 16, y: 16 })
    expect(toScreen(e, { x: 500, y: 1000 })).toEqual({ x: 360 - 16, y: 640 - 16 })
    expect(magnetRange(big, vp, 1, 16)).toEqual({ x: [e.tx, a.tx], y: [e.ty, a.ty] })
  })
  it('N3: 끝 너머는 저항, 20% 넘게 끌거나 끝에서 튕기면 넘어감(대각선 포함)', () => {
    expect(rubber(150, [0, 100], 0.5)).toBe(125)
    expect(rubber(-40, [0, 100], 0.5)).toBe(-20)
    expect(rubber(50, [0, 100], 0.5)).toBe(50)
    const rg = { x: [100, 100] as [number, number], y: [-500, 16] as [number, number] } // 가로는 안 넘침, 세로는 긴 카드
    const at = (x: number, y: number) => ({ x, y })
    expect(magnetExit(at(100, 116), at(100, 51), rg, at(0, 0), vp, DEFAULT_MAGNET)).toBeUndefined() // 끝 너머 100 < 128
    expect(magnetExit(at(100, 146), at(100, 61), rg, at(0, 0), vp, DEFAULT_MAGNET)).toEqual({ x: -0, y: -1 }) // 위끝 너머로 내림 = 위 카드
    expect(magnetExit(at(100, -200), at(100, -200), rg, at(0, -900), vp, DEFAULT_MAGNET)).toBeUndefined() // 가운데서 튕김 = 관성만
    expect(magnetExit(at(100, -500), at(100, -500), rg, at(0, -900), vp, DEFAULT_MAGNET)).toEqual({ x: -0, y: 1 }) // 아래끝에서 위로 튕김
    const d = magnetExit(at(100 - 100, 16 + 100), at(65, 51), rg, at(0, 0), vp, DEFAULT_MAGNET)! // 왼쪽 아래로 대각선
    expect(d.x).toBeGreaterThan(0.6) // 화면을 왼쪽으로 = 오른쪽 카드
    expect(d.y).toBeLessThan(-0.6) // 화면을 아래로 = 위 카드
  })
  it('축 고정 풀림: 고정 축에서 25도 이상 벗어나면', () => {
    expect(axisUnlocked({ x: 100, y: 40 }, 'x', 25)).toBe(false) // 21.8도
    expect(axisUnlocked({ x: 100, y: 50 }, 'x', 25)).toBe(true) // 26.6도
    expect(axisUnlocked({ x: 50, y: -100 }, 'y', 25)).toBe(true)
  })
  it('N6: 묶음 = 묶인 카드 전체 사각형 한 단위, 이동도 단위끼리', () => {
    const mk = (id: string, x: number, y: number) => ({ id, x, y, w: 100, h: 100, z: 1 })
    const items = [mk('a', 0, 0), mk('b', 200, 0), mk('c', 0, 300), mk('d', 600, 0)]
    const us = magnetUnits(items, [['a', 'b'], ['zz']])
    expect(us.map((u) => u.ids)).toEqual([['a', 'b'], ['c'], ['d']])
    expect(unitOf(us, 'b')).toMatchObject({ id: 'a', x: 0, y: 0, w: 300, h: 100 })
    expect(nearestInDirection(us, 'a', { x: 1, y: 0 })?.id).toBe('d') // b는 같은 묶음이라 건너뜀
    expect(nearestInDirection(us, 'a', { x: 0, y: 1 })?.id).toBe('c')
  })
})

describe('B1 카메라 follow(ifHidden)', async () => {
  const { keepCamera, magnetZone, rectVisible } = await import('./motion')
  const { DEFAULT_ZOOM } = await import('./camera')
  const vp = { w: 1200, h: 900 }, o = { margin: 16 }
  const unit = { x: 400, y: 0, w: 320, h: 830 }, card = { x: 800, y: 0, w: 320, h: 400 }
  it('zone = 단위가 마진 안에 다 보이는 위치 전체, 넘치는 축은 magnetRange와 같음', () => {
    expect(magnetZone(unit, vp, 1, 16)).toEqual({ x: [-384, 464], y: [16, 54] })
    expect(magnetZone({ x: 0, y: 0, w: 100, h: 1000 }, { w: 360, h: 640 }, 1, 16).y).toEqual([-376, 16])
  })
  it('다 보이는지 = 마진까지', () => {
    expect(rectVisible(card, { s: 1, tx: 0, ty: 16 }, vp, 16)).toBe(true)
    expect(rectVisible(card, { s: 1, tx: 0, ty: 10 }, vp, 16)).toBe(false) // 위 마진 침범
    expect(rectVisible(card, { s: 1, tx: 100, ty: 16 }, vp, 16)).toBe(false) // 오른쪽 넘침
  })
  it('그대로 둘지 = 배율 같음 + zone 안 + 고른 카드 다 보임', () => {
    const k = { s: 1, tx: 0, ty: 30 }
    expect(keepCamera(k, card, card, vp, o, DEFAULT_ZOOM)).toBe(true)
    expect(keepCamera({ ...k, s: 0.8 }, card, card, vp, o, DEFAULT_ZOOM)).toBe(false) // 핀치로 배율이 바뀐 채
    expect(keepCamera(k, card, card, { w: 360, h: 640 }, o, DEFAULT_ZOOM)).toBe(false) // 폰 = 안 보임 -> 이동
  })
})

describe('drop', () => {
  const items = [
    { id: 'a', x: 0, y: 0, w: 100, h: 100, z: 1 },
    { id: 'b', x: 40, y: 40, w: 100, h: 100, z: 2 },
    { id: 'd', x: 500, y: 500, w: 100, h: 50, z: 3 },
  ]
  it('innerRect는 사방에서 비율만큼 뺀다', () => {
    expect(innerRect({ x: 0, y: 0, w: 100, h: 40 }, 0.25)).toEqual({ x: 25, y: 10, w: 50, h: 20 })
  })
  it('끄는 카드 중심이 안쪽에 든 맨 위 항목, 자기 자신은 제외', () => {
    expect(dropTargetAt(items, 'd', { x: 45, y: 45, w: 50, h: 50 }, 0.25)).toBe('b') // 중심 (70,70): a·b 둘 다 안, z 큰 b
    expect(dropTargetAt(items, 'b', { x: 45, y: 45, w: 50, h: 50 }, 0.25)).toBe('a')
  })
  it('가장자리(inset 밖)는 대상 아님', () => {
    expect(dropTargetAt(items, 'd', { x: -15, y: -15, w: 30, h: 30 }, 0.25)).toBeUndefined() // 중심 (0,0) = a 가장자리
  })
})
