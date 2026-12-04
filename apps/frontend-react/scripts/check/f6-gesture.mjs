// 보드 제스처 손질(fix/board-gesture, 2026-12-04: 휠-A·B·C, 핀치 뒤 관성) 실제 브라우저 확인
// 떠 있는 개발 서버(test1 vite 8011 -> desk 8022 + 개발 worker)를 쓴다. 서버는 띄우지도 끄지도 않음.
// 시험 탁자·폴더·터미널은 만들고 끝나면 지운다. 로그인 = 로그인 폼 기본값(.env.development.local) 그대로 누름
// 실행: node scripts/check/f6-gesture.mjs     환경변수: BASE(기본 http://localhost:8011) ONLY=A,B,C,D,E,F
import { OUT, open, sleep } from './lib.mjs'

const BASE = process.env.BASE ?? 'http://localhost:8011'
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const VIEW = { width: 1400, height: 900 }
const NOTCH = 100 // 마우스 휠 한 칸(deltaY)
const RATE = 0.0022 // 약속 값: 마우스 휠 1px당 log 배율
const TEXT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ-0123456789'

// ---- 결과 ----
const results = []
let GROUP = '?'
let focus = null
let shotN = 0
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))
async function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : fmt(note)
  results.push({ group: GROUP, name, ok: !!ok, note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}  ${text}`)
  if (!ok && focus && !focus.isClosed()) await focus.screenshot({ path: `${OUT}/f6g-${GROUP}-${++shotN}.png` }).catch(() => {})
  return !!ok
}
const info = (text) => console.log(`NOTE  [${GROUP}] ${text}`)

// ---- 도우미 ----
async function waitFor(fn, ms = 8000, step = 100) {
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
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const item = (id) => `[data-board-item="${id}"]`
const camOf = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
async function settleCam(page, ms = 4000) {
  let last = null, same = 0
  const end = Date.now() + ms
  while (Date.now() < end) {
    const k = await camOf(page)
    if (last && near(k.s, last.s, 0.0005) && near(k.tx, last.tx, 0.3) && near(k.ty, last.ty, 0.3)) {
      if (++same >= 4) return k
    } else same = 0
    last = k
    await sleep(80)
  }
  return last
}
const box = (page, sel) => page.locator(sel).first().boundingBox()
const at = (b, fx = 0.5, fy = 0.5) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy })
// 그 점에 무엇이 있나(시험 준비 확인용)
const hit = (page, p) =>
  page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y)
    return {
      item: e?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null,
      ui: !!e?.closest('[data-board-ui]'),
      host: !!e?.closest('[data-board-host]'),
      xterm: !!e?.closest('.xterm'),
      cell: !!e?.closest('[data-dir-cell]'),
    }
  }, p)

// ---- 터미널 ----
const termState = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active, lines = []
    for (let i = 0; i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '')
    return { lines, cx: b.cursorX, cy: b.cursorY, vy: b.viewportY, hasSel: t.hasSelection(), sel: t.getSelection(), domSel: String(window.getSelection() ?? ''), cols: t.cols, rows: t.rows }
  }, uid)
const clearSel = (page, uid) =>
  page.evaluate((u) => {
    window.__term?.handleOf(u)?.term.clearSelection()
    window.getSelection()?.removeAllRanges()
  }, uid)

// ---- 마우스 ----
async function drag(page, from, d, { button = 'left', alt = false, during } = {}) {
  await page.mouse.move(from.x, from.y)
  if (alt) await page.keyboard.down('Alt')
  await page.mouse.down({ button })
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + (d.x * i) / 10, from.y + (d.y * i) / 10)
    await sleep(20)
  }
  if (during) await during()
  await sleep(160) // 멈춘 뒤 뗌 = 관성 없음
  await page.mouse.up({ button })
  if (alt) await page.keyboard.up('Alt')
  await sleep(150)
  return settleCam(page)
}
async function wheel(page, p, dy, ctrl) {
  const key = ctrl === 'alt' ? 'Alt' : ctrl ? 'Control' : '' // ctrl = true(Ctrl) | 'alt'(Alt) | false
  await page.mouse.move(p.x, p.y)
  await page.evaluate(() => (window.__wheels = []))
  if (key) await page.keyboard.down(key)
  await page.mouse.wheel(0, dy)
  await sleep(250)
  if (key) await page.keyboard.up(key)
  const cam = await settleCam(page)
  const ev = await page.evaluate(() => window.__wheels)
  return { cam, ev }
}
const delta = (a, b) => ({ dx: b.tx - a.tx, dy: b.ty - a.ty, ds: b.s - a.s })
const sameCam = (a, b, tol = 0.5) => near(a.s, b.s, 0.001) && near(a.tx, b.tx, tol) && near(a.ty, b.ty, tol)

// ---- 준비 ----
const S = {} // hash·카드·노드
const { browser, context, page, errors } = await open(VIEW)
page.setDefaultTimeout(15000)
await context.addInitScript(() => {
  window.__wheels = []
  window.addEventListener('wheel', (e) => window.__wheels.push({ ctrl: e.ctrlKey, dy: e.deltaY, mode: e.deltaMode }), { capture: true, passive: true })
})

const api = (method, path, body) =>
  page.evaluate(
    async ([method, path, body]) => {
      const r = await fetch('/api' + path, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await r.text()
      let parsed = text
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {}
      return { status: r.status, body: parsed }
    },
    [method, path, body],
  )
const must = async (method, path, body) => {
  const r = await api(method, path, body)
  if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status} ${fmt(r.body).slice(0, 200)}`)
  return r.body
}
const cardPos = async (id) => {
  const c = await must('GET', `/cards/${id}`)
  return { x: c.x, y: c.y, w: c.w, h: c.h }
}

