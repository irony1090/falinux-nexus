// F11 시험: 위치 판(작업Q) + 이동 모드(12-09, vault REF-move-mode.md). 묶음 Q(PC 1280x800) = [이동] 단추 · Alt 길게·두 번 · 판에서 글자·Shift·화살표·숫자 · 칩·지도 · 미니맵 · 간이 Alt+화살표 · Ctrl = 선택 모드(CM8) / 묶음 QM(폰 390x844 터치) = 글자 판 등록 · 칩 이동 · 모드 끝
// 없어진 것(없어졌는지 봄): Ctrl+Alt 길게(위치 판) · Ctrl+Alt+화살표·숫자(카드 고르기) · [위치] 단추 · 판 밖 탭으로 닫기 · Shift 길게(선택 모드)
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051, 작업 트리 서버 코드) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f10 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f11-spots.mjs   환경변수: SPOT_STEPS=Q3,QM2(그 단계만) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(눈으로 볼 스크린샷 out/f11/look-*.png)
// 판정은 앱 상수를 읽지 않고 화면(data-* 속성·카메라)·localStorage(nexus.user.desk.camSpots)·URL·터미널이 받은 바이트로만 한다
// 헤드리스로 못 보는 것: 실제 한글 IME(keydown 모양·CDP 조합 이벤트로 흉내), OS·브라우저가 먼저 가져가는 Ctrl+Alt 조합, AltGr 자판, 손가락 느낌
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { altKey, altTwice, ctrlTwice, keyTwice } from './lib.mjs'
import { ERR, FIVE, T, camOf, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { A, accounts, headPoint, mkCard, moveSteps, newBoard, patchCard, readBoard, rectOf } from './f5-lib.mjs'
import { PHONE, RAW_PY, finger, focusedUid, rawBytes, startRaw, stopRaw, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f11')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 스크린샷만 지움

// SPOT_STEPS=Q3,QM2 = 이름이 그 번호로 시작하는 단계만 실행(실패한 단계만 다시 볼 때)
const WANT = (process.env.SPOT_STEPS ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14
const KEY = 'nexus.user.desk.camSpots' // 약속: 저장 곳
const KEYSOFF = 'nexus.user.term.keysOff'
const NOTICE = '.MuiSnackbarContent-message'
const HINT = '글자 = 이동 · 없으면 등록'
const HINT_SHIFT = '글자 = 덮어써서 등록'
const msgGo = (L) => `${L} 위치로 이동`
const msgSaved = (L) => `${L}에 화면 등록`
const msgOver = (L) => `${L}에 덮어써서 등록`
const msgDeleted = (L) => `${L} 등록 지움`
const MSG_NODIR = '그 방향에 등록된 화면 없음'

// ===== 결과 =====
const results = []
const notes = []
let GROUP = 'Q'
let focus = null
let shotN = 0
const shots = []
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' && Math.abs(v) < 1e11 ? Math.round(v * 1000) / 1000 : v))
function setGroup(g) {
  GROUP = g
  setF4Group(g)
}
function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : fmt(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${text ? '  -- ' + String(text).slice(0, ok ? 300 : 700) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
function info(text) {
  notes.push({ group: GROUP, text })
  console.log(`NOTE  [${GROUP}] ${text}`)
}
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
const look = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/look-${name}.png` }).catch(() => {})
}
const sleepTo = (t) => sleep(Math.max(0, t - Date.now()))

// ===== 창 =====
const CTXS = []
const VIEW = { width: 1280, height: 800 }
const dialogs = []
async function open({ phone = false } = {}) {
  // 새 창마다 localStorage는 빈 것(로그인 쿠키만)
  const dev = phone ? { viewport: { width: PHONE.w, height: PHONE.h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: VIEW }
  const ctx = await T.browser.newContext({ ...dev, locale: 'ko-KR', storageState: accounts.a.state })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), phone ? 'phone' : 'a')
  page.on('dialog', (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`)
    void d.dismiss().catch(() => {})
  })
  page.isTouch = phone
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
// 단계 하나: 창을 새로 열어 쓰고 끝나면 닫음(단계끼리 저장·모드·눌린 키가 안 섞이게)
async function step(name, fn, limit = 150_000) {
  if (WANT.length && !WANT.some((k) => name.startsWith(`${k}(`))) return
  console.log(`\n--- ${name}`)
  const HUNG = Symbol('hung')
  const t = Date.now()
  shotN = results.filter((r) => r.status === 'FAIL').length
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
  }
  await closeAll()
  console.log(`    ${Math.round((Date.now() - t) / 100) / 10}초`)
}

// ===== 계정·장비·탁자 =====
let devFolder = 0
let runnerPage = null
const FXDIR = () => join(T.env.fx, 'f11')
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
    const hash = (await A().must('POST', '/boards', { name: 'f11-runner' })).hash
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
  return { id: card.id, uid: String(r.b.process.uid) }
}

// 시험 탁자 = 폴더 카드 3장(+ 필요하면 터미널 1장). 터미널은 화면 안(밖이면 포커스할 때 카메라가 따라가 판정이 흔들림)
const CARDS = [[64, 96], [448, 96], [832, 96]]
const TERM = [64, 432, 560, 320]
async function mkFix(name, { term = false } = {}) {
  const hash = await newBoard(name)
  const folders = []
  for (const [x, y] of CARDS) folders.push((await mkCard(hash, x, y, 320, 240)).id)
  const t = term ? await mkTerm(hash, TERM) : null
  return { hash, folders, term: t, ids: [...folders, ...(t ? [t.id] : [])] }
}
let PLAIN = null
const plainFix = async () => (PLAIN ??= await mkFix('f11-plain'))

const item = (id) => `[data-board-item="${id}"]`
async function ready(page, fx) {
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of fx.ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  if (fx.term) {
    await page.waitForSelector(`${item(fx.term.id)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$/.test((await termText(page, fx.term.uid)) ?? ''), 12000)
  }
  await settleCam(page)
  await sleep(250)
}
async function goTo(page, fx, cam = '0,0,1') {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${fx.hash}?cam=${cam}`)
  await ready(page, fx)
}

// ===== 화면 읽기 =====
const UI_JS = () => {
  const q = (s) => document.querySelector(s)
  const attrs = (s, a) => [...document.querySelectorAll(s)].map((e) => e.getAttribute(a)).sort()
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'
  const g = q('[data-hold-gauge]')
  const a = document.activeElement
  return {
    gauge: g?.getAttribute('data-hold-gauge') ?? null,
    to: g?.getAttribute('data-hold-to') ?? null,
    ready: !!g && (g.hasAttribute('data-hold-ready') || !!g.querySelector('[data-hold-ready]')),
    gaugeText: g ? g.innerText.replace(/\s+/g, ' ').trim() : '',
    panel: !!q('[data-spot-panel]'),
    spotBtn: !!q('[data-spot-btn]'),
    chips: attrs('[data-spot-chip]', 'data-spot-chip'),
    boxes: attrs('[data-spot-box]', 'data-spot-box'),
    empty: !!q('[data-spot-empty]'),
    pick: !!q('[data-spot-pick]'),
    shiftOn: !!q('[data-spot-shift]')?.hasAttribute('data-on'),
    shiftSeen: shown(q('[data-spot-shift]')),
    hint: (q('[data-spot-hint]')?.innerText ?? '').replace(/\s+/g, ' ').trim(),
    mini: !!q('[data-minimap]'),
    sel: !!q('[data-sel-pill]'),
    cam: !!q('[data-cam-pill]'),
    camFrame: !!q('[data-cam-frame]'),
    camAlt: !!q('[data-cam-alt]'),
    camHint: (q('[data-cam-hint]')?.innerText ?? '').replace(/\s+/g, ' ').trim(),
    notice: q('.MuiSnackbarContent-message')?.innerText.trim() ?? '',
    active: !a || a === document.body ? 'body' : a.id || a.closest('[data-term-uid]')?.getAttribute('data-term-uid') || a.tagName,
  }
}
const ui = (page) => page.evaluate(UI_JS)
const brief = (s) => {
  const o = {}
  for (const [k, v] of Object.entries(s)) if (v !== null && v !== false && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = v
  return o
}
const waitUi = (page, pred, ms = 3000) => waitFor(async () => pred(await ui(page)), ms, 80)
const noMode = (s) => !s.panel && !s.gauge && !s.sel && !s.cam && !s.camFrame
// 이동 모드 = 알약·테두리·위치 판이 같이 / 끝 = 셋 다 없음
const moveOn = (s) => s.cam && s.camFrame && s.panel && !s.camAlt
const moveOff = (s) => !s.cam && !s.camFrame && !s.panel
const readSpots = (page) =>
  page.evaluate((k) => {
    const v = localStorage.getItem(k)
    if (v === null) return null
    try {
      return JSON.parse(v)
    } catch {
      return { __parseError: v.slice(0, 80) }
    }
  }, KEY)
const spotOf = async (page, hash, L) => (await readSpots(page))?.[hash]?.[L] ?? null
const lettersOf = async (page, hash) => Object.keys((await readSpots(page))?.[hash] ?? {}).sort()
const rawSpots = (page) => page.evaluate((k) => localStorage.getItem(k), KEY)
// 약속 모양으로 써 넣기(앱은 새로 읽어야 알 수 있으니 뒤에 goTo)
const at = (x, y, s = 1) => ({ x, y, s, t: Date.now() })
const seedSpots = (page, hash, spots) =>
  page.evaluate(
    ([k, h, v]) => {
      const all = JSON.parse(localStorage.getItem(k) ?? '{}')
      all[h] = v
      localStorage.setItem(k, JSON.stringify(all))
    },
    [KEY, hash, spots],
  )
async function openSeeded(page, fx, spots, cam = '0,0,1') {
  await goTo(page, fx, cam)
  await seedSpots(page, fx.hash, spots)
  await goTo(page, fx, cam)
}

// 화면 가운데의 탁자 좌표 + 배율
const centerNow = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    const r = w.closest('[data-board-host]').getBoundingClientRect()
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { x: (r.width / 2 - m.e) / m.a, y: (r.height / 2 - m.f) / m.a, s: m.a }
  })
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
// 약속의 오차: 가운데 화면 1~2px, 배율 0.01
const sameSpot = (c, e) => !!c && !!e && near(c.x, e.x, 2 / Math.min(1, c.s)) && near(c.y, e.y, 2 / Math.min(1, c.s)) && near(c.s, e.s, 0.01)
const farSpot = (c, e) => !!c && !!e && (Math.hypot(c.x - e.x, c.y - e.y) > 40 || Math.abs(c.s - e.s) > 0.05)
const sameCam = (a, b) => !!a && !!b && near(a.s, b.s, 0.002) && near(a.tx, b.tx, 1) && near(a.ty, b.ty, 1)
const urlScale = (page) => Number(new URL(page.url()).searchParams.get('cam')?.split(',')[2])

// ===== 알림 =====
const noticeGone = (page) => page.waitForSelector(NOTICE, { state: 'detached', timeout: 8000 }).catch(() => {})
const waitNotice = async (page, text, ms = 3000) => {
  const ok = await waitUi(page, (v) => v.notice.includes(text), ms)
  return { ok: !!ok, seen: (await ui(page)).notice }
}

// ===== 누르기 =====
const press = (page, sel) => {
  const loc = page.locator(sel).first()
  return page.isTouch ? loc.tap({ timeout: 5000 }) : loc.click({ timeout: 5000 })
}
const tapAt = (page, p) => (page.isTouch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y))
// 칩의 글자 쪽(× 아닌 곳)
async function pressChip(page, L) {
  const r = await rectOf(page.locator(`[data-spot-chip="${L}"]`))
  await tapAt(page, { x: r.x + 6, y: r.y + r.h / 2 })
}

// ===== 이동 모드(= 위치 판) =====
const MOVE = '[data-cam-toggle]' // 알약 끝 단추: 꺼짐 = [이동], 켜짐 = [이동 모드 X]
async function openPanel(page) {
  if (moveOn(await ui(page))) return true
  await press(page, MOVE)
  return !!(await waitUi(page, moveOn, 2500))
}
// 판 × = 이동 모드 끝
async function closePanel(page) {
  if (!(await ui(page)).panel) return true
  await press(page, '[data-spot-close]')
  return !!(await waitUi(page, moveOff, 2500))
}
// 판을 열고 글자(PC: 없던 글자는 그냥, 있던 글자는 Shift)로 지금 화면을 저장한 뒤 닫음. 반환 = 저장된 항목
async function register(page, hash, L) {
  const before = (await spotOf(page, hash, L))?.t ?? 0
  if (!(await openPanel(page))) {
    check(`(준비) ${L} 등록: [이동]으로 이동 모드·판 열기`, false, brief(await ui(page)))
    return null
  }
  await page.keyboard.press(before ? `Shift+Key${L}` : `Key${L}`)
  await waitFor(async () => ((await spotOf(page, hash, L))?.t ?? 0) > before, 3000)
  await closePanel(page)
  return spotOf(page, hash, L)
}

// ===== 키 =====
// 키를 눌러 두고 probes(ms)마다 화면 상태를 찍은 뒤 upAt(ms)에 뗌
async function holdKeys(page, keys, upAt, probes = [], upKeys) {
  const t0 = Date.now()
  for (const k of keys) await page.keyboard.down(k)
  const snaps = []
  for (const p of probes) {
    await sleepTo(t0 + p)
    snaps.push(await ui(page))
  }
  await sleepTo(t0 + upAt)
  for (const k of upKeys ?? [...keys].reverse()) await page.keyboard.up(k)
  return snaps
}
const CA = ['Control', 'Alt'] // 옛 위치 판 조합(없어짐)
// Alt 길게(0.8초에 전환) = 이동 모드 켜기·끄기
const holdAlt = (page) => holdKeys(page, ['Alt'], 1050)
// Ctrl+Alt+키(짧게)
async function chord(page, code) {
  for (const k of CA) await page.keyboard.down(k)
  await page.keyboard.press(code)
  for (const k of [...CA].reverse()) await page.keyboard.up(k)
}
async function arrives(page, target, ms = 3000) {
  const hit = await waitFor(async () => sameSpot(await centerNow(page), target), ms, 80)
  await settleCam(page)
  const c = await centerNow(page)
  return { ok: !!hit && sameSpot(c, target), now: c, want: target }
}
// action 뒤에도 카메라가 그대로인지
async function stays(page, action, wait = 800) {
  const a = await settleCam(page)
  await action()
  await sleep(wait)
  const b = await settleCam(page)
  return { ok: sameCam(a, b), before: a, after: b }
}

// ===== 손으로 화면 옮기기 =====
// 지금 화면에서 카드·UI·판이 없는 보드 바탕 한 점(창 크기·카메라가 달라도 카드를 안 잡게)
async function bgPoint(page) {
  const p = await page.evaluate(() => {
    for (const fy of [0.5, 0.42, 0.3, 0.78, 0.65, 0.15])
      for (const fx of [0.55, 0.68, 0.4, 0.25, 0.8, 0.9, 0.1]) {
        const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy)
        const e = document.elementFromPoint(x, y)
        if (e?.closest('[data-board-host]') && !e.closest('[data-board-item],[data-board-ui],[data-spot-panel],[data-spot-pick],[data-minimap]')) return { x, y }
      }
    return null
  })
  if (!p) throw new Error('보드 바탕 점을 못 찾음')
  return p
}
// 마우스(PC) 또는 한 손가락(폰) 바탕 끌기
async function pan(page, dx = -260, dy = -180) {
  const from = await bgPoint(page)
  if (page.isTouch) await (await finger(page)).swipe(from, dx, dy, { steps: 12, pause: 20 })
  else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await moveSteps(page, from, { x: from.x + dx, y: from.y + dy }, 10, 15)
    await sleep(180) // 멈춘 뒤 뗌 = 관성 없음
    await page.mouse.up()
  }
  await sleep(350)
  return settleCam(page)
}
// 배율 칸의 왼쪽(축소)·오른쪽(확대) 반을 n번. 두 번 누르기(= 100%)로 읽히지 않게 사이를 띄움
async function zoomSteps(page, n, up = false) {
  for (let i = 0; i < n; i++) {
    const r = await rectOf(page.locator('[data-zoom-seg]'))
    await page.mouse.click(r.x + r.w * (up ? 0.85 : 0.15), r.y + r.h / 2)
    await sleep(500)
  }
  await settleCam(page)
}
// 포커스를 안 뺏고 카메라를 바꿈(바탕에서 휠)
async function wheelAway(page, dy = 240) {
  const p = await bgPoint(page)
  await page.mouse.move(p.x, p.y)
  await page.mouse.wheel(0, dy)
  await sleep(400)
  await settleCam(page)
}

