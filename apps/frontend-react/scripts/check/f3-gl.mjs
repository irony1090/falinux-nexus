// H2(터미널 WebGL 그리기) 시험: 터미널 카드를 실제 supervisor + 시험용 worker(장비 f3-chk)에 붙여 headless Chrome 두 가지(GPU 켠 것 = 하드웨어 GL, 기본 = SwiftShader)로 확인한다.
// 환경 = f3-env(임시 DB nexus_f3term_tmp + supervisor 5051 + worker + vite 5062). 개발 서버·개발 DB·systemd 서비스는 안 건드림. 다른 f3 시험과 동시에 못 돌림(포트가 같음).
// 실행: node scripts/check/f3-gl.mjs     환경변수: ONLY=pick,same,set,max,away,offsize,lost,keep(골라 실행) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 필요: /usr/bin/google-chrome + 이 PC에서 Vulkan으로 하드웨어 GL(pick 묶음 첫 통제 항목이 확인). lost = 약 2분, 전체 = 약 6분
// 값(항목 이름·시간·개수·칸 폭)은 프론트 상수를 읽지 않고 이 파일에 직접 적었다. 문서에 없는 동작은 "(약속 밖)" 표시
// 터미널 값은 개발 빌드의 window.__term(handleOf(uid).term · usesGl() · gl() · store.get())으로 읽는다
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, sleep } from './lib.mjs'
import { PW, WEB_URL, startEnv } from './f3-env.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()

// ---- 약속 문서의 값 ----
const PREF_KEY = 'nexus.user.settings.termGl' // 값 = JSON 문자열("on"·"off"), 자동 = 키 없음
const GPU_ARGS = ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan']
const SOFT_GL = /swiftshader|llvmpipe|software/i
const MAX_GL = 8
const CELL_DOM = 8.402 // Cousine 14px 글자 폭
const CELL_GL = 8.0 // dpr 1에서 WebGL 칸 폭(기기 px로 내림)
const AWAY_KEEP = 5000 // 화면 밖 5초 = 아직 WebGL
const AWAY_DROP = 12000 // 12초 = DOM
const RETRY_NOT_YET = 20000 // 잃은 뒤 20초 = 아직 DOM
const RETRY_BY = 45000 // 45초 안에 = 다시 WebGL(30초 뒤 한 번)
const PHONE = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
const PC = { viewport: { width: 1280, height: 800 } }
const PROMPT = /f3\$/
const SHELL_TOKEN = '{WORKER_SHELL}'
const FIT_WAIT = 150