async function goBoard(p = page, cam = '0,0,1') {
  focus = p
  await p.goto(`${BASE}/b/${S.hash}?cam=${cam}`)
  await p.waitForSelector('[data-board-host]')
  await p.waitForSelector(`${item(S.term)} .xterm-screen`, { state: 'attached' })
  await p.waitForSelector(`${item(S.dir)} [data-dir-cell]`)
  await waitFor(() => p.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await waitFor(async () => (await termState(p, S.uid))?.lines.some((l) => l.includes(TEXT)) || !S.filled, 10000)
  await sleep(300)
  return settleCam(p)
}
const termPoint = async (p = page) => at(await box(p, `${item(S.term)} .xterm-screen`), 0.5, 0.6)
const bgPoint = async (p = page, x = 400, y = 650) => {
  const h = await box(p, '[data-board-host]')
  return { x: h.x + x, y: h.y + y }
}

async function setup() {
  GROUP = '준비'
  await page.goto(BASE + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 60000 })
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 60000 })
  await sleep(500)

  const inst = (await must('GET', '/workers/instances')).find((i) => i.online)
  if (!inst) throw new Error('접속한 개발 worker가 없음')
  const devFolder = (await must('GET', '/nodes')).find((n) => n.deviceKey === inst.mainKey)
  if (!devFolder) throw new Error(`장비 폴더(${inst.mainKey})가 없음`)

  const stamp = Date.now()
  S.hash = (await must('POST', '/boards', { name: `f6-gesture-${stamp}` })).hash
  const root = (await must('GET', `/boards/${S.hash}`)).cards.find((c) => c.kind === 'root')
  await must('PATCH', `/cards/${root.id}`, { x: 5000, y: 5000 })

  S.folder = (await must('POST', '/nodes', { kind: 'FOLDER', name: `f6g-${stamp}` })).id
  S.kids = []
  for (const name of ['f6g-a', 'f6g-b', 'f6g-c', 'f6g-d']) S.kids.push((await must('POST', '/nodes', { kind: 'FOLDER', name, parentId: S.folder })).id)
  S.dir = (await must('POST', `/boards/${S.hash}/cards`, { kind: 'folder', nodeId: S.folder })).id
  await must('PATCH', `/cards/${S.dir}`, { x: 816, y: 48, w: 480, h: 416 })

  const run = await must('POST', `/workers/${encodeURIComponent(inst.mainKey)}/${encodeURIComponent(inst.subKey)}/exec`, {
    folderId: devFolder.id, cmd: '{WORKER_SHELL}', cwd: '/tmp', place: { hash: S.hash, at: { x: 48, y: 48 } },
  })
  S.uid = run.process.uid
  S.term = run.card.id

  await goBoard()
  const take = page.locator(`${item(S.term)} [data-act="take-size"]`)
  if (await waitFor(async () => (await take.count()) > 0, 3000)) await take.click()
  await sleep(600)
  await page.mouse.click(...Object.values(at(await box(page, `${item(S.term)} .xterm-screen`), 0.5, 0.85)))
  await sleep(500)
  // 앞 칸 공백 + unset HISTFILE = 개발자 셸 기록에 남기지 않음
  await page.keyboard.type(' unset HISTFILE')
  await page.keyboard.press('Enter')
  await page.keyboard.type(` clear; for i in $(seq 60); do echo ${TEXT}; done`)
  await page.keyboard.press('Enter')
  S.filled = true
  const ok = await waitFor(async () => (await termState(page, S.uid))?.lines.filter((l) => l === TEXT).length >= 10, 10000)
  await check('(준비) 터미널 카드 + 글자 줄', ok, { lines: (await termState(page, S.uid))?.lines.filter((l) => l === TEXT).length })
  await goBoard()
  const tp = await hit(page, await termPoint())
  await check('(준비) 터미널 점 = xterm 화면 위', tp.item === String(S.term) && tp.xterm, tp)
  const bp = await hit(page, await bgPoint())
  await check('(준비) 바탕 점 = 항목·UI 없음', bp.item === null && !bp.ui && bp.host, bp)
}

