// F17 시험: 디렉토리 카드 단축키(B) · 설정 창 배치(C) · 모드 키 바꾸기(A) — 약속 = vault REF-shortcuts.md
// 격리 환경(임시 DB + supervisor 5051 + 시험용 worker f4-chk + vite 5062, f4-env.mjs)을 띄우고 끝나면 자기 것만 정리한다. 개발 서버·8013은 안 건드림. f2~f16 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f17-shortcuts.mjs   환경변수: ONLY=dir,set,key · F17_STEPS=D1,K3(그 번호로 시작하는 단계만) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 판정은 앱 상수를 읽지 않고 화면(data-* 속성·카메라)·localStorage·서버 API·터미널이 받은 바이트로만 한다. 스크린샷 = out/f17/
// 헤드리스로 못 보는 것: 실제 한글 IME(합성 isComposing 사건으로 흉내), OS·브라우저가 먼저 가져가는 키(macOS Ctrl+화살표, Windows Alt 메뉴)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, makeFixtures, mkNode, startEnv } from './f4-env.mjs'
import { keyTwice } from './lib.mjs'
import { ERR, FIVE, T, allow, camOf, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { RAW_PY, focusedUid, rawBytes, startRaw, stopRaw, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f17')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 스크린샷만 지움

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const WANT = (process.env.F17_STEPS ?? '').split(',').filter(Boolean)
const T0 = Date.now()

// ===== 결과 =====
const results = []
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
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])

// ===== 창 =====
const CTXS = []
const STATES = {}
const UID = {}
const APIS = {}
const PC = { viewport: { width: 1500, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
async function open(who, { phone = false, viewport, ctx } = {}) {
  let c = ctx
  if (!c) {
    c = await T.browser.newContext({ ...(phone ? PHONE : viewport ? { viewport } : PC), locale: 'ko-KR', storageState: STATES[who] })
    CTXS.push(c)
  }
  const page = watch(await c.newPage(), who)
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
async function step(name, fn, limit = 180_000) {
  if (WANT.length && !WANT.some((k) => name.startsWith(`${k}(`))) return
  console.log(`\n--- ${name}`)
  const HUNG = Symbol('hung')
  const t = Date.now()
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
  }
  await closeAll()
  console.log(`    ${Math.round((Date.now() - t) / 100) / 10}초`)
}

// ===== API =====
const A = () => APIS.a
const must = (m, p, b) => A().must(m, p, b)
const mk = (kind, name, opts) => mkNode(A(), kind, name, opts)
const newBoard = async (name) => (await must('POST', '/boards', { name })).hash
const cardsOf = async (hash) => (await must('GET', `/boards/${hash}`)).cards
const getCard = async (hash, id) => (await cardsOf(hash)).find((c) => c.id === id)
const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
async function mkCard(hash, body, place) {
  const c = await must('POST', `/boards/${hash}/cards`, body)
  await patchCard(c.id, place)
  return c.id
}
async function parkRoot(hash, x = -3000, y = 0) {
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, { x, y })
  return root.id
}
async function dropTerms(hash) {
  for (const c of (await cardsOf(hash)).filter((c) => c.kind === 'terminal')) {
    if (c.processUid) await A().call('POST', `/processes/kill/${c.processUid}`, { force: true })
    await A().call('DELETE', `/cards/${c.id}?all=1`)
  }
}
const settingsOf = async (who = 'a') => (await APIS[who].must('GET', '/settings')).settings
const putSetting = (who, k, v) => APIS[who].must('PUT', `/settings/${k}`, { value: v })

// ===== 화면 =====
const item = (id) => `[data-board-item="${id}"]`
const loc = (page, id) => page.locator(item(id))
async function goBoard(page, hash, cam = '0,0,1', cards = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of cards) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
  await sleep(150)
}
const listReady = (page, id) => loc(page, id).locator('[data-dir-cell], [data-list-empty]').first().waitFor()
// 카드 격자의 상태: 포커스 번호·칸 수·열 수·스크롤·보임·바깥(카드 목록 상자 밖) 스크롤
const grid = (page, id) =>
  loc(page, id).evaluate((el) => {
    const cells = [...el.querySelectorAll('[data-dir-cell]')]
    const i = cells.findIndex((c) => c.hasAttribute('data-focused'))
    let cols = cells.findIndex((c) => c.offsetTop !== cells[0].offsetTop)
    if (cols < 0) cols = cells.length
    const box = el.querySelector('[data-board-scroll]')
    const br = box?.getBoundingClientRect()
    const cr = cells[i]?.getBoundingClientRect()
    let outer = 0
    for (let e = box?.parentElement; e; e = e.parentElement) outer += Math.abs(e.scrollTop) + Math.abs(e.scrollLeft)
    return {
      i, n: cells.length, cols, top: box?.scrollTop ?? null, outer,
      visible: cr ? cr.top >= br.top - 1 && cr.bottom <= br.bottom + 1 : null,
      name: cells[i]?.querySelector('.dg-box > span[title]')?.textContent ?? null,
      checked: cells.filter((c) => c.hasAttribute('data-checked')).length,
    }
  })
const names = (page, id) => loc(page, id).locator('[data-dir-cell]').evaluateAll((els) => els.map((e) => e.querySelector('.dg-box > span[title]')?.textContent))
const cellByName = (page, id, name) => loc(page, id).locator('[data-dir-cell]').filter({ has: page.getByText(name, { exact: true }) }).first()
const crumbs = async (page, id) => (await loc(page, id).locator('[data-crumbs]').innerText()).replace(/\s+/g, '')
const cur = async (page, id) => (await loc(page, id).locator('[data-crumbs] [data-cur]').first().innerText()).trim()
const selected = (page) => page.evaluate(() => [...document.querySelectorAll('[data-board-item][data-board-sel]')].map((e) => Number(e.getAttribute('data-board-item'))).join(','))
// 머리 띠의 제목 오른쪽 빈 곳을 한 번 눌러 고름(두 번 누름 = 카드 맞춤이 되지 않게 사이를 띄움)
async function pick(page, id) {
  await sleep(420)
  const at = await loc(page, id).locator('[data-card-head]').evaluate((head) => {
    const h = head.getBoundingClientRect()
    const t = head.querySelector('[data-card-title]')?.getBoundingClientRect()
    return { x: (t ? t.right : h.x + 40) + 12, y: h.y + h.height / 2 }
  })
  await page.mouse.click(at.x, at.y)
  await waitFor(async () => (await selected(page)) === String(id), 3000)
  // TF: 고른 카드가 가장자리 24px 안이면 350ms 뒤 카메라가 맞춰짐 -> 그 뒤를 기준으로 잼
  await sleep(600)
  await settleCam(page)
}
const press = async (page, key, wait = 70) => {
  await page.keyboard.press(key)
  await sleep(wait)
}
async function presses(page, key, n, wait = 40) {
  for (let i = 0; i < n; i++) await press(page, key, wait)
}
async function hold(page, key, ms = 1050) {
  await page.keyboard.down(key)
  await sleep(ms)
  await page.keyboard.up(key)
  await sleep(250)
}
const sameCam = (a, b) => !!a && !!b && Math.abs(a.s - b.s) < 0.002 && Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1
const UI = () => {
  const q = (s) => document.querySelector(s)
  return {
    cam: !!q('[data-cam-pill]'),
    frame: !!q('[data-cam-frame]'),
    alt: !!q('[data-cam-alt]'),
    sel: !!q('[data-sel-pill]'),
    quick: !!q('[data-quick-pill]'),
    panel: !!q('[data-spot-panel]'),
    gauge: q('[data-hold-gauge]')?.getAttribute('data-hold-gauge') ?? null,
    ready: !!q('[data-hold-ready]'),
  }
}
const ui = (page) => page.evaluate(UI)
const brief = (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v))
const isNormal = (s) => !s.cam && !s.frame && !s.sel && !s.quick && !s.panel && !s.gauge
const isCam = (s) => s.cam && s.frame && s.panel && !s.sel
async function expectUi(page, name, pred, ms = 2500) {
  await waitFor(async () => pred(await ui(page)), ms, 60)
  const s = await ui(page)
  return check(name, pred(s), brief(s))
}
async function eq(name, read, want, ms = 3000) {
  let v
  const ok = await waitFor(async () => fmt((v = await read())) === fmt(want), ms)
  return check(name, !!ok, { 기대: want, 실제: v })
}
async function toNormal(page) {
  for (let i = 0; i < 3 && !isNormal(await ui(page)); i++) {
    await page.keyboard.press('Escape')
    await sleep(350)
  }
}
const goPosts = (page) => {
  const list = []
  page.on('request', (r) => r.method() === 'POST' && /\/api\/cards\/\d+\/go/.test(r.url()) && list.push(r.postData()))
  return list
}

