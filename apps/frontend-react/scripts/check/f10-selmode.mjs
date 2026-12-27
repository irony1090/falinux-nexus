// F10 시험: 선택 모드 + 키 길게 눌러 모드 토글(작업E 6번, vault REF-select-mode.md · 12-09 선택 모드 키 = Ctrl, REF-move-mode.md CM8)
// K 키 길게 누르기 · S 고르기 · M 같이 옮기기 · D 기본 모드 누르고 있기 뒤 사각형(HP 12-18)·두 번 누르기 확대 · T 터치 · R 회귀 · L 모양
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051, 작업 트리 서버 코드) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f9 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f10-selmode.mjs   환경변수: ONLY=K,S,M,D,T,R,L SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 스크린샷 = scripts/check/out/f10/ (실패 = fail-<묶음>-n.png, 모양 = look-*.png). 화면 값(시간·색·거리)은 앱 상수를 읽지 않고 여기에 직접 적었다
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, allow, camOf, chipTo, dragTo, setGroup as setF4Group, settleCam, sleep, tapSelect, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { GONE_404, A, account, accounts, cardsOfBoard, getCard, headPoint, menuRows, mkCard, mkZone, moveSteps, newBoard, patchCard, press, putMembers, rectOf, rowOf, touchOf, until } from './f5-lib.mjs'
import { focusedUid, termText } from './f6-lib.mjs'
import { altTwice, ctrlTwice } from './lib.mjs'
import { PW } from './f4-env.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f10')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 스크린샷만 지움

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14
const GREEN = 'rgb(46, 125, 50)' // 약속: 선택 모드 초록(밝게)
const GREEN_DARK = 'rgb(102, 187, 106)' // 약속: 어둡게
const OUT_MSG = '구역 밖으로는 주인만 꺼낼 수 있습니다'
const NOTICE = '.MuiSnackbarContent-message'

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
    await within(focus?.keyboard.up('Shift').catch(() => {}), 2000)
    await within(focus?.keyboard.up('Alt').catch(() => {}), 2000)
    await within(focus?.keyboard.up('Control').catch(() => {}), 2000)
    await within(focus?.mouse.up().catch(() => {}), 2000)
  }
}
const shot = async (page, name) => {
  await Promise.all(shots)
  await page.screenshot({ path: `${OUT}/${name}.png` })
}
const sleepTo = (t) => sleep(Math.max(0, t - Date.now()))