// ---- A. Ctrl+휠(터미널 위) ----
async function gA() {
  for (const dy of [NOTCH, -NOTCH]) {
    const k0 = await goBoard()
    const before = await termState(page, S.uid)
    const { cam: k1, ev } = await wheel(page, await termPoint(), dy, true)
    const want = Math.exp(-dy * RATE)
    await check(`터미널 위 Ctrl+휠 deltaY ${dy} = 탁자 배율 바뀜(기대 ${want.toFixed(4)}배)`, near(k1.s / k0.s, want, want * 0.01), { from: k0.s, to: k1.s, ratio: k1.s / k0.s, event: ev[0] })
    const after = await termState(page, S.uid)
    await check(`터미널 위 Ctrl+휠 deltaY ${dy} = 터미널은 스크롤 안 함`, after.vy === before.vy, { viewportY: [before.vy, after.vy] })
  }
  // Alt+휠 = Ctrl+휠과 같이 탁자 확대, 양은 그냥 휠과 같음(2026-12-04)
  for (const dy of [NOTCH, -NOTCH]) {
    const k0 = await goBoard()
    const before = await termState(page, S.uid)
    const { cam: k1, ev } = await wheel(page, await termPoint(), dy, 'alt')
    const want = Math.exp(-dy * RATE)
    await check(`터미널 위 Alt+휠 deltaY ${dy} = 탁자 배율 바뀜(기대 ${want.toFixed(4)}배)`, near(k1.s / k0.s, want, want * 0.01), { from: k0.s, to: k1.s, ratio: k1.s / k0.s, event: ev[0] })
    const after = await termState(page, S.uid)
    await check(`터미널 위 Alt+휠 deltaY ${dy} = 터미널은 스크롤 안 함`, after.vy === before.vy, { viewportY: [before.vy, after.vy] })
  }
  for (const dy of [NOTCH, -NOTCH]) {
    const k0 = await goBoard()
    const before = await termState(page, S.uid)
    const { cam: k1, ev } = await wheel(page, await termPoint(), dy, false)
    const after = await termState(page, S.uid)
    await check(`터미널 위 그냥 휠 deltaY ${dy} = 탁자 그대로`, sameCam(k0, k1), { k0, k1, event: ev[0] })
    info(`그냥 휠 deltaY ${dy}: 터미널 viewportY ${before.vy} -> ${after.vy}(위로 굴리면 줄어야 휠이 터미널에 닿은 것)`)
  }
}

