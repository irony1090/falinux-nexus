// F5 시험 묶음 area: FL-6(위치 영역을 구역처럼) — vault REF-fling-area.md. PC(1280x800) 위주 + 머물러 맞추기·떼기는 폰(390x844 터치)도.
// 위치 영역은 브라우저 localStorage(nexus.user.desk.camSpots)에만 있어 시험이 직접 심는다. 서버 기억 = card.area {key, slot, preW, preH}.
// 던지기 = f5-fling의 합성 도우미(PointerEvent + 이벤트 timeStamp 지정). 값(식·간격)은 앱 상수를 읽지 않고 여기에 직접 적었다. cam 0,0,1 = 탁자 좌표가 화면 좌표
import { allow } from './f4-lib.mjs'
import { flick } from './f5-fling.mjs'
import {
  GONE_404,
  A, account, camOf, cardRect, check, count, delBoard, getCard, goBoard, headPoint, info, mkCard, mkZone, moveSteps, newBoard, open, patchCard,
  pick, press, headBlank, putMembers, rectOf, same, setFocus, settleCam, sleep, slotRect, step, text, until, waitFor, touchOf,
} from './f5-lib.mjs'

const KEY = 'nexus.user.desk.camSpots' // 약속: 저장 곳
const NOTICE = '.MuiSnackbarContent-message'
const HALF = { x: 0.5, yl: 0.5, yr: 0.5, y: 0.5, xt: 0.5, xb: 0.5 }
const SPLIT = { dir: 'col', ...HALF }
const SIZE = { w: 256, h: 176 }
const AREA = { x: 640, y: 128, w: 576, h: 448 } // 반 칸 276x432, 1/4 276x212
const S = { x: 256, y: 96, w: 640, h: 480 } // 머물러 맞추기용(가운데)
const bar = (l, axis) => `[data-spot-split="${l}-${axis}"]`
const SNAPMARK = '[data-zone-snap]'
// 저장값 = 영역 사각형 -> 가운데·배율·화면 크기. s=1.25(최대 배율, ZM1)로 두어 영역 크기 = sw÷s가 적용되는지 같이 봄
const spotOf = (r, id = 'area-a', o = {}) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, s: 1.25, t: 1, id, sw: r.w * 1.25, sh: r.h * 1.25, ...o })
const areaIs = (c, slot, key = 'area-a') => (slot === null ? c.area === null : c.area?.slot === slot && c.area?.key === key)

const screenIs = (page, id, want) => waitFor(async () => same(await cardRect(page, id), want, 1.5), 4000)
const stored = (pg, hash) => pg.evaluate(([k, h]) => JSON.parse(localStorage.getItem(k) ?? '{}')[h] ?? {}, [KEY, hash])
const areaStyle = (pg, l) => pg.locator(`[data-spot-area="${l}"]`).evaluate((e) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), w: parseFloat(e.style.width), h: parseFloat(e.style.height) }))
const preview = (page) => page.locator(SNAPMARK).first().evaluate((e) => ({ state: e.getAttribute('data-zone-snap'), slot: e.getAttribute('data-zone-snap-slot'), swap: e.getAttribute('data-zone-swap'), label: e.textContent.trim() }), null, { timeout: 500 }).catch(() => null)
const areaPost = (hash, items = [], free = [], key = 'area-a') => A().must('POST', `/boards/${hash}/cards/area`, { key, items, free })
// 카드를 API로 영역의 칸에 둠(놓기 전 크기 = 지금 크기)
const placeIn = (hash, area, id, slot, split = HALF, key = 'area-a') => areaPost(hash, [{ id, ...slotRect(area, split, slot), slot }], [], key)

// 서버 카드가 want(자리·크기) + area 칸 slot(null = 기억 없음)이 되고 화면도 같은지. snap은 늘 null
async function landed(page, name, id, want, slot, key = 'area-a', screen = true) {
  const got = await until(() => getCard(id), (c) => areaIs(c, slot, key) && same(pick(c), want), 5000)
  check(`${name}: 서버 자리·크기 ${JSON.stringify(want)} · area 칸 ${slot ?? '없음'} · snap null`, got.ok && got.v.snap === null, { got: pick(got.v), area: got.v.area, snap: got.v.snap })
  if (screen) check(`${name}: 화면 = 서버`, await screenIs(page, id, pick(got.v)), { screen: await cardRect(page, id), server: pick(got.v) })
  return got.v
}
// 누른 채로 from -> to (끝에서 hold ms). 놓지 않음
async function carry(page, id, to, { hold = 100, steps = 14 } = {}) {
  const from = await headPoint(page, id)
  await press(page, from)
  await moveSteps(page, from, { x: from.x + 20, y: from.y - 24 }, 3)
  await moveSteps(page, { x: from.x + 20, y: from.y - 24 }, to, steps)
  await sleep(hold)
  return from
}
const drop = async (page) => {
  await page.mouse.up()
  await sleep(700)
}
// (dx, dy)만큼 천천히 끌어 놓음. 반환 = 놓기 직전 화면의 카드 사각형
async function dragBy(page, id, dx, dy, { hold = 200 } = {}) {
  const from = await headPoint(page, id)
  await press(page, from)
  await moveSteps(page, from, { x: from.x + dx, y: from.y + dy }, 14)
  await sleep(hold)
  const seen = await cardRect(page, id)
  await drop(page)
  return seen
}

