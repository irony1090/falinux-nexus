// F5 시험 묶음 layer: 구역 층(F5-2(구역 층)) — 바탕 메뉴·그리기·옮기기·크기 손잡이·구역 맞춤(HD2)·이름표 따라오기(ZL1)·이동 모드(CM10)·주인 아님. PC 마우스 + 폰 390 터치
// HD2·ZL1·CM10 = vault REF-move-mode.md. 화면 = 보드에서 아래 32px(알약 띠)를 뺀 곳
import { allow } from './f4-lib.mjs'
import {
  A, GONE_404, account, camOf, camSet, cardRect, check, count, delBoard, drag, getCard, goBoard, look, menuRows, mkCard, mkZone, moveSteps, newBoard, noticeGone, open, patchZone, pick,
  hitOf, info, patchCard, press, putMembers, rectOf, rowOf, same, setFocus, settleCam, sleep, step, text, touchOf, until, waitFor, zoneOf, zonesOf, zoneRect,
} from './f5-lib.mjs'

const BAND = 32 // 화면 아래 알약 띠
// HD2(구역 맞춤): 맞출 상자 = 구역 + 그 위 이름표. 기준 배율 50%로 다 들어가면 50%, 아니면 줄여서 전체, 가운데(옆·위 여백 0)
// 이름표 띠 높이의 정의가 몇 px 다를 수 있어 세로만 ±12. host·z·l = 보드·구역 몸·이름표의 화면 상자
const BZ = 0.5 // 기준 배율(설정 없음) = 구역 맞춤 상한
const zoneFit = (host, z, l, s) => {
  const W = host.w, H = host.h - BAND
  const top = Math.min(z.y, l.y), uh = z.y + z.h - top
  const inside = l.x >= host.x - 1 && l.x + l.w <= host.x + W + 1 && top >= host.y - 1 && z.x >= host.x - 1 && z.x + z.w <= host.x + W + 1 && z.y + z.h <= host.y + H + 1
  const full = s > BZ - 0.005 || Math.abs(z.w - W) <= 3 || Math.abs(uh - H) <= 12
  const mid = Math.abs(z.x + z.w / 2 - (host.x + W / 2)) <= 3 && Math.abs(top + uh / 2 - (host.y + H / 2)) <= 12
  return s <= BZ + 0.005 && inside && full && mid
}
// 이름표 평소 자리 = 구역 왼쪽 위 바깥(왼쪽 변에서 조금 안쪽, 아래 변이 구역 위 변에 붙음)
const atHome = (z, l) => l.x - z.x >= -2 && l.x - z.x <= 40 && Math.abs(l.y + l.h - z.y) <= 4
// 지금 화면의 보드·구역·이름표 상자 + 이름표 자리 값(data-zone-label-at) + 배율
const zoneView = async (pg, id) => ({
  host: await rectOf(pg.locator('[data-board-host]')), z: await zoneRect(pg, id), l: await rectOf(pg.locator(`[data-zone-label="${id}"]`)),
  at: await pg.locator(`[data-zone-label="${id}"]`).getAttribute('data-zone-label-at'), s: (await camOf(pg)).s,
})
// 이름표의 sel 칸을 두 번 누름(gap = 두 누름 사이). phone = 손가락
const labelTwice = async (pg, id, { gap = 80, sel = '[data-zone-name]', phone = false } = {}) => {
  const r = await rectOf(pg.locator(`[data-zone-label="${id}"] ${sel}`))
  const x = r.x + Math.min(24, r.w / 2), y = r.y + r.h / 2
  const tap = () => (phone ? pg.touchscreen.tap(x, y) : pg.mouse.click(x, y))
  await tap()
  await sleep(gap)
  await tap()
  await sleep(500)
  await settleCam(pg)
}

const NOTICE = '.MuiSnackbarContent-message'
const DIALOG = '[data-dialog="zone-settings"]'
const lab = (id) => `[data-zone-label="${id}"]`
const handle = (id, h) => `[data-zone-handle="${id}-${h}"]`
// 손잡이를 (dx, dy)만큼 끈 구역(약속: 이름 = 움직이는 변)
const resized = (r, h, dx, dy) => {
  let { x, y, w, h: hh } = r
  if (h.includes('l')) (x += dx), (w -= dx)
  if (h.includes('r')) w += dx
  if (h.includes('t')) (y += dy), (hh -= dy)
  if (h.includes('b')) hh += dy
  return { x, y, w, h: hh }
}