// ===== 창 =====
const CTXS = []
const PC = { viewport: { width: 1440, height: 900 } }
const TOUCH = { viewport: { width: 1100, height: 800 }, hasTouch: true }
const dialogs = []
async function open(who = 'a', kind = 'pc') {
  const ctx = await T.browser.newContext({ ...(kind === 'touch' ? TOUCH : PC), locale: 'ko-KR', storageState: accounts[who].state })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), `${who}-${kind}`)
  page.on('dialog', (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`)
    void d.dismiss().catch(() => {})
  })
  page.reqs = trackReqs(page)
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
// 쓰기 요청 기록(서버로 간 것만): { m, p, b }
function trackReqs(page) {
  const log = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (!u.pathname.startsWith('/api/') || r.method() === 'GET') return
    log.push({ m: r.method(), p: u.pathname.slice(4), b: r.postData() })
  })
  return log
}
const movesReqs = (page) => page.reqs.filter((r) => r.m === 'POST' && /\/boards\/[^/]+\/cards\/move$/.test(r.p))
const patchPosReqs = (page) => page.reqs.filter((r) => r.m === 'PATCH' && /^\/cards\/\d+$/.test(r.p) && /"[xy]"/.test(r.b ?? ''))

// ===== 계정·장비 =====
let devFolder = 0
let runnerPage = null
const FXDIR = () => join(T.env.fx, 'f10')
async function loginState(name) {
  const ctx = await T.browser.newContext()
  const r = await ctx.request.post(`${WEB_URL}/api/users/session`, { data: { identification: name, password: PW } })
  if (r.status() !== 200) throw new Error(`로그인 ${name}: ${r.status()}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}
// 터미널 실행은 "탭 id가 붙은 요청"이라 따로 열어 둔 창에서 보냄(끝날 때까지 안 닫음)
async function asTab(method, path, body) {
  if (!runnerPage) {
    const hash = (await A().must('POST', '/boards', { name: 'f10-runner' })).hash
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

// ===== 시험 탁자(폴더 카드 3장 + 터미널 1장) =====
const FW = 320, FH = 240
const LAY_PC = { cards: [[64, 96], [448, 96], [832, 96]], size: [FW, FH], term: [64, 432, 560, 320] }
const LAY_TOUCH = { cards: [[32, 96], [352, 96], [672, 96]], size: [288, 208], term: [32, 352, 520, 320] }
async function mkFix(name, lay) {
  const hash = await newBoard(name)
  const folders = []
  for (const [x, y] of lay.cards) {
    const c = await mkCard(hash, x, y, lay.size[0], lay.size[1])
    folders.push({ id: c.id, rect: { x, y, w: lay.size[0], h: lay.size[1] } })
  }
  const term = await mkTerm(hash, lay.term)
  return { hash, folders, term, ids: [...folders.map((f) => f.id), term.id], cards: [...folders, term] }
}
const resetFix = async (fx) => {
  for (const c of fx.cards) await patchCard(c.id, c.rect)
}
let FIX_PC, FIX_TOUCH
const mainFix = async () => (FIX_PC ??= await mkFix('f10-main', LAY_PC))
const touchFix = async () => (FIX_TOUCH ??= await mkFix('f10-touch', LAY_TOUCH))

// ===== 화면 읽기 =====
const item = (id) => `[data-board-item="${id}"]`
const ctr = (r, fx = 0.5, fy = 0.5) => ({ x: r.x + r.w * fx, y: r.y + r.h * fy })
const UI_JS = () => {
  const q = (s) => document.querySelector(s)
  const g = q('[data-hold-gauge]')
  const frame = q('[data-sel-frame]')
  return {
    gauge: g?.getAttribute('data-hold-gauge') ?? null,
    to: g?.getAttribute('data-hold-to') ?? null,
    ready: !!g?.hasAttribute('data-hold-ready'),
    gaugeText: g ? g.innerText.replace(/\s+/g, ' ').trim() : '',
    sel: !!q('[data-sel-pill]'),
    selFrame: !!frame,
    selShadow: frame ? getComputedStyle(frame).boxShadow : '',
    hint: !!q('[data-sel-hint]'),
    cam: !!q('[data-cam-pill]'),
    camFrame: !!q('[data-cam-frame]'),
    panel: !!q('[data-spot-panel]'), // 이동 모드(12-09, vault REF-move-mode.md) = 알약·테두리·위치 판, 간이(Alt 누른 채) = 판 없음
    n: q('[data-sel-pill] [data-sel-count]') ? Number(q('[data-sel-pill] [data-sel-count]').getAttribute('data-sel-count')) : null,
    clearDisabled: q('[data-sel-pill] [data-sel-clear]') ? q('[data-sel-pill] [data-sel-clear]').disabled || q('[data-sel-pill] [data-sel-clear]').classList.contains('Mui-disabled') : null,
    picked: [...document.querySelectorAll('[data-board-picked]')].map((e) => Number(e.getAttribute('data-board-item'))).sort((a, b) => a - b),
    area: q('[data-board-area]') ? q('[data-board-area]').getAttribute('data-board-area') : null,
    origin: document.querySelectorAll('[data-board-origin]').length,
    items: document.querySelectorAll('[data-board-item]').length,
    out: document.querySelectorAll('[data-card-out]').length,
    zoom: !!q('[data-zoom-seg]'),
    areaSeen: window.__areaSeen ?? 0,
  }
}
const ui = (page) => page.evaluate(UI_JS)
const brief = (s) => {
  const o = {}
  for (const k of ['gauge', 'to', 'ready', 'sel', 'selFrame', 'cam', 'camFrame', 'panel', 'n', 'picked', 'area', 'origin']) if (s[k] !== null && s[k] !== false && !(Array.isArray(s[k]) && !s[k].length)) o[k] = s[k]
  return o
}
const waitUi = (page, pred, ms = 3000) => waitFor(async () => pred(await ui(page)), ms, 80)
const cardsNow = async (hash) => (await cardsOfBoard(hash)).length
const camNow = (page) => camOf(page)

async function goTo(page, fx, { cam = '0,0,1', term = false } = {}) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${fx.hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of fx.ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  if (term) {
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

// ===== 모드·키 =====
// 키를 눌러 두고 probes(ms)마다 화면 상태를 찍은 뒤 upAt(ms)에 뗌
async function holdKey(page, key, upAt, probes = []) {
  const t0 = Date.now()
  await page.keyboard.down(key)
  const snaps = []
  for (const at of probes) {
    await sleepTo(t0 + at)
    snaps.push(await ui(page))
  }
  await sleepTo(t0 + upAt)
  await page.keyboard.up(key)
  return snaps
}
async function resetMode(page) {
  await page.evaluate(() => document.activeElement?.blur())
  const s = await ui(page)
  if (s.sel) await page.locator('[data-sel-pill] [data-sel-toggle]').click()
  else if (s.cam) await page.locator('[data-cam-pill] [data-cam-toggle]').click()
  await waitUi(page, (v) => !v.sel && !v.cam && !v.gauge, 3000)
  await sleep(100)
}
async function menuPick(page, at, label) {
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await waitFor(async () => (await menuRows(page)).length > 0, 3000)
  const rows = await menuRows(page)
  const row = rowOf(rows, label)
  if (!row) {
    await page.keyboard.press('Escape')
    return { rows: rows.map((r) => r.t) }
  }
  await page.mouse.move(row.x, row.y, { steps: 6 })
  await sleep(120)
  await page.mouse.click(row.x, row.y)
  await sleep(300)
  return { rows: rows.map((r) => r.t), row: row.t }
}
// 선택 모드로(Ctrl 길게, 뗄 때 전환). 안 되면 메뉴로 — 그 사실을 알림
async function enterSel(page) {
  await resetMode(page)
  await holdKey(page, 'Control', 950)
  if (await waitUi(page, (v) => v.sel, 2500)) return true
  info('Ctrl 길게로 선택 모드가 안 켜져 메뉴로 켬')
  await menuPick(page, BG.mid, '선택 모드')
  return waitUi(page, (v) => v.sel, 2500)
}
async function enterCam(page) {
  await resetMode(page)
  await holdKey(page, 'Alt', 950)
  return waitUi(page, (v) => v.cam, 2500)
}
let BG = { top: { x: 330, y: 60 }, mid: { x: 700, y: 400 }, right: { x: 1000, y: 520 } }

// ===== 몸짓 도우미 =====
const bodyAt = async (page, id) => ctr(await rectOf(page.locator(`${item(id)} [data-dir-cell]`)))
const termAt = async (page, id) => ctr(await rectOf(page.locator(`${item(id)} .xterm-screen`)))
const cardBox = (page, id) => rectOf(page.locator(item(id)))
async function click(page, at) {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await sleep(40)
  await page.mouse.up()
  await sleep(180)
}
async function pickClick(page, id) {
  await click(page, await bodyAt(page, id))
}
// 점들을 따라 끌기. during() = 뗴기 직전에 한 번 부르는 읽기
async function pathDrag(page, pts, { steps = 8, pause = 15, during, after } = {}) {
  await page.mouse.move(pts[0].x, pts[0].y)
  await page.mouse.down()
  for (let i = 1; i < pts.length; i++) await moveSteps(page, pts[i - 1], pts[i], steps, pause)
  await sleep(140)
  const seen = during ? await during() : undefined
  await page.mouse.up()
  await sleep(after ?? 250)
  return seen
}
// 두 번 누르기: 짧게 눌렀다 떼고 곧바로 다시 누른 채로 둠(이어서 움직임·뗌은 부른 쪽)
async function dblPress(page, at) {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await sleep(30)
  await page.mouse.up()
  await sleep(60)
  await page.mouse.down()
}
// HP(2026-12-18, vault REF-hold-pick.md): 누르고 0.5초 기다린 뒤 메뉴 쪽이 아닌 방향으로 20px = 사각형으로 고정. 메뉴가 옆에 뜨면(위 끝 근처) 반대 옆으로. 돌려주는 값 = 그 20px 끝 점
async function holdAim(page, from, tc) {
  if (tc) await tc.start(from)
  else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
  }
  await sleep(520)
  const rows = await menuRows(page)
  const dir = rows.some((r) => r.x > from.x + 20) ? -1 : 1 // 목록이 오른쪽에 떴으면 왼쪽으로, 아니면 오른쪽
  const to = { x: from.x + dir * 20, y: from.y }
  if (tc) await tc.line(from, to, { steps: 3 })
  else await moveSteps(page, from, to, 3, 15)
  return to
}
const posOf = async (ids) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, ((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h }))(await getCard(id))])))
const deltaOf = (a, b) => ({ dx: b.x - a.x, dy: b.y - a.y })
const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ===== 묶음 K: 키 길게 누르기·두 번(Ctrl = 선택 모드, 왼쪽 Alt = 이동 모드. CM8, vault REF-move-mode.md) =====
async function gK() {
  const fx = await mainFix()
  await resetFix(fx)
  const page = await open('a')
  await goTo(page, fx)

  await step('K1 Ctrl 길게 = 게이지 -> 다 차면 대기 -> 뗄 때 선택 모드', async () => {
    await resetMode(page)
    const [s4, s9] = await holdKey(page, 'Control', 1100, [400, 1000])
    check('K1 Ctrl 0.4초: [data-hold-gauge="sel"] data-hold-to = sel, ready 없음', s4.gauge === 'sel' && s4.to === 'sel' && !s4.ready && !s4.sel, brief(s4))
    check('K1 1초(누른 채): data-hold-ready + "떼면 선택 모드 켜기", 아직 안 켜짐', s9.gauge === 'sel' && s9.ready && s9.gaugeText.includes('떼면 선택 모드 켜기') && !s9.sel, brief(s9))
    await waitUi(page, (v) => v.sel, 2500)
    const on = await ui(page)
    check('K1 떼면 선택 알약·초록 테두리, 게이지 없음', on.sel && on.selFrame && !on.gauge && !on.cam, brief(on))
    check('K1 테두리 색 = 초록(box-shadow에 rgb(46, 125, 50))', on.selShadow.includes(GREEN), on.selShadow)
    check('K1 켠 직후 안내(data-sel-hint) 보임', on.hint, brief(on))
    await sleep(3300)
    check('K1 3초 뒤 안내 사라짐, 모드는 그대로', !(await ui(page)).hint && (await ui(page)).sel, brief(await ui(page)))
  })

  await step('K2 0.5초에 떼면 취소', async () => {
    await resetMode(page)
    const [s4] = await holdKey(page, 'Control', 500, [400])
    await sleep(300)
    const a = await ui(page)
    await sleep(900)
    const b = await ui(page)
    check('K2 0.4초 시점엔 게이지가 보였음', s4.gauge === 'sel', brief(s4))
    check('K2 0.5초에 떼면 0.3초 뒤 게이지·모드 없음', !a.gauge && !a.sel && !a.selFrame && !a.cam, brief(a))
    check('K2 그 뒤 1.2초가 지나도 모드 없음(남은 타이머 없음)', !b.gauge && !b.sel && !b.selFrame && !b.cam, brief(b))
  })

  await step('K3 선택 모드에서 Ctrl 길게 = 꺼짐', async () => {
    check('K3 준비: 선택 모드 켬', await enterSel(page))
    const [s4, s9] = await holdKey(page, 'Control', 1100, [400, 1000])
    check('K3 Ctrl 0.4초: 게이지 data-hold-to = normal(끄기)', s4.gauge === 'sel' && s4.to === 'normal', brief(s4))
    check('K3 1초(누른 채): "떼면 선택 모드 끄기", 아직 선택 모드', s9.ready && s9.gaugeText.includes('떼면 선택 모드 끄기'), brief(s9))
    await waitUi(page, (v) => !v.sel && !v.gauge, 2500)
    const off = await ui(page)
    check('K3 떼면 선택 알약·테두리 없음, 기본 배율 알약', !off.sel && !off.selFrame && !off.gauge && off.zoom, brief(off))
  })

  await step('K4 Alt·Ctrl 서로 바꾸기', async () => {
    await resetMode(page)
    const [a4, a9] = await holdKey(page, 'Alt', 960, [400, 900])
    check('K4 Alt 0.4초: 게이지 alt -> cam', a4.gauge === 'move' && a4.to === 'cam', brief(a4))
    check('K4 Alt 0.9초: 이동 모드(알약·파란 테두리·위치 판)', a9.cam && a9.camFrame && a9.panel && !a9.sel && !a9.gauge, brief(a9))
    await sleep(300)
    const [h4] = await holdKey(page, 'Control', 1100, [400])
    check('K4 이동 모드 중 Ctrl 0.4초: 게이지 ctrl -> sel + "선택 모드로 바꾸기"', h4.gauge === 'sel' && h4.to === 'sel' && h4.gaugeText.includes('선택 모드로 바꾸기'), brief(h4))
    await waitUi(page, (v) => v.sel, 2500)
    const h9 = await ui(page)
    check('K4 떼면 선택 모드(이동 모드 알약·테두리·판 없음)', h9.sel && h9.selFrame && !h9.cam && !h9.camFrame && !h9.panel, brief(h9))
    await pickClick(page, fx.folders[0].id)
    const picked = await ui(page)
    check('K4 카드 하나 고름(n=1)', picked.n === 1 && picked.picked.length === 1, brief(picked))
    const [b4, b9] = await holdKey(page, 'Alt', 960, [400, 900])
    check('K4 선택 모드에서 Alt 0.4초: 게이지 alt -> cam', b4.gauge === 'move' && b4.to === 'cam', brief(b4))
    check('K4 Alt 0.9초: 이동 모드(위치 판까지, 선택 꺼짐·고름 없음)', b9.cam && b9.panel && !b9.sel && !b9.selFrame && !b9.picked.length, brief(b9))
    await sleep(300)
    await holdKey(page, 'Control', 960)
    await waitUi(page, (v) => v.sel, 2500)
    const back = await ui(page)
    check('K4 선택 모드로 돌아오면 고름이 0장(풀려 있음), 위치 판 없음', back.sel && back.n === 0 && !back.picked.length && !back.panel, brief(back))
    await resetMode(page)
  })

  await step('K5 다른 키를 같이 누르면 취소', async () => {
    await resetMode(page)
    for (const [label, when] of [['0.1초에', 100], ['다 찬 뒤(1초)', 1000]]) {
      const t0 = Date.now()
      await page.keyboard.down('Control')
      await sleepTo(t0 + when)
      await page.keyboard.press('KeyA')
      await sleep(300)
      const s4 = await ui(page)
      await sleepTo(t0 + when + 900)
      const s9 = await ui(page)
      await page.keyboard.up('Control')
      await sleep(400)
      const e = await ui(page)
      check(`K5 Ctrl 누른 채 ${label} A: 게이지 사라지고 계속 눌러도 안 뜸`, !s4.gauge && !s9.gauge, { after: brief(s4), later: brief(s9) })
      check(`K5 ${label} A 뒤 떼도 모드 없음`, !e.sel && !e.selFrame && !e.cam && !e.gauge, brief(e))
    }
    // 입력칸
    await page.evaluate(() => {
      const i = document.createElement('input')
      i.id = 'f10-input'
      i.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;width:200px'
      document.body.appendChild(i)
      i.focus()
    })
    await page.keyboard.down('Shift')
    await sleep(60)
    await page.keyboard.press('A')
    await page.keyboard.press('B')
    await page.keyboard.up('Shift')
    await sleep(900)
    const v = await page.locator('#f10-input').inputValue()
    const after = await ui(page)
    check('K5 입력칸에서 Shift+글자 = 대문자 입력 그대로', v === 'AB', { value: v })
    check('K5 그때 모드도 안 켜짐', !after.sel && !after.cam && !after.gauge, brief(after))
    // 입력칸에서도 Ctrl은 뗄 때 전환
    await page.locator('#f10-input').focus()
    const [i4, i10] = await holdKey(page, 'Control', 1100, [400, 1000])
    const onUp = await waitUi(page, (v) => v.sel, 2500)
    check('K5 입력칸 포커스 + Ctrl: 0.4초 게이지, 1초에도 누르고 있으면 모드 안 바뀜', i4.gauge === 'sel' && !i4.sel && i10.gauge === 'sel' && !i10.sel, { at400: brief(i4), at1000: brief(i10) })
    check('K5 입력칸 포커스 + Ctrl을 떼면 선택 모드', !!onUp, brief(await ui(page)))
    await resetMode(page)
    await page.evaluate(() => document.getElementById('f10-input')?.remove())
    await resetMode(page)
  })

  await step('K6 Alt 누른 채 카드 위 끌기', async () => {
    await resetMode(page)
    const k0 = await settleCam(page)
    const before = await posOf([fx.folders[1].id])
    const from = await bodyAt(page, fx.folders[1].id)
    await page.mouse.move(from.x, from.y)
    await page.keyboard.down('Alt')
    await page.mouse.down()
    await moveSteps(page, from, { x: from.x + 80, y: from.y + 50 }, 10, 20)
    await sleep(160)
    const mid = await ui(page)
    await page.mouse.up()
    const k1 = await settleCam(page)
    const during = await ui(page)
    await page.keyboard.up('Alt')
    await sleep(250)
    const end = await ui(page)
    const after = await posOf([fx.folders[1].id])
    check('K6 끄는 동안 간이 이동 모드 알약(게이지·위치 판 없음)', mid.cam && !mid.gauge && !mid.panel, brief(mid))
    check('K6 화면이 약 (80,50) 이동, 배율 그대로', near(k1.tx - k0.tx, 80, 3) && near(k1.ty - k0.ty, 50, 3) && near(k1.s, k0.s, 0.001), { dx: k1.tx - k0.tx, dy: k1.ty - k0.ty })
    check('K6 카드는 안 움직임(API)', same(before, after), after)
    check('K6 뗐을 때 Alt를 누르고 있는 동안은 알약 유지(위치 판 없음)', during.cam && !during.panel, brief(during))
    check('K6 Alt 떼면 기본 모드(알약 없음, 배율 알약 있음)', !end.cam && !end.camFrame && !end.panel && end.zoom && !end.sel, brief(end))
    await sleep(900)
    check('K6 그 뒤에도 모드 없음(0.8초 타이머 없음)', !(await ui(page)).cam && !(await ui(page)).sel, brief(await ui(page)))
  })

  await step('K7 Ctrl 누른 채 마우스·휠 = 취소(다 찬 뒤에도)', async () => {
    await resetMode(page)
    for (const [label, when, act] of [
      ['0.3초 뒤 클릭', 300, () => click(page, BG.right)],
      ['다 찬 뒤(1초) 클릭', 1000, () => click(page, BG.right)],
      ['다 찬 뒤(1초) 휠', 1000, async () => {
        await page.mouse.move(BG.right.x, BG.right.y)
        await page.mouse.wheel(0, 100)
      }],
    ]) {
      const t0 = Date.now()
      await page.keyboard.down('Control')
      await sleepTo(t0 + when)
      await act()
      await sleepTo(t0 + 1500)
      const s = await ui(page)
      await page.keyboard.up('Control')
      await sleep(400)
      const e = await ui(page)
      check(`K7 Ctrl ${label}: 누르는 동안 게이지·모드 없음`, !s.sel && !s.cam && !s.gauge && !s.selFrame, brief(s))
      check(`K7 Ctrl ${label}: 뗀 뒤에도 모드 없음`, !e.sel && !e.cam, brief(e))
      await sleep(500)
    }
  })

  await step('K8 Shift 길게 = 아무 일 없음', async () => {
    await resetMode(page)
    const snaps = await holdKey(page, 'Shift', 1500, [400, 900, 1400])
    await sleep(500)
    const a = await ui(page)
    check('K8 기본 모드에서 Shift 1.5초 = 게이지·모드 없음', [...snaps, a].every((s) => !s.gauge && !s.sel && !s.cam), [...snaps, a].map(brief))
    check('K8 준비: 선택 모드 켬', await enterSel(page))
    await sleep(500)
    const held = await holdKey(page, 'Shift', 1500, [400, 900, 1400])
    await sleep(500)
    const b = await ui(page)
    check('K8 선택 모드에서 Shift 1.5초 = 게이지 없음, 선택 모드 그대로', [...held, b].every((s) => !s.gauge && s.sel), [...held, b].map(brief))
    await resetMode(page)
  })

  await step('K9 Ctrl 두 번 = 선택 모드 켜기·끄기', async () => {
    await resetMode(page)
    await sleep(500)
    await ctrlTwice(page)
    check('K9 Ctrl 두 번 = 선택 모드', !!(await waitUi(page, (v) => v.sel && v.selFrame, 2000)), brief(await ui(page)))
    await sleep(600)
    await ctrlTwice(page)
    check('K9 다시 두 번 = 꺼짐', !!(await waitUi(page, (v) => !v.sel && !v.selFrame, 2000)), brief(await ui(page)))
    await sleep(600)
    for (const [label, act] of [
      ['간격 0.6초', () => ctrlTwice(page, 600)],
      ['Ctrl 한 번', () => page.keyboard.press('Control')],
      ['두 번 사이에 다른 키(b)', async () => {
        await page.keyboard.press('Control')
        await page.keyboard.press('KeyB')
        await page.keyboard.press('Control')
      }],
      ['두 번 사이에 클릭', async () => {
        await page.keyboard.press('Control')
        await click(page, BG.right)
        await page.keyboard.press('Control')
      }],
    ]) {
      await act()
      await sleep(700)
      const s = await ui(page)
      check(`K9 Ctrl ${label} = 안 켜짐`, !s.sel && !s.cam && !s.gauge, brief(s))
      await resetMode(page)
      await sleep(400)
    }
  })

  // 마우스·손가락을 누르고 있는 동안의 Alt·Ctrl 길게·두 번은 안 셈(12-09)
  await step('K10 카드를 끄는 도중의 Alt·Ctrl = 모드 안 켜짐', async () => {
    for (const [label, isCtrl, act] of [
      ['Ctrl 1초 눌렀다 뗌', true, () => holdKey(page, 'Control', 1000, [400, 900])],
      ['Ctrl 두 번', true, () => ctrlTwice(page)],
      ['Alt 1초(길게)', false, () => holdKey(page, 'Alt', 1000, [400, 900])],
      ['Alt 두 번', false, () => altTwice(page)],
    ]) {
      await resetFix(fx)
      await goTo(page, fx)
      const { id, rect } = fx.folders[0]
      const from = await headPoint(page, id)
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await moveSteps(page, from, { x: from.x + 64, y: from.y + 48 }, 6, 20)
      const snaps = (await act()) ?? []
      await sleep(200)
      snaps.push(await ui(page))
      await page.mouse.up()
      await sleep(600)
      const end = await ui(page)
      check(`K10 끄는 도중 ${label}: 누르는 동안 선택 모드·위치 판 없음`, snaps.every((s) => !s.sel && !s.panel), snaps.map(brief))
      check(`K10 끄는 도중 ${label}: 놓은 뒤에도 선택·이동 모드 안 켜짐`, !end.sel && !end.selFrame && !end.cam && !end.camFrame && !end.panel && !end.gauge, brief(end))
      if (isCtrl) {
        const got = await until(() => getCard(id), (c) => c.x === rect.x + 64 && c.y === rect.y + 48, 4000)
        check(`K10 끄는 도중 ${label}: 카드 끌기는 그대로 끝남(+64,+48)`, got.ok, got.v && { x: got.v.x, y: got.v.y })
      } else info(`K10 끄는 도중 ${label} 뒤 카드 자리 = ${fmt((await posOf([id]))[id])}`)
      await resetMode(page)
    }
    await resetFix(fx)
  })

  await step('K10 손가락으로 끄는 도중의 Ctrl = 선택 모드 안 켜짐', async () => {
    const tp = await open('a', 'touch')
    const touch = await touchOf(tp)
    for (const [label, act] of [
      ['Ctrl 1초 눌렀다 뗌', () => holdKey(tp, 'Control', 1000)],
      ['Ctrl 두 번', () => ctrlTwice(tp)],
    ]) {
      await resetFix(fx)
      await goTo(tp, fx)
      const from = await headPoint(tp, fx.folders[0].id)
      await touch.start(from)
      await sleep(40)
      await touch.line(from, { x: from.x + 64, y: from.y + 48 }, { steps: 8 })
      await act()
      await touch.end()
      await sleep(600)
      const end = await ui(tp)
      check(`K10 손가락으로 끄는 도중 ${label}: 선택 모드 안 켜짐`, !end.sel && !end.selFrame && !end.cam && !end.gauge, brief(end))
      await resetMode(tp)
    }
    await tp.context().close()
    focus = page
    await resetFix(fx)
  })

  await step('K10 폴더 칸 항목 끌기 중 Ctrl(= 복사) = 복사는 되고 선택 모드는 안 켜짐', async () => {
    const top = await mkNode(A(), 'FOLDER', 'f10-k10')
    const src = await mkNode(A(), 'SCRIPT', 'cc', { parent: top, content: 'echo cc\n' })
    const tgt = await mkNode(A(), 'FOLDER', 'tgt', { parent: top })
    const hash = await newBoard('f10-k10')
    const card = await mkCard(hash, 64, 96, 560, 320, { kind: 'folder', nodeId: top })
    const cell = (id) => page.locator(`${item(card.id)} [data-node-id="${id}"]`)
    const kids = async (id) => (await A().must('GET', `/nodes?parentId=${id}`)).map((n) => n.name)
    await goTo(page, { hash, ids: [card.id] })
    await cell(tgt).waitFor()
    await tapSelect(page, card.id) // TF: 끌기 출발 카드를 먼저 고름
    await dragTo(page, ctr(await rectOf(cell(src))), ctr(await rectOf(cell(tgt))))
    await sleep(80)
    const c = ctr(await rectOf(cell(tgt))) // 순서 미리보기로 칸이 비켜 갔을 수 있어 다시 잼
    await page.mouse.move(c.x, c.y, { steps: 3 })
    await page.keyboard.down('Control')
    await page.mouse.move(c.x + 1, c.y + 1)
    check('K10 (준비) 끌기 칩 = "→ tgt에 복사"', !!(await waitFor(async () => (await chipTo(page)) === '→ tgt에 복사', 4000)), await chipTo(page))
    await sleep(1000) // 끄는 동안 Ctrl을 길게
    const mid = await ui(page)
    await page.mouse.up()
    await sleep(150)
    await page.keyboard.up('Control') // 놓은 뒤에 Ctrl을 뗌
    await sleep(600)
    const end = await ui(page)
    check('K10 Ctrl 넣기 = 복사됨(원본 남고 대상에 사본)', !!(await waitFor(async () => (await kids(tgt)).includes('cc') && (await kids(top)).includes('cc'), 5000)), { top: await kids(top), tgt: await kids(tgt) })
    check('K10 복사 끌기 동안·놓고 Ctrl을 뗀 뒤 선택 모드 안 켜짐', !mid.sel && !end.sel && !end.selFrame && !end.cam && !end.gauge, { mid: brief(mid), end: brief(end) })
    await resetMode(page)
  })
}