// ===== 장면 =====
let F // 시험 자료
// 폴더 노드: 폴더 18 + 스크립트 5 = 23칸(4열이면 6줄, 마지막 줄 3칸). d01 안에 dd1(그 안 leaf) · s-in.sh
async function folderTree() {
  if (F.tree) return F.tree
  const k = await mk('FOLDER', 'k17', { dev: MAIN })
  for (let i = 1; i <= 18; i++) await mk('FOLDER', `d${String(i).padStart(2, '0')}`, { parent: k })
  for (let i = 1; i <= 5; i++) await mk('SCRIPT', `s${i}.sh`, { parent: k, content: '#!/bin/sh\necho F17-RUN; sleep 20\n' })
  const kids = await must('GET', `/nodes?parentId=${k}`)
  const d01 = kids.find((n) => n.name === 'd01').id
  const dd1 = await mk('FOLDER', 'dd1', { parent: d01 })
  await mk('FOLDER', 'leaf', { parent: dd1 })
  await mk('FOLDER', 'dd2', { parent: d01 })
  return (F.tree = { k, d01, dd1 })
}
// 탁자: 폴더 카드(0,0) · 장비 카드(520,0) · (필요하면) 터미널(0,360)
async function scene(name, { term = false, fpath, root = null } = {}) {
  const tree = await folderTree()
  const hash = await newBoard(name)
  const rootId = await parkRoot(hash, ...(root ?? [-3000, 0]))
  const f = await mkCard(hash, { kind: 'folder', nodeId: tree.k }, { x: 0, y: 0, w: 480, h: 320 })
  const d = await mkCard(hash, { kind: 'device', nodeId: tree.k, instance: T.inst, path: fpath ?? F.work }, { x: 520, y: 0, w: 480, h: 320 })
  const t = term ? await mkTerm(hash, [0, 360, 640, 320]) : null
  return { hash, f, d, t, root: rootId, tree, ids: [f, d, ...(t ? [t.id] : [])] }
}
async function openScene(page, s, cam = '0,0,1') {
  await goBoard(page, s.hash, cam, s.ids)
  await listReady(page, s.f)
  await listReady(page, s.d)
  if (s.t) {
    await page.waitForSelector(`${item(s.t.id)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$|RAW-/.test((await termText(page, s.t.uid)) ?? ''), 12000)
  }
  await sleep(200)
}
let runner = null
async function mkTerm(hash, [x, y, w, h]) {
  if (!runner) {
    const rh = await newBoard('f17-runner')
    const ctx = await T.browser.newContext({ viewport: { width: 800, height: 600 }, storageState: STATES.a })
    runner = await ctx.newPage()
    await runner.goto(`${WEB_URL}/b/${rh}?cam=0,0,1`)
    await runner.waitForSelector('[data-board-host]', { timeout: 20000 })
    await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
    await sleep(1200)
  }
  const sub = T.env.instKey.split('#')[1]
  const r = await runner.evaluate(
    async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [`/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub)}/exec`, { folderId: F.devFolder, cmd: '{WORKER_SHELL}', cwd: F.rawDir, place: { hash, at: { x, y } } }],
  )
  if (r.status !== 200) throw new Error(`터미널 실행 ${r.status} ${fmt(r.body).slice(0, 200)}`)
  await patchCard(r.body.card.id, { x, y, w, h })
  return { id: r.body.card.id, uid: String(r.body.process.uid) }
}
async function clickTerm(page, t) {
  const r = await page.locator(`[data-term-uid="${t.uid}"] .xterm-screen`).boundingBox()
  await page.mouse.click(r.x + 60, r.y + 40)
  await waitFor(async () => (await focusedUid(page)) === t.uid, 3000)
  await sleep(150)
}
async function gotBytes(page, t, action, ms = 500) {
  const before = (await rawBytes(page, t.uid)).length
  await action()
  await sleep(ms)
  return (await rawBytes(page, t.uid)).slice(before).join(' ')
}

// 참고값: 화살표 한 번 -> 다음 그리기까지(ms). 고른 카드에 왼쪽·위를 번갈아 보냄
const arrowCost = (page) =>
  page.evaluate(async () => {
    const t = []
    for (let i = 0; i < 6; i++) {
      const from = performance.now()
      const code = i % 2 ? 'ArrowLeft' : 'ArrowUp'
      document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }))
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
      t.push(Math.round(performance.now() - from))
    }
    return t
  })

// ============================================================ dir: 디렉토리 카드 단축키(B)
// 한 카드의 화살표: 첫 항목 · 좌우(줄 넘김) · 위아래 · 짧은 마지막 줄 · 카드 안 스크롤만(카메라 그대로)
async function arrows(page, s, id, label, cam) {
  for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) {
    await openScene(page, s, cam)
    await pick(page, id)
    const before = await grid(page, id)
    await press(page, key)
    const after = await grid(page, id)
    check(`${label} 포커스 없음 + ${key} = 첫 항목(data-focused)`, before.i === -1 && after.i === 0, { before: before.i, after: after.i })
  }
  const g0 = await grid(page, id)
  const cam0 = await camOf(page)
  const { n, cols } = g0
  const at = async () => (await grid(page, id)).i
  await press(page, 'ArrowRight')
  const r1 = await at()
  await press(page, 'ArrowDown')
  const d1 = await at()
  await press(page, 'ArrowUp')
  const u1 = await at()
  await press(page, 'ArrowUp')
  const u2 = await at()
  await press(page, 'ArrowLeft')
  const l1 = await at()
  await press(page, 'ArrowLeft')
  const l2 = await at()
  check(`${label} 격자(열 ${cols}, 칸 ${n}): 오른쪽 1 -> 아래 1+열 -> 위 1 -> 첫 줄에서 위 = 그대로 -> 왼쪽 0 -> 첫 칸에서 왼쪽 = 그대로`, fmt([r1, d1, u1, u2, l1, l2]) === fmt([1, 1 + cols, 1, 1, 0, 0]), [r1, d1, u1, u2, l1, l2])
  await presses(page, 'ArrowRight', cols - 1)
  const e1 = await at()
  await press(page, 'ArrowRight')
  const e2 = await at()
  await press(page, 'ArrowLeft')
  const e3 = await at()
  check(`${label} 왼쪽·오른쪽은 줄을 넘어감(줄 끝 ${cols - 1} -> ${cols} -> ${cols - 1})`, fmt([e1, e2, e3]) === fmt([cols - 1, cols, cols - 1]), [e1, e2, e3])
  // 마지막 줄이 짧을 때: 바로 윗줄의 끝 칸에서 아래 = 마지막 칸
  const rows = Math.ceil(n / cols)
  const lastLen = n - (rows - 1) * cols
  await presses(page, 'ArrowDown', rows - 2)
  const prev = await grid(page, id)
  await press(page, 'ArrowDown')
  const end = await grid(page, id)
  if (lastLen < cols) check(`${label} 아래 줄이 짧으면 아래 = 마지막 칸(${prev.i} -> ${n - 1})`, prev.i === (rows - 1) * cols - 1 && end.i === n - 1, { prev: prev.i, end: end.i, n, cols })
  else info(`${label} 마지막 줄이 꽉 차 "짧은 줄" 확인 생략(n=${n}, cols=${cols})`)
  await press(page, 'ArrowDown')
  await press(page, 'ArrowRight')
  const stay = await at()
  check(`${label} 마지막 칸에서 아래·오른쪽 = 그대로`, stay === n - 1, { stay, n })
  const low = await grid(page, id)
  check(`${label} 화면 밖 칸 = 카드 안 스크롤(목록 scrollTop > 0, 포커스 칸이 보임)`, low.top > 0 && low.visible === true, { top: low.top, visible: low.visible })
  check(`${label} 카메라 그대로 + 목록 상자 밖은 안 밀림`, sameCam(await camOf(page), cam0) && low.outer === 0, { cam0, cam: await camOf(page), outer: low.outer })
  let hidden = 0
  for (let i = 0; i < rows - 1; i++) {
    await press(page, 'ArrowUp')
    if ((await grid(page, id)).visible !== true) hidden++
  }
  const top = await grid(page, id)
  check(`${label} 위로 되돌아오는 동안 포커스 칸이 늘 보임, 첫 줄에서 scrollTop 0`, hidden === 0 && top.i < cols && top.top === 0 && top.outer === 0, { hidden, i: top.i, top: top.top, outer: top.outer })
  check(`${label} 화살표로 카메라가 움직이지 않음(전체)`, sameCam(await camOf(page), cam0), { cam0, cam: await camOf(page) })
}

async function gDir() {
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 묶음(D7)은 왼쪽 Alt를 이동 모드 키로 씀
  await putSetting('a', 'moveKey', 'AltLeft')
  allow(/status of (400|401|403|404|409)/)
  allow(/net::ERR_ABORTED|net::ERR_FAILED/)

  await step('D1(폴더 카드 화살표)', async () => {
    const s = await scene('f17-d1')
    const page = await open('a')
    for (const [cam, z] of [['0,0,1', '100%'], ['0,0,0.5', '50%']]) await arrows(page, s, s.f, `폴더 ${z}`, cam)
    await openScene(page, s)
    await pick(page, s.f)
    await presses(page, 'ArrowRight', 6)
    await loc(page, s.f).screenshot({ path: `${OUT}/card-folder-focus.png` })
  })

  await step('D2(장비 카드 화살표)', async () => {
    const s = await scene('f17-d2')
    const page = await open('a')
    for (const [cam, z] of [['0,0,1', '100%'], ['0,0,0.5', '50%']]) await arrows(page, s, s.d, `장비 ${z}`, cam)
    await openScene(page, s)
    await pick(page, s.d)
    await presses(page, 'ArrowRight', 3)
    info(`${(await grid(page, s.d)).n}칸에서 화살표 한 번 -> 다음 그리기(ms, 개발 빌드) = ${(await arrowCost(page)).join(', ')}`)
    await openScene(page, s)
    await pick(page, s.d)
    await presses(page, 'ArrowRight', 3)
    await loc(page, s.d).screenshot({ path: `${OUT}/card-device-focus.png` })
    check('고르지 않은 쪽(폴더 카드)은 포커스 없음', (await grid(page, s.f)).i === -1)
  })

  await step('D3(폴더 카드 Ctrl+화살표·Enter)', async () => {
    const s = await scene('f17-d3')
    const page = await open('a')
    const posts = goPosts(page)
    await openScene(page, s)
    await pick(page, s.f)
    const cam0 = await camOf(page)
    const c0 = await crumbs(page, s.f)
    await press(page, 'Control+ArrowLeft', 300)
    await press(page, 'Control+ArrowRight', 500)
    check('방문 기록 없음: Ctrl+왼쪽·오른쪽 = 아무 일 없음(요청 0, 경로 그대로, 카메라 그대로)', posts.length === 0 && (await crumbs(page, s.f)) === c0 && sameCam(await camOf(page), cam0), { posts, c0, now: await crumbs(page, s.f) })

    await press(page, 'ArrowRight')
    await press(page, 'ArrowLeft')
    const first = (await grid(page, s.f)).name
    check('(전제) 첫 칸 = d01', first === 'd01', first)
    await press(page, 'Enter', 200)
    await eq('Enter(폴더) = 카드 안에서 들어감', () => crumbs(page, s.f), `${c0}/d01`)
    await eq('들어간 뒤 포커스 없음 -> 화살표 = 첫 항목', async () => (await press(page, 'ArrowDown'), (await grid(page, s.f)).i), 0)
    await press(page, 'Control+ArrowLeft', 200)
    await eq('Ctrl+왼쪽 = 뒤로', () => crumbs(page, s.f), c0)
    await press(page, 'Control+ArrowRight', 200)
    await eq('Ctrl+오른쪽 = 앞으로', () => crumbs(page, s.f), `${c0}/d01`)
    await press(page, 'Control+ArrowUp', 200)
    await eq('Ctrl+위 = 상위 폴더', () => crumbs(page, s.f), c0)
    await press(page, 'Control+ArrowUp', 200)
    await eq('Ctrl+위(k17 -> 내 루트)', () => crumbs(page, s.f), '기본')
    await listReady(page, s.f)
    await sleep(300)
    const n = posts.length
    await press(page, 'Control+ArrowUp', 600)
    check('최상위(내 루트)에서 Ctrl+위 = 아무 일 없음(요청 0)', posts.length === n && (await crumbs(page, s.f)) === '기본', { posts: posts.slice(n), now: await crumbs(page, s.f) })
    check('Ctrl+화살표 동안 카메라 그대로, 카드 고른 채', sameCam(await camOf(page), cam0) && (await selected(page)) === String(s.f), { sel: await selected(page) })

    // 경로 입력: Ctrl+아래 · Ctrl+L, 입력칸 안 화살표·Enter는 그대로
    const input = loc(page, s.f).locator('[data-path-input] input')
    for (const key of ['Control+ArrowDown', 'Control+l']) {
      await press(page, key, 250)
      check(`${key} = 경로 입력칸 열리고 포커스`, (await input.count()) === 1 && (await input.evaluate((e) => e === document.activeElement)), await input.count())
      await input.fill('k17')
      await sleep(300)
      const before = (await grid(page, s.f)).i
      await input.press('End')
      await input.press('ArrowLeft')
      const caret = await input.evaluate((e) => e.selectionStart)
      await input.press('ArrowUp')
      await input.press('ArrowRight')
      check(`${key} 입력칸 안 화살표 = 글자 커서(칸 포커스 그대로)`, caret === 2 && (await grid(page, s.f)).i === before && (await input.count()) === 1, { caret, before, now: (await grid(page, s.f)).i })
      await input.press('Escape')
      await eq(`${key} 뒤 Esc = 닫기`, () => input.count(), 0)
    }
    await press(page, 'Control+ArrowDown', 250)
    await input.fill('k17/d02')
    await sleep(400)
    await input.press('Enter')
    await eq('입력칸 Enter = 이동(칸 열기 아님)', () => crumbs(page, s.f), '기본/k17/d02')
    // 입력칸을 닫은 뒤 다시 화살표
    await press(page, 'Control+ArrowUp', 300)
    await eq('(복귀) Ctrl+위', () => crumbs(page, s.f), '기본/k17')
    await listReady(page, s.f)
    await sleep(200)

    // 스크립트 Enter = 실행
    const all = await names(page, s.f)
    const si = all.indexOf('s1.sh')
    await press(page, 'ArrowDown')
    await presses(page, 'ArrowRight', si)
    check('(전제) 포커스 = s1.sh', (await grid(page, s.f)).name === 's1.sh', (await grid(page, s.f)).name)
    await press(page, 'Enter', 300)
    const term = await waitFor(async () => (await cardsOf(s.hash)).find((c) => c.kind === 'terminal'), 15000)
    check('Enter(스크립트) = 실행(터미널 카드, 부모 = 폴더 카드)', term && term.parentId === s.f, term && { parentId: term.parentId })
    await sleep(800)
    check('Enter 한 번 = 터미널 하나', (await cardsOf(s.hash)).filter((c) => c.kind === 'terminal').length === 1)
    await dropTerms(s.hash)

    // 마우스로 한 번 눌러 고른 칸 + Enter = 두 번 누르기와 같음
    await openScene(page, s)
    await cellByName(page, s.f, 'd03').locator('.dg-box > span[title]').click()
    await eq('(전제) 마우스 한 번 = d03 고름', async () => (await grid(page, s.f)).name, 'd03')
    await press(page, 'Enter', 200)
    await eq('누른 칸에서 Enter = 들어감', () => crumbs(page, s.f), '기본/k17/d03')
  })

  await step('D4(장비 카드 Ctrl+화살표·Enter)', async () => {
    const s = await scene('f17-d4')
    const page = await open('a')
    const posts = goPosts(page)
    await openScene(page, s)
    await pick(page, s.d)
    const cam0 = await camOf(page)
    await press(page, 'Control+ArrowLeft', 300)
    await press(page, 'Control+ArrowRight', 400)
    check('장비: 기록 없음 Ctrl+왼쪽·오른쪽 = 아무 일 없음', posts.length === 0 && (await cur(page, s.d)) === 'work', { posts, cur: await cur(page, s.d) })
    const focusName = async (name) => {
      const list = await names(page, s.d)
      const want = list.indexOf(name)
      if ((await grid(page, s.d)).i < 0) await press(page, 'ArrowDown')
      let i = (await grid(page, s.d)).i
      while (i < want) await press(page, 'ArrowRight', 40), i++
      while (i > want) await press(page, 'ArrowLeft', 40), i--
      return (await grid(page, s.d)).name
    }
    check('(전제) 포커스 = sub', (await focusName('sub')) === 'sub', (await grid(page, s.d)).name)
    await press(page, 'Enter', 200)
    await eq('장비: Enter(디렉토리) = 들어감', () => cur(page, s.d), 'sub')
    await press(page, 'Control+ArrowLeft', 200)
    await eq('장비: Ctrl+왼쪽 = 뒤로', () => cur(page, s.d), 'work')
    await press(page, 'Control+ArrowRight', 200)
    await eq('장비: Ctrl+오른쪽 = 앞으로', () => cur(page, s.d), 'sub')
    await press(page, 'Control+ArrowUp', 200)
    await eq('장비: Ctrl+위 = 상위', () => cur(page, s.d), 'work')
    check('장비: 카메라 그대로', sameCam(await camOf(page), cam0))
    await must('POST', `/cards/${s.d}/go`, { path: '/' })
    await openScene(page, s)
    await pick(page, s.d)
    const n = posts.length
    await press(page, 'Control+ArrowUp', 600)
    check('장비: 최상위(/)에서 Ctrl+위 = 아무 일 없음(요청 0)', posts.length === n, posts.slice(n))
    await must('POST', `/cards/${s.d}/go`, { path: F.work })

    const input = loc(page, s.d).locator('[data-path-input] input')
    await openScene(page, s)
    await pick(page, s.d)
    for (const key of ['Control+ArrowDown', 'Control+l']) {
      await press(page, key, 250)
      check(`장비: ${key} = 경로 입력칸 포커스`, (await input.count()) === 1 && (await input.evaluate((e) => e === document.activeElement)), await input.count())
      await input.press('ArrowDown')
      await input.press('ArrowLeft')
      check(`장비: ${key} 입력칸 안 화살표 = 칸 포커스 안 생김`, (await grid(page, s.d)).i === -1, (await grid(page, s.d)).i)
      await input.press('Escape')
      await eq(`장비: ${key} Esc = 닫기`, () => input.count(), 0)
    }

    // Enter: 실행 파일 · 글 파일 · 이미지
    for (const [name, want] of [['run.sh', 'terminal'], ['hello.txt', 'terminal'], ['pic.png', 'image']]) {
      await openScene(page, s)
      await pick(page, s.d)
      const got = await focusName(name)
      await press(page, 'Enter', 300)
      const card = await waitFor(async () => (await cardsOf(s.hash)).find((c) => c.kind === want), 15000)
      check(`장비: Enter(${name}) = ${want === 'image' ? '이미지 카드' : '터미널 카드'}(부모 = 장비 카드)`, got === name && card && card.parentId === s.d, { got, card: card && { kind: card.kind, parentId: card.parentId } })
      if (want === 'terminal' && card) {
        const p = (await must('GET', '/processes')).find((x) => x.uid === card.processUid)
        info(`Enter(${name}) 실행 = ${fmt({ cmd: p?.cmd, args: p?.args })}`)
        if (name === 'hello.txt') check('장비: Enter(글 파일) = 편집기로 그 파일', p?.args?.[0] === join(F.work, 'hello.txt'), p)
      }
      await dropTerms(s.hash)
      for (const c of (await cardsOf(s.hash)).filter((c) => c.kind === 'image')) await must('DELETE', `/cards/${c.id}`)
    }
  })

  await step('D5(뒤로 단추를 마우스로 누른 뒤·체크 중 Enter)', async () => {
    const s = await scene('f17-d5')
    const page = await open('a')
    await must('POST', `/cards/${s.f}/go`, { nodeId: s.tree.d01 })
    await must('POST', `/cards/${s.f}/go`, { nodeId: s.tree.dd1 })
    await openScene(page, s)
    await loc(page, s.f).locator('[data-nav=back]').click()
    await eq('(전제) 마우스로 뒤로 -> d01(기록 더 있음)', () => crumbs(page, s.f), '기본/k17/d01')
    await sleep(400)
    const onBtn = () => page.evaluate(() => document.activeElement?.getAttribute('data-nav') ?? document.activeElement?.tagName)
    info(`뒤로를 마우스로 누른 뒤 DOM 포커스 = ${await onBtn()}`)
    await press(page, 'ArrowDown', 120)
    const before = await grid(page, s.f)
    const after = await onBtn()
    await press(page, 'Enter', 700)
    await eq('화살표 뒤 Enter = 포커스한 폴더를 엶(뒤로를 다시 누르지 않음)', () => crumbs(page, s.f), `기본/k17/d01/${before.name}`)
    check('화살표가 단추의 DOM 포커스를 풂', after === 'BODY', after)

    // 장비 카드도 같음
    await must('POST', `/cards/${s.d}/go`, { path: join(F.work, 'sub') })
    await must('POST', `/cards/${s.d}/go`, { path: F.work })
    await openScene(page, s)
    await loc(page, s.d).locator('[data-nav=back]').click()
    await eq('(전제) 장비: 마우스로 뒤로 -> sub', () => cur(page, s.d), 'sub')
    await sleep(400)
    await press(page, 'ArrowDown', 120)
    check('장비: 화살표가 단추의 DOM 포커스를 풂', (await onBtn()) === 'BODY', await onBtn())

    // SK3: 단추를 누른 뒤 Ctrl+위 -> Enter = 뒤로를 다시 누르지 않음
    await openScene(page, s)
    await must('POST', `/cards/${s.f}/go`, { nodeId: s.tree.d01 })
    await must('POST', `/cards/${s.f}/go`, { nodeId: s.tree.dd1 })
    await openScene(page, s)
    await loc(page, s.f).locator('[data-nav=back]').click()
    await waitFor(async () => (await crumbs(page, s.f)) === '기본/k17/d01', 4000)
    await sleep(400)
    await press(page, 'Control+ArrowUp', 900)
    const c1 = await crumbs(page, s.f)
    const foc = await onBtn()
    await press(page, 'Enter', 900)
    const c2 = await crumbs(page, s.f)
    check('뒤로 마우스 -> Ctrl+위 = 상위 폴더, 단추 포커스 풂', c1 === '기본/k17' && foc === 'BODY', { c1, foc })
    check('이어서 Enter = 뒤로를 다시 누르지 않음', c2 === c1, { c1, c2 })

    // 체크 중 Enter = 포커스한 항목 체크 켜고 끄기
    for (const [label, id] of [['폴더', s.f], ['장비', s.d]]) {
      await must('POST', `/cards/${s.f}/go`, { nodeId: s.tree.k })
      await must('POST', `/cards/${s.d}/go`, { path: F.work })
      await openScene(page, s)
      await pick(page, id)
      const posts = goPosts(page)
      await loc(page, id).locator('[data-dir-cell]').first().click({ modifiers: ['Control'] })
      await eq(`${label}: (전제) Ctrl+누름 = 체크 1`, async () => (await grid(page, id)).checked, 1)
      const c0 = await crumbs(page, id)
      await press(page, 'ArrowRight')
      await press(page, 'ArrowRight')
      const g = await grid(page, id)
      await press(page, 'Enter', 250)
      const on = (await grid(page, id)).checked
      await press(page, 'Enter', 700)
      const off = (await grid(page, id)).checked
      check(`${label}: 체크 중 Enter = 그 항목 켜고 끄기(1 -> 2 -> 1), 열기·실행 없음`, g.i === 1 && on === 2 && off === 1 && posts.length === 0 && (await crumbs(page, id)) === c0 && !(await cardsOf(s.hash)).some((c) => c.kind === 'terminal'), { i: g.i, on, off, posts })
    }
  })

  await step('D6(안 받아야 할 때)', async () => {
    const s = await scene('f17-d6', { term: true })
    const page = await open('a')
    await openScene(page, s)
    const both = async () => [(await grid(page, s.f)).i, (await grid(page, s.d)).i]
    const posts = goPosts(page)

    // 고르지 않은 카드
    await sleep(420)
    await page.mouse.click(1300, 700)
    await sleep(250)
    check('(전제) 바탕 누름 = 고른 카드 없음', (await selected(page)) === '', await selected(page))
    await presses(page, 'ArrowDown', 2)
    await press(page, 'Enter')
    check('고른 카드 없음: 화살표·Enter = 아무 일 없음', fmt(await both()) === '[-1,-1]' && posts.length === 0, await both())

    // 터미널 입력 중
    await clickTerm(page, s.t)
    check('(전제) raw 시작', await startRaw(page, s.t.uid))
    const bytes = await gotBytes(page, s.t, async () => {
      await press(page, 'ArrowDown')
      await press(page, 'Enter')
      await press(page, 'Control+ArrowUp')
    })
    check('터미널 입력 중: 화살표·Enter·Ctrl+화살표 = 터미널이 받고 카드 그대로', bytes === '1b 5b 42 0d 1b 5b 31 3b 35 41' && fmt(await both()) === '[-1,-1]' && posts.length === 0, { bytes, both: await both() })
    await pick(page, s.f)
    await page.evaluate((u) => window.__term.handleOf(u).term.focus(), s.t.uid)
    await sleep(200)
    check('(전제) 폴더 카드 고름 + 포커스는 터미널', (await selected(page)) === String(s.f) && (await focusedUid(page)) === s.t.uid, { sel: await selected(page), uid: await focusedUid(page) })
    const bytes2 = await gotBytes(page, s.t, async () => {
      await press(page, 'ArrowDown')
      await press(page, 'Control+ArrowDown')
      await press(page, 'Control+ArrowUp')
    })
    check('고른 카드가 있어도 터미널 입력 중이면 안 받음(Ctrl+아래 포함)', fmt(await both()) === '[-1,-1]' && posts.length === 0 && (await loc(page, s.f).locator('[data-path-input]').count()) === 0 && bytes2.startsWith('1b 5b 42'), { bytes2, both: await both(), input: await loc(page, s.f).locator('[data-path-input]').count() })
    await page.evaluate((u) => window.__term.handleOf(u).term.focus(), s.t.uid)
    await stopRaw(page, s.t.uid)

    // Alt·Shift·Meta 같이
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    await press(page, 'ArrowRight')
    const i0 = (await grid(page, s.f)).i
    const c0 = await crumbs(page, s.f)
    for (const combo of ['Shift+ArrowDown', 'Shift+ArrowRight', 'Alt+ArrowDown', 'Meta+ArrowDown', 'Control+Shift+ArrowRight', 'Control+Alt+ArrowDown', 'Shift+Enter', 'Alt+Enter', 'Control+Enter', 'Meta+Enter']) await press(page, combo, 120)
    await sleep(500)
    check('Alt·Shift·Meta 조합 · Ctrl+Enter = 아무 일 없음', (await grid(page, s.f)).i === i0 && (await crumbs(page, s.f)) === c0 && (await loc(page, s.f).locator('[data-path-input]').count()) === 0 && posts.length === 0, { i0, now: (await grid(page, s.f)).i, sel: await selected(page), posts })

    // 한글 조합 중(isComposing 사건 흉내)
    const fire = (composing) => page.evaluate((c) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', key: 'ArrowRight', isComposing: c, bubbles: true, cancelable: true })), composing)
    await fire(true)
    await sleep(80)
    const c1 = (await grid(page, s.f)).i
    await fire(false)
    await sleep(80)
    check('조합 중(isComposing) = 안 받음(대조: 아니면 받음)', c1 === i0 && (await grid(page, s.f)).i === i0 + 1, { i0, c1, after: (await grid(page, s.f)).i })

    // 메뉴
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    // enter = Enter까지 눌러 봄. MUI 메뉴의 Enter는 메뉴 줄을 고르는 것이라 안 누름
    const menuCase = async (label, openIt, { enter = false } = {}) => {
      await openIt()
      await sleep(400)
      const before = (await grid(page, s.f)).i
      const sel = await selected(page)
      const c0 = await crumbs(page, s.f)
      await press(page, 'ArrowRight', 100)
      await press(page, 'ArrowDown', 100)
      const now = (await grid(page, s.f)).i
      const stillOpen = await page.locator('[role=menu], [data-row]').first().isVisible()
      check(`${label}: 화살표 = 칸 포커스 그대로(메뉴는 열린 채)`, now === before && stillOpen, { before, now, selected: sel, stillOpen })
      if (now !== before) await page.screenshot({ path: `${OUT}/fail-menu-arrows.png` })
      if (enter) {
        await press(page, 'Enter', 700)
        const c1 = await crumbs(page, s.f)
        check(`${label}: Enter = 칸 열기 아님`, c1 === c0, { c0, c1, stillOpen: await page.locator('[data-row]').first().isVisible() })
        if (c1 !== c0) await must('POST', `/cards/${s.f}/go`, { nodeId: s.tree.k })
      }
      await press(page, 'Escape', 400)
    }
    await menuCase('칸 ⋮ 메뉴 열림', async () => {
      await loc(page, s.f).locator('[data-dir-cell]').first().locator('[data-row-menu]').click()
      await page.locator('[role=menu]').waitFor()
    })
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    await menuCase('칸 오른쪽 누름 메뉴 열림', async () => {
      await loc(page, s.f).locator('[data-dir-cell]').nth(1).click({ button: 'right' })
      await page.locator('[role=menu]').waitFor()
    })
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    await menuCase('바탕 메뉴(오른쪽 누름) 열림', async () => {
      await page.mouse.click(1250, 600, { button: 'right' })
      await page.locator('[data-row]').first().waitFor({ state: 'visible' })
    }, { enter: true })
    // 창(설정)
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    await openSettings(page)
    const before = (await grid(page, s.f)).i
    const n0 = posts.length
    await presses(page, 'ArrowRight', 2)
    await press(page, 'Control+ArrowUp', 300)
    check('설정 창 열림: 화살표·Ctrl+화살표 = 아무 일 없음', (await grid(page, s.f)).i === before && posts.length === n0, { before, now: (await grid(page, s.f)).i, posts: posts.slice(n0) })
    await closeSettings(page)

    // 모드
    const modeCase = async (label, enter, pred) => {
      await openScene(page, s)
      await pick(page, s.f)
      await press(page, 'ArrowRight')
      await enter()
      await sleep(300)
      const m = await ui(page)
      check(`(전제) ${label} 진입`, pred(m), brief(m))
      const b = (await grid(page, s.f)).i
      const n = posts.length
      // 모드 안에서 카드를 다시 고를 수 있으면 고른 채로도 확인
      await press(page, 'ArrowRight', 100)
      await press(page, 'ArrowDown', 100)
      await press(page, 'Control+ArrowUp', 300)
      check(`${label}: 화살표·Ctrl+화살표 = 칸 포커스·경로 그대로`, (await grid(page, s.f)).i === b && posts.length === n, { b, now: (await grid(page, s.f)).i, sel: await selected(page), posts: posts.slice(n) })
      await toNormal(page)
    }
    await modeCase('이동 모드', () => page.locator('[data-cam-toggle]').click(), (m) => m.cam)
    await modeCase('선택 모드', () => keyTwice(page, 'Control'), (m) => m.sel)
    await modeCase(
      '간이 이동 모드([이동] 길게)',
      async () => {
        const b = await page.locator('[data-cam-toggle]').boundingBox()
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
        await page.mouse.down()
        await sleep(800)
        await page.mouse.up()
      },
      (m) => m.quick,
    )
  })

  await step('D7(선택 모드 게이지 · Alt+화살표 뒤 바로 화살표)', async () => {
    const s = await scene('f17-d7')
    const page = await open('a')
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    await page.keyboard.down('Control')
    await sleep(80)
    await page.keyboard.press('ArrowLeft')
    await sleep(1000)
    const a = await ui(page)
    await page.keyboard.up('Control')
    await sleep(500)
    const b = await ui(page)
    check('Ctrl+화살표(빠르게) 뒤 누른 채 1초·뗀 뒤 = 게이지·선택 모드 없음', isNormal(a) && isNormal(b), { held: brief(a), after: brief(b) })
    await page.keyboard.down('Control')
    await sleep(400)
    const g = await ui(page)
    await page.keyboard.press('ArrowLeft')
    await sleep(100)
    const h = await ui(page)
    await sleep(900)
    await page.keyboard.up('Control')
    await sleep(500)
    const e = await ui(page)
    check('게이지가 보인 뒤 Ctrl+화살표 = 게이지 사라짐, 떼도 선택 모드 없음', g.gauge === 'sel' && !h.gauge && isNormal(e), { gauge: brief(g), afterKey: brief(h), end: brief(e) })

    // Alt+화살표로 카드 고른 뒤 바로 화살표
    for (const [from, to, key, label] of [[s.d, s.f, 'ArrowLeft', '폴더'], [s.f, s.d, 'ArrowRight', '장비']]) {
      await openScene(page, s)
      await pick(page, from)
      await page.keyboard.down('Alt')
      await sleep(350)
      await page.keyboard.press(key)
      await sleep(100)
      await page.keyboard.up('Alt')
      await sleep(400)
      const sel = await selected(page)
      await press(page, 'ArrowDown')
      check(`Alt+화살표로 ${label} 카드를 고른 뒤 바로 화살표 = 첫 칸`, sel === String(to) && (await grid(page, to)).i === 0, { sel, to, i: (await grid(page, to)).i })
    }
  })

  await step('D8(장비 카드 500개 넘는 폴더에서 계속 아래)', async () => {
    const s = await scene('f17-d8', { fpath: F.many })
    // 다음 쪽 목록은 60초만 보관됨(worker) -> 카드를 넓혀(열 수 늘림) 누르는 횟수를 줄임
    await patchCard(s.d, { x: 520, y: 0, w: 960, h: 320 })
    const page = await open('a')
    await openScene(page, s)
    await pick(page, s.d)
    const cam0 = await camOf(page)
    await press(page, 'ArrowDown')
    const g0 = await grid(page, s.d)
    check('(전제) 첫 쪽 500칸', g0.n === 500, g0.n)
    const t0 = Date.now()
    let bad = 0, last = g0, presses_ = 0
    const end = Date.now() + 120_000
    while (Date.now() < end && presses_ < 400) {
      await page.keyboard.press('ArrowDown')
      presses_++
      await sleep(25)
      if (presses_ % 10 === 0 || presses_ > 80) {
        last = await grid(page, s.d)
        if (last.visible !== true || last.outer !== 0) bad++
        if (last.n === 600 && last.i >= last.n - last.cols) break
      }
    }
    info(`500칸 넘는 목록: 아래 ${presses_}번 ${(Date.now() - t0) / 1000}초(열 ${last.cols}, 상태 읽기 포함, 개발 빌드)`)
    last = await grid(page, s.d)
    check('계속 아래 = 다음 쪽을 읽고 마지막 줄까지(600칸)', last.n === 600 && last.i === 600 - last.cols, { n: last.n, i: last.i, cols: last.cols, presses: presses_, name: last.name })
    await press(page, 'ArrowDown', 150)
    const down = (await grid(page, s.d)).i
    await presses(page, 'ArrowRight', last.cols - 1)
    last = await grid(page, s.d)
    check('마지막 줄에서 아래 = 그대로, 오른쪽으로 600번째 칸(카드 안에 보임)', down === 600 - last.cols && last.i === 599 && last.visible === true, { down, i: last.i, visible: last.visible, name: last.name })
    check('내려가는 동안 포커스 칸이 늘 카드 안에 보임 · 카메라 그대로', bad === 0 && sameCam(await camOf(page), cam0), { bad, cam0, cam: await camOf(page) })
    const cost = await arrowCost(page)
    info(`600칸에서 화살표 한 번 -> 다음 그리기(ms, 개발 빌드) = ${cost.join(', ')}`)
  })

  await step('D9(보기·조작 단계 방문자)', async () => {
    const tree = await folderTree()
    const hash = await newBoard('f17-visit')
    await parkRoot(hash)
    const zone = await must('POST', `/boards/${hash}/zones`, { name: '방문 구역', x: 0, y: 0, w: 1088, h: 448 })
    await must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: UID.b, level: 20 }, { userId: UID.c, level: 10 }] })
    const f = await mkCard(hash, { kind: 'folder', nodeId: tree.k }, { x: 32, y: 64, w: 480, h: 320 })
    const d = await mkCard(hash, { kind: 'device', nodeId: tree.k, instance: T.inst, path: F.work }, { x: 544, y: 64, w: 480, h: 320 })

    const v = await open('c')
    const posts = goPosts(v)
    await goBoard(v, hash, '0,0,1', [f, d])
    await listReady(v, f)
    await pick(v, f)
    const cam0 = await camOf(v)
    const c0 = await crumbs(v, f)
    await press(v, 'ArrowDown')
    await press(v, 'ArrowRight')
    check('보기 방문자: 화살표 = 칸 포커스 이동', (await grid(v, f)).i === 1, (await grid(v, f)).i)
    await press(v, 'Enter', 700)
    for (const k of ['Control+ArrowUp', 'Control+ArrowLeft', 'Control+ArrowRight', 'Control+ArrowDown', 'Control+l']) await press(v, k, 300)
    check('보기 방문자: Enter·Ctrl+화살표·Ctrl+L = 아무 일 없음', (await crumbs(v, f)) === c0 && posts.length === 0 && (await loc(v, f).locator('[data-path-input]').count()) === 0, { c0, now: await crumbs(v, f), posts, input: await loc(v, f).locator('[data-path-input]').count() })
    const sIdx = (await names(v, f)).indexOf('s1.sh')
    await presses(v, 'ArrowRight', sIdx - 1)
    await press(v, 'Enter', 900)
    check('보기 방문자: 스크립트 Enter = 실행 안 함', !(await cardsOf(hash)).some((c) => c.kind === 'terminal'))
    const dOk = await waitFor(async () => (await loc(v, d).locator('[data-dir-cell]').count()) > 0, 4000)
    if (dOk) {
      await pick(v, d)
      const dc0 = await crumbs(v, d)
      await press(v, 'ArrowDown')
      const list = await names(v, d)
      await presses(v, 'ArrowRight', list.indexOf('sub'))
      const got = (await grid(v, d)).name
      await press(v, 'Enter', 700)
      await press(v, 'Control+ArrowUp', 500)
      check('보기 방문자(장비 카드): 화살표만, Enter(폴더)·Ctrl+위 = 아무 일 없음', got === 'sub' && (await crumbs(v, d)) === dc0 && posts.length === 0, { got, dc0, now: await crumbs(v, d), posts })
    } else info('보기 방문자에게는 장비 카드 목록이 안 보임(단계 제한) — 장비 카드 확인 생략')
    check('보기 방문자: 카메라 그대로', sameCam(await camOf(v), cam0))

    // 조작 방문자: 공유 뿌리(k17) 위로는 못 감. 뿌리는 주인이 이동할 때 바뀌므로 d01로 들어가는 것은 방문자가 함
    const o = await open('b')
    const posts2 = goPosts(o)
    await goBoard(o, hash, '0,0,1', [f, d])
    await listReady(o, f)
    await pick(o, f)
    await press(o, 'ArrowDown')
    await press(o, 'Enter', 300)
    await eq('(전제) 조작 방문자: Enter로 d01에 들어감', () => crumbs(o, f), 'k17/d01')
    await listReady(o, f)
    await sleep(300)
    const at1 = await crumbs(o, f)
    await press(o, 'Control+ArrowUp', 300)
    await eq('조작 방문자: Ctrl+위 = 공유 뿌리(k17)까지', () => crumbs(o, f), 'k17')
    await listReady(o, f)
    await sleep(300)
    const n = posts2.length
    await press(o, 'Control+ArrowUp', 800)
    check('조작 방문자: 공유 뿌리에서 Ctrl+위 = 아무 일 없음(요청 0)', posts2.length === n && (await crumbs(o, f)) === 'k17', { at1, now: await crumbs(o, f), posts: posts2.slice(n) })
  })
}

// ============================================================ set: 설정 창 배치(C)
const dlg = (page) => page.locator('[data-dialog="account"]')
async function openSettings(page, touch = false) {
  const tap = (l) => (touch ? l.tap() : l.click())
  await tap(page.locator('[aria-label="계정"]'))
  await tap(page.locator('[role=menu] [data-act="settings"]'))
  await dlg(page).locator('[data-settings]').waitFor({ timeout: 8000 })
  await page.locator('[role=menu]').waitFor({ state: 'detached' })
  await sleep(300)
}
async function closeSettings(page) {
  if (!(await dlg(page).count())) return
  await dlg(page).locator('[data-dialog-btn="close"]').click()
  await dlg(page).waitFor({ state: 'detached' })
}
const scopePick = (page, v) => dlg(page).locator(`[data-scope-pick] [data-value="${v}"]`)
const setScope = async (page, v) => {
  await scopePick(page, v).click()
  await sleep(150)
}
const group = (page, setting) => dlg(page).locator(`[data-setting="${setting}"]`)
const segVals = (page, setting) => group(page, setting).locator('[data-value]').evaluateAll((els) => els.map((e) => e.dataset.value).join(','))
const pressedVals = (page, setting) => group(page, setting).locator('[aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.dataset.value ?? e.textContent).join(','))
const rowOf = (page, setting) => dlg(page).locator('[data-setting-row]').filter({ has: page.locator(`[data-setting="${setting}"]`) })
const hintOf = (page, setting) =>
  rowOf(page, setting).evaluate((row) => {
    const h = row.querySelector('[data-setting-hint]')
    return h ? { tone: h.getAttribute('data-setting-hint'), text: h.textContent, color: getComputedStyle(h).color } : null
  })
const stored = (page, k) => page.evaluate((k) => localStorage.getItem(`nexus.user.settings.${k}`), k)
// 창 내용: 제목 줄과 항목 줄의 순서
const outline = (page) =>
  dlg(page)
    .locator('[data-settings]')
    .evaluate((root) => {
      const out = []
      for (const el of root.children) {
        if (el.matches('[data-fixed-keys]')) continue
        const row = el.matches('[data-setting-row]') ? el : el.querySelector('[data-setting-row]')
        if (row) out.push(row.firstElementChild.firstElementChild.textContent)
        else out.push(`#${el.textContent}`)
      }
      return out
    })
