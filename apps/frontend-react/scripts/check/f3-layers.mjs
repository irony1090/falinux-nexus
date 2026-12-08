// 진단: 배율을 바꾸는 동안 터미널 카드 안에 합성 레이어가 몇 개, 왜 생기는지(CDP LayerTree) + 변형 CSS 비교(src는 안 고침, 페이지에 주입).
// 환경 = f3-env(임시 DB + desk 5051 + 시험용 worker + vite 5062). 실행: node scripts/check/f3-layers.mjs   결과: scripts/check/out/f3-layers/(run.log·result.json)
// 환경변수: DEV=phone,pc ROLE=owner,viewer,over VAR=V0,V1,V2,V2b,V3,V4,X2,X3,X4,X5 (골라 실행) TRACE=0 SCROLL=0 CAUSE=0 SETTLE=1(추가: 멈춘 뒤 장식 크기 확인) FLAGS="크롬 인자" TAG=결과 파일 꼬리표 DESK_BIN·WORKER_BIN KEEP=1
// [12-08] 터치 기기(phone)는 배율 0.75 미만에서 앱이 세 층 will-change를 안 걸음(REF-rest-flicker). phone(cam 0.45, ×2.2)은 한 왕복에 0.75를 두 번 넘음 -> 12-07 결과와 래스터 수가 다름. V4는 0.75 이상에서만 V0과 다름
// 주의: headless(소프트웨어 래스터)는 흰 칸(타일 지연) 자체를 재현하지 않는다. 여기서 재는 것은 레이어 구성과 래스터 작업량
// "원인 가르기" = 앱 줌 / world의 transform만 직접 바꿈 / 거기에 앱이 배율마다 바꾸는 것(크기 조절 띠·고름 테두리)을 하나씩 흉내
import { chromium } from 'playwright-core'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, sleep } from './lib.mjs'
import { PW, WEB_URL, startEnv } from './f3-env.mjs'

const DIR = join(OUT, 'f3-layers')
mkdirSync(DIR, { recursive: true })
const TAG = process.env.TAG ? '-' + process.env.TAG : ''
const LOG = join(DIR, `run${TAG}.log`)
const JSON_OUT = join(DIR, `result${TAG}.json`)
writeFileSync(LOG, '')
const log = (...a) => {
  const s = a.join(' ')
  console.log(s)
  appendFileSync(LOG, s + '\n')
}
const pick = (name, all) => {
  const v = (process.env[name] ?? '').split(',').filter(Boolean)
  return v.length ? all.filter((x) => v.includes(x)) : all
}

const SLIDER = '.xterm .xterm-scrollable-element > .scrollbar > .slider { transform: none !important; contain: none !important }'
const VIEWPORT = '.xterm .xterm-viewport { overflow-y: hidden !important }'
const VARIANTS = {
  V0: '', // 그대로
  V1: SLIDER, // 스크롤 막대 손잡이의 레이어 힌트 끔
  V2: VIEWPORT, // .xterm-viewport 스크롤 영역 끔
  V2b: '[data-term-uid] { overflow: hidden !important }', // 비주인 상자 스크롤 영역 끔
  V3: SLIDER + '\n' + VIEWPORT, // V1 + V2
  V4: '[data-board-world] { will-change: auto !important }', // 움직일 때도 world의 will-change 끔
  // 아래는 지시 밖 추가 대조(원인 가르기용, 그대로 쓸 고칠 안이 아님)
  X2: '[data-term-uid] { will-change: transform !important }', // 터미널 상자를 늘 자기 레이어로
  X3: '[data-board-world][data-board-moving] > [data-board-resize] { display: none !important }', // 카메라가 움직이는 동안만 크기 조절 띠를 없앰
  X4: '[data-board-world][data-board-moving] [data-term-uid] { will-change: transform !important }', // 움직이는 동안만 터미널 상자를 자기 레이어로
  X5: '[data-board-world][data-board-moving] > [data-board-resize] { display: none !important }\n[data-board-world][data-board-moving] [data-board-item] > div[style*="pointer-events: none"] { border-width: 2px !important; inset: -2px !important; border-radius: 10px !important }', // X3 + 움직이는 동안 고름 테두리 모양도 고정
}
const DEVICES = {
  phone: { ctx: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, cam: '0,200,0.45' },
  pc: { ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, cam: '200,100,1' },
}
const ROLES = { owner: '주인', viewer: '비주인(안 넘침)', over: '비주인(상자 넘침)' }
const devKeys = pick('DEV', Object.keys(DEVICES))
const roleKeys = pick('ROLE', Object.keys(ROLES))
const varKeys = pick('VAR', Object.keys(VARIANTS))
const TRACE = process.env.TRACE !== '0'
const SCROLL = process.env.SCROLL !== '0'
const CAUSE = TRACE && process.env.CAUSE !== '0'
const ZOOM_RATIO = 2.2, HALF = 24 // 한 왕복 = 24걸음 확대 + 24걸음 축소(끝 = 처음 카메라)
const TRACE_CYCLES = 3

const result = { when: new Date().toISOString(), flags: process.env.FLAGS ?? '', gpu: {}, probe: {}, scenes: {}, rows: [], scroll: [], errors: [] }
let browser, env, runner, inst
const CTXS = []