// ---- 결과 ----
const results = []
const notes = []
let GROUP = '?'
const FOCUS = { page: null }
const shots = []
let shotN = 0
function check(name, ok, note = '', extra = false) {
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${extra ? '  (약속 밖)' : ''}${!ok && note ? '  -- ' + String(note).slice(0, 400) : ''}`)
  if (!ok && FOCUS.page && !FOCUS.page.isClosed()) shots.push(FOCUS.page.screenshot({ path: `${OUT}/f3-gl-${GROUP}-${++shotN}.png` }).catch(() => {}))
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

// ---- 도우미 ----
async function waitFor(fn, ms = 4000, step = 100) {
  const end = Date.now() + ms
  for (;;) {
    let v
    try {
      v = await fn()
    } catch {
      v = false
    }
    if (v) return v
    if (Date.now() > end) return false
    await sleep(step)
  }
}
const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const S = (id) => `[data-board-item="${id}"]`
const T = (uid) => `[data-term-uid="${uid}"]`
const fmt = (o) => JSON.stringify(o)
const r3 = (n) => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n)
const has = async (page, sel) => (await page.locator(sel).count()) > 0
const enc = encodeURIComponent
const box = (page, sel) => page.locator(sel).first().boundingBox()

const camOf = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    if (!w) return null
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
async function settleCam(page, ms = 4000) {
  let last = null, same = 0
  const end = Date.now() + ms
  while (Date.now() < end) {
    const k = await camOf(page)
    if (k && last && near(k.s, last.s, 0.0005) && near(k.tx, last.tx, 0.3) && near(k.ty, last.ty, 0.3)) {
      if (++same >= 4) return k
    } else same = 0
    last = k
    await sleep(100)
  }
  return last
}
async function dragMouse(page, from, to, { steps = 12, hold = 160, pause = 0, during } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
    if (pause) await sleep(pause)
  }
  await sleep(hold)
  if (during) await during()
  await page.mouse.up()
}
// 바탕(카드·단추 없는 자리)을 끌어 카메라를 dx(화면 px)만큼 옮긴다
async function pan(page, dx) {
  const from = await page.evaluate((dx) => {
    const W = window.innerWidth, H = window.innerHeight
    const free = (x, y) => {
      const e = document.elementFromPoint(x, y)
      return !!e?.closest('[data-board-host]') && !e.closest('[data-board-item], [data-board-ui], button, [role=dialog], [role=menu], input')
    }
    for (const fy of [0.72, 0.8, 0.65, 0.9, 0.55]) {
      for (let i = 0; i < 12; i++) {
        const x = dx < 0 ? W - 40 - i * 15 : 40 + i * 15
        const y = H * fy
        if (x + dx > 5 && x + dx < W - 5 && free(x, y)) return { x, y }
      }
    }
    return null
  }, dx)
  if (!from) throw new Error(`바탕을 끌 빈 자리를 못 찾음(dx ${dx})`)
  const at = () => page.evaluate(([x, y]) => {
    const e = document.elementFromPoint(x, y), a = document.activeElement
    return { under: e ? `${e.tagName} ${[...e.attributes].map((v) => v.name).filter((n) => n.startsWith('data-')).join(' ')}` : null, focus: a?.className || a?.tagName }
  }, [from.x, from.y])
  const k0 = await camOf(page), before = await at()
  await dragMouse(page, from, { x: from.x + dx, y: from.y }, { steps: 14, hold: 250 })
  const k1 = await settleCam(page)
  if (!near(k1.tx - k0.tx, dx, 40)) info(`끌기 ${dx}px가 카메라를 안 옮김: tx ${r3(k0.tx)} -> ${r3(k1.tx)}, 시작점 ${fmt(from)} 누르기 전 ${fmt(before)} 뒤 ${fmt(await at())}`)
  return k1
}

// ---- 터미널 화면 읽기(window.__term) ----
const termLines = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active, out = []
    for (let i = 0; i < b.length; i++) out.push(b.getLine(i)?.translateToString(true) ?? '')
    return out
  }, uid)
const termState = (page, uid) =>
  page.evaluate((u) => {
    const h = window.__term?.handleOf(u), t = h?.term
    if (!t) return null
    const p = h.fit.proposeDimensions()
    return {
      cols: t.cols, rows: t.rows, viewportY: t.buffer.active.viewportY, cursorX: t.buffer.active.cursorX,
      sel: t.getSelection(), propose: p ? { cols: p.cols, rows: p.rows } : null,
    }
  }, uid)
// 그리기 상태. 카드가 DOM에서 떨어져 있어도 읽히게 handle의 element를 본다
const glState = (page, uid) =>
  page.evaluate((u) => {
    const h = window.__term?.handleOf(u)
    const el = h?.term.element
    if (!el) return null
    return {
      attr: el.getAttribute('data-term-gl'),
      uses: typeof h.usesGl === 'function' ? h.usesGl() : 'usesGl 없음',
      canvas: el.querySelectorAll('.xterm-screen canvas').length,
      spans: el.querySelectorAll('.xterm-rows span').length,
    }
  }, uid)
const glInfo = (page) => page.evaluate(() => (typeof window.__term?.gl === 'function' ? window.__term.gl() : null))
const isGl = (s) => !!s && s.attr === '1' && s.uses === true && s.canvas >= 1 && s.spans === 0
const isDom = (s) => !!s && s.attr === '0' && s.uses === false && s.canvas === 0 && s.spans > 0
// want = 'gl' | 'dom'. 맞으면 true, 시간 안에 안 맞으면 false
const waitGl = async (page, uid, want, ms = 8000) => !!(await waitFor(async () => (want === 'gl' ? isGl : isDom)(await glState(page, uid)), ms, 150))
async function expectGl(page, uid, want, name, { ms = 8000, stay = 0, extra = false } = {}) {
  let ok = await waitGl(page, uid, want, ms)
  if (ok && stay) {
    await sleep(stay)
    ok = (want === 'gl' ? isGl : isDom)(await glState(page, uid))
  }
  return check(name, ok, fmt({ state: await glState(page, uid), gl: await glInfo(page) }), extra)
}
const procOf = (page, uid) => page.evaluate((u) => window.__term?.store.get().procs[u] ?? null, uid)
const ownerOf = (page, uid) => page.evaluate((u) => !!window.__term?.store.get().owners[u], uid)
const waitLine = (page, uid, re, ms = 8000) =>
  waitFor(async () => {
    const ls = await termLines(page, uid)
    return ls ? [...ls].reverse().find((l) => re.test(l)) : false
  }, ms)
const countLines = async (page, uid, re) => ((await termLines(page, uid)) ?? []).filter((l) => re.test(l)).length
const lastIndex = async (page, uid, re) => {
  const ls = (await termLines(page, uid)) ?? []
  for (let i = ls.length - 1; i >= 0; i--) if (re.test(ls[i])) return i
  return -1
}
const tail = async (page, uid, n = 4) => fmt(((await termLines(page, uid)) ?? []).filter(Boolean).slice(-n))
const boxInfo = (page, uid) =>
  page.evaluate((u) => {
    const view = [...document.querySelectorAll(`[data-term-uid="${u}"]`)].find((e) => e.getBoundingClientRect().width > 0)
    const scr = view?.querySelector('.xterm-screen')
    if (!view || !scr) return null
    const k = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform).a
    const w = scr.getBoundingClientRect().width / k
    const t = window.__term.handleOf(u).term
    // drawCell = 렌더러가 그리는 칸 폭(WebGL은 기기 px로 내림) · cell = 화면에 보이는 칸 폭(V1(가로 늘림, 12-12) 뒤엔 DOM과 같음)
    return { sw: view.scrollWidth, cw: view.clientWidth, sh: view.scrollHeight, ch: view.clientHeight, screenW: w, cell: w / t.cols, drawCell: t._core?._renderService?.dimensions?.css.cell.width, stretch: scr.style.transform, dpr: window.devicePixelRatio, owner: view.getAttribute('data-term-owner') }
  }, uid)

async function clickTerm(page, uid, fx = 0.5, fy = 0.85) {
  const b = (await box(page, `${T(uid)} .xterm-screen`)) ?? (await box(page, T(uid)))
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy)
  await sleep(120)
}
async function typeLine(page, text) {
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}
async function runLine(page, uid, text) {
  await clickTerm(page, uid)
  await typeLine(page, text)
}
const geomOf = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term.handleOf(u).term
    const r = [...document.querySelectorAll(`[data-term-uid="${u}"] .xterm-screen`)].find((e) => e.getBoundingClientRect().width > 0)?.getBoundingClientRect()
    return r ? { cols: t.cols, rows: t.rows, left: r.left, top: r.top, cw: r.width / t.cols, ch: r.height / t.rows, vy: t.buffer.active.viewportY } : null
  }, uid)
async function dragSelect(page, uid, bufRow, c0, c1) {
  const g = await geomOf(page, uid)
  const y = g.top + (bufRow - g.vy + 0.5) * g.ch
  await dragMouse(page, { x: g.left + (c0 + 0.2) * g.cw, y }, { x: g.left + (c1 - 0.1) * g.cw, y }, { steps: 8, hold: 80, pause: 45 })
  return g
}
const cellPoint = (g, bufRow, col) => ({ x: g.left + (col + 0.5) * g.cw, y: g.top + (bufRow - g.vy + 0.5) * g.ch })

// ---- 글자 픽셀 ----
// 화면을 찍어 가장 흔한 색(바탕)과 크게 다른 픽셀의 비율
async function inkRatio(page, rect) {
  const png = await page.screenshot({ clip: rect })
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + b64
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const x = c.getContext('2d')
    x.drawImage(img, 0, 0)
    const d = x.getImageData(0, 0, c.width, c.height).data
    const count = new Map()
    for (let i = 0; i < d.length; i += 4) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)
      count.set(k, (count.get(k) ?? 0) + 1)
    }
    let bg = 0, n = 0
    for (const [k, v] of count) if (v > n) (n = v), (bg = k)
    const br = (bg >> 10) << 3, bgn = ((bg >> 5) & 31) << 3, bb = (bg & 31) << 3
    let ink = 0
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - br) + Math.abs(d[i + 1] - bgn) + Math.abs(d[i + 2] - bb) > 80) ink++
    return ink / (d.length / 4)
  }, png.toString('base64'))
}
// 화면 지우고 W 40칸 x 8줄. 그 자리(row0 ~ row8)의 픽셀을 잼
const INK_CMD = "printf '\\033[H\\033[2J\\033[3J'; printf 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW\\n%.0s' 1 2 3 4 5 6 7 8"
const CLEAR_CMD = "printf '\\033[H\\033[2J\\033[3J'"
const INK_MIN = 0.08 // W로 꽉 찬 자리의 글자 픽셀 비율 하한
const inkRect = async (page, uid, r0 = 0, r1 = 8) => {
  const g = await geomOf(page, uid)
  return { x: g.left, y: g.top + r0 * g.ch, width: g.cw * 40, height: g.ch * (r1 - r0) }
}
async function fillInk(page, uid) {
  await runLine(page, uid, INK_CMD)
  const ok = await waitFor(async () => (await countLines(page, uid, /^W{40}$/)) >= 8, 6000)
  await sleep(400)
  return !!ok
}
const inkOf = async (page, uid, r0, r1) => inkRatio(page, await inkRect(page, uid, r0, r1))

// ---- 브라우저 ----
let env, fx
const BROWSERS = {} // hw = GPU 켠 크롬, soft = 기본 headless(SwiftShader)
let STATE = null
const CTXS = []
const ERR = []
const FIVE = []
const GLWARN = []
// 로그인 상태 + "이 브라우저에서만" termGl 값(undefined = 자동 = 키 없음)
function stateWith(pref) {
  const st = structuredClone(STATE)
  const origin = new URL(WEB_URL).origin
  let o = st.origins.find((x) => x.origin === origin)
  if (!o) st.origins.push((o = { origin, localStorage: [] }))
  o.localStorage = o.localStorage.filter((e) => e.name !== PREF_KEY)
  if (pref) o.localStorage.push({ name: PREF_KEY, value: JSON.stringify(pref) })
  return st
}
async function newCtx(kind, { pref, device = PC } = {}) {
  const ctx = await BROWSERS[kind].newContext({ ...device, storageState: stateWith(pref), locale: 'ko-KR' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(WEB_URL).origin })
  CTXS.push(ctx)
  return ctx
}
async function newPage(ctx, who) {
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('console', (m) => {
    if (m.type() === 'error') ERR.push({ who, group: GROUP, text: m.text(), url: m.location().url })
    else if (/webgl/i.test(m.text())) GLWARN.push({ who, group: GROUP, text: m.text().slice(0, 200) })
  })
  page.on('pageerror', (e) => ERR.push({ who, group: GROUP, text: 'pageerror: ' + e.message, url: '' }))
  page.on('response', (r) => {
    if (r.status() >= 500 && r.url().includes('/api/')) FIVE.push(`${who} ${r.request().method()} ${r.url().replace(WEB_URL, '')} ${r.status()}`)
  })
  FOCUS.page = page
  return page
}
const tabIdOf = (page) => page.evaluate(() => sessionStorage.getItem('nexus.tabId') || '')
async function gotoBoard(page, hash, cam = '0,0,1', minItems = 1) {
  FOCUS.page = page
  await page.bringToFront()
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(async () => (await page.locator('[data-board-item]').count()) >= minItems, 8000)
  await sleep(400)
  await waitFor(() => tabIdOf(page), 5000)
  return settleCam(page)
}

// ---- 설정 화면(P1) ----
const dlg = (page) => page.locator('[data-dialog="account"]')
async function openSettings(page) {
  await page.locator('[aria-label="계정"]').click()
  await page.locator('[role=menu] [data-act="settings"]').click()
  await dlg(page).waitFor()
  await sleep(300)
}
async function closeSettings(page) {
  if (!(await dlg(page).count())) return
  await dlg(page).locator('[data-dialog-btn="close"]').click()
  await dlg(page).waitFor({ state: 'detached' })
}
const row = (page, scope = 'browser') => dlg(page).locator(`[data-setting="termGl"][data-scope="${scope}"]`)
const pressed = (page) => row(page).locator('[aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.dataset.value).join(','))
const stored = (page) => page.evaluate((k) => localStorage.getItem(k), PREF_KEY)
// 설정 화면 단추로 바꾼다(value = inherit|on|off). 줄이 없으면 던짐
async function pickPref(page, value) {
  await openSettings(page)
  try {
    await row(page).locator(`[data-value="${value}"]`).click()
    await sleep(200)
  } finally {
    await closeSettings(page).catch(() => {})
  }
}

// ---- API·장면 ----
const newBoard = async (name) => (await fx.A.must('POST', '/boards', { name })).hash
async function parkRoot(hash, x = 5000, y = 5000) {
  const root = (await fx.A.must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await fx.A.must('PATCH', `/cards/${root.id}`, { x, y })
}
const inPage = (page, method, path, body) =>
  page.evaluate(
    async ([method, path, body]) => {
      const r = await fetch('/api' + path, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' },
        body: JSON.stringify(body),
      })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [method, path, body],
  )
// 실행은 탁자를 안 보는 "실행 탭"(fx.runner)이 한다(f3-term과 같음) -> 보는 탭은 처음엔 크기 주인이 아님
async function runShell(hash, at = { x: 48, y: 48 }) {
  const i = fx.inst.lastIndexOf('#')
  const r = await inPage(fx.runner, 'POST', `/workers/${enc(fx.inst.slice(0, i))}/${enc(fx.inst.slice(i + 1))}/exec`, { folderId: env.devFolder, cmd: SHELL_TOKEN, cwd: env.cwd, place: { hash, at } })
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status} ${fmt(r.body)?.slice(0, 200)}`)
  return { uid: r.body.process.uid, cardId: r.body.card.id }
}
async function waitShell(page, run, ms = 15000) {
  const ok = await waitFor(async () => (await has(page, `${S(run.cardId)} ${T(run.uid)} .xterm`)) && !!(await waitLine(page, run.uid, PROMPT, 100)), ms, 150)
  await sleep(200)
  return !!ok
}
async function takeOwner(page, run) {
  if (await ownerOf(page, run.uid)) return true
  const btn = page.locator(`${S(run.cardId)} [data-act="take-size"]`)
  if (!(await waitFor(async () => (await btn.count()) > 0, 5000))) return false
  await btn.click()
  const ok = await waitFor(() => ownerOf(page, run.uid), 5000)
  await sleep(FIT_WAIT + 400)
  return !!ok
}
// 새 탁자 + 셸 하나(카드 (48,48), 720x450) + 새 창 + (owner면) 이 탭이 크기 주인
async function shellScene(name, kind, { pref, device, cam = '0,0,1', owner = true } = {}) {
  const hash = await newBoard(name)
  await parkRoot(hash)
  const ctx = await newCtx(kind, { pref, device })
  const page = await newPage(ctx, `${GROUP}-${name}`)
  await gotoBoard(page, hash, cam, 0)
  const run = await runShell(hash)
  const ready = await waitShell(page, run)
  const owned = owner ? await takeOwner(page, run) : false
  await waitFor(() => page.evaluate(() => document.fonts.check('14px Cousine')), 8000)
  await sleep(FIT_WAIT + 300)
  return { hash, ctx, page, run, ready, owned }
}
// 같은 탁자를 다른 창에서 열고 터미널이 뜰 때까지
async function viewShell(hash, run, kind, { pref, device, cam = '0,0,1', who = 'view' } = {}) {
  const ctx = await newCtx(kind, { pref, device })
  const page = await newPage(ctx, `${GROUP}-${who}`)
  await gotoBoard(page, hash, cam, 1)
  const ready = await waitShell(page, run)
  await sleep(600)
  return { ctx, page, ready }
}