const bodyDark = (page) => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
const paperShot = async (page, name) => {
  await sleep(250)
  await dlg(page).locator('.MuiDialog-paper').screenshot({ path: `${OUT}/${name}.png` })
}
// 가로 넘침: 창 몸통의 scrollWidth, 창 밖으로 나간 요소
const overflow = (page) =>
  dlg(page)
    .locator('.MuiDialog-paper')
    .evaluate((paper) => {
      const p = paper.getBoundingClientRect()
      const c = paper.querySelector('.MuiDialogContent-root')
      const out = [...paper.querySelectorAll('[data-settings] *')].filter((e) => {
        if (e.closest('.MuiSlider-root, .MuiTouchRipple-root')) return false
        const r = e.getBoundingClientRect()
        return r.width && (r.right > p.right + 1 || r.left < p.left - 1)
      })
      // 줄 안에서 이름과 묶음이 겹치는지
      const hit = [...paper.querySelectorAll('[data-setting-row]')].filter((row) => {
        const [name, ...rest] = row.firstElementChild.children
        const nr = name.getBoundingClientRect()
        return rest.some((x) => x.getBoundingClientRect().left < nr.right - 0.5)
      })
      return { sw: c.scrollWidth, cw: c.clientWidth, out: out.slice(0, 5).map((e) => `${e.tagName}.${String(e.className).slice(0, 40)} ${e.textContent.slice(0, 30)}`), overlap: hit.map((e) => e.textContent.slice(0, 30)) }
    })