// ===== 묶음 S: 고르기 =====
async function gS() {
  const fx = await mainFix()
  await resetFix(fx)
  const [c1, c2, c3] = fx.folders.map((f) => f.id)
  const page = await open('a')
  await goTo(page, fx, { term: true })
  const hashCards = () => cardsNow(fx.hash)

  await step('S1 메뉴로 켜고 끄기', async () => {
    await resetMode(page)
    const m1 = await menuPick(page, BG.mid, '선택 모드')
    const on = await waitUi(page, (v) => v.sel && v.selFrame)
    check('S1 바탕 오른쪽 클릭 메뉴 "선택 모드" -> 켜짐', on && m1.row === '선택 모드', m1)
    const m2 = await menuPick(page, BG.mid, '선택 모드 끝내기')
    const off = await waitUi(page, (v) => !v.sel && !v.selFrame)
    check('S1 다시 메뉴 = "선택 모드 끝내기" -> 꺼짐', off && m2.row === '선택 모드 끝내기', m2)
    check('S1 선택 모드가 아닐 때 메뉴 이름 = "선택 모드"(끝내기 아님)', m1.rows.includes('선택 모드') && !m1.rows.includes('선택 모드 끝내기'), m1.rows)
  })

  await step('S2 폴더 카드 몸통 클릭 = 고르기·빼기', async () => {
    await enterSel(page)
    const items0 = (await ui(page)).items, api0 = await hashCards()
    await pickClick(page, c1)
    const a = await ui(page)
    check('S2 목록 줄 클릭 = 그 카드 data-board-picked, 1장', same(a.picked, [c1]) && a.n === 1, brief(a))
    check('S2 카드 수 그대로(새 카드 안 열림)', a.items === items0 && (await hashCards()) === api0, { dom: [items0, a.items], api: [api0, await hashCards()] })
    await pickClick(page, c1)
    const b = await ui(page)
    check('S2 다시 클릭 = 풀림(0장)', !b.picked.length && b.n === 0, brief(b))
    const head = await headPoint(page, c2)
    await click(page, head)
    const c = await ui(page)
    check('S2 머리 띠 탭도 고르기', same(c.picked, [c2]) && c.n === 1, brief(c))
    await click(page, head)
    check('S2 머리 띠 다시 탭 = 풀림', !(await ui(page)).picked.length, brief(await ui(page)))
  })

  await step('S3 바탕에서 끌어 일부만 걸치기', async () => {
    await resetFix(fx)
    await goTo(page, fx, { term: true })
    await enterSel(page)
    await pickClick(page, c3)
    const from = BG.top // 카드 위쪽 바탕
    const r1 = await cardBox(page, c1), r2 = await cardBox(page, c2)
    const to = { x: r2.x + 40, y: r1.y + 50 }
    const seen = await pathDrag(page, [from, { x: from.x + 12, y: from.y }, to], {
      during: async () => ({ ...(await ui(page)), r1, r2 }),
    })
    check('S3 끄는 동안 [data-board-area="pick"] 보임', seen.area === 'pick', { area: seen.area, from, to })
    check('S3 끄는 동안 걸친 두 장에 미리 고리(고른 1장 + 2장)', same(seen.picked, [c1, c2, c3].sort((a, b) => a - b)), seen.picked)
    const end = await ui(page)
    check('S3 떼면 걸친 두 장 + 이미 고른 한 장 = 3장, 사각형 사라짐', same(end.picked, [c1, c2, c3].sort((a, b) => a - b)) && end.n === 3 && end.area === null, brief(end))
    check('S3 카드는 안 움직임(API)', same(await posOf([c1, c2, c3]), Object.fromEntries(fx.folders.map((f) => [f.id, f.rect]))), await posOf([c1]))
  })

  await step('S4 바탕 탭 = 모두 풂, 모두 풀기 단추', async () => {
    const before = await ui(page)
    await click(page, BG.right)
    const a = await ui(page)
    check('S4 바탕 클릭 = 0장, [data-sel-clear] 흐림(disabled)', !a.picked.length && a.n === 0 && a.clearDisabled === true && before.picked.length === 3, { before: brief(before), after: brief(a) })
    await pickClick(page, c1)
    await pickClick(page, c2)
    const b = await ui(page)
    await page.locator('[data-sel-pill] [data-sel-clear]').click()
    await sleep(200)
    const c = await ui(page)
    check('S4 두 장 고른 뒤 [data-sel-clear] 클릭 = 0장, 선택 모드는 그대로', b.n === 2 && !b.clearDisabled && c.n === 0 && !c.picked.length && c.sel, { b: brief(b), c: brief(c) })
  })

  await step('S5 카드 몸통에서 시작한 끌기 = 사각형', async () => {
    const before = await cardBox(page, c1)
    const from = await bodyAt(page, c1)
    const seen = await pathDrag(page, [from, { x: from.x + 20, y: from.y }, { x: from.x + 150, y: from.y + 60 }], { during: () => ui(page) })
    const after = await cardBox(page, c1)
    const end = await ui(page)
    check('S5 끄는 동안 고르기 사각형(pick)', seen.area === 'pick', brief(seen))
    check('S5 카드 자리 그대로(화면·API)', same(before, after) && same((await posOf([c1]))[c1], fx.folders[0].rect), { before, after })
    check('S5 놓으면 시작한 카드가 사각형에 걸쳐 고름에 들어옴', end.picked.includes(c1) && end.area === null, brief(end))
    await click(page, BG.right)
  })

  await step('S6 Esc·끄기 단추', async () => {
    await pickClick(page, c1)
    await page.evaluate(() => document.activeElement?.blur())
    const focusBody = await page.evaluate(() => document.activeElement === document.body)
    await page.keyboard.press('Escape')
    const off = await waitUi(page, (v) => !v.sel && !v.selFrame, 2000)
    check('S6 Esc(포커스 body) = 선택 모드 꺼짐', focusBody && off, { focusBody, ...brief(await ui(page)) })
    await enterSel(page)
    const again = await ui(page)
    check('S6 꺼졌다 다시 켜면 고름 0장(모드를 끄면 풀림)', again.sel && again.n === 0 && !again.picked.length, brief(again))
    await pickClick(page, c2)
    await page.locator('[data-sel-pill] [data-sel-toggle]').click()
    const off2 = await waitUi(page, (v) => !v.sel, 2000)
    await enterSel(page)
    const third = await ui(page)
    check('S6 [data-sel-toggle] 클릭 = 꺼짐, 다시 켜면 0장', off2 && third.sel && third.n === 0, brief(third))
  })

  await step('S7 터미널 카드 몸통 클릭', async () => {
    check('S7 준비: 터미널이 셸 프롬프트까지 뜸', /f4\$/.test((await termText(page, fx.term.uid)) ?? ''))
    await page.evaluate(() => document.activeElement?.blur())
    const at = await termAt(page, fx.term.id)
    await click(page, at)
    const a = await ui(page)
    const foc = await focusedUid(page)
    check('S7 터미널 카드 몸통 클릭 = 고름', a.picked.includes(fx.term.id) && a.n === 1, brief(a))
    check('S7 포커스가 xterm으로 안 감', foc === null, { focused: foc })
    const marker = 'selmode7marker'
    await page.keyboard.type(marker)
    await sleep(500)
    const text = (await termText(page, fx.term.uid)) ?? ''
    check('S7 키를 쳐도 터미널에 안 들어감', !text.includes(marker), { tail: text.slice(-80) })
    await click(page, at)
    check('S7 다시 클릭 = 풀림', !(await ui(page)).picked.length, brief(await ui(page)))
  })

  await step('S8 16px보다 작은 끌기 = 변화 없음', async () => {
    await pickClick(page, c3)
    const r1 = await cardBox(page, c1)
    const from = { x: r1.x + r1.w - 2, y: r1.y - 6 } // c1 오른쪽 위 귀퉁이에 걸치는 점
    const seen = await pathDrag(page, [from, { x: from.x + 11, y: from.y + 8 }], { steps: 4, during: () => ui(page) })
    const end = await ui(page)
    check('S8 12px쯤 끌기: 사각형은 그려져도(또는 안 그려져도) 놓으면 고름 변화 없음', same(end.picked, [c3]) && end.n === 1 && end.sel, { during: brief(seen), end: brief(end) })
    // 찾음-E2(작은 사각형 미리 고리): 끄는 동안에도 걸친 카드에 고리가 안 보임
    check('S8 끄는 동안 미리 고리 없음', [].concat(seen).every((u) => !u?.picked || same(u.picked, [c3])), { during: brief(seen) })
    await click(page, BG.right)
  })

  await step('S9 닫기 단추 = 안 닫힘', async () => {
    const api0 = await hashCards(), items0 = (await ui(page)).items
    const closeAt = ctr(await rectOf(page.locator(`${item(c1)} [data-act="close"]`)))
    await click(page, closeAt)
    await sleep(500)
    const a = await ui(page)
    check('S9 머리 띠 X 클릭 = 카드 안 닫힘(DOM·API)', a.items === items0 && (await hashCards()) === api0 && (await page.locator(item(c1)).count()) === 1, { items: [items0, a.items], api: [api0, await hashCards()] })
    check('S9 대신 그 카드가 골라짐', same(a.picked, [c1]) && a.n === 1, brief(a))
    await click(page, BG.right)
  })
}

