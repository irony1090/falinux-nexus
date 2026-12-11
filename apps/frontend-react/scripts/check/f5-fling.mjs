// F5 시험 묶음 fling: FL(던져 맞추기) — vault REF-fling.md. PC(1280x800) + 폰(390x844 터치).
// 던지기 = 페이지 안에서 PointerEvent를 직접 쏨(playwright mouse는 걸음 간격이 50~100ms라 속도가 안 나옴) + 이벤트마다 timeStamp를 지정(FL-B3). 머물러 맞추기는 playwright mouse 그대로.
// 값(간격·격자·식)은 앱 상수를 읽지 않고 약속 문서대로 여기에 직접 적었다. cam 0,0,1 = 탁자 좌표가 화면 좌표
import { allow } from './f4-lib.mjs'
import {
  GONE_404,
  A, account, cardRect, check, count, delBoard, getCard, goBoard, headPoint, info, mkCard, mkZone, moveSteps, newBoard, open, patchCard,
  pick, press, putMembers, rectOf, same, setFocus, sleep, slotRect, step, text, until, waitFor, zoneOf,
} from './f5-lib.mjs'

const NOTICE = '.MuiSnackbarContent-message'
const bar = (z, axis) => `[data-zone-split="${z}-${axis}"]`
const HALF = { x: 0.5, yl: 0.5, yr: 0.5, y: 0.5, xt: 0.5, xb: 0.5 }
const SIZE = { w: 256, h: 176 }

// 누른 곳에서의 변위 목록(path)대로 움직이고 마지막 move 직후(hold ms 뒤) 뗌.
// 속도는 앱이 이벤트의 timeStamp로 잼(FL-B3) -> 합성 이벤트마다 시각을 직접 줌: 걸음 간격 ms. real = 실제로 기다리는 시간(처리 간격, 기본 ms).
// 반환 = 걸음 사이의 실제 시간(ms)
const GAPS = []
export async function pointer(page, from, path, { ms = 10, type = 'mouse', hold = 0, real = ms } = {}) {
  GAPS.push(...(await page.evaluate(async ([x, y, path, ms, type, hold, real]) => {
    const el = document.elementFromPoint(x, y)
    const fire = (t, px, py, at) => {
      const ev = new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, pointerType: type, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: px, clientY: py })
      Object.defineProperty(ev, 'timeStamp', { value: at })
      el.dispatchEvent(ev)
    }
    const wait = (n) => new Promise((r) => setTimeout(r, n))
    const gaps = []
    let clock = performance.now(), prev = clock
    fire('pointerdown', x, y, clock)
    let last = [0, 0]
    for (const p of path) {
      await wait(real)
      clock += ms
      gaps.push(performance.now() - prev)
      prev = performance.now()
      fire('pointermove', x + p[0], y + p[1], clock)
      last = p
    }
    if (hold) {
      await wait(hold)
      clock += hold
    }
    fire('pointerup', x + last[0], y + last[1], clock)
    return gaps
  }, [from.x, from.y, path, ms, type, hold, real])))
}
export const line = (dx, dy, steps) => Array.from({ length: steps }, (_, i) => [(dx * (i + 1)) / steps, (dy * (i + 1)) / steps])
// 카드 머리 띠를 잡아 (dx, dy)만큼 던짐
export async function flick(page, id, dx, dy, o = {}) {
  await pointer(page, await headPoint(page, id), line(dx, dy, o.steps ?? 4), o)
}
const slow = async (page, id, dx, dy, o = {}) => pointer(page, await headPoint(page, id), line(dx, dy, 10), { ms: 40, ...o })

const screenIs = (page, id, want) => waitFor(async () => same(await cardRect(page, id), want, 1.5), 4000)
// 서버 카드가 want(자리·크기) + 칸 slot(null = 안 맞춤)이 되고 화면도 같은지
async function landed(page, name, id, want, slot) {
  const got = await until(() => getCard(id), (c) => (c.snap?.slot ?? null) === slot && same(pick(c), want), 5000)
  check(`${name}: 서버 자리·크기 ${JSON.stringify(want)} · 칸 ${slot ?? '없음'}`, got.ok, { got: pick(got.v), snap: got.v.snap })
  check(`${name}: 화면 = 서버`, await screenIs(page, id, pick(got.v)), { screen: await cardRect(page, id), server: pick(got.v) })
  return got.v
}
// 시험이 API로 되돌린 자리를 화면이 따라올 때까지
async function put(page, id, x, y) {
  await patchCard(id, { x, y, ...SIZE })
  await screenIs(page, id, { x, y, ...SIZE })
}