// =============== 묶음 ===============

// P2·P3: 누가 WebGL을 쓰나
async function gPick() {
  const hash = await newBoard('gl-고르기')
  await parkRoot(hash)
  const run = await runShell(hash)
  const { uid } = run
  const cases = [
    // [브라우저, 설정, 기기, 기대, 이름]
    ['hw', undefined, PC, 'gl', '하드웨어 GL · auto = WebGL'],
    ['hw', 'off', PC, 'dom', '하드웨어 GL · off = DOM'],
    ['hw', 'on', PC, 'gl', '하드웨어 GL · on = WebGL'],
    ['soft', undefined, PC, 'dom', '소프트웨어 GL(SwiftShader) · auto = DOM'],
    ['soft', 'on', PC, 'gl', '소프트웨어 GL · on = WebGL'],
    ['soft', 'off', PC, 'dom', '소프트웨어 GL · off = DOM'],
    ['hw', undefined, PHONE, 'gl', '폰 흉내 + 하드웨어 GL · auto = WebGL(12-11 폰 기본값 켬)'],
    ['hw', 'on', PHONE, 'gl', '폰 흉내 + 하드웨어 GL · on = WebGL'],
  ]
  let hwName = null
  for (const [kind, pref, device, want, label] of cases) {
    const phone = device === PHONE
    const { page, ctx, ready } = await viewShell(hash, run, kind, { pref, device, cam: phone ? '0,0,0.45' : '0,0,1', who: label })
    check(`${label}: (준비) 터미널·프롬프트가 뜸`, ready, await tail(page, uid))
    const mode = pref ?? 'auto'
    const info0 = await glInfo(page)
    check(`${label}: __term.gl()이 있음(mode·ok·name·on)`, !!info0 && 'mode' in info0 && typeof info0.ok === 'boolean' && typeof info0.name === 'string' && typeof info0.on === 'number', fmt(info0))
    if (kind === 'hw' && !phone && pref === undefined) {
      hwName = info0?.name ?? null
      check('(통제) GPU 켠 크롬의 GL 이름이 소프트웨어가 아님', !!hwName && !SOFT_GL.test(hwName), fmt(info0))
      info(`하드웨어 GL 이름: ${hwName}`)
    }
    if (kind === 'soft' && pref === undefined) {
      check('(통제) 기본 headless 크롬의 GL 이름이 소프트웨어(SwiftShader·llvmpipe·Software)', SOFT_GL.test(info0?.name ?? ''), fmt(info0))
      info(`기본 크롬 GL 이름: ${info0?.name}`)
    }
    if (phone) check(`${label}: (통제) pointer: coarse`, await page.evaluate(() => matchMedia('(pointer: coarse)').matches))
    await expectGl(page, uid, want, label, { stay: want === 'dom' ? 2500 : 500 })
    const g = await glInfo(page)
    check(`${label}: gl().mode = ${mode}`, g?.mode === mode, fmt(g))
    check(`${label}: gl().on = ${want === 'gl' ? 1 : 0}`, g?.on === (want === 'gl' ? 1 : 0), fmt(g))
    if (pref === undefined) check(`${label}: gl().ok = ${want === 'gl'}`, g?.ok === (want === 'gl'), fmt(g))
    await ctx.close()
  }
}

// 배율 1이 아닌 창은 실제 배율로 띄운 크롬을 씀: Playwright의 deviceScaleFactor 흉내는 devicePixelContentBoxSize가 CSS px로 나와
// xterm WebGL 캔버스가 작게 잡히고 화면이 비어 보임(시험 환경 탓, 실제 배율에서는 정상)
async function hwAt(dpr) {
  if (dpr === 1) return { kind: 'hw', device: PC }
  const kind = `hw${dpr}`
  BROWSERS[kind] ??= await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: [...GPU_ARGS, `--force-device-scale-factor=${dpr}`, '--window-size=1280,800'] })
  return { kind, device: { viewport: null } }
}