export async function gLayer() {
  allow(/status of 400/)
  allow(GONE_404)
  await account('b')
  const hashes = []
  const page = await open({ state: (await account('a')).state, who: 'layer' })
  const hash = await newBoard('f5-layer')
  hashes.push(hash)
  await goBoard(page, hash)

  const hint = () => count(page, '[data-zone-draw-hint]')
  const zoneCount = async () => (await zonesOf(hash)).length
  const closeDialog = async () => {
    await page.locator(`${DIALOG} [data-dialog-btn="close"]`).click()
    await page.locator(DIALOG).waitFor({ state: 'detached' })
  }
  // 마우스 오른쪽 클릭 메뉴에서 고름(눌러서 고르는 방식)
  const ctxPick = async (at, label) => {
    await page.mouse.click(at.x, at.y, { button: 'right' })
    await waitFor(async () => (await menuRows(page)).length > 0, 3000)
    const rows = await menuRows(page)
    const row = rowOf(rows, label)
    if (!row) {
      await page.keyboard.press('Escape')
      return { rows }
    }
    await page.mouse.move(row.x, row.y, { steps: 6 })
    await sleep(120)
    await page.mouse.click(row.x, row.y)
    await sleep(300)
    return { rows, row }
  }
  const ensureDraw = async () => {
    if (!(await hint())) await ctxPick({ x: 120, y: 700 }, '공유 구역 그리기')
    await waitFor(async () => (await hint()) === 1, 2000)
  }
  // 끌어 그림: 놓기 직전의 표시를 돌려줌
  const draw = async (from, to) => {
    await press(page, from)
    await moveSteps(page, from, to, 10)
    await sleep(150)
    const state = await page.locator('[data-zone-draw]').first().getAttribute('data-zone-draw').catch(() => null)
    const label = await text(page, '[data-board-over]')
    await page.mouse.up()
    await sleep(700)
    return { state, label }
  }

  await step('바탕 길게 누름 메뉴(PC)', async () => {
    const host = await rectOf(page.locator('[data-board-host]'))
    check('전제: 보드 = 창 전체(cam 0,0,1이면 탁자 좌표 = 화면 좌표)', same(host, { x: 0, y: 0, w: 1280, h: 800 }), host)
    const at = { x: 900, y: 600 }
    await press(page, at)
    await sleep(800)
    const rows = await menuRows(page)
    await look(page, 'layer-menu')
    check('그리기-1(바탕 길게 누름 메뉴): 길게 누르면 "공유 구역 그리기"·"전체 보기"(구역 밖이라 설정 없음)', !!rowOf(rows, '공유 구역 그리기') && !!rowOf(rows, '전체 보기') && !rowOf(rows, '구역 설정'), rows)
    const row = rowOf(rows, '공유 구역 그리기')
    if (row) await moveSteps(page, at, row, 8)
    await sleep(150)
    await page.mouse.up()
    check('누른 채 밀어 "공유 구역 그리기" 위에서 떼면 그리기 모드', await waitFor(async () => (await hint()) === 1, 3000), await hint())
    check('누른 채 고름: 구역은 아직 없음', (await zoneCount()) === 0)
  })

  let zoneA
  await step('그리기: 너무 작음·만들기', async () => {
    await ensureDraw()
    let r = await draw({ x: 460, y: 130 }, { x: 620, y: 290 })
    check('160x160(200 미만) = 끄는 동안 빨강', r.state === 'bad', r)
    check('200 미만 = 만들지 않음 + 알림', (await zoneCount()) === 0 && (await text(page, NOTICE)).includes('한 변'), { n: await zoneCount(), notice: await text(page, NOTICE) })
    await ensureDraw()
    r = await draw({ x: 460, y: 130 }, { x: 652, y: 450 }) // 폭 192
    check('폭 192(한 변만 모자람) = 빨강, 만들지 않음', r.state === 'bad' && (await zoneCount()) === 0, r)
    await ensureDraw()
    await press(page, { x: 460, y: 130 })
    await moveSteps(page, { x: 460, y: 130 }, { x: 1100, y: 450 }, 12)
    await sleep(150)
    check('640x320 = 끄는 동안 정상색(ok)', (await page.locator('[data-zone-draw="ok"]').count()) === 1)
    await look(page, 'layer-drawing')
    await page.mouse.up()
    const made = await until(() => zonesOf(hash), (z) => z.length === 1)
    zoneA = made.v?.[0]
    check('놓으면 구역 생성: 16px 격자 자리·크기', !!zoneA && same(pick(zoneA), { x: 464, y: 128, w: 640, h: 320 }), zoneA && pick(zoneA))
    check('만든 직후 구역 설정 창이 열리고 이름 칸에 초점', await waitFor(async () => (await page.evaluate(() => document.activeElement?.getAttribute('data-zs'))) === 'name', 4000))
    await closeDialog()
    check('만든 뒤 그리기 모드 끝', (await hint()) === 0)
    check('화면 구역 = 서버 자리', !!zoneA && same(await zoneRect(page, zoneA.id), pick(zoneA), 1), zoneA && (await zoneRect(page, zoneA.id)))
  })

  await step('겹침: 이름표 띠 40 포함', async () => {
    await noticeGone(page)
    await ensureDraw()
    let r = await draw({ x: 500, y: 300 }, { x: 760, y: 560 })
    check('다른 구역 위에 그림 = 빨강("겹침")·만들지 않음', r.state === 'bad' && r.label.includes('겹침') && (await zoneCount()) === 1, r)
    check('겹침 알림', (await text(page, NOTICE)).includes('겹칠 수 없습니다'), await text(page, NOTICE))
    await ensureDraw()
    await draw({ x: 500, y: 300 }, { x: 760, y: 560 })
    info(`관찰: 겹침 알림이 떠 있는 동안 같은 실패를 한 번 더 하면 알림 = "${await text(page, NOTICE)}"(빈 값 = 닫혀 버림)`)
    await noticeGone(page)
    await ensureDraw()
    // 아래 구역의 위 변 464 = A 아래 변(448) + 16 -> 이름표 띠(424~464)가 A를 덮음
    r = await draw({ x: 448, y: 464 }, { x: 688, y: 720 })
    check('변은 안 닿아도 이름표 띠(40)가 겹치면 빨강·만들지 않음', r.state === 'bad' && (await zoneCount()) === 1, r)
    await ensureDraw()
    r = await draw({ x: 448, y: 496 }, { x: 688, y: 720 }) // 띠 456~496, A 아래 448
    const made = await until(() => zonesOf(hash), (z) => z.length === 2)
    check('띠가 안 겹치는 거리(48)면 만들어짐', r.state === 'ok' && made.ok, { r, zones: made.v?.map(pick) })
    if (made.ok) {
      await page.locator(DIALOG).waitFor()
      await closeDialog()
      const b = made.v.find((z) => z.id !== zoneA.id)
      await A().must('DELETE', `/zones/${b.id}`)
      await waitFor(async () => (await count(page, '[data-zone]')) === 1, 4000)
    }
    if (await hint()) await page.keyboard.press('Escape')
  })

  await step('마우스 오른쪽 클릭 메뉴', async () => {
    const inside = { x: zoneA.x + 500, y: zoneA.y + 250 }
    let r = await ctxPick(inside, '구역 설정')
    check('구역 안 오른쪽 클릭 = "구역 설정 · 이름" 줄이 있음', !!r.row && r.row.t.includes(zoneA.name), r.rows)
    check('그 줄을 고르면 구역 설정 창', await waitFor(async () => (await count(page, DIALOG)) === 1, 3000))
    if (await count(page, DIALOG)) await closeDialog()
    r = await ctxPick({ x: 120, y: 700 }, '공유 구역 그리기')
    check('바탕 오른쪽 클릭 -> "공유 구역 그리기" = 그리기 모드', await waitFor(async () => (await hint()) === 1, 3000), r.rows)
    await page.keyboard.press('Escape')
    check('Esc = 그리기 모드 끝', await waitFor(async () => (await hint()) === 0, 2000))
    const k0 = await camOf(page)
    await ctxPick({ x: 120, y: 700 }, '전체 보기')
    await settleCam(page)
    const k1 = await camOf(page)
    check('"전체 보기" = 카메라 이동', Math.abs(k0.tx - k1.tx) > 1 || Math.abs(k0.s - k1.s) > 0.01, { k0, k1 })
  })

  await step('이름표 끌기 = 구역과 위 카드', async () => {
    await patchZone(zoneA.id, { x: 320, y: 192, w: 640, h: 384 })
    const c1 = await mkCard(hash, 352, 224), c2 = await mkCard(hash, 992, 192)
    await goBoard(page, hash, '0,0,1', [c1.id, c2.id])
    check('전제: 카드 하나는 구역 안, 하나는 밖', c1.zoneId === zoneA.id && c2.zoneId === null, [c1.zoneId, c2.zoneId])
    const from = await rectOf(page.locator(`${lab(zoneA.id)} [data-zone-name]`))
    const at = { x: from.x + 24, y: from.y + from.h / 2 }
    await press(page, at)
    await moveSteps(page, at, { x: at.x + 80, y: at.y + 64 }, 10)
    await sleep(150)
    const mid = await cardRect(page, c1.id), zmid = await zoneRect(page, zoneA.id)
    check('끄는 동안 구역과 위 카드가 같이 움직임', Math.abs(mid.x - 432) < 1.5 && Math.abs(mid.y - 288) < 1.5 && Math.abs(zmid.x - 400) < 1.5 && Math.abs(zmid.y - 256) < 1.5, { mid, zmid })
    check('끄는 동안 서버는 그대로(놓을 때 저장)', (await zoneOf(hash, zoneA.id)).x === 320)
    // 놓은 뒤 프레임마다 카드 자리를 적어 옛 자리로 튀는지 봄
    await page.evaluate((sel) => {
      const trace = (window.__trace = [])
      const loop = () => {
        const r = document.querySelector(sel)?.getBoundingClientRect()
        if (r) trace.push([Math.round(r.x), Math.round(r.y)])
        if (trace.length < 120) requestAnimationFrame(loop)
      }
      loop()
    }, `[data-board-item="${c1.id}"]`)
    await page.mouse.up()
    const z = await until(() => zoneOf(hash, zoneA.id), (v) => v.x === 400 && v.y === 256)
    check('놓으면 구역 저장(+80,+64, 크기 그대로)', z.ok && z.v.w === 640 && z.v.h === 384, z.v && pick(z.v))
    const a1 = await getCard(c1.id), a2 = await getCard(c2.id)
    check('위 카드도 같은 만큼 저장, 구역 소속 유지', a1.x === 432 && a1.y === 288 && a1.zoneId === zoneA.id, pick(a1))
    check('구역 밖 카드는 그대로', a2.x === 992 && a2.y === 192, pick(a2))
    await sleep(1500)
    const trace = await page.evaluate(() => window.__trace)
    const jumps = trace.filter(([x, y]) => Math.abs(x - 432) > 1 || Math.abs(y - 288) > 1)
    check('놓은 뒤 튐 없음(프레임마다 확인)', trace.length > 30 && jumps.length === 0, { frames: trace.length, jumps: jumps.slice(0, 5) })
    await A().must('DELETE', `/cards/${c1.id}`)
    await A().must('DELETE', `/cards/${c2.id}`)
  })

  await step('손잡이 여덟', async () => {
    await A().must('DELETE', `/zones/${zoneA.id}`)
    zoneA = await mkZone(hash, { x: 320, y: 224, w: 480, h: 320 }, '손잡이')
    await goBoard(page, hash)
    await page.locator(handle(zoneA.id, 'br')).waitFor()
    const have = await page.locator(`[data-zone-handle^="${zoneA.id}-"]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-zone-handle').split('-')[1]).sort())
    check('주인: 크기 손잡이 여덟', JSON.stringify(have) === JSON.stringify(['b', 'bl', 'br', 'l', 'r', 't', 'tl', 'tr']), have)
    await look(page, 'layer-handles')
    let cur = { x: 320, y: 224, w: 480, h: 320 }
    for (const [h, dx, dy] of [['l', -32, 0], ['t', 0, -32], ['r', 32, 0], ['b', 0, 32], ['tl', -32, -32], ['tr', 32, -32], ['br', 32, 32], ['bl', -32, 32]]) {
      const want = resized(cur, h, dx, dy)
      const from = await rectOf(page.locator(handle(zoneA.id, h)))
      const at = { x: from.x + from.w / 2, y: from.y + from.h / 2 }
      await drag(page, at, { x: at.x + dx, y: at.y + dy }, { steps: 8 })
      const z = await until(() => zoneOf(hash, zoneA.id), (v) => same(pick(v), want), 4000)
      check(`손잡이 ${h} (${dx},${dy}) = 그 변만 바뀜`, z.ok, { want, got: z.v && pick(z.v) })
      cur = z.v ? pick(z.v) : cur
      await waitFor(async () => same(await zoneRect(page, zoneA.id), cur, 1), 3000)
    }
  })

  await step('크기 줄이기: 밀어 넣기·한계', async () => {
    await A().must('DELETE', `/zones/${zoneA.id}`)
    zoneA = await mkZone(hash, { x: 320, y: 192, w: 640, h: 384 }, '밀기')
    const c = await mkCard(hash, 660, 356)
    await goBoard(page, hash, '0,0,1', [c.id])
    const pull = async (h, dx, dy, during) => {
      const from = await rectOf(page.locator(handle(zoneA.id, h)))
      const at = { x: from.x + from.w / 2, y: from.y + from.h / 2 }
      await press(page, at)
      await moveSteps(page, at, { x: at.x + dx, y: at.y + dy }, 10)
      await sleep(150)
      const seen = during ? await during() : undefined
      await page.mouse.up()
      await sleep(900)
      return seen
    }
    const mid = await pull('r', -160, 0, () => cardRect(page, c.id))
    let z = await zoneOf(hash, zoneA.id), k = await getCard(c.id)
    check('오른쪽 변 -160 저장', z.w === 480 && z.x === 320, pick(z))
    check('맞추지 않은 카드는 크기 그대로 밀려 들어옴(벽 간격 8)', k.x === 320 + 480 - 8 - 256 && k.y === 356 && k.w === 256 && k.h === 176, pick(k))
    check('끄는 동안 이미 밀린 자리가 보임', Math.abs(mid.x - k.x) < 1.5 && Math.abs(mid.w - 256) < 1.5, mid)
    await pull('b', 0, -96)
    z = await zoneOf(hash, zoneA.id)
    k = await getCard(c.id)
    check('아래 변 -96: 카드가 위로 밀림', z.h === 288 && k.y === 192 + 288 - 8 - 176 && k.h === 176, { z: pick(z), k: pick(k) })
    await pull('r', -900, 0)
    z = await zoneOf(hash, zoneA.id)
    check('카드가 안 들어가는 폭으로는 안 줄어듦: 그 앞에서 멈춤(256 + 8 + 8 = 272)', z.w === 272, pick(z))
    await pull('b', 0, -900)
    z = await zoneOf(hash, zoneA.id)
    check('높이 = 구역 최소(208)에서 멈춤', z.h === 208, pick(z))
    const before = pick(z)
    await pull('tl', 48, 32)
    z = await zoneOf(hash, zoneA.id)
    k = await getCard(c.id)
    check('더 못 줄이는 상태에서 왼쪽 위를 끌어도 그대로', same(pick(z), before), pick(z))
    check('카드는 여전히 구역 안', k.x >= z.x && k.y >= z.y && k.x + k.w <= z.x + z.w && k.y + k.h <= z.y + z.h && k.zoneId === z.id, { z: pick(z), k: pick(k) })
    await look(page, 'layer-shrunk')
    await A().must('DELETE', `/cards/${c.id}`)
  })

  await step('겹치게 옮기기·키우기 = 되돌림', async () => {
    await patchZone(zoneA.id, { x: 160, y: 224, w: 320, h: 320 })
    const other = await mkZone(hash, { x: 640, y: 224, w: 320, h: 320 }, '이웃')
    await goBoard(page, hash)
    await page.locator(handle(zoneA.id, 'r')).waitFor()
    await noticeGone(page)
    const h = await rectOf(page.locator(handle(zoneA.id, 'r')))
    let at = { x: h.x + h.w / 2, y: h.y + h.h / 2 }
    await press(page, at)
    await moveSteps(page, at, { x: at.x + 256, y: at.y }, 10)
    await sleep(150)
    check('키워서 다른 구역을 덮으면 빨강', (await page.locator(`[data-zone="${zoneA.id}"][data-zone-bad]`).count()) === 1)
    await page.mouse.up()
    await sleep(900)
    check('놓으면 되돌아감(서버·화면)', (await zoneOf(hash, zoneA.id)).w === 320 && same(await zoneRect(page, zoneA.id), { x: 160, y: 224, w: 320, h: 320 }, 1), await zoneRect(page, zoneA.id))
    await noticeGone(page)
    const n = await rectOf(page.locator(`${lab(zoneA.id)} [data-zone-name]`))
    at = { x: n.x + 20, y: n.y + n.h / 2 }
    await press(page, at)
    await moveSteps(page, at, { x: at.x + 304, y: at.y }, 10)
    await sleep(150)
    check('옮겨서 겹치면 빨강', (await page.locator(`[data-zone="${zoneA.id}"][data-zone-bad]`).count()) === 1)
    await look(page, 'layer-bad')
    await page.mouse.up()
    await sleep(900)
    const z = await zoneOf(hash, zoneA.id)
    check('놓으면 제자리 + 알림', z.x === 160 && z.y === 224 && (await text(page, NOTICE)).includes('겹칠 수 없습니다'), { z: pick(z), notice: await text(page, NOTICE) })
    await A().must('DELETE', `/zones/${other.id}`)
  })

  await step('HD2(구역 맞춤): 🎯 단추 없음 · 이름표 두 번 = 맞춤 · 단추 두 번은 아님', async () => {
    check('이름표에 🎯 단추(data-zone-focus) 없음', (await count(page, '[data-zone-focus]')) === 0, await count(page, '[data-zone-focus]'))
    const hf = await newBoard('f5-layer-fit')
    hashes.push(hf)
    const small = await mkZone(hf, { x: 0, y: 0, w: 480, h: 320 }, '작은')
    const wide = await mkZone(hf, { x: 1200, y: 0, w: 3200, h: 480 }, '넓은')
    const tall = await mkZone(hf, { x: 0, y: 800, w: 400, h: 2000 }, '긴')
    // 시작 카메라 = 구역 왼쪽 위가 화면 (200,200)
    const camAt = (z, s) => `${Math.round(200 - z.x * s)},${Math.round(200 - z.y * s)},${s}`
    for (const [name, z, from, wantS] of [
      ['작은 구역(480x320, 60%에서)', small, 0.6, BZ],
      ['작은 구역(125%에서)', small, 1.25, BZ],
      ['넓은 구역(3200x480)', wide, 0.6, 1280 / 3200],
      ['긴 구역(400x2000)', tall, 0.6, null],
    ]) {
      await goBoard(page, hf, camAt(z, from))
      await labelTwice(page, z.id)
      const v = await zoneView(page, z.id)
      check(`HD2 ${name}: 이름표 두 번 = 이름표까지 화면 안·가운데${wantS ? `, 배율 ${wantS.toFixed(2)}` : ', 세로에 맞춰 줄임'}`, zoneFit(v.host, v.z, v.l, v.s) && (wantS ? Math.abs(v.s - wantS) < 0.005 : v.s < BZ - 0.005), v)
      check(`HD2 ${name}: 맞춘 뒤 이름표 = 평소 자리(home)`, v.at === 'home' && atHome(v.z, v.l), v)
    }
    check('이름표를 두 번 눌러도 구역은 안 옮겨짐', same(pick(await zoneOf(hf, small.id)), { x: 0, y: 0, w: 480, h: 320 }) && same(pick(await zoneOf(hf, tall.id)), { x: 0, y: 800, w: 400, h: 2000 }))
    await goBoard(page, hf, camAt(small, 0.6))
    const k0 = await settleCam(page)
    await labelTwice(page, small.id, { sel: '[data-zone-settings]' })
    const k1 = await settleCam(page)
    check('이름표 안 단추(설정)를 두 번 누르면 맞춤 아님(카메라 그대로)', Math.abs(k1.s - k0.s) < 0.001 && Math.abs(k1.tx - k0.tx) < 1 && Math.abs(k1.ty - k0.ty) < 1, { k0, k1 })
    if (await count(page, DIALOG)) await closeDialog()
    await goBoard(page, hf, camAt(small, 0.6))
    const k2 = await settleCam(page)
    await labelTwice(page, small.id, { gap: 600 })
    const k3 = await settleCam(page)
    check('0.6초 벌려 두 번 누르면 맞춤 아님(카메라 그대로)', Math.abs(k3.s - k2.s) < 0.001 && Math.abs(k3.tx - k2.tx) < 1 && Math.abs(k3.ty - k2.ty) < 1, { k2, k3 })
  })

  await step('ZL1(이름표 따라오기)·ZL2(바깥 우선): 다 보임 · 오른쪽 위에 조금 · 왼쪽 아래에 조금 · 다 덮음 · 위 자리만 없음 · 위아래 다 없음 · 끌기', async () => {
    const hz = await newBoard('f5-layer-zl1')
    hashes.push(hz)
    const R = { x: 1008, y: 1008, w: 1056, h: 672 } // 125%(ZM1)에서 1280x800 화면을 다 덮는 크기
    const z = await mkZone(hz, R, '따라')
    const INSET = 14 // 가로 여백: 구역 변에서 14(배율 1) / 위·아래는 변에 딱 붙음
    // 이름표 모양: 아래 변 밑에 매달리면 위 평평·아래 둥긂, 위 변에 올라앉으면 위 둥긂·아래 평평
    const shape = async () => page.locator(`${lab(z.id)} > :first-child`).evaluate((e) => { const c = getComputedStyle(e); return parseFloat(c.borderTopLeftRadius) > 0 && parseFloat(c.borderBottomLeftRadius) === 0 ? 'sit' : parseFloat(c.borderTopLeftRadius) === 0 && parseFloat(c.borderBottomLeftRadius) > 0 ? 'hang' : 'other' })
    const shown = () => page.locator(lab(z.id)).evaluate((e) => getComputedStyle(e).visibility)
    // 화면(아래 32px 뺀 곳) 안인지 · 구역과 겹치는지(바깥이면 안 겹침)
    const seen = (v) => {
      const sc = { x: v.host.x, y: v.host.y, w: v.host.w, h: v.host.h - BAND }
      const inScreen = v.l.x >= sc.x - 1 && v.l.y >= sc.y - 1 && v.l.x + v.l.w <= sc.x + sc.w + 1 && v.l.y + v.l.h <= sc.y + sc.h + 1
      const overlap = v.l.x < v.z.x + v.z.w && v.l.x + v.l.w > v.z.x && v.l.y < v.z.y + v.z.h - 1 && v.l.y + v.l.h > v.z.y + 1
      return { inScreen, overlap }
    }
    const near = (g, want) => Math.abs(g - want) <= 3
    const wait = (at) => waitFor(async () => (await page.locator(lab(z.id)).getAttribute('data-zone-label-at')) === at, 3000)
    // 구역의 화면 자리를 정해 여는 카메라
    const open1 = async (cam, at) => {
      await goBoard(page, hz, cam)
      await wait(at)
      return zoneView(page, z.id)
    }
    // 아래 변 밑 왼쪽에 매달림(under): 위가 구역 아래 변에 딱 붙음 · 구역 밖 · 화면 안
    const judgeUnder = async (name, v) => {
      const q = seen(v), sh = await shape()
      check(`${name}: 이름표 = 아래 변 밑 왼쪽(under)·변에 딱 붙음·구역 밖·화면 안·위 평평`, v.at === 'under' && q.inScreen && !q.overlap && near(v.l.x - v.z.x, INSET) && near(v.l.y, v.z.y + v.z.h) && sh === 'hang' && (await shown()) === 'visible', { at: v.at, l: v.l, z: v.z, ...q, shape: sh })
    }

    let v = await open1(`${160 - R.x},${100 - R.y},1`, 'home')
    check('다 보임: 이름표 = 평소 자리(구역 왼쪽 위 바깥, home)·위 둥긂', v.at === 'home' && atHome(v.z, v.l) && seen(v).inScreen && (await shape()) === 'sit', v)

    // 열어 둔 채 바탕을 끌어(관성 없이) 오른쪽 위로 밀면 따라옴: 구역 왼쪽 780, 아래 300
    await drag(page, { x: 200, y: 700 }, { x: 200 + 620, y: 700 - 440 }, { hold: 300 })
    await wait('under')
    await settleCam(page)
    await judgeUnder('화면을 끌어 구역이 오른쪽 위에 조금(끄는 것만으로 따라옴)', await zoneView(page, z.id))

    v = await open1(`${780 - R.x},${300 - R.y - R.h},1`, 'under')
    await look(page, 'layer-zl1-topright')
    await judgeUnder('오른쪽 위에 조금', v)

    v = await open1(`${500 - R.x - R.w},${468 - R.y},1`, 'top')
    await look(page, 'layer-zl1-bottomleft')
    let q = seen(v)
    check('왼쪽 아래에 조금: 이름표 = 위 변 바깥 오른쪽 끝(top)·구역 밖·화면 안·위 둥긂', v.at === 'top' && q.inScreen && !q.overlap && near(v.z.x + v.z.w - v.l.x - v.l.w, INSET) && near(v.l.y + v.l.h, v.z.y) && (await shape()) === 'sit', { at: v.at, l: v.l, z: v.z, ...q, shape: await shape() })

    v = await open1(`${640 - (R.x + R.w / 2) * 1.25},${400 - (R.y + R.h / 2) * 1.25},1.25`, 'none')
    await look(page, 'layer-zl1-cover')
    check('구역이 화면을 다 덮음: 바깥 자리 없음 = 이름표 숨김(none)', v.at === 'none' && (await shown()) === 'hidden', { at: v.at, vis: await shown(), z: v.z })

    v = await open1(`${160 - R.x},${16 - R.y},1`, 'under')
    await judgeUnder('구역은 다 보이는데 위 자리만 없음(구역 안으로 안 들어옴)', v)

    // 위 16·아래는 화면 밖(배율 1.2 = 구역 높이 806): 위·아래 다 자리 없음
    v = await open1(`${160 - R.x * 1.2},${16 - R.y * 1.2},1.2`, 'none')
    check('위·아래 바깥 자리가 다 없음: 이름표 숨김(none)', v.at === 'none' && (await shown()) === 'hidden', { at: v.at, vis: await shown(), z: v.z })

    // 옮겨 붙은 이름표를 끌기 = 구역 옮기기 그대로
    await open1(`${780 - R.x},${300 - R.y - R.h},1`, 'under')
    const n = await rectOf(page.locator(`${lab(z.id)} [data-zone-name]`))
    const at = { x: n.x + 24, y: n.y + n.h / 2 }
    await drag(page, at, { x: at.x + 48, y: at.y - 64 })
    const moved = await until(() => zoneOf(hz, z.id), (m) => m.x === R.x + 48 && m.y === R.y - 64)
    check('옮겨 붙은 이름표를 끌면 구역이 그만큼 옮겨짐(+48,-64)', moved.ok, moved.v && pick(moved.v))
    await settleCam(page)
    await sleep(500)
    await labelTwice(page, z.id)
    v = await zoneView(page, z.id)
    check('옮겨 붙은 이름표를 두 번 = 맞춤, 이름표는 평소 자리로(모양도 위 둥긂)', zoneFit(v.host, v.z, v.l, v.s) && v.at === 'home' && atHome(v.z, v.l) && (await shape()) === 'sit', { ...v, shape: await shape() })
  })

  await step('CM10(이동 모드 크기 조절 막기): 이동 모드·Alt 누른 채 = 카드 꼭짓점·구역 손잡이·경계선·이름표 끌기 안 됨, 끄면 다시 됨', async () => {
    const hm = await newBoard('f5-layer-cm10')
    hashes.push(hm)
    const Z = { x: 96, y: 128, w: 640, h: 320 }
    const z = await mkZone(hm, Z, '잠금')
    const snapped = await mkCard(hm, 416, 160)
    await patchCard(snapped.id, { snap: { zoneId: z.id, slot: 'r' } }) // 경계선이 생기게
    const free = await mkCard(hm, 880, 128) // 구역 밖, 위치 판에 안 가리는 오른쪽 위
    const FREE = pick(free)
    const fresh = () => goBoard(page, hm, '0,0,1', [free.id, snapped.id])
    const parts = async () => ({
      handles: await count(page, '[data-zone-handle]'), splits: await count(page, '[data-zone-split]'),
      cursor: await page.locator(lab(z.id)).evaluate((e) => getComputedStyle(e).cursor),
      pill: await count(page, '[data-cam-pill]'), panel: await count(page, '[data-spot-panel]'),
    })
    // 끌 자리는 매번 화면에서 다시 잼(모드에서는 끌면 카메라가 움직임)
    const cornerDrag = async () => {
      const r = await cardRect(page, free.id)
      const at = { x: r.x + r.w + 3, y: r.y + r.h + 3 }
      await drag(page, at, { x: at.x + 64, y: at.y + 48 }, { hold: 200 })
      await sleep(600)
    }
    const labelDrag = async () => {
      const n = await rectOf(page.locator(`${lab(z.id)} [data-zone-name]`))
      const at = { x: n.x + 24, y: n.y + n.h / 2 }
      await drag(page, at, { x: at.x, y: at.y + 64 }, { hold: 200 })
      await sleep(600)
    }
    // 오른쪽 변 손잡이가 있던 자리(변에서 7px 바깥, 세로 가운데)
    const handleDrag = async () => {
      const r = await zoneRect(page, z.id)
      const at = { x: r.x + r.w + 7, y: r.y + r.h / 2 }
      await drag(page, at, { x: at.x + 48, y: at.y }, { hold: 200 })
      await sleep(600)
    }
    const kept = async (label, what) => {
      const c = await getCard(free.id), zz = await zoneOf(hm, z.id)
      check(`${label}: ${what} = 카드·구역 서버 값 그대로`, same(pick(c), FREE) && same(pick(zz), Z), { card: pick(c), zone: pick(zz) })
    }

    await fresh()
    let p = await parts()
    check('(준비) 기본 모드: 구역 손잡이 8·경계선 있음, 이름표 커서 grab', p.handles === 8 && p.splits > 0 && p.cursor === 'grab' && !p.pill, p)

    await page.locator('[data-cam-toggle]').click()
    await waitFor(async () => (await count(page, '[data-spot-panel]')) === 1, 3000)
    p = await parts()
    check('이동 모드: 구역 손잡이·경계선이 안 그려짐, 이름표 커서 default', p.pill === 1 && p.handles === 0 && p.splits === 0 && p.cursor === 'default', p)
    await cornerDrag()
    await kept('이동 모드', '카드 꼭짓점 끌기')
    await fresh() // 위의 끌기가 카메라를 옮겼을 수 있음(새로 열면 기본 모드)
    await page.locator('[data-cam-toggle]').click()
    await waitFor(async () => (await count(page, '[data-spot-panel]')) === 1, 3000)
    await handleDrag()
    await kept('이동 모드', '구역 손잡이 자리 끌기')
    await fresh()
    await page.locator('[data-cam-toggle]').click()
    await waitFor(async () => (await count(page, '[data-spot-panel]')) === 1, 3000)
    await labelDrag()
    await kept('이동 모드', '이름표 끌기')
    await labelTwice(page, z.id)
    let v = await zoneView(page, z.id)
    check('이동 모드: 이름표 두 번 = 맞춤은 됨(모드 유지)', zoneFit(v.host, v.z, v.l, v.s) && (await count(page, '[data-cam-pill]')) === 1, v)

    // 간이 이동 모드: Alt를 누른 채(0.8초 안에 마우스를 쓰기 시작해야 이동 모드로 안 바뀜)
    await fresh()
    await page.keyboard.down('Alt')
    try {
      await sleep(300)
      p = await parts()
      check('Alt 누른 채: 구역 손잡이·경계선이 안 그려짐, 이름표 커서 default, 위치 판 없음', p.handles === 0 && p.splits === 0 && p.cursor === 'default' && p.panel === 0, p)
      await cornerDrag()
      await kept('Alt 누른 채', '카드 꼭짓점 끌기')
      await labelDrag()
      await kept('Alt 누른 채', '이름표 끌기')
      await handleDrag()
      await kept('Alt 누른 채', '구역 손잡이 자리 끌기')
    } finally {
      await page.keyboard.up('Alt')
    }
    await sleep(400)
    p = await parts()
    check('Alt를 떼면 손잡이·경계선이 다시 그려짐, 이름표 커서 grab', p.handles === 8 && p.splits > 0 && p.cursor === 'grab' && !p.pill, p)

    // 이동 모드를 켰다 끈 뒤(새로 열지 않음) 다시 됨
    await fresh()
    await page.locator('[data-cam-toggle]').click()
    await waitFor(async () => (await count(page, '[data-spot-panel]')) === 1, 3000)
    await page.locator('[data-cam-pill] [data-cam-toggle]').click()
    await waitFor(async () => (await count(page, '[data-cam-pill]')) === 0, 3000)
    await sleep(400)
    p = await parts()
    check('이동 모드를 끄면 손잡이·경계선이 다시 그려짐', p.handles === 8 && p.splits > 0 && p.cursor === 'grab', p)
    await cornerDrag()
    const c1 = await getCard(free.id)
    check('끈 뒤: 카드 꼭짓점 끌기 = 크기 바뀜', c1.w > FREE.w && c1.h > FREE.h, pick(c1))
    await labelDrag()
    const z1 = await zoneOf(hm, z.id)
    check('끈 뒤: 이름표 끌기 = 구역 옮겨짐(아래로 64)', z1.y === Z.y + 64 && z1.x === Z.x, pick(z1))
    await waitFor(async () => same(await zoneRect(page, z.id), pick(z1), 1), 3000)
    const hr = await rectOf(page.locator(handle(z.id, 'r')))
    const at = { x: hr.x + hr.w / 2, y: hr.y + hr.h / 2 }
    await drag(page, at, { x: at.x + 48, y: at.y })
    const z2 = await until(() => zoneOf(hm, z.id), (m) => m.w === Z.w + 48)
    check('끈 뒤: 구역 손잡이 끌기 = 크기 바뀜(+48)', z2.ok, z2.v && pick(z2.v))
  })

  await step('손잡이 두 번 누르기 = 그 변이 화면 끝까지(카메라-2), 이웃 구역에 닿으면 멈춤', async () => {
    const h2 = await newBoard('f5-layer-cam')
    try {
      const za = await mkZone(h2, { x: 400, y: 304, w: 640, h: 320 }, '카메라')
      const zb = await mkZone(h2, { x: 1360, y: 304, w: 400, h: 320 }, '이웃')
      await goBoard(page, h2, '-100,0,0.7')
      const dbl = async (at) => {
        const r = await rectOf(page.locator(handle(za.id, at)))
        const x = r.x + r.w / 2, y = r.y + r.h / 2
        await page.mouse.click(x, y)
        await sleep(60)
        await page.mouse.click(x, y)
        await sleep(900)
      }
      const k0 = await settleCam(page)
      await dbl('r')
      const z1 = await zoneOf(h2, za.id)
      check('두 번 누르기: 오른쪽 변이 이웃 구역에 닿고 멈춤', z1.x + z1.w === zb.x, pick(z1))
      const k1 = await settleCam(page)
      check('두 번 누르기: 카메라는 그대로', JSON.stringify(k1) === JSON.stringify(k0), { k0, k1 })
      await A().call('DELETE', `/zones/${zb.id}`)
      await goBoard(page, h2, '-100,0,0.7')
      const k2 = await settleCam(page)
      for (const at of ['r', 'b', 'l', 't']) await dbl(at)
      const r = await zoneRect(page, za.id)
      check('네 변 두 번 누르기: 구역 = 아래 32px 뺀 화면(옆·위 여백 0)', Math.abs(r.x) < 3 && Math.abs(r.x + r.w - 1280) < 3 && Math.abs(r.y) < 3 && Math.abs(r.y + r.h - (800 - BAND)) < 3, r)
      const k3 = await settleCam(page)
      check('네 변 두 번 누르기: 카메라는 그대로', Math.abs(k3.s - k2.s) < 0.005 && Math.abs(k3.tx - k2.tx) < 2 && Math.abs(k3.ty - k2.ty) < 2, { k2, k3 })
      const v = await zoneView(page, za.id)
      const vis = await page.locator(`[data-zone-label="${za.id}"]`).evaluate((e) => getComputedStyle(e).visibility)
      check('네 변 뒤(구역이 화면 안에 꽉 참): 바깥 자리 없음 = 이름표 숨김(ZL2 none)', v.at === 'none' && vis === 'hidden', { at: v.at, vis })
    } finally {
      await delBoard(h2)
    }
  })

  await step('주인이 아니면 손잡이·설정 없음', async () => {
    const b = await account('b')
    await patchZone(zoneA.id, { x: 320, y: 224, w: 480, h: 320 })
    await putMembers(zoneA.id, [{ userId: b.uid, level: 20 }])
    await mkZone(hash, { x: 960, y: 224, w: 240, h: 240 }, '안 보이는 구역')
    const v = await open({ state: b.state, who: 'layer-b' })
    await goBoard(v, hash)
    await v.locator(lab(zoneA.id)).waitFor()
    check('방문자는 자기 구역만', (await count(v, '[data-zone]')) === 1, await count(v, '[data-zone]'))
    check('방문자: 크기 손잡이 없음', (await count(v, '[data-zone-handle]')) === 0)
    check('방문자: 설정 버튼·🎯 단추 없음', (await count(v, '[data-zone-settings]')) === 0 && (await count(v, '[data-zone-focus]')) === 0)
    const n = await rectOf(v.locator(`${lab(zoneA.id)} [data-zone-name]`))
    await drag(v, { x: n.x + 20, y: n.y + n.h / 2 }, { x: n.x + 120, y: n.y + 80 })
    await sleep(800)
    check('방문자가 이름표를 끌어도 구역은 안 옮겨짐', same(pick(await zoneOf(hash, zoneA.id)), { x: 320, y: 224, w: 480, h: 320 }))
    await goBoard(v, hash, '100,0,0.6')
    await labelTwice(v, zoneA.id)
    const fv = await zoneView(v, zoneA.id)
    check('방문자도 이름표 두 번 = 구역 맞춤(HD2), 이름표는 평소 자리', zoneFit(fv.host, fv.z, fv.l, fv.s) && fv.at === 'home' && atHome(fv.z, fv.l), fv)
    await goBoard(v, hash)
    await press(v, { x: 150, y: 650 })
    await sleep(800)
    const rows = await menuRows(v)
    await v.mouse.up()
    check('방문자 바탕 메뉴: "전체 보기"만(그리기·설정 없음)', !!rowOf(rows, '전체 보기') && !rowOf(rows, '그리기') && !rowOf(rows, '구역 설정'), rows)
    await v.keyboard.press('Escape')
    await v.mouse.click(600, 450, { button: 'right' })
    await sleep(400)
    const rows2 = await menuRows(v)
    check('방문자: 구역 안 오른쪽 클릭에도 "구역 설정" 없음', rows2.length > 0 && !rowOf(rows2, '구역 설정') && !rowOf(rows2, '그리기'), rows2)
    await v.keyboard.press('Escape')
    await v.close()
    setFocus(page)
  })

  // ===== 폰 =====
  const hp = await newBoard('f5-layer-phone')
  hashes.push(hp)
  const tp = await open({ phone: true, state: (await account('a')).state, who: 'layer-phone' })
  await goBoard(tp, hp)
  const touch = await touchOf(tp)
  const phint = () => count(tp, '[data-zone-draw-hint]')
  const pzones = () => zonesOf(hp)
  const pclose = async () => {
    await tp.locator(`${DIALOG} [data-dialog-btn="close"]`).tap()
    await tp.locator(DIALOG).waitFor({ state: 'detached' })
  }
  const holdPick = async (at, label) => {
    await touch.start(at)
    await sleep(800)
    const rows = await menuRows(tp)
    const row = rowOf(rows, label)
    if (row) await touch.line(at, row, { steps: 8 })
    await sleep(150)
    await touch.end()
    await sleep(400)
    return rows
  }
  let pz

  await step('폰: 길게 눌러 메뉴·손가락으로 그리기', async () => {
    await touch.start({ x: 200, y: 300 })
    await sleep(800)
    const rows = await menuRows(tp)
    await look(tp, 'layer-phone-menu')
    check('폰: 바탕 길게 누름 = 메뉴, 화면 안', !!rowOf(rows, '공유 구역 그리기') && rows.every((r) => r.x > 0 && r.x < 390 && r.y > 0 && r.y < 844), rows)
    const row = rowOf(rows, '공유 구역 그리기')
    if (row) await touch.line({ x: 200, y: 300 }, row, { steps: 8 })
    await sleep(150)
    await touch.end()
    check('폰: 밀어 고름 = 그리기 모드', await waitFor(async () => (await phint()) === 1, 3000))
    await touch.swipe({ x: 40, y: 160 }, { x: 200, y: 300 })
    await sleep(700)
    check('폰: 200 미만 = 만들지 않음', (await pzones()).length === 0)
    if (!(await phint())) await holdPick({ x: 200, y: 700 }, '공유 구역 그리기')
    await touch.start({ x: 32, y: 160 })
    await touch.line({ x: 32, y: 160 }, { x: 352, y: 448 }, { steps: 12 })
    await sleep(150)
    check('폰: 그리는 동안 ok 표시', (await tp.locator('[data-zone-draw="ok"]').count()) === 1)
    await look(tp, 'layer-phone-drawing')
    await touch.end()
    const made = await until(pzones, (z) => z.length === 1)
    pz = made.v?.[0]
    check('폰: 손가락으로 그린 구역 생성', !!pz && same(pick(pz), { x: 32, y: 160, w: 320, h: 288 }), pz && pick(pz))
    await tp.locator(DIALOG).waitFor()
    await pclose()
    if (!(await phint())) await holdPick({ x: 200, y: 700 }, '공유 구역 그리기')
    check('전제(폰): 다시 그리기 모드', await waitFor(async () => (await phint()) === 1, 2000))
    // 새 구역 위 변 480 -> 이름표 띠 440~480이 앞 구역(아래 448)을 덮음. 시작점은 앞 구역 손잡이 범위 밖
    await touch.start({ x: 80, y: 480 })
    await touch.line({ x: 80, y: 480 }, { x: 304, y: 704 }, { steps: 10 })
    await sleep(150)
    const bad = (await tp.locator('[data-zone-draw="bad"]').count()) === 1
    await touch.end()
    await sleep(700)
    const pl = await pzones()
    check('폰: 이름표 띠가 겹치면 빨강·만들지 않음', bad && pl.length === 1 && same(pick(pl[0]), { x: 32, y: 160, w: 320, h: 288 }), { bad, zones: pl.map(pick) })
    if (await phint()) await tp.locator('[aria-label="그리기 취소"]').tap()
    check('폰: ✕ = 그리기 모드 끝', await waitFor(async () => (await phint()) === 0, 2000))
  })

  await step('폰: 이름표로 옮기기·손잡이·맞춤', async () => {
    const c = await mkCard(hp, 48, 192)
    await goBoard(tp, hp, '0,0,1', [c.id])
    check('폰: 이름표 = 이름·설정만(🎯·사람 수·단계 없음, 아무도 없으면 자리 없음)', (await count(tp, '[data-zone-focus]')) === 0 && (await count(tp, '[data-zone-present]')) === 0 && !(await text(tp, lab(pz.id))).includes('사람'), await text(tp, lab(pz.id)))
    const n = await rectOf(tp.locator(`${lab(pz.id)} [data-zone-name]`))
    const at = { x: n.x + 14, y: n.y + n.h / 2 }
    await touch.swipe(at, { x: at.x, y: at.y + 64 })
    const z = await until(() => zoneOf(hp, pz.id), (v) => v.y === 224)
    const k = await getCard(c.id)
    check('폰: 이름표를 손가락으로 끌면 구역과 위 카드가 같이', z.ok && z.v.x === 32 && k.x === 48 && k.y === 256, { z: z.v && pick(z.v), k: pick(k) })
    await waitFor(async () => same(await zoneRect(tp, pz.id), pick(z.v), 1), 3000)
    const br = await rectOf(tp.locator(handle(pz.id, 'br')))
    const h = { x: br.x + br.w / 2, y: br.y + br.h / 2 }
    await touch.swipe(h, { x: h.x - 32, y: h.y + 64 })
    const z2 = await until(() => zoneOf(hp, pz.id), (v) => v.w === 288 && v.h === 352)
    check('폰: 꼭짓점 손잡이를 손가락으로 = 크기', z2.ok, z2.v && pick(z2.v))
    await look(tp, 'layer-phone-zone')
    await camSet(tp, hp, '120,200,0.6')
    await labelTwice(tp, pz.id, { phone: true })
    const v = await zoneView(tp, pz.id)
    check('폰: 이름표를 손가락으로 두 번 = 구역 맞춤(다 들어가면 50% 가운데), 이름표는 평소 자리', zoneFit(v.host, v.z, v.l, v.s) && Math.abs(v.s - BZ) < 0.005 && v.at === 'home' && atHome(v.z, v.l), v)
  })

  // 이름표(위 변 바깥 탭)의 설정 버튼과 이름 자리를 누르면 그것이 받아야 함(크기 손잡이에 가리면 안 됨)
  await step('이름표 버튼이 크기 손잡이에 안 가림', async () => {
    const hl = await newBoard('f5-layer-label')
    hashes.push(hl)
    const z = await mkZone(hl, { x: 16, y: 240, w: 208, h: 256 }, '구역 1')
    await patchZone(z.id, { name: '구역 1' })
    for (const [dev, pg, widths] of [['PC', page, [208, 288, 320, 480, 640]], ['폰', tp, [208, 240, 288, 320, 352]]]) {
      for (const w of widths) {
        await patchZone(z.id, { w })
        await goBoard(pg, hl)
        await pg.locator(`${lab(z.id)} [data-zone-settings]`).waitFor()
        await waitFor(async () => Math.abs((await zoneRect(pg, z.id)).w - w) < 1, 3000)
        const bad = []
        for (const [name, sel] of [['이름', '[data-zone-name]'], ['설정', '[data-zone-settings]']]) {
          const h = await hitOf(pg, `${lab(z.id)} ${sel}`)
          if (!h.ok) bad.push(`${name} <- ${h.by}`)
        }
        check(`${dev} 구역 폭 ${w}: 이름표의 이름·설정 가운데를 그것이 받음`, bad.length === 0, bad.join(', '))
      }
    }
    await look(tp, 'layer-phone-label-352')
  })

  for (const h of hashes) await delBoard(h)
}