async function gSet() {
  allow(/status of (400|401|404)/)
  const deskOf = async () => {
    const hash = (await APIS.s.must('POST', '/boards', { name: `f17-set-${Math.random().toString(36).slice(2, 7)}` })).hash
    return hash
  }
  const openDesk = async (page, hash) => {
    await goBoard(page, hash, '0,0,1')
  }

  await step('S1(전환·묶음 순서·안내 글)', async () => {
    const hash = await deskOf()
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    await openDesk(page, hash)
    await openSettings(page)
    await eq('처음 = 모든 기기', async () => [await dlg(page).locator('[data-settings]').getAttribute('data-settings-scope'), await scopePick(page, 'account').getAttribute('aria-pressed'), await scopePick(page, 'browser').getAttribute('aria-pressed')], ['account', 'true', 'false'])
    const want = ['적용할 곳', '#화면', '테마', '메뉴 줄 위치', '#탁자', 'PC 기준 배율', '터치 기준 배율', '#단축키', '이동 모드 키', '선택 모드 키', '아래 알약 키', '고정 단축키', '#터미널늘 이 브라우저에만 적용', '터미널 그리기']
    await eq('묶음 순서: 화면 · 탁자 · 단축키 · 터미널', () => outline(page), want)
    await eq('저장한 적 없는 계정의 기본 키 = 왼쪽 Shift · Ctrl · 왼쪽 Alt', async () => [await keyVal(page, 'moveKey'), await keyVal(page, 'selKey'), await keyVal(page, 'footKey')], ['ShiftLeft', 'Control', 'AltLeft'])
    const order = () => dlg(page).locator('[data-setting]').evaluateAll((els) => els.map((e) => `${e.dataset.setting}:${e.dataset.scope}`).join(' '))
    await eq('모든 기기: 항목마다 한 번(터미널 그리기만 이 브라우저)', order, 'theme:account tileBarAt:account baseZoomPc:account baseZoomTouch:account moveKey:account selKey:account footKey:account termGl:browser')
    await setScope(page, 'browser')
    await eq('이 브라우저만: 같은 항목, PC에선 터치 배율 없음', order, 'theme:browser tileBarAt:browser baseZoomPc:browser moveKey:browser selKey:browser footKey:browser termGl:browser')
    await eq('전환 눌림·안내', async () => [await scopePick(page, 'browser').getAttribute('aria-pressed'), (await dlg(page).locator('[data-settings]').innerText()).includes('계정 설정보다 우선 · 로그아웃하면 지워짐')], ['true', true])
    await setScope(page, 'account')

    const primary = await page.evaluate(() => getComputedStyle(document.querySelector('[data-scope-pick] [aria-pressed="true"]')).backgroundColor)
    const h0 = await hintOf(page, 'theme')
    check('따로 정한 값 없음: 테마 안내 = 기본 글(mid)', h0.tone === 'mid' && h0.text === '터미널 안은 그대로' && h0.color !== primary, h0)

    await setScope(page, 'browser')
    await eq('이 브라우저만 + 안 정함: 계정 값 눌림 + data-via, [계정 따름] 없음', async () => [await pressedVals(page, 'theme'), (await group(page, 'theme').getAttribute('data-via')) !== null, await segVals(page, 'theme')], ['system', true, 'system,light,dark'])
    const viaBg = await group(page, 'theme').locator('[aria-pressed="true"]').evaluate((e) => getComputedStyle(e).backgroundColor)
    check('계정 값 칸 = 연한 색(진한 primary 아님)', viaBg !== primary, { viaBg, primary })

    await group(page, 'theme').locator('[data-value="dark"]').click()
    await eq('이 브라우저만 어둡게: 바로 적용 · [계정 따름]이 맨 앞', async () => [await bodyDark(page), await segVals(page, 'theme'), await pressedVals(page, 'theme')], ['dark', 'inherit,system,light,dark', 'dark'])
    const h1 = await hintOf(page, 'theme')
    check('안내 = "이 브라우저에서 따로 정함 · 계정 값은 시스템"(파란색)', h1.tone === 'on' && h1.text === '이 브라우저에서 따로 정함 · 계정 값은 시스템' && h1.color !== h0.color, h1)
    await eq('계정(서버)은 그대로, localStorage에만', async () => [await settingsOf('s'), await stored(page, 'theme')], [{}, '"dark"'])

    await setScope(page, 'account')
    await eq('모든 기기 + 브라우저 값 있음: 계정 값만 눌림, [계정 따름] 없음', async () => [await pressedVals(page, 'theme'), await segVals(page, 'theme')], ['system', 'system,light,dark'])
    const h2 = await hintOf(page, 'theme')
    check('안내 = "이 브라우저는 따로 정한 값(어둡게)을 쓰는 중"(파란색)', h2.tone === 'on' && h2.text === '이 브라우저는 따로 정한 값(어둡게)을 쓰는 중' && h2.color === h1.color, h2)
    const hint = await rowOf(page, 'theme').evaluate((row) => {
      const h = row.querySelector('[data-setting-hint]').getBoundingClientRect()
      const g = row.querySelector('[data-setting]').getBoundingClientRect()
      const paper = row.closest('.MuiDialog-paper').getBoundingClientRect()
      return { below: h.top >= g.bottom - 0.5, wall: Math.abs(paper.right - g.right) }
    })
    check('안내 글은 줄 아래, 묶음은 창 오른쪽 벽에 붙음', hint.below && hint.wall <= 1.5, hint)
    await group(page, 'theme').locator('[data-value="light"]').click()
    await eq('모든 기기 밝게 = 계정 저장(화면은 이 브라우저 값 어둡게 그대로)', async () => [(await settingsOf('s')).theme, await bodyDark(page)], ['light', 'dark'])
    await setScope(page, 'browser')
    await eq('이 브라우저만 안내의 계정 값도 갱신', async () => (await hintOf(page, 'theme')).text, '이 브라우저에서 따로 정함 · 계정 값은 밝게')
    await group(page, 'theme').locator('[data-value="inherit"]').click()
    await eq('계정 따름 = localStorage 지움 · 계정 값(밝게) 적용 · 계정 값 칸 via', async () => [await stored(page, 'theme'), await bodyDark(page), await pressedVals(page, 'theme'), (await group(page, 'theme').getAttribute('data-via')) !== null, await segVals(page, 'theme')], [null, 'light', 'light', true, 'system,light,dark'])
    await eq('안내가 기본 글로', async () => (await hintOf(page, 'theme')).tone, 'mid')
    await putSetting('s', 'theme', 'system')
  })

  await step('S2(슬라이더·터미널 그리기·고정 단축키)', async () => {
    const hash = await deskOf()
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    await openDesk(page, hash)
    await openSettings(page)
    const range = () => group(page, 'baseZoomPc').locator('input[type=range]')
    const pctText = () => group(page, 'baseZoomPc').locator('[data-zoom-pct]').textContent()
    await range().focus()
    await press(page, 'ArrowRight', 500)
    await eq('모든 기기 슬라이더 = 계정 저장(55)', async () => [(await settingsOf('s')).baseZoomPc, await pctText(), await stored(page, 'baseZoomPc')], [55, '55%', null])
    await setScope(page, 'browser')
    await eq('이 브라우저만 + 안 정함: 계정 값 55 via', async () => [await range().inputValue(), (await group(page, 'baseZoomPc').getAttribute('data-via')) !== null, await segVals(page, 'baseZoomPc')], ['55', true, ''])
    await range().focus()
    await press(page, 'ArrowRight', 500)
    await eq('이 브라우저 슬라이더 = localStorage만(60), 계정 55 그대로', async () => [await stored(page, 'baseZoomPc'), (await settingsOf('s')).baseZoomPc, await pctText(), await segVals(page, 'baseZoomPc')], ['60', 55, '60%', 'inherit'])
    await eq('안내 = 따로 정함 · 계정 값은 55%', async () => (await hintOf(page, 'baseZoomPc')).text, '이 브라우저에서 따로 정함 · 계정 값은 55%')
    await group(page, 'baseZoomPc').locator('[data-value="inherit"]').click()
    await eq('계정 따름 = 55로', async () => [await stored(page, 'baseZoomPc'), await range().inputValue()], [null, '55'])

    // 터미널 그리기: 전환과 상관없이 같음
    await setScope(page, 'account')
    const gl = async () => [await group(page, 'termGl').getAttribute('data-scope'), await segVals(page, 'termGl'), await pressedVals(page, 'termGl')]
    await eq('터미널 그리기(모든 기기 쪽) = 자동 눌림', gl, ['browser', 'inherit,on,off', 'inherit'])
    await group(page, 'termGl').locator('[data-value="off"]').click()
    await eq('모든 기기에서 눌러도 이 브라우저에만 저장', async () => [await stored(page, 'termGl'), 'termGl' in (await settingsOf('s'))], ['"off"', false])
    await setScope(page, 'browser')
    await eq('전환해도 같은 모습(끔)', gl, ['browser', 'inherit,on,off', 'off'])
    await group(page, 'termGl').locator('[data-value="inherit"]').click()
    await setScope(page, 'account')
    await eq('자동으로 되돌림', async () => [await stored(page, 'termGl'), (await gl())[2]], [null, 'inherit'])

    // 고정 단축키 보기/접기
    const btn = dlg(page).locator('[data-act="fixed-keys"]')
    const list = dlg(page).locator('[data-fixed-keys]')
    await eq('고정 단축키 = 처음 접힘', async () => [await btn.getAttribute('aria-expanded'), await list.count(), (await btn.innerText()).trim()], ['false', 0, '보기'])
    await btn.click()
    await sleep(200)
    const text = (await list.innerText()).replace(/\s+/g, ' ')
    check('펼침 = 디렉토리 카드 키(화살표·Enter·Ctrl+좌우·위·아래) + Ctrl+휠', (await btn.getAttribute('aria-expanded')) === 'true' && ['디렉토리 카드를 골랐을 때', '파일 포커스 이동', '포커스한 항목 열기', '뒤로 · 앞으로', '상위 폴더', '경로 입력(Ctrl+L도 같음)', '확대 · 축소', '화면 아래 알약에 포커스했을 때', '옆 알약', '열기(Enter도 같음)', '탁자로 돌아가기(Esc도 같음)'].every((t) => text.includes(t)), text)
    await dlg(page).locator('.MuiDialogContent-root').evaluate((e) => (e.scrollTop = e.scrollHeight))
    await paperShot(page, 'settings-fixed-keys')
    const o = await overflow(page)
    check('PC 창 가로 넘침·겹침 없음', o.sw <= o.cw && !o.out.length && !o.overlap.length, o)
    await setScope(page, 'browser')
    await eq('이 브라우저만 쪽에도 고정 단축키 줄', () => btn.count(), 1)
    if (!(await list.count())) await btn.click()
    await btn.click()
    await eq('다시 누름 = 접힘', () => list.count(), 0)
  })

  await step('S3(스크린샷: 밝게·어둡게 x 모든 기기·이 브라우저만)', async () => {
    const hash = await deskOf()
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    await openDesk(page, hash)
    await openSettings(page)
    for (const [theme, name] of [['light', 'light'], ['dark', 'dark']]) {
      await setScope(page, 'browser')
      await group(page, 'theme').locator(`[data-value="${theme}"]`).click()
      await eq(`(준비) 이 브라우저 테마 = ${name}`, () => bodyDark(page), theme)
      await paperShot(page, `settings-${name}-browser`)
      await setScope(page, 'account')
      await paperShot(page, `settings-${name}-account`)
    }
  })

  await step('S4(폰: 터치 390x844)', async () => {
    const hash = await deskOf()
    await putSetting('s', 'moveKey', 'F8')
    try {
      const page = await open('s', { phone: true })
      await openDesk(page, hash)
      await openSettings(page, true)
      check('(전제) 터치 기기', await page.evaluate(() => matchMedia('(pointer: coarse)').matches))
      for (const [scope, zoom] of [['account', 'baseZoomPc,baseZoomTouch'], ['browser', 'baseZoomTouch']]) {
        await scopePick(page, scope).tap()
        await sleep(200)
        const label = scope === 'account' ? '모든 기기' : '이 브라우저만'
        await eq(`폰 ${label}: 배율 = ${zoom}`, () => dlg(page).locator('[data-setting^="baseZoom"]').evaluateAll((els) => els.map((e) => e.dataset.setting).join(',')), zoom)
        for (const k of ['moveKey', 'selKey', 'footKey']) {
          const h = await hintOf(page, k)
          const segs = await group(page, k).evaluate((g) => [...g.children].map((e) => ({ tag: e.tagName, key: e.getAttribute('data-key'), pressed: e.getAttribute('aria-pressed') })))
          check(`폰 ${label}: ${k} = 보기만(칸 하나, 누름 단추 아님, "키보드가 있는 기기에서 바꿉니다")`, segs.length === 1 && segs[0].tag !== 'BUTTON' && segs[0].pressed === null && h.text === '키보드가 있는 기기에서 바꿉니다', { segs, h: h.text })
          await group(page, k).locator('[data-key]').tap()
          await sleep(150)
          check(`폰 ${label}: ${k} 누름 = 등록 상태 안 됨`, (await group(page, k).locator('[data-capture]').count()) === 0)
        }
        await eq(`폰 ${label}: 계정 값이 보임`, () => group(page, 'moveKey').locator('[data-key]').getAttribute('data-key'), 'F8')
        check(`폰 ${label}: 고정 단축키 줄 없음`, (await dlg(page).locator('[data-act="fixed-keys"]').count()) === 0 && !(await dlg(page).innerText()).includes('고정 단축키'))
        const o = await overflow(page)
        check(`폰 ${label}: 가로 넘침·겹침 없음`, o.sw <= o.cw && !o.out.length && !o.overlap.length, o)
        await paperShot(page, `settings-phone-${scope}`)
      }
      // 따로 정함 + [계정 따름]이 붙은 가장 넓은 줄에서도 안 넘침
      await group(page, 'theme').locator('[data-value="dark"]').tap()
      await group(page, 'tileBarAt').locator('[data-value="bottom"]').tap()
      await group(page, 'baseZoomTouch').locator('input[type=range]').focus()
      await press(page, 'ArrowRight', 300)
      await group(page, 'termGl').locator('[data-value="off"]').tap()
      await sleep(300)
      const o = await overflow(page)
      check('폰 이 브라우저만(네 항목 따로 정함): 가로 넘침·겹침 없음', o.sw <= o.cw && !o.out.length && !o.overlap.length, o)
      await paperShot(page, 'settings-phone-browser-own')
      await scopePick(page, 'account').tap()
      await sleep(200)
      const o2 = await overflow(page)
      check('폰 모든 기기(긴 안내 글): 가로 넘침·겹침 없음', o2.sw <= o2.cw && !o2.out.length && !o2.overlap.length, o2)
      await paperShot(page, 'settings-phone-account-own')
    } finally {
      await putSetting('s', 'moveKey', 'ShiftLeft')
    }
  })
}

