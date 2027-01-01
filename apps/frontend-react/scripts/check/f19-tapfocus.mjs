// F19 시험: 탭 포커스(TF, 2026-12-27) — 고르지 않은 카드의 몸통은 끌기 = 화면 이동·탭 = 뗄 때 고름, 고른 카드는 예전 그대로, 잘린 카드는 탭 뒤 다 보이게. 약속 = vault REF-tap-focus.md
// 격리 환경(임시 DB + supervisor 5051 + 시험용 worker f4-chk + vite 5062, f4-env.mjs). 개발 서버·8013은 안 건드림. 다른 화면 시험과 동시에 돌리지 않음
// 실행: node scripts/check/f19-tapfocus.mjs   환경변수: ONLY=drag,tap,same,reveal,big,touch,mode,admin,fix SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 핵심(포커스·글자 선택·스크롤·click이 막히는지)은 진짜 입력(page.mouse, CDP Input.dispatchTouchEvent)으로만 확인. 판정은 화면(data-* 속성·DOM 포커스·카메라)으로만. 스크린샷 = out/f19/
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB, MAIN, PW, WEB_URL, dbExists, makeFixtures, mkNode, startEnv } from './f4-env.mjs'
import { psql } from './f2-env.mjs'
import { ERR, FIVE, T, allow, camOf, loginUI, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { focusedUid, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f19')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f))
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const VIEW = { width: 1400, height: 900 }
const BOTTOM = 32 // 약속(12-27 밤): 잘린 카드를 옮길 때 화면 px 여백 = 옆·위 0, 아래 32. 화면보다 긴 축은 빈 곳이 없어질 만큼만

// ===== 결과 =====
const results = []
const extras = [] // (약속 밖)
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
async function open({ touch = false, viewport = VIEW, init } = {}) {
  const ctx = await T.browser.newContext({ viewport, locale: 'ko-KR', storageState: T.state, ...(touch && { hasTouch: true, isMobile: true }) })
  CTXS.push(ctx)
  if (init) await ctx.addInitScript(init.fn, init.arg)
  const page = watch(await ctx.newPage(), touch ? 'touch' : 'pc')
  page.setDefaultTimeout(10000)
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
async function step(name, fn, limit = 90_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
    await within(focus?.keyboard.up('Shift').catch(() => {}), 2000)
    await within(focus?.mouse.up().catch(() => {}), 2000)
  }
  await closeAll()
}

// ===== API =====
const must = (m, p, b) => T.A.must(m, p, b)
const newBoard = async (name) => (await must('POST', '/boards', { name })).hash
const cardsOf = async (hash) => (await must('GET', `/boards/${hash}`)).cards
const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
async function mkCard(hash, body, place) {
  const c = await must('POST', `/boards/${hash}/cards`, body)
  await patchCard(c.id, place)
  return c.id
}
async function rootCard(hash, place) {
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, place)
  return root.id
}
const serverCard = async (hash, id) => (await cardsOf(hash)).find((c) => c.id === id)
// 폴더 안으로 들어간 것은 서버에 남음 -> 처음 폴더로 되돌림
const resetFolder = (id) => must('POST', `/cards/${id}/go`, { nodeId: S.dirNode })

// ===== 화면 도우미 =====
const item = (id) => `[data-board-item="${id}"]`
const rect = (page, sel) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  }, sel)
const ctr = (r, fx = 0.5, fy = 0.5) => ({ x: r.x + r.w * fx, y: r.y + r.h * fy })
const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const sameCam = (a, b, tol = 0.8) => near(a.s, b.s, 0.001) && near(a.tx, b.tx, tol) && near(a.ty, b.ty, tol)
const delta = (a, b) => ({ dx: b.tx - a.tx, dy: b.ty - a.ty, ds: b.s - a.s })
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
const noSel = async (page) => (await selected(page)).length === 0
// 포커스가 있는 요소
const activeInfo = (page) =>
  page.evaluate(() => {
    const a = document.activeElement
    return { tag: a?.tagName ?? null, label: a?.getAttribute('aria-label') ?? null, item: a?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null, body: a === document.body }
  })
const domSel = (page) => page.evaluate(() => String(window.getSelection() ?? ''))
// 카드 요소에 직접 거는 기록(보드 host capture가 먹은 click은 여기까지 안 옴) + window 기록(dragstart·contextmenu)
const watchEvents = (page) =>
  page.evaluate(() => {
    window.__ev = []
    for (const el of document.querySelectorAll('[data-board-item]')) {
      if (el.__on) continue
      el.__on = true
      for (const t of ['click', 'dblclick', 'mousedown', 'pointerdown']) el.addEventListener(t, () => window.__ev.push({ type: t, item: el.getAttribute('data-board-item') }), true)
    }
    if (window.__winOn) return
    window.__winOn = true
    for (const t of ['dragstart', 'pointercancel']) window.addEventListener(t, () => window.__ev.push({ type: t, item: null }), true)
    window.addEventListener('contextmenu', (e) => setTimeout(() => window.__ev.push({ type: 'contextmenu', item: null, prevented: e.defaultPrevented }), 0), true)
    new MutationObserver(() => document.querySelector('[data-drag-chip]') && window.__ev.push({ type: 'chip', item: null })).observe(document.body, { subtree: true, childList: true })
  })
const events = (page) => page.evaluate(() => window.__ev.map((e) => ({ ...e })))
const eventTypes = async (page) => [...new Set((await events(page)).map((e) => e.type))]
const scrollTopOf = (page, id) => page.evaluate((s) => document.querySelector(s)?.scrollTop ?? null, `${item(id)} [data-board-scroll]:has([data-dir-grid])`)

// 화면 안에 다 보이는 디렉토리 칸의 가운데 점(min = 왼쪽에서 최소 거리)
const cellPoints = (page, id) =>
  page.evaluate(
    ([sel, W, H]) => {
      const out = []
      for (const c of document.querySelectorAll(`${sel} [data-dir-cell]`)) {
        const r = c.getBoundingClientRect()
        const sc = c.closest('[data-board-scroll]').getBoundingClientRect()
        const x = r.x + r.width / 2, y = r.y + r.height * 0.55
        if (x > 8 && x < W - 8 && y > 8 && y < H - 90 && y > sc.y + 4 && y < sc.bottom - 4) out.push({ x, y, name: c.querySelector('.dg-box > span[title]')?.textContent ?? '' })
      }
      return out
    },
    [item(id), page.viewportSize().width, page.viewportSize().height],
  )
async function cellAt(page, id, n = 0) {
  const list = await cellPoints(page, id)
  if (!list[n]) throw new Error(`화면에 보이는 칸이 없음(카드 ${id}, ${n}번째, ${list.length}개)`)
  return list[n]
}
const names = (page, id) => page.locator(`${item(id)} [data-dir-cell] .dg-box > span[title]`).allTextContents()
const focusedCells = (page, id) => page.locator(`${item(id)} [data-dir-cell][data-focused]`).count()
const checkedCells = (page, id) => page.locator(`${item(id)} [data-dir-cell][data-checked]`).count()
const liftedCells = (page, id) => page.locator(`${item(id)} [data-drag="lifted"]`).count()

// 목록 아래쪽 칸을 보이는 자리로 올린 뒤(프로그램 스크롤, 고름은 안 바뀜) 그 칸의 누를 점
async function entryPoint(page, id, suffix) {
  const loc = page.locator(`${item(id)} [data-entry-path$="${suffix}"]`)
  await loc.evaluate((e) => e.scrollIntoView({ block: 'nearest' }))
  await sleep(150)
  const b = await loc.boundingBox()
  const p = { x: b.x + b.width / 2, y: b.y + b.height * 0.6 }
  if (!(await page.evaluate(({ x, y, id }) => !!document.elementFromPoint(x, y)?.closest(`[data-board-item="${id}"] [data-dir-cell]`), { ...p, id }))) throw new Error(`칸 ${suffix}의 누를 점이 가려짐`)
  return p
}

// 카드·알약이 없는 빈 바탕 점
const blankPoint = (page) =>
  page.evaluate(() => {
    const free = (x, y) => {
      const h = document.elementFromPoint(x, y)
      return !!h?.closest('[data-board-host]') && !h.closest('[data-board-item], [data-board-ui]')
    }
    for (let y = innerHeight - 100; y > 40; y -= 24)
      for (let x = innerWidth - 24; x > 24; x -= 24) if ([[0, 0], [-16, 0], [16, 0], [0, -16], [0, 16]].every(([dx, dy]) => free(x + dx, y + dy))) return { x, y }
    return null
  })

// ===== 마우스 =====
async function mdrag(page, from, d, { steps = 12, pause = 18, hold = 170, during, button = 'left' } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down({ button })
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (d.x * i) / steps, from.y + (d.y * i) / steps)
    await sleep(pause)
    if (during && i === Math.ceil(steps / 2)) await during()
  }
  await sleep(hold) // 멈춘 뒤 뗌 = 관성 없음
  await page.mouse.up({ button })
  await sleep(150)
  return settleCam(page)
}
const click = async (page, p, ms = 0) => {
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  if (ms) await sleep(ms)
  await page.mouse.up()
}
// 응답을 기다리지 않고 이어 보냄(첫 탭 뒤 렌더로 다음 입력이 늦게 만들어지면 두 click 간격이 300ms를 넘음, f6-cardtouch와 같은 방식)
const dblclick = async (page, p) => {
  await page.mouse.move(p.x, p.y)
  const sent = [page.mouse.down(), page.mouse.up()]
  await sleep(60)
  sent.push(page.mouse.down(), page.mouse.up())
  await Promise.all(sent)
}

// ===== 손가락(CDP 실제 터치) =====
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i })) })
  return {
    start: (...pts) => send('touchStart', pts),
    move: (...pts) => send('touchMove', pts),
    end: (...pts) => send('touchEnd', pts),
    async tap(p, ms = 50) {
      await send('touchStart', [p])
      await sleep(ms)
      await send('touchEnd', [])
    },
    async swipe(from, d, { steps = 12, pause = 18, hold = 220, during } = {}) {
      await send('touchStart', [from])
      await sleep(30)
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [{ x: from.x + (d.x * i) / steps, y: from.y + (d.y * i) / steps }])
        await sleep(pause)
        if (during && i === Math.ceil(steps / 2)) await during()
      }
      await sleep(hold) // 멈춘 뒤 뗌 = 관성 없음
      await send('touchEnd', [])
      await sleep(400)
    },
  }
}

// ===== 탁자 열기 =====
async function goBoard(page, b, cam = '0,0,1') {
  focus = page
  await Promise.all(shots)
  await page.goto(`${WEB_URL}/b/${b.hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of b.ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  for (const id of b.dirs ?? []) await page.waitForSelector(`${item(id)} [data-dir-cell]`, { timeout: 15000, state: 'attached' })
  for (const t of b.terms ?? []) {
    await page.waitForSelector(`${item(t.id)} [data-term-uid="${t.uid}"] .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$/.test((await termText(page, t.uid)) ?? ''), 10000)
  }
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await sleep(350)
  await settleCam(page)
  await watchEvents(page)
  return camOf(page)
}
const termSel = (t) => `${item(t.id)} [data-term-uid="${t.uid}"] .xterm-screen`
const termState = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    return { vy: t.buffer.active.viewportY, hasSel: t.hasSelection(), sel: t.getSelection(), cy: t.buffer.active.cursorY, rows: t.rows }
  }, uid)
// 그 카드 터미널에 포커스(사람처럼 머리 띠를 눌러 고른 뒤 몸통 누름)
async function focusTermByClick(page, t) {
  await click(page, ctr(await rect(page, termSel(t)), 0.3, 0.4))
  await waitFor(async () => (await focusedUid(page)) === t.uid, 4000)
  await sleep(300)
  return (await focusedUid(page)) === t.uid
}