// P3·P4: 글자·칸 수는 그리기 방식과 무관
async function gSame() {
  let base = null // dpr 1 DOM의 칸 수
  for (const dpr of [1, 1.5, 2]) {
    const tag = `dpr ${dpr}`
    const { kind, device } = await hwAt(dpr)
    const sc = await shellScene(`gl-칸-${dpr}`, kind, { pref: 'off', device })
    const { page, run } = sc
    const { uid } = run
    check(`${tag}: (준비) 셸 + 이 탭이 크기 주인`, sc.ready && sc.owned)
    check(`${tag}: (통제) devicePixelRatio = ${dpr}`, (await page.evaluate(() => devicePixelRatio)) === dpr, String(await page.evaluate(() => devicePixelRatio)))
    await expectGl(page, uid, 'dom', `${tag}: (준비) off = DOM`)
    const stty = async (mark) => {
      await runLine(page, uid, `echo ${mark} $(stty size)`)
      const l = await waitLine(page, uid, new RegExp(`^${mark} \\d+ \\d+$`), 5000)
      return l ? l.slice(mark.length + 1) : null
    }
    const measure = async () => ({ ...(await termState(page, uid)), ...(await boxInfo(page, uid)), proc: await procOf(page, uid) })
    const d1 = await measure()
    const s1 = await stty('SZ1')
    if (dpr === 1) base = { cols: d1.cols, rows: d1.rows }
    await pickPref(page, 'on')
    await expectGl(page, uid, 'gl', `${tag}: on으로 바꾸면 WebGL(canvas 있음·줄 span 없음)`)
    await sleep(FIT_WAIT + 700)
    const g = await measure()
    const cv = await page.evaluate((u) => { const c = window.__term.handleOf(u).term.element.querySelector('.xterm-screen canvas:not(.xterm-link-layer)'); return c ? { buf: [c.width, c.height], css: [c.clientWidth, c.clientHeight] } : null }, uid)
    check(`${tag}: WebGL 캔버스 버퍼 = CSS 크기 x dpr(흐리지 않음)`, !!cv && near(cv.buf[0], cv.css[0] * dpr, 2) && near(cv.buf[1], cv.css[1] * dpr, 2), fmt(cv), true)
    const s2 = await stty('SZ2')
    await pickPref(page, 'off')
    await expectGl(page, uid, 'dom', `${tag}: off로 되돌리면 DOM`)
    await sleep(FIT_WAIT + 700)
    const d2 = await measure()
    const s3 = await stty('SZ3')
    const cr = (m) => `${m.cols}x${m.rows}`
    check(`${tag}: off -> on -> off에 term.cols·rows 그대로`, cr(d1) === cr(g) && cr(d1) === cr(d2), `${cr(d1)} / ${cr(g)} / ${cr(d2)}`)
    check(`${tag}: off -> on -> off에 stty size 그대로(= 화면 rows cols)`, !!s1 && s1 === s2 && s1 === s3 && s1 === `${d1.rows} ${d1.cols}`, `${s1} / ${s2} / ${s3} / 화면 ${d1.rows} ${d1.cols}`)
    check(`${tag}: 서버가 아는 PTY 크기도 그대로`, [d1, g, d2].every((m) => m.proc?.cols === d1.cols && m.proc?.rows === d1.rows), fmt([d1, g, d2].map((m) => [m.proc?.cols, m.proc?.rows])))
    check(`${tag}: fit.proposeDimensions()가 두 방식에서 같고 = 현재 칸 수`, fmt(d1.propose) === fmt(g.propose) && g.propose?.cols === g.cols && g.propose?.rows === g.rows, `DOM ${fmt(d1.propose)} / WebGL ${fmt(g.propose)} (칸 ${cr(g)})`)
    const gap = g.drawCell < d1.cell - 0.01 // 이 dpr에서 WebGL이 칸 폭을 내리는지(내리면 늘려야 함)
    check(`${tag}: WebGL 보이는 화면 폭 = DOM 화면 폭(±1px, V1(가로 늘림)으로 오른쪽 빈 띠 없음)`, near(g.screenW, d1.screenW, 1) && (!gap || /^scaleX\(/.test(g.stretch ?? '')), `DOM ${r3(d1.screenW)} / WebGL ${r3(g.screenW)} (그리는 칸 폭 ${r3(g.drawCell)}, transform '${g.stretch}')`)
    check(`${tag}: DOM 칸 폭 = 약 ${CELL_DOM}px`, near(d1.cell, CELL_DOM, 0.1), `${r3(d1.cell)}`)
    if (dpr === 1) check(`${tag}: WebGL이 그리는 칸 폭 = ${CELL_GL}px(기기 px로 내림, 늘리기 전)`, near(g.drawCell, CELL_GL, 0.02), `${r3(g.drawCell)}`)
    check(`${tag}: WebGL에서 상자가 가로로 안 넘침`, g.sw <= g.cw, `scrollWidth ${g.sw} / clientWidth ${g.cw}`)
    info(`${tag}: DOM ${cr(d1)} 화면 폭 ${r3(d1.screenW)} / WebGL ${cr(g)} 화면 폭 ${r3(g.screenW)} / 상자 ${g.cw}`)

    // 글자·픽셀
    await pickPref(page, 'on')
    await expectGl(page, uid, 'gl', `${tag}: 다시 on = WebGL`)
    await sleep(FIT_WAIT + 400)
    await runLine(page, uid, `echo gl-text-$((6*7)); printf '\\355\\225\\234\\352\\270\\200\\n'`)
    check(`${tag}: WebGL에서 버퍼 글자 = 보낸 글자(gl-text-42 · 한글)`, !!(await waitLine(page, uid, /^gl-text-42$/)) && !!(await waitLine(page, uid, /^한글$/)), await tail(page, uid))
    await runLine(page, uid, CLEAR_CMD)
    await sleep(600)
    const blank = await inkOf(page, uid, 2, 8)
    check(`${tag}: (통제) 지운 화면에는 글자 픽셀이 거의 없음`, blank < 0.01, `${r3(blank)}`)
    check(`${tag}: (준비) W 8줄 출력`, await fillInk(page, uid))
    const inkG = await inkOf(page, uid)
    check(`${tag}: WebGL 스크린샷의 터미널 자리에 글자 픽셀이 있음`, inkG > INK_MIN, `${r3(inkG)}`)
    await page.screenshot({ path: `${OUT}/f3-gl-same-dpr${String(dpr).replace('.', '')}-webgl.png` })
    await pickPref(page, 'off')
    await expectGl(page, uid, 'dom', `${tag}: 글자가 있는 채 off = DOM`)
    await sleep(500)
    const inkD = await inkOf(page, uid)
    info(`${tag}: 글자 픽셀 비율 WebGL ${r3(inkG)} / DOM ${r3(inkD)}`)
    await page.screenshot({ path: `${OUT}/f3-gl-same-dpr${String(dpr).replace('.', '')}-dom.png` })
    await sc.ctx.close()
  }

  // 처음부터 WebGL인 창의 칸 수(초기 순서 의존) = DOM에서 잰 칸 수
  let owner = null
  for (const [label, pref] of [['처음부터 auto(WebGL)', undefined], ['처음부터 on(WebGL)', 'on']]) {
    const sc = await shellScene(`gl-처음-${pref ?? 'auto'}`, 'hw', { pref })
    const { page, run } = sc
    check(`${label}: (준비) 셸 + 크기 주인`, sc.ready && sc.owned)
    await expectGl(page, run.uid, 'gl', `${label}: WebGL`)
    await sleep(FIT_WAIT + 700)
    const s = await termState(page, run.uid)
    const p = await procOf(page, run.uid)
    check(`${label}: 칸 수 = DOM에서 연 터미널의 칸 수(같은 크기 카드)`, !!base && s.cols === base.cols && s.rows === base.rows, `${s.cols}x${s.rows} / DOM ${base?.cols}x${base?.rows}`)
    check(`${label}: 서버 PTY 크기 = 화면 칸 수`, p?.cols === s.cols && p?.rows === s.rows, `서버 ${p?.cols}x${p?.rows} / 화면 ${s.cols}x${s.rows}`)
    owner = sc
  }

  // 주인 WebGL + 보는 쪽 DOM이 안 넘침
  const { page: op, run, hash } = owner
  const oc = await termState(op, run.uid)
  for (const [label, device, cam, pref] of [['보는 PC 창(off)', PC, '0,0,1', 'off'], ['보는 폰(off)', PHONE, '0,0,0.45', 'off']]) {
    const v = await viewShell(hash, run, 'hw', { pref, device, cam, who: label })
    check(`${label}: (준비) 터미널이 뜸`, v.ready)
    await expectGl(v.page, run.uid, 'dom', `${label}: DOM`, { stay: 1000 })
    await sleep(800)
    const s = await termState(v.page, run.uid)
    const b = await boxInfo(v.page, run.uid)
    check(`${label}: 주인 아님 + 주인 칸 수 그대로`, b.owner === '0' && s.cols === oc.cols && s.rows === oc.rows, `owner=${b.owner} ${s.cols}x${s.rows} / 주인 ${oc.cols}x${oc.rows}`)
    check(`${label}: 주인이 WebGL이어도 상자가 가로로 안 넘침`, b.sw <= b.cw, `scrollWidth ${b.sw} / clientWidth ${b.cw}`)
    check(`${label}: 세로로도 안 넘침`, b.sh <= b.ch, `scrollHeight ${b.sh} / clientHeight ${b.ch}`)
    await v.page.screenshot({ path: `${OUT}/f3-gl-same-viewer-${device === PHONE ? 'phone' : 'pc'}.png` })
    await v.ctx.close()
  }
  await expectGl(op, run.uid, 'gl', '보는 창들이 열렸다 닫혀도 주인 창은 WebGL', { extra: true })
}

// P1: 설정
async function gSet() {
  const sc = await shellScene('gl-설정', 'hw')
  const { page, run } = sc
  const { uid } = run
  check('(준비) 셸 + 크기 주인', sc.ready && sc.owned)
  await expectGl(page, uid, 'gl', '(준비) 처음(키 없음) = auto = WebGL')
  await page.evaluate(() => void (window.__mark = 1))

  await openSettings(page)
  check('"이 브라우저에서만"에 termGl 줄이 있음', (await row(page).count()) === 1, `${await row(page).count()}`)
  const values = await row(page).locator('[data-value]').evaluateAll((els) => els.map((e) => e.dataset.value).join(','))
  check('단추 = inherit(자동) · on(켬) · off(끔)', ['inherit', 'off', 'on'].join() === values.split(',').sort().join(), values)
  check('계정 겹에는 termGl 줄이 없음', (await row(page, 'account').count()) === 0)
  check('처음 눌림 = inherit(자동)', (await pressed(page)) === 'inherit', await pressed(page))
  await page.screenshot({ path: `${OUT}/f3-gl-set-dialog.png` })

  const click = async (v) => {
    await row(page).locator(`[data-value="${v}"]`).click()
    await sleep(200)
  }
  await click('off')
  check('끔 누름 = localStorage "off"(JSON 문자열)', (await stored(page)) === '"off"', String(await stored(page)))
  check('끔 누름 = 끔이 눌림(aria-pressed)', (await pressed(page)) === 'off', await pressed(page))
  await expectGl(page, uid, 'dom', '끔 = 창을 연 채 바로 DOM', { ms: 5000 })
  await click('on')
  check('켬 누름 = localStorage "on"', (await stored(page)) === '"on"', String(await stored(page)))
  check('켬 누름 = 켬이 눌림', (await pressed(page)) === 'on', await pressed(page))
  await expectGl(page, uid, 'gl', '켬 = 바로 WebGL', { ms: 5000 })
  await click('off')
  await expectGl(page, uid, 'dom', '다시 끔 = DOM', { ms: 5000 })
  await click('inherit')
  check('자동 누름 = localStorage 키가 없음', (await stored(page)) === null, String(await stored(page)))
  check('자동 누름 = 자동이 눌림', (await pressed(page)) === 'inherit', await pressed(page))
  await expectGl(page, uid, 'gl', '자동 = 바로 WebGL(하드웨어 GL)', { ms: 5000 })
  await click('off')
  await closeSettings(page)
  check('새로 고침 없이 적용됨(같은 문서)', (await page.evaluate(() => window.__mark)) === 1)
  const server = await (await page.context().request.get(`${WEB_URL}/api/settings`)).json()
  check('서버(계정) 설정에는 termGl이 저장되지 않음', !('termGl' in (server.settings ?? {})), fmt(server.settings))

  await page.reload()
  await page.waitForSelector('[data-board-host]')
  await waitShell(page, run)
  await expectGl(page, uid, 'dom', '새로 고침 뒤에도 끔 유지 = DOM', { stay: 2000 })
  await openSettings(page)
  check('새로 고침 뒤 눌림 = off', (await pressed(page)) === 'off', await pressed(page))
  await click('on')
  await closeSettings(page)
  await page.reload()
  await page.waitForSelector('[data-board-host]')
  await waitShell(page, run)
  await expectGl(page, uid, 'gl', '켬도 새로 고침 뒤 유지 = WebGL')

  // 같은 브라우저의 다른 탭
  const p2 = await newPage(sc.ctx, 'set-tab2')
  await gotoBoard(p2, sc.hash)
  await waitShell(p2, run)
  await expectGl(p2, uid, 'gl', '둘째 탭 = 같은 설정(WebGL)', { extra: true })
  await page.bringToFront()
  await pickPref(page, 'off')
  await expectGl(p2, uid, 'dom', '한 탭에서 끄면 다른 탭도 DOM', { ms: 5000, extra: true })

  // 여러 번 바꿔도 글자·입력이 그대로
  await page.bringToFront()
  await runLine(page, uid, 'echo set-mark-$((6*7))')
  await waitLine(page, uid, /^set-mark-42$/)
  for (let i = 0; i < 6; i++) await pickPref(page, i % 2 ? 'off' : 'on')
  await expectGl(page, uid, 'dom', '여섯 번 번갈아 바꾼 뒤 마지막 값(끔) = DOM', { ms: 5000 })
  await pickPref(page, 'on')
  await expectGl(page, uid, 'gl', '그 뒤 켬 = WebGL', { ms: 5000 })
  check('여러 번 바꿔도 버퍼 글자 그대로(표식 한 번)', (await countLines(page, uid, /^set-mark-42$/)) === 1, await tail(page, uid))
  await runLine(page, uid, 'echo set-after-$((1+1))')
  check('여러 번 바꾼 뒤에도 입력 됨', !!(await waitLine(page, uid, /^set-after-2$/, 5000)), await tail(page, uid))

  // 소프트웨어 GL 창에서 바꾸기
  const sw = await viewShell(sc.hash, run, 'soft', { who: 'set-soft' })
  await expectGl(sw.page, uid, 'dom', '기본 크롬: 처음(자동) = DOM')
  await pickPref(sw.page, 'on')
  await expectGl(sw.page, uid, 'gl', '기본 크롬: 켬 = 바로 WebGL', { ms: 5000 })
  await pickPref(sw.page, 'inherit')
  await expectGl(sw.page, uid, 'dom', '기본 크롬: 자동 = 바로 DOM', { ms: 5000 })
}

const flags = (page, uids) => page.evaluate((us) => us.map((u) => window.__term.handleOf(u)?.term.element?.getAttribute('data-term-gl') ?? null), uids)
const focusedUid = (page) => page.evaluate(() => document.activeElement?.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? null)
const aliveContexts = (page, uids) =>
  page.evaluate((us) => us.map((u) => {
    const el = window.__term.handleOf(u).term.element
    if (el.getAttribute('data-term-gl') !== '1') return null
    return [...el.querySelectorAll('.xterm-screen canvas')].some((c) => {
      const gl = c.getContext('webgl2')
      return !!gl && !gl.isContextLost()
    })
  }), uids)

// P5: 보이는 것 10개 -> 8개
async function gMax() {
  const hash = await newBoard('gl-여럿')
  await parkRoot(hash)
  const runs = []
  for (let i = 0; i < 10; i++) {
    const at = { x: 48 + (i % 5) * 352, y: 48 + Math.floor(i / 5) * 240 }
    const run = await runShell(hash, at)
    await fx.A.must('PATCH', `/cards/${run.cardId}`, { ...at, w: 320, h: 208 })
    runs.push(run)
  }
  const ctx = await newCtx('hw')
  const page = await newPage(ctx, 'max')
  await gotoBoard(page, hash, '0,0,0.6', 10)
  let ready = true
  for (const r of runs) ready = (await waitShell(page, r)) && ready
  check('(준비) 터미널 10개가 뜸', ready)
  const uids = runs.map((r) => r.uid)
  const boxes = await Promise.all(uids.map((u) => box(page, T(u))))
  check('(준비) 10개가 모두 화면 안', boxes.every((b) => b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 1280 && b.y + b.height <= 800), fmt(boxes.map((b) => b && [Math.round(b.x), Math.round(b.y)])))
  const count = async () => (await flags(page, uids)).filter((f) => f === '1').length
  await waitFor(async () => (await count()) === MAX_GL, 10000)
  await sleep(3000)
  check(`정확히 ${MAX_GL}개가 WebGL(data-term-gl="1")`, (await count()) === MAX_GL, fmt(await flags(page, uids)))
  check(`나머지 2개는 "0"`, (await flags(page, uids)).filter((f) => f === '0').length === 2, fmt(await flags(page, uids)))
  check(`gl().on = ${MAX_GL}`, (await glInfo(page))?.on === MAX_GL, fmt(await glInfo(page)))
  const states = await Promise.all(uids.map((u) => glState(page, u)))
  check('"1"인 것은 canvas · "0"인 것은 DOM 줄', states.every((s) => (s.attr === '1' ? isGl(s) : isDom(s))), fmt(states))
  await page.screenshot({ path: `${OUT}/f3-gl-max.png` })

  const focusOn = async (uid) => {
    const b = await box(page, T(uid))
    await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.4)
    return !!(await waitFor(async () => (await focusedUid(page)) === uid, 3000))
  }
  for (let round = 1; round <= 2; round++) {
    const before = await flags(page, uids)
    const target = uids[before.indexOf('0')]
    if (!target) {
      check(`DOM인 터미널이 있음(${round}번째)`, false, fmt(before))
      break
    }
    check(`(준비) DOM인 터미널에 포커스(${round}번째)`, await focusOn(target))
    await expectGl(page, target, 'gl', `DOM인 것에 포커스 -> 그것이 WebGL(${round}번째)`, { ms: 6000 })
    await sleep(1500)
    const after = await flags(page, uids)
    check(`포커스 뒤에도 총 ${MAX_GL}개(${round}번째)`, after.filter((f) => f === '1').length === MAX_GL && (await glInfo(page))?.on === MAX_GL, fmt(after))
    const kept = uids.filter((_, i) => before[i] === '1' && after[i] === '1').length
    check(`이미 쓰던 8개 중 7개는 그대로(하나만 내려감, ${round}번째)`, kept === MAX_GL - 1, `${kept}개 · ${fmt(before)} -> ${fmt(after)}`)
  }
  // 컨텍스트를 여러 번 만들고 버려도(10개를 두 바퀴) 포커스한 것은 늘 WebGL
  const bad = []
  for (let i = 0; i < 20; i++) {
    const uid = uids[(i * 3) % 10]
    await focusOn(uid)
    const ok = await waitFor(async () => (await flags(page, [uid]))[0] === '1' && (await count()) === MAX_GL, 4000)
    if (!ok) bad.push({ i, uid: (i * 3) % 10, flags: await flags(page, uids), focused: (await focusedUid(page)) === uid })
  }
  check('포커스를 20번 옮겨도 매번 그 터미널이 WebGL + 총 8개', bad.length === 0, fmt(bad.slice(0, 3)))
  await sleep(4500) // 잃음 알림(3초)이 늦게 오는 것까지
  const alive = await aliveContexts(page, uids)
  check('20번 옮긴 뒤 "1"인 8개의 컨텍스트가 모두 살아 있음', alive.filter((a) => a !== null).length === MAX_GL && alive.every((a) => a !== false), fmt(alive))
  const many = GLWARN.filter((w) => w.group === 'max' && /too many/i.test(w.text))
  check('"Too many active WebGL contexts" 경고 없음', many.length === 0, `${many.length}건 ${many[0]?.text ?? ''}`, true)
}