// ============================================================ key: 모드 키 바꾸기(A)
const keyBtn = (page, k) => group(page, k).locator('[data-key]')
const keyVal = (page, k) => keyBtn(page, k).getAttribute('data-key')
const serverKeys = async () => {
  const s = await settingsOf('a')
  return [s.moveKey ?? 'ShiftLeft', s.selKey ?? 'Control']
}
// 이 묶음은 "이동 = 왼쪽 Alt" 전제의 옛 시험 -> 값을 명시해 저장. 알약 포커스 키(기본 왼쪽 Alt)는 꺼서 겹치지 않게
const resetKeys = async (move = 'AltLeft', sel = 'Control') => {
  await putSetting('a', 'moveKey', move)
  await putSetting('a', 'selKey', sel)
  await putSetting('a', 'footKey', 'none')
}
// 설정 창에서 직접 눌러 등록(창은 열려 있어야 함)
async function capture(page, k, key) {
  await keyBtn(page, k).click()
  await group(page, k).locator('[data-capture]').waitFor()
  await press(page, key, 300)
}
const longOn = async (page, key, label, pred) => {
  await hold(page, key)
  await expectUi(page, label, pred)
}
const noLong = async (page, key, label) => {
  await page.keyboard.down(key)
  await sleep(450)
  const a = await ui(page)
  await sleep(600)
  await page.keyboard.up(key)
  await sleep(300)
  const b = await ui(page)
  check(label, isNormal(a) && isNormal(b), { held: brief(a), after: brief(b) })
}
const noTwice = async (page, key, label) => {
  await keyTwice(page, key)
  await sleep(500)
  const a = await ui(page)
  check(label, isNormal(a), brief(a))
}
async function dragWith(page, key, from, d) {
  await page.mouse.move(from.x, from.y)
  await page.keyboard.down(key)
  await sleep(60)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(from.x + (d.x * i) / 8, from.y + (d.y * i) / 8)
    await sleep(20)
  }
  await sleep(150)
  const during = await ui(page)
  await page.mouse.up()
  await page.keyboard.up(key)
  await sleep(300)
  return { during, cam: await settleCam(page), after: await ui(page) }
}
async function wheelWith(page, key, at, dy) {
  await page.mouse.move(at.x, at.y)
  await sleep(350)
  await page.keyboard.down(key)
  await sleep(60)
  await page.mouse.wheel(0, dy)
  await sleep(300)
  await page.keyboard.up(key)
  await sleep(300)
  return settleCam(page)
}
async function chordWith(page, key, arrow) {
  await page.keyboard.down(key)
  await sleep(350)
  await page.keyboard.press(arrow)
  await sleep(120)
  await page.keyboard.up(key)
  await sleep(350)
}
const center = async (l) => {
  const b = await l.boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

async function gKey() {
  allow(/status of (400|401|403|404|409)/)

  await step('K1(F8 등록 · 길게·두 번 · Alt 안 됨)', async () => {
    await resetKeys()
    const s = await scene('f17-k1')
    const page = await open('a')
    await openScene(page, s)
    await openSettings(page)
    await eq('(전제) 처음 = 왼쪽 Alt · Ctrl', async () => [await keyVal(page, 'moveKey'), await keyVal(page, 'selKey'), (await keyBtn(page, 'moveKey').innerText()).trim(), (await keyBtn(page, 'selKey').innerText()).trim()], ['AltLeft', 'Control', '왼쪽 Alt', 'Ctrl'])
    await keyBtn(page, 'moveKey').click()
    await eq('칸 누름 = "키를 누르세요…" + 안내 + [취소]·[사용 안 함]', async () => [(await keyBtn(page, 'moveKey').innerText()).trim(), (await hintOf(page, 'moveKey')).text, await segVals(page, 'moveKey')], ['키를 누르세요…', '길게·두 번 누를 키 하나를 누르세요 · Esc = 취소', 'cancel,none'])
    await paperShot(page, 'settings-capture')
    await press(page, 'F8', 300)
    await eq('F8 등록 -> 값·계정 저장', async () => [await keyVal(page, 'moveKey'), await serverKeys()], ['F8', ['F8', 'Control']])
    const h = await hintOf(page, 'moveKey')
    check('F키 안내 "F8 키는 이제 터미널에서 쓸 수 없습니다"', h.text === 'F8 키는 이제 터미널에서 쓸 수 없습니다' && h.tone === 'on', h)
    await closeSettings(page)

    await longOn(page, 'F8', 'F8 길게 = 이동 모드(위치 판)', isCam)
    await longOn(page, 'F8', '위치 판이 열린 동안 F8 길게 = 끔', isNormal)
    await keyTwice(page, 'F8')
    await expectUi(page, 'F8 두 번 = 이동 모드', isCam)
    await sleep(400)
    await keyTwice(page, 'F8')
    await expectUi(page, 'F8 두 번(판 열림) = 끔', isNormal)
    await page.keyboard.down('F8')
    await sleep(450)
    const g = await ui(page)
    await sleep(600)
    const on = await ui(page)
    await page.keyboard.up('F8')
    await sleep(200)
    check('F8 = 게이지 뒤 0.8초에 바로 전환(떼기 전)', g.gauge === 'move' && on.cam && !on.gauge, { at450: brief(g), at1050: brief(on) })
    await toNormal(page)
    await noLong(page, 'Alt', 'Alt 길게 = 아무 일 없음')
    await noTwice(page, 'Alt', 'Alt 두 번 = 아무 일 없음')
    await eq('[이동] 단추 안내에 F8', async () => (await page.locator('[data-cam-toggle]').getAttribute('title')).includes('F8 길게 · 두 번'), true)

    await page.reload()
    await openScene(page, s)
    await longOn(page, 'F8', '새로고침 뒤에도 F8(계정)', isCam)
    await toNormal(page)
    const other = await open('a')
    await openScene(other, s)
    await longOn(other, 'F8', '다른 창(다른 브라우저 상태)에도 F8', isCam)
    await toNormal(other)

    // 열린 다른 창이 새로고침 없이 따라감
    await other.evaluate(() => void (window.__mark = 1))
    await page.bringToFront()
    await openSettings(page)
    await capture(page, 'moveKey', 'F9')
    await eq('(전제) F9 저장', serverKeys, ['F9', 'Control'])
    await closeSettings(page)
    await other.bringToFront()
    await sleep(500)
    await noLong(other, 'F8', '다른 창: 옛 키 F8 = 안 됨(새로고침 없이)')
    await longOn(other, 'F9', '다른 창: 새 키 F9 = 이동 모드(push)', isCam)
    check('다른 창은 새로고침 안 함', await other.evaluate(() => window.__mark === 1))
    await toNormal(other)

    // 이 브라우저만
    await page.bringToFront()
    await openSettings(page)
    await setScope(page, 'browser')
    await eq('이 브라우저만 + 안 정함: 계정 값 F9, via', async () => [await keyVal(page, 'moveKey'), (await group(page, 'moveKey').getAttribute('data-via')) !== null, await segVals(page, 'moveKey')], ['F9', true, ''])
    await capture(page, 'moveKey', 'F7')
    await eq('이 브라우저만 F7: localStorage에만, 계정 F9 그대로, [계정 따름]', async () => [await keyVal(page, 'moveKey'), await stored(page, 'moveKey'), await serverKeys(), await segVals(page, 'moveKey')], ['F7', '"F7"', ['F9', 'Control'], 'inherit'])
    await setScope(page, 'account')
    await eq('모든 기기 쪽은 계정 값 F9 + 파란 안내', async () => [await keyVal(page, 'moveKey'), (await hintOf(page, 'moveKey')).text], ['F9', '이 브라우저는 따로 정한 값(F7)을 쓰는 중'])
    await closeSettings(page)
    await noLong(page, 'F9', '이 브라우저: 계정 키 F9 = 안 됨')
    await longOn(page, 'F7', '이 브라우저: F7 = 이동 모드', isCam)
    await toNormal(page)
    await other.bringToFront()
    await longOn(other, 'F9', '다른 브라우저는 계정 키 F9 그대로', isCam)
    await toNormal(other)
    await page.bringToFront()
    await openSettings(page)
    await setScope(page, 'browser')
    await group(page, 'moveKey').locator('[data-value="inherit"]').click()
    await eq('[계정 따름] = F9로', async () => [await keyVal(page, 'moveKey'), await stored(page, 'moveKey')], ['F9', null])
    await closeSettings(page)
    await longOn(page, 'F9', '계정 따름 뒤 F9 = 이동 모드', isCam)
    await toNormal(page)
  })

  await step('K2(F8+끌기·휠·화살표)', async () => {
    await resetKeys('F8')
    const s = await scene('f17-k2')
    const page = await open('a')
    await openScene(page, s)
    const blank = { x: 1200, y: 600 }
    const c0 = await camOf(page)
    const a = await dragWith(page, 'F8', blank, { x: -120, y: -80 })
    check('F8+끌기(바탕) = 간이 이동 모드로 화면 이동, 떼면 끝', (a.during.cam || a.during.alt) && Math.abs(a.cam.tx - c0.tx + 120) < 4 && Math.abs(a.cam.ty - c0.ty + 80) < 4 && isNormal(a.after), { during: brief(a.during), c0, cam: a.cam, after: brief(a.after) })
    await openScene(page, s)
    const head = await center(loc(page, s.f).locator('[data-card-head]'))
    const x0 = (await getCard(s.hash, s.f)).x
    const onCard = await dragWith(page, 'F8', { x: head.x, y: head.y + 160 }, { x: 0, y: 240 })
    info(`F8+끌기(폴더 카드 몸통) = ${fmt({ during: brief(onCard.during), cam: onCard.cam, card: (await getCard(s.hash, s.f)) && { x: (await getCard(s.hash, s.f)).x, y: (await getCard(s.hash, s.f)).y }, x0 })}`)
    await patchCard(s.f, { x: 0, y: 0 })
    await openScene(page, s)
    const b = await dragWith(page, 'Alt', blank, { x: -120, y: -80 })
    check('Alt+끌기(바탕) = 간이 이동 모드 아님(알약·테두리 없음)', !b.during.cam && !b.during.alt && !b.during.frame && isNormal(b.after), { during: brief(b.during), after: brief(b.after) })

    await openScene(page, s)
    await pick(page, s.f)
    const at = await center(loc(page, s.f).locator('[data-board-scroll]'))
    const k0 = await camOf(page)
    const top0 = (await grid(page, s.f)).top
    const w1 = await wheelWith(page, 'F8', at, 200)
    const top1 = (await grid(page, s.f)).top
    check('F8+휠(고른 카드 위) = 탁자 쪽(카메라 움직임), 카드 안 스크롤 아님', !sameCam(w1, k0) && top1 === top0, { k0, w1, top0, top1 })
    await openScene(page, s)
    await pick(page, s.f)
    const k1 = await camOf(page)
    const w2 = await wheelWith(page, 'Alt', at, 200)
    const top2 = (await grid(page, s.f)).top
    check('Alt+휠(고른 카드 위) = 그냥 휠(카드 안 스크롤, 카메라 그대로)', sameCam(w2, k1) && top2 > 0, { k1, w2, top2 })

    await openScene(page, s)
    await pick(page, s.f)
    await chordWith(page, 'F8', 'ArrowRight')
    check('F8+화살표 = 카드 고르기(폴더 -> 장비)', (await selected(page)) === String(s.d), { sel: await selected(page), d: s.d })
    check('F8+화살표를 떼면 평소 모드', isNormal(await ui(page)), brief(await ui(page)))
    await chordWith(page, 'F8', 'ArrowLeft')
    check('F8+화살표(고른 장비 카드에서 왼쪽) = 폴더 카드, 칸 포커스는 안 움직임', (await selected(page)) === String(s.f) && (await grid(page, s.d)).i === -1, { sel: await selected(page), d: (await grid(page, s.d)).i })
    await chordWith(page, 'Alt', 'ArrowRight')
    check('Alt+화살표 = 카드 고르기 안 됨', (await selected(page)) === String(s.f), await selected(page))
    await openScene(page, s)
    await pick(page, s.f)
    await page.keyboard.down('F8')
    await sleep(60)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.up('F8')
    await sleep(300)
    info(`[관찰] F8을 0.2초 안에 누른 채 화살표(빠른 조합) = 고른 카드 ${await selected(page)}(폴더 ${s.f}, 장비 ${s.d}), 칸 포커스 ${(await grid(page, s.f)).i}`)
    await resetKeys()
    await openScene(page, s)
    await pick(page, s.f)
    const url0 = page.url().split('?')[0]
    await page.keyboard.down('Alt')
    await sleep(60)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.up('Alt')
    await sleep(400)
    info(`[관찰·대조] 기본 키(Alt) 빠른 조합 = 고른 카드 ${await selected(page)}(폴더 ${s.f}, 장비 ${s.d}), 칸 포커스 ${(await grid(page, s.f)).i}, 주소 그대로 ${page.url().split('?')[0] === url0}`)
  })

  await step('K3(터미널에 F8이 안 들어감)', async () => {
    await resetKeys('F8')
    const s = await scene('f17-k3', { term: true })
    const page = await open('a')
    await openScene(page, s)
    await clickTerm(page, s.t)
    check('(전제) raw 시작', await startRaw(page, s.t.uid))
    const keysBtn = loc(page, s.t.id).locator('[data-act="keys"]')
    check('터미널 [탁자 단축키] 안내에 F8', (await keysBtn.getAttribute('title')).includes('F8'), await keysBtn.getAttribute('title'))
    const none = await gotBytes(page, s.t, async () => {
      await press(page, 'F8', 500)
      await page.keyboard.down('F8')
      for (let i = 0; i < 3; i++) await page.keyboard.down('F8') // 자동 반복
      await page.keyboard.up('F8')
    })
    check('F8(한 번·자동 반복) = 터미널에 안 들어감', none === '', none)
    const ctl = await gotBytes(page, s.t, () => press(page, 'F9'))
    check('(대조) 모드 키가 아닌 F9는 터미널이 받음', ctl === '1b 5b 32 30 7e', ctl)
    await hold(page, 'F8')
    await expectUi(page, '터미널 포커스에서 F8 길게 = 이동 모드', isCam)
    check('이동 모드에 든 F8은 터미널에 안 감', (await gotBytes(page, s.t, async () => {}, 100)) === '')
    await longOn(page, 'F8', 'F8로 끔', isNormal)
    await keysBtn.click()
    await eq('(전제) 이 카드 단축키 끔', () => keysBtn.getAttribute('aria-pressed'), 'true')
    await clickTerm(page, s.t)
    const got = await gotBytes(page, s.t, () => press(page, 'F8'))
    check('단축키를 끈 터미널에는 F8이 들어감', got === '1b 5b 31 39 7e', got)
    await keysBtn.click()
    await clickTerm(page, s.t)
    await stopRaw(page, s.t.uid)
  })

  await step('K4(맞바꿈 · 거절·취소 · 사용 안 함 · 기본값)', async () => {
    await resetKeys('F8')
    const s = await scene('f17-k4')
    const page = await open('a')
    await openScene(page, s)
    await openSettings(page)
    const puts = []
    page.on('response', async (r) => {
      if (r.request().method() !== 'PUT' || !r.url().includes('/api/settings/')) return
      const body = await r.json().catch(() => null)
      puts.push({ put: r.url().split('/').pop(), rev: body?.rev, move: body?.settings?.moveKey, sel: body?.settings?.selKey })
    })
    await capture(page, 'selKey', 'F8')
    await sleep(500)
    info(`맞바꿈 때 PUT 응답 순서 = ${puts.map((x) => `${x.put}(rev ${String(x.rev).slice(-7)}, move=${x.move}, sel=${x.sel})`).join(' -> ')}`)
    await eq('다른 모드가 쓰는 키 = 맞바꿈', async () => [await keyVal(page, 'moveKey'), await keyVal(page, 'selKey'), await serverKeys()], ['Control', 'F8', ['Control', 'F8']])
    await eq('맞바꿈 안내', async () => (await hintOf(page, 'selKey')).text, '이동 모드 키와 맞바꿨습니다')
    await closeSettings(page)
    await longOn(page, 'Control', 'Ctrl(이동) 길게 = 이동 모드', isCam)
    await toNormal(page)
    await longOn(page, 'F8', 'F8(선택) 길게 = 선택 모드', (v) => v.sel)
    await toNormal(page)
    await openScene(page, s)
    await longOn(page, 'Control', '(새로고침 뒤) Ctrl(이동) 길게 = 이동 모드', isCam)
    await toNormal(page)
    await longOn(page, 'F8', '(새로고침 뒤) F8(선택) 길게 = 선택 모드', (v) => v.sel)
    await toNormal(page)

    await resetKeys()
    await openScene(page, s)
    await openSettings(page)
    await keyBtn(page, 'moveKey').click()
    for (const key of ['a', '1', 'Space', 'Enter', 'Tab', 'Backspace', 'ArrowDown']) {
      await press(page, key, 150)
      const h = await hintOf(page, 'moveKey')
      check(`거절(입력 키) ${key}`, h.tone === 'err' && h.text.startsWith('입력할 때 쓰는 키라') && (await group(page, 'moveKey').locator('[data-capture]').count()) === 1 && (await dlg(page).count()) === 1, { h, v: await keyVal(page, 'moveKey') })
    }
    for (const key of ['CapsLock', 'AltRight', 'MetaLeft', 'F11', 'F12']) {
      await press(page, key, 150)
      const h = await hintOf(page, 'moveKey')
      check(`거절(시스템 키) ${key}`, h.tone === 'err' && h.text.startsWith('운영체제나 브라우저가 먼저 쓰는 키') && (await group(page, 'moveKey').locator('[data-capture]').count()) === 1, h)
    }
    await press(page, 'Escape', 400)
    await eq('Esc = 등록 취소, 창은 그대로, 값 그대로', async () => [await dlg(page).count(), await group(page, 'moveKey').locator('[data-capture]').count(), await keyVal(page, 'moveKey'), (await hintOf(page, 'moveKey')).tone, await serverKeys()], [1, 0, 'AltLeft', 'mid', ['AltLeft', 'Control']])
    await keyBtn(page, 'moveKey').click()
    await group(page, 'moveKey').locator('[data-value="cancel"]').click()
    await eq('[취소] 단추', async () => [await group(page, 'moveKey').locator('[data-capture]').count(), await keyVal(page, 'moveKey')], [0, 'AltLeft'])
    await keyBtn(page, 'moveKey').click()
    await setScope(page, 'browser')
    await press(page, 'F3', 250)
    check('등록 중 전환을 누르면 등록 끝(다음 키는 안 받음)', (await group(page, 'moveKey').locator('[data-capture]').count()) === 0 && (await stored(page, 'moveKey')) === null, await stored(page, 'moveKey'))
    await setScope(page, 'account')

    for (const [key, note] of [['ShiftLeft', '한글 쌍자음'], ['ShiftRight', '한글 쌍자음'], ['ControlRight', null], ['Insert', '터미널에서 쓸 수 없습니다'], ['Pause', '터미널에서 쓸 수 없습니다'], ['ScrollLock', '터미널에서 쓸 수 없습니다'], ['F1', '터미널에서 쓸 수 없습니다'], ['F10', '터미널에서 쓸 수 없습니다']]) {
      await capture(page, 'moveKey', key)
      const h = await hintOf(page, 'moveKey')
      const v = await keyVal(page, 'moveKey')
      // 선택 키가 Ctrl(좌우 모두)일 때 오른쪽 Ctrl 등록 = 맞바꿈
      const swap = key === 'ControlRight'
      check(`등록 ${key}${note ? ` + 안내 "${note}"` : swap ? '(선택 Ctrl과 겹쳐 맞바꿈)' : ''}`, v === key && (note ? h.text.includes(note) : true) && (!swap || h.text.includes('맞바꿨습니다')), { v, h: h.text, server: await serverKeys() })
    }

    await keyBtn(page, 'moveKey').click()
    await group(page, 'moveKey').locator('[data-value="none"]').click()
    await eq('[사용 안 함]', async () => [await keyVal(page, 'moveKey'), (await keyBtn(page, 'moveKey').innerText()).trim(), (await serverKeys())[0]], ['none', '사용 안 함', 'none'])
    await closeSettings(page)
    await noLong(page, 'Alt', '사용 안 함: Alt 길게 = 아무 일 없음')
    await noLong(page, 'F10', '사용 안 함: 앞 키(F10) = 아무 일 없음')
    await noTwice(page, 'Alt', '사용 안 함: Alt 두 번 = 아무 일 없음')
    await eq('[이동] 단추는 그대로, 안내에서 키 이름 빠짐', async () => (await page.locator('[data-cam-toggle]').getAttribute('title')).startsWith('이동 모드 · '), true)
    await page.locator('[data-cam-toggle]').click()
    await expectUi(page, '사용 안 함이어도 [이동] 단추 = 이동 모드', isCam)
    await toNormal(page)
    await openSettings(page)
    await group(page, 'moveKey').locator('[data-value="default"]').click()
    await eq('[기본값] = 왼쪽 Shift, 단추 사라짐', async () => [await keyVal(page, 'moveKey'), await segVals(page, 'moveKey'), (await serverKeys())[0]], ['ShiftLeft', '', 'ShiftLeft'])
    await group(page, 'footKey').locator('[data-value="default"]').click()
    await eq('아래 알약 키 [기본값] = 왼쪽 Alt', async () => [await keyVal(page, 'footKey'), (await settingsOf('a')).footKey], ['AltLeft', 'AltLeft'])
    await closeSettings(page)
    await longOn(page, 'Shift', '기본값 뒤 Shift 길게 = 이동 모드', isCam)
    await toNormal(page)
  })

  await step('K5(이동 모드 키 = 왼쪽 Ctrl 겹침 규칙)', async () => {
    await resetKeys()
    const s = await scene('f17-k5', { root: [1040, 0] })
    const page = await open('a')
    await openScene(page, s)
    await openSettings(page)
    await capture(page, 'moveKey', 'ControlLeft')
    await eq('왼쪽 Ctrl 등록 -> 선택(Ctrl)과 겹쳐 맞바꿈(선택 = 왼쪽 Alt)', serverKeys, ['ControlLeft', 'AltLeft'])
    await closeSettings(page)

    // 디렉토리 칸 Ctrl+누름 = 여러 개 고르기
    await openScene(page, s)
    await pick(page, s.f)
    await cellByName(page, s.f, 'd02').click({ modifiers: ['Control'] })
    await cellByName(page, s.f, 'd03').click({ modifiers: ['Control'] })
    await sleep(400)
    const m = await ui(page)
    check('Ctrl+누름 = 칸 체크 2(이동 모드 아님)', (await grid(page, s.f)).checked === 2 && isNormal(m), { checked: (await grid(page, s.f)).checked, ui: brief(m) })
    await page.keyboard.press('Escape')
    await sleep(300)

    // Ctrl+끌기 = 복사
    await openScene(page, s)
    await pick(page, s.f) // TF: 끌기 출발 카드를 먼저 고름
    await cellByName(page, s.f, 's2.sh').locator('.dg-box > span[title]').scrollIntoViewIfNeeded()
    await sleep(300)
    const src = await center(cellByName(page, s.f, 's2.sh').locator('.dg-box > span[title]'))
    const dst = await center(cellByName(page, s.f, 'd17').locator('.dg-box > span[title]'))
    const kidsOf = async (name) => {
      const kids = await must('GET', `/nodes?parentId=${s.tree.k}`)
      const t = kids.find((n) => n.name === name)
      return (await must('GET', `/nodes?parentId=${t.id}`)).map((n) => n.name).join(',')
    }
    const cam0 = await camOf(page)
    await page.keyboard.down('Control')
    await page.mouse.move(src.x, src.y)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(src.x + ((dst.x - src.x) * i) / 10, src.y + ((dst.y - src.y) * i) / 10)
      await sleep(30)
    }
    await sleep(900) // 폴더 위에 0.6초 머물러야 넣기
    const chip = (await page.locator('[data-drag-chip]').count()) ? (await page.locator('[data-drag-chip]').innerText()).replace(/\s+/g, ' ') : ''
    await page.mouse.up()
    await page.keyboard.up('Control')
    await waitFor(async () => (await kidsOf('d17')) === 's2.sh', 6000)
    const inSrc = (await must('GET', `/nodes?parentId=${s.tree.k}`)).some((n) => n.name === 's2.sh')
    check('Ctrl+끌기 = 복사(원본 남고 d17에 하나), 화면 안 움직임', (await kidsOf('d17')) === 's2.sh' && inSrc && sameCam(await camOf(page), cam0), { chip, d17: await kidsOf('d17'), inSrc, ui: brief(await ui(page)) })

    // 고른 디렉토리 카드의 Ctrl+화살표 = 카드 것
    await openScene(page, s)
    await pick(page, s.f)
    await press(page, 'ArrowRight')
    await press(page, 'ArrowLeft')
    await press(page, 'Enter', 300)
    await eq('(전제) d01로 들어감', () => crumbs(page, s.f), '기본/k17/d01')
    const holdArrow = async (arrow, ms) => {
      await page.keyboard.down('Control')
      await sleep(ms)
      await page.keyboard.press(arrow)
      await sleep(150)
      await page.keyboard.up('Control')
      await sleep(400)
    }
    for (const ms of [60, 350]) {
      const label = ms < 200 ? '빠르게' : '게이지 뒤'
      await holdArrow('ArrowUp', ms)
      await eq(`폴더 카드 Ctrl+위(${label}) = 상위(카드 고르기 아님)`, async () => [await crumbs(page, s.f), await selected(page), isNormal(await ui(page))], ['기본/k17', String(s.f), true])
      await holdArrow('ArrowLeft', ms)
      await eq(`폴더 카드 Ctrl+왼쪽(${label}) = 뒤로`, async () => [await crumbs(page, s.f), await selected(page)], ['기본/k17/d01', String(s.f)])
      await holdArrow('ArrowRight', ms)
      await eq(`폴더 카드 Ctrl+오른쪽(${label}) = 앞으로`, async () => [await crumbs(page, s.f), await selected(page)], ['기본/k17', String(s.f)])
      await holdArrow('ArrowLeft', ms)
      await eq('(복귀)', () => crumbs(page, s.f), '기본/k17/d01')
    }
    await pick(page, s.d)
    await holdArrow('ArrowUp', 350)
    await eq('장비 카드 Ctrl+위 = 상위(카드 고르기 아님)', async () => [await cur(page, s.d) !== 'work', await selected(page)], [true, String(s.d)])
    await holdArrow('ArrowLeft', 350)
    await eq('장비 카드 Ctrl+왼쪽 = 뒤로', async () => [await cur(page, s.d), await selected(page)], ['work', String(s.d)])
    await holdArrow('ArrowDown', 350)
    check('장비 카드 Ctrl+아래 = 경로 입력', (await loc(page, s.d).locator('[data-path-input]').count()) === 1 && (await selected(page)) === String(s.d), { sel: await selected(page) })
    await page.keyboard.press('Escape')
    await sleep(300)

    // 디렉토리가 아닌 카드(모아 보기)를 고른 때 Ctrl+화살표 = 카드 고르기
    await openScene(page, s)
    await pick(page, s.root)
    await holdArrow('ArrowLeft', 350)
    check('모아 보기 카드 + Ctrl+왼쪽 = 카드 고르기(장비 카드)', (await selected(page)) === String(s.d), { sel: await selected(page), d: s.d })

    // Ctrl+휠 = 확대
    await openScene(page, s)
    await pick(page, s.f)
    const at = await center(loc(page, s.f).locator('[data-board-scroll]'))
    const k0 = await camOf(page)
    const top0 = (await grid(page, s.f)).top
    const w = await wheelWith(page, 'Control', at, -100)
    check('Ctrl+휠(고른 카드 위) = 확대(배율 커짐), 카드 안 스크롤 아님', w.s > k0.s + 0.005 && (await grid(page, s.f)).top === top0, { k0, w })
    check('Ctrl+휠 뒤 떼면 평소 모드', isNormal(await ui(page)), brief(await ui(page)))

    // 전환 때: Ctrl = 뗄 때, Alt = 0.8초에 바로
    await openScene(page, s)
    await page.keyboard.down('Control')
    await sleep(1050)
    const a = await ui(page)
    await page.keyboard.up('Control')
    await sleep(400)
    const b = await ui(page)
    check('왼쪽 Ctrl(이동) = 다 차면 대기, 뗄 때 이동 모드', a.gauge === 'move' && a.ready && !a.cam && isCam(b), { held: brief(a), after: brief(b) })
    await toNormal(page)
    await page.keyboard.down('Alt')
    await sleep(1050)
    const c = await ui(page)
    await page.keyboard.up('Alt')
    await sleep(300)
    check('왼쪽 Alt(선택) = 0.8초에 바로 선택 모드', c.sel && !c.gauge, brief(c))
    await toNormal(page)
    await noLong(page, 'ControlRight', '오른쪽 Ctrl = 아무 일 없음(좌우 구분)')
  })

  await step('K6(관리 탁자)', async () => {
    await resetKeys('F8')
    const page = await open('a')
    await page.goto(`${WEB_URL}/admin?t=&cam=0,0,1`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    await page.waitForSelector(item('list'), { timeout: 15000, state: 'attached' })
    await sleep(800)
    await settleCam(page)
    await hold(page, 'F8')
    await expectUi(page, '관리 탁자: F8 길게 = 이동 모드', (v) => v.cam && v.frame)
    await hold(page, 'F8')
    await expectUi(page, '관리 탁자: F8 길게 = 끔', isNormal)
    await noLong(page, 'Alt', '관리 탁자: Alt 길게 = 아무 일 없음')
    const ring = () => page.evaluate(() => [...document.querySelectorAll('[data-board-item][data-board-sel]')].map((e) => e.getAttribute('data-board-item')).join(','))
    const cards = await page.locator('[data-board-item]').count()
    check('(전제) 처음에 고른 카드 없음', (await ring()) === '', await ring())
    // 목록 카드가 화면 가운데의 어느 쪽에 있는지 모르므로 네 방향을 차례로
    const dirs = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown']
    for (const d of dirs) await chordWith(page, 'Alt', d)
    check('관리 탁자: Alt+화살표(네 방향) = 안 고름', (await ring()) === '', await ring())
    let got = ''
    for (const d of dirs) {
      await chordWith(page, 'F8', d)
      if ((got = await ring())) break
    }
    check('관리 탁자: F8+화살표 = 카드 고르기', !!got, { got, cards })
  })

  await step('K7(키를 바꿔도 위치 판 글자 키가 그대로)', async () => {
    await resetKeys('F8')
    const s = await scene('f17-k7', { term: true })
    const page = await open('a')
    await openScene(page, s)
    const spots = () => page.evaluate((h) => Object.keys(JSON.parse(localStorage.getItem('nexus.user.desk.camSpots') ?? '{}')[h] ?? {}).sort().join(), s.hash)
    await clickTerm(page, s.t)
    check('(전제) raw 시작', await startRaw(page, s.t.uid))
    const bytes0 = (await rawBytes(page, s.t.uid)).length
    await hold(page, 'F8')
    await expectUi(page, '(전제) 위치 판 열림', isCam)
    await press(page, 'KeyA', 300)
    await eq('판에서 A = 등록', spots, 'A')
    await resetKeys('F9')
    await sleep(700)
    await press(page, 'KeyB', 300)
    await eq('판이 열린 채 모드 키를 바꾼 뒤 B = 등록(판이 그대로 받음)', spots, 'A,B')
    check('판은 열린 채', isCam(await ui(page)), brief(await ui(page)))
    await hold(page, 'F9')
    await expectUi(page, '새 키 F9 길게 = 끔', isNormal)
    await hold(page, 'F9')
    await expectUi(page, 'F9 길게 = 다시 켬', isCam)
    await resetKeys('AltLeft', 'F8')
    await sleep(700)
    await press(page, 'KeyC', 300)
    await eq('선택 키까지 바꾼 뒤에도 C = 등록', spots, 'A,B,C')
    await hold(page, 'F8')
    await expectUi(page, '위치 판이 열린 동안 F8(선택 키) 길게 = 선택 모드', (v) => v.sel && !v.panel)
    check('그동안 터미널이 받은 글자 없음', (await rawBytes(page, s.t.uid)).length === bytes0, (await rawBytes(page, s.t.uid)).slice(bytes0).join(' '))
    await toNormal(page)
    await clickTerm(page, s.t)
    await stopRaw(page, s.t.uid)
  })
  await resetKeys()
}

// ===== 실행 =====
const GROUPS = [
  ['dir', '디렉토리 카드 단축키(B)', gDir],
  ['set', '설정 창 배치(C)', gSet],
  ['key', '모드 키 바꾸기(A)', gKey],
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

async function loginState(name) {
  const ctx = await T.browser.newContext()
  const r = await ctx.request.post(`${WEB_URL}/api/users/session`, { data: { identification: name, password: PW } })
  if (r.status() !== 200) throw new Error(`로그인 ${name}: ${r.status()}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}

try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  for (const key of ['a', 'b', 'c', 's']) {
    APIS[key] = await env.makeUser(`f17-${key}`) // a = 첫 회원(관리자·장비 주인)
    UID[key] = APIS[key].uid
  }
  T.A = APIS.a
  T.inst = await env.startWorker(APIS.a)
  console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)
  const fx = makeFixtures(env)
  const rawDir = join(env.fx, 'f17')
  mkdirSync(rawDir, { recursive: true })
  writeFileSync(join(rawDir, 'raw.py'), RAW_PY)
  F = { work: fx.work, many: fx.many, rawDir, devFolder: await mkNode(APIS.a, 'FOLDER', 'f17-dev', { dev: MAIN }), tree: null }

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  for (const key of ['a', 'b', 'c', 's']) STATES[key] = await loginState(`f17-${key}`)
  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await T.browser.newContext({ ...PC, storageState: STATES.a })
  const wp = await warm.newPage()
  for (const path of ['/', '/admin', '/']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1500)
  }
  await warm.close()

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
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(일부러 낸 실패 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  console.log(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await runner?.context().close().catch(() => {})
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    let left = []
    await waitFor(() => !(left = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !left.length && !T.env.leftPids?.length, { children: left, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

const groups = [...new Set(results.map((r) => r.group))]
console.log('\n묶음 | 항목 | 통과 | 실패')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${r.filter((x) => x.status === 'PASS').length} | ${r.filter((x) => x.status === 'FAIL').length}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${results.length - fails.length} · 실패 ${fails.length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 500) : ''}`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