async function waitFor(fn, ms = 5000, step = 100) {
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
const item = (id) => `[data-board-item="${id}"]`
const termSel = (uid) => `[data-term-uid="${uid}"]`
const camOf = (page) =>
  page.evaluate(() => {
    const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
    return { s: +m.a.toFixed(4), tx: Math.round(m.e), ty: Math.round(m.f) }
  })

// ---- 장면 ----
async function loginUI(page, name) {
  await page.goto(WEB_URL + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 30000 })
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await sleep(400)
}
async function newShell(A, name, size) {
  const hash = (await A.must('POST', '/boards', { name })).hash
  const root = (await A.must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await A.must('PATCH', `/cards/${root.id}`, { x: -4000, y: -4000 })
  const i = inst.lastIndexOf('#')
  const path = `/workers/${encodeURIComponent(inst.slice(0, i))}/${encodeURIComponent(inst.slice(i + 1))}/exec`
  const body = { folderId: env.devFolder, cmd: '{WORKER_SHELL}', cwd: env.cwd, place: { hash, at: { x: 48, y: 48 } } }
  const r = await runner.evaluate(
    async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [path, body],
  )
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status}`)
  const run = { hash, uid: r.body.process.uid, id: r.body.card.id }
  await A.must('PATCH', `/cards/${run.id}`, { x: 48, y: 48, ...size })
  return run
}
const termInfo = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    const box = document.querySelector(`[data-term-uid="${u}"]`)
    if (!t || !box) return null
    const b = t.buffer.active, v = box.querySelector('.xterm-viewport')
    return {
      cols: t.cols, rows: t.rows, viewportY: b.viewportY, baseY: b.baseY,
      owner: box.dataset.termOwner, box: { sw: box.scrollWidth, cw: box.clientWidth, sh: box.scrollHeight, ch: box.clientHeight, sl: box.scrollLeft, st: box.scrollTop },
      viewport: v ? { sh: v.scrollHeight, ch: v.clientHeight } : null,
      first: box.querySelector('.xterm-rows > div')?.textContent?.trimEnd() ?? null,
      wantFirst: b.getLine(b.viewportY)?.translateToString(true) ?? null,
      sliderTop: box.querySelector('.scrollbar.vertical > .slider')?.getBoundingClientRect().top ?? null,
    }
  }, uid)

async function openView(dev, state, run) {
  const ctx = await browser.newContext({ ...DEVICES[dev].ctx, storageState: state, locale: 'ko-KR' })
  CTXS.push(ctx)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => result.errors.push(`${dev}: ${e.message}`))
  await page.goto(`${WEB_URL}/b/${run.hash}?cam=${DEVICES[dev].cam}`)
  await page.waitForSelector(`${item(run.id)} ${termSel(run.uid)} .xterm`, { timeout: 20000, state: 'attached' })
  const prompt = await waitFor(
    () => page.evaluate((u) => { const b = window.__term.handleOf(u).term.buffer.active; for (let i = 0; i < b.length; i++) if (/f3\$/.test(b.getLine(i)?.translateToString(true) ?? '')) return true; return false }, run.uid),
    10000,
  )
  if (!prompt) throw new Error('셸 프롬프트가 안 보임')
  await sleep(600)
  const cdp = await ctx.newCDPSession(page)
  const view = { dev, page, cdp, run, L: { latest: null, all: new Map(), win: null } }
  cdp.on('LayerTree.layerTreeDidChange', ({ layers }) => {
    if (!layers) return
    view.L.latest = layers
    for (const l of layers) {
      view.L.all.set(l.layerId, l)
      view.L.win?.set(l.layerId, l)
    }
  })
  return view
}
// 고름 테두리가 있고 없고에 따라 레이어 짜임이 달라짐 -> 모든 창에서 카드를 고른 채로 잰다
const ringOn = (v) =>
  v.page.evaluate((sel) => [...document.querySelector(sel).children].some((c) => c.style.pointerEvents === 'none' && c.style.borderStyle === 'solid' && c.style.borderColor !== 'transparent'), item(v.run.id))
async function selectCard(v) {
  await v.page.bringToFront()
  if (await ringOn(v)) return
  const h = await v.page.locator(`${item(v.run.id)} [data-card-head]`).first().boundingBox()
  if (v.dev === 'phone') await v.page.touchscreen.tap(h.x + h.width * 0.35, h.y + h.height / 2)
  else await v.page.mouse.click(h.x + h.width * 0.35, h.y + h.height / 2)
  await sleep(500)
}
// 모든 칸을 같은 상태에서 잰다: 터미널 포커스 없음(입력창 레이어가 안 생김) + 스크롤 막대 숨음
async function calm(v) {
  if (v.dev === 'pc') await v.page.mouse.move(4, 4)
  await v.page.evaluate((u) => {
    document.activeElement?.blur()
    document.querySelector(`[data-term-uid="${u}"] .xterm-scrollable-element`)?.dispatchEvent(new MouseEvent('mouseleave'))
  }, v.run.uid)
  await sleep(1900)
}
async function fillScrollback(v) {
  await v.page.evaluate((u) => window.__term.handleOf(u).term.input('seq 1 300\r'), v.run.uid)
  const ok = await waitFor(async () => (await termInfo(v.page, v.run.uid)).baseY > 200, 8000)
  if (!ok) throw new Error('스크롤백이 안 생김')
  await sleep(1200) // 스크롤 막대 사라짐(fade)까지
}

// ---- 레이어 ----
const DESCRIBE = `function () {
  const el = this.nodeType === 1 ? this : this.nodeType === 9 ? this.documentElement : this.parentElement
  if (!el) return { label: '(?)', chain: '', where: 'other' }
  const label = (e) => {
    const cls = (typeof e.className === 'string' ? e.className : '').split(/\\s+/).filter((c) => c && !/^(css-|Mui)/.test(c))
    const data = [...e.attributes].map((a) => a.name).filter((n) => n.startsWith('data-')).slice(0, 2)
    return (this && this.nodeType === 9 ? '#document ' : '') + e.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : '') + (data.length ? '[' + data.join(',') + ']' : '') + (e.id ? '#' + e.id : '')
  }
  const it = el.closest('[data-board-item]')
  const where = el.closest('[data-term-uid]') ? 'term' : it && it.querySelector('[data-term-uid]') ? 'card' : el.hasAttribute('data-board-world') ? 'world' : el.id === '__probe' ? 'probe' : 'other'
  const chain = []
  for (let e = el, i = 0; e && i < 3; e = e.parentElement, i++) chain.push(label(e))
  const cs = getComputedStyle(el)
  const st = {}
  if (cs.transform !== 'none') st.transform = cs.transform
  if (cs.contain !== 'none') st.contain = cs.contain
  if (cs.willChange !== 'auto') st.willChange = cs.willChange
  if (cs.overflow !== 'visible') st.overflow = cs.overflow
  if (cs.opacity !== '1') st.opacity = cs.opacity
  const sc = el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth ? [el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight].join('/') : ''
  return { label: label(el), chain: chain.join(' < '), where, style: st, scroll: sc }
}`
async function describe(v, backendNodeId, cache) {
  if (!backendNodeId) return { label: '(노드 없음)', chain: '', where: 'nonode', style: {} }
  if (cache.has(backendNodeId)) return cache.get(backendNodeId)
  let d
  try {
    const { object } = await v.cdp.send('DOM.resolveNode', { backendNodeId })
    const { result: r } = await v.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: DESCRIBE, returnByValue: true })
    d = r.value ?? { label: '(?)', where: 'other', style: {} }
    await v.cdp.send('Runtime.releaseObject', { objectId: object.objectId }).catch(() => {})
  } catch {
    d = { label: '(사라진 노드)', chain: '', where: 'gone', style: {} }
  }
  cache.set(backendNodeId, d)
  return d
}
// 새 레이어 나무를 받는다: 레이어가 되는 1px짜리를 넣었다 빼서 레이어 나무를 두 번 바꾼다(같은 나무면 알림이 안 옴)
async function freshTree(v) {
  v.L.latest = null
  await v.cdp.send('LayerTree.enable')
  await v.page.evaluate(
    () =>
      new Promise((done) => {
        const d = document.createElement('div')
        d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;will-change:transform;z-index:99999'
        document.body.appendChild(d)
        const next = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn))
        next(() => (d.remove(), next(done)))
      }),
  )
  if (!(await waitFor(() => v.L.latest, 4000, 30))) throw new Error('LayerTree 알림이 안 옴')
  await sleep(150)
  return v.L.latest
}
// 이 레이어의 그리기 명령: 터미널 바탕색(#10161E)이 칠해지는지, 글자 묶음이 몇 개인지
const TERM_BG = /#FF10161E/i
async function painted(v, layerId, image) {
  let snapshotId
  try {
    ;({ snapshotId } = await v.cdp.send('LayerTree.makeSnapshot', { layerId }))
    const { commandLog } = await v.cdp.send('LayerTree.snapshotCommandLog', { snapshotId })
    const text = commandLog.filter((c) => c.method === 'drawTextBlob' || c.method === 'drawText').length
    const out = { cmds: commandLog.length, text, termBg: commandLog.some((c) => TERM_BG.test(JSON.stringify(c.params ?? {}))) }
    if (image) {
      const { dataURL } = await v.cdp.send('LayerTree.replaySnapshot', { snapshotId })
      writeFileSync(join(DIR, image), Buffer.from(dataURL.split(',')[1], 'base64'))
    }
    return out
  } catch (e) {
    return { error: String(e.message).slice(0, 80) }
  } finally {
    if (snapshotId) await v.cdp.send('LayerTree.releaseSnapshot', { snapshotId }).catch(() => {})
  }
}
async function snapshot(v, layers, paint = '') {
  const cache = new Map()
  const out = []
  for (const l of layers) {
    const d = await describe(v, l.backendNodeId, cache)
    let reasons = []
    try {
      const r = await v.cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })
      reasons = r.compositingReasonIds?.length ? r.compositingReasonIds : (r.compositingReasons ?? [])
    } catch {
      reasons = ['(조회 전에 사라짐)']
    }
    const row = { layerId: l.layerId, ...d, reasons, w: l.width, h: l.height, draws: l.drawsContent }
    if (paint && l.drawsContent) row.paint = await painted(v, l.layerId, paint === '-' ? '' : `${paint}-L${l.layerId}.png`)
    out.push(row)
  }
  return out
}
// 같은 모양(요소 + 이유 + 크기)을 묶어 짧게
function group(list) {
  const m = new Map()
  for (const l of list) {
    const key = `${l.chain || l.label} | ${l.reasons.join(',')} | ${l.w}x${l.h} | draws=${l.draws ? 1 : 0}${l.scroll ? ' | scroll ' + l.scroll : ''}${Object.keys(l.style ?? {}).length ? ' | ' + JSON.stringify(l.style) : ''}`
    m.set(key, (m.get(key) ?? 0) + 1)
  }
  return [...m].map(([k, n]) => (n > 1 ? `${n}x ` : '') + k)
}
// 터미널 화면(바탕색 + 글자)을 실제로 그리는 레이어
const holdsTerm = (l) => l.paint?.termBg && l.paint.text > 5 && !l.chain.includes('data-desk-tools') // 미니맵도 터미널 색을 칠함 -> 뺌
const holders = (list) =>
  list.filter(holdsTerm).map((l) => `L${l.layerId} ${l.chain || l.label} ${l.w}x${l.h} [${l.reasons.join(',')}] 명령 ${l.paint.cmds}·글자 ${l.paint.text}`)
const count = (list) => ({
  total: list.length,
  term: list.filter((l) => l.where === 'term').length,
  termDraws: list.filter((l) => l.where === 'term' && l.draws).length,
  card: list.filter((l) => l.where === 'card').length,
  nonode: list.filter((l) => l.where === 'nonode').length,
})

// ---- 배율 움직이기: 폰 = 두 손가락 핀치(CDP touch), PC = Ctrl+휠 ----
async function driver(v) {
  const b = await v.page.locator(termSel(v.run.uid)).boundingBox()
  const vp = v.page.viewportSize()
  const c = { x: Math.round(Math.min(vp.width - 120, Math.max(120, b.x + b.width / 2))), y: Math.round(Math.min(vp.height - 120, Math.max(120, b.y + b.height / 2))) }
  const phase = (i) => {
    const k = i % (2 * HALF)
    return (k <= HALF ? k : 2 * HALF - k) / HALF
  }
  if (v.dev === 'phone') {
    const pts = (i) => {
      const d = 100 * ZOOM_RATIO ** phase(i)
      return [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }]
    }
    return {
      begin: () => v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) }),
      step: (i) => v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(i) }),
      end: () => v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    }
  }
  const dy = Math.log(ZOOM_RATIO) / HALF / 0.01 // 터치패드 핀치 크기의 Ctrl+휠: 1px = log 0.01
  return {
    begin: () => v.page.mouse.move(c.x, c.y),
    step: (i) => v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: (i - 1) % (2 * HALF) < HALF ? -dy : dy, modifiers: 2 }),
    end: async () => {},
  }
}
const watchStart = (v) =>
  v.page.evaluate(() => {
    const m = (window.__mv = { n: 0, inline: 0, computed: 0, smin: 1e9, smax: 0, on: true })
    const f = () => {
      const w = document.querySelector('[data-board-world]')
      const cs = getComputedStyle(w)
      const s = new DOMMatrixReadOnly(cs.transform).a
      m.n++
      if (w.hasAttribute('data-board-moving')) m.inline++ // 필드 이름은 옛 것(inline) 그대로 = data-board-moving 프레임 수(12-07 2차: will-change는 늘 걸려 있어 판정에 못 씀)
      if (cs.willChange === 'transform') m.computed++
      m.smin = Math.min(m.smin, s)
      m.smax = Math.max(m.smax, s)
      if (m.on) requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  })
const watchStop = (v) => v.page.evaluate(() => ((window.__mv.on = false), { ...window.__mv, on: undefined }))
// 계속 배율을 바꾸면서 fn 실행, 끝나면 왕복을 마저 돌려 처음 카메라로
async function whileZooming(v, fn) {
  const drv = await driver(v)
  let stop = false, i = 0
  await drv.begin()
  const loop = (async () => {
    while (!stop || i % (2 * HALF)) {
      await drv.step(++i)
      await sleep(16)
    }
    await drv.end()
  })()
  try {
    await sleep(500)
    return await fn()
  } finally {
    stop = true
    await loop
  }
}
async function zoomCycles(v, cycles) {
  const drv = await driver(v)
  await drv.begin()
  for (let i = 1; i <= cycles * 2 * HALF; i++) {
    await drv.step(i)
    await sleep(16)
  }
  await drv.end()
}

// ---- 래스터 추적 ----
async function traceZoom(v, holderIds, move, extra = [], late = async () => {}) {
  await freshTree(v)

  const seen = (v.L.win = new Map(v.L.latest.map((l) => [l.layerId, l])))
  await browser.startTracing(v.page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', ...extra] })
  await move()
  await sleep(600) // 멈춘 뒤 다시 래스터까지 포함
  const buf = await browser.stopTracing()
  v.L.win = null
  await late()
  const events = JSON.parse(buf.toString()).traceEvents
  const open = new Map(), tasks = []
  let frames = 0
  for (const e of events) {
    if (e.name === 'DrawFrame') frames++
    if (e.name !== 'RasterTask') continue
    const key = e.pid + ':' + e.tid
    if (e.ph === 'X') tasks.push({ layerId: String(e.args?.tileData?.layerId), dur: e.dur ?? 0 })
    else if (e.ph === 'B') open.set(key, { layerId: String(e.args?.tileData?.layerId), ts: e.ts })
    else if (e.ph === 'E' && open.has(key)) {
      const s = open.get(key)
      open.delete(key)
      tasks.push({ layerId: s.layerId, dur: e.ts - s.ts })
    }
  }
  const cache = new Map(), byWhere = {}, byEl = new Map()
  for (const t of tasks) {
    const l = seen.get(t.layerId) ?? v.L.all.get(t.layerId)
    const d = l ? await describe(v, l.backendNodeId, cache) : { label: '(모르는 레이어)', where: 'unknown' }
    const w = (byWhere[d.where] ??= { n: 0, ms: 0 })
    w.n++
    w.ms += t.dur / 1000
    const k = `L${t.layerId} ${d.where}: ${d.chain || d.label} ${l ? l.width + 'x' + l.height : ''}`
    const o = byEl.get(k) ?? { n: 0, ms: 0 }
    o.n++
    o.ms += t.dur / 1000
    byEl.set(k, o)
  }
  for (const w of Object.values(byWhere)) w.ms = +w.ms.toFixed(1)
  const held = tasks.filter((t) => holderIds.has(t.layerId))
  const inval = new Map() // 무효화 추적(extra 분류를 켰을 때만): 이름 + 노드 + 이유
  const nodes = new Map() // 배치(layout)가 무효화된 요소(backendNodeId) -> 횟수
  for (const e of events) {
    if (e.name === 'LayoutInvalidationTracking' && e.args?.data?.nodeId) nodes.set(e.args.data.nodeId, (nodes.get(e.args.data.nodeId) ?? 0) + 1)
    if (!/Invalidat/.test(e.name)) continue
    const d = e.args?.data ?? {}
    const k = `${e.name} ${d.nodeName ?? ''} ${d.reason ?? d.invalidatedSelectorId ?? ''}`.trim()
    inval.set(k, (inval.get(k) ?? 0) + 1)
  }
  const changed = new Map() // 위 요소를 자리(터미널 안·카드 틀·그 밖) + 사슬로 묶음
  for (const [id, n] of nodes) {
    const d = await describe(v, id, cache)
    const k = `${d.where}: ${d.chain || d.label}`
    changed.set(k, (changed.get(k) ?? 0) + n)
  }
  return {
    changed: [...changed].sort((a, b) => b[1] - a[1]),
    inval: [...inval].sort((a, b) => b[1] - a[1]),
    frames,
    holder: { layers: [...holderIds].join(','), n: holderIds.size ? held.length : null, ms: +(held.reduce((a, t) => a + t.dur, 0) / 1000).toFixed(1) }, // n = null: 레이어를 못 찾음
    tasks: tasks.length,
    ms: +(tasks.reduce((a, t) => a + t.dur, 0) / 1000).toFixed(1),
    byWhere,
    byEl: [...byEl].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, o]) => `${k} ${o.n}개 ${o.ms.toFixed(1)}ms`),
  }
}

const holderNow = async (v, tree) => (await snapshot(v, tree ?? (await freshTree(v)), '-')).filter(holdsTerm).map((l) => l.layerId)
// 계속 배율을 바꾸는 동안만 2.4초 추적(시작·멈춤의 레이어 바뀜은 안 섞임). 값은 프레임당으로 본다
const traceMoving = (v) =>
  whileZooming(v, async () => {
    const ids = new Set(await holderNow(v))
    return traceZoom(v, ids, () => sleep(2400), [], async () => (await holderNow(v)).forEach((id) => ids.add(id)))
  })
const per = (n, frames) => (n === null || !frames ? '?' : (n / frames).toFixed(1))

// ---- 한 칸 재기 ----
async function measure(v, role, variant) {
  const { page } = v
  await page.bringToFront()
  const style = VARIANTS[variant] ? await page.addStyleTag({ content: VARIANTS[variant] }) : null
  await calm(v)
  const row = { dev: v.dev, role, variant }
  try {
    row.ring = await ringOn(v)
    row.bar = await page.evaluate((u) => (document.querySelector(`[data-term-uid="${u}"] .scrollbar.vertical`)?.classList.contains('visible') ? '보임' : '숨음'), v.run.uid)
    row.focus = await page.evaluate(() => document.activeElement?.classList.contains('xterm-helper-textarea') ?? false)
    row.cam = await camOf(page)
    const img = (state) => (variant === 'V0' ? `${v.dev}-${role}-${state}` : '-')
    const rest = await snapshot(v, await freshTree(v), img('rest'))
    row.rest = { ...count(rest), list: group(rest.filter((l) => l.where === 'term' || l.where === 'card')), holders: holders(rest) }
    if (variant === 'V0') row.rest.otherList = group(rest.filter((l) => l.where !== 'term' && l.where !== 'card'))

    await watchStart(v)
    const move = await whileZooming(v, async () => {
      await freshTree(v)
      v.L.win = new Map()
      await sleep(900)
      const now = await snapshot(v, v.L.latest, img('move'))
      const seen = await snapshot(v, [...v.L.win.values()]) // 움직이는 동안 한 번이라도 있었던 레이어
      v.L.win = null
      return { now, seen }
    })
    row.watch = await watchStop(v)
    row.move = { ...count(move.now), list: group(move.now.filter((l) => l.where === 'term' || l.where === 'card')), holders: holders(move.now) }
    if (variant === 'V0') row.move.otherList = group(move.now.filter((l) => l.where !== 'term' && l.where !== 'card'))
    row.moveSeen = count(move.seen)
    await sleep(900)
    row.camAfter = await camOf(page)
    if (TRACE) row.trace = await traceMoving(v)
    await sleep(900)
  } finally {
    await style?.evaluate((el) => el.remove())
  }
  result.rows.push(row)
  const r = row.rest, m = row.move
  log(
    `[${v.dev}/${role}/${variant}] (고름 ${row.ring ? 'O' : 'X'} · 막대 ${row.bar} · 포커스 ${row.focus ? 'O' : 'X'}) 가만: 터미널 안 ${r.term}(그리는 것 ${r.termDraws})·틀 ${r.card}·전체 ${r.total} | 움직임: 터미널 안 ${m.term}(그리는 것 ${m.termDraws})·틀 ${m.card}·전체 ${m.total}·본 것 ${row.moveSeen.term}` +
      ` | world data-board-moving 프레임 ${row.watch.inline}/${row.watch.n} · will-change 계산값 transform ${row.watch.computed}/${row.watch.n}, 배율 ${row.watch.smin.toFixed(2)}~${row.watch.smax.toFixed(2)}` +
      (row.trace ? ` | 래스터 프레임당 ${per(row.trace.tasks, row.trace.frames)}개(터미널 안 ${per(row.trace.byWhere.term?.n ?? 0, row.trace.frames)}) 프레임 ${row.trace.frames}` : ''),
  )
  log(`    터미널 화면을 그리는 레이어(움직임): ${row.move.holders.join(' ; ') || '못 찾음'}` + (row.trace ? ` | 그 레이어(L${row.trace.holder.layers}) 래스터 프레임당 ${per(row.trace.holder.n, row.trace.frames)}개` : ''))
}

// ---- 원인 가르기: 앱의 줌 / world의 transform만 직접 바꿈(앱 코드 없이) / 이동만 ----
const pureMove = (v, { wc, pan, zones, ring, origin }) =>
  v.page.evaluate(
    ([wc, pan, zones, ring, origin, ratio, half, steps, cx, cy]) =>
      new Promise((done) => {
        const w = document.querySelector('[data-board-world]')
        const base = w.style.transform
        const wc0 = w.style.willChange // 앱이 배율에 따라 정한 값(''로 지우면 React가 다시 안 써 줌)
        const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
        w.style.willChange = wc ? 'transform' : 'auto'
        // 앱이 배율마다 바꾸는 것을 흉내: 크기 조절 띠의 크기(origin이면 왼쪽·위 자리도) / 고름 테두리의 두께(모두 1/배율)
        const zs = zones || origin ? [...w.querySelectorAll(':scope > [data-board-resize]')].map((el) => [el, el.style.cssText, parseFloat(el.style.width), parseFloat(el.style.height), parseFloat(el.style.left), parseFloat(el.style.top)]) : []
        const rs = ring ? [...w.querySelectorAll('[data-board-item] > div')].filter((el) => el.style.pointerEvents === 'none' && el.style.borderStyle === 'solid').map((el) => [el, el.style.cssText, parseFloat(el.style.borderWidth)]) : []
        let i = 0
        const f = () => {
          const k = ++i % (2 * half), ph = (k <= half ? k : 2 * half - k) / half
          const r = pan ? 1 : ratio ** ph
          w.style.transform = `translate(${cx - (cx - m.e) * r + (pan ? 60 * ph : 0)}px, ${cy - (cy - m.f) * r}px) scale(${m.a * r})`
          for (const [el, , zw, zh, zx, zy] of zs) {
            if (zones) (el.style.width = `${zw / r}px`), (el.style.height = `${zh / r}px`)
            // 띠 두께 z = 16/배율(RESIZE_ZONE 근처)만큼 바깥으로: 왼쪽·위 끝 자리가 바뀜
            if (origin) (el.style.left = `${zx + (16 / m.a) * (1 - 1 / r)}px`), (el.style.top = `${zy + (16 / m.a) * (1 - 1 / r)}px`)
          }
          for (const [el, , bw] of rs) (el.style.borderWidth = `${bw / r}px`), (el.style.inset = `${-bw / r}px`)
          if (i < steps) requestAnimationFrame(f)
          else {
            w.style.transform = base
            w.style.willChange = wc0
            for (const [el, css] of [...zs, ...rs]) el.style.cssText = css
            done()
          }
        }
        requestAnimationFrame(f)
      }),
    [wc, pan, zones, ring, origin, ZOOM_RATIO, HALF, TRACE_CYCLES * 2 * HALF, v.page.viewportSize().width / 2, v.page.viewportSize().height * 0.43],
  )
async function causeProbe(v, variant) {
  await v.page.bringToFront()
  const style = VARIANTS[variant] ? await v.page.addStyleTag({ content: VARIANTS[variant] }) : null
  await calm(v)
  const out = []
  try {
    for (const [name, opt] of [['앱 줌', null], ['transform만 줌(will-change 켬)', { wc: true }], ['transform만 줌(will-change 끔)', { wc: false }], ['transform만 이동(will-change 켬)', { wc: true, pan: true }], ['transform 줌 + 크기 조절 띠 크기 바꿈', { wc: true, zones: true }], ['transform 줌 + 고름 테두리 두께 바꿈', { wc: true, ring: true }], ['transform 줌 + 크기 조절 띠 왼쪽·위 자리 바꿈', { wc: true, origin: true }]]) {
      // 움직이는 상태의 레이어 id를 먼저 알아냄(흉내 줌은 will-change를 건 채, 앱 줌은 앱이 정한 값 그대로)
      const wc0 = await v.page.evaluate(() => document.querySelector('[data-board-world]').style.willChange)
      if (opt?.wc) await v.page.evaluate(() => (document.querySelector('[data-board-world]').style.willChange = 'transform'))
      await sleep(400)
      const ids = new Set(await holderNow(v))
      const t = await traceZoom(v, ids, opt ? () => pureMove(v, opt) : () => zoomCycles(v, TRACE_CYCLES), ['disabled-by-default-devtools.timeline.invalidationTracking'])
      if (opt) await v.page.evaluate((x) => (document.querySelector('[data-board-world]').style.willChange = x), wc0)
      await sleep(700)
      out.push({ name, holder: t.holder, tasks: t.tasks, ms: t.ms, frames: t.frames, byEl: t.byEl, inval: t.inval.slice(0, 25), changed: t.changed })
      log(`    [${v.dev}/${variant}] ${name}: 터미널 화면 레이어 L${t.holder.layers} 래스터 ${t.holder.n}개 ${t.holder.ms}ms / 전체 ${t.tasks}개 ${t.ms}ms, 프레임 ${t.frames}`)
    }
  } finally {
    await style?.evaluate((el) => el.remove())
  }
  ;(result.cause ??= []).push({ dev: v.dev, variant, runs: out })
  writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
}

// ---- 스크롤이 되는지 ----
async function swipe(v, from, to) {
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 5 }] })
  for (let i = 1; i <= 12; i++) {
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12, id: 5 }] })
    await sleep(20)
  }
  await sleep(250) // 멈췄다 떼서 관성 없음
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(500)
}
async function scrollCheck(v, role, variant) {
  const { page, run } = v
  await page.bringToFront()
  const style = VARIANTS[variant] ? await page.addStyleTag({ content: VARIANTS[variant] }) : null
  const out = { dev: v.dev, role, variant }
  const reset = () =>
    page.evaluate((u) => {
      window.__term.handleOf(u).term.scrollToBottom()
      const b = document.querySelector(`[data-term-uid="${u}"]`)
      b.scrollLeft = 0
      b.scrollTop = 0
    }, run.uid)
  try {
    await reset()
    await sleep(500)
    const cam0 = await camOf(page)
    const b = await page.locator(termSel(run.uid)).boundingBox()
    const mid = { x: b.x + b.width * 0.4, y: b.y + b.height * 0.4 }
    const before = await termInfo(page, run.uid)
    if (v.dev === 'phone') {
      await swipe(v, mid, { x: mid.x, y: mid.y + 70 })
    } else {
      await page.mouse.move(mid.x, mid.y)
      await page.mouse.wheel(0, -400)
      await sleep(600)
    }
    const up = await termInfo(page, run.uid)
    out.vertical = `viewportY ${before.viewportY} -> ${up.viewportY}, 상자 scrollTop ${before.box.st} -> ${up.box.st}`
    out.verticalOk = up.viewportY < before.viewportY || up.box.st !== before.box.st
    out.rowsMatch = up.first === up.wantFirst // 화면 DOM의 첫 줄 = 버퍼의 보이는 첫 줄
    out.sliderMoved = before.sliderTop !== null && up.sliderTop !== null && Math.abs(up.sliderTop - before.sliderTop) > 0.5
    if (v.dev === 'pc') {
      // 스크롤 막대 손잡이 끌기
      await reset()
      await sleep(300)
      await page.mouse.move(mid.x, mid.y)
      await page.mouse.wheel(0, -100)
      await sleep(300)
      await page.evaluate((u) => {
        const b = document.querySelector(`[data-term-uid="${u}"]`)
        b.scrollLeft = b.scrollWidth
        b.scrollTop = b.scrollHeight
      }, run.uid)
      await sleep(200)
      const s = await page.locator(`${termSel(run.uid)} .scrollbar.vertical > .slider`).boundingBox()
      const a = await termInfo(page, run.uid)
      const seen = s && (await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className ?? '', [s.x + s.width / 2, s.y + s.height / 2]))
      if (seen === 'slider') {
        await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2)
        await page.mouse.down()
        await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2 - 40, { steps: 8 })
        await page.mouse.up()
        await sleep(300)
      }
      const z = await termInfo(page, run.uid)
      out.sliderDrag = `viewportY ${a.viewportY} -> ${z.viewportY} (손잡이 자리의 요소: ${seen || '없음'})`
      out.sliderDragOk = z.viewportY < a.viewportY
    }
    if (role === 'over') {
      await reset()
      await sleep(500)
      const h0 = await termInfo(page, run.uid)
      if (v.dev === 'phone') await swipe(v, { x: b.x + b.width * 0.7, y: mid.y }, { x: b.x + b.width * 0.2, y: mid.y })
      else {
        await page.mouse.move(mid.x, mid.y)
        await page.mouse.wheel(200, 0)
        await sleep(600)
      }
      const h1 = await termInfo(page, run.uid)
      out.horizontal = `상자 scrollLeft ${h0.box.sl} -> ${h1.box.sl} (넘침 ${h0.box.sw - h0.box.cw}px)`
      out.horizontalOk = h1.box.sl > h0.box.sl
    }
    const cam1 = await camOf(page)
    out.camMoved = JSON.stringify(cam0) !== JSON.stringify(cam1) ? `${JSON.stringify(cam0)} -> ${JSON.stringify(cam1)}` : ''
    await reset()
    await sleep(900)
  } finally {
    await style?.evaluate((el) => el.remove())
  }
  result.scroll.push(out)
  log(
    `  스크롤 [${v.dev}/${role}/${variant}] 세로 ${out.verticalOk ? 'OK' : '안 됨'} (${out.vertical}) 화면 줄 일치 ${out.rowsMatch} 손잡이 이동 ${out.sliderMoved}` +
      (out.sliderDrag ? ` | 손잡이 끌기 ${out.sliderDragOk ? 'OK' : '안 됨'} (${out.sliderDrag})` : '') +
      (out.horizontal ? ` | 가로 ${out.horizontalOk ? 'OK' : '안 됨'} (${out.horizontal})` : '') +
      (out.camMoved ? ` | 카메라 바뀜 ${out.camMoved}` : ''),
  )
}

// (추가) 배율 바꾸는 동안 장식 크기는 시작 배율로 묶이고, 멈춘 뒤(250ms 넘어) 새 배율에 맞는가. 화면 px 약속 값 = 고름 테두리 2, 꼭짓점 zone 32(=2*16)
async function settleCheck(v, role) {
  await v.page.bringToFront()
  await calm(v)
  const read = () =>
    v.page.evaluate((id) => {
      const s = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform).a
      const ring = [...document.querySelector(`[data-board-item="${id}"]`).children].find((c) => c.style.pointerEvents === 'none' && c.style.borderStyle === 'solid')
      const zone = document.querySelector(`[data-board-resize="${id}"][data-board-zone][data-board-corner="nw"]`)
      const w = parseFloat(ring.style.borderWidth)
      return { s: +s.toFixed(4), ringCss: +w.toFixed(3), ringScreen: +(w * s).toFixed(2), zoneCss: zone ? +parseFloat(zone.style.width).toFixed(2) : null, zoneScreen: zone ? +zone.getBoundingClientRect().width.toFixed(2) : null, moving: document.querySelector('[data-board-world]').hasAttribute('data-board-moving'), willChange: getComputedStyle(document.querySelector('[data-board-world]')).willChange }
    }, v.run.id)
  const before = await read()
  const drv = await driver(v)
  await drv.begin()
  for (let i = 1; i <= HALF; i++) {
    await drv.step(i)
    await sleep(16)
  }
  const moving = await read()
  await drv.end()
  await sleep(900)
  const after = await read()
  const near = (a, b) => a !== null && Math.abs(a - b) <= 0.5
  const scaled = Math.abs(after.s / before.s - 1) > 0.5
  const wcOk = (x) => x.willChange === (v.dev === 'phone' && x.s < 0.75 ? 'auto' : 'transform') // 12-08: will-change는 배율로만(Board.tsx LAYER_MIN_S)
  const held = scaled && moving.moving && wcOk(before) && wcOk(moving) && near(moving.ringCss, before.ringCss) && near(moving.zoneCss, before.zoneCss) // 12-07: 움직이는 중 = data-board-moving
  const fit = scaled && !after.moving && wcOk(after) && near(after.ringScreen, 2) && near(after.zoneScreen, 32) // 멈춘 뒤: data-board-moving 없음
  ;(result.settle ??= []).push({ dev: v.dev, role, held, fit, before, moving, after })
  log(`(추가) [${v.dev}/${role}] 움직이는 동안 묶임 ${held ? 'PASS' : 'FAIL'} · 멈춘 뒤 맞춤 ${fit ? 'PASS' : 'FAIL'} | 전 ${JSON.stringify(before)} | 움직임 ${JSON.stringify(moving)} | 뒤 ${JSON.stringify(after)}`)
}

// 대조: 넘치는 보통 div(overflow:auto, 배경 없음)를 이 창이 합성 레이어로 만드는가
async function probe(v) {
  await v.page.evaluate(() => {
    const d = document.createElement('div')
    d.id = '__probe'
    d.style.cssText = 'position:fixed;left:0;top:0;width:60px;height:60px;overflow:auto;z-index:99999'
    d.innerHTML = '<div style="height:300px">probe<br>probe</div>'
    document.body.appendChild(d)
  })
  await sleep(300)
  const snap = await snapshot(v, await freshTree(v))
  await v.page.evaluate(() => document.getElementById('__probe').remove())
  await sleep(200)
  return snap.filter((l) => l.where === 'probe' || l.chain.includes('#__probe')).map((l) => l.reasons.join(',') || '(이유 없음)')
}

const hard = setTimeout(async () => {
  log('시간 초과(40분) — 중단하고 정리')
  await env?.stop().catch(() => {})
  process.exit(2)
}, 40 * 60_000)
hard.unref()

let failed = false
try {
  env = await startEnv(log)
  const A = await env.makeUser('f3chk-a')
  inst = await env.startWorker(A)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  const flags = (process.env.FLAGS ?? '').split(' ').filter(Boolean)
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? exe, headless: true, args: ['--no-sandbox', ...flags] })
  const bs = await browser.newBrowserCDPSession()
  const sys = await bs.send('SystemInfo.getInfo').catch(() => null)
  result.gpu = sys ? { gpu_compositing: sys.gpu.featureStatus?.gpu_compositing, rasterization: sys.gpu.featureStatus?.rasterization } : {}
  log(`chrome ${browser.version()} ${JSON.stringify(result.gpu)} flags=${flags.join(' ') || '(없음)'}`)

  const wctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const warm = await wctx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await loginUI(warm, 'f3chk-a')
  const state = await wctx.storageState()
  await wctx.close()
  const rctx = await browser.newContext({ viewport: { width: 800, height: 600 }, storageState: state })
  runner = await rctx.newPage()
  await runner.goto(WEB_URL + '/')
  await runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)

  for (const dev of devKeys) {
    log(`\n=== ${dev} ${JSON.stringify(DEVICES[dev].ctx)} cam=${DEVICES[dev].cam} ===`)
    const views = {}
    const main = await newShell(A, `layers-${dev}`, { w: 720, h: 448 })
    const owner = await openView(dev, state, main)
    if ((await termInfo(owner.page, main.uid)).owner !== '1') {
      const take = `${item(main.id)} [data-act="take-size"]`
      await owner.page.waitForSelector(take, { state: 'attached', timeout: 8000 })
      await owner.page.evaluate((s) => document.querySelector(s).click(), take)
    }
    if (!(await waitFor(async () => (await termInfo(owner.page, main.uid)).owner === '1', 6000))) throw new Error('크기 주인이 안 됨')
    await sleep(700)
    views.owner = owner

    result.probe[dev] = await probe(owner)
    log(`대조(넘치는 보통 div): ${result.probe[dev].length ? '합성 레이어 생김 ' + result.probe[dev].join(' / ') : '합성 레이어 없음'}`)
    // 스크롤백이 없을 때의 값(참고)
    const empty = await snapshot(owner, await freshTree(owner))
    result.scenes[`${dev}.noScrollback`] = { ...count(empty), list: group(empty.filter((l) => l.where === 'term' || l.where === 'card')) }
    log(`스크롤백 없을 때(주인, 가만): 터미널 안 ${count(empty).term}·틀 ${count(empty).card}`)
    await fillScrollback(owner)

    if (roleKeys.includes('viewer')) views.viewer = await openView(dev, state, main)
    if (roleKeys.includes('over')) {
      // 주인의 칸 수가 상자보다 큰 상태 흉내: 셋째 창(비주인)의 xterm만 크게. 상자 크기가 안 바뀌면 TermView는 다시 안 맞춤
      views.over = await openView(dev, state, main)
      await views.over.page.evaluate((u) => window.__term.handleOf(u).term.resize(130, 40), main.uid)
      await sleep(800)
    }
    for (const role of roleKeys) await selectCard(views[role])
    for (const role of roleKeys) {
      const v = views[role]
      const i = await termInfo(v.page, v.run.uid)
      result.scenes[`${dev}.${role}`] = i
      if ((role === 'owner') !== (i.owner === '1')) throw new Error(`${role}: 주인 상태가 기대와 다름(owner=${i.owner})`)
      if (role === 'over' && !(i.box.sw > i.box.cw && i.box.sh > i.box.ch)) throw new Error('over: 상자가 안 넘침')
      log(`\n-- ${ROLES[role]}: ${i.cols}x${i.rows} owner=${i.owner} 상자 scroll/client ${i.box.sw}/${i.box.cw} x ${i.box.sh}/${i.box.ch}, .xterm-viewport scrollH/clientH ${i.viewport?.sh}/${i.viewport?.ch}`)
      for (const variant of varKeys) {
        await measure(v, role, variant)
        if (SCROLL) await scrollCheck(v, role, variant)
        writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
      }
      if (process.env.SETTLE === '1') await settleCheck(v, role)
    }
    if (CAUSE && views.owner) {
      log('\n-- 원인 가르기(주인)')
      for (const variant of ['V0', 'V1']) await causeProbe(views.owner, variant)
    }
    for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  }
} catch (e) {
  failed = true
  log('실패: ' + (e?.stack ?? String(e)))
} finally {
  for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  await browser?.close().catch(() => {})
  await env?.stop().catch((e) => log('정리 실패: ' + e.message))
}

// ---- 요약 ----
log('\n== 터미널 안([data-term-uid] 안) 합성 레이어 수: 가만 / 움직임 ==')
log(['창', '역할', ...varKeys].join(' | '))
for (const dev of devKeys)
  for (const role of roleKeys) {
    const cells = varKeys.map((v) => {
      const r = result.rows.find((x) => x.dev === dev && x.role === role && x.variant === v)
      return r ? `${r.rest.term} / ${r.move.term}` : '-'
    })
    log([dev, ROLES[role], ...cells].join(' | '))
  }
if (TRACE) {
  log('\n== 배율을 바꾸는 중 프레임당 래스터 작업 수: 전체(그중 터미널 안) ==')
  log(['창', '역할', ...varKeys].join(' | '))
  for (const dev of devKeys)
    for (const role of roleKeys) {
      const cells = varKeys.map((v) => {
        const t = result.rows.find((x) => x.dev === dev && x.role === role && x.variant === v)?.trace
        return t ? `${per(t.tasks, t.frames)}(${per(t.byWhere.term?.n ?? 0, t.frames)})` : '-'
      })
      log([dev, ROLES[role], ...cells].join(' | '))
    }
}
writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
if (result.errors.length) log('페이지 오류: ' + result.errors.slice(0, 5).join(' / '))
if (env?.leftPids?.length) log('남은 프로세스: ' + env.leftPids.join(','))
if (TRACE) {
  log('\n== 터미널 화면(바탕+글자)을 그리는 레이어만: 프레임당 래스터 작업 수 (? = 레이어를 못 찾음) ==')
  log(['창', '역할', ...varKeys].join(' | '))
  for (const dev of devKeys)
    for (const role of roleKeys) {
      const cells = varKeys.map((v) => {
        const t = result.rows.find((x) => x.dev === dev && x.role === role && x.variant === v)?.trace
        return t ? per(t.holder.n, t.frames) : '-'
      })
      log([dev, ROLES[role], ...cells].join(' | '))
    }
}
log(`결과: ${JSON_OUT}\n로그: ${LOG}`)
process.exit(failed ? 1 : 0)
