// F14 시험: 간이 이동 단추 = 알약 [이동] 단추 길게 누르기·끌어 놓기 -> 십자키(간이 이동 모드). 묶음 P(PC 1280x800 마우스) / 묶음 T(폰 390x844 터치)
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f13 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f14-quick.mjs   환경변수: QUICK_STEPS=P3,T2(그 단계만, T = 폰 묶음 전체) KEEP=1 SHOTS=1(눈으로 볼 사진 out/f14/look-*.png) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀)
// 판정은 앱 상수를 읽지 않고 화면(data-* 속성·카메라·getBoundingClientRect)·localStorage(nexus.user.desk.quickPad)·터미널이 받은 바이트로만 한다. 십자키 좌표 기준 = [data-desk-tools]의 부모
// 헤드리스로 못 보는 것: 진짜 손가락 느낌, OS·브라우저의 길게 누름 메뉴(contextmenu), 진짜 가상 키보드(대신 focusedUid = null로 봄)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { altTwice } from './lib.mjs'
import { ERR, FIVE, T, camOf, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { A, accounts, getCard, headPoint, mkCard, newBoard, patchCard, rectOf } from './f5-lib.mjs'
import { PHONE, RAW_PY, finger, focusedUid, rawBytes, startRaw, stopRaw, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f14')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 사진만 지움

// QUICK_STEPS=P3,T2 = 이름이 그 번호로 시작하는 단계만 실행
const WANT = (process.env.QUICK_STEPS ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14
const KEYQ = 'nexus.user.desk.quickPad' // 약속: 십자키 자리 저장 곳 { fx, fy }
const MOVE = '[data-cam-toggle]' // 평소 알약 끝 단추 [이동]
const REAL = '[data-quick-pad]:not([data-quick-ghost])' // 켜진 십자키
const GHOST = '[data-quick-pad][data-quick-ghost]' // 끄는 중·준비됨의 흐린 미리보기

// ===== 결과 =====
const results = []
const notes = []
let GROUP = 'P'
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
  const dev = phone ? { viewport: { width: PHONE.w, height: PHONE.h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: VIEW }
  const ctx = await T.browser.newContext({ ...dev, locale: 'ko-KR', storageState: accounts.a.state }) // 새 창마다 localStorage는 빈 것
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
  if (WANT.length && !WANT.some((k) => name.startsWith(`${k}(`) || (k.length === 1 && name.startsWith(k)))) return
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
const FXDIR = () => join(T.env.fx, 'f14')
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
    const hash = (await A().must('POST', '/boards', { name: 'f14-runner' })).hash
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

// 탁자 ① 폴더 카드 3장(가로로 나란히, + 필요하면 터미널 1장: 첫 폴더 아래)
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
const plainFix = async () => (PLAIN ??= await mkFix('f14-plain'))
let TERMFIX = null
const termFix = async () => (TERMFIX ??= await mkFix('f14-term', { term: true }))

// 탁자 ② 십자형 폴더 카드 5장(M 가운데, U 위, D 아래, L 왼쪽, R 오른쪽; cam 0,0,1이면 화면 안) + 화면 밖 오른쪽 FAR
const CROSS = { M: [520, 260], U: [520, 60], D: [520, 460], L: [240, 260], R: [800, 260] }
const FAR_AT = [1400, 260]
let CROSSFIX = null
async function crossFix() {
  if (CROSSFIX) return CROSSFIX
  const hash = await newBoard('f14-cross')
  const c = {}
  for (const [k, [x, y]] of Object.entries(CROSS)) c[k] = (await mkCard(hash, x, y, 240, 160)).id
  const far = (await mkCard(hash, FAR_AT[0], FAR_AT[1], 240, 160)).id
  return (CROSSFIX = { hash, c, far, folders: Object.values(c), ids: Object.values(c) })
}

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
const UI_JS = ([REAL, GHOST]) => {
  const q = (s) => document.querySelector(s)
  const g = q('[data-hold-gauge]')
  const a = document.activeElement
  return {
    gauge: g?.getAttribute('data-hold-gauge') ?? null,
    panel: !!q('[data-spot-panel]'),
    sel: !!q('[data-sel-pill]'),
    cam: !!q('[data-cam-pill]'),
    camFrame: !!q('[data-cam-frame]'),
    camAlt: !!q('[data-cam-alt]'),
    toggle: !!q('[data-cam-toggle]'),
    qFrame: !!q('[data-cam-frame][data-cam-quick]'),
    qPill: !!q('[data-quick-pill]'),
    qEnd: !!q('[data-quick-end]'),
    qPad: !!q(REAL),
    qGhost: !!q(GHOST),
    qGrip: !!q(`${REAL} [data-quick-grip]`),
    qDirs: [...document.querySelectorAll(`${REAL} [data-quick-dir]`)].map((e) => e.getAttribute('data-quick-dir')).sort().join(''),
    qHint: (q('[data-quick-hint]')?.innerText ?? '').replace(/\s+/g, ' ').trim(),
    active: !a || a === document.body ? 'body' : a.id || a.closest('[data-term-uid]')?.getAttribute('data-term-uid') || a.tagName,
  }
}
const ui = (page) => page.evaluate(UI_JS, [REAL, GHOST])
const brief = (s) => {
  const o = {}
  for (const [k, v] of Object.entries(s)) if (v !== null && v !== false && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = v
  return o
}
const waitUi = (page, pred, ms = 3000) => waitFor(async () => pred(await ui(page)), ms, 80)
// 평소 = 알약 [이동] 단추 + 모드·십자키·테두리 아무것도 없음
const normal = (s) => s.toggle && !s.panel && !s.sel && !s.cam && !s.camFrame && !s.qPill && !s.qPad && !s.qGhost && !s.qFrame && !s.gauge
// 이동 모드 = 알약·테두리·위치 판 + 십자키·파란 알약 없음
const moveOn = (s) => s.cam && s.camFrame && s.panel && !s.qPill && !s.qPad && !s.qGhost && !s.qFrame
// 간이 이동 모드 = 십자키(화살표 4 + 손잡이)·파란 알약(끝내기)·파란 테두리, 위치 판·이동 모드 알약 없음
const quickOn = (s) => s.qPad && !s.qGhost && s.qDirs === 'dlru' && s.qGrip && s.qPill && s.qEnd && s.qFrame && s.camFrame && !s.panel && !s.cam
const selOn = (s) => s.sel && !s.qPill && !s.qPad && !s.qGhost && !s.qFrame && !s.panel && !s.cam

const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const sameCam = (a, b) => !!a && !!b && near(a.s, b.s, 0.002) && near(a.tx, b.tx, 1) && near(a.ty, b.ty, 1)
const ctr = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const inside = (r, h, tol = 1) => r.x >= h.x - tol && r.y >= h.y - tol && r.x + r.w <= h.x + h.w + tol && r.y + r.h <= h.y + h.h + tol

// 십자키 좌표 기준 = [data-desk-tools]의 부모(탁자 영역)
const deskRect = (page) =>
  page.evaluate(() => {
    const r = document.querySelector('[data-desk-tools]').parentElement.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
const rectIf = async (page, sel) => ((await page.locator(sel).count()) ? rectOf(page.locator(sel)) : null)
const padRect = (page) => rectIf(page, REAL)
const padCenter = async (page, sel = REAL) => {
  const r = await rectIf(page, sel)
  return r && ctr(r)
}
const btnAt = async (page) => ctr(await rectOf(page.locator(MOVE)))
// 십자키 가운데의 영역 안 비율
const ratioOf = async (page, c) => {
  const h = await deskRect(page)
  return { fx: (c.x - h.x) / h.w, fy: (c.y - h.y) / h.h }
}
const readQuick = (page) =>
  page.evaluate((k) => {
    const v = localStorage.getItem(k)
    if (v === null) return null
    try {
      return JSON.parse(v)
    } catch {
      return { __parseError: v.slice(0, 80) }
    }
  }, KEYQ)
const seedQuick = (page, v) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEYQ, v])
const isRatio = (v) => !!v && [v.fx, v.fy].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)

// ===== 카드 =====
const selectedIds = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-board-item]')]
      .filter((it) => {
        const d = [...it.children].find((e) => getComputedStyle(e).borderStyle === 'solid' && getComputedStyle(e).pointerEvents === 'none')
        return d && getComputedStyle(d).borderTopColor !== 'rgba(0, 0, 0, 0)'
      })
      .map((it) => Number(it.getAttribute('data-board-item'))),
  )
const selIs = async (page, ...ids) => (await selectedIds(page)).join() === ids.join()
const cardBox = (page, id) => rectOf(page.locator(item(id)))
const tapAt = (page, p) => (page.isTouch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y))
// 카드 머리 띠를 눌러 고름(PC 클릭 · 폰 탭)
async function pickCard(page, id) {
  await tapAt(page, await headPoint(page, id))
  await sleep(450)
  await settleCam(page)
  return selIs(page, id)
}
const press = (page, sel) => {
  const loc = page.locator(sel).first()
  return page.isTouch ? loc.tap({ timeout: 5000 }) : loc.click({ timeout: 5000 })
}
const pressDir = (page, d) => press(page, `${REAL} [data-quick-dir="${d}"]`)
// action 뒤에도 카메라가 그대로인지
async function stays(page, action, wait = 600) {
  const a = await settleCam(page)
  await action()
  await sleep(wait)
  const b = await settleCam(page)
  return { ok: sameCam(a, b), before: a, after: b }
}

// ===== 누르기: PC 마우스 / 폰 손가락(CDP 터치) =====
async function pointer(page) {
  if (page.isTouch) {
    page.__fg ??= await finger(page)
    const f = page.__fg
    return { down: (p) => f.down(p), move: (p) => f.move(p), up: () => f.up() }
  }
  return {
    down: async (p) => {
      await page.mouse.move(p.x, p.y)
      await page.mouse.down()
    },
    move: (p) => page.mouse.move(p.x, p.y),
    up: () => page.mouse.up(),
  }
}
async function along(ptr, from, to, steps = 8, pause = 16) {
  for (let i = 1; i <= steps; i++) {
    await ptr.move({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
    await sleep(pause)
  }
}
// at에서 ms 동안 누르고(jitter px 흔들림) 뗌. probes(ms)마다 화면·흐린 십자키 자리를 찍음
async function holdAt(page, at, ms, { jitter = 0, probes = [] } = {}) {
  const ptr = await pointer(page)
  await ptr.down(at)
  const t0 = Date.now()
  if (jitter) {
    await ptr.move({ x: at.x + jitter / 2, y: at.y })
    await sleep(30)
    await ptr.move({ x: at.x + jitter, y: at.y })
  }
  const snaps = []
  for (const p of probes) {
    await sleepTo(t0 + p)
    snaps.push({ ui: await ui(page), ghost: await padCenter(page, GHOST) })
  }
  await sleepTo(t0 + ms)
  await ptr.up()
  return snaps
}
// [이동] 단추를 길게(0.6초) 가만히 눌러 간이 켜기
async function enterQuick(page, ms = 600) {
  await holdAt(page, await btnAt(page), ms)
  return !!(await waitUi(page, quickOn, 2500))
}
// [이동] 단추를 누른 채 30px 끌고(0.4초 전) -> to까지 끌음. 뗄 때까지 ptr를 돌려줌
async function dragFromButton(page, to) {
  const ptr = await pointer(page)
  const from = await btnAt(page)
  const t0 = Date.now()
  await ptr.down(from)
  const p1 = { x: from.x, y: from.y - 30 }
  await along(ptr, from, p1, 5, 12)
  await sleep(80)
  const c1 = await padCenter(page, GHOST)
  const took = Date.now() - t0
  await along(ptr, p1, to, 12, 16)
  await sleep(120)
  const c2 = await padCenter(page, GHOST)
  return { ptr, from, p1, to, c1, c2, took }
}
// 한 점에서 (dx, dy)만큼 끌고 멈춘 뒤 뗌(관성 없음). 반환 = 끝난 카메라
async function dragBy(page, from, dx, dy, { steps = 10, pause = 15, hold = 180 } = {}) {
  const ptr = await pointer(page)
  await ptr.down(from)
  await along(ptr, from, { x: from.x + dx, y: from.y + dy }, steps, pause)
  await sleep(hold)
  await ptr.up()
  await sleep(350)
  return settleCam(page)
}
async function holdKeys(page, keys, upAt, probes = []) {
  const t0 = Date.now()
  for (const k of keys) await page.keyboard.down(k)
  const snaps = []
  for (const p of probes) {
    await sleepTo(t0 + p)
    snaps.push(await ui(page))
  }
  await sleepTo(t0 + upAt)
  for (const k of [...keys].reverse()) await page.keyboard.up(k)
  return snaps
}
// 진단: 포인터·터치·contextmenu 사건을 시간순으로 모음(길게 누름이 취소되는지 볼 때)
const logEvents = (page) =>
  page.evaluate(() => {
    window.__pe = []
    const t0 = performance.now()
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'contextmenu', 'click', 'touchstart', 'touchend', 'touchcancel'])
      window.addEventListener(t, (e) => {
        const m = e.target instanceof Element ? e.target.closest('[data-quick-end],[data-cam-toggle],[data-quick-pill],[data-zoom-seg],[data-quick-pad]') : null
        const at = m ? [...m.attributes].find((a) => a.name.startsWith('data-'))?.name.slice(5) : (e.target?.tagName ?? '?')
        window.__pe.push(`${Math.round(performance.now() - t0)}:${t}${e.pointerType ? '(' + e.pointerType + ')' : ''}${e.defaultPrevented ? '*' : ''}@${at}`)
      }, true)
  })
const readEvents = (page) => page.evaluate(() => window.__pe.filter((x) => !/pointermove/.test(x)).join(' '))
const endByEsc = async (page) => {
  await page.keyboard.press('Escape')
  return !!(await waitUi(page, normal, 2500))
}

// ===== 터미널 =====
async function clickTerm(page, fx, label) {
  const r = await rectOf(page.locator(`${item(fx.term.id)} .xterm-screen`))
  await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2)
  await sleep(500)
  await settleCam(page)
  return check(`${label} (준비) 터미널 포커스`, (await focusedUid(page)) === fx.term.uid, { focused: await focusedUid(page) })
}
// action 뒤에 터미널(raw 모드)이 새로 받은 바이트. n = 기다릴 개수(0 = 안 와야 함)
async function bytes(page, uid, action, n) {
  const before = (await rawBytes(page, uid)).length
  await action()
  if (n) await waitFor(async () => (await rawBytes(page, uid)).length >= before + n, 4000)
  await sleep(n ? 250 : 800)
  return (await rawBytes(page, uid)).slice(before).join(' ')
}