// ===== 판 안 지도 =====
const mapGeom = (page) =>
  page.evaluate(() => {
    const rect = (e) => {
      const r = e.getBoundingClientRect()
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    }
    const map = document.querySelector('[data-spot-map]')
    const view = map?.querySelector('[data-spot-view]')
    const world = document.querySelector('[data-board-world]')
    const host = world.closest('[data-board-host]').getBoundingClientRect()
    const m = new DOMMatrixReadOnly(getComputedStyle(world).transform)
    return map && view ? { map: rect(map), view: rect(view), world: { x: -m.e / m.a, y: -m.f / m.a, w: host.width / m.a, h: host.height / m.a } } : null
  })
// 지도 위 점 -> 탁자 좌표. 기준 = "보이는 영역 상자"가 지금 화면의 탁자 영역이라는 약속(앱의 지도 배율을 읽지 않음)
const mapToWorld = (g, p) => {
  const k = g.view.w / g.world.w
  return { x: g.world.x + (p.x - g.view.x) / k, y: g.world.y + (p.y - g.view.y) / k, k }
}
// 지도 안에서 등록 상자가 없는 점
const mapFree = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('[data-spot-map]').getBoundingClientRect()
    for (const [fx, fy] of [[0.5, 0.2], [0.35, 0.8], [0.65, 0.25], [0.25, 0.3], [0.75, 0.75], [0.5, 0.85]]) {
      const x = r.x + r.width * fx, y = r.y + r.height * fy
      const el = document.elementFromPoint(x, y)
      if (el?.closest('[data-spot-map]') && !el.closest('[data-spot-box]')) return { x, y }
    }
    return null
  })

// ===== 터미널·입력칸 =====
const termAt = async (page, id) => {
  const r = await rectOf(page.locator(`${item(id)} .xterm-screen`))
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}
async function clickTerm(page, fx, label) {
  const p = await termAt(page, fx.term.id)
  await page.mouse.click(p.x, p.y)
  await sleep(500) // 포커스 뒤 화면 따라가기(0.25초)까지 끝나게
  await settleCam(page)
  return check(`${label} (준비) 터미널 포커스`, (await focusedUid(page)) === fx.term.uid, { focused: await focusedUid(page) })
}
// action 뒤에 터미널(raw 모드)이 새로 받은 바이트. n = 기다릴 개수(0 = 안 와야 함)
async function bytes(page, uid, action, n) {
  const before = (await rawBytes(page, uid)).length
  await action()
  if (n) await waitFor(async () => (await rawBytes(page, uid)).length >= before + n, 4000)
  await sleep(n ? 250 : 800) // 더 오는 것이 없는지
  return (await rawBytes(page, uid)).slice(before).join(' ')
}
async function addInput(page) {
  await page.evaluate(() => {
    const i = document.createElement('input')
    i.id = 'f11-input'
    i.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;width:200px'
    document.body.appendChild(i)
    i.focus()
  })
}
const inputValue = (page) => page.locator('#f11-input').inputValue()
const clearInput = (page) => page.locator('#f11-input').fill('')
// 폴더 카드의 경로 직접 입력(경로 줄 빈 곳 누름), 커서는 끝
async function openPathInput(page, id) {
  const box = await page.locator(`${item(id)} [data-crumbs]`).boundingBox()
  await page.mouse.click(box.x + box.width + 8, box.y + box.height / 2)
  const input = page.locator(`${item(id)} [data-path-input] input`)
  await input.waitFor({ timeout: 5000 })
  await sleep(300)
  await input.press('End')
  return input
}
const isFocused = (loc) => loc.evaluate((e) => e === document.activeElement).catch(() => false)
// 한글 조합 흉내(찾음-O1(한글 Shift)): 글자의 keydown 없이 compositionstart·input만 옴. keyUp = 그 글자 키 뗌, commit = 글자 확정
const IME = 'ㅃ' // 두벌식 Shift+Q
const IME_HEX = 'e3 85 83'
const MODS = { Alt: 1, Control: 2, Shift: 8 }
async function imeCompose(page, modifiers) {
  const cdp = await page.context().newCDPSession(page)
  await page.evaluate(() => {
    if (!window.__f11ev)
      for (const t of ['keydown', 'compositionstart', 'input']) window.addEventListener(t, (e) => window.__f11ev.push(`${t}${e.isComposing ? '(composing)' : ''}`), true)
    window.__f11ev = []
  })
  await cdp.send('Input.imeSetComposition', { text: IME, selectionStart: 1, selectionEnd: 1 })
  await sleep(150)
  const events = await page.evaluate(() => window.__f11ev.slice())
  return {
    events,
    // 실제 PC 순서 = 조합 뒤 글자 키의 keyup
    keyUp: () => cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: IME, code: 'KeyQ', windowsVirtualKeyCode: 81, modifiers }),
    commit: () => cdp.send('Input.insertText', { text: IME }),
  }
}
// 대조: 흉내가 실제 조합과 같은 모양인지(keydown 없음 + compositionstart·input)
const imeShape = (ev) => ev.includes('compositionstart') && ev.some((e) => e.startsWith('input')) && !ev.some((e) => e.startsWith('keydown'))
// 키를 눌러 다 채운 뒤 조합 -> 글자 키 뗌 -> 그 키 뗌 -> 확정. 반환 = 각 시점의 화면
async function holdThenIme(page, keys) {
  const t = Date.now()
  for (const k of keys) await page.keyboard.down(k)
  await sleepTo(t + 1000)
  const full = await ui(page)
  const ime = await imeCompose(page, keys.reduce((m, k) => m | MODS[k], 0))
  const mid = await ui(page) // 글자 키를 떼기 전 = compositionstart·input만으로 취소됐는지
  await ime.keyUp()
  for (const k of [...keys].reverse()) await page.keyboard.up(k)
  await sleep(600)
  const after = await ui(page)
  await ime.commit()
  await sleep(300)
  return { full, mid, after, end: await ui(page), events: ime.events }
}
// preventDefault가 불린 keydown의 code 기록(듣는 순서·전파 중단과 무관)
const watchPrevent = (page) =>
  page.evaluate(() => {
    window.__f11pd = []
    if (window.__f11pdOn) return
    window.__f11pdOn = true
    const orig = Event.prototype.preventDefault
    Event.prototype.preventDefault = function () {
      if (this instanceof KeyboardEvent && this.type === 'keydown') window.__f11pd.push(this.code)
      return orig.call(this)
    }
  })
const preventedCodes = (page) => page.evaluate(() => window.__f11pd.slice())
// 카드 가운데가 보드 가운데인지
const centered = (page, id) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect()
    const h = document.querySelector('[data-board-host]').getBoundingClientRect()
    return Math.abs(r.x + r.width / 2 - (h.x + h.width / 2)) <= 3 && Math.abs(r.y + r.height / 2 - (h.y + h.height / 2)) <= 3
  }, item(id))
// 선택한 카드(테두리 색이 투명이 아닌 것)
const selectedIds = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-board-item]')]
      .filter((it) => {
        const d = [...it.children].find((e) => getComputedStyle(e).borderStyle === 'solid' && getComputedStyle(e).pointerEvents === 'none')
        return d && getComputedStyle(d).borderTopColor !== 'rgba(0, 0, 0, 0)'
      })
      .map((it) => Number(it.getAttribute('data-board-item'))),
  )
async function selectCard(page, id) {
  const h = await headPoint(page, id)
  await page.mouse.click(h.x, h.y)
  await sleep(400)
  await settleCam(page)
  return (await selectedIds(page)).join() === String(id)
}