// ---- B. 빈 바탕 휠 vs Ctrl+휠 ----
async function gB() {
  const ratio = async (dy, ctrl) => {
    const k0 = await goBoard()
    const { cam: k1, ev } = await wheel(page, await bgPoint(), dy, ctrl)
    return { r: k1.s / k0.s, ev: ev[0] }
  }
  for (const dy of [NOTCH, -NOTCH]) {
    const plain = await ratio(dy, false), ctrl = await ratio(dy, true)
    const want = Math.exp(-dy * RATE)
    await check(`바탕 deltaY ${dy}: 휠 = Ctrl+휠(오차 1%), 약 ${want.toFixed(3)}배`, near(plain.r, ctrl.r, plain.r * 0.01) && near(plain.r, want, want * 0.01), { plain: plain.r, ctrl: ctrl.r, events: [plain.ev, ctrl.ev] })
  }
  const pad = await ratio(10, true)
  await check('(추가) 바탕 Ctrl+휠 deltaY 10(터치패드 핀치) = 큰 배율 0.905', near(pad.r, Math.exp(-10 * 0.01), 0.005), { ratio: pad.r, event: pad.ev })
}

// ---- C. 휠 버튼 끌기(터미널 위) ----
async function gC() {
  for (const cam of ['0,0,1', '0,0,0.6']) {
    const k0 = await goBoard(page, cam)
    await clearSel(page, S.uid)
    const before = await termState(page, S.uid)
    const pos = await cardPos(S.term)
    const p = await termPoint()
    const under = await hit(page, p)
    let mid
    const k1 = await drag(page, p, { x: 100, y: 0 }, { button: 'middle', during: async () => (mid = await camOf(page)) })
    const after = await termState(page, S.uid)
    const d = delta(k0, k1)
    const tag = `배율 ${k0.s}`
    await check(`${tag}: 터미널 위 휠 버튼 100px 끌기 = 탁자 약 100px 이동`, under.xterm && near(d.dx, 100, 3) && near(d.dy, 0, 3) && near(d.ds, 0, 0.001), { ...d, during: delta(k0, mid) })
    await check(`${tag}: 터미널 글자 선택 없음`, !after.hasSel && after.domSel === '', { hasSel: after.hasSel, sel: after.sel, domSel: after.domSel })
    await check(`${tag}: 터미널 내용·커서 그대로(붙여넣기 없음), 카드 자리 그대로`, fmt([before.lines, before.cx, before.cy]) === fmt([after.lines, after.cx, after.cy]) && fmt(pos) === fmt(await cardPos(S.term)), { cursor: [before.cx, before.cy, after.cx, after.cy] })
  }
}

// ---- D. Alt+왼쪽 끌기 ----
const dirState = async () => ({
  focused: await page.locator(`${item(S.dir)} [data-dir-cell][data-focused]`).count(),
  checked: await page.locator(`${item(S.dir)} [data-dir-cell][data-checked]`).count(),
  selBar: await page.locator(`${item(S.dir)} [data-sel-count]`).count(),
  names: await page.locator(`${item(S.dir)} [data-dir-cell] .dg-box > span[title]`).allTextContents(),
})
async function gD() {
  {
    const k0 = await goBoard()
    await clearSel(page, S.uid)
    const before = await termState(page, S.uid)
    const pos = await cardPos(S.term)
    const k1 = await drag(page, await termPoint(), { x: 100, y: 60 }, { alt: true })
    const after = await termState(page, S.uid)
    const d = delta(k0, k1)
    await check('터미널 위 Alt+왼쪽 끌기(100,60) = 탁자 이동', near(d.dx, 100, 3) && near(d.dy, 60, 3), d)
    await check('터미널 위 Alt+끌기: 선택 없음·내용·커서·카드 자리 그대로', !after.hasSel && after.domSel === '' && fmt([before.lines, before.cx, before.cy]) === fmt([after.lines, after.cx, after.cy]) && fmt(pos) === fmt(await cardPos(S.term)), { hasSel: after.hasSel, domSel: after.domSel, cursor: [before.cx, before.cy, after.cx, after.cy] })
  }
  const order = async () => (await must('GET', `/nodes?parentId=${S.folder}`)).map((n) => n.name)
  const spots = [
    ['항목 위', async () => at(await box(page, `${item(S.dir)} [data-dir-cell]`), 0.5, 0.5), true],
    ['빈 몸통', async () => at(await box(page, item(S.dir)), 0.5, 0.88), false],
  ]
  for (const [name, spot, onCell] of spots) {
    const k0 = await goBoard()
    const p = await spot()
    const under = await hit(page, p)
    const before = await dirState(), nodes = await order(), pos = await cardPos(S.dir)
    let chip = 0
    const k1 = await drag(page, p, { x: -100, y: 60 }, { alt: true, during: async () => (chip = await page.locator('[data-drag-chip]').count()) })
    await sleep(300)
    const after = await dirState(), d = delta(k0, k1)
    await check(`디렉토리 카드 ${name} Alt+끌기(-100,60) = 탁자 이동`, under.item === String(S.dir) && under.cell === onCell && near(d.dx, -100, 3) && near(d.dy, 60, 3), { ...d, under })
    await check(`디렉토리 카드 ${name} Alt+끌기: 항목 고름·옮김 없음, 카드 자리 그대로`, after.focused === 0 && after.checked === 0 && after.selBar === 0 && chip === 0 && fmt(after.names) === fmt(before.names) && fmt(await order()) === fmt(nodes) && fmt(await cardPos(S.dir)) === fmt(pos), { after, dragChip: chip })
  }
  // 위 "안 골라짐"이 의미 있는지: 그냥 누름은 같은 칸을 고른다
  await goBoard()
  const cell = at(await box(page, `${item(S.dir)} [data-dir-cell]`))
  await page.mouse.click(cell.x, cell.y)
  await sleep(300)
  const s = await dirState()
  await check('(대조) 같은 항목을 그냥 누르면 골라짐(data-focused 1)', s.focused === 1, s)
}

