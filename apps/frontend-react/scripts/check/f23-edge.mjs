// F23 시험: ED(카드 끝 걸림). 약속 = vault REF-edge-detent.md
// 격리 환경(임시 DB + supervisor + vite, f4-env.mjs). 개발 서버·8013은 안 건드림
// 실행: node scripts/check/f23-edge.mjs   환경변수: ONLY=drag,wheel,fling,fit,off,phone SUPERVISOR_PORT WEB_PORT F4_DB SUPERVISOR_BIN·WORKER_BIN KEEP=1
// 판정은 화면(카드 DOM 사각형·카메라)으로, 입력은 진짜 입력(page.mouse 끌기·휠, CDP 터치)만. 약속값은 앱 상수를 읽지 않고 여기 직접 적음. 스크린샷 = out/f23/
// 카드 자리만 API(PATCH)로 놓음(입력이 아니라 준비): 고른 채 선에서 정확히 떨어진 자리를 만들기 위해
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { EDGE_PX, ZOOM_PX } from './hold.mjs'
import { ERR, FIVE, T, allow, camOf, loginUI, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f23')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f))
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const VIEW = { width: 1400, height: 900 }
const PHONE = { width: 390, height: 844 }

// ===== 약속값(REF-edge-detent.md) =====
const BOTTOM = 32 // 아래 선 = 화면 아래에서 32px 위(옆·위 = 0)
const PUSH = EDGE_PX // 같은 쪽으로 이만큼까지 머물고 넘친 만큼만 이동(터치 확대 걸림은 ZOOM_PX로 따로)
const PROBE = 100 + Math.min(40, Math.floor(PUSH / 2)) // 95px 앞에서 미는 거리: 걸리면 선에 멈춰 있을 만큼
const REST = 400 // 이만큼 쉬면 누적을 잊음(ms)
const REARM = 24 // 선에서 이만큼 넘게 벗어난 적이 있어야 걸림
const PASS_V = 800 // 관성이 이 속도(px/s) 이상이면 지나감
const PAN = 0.32 // 휠 1px = 화면 0.32px(한 칸 32px, REF-wheel-pan.md). 띄엄띄엄 = 가속 없음
const WHEEL_GAP = 260 // 휠 사이: 200ms 넘음(가속 처음부터) · 400ms 안(걸림 누적 유지)
const KB = 340 // 흉내 낼 키보드 높이
const BZ = 0.5 // 기준 배율(터치 확대가 걸리는 지점)

// ===== 결과 =====
const results = []
const extras = []
let GROUP = 'setup'
let focus = null
let shotN = 0
const shots = []
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' && Math.abs(v) < 1e11 ? Math.round(v * 100) / 100 : v))
function setGroup(g) {
  GROUP = g
  setF4Group(g)
}
function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : fmt(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 700) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
const info = (text) => console.log(`NOTE  [${GROUP}] ${text}`)
const extra = (text) => {
  extras.push(`[${GROUP}] ${text}`)
  console.log(`약속밖  [${GROUP}] ${text}`)
}
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])

// ===== 창 =====
const CTXS = []
// 진동 가로채기 + 뗄 때 속도를 재려고 포인터 사건 기록(window 잡기 단계)
const INIT = () => {
  window.__vib = []
  Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: (p) => (window.__vib.push(p), true) })
  window.__mv = []
  window.__wheel = 0
  window.addEventListener('wheel', () => window.__wheel++, { capture: true, passive: true })
  for (const type of ['pointerdown', 'pointermove', 'pointerup']) window.addEventListener(type, (e) => window.__mv.push({ type, id: e.pointerId, t: e.timeStamp, x: e.clientX, y: e.clientY }), true)
}
async function open({ touch = false, viewport = VIEW } = {}) {
  const ctx = await T.browser.newContext({ viewport, locale: 'ko-KR', storageState: T.state, ...(touch && { hasTouch: true, isMobile: true }) })
  CTXS.push(ctx)
  await ctx.addInitScript(INIT)
  const page = watch(await ctx.newPage(), touch ? 'touch' : 'pc')
  page.setDefaultTimeout(10000)
  page.dev = { touch }
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
async function step(name, fn, limit = 180_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
    await within(focus?.keyboard.up('Shift').catch(() => {}), 2000)
    await within(focus?.keyboard.up('Control').catch(() => {}), 2000)
    await within(focus?.mouse.up().catch(() => {}), 2000)
  }
  await closeAll()
}

// ===== API =====
const must = (m, p, b) => T.A.must(m, p, b)
const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
async function mkBoard(name, cards) {
  const hash = (await must('POST', '/boards', { name })).hash
  const root = (await must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await patchCard(root.id, { x: -20000, y: -20000 })
  const b = { hash, R: root.id, ids: [root.id], geo: {} }
  for (const [key, [x, y, w, h]] of Object.entries(cards)) {
    const node = await mkNode(T.A, 'FOLDER', `${name}-${key}`)
    const c = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: node, parentId: root.id })
    await patchCard(c.id, { x, y, w, h })
    b.geo[c.id] = { x, y, w, h }
    b[key] = c.id
    b.ids.push(c.id)
  }
  return b
}

// ===== 화면 =====
const item = (id) => `[data-board-item="${id}"]`
const rect = (page, id) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom } : null
  }, item(id))
const near = (a, b, tol = 0.6) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const selected = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-board-item]')]
      .filter((it) => {
        const d = [...it.children].find((e) => getComputedStyle(e).borderStyle === 'solid' && getComputedStyle(e).pointerEvents === 'none' && !e.hasAttribute('data-board-mark'))
        return d && getComputedStyle(d).borderTopColor !== 'rgba(0, 0, 0, 0)'
      })
      .map((it) => it.getAttribute('data-board-item')),
  )
const onlySel = async (page, id) => fmt(await selected(page)) === fmt([String(id)])
const isBlank = (page, p) =>
  page.evaluate(({ x, y }) => {
    const h = document.elementFromPoint(x, y)
    return !!h?.closest('[data-board-host]') && !h.closest('[data-board-item], [data-board-ui]')
  }, p)