// ===== 단계: PC =====
async function gQ() {
  await step('Q1(이동 모드 단추): [이동] = 알약·테두리·위치 판 같이, 알약 X · 판 × · Esc = 이동 모드 끝', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    const s0 = await ui(page)
    check('Q1 처음: 이동 모드 아님(알약·테두리·판 없음)', noMode(s0), brief(s0))
    const gone = await page.evaluate(() => ['[data-spot-btn]', '[data-spot-pill]', '[data-spot-toggle]', '[title="모든 카드가 보이게"]'].filter((s) => document.querySelector(s)))
    check('Q1 없어진 것: [위치] 단추([data-spot-btn])·알약의 [전체 보기] 단추(옛 [data-spot-pill]·[data-spot-toggle]도)', !gone.length, { left: gone })
    const bar = await page.evaluate(() => [...document.querySelector('[data-zoom-seg]').parentElement.children].map((e) => (e.hasAttribute('data-fullscreen') ? 'full' : e.hasAttribute('data-zoom-seg') ? 'zoom' : e.hasAttribute('data-cam-toggle') ? 'move' : e.outerHTML.slice(0, 60))))
    check('Q1 알약 = [전체 화면] [배율 칸] [이동]만', /^(full,)?zoom,move$/.test(bar.join()), bar)
    const face = await page.locator(MOVE).evaluate((e) => ({ text: e.innerText.trim(), label: e.getAttribute('aria-label'), svg: !!e.querySelector('svg') }))
    check('Q1 PC 폭: 알약 끝 단추 = 아이콘 + "이동", aria-label "이동 모드"', face.svg && face.text === '이동' && face.label === '이동 모드', face)

    const cam0 = await settleCam(page)
    await press(page, MOVE)
    await waitUi(page, moveOn, 2500)
    await sleep(300)
    const s1 = await ui(page)
    check('Q1 [이동] 누름 = [data-cam-pill] + [data-cam-frame] + [data-spot-panel]', moveOn(s1), brief(s1))
    check('Q1 켤 때 안내 = "이동 모드 · …"', s1.camHint.startsWith('이동 모드 ·'), brief(s1))
    const pillText = await page.locator('[data-cam-pill]').innerText()
    check('Q1 켜진 알약에 "이동 모드" 글자, 화면에 "카메라 모드" 글자 없음', pillText.includes('이동 모드') && !(await page.evaluate(() => document.body.innerText.includes('카메라 모드'))), pillText.replace(/\s+/g, ' '))
    const missing = await page.evaluate(() => {
      const p = document.querySelector('[data-spot-panel]')
      return p ? ['[data-spot-close]', '[data-spot-shift]', '[data-spot-hint]', '[data-spot-map]', '[data-spot-view]', '[data-spot-empty]', '[data-spot-fit]', '[data-spot-add]'].filter((s) => !p.querySelector(s)) : ['[data-spot-panel]']
    })
    check('Q1 판 안에 ×·Shift 표시·안내·지도(보이는 영역)·빈 안내·[전체]·[+ 등록]', !missing.length, { missing })
    check('Q1 PC: Shift 표시가 보이고 꺼져 있음, 안내 = "글자 = 이동 · 없으면 등록"', s1.shiftSeen && !s1.shiftOn && s1.hint.includes(HINT), brief(s1))
    check('Q1 등록이 없으면 칩·등록 상자 없음', !s1.chips.length && !s1.boxes.length && s1.empty, brief(s1))
    check('Q1 이동 모드를 켜도 카메라 그대로', sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })
    await look(page, 'q1-panel-empty')

    for (const [how, close] of [
      ['알약 [이동 모드 X]', () => press(page, MOVE)],
      ['판 ×', () => press(page, '[data-spot-close]')],
      ['Esc', () => page.keyboard.press('Escape')],
    ]) {
      check(`Q1 (준비) 이동 모드(${how}로 끄기)`, await openPanel(page), brief(await ui(page)))
      await close()
      await waitUi(page, moveOff, 2500)
      const s = await ui(page)
      check(`Q1 ${how} = 이동 모드 끝(알약·테두리·판 다 사라짐)`, noMode(s), brief(s))
    }
    check('Q1 여닫기로 카메라·저장 변화 없음', sameCam(await settleCam(page), cam0) && (await rawSpots(page)) === null, { cam0, now: await camOf(page), spots: await rawSpots(page) })
  })

  await step('Q2(판 밖): 바탕·카드 탭 = 안 닫힘(카드 반응 없음), 바탕 끌기·휠 = 유지', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    check('Q2 (준비) 이동 모드', await openPanel(page))
    const bg = await bgPoint(page)
    const tap = await stays(page, () => page.mouse.click(bg.x, bg.y))
    check('Q2 판 밖 바탕 탭 = 안 닫힘 + 카메라 그대로', moveOn(await ui(page)) && tap.ok, { cam: tap, ...brief(await ui(page)) })
    const h = await headPoint(page, fx.folders[0])
    const head = await stays(page, () => page.mouse.click(h.x, h.y))
    check('Q2 판 밖 카드 머리 띠 탭 = 안 닫힘 + 카드 반응 없음(안 고름·카메라 그대로)', moveOn(await ui(page)) && !(await selectedIds(page)).length && head.ok, { sel: await selectedIds(page), cam: head, ...brief(await ui(page)) })

    const c0 = await settleCam(page)
    const c1 = await pan(page, -200, -120)
    check('Q2 바탕 끌기 = 카메라 움직임 + 이동 모드 유지', !sameCam(c0, c1) && moveOn(await ui(page)), { c0, c1, ...brief(await ui(page)) })
    await wheelAway(page)
    const c2 = await settleCam(page)
    check('Q2 바탕 휠 = 카메라 움직임 + 이동 모드 유지', !sameCam(c1, c2) && moveOn(await ui(page)), { c1, c2, ...brief(await ui(page)) })
  })

  await step('Q3(Ctrl+Alt 길게 없앰): 게이지·판·이동 모드 안 뜸, Ctrl 단독 = 판이 아니라 선택 모드', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    const cam0 = await settleCam(page)

    const held = await holdKeys(page, CA, 1600, [80, 450, 1000, 1500])
    await sleep(600)
    check('Q3 Ctrl+Alt를 1.6초 눌러도 게이지 없음(ctrlalt 게이지 없앰)', held.every((s) => !s.gauge), held.map(brief))
    check('Q3 누르는 동안·뗀 뒤 판·이동 모드 없음', held.every(noMode) && noMode(await ui(page)), { after: brief(await ui(page)) })

    for (const [label, keys, up] of [
      ['Alt 먼저 + Ctrl', ['Alt', 'Control'], undefined],
      ['Ctrl 먼저 떼기', CA, CA],
      ['오른쪽 Ctrl + Alt', ['ControlRight', 'Alt'], undefined],
    ]) {
      const [g] = await holdKeys(page, keys, 1100, [1000], up)
      await sleep(500)
      const a = await ui(page)
      check(`Q3 ${label} 길게 = 게이지·판·이동 모드 없음`, noMode(g) && noMode(a), { held: brief(g), after: brief(a) })
    }

    for (const key of ['Control', 'ControlRight']) {
      const [c4] = await holdKeys(page, [key], 1200, [450])
      await sleep(600)
      const a = await ui(page)
      check(`Q3 ${key} 단독 길게 = 선택 모드(위치 판·이동 모드 아님)`, c4.gauge === 'sel' && c4.to === 'sel' && !c4.panel && a.sel && !a.panel && !a.cam, { held: brief(c4), after: brief(a) })
      await page.keyboard.press('Escape')
      await waitUi(page, (v) => !v.sel, 2000)
    }
    check('Q3 카메라 그대로 + 저장된 것 없음', sameCam(await settleCam(page), cam0) && (await rawSpots(page)) === null, { cam0, now: await camOf(page), spots: await rawSpots(page) })
  })

  await step('Q3b(Alt 길게): 게이지 -> 이동 모드 켜짐(알약·테두리·판), 다시 길게 = 끝', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    const cam0 = await settleCam(page)

    const [a0, a4, a10] = await holdKeys(page, ['Alt'], 1300, [80, 450, 1050])
    check('Q3b 0.08초: 게이지 아직 없음', !a0.gauge && noMode(a0), brief(a0))
    check('Q3b 0.45초: [data-hold-gauge="move"] data-hold-to="cam" + "이동 모드 켜기…", 판 아직 없음', a4.gauge === 'move' && a4.to === 'cam' && a4.gaugeText.includes('이동 모드 켜기') && !a4.panel, brief(a4))
    check('Q3b 1.05초(누른 채) = 이동 모드(알약·테두리·판), 게이지 없음', moveOn(a10) && !a10.gauge, brief(a10))
    await sleep(500)
    check('Q3b 떼도 유지 + 카메라 그대로', moveOn(await ui(page)) && sameCam(await settleCam(page), cam0), { ...brief(await ui(page)), cam0, now: await camOf(page) })
    await look(page, 'q3b-move')

    const [b4] = await holdKeys(page, ['Alt'], 1300, [450])
    check('Q3b 켜진 채 다시 길게: data-hold-to="normal" + "이동 모드 끄기…"', b4.gauge === 'move' && b4.to === 'normal' && b4.gaugeText.includes('이동 모드 끄기'), brief(b4))
    await sleep(400)
    check('Q3b 다 차면 이동 모드 끝(알약·테두리·판 없음)', noMode(await ui(page)), brief(await ui(page)))

    const [e3] = await holdKeys(page, ['Alt'], 400, [350])
    await sleep(900)
    check('Q3b 0.4초에 뗌 = 아무 일 없음(대조: 0.35초엔 게이지)', e3.gauge === 'move' && noMode(await ui(page)), { held: brief(e3), after: brief(await ui(page)) })
  })

  await step('Q3c(Alt 두 번): 이동 모드 켜기·끄기, 다른 키·마우스가 끼면 안 셈', async () => {
    const fx = await mkFix('f11-twice', { term: true })
    const { uid } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    const cam0 = await settleCam(page)

    await page.keyboard.press('Alt')
    await sleep(100)
    await page.keyboard.down('Alt')
    const pressed = await ui(page)
    await page.keyboard.up('Alt')
    check('Q3c 전환은 둘째 탭을 뗄 때(누르는 순간엔 아직 아님)', noMode(pressed), brief(pressed))
    check('Q3c Alt 두 번(간격 0.1초) = 이동 모드(알약·테두리·판)', !!(await waitUi(page, moveOn, 2000)), brief(await ui(page)))
    await sleep(600)
    check('Q3c 켠 뒤 유지 + 카메라 그대로', moveOn(await ui(page)) && sameCam(await settleCam(page), cam0), { ...brief(await ui(page)), cam0, now: await camOf(page) })
    await altTwice(page)
    check('Q3c 다시 두 번 = 이동 모드 끝', !!(await waitUi(page, moveOff, 2000)), brief(await ui(page)))
    await sleep(600)

    const bg = await bgPoint(page)
    for (const [label, act] of [
      ['간격 0.6초', () => altTwice(page, 600)],
      ['Alt 한 번', () => page.keyboard.press('Alt')],
      ['0.3초씩 두 번(0.2초 넘으면 탭이 아님)', async () => {
        await holdKeys(page, ['Alt'], 300)
        await sleep(100)
        await holdKeys(page, ['Alt'], 300)
      }],
      ['탭 한 번 뒤 Alt+B', async () => {
        await page.keyboard.press('Alt')
        await page.keyboard.press('Alt+KeyB')
      }],
      ['두 번 사이에 Alt+B', async () => {
        await page.keyboard.press('Alt')
        await page.keyboard.press('Alt+KeyB')
        await page.keyboard.press('Alt')
      }],
      ['Alt+B·Alt+F 연달아', async () => {
        await page.keyboard.press('Alt+KeyB')
        await page.keyboard.press('Alt+KeyF')
      }],
      ['두 번 사이에 다른 키(b)', async () => {
        await page.keyboard.press('Alt')
        await page.keyboard.press('KeyB')
        await page.keyboard.press('Alt')
      }],
      ['첫 번째 누름에 마우스', async () => {
        await page.keyboard.down('Alt')
        await page.mouse.click(bg.x, bg.y)
        await page.keyboard.up('Alt')
        await sleep(100)
        await page.keyboard.press('Alt')
      }],
      ['오른쪽 Alt 두 번', () => keyTwice(page, 'AltRight')],
      ['Ctrl+Alt 두 번', () => keyTwice(page, 'Control+Alt')],
    ]) {
      await act()
      await sleep(700)
      const s = await ui(page)
      check(`Q3c ${label} = 안 켜짐`, noMode(s), brief(s))
      if (!noMode(s)) await page.keyboard.press('Escape') // 다음 항목에 안 번지게
      await sleep(400)
    }

    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q3c')
    check('Q3c (준비) raw 모드', await startRaw(page, uid))
    const got = await bytes(page, uid, async () => {
      await altTwice(page)
      await waitUi(page, moveOn, 2000)
    }, 0)
    check('Q3c 터미널에서 두 번 = 이동 모드 + 터미널에 간 것 없음 + 포커스·고른 카드 해제', moveOn(await ui(page)) && got === '' && (await focusedUid(page)) === null && !(await selectedIds(page)).length, { bytes: got, sel: await selectedIds(page), ...brief(await ui(page)) })
    await sleep(600)
    await altTwice(page)
    await waitUi(page, moveOff, 2000)
    await sleep(600)
    check('Q3c 두 번으로 끝 = 포커스 안 돌아옴(body)', noMode(await ui(page)) && (await ui(page)).active === 'body', brief(await ui(page)))
    await clickTerm(page, fx, 'Q3c 다시')
    const ab = await bytes(page, uid, async () => {
      await page.keyboard.press('Alt+KeyB')
      await page.keyboard.press('Alt+KeyF')
    }, 4)
    check('Q3c 터미널의 Alt+B·Alt+F 연달아 = 터미널이 받음(1b 62 1b 66) + 안 켜짐 + 포커스 그대로', ab === '1b 62 1b 66' && noMode(await ui(page)) && (await focusedUid(page)) === uid, { got: ab, ...brief(await ui(page)) })
    await stopRaw(page, uid)
  }, 180_000)

  await step('Q4(Alt 차는 중 다른 키): 취소 + 그 키는 터미널·입력칸으로 · Ctrl+Alt는 게이지 자체가 없음', async () => {
    const fx = await mkFix('f11-hold', { term: true })
    const { uid } = fx.term
    const page = await open()
    await openSeeded(page, fx, { A: at(2000, 1200) }, '30,10,1')
    await clickTerm(page, fx, 'Q4')
    check('Q4 (준비) raw 모드 python(받은 바이트를 찍음)', await startRaw(page, uid))

    for (const [label, keys, when, code, want, gauge] of [
      ['Alt 0.1초에 B', ['Alt'], 100, 'KeyB', '1b 62', null],
      ['Alt 0.4초에 B', ['Alt'], 400, 'KeyB', '1b 62', 'move'],
      ['Ctrl+Alt 0.4초에 B', CA, 400, 'KeyB', '1b 02', null],
      ['Ctrl+Alt 0.4초에 등록된 글자 A', CA, 400, 'KeyA', '1b 01', null],
      ['Ctrl+Alt 1초에 B', CA, 1000, 'KeyB', '1b 02', null],
    ]) {
      const cam0 = await settleCam(page)
      let before, mid, late
      const got = await bytes(page, uid, async () => {
        const t = Date.now()
        for (const k of keys) await page.keyboard.down(k)
        await sleepTo(t + when)
        before = await ui(page)
        await page.keyboard.press(code)
        await sleep(150)
        mid = await ui(page)
        await sleepTo(t + Math.max(when + 300, 1200))
        late = await ui(page)
        for (const k of [...keys].reverse()) await page.keyboard.up(k)
      }, 2)
      await sleep(500)
      const end = await ui(page)
      if (when >= 400) check(`Q4 ${label}: (대조) 누르기 전 게이지 = ${gauge ?? '없음'}`, before.gauge === gauge, brief(before))
      check(`Q4 ${label} = 게이지 사라지고 계속 눌러도 안 뜸, 떼도 모드·판 없음`, !mid.gauge && !late.gauge && noMode(end), { mid: brief(mid), late: brief(late), end: brief(end) })
      check(`Q4 ${label} = 터미널이 그 바이트를 받음(${want}) + 포커스 그대로`, got === want && (await focusedUid(page)) === uid, { got, focused: await focusedUid(page) })
      check(`Q4 ${label} = 카메라 그대로`, sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })
    }

    // 한글 조합 흉내: 터미널
    let h
    const gh = await bytes(page, uid, async () => {
      h = await holdThenIme(page, CA)
    }, 3)
    check('Q4 터미널: Ctrl+Alt를 1초 눌러도 게이지 없음(대조: 흉내는 keydown 없이 compositionstart·input)', noMode(h.full) && imeShape(h.events), { full: brief(h.full), events: h.events })
    check('Q4 터미널: 조합·입력·뗌 = 모드·판 없음 + 포커스 그대로', noMode(h.mid) && noMode(h.after) && noMode(h.end) && (await focusedUid(page)) === uid, { after: brief(h.after), end: brief(h.end), focused: await focusedUid(page) })
    check(`Q4 터미널에 한글 글자가 들어감(${IME_HEX})`, gh === IME_HEX, gh)
    await stopRaw(page, uid)

    // 입력칸(폴더 카드 경로)
    await goTo(page, fx, '30,10,1')
    const path = await openPathInput(page, fx.folders[0])
    check('Q4 (준비) 폴더 카드 경로 입력칸 포커스', await isFocused(path))
    const old = await path.inputValue()
    const p = await holdThenIme(page, CA)
    const val = await path.inputValue().catch(() => null)
    check('Q4 경로 입력칸: Ctrl+Alt 길게 중 조합 = 게이지·모드·판 없음', noMode(p.full) && imeShape(p.events) && noMode(p.mid) && noMode(p.after) && noMode(p.end), { full: brief(p.full), mid: brief(p.mid), end: brief(p.end), events: p.events })
    check('Q4 경로 입력칸에 한글 글자가 들어감 + 포커스 그대로', val === old + IME && (await isFocused(path)), { old, val })
  }, 180_000)

  await step('Q5(판에서 글자): 없으면 등록 · 있으면 이동 · Shift = 덮어쓰기 · 터미널에 안 감', async () => {
    const fx = await mkFix('f11-letters', { term: true })
    const { uid } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q5')
    check('Q5 (준비) raw 모드', await startRaw(page, uid))
    const picked0 = await selectedIds(page)
    check('Q5 (준비) 누른 터미널 카드가 고른 카드(푸른 테두리)', picked0.join() === String(fx.term.id), picked0)

    const gOpen = await bytes(page, uid, async () => {
      await holdAlt(page)
      await waitUi(page, moveOn, 2500)
    }, 0)
    check('Q5 터미널 포커스에서 Alt 길게 = 이동 모드·판, 터미널에 간 것 없음', moveOn(await ui(page)) && gOpen === '', { bytes: gOpen, ...brief(await ui(page)) })
    check('Q5 판을 열면 터미널 포커스를 풂 + 고른 카드(푸른 테두리)도 풂', (await focusedUid(page)) === null && !(await selectedIds(page)).length, { sel: await selectedIds(page), ...brief(await ui(page)) })

    const want = await centerNow(page)
    await noticeGone(page)
    const g1 = await bytes(page, uid, () => page.keyboard.press('KeyA'), 0)
    const e = (await waitFor(() => spotOf(page, fx.hash, 'A'), 3000)) || null
    const n1 = await waitNotice(page, msgSaved('A'), 1500)
    check('Q5 없는 글자 A = storage { 탁자 hash: { A: { x, y, s, t } } }', !!e && ['x', 'y', 's', 't'].every((k) => Number.isFinite(e[k])) && Math.abs(Date.now() - e.t) < 60_000, await readSpots(page))
    check('Q5 x·y·s = 지금 화면 가운데의 탁자 좌표·배율', sameSpot(e, want), { saved: e, want })
    check(`Q5 알림 "${msgSaved('A')}"`, n1.ok, n1.seen)
    const s1 = await ui(page)
    check('Q5 판 유지 + 칩 A·지도 상자 A, 빈 안내 없음', s1.panel && s1.chips.join() === 'A' && s1.boxes.join() === 'A' && !s1.empty, brief(s1))
    check('Q5 그 글자는 터미널에 안 들어감', g1 === '', g1)
    await look(page, 'q5-panel-A')

    await wheelAway(page)
    await pan(page, -180, -100)
    const away = await centerNow(page)
    check('Q5 (준비) 판을 둔 채 다른 화면', farSpot(away, e) && (await ui(page)).panel, { away, e, ...brief(await ui(page)) })
    await noticeGone(page)
    let r
    const g2 = await bytes(page, uid, async () => {
      await page.keyboard.press('KeyA')
      r = await arrives(page, e)
    }, 0)
    const n2 = await waitNotice(page, msgGo('A'), 1500)
    check('Q5 있는 글자 A = 화면 가운데·배율이 저장값으로', r.ok, r)
    check(`Q5 알림 "${msgGo('A')}"`, n2.ok, n2.seen)
    check('Q5 이동 뒤 판 유지, 터미널에 안 감, 저장 그대로', (await ui(page)).panel && g2 === '' && (await spotOf(page, fx.hash, 'A'))?.t === e.t, { bytes: g2, now: await spotOf(page, fx.hash, 'A') })
    check('Q5 주소의 ?cam= 배율도 따라감', !!(await waitFor(() => near(urlScale(page), e.s, 0.01), 3000)), page.url())

    await wheelAway(page, -200)
    await pan(page)
    const want2 = await centerNow(page)
    check('Q5 (준비) 또 다른 화면', farSpot(want2, e), { want2, e })
    await noticeGone(page)
    const st = await stays(page, async () => {
      await page.keyboard.press('Shift+KeyA')
    })
    const e2 = await spotOf(page, fx.hash, 'A')
    const n3 = await waitNotice(page, msgOver('A'), 1500)
    check('Q5 Shift+있는 글자 = 지금 화면으로 덮어씀(카메라는 그대로)', sameSpot(e2, want2) && e2.t > e.t && st.ok, { e, e2, want2, cam: st })
    check(`Q5 알림 "${msgOver('A')}"`, n3.ok, n3.seen)

    await noticeGone(page)
    await page.keyboard.press('Shift+KeyC')
    const c = (await waitFor(() => spotOf(page, fx.hash, 'C'), 3000)) || null
    await sleep(300)
    check('Q5 Shift+없던 글자 = 새로 등록, 판 유지', sameSpot(c, want2) && (await ui(page)).panel, { c, want2 })
    info(`Q5: Shift+없던 글자 C의 알림 = "${(await ui(page)).notice}"`)

    // 한글 입력 상태 흉내: keydown의 key는 'Process'(조합 중)인데 code는 KeyB
    const cdp = await page.context().newCDPSession(page)
    const imeKey = async () => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', code: 'KeyB', windowsVirtualKeyCode: 229 })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ㅠ', code: 'KeyB', windowsVirtualKeyCode: 66 })
    }
    await imeKey()
    const b = (await waitFor(() => spotOf(page, fx.hash, 'B'), 3000)) || null
    check('Q5 한글 입력 상태 흉내(key=Process·code=KeyB) = B 등록(e.code 기준)', sameSpot(b, want2), await readSpots(page))
    await wheelAway(page)
    await imeKey()
    const rb = await arrives(page, b ?? want2)
    check('Q5 한글 입력 상태 흉내로 B 이동', rb.ok, rb)
    check('Q5 글자는 A·B·C', (await lettersOf(page, fx.hash)).join() === 'A,B,C', await readSpots(page))

    // 닫아도 포커스·고른 카드를 안 되돌림(MF2(위치 판 포커스))
    const kEsc = await settleCam(page)
    const ge = await bytes(page, uid, () => page.keyboard.press('Escape'), 0) // 안에서 0.8초 기다림
    check('Q5 Esc = 이동 모드 끝 + Esc는 터미널에 안 감(1b 없음)', noMode(await ui(page)) && ge === '', { bytes: ge, ...brief(await ui(page)) })
    check('Q5 Esc로 닫으면 포커스를 안 되돌림(body) + 고른 카드 없음 + 카메라 그대로', (await ui(page)).active === 'body' && !(await selectedIds(page)).length && sameCam(kEsc, await settleCam(page)), { sel: await selectedIds(page), before: kEsc, now: await camOf(page), ...brief(await ui(page)) })
    const gz = await bytes(page, uid, () => page.keyboard.press('KeyZ'), 0)
    check('Q5 닫은 뒤 친 z는 터미널에 안 들어감(포커스 없음) + Z 등록 안 됨', gz === '' && (await spotOf(page, fx.hash, 'Z')) === null, { gz })

    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q5 단추')
    const gz2 = await bytes(page, uid, () => page.keyboard.press('KeyZ'), 1)
    check('Q5 (대조) 터미널을 다시 누른 뒤 친 z는 들어감(7a, raw가 살아 있음)', gz2 === '7a', { gz2 })
    await press(page, MOVE)
    await waitUi(page, moveOn, 2500)
    await sleep(300)
    check('Q5 [이동] 단추로 켜도 터미널 포커스·고른 카드를 풂', moveOn(await ui(page)) && (await focusedUid(page)) === null && !(await selectedIds(page)).length, { focused: await focusedUid(page), sel: await selectedIds(page), ...brief(await ui(page)) })
    const gk = await bytes(page, uid, () => page.keyboard.press('KeyD'), 0)
    check('Q5 단추로 연 판의 글자도 터미널에 안 감 + D 등록', gk === '' && !!(await spotOf(page, fx.hash, 'D')), { bytes: gk, spots: await readSpots(page) })
    await press(page, '[data-spot-close]')
    await waitUi(page, moveOff, 2500)
    await sleep(800)
    check('Q5 ×로 닫으면 이동 모드 끝 + 포커스를 안 되돌림(body) + 고른 카드 없음', noMode(await ui(page)) && (await ui(page)).active === 'body' && !(await selectedIds(page)).length, { focused: await focusedUid(page), sel: await selectedIds(page), ...brief(await ui(page)) })

    await clickTerm(page, fx, 'Q5 바탕 탭') // 아래 검사가 뜻을 가지게 포커스를 다시 만듦
    await holdAlt(page)
    await waitUi(page, moveOn, 2500)
    const bg = await bgPoint(page)
    await page.mouse.click(bg.x, bg.y)
    await sleep(600)
    check('Q5 판 밖 바탕 탭 = 안 닫힘 + 터미널 포커스 안 돌아옴', moveOn(await ui(page)) && (await focusedUid(page)) === null, { focused: await focusedUid(page), ...brief(await ui(page)) })

    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q5 밖 탭')
    await holdAlt(page)
    await waitUi(page, moveOn, 2500)
    const tp = await termAt(page, fx.term.id)
    const hit = await page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('[data-term-uid]'), tp)
    if (hit) {
      await page.mouse.click(tp.x, tp.y)
      await sleep(500)
      check('Q5 판 밖(터미널 화면) 탭 = 안 닫힘 + 터미널 포커스·고른 카드 없음(카드 반응 없음)', moveOn(await ui(page)) && (await focusedUid(page)) === null && !(await selectedIds(page)).length, { focused: await focusedUid(page), sel: await selectedIds(page), ...brief(await ui(page)) })
    } else info('Q5: 터미널 가운데가 판에 가려져 "터미널 화면 탭"은 생략')
    await page.keyboard.press('Escape')
    await waitUi(page, moveOff, 2500)
    await clickTerm(page, fx, 'Q5 정리')
    await stopRaw(page, uid)
  }, 180_000)

  // 사용자 신고 그대로(12-08): 판에서 옮긴 뒤 닫으면 포커스가 터미널로 돌아가 카메라가 따라갔음
  await step('Q5b(판에서 옮긴 뒤 안 튐): 터미널 포커스 -> Alt 길게 -> 등록 글자로 이동 -> 이동 모드를 끝내도 그 자리', async () => {
    const fx = await mkFix('f11-nobounce', { term: true })
    const { uid, id } = fx.term
    const page = await open()
    const spots = { A: at(3000, 1600) } // 터미널 카드(64,432 560x320)가 화면 밖이 되는 자리
    await openSeeded(page, fx, spots, '30,10,1')
    const offScreen = () =>
      page.evaluate((sel) => {
        const r = document.querySelector(sel)?.getBoundingClientRect()
        return !!r && (r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight)
      }, item(id))
    for (const [how, close] of [
      ['Esc', () => page.keyboard.press('Escape')],
      ['×', () => press(page, '[data-spot-close]')],
      ['알약 [이동 모드 X]', () => press(page, MOVE)],
      ['Alt 길게', () => holdAlt(page)],
      ['Alt 두 번', () => altTwice(page)],
    ]) {
      await goTo(page, fx, '30,10,1')
      await clickTerm(page, fx, `Q5b ${how}`)
      const f0 = await focusedUid(page), s0 = await selectedIds(page)
      await holdAlt(page)
      await waitUi(page, moveOn, 2500)
      const f1 = await focusedUid(page), s1 = await selectedIds(page)
      await page.keyboard.press('KeyA')
      const r = await arrives(page, spots.A)
      const off = await offScreen() // 카드가 DOM에 있고 화면 밖 = 고른 카드 판정이 비지 않음
      check(`Q5b ${how} (준비) 터미널 클릭(포커스·푸른 테두리) -> 판(둘 다 풀림) -> A로 이동, 터미널은 화면 밖`, f0 === uid && s0.join() === String(id) && f1 === null && !s1.length && r.ok && off && (await ui(page)).panel, { f0, s0, f1, s1, arrive: r.ok, off })
      const before = await settleCam(page)
      await close()
      await waitUi(page, moveOff, 2500)
      await sleep(800)
      const after = await camOf(page), s = await selectedIds(page), v = await ui(page)
      check(`Q5b ${how}로 끝내고 0.8초 뒤: 카메라 = 직전 그대로(터미널로 안 감) + 포커스 body + 고른 카드 없음`, noMode(v) && sameCam(before, after) && v.active === 'body' && !s.length, { before, after, sel: s, ...brief(v) })
    }
    const k = await settleCam(page)
    await page.evaluate((u) => window.__term.handleOf(u).term.focus(), uid)
    await sleep(800)
    const k2 = await settleCam(page)
    check('(대조) Q5b 이 자리에서 터미널에 포커스를 주면 카메라가 터미널로 감(위 검사가 옛 동작을 잡는 자리)', !sameCam(k, k2), { before: k, after: k2 })
  }, 180_000)

  await step('Q6(Shift 표시): 누르는 동안 켜지고 안내가 바뀜, 길게 눌러도 아무 일 없음', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    check('Q6 (준비) 판 열림', await openPanel(page))
    const s0 = await ui(page)
    check('Q6 처음: data-on 없음 + 안내 "글자 = 이동 · 없으면 등록"', !s0.shiftOn && s0.hint.includes(HINT), brief(s0))
    for (const key of ['Shift', 'ShiftRight']) {
      await page.keyboard.down(key)
      await sleep(300)
      const d = await ui(page)
      check(`Q6 ${key} 누르는 동안: [data-spot-shift][data-on] + 안내 "글자 = 덮어써서 등록"`, d.shiftOn && d.hint.includes(HINT_SHIFT) && d.panel, brief(d))
      if (key === 'Shift') {
        await look(page, 'q6-shift-on')
        await sleep(1000)
        const l = await ui(page)
        check('Q6 이동 모드에서 Shift를 1.3초 눌러도 게이지·선택 모드 없음(판의 덮어쓰기 키로만)', !l.gauge && !l.sel && moveOn(l), brief(l))
      }
      await page.keyboard.up(key)
      await sleep(300)
      const u = await ui(page)
      check(`Q6 ${key} 떼면 돌아옴, 판 유지·선택 모드 없음`, !u.shiftOn && u.hint.includes(HINT) && u.panel && !u.sel, brief(u))
    }
    check('Q6 Shift만으로는 저장 안 됨', (await rawSpots(page)) === null, await rawSpots(page))
  })

  await step('Q7(화살표 방향 이동)', async () => {
    const fx = await plainFix()
    const page = await open()
    // cam 0,0,1의 가운데 (640,400) 기준: A 오른쪽(점수 900) · E 오른쪽 가깝지만 옆으로 김(500+350x2=1200) · C 45도 밖(옆 200 < 아래 300) · B 위 · F along 15(< 20이라 늘 제외)
    const spots = { A: at(1540, 400), B: at(640, -200, 0.7), C: at(840, 700), E: at(1140, 750), F: at(655, 405) }
    const from = async (key) => {
      await openSeeded(page, fx, spots)
      check('Q7 (준비) 판 열림', await openPanel(page))
      await noticeGone(page)
      await page.keyboard.press(key)
    }
    for (const [key, L, why] of [
      ['ArrowRight', 'A', '점수 along + cross x 2 최소(E·C·F 아님)'],
      ['ArrowUp', 'B', '위 = y 감소'],
      ['ArrowDown', 'C', 'E는 45도 밖'],
    ]) {
      await from(key)
      const r = await arrives(page, spots[L])
      const n = await waitNotice(page, msgGo(L), 1500)
      check(`Q7 ${key} = ${L}로(${why})`, r.ok, r)
      check(`Q7 ${key}: 알림 "${msgGo(L)}" + 판 유지`, n.ok && (await ui(page)).panel, { notice: n.seen, ...brief(await ui(page)) })
    }
    await openSeeded(page, fx, spots)
    check('Q7 (준비) 판 열림', await openPanel(page))
    await noticeGone(page)
    const left = await stays(page, () => page.keyboard.press('ArrowLeft'))
    const nl = await waitNotice(page, MSG_NODIR, 1500)
    check(`Q7 ArrowLeft(그 방향에 없음) = 알림 "${MSG_NODIR}"`, nl.ok, nl.seen)
    check('Q7 ArrowLeft: 카메라 그대로 + 판 유지', left.ok && (await ui(page)).panel, { ...left, ...brief(await ui(page)) })

    // 옮겨 간 화면의 가운데가 새 기준
    await page.keyboard.press('ArrowRight')
    const r1 = await arrives(page, spots.A)
    await page.keyboard.press('ArrowLeft')
    const r2 = await arrives(page, spots.F)
    check('Q7 A로 간 뒤 ArrowLeft = F(지금 화면 가운데 기준)', r1.ok && r2.ok, { r1, r2 })
    check('Q7 화살표로는 저장이 안 바뀜', (await lettersOf(page, fx.hash)).join() === 'A,B,C,E,F', await readSpots(page))
  })

  await step('ZM1(최대 배율 125%): 125% 넘게 저장된 위치를 불러오면 125%', async () => {
    const fx = await plainFix()
    const page = await open()
    const spots = { A: at(1540, 400, 2), B: at(640, -200, 2.5) }
    await openSeeded(page, fx, spots)
    check('ZM1 (준비) 판 열림', await openPanel(page))
    for (const L of ['A', 'B']) {
      await noticeGone(page)
      await page.keyboard.press(`Key${L}`)
      const r = await arrives(page, { ...spots[L], s: 1.25 })
      check(`ZM1 저장 배율 ${spots[L].s}의 위치 ${L}로 이동 = 125% + 화면 가운데는 저장값`, r.ok, r)
    }
    check('ZM1 불러오기만으로는 저장값이 안 바뀜', (await spotOf(page, fx.hash, 'A'))?.s === 2 && (await spotOf(page, fx.hash, 'B'))?.s === 2.5, await readSpots(page))
  })

  await step('Q8(그 밖의 키): 막고 이동 모드 유지 · 입력칸·터미널로 안 샘', async () => {
    const fx = await mkFix('f11-other-keys', { term: true })
    const { uid } = fx.term
    const page = await open()
    await openSeeded(page, fx, { A: at(2000, 1200) }, '30,10,1')
    await clickTerm(page, fx, 'Q8')
    check('Q8 (준비) raw 모드', await startRaw(page, uid))
    await holdAlt(page)
    check('Q8 (준비) 터미널에서 이동 모드', !!(await waitUi(page, moveOn, 2500)), brief(await ui(page)))
    const frozen = await rawSpots(page)
    for (const key of ['Enter', 'Digit0', 'Space', 'Tab', 'Backspace', 'Slash', 'Alt+KeyB', 'Alt+ArrowRight', 'Control+Alt+KeyA', 'Control+Alt+ArrowRight', 'Control+Alt+Digit2']) {
      const cam0 = await settleCam(page)
      const got = await bytes(page, uid, () => page.keyboard.press(key), 0)
      const s = await ui(page)
      check(`Q8 ${key} = 터미널에 안 감 + 이동 모드 유지 + 카메라 그대로 + 고른 카드 없음`, got === '' && moveOn(s) && sameCam(await settleCam(page), cam0) && !(await selectedIds(page)).length, { bytes: got, sel: await selectedIds(page), ...brief(s) })
    }
    // 오른쪽에 등록 화면 A가 있어도 Alt+화살표(0.25초 뒤)는 이동도 고르기도 아님(등록 위치 이동은 Alt 없는 화살표)
    const held = await stays(page, () => altKey(page, 'ArrowRight'))
    check('Q8 이동 모드의 Alt(0.25초)+→ = 카메라 그대로 + 고른 카드 없음 + 이동 모드 그대로', held.ok && !(await selectedIds(page)).length && moveOn(await ui(page)), { ...held, sel: await selectedIds(page), ...brief(await ui(page)) })
    // Ctrl·Meta 조합과 F키 = 브라우저 기본 동작만 남김(preventDefault 안 함), 탁자·터미널에는 안 넘김
    await watchPrevent(page)
    const prevented = async (key) => {
      await page.evaluate(() => (window.__f11pd = []))
      const got = await bytes(page, uid, () => page.keyboard.press(key), 0)
      return { got, hit: (await preventedCodes(page)).includes(key.split('+').pop()) }
    }
    const ctl = await prevented('Enter')
    check('Q8 (대조) 막는 키(Enter)는 preventDefault가 잡힘', ctl.hit, ctl)
    for (const key of ['Control+KeyC', 'Control+KeyF', 'Meta+KeyK', 'F2', 'F7']) {
      const cam0 = await settleCam(page)
      const r = await prevented(key)
      const s = await ui(page)
      check(`Q8 ${key} = preventDefault 안 함 + 터미널에 안 감 + 이동 모드 유지 + 카메라 그대로`, !r.hit && r.got === '' && moveOn(s) && sameCam(await settleCam(page), cam0), { prevented: r.hit, bytes: r.got, ...brief(s) })
    }
    check('Q8 그 밖의 키로는 저장이 안 바뀜', (await rawSpots(page)) === frozen, await rawSpots(page))
    for (const k of ['Shift', 'Alt', 'Control']) {
      await holdKeys(page, [k], 150)
      await sleep(500)
      check(`Q8 ${k}만 한 번 눌렀다 뗌 = 이동 모드 유지`, moveOn(await ui(page)), brief(await ui(page)))
    }

    // 이동 모드에서 터미널 위 끌기 = 화면 이동(카드는 반응 없음)
    const tr = await rectOf(page.locator(`${item(fx.term.id)} .xterm-screen`))
    const from = { x: tr.x + 200, y: tr.y + 40 }
    const k0 = await settleCam(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await moveSteps(page, from, { x: from.x + 120, y: from.y }, 8, 20)
    await sleep(150)
    await page.mouse.up()
    await sleep(400)
    const k1 = await settleCam(page)
    check('Q8 이동 모드에서 터미널 위 끌기 = 화면 이동 + 모드 유지 + 터미널 포커스 안 감', !sameCam(k0, k1) && moveOn(await ui(page)) && (await focusedUid(page)) === null, { k0, k1, focused: await focusedUid(page), ...brief(await ui(page)) })
    await page.keyboard.press('Escape')
    await waitUi(page, moveOff, 2500)
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q8 정리')
    await stopRaw(page, uid)

    // 입력칸
    await goTo(page, fx, '30,10,1')
    await addInput(page)
    await holdAlt(page)
    check('Q8 (준비) 입력칸 포커스에서 Alt 길게 = 이동 모드', !!(await waitUi(page, moveOn, 2500)), brief(await ui(page)))
    check('Q8 입력칸 포커스를 풂', (await ui(page)).active !== 'f11-input', brief(await ui(page)))
    await page.keyboard.press('KeyX')
    await page.keyboard.press('Digit1')
    await sleep(300)
    check('Q8 이동 모드의 x·1이 입력칸에 안 들어감 + X 등록', (await inputValue(page)) === '' && !!(await spotOf(page, fx.hash, 'X')), { value: await inputValue(page), spots: await readSpots(page) })
    await page.keyboard.press('Escape')
    await waitUi(page, moveOff, 2500)
    await sleep(300)
    check('Q8 Esc로 끝내도 포커스를 입력칸으로 안 되돌림(body)', (await ui(page)).active === 'body' && (await inputValue(page)) === '', { value: await inputValue(page), ...brief(await ui(page)) })
    // 이동 모드인데 입력칸에 focus가 들어가면 판 닫힘 = 이동 모드 끝(의도한 동작, 한글 조합은 keydown 없이 들어가 막을 수 없음)
    await page.evaluate(() => document.activeElement?.blur())
    check('Q8 (준비) 이동 모드', await openPanel(page))
    await page.locator('#f11-input').focus()
    await waitUi(page, moveOff, 2000)
    await page.keyboard.press('KeyY')
    await sleep(300)
    check('Q8 이동 모드에서 입력칸에 focus = 이동 모드 끝 + 이어 친 y는 입력칸에, 등록 안 됨', noMode(await ui(page)) && (await inputValue(page)) === 'y' && !(await spotOf(page, fx.hash, 'Y')), { value: await inputValue(page), ...brief(await ui(page)) })
  }, 180_000)

  await step('Q9(옛 키 없앰): Ctrl+Alt+글자·화살표·숫자, Alt+숫자 = 탁자는 아무것도 안 함', async () => {
    const fx = await mkFix('f11-nojump', { term: true })
    const { uid, id } = fx.term
    const page = await open()
    await openSeeded(page, fx, { A: at(2000, 1200, 0.6) }, '30,10,1')
    await clickTerm(page, fx, 'Q9')
    check('Q9 (준비) raw 모드', await startRaw(page, uid))
    for (const [label, key, want] of [
      ['Ctrl+Alt+A(등록된 글자)', 'Control+Alt+KeyA', '1b 01'],
      ['Ctrl+Alt+Q(없는 글자)', 'Control+Alt+KeyQ', '1b 11'],
      ['Ctrl+Alt+→', 'Control+Alt+ArrowRight', '1b 5b 31 3b 37 43'],
      ['Ctrl+Alt+↑', 'Control+Alt+ArrowUp', '1b 5b 31 3b 37 41'],
      ['Ctrl+Alt+2', 'Control+Alt+Digit2', '1b 32'],
      ['Alt+2', 'Alt+Digit2', '1b 32'],
      ['Alt 0.25초 뒤 2', null, '1b 32'],
    ]) {
      await noticeGone(page)
      let st
      const got = await bytes(page, uid, async () => {
        st = await stays(page, () => (key ? page.keyboard.press(key) : altKey(page, 'Digit2')))
      }, want.split(' ').length)
      const s = await ui(page)
      check(`Q9 터미널 ${label}: 카메라 그대로 + 모드·알림 없음 + 고른 카드 그대로(터미널)`, st.ok && noMode(s) && !s.notice && (await selectedIds(page)).join() === String(id), { ...st, sel: await selectedIds(page), ...brief(s) })
      check(`Q9 터미널 ${label}: 터미널 프로그램이 받음(${want}) + 포커스 그대로`, got === want && (await focusedUid(page)) === uid, { got, focused: await focusedUid(page) })
    }
    await stopRaw(page, uid)
    for (const [label, prep] of [
      ['포커스 없음', () => page.evaluate(() => document.activeElement?.blur())],
      ['입력칸 포커스', () => addInput(page)],
    ]) {
      await prep()
      await noticeGone(page)
      const sel0 = await selectedIds(page)
      for (const key of ['Control+Alt+KeyA', 'Control+Alt+ArrowRight', 'Control+Alt+ArrowUp', 'Control+Alt+Digit2', 'Alt+Digit2']) {
        const st = await stays(page, () => page.keyboard.press(key), 500)
        const s = await ui(page)
        check(`Q9 ${label}의 ${key} = 카메라·고른 카드 그대로 + 모드·알림 없음`, st.ok && noMode(s) && !s.notice && (await selectedIds(page)).join() === sel0.join(), { ...st, before: sel0, sel: await selectedIds(page), ...brief(s) })
      }
    }
  })

  await step('Q10(칩·지도·전체)', async () => {
    const fx = await mkFix('f11-map')
    // [전체]를 볼 수 있게 모아 보기 카드를 가까이
    const root = (await readBoard(fx.hash)).cards.find((c) => c.kind === 'root')
    await patchCard(root.id, { x: 1216, y: 96 })
    const page = await open()
    const spots = { A: at(300, 300, 1), B: at(3000, 300, 1.25) }
    await openSeeded(page, fx, spots)
    check('Q10 (준비) 판 열림', await openPanel(page))
    const s0 = await ui(page)
    check('Q10 칩·지도 상자 = A·B', s0.chips.join() === 'A,B' && s0.boxes.join() === 'A,B' && !s0.empty, brief(s0))
    await look(page, 'q10-panel-AB')

    await noticeGone(page)
    await pressChip(page, 'A')
    const ra = await arrives(page, spots.A)
    const na = await waitNotice(page, msgGo('A'), 1500)
    check('Q10 칩 A 누름 = 그 화면으로 + 알림 + 판 유지', ra.ok && na.ok && (await ui(page)).panel, { ...ra, notice: na.seen, ...brief(await ui(page)) })
    await noticeGone(page)
    await press(page, '[data-spot-box="B"]')
    const rb = await arrives(page, spots.B)
    check('Q10 지도의 [data-spot-box="B"] 누름 = 그 화면으로 + 판 유지', rb.ok && (await ui(page)).panel, { ...rb, ...brief(await ui(page)) })
    await noticeGone(page)
    await pressChip(page, 'A')
    await arrives(page, spots.A)

    // 지도 빈 곳 누름 = 그곳이 화면 가운데
    await sleep(300)
    const g = await mapGeom(page)
    const p = await mapFree(page)
    check('Q10 (준비) 지도·보이는 영역 상자 + 빈 자리', !!g && !!p && near(g.view.h, g.view.w * (g.world.h / g.world.w), 3), { g, p })
    if (g && p) {
      const w = mapToWorld(g, p)
      await page.mouse.click(p.x, p.y)
      await settleCam(page)
      await sleep(300)
      const c = await centerNow(page)
      const tol = 4 / w.k
      check('Q10 지도 빈 곳 누름 = 그곳이 화면 가운데(배율 그대로) + 판 유지', near(c.x, w.x, tol) && near(c.y, w.y, tol) && near(c.s, spots.A.s, 0.01) && (await ui(page)).panel, { now: c, want: w, tol })
    }
    // 지도 끌기
    const m = await rectOf(page.locator('[data-spot-map]'))
    const c0 = await centerNow(page)
    const a = { x: m.x + m.w * 0.4, y: m.y + m.h * 0.15 }
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    const c1 = (await settleCam(page), await centerNow(page))
    await moveSteps(page, a, { x: a.x + m.w * 0.2, y: a.y }, 8, 20)
    await page.mouse.up()
    await settleCam(page)
    const c2 = await centerNow(page)
    check('Q10 지도에서 오른쪽으로 끌기 = 화면 가운데가 오른쪽으로 + 판 유지', c2.x > c1.x + 20 && (await ui(page)).panel, { c0, down: c1, up: c2 })

    // 지우기
    await noticeGone(page)
    const st = await stays(page, () => press(page, '[data-spot-del="A"]'))
    const nd = await waitNotice(page, msgDeleted('A'), 1500)
    const d = await ui(page)
    check('Q10 × = storage에서 A만 지워짐', (await lettersOf(page, fx.hash)).join() === 'B', await readSpots(page))
    check(`Q10 알림 "${msgDeleted('A')}" + 칩·상자 A 사라짐 + 판 유지 + 카메라 그대로`, nd.ok && d.chips.join() === 'B' && d.boxes.join() === 'B' && d.panel && st.ok, { notice: nd.seen, ...brief(d), cam: st.ok })
    await press(page, '[data-spot-del="B"]')
    await sleep(500)
    const stored = await readSpots(page)
    check('Q10 마지막 글자를 지우면 탁자 키도 빠짐 + 빈 안내', !(fx.hash in (stored ?? {})) && (await ui(page)).empty && (await ui(page)).panel, { stored, ...brief(await ui(page)) })

    // 전체
    await pan(page, -300, -200)
    await wheelAway(page, -300)
    await press(page, '[data-spot-fit]')
    await sleep(500)
    await settleCam(page)
    const out = await page.evaluate(() =>
      [...document.querySelectorAll('[data-board-item]')]
        .map((e) => ({ id: e.getAttribute('data-board-item'), r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
        .map(({ id, r }) => ({ id, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) })),
    )
    check('Q10 [전체] = 모든 카드가 화면 안 + 판 유지', !out.length && (await ui(page)).panel, { out, ...brief(await ui(page)) })
    await look(page, 'q10-fit')
  })

  await step('Q11(미니맵): 카메라가 움직일 때만, 멈춘 뒤 사라짐', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    check('Q11 처음(움직임 없음) = [data-minimap] 없음', !(await ui(page)).mini, brief(await ui(page)))

    // 끌기(떼기 전) -> 멈춘 시각 기준으로 0.6초 있음 / 2.5초 없음
    const from = await bgPoint(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await moveSteps(page, from, { x: from.x - 220, y: from.y - 140 }, 12, 25)
    const tStop = Date.now()
    const during = await ui(page)
    await sleep(180)
    await page.mouse.up()
    await sleepTo(tStop + 600)
    const s06 = await ui(page)
    await sleepTo(tStop + 2500)
    const s25 = await ui(page)
    check('Q11 끄는 동안 = 미니맵 있음', during.mini, brief(during))
    check('Q11 멈추고 0.6초 = 있음', s06.mini, brief(s06))
    check('Q11 멈추고 2.5초 = 없음', !s25.mini, brief(s25))

    for (const [what, act] of [
      ['휠', async () => {
        const p = await bgPoint(page)
        await page.mouse.move(p.x, p.y)
        await page.mouse.wheel(0, 200)
      }],
      ['배율 칸', async () => {
        const r = await rectOf(page.locator('[data-zoom-seg]'))
        await page.mouse.click(r.x + r.w * 0.15, r.y + r.h / 2)
      }],
    ]) {
      await act()
      const on = await waitUi(page, (v) => v.mini, 900)
      await sleep(2800)
      check(`Q11 ${what}로 움직임 = 미니맵 나타났다가 사라짐`, !!on && !(await ui(page)).mini, { appeared: !!on, ...brief(await ui(page)) })
    }

    // 마우스를 올려 두면 유지
    const miniRect = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-minimap]')?.getBoundingClientRect()
        return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
      })
    await goTo(page, fx)
    const f2 = await bgPoint(page)
    await page.mouse.move(f2.x, f2.y)
    await page.mouse.down()
    await moveSteps(page, f2, { x: f2.x - 160, y: f2.y - 100 }, 8, 20)
    await sleep(120)
    await page.mouse.up()
    const r = await miniRect()
    check('Q11 (준비) 끈 직후 미니맵 자리', !!r, brief(await ui(page)))
    if (r) {
      await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2)
      await sleep(2600)
      check('Q11 마우스를 올려 두면 2.6초 뒤에도 있음', (await ui(page)).mini, brief(await ui(page)))
      await look(page, 'q11-minimap-hover')
      const c0 = await settleCam(page)
      await page.mouse.click(r.x + r.w * 0.2, r.y + r.h * 0.3)
      await sleep(300)
      const c1 = await settleCam(page)
      check('Q11 미니맵 누름 = 화면 이동(예전대로) + 올려 둔 동안 유지', !sameCam(c0, c1) && (await ui(page)).mini, { c0, c1, ...brief(await ui(page)) })
      await page.mouse.move(f2.x, f2.y)
      await sleep(2800)
      check('Q11 마우스를 치우면 사라짐', !(await ui(page)).mini, brief(await ui(page)))
    }

    // 등록 위치 표시
    await goTo(page, fx)
    const a = await register(page, fx.hash, 'A')
    check('Q11 (준비) A 저장', !!a, await readSpots(page))
    await wheelAway(page)
    const f3 = await bgPoint(page)
    await page.mouse.move(f3.x, f3.y)
    await page.mouse.down()
    await moveSteps(page, f3, { x: f3.x - 120, y: f3.y - 60 }, 6, 20)
    check('Q11 미니맵 안에 [data-minimap-spot="A"]', (await page.locator('[data-minimap] [data-minimap-spot="A"]').count()) === 1, brief(await ui(page)))
    await look(page, 'q11-minimap-spot')
    await page.mouse.up()

    // 판이 열린 동안은 안 나옴
    check('Q11 (준비) 판 열림', await openPanel(page))
    check('Q11 판을 열면 미니맵 없음(방금 움직였어도)', !(await ui(page)).mini, brief(await ui(page)))
    const f4 = await bgPoint(page)
    await page.mouse.move(f4.x, f4.y)
    await page.mouse.down()
    await moveSteps(page, f4, { x: f4.x - 150, y: f4.y - 90 }, 8, 20)
    const held = await ui(page)
    await sleep(120)
    await page.mouse.up()
    await sleep(300)
    check('Q11 판이 열린 채 끌기 = 미니맵 없음', !held.mini && !(await ui(page)).mini && held.panel, { held: brief(held), after: brief(await ui(page)) })
  })

  await step('Q12(관리 탁자·단축키 끈 터미널)', async () => {
    const page = await open()
    // AM(관리 탁자 모드): 관리 탁자에도 [이동]·이동·선택·간이 이동 모드가 있음. 위치 판은 없음
    for (const path of ['/devices', '/admin']) {
      await page.goto(WEB_URL + path)
      await page.waitForSelector('[data-board-host]', { timeout: 20000 })
      await sleep(1000)
      check(`Q12 ${path}: [data-spot-btn] 없음 · 알약 [전체] 없음 · [이동] 있음`, (await page.locator('[data-spot-btn]').count()) === 0 && (await page.getByRole('button', { name: '전체', exact: true }).count()) === 0 && (await page.locator(MOVE).count()) === 1)
      const [s10] = await holdKeys(page, CA, 1100, [1000])
      await sleep(600)
      const s = await ui(page)
      check(`Q12 ${path}: Ctrl+Alt 길게 = 게이지·판·모드 없음`, noMode(s10) && noMode(s), { held: brief(s10), after: brief(s) })
      for (const [label, key, on] of [
        ['Alt', 'Alt', (v) => v.cam && v.camFrame && !v.camAlt && !v.sel],
        ['Ctrl', 'Control', (v) => v.sel && !v.cam],
      ]) {
        const [g] = await holdKeys(page, [key], 1100, [450])
        await sleep(600)
        const h = await ui(page)
        check(`Q12 ${path}: ${label} 길게 = 게이지 뒤 ${label === 'Alt' ? '이동' : '선택'} 모드, 위치 판 없음`, !!g.gauge && !g.panel && on(h) && !h.panel, { held: brief(g), after: brief(h) })
        await keyTwice(page, key)
        await sleep(600)
        const t = await ui(page)
        check(`Q12 ${path}: ${label} 두 번 = 그 모드 끔, 위치 판 없음`, noMode(t), brief(t))
      }
      const b = await rectOf(page.locator(MOVE))
      await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2)
      await page.mouse.down()
      await sleep(700)
      await page.mouse.up()
      const quickNow = () => page.evaluate(() => ({ pill: !!document.querySelector('[data-quick-pill]'), pad: !!document.querySelector('[data-quick-pad]:not([data-quick-ghost])'), panel: !!document.querySelector('[data-spot-panel]') }))
      await waitFor(async () => (await quickNow()).pad, 2500, 80)
      await sleep(400)
      const q = await quickNow()
      check(`Q12 ${path}: [이동] 길게 = 간이 이동 모드(파란 알약·십자키), 위치 판 없음`, q.pill && q.pad && !q.panel, { ...q, ...brief(await ui(page)) })
      await page.keyboard.press('Escape')
      await waitFor(async () => !(await quickNow()).pill, 2500, 80)
      const off = await quickNow()
      check(`Q12 ${path}: Esc = 간이 이동 모드 끔`, !off.pill && !off.pad && noMode(await ui(page)), { ...off, ...brief(await ui(page)) })
    }

    const fx = await mkFix('f11-off', { term: true })
    const { uid, id } = fx.term
    await openSeeded(page, fx, { A: at(2000, 1200) }, '30,10,1')
    await page.evaluate(([k, u]) => localStorage.setItem(k, JSON.stringify([u])), [KEYSOFF, uid])
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q12')
    check('Q12 (준비) 단축키 끄기가 켜짐(머리 띠 단추 aria-pressed)', (await page.locator(`${item(fx.term.id)} [data-act="keys"]`).getAttribute('aria-pressed')) === 'true')
    check('Q12 (준비) raw 모드', await startRaw(page, uid))
    for (const [label, key] of [['Alt', 'Alt'], ['Ctrl', 'Control']]) {
      let s4, s10, up, tw
      const got = await bytes(page, uid, async () => {
        ;[s4, s10] = await holdKeys(page, [key], 1100, [450, 1000])
        await sleep(600)
        up = await ui(page)
        await keyTwice(page, key)
        await sleep(600)
        tw = await ui(page)
      }, 0)
      check(`Q12 단축키 끈 터미널: ${label} 길게 = 게이지·모드 없음`, noMode(s4) && noMode(s10) && noMode(up), { at450: brief(s4), at1000: brief(s10), after: brief(up) })
      check(`Q12 단축키 끈 터미널: ${label} 두 번 = 모드 없음, 포커스 그대로, 터미널에 간 것 없음`, noMode(tw) && (await focusedUid(page)) === uid && got === '', { after: brief(tw), focused: await focusedUid(page), bytes: got })
    }
    const g = await bytes(page, uid, () => holdKeys(page, ['Shift'], 1100), 0)
    check('Q12 터미널에 간 것 없음(수식키만)', g === '', g)
    const ga = await bytes(page, uid, () => altKey(page, 'ArrowRight'), 6)
    check('Q12 Alt 0.25초 뒤 →도 터미널로(1b 5b 31 3b 33 43) + 카드 안 고름', ga === '1b 5b 31 3b 33 43' && (await selectedIds(page)).join() === String(id), { got: ga, sel: await selectedIds(page) })
    const gj = await bytes(page, uid, () => chord(page, 'KeyA'), 2)
    check('Q12 Ctrl+Alt+A는 터미널로(1b 01)', gj === '1b 01', gj)
    await stopRaw(page, uid)
    await page.evaluate(() => document.activeElement?.blur())
    await holdAlt(page)
    check('Q12 (대조) 터미널 밖에서는 Alt 길게 = 이동 모드', !!(await waitUi(page, moveOn, 2500)), brief(await ui(page)))
  })

  await step('Q13(저장): 탁자별 · 새로고침 · 창 크기 · / 기본 탁자', async () => {
    const one = await plainFix()
    const two = await mkFix('f11-other')
    const page = await open()
    await goTo(page, one, '-60,30,1')
    const a1 = await register(page, one.hash, 'A')
    check('Q13 (준비) 첫 탁자에 A', !!a1, await readSpots(page))

    await goTo(page, two, '120,90,0.75')
    await openPanel(page)
    check('Q13 다른 탁자의 판에는 첫 탁자 칩이 없음', !(await ui(page)).chips.length && (await ui(page)).empty, brief(await ui(page)))
    await closePanel(page)
    const a2 = await register(page, two.hash, 'A')
    check('Q13 다른 탁자의 A = 그 hash 아래, 첫 탁자 것은 그대로', !!a2 && farSpot(a2, a1) && JSON.stringify(await spotOf(page, one.hash, 'A')) === JSON.stringify(a1), await readSpots(page))

    await goTo(page, one)
    await openPanel(page)
    check('Q13 새로 읽은 뒤에도 칩 A', (await ui(page)).chips.join() === 'A', brief(await ui(page)))
    await page.keyboard.press('KeyA')
    const r1 = await arrives(page, a1)
    check('Q13 새로 읽은 뒤 글자 A = 첫 탁자의 A', r1.ok, r1)
    await closePanel(page)
    for (const [w, h] of [[1024, 700], [1600, 1000]]) {
      await page.setViewportSize({ width: w, height: h })
      await sleep(500)
      await settleCam(page)
      await pan(page, -200, -120)
      check(`Q13 (준비) ${w}x${h}에서 다른 화면`, farSpot(await centerNow(page), a1), { now: await centerNow(page), a1 })
      await openPanel(page)
      await pressChip(page, 'A')
      const r = await arrives(page, a1)
      check(`Q13 ${w}x${h}에서 칩 A = 가운데·배율 같음`, r.ok, r)
      await closePanel(page)
    }
    await page.setViewportSize(VIEW)

    const mine = await A().must('GET', '/boards')
    const list = Array.isArray(mine) ? mine : (mine.mine ?? mine.boards ?? [])
    const def = list.find((b) => b.isDefault)
    if (!check('Q13 (준비) 기본 탁자 hash', !!def?.hash, mine)) return
    await page.goto(`${WEB_URL}/?cam=50,60,0.9`)
    await page.waitForSelector('[data-board-world]', { timeout: 20000, state: 'attached' }) // 크기 0인 층이라 'visible'로는 안 잡힘
    await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
    await settleCam(page)
    await sleep(400)
    const d = await register(page, def.hash, 'D')
    check('Q13 `/`에서 등록 = 기본 탁자 hash 아래에 저장', !!d, await readSpots(page))
    await page.goto(`${WEB_URL}/b/${def.hash}?cam=0,0,1`)
    await page.waitForSelector('[data-board-world]', { timeout: 20000, state: 'attached' })
    await settleCam(page)
    await sleep(400)
    await openPanel(page)
    check('Q13 /b/<기본 hash>의 판에 칩 D', (await ui(page)).chips.includes('D'), brief(await ui(page)))
  })

  await step('Q14(Ctrl 길게 = 선택 모드, Shift 길게 없앰): 다 찬 뒤 뗄 때 전환, 그 전 다른 키·마우스·휠 = 취소', async () => {
    const fx = await mkFix('f11-ctrl', { term: true })
    const { uid } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q14')
    check('Q14 (준비) raw 모드', await startRaw(page, uid))

    // Shift 길게 = 아무 일 없음(입력 중)
    let sh
    const gs = await bytes(page, uid, async () => {
      sh = await holdKeys(page, ['Shift'], 1500, [450, 1000, 1400])
    }, 0)
    await sleep(400)
    check('Q14 터미널 Shift 1.5초 = 게이지·선택 모드 없음, 터미널에 간 것 없음', sh.every(noMode) && noMode(await ui(page)) && gs === '', { held: sh.map(brief), after: brief(await ui(page)), bytes: gs })

    let s4, s10, s14
    const g = await bytes(page, uid, async () => {
      ;[s4, s10, s14] = await holdKeys(page, ['Control'], 1500, [450, 1000, 1400])
      await waitUi(page, (v) => v.sel, 2500)
    }, 0)
    const m = await ui(page)
    check('Q14 터미널 Ctrl 0.45초: [data-hold-gauge="sel"] data-hold-to="sel", ready 없음', s4.gauge === 'sel' && s4.to === 'sel' && !s4.ready && !s4.sel, brief(s4))
    check('Q14 1초: data-hold-ready + "떼면 선택 모드 켜기", 아직 선택 모드 아님', s10.gauge === 'sel' && s10.ready && s10.gaugeText.includes('떼면 선택 모드 켜기') && !s10.sel, brief(s10))
    check('Q14 누르고 있는 동안(1.4초)은 안 바뀜', s14.ready && !s14.sel, brief(s14))
    check('Q14 떼면 선택 모드 [data-sel-pill]', m.sel && !m.gauge, brief(m))
    check('Q14 터미널에 간 것 없음', g === '', g)
    const ge = await bytes(page, uid, () => page.keyboard.press('Escape'), 0)
    // MF1(모드 포커스)·MF2(위치 판 포커스): 모드에서 나와도 포커스·고른 카드(푸른 테두리)를 안 되돌림 -> 뒤 검사는 터미널을 다시 누름
    const ringed = await page.evaluate(() => [...document.querySelectorAll('[data-board-item]')].filter((el) => [...el.children].some((c) => c.style.borderStyle === 'solid' && c.style.pointerEvents === 'none' && !c.hasAttribute('data-board-mark') && c.style.borderColor !== 'transparent')).length)
    check('Q14 Esc = 선택 모드 끝, 포커스 안 돌아옴(body)·고른 카드 없음', ge === '' && !(await ui(page)).sel && (await ui(page)).active === 'body' && ringed === 0, { bytes: ge, ringed, ...brief(await ui(page)) })
    await clickTerm(page, fx, 'Q14 다시')

    // 다 찬 뒤 Ctrl+C = 취소 + 터미널이 받음
    let full, mid
    const gc = await bytes(page, uid, async () => {
      const t = Date.now()
      await page.keyboard.down('Control')
      await sleepTo(t + 1000)
      full = await ui(page)
      await page.keyboard.press('KeyC')
      await sleep(150)
      mid = await ui(page)
      await page.keyboard.up('Control')
    }, 1)
    await sleep(300)
    check('Q14 (대조) C를 치기 전에는 ready', full.gauge === 'sel' && full.ready, brief(full))
    check('Q14 Ctrl 1초 누른 채 C = 게이지 취소, 떼도 선택 모드 없음', !mid.gauge && !mid.sel && noMode(await ui(page)), { mid: brief(mid), end: brief(await ui(page)) })
    check('Q14 Ctrl+C는 터미널이 받음(03)', gc === '03', gc)

    // 클릭·휠 = 차는 중이든 다 찬 뒤든 취소
    const bg = await bgPoint(page)
    for (const [label, when, act] of [
      ['0.4초에 클릭', 400, () => page.mouse.click(bg.x, bg.y)],
      ['다 찬 뒤(1초) 클릭', 1000, () => page.mouse.click(bg.x, bg.y)],
      ['다 찬 뒤(1초) 휠', 1000, async () => {
        await page.mouse.move(bg.x, bg.y)
        await page.mouse.wheel(0, 100)
      }],
    ]) {
      const t = Date.now()
      await page.keyboard.down('Control')
      await sleepTo(t + when)
      const before = await ui(page)
      await act()
      await sleepTo(t + 1300)
      const held = await ui(page)
      await page.keyboard.up('Control')
      await sleep(500)
      check(`Q14 Ctrl ${label} = 취소(게이지 없음, 떼도 선택 모드 없음)`, before.gauge === 'sel' && !held.gauge && noMode(await ui(page)), { before: brief(before), held: brief(held), after: brief(await ui(page)) })
    }
    await clickTerm(page, fx, 'Q14 조합')

    // 한글 조합(Shift): 게이지 자체가 없고 글자가 들어감
    let h
    const gh = await bytes(page, uid, async () => {
      h = await holdThenIme(page, ['Shift'])
    }, 3)
    check('Q14 터미널 Shift 1초 뒤 한글 조합 = 게이지·선택 모드 없음(대조: 흉내는 keydown 없이 compositionstart·input)', noMode(h.full) && imeShape(h.events) && noMode(h.mid) && noMode(h.after) && noMode(h.end), { full: brief(h.full), end: brief(h.end), events: h.events })
    check(`Q14 터미널에 한글 글자가 들어감(${IME_HEX})`, gh === IME_HEX, gh)

    // Alt는 입력 중이어도 다 차는 순간
    const [a10] = await holdKeys(page, ['Alt'], 1300, [1050])
    check('Q14 터미널 Alt = 지금처럼 떼기 전(1.05초)에 이동 모드', moveOn(a10) && !a10.gauge, brief(a10))
    await page.keyboard.press('Escape')
    await waitUi(page, moveOff, 2000)
    await clickTerm(page, fx, 'Q14 raw 끝내기')
    await stopRaw(page, uid)

    // 입력칸
    await goTo(page, fx, '30,10,1')
    const path = await openPathInput(page, fx.folders[0])
    check('Q14 (준비) 폴더 카드 경로 입력칸 포커스', await isFocused(path))
    const old = await path.inputValue()
    const p = await holdThenIme(page, ['Shift'])
    const val = await path.inputValue().catch(() => null)
    check('Q14 경로 입력칸: Shift 길게 + 조합 = 게이지·선택 모드 없음', noMode(p.full) && imeShape(p.events) && noMode(p.mid) && noMode(p.after) && noMode(p.end), { full: brief(p.full), mid: brief(p.mid), end: brief(p.end) })
    check('Q14 경로 입력칸에 한글 글자가 들어감 + 포커스 그대로', val === old + IME && (await isFocused(path)), { old, val })
    await path.press('Escape')
    await addInput(page)
    const [i10] = await holdKeys(page, ['Control'], 1100, [1000])
    const on = await waitUi(page, (v) => v.sel, 2500)
    check('Q14 입력칸 Ctrl 1초: ready·아직 아님 -> 떼면 선택 모드', i10.gauge === 'sel' && i10.ready && !i10.sel && !!on, { held: brief(i10), after: brief(await ui(page)) })
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.sel, 2000)
    check('Q14 선택 모드를 꺼도 포커스는 입력칸으로 안 돌아옴(body)', (await ui(page)).active === 'body', brief(await ui(page)))
    await clearInput(page)

    // 입력 중이 아니어도 뗄 때 전환
    await page.evaluate(() => document.getElementById('f11-input')?.remove())
    await page.evaluate(() => document.activeElement?.blur())
    const [n10] = await holdKeys(page, ['Control'], 1300, [1050])
    check('Q14 입력 중이 아니어도 Ctrl은 누른 채(1.05초)로는 안 바뀜', n10.ready && !n10.sel, brief(n10))
    check('Q14 떼면 선택 모드', !!(await waitUi(page, (v) => v.sel, 2500)), brief(await ui(page)))
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.sel, 2000)

    // Ctrl 두 번
    await sleep(500)
    await ctrlTwice(page)
    check('Q14 Ctrl 두 번 = 선택 모드', !!(await waitUi(page, (v) => v.sel, 2000)), brief(await ui(page)))
    await sleep(600)
    await ctrlTwice(page)
    check('Q14 다시 두 번 = 선택 모드 끝', !!(await waitUi(page, (v) => !v.sel, 2000)), brief(await ui(page)))
    await sleep(600)
    for (const [label, act] of [
      ['간격 0.6초', () => ctrlTwice(page, 600)],
      ['Ctrl+C 두 번', async () => {
        await page.keyboard.press('Control+KeyC')
        await page.keyboard.press('Control+KeyC')
      }],
      ['두 번 사이에 클릭', async () => {
        await page.keyboard.press('Control')
        await page.mouse.click(bg.x, bg.y)
        await page.keyboard.press('Control')
      }],
    ]) {
      await act()
      await sleep(700)
      const s = await ui(page)
      check(`Q14 Ctrl ${label} = 안 켜짐`, noMode(s), brief(s))
      if (!noMode(s)) await page.keyboard.press('Escape')
      await sleep(400)
    }
  }, 180_000)

  await step('Q19(이동 <-> 선택): Ctrl = 선택 모드로, Alt = 이동 모드로(판도)', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    check('Q19 (준비) 이동 모드', await openPanel(page))
    const [c4, c10] = await holdKeys(page, ['Control'], 1100, [450, 1000])
    check('Q19 이동 모드에서 Ctrl 0.45초: 게이지 ctrl -> sel + "선택 모드로 바꾸기…"', c4.gauge === 'sel' && c4.to === 'sel' && c4.gaugeText.includes('선택 모드로 바꾸기'), brief(c4))
    check('Q19 다 차도 누르는 동안은 선택 모드 아님(ready)', c10.ready && !c10.sel, brief(c10))
    await sleep(500)
    const a = await ui(page)
    check('Q19 떼면 선택 모드(알약·테두리·위치 판 없음)', a.sel && moveOff(a), brief(a))

    // 선택 모드 안에서는 간이 키 없음
    const held = await stays(page, () => altKey(page, 'ArrowRight'))
    const s1 = await ui(page)
    check('Q19 선택 모드의 Alt(0.25초)+→ = 카메라 그대로 + 고른 카드 없음 + 선택 모드 그대로', held.ok && !(await selectedIds(page)).length && s1.sel && !s1.cam && (await page.locator('[data-board-picked]').count()) === 0, { ...held, sel: await selectedIds(page), ...brief(s1) })

    await sleep(500)
    await holdAlt(page)
    check('Q19 선택 모드에서 Alt 길게 = 이동 모드(판도), 선택 모드 끝', !!(await waitUi(page, (v) => moveOn(v) && !v.sel, 2500)), brief(await ui(page)))
    await sleep(500)
    await ctrlTwice(page)
    check('Q19 이동 모드에서 Ctrl 두 번 = 선택 모드로', !!(await waitUi(page, (v) => v.sel && moveOff(v), 2500)), brief(await ui(page)))
    await sleep(600)
    await altTwice(page)
    check('Q19 선택 모드에서 Alt 두 번 = 이동 모드로(판도)', !!(await waitUi(page, (v) => moveOn(v) && !v.sel, 2500)), brief(await ui(page)))
    check('Q19 모드를 바꾸는 동안 저장 변화 없음', (await rawSpots(page)) === null, await rawSpots(page))
  })

  await step('Q15(글자 판 키보드·자동 반복)', async () => {
    const fx = await plainFix()
    const page = await open()
    const spots = { A: at(1540, 400), G: at(2440, 400) }
    await openSeeded(page, fx, spots)
    const openPick = async () => {
      await press(page, '[data-spot-add]')
      return !!(await waitUi(page, (v) => v.pick, 2500))
    }
    check('Q15 (준비) 판 열림', await openPanel(page))
    check('Q15 (준비) PC에서 [+ 등록] = 글자 판', await openPick(), brief(await ui(page)))
    const want = await centerNow(page)
    await page.keyboard.press('KeyM')
    const m = (await waitFor(() => spotOf(page, fx.hash, 'M'), 3000)) || null
    await sleep(300)
    const s1 = await ui(page)
    check('Q15 글자 판이 열린 채 키보드 M = M에 저장 + 글자 판 닫힘 + 위치 판 유지', sameSpot(m, want) && !s1.pick && s1.panel, { m, want, ...brief(s1) })

    check('Q15 (준비) 글자 판', await openPick(), brief(await ui(page)))
    const t0 = (await spotOf(page, fx.hash, 'A'))?.t ?? 0
    await sleep(20)
    const st = await stays(page, () => page.keyboard.press('KeyA'))
    const a2 = await spotOf(page, fx.hash, 'A')
    const s2 = await ui(page)
    check('Q15 글자 판의 있는 글자 A = 이동하지 않고 지금 화면을 저장 + 글자 판 닫힘', st.ok && sameSpot(a2, want) && a2.t > t0 && !s2.pick && s2.panel, { a2, want, cam: st.ok, ...brief(s2) })

    check('Q15 (준비) 글자 판', await openPick(), brief(await ui(page)))
    const frozen = await rawSpots(page)
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.pick, 2500)
    await sleep(300)
    const s3 = await ui(page)
    check('Q15 글자 판의 Esc = 글자 판만 닫힘(위치 판 유지, 저장 그대로)', !s3.pick && s3.panel && (await rawSpots(page)) === frozen, brief(s3))
    await page.keyboard.press('Escape')
    check('Q15 한 번 더 Esc = 이동 모드 끝', !!(await waitUi(page, moveOff, 2500)), brief(await ui(page)))

    // 자동 반복(repeat) 무시. 판의 키 처리보다 먼저 듣게 판을 열기 전에 기록기를 닮
    await openSeeded(page, fx, spots)
    await page.evaluate(() => {
      window.__f11rep = []
      window.addEventListener('keydown', (e) => window.__f11rep.push(`${e.code}:${e.repeat}`), true)
    })
    check('Q15 (준비) 판 열림', await openPanel(page))
    await page.keyboard.down('ArrowRight')
    const r1 = await arrives(page, spots.A)
    await page.keyboard.down('ArrowRight') // 누른 채 다시 down = repeat
    await sleep(700)
    await settleCam(page)
    const c = await centerNow(page)
    await page.keyboard.up('ArrowRight')
    const rep = await page.evaluate(() => window.__f11rep)
    check('Q15 (대조) 두 번째 keydown은 repeat=true', rep.includes('ArrowRight:true'), rep)
    check('Q15 화살표 자동 반복은 무시(A에 머묾, G로 안 감)', r1.ok && sameSpot(c, spots.A), { r1, now: c })

    await page.keyboard.down('KeyH')
    const h = (await waitFor(() => spotOf(page, fx.hash, 'H'), 3000)) || null
    await wheelAway(page)
    const away = await centerNow(page)
    const st2 = await stays(page, () => page.keyboard.down('KeyH'))
    await page.keyboard.up('KeyH')
    check('Q15 글자 자동 반복은 무시(방금 등록한 H로 이동하지 않음)', !!h && farSpot(away, h) && st2.ok, { h, away, cam: st2 })
    await page.keyboard.press('KeyH')
    const rh = await arrives(page, h ?? away)
    check('Q15 (대조) 떼고 다시 누르면 H로 이동', rh.ok, rh)
  })

  await step('Q16(이동 모드 숫자): n번째 카드가 화면 가운데로 · 배율 그대로 · 안 고름 · 모드 유지', async () => {
    const fx = await mkFix('f11-digit') // 폴더 3장 = 모아 보기 목록 1~3(만든 순)
    const page = await open()
    await goTo(page, fx, '30,10,0.9')
    check('Q16 (준비) 이동 모드', await openPanel(page))
    for (const n of [2, 3, 1]) {
      const id = fx.folders[n - 1]
      const k0 = await settleCam(page)
      await page.keyboard.press(`Digit${n}`)
      await sleep(300)
      const k1 = await settleCam(page)
      check(`Q16 ${n} = 목록 ${n}번째 카드가 화면 가운데로 + 배율 그대로`, (await centered(page, id)) && near(k1.s, k0.s, 0.001), { k0, k1, rect: await rectOf(page.locator(item(id))) })
      check(`Q16 ${n}: 카드를 안 고름 + 이동 모드 유지`, !(await selectedIds(page)).length && moveOn(await ui(page)), { sel: await selectedIds(page), ...brief(await ui(page)) })
    }
    await look(page, 'q16-digit')
    const none = await stays(page, () => page.keyboard.press('Digit9'))
    check('Q16 9(카드보다 큰 번호) = 카메라 그대로 + 모드 유지', none.ok && moveOn(await ui(page)), { ...none, ...brief(await ui(page)) })
    await press(page, '[data-spot-add]')
    check('Q16 (준비) 글자 고르기 화면', !!(await waitUi(page, (v) => v.pick, 2500)), brief(await ui(page)))
    const inPick = await stays(page, () => page.keyboard.press('Digit2'))
    check('Q16 글자 고르기 화면의 숫자 = 아무 일 없음(카메라·글자 화면·모드 그대로)', inPick.ok && (await ui(page)).pick && moveOn(await ui(page)), { ...inPick, ...brief(await ui(page)) })
    check('Q16 숫자로는 저장 안 됨', (await rawSpots(page)) === null, await rawSpots(page))
  })

  await step('Q17(간이 Alt+화살표): 0.2초 넘게 누른 뒤 = 가까운 카드 고름, 빠르게 = 안 고름', async () => {
    const fx = await mkFix('f11-altarrow', { term: true })
    const { uid, id } = fx.term
    const page = await open()
    await goTo(page, fx, '0,0,1') // 뒤로 갈 기록이 있게(주소가 같으면 기록이 안 늘어남)
    await goTo(page, fx, '30,10,1')
    check('Q17 (준비) 첫 카드 선택', await selectCard(page, fx.folders[0]), await selectedIds(page))
    const st = await stays(page, () => altKey(page, 'ArrowRight'))
    check('Q17 Alt 0.25초 뒤 → = 오른쪽 카드(둘째) 고름', (await selectedIds(page)).join() === String(fx.folders[1]), { sel: await selectedIds(page), want: fx.folders[1] })
    check('Q17 화면 안의 카드라 카메라 그대로(배율 그대로) + 이동 모드·판 없음', st.ok && noMode(await ui(page)), { ...st, ...brief(await ui(page)) })

    // 같은 Alt 누름에서 이어 누르기
    await page.keyboard.down('Alt')
    await sleep(250)
    await page.keyboard.press('ArrowRight')
    await sleep(150)
    const first = await selectedIds(page)
    const simple = await ui(page)
    await sleep(900) // 0.8초가 지나도 이동 모드로 안 바뀜
    const later = await ui(page)
    await page.keyboard.press('ArrowLeft')
    await sleep(150)
    const second = await selectedIds(page)
    await page.keyboard.up('Alt')
    await sleep(300)
    check('Q17 Alt를 누른 채 → ← = 셋째 -> 둘째(같은 누름에서 이어서 받음)', first.join() === String(fx.folders[2]) && second.join() === String(fx.folders[1]), { first, second })
    check('Q17 화살표로 고른 뒤 그 누름 = 간이 이동 모드([data-cam-pill] + [data-cam-alt], 판 없음)', simple.cam && simple.camAlt && !simple.panel, brief(simple))
    check('Q17 1초 넘게 눌러도 이동 모드로 안 바뀜(판·게이지 없음)', later.camAlt && !later.panel && !later.gauge, brief(later))
    check('Q17 Alt를 떼면 사라짐', noMode(await ui(page)), brief(await ui(page)))

    // 화살표를 누르고 있기(자동 반복) = 한 번만
    check('Q17 (준비) 첫 카드 선택', await selectCard(page, fx.folders[0]), await selectedIds(page))
    await page.keyboard.down('Alt')
    await sleep(250)
    await page.keyboard.down('ArrowRight')
    await sleep(150)
    await page.keyboard.down('ArrowRight') // 누른 채 다시 down = repeat
    await sleep(300)
    const rep = await selectedIds(page)
    await page.keyboard.up('ArrowRight')
    await page.keyboard.up('Alt')
    await sleep(300)
    check('Q17 화살표 자동 반복 = 한 번만 고름(둘째에 머묾)', rep.join() === String(fx.folders[1]), { sel: rep, want: fx.folders[1] })
    await altKey(page, 'ArrowRight')
    await sleep(100)
    await altKey(page, 'ArrowLeft')
    await sleep(600)
    check('Q17 Alt+화살표를 연달아 해도 Alt 두 번으로 안 셈(이동 모드 없음)', noMode(await ui(page)), brief(await ui(page)))

    // 빠른 Alt+화살표 = 탁자가 안 받음. 터미널·입력칸 밖이면 브라우저 뒤로·앞으로 가기를 막음
    check('Q17 (준비) 둘째 카드 선택', await selectCard(page, fx.folders[1]), await selectedIds(page))
    await watchPrevent(page)
    const url0 = page.url()
    const fast = await stays(page, async () => {
      await page.keyboard.press('Alt+ArrowLeft')
      await sleep(400)
      await page.keyboard.press('Alt+ArrowRight')
    })
    const codes = await preventedCodes(page)
    check('Q17 빠른 Alt+←·→ = 안 고름(고른 카드 그대로) + 카메라 그대로 + 모드 없음', (await selectedIds(page)).join() === String(fx.folders[1]) && fast.ok && noMode(await ui(page)), { sel: await selectedIds(page), ...fast, ...brief(await ui(page)) })
    check('Q17 빠른 Alt+←·→(터미널 밖) = URL 그대로 + 브라우저 기본 동작을 막음(preventDefault)', page.url() === url0 && codes.includes('ArrowLeft') && codes.includes('ArrowRight'), { url0, now: page.url(), prevented: codes })

    // 입력칸에서도 뒤로·앞으로 가기가 안 됨
    await addInput(page)
    await watchPrevent(page)
    const url1 = page.url()
    await page.keyboard.press('Alt+ArrowLeft')
    await sleep(400)
    const inCodes = await preventedCodes(page)
    check('Q17 빠른 Alt+←(입력칸 안) = URL 그대로 + 막음 + 고른 카드 그대로', page.url() === url1 && inCodes.includes('ArrowLeft') && (await selectedIds(page)).join() === String(fx.folders[1]), { url1, now: page.url(), prevented: inCodes, sel: await selectedIds(page) })

    // 터미널 안
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q17')
    check('Q17 (준비) raw 모드', await startRaw(page, uid))
    for (const [key, want] of [['Alt+ArrowLeft', '1b 5b 31 3b 33 44'], ['Alt+ArrowRight', '1b 5b 31 3b 33 43']]) {
      const got = await bytes(page, uid, () => page.keyboard.press(key), 6)
      check(`Q17 터미널 안 빠른 ${key} = 터미널이 바이트를 받음(${want}) + 고른 카드·포커스·주소 그대로`, got === want && (await selectedIds(page)).join() === String(id) && (await focusedUid(page)) === uid && new URL(page.url()).pathname === `/b/${fx.hash}`, { got, sel: await selectedIds(page), focused: await focusedUid(page), url: page.url() })
    }
    const held = await bytes(page, uid, () => altKey(page, 'ArrowUp'), 0)
    const picked = await selectedIds(page)
    check('Q17 터미널 안에서도 Alt 0.25초 뒤 ↑ = 위쪽 폴더 카드 고름 + 터미널에 안 감', held === '' && picked.length === 1 && fx.folders.includes(picked[0]), { got: held, sel: picked })
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'Q17 정리')
    await stopRaw(page, uid)
  }, 180_000)

  await step('Q18(간이 이동 모드): Alt 누른 채 끌기 = 알약·테두리, 판 없음, 마우스를 쓴 뒤 화살표 = 고름', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    const bg = await bgPoint(page)
    const k0 = await settleCam(page)
    await page.keyboard.down('Alt')
    await page.mouse.move(bg.x, bg.y)
    await page.mouse.down()
    await moveSteps(page, bg, { x: bg.x - 80, y: bg.y - 40 }, 8, 20)
    const during = await ui(page)
    await look(page, 'q18-alt-drag')
    await sleep(180)
    await page.mouse.up()
    await sleep(900)
    const held = await ui(page)
    await page.keyboard.up('Alt')
    await sleep(500)
    check('Q18 Alt 누른 채 끌기 = [data-cam-pill] + [data-cam-frame][data-cam-alt], [data-spot-panel] 없음', during.cam && during.camFrame && during.camAlt && !during.panel, brief(during))
    check('Q18 1초 넘게 눌러도(마우스를 쓴 누름) 판·게이지 없음', held.camAlt && !held.panel && !held.gauge, brief(held))
    check('Q18 끌기 = 화면 이동, 떼면 끝(알약·테두리 없음)', !sameCam(k0, await settleCam(page)) && noMode(await ui(page)), { k0, now: await camOf(page), ...brief(await ui(page)) })

    // 마우스를 쓴 뒤면 0.2초 전이라도 화살표를 받음
    await goTo(page, fx)
    check('Q18 (준비) 첫 카드 선택', await selectCard(page, fx.folders[0]), await selectedIds(page))
    const p = await bgPoint(page)
    await page.mouse.move(p.x, p.y)
    const t0 = Date.now()
    await page.keyboard.down('Alt')
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.press('ArrowRight')
    const took = Date.now() - t0
    await sleep(300)
    const s = await ui(page)
    await page.keyboard.up('Alt')
    check('Q18 Alt + 마우스 누름 -> 바로 → = 오른쪽 카드(둘째) 고름, 판 없음', (await selectedIds(page)).join() === String(fx.folders[1]) && !s.panel, { took, sel: await selectedIds(page), ...brief(s) })
    if (took >= 200) info(`Q18: Alt 누름부터 →까지 ${took}ms(0.2초를 넘어 "마우스를 쓴 뒤" 경로만 본 것은 아님)`)
  })

  // 12-09 신고: A 터미널에서 Alt+화살표로 B를 고른 뒤 다른 탭에 갔다 오면 브라우저가 A에 포커스를 되돌려 카메라가 A로 튐 -> 고르면 입력도 옮김(PC)
  await step('Q20(입력도 옮김): 터미널에서 Alt+→ = 옆 터미널로 입력도, 다른 탭 갔다 와도 그대로, 터미널 아닌 카드 = 입력 풂', async () => {
    const fx = await mkFix('f11-input', { term: true })
    const B = await mkTerm(fx.hash, [688, 432, 560, 320])
    const page = await open()
    await goTo(page, fx, '30,10,1')
    await page.waitForSelector(`${item(B.id)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$/.test((await termText(page, B.uid)) ?? ''), 12000)
    await clickTerm(page, fx, 'Q20')
    await altKey(page, 'ArrowRight')
    await sleep(600)
    const k1 = await settleCam(page)
    check('Q20 Alt+→ = B 터미널을 고르고 입력도 B로', (await selectedIds(page)).join() === String(B.id) && (await focusedUid(page)) === B.uid, { sel: await selectedIds(page), focused: await focusedUid(page) })
    // 다른 탭으로 갔다 돌아옴
    const other = await page.context().newPage()
    await other.bringToFront()
    await sleep(400)
    await page.bringToFront()
    await sleep(800)
    await other.close()
    check('Q20 다른 탭 갔다 와도 B 그대로(고른 카드·입력·카메라)', (await selectedIds(page)).join() === String(B.id) && (await focusedUid(page)) === B.uid && sameCam(k1, await settleCam(page)), { sel: await selectedIds(page), focused: await focusedUid(page), k1, now: await camOf(page) })
    await altKey(page, 'ArrowUp')
    await sleep(600)
    const s = await selectedIds(page)
    check('Q20 Alt+↑ = 위 폴더 카드, 터미널 입력은 풂(B로 글자가 안 감)', s.length === 1 && fx.folders.includes(Number(s[0])) && (await focusedUid(page)) === null, { sel: s, focused: await focusedUid(page) })
  })
}

// ===== 단계: 폰 =====
const PCAM = '0,0,0.5'
const onScreen = (page, sel) =>
  page.evaluate(
    (sel) =>
      [...document.querySelectorAll(sel)]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => !r.width || r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
        .map((r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) })),
    sel,
  )
// 폰 등록: [+ 등록] -> 글자
async function pickLetter(page, L) {
  await press(page, '[data-spot-add]')
  if (!(await waitUi(page, (v) => v.pick, 2500))) return false
  await press(page, `[data-spot-letter="${L}"]`)
  return !!(await waitUi(page, (v) => !v.pick, 2500))
}

async function gQM() {
  await step('QM1(폰 단추): [이동] 탭 = 알약·테두리·판, Shift 표시 없음, 알약 X = 끝', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    const btn = page.locator(MOVE)
    check('QM1 알약에 [data-cam-toggle] 보임 + [data-spot-btn] 없음', (await btn.isVisible()) && !(await ui(page)).spotBtn)
    const face = await btn.evaluate((e) => {
      const pill = e.parentElement.getBoundingClientRect()
      return { text: e.innerText.trim(), label: e.getAttribute('aria-label'), svg: !!e.querySelector('svg'), left: pill.left, right: pill.right }
    })
    check('QM1 아이콘 + aria-label "이동 모드"', face.svg && face.label === '이동 모드', face)
    info(`QM1: 폰 폭에서 알약 끝 단추의 보이는 글자 = "${face.text}"`)
    check('QM1 알약이 화면 폭 안', face.left >= -0.5 && face.right <= PHONE.w + 0.5, face)
    await press(page, MOVE)
    await waitUi(page, moveOn, 2500)
    await sleep(300)
    const s = await ui(page)
    check('QM1 탭 = 이동 모드(알약·테두리·판)', moveOn(s), brief(s))
    check('QM1 [data-spot-shift]는 안 보임', !s.shiftSeen, brief(s))
    const pill = await rectOf(page.locator('[data-cam-pill]'))
    check('QM1 켜진 알약도 화면 폭 안', pill.x >= -0.5 && pill.x + pill.w <= PHONE.w + 0.5, pill)
    const r = await rectOf(page.locator('[data-spot-panel]'))
    check('QM1 판이 화면 안', r.x >= -0.5 && r.x + r.w <= PHONE.w + 0.5 && r.y >= -0.5 && r.y + r.h <= PHONE.h + 0.5, r)
    info(`QM1: 판 좌우 여백 ${Math.round(r.x)} / ${Math.round(PHONE.w - r.x - r.w)}px, 높이 ${Math.round(r.h)}px`)
    const off = await onScreen(page, '[data-spot-close],[data-spot-map],[data-spot-fit],[data-spot-add]')
    check('QM1 ×·지도·[전체]·[+ 등록]이 화면 안', !off.length, off)
    await look(page, 'qm1-panel')
    await press(page, MOVE)
    await waitUi(page, moveOff, 2500)
    check('QM1 알약 [이동 모드 X] 탭 = 끝', noMode(await ui(page)), brief(await ui(page)))
  })

  await step('QM2(폰 등록): [+ 등록] -> 글자 판 -> 글자', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('QM2 (준비) 판 열림', await openPanel(page))
    await press(page, '[data-spot-add]')
    check('QM2 [+ 등록] = 글자 판 [data-spot-pick]', !!(await waitUi(page, (v) => v.pick, 2500)), brief(await ui(page)))
    const letters = await page.evaluate(() => [...document.querySelectorAll('[data-spot-pick] [data-spot-letter]')].map((e) => e.getAttribute('data-spot-letter') + (e.hasAttribute('data-used') ? '*' : '')))
    check('QM2 글자 A~Z 26개, 처음엔 data-used 없음', letters.join('') === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', letters.join(''))
    const off = await onScreen(page, '[data-spot-letter],[data-spot-pick-cancel]')
    check('QM2 글자·닫기가 모두 화면 안', !off.length, off.slice(0, 4))
    await look(page, 'qm2-pick')

    const want = await centerNow(page)
    await noticeGone(page)
    await press(page, '[data-spot-letter="A"]')
    const a = (await waitFor(() => spotOf(page, fx.hash, 'A'), 3000)) || null
    const n = await waitNotice(page, msgSaved('A'), 1500)
    await sleep(300)
    const s = await ui(page)
    check('QM2 글자 A = 지금 화면 저장', sameSpot(a, want), { a, want })
    check(`QM2 알림 "${msgSaved('A')}"`, n.ok, n.seen)
    check('QM2 글자 판 닫힘 + 위치 판 유지 + 칩 A', !s.pick && s.panel && s.chips.join() === 'A', brief(s))

    await pan(page, -90, -60)
    const want2 = await centerNow(page)
    check('QM2 (준비) 다른 화면(판 유지)', farSpot(want2, a) && (await ui(page)).panel, { want2, a })
    await press(page, '[data-spot-add]')
    await waitUi(page, (v) => v.pick, 2500)
    const used = await page.evaluate(() => [...document.querySelectorAll('[data-spot-letter][data-used]')].map((e) => e.getAttribute('data-spot-letter')))
    check('QM2 등록된 글자만 data-used', used.join() === 'A', used)
    await noticeGone(page)
    await press(page, '[data-spot-letter="A"]')
    await waitFor(async () => ((await spotOf(page, fx.hash, 'A'))?.t ?? 0) > a.t, 3000)
    const a2 = await spotOf(page, fx.hash, 'A')
    const n2 = await waitNotice(page, msgOver('A'), 1500)
    check('QM2 쓴 글자를 다시 고르면 덮어씀', sameSpot(a2, want2) && a2.t > a.t, { a, a2, want2 })
    check(`QM2 알림 "${msgOver('A')}"`, n2.ok, n2.seen)

    const frozen = await rawSpots(page)
    await press(page, '[data-spot-add]')
    await waitUi(page, (v) => v.pick, 2500)
    await press(page, '[data-spot-pick-cancel]')
    await waitUi(page, (v) => !v.pick, 2500)
    check('QM2 글자 판 닫기 = 판 유지 + 저장 그대로', !(await ui(page)).pick && (await ui(page)).panel && (await rawSpots(page)) === frozen, brief(await ui(page)))
    check('QM2 둘째 글자도 등록', (await pickLetter(page, 'K')) && (await lettersOf(page, fx.hash)).join() === 'A,K', await readSpots(page))
  })

  await step('QM3(폰 이동·닫기): 칩 = 이동·판 유지, 끌기·바탕 탭 = 유지, 판 × = 이동 모드 끝', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    const spots = { A: at(300, 300, 0.7), B: at(2000, 900, 1) }
    await openSeeded(page, fx, spots, PCAM)
    check('QM3 (준비) 판 열림', await openPanel(page))
    await noticeGone(page)
    await pressChip(page, 'A')
    const ra = await arrives(page, spots.A)
    const n = await waitNotice(page, msgGo('A'), 1500)
    check('QM3 칩 A 탭 = 이동 + 알림 + 판 유지', ra.ok && n.ok && (await ui(page)).panel, { ...ra, notice: n.seen, ...brief(await ui(page)) })
    await press(page, '[data-spot-box="B"]')
    const rb = await arrives(page, spots.B)
    check('QM3 지도 상자 B 탭 = 이동 + 판 유지', rb.ok && (await ui(page)).panel, { ...rb, ...brief(await ui(page)) })

    const c0 = await settleCam(page)
    const c1 = await pan(page, -90, -70)
    check('QM3 바탕 한 손가락 끌기 = 카메라 움직임 + 판 유지', !sameCam(c0, c1) && (await ui(page)).panel, { c0, c1, ...brief(await ui(page)) })

    const bg = await bgPoint(page)
    await page.touchscreen.tap(bg.x, bg.y)
    await sleep(700)
    check('QM3 바탕 탭 = 안 닫힘', moveOn(await ui(page)), brief(await ui(page)))

    await noticeGone(page)
    await press(page, '[data-spot-del="A"]')
    const nd = await waitNotice(page, msgDeleted('A'), 1500)
    check('QM3 칩 × = 지움 + 알림 + 판 유지', nd.ok && (await lettersOf(page, fx.hash)).join() === 'B' && (await ui(page)).panel, { notice: nd.seen, spots: await readSpots(page), ...brief(await ui(page)) })
    await press(page, '[data-spot-close]')
    check('QM3 × = 이동 모드 끝(알약·테두리·판 없음)', !!(await waitUi(page, moveOff, 2500)), brief(await ui(page)))
  })

  await step('QM4(폰 미니맵 없음)', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    const seenMini = () =>
      page.evaluate(() => {
        const e = document.querySelector('[data-minimap]')
        return e ? { inDom: true, shown: e.getClientRects().length > 0 } : null
      })
    const from = await bgPoint(page)
    const f = await finger(page)
    await f.down(from)
    for (let i = 1; i <= 10; i++) {
      await f.move({ x: from.x - 9 * i, y: from.y - 6 * i })
      await sleep(25)
    }
    const during = await seenMini()
    await sleep(120)
    await f.up()
    await sleep(300)
    const after = await seenMini()
    // 판정 = 화면에 안 보임(폰은 예전처럼 CSS로 숨김). DOM에 남는지는 기록만
    check('QM4 끄는 동안·뗀 직후 미니맵이 안 보임', !during?.shown && !after?.shown, { during, after })
    if (during || after) info('QM4: 폰에서 [data-minimap]이 DOM에는 있고 숨겨짐(약속표의 "보일 때만 DOM"은 PC 폭에서만 성립)')
  })
}

// ===== 실행 =====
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
  const first = await env.makeUser('f11chk-a')
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await first.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: LIMIT })
  accounts.a = { key: 'a', name: 'f11chk-a', api: first, uid: first.uid, state: await loginState('f11chk-a') }
  env.instKey = await env.startWorker(first)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  mkdirSync(FXDIR(), { recursive: true })
  writeFileSync(join(FXDIR(), 'raw.py'), RAW_PY)
  devFolder = await mkNode(first, 'FOLDER', 'f11-dev', { dev: MAIN })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await T.browser.newContext({ viewport: VIEW, storageState: accounts.a.state })
  const wp = await warm.newPage()
  for (const path of ['/', '/devices', '/']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()

  setGroup('setup')
  {
    // 판정이 기대는 화면 읽기가 맞는지
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    const k = await camOf(page)
    check('(준비) 화면 가운데 읽기 = cam 0,0,1에서 (640,400)', near((await centerNow(page)).x, 640, 1) && near((await centerNow(page)).y, 400, 1), { cam: k, center: await centerNow(page) })
    await closeAll()
  }

  for (const [g, label, run] of [['Q', '이동 모드·위치 판 PC', gQ], ['QM', '이동 모드·위치 판 폰', gQM]]) {
    setGroup(g)
    console.log(`\n=== ${g} (${label}) ===`)
    try {
      await run()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
    }
    await closeAll()
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  // 콘솔 오류는 어느 묶음이든(setup·Q·QM) 전부 봄
  const bad = unexpectedErrors()
  for (const e of bad) console.log(`    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`)
  check('콘솔 오류 없음(로그인 전 401 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 200)} ${e.url}`).join(''))
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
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
console.log('\n묶음 | 항목 | 통과 | 실패')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${num(r, 'PASS')} | ${num(r, 'FAIL')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${num(results, 'PASS')} · 실패 ${fails.length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 700) : ''}`)
for (const n of notes) console.log(`  NOTE [${n.group}] ${n.text}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT}/`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
