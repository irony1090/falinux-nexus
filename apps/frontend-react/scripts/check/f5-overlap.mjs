// F5 시험 묶음 overlap: 겹침·제스처(F5-7) — 가려진 부분 표시 · 머리 띠 두 번 누르기 = 기준 배율 50% 가운데(HD1) · 폰 두 손가락 = 어디서든 탁자 · 50% 터치 끌기
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { allow } from './f4-lib.mjs'
import {
  GONE_404,
  T, account, camOf, camSet, cardRect, cardsOfBoard, check, count, delBoard, deviceNode, drag, getCard, goBoard, headBlank, headPoint, item, look, mkCard, mkZone,
  killPage, moveSteps, newBoard, open, pick, png, press, rectOf, same, setFocus, settleCam, sleep, step, stuckAt, text, touchOf, until, waitFor, watchJs, within, zoneOf, zoneRect,
} from './f5-lib.mjs'
import { fitCenter } from './lib.mjs'

export async function gOverlap() {
  allow(GONE_404)
  allow(/status of 400/)
  const hashes = []
  const a = await account('a')
  writeFileSync(join(T.env.fx, 'f5.png'), png(600, 400))
  const dn = await deviceNode()
  const imageBody = { kind: 'image', nodeId: dn, instance: T.inst, path: join(T.env.fx, 'f5.png') }

  const hash = await newBoard('f5-overlap')
  hashes.push(hash)
  const c1 = await mkCard(hash, 208, 208)
  const c2 = await mkCard(hash, 368, 288, 256, 176, imageBody) // c1 위에 걸침
  const c3 = await mkCard(hash, 1600, 208, 1200, 1800) // 화면 밖, 세로가 넘치는 큰 카드
  let page = await open({ state: a.state, who: 'overlap' })
  await goBoard(page, hash, '0,0,1', [c1.id, c2.id])

  const marks = async () => ((await count(page, '[data-card-overlaps]')) ? Number(await page.locator('[data-card-overlaps]').getAttribute('data-card-overlaps')) : 0)
  const covered = () => page.locator('[data-card-covered]').evaluateAll((es) => es.map((e) => Number(e.getAttribute('data-card-covered'))))

  await step('겹친 카드 = 아래 카드 테두리 옅은 점선', async () => {
    check('표시 1건, 가려진 것 = 아래 카드', (await marks()) === 1 && JSON.stringify(await covered()) === JSON.stringify([c1.id]), { n: await marks(), c: await covered() })
    const look1 = await page.locator('[data-card-covered]').first().evaluate((e) => {
      const clip = document.getElementById(e.getAttribute('clip-path').replace(/^url\(#|\)$/g, ''))?.firstElementChild
      const box = (n) => ({ x: +n.getAttribute('x'), y: +n.getAttribute('y'), w: +n.getAttribute('width'), h: +n.getAttribute('height') })
      return { rect: box(e), clip: clip ? box(clip) : null, dash: e.getAttribute('stroke-dasharray'), op: +e.getAttribute('stroke-opacity'), sw: +e.getAttribute('stroke-width'), fill: e.getAttribute('fill'), events: getComputedStyle(e.closest('svg')).pointerEvents }
    })
    check('점선 = 아래 카드 둘레, 위 카드로 잘라 그림', same(look1.rect, { x: 209, y: 209, w: 254, h: 174 }) && !!look1.clip && same(look1.clip, { x: 368, y: 288, w: 256, h: 176 }), look1)
    check('옅게: 점선·45%·1.2px + 옅은 면, 누름을 안 가로챔', !!look1.dash && look1.op === 0.45 && look1.sw === 1.2 && /rgba\([^)]*0\.035\)/.test(look1.fill) && look1.events === 'none', look1)
    await look(page, 'overlap-pc')
    const h = await headPoint(page, c2.id)
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 60, y: h.y + 10 }, 5)
    await sleep(150)
    check('끄는 동안 그 카드의 표시는 빠짐', (await marks()) === 0, await marks())
    await moveSteps(page, { x: h.x + 60, y: h.y + 10 }, { x: h.x + 480, y: h.y }, 8)
    await sleep(150) // 멈췄다 놓기 — 빠르게 움직이다 바로 떼면 던지기(FL)
    await page.mouse.up()
    await sleep(800)
    check('떨어뜨리면 표시 없음', (await marks()) === 0, await marks())
    const h2 = await headPoint(page, c2.id)
    await drag(page, h2, { x: h2.x - 480, y: h2.y })
    check('다시 겹치게 놓으면 표시가 돌아옴', await waitFor(async () => (await marks()) === 1, 4000), await marks())
    const r1 = await cardRect(page, c1.id)
    await page.mouse.click(r1.x + 100, r1.y + 16)
    check('아래 카드를 눌러 앞으로 = 가려진 것이 뒤바뀜', await waitFor(async () => JSON.stringify(await covered()) === JSON.stringify([c2.id]), 4000), await covered())
  })

  await step('머리 띠 두 번 누르기 = 기준 배율 50% 가운데(HD1)', async () => {
    await watchJs(page) // 여기서 화면이 멈춘 적이 있음 -> 위치를 읽을 연결을 미리
    const dbl = async (at) => {
      await page.mouse.click(at.x, at.y)
      await sleep(70)
      await page.mouse.click(at.x, at.y)
      await sleep(900)
      await settleCam(page)
    }
    const fit = async (id) => fitCenter(await rectOf(page.locator('[data-board-host]')), await cardRect(page, id), (await camOf(page)).s)
    await camSet(page, hash, '0,0,1')
    await dbl(await headBlank(page, c1.id))
    let f = await fit(c1.id)
    check('작은 카드: 확대하지 않고 50% + 아래 32px 뺀 화면 가운데', f.ok && Math.abs(f.s - 0.5) < 0.005, f)
    await camSet(page, hash, '-600,0,0.5')
    await dbl(await headBlank(page, c3.id))
    f = await fit(c3.id)
    const r = await cardRect(page, c3.id)
    check('큰 카드(1200x1800): 세로가 안 들어가 줄임 — 카드 전체가 아래 32px 뺀 화면에 꽉, 가운데', f.ok && Math.abs(f.s - (800 - 32) / 1800) < 0.005 && Math.abs(r.y) < 3 && Math.abs(r.y + r.h - 768) < 3, { ...f, r })
    await look(page, 'overlap-fit-big')
    await camSet(page, hash, '0,0,1')
    const t = await rectOf(page.locator(`${item(c1.id)} [data-card-title]`))
    const k0 = await camOf(page)
    await dbl({ x: t.x + 10, y: t.y + t.h / 2 })
    const k1 = await camOf(page)
    check('주인이 제목 글자를 두 번 누르면 이름 고치기(카메라 그대로)', (await count(page, '[data-card-name]')) === 1 && Math.abs(k0.s - k1.s) < 0.001, { input: await count(page, '[data-card-name]'), k0, k1 })
    await page.keyboard.press('Escape')
  }, 45_000)
  if (page.isClosed()) page = await open({ state: a.state, who: 'overlap' }) // 멈춰서 닫았으면 새 창

  await step('PC: 이미지 확대 = 휠·버튼', async () => {
    await patchBack()
    await goBoard(page, hash, '0,0,1', [c2.id])
    const box = page.locator(`${item(c2.id)} [data-image-box]`)
    await waitFor(async () => (await box.getAttribute('data-status')) === 'ok', 8000)
    const pct = async () => parseInt((await page.locator(`${item(c2.id)} [data-zoom]`).innerText()).match(/(\d+)%/)?.[1])
    const p0 = await pct(), kA = await camOf(page)
    let r = await rectOf(box)
    // WP: 고르지 않은 카드 위 휠 = 카메라 이동(이미지 자체 휠 리스너보다 보드가 먼저)
    await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2)
    await page.mouse.wheel(0, -40)
    await sleep(400)
    const kB = await camOf(page)
    check('(WP) 고르지 않은 이미지 카드 위 휠 = 카메라 이동(배율 그대로), 이미지 % 그대로', (await pct()) === p0 && Math.abs(kB.s - kA.s) < 0.001 && Math.abs(kB.ty - kA.ty - 12.8) < 2, { p0, p1: await pct(), kA, kB })
    // 몸통 가운데를 눌러 고름
    r = await rectOf(box)
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2)
    check('(WP) 몸통 누름 = 카드 골라짐', await waitFor(async () => (await page.locator(`${item(c2.id)}[data-board-sel]`).count()) === 1, 2000))
    const k0 = await camOf(page)
    await page.mouse.wheel(0, -300)
    await sleep(400)
    const p1 = await pct(), k1 = await camOf(page)
    check('고른 카드: 휠 = 이미지 확대(탁자는 그대로)', p1 > p0 && Math.abs(k1.s - k0.s) < 0.001 && Math.abs(k1.tx - k0.tx) < 0.5 && Math.abs(k1.ty - k0.ty) < 0.5, { p0, p1, k0, k1 })
    await page.locator(`${item(c2.id)} [data-act="actual"]`).click()
    check('버튼 "실제 크기" = 100%', await waitFor(async () => (await pct()) === 100, 3000), await pct())
    await page.locator(`${item(c2.id)} [data-act="fit"]`).click()
    check('버튼 "맞춤" = 처음 배율', await waitFor(async () => (await pct()) === p0, 3000), await pct())
  })
  async function patchBack() {
    const A = a.api
    await A.must('PATCH', `/cards/${c2.id}`, { x: 368, y: 288 })
  }

  // ===== 폰 =====
  const hp = await newBoard('f5-overlap-phone')
  hashes.push(hp)
  const folder = await mkCard(hp, 64, 176, 256, 288)
  const image = await mkCard(hp, 64, 504, 256, 208, imageBody)
  const tp = await open({ phone: true, state: a.state, who: 'overlap-phone' })
  await goBoard(tp, hp, '0,0,1', [folder.id, image.id])
  const touch = await touchOf(tp)
  const box = tp.locator(`${item(image.id)} [data-image-box]`)
  await waitFor(async () => (await box.getAttribute('data-status')) === 'ok', 8000)
  const pct = async () => (await tp.locator(`${item(image.id)} [data-zoom]`).innerText()).match(/(\d+)%/)?.[1]
  const snapshot = async () => ({
    cards: (await cardsOfBoard(hp)).map((k) => `${k.id}:${k.x},${k.y},${k.w},${k.h},${k.nodeId}`).sort().join(' '),
    menu: await count(tp, '[data-row]'),
    dialog: await count(tp, '.MuiDialog-root'),
    zoom: await pct(),
    crumbs: await text(tp, `${item(folder.id)} [data-crumbs]`),
  })
  const fresh = async () => {
    await camSet(tp, hp, '0,0,0.7') // 기준 배율(50%)에서는 작은 벌리기가 걸림(DZ)에 잡힘
    await waitFor(async () => (await box.getAttribute('data-status')) === 'ok', 8000)
    await sleep(500)
  }
  const buttonsOf = (id) =>
    tp.locator(`${item(id)} button`).evaluateAll((es) =>
      es.map((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, act: e.getAttribute('data-act') ?? e.getAttribute('data-nav') ?? e.getAttribute('data-tool') ?? '', ok: r.width > 0 && r.x > 0 && r.right < 390 && r.y > 0 && r.bottom < 844 }
      }).filter((b) => b.ok),
    )
  // 두 손가락 벌리기: 앞 것은 da, 뒤 것은 db만큼. 탁자가 확대되고 다른 것은 안 바뀌어야 함
  const pinch = async (name, a1, a2, da, db) => {
    const before = await snapshot()
    const k0 = await camOf(tp)
    const d0 = Math.hypot(a1.x - a2.x, a1.y - a2.y)
    const d1 = Math.hypot(a1.x + da.x - (a2.x + db.x), a1.y + da.y - (a2.y + db.y))
    await touch.two(a1, a2, da, db)
    await sleep(500)
    const k1 = await camOf(tp)
    // 기준 배율 50%를 지나면(50%에서 시작 포함) 걸림 DZ(1.08^2)만큼 덜 감(12-18. 터치 감도는 그대로) · 최대 배율 125%(ZM1)에서 멈춤
    const DZ = 1.2 // Board.tsx DZ_LOG = ln(1.2)
    const v = (k0.s * d1) / d0
    const B = 0.5 // 기준 배율(설정 없음, 터치)
    const eff = v > B && k0.s <= B + 0.0005 ? Math.max(B, v / DZ) : v < B && k0.s >= B - 0.0005 ? Math.min(B, v * DZ) : v
    const ratio = k1.s / k0.s, want = Math.min(eff, 1.25) / k0.s
    check(`${name} = 탁자 확대·축소(손가락 거리 비율 ${want.toFixed(2)})`, Math.abs(ratio - want) / want < 0.2 && Math.abs(ratio - 1) > 0.03, { ratio, want, k0, k1 })
    const after = await snapshot()
    check(`${name}: 카드·메뉴·창·이미지 배율은 그대로`, JSON.stringify(after) === JSON.stringify(before), { before, after })
  }

  await step('폰: 두 손가락 = 어디서든 탁자', async () => {
    await fresh()
    const f = await cardRect(tp, folder.id), i = await cardRect(tp, image.id)
    await pinch('두 손가락 다 폴더 카드 몸', { x: f.x + 90, y: f.y + 150 }, { x: f.x + 160, y: f.y + 150 }, { x: -40, y: 0 }, { x: 40, y: 0 })
    await look(tp, 'overlap-phone-pinched')
    await fresh()
    await pinch('두 손가락 다 이미지 위', { x: i.x + 90, y: i.y + 100 }, { x: i.x + 170, y: i.y + 100 }, { x: -40, y: 0 }, { x: 40, y: 0 })
    await fresh()
    const btns = await buttonsOf(folder.id)
    const close = btns.find((b) => b.act === 'close')
    check('전제: 폴더 카드의 버튼을 찾음(닫기 포함)', !!close && btns.length > 1, btns.map((b) => b.act))
    await pinch('첫 손가락 바탕 + 둘째 카드 닫기 버튼', { x: 30, y: 130 }, close, { x: -10, y: -40 }, { x: 20, y: 30 })
    await fresh()
    const tool = btns.find((b) => b.act !== 'close')
    await pinch('첫 손가락 카드 버튼 + 둘째 바탕', tool, { x: 360, y: 130 }, { x: -40, y: 20 }, { x: 15, y: -40 })
    await fresh()
    await pinch('첫 손가락 바탕 + 둘째 폴더 카드 몸', { x: 30, y: 130 }, { x: f.x + 120, y: f.y + 180 }, { x: -10, y: -40 }, { x: 40, y: 40 })
    await fresh()
    await pinch('첫 손가락 바탕 + 둘째 이미지', { x: 30, y: 480 }, { x: i.x + 130, y: i.y + 110 }, { x: -10, y: -50 }, { x: 40, y: 40 })
    await fresh()
    await pinch('첫 손가락 폴더 카드 몸 + 둘째 바탕', { x: f.x + 100, y: f.y + 170 }, { x: 360, y: 740 }, { x: -40, y: -40 }, { x: 10, y: 40 })
    await fresh()
    await pinch('첫 손가락 이미지 + 둘째 바탕', { x: i.x + 100, y: i.y + 100 }, { x: 360, y: 760 }, { x: -40, y: -40 }, { x: 10, y: 30 })
    await fresh()
    await pinch('카드 몸 위에서 오므리기', { x: f.x + 20, y: f.y + 150 }, { x: f.x + 170, y: f.y + 150 }, { x: 50, y: 0 }, { x: -50, y: 0 })
    await fresh()
    const k0 = await camOf(tp)
    await touch.two({ x: f.x + 80, y: f.y + 160 }, { x: i.x + 160, y: i.y + 80 }, { x: 40, y: -80 }, { x: 40, y: -80 })
    await sleep(500)
    const k1 = await camOf(tp)
    check('두 손가락을 같이 옮기면 탁자 이동(배율 그대로)', Math.abs(k1.s - k0.s) < 0.03 && Math.abs(k1.tx - k0.tx - 40) < 15 && Math.abs(k1.ty - k0.ty + 80) < 15, { k0, k1 })
  })

  await step('폰: 배율 50%에서 머리 띠를 손가락으로 끌기(찾음-F5-3)', async () => {
    for (const fx of [0.4, 0.75]) {
      await a.api.must('PATCH', `/cards/${folder.id}`, { x: 64, y: 176 })
      await camSet(tp, hp, '0,0,0.5')
      await tp.waitForSelector(item(folder.id))
      await sleep(500)
      const r = await cardRect(tp, folder.id)
      const h = { x: r.x + r.w * fx, y: r.y + 8 }
      await touch.swipe(h, { x: h.x, y: h.y + 120 }, { steps: 14 })
      const got = await until(() => getCard(folder.id), (v) => v.y !== 176, 4000)
      check(`50%: 머리 띠(화면 16px, 가로 ${fx * 100}% 자리)를 끌면 카드가 옮겨짐`, got.ok && got.v.y === 416 && got.v.x === 64, { y: got.v?.y, x: got.v?.x, head: r })
    }
    await look(tp, 'overlap-phone-drag50')
  })

  await step('폰: 구역 이름표를 끌다 둘째 손가락 = 구역은 그대로, 탁자 확대', async () => {
    const hz = await newBoard('f5-overlap-zone')
    hashes.push(hz)
    const z = await mkZone(hz, { x: 32, y: 288, w: 320, h: 320 }, '제스처')
    await goBoard(tp, hz)
    const n = await rectOf(tp.locator(`[data-zone-label="${z.id}"] [data-zone-name]`))
    const p = { id: 1, x: n.x + 14, y: n.y + n.h / 2 }, q = { id: 2, x: 300, y: 700 }
    const k0 = await camOf(tp)
    await touch.start(p)
    await sleep(60)
    await touch.move({ ...p, y: p.y + 24 })
    await touch.move({ ...p, y: p.y + 48 })
    await sleep(100)
    const drafted = await zoneRect(tp, z.id)
    check('전제: 한 손가락일 때는 구역이 따라 움직임(끌기 시작)', Math.abs(drafted.y - (288 + 48)) <= 8, drafted)
    await touch.start({ ...p, y: p.y + 48 }, q)
    await sleep(80)
    for (let i = 1; i <= 8; i++) {
      await touch.move({ ...p, y: p.y + 48 - i * 8 }, { ...q, y: q.y + i * 8 })
      await sleep(20)
    }
    await touch.end({ ...p, y: p.y - 16 })
    await sleep(40)
    await touch.end()
    await sleep(900)
    const k1 = await camOf(tp)
    const after = await zoneOf(hz, z.id)
    check('구역 서버 값 그대로', same(pick(after), { x: 32, y: 288, w: 320, h: 320 }), pick(after))
    const scr = await zoneRect(tp, z.id)
    check('화면 구역도 그대로(미리보기 안 남음)', Math.abs(scr.w - 320 * k1.s) < 2 && Math.abs(scr.x - (32 * k1.s + k1.tx)) < 2 && Math.abs(scr.y - (288 * k1.s + k1.ty)) < 2, { scr, k1 })
    check('탁자는 확대됨', k1.s > k0.s * 1.03, { k0, k1 }) // 100%에서 시작하면 걸림(DZ)만큼 덜 감
  })
  // 실행 중 실제로 본 멈춤: 확대 애니메이션의 첫 프레임 시각이 시작 때 읽은 performance.now보다 앞서면(-72ms 관측)
  // 진행도가 음수 -> 배율이 음수 -> 바탕 점 계산이 끝나지 않음. 그 조건을 만들어 확인(performance.now를 100ms 앞당김)
  const early = async (name, cam, act) => {
    await step(`${name}(첫 프레임이 이른 경우)`, async () => {
      const q = await open({ state: a.state, who: 'overlap-anim' })
      await goBoard(q, hash, cam)
      await q.waitForSelector(item(c3.id), { state: 'attached' })
      const cdp = await watchJs(q)
      await q.evaluate(() => {
        const now = performance.now.bind(performance)
        performance.now = () => now() + 100
      })
      await within(act(q).catch(() => {}), 6000) // 누름 도중에 멈추면 누름 자체가 안 돌아옴
      await sleep(1200)
      const k = await within(camOf(q).catch(() => null), 4000, null)
      const ok = !!k && k.s > 0
      check(`${name}: 첫 프레임이 시작보다 앞서도 화면이 응답하고 배율이 양수`, ok, ok ? '' : k ? k : await stuckAt(q, cdp))
      await (ok ? q.close() : killPage(q))
    })
  }
  await early('머리 띠 두 번 누르기', '-600,0,0.5', async (q) => {
    const at = await headBlank(q, c3.id)
    await q.mouse.click(at.x, at.y)
    await sleep(70)
    await q.mouse.click(at.x, at.y)
  })
  await early('아래 알약 "100%로"', '0,0,0.25', (q) => q.getByTitle('100%로').click())
  setFocus(page)
  for (const h of hashes) await delBoard(h)
}