// ===== 묶음 M: 같이 옮기기 =====
async function gM() {
  allow(GONE_404)
  allow(/status of (400|404|409)/)
  const fx = await mainFix()
  const [c1, c2, c3] = fx.folders.map((f) => f.id)
  const ids = [c1, c2, c3]
  const home = Object.fromEntries(fx.folders.map((f) => [f.id, f.rect]))
  const page = await open('a')
  const fresh = async () => {
    await resetFix(fx)
    await goTo(page, fx)
    await enterSel(page)
  }

  await step('M1·M2 세 장 같이 옮기기', async () => {
    await fresh()
    for (const id of ids) await pickClick(page, id)
    check('M1 준비: 세 장 골라짐', (await ui(page)).n === 3)
    page.reqs.length = 0
    const h = await headPoint(page, c2)
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 160, y: h.y + 96 }, 14, 15)
    await sleep(200)
    const mid = await ui(page)
    await shot(page, 'look-carry')
    await page.mouse.up()
    const got = await until(() => posOf(ids), (p) => ids.every((id) => p[id].x !== home[id].x || p[id].y !== home[id].y), 6000)
    await sleep(500)
    const p = await posOf(ids)
    const d = ids.map((id) => deltaOf(home[id], p[id]))
    check('M1 끄는 동안 원래 자리 점선 [data-board-origin] 3개', mid.origin === 3, brief(mid))
    check('M1 놓으면 세 장 모두 같은 차이(160,96)로 이동', got.ok && d.every((x) => x.dx === 160 && x.dy === 96), { d })
    check('M1 보드 좌표가 16 배수', ids.every((id) => p[id].x % 16 === 0 && p[id].y % 16 === 0), p)
    const mv = movesReqs(page)
    const body = mv[0] ? JSON.parse(mv[0].b) : null
    check('M1 POST .../cards/move 요청 1번(moves 3개), 자리 PATCH 0번', mv.length === 1 && body?.moves?.length === 3 && patchPosReqs(page).length === 0, { moves: mv.length, n: body?.moves?.length, patches: patchPosReqs(page).map((r) => r.p + ' ' + r.b) })
    const m2 = await ui(page)
    check('M2 옮긴 뒤에도 선택 모드·고름 3장 그대로', m2.sel && m2.n === 3 && same(m2.picked, [...ids].sort((a, b) => a - b)), brief(m2))
    await goTo(page, fx)
    const r = await Promise.all(ids.map((id) => cardBox(page, id)))
    check('M1 새로 고침 뒤에도 자리 유지(화면 = API)', ids.every((id, i) => near(r[i].x, p[id].x, 1.5) && near(r[i].y, p[id].y, 1.5)), { screen: r.map((q) => [q.x, q.y]), api: ids.map((id) => [p[id].x, p[id].y]) })
  })

  await step('M3 고르지 않은 카드 머리 띠 = 그 카드만', async () => {
    await fresh()
    await pickClick(page, c1)
    await pickClick(page, c2)
    page.reqs.length = 0
    const h = await headPoint(page, c3)
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 64, y: h.y + 64 }, 10, 15)
    await sleep(150)
    const mid = await ui(page)
    await page.mouse.up()
    await until(() => getCard(c3), (c) => c.x !== home[c3].x, 5000)
    await sleep(400)
    const p = await posOf(ids)
    const end = await ui(page)
    check('M3 끄는 동안 점선은 그 카드 하나', mid.origin === 1, brief(mid))
    check('M3 그 카드만 (64,64) 이동, 나머지 제자리', same(deltaOf(home[c3], p[c3]), { dx: 64, dy: 64 }) && same(p[c1], home[c1]) && same(p[c2], home[c2]), p)
    check('M3 고름 그대로(c1·c2), 선택 모드 그대로', same(end.picked, [c1, c2].sort((a, b) => a - b)) && end.sel, brief(end))
    check('M3 cards/move 요청 없음, 자리 PATCH 1번', movesReqs(page).length === 0 && patchPosReqs(page).length === 1, { moves: movesReqs(page).length, patches: patchPosReqs(page).length })
  })

  await step('M4 서버가 거절하면 전부 원래 자리', async () => {
    await fresh()
    for (const id of ids) await pickClick(page, id)
    await page.route('**/api/boards/*/cards/move', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: '시험용 거절' }) }))
    page.reqs.length = 0
    const h = await headPoint(page, c1)
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 160, y: h.y + 96 }, 12, 15)
    await sleep(150)
    await page.mouse.up()
    const notice = await waitFor(async () => (await page.locator(NOTICE).count()) > 0, 4000)
    const msg = notice ? (await page.locator(NOTICE).first().innerText()).trim() : ''
    const back = await waitFor(async () => {
      const r = await Promise.all(ids.map((id) => cardBox(page, id)))
      return ids.every((id, i) => near(r[i].x, home[id].x, 1.5) && near(r[i].y, home[id].y, 1.5))
    }, 5000)
    await page.unroute('**/api/boards/*/cards/move')
    check('M4 400을 받으면 세 장 모두 원래 자리로 돌아옴', back, { api: await posOf(ids) })
    check('M4 알림(Snackbar)이 뜸', notice, msg)
    check('M4 서버 값은 그대로(API)', same(await posOf(ids), home))
    check('M4 요청은 1번 갔음', movesReqs(page).length === 1, movesReqs(page).length)
    await page.waitForSelector(NOTICE, { state: 'detached', timeout: 8000 }).catch(() => {})
  })

  // M5·M6: 구역 탁자
  await step('M5 구역: 맞춘 카드가 섞인 묶음', async () => {
    const hash = await newBoard('f10-zone')
    const Z1 = await mkZone(hash, { x: 64, y: 128, w: 640, h: 400 }, '왼쪽 구역')
    const Z2 = await mkZone(hash, { x: 736, y: 128, w: 640, h: 400 }, '오른쪽 구역')
    const cs = await mkCard(hash, 96, 160, 256, 176)
    const cf = await mkCard(hash, 416, 192, 256, 176)
    const cx = await mkCard(hash, 64, 592, 256, 176)
    await patchCard(cs.id, { snap: { zoneId: Z1.id, slot: 'l' } })
    const s0 = await getCard(cs.id), f0 = await getCard(cf.id), x0 = await getCard(cx.id)
    check('M5 준비: cs = 왼쪽 구역에 맞춤(l), cf = 구역 안, cx = 구역 밖', s0.snap?.slot === 'l' && s0.zoneId === Z1.id && f0.zoneId === Z1.id && !x0.zoneId, { cs: [s0.snap, s0.zoneId, s0.w, s0.h], cf: f0.zoneId, cx: x0.zoneId })
    const f = { hash, ids: [cs.id, cf.id, cx.id] }
    await goTo(page, f)
    await enterSel(page)
    for (const id of f.ids) await pickClick(page, id)
    check('M5 세 장 골라짐', (await ui(page)).n === 3, brief(await ui(page)))
    const h = await headPoint(page, cf.id)
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 672, y: h.y }, 16, 15)
    await sleep(200)
    await page.mouse.up()
    await until(() => getCard(cx.id), (c) => c.x !== x0.x, 6000)
    await sleep(500)
    const s1 = await getCard(cs.id), f1 = await getCard(cf.id), x1 = await getCard(cx.id)
    check('M5 맞춘 카드: 맞춤 풀림 + 맞추기 전 크기 256x176 + 같은 차이(+672)', s1.snap === null && s1.w === 256 && s1.h === 176 && s1.x === s0.x + 672 && s1.y === s0.y, { snap: s1.snap, w: s1.w, h: s1.h, dx: s1.x - s0.x, dy: s1.y - s0.y, from: [s0.w, s0.h] })
    check('M5 구역 경계를 넘은 카드 = 놓인 자리 구역(오른쪽 구역)을 따름', s1.zoneId === Z2.id && f1.zoneId === Z2.id, { cs: s1.zoneId, cf: f1.zoneId, Z2: Z2.id })
    check('M5 구역 밖 카드는 구역 밖 그대로, 같은 차이로 이동', !x1.zoneId && x1.x === x0.x + 672 && x1.y === x0.y, { zone: x1.zoneId, dx: x1.x - x0.x })
    check('M5 cards/move 요청 1번, 자리 PATCH 0번', movesReqs(page).length === 1 && patchPosReqs(page).length === 0, { moves: movesReqs(page).length, patches: patchPosReqs(page).length })
  })

  await step('M6 방문자: 권한 없는 카드·구역 밖 금지', async () => {
    const b = await account('b'), c = await account('c')
    const hash = await newBoard('f10-visitor')
    const V = await mkZone(hash, { x: 256, y: 160, w: 640, h: 448 }, '방문 구역')
    await putMembers(V.id, [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }])
    const k1 = await mkCard(hash, 272, 176, 256, 176)
    const k2 = await mkCard(hash, 592, 176, 256, 176)
    const f = { hash, ids: [k1.id, k2.id] }
    const home2 = { [k1.id]: { x: 272, y: 176, w: 256, h: 176 }, [k2.id]: { x: 592, y: 176, w: 256, h: 176 } }

    const vc = await open('c')
    await goTo(vc, f)
    await enterSel(vc)
    await pickClick(vc, k1.id)
    const t = await ui(vc)
    const r1 = await cardBox(vc, k1.id), r2 = await cardBox(vc, k2.id)
    const drawing = await pathDrag(vc, [{ x: r1.x - 20, y: r1.y - 30 }, { x: r1.x - 8, y: r1.y - 30 }, { x: r2.x + r2.w + 20, y: r2.y + r2.h + 20 }], { during: () => ui(vc) })
    const u = await ui(vc)
    check('M6 (대조) 보기 방문자도 끄는 동안 사각형은 그려짐 — 걸친 카드만 안 고름', drawing.area === 'pick' && !drawing.picked.length, brief(drawing))
    check('M6 보기 방문자: 카드 탭으로 안 골라짐', t.sel && t.n === 0 && !t.picked.length, brief(t))
    check('M6 보기 방문자: 사각형에 걸려도 안 골라짐', u.n === 0 && !u.picked.length, brief(u))

    const vb = await open('b')
    await goTo(vb, f)
    await enterSel(vb)
    await pickClick(vb, k1.id)
    await pickClick(vb, k2.id)
    const p = await ui(vb)
    check('M6 조작 방문자: 두 장 골라짐', p.n === 2, brief(p))
    const h = await headPoint(vb, k1.id)
    await press(vb, h)
    await moveSteps(vb, h, { x: h.x, y: h.y + 420 }, 14, 15)
    await sleep(200)
    const out = await ui(vb)
    await shot(vb, 'look-visitor-out')
    await vb.mouse.up()
    const notice = await waitFor(async () => (await vb.locator(NOTICE).count()) > 0, 4000)
    const msg = notice ? (await vb.locator(NOTICE).first().innerText()).trim() : ''
    await sleep(800)
    check('M6 구역 밖으로 끄는 동안 빨간 점선 있음', out.out >= 1, { out: out.out })
    check('M6 놓으면 두 장 전부 제자리(API)', same(await posOf([k1.id, k2.id]), home2), await posOf([k1.id, k2.id]))
    check(`M6 알림 = "${OUT_MSG}"`, msg.includes(OUT_MSG), msg)
    check('M6 놓은 뒤에도 선택 모드·두 장 그대로', (await ui(vb)).sel, brief(await ui(vb)))
  })
}