// P6: 화면 밖
async function gAway() {
  const hash = await newBoard('gl-밖')
  await parkRoot(hash)
  const A = await runShell(hash, { x: 48, y: 48 })
  const B = await runShell(hash, { x: 2400, y: 48 }) // 처음부터 화면 밖
  const ctx = await newCtx('hw')
  const page = await newPage(ctx, 'away')
  await gotoBoard(page, hash, '0,0,1', 2)
  check('(준비) 터미널 A가 뜸', await waitShell(page, A))
  const uid = A.uid
  await expectGl(page, uid, 'gl', '(준비) 보이는 A = WebGL')
  await sleep(1500)
  const bs = await glState(page, B.uid)
  check('처음부터 화면 밖인 B는 WebGL이 아님', !bs || bs.attr !== '1', fmt(bs))
  check('(준비) gl().on = 1', (await glInfo(page))?.on === 1, fmt(await glInfo(page)))
  const offScreen = async (u) => {
    if (!(await has(page, T(u)))) return true // 보드가 화면 밖 카드를 안 그리는 경우
    const b = await box(page, T(u))
    return !b || b.x + b.width < 0 || b.x > 1280
  }
  const attr = async () => (await flags(page, [uid]))[0]
  const markCanvas = () => page.evaluate((u) => window.__term.handleOf(u).term.element.querySelectorAll('.xterm-screen canvas').forEach((c) => (c.__mark = 1)), uid)
  const sameCanvas = () => page.evaluate((u) => { const cs = [...window.__term.handleOf(u).term.element.querySelectorAll('.xterm-screen canvas')]; return cs.length > 0 && cs.every((c) => c.__mark === 1) }, uid)

  // 10초 안에 돌아옴
  await markCanvas()
  await pan(page, -900)
  let left = Date.now()
  check('(준비) A가 화면 밖', await offScreen(uid))
  await sleep(AWAY_KEEP)
  check('화면 밖 5초 = 아직 "1"', (await attr()) === '1', await attr())
  await sleep(Math.max(0, 6000 - (Date.now() - left)))
  await pan(page, 900)
  check('(준비) A가 다시 화면 안', !(await offScreen(uid)), fmt(await box(page, T(uid))))
  check('10초 안에 돌아오면 그대로 "1"', (await attr()) === '1', await attr())
  await sleep(Math.max(0, 15000 - (Date.now() - left)))
  check('돌아온 뒤 처음 나간 때부터 15초가 지나도 "1"(타이머 취소)', (await attr()) === '1', await attr())
  check('그동안 canvas가 새로 만들어지지 않음(같은 것)', await sameCanvas(), '', true)

  // 10초 넘게 밖
  await runLine(page, uid, CLEAR_CMD)
  await sleep(600) // 보드는 입력칸 focusin 250ms 뒤 그 카드를 화면 안으로 데려옴 -> 그 전에 끌면 덮어써짐
  await pan(page, -900)
  left = Date.now()
  check('(준비) A가 화면 밖(두 번째)', await offScreen(uid))
  await sleep(AWAY_KEEP)
  check('화면 밖 5초 = 아직 "1"(두 번째)', (await attr()) === '1', await attr())
  await sleep(Math.max(0, AWAY_DROP - (Date.now() - left)))
  const s = await glState(page, uid)
  check('화면 밖 12초 = "0"(usesGl false)', s?.attr === '0' && s.uses === false, fmt(s))
  check('그때 gl().on = 0', (await glInfo(page))?.on === 0, fmt(await glInfo(page)))
  await page.evaluate(([u, cmd]) => window.__term.handleOf(u).term.input(cmd + '\r'), [uid, `${INK_CMD}; echo away-$((6*7))`])
  check('밖에 있는 동안 보낸 출력이 버퍼에 쌓임', !!(await waitLine(page, uid, /^away-42$/, 6000)), await tail(page, uid))
  check('출력이 있어도 밖에서는 "0" 그대로', (await attr()) === '0', await attr())
  await pan(page, 900)
  await expectGl(page, uid, 'gl', '돌아오면 다시 WebGL(몇 초 안)', { ms: 5000 })
  await sleep(600)
  check('돌아왔을 때 버퍼에 최신 출력', (await countLines(page, uid, /^away-42$/)) === 1, await tail(page, uid))
  const ink = await inkOf(page, uid)
  check('돌아왔을 때 화면에 최신 출력(W 8줄의 글자 픽셀)', ink > INK_MIN, `${r3(ink)}`)
  await page.screenshot({ path: `${OUT}/f3-gl-away-back.png` })

  // 처음부터 밖이던 B를 보이게
  await pan(page, -1000)
  await pan(page, -800)
  check('(준비) B가 화면 안', !(await offScreen(B.uid)), fmt(await box(page, T(B.uid))))
  check('(준비) B가 뜸', await waitShell(page, B))
  await expectGl(page, B.uid, 'gl', '처음부터 밖이던 B도 보이면 WebGL', { ms: 5000 })
}