// ---- E. 회귀: 그냥 왼쪽 끌기 ----
async function gE() {
  {
    const k0 = await goBoard()
    await clearSel(page, S.uid)
    const g = await page.evaluate(([u, text]) => {
      const t = window.__term.handleOf(u).term
      const r = [...document.querySelectorAll(`[data-term-uid="${u}"] .xterm-screen`)].find((e) => e.getBoundingClientRect().width > 0).getBoundingClientRect()
      const b = t.buffer.active
      for (let row = b.viewportY + 3; row < b.viewportY + t.rows; row++)
        if (b.getLine(row)?.translateToString(true) === text) return { x: r.left, y: r.top + (row - b.viewportY + 0.5) * (r.height / t.rows), cw: r.width / t.cols }
      return null
    }, [S.uid, TEXT])
    const from = { x: g.x + 2.2 * g.cw, y: g.y }
    const k1 = await drag(page, from, { x: 14 * g.cw, y: 0 })
    const after = await termState(page, S.uid)
    await check('터미널 위 그냥 왼쪽 끌기 = 탁자 그대로', sameCam(k0, k1), delta(k0, k1))
    await check('터미널 위 그냥 왼쪽 끌기 = 터미널 글자 선택', after.hasSel && after.sel.length >= 10 && TEXT.includes(after.sel), { sel: after.sel })
  }
  const k0 = await goBoard()
  const k1 = await drag(page, await bgPoint(), { x: 100, y: -50 })
  const d = delta(k0, k1)
  await check('바탕 그냥 왼쪽 끌기(100,-50) = 탁자 이동', near(d.dx, 100, 3) && near(d.dy, -50, 3), d)
}

