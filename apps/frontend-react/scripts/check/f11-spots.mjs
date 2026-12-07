// F11 시험: 작업O(화면 글자 등록, 2026-12-07). 묶음 O — Ctrl 길게 = 등록 모드 + A~Z 저장 / Ctrl+Alt+글자 = 그 화면으로 / 입력 중 Shift 길게 = 떼는 순간 전환(OQ8(입력 중 길게 누르기))
// 임시 DB(nexus_f4cards_tmp) + desk(5051, 작업 트리 서버 코드) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f10 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f11-spots.mjs   환경변수: SPOT_STEPS=O1,O7(그 단계만) DESK_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(눈으로 볼 스크린샷 out/f11/look-*.png)
// 판정은 앱 상수를 읽지 않고 화면(DOM 속성·카메라)·localStorage(nexus.user.desk.camSpots)·URL·터미널이 받은 바이트로만 한다
// 헤드리스로 못 보는 것: 실제 한글 IME(keydown 모양·CDP 조합 이벤트로 흉내), OS·브라우저가 먼저 가져가는 Ctrl+Alt 조합, AltGr 자판
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, camOf, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { A, accounts, headPoint, mkCard, moveSteps, newBoard, patchCard, rectOf } from './f5-lib.mjs'
import { RAW_PY, focusedUid, rawBytes, startRaw, stopRaw, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f11')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 스크린샷만 지움

// SPOT_STEPS=O3,O7 = 이름이 그 번호로 시작하는 단계만 실행(실패한 단계만 다시 볼 때)
const WANT = (process.env.SPOT_STEPS ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14
const KEY = 'nexus.user.desk.camSpots' // 약속: 저장 곳
const KEYSOFF = 'nexus.user.term.keysOff'
const NOTICE = '.MuiSnackbarContent-message'
const msgSaved = (L) => `${L}에 화면 등록`
const msgDeleted = (L) => `${L} 등록 지움`
const msgNone = (L) => `${L}에 등록된 화면 없음`

// ===== 결과 =====
const results = []
const notes = []
let GROUP = 'O'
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
async function open() {
  const ctx = await T.browser.newContext({ viewport: VIEW, locale: 'ko-KR', storageState: accounts.a.state }) // 새 창마다 localStorage는 빈 것(로그인 쿠키만)
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), 'a')
  page.on('dialog', (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`)
    void d.dismiss().catch(() => {})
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
  const g = q('[data-hold-gauge]')
  const a = document.activeElement
  return {
    gauge: g?.getAttribute('data-hold-gauge') ?? null,
    ready: !!g && (g.hasAttribute('data-hold-ready') || !!g.querySelector('[data-hold-ready]')),
    gaugeText: g ? g.innerText.replace(/\s+/g, ' ').trim() : '',
    spot: !!q('[data-spot-pill]'),
    chips: [...document.querySelectorAll('[data-spot-chip]')].map((e) => e.getAttribute('data-spot-chip')).sort(),
    sel: !!q('[data-sel-pill]'),
    cam: !!q('[data-cam-pill]'),
    camFrame: !!q('[data-cam-frame]'),
    zoom: !!q('[data-zoom-seg]'),
    notice: q('.MuiSnackbarContent-message')?.innerText.trim() ?? '',
    active: !a || a === document.body ? 'body' : a.id || a.closest('[data-term-uid]')?.getAttribute('data-term-uid') || a.tagName,
  }
}
const ui = (page) => page.evaluate(UI_JS)
const brief = (s) => {
  const o = {}
  for (const [k, v] of Object.entries(s)) if (v !== null && v !== false && v !== '' && k !== 'zoom' && !(Array.isArray(v) && !v.length)) o[k] = v
  return o
}
const waitUi = (page, pred, ms = 3000) => waitFor(async () => pred(await ui(page)), ms, 80)
const noMode = (s) => !s.spot && !s.gauge && !s.sel && !s.cam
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

// ===== 알림 =====
const noticeGone = (page) => page.waitForSelector(NOTICE, { state: 'detached', timeout: 8000 }).catch(() => {})
const waitNotice = async (page, text, ms = 3000) => {
  const ok = await waitUi(page, (v) => v.notice.includes(text), ms)
  return { ok: !!ok, seen: (await ui(page)).notice }
}

// ===== 키 =====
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
// Ctrl 길게 누르고 떼기 = 등록 모드
async function enterSpot(page, key = 'Control') {
  await holdKey(page, key, 1050)
  return !!(await waitUi(page, (v) => v.spot, 2500))
}
// 등록 모드로 들어가 글자 하나. 반환 = 저장된 항목(없으면 null)
async function register(page, hash, L) {
  const before = (await spotOf(page, hash, L))?.t ?? 0
  const entered = await enterSpot(page)
  if (!entered) {
    check(`(준비) ${L} 등록: Ctrl 길게로 등록 모드`, false, brief(await ui(page)))
    return null
  }
  await page.keyboard.press(`Key${L}`)
  await waitFor(async () => ((await spotOf(page, hash, L))?.t ?? 0) > before, 3000)
  await waitUi(page, (v) => !v.spot, 2000)
  return spotOf(page, hash, L)
}
// Ctrl+Alt+글자
async function jump(page, L) {
  await page.keyboard.down('Control')
  await page.keyboard.down('Alt')
  await page.keyboard.press(`Key${L}`)
  await page.keyboard.up('Alt')
  await page.keyboard.up('Control')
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
// 지금 화면에서 카드·UI가 없는 보드 바탕 한 점(창 크기·카메라가 달라도 카드를 안 잡게)
async function bgPoint(page) {
  const at = await page.evaluate(() => {
    for (const fy of [0.5, 0.78, 0.65, 0.35, 0.15])
      for (const fx of [0.55, 0.68, 0.4, 0.25, 0.8]) {
        const x = Math.round(innerWidth * fx), y = Math.round(innerHeight * fy)
        const e = document.elementFromPoint(x, y)
        if (e?.closest('[data-board-host]') && !e.closest('[data-board-item],[data-board-ui]')) return { x, y }
      }
    return null
  })
  if (!at) throw new Error('보드 바탕 점을 못 찾음')
  return at
}
async function pan(page, dx = -260, dy = -180) {
  const from = await bgPoint(page)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await moveSteps(page, from, { x: from.x + dx, y: from.y + dy }, 10, 15)
  await sleep(180) // 멈춘 뒤 뗌 = 관성 없음
  await page.mouse.up()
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
  const at = await bgPoint(page)
  await page.mouse.move(at.x, at.y)
  await page.mouse.wheel(0, dy)
  await sleep(400)
  await settleCam(page)
}

// ===== 터미널·입력칸 =====
const termAt = async (page, id) => {
  const r = await rectOf(page.locator(`${item(id)} .xterm-screen`))
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}
async function clickTerm(page, fx, label) {
  const at = await termAt(page, fx.term.id)
  await page.mouse.click(at.x, at.y)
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
    // 실제 PC 순서 = 조합 뒤 글자 키의 keyup(modifiers: Ctrl 2, Shift 8)
    keyUp: () => cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: IME, code: 'KeyQ', windowsVirtualKeyCode: 81, modifiers }),
    commit: () => cdp.send('Input.insertText', { text: IME }),
  }
}
// 대조: 흉내가 실제 조합과 같은 모양인지(keydown 없음 + compositionstart·input)
const imeShape = (ev) => ev.includes('compositionstart') && ev.some((e) => e.startsWith('input')) && !ev.some((e) => e.startsWith('keydown'))
// 키를 눌러 다 채운 뒤 조합 -> 글자 키 뗌 -> 그 키 뗌 -> 확정. 반환 = 각 시점의 화면
async function holdThenIme(page, key) {
  const t = Date.now()
  await page.keyboard.down(key)
  await sleepTo(t + 1000)
  const full = await ui(page)
  const ime = await imeCompose(page, key === 'Shift' ? 8 : 2)
  const mid = await ui(page) // 글자 키를 떼기 전 = compositionstart·input만으로 취소됐는지
  await ime.keyUp()
  await page.keyboard.up(key)
  await sleep(600)
  const after = await ui(page)
  await ime.commit()
  await sleep(300)
  return { full, mid, after, end: await ui(page), events: ime.events }
}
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

// ===== 단계 =====
async function gO() {
  await step('O1(등록): Ctrl 길게 -> 떼면 등록 모드 -> 글자 = 저장', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '130,70,0.8')
    const want = await centerNow(page)
    check('O1 (준비) 저장된 화면 없음', (await rawSpots(page)) === null, await rawSpots(page))

    const [s0, s4, s10, s15] = await holdKey(page, 'Control', 1600, [80, 450, 1000, 1500])
    check('O1 누른 지 0.08초: 게이지 아직 없음', !s0.gauge && !s0.spot, brief(s0))
    check('O1 0.45초: 게이지 [data-hold-gauge="ctrl"], ready 아직 없음', s4.gauge === 'ctrl' && !s4.ready && !s4.spot, brief(s4))
    check('O1 1초: 게이지에 data-hold-ready + 글에 "떼면"', s10.gauge === 'ctrl' && s10.ready && s10.gaugeText.includes('떼면'), brief(s10))
    check('O1 누르고 있는 동안(1.5초)은 등록 모드가 안 켜지고 게이지가 남음', s15.gauge === 'ctrl' && s15.ready && !s15.spot, brief(s15))
    const on = await waitUi(page, (v) => v.spot, 2000)
    const m = await ui(page)
    check('O1 떼면 [data-spot-pill], 게이지 없음', !!on && !m.gauge, brief(m))
    check('O1 등록된 글자가 없으면 칩 없음', m.chips.length === 0, brief(m))
    await look(page, 'o1-pill-empty')

    await noticeGone(page)
    await page.keyboard.press('KeyA')
    const n = await waitNotice(page, msgSaved('A'))
    const e = (await waitFor(() => spotOf(page, fx.hash, 'A'), 3000)) || null
    check(`O1 알림 "${msgSaved('A')}"`, n.ok, n.seen)
    check('O1 storage = { 탁자 hash: { A: { x, y, s, t } } }', !!e && ['x', 'y', 's', 't'].every((k) => typeof e[k] === 'number' && Number.isFinite(e[k])), await readSpots(page))
    check('O1 x·y·s = 지금 화면 가운데의 탁자 좌표·배율', sameSpot(e && { ...e }, want), { saved: e, want })
    check('O1 t = 저장 시각(ms)', !!e && Math.abs(Date.now() - e.t) < 60_000, { t: e?.t, now: Date.now() })
    check('O1 저장하면 등록 모드 끝(알약 없음, 배율 알약 돌아옴)', !!(await waitUi(page, (v) => !v.spot && v.zoom, 2000)), brief(await ui(page)))
    check('O1 등록으로 카메라는 안 움직임', sameSpot(await centerNow(page), want), await centerNow(page))

    // 칩 = 등록된 글자 / 오른쪽 Ctrl도 같음
    const onR = await enterSpot(page, 'ControlRight')
    const r = await ui(page)
    check('O1 오른쪽 Ctrl 길게도 등록 모드', onR, brief(r))
    check('O1 알약에 [data-spot-chip="A"] + × 단추 [data-spot-del="A"]', r.chips.join() === 'A' && (await page.locator('[data-spot-del="A"]').count()) === 1, brief(r))
    await look(page, 'o1-pill-A')
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.spot, 2000)

    // 한글 입력 상태 흉내: keydown의 key는 'Process'(조합 중)인데 code는 KeyB
    const on3 = await enterSpot(page)
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', code: 'KeyB', windowsVirtualKeyCode: 229 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ㅠ', code: 'KeyB', windowsVirtualKeyCode: 66 })
    const eB = await waitFor(() => spotOf(page, fx.hash, 'B'), 3000)
    check('O1 한글 입력 상태 흉내(key=Process·code=KeyB) = B로 등록(e.code 기준)', on3 && !!eB, await readSpots(page))
    check('O1 A는 그대로', JSON.stringify(await spotOf(page, fx.hash, 'A')) === JSON.stringify(e), await readSpots(page))
  })

  await step('O2(이동): Ctrl+Alt+글자 = 저장한 화면으로', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '-60,30,1')
    const spot = await register(page, fx.hash, 'A')
    check('O2 (준비) A 저장', !!spot, await readSpots(page))

    await pan(page)
    await zoomSteps(page, 2)
    const away = await centerNow(page)
    check('O2 (준비) 화면을 다른 곳·다른 배율로 옮김', farSpot(away, spot) && !near(away.s, spot.s, 0.05), { away, spot })
    await noticeGone(page)
    await jump(page, 'A')
    const r = await arrives(page, spot)
    check('O2 Ctrl+Alt+A = 화면 가운데·배율이 저장값과 같음', r.ok, r)
    check('O2 이동에는 알림 없음', !(await ui(page)).notice, (await ui(page)).notice)
    check('O2 주소의 ?cam=도 따라감(배율)', !!(await waitFor(() => near(Number(new URL(page.url()).searchParams.get('cam')?.split(',')[2]), spot.s, 0.01), 3000)), page.url())

    // 선택한 카드는 그대로
    await pan(page, -180, -120)
    const id = fx.folders[2]
    const h = await headPoint(page, id)
    await page.mouse.click(h.x, h.y)
    await sleep(400)
    const sel0 = await selectedIds(page)
    check('O2 (준비) 카드 하나 선택', sel0.join() === String(id), { sel0, id })
    await page.evaluate(() => document.activeElement?.blur())
    await jump(page, 'A')
    const r2 = await arrives(page, spot)
    check('O2 선택이 있어도 이동', r2.ok, r2)
    check('O2 이동해도 선택한 카드 그대로', (await selectedIds(page)).join() === String(id), { now: await selectedIds(page), id })

    // 터미널 밖 입력칸에 포커스가 있어도 탁자가 가져감(Ctrl+Alt+숫자와 같음)
    await pan(page)
    await addInput(page)
    await jump(page, 'A')
    const r3 = await arrives(page, spot)
    check('O2 입력칸(터미널 아님) 포커스에서도 이동, 입력칸 글자 그대로', r3.ok && (await inputValue(page)) === '', { ...r3, value: await inputValue(page) })
  })

  await step('O3(짧게 누름·취소): 0.8초 전에 떼거나 다른 것을 같이 누르면 아무 일 없음', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)

    const [s4] = await holdKey(page, 'Control', 500, [400])
    await sleep(900)
    const a = await ui(page)
    check('O3 0.4초에는 ctrl 게이지가 보였음(대조)', s4.gauge === 'ctrl', brief(s4))
    check('O3 Ctrl 0.5초에 떼면 등록 모드·게이지 없음', noMode(a), brief(a))

    // 다 찬 뒤 C
    const t0 = Date.now()
    await page.keyboard.down('Control')
    await sleepTo(t0 + 1000)
    const full = await ui(page)
    await page.keyboard.press('KeyC')
    await sleep(150)
    const c = await ui(page)
    await page.keyboard.up('Control')
    await sleep(600)
    const e = await ui(page)
    check('O3 (대조) 1초에는 ready', full.gauge === 'ctrl' && full.ready, brief(full))
    check('O3 누른 채 C = 게이지 사라짐', !c.gauge && !c.spot, brief(c))
    check('O3 그 뒤 Ctrl을 떼도 등록 모드 없음', noMode(e), brief(e))

    // 다 차기 전 C
    const t1 = Date.now()
    await page.keyboard.down('Control')
    await sleepTo(t1 + 100)
    await page.keyboard.press('KeyC')
    await sleepTo(t1 + 1100)
    const m = await ui(page)
    await page.keyboard.up('Control')
    await sleep(500)
    check('O3 0.1초에 C: 계속 눌러도 게이지 안 뜨고 떼도 모드 없음', noMode(m) && noMode(await ui(page)), { held: brief(m), after: brief(await ui(page)) })

    // Ctrl+휠 · Ctrl+클릭
    for (const [what, act] of [
      ['휠', async () => {
        const at = await bgPoint(page)
        await page.mouse.move(at.x, at.y)
        await page.mouse.wheel(0, 100)
      }],
      ['클릭', async () => {
        const at = await bgPoint(page)
        await page.mouse.click(at.x, at.y)
      }],
    ]) {
      const t = Date.now()
      await page.keyboard.down('Control')
      await sleepTo(t + 400)
      const before = await ui(page)
      await act()
      await sleep(150)
      const mid = await ui(page)
      await sleepTo(t + 1200)
      const late = await ui(page)
      await page.keyboard.up('Control')
      await sleep(500)
      const end = await ui(page)
      check(`O3 Ctrl+${what} = 게이지 취소`, before.gauge === 'ctrl' && !mid.gauge && !late.gauge, { before: brief(before), mid: brief(mid), late: brief(late) })
      check(`O3 Ctrl+${what} 뒤 떼도 등록 모드 없음`, noMode(end), brief(end))
    }

    // 다른 수식키와 같이
    for (const [label, keys] of [['Ctrl+Alt', ['Control', 'Alt']], ['Alt 먼저+Ctrl', ['Alt', 'Control']], ['Shift 먼저+Ctrl', ['Shift', 'Control']]]) {
      for (const k of keys) {
        await page.keyboard.down(k)
        await sleep(60)
      }
      await sleep(1100)
      const held = await ui(page)
      for (const k of [...keys].reverse()) await page.keyboard.up(k)
      await sleep(500)
      const after = await ui(page)
      check(`O3 ${label}를 같이 길게 = 게이지·어느 모드도 없음`, noMode(held) && noMode(after), { held: brief(held), after: brief(after) })
    }

    // 다 찬 뒤 keydown 없이 조합·입력(찾음-O1(한글 Shift)과 같은 방식)
    const path = await openPathInput(page, fx.folders[0])
    check('O3 (준비) 폴더 카드 경로 입력칸 포커스', await isFocused(path))
    const old = await path.inputValue()
    const r = await holdThenIme(page, 'Control')
    const val = await path.inputValue().catch(() => null)
    check('O3 (대조) 조합 전 ready, 흉내는 keydown 없이 compositionstart·input', r.full.gauge === 'ctrl' && r.full.ready && imeShape(r.events), { full: brief(r.full), events: r.events })
    check('O3 Ctrl 다 찬 뒤 조합·입력 = 게이지 취소, 떼도 등록 모드 안 켜짐 + 글자는 들어감', noMode(r.mid) && noMode(r.after) && noMode(r.end) && val === old + IME, { mid: brief(r.mid), after: brief(r.after), old, val })
    check('O3 여기까지 저장된 것 없음', (await rawSpots(page)) === null, await rawSpots(page))
  })

  await step('O4(모드 끝): Esc · 다른 키 · 알약 밖 누름 = 끝, 수식키만 = 유지', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    const a = await register(page, fx.hash, 'A')
    check('O4 (준비) A 저장', !!a, await readSpots(page))
    const frozen = await rawSpots(page)

    // 수식키만 = 유지
    check('O4 (준비) 등록 모드', await enterSpot(page))
    for (const k of ['Shift', 'Alt', 'Control']) {
      await holdKey(page, k, 150)
      await sleep(400)
      const s = await ui(page)
      check(`O4 ${k}만 눌렀다 뗌 = 등록 모드 유지`, s.spot && !s.sel && !s.cam, brief(s))
    }
    // Esc
    await page.keyboard.press('Escape')
    check('O4 Esc = 등록 모드 끝', !!(await waitUi(page, (v) => !v.spot, 2000)), brief(await ui(page)))
    check('O4 Esc 뒤 저장 그대로', (await rawSpots(page)) === frozen, await rawSpots(page))

    // 카메라 모드를 켜 둔 채
    await holdKey(page, 'Alt', 1000)
    check('O4 (준비) 카메라 모드', !!(await waitUi(page, (v) => v.cam, 2500)), brief(await ui(page)))
    const onCam = await enterSpot(page)
    const m = await ui(page)
    check('O4 카메라 모드에서도 Ctrl 길게 = 등록 모드', onCam && m.spot, brief(m))
    if (m.cam) info('O4: 등록 모드에서 카메라 알약도 같이 보임')
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.spot, 2000)
    await sleep(300)
    const after = await ui(page)
    check('O4 그 Esc는 다른 데로 안 감: 카메라 모드는 그대로', !after.spot && after.cam && after.camFrame, brief(after))
    await page.keyboard.press('Escape')
    check('O4 (대조) 한 번 더 Esc = 카메라 모드 끝', !!(await waitUi(page, (v) => !v.cam, 2000)), brief(await ui(page)))

    // 다른 키
    check('O4 (준비) 등록 모드', await enterSpot(page))
    await page.keyboard.press('Digit1')
    check('O4 다른 키(1) = 등록 모드 끝', !!(await waitUi(page, (v) => !v.spot, 2000)), brief(await ui(page)))
    check('O4 다른 키 뒤 저장 그대로', (await rawSpots(page)) === frozen, await rawSpots(page))

    // 수식키 + 글자는 등록이 아님
    check('O4 (준비) 등록 모드', await enterSpot(page))
    await page.keyboard.press('Shift+KeyB')
    check('O4 Shift+B = 등록하지 않고 모드 끝(등록은 수식키 없이)', !!(await waitUi(page, (v) => !v.spot, 2000)) && (await rawSpots(page)) === frozen, { ...brief(await ui(page)), spots: await rawSpots(page) })

    // 알약 밖 누름
    await goTo(page, fx)
    check('O4 (준비) 등록 모드', await enterSpot(page))
    const bg = await bgPoint(page)
    await page.mouse.click(bg.x, bg.y)
    check('O4 알약 밖(바탕) 누름 = 등록 모드 끝', !!(await waitUi(page, (v) => !v.spot, 2000)), brief(await ui(page)))
    check('O4 (준비) 등록 모드', await enterSpot(page))
    const h = await headPoint(page, fx.folders[0])
    await page.mouse.click(h.x, h.y)
    check('O4 알약 밖(카드 머리 띠) 누름 = 등록 모드 끝', !!(await waitUi(page, (v) => !v.spot, 2000)), brief(await ui(page)))
    check('O4 밖 누름 뒤 저장 그대로', (await rawSpots(page)) === frozen, await rawSpots(page))
    // 끝난 모드에서 글자를 쳐도 등록 안 됨
    await page.keyboard.press('KeyC')
    await sleep(500)
    check('O4 모드가 끝난 뒤 친 글자는 등록 안 됨', (await rawSpots(page)) === frozen, await rawSpots(page))
  })

  await step('O5(덮어쓰기·지우기)', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx)
    const a1 = await register(page, fx.hash, 'A')
    const c = await register(page, fx.hash, 'C')
    check('O5 (준비) A·C 저장', !!a1 && !!c, await readSpots(page))

    await pan(page)
    await zoomSteps(page, 1)
    const want = await centerNow(page)
    check('O5 (준비) 다른 화면', farSpot(want, a1), { want, a1 })
    await noticeGone(page)
    const a2 = await register(page, fx.hash, 'A')
    const n = await waitNotice(page, msgSaved('A'))
    check('O5 같은 글자를 다시 등록 = 새 화면으로 덮어씀', sameSpot(a2, want) && a2.t > a1.t, { a1, a2, want })
    check(`O5 덮어쓸 때도 알림 "${msgSaved('A')}"(되묻지 않음)`, n.ok, n.seen)
    check('O5 글자는 A·C 둘뿐, C는 그대로', (await lettersOf(page, fx.hash)).join() === 'A,C' && JSON.stringify(await spotOf(page, fx.hash, 'C')) === JSON.stringify(c), await readSpots(page))
    await goTo(page, fx)
    await jump(page, 'A')
    const r = await arrives(page, a2)
    check('O5 Ctrl+Alt+A = 덮어쓴 화면으로', r.ok, r)

    // 지우기
    check('O5 (준비) 등록 모드', await enterSpot(page))
    const m = await ui(page)
    check('O5 알약 칩 = A·C', m.chips.join() === 'A,C', brief(m))
    await look(page, 'o5-pill-AC')
    await noticeGone(page)
    await page.locator('[data-spot-del="A"]').click()
    const nd = await waitNotice(page, msgDeleted('A'))
    await sleep(300)
    const d = await ui(page)
    check('O5 × 누름 = storage에서 A 지워짐', (await spotOf(page, fx.hash, 'A')) === null, await readSpots(page))
    check(`O5 알림 "${msgDeleted('A')}"`, nd.ok, nd.seen)
    check('O5 A 칩 사라지고 C 칩 남음', d.chips.join() === 'C', brief(d))
    check('O5 지운 뒤에도 등록 모드 유지', d.spot, brief(d))
    check('O5 C는 그대로', JSON.stringify(await spotOf(page, fx.hash, 'C')) === JSON.stringify(c), await readSpots(page))
    // 모드가 유지되므로 바로 다시 등록 가능
    await page.keyboard.press('KeyD')
    check('O5 지운 뒤 이어서 글자 = 등록', !!(await waitFor(() => spotOf(page, fx.hash, 'D'), 3000)), await readSpots(page))
    await waitUi(page, (v) => !v.spot, 2000)
    await noticeGone(page)
    const st = await stays(page, () => jump(page, 'A'))
    const nn = await waitNotice(page, msgNone('A'))
    check('O5 지운 글자로 이동 = "없음" 알림, 카메라 그대로', st.ok && nn.ok, { ...st, notice: nn.seen })
  })

  await step('O6(등록 안 된 글자): 터미널 밖 = 알림 + 카메라 그대로', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '40,20,0.9')
    await noticeGone(page)
    const st = await stays(page, () => jump(page, 'B'))
    const n = await waitNotice(page, msgNone('B'))
    check(`O6 Ctrl+Alt+B = 알림 "${msgNone('B')}"`, n.ok, n.seen)
    check('O6 카메라 그대로', st.ok, st)
    check('O6 아무것도 저장 안 됨', (await rawSpots(page)) === null, await rawSpots(page))
    await register(page, fx.hash, 'A')
    await noticeGone(page)
    const st2 = await stays(page, () => jump(page, 'Q'))
    const n2 = await waitNotice(page, msgNone('Q'))
    check('O6 다른 글자를 등록한 뒤에도 안 된 글자는 "없음" + 카메라 그대로', st2.ok && n2.ok, { ...st2, notice: n2.seen })
  })

  await step('O7(터미널·입력칸 포커스)', async () => {
    const fx = await mkFix('f11-term', { term: true })
    const { uid } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'O7')
    check('O7 (준비) raw 모드 python(받은 바이트를 찍음)', await startRaw(page, uid))

    const want = await centerNow(page)
    let s10
    const got = await bytes(page, uid, async () => {
      ;[s10] = await holdKey(page, 'Control', 1050, [1000])
      await waitUi(page, (v) => v.spot, 2500)
    }, 0)
    const m = await ui(page)
    check('O7 터미널 포커스에서도 Ctrl 게이지 ready -> 떼면 등록 모드', s10.gauge === 'ctrl' && s10.ready && m.spot, { held: brief(s10), after: brief(m) })
    check('O7 등록 모드에서는 터미널 포커스를 풂', (await focusedUid(page)) === null, brief(m))
    check('O7 여기까지 터미널에 간 것 없음', got === '', got)

    await noticeGone(page)
    const gz = await bytes(page, uid, () => page.keyboard.press('KeyZ'), 0)
    const z = await spotOf(page, fx.hash, 'Z')
    check('O7 등록 모드의 z = 터미널에 안 들어감', gz === '', gz)
    check('O7 Z에 화면 등록됨', sameSpot(z, want), { z, want })
    check(`O7 알림 "${msgSaved('Z')}"`, (await waitNotice(page, msgSaved('Z'), 1500)).ok, (await ui(page)).notice)
    check('O7 모드가 끝나면 포커스가 그 터미널로 돌아옴', (await focusedUid(page)) === uid, { focused: await focusedUid(page), ...brief(await ui(page)) })
    const back = await bytes(page, uid, () => page.keyboard.press('KeyZ'), 1)
    check('O7 (대조) 돌아온 뒤 친 z는 터미널에 들어감(7a)', back === '7a', back)

    // Esc로 끝냄 = Esc는 터미널로 안 감, 포커스 복귀
    check('O7 (준비) 등록 모드', await enterSpot(page))
    const ge = await bytes(page, uid, () => page.keyboard.press('Escape'), 0)
    check('O7 등록 모드의 Esc = 터미널에 안 감(1b 없음)', ge === '', ge)
    check('O7 Esc 뒤 포커스가 터미널로', !(await ui(page)).spot && (await focusedUid(page)) === uid, { focused: await focusedUid(page), ...brief(await ui(page)) })
    // OQ11(등록 모드의 다른 키) 안 B(12-07 사용자): 글자가 아닌 키는 막고 모드만 끝냄, 포커스는 터미널로 돌아옴
    check('O7 (준비) 등록 모드', await enterSpot(page))
    const g1 = await bytes(page, uid, () => page.keyboard.press('Digit1'), 0)
    check('O7 터미널에서 연 등록 모드를 다른 키(1)로 끝내면 그 1은 터미널에 안 들어감', g1 === '', g1)
    check('O7 그때도 모드 끝 + 포커스 터미널', !(await ui(page)).spot && (await focusedUid(page)) === uid, { focused: await focusedUid(page), ...brief(await ui(page)) })
    for (const [key, name, code] of [['Enter', 'Enter', '줄바꿈 0d'], ['Shift+KeyB', 'Shift+B', '글자 42']]) {
      check('O7 (준비) 등록 모드', await enterSpot(page))
      const gk = await bytes(page, uid, () => page.keyboard.press(key), 0)
      const end = await ui(page)
      check(`O7 등록 모드를 ${name}로 끝내면 터미널에 안 감(${code} 없음) + 모드 끝 + 포커스 터미널`, gk === '' && !end.spot && (await focusedUid(page)) === uid, { bytes: gk, focused: await focusedUid(page), ...brief(end) })
    }
    check('O7 Shift+B는 등록도 안 됨', (await spotOf(page, fx.hash, 'B')) === null, await readSpots(page))

    // 등록된 글자 = 탁자가 가져감
    await wheelAway(page)
    const away = await centerNow(page)
    check('O7 (준비) 포커스를 둔 채 화면을 바꿈', farSpot(away, z) && (await focusedUid(page)) === uid, { away, z, focused: await focusedUid(page) })
    await noticeGone(page)
    let r
    const gj = await bytes(page, uid, async () => {
      await jump(page, 'Z')
      r = await arrives(page, z)
    }, 0)
    check('O7 터미널 포커스의 Ctrl+Alt+Z(등록됨) = 탁자 이동', r.ok, r)
    check('O7 그때 터미널에 아무것도 안 감', gj === '', gj)
    check('O7 이동 뒤에도 포커스는 터미널', (await focusedUid(page)) === uid, { focused: await focusedUid(page) })

    // OQ11 예외: 등록 모드의 Ctrl+Alt 조합 = 모드 끝 + 탁자 단축키로 처리
    await wheelAway(page)
    check('O7 (준비) 다시 다른 화면 + 등록 모드', farSpot(await centerNow(page), z) && (await enterSpot(page)), { now: await centerNow(page), z })
    let rm
    const gm = await bytes(page, uid, async () => {
      await jump(page, 'Z')
      rm = await arrives(page, z)
    }, 0)
    const em = await ui(page)
    check('O7 등록 모드의 Ctrl+Alt+Z = 모드 끝 + 저장 화면으로 이동', rm.ok && !em.spot, { ...rm, ...brief(em) })
    check('O7 그때 터미널에 안 가고 포커스 터미널', gm === '' && (await focusedUid(page)) === uid, { bytes: gm, focused: await focusedUid(page) })

    // 등록 안 된 글자 = 터미널로
    await noticeGone(page)
    let st
    const gq = await bytes(page, uid, async () => {
      st = await stays(page, () => jump(page, 'Q'))
    }, 2)
    check('O7 터미널의 Ctrl+Alt+Q(등록 안 됨) = 알림 없음', !(await ui(page)).notice, (await ui(page)).notice)
    check('O7 카메라 그대로', st.ok, st)
    check('O7 그 키는 터미널로 감(1b 11)', gq === '1b 11', gq)

    // Ctrl 길게 누른 채 C
    const gc = await bytes(page, uid, async () => {
      const t = Date.now()
      await page.keyboard.down('Control')
      await sleepTo(t + 1000)
      await page.keyboard.press('KeyC')
      await page.keyboard.up('Control')
    }, 1)
    await sleep(300)
    check('O7 Ctrl 1초 누른 채 C = 등록 모드 없음', noMode(await ui(page)), brief(await ui(page)))
    check('O7 Ctrl+C가 터미널에 감(03)', gc === '03', gc)
    await stopRaw(page, uid)

    // 실행 중 명령 끊기
    const prompts = async () => ((await termText(page, uid)) ?? '').split('f4$').length - 1
    await page.keyboard.type('sleep 30')
    await page.keyboard.press('Enter')
    await sleep(700)
    const n0 = await prompts()
    const t = Date.now()
    await page.keyboard.down('Control')
    await sleepTo(t + 1000)
    await page.keyboard.press('KeyC')
    await page.keyboard.up('Control')
    const stopped = await waitFor(async () => (await prompts()) > n0, 5000)
    check('O7 sleep 30 중 Ctrl 길게 + C = 명령이 끊겨 프롬프트 복귀', !!stopped && noMode(await ui(page)), { prompts: [n0, await prompts()], tail: ((await termText(page, uid)) ?? '').slice(-80) })

    // 입력칸(터미널 아님)
    await addInput(page)
    check('O7 (준비) 입력칸 포커스에서 Ctrl 길게 = 등록 모드', await enterSpot(page), brief(await ui(page)))
    check('O7 입력칸 포커스를 풂', (await ui(page)).active !== 'f11-input', brief(await ui(page)))
    await page.keyboard.press('KeyX')
    const x = await waitFor(() => spotOf(page, fx.hash, 'X'), 3000)
    await waitUi(page, (v) => !v.spot, 2000)
    await sleep(200)
    check('O7 등록 글자 x가 입력칸에 안 들어감 + 등록됨', !!x && (await inputValue(page)) === '', { value: await inputValue(page), x })
    check('O7 모드가 끝나면 포커스가 그 입력칸으로', (await ui(page)).active === 'f11-input', brief(await ui(page)))
    check('O7 (준비) 입력칸에서 다시 등록 모드', await enterSpot(page), brief(await ui(page)))
    await page.keyboard.press('Digit1')
    await waitUi(page, (v) => !v.spot, 2000)
    await sleep(300)
    const ei = await ui(page)
    check('O7 입력칸에서 연 등록 모드를 1로 끝내면 값에 안 들어감 + 포커스 입력칸', !ei.spot && (await inputValue(page)) === '' && ei.active === 'f11-input', { value: await inputValue(page), ...brief(ei) })
  })

  await step('O8(단축키 끈 터미널): 등록 모드도 이동도 안 받음', async () => {
    const fx = await mkFix('f11-off', { term: true })
    const { uid } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    const a = await register(page, fx.hash, 'A')
    check('O8 (준비) A 저장', !!a, await readSpots(page))
    await page.evaluate(([k, u]) => localStorage.setItem(k, JSON.stringify([u])), [KEYSOFF, uid])
    await goTo(page, fx, '0,0,0.8')
    check('O8 (준비) 저장 화면과 다른 화면', farSpot(await centerNow(page), a), { now: await centerNow(page), a })
    await clickTerm(page, fx, 'O8')
    check('O8 (준비) 단축키 끄기가 켜짐(머리 띠 단추 aria-pressed)', (await page.locator(`${item(fx.term.id)} [data-act="keys"]`).getAttribute('aria-pressed')) === 'true')
    check('O8 (준비) raw 모드', await startRaw(page, uid))

    let s4, s10
    const g = await bytes(page, uid, async () => {
      ;[s4, s10] = await holdKey(page, 'Control', 1100, [450, 1000])
    }, 0)
    await sleep(300)
    const after = await ui(page)
    check('O8 Ctrl 길게 = 게이지 없음', !s4.gauge && !s10.gauge, { at450: brief(s4), at1000: brief(s10) })
    check('O8 떼도 등록 모드 없음, 포커스 그대로', noMode(after) && (await focusedUid(page)) === uid, { ...brief(after), focused: await focusedUid(page) })
    check('O8 터미널에 간 것 없음(Ctrl만)', g === '', g)

    await noticeGone(page)
    let st
    const gj = await bytes(page, uid, async () => {
      st = await stays(page, () => jump(page, 'A'))
    }, 2)
    check('O8 Ctrl+Alt+A(등록됨) = 카메라 그대로', st.ok, st)
    check('O8 알림 없음', !(await ui(page)).notice, (await ui(page)).notice)
    check('O8 그 키는 터미널로 감(1b 01)', gj === '1b 01', gj)

    const [h4] = await holdKey(page, 'Shift', 1100, [1000])
    await sleep(300)
    check('O8 단축키 끈 터미널의 Shift 길게도 안 받음(지금 규칙 유지)', !h4.gauge && noMode(await ui(page)), { held: brief(h4), after: brief(await ui(page)) })
    await stopRaw(page, uid)

    // 대조: 포커스를 풀면 탁자가 받음
    await page.evaluate(() => document.activeElement?.blur())
    await jump(page, 'A')
    const r = await arrives(page, a)
    check('O8 (대조) 터미널 밖에서는 Ctrl+Alt+A = 이동', r.ok, r)
  })

  await step('O9(탁자별): 다른 탁자는 그 탁자 것만', async () => {
    const one = await plainFix()
    const two = await mkFix('f11-other')
    const page = await open()
    await goTo(page, one, '-60,30,1')
    const a1 = await register(page, one.hash, 'A')
    check('O9 (준비) 첫 탁자에 A', !!a1, await readSpots(page))

    await goTo(page, two, '120,90,0.75')
    await noticeGone(page)
    const st = await stays(page, () => jump(page, 'A'))
    const n = await waitNotice(page, msgNone('A'))
    check('O9 다른 탁자의 Ctrl+Alt+A = "A에 등록된 화면 없음"', n.ok, n.seen)
    check('O9 카메라 그대로', st.ok, st)
    check('O9 (준비) 다른 탁자 등록 모드', await enterSpot(page))
    check('O9 다른 탁자의 등록 알약에는 첫 탁자 칩이 없음', (await ui(page)).chips.length === 0, brief(await ui(page)))
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.spot, 2000)

    const a2 = await register(page, two.hash, 'A')
    check('O9 다른 탁자에 A 등록 = 그 hash 아래', !!a2 && farSpot(a2, a1), { a1, a2 })
    check('O9 첫 탁자의 A는 그대로', JSON.stringify(await spotOf(page, one.hash, 'A')) === JSON.stringify(a1), await readSpots(page))

    // 새로고침 없이 탁자를 바꿔도(앱 안 이동) 지금 탁자 것으로
    await page.evaluate((to) => {
      history.pushState({}, '', to)
      dispatchEvent(new PopStateEvent('popstate'))
    }, `/b/${one.hash}`)
    const moved = await waitFor(async () => (await page.locator(item(one.folders[0])).count()) === 1, 8000)
    if (!moved) info('앱 안 탁자 이동 흉내(pushState+popstate)가 안 먹어 주소로 다시 엶')
    if (!moved) await goTo(page, one)
    await settleCam(page)
    await sleep(300)
    if (!farSpot(await centerNow(page), a1)) await zoomSteps(page, 2)
    check('O9 (준비) 첫 탁자의 지금 화면 != 저장한 A', farSpot(await centerNow(page), a1), { now: await centerNow(page), a1 })
    await jump(page, 'A')
    const r1 = await arrives(page, a1)
    check('O9 첫 탁자로 돌아오면 Ctrl+Alt+A = 첫 탁자의 A', r1.ok, r1)

    // `/` = 기본 탁자: 그 탁자 hash로 저장되고 /b/:hash에서도 같음
    const mine = await A().must('GET', '/boards')
    const list = Array.isArray(mine) ? mine : (mine.mine ?? mine.boards ?? [])
    const def = list.find((b) => b.isDefault)
    if (!check('O9 (준비) 기본 탁자 hash', !!def?.hash, mine)) return
    await page.goto(`${WEB_URL}/?cam=50,60,0.9`)
    await page.waitForSelector('[data-board-world]', { timeout: 20000, state: 'attached' }) // 크기 0인 층이라 'visible'로는 안 잡힘
    await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
    await settleCam(page)
    await sleep(400)
    const d = await register(page, def.hash, 'D')
    check('O9 `/`에서 등록 = 기본 탁자 hash 아래에 저장', !!d, await readSpots(page))
    await page.goto(`${WEB_URL}/b/${def.hash}?cam=0,0,1`)
    await page.waitForSelector('[data-board-world]', { timeout: 20000, state: 'attached' }) // 크기 0인 층이라 'visible'로는 안 잡힘
    await settleCam(page)
    await sleep(400)
    await jump(page, 'D')
    const rd = await arrives(page, d)
    check('O9 /b/<기본 hash>의 Ctrl+Alt+D = `/`에서 등록한 화면', rd.ok, rd)
  })

  await step('O10(창 크기): 크기가 달라도 가운데 지점·배율이 같음', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '-60,30,0.9')
    const a = await register(page, fx.hash, 'A')
    check('O10 (준비) 1280x800에서 A 저장', !!a, await readSpots(page))
    for (const [w, h] of [[1024, 700], [1600, 1000]]) {
      await page.setViewportSize({ width: w, height: h })
      await sleep(500)
      await settleCam(page)
      await pan(page, -200, -120)
      check(`O10 (준비) ${w}x${h}에서 다른 화면`, farSpot(await centerNow(page), a), { now: await centerNow(page), a })
      await jump(page, 'A')
      const r = await arrives(page, a)
      check(`O10 ${w}x${h}에서 Ctrl+Alt+A = 가운데·배율 같음`, r.ok, r)
    }
  })

  await step('O11(새로고침 뒤)', async () => {
    const fx = await plainFix()
    const page = await open()
    await goTo(page, fx, '-60,30,1')
    const a = await register(page, fx.hash, 'A')
    check('O11 (준비) A 저장', !!a, await readSpots(page))
    await pan(page)
    await zoomSteps(page, 1)
    await sleep(500) // 주소의 ?cam= 반영
    await page.reload()
    await ready(page, fx)
    check('O11 (준비) 새로고침 뒤 다른 화면', farSpot(await centerNow(page), a), { now: await centerNow(page), a })
    await jump(page, 'A')
    const r = await arrives(page, a)
    check('O11 새로고침 뒤에도 Ctrl+Alt+A 이동', r.ok, r)
    check('O11 (준비) 등록 모드', await enterSpot(page))
    check('O11 새로고침 뒤 알약에 A 칩', (await ui(page)).chips.join() === 'A', brief(await ui(page)))

    // 저장 모양 약속대로 직접 써 넣은 값도 읽음
    const k = { x: 640, y: 300, s: 1.25, t: Date.now() }
    await page.evaluate(([key, hash, v]) => localStorage.setItem(key, JSON.stringify({ [hash]: { K: v } })), [KEY, fx.hash, k])
    await goTo(page, fx)
    await jump(page, 'K')
    const rk = await arrives(page, k)
    check('O11 storage에 약속 모양으로 써 넣은 K로도 이동', rk.ok, rk)
  })

  await step('O12(입력 중 Shift, OQ8): 터미널·입력칸 = 떼는 순간 전환', async () => {
    const fx = await mkFix('f11-shift', { term: true })
    const { uid } = fx.term
    const page = await open()
    await goTo(page, fx, '30,10,1')
    await clickTerm(page, fx, 'O12')
    check('O12 (준비) raw 모드', await startRaw(page, uid))

    let s4, s10, s14
    const g = await bytes(page, uid, async () => {
      ;[s4, s10, s14] = await holdKey(page, 'Shift', 1500, [450, 1000, 1400])
      await waitUi(page, (v) => v.sel, 2500)
    }, 0)
    const m = await ui(page)
    check('O12 터미널 Shift 0.45초: 게이지 shift, ready 없음', s4.gauge === 'shift' && !s4.ready && !s4.sel, brief(s4))
    check('O12 1초: data-hold-ready + "떼면", 아직 선택 모드 아님', s10.gauge === 'shift' && s10.ready && s10.gaugeText.includes('떼면') && !s10.sel, brief(s10))
    check('O12 누르고 있는 동안(1.4초)은 안 바뀜', s14.ready && !s14.sel, brief(s14))
    check('O12 떼면 선택 모드 [data-sel-pill]', m.sel && !m.gauge, brief(m))
    check('O12 터미널에 간 것 없음', g === '', g)
    const ge = await bytes(page, uid, () => page.keyboard.press('Escape'), 0)
    check('O12 Esc = 선택 모드 끝, 포커스가 터미널로', ge === '' && !(await ui(page)).sel && (await focusedUid(page)) === uid, { bytes: ge, focused: await focusedUid(page), ...brief(await ui(page)) })

    // 다 찬 뒤 글자 = 취소 + 대문자 입력
    let full, mid
    const ga = await bytes(page, uid, async () => {
      const t = Date.now()
      await page.keyboard.down('Shift')
      await sleepTo(t + 1000)
      full = await ui(page)
      await page.keyboard.press('KeyA')
      await sleep(150)
      mid = await ui(page)
      await page.keyboard.up('Shift')
    }, 1)
    await sleep(300)
    check('O12 (대조) A를 치기 전에는 ready', full.gauge === 'shift' && full.ready, brief(full))
    check('O12 Shift 1초 누른 채 A = 게이지 취소', !mid.gauge && !mid.sel, brief(mid))
    check('O12 떼도 선택 모드 안 켜짐', noMode(await ui(page)), brief(await ui(page)))
    check('O12 대문자 A가 터미널에 입력됨(41)', ga === '41', ga)
    // 다 차기 전 글자
    const gb = await bytes(page, uid, async () => {
      const t = Date.now()
      await page.keyboard.down('Shift')
      await sleepTo(t + 300)
      await page.keyboard.press('KeyB')
      await sleepTo(t + 1100)
      await page.keyboard.up('Shift')
    }, 1)
    await sleep(300)
    check('O12 다 차기 전 B = 대문자 B 입력(42), 모드 없음', gb === '42' && noMode(await ui(page)), { gb, ...brief(await ui(page)) })
    // 다 차기 전에 뗌
    await holdKey(page, 'Shift', 500)
    await sleep(900)
    check('O12 터미널에서 0.5초에 떼면 아무 일 없음', noMode(await ui(page)), brief(await ui(page)))
    // 한글 조합(찾음-O1(한글 Shift)): 글자 keydown 없이 조합·입력
    let h
    const gh = await bytes(page, uid, async () => {
      h = await holdThenIme(page, 'Shift')
    }, 3)
    check('O12 (대조) 터미널: 조합 전 ready, 흉내는 keydown 없이 compositionstart·input', h.full.gauge === 'shift' && h.full.ready && imeShape(h.events), { full: brief(h.full), events: h.events })
    check('O12 터미널 Shift 다 찬 뒤 한글 조합 = 게이지 취소(글자 키를 떼기 전)', noMode(h.mid), brief(h.mid))
    check('O12 터미널: Shift를 떼도 선택 모드 안 켜짐 + 포커스 그대로', noMode(h.after) && noMode(h.end) && (await focusedUid(page)) === uid, { after: brief(h.after), end: brief(h.end), focused: await focusedUid(page) })
    check(`O12 터미널에 한글 글자가 들어감(${IME_HEX})`, gh === IME_HEX, gh)

    // Alt는 입력 중이어도 다 차는 순간
    const [a10] = await holdKey(page, 'Alt', 1300, [1050])
    check('O12 터미널 Alt = 지금처럼 떼기 전(1.05초)에 카메라 모드', a10.cam && !a10.gauge, brief(a10))
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.cam, 2000)
    await stopRaw(page, uid)

    // 입력칸
    await goTo(page, fx, '30,10,1')
    // 실제 제품 입력칸(폴더 카드 경로)에서 한글 조합
    const path = await openPathInput(page, fx.folders[0])
    check('O12 (준비) 폴더 카드 경로 입력칸 포커스', await isFocused(path))
    const old = await path.inputValue()
    const p = await holdThenIme(page, 'Shift')
    const val = await path.inputValue().catch(() => null)
    check('O12 (대조) 경로 입력칸: 조합 전 ready, 흉내는 keydown 없이 compositionstart·input', p.full.gauge === 'shift' && p.full.ready && imeShape(p.events), { full: brief(p.full), events: p.events })
    check('O12 경로 입력칸 Shift 다 찬 뒤 한글 조합 = 게이지 취소(글자 키를 떼기 전)', noMode(p.mid), brief(p.mid))
    check('O12 경로 입력칸: Shift를 떼도 선택 모드 안 켜짐 + 포커스 그대로', noMode(p.after) && noMode(p.end) && (await isFocused(path)), { after: brief(p.after), end: brief(p.end), focused: await isFocused(path) })
    check('O12 경로 입력칸에 한글 글자가 들어감', val === old + IME, { old, val })
    await path.press('Escape')
    await addInput(page)
    const [i10] = await holdKey(page, 'Shift', 1100, [1000])
    const on = await waitUi(page, (v) => v.sel, 2500)
    check('O12 입력칸 Shift 1초: ready·아직 아님 -> 떼면 선택 모드', i10.gauge === 'shift' && i10.ready && !i10.sel && !!on, { held: brief(i10), after: brief(await ui(page)) })
    await page.keyboard.press('Escape')
    await waitUi(page, (v) => !v.sel, 2000)
    check('O12 선택 모드를 끄면 포커스가 입력칸으로', (await ui(page)).active === 'f11-input', brief(await ui(page)))
    await clearInput(page)
    await page.locator('#f11-input').focus()
    const t = Date.now()
    await page.keyboard.down('Shift')
    await sleepTo(t + 1000)
    await page.keyboard.press('KeyA')
    await page.keyboard.up('Shift')
    await sleep(400)
    check('O12 입력칸에서 Shift 1초 누른 채 A = 대문자 A 입력, 선택 모드 안 켜짐', (await inputValue(page)) === 'A' && noMode(await ui(page)), { value: await inputValue(page), ...brief(await ui(page)) })

    // 입력 중이 아니면 지금처럼 다 차는 순간
    await page.evaluate(() => document.getElementById('f11-input')?.remove())
    await page.evaluate(() => document.activeElement?.blur())
    const [n10] = await holdKey(page, 'Shift', 1300, [1050])
    check('O12 입력 중이 아니면 Shift는 떼기 전(1.05초)에 선택 모드', n10.sel && !n10.gauge, brief(n10))
    await sleep(300)
    check('O12 그 누름을 떼도 선택 모드 그대로(다시 안 뒤집힘)', (await ui(page)).sel, brief(await ui(page)))
  })

  await step('O13(적용 범위): 관리 탁자에는 없음', async () => {
    const page = await open()
    for (const path of ['/devices', '/admin']) {
      await page.goto(WEB_URL + path)
      await page.waitForSelector('[data-board-host]', { timeout: 20000 })
      await sleep(1000)
      const [s10] = await holdKey(page, 'Control', 1100, [1000])
      await sleep(400)
      const s = await ui(page)
      check(`O13 ${path}: Ctrl 길게 = 게이지·등록 알약 없음`, !s10.gauge && !s.gauge && !s.spot, { held: brief(s10), after: brief(s) })
      await noticeGone(page)
      await jump(page, 'A')
      await sleep(600)
      check(`O13 ${path}: Ctrl+Alt+A에 "등록된 화면 없음" 알림 없음`, !(await ui(page)).notice.includes(msgNone('A')), (await ui(page)).notice)
    }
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
  console.log(`환경: desk pid ${env.deskPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 순서 의존: a가 첫 회원(관리자). 상한을 올린 뒤 로그인해야 함
  const first = await env.makeUser('f11chk-a')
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

  setGroup('O')
  console.log('\n=== O (화면 글자 등록) ===')
  try {
    await gO()
  } catch (e) {
    check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
  }
  await closeAll()

  setGroup('error')
  console.log('\n=== error (오류) ===')
  // 콘솔 오류는 어느 묶음이든(setup·O) 전부 봄
  const bad = unexpectedErrors()
  for (const e of bad) console.log(`    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`)
  check('콘솔 오류 없음(로그인 전 401 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 200)} ${e.url}`).join(''))
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.deskLogProblems()
  check('desk 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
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