export async function gFling() {
  allow(GONE_404)
  const hashes = []
  const a = await account('a')
  const page = await open({ state: a.state, who: 'fling' })
  // 새 탁자 + 구역들 + 카드들. 카드 = [x, y]
  const setup = async (name, zones = [], spots = []) => {
    const hash = await newBoard(`f5-fling-${name}`)
    hashes.push(hash)
    const zs = []
    for (const z of zones) zs.push(await mkZone(hash, z, '던지기'))
    const cards = []
    for (const [x, y] of spots) cards.push(await mkCard(hash, x, y))
    return { hash, zs, cards }
  }
  const Z = { x: 640, y: 128, w: 576, h: 448 } // 반 칸 276x432, 1/4 276x212

  await step('느리게·짧게·멈췄다·꺾어 놓음 = 그 자리', async () => {
    const { hash, cards: [c] } = await setup('plain', [], [[192, 192]])
    await goBoard(page, hash, '0,0,1', [c.id])
    const at = (x, y) => ({ x, y, ...SIZE })
    await slow(page, c.id, 48, 64)
    await landed(page, '느리게 놓음', c.id, at(240, 256), null)
    await put(page, c.id, 192, 192)
    await flick(page, c.id, 32, 0)
    await landed(page, '짧게 튕김(32px)', c.id, at(224, 192), null)
    await put(page, c.id, 192, 192)
    await flick(page, c.id, 240, 0, { hold: 150 })
    await landed(page, '빠르게 끌고 멈췄다 뗌', c.id, at(432, 192), null)
    await put(page, c.id, 192, 192)
    await pointer(page, await headPoint(page, c.id), [[48, 0], [96, 0], [144, 0], [192, 0], [192, 80]], { ms: 8 })
    await landed(page, '놓기 직전 90도 꺾임', c.id, at(384, 272), null)
  })

  await step('판정 경계: 속도 1.5px/ms · 끈 거리 40px · 꺾임 30도', async () => {
    const { hash, cards: [c] } = await setup('limit', [], [[192, 192]])
    await goBoard(page, hash, '0,0,1', [c.id])
    const run = async (name, path, ms, want) => {
      await put(page, c.id, 192, 192)
      await pointer(page, await headPoint(page, c.id), path, { ms })
      await landed(page, name, c.id, { ...want, ...SIZE }, null)
    }
    // 20ms 걸음: 28px = 1.4px/ms(던지기 아님, 112px 옮김 -> 격자 304), 32px = 1.6px/ms(던지기 -> 오른쪽 끝 1008)
    await run('속도 1.4px/ms = 그냥 놓기', line(112, 0, 4), 20, { x: 304, y: 192 })
    await run('속도 1.6px/ms = 던지기', line(128, 0, 4), 20, { x: 1008, y: 192 })
    // 끌기는 8px을 넘는 첫 걸음에서 시작 + 속도는 그 뒤 20ms 이상 있어야 재짐 -> 걸음 셋, 속도는 둘 다 1.5px/ms 이상
    await run('끈 거리 39px(속도는 넘음) = 그냥 놓기', [[9, 0], [24, 0], [39, 0]], 10, { x: 224, y: 192 })
    await run('끈 거리 44px = 던지기', [[10, 0], [27, 0], [44, 0]], 10, { x: 1008, y: 192 })
    // 앞 절반 가로 -> 뒤 절반 45도: 꺾임 45도 / 20도
    await run('꺾임 45도 = 그냥 놓기', [[40, 0], [80, 0], [120, 0], [160, 40], [200, 80]], 10, { x: 400, y: 272 })
    await put(page, c.id, 192, 192)
    await pointer(page, await headPoint(page, c.id), [[40, 0], [80, 0], [120, 0], [160, 14], [200, 28]], { ms: 10 })
    const got = await until(() => getCard(c.id), (v) => v.x === 1008)
    check('꺾임 20도 = 던지기(오른쪽 끝)', got.ok && got.v.snap === null, pick(got.v))
  })

  await step('빈 탁자에서 던짐 = 카메라 끝(8px 안 · 16 격자 · 크기 그대로) · 꼭지점', async () => {
    const { hash, cards: [c] } = await setup('edge', [], [[400, 304]])
    await goBoard(page, hash, '0,0,1', [c.id])
    const at = (x, y) => ({ x, y, ...SIZE })
    // 오른쪽 끝 = floor16(1280-8-256) = 1008, 왼쪽 = 16, 위 = 16, 아래 = floor16(800-40-8-176) = 576(배율 띠 위)
    for (const [name, from, d, want] of [
      ['오른쪽', [400, 304], [240, 0], at(1008, 304)],
      ['왼쪽', [400, 304], [-240, 0], at(16, 304)],
      ['위', [400, 304], [0, -200], at(400, 16)],
      ['아래(배율 띠 위)', [400, 304], [0, 200], at(400, 576)],
      ['꼭지점(오른쪽 아래로 비스듬히)', [192, 192], [240, 120], at(1008, 576)],
      ['비스듬하지만 옆 변이 멀면 꼭지점 아님', [192, 192], [320, 56], at(1008, 336)],
      ['끝을 넘긴 채 던짐 = 끝 안쪽으로 되돌아옴', [912, 304], [160, 0], at(1008, 304)],
    ]) {
      await put(page, c.id, ...from)
      await flick(page, c.id, ...d)
      await landed(page, `던짐 ${name}`, c.id, want, null)
    }
    // 배율 0.5: 8px은 화면 px = 탁자 16 (화면 좌표 != 탁자 좌표라 screenIs를 안 씀)
    await patchCard(c.id, { x: 800, y: 608 })
    await goBoard(page, hash, '0,0,0.5', [c.id])
    await flick(page, c.id, 240, 0)
    let got = await until(() => getCard(c.id), (v) => v.x === 2288 && v.y === 608)
    check('배율 0.5에서 오른쪽 = floor16(2560-16-256) = 2288 · 크기 그대로', got.ok && got.v.w === 256 && got.v.h === 176, pick(got.v))
    await patchCard(c.id, { x: 800, y: 608 })
    await sleep(900)
    await flick(page, c.id, 0, 200)
    got = await until(() => getCard(c.id), (v) => v.y === 1328)
    check('배율 0.5에서 아래 = floor16((800-40)/0.5-16-176) = 1328', got.ok && got.v.x === 800, pick(got.v))
  })

  await step('구역 밖에서 던짐 = 들어간 벽 쪽 1/2 · 같은 쪽 = 1/4 둘(기울기) · 다 차면 맞바꿈', async () => {
    const { hash, zs: [z], cards: [c1, c2, c3] } = await setup('out', [Z], [[96, 256], [96, 16], [96, 640]])
    await goBoard(page, hash, '0,0,1', [c1.id, c2.id, c3.id])
    await flick(page, c1.id, 240, 0)
    await landed(page, '오른쪽으로 던짐 = 왼쪽 벽 -> 왼쪽 1/2', c1.id, slotRect(Z, HALF, 'l'), 'l')
    let k = await getCard(c1.id)
    check('  구역 소속 · 맞추기 전 256x176 · 맨 앞', k.zoneId === z.id && k.snap.preW === 256 && k.snap.preH === 176 && k.z > (await getCard(c3.id)).z, { zoneId: k.zoneId, snap: k.snap, z: k.z })
    await put(page, c2.id, 96, 300)
    await flick(page, c2.id, 240, -90)
    await landed(page, '위로 기울여 던짐 = 던진 카드가 위(tl)', c2.id, slotRect(Z, HALF, 'tl'), 'tl')
    await landed(page, '  원래 카드는 아래(bl)', c1.id, slotRect(Z, HALF, 'bl'), 'bl')
    await put(page, c3.id, 96, 300)
    await flick(page, c3.id, 240, 90)
    await landed(page, '1/4 다 참 + 아래로 기울임 = 아래 칸 차지', c3.id, slotRect(Z, HALF, 'bl'), 'bl')
    await landed(page, '  밀려난 카드 = 던진 카드가 떠난 자리 + 맞추기 전 크기', c1.id, { x: 96, y: 300, ...SIZE }, null)
    // 방금 밀려난 c1(자유)을 위로 기울여: tl(c2)과 맞바꿈
    await flick(page, c1.id, 240, -90)
    await landed(page, '위로 기울여 = 위 칸과 맞바꿈', c1.id, slotRect(Z, HALF, 'tl'), 'tl')
    await landed(page, '  밀려난 위 카드 = 떠난 자리', c2.id, { x: 96, y: 300, ...SIZE }, null)
  })

  await step('기울기 없이 = 원래 카드가 위 · 아래로 기울임 = 던진 카드가 아래', async () => {
    for (const [name, dy] of [['곧게', 0], ['아래로 기울임', 90]]) {
      const { hash, zs: [z], cards: [c1, c2] } = await setup('tilt', [Z], [[96, 16], [96, 300]])
      await patchCard(c1.id, { snap: { zoneId: z.id, slot: 'l' } })
      await goBoard(page, hash, '0,0,1', [c1.id, c2.id])
      await flick(page, c2.id, 240, dy)
      await landed(page, `${name}: 던진 카드 = bl`, c2.id, slotRect(Z, HALF, 'bl'), 'bl')
      await landed(page, `${name}: 원래 카드 = tl`, c1.id, slotRect(Z, HALF, 'tl'), 'tl')
    }
  })

  await step('맞춘 카드: 구역 밖으로 던지면 풀리고 카메라 끝 · 짧게 튕김', async () => {
    const { hash, zs: [z], cards: [c] } = await setup('snapped-out', [Z], [[96, 300]])
    await patchCard(c.id, { snap: { zoneId: z.id, slot: 'l' } })
    await goBoard(page, hash, '0,0,1', [c.id])
    await flick(page, c.id, -500, 0)
    const got = await until(() => getCard(c.id), (v) => v.snap === null && v.x === 16)
    check('맞춘 카드를 구역 밖으로 던짐 = 맞춤 풀림 · 원래 크기 256x176 · 왼쪽 끝 16', got.ok && got.v.w === 256 && got.v.h === 176 && got.v.zoneId === null, { ...pick(got.v), snap: got.v.snap, zoneId: got.v.zoneId })
    check('  화면 = 서버', await screenIs(page, c.id, pick(got.v)), await cardRect(page, c.id))
    // 맞춤 유지 여유(분할-4, 48px)보다 짧으면 던지기 거리(40px)를 넘겨도 그대로
    await patchCard(c.id, { snap: { zoneId: z.id, slot: 'l' } })
    await screenIs(page, c.id, slotRect(Z, HALF, 'l'))
    await pointer(page, await headPoint(page, c.id), [[10, 0], [27, 0], [44, 0]])
    await sleep(1500)
    const k = await getCard(c.id)
    check('맞춘 카드를 44px 빠르게 튕김(맞춤 유지 48px 안) = 칸 그대로', k.snap?.slot === 'l' && same(pick(k), slotRect(Z, HALF, 'l')), { slot: k.snap?.slot, ...pick(k) })
  })

  await step('여러 장 끌기(선택 모드)는 던지기 아님', async () => {
    const { hash, cards: [c1, c2] } = await setup('multi', [], [[192, 192], [192, 448]])
    await goBoard(page, hash, '0,0,1', [c1.id, c2.id])
    await page.keyboard.down('Control')
    await sleep(950)
    await page.keyboard.up('Control')
    await sleep(400)
    for (const c of [c1, c2]) {
      const h = await headPoint(page, c.id)
      await page.mouse.click(h.x, h.y)
      await sleep(400)
    }
    await flick(page, c1.id, 240, 0)
    await landed(page, '고른 둘 중 하나를 빠르게 = 그냥 옮김(끄는 카드)', c1.id, { x: 432, y: 192, ...SIZE }, null)
    await landed(page, '  같이 고른 카드도 같은 만큼', c2.id, { x: 432, y: 448, ...SIZE }, null)
  })

  await step('구역 안에서 던짐 = 진행 방향 1/2', async () => {
    const { hash, zs: [z], cards: [c] } = await setup('in', [Z], [[768, 356]])
    await goBoard(page, hash, '0,0,1', [c.id])
    for (const [name, from, d, slot, dir] of [
      ['위', [768, 356], [0, -200], 't', 'row'],
      ['아래', [768, 136], [0, 200], 'b', 'row'],
      ['왼쪽', [912, 256], [-200, 0], 'l', 'col'],
      ['오른쪽', [680, 256], [200, 0], 'r', 'col'],
    ]) {
      await put(page, c.id, ...from)
      await flick(page, c.id, ...d)
      await landed(page, `안에서 ${name}로`, c.id, slotRect(Z, HALF, slot), slot)
      check(`안에서 ${name}로: 구역 방향 = ${dir}`, (await until(() => zoneOf(hash, z.id), (v) => v.splitDir === dir)).ok, (await zoneOf(hash, z.id)).splitDir)
    }
  })

  await step('좌우로 나뉜 구역에 위로 = 다시 나눔 · 위아래 경계선 띠 · 새로고침 뒤 그대로', async () => {
    const { hash, zs: [z], cards: [c1, c2, c3] } = await setup('resplit', [Z], [[96, 16], [912, 356], [680, 640]])
    await patchCard(c1.id, { snap: { zoneId: z.id, slot: 'l' } })
    await goBoard(page, hash, '0,0,1', [c1.id, c2.id, c3.id])
    await page.locator(bar(z.id, 'x')).waitFor({ state: 'attached' })
    await flick(page, c2.id, 0, -200)
    await landed(page, '던진 카드 = 위 1/2', c2.id, slotRect(Z, HALF, 't'), 't')
    await landed(page, '원래 카드 = 아래 1/2', c1.id, slotRect(Z, HALF, 'b'), 'b')
    check('구역 방향 row', (await until(() => zoneOf(hash, z.id), (v) => v.splitDir === 'row')).ok, (await zoneOf(hash, z.id)).splitDir)
    check('경계선 띠 = -y만(-x 없음)', (await waitFor(async () => (await count(page, bar(z.id, 'y'))) === 1 && (await count(page, bar(z.id, 'x'))) === 0, 3000)), { y: await count(page, bar(z.id, 'y')), x: await count(page, bar(z.id, 'x')) })

    const dragBar = async (axis, dx, dy, fx = 0.5, fy = 0.5) => {
      const r = await rectOf(page.locator(bar(z.id, axis)))
      const at = { x: r.x + r.w * fx, y: r.y + r.h * fy }
      await press(page, at)
      await moveSteps(page, at, { x: at.x + dx, y: at.y + dy }, 10)
      await sleep(150)
      await page.mouse.up()
      await sleep(900)
    }
    await dragBar('y', 0, 40, 0.2)
    let sp = { ...HALF, dir: 'row', y: 264 / 448 }
    await landed(page, '-y 띠 +40: 위 카드', c2.id, slotRect(Z, sp, 't'), 't')
    await landed(page, '-y 띠 +40: 아래 카드', c1.id, slotRect(Z, sp, 'b'), 'b')
    check('  splitY 저장 = 264/448', Math.abs((await zoneOf(hash, z.id)).splitY - 264 / 448) < 0.003, (await zoneOf(hash, z.id)).splitY)

    await put(page, c3.id, 680, 392) // 아래 1/2 카드 위(맨 앞인 위 1/2 카드에 안 가리게)
    await flick(page, c3.id, 0, -200)
    await landed(page, '위 1/2에 하나 더(곧게) = 던진 카드 tr', c3.id, slotRect(Z, sp, 'tr'), 'tr')
    await landed(page, '  원래 카드 = tl', c2.id, slotRect(Z, sp, 'tl'), 'tl')
    check('경계선 띠 = -y · -xt · -yxt', await waitFor(async () => (await count(page, bar(z.id, 'xt'))) === 1 && (await count(page, bar(z.id, 'yxt'))) === 1 && (await count(page, bar(z.id, 'xb'))) === 0, 3000), await page.locator(`[data-zone-split^="${z.id}-"]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-zone-split'))))
    await dragBar('xt', 30, 0, 0.5, 0.3)
    sp = { ...sp, xt: 318 / 576 }
    await landed(page, '-xt 띠 +30: tl', c2.id, slotRect(Z, sp, 'tl'), 'tl')
    await landed(page, '-xt 띠 +30: tr', c3.id, slotRect(Z, sp, 'tr'), 'tr')
    await dragBar('xt', 60, 0, 0.5, 0.3)
    sp = { ...sp, xt: 324 / 576 }
    await landed(page, '-xt 띠를 더 끌면 오른쪽 폴더 240에서 멈춤', c3.id, slotRect(Z, sp, 'tr'), 'tr')
    await dragBar('yxt', -40, -40)
    sp = { ...sp, xt: 284 / 576, y: 224 / 448 }
    await landed(page, '만나는 곳 yxt (-40,-40): tl', c2.id, slotRect(Z, sp, 'tl'), 'tl')
    await landed(page, '만나는 곳 yxt (-40,-40): 아래', c1.id, slotRect(Z, sp, 'b'), 'b')

    await goBoard(page, hash, '0,0,1', [c1.id, c2.id, c3.id])
    for (const c of [c1, c2, c3]) {
      const k = await getCard(c.id)
      check(`새로고침 뒤 화면 = 서버 (${k.snap?.slot})`, await screenIs(page, c.id, pick(k)), { screen: await cardRect(page, c.id), server: pick(k) })
    }
    check('새로고침 뒤에도 -y 띠', await waitFor(async () => (await count(page, bar(z.id, 'y'))) === 1, 3000))
  })

  await step('아래에서 위로 던짐 = 아래 벽 -> 아래 1/2', async () => {
    const Z2 = { x: 640, y: 96, w: 576, h: 400 }
    const { hash, zs: [z], cards: [c] } = await setup('below', [Z2], [[800, 576]])
    await goBoard(page, hash, '0,0,1', [c.id])
    await flick(page, c.id, 0, -160)
    await landed(page, '아래 벽으로 들어감', c.id, slotRect(Z2, HALF, 'b'), 'b')
    check('  구역 방향 row', (await zoneOf(hash, z.id)).splitDir === 'row', await zoneOf(hash, z.id))
  })

  await step('화면에 안 보이는 구역으로는 안 감 · 일부 보이면 감', async () => {
    const OFF = { x: 1400, y: 128, w: 576, h: 448 }
    const { hash, cards: [c] } = await setup('off', [OFF], [[400, 304]])
    await goBoard(page, hash, '0,0,1', [c.id])
    await flick(page, c.id, 240, 0)
    await landed(page, '화면 밖 구역 쪽 = 카메라 끝', c.id, { x: 1008, y: 304, ...SIZE }, null)
    const PART = { x: 1100, y: 128, w: 576, h: 448 }
    const s2 = await setup('part', [PART], [[400, 304]])
    await goBoard(page, s2.hash, '0,0,1', [s2.cards[0].id])
    await flick(page, s2.cards[0].id, 240, 0)
    await landed(page, '일부 보이는 구역 = 그 구역 왼쪽 1/2', s2.cards[0].id, slotRect(PART, HALF, 'l'), 'l')
  })

  await step('FL-B2: 구역에 걸치기만 하고 가운데는 밖 = 가운데가 들어가는 방향일 때만 그 구역', async () => {
    const { hash, zs: [z], cards: [c] } = await setup('straddle', [Z], [[700, 300]])
    await goBoard(page, hash, '0,0,1', [c.id])
    // 놓는 순간 (460,300) = 오른쪽 76px 걸침, 가운데 x 588 < 640
    await flick(page, c.id, -240, 0)
    await landed(page, '걸친 채 반대쪽으로 던짐 = 지나가서 카메라 끝(왼쪽 16)', c.id, { x: 16, y: 304, ...SIZE }, null)
    check('  구역 소속 없음', (await getCard(c.id)).zoneId === null, (await getCard(c.id)).zoneId)
    await put(page, c.id, 460, 200)
    await flick(page, c.id, 0, 160)
    await landed(page, '걸친 채 벽을 따라 아래로 = 카메라 끝', c.id, { x: 464, y: 576, ...SIZE }, null)
    await put(page, c.id, 400, 300) // 놓는 순간 (496,300): 가운데 624 < 640, 오른쪽 112px 걸침(걸음 24px/10ms = 2.4px/ms)
    await flick(page, c.id, 96, 0)
    await landed(page, '걸친 채 가운데가 들어가는 쪽으로 = 그 구역 왼쪽 1/2', c.id, slotRect(Z, HALF, 'l'), 'l')
    check('  구역 소속 = 그 구역', (await getCard(c.id)).zoneId === z.id, (await getCard(c.id)).zoneId)
  })

  await step('FL-B3: 속도는 이벤트 시각으로 — 새 창의 첫 던지기 · 몰려 처리 · 늦게 처리', async () => {
    const { hash, cards: [c] } = await setup('stamp', [], [[400, 304]])
    const edge = { x: 1008, y: 304, ...SIZE }
    for (let i = 1; i <= 4; i++) {
      const pg = await open({ state: a.state, who: 'fling-first' })
      await goBoard(pg, hash, '0,0,1', [c.id])
      await flick(pg, c.id, 240, 0)
      await landed(pg, `새 창 ${i}의 첫 던지기 = 던지기(그냥 놓기 아님)`, c.id, edge, null)
      await pg.close()
      await patchCard(c.id, { x: 400, y: 304 })
    }
    setFocus(page)
    await goBoard(page, hash, '0,0,1', [c.id])
    await flick(page, c.id, 240, 0, { real: 0 })
    await landed(page, '걸음이 몰려 처리됨(실제 간격 0ms, 이벤트 시각 10ms) = 던지기', c.id, edge, null)
    await put(page, c.id, 400, 304)
    await flick(page, c.id, 128, 0, { ms: 60, real: 0 })
    await landed(page, '이벤트 시각이 느림(60ms 간격)인데 몰려 처리 = 그냥 놓기', c.id, { x: 528, y: 304, ...SIZE }, null)
    await put(page, c.id, 400, 304)
    await flick(page, c.id, 240, 0, { real: 80 })
    await landed(page, '처리가 늦음(실제 80ms 간격, 이벤트 시각 10ms) = 던지기', c.id, edge, null)
  })

  await step('방문자(조작): 자기 구역 안에서 던짐 = 됨 · 밖으로 = 제자리', async () => {
    const b = await account('b')
    const W = { x: 64, y: 128, w: 400, h: 448 }
    const { hash, zs: [z, w], cards: [c] } = await setup('visitor', [Z, W], [[912, 300]])
    await putMembers(z.id, [{ userId: b.uid, level: 20 }])
    await putMembers(w.id, [{ userId: b.uid, level: 20 }])
    const vb = await open({ state: b.state, who: 'fling-b' })
    await goBoard(vb, hash, '0,0,1', [c.id])
    await flick(vb, c.id, -200, 0)
    await landed(vb, '방문자 안에서 왼쪽으로', c.id, slotRect(Z, HALF, 'l'), 'l')
    await put(vb, c.id, 700, 300)
    await flick(vb, c.id, -400, 0)
    await sleep(1500)
    const k = await getCard(c.id)
    check('방문자가 구역 밖으로 던짐 = 제자리(저장 없음)', same(pick(k), { x: 700, y: 300, ...SIZE }) && k.snap === null && k.zoneId === z.id, { ...pick(k), zoneId: k.zoneId, snap: k.snap })
    check('  화면도 제자리', await screenIs(vb, c.id, { x: 700, y: 300, ...SIZE }), await cardRect(vb, c.id))
    check('  "주인만" 알림', (await text(vb, NOTICE)).includes('주인만'), await text(vb, NOTICE))
    await vb.close()
    const v = await account('c')
    await putMembers(z.id, [{ userId: b.uid, level: 20 }, { userId: v.uid, level: 10 }])
    const vc = await open({ state: v.state, who: 'fling-c' })
    await goBoard(vc, hash, '0,0,1', [c.id])
    const before = await getCard(c.id)
    await flick(vc, c.id, -200, 0)
    await sleep(1500)
    const after = await getCard(c.id)
    check('보기 방문자가 던짐 = 아무 변화 없음', same(pick(after), pick(before)) && after.snap === null && after.rev === before.rev, { before: pick(before), after: pick(after) })
    await vc.close()
    setFocus(page)
  })

  // ===== 머물러 맞추기(FL-Q12) =====
  await step('머물러 맞추기: 위 가운데 0.6초 = 위 1/2 · 1.2초 = 꽉 · 아래 가운데 = 아래 1/2', async () => {
    const S = { x: 256, y: 96, w: 640, h: 480 }
    const HOME = [448, 240]
    const { hash, zs: [z], cards: [c, n] } = await setup('hover', [S], [HOME, [960, 600]])
    await goBoard(page, hash, '0,0,1', [c.id, n.id])
    const TOP = { x: S.x + 320, y: S.y + 12 }, BOTTOM = { x: S.x + 320, y: S.y + S.h - 12 }, LEFT = { x: S.x + 12, y: S.y + 240 }
    const preview = () => page.locator('[data-zone-snap]').first().evaluate((e) => ({ state: e.getAttribute('data-zone-snap'), slot: e.getAttribute('data-zone-snap-slot'), label: e.textContent.trim() }), null, { timeout: 500 }).catch(() => null)
    const hold = async (target, wait) => {
      const from = await headPoint(page, c.id)
      await press(page, from)
      await moveSteps(page, from, { x: from.x + 20, y: from.y - 24 }, 4)
      await moveSteps(page, { x: from.x + 20, y: from.y - 24 }, target, 12)
      await sleep(wait)
    }
    const drop = async () => {
      await page.mouse.up()
      await sleep(600)
    }
    const home = async () => put(page, c.id, ...HOME)
    // 표시가 처음 그 (상태:칸)이 된 시각을 화면 안에서 잼
    await page.evaluate(() => {
      const at = (window.__snapAt = {})
      new MutationObserver(() => {
        const e = document.querySelector('[data-zone-snap]')
        if (e) at[`${e.getAttribute('data-zone-snap')}:${e.getAttribute('data-zone-snap-slot')}`] ??= performance.now()
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-zone-snap', 'data-zone-snap-slot'] })
    })
    await hold(TOP, 100)
    let p = await preview()
    check('위 가운데에 닿으면 미리보기 t(아직 wait) · "1/2"', p?.state === 'wait' && p.slot === 't' && p.label.startsWith('1/2'), p)
    const mark = await rectOf(page.locator('[data-zone-snap]'))
    check('  미리보기 = 위 1/2 자리', same(mark, slotRect(S, HALF, 't'), 1.5), mark)
    await sleep(700)
    p = await preview()
    check('0.6초 뒤 armed t · "1/2 · 더 머물면 꽉"', p?.state === 'armed' && p.slot === 't' && p.label === '1/2 · 더 머물면 꽉', p)
    await sleep(800)
    p = await preview()
    check('1.2초 뒤 armed full · "꽉"', p?.state === 'armed' && p.slot === 'full' && p.label === '꽉', p)
    const t = await page.evaluate(() => window.__snapAt)
    const t0 = t['wait:t'], t1 = t['armed:t'], t2 = t['armed:full']
    check('시간: t armed ≈ 0.6초 · full ≈ 1.2초', t1 - t0 >= 560 && t1 - t0 <= 850 && t2 - t0 >= 1150 && t2 - t0 <= 1500, { armedT: Math.round(t1 - t0), full: Math.round(t2 - t0) })
    await moveSteps(page, TOP, { x: S.x + 320, y: S.y + 200 }, 5)
    await sleep(100)
    check('벽에서 떨어지면 미리보기 없음', (await preview()) === null, await preview())
    await drop()
    check('벗어나 놓으면 맞추지 않음', (await getCard(c.id)).snap === null)

    await home()
    await hold(TOP, 150)
    await drop()
    check('0.6초 전에 놓으면 맞추지 않음', (await getCard(c.id)).snap === null, (await getCard(c.id)).snap)

    await home()
    await hold(TOP, 700)
    await drop()
    await landed(page, '위 가운데 0.6초 뒤 놓음 = 위 1/2', c.id, slotRect(S, HALF, 't'), 't')
    check('  구역 방향 row', (await zoneOf(hash, z.id)).splitDir === 'row', await zoneOf(hash, z.id))

    await home()
    await hold(TOP, 1500)
    await drop()
    await landed(page, '위 가운데 1.2초 뒤 놓음 = 꽉', c.id, slotRect(S, HALF, 'full'), 'full')

    await home()
    await hold(BOTTOM, 150)
    p = await preview()
    await sleep(1400)
    const q = await preview()
    check('아래 가운데 = b(미리보기) · 더 머물러도 b(꽉 없음)', p?.slot === 'b' && q?.state === 'armed' && q.slot === 'b' && q.label === '1/2', { p, q })
    await drop()
    await landed(page, '아래 가운데에 놓음 = 아래 1/2', c.id, slotRect(S, HALF, 'b'), 'b')

    await home()
    await patchCard(n.id, { snap: { zoneId: z.id, slot: 'l' } })
    await screenIs(page, n.id, slotRect(S, HALF, 'l'))
    await hold(TOP, 700)
    await drop()
    await landed(page, '좌우 구역에서 위 가운데 = 위 1/2', c.id, slotRect(S, HALF, 't'), 't')
    await landed(page, '  원래 왼쪽 카드 = 아래 1/2', n.id, slotRect(S, HALF, 'b'), 'b')

    await home()
    await hold(LEFT, 850)
    await drop()
    await landed(page, '위아래 구역에서 왼쪽 벽 = 왼쪽 1/2', c.id, slotRect(S, HALF, 'l'), 'l')
    await landed(page, '  아래 카드 = 오른쪽 1/2', n.id, slotRect(S, HALF, 'r'), 'r')
  })

  // ===== 위치 영역(FL-5 던지기, FL-6부터 서버가 area를 기억) — 나머지 위치 영역 항목은 f5-area =====
  // 위치 = 이 브라우저 localStorage(x·y = 영역 가운데, 크기 = 등록한 화면 크기 sw·sh ÷ s). (960,400) -> (640,200) 640x400
  const withSpots = async (hash, spots) => {
    const pg = await open({ state: a.state, who: 'fling-spot' })
    // 심기는 처음 한 번만: 새로고침 때 앱이 채운 id·sw·sh를 덮지 않게
    await pg.addInitScript(([k, v]) => void (localStorage.getItem('__seeded') || (localStorage.setItem(k, v), localStorage.setItem('__seeded', '1'))), ['nexus.user.desk.camSpots', JSON.stringify({ [hash]: spots })])
    return pg
  }
  const spotId = (pg, hash, l) => pg.evaluate(([h, l]) => JSON.parse(localStorage.getItem('nexus.user.desk.camSpots') ?? '{}')[h]?.[l]?.id, [hash, l])
  const AREA = { x: 640, y: 200, w: 640, h: 400 }
  const spotAt = { x: 960, y: 400, s: 1.25, t: 1, sw: 800, sh: 500 } // 800x500 ÷ 1.25 = 640x400
  const spotB = { x: 2400, y: 400, s: 1.25, t: 1, sw: 800, sh: 500 }
  const areaStyle = (pg, l) => pg.locator(`[data-spot-area="${l}"]`).evaluate((e) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: parseFloat(e.style.width), h: parseFloat(e.style.height) }))

  await step('위치 영역: 늘 그려짐 · 던지면 영역의 1/2 · 한 번 더 = 1/4 둘(서버가 area 기억)', async () => {
    const { hash, cards: [c1, c2] } = await setup('spot', [], [[96, 256], [96, 480]])
    const pg = await withSpots(hash, { A: spotAt, B: spotB })
    await goBoard(pg, hash, '0,0,1', [c1.id, c2.id])
    check('위치 영역 A가 그려짐(점선)', await waitFor(async () => (await count(pg, '[data-spot-area="A"]')) === 1, 3000), await count(pg, '[data-spot-area]'))
    check('  자리·크기 = (640,200) 640x400', same(await areaStyle(pg, 'A'), AREA, 1), await areaStyle(pg, 'A'))
    await flick(pg, c1.id, 240, 0)
    await landed(pg, '위치 영역으로 던짐 = 영역 왼쪽 1/2', c1.id, slotRect(AREA, HALF, 'l'), null)
    check('  구역 소속 없음 · snap null', (await getCard(c1.id)).zoneId === null && (await getCard(c1.id)).snap === null)
    const key = await spotId(pg, hash, 'A'), k1 = await getCard(c1.id)
    check('  area = {key = 위치 A의 id, slot l, 놓기 전 256x176}', !!key && k1.area?.key === key && k1.area.slot === 'l' && k1.area.preW === 256 && k1.area.preH === 176, { key, area: k1.area })
    await flick(pg, c2.id, 240, 0)
    await landed(pg, '한 번 더 = 던진 카드 bl', c2.id, slotRect(AREA, HALF, 'bl'), null)
    await landed(pg, '  원래 카드 tl', c1.id, slotRect(AREA, HALF, 'tl'), null)
    await goBoard(pg, hash, '0,0,1', [c1.id, c2.id])
    check('새로고침 뒤 자리 그대로', (await screenIs(pg, c1.id, slotRect(AREA, HALF, 'tl'))) && (await screenIs(pg, c2.id, slotRect(AREA, HALF, 'bl'))))
    const after = [await getCard(c1.id), await getCard(c2.id)]
    check('  area 칸 = tl · bl · key = 위치 A의 id 그대로', after[0].area?.slot === 'tl' && after[1].area?.slot === 'bl' && after.every((c) => c.area?.key === key) && (await spotId(pg, hash, 'A')) === key, after.map((c) => c.area))
    await pg.close()
    setFocus(page)
  })

  await step('위치 영역: 화면 밖 영역은 대상 아님 · 구역과 겹치면 구역', async () => {
    const { hash, cards: [c] } = await setup('spot-off', [], [[400, 304]])
    const pg = await withSpots(hash, { B: spotB })
    await goBoard(pg, hash, '0,0,1', [c.id])
    await flick(pg, c.id, 240, 0)
    await landed(pg, '화면 밖 영역 쪽 = 카메라 끝', c.id, { x: 1008, y: 304, ...SIZE }, null)
    await pg.close()
    const ZS = { x: 640, y: 200, w: 576, h: 400 }
    const s2 = await setup('spot-zone', [ZS], [[96, 256]])
    const pg2 = await withSpots(s2.hash, { A: spotAt })
    await goBoard(pg2, s2.hash, '0,0,1', [s2.cards[0].id])
    await flick(pg2, s2.cards[0].id, 240, 0)
    await landed(pg2, '구역·영역이 같은 자리 = 구역에 맞춤', s2.cards[0].id, slotRect(ZS, HALF, 'l'), 'l')
    check('  area 기억 없음(구역 우선)', (await getCard(s2.cards[0].id)).area === null, (await getCard(s2.cards[0].id)).area)
    await pg2.close()
    setFocus(page)
  })

  // ===== 폰 =====
  await step('폰: 손가락 던지기(구역 · 카메라 끝 · 좁음 · 느리게)', async () => {
    const P = { x: 16, y: 320, w: 352, h: 432 }
    const { hash, zs: [z], cards: [c, d, e] } = await setup('phone', [P], [[64, 80], [64, -400], [16, -700]])
    const tp = await open({ phone: true, state: a.state, who: 'fling-phone' })
    await goBoard(tp, hash, '0,0,1', [c.id])
    const touch = { type: 'touch' }
    await flick(tp, c.id, 0, 150, touch)
    await landed(tp, '폰: 위에서 아래로 = 위 1/2', c.id, slotRect(P, HALF, 't'), 't')
    check('폰: 구역 방향 row', (await zoneOf(hash, z.id)).splitDir === 'row', await zoneOf(hash, z.id))
    await flick(tp, c.id, 0, 150, touch)
    await landed(tp, '폰: 맞춘 카드를 안에서 아래로 = 아래 1/2', c.id, slotRect(P, HALF, 'b'), 'b')
    await flick(tp, c.id, 0, -150, touch)
    await landed(tp, '폰: 다시 위로 = 위 1/2', c.id, slotRect(P, HALF, 't'), 't')

    // 1/4 둘(240씩 + 간격 = 504)이 폭 352에 안 들어감 -> 던지기를 못 놓고 그냥 놓기
    await patchCard(d.id, { x: 64, y: 80 })
    await goBoard(tp, hash, '0,0,1', [c.id, d.id])
    await flick(tp, d.id, 0, 150, touch)
    await sleep(1200)
    let k = await getCard(d.id)
    check('(약속 밖) 폰: 1/4이 좁으면 맞추지 않고 그 자리에 놓음', k.snap === null && k.w === 256 && k.x === 64 && k.y === 224, { ...pick(k), snap: k.snap })
    check('(약속 밖) 폰: "좁아" 알림', (await text(tp, NOTICE)).includes('좁아'), await text(tp, NOTICE))
    check('  맞춰 둔 카드는 그대로', (await getCard(c.id)).snap?.slot === 't', (await getCard(c.id)).snap)
    await patchCard(d.id, { x: 64, y: -400 })

    await patchCard(e.id, { x: 16, y: 80 })
    await goBoard(tp, hash, '0,0,1', [c.id, e.id])
    await flick(tp, e.id, 150, 0, touch)
    await landed(tp, '폰: 오른쪽으로 = 카메라 끝 floor16(390-8-256)=112', e.id, { x: 112, y: 80, ...SIZE }, null)
    await flick(tp, e.id, -100, 0, touch)
    await landed(tp, '폰: 왼쪽으로 = 16', e.id, { x: 16, y: 80, ...SIZE }, null)
    await slow(tp, e.id, 48, 64, touch)
    await landed(tp, '폰: 느리게 끌어 놓음 = 그 자리', e.id, { x: 64, y: 144, ...SIZE }, null)
    const bare = await setup('phone-edge', [], [[64, 208]])
    await goBoard(tp, bare.hash, '0,0,1', [bare.cards[0].id])
    await flick(tp, bare.cards[0].id, 0, 150, touch)
    await landed(tp, '폰: 아래로 = floor16(844-40-8-176)=608', bare.cards[0].id, { x: 64, y: 608, ...SIZE }, null)
    await flick(tp, bare.cards[0].id, 0, -200, touch)
    await landed(tp, '폰: 위로 = 16', bare.cards[0].id, { x: 64, y: 16, ...SIZE }, null)
    await tp.close()
    setFocus(page)
  })

  const g = [...GAPS].sort((p, q) => p - q)
  info(`합성 던지기 걸음의 실제 간격(속도는 이벤트 timeStamp로 잼): 중앙 ${Math.round(g[g.length >> 1])}ms · 90% ${Math.round(g[Math.floor(g.length * 0.9)])}ms · 최대 ${Math.round(g[g.length - 1])}ms (${g.length}걸음)`)
  for (const h of hashes) await delBoard(h)
}
