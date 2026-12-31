// F22 시험: KL(부모·자식 라벨 · 포커스 기록 · 카드별 카메라 · 카드 맞춤 걸림). 약속 = vault REF-card-nav.md
// 격리 환경(임시 DB + supervisor + 시험용 worker f4-chk + vite, f4-env.mjs). 개발 서버·8013은 안 건드림
// 실행: node scripts/check/f22-cardnav.mjs   환경변수: ONLY=label,keys,memo,fit,phone,admin SUPERVISOR_PORT WEB_PORT F4_DB SUPERVISOR_BIN·WORKER_BIN KEEP=1
// 판정은 화면(data-* 속성·DOM·카메라)으로, 입력은 진짜 입력(page.mouse·keyboard, CDP 터치)만. 약속값은 앱 상수를 읽지 않고 여기 직접 적음. 스크린샷 = out/f22/
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, WEB_URL, dbExists, makeFixtures, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, allow, camOf, loginUI, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { RAW_PY, focusedUid, kbClose, kbOpen, rawBytes, startRaw, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f22')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f))
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const VIEW = { width: 1400, height: 900 }
const PHONE = { width: 390, height: 844 }

// ===== 약속값(REF-card-nav.md) =====
const PEEK_MS = 1500, FADE_MS = 200 // 라벨이 잠깐 보이는 시간 + 사라지는 시간
const BASE = 0.5 // 기준 배율(PC·터치 기본 50%)
const MAXZ = 1.25 // 탁자 최대 배율(걸림 상한)
const BOTTOM = 32 // 맞춤 칸: 화면 아래 32px 뺌
const DZ = Math.log(1.2) // 걸린 채 20% 더 밀면 지나감

// ===== 결과 =====
const results = []
const extras = [] // (약속 밖·참고)
let GROUP = 'setup'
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
async function open({ touch = false, viewport = VIEW, colorScheme } = {}) {
  const ctx = await T.browser.newContext({ viewport, locale: 'ko-KR', storageState: T.state, ...(colorScheme && { colorScheme }), ...(touch && { hasTouch: true, isMobile: true }) })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), touch ? 'touch' : 'pc')
  page.setDefaultTimeout(10000)
  page.dev = { w: viewport.width, h: viewport.height, touch }
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
async function step(name, fn, limit = 120_000) {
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
const newBoard = async (name) => (await must('POST', '/boards', { name })).hash
const cardsOf = async (hash) => (await must('GET', `/boards/${hash}`)).cards
const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
async function rootCard(hash, place) {
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, place)
  return root.id
}
async function folder(hash, name, parentId, x, y, w = 480, h = 416) {
  const node = await mkNode(T.A, 'FOLDER', name)
  const c = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: node, parentId })
  await patchCard(c.id, { x, y, w, h })
  return c.id
}
async function runShell(page, hash, at, size, parentId) {
  const sub = T.inst.slice(T.inst.lastIndexOf('#') + 1)
  const r = await page.evaluate(
    async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [`/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub)}/exec`, { folderId: T.devFolder, cmd: '{WORKER_SHELL}', cwd: T.fx.work, place: { hash, at, ...(parentId && { parentId }) } }],
  )
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status} ${JSON.stringify(r.body)?.slice(0, 200)}`)
  await patchCard(r.body.card.id, { ...at, ...size })
  return { id: r.body.card.id, uid: r.body.process.uid }
}

// ===== 화면 =====
const item = (id) => `[data-board-item="${id}"]`
const rect = (page, sel) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom } : null
  }, sel)
const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const sameCam = (a, b, tol = 1.2) => !!a && !!b && near(a.s, b.s, 0.001) && near(a.tx, b.tx, tol) && near(a.ty, b.ty, tol)
const overlap = (a, b, eps = 0.5) => a.x < b.r - eps && b.x < a.r - eps && a.y < b.b - eps && b.y < a.b - eps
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
const labels = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-nav-label], [data-nav-group]')].map((e) => {
      const r = e.getBoundingClientRect()
      return { id: e.dataset.navLabel ?? null, group: e.dataset.navGroup ?? null, wall: e.dataset.navWall, parent: e.hasAttribute('data-nav-parent'), text: e.textContent, x: r.x, y: r.y, r: r.right, b: r.bottom }
    }),
  )
const labelCount = async (page) => (await labels(page)).length
const anchorOf = (page) => page.evaluate(() => document.querySelector('[data-nav-labels]')?.dataset.navLabels ?? null)
const pairsOverlap = (list) => list.flatMap((a, i) => list.slice(i + 1).filter((b) => overlap(a, b)).map((b) => [a.text, b.text]))
const blankPoint = (page) =>
  page.evaluate(() => {
    const free = (x, y) => {
      const h = document.elementFromPoint(x, y)
      return !!h?.closest('[data-board-host]') && !h.closest('[data-board-item], [data-board-ui]')
    }
    for (let y = innerHeight - 130; y > 40; y -= 24)
      for (let x = innerWidth - 90; x > 90; x -= 24) if ([[0, 0], [-32, 0], [32, 0], [0, -32], [0, 32]].every(([dx, dy]) => free(x + dx, y + dy))) return { x, y }
    return null
  })
const headPoint = async (page, id, fx = 0.45) => {
  const r = await rect(page, item(id))
  return { x: r.x + r.w * fx, y: r.y + 7 }
}
// 머리 띠를 눌러 고름(두 번 누름 판정 0.3초와 안 겹치게 뒤에 쉼)
async function tapHead(page, id) {
  const p = await headPoint(page, id)
  if (page.dev.touch) await page.touchscreen.tap(p.x, p.y)
  else await page.mouse.click(p.x, p.y)
  await sleep(450)
  await settleCam(page)
}
async function park(page) {
  const p = await blankPoint(page)
  if (p) await page.mouse.move(p.x, p.y)
  return p
}
// 이동 모드 키(Shift)를 hold ms 누른 뒤 key
async function nav(page, key, { hold = 300 } = {}) {
  await page.keyboard.down('Shift')
  await sleep(hold)
  await page.keyboard.press(key)
  await sleep(60)
  await page.keyboard.up('Shift')
  await settleCam(page)
  await sleep(200)
}
const zoomClick = async (page, up) => {
  const r = await rect(page, '[data-zoom-seg]')
  await page.mouse.click(r.x + r.w * (up ? 0.85 : 0.15), r.y + r.h / 2)
  await sleep(450)
  return settleCam(page)
}
const wheelPan = async (page, dx, dy) => {
  await park(page)
  await page.mouse.wheel(dx, dy)
  await sleep(300)
  return settleCam(page)
}
async function goBoard(page, b, cam = '580,300,0.5') {
  focus = page
  await Promise.all(shots)
  await page.goto(`${WEB_URL}/b/${b.hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of b.ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  for (const t of b.terms ?? []) {
    await page.waitForSelector(`${item(t.id)} [data-term-uid="${t.uid}"] .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$/.test((await termText(page, t.uid)) ?? ''), 10000)
  }
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await sleep(400)
  await settleCam(page)
  return camOf(page)
}
const vport = (page, t) => page.evaluate((u) => window.__term?.handleOf(u)?.term.buffer.active.viewportY ?? null, t.uid)
const memoStore = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('nexus.user.desk.cardCam') ?? '{}'))
const memoOf = async (page, id) => Object.entries(await memoStore(page)).find(([k]) => k.split('@')[0] === String(id))?.[1] ?? null

// ===== 손가락(CDP 실제 터치) =====
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i })) })
  return { start: (...p) => send('touchStart', p), move: (...p) => send('touchMove', p), end: (...p) => send('touchEnd', p) }
}
async function quickHold(page, f) {
  const r = await rect(page, '[data-cam-toggle]')
  await f.start({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
  await sleep(550)
  await f.end()
  await sleep(900)
}

// ===== 준비 =====
const S = {}
async function setup() {
  const dirNode = await mkNode(T.A, 'FOLDER', 'f22-dev', { dev: MAIN })
  T.devFolder = dirNode

  // label 탁자(1400x900, cam 580,300,0.5): 초점 카드 F, 부모 = 모아 보기(왼쪽 밖), 자식들이 사방에
  {
    const hash = await newBoard('f22-label')
    const b = { hash }
    b.R = await rootCard(hash, { x: -2096, y: 0, w: 416, h: 480 })
    b.F = await folder(hash, '초점', b.R, 0, 0)
    b.on = await folder(hash, '화면안', b.F, -600, -400, 320, 256)
    b.top = await folder(hash, '위', b.F, 560, -1456, 1120, 720)
    b.r1 = await folder(hash, '오른1', b.F, 2700, -100)
    b.r2 = await folder(hash, '오른2', b.F, 2700, 0)
    b.r3 = await folder(hash, '오른3', b.F, 2700, 100)
    b.bot = await folder(hash, '아래', b.F, -100, 2000)
    b.left = await folder(hash, '왼쪽', b.F, -2600, 60)
    b.sliver = await folder(hash, '살짝', b.F, 1620, 700) // 보이는 폭 10px = 화면 밖
    b.shown = await folder(hash, '걸침', b.F, 1560, 1050) // 보이는 폭 40px = 화면 안
    b.sib = await folder(hash, '형제', b.R, 0, -3000)
    b.grand = await folder(hash, '손자', b.top, 3000, 3000)
    b.ids = [b.R, b.F, b.on, b.top, b.r1, b.r2, b.r3, b.bot, b.left, b.sliver, b.shown, b.sib, b.grand]
    S.label = b
  }
  // memo 탁자: P(0,0) · C1 오른쪽 · C2 아래 · C3 C1 아래
  {
    const hash = await newBoard('f22-memo')
    const b = { hash }
    b.R = await rootCard(hash, { x: -5000, y: -5000 })
    b.P = await folder(hash, '부모카드', b.R, 0, 0)
    b.C1 = await folder(hash, '자식1', b.P, 2400, 0)
    b.C2 = await folder(hash, '자식2', b.P, 0, 2400)
    b.C3 = await folder(hash, '손자1', b.C1, 2400, 2400)
    b.ids = [b.R, b.P, b.C1, b.C2, b.C3]
    S.memo = b
  }
  // fit 탁자: A 맞춤 0.8 · G 맞춤 1.25 넘음 · H 맞춤 0.52(기준 0.5와 거의 같음)
  {
    const hash = await newBoard('f22-fit')
    const b = { hash }
    b.R = await rootCard(hash, { x: -9000, y: -9000 })
    b.A = await folder(hash, '큰카드', b.R, 0, 0, 1600, 1085)
    b.G = await folder(hash, '작은카드', b.R, 6000, 0, 400, 300)
    b.H = await folder(hash, '긴카드', b.R, 0, 6000, 1000, 1669)
    b.ids = [b.R, b.A, b.G, b.H]
    S.fit = b
  }
  // 폰 탁자
  {
    const hash = await newBoard('f22-phone')
    const b = { hash }
    b.R = await rootCard(hash, { x: -3000, y: -3000 })
    b.P = await folder(hash, '폰부모', b.R, 0, 0)
    b.C1 = await folder(hash, '폰오른', b.P, 1600, 0)
    b.C2 = await folder(hash, '폰아래', b.P, 0, 1800)
    b.C3 = await folder(hash, '폰왼', b.P, -1600, 0)
    b.ids = [b.R, b.P, b.C1, b.C2, b.C3]
    S.phone = b
    const th = await newBoard('f22-phone-touch-fit')
    const t = { hash: th }
    t.R = await rootCard(th, { x: -9000, y: -9000 })
    t.M = await folder(th, '맞춤카드', t.R, 0, 0, 600, 500) // 폰 맞춤 0.65
    t.ids = [t.R, t.M]
    S.pinch = t
  }
  // keys·폰 키보드 탁자(터미널)
  const runner = await open()
  const shellBoard = async (name, build) => {
    const hash = await newBoard(name)
    await runner.goto(`${WEB_URL}/b/${hash}?cam=0,0,1`)
    await runner.waitForSelector('[data-board-host]')
    await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
    return build(hash)
  }
  S.keys = await shellBoard('f22-keys', async (hash) => {
    const b = { hash }
    b.R = await rootCard(hash, { x: -5000, y: -5000 })
    b.K1 = await folder(hash, '키1', b.R, 0, 0)
    b.K2 = await folder(hash, '키2', b.R, 900, 0)
    b.K3 = await folder(hash, '키3', b.R, 1800, 0)
    b.T = await runShell(runner, hash, { x: 0, y: 600 }, { w: 720, h: 448 })
    b.ids = [b.R, b.K1, b.K2, b.K3, b.T.id]
    b.terms = [b.T]
    return b
  })
  S.pkb = await shellBoard('f22-phone-kb', async (hash) => {
    const b = { hash }
    b.R = await rootCard(hash, { x: -5000, y: -5000 })
    b.V = await folder(hash, '폰이웃', b.R, 0, 520, 480, 256)
    b.H = await folder(hash, '터미널부모', b.R, 1600, 0) // 화면 밖 부모 = 라벨
    b.T = await runShell(runner, hash, { x: 0, y: 0 }, { w: 480, h: 400 }, b.H)
    b.ids = [b.R, b.V, b.H, b.T.id]
    b.terms = [b.T]
    return b
  })
  await closeAll()
  writeFileSync(join(T.fx.work, 'raw.py'), RAW_PY)
}

// ============================================================ label
async function gLabel() {
  const b = () => S.label
  const focusF = async (page) => {
    await tapHead(page, b().F)
    await park(page)
  }

  await step('라벨 대상·자리', async () => {
    const page = await open()
    await goBoard(page, b())
    check('(준비) 포커스 전에는 라벨 없음', (await labelCount(page)) === 0, await labels(page))
    await focusF(page)
    const l = await labels(page)
    const single = l.filter((x) => x.id).map((x) => x.id).sort()
    const want = [b().R, b().top, b().bot, b().left, b().sliver].map(String).sort()
    const groups = l.filter((x) => x.group)
    check('(준비) F 고름', await onlySel(page, b().F), await selected(page))
    check('화면 밖 부모·자식에만 라벨(화면 안 자식·형제·손자 없음, 보이는 폭 10px = 밖 · 40px = 안)', fmt(single) === fmt(want) && groups.length === 1, { single, want, groups: groups.map((g) => g.group) })
    check('겹치는 자식 셋 = 묶음 하나 "자식 3"(그 셋만)', groups.length === 1 && groups[0].group.split(',').sort().join() === [b().r1, b().r2, b().r3].map(String).sort().join() && /자식\s*3/.test(groups[0].text), groups)
    const parent = l.filter((x) => x.parent)
    check('부모 라벨 하나, "부모" 글, 묶음에 안 들어감', parent.length === 1 && parent[0].id === String(b().R) && /부모/.test(parent[0].text), parent)
    check('라벨끼리 안 겹침(부모 옆의 왼쪽 자식 포함)', !pairsOverlap(l).length, pairsOverlap(l))
    const bad = l.filter((x) => (x.wall === 'l' && !near(x.x, 0, 0.6)) || (x.wall === 'r' && !near(x.r, VIEW.width, 0.6)))
    check('왼·오른쪽 벽 라벨은 벽 간격 0', !bad.length && l.some((x) => x.wall === 'l') && l.some((x) => x.wall === 'r'), l.map((x) => [x.text, x.wall, x.x, x.r]))
    check('라벨이 다 화면 안', l.every((x) => x.x >= -0.5 && x.r <= VIEW.width + 0.5 && x.y >= 0 && x.b <= VIEW.height - BOTTOM), l.map((x) => [x.text, x.x, x.y, x.r, x.b]))
    await page.screenshot({ path: `${OUT}/pc-labels.png` })
  })

  await step('1.5초·다시 뜸·안 뜨는 때', async () => {
    const page = await open()
    await goBoard(page, b())
    const watchNav = () =>
      page.evaluate(() => {
        const t = (window.__navT = { up: 0, on: null, off: null })
        window.addEventListener('pointerup', () => (t.up ||= performance.now()), { capture: true, once: false })
        const f = () => {
          const has = !!document.querySelector('[data-nav-labels]')
          if (has && t.on === null) t.on = performance.now()
          if (!has && t.on !== null && t.off === null) t.off = performance.now()
        }
        new MutationObserver(f).observe(document.body, { subtree: true, childList: true })
      })
    const dur = () => page.evaluate(() => ({ shownAfterUp: window.__navT.on === null ? null : window.__navT.on - window.__navT.up, lasted: window.__navT.off === null ? null : window.__navT.off - window.__navT.on }))
    await watchNav()
    const h = await headPoint(page, b().F)
    await page.mouse.click(h.x, h.y)
    await park(page)
    await sleep(2600)
    const d1 = await dur()
    check(`포커스 뒤 라벨이 약 ${PEEK_MS / 1000}초 + 페이드 ${FADE_MS / 1000}초 뒤 사라짐`, d1.shownAfterUp !== null && d1.shownAfterUp < 300 && d1.lasted !== null && d1.lasted > PEEK_MS + FADE_MS - 250 && d1.lasted < PEEK_MS + FADE_MS + 300, d1)

    await watchNav()
    await page.mouse.click(h.x, h.y)
    await park(page)
    await sleep(350)
    check('포커스 카드 머리 띠 누름 = 라벨 다시 뜸', (await labelCount(page)) > 0 && (await onlySel(page, b().F)), await labels(page))
    await sleep(2000)
    check('(대조) 다시 뜬 것도 사라짐', (await labelCount(page)) === 0, await labels(page))

    const r = await rect(page, item(b().F))
    await page.mouse.click(r.x + r.w * 0.5, r.y + r.h * 0.6)
    await park(page)
    await sleep(350)
    check('포커스 카드 몸통 누름 = 라벨 안 뜸', (await labelCount(page)) === 0 && (await onlySel(page, b().F)), await labels(page))

    const k0 = await settleCam(page)
    const k1 = await wheelPan(page, 0, 100)
    check('휠로 화면 이동 = 라벨 안 뜸', !sameCam(k0, k1) && (await labelCount(page)) === 0, { k0, k1, l: await labels(page) })
    const p = await park(page)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(p.x - 8 * i, p.y)
      await sleep(20)
    }
    await sleep(150)
    await page.mouse.up()
    await sleep(350)
    info(`바탕 끌기 뒤: 고른 카드 ${fmt(await selected(page))} · 라벨 ${await labelCount(page)}개`)
  })

  await step('마우스 올리면 유지 · 글자 치면 숨김', async () => {
    const page = await open()
    await goBoard(page, b())
    await focusF(page)
    const l = await labels(page)
    const top = l.find((x) => x.id === String(b().top))
    await page.mouse.move((top.x + top.r) / 2, (top.y + top.b) / 2)
    await sleep(2600)
    check('라벨에 마우스를 올린 동안 유지(2.6초 뒤에도)', (await labelCount(page)) > 0, await labels(page))
    await park(page)
    await sleep(600)
    check('마우스를 떼면 사라짐', (await labelCount(page)) === 0, await labels(page))

    await focusF(page)
    check('(준비) 다시 뜸', (await labelCount(page)) > 0)
    await page.keyboard.press('a')
    await sleep(FADE_MS + 150)
    check('글자 치면 바로 숨김(1.5초 전에)', (await labelCount(page)) === 0, await labels(page))
  })

  await step('Shift 누르는 동안', async () => {
    const page = await open()
    await goBoard(page, b())
    await focusF(page)
    await sleep(2200)
    check('(준비) 라벨 없음', (await labelCount(page)) === 0)
    await page.keyboard.down('Shift')
    await sleep(80)
    const early = await labelCount(page)
    await sleep(420)
    const mid = await labelCount(page)
    await page.keyboard.up('Shift')
    await sleep(FADE_MS + 250)
    check('Shift 0.08초 = 아직 없음, 0.5초 = 뜸, 떼면 사라짐', early === 0 && mid > 0 && (await labelCount(page)) === 0, { early, mid, after: await labelCount(page) })
    await page.keyboard.down('Shift')
    await sleep(2500)
    const long = await labelCount(page)
    await page.keyboard.up('Shift')
    check('Shift를 2.5초 누르는 동안 계속(1.5초가 지나도)', long > 0, { long })
    await sleep(500)
    await page.keyboard.press('Escape')
  })

  await step('이동 모드 = 계속 · 선택 모드 = 없음', async () => {
    const page = await open()
    await goBoard(page, b())
    await focusF(page)
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-cam-pill]')
    await park(page)
    await sleep(2600)
    const l = await labels(page)
    check('이동 모드: 고른 카드 없이 마지막 포커스 카드의 라벨이 계속(2.6초 뒤에도)', (await noSel(page)) && (await anchorOf(page)) === String(b().F) && l.length > 0, { sel: await selected(page), anchor: await anchorOf(page), n: l.length })
    const panel = await rect(page, '[data-spot-panel]')
    if (panel) check('이동 모드: 라벨이 위치 판과 안 겹침', !l.some((x) => overlap(x, panel)), { panel, hit: l.filter((x) => overlap(x, panel)).map((x) => x.text) })
    await page.screenshot({ path: `${OUT}/move-mode.png` })
    await page.keyboard.press('Escape')
    await sleep(600)
    check('이동 모드를 나오면 라벨 없음', (await labelCount(page)) === 0, await labels(page))

    await focusF(page)
    await page.keyboard.press('Control')
    await sleep(90)
    await page.keyboard.press('Control')
    await page.waitForSelector('[data-sel-pill]', { timeout: 4000 })
    await sleep(FADE_MS + 200)
    check('선택 모드 = 라벨 없음', (await labelCount(page)) === 0, await labels(page))
    await page.keyboard.down('Shift')
    await sleep(500)
    const held = await labelCount(page)
    await page.keyboard.up('Shift')
    check('선택 모드에서 Shift를 눌러도 없음', held === 0, { held })
    await page.keyboard.press('Escape')
  })

  await step('라벨 누름 · 묶음 목록', async () => {
    const page = await open()
    await goBoard(page, b())
    await focusF(page)
    await tapHead(page, b().F)
    await page.locator('[data-nav-group]').click()
    await sleep(250)
    const names = await page.locator('[data-nav-item]').allTextContents()
    const ids = await page.locator('[data-nav-item]').evaluateAll((els) => els.map((e) => e.dataset.navItem))
    check('묶음 누름 = 목록(항목 3, 카드 이름)', (await page.locator('[data-nav-list]').count()) === 1 && ids.sort().join() === [b().r1, b().r2, b().r3].map(String).sort().join() && names.every((n) => /오른[123]/.test(n)), { names, ids })
    const lr = await rect(page, '[data-nav-list]')
    check('목록이 화면 안', lr.x >= 0 && lr.r <= VIEW.width && lr.y >= 0 && lr.b <= VIEW.height, lr)
    await page.screenshot({ path: `${OUT}/pc-list.png` })
    await sleep(2200)
    check('목록이 열린 동안은 라벨 유지', (await page.locator('[data-nav-list]').count()) === 1)
    await page.locator(`[data-nav-item="${b().r2}"]`).click()
    await settleCam(page)
    await sleep(200)
    const r = await rect(page, item(b().r2))
    check('목록에서 고름 = 그 카드 포커스 + 카메라(다 보임), 목록 닫힘', (await onlySel(page, b().r2)) && r.x >= -1 && r.r <= VIEW.width + 1 && r.y >= -1 && r.b <= VIEW.height + 1 && (await page.locator('[data-nav-list]').count()) === 0, { sel: await selected(page), r })

    await goBoard(page, b())
    await focusF(page)
    await tapHead(page, b().F)
    await page.locator(`[data-nav-label="${b().top}"]`).click()
    await settleCam(page)
    await sleep(200)
    const t = await rect(page, item(b().top))
    check('라벨 누름 = 그 카드 포커스 + 카메라(다 보임)', (await onlySel(page, b().top)) && t.x >= -1 && t.r <= VIEW.width + 1 && t.y >= -1 && t.b <= VIEW.height + 1, { sel: await selected(page), t })
  })

  await step('어둡게 테마', async () => {
    const page = await open({ colorScheme: 'dark' })
    await goBoard(page, b())
    await tapHead(page, b().F)
    await park(page)
    const bg = await page.evaluate(() => {
      const p = document.querySelector('[data-nav-parent]')
      return p && getComputedStyle(p).backgroundColor
    })
    await page.screenshot({ path: `${OUT}/dark-labels.png` })
    check('어둡게: 부모 라벨 바탕이 밝은 색(스크린샷 dark-labels.png)', !!bg && bg !== 'rgb(55, 66, 79)', bg)
  })
}

// ============================================================ keys
async function gKeys() {
  const b = () => S.keys
  const CAM = '100,150,0.5'
  const sel = async (page, id) => await onlySel(page, id)

  await step('이전·앞으로·루트·최근', async () => {
    const page = await open()
    await goBoard(page, b(), CAM)
    for (const id of [b().K1, b().K2, b().K3]) await tapHead(page, id)
    await nav(page, 'PageUp')
    check('Shift+PgUp = 이전(키2)', await sel(page, b().K2), await selected(page))
    await nav(page, 'PageUp')
    check('Shift+PgUp = 이전(키1)', await sel(page, b().K1), await selected(page))
    await nav(page, 'PageUp')
    const toast = await page.getByText('이전 카드가 없습니다').count()
    check('더 없으면 그대로 + 알림', (await sel(page, b().K1)) && toast > 0, { sel: await selected(page), toast })
    await nav(page, 'PageDown')
    check('Shift+PgDn = 앞으로(키2)', await sel(page, b().K2), await selected(page))
    await nav(page, 'Home')
    check('Shift+Home = 모아 보기 카드', await sel(page, b().R), await selected(page))
    await nav(page, 'PageUp')
    check('Home은 기록에 안 남음(PgUp = 직전 자리 키2)', await sel(page, b().K2), await selected(page))
    await nav(page, 'End')
    check('Shift+End = 가장 최근 포커스 카드(키3)', await sel(page, b().K3), await selected(page))
    await nav(page, 'Home')
    await nav(page, 'End')
    check('루트에서 End = 키3(루트는 최근이 아님)', await sel(page, b().K3), await selected(page))
  })

  await step('되돌아간 뒤 새 카드 = 뒤 기록 버림', async () => {
    const page = await open()
    await goBoard(page, b(), CAM)
    for (const id of [b().K1, b().K2, b().K3]) await tapHead(page, id)
    await nav(page, 'PageUp')
    await tapHead(page, b().T.id)
    check('(준비) 키2로 되돌아간 뒤 터미널을 새로 누름', await sel(page, b().T.id), await selected(page))
    await nav(page, 'PageDown')
    check('PgDn = 갈 곳 없음(터미널 그대로)', await sel(page, b().T.id), await selected(page))
    await nav(page, 'PageUp')
    check('PgUp = 키2', await sel(page, b().K2), await selected(page))
    await nav(page, 'PageUp')
    check('PgUp = 키1(키3은 버려짐)', await sel(page, b().K1), await selected(page))
  })

  await step('터미널 포커스 중', async () => {
    const page = await open()
    await goBoard(page, b(), CAM)
    await tapHead(page, b().K1)
    await tapHead(page, b().K2)
    const T1 = b().T
    const sc = await rect(page, `${item(T1.id)} .xterm-screen`)
    await page.mouse.click(sc.x + 30, sc.y + 40)
    await sleep(500)
    check('(준비) 터미널 고르고 포커스', (await sel(page, T1.id)) && (await focusedUid(page)) === T1.uid, { sel: await selected(page), uid: await focusedUid(page) })
    await page.keyboard.type('clear; seq 200')
    await page.keyboard.press('Enter')
    await sleep(600)
    check('(준비) raw 모드', await startRaw(page, T1.uid))
    await sleep(300)
    const k0 = await settleCam(page)
    const n0 = (await rawBytes(page, T1.uid)).length
    await page.keyboard.down('Shift')
    await sleep(20)
    await page.keyboard.press('Home')
    await page.keyboard.up('Shift')
    await sleep(700)
    const got = (await rawBytes(page, T1.uid)).slice(n0).join(' ')
    check('Shift 0.1초 안 + Home = 터미널이 받음(1b 5b 31 3b 32 48), 카드·카메라 그대로', got === '1b 5b 31 3b 32 48' && (await sel(page, T1.id)) && sameCam(k0, await settleCam(page)), { got, sel: await selected(page) })
    const y0 = await vport(page, T1)
    await page.keyboard.down('Shift')
    await sleep(20)
    await page.keyboard.press('PageUp')
    await page.keyboard.up('Shift')
    await sleep(500)
    const y1 = await vport(page, T1)
    check('Shift 0.1초 안 + PgUp = 터미널 기록이 올라감, 카드 그대로', y1 < y0 && (await sel(page, T1.id)), { y0, y1, sel: await selected(page) })
    await page.keyboard.down('Shift')
    await sleep(20)
    await page.keyboard.press('PageDown')
    await page.keyboard.up('Shift')
    await sleep(500)

    const n1 = (await rawBytes(page, T1.uid)).length
    const y2 = await vport(page, T1)
    await nav(page, 'PageUp')
    check('터미널 포커스 중 Shift+PgUp(0.3초) = 이전 카드(키2), 터미널 포커스 풀림', (await sel(page, b().K2)) && (await focusedUid(page)) !== T1.uid, { sel: await selected(page), uid: await focusedUid(page) })
    await sleep(500)
    check('그 키가 터미널로 안 샘(바이트·스크롤 그대로)', (await rawBytes(page, T1.uid)).length === n1 && (await vport(page, T1)) === y2, { bytes: (await rawBytes(page, T1.uid)).slice(n1), y2, y: await vport(page, T1) })
    await nav(page, 'PageDown')
    check('Shift+PgDn = 터미널로 돌아옴 + 입력 포커스', (await sel(page, T1.id)) && (await focusedUid(page)) === T1.uid, { sel: await selected(page), uid: await focusedUid(page) })
    for (const [key, want, name] of [['Home', () => b().R, '모아 보기'], ['End', () => T1.id, '터미널']]) {
      await nav(page, key)
      check(`Shift+${key} = ${name}`, await sel(page, want()), await selected(page))
    }
    await sleep(500)
    check('Home·End·PgDn도 터미널로 안 샘', (await rawBytes(page, T1.uid)).length === n1, (await rawBytes(page, T1.uid)).slice(n1))
    await page.keyboard.type('q')
    await sleep(300)
  })

  await step('닫힌 카드 건너뜀', async () => {
    const hash = await newBoard('f22-close')
    const c = { hash }
    c.R = await rootCard(hash, { x: -5000, y: -5000 })
    c.A = await folder(hash, '닫1', c.R, 0, 0)
    c.B = await folder(hash, '닫2', c.R, 900, 0)
    c.C = await folder(hash, '닫3', c.R, 1800, 0)
    c.ids = [c.R, c.A, c.B, c.C]
    const page = await open()
    await goBoard(page, c, CAM)
    for (const id of [c.A, c.B, c.C]) await tapHead(page, id)
    await must('DELETE', `/cards/${c.B}?all=1`)
    allow(/status of 404 .*\/api\/cards\//)
    await waitFor(async () => (await page.locator(item(c.B)).count()) === 0, 8000)
    await nav(page, 'PageUp')
    check('닫힌 카드는 건너뜀(닫3 -> PgUp = 닫1)', await sel(page, c.A), await selected(page))
    await nav(page, 'PageDown')
    check('PgDn = 닫3', await sel(page, c.C), await selected(page))
  })

  await step('입력칸 안에서는 글자 키', async () => {
    const page = await open()
    await goBoard(page, b(), CAM)
    await tapHead(page, b().K1)
    await tapHead(page, b().K2)
    await nav(page, 'Home')
    await page.locator(`${item(b().R)} [data-tab="devices"]`).click()
    const input = `${item(b().R)} input[aria-label="검색"]`
    await page.locator(input).click()
    await page.keyboard.type('abc')
    await page.keyboard.down('Shift')
    await sleep(300)
    await page.keyboard.press('Home')
    await page.keyboard.up('Shift')
    await sleep(500)
    const s = await page.evaluate((q) => { const i = document.querySelector(q); return [i.selectionStart, i.selectionEnd] }, input)
    check('(회귀) 입력칸 안 Shift+Home = 글자 선택, 카드 안 옮김', fmt(s) === fmt([0, 3]) && (await sel(page, b().R)), { s, sel: await selected(page) })
  })

  await step('이동 모드 안 = 수식키 없이, 카메라만', async () => {
    const page = await open()
    await goBoard(page, b(), CAM)
    await tapHead(page, b().K1)
    const c1 = await zoomClick(page, true)
    await tapHead(page, b().K2)
    const c2 = await zoomClick(page, false)
    await tapHead(page, b().K3)
    const c3 = await settleCam(page)
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-cam-pill]')
    await sleep(300)
    await wheelPan(page, 100, 100)
    check('(준비) 이동 모드, 고른 카드 없음', await noSel(page), await selected(page))
    const press = async (key) => {
      await page.keyboard.press(key)
      await sleep(100)
      await settleCam(page)
      await sleep(200)
      return camOf(page)
    }
    const k2 = await press('PageUp')
    check('이동 모드 PgUp = 이전 카드(키2)의 카메라, 안 고름', sameCam(k2, c2) && (await noSel(page)) && (await anchorOf(page)) === String(b().K2), { got: k2, want: c2, anchor: await anchorOf(page) })
    const k1 = await press('PageUp')
    check('또 PgUp = 키1의 카메라', sameCam(k1, c1) && (await noSel(page)), { got: k1, want: c1 })
    const f2 = await press('PageDown')
    check('PgDn = 키2의 카메라', sameCam(f2, c2) && (await noSel(page)), { got: f2, want: c2 })
    const h = await press('Home')
    const rr = await rect(page, item(b().R))
    check('이동 모드 Home = 모아 보기 카드로 카메라만(다 보임)', rr.x >= -1 && rr.r <= VIEW.width + 1 && rr.y >= -1 && rr.b <= VIEW.height + 1 && (await noSel(page)), { h, rr })
    const e = await press('End')
    check('이동 모드 End = 키3의 카메라', sameCam(e, c3) && (await noSel(page)), { got: e, want: c3 })
  })

  await step('지금 카드에서 End(약속 밖 관찰)', async () => {
    const page = await open()
    await goBoard(page, b(), CAM)
    await tapHead(page, b().K1)
    await tapHead(page, b().K2)
    await nav(page, 'PageUp')
    await nav(page, 'PageDown')
    const moved = await zoomClick(page, true)
    await nav(page, 'End')
    const k = await camOf(page)
    extra(`지금 보는 카드가 가장 최근일 때 End: 손으로 맞춘 카메라 ${sameCam(moved, k) ? '그대로' : `가 옛 기억으로 바뀜 ${fmt(moved)} -> ${fmt(k)}`}`)
    await nav(page, 'Home')
    const rm = await zoomClick(page, true)
    await nav(page, 'Home')
    const k2 = await camOf(page)
    extra(`모아 보기에서 또 Home: 카메라 ${sameCam(rm, k2) ? '그대로' : `바뀜 ${fmt(rm)} -> ${fmt(k2)}`}`)
  })
}

// ============================================================ memo
async function gMemo() {
  const b = () => S.memo
  const inView = (r) => r.x >= -1 && r.r <= VIEW.width + 1 && r.y >= -1 && r.b <= VIEW.height + 1

  await step('기억·복원·직접 누름·크기 바뀜·이동 모드·새로 고침', async () => {
    const page = await open()
    await goBoard(page, b())
    await tapHead(page, b().P)
    await zoomClick(page, true)
    const cP = await wheelPan(page, 100, 60)
    await nav(page, 'ArrowRight')
    const a1 = await camOf(page)
    check('처음 가는 카드 = 기준 배율 + 다 보임', (await onlySel(page, b().C1)) && near(a1.s, BASE, 0.001) && inView(await rect(page, item(b().C1))), { sel: await selected(page), a1, r: await rect(page, item(b().C1)) })
    await zoomClick(page, false)
    const cC1 = await wheelPan(page, -100, -60)
    check('(준비) 두 카드의 카메라가 서로·기준과 다름', !near(cC1.s, BASE, 0.01) && !near(cP.s, BASE, 0.01) && !sameCam(cP, cC1), { cP, cC1 })
    await nav(page, 'PageUp')
    const k1 = await camOf(page)
    check('이전으로 돌아오면 배율·위치 그대로', (await onlySel(page, b().P)) && sameCam(k1, cP), { got: k1, want: cP })
    await tapHead(page, b().P)
    await page.locator(`[data-nav-label="${b().C1}"]`).click()
    await settleCam(page)
    await sleep(200)
    const k2 = await camOf(page)
    check('라벨로 가면 그 카드의 카메라 그대로', (await onlySel(page, b().C1)) && sameCam(k2, cC1), { got: k2, want: cC1 })
    await park(page)
    await nav(page, 'ArrowLeft')
    const k3 = await camOf(page)
    check('화살표로 돌아오면 그대로', (await onlySel(page, b().P)) && sameCam(k3, cP), { got: k3, want: cP })

    // KLF2: 고른 채 보고 있는 카드로 End = 손으로 맞춘 화면 그대로, 화면 밖으로 밀어 뒀으면 기억으로 돌아옴
    await zoomClick(page, true)
    const e0 = await wheelPan(page, 40, 30)
    await nav(page, 'End')
    const e1 = await camOf(page)
    check('보고 있는 카드로 End = 화면 그대로', (await onlySel(page, b().P)) && sameCam(e1, e0) && !sameCam(e0, cP), { got: e1, want: e0, memo: cP })
    for (let i = 0; i < 6; i++) await wheelPan(page, 600, 0)
    const off = await rect(page, item(b().P))
    await nav(page, 'End')
    const e2 = await camOf(page)
    check('화면 밖으로 민 카드로 End = 기억한 카메라로 돌아옴', !inView(off) && (await onlySel(page, b().P)) && sameCam(e2, cP), { off, got: e2, want: cP })

    // 직접 누름
    await goBoard(page, b(), '-840,200,0.6')
    const d0 = await settleCam(page)
    await tapHead(page, b().C1)
    const d1 = await camOf(page)
    check('직접 누름 = 배율 그대로(복원 안 함)', (await onlySel(page, b().C1)) && sameCam(d0, d1), { d0, d1, memo: await memoOf(page, b().C1) })

    // 크기 바뀜 = 기억 버림
    await goBoard(page, b())
    await tapHead(page, b().P)
    check('(준비) 자식1 기억이 있음', !!(await memoOf(page, b().C1)), await memoStore(page))
    await patchCard(b().C1, { w: 512 })
    await waitFor(async () => near((await rect(page, item(b().C1))).w, 512 * (await camOf(page)).s, 2), 8000)
    await nav(page, 'ArrowRight')
    const s1 = await camOf(page)
    check('카드 크기를 바꾸면 기억 버림(기준 배율 + 다 보임)', (await onlySel(page, b().C1)) && near(s1.s, BASE, 0.001) && inView(await rect(page, item(b().C1))), { s1, old: cC1 })
    await patchCard(b().C1, { w: 480 })

    // 이동 모드로 들어갈 때 저장
    await goBoard(page, b())
    await tapHead(page, b().P)
    await zoomClick(page, false)
    const cM = await wheelPan(page, -80, 80)
    await page.locator('[data-cam-toggle]').click()
    await page.waitForSelector('[data-cam-pill]')
    await sleep(300)
    await wheelPan(page, 300, 300)
    await wheelPan(page, 300, 300)
    check('(준비) 이동 모드에서 화면을 옮김', !sameCam(cM, await camOf(page)) && (await noSel(page)))
    await page.keyboard.press('Escape')
    await sleep(400)
    await nav(page, 'PageUp')
    const m1 = await camOf(page)
    check('이동 모드로 들어갈 때 저장(나온 뒤 PgUp = 들어가기 전 카메라)', (await onlySel(page, b().P)) && sameCam(m1, cM), { got: m1, want: cM })

    // 애니메이션 중 빠르게 연속
    await nav(page, 'ArrowRight')
    await zoomClick(page, true)
    const q1 = await wheelPan(page, 60, -60)
    await nav(page, 'ArrowDown')
    await zoomClick(page, false)
    const q3 = await wheelPan(page, -60, 60)
    check('(준비) 손자1까지 감', await onlySel(page, b().C3), await selected(page))
    await page.keyboard.down('Shift')
    await sleep(300)
    await page.keyboard.press('PageUp')
    await sleep(70)
    const midCam = await camOf(page)
    await page.keyboard.press('PageUp')
    await page.keyboard.up('Shift')
    await settleCam(page)
    await sleep(300)
    check('(준비) 둘째 PgUp이 카메라가 움직이는 중에 눌림', !sameCam(midCam, q1, 2) && !sameCam(midCam, q3, 2), { midCam, q1, q3 })
    const z0 = await camOf(page)
    check('PgUp 두 번 = 부모카드 + 그 카메라', (await onlySel(page, b().P)) && sameCam(z0, cM), { sel: await selected(page), got: z0, want: cM })
    await nav(page, 'PageDown')
    const z1 = await camOf(page)
    check('중간 카메라가 자식1의 기억으로 저장되지 않음', (await onlySel(page, b().C1)) && sameCam(z1, q1), { got: z1, want: q1, mid: midCam })
    await nav(page, 'PageDown')
    const z3 = await camOf(page)
    check('손자1의 기억도 그대로', (await onlySel(page, b().C3)) && sameCam(z3, q3), { got: z3, want: q3 })

    // 새로 고침
    await goBoard(page, b())
    await tapHead(page, b().P)
    await nav(page, 'ArrowRight')
    const n1 = await camOf(page)
    check('새로 고침 뒤에도 남음(화살표로 자식1 = 전 카메라)', (await onlySel(page, b().C1)) && sameCam(n1, q1), { got: n1, want: q1 })
  }, 180_000)
}

// ============================================================ fit (카드 맞춤 걸림)
async function gFit() {
  const b = () => S.fit
  // 맞춤 배율·가운데(화면 아래 32px 뺀 칸). 카드 world 좌표
  const fitOf = (w, h, vw = VIEW.width, vh = VIEW.height) => Math.min(vw / w, (vh - BOTTOM) / h)
  const CARD = { A: { x: 0, y: 0, w: 1600, h: 1085 }, G: { x: 6000, y: 0, w: 400, h: 300 }, H: { x: 0, y: 6000, w: 1000, h: 1669 } }
  // 카드 가운데가 (cx, cy)에 오는 cam
  const camAt = (c, s, cx = 700, cy = 434) => `${cx - (c.x + c.w / 2) * s},${cy - (c.y + c.h / 2) * s},${s}`
  const centered = async (page, id, tol = 2) => {
    const r = await rect(page, item(id))
    return near(r.x + r.w / 2, VIEW.width / 2, tol) && near(r.y + r.h / 2, (VIEW.height - BOTTOM) / 2, tol)
  }
  // Ctrl+작은 휠(터치패드 핀치식) n번. 한 번 = 약 2.5%
  const zoomRun = async (page, at, n, dir, until) => {
    await page.mouse.move(at.x, at.y)
    const out = [(await camOf(page)).s]
    await page.keyboard.down('Control')
    for (let i = 0; i < n; i++) {
      await page.mouse.wheel(0, -10 * dir)
      await sleep(50)
      out.push((await camOf(page)).s)
      if (until?.(out)) break
    }
    await page.keyboard.up('Control')
    return out
  }
  const at = (list, v) => list.filter((s) => near(s, v, 1e-6)).length
  const ratioOf = (list) => Math.abs(Math.log(list[1] / list[0]))

  await step('안으로 확대 = 카드 맞춤에 걸리고 가운데로 · 20% 더 밀면 지나감', async () => {
    const page = await open()
    const s0 = 0.6, fit = fitOf(1600, 1085)
    await goBoard(page, b(), camAt(CARD.A, s0, 620, 400))
    await tapHead(page, b().A)
    check('(준비) 큰카드 고름, 맞춤 0.8', (await onlySel(page, b().A)) && near(fit, 0.8, 1e-9), { sel: await selected(page), fit })
    const k0 = await settleCam(page)
    const center = { x: 620, y: 420 }
    const list = await zoomRun(page, center, 30, 1, (l) => near(l.at(-1), fit, 1e-6))
    await sleep(500)
    await settleCam(page)
    check('확대가 맞춤 0.8에서 멈춤', near(list.at(-1), fit, 1e-6), { list, fit })
    check('걸리면 가운데로(아래 32px 뺀 칸)', await centered(page, b().A), { r: await rect(page, item(b().A)), k0 })
    check('(준비) 선택 모드 안 켜짐', (await page.locator('[data-sel-pill]').count()) === 0)
    // 이어서 다시 민다: 걸린 자리에서 20%까지는 머묾
    const more = await zoomRun(page, { x: 700, y: 430 }, 14, 1)
    const stay = at(more, fit) - 1
    const r = ratioOf(list)
    check('20% 안쪽은 머물고 넘으면 지나감', stay >= 1 && stay * r <= DZ + 1e-6 && (stay + 1) * r > DZ - 1e-6 && more.at(-1) > fit + 0.01, { stay, step: r, pushed: stay * r, DZ, more })
  })

  await step('한 번에 이어서 밀기(쉬지 않고)', async () => {
    const page = await open()
    const fit = fitOf(1600, 1085)
    await goBoard(page, b(), camAt(CARD.A, 0.6))
    await tapHead(page, b().A)
    const list = await zoomRun(page, { x: 700, y: 430 }, 32, 1)
    const n = at(list, fit), r = ratioOf(list)
    check('이어서 밀어도 맞춤에서 약 20%만큼 머문 뒤 지나감', n >= 2 && (n - 1) * r <= DZ + 1e-6 && n * r > DZ - 1e-6 && list.at(-1) > fit * 1.02, { n, r, list })
  })

  await step('축소로 내려올 때도', async () => {
    const page = await open()
    const fit = fitOf(1600, 1085)
    await goBoard(page, b(), camAt(CARD.A, 1.05, 760, 470))
    const rr = await rect(page, item(b().A))
    await page.mouse.click(Math.max(60, rr.x + 100), Math.min(700, Math.max(100, rr.y + rr.h / 2)))
    await sleep(600)
    await settleCam(page)
    check('(준비) 큰카드 고름', await onlySel(page, b().A), await selected(page))
    const list = await zoomRun(page, { x: 640, y: 420 }, 24, -1, (l) => near(l.at(-1), fit, 1e-6))
    await sleep(500)
    await settleCam(page)
    check('축소가 맞춤에서 멈추고 가운데로', near(list.at(-1), fit, 1e-6) && (await centered(page, b().A)), { list, r: await rect(page, item(b().A)) })
  })

  const noStop = async (page, name, from, fit, point) => {
    const list = await zoomRun(page, point, 22, 1)
    check(name, at(list, fit) <= 0 && list.at(-1) > fit * 1.05, { from, fit, list })
  }
  await step('카드 밖에서 확대 = 안 걸림, 기준 배율은 걸림', async () => {
    const page = await open()
    const fit = fitOf(1600, 1085)
    await goBoard(page, b(), camAt(CARD.A, 0.6, 600, 434))
    await tapHead(page, b().A)
    await noStop(page, '고른 카드 밖(빈 바탕)에서 확대 = 맞춤에 안 걸림', 0.6, fit, { x: 1300, y: 450 })
    await goBoard(page, b(), camAt(CARD.A, 0.45, 600, 434))
    await tapHead(page, b().A)
    const list = await zoomRun(page, { x: 1300, y: 450 }, 14, 1)
    check('카드 밖에서도 기준 배율 0.5에는 걸림', at(list, BASE) >= 3, list)
  })
  await step('고른 카드 없음 = 안 걸림', async () => {
    const page = await open()
    await goBoard(page, b(), camAt(CARD.A, 0.6))
    check('(준비) 고른 카드 없음', await noSel(page), await selected(page))
    await noStop(page, '고른 카드 없이 카드 위 확대 = 맞춤에 안 걸림', 0.6, fitOf(1600, 1085), { x: 700, y: 430 })
  })
  await step('맞춤이 125%를 넘는 카드 = 안 걸림', async () => {
    const page = await open()
    await goBoard(page, b(), camAt(CARD.G, 0.9))
    await tapHead(page, b().G)
    check('(준비) 작은카드 고름, 맞춤 > 125%', (await onlySel(page, b().G)) && fitOf(400, 300) > MAXZ)
    const list = await zoomRun(page, { x: 700, y: 440 }, 18, 1)
    const stalls = list.filter((s, i) => i && near(s, list[i - 1], 1e-9) && !near(s, MAXZ, 1e-6))
    check('125%까지 안 걸리고 올라감', !stalls.length && near(list.at(-1), MAXZ, 1e-6), list)
    await goBoard(page, b(), camAt(CARD.G, 0.45))
    await tapHead(page, b().G)
    const low = await zoomRun(page, { x: 700, y: 440 }, 14, 1)
    check('그 카드에서도 기준 배율 0.5는 걸림', at(low, BASE) >= 3, low)
  })
  await step('맞춤이 기준과 거의 같음 = 맞춤 하나만', async () => {
    const page = await open()
    const fit = fitOf(1000, 1669)
    await goBoard(page, b(), camAt(CARD.H, 0.42))
    await tapHead(page, b().H)
    check('(준비) 긴카드 고름', await onlySel(page, b().H), { sel: await selected(page), fit })
    const list = await zoomRun(page, { x: 700, y: 440 }, 20, 1)
    check('(참고 KL9) 0.5에 안 걸리고 맞춤 0.52에만 걸림', at(list, BASE) === 0 && at(list, fit) >= 3, { fit, list })
  })

  // ---- 터치
  const pinchSetup = async () => {
    const page = await open({ touch: true, viewport: PHONE })
    const c = { x: 0, y: 0, w: 600, h: 500 }, s = 0.55
    const cam = `${165 - (c.w / 2) * s},${340 - (c.h / 2) * s},${s}`
    await goBoard(page, S.pinch, cam)
    await tapHead(page, S.pinch.M)
    const f = await fingers(page)
    return { page, f, fit: Math.min(PHONE.width / 600, (PHONE.height - BOTTOM) / 500) }
  }
  // 두 손가락을 벌려 맞춤에 걸리게 한 뒤 둘 다 댄 채로 돌려줌
  const pinchIn = async (f, to = 1.34) => {
    const m = { x: 170, y: 345 }, d = 50
    const at2 = (k) => [{ x: m.x - d * k, y: m.y, id: 0 }, { x: m.x + d * k, y: m.y, id: 1 }]
    await f.start(at2(1)[0])
    await f.start(...at2(1))
    for (let i = 1; i <= 14; i++) {
      await sleep(30)
      await f.move(...at2(1 + ((to - 1) * i) / 14))
    }
    await sleep(100)
    return at2(to)
  }
  const phoneCentered = async (page) => {
    const r = await rect(page, item(S.pinch.M))
    return near(r.x + r.w / 2, PHONE.width / 2, 2.5) && near(r.y + r.h / 2, (PHONE.height - BOTTOM) / 2, 2.5)
  }

  await step('터치: 걸린 채 손을 떼면 가운데로', async () => {
    const { page, f, fit } = await pinchSetup()
    check('(준비) 맞춤카드 고름, 가운데 아님', (await onlySel(page, S.pinch.M)) && !(await phoneCentered(page)), { sel: await selected(page), r: await rect(page, item(S.pinch.M)) })
    await pinchIn(f)
    const held = await camOf(page)
    check('두 손가락 확대가 맞춤 0.65에서 걸림(떼기 전)', near(held.s, fit, 1e-6), { held, fit })
    check('(준비) 떼기 전에는 아직 가운데로 안 옮김', !(await phoneCentered(page)), await rect(page, item(S.pinch.M)))
    await f.end()
    await sleep(400)
    await settleCam(page)
    check('손을 떼면 가운데로', (await phoneCentered(page)) && near((await camOf(page)).s, fit, 1e-6), { r: await rect(page, item(S.pinch.M)), k: await camOf(page) })
  })

  const liftAndDrag = async (page, f, dx, dy) => {
    const [a, b2] = await pinchIn(f)
    await f.end(b2)
    await sleep(60)
    const k0 = await camOf(page)
    for (let i = 1; i <= 8; i++) {
      await sleep(30)
      await f.move({ ...a, x: a.x + (dx * i) / 8, y: a.y + (dy * i) / 8 })
    }
    await sleep(250)
    const k1 = await camOf(page)
    await f.end()
    await sleep(500)
    await settleCam(page)
    return { k0, k1, k2: await camOf(page) }
  }
  await step('터치: 걸린 뒤 한 손가락으로 24px 넘게 옮기면 안 당김', async () => {
    const { page, f, fit } = await pinchSetup()
    const { k0, k1, k2 } = await liftAndDrag(page, f, 60, 40)
    check('(준비) 남은 손가락이 24px 넘게 화면을 옮김', Math.hypot(k1.tx - k0.tx, k1.ty - k0.ty) > 30 && near(k1.s, fit, 1e-6), { k0, k1 })
    check('떼어도 가운데로 안 당김', sameCam(k1, k2, 3) && !(await phoneCentered(page)), { k1, k2 })
  })
  await step('터치: 걸린 뒤 조금(10px) 옮기고 떼면 가운데로', async () => {
    const { page, f } = await pinchSetup()
    const { k1, k2 } = await liftAndDrag(page, f, 8, 6)
    check('(참고 KL9) 24px 안쪽이면 떼면서 가운데로', await phoneCentered(page), { k1, k2, r: await rect(page, item(S.pinch.M)) })
  })
}

// ============================================================ phone
async function gPhone() {
  const b = () => S.phone
  const cam = `${195 - 240 * 0.5},${400 - 208 * 0.5},0.5`
  const rects = (page, sel) => page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom } }))
  const navState = (page) => page.locator('[data-quick-nav]').evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.quickNav, e.disabled || e.getAttribute('aria-disabled') === 'true'])))
  const hits = async (page) => {
    const l = await labels(page)
    const pad = [...(await rects(page, '[data-quick-dir], [data-quick-grip]')), ...(await rects(page, '[data-quick-nav]'))]
    return { n: l.length, hit: l.filter((x) => pad.some((p) => overlap(x, p))).map((x) => ({ text: x.text, wall: x.wall, x: x.x, y: x.y, b: x.b })), pad: await rects(page, '[data-quick-nav]') }
  }

  await step('라벨 · 십자키 · 이전·앞으로', async () => {
    const page = await open({ touch: true, viewport: PHONE })
    const f = await fingers(page)
    await goBoard(page, b(), cam)
    await tapHead(page, b().P)
    const l = await labels(page)
    check('폰: 화면 밖 부모·자식 라벨', fmt(l.map((x) => x.id ?? x.group).sort()) === fmt([b().R, b().C1, b().C2, b().C3].map(String).sort()), l.map((x) => [x.text, x.wall, x.x, x.y, x.r]))
    const bad = l.filter((x) => (x.wall === 'l' && !near(x.x, 0, 0.6)) || (x.wall === 'r' && !near(x.r, PHONE.width, 0.6)))
    check('폰: 왼·오른쪽 벽 간격 0 · 라벨끼리 안 겹침', !bad.length && !pairsOverlap(l).length, { bad, over: pairsOverlap(l) })
    await page.screenshot({ path: `${OUT}/phone-labels.png` })

    await quickHold(page, f)
    check('[이동] 0.4초 누름 = 십자키 + [이전|앞으로]', (await page.locator('[data-quick-pad]').count()) === 1 && (await page.locator('[data-quick-nav]').count()) === 2)
    const s0 = await navState(page)
    check('갈 곳 없으면 둘 다 흐림', s0.back === true && s0.fwd === true, s0)
    await sleep(2000)
    const h0 = await hits(page)
    check('십자키가 켜진 동안 라벨 계속', h0.n > 0, h0)
    check('라벨이 십자키·[이전|앞으로]와 안 겹침', h0.n > 0 && !h0.hit.length, h0)
    await page.screenshot({ path: `${OUT}/phone-quick.png` })

    await page.locator('[data-quick-dir=r]').tap()
    await settleCam(page)
    await sleep(300)
    const s1 = await navState(page)
    check('십자키로 옮긴 뒤 이전만 켜짐', (await onlySel(page, b().C1)) && s1.back === false && s1.fwd === true, { sel: await selected(page), s1 })
    await page.locator('[data-quick-nav=back]').tap()
    await settleCam(page)
    await sleep(300)
    const s2 = await navState(page)
    check('[이전] = 부모 카드, 앞으로만 켜짐', (await onlySel(page, b().P)) && s2.back === true && s2.fwd === false, { sel: await selected(page), s2 })
    await page.locator('[data-quick-nav=fwd]').tap()
    await settleCam(page)
    await sleep(300)
    check('[앞으로] = 폰오른', await onlySel(page, b().C1), await selected(page))

    // 맨 아래로 끌기
    const g = await rect(page, '[data-quick-grip]')
    const from = { x: g.x + g.w / 2, y: g.y + g.h / 2 }
    await f.start(from)
    for (let i = 1; i <= 10; i++) {
      await sleep(20)
      await f.move({ x: from.x, y: from.y + ((PHONE.height - 4 - from.y) * i) / 10 })
    }
    await f.end()
    await sleep(500)
    const row = await rects(page, '[data-quick-nav]')
    const pills = await rects(page, '[data-quick-pill]')
    const bottomUi = await page.evaluate(() =>
      [...document.querySelectorAll('[data-board-ui], button')]
        .filter((e) => !e.closest('[data-quick-pad], [data-board-item], [data-nav-labels]'))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width && r.top > innerHeight - 90)
        .map((r) => ({ x: r.x, y: r.y, r: r.right, b: r.bottom })),
    )
    check('십자키를 맨 아래로 끌어도 [이전|앞으로]가 알약 띠와 안 겹침', row.length === 2 && pills.length === 1 && row.every((n) => n.b <= pills[0].y && !bottomUi.some((u) => overlap(n, u))), { row, pills, bottomUi })
    const h1 = await hits(page)
    check('(맨 아래로 끈 뒤) 라벨이 십자키·[이전|앞으로]와 안 겹침', !h1.hit.length, h1)
    await page.screenshot({ path: `${OUT}/phone-quick-bottom.png` })

    // 화면 아래쪽 자식: 라벨이 아래 벽에 뜨는 자리에서 다시 확인
    await page.locator('[data-quick-nav=back]').tap()
    await settleCam(page)
    await sleep(300)
    const h2 = await hits(page)
    check('(부모 카드로 돌아와) 라벨이 십자키·[이전|앞으로]와 안 겹침', !h2.hit.length, h2)
  })

  await step('터미널 키보드', async () => {
    const t = S.pkb
    const page = await open({ touch: true, viewport: PHONE })
    await goBoard(page, t, `${195 - 120},200,0.5`)
    // 이웃은 몸통을 누름(머리 띠 16px는 터치 보정이 바로 아래 경로 칸으로 옮겨 입력칸이 됨)
    const tapV = async () => {
      const r = await rect(page, item(t.V))
      await page.touchscreen.tap(r.x + r.w * 0.5, r.y + r.h * 0.75)
      await sleep(450)
      await settleCam(page)
    }
    await tapHead(page, t.T.id)
    check('(준비) 터미널 고름 + 부모 라벨', (await onlySel(page, t.T.id)) && (await labelCount(page)) > 0, { sel: await selected(page), l: await labels(page) })
    const c1 = await settleCam(page)
    await tapV()
    check('(준비) 이웃 고름', await onlySel(page, t.V), await selected(page))
    await nav(page, 'PageUp')
    check('(준비) 터미널 -> 이웃 -> 이전으로 = 전 카메라', (await onlySel(page, t.T.id)) && sameCam(await camOf(page), c1), { k: await camOf(page), c1 })
    const sc = await rect(page, `${item(t.T.id)} .xterm-screen`)
    await page.touchscreen.tap(sc.x + 30, sc.y + 40)
    await sleep(300)
    check('(준비) 터미널 입력 포커스', (await focusedUid(page)) === t.T.uid, await focusedUid(page))
    await kbOpen(page)
    const cKb = await camOf(page)
    check('(준비) 키보드가 열려 카메라가 달라짐', !sameCam(cKb, c1, 3), { cKb, c1 })
    check('키보드가 열린 동안 라벨 없음', (await labelCount(page)) === 0, await labels(page))
    await tapHead(page, t.T.id)
    check('키보드 연 채 머리 띠를 눌러도 라벨 없음', (await labelCount(page)) === 0, await labels(page))
    const cKb2 = await settleCam(page)
    await nav(page, 'PageDown')
    check('(준비) 키보드 연 채 이웃으로 감', await onlySel(page, t.V), await selected(page))
    await kbClose(page)
    await sleep(500)
    await nav(page, 'PageUp')
    const back = await camOf(page)
    check('키보드가 열린 동안의 카메라는 카드 기억으로 저장 안 됨', (await onlySel(page, t.T.id)) && sameCam(back, c1) && !sameCam(back, cKb2), { back, c1, cKb: cKb2, memo: await memoOf(page, t.T.id) })
  })
}

// ============================================================ admin
async function gAdmin() {
  const T_ADMIN = 'list@0_0_416_640,ldev@464_0_416_640,lpage@0_768_416_640@@f,lenv@0_864_560_640@@f'
  await step('관리 탁자', async () => {
    const page = await open()
    await page.goto(`${WEB_URL}/admin?t=${encodeURIComponent(T_ADMIN).replace(/%40/g, '@').replace(/%2C/g, ',')}&cam=100,100,1`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    for (const k of ['list', 'ldev']) await page.waitForSelector(item(k), { timeout: 15000, state: 'attached' })
    await sleep(700)
    await settleCam(page)
    await tapHead(page, 'list')
    check('(준비) 목록 카드 고름', await onlySel(page, 'list'), await selected(page))
    check('관리 탁자: 라벨 없음', (await labelCount(page)) === 0 && (await page.locator('[data-nav-labels]').count()) === 0)
    const k0 = await settleCam(page)
    await nav(page, 'ArrowRight')
    const k1 = await camOf(page)
    check('관리 탁자: Shift+화살표 = 오른쪽 카드, 배율 그대로(예전)', (await onlySel(page, 'ldev')) && near(k1.s, k0.s, 0.001) && (await labelCount(page)) === 0, { sel: await selected(page), k0, k1 })
    await nav(page, 'ArrowLeft')
    await nav(page, 'PageUp')
    check('관리 탁자: Shift+PgUp은 아무것도 안 함', await onlySel(page, 'list'), await selected(page))
    await page.keyboard.down('Shift')
    await sleep(500)
    const held = await labelCount(page)
    await page.keyboard.up('Shift')
    check('관리 탁자: Shift 누르는 동안에도 라벨 없음', held === 0, { held })
    const r = await rect(page, '[data-cam-toggle]')
    await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2)
    await page.mouse.down()
    await sleep(600)
    await page.mouse.up()
    await sleep(800)
    check('관리 탁자: 십자키에 [이전|앞으로] 없음', (await page.locator('[data-quick-pad]:not([data-quick-ghost])').count()) === 1 && (await page.locator('[data-quick-nav]').count()) === 0, { pad: await page.locator('[data-quick-pad]').count(), nav: await page.locator('[data-quick-nav]').count() })
    await page.keyboard.press('Escape')
  })
}

// ============================================================
const GROUPS = [
  ['label', '부모·자식 라벨', gLabel],
  ['keys', '포커스 기록·키', gKeys],
  ['memo', '카드별 카메라', gMemo],
  ['fit', '카드 맞춤 걸림', gFit],
  ['phone', '폰', gPhone],
  ['admin', '관리 탁자', gAdmin],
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
  T.A = await env.makeUser('f22chk-a') // 첫 회원 = 관리자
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
  await loginUI(warm, 'f22chk-a')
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