// ===== 묶음 D: 기본 모드 누르고 있기 뒤 사각형(HP) · 두 번 누르기 확대 =====
async function gD() {
  const fx = await mainFix()
  await resetFix(fx)
  const [c1, c2, c3] = fx.folders.map((f) => f.id)
  const page = await open('a')
  await goTo(page, fx)

  await step('D1 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌어 카드에 걸침(HP: 예전 두 번 누르고 옆 끌기)', async () => {
    await resetMode(page)
    const r1 = await cardBox(page, c1), r2 = await cardBox(page, c2)
    const from = BG.top
    const aimed = await holdAim(page, from) // 20px = 판정(16px) 넘김
    await moveSteps(page, aimed, { x: r2.x + 40, y: r1.y + 60 }, 10, 15)
    await sleep(140)
    const mid = await ui(page)
    await page.mouse.up()
    await sleep(300)
    const end = await ui(page)
    check('D1 끄는 동안 [data-board-area="pick"]', mid.area === 'pick', brief(mid))
    check('D1 떼면 선택 모드가 켜지고 걸친 두 장이 골라짐', end.sel && end.selFrame && same(end.picked, [c1, c2].sort((a, b) => a - b)) && end.n === 2, brief(end))
    await resetMode(page)
  })

  await step('D2 두 번 누르고 세로 끌기 = 확대', async () => {
    await resetMode(page)
    await goTo(page, fx)
    const k0 = await camNow(page)
    await dblPress(page, BG.mid)
    await moveSteps(page, BG.mid, { x: BG.mid.x, y: BG.mid.y + 120 }, 12, 15)
    await sleep(140)
    const mid = await ui(page)
    await page.mouse.up()
    await sleep(300)
    const k1 = await settleCam(page)
    const end = await ui(page)
    check('D2 아래로 끌기 = 배율 커짐', k1.s > k0.s * 1.05, { from: k0.s, to: k1.s })
    check('D2 모드 없음·사각형 한 번도 안 그려짐', !end.sel && !end.selFrame && end.areaSeen === 0 && mid.area === null, { ...brief(end), areaSeen: end.areaSeen })
  })

  await step('D3 0.5초 누르고 작은 사각형(14 x 9px)만(HP)', async () => {
    await resetMode(page)
    const pos = await posOf([c1, c2, c3])
    const aimed = await holdAim(page, BG.right) // 방향 판정(20px) 뒤 14 x 9px 자리로 되돌림 · 가로·세로는 16px 미만
    await moveSteps(page, aimed, { x: BG.right.x + 14, y: BG.right.y + 9 }, 4, 15)
    await sleep(140)
    const mid = await ui(page)
    await page.mouse.up()
    await sleep(400)
    const end = await ui(page)
    check('D3 작은 사각형은 그려지지만(pick) 떼면 모드 없음', mid.area === 'pick' && !end.sel && !end.selFrame && !end.picked.length, { during: brief(mid), end: brief(end) })
    check('D3 카드 안 움직임', same(await posOf([c1, c2, c3]), pos))
  })

  await step('D4 이동 모드에서 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기 = 영역 맞춤(HP)', async () => {
    await goTo(page, fx)
    check('D4 준비: 이동 모드 켬', await enterCam(page))
    const k0 = await camNow(page)
    const r1 = await cardBox(page, c1), r2 = await cardBox(page, c2)
    const from = BG.top
    const aimed = await holdAim(page, from) // 20px = 판정(16px) 넘김
    await moveSteps(page, aimed, { x: r2.x + 40, y: r1.y + 60 }, 10, 15)
    await sleep(140)
    const mid = await ui(page)
    await page.mouse.up()
    await sleep(300)
    const k1 = await settleCam(page, 5000)
    const end = await ui(page)
    check('D4 끄는 동안 영역 사각형 [data-board-area=""](고르기 아님)', mid.area === '', brief(mid))
    check('D4 떼면 영역에 맞춤(카메라 바뀜), 선택 모드 안 켜짐', !end.sel && !end.picked.length && end.cam && (Math.abs(k1.s - k0.s) > 0.02 || Math.abs(k1.tx - k0.tx) > 5), { k0, k1, ...brief(end) })
    await resetMode(page)
  })
}

