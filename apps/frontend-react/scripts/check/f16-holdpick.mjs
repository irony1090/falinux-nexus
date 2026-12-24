// F16 시험: 길게 눌러 첫 방향으로 메뉴·사각형 고르기(HP, 2026-12-18, vault REF-hold-pick.md)
// menu(메뉴 쪽 = 메뉴 고르기) · rect(그 밖 = 사각형) · stay(안 움직이고 뗌 = 메뉴 남음) · side(위 자리 없음 = 옆 목록) · card(카드 몸통·머리 띠·스크롤 칸·터미널)
// cam(이동 모드) · dbl(두 번 탭 끌기 = 확대만) · sel(선택 모드) · adm(관리 탁자 /admin) · ctx(오른쪽 클릭 메뉴, PC)
// PC = 마우스(1440x900), 폰 = 터치(390x844, CDP Input.dispatchTouchEvent). 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs).
// 다른 f2~f15 시험과 동시에 돌리지 않음. 개발 서버(8011·8022)·systemd 서비스는 쓰지 않음.
// 실행: node scripts/check/f16-holdpick.mjs   환경변수: ONLY=menu,rect,stay,side,card,cam,dbl,sel,adm,ctx  KINDS=pc,phone  SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 꺾쇠 약속 없음(12-18 변경 1): 메뉴만 뜨고, 메뉴 없는 자리는 화면 변화 없음. `[data-press-brk]`가 문서에 없는지 한 줄(M2)만 봄
// 스크린샷 = scripts/check/out/f16/ (실패 = fail-<묶음>-n.png), 폰 크기 그림 = ~/.cache/nexus-claude/ct/smoke/hp-*.png. 화면 값(시간·거리)은 앱 상수를 읽지 않고 여기에 직접 적었다
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, camOf, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { A, accounts, cardsOfBoard, getCard, headPoint, menuRows, mkCard, moveSteps, newBoard, patchCard, rectOf, rowOf, touchOf } from './f5-lib.mjs'
import { termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f16')
const SMOKE = join(homedir(), '.cache/nexus-claude/ct/smoke')
mkdirSync(OUT, { recursive: true })
mkdirSync(SMOKE, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f))

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const KINDS = (process.env.KINDS ?? 'pc,phone').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14
const HOLD_WAIT = 560 // N(400ms) + 여유. 약속 값을 앱에서 읽지 않고 여기에 직접 적음

// ===== 결과 =====
const results = []
const notes = []
const suspects = []
let GROUP = '?'
let focus = null
let shotN = 0
const shots = []
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))
function setGroup(g) {
  GROUP = g
  shotN = 0
  setF4Group(g)
}
function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : fmt(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${text ? '  -- ' + String(text).slice(0, ok ? 300 : 700) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
function skip(name, why) {
  results.push({ group: GROUP, name, status: 'SKIP', note: why })
  console.log(`SKIP  [${GROUP}] ${name}  -- ${why}`)
}
function info(text) {
  notes.push({ group: GROUP, text })
  console.log(`NOTE  [${GROUP}] ${text}`)
}
function suspect(text) {
  suspects.push({ group: GROUP, text })
  console.log(`SUSPECT [${GROUP}] ${text}`)
}
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
async function step(name, fn, limit = 120_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
    for (const k of ['Shift', 'Alt', 'Control']) await within(focus?.keyboard.up(k).catch(() => {}), 2000)
    await within(focus?.mouse.up().catch(() => {}), 2000)
  }
}

// ===== 창 =====
const CTXS = []
const VIEW = { pc: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } }
const dialogs = []
async function openPage(kind, who = 'a') {
  const ctx = await T.browser.newContext({ ...VIEW[kind], locale: 'ko-KR', storageState: accounts[who].state })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), `${who}-${kind}`)
  page.on('dialog', (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`)
    void d.dismiss().catch(() => {})
  })
  page.reqs = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (u.pathname.startsWith('/api/') && r.method() !== 'GET') page.reqs.push({ m: r.method(), p: u.pathname.slice(4) })
  })
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}

// ===== 계정·장비 =====
let devFolder = 0
let runnerPage = null
const FXDIR = () => join(T.env.fx, 'f16')
async function loginState(name) {
  const ctx = await T.browser.newContext()
  const r = await ctx.request.post(`${WEB_URL}/api/users/session`, { data: { identification: name, password: PW } })
  if (r.status() !== 200) throw new Error(`로그인 ${name}: ${r.status()}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}
async function asTab(method, path, body) {
  if (!runnerPage) {
    const hash = (await A().must('POST', '/boards', { name: 'f16-runner' })).hash
    const ctx = await T.browser.newContext({ viewport: { width: 800, height: 600 }, storageState: accounts.a.state })
    runnerPage = await ctx.newPage()
    await runnerPage.goto(`${WEB_URL}/b/${hash}?cam=0,0,1`)
    await runnerPage.waitForSelector('[data-board-host]', { timeout: 20000 })
    await waitFor(() => runnerPage.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
    await sleep(1500)
  }
  return runnerPage.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch('/api' + path, { method, headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId'), ...(body && { 'Content-Type': 'application/json' }) }, body: body ? JSON.stringify(body) : undefined })
      const t = await r.text()
      let b = t
      try {
        b = JSON.parse(t)
      } catch {}
      return { s: r.status, b }
    },
    { method, path, body },
  )
}
async function mkTerm(hash, [x, y, w, h]) {
  const sub = T.env.instKey.split('#')[1]
  const r = await asTab('POST', `/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub)}/exec`, { folderId: devFolder, cmd: '{WORKER_SHELL}', cwd: FXDIR(), place: { hash, at: { x, y } } })
  if (r.s !== 200) throw new Error(`터미널 실행 ${r.s} ${fmt(r.b).slice(0, 200)}`)
  const card = await patchCard(r.b.card.id, { x, y, w, h })
  return { id: card.id, uid: r.b.process.uid, rect: { x, y, w, h } }
}

// ===== 시험 탁자 =====
// 세 번째(PC)·둘째(폰) 폴더 카드 = 파일 40개(넘치는 스크롤 칸). 좌표 = 보드 좌표(cam 0,0,1이면 보드 화면 안 좌표)
const LAY = {
  pc: { cards: [[64, 96], [448, 96], [832, 96]], size: [320, 240], many: 2, term: [64, 432, 560, 320] },
  phone: { cards: [[16, 96], [16, 316]], size: [300, 200], many: 1 },
}
let MANY = 0
async function manyNode() {
  if (MANY) return MANY
  MANY = await mkNode(A(), 'FOLDER', 'f16-many')
  for (let i = 1; i <= 40; i++) await mkNode(A(), 'FOLDER', `n${String(i).padStart(2, '0')}`, { parent: MANY })
  return MANY
}
const FIX = {}
async function fixOf(kind) {
  if (FIX[kind]) return FIX[kind]
  const lay = LAY[kind]
  const hash = await newBoard(`f16-${kind}`)
  const folders = []
  for (const [i, [x, y]] of lay.cards.entries()) {
    const c = await mkCard(hash, x, y, lay.size[0], lay.size[1], i === lay.many ? { kind: 'folder', nodeId: await manyNode() } : undefined)
    folders.push({ id: c.id, rect: { x, y, w: lay.size[0], h: lay.size[1] } })
  }
  const term = lay.term ? await mkTerm(hash, lay.term) : null
  return (FIX[kind] = { hash, folders, term, ids: [...folders.map((f) => f.id), ...(term ? [term.id] : [])], cards: [...folders, ...(term ? [term] : [])], manyId: folders[lay.many].id })
}
const resetFix = async (fx) => {
  for (const c of fx.cards) await patchCard(c.id, c.rect)
}

// ===== 화면 읽기 =====
const item = (id) => `[data-board-item="${id}"]`
const ctr = (r, fx = 0.5, fy = 0.5) => ({ x: r.x + r.w * fx, y: r.y + r.h * fy })
const cardBox = (page, id) => rectOf(page.locator(item(id)))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const camMoved = (a, b, tol = 0.5) => !!a && !!b && (Math.abs(a.tx - b.tx) > tol || Math.abs(a.ty - b.ty) > tol || Math.abs(a.s - b.s) > 0.001)
const HP_JS = () => {
  const q = (s) => document.querySelector(s)
  const ring = q('[data-press-ring]')
  const rows = [...document.querySelectorAll('[data-row=""]')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0 && !e.closest('.out'))
  const area = q('[data-board-area]')
  const back = q('[data-cam-back]')
  return {
    phase: ring?.getAttribute('data-phase') ?? null,
    brkEl: !!q('[data-press-brk]'), // 없어져야 함(12-18 변경 1)
    ringXY: (() => { const m = ring?.style.transform.match(/translate\(([-\d.e]+)px, *([-\d.e]+)px\)/); return m ? [Number(m[1]), Number(m[2])] : null })(), // 고리 자리(흔들림이면 x가 눌린 점에서 벗어남)
    arcShown: !!ring && [...ring.querySelectorAll('div')].some((e) => e.className === 'arc' && !e.hidden), // 게이지
    rows: rows.map((e) => e.textContent.trim()),
    on: rows.filter((e) => e.classList.contains('on')).map((e) => e.textContent.trim()),
    pickedRow: rows.filter((e) => e.classList.contains('picked')).map((e) => e.textContent.trim()),
    area: area ? area.getAttribute('data-board-area') : null,
    areaSeen: window.__areaSeen ?? 0,
    sel: !!q('[data-sel-pill]'),
    cam: !!q('[data-cam-pill]'),
    back: back ? !back.disabled : null,
    n: q('[data-sel-pill] [data-sel-count]') ? Number(q('[data-sel-pill] [data-sel-count]').getAttribute('data-sel-count')) : null,
    picked: [...document.querySelectorAll('[data-board-picked]')].map((e) => Number(e.getAttribute('data-board-item'))).sort((a, b) => a - b),
    items: document.querySelectorAll('[data-board-item]').length,
  }
}
const hp = (page) => page.evaluate(HP_JS)
const brief = (s) => Object.fromEntries(Object.entries(s).filter(([k, v]) => !['brkEl', 'items', 'areaSeen', 'ringXY', 'arcShown'].includes(k) && v !== false && v !== null && !(Array.isArray(v) && !v.length) && v !== 0 && v !== '' && !(k === 'phase' && v === 'idle')))
const waitHp = (page, pred, ms = 3000) => waitFor(async () => pred(await hp(page)), ms, 40)
const cardsNow = async (hash) => (await cardsOfBoard(hash)).length
const posOf = async (ids) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, ((c) => ({ x: c.x, y: c.y }))(await getCard(id))])))