// ===== 십자키 모양 읽기 =====
async function checkDefault(page, tag) {
  const pad = await rectOf(page.locator(REAL))
  const pill = await rectOf(page.locator('[data-quick-pill]'))
  const host = await deskRect(page)
  const gap = pill.y - (pad.y + pad.h)
  check(`${tag} 십자키 크기 약 134x134`, near(pad.w, 134, 6) && near(pad.h, 134, 6), pad)
  check(`${tag} 기본 자리: 십자키 가운데 x = 파란 알약 가운데(±6px)`, near(ctr(pad).x, ctr(pill).x, 6), { pad: ctr(pad), pill: ctr(pill) })
  check(`${tag} 십자키 아래 끝이 알약 위 끝보다 위 + 간격 0~40px`, gap >= -0.5 && gap <= 40, { gap, pad, pill })
  check(`${tag} 십자키 전체가 탁자 영역 안`, inside(pad, host), { pad, host })
  info(`${tag}: 기본 자리 십자키 ${fmt(pad)} · 알약 ${fmt(pill)} · 간격 ${Math.round(gap)}px`)
}
async function checkParts(page, tag) {
  const pad = await rectOf(page.locator(REAL))
  const c = ctr(pad)
  const p = {}
  for (const d of ['u', 'd', 'l', 'r']) p[d] = await rectOf(page.locator(`${REAL} [data-quick-dir="${d}"]`))
  const grip = ctr(await rectOf(page.locator(`${REAL} [data-quick-grip]`)))
  const cu = ctr(p.u), cd = ctr(p.d), cl = ctr(p.l), cr = ctr(p.r)
  check(
    `${tag} 화살표 4개가 가운데 손잡이의 위·아래·왼쪽·오른쪽(3x3 칸)`,
    near(cu.x, c.x, 4) && cu.y < c.y - 30 && near(cd.x, c.x, 4) && cd.y > c.y + 30 && near(cl.y, c.y, 4) && cl.x < c.x - 30 && near(cr.y, c.y, 4) && cr.x > c.x + 30 && near(grip.x, c.x, 4) && near(grip.y, c.y, 4),
    { c, cu, cd, cl, cr, grip },
  )
  check(`${tag} 화살표 단추 약 44x44`, ['u', 'd', 'l', 'r'].every((d) => near(p[d].w, 44, 5) && near(p[d].h, 44, 5)), p)
}