// ===== 준비 =====
const S = {}
async function runShell(page, hash, at, size) {
  const sub = T.inst.slice(T.inst.lastIndexOf('#') + 1)
  const r = await page.evaluate(
    async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [`/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub)}/exec`, { folderId: T.devFolder, cmd: '{WORKER_SHELL}', cwd: T.fx.work, place: { hash, at } }],
  )
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status} ${JSON.stringify(r.body)?.slice(0, 200)}`)
  await patchCard(r.body.card.id, { ...at, ...size })
  return { id: r.body.card.id, uid: r.body.process.uid }
}
async function setup() {
  const dirId = await mkNode(T.A, 'FOLDER', 'f19-list')
  for (let i = 1; i <= 36; i++) {
    const k = await mkNode(T.A, 'FOLDER', `k${String(i).padStart(2, '0')}`, { parent: dirId })
    if (i <= 8) await mkNode(T.A, 'FOLDER', `in-${String(i).padStart(2, '0')}`, { parent: k })
    if (i === 36) S.emptyNode = k
  }
  S.dirNode = dirId
  S.devNode = await mkNode(T.A, 'FOLDER', 'f19-dev', { dev: MAIN })
  T.devFolder = S.devNode

  // 기본 탁자: 1400x900에 카드 여섯이 다 보이게. F 폴더(목록 스크롤) · D 장비 디렉토리 · I 이미지 · R 모아 보기 · A·B 터미널
  const hash = await newBoard('f19-main')
  const main = { hash, ids: [], dirs: [], terms: [] }
  main.R = await rootCard(hash, { x: 464, y: 400, w: 432, h: 384 })
  main.F = await mkCard(hash, { kind: 'folder', nodeId: dirId }, { x: 48, y: 48, w: 400, h: 336 })
  main.D = await mkCard(hash, { kind: 'device', nodeId: S.devNode, instance: T.inst, path: T.fx.work }, { x: 464, y: 48, w: 432, h: 336 })
  main.I = await mkCard(hash, { kind: 'image', nodeId: S.devNode, instance: T.inst, path: join(T.fx.view, 'big.png') }, { x: 48, y: 400, w: 400, h: 336 })
  const runner = await open()
  await runner.goto(`${WEB_URL}/b/${hash}?cam=0,0,1`)
  await runner.waitForSelector('[data-board-host]')
  await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
  main.A = await runShell(runner, hash, { x: 912, y: 48 }, { w: 448, h: 320 })
  main.B = await runShell(runner, hash, { x: 912, y: 400 }, { w: 448, h: 320 })
  main.terms = [main.A, main.B]
  main.ids = [main.R, main.F, main.D, main.I, main.A.id, main.B.id]
  main.dirs = [main.F, main.D]
  S.main = main

  // 터미널에 줄을 채움(스크롤이 있어야 "터미널 기록 안 움직임"이 의미 있음)
  await goBoard(runner, main)
  for (const t of main.terms) {
    await focusTermByClick(runner, t)
    await runner.keyboard.type(' unset HISTFILE; clear; for i in $(seq 80); do echo LINE-$i-ABCDEFGHIJKLMNOP; done')
    await runner.keyboard.press('Enter')
    await waitFor(async () => /LINE-80-/.test((await termText(runner, t.uid)) ?? ''), 10000)
  }
  await closeAll()

  // 긴 카드 탁자: S 작은 카드 · L 가로로 긴 폴더 · V 세로로 긴 폴더
  const bh = await newBoard('f19-big')
  const big = { hash: bh, ids: [], dirs: [] }
  await rootCard(bh, { x: -6000, y: -6000 })
  big.S = await mkCard(bh, { kind: 'folder', nodeId: dirId }, { x: 48, y: 400, w: 256, h: 240 })
  big.L = await mkCard(bh, { kind: 'folder', nodeId: dirId }, { x: 352, y: 400, w: 2000, h: 336 })
  big.V = await mkCard(bh, { kind: 'folder', nodeId: dirId }, { x: 352, y: 1200, w: 416, h: 1600 })
  big.ids = [big.S, big.L, big.V]
  big.dirs = [big.L, big.V, big.S]
  S.big = big

  // 두 축 다 긴 카드 B(2000x1500), 높이 880 카드 C — 둘 다 (0,0). 빈 폴더(칸·"새 카드" 단추를 누르지 않게)
  for (const [key, name, w, h] of [['huge', 'B', 2000, 1500], ['tall', 'C', 400, 880]]) {
    const hh = await newBoard(`f19-${key}`)
    await rootCard(hh, { x: -6000, y: -6000 })
    const id = await mkCard(hh, { kind: 'folder', nodeId: S.emptyNode }, { x: 0, y: 0, w, h })
    S[key] = { hash: hh, ids: [id], [name]: id }
  }

  // 긴 터미널 탁자: S 작은 카드 · T 세로로 긴 터미널
  const th = await newBoard('f19-term')
  const tb = { hash: th, ids: [], dirs: [] }
  await rootCard(th, { x: -6000, y: -6000 })
  tb.S = await mkCard(th, { kind: 'folder', nodeId: dirId }, { x: 48, y: 480, w: 256, h: 240 }) // 방향 규칙(세로 차 <= 가로 차)상 T가 '오른쪽 카드'가 되는 높이
  const r2 = await open()
  await r2.goto(`${WEB_URL}/b/${th}?cam=0,0,1`)
  await r2.waitForSelector('[data-board-host]')
  await waitFor(() => r2.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
  tb.T = await runShell(r2, th, { x: 352, y: 48 }, { w: 480, h: 1400 })
  tb.ids = [tb.S, tb.T.id]
  tb.dirs = [tb.S]
  tb.terms = [tb.T]
  S.term = tb
  await closeAll()
}

// 탭 뒤 옮기기(350ms)의 시각: page.mouse·터치 호출은 뗀 뒤 150~250ms 지나 돌아오므로 바깥 시계로 못 잼 -> 페이지 안에서 뗀 때를 0으로 프레임마다 적음
const trace = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    const read = () => {
      const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
      return { s: m.a, tx: m.e, ty: m.f }
    }
    const T = (window.__trace = { up: 0, wheel: null, down: null, cams: [], start: read() })
    window.addEventListener('pointerup', () => (T.up ||= performance.now()), true)
    window.addEventListener('wheel', () => T.up && (T.wheel ??= Math.round(performance.now() - T.up)), { capture: true, passive: true })
    window.addEventListener('pointerdown', () => T.up && (T.down ??= Math.round(performance.now() - T.up)), true)
    const t0 = performance.now()
    const f = () => {
      T.cams.push({ at: performance.now(), ...read() })
      if (performance.now() - t0 < 4000) requestAnimationFrame(f)
    }
    f()
  })
// movedAt = 뗀 뒤 카메라가 처음 달라진 ms(안 움직였으면 null)
const traced = (page) =>
  page.evaluate(() => {
    const T = window.__trace
    const m = T.cams.find((c) => Math.abs(c.tx - T.start.tx) > 0.5 || Math.abs(c.ty - T.start.ty) > 0.5 || Math.abs(c.s - T.start.s) > 0.001)
    return { movedAt: m ? Math.round(m.at - T.up) : null, wheel: T.wheel, down: T.down }
  })
const notBefore = (t, ms = 300) => t.movedAt === null || t.movedAt >= ms

// ============================================================ drag (PC)
async function gDrag() {
  const m = () => S.main
  await step('목록 끌기', async () => {
    const page = await open()
    const k0 = await goBoard(page, m())
    const p = await cellAt(page, m().F, 4)
    const st0 = await scrollTopOf(page, m().F)
    let mid
    const k1 = await mdrag(page, p, { x: -120, y: -60 }, { during: async () => (mid = { sel: await selected(page), text: await domSel(page), chip: await page.locator('[data-drag-chip]').count() }) })
    const d = delta(k0, k1), ev = await eventTypes(page)
    check('안 고른 폴더 카드 칸을 (-120,-60) 끎 = 카메라가 그만큼 이동(배율 그대로)', near(d.dx, -120, 3) && near(d.dy, -60, 3) && near(d.ds, 0, 0.001), d)
    check('끄는 중·뒤 카드 안 고름', !mid.sel.length && (await noSel(page)), { mid: mid.sel, after: await selected(page) })
    check('목록 scrollTop 그대로 · 칸 data-focused 없음 · 체크 없음', (await scrollTopOf(page, m().F)) === st0 && (await focusedCells(page, m().F)) === 0 && (await checkedCells(page, m().F)) === 0, { st0, st: await scrollTopOf(page, m().F) })
    check('글자 선택 없음 · 파일 끌기(dragstart·끌기 알약) 없음', mid.text === '' && (await domSel(page)) === '' && !mid.chip && !ev.includes('dragstart') && !ev.includes('chip'), { mid, ev })
    check('카드 안 요소가 click을 안 받음', !ev.includes('click'), { ev })
  })

  await step('목록 끌기(고른 적 있는 칸)', async () => {
    // 고른 상태에서 칸을 눌러 본 뒤(draggable이 남을 수 있음) 고름을 풀고 같은 칸을 끎
    const page = await open()
    await goBoard(page, m())
    const p = await cellAt(page, m().F, 4)
    await click(page, p)
    await sleep(500)
    check('(대조) 카드 요소 기록은 탭의 click을 잡음', (await eventTypes(page)).includes('click'), await eventTypes(page))
    const bg = await blankPoint(page)
    await click(page, bg)
    await sleep(500)
    check('(준비) 한 번 고른 칸을 눌러 본 뒤 고름 풀림', await noSel(page), await selected(page))
    await watchEvents(page)
    await page.evaluate(() => (window.__ev = []))
    const k0 = await settleCam(page)
    const k1 = await mdrag(page, await cellAt(page, m().F, 4), { x: -90, y: -50 })
    const d = delta(k0, k1), ev = await eventTypes(page)
    check('고름을 푼 카드의 칸을 다시 끌어도 카메라 이동, dragstart·끌기 알약 없음', near(d.dx, -90, 3) && near(d.dy, -50, 3) && !ev.includes('dragstart') && !ev.includes('chip') && (await noSel(page)), { ...d, ev })
  })

  await step('장비 디렉토리 끌기', async () => {
    const page = await open()
    const k0 = await goBoard(page, m())
    const p = await cellAt(page, m().D, 0)
    const k1 = await mdrag(page, p, { x: 100, y: 80 })
    const d = delta(k0, k1), ev = await eventTypes(page)
    check('안 고른 장비 디렉토리 칸 끌기 = 카메라 이동, 고름·dragstart·click 없음', near(d.dx, 100, 3) && near(d.dy, 80, 3) && (await noSel(page)) && !ev.includes('dragstart') && !ev.includes('chip') && !ev.includes('click'), { ...d, ev })
  })

  await step('터미널 끌기(다른 터미널에 포커스)', async () => {
    const page = await open()
    await goBoard(page, m())
    const okA = await focusTermByClick(page, m().A)
    check('(준비) 터미널 A 고르고 포커스', okA && (await onlySel(page, m().A.id)), { sel: await selected(page) })
    const k0 = await settleCam(page)
    const sc = await termState(page, m().B.uid)
    const top0 = (await rect(page, item(m().A.id))).y
    const from = ctr(await rect(page, termSel(m().B)), 0.3, 0.3)
    let mid
    const k1 = await mdrag(page, from, { x: -100, y: -60 }, {
      during: async () => {
        mid = { uid: await focusedUid(page), sel: (await termState(page, m().B.uid)).hasSel, text: await domSel(page) }
        await page.keyboard.type('qzmid')
      },
    })
    const after = await termState(page, m().B.uid), d = delta(k0, k1)
    await page.keyboard.type('qzend')
    await sleep(700)
    const a = (await termText(page, m().A.uid)) ?? '', b = (await termText(page, m().B.uid)) ?? ''
    // 카드 끝 걸림(01-01): 고른 카드 A의 윗변(48)이 화면 끝에 닿으면 멈춤 -> 60 밀어도 세로는 48만
    const topA = (await rect(page, item(m().A.id))).y
    check('안 고른 터미널 B 몸통 끌기(-100,-60) = 카메라 이동(-100,-48), 고른 카드 A의 윗변이 화면 끝에서 걸림', near(d.dx, -100, 3) && near(d.dy, -48, 3) && near(top0, 48) && near(topA, 0), { ...d, top0, topA })
    check('B xterm 선택 없음·스크롤 그대로·DOM 글자 선택 없음', !mid.sel && !after.hasSel && after.vy === sc.vy && mid.text === '' && (await domSel(page)) === '', { mid, after, sc })
    check('고른 카드는 A 그대로', await onlySel(page, m().A.id), await selected(page))
    check('포커스는 A 그대로(끄는 중·뒤에 친 글자가 A로, B로 안 감)', mid.uid === m().A.uid && (await focusedUid(page)) === m().A.uid && a.includes('qzmidqzend') && !b.includes('qz'), { mid: mid.uid, A: a.slice(-60), B: b.slice(-60) })
    await page.keyboard.press('Control+c')
  })

  await step('이미지 끌기', async () => {
    const views = { [m().I]: { s: 1.5, x: -300, y: -200 } }
    const page = await open({ init: { fn: (v) => localStorage.setItem('nexus.user.viewer.views', JSON.stringify(v)), arg: views } })
    const k0 = await goBoard(page, m())
    await page.waitForSelector(`${item(m().I)} [data-image-box][data-status="ok"]`)
    const style = () => page.evaluate((s) => document.querySelector(s)?.getAttribute('style') + '|' + getComputedStyle(document.querySelector(s)).transform, `${item(m().I)} [data-image-box] img`)
    const before = await style()
    const k1 = await mdrag(page, ctr(await rect(page, `${item(m().I)} [data-image-box]`)), { x: 80, y: -50 })
    const d = delta(k0, k1)
    check('안 고른 이미지 카드 몸통 끌기 = 카메라 이동, 그림은 안 움직임, 고름 없음', near(d.dx, 80, 3) && near(d.dy, -50, 3) && (await style()) === before && (await noSel(page)), { ...d, before, after: await style() })
  })

  await step('입력칸 끌기', async () => {
    const page = await open()
    await goBoard(page, m())
    await click(page, ctr(await rect(page, `${item(m().R)} [data-tab="devices"]`)))
    await page.waitForSelector(`${item(m().R)} input[aria-label="검색"]`)
    await page.locator(`${item(m().R)} input[aria-label="검색"]`).fill('abcdefg')
    await click(page, await blankPoint(page))
    await sleep(600)
    check('(준비) 모아 보기 카드 고름 풀림·입력칸에 글자', (await noSel(page)) && (await page.locator(`${item(m().R)} input[aria-label="검색"]`).inputValue()) === 'abcdefg', await selected(page))
    await page.evaluate(() => document.activeElement?.blur())
    const k0 = await settleCam(page)
    const r = await rect(page, `${item(m().R)} input[aria-label="검색"]`)
    const k1 = await mdrag(page, ctr(r, 0.4, 0.5), { x: 130, y: 0 })
    const d = delta(k0, k1), a = await activeInfo(page)
    check('안 고른 카드의 입력칸 위에서 끌어도 카메라 이동, 입력칸 포커스·글자 선택 없음, 고름 없음', near(d.dx, 130, 3) && near(d.dy, 0, 3) && a.tag !== 'INPUT' && (await domSel(page)) === '' && (await noSel(page)) && (await page.evaluate((s) => { const i = document.querySelector(s); return i.selectionStart === i.selectionEnd }, `${item(m().R)} input[aria-label="검색"]`)), { ...d, a })
  })

  await step('머리 띠 단추 끌기', async () => {
    const page = await open()
    await goBoard(page, m())
    const btn = `${item(m().F)} [data-card-head] [data-board-ui] button`
    await page.waitForSelector(btn)
    const pos0 = await serverCard(m().hash, m().F)
    const before = await rect(page, item(m().F))
    const k0 = await settleCam(page)
    const k1 = await mdrag(page, ctr(await rect(page, btn)), { x: -110, y: 90 })
    const d = delta(k0, k1)
    await sleep(500)
    const pos1 = await serverCard(m().hash, m().F)
    const after = await rect(page, item(m().F))
    check('머리 띠 단추에서 끌기 = 카메라 이동(카드는 안 들리고 자리 그대로), 카드 안 닫힘', near(d.dx, -110, 3) && near(d.dy, 90, 3) && !!pos1 && pos1.x === pos0.x && pos1.y === pos0.y && near(after.x - before.x, -110, 3) && near(after.y - before.y, 90, 3) && (await noSel(page)), { ...d, pos0: [pos0.x, pos0.y], pos1: pos1 && [pos1.x, pos1.y] })
  })

  await step('빠르게 끌고 떼면 관성', async () => {
    const page = await open()
    const k0 = await goBoard(page, m())
    const p = await cellAt(page, m().F, 4)
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    const moves = []
    for (let i = 1; i <= 6; i++) {
      moves.push(page.mouse.move(p.x - 40 * i, p.y))
      await sleep(8)
    }
    await Promise.all(moves)
    await page.mouse.up()
    const at = await camOf(page)
    await sleep(600)
    const later = await camOf(page)
    check('안 고른 카드 몸통을 빠르게 끌고 떼면 관성(뗀 뒤에도 카메라가 더 감)', at.tx - later.tx > 20, { atUp: at.tx, later: later.tx, start: k0.tx })
  })
}

// ============================================================ tap (PC)
async function gTap() {
  const m = () => S.main
  await step('누르고 있는 동안·뗄 때 고름', async () => {
    const page = await open()
    await goBoard(page, m())
    const p = await cellAt(page, m().F, 1)
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    await sleep(600)
    const held = await selected(page)
    await page.mouse.up()
    await sleep(500)
    check('누르고 있는 동안(600ms) 안 고름', !held.length, held)
    check('떼면 그 카드 고름', await onlySel(page, m().F), await selected(page))
    check('칸 탭 = 카드 고름 + 칸 data-focused(click이 감)', (await focusedCells(page, m().F)) === 1, { focused: await focusedCells(page, m().F), ev: await eventTypes(page) })
  })

  await step('두 번 클릭 = 열림', async () => {
    const page = await open()
    const k0 = await goBoard(page, m())
    const p = await cellAt(page, m().F, 0)
    await dblclick(page, p)
    await waitFor(async () => (await names(page, m().F))[0]?.startsWith('in-'), 6000)
    await sleep(900)
    const inner = await names(page, m().F)
    check('안 고른 카드의 폴더 칸 두 번 클릭 = 그 폴더로 들어감 + 카드 고름', inner.length === 1 && inner[0] === 'in-01' && (await onlySel(page, m().F)), { inner, sel: await selected(page) })
    check('그때 카메라 그대로', sameCam(k0, await settleCam(page)), { k0, k: await camOf(page) })
    await resetFolder(m().F)
  })

  await step('두 번 클릭 = 파일 열림', async () => {
    const page = await open()
    await goBoard(page, m())
    const before = await cardsOf(m().hash)
    await dblclick(page, await entryPoint(page, m().D, '/pic.png'))
    const ok = await waitFor(async () => (await cardsOf(m().hash)).length === before.length + 1, 6000)
    const added = (await cardsOf(m().hash)).filter((c) => !before.some((o) => o.id === c.id))
    check('안 고른 장비 디렉토리의 그림 파일 두 번 클릭 = 이미지 카드가 열림', !!ok && added[0]?.kind === 'image', added.map((c) => c.kind))
    for (const c of added) await T.A.call('DELETE', `/cards/${c.id}?all=1`)
    await sleep(500)
  })

  await step('단추 탭', async () => {
    const page = await open()
    await goBoard(page, m())
    const tab = `${item(m().R)} [data-tab="root"]`
    await click(page, ctr(await rect(page, tab)))
    await sleep(700)
    const shown = await page.locator(`${item(m().R)} [data-root-list]`).count()
    check('안 고른 카드의 단추(탭 "내 루트") 탭 = 고르고 단추 동작', (await onlySel(page, m().R)) && shown === 1, { sel: await selected(page), shown })
  })

  await step('머리 띠 단추 탭', async () => {
    const extraId = await mkCard(m().hash, { kind: 'folder', nodeId: S.dirNode }, { x: 48, y: 752, w: 256, h: 160 }) // 열기 전에 만듦(등장 애니메이션 중 좌표를 재지 않게)
    const page = await open()
    await goBoard(page, { ...m(), ids: [...m().ids, extraId] })
    await page.waitForSelector(`${item(extraId)} [data-card-head] [data-board-ui] button`)
    await click(page, ctr(await rect(page, `${item(extraId)} [data-card-head] [data-board-ui] button`)))
    const gone = await waitFor(async () => !(await serverCard(m().hash, extraId)), 5000)
    check('안 고른 카드의 머리 띠 단추(닫기) 탭 = 눌림(카드 닫힘)', !!gone, { gone })
    if (!gone) await T.A.call('DELETE', `/cards/${extraId}?all=1`)
    allow(/status of 404 .*\/api\/cards\//) // 지운 카드를 열려 있던 화면이 한 번 더 읽음
  })

  await step('터미널 탭', async () => {
    const page = await open()
    await goBoard(page, m())
    await click(page, ctr(await rect(page, termSel(m().B)), 0.3, 0.3))
    await sleep(700)
    await page.keyboard.type('qztap')
    await sleep(700)
    const b = (await termText(page, m().B.uid)) ?? ''
    check('안 고른 터미널 몸통 탭 = 고르고 그 터미널에 포커스(친 글자가 그리로)', (await onlySel(page, m().B.id)) && (await focusedUid(page)) === m().B.uid && b.includes('qztap'), { sel: await selected(page), uid: await focusedUid(page), tail: b.slice(-60) })
    await page.keyboard.press('Control+c')
  })

  await step('입력칸 탭', async () => {
    const page = await open()
    await goBoard(page, m())
    await click(page, ctr(await rect(page, `${item(m().R)} [data-tab="devices"]`)))
    const input = `${item(m().R)} input[aria-label="검색"]`
    await page.waitForSelector(input)
    await click(page, await blankPoint(page))
    await sleep(600)
    check('(준비) 고름 풀림', await noSel(page), await selected(page))
    await page.evaluate(() => document.activeElement?.blur())
    const r = await rect(page, input)
    await click(page, ctr(r, 0.4, 0.5))
    await sleep(600)
    const a = await activeInfo(page)
    await page.keyboard.type('hello')
    await sleep(200)
    check('안 고른 카드의 입력칸 탭 = 고르고 그 입력칸에 포커스(친 글자가 들어감)', (await onlySel(page, m().R)) && a.tag === 'INPUT' && a.item === String(m().R) && (await page.locator(input).inputValue()) === 'hello', { sel: await selected(page), a, value: await page.locator(input).inputValue() })
  })

  await step('다른 카드 몸통 탭 = 터미널 포커스 풀림', async () => {
    const page = await open()
    await goBoard(page, m())
    check('(준비) 터미널 A 포커스', await focusTermByClick(page, m().A), await activeInfo(page))
    const p = await cellAt(page, m().F, 1)
    await click(page, p)
    await sleep(700)
    const a = await activeInfo(page)
    await page.keyboard.type('qzleak')
    await sleep(700)
    const txt = (await termText(page, m().A.uid)) ?? ''
    check('터미널 A에 포커스가 있을 때 폴더 카드 몸통 탭 = F 고름 + A 포커스 풀림(글자 안 감)', (await onlySel(page, m().F)) && a.item !== String(m().A.id) && (await focusedUid(page)) !== m().A.uid && !txt.includes('qzleak'), { sel: await selected(page), a, tail: txt.slice(-50) })
    check('(대조) 그 뒤 A 몸통을 다시 탭하면 다시 포커스', await focusTermByClick(page, m().A), await activeInfo(page))
    await page.keyboard.press('Control+c')
  })

  await step('빈 몸통 탭(입력칸 있는 카드)', async () => {
    const page = await open()
    await goBoard(page, m())
    await click(page, ctr(await rect(page, `${item(m().R)} [data-tab="devices"]`)))
    const input = `${item(m().R)} input[aria-label="검색"]`
    await page.waitForSelector(input)
    await click(page, ctr(await rect(page, input), 0.4, 0.5))
    await sleep(500)
    const a0 = await activeInfo(page)
    const p = await cellAt(page, m().F, 1)
    await click(page, p)
    await sleep(600)
    const a1 = await activeInfo(page)
    check('입력칸 포커스 상태에서 다른 카드 몸통 탭 = 포커스 풀림', a0.tag === 'INPUT' && a1.tag !== 'INPUT', { a0, a1 })
  })

  await step('오른쪽 클릭 = 누르는 순간 고름', async () => {
    const page = await open()
    await goBoard(page, m())
    const p = await cellAt(page, m().F, 1)
    await page.mouse.move(p.x, p.y)
    await page.mouse.down({ button: 'right' })
    await sleep(300)
    const down = await selected(page)
    await page.mouse.up({ button: 'right' })
    await sleep(700)
    const rows = await page.locator('[role="menuitem"]').allTextContents()
    const ev1 = (await events(page)).filter((e) => e.type === 'contextmenu')
    check('안 고른 카드 몸통 오른쪽 누름 = 누르는 순간 고름', fmt(down) === fmt([String(m().F)]), down)
    check('오른쪽 클릭 = 칸 메뉴가 뜸', rows.length > 0, rows)
    // 고른 카드에서 같은 누름 = 같은 결과
    await page.keyboard.press('Escape')
    await sleep(500)
    await page.evaluate(() => (window.__ev = []))
    await click(page, p, 0)
    await sleep(500)
    await page.mouse.click(p.x, p.y, { button: 'right' })
    await sleep(700)
    const rows2 = await page.locator('[role="menuitem"]').allTextContents()
    const ev2 = (await events(page)).filter((e) => e.type === 'contextmenu')
    check('고른 카드 오른쪽 클릭과 같은 메뉴·같은 contextmenu 처리', fmt(rows) === fmt(rows2) && fmt(ev1.map((e) => e.prevented)) === fmt(ev2.map((e) => e.prevented)), { rows, rows2, ev1, ev2 })
  })
}

// ============================================================ same (PC, 고른 카드·머리 띠)
async function gSame() {
  const m = () => S.main
  const pickHead = async (page, id) => {
    const h = await rect(page, `${item(id)} [data-card-head]`)
    await click(page, { x: h.x + 60, y: h.y + h.h / 2 })
    await sleep(700)
    await settleCam(page)
  }
  await step('고른 폴더 카드 파일 끌기·휠', async () => {
    const page = await open()
    await goBoard(page, m())
    await pickHead(page, m().F)
    check('(준비) F 고름', await onlySel(page, m().F), await selected(page))
    await watchEvents(page)
    await page.evaluate(() => (window.__ev = []))
    const p = await cellAt(page, m().F, 0), q = await cellAt(page, m().F, 4)
    const k0 = await settleCam(page)
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(p.x + ((q.x - p.x) * i) / 10, p.y + ((q.y - p.y) * i) / 10)
      await sleep(25)
    }
    const chip = await page.locator('[data-drag-chip]').count()
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await sleep(500)
    check('고른 폴더 카드의 칸 끌기 = 파일 끌기 알약(예전), 카메라 그대로', chip === 1 && sameCam(k0, await settleCam(page)), { chip })
    const st0 = await scrollTopOf(page, m().F)
    await page.mouse.move(p.x, p.y)
    await page.mouse.wheel(0, 120)
    await sleep(500)
    const st1 = await scrollTopOf(page, m().F)
    check('고른 폴더 카드 위 휠 = 목록 스크롤(카메라 그대로)', st1 > st0 && sameCam(k0, await settleCam(page)), { st0, st1 })
  })

  await step('고른 장비 디렉토리 파일 끌기', async () => {
    const page = await open()
    await goBoard(page, m())
    await pickHead(page, m().D)
    check('(준비) D 고름', await onlySel(page, m().D), await selected(page))
    await watchEvents(page)
    await page.evaluate(() => (window.__ev = []))
    const from = await entryPoint(page, m().D, '/pic.png')
    const k0 = await settleCam(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(from.x + 6 * i, from.y + 3 * i)
      await sleep(25)
    }
    const chip = await page.locator('[data-drag-chip]').count()
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await sleep(500)
    const ev = await eventTypes(page)
    check('고른 장비 디렉토리의 파일 끌기 = 파일 끌기(dragstart 또는 끌기 알약), 카메라 그대로', (chip === 1 || ev.includes('dragstart') || ev.includes('chip')) && sameCam(k0, await settleCam(page)), { chip, ev })
  })

  await step('고른 터미널 글자 선택', async () => {
    const page = await open()
    await goBoard(page, m())
    await focusTermByClick(page, m().A)
    check('(준비) A 고름', await onlySel(page, m().A.id), await selected(page))
    const r = await rect(page, termSel(m().A))
    const k0 = await settleCam(page)
    await mdrag(page, { x: r.x + 10, y: r.y + r.h * 0.3 }, { x: 160, y: 0 })
    const t = await termState(page, m().A.uid)
    check('고른 터미널에서 글자 끌기 = xterm 선택(예전), 카메라 그대로', t.hasSel && t.sel.length > 3 && sameCam(k0, await settleCam(page)), { sel: t.sel })
  })

  await step('고른 이미지 그림 끌기', async () => {
    const views = { [m().I]: { s: 1.5, x: -300, y: -200 } }
    const page = await open({ init: { fn: (v) => localStorage.setItem('nexus.user.viewer.views', JSON.stringify(v)), arg: views } })
    await goBoard(page, m())
    await page.waitForSelector(`${item(m().I)} [data-image-box][data-status="ok"]`)
    await pickHead(page, m().I)
    check('(준비) I 고름', await onlySel(page, m().I), await selected(page))
    const img = `${item(m().I)} [data-image-box] img`
    const before = await rect(page, img)
    const k0 = await settleCam(page)
    await mdrag(page, ctr(await rect(page, `${item(m().I)} [data-image-box]`)), { x: 60, y: 40 })
    const after = await rect(page, img)
    check('고른 이미지 카드 몸통 끌기 = 그림이 움직임(예전), 카메라 그대로', near(after.x - before.x, 60, 6) && near(after.y - before.y, 40, 6) && sameCam(k0, await settleCam(page)), { before, after })
  })

  await step('안 고른 카드 머리 띠 끌기·탭·두 번 탭', async () => {
    const page = await open()
    await goBoard(page, m())
    const h = await rect(page, `${item(m().F)} [data-card-head]`)
    const at = { x: h.x + 60, y: h.y + h.h / 2 }
    const pos0 = await serverCard(m().hash, m().F)
    const k0 = await settleCam(page)
    const k1 = await mdrag(page, at, { x: 32, y: 16 }) // 다른 카드와 겹치지 않게 작게
    await sleep(700)
    const pos1 = await serverCard(m().hash, m().F)
    check('안 고른 카드 머리 띠 끌기 = 카드 이동(32,16), 카메라 그대로', pos1.x === pos0.x + 32 && pos1.y === pos0.y + 16 && sameCam(k0, k1), { pos0: [pos0.x, pos0.y], pos1: [pos1.x, pos1.y] })
    await patchCard(m().F, { x: pos0.x, y: pos0.y })
    await goBoard(page, m())
    const h2 = await rect(page, `${item(m().F)} [data-card-head]`)
    const at2 = { x: h2.x + 60, y: h2.y + h2.h / 2 }
    await click(page, at2)
    await sleep(700)
    check('머리 띠 탭 = 고름', await onlySel(page, m().F), await selected(page))
    await sleep(500)
    const k2 = await settleCam(page)
    const h3 = await rect(page, `${item(m().F)} [data-card-head]`)
    await dblclick(page, { x: h3.x + h3.w * 0.5, y: h3.y + h3.h / 2 })
    await sleep(900)
    const k3 = await settleCam(page)
    check('머리 띠 두 번 = 맞춤(배율·카메라가 바뀜)', !sameCam(k2, k3, 2), { k2, k3 })
    await patchCard(m().F, { x: pos0.x, y: pos0.y })
  })
}

// ============================================================ reveal (PC)
async function gReveal() {
  const m = () => S.main
  const W = VIEW.width, H = VIEW.height
  // F 카드(48,48,400x336)를 cam으로 화면 밖에 걸치게
  const cardR = (page) => rect(page, item(m().F))
  const tapReveal = async (name, cam, expectFn, { point } = {}) => {
    await step(name, async () => {
      const page = await open()
      const k0 = await goBoard(page, m(), cam)
      const before = await cardR(page)
      const p = point ? await point(page) : await cellAt(page, m().F, 0)
      await trace(page)
      await click(page, p)
      await sleep(750)
      const k700 = await settleCam(page)
      const after = await cardR(page)
      const t = await traced(page)
      check(`${name}: 뗀 뒤 300ms 전엔 안 움직임(움직이면 350~500ms에 시작)`, notBefore(t) && (t.movedAt === null || t.movedAt <= 500), t)
      expectFn({ k0, k700, before, after, page, name })
    })
  }
  await tapReveal('왼쪽 잘림', '-248,0,1', ({ k0, k700, after, name }) => {
    check(`${name}: 700ms 뒤 왼쪽 끝(여백 0) · 세로 그대로 · 배율 그대로(잘린 만큼만)`, near(after.x, 0, 1.5) && near(k700.ty, k0.ty, 0.8) && near(k700.s, k0.s, 0.001), { after, ...delta(k0, k700) })
  })
  await tapReveal('아래 잘림', '0,600,1', ({ k0, k700, before, after, name }) => {
    check(`${name}: 700ms 뒤 아래 여백 32 · 가로 그대로 · 배율 그대로`, near(after.y + after.h, H - BOTTOM, 1.5) && near(k700.tx, k0.tx, 0.8) && near(k700.s, k0.s, 0.001) && near(k700.ty - k0.ty, H - BOTTOM - (before.y + before.h), 1.5), { before, after, ...delta(k0, k700) })
  })
  await tapReveal('위 잘림', '0,-150,1', ({ k0, k700, after, name }) => {
    check(`${name}: 700ms 뒤 위 여백 0 · 가로 그대로`, near(after.y, 0, 1.5) && near(k700.tx, k0.tx, 0.8), { after, ...delta(k0, k700) })
  })
  await tapReveal('오른쪽 잘림', `${W - 48 - 200},0,1`, ({ k0, k700, after, name }) => {
    check(`${name}: 700ms 뒤 오른쪽 끝(여백 0) · 세로 그대로`, near(after.x + after.w, W, 1.5) && near(k700.ty, k0.ty, 0.8), { after, ...delta(k0, k700) })
  })
  await tapReveal('다 보이는 카드', '0,0,1', ({ k0, k700, name }) => {
    check(`${name}: 탭해도 카메라 그대로`, sameCam(k0, k700), delta(k0, k700))
  })

  await step('이미 고른 카드 다시 탭', async () => {
    const page = await open()
    await goBoard(page, m(), '-248,0,1')
    await click(page, await cellAt(page, m().F, 0))
    await sleep(900)
    await settleCam(page)
    check('(준비) 고름 + 다 보임', (await onlySel(page, m().F)) && near((await cardR(page)).x, 0, 1.5), await cardR(page))
    const bg = await blankPoint(page)
    await mdrag(page, bg, { x: -200, y: 0 })
    check('(준비) 바탕 끌기로 다시 잘림, 고름은 유지', (await onlySel(page, m().F)) && (await cardR(page)).x < -100, { sel: await selected(page), r: await cardR(page) })
    const k0 = await settleCam(page)
    await click(page, await cellAt(page, m().F, 0))
    await sleep(900)
    check('이미 고른(잘린) 카드 몸통 다시 탭 = 카메라 그대로', sameCam(k0, await settleCam(page)), delta(k0, await camOf(page)))
  })

  await step('잘린 카드의 폴더 두 번 클릭', async () => {
    const page = await open()
    const k0 = await goBoard(page, m(), '-248,0,1')
    await dblclick(page, await cellAt(page, m().F, 0))
    const ok = await waitFor(async () => (await names(page, m().F))[0]?.startsWith('in-'), 6000)
    await sleep(900)
    check('잘린 안 고른 카드의 폴더 두 번 클릭 = 열리고(들어감) 카메라 그대로', !!ok && sameCam(k0, await settleCam(page)), { ok, ...delta(k0, await camOf(page)) })
    await resetFolder(m().F)
  })

  await step('탭 뒤 350ms 안 휠 = 취소', async () => {
    const page = await open()
    const k0 = await goBoard(page, m(), '-248,0,1')
    const p = await cellAt(page, m().F, 0)
    const bg = await blankPoint(page)
    await trace(page)
    await click(page, p)
    await page.mouse.move(bg.x, bg.y)
    await page.mouse.wheel(0, 100)
    await sleep(900)
    const k1 = await settleCam(page)
    const t = await traced(page)
    check('(준비) 휠이 뗀 뒤 340ms 안에 감', t.wheel !== null && t.wheel < 340, t)
    check('탭 뒤 350ms 안에 휠 = 다 보이게 이동 취소(휠 이동만)', near(k1.tx, k0.tx, 0.8) && k0.ty - k1.ty > 10 && (await onlySel(page, m().F)), { ...t, ...delta(k0, k1) })
  })

  await step('탭 뒤 350ms 안 바탕 누름 = 취소', async () => {
    const page = await open()
    const k0 = await goBoard(page, m(), '-248,0,1')
    const p = await cellAt(page, m().F, 0)
    const bg = await blankPoint(page)
    await trace(page)
    await click(page, p)
    await page.mouse.move(bg.x, bg.y)
    await page.mouse.down()
    await sleep(600)
    await page.mouse.up()
    await sleep(600)
    const t = await traced(page)
    check('(준비) 다시 누름이 뗀 뒤 340ms 안에 감', t.down !== null && t.down < 340, t)
    check('탭 뒤 350ms 안에 다시 누름(pointerdown) = 취소(카메라 그대로)', sameCam(k0, await settleCam(page)), { ...t, ...delta(k0, await camOf(page)) })
  })

  await step('머리 띠 탭도 같음', async () => {
    const page = await open()
    const k0 = await goBoard(page, m(), '-248,0,1')
    const before = await cardR(page)
    await click(page, { x: 60, y: before.y + 16 })
    await sleep(900)
    const k1 = await settleCam(page)
    check('잘린 안 고른 카드 머리 띠 탭 = 고르고 다 보이게(왼쪽 끝)', (await onlySel(page, m().F)) && near((await cardR(page)).x, 0, 1.5) && near(k1.ty, k0.ty, 0.8), { before, after: await cardR(page) })
  })

  await step('오른쪽 클릭 선택(약속 밖)', async () => {
    const page = await open()
    const k0 = await goBoard(page, m(), '-248,0,1')
    const p = await cellAt(page, m().F, 0)
    await page.mouse.click(p.x, p.y, { button: 'right' })
    await sleep(900)
    const k1 = await settleCam(page)
    extra(`잘린 안 고른 카드 몸통을 오른쪽 클릭: 고름=${fmt(await selected(page))}, 카메라 이동=${!sameCam(k0, k1)} ${fmt(delta(k0, k1))}`)
  })
}

// ============================================================ big (PC, 카드가 화면보다 큼)
async function gBig() {
  const b = () => S.big
  const W = VIEW.width, H = VIEW.height

  await step('가로로 긴 카드 탭 = 긴 축은 빈 곳만 채움', async () => {
    const page = await open()
    const k0 = await goBoard(page, b(), '0,200,1') // L y 600..936 = 아래 36 잘림, 가로는 352~ 화면 밖까지
    const before = await rect(page, item(b().L))
    const p = await cellAt(page, b().L, 0)
    await click(page, p)
    await sleep(900)
    const k1 = await settleCam(page), after = await rect(page, item(b().L))
    check('가로로 긴 카드 탭 = 긴 축은 빈 왼쪽만 채움(x=0), 들어가는 세로는 잘린 만큼(아래 여백 32)', near(after.x, 0, 1.5) && near(after.y + after.h, H - BOTTOM, 1.5), { before, after, ...delta(k0, k1) })
  })

  await step('가로를 이미 채운 긴 카드 탭 = 긴 축 그대로', async () => {
    const page = await open()
    const k0 = await goBoard(page, b(), '-500,200,1') // L x -148..1852 = 가로를 채움
    const before = await rect(page, item(b().L))
    await click(page, await cellAt(page, b().L, 0))
    await sleep(900)
    const k1 = await settleCam(page), after = await rect(page, item(b().L))
    check('가로를 이미 채운 긴 카드 탭 = tx 그대로, 세로는 잘린 만큼', before.x < 0 && before.x + before.w > W && near(k1.tx, k0.tx, 0.8) && near(after.y + after.h, H - BOTTOM, 1.5) && (await onlySel(page, b().L)), { before, after, ...delta(k0, k1) })
  })

  await step('세로로 긴 카드 탭 = 긴 축은 빈 곳만 채움', async () => {
    const page = await open()
    const k0 = await goBoard(page, b(), '-500,-900,1') // V x -148..268 = 왼쪽 잘림, 세로는 300~1900 = 아래로 넘침
    const before = await rect(page, item(b().V))
    await click(page, await cellAt(page, b().V, 0))
    await sleep(900)
    const k1 = await settleCam(page), after = await rect(page, item(b().V))
    check('세로로 긴 카드 탭 = 긴 축은 빈 위쪽만 채움(y=0), 들어가는 가로는 잘린 만큼(x=0)', near(after.y, 0, 1.5) && near(after.x, 0, 1.5), { before, after, ...delta(k0, k1) })
  })

  await step('세로를 이미 채운 긴 카드 탭 = 긴 축 그대로', async () => {
    const page = await open()
    const k0 = await goBoard(page, b(), '-500,-1400,1') // V y -200..1400 = 세로를 채움
    const before = await rect(page, item(b().V))
    await click(page, await cellAt(page, b().V, 0))
    await sleep(900)
    const k1 = await settleCam(page), after = await rect(page, item(b().V))
    check('세로를 이미 채운 긴 카드 탭 = ty 그대로, 가로는 잘린 만큼', before.y < 0 && before.y + before.h > H && near(k1.ty, k0.ty, 0.8) && near(after.x, 0, 1.5) && (await onlySel(page, b().V)), { before, after, ...delta(k0, k1) })
  })

  await step('긴 터미널 탭 = 커서 보임', async () => {
    const tb = S.term
    const page = await open()
    await goBoard(page, tb)
    const take = page.locator(`${item(tb.T.id)} [data-act="take-size"]`)
    if (await waitFor(async () => (await take.count()) > 0, 2500)) await take.click()
    await sleep(900)
    await focusTermByClick(page, tb.T)
    await page.keyboard.type(' clear; for i in $(seq 120); do echo LINE-$i; done')
    await page.keyboard.press('Enter')
    await waitFor(async () => /LINE-120/.test((await termText(page, tb.T.uid)) ?? ''), 10000)
    await sleep(500)
    const st = await termState(page, tb.T.uid)
    info(`긴 터미널 rows=${st.rows}`)
    await goBoard(page, tb, '0,0,1')
    await sleep(800)
    const ta = `${item(tb.T.id)} .xterm-helper-textarea`
    const bottomBefore = (await rect(page, `${item(tb.T.id)} [data-term-uid] .xterm-screen`))
    const k0 = await settleCam(page)
    const r = await rect(page, `${item(tb.T.id)} [data-term-uid] .xterm-screen`)
    await click(page, { x: r.x + r.w * 0.3, y: r.y + 80 })
    await sleep(1100)
    const k1 = await settleCam(page)
    const t = await rect(page, ta)
    check('(준비) 처음 커서 줄은 화면 밖(카드 아래쪽)', bottomBefore.y + bottomBefore.h > H, bottomBefore)
    check('긴 터미널 탭 = 채운 뒤에도 안 보이는 커서를 보일 만큼만(커서 아래 = 바닥에서 32 위), 가로 그대로', near(t.y + t.h, H - BOTTOM, 2) && t.x >= 0 && near(k1.tx, k0.tx, 0.8) && (await focusedUid(page)) === tb.T.uid, { textarea: t, ...delta(k0, k1), uid: await focusedUid(page) })
  })

  // 키보드 이동: 왼쪽 Shift를 0.25초 누른 뒤 화살표
  const move = async (page, key) => {
    await page.keyboard.down('ShiftLeft')
    await sleep(280)
    await page.keyboard.press(key)
    await sleep(80)
    await page.keyboard.up('ShiftLeft')
    await sleep(900)
    return settleCam(page)
  }
  const pickHead = async (page, id, dx = 60) => {
    const h = await rect(page, `${item(id)} [data-card-head]`)
    await click(page, { x: h.x + dx, y: h.y + h.h / 2 })
    await sleep(900)
    await settleCam(page)
  }

  await step('키보드 이동: 긴 카드(안 채움) = 빈 곳만 채움', async () => {
    const page = await open()
    await goBoard(page, b(), '0,0,1')
    await pickHead(page, b().S)
    check('(준비) S 고름', await onlySel(page, b().S), await selected(page))
    const k0 = await settleCam(page)
    const k1 = await move(page, 'ArrowRight')
    const after = await rect(page, item(b().L))
    check('S에서 오른쪽 = L 고름, 화면을 안 채우던 긴 축은 빈 왼쪽만 채움(x=0), 다 보이는 세로 그대로', (await onlySel(page, b().L)) && near(after.x, 0, 1.5) && near(k1.ty, k0.ty, 0.8), { after, sel: await selected(page), ...delta(k0, k1) })
  })

  await step('키보드 이동: 긴 카드(가득 채움) = 긴 축 그대로', async () => {
    const page = await open()
    await goBoard(page, b(), '0,0,1')
    await pickHead(page, b().S)
    const bg = await blankPoint(page)
    await mdrag(page, { x: 1350, y: bg.y }, { x: -900, y: 0 })
    const k0 = await settleCam(page)
    const before = await rect(page, item(b().L))
    check('(준비) L이 화면 가로를 가득 채움, S는 화면 밖, 고른 것은 S', before.x < 0 && before.x + before.w > W && (await onlySel(page, b().S)), { before, sel: await selected(page) })
    const k1 = await move(page, 'ArrowRight')
    check('S에서 오른쪽 = L 고름, 가로 그대로(이미 채우고 있음)', (await onlySel(page, b().L)) && near(k1.tx, k0.tx, 0.8), { sel: await selected(page), ...delta(k0, k1) })
  })

  await step('키보드 이동: 긴 터미널 = 커서 보임·한 번만 움직임', async () => {
    const tb = S.term
    const page = await open()
    await goBoard(page, tb, '0,0,1')
    await pickHead(page, tb.S)
    check('(준비) S 고름, 긴 터미널 커서는 화면 밖', (await onlySel(page, tb.S)) && (await rect(page, `${item(tb.T.id)} .xterm-screen`)).h > H - 100, await selected(page))
    const k0 = await settleCam(page)
    await page.keyboard.down('ShiftLeft')
    await sleep(280)
    await page.evaluate(() => {
      window.__cams = []
      const t0 = performance.now()
      const f = () => {
        const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
        window.__cams.push({ t: Math.round(performance.now() - t0), s: m.a, tx: m.e, ty: m.f })
        if (performance.now() - t0 < 1100) requestAnimationFrame(f)
      }
      f()
    })
    await page.keyboard.press('ArrowRight')
    await sleep(80)
    await page.keyboard.up('ShiftLeft')
    await sleep(1300)
    const cams = await page.evaluate(() => window.__cams)
    // 움직인 구간 = 앞 표본과 다름. 4표본 이상 멈췄다 다시 움직이면 다른 구간
    let segments = 0, quiet = 99
    const moves = []
    for (let i = 1; i < cams.length; i++) {
      const d = Math.abs(cams[i].tx - cams[i - 1].tx) + Math.abs(cams[i].ty - cams[i - 1].ty) + Math.abs(cams[i].s - cams[i - 1].s) * 100
      if (d > 0.5) {
        if (quiet >= 4) segments++
        quiet = 0
        moves.push(cams[i].t)
      } else quiet++
    }
    const k1 = await settleCam(page)
    const t = await rect(page, `${item(tb.T.id)} .xterm-helper-textarea`)
    check('S에서 오른쪽 = 긴 터미널 고름·포커스, 커서가 화면 안', (await onlySel(page, tb.T.id)) && (await focusedUid(page)) === tb.T.uid && t.y >= 0 && t.y + t.h <= H, { textarea: t, sel: await selected(page), ...delta(k0, k1) })
    check('카메라가 한 번만 움직임(0~1100ms)', segments === 1, { segments, moveAt: moves, first: cams[0], last: cams.at(-1) })
  })

  await bigSides(move)
  await termCursor(move)
}

// 화면 가운데에서 그 사각형 쪽 화살표(아무것도 안 고른 채 Shift+화살표 = 그 방향 가장 가까운 카드)
const arrowTo = (r) => {
  const dx = r.x + r.w / 2 - VIEW.width / 2, dy = r.y + r.h / 2 - VIEW.height / 2
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'ArrowLeft' : 'ArrowRight') : dy < 0 ? 'ArrowUp' : 'ArrowDown'
}
// 프레임마다 카메라를 적음 -> 움직인 구간 수(4표본 이상 멈췄다 다시 움직이면 다른 구간)
const recordCams = (page, ms) =>
  page.evaluate((ms) => {
    window.__cams = []
    const t0 = performance.now()
    const f = () => {
      const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
      window.__cams.push({ s: m.a, tx: m.e, ty: m.f })
      if (performance.now() - t0 < ms) requestAnimationFrame(f)
    }
    f()
  }, ms)
const segmentsOf = async (page) => {
  const cams = await page.evaluate(() => window.__cams)
  let n = 0, quiet = 99
  for (let i = 1; i < cams.length; i++) {
    if (Math.abs(cams[i].tx - cams[i - 1].tx) + Math.abs(cams[i].ty - cams[i - 1].ty) + Math.abs(cams[i].s - cams[i - 1].s) * 100 > 0.5) {
      if (quiet >= 4) n++
      quiet = 0
    } else quiet++
  }
  return n
}
const inScreen = (q) => q.x >= 0 && q.x <= VIEW.width && q.y >= 0 && q.y <= VIEW.height

// 네 쪽이 빔 · 모서리만 보임 · 경계: 탭과 키보드의 결과가 같아야 함. 카드는 (0,0) -> cam tx,ty = 카드의 처음 화면 자리
async function bigSides(move) {
  const W = VIEW.width, H = VIEW.height
  const huge = () => ({ b: S.huge, id: S.huge.B, long: true }) // 2000x1500 = 두 축 다 화면보다 김
  const tall = () => ({ b: S.tall, id: S.tall.C, long: false }) // 400x880 = 화면에는 들어가지만 아래 32는 못 띄움
  const CASES = [
    ['왼쪽이 빔', huge, [500, -200], [0, -200]],
    ['오른쪽이 빔', huge, [-1100, -200], [-600, -200]],
    ['위가 빔', huge, [-300, 300], [-300, 0]],
    ['아래가 빔', huge, [-300, -1000], [-300, -632]],
    ['카드 왼쪽 위 모서리만 보임', huge, [900, 500], [0, 0]],
    ['카드 오른쪽 위 모서리만 보임', huge, [-1500, 500], [-600, 0]],
    ['카드 왼쪽 아래 모서리만 보임', huge, [900, -1100], [0, -632]],
    ['카드 오른쪽 아래 모서리만 보임', huge, [-1500, -1100], [-600, -632]],
    ['왼쪽이 1px 빔', huge, [1, -200], [0, -200]],
    ['아래 끝이 바닥에서 40(8px 모자람)', huge, [-300, -640], [-300, -632]],
    ['이미 채움', huge, [-300, -200], [-300, -200]],
    ['아래 끝이 띠 안(바닥에서 20) = 채움', huge, [-300, -620], [-300, -620]],
    ['높이 880 카드 위 잘림 = 위 끝 맞춤', tall, [500, -100], [500, 0]],
    ['높이 880 카드 아래 잘림 = 위 끝 맞춤', tall, [500, 200], [500, 0]],
    ['높이 880 카드 다 보임(띠 안) = 그대로', tall, [500, 15], [500, 15]],
  ]
  for (const [name, which, [x, y], [ex, ey]] of CASES) {
    const cams = {}
    for (const how of ['탭', '키보드']) {
      await step(`${name} · ${how}`, async () => {
        const { b, id, long } = which()
        const page = await open()
        const k0 = await goBoard(page, b, `${x},${y},1`)
        const before = await rect(page, item(id))
        let p
        if (how === '탭') {
          const x0 = Math.max(before.x, 0), x1 = Math.min(before.x + before.w, W)
          const y0 = Math.max(before.y + 60, 0), y1 = Math.min(before.y + before.h, H - 60)
          p = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
        }
        if (p) {
          const plain = await page.evaluate(({ x, y, id }) => {
            const e = document.elementFromPoint(x, y)
            return !!e?.closest(`[data-board-item="${id}"]`) && !e.closest('button, a, [data-board-ui] [role="button"], [data-dir-cell], [data-card-head]')
          }, { ...p, id: String(id) })
          check(`${name} · 탭: (준비) 누를 점 = 카드 몸통의 단추 아닌 곳`, plain, p)
        }
        await trace(page)
        if (how === '탭') {
          await click(page, p)
          await sleep(900)
        } else await move(page, arrowTo(before))
        const k1 = await settleCam(page), after = await rect(page, item(id)), t = await traced(page)
        cams[how] = k1
        const moved = ex !== x || ey !== y
        check(`${name} · ${how}: 고르고 카드 자리 (${ex},${ey}), 배율 그대로${how === '탭' && moved ? ', 뗀 뒤 300ms 지나 움직임' : ''}`,
          (await onlySel(page, id)) && near(after.x, ex, 0.6) && near(after.y, ey, 0.6) && near(k1.s, k0.s, 0.001) && (how !== '탭' || notBefore(t)),
          { sel: await selected(page), after, ...(how === '탭' && t), ...delta(k0, k1) })
        if (long) check(`${name} · ${how}: 화면에 빈 곳 없음(아래는 띠 위까지)`, after.x <= 0.6 && after.x + after.w >= W - 0.6 && after.y <= 0.6 && after.y + after.h >= H - BOTTOM - 0.6, after)
        if (p) {
          const q = { x: p.x + k1.tx - k0.tx, y: p.y + k1.ty - k0.ty }
          check(`${name} · 탭: 누른 점이 옮긴 뒤에도 화면 안`, inScreen(q), { p, q })
        }
      })
    }
    check(`${name}: 탭·키보드의 카메라가 같음`, !!cams['탭'] && !!cams['키보드'] && sameCam(cams['탭'], cams['키보드']), cams)
  }
}

// 긴 터미널의 커서: 먼저 빈 곳을 채우고, 그래도 커서가 (아래 32를 뺀) 화면 밖이면 보일 만큼만 더. 이동은 한 번
async function termCursor(move) {
  const tb = () => S.term
  const H = VIEW.height, CARD_Y = 48, LEN = 1400
  const card = () => item(tb().T.id)
  const ta = () => `${card()} .xterm-helper-textarea`
  const screen = () => `${card()} [data-term-uid] .xterm-screen`
  let cur // 카드 안 커서 자리 { y, h }(카드 위 끝에서)
  const measure = (name) =>
    step(`긴 터미널 커서 자리 재기(${name})`, async () => {
      const page = await open()
      await goBoard(page, tb(), '0,0,1')
      await focusTermByClick(page, tb().T)
      if (name === '커서 위') {
        await page.keyboard.type(' clear')
        await page.keyboard.press('Enter')
        await sleep(1500)
      }
      await sleep(900) // 탭 뒤 카메라 옮기기가 끝난 다음에 잼
      await settleCam(page)
      const c = await rect(page, card()), a = await rect(page, ta())
      cur = { y: a.y - c.y, h: a.h }
      info(`${name}: 카드 위 끝에서 커서 ${fmt(cur)}`)
      check(`(준비) ${name}에 있음`, name === '커서 위' ? cur.y < 200 : cur.y > LEN - 150, cur)
    })
  // 약속대로의 마지막 카드 위 끝(화면 y)
  const expected = (Y) => {
    let n = Y > 0 ? 0 : Y + LEN < H - BOTTOM ? H - BOTTOM - LEN : Y
    if (n + cur.y < 0) n = -cur.y
    else if (n + cur.y + cur.h > H - BOTTOM) n = H - BOTTOM - cur.y - cur.h
    return n
  }
  const run = async (name, startY) => {
    const cams = {}
    for (const how of ['탭', '키보드']) {
      await step(`긴 터미널 ${name} · ${how}`, async () => {
        const Y = Math.round(startY()), want = expected(Y)
        const page = await open()
        const k0 = await goBoard(page, tb(), `0,${Y - CARD_Y},1`)
        const before = await rect(page, card())
        const r = await rect(page, screen())
        const p = { x: r.x + r.w * 0.6, y: (Math.max(r.y, 0) + Math.min(r.y + r.h, H - 60)) / 2 }
        await recordCams(page, 1800)
        if (how === '탭') await click(page, p)
        else await move(page, arrowTo(before))
        await sleep(1900)
        const k1 = await settleCam(page), after = await rect(page, card()), a = await rect(page, ta()), n = await segmentsOf(page)
        cams[how] = k1
        const note = { Y, want, after: after.y, cursor: { y: a.y, h: a.h }, sel: await selected(page), ...delta(k0, k1) }
        check(`긴 터미널 ${name} · ${how}: 고르고 포커스, 카드 위 끝 = ${Math.round(want)}(약속대로)`, (await onlySel(page, tb().T.id)) && (await focusedUid(page)) === tb().T.uid && near(after.y, want, 2) && near(k1.tx, k0.tx, 0.8), note)
        check(`긴 터미널 ${name} · ${how}: 커서가 띠 위 화면 안`, a.y >= -1 && a.y + a.h <= H - BOTTOM + 1, note)
        check(`긴 터미널 ${name} · ${how}: 이동 ${Math.abs(want - Y) < 1 ? '없음' : '한 번'}`, n === (Math.abs(want - Y) < 1 ? 0 : 1), { segments: n, ...note })
        if (how === '탭') {
          const q = { x: p.x, y: p.y + k1.ty - k0.ty }
          if (!inScreen(q)) extra(`긴 터미널 ${name} · 탭: 커서를 보이게 옮기니 누른 점이 화면 밖으로 나감 ${fmt({ p, q })}`)
          else info(`긴 터미널 ${name} · 탭: 누른 점 화면 안 ${fmt({ p, q })}`)
        }
      })
    }
    check(`긴 터미널 ${name}: 탭·키보드의 카메라가 같음`, !!cams['탭'] && !!cams['키보드'] && sameCam(cams['탭'], cams['키보드'], 1.5), cams)
  }

  await measure('커서 아래')
  if (cur) {
    await run('아래가 빔, 채우면 커서 보임', () => -800)
    await run('위가 빔, 채워도 커서 안 보임', () => 300)
    await run('이미 채움, 커서 안 보임', () => -100)
    await run('이미 채움, 커서 보임', () => H - BOTTOM - LEN + Math.max(0, Math.floor((LEN - cur.y - cur.h) / 2)))
  }
  cur = undefined
  await measure('커서 위')
  if (cur) {
    await run('아래가 빔, 채우면 커서가 위로 벗어남', () => -800)
    await run('이미 채움, 커서가 위로 벗어남', () => -300)
    await run('위가 빔, 채우면 커서 보임', () => 300)
  }
}

// ============================================================ touch
async function gTouch() {
  const m = () => S.main
  const H = VIEW.height, W = VIEW.width
  const touchPage = async (opts = {}) => {
    const page = await open({ touch: true, ...opts })
    page.__f = await fingers(page)
    return page
  }
  await step('(준비) 손가락 기기', async () => {
    const page = await touchPage()
    await goBoard(page, m())
    check('(준비) pointer: coarse', await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches))
  })

  await step('안 고른 목록 쓸기 = 카메라', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m())
    const p = await cellAt(page, m().F, 4)
    const st0 = await scrollTopOf(page, m().F)
    await page.__f.swipe(p, { x: 0, y: -120 })
    const k1 = await settleCam(page), d = delta(k0, k1), ev = await eventTypes(page)
    check('안 고른 폴더 카드 목록 쓸기 = 카메라 이동(-120), 목록 안 움직임·안 고름', near(d.dy, -120, 4) && near(d.dx, 0, 4) && (await scrollTopOf(page, m().F)) === st0 && (await noSel(page)), { ...d, st: [st0, await scrollTopOf(page, m().F)], sel: await selected(page) })
    check('그때 pointercancel(브라우저 쓸기)·click·칸 고름 없음', !ev.includes('pointercancel') && !ev.includes('click') && (await focusedCells(page, m().F)) === 0, { ev })
  })

  await step('고른 뒤 쓸기 = 목록 스크롤', async () => {
    const page = await touchPage()
    await goBoard(page, m())
    await page.__f.tap(await cellAt(page, m().F, 0))
    await sleep(700)
    check('(준비) 탭으로 고름', await onlySel(page, m().F), await selected(page))
    const k0 = await settleCam(page)
    const st0 = await scrollTopOf(page, m().F)
    await page.__f.swipe(await cellAt(page, m().F, 3), { x: 0, y: -100 })
    await sleep(400)
    const st1 = await scrollTopOf(page, m().F)
    check('고른 폴더 카드 목록 쓸기 = 목록 스크롤(예전), 카메라 그대로', st1 > st0 + 30 && sameCam(k0, await settleCam(page)), { st0, st1, ...delta(k0, await camOf(page)) })
  })

  await step('안 고른 터미널 쓸기 = 카메라', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m())
    const t0 = await termState(page, m().B.uid)
    await page.__f.swipe(ctr(await rect(page, termSel(m().B)), 0.3, 0.6), { x: 0, y: -100 })
    const k1 = await settleCam(page), d = delta(k0, k1), t1 = await termState(page, m().B.uid)
    check('안 고른 터미널 쓸기 = 카메라 이동(-100), 터미널 기록 안 움직임·안 고름', near(d.dy, -100, 4) && t1.vy === t0.vy && (await noSel(page)) && (await focusedUid(page)) === null, { ...d, vy: [t0.vy, t1.vy], sel: await selected(page), uid: await focusedUid(page) })
  })

  await step('(대조) 고른 터미널 쓸기 = 터미널 스크롤', async () => {
    const page = await touchPage()
    await goBoard(page, m())
    await page.__f.tap(ctr(await rect(page, termSel(m().B)), 0.3, 0.3))
    await sleep(900)
    const k0 = await settleCam(page), t0 = await termState(page, m().B.uid)
    await page.__f.swipe(ctr(await rect(page, termSel(m().B)), 0.3, 0.3), { x: 0, y: 100 })
    await sleep(600)
    const t1 = await termState(page, m().B.uid)
    check('고른 터미널 쓸기(아래로) = 터미널 기록 스크롤(예전), 카메라 그대로', t1.vy < t0.vy && sameCam(k0, await settleCam(page)), { vy: [t0.vy, t1.vy], ...delta(k0, await camOf(page)) })
  })

  await step('탭 = 뗄 때 고름 + click', async () => {
    const page = await touchPage()
    await goBoard(page, m())
    const p = await cellAt(page, m().F, 1)
    await page.__f.start(p)
    await sleep(200)
    const held = await selected(page)
    await page.__f.end()
    await sleep(700)
    check('누르는 동안(200ms) 안 고름', !held.length, held)
    check('떼면 고름 + 칸 data-focused(click)', (await onlySel(page, m().F)) && (await focusedCells(page, m().F)) === 1, { sel: await selected(page), cells: await focusedCells(page, m().F), ev: await eventTypes(page) })
  })

  await step('안 고른 터미널 탭 = 포커스, 탭 뒤 이동 없음', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m(), '220,0,1') // B(912..1360)가 오른쪽에서 180 잘림
    const r = await rect(page, termSel(m().B))
    await page.__f.tap({ x: r.x + 40, y: r.y + 60 })
    await sleep(1000)
    const k1 = await settleCam(page)
    check('안 고른 터미널 탭 = 고르고 터미널에 포커스', (await onlySel(page, m().B.id)) && (await focusedUid(page)) === m().B.uid, { sel: await selected(page), uid: await focusedUid(page) })
    check('잘려 있어도 탭 뒤 350ms 이동은 없음(키보드 맞춤에 맡김)', sameCam(k0, k1), delta(k0, k1))
  })

  await step('잘린 카드 탭(입력칸 아닌 곳) = 다 보이게', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m(), '-248,0,1')
    const p = await cellAt(page, m().F, 0)
    await trace(page)
    await page.__f.tap(p)
    await sleep(900)
    const k1 = await settleCam(page), r = await rect(page, item(m().F)), t = await traced(page)
    check('터치: 뗀 뒤 300ms 전엔 그대로, 그 뒤 다 보이게(왼쪽 끝)', notBefore(t) && near(r.x, 0, 1.5) && near(k1.s, k0.s, 0.001), { r, ...t, ...delta(k0, k1) })
  })

  await step('잘린 카드의 입력칸 탭 = 이동 없음', async () => {
    const page = await touchPage()
    await goBoard(page, m())
    await page.__f.tap(ctr(await rect(page, `${item(m().R)} [data-tab="devices"]`)))
    const input = `${item(m().R)} input[aria-label="검색"]`
    await page.waitForSelector(input)
    await page.__f.tap(await blankPoint(page))
    await sleep(700)
    await page.evaluate(() => document.activeElement?.blur())
    check('(준비) 고름 풀림', await noSel(page), await selected(page))
    // 모아 보기 카드(464..896)를 오른쪽에 걸치게: 바탕 쓸기
    const bg = await blankPoint(page)
    await page.__f.swipe({ x: 500, y: bg.y }, { x: 600, y: 0 })
    await settleCam(page)
    await sleep(500)
    const r = await rect(page, item(m().R))
    check('(준비) 모아 보기 카드가 오른쪽에서 잘림', r.x + r.w > W && r.x < W - 100, r)
    const k0 = await settleCam(page)
    const ir = await rect(page, input)
    await page.__f.tap({ x: Math.min(ir.x + 40, W - 20), y: ir.y + ir.h / 2 })
    await sleep(1000)
    const a = await activeInfo(page)
    check('터치: 잘린 카드의 입력칸 탭 = 고르고 입력칸 포커스, 탭 뒤 이동 없음', (await onlySel(page, m().R)) && a.tag === 'INPUT' && sameCam(k0, await settleCam(page)), { sel: await selected(page), a, ...delta(k0, await camOf(page)) })
  })

  await step('0.4초 누름 = 고름, 계속 누르면 체크', async () => {
    const page = await touchPage()
    await goBoard(page, m())
    const p = await cellAt(page, m().F, 1)
    const t0 = Date.now()
    await page.__f.start(p)
    await sleep(200)
    const s200 = await selected(page)
    await sleep(Math.max(0, 600 - (Date.now() - t0)))
    const s600 = await selected(page), c600 = await checkedCells(page, m().F)
    await sleep(Math.max(0, 750 - (Date.now() - t0)))
    const c750 = await checkedCells(page, m().F)
    const l750 = await liftedCells(page, m().F)
    await sleep(Math.max(0, 1250 - (Date.now() - t0)))
    const c1250 = await checkedCells(page, m().F), l1250 = await liftedCells(page, m().F)
    await page.__f.end()
    await sleep(700)
    const cAfter = await checkedCells(page, m().F)
    check('200ms엔 안 고름, 600ms엔 고름(0.4초)', !s200.length && fmt(s600) === fmt([String(m().F)]), { s200, s600 })
    // 폴더·장비 칸의 길게 누르기는 칸 끌기가 맡음: 0.5초 뒤 '들림', 움직이지 않고 떼면 체크(TF 전부터)
    check('칸 길게 누르기는 합 약 0.9초 뒤(750ms 안 들림, 1250ms 들림) -> 떼면 체크', l750 === 0 && l1250 === 1 && c600 === 0 && c750 === 0 && c1250 === 0 && cAfter === 1, { l750, l1250, c600, c750, c1250, cAfter })
  })

  await step('0.4초 누른 뒤 끌면 카메라 아님', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m())
    const p = await cellAt(page, m().F, 1)
    await page.__f.start(p)
    await sleep(520)
    for (let i = 1; i <= 8; i++) {
      await page.__f.move({ x: p.x, y: p.y - 12 * i })
      await sleep(20)
    }
    await sleep(200)
    await page.__f.end()
    await sleep(500)
    check('0.4초 누른 뒤 끌면 카메라 안 움직임(카드 동작), 카드는 고름', sameCam(k0, await settleCam(page)) && (await onlySel(page, m().F)), { ...delta(k0, await camOf(page)), sel: await selected(page) })
  })

  await step('안 고른 카드 몸통 두 손가락', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m(), '0,0,0.8')
    const r = await rect(page, `${item(m().F)} [data-board-scroll]:has([data-dir-grid])`)
    const a = { x: r.x + r.w * 0.35, y: r.y + r.h * 0.5, id: 1 }, b = { x: r.x + r.w * 0.65, y: r.y + r.h * 0.5, id: 2 }
    await page.__f.start(a)
    await sleep(40)
    await page.__f.start(a, b)
    for (let i = 1; i <= 8; i++) {
      await page.__f.move({ ...a, x: a.x - 10 * i }, { ...b, x: b.x + 10 * i })
      await sleep(25)
    }
    await page.__f.end()
    await sleep(700)
    const k1 = await settleCam(page)
    check('안 고른 카드 몸통에서 시작한 두 손가락 벌리기 = 확대(예전), 고름·click 없음', k1.s > k0.s * 1.2 && (await noSel(page)) && (await focusedCells(page, m().F)) === 0, { s: [k0.s, k1.s], sel: await selected(page) })
  })

  await step('이미지: 안 고름 = 카메라, 고름 = 그림', async () => {
    const views = { [m().I]: { s: 1.5, x: -300, y: -200 } }
    const page = await touchPage({ init: { fn: (v) => localStorage.setItem('nexus.user.viewer.views', JSON.stringify(v)), arg: views } })
    const k0 = await goBoard(page, m())
    const img = `${item(m().I)} [data-image-box] img`
    await page.waitForSelector(`${item(m().I)} [data-image-box][data-status="ok"]`)
    const before = await rect(page, img)
    await page.__f.swipe(ctr(await rect(page, `${item(m().I)} [data-image-box]`)), { x: 70, y: -40 })
    const k1 = await settleCam(page), mid = await rect(page, img)
    check('터치: 안 고른 이미지 카드 쓸기 = 카메라 이동(그림은 카드 안에서 그대로)', near(k1.tx - k0.tx, 70, 4) && near(k1.ty - k0.ty, -40, 4) && near(mid.x - before.x, 70, 4) && near(mid.y - before.y, -40, 4) && (await noSel(page)), { before, mid, ...delta(k0, k1) })
    await page.__f.tap(ctr(await rect(page, `${item(m().I)} [data-image-box]`)))
    await sleep(900)
    check('(준비) 탭으로 고름', await onlySel(page, m().I), await selected(page))
    const k2 = await settleCam(page), b2 = await rect(page, img)
    await page.__f.swipe(ctr(await rect(page, `${item(m().I)} [data-image-box]`)), { x: 60, y: 30 })
    const a2 = await rect(page, img)
    check('터치: 고른 이미지 카드 쓸기 = 그림 이동, 카메라 그대로', near(a2.x - b2.x, 60, 6) && near(a2.y - b2.y, 30, 6) && sameCam(k2, await settleCam(page)), { b2, a2, ...delta(k2, await camOf(page)) })
  })

  await step('머리 띠 단추에서 쓸기 = 카메라', async () => {
    const page = await touchPage()
    const k0 = await goBoard(page, m())
    await page.__f.swipe(ctr(await rect(page, `${item(m().F)} [data-card-head] [data-board-ui] button`)), { x: 0, y: 110 })
    const k1 = await settleCam(page)
    check('터치: 머리 띠 단추에서 쓸기 = 카메라 이동, 카드 안 닫힘·안 고름', near(k1.ty - k0.ty, 110, 4) && !!(await serverCard(m().hash, m().F)) && (await noSel(page)), { ...delta(k0, k1), sel: await selected(page) })
  })
}

// ============================================================ mode (이동·선택·간이 이동)
async function gMode() {
  const m = () => S.main
  await step('이동 모드 = 바탕 누름', async () => {
    const page = await open()
    await goBoard(page, m())
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-cam-pill]')
    const k0 = await settleCam(page)
    const p = await cellAt(page, m().F, 1)
    const k1 = await mdrag(page, p, { x: 80, y: 40 })
    check('이동 모드: 카드 몸통 끌기 = 카메라 이동(예전), 안 고름', near(k1.tx - k0.tx, 80, 3) && near(k1.ty - k0.ty, 40, 3) && (await noSel(page)), { ...delta(k0, k1), sel: await selected(page) })
    await click(page, await cellAt(page, m().F, 1))
    await sleep(700)
    check('이동 모드: 카드 몸통 탭 = 바탕 누름(안 고름, 칸 click 없음)', (await noSel(page)) && (await focusedCells(page, m().F)) === 0, { sel: await selected(page) })
    await page.keyboard.press('Escape')
  })

  await step('간이 이동(Shift 누른 채)', async () => {
    const page = await open()
    const k0 = await goBoard(page, m())
    await page.keyboard.down('ShiftLeft')
    await sleep(320)
    const p = await cellAt(page, m().F, 1)
    const k1 = await mdrag(page, p, { x: -80, y: 30 })
    await page.keyboard.up('ShiftLeft')
    check('간이 이동 모드: 카드 몸통 끌기 = 카메라 이동, 안 고름', near(k1.tx - k0.tx, -80, 3) && near(k1.ty - k0.ty, 30, 3) && (await noSel(page)), { ...delta(k0, k1), sel: await selected(page) })
  })

  await step('선택 모드 = 고르기', async () => {
    const page = await open()
    await goBoard(page, m())
    const bg = await blankPoint(page)
    await page.mouse.click(bg.x, bg.y, { button: 'right' })
    const row = page.locator('[data-row]').filter({ hasText: '선택 모드' })
    await row.waitFor({ state: 'visible' })
    await sleep(300)
    const b = await row.boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
    await sleep(100)
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForSelector('[data-sel-pill]')
    const marks = () => page.evaluate(() => [...document.querySelectorAll('[data-board-item]')].filter((el) => el.querySelector(':scope > [data-board-mark]')).map((el) => el.getAttribute('data-board-item')))
    const before = await marks()
    await click(page, await cellAt(page, m().F, 1))
    await sleep(700)
    const after = await marks()
    const pill = await page.locator('[data-sel-pill]').innerText()
    check('선택 모드: 카드 몸통 탭 = 고르기(선택 알약 1개), 칸 click 없음', /1/.test(pill) && (await focusedCells(page, m().F)) === 0, { pill: pill.replace(/\s+/g, ' '), before, after, cells: await focusedCells(page, m().F) })
    await page.keyboard.press('Escape')
  })
}

// ============================================================ admin (관리 탁자)
async function gAdmin() {
  const T_ADMIN = 'list@0_0_416_640,ldev@464_0_416_640,lpage@0_768_416_640@@f,lenv@0_864_560_640@@f'
  const item2 = (k) => item(k)
  const goAdmin = async (page, cam = '0,0,1') => {
    focus = page
    await Promise.all(shots)
    await page.goto(`${WEB_URL}/admin?t=${encodeURIComponent(T_ADMIN).replace(/%40/g, '@').replace(/%2C/g, ',')}&cam=${cam}`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    for (const k of ['list', 'ldev']) await page.waitForSelector(item2(k), { timeout: 15000, state: 'attached' })
    await page.waitForSelector(`${item2('list')} input[aria-label="검색"]`, { timeout: 15000 })
    await page.waitForSelector(`${item2('ldev')} input[aria-label="검색"]`, { timeout: 15000 })
    await sleep(600)
    await settleCam(page)
    await watchEvents(page)
    return camOf(page)
  }
  const bodyPoint = async (page, k, fx = 0.5, fy = 0.82) => ctr(await rect(page, item2(k)), fx, fy)

  await step('관리 탁자 몸통 끌기', async () => {
    const page = await open()
    const k0 = await goAdmin(page)
    const k1 = await mdrag(page, await bodyPoint(page, 'ldev'), { x: -100, y: -40 })
    const ev = await eventTypes(page)
    check('관리 탁자: 안 고른 카드 몸통 끌기 = 카메라 이동, 안 고름·click 없음', near(k1.tx - k0.tx, -100, 3) && near(k1.ty - k0.ty, -40, 3) && (await noSel(page)) && !ev.includes('click') && (await domSel(page)) === '', { ...delta(k0, k1), sel: await selected(page), ev })
  })

  await step('관리 탁자 단추 탭 = 고름 + click', async () => {
    const page = await open()
    await goAdmin(page)
    const chips = page.locator(`${item2('ldev')} [data-act="filter"]`)
    const n = await chips.count()
    const second = chips.nth(1)
    const before = await second.getAttribute('aria-pressed')
    const bb = await second.boundingBox()
    await click(page, { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 })
    await sleep(700)
    check('관리 탁자: 안 고른 카드의 필터 단추 탭 = 고르고 필터가 바뀜', (await onlySel(page, 'ldev')) && before === 'false' && (await second.getAttribute('aria-pressed')) === 'true', { n, before, after: await second.getAttribute('aria-pressed'), sel: await selected(page) })
  })

  await step('관리 탁자 입력칸 탭 = 포커스, 다른 카드 몸통 탭 = 풀림', async () => {
    const page = await open()
    await goAdmin(page)
    const r = await rect(page, `${item2('list')} input[aria-label="검색"]`)
    await click(page, ctr(r, 0.4, 0.5))
    await sleep(500)
    const a0 = await activeInfo(page)
    await page.keyboard.type('ab')
    check('관리 탁자: 안 고른 카드의 입력칸 탭 = 고르고 포커스', (await onlySel(page, 'list')) && a0.tag === 'INPUT' && a0.item === 'list' && (await page.locator(`${item2('list')} input[aria-label="검색"]`).inputValue()) === 'ab', { sel: await selected(page), a0 })
    await click(page, await bodyPoint(page, 'ldev'))
    await sleep(500)
    const a1 = await activeInfo(page)
    check('관리 탁자: 다른 카드 몸통 탭 = 그 카드 고름 + 옛 입력칸 포커스 풀림', (await onlySel(page, 'ldev')) && a1.tag !== 'INPUT', { sel: await selected(page), a1 })
  })

  await step('관리 탁자 입력칸 끌기', async () => {
    const page = await open()
    const k0 = await goAdmin(page)
    const r = await rect(page, `${item2('list')} input[aria-label="검색"]`)
    const k1 = await mdrag(page, ctr(r, 0.4, 0.5), { x: 90, y: 0 })
    const a = await activeInfo(page)
    check('관리 탁자: 안 고른 카드 입력칸에서 끌기 = 카메라 이동, 포커스 안 감', near(k1.tx - k0.tx, 90, 3) && a.tag !== 'INPUT' && (await noSel(page)), { ...delta(k0, k1), a })
  })

  await step('관리 탁자 잘린 카드 탭 = 다 보이게', async () => {
    const page = await open()
    const k0 = await goAdmin(page, '-200,0,1')
    const before = await rect(page, item2('list'))
    const p = await bodyPoint(page, 'list', 0.75, 0.82)
    await trace(page)
    await click(page, p)
    await sleep(900)
    const k1 = await settleCam(page), after = await rect(page, item2('list')), t = await traced(page)
    check('관리 탁자: 잘린 카드 탭 = 뗀 뒤 300ms 전엔 그대로, 뒤 다 보이게(왼쪽 끝, 세로·배율 그대로)', notBefore(t) && near(after.x, 0, 1.5) && near(k1.ty, k0.ty, 0.8) && near(k1.s, k0.s, 0.001) && (await onlySel(page, 'list')), { before, after, ...t, ...delta(k0, k1) })
    // 이미 고른 카드 다시 탭 = 그대로
    const bg = await blankPoint(page)
    await mdrag(page, bg, { x: -200, y: 0 })
    const k2 = await settleCam(page)
    await click(page, await bodyPoint(page, 'list', 0.8, 0.82))
    await sleep(900)
    check('관리 탁자: 이미 고른 잘린 카드 다시 탭 = 카메라 그대로', sameCam(k2, await settleCam(page)), delta(k2, await camOf(page)))
  })

  await step('관리 탁자 터치: 쓸기·탭', async () => {
    const page = await open({ touch: true })
    const f = await fingers(page)
    const k0 = await goAdmin(page)
    await f.swipe(await bodyPoint(page, 'ldev'), { x: 0, y: -80 })
    const k1 = await settleCam(page)
    check('관리 탁자 터치: 안 고른 카드 몸통 쓸기 = 카메라 이동, 안 고름', near(k1.ty - k0.ty, -80, 4) && (await noSel(page)), { ...delta(k0, k1), sel: await selected(page) })
    await f.tap(await bodyPoint(page, 'ldev'))
    await sleep(700)
    check('관리 탁자 터치: 탭 = 고름', await onlySel(page, 'ldev'), await selected(page))
  })
}

// ============================================================ fix (F1~F3, 2026-12-27)
// F1 = 축마다 다 보이면 안 움직임 · F2 = 안 고른 카드의 펼침 목록이 첫 클릭에 열림 · F3 = 휠 버튼·취소한 이동 키 누름은 뗄 때 고름
const UPD = 'f19-upd'
const UPD_KEY = `x${UPD}~v1`
const OWN_KEY = 'df19-own'
const encodeT = (cards) => cards.map(([k, x, y, w, h, p]) => `${encodeURIComponent(k)}@${x}_${y}_${w}_${h}${p ? `@${p}` : ''}`).join(',')

async function setupFix() {
  await must('POST', '/admin/updates/devices', { mainKey: UPD, memo: '' })
  await must('POST', `/admin/updates/bundles/build/${UPD}`, { version: 'v1' })
  await must('POST', '/admin/devices', { ownerId: T.A.uid, mainKey: 'f19-own', apiKey: '' })
  await T.env.makeUser('f19chk-b') // 주인 후보
  psql(`INSERT INTO updaters (main_key, sub_key, os, arch, install_dir, installed_version, last_seen_at) VALUES ('${UPD}','s1','linux','amd64','/opt/p','v0',now()), ('${UPD}','s2','linux','amd64','/opt/q','v0',now())`, DB)
}

// 관리 탁자 열기. path = 'updater'(시험 카드) | 'admin'(장비 카드). updater 인스턴스는 보기만 "붙어 있음"으로 바꿈(f7-updater와 같은 방식)
async function goDesk(page, path, { cam = '0,0,1', card } = {}) {
  focus = page
  await Promise.all(shots)
  const key = card ?? (path === 'updater' ? UPD_KEY : OWN_KEY)
  if (path === 'updater')
    await page.route(new RegExp(`/api/admin/updates/devices/${UPD}$`), async (r) => {
      if (r.request().method() !== 'GET') return r.fallback()
      const res = await r.fetch()
      const j = await res.json()
      j.instances = j.instances.map((i) => ({ ...i, online: true }))
      await r.fulfill({ response: res, json: j })
    })
  await page.goto(`${WEB_URL}/${path}?t=${encodeT([['list', 0, 0, 420, 600], [key, 448, 0, 480, 720, 'list']])}&cam=${cam}`)
  await page.waitForSelector(item(key), { timeout: 20000 })
  const ready = path === 'updater' ? `${item(key)} [role=combobox]:not([aria-disabled="true"])` : `${item(key)} [data-owner] input:not([disabled])`
  await page.waitForSelector(ready, { timeout: 15000 })
  await sleep(900)
  await settleCam(page)
  return camOf(page)
}
const lists = (page) => page.locator('[role=listbox]').count()
const expanded = (page) => page.evaluate(() => [...document.querySelectorAll('[data-board-item] [role=combobox]')].some((e) => e.getAttribute('aria-expanded') === 'true'))
const leftOf = async (page, sel, dx = 50) => {
  const r = await rect(page, sel)
  return { x: r.x + Math.min(dx, r.w / 2), y: r.y + r.h / 2 }
}
const SELECT = `${item(UPD_KEY)} [role=combobox]`
const OWNER = `${item(OWN_KEY)} [data-owner] input`
const ARROW_BTN = `${item(OWN_KEY)} [data-owner] .MuiAutocomplete-popupIndicator`
const KINDS2 = [
  ['Select(시험 카드 대상)', 'updater', UPD_KEY, SELECT],
  ['Autocomplete(장비 카드 주인)', 'admin', OWN_KEY, OWNER],
]

// 첫 클릭 = 고름 + 열림, 0.6초 뒤에도 열림·카메라 그대로. 연 직후의 카메라를 돌려줌
async function firstOpen(page, label, key, sel, { touch = false, point } = {}) {
  const p = point ?? (await leftOf(page, sel))
  const sel0 = await selected(page)
  const k0 = await settleCam(page)
  await trace(page)
  if (touch) await page.touchscreen.tap(p.x, p.y)
  else await click(page, p)
  await sleep(150)
  const n1 = await lists(page)
  await sleep(700)
  const n2 = await lists(page), t = await traced(page), k1 = await camOf(page)
  check(`${label}: 첫 ${touch ? '탭' : '클릭'} = 카드 고름 + 목록 열림`, !sel0.length && (await onlySel(page, key)) && n1 === 1, { sel0, sel: await selected(page), n1 })
  check(`${label}: 0.6초 뒤에도 열림`, n2 === 1 && (await expanded(page)), { n2 })
  check(`${label}: 목록이 열린 동안 카메라 그대로`, t.movedAt === null && sameCam(k0, k1), { ...t, ...delta(k0, k1) })
  return k1
}

async function gFixList() {
  for (const [label, path, key, sel] of KINDS2) {
    await step(`${label} 첫 클릭·고르기`, async () => {
      const page = await open()
      await goDesk(page, path)
      const inputText = () => (path === 'updater' ? page.locator(sel).textContent() : page.locator(sel).inputValue())
      const v0 = await inputText()
      await firstOpen(page, label, key, sel)
      const opts = page.locator('[role=listbox] [role=option]')
      const texts = await opts.allTextContents()
      const other = texts.findIndex((x) => x !== v0)
      const ob = await opts.nth(other).boundingBox()
      await click(page, { x: ob.x + ob.width / 2, y: ob.y + ob.height / 2 })
      await sleep(800)
      if (path === 'updater') {
        const v1 = await inputText()
        const target = await page.locator(`${item(key)} [data-upd-target]`).first().getAttribute('data-upd-target')
        check(`${label}: 항목 하나를 한 번 눌러 고름 = 값이 바뀌고 닫힘`, (await lists(page)) === 0 && v1 !== v0 && !!target, { v0, v1, target, n: await lists(page), texts })
      } else {
        const dlg = page.getByRole('dialog')
        const body = (await dlg.count()) ? await dlg.first().textContent() : ''
        check(`${label}: 항목 하나를 한 번 눌러 고름 = 닫히고 "주인 바꾸기" 확인 창(고른 이름)`, (await lists(page)) === 0 && /주인 바꾸기/.test(body) && body.includes(texts[other]), { n: await lists(page), body, texts })
        await dlg.getByRole('button', { name: '취소' }).click()
        await sleep(600)
        check(`${label}: 취소(저장 안 함) = 원래 값·서버 주인 그대로`, (await inputText()) === v0 && (await must('GET', '/admin/devices/f19-own')).ownerId === T.A.uid, { v0, v1: await inputText() })
      }
    })

    for (const how of ['바깥 바탕 클릭', 'Esc', '같은 탁자 다른 카드 몸통 클릭', '같은 탁자 다른 카드 머리 띠 클릭']) {
      await step(`${label} 닫기(${how})`, async () => {
        const page = await open()
        await goDesk(page, path)
        const bg = await blankPoint(page) // 열기 전에 잼(Select 메뉴의 backdrop이 화면을 덮음)
        await firstOpen(page, `${label}(${how} 앞)`, key, sel)
        const k0 = await settleCam(page)
        if (how === 'Esc') await page.keyboard.press('Escape')
        else if (how === '바깥 바탕 클릭') await click(page, bg)
        else if (how.includes('몸통')) await click(page, ctr(await rect(page, item('list')), 0.5, 0.85))
        else await click(page, ctr(await rect(page, `${item('list')} [data-card-head]`), 0.2, 0.5))
        await sleep(900)
        check(`${label}: 다시 첫 클릭으로 연 목록이 ${how}로 닫힘`, (await lists(page)) === 0 && !(await expanded(page)), { n: await lists(page), sel: await selected(page), moved: delta(k0, await camOf(page)) })
      })
    }

    await step(`${label} 끌기`, async () => {
      const page = await open()
      const k0 = await goDesk(page, path)
      const p = await leftOf(page, sel)
      let mid
      const k1 = await mdrag(page, p, { x: -90, y: 50 }, { during: async () => (mid = await lists(page)) })
      await sleep(500)
      check(`${label}: 안 고른 카드의 그 칸에서 끌기 = 화면 이동만 · 안 고름 · 목록 안 열림`, near(k1.tx - k0.tx, -90, 3) && near(k1.ty - k0.ty, 50, 3) && (await noSel(page)) && mid === 0 && (await lists(page)) === 0, { ...delta(k0, k1), mid, n: await lists(page), sel: await selected(page) })
    })

    await step(`${label} 고른 카드에서 클릭(그대로)`, async () => {
      const page = await open()
      await goDesk(page, path)
      const h = await rect(page, `${item(key)} [data-card-head]`)
      await click(page, { x: h.x + 60, y: h.y + h.h / 2 })
      await sleep(900)
      await click(page, await leftOf(page, sel))
      await sleep(800)
      check(`${label}: 이미 고른 카드에서 클릭 = 열리고 남음`, (await onlySel(page, key)) && (await lists(page)) === 1, { sel: await selected(page), n: await lists(page) })
      await page.keyboard.press('Escape')
    })

    await step(`${label} 잘린 카드 첫 클릭`, async () => {
      const page = await open()
      await goDesk(page, path, { cam: '0,280,1' }) // 카드 y 280..1000 = 아래 100 잘림, 그 칸은 보임
      const before = await rect(page, item(key))
      check(`${label}: (준비) 카드 아래가 잘림`, before.y + before.h > VIEW.height + 50, before)
      await firstOpen(page, `${label}(잘린 카드)`, key, sel)
      await page.keyboard.press('Escape')
      await sleep(900)
      check(`${label}(잘린 카드): Esc로 닫은 뒤에도 카메라 그대로`, near((await rect(page, item(key))).y, before.y, 1), { before, after: await rect(page, item(key)) })
    })

    await step(`${label} 그 칸이 잘린 카드 첫 클릭`, async () => {
      const page = await open()
      await goDesk(page, path)
      const r = await rect(page, sel)
      const tx = VIEW.width - (r.x + r.w) + 60 // 그 칸 오른쪽 60px이 화면 밖
      const page2 = await open()
      await goDesk(page2, path, { cam: `${Math.round(tx)},0,1` })
      const rr = await rect(page2, sel)
      check(`${label}: (준비) 누를 칸 자체가 오른쪽에서 잘림`, rr.x + rr.w > VIEW.width + 20 && rr.x < VIEW.width - 60, rr)
      await firstOpen(page2, `${label}(칸이 잘림)`, key, sel, { point: { x: rr.x + 30, y: rr.y + rr.h / 2 } })
    })

    await step(`${label} 잘린 카드(대조)`, async () => {
      const page = await open()
      const k0 = await goDesk(page, path, { cam: '0,280,1' })
      const r = await rect(page, item(key))
      await click(page, { x: r.x + 12, y: r.y + 120 })
      await sleep(1000)
      const k1 = await settleCam(page)
      check(`(대조) ${label}: 같은 잘린 카드의 목록 아닌 몸통 탭 = 다 보이게 움직임`, (await onlySel(page, key)) && k0.ty - k1.ty > 60 && (await lists(page)) === 0, { ...delta(k0, k1), sel: await selected(page) })
    })

    await step(`${label} 폰 첫 탭`, async () => {
      const page = await open({ touch: true })
      await goDesk(page, path)
      await firstOpen(page, `${label}(폰 흉내)`, key, sel, { touch: true })
    })
  }

  await step('Autocomplete 화살표 단추 첫 클릭', async () => {
    const page = await open()
    await goDesk(page, 'admin')
    const b = await rect(page, ARROW_BTN)
    await firstOpen(page, 'Autocomplete 화살표 단추', OWN_KEY, ARROW_BTN, { point: ctr(b) })
    await page.keyboard.press('Escape')
    await sleep(400)
    check('Autocomplete 화살표 단추: Esc로 닫힘', (await lists(page)) === 0, await lists(page))
  })

  await step('Autocomplete 화살표 단추 첫 클릭(잘린 카드)', async () => {
    const page = await open()
    await goDesk(page, 'admin', { cam: '0,280,1' })
    await firstOpen(page, 'Autocomplete 화살표 단추(잘린 카드)', OWN_KEY, ARROW_BTN, { point: ctr(await rect(page, ARROW_BTN)) })
  })
}

async function gFixReveal() {
  const m = () => S.main
  const W = VIEW.width, H = VIEW.height
  const cardR = (page) => rect(page, item(m().F)) // F = (48,48,400x336)
  const tapAt = async (name, cam, fn) => {
    await step(name, async () => {
      const page = await open()
      const k0 = await goBoard(page, m(), cam)
      const before = await cardR(page)
      await trace(page)
      await click(page, await cellAt(page, m().F, 0))
      await sleep(900)
      const k1 = await settleCam(page), after = await cardR(page), t = await traced(page)
      check(`${name}: (준비) 탭 = 고름`, await onlySel(page, m().F), await selected(page))
      fn({ name, k0, k1, before, after, t })
    })
  }
  const still = (cam, what) => tapAt(what, cam, ({ name, k0, k1, before, t }) => check(`${name} = 카메라 그대로`, t.movedAt === null && sameCam(k0, k1, 0.3), { before, ...t, ...delta(k0, k1) }))
  await still('-44,0,1', 'F1 탭: 왼쪽에서 4px(다 보임)')
  await still('-48,0,1', 'F1 탭: 왼쪽에 붙음 0px(다 보임)')
  await still(`${W - 4 - 448},0,1`, 'F1 탭: 오른쪽에서 4px(다 보임)')
  await still(`0,${H - 4 - 384},1`, 'F1 탭: 아래에서 4px(다 보임)')
  await still(`-44,${H - 4 - 384},1`, 'F1 탭: 왼쪽·아래 4px(다 보임)')
  await still('0,-48,1', 'F1 탭: 위에 붙음 0px(다 보임)')
  await tapAt('F1 탭: 왼쪽 1px 잘림', '-49,0,1', ({ name, k0, k1, after }) => check(`${name} = 가로만 왼쪽 끝, 세로 그대로`, near(after.x, 0, 0.6) && near(k1.ty, k0.ty, 0.3), { after, ...delta(k0, k1) }))
  await tapAt('F1 탭: 오른쪽 1px 잘림', `${W + 1 - 448},0,1`, ({ name, k0, k1, after }) => check(`${name} = 가로만 오른쪽 끝`, near(after.x + after.w, W, 0.6) && near(k1.ty, k0.ty, 0.3), { after, ...delta(k0, k1) }))
  await tapAt('F1 탭: 왼쪽 4px(다 보임) + 아래 3px 잘림', `-44,${H + 3 - 384},1`, ({ name, k0, k1, after }) => check(`${name} = 세로만 아래 여백 32, 가로(4px) 그대로`, near(after.y + after.h, H - BOTTOM, 0.6) && near(k1.tx, k0.tx, 0.3) && near(after.x, 4, 0.6), { after, ...delta(k0, k1) }))
  await tapAt('F1 탭: 위 2px 잘림 + 오른쪽 4px(다 보임)', `${W - 4 - 448},-50,1`, ({ name, k0, k1, after }) => check(`${name} = 세로만 위 0, 가로 그대로`, near(after.y, 0, 0.6) && near(k1.tx, k0.tx, 0.3), { after, ...delta(k0, k1) }))

  // 키보드 이동(왼쪽 Shift + 화살표): F를 고른 뒤 오른쪽 = D(464,48,432x336)
  const kb = async (name, cam, fn) => {
    await step(name, async () => {
      const page = await open()
      await goBoard(page, m(), cam)
      const h = await rect(page, `${item(m().F)} [data-card-head]`)
      await click(page, { x: h.x + h.w / 2, y: h.y + h.h / 2 })
      await sleep(900)
      const k0 = await settleCam(page)
      const before = await rect(page, item(m().D))
      check(`${name}: (준비) F 고름`, await onlySel(page, m().F), await selected(page))
      await page.keyboard.down('ShiftLeft')
      await sleep(280)
      await page.keyboard.press('ArrowRight')
      await sleep(80)
      await page.keyboard.up('ShiftLeft')
      await sleep(900)
      const k1 = await settleCam(page), after = await rect(page, item(m().D))
      check(`${name}: (준비) D로 감`, await onlySel(page, m().D), await selected(page))
      fn({ name, k0, k1, before, after })
    })
  }
  await kb('F1 키보드: D가 오른쪽·아래 4px(다 보임)', `${W - 4 - 896},${H - 4 - 384},1`, ({ name, k0, k1, before }) => check(`${name} = 카메라 그대로`, sameCam(k0, k1, 0.3), { before, ...delta(k0, k1) }))
  await kb('F1 키보드: D 오른쪽 3px 잘림 + 아래 4px', `${W + 3 - 896},${H - 4 - 384},1`, ({ name, k0, k1, after }) => check(`${name} = 가로만 오른쪽 끝, 세로 그대로`, near(after.x + after.w, W, 0.6) && near(k1.ty, k0.ty, 0.3), { after, ...delta(k0, k1) }))

  // 관리 탁자도 같은 규칙: list = (0,0,420x600)
  for (const [name, cam, expectX] of [
    ['F1 관리 탁자 탭: 왼쪽에서 4px(다 보임)', '4,0,1', 4],
    ['F1 관리 탁자 탭: 왼쪽 1px 잘림', '-1,0,1', 0],
  ]) {
    await step(name, async () => {
      const page = await open()
      const k0 = await goDesk(page, 'admin', { cam })
      await click(page, ctr(await rect(page, item('list')), 0.5, 0.85))
      await sleep(900)
      const k1 = await settleCam(page), after = await rect(page, item('list'))
      check(`${name} = ${expectX === 0 ? '왼쪽 끝으로' : '카메라 그대로'}`, (await onlySel(page, 'list')) && near(after.x, expectX, 0.6) && near(k1.ty, k0.ty, 0.3), { after, sel: await selected(page), ...delta(k0, k1) })
    })
  }
}

async function gFixPress() {
  const m = () => S.main
  const ALT_MOVE = { fn: () => localStorage.setItem('nexus.user.settings.moveKey', '"AltLeft"') } // 이 창에서만 이동 모드 키 = 왼쪽 Alt
  const camRule = (page) => page.evaluate(() => ({ host: !!document.querySelector('[data-board-host]')?.hasAttribute('data-board-cam'), pill: !!document.querySelector('[data-cam-pill]'), gauge: !!document.querySelector('[data-hold-gauge]') }))
  const ruleOff = (u) => !u.host && !u.pill && !u.gauge
  const cancelAlt = async (page) => {
    await page.keyboard.down('AltLeft')
    await page.keyboard.press('b')
    await sleep(400)
  }
  for (const [label, button, alt] of [
    ['휠 버튼', 'middle', false],
    ['이동 키(Alt) 취소 뒤 왼쪽', 'left', true],
  ]) {
    const openF = async () => {
      const page = await open(alt ? { init: ALT_MOVE } : {})
      const k0 = await goBoard(page, m())
      const p = await cellAt(page, m().F, 4)
      if (alt) {
        await cancelAlt(page)
        const u = await camRule(page)
        check(`${label}: (준비) 이동 모드 취소됨`, ruleOff(u), u)
      }
      await page.mouse.move(p.x, p.y)
      return { page, k0, p }
    }
    const done = async (page) => alt && (await page.keyboard.up('AltLeft'))

    await step(`F3 ${label} 누르고 뗌`, async () => {
      const { page, k0 } = await openF()
      await page.mouse.down({ button })
      await sleep(600)
      const held = await selected(page)
      await page.mouse.up({ button })
      await sleep(900)
      check(`${label}: 누르고 있는 동안 안 고름 -> 떼면 고름`, !held.length && (await onlySel(page, m().F)), { held, after: await selected(page) })
      check(`${label}: 카메라 그대로 · 칸 data-focused 없음 · 체크 없음`, sameCam(k0, await settleCam(page), 0.3) && (await focusedCells(page, m().F)) === 0 && (await checkedCells(page, m().F)) === 0, delta(k0, await camOf(page)))
      await done(page)
    })

    await step(`F3 ${label} 5px 흔들림`, async () => {
      const { page, k0, p } = await openF()
      await page.mouse.down({ button })
      await page.mouse.move(p.x + 4, p.y + 3, { steps: 3 })
      await sleep(170)
      await page.mouse.up({ button })
      await sleep(900)
      check(`${label}: 5px만 움직이고 뗌 = 고름`, await onlySel(page, m().F), { sel: await selected(page), ...delta(k0, await settleCam(page)) })
      await done(page)
    })

    await step(`F3 ${label} 끌기`, async () => {
      const { page, k0, p } = await openF()
      let mid
      const k1 = await mdrag(page, p, { x: -110, y: -50 }, { button, during: async () => (mid = await selected(page)) })
      await sleep(500)
      check(`${label}: 8px 넘게 끌면 화면 이동만(끈 만큼) · 안 고름`, near(k1.tx - k0.tx, -110, 3) && near(k1.ty - k0.ty, -50, 3) && !mid.length && (await noSel(page)) && (await domSel(page)) === '', { ...delta(k0, k1), mid, after: await selected(page) })
      await done(page)
    })

    await step(`F3 ${label} 끌었다 제자리`, async () => {
      const { page, p } = await openF()
      await page.mouse.down({ button })
      await page.mouse.move(p.x + 40, p.y, { steps: 5 })
      await page.mouse.move(p.x, p.y, { steps: 5 })
      await sleep(170)
      await page.mouse.up({ button })
      await sleep(900)
      check(`${label}: 8px 넘게 갔다가 제자리에서 뗌 = 안 고름`, await noSel(page), await selected(page))
      await done(page)
    })

    await step(`F3 ${label} 빈 바탕`, async () => {
      const { page } = await openF()
      const h = await rect(page, `${item(m().D)} [data-card-head]`)
      await done(page)
      await click(page, { x: h.x + 60, y: h.y + h.h / 2 })
      await sleep(900)
      const bg = await blankPoint(page)
      if (alt) await cancelAlt(page)
      await page.mouse.click(bg.x, bg.y, { button })
      await sleep(700)
      check(`${label}: 빈 바탕을 눌렀다 뗌 = 고른 카드 그대로`, await onlySel(page, m().D), await selected(page))
      await done(page)
    })
  }

  await step('F3 대조: 취소 안 한 이동 키 + 클릭', async () => {
    const page = await open({ init: ALT_MOVE })
    await goBoard(page, m())
    const p = await cellAt(page, m().F, 4)
    await page.keyboard.down('AltLeft')
    await sleep(700)
    const u = await camRule(page)
    await click(page, p)
    await sleep(700)
    await page.keyboard.up('AltLeft')
    check('(대조) 이동 모드인 채(취소 안 함) 클릭 = 안 고름', !ruleOff(u) && (await noSel(page)), { rule: u, sel: await selected(page) })
  })

  await step('F3 휠 버튼: 터미널 포커스·잘린 카드(약속 밖)', async () => {
    const page = await open()
    await goBoard(page, m())
    await focusTermByClick(page, m().A)
    const f = await rect(page, `${item(m().F)} [data-card-head]`)
    const b = await rect(page, termSel(m().B))
    await page.mouse.click(b.x + b.w * 0.5, b.y + b.h * 0.5, { button: 'middle' })
    await sleep(900)
    extra(`터미널 A에 포커스 둔 채 안 고른 터미널 B를 휠 버튼 클릭: 고름=${fmt(await selected(page))} (B=${m().B.id}), 포커스 카드=${fmt((await activeInfo(page)).item)} (A=${m().A.id})`)
    await page.mouse.click(f.x + 80, f.y + f.h + 40, { button: 'middle' })
    await sleep(900)
    extra(`이어서 안 고른 폴더 카드 F를 휠 버튼 클릭: 고름=${fmt(await selected(page))} (F=${m().F}), 포커스 카드=${fmt((await activeInfo(page)).item)}`)
    const page2 = await open()
    const k0 = await goBoard(page2, m(), '-248,0,1')
    const p = await cellAt(page2, m().F, 0)
    await page2.mouse.click(p.x, p.y, { button: 'middle' })
    await sleep(900)
    extra(`잘린 안 고른 카드를 휠 버튼 클릭: 고름=${fmt(await selected(page2))}, 카메라 이동=${!sameCam(k0, await settleCam(page2))}`)
  })
}

async function gFix() {
  await setupFix()
  await gFixReveal()
  await gFixList()
  await gFixPress()
}

// ============================================================ 실행
const GROUPS = [
  ['drag', '안 고른 카드 끌기', gDrag],
  ['tap', '안 고른 카드 탭', gTap],
  ['same', '고른 카드·머리 띠 그대로', gSame],
  ['reveal', '잘린 카드 다 보이게', gReveal],
  ['big', '화면보다 긴 카드·키보드 이동', gBig],
  ['touch', '터치', gTouch],
  ['mode', '이동·선택 모드', gMode],
  ['admin', '관리 탁자', gAdmin],
  ['fix', 'F1~F3 고친 것', gFix],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const hard = setTimeout(async () => {
  console.log('시간 초과(20분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 20 * 60_000)
hard.unref()

const times = []
let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  T.A = await env.makeUser('f19chk-a') // 첫 회원 = 관리자
  T.inst = await env.startWorker(T.A)
  T.fx = makeFixtures(env)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  const ctx = await T.browser.newContext({ viewport: VIEW })
  const warm = await ctx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await loginUI(warm, 'f19chk-a')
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
  check('콘솔 오류 없음', bad.length === 0, bad.slice(0, 8).map((e) => `[${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(' | '))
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
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 600) : ''}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