async function goTo(page, fx, { cam = '0,0,1', term = false } = {}) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${fx.hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of fx.ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  if (term && fx.term) {
    await page.waitForSelector(`${item(fx.term.id)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$/.test((await termText(page, fx.term.uid)) ?? ''), 12000)
  }
  await settleCam(page)
  await page.evaluate(() => {
    window.__areaSeen = 0
    new MutationObserver(() => {
      if (document.querySelector('[data-board-area]')) window.__areaSeen++
    }).observe(document.body, { subtree: true, childList: true, attributes: true })
  })
  page.reqs.length = 0
  await sleep(300)
}

// ===== 한 손가락 도우미: PC = 마우스, 폰 = 터치(CDP). pos = 지금 누르고 있는 점 =====
async function prep(kind, { term = false, fx: fxIn } = {}) {
  const page = await openPage(kind)
  const fx = fxIn ?? (await fixOf(kind))
  await goTo(page, fx, { term })
  const host = await rectOf(page.locator('[data-board-host]'))
  const W = (x, y) => ({ x: host.x + x, y: host.y + y }) // 보드 좌표 -> 화면(cam 0,0,1)
  const tc = kind === 'phone' ? await touchOf(page) : null
  const E = {
    kind, page, fx, host, W, tc, pos: null, tag: kind === 'pc' ? '[PC]' : '[폰]',
    async down(at) {
      E.pos = at
      if (tc) await tc.start(at)
      else {
        await page.mouse.move(at.x, at.y)
        await page.mouse.down()
      }
    },
    async line(a, b, steps = 8, pause = 15) {
      if (tc) await tc.line(a, b, { steps, pause })
      else await moveSteps(page, a, b, steps, pause)
      E.pos = b
    },
    async path(pts, steps = 8, pause = 15) {
      for (let i = 1; i < pts.length; i++) await E.line(pts[i - 1], pts[i], steps, pause)
    },
    async up() {
      if (tc) await tc.end()
      else await page.mouse.up()
    },
    async tap(at) {
      if (tc) await tc.tap(at)
      else {
        await page.mouse.move(at.x, at.y)
        await page.mouse.down()
        await sleep(40)
        await page.mouse.up()
      }
      await sleep(200)
    },
    // 누르고 N 지날 때까지 기다림(손가락은 누른 채)
    async hold(at, ms = HOLD_WAIT) {
      await E.down(at)
      await sleep(ms)
    },
    // 두 번 누르기: 짧게 눌렀다 떼고 곧바로 다시 누른 채로 둠
    async dblDown(at) {
      if (tc) {
        await tc.tap(at)
        await sleep(40)
        await tc.start(at)
      } else {
        await page.mouse.move(at.x, at.y)
        await page.mouse.down()
        await sleep(30)
        await page.mouse.up()
        await sleep(60)
        await page.mouse.down()
      }
      E.pos = at
    },
    async reset(opts) {
      await goTo(page, fx, { term: false, ...opts })
    },
    async shot(name) {
      await page.screenshot({ path: join(SMOKE, `hp-${name}.png`) })
    },
  }
  return E
}
// 탁자 빈 바탕 점(보드 좌표). 메뉴가 위에 뜨려면 위로 220px 이상 있어야 함
const BGW = { pc: { mid: [700, 400], right: [1000, 520], top: [330, 60], low: [1000, 700] }, phone: { mid: [195, 690], right: [350, 600], top: [195, 40], low: [195, 790] } }
const bg = (E, k) => E.W(...BGW[E.kind][k])

// 모드 알약·판이 떠 있어도 비어 있는 바탕 점(위로 260px 이상 있고 아래쪽·가운데에 가까운 곳)
async function freeBg(E) {
  const pt = await E.page.evaluate(() => {
    const H = document.querySelector('[data-board-host]').getBoundingClientRect()
    const free = (x, y) => {
      const h = document.elementFromPoint(x, y)
      return !!h?.closest('[data-board-host]') && !h.closest('[data-board-item], [data-board-ui]')
    }
    const c = []
    for (let y = H.y + H.height - 40; y > H.y + 260; y -= 20)
      for (let x = H.x + 40; x < H.x + H.width - 40; x += 20) if ([[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30], [20, 20], [-20, -20], [20, -20], [-20, 20]].every(([dx, dy]) => free(x + dx, y + dy))) c.push({ x, y })
    const t = { x: H.x + H.width / 2, y: H.y + H.height * 0.75 }
    c.sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))
    return c[0] ?? null
  })
  if (!pt) throw new Error('빈 바탕 점이 없음')
  return pt
}
// 남은(안 움직이고 뗀) 메뉴 밖을 누를 자리: 누른 점보다 아래(메뉴 쪽 위가 아님)
const outPt = (E) => bg(E, E.kind === 'pc' ? 'right' : 'low')
// 메뉴 줄 하나를 누른 채 끌어서 고름: 줄 자리로 옮겨 뗌
async function viaMenu(E, label, at = bg(E, 'mid')) {
  await E.hold(at)
  const row = rowOf(await menuRows(E.page), label)
  if (!row) {
    await E.up()
    return false
  }
  await E.line(at, row, 10, 15)
  await sleep(150)
  await E.up()
  await sleep(400)
  return true
}
const enterSel = async (E) => (await viaMenu(E, '선택 모드')) && !!(await waitHp(E.page, (s) => s.sel, 2500))
const enterCam = async (E) => (await viaMenu(E, '이동 모드')) && !!(await waitHp(E.page, (s) => s.cam, 2500))
async function expectedPick(E, a, b) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
  const out = []
  for (const id of E.fx.ids) {
    const r = await cardBox(E.page, id)
    if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0) out.push(id)
  }
  return out.sort((p, q) => p - q)
}
const eachKind = async (fn) => {
  for (const kind of KINDS) await fn(kind)
}
// 눌러 둔 채로 있을 때 안전하게 정리
const letGo = async (E) => within(E.up().catch(() => {}), 3000)

// ===== 묶음 menu: 기본 모드 바탕 =====
async function gMenu() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag } = E
    const mid = bg(E, 'mid')
    const fit = async () => (await settleCam(page, 4000)) ?? (await camOf(page))
    await step(`${tag} M1 N 전에 끌면 화면 이동(메뉴·사각형 없음)`, async () => {
      const k0 = await fit()
      await E.down(mid)
      await E.line(mid, { x: mid.x + 70, y: mid.y }, 4, 20) // 약 100ms
      const s = await hp(page)
      await E.up()
      await sleep(300)
      const k1 = await fit()
      check(`${tag} M1 끄는 동안 메뉴·사각형 없음`, !s.rows.length && s.area === null, brief(s))
      check(`${tag} M1 화면이 오른쪽으로 이동(70px + 관성)`, k1.tx - k0.tx > 40, { dx: k1.tx - k0.tx })
    })

    await step(`${tag} M2 0.5초 누르면 메뉴 줄(꺾쇠 없음)`, async () => {
      await E.reset()
      await E.hold(mid)
      const s = await hp(page)
      check(`${tag} M2 메뉴 줄(전체 보기·이동 모드·선택 모드) 보임`, ['전체 보기', '이동 모드', '선택 모드'].every((t) => s.rows.includes(t)), s.rows)
      check(`${tag} M2 누름 고리 phase hold + [data-press-brk]가 문서에 없음(꺾쇠 없음)`, s.phase === 'hold' && !s.brkEl, brief(s))
      if (kind === 'phone') await E.shot('basic-menu-phone')
      await E.up()
      await sleep(300)
    })

    await step(`${tag} M3 위로 20px+ = 줄 강조, 그대로 옆으로 100px 가도 사각형 없음`, async () => {
      await E.reset()
      await E.hold(mid)
      const rows = await menuRows(page)
      const near = rows.reduce((m, r) => (mid.y - r.y < m.y ? { y: mid.y - r.y, x: r.x, row: r } : m), { y: 1e9 })
      info(`${tag} 누른 점 위 가장 가까운 줄 중심까지 ${Math.round(near.y)}px(줄 ${rows.length}개)`)
      const up = { x: mid.x, y: mid.y - 22 }
      await E.line(mid, up, 6, 20)
      await sleep(150)
      const a0 = await hp(page)
      check(`${tag} M3 위 22px: 사각형 한 번도 안 보임, 메뉴 그대로`, a0.area === null && a0.areaSeen === 0 && a0.rows.length > 0, brief(a0))
      const row = { x: near.x, y: near.row.y }
      await E.line(up, row, 6, 20)
      await sleep(150)
      const a = await hp(page)
      check(`${tag} M3 줄 위(${Math.round(near.y)}px 위): 줄 강조(class on) 있음`, a.on.length > 0, brief(a))
      const side = { x: row.x + 100, y: row.y }
      await E.line(row, side, 8, 20)
      await sleep(150)
      const b = await hp(page)
      check(`${tag} M3 옆으로 100px: 사각형 없음(메뉴 고르기 고정)`, b.area === null && b.areaSeen === 0 && b.rows.length > 0, brief(b))
      await E.line(side, { x: side.x, y: mid.y }, 6, 20) // 줄 높이 밖(아래)으로 나와서 뗌(줄은 높이로 정해져 옆으로 가도 그 줄)
      await sleep(100)
      await E.up()
      await sleep(300)
      const c = await hp(page)
      check(`${tag} M3 뗀 뒤 메뉴 닫힘·아무것도 안 골라짐(줄 밖에서 뗌)`, !c.rows.length && !c.sel && !c.cam && !c.picked.length, brief(c))
    })

    await step(`${tag} M4 "전체 보기" 줄에서 떼면 카메라가 바뀜`, async () => {
      await E.reset()
      const k0 = await fit()
      check(`${tag} M4 준비: 줄 찾음`, await viaMenu(E, '전체 보기', mid))
      await sleep(300)
      const k1 = await settleCam(page, 5000)
      check(`${tag} M4 카메라 바뀜`, camMoved(k0, k1, 1), { k0, k1 })
    })

    await step(`${tag} M5 "선택 모드" 줄에서 떼면 선택 모드 켜짐`, async () => {
      await E.reset()
      const ok = await viaMenu(E, '선택 모드', mid)
      const s = await waitHp(page, (v) => v.sel, 2500)
      check(`${tag} M5 선택 알약이 뜸`, ok && !!s, brief(await hp(page)))
    })
    await closeAll()
  })
}

// ===== 묶음 rect: 메뉴가 뜬 뒤 메뉴 쪽이 아닌 방향 = 고르기 사각형 =====
async function gRect() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag } = E
    const mid = bg(E, 'mid'), right = bg(E, 'right')
    // [이름, 누른 점, 첫 방향 20~30px 점, 끝 점(카드에 걸침)]
    const P = kind === 'pc'
      ? [['오른쪽', mid, { x: mid.x + 30, y: mid.y }, E.W(900, 300)], ['왼쪽', mid, { x: mid.x - 30, y: mid.y }, E.W(500, 300)], ['아래', right, { x: right.x, y: right.y + 30 }, E.W(1100, 300)]]
      : [['오른쪽', mid, { x: mid.x + 30, y: mid.y }, E.W(350, 400)], ['왼쪽', mid, { x: mid.x - 30, y: mid.y }, E.W(60, 400)], ['아래', mid, { x: mid.x, y: mid.y + 30 }, E.W(300, 450)]]
    for (const [name, S, first, last] of P) {
      await step(`${tag} R ${name}으로 끌기`, async () => {
        await E.reset()
        const want = await expectedPick(E, S, last)
        await E.hold(S)
        const m0 = await hp(page)
        check(`${tag} R ${name}: 메뉴 먼저 뜸`, m0.rows.length > 0, brief(m0))
        await E.line(S, first, 4, 15)
        const t0 = Date.now()
        const gone = await waitHp(page, (s) => !s.rows.length, 1500)
        const dt = Date.now() - t0
        const a = await hp(page)
        check(`${tag} R ${name}: 메뉴가 사라짐(300ms 안, 잰 ${dt}ms)·사각형(pick) 보임`, !!gone && dt <= 450 && a.area === 'pick', { dt, ...brief(a) })
        // 위(메뉴 쪽)로 다시 올라가도 사각형 그대로, 메뉴 안 뜸
        await E.line(first, { x: S.x, y: S.y - 120 }, 8, 15)
        await sleep(120)
        const b = await hp(page)
        check(`${tag} R ${name}: 위로 올라가도 사각형 그대로·메뉴 안 뜸`, b.area === 'pick' && !b.rows.length, brief(b))
        await E.line({ x: S.x, y: S.y - 120 }, last, 10, 15)
        await sleep(140)
        const c = await hp(page)
        if (kind === 'phone' && name === '오른쪽') await E.shot('rect-drawing-phone')
        await E.up()
        await sleep(350)
        const end = await hp(page)
        check(`${tag} R ${name}: 끄는 동안 사각형(pick)`, c.area === 'pick', brief(c))
        check(`${tag} R ${name}: 떼면 선택 모드 + 걸친 카드가 골라짐(${want.join(',')})`, end.sel && same(end.picked, want) && end.n === want.length && want.length > 0, { ...brief(end), want })
      })
    }
    await step(`${tag} R 사각형 16px 미만으로 떼면 아무 일 없음`, async () => {
      await E.reset()
      await E.hold(mid)
      await E.line(mid, { x: mid.x + 24, y: mid.y }, 4, 15) // 판정(16px) 넘김 -> 사각형
      await sleep(120)
      const a = await hp(page)
      await E.line({ x: mid.x + 24, y: mid.y }, { x: mid.x + 10, y: mid.y + 6 }, 4, 15) // 가로 10 · 세로 6
      await sleep(100)
      await E.up()
      await sleep(400)
      const s = await hp(page)
      check(`${tag} R 작은 사각형은 그려지지만(pick) 떼면 모드·고름 없음`, a.area === 'pick' && !s.sel && !s.picked.length && !s.rows.length && s.area === null, { during: brief(a), end: brief(s) })
    })
    await closeAll()
  })
}

// ===== 묶음 stay: 안 움직이고 떼면 메뉴가 남음 =====
async function gStay() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag, fx } = E
    const mid = bg(E, 'mid'), out = outPt(E)
    const tapRow = async (label) => {
      const row = rowOf(await menuRows(page), label)
      if (!row) return null
      if (kind === 'pc') await page.mouse.move(row.x, row.y, { steps: 6 })
      return row
    }
    const stay = async () => {
      await E.hold(mid)
      await E.up()
      await sleep(200)
    }
    await step(`${tag} Y1 메뉴가 뜬 뒤 안 움직이고 떼면 1초 뒤에도 남음`, async () => {
      await E.reset()
      await stay()
      await sleep(1000)
      const s = await hp(page)
      check(`${tag} Y1 1초 뒤 메뉴 줄 남음`, s.rows.length > 0, brief(s))
      if (kind === 'phone') await E.shot('stay-menu-phone')
      if (kind === 'pc') {
        const row = await tapRow('선택 모드')
        await sleep(150)
        const h = await hp(page)
        check(`${tag} Y1 마우스를 줄 위로 옮기면 줄 강조`, !!row && h.on.includes('선택 모드'), brief(h))
      }
      await page.keyboard.press('Escape').catch(() => {})
      await sleep(300)
      if ((await hp(page)).rows.length) await E.tap(out)
      await sleep(300)
    })

    await step(`${tag} Y2 줄 ${kind === 'pc' ? '클릭' : '탭'} = 고름`, async () => {
      await E.reset()
      const k0 = await settleCam(page, 4000)
      await stay()
      const row = rowOf(await menuRows(page), '전체 보기')
      if (kind === 'pc') await page.mouse.move(row.x, row.y, { steps: 6 })
      await sleep(120)
      await E.tap(row)
      await sleep(400)
      const s = await hp(page)
      const k1 = await settleCam(page, 5000)
      check(`${tag} Y2 줄을 눌러 고르면 메뉴 닫힘 + 전체 보기 실행(카메라 바뀜)`, !s.rows.length && camMoved(k0, k1, 1), { ...brief(s), k0, k1 })
    })

    await step(`${tag} Y3 메뉴 밖 바탕 누름 = 닫힘 + 화면·선택 안 바뀜`, async () => {
      await E.reset()
      const k0 = await settleCam(page, 4000)
      await stay()
      page.reqs.length = 0
      await E.down(out)
      await sleep(80)
      await E.up()
      await sleep(500)
      const s = await hp(page)
      const k1 = await settleCam(page, 4000)
      check(`${tag} Y3 메뉴 닫힘`, !s.rows.length, brief(s))
      check(`${tag} Y3 화면 안 움직임·선택 모드 안 켜짐·쓰기 요청 없음`, !camMoved(k0, k1, 0.5) && !s.sel && !s.cam && !s.picked.length && !page.reqs.length, { k0, k1, reqs: page.reqs })
    })

    await step(`${tag} Y4 메뉴 밖의 카드 단추(카드 머리 띠 닫기)를 눌러 닫아도 그 단추가 안 눌림`, async () => {
      await E.reset()
      const cardId = fx.folders[0].id
      const n0 = await cardsNow(fx.hash)
      const close = page.locator(`${item(cardId)} [data-card-head] button[title="닫기"]`).first()
      const cb = await close.boundingBox().catch(() => null)
      if (!cb) return skip(`${tag} Y4 닫기 단추 위치를 못 찾음`, '머리 띠에 button[title="닫기"] 없음')
      const at = { x: cb.x + cb.width / 2, y: cb.y + cb.height / 2 }
      await stay()
      const ov = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-row], [data-press-ring]'), at)
      if (ov) return skip(`${tag} Y4 메뉴가 닫기 단추를 가림`, fmt(at))
      await E.tap(at)
      await sleep(600)
      const s = await hp(page)
      const n1 = await cardsNow(fx.hash)
      check(`${tag} Y4 메뉴 닫힘 + 카드가 안 닫힘(카드 수 ${n0} -> ${n1}, 화면에 그대로)`, !s.rows.length && n0 === n1 && (await page.locator(item(cardId)).count()) === 1, { rows: s.rows, n0, n1 })
    })

    if (kind === 'pc') {
      await step(`${tag} Y5 Esc = 닫힘`, async () => {
        await E.reset()
        await stay()
        await page.keyboard.press('Escape')
        await sleep(400)
        const s = await hp(page)
        check(`${tag} Y5 Esc로 메뉴 닫힘·아무것도 안 골라짐`, !s.rows.length && !s.sel && !s.cam, brief(s))
      })
    }

    // 약속 "줄 밖을 누르면 닫힘": 메뉴 옆 바깥(줄과 같은 높이)도 줄 밖. PC는 예전 오른쪽 클릭 메뉴도 같이 봄
    for (const how of kind === 'pc' ? ['남은 메뉴', '오른쪽 클릭 메뉴'] : ['남은 메뉴']) {
      await step(`${tag} Y7 ${how}: 메뉴 옆 바깥(줄과 같은 높이)을 누르면 닫힘(고르지 않음)`, async () => {
        await E.reset()
        const k0 = await settleCam(page, 4000)
        if (how === '남은 메뉴') await stay()
        else {
          await page.mouse.click(mid.x, mid.y, { button: 'right' })
          await sleep(500)
        }
        const box = await page.locator('[data-row=""]').filter({ hasText: '전체 보기' }).first().boundingBox()
        const at = { x: box.x + box.width + 60, y: box.y + box.height / 2 }
        await E.tap(at)
        await sleep(600)
        const s = await hp(page)
        const k1 = await settleCam(page, 5000)
        check(`${tag} Y7 ${how}: 옆 바깥 누름 = 닫힘 + "전체 보기"가 실행되지 않음(카메라 그대로)`, !s.rows.length && !camMoved(k0, k1, 1), { at, row: box, k0, k1 })
      })
    }

    await step(`${tag} Y6 닫힌 뒤 다음 누름은 보통 누름(끌면 화면 이동)`, async () => {
      await E.reset()
      await stay()
      await E.tap(out) // 닫음
      await sleep(400)
      const k0 = await settleCam(page, 4000)
      await E.down(mid)
      await E.line(mid, { x: mid.x + 70, y: mid.y }, 4, 20)
      const s = await hp(page)
      await E.up()
      await sleep(300)
      const k1 = await settleCam(page, 4000)
      check(`${tag} Y6 화면이 이동하고 메뉴·사각형 없음`, k1.tx - k0.tx > 40 && !s.rows.length && s.area === null, { dx: k1.tx - k0.tx, ...brief(s) })
    })
    await closeAll()
  })
}

// ===== 묶음 side: 위쪽 끝 근처 = 목록이 옆에 뜸 =====
async function gSide() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag } = E
    // [이름, 누른 점(보드 좌표: 위 끝에서 44px), 목록이 뜰 쪽(-1 왼쪽, 1 오른쪽)]
    const SP = kind === 'pc' ? [['왼쪽 목록', E.W(700, 44), -1], ['오른쪽 목록', E.W(40, 44), 1]] : [['왼쪽 목록', E.W(250, 44), -1], ['오른쪽 목록', E.W(60, 44), 1]]
    for (const [name, S, side] of SP) {
      // 메뉴 쪽 = side 방향, 그 밖 = 위·아래·반대 옆
      const toward = { x: S.x + side * 32, y: S.y }
      const others = [['위', { x: S.x, y: S.y - 30 }], ['아래', { x: S.x, y: S.y + 32 }], ['반대 옆', { x: S.x - side * 32, y: S.y }]]
      await step(`${tag} S ${name}: 누르면 목록이 옆에 뜸`, async () => {
        await E.reset()
        await E.hold(S)
        const rows = await menuRows(page)
        const xs = rows.map((r) => r.x), ys = rows.map((r) => r.y)
        const sideOk = rows.length > 0 && (side < 0 ? Math.max(...xs) < S.x : Math.min(...xs) > S.x)
        check(`${tag} S ${name}: 줄이 누른 점의 ${side < 0 ? '왼쪽' : '오른쪽'}(위가 아님)`, sideOk && Math.min(...ys) > S.y - 60, { press: S, x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] })
        if (kind === 'phone' && side < 0) await E.shot('side-menu-phone')
        await E.up()
        await sleep(300)
      })
      await step(`${tag} S ${name}: 그 옆으로 = 메뉴 고르기`, async () => {
        await E.reset()
        await E.hold(S)
        await E.line(S, toward, 4, 15)
        await sleep(200)
        const a = await hp(page)
        check(`${tag} S ${name}: 옆(메뉴 쪽) = 메뉴 그대로·사각형 없음`, a.rows.length > 0 && a.area === null && a.areaSeen === 0, brief(a))
        await E.up()
        await sleep(300)
      })
      for (const [dir, to] of others) {
        await step(`${tag} S ${name}: ${dir}쪽 = 사각형`, async () => {
          await E.reset()
          await E.hold(S)
          await E.line(S, to, 4, 15)
          await sleep(250)
          const a = await hp(page)
          check(`${tag} S ${name}: ${dir}쪽은 메뉴가 사라지고 사각형(pick)`, a.area === 'pick' && !a.rows.length, brief(a))
          await E.up()
          await sleep(300)
          await E.reset()
        })
      }
    }
    await closeAll()
  })
}

// ===== 묶음 card: 카드 몸통·머리 띠·스크롤 칸·터미널(기본 모드) =====
// 기본 모드에서 보드가 누름을 가져가는 카드 몸통 빈 곳을 화면에서 찾음(머리 띠·스크롤 칸·data-board-ui·단추·입력칸·터미널 화면 제외)
const BLANK_JS = (id) => {
  const card = document.querySelector(`[data-board-item="${id}"]`)
  if (!card) return null
  const r = card.getBoundingClientRect()
  const bad = '[data-board-ui], [data-card-head], input, textarea, select, button, a[href], label, [data-board-scroll], .xterm, [contenteditable]'
  for (let fy = 0.2; fy < 0.97; fy += 0.07)
    for (let fx = 0.05; fx < 0.97; fx += 0.07) {
      const x = r.x + r.width * fx, y = r.y + r.height * fy
      const e = document.elementFromPoint(x, y)
      if (e && e.closest('[data-board-item]') === card && !e.closest(bad)) return { x, y, tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 40) }
    }
  return null
}
// 메뉴 없는 자리에서 0.4초 뒤 화면 변화 없음(꺾쇠·게이지·흔들림 없음): 0.4초 뒤(450·520·600ms) 고리가 눌린 점에서 안 벗어남(흔들림 없음)·게이지 없음·메뉴 줄 없음·phase press 그대로
// (0.4초 전과 모양 전체를 비교하지 않음: 누름 직후 스프링이 0.5초쯤까지 출렁여 전후 비교가 안 됨)
async function quiet(E, at) {
  await E.down(at)
  await sleep(450)
  const s1 = await hp(E.page)
  await sleep(70)
  const s2 = await hp(E.page)
  await sleep(80)
  const s3 = await hp(E.page)
  const still = [s1, s2, s3].every((s) => s.ringXY && Math.abs(s.ringXY[0] - (at.x - E.host.x)) < 0.05 && Math.abs(s.ringXY[1] - (at.y - E.host.y)) < 0.05)
  return { s1, s2, s3, still, ok: [s1, s2, s3].every((s) => !s.rows.length && s.phase === 'press' && !s.arcShown) && still, a: s3, note: { phase: [s1.phase, s3.phase], arc: [s1.arcShown, s3.arcShown], xy: [s1.ringXY, s2.ringXY, s3.ringXY], at } }
}
const tapState = (page, id) => page.evaluate((id) => { const e = document.querySelector(`[data-board-item="${id}"]`); return JSON.stringify({ z: e?.style.zIndex, attrs: e ? e.getAttributeNames().sort().map((n) => `${n}=${n === 'style' ? '' : e.getAttribute(n)}`) : null, cls: String(e?.className ?? '').split(' ').filter((c) => !c.startsWith('css-')).sort().join(' ') }) }, id)
async function gCard() {
  await eachKind(async (kind) => {
    const E = await prep(kind, { term: kind === 'pc' })
    const { page, tag, fx } = E
    const ids = [...fx.folders.map((f) => f.id), ...(fx.term ? [fx.term.id] : [])]
    let spot = null, spotId = 0
    for (const id of ids) {
      const s = await page.evaluate(BLANK_JS, id)
      if (s) { spot = s; spotId = id; break }
    }
    await step(`${tag} C0 기본 모드 카드 몸통에서 보드가 가져가는 빈 곳 찾기`, async () => {
      if (spot) info(`${tag} 카드 몸통 빈 곳 = 카드 ${spotId}의 (${Math.round(spot.x)},${Math.round(spot.y)}) <${spot.tag} ${spot.cls}>`)
      else info(`${tag} 기본 모드에서 보드가 가져가는 카드 몸통 빈 곳이 없음(폴더·터미널 카드 몸통 전체가 data-board-ui·스크롤 칸·단추·터미널 화면)`)
      if (spot) check(`${tag} C0 빈 곳을 찾음`, true, { spotId, ...spot })
      else skip(`${tag} C0 기본 모드 카드 몸통 빈 곳`, '(못 봄) 폴더·터미널 카드 몸통 전체가 data-board-ui·스크롤 칸·단추라 기본 모드에선 보드가 가져가는 빈 곳이 없음 -> 메뉴 없는 카드 몸통은 선택 모드(SL3)에서 봄')
    })
    if (spot) {
      await step(`${tag} C1 카드 몸통 빈 곳: 0.5초 = 메뉴 없음·화면 변화 없음, 위로 끌어도 고르기 사각형, 안 움직이고 떼면 탭`, async () => {
        const at = { x: spot.x, y: spot.y }
        await E.reset()
        await E.tap(at)
        const tapped = await tapState(page, spotId)
        await E.reset()
        const q = await quiet(E, at)
        check(`${tag} C1 메뉴 줄 없음 + 0.4초 뒤 게이지·흔들림 없음`, q.ok, q.note)
        await E.up()
        await sleep(400)
        const stillTap = await tapState(page, spotId)
        check(`${tag} C1 안 움직이고 떼면 예전 탭과 같은 상태(그 카드 고름)`, stillTap === tapped, { tapped: tapped.slice(0, 160), hold: stillTap.slice(0, 160) })
        await E.reset()
        await E.hold(at)
        await E.line(at, { x: at.x, y: at.y - 40 }, 6, 15)
        await sleep(150)
        const b = await hp(page)
        await E.up()
        await sleep(300)
        check(`${tag} C1 위로 끌면 고르기 사각형(pick)`, b.area === 'pick', brief(b))
      })
    }
    await step(`${tag} C2 카드 머리 띠를 0.5초 누른 뒤 끌면 카드가 움직임(사각형 없음)`, async () => {
      await E.reset()
      const id = fx.folders[0].id
      const p0 = (await posOf([id]))[id]
      const h = await headPoint(page, id)
      await E.hold(h)
      const a = await hp(page)
      await E.line(h, { x: h.x + 60, y: h.y + 40 }, 8, 15)
      await sleep(150)
      const b = await hp(page)
      await E.up()
      await sleep(600)
      const p1 = (await posOf([id]))[id]
      check(`${tag} C2 머리 띠 0.5초: 메뉴 줄 없음, 끄는 동안 사각형 없음`, !a.rows.length && b.area === null && b.areaSeen === 0, { hold: brief(a), drag: brief(b) })
      check(`${tag} C2 카드가 (60,40)쯤 움직임`, p1.x - p0.x > 30 && p1.y - p0.y > 15, { dx: p1.x - p0.x, dy: p1.y - p0.y })
      await resetFix(fx)
    })
    await step(`${tag} C3 넘치는 스크롤 칸에서 0.5초 뒤 끌면 그 칸이 스크롤됨(사각형 없음)`, async () => {
      await E.reset()
      const sc = page.locator(`${item(fx.manyId)} [data-board-scroll]`).first()
      const over = await sc.evaluate((e) => e.scrollHeight > e.clientHeight + 1)
      if (!over) return skip(`${tag} C3 스크롤 칸이 안 넘침`, '목록 40개인데도 안 넘침')
      const b = await sc.boundingBox()
      const at = { x: b.x + b.width / 2, y: b.y + b.height * 0.75 }
      // 기준선: 바로 끌기(누르고 있기 없음)가 이 환경에서 칸을 스크롤하는지(CDP 터치가 안 스크롤하면 아래 비교가 의미 없음)
      let base = null
      if (kind === 'phone') {
        const t0 = await sc.evaluate((e) => e.scrollTop)
        await E.down(at)
        await E.line(at, { x: at.x, y: at.y - 70 }, 8, 15)
        await E.up()
        await sleep(300)
        base = (await sc.evaluate((e) => e.scrollTop)) - t0
        info(`${tag} C3 기준선(누르고 있기 없이 바로 끌기)으로 scrollTop ${t0} -> ${t0 + base}`)
        await E.reset()
      }
      const top0 = await sc.evaluate((e) => e.scrollTop)
      await E.hold(at, kind === 'phone' ? 450 : HOLD_WAIT) // 폰: 앱 N(400ms) 뒤·브라우저 길게 누름(약 500ms) 전
      const a = await hp(page)
      await E.line(at, { x: at.x, y: at.y - 70 }, 8, 15)
      await sleep(200)
      const s = await hp(page)
      await E.up()
      await sleep(300)
      const top1 = await sc.evaluate((e) => e.scrollTop)
      if (kind === 'phone') {
        // 참고: 브라우저 길게 누름(약 500ms)을 넘기면 터치 스크롤이 안 시작되는지(앱 밖 동작)
        await E.reset()
        const t2 = await sc.evaluate((e) => e.scrollTop)
        await E.hold(at, HOLD_WAIT)
        await E.line(at, { x: at.x, y: at.y - 70 }, 8, 15)
        await E.up()
        await sleep(300)
        info(`${tag} C3 참고: 0.56초 누른 뒤 끌기 scrollTop ${t2} -> ${await sc.evaluate((e) => e.scrollTop)} (브라우저 길게 누름 뒤)`)
      }
      check(`${tag} C3 메뉴 줄 없음, 끄는 동안 사각형 없음`, !a.rows.length && s.area === null && s.areaSeen === 0, { hold: brief(a), drag: brief(s) })
      if (kind === 'phone') {
        if (base > 20) check(`${tag} C3 터치로 0.45초 뒤 끌어도 그 칸이 스크롤됨(scrollTop ${top0} -> ${top1}, 기준선 +${base})`, top1 > top0 + 20, { top0, top1, base })
        else skip(`${tag} C3 0.5초 뒤 끌면 칸이 스크롤됨`, `(못 봄) 기준선(바로 끌기)도 CDP 터치로는 칸이 안 스크롤됨(+${base}px)`)
      } else info(`${tag} C3 마우스로 끌어도 칸은 안 스크롤됨(브라우저 기본, 예전과 같음) scrollTop ${top0} -> ${top1}`)
    })
    if (kind === 'pc' && fx.term) {
      await step(`${tag} C4 터미널 화면 위 길게 누름은 예전과 같음(보드 메뉴·사각형 없음)`, async () => {
        await E.reset({ term: true })
        const r = await rectOf(page.locator(`${item(fx.term.id)} .xterm-screen`))
        const at = ctr(r)
        await E.hold(at)
        const a = await hp(page)
        await E.line(at, { x: at.x + 60, y: at.y - 40 }, 8, 15)
        await sleep(150)
        const b = await hp(page)
        await E.up()
        await sleep(300)
        check(`${tag} C4 터미널 위: 메뉴 줄·사각형 없음`, !a.rows.length && b.area === null && b.areaSeen === 0 && !b.rows.length, { hold: brief(a), drag: brief(b) })
      })
    }
    await closeAll()
  })
}

// ===== 묶음 cam: 이동 모드 =====
async function gCam() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag, fx } = E
    const mid = bg(E, 'mid')
    const cardPt = async (id) => ctr(await rectOf(page.locator(`${item(id)} [data-dir-cell]`).first()))
    await step(`${tag} CM1 이동 모드에서 바탕 0.5초 = 메뉴(꺾쇠 없음)`, async () => {
      await E.reset()
      check(`${tag} CM1 준비: 이동 모드 켬`, await enterCam(E))
      const m = await freeBg(E) // 이동 모드 알약·판이 가린 곳을 피함
      await E.hold(m)
      const a = await hp(page)
      check(`${tag} CM1 메뉴 줄 있음`, a.rows.length > 0, brief(a))
      check(`${tag} CM1 메뉴에 "이동 모드 끝내기" 줄`, a.rows.includes('이동 모드 끝내기'), a.rows)
      if (kind === 'phone') await E.shot('cam-menu-phone')
      await E.up()
      await sleep(300)
      await page.keyboard.press('Escape') // 안 움직이고 떼서 남은 메뉴를 닫음
      await sleep(400)
      const e = await hp(page)
      info(`${tag} CM1 남은 메뉴에서 Esc: 메뉴 ${e.rows.length ? '남음' : '닫힘'}, 이동 모드 ${e.cam ? '유지' : '꺼짐'}`)
    })
    await step(`${tag} CM2 카드 위도 같음(바탕 취급)`, async () => {
      await E.reset()
      check(`${tag} CM2 준비: 이동 모드 켬`, await enterCam(E)) // Esc로 모드가 꺼질 수 있어 따로 켬
      const at = await cardPt(fx.folders[0].id)
      await E.hold(at)
      const a = await hp(page)
      check(`${tag} CM2 카드 위 0.5초: 메뉴 줄 있음(바탕 취급)`, a.rows.length > 0, brief(a))
      await E.up()
      await sleep(400)
    })
    await step(`${tag} CM3 메뉴 쪽이 아닌 방향 = 영역(점선), 떼면 영역 맞춤 + [이전] 활성`, async () => {
      await E.reset()
      await enterCam(E)
      const k0 = await settleCam(page, 4000)
      const before = await hp(page)
      const S = await freeBg(E)
      const first = { x: S.x + 30, y: S.y }, last = kind === 'pc' ? E.W(1000, 250) : E.W(340, 380)
      await E.hold(S)
      await E.line(S, first, 4, 15)
      await sleep(150)
      const a = await hp(page)
      check(`${tag} CM3 메뉴가 사라지고 영역 사각형 [data-board-area=""]`, a.area === '' && !a.rows.length, brief(a))
      await E.line(first, last, 10, 15)
      await sleep(140)
      const c = await hp(page)
      await E.up()
      await sleep(300)
      const k1 = await settleCam(page, 5000)
      const end = await hp(page)
      check(`${tag} CM3 끄는 동안 영역(점선, 고르기 아님)·카메라 그대로`, c.area === '' && !camMoved(k0, c.area === '' ? k0 : k1), brief(c))
      check(`${tag} CM3 뗀 뒤 영역에 맞춤(배율·자리 바뀜)·[이전] 활성(이전 ${before.back} -> ${end.back})`, camMoved(k0, k1, 1) && end.back === true && before.back !== true && end.cam && !end.sel, { k0, k1, ...brief(end) })
    })
    await step(`${tag} CM4 메뉴 쪽 = 메뉴, "이동 모드 끝내기"를 고르면 모드 꺼짐`, async () => {
      await E.reset()
      await enterCam(E)
      const ok = await viaMenu(E, '이동 모드 끝내기', await freeBg(E))
      const s = await waitHp(page, (v) => !v.cam, 2500)
      check(`${tag} CM4 이동 모드 꺼짐`, ok && !!s, brief(await hp(page)))
    })
    if (kind === 'pc') {
      await step(`${tag} CM5 간이 이동(Alt 누른 동안)도 같음`, async () => {
        await E.reset()
        await page.keyboard.down('Alt')
        await sleep(150)
        await E.hold(mid)
        const a = await hp(page)
        check(`${tag} CM5 Alt 누른 채 바탕 0.5초: 메뉴 줄 있음`, a.rows.length > 0, brief(a))
        await E.line(mid, { x: mid.x + 30, y: mid.y }, 4, 15)
        await sleep(200)
        const b = await hp(page)
        await E.up()
        await sleep(300)
        await page.keyboard.up('Alt')
        await sleep(300)
        check(`${tag} CM5 메뉴 아닌 방향 = 영역 사각형`, b.area === '' && !b.rows.length, brief(b))
      })
      await step(`${tag} CM6 (관찰) 이동 모드에서 메뉴 + Esc: 남은 메뉴(HP)와 오른쪽 클릭 메뉴(예전)`, async () => {
        for (const how of ['남은 메뉴(HP)', '오른쪽 클릭 메뉴']) {
          await E.reset()
          await enterCam(E)
          const m = await freeBg(E)
          if (how === '오른쪽 클릭 메뉴') await page.mouse.click(m.x, m.y, { button: 'right' })
          else {
            await E.hold(m)
            await E.up()
          }
          await sleep(600)
          const open = await hp(page)
          await page.keyboard.press('Escape')
          await sleep(1200)
          const e1 = await hp(page)
          await page.keyboard.press('Escape')
          await sleep(1200)
          const e2 = await hp(page)
          info(`${tag} CM6 ${how}: 열림 줄 ${open.rows.length}·모드 ${open.cam ? '켜짐' : '꺼짐'} -> Esc 1번: 줄 ${e1.rows.length}·모드 ${e1.cam ? '켜짐' : '꺼짐'} -> Esc 2번: 줄 ${e2.rows.length}`)
        }
      })
    }
    await closeAll()
  })
}

// ===== 묶음 dbl: 두 번 탭 뒤 끌기 = 확대만 =====
async function gDbl() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag } = E
    const mid = bg(E, 'mid')
    for (const mode of ['기본 모드', '이동 모드']) {
      await step(`${tag} DB ${mode}: 두 번 탭 뒤 옆으로 끌기 = 배율 그대로·사각형 없음, 아래로 끌기 = 확대`, async () => {
        await E.reset({ cam: '0,0,0.6' })
        if (mode === '이동 모드') check(`${tag} DB 준비: 이동 모드 켬`, await enterCam(E))
        const mid = mode === '이동 모드' ? await freeBg(E) : bg(E, 'mid')
        const k0 = await settleCam(page, 4000)
        await page.evaluate(() => (window.__areaSeen = 0))
        await E.dblDown(mid)
        await E.line(mid, { x: mid.x + 120, y: mid.y }, 12, 15)
        await sleep(140)
        const m1 = await hp(page)
        await E.up()
        await sleep(400)
        const k1 = await settleCam(page, 4000)
        check(`${tag} DB ${mode}: 가로만 끌면 배율 그대로(${k0.s.toFixed(3)} -> ${k1.s.toFixed(3)})`, near(k0.s, k1.s, 0.002), { k0, k1 })
        check(`${tag} DB ${mode}: 사각형·영역이 한 번도 안 보임`, m1.area === null && m1.areaSeen === 0 && !m1.rows.length, brief(m1))
        await E.dblDown(mid)
        await E.line(mid, { x: mid.x, y: mid.y + 100 }, 12, 15)
        await sleep(140)
        const m2 = await hp(page)
        await E.up()
        await sleep(400)
        const k2 = await settleCam(page, 4000)
        check(`${tag} DB ${mode}: 아래로 끌기 = 확대(${k1.s.toFixed(3)} -> ${k2.s.toFixed(3)})`, k2.s > k1.s * 1.05 && m2.areaSeen === 0, { k1, k2, ...brief(m2) })
      })
    }
    await step(`${tag} DB 16px 기다림 없음: 8px 넘으면 바로 확대`, async () => {
      await E.reset({ cam: '0,0,0.6' })
      const k0 = await settleCam(page, 4000)
      await E.dblDown(mid)
      await E.line(mid, { x: mid.x, y: mid.y + 12 }, 3, 15) // 12px 아래(판정 16px 전)
      await sleep(250)
      const k1 = await camOf(page)
      await E.up()
      await sleep(300)
      check(`${tag} DB 12px만 끌어도 배율이 이미 바뀜`, k1.s > k0.s * 1.01, { k0: k0.s, k1: k1.s })
    })
    await closeAll()
  })
}

// ===== 묶음 sel: 선택 모드 안 =====
async function gSel() {
  await eachKind(async (kind) => {
    const E = await prep(kind)
    const { page, tag, fx } = E
    const mid = bg(E, 'mid')
    const [c1, c2] = fx.folders.map((f) => f.id)
    const cardPt = async (id) => ctr(await rectOf(page.locator(`${item(id)} [data-dir-cell]`).first()))
    await step(`${tag} SL1 선택 모드 바탕 바로 끌기 = 고르기 사각형`, async () => {
      await E.reset()
      check(`${tag} SL1 준비: 선택 모드 켬`, await enterSel(E))
      const S = mid, last = kind === 'pc' ? E.W(900, 300) : E.W(340, 420)
      await E.down(S)
      await E.line(S, last, 12, 15)
      await sleep(140)
      const a = await hp(page)
      await E.up()
      await sleep(350)
      const b = await hp(page)
      check(`${tag} SL1 바로 끌면 [data-board-area="pick"]`, a.area === 'pick' && !a.rows.length, brief(a))
      check(`${tag} SL1 떼면 걸친 카드가 골라짐`, same(b.picked, await expectedPick(E, S, last)) && b.picked.length > 0, brief(b))
    })
    await step(`${tag} SL2 0.5초 = 메뉴, 메뉴 아닌 방향 = 고르기 사각형으로 더 고름`, async () => {
      const prev = (await hp(page)).picked
      const S = bg(E, 'right')
      await E.hold(S)
      const a = await hp(page)
      check(`${tag} SL2 메뉴 줄 있음`, a.rows.length > 0, brief(a))
      const first = { x: S.x, y: S.y + 30 }
      await E.line(S, first, 4, 15)
      await sleep(200)
      const b = await hp(page)
      await E.line(first, kind === 'pc' ? E.W(900, 250) : E.W(250, 400), 12, 15)
      await sleep(120)
      await E.up()
      await sleep(350)
      const end = await hp(page)
      check(`${tag} SL2 아래쪽 = 메뉴가 사라지고 사각형(pick)`, b.area === 'pick' && !b.rows.length, brief(b))
      check(`${tag} SL2 뗀 뒤에도 선택 모드, 고른 카드 수가 줄지 않음(${prev.length} -> ${end.picked.length})`, end.sel && end.picked.length >= prev.length, brief(end))
    })
    await step(`${tag} SL3 선택 모드 카드 몸통 0.5초 = 메뉴 없음·화면 변화 없음, 아무 방향 끌기 = 고르기 사각형`, async () => {
      const at = await cardPt(c1)
      const q = await quiet(E, at)
      check(`${tag} SL3 카드 몸통 0.5초: 메뉴 줄 없음 + 0.4초 뒤 게이지·흔들림 없음`, q.ok, q.note)
      const a = q.a
      if (kind === 'phone') await E.shot('card-body-sel-phone')
      await E.line(at, { x: at.x, y: at.y + 40 }, 6, 15)
      await sleep(150)
      const b = await hp(page)
      await E.up()
      await sleep(300)
      check(`${tag} SL3 아래로 끌면 고르기 사각형(위든 아래든 어느 방향이든)`, b.area === 'pick', brief(b))
    })
    await step(`${tag} SL4 선택 모드 카드 탭 = 고르기·빼기(예전)`, async () => {
      await E.reset()
      await enterSel(E)
      const at = await cardPt(c2)
      await E.tap(at)
      await sleep(250)
      const a = await hp(page)
      await E.tap(at)
      await sleep(250)
      const b = await hp(page)
      check(`${tag} SL4 탭 = 고르기, 다시 탭 = 빼기`, same(a.picked, [c2]) && !b.picked.length, { a: a.picked, b: b.picked })
    })
    await closeAll()
  })
}

// ===== 묶음 adm: 관리 탁자(/admin) =====
async function gAdm() {
  const E = await (async () => {
    const page = await openPage('pc')
    await page.goto(`${WEB_URL}/admin?cam=0,0,1`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    await page.waitForSelector(item('list'), { state: 'attached', timeout: 15000 })
    await settleCam(page)
    await page.evaluate(() => {
      window.__areaSeen = 0
      new MutationObserver(() => {
        if (document.querySelector('[data-board-area]')) window.__areaSeen++
      }).observe(document.body, { subtree: true, childList: true, attributes: true })
    })
    return { page, tag: '[PC /admin]' }
  })()
  const { page, tag } = E
  const blank = await page.evaluate(() => {
    const free = (x, y) => {
      const h = document.elementFromPoint(x, y)
      return !!h?.closest('[data-board-host]') && !h.closest('[data-board-item], [data-board-ui]')
    }
    for (let y = innerHeight - 100; y > 260; y -= 24)
      for (let x = innerWidth - 60; x > 40; x -= 24) if ([[0, 0], [-40, 0], [40, 0], [0, -40], [0, 40], [60, 0], [-60, 0], [0, 60]].every(([dx, dy]) => free(x + dx, y + dy))) return { x, y }
    return null
  })
  if (!blank) {
    skip(`${tag} 빈 바탕을 못 찾음`, '(못 봄) 관리 탁자에 위에 메뉴가 뜰 만큼의 빈 바탕이 없음')
    return
  }
  info(`${tag} 빈 바탕 점 (${blank.x},${blank.y})`)
  const down = async (at) => (await page.mouse.move(at.x, at.y), await page.mouse.down())
  await step(`${tag} AM1 바탕 0.5초 = 메뉴, 줄에서 떼면 고름`, async () => {
    await down(blank)
    await sleep(HOLD_WAIT)
    const a = await hp(page)
    check(`${tag} AM1 메뉴 줄(전체 보기·이동 모드·선택 모드)`, ['전체 보기', '이동 모드', '선택 모드'].every((t) => a.rows.includes(t)), brief(a))
    const row = rowOf(await menuRows(page), '선택 모드')
    await moveSteps(page, blank, row, 10, 15)
    await sleep(150)
    await page.mouse.up()
    const s = await waitHp(page, (v) => v.sel, 2500)
    check(`${tag} AM1 "선택 모드" 줄에서 떼면 선택 모드`, !!s, brief(await hp(page)))
    await page.locator('[data-sel-pill] [data-sel-toggle]').evaluate((e) => e.click()).catch(() => {})
    await waitHp(page, (v) => !v.sel, 2500)
  })
  await step(`${tag} AR1 메뉴가 뜬 뒤 오른쪽 아래 = 사각형(pick), 떼면 선택 모드 + 걸친 카드`, async () => {
    await page.reload()
    await page.waitForSelector(item('list'), { state: 'attached', timeout: 15000 })
    await settleCam(page)
    await page.evaluate(() => {
      window.__areaSeen = 0
      new MutationObserver(() => {
        if (document.querySelector('[data-board-area]')) window.__areaSeen++
      }).observe(document.body, { subtree: true, childList: true, attributes: true })
    })
    const lastPt = { x: 300, y: 300 } // 왼쪽 목록 카드에 걸침
    await down(blank)
    await sleep(HOLD_WAIT)
    await moveSteps(page, blank, { x: blank.x - 30, y: blank.y }, 4, 15) // 왼쪽 = 메뉴 아님
    await sleep(250)
    const a = await hp(page)
    await moveSteps(page, { x: blank.x - 30, y: blank.y }, lastPt, 14, 15)
    await sleep(140)
    const b = await hp(page)
    await page.mouse.up()
    await sleep(500)
    const end = await hp(page)
    check(`${tag} AR1 첫 방향 왼쪽 = 메뉴가 사라지고 사각형(pick)`, a.area === 'pick' && !a.rows.length, brief(a))
    check(`${tag} AR1 끄는 동안 사각형(pick) 유지`, b.area === 'pick', brief(b))
    check(`${tag} AR1 떼면 선택 모드 + 걸친 카드가 골라짐`, end.sel && end.picked.length + (end.n ?? 0) > 0, brief(end))
  })
  await closeAll()
}

// ===== 묶음 ctx: 오른쪽 클릭 메뉴(PC) =====
async function gCtx() {
  const E = await prep('pc')
  const { page, tag } = E
  const mid = bg(E, 'mid'), out = bg(E, 'right')
  const rc = async (at) => page.mouse.click(at.x, at.y, { button: 'right' })
  await step(`${tag} X1 오른쪽 클릭 = 메뉴 열림`, async () => {
    await rc(mid)
    await waitHp(page, (s) => s.rows.length > 0, 3000)
    const s = await hp(page)
    check(`${tag} X1 메뉴 줄이 열림`, s.rows.includes('전체 보기'), brief(s))
    await sleep(200)
    const row = rowOf(await menuRows(page), '선택 모드')
    await page.mouse.move(row.x, row.y, { steps: 6 })
    await sleep(150)
    const h = await hp(page)
    check(`${tag} X1 마우스를 줄 위로 옮기면 줄 강조`, h.on.includes('선택 모드'), brief(h))
  })
  await step(`${tag} X2 줄 클릭 = 고름`, async () => {
    const row = rowOf(await menuRows(page), '선택 모드')
    await page.mouse.click(row.x, row.y)
    const s = await waitHp(page, (v) => v.sel, 2500)
    const closed = await waitHp(page, (v) => !v.rows.length, 2500)
    check(`${tag} X2 줄을 눌러 고르면 선택 모드 켜짐 + 메뉴 닫힘`, !!s && !!closed, brief(await hp(page)))
  })
  await step(`${tag} X3 밖 클릭 = 닫힘 · Esc = 닫힘`, async () => {
    await E.reset()
    await rc(mid)
    await waitHp(page, (s) => s.rows.length > 0, 3000)
    const k0 = await settleCam(page, 3000)
    await sleep(200)
    await page.mouse.click(out.x, out.y)
    await sleep(500)
    const a = await hp(page)
    const k1 = await settleCam(page, 3000)
    check(`${tag} X3 메뉴 밖 클릭 = 닫힘, 화면·모드 그대로`, !a.rows.length && !a.sel && !a.cam && !camMoved(k0, k1, 0.5), brief(a))
    await rc(mid)
    await waitHp(page, (s) => s.rows.length > 0, 3000)
    await sleep(200)
    await page.keyboard.press('Escape')
    await sleep(500)
    const b = await hp(page)
    check(`${tag} X3 Esc = 닫힘, 아무것도 안 골라짐`, !b.rows.length && !b.sel && !b.cam, brief(b))
  })
  await closeAll()
}

// ===== 실행 =====
const GROUPS = [
  ['menu', '기본 모드 메뉴 쪽', gMenu],
  ['rect', '메뉴 밖 = 사각형', gRect],
  ['stay', '안 움직이고 뗌 = 메뉴 남음', gStay],
  ['side', '위 끝 근처 = 옆 목록', gSide],
  ['card', '카드 몸통·머리 띠·스크롤 칸·터미널', gCard],
  ['cam', '이동 모드', gCam],
  ['dbl', '두 번 탭 끌기 = 확대만', gDbl],
  ['sel', '선택 모드', gSel],
  ['adm', '관리 탁자', gAdm],
  ['ctx', '오른쪽 클릭 메뉴', gCtx],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const hard = setTimeout(async () => {
  console.log('시간 초과(25분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 25 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  const first = await env.makeUser('f16chk-a')
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await first.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: LIMIT })
  accounts.a = { key: 'a', name: 'f16chk-a', api: first, uid: first.uid, state: await loginState('f16chk-a') }
  env.instKey = await env.startWorker(first)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  mkdirSync(FXDIR(), { recursive: true })
  devFolder = await mkNode(first, 'FOLDER', 'f16-dev', { dev: MAIN })

  const warm = await T.browser.newContext({ viewport: { width: 1280, height: 800 }, storageState: accounts.a.state })
  const wp = await warm.newPage()
  for (const path of ['/', '/devices', '/admin', '/']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()

  // 준비: 쓰는 바탕 점이 정말 빈 바탕인지
  setGroup('setup')
  for (const kind of KINDS) {
    const E = await prep(kind)
    for (const [name, [x, y]] of Object.entries(BGW[kind])) {
      const p = E.W(x, y)
      const hit = await E.page.evaluate(({ x, y }) => {
        const e = document.elementFromPoint(x, y)
        return { item: e?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null, ui: !!e?.closest('[data-board-ui]'), host: !!e?.closest('[data-board-host]') }
      }, p)
      check(`(준비) ${E.tag} 바탕 점 ${name} (${p.x},${p.y}) = 카드·UI 없는 보드 바탕`, hit.item === null && !hit.ui && hit.host, hit)
    }
    info(`${E.tag} 보드 host 자리 ${fmt(E.host)}`)
    await closeAll()
  }

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  for (const e of bad) console.log(`    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`)
  check('콘솔 오류 없음(일부러 낸 실패 응답 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 200)} ${e.url}`).join(''))
  info(`거른 콘솔 오류(일부러 낸 실패) ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  check('브라우저 기본 대화상자(alert·confirm) 없음', dialogs.length === 0, dialogs.join(' | '))
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(흔들림 원인 후보)`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await runnerPage?.context().close().catch(() => {})
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup (정리) ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
const num = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${num(r, 'PASS')} | ${num(r, 'FAIL')} | ${num(r, 'SKIP')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${num(results, 'PASS')} · 실패 ${fails.length} · 건너뜀 ${num(results, 'SKIP')} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 700) : ''}`)
for (const r of results.filter((x) => x.status === 'SKIP')) console.log(`  SKIP [${r.group}] ${r.name} -- ${r.note}`)
for (const n of notes) console.log(`  NOTE [${n.group}] ${n.text}`)
for (const s of suspects) console.log(`  SUSPECT [${s.group}] ${s.text}`)
console.log(`스크린샷: ${OUT}/ · 폰 그림: ${SMOKE}/hp-*.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