// ===== 묶음 T: 터치 =====
async function gT() {
  const fx = await touchFix()
  await resetFix(fx)
  const [c1, c2, c3] = fx.folders.map((f) => f.id)
  const home = Object.fromEntries(fx.folders.map((f) => [f.id, f.rect]))
  const page = await open('a', 'touch')
  const tc = await touchOf(page)
  await goTo(page, fx, { term: true })
  const TBG = { top: { x: 180, y: 60 }, mid: { x: 700, y: 450 }, low: { x: 800, y: 540 } }

  await step('T1 기본 모드 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기(HP: 예전 두 번 탭 후 옆 끌기)', async () => {
    await resetMode(page)
    const r1 = await cardBox(page, c1), r2 = await cardBox(page, c2)
    const from = TBG.top
    const aimed = await holdAim(page, from, tc) // 20px = 판정(16px) 넘김
    await tc.line(aimed, { x: r2.x + 40, y: r1.y + 60 }, { steps: 10 })
    await sleep(140)
    const mid = await ui(page)
    await tc.end()
    await sleep(300)
    const end = await ui(page)
    check('T1 끄는 동안 고르기 사각형(pick)', mid.area === 'pick', brief(mid))
    check('T1 떼면 선택 모드 + 걸친 두 장 고름', end.sel && same(end.picked, [c1, c2].sort((a, b) => a - b)), brief(end))
  })

  await step('T2 선택 모드 카드 몸통 탭', async () => {
    await enterSel(page)
    const items0 = (await ui(page)).items
    const at = await bodyAt(page, c3)
    await tc.tap(at)
    await sleep(250)
    const a = await ui(page)
    const focusedCell = await page.locator(`${item(c3)} [data-dir-cell][data-focused]`).count()
    check('T2 카드 몸통 탭 = 고르기(c3 하나)', same(a.picked, [c3]) && a.n === 1, brief(a))
    check('T2 카드 단추가 눌리지 않음(목록 줄 포커스 없음·카드 수 그대로)', focusedCell === 0 && a.items === items0, { focusedCell, items: [items0, a.items] })
    await tc.tap(at)
    await sleep(250)
    check('T2 다시 탭 = 빼기', !(await ui(page)).picked.length, brief(await ui(page)))
  })

  await step('T3 한 손가락 바탕 끌기 = 사각형(화면 이동 아님)', async () => {
    const k0 = await settleCam(page)
    const from = TBG.mid
    await tc.start(from)
    await sleep(40)
    await tc.line(from, { x: from.x + 120, y: from.y + 80 }, { steps: 10 })
    await sleep(140)
    const mid = await ui(page)
    await tc.end()
    await sleep(300)
    const k1 = await settleCam(page)
    check('T3 끄는 동안 사각형(pick)', mid.area === 'pick', brief(mid))
    check('T3 카메라 안 움직임', near(k0.tx, k1.tx, 1) && near(k0.ty, k1.ty, 1) && near(k0.s, k1.s, 0.001), { k0, k1 })
  })

  await step('T4 두 손가락 = 화면 이동·확대', async () => {
    const k0 = await settleCam(page)
    // 움직인 채 떼면 관성으로 더 미끄러지므로(앱 동작) 멈춘 뒤 뗌
    const twoStill = async (a, b, da, db, steps = 8) => {
      const p = { ...a, id: 1 }, q = { ...b, id: 2 }
      await tc.start(p)
      await sleep(50)
      await tc.start(p, q)
      await sleep(50)
      let p1 = p, q1 = q
      for (let i = 1; i <= steps; i++) {
        p1 = { id: 1, x: a.x + (da.x * i) / steps, y: a.y + (da.y * i) / steps }
        q1 = { id: 2, x: b.x + (db.x * i) / steps, y: b.y + (db.y * i) / steps }
        await tc.move(p1, q1)
        await sleep(20)
      }
      await sleep(220)
      await tc.end(p1)
      await sleep(40)
      await tc.end()
    }
    await twoStill({ x: TBG.mid.x - 40, y: TBG.mid.y }, { x: TBG.mid.x + 40, y: TBG.mid.y }, { x: 60, y: 30 }, { x: 60, y: 30 })
    await sleep(500)
    const k1 = await settleCam(page)
    check('T4 나란히 끌기 = 화면 이동(약 (60,30), 배율 그대로)', near(k1.tx - k0.tx, 60, 8) && near(k1.ty - k0.ty, 30, 8) && near(k1.s, k0.s, 0.01), { dx: k1.tx - k0.tx, dy: k1.ty - k0.ty, ds: k1.s - k0.s })
    const sel1 = await ui(page)
    await twoStill({ x: TBG.mid.x - 40, y: TBG.mid.y }, { x: TBG.mid.x + 40, y: TBG.mid.y }, { x: -50, y: 0 }, { x: 50, y: 0 })
    await sleep(500)
    const k2 = await settleCam(page)
    check('T4 벌리기 = 확대(배율 커짐)', k2.s > k1.s * 1.1, { from: k1.s, to: k2.s })
    check('T4 두 손가락 뒤에도 선택 모드 그대로', (await ui(page)).sel && sel1.sel, brief(await ui(page)))
    await goTo(page, fx, { term: true })
    await enterSel(page)
  })

  await step('T5 고른 카드 머리 띠 끌기 = 같이 이동', async () => {
    await tc.tap(await bodyAt(page, c1))
    await tc.tap(await bodyAt(page, c2))
    await sleep(200)
    check('T5 준비: 두 장 고름', (await ui(page)).n === 2, brief(await ui(page)))
    page.reqs.length = 0
    const h = await headPoint(page, c1)
    await tc.swipe(h, { x: h.x + 96, y: h.y + 64 }, { steps: 12 })
    await until(() => getCard(c1), (c) => c.x !== home[c1].x, 5000)
    await sleep(400)
    const p = await posOf([c1, c2, c3])
    check('T5 두 장 같이 (96,64) 이동, 안 고른 카드는 제자리', same(deltaOf(home[c1], p[c1]), { dx: 96, dy: 64 }) && same(deltaOf(home[c2], p[c2]), { dx: 96, dy: 64 }) && same(p[c3], home[c3]), p)
    check('T5 cards/move 1번(2장)', movesReqs(page).length === 1 && JSON.parse(movesReqs(page)[0].b).moves.length === 2, movesReqs(page).length)
    check('T5 선택 모드·고름 그대로', (await ui(page)).sel && (await ui(page)).n === 2, brief(await ui(page)))
  })

  await step('T6 터미널 카드 위 한 손가락 끌기 = 사각형', async () => {
    await resetMode(page)
    await resetFix(fx)
    await goTo(page, fx, { term: true })
    await page.evaluate((u) => window.__term.handleOf(u).term.focus(), fx.term.uid)
    await page.keyboard.type('for i in $(seq 150); do echo LINE$i; done')
    await page.keyboard.press('Enter')
    await waitFor(async () => ((await termText(page, fx.term.uid)) ?? '').includes('LINE150'), 8000)
    await page.evaluate(() => document.activeElement?.blur())
    await enterSel(page)
    const vy = () => page.evaluate((u) => window.__term.handleOf(u).term.buffer.active.viewportY, fx.term.uid)
    const vy0 = await vy()
    const r = await rectOf(page.locator(`${item(fx.term.id)} .xterm-screen`))
    const from = { x: r.x + r.w / 2, y: r.y + r.h * 0.3 }
    await tc.start(from)
    await sleep(40)
    await tc.line(from, { x: from.x + 40, y: from.y + 110 }, { steps: 10 })
    await sleep(140)
    const mid = await ui(page)
    await tc.end()
    await sleep(300)
    const vy1 = await vy()
    check('T6 터미널 카드 위 끌기 = 고르기 사각형(pick)', mid.area === 'pick', brief(mid))
    check('T6 터미널 스크롤 안 됨(viewportY 그대로)', vy0 === vy1 && vy0 > 0, { before: vy0, after: vy1 })
    check('T6 끌기가 끝나면 터미널 카드가 골라짐(사각형이 걸침)', (await ui(page)).picked.includes(fx.term.id), brief(await ui(page)))
  })
}