// PF7(화면 밖에서 크기 바뀌면 글자가 늘어남): 화면 밖 터미널의 카드 크기를 바꾸고 10초 안에 보러 가도 가로 배율이 그대로 맞음
async function gOffSize() {
  for (const dpr of [1, 1.75]) {
    const at = `배율 ${dpr * 100}%`
    const { kind, device } = await hwAt(dpr)
    const { page, run, ready, owned } = await shellScene(`gl-밖크기-${dpr}`, kind, { device })
    const resize = (w, h) => fx.A.must('PATCH', `/cards/${run.cardId}`, { w, h })
    const drawn = () =>
      page.evaluate((u) => {
        const t = window.__term.handleOf(u).term, sc = t.element.querySelector('.xterm-screen')
        const bar = t.element.querySelector('.xterm-viewport')?.getBoundingClientRect()
        return { cols: t.cols, w: sc.getBoundingClientRect().width, box: bar?.width ?? 0, x: bar?.x ?? 0, k: Number(/scaleX\(([\d.]+)\)/.exec(sc.style.transform)?.[1] ?? 1), cell: t._core._renderService.dimensions.css.cell.width }
      }, run.uid)
    // 배율의 기대값은 "DOM 칸 폭 / 그려진 칸 폭"(정수 반올림 몫만큼 봐줌)
    const fits = (v) => near(v.k, CELL_DOM / v.cell, 0.01) && v.w <= v.box + 1 && v.w > v.box * 0.93
    await resize(480, 300)
    check(`${at}: (준비) 터미널이 뜨고 이 탭이 크기 주인`, ready && owned)
    await expectGl(page, run.uid, 'gl', `${at}: (준비) WebGL`)
    await sleep(800)
    let was = await drawn()
    check(`${at}: (준비) 처음 480 폭에서 배율이 맞음`, fits(was), fmt(was))
    for (const [w, h, what] of [[760, 450, '키우고'], [480, 300, '줄이고']]) {
      await pan(page, -900)
      const left = Date.now()
      const gone = await drawn()
      check(`${at}: (준비) 화면 밖(${what})`, gone.x + gone.box < 0, fmt(gone))
      await resize(w, h)
      const moved = await waitFor(async () => (await drawn()).cols !== was.cols, 3000)
      check(`${at}: (준비) 화면 밖에서 칸 수가 바뀜(${what})`, moved, fmt(await drawn()))
      await sleep(500)
      await pan(page, 900)
      await sleep(500)
      check(`${at}: (준비) 10초 안에 돌아와 WebGL을 떼지 않음(${what})`, Date.now() - left < 9000 && isGl(await glState(page, run.uid)))
      was = await drawn()
      check(`${at}: 화면 밖에서 ${what} 보러 가도 글자가 늘어나지 않음`, fits(was), fmt(was))
      await page.screenshot({ path: `${OUT}/f3-gl-offsize-${dpr}-${w}.png` })
    }
  }
}

// P7: 컨텍스트를 잃음
async function gLost() {
  const hash = await newBoard('gl-잃음')
  await parkRoot(hash)
  const A = await runShell(hash, { x: 48, y: 48 })
  const B = await runShell(hash, { x: 800, y: 48 })
  const ctx = await newCtx('hw')
  const page = await newPage(ctx, 'lost')
  await gotoBoard(page, hash, '0,0,0.8', 2)
  const readyA = await waitShell(page, A)
  check('(준비) 터미널 두 개가 뜸', (await waitShell(page, B)) && readyA)
  await expectGl(page, A.uid, 'gl', '(준비) A = WebGL')
  await expectGl(page, B.uid, 'gl', '(준비) B = WebGL')
  await runLine(page, A.uid, 'echo lost-mark-$((6*7))')
  check('(준비) A에 표식', !!(await waitLine(page, A.uid, /^lost-mark-42$/)))
  const lose = () =>
    page.evaluate((u) => {
      let n = 0
      for (const c of window.__term.handleOf(u).term.element.querySelectorAll('.xterm-screen canvas')) {
        const ext = c.getContext('webgl2')?.getExtension('WEBGL_lose_context')
        if (ext) ext.loseContext(), n++
      }
      return n
    }, A.uid)
  const rowsText = () => page.evaluate((u) => window.__term.handleOf(u).term.element.querySelector('.xterm-rows')?.innerText ?? '', A.uid)
  const attr = async () => (await flags(page, [A.uid]))[0]
  const before = await termLines(page, A.uid)

  // 첫 번째
  let n = await lose()
  let t = Date.now()
  check('(준비) A의 WebGL 컨텍스트를 잃게 함', n >= 1, `${n}`)
  await expectGl(page, A.uid, 'dom', '잃으면 DOM으로 돌아감', { ms: 10000 })
  const dropped = Date.now()
  info(`첫 번째: 잃음 -> DOM ${r3((dropped - t) / 1000)}초`)
  check('DOM 줄에 글자가 그대로', (await rowsText()).includes('lost-mark-42'), (await rowsText()).slice(0, 200))
  check('버퍼 글자 그대로', fmt(await termLines(page, A.uid)) === fmt(before), await tail(page, A.uid))
  check('다른 터미널 B는 WebGL 그대로', isGl(await glState(page, B.uid)), fmt(await glState(page, B.uid)))
  await sleep(Math.max(0, RETRY_NOT_YET - (Date.now() - dropped)))
  check('DOM이 된 뒤 20초 = 아직 DOM', (await attr()) === '0', await attr())
  const back = await waitFor(async () => (await attr()) === '1', RETRY_BY - (Date.now() - dropped), 250)
  info(`첫 번째: DOM -> 다시 WebGL ${back ? r3((Date.now() - dropped) / 1000) + '초' : '안 됨(45초)'}`)
  check('30초 뒤 한 번 다시 WebGL(45초 안)', !!back, fmt(await glState(page, A.uid)))
  await expectGl(page, A.uid, 'gl', '다시 WebGL = canvas · 줄 span 없음', { ms: 5000 })
  await sleep(600)
  check('다시 WebGL 뒤 버퍼 글자 그대로', (await countLines(page, A.uid, /^lost-mark-42$/)) === 1, await tail(page, A.uid))

  // 두 번째
  n = await lose()
  t = Date.now()
  check('(준비) 두 번째로 잃게 함', n >= 1, `${n}`)
  await expectGl(page, A.uid, 'dom', '두 번째로 잃어도 DOM', { ms: 10000 })
  const dropped2 = Date.now()
  const again = await waitFor(async () => (await attr()) === '1', RETRY_BY, 500)
  check('두 번째 뒤에는 45초가 지나도 DOM(다시 시도 안 함)', !again, again ? `${r3((Date.now() - dropped2) / 1000)}초에 "1"` : '')
  // 다른 계기(설정 아님: 포커스·화면 밖 갔다 오기)로도 안 살아남
  await runLine(page, A.uid, 'echo lost-after-$((1+1))')
  check('DOM이 된 A에 입력·출력 됨', !!(await waitLine(page, A.uid, /^lost-after-2$/, 5000)), await tail(page, A.uid))
  await sleep(1000)
  check('포커스·출력이 있어도 A는 DOM 그대로', (await attr()) === '0', await attr())
  check('B는 여전히 WebGL', isGl(await glState(page, B.uid)), fmt(await glState(page, B.uid)))
  await page.reload()
  await page.waitForSelector('[data-board-host]')
  await waitShell(page, A)
  await expectGl(page, A.uid, 'gl', '새로 고침 뒤에는 A도 다시 WebGL')
}