// ---- F. 터치 관성 ----
async function gF() {
  const ctx = await browser.newContext({ viewport: VIEW, hasTouch: true, storageState: await context.storageState() })
  const tp = await ctx.newPage()
  tp.setDefaultTimeout(15000)
  tp.on('pageerror', (e) => errors.push('pageerror(touch): ' + e.message))
  const cdp = await ctx.newCDPSession(tp)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })

  const record = () =>
    tp.evaluate(() => {
      const w = document.querySelector('[data-board-world]')
      const cam = () => {
        const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
        return { s: m.a, tx: m.e, ty: m.f }
      }
      window.__g = []
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
        window.addEventListener(type, (e) => window.__g.push({ type, id: e.pointerId, x: e.clientX, t: performance.now(), cam: cam() }), true)
    })
  // 마지막으로 뗀 순간의 카메라와 500ms 뒤 카메라
  const after = async () => {
    await sleep(500)
    const log = await tp.evaluate(() => window.__g)
    const ups = log.filter((e) => e.type === 'pointerup')
    const up = ups.at(-1)
    const later = await camOf(tp)
    return { log, ups, up, later, moved: Math.hypot(later.tx - up.cam.tx, later.ty - up.cam.ty) }
  }
  const prepare = async () => {
    await goBoard(tp)
    await record()
    return bgPoint(tp, 400, 650)
  }

  // 핀치 -> 한 손가락 뗌 -> 남은 손가락 n번 x step px
  const pinchThenDrag = async (n, step) => {
    const c = await prepare()
    const y = c.y
    let a = { x: c.x - 50, y, id: 0 }, b = { x: c.x + 50, y, id: 1 }
    await send('touchStart', a)
    await send('touchStart', a, b)
    for (let i = 1; i <= 5; i++) {
      await sleep(16)
      a = { ...a, x: c.x - 50 - 8 * i }
      b = { ...b, x: c.x + 50 + 8 * i }
      await send('touchMove', a, b)
    }
    await sleep(16)
    await send('touchEnd', b) // 둘째 손가락만 뗌(아래에서 사건 기록으로 확인)
    const x0 = a.x
    for (let i = 1; i <= n; i++) {
      await sleep(16)
      a = { ...a, x: x0 + step * i }
      await send('touchMove', a)
    }
    await send('touchEnd')
    const r = await after()
    const lift = r.ups[0]
    const downs = r.log.filter((e) => e.type === 'pointerdown')
    const seq = downs.length === 2 && r.ups.length === 2 && lift.id === downs[1].id && r.up.id === downs[0].id && !r.log.some((e) => e.type === 'pointercancel')
    return { ...r, seq, ms: r.up.t - lift.t, tracked: r.up.cam.tx - lift.cam.tx, scale: lift.cam.s, downs: downs.length }
  }

  {
    const r = await pinchThenDrag(3, 30)
    await check('(준비) 두 손가락 -> 둘째만 뗌 -> 첫째만 남음(사건 순서), 확대됨', r.seq && r.scale > 1.2, { downs: r.downs, ups: r.ups.length, scaleAtLift: r.scale })
    await check('(준비) 남은 손가락 끌기가 탁자를 옮김, 뗀 때까지 150ms 안', r.tracked > 40 && r.ms < 150 && r.ms >= 20, { trackedPx: r.tracked, liftToUpMs: r.ms })
    await check('핀치 -> 한 손가락 뗌 -> 16ms 3번 -> 바로 뗌: 500ms 뒤 카메라 그대로(2px)', r.moved <= 2, { movedPx: r.moved, atUp: r.up.cam, later: r.later })
  }
  {
    const c = await prepare()
    let a = { x: c.x - 150, y: c.y, id: 0 }
    const x0 = a.x
    await send('touchStart', a)
    for (let i = 1; i <= 8; i++) {
      await sleep(16)
      a = { ...a, x: x0 + 30 * i }
      await send('touchMove', a)
    }
    await send('touchEnd')
    const r = await after()
    await check('(비교) 한 손가락 빠른 끌기 16ms 8번 x 30px = 뗀 뒤에도 움직임(관성)', r.moved > 20, { movedPxAfterUp: r.moved, atUp: r.up.cam.tx, later: r.later.tx })
  }
  {
    const r = await pinchThenDrag(16, 12)
    await check('(추가) 핀치 뒤 남은 손가락을 150ms 넘게 끌면 관성 있음', r.seq && r.ms > 150 && r.moved > 10, { liftToUpMs: r.ms, movedPxAfterUp: r.moved, trackedPx: r.tracked })
  }
  // Q6(두 손가락 끌기 관성) · Q7(확대 중 관성), 2026-12-04: 두 손가락을 움직이다 둘째 뗌 -> 30ms 뒤 첫째 뗌
  const twoFinger = async (stepA, stepB) => {
    const c = await prepare()
    let a = { x: c.x - 150, y: c.y, id: 0 }, b = { x: c.x - 50, y: c.y, id: 1 }
    await send('touchStart', a)
    await send('touchStart', a, b)
    for (let i = 1; i <= 6; i++) {
      await sleep(16)
      a = { ...a, x: a.x + stepA }
      b = { ...b, x: b.x + stepB }
      await send('touchMove', a, b)
    }
    await sleep(16)
    await send('touchEnd', b)
    await sleep(30)
    await send('touchEnd')
    return after()
  }
  {
    const r = await twoFinger(30, 30)
    await check('두 손가락 나란히 끌기 = 이동만(배율 그대로, Q8(판정 고정))', r.up.cam.s === r.log[0].cam.s, { scaleDown: r.log[0].cam.s, scaleUp: r.up.cam.s })
    await check('두 손가락으로 끌다(16ms 6번 x 30px) 같이 뗌 = 뗀 뒤에도 움직임(관성)', r.moved > 20, { movedPxAfterUp: r.moved, atUp: r.up.cam.tx, later: r.later.tx, tail: r.log.slice(-8).map((e) => `${e.type[7] ?? e.type}:${e.id}@${Math.round(e.t)}`) })
  }
  {
    const r = await twoFinger(-10, 40) // 벌리기가 큼(가운데 점도 15px씩 감) = 확대·축소로 정해짐
    await check('벌리며 시작(가운데 점도 움직임) = 확대됨', r.up.cam.s > r.log[0].cam.s * 1.5, { scaleDown: r.log[0].cam.s, scaleUp: r.up.cam.s })
    await check('벌리다 같이 뗌 = 500ms 뒤 카메라 그대로(2px, Q7(확대 중 관성))', r.moved <= 2, { movedPxAfterUp: r.moved, scale: r.up.cam.s, later: r.later })
  }
  await ctx.close()
}

