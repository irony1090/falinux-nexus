// F5 시험 묶음 snap: 맞춤(F5-3(맞춤)) — 가장자리 0.6초 · 칸 일곱 · 48px 유지 · 경계선 · 구역 크기 · 방문자. PC + 폰 터치
import { allow } from './f4-lib.mjs'
import {
  GONE_404,
  A, FOLDER_MIN, account, cardRect, check, count, delBoard, getCard, goBoard, headPoint, info, look, mkCard, mkZone, moveSteps, newBoard, open, patchCard,
  patchZone, pick, press, putMembers, rectOf, same, setFocus, sleep, slotRect, splitRange, splitOf, step, text, touchOf, until, waitFor, zoneOf,
} from './f5-lib.mjs'

const NOTICE = '.MuiSnackbarContent-message'
const bar = (z, axis) => `[data-zone-split="${z}-${axis}"]`
const handle = (id, h) => `[data-zone-handle="${id}-${h}"]`
const HALF = { x: 0.5, yl: 0.5, yr: 0.5 }
const cut = (len, r) => Math.round(len * r)
const preview = (page) => page.locator('[data-zone-snap]').first().evaluate((e) => ({ state: e.getAttribute('data-zone-snap'), slot: e.getAttribute('data-zone-snap-slot') }), null, { timeout: 500 }).catch(() => null)

// 카드 머리 띠를 잡아 target까지 끌고 머무름(놓지 않음)
async function holdCardAt(page, id, target, wait = 800) {
  const from = await headPoint(page, id)
  await press(page, from)
  await moveSteps(page, from, { x: from.x + 20, y: from.y - 24 }, 4)
  await moveSteps(page, { x: from.x + 20, y: from.y - 24 }, target, 12)
  await sleep(wait)
}
// 끌어다 놓아 맞춤. 놓기 전 미리보기를 돌려줌
async function snapTo(page, id, target, wait) {
  await holdCardAt(page, id, target, wait)
  const p = await preview(page)
  await page.mouse.up()
  await sleep(500)
  return p
}
// 경계선 손잡이를 (dx, dy)만큼 끔. at = 띠 위의 점 고르기
async function dragBar(page, sel, dx, dy, { fy = 0.5, fx = 0.5, during } = {}) {
  const r = await rectOf(page.locator(sel))
  const at = { x: r.x + r.w * fx, y: r.y + r.h * fy }
  await press(page, at)
  await moveSteps(page, at, { x: at.x + dx, y: at.y + dy }, 10)
  await sleep(150)
  const seen = during ? await during() : undefined
  await page.mouse.up()
  await sleep(900)
  return seen
}
// 화면 카드 자리가 서버 값과 같아질 때까지(cam 0,0,1)
const screenIs = (page, id, want) => waitFor(async () => same(await cardRect(page, id), want, 1.5), 4000)