// P8: 그대로여야 하는 것(WebGL인 채)
async function gKeep() {
  const sc = await shellScene('gl-그대로', 'hw')
  const { page, run, hash } = sc
  const { uid, cardId } = run
  check('(준비) 셸 + 크기 주인', sc.ready && sc.owned)
  await expectGl(page, uid, 'gl', '(준비) WebGL')

  // 입력·출력
  await runLine(page, uid, 'echo f3-gl-$((20+22))')
  check('글자 입력 -> 출력', !!(await waitLine(page, uid, /^f3-gl-42$/)), await tail(page, uid))
  await page.keyboard.type('echo ')
  await page.keyboard.insertText('가나다')
  await page.keyboard.press('Enter')
  check('한글 입력(insertText) -> 출력', !!(await waitLine(page, uid, /^가나다$/)), await tail(page, uid))

  // 한글 조합(대조 = DOM에서 같은 흉내)
  const cdp = await page.context().newCDPSession(page)
  const ime = async (tag) => {
    await clickTerm(page, uid)
    await page.keyboard.type(`echo ${tag}-`)
    await sleep(300)
    let view = null
    for (const [steps, done] of [[['ㅎ', '하', '한'], '한'], [['ㄱ', '그', '글'], '글']]) {
      for (const text of steps) {
        await cdp.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
        await sleep(80)
      }
      view ??= await page.evaluate((u) => {
        const t = window.__term.handleOf(u).term
        const v = t.element.querySelector('.composition-view'), s = t.element.querySelector('.xterm-screen')
        const a = v.getBoundingClientRect(), b = s.getBoundingClientRect()
        return { text: v.textContent, w: a.width, dx: a.left - (b.left + t.buffer.active.cursorX * (b.width / t.cols)), dy: a.top - (b.top + t.buffer.active.cursorY * (b.height / t.rows)) }
      }, uid)
      await cdp.send('Input.insertText', { text: done })
      await sleep(200)
    }
    await page.keyboard.press('Enter')
    const line = await waitLine(page, uid, new RegExp(`^${tag}-.*$`), 5000)
    return { line, view }
  }
  await pickPref(page, 'off')
  await expectGl(page, uid, 'dom', '(대조 준비) off = DOM')
  const imeD = await ime('imed')
  await pickPref(page, 'on')
  await expectGl(page, uid, 'gl', '(대조 뒤) on = WebGL')
  const imeG = await ime('imeg')
  if (imeD.line !== 'imed-한글') {
    skip('한글 조합 입력', `조합 흉내가 DOM에서도 안 맞음: ${fmt(imeD)} / WebGL ${fmt(imeG)}`)
  } else {
    check('한글 조합 입력(WebGL) -> `한글`이 한 번만', imeG.line === 'imeg-한글', fmt(imeG.line))
    check('조합 중 글자가 커서 자리에 보임(WebGL)', imeG.view?.text === '한' && imeG.view.w > 0 && Math.abs(imeG.view.dx) <= 3 && Math.abs(imeG.view.dy) <= 3, `WebGL ${fmt(imeG.view)} / DOM ${fmt(imeD.view)}`)
  }

  // 탁자 배율에서 선택·복사
  const LONG = '0123456789abcdefghij0123456789klmnopqrst0123456789uvwxyzABCDEF0123456789'
  await runLine(page, uid, `printf '\\033[H\\033[2J\\033[3J'; echo ${LONG}; echo foo bar baz`)
  check('(준비) 시험 줄', !!(await waitLine(page, uid, /^foo bar baz$/)), await tail(page, uid))
  for (const s of [0.5, 1, 1.25]) {
    await gotoBoard(page, hash, `0,0,${s}`, 1)
    await waitLine(page, uid, /^foo bar baz$/, 8000)
    await expectGl(page, uid, 'gl', `배율 ${s}: WebGL`)
    await sleep(500)
    // TF(탭 포커스): 안 고른 카드의 몸통 끌기 = 카메라 -> 머리 띠를 눌러 먼저 고름(잘려 있으면 350ms 뒤 카메라가 맞춰지므로 기다림)
    const head = await box(page, `[data-board-item="${cardId}"] [data-card-head]`)
    await page.mouse.click(head.x + 60 * s, head.y + head.height / 2)
    await sleep(700)
    const r = await lastIndex(page, uid, new RegExp(`^${LONG}$`))
    for (const [c0, c1] of [[0, 10], [60, 70]]) {
      await dragSelect(page, uid, r, c0, c1)
      const st = await termState(page, uid)
      check(`배율 ${s}: ${c0}~${c1}칸 끌기 = 그 글자`, st.sel === LONG.slice(c0, c1), fmt(st.sel))
    }
    await page.evaluate(() => navigator.clipboard.writeText('before'))
    await page.keyboard.press('Control+C')
    check(`배율 ${s}: Ctrl+C = 클립보드에 선택한 글자`, !!(await waitFor(async () => (await page.evaluate(() => navigator.clipboard.readText())) === LONG.slice(60, 70), 3000)), await page.evaluate(() => navigator.clipboard.readText()))
    const g = await geomOf(page, uid)
    const pt = cellPoint(g, await lastIndex(page, uid, /^foo bar baz$/), 5)
    await sleep(500)
    await page.mouse.dblclick(pt.x, pt.y)
    await sleep(200)
    check(`배율 ${s}: 두 번 눌러 낱말 = bar`, (await termState(page, uid)).sel === 'bar', fmt((await termState(page, uid)).sel))
  }

  // 마우스 모드(프로그램이 받는 칸 번호): 오른쪽 먼 칸을 눌러 SGR 보고의 열이 맞는지
  await gotoBoard(page, hash, '0,0,1', 1)
  await expectGl(page, uid, 'gl', '배율 1: WebGL')
  await runLine(page, uid, "printf '\\033[?1000h\\033[?1006h'; cat -v")
  await waitLine(page, uid, /cat -v/)
  await sleep(300)
  const gm = await geomOf(page, uid)
  const mp = cellPoint(gm, gm.vy + 5, 70)
  await page.mouse.click(mp.x, mp.y)
  await page.keyboard.press('Enter')
  check('마우스 모드: 70열 6행 누름이 그 칸(71;6)으로 보고됨', !!(await waitFor(async () => ((await termLines(page, uid)) ?? []).join('\n').includes('^[[<0;71;6M'), 4000)), await tail(page, uid))
  await page.keyboard.press('Control+C')
  await sleep(300)
  await typeLine(page, "printf '\\033[?1000l\\033[?1006l'") // 누르지 않고 침(마우스 모드 중 누르면 셸에 보고 글자가 들어감)
  await sleep(300)

  // 끌기(사본)
  check('(준비) W 8줄', await fillInk(page, uid))
  const st0 = await termState(page, uid)
  const b0 = await box(page, S(cardId))
  const head = await box(page, `${S(cardId)} [data-card-head]`)
  const from = { x: head.x + 90, y: head.y + head.height / 2 }
  let mid = null
  await dragMouse(page, from, { x: from.x + 220, y: from.y + 230 }, {
    steps: 14,
    hold: 700,
    during: async () => {
      mid = await page.evaluate((u) => [...document.querySelectorAll(`[data-term-uid="${u}"] .xterm`)].map((e) => {
        const r = e.getBoundingClientRect()
        return { inItem: !!e.closest('[data-board-item]'), x: r.x, y: r.y, w: r.width, h: r.height, gl: e.getAttribute('data-term-gl') }
      }), uid)
      mid.ink = await inkOf(page, uid)
      await page.screenshot({ path: `${OUT}/f3-gl-drag-mid.png` })
    },
  })
  check('끄는 동안 `.xterm` 하나가 사본에 있고 원래 자리에서 옮겨짐', mid?.length === 1 && !mid[0].inItem && Math.abs(mid[0].x - b0.x) > 100, fmt(mid))
  check('끄는 동안 사본의 터미널 화면이 보임(글자 픽셀)', mid?.ink > INK_MIN, `${r3(mid?.ink)} (data-term-gl=${mid?.[0]?.gl})`)
  await waitFor(async () => has(page, `${S(cardId)} ${T(uid)} .xterm`), 4000)
  await sleep(700)
  await expectGl(page, uid, 'gl', '놓은 뒤 원본 카드에서 WebGL', { ms: 5000 })
  const inkDrop = await inkOf(page, uid)
  check('놓은 뒤에도 화면이 보임(글자 픽셀)', inkDrop > INK_MIN, `${r3(inkDrop)}`)
  const st1 = await termState(page, uid)
  check('옮긴 뒤 칸 수 그대로', st1.cols === st0.cols && st1.rows === st0.rows, `${st0.cols}x${st0.rows} -> ${st1.cols}x${st1.rows}`)
  await runLine(page, uid, 'echo after-drag-$((1+1))')
  check('옮긴 뒤 입력 됨', !!(await waitLine(page, uid, /^after-drag-2$/, 5000)), await tail(page, uid))

  // 주인 아닌 창(WebGL) = 주인 칸 수
  const v = await viewShell(hash, run, 'hw', { who: 'keep-view' })
  await expectGl(v.page, uid, 'gl', '주인 아닌 창도 WebGL')
  const o = await termState(page, uid)
  const vs = await termState(v.page, uid)
  const vb = await boxInfo(v.page, uid)
  check('주인 아닌 창은 주인의 칸 수', vb.owner === '0' && vs.cols === o.cols && vs.rows === o.rows, `owner=${vb.owner} ${vs.cols}x${vs.rows} / ${o.cols}x${o.rows}`)
  check('주인 아닌 WebGL 창의 상자가 가로로 안 넘침', vb.sw <= vb.cw, `${vb.sw} / ${vb.cw}`)
  await v.ctx.close()

  // 크기 조절
  await page.bringToFront()
  const resize = async (dw, dh, label, cmp) => {
    const s0 = await termState(page, uid)
    const b = await box(page, S(cardId))
    await dragMouse(page, { x: b.x + b.width + 5, y: b.y + b.height + 5 }, { x: b.x + b.width + 5 + dw, y: b.y + b.height + 5 + dh }, { steps: 10, hold: 200 })
    const moved = await waitFor(async () => { const s = await termState(page, uid); return cmp(s, s0) }, 5000)
    check(`${label}: 칸 수가 바뀜`, !!moved, `${s0.cols}x${s0.rows} -> ${fmt(await termState(page, uid))}`)
    await sleep(FIT_WAIT + 700)
    const g = await termState(page, uid)
    const p = await procOf(page, uid)
    check(`${label}: 서버 PTY = 화면 = proposeDimensions`, p?.cols === g.cols && p?.rows === g.rows && g.propose?.cols === g.cols && g.propose?.rows === g.rows, `서버 ${p?.cols}x${p?.rows} / 화면 ${g.cols}x${g.rows} / ${fmt(g.propose)}`)
    await expectGl(page, uid, 'gl', `${label}: 그대로 WebGL`, { ms: 3000 })
    await pickPref(page, 'off')
    await expectGl(page, uid, 'dom', `${label}: off = DOM`)
    await sleep(FIT_WAIT + 700)
    const d = await termState(page, uid)
    check(`${label}: DOM으로 바꿔도 같은 칸 수(WebGL에서 맞춘 값 = DOM 계산)`, d.cols === g.cols && d.rows === g.rows, `WebGL ${g.cols}x${g.rows} / DOM ${d.cols}x${d.rows}`)
    await pickPref(page, 'on')
    await expectGl(page, uid, 'gl', `${label}: on = WebGL`)
    await sleep(FIT_WAIT + 400)
  }
  await gotoBoard(page, hash, '0,0,0.8', 1)
  await takeOwner(page, run)
  await resize(180, 110, '키움', (s, s0) => s.cols > s0.cols && s.rows > s0.rows)
  await resize(-220, -130, '줄임', (s, s0) => s.cols < s0.cols && s.rows < s0.rows)
  await runLine(page, uid, 'echo SZ $(stty size)')
  const s = await termState(page, uid)
  const line = await waitLine(page, uid, /^SZ \d+ \d+$/, 5000)
  check('크기 조절 뒤 stty size = 화면 rows cols', line === `SZ ${s.rows} ${s.cols}`, `${line} / ${s.rows} ${s.cols}`)
}