// ===== 단계: PC =====
async function gP() {
  await step('P1(짧게 누름): 단추 짧게 = 이동 모드(판 열림), 간이(십자키) 아님', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    const s0 = await ui(page)
    check('P1 처음: 평소 알약([이동] 단추) + 모드·십자키·테두리 없음', normal(s0), brief(s0))
    const cam0 = await settleCam(page)
    const at = await btnAt(page)
    for (const [label, hold, jitter] of [['클릭', 0, 0], ['0.25초 누름(0.4초 전에 뗌)', 250, 0], ['0.25초 누름 + 10px 흔들림(16px 안)', 250, 10]]) {
      if (hold) await holdAt(page, at, hold, { jitter })
      else await press(page, MOVE)
      await waitUi(page, moveOn, 2500)
      await sleep(400)
      const s = await ui(page)
      check(`P1 ${label} = 이동 모드(알약·테두리·판), 십자키·파란 알약·간이 테두리 없음`, moveOn(s), brief(s))
      if (!(await endByEsc(page))) await page.keyboard.press('Escape')
      await sleep(300)
    }
    check('P1 이동 모드를 켜고 꺼도 카메라 그대로 + 저장 안 됨', sameCam(await settleCam(page), cam0) && (await readQuick(page)) === null, { cam0, now: await camOf(page), saved: await readQuick(page) })
  })

  await step('P2(길게 누름): 0.6초 가만히 누름 -> 뗌 = 간이 켜짐 + 기본 자리 + 안내 3초 + 뗀 뒤 click이 이동 모드를 안 켬', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    check('P2 (준비) 저장된 자리 없음', (await readQuick(page)) === null)
    const cam0 = await settleCam(page)
    const at = await btnAt(page)
    const [mid] = await holdAt(page, at, 600, { probes: [520] })
    await waitUi(page, quickOn, 2500)
    const s = await ui(page)
    const g = mid.ghost
    check('P2 누르는 중(0.52초) = 흐린 십자키 미리보기(준비됨), 아직 간이 아님', mid.ui.qGhost && !mid.ui.qPad && !mid.ui.panel && !mid.ui.cam, brief(mid.ui))
    check('P2 뗌 = 간이 켜짐(십자키·파란 알약·테두리 data-cam-quick), 위치 판·이동 모드 알약 없음, 흐린 미리보기 없음', quickOn(s), brief(s))
    check('P2 켤 때 3초 안내 [data-quick-hint] 보임("간이 이동"으로 시작)', s.qHint.startsWith('간이 이동'), brief(s))
    await look(page, 'p2-default')
    const pad = await padCenter(page)
    check('P2 준비됨 미리보기 자리 = 뗀 뒤 십자키 자리(±3px)', !!g && !!pad && dist(g, pad) <= 3, { ghost: g, pad })
    await sleep(700)
    const s2 = await ui(page)
    check('P2 뗀 뒤 click이 이동 모드를 켜지 않음(0.7초 뒤에도 간이, 판·이동 알약 없음)', quickOn(s2), brief(s2))
    check('P2 길게 눌러 켠 것만으로 카메라 그대로', sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })
    await checkDefault(page, 'P2')
    await checkParts(page, 'P2')
    const pill = await page.locator('[data-quick-pill]').innerText()
    check('P2 파란 알약 = 배율 칸([- %  +]) + 끝내기 단추', pill.includes('%') && (await page.locator('[data-quick-pill] [data-quick-end]').count()) === 1, pill.replace(/\s+/g, ' '))
    info(`P2: 길게 눌러 켠 뒤 저장값 = ${fmt(await readQuick(page))}`)
    const gone = await waitFor(async () => !(await ui(page)).qHint, 5000, 150)
    check('P2 안내는 3초쯤 뒤 사라짐', !!gone && quickOn(await ui(page)), brief(await ui(page)))

    check('P2 (정리) Esc = 평소', await endByEsc(page), brief(await ui(page)))
    await sleep(300)
    await holdAt(page, at, 600, { jitter: 10 })
    const sj = await waitUi(page, quickOn, 2500)
    await sleep(500)
    const pj = await padCenter(page)
    check('P2 0.6초 + 10px 흔들림(16px 안) = 그래도 길게 누름: 간이 켜짐 + 같은 기본 자리(±3px)', !!sj && quickOn(await ui(page)) && !!pad && !!pj && dist(pad, pj) <= 3, { first: pad, again: pj, ...brief(await ui(page)) })
  })

  await step('P2c(켠 직후 누름): 마우스로 길게 눌러 켠 직후(약 60ms) 누른 화살표·끝내기가 바로 동작함(QF2)', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    check('P2c (준비) 고른 카드 없음', (await selectedIds(page)).length === 0, await selectedIds(page))
    await holdAt(page, await btnAt(page), 600)
    const rel = Date.now()
    await waitUi(page, quickOn, 2500)
    await pressDir(page, 'r')
    const at1 = Date.now() - rel
    await sleep(400)
    const first = await selectedIds(page)
    check(`P2c 켠 직후(뗀 뒤 ${at1}ms) 누른 첫 화살표가 동작함(고른 카드 1장)`, first.length === 1 && quickOn(await ui(page)), { first, ...brief(await ui(page)) })
    await sleep(600)
    await pressDir(page, 'l')
    await sleep(400)
    const second = await selectedIds(page)
    check('P2c 늦게 누른 둘째 화살표도 동작함(고른 카드가 바뀜)', second.length === 1 && second.join() !== first.join(), { first, second })

    // 끝내기 단추도 켠 직후 바로
    await goTo(page, fx, '30,20,0.9')
    await holdAt(page, await btnAt(page), 600)
    const rel2 = Date.now()
    await waitUi(page, quickOn, 2500)
    await press(page, '[data-quick-end]')
    const at2 = Date.now() - rel2
    check(`P2c 켠 직후(뗀 뒤 ${at2}ms) 누른 [data-quick-end]가 동작함 = 평소 알약`, !!(await waitUi(page, normal, 2500)), brief(await ui(page)))
  })

  await step('P3(끌며 놓기): 누른 채 0.4초 전 30px 끌기 -> 십자키가 포인터를 따라옴 -> 뗀 곳에 놓임 + 저장', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    const cam0 = await settleCam(page)
    const to = { x: 420, y: 300 }
    const d = await dragFromButton(page, to)
    if (d.took >= 400) info(`P3: 첫 30px 끌기까지 ${d.took}ms(0.4초를 넘어 "기다리지 않고" 판정은 못 본 것)`)
    check('P3 30px 끈 직후(0.4초 전) 흐린 십자키가 보이고 가로는 포인터를 따라옴(±4px, 아래 알약 띠라 세로는 위로 잘려도 됨)', !!d.c1 && near(d.c1.x, d.p1.x, 4) && d.c1.y <= d.p1.y + 4, { ghost: d.c1, pointer: d.p1, took: d.took })
    check('P3 끄는 동안(누른 채 도착) 흐린 십자키 가운데 = 포인터(±4px)', !!d.c2 && dist(d.c2, to) <= 4, { ghost: d.c2, pointer: to })
    await look(page, 'p3-dragging')
    await d.ptr.up()
    const on = await waitUi(page, quickOn, 2500)
    await sleep(400)
    const s = await ui(page)
    const pad = await padCenter(page)
    check('P3 뗌 = 간이 켜짐(진한 십자키, 흐린 미리보기 없음)', !!on && quickOn(s), brief(s))
    check('P3 십자키가 뗀 곳에 놓임(가운데 ±4px)', !!pad && dist(pad, to) <= 4, { pad, to })
    const saved = await waitFor(() => readQuick(page), 1500, 100)
    const want = pad ? await ratioOf(page, pad) : null
    check('P3 저장 = nexus.user.desk.quickPad { fx, fy } 0~1', isRatio(saved), saved)
    check('P3 저장한 fx·fy = 지금 십자키 가운데의 탁자 영역 안 비율(±0.01)', isRatio(saved) && !!want && near(saved.fx, want.fx, 0.01) && near(saved.fy, want.fy, 0.01), { saved, want })
    if (isRatio(saved) && Object.keys(saved).sort().join() !== 'fx,fy') info(`P3: 저장값에 fx·fy 말고 키가 더 있음 ${fmt(saved)}`)
    check('P3 끌어 놓기로 카메라 그대로', sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })
    await sleep(600)
    check('P3 끌어 놓은 뒤 click이 이동 모드를 켜지 않음(판·이동 알약 없음)', quickOn(await ui(page)), brief(await ui(page)))
  })

  await step('P4(화살표): 십자형 카드에서 4방향 = 고른 카드가 기대대로, 없는 방향은 그대로, 카메라 그대로', async () => {
    const fx = await crossFix()
    const { M, U, D, L, R } = fx.c
    const page = await open()
    await goTo(page, fx, '0,0,1')
    check('P4 (준비) 가운데 카드 M 고름', await pickCard(page, M), await selectedIds(page))
    check('P4 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    await look(page, 'p4-cross')
    const seq = [
      ['u', U, 'M에서 위 = U'],
      ['d', M, 'U에서 아래 = M'],
      ['d', D, 'M에서 아래 = D'],
      ['d', D, 'D에서 아래(카드 없음) = 그대로 D'],
      ['u', M, 'D에서 위 = M'],
      ['l', L, 'M에서 왼쪽 = L'],
      ['r', M, 'L에서 오른쪽 = M'],
      ['r', R, 'M에서 오른쪽 = R'],
    ]
    for (const [dir, want, label] of seq) {
      const st = await stays(page, () => pressDir(page, dir), 500)
      const sel = await selectedIds(page)
      check(`P4 ${label} + 카메라 그대로(화면 안) + 간이 유지`, sel.join() === String(want) && st.ok && quickOn(await ui(page)), { sel, want, cam: st.ok, ...brief(await ui(page)) })
    }
    // 화면 밖 카드: 보이게 카메라가 옮겨지고 배율은 그대로
    const k0 = await settleCam(page)
    await pressDir(page, 'r')
    await sleep(600)
    const k1 = await settleCam(page)
    const sel = await selectedIds(page)
    check('P4 R에서 오른쪽 = 화면 밖 카드 FAR 고름', sel.join() === String(fx.far), { sel, want: fx.far })
    await page.waitForSelector(item(fx.far), { timeout: 5000, state: 'attached' }).catch(() => {})
    const far = (await page.locator(item(fx.far)).count()) ? await cardBox(page, fx.far) : null
    const host = await deskRect(page)
    const c = far && ctr(far)
    check('P4 화면 밖 카드를 골랐더니 카메라가 옮겨져 그 카드가 보임(가운데가 화면 안) + 배율 그대로', !!c && c.x >= host.x && c.x <= host.x + host.w && c.y >= host.y && c.y <= host.y + host.h && near(k1.s, k0.s, 0.002) && !sameCam(k0, k1), { k0, k1, far, host })
    if (far && !inside(far, host, 2)) info(`P4: 화면 밖 카드를 골라 카메라가 옮겨진 뒤에도 카드 일부가 화면 밖(${fmt(far)})`)
    await pressDir(page, 'l')
    await sleep(500)
    check('P4 FAR에서 왼쪽 = R', await selIs(page, R), await selectedIds(page))
  })

  await step('P4c(고른 카드 없음): 화면 가운데에서 가장 가까운 카드를 고름', async () => {
    const fx = await crossFix()
    const { M, R } = fx.c
    const page = await open()
    // 화면 가운데(640,400)가 M과 R 사이 빈 곳(탁자 780,340)이 되게
    for (const [dir, want, label] of [['r', R, '오른쪽 = R'], ['l', M, '왼쪽 = M']]) {
      await goTo(page, fx, '-140,60,1')
      check(`P4c (준비) 고른 카드 없음`, (await selectedIds(page)).length === 0, await selectedIds(page))
      check('P4c (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
      await pressDir(page, dir)
      await sleep(500)
      check(`P4c 고른 카드 없이 ${label}`, await selIs(page, want), { sel: await selectedIds(page), want })
    }
  })

  await step('P4b(터미널): 화살표로 터미널 카드를 고르면 입력도 그 터미널로, 다른 카드를 고르면 입력 풂', async () => {
    const fx = await termFix()
    const { uid, id } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'P4b')
    check('P4b (준비) raw 모드(받은 바이트를 찍음)', await startRaw(page, uid))
    check('P4b (준비) 터미널 카드가 고른 카드', await selIs(page, id), await selectedIds(page))
    check('P4b (준비) 터미널이 포커스인 채 [이동] 길게 = 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    check('P4b 들어갈 때 고른 터미널 카드 그대로', await selIs(page, id), await selectedIds(page))

    await pressDir(page, 'u')
    await sleep(600)
    const up = await selectedIds(page)
    check('P4b 터미널에서 위 = 폴더 카드 + 터미널 입력은 풂(focusedUid null)', up.length === 1 && fx.folders.includes(up[0]) && (await focusedUid(page)) === null, { sel: up, focused: await focusedUid(page) })
    const typedAway = await bytes(page, uid, () => page.keyboard.type('k'), 0)
    check('P4b 입력을 푼 뒤 친 글자는 터미널에 안 감', typedAway === '', typedAway)

    await pressDir(page, 'd')
    await sleep(600)
    check('P4b 폴더에서 아래 = 터미널 카드를 고르고 입력도 그 터미널로(focusedUid = 터미널)', (await selIs(page, id)) && (await focusedUid(page)) === uid, { sel: await selectedIds(page), focused: await focusedUid(page) })
    check('P4b 간이 유지', quickOn(await ui(page)), brief(await ui(page)))
    const got = await bytes(page, uid, () => page.keyboard.type('z'), 1)
    check('P4b 터미널 카드를 고른 뒤 친 글자 z가 그 터미널로 감(7a)', got === '7a', got)
    await stopRaw(page, uid)
  }, 180_000)

  await step('P5(손잡이 끌기): 가운데 손잡이를 끌면 십자키가 따라 움직이고 뗀 자리 저장, 카메라 그대로', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    check('P5 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const cam0 = await settleCam(page)
    const ptr = await pointer(page)
    const grip = ctr(await rectOf(page.locator(`${REAL} [data-quick-grip]`)))
    const to = { x: 360, y: 330 }
    await ptr.down(grip)
    await along(ptr, grip, to, 10, 16)
    await sleep(120)
    const mid = await padCenter(page)
    check('P5 손잡이를 끄는 동안 십자키 가운데 = 포인터(±4px)', !!mid && dist(mid, to) <= 4, { pad: mid, pointer: to })
    await ptr.up()
    await sleep(400)
    const pad = await padCenter(page)
    const saved = await waitFor(() => readQuick(page), 1500, 100)
    const want = pad ? await ratioOf(page, pad) : null
    check('P5 뗌 = 뗀 곳에 놓임(±4px) + 간이 유지', !!pad && dist(pad, to) <= 4 && quickOn(await ui(page)), { pad, to, ...brief(await ui(page)) })
    check('P5 저장 fx·fy = 십자키 가운데의 영역 안 비율(±0.01)', isRatio(saved) && !!want && near(saved.fx, want.fx, 0.01) && near(saved.fy, want.fy, 0.01), { saved, want })
    check('P5 손잡이 끌기로 카메라 그대로', sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })

    // 손잡이를 안 움직이고 누르기 = 아무 일 없음
    const before = await padCenter(page)
    const g2 = ctr(await rectOf(page.locator(`${REAL} [data-quick-grip]`)))
    await ptr.down(g2)
    await sleep(150)
    await ptr.up()
    await sleep(300)
    const after = await padCenter(page)
    const k1 = await settleCam(page)
    check('P5 손잡이를 안 움직이고 눌렀다 뗌 = 자리·카메라 그대로 + 간이 유지', !!before && !!after && dist(before, after) <= 2 && sameCam(k1, cam0) && quickOn(await ui(page)), { before, after, k1, cam0 })

    // 화살표를 누른 채 끌기 = 보드로 새지 않음(카메라 그대로)
    const left = ctr(await rectOf(page.locator(`${REAL} [data-quick-dir="l"]`)))
    await ptr.down(left)
    await along(ptr, left, { x: left.x - 90, y: left.y - 60 }, 8, 16)
    await sleep(150)
    await ptr.up()
    await sleep(500)
    const k2 = await settleCam(page)
    check('P5 화살표를 누른 채 끌어도 보드로 안 새서 카메라 그대로 + 간이 유지', sameCam(k2, cam0) && quickOn(await ui(page)), { cam0, k2, ...brief(await ui(page)) })
  })

  await step('P6(카드): 카드 탭 = 고른 카드 그대로, 카드 위 끌기 = 화면 이동(카드 제자리), 꼭짓점 크기 조절 안 됨', async () => {
    const fx = await crossFix()
    const { M, U, L } = fx.c
    const page = await open()
    await goTo(page, fx, '0,0,1')
    check('P6 (준비) 가운데 카드 M 고름', await pickCard(page, M), await selectedIds(page))
    check('P6 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))

    const u = await cardBox(page, U)
    const body = await stays(page, () => page.mouse.click(u.x + u.w / 2, u.y + u.h / 2))
    check('P6 다른 카드 몸통 탭 = 고른 카드 M 그대로 + 카메라 그대로 + 간이 유지', (await selIs(page, M)) && body.ok && quickOn(await ui(page)), { sel: await selectedIds(page), cam: body.ok, ...brief(await ui(page)) })
    const h = await headPoint(page, U)
    const head = await stays(page, () => page.mouse.click(h.x, h.y))
    check('P6 다른 카드 머리 띠 탭 = 고른 카드 M 그대로 + 카메라 그대로', (await selIs(page, M)) && head.ok && quickOn(await ui(page)), { sel: await selectedIds(page), cam: head.ok })

    // 카드 위 끌기 = 화면 이동
    const l0 = await getCard(L)
    const k0 = await settleCam(page)
    const lr = await cardBox(page, L)
    const from = ctr(lr)
    const k1 = await dragBy(page, from, 90, 50)
    const l1 = await getCard(L)
    const lr1 = await cardBox(page, L)
    check('P6 카드 위 끌기 = 카메라가 끈 쪽으로 움직임', !sameCam(k0, k1) && (k1.tx - k0.tx) * 90 > 0 && Math.abs(k1.tx - k0.tx) >= 45 && (k1.ty - k0.ty) * 50 > 0, { k0, k1 })
    check('P6 카드는 제자리(서버 x·y·w·h 그대로) + 화면에서는 같이 밀림', l0.x === l1.x && l0.y === l1.y && l0.w === l1.w && l0.h === l1.h && Math.abs(lr1.x - lr.x) >= 45, { l0: [l0.x, l0.y, l0.w, l0.h], l1: [l1.x, l1.y, l1.w, l1.h], screen: [lr.x, lr1.x] })
    check('P6 카드 끌기로도 고른 카드 M 그대로 + 간이 유지', (await selIs(page, M)) && quickOn(await ui(page)), { sel: await selectedIds(page), ...brief(await ui(page)) })

    // 꼭짓점(크기 조절 손잡이 자리) 끌기
    const handle = await page.locator(`[data-board-resize="${L}"][data-board-corner="se"]`).count()
    info(`P6: 간이 중 L 카드의 크기 조절 손잡이([data-board-resize][data-board-corner=se]) ${handle}개`)
    const cr = await cardBox(page, L)
    const corner = { x: cr.x + cr.w - 4, y: cr.y + cr.h - 4 }
    const k2 = await dragBy(page, corner, 60, 40)
    await sleep(500)
    const l2 = await getCard(L)
    check('P6 카드 꼭짓점 끌기 = 크기 안 바뀜(서버 w·h 그대로)', l2.w === l1.w && l2.h === l1.h && l2.x === l1.x && l2.y === l1.y, { before: [l1.w, l1.h], after: [l2.w, l2.h] })
    check('P6 꼭짓점 끌기도 화면 이동(카메라 움직임)', !sameCam(k1, k2), { k1, k2 })
  })

  await step('P6b(터미널 카드 탭): 간이 중 터미널 카드 몸통 탭 = 포커스 안 됨 + 고른 카드 그대로', async () => {
    const fx = await termFix()
    const page = await open()
    await goTo(page, fx, '30,10,1')
    check('P6b (준비) 폴더 카드 고름', await pickCard(page, fx.folders[0]), await selectedIds(page))
    check('P6b (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const r = await rectOf(page.locator(`${item(fx.term.id)} .xterm-screen`))
    const st = await stays(page, () => page.mouse.click(r.x + r.w / 2, r.y + r.h / 2), 700)
    check('P6b 터미널 몸통 탭 = 터미널 포커스 안 됨(focusedUid null) + 고른 카드 그대로 + 카메라 그대로', (await focusedUid(page)) === null && (await selIs(page, fx.folders[0])) && st.ok && quickOn(await ui(page)), { focused: await focusedUid(page), sel: await selectedIds(page), cam: st.ok })
  }, 180_000)

  await step('P7(고른 카드 유지): 간이로 들어갈 때 고른 카드는 그대로(길게·끌어 놓기 둘 다), 이동 모드는 풂', async () => {
    const fx = await crossFix()
    const { U, L, M } = fx.c
    const page = await open()
    await goTo(page, fx, '0,0,1')
    check('P7 (준비) U 고름', await pickCard(page, U), await selectedIds(page))
    check('P7 길게 눌러 간이 켬', await enterQuick(page), brief(await ui(page)))
    check('P7 길게 눌러 들어가도 고른 카드 U 그대로', await selIs(page, U), await selectedIds(page))
    await goTo(page, fx, '0,0,1')
    check('P7 (준비) L 고름', await pickCard(page, L), await selectedIds(page))
    const d = await dragFromButton(page, { x: 420, y: 300 })
    await d.ptr.up()
    check('P7 끌어 놓아 간이 켬', !!(await waitUi(page, quickOn, 2500)), brief(await ui(page)))
    check('P7 끌어 놓아 들어가도 고른 카드 L 그대로', await selIs(page, L), await selectedIds(page))
    await goTo(page, fx, '0,0,1')
    check('P7 (대조 준비) M 고름', await pickCard(page, M), await selectedIds(page))
    await press(page, MOVE)
    await waitUi(page, moveOn, 2500)
    await sleep(300)
    check('P7 (대조) 짧게 눌러 이동 모드로 들어가면 고른 카드를 풂', moveOn(await ui(page)) && (await selectedIds(page)).length === 0, { sel: await selectedIds(page), ...brief(await ui(page)) })
  })

  await step('P8(끝): Esc · 끝내기 단추 = 평소 알약, 다시 길게 = 저장한 자리, 다시 읽어도 같은 자리', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    check('P8 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    check('P8 Esc = 십자키·파란 알약·테두리 사라지고 평소 알약([data-cam-toggle])', await endByEsc(page), brief(await ui(page)))
    await sleep(300)
    check('P8 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    await press(page, '[data-quick-end]')
    check('P8 [data-quick-end] 클릭 = 평소 알약', !!(await waitUi(page, normal, 2500)), brief(await ui(page)))
    check('P8 평소 알약의 [이동] 단추가 보임', await page.locator(MOVE).isVisible(), brief(await ui(page)))
    await sleep(300)

    // 끌어 놓아 저장 -> 끝 -> 다시 길게(안 끌고) = 그 자리
    const to = { x: 300, y: 240 }
    const d = await dragFromButton(page, to)
    await d.ptr.up()
    await waitUi(page, quickOn, 2500)
    await sleep(300)
    const saved = await waitFor(() => readQuick(page), 1500, 100)
    check('P8 (준비) 끌어 놓아 저장', isRatio(saved), saved)
    check('P8 (준비) Esc로 끝', await endByEsc(page), brief(await ui(page)))
    await sleep(300)
    check('P8 다시 길게 누르고 안 끌고 떼면 저장한 자리(±4px)', await enterQuick(page), brief(await ui(page)))
    const p1 = await padCenter(page)
    check('P8 십자키 가운데 = 저장한 자리', !!p1 && dist(p1, to) <= 4, { pad: p1, to })
    check('P8 안 끌고 켜도 저장값 그대로', fmt(await readQuick(page)) === fmt(saved), { saved, now: await readQuick(page) })

    // 다시 읽기(reload) 뒤에도 같은 자리
    await goTo(page, fx, '30,20,0.9')
    check('P8 reload 뒤 저장값 그대로', fmt(await readQuick(page)) === fmt(saved), { saved, now: await readQuick(page) })
    check('P8 reload 뒤 길게 누름 = 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const p2 = await padCenter(page)
    check('P8 reload 뒤에도 같은 자리(±4px)', !!p2 && dist(p2, to) <= 4, { pad: p2, to })
    check('P8 (정리) Esc로 끝', await endByEsc(page), brief(await ui(page)))
  })

  await step('P9(모드 바꾸기): 간이 중 Alt 길게·Alt 두 번 = 이동 모드(간이 끝, 판 열림), Ctrl 길게 = 선택 모드(간이 끝)', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')

    check('P9 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const [a4] = await holdKeys(page, ['Alt'], 1050, [450])
    await sleep(500)
    const a = await ui(page)
    check('P9 간이에서 Alt 1.05초 누름 = 이동 모드(알약·테두리·판), 십자키·파란 알약·간이 테두리 없음', moveOn(a), { held: brief(a4), after: brief(a) })
    check('P9 (정리) Esc로 이동 모드 끝', await endByEsc(page), brief(await ui(page)))
    await sleep(600)

    check('P9 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    await altTwice(page)
    const two = await waitUi(page, moveOn, 2500)
    await sleep(300)
    check('P9 간이에서 Alt 두 번 = 이동 모드(판 열림), 간이 끝', !!two && moveOn(await ui(page)), brief(await ui(page)))
    check('P9 (정리) Esc로 이동 모드 끝', await endByEsc(page), brief(await ui(page)))
    await sleep(600)

    check('P9 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const [c4] = await holdKeys(page, ['Control'], 1100, [450])
    await sleep(500)
    const c = await ui(page)
    check('P9 간이에서 Ctrl 1.1초 누름 = 선택 모드([data-sel-pill]), 십자키·파란 알약·간이 테두리 없음', selOn(c), { held: brief(c4), after: brief(c) })
    await page.keyboard.press('Escape')
    await waitUi(page, normal, 2500)
    check('P9 (정리) Esc로 선택 모드 끝 = 평소 알약', normal(await ui(page)), brief(await ui(page)))
  })

  await step('P10(창을 줄임): 저장한 자리가 화면 밖이 되면 십자키 전체가 영역 안으로 당겨짐', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '30,20,0.9')
    await seedQuick(page, { fx: 0.92, fy: 0.8 })
    await goTo(page, fx, '30,20,0.9')
    check('P10 (준비) 저장한 자리로 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const pad0 = await padRect(page)
    const host0 = await deskRect(page)
    const r0 = await ratioOf(page, ctr(pad0))
    check('P10 (준비) 창이 클 때는 저장한 자리 그대로(fx 0.92·fy 0.8, ±0.01) + 영역 안', near(r0.fx, 0.92, 0.01) && near(r0.fy, 0.8, 0.01) && inside(pad0, host0), { r0, pad0, host0 })

    await page.setViewportSize({ width: 560, height: 420 })
    await sleep(700)
    const ok1 = await waitFor(async () => {
      const p = await padRect(page)
      return p && inside(p, await deskRect(page))
    }, 2500, 100)
    const pad1 = await padRect(page)
    const host1 = await deskRect(page)
    check('P10 간이가 켜진 채 창을 줄이면(560x420) 십자키 전체가 영역 안으로 당겨짐', !!ok1 && !!pad1 && inside(pad1, host1), { pad1, host1 })
    await look(page, 'p10-small')
    check('P10 줄인 뒤에도 간이 유지', quickOn(await ui(page)), brief(await ui(page)))

    check('P10 (정리) Esc로 끝', await endByEsc(page), brief(await ui(page)))
    await sleep(300)
    check('P10 좁은 창에서 다시 길게 누르면 저장한 자리가 화면 밖이어도 십자키 전체가 영역 안', await enterQuick(page), brief(await ui(page)))
    const pad2 = await padRect(page)
    const host2 = await deskRect(page)
    check('P10 다시 켠 십자키가 영역 안', !!pad2 && inside(pad2, host2), { pad2, host2 })
    info(`P10: 좁은 창에서 당겨진 뒤 저장값 = ${fmt(await readQuick(page))}`)
  })

  await step('P11(관리 탁자): [이동] 있음 · 길게 = 간이 이동 모드 · 위치 판 없음(AM(관리 탁자 모드))', async () => {
    const page = await open()
    try {
      await page.goto(`${WEB_URL}/devices`)
      await page.waitForSelector('[data-board-host]', { timeout: 20000 })
      await sleep(800)
    } catch (e) {
      info(`P11: 관리 탁자(/devices)를 못 열어 건너뜀: ${String(e).split('\n')[0]}`)
      return
    }
    const n = await page.evaluate(() => ({ toggle: document.querySelectorAll('[data-cam-toggle]').length, pad: document.querySelectorAll('[data-quick-pad]').length, zoom: document.querySelectorAll('[data-zoom-seg]').length, panel: document.querySelectorAll('[data-spot-panel]').length }))
    check('P11 관리 탁자 평소: 배율 칸 + [이동] 단추 1개, 십자키·위치 판 없음', n.zoom >= 1 && n.toggle === 1 && n.pad === 0 && n.panel === 0 && normal(await ui(page)), { ...n, ...brief(await ui(page)) })
    const on = await enterQuick(page)
    await sleep(500)
    if (!check('P11 관리 탁자: [이동] 길게 = 간이 이동 모드(십자키·파란 알약·테두리), 위치 판·이동 모드 알약 없음', on && quickOn(await ui(page)), brief(await ui(page)))) return
    const pad = await padRect(page)
    const host = await deskRect(page)
    check('P11 관리 탁자: 십자키 전체가 탁자 영역 안', !!pad && inside(pad, host), { pad, host })
    await look(page, 'p11-admin')
    check('P11 관리 탁자: Esc = 평소 알약', await endByEsc(page), brief(await ui(page)))
  })
}

// ===== 단계: 폰 =====
const PCAM = '0,0,0.5'
async function gT() {
  await step('T1(짧게 탭): 단추 짧게 탭 = 이동 모드, 알약 X로 끝', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('T1 처음: 평소 알약 + 모드·십자키 없음', normal(await ui(page)), brief(await ui(page)))
    await press(page, MOVE)
    await waitUi(page, moveOn, 2500)
    await sleep(300)
    const s = await ui(page)
    check('T1 짧게 탭 = 이동 모드(알약·테두리·판), 십자키·간이 없음', moveOn(s), brief(s))
    await press(page, MOVE)
    check('T1 알약 [이동 모드 X] 탭 = 끝(평소 알약)', !!(await waitUi(page, normal, 2500)), brief(await ui(page)))
  })

  await step('T2(길게 누름): 0.6초 눌러 뗌 = 간이 켜짐 + 기본 자리, 뗀 뒤 click이 이동 모드를 안 켬', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('T2 (준비) 저장된 자리 없음', (await readQuick(page)) === null)
    const cam0 = await settleCam(page)
    await logEvents(page)
    const [mid] = await holdAt(page, await btnAt(page), 600, { probes: [520] })
    const early = await ui(page)
    const on = await waitUi(page, quickOn, 2500)
    const s = await ui(page)
    info(`T2 진단: 뗀 직후 화면 = ${fmt(brief(early))}`)
    info(`T2 진단: 사건 순서(ms:종류, * = preventDefault됨) = ${await readEvents(page)}`)
    check('T2 누르는 중(0.52초) = 흐린 십자키 미리보기(준비됨), 아직 간이 아님', mid.ui.qGhost && !mid.ui.qPad && !mid.ui.panel && !mid.ui.cam, brief(mid.ui))
    check('T2 뗌 = 간이 켜짐(십자키·파란 알약·테두리), 판·이동 모드 알약 없음', !!on && quickOn(s), brief(s))
    await look(page, 't2-default')
    await sleep(700)
    check('T2 뗀 뒤 click이 이동 모드를 켜지 않음', quickOn(await ui(page)), brief(await ui(page)))
    check('T2 카메라 그대로', sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })
    await checkDefault(page, 'T2')
    await checkParts(page, 'T2')
    const pill = await rectOf(page.locator('[data-quick-pill]'))
    check('T2 파란 알약이 화면 폭 안', pill.x >= -0.5 && pill.x + pill.w <= PHONE.w + 0.5, pill)
  })

  await step('T2b(0.45초): 0.4초 바로 뒤(OS 길게 누름 0.5초 전)에 떼도 간이가 켜진 채 남음', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    await logEvents(page)
    await holdAt(page, await btnAt(page), 450)
    const on = await waitUi(page, quickOn, 2500)
    await sleep(500)
    info(`T2b 진단: 사건 순서 = ${await readEvents(page)}`)
    check('T2b 0.45초 눌러 뗌 = 간이 켜지고 그대로 남음(click이 끝내기 단추에 떨어져 꺼지지 않음)', !!on && quickOn(await ui(page)), brief(await ui(page)))
  })

  await step('T3(끌어 놓기): 손가락으로 누른 채 끌면 십자키가 따라오고 뗀 곳(±4px)에 놓임 + 저장', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    const cam0 = await settleCam(page)
    const to = { x: 200, y: 420 }
    const d = await dragFromButton(page, to)
    if (d.took >= 400) info(`T3: 첫 30px 끌기까지 ${d.took}ms(0.4초를 넘어 "기다리지 않고" 판정은 못 본 것)`)
    check('T3 30px 끈 직후 흐린 십자키가 보이고 가로는 손가락을 따라옴(±4px, 아래 알약 띠라 세로는 위로 잘려도 됨)', !!d.c1 && near(d.c1.x, d.p1.x, 4) && d.c1.y <= d.p1.y + 4, { ghost: d.c1, finger: d.p1, took: d.took })
    check('T3 끄는 동안 흐린 십자키 가운데 = 손가락(±4px)', !!d.c2 && dist(d.c2, to) <= 4, { ghost: d.c2, finger: to })
    await d.ptr.up()
    const on = await waitUi(page, quickOn, 2500)
    await sleep(400)
    const pad = await padCenter(page)
    check('T3 뗌 = 간이 켜짐 + 뗀 곳에 놓임(±4px)', !!on && !!pad && dist(pad, to) <= 4, { pad, to, ...brief(await ui(page)) })
    const saved = await waitFor(() => readQuick(page), 1500, 100)
    const want = pad ? await ratioOf(page, pad) : null
    check('T3 저장 fx·fy = 십자키 가운데의 영역 안 비율(±0.01)', isRatio(saved) && !!want && near(saved.fx, want.fx, 0.01) && near(saved.fy, want.fy, 0.01), { saved, want })
    check('T3 끌어 놓기로 카메라 그대로', sameCam(await settleCam(page), cam0), { cam0, now: await camOf(page) })
  })

  await step('T4(화살표 + 터미널): 화살표로 터미널 카드를 고르면 고른 카드는 바뀌지만 입력은 안 옮김(focusedUid null)', async () => {
    const fx = await termFix()
    const { id } = fx.term
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('T4 (준비) 첫 폴더 카드 고름', await pickCard(page, fx.folders[0]), await selectedIds(page))
    check('T4 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    await pressDir(page, 'd')
    await sleep(700)
    check('T4 아래 = 터미널 카드를 고름 + focusedUid null(입력 안 옮김, 가상 키보드 안 뜸)', (await selIs(page, id)) && (await focusedUid(page)) === null, { sel: await selectedIds(page), focused: await focusedUid(page), ...brief(await ui(page)) })
    const act = await page.evaluate(() => document.activeElement?.tagName ?? null)
    check('T4 포커스가 글자 입력칸(textarea·input)에 있지 않음', act !== 'TEXTAREA' && act !== 'INPUT', { active: act })
    await pressDir(page, 'u')
    await sleep(600)
    const up = await selectedIds(page)
    check('T4 위 = 폴더 카드 + focusedUid null + 간이 유지', up.length === 1 && fx.folders.includes(up[0]) && (await focusedUid(page)) === null && quickOn(await ui(page)), { sel: up, focused: await focusedUid(page) })
  }, 180_000)

  await step('T5(카드 탭): 간이 중 터미널 카드 몸통 탭 = 포커스 안 됨 + 고른 카드 그대로', async () => {
    const fx = await termFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('T5 (준비) 첫 폴더 카드 고름', await pickCard(page, fx.folders[0]), await selectedIds(page))
    check('T5 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const r = await rectOf(page.locator(`${item(fx.term.id)} .xterm-screen`))
    const st = await stays(page, () => page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2), 700)
    check('T5 터미널 몸통 탭 = 포커스 안 됨(focusedUid null) + 고른 카드 그대로 + 카메라 그대로 + 간이 유지', (await focusedUid(page)) === null && (await selIs(page, fx.folders[0])) && st.ok && quickOn(await ui(page)), { focused: await focusedUid(page), sel: await selectedIds(page), cam: st.ok })
  }, 180_000)

  await step('T6(카드 끌기): 손가락으로 카드 위를 끌면 화면 이동(카드는 제자리)', async () => {
    const fx = await plainFix()
    const [c1] = fx.folders
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('T6 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    const c0 = await getCard(c1)
    const k0 = await settleCam(page)
    const r = await cardBox(page, c1)
    const k1 = await dragBy(page, ctr(r), 0, 120)
    const c2 = await getCard(c1)
    const r1 = await cardBox(page, c1)
    check('T6 카드 위 한 손가락 끌기 = 카메라가 끈 쪽으로 움직임', !sameCam(k0, k1) && (k1.ty - k0.ty) > 40, { k0, k1 })
    check('T6 카드는 제자리(서버 x·y 그대로) + 화면에서는 같이 밀림 + 간이 유지', c0.x === c2.x && c0.y === c2.y && r1.y - r.y > 40 && quickOn(await ui(page)), { c0: [c0.x, c0.y], c2: [c2.x, c2.y], screen: [r.y, r1.y], ...brief(await ui(page)) })
  })

  await step('T7(끝 단추): [data-quick-end] 탭 = 평소 알약', async () => {
    const fx = await plainFix()
    const page = await open({ phone: true })
    await goTo(page, fx, PCAM)
    check('T7 (준비) 간이 켜짐', await enterQuick(page), brief(await ui(page)))
    await press(page, '[data-quick-end]')
    check('T7 끝 단추 탭 = 십자키·파란 알약·테두리 사라지고 평소 알약', !!(await waitUi(page, normal, 2500)), brief(await ui(page)))
    check('T7 평소 알약의 [이동] 단추가 보임', await page.locator(MOVE).isVisible(), brief(await ui(page)))
  })
}

// ===== 실행 =====
const hard = setTimeout(async () => {
  console.log('시간 초과(20분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 20 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 순서 의존: a가 첫 회원(관리자). 상한을 올린 뒤 로그인해야 함
  const first = await env.makeUser('f14chk-a')
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await first.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: LIMIT })
  accounts.a = { key: 'a', name: 'f14chk-a', api: first, uid: first.uid, state: await loginState('f14chk-a') }
  env.instKey = await env.startWorker(first)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  mkdirSync(FXDIR(), { recursive: true })
  writeFileSync(join(FXDIR(), 'raw.py'), RAW_PY)
  devFolder = await mkNode(first, 'FOLDER', 'f14-dev', { dev: MAIN })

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
    const host = await deskRect(page)
    const ok = (await page.locator(MOVE).count()) === 1 && host.w > 0 && host.h > 0
    check('(준비) [이동] 단추 1개 + [data-desk-tools] 부모(탁자 영역)를 읽음', ok, { host })
    info(`탁자 영역 ${fmt(host)}`)
    await closeAll()
  }

  for (const [g, label, run] of [['P', '간이 이동 단추 PC', gP], ['T', '간이 이동 단추 폰', gT]]) {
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
  // 콘솔 오류는 어느 묶음이든(setup·P·T) 전부 봄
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
if (fails.length) console.log(`실패 사진: ${OUT}/`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