// ===== 묶음 R: 회귀(기본 모드) =====
async function regress(page, fx, tag, nth) {
  const [c1, c2, c3] = fx.folders.map((f) => f.id)
  const items0 = (await ui(page)).items
  // (a) 폴더 카드 목록 줄 클릭
  const cell = page.locator(`${item(c1)} [data-dir-cell]`).nth(nth)
  const nodeId = await cell.getAttribute('data-node-id')
  await cell.click()
  await sleep(250)
  const focused = await page.locator(`${item(c1)} [data-dir-cell][data-focused]`).evaluateAll((es) => es.map((e) => e.getAttribute('data-node-id')))
  const a = await ui(page)
  check(`${tag} 폴더 카드 줄 클릭 = 그 줄이 골라짐(포커스), 새 카드 안 열림`, same(focused, [nodeId]) && a.items === items0 && !a.sel && !a.picked.length, { focused, nodeId, ...brief(a) })
  // (b) 머리 띠 끌기 = 그 카드만, PATCH
  const before = await posOf([c1, c2, c3])
  page.reqs.length = 0
  const h = await headPoint(page, c3)
  await press(page, h)
  await moveSteps(page, h, { x: h.x + 48, y: h.y + 32 }, 8, 15)
  await sleep(120)
  await page.mouse.up()
  await until(() => getCard(c3), (c) => c.x !== before[c3].x || c.y !== before[c3].y, 5000)
  await sleep(300)
  const after = await posOf([c1, c2, c3])
  check(`${tag} 머리 띠 끌기 = 그 카드만 (48,32) 이동`, same(deltaOf(before[c3], after[c3]), { dx: 48, dy: 32 }) && same(after[c1], before[c1]) && same(after[c2], before[c2]), after)
  check(`${tag} 저장 = PATCH 1번(cards/move 없음)`, patchPosReqs(page).length === 1 && movesReqs(page).length === 0, { patches: patchPosReqs(page).length, moves: movesReqs(page).length })
  // (c) 크기 손잡이
  const handle = page.locator(`[data-board-resize="${c3}"][data-board-corner="se"]`)
  const hc = ctr(await rectOf(handle))
  const size0 = after[c3]
  await press(page, hc)
  await moveSteps(page, hc, { x: hc.x + 64, y: hc.y + 48 }, 8, 15)
  await sleep(120)
  await page.mouse.up()
  await until(() => getCard(c3), (c) => c.w !== size0.w || c.h !== size0.h, 5000)
  const size1 = await getCard(c3)
  check(`${tag} 크기 손잡이 = 커짐(약 +64,+48, 16 안)`, near(size1.w - size0.w, 64, 16) && near(size1.h - size0.h, 48, 16) && size1.x === size0.x && size1.y === size0.y, { dw: size1.w - size0.w, dh: size1.h - size0.h })
  // (d) 터미널 카드 클릭 = 포커스
  await page.evaluate(() => document.activeElement?.blur())
  await click(page, await termAt(page, fx.term.id))
  const foc = await focusedUid(page)
  check(`${tag} 터미널 카드 클릭 = 포커스가 터미널로`, foc === String(fx.term.uid), { focused: foc })
  const end = await ui(page)
  check(`${tag} data-board-picked 없음`, !end.picked.length, brief(end))
}
async function gR() {
  const fx = await mainFix()
  await resetFix(fx)
  const page = await open('a')
  await goTo(page, fx, { term: true })
  await step('R1 기본 모드 그대로', async () => {
    await regress(page, fx, 'R1', 0)
  })
  await step('R2 선택 모드를 켰다 끈 뒤에도 같음', async () => {
    check('R2 준비: 선택 모드 켜고 카드 하나 고름', await enterSel(page))
    await pickClick(page, fx.folders[0].id)
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Escape')
    check('R2 Esc로 끔(고름도 풀림)', await waitUi(page, (v) => !v.sel && !v.picked.length, 2500), brief(await ui(page)))
    await regress(page, fx, 'R2', 1)
  })
}