export async function gArea() {
  allow(GONE_404)
  const hashes = []
  const a = await account('a')
  const pages = []
  // 위치를 심은 창. 심기는 처음 한 번만(새로고침 때 앱이 저장한 값을 덮지 않게)
  const withSpots = async (hash, spots, o = {}) => {
    const pg = await open({ state: a.state, who: 'area', ...o })
    await pg.addInitScript(([k, v]) => {
      if (localStorage.getItem('__seeded')) return
      localStorage.setItem(k, v)
      localStorage.setItem('__seeded', '1')
    }, [KEY, JSON.stringify({ [hash]: spots })])
    pages.push(pg)
    return pg
  }
  const done = async (...pgs) => {
    for (const pg of pgs) await pg.close()
  }
  // 새 탁자 + 카드(+ 구역) + 위치를 심은 창
  const setup = async (name, cardsAt = [], { spots = { A: spotOf(AREA) }, zones = [], phone = false } = {}) => {
    const hash = await newBoard(`f5-area-${name}`)
    hashes.push(hash)
    const zs = []
    for (const z of zones) zs.push(await mkZone(hash, z, '영역'))
    const cards = []
    for (const [x, y, w, h] of cardsAt) cards.push(await mkCard(hash, x, y, w, h))
    const page = await withSpots(hash, spots, { phone })
    return { hash, zs, cards, page, ids: cards.map((c) => c.id), go: (cam = '0,0,1') => goBoard(page, hash, cam, cards.map((c) => c.id)) }
  }

  await step('옛 저장값(id·sw·sh 없음) 채움 · 영역 크기 = sw÷s로 고정 · 창 크기를 바꿔도 그대로', async () => {
    const { hash, page, go } = await setup('old', [], { spots: { A: { x: 960, y: 400, s: 1.25, t: 1 }, B: { x: 2400, y: 400, s: 1.25, t: 1 }, C: { x: 4000, y: 400, s: 2, t: 1 } } })
    await go()
    const filled = await until(() => stored(page, hash), (v) => v.A?.id && v.A.sw && v.A.sh && v.B?.id)
    const v = filled.v
    check('화면이 뜬 뒤 id·sw·sh가 채워짐(id = 영숫자·-·_ 1~64자, sw·sh = 화면 1280x800)', filled.ok && /^[A-Za-z0-9_-]{1,64}$/.test(v.A.id) && v.A.sw === 1280 && v.A.sh === 800, v)
    check('  두 위치의 id가 다름 · x·y·s·t는 그대로', v.A?.id !== v.B?.id && v.A?.x === 960 && v.A?.y === 400 && v.A?.s === 1.25 && v.A?.t === 1, v)
    const want = { x: 448, y: 80, w: 1024, h: 640 }
    check('  영역 = (448,80) 1024x640(= 1280x800 ÷ 1.25)', same(await areaStyle(page, 'A'), want, 1), await areaStyle(page, 'A'))
    // Q-ZM1b: 한도(125%)보다 크게 등록해 둔 옛 위치의 영역은 저장된 배율 그대로(커지지 않음)
    check('  200%로 저장된 옛 위치 C의 영역 = (3680,200) 640x400(= 1280x800 ÷ 2, 125%로 잘리지 않음)', same(await areaStyle(page, 'C'), { x: 3680, y: 200, w: 640, h: 400 }, 1), await areaStyle(page, 'C'))
    await page.setViewportSize({ width: 900, height: 600 })
    await sleep(700)
    check('창을 900x600으로 줄여도 영역 크기·자리 그대로', same(await areaStyle(page, 'A'), want, 1), await areaStyle(page, 'A'))
    await page.reload()
    await page.waitForSelector('[data-spot-area="A"]', { state: 'attached', timeout: 15000 })
    await sleep(700)
    const after = await stored(page, hash)
    check('  작은 창에서 새로고침해도 그대로(id·sw·sh 그대로)', same(await areaStyle(page, 'A'), want, 1) && after.A.id === v.A.id && after.A.sw === 1280 && after.A.sh === 800, { style: await areaStyle(page, 'A'), after: after.A })
    await page.setViewportSize({ width: 1600, height: 1000 })
    await sleep(700)
    check('  창을 키워도 그대로', same(await areaStyle(page, 'A'), want, 1), await areaStyle(page, 'A'))
    await done(page)
  })

  await step('던지기(구역과 같은 규칙): 빈 영역 1/2 · 같은 쪽 = 1/4 둘(기울기) · 다 차면 맞바꿈', async () => {
    const { hash, page, cards: [c1, c2, c3], go } = await setup('fling', [[96, 256], [96, 16], [96, 576]])
    await go()
    check('위치 영역이 그려짐', await waitFor(async () => (await count(page, '[data-spot-area="A"]')) === 1, 3000))
    await flick(page, c1.id, 240, 0)
    await landed(page, '빈 영역으로 던짐 = 왼쪽 1/2', c1.id, slotRect(AREA, HALF, 'l'), 'l')
    let k = await getCard(c1.id)
    check('  area.preW·preH = 256x176 · 구역 소속 없음 · 맨 앞', k.area?.preW === 256 && k.area?.preH === 176 && k.zoneId === null && k.z > (await getCard(c3.id)).z, { area: k.area, z: k.z })
    await patchCard(c2.id, { x: 96, y: 300 })
    await screenIs(page, c2.id, { x: 96, y: 300, ...SIZE })
    await flick(page, c2.id, 240, -90)
    await landed(page, '위로 기울여 던짐 = 던진 카드 tl', c2.id, slotRect(AREA, HALF, 'tl'), 'tl')
    await landed(page, '  원래 카드 = bl', c1.id, slotRect(AREA, HALF, 'bl'), 'bl')
    check('  원래 카드의 놓기 전 크기는 그대로(256x176)', (await getCard(c1.id)).area?.preW === 256, (await getCard(c1.id)).area)
    await patchCard(c3.id, { x: 96, y: 300 })
    await screenIs(page, c3.id, { x: 96, y: 300, ...SIZE })
    await flick(page, c3.id, 240, 90)
    await landed(page, '1/4 다 참 + 아래로 기울임 = 아래 칸(bl) 차지', c3.id, slotRect(AREA, HALF, 'bl'), 'bl')
    await landed(page, '  밀려난 카드 = 던진 카드가 있던 자리 + 놓기 전 크기 · area 없음', c1.id, { x: 96, y: 300, ...SIZE }, null)
    await flick(page, c1.id, 240, -90)
    await landed(page, '위로 기울여 = 위 칸(tl)과 맞바꿈', c1.id, slotRect(AREA, HALF, 'tl'), 'tl')
    await landed(page, '  밀려난 위 카드 = 떠난 자리', c2.id, { x: 96, y: 300, ...SIZE }, null)
    await done(page)
  })

  await step('던지기: 밀려난 카드의 놓기 전 크기가 커서 그 자리가 공유 구역 위면 칸에 겹쳐 남음', async () => {
    const Z = { x: 16, y: 500, w: 480, h: 272 }
    const { hash, page, cards: [c1, c2, c3], go } = await setup('overzone', [[2000, 2000, 400, 500], [96, 300], [2000, 2600]], { zones: [Z] })
    await placeIn(hash, AREA, c1.id, 'tl')
    await placeIn(hash, AREA, c3.id, 'bl')
    await go()
    await flick(page, c2.id, 240, -90)
    await landed(page, '위로 기울여 던짐 = tl 차지', c2.id, slotRect(AREA, HALF, 'tl'), 'tl')
    const k = await getCard(c1.id)
    check('  tl에 있던 카드(놓기 전 400x500)는 (96,300)이 구역 위(54%)라 옮기지 않고 칸에 겹쳐 남음', same(pick(k), slotRect(AREA, HALF, 'tl')) && areaIs(k, 'tl') && k.zoneId === null && k.area.preH === 500, { got: pick(k), area: k.area, zoneId: k.zoneId })
    await done(page)
  })

  await step('던지기: 영역 안에서 방향대로 · 다른 방향 = 다시 나눔(split.dir 저장)', async () => {
    const { hash, page, cards: [c1, c2], go } = await setup('dir', [[2000, 2000], [800, 264]])
    await placeIn(hash, AREA, c1.id, 'l')
    await go()
    await flick(page, c2.id, 0, -200)
    await landed(page, '영역 안에서 위로 = 위 1/2', c2.id, slotRect(AREA, HALF, 't'), 't')
    await landed(page, '  왼쪽 1/2에 있던 카드 = 아래 1/2(다시 나눔)', c1.id, slotRect(AREA, HALF, 'b'), 'b')
    check('  이 브라우저의 split.dir = row', (await until(() => stored(page, hash), (v) => v.A?.split?.dir === 'row')).ok, (await stored(page, hash)).A)
    await flick(page, c2.id, 200, 0)
    await landed(page, '맞춘 카드를 영역 안에서 오른쪽으로 = 오른쪽 1/2', c2.id, slotRect(AREA, HALF, 'r'), 'r')
    await landed(page, '  아래 카드 = 왼쪽 1/2', c1.id, slotRect(AREA, HALF, 'l'), 'l')
    const k = await getCard(c2.id)
    check('  칸을 옮겨도 놓기 전 크기는 처음 것(256x176) · split.dir = col', k.area.preW === 256 && k.area.preH === 176 && (await stored(page, hash)).A.split.dir === 'col', { area: k.area, split: (await stored(page, hash)).A.split })
    await done(page)
  })

  await step('FL-B2: 영역에 걸치기만 하고 가운데는 밖 + 바깥으로 던짐 = 영역에 안 맞고 카메라 끝', async () => {
    const { hash, page, cards: [c], go } = await setup('straddle', [[700, 300]])
    await go()
    await flick(page, c.id, -240, 0)
    await landed(page, '걸친 채 반대쪽으로 = 카메라 끝(왼쪽 16)', c.id, { x: 16, y: 304, ...SIZE }, null)
    await placeIn(hash, AREA, c.id, 'l')
    await screenIs(page, c.id, slotRect(AREA, HALF, 'l'))
    await flick(page, c.id, -240, 0)
    const got = await until(() => getCard(c.id), (v) => v.area === null && v.x === 16)
    check('영역 칸의 카드를 밖으로 던짐 = 풀림 · 놓기 전 크기 · 카메라 끝', got.ok && got.v.w === 256 && got.v.h === 176 && Math.abs(got.v.y - 136) <= 8, { ...pick(got.v), area: got.v.area })
    check('  화면 = 서버', await screenIs(page, c.id, pick(got.v)), await cardRect(page, c.id))
    await done(page)
  })

  await step('좁은 영역: 칸이 최소보다 좁으면 경계선을 옮겨 맞춤 · 그래도 안 되면 알림 + 그냥 놓임', async () => {
    const N = { x: 800, y: 128, w: 420, h: 448 } // 반 = 198 < 240
    const one = await setup('narrow', [[96, 256]], { spots: { A: spotOf(N) } })
    await one.go()
    await flick(one.page, one.ids[0], 240, 0)
    const sp = { ...HALF, x: 252 / 420 }
    await landed(one.page, '폭 420 영역 = 경계선을 옮겨 왼쪽 칸 240', one.ids[0], slotRect(N, sp, 'l'), 'l')
    const x = (await stored(one.page, one.hash)).A.split?.x
    check('  split.x = 252/420으로 저장', Math.abs(x - 252 / 420) < 0.003, x)
    await done(one.page)
    const T = { x: 900, y: 128, w: 250, h: 448 }
    const two = await setup('toonarrow', [[96, 256]], { spots: { A: spotOf(T) } })
    await two.go()
    await flick(two.page, two.ids[0], 240, 0)
    check('폭 250 영역 = "영역이 좁아" 알림', await waitFor(async () => (await text(two.page, NOTICE)).includes('영역이 좁아'), 3000), await text(two.page, NOTICE))
    await sleep(900)
    const k = await getCard(two.ids[0])
    check('  그냥 놓임(놓은 자리의 16 격자 336,256 · 크기 그대로 · area 없음)', same(pick(k), { x: 336, y: 256, ...SIZE }) && k.area === null && k.snap === null, { ...pick(k), area: k.area })
    check('  화면 = 서버', await screenIs(two.page, two.ids[0], pick(k)), await cardRect(two.page, two.ids[0]))
    await done(two.page)
  })

  await step('떼기: 48px 안 = 그대로 · 넘게 끌면 끄는 동안부터 놓기 전 크기, 놓으면 area 없음', async () => {
    const { hash, page, cards: [c], go } = await setup('lift', [[2000, 2000]])
    await placeIn(hash, AREA, c.id, 'l')
    await go()
    const rect = slotRect(AREA, HALF, 'l')
    const before = await getCard(c.id)
    let seen = await dragBy(page, c.id, 30, 12)
    let k = await getCard(c.id)
    check('30px만 끌어 놓음 = 그대로(끄는 동안도 칸 자리·크기 · rev 같음)', same(seen, rect, 1.5) && same(pick(k), rect) && areaIs(k, 'l') && k.rev === before.rev, { seen, got: pick(k), area: k.area })
    seen = await dragBy(page, c.id, -300, 80)
    check('넘게 끄는 동안 = 놓기 전 크기(256x176)로 보임', Math.abs(seen.w - 256) < 1.5 && Math.abs(seen.h - 176) < 1.5, seen)
    k = (await until(() => getCard(c.id), (v) => v.area === null)).v
    check('  놓으면 256x176 · area 없음 · 끈 자리(16 격자)', k.area === null && k.w === 256 && k.h === 176 && Math.abs(k.x - (rect.x - 300)) <= 8 && Math.abs(k.y - (rect.y + 80)) <= 8, { ...pick(k), area: k.area })
    check('  화면 = 서버', await screenIs(page, c.id, pick(k)), await cardRect(page, c.id))
    // 영역 안(벽에서 먼 곳)에 놓아도 풀림
    await placeIn(hash, AREA, c.id, 'l')
    await screenIs(page, c.id, rect)
    await dragBy(page, c.id, 180, 150)
    k = (await until(() => getCard(c.id), (v) => v.area === null)).v
    check('영역 안의 벽에서 먼 곳에 놓음 = 놓기 전 크기 · area 없음', k.area === null && k.w === 256 && k.h === 176, { ...pick(k), area: k.area })
    await done(page)
  })

  await step('머물러 맞추기: 벽 넷·귀 넷에 0.6초 = armed · 놓으면 그 칸 · 위 가운데 1.2초 = 꽉', async () => {
    const HOME = [944, 600]
    const { hash, page, cards: [c], go } = await setup('hover', [HOME], { spots: { A: spotOf(S) } })
    await go()
    const mx = S.x + S.w / 2, my = S.y + S.h / 2, L = S.x + 12, R = S.x + S.w - 12, T = S.y + 12, B = S.y + S.h - 12
    const home = async () => {
      if ((await getCard(c.id)).area) await areaPost(hash, [], [{ id: c.id, x: HOME[0], y: HOME[1] }])
      await patchCard(c.id, { x: HOME[0], y: HOME[1], ...SIZE })
      await screenIs(page, c.id, { x: HOME[0], y: HOME[1], ...SIZE })
    }
    for (const [name, at, slot, dir] of [
      ['왼쪽 벽', { x: L, y: my }, 'l', 'col'],
      ['오른쪽 벽', { x: R, y: my }, 'r', 'col'],
      ['왼쪽 위 귀', { x: L, y: T }, 'tl'],
      ['오른쪽 위 귀', { x: R, y: T }, 'tr'],
      ['왼쪽 아래 귀', { x: L, y: B }, 'bl'],
      ['오른쪽 아래 귀', { x: R, y: B }, 'br'],
      ['아래 가운데', { x: mx, y: B }, 'b', 'row'],
    ]) {
      await home()
      await carry(page, c.id, at, { hold: 850 })
      const p = await preview(page)
      check(`${name}: 0.6초 뒤 armed ${slot}`, p?.state === 'armed' && p.slot === slot, p)
      await drop(page)
      await landed(page, `${name}에 놓음 = ${slot}`, c.id, slotRect(S, HALF, slot), slot)
      if (dir) check(`  ${name}: split.dir = ${dir}`, ((await stored(page, hash)).A.split?.dir ?? 'col') === dir, (await stored(page, hash)).A.split)
    }
    await home()
    await carry(page, c.id, { x: mx, y: T }, { hold: 150 })
    let p = await preview(page)
    check('위 가운데에 닿자마자 = 미리보기 t(wait)', p?.state === 'wait' && p.slot === 't', p)
    const mark = await rectOf(page.locator(SNAPMARK))
    check('  미리보기 자리 = 영역의 위 1/2', same(mark, slotRect(S, HALF, 't'), 1.5), mark)
    await sleep(650)
    p = await preview(page)
    check('  0.6초 뒤 armed t · "1/2 · 더 머물면 꽉"', p?.state === 'armed' && p.slot === 't' && p.label === '1/2 · 더 머물면 꽉', p)
    await drop(page)
    await landed(page, '위 가운데 0.6초 = 위 1/2', c.id, slotRect(S, HALF, 't'), 't')
    await home()
    await carry(page, c.id, { x: mx, y: T }, { hold: 1500 })
    p = await preview(page)
    check('1.2초 넘게 = armed full · "꽉"', p?.state === 'armed' && p.slot === 'full' && p.label === '꽉', p)
    await drop(page)
    await landed(page, '위 가운데 1.2초 = 꽉', c.id, slotRect(S, HALF, 'full'), 'full')
    await home()
    await carry(page, c.id, { x: L, y: my }, { hold: 200 })
    await drop(page)
    await sleep(500)
    const k = await getCard(c.id)
    check('0.6초 전에 놓으면 맞추지 않음', k.area === null && k.snap === null && k.w === 256, { ...pick(k), area: k.area })
    await done(page)
  })

  await step('머물러 맞추기: 다른 방향의 반 칸 = 방향이 바뀜 · 새 방향에 없는 칸의 카드가 있을 때만 다시 나눔', async () => {
    const { hash, page, cards: [c, n], go } = await setup('hover-dir', [[944, 600], [2000, 2000]], { spots: { A: spotOf(S) } })
    await placeIn(hash, S, n.id, 'l')
    await go()
    await carry(page, c.id, { x: S.x + S.w / 2, y: S.y + 12 }, { hold: 850 })
    await drop(page)
    await landed(page, '좌우로 나뉜 영역(l에 카드)에서 위 가운데 = 위 1/2', c.id, slotRect(S, HALF, 't'), 't')
    await landed(page, '  l 카드 = 아래 1/2(다시 나눔)', n.id, slotRect(S, HALF, 'b'), 'b')
    check('  split.dir = row', (await stored(page, hash)).A.split?.dir === 'row', (await stored(page, hash)).A.split)
    await areaPost(hash, [], [{ id: c.id, x: 944, y: 600 }])
    await placeIn(hash, S, n.id, 'tl')
    await screenIs(page, n.id, slotRect(S, HALF, 'tl'))
    await screenIs(page, c.id, { x: 944, y: 600, ...SIZE })
    await carry(page, c.id, { x: S.x + 12, y: S.y + S.h / 2 }, { hold: 850 })
    await drop(page)
    await landed(page, '위아래로 나뉜 영역(tl에 카드)에서 왼쪽 벽 = 왼쪽 1/2', c.id, slotRect(S, HALF, 'l'), 'l')
    const k = await getCard(n.id)
    check('  tl 카드는 두 방향에 다 있는 칸 = 그대로 · split.dir = col', areaIs(k, 'tl') && same(pick(k), slotRect(S, HALF, 'tl')) && (await stored(page, hash)).A.split?.dir === 'col', { area: k.area, ...pick(k), split: (await stored(page, hash)).A.split })
    await done(page)
  })

  await step('머물러 맞추기: 포인터가 공유 구역 안이면 구역이 우선(영역 맞춤 안 뜸)', async () => {
    const Z = { x: 200, y: 320, w: 320, h: 360 } // 영역 S의 왼쪽 아래에 걸침(위 1/2 = 168)
    const { hash, page, zs: [z], cards: [c], go } = await setup('hover-zone', [[944, 600]], { spots: { A: spotOf(S) }, zones: [Z] })
    await go()
    await carry(page, c.id, { x: S.x + 12, y: 450 }, { hold: 850 })
    check('영역 왼쪽 벽이지만 구역 가운데 = 맞춤 미리보기 없음', (await preview(page)) === null, await preview(page))
    await drop(page)
    let k = await getCard(c.id)
    check('  놓아도 영역에 안 맞춤(area·snap 없음)', k.area === null && k.snap === null && k.w === 256, { ...pick(k), area: k.area, snap: k.snap })
    await patchCard(c.id, { x: 944, y: 600 })
    await screenIs(page, c.id, { x: 944, y: 600, ...SIZE })
    await carry(page, c.id, { x: 400, y: Z.y + 12 }, { hold: 850 })
    const p = await preview(page)
    const mark = p && (await rectOf(page.locator(SNAPMARK)))
    check('구역의 위 벽(영역 안) = 구역 칸 미리보기', p?.state === 'armed' && p.slot === 't' && same(mark, slotRect(Z, HALF, 't'), 1.5), { p, mark })
    await drop(page)
    k = (await until(() => getCard(c.id), (v) => v.snap !== null)).v
    check('  놓으면 구역에 맞춤(snap · zoneId) · area 없음', k.snap?.slot === 't' && k.zoneId === z.id && k.area === null, { snap: k.snap, area: k.area, zoneId: k.zoneId })
    await done(page)
  })

  await step('방문자(조작): 영역은 그려지지만 영역 맞춤·경계선 띠가 없음', async () => {
    const b = await account('b')
    const Z = { x: 640, y: 128, w: 576, h: 448 }
    const V = { x: 256, y: 96, w: 960, h: 480 } // 왼쪽 벽은 구역 밖, 오른쪽 칸은 구역 안
    const hash = await newBoard('f5-area-visitor')
    hashes.push(hash)
    const z = await mkZone(hash, Z, '방문')
    await putMembers(z.id, [{ userId: b.uid, level: 20 }])
    const d = await mkCard(hash, 2000, 2000)
    const c = await mkCard(hash, 912, 300)
    await placeIn(hash, V, d.id, 'r')
    const vb = await open({ state: b.state, who: 'area-b' })
    await vb.addInitScript(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify({ [hash]: { A: spotOf(V) } })])
    await goBoard(vb, hash, '0,0,1', [c.id, d.id])
    check('방문자 화면에도 자기 위치 영역은 그려짐', await waitFor(async () => (await count(vb, '[data-spot-area="A"]')) === 1, 3000), await count(vb, '[data-spot-area]'))
    const before = await getCard(c.id)
    await carry(vb, c.id, { x: V.x + 12, y: V.y + 240 }, { hold: 850 })
    check('영역 왼쪽 벽(구역 밖)에 머묾 = 맞춤 미리보기 없음', (await preview(vb)) === null, await preview(vb))
    await drop(vb)
    await sleep(900)
    const k = await getCard(c.id)
    check('  놓아도 그대로(구역 밖으로 못 나감) · area 없음', same(pick(k), pick(before)) && k.area === null, { ...pick(k), area: k.area })
    check('방문자에게는 영역 경계선 띠 없음', (await count(vb, '[data-spot-split]')) === 0, await count(vb, '[data-spot-split]'))
    await vb.close()
    setFocus(null)
  })

  await step('자리 바꾸기: 한 칸 카드를 같은 영역 다른 칸 카드 위로 0.6초 = 서로 칸 바꿈', async () => {
    const { hash, page, cards: [c1, c2], go } = await setup('swap', [[2000, 2000], [2000, 2600, 304, 208]], { spots: { A: spotOf(S) } })
    await placeIn(hash, S, c1.id, 'l')
    await placeIn(hash, S, c2.id, 'r')
    await go()
    const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
    await carry(page, c1.id, mid(slotRect(S, HALF, 'r')), { hold: 850 })
    const p = await preview(page)
    check('r 카드 위에 0.6초 = armed · data-zone-swap = 그 카드', p?.state === 'armed' && p.swap === String(c2.id) && p.slot === 'r', p)
    await drop(page)
    await landed(page, '놓으면 끈 카드 = r', c1.id, slotRect(S, HALF, 'r'), 'r')
    await landed(page, '  상대 카드 = l', c2.id, slotRect(S, HALF, 'l'), 'l')
    const [k1, k2] = [await getCard(c1.id), await getCard(c2.id)]
    check('  놓기 전 크기는 각자 그대로(256x176 · 304x208)', k1.area.preW === 256 && k1.area.preH === 176 && k2.area.preW === 304 && k2.area.preH === 208, [k1.area, k2.area])
    // 1/2 <-> 1/4
    await placeIn(hash, S, c2.id, 'tl')
    await screenIs(page, c2.id, slotRect(S, HALF, 'tl'))
    await carry(page, c1.id, mid(slotRect(S, HALF, 'tl')), { hold: 850 })
    await drop(page)
    await landed(page, '1/2 카드를 1/4 카드 위로 = 끈 카드 tl', c1.id, slotRect(S, HALF, 'tl'), 'tl')
    await landed(page, '  1/4 카드 = r', c2.id, slotRect(S, HALF, 'r'), 'r')
    await done(page)
  })

  await step('경계선 끌기: 영역에 맞춘 카드가 있으면 띠 · 끄는 동안 카드가 같이 · 놓으면 서버 + split 저장 · 최소에서 멈춤', async () => {
    const { hash, page, cards: [c1, c2, c3], go } = await setup('split', [[2000, 2000], [2000, 2600], [2000, 3200]])
    await go()
    await sleep(500)
    check('영역에 맞춘 카드가 없으면 띠 없음', (await count(page, '[data-spot-split]')) === 0, await count(page, '[data-spot-split]'))
    await placeIn(hash, AREA, c1.id, 'l')
    await placeIn(hash, AREA, c2.id, 'r')
    await screenIs(page, c1.id, slotRect(AREA, HALF, 'l'))
    await screenIs(page, c2.id, slotRect(AREA, HALF, 'r'))
    const bars = () => page.locator('[data-spot-split]').evaluateAll((els) => els.map((e) => e.getAttribute('data-spot-split')).sort())
    check('l·r 카드 = 띠 A-x만', await waitFor(async () => String(await bars()) === 'A-x', 3000), await bars())
    const dragBar = async (axis, dx, dy, { fx = 0.5, fy = 0.5, during } = {}) => {
      const r = await rectOf(page.locator(bar('A', axis)))
      const at = { x: r.x + r.w * fx, y: r.y + r.h * fy }
      await press(page, at)
      await moveSteps(page, at, { x: at.x + dx, y: at.y + dy }, 10)
      await sleep(200)
      const seen = during ? await during() : null
      await page.mouse.up()
      await sleep(900)
      return seen
    }
    let sp = { ...SPLIT, x: 318 / 576 }
    const seen = await dragBar('x', 30, 0, { during: async () => ({ l: await cardRect(page, c1.id), r: await cardRect(page, c2.id), server: pick(await getCard(c1.id)) }) })
    check('끄는 동안 두 카드가 같이 움직임(서버는 아직 그대로)', same(seen.l, slotRect(AREA, sp, 'l'), 1.5) && same(seen.r, slotRect(AREA, sp, 'r'), 1.5) && same(seen.server, slotRect(AREA, HALF, 'l')), seen)
    await landed(page, 'x 띠 +30: 왼쪽 카드', c1.id, slotRect(AREA, sp, 'l'), 'l')
    await landed(page, 'x 띠 +30: 오른쪽 카드', c2.id, slotRect(AREA, sp, 'r'), 'r')
    let st = (await stored(page, hash)).A.split
    check('  split.x = 318/576 저장', Math.abs(st?.x - 318 / 576) < 0.003, st)
    await dragBar('x', 200, 0)
    sp = { ...sp, x: 324 / 576 } // 오른쪽 폴더 240
    await landed(page, 'x 띠를 더 끌면 오른쪽 칸 240에서 멈춤', c2.id, slotRect(AREA, sp, 'r'), 'r')
    await dragBar('x', -400, 0)
    sp = { ...sp, x: 252 / 576 }
    await landed(page, '왼쪽으로 끝까지 = 왼쪽 칸 240에서 멈춤', c1.id, slotRect(AREA, sp, 'l'), 'l')
    // tl · bl · r
    await placeIn(hash, AREA, c1.id, 'tl', sp)
    await placeIn(hash, AREA, c3.id, 'bl', sp)
    await screenIs(page, c3.id, slotRect(AREA, sp, 'bl'))
    check('tl·bl·r = 띠 A-x · A-xyl · A-yl', await waitFor(async () => String(await bars()) === 'A-x,A-xyl,A-yl', 3000), await bars())
    await dragBar('yl', 0, 40, { fx: 0.3 })
    sp = { ...sp, yl: 264 / 448 }
    await landed(page, 'yl 띠 +40: tl', c1.id, slotRect(AREA, sp, 'tl'), 'tl')
    await landed(page, 'yl 띠 +40: bl', c3.id, slotRect(AREA, sp, 'bl'), 'bl')
    await dragBar('xyl', 30, -30)
    sp = { ...sp, x: 282 / 576, yl: 234 / 448 }
    await landed(page, '만나는 곳 xyl (+30,-30): tl', c1.id, slotRect(AREA, sp, 'tl'), 'tl')
    await landed(page, '만나는 곳 xyl (+30,-30): r', c2.id, slotRect(AREA, sp, 'r'), 'r')
    // 이동 모드에선 띠 없음
    await page.locator('[data-cam-toggle]').click()
    check('이동 모드 = 띠 없음', await waitFor(async () => (await count(page, '[data-spot-panel]')) === 1 && (await count(page, '[data-spot-split]')) === 0, 3000), { panel: await count(page, '[data-spot-panel]'), bars: await bars() })
    await page.locator('[data-spot-close]').click()
    check('  끄면 띠가 다시 보임', await waitFor(async () => (await count(page, '[data-spot-split]')) === 3, 3000), await bars())
    // 새로고침 뒤
    const before = [await getCard(c1.id), await getCard(c2.id), await getCard(c3.id)]
    const kept = (await stored(page, hash)).A.split
    await page.reload()
    for (const c of before) await page.waitForSelector(`[data-board-item="${c.id}"]`, { state: 'attached', timeout: 15000 })
    await sleep(1200)
    const after = [await getCard(c1.id), await getCard(c2.id), await getCard(c3.id)]
    check('새로고침 뒤 카드 area·자리 그대로 · 화면 = 서버', JSON.stringify(after.map((c) => [c.area, pick(c)])) === JSON.stringify(before.map((c) => [c.area, pick(c)])) && (await screenIs(page, c1.id, pick(after[0]))) && (await screenIs(page, c2.id, pick(after[1]))), after.map((c) => c.area))
    check('  split 그대로 · 띠 3개 그대로', JSON.stringify((await stored(page, hash)).A.split) === JSON.stringify(kept) && (await waitFor(async () => (await count(page, '[data-spot-split]')) === 3, 3000)), { kept, bars: await bars() })
    // 위아래로 나눈 영역
    await areaPost(hash, [], [{ id: c3.id, x: 2000, y: 3200 }])
    await placeIn(hash, AREA, c1.id, 't')
    await placeIn(hash, AREA, c2.id, 'b')
    await page.evaluate(([k, h]) => {
      const all = JSON.parse(localStorage.getItem(k))
      all[h].A.split = { ...all[h].A.split, dir: 'row', y: 0.5 }
      localStorage.setItem(k, JSON.stringify(all))
    }, [KEY, hash])
    await page.reload()
    await page.waitForSelector(`[data-board-item="${c1.id}"]`, { state: 'attached', timeout: 15000 })
    check('위아래 카드(t·b) = 띠 A-y만', await waitFor(async () => String(await bars()) === 'A-y', 5000), await bars())
    sp = { ...(await stored(page, hash)).A.split, dir: 'row', y: 264 / 448 }
    await dragBar('y', 0, 40, { fx: 0.2 })
    await landed(page, 'y 띠 +40: 위 카드', c1.id, slotRect(AREA, sp, 't'), 't')
    await landed(page, 'y 띠 +40: 아래 카드', c2.id, slotRect(AREA, sp, 'b'), 'b')
    await done(page)
  })

  await step('등록한 영역의 1/2 카드 머리 띠 두 번 = 기준 배율(100%) 그대로 · 여백 없는 옛 위치는 다시 등록할 때까지 그대로(98%)', async () => {
    const old = { x: 0, y: 0, w: 1280, h: 800 }
    const { hash, page, cards: [c1, c2], ids } = await setup('pad', [[2000, 2000], [2000, 2600]], { spots: { A: { x: 640, y: 400, s: 1, t: 1, id: 'area-a', sw: 1280, sh: 800 } } })
    await page.addInitScript(() => localStorage.setItem('nexus.user.settings.baseZoomPc', '100'))
    await placeIn(hash, old, c1.id, 'l')
    await placeIn(hash, old, c2.id, 'r')
    await goBoard(page, hash, '0,0,1', ids)
    const dbl = async (id) => {
      const at = await headBlank(page, id)
      await page.mouse.click(at.x, at.y)
      await sleep(70)
      await page.mouse.click(at.x, at.y)
      await sleep(900)
      await settleCam(page)
      return (await camOf(page)).s
    }
    let s = await dbl(c1.id)
    check('옛 위치(pad 없음) = 화면 전체 높이 그대로, 두 번 누르면 768/784 = 98%', Math.abs(s - 768 / 784) < 0.002 && (await stored(page, hash)).A.pad === undefined, s)
    await goBoard(page, hash, '0,0,1', ids)
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-spot-panel]')
    await page.keyboard.press('Shift+KeyA')
    await waitFor(async () => (await stored(page, hash)).A.pad === 32, 3000)
    await page.locator('[data-spot-close]').click()
    await sleep(900)
    const now = { ...old, h: 768 }
    await landed(page, '다시 등록 = 왼쪽 카드가 아래 띠 위까지', c1.id, slotRect(now, HALF, 'l'), 'l')
    await landed(page, '  오른쪽 카드도', c2.id, slotRect(now, HALF, 'r'), 'r')
    for (const c of [c1, c2]) {
      await goBoard(page, hash, '0,0,1', ids)
      s = await dbl(c.id)
      check(`  두 번 누르면 100%(${c === c1 ? '왼쪽' : '오른쪽'})`, Math.abs(s - 1) < 0.0005, s)
    }
    await done(page)
  })

  await step('같은 글자에 다시 등록 = 열쇠·비율 그대로 새 자리·크기로 카드가 따라감 · 좁으면 풀림 + 알림', async () => {
    const sp = { ...SPLIT, x: 0.45 }
    const { hash, page, cards: [c1, c2], go } = await setup('reg', [[2000, 2000], [2000, 2600, 304, 208]], { spots: { A: spotOf(AREA, 'area-a', { split: sp }) } })
    await placeIn(hash, AREA, c1.id, 'l', sp)
    await placeIn(hash, AREA, c2.id, 'r', sp)
    const open_ = async (cam) => {
      await goBoard(page, hash, cam, []) // 확대하면 화면 밖 카드가 있어 붙기를 기다리지 않음
      await sleep(900)
    }
    const register = async (cam) => {
      await open_(cam)
      const t = (await stored(page, hash)).A.t
      await page.locator('[data-cam-toggle]').click()
      await page.waitForSelector('[data-spot-panel]')
      await page.keyboard.press('Shift+KeyA')
      await waitFor(async () => (await stored(page, hash)).A.t > t, 3000)
      await page.locator('[data-spot-close]').click()
      await sleep(900)
      return (await stored(page, hash)).A
    }
    let st = await register('-160,-64,1')
    let R = { x: 160, y: 64, w: 1280, h: 768 } // 화면 높이 800 - 아래 띠 32(배율 알약, 12-22)
    check('다시 등록(카메라를 옮김) = id·split 그대로 · sw·sh = 지금 화면 · pad 32', st.id === 'area-a' && st.split?.x === 0.45 && st.sw === 1280 && st.sh === 800 && st.pad === 32, st)
    await landed(page, '  l 카드 = 새 영역의 왼쪽 칸', c1.id, slotRect(R, sp, 'l'), 'l', 'area-a', false)
    await landed(page, '  r 카드 = 새 영역의 오른쪽 칸', c2.id, slotRect(R, sp, 'r'), 'r', 'area-a', false)
    check('  영역 표시도 새 자리', same(await areaStyle(page, 'A'), R, 1), await areaStyle(page, 'A'))
    const k = await getCard(c2.id)
    check('  놓기 전 크기는 그대로(304x208)', k.area.preW === 304 && k.area.preH === 208, k.area)
    await page.setViewportSize({ width: 800, height: 500 }) // 최대 배율 125%(ZM1)라 작은 영역은 창을 줄여 만듦(800x500 ÷ 1.25)
    st = await register('0,0,1.25')
    R = { x: 0, y: 0, w: 640, h: 374 } // (500 - 32) ÷ 1.25 = 374.4, 정수로
    check('작은 창(800x500)·125%로 다시 등록 = id·split 그대로', st.id === 'area-a' && st.split?.x === 0.45 && st.s === 1.25 && st.sw === 800 && st.sh === 500, st)
    await landed(page, '  l 카드 = 더 작은 새 영역의 왼쪽 칸', c1.id, slotRect(R, sp, 'l'), 'l', 'area-a', false)
    await landed(page, '  r 카드 = 오른쪽 칸', c2.id, slotRect(R, sp, 'r'), 'r', 'area-a', false)
    // 좁아서 안 들어감: tl·bl(높이 160x2 + 간격 = 344)을 높이 320 영역에
    await placeIn(hash, R, c1.id, 'tl', sp)
    await placeIn(hash, R, c2.id, 'bl', sp)
    const was = [pick(await getCard(c1.id)), pick(await getCard(c2.id))]
    await page.setViewportSize({ width: 640, height: 400 }) // 640x400 ÷ 1.25 = 512x320
    await open_('0,0,1.25')
    const t = (await stored(page, hash)).A.t
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-spot-panel]')
    await page.keyboard.press('Shift+KeyA')
    check('좁은 영역(512x320)으로 다시 등록 = "새 영역이 좁아" 알림', await waitFor(async () => (await text(page, NOTICE)).includes('새 영역이 좁아'), 3000), await text(page, NOTICE))
    await sleep(1200)
    st = (await stored(page, hash)).A
    check('  위치는 새 값으로 등록됨', st.t > t && st.s === 1.25 && st.sw === 640 && st.sh === 400 && st.id === 'area-a', st)
    const after = [await getCard(c1.id), await getCard(c2.id)]
    await page.setViewportSize({ width: 1280, height: 800 })
    await open_('0,0,1')
    check('  원래 배율에서 화면 = 서버', (await screenIs(page, c1.id, pick(after[0]))) && (await screenIs(page, c2.id, pick(after[1]))), [await cardRect(page, c1.id), await cardRect(page, c2.id)])
    check('  두 카드 = 제자리에서 놓기 전 크기 · area 없음', after[0].area === null && after[1].area === null && same(pick(after[0]), { ...was[0], w: 256, h: 176 }) && same(pick(after[1]), { ...was[1], w: 304, h: 208 }), { was, after: after.map((c) => [pick(c), c.area]) })
    await done(page)
  })

  await step('위치 지움 = 그 영역 카드가 제자리에서 놓기 전 크기 · 다른 영역 카드는 그대로', async () => {
    const B = { x: 16, y: 400, w: 576, h: 360 }
    const { hash, page, cards: [c1, c2, c3], go } = await setup('del', [[2000, 2000], [2000, 2600, 304, 208], [2000, 3200]], { spots: { A: spotOf(AREA), B: spotOf(B, 'area-b') } })
    await placeIn(hash, AREA, c1.id, 'l')
    await placeIn(hash, AREA, c2.id, 'r')
    await placeIn(hash, B, c3.id, 'l', HALF, 'area-b')
    await go()
    await page.locator('[data-cam-toggle]').click()
    await page.locator('[data-spot-del="A"]').click()
    const got = await until(() => Promise.all([getCard(c1.id), getCard(c2.id)]), (v) => v.every((c) => c.area === null))
    const [k1, k2] = got.v
    check('A를 지우면 A의 카드 = 제자리에서 놓기 전 크기 · area 없음', got.ok && same(pick(k1), { ...slotRect(AREA, HALF, 'l'), ...SIZE }) && same(pick(k2), { ...slotRect(AREA, HALF, 'r'), w: 304, h: 208 }), got.v.map((c) => [pick(c), c.area]))
    check('  화면 = 서버', (await screenIs(page, c1.id, pick(k1))) && (await screenIs(page, c2.id, pick(k2))), [await cardRect(page, c1.id), await cardRect(page, c2.id)])
    const k3 = await getCard(c3.id)
    check('  B의 카드는 그대로', areaIs(k3, 'l', 'area-b') && same(pick(k3), slotRect(B, HALF, 'l')), [pick(k3), k3.area])
    const st = await stored(page, hash)
    check('  저장값에서 A만 없어짐 · 영역 표시 A 없음', !st.A && !!st.B && (await count(page, '[data-spot-area="A"]')) === 0 && (await count(page, '[data-spot-area="B"]')) === 1, st)
    await done(page)
  })

  await step('다른 기기(영역이 없는 브라우저)에서 끌어 놓음 = 놓기 전 크기로 풀림', async () => {
    const { hash, page, cards: [c], go } = await setup('device2', [[2000, 2000]])
    await placeIn(hash, AREA, c.id, 'l')
    await go()
    const other = await open({ state: a.state, who: 'area-2' })
    await goBoard(other, hash, '0,0,1', [c.id])
    const rect = slotRect(AREA, HALF, 'l')
    await screenIs(other, c.id, rect)
    check('두 번째 브라우저에는 영역·띠가 없음 · 카드는 칸 크기', (await count(other, '[data-spot-area]')) === 0 && (await count(other, '[data-spot-split]')) === 0 && (await screenIs(other, c.id, rect)), await cardRect(other, c.id))
    await dragBy(other, c.id, 30, 10)
    let k = await getCard(c.id)
    check('  30px 끌어 놓음 = 그대로', same(pick(k), rect) && areaIs(k, 'l'), [pick(k), k.area])
    const seen = await dragBy(other, c.id, -300, 80)
    k = (await until(() => getCard(c.id), (v) => v.area === null)).v
    check('  끌어 놓음 = 끄는 동안부터 놓기 전 크기 · area 없음', Math.abs(seen.w - 256) < 1.5 && k.area === null && k.w === 256 && k.h === 176, { seen, got: pick(k), area: k.area })
    check('  첫 기기 화면도 따라옴', await screenIs(page, c.id, pick(k)), await cardRect(page, c.id))
    await done(other, page)
  })

  await step('변을 끌어 크기 조절: 영역 카드 = 됨(영역에서 빠짐) · 구역 맞춤 카드 = 여전히 못 함', async () => {
    const Z = { x: 16, y: 128, w: 576, h: 448 }
    const { hash, page, zs: [z], cards: [c, d], go } = await setup('resize', [[2000, 2000], [96, 256]], { zones: [Z] })
    await placeIn(hash, AREA, c.id, 'l')
    await patchCard(d.id, { snap: { zoneId: z.id, slot: 'l' } })
    await go()
    const edge = async (id, dx) => {
      const r = await cardRect(page, id)
      const at = { x: r.x - 5, y: r.y + r.h / 2 }
      await press(page, at)
      await moveSteps(page, at, { x: at.x + dx, y: at.y }, 10)
      await sleep(200)
      await drop(page)
    }
    const rect = slotRect(AREA, HALF, 'l')
    const handles = (id) => count(page, `[data-board-resize="${id}"]`)
    check('영역 카드에는 크기 손잡이가 있음 · 구역 맞춤 카드에는 없음', (await handles(c.id)) > 0 && (await handles(d.id)) === 0, { area: await handles(c.id), snap: await handles(d.id) })
    await edge(c.id, -64)
    const k = (await until(() => getCard(c.id), (v) => v.area === null)).v
    check('영역 카드의 왼쪽 변을 64px 끔 = 폭이 늘고 area 없음', k.area === null && k.w >= rect.w + 48 && k.w <= rect.w + 80 && k.h === rect.h, { got: pick(k), area: k.area, was: rect })
    check('  화면 = 서버', await screenIs(page, c.id, pick(k)), await cardRect(page, c.id))
    // 아래 변: 자리(x·y)가 안 바뀌는 크기 조절도 같은지
    await areaPost(hash, [], [{ id: c.id, x: 2000, y: 2000 }])
    await patchCard(c.id, { x: 2000, y: 2000, ...SIZE })
    await placeIn(hash, AREA, c.id, 'l')
    await screenIs(page, c.id, rect)
    const r = await cardRect(page, c.id)
    const at = { x: r.x + r.w / 2, y: r.y + r.h + 5 }
    await press(page, at)
    await moveSteps(page, at, { x: at.x, y: at.y + 64 }, 10)
    await sleep(200)
    await drop(page)
    const b = (await until(() => getCard(c.id), (v) => v.area === null)).v
    check('영역 카드의 아래 변을 64px 끔 = 높이가 늘고 폭·자리 그대로 · area 없음', b.area === null && b.x === rect.x && b.y === rect.y && b.w === rect.w && b.h >= rect.h + 48 && b.h <= rect.h + 80, { got: pick(b), area: b.area, was: rect })
    await done(page)
  })

  await step('(약속 밖) 등록한 위치 그대로의 화면(영역 벽 = 화면 가장자리)에서 카드를 화면 끝으로 끔 = 카메라 밀기? 맞춤?', async () => {
    const FULL = { x: 0, y: 0, w: 1280, h: 800 }
    for (const [name, spots] of [['위치 없음(대조)', {}], ['위치 A = 지금 화면', { A: spotOf(FULL) }]]) {
      const { page, cards: [c], go } = await setup(`edge-${Object.keys(spots).length}`, [[500, 300]], { spots })
      await go()
      const cam0 = await camOf(page)
      await carry(page, c.id, { x: 1274, y: 400 }, { hold: 1500 })
      const p = await preview(page), cam1 = await camOf(page)
      info(`(약속 밖) ${name}: 오른쪽 끝에서 1.5초 -> 카메라 tx ${Math.round(cam0.tx)} -> ${Math.round(cam1.tx)} · 미리보기 ${p ? `${p.state} ${p.slot}` : '없음'}`)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await done(page)
    }
  })

  // ===== 폰 =====
  await step('폰: 머물러 맞추기(위 = 위 1/2) · 끌어내면 놓기 전 크기', async () => {
    const P = { x: 16, y: 200, w: 358, h: 500 }
    const { hash, page, cards: [c], go } = await setup('phone', [[64, 16]], { spots: { A: { x: P.x + P.w / 2, y: P.y + P.h / 2, s: 1, t: 1, id: 'area-a', sw: P.w, sh: P.h } }, phone: true })
    await go()
    const touch = await touchOf(page)
    const from = await headPoint(page, c.id)
    const to = { x: P.x + P.w / 2, y: P.y + 12 }
    await touch.start(from)
    await touch.line(from, to, { steps: 14 })
    await sleep(850)
    const p = await preview(page)
    check('폰: 영역 위 벽에 0.6초 = armed t', p?.state === 'armed' && p.slot === 't', p)
    await touch.end()
    await sleep(700)
    await landed(page, '폰: 놓으면 위 1/2', c.id, slotRect(P, HALF, 't'), 't')
    const head = await headPoint(page, c.id)
    await touch.start(head)
    await touch.line(head, { x: head.x + 40, y: 60 }, { steps: 14 })
    await sleep(250)
    const seen = await cardRect(page, c.id)
    await touch.end()
    await sleep(900)
    const k = (await until(() => getCard(c.id), (v) => v.area === null)).v
    check('폰: 끌어내면 끄는 동안부터 256x176, 놓으면 area 없음', Math.abs(seen.w - 256) < 1.5 && k.area === null && k.w === 256 && k.h === 176, { seen, got: pick(k), area: k.area })
    check('  화면 = 서버', await screenIs(page, c.id, pick(k)), await cardRect(page, c.id))
    await done(page)
  })

  setFocus(null)
  for (const h of hashes) await delBoard(h)
}