// ---- 실행 ----
const GROUPS = { A: gA, B: gB, C: gC, D: gD, E: gE, F: gF }
try {
  await setup()
  for (const [name, fn] of Object.entries(GROUPS)) {
    if (ONLY.length && !ONLY.includes(name)) continue
    GROUP = name
    try {
      await fn()
    } catch (e) {
      await check('예외 없음', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' / '))
      await page.keyboard.up('Alt').catch(() => {})
      await page.keyboard.up('Control').catch(() => {})
      await page.mouse.up().catch(() => {})
    }
  }
} catch (e) {
  await check('예외 없음', false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' / '))
} finally {
  GROUP = '정리'
  focus = null
  try {
    await page.goto(BASE + '/login') // 탁자를 벗어난 뒤 지움
    if (S.uid) await api('POST', `/processes/kill/${S.uid}`, { force: true })
    await sleep(800)
    if (S.term) await api('DELETE', `/cards/${S.term}?all=1`)
    if (S.hash) await api('DELETE', `/boards/${S.hash}`)
    for (const id of [...(S.kids ?? []), S.folder].filter(Boolean)) await api('DELETE', `/nodes/${id}`)
    const boards = (await api('GET', '/boards')).body
    const nodes = (await api('GET', '/nodes')).body
    await check('시험 탁자·폴더 지움', Array.isArray(boards) && !boards.some((b) => b.hash === S.hash) && Array.isArray(nodes) && !nodes.some((n) => n.id === S.folder), { boardLeft: boards?.some?.((b) => b.hash === S.hash), folderLeft: nodes?.some?.((n) => n.id === S.folder) })
    await api('DELETE', '/users/session') // 이 시험이 만든 로그인만 끝냄
  } catch (e) {
    console.log('정리 실패: ' + e.message)
  }
  await browser.close()
}

// vite HMR 소켓(개발 서버가 443으로 붙게 설정됨)과 로그아웃 뒤 401은 오류로 치지 않음
const NOISE = /\[vite\]|Failed to send error to Vite server|WebSocket closed without opened|WebSocket connection to 'wss?:\/\/localhost:443|status of 401/
const bad = errors.filter((e) => !NOISE.test(e))
console.log(`콘솔: vite HMR 소켓·401로 뺀 것 ${errors.length - bad.length}줄`)
if (bad.length) console.log('콘솔 오류:\n  ' + bad.join('\n  '))
const fail = results.filter((r) => !r.ok)
console.log(`\n합계 PASS ${results.length - fail.length} / FAIL ${fail.length}, 콘솔 오류 ${bad.length}`)
process.exit(fail.length ? 1 : 0)
