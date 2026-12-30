// CT(카드 터치 손질) 시험 — vault REF-card-touch.md
// tag = NL1(이름표로 끌기, 배율 50% 아래) + NL3(이름표 오른쪽 위: 자리·긴 이름·닫기·상태 칩, 터미널 = 시험 worker) + NL4(이름표를 보이는 부분 오른쪽 위에, PC·폰 크기) · size = TR1(헤더 잡고 두 손가락 크기 조절) + TR2(잡은 쪽 고정: 가로 가운데보다 오른쪽을 잡으면 오른쪽 위 고정). 터치 = CDP Input.dispatchTouchEvent(PC 크기 + hasTouch)
// 누를 점 = 이름표의 잡는 곳([data-board-grip]), 이름표 바깥 상자 = [data-name-tag](닫기 [data-act="tag-close"] 포함)
// grab = TD1(터치 헤더 바로 끌기): 폴드 크기 창(880x1000, isMobile) + 손가락 넓이 + 시험 worker 터미널. 대조 = vite가 내주는 gesture.ts에서 고침만 끈 창(파일은 안 고침)
// 격리 환경 = f4-env(임시 DB + supervisor 5051 + vite 5062). 다른 f4·f5 시험과 동시에 돌리지 않음. 폰 키보드가 열린 상태는 headless로 못 봄
// 실행: node scripts/check/f6-cardtouch.mjs   환경변수: ONLY=tag,size,grab SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, allow, tapSelect, unexpectedErrors, watch } from './f4-lib.mjs'
import {
  A, OUT5, PC, PHONE, T, WEB_URL, account, camOf, cardRect, check, count, getCard, goBoard, info, item, look, menuRows, mkCard, mkZone, newBoard,
  patchCard, pick, putMembers, results, rowOf, same, setFocus, setGroup, settleCam, sleep, slotRect, step, until, waitFor, within,
  deviceNode, skip,
} from './f5-lib.mjs'
import { termText } from './f6-lib.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const GRID = 16
const BG = { x: 900, y: 700 } // 카드가 없는 바탕(메뉴를 여는 자리)

// ===== 창 =====
const CTXS = []
async function openT(state, who) {
  const ctx = await T.browser.newContext({ ...PC, hasTouch: true, locale: 'ko-KR', storageState: state })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), who)
  setFocus(page)
  return page
}
async function closeT() {
  setFocus(null)
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}

// ===== 손가락(CDP 터치): 점마다 id. 하나만 뗄 때 touchEnd에는 "떼는 점"을 담음(빈 목록 = 전부 뗌) =====
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page)
  const pts = new Map()
  // r = 손가락 넓이(없으면 CDP 기본 1)
  const pt = (id, p) => ({ id, x: p.x, y: p.y, ...(p.r && { radiusX: p.r, radiusY: p.r, force: 0.5 }) })
  const list = () => [...pts].map(([id, p]) => pt(id, p))
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const f = {
    at: (id) => ({ ...pts.get(id) }),
    async down(id, p) {
      pts.set(id, { x: p.x, y: p.y, r: p.r })
      await send('touchStart', list())
    },
    // d = 지금 자리에서 옮길 양
    async move(id, d, { steps = 8, ms = 30 } = {}) {
      const a = pts.get(id)
      for (let i = 1; i <= steps; i++) {
        pts.set(id, { x: a.x + (d.x * i) / steps, y: a.y + (d.y * i) / steps, r: a.r })
        await send('touchMove', list())
        await sleep(ms)
      }
    },
    // 초당 약 100px = 가속 없음
    slow: (id, d) => f.move(id, d, { steps: Math.max(1, Math.ceil(Math.hypot(d.x, d.y) / 4)), ms: 36 }),
    async up(id) {
      const p = pts.get(id)
      pts.delete(id)
      await send('touchEnd', pts.size ? [pt(id, p)] : [])
    },
    async cancel() {
      pts.clear()
      await send('touchCancel', [])
    },
    async reset() {
      if (!pts.size) return
      pts.clear()
      await send('touchEnd', [])
    },
    async tap(p) {
      await f.down(9, p)
      await sleep(40)
      await f.up(9)
    },
  }
  return f
}
// 응답을 기다리지 않고 이어 보냄(첫 탭 뒤 화면이 바빠도 둘째 누름이 300ms 안에 가게)
async function dblTapAt(page, p) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const one = [{ id: 1, x: p.x, y: p.y }]
  const sent = [send('touchStart', one), send('touchEnd', [])]
  await sleep(60)
  sent.push(send('touchStart', one), send('touchEnd', []))
  await Promise.all(sent)
  await sleep(300)
  return settleCam(page)
}
async function dblClickAt(page, p) {
  await page.mouse.move(p.x, p.y)
  const sent = [page.mouse.down(), page.mouse.up()]
  await sleep(40)
  sent.push(page.mouse.down(), page.mouse.up())
  await Promise.all(sent)
  await sleep(300)
  return settleCam(page)
}
async function mouseDrag(page, from, d) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(from.x + (d.x * i) / 12, from.y + (d.y * i) / 12)
    await sleep(25)
  }
  await sleep(300) // 멈춘 뒤 뗌 = 던지기 없음
  await page.mouse.up()
  await sleep(700)
}
async function touchDrag(f, from, d) {
  await f.down(1, from)
  await sleep(60)
  await f.move(1, d, { steps: 12, ms: 30 })
  await sleep(300)
  await f.up(1)
  await sleep(800)
}

// ===== 화면·요청 =====
// 카드를 바꾸는 요청(GET 아닌 것)
function reqLog(page) {
  const log = []
  page.on('request', (r) => {
    if (r.method() === 'GET' || !/\/api\/(cards|boards)\//.test(r.url()) || !/cards/.test(r.url())) return
    let body = null
    try {
      body = r.postDataJSON()
    } catch {}
    log.push({ m: r.method(), path: r.url().replace(WEB_URL, ''), body })
  })
  return log
}
const geo = (log) => log.filter((e) => e.body && ('x' in e.body || 'w' in e.body)).map((e) => e.body)
const keys = (o) => Object.keys(o).sort().join()
const box = async (page, sel) => {
  const b = await page.locator(sel).first().boundingBox()
  return b && { x: b.x, y: b.y, w: b.width, h: b.height }
}
const tagSel = (id) => `[data-board-grip="${id}"]`
const headSel = (id) => `${item(id)} [data-card-head]`
const nameSel = (id) => `[data-name-tag="${id}"]`
const xSel = (id) => `${nameSel(id)} [data-act="tag-close"]`
const chipSel = (id) => `${tagSel(id)} > span` // 터미널 상태 칩(아이콘 = svg, 이름 = p)
const headX = (id) => `${item(id)} [data-act="close"]`
const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
const near = (a, b, tol) => Math.abs(a - b) <= tol
const screenIs = (page, id, want, tol = 1.5) => waitFor(async () => same(await cardRect(page, id), want, tol), 5000)
// 이름표 아래쪽(머리 띠 밖) 점
const tagPoint = async (page, id, fx = 0.5, fy = 0.8) => {
  const t = await box(page, tagSel(id))
  return { x: t.x + t.w * fx, y: t.y + t.h * fy }
}
const topAt = (page, p) =>
  page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y)
    return {
      grip: e?.closest('[data-board-grip]')?.getAttribute('data-board-grip') ?? null,
      item: e?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null,
      under: document.elementsFromPoint(x, y).map((n) => n.closest('[data-board-item]')?.getAttribute('data-board-item')).filter(Boolean),
    }
  }, p)
// z·고름 표시가 바뀌었는지 보는 서명
const sig = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-board-item]')]
      .map((e) => `${e.getAttribute('data-board-item')}:${e.style.zIndex}:${[...e.children].filter((c) => getComputedStyle(c).pointerEvents === 'none' && getComputedStyle(c).borderStyle === 'solid').map((c) => c.style.cssText).join('|')}`)
      .sort()
      .join(' '),
  )
async function menuPick(page, label) {
  await page.mouse.click(BG.x, BG.y, { button: 'right' })
  await waitFor(async () => (await menuRows(page)).length > 0, 3000)
  const row = rowOf(await menuRows(page), label)
  if (!row) return false
  await page.mouse.move(row.x, row.y, { steps: 6 })
  await sleep(120)
  await page.mouse.click(row.x, row.y)
  await sleep(400)
  return true
}
// 탁자 좌표 rect로 되돌리고 화면(카메라 반영)이 따라올 때까지
async function resetCard(page, id, rect) {
  await patchCard(id, rect)
  const k = await camOf(page)
  const want = { x: rect.x * k.s + k.tx, y: rect.y * k.s + k.ty, w: rect.w * k.s, h: rect.h * k.s }
  if (!(await screenIs(page, id, want))) throw new Error(`카드 ${id}가 화면에서 ${JSON.stringify(want)}로 안 돌아옴: ${JSON.stringify(await cardRect(page, id))}`)
  await sleep(250)
}

// ===================================================================== tag
async function gTag() {
  const a = await account('a')
  const hash = await newBoard('f6ct-tag')
  const SZ = { w: 256, h: 176 }
  const cA = await mkCard(hash, 400, 400)
  const cB = await mkCard(hash, 448, 280) // A의 오른쪽 위를 덮음(z 위)
  const HC = { x: 1600, y: 400 }, HD = { x: 2400, y: 400 }
  const cC = await mkCard(hash, HC.x, HC.y)
  const cD = await mkCard(hash, HD.x, HD.y)
  const ids = [cA, cB, cC, cD].map((c) => c.id)
  const page = await openT(a.state, 'tag')
  const log = reqLog(page)
  const go = async (cam = '0,0,0.3') => {
    await goBoard(page, hash, cam, ids)
    await sleep(300)
  }
  await go()
  const f = await fingers(page)
  const geoOf = async (id) => pick(await getCard(id))
  const moved = (from, to, dx, dy, tol = GRID) => near(to.x - from.x, dx, tol) && near(to.y - from.y, dy, tol) && to.w === from.w && to.h === from.h

  await step('1 이름표 = 카드마다 하나, 머리 띠 밖 자리의 맨 위 = 이름표', async () => {
    const all = (await A().must('GET', `/boards/${hash}`)).cards
    check('30%: 이름표 수 = 카드 수', (await count(page, '[data-board-grip]')) === all.length, { tags: await count(page, '[data-board-grip]'), cards: all.length })
    for (const c of [cC, cD]) check(`  카드 ${c.id}의 이름표 하나`, (await count(page, tagSel(c.id))) === 1)
    const p = await tagPoint(page, cC.id), h = await box(page, headSel(cC.id))
    check('누를 점 = 머리 띠 아래(이름표만 있는 곳)', p.y > h.y + h.h, { p, headBottom: h.y + h.h })
    const t = await topAt(page, p)
    check('그 점의 맨 위 요소 = 그 카드의 이름표', t.grip === String(cC.id), t)
    await look(page, 'ct-tags')
  })

  await step('2 마우스로 이름표를 끎 = 끈 만큼(÷0.3) 옮겨짐', async () => {
    const was = await geoOf(cC.id)
    await mouseDrag(page, await tagPoint(page, cC.id), { x: 72, y: 48 })
    const now = await geoOf(cC.id)
    check('마우스 (72,48)px 끌기 = 카드 (+240,+160)', moved(was, now, 240, 160), { was, now })
    await resetCard(page, cC.id, { ...HC, ...SZ })
  })

  await step('2 터치로 이름표를 끎 = 끈 만큼 옮겨짐', async () => {
    const was = await geoOf(cC.id)
    await touchDrag(f, await tagPoint(page, cC.id), { x: 72, y: 48 })
    const now = await geoOf(cC.id)
    check('터치 (72,48)px 끌기 = 카드 (+240,+160)', moved(was, now, 240, 160), { was, now })
    await resetCard(page, cC.id, { ...HC, ...SZ })
  })

  await step('3 터치 탭 = 머리 띠 탭과 같음(맨 앞·고름, 자리 그대로)', async () => {
    await go()
    // D를 맨 앞으로(이름표 탭) -> C 이름표 탭 = C가 맨 앞
    await f.tap(await tagPoint(page, cD.id))
    await sleep(900)
    const z0 = { c: (await getCard(cC.id)).z, d: (await getCard(cD.id)).z }
    check('(준비) D가 C보다 앞', z0.d > z0.c, z0)
    log.length = 0
    const s0 = await sig(page)
    await f.tap(await tagPoint(page, cC.id))
    await sleep(900)
    const kc = await getCard(cC.id), kd = await getCard(cD.id)
    check('이름표 탭 = C가 맨 앞 z', kc.z > kd.z, { c: kc.z, d: kd.z })
    check('  다른 카드(D)의 z는 그대로', kd.z === z0.d, { d: [z0.d, kd.z] })
    check('  자리·크기 안 바뀜', same(pick(kc), { ...HC, ...SZ }) && same(pick(kd), { ...HD, ...SZ }) && geo(log).length === 0, { c: pick(kc), geo: geo(log) })
    check('  화면의 z·고름 표시가 바뀜', (await sig(page)) !== s0)
    const tagReq = log.map((e) => `${e.m} ${e.path.replace(/\d+/g, 'N')} ${e.body ? keys(e.body) : ''}`)
    // 머리 띠 탭(50% 이상, 이름표 없음)과 요청이 같은지
    await go('-700,0,0.6')
    await f.tap({ x: 2400 * 0.6 - 700 + 12, y: 400 * 0.6 + 5 }) // D 머리 띠(아이콘 쪽)
    await sleep(900)
    log.length = 0
    await f.tap({ x: 1600 * 0.6 - 700 + 12, y: 400 * 0.6 + 5 })
    await sleep(900)
    const headReq = log.map((e) => `${e.m} ${e.path.replace(/\d+/g, 'N')} ${e.body ? keys(e.body) : ''}`)
    check('이름표 탭의 서버 요청 = 머리 띠 탭의 서버 요청', JSON.stringify(tagReq) === JSON.stringify(headReq) && tagReq.length > 0, { tagReq, headReq })
  })

  await step('3 두 번 누름 = 머리 띠 두 번 누름(그 카드 기준 배율 50% 가운데)', async () => {
    const hostFit = async (k) => {
      const h = await box(page, '[data-board-host]'), b = await cardRect(page, cC.id)
      return { s: k.s, off: { x: b.x + b.w / 2 - (h.x + h.w / 2), y: b.y + b.h / 2 - (h.y + (h.h - 32) / 2) } }
    }
    const fitted = (v) => near(v.s, 0.5, 0.005) && Math.abs(v.off.x) <= 3 && Math.abs(v.off.y) <= 3
    // 기준 = 머리 띠 두 번(60%, 이름표 없음)
    await go('-700,0,0.6')
    const h = await box(page, headSel(cC.id)), t = await box(page, `${item(cC.id)} [data-card-title]`)
    const kHead = await dblClickAt(page, { x: Math.min(t.x + t.w + 8, h.x + h.w - 44), y: h.y + h.h / 2 })
    check('(기준) 머리 띠 두 번 = 50% 가운데', fitted(await hostFit(kHead)), await hostFit(kHead))
    for (const [how, fn] of [['터치', dblTapAt], ['마우스', dblClickAt]]) {
      await go()
      const k = await fn(page, await tagPoint(page, cC.id))
      const v = await hostFit(k)
      check(`${how}: 이름표 두 번 = 50% 가운데, 머리 띠 두 번과 같은 카메라`, fitted(v) && near(k.tx, kHead.tx, 2) && near(k.ty, kHead.ty, 2), { v, k, kHead })
      check(`  ${how}: 이름 고치기 칸이 안 뜸`, (await count(page, '[data-card-name]')) === 0)
    }
  })

  await step('4 위 카드에 덮인 이름표 자리를 끌면 이름표 주인이 움직임', async () => {
    for (const how of ['마우스', '터치']) {
      await patchCard(cA.id, { x: 400, y: 400, ...SZ })
      await patchCard(cB.id, { x: 448, y: 280, ...SZ })
      await patchCard(cB.id, { front: true }) // 앞 끌기로 A가 맨 앞에 와 있음
      await go()
      const t = await box(page, tagSel(cA.id))
      const p = { x: t.x + 20, y: t.y + 12 } // A의 머리 띠 아래 · B 카드 안
      const top = await topAt(page, p)
      const za = (await getCard(cA.id)).z, zb = (await getCard(cB.id)).z
      check(`(준비) ${how}: 그 점 = A의 이름표, 아래에 B 카드가 있고 B의 z가 더 높음`, top.grip === String(cA.id) && top.under.includes(String(cB.id)) && zb > za, { top, za, zb })
      const wa = await geoOf(cA.id), wb = await geoOf(cB.id)
      if (how === '마우스') await mouseDrag(page, p, { x: 72, y: 48 })
      else await touchDrag(f, p, { x: 72, y: 48 })
      const na = await geoOf(cA.id), nb = await geoOf(cB.id)
      check(`${how}: A가 움직임(+240,+160), B는 그대로`, moved(wa, na, 240, 160) && same(nb, wb), { wa, na, wb, nb })
    }
  })

  await step('6 50% 이상에는 이름표 없음', async () => {
    for (const s of [0.5, 0.51, 1]) {
      await go(`0,0,${s}`)
      check(`${s * 100}%: 이름표 0개`, (await count(page, '[data-board-grip]')) === 0 && (await count(page, '[data-name-tag]')) === 0, await count(page, '[data-board-grip]'))
    }
  })

  await step('6 이동 모드: 이름표를 끌면 화면이 옮겨지고 카드는 그대로', async () => {
    await patchCard(cC.id, { ...HC, ...SZ })
    await go()
    check('(준비) 메뉴로 이동 모드', (await menuPick(page, '이동 모드')) && (await count(page, '[data-cam-pill]')) === 1)
    for (const how of ['마우스', '터치']) {
      const p = await tagPoint(page, cC.id), was = await geoOf(cC.id), k0 = await settleCam(page)
      log.length = 0
      if (how === '마우스') await mouseDrag(page, p, { x: 72, y: 48 })
      else await touchDrag(f, p, { x: 72, y: 48 })
      const k = await settleCam(page)
      check(`${how}: 화면이 (72,48) 옮겨짐, 카드·요청 그대로`, near(k.tx - k0.tx, 72, 4) && near(k.ty - k0.ty, 48, 4) && near(k.s, k0.s, 0.001) && same(await geoOf(cC.id), was) && geo(log).length === 0, { d: [k.tx - k0.tx, k.ty - k0.ty], geo: geo(log) })
    }
    await page.keyboard.press('Escape')
    await sleep(300)
  })

  await step('6 선택 모드: 이름표 탭 = 고르기·풀기', async () => {
    await go()
    check('(준비) 메뉴로 선택 모드', (await menuPick(page, '선택 모드')) && (await count(page, '[data-sel-pill]')) === 1)
    const n = () => page.locator('[data-sel-pill] [data-sel-count]').getAttribute('data-sel-count').then(Number)
    await f.tap(await tagPoint(page, cC.id))
    await sleep(500)
    check('터치 탭 = 1장 고름', (await n()) === 1 && (await count(page, `${item(cC.id)}[data-board-picked]`)) >= 1, await n())
    await sleep(400)
    await f.tap(await tagPoint(page, cC.id))
    await sleep(500)
    check('다시 탭 = 풀림', (await n()) === 0, await n())
    const was = await geoOf(cC.id), k0 = await settleCam(page)
    await touchDrag(f, await tagPoint(page, cC.id), { x: 72, y: 48 })
    const now = await geoOf(cC.id), k = await settleCam(page)
    info(`선택 모드에서 이름표 끌기: 카드 ${JSON.stringify(was)} -> ${JSON.stringify(now)}, 카메라 이동 (${(k.tx - k0.tx).toFixed(0)},${(k.ty - k0.ty).toFixed(0)}), 고른 수 ${await n()}`)
    check('선택 모드 이름표 끌기 = 머리 띠 끌기(그 카드가 옮겨짐)', moved(was, now, 240, 160), { was, now })
    await page.keyboard.press('Escape')
    await sleep(300)
  })

  await step('5 방문자: 보기(10)는 이름표를 끌어도 안 움직임, 조작(20)은 제 구역에서 움직임', async () => {
    const b = await account('b'), c = await account('c')
    const vh = await newBoard('f6ct-tag-visit')
    const z = await mkZone(vh, { x: 256, y: 160, w: 640, h: 448 }, '방문 구역')
    await putMembers(z.id, [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }])
    const HOME = { x: 416, y: 288, ...SZ }
    const card = await mkCard(vh, HOME.x, HOME.y)
    for (const [who, acc, can] of [['보기', c, false], ['조작', b, true]]) {
      for (const how of ['마우스', '터치']) {
        await patchCard(card.id, HOME)
        const vp = await openT(acc.state, `tag-${who}`)
        const vlog = reqLog(vp)
        await goBoard(vp, vh, '0,0,0.3', [card.id])
        await sleep(400)
        const p = await tagPoint(vp, card.id)
        const top = await topAt(vp, p)
        if (how === '마우스') check(`${who} 방문자: 이름표가 있고 그 점의 맨 위`, top.grip === String(card.id), top)
        if (how === '마우스') {
          const n = { head: await count(vp, headX(card.id)), tag: await count(vp, xSel(card.id)) }
          check(`${who} 방문자: 이름표 X = 머리 띠 닫기(${can ? '있음' : '없음'})`, n.head === (can ? 1 : 0) && n.tag === n.head, n)
        }
        if (how === '마우스') await mouseDrag(vp, p, { x: 30, y: 15 })
        else await touchDrag(await fingers(vp), p, { x: 30, y: 15 })
        const now = pick(await getCard(card.id))
        if (can) check(`${who} 방문자 ${how}: 구역 안에서 움직임(+100,+50)`, moved(HOME, now, 100, 50), now)
        else check(`${who} 방문자 ${how}: 카드 안 움직임, 바꾸는 요청 없음`, same(now, HOME) && vlog.length === 0, { now, vlog })
        await vp.context().close()
        setFocus(page)
      }
    }
  })
  await closeT()
  await gNl3()
  await gNl4()
}