export async function gSnap() {
  allow(GONE_404)
  allow(/status of 400/)
  const hashes = []
  const a = await account('a')
  const page = await open({ state: a.state, who: 'snap' })

  const hash = await newBoard('f5-snap')
  hashes.push(hash)
  const Z = { x: 256, y: 96, w: 640, h: 480 }
  const zone = await mkZone(hash, Z, '맞춤')
  const HOME = { x: 448, y: 240, w: 256, h: 176 }
  const c1 = await mkCard(hash, HOME.x, HOME.y)
  await goBoard(page, hash, '0,0,1', [c1.id])
  const AT = {
    l: { x: Z.x + 12, y: Z.y + 240 },
    r: { x: Z.x + Z.w - 12, y: Z.y + 240 },
    t: { x: Z.x + 320, y: Z.y + 12 },
    full: { x: Z.x + 320, y: Z.y + 12 }, // 같은 자리에 더 머물면(1.2초) — FL-Q12
    b: { x: Z.x + 320, y: Z.y + Z.h - 12 },
    tl: { x: Z.x + 12, y: Z.y + 30 },
    tr: { x: Z.x + Z.w - 12, y: Z.y + 30 },
    bl: { x: Z.x + 12, y: Z.y + Z.h - 30 },
    br: { x: Z.x + Z.w - 12, y: Z.y + Z.h - 30 },
  }
  // 맞춤을 풀고 처음 자리로
  const home = async () => {
    await patchCard(c1.id, HOME)
    await screenIs(page, c1.id, HOME)
  }

  await step('머묾 -> 미리보기 -> 0.6초 뒤 armed', async () => {
    // 표시가 처음 'wait'·'armed'가 된 시각을 화면 안에서 잼(시험 쪽 지연과 무관하게)
    await page.evaluate(() => {
      const at = (window.__snapAt = {})
      new MutationObserver(() => {
        const s = document.querySelector('[data-zone-snap]')?.getAttribute('data-zone-snap')
        if (s && at[s] === undefined) at[s] = performance.now()
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-zone-snap'] })
    })
    await holdCardAt(page, c1.id, AT.l, 100)
    const p = await preview(page)
    check('왼쪽 벽에 닿으면 미리보기(아직 armed 아님)', p?.state === 'wait' && p.slot === 'l', p)
    const mark = await rectOf(page.locator('[data-zone-snap]'))
    check('미리보기 자리·크기 = 왼쪽 반(약속 식)', same(mark, slotRect(Z, HALF, 'l'), 1.5), mark)
    await sleep(800)
    check('머무르면 armed', (await preview(page))?.state === 'armed', await preview(page))
    const t = await page.evaluate(() => window.__snapAt)
    check('미리보기가 뜬 뒤 0.6초에 armed', t.armed - t.wait >= 560 && t.armed - t.wait <= 800, { ms: Math.round(t.armed - t.wait) })
    await look(page, 'snap-armed')
    await moveSteps(page, AT.l, { x: Z.x + 200, y: Z.y + 240 }, 5)
    await sleep(100)
    check('벽에서 떨어지면 미리보기 없음', (await preview(page)) === null, await preview(page))
    await page.mouse.up()
    await sleep(700)
    check('미리보기를 벗어나 놓으면 맞추지 않음', (await getCard(c1.id)).snap === null)
    await home()
    await holdCardAt(page, c1.id, AT.l, 120)
    await page.mouse.up()
    await sleep(700)
    const k = await getCard(c1.id)
    check('0.6초 전에 놓으면 맞추지 않고 그냥 옮김', k.snap === null && k.w === 256 && k.h === 176 && k.x !== HOME.x, { snap: k.snap, ...pick(k) })
    await home()
  })

  await step('칸 아홉', async () => {
    for (const [slot, at] of Object.entries(AT)) {
      await home()
      // 위 가운데: 벽 띠에 들어선 때부터 0.6초 = t, 1.2초 = full (끄는 걸음이 띠 안에서 0.3초까지 걸림)
      const p = await snapTo(page, c1.id, at, slot === 'full' ? 1500 : slot === 't' ? 700 : 800)
      const want = slotRect(Z, HALF, slot)
      const got = await until(() => getCard(c1.id), (c) => c.snap?.slot === slot && same(pick(c), want), 4000)
      const k = got.v
      check(`칸 ${slot}: armed 미리보기`, p?.state === 'armed' && p.slot === slot, p)
      check(`칸 ${slot}: 서버 자리·크기 = 약속 식, 맞추기 전 크기 256x176, 구역 소속`, got.ok && k.snap.preW === 256 && k.snap.preH === 176 && k.zoneId === zone.id, { want, got: k && pick(k), snap: k?.snap })
      check(`칸 ${slot}: 화면 카드 = 서버 값`, await screenIs(page, c1.id, want), await cardRect(page, c1.id))
    }
    await home()
    let p = await snapTo(page, c1.id, { x: Z.x + 60, y: Z.y + 10 })
    check('위 벽의 왼쪽 끝(폭 1/4 안) = 왼쪽 위 귀', p?.slot === 'tl' && (await until(() => getCard(c1.id), (c) => c.snap?.slot === 'tl')).ok, p)
    await home()
    await holdCardAt(page, c1.id, { x: Z.x + 320, y: Z.y + 240 })
    p = await preview(page)
    await page.mouse.up()
    await sleep(700)
    check('구역 한가운데 = 맞춤 없음', p === null && (await getCard(c1.id)).snap === null, p)
    await home()
  })

  await step('48px 유지·끌어내면 원래 크기', async () => {
    await snapTo(page, c1.id, AT.l)
    const want = slotRect(Z, HALF, 'l')
    await until(() => getCard(c1.id), (c) => c.snap?.slot === 'l')
    await screenIs(page, c1.id, want)
    check('전제: 맞춘 카드에는 크기 손잡이 없음', (await count(page, `[data-board-resize="${c1.id}"]`)) === 0, await count(page, `[data-board-resize="${c1.id}"]`))
    const rev = (await getCard(c1.id)).rev
    let h = await headPoint(page, c1.id)
    await press(page, h)
    await sleep(80)
    await page.mouse.up()
    await sleep(500)
    let k = await getCard(c1.id)
    check('머리 띠를 누르기만 = 맞춤·자리 그대로(분할-5(누르면 조금 움직임))', k.snap?.slot === 'l' && same(pick(k), want) && same(await cardRect(page, c1.id), want, 1), { rev0: rev, ...pick(k), screen: await cardRect(page, c1.id) })
    for (const d of [20, 40]) {
      await sleep(400)
      h = await headPoint(page, c1.id)
      await press(page, h)
      await moveSteps(page, h, { x: h.x + d, y: h.y }, 6)
      await sleep(100)
      const during = await cardRect(page, c1.id)
      await page.mouse.up()
      await sleep(600)
      k = await getCard(c1.id)
      check(`${d}px 끌기(48 안) = 그대로(끄는 동안에도 안 움직임)`, k.snap?.slot === 'l' && same(pick(k), want) && same(during, want, 1.5), { during, got: pick(k), snap: k.snap })
    }
    h = await headPoint(page, c1.id)
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 30, y: h.y + 30 }, 3)
    await moveSteps(page, { x: h.x + 30, y: h.y + 30 }, { x: h.x + 190, y: h.y + 150 }, 8)
    await sleep(150)
    const during = await cardRect(page, c1.id)
    await look(page, 'snap-lifted')
    check('48px 넘게 끌면 끄는 동안 맞추기 전 크기(분할-2(빼면 원래 크기))', Math.abs(during.w - 256) < 1.5 && Math.abs(during.h - 176) < 1.5, during)
    await page.mouse.up()
    const got = await until(() => getCard(c1.id), (c) => c.snap === null)
    k = got.v
    check('놓으면 맞춤이 풀리고 원래 크기·16 격자', got.ok && k.w === 256 && k.h === 176 && k.x % 16 === 0 && k.y % 16 === 0, { snap: k.snap, ...pick(k) })
    check('화면도 원래 크기', await screenIs(page, c1.id, pick(k)), await cardRect(page, c1.id))
    check('풀린 카드는 크기 손잡이가 다시 있음', await waitFor(async () => (await count(page, `[data-board-resize="${c1.id}"]`)) > 0, 3000))
  })

  await step('경계선(세로·가로·만나는 곳·최소에서 멈춤)', async () => {
    await patchCard(c1.id, { snap: { zoneId: zone.id, slot: 'l' } })
    const c2 = await mkCard(hash, 960, 96), c3 = await mkCard(hash, 960, 400)
    await patchCard(c2.id, { snap: { zoneId: zone.id, slot: 'tr' } })
    await patchCard(c3.id, { snap: { zoneId: zone.id, slot: 'br' } })
    await goBoard(page, hash, '0,0,1', [c1.id, c2.id, c3.id])
    await page.locator(bar(zone.id, 'x')).waitFor({ state: 'attached' })
    const have = await page.locator(`[data-zone-split^="${zone.id}-"]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-zone-split').split('-')[1]).sort())
    check('경계선 손잡이 = 세로 · 오른쪽 열 가로 · 만나는 곳(왼쪽 열은 하나라 가로 없음)', JSON.stringify(have) === JSON.stringify(['x', 'xyr', 'yr']), have)
    await look(page, 'snap-three')
    const three = async (sp, name) => {
      const want = [slotRect(Z, sp, 'l'), slotRect(Z, sp, 'tr'), slotRect(Z, sp, 'br')]
      const got = await until(async () => [await getCard(c1.id), await getCard(c2.id), await getCard(c3.id)], (cs) => cs.every((c, i) => same(pick(c), want[i])), 4000)
      const z = await zoneOf(hash, zone.id)
      const sz = splitOf(z)
      const ratioOk = ['x', 'yl', 'yr'].every((key) => Math.abs(sz[key] - sp[key]) < 0.002)
      check(`${name}: 맞춘 카드 셋 서버 값 = 새 비율`, got.ok, { want, got: got.v.map(pick), split: sz })
      check(`${name}: 구역 비율 저장`, ratioOk, { want: sp, got: sz })
      for (const [i, c] of [c1, c2, c3].entries()) if (!(await screenIs(page, c.id, want[i]))) return check(`${name}: 화면 = 서버`, false, { id: c.id, screen: await cardRect(page, c.id), want: want[i] })
      return check(`${name}: 화면 = 서버`, true)
    }
    let live = await dragBar(page, bar(zone.id, 'x'), 48, 0, { fy: 0.1, during: async () => [await cardRect(page, c1.id), await cardRect(page, c2.id)] })
    check('끄는 동안 양쪽 카드가 같이 바뀜', Math.abs(live[0].w - 356) < 2 && Math.abs(live[1].x - (Z.x + 372)) < 2, live)
    await three({ x: 368 / 640, yl: 0.5, yr: 0.5 }, '세로 경계선 +48')
    await dragBar(page, bar(zone.id, 'yr'), 0, -40, { fx: 0.8 })
    await three({ x: 368 / 640, yl: 0.5, yr: 200 / 480 }, '오른쪽 가로 경계선 -40')
    await dragBar(page, bar(zone.id, 'xyr'), -48, 48)
    await three({ x: 320 / 640, yl: 0.5, yr: 248 / 480 }, '만나는 곳 (-48,+48)')
    // 범위: 양쪽 칸 = 종류 최소 + 구역의 15% 이상
    const [xlo, xhi] = splitRange(640, FOLDER_MIN.w, FOLDER_MIN.w)
    await dragBar(page, bar(zone.id, 'x'), -600, 0, { fy: 0.1 })
    await three({ x: xlo / 640, yl: 0.5, yr: 248 / 480 }, '왼쪽 끝까지 = 왼쪽 칸 240에서 멈춤')
    await dragBar(page, bar(zone.id, 'x'), 600, 0, { fy: 0.1 })
    await three({ x: xhi / 640, yl: 0.5, yr: 248 / 480 }, '오른쪽 끝까지 = 오른쪽 칸 240에서 멈춤')
    const [ylo, yhi] = splitRange(480, FOLDER_MIN.h, FOLDER_MIN.h)
    await dragBar(page, bar(zone.id, 'yr'), 0, -450, { fx: 0.8 })
    await three({ x: xhi / 640, yl: 0.5, yr: ylo / 480 }, '위 끝까지 = 위 칸 160에서 멈춤')
    await dragBar(page, bar(zone.id, 'yr'), 0, 450, { fx: 0.8 })
    await three({ x: xhi / 640, yl: 0.5, yr: yhi / 480 }, '아래 끝까지 = 아래 칸 160에서 멈춤')

    // 맞춘 카드의 이웃 쪽 변 = 경계선(F5-Q10)
    await A().must('PATCH', `/zones/${zone.id}/split`, { x: 0.5, yr: 0.5 })
    await screenIs(page, c1.id, slotRect(Z, HALF, 'l'))
    const r = await cardRect(page, c1.id)
    const edge = { x: r.x + r.w - 2, y: r.y + 60 }
    await press(page, edge)
    await moveSteps(page, edge, { x: edge.x + 32, y: edge.y }, 8)
    await sleep(150)
    await page.mouse.up()
    await sleep(900)
    const k = await getCard(c1.id), n = await getCard(c2.id)
    check('F5-Q10: 맞춘 카드의 이웃 쪽 변을 끌면 경계선이 움직임(이웃도 같이)', Math.abs(k.w - (slotRect(Z, HALF, 'l').w + 32)) <= 2 && k.snap?.slot === 'l' && Math.abs(n.x - (Z.x + cut(640, 0.5) + 4 + 32)) <= 2, { k: pick(k), n: pick(n) })

    // 왼쪽 열 가로 경계선
    await A().must('PATCH', `/zones/${zone.id}/split`, { x: 0.5, yr: 0.5, yl: 0.5 })
    await A().must('DELETE', `/cards/${c2.id}`)
    await A().must('DELETE', `/cards/${c3.id}`)
    await patchCard(c1.id, { snap: { zoneId: zone.id, slot: 'tl' } })
    const c4 = await mkCard(hash, 960, 96)
    await patchCard(c4.id, { snap: { zoneId: zone.id, slot: 'bl' } })
    await goBoard(page, hash, '0,0,1', [c1.id, c4.id])
    await page.locator(bar(zone.id, 'yl')).waitFor({ state: 'attached' })
    await dragBar(page, bar(zone.id, 'yl'), 0, 40, { fx: 0.3 })
    const sp = { x: 0.5, yl: 280 / 480, yr: 0.5 }
    const got = await until(async () => [await getCard(c1.id), await getCard(c4.id)], (cs) => same(pick(cs[0]), slotRect(Z, sp, 'tl')) && same(pick(cs[1]), slotRect(Z, sp, 'bl')))
    check('왼쪽 가로 경계선 +40: 위·아래 카드가 같이', got.ok, got.v.map(pick))
    await A().must('DELETE', `/cards/${c4.id}`)
  })

  await step('구역 키우기 = 비율대로 다시 계산', async () => {
    await patchCard(c1.id, { snap: { zoneId: zone.id, slot: 'l' } })
    const c2 = await mkCard(hash, 960, 96)
    await patchCard(c2.id, { snap: { zoneId: zone.id, slot: 'tr' } })
    await A().must('PATCH', `/zones/${zone.id}/split`, { x: 0.55, yl: 0.5, yr: 0.4 })
    await goBoard(page, hash, '0,0,1', [c1.id, c2.id])
    const sp = splitOf(await zoneOf(hash, zone.id))
    const grow = async (h, dx, dy, want, name) => {
      const r = await rectOf(page.locator(handle(zone.id, h)))
      const at = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
      await press(page, at)
      await moveSteps(page, at, { x: at.x + dx, y: at.y + dy }, 10)
      await sleep(150)
      const live = await cardRect(page, c1.id)
      await page.mouse.up()
      await sleep(900)
      const z = await zoneOf(hash, zone.id)
      const k = await getCard(c1.id), n = await getCard(c2.id)
      check(`${name}: 구역 크기 저장·비율 유지(F5-Q7)`, z.w === want.w && z.h === want.h && Math.abs(z.splitX - sp.x) < 0.001 && Math.abs(z.splitYr - sp.yr) < 0.001, { z: pick(z), split: splitOf(z) })
      check(`${name}: 맞춘 카드 칸 다시 계산(분할-6(구역 크기에 맞춰 따라옴))`, same(pick(k), slotRect(want, sp, 'l')) && same(pick(n), slotRect(want, sp, 'tr')), { k: pick(k), n: pick(n), want: [slotRect(want, sp, 'l'), slotRect(want, sp, 'tr')] })
      check(`${name}: 끄는 동안 미리보기 = 결과`, same(live, slotRect(want, sp, 'l'), 1.5), live)
    }
    await grow('r', 160, 0, { ...Z, w: 800 }, '오른쪽 +160')
    await grow('b', 0, 64, { ...Z, w: 800, h: 544 }, '아래 +64')
    await look(page, 'snap-grown')
    await A().must('DELETE', `/cards/${c2.id}`)
    await patchCard(c1.id, HOME)
    await patchZone(zone.id, { w: 640, h: 480 })
  })

  await step('시험-S5-3(줄인 구역의 경계선이 막힘): 줄이면 비율이 새 크기에 맞음', async () => {
    const h2 = await newBoard('f5-snap-shrink')
    hashes.push(h2)
    const S = { x: 256, y: 96, w: 800, h: 480 }
    const z = await mkZone(h2, S, '줄이기')
    const c = await mkCard(h2, 448, 240)
    await patchCard(c.id, { snap: { zoneId: z.id, slot: 'l' } })
    await A().must('PATCH', `/zones/${z.id}/split`, { x: 0.838 })
    await goBoard(page, h2, '0,0,1', [c.id])
    const r = await rectOf(page.locator(handle(z.id, 'r')))
    const at = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
    await press(page, at)
    await moveSteps(page, at, { x: at.x - 700, y: at.y }, 20)
    await sleep(200)
    await page.mouse.up()
    await sleep(900)
    // 폭 320: 왼쪽 칸 240 + 12, 빈 오른쪽 15%(48) + 12 가 들어가는 가장 좁은 16 격자 폭
    let s = await zoneOf(h2, z.id)
    let k = await getCard(c.id)
    check('줄이기는 경계선이 놓일 수 있는 폭(320)에서 멈춤', s.w === 320, pick(s))
    const [lo, hi] = splitRange(s.w, FOLDER_MIN.w, 0)
    check('저장한 비율이 새 크기의 범위 안', cut(s.w, s.splitX) >= lo && cut(s.w, s.splitX) <= hi, { cut: cut(s.w, s.splitX), range: [lo, hi] })
    check('맞춘 카드 = 칸(240 이상), 맞춤 유지', k.snap?.slot === 'l' && k.w >= 240 && same(pick(k), slotRect(s, splitOf(s), 'l')), pick(k))
    let res = await A().call('PATCH', `/zones/${z.id}/split`, { x: 0.5 })
    check('줄인 뒤 경계선 변경이 됨(400 아님)', res.status === 200, res)
    res = await A().call('PATCH', `/cards/${c.id}`, { snap: { zoneId: z.id, slot: 'l' } })
    check('줄인 뒤 같은 칸 다시 맞춤이 됨(400 아님)', res.status === 200, res)
    await screenIs(page, c.id, pick(res.body))
    // 범위 = 경계선 252 ~ 260(카드 폭 240 ~ 248): 오른쪽·왼쪽 끝까지 끌어 양쪽에서 멈추는지
    await dragBar(page, bar(z.id, 'x'), 60, 0, { fy: 0.2 })
    k = await getCard(c.id)
    check('화면에서 경계선을 오른쪽 끝까지 = 248', k.w === 248, { w: k.w })
    await screenIs(page, c.id, pick(k))
    await dragBar(page, bar(z.id, 'x'), -60, 0, { fy: 0.2 })
    s = await zoneOf(h2, z.id)
    k = await getCard(c.id)
    check('왼쪽 끝까지 = 240, 실패 알림 없음', k.w === 240 && (await text(page, NOTICE)) === '', { w: k.w, split: s.splitX, notice: await text(page, NOTICE) })
    const hp = await headPoint(page, c.id)
    await press(page, hp)
    await moveSteps(page, hp, { x: hp.x + 380, y: hp.y + 60 }, 10)
    await page.mouse.up()
    await until(() => getCard(c.id), (v) => v.snap === null)
    await screenIs(page, c.id, pick(await getCard(c.id)))
    const p = await snapTo(page, c.id, { x: s.x + 10, y: s.y + 240 })
    const again = await until(() => getCard(c.id), (v) => v.snap?.slot === 'l')
    check('끌어낸 뒤 화면에서 다시 맞춤이 됨', p?.state === 'armed' && again.ok && (await text(page, NOTICE)) === '', { p, notice: await text(page, NOTICE) })

    // 높이: 위·아래 귀가 다 있으면 160 + 12씩
    await A().must('DELETE', `/cards/${c.id}`)
    await patchZone(z.id, { w: 640 })
    const up = await mkCard(h2, 960, 96), dn = await mkCard(h2, 960, 400)
    await patchCard(up.id, { snap: { zoneId: z.id, slot: 'tl' } })
    await patchCard(dn.id, { snap: { zoneId: z.id, slot: 'bl' } })
    await A().must('PATCH', `/zones/${z.id}/split`, { yl: 0.62 })
    await goBoard(page, h2, '0,0,1', [up.id, dn.id])
    const b = await rectOf(page.locator(handle(z.id, 'b')))
    const bt = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    await press(page, bt)
    await moveSteps(page, bt, { x: bt.x, y: bt.y - 450 }, 20)
    await sleep(200)
    await page.mouse.up()
    await sleep(900)
    s = await zoneOf(h2, z.id)
    const u = await getCard(up.id), d = await getCard(dn.id)
    check('아래 변 줄이기 = 위·아래 칸이 160 이상인 높이(352)에서 멈춤', s.h === 352 && u.h >= 160 && d.h >= 160, { z: pick(s), u: pick(u), d: pick(d) })
    check('줄인 뒤 가로 경계선 변경 200', (await A().call('PATCH', `/zones/${z.id}/split`, { yl: 0.5 })).status === 200)
  })

  await step('칸이 종류 최소보다 좁으면 경계선을 옮김', async () => {
    const h3 = await newBoard('f5-snap-narrow')
    hashes.push(h3)
    const N = { x: 256, y: 96, w: 512, h: 480 }
    const z = await mkZone(h3, N, '좁음')
    const right = await mkCard(h3, 960, 96), c = await mkCard(h3, 384, 240)
    await patchCard(right.id, { snap: { zoneId: z.id, slot: 'r' } })
    await A().must('PATCH', `/zones/${z.id}/split`, { x: 0.3 })
    await goBoard(page, h3, '0,0,1', [right.id, c.id])
    await holdCardAt(page, c.id, { x: N.x + 10, y: N.y + 240 })
    const mark = await rectOf(page.locator('[data-zone-snap]'))
    check('미리보기도 옮긴 뒤의 칸(폭 240)', Math.abs(mark.w - 240) < 1.5, mark)
    await page.mouse.up()
    const want = { x: 252 / 512, yl: 0.5, yr: 0.5 }
    const got = await until(() => getCard(c.id), (v) => v.snap?.slot === 'l' && v.w === 240)
    const s = await zoneOf(h3, z.id), n = await getCard(right.id)
    check('맞춘 카드 폭 240, 경계선이 필요한 만큼 옮겨짐', got.ok && Math.abs(s.splitX - want.x) < 0.002, { w: got.v?.w, split: s.splitX })
    check('이웃(오른쪽) 맞춘 카드도 같이 바뀜·화면 반영', same(pick(n), slotRect(N, want, 'r')) && (await screenIs(page, right.id, slotRect(N, want, 'r'))), { n: pick(n), screen: await cardRect(page, right.id) })
  })

  await step('방문자: 조작은 맞춤·경계선, 보기는 못 함', async () => {
    const b = await account('b'), c = await account('c')
    const hv = await newBoard('f5-snap-visitor')
    hashes.push(hv)
    const V = { x: 256, y: 96, w: 512, h: 480 }, W = { x: 832, y: 96, w: 400, h: 480 }
    const z = await mkZone(hv, V, '내 구역'), w = await mkZone(hv, W, '옆 구역')
    await putMembers(z.id, [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }])
    await putMembers(w.id, [{ userId: b.uid, level: 20 }])
    const card = await mkCard(hv, 384, 240)
    const vb = await open({ state: b.state, who: 'snap-b' })
    await goBoard(vb, hv, '0,0,1', [card.id])
    await holdCardAt(vb, card.id, { x: W.x + 10, y: W.y + 240 })
    let p = await preview(vb)
    check('방문자는 놓여 있는 구역에서만: 옆 구역 벽에는 미리보기 없음', p === null, p)
    await vb.mouse.up()
    await sleep(900)
    let k = await getCard(card.id)
    check('옆 구역으로 못 옮김(제자리)', same(pick(k), { x: 384, y: 240, w: 256, h: 176 }) && k.snap === null && k.zoneId === z.id, pick(k))
    p = await snapTo(vb, card.id, { x: V.x + 10, y: V.y + 240 })
    let got = await until(() => getCard(card.id), (v) => v.snap?.slot === 'l')
    check('조작 방문자: 자기 구역에서 맞춤', p?.state === 'armed' && got.ok && got.v.zoneId === z.id, { p, snap: got.v?.snap })
    await vb.locator(bar(z.id, 'x')).waitFor({ state: 'attached', timeout: 4000 }).catch(() => {})
    check('조작 방문자: 경계선 손잡이 있음', (await count(vb, bar(z.id, 'x'))) === 1)
    const before = (await getCard(card.id)).w
    await dragBar(vb, bar(z.id, 'x'), 20, 0, { fy: 0.2 })
    got = await until(() => getCard(card.id), (v) => v.w > before)
    check('조작 방문자: 경계선을 끌면 저장', got.ok && Math.abs(got.v.w - before - 20) <= 1, { before, after: got.v?.w })

    const vc = await open({ state: c.state, who: 'snap-c' })
    await goBoard(vc, hv, '0,0,1', [card.id])
    await sleep(500)
    check('보기 방문자: 경계선 손잡이 없음', (await count(vc, '[data-zone-split]')) === 0, await count(vc, '[data-zone-split]'))
    const snapped = await getCard(card.id)
    const h = await headPoint(vc, card.id)
    await press(vc, h)
    await moveSteps(vc, h, { x: h.x + 120, y: h.y + 80 }, 8)
    await sleep(800)
    p = await preview(vc)
    await vc.mouse.up()
    await sleep(700)
    k = await getCard(card.id)
    check('보기 방문자: 맞춘 카드를 끌어도 미리보기·변화 없음', p === null && same(pick(k), pick(snapped)) && k.snap?.slot === 'l', { p, got: pick(k) })
    // 풀린 카드도 보기 방문자는 맞출 수 없음
    await patchCard(card.id, { x: 384, y: 240, w: 256, h: 176 })
    await goBoard(vc, hv, '0,0,1', [card.id])
    await holdCardAt(vc, card.id, { x: V.x + 10, y: V.y + 240 })
    p = await preview(vc)
    await vc.mouse.up()
    await sleep(700)
    k = await getCard(card.id)
    check('보기 방문자: 벽에 머물러도 미리보기 없음·저장 없음', p === null && same(pick(k), { x: 384, y: 240, w: 256, h: 176 }) && k.snap === null, { p, got: pick(k) })
    await vb.close()
    await vc.close()
    setFocus(page)
  })

  // ===== 폰 =====
  await step('폰: 손가락 맞춤·경계선·끌어내기', async () => {
    const hp = await newBoard('f5-snap-phone')
    hashes.push(hp)
    const P = { x: 16, y: 176, w: 352, h: 480 }
    const z = await mkZone(hp, P, '폰 구역')
    const c = await mkCard(hp, 64, 304)
    const tp = await open({ phone: true, state: a.state, who: 'snap-phone' })
    await goBoard(tp, hp, '0,0,1', [c.id])
    const touch = await touchOf(tp)
    let h = await headPoint(tp, c.id)
    const wall = { x: P.x + 10, y: P.y + 240 }
    await touch.start(h)
    await sleep(60)
    await touch.line(h, { x: h.x + 20, y: h.y - 30 }, { steps: 4 })
    await touch.line({ x: h.x + 20, y: h.y - 30 }, wall, { steps: 14 })
    await sleep(900)
    const p = await preview(tp)
    await look(tp, 'snap-phone-armed')
    check('폰: 왼쪽 벽에 머물면 armed', p?.state === 'armed' && p.slot === 'l', p)
    await touch.end()
    // 칸 폭 164 < 240 -> 경계선이 252/352로
    const sp = { x: 252 / 352, yl: 0.5, yr: 0.5 }
    const want = slotRect(P, sp, 'l')
    let got = await until(() => getCard(c.id), (v) => v.snap?.slot === 'l')
    check('폰: 손가락으로 맞춤(좁은 칸은 경계선이 옮겨져 폭 240)', got.ok && same(pick(got.v), want), { want, got: got.v && pick(got.v) })
    check('폰: 화면 = 서버', await screenIs(tp, c.id, want), await cardRect(tp, c.id))
    await look(tp, 'snap-phone-snapped')
    const bx = await rectOf(tp.locator(bar(z.id, 'x')))
    const bp = { x: bx.x + bx.w / 2, y: bx.y + bx.h * 0.2 }
    await touch.swipe(bp, { x: bp.x + 20, y: bp.y })
    got = await until(() => getCard(c.id), (v) => v.w === 260)
    check('폰: 경계선을 손가락으로 +20', got.ok, got.v && pick(got.v))
    await screenIs(tp, c.id, pick(got.v))
    h = await headPoint(tp, c.id)
    await touch.swipe(h, { x: h.x + 25, y: h.y + 5 })
    await sleep(700)
    let k = await getCard(c.id)
    check('폰: 25px 끌기 = 그대로', k.snap?.slot === 'l' && k.w === 260 && k.x === got.v.x, pick(k))
    await sleep(400)
    h = await headPoint(tp, c.id)
    await touch.swipe(h, { x: h.x + 60, y: h.y + 220 }, { steps: 14 })
    got = await until(() => getCard(c.id), (v) => v.snap === null)
    k = got.v
    check('폰: 48px 넘게 끌면 풀리고 원래 크기', got.ok && k.w === 256 && k.h === 176, { snap: k.snap, ...pick(k) })
    const mid = await cardRect(tp, c.id)
    check('폰: 화면도 원래 크기', Math.abs(mid.w - 256) < 1.5, mid)
    info(`폰 끌어낸 카드 자리 ${JSON.stringify(pick(k))}`)
  })

  for (const h of hashes) await delBoard(h)
}