const vibs = (page) => page.evaluate(() => window.__vib.filter((v) => v === 10).length) // 걸림 진동 = 10(길게 누르기 진동은 15)
async function goBoard(page, b, cam) {
  focus = page
  await Promise.all(shots)
  for (const [id, g] of Object.entries(b.geo)) await patchCard(id, g) // 앞 단계가 옮긴 카드를 처음 자리로
  await page.goto(`${WEB_URL}/b/${b.hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of b.ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await sleep(500)
  await settleCam(page)
}
const headPoint = async (page, id, fx = 0.45) => {
  const r = await rect(page, id)
  return { x: r.x + r.w * fx, y: r.y + 7 }
}
// 머리 띠를 눌러 고름. 부모 라벨(1.5초 + 페이드)이 사라질 때까지 쉼
async function select(page, id, fx = 0.45) {
  const p = await headPoint(page, id, fx)
  if (page.dev.touch) await page.touchscreen.tap(p.x, p.y)
  else await page.mouse.click(p.x, p.y)
  await sleep(600)
  await settleCam(page)
  if (!(await onlySel(page, id))) throw new Error(`(준비) 카드 ${id}가 안 골라짐: ${fmt(await selected(page))}`)
  await sleep(1400)
}
async function unselect(page, at) {
  if (!(await isBlank(page, at))) throw new Error(`(준비) 빈 곳이 아님 ${fmt(at)}`)
  if (page.dev.touch) await page.touchscreen.tap(at.x, at.y)
  else await page.mouse.click(at.x, at.y)
  await sleep(700)
  if ((await selected(page)).length) throw new Error(`(준비) 고른 카드가 안 풀림: ${fmt(await selected(page))}`)
}
// 고른 상태 그대로 카드를 화면의 원하는 자리로(left|right, top|bottom = 화면 px)
async function place(page, id, at) {
  const r = await rect(page, id), k = await camOf(page)
  const left = at.left ?? (at.right !== undefined ? at.right - r.w : r.x)
  const top = at.top ?? (at.bottom !== undefined ? at.bottom - r.h : r.y)
  await patchCard(id, { x: Math.round((left - k.tx) / k.s), y: Math.round((top - k.ty) / k.s) })
  const ok = await waitFor(async () => {
    const q = await rect(page, id)
    return near(q.x, left, 1.2) && near(q.y, top, 1.2)
  }, 8000)
  await sleep(200)
  if (!ok) throw new Error(`(준비) 카드 자리를 못 놓음 ${fmt({ want: { left, top }, got: await rect(page, id) })}`)
}

// ===== 선 =====
const OUT_DIR = { left: -1, right: 1, top: -1, bottom: 1 } // 카드가 그 선 밖으로 나가는 쪽
const NAME = { left: '왼쪽', right: '오른쪽', top: '위', bottom: '아래' }
const isX = (line) => line === 'left' || line === 'right'
const lineAt = (page, line) => ({ left: 0, right: page.viewportSize().width, top: 0, bottom: page.viewportSize().height - BOTTOM })[line]
const edgeOf = (r, line) => ({ left: r.x, right: r.r, top: r.y, bottom: r.b })[line]
const off = async (page, id, line) => edgeOf(await rect(page, id), line) - lineAt(page, line) // 0 = 선에 딱
const vec = (line, s) => (isX(line) ? [s, 0] : [0, s])
// PC(1400x900) 작은 카드(240x208)용 자리: 선에서 o만큼(+ = 오른쪽·아래)
const posFor = (page, line, o) => {
  const at = lineAt(page, line) + o
  return isX(line) ? { [line]: at, top: 300 } : { [line]: at, left: 600 }
}
const spot = (line) => (isX(line) ? { x: 700, y: 720 } : { x: 300, y: 450 }) // 카드가 지나가지 않는 빈 바탕

// ===== 손 =====
// 누르고 by()로 옮김(놓기 전까지). 마우스: button = left(빈 바탕) | middle(어디서든 화면 이동)
async function grab(page, at, button = 'left') {
  if (button === 'left' && !(await isBlank(page, at))) throw new Error(`(준비) 끌기 시작점이 빈 곳이 아님 ${fmt(at)}`)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ button })
  const cur = { ...at }
  return {
    async by(dx, dy, { step = 10, pause = 18, lastPause = pause } = {}) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / step)), from = { ...cur }
      for (let i = 1; i <= n; i++) {
        cur.x = from.x + (dx * i) / n
        cur.y = from.y + (dy * i) / n
        await page.mouse.move(cur.x, cur.y)
        const p = i === n ? lastPause : pause
        if (p) await sleep(p)
      }
    },
    async up({ still = 100 } = {}) {
      if (still) await sleep(still) // 멈춘 뒤 뗌(50ms 넘게) = 관성 없음
      await page.mouse.up({ button })
      await sleep(60)
    },
  }
}
// 터치(CDP 실제 터치). n = 손가락 수(2 = 나란히 80px 떨어져 같이 움직임 = 두 손가락 이동)
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })) })
  return async (at, n = 1) => {
    if (!(await isBlank(page, at))) throw new Error(`(준비) 터치 시작점이 빈 곳이 아님 ${fmt(at)}`)
    const cur = { ...at }
    const pts = () => (n === 1 ? [cur] : [{ x: cur.x - 40, y: cur.y }, { x: cur.x + 40, y: cur.y }])
    await send('touchStart', pts())
    return {
      async by(dx, dy, { step = 10, pause = 18, lastPause = pause } = {}) {
        const c = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / step)), from = { ...cur }
        for (let i = 1; i <= c; i++) {
          cur.x = from.x + (dx * i) / c
          cur.y = from.y + (dy * i) / c
          await send('touchMove', pts())
          const p = i === c ? lastPause : pause
          if (p) await sleep(p)
        }
      },
      async up({ still = 100 } = {}) {
        if (still) await sleep(still)
        await send('touchEnd', [])
        await sleep(60)
      },
    }
  }
}
// 마지막 누름의 뗄 때 속도(px/s, 최근 80ms) — 시험 전제 확인용
const releaseSpeed = (page) =>
  page.evaluate(() => {
    const l = window.__mv
    const up = l.map((e) => e.type).lastIndexOf('pointerup')
    const id = l[up].id
    const own = l.slice(0, up).filter((e) => e.id === id)
    const moves = own.slice(own.map((e) => e.type).lastIndexOf('pointerdown') + 1)
    const b = moves.at(-1)
    const a = moves.find((m) => b.t - m.t <= 80)
    const dt = (b.t - a.t) / 1000
    return { vx: dt ? (b.x - a.x) / dt : 0, vy: dt ? (b.y - a.y) / dt : 0, still: l[up].t - b.t }
  })
const FAST = { step: 40, pause: 16, lastPause: 0 } // 약 2000px/s
const settleFling = async (page) => {
  await sleep(500)
  await settleCam(page, 8000)
  await sleep(300)
}
// 휠 한 번(커서는 at, 고른 카드 위가 아니어야 화면 이동)
async function wheel(page, at, dx, dy, gap = WHEEL_GAP) {
  await page.mouse.move(at.x, at.y)
  const n = await page.evaluate(() => window.__wheel)
  await page.mouse.wheel(dx, dy)
  await page.waitForFunction((n) => window.__wheel > n, n)
  await sleep(gap)
}
// 카드를 s(화면 px, + = 오른쪽·아래)만큼 옮기는 휠 = 반대 부호
const wheelBy = (page, line, at, px) => wheel(page, at, ...vec(line, -px / PAN))

// 고른 카드의 변을 선으로 밀기: 95px 떨어져 100(넘친 5 버림) -> PUSH(머묾) -> 10(10 지나감) -> 20
async function pushCase(page, id, line, way, hand = (at) => grab(page, at)) {
  const dir = way === 'out' ? OUT_DIR[line] : -OUT_DIR[line]
  await place(page, id, posFor(page, line, -dir * 95))
  const h = await hand(spot(line))
  const go = (px) => h.by(...vec(line, dir * px))
  await go(100)
  const a = await off(page, id, line)
  await go(PUSH)
  const b = await off(page, id, line)
  await go(10)
  const c = await off(page, id, line)
  await go(20)
  const d = await off(page, id, line)
  await h.up()
  const label = `${NAME[line]} 선 ${way === 'out' ? '나갈 때' : '들어올 때'}`
  check(`${label}: 선에 정확히 멈춤(넘친 5px 버림)`, near(a, 0), { a })
  check(`${label}: ${PUSH}px까지 머물고 넘은 만큼만 이동`, near(b, 0) && near(c, dir * 10) && near(d, dir * 30), { b, c, d, want: [0, dir * 10, dir * 30] })
}

// ===== 준비 =====
const S = {}
async function setup() {
  S.one = await mkBoard('f23-one', { F: [0, 0, 480, 416] })
  S.big = await mkBoard('f23-big', { L: [0, 0, 3200, 2400] })
  S.wide = await mkBoard('f23-wide', { W: [0, 0, 3200, 1000] })
  S.tall = await mkBoard('f23-tall', { H: [0, 0, 1000, 2400] })
  S.kl9 = await mkBoard('f23-kl9', { G: [0, 0, 1600, 1085] })
  S.arr = await mkBoard('f23-arr', { A: [0, 0, 480, 416], B: [4000, 0, 480, 416] })
  S.phone = await mkBoard('f23-phone', { P: [0, 0, 480, 416] })
}
const CAM1 = '600,300,0.5' // F = 화면 (600,300) 240x208
async function openOne(sel = true) {
  const page = await open()
  await goBoard(page, S.one, CAM1)
  if (sel) await select(page, S.one.F)
  return page
}

// 앞 걸림을 풂(밀어서 걸린 선은 떼어도 남음): 카드를 가운데로 옮긴 뒤 바탕을 조금 끌었다 제자리 = 카드가 바뀐 뒤의 이동에서 풀림
async function fresh(page) {
  await place(page, S.one.F, { left: 600, top: 300 })
  const h = await grab(page, { x: 300, y: 720 })
  await h.by(0, 20)
  await h.by(0, -20)
  await h.up()
}

// ============================================================ drag
async function gDrag() {
  const F = () => S.one.F

  await step('네 변 나가기·들어오기', async () => {
    const page = await openOne()
    for (const line of ['left', 'right', 'top', 'bottom']) for (const way of ['out', 'in']) await pushCase(page, F(), line, way)
    check('(끌기 뒤에도) 고른 카드 그대로', await onlySel(page, F()), await selected(page))
    check('PC에서는 걸림 진동 없음', (await vibs(page)) === 0, { n: await vibs(page) })
  })

  await step('반대쪽 40px · 지나갔다 돌아오면 다시 걸림', async () => {
    const page = await openOne()
    for (const line of ['left', 'right', 'top', 'bottom']) {
      const dir = OUT_DIR[line]
      await place(page, F(), posFor(page, line, -dir * 95))
      const h = await grab(page, spot(line))
      await h.by(...vec(line, dir * 100))
      const a = await off(page, F(), line)
      await h.by(...vec(line, -dir * PUSH))
      const b = await off(page, F(), line)
      await h.by(...vec(line, -dir * 10))
      const c = await off(page, F(), line)
      await h.up()
      check(`${NAME[line]} 선: 걸린 뒤 반대쪽도 ${PUSH}px까지 머물고 넘은 만큼만`, near(a, 0) && near(b, 0) && near(c, -dir * 10), { a, b, c, want: [0, 0, -dir * 10] })

      await place(page, F(), posFor(page, line, -dir * 95))
      const g = await grab(page, spot(line))
      await g.by(...vec(line, dir * 100))
      await g.by(...vec(line, dir * (PUSH + 30)))
      const p = await off(page, F(), line)
      await g.by(...vec(line, -dir * 40))
      const q = await off(page, F(), line)
      await g.up()
      check(`${NAME[line]} 선: 30px 지나간 뒤 돌아오면 같은 선에 다시 걸림`, near(p, dir * 30) && near(q, 0), { passed: p, back: q })
    }
  })

  await step('축 따로', async () => {
    const page = await openOne()
    await place(page, F(), { left: 95, top: 250 })
    const h = await grab(page, { x: 700, y: 650 })
    const r0 = await rect(page, F())
    await h.by(-100, 50)
    const r1 = await rect(page, F())
    await h.by(-30, 60)
    const r2 = await rect(page, F())
    await h.up()
    check('가로가 걸려도 세로는 그대로 움직임', near(r1.x, 0) && near(r1.y - r0.y, 50) && near(r2.x, 0) && near(r2.y - r0.y, 110), { r0, r1, r2 })

    await place(page, F(), { left: 600, top: 95 })
    const g = await grab(page, { x: 300, y: 600 })
    const s0 = await rect(page, F())
    await g.by(60, -100)
    const s1 = await rect(page, F())
    await g.by(70, -30)
    const s2 = await rect(page, F())
    await g.up()
    check('세로가 걸려도 가로는 그대로 움직임', near(s1.y, 0) && near(s1.x - s0.x, 60) && near(s2.y, 0) && near(s2.x - s0.x, 130), { s0, s1, s2 })

    await place(page, F(), { left: 95, bottom: VIEW.height - BOTTOM - 95 })
    const i = await grab(page, { x: 700, y: 400 })
    await i.by(-100, 100)
    const t1 = await rect(page, F())
    await i.by(-30, 30)
    const t2 = await rect(page, F())
    await i.up()
    check('대각선으로 모서리에 두 축 다 걸림', near(t1.x, 0) && near(t1.b, VIEW.height - BOTTOM) && near(t2.x, 0) && near(t2.b, VIEW.height - BOTTOM), { t1, t2 })
  })

  await step('출발: 24px', async () => {
    const page = await openOne()
    for (const line of ['left', 'bottom']) {
      const dir = OUT_DIR[line], n = NAME[line]
      const run = async (dist, moves) => {
        await fresh(page)
        await place(page, F(), posFor(page, line, -dir * dist))
        const o0 = await off(page, F(), line)
        const h = await grab(page, spot(line))
        const seen = []
        for (const m of moves) {
          await h.by(...vec(line, dir * m))
          seen.push(await off(page, F(), line))
        }
        await h.up()
        return { o0, seen }
      }
      const a = await run(0, [20])
      check(`${n} 선 위에서 새로 누르면 바로 움직임(나가는 쪽)`, near(a.seen[0], dir * 20), a)
      const b = await run(0, [-20])
      check(`${n} 선 위에서 새로 누르면 바로 움직임(들어오는 쪽)`, near(b.seen[0], -dir * 20), b)
      const c = await run(REARM - 4, [40])
      check(`${n} 선에서 20px에서 누르면 안 걸리고 지나감`, near(c.seen[0], c.o0 + dir * 40), c)
      const d = await run(REARM + 6, [40])
      check(`${n} 선에서 30px에서 누르면 걸림`, near(d.seen[0], 0), d)
      const e = await run(0, [-30, 40])
      check(`${n} 선 위에서 30px 벗어났다 돌아오면 걸림`, near(e.seen[0], -dir * 30) && near(e.seen[1], 0), e)
      const f = await run(0, [-20, 30])
      check(`${n} 선 위에서 20px만 벗어났다 돌아오면 안 걸림`, near(f.seen[0], -dir * 20) && near(f.seen[1], dir * 10), f)
    }
  })

  await step('0.4초 쉼(끌기 중)', async () => {
    const page = await openOne()
    await place(page, F(), { left: 95, top: 300 })
    const h = await grab(page, { x: 900, y: 720 })
    const most = Math.round(PUSH * 0.75) // 두 번 합치면 문턱을 넘는 양
    await h.by(-100, 0)
    await h.by(-most, 0)
    await sleep(REST + 250)
    await h.by(-most, 0)
    const a = await off(page, F(), 'left')
    await h.by(-(PUSH - most + 10), 0)
    const b = await off(page, F(), 'left')
    await h.up()
    check(`누른 채 0.4초 넘게 쉬면 누적을 잊음(${most} + 쉼 + ${most} = 머묾, 다시 ${PUSH} 넘으면 지나감)`, near(a, 0) && near(b, -10), { a, b })
  })

  await step('걸린 뒤 떼고 다시 밀기', async () => {
    const page = await openOne()
    for (const line of ['left', 'right', 'top', 'bottom']) {
      const dir = OUT_DIR[line], at = spot(line), n = NAME[line]
      // 선에 건 뒤 천천히 뗌
      const stick = async () => {
        await fresh(page)
        await place(page, F(), posFor(page, line, -dir * 95))
        const h = await grab(page, at)
        await h.by(...vec(line, dir * 100))
        await h.up()
        const o = await off(page, F(), line)
        if (!near(o, 0)) throw new Error(`(준비) 선에 안 걸림 ${o}`)
      }
      const again = async (...moves) => {
        const h = await grab(page, at)
        const seen = []
        for (const px of moves) {
          await h.by(...vec(line, px))
          seen.push(await off(page, F(), line))
        }
        await h.up()
        return seen
      }
      await stick()
      const a = await again(dir * (PUSH - 10))
      const b = await again(dir * (PUSH - 10), dir * 20)
      check(`${n} 선: 떼고 다시 같은 쪽 = ${PUSH}px까지 걸림, 누를 때마다 0부터`, near(a[0], 0) && near(b[0], 0) && near(b[1], dir * 10), { a, b })
      await stick()
      const c = await again(-dir * (PUSH - 10))
      const d = await again(-dir * PUSH, -dir * 10)
      check(`${n} 선: 떼고 다시 반대쪽 = 똑같이 ${PUSH}px까지 걸림`, near(c[0], 0) && near(d[0], 0) && near(d[1], -dir * 10), { c, d })
      for (const [way, sign] of [['같은 쪽', dir], ['반대쪽', -dir]]) {
        await stick()
        const h = await grab(page, at)
        await h.by(...vec(line, sign * 120), FAST)
        await h.up({ still: 0 })
        const v = await releaseSpeed(page)
        await settleFling(page)
        const o = await off(page, F(), line)
        check(`${n} 선: 걸린 채 다시 눌러 ${way}으로 빠르게 튕겨도(120px) 안 빠져나감`, Math.abs(isX(line) ? v.vx : v.vy) > 1000 && near(o, 0), { v, o })
      }
    }
    // 카드가 다른 방법으로 바뀌면 풀림
    await fresh(page)
    await place(page, F(), { left: 95, top: 300 })
    const h = await grab(page, { x: 900, y: 720 })
    await h.by(-100, 0)
    await h.up()
    await place(page, F(), { left: 10, top: 300 })
    const g = await grab(page, { x: 900, y: 720 })
    await g.by(-40, 0)
    const o = await off(page, F(), 'left')
    await g.up()
    check('걸린 뒤 카드 자리가 바뀌면 걸림이 풀림(선에서 10px에서 바로 움직임)', near(o, -30), { o })
  }, 300_000)

  await step('화면보다 큰 카드', async () => {
    const page = await open()
    await goBoard(page, S.big, '100,100,0.5')
    const L = S.big.L
    await select(page, L, 0.3)
    const r = await rect(page, L)
    check('(준비) 큰 카드가 화면보다 큼', r.w > VIEW.width && r.h > VIEW.height, r)
    const bottom = VIEW.height - BOTTOM

    await place(page, L, { left: 95, top: -100 })
    const h = await grab(page, { x: 700, y: 450 }, 'middle')
    await h.by(-100, 0)
    const a = await rect(page, L)
    await h.by(-PUSH, 0)
    const b = await rect(page, L)
    await h.by(-10, 0)
    const c = await rect(page, L)
    await h.by(-195, 0) // 남은 190 + 넘침 5(버림)
    const d = await rect(page, L)
    await h.by(-PUSH, 0)
    const e = await rect(page, L)
    await h.by(-10, 0)
    const f = await rect(page, L)
    await h.up()
    check(`큰 카드: 왼쪽 선(나갈 때)에 걸리고 ${PUSH}px 뒤 지나감`, near(a.x, 0) && near(b.x, 0) && near(c.x, -10), { a: a.x, b: b.x, c: c.x })
    check('큰 카드: 이어서 오른쪽 선(들어올 때)에도 걸림', near(d.r, VIEW.width) && near(e.r, VIEW.width) && near(f.r, VIEW.width - 10), { d: d.r, e: e.r, f: f.r })

    await place(page, L, { left: -100, top: 95 })
    const g = await grab(page, { x: 700, y: 700 }, 'middle')
    await g.by(0, -100)
    const i = await rect(page, L)
    await g.by(0, -(PUSH + 10))
    const j = await rect(page, L)
    await g.by(0, -330)
    const k = await rect(page, L)
    await g.by(0, -20)
    const l = await rect(page, L)
    await g.up()
    check(`큰 카드: 위 선(나갈 때)에 걸리고 ${PUSH}px 뒤 지나감`, near(i.y, 0) && near(j.y, -10), { i: i.y, j: j.y })
    check('큰 카드: 이어서 아래 선(들어올 때)에도 걸림', near(k.b, bottom) && near(l.b, bottom), { k: k.b, l: l.b })

    await place(page, L, { left: -100, bottom: bottom - 95 })
    const m = await grab(page, { x: 700, y: 250 }, 'middle')
    await m.by(0, 100)
    const n = await rect(page, L)
    await m.by(0, PUSH + 10)
    const o = await rect(page, L)
    await m.by(0, 330)
    const p = await rect(page, L)
    await m.up()
    check('큰 카드: 아래 선(들어온 쪽에서)·위 선(반대 방향)에도 걸림', near(n.b, bottom) && near(o.b, bottom + 10) && near(p.y, 0), { n: n.b, o: o.b, p: p.y })
  })
}

// ============================================================ wheel
async function gWheel() {
  const F = () => S.one.F

  await step('네 변 바탕 휠', async () => {
    const page = await openOne()
    for (const [line, way] of [['left', 'out'], ['right', 'out'], ['top', 'out'], ['bottom', 'out'], ['left', 'in'], ['bottom', 'in']]) {
      const dir = way === 'out' ? OUT_DIR[line] : -OUT_DIR[line], at = spot(line)
      await place(page, F(), posFor(page, line, -dir * 95))
      await sleep(500)
      const w = (px) => wheelBy(page, line, at, dir * px)
      await w(32)
      await w(32)
      const free = await off(page, F(), line)
      await w(32) // 95 -> 96 = 1px 넘침
      const a = await off(page, F(), line)
      for (let rest = PUSH; rest > 0; rest -= 32) await w(Math.min(32, rest))
      const b = await off(page, F(), line)
      await w(8)
      const c = await off(page, F(), line)
      await w(32)
      const d = await off(page, F(), line)
      const label = `휠 ${NAME[line]} 선 ${way === 'out' ? '나갈 때' : '들어올 때'}`
      check(`${label}: 선에 정확히 멈춤`, near(free, -dir * 31) && near(a, 0), { free, a })
      check(`${label}: ${PUSH}px까지 머물고 넘은 만큼만`, near(b, 0) && near(c, dir * 8) && near(d, dir * 40), { b, c, d, want: [0, dir * 8, dir * 40] })
    }
    check('(휠 뒤에도) 고른 카드 그대로', await onlySel(page, F()), await selected(page))
  })

  await step('0.4초 쉼 · 반대쪽 · 축 · 지나갔다 돌아오기', async () => {
    const page = await openOne()
    const at = spot('left')
    const stick = async () => {
      await place(page, F(), { left: 95, top: 300 })
      await sleep(600)
      for (let i = 0; i < 3; i++) await wheel(page, at, 100, 0)
      const a = await off(page, F(), 'left')
      if (!near(a, 0)) throw new Error(`(준비) 선에 안 걸림 ${a}`)
    }
    const times = async (n, dx, gap) => {
      for (let i = 0; i < n; i++) await wheel(page, at, dx, 0, gap)
    }
    const over = Math.floor(PUSH / 32) + 1 // 32px씩 이만큼이면 문턱을 넘음
    await stick()
    await times(over, 100)
    const a = await off(page, F(), 'left')
    check(`(대조) 쉬지 않고 32px씩 ${over}번 = ${32 * over - PUSH}px 지나감`, near(a, -(32 * over - PUSH)), { a })

    await stick()
    await times(over, 100, REST + 250)
    const b = await off(page, F(), 'left')
    check(`0.4초 넘게 쉬며 32px씩 ${over}번 = 누적을 잊어 계속 머묾`, near(b, 0), { b })

    await stick()
    await times(over - 1, -100)
    const c = await off(page, F(), 'left')
    await times(1, -100)
    const d = await off(page, F(), 'left')
    check(`휠: 반대쪽도 ${PUSH}px까지 머물고 넘은 만큼만`, near(c, 0) && near(d, 32 * over - PUSH), { c, d })

    await stick()
    const r0 = await rect(page, F())
    await wheel(page, at, 25, -75) // 합 100 = 가속 없음(가로+세로 속도로 가속이 정해짐)
    const r1 = await rect(page, F())
    check('휠: 가로가 걸려도 세로는 그대로', near(r1.x, 0) && near(r1.y - r0.y, 24), { r0, r1 })

    const far = Math.floor((PUSH + REARM) / 32) + 1 // 선에서 24px 넘게 지나가는 횟수
    await stick()
    await times(far, 100)
    const e = await off(page, F(), 'left')
    await times(Math.floor((32 * far - PUSH) / 32) + 1, -100) // 선을 다시 넘을 만큼
    const f = await off(page, F(), 'left')
    check('휠: 30px 넘게 지나간 뒤 돌아오면 다시 걸림', e < -REARM && near(f, 0), { e, f })
  })

  await step('출발: 휠', async () => {
    const page = await openOne()
    const at = spot('left')
    for (const [dist, caught] of [[REARM - 4, false], [REARM + 6, true]]) {
      // 새로 누름(빈 곳을 짧게 끌었다 제자리) = 걸림 상태 새로
      await place(page, F(), { left: dist, top: 300 })
      const h = await grab(page, at)
      await h.by(0, 20)
      await h.by(0, -20)
      await h.up()
      await sleep(500)
      const o0 = await off(page, F(), 'left')
      await wheel(page, at, 100, 0)
      const a = await off(page, F(), 'left')
      check(`휠: 선에서 ${dist}px에서 시작 = ${caught ? '걸림' : '안 걸림'}`, caught ? near(a, 0) : near(a, o0 - 32), { o0, a })
    }
  })

  await step('걸린 채 확대는 예전대로', async () => {
    const page = await open()
    await goBoard(page, S.one, '600,300,0.6') // 기준 배율(0.5)에서는 확대 자체의 걸림이 있어 떨어진 배율로
    await select(page, F())
    const at = spot('left')
    await place(page, F(), { left: 95, top: 300 })
    await sleep(500)
    for (let i = 0; i < 3; i++) await wheel(page, at, 100, 0)
    check('(준비) 선에 걸림', near(await off(page, F(), 'left'), 0))
    const k0 = await camOf(page)
    await page.keyboard.down('Control')
    await wheel(page, at, 0, -100, 400)
    await page.keyboard.up('Control')
    const k1 = await settleCam(page)
    check('걸린 채 Ctrl+휠 = 바로 확대(걸림이 확대를 막지 않음)', k1.s > k0.s * 1.01, { k0, k1 })
    await sleep(500)
    const o0 = await off(page, F(), 'left')
    await wheel(page, at, 100, 0)
    const o1 = await off(page, F(), 'left')
    check('확대로 카메라가 바뀐 뒤에는 걸림이 풀림(휠 한 칸이 바로 움직임)', near(o1 - o0, -32), { o0, o1 })
  })
}

// ============================================================ fling
async function gFling() {
  const F = () => S.one.F
  const SLOW = { step: 10, pause: 20, lastPause: 0 }
  // 빈 바탕에서 (dx, dy)를 끌고 멈추지 않고 뗌
  const flick = async (page, at, dx, dy, opt, button) => {
    const h = await grab(page, at, button)
    await h.by(dx, dy, opt)
    await h.up({ still: 0 })
    const v = await releaseSpeed(page)
    await settleFling(page)
    return v
  }

  await step('느림 = 멈춤', async () => {
    const page = await openOne(false)
    for (const [line, way] of [['left', 'out'], ['right', 'out'], ['top', 'out'], ['bottom', 'out'], ['left', 'in']]) {
      const dir = way === 'out' ? OUT_DIR[line] : -OUT_DIR[line], ax = isX(line) ? 'vx' : 'vy'
      const run = async () => {
        await place(page, F(), posFor(page, line, -dir * 120))
        const v = await flick(page, spot(line), ...vec(line, dir * 60), SLOW)
        return { v: Math.abs(v[ax]), still: v.still, o: await off(page, F(), line) }
      }
      const free = await run()
      await place(page, F(), { left: 600, top: 300 })
      await select(page, F())
      const got = await run()
      const label = `${NAME[line]} 선 ${way === 'out' ? '나갈 때' : '들어올 때'}`
      check(`(대조) ${label}: 포커스 없으면 관성이 선 너머까지 감`, free.v > 150 && free.v < PASS_V && dir * free.o > 20, free)
      check(`${label}: 800px/s 미만 관성은 선에서 정확히 멈춤`, got.v > 150 && got.v < PASS_V && near(got.o, 0), got)
      await unselect(page, spot(line))
    }
  })

  await step('빠름 = 지나감', async () => {
    const page = await openOne()
    for (const line of ['left', 'right', 'top', 'bottom']) {
      const dir = OUT_DIR[line], ax = isX(line) ? 'vx' : 'vy'
      await place(page, F(), posFor(page, line, -dir * 200))
      const v = await flick(page, spot(line), ...vec(line, dir * 120), FAST)
      const o = await off(page, F(), line)
      check(`${NAME[line]} 선: 800px/s 이상 관성은 지나감`, Math.abs(v[ax]) > 1000 && dir * o > 100, { v: v[ax], o })
    }
  })

  await step('걸린 채 떼기', async () => {
    const page = await openOne(false)
    await place(page, F(), { left: 95, top: 300 })
    await flick(page, { x: 900, y: 720 }, -100, 0, SLOW)
    const free = await off(page, F(), 'left')
    await place(page, F(), { left: 600, top: 300 })
    await select(page, F())
    await place(page, F(), { left: 95, top: 300 })
    const h = await grab(page, { x: 900, y: 720 })
    await h.by(-100, 0, SLOW)
    const held = await off(page, F(), 'left')
    await h.up({ still: 0 })
    const v = await releaseSpeed(page)
    await settleFling(page)
    const o = await off(page, F(), 'left')
    check('(대조) 포커스 없으면 같은 동작이 선을 한참 넘어감', free < -40, { free })
    check('선에 걸린 채 천천히(800 미만) 떼면 그 자리에 머묾', near(held, 0) && Math.abs(v.vx) < PASS_V && Math.abs(v.vx) > 150 && near(o, 0), { held, v, o })

    await place(page, F(), { left: 100, top: 300 })
    const g = await grab(page, { x: 900, y: 720 })
    await g.by(-120, 0, FAST)
    await g.up({ still: 0 })
    const v2 = await releaseSpeed(page)
    await settleFling(page)
    const o2 = await off(page, F(), 'left')
    check('선에 걸리자마자 빠르게(800 이상) 떼면 지나감', Math.abs(v2.vx) > 1000 && o2 < -100, { v: v2.vx, o: o2 })
  })

  await step('축마다 속도', async () => {
    const page = await open()
    await goBoard(page, S.big, '100,100,0.5')
    const L = S.big.L
    await select(page, L, 0.3)
    const bottom = VIEW.height - BOTTOM
    await place(page, L, { left: 150, bottom: bottom - 100 })
    const v = await flick(page, { x: 900, y: 450 }, -120, 24, FAST, 'middle')
    const r = await rect(page, L)
    check('빠른 가로는 지나가고 느린 세로는 선에서 멈춤', Math.abs(v.vx) > 1000 && Math.abs(v.vy) < PASS_V && Math.abs(v.vy) > 150 && r.x < -100 && near(r.b, bottom), { v, x: r.x, b: r.b })
  })
}

// ============================================================ fit
async function gFit() {
  const bottom = VIEW.height - BOTTOM
  const dblHead = async (page, id, fx) => {
    const p = await headPoint(page, id, fx)
    await page.mouse.dblclick(p.x, p.y)
    await sleep(600)
    await settleCam(page)
    await sleep(1600) // 라벨
  }
  const pan = async (page, at, moves, id, button) => {
    const h = await grab(page, at, button)
    const seen = []
    for (const [dx, dy] of moves) {
      await h.by(dx, dy)
      seen.push(await rect(page, id))
    }
    await h.up()
    return seen
  }

  await step('가로 맞춤(머리 띠 두 번)', async () => {
    const page = await open()
    await goBoard(page, S.wide, '100,300,0.5')
    const W = S.wide.W, at = { x: 700, y: 780 }
    await select(page, W, 0.3)
    const fit = async () => {
      await pan(page, at, [[-(PUSH + 50), 0]], W, 'middle') // 앞 걸림을 지나 멀리(맞춤이 카메라를 바꿔야 걸림이 풀림)
      await dblHead(page, W, 0.3)
      const r = await rect(page, W)
      if (!near(r.x, 0) || !near(r.r, VIEW.width)) throw new Error(`(준비) 맞춤이 안 됨 ${fmt(r)}`)
      return r
    }
    await fit()
    let [a] = await pan(page, at, [[-20, 0]], W)
    check('맞춤 직후 왼쪽으로 밀면 바로 움직임', near(a.x, -20), a)
    await fit()
    ;[a] = await pan(page, at, [[20, 0]], W)
    check('맞춤 직후 오른쪽으로 밀면 바로 움직임', near(a.x, 20), a)
    await fit()
    let s = await pan(page, at, [[-30, 0], [35, 0], [PUSH, 0], [10, 0]], W)
    check(`24px 넘게 밀었다 돌아오면 맞춤 자리에서 걸림(${PUSH}px 머묾)`, near(s[0].x, -30) && near(s[1].x, 0) && near(s[2].x, 0) && near(s[3].x, 10), s.map((r) => r.x))
    await fit()
    s = await pan(page, at, [[30, 0], [-40, 0]], W)
    check('반대로 밀었다 돌아와도 맞춤 자리에서 걸림', near(s[0].x, 30) && near(s[1].x, 0), s.map((r) => r.x))
    await fit()
    s = await pan(page, at, [[-20, 0], [30, 0]], W)
    check('20px만 밀었다 돌아오면 안 걸림', near(s[0].x, -20) && near(s[1].x, 10), s.map((r) => r.x))
    await fit()
    await wheel(page, at, 100, 0)
    const w = await rect(page, W)
    check('맞춤 직후 휠도 바로 움직임', near(w.x, -32), w)
    // ED-Q2(맞춘 뒤에도 걸림): 맞춤 자리에 걸린 채 다시 맞추면 카메라가 안 바뀌어도 걸림을 지움
    await fit()
    await pan(page, at, [[-30, 0], [30, 0]], W)
    await dblHead(page, W, 0.3)
    const [m] = await pan(page, at, [[-20, 0]], W)
    check('맞춤 자리에 걸린 채 머리 띠 두 번 뒤에도 바로 움직임', near(m.x, -20), m)
  })

  await step('세로 맞춤(머리 띠 두 번)', async () => {
    const page = await open()
    await goBoard(page, S.tall, '450,100,0.5')
    const H = S.tall.H, at = { x: 200, y: 450 }
    await select(page, H, 0.7)
    const fit = async () => {
      await pan(page, at, [[0, PUSH + 50]], H) // 아래로 = 머리 띠가 화면 안에 남음
      await dblHead(page, H, 0.7)
      const r = await rect(page, H)
      if (!near(r.y, 0) || !near(r.b, bottom)) throw new Error(`(준비) 맞춤이 안 됨 ${fmt(r)}`)
    }
    await fit()
    let [a] = await pan(page, at, [[0, -20]], H)
    check('세로 맞춤 직후 위로 밀면 바로 움직임', near(a.y, -20), a)
    await fit()
    ;[a] = await pan(page, at, [[0, 20]], H)
    check('세로 맞춤 직후 아래로 밀면 바로 움직임', near(a.y, 20), a)
    await fit()
    const s = await pan(page, at, [[0, -30], [0, 40]], H)
    check('세로: 24px 넘게 밀었다 돌아오면 맞춤 자리(위 0 · 아래 32px)에서 걸림', near(s[0].y, -30) && near(s[1].y, 0) && near(s[1].b, bottom), s.map((r) => [r.y, r.b]))
  })

  await step('확대 걸림(KL9) 맞춤 뒤', async () => {
    const page = await open()
    const G = S.kl9.G
    await goBoard(page, S.kl9, `${700 - 800 * 0.6},${434 - 542.5 * 0.6},0.6`)
    await select(page, G)
    await page.mouse.move(700, 430)
    await page.keyboard.down('Control')
    let s = 0
    for (let i = 0; i < 40 && !near(s, 0.8, 1e-6); i++) {
      await page.mouse.wheel(0, -10)
      await sleep(50)
      s = (await camOf(page)).s
    }
    await page.keyboard.up('Control')
    await sleep(600)
    await settleCam(page)
    const r = await rect(page, G)
    check('(준비) 확대가 카드 맞춤 0.8에 걸리고 위·아래 선에 딱 맞음', near(s, 0.8, 1e-6) && near(r.y, 0) && near(r.b, bottom), { s, r })
    const q = await pan(page, { x: 700, y: 450 }, [[0, -30], [0, 35], [0, PUSH], [0, 10]], G, 'middle')
    check('KL9 맞춤 직후 바로 움직이고, 돌아오면 맞춤 자리에서 걸림', near(q[0].y, -30) && near(q[1].y, 0) && near(q[2].y, 0) && near(q[3].y, 10), q.map((x) => x.y))
  })

  const arrive = async () => {
    const page = await open()
    await goBoard(page, S.arr, '200,300,0.5')
    await select(page, S.arr.A)
    await page.keyboard.down('Shift')
    await sleep(300)
    await page.keyboard.press('ArrowRight')
    await sleep(60)
    await page.keyboard.up('Shift')
    await sleep(400)
    await settleCam(page)
    await sleep(1600)
    const r = await rect(page, S.arr.B)
    if (!(await onlySel(page, S.arr.B)) || !near(r.r, VIEW.width)) throw new Error(`(준비) 도착 자리가 오른쪽 선이 아님 ${fmt(r)}`)
    return page
  }
  await step('도착 직후 밀기', async () => {
    const page = await arrive()
    const [a] = await pan(page, { x: 300, y: 750 }, [[20, 0]], S.arr.B)
    check('화살표 도착 직후 밀면 바로 움직임', near(a.r, VIEW.width + 20), a)
  })
  await step('도착 뒤 휠', async () => {
    const page = await arrive()
    await wheel(page, { x: 300, y: 750 }, -100, 0)
    const a = await rect(page, S.arr.B)
    check('화살표 도착 직후 휠도 바로 움직임', near(a.r, VIEW.width + 32), a)
  })
  await step('도착 자리로 돌아오기', async () => {
    const page = await arrive()
    const s = await pan(page, { x: 300, y: 750 }, [[-30, 0], [40, 0]], S.arr.B)
    check('도착 자리에서 24px 넘게 밀었다 돌아오면 거기서 걸림', near(s[0].r, VIEW.width - 30) && near(s[1].r, VIEW.width), s.map((r) => r.r))
  })
}

// ============================================================ off (안 걸리는 때)
async function gOff() {
  const F = () => S.one.F
  // 왼쪽 선 95px 앞에서 PROBE px 밀기: 걸리면 0, 안 걸리면 95 - PROBE
  const probe = async (page, { button = 'left', at = { x: 1150, y: 720 }, top = 300, place: doPlace = true } = {}) => {
    if (doPlace) await place(page, F(), { left: 95, top })
    const o0 = await off(page, F(), 'left')
    const h = await grab(page, at, button)
    await h.by(-PROBE, 0)
    const o = await off(page, F(), 'left')
    await h.up()
    return { o0, o, moved: o0 - o }
  }
  const wheelProbe = async (page, at = { x: 1150, y: 720 }) => {
    await place(page, F(), { left: 95, top: 300 })
    await sleep(500)
    const o0 = await off(page, F(), 'left')
    for (let i = 0; i < 3; i++) await wheel(page, at, 100, 0)
    const o = await off(page, F(), 'left')
    return { o0, o, moved: o0 - o }
  }
  const free = (p) => near(p.moved, PROBE)
  const wfree = (p) => near(p.moved, 96)

  await step('포커스 카드 없음', async () => {
    const page = await openOne(false)
    check('(준비) 고른 카드 없음', !(await selected(page)).length, await selected(page))
    const a = await probe(page)
    check('포커스 없음 = 끌기 안 걸림', free(a), a)
    const w = await wheelProbe(page)
    check('포커스 없음 = 휠 안 걸림', wfree(w), w)
    await place(page, F(), { left: 600, top: 300 })
    await select(page, F())
    const b = await probe(page)
    check('(대조) 고르면 걸림', near(b.o, 0), b)
    const bw = await wheelProbe(page)
    check('(대조) 고르면 휠도 걸림', near(bw.o, 0), bw)
    const m = await probe(page, { button: 'middle' })
    check('(대조) 휠 단추 끌기도 걸림', near(m.o, 0), m)
    await unselect(page, { x: 900, y: 720 })
    const c = await probe(page)
    check('바탕을 눌러 포커스를 푼 뒤 = 안 걸림', free(c), c)
  })

  await step('이동 모드', async () => {
    const page = await openOne()
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-cam-pill]')
    await sleep(600)
    check('(준비) 이동 모드 = 포커스 풀림', !(await selected(page)).length, await selected(page))
    const a = await probe(page)
    check('이동 모드 = 끌기 안 걸림', free(a), a)
    const w = await wheelProbe(page)
    check('이동 모드 = 휠 안 걸림', wfree(w), w)
    await page.keyboard.press('Escape')
    await sleep(500)
    const b = await probe(page)
    check('이동 모드를 나온 직후(포커스 안 돌아옴) = 안 걸림', free(b) && !(await selected(page)).length, b)
  })

  await step('선택 모드', async () => {
    const page = await openOne()
    await page.keyboard.press('Control')
    await sleep(90)
    await page.keyboard.press('Control')
    await page.waitForSelector('[data-sel-pill]', { timeout: 4000 })
    await sleep(600)
    check('(준비) 선택 모드 = 포커스 풀림', !(await selected(page)).length, await selected(page))
    const a = await probe(page, { button: 'middle' })
    check('선택 모드 = 화면 이동(휠 단추 끌기) 안 걸림', free(a), a)
    const w = await wheelProbe(page)
    check('선택 모드 = 휠 안 걸림', wfree(w), w)
    await page.keyboard.press('Escape')
  })

  await step('다른 축으로 화면 밖', async () => {
    const page = await openOne()
    const a = await probe(page, { top: -300 }) // 208 높이 = 아래 끝 -92
    check('위로 화면 밖(안 보임) = 가로 안 걸림', free(a), a)
    const b = await probe(page, { top: 950 })
    check('아래로 화면 밖 = 가로 안 걸림', free(b), b)
    const c = await probe(page, { top: -198 }) // 10px 보임
    check('(대조) 위로 10px만 보여도 가로 걸림', near(c.o, 0), c)

    const vert = async (left) => {
      await place(page, F(), { left, top: 95 })
      const o0 = await off(page, F(), 'top')
      const h = await grab(page, { x: 700, y: 700 })
      await h.by(0, -PROBE)
      const o = await off(page, F(), 'top')
      await h.up()
      return { o0, o, moved: o0 - o }
    }
    const d = await vert(-400)
    check('왼쪽으로 화면 밖 = 세로 안 걸림', free(d), d)
    const e = await vert(1500)
    check('오른쪽으로 화면 밖 = 세로 안 걸림', free(e), e)
    const f = await vert(-230)
    check('(대조) 왼쪽으로 10px만 보여도 세로 걸림', near(f.o, 0), f)

    await place(page, F(), { left: 95, top: -300 })
    await sleep(500)
    const o0 = await off(page, F(), 'left')
    for (let i = 0; i < 3; i++) await wheel(page, { x: 900, y: 720 }, 100, 0)
    const o = await off(page, F(), 'left')
    check('화면 밖 카드 = 휠도 안 걸림', near(o0 - o, 96), { o0, o })
  })

  await step('폰: 키보드 열림', async () => {
    const page = await open({ touch: true, viewport: PHONE })
    await goBoard(page, S.phone, '75,200,0.5')
    const P = S.phone.P
    await select(page, P)
    await page.evaluate(() => document.activeElement?.blur()) // 터치 머리 띠 누름이 아래 경로 칸에 포커스를 줄 수 있음(그러면 키보드가 카메라를 그 칸에 맞춤)
    const touch = await fingers(page)
    const run = async () => {
      await place(page, P, { left: 95, top: 150 })
      const o0 = await off(page, P, 'left')
      const h = await touch({ x: 250, y: 430 })
      await h.by(-PROBE, 0)
      const o = await off(page, P, 'left')
      await h.up()
      return { o0, o, moved: o0 - o }
    }
    const a = await run()
    check('(대조) 키보드 닫힘 = 걸림', near(a.o, 0), a)
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height - KB })
    await sleep(900)
    await settleCam(page)
    const n0 = await vibs(page)
    const b = await run()
    check('키보드가 열린 동안에도 걸림 · 진동 한 번(KE)', near(b.o, 0) && (await vibs(page)) === n0 + 1 && (await onlySel(page, P)), { b, vib: [n0, await vibs(page)] })
    await page.setViewportSize(PHONE)
    await sleep(900)
    await settleCam(page)
    const c = await run()
    check('(대조) 키보드를 닫으면 다시 걸림', near(c.o, 0), c)
  })

  await step('관리 탁자', async () => {
    const page = await open()
    const layout = 'list@0_0_416_640,ldev@1200_0_416_640'
    await page.goto(`${WEB_URL}/admin?t=${layout}&cam=100,100,1`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    await page.waitForSelector(item('list'), { timeout: 15000, state: 'attached' })
    await sleep(800)
    await settleCam(page)
    const p = await headPoint(page, 'list')
    await page.mouse.click(p.x, p.y)
    await sleep(800)
    await settleCam(page)
    check('(준비) 목록 카드 고름', await onlySel(page, 'list'), await selected(page))
    const r0 = await rect(page, 'list')
    check('(준비) 왼쪽 선에서 24px 넘게 떨어짐', r0.x > 60, r0)
    const h = await grab(page, { x: 900, y: 600 })
    await h.by(-(r0.x + 25), 0)
    const r1 = await rect(page, 'list')
    await h.up()
    check('관리 탁자: 끌기 = 안 걸림', near(r1.x, -25), { r0: r0.x, r1: r1.x })
    for (let i = 0; i < 2; i++) await wheel(page, { x: 900, y: 600 }, -100, 0)
    const r2 = await rect(page, 'list')
    check('관리 탁자: 휠 = 안 걸림', near(r2.x, 39), { r1: r1.x, r2: r2.x })
  })
}

// ============================================================ phone
async function gPhone() {
  const openPhone = async (sel = true) => {
    const page = await open({ touch: true, viewport: PHONE })
    await goBoard(page, S.phone, '75,300,0.5')
    if (sel) await select(page, S.phone.P)
    return { page, touch: await fingers(page) }
  }
  const P = () => S.phone.P
  const pos = (page, line, o) => {
    const at = lineAt(page, line) + o
    return isX(line) ? { [line]: at, top: 300 } : { [line]: at, left: 75 }
  }
  const SPAN = 130 + PUSH // 한 번에 미는 거리(100 + 머묾 + 30)
  const start = (line, dir) => (isX(line) ? { x: 195 - (dir * SPAN) / 2, y: 650 } : { x: 195, y: dir < 0 ? 410 + SPAN : 250 })

  for (const n of [1, 2]) {
    await step(`${n === 1 ? '한' : '두'} 손가락 이동`, async () => {
      const { page, touch } = await openPhone()
      const label = n === 1 ? '한 손가락' : '두 손가락'
      for (const [line, way] of [['left', 'out'], ['right', 'out'], ['top', 'out'], ['bottom', 'out'], ['left', 'in'], ['top', 'in']]) {
        const dir = way === 'out' ? OUT_DIR[line] : -OUT_DIR[line]
        await place(page, P(), pos(page, line, -dir * 97)) // 두 손가락은 5px씩 반영 = 97이면 넘친 3px 버림
        const k0 = await camOf(page)
        const v0 = await vibs(page)
        const h = await touch(start(line, dir), n)
        const go = (px) => h.by(...vec(line, dir * px))
        await go(100)
        const a = await off(page, P(), line)
        const v1 = await vibs(page)
        await go(PUSH)
        const b = await off(page, P(), line)
        await go(10)
        const c = await off(page, P(), line)
        await go(20)
        const d = await off(page, P(), line)
        const v2 = await vibs(page)
        await h.up()
        const k1 = await camOf(page)
        const name = `${label} ${NAME[line]} 선 ${way === 'out' ? '나갈 때' : '들어올 때'}`
        check(`${name}: 멈추고 ${PUSH}px 뒤 넘은 만큼`, near(a, 0) && near(b, 0) && near(c, dir * 10) && near(d, dir * 30) && near(k1.s, k0.s, 0.001), { a, b, c, d, s: [k0.s, k1.s] })
        check(`${name}: 걸릴 때 진동 한 번(머무는 동안·지나갈 때는 없음)`, v1 - v0 === 1 && v2 - v0 === 1, { v0, v1, v2 })
      }
      // 지나갔다 돌아오면 다시 걸림 = 진동 다시
      await place(page, P(), { left: 95, top: 300 })
      const v0 = await vibs(page)
      const h = await touch({ x: 195 + SPAN / 2, y: 650 }, n)
      await h.by(-100, 0)
      await h.by(-(PUSH + 30), 0)
      await h.by(40, 0)
      const o = await off(page, P(), 'left')
      await h.up()
      check(`${label}: 지나갔다 돌아오면 다시 걸리고 진동`, near(o, 0) && (await vibs(page)) - v0 === 2, { o, n: (await vibs(page)) - v0 })
      // 축 따로
      await place(page, P(), { left: 95, top: 300 })
      const g = await touch({ x: 280, y: 620 }, n)
      const r0 = await rect(page, P())
      await g.by(-100, 60)
      const r1 = await rect(page, P())
      await g.up()
      check(`${label}: 가로가 걸려도 세로는 그대로`, near(r1.x, 0) && near(r1.y - r0.y, 60), { r0, r1 })
    })
  }

  for (const n of [1, 2]) {
    await step(`${n === 1 ? '한' : '두'} 손가락: 걸린 뒤 떼고 다시 밀기`, async () => {
      const { page, touch } = await openPhone()
      const label = n === 1 ? '한 손가락' : '두 손가락'
      const clear = async () => {
        await place(page, P(), { left: 75, top: 300 })
        const h = await touch({ x: 195, y: 650 }, n)
        await h.by(0, 20)
        await h.by(0, -20)
        await h.up()
      }
      for (const line of ['left', 'top']) {
        const dir = OUT_DIR[line], name = `${label} ${NAME[line]} 선`
        const stick = async () => {
          await clear()
          await place(page, P(), pos(page, line, -dir * 95))
          const h = await touch(start(line, dir), n)
          await h.by(...vec(line, dir * 100))
          await h.up()
          const o = await off(page, P(), line)
          if (!near(o, 0)) throw new Error(`(준비) 선에 안 걸림 ${o}`)
        }
        const again = async (side, ...moves) => {
          const h = await touch(start(line, side), n)
          const seen = []
          for (const px of moves) {
            await h.by(...vec(line, px))
            seen.push(await off(page, P(), line))
          }
          await h.up()
          return seen
        }
        await stick()
        const v0 = await vibs(page)
        const a = await again(dir, dir * (PUSH - 10))
        const b = await again(dir, dir * (PUSH - 10), dir * 20)
        check(`${name}: 떼고 다시 같은 쪽 = ${PUSH}px까지 걸림, 누를 때마다 0부터, 진동 다시 없음`, near(a[0], 0) && near(b[0], 0) && near(b[1], dir * 10) && (await vibs(page)) === v0, { a, b, vib: (await vibs(page)) - v0 })
        await stick()
        const c = await again(-dir, -dir * (PUSH - 10))
        const d = await again(-dir, -dir * PUSH, -dir * 10)
        check(`${name}: 떼고 다시 반대쪽 = 똑같이 ${PUSH}px까지 걸림`, near(c[0], 0) && near(d[0], 0) && near(d[1], -dir * 10), { c, d })
        for (const [way, sign] of [['같은 쪽', dir], ['반대쪽', -dir]]) {
          await stick()
          const h = await touch(start(line, sign), n)
          await h.by(...vec(line, sign * 120), FAST)
          await h.up({ still: 0 })
          const v = await releaseSpeed(page)
          await settleFling(page)
          const o = await off(page, P(), line)
          check(`${name}: 걸린 채 다시 눌러 ${way}으로 빠르게 튕겨도(120px) 안 빠져나감`, Math.abs(isX(line) ? v.vx : v.vy) > 1000 && near(o, 0), { v, o })
        }
      }
    })
  }

  await step('폰 관성 · 포커스 없음', async () => {
    const { page, touch } = await openPhone(false)
    const flick = async (dx, opt) => {
      const h = await touch({ x: 330, y: 650 })
      await h.by(dx, 0, opt)
      await h.up({ still: 0 })
      const v = await releaseSpeed(page)
      await sleep(500)
      await settleCam(page, 8000)
      await sleep(300)
      return { v: Math.abs(v.vx), o: await off(page, P(), 'left') }
    }
    await place(page, P(), { left: 95, top: 300 })
    const h = await touch({ x: 280, y: 650 })
    await h.by(-140, 0)
    const none = await off(page, P(), 'left')
    await h.up()
    check('포커스 없음: 안 걸림 · 진동 없음', near(none, -45, 1.2) && (await vibs(page)) === 0, { none, vib: await vibs(page) })

    await place(page, P(), { left: 75, top: 300 })
    await select(page, P())
    await place(page, P(), { left: 120, top: 300 })
    const slow = await flick(-60, { step: 10, pause: 20, lastPause: 0 })
    check('폰: 느린 관성은 선에서 멈춤', slow.v > 150 && slow.v < PASS_V && near(slow.o, 0), slow)
    await place(page, P(), { left: 150, top: 300 })
    const fast = await flick(-120, { step: 40, pause: 16, lastPause: 0 })
    check('폰: 빠른 관성은 지나감', fast.v > 1000 && fast.o < -100, fast)
  })

  // ---- 터치 확대 걸림(기준 배율): 손가락 거리 ZOOM_PX px, 넘친 몫만
  const atB = (s) => Math.abs(s - BZ) < 0.0005
  const openZoom = async (s0) => {
    const page = await open({ touch: true, viewport: PHONE })
    await goBoard(page, S.phone, `75,300,${s0}`)
    const cdp = await page.context().newCDPSession(page)
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
    return { page, send }
  }
  // from에서 to까지 2px씩. stop(s)가 참이면 거기서 멈춤
  const sweep = async (page, move, from, to, stop) => {
    const dir = to >= from ? 1 : -1, seen = []
    let v = from
    while (dir * (to - v) > 1e-9) {
      v += dir * Math.min(2, dir * (to - v))
      await move(v)
      await sleep(14)
      const s = (await camOf(page)).s
      seen.push({ v, s })
      if (stop?.(s)) break
    }
    return seen
  }
  const r3 = (list) => list.filter((_, i) => i % 5 === 0).map((e) => [e.v, Math.round(e.s * 1000) / 1000])

  const WIDE = Math.min(240, Math.floor((370 - ZOOM_PX - 16) * 0.9)) // 끝 간격이 화면 폭 안
  for (const [name, d0, s0] of [['좁게(60px)', 60, 0.38], [`넓게(${WIDE}px)`, WIDE, 0.45]]) {
    await step(`터치 확대 걸림: 두 손가락 ${name}`, async () => {
      const { page, send } = await openZoom(s0)
      const two = (d) => [{ x: 195 - d / 2, y: 650, id: 0 }, { x: 195 + d / 2, y: 650, id: 1 }]
      await send('touchStart', [two(d0)[0]])
      await send('touchStart', two(d0))
      const move = (d) => send('touchMove', two(d))
      const up = await sweep(page, move, d0, d0 * 2, atB)
      const dc = up.at(-1).v
      check(`${name}: 벌리면 기준 배율 50%에 걸림`, atB(up.at(-1).s) && near(dc, (d0 * BZ) / s0, 4), { dc, want: (d0 * BZ) / s0, s: up.at(-1).s })
      const held = await sweep(page, move, dc, dc + ZOOM_PX - 10)
      check(`${name}: 손가락 간격 ${ZOOM_PX - 10}px 더 벌려도 50% 그대로`, held.every((e) => atB(e.s)), r3(held))
      const over = await sweep(page, move, dc + ZOOM_PX - 10, dc + ZOOM_PX + 16)
      const s1 = over.at(-1).s
      // 배율을 거꾸로 풀어 "어느 간격에서 풀렸나" = 걸린 간격 + ZOOM_PX (읽기 한 걸음 늦음 2px + 손가락 하나씩 반영 1px = 3.5px 안)
      const r1 = (BZ * (dc + ZOOM_PX + 16)) / s1
      check(`${name}: ${ZOOM_PX}px를 넘으면 넘친 몫만 이어 확대`, Math.abs(r1 - (dc + ZOOM_PX)) <= 3.5, { freedAt: r1, want: dc + ZOOM_PX, dc, s1: s1.toFixed(4) })
      // 반대 방향: 다시 50%에 걸리고 ZOOM_PX px 뒤 넘침
      const d1 = dc + ZOOM_PX + 16
      const back = await sweep(page, move, d1, d1 - 60, atB)
      const dh = back.at(-1).v
      const held2 = await sweep(page, move, dh, dh - (ZOOM_PX - 10))
      check(`${name}: 오므릴 때도 50%에 걸리고 ${ZOOM_PX - 10}px까지 그대로`, atB(back.at(-1).s) && held2.every((e) => atB(e.s)), { dh, held: r3(held2) })
      const over2 = await sweep(page, move, dh - (ZOOM_PX - 10), dh - (ZOOM_PX + 16))
      const s2 = over2.at(-1).s, r2 = (BZ * (dh - ZOOM_PX - 16)) / s2
      check(`${name}: 오므림도 ${ZOOM_PX}px를 넘으면 넘친 몫만 이어 축소`, Math.abs(r2 - (dh - ZOOM_PX)) <= 3.5, { freedAt: r2, want: dh - ZOOM_PX, dh, s2: s2.toFixed(4) })
      info(`${name} 실측: 걸린 간격 ${dc}px / ${dh}px · 풀린 간격 ${r1.toFixed(1)}px / ${r2.toFixed(1)}px`)
      await send('touchEnd', [])
    })
  }

  await step('터치 확대 걸림: 두 번 탭 끌기', async () => {
    const { page, send } = await openZoom(0.42)
    const at = { x: 195, y: 560 }
    if (!(await isBlank(page, at))) throw new Error('(준비) 두 번 탭 자리가 빈 곳이 아님')
    await send('touchStart', [{ ...at, id: 0 }])
    await send('touchEnd', [])
    await sleep(80)
    await send('touchStart', [{ ...at, id: 0 }])
    const move = (dy) => send('touchMove', [{ x: at.x, y: at.y + dy, id: 0 }])
    const down = await sweep(page, move, 0, 60, atB)
    const yc = down.at(-1).v
    check('두 번 탭 끌기: 아래로 끌면 50%에 걸림', atB(down.at(-1).s), { yc, s: down.at(-1).s })
    const held = await sweep(page, move, yc, yc + ZOOM_PX - 10)
    check(`두 번 탭 끌기: 세로 ${ZOOM_PX - 10}px 더 끌어도 50% 그대로`, held.every((e) => atB(e.s)), r3(held))
    const over = await sweep(page, move, yc + ZOOM_PX - 10, yc + ZOOM_PX + 16)
    const s1 = over.at(-1).s, want = BZ * Math.exp(0.01 * 16) // 두 번 탭 끌기 = 1px당 log 0.01
    check(`두 번 탭 끌기: ${ZOOM_PX}px를 넘으면 넘친 몫만 이어 확대`, Math.abs(s1 / want - 1) < 0.03, { s1, want })
    await send('touchEnd', [])
  })

  // ED-Q1(축소가 안 풀림): 축소하다 50%에 걸렸는데 남은 간격이 ZOOM_PX보다 좁은 경우. 2초 안에 다시 오므리면 이어서 셈
  await step('터치 확대 걸림: 축소 중 간격이 좁아 한 번에 못 푸는 경우', async () => {
    const { page, send } = await openZoom(0.55)
    const two = (d) => [{ x: 195 - d / 2, y: 650, id: 0 }, { x: 195 + d / 2, y: 650, id: 1 }]
    const pinch = async (from, to, by = 2) => {
      await send('touchStart', [two(from)[0]])
      await send('touchStart', two(from))
      const seen = []
      for (let d = from; d > to; ) {
        d = Math.max(to, d - by)
        await send('touchMove', two(d))
        await sleep(14)
        seen.push({ d, s: (await camOf(page)).s })
      }
      await send('touchEnd', [])
      return { s: seen.at(-1).s, caught: seen.find((e) => atB(e.s))?.d ?? null }
    }
    const r4 = (v) => Math.round(v * 10000) / 10000
    const P = ZOOM_PX - 20 // 한 번으로는 못 풀고 두 번이면 풀리는 거리
    const END = 154 - P // 170에서 오므리면 154쯤에서 걸림
    const a = await pinch(170, END)
    check(`(준비) 간격 170 -> ${END}으로 오므리면 도중에 50%에 걸림`, a.caught !== null && atB(a.s), a)
    extra(`오므리다 걸림: 간격 ${a.caught}px에서 걸려 ${END}px까지(남은 ${a.caught - END}px < ${ZOOM_PX}) 배율 ${r4(a.s)}`)
    await sleep(1000)
    const again = await pinch(150, 150 - P)
    check(`떼고 1초 쉰 뒤 ${P}px 더 오므리면 풀려서 축소됨`, again.s < BZ - 0.005, r4(again.s))
    await goBoard(page, S.phone, '75,300,0.5')
    await sleep(600)
    const p1 = await pinch(150, 150 - P)
    await sleep(2500)
    const p2 = await pinch(150, 150 - P)
    check(`50%에서 ${P}px씩, 사이를 2.5초 쉬면 잊어서 그대로`, atB(p1.s) && atB(p2.s), [r4(p1.s), r4(p2.s)])
    await sleep(1000)
    const p3 = await pinch(150, 150 - P)
    check(`50%에서 ${P}px씩, 사이를 1초 쉬면 둘째에 풀림`, p3.s < BZ - 0.005, r4(p3.s))
    await goBoard(page, S.phone, '75,300,0.5')
    await sleep(600)
    const w = await pinch(300, 50)
    extra(`50%에서 넓게 300 -> 50(250px) 한 번: 배율 ${r4(w.s)}`)
  })
}

// ============================================================
const GROUPS = [
  ['drag', '끌기', gDrag],
  ['wheel', '바탕 휠', gWheel],
  ['fling', '관성', gFling],
  ['fit', '카드 맞춤·도착 직후', gFit],
  ['off', '안 걸리는 때', gOff],
  ['phone', '폰', gPhone],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const times = []
let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} · vite pid ${env.vitePid} · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  T.A = await env.makeUser('f23chk-a') // 첫 회원 = 관리자
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  const ctx = await T.browser.newContext({ viewport: VIEW })
  const warm = await ctx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await loginUI(warm, 'f23chk-a')
  await warm.goto(WEB_URL + '/admin')
  await warm.waitForSelector('[data-board-host]', { timeout: 30000 })
  await sleep(1500)
  T.state = await ctx.storageState()
  await ctx.close()
  await setup()
  console.log(`카드 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeAll()
    times.push([key, Math.round((Date.now() - t) / 100) / 10])
    console.log(`--- ${key} ${times.at(-1)[1]}초`)
  }

  setGroup('error')
  allow(/status of (400|404|409|415|416|502)/)
  allow(/net::ERR_ABORTED|net::ERR_FAILED/)
  const bad = unexpectedErrors()
  check('페이지·콘솔 오류 없음', bad.length === 0, bad.slice(0, 8).map((e) => `[${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(' | '))
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

const groups = [...new Set(results.map((r) => r.group))]
const count = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${count(r, 'PASS')} | ${count(r, 'FAIL')}`)
}
console.log('묶음 시간: ' + times.map(([k, s]) => `${k} ${s}초`).join(' · '))
if (extras.length) console.log('(약속 밖)\n  ' + extras.join('\n  '))
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${count(results, 'PASS')} · 실패 ${fails.length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 700) : ''}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