// ---------- 시험 worker·셸 터미널(NL3 항목과 grab이 같이 씀: worker는 환경마다 한 번만) ----------
let workerUp = false
async function ensureWorker(a) {
  if (workerUp) return
  await a.api.must('PATCH', `/admin/users/${a.uid}`, { workerLimit: 14 })
  await T.env.startWorker(a.api)
  workerUp = true
}
// 터미널 실행은 탭 id가 붙은 요청이라 열어 둔 창에서 보냄
async function startShells(a, hash, spots) {
  const devFolder = await deviceNode()
  const cwd = join(T.env.fx, 'grab')
  mkdirSync(cwd, { recursive: true })
  const rctx = await T.browser.newContext({ viewport: { width: 800, height: 600 }, storageState: a.state })
  CTXS.push(rctx)
  const runner = await rctx.newPage()
  await goBoard(runner, hash, '0,0,1')
  const sub = T.env.instKey.split('#')[1]
  const out = []
  for (const at of spots) {
    const ex = await runner.evaluate(async ({ path, body }) => {
      const r = await fetch('/api' + path, { method: 'POST', headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId'), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      return { s: r.status, b: await r.json().catch(() => null) }
    }, { path: `/workers/${encodeURIComponent('f4-chk')}/${encodeURIComponent(sub)}/exec`, body: { folderId: devFolder, cmd: '{WORKER_SHELL}', cwd, place: { hash, at } } })
    if (ex.s !== 200) throw new Error('터미널 실행 ' + ex.s + ' ' + JSON.stringify(ex.b).slice(0, 200))
    out.push({ id: ex.b.card.id, uid: ex.b.process.uid })
  }
  await rctx.close()
  return out
}

// ---------- NL3(이름표 오른쪽 위) ----------
const LONG = '아주긴카드이름시험'.repeat(7).slice(0, 60)
const innerText = (page, sel) => page.locator(sel).first().innerText({ timeout: 1500 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => null)
const dialogs = (page) => page.locator('[role=dialog]').count()
const dialogText = (page) => innerText(page, '[role=dialog]')
// 이름표 속 상자들(화면 좌표 + 잘림을 보는 scrollWidth·clientWidth)
const tagParts = (page, id) =>
  page.evaluate((id) => {
    const tag = document.querySelector(`[data-name-tag="${id}"]`)
    const grip = tag.querySelector('[data-board-grip]'), x = tag.querySelector('[data-act="tag-close"]')
    const r = (e) => {
      if (!e) return null
      const b = e.getBoundingClientRect()
      return { x: +b.x.toFixed(1), w: +b.width.toFixed(1), r: +b.right.toFixed(1), h: +b.height.toFixed(1), sw: e.scrollWidth, cw: e.clientWidth }
    }
    const name = grip.querySelector(':scope > p')
    const hitX = x && (() => {
      const b = x.getBoundingClientRect()
      return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest(`[data-name-tag="${id}"] [data-act="tag-close"]`)
    })()
    return { tag: r(tag), grip: r(grip), name: r(name), chip: r(grip.querySelector(':scope > span')), x: r(x), hitX, ellipsis: name && getComputedStyle(name).textOverflow }
  }, id)
// 서버를 바꾸는 요청(카드·process)
const actLog = (page) => {
  const log = []
  page.on('request', (r) => {
    if (r.method() !== 'GET' && /\/api\/.*(cards|process)/.test(r.url())) log.push(`${r.method()} ${r.url().replace(WEB_URL, '')}`)
  })
  return log
}
const isGone = async (page, id) => (await A().call('GET', `/cards/${id}`)).status === 404 && (await count(page, item(id))) === 0 && (await count(page, nameSel(id))) === 0
const allowGone = (id) => allow(new RegExp(`status of 404 .*/api/cards/${id}($|[/?])`))

async function gNl3() {
  const a = await account('a')
  await ensureWorker(a)
  const hash = await newBoard('f6ct-nl3')
  const [sh] = await startShells(a, hash, [{ x: 96, y: 400 }])
  const term = { name: '터미널', ...sh, closable: true, rect: { x: 96, y: 400, w: 720, h: 448 } }
  const fold = { name: '폴더', closable: true, rect: { x: 960, y: 400, w: 480, h: 416 } }
  const dev = { name: '장비 등록', closable: true, rect: { x: 1600, y: 400, w: 480, h: 432 } }
  const root = { name: '모아 보기', closable: false, rect: { x: 2240, y: 400, w: 416, h: 480 } }
  fold.id = (await mkCard(hash, fold.rect.x, fold.rect.y, fold.rect.w, fold.rect.h)).id
  dev.id = (await devCard(hash, dev.rect)).id
  root.id = (await A().must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root').id
  const cards = [term, fold, dev, root]
  const place = async () => {
    for (const c of cards) await patchCard(c.id, c.rect)
  }
  await place()

  const page = await openT(a.state, 'nl3')
  const log = actLog(page)
  const f = await fingers(page)
  const go = async (cam = '0,0,0.3', ids = cards.map((c) => c.id)) => {
    await goBoard(page, hash, cam, ids)
    await sleep(500)
  }
  // 그 카드를 100%로 화면 안에
  const near100 = async (c) => {
    await go(`${100 - c.rect.x},${100 - c.rect.y},1`, [c.id])
    await page.waitForSelector(headSel(c.id))
  }
  const termReady = async (c) => {
    await page.waitForSelector(`${item(c.id)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => ((await termText(page, c.uid)) ?? '').includes('f4$'), 12000)
  }
  const typeIn = async (c, line) => {
    await near100(c)
    await termReady(c)
    await page.evaluate((u) => window.__term.handleOf(u).term.focus(), c.uid)
    await page.keyboard.type(line)
    await page.keyboard.press('Enter')
    await sleep(300)
    await page.evaluate(() => document.activeElement?.blur())
  }
  const chip = (c) => innerText(page, chipSel(c.id))
  const headPill = (c) => innerText(page, `${item(c.id)} [data-term-pill]`)
  const chipIs = async (c, want, ms = 10000) => (await waitFor(async () => (await chip(c)) === want, ms)) && (await headPill(c)) === want

  await step('7 NL3 자리: 이름표 = 카드 오른쪽 위, 폭 <= 카드, 높이 26, 닫기 = 오른쪽 끝, 모아 보기 = X 없음', async () => {
    for (const s of [0.3, 0.49, 0.2]) {
      await go(`0,0,${s}`)
      check(`${s * 100}%: 이름표 수 = 카드 수`, (await count(page, '[data-name-tag]')) === cards.length && (await count(page, '[data-board-grip]')) === cards.length, await count(page, '[data-name-tag]'))
      for (const c of cards) {
        const card = await box(page, item(c.id)), tag = await box(page, nameSel(c.id)), hb = await box(page, '[data-board-host]')
        const right = Math.min(card.x + card.w, hb.x + hb.w) // NL4: 오른쪽이 화면 밖이면 화면 끝
        check(`${s * 100}% ${c.name}: 오른쪽 = 보이는 부분 오른쪽, 위 = 카드(±1.5), 폭 <= 보이는 폭, 높이 26`, near(tag.x + tag.w, right, 1.5) && near(tag.y, card.y, 1.5) && tag.w <= right - card.x + 0.5 && near(tag.h, 26, 0.5), { card, tag })
        const n = { head: await count(page, headX(c.id)), tag: await count(page, xSel(c.id)) }
        check(`  ${s * 100}% ${c.name}: 닫기 단추 = ${c.closable ? '있음' : '없음'}(머리 띠와 같음)`, n.head === (c.closable ? 1 : 0) && n.tag === n.head, n)
        if (!n.tag) continue
        const x = await box(page, xSel(c.id)), g = await box(page, tagSel(c.id))
        check(`  ${s * 100}% ${c.name}: 닫기 = 이름표 오른쪽 끝, 잡는 곳 바깥`, near(x.x + x.w, tag.x + tag.w, 1.5) && x.w >= 29.5 && g.x + g.w <= x.x + 0.5, { x, tag, g })
      }
    }
    await go()
    await look(page, 'ct-nl3')
  })

  await step('5 NL3 상태 칩: 터미널만, 실행 중 = RUN(머리 띠 칩과 같음) · 다른 카드 = 이름만', async () => {
    await go()
    check('터미널 이름표 칩 = RUN', await chipIs(term, 'RUN'), { tag: await chip(term), head: await headPill(term) })
    for (const c of [fold, dev, root]) {
      const t = await innerText(page, tagSel(c.id)), name = await innerText(page, `${tagSel(c.id)} > p`)
      check(`${c.name}: 칩 없음, 잡는 곳 글자 = 이름`, (await count(page, chipSel(c.id))) === 0 && !!name && t === name, { t, name })
    }
  })

  await step('8 NL3 긴 이름(60자): 폭 <= 카드, 닫기·상태 칩이 이름표 안에 다 보임, 이름은 …', async () => {
    for (const c of cards) await A().must('PUT', `/cards/${c.id}/name`, { name: LONG })
    for (const s of [0.3, 0.2, 0.49]) {
      await go(`0,0,${s}`)
      await waitFor(async () => (await innerText(page, `${tagSel(term.id)} > p`)) === LONG, 5000)
      for (const c of cards) {
        const card = await box(page, item(c.id)), v = await tagParts(page, c.id)
        const name = `${s * 100}% ${c.name}`
        check(`${name}: 이름표 폭 <= 카드 폭`, v.tag.w <= card.w + 0.5, { card, v })
        check(`  ${name}: 이름이 …로 잘림`, v.ellipsis === 'ellipsis' && v.name.sw > v.name.cw, v.name)
        if (c.closable) check(`  ${name}: 닫기 단추가 이름표 안(눌림)`, v.x.x >= v.tag.x - 0.5 && v.x.r <= v.tag.r + 0.5 && v.x.w >= 29.5 && v.hitX, v)
        if (c === term) check(`  ${name}: 상태 칩이 안 잘리고 닫기에 안 가림`, !!v.chip && v.chip.x >= v.tag.x - 0.5 && v.chip.r <= v.x.x + 0.5 && v.chip.sw <= v.chip.cw + 1, v)
      }
      if (s === 0.3) await look(page, 'ct-nl3-long')
    }
    for (const c of cards) await A().must('PUT', `/cards/${c.id}/name`, { name: '' })
  })

  await step('(측정) 최소 크기 카드에서 이름표 속 칩·닫기', async () => {
    const min = [[term, { w: 320, h: 208 }], [fold, { w: 240, h: 160 }], [dev, { w: 368, h: 288 }]]
    for (const [c, sz] of min) await patchCard(c.id, { ...c.rect, ...sz })
    for (const s of [0.49, 0.3, 0.2]) {
      await go(`0,0,${s}`)
      for (const [c] of min) {
        const card = await box(page, item(c.id)), v = await tagParts(page, c.id)
        check(`${s * 100}% 최소 ${c.name}: 이름표 폭 <= 카드 폭`, v.tag.w <= card.w + 0.5, { card, v })
        const over = v.chip ? +(v.chip.r - v.x.x).toFixed(1) : null
        info(`최소 ${c.name} ${s * 100}%: 카드 폭 ${card.w.toFixed(0)}px · 닫기 보임 ${v.x.r <= v.tag.r + 0.5 && v.x.x >= v.tag.x - 0.5} · 닫기 눌림 ${v.hitX}${v.chip ? ` · 칩이 닫기에 가린 폭 ${Math.max(0, over)}px / 칩 ${v.chip.w}px` : ''} · 이름 폭 ${v.name.w}px`)
      }
      if (s === 0.3) await look(page, 'ct-nl3-min')
    }
    await place()
  })

  await step('9c NL3 닫기 단추를 누르고 끌기 = 카드 그대로, 닫히지 않음, 확인 창 없음', async () => {
    for (const c of [dev, fold, term]) {
      for (const how of ['마우스', '터치']) {
        await go()
        const was = pick(await getCard(c.id)), k0 = await settleCam(page)
        const p = mid(await box(page, xSel(c.id)))
        log.length = 0
        if (how === '마우스') await mouseDrag(page, p, { x: -60, y: 60 })
        else await touchDrag(f, p, { x: -60, y: 60 })
        const k = await settleCam(page)
        const now = pick(await getCard(c.id))
        check(`${how} ${c.name}: 카드 그대로·안 닫힘·확인 창 없음·요청 없음`, same(now, was) && (await count(page, item(c.id))) === 1 && (await dialogs(page)) === 0 && log.length === 0, { was, now, log, dialogs: await dialogs(page) })
        info(`닫기 단추 ${how} 끌기(${c.name}): 카메라 이동 (${(k.tx - k0.tx).toFixed(0)},${(k.ty - k0.ty).toFixed(0)})`)
      }
    }
  })

  await step('9b NL3 실행 중 터미널의 X = 머리 띠 X와 같은 종료 확인 창, 취소하면 그대로', async () => {
    await near100(term)
    await termReady(term)
    await page.click(headX(term.id))
    await page.waitForSelector('[data-act="ask-cancel"]', { timeout: 4000 })
    const ref = await dialogText(page)
    await page.click('[data-act="ask-cancel"]')
    await waitFor(async () => (await dialogs(page)) === 0, 4000)
    check('(기준) 머리 띠 X = 종료 확인 창', /이 터미널을 종료할까요/.test(ref ?? ''), ref)
    for (const how of ['터치', '마우스']) {
      await go()
      const was = pick(await getCard(term.id))
      const p = mid(await box(page, xSel(term.id)))
      log.length = 0
      if (how === '터치') await f.tap(p)
      else await page.mouse.click(p.x, p.y)
      await waitFor(async () => (await dialogs(page)) === 1, 4000)
      const got = await dialogText(page)
      check(`${how}: 이름표 X = 같은 확인 창(글자·단추 같음)`, got === ref, { got, ref })
      await page.click('[data-act="ask-cancel"]')
      await waitFor(async () => (await dialogs(page)) === 0, 4000)
      await sleep(500)
      check(`  ${how} 취소: 카드 그대로·RUN·닫기/종료 요청 없음`, same(pick(await getCard(term.id)), was) && (await count(page, item(term.id))) === 1 && (await chipIs(term, 'RUN', 2000)) && !log.some((l) => /DELETE|kill/i.test(l)), { log, chip: await chip(term) })
    }
  })

  // ---- 폰 창: 손가락 넓이가 있는 누름(브라우저가 대상을 가까운 단추로 옮기는 조건) ----
  const fold880 = async () => {
    await place()
    const { page: fp } = await openFold(a.state, 'nl3-fold')
    await fp.addInitScript(() => {
      window.__hit = []
      window.addEventListener('click', (e) => {
        const t = e.target instanceof Element ? e.target : null
        const tag = t?.closest('[data-name-tag]')
        window.__hit.push(tag ? (t.closest('[data-act="tag-close"]') ? `tag-x:${tag.getAttribute('data-name-tag')}` : 'tag') : `card:${t?.closest('[data-act]')?.getAttribute('data-act') ?? t?.tagName.toLowerCase()}`)
      }, true)
    })
    await goBoard(fp, hash, '0,0,0.3', cards.map((c) => c.id))
    await sleep(1200)
    return { fp, fg: await fingers(fp) }
  }

  await step('(추가) 폰 창 30%: 이름 부분을 손가락 넓이로 탭 = 닫기·다른 단추가 안 눌림', async () => {
    const { fp, fg } = await fold880()
    for (const c of [dev, fold, term]) {
      const bad = [], seen = { n: 0, shifted: 0, clicks: {} }
      for (const r of [1, 14, 26]) {
        for (const fx of [0.1, 0.5, 0.92]) {
          for (const fy of [0.5, 0.85]) {
            const g = await box(fp, tagSel(c.id))
            if (!g) break
            const p = { x: g.x + g.w * fx, y: g.y + g.h * fy, r }
            await fp.evaluate(() => (window.__hit.length = 0, window.__td.length = 0))
            await fg.down(1, p)
            await sleep(60)
            await fg.up(1)
            await sleep(650) // 두 번 누름이 되지 않게
            const got = await fp.evaluate(() => ({ hit: window.__hit.slice(), down: window.__td.find((e) => e.k === 'down') }))
            const alive = (await A().call('GET', `/cards/${c.id}`)).status === 200 && (await count(fp, item(c.id))) === 1
            const open = await dialogs(fp)
            seen.n++
            if (got.down?.shifted) seen.shifted++
            for (const h of got.hit) seen.clicks[h] = (seen.clicks[h] ?? 0) + 1
            if (!alive || open || got.hit.some((h) => h !== 'tag')) bad.push({ r, fx, fy, hit: got.hit, down: got.down?.target?.split(' < ')[0], alive, dialog: open })
            if (open) {
              await fp.click('[data-act="ask-cancel"]').catch(() => fp.keyboard.press('Escape'))
              await sleep(400)
            }
            if (!alive) break
            await fp.evaluate(() => document.activeElement?.blur())
          }
        }
      }
      check(`${c.name}: 이름 부분 탭 ${seen.n}번 = 닫기·카드 단추에 click이 안 감, 카드 그대로`, seen.n === 18 && bad.length === 0, { n: seen.n, bad: bad.slice(0, 4) })
      info(`${c.name} 이름 부분 탭: ${seen.n}번 · 대상이 옮겨진 누름 ${seen.shifted} · click ${JSON.stringify(seen.clicks)} · 문제 ${bad.length}`)
    }
  })

  await step('(추가) 폰 창 30%: 이름표를 손가락 넓이로 누르자마자 끌기 = 카드 이동 · X에서 시작하면 그대로', async () => {
    const { fp, fg } = await fold880()
    for (const c of [term, dev, fold]) {
      for (const [fx, r] of [[0.5, 14], [0.92, 26]]) {
        await resetCard(fp, c.id, c.rect)
        const g = await box(fp, tagSel(c.id))
        await take(fp)
        await fg.down(1, { x: g.x + g.w * fx, y: g.y + g.h * 0.7, r })
        await fg.move(1, { x: 0, y: 90 }, { steps: 9, ms: 16 })
        await sleep(300)
        const ev = await take(fp)
        await fg.up(1)
        await sleep(800)
        const now = pick(await getCard(c.id))
        check(`${c.name} 잡는 곳(${fx}, r${r}): pointercancel 없음, 아래로 +300, 크기 그대로`, !ev.some((e) => e.k === 'pointercancel') && near(now.x, c.rect.x, GRID) && near(now.y, c.rect.y + 300, GRID) && now.w === c.rect.w && now.h === c.rect.h, { now, ev })
      }
      await resetCard(fp, c.id, c.rect)
      const x = mid(await box(fp, xSel(c.id)))
      await fg.down(1, { ...x, r: 14 })
      await fg.move(1, { x: -40, y: 90 }, { steps: 9, ms: 16 })
      await sleep(300)
      await fg.up(1)
      await sleep(800)
      check(`${c.name} X에서 시작해 끌기(r14): 카드 그대로·안 닫힘·확인 창 없음`, same(pick(await getCard(c.id)), c.rect) && (await count(fp, item(c.id))) === 1 && (await dialogs(fp)) === 0, pick(await getCard(c.id)))
    }
  })

  await step('9e NL3 방문자의 터미널·폴더: 이름표 X = 머리 띠 닫기(보기·조작)', async () => {
    const b = await account('b'), c = await account('c')
    const vh = await newBoard('f6ct-nl3-visit')
    const z = await mkZone(vh, { x: 64, y: 64, w: 1440, h: 640 }, '방문 구역')
    await putMembers(z.id, [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }])
    const [vt] = await startShells(a, vh, [{ x: 96, y: 96 }])
    await patchCard(vt.id, { x: 96, y: 96, w: 720, h: 448 })
    const vf = (await mkCard(vh, 960, 96, 480, 416)).id
    for (const [who, acc, folderX] of [['보기', c, 0], ['조작', b, 1]]) {
      const vp = await openT(acc.state, `nl3-${who}`)
      await goBoard(vp, vh, '0,0,0.3', [vf])
      await sleep(1500)
      for (const [name, cid] of [['폴더', vf], ['터미널', vt.id]]) {
        if (!(await count(vp, item(cid)))) {
          info(`${who} 방문자에게 ${name} 카드가 안 보임`)
          continue
        }
        const n = { head: await count(vp, headX(cid)), tag: await count(vp, xSel(cid)), chip: await innerText(vp, `${nameSel(cid)} [data-board-grip] > span`), pill: await innerText(vp, `${item(cid)} [data-term-pill]`) }
        check(`${who} 방문자 ${name}: 이름표 X 수 = 머리 띠 닫기 수`, n.head === n.tag, n)
        if (name === '폴더') check(`  ${who} 방문자 폴더: X ${folderX}개`, n.tag === folderX, n)
        else check(`  ${who} 방문자 터미널: 칩 = 머리 띠 칩`, n.chip === n.pill, n)
        info(`${who} 방문자 ${name}: 머리 띠 닫기 ${n.head} · 이름표 X ${n.tag} · 칩 ${n.chip}`)
      }
      await vp.context().close()
      setFocus(page)
    }
  })

  await step('9a NL3 X 탭: 장비 등록·폴더 = 확인 창 없이 바로 닫힘(서버에서도 지워짐)', async () => {
    await place()
    for (const [name, how, make] of [
      ['장비 등록', '터치', () => devCard(hash, { x: 96, y: 1100, w: 480, h: 432 })],
      ['장비 등록', '마우스', () => devCard(hash, { x: 720, y: 1100, w: 480, h: 432 })],
      ['폴더', '터치', () => mkCard(hash, 1344, 1100, 480, 416)],
      ['폴더', '마우스', () => mkCard(hash, 1968, 1100, 480, 416)],
    ]) {
      const c = await make()
      await go('0,0,0.3', [c.id])
      const p = mid(await box(page, xSel(c.id)))
      allowGone(c.id)
      if (how === '터치') await f.tap(p)
      else await page.mouse.click(p.x, p.y)
      await sleep(1200)
      check(`${name} ${how}: 바로 닫힘, 확인 창 없음`, (await dialogs(page)) === 0 && (await isGone(page, c.id)), { dialogs: await dialogs(page), dom: await count(page, item(c.id)), api: (await A().call('GET', `/cards/${c.id}`)).status })
    }
    check('다른 카드는 그대로', (await count(page, item(dev.id))) === 1 && (await count(page, item(fold.id))) === 1)
  })

  await step('9f T-NL3a 이동·선택 모드·간이 이동·Alt 누른 동안: 이름표 X 없음, 끄면 다시 보임', async () => {
    await place()
    const closables = [term, fold, dev]
    await go()
    const xAt = mid(await box(page, xSel(dev.id))) // 모드를 켜기 전 X 자리
    const shown = async () => {
      const out = []
      for (const c of closables) out.push({ name: c.name, x: await count(page, xSel(c.id)), tag: await count(page, nameSel(c.id)), grip: await count(page, tagSel(c.id)), text: await innerText(page, `${tagSel(c.id)} > p`), chip: await count(page, chipSel(c.id)) })
      return out
    }
    const hidden = async (name) => {
      const v = await shown()
      check(`${name}: 이름표 X 없음(터미널·폴더·장비 등록)`, v.every((o) => o.x === 0), v)
      check(`  ${name}: 이름표·이름·상태 칩은 그대로`, v.every((o) => o.tag === 1 && o.grip === 1 && !!o.text) && v[0].chip === 1, v)
      for (const c of closables) {
        const card = await box(page, item(c.id)), tag = await box(page, nameSel(c.id))
        check(`  ${name} ${c.name}: 자리 = 카드 오른쪽 위, 높이 26`, near(tag.x + tag.w, card.x + card.w, 1.5) && near(tag.y, card.y, 1.5) && near(tag.h, 26, 0.5), { card, tag })
      }
    }
    const pressOldX = async (name) => {
      log.length = 0
      await page.mouse.click(xAt.x, xAt.y)
      await sleep(700)
      await f.tap(xAt)
      await sleep(900)
      await untouched(name)
    }
    const untouched = async (name) => {
      const api = (await A().call('GET', `/cards/${dev.id}`)).status
      check(`  ${name}: X가 있던 자리를 눌러도 안 닫힘·확인 창 없음·닫기 요청 없음`, (await count(page, item(dev.id))) === 1 && api === 200 && (await dialogs(page)) === 0 && !log.some((l) => /DELETE|kill/i.test(l)), { api, log })
    }
    const back = async (name) => {
      await sleep(500)
      const v = await shown()
      check(`  ${name}를 끄면 X가 다시 보임`, v.every((o) => o.x === 1), v)
    }
    for (const [name, pill] of [['이동 모드', '[data-cam-pill]'], ['선택 모드', '[data-sel-pill]']]) {
      await go()
      check(`(준비) 메뉴로 ${name}`, (await menuPick(page, name)) && (await count(page, pill)) === 1)
      await hidden(name)
      await pressOldX(name)
      await page.keyboard.press('Escape')
      await back(name)
    }
    await go()
    const btn = mid(await box(page, '[data-cam-toggle]'))
    await page.mouse.move(btn.x, btn.y)
    await page.mouse.down()
    await sleep(650)
    await page.mouse.up()
    check('(준비) [이동] 길게 = 간이 이동', await waitFor(async () => (await count(page, '[data-quick-pill]')) === 1, 3000))
    await hidden('간이 이동')
    await pressOldX('간이 이동')
    await page.click('[data-quick-end]')
    await back('간이 이동')
    // Alt 누른 동안: Alt + 마우스 누름 = 누르는 동안만 이동(모드 전환 없음)
    await go()
    log.length = 0
    await page.mouse.move(xAt.x, xAt.y)
    await page.keyboard.down('Alt')
    await sleep(100)
    await page.mouse.down()
    await sleep(60)
    await page.mouse.up()
    await sleep(1000)
    await hidden('Alt 누른 동안')
    await page.mouse.click(xAt.x, xAt.y)
    await sleep(700)
    await untouched('Alt 누른 동안')
    await page.keyboard.up('Alt')
    await back('Alt')
    check('  Alt를 뗀 뒤 이동 모드로 바뀌지 않음', (await count(page, '[data-cam-pill]')) === 0 && (await count(page, '[data-quick-pill]')) === 0)
  })

  await step('5 NL3 상태 칩이 바뀜: exit = DONE · exit 3 = FAIL, 끝난 터미널의 X = 바로 닫힘', async () => {
    const [t1, t2] = await startShells(a, hash, [{ x: 96, y: 1100 }, { x: 960, y: 1100 }])
    t1.rect = { x: 96, y: 1100, w: 720, h: 448 }
    t2.rect = { x: 960, y: 1100, w: 720, h: 448 }
    for (const c of [t1, t2]) await patchCard(c.id, c.rect)
    await go('0,0,0.3', [t1.id, t2.id])
    check('(준비) 두 터미널 칩 = RUN', (await chipIs(t1, 'RUN')) && (await chipIs(t2, 'RUN')), [await chip(t1), await chip(t2)])
    await typeIn(t1, 'exit')
    await typeIn(t2, 'exit 3')
    await go('0,0,0.3', [t1.id, t2.id])
    check('exit -> 이름표 칩 DONE(머리 띠와 같음)', await chipIs(t1, 'DONE'), { tag: await chip(t1), head: await headPill(t1) })
    check('exit 3 -> 이름표 칩 FAIL(머리 띠와 같음)', await chipIs(t2, 'FAIL'), { tag: await chip(t2), head: await headPill(t2) })
    await look(page, 'ct-nl3-done')
    for (const c of [t1, t2]) allowGone(c.id)
    // 기준: 끝난 터미널의 머리 띠 X
    await near100(t2)
    await page.click(headX(t2.id))
    await sleep(1500)
    const ref = { dialog: await dialogs(page), api: (await A().call('GET', `/cards/${t2.id}`)).status, dom: await count(page, item(t2.id)) }
    await go('0,0,0.3', [t1.id])
    await f.tap(mid(await box(page, xSel(t1.id))))
    await sleep(1500)
    const got = { dialog: await dialogs(page), api: (await A().call('GET', `/cards/${t1.id}`)).status, dom: await count(page, item(t1.id)) }
    check('끝난 터미널: 이름표 X = 확인 창 없이 닫힘(머리 띠 X와 같음)', got.dialog === 0 && got.dom === 0 && ref.dialog === 0 && ref.dom === 0 && got.api === ref.api, { got, ref })
  })

  await step('5·9b NL3 종료 -> 종료 중 -> 강제 종료: 이름표 칩·X가 머리 띠와 같음', async () => {
    await place()
    // 종료 요청 신호를 무시하는 셸
    await typeIn(term, "trap '' HUP INT TERM QUIT; echo trapped")
    await go()
    check('(준비) 칩 = RUN', await chipIs(term, 'RUN'), await chip(term))
    await f.tap(mid(await box(page, xSel(term.id))))
    await page.waitForSelector('[data-act="ask-ok"]', { timeout: 4000 })
    await page.click('[data-act="ask-ok"]')
    await waitFor(async () => (await dialogs(page)) === 0, 4000) // 닫히는 중인 창에 다음 탭이 먹히지 않게
    const stopping = await chipIs(term, '종료 중', 5000)
    info(`종료 요청 뒤 칩: 이름표 ${await chip(term)} · 머리 띠 ${await headPill(term)}`)
    if (!stopping) {
      // 종료 요청에 바로 내려간 경우: 끝 상태 글자가 머리 띠와 같은지만
      check('종료 뒤 이름표 칩 = 머리 띠 칩(RUN 아님)', (await chip(term)) === (await headPill(term)) && (await chip(term)) !== 'RUN', [await chip(term), await headPill(term)])
      return skip('강제 종료 확인 창', '셸이 종료 요청에 바로 내려감')
    }
    check('종료 중 = 이름표 칩과 머리 띠 칩이 같음', stopping)
    await f.tap(mid(await box(page, xSel(term.id))))
    await page.waitForSelector('[data-act="ask-ok"]', { timeout: 4000 })
    const force = await dialogText(page)
    check('종료 중의 이름표 X = 강제 종료 확인 창(단추 셋)', /아직 실행 중/.test(force ?? '') && (await count(page, '[data-act="ask-close"]')) === 1, force)
    await page.click('[data-act="ask-ok"]')
    await waitFor(async () => !['RUN', '종료 중'].includes(await chip(term)), 12000)
    check('강제 종료 뒤 칩이 끝 상태로 바뀜(머리 띠와 같음)', !['RUN', '종료 중', null].includes(await chip(term)) && (await chip(term)) === (await headPill(term)), [await chip(term), await headPill(term)])
    info(`강제 종료 뒤 칩 = ${await chip(term)}`)
  })
  await closeT()
}

// ---------- NL4(이름표를 보이는 부분 오른쪽 위에) ----------
const NS = 0.3
const NHOME = { x: 1600, y: 1600, w: 480, h: 432 } // 30%에서 화면 144 x 129.6
const NTALL = { x: 1600, y: 1600, w: 480, h: 900 } // 30%에서 높이 270
// 카드 왼쪽 위가 화면 (X, Y)에 오는 카메라
const camAt = (X, Y, r = NHOME, s = NS) => `${(X - r.x * s).toFixed(1)},${(Y - r.y * s).toFixed(1)},${s}`
// 화면 자리별 기대값(c = 카드 화면 사각형, right = 이름표 오른쪽, top = 위, max = 폭 상한). off = 화면 밖
const nl4Cases = (W, H) => [
  ['다 보임', 100, 200, (c) => ({ right: c.x + c.w, top: c.y, max: c.w })],
  ['오른쪽 잘림', W - 100, 200, (c) => ({ right: W, top: c.y, max: 100 })],
  ['위 잘림', 100, -50, (c) => ({ right: c.x + c.w, top: 0, max: c.w })],
  ['오른쪽·위 잘림', W - 100, -50, () => ({ right: W, top: 0, max: 100 })],
  ['왼쪽 잘림', -60, 200, (c) => ({ right: c.x + c.w, top: c.y, max: 84 })],
  ['왼쪽·위 잘림', -60, -50, (c) => ({ right: c.x + c.w, top: 0, max: 84 })],
  ['아래가 잘림', 100, H - 120, (c) => ({ right: c.x + c.w, top: c.y, max: c.w })],
  ['아래만 10px 보임', 100, -119.6, (c) => ({ right: c.x + c.w, top: c.y + c.h - 26, max: c.w })],
  ['오른쪽 보이는 폭 20', W - 20, 200, (c) => ({ right: c.x + 64, top: c.y, max: 64 })],
  ['왼쪽 보이는 폭 20', -124, 200, (c) => ({ right: c.x + c.w, top: c.y, max: 64 })],
  ['다 화면 밖(오른쪽)', W + 20, 200, () => ({ off: (t) => t.x >= W - 0.5 })],
  ['다 화면 밖(왼쪽)', -200, 200, () => ({ off: (t) => t.x + t.w <= 0.5 })],
  ['다 화면 밖(위)', 100, -200, () => ({ off: (t) => t.y + t.h <= 0.5 })],
]
const coverAt = (page, p) =>
  page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y)
    if (!e) return 'none'
    const hit = e.closest('[data-board-grip], [data-act], [data-board-ui], button, header')
    return `${e.tagName.toLowerCase()}${hit ? ` < ${hit.tagName.toLowerCase()} ${[...hit.attributes].filter((a) => a.name.startsWith('data-') || a.name === 'aria-label' || a.name === 'title').map((a) => `${a.name}=${a.value}`).join(' ')}` : ''}`
  }, p)
// 이름표의 화면 안 잡는 곳 가운데
const visibleGrip = async (page, id, W, H) => {
  const g = await box(page, tagSel(id))
  return { x: (Math.max(g.x, 0) + Math.min(g.x + g.w, W)) / 2, y: (Math.max(g.y, 0) + Math.min(g.y + g.h, H)) / 2 }
}
async function nl4Static(page, hash, id, who, long) {
  await goBoard(page, hash, camAt(100, 200), [id])
  const host = await box(page, '[data-board-host]'), W = host.w, H = host.h
  check(`${who}: 보드 = 화면 왼쪽 위부터(${W} x ${H})`, near(host.x, 0, 0.5) && near(host.y, 0, 0.5), host)
  for (const [name, X, Y, want] of nl4Cases(W, H)) {
    await goBoard(page, hash, camAt(X, Y), [id])
    await sleep(250)
    const c = await box(page, item(id)), t = await box(page, nameSel(id)), e = want(c), label = `${who} ${long ? '긴 이름' : '기본 이름'} ${name}`
    const note = { card: c, tag: t }
    if (!near(c.x, X, 1) || !near(c.y, Y, 1)) {
      check(`(준비) ${label}: 카드가 화면 (${X},${Y})`, false, note)
      continue
    }
    if (e.off) {
      check(`${label}: 이름표도 화면 밖`, e.off(t), note)
      continue
    }
    const widthOk = long ? near(t.w, e.max, 1) : t.w <= e.max + 0.5
    check(`${label}: 이름표 오른쪽 ${e.right.toFixed(0)} · 위 ${e.top.toFixed(0)} · 폭 ${long ? '=' : '<='} ${e.max.toFixed(0)} · 높이 26`, near(t.x + t.w, e.right, 1.5) && near(t.y, e.top, 1.5) && widthOk && near(t.h, 26, 0.5), { ...note, want: e })
    check(`  ${label}: 이름표가 카드 밖으로 안 나감`, t.x >= c.x - 1 && t.x + t.w <= c.x + c.w + 1 && t.y >= c.y - 1 && t.y + t.h <= c.y + c.h + 1, note)
    if (name.includes('10px') || name.includes('보이는 폭 20')) continue // 보이는 자리가 몇 px뿐
    const p = await visibleGrip(page, id, W, H), top = await topAt(page, p)
    check(`  ${label}: 보이는 잡는 곳이 맨 위(다른 것이 안 덮음)`, top.grip === String(id), { p, cover: await coverAt(page, p) })
    if (!(await count(page, xSel(id)))) continue
    const x = await box(page, xSel(id)), xm = mid(x)
    const hit = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-act="tag-close"]'), xm)
    check(`  ${label}: 닫기 단추가 화면 안에 다 보이고 눌림`, x.x >= -0.5 && x.x + x.w <= W + 0.5 && x.y >= -0.5 && hit, { x, hit, cover: await coverAt(page, xm) })
  }
}

// 프레임마다 카드·이름표 화면 사각형을 모음
const trackOn = (page, id) =>
  page.evaluate((id) => {
    const log = (window.__nl4 = [])
    window.__nl4on = true
    const f = () => {
      if (!window.__nl4on) return
      const c = document.querySelector(`[data-board-item="${id}"]`), t = document.querySelector(`[data-name-tag="${id}"]`)
      if (c && t) {
        const a = c.getBoundingClientRect(), b = t.getBoundingClientRect()
        log.push([a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height])
      }
      requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  }, id)
const trackOff = (page) => page.evaluate(() => ((window.__nl4on = false), window.__nl4))
// 모든 프레임에서 이름표가 보이는 부분의 오른쪽 위인지. k = 움직이는 동안 묶인 크기의 배(이름표 높이 / 26)
function followed(frames, W) {
  let clipped = 0, errR = 0, errT = 0, errW = 0
  const spots = new Set()
  for (const [x, y, w, h, tx, ty, tw, th] of frames) {
    const k = th / 26, m = Math.min(64 * k, w)
    const right = Math.max(Math.min(x + w, W), x + m), top = Math.min(Math.max(y, 0), y + Math.max(0, h - th))
    errR = Math.max(errR, Math.abs(tx + tw - right))
    errT = Math.max(errT, Math.abs(ty - top))
    errW = Math.max(errW, tw - Math.max(m, Math.min(x + w, W) - Math.max(x, 0)))
    if (x + w > W + 1 || x < -1 || y < -1) clipped++
    spots.add(`${x.toFixed(0)},${y.toFixed(0)},${w.toFixed(0)}`)
  }
  return { frames: frames.length, clipped, spots: spots.size, errR: +errR.toFixed(2), errT: +errT.toFixed(2), errW: +errW.toFixed(2) }
}
const followOk = (v) => v.clipped >= 3 && v.spots >= 5 && v.errR <= 1.5 && v.errT <= 1.5 && v.errW <= 1

async function gNl4() {
  const a = await account('a')
  const hash = await newBoard('f6ct-nl4')
  const root = (await A().must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await patchCard(root.id, { x: 8000, y: 8000 }) // 모아 보기 카드는 멀리(시험 자리를 안 덮게)
  let card = await devCard(hash, NHOME)
  const page = await openT(a.state, 'nl4')
  const log = actLog(page)
  const f = await fingers(page)
  const W = 1280, H = 800
  const go = async (X, Y, r = NHOME) => {
    await goBoard(page, hash, camAt(X, Y, r), [card.id])
    await sleep(300)
  }
  const server = async () => pick(await getCard(card.id))
  const tagAndCard = async () => ({ c: await box(page, item(card.id)), t: await box(page, nameSel(card.id)) })
  const atRight = ({ c, t }) => c.x + c.w > W + 1 && near(t.x + t.w, W, 1.5) && near(t.y, Math.max(0, c.y), 1.5)

  await step('22 NL4 자리(PC 1280x800, 30%): 기본 이름', async () => {
    await nl4Static(page, hash, card.id, 'PC', false)
  })
  await step('22 NL4 자리(PC): 긴 이름(60자) = 폭이 보이는 폭까지, …', async () => {
    await A().must('PUT', `/cards/${card.id}/name`, { name: LONG })
    await nl4Static(page, hash, card.id, 'PC', true)
    await go(W - 100, 200)
    const v = await tagParts(page, card.id)
    check('PC 긴 이름 오른쪽 잘림: 이름이 …로 잘림', v.ellipsis === 'ellipsis' && v.name.sw > v.name.cw, v.name)
    await look(page, 'ct-nl4-right')
    await A().must('PUT', `/cards/${card.id}/name`, { name: '' })
  })
  await step('22 NL4 카드가 64px보다 좁음(폴더 240x160, 20% = 48x32): 이름표 폭 = 카드 폭, 카드 안', async () => {
    const r = { x: 4000, y: 1600, w: 240, h: 160 }
    const id = (await mkCard(hash, r.x, r.y, r.w, r.h)).id
    await A().must('PUT', `/cards/${id}/name`, { name: LONG })
    for (const [name, X, Y, top] of [['다 보임', 300, 200, 200], ['오른쪽 보이는 폭 20', W - 20, 200, 200], ['왼쪽 보이는 폭 20', -28, 200, 200], ['위 20px 나감', 300, -20, -14]]) {
      await goBoard(page, hash, camAt(X, Y, r, 0.2), [id])
      await sleep(250)
      const c = await box(page, item(id)), t = await box(page, nameSel(id))
      check(`좁은 카드 ${name}: 폭 = 카드 폭(${c.w.toFixed(0)}), 오른쪽 = 카드 오른쪽, 위 ${top}`, near(c.w, 48, 0.5) && near(t.w, c.w, 1) && near(t.x, c.x, 1) && near(t.y, top, 1.5), { card: c, tag: t })
    }
    allowGone(id)
    await A().call('DELETE', `/cards/${id}`)
    await waitFor(async () => (await count(page, item(id))) === 0, 4000)
  })

  await step('22 NL4 자리(폰 390x844): 긴 이름', async () => {
    await A().must('PUT', `/cards/${card.id}/name`, { name: LONG })
    const ctx = await T.browser.newContext({ ...PHONE, locale: 'ko-KR', storageState: a.state })
    CTXS.push(ctx)
    const ph = watch(await ctx.newPage(), 'nl4-phone')
    setFocus(ph)
    await nl4Static(ph, hash, card.id, '폰', true)
    // 폰: 잘린 이름표를 손가락으로 바로 끎
    await goBoard(ph, hash, camAt(390 - 100, 200), [card.id])
    await sleep(300)
    const fp = await fingers(ph), g = await box(ph, tagSel(card.id))
    const was = await server()
    await touchDrag(fp, { x: g.x + 12, y: g.y + 18 }, { x: -90, y: 60 })
    const now = await server()
    check('폰: 잘린 이름표로 바로 끌기 = 카드 (-300,+200)', near(now.x - was.x, -300, GRID) && near(now.y - was.y, 200, GRID) && now.w === was.w && now.h === was.h, { was, now })
    await patchCard(card.id, NHOME)
    await ctx.close()
    setFocus(page)
    await A().must('PUT', `/cards/${card.id}/name`, { name: '' })
  })

  await step('23 NL4 바탕 끌기: 손을 안 뗀 도중·놓은 뒤에 이름표가 화면 끝에', async () => {
    await patchCard(card.id, NHOME)
    for (const [name, start, d] of [['오른쪽·위로 나감', [900, 100], { x: 300, y: -150 }], ['왼쪽으로 나감', [300, 300], { x: -360, y: 0 }]]) {
      await go(...start)
      await trackOn(page, card.id)
      await page.mouse.move(600, 600)
      await page.mouse.down()
      for (let i = 1; i <= 20; i++) {
        await page.mouse.move(600 + (d.x * i) / 20, 600 + (d.y * i) / 20)
        await sleep(20)
      }
      await sleep(150)
      const held = await tagAndCard()
      await sleep(400) // 멈췄다 뗌 = 관성 없음
      await page.mouse.up()
      await sleep(600)
      const frames = await trackOff(page), after = await tagAndCard(), v = followed(frames, W)
      if (d.x > 0) {
        check(`${name}: 손 안 뗀 도중 = 이름표 오른쪽 = ${W}, 위 = 0`, atRight(held), held)
        check(`  ${name}: 놓은 뒤에도 같음`, atRight(after), after)
      } else {
        const ok = ({ c, t }) => c.x < -1 && near(t.x + t.w, c.x + c.w, 1.5) && t.w <= c.x + c.w + 1
        check(`${name}: 손 안 뗀 도중 = 이름표 오른쪽 = 카드 오른쪽, 폭 <= 보이는 폭`, ok(held), held)
        check(`  ${name}: 놓은 뒤에도 같음`, ok(after), after)
      }
      check(`  ${name}: 모든 프레임에서 보이는 부분 오른쪽 위(±1.5)`, followOk(v), v)
      info(`NL4 바탕 끌기(${name}) 프레임: ${JSON.stringify(v)}`)
    }
  })

  await step('23 NL4 관성·휠·핀치 뒤에도 화면 끝에', async () => {
    // 관성: 빠르게 끌고 바로 뗌
    await go(900, 250)
    await trackOn(page, card.id)
    await page.mouse.move(500, 600)
    await page.mouse.down()
    for (let i = 1; i <= 6; i++) {
      await page.mouse.move(500 + 40 * i, 600)
      await sleep(16)
    }
    const atUp = await box(page, item(card.id))
    await page.mouse.up()
    await sleep(1500)
    let frames = await trackOff(page), end = await tagAndCard(), v = followed(frames, W)
    check('관성: 뗀 뒤에도 화면이 더 감, 모든 프레임에서 화면 끝에(±1.5)', end.c.x > atUp.x + 5 && followOk(v), { atUp, end, v })
    info(`NL4 관성: 뗄 때 카드 x ${atUp.x.toFixed(0)} -> ${end.c.x.toFixed(0)} · 프레임 ${JSON.stringify(v)}`)
    // Ctrl+휠(보통 모드의 확대·축소): 커서에서 멀리 있는 잘린 카드가 확대와 함께 옮겨짐
    await go(1190, 250)
    const k0 = await camOf(page)
    await trackOn(page, card.id)
    await page.mouse.move(700, 600)
    await page.keyboard.down('Control') // WP: 확대는 Ctrl+휠. 24 = 핀치 경계(22) 위라 예전 휠과 같은 가속 식, PC 감도 0.25라 480px(예전 120px과 같은 배율 변화)
    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, -24)
      await sleep(70)
    }
    await page.keyboard.up('Control')
    await sleep(900)
    frames = await trackOff(page)
    end = await tagAndCard()
    v = followed(frames, W)
    const k1 = await camOf(page)
    check('휠: 카메라가 바뀌고(50% 아래) 모든 프레임에서 화면 끝에(±1.5) · 멈춘 뒤 높이 26', Math.abs(k1.s - k0.s) > 0.01 && k1.s < 0.5 && v.clipped >= 3 && v.errR <= 1.5 && v.errT <= 1.5 && near(end.t.h, 26, 0.5), { k0, k1, v, end })
    info(`NL4 휠: 카메라 (${k0.tx.toFixed(0)},${k0.ty.toFixed(0)},${k0.s.toFixed(3)}) -> (${k1.tx.toFixed(0)},${k1.ty.toFixed(0)},${k1.s.toFixed(3)}) · 프레임 ${JSON.stringify(v)}`)
    // 핀치(확대)
    await go(1150, 250)
    const p0 = await camOf(page)
    await trackOn(page, card.id)
    await f.down(1, { x: 1050, y: 600 })
    await f.down(2, { x: 1150, y: 600 })
    await sleep(60)
    for (let i = 1; i <= 25; i++) {
      await f.move(1, { x: -1, y: 0 }, { steps: 1, ms: 0 })
      await f.move(2, { x: 1, y: 0 }, { steps: 1, ms: 30 })
    }
    await sleep(100)
    const held = await tagAndCard()
    await upQuick(f)
    await sleep(900)
    frames = await trackOff(page)
    end = await tagAndCard()
    v = followed(frames, W)
    const p1 = await camOf(page)
    check('핀치: 배율이 커지고(50% 아래) 도중에도 이름표 오른쪽 = 화면 끝', p1.s > p0.s * 1.1 && p1.s < 0.5 && held.c.x + held.c.w > W && near(held.t.x + held.t.w, W, 1.5) && near(held.t.y, held.c.y, 1.5), { p0, p1, held })
    check('  핀치: 모든 프레임에서 화면 끝에(±1.5) · 멈춘 뒤 높이 26·오른쪽 = 화면 끝', v.spots >= 5 && v.errR <= 1.5 && v.errT <= 1.5 && near(end.t.h, 26, 0.5) && near(end.t.x + end.t.w, W, 1.5), { v, end })
    info(`NL4 핀치: 배율 ${p0.s.toFixed(3)} -> ${p1.s.toFixed(3)} · 도중 이름표 높이 ${held.t.h.toFixed(1)} · 놓은 뒤 ${end.t.h.toFixed(1)} · 프레임 ${JSON.stringify(v)}`)
    // (추가) 창 크기가 바뀌면 새 화면 끝에
    await go(1180, 250)
    await page.setViewportSize({ width: 1260, height: 800 })
    await sleep(900)
    const r = await tagAndCard()
    check('(추가) 창 폭 1280 -> 1260: 이름표 오른쪽 = 새 화면 끝(보이는 폭 64 아래면 카드 왼쪽 + 64)', near(r.t.x + r.t.w, Math.max(Math.min(r.c.x + r.c.w, 1260), r.c.x + 64), 1.5) && r.c.x + r.c.w > 1260, r)
    await page.setViewportSize({ width: 1280, height: 800 })
    await sleep(600)
  })

  await step('24 NL4 잘린 이름표로: 마우스 끌기·터치 바로 끌기(카메라 그대로)', async () => {
    for (const [name, X, Y] of [['오른쪽 잘림', W - 100, 250], ['위 잘림', 500, -50], ['오른쪽·위 잘림', W - 100, -50]]) {
      for (const how of ['마우스', '터치']) {
        await patchCard(card.id, NHOME)
        await go(X, Y)
        const g = await box(page, tagSel(card.id))
        const p = { x: g.x + Math.min(20, g.w / 2), y: g.y + 18 }
        const was = await server(), k0 = await settleCam(page)
        if (how === '마우스') await mouseDrag(page, p, { x: -210, y: 90 })
        else await touchDrag(f, p, { x: -210, y: 90 })
        const now = await server(), k = await settleCam(page)
        check(`${name} ${how}: 카드가 (-700,+300) 옮겨짐, 크기 그대로, 카메라 그대로`, near(now.x - was.x, -700, GRID) && near(now.y - was.y, 300, GRID) && now.w === was.w && now.h === was.h && near(k.tx, k0.tx, 1) && near(k.ty, k0.ty, 1), { p, was, now, cam: [k0, k] })
      }
    }
    await patchCard(card.id, NHOME)
  })

  await step('24 NL4 잘린 이름표 탭 = 맨 앞, 두 번 누름 = 기준 배율 50% 가운데', async () => {
    const other = await devCard(hash, { x: 800, y: 1600, w: 480, h: 432 })
    await go(W - 100, 250)
    await page.waitForSelector(nameSel(other.id))
    await f.tap(mid(await box(page, tagSel(other.id))))
    await sleep(900)
    const z0 = { card: (await getCard(card.id)).z, other: (await getCard(other.id)).z }
    check('(준비) 다른 카드가 더 앞', z0.other > z0.card, z0)
    log.length = 0
    await f.tap(await visibleGrip(page, card.id, W, H))
    await sleep(900)
    const k = await getCard(card.id)
    check('잘린 이름표 탭 = 맨 앞 z, 자리·크기 그대로', k.z > z0.other && same(pick(k), NHOME), { z: k.z, z0, now: pick(k) })
    await A().call('DELETE', `/cards/${other.id}`)
    allow(new RegExp(`status of 404 .*/api/cards/${other.id}($|[/?])`))
    await waitFor(async () => (await count(page, item(other.id))) === 0, 4000)
    for (const [how, fn] of [['터치', dblTapAt], ['마우스', dblClickAt]]) {
      await go(W - 100, 250)
      const kk = await fn(page, await visibleGrip(page, card.id, W, H))
      const h = await box(page, '[data-board-host]'), b = await cardRect(page, card.id)
      const off = { x: b.x + b.w / 2 - (h.x + h.w / 2), y: b.y + b.h / 2 - (h.y + (h.h - 32) / 2) }
      check(`${how}: 잘린 이름표 두 번 = 50% 가운데`, near(kk.s, 0.5, 0.005) && Math.abs(off.x) <= 3 && Math.abs(off.y) <= 3 && (await count(page, '[data-name-tag]')) === 0, { s: kk.s, off })
    }
  })

  await step('24 NL4 잘린 이름표의 X = 닫기', async () => {
    for (const [name, X, Y] of [['오른쪽 잘림', W - 100, 250], ['위 잘림', 500, -50], ['오른쪽·위 잘림', W - 100, -50], ['왼쪽 잘림', -60, 250]]) {
      for (const how of ['마우스', '터치']) {
        await go(X, Y)
        const id = card.id, p = mid(await box(page, xSel(id)))
        allowGone(id)
        if (how === '터치') await f.tap(p)
        else await page.mouse.click(p.x, p.y)
        await sleep(1200)
        check(`${name} ${how}: X로 닫힘(서버에서도)`, (await dialogs(page)) === 0 && (await isGone(page, id)), { p, api: (await A().call('GET', `/cards/${id}`)).status })
        await A().call('DELETE', `/cards/${id}`)
        card = await devCard(hash, NHOME)
      }
    }
  })

  await step('25 NL4 오른쪽이 많이 잘린 카드의 이름표로 크기 조절 = 오른쪽 위 고정', async () => {
    await patchCard(card.id, NHOME)
    await go(W - 70, 250)
    const c0 = await box(page, item(card.id)), g = await box(page, tagSel(card.id))
    const p = { x: g.x + g.w * 0.5, y: g.y + 18 }
    check('(준비) 첫 손가락 = 잘린 이름표, 카드 가로 가운데보다 왼쪽', p.x < c0.x + c0.w / 2 && (await topAt(page, p)).grip === String(card.id), { p, c0, g })
    log.length = 0
    await f.down(1, p)
    await sleep(60)
    await f.move(1, { x: -24, y: 24 }, { steps: 6, ms: 36 })
    await sleep(100)
    const q = f.at(1)
    await f.down(2, { x: q.x - 200, y: q.y + 250 })
    await sleep(150)
    const held = await cardRect(page, card.id)
    await f.slow(2, { x: -40, y: 32 })
    await sleep(200)
    const during = await cardRect(page, card.id), t = await box(page, nameSel(card.id))
    check('크기 조절 중 오른쪽 변·위 변 그대로, 왼쪽 변이 왼쪽으로', near(during.x + during.w, held.x + held.w, 1.5) && near(during.y, held.y, 1.5) && during.x < held.x - 15 && during.w > held.w + 15, { held, during })
    check('  이름표 오른쪽 = 화면 오른쪽 끝, 위 = 카드 위', during.x + during.w > W && near(t.x + t.w, W, 1.5) && near(t.y, during.y, 1.5), { t, during })
    await look(page, 'ct-nl4-sizing')
    await upBoth(f)
    const c = await server()
    check('놓은 뒤: 오른쪽 변(x+w=2000)·y=1680 그대로, 폭 +80(560)·높이 +53(480)', c.x + c.w === 2000 && c.y === 1680 && near(c.w, 560, GRID) && near(c.h, 480, GRID), c)
    info(`NL4 크기 조절(오른쪽 잘림): 저장 ${JSON.stringify(c)}`)
  })

  await step('25 NL4 위가 잘린 카드의 이름표로 크기 조절 = 위 변 그대로, 이름표가 화면 위 끝에', async () => {
    await patchCard(card.id, NTALL)
    await go(500, -150, NTALL)
    const c0 = await box(page, item(card.id)), g = await box(page, tagSel(card.id))
    const p = { x: g.x + g.w * 0.1, y: g.y + 18 }
    check('(준비) 첫 손가락 = 위에 붙은 이름표, 카드 가로 가운데보다 왼쪽', near(g.y, 0, 1.5) && p.x < c0.x + c0.w / 2 && (await topAt(page, p)).grip === String(card.id), { p, c0, g })
    const k0 = await settleCam(page)
    await f.down(1, p)
    await sleep(60)
    await f.move(1, { x: 0, y: 48 }, { steps: 6, ms: 36 })
    await sleep(100)
    const q = f.at(1)
    await f.down(2, { x: q.x - 120, y: q.y + 250 })
    await sleep(150)
    const held = await cardRect(page, card.id), k1 = await camOf(page)
    await f.slow(2, { x: -40, y: 32 })
    await sleep(200)
    const during = await cardRect(page, card.id), t = await box(page, nameSel(card.id))
    check('(준비) 끄는 동안 카메라 그대로(위 끝에서 시작해도 가장자리 밀기 없음)', near(k1.ty, k0.ty, 1) && near(k1.tx, k0.tx, 1), { k0, k1 })
    check('크기 조절 중 위 변·오른쪽 변 그대로, 왼쪽·아래 변이 움직임', near(during.y, held.y, 1.5) && near(during.x + during.w, held.x + held.w, 1.5) && during.x < held.x - 15 && during.h > held.h + 8, { held, during })
    check('  이름표 위 = 화면 위 끝(0), 오른쪽 = 카드 오른쪽', during.y < 0 && near(t.y, 0, 1.5) && near(t.x + t.w, during.x + during.w, 1.5), { t, during })
    await upBoth(f)
    const c = await server()
    check('놓은 뒤: 오른쪽 변(x+w=2080)·y=1760 그대로, 폭 560 · 높이 960', c.x + c.w === 2080 && c.y === 1760 && near(c.w, 560, GRID) && near(c.h, 960, GRID), c)
  })
  await closeT()
}
// 두 손가락 다 뗌(둘째 -> 첫째)
async function upBoth(f) {
  await f.up(2)
  await sleep(350)
  await f.up(1)
  await sleep(1100)
}
async function upQuick(f) {
  await f.up(2)
  await sleep(40)
  await f.up(1)
}

// ===================================================================== size
const CARD = { x: 96, y: 96, w: 480, h: 432 } // 장비 등록 카드(최소 368x288)
const GRAB = { x: CARD.x + 60, y: CARD.y + 16 } // 머리 띠(왼쪽 절반 = 왼쪽 위 고정)
const grabR = (w = CARD.w) => ({ x: CARD.x + w - 70, y: CARD.y + 16 }) // 머리 띠 오른쪽 끝 쪽, 닫기 단추 왼쪽 빈 자리(TR2)
const devCard = async (hash, rect) => {
  const c = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devnew', at: { x: rect.x, y: rect.y } })
  await patchCard(c.id, rect)
  return c
}
const tagCount = (page) => count(page, '[data-board-size-tag]')

async function gSize() {
  const a = await account('a')
  const hash = await newBoard('f6ct-size')
  const card = await devCard(hash, CARD)
  const id = card.id
  const page = await openT(a.state, 'size')
  const log = reqLog(page)
  await goBoard(page, hash, '0,0,1', [id])
  await page.waitForSelector(headSel(id))
  await sleep(500)
  const f = await fingers(page)
  const server = async () => pick(await getCard(id))
  const fresh = async (rect = CARD) => {
    await f.reset()
    await resetCard(page, id, rect)
    log.length = 0
  }
  // 머리 띠를 잡아 d만큼 끎(듦)
  const lift = async (d = { x: 48, y: 48 }, from = GRAB) => {
    await f.down(1, from)
    await sleep(80)
    await f.move(1, d, { steps: 8, ms: 36 })
    await sleep(100)
  }
  // 둘째 손가락: 첫 손가락에서 off 만큼 떨어진 곳
  const second = async (off = { x: 240, y: 250 }) => {
    const p = f.at(1)
    await f.down(2, { x: p.x + off.x, y: p.y + off.y })
    await sleep(150)
  }
  const release = async (...order) => {
    for (const k of order) {
      await f.up(k)
      await sleep(350)
    }
    await sleep(700)
  }
  const sized = (c, w, h, tol = GRID) => near(c.w, w, tol) && near(c.h, h, tol)

  await step('0 (준비) 손가락 하나만 떼기가 그 손가락만 뗌', async () => {
    await fresh()
    await page.evaluate(() => {
      window.__pt = []
      for (const k of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(k, (e) => window.__pt.push(`${k.slice(7)}:${Math.round(e.clientX)}`), true)
    })
    await f.down(1, { x: 700, y: 700 })
    await f.down(2, { x: 800, y: 700 })
    await f.up(2)
    await sleep(200)
    const mid = await page.evaluate(() => window.__pt.slice())
    await f.up(1)
    await sleep(200)
    const all = await page.evaluate(() => window.__pt.slice())
    check('둘째(800)만 떼면 up:800 하나, 이어 첫째(700)', JSON.stringify(mid) === '["down:700","down:800","up:800"]' && all.at(-1) === 'up:700', { mid, all })
    await goBoard(page, hash, '0,0,1', [id])
  })

  await step('1 끌기 중 둘째 손가락을 천천히 벌림 = 크기, 자리 = 끈 만큼, PATCH 자리 -> 크기', async () => {
    await fresh()
    await lift()
    check('(준비) 들린 카드가 (48,48) 따라옴, 크기 표시는 아직 없음', (await tagCount(page)) === 0)
    await second()
    await f.slow(2, { x: 80, y: 64 })
    await sleep(200)
    const tags = await tagCount(page)
    const during = await cardRect(page, id)
    check('크기 조절 중 크기 표시([data-board-size-tag])가 뜸', tags === 1, tags)
    check('크기 조절 중 화면 = 왼쪽 위 고정, 늘어난 크기', same(during, { x: 144, y: 144, w: 544, h: 480 }, GRID), during)
    await look(page, 'ct-sizing')
    await release(2, 1)
    const c = await server()
    check('놓인 자리 = 끈 만큼(144,144)', c.x === 144 && c.y === 144, c)
    check('폭 +64 · 높이 +48(80-16, 64-16)', sized(c, CARD.w + 64, CARD.h + 48), c)
    const g = geo(log)
    check('서버 PATCH 순서 = {x,y} -> {x,y,w,h}', g.length === 2 && keys(g[0]) === 'x,y' && keys(g[1]) === 'h,w,x,y', g)
    check('놓은 뒤 크기 표시 없음 · 화면 = 서버', (await tagCount(page)) === 0 && !!(await screenIs(page, id, c)), { tag: await tagCount(page), screen: await cardRect(page, id), c })
  })

  await step('2 크기 조절 중 첫 손가락을 움직여도 왼쪽 위 고정', async () => {
    await fresh()
    await lift()
    await second()
    await f.slow(2, { x: 40, y: 40 })
    await f.slow(1, { x: -40, y: -30 })
    await sleep(200)
    const during = await cardRect(page, id)
    check('화면 왼쪽 위 = 끈 자리 그대로', near(during.x, 144, 1.5) && near(during.y, 144, 1.5), during)
    await release(2, 1)
    const c = await server()
    check('서버 x·y = 1번의 자리(144,144)', c.x === 144 && c.y === 144, c)
    check('크기 = 두 손가락 간격 변화(가로 80-16, 세로 70-16)', sized(c, CARD.w + 64, CARD.h + 54), c)
  })

  await step('3a 둘째 손가락을 뗀 뒤 첫 손가락으로 64 더 끎 = 옮겨지고 크기 그대로', async () => {
    await fresh()
    await lift()
    await second()
    await f.slow(2, { x: 80, y: 64 })
    await f.up(2)
    await sleep(700)
    const mid = await server()
    await f.move(1, { x: 64, y: 0 }, { steps: 8, ms: 36 })
    await sleep(300)
    await release(1)
    const c = await server()
    check('카드가 +64 옮겨짐(가로), 크기 그대로', c.x === mid.x + 64 && c.y === mid.y && c.w === mid.w && c.h === mid.h, { mid, c })
    const g = geo(log)
    check('PATCH = 자리 -> 크기 -> 자리', g.length === 3 && keys(g[2]) === 'x,y', g)
  })

  await step('3b 둘째 손가락을 뗀 뒤 안 움직이고 떼면 아무 일 없음(탭 아님)', async () => {
    await fresh()
    await lift()
    await second()
    await f.slow(2, { x: 80, y: 64 })
    await f.up(2)
    await sleep(900)
    const n = log.length, s0 = await sig(page), c0 = await server()
    await release(1)
    check('요청이 더 없음', log.length === n, log.slice(n))
    check('z·고름 표시·카드 값 그대로', (await sig(page)) === s0 && same(await server(), c0), { s0, s1: await sig(page) })
    check('메뉴·이름 고치기 칸이 안 뜸', (await menuRows(page)).length === 0 && (await count(page, '[data-card-name]')) === 0)
  })

  for (const [name, d, dw, dh] of [
    ['4a 가로로만 벌림 = 높이 그대로', { x: 80, y: 0 }, 64, 0],
    ['4b 세로로만 벌림 = 폭 그대로', { x: 0, y: 64 }, 0, 48],
    ['4c 16px 안쪽만 = 크기 그대로', { x: 12, y: 12 }, 0, 0],
  ]) {
    await step(name, async () => {
      await fresh()
      await lift()
      await second()
      await f.slow(2, d)
      await sleep(150)
      await release(2, 1)
      const c = await server()
      check(`${name}`, c.w === CARD.w + dw && c.h === CARD.h + dh && c.x === 144 && c.y === 144, c)
      if (!dw && !dh) check('  PATCH {x,y,w,h} 없음', geo(log).every((g) => !('w' in g) && !('h' in g)), geo(log))
    })
  }

  await step('5 가속: 빠르게 120px = 1:1보다 크게, 천천히 120px = 104 안팎', async () => {
    const run = async (opt) => {
      await fresh()
      await lift()
      await second()
      const t = Date.now()
      await f.move(2, { x: 120, y: 0 }, opt)
      const ms = Date.now() - t
      await sleep(150)
      await release(2, 1)
      return { dw: (await server()).w - CARD.w, ms }
    }
    const slow = await run({ steps: 30, ms: 36 })
    check('천천히(1:1) = +104 안팎(격자 -> 96~112)', slow.dw >= 96 && slow.dw <= 112, slow)
    const fast = await run({ steps: 4, ms: 16 })
    check('빠르게 = +128 이상(2배 상한 +208 안)', fast.dw >= 128 && fast.dw <= 224, fast)
    info(`가속 실측: 천천히 +${slow.dw}(${slow.ms}ms) · 빠르게 +${fast.dw}(${fast.ms}ms)`)
  })

  await step('6 오므리기 = 줄어듦 · 최소/최대에서 멈춤', async () => {
    await fresh()
    await lift()
    await second({ x: 400, y: 300 })
    await f.slow(2, { x: -100, y: -80 })
    await release(2, 1)
    let c = await server()
    check('오므리면 줄어듦(-84,-64 -> 격자)', sized(c, CARD.w - 84, CARD.h - 64) && c.x === 144 && c.y === 144, c)
    await fresh()
    await lift()
    await second({ x: 400, y: 300 })
    await f.move(2, { x: -390, y: -295 }, { steps: 20, ms: 30 })
    await sleep(150)
    const during = await cardRect(page, id)
    check('최소 아래로 안 줄어듦(끄는 중 368x288)', near(during.w, 368, 1.5) && near(during.h, 288, 1.5), during)
    await release(2, 1)
    c = await server()
    check('저장 = 최소 368x288, 자리 그대로', c.w === 368 && c.h === 288 && c.x === 144 && c.y === 144, c)
    const BIG = { ...CARD, w: 3968, h: 3968 }
    await fresh(BIG)
    await lift()
    await second()
    await f.move(2, { x: 200, y: 200 }, { steps: 10, ms: 30 })
    await sleep(150)
    await release(2, 1)
    c = await server()
    check('최대 4000x4000 위로 안 늘어남', c.w === 4000 && c.h === 4000, c)
  })

  await step('7 둘째 손가락이 왼쪽 위 = 왼쪽·위로 벌릴 때 커짐', async () => {
    for (const [name, d, w, h] of [['왼쪽·위로 벌림 = 커짐', { x: -80, y: -64 }, 64, 48], ['오른쪽·아래(첫 손가락 쪽) = 줄어듦', { x: 80, y: 64 }, -64, -48]]) {
      await fresh()
      await lift({ x: 304, y: 256 })
      await second({ x: -200, y: -180 })
      await f.slow(2, d)
      await release(2, 1)
      const c = await server()
      check(`${name}`, sized(c, CARD.w + w, CARD.h + h) && c.x === 400 && c.y === 352, c)
    }
  })

  // 8: 닿는 곳에 실제 단추·다른 카드가 있어도 보드가 가져감. 끄는 중인 카드 원본은 hidden·사본은 pointerEvents none이라
  //    "자기 닫기 단추"를 실제 단추로 누르려면 둘째 손가락을 한 번 뗀 뒤(원본이 다시 보임)여야 함
  const OTHER = { x: 700, y: 400, w: 480, h: 304 }
  const withOther = async (fn) => {
    const other = await devCard(hash, OTHER)
    try {
      await screenIs(page, other.id, OTHER)
      await fn(other.id)
    } finally {
      // 지운 카드를 화면이 한 번 더 읽는 404(약속: 404 = 화면에서 지움) — 이 id만 허용
      allow(new RegExp(`status of 404 .*/api/cards/${other.id}$`))
      await A().call('DELETE', `/cards/${other.id}`)
      await waitFor(async () => (await count(page, item(other.id))) === 0, 4000)
    }
  }
  const alive = async (cid) => {
    const r = await A().call('GET', `/cards/${cid}`)
    return r.status === 200 && !r.body.hidden && (await count(page, item(cid))) >= 1
  }
  const closeAt = async (cid) => {
    const c = await box(page, `${item(cid)} [data-act="close"]`)
    return { x: c.x + c.w / 2, y: c.y + c.h / 2 }
  }
  const closeOwner = (p) => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-act="close"]')?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null, p)

  await step('8a 둘째 손가락이 닫기 단추 위 = 크기 조절, 단추 안 눌림', async () => {
    await withOther(async (oid) => {
      for (const where of ['끄는 중 보이는 자기 닫기 자리', '다른 카드의 닫기 단추', '자기 닫기 단추(한 번 뗀 뒤)']) {
        for (const move of [true, false]) {
          const name = `${where} ${move ? '대고 벌림' : '대고 바로 뗌'}`
          await fresh()
          const own = await closeAt(id)
          await lift()
          let target
          if (where.startsWith('끄는 중')) {
            target = { x: own.x + 48, y: own.y + 48 }
          } else if (where.startsWith('다른')) {
            target = await closeAt(oid)
            check(`  (준비) ${name}: 그 점 = 다른 카드의 닫기 단추`, (await closeOwner(target)) === String(oid), await closeOwner(target))
          } else {
            await second()
            await f.up(2)
            await sleep(700)
            target = await closeAt(id)
            check(`  (준비) ${name}: 그 점 = 자기 닫기 단추`, (await closeOwner(target)) === String(id), await closeOwner(target))
          }
          await f.down(2, target)
          await sleep(150)
          if (move) await f.slow(2, { x: 80, y: 64 })
          await release(2, 1)
          const c = await server()
          check(`${name}: 두 카드 다 안 닫힘`, (await alive(id)) && (await alive(oid)) && !log.some((e) => e.m === 'DELETE'), log)
          check(`  ${name}: 크기 ${move ? '+64,+48' : '그대로'} · 다른 카드 그대로`, sized(c, CARD.w + (move ? 64 : 0), CARD.h + (move ? 48 : 0)) && same(pick(await getCard(oid)), OTHER), { c, other: pick(await getCard(oid)) })
        }
      }
    })
  })

  await step('8b 둘째 손가락이 다른 카드 머리 띠 위 = 크기 조절, 그 카드는 안 움직임', async () => {
    await withOther(async (oid) => {
      await fresh()
      await lift()
      const target = { x: OTHER.x + 60, y: OTHER.y + 16 }
      check('(준비) 둘째 손가락 자리 = 다른 카드 머리 띠', (await topAt(page, target)).item === String(oid), await topAt(page, target))
      await f.down(2, target)
      await sleep(150)
      await f.slow(2, { x: 80, y: 64 })
      await release(2, 1)
      const c = await server()
      check('끌던 카드 크기 +64,+48', sized(c, CARD.w + 64, CARD.h + 48) && c.x === 144 && c.y === 144, c)
      check('다른 카드 자리·크기 그대로', same(pick(await getCard(oid)), OTHER) && log.every((e) => !e.path.endsWith(`/cards/${oid}`)), { other: pick(await getCard(oid)), log })
    })
  })

  await step('9 크기 조절 중 첫 손가락을 먼저 뗌 = 크기 저장, 남은 손가락은 아무 일 없음', async () => {
    await fresh()
    await lift()
    await second()
    await f.slow(2, { x: 80, y: 64 })
    await f.up(1)
    await sleep(900)
    const c = await server(), n = log.length, k = await camOf(page)
    check('첫 손가락을 뗄 때 크기 저장(+64,+48)', sized(c, CARD.w + 64, CARD.h + 48) && c.x === 144 && c.y === 144, c)
    await f.move(2, { x: 120, y: 90 }, { steps: 10, ms: 30 })
    await sleep(200)
    await release(2)
    const k1 = await camOf(page)
    check('남은 손가락을 움직여도 요청·카드·카메라 그대로', log.length === n && same(await server(), c) && same(await cardRect(page, id), c, 1.5) && near(k.tx, k1.tx, 0.6) && near(k.ty, k1.ty, 0.6) && near(k.s, k1.s, 0.001), { more: log.slice(n), c: await server(), cam: [k, k1] })
  })

  await step('10 둘째 손가락을 뗐다 다시 대면 앞 크기에서 이어서', async () => {
    await fresh()
    await lift()
    await second()
    await f.slow(2, { x: 80, y: 64 })
    await f.up(2)
    await sleep(500)
    await second()
    const start = await cardRect(page, id)
    check('다시 댄 순간 크기 = 앞 크기(안 튐)', sized({ w: start.w, h: start.h }, CARD.w + 64, CARD.h + 48, 1.5), start)
    await f.slow(2, { x: 80, y: 64 })
    await release(2, 1)
    const c = await server()
    check('최종 = 처음 +128,+96, 자리 그대로', sized(c, CARD.w + 128, CARD.h + 96) && c.x === 144 && c.y === 144, c)
  })

  await step('16 누르기만 한 상태(안 끎)의 둘째 손가락 = 탁자 핀치, 카드 크기 그대로', async () => {
    await fresh()
    const k0 = await settleCam(page)
    await f.down(1, GRAB)
    await sleep(80)
    await f.down(2, { x: GRAB.x + 200, y: GRAB.y + 200 })
    await sleep(80)
    await f.move(2, { x: 120, y: 120 }, { steps: 12, ms: 40 })
    await release(2, 1)
    const k = await settleCam(page)
    check('배율이 커짐', k.s > k0.s * 1.1, [k0.s, k.s])
    check('카드 자리·크기 그대로, 바꾸는 요청 없음', same(await server(), CARD) && geo(log).length === 0, { c: await server(), geo: geo(log) })
    await goBoard(page, hash, '0,0,1', [id])
    await page.waitForSelector(headSel(id))
  })

  await step('(추가) 30%에서 이름표로 끌다 둘째 손가락 = 오른쪽 위 고정(왼쪽 절반에서 잡아도, NL4)', async () => {
    await fresh()
    await goBoard(page, hash, '0,0,0.3', [id])
    await sleep(400)
    const k = await cardRect(page, id), midX = k.x + k.w / 2
    const half = await tagPoint(page, id), p = await tagPoint(page, id, 0.1)
    info(`30% 이름표 잡는 곳 가운데(fx 0.5) = 카드 가로 가운데에서 ${(half.x - midX).toFixed(1)}px · fx 0.1 = ${(p.x - midX).toFixed(1)}px`)
    check('(준비) 첫 손가락 = 이름표, 카드 왼쪽 절반', p.x < midX && (await topAt(page, p)).grip === String(id), { p, k })
    await f.down(1, p)
    await sleep(60)
    await f.move(1, { x: 48, y: 48 }, { steps: 8, ms: 36 })
    await f.down(2, { x: p.x + 250, y: p.y + 250 })
    await sleep(150)
    await f.slow(2, { x: 40, y: 32 })
    await release(2, 1)
    const c = await server()
    check('오른쪽 변 = 끈 자리 그대로, y = +160, 크기 = +(40-16)/0.3, +(32-16)/0.3', c.x + c.w === CARD.x + 160 + CARD.w && near(c.y, CARD.y + 160, GRID) && sized(c, CARD.w + 80, CARD.h + 53), c)
    await goBoard(page, hash, '0,0,1', [id])
  })

  // ---- TR2(잡은 쪽 고정): 첫 손가락이 카드 가로 가운데보다 오른쪽 = 오른쪽 위 고정, 왼쪽 변·아래 변이 움직임
  const rightOf = (r) => r.x + r.w
  const grabbedAt = (p) => page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y)
    return { head: !!e?.closest('[data-card-head]'), button: !!e?.closest('button, [data-act]') }
  }, p)

  await step('17 TR2(a) 머리 띠 오른쪽 끝을 잡고 둘째 손가락을 왼쪽 아래에서 벌림 = 오른쪽 위 고정', async () => {
    for (const [name, w] of [['격자 위 폭 480', CARD.w], ['격자 밖 폭 472(오른쪽 변이 격자 밖)', 472]]) {
      await fresh({ ...CARD, w })
      const g0 = grabR(w), at = await grabbedAt(g0)
      check(`(준비) ${name}: 잡는 점 = 머리 띠 빈 자리, 가로 가운데보다 오른쪽`, at.head && !at.button && g0.x > CARD.x + w / 2, { g0, at })
      await lift({ x: 48, y: 48 }, g0)
      await second({ x: -240, y: 250 })
      const held = await cardRect(page, id)
      await f.slow(2, { x: -80, y: 64 })
      await sleep(200)
      const during = await cardRect(page, id)
      check(`${name}: 크기 조절 중 오른쪽 변·위 변 그대로(±1.5)`, near(rightOf(during), 144 + w, 1.5) && near(rightOf(during), rightOf(held), 1.5) && near(during.y, 144, 1.5), { held, during })
      check(`  ${name}: 왼쪽 변이 왼쪽으로(폭 +64) · 높이 +48`, near(during.x, 80, 1.5) && near(during.w, w + 64, 1.5) && near(during.h, CARD.h + 48, 1.5), during)
      if (w === CARD.w) await look(page, 'ct-sizing-right')
      await release(2, 1)
      const c = await server()
      check(`  ${name}: 놓은 뒤 오른쪽 변 = 놓은 자리의 오른쪽 변(${144 + w}), y = 144`, rightOf(c) === 144 + w && c.y === 144, c)
      check(`  ${name}: 폭이 늘어남 · 왼쪽 변은 격자`, sized(c, w + 64, CARD.h + 48) && c.x % GRID === 0, c)
      const g = geo(log)
      check(`  ${name}: 서버 PATCH 순서 = {x,y} -> {x,y,w,h}`, g.length === 2 && keys(g[0]) === 'x,y' && keys(g[1]) === 'h,w,x,y', g)
      check(`  ${name}: 화면 = 서버`, !!(await screenIs(page, id, c)), { screen: await cardRect(page, id), c })
    }
  })

  await step('18 TR2(b) 오른쪽 고정에서 간격을 줄임 = 좁아짐 · 최소에서 멈춤, 오른쪽 변 그대로', async () => {
    const run = async (w, d, opt) => {
      await fresh({ ...CARD, w })
      await lift({ x: 48, y: 48 }, grabR(w))
      await second({ x: -400, y: 300 })
      if (opt) await f.move(2, d, opt)
      else await f.slow(2, d)
      await sleep(150)
      const during = await cardRect(page, id)
      await release(2, 1)
      return { during, c: await server(), sent: geo(log).at(-1) }
    }
    const a1 = await run(CARD.w, { x: 100, y: -80 })
    check('왼쪽에서 좁힘 = 폭 -84(격자) · 높이 -64, 오른쪽 변·y 그대로', sized(a1.c, CARD.w - 84, CARD.h - 64) && a1.c.w < CARD.w && rightOf(a1.c) === 144 + CARD.w && a1.c.y === 144, a1)
    for (const [name, w] of [['격자 위 폭 480', CARD.w], ['격자 밖 폭 472', 472]]) {
      const v = await run(w, { x: 390, y: -295 }, { steps: 20, ms: 30 })
      check(`${name}: 끄는 중 최소 368x288에서 멈춤, 오른쪽 변 그대로`, near(v.during.w, 368, 1.5) && near(v.during.h, 288, 1.5) && near(rightOf(v.during), 144 + w, 1.5), v.during)
      check(`  ${name}: 저장한 오른쪽 변·y 그대로`, rightOf(v.c) === 144 + w && v.c.y === 144, { saved: v.c, sent: v.sent })
      check(`  ${name}: 저장한 크기가 최소 368x288 아래가 아님`, v.c.w >= 368 && v.c.h >= 288, v.c)
      check(`  ${name}: 서버에 보낸 크기도 최소 이상`, v.sent?.w >= 368 && v.sent?.h >= 288, v.sent)
      info(`TR2(b) ${name} 최소까지 좁힌 값: 보냄 ${JSON.stringify(v.sent)} -> 저장 ${JSON.stringify(v.c)}`)
    }
  })

  await step('18 TR2a 마우스로 왼쪽 변·왼쪽 아래 꼭짓점을 최소까지 = 오른쪽 변 그대로', async () => {
    for (const [name, w] of [['격자 위 폭 480', CARD.w], ['격자 밖 폭 472', 472]]) {
      for (const [corner, d, h] of [['w', { x: 300, y: 0 }, CARD.h], ['sw', { x: 300, y: -300 }, 288]]) {
        await fresh({ ...CARD, w })
        const from = mid(await box(page, `[data-board-resize="${id}"][data-board-corner="${corner}"]`))
        await mouseDrag(page, from, d)
        const c = await server(), sent = geo(log).at(-1)
        check(`${name} ${corner}: 오른쪽 변(${96 + w})·y 그대로, 최소 폭 368`, rightOf(c) === 96 + w && c.y === 96 && c.w === 368 && c.h === h, { c, sent })
        check(`  ${name} ${corner}: 서버에 보낸 크기도 최소 이상`, sent?.w >= 368 && sent?.h >= 288, sent)
      }
    }
  })

  await step('19 TR2(c) 30% 이름표를 잡고 끌다 둘째 손가락 = 오른쪽 위 고정, 이름표가 손가락 밑에 남음', async () => {
    await goBoard(page, hash, '0,0,0.3', [id])
    await sleep(400)
    await fresh()
    const k = await cardRect(page, id), midX = k.x + k.w / 2
    const p = await tagPoint(page, id, 0.9), t0 = await box(page, nameSel(id))
    check('(준비) 첫 손가락 = 이름표 잡는 곳, 카드 가로 가운데보다 오른쪽', p.x > midX && (await topAt(page, p)).grip === String(id), { p, k })
    const off0 = { x: p.x - rightOf(t0), y: p.y - t0.y }
    await f.down(1, p)
    await sleep(60)
    await f.move(1, { x: 48, y: 48 }, { steps: 8, ms: 36 })
    await sleep(100)
    await second({ x: -120, y: 250 })
    const held = await cardRect(page, id)
    await f.slow(2, { x: -40, y: 32 })
    await sleep(200)
    const during = await cardRect(page, id), tag = await box(page, nameSel(id)), q = f.at(1)
    check('크기 조절 중 오른쪽 변·위 변 그대로, 왼쪽 변이 왼쪽으로', near(rightOf(during), rightOf(held), 1.5) && near(during.y, held.y, 1.5) && during.w > held.w + 15 && during.x < held.x - 15, { held, during })
    check('  이름표 오른쪽 위 = 카드 오른쪽 위(±1.5)', near(rightOf(tag), rightOf(during), 1.5) && near(tag.y, during.y, 1.5), { tag, during })
    const off = { x: q.x - rightOf(tag), y: q.y - tag.y }, under = await topAt(page, q)
    check('  첫 손가락과 이름표의 상대 위치 = 잡을 때(±4), 손가락 밑 = 이 이름표', near(off.x, off0.x, 4) && near(off.y, off0.y, 4) && under.grip === String(id), { off0, off, under })
    info(`TR2(c) 첫 손가락 - 이름표 오른쪽 위: 잡을 때 (${off0.x.toFixed(1)},${off0.y.toFixed(1)}) -> 크기 조절 중 (${off.x.toFixed(1)},${off.y.toFixed(1)}) · 폭 ${held.w.toFixed(1)} -> ${during.w.toFixed(1)}`)
    await look(page, 'ct-sizing-tag')
    await release(2, 1)
    const c = await server()
    check('놓은 뒤: 오른쪽 변 = 끈 자리(256+480), y = 256, 폭 +80 · 높이 +53(격자)', rightOf(c) === 256 + CARD.w && c.y === 256 && sized(c, CARD.w + 80, CARD.h + 53), c)
    await goBoard(page, hash, '0,0,1', [id])
  })

  await step('20 TR2(d) 오른쪽 고정 뒤 둘째 손가락만 떼고 첫 손가락 = 그 자리에서 다시 듦(안 튐)', async () => {
    await fresh()
    await lift({ x: 48, y: 48 }, grabR())
    await second({ x: -240, y: 250 })
    await f.slow(2, { x: -80, y: 64 })
    await sleep(100)
    await f.up(2)
    await sleep(700)
    const s1 = await server(), r1 = await cardRect(page, id), a1 = f.at(1)
    check('(준비) 뗀 순간 화면 = 서버(오른쪽 고정으로 바뀐 크기)', same(r1, s1, 1.5) && rightOf(s1) === 144 + CARD.w && s1.w > CARD.w, { r1, s1 })
    const rel = (r, a) => ({ x: r.x - a.x, y: r.y - a.y }), o1 = rel(r1, a1)
    for (const [name, d, opt] of [['다시 들린 직후', { x: 16, y: 12 }, { steps: 2, ms: 36 }], ['더 끎', { x: 48, y: -12 }, { steps: 8, ms: 36 }]]) {
      await f.move(1, d, opt)
      await sleep(120)
      const r2 = await cardRect(page, id), o2 = rel(r2, f.at(1))
      check(`${name}: 카드와 첫 손가락의 상대 위치 = 뗀 순간(±2) · 크기 그대로`, near(o2.x, o1.x, 2) && near(o2.y, o1.y, 2) && near(r2.w, r1.w, 1.5) && near(r2.h, r1.h, 1.5), { o1, o2, r1, r2 })
    }
    await release(1)
    const c = await server()
    check('놓은 뒤 +64 옮겨짐, 크기 그대로', c.x === s1.x + 64 && c.y === s1.y && c.w === s1.w && c.h === s1.h, { s1, c })
    const g = geo(log)
    check('PATCH = 자리 -> 크기 -> 자리', g.length === 3 && keys(g[0]) === 'x,y' && keys(g[1]) === 'h,w,x,y' && keys(g[2]) === 'x,y', g)
  })

  await step('21 TR2(e) 오른쪽 고정 중 첫 손가락을 움직여도 오른쪽 위 고정', async () => {
    await fresh()
    await lift({ x: 48, y: 48 }, grabR())
    await second({ x: -240, y: 250 })
    await f.slow(2, { x: -40, y: 40 })
    await f.slow(1, { x: 40, y: -30 })
    await sleep(200)
    const during = await cardRect(page, id)
    check('화면 오른쪽 변·위 변 = 끈 자리 그대로', near(rightOf(during), 144 + CARD.w, 1.5) && near(during.y, 144, 1.5), during)
    await release(2, 1)
    const c = await server()
    check('서버 오른쪽 변·y = 끈 자리', rightOf(c) === 144 + CARD.w && c.y === 144, c)
    check('크기 = 두 손가락 간격 변화(가로 80-16, 세로 70-16)', sized(c, CARD.w + 64, CARD.h + 54), c)
  })
  await closeT()

  // ---- 영역 카드(위치 영역) ----
  const KEY = 'nexus.user.desk.camSpots'
  const AREA = { x: 640, y: 128, w: 576, h: 448 }
  const HALF = { x: 0.5, yl: 0.5, yr: 0.5, y: 0.5, xt: 0.5, xb: 0.5 }
  const SZ = { w: 256, h: 176 }
  // 새 창 + 폴더 카드 + 손가락
  const folderBoard = async (name, rects, before) => {
    const h = await newBoard(`f6ct-${name}`)
    const cards = []
    for (const [x, y] of rects) cards.push(await mkCard(h, x, y))
    const extra = before ? await before(h, cards) : undefined
    const pg = await openT(a.state, name)
    if (extra?.spots) {
      await pg.addInitScript(([k, v]) => {
        if (localStorage.getItem('__seeded')) return
        localStorage.setItem(k, v)
        localStorage.setItem('__seeded', '1')
      }, [KEY, JSON.stringify({ [h]: extra.spots })])
    }
    const lg = reqLog(pg)
    await goBoard(pg, h, '0,0,1', cards.map((c) => c.id))
    await sleep(600)
    const fg = await fingers(pg)
    return { hash: h, cards, page: pg, log: lg, f: fg, extra }
  }
  const grabOf = async (pg, cid) => {
    const r = await cardRect(pg, cid)
    return { x: r.x + 60, y: r.y + 16 }
  }
  const dragFrom = async (fg, from, d) => {
    await fg.down(1, from)
    await sleep(80)
    await fg.move(1, d, { steps: 16, ms: 30 })
    await sleep(120)
  }
  const up2then1 = async (fg) => {
    await fg.up(2)
    await sleep(350)
    await fg.up(1)
    await sleep(1000)
  }

  await step('11 영역 카드: 끌어내 든 채 둘째 손가락 = 영역에서 빠지고 놓기 전 크기 + 벌린 만큼', async () => {
    const b = await folderBoard('area', [[96, 400]], async (h, [c]) => {
      await A().must('POST', `/boards/${h}/cards/area`, { key: 'area-a', items: [{ id: c.id, ...slotRect(AREA, HALF, 'l'), slot: 'l' }], free: [] })
      return { spots: { A: { x: AREA.x + AREA.w / 2, y: AREA.y + AREA.h / 2, s: 1.25, t: 1, id: 'area-a', sw: AREA.w * 1.25, sh: AREA.h * 1.25 } } }
    })
    const cid = b.cards[0].id
    const k0 = await getCard(cid)
    check('(준비) 영역 칸에 놓인 카드(놓기 전 256x176)', k0.area?.slot === 'l' && k0.area.preW === 256 && same(pick(k0), slotRect(AREA, HALF, 'l')), k0)
    await screenIs(b.page, cid, pick(k0))
    await dragFrom(b.f, await grabOf(b.page, cid), { x: -400, y: 100 })
    const held = await cardRect(b.page, cid)
    check('끌어낸 중 = 놓기 전 크기 256x176', near(held.w, 256, 1.5) && near(held.h, 176, 1.5), held)
    const p = b.f.at(1)
    await b.f.down(2, { x: p.x + 200, y: p.y + 200 })
    await sleep(200)
    await b.f.slow(2, { x: 80, y: 64 })
    await sleep(200)
    check('크기 표시가 뜸', (await tagCount(b.page)) === 1)
    await up2then1(b.f)
    const c = await getCard(cid)
    check('놓인 뒤 area = 없음', c.area === null, c.area)
    check('크기 = 256+64 x 176+48', c.w === 320 && c.h === 224, pick(c))
    check('자리 = 끌던 자리(격자)', near(c.x, held.x, GRID / 2 + 1) && near(c.y, held.y, GRID / 2 + 1), { held, c: pick(c) })
    check('화면 = 서버', await screenIs(b.page, cid, pick(c)), { screen: await cardRect(b.page, cid), c: pick(c) })
  })
  await closeT()

  await step('12 구역 맞춤 카드: 끌어낸 중 둘째 손가락 = 크기 조절 없음(끌기 그대로)', async () => {
    const Z = { x: 640, y: 128, w: 576, h: 448 }
    const b = await folderBoard('snapped', [[96, 400]], async (h, [c]) => {
      const z = await mkZone(h, Z, '맞춤 구역')
      await patchCard(c.id, { snap: { zoneId: z.id, slot: 'l' } })
      return {}
    })
    const cid = b.cards[0].id
    const k0 = await getCard(cid)
    check('(준비) 구역 칸에 맞춰진 카드', k0.snap?.slot === 'l' && k0.snap.preW === 256, k0.snap)
    await screenIs(b.page, cid, pick(k0))
    b.log.length = 0
    await dragFrom(b.f, await grabOf(b.page, cid), { x: -400, y: 100 })
    const held = await cardRect(b.page, cid)
    const p = b.f.at(1)
    await b.f.down(2, { x: p.x + 200, y: p.y + 200 })
    await sleep(200)
    await b.f.slow(2, { x: 80, y: 64 })
    await sleep(200)
    const after = await cardRect(b.page, cid)
    check('둘째 손가락이 움직여도 카드가 안 튀고 크기 그대로', same(after, held, 1.5), { held, after })
    check('크기 표시 없음 · 아직 놓이지 않음(바꾸는 요청 = 맨 앞 말고 없음)', (await tagCount(b.page)) === 0 && geo(b.log).length === 0, { tag: await tagCount(b.page), log: b.log })
    await b.f.move(1, { x: 32, y: 32 }, { steps: 4, ms: 30 })
    await sleep(150)
    const more = await cardRect(b.page, cid)
    check('첫 손가락은 계속 끎(+32,+32)', near(more.x - held.x, 32, 1.5) && near(more.y - held.y, 32, 1.5), { held, more })
    await b.f.up(1)
    await sleep(1200)
    const c = await getCard(cid)
    check('첫 손가락을 떼면 평소처럼 놓임: 맞춤 풀림 · 256x176', c.snap === null && c.w === SZ.w && c.h === SZ.h, { snap: c.snap, ...pick(c) })
    check('  자리 = 끌던 자리(격자)', near(c.x, more.x, GRID / 2 + 1) && near(c.y, more.y, GRID / 2 + 1), { more, c: pick(c) })
    await b.f.move(2, { x: 60, y: 60 }, { steps: 6, ms: 30 })
    await b.f.up(2)
    await sleep(600)
    check('  남은 손가락을 움직여 떼도 그대로', same(pick(await getCard(cid)), pick(c)), pick(await getCard(cid)))
  })
  await closeT()

  await step('13 맞춤 미리보기 중 둘째 손가락 = 미리보기 사라짐, 그 자리에 놓고 크기 조절', async () => {
    const Z = { x: 640, y: 128, w: 576, h: 448 }
    const b = await folderBoard('preview', [[96, 300]], async (h) => (await mkZone(h, Z, '미리보기 구역'), {}))
    const cid = b.cards[0].id
    const from = await grabOf(b.page, cid)
    await dragFrom(b.f, from, { x: Z.x + 5 - from.x, y: Z.y + Z.h / 2 - from.y })
    await sleep(900)
    const state = () => b.page.locator('[data-zone-snap]').first().getAttribute('data-zone-snap', { timeout: 500 }).catch(() => null)
    check('(준비) 왼쪽 벽에 머물러 미리보기 armed', (await state()) === 'armed', await state())
    const held = await cardRect(b.page, cid)
    const p = b.f.at(1)
    await b.f.down(2, { x: p.x + 200, y: p.y + 150 })
    await sleep(300)
    check('둘째 손가락 = 미리보기 사라짐', (await count(b.page, '[data-zone-snap]')) === 0, await state())
    await b.f.slow(2, { x: 80, y: 64 })
    await sleep(900) // 머묾 시계가 남아 있으면 여기서 미리보기가 다시 뜸
    check('  크기 조절 중에도 미리보기가 다시 안 뜸', (await count(b.page, '[data-zone-snap]')) === 0)
    await up2then1(b.f)
    const c = await getCard(cid)
    check('맞춰지지 않음(snap 없음)', c.snap === null, c.snap)
    check('그 자리(격자)에 크기 +64,+48', near(c.x, held.x, GRID / 2 + 1) && near(c.y, held.y, GRID / 2 + 1) && c.w === 320 && c.h === 224, { held, c: pick(c) })
    info(`13 구역 위에 놓인 뒤 zoneId=${c.zoneId}`)
    check('화면 = 서버', await screenIs(b.page, cid, pick(c)), { screen: await cardRect(b.page, cid), c: pick(c) })
  })
  await closeT()

  await step('14 조작 방문자: 제 구역에서 크기 조절 됨 · 구역 밖으로 끌어낸 중 둘째 손가락 = 제자리·알림', async () => {
    const bAcc = await account('b')
    const h = await newBoard('f6ct-visit')
    const z = await mkZone(h, { x: 256, y: 160, w: 640, h: 448 }, '방문 구역')
    await putMembers(z.id, [{ userId: bAcc.uid, level: 20 }])
    const HOME = { x: 416, y: 288, ...SZ }
    const vc = await mkCard(h, HOME.x, HOME.y)
    const pg = await openT(bAcc.state, 'size-visitor')
    const lg = reqLog(pg)
    await goBoard(pg, h, '0,0,1', [vc.id])
    await sleep(600)
    const fg = await fingers(pg)
    const grab = { x: HOME.x + 60, y: HOME.y + 16 }
    await dragFrom(fg, grab, { x: 48, y: 32 })
    let p = fg.at(1)
    await fg.down(2, { x: p.x + 150, y: p.y + 150 })
    await sleep(200)
    await fg.slow(2, { x: 80, y: 64 })
    check('크기 표시가 뜸', (await tagCount(pg)) === 1)
    await up2then1(fg)
    let c = await getCard(vc.id)
    check('구역 안 = 자리 +48,+32(격자) · 크기 320x224', c.x === 464 && c.y === 320 && c.w === 320 && c.h === 224, pick(c))
    check('  PATCH = 자리 -> 크기', geo(lg).length === 2 && keys(geo(lg)[1]) === 'h,w,x,y', geo(lg))

    await patchCard(vc.id, HOME)
    await screenIs(pg, vc.id, HOME)
    await sleep(300)
    lg.length = 0
    await dragFrom(fg, grab, { x: 600, y: 0 })
    check('(준비) 구역 밖으로 끌어낸 표시([data-card-out])', (await count(pg, '[data-card-out]')) === 1)
    p = fg.at(1)
    await fg.down(2, { x: p.x - 300, y: p.y + 200 })
    await sleep(500)
    const text = await pg.locator('.MuiSnackbarContent-message').first().innerText({ timeout: 3000 }).catch(() => '')
    check('알림 "구역 밖으로는 주인만 꺼낼 수 있습니다"', text.includes('구역 밖으로는 주인만 꺼낼 수 있습니다'), text)
    check('카드가 제자리로 · 구역 밖 표시 없어짐', !!(await screenIs(pg, vc.id, HOME)) && (await count(pg, '[data-card-out]')) === 0, await cardRect(pg, vc.id))
    await fg.slow(2, { x: -80, y: 64 })
    await fg.move(1, { x: 40, y: 40 }, { steps: 4, ms: 30 })
    await sleep(200)
    check('  이어 손가락을 움직여도 크기·자리 그대로(크기 표시 없음)', same(await cardRect(pg, vc.id), HOME, 1.5) && (await tagCount(pg)) === 0, await cardRect(pg, vc.id))
    await up2then1(fg)
    c = await getCard(vc.id)
    check('서버 = 처음 자리·크기, 자리·크기 요청 없음', same(pick(c), HOME) && geo(lg).length === 0, { c: pick(c), geo: geo(lg) })
  })
  await closeT()

  await step('15 선택 모드에서 고른 여럿을 끄는 중 둘째 손가락 = 크기 조절 없음', async () => {
    const b = await folderBoard('select', [[96, 96], [480, 96]])
    const [c1, c2] = b.cards.map((c) => c.id)
    check('(준비) 메뉴로 선택 모드', (await menuPick(b.page, '선택 모드')) && (await count(b.page, '[data-sel-pill]')) === 1)
    for (const cid of [c1, c2]) {
      await b.f.tap(await grabOf(b.page, cid))
      await sleep(500)
    }
    const n = () => b.page.locator('[data-sel-pill] [data-sel-count]').getAttribute('data-sel-count').then(Number)
    check('(준비) 2장 고름', (await n()) === 2, await n())
    b.log.length = 0
    await dragFrom(b.f, await grabOf(b.page, c1), { x: 48, y: 160 })
    const p = b.f.at(1)
    await b.f.down(2, { x: p.x + 200, y: p.y + 200 })
    await sleep(200)
    await b.f.slow(2, { x: 80, y: 64 })
    check('크기 표시 없음', (await tagCount(b.page)) === 0)
    await up2then1(b.f)
    const k1 = await getCard(c1), k2 = await getCard(c2)
    check('둘 다 같이 옮겨짐(+48,+160), 크기 그대로', same(pick(k1), { x: 144, y: 256, ...SZ }) && same(pick(k2), { x: 528, y: 256, ...SZ }), { k1: pick(k1), k2: pick(k2), log: b.log })
    await b.page.keyboard.press('Escape')
    await sleep(300)
    // 이동 모드 = 카드 끌기 자체가 없음
    check('(준비) 메뉴로 이동 모드', (await menuPick(b.page, '이동 모드')) && (await count(b.page, '[data-cam-pill]')) === 1)
    b.log.length = 0
    const w1 = pick(await getCard(c1))
    await dragFrom(b.f, await grabOf(b.page, c1), { x: 48, y: 48 })
    const q = b.f.at(1)
    await b.f.down(2, { x: q.x + 200, y: q.y + 200 })
    await sleep(100)
    await b.f.slow(2, { x: 80, y: 64 })
    check('이동 모드: 크기 표시 없음', (await tagCount(b.page)) === 0)
    await up2then1(b.f)
    check('이동 모드: 카드 자리·크기 그대로, 자리·크기 요청 없음', same(pick(await getCard(c1)), w1) && geo(b.log).length === 0, { w1, now: pick(await getCard(c1)), geo: geo(b.log) })
    await b.page.keyboard.press('Escape')
  })
  await closeT()
}

// ===================================================================== grab
// TD1(터치 헤더 바로 끌기): 낮은 배율에서 브라우저가 누름 대상을 옮긴 머리 띠 자리를 누르자마자 끎
const FOLD = { viewport: { width: 880, height: 1000 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'ko-KR' }
const LOW = 0.3
const DIST = 90 // 손가락이 가는 거리(화면 px)
const DIRS = [['오른쪽', 1, 0], ['아래', 0, 1], ['대각선', 0.8, 0.6]]

// 창 capture 기록(앱 코드보다 먼저 닮): pointerdown 대상·손가락 자리·그 대상의 쓸기 허용, pointercancel, click
function recorder() {
  window.__td = []
  const desc = (n) => {
    const parts = []
    for (let e = n, i = 0; e instanceof Element && i < 3; e = e.parentElement, i++) {
      const at = ['data-card-head', 'data-act', 'data-nav', 'data-dir-cell', 'data-board-scroll', 'data-board-ui', 'data-term-uid', 'data-board-item'].filter((a) => e.hasAttribute(a))
      const cls = typeof e.className === 'string' ? e.className.split(/\s+/).find((c) => /^(xterm|Mui(Button|IconButton|Input))/.test(c)) : ''
      const label = e.tagName === 'BUTTON' ? e.getAttribute('aria-label') || e.title || e.textContent.trim().slice(0, 12) : ''
      parts.push(e.tagName.toLowerCase() + (cls ? '.' + cls : '') + (at.length ? `[${at.join(',')}]` : '') + (label ? `"${label}"` : ''))
    }
    return parts.join(' < ')
  }
  // 크롬 방식: 조상으로 올라가며 touch-action 교집합, 스크롤 칸(auto·scroll)을 만나면 거기까지
  const pan = (n) => {
    let panX = true, panY = true
    for (let e = n; e instanceof Element; e = e.parentElement) {
      const cs = getComputedStyle(e), ta = cs.touchAction
      if (ta === 'none') panX = panY = false
      else if (ta !== 'auto' && ta !== 'manipulation') {
        if (!/pan-x|pan-left|pan-right/.test(ta)) panX = false
        if (!/pan-y|pan-up|pan-down/.test(ta)) panY = false
      }
      if (/(auto|scroll)/.test(cs.overflowX + cs.overflowY)) break
    }
    return { panX, panY }
  }
  window.addEventListener('pointerdown', (e) => {
    const t = e.target, under = document.elementFromPoint(e.clientX, e.clientY)
    window.__td.push({ k: 'down', target: desc(t), under: desc(under), shifted: !!under && t instanceof Element && !t.contains(under), onHead: !!under?.closest('[data-card-head]'), item: under?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null, ...pan(t) })
  }, true)
  for (const k of ['pointercancel', 'click']) window.addEventListener(k, (e) => window.__td.push({ k, target: desc(e.target) }), true)
}
const take = (page) => page.evaluate(() => window.__td.splice(0))

async function openFold(state, who, { nofix = false } = {}) {
  const ctx = await T.browser.newContext({ ...FOLD, storageState: state })
  CTXS.push(ctx)
  const hit = { n: 0 }
  // 대조: 고침의 판정 함수만 늘 false = 고치기 전 동작(내려받는 코드만 바꿈)
  if (nofix) {
    await ctx.route(/\/src\/board\/core\/gesture\.ts(\?|$)/, async (route) => {
      const res = await route.fetch()
      const body = (await res.text()).replace(/const holdsShifted = \(\) => \{/, (m) => (hit.n++, m + ' return false;'))
      await route.fulfill({ response: res, body })
    })
  }
  await ctx.addInitScript(recorder)
  const page = watch(await ctx.newPage(), who)
  setFocus(page)
  return { page, hit }
}

async function gGrab() {
  const a = await account('a')
  await ensureWorker(a)
  // 이름표가 머리 띠 오른쪽과 그 밑 경로 줄 단추를 덮음(NL3) -> 폴더 카드는 메뉴 줄을 아래로 두어 머리 띠 바로 밑 왼쪽에 쓸기 칸(목록)이 오게
  await a.api.must('PUT', '/settings/tileBarAt', { value: 'bottom' })
  const hash = await newBoard('f6ct-grab')
  const [sh] = await startShells(a, hash, [{ x: 416, y: 416 }])
  // 폴더 카드 목록이 넘치게
  const many = await mkNode(a.api, 'FOLDER', 'ct-many')
  for (let i = 1; i <= 90; i++) await mkNode(a.api, 'FOLDER', `칸${String(i).padStart(2, '0')}`, { parent: many })
  const folderCard = async (r) => (await mkCard(hash, r.x, r.y, r.w, r.h, { kind: 'folder', nodeId: many })).id
  // 30%에서 창 가장자리(밀기)에 안 닿는 자리
  const term = { name: 'terminal', ...sh, rect: { x: 416, y: 416, w: 720, h: 448 } }
  const fold = { name: 'folder', rect: { x: 416, y: 1120, w: 960, h: 416 } } // 이름표(오른쪽 위)에 안 덮이는 머리 띠 자리가 남게 넓힘
  const dev = { name: 'devnew', rect: { x: 1376, y: 416, w: 480, h: 432 } }
  fold.id = await folderCard(fold.rect)
  dev.id = (await devCard(hash, dev.rect)).id
  const cards = [term, fold, dev]
  for (const c of cards) await patchCard(c.id, c.rect)

  const { page } = await openFold(a.state, 'grab')
  let f = await fingers(page)
  const go = async (pg, zoom) => {
    await goBoard(pg, hash, `0,0,${zoom}`, cards.map((c) => c.id))
    await pg.waitForSelector(`${item(term.id)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => ((await termText(pg, term.uid)) ?? '').includes('f4$'), 12000)
    await sleep(1200)
  }
  const termPos = (pg) =>
    pg.evaluate((u) => {
      const b = window.__term.handleOf(u).term.buffer.active
      return { vy: b.viewportY, base: b.baseY, top: Math.round(document.querySelector(`[data-term-uid="${u}"]`)?.scrollTop ?? 0) }
    }, term.uid)
  const scrolled = (x, y) => x.vy !== y.vy || x.top !== y.top
  // 손가락 하나로 쓸기(d = 옮길 양)
  const swipe = async (fg, from, d) => {
    await fg.down(1, from)
    await fg.move(1, d, { steps: 10, ms: 20 })
    await fg.up(1)
    await sleep(1200) // 관성이 끝날 때까지
  }
  const swipeTerm = async (pg, fg, dy) => {
    const r = await box(pg, `${item(term.id)} .xterm-screen`)
    await swipe(fg, { x: r.x + r.w / 2, y: r.y + r.h * 0.3, r: 14 }, { x: 0, y: dy })
  }

  await step('0 (준비) 터미널에 스크롤백을 만듦', async () => {
    await go(page, 1)
    await page.evaluate((u) => window.__term.handleOf(u).term.focus(), term.uid)
    await page.keyboard.type('seq 1 200')
    await page.keyboard.press('Enter')
    await waitFor(async () => /199200/.test((await termText(page, term.uid)) ?? ''), 8000)
    await page.evaluate(() => document.activeElement?.blur())
    await go(page, LOW)
    const p = await termPos(page)
    check('30%: 터미널에 스크롤백이 있음(viewportY > 0)', p.vy > 0, p)
  })

  // ---- 1: 재현 조건(대상이 옮겨지고 그 대상에서 쓸기가 허용되는 자리)
  const spots = {}
  await step('1 머리 띠에서 옮겨지는 자리 찾기', async () => {
    for (const c of cards) {
      await resetCard(page, c.id, c.rect)
      const h = await box(page, headSel(c.id))
      const free = (await box(page, nameSel(c.id))).x - h.x // 이름표에 안 덮인 머리 띠 폭(왼쪽부터)
      const found = [], seen = []
      for (const r of [14, 26, 1]) {
        for (const fx of [0.12, 0.45, 0.65, 0.8, 0.95]) {
          const p = { x: h.x + free * fx, y: h.y + h.h / 2, r }
          await take(page)
          await f.down(1, p)
          await sleep(60)
          await f.cancel() // 탭이 되지 않게
          await sleep(150)
          const d = (await take(page)).find((e) => e.k === 'down')
          if (!d) continue
          if (d.shifted) seen.push(`${fx}/${r}:${d.target.split(' < ')[0]} x${+d.panX}y${+d.panY}`)
          const pans = c.name === 'terminal' || (d.panX && d.panY) // 터미널은 브라우저 쓸기 없음(PF8) = 옮겨지기만 하면 봄
          if (d.shifted && d.onHead && d.item === String(c.id) && pans && !found.some((s) => s.d.target === d.target)) found.push({ p, fx, r, d })
        }
      }
      spots[c.name] = found.slice(0, 2)
      info(`${c.name}: 머리 띠 높이 ${h.h.toFixed(1)}px · 쓸기 허용 칸으로 옮겨진 대상 ${found.length}종 ${JSON.stringify(found.map((s) => ({ fx: s.fx, r: s.r, target: s.d.target, x: s.d.panX, y: s.d.panY })))} · 옮겨진 전부 ${JSON.stringify(seen)}`)
      if (found.length) check(`${c.name}: 옮겨지는 + 쓸기 허용 자리 있음`, true)
      else skip(`${c.name}: 옮겨지는 + 쓸기 허용 자리`, '못 찾음 — 이 카드는 재현 조건이 없음')
    }
  })

  const drag = async (pg, fg, c, spot, ux, uy) => {
    await resetCard(pg, c.id, c.rect)
    const t0 = c === term ? await termPos(pg) : null
    await take(pg)
    await fg.down(1, spot.p)
    await fg.move(1, { x: ux * DIST, y: uy * DIST }, { steps: 9, ms: 16 }) // 누르자마자
    await sleep(300)
    const log = await take(pg)
    await fg.up(1)
    await sleep(800)
    const now = pick(await getCard(c.id))
    return { d: log.find((e) => e.k === 'down'), cancel: log.some((e) => e.k === 'pointercancel'), dx: now.x - c.rect.x, dy: now.y - c.rect.y, now, t0, t1: c === term ? await termPos(pg) : null }
  }

  // ---- 2·3: 누르자마자 끌기
  for (const c of cards) {
    await step(`2 ${c.name}: 옮겨진 자리를 누르자마자 ${DIST}px 끎`, async () => {
      for (const [i, spot] of (spots[c.name] ?? []).entries()) {
        for (const [how, ux, uy] of DIRS) {
          const v = await drag(page, f, c, spot, ux, uy)
          const name = `${c.name} 자리${i + 1}(${spot.fx}, r${spot.r}) ${how}`
          check(`${name}: 이 누름도 대상이 옮겨짐`, v.d?.shifted, v.d)
          check(`${name}: pointercancel 없음`, !v.cancel, v)
          check(`${name}: 카드가 끈 만큼(${Math.round((ux * DIST) / LOW)},${Math.round((uy * DIST) / LOW)}) 옮겨짐, 크기 그대로`, near(v.dx, (ux * DIST) / LOW, GRID) && near(v.dy, (uy * DIST) / LOW, GRID) && v.now.w === c.rect.w && v.now.h === c.rect.h, v)
          if (c === term) check(`3 ${name}: 터미널 스크롤 안 됨(viewportY·상자 스크롤 그대로)`, !scrolled(v.t0, v.t1) && v.t0.vy > 0, { before: v.t0, after: v.t1 })
        }
      }
    })
  }

  await step('(추가) 옮겨진 끌기 직후 같은 창에서 터미널 몸통 쓸기가 됨(남은 기록 없음)', async () => {
    await resetCard(page, term.id, term.rect)
    await tapSelect(page, term.id, { touch: true }) // TF: 안 고른 카드의 몸통 쓸기 = 카메라 -> 먼저 고름
    const s0 = await termPos(page)
    await swipeTerm(page, f, 60)
    const s1 = await termPos(page)
    check('30%: 몸통을 세로로 쓸면 스크롤됨, 카드 그대로', scrolled(s0, s1) && same(pick(await getCard(term.id)), term.rect), { s0, s1 })
  })

  // ---- 5·6: 100% (카드를 하나씩 화면 안으로, 나머지는 멀리)
  const solo = async (c) => {
    for (const [i, o] of cards.entries()) if (o !== c) await patchCard(o.id, { x: 3000, y: 96 + i * 600 })
    await patchCard(c.id, { x: 96, y: 96 })
    await goBoard(page, hash, '0,0,1', [c.id])
    await page.waitForSelector(headSel(c.id))
    await sleep(1200)
  }

  await step('5a 100%: 터미널 몸통 세로 쓸기 = 터미널 스크롤', async () => {
    await solo(term)
    await waitFor(async () => ((await termText(page, term.uid)) ?? '').includes('f4$'), 12000)
    await tapSelect(page, term.id, { touch: true }) // TF: 먼저 고름
    const s0 = await termPos(page), k0 = await settleCam(page), c0 = pick(await getCard(term.id))
    await take(page)
    await swipeTerm(page, f, 150)
    const log = await take(page)
    const s1 = await termPos(page), k1 = await settleCam(page)
    check('터미널이 스크롤됨', s0.vy > 0 && scrolled(s0, s1), { s0, s1, d: log.find((e) => e.k === 'down') })
    check('  보드·카드는 안 움직임', same(pick(await getCard(term.id)), c0) && near(k0.tx, k1.tx, 1) && near(k0.ty, k1.ty, 1), { k0, k1 })
  })

  await step('5b 100%: 폴더 카드 목록 쓸기 = 목록 스크롤', async () => {
    await solo(fold)
    const scroller = page.locator(`${item(fold.id)} [data-dir-cell]`).first().locator('xpath=ancestor::*[@data-board-scroll][1]')
    await scroller.waitFor()
    await tapSelect(page, fold.id, { touch: true }) // TF: 먼저 고름
    const m = await scroller.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight, top: e.scrollTop }))
    check('(전제) 목록이 넘침', m.sh > m.ch + 40, m)
    const b = await scroller.boundingBox()
    const k0 = await settleCam(page), c0 = pick(await getCard(fold.id))
    await swipe(f, { x: b.x + b.width / 2, y: b.y + b.height * 0.8, r: 14 }, { x: 0, y: -b.height * 0.6 })
    const top = await scroller.evaluate((e) => e.scrollTop), k1 = await settleCam(page)
    check('목록이 스크롤됨', top > 20, { top, m })
    check('  보드·카드는 안 움직임', same(pick(await getCard(fold.id)), c0) && near(k0.tx, k1.tx, 1) && near(k0.ty, k1.ty, 1), { k0, k1 })
  })

  await step('6 100%: 머리 띠 끌기(대상 안 옮겨짐)', async () => {
    for (const c of cards) {
      await solo(c)
      const h = await box(page, headSel(c.id))
      const c0 = pick(await getCard(c.id))
      await take(page)
      await f.down(1, { x: h.x + h.w * 0.45, y: h.y + h.h / 2, r: 14 })
      await f.move(1, { x: 90, y: 60 }, { steps: 9, ms: 16 })
      await sleep(300)
      const log = await take(page)
      await f.up(1)
      await sleep(800)
      const now = pick(await getCard(c.id)), d = log.find((e) => e.k === 'down')
      check(`${c.name}: 대상 안 옮겨짐 · pointercancel 없음`, d && !d.shifted && !log.some((e) => e.k === 'pointercancel'), d)
      check(`  ${c.name}: 카드가 (90,60) 옮겨짐`, near(now.x - c0.x, 90, GRID) && near(now.y - c0.y, 60, GRID), { c0, now })
    }
    for (const c of cards) await patchCard(c.id, c.rect)
  })

  // ---- 7: 옮겨진 자리로 끄는 중 둘째 손가락 = TR1
  await step('7 30%: 옮겨진 자리를 끄는 중 둘째 손가락 = 크기 조절', async () => {
    const spot = spots.terminal?.[0]
    if (!spot) return skip('둘째 손가락 크기 조절', '터미널에 옮겨지는 자리가 없음')
    await go(page, LOW)
    await resetCard(page, term.id, term.rect)
    const r0 = await cardRect(page, term.id)
    await take(page)
    await f.down(1, spot.p)
    await f.move(1, { x: 48, y: 48 }, { steps: 6, ms: 16 })
    await sleep(100)
    check('(준비) 첫 손가락 = 카드 가로 왼쪽 절반(TR2 왼쪽 위 고정)', spot.p.x < r0.x + r0.w / 2, { p: spot.p, r0 })
    const a1 = f.at(1)
    const p2 = { x: a1.x + 40, y: a1.y + 60, r: 14 }
    check('(준비) 둘째 손가락 = 끌고 온 카드 몸통 자리', p2.x > r0.x + 48 && p2.x < r0.x + 48 + r0.w && p2.y > r0.y + 48 && p2.y < r0.y + 48 + r0.h, { p2, r0 })
    await f.down(2, p2)
    await sleep(150)
    await f.slow(2, { x: 80, y: 0 })
    await sleep(200)
    const tags = await tagCount(page)
    await f.up(2)
    await sleep(350)
    await f.up(1)
    await sleep(1000)
    const log = await take(page)
    const c = pick(await getCard(term.id)), first = log.find((e) => e.k === 'down')
    check('첫 누름은 대상이 옮겨진 누름', first?.shifted, first)
    check('크기 표시가 떴음 · pointercancel 없음', tags === 1 && !log.some((e) => e.k === 'pointercancel'), { tags, log })
    check('자리 = +160,+160, 폭 +(80-16)/0.3 쯤, 높이 그대로', near(c.x, term.rect.x + 160, GRID) && near(c.y, term.rect.y + 160, GRID) && near(c.w, term.rect.w + 213, GRID) && c.h === term.rect.h, c)
  })

  // ---- 4: 옮겨진 자리 탭(안 끎). click은 대조 창과 견줌
  const clicks = {}
  const state = async (c) => {
    const k = await getCard(c.id)
    return JSON.stringify([k.kind, k.nodeId, k.state])
  }
  const tapSpot = async (pg, fg, c) => {
    const spot = spots[c.name][0]
    for (const o of cards) await patchCard(o.id, o.rect)
    const other = cards.find((o) => o !== c)
    await patchCard(other.id, { front: true })
    await go(pg, LOW) // 앞 탭이 연 팝업·입력 상태를 남기지 않음
    await resetCard(pg, c.id, c.rect)
    await sleep(500)
    const before = await state(c)
    await take(pg)
    await fg.down(1, spot.p)
    await sleep(60)
    await fg.up(1)
    await sleep(1000)
    const log = await take(pg)
    // 탭이 연 것(메뉴·팝업)
    const popup = await pg.evaluate(() => [...document.querySelectorAll('.MuiPopover-root, .MuiMenu-root, .MuiPopper-root, .MuiDialog-root')].map((e) => `${e.className.split(' ').find((c) => /^Mui/.test(c))}:${e.innerText.replace(/\s+/g, ' ').slice(0, 60)}`))
    await pg.evaluate(() => document.activeElement?.blur())
    const after = await state(c)
    const zs = await Promise.all(cards.map(async (o) => [o.name, (await getCard(o.id)).z]))
    const r = { d: log.find((e) => e.k === 'down'), clicks: log.filter((e) => e.k === 'click').map((e) => e.target), changed: before !== after, popup, before, after, z: Object.fromEntries(zs), alive: (await count(pg, item(c.id))) >= 1 }
    // 탭이 카드 속(보는 폴더 등)을 바꿨으면 같은 모양의 새 카드로(다음 창이 같은 자리를 누르게)
    if (r.changed && c === fold) {
      allow(new RegExp(`status of 404 .*/api/cards/${c.id}$`))
      await A().call('DELETE', `/cards/${c.id}`)
      c.id = await folderCard(c.rect)
      await sleep(1000)
    }
    return r
  }
  await step('4 옮겨진 자리 탭 = 맨 앞, 카드 그대로', async () => {
    await go(page, LOW)
    for (const c of cards) {
      if (!spots[c.name]?.length) continue
      const errs = unexpectedErrors().length
      const r = await tapSpot(page, f, c)
      clicks[c.name] = r.clicks
      check(`${c.name}: 이 탭도 대상이 옮겨진 누름`, r.d?.shifted && r.d.item === String(c.id), r.d)
      check(`  ${c.name}: 탭한 카드가 맨 앞 z`, Object.entries(r.z).every(([n, z]) => n === c.name || r.z[c.name] > z), r.z)
      check(`  ${c.name}: 카드가 그대로 있음 · 콘솔 오류 없음`, r.alive && unexpectedErrors().length === errs, { r, errs: unexpectedErrors().slice(errs) })
      info(`${c.name} 탭: pointerdown 대상 ${r.d?.target} (옮겨짐 ${r.d?.shifted}) · click ${JSON.stringify(r.clicks)} · 카드 내용 ${r.changed ? `바뀜 ${r.before} -> ${r.after}` : '그대로'} · 열린 팝업 ${JSON.stringify(r.popup)}`)
    }
  })

  // ---- 대조: 고침을 뺀 코드에서 같은 자리
  await closeT()
  await step('대조(고침 뺀 코드): 같은 자리 가로 끌기는 끊기고, 탭의 click은 같음', async () => {
    const { page: old, hit } = await openFold(a.state, 'grab-nofix', { nofix: true })
    const fg = await fingers(old)
    for (const c of cards) await patchCard(c.id, c.rect)
    await go(old, LOW)
    check('(준비) 대조 창에 고침을 끈 코드가 나감', hit.n === 1, hit)
    for (const c of cards) {
      const spot = spots[c.name]?.[0]
      if (!spot) continue
      const v = await drag(old, fg, c, spot, 1, 0)
      // 터미널은 브라우저 쓸기를 안 쓰므로(PF8, 12-30) TD1 고침 없이도 안 끊김
      if (c === term) check(`${c.name}: TD1 고침이 없어도 pointercancel 없음, 카드가 끝까지 옴`, !v.cancel && near(v.dx, DIST / LOW, GRID), v)
      else check(`${c.name}: 고치기 전 = pointercancel, 카드가 끝까지 안 옴`, v.cancel && v.dx < (DIST / LOW) * 0.6, v)
      info(`대조 ${c.name} 오른쪽 끌기: cancel ${v.cancel}, 옮겨진 양 ${v.dx},${v.dy}`)
      if (c === term) {
        const w = await drag(old, fg, c, spot, 0, 1)
        info(`대조 terminal 아래 끌기: cancel ${w.cancel}, 옮겨진 양 ${w.dx},${w.dy}, 터미널 스크롤 ${JSON.stringify(w.t0)} -> ${JSON.stringify(w.t1)}`)
        await resetCard(old, c.id, c.rect) // 옮겨진 채 두면 폴더 카드를 덮음
      }
    }
    for (const c of cards) {
      if (!spots[c.name]?.length) continue
      const r = await tapSpot(old, fg, c)
      check(`${c.name}: 탭의 click(대상) = 고치기 전과 같음`, clicks[c.name] !== undefined && JSON.stringify(clicks[c.name]) === JSON.stringify(r.clicks) && r.d?.shifted, { fixed: clicks[c.name], before: r.clicks, d: r.d })
    }
  })
  await a.api.must('PUT', '/settings/tileBarAt', { value: 'top' })
  await closeT()
}

// ===== 실행 =====
const GROUPS = [
  ['tag', 'ct-tag', 'NL1(이름표로 끌기)', gTag],
  ['size', 'ct-size', 'TR1(두 손가락 크기 조절)', gSize],
  ['grab', 'ct-grab', 'TD1(터치 헤더 바로 끌기)', gGrab],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const run = GROUPS.filter(([g]) => !ONLY.length || ONLY.includes(g))
for (const f of readdirSync(OUT5)) if (run.some(([, g]) => f.startsWith(`fail-${g}-`))) rmSync(join(OUT5, f))

let signaled = false
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => (signaled = true))
const hard = setTimeout(() => {
  console.log('시간 초과(20분) — 중단하고 정리')
  process.kill(process.pid, 'SIGTERM')
}, 20 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  // 새 vite의 첫 의존성 다듬기(새로고침)를 시험 밖에서 끝냄
  const warmCtx = await T.browser.newContext(PC)
  const warm = await warmCtx.newPage()
  for (let i = 0; i < 2; i++) {
    await warm.goto(WEB_URL + '/login')
    await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
    await sleep(1500)
  }
  await warmCtx.close()
  await account('a') // 첫 회원 = 탁자 주인

  for (const [, key, label, fn] of run) {
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeT()
    const bad = unexpectedErrors().filter((e) => e.group === key)
    check('콘솔 오류 없음', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }
  setGroup('error')
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  if (ERR.length) info(`콘솔 오류 원본 ${ERR.length}건`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeT()
  await within(T.browser?.close().catch(() => {}), 15000)
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', await waitFor(() => !dbExists(), 15000))
  }
}

// ---- 요약 ----
const n = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패')
for (const g of [...new Set(results.map((r) => r.group))]) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${n(r, 'PASS')} | ${n(r, 'FAIL')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${n(results, 'PASS')} · 실패 ${fails.length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 500) : ''}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT5}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
if (!signaled) process.exit(fails.length ? 1 : 0)