// 오류(모든 묶음이 끝난 뒤)
const OKERR = [
  ['로그인 전 세션 401', (e) => e.url.endsWith('/api/users/session') && /\b401\b/.test(e.text)],
]
function gError() {
  const bad = ERR.filter((e) => !OKERR.some(([, f]) => f(e)))
  check('콘솔 오류 없음(전 묶음)', bad.length === 0, bad.slice(0, 5).map((e) => `[${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join('\n    '))
  const five = [...FIVE, ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  const kinds = new Map()
  for (const w of GLWARN) kinds.set(`${w.group}: ${w.text}`, (kinds.get(`${w.group}: ${w.text}`) ?? 0) + 1)
  info(`WebGL 관련 콘솔 글(오류 아닌 것) ${GLWARN.length}건: ${[...kinds].slice(0, 8).map(([k, n]) => `${k} x${n}`).join(' | ') || '없음'}`)
}

// =============== 실행 ===============
const GROUPS = [
  ['pick', '누가 WebGL을 쓰나', gPick],
  ['same', '글자·칸 수', gSame],
  ['set', '설정', gSet],
  ['max', '최대 8개', gMax],
  ['away', '화면 밖', gAway],
  ['offsize', '화면 밖에서 크기 바뀜', gOffSize],
  ['lost', '컨텍스트 잃음', gLost],
  ['keep', '그대로여야 하는 것', gKeep],
]
const wanted = (k) => ONLY.length === 0 || ONLY.includes(k)

const hard = setTimeout(async () => {
  console.log('시간 초과(15분) — 중단하고 정리')
  await env?.stop().catch(() => {})
  process.exit(2)
}, 15 * 60_000)
hard.unref()

try {
  env = await startEnv()
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (${WEB_URL}) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const A = await env.makeUser('f3chk-a')
  const inst = await env.startWorker(A)
  fx = { A, inst }
  console.log(`worker pid ${env.workerPid} 접속: 장비 f3-chk`)

  const soft = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!soft || !existsSync('/usr/bin/google-chrome')) throw new Error('chrome 실행 파일을 찾지 못함')
  BROWSERS.soft = await chromium.launch({ executablePath: soft, headless: true, args: ['--no-sandbox'] })
  BROWSERS.hw = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: GPU_ARGS })

  // 새 vite의 첫 의존성 다듬기를 시험 밖에서 끝냄 + 로그인 쿠키
  const wctx = await BROWSERS.soft.newContext({ ...PC })
  const warm = await wctx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await warm.waitForSelector('input[name=identification]')
  await sleep(500)
  await warm.locator('input[name=identification]').fill('f3chk-a')
  await warm.locator('input[name=password]').fill(PW)
  await warm.getByRole('button', { name: '로그인', exact: true }).click()
  await warm.waitForSelector('[data-board-host]', { timeout: 15000 })
  await sleep(800)
  STATE = await wctx.storageState()
  await wctx.close()

  const rctx = await BROWSERS.soft.newContext({ viewport: { width: 800, height: 600 }, storageState: STATE })
  fx.runner = await rctx.newPage()
  await fx.runner.goto(WEB_URL + '/')
  await fx.runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => tabIdOf(fx.runner), 8000)

  for (const [key, label, fn] of GROUPS) {
    if (!wanted(key)) continue
    GROUP = key
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
    }
    await Promise.all(shots)
    shots.length = 0
    for (const c of CTXS.splice(0)) await c.close().catch(() => {})
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }
  GROUP = 'error'
  console.log('\n=== error (오류) ===')
  gError()
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite 가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(시험 흔들림 원인 후보)`)
} catch (e) {
  GROUP = 'setup'
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await Promise.all(shots)
  for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  for (const b of Object.values(BROWSERS)) await b.close().catch(() => {})
  await env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${r.filter((x) => x.status === 'PASS').length} | ${r.filter((x) => x.status === 'FAIL').length} | ${r.filter((x) => x.status === 'SKIP').length}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${results.filter((r) => r.status === 'PASS').length} · 실패 ${fails.length} · 건너뜀 ${results.filter((r) => r.status === 'SKIP').length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note : ''}`)
if (env?.leftPids?.length) console.log(`남은 프로세스: ${env.leftPids.join(',')}`)
console.log(`스크린샷: ${OUT}/f3-gl-*.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