// ===== 묶음 L: 모양 =====
async function gL() {
  const fx = await mainFix()
  await resetFix(fx)
  const ids = fx.folders.map((f) => f.id)
  const page = await open('a')
  await goTo(page, fx, { term: true })
  const ring = (id) =>
    page.evaluate((id) => {
      const it = document.querySelector(`[data-board-item="${id}"]`)
      const d = [...(it?.children ?? [])].find((e) => getComputedStyle(e).borderStyle === 'solid' && getComputedStyle(e).pointerEvents === 'none')
      return d ? getComputedStyle(d).borderTopColor : null
    }, id)

  await step('L 선택 모드 3장 고른 화면(밝게·어둡게)', async () => {
    await page.emulateMedia({ colorScheme: 'light' })
    check('L 준비: 선택 모드', await enterSel(page))
    for (const id of ids) await pickClick(page, id)
    await click(page, { x: BG.right.x, y: BG.right.y }).catch(() => {}) // 바탕 탭 = 모두 풂 -> 다시 고르기 전 확인
    for (const id of ids) await pickClick(page, id)
    await sleep(3300) // 안내가 사라진 뒤 찍음
    await page.mouse.move(BG.right.x, BG.right.y)
    await shot(page, 'look-picked-light')
    const lc = await ring(ids[0])
    const u = await ui(page)
    check('L 밝게: 고른 3장, 고리 색 = rgb(46, 125, 50)', u.n === 3 && lc === GREEN, { ring: lc, ...brief(u) })
    await page.emulateMedia({ colorScheme: 'dark' })
    await sleep(600)
    await shot(page, 'look-picked-dark')
    const dc = await ring(ids[0])
    info(`어둡게 고리 색 ${dc} (약속 ${GREEN_DARK})`)
    check('L 어둡게: 고리 색 = rgb(102, 187, 106)', dc === GREEN_DARK, { ring: dc })
    await page.emulateMedia({ colorScheme: 'light' })
    await sleep(400)
  })

  await step('L 사각형 끄는 중', async () => {
    await click(page, BG.right) // 모두 풂
    const from = BG.top
    await pathDrag(page, [from, { x: from.x + 14, y: from.y }, { x: 600, y: 190 }], {
      during: async () => {
        await shot(page, 'look-rect')
        return ui(page)
      },
    })
    await sleep(200)
  })

  await step('L 같이 끄는 중(원래 자리 점선)', async () => {
    await click(page, BG.right)
    for (const id of ids) await pickClick(page, id)
    const h = await headPoint(page, ids[1])
    await press(page, h)
    await moveSteps(page, h, { x: h.x + 60, y: h.y + 150 }, 12, 15)
    await sleep(200)
    await shot(page, 'look-carry-dash')
    await page.mouse.up()
    await sleep(900)
    check('L 같이 끈 화면 저장 완료(원래대로 되돌리기 전)', true, '스크린샷 look-carry-dash.png')
    await resetFix(fx)
  })

  await step('L 게이지 0.5초 시점', async () => {
    await resetMode(page)
    await goTo(page, fx, { term: true })
    const t0 = Date.now()
    await page.keyboard.down('Control')
    await sleepTo(t0 + 500)
    await shot(page, 'look-gauge')
    const s = await ui(page)
    await page.keyboard.up('Control')
    await sleep(300)
    await resetMode(page)
    check('L 게이지 스크린샷 시점에 게이지가 보임', s.gauge === 'sel', brief(s))
  })
}

// ===== 실행 =====
const GROUPS = [
  ['K', '키 길게 누르기', gK],
  ['S', '고르기', gS],
  ['M', '같이 옮기기', gM],
  ['D', '기본 모드 두 번 누르기', gD],
  ['T', '터치', gT],
  ['R', '회귀(기본 모드)', gR],
  ['L', '모양', gL],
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

  // 순서 의존: a가 첫 회원(관리자). 상한을 올린 뒤 로그인해야 함
  const first = await env.makeUser('f10chk-a')
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await first.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: LIMIT })
  accounts.a = { key: 'a', name: 'f10chk-a', api: first, uid: first.uid, state: await loginState('f10chk-a') }
  env.instKey = await env.startWorker(first)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  mkdirSync(FXDIR(), { recursive: true })
  devFolder = await mkNode(first, 'FOLDER', 'f10-dev', { dev: MAIN })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await T.browser.newContext({ viewport: { width: 1280, height: 800 }, storageState: accounts.a.state })
  const wp = await warm.newPage()
  for (const path of ['/', '/devices', '/']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()

  // 탁자 점 확인: 바탕 점이 정말 바탕인지(준비)
  setGroup('setup')
  {
    const fx = await mainFix()
    const page = await open('a')
    await goTo(page, fx, { term: true })
    for (const [name, p] of Object.entries(BG)) {
      const hit = await page.evaluate(({ x, y }) => {
        const e = document.elementFromPoint(x, y)
        return { item: e?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null, ui: !!e?.closest('[data-board-ui]'), host: !!e?.closest('[data-board-host]') }
      }, p)
      check(`(준비) 바탕 점 ${name} (${p.x},${p.y}) = 카드·UI 없는 보드 바탕`, hit.item === null && !hit.ui && hit.host, hit)
    }
    const rects = await Promise.all(fx.ids.map((id) => cardBox(page, id)))
    info('카드 화면 자리 ' + fmt(rects.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)])))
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
console.log(`스크린샷: ${OUT}/`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
