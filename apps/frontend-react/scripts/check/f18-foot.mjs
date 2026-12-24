// F18 시험: 아래 알약 포커스(왼쪽 Alt) · 메뉴·알림 패널 화살표 · 이동 모드 기본 키 = 왼쪽 Shift · 설정 "아래 알약 키" — 약속 = vault REF-pill-focus.md
// 격리 환경(임시 DB + supervisor 5051 + 시험용 worker f4-chk + vite 5062, f4-env.mjs). 개발 서버·8013은 안 건드림. 다른 화면 시험과 동시에 돌리지 않음
// 실행: node scripts/check/f18-foot.mjs   환경변수: ONLY=enter,exit,menu,bell,dir,roles,keys,set · F18_STEPS=E1,B3(그 번호로 시작하는 단계만) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 판정은 앱 상수를 읽지 않고 화면(data-* 속성·DOM 포커스·카메라)·서버 API·localStorage·터미널이 받은 바이트로만 한다. 스크린샷 = out/f18/
// 헤드리스로 못 보는 것: 실제 Alt+Tab(창 blur 사건으로 흉내) · Windows Alt 메뉴 · 한글 IME
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB, MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { psql } from './f2-env.mjs'
import { ERR, FIVE, T, allow, camOf, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { RAW_PY, focusedUid, rawBytes, startRaw, termText } from './f6-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f18')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f))

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const WANT = (process.env.F18_STEPS ?? '').split(',').filter(Boolean)
const T0 = Date.now()

// 두 PNG의 색 차이 중 가장 큰 값(0~255), 크기가 다르면 255
const pixelGap = (page, a, b) => page.evaluate(async (urls) => {
  const [x, y] = await Promise.all(urls.map(async (u) => {
    const img = new Image()
    img.src = u
    await img.decode()
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d')
    c.drawImage(img, 0, 0)
    return c.getImageData(0, 0, img.width, img.height)
  }))
  if (x.width !== y.width || x.height !== y.height) return 255
  return x.data.reduce((m, v, i) => Math.max(m, Math.abs(v - y.data[i])), 0)
}, [a, b].map((p) => `data:image/png;base64,${p.toString('base64')}`))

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
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 900) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
const info = (text) => console.log(`NOTE  [${GROUP}] ${text}`)
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])

// ===== 창 =====
const CTXS = []
const STATES = {}
const APIS = {}
const PC = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
async function open(who, { phone = false, viewport, state } = {}) {
  const c = await T.browser.newContext({ ...(phone ? PHONE : viewport ? { viewport } : PC), locale: 'ko-KR', storageState: state ?? STATES[who] })
  CTXS.push(c)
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
async function step(name, fn, limit = 200_000) {
  if (WANT.length && !WANT.some((k) => name.startsWith(`${k}(`))) return
  console.log(`\n--- ${name}`)
  const HUNG = Symbol('hung')
  const t = Date.now()
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 6).join(' / '))
  }
  await closeAll()
  console.log(`    ${Math.round((Date.now() - t) / 100) / 10}초`)
}

// ===== API =====
const A = () => APIS.a
const must = (m, p, b) => A().must(m, p, b)
const newBoard = async (name, who = 'a') => (await APIS[who].must('POST', '/boards', { name })).hash
const cardsOf = async (hash, who = 'a') => (await APIS[who].must('GET', `/boards/${hash}`)).cards
const patchCard = (id, body, who = 'a') => APIS[who].must('PATCH', `/cards/${id}`, body)
async function mkCard(hash, body, place, who = 'a') {
  const c = await APIS[who].must('POST', `/boards/${hash}/cards`, body)
  await patchCard(c.id, place, who)
  return c.id
}
async function parkRoot(hash, who = 'a') {
  const root = (await cardsOf(hash, who)).find((c) => c.kind === 'root')
  await patchCard(root.id, { x: -3000, y: 0 }, who)
}
const settingsOf = async (who) => (await APIS[who].must('GET', '/settings')).settings
const putSetting = (who, k, v) => APIS[who].must('PUT', `/settings/${k}`, { value: v })
const putKeys = async (who, move, sel, foot) => {
  await putSetting(who, 'moveKey', move)
  await putSetting(who, 'selKey', sel)
  await putSetting(who, 'footKey', foot)
}
const serverKeys = async (who) => {
  const s = await settingsOf(who)
  return { move: s.moveKey ?? null, sel: s.selKey ?? null, foot: s.footKey ?? null }
}

// 받은 알림을 DB에 바로 넣음. list = 오래된 것부터 [{title, link}]
function addInbox(who, list) {
  const uid = APIS[who].uid, from = APIS.b.uid
  const q = (s) => String(s).replace(/'/g, "''")
  const values = list.map((it, i) => `(${uid}, ${from}, 'f18-b', '${q(it.title)}', '${q(it.body ?? '본문 ' + it.title)}', '${q(it.link ?? '')}', NOW() - interval '${list.length - i} seconds')`)
  psql(`INSERT INTO push_inbox (user_id, sender_id, sender_name, title, body, link, created_at) VALUES ${values.join(',')}`, DB)
}
const clearInbox = (who) => APIS[who].call('DELETE', '/push/inbox')
const num = (i) => String(i).padStart(2, '0')
const many = (n, prefix = '알림') => Array.from({ length: n }, (_, i) => ({ title: `${prefix} ${num(i + 1)}` }))

// ===== 화면 =====
const UI = () => {
  const q = (s) => document.querySelector(s)
  const a = document.activeElement
  const stop = a?.closest('[data-foot-stop]')
  const it = a?.closest('[role="menuitem"]')
  return {
    on: !!q('[data-foot-on]'),
    at: stop ? (stop.hasAttribute('data-push-bell') ? 'bell' : (stop.closest('[data-corner-pill]')?.getAttribute('data-corner-pill') ?? '?')) : null,
    item: it ? it.textContent.replace(/\s+/g, ' ').trim() : null,
    menu: [...document.querySelectorAll('[role="menu"]')].filter((m) => m.getClientRects().length).length,
    panel: !!q('[data-push-panel]'),
    inPanel: !!a?.closest('[data-push-panel]'),
    cam: !!q('[data-cam-pill]'),
    spot: !!q('[data-spot-panel]'),
    sel: !!q('[data-sel-pill]'),
    quick: !!q('[data-quick-pill]'),
    gauge: q('[data-hold-gauge]')?.getAttribute('data-hold-gauge') ?? null,
    label: q('[data-hold-gauge]')?.textContent ?? null,
    ready: !!q('[data-hold-ready]'),
    term: a?.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? null,
    body: a === document.body,
  }
}
const ui = (page) => page.evaluate(UI)
const brief = (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v))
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
const off = (s) => !s.on && !s.at && !s.menu && !s.panel
const press = async (page, key, wait = 90) => {
  await page.keyboard.press(key)
  await sleep(wait)
}
async function presses(page, key, n, wait = 60) {
  for (let i = 0; i < n; i++) await press(page, key, wait)
}
async function hold(page, key, ms = 1050) {
  await page.keyboard.down(key)
  await sleep(ms)
  await page.keyboard.up(key)
  await sleep(350)
}
async function twice(page, key = 'Alt') {
  await page.keyboard.press(key)
  await sleep(100)
  await page.keyboard.press(key)
  await sleep(450)
}
// 알약 포커스로 들어감(두 번 누름)
async function enter(page) {
  await twice(page)
  await waitFor(async () => (await ui(page)).on, 2000)
}
const ORDER = ['l', 'bell', 'r']
async function toAt(page, want) {
  for (let i = 0; i < 4; i++) {
    const at = (await ui(page)).at
    if (at === want) return true
    await press(page, ORDER.indexOf(at) < ORDER.indexOf(want) ? 'ArrowRight' : 'ArrowLeft', 90)
  }
  return false
}
// 메뉴에서 그 항목까지 ↑(메뉴는 맨 아래부터 열리고 맨 위에서 멈춤). 두 글자 이름은 통째로 같아야 함
async function toItem(page, text) {
  const hit = (v) => v === text || (text.length > 2 && !!v?.includes(text))
  for (let i = 0; i < 20; i++) {
    if (hit((await ui(page)).item)) return true
    await press(page, 'ArrowUp', 60)
  }
  info(`메뉴 항목 "${text}"을 못 찾음`)
  return false
}
async function openMenu(page, at) {
  await enter(page)
  await toAt(page, at)
  await press(page, 'ArrowUp', 500)
}
async function openPanel(page) {
  await enter(page)
  await toAt(page, 'bell')
  await press(page, 'ArrowUp', 100)
  await page.waitForSelector('[data-push-panel]', { timeout: 5000 })
  await sleep(800)
}
const rings = (page) => page.evaluate(() => [...document.querySelectorAll('[data-foot-stop]')].filter((e) => e.getClientRects().length).map((e) => (getComputedStyle(e).boxShadow === 'none' ? 0 : 1)).join(''))
const item = (id) => `[data-board-item="${id}"]`
const selected = (page) => page.evaluate(() => [...document.querySelectorAll('[data-board-item][data-board-sel]')].map((e) => e.getAttribute('data-board-item')).join(','))
const sameCam = (a, b) => !!a && !!b && Math.abs(a.s - b.s) < 0.002 && Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1
const goPosts = (page) => {
  const list = []
  page.on('request', (r) => r.method() === 'POST' && /\/api\/cards\/\d+\/go/.test(r.url()) && list.push(r.postData()))
  return list
}
async function goBoard(page, hash, cam = '0,0,1', cards = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  await page.waitForSelector('[data-push-bell]', { timeout: 15000 })
  for (const id of cards) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
  await sleep(700) // 설정·탁자 목록·알림 수가 옴
}

// 터미널이 왼쪽으로 밀려 나가게 휠로 옮김(포커스는 그대로). 휠이 한 번에 안 먹을 때가 있어 밀릴 때까지
async function pushOut(page) {
  await page.mouse.move(300, 620)
  await sleep(250)
  for (let i = 0; i < 12; i++) {
    if ((await loc(page, M.t.id).boundingBox()).x < -100) break
    await page.mouse.wheel(200, 0)
    await sleep(350)
  }
  return settleCam(page)
}

// ===== 폴더 카드 =====
const loc = (page, id) => page.locator(item(id))
const listReady = (page, id) => loc(page, id).locator('[data-dir-cell], [data-list-empty]').first().waitFor()
const gridAt = (page, id) => loc(page, id).evaluate((el) => [...el.querySelectorAll('[data-dir-cell]')].findIndex((c) => c.hasAttribute('data-focused')))
const crumbs = async (page, id) => (await loc(page, id).locator('[data-crumbs]').innerText()).replace(/\s+/g, '')
async function pick(page, id) {
  await sleep(420)
  const at = await loc(page, id).locator('[data-card-head]').evaluate((head) => {
    const h = head.getBoundingClientRect()
    const t = head.querySelector('[data-card-title]')?.getBoundingClientRect()
    return { x: (t ? t.right : h.x + 40) + 12, y: h.y + h.height / 2 }
  })
  await page.mouse.click(at.x, at.y)
  await waitFor(async () => (await selected(page)) === String(id), 3000)
  await sleep(120)
}

// ===== 장면: 폴더 카드 + 터미널(raw) =====
let M // { hash, f, t: {id, uid}, ids }
let H2 // 둘째 탁자
let F // 시험 자료
let runner = null
async function mkTerm(hash, [x, y, w, h]) {
  if (!runner) {
    const rh = await newBoard('f18-runner')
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
async function openMain(page, cam = '0,0,1') {
  await goBoard(page, M.hash, cam, M.ids)
  await listReady(page, M.f)
  await page.waitForSelector(`${item(M.t.id)} .xterm`, { timeout: 15000, state: 'attached' })
  await waitFor(async () => /f4\$|RAW-/.test((await termText(page, M.t.uid)) ?? ''), 12000)
  await sleep(200)
}
async function clickTerm(page) {
  const r = await page.locator(`[data-term-uid="${M.t.uid}"] .xterm-screen`).boundingBox()
  await page.mouse.click(r.x + 60, r.y + 200)
  await waitFor(async () => (await focusedUid(page)) === M.t.uid, 3000)
  await sleep(200)
}
const inTerm = async (page) => (await focusedUid(page)) === M.t.uid
async function gotBytes(page, action, ms = 500) {
  const before = (await rawBytes(page, M.t.uid)).length
  await action()
  await sleep(ms)
  return (await rawBytes(page, M.t.uid)).slice(before).join(' ')
}
// 포커스가 터미널에 있고 친 글자가 그 터미널에 들어감
async function backInTerm(page, name) {
  await waitFor(() => inTerm(page), 2000)
  const at = await inTerm(page)
  const got = await gotBytes(page, () => press(page, 'z'), 400)
  return check(name, at && got === '7a', { focused: at, got, ui: brief(await ui(page)) })
}
const BLANK = { x: 300, y: 620 }

// ============================================================ enter: 들어가기 · 안 켜짐
async function gEnter() {
  await step('E1(길게 0.8초 · 게이지 · 다시 길게)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    const got = await gotBytes(page, async () => {
      await page.keyboard.down('Alt')
      await sleep(80)
      const a = await ui(page)
      await sleep(320)
      const b = await ui(page)
      await sleep(250)
      const c = await ui(page)
      await sleep(400)
      const d = await ui(page)
      await page.keyboard.up('Alt')
      await sleep(400)
      const e = await ui(page)
      check('0.1초 = 게이지 없음·안 켜짐', !a.gauge && !a.on, brief(a))
      check('0.4초 = 게이지(foot, "아래 알약으로") · 아직 안 켜짐', b.gauge === 'foot' && b.label.includes('아래 알약으로') && !b.on, brief(b))
      check('0.65초 = 아직 안 켜짐', c.gauge === 'foot' && !c.on, brief(c))
      check('1.05초 = 떼기 전에 켜짐(왼쪽 알약에 포커스, 게이지 없음)', d.on && d.at === 'l' && !d.gauge, brief(d))
      check('뗀 뒤에도 켜진 채, 메뉴·패널은 안 열림', e.on && e.at === 'l' && !e.menu && !e.panel, brief(e))
    })
    check('그동안 터미널이 받은 바이트 없음', got === '', got)
    await page.screenshot({ path: `${OUT}/foot-on.png` })
    await page.keyboard.down('Alt')
    await sleep(450)
    const g = await ui(page)
    await sleep(600)
    const h = await ui(page)
    await page.keyboard.up('Alt')
    await sleep(350)
    check('켜진 채 다시 길게: 게이지 "탁자로 돌아가기" -> 0.8초에 꺼짐', g.gauge === 'foot' && g.label.includes('탁자로 돌아가기') && g.on && !h.on && !h.gauge, { at450: brief(g), at1050: brief(h) })
    await backInTerm(page, '길게로 돌아온 뒤 원래 터미널에 글자가 들어감')
  })

  await step('E2(두 번)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await page.keyboard.press('Alt')
    await sleep(100)
    check('첫 번째만으로는 안 켜짐', !(await ui(page)).on)
    await page.keyboard.press('Alt')
    await expectUi(page, 'Alt 두 번 = 왼쪽 알약에 포커스', (s) => s.on && s.at === 'l')
    await sleep(400)
    await press(page, 'Alt', 500)
    await expectUi(page, 'Alt 한 번 = 꺼짐', off)
    await backInTerm(page, '돌아온 터미널에 글자가 들어감')
  })

  await step('E3(한 번 · 0.3~0.7초에 뗌 · 느린 두 번)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    const got = await gotBytes(page, async () => {
      await press(page, 'Alt', 700)
      check('Alt 한 번 = 안 켜짐', !(await ui(page)).on, brief(await ui(page)))
      for (const ms of [300, 450, 650]) {
        await hold(page, 'Alt', ms)
        await sleep(700)
        const s = await ui(page)
        check(`${ms / 1000}초에 뗌 = 안 켜짐·게이지 없음`, !s.on && !s.gauge, brief(s))
      }
      await press(page, 'Alt', 500)
      await press(page, 'Alt', 500)
      check('0.5초 간격 두 번 = 안 켜짐', !(await ui(page)).on, brief(await ui(page)))
      await sleep(500)
      await hold(page, 'Alt', 450)
      await press(page, 'Alt', 500)
      check('게이지까지 눌렀다 뗀 것 + 한 번 = 두 번으로 안 셈', !(await ui(page)).on, brief(await ui(page)))
    })
    check('터미널이 받은 바이트 없음 + 포커스 그대로', got === '' && (await inTerm(page)), got)
  })

  await step('E4(Alt+Tab: 창 blur 흉내)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    const blur = () => page.evaluate(() => window.dispatchEvent(new Event('blur')))
    for (const at of [80, 450]) {
      await page.keyboard.down('Alt')
      await sleep(at)
      await blur()
      await sleep(1100)
      const s = await ui(page)
      await page.keyboard.up('Alt')
      await sleep(500)
      check(`Alt 누르고 ${at / 1000}초에 창 blur = 게이지 사라짐·안 켜짐`, !s.on && !s.gauge && !(await ui(page)).on, { held: brief(s), after: brief(await ui(page)) })
    }
    await press(page, 'Alt', 60)
    await blur()
    await press(page, 'Alt', 500)
    check('탭 -> blur -> 탭 = 두 번으로 안 셈', !(await ui(page)).on, brief(await ui(page)))
    await sleep(500)
    await page.keyboard.down('Alt')
    await sleep(80)
    await page.keyboard.press('Tab')
    await sleep(1100)
    const s = await ui(page)
    await page.keyboard.up('Alt')
    check('Alt 누른 채 Tab = 안 켜짐', !s.on && !s.gauge, brief(s))
  })

  await step('E5(Alt+B · Alt+화살표는 터미널이 받음)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    for (const ms of [60, 400]) {
      let s
      const got = await gotBytes(page, async () => {
        await page.keyboard.down('Alt')
        await sleep(ms)
        await page.keyboard.press('b')
        await sleep(1100)
        s = await ui(page)
        await page.keyboard.up('Alt')
      })
      check(`Alt ${ms / 1000}초 + B = 터미널이 ESC b, 안 켜짐`, got === '1b 62' && !s.on && !s.gauge, { got, s: brief(s) })
      await sleep(400)
    }
    for (const [key, want, ms] of [['ArrowLeft', '1b 5b 31 3b 33 44', 0], ['ArrowRight', '1b 5b 31 3b 33 43', 400], ['ArrowUp', '1b 5b 31 3b 33 41', 400]]) {
      let s
      const got = await gotBytes(page, async () => {
        await page.keyboard.down('Alt')
        await sleep(ms)
        await page.keyboard.press(key)
        await sleep(1100)
        s = await ui(page)
        await page.keyboard.up('Alt')
      })
      check(`Alt ${ms / 1000}초 + ${key} = 터미널이 그대로 받음, 안 켜짐·카드 안 고름`, got === want && !s.on && !s.gauge && !s.cam && (await inTerm(page)), { got, want, s: brief(s), sel: await selected(page) })
      await sleep(400)
    }
  })

  await step('E6(오른쪽 Alt)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await page.keyboard.down('AltRight')
    await sleep(450)
    const a = await ui(page)
    await sleep(650)
    const b = await ui(page)
    await page.keyboard.up('AltRight')
    await sleep(300)
    check('오른쪽 Alt 길게 = 게이지·켜짐 없음', !a.gauge && !a.on && !b.on, { a: brief(a), b: brief(b) })
    await twice(page, 'AltRight')
    check('오른쪽 Alt 두 번 = 안 켜짐', !(await ui(page)).on, brief(await ui(page)))
  })

  await step('E7(창 안: 설정 창 · 이름 바꾸기 창)', async () => {
    const page = await open('a')
    await openMain(page)
    for (const [label, openIt] of [
      ['설정 창', async () => {
        await page.locator('[aria-label="계정"]').click()
        await page.locator('[role=menu] [data-act="settings"]').click()
        await page.locator('[data-dialog="account"] [data-settings]').waitFor()
      }],
      ['이름 바꾸기 창(입력칸)', async () => {
        await page.locator('[aria-label="탁자 고르기"]').click()
        await page.locator('[role=menu] [data-board-rename]').click()
        await page.locator('[data-board-rename-dialog] input').waitFor()
      }],
    ]) {
      await openIt()
      await sleep(500)
      await page.keyboard.down('Alt')
      await sleep(450)
      const g = await ui(page)
      await sleep(600)
      const h = await ui(page)
      await page.keyboard.up('Alt')
      await sleep(400)
      await twice(page)
      const t = await ui(page)
      check(`${label}: Alt 길게·두 번 = 안 켜짐·게이지 없음`, !g.on && !g.gauge && !h.on && !t.on, { g: brief(g), h: brief(h), t: brief(t) })
      await press(page, 'Escape', 600)
    }
  })

  // 카드(머리)에는 오른쪽 누름 메뉴가 없음(menuFor가 카드면 빈 목록) -> 칸 메뉴 두 가지와 바탕 메뉴
  await step('E8(카드 메뉴·바탕 메뉴가 열림)', async () => {
    const page = await open('a')
    await openMain(page)
    for (const [label, openIt] of [
      ['칸 ⋮ 메뉴', async () => {
        await loc(page, M.f).locator('[data-dir-cell]').first().locator('[data-row-menu]').click()
        await page.locator('[role=menu]').waitFor()
      }],
      ['칸 오른쪽 누름 메뉴', async () => {
        await loc(page, M.f).locator('[data-dir-cell]').nth(1).click({ button: 'right' })
        await page.locator('[role=menu]').waitFor()
      }],
      ['바탕 메뉴(오른쪽 누름)', async () => {
        await page.mouse.click(BLANK.x, BLANK.y, { button: 'right' })
        await page.locator('[data-press-menu] [data-row]').first().waitFor({ state: 'visible' })
      }],
    ]) {
      try {
        await openIt()
      } catch (e) {
        info(`${label}: 여는 방법이 안 통함(${String(e).split('\n')[0]})`)
        await press(page, 'Escape', 400)
        continue
      }
      await sleep(500)
      await twice(page)
      const a = await ui(page)
      check(`${label} 열림: Alt 두 번 = 안 켜짐`, !a.on, brief(a))
      if (a.on) {
        const count = () => page.locator('[data-press-menu]').count()
        const before = await count()
        await press(page, 'ArrowUp', 600)
        const up = await ui(page)
        await page.screenshot({ path: `${OUT}/menu-open-${label.replace(/[^가-힣]/g, '')}.png` })
        info(`${label}이 열린 채 알약 포커스: 누름 메뉴 ${before} -> ↑ 뒤 ${await count()}, 알약 메뉴 ${up.menu}`)
        await press(page, 'Alt', 500)
        info(`그 뒤 Alt = ${fmt(brief(await ui(page)))}, 누름 메뉴 ${await count()}`)
      }
      await sleep(500)
      await page.keyboard.down('Alt')
      await sleep(450)
      const g = await ui(page)
      await sleep(600)
      const b = await ui(page)
      await page.keyboard.up('Alt')
      await sleep(400)
      check(`${label} 열림: Alt 길게 = 안 켜짐`, !b.on, { at450: brief(g), at1050: brief(b) })
      if (g.gauge) info(`${label} 열림: 0.45초에 게이지(${g.gauge}, "${g.label}")는 보임`)
      for (let i = 0; i < 2; i++) await press(page, 'Escape', 350)
      await openMain(page)
    }
  })

  await step('E9(단축키를 끈 터미널)', async () => {
    const page = await open('a')
    await openMain(page)
    const keys = loc(page, M.t.id).locator('[data-act="keys"]')
    check('터미널 [탁자 단축키] 안내 = 왼쪽 Shift·Ctrl·왼쪽 Alt', (await keys.getAttribute('title')).includes('왼쪽 Shift·Ctrl·왼쪽 Alt'), await keys.getAttribute('title'))
    await keys.click()
    await eq('(전제) 이 카드 단축키 끔', () => keys.getAttribute('aria-pressed'), 'true')
    await clickTerm(page)
    await page.keyboard.down('Alt')
    await sleep(450)
    const g = await ui(page)
    await sleep(600)
    const h = await ui(page)
    await page.keyboard.up('Alt')
    await sleep(400)
    await twice(page)
    const t = await ui(page)
    check('끈 터미널: Alt 길게·두 번 = 안 켜짐·게이지 없음, 포커스 그대로', !g.gauge && !h.on && !t.on && (await inTerm(page)), { g: brief(g), h: brief(h), t: brief(t) })
    await keys.click()
    await eq('다시 켬', () => keys.getAttribute('aria-pressed'), 'false')
    await clickTerm(page)
    await enter(page)
    check('켜면 다시 들어가짐', (await ui(page)).on)
  })
}

// ============================================================ exit: 나오기 · 포커스 돌려주기
async function gExit() {
  await step('X1(Alt·Esc·↓ 뒤 원래 터미널 · 알약 중 키는 터미널에 안 감)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    for (const [label, key] of [['Alt 한 번', 'Alt'], ['Esc', 'Escape'], ['↓', 'ArrowDown']]) {
      const during = await gotBytes(page, async () => {
        await enter(page)
        for (const k of ['x', 'y', '1', 'Shift+x', 'Control+c', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Delete', 'Backspace', 'Home']) await press(page, k, 70)
        await sleep(300)
      })
      const s = await ui(page)
      check(`${label}: (전제) 켜진 채 알약에 포커스`, s.on && !!s.at && !s.term, brief(s))
      check(`${label}: 알약 포커스 중 누른 키는 터미널에 안 들어감`, during === '', during)
      const leak = await gotBytes(page, () => press(page, key, 500))
      check(`${label}: 나오는 키도 터미널에 안 들어감`, leak === '', leak)
      await expectUi(page, `${label} = 꺼짐`, off)
      await backInTerm(page, `${label} 뒤 친 글자가 그 터미널에 들어감`)
      await sleep(500)
    }
    // Space·Tab은 단추의 원래 동작이라 따로
    const during = await gotBytes(page, async () => {
      await enter(page)
      await press(page, 'Space', 600)
    })
    const s = await ui(page)
    info(`알약에서 Space = ${fmt(brief(s))}, 터미널 바이트 "${during}"`)
    check('알약에서 Space도 터미널에 안 들어감', during === '', during)
    for (let i = 0; i < 2; i++) await press(page, 'Escape', 400)
  })

  await step('X2(카메라가 안 튐)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    for (const [label, leave] of [['Alt', () => press(page, 'Alt', 600)], ['Esc', () => press(page, 'Escape', 600)], ['↓', () => press(page, 'ArrowDown', 600)], ['메뉴 열고 Alt', async () => {
      await toAt(page, 'r')
      await press(page, 'ArrowUp', 500)
      await press(page, 'Alt', 600)
    }], ['패널 열고 Alt', async () => {
      await toAt(page, 'bell')
      await press(page, 'ArrowUp', 900)
      await press(page, 'Alt', 700)
    }]]) {
      await clickTerm(page).catch(() => {})
      await sleep(600)
      const cam0 = await pushOut(page)
      const box = await loc(page, M.t.id).boundingBox()
      if (!check(`${label}: (전제) 터미널이 왼쪽으로 밀려 나감 + 포커스는 터미널`, box.x < -100 && (await inTerm(page)), { box, cam0 })) continue
      await enter(page)
      const cam1 = await settleCam(page)
      await leave()
      await sleep(500)
      const cam2 = await settleCam(page)
      check(`${label}: 들어갈 때 카메라 그대로`, sameCam(cam0, cam1), { cam0, cam1 })
      check(`${label}: 나온 뒤 카메라 그대로`, sameCam(cam1, cam2), { cam1, cam2 })
      check(`${label}: 꺼지고 포커스 = 터미널`, !(await ui(page)).on && (await inTerm(page)), brief(await ui(page)))
      await openMain(page)
    }
  })

  await step('X2b(창을 닫을 때의 카메라: 비교용, 알약 포커스 아님)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await sleep(600)
    const cam0 = await pushOut(page)
    // 터미널을 blur 뒤 다시 focus = 알약 포커스가 돌려줄 때와 같은 호출
    await page.evaluate(() => {
      const a = document.activeElement
      a.blur()
      a.focus({ preventScroll: true })
    })
    await sleep(900)
    const cam1 = await settleCam(page)
    info(`터미널을 blur 뒤 다시 focus() = 카메라 ${fmt({ 전: cam0, 뒤: cam1 })}`)
  })

  await step('X3(고른 카드 유지)', async () => {
    const page = await open('a')
    await openMain(page)
    await pick(page, M.f)
    for (const [label, key] of [['Alt', 'Alt'], ['Esc', 'Escape'], ['↓', 'ArrowDown']]) {
      await enter(page)
      const during = await selected(page)
      await toAt(page, 'r')
      await press(page, key, 500)
      check(`${label}: 알약 중·나온 뒤 폴더 카드가 고른 채`, during === String(M.f) && (await selected(page)) === String(M.f) && !(await ui(page)).on, { during, after: await selected(page) })
      await sleep(400)
    }
  })

  await step('X4(마우스로 카드·바탕·터미널을 누르면 끝)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await enter(page)
    await page.mouse.click(BLANK.x, BLANK.y)
    await sleep(500)
    let s = await ui(page)
    check('바탕 누름 = 끝, 터미널로 안 돌려줌', off(s) && !s.term, brief(s))
    check('끝난 뒤 테두리 없음', !(await rings(page)).includes('1'), await rings(page))
    await clickTerm(page)
    await enter(page)
    await pick(page, M.f)
    s = await ui(page)
    check('카드 누름 = 끝, 그 카드를 고름', off(s) && !s.term && (await selected(page)) === String(M.f), { s: brief(s), sel: await selected(page) })
    await enter(page)
    await clickTerm(page)
    s = await ui(page)
    check('터미널 누름 = 끝, 터미널에 포커스', off(s) && !!s.term, brief(s))
    await backInTerm(page, '그 터미널에 글자가 들어감')
    // 메뉴·패널이 열린 채 바탕 누름
    for (const [label, at] of [['메뉴', 'r'], ['패널', 'bell']]) {
      await clickTerm(page)
      await enter(page)
      await toAt(page, at)
      await press(page, 'ArrowUp', 900)
      await page.mouse.click(BLANK.x, BLANK.y)
      await sleep(600)
      const a = await ui(page)
      info(`${label} 열린 채 바탕 한 번 누름 = ${fmt(brief(a))}`)
      check(`${label} 열린 채 바탕 누름 = 닫힘`, !a.menu && !a.panel, brief(a))
      if (a.on) await press(page, 'Escape', 500)
      await sleep(400)
    }
  })

  await step('X5(이동·선택·간이 이동 모드에서 들어가면 그 모드가 꺼짐)', async () => {
    const page = await open('a')
    await openMain(page)
    await page.locator('[data-cam-toggle]').click()
    await expectUi(page, '(전제) 이동 모드 + 위치 판', (s) => s.cam && s.spot)
    await enter(page)
    await expectUi(page, '이동 모드에서 Alt 두 번 = 이동 모드·위치 판 꺼지고 알약 포커스', (s) => s.on && !!s.at && !s.cam && !s.spot)
    await press(page, 'Alt', 600)
    await expectUi(page, '나와도 이동 모드가 다시 안 켜짐', (s) => off(s) && !s.cam && !s.spot)
    await page.locator('[data-cam-toggle]').click()
    await sleep(500)
    await page.keyboard.down('Alt')
    await sleep(1100)
    await page.keyboard.up('Alt')
    await sleep(400)
    await expectUi(page, '위치 판이 열린 동안 Alt 길게도 같음', (s) => s.on && !s.cam && !s.spot)
    await press(page, 'Escape', 600)

    await twice(page, 'Control')
    await expectUi(page, '(전제) 선택 모드', (s) => s.sel)
    await enter(page)
    await expectUi(page, '선택 모드에서 Alt 두 번 = 선택 모드 꺼지고 알약 포커스', (s) => s.on && !!s.at && !s.sel)
    await press(page, 'Escape', 600)

    const b = await page.locator('[data-cam-toggle]').boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await sleep(800)
    await page.mouse.up()
    await sleep(400)
    await expectUi(page, '(전제) 간이 이동 모드', (s) => s.quick)
    await enter(page)
    await expectUi(page, '간이 이동 모드에서 Alt 두 번 = 꺼지고 알약 포커스', (s) => s.on && !!s.at && !s.quick)

    // 알약 포커스 중 모드 켜기 키: 모드가 켜지면 알약 포커스는 끝남
    await twice(page, 'Control')
    const s = await ui(page)
    check('알약 포커스 중 Ctrl 두 번 = 선택 모드 켜지고 알약 포커스 끝', s.sel && !s.on, brief(s))
    await press(page, 'Escape', 500)
  })

  await step('X6(←/→ · 끝에서 멈춤 · 안내 테두리)', async () => {
    const page = await open('a')
    await openMain(page)
    check('꺼진 때 = 테두리 없음', (await rings(page)) === '000', await rings(page))
    await enter(page)
    const cam0 = await settleCam(page)
    const seen = []
    const see = async () => seen.push(`${(await ui(page)).at}:${await rings(page)}`)
    await see()
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
      await press(page, k, 150)
      await see()
    }
    check('l -> (←)l -> bell -> r -> (→)r -> bell -> l -> (←)l, 테두리는 포커스한 단추에만', seen.join(' ') === 'l:100 l:100 bell:010 r:001 r:001 bell:010 l:100 l:100', seen)
    check('←/→ 동안 카메라·고른 카드 그대로', sameCam(await settleCam(page), cam0) && (await selected(page)) === '', await selected(page))
    for (const at of ['l', 'bell', 'r']) {
      await toAt(page, at)
      await page.locator('[data-corner-pill="l"]').screenshot({ path: `${OUT}/ring-${at}-left.png` })
      await page.locator('[data-corner-pill="r"]').screenshot({ path: `${OUT}/ring-${at}-right.png` })
    }
    await press(page, 'Escape', 500)
    check('나오면 테두리 없음', (await rings(page)) === '000', await rings(page))
    // 마우스로 누른 알약 = 알약 포커스 아님
    await page.locator('[aria-label="계정"]').click()
    await sleep(500)
    await press(page, 'Escape', 600)
    const s = await ui(page)
    await press(page, 'ArrowLeft', 200)
    const t = await ui(page)
    check('마우스로 눌렀다 닫음 = 알약 포커스 아님(테두리 없음, ← 안 옮겨 감)', !s.on && !t.on && s.at === 'r' && t.at === 'r' && (await rings(page)) === '000', { s: brief(s), t: brief(t), rings: await rings(page) })
  })
}

// ============================================================ menu: 탁자·계정·관리 페이지 메뉴
const menuTexts = (page) => page.evaluate(() => [...document.querySelectorAll('[data-foot-layer] [role="menuitem"]')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()))
// 열린 메뉴 하나: 맨 아래부터 · 위아래 · 끝 · 닫기
async function walkMenu(page, label, at) {
  const texts = await menuTexts(page)
  const n = texts.length
  let s = await ui(page)
  check(`${label}: ↑ = 열리고 맨 아래 항목에 포커스(항목 ${n})`, s.on && s.menu === 1 && s.item === texts[n - 1], { s: brief(s), texts })
  await sleep(300)
  s = await ui(page)
  check(`${label}: 잠시 뒤에도 맨 아래 항목(MUI 첫 항목 포커스에 안 밀림)`, s.item === texts[n - 1], s.item)
  const up = []
  for (let i = 0; i < n + 1; i++) {
    await press(page, 'ArrowUp', 70)
    up.push((await ui(page)).item)
  }
  const want = [...texts].reverse().slice(1)
  want.push(texts[0], texts[0])
  check(`${label}: ↑ = 위 항목으로, 맨 위에서 멈춤`, fmt(up) === fmt(want), { up, want })
  const down = []
  for (let i = 0; i < n - 1; i++) {
    await press(page, 'ArrowDown', 70)
    down.push((await ui(page)).item)
  }
  check(`${label}: ↓ = 아래 항목으로`, fmt(down) === fmt(texts.slice(1)), { down, texts })
  await press(page, 'ArrowDown', 500)
  s = await ui(page)
  check(`${label}: 맨 아래에서 ↓ = 닫고 그 알약(켜진 채)`, s.on && s.at === at && !s.menu, brief(s))
  await press(page, 'Enter', 600)
  s = await ui(page)
  check(`${label}: 알약에서 Enter도 열기(맨 아래부터)`, s.menu === 1 && s.item === texts[n - 1], brief(s))
  await press(page, 'Escape', 600)
  s = await ui(page)
  check(`${label}: Esc = 메뉴만 닫음(알약에 포커스, 켜진 채)`, s.on && s.at === at && !s.menu, brief(s))
  for (const [key, to] of [['ArrowLeft', ORDER[Math.max(0, ORDER.indexOf(at) - 1)]], ['ArrowRight', ORDER[Math.min(2, ORDER.indexOf(at) + 1)]]]) {
    await toAt(page, at)
    await press(page, 'ArrowUp', 500)
    await press(page, key, 600)
    s = await ui(page)
    check(`${label}: 메뉴에서 ${key} = 닫고 옆 알약(${to})`, s.on && s.at === to && !s.menu, brief(s))
  }
  await toAt(page, at)
  return texts
}

async function gMenu() {
  await step('N1(계정 메뉴: 위아래·닫기·Esc·Alt)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    const got = await gotBytes(page, async () => {
      await openMenu(page, 'r')
      const texts = await walkMenu(page, '계정 메뉴', 'r')
      check('계정 메뉴 = 설정 … 로그아웃', texts[0] === '설정' && texts.at(-1) === '로그아웃', texts)
      await press(page, 'ArrowUp', 500)
      await press(page, 'Alt', 600)
      const s = await ui(page)
      check('메뉴가 열린 채 Alt 한 번 = 다 닫고 꺼짐', off(s), brief(s))
    })
    check('메뉴 안에서 누른 키는 터미널에 안 들어감', got === '', got)
    await backInTerm(page, '메뉴에서 Alt로 나온 뒤 터미널에 글자')
    await sleep(500)
    await openMenu(page, 'r')
    await press(page, 'Escape', 600)
    await press(page, 'Escape', 600)
    await expectUi(page, 'Esc 두 번 = 메뉴 닫힘 -> 터미널', off)
    await backInTerm(page, 'Esc 두 번 뒤 터미널에 글자')
    await sleep(500)
    await openMenu(page, 'r')
    await page.keyboard.down('Alt')
    await sleep(1100)
    await page.keyboard.up('Alt')
    await sleep(500)
    const s = await ui(page)
    check('메뉴가 열린 채 Alt 길게 = 다 닫고 꺼짐', off(s), brief(s))
  })

  await step('N2(계정 메뉴 Enter: 설정·계정 창 뒤 원래 터미널)', async () => {
    const page = await open('a')
    await openMain(page)
    for (const [text, close] of [['설정', 'Escape'], ['설정', 'button'], ['계정', 'Escape'], ['계정', 'button']]) {
      await clickTerm(page)
      await openMenu(page, 'r')
      await toItem(page, text)
      await press(page, 'Enter', 800)
      let s = await ui(page)
      const dlg = page.locator('[data-dialog="account"]')
      check(`Enter(${text}) = 창이 열리고 알약 포커스 끝`, (await dlg.count()) === 1 && !s.on && !s.menu, brief(s))
      await press(page, 'ArrowDown', 100)
      if (close === 'Escape') await press(page, 'Escape', 800)
      else {
        await dlg.locator('[data-dialog-btn="close"]').click()
        await sleep(800)
      }
      s = await ui(page)
      check(`${text} 창 닫음(${close === 'Escape' ? 'Esc' : '닫기 단추'}) = 포커스가 원래 터미널`, (await dlg.count()) === 0 && !!s.term, brief(s))
      await backInTerm(page, `${text} 창 뒤 터미널에 글자(${close === 'Escape' ? 'Esc' : '단추'})`)
      await sleep(400)
    }
    // 마우스로 항목을 고름
    await clickTerm(page)
    await openMenu(page, 'r')
    await page.locator('[data-foot-layer] [data-act="settings"]').click()
    await sleep(700)
    await press(page, 'Escape', 800)
    await backInTerm(page, '알약 포커스 중 연 메뉴를 마우스로 골라도 창 뒤 원래 터미널')
  })

  await step('N3(탁자 메뉴: 위아래·닫기)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openMenu(page, 'l')
    const texts = await walkMenu(page, '탁자 메뉴', 'l')
    check('탁자 메뉴 맨 아래 = 이 탁자 지우기(지금 = 내 탁자)', texts.at(-1).includes('이 탁자 지우기'), texts)
  })

  await step('N4(탁자 메뉴 Enter: 지금 탁자·이름 바꾸기·지우기 창)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openMenu(page, 'l')
    await toItem(page, 'f18-main')
    await press(page, 'Enter', 900)
    await expectUi(page, 'Enter(지금 보는 탁자) = 꺼짐, 터미널', (s) => off(s) && !!s.term)
    await backInTerm(page, '지금 탁자를 고른 뒤 터미널에 글자')

    for (const [label, item_, dlgSel, close] of [
      ['이름 바꾸기 창 Enter 저장', '이름 바꾸기', '[data-board-rename-dialog]', async (page) => {
        await page.locator('[data-board-rename-dialog] input').fill('f18-main2')
        await press(page, 'Enter', 1000)
      }],
      ['이름 바꾸기 창 Esc', '이름 바꾸기', '[data-board-rename-dialog]', (page) => press(page, 'Escape', 900)],
      ['이름 바꾸기 창 저장 단추', '이름 바꾸기', '[data-board-rename-dialog]', async (page) => {
        await page.locator('[data-board-rename-dialog] input').fill('f18-main')
        await page.locator('[data-board-rename-ok]').click()
        await sleep(1000)
      }],
      ['지우기 창 Esc', '지우기', '[data-board-delete-dialog]', (page) => press(page, 'Escape', 900)],
    ]) {
      await sleep(400)
      await clickTerm(page)
      await openMenu(page, 'l')
      await toItem(page, item_)
      await press(page, 'Enter', 800)
      let s = await ui(page)
      check(`${label}: 창이 열리고 알약 포커스 끝`, (await page.locator(dlgSel).count()) === 1 && !s.on && !s.menu, brief(s))
      await close(page)
      s = await ui(page)
      check(`${label}: 닫은 뒤 포커스 = 원래 터미널`, (await page.locator(dlgSel).count()) === 0 && !!s.term, brief(s))
      await backInTerm(page, `${label} 뒤 터미널에 글자`)
    }
  })

  await step('N5(탁자 메뉴 Enter: 탁자 옮기기·새 탁자)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openMenu(page, 'l')
    await toItem(page, 'f18-둘째')
    await press(page, 'Enter', 1500)
    let s = await ui(page)
    check('Enter(다른 탁자) = 그 탁자로, 알약 포커스 끝, 포커스가 알약에 안 남음', page.url().includes(H2) && off(s), { url: page.url(), s: brief(s) })
    const before = page.url()
    await press(page, 'ArrowUp', 500)
    check('옮긴 뒤 ↑ = 메뉴 안 열림', (await ui(page)).menu === 0, { s: brief(await ui(page)), before })
    await openMain(page)
    await openMenu(page, 'l')
    await toItem(page, '새 탁자')
    await press(page, 'Enter', 2000)
    s = await ui(page)
    const hash = new URL(page.url()).pathname.split('/').pop()
    check('Enter(새 탁자) = 새 탁자로, 알약 포커스 끝', hash !== M.hash && hash.length > 3 && off(s), { url: page.url(), s: brief(s) })
    if (hash !== M.hash && hash !== H2) await A().call('DELETE', `/boards/${hash}`)
  })

  await step('N6(↓를 누르고 있어도 메뉴를 지나 탁자까지 안 감)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openMenu(page, 'r')
    const texts = await menuTexts(page)
    await presses(page, 'ArrowUp', 3)
    for (let i = 0; i < 12; i++) {
      await page.keyboard.down('ArrowDown')
      await sleep(40)
    }
    await page.keyboard.up('ArrowDown')
    await sleep(400)
    let s = await ui(page)
    check('중간에서 ↓ 누르고 있기 = 맨 아래에서 멈춤(메뉴 열린 채)', s.on && s.menu === 1 && s.item === texts.at(-1), brief(s))
    for (let i = 0; i < 8; i++) {
      await page.keyboard.down('ArrowDown')
      await sleep(40)
    }
    await page.keyboard.up('ArrowDown')
    await sleep(600)
    s = await ui(page)
    check('맨 아래에서 ↓ 누르고 있기 = 메뉴만 닫히고 알약에 남음(탁자까지 안 감)', s.on && s.at === 'r' && !s.menu, brief(s))
    await press(page, 'ArrowDown', 500)
    await expectUi(page, '한 번 더 누르면 탁자로', off)
  })

  await step('N7(관리 페이지 메뉴)', async () => {
    const page = await open('a')
    for (const path of ['/admin', '/devices', '/updater']) {
      await page.goto(WEB_URL + path + '?cam=0,0,1')
      await page.waitForSelector('[data-admin-page]', { timeout: 20000 })
      await page.waitForSelector('[data-push-bell]')
      await sleep(1200)
      await enter(page)
      await expectUi(page, `${path}: Alt 두 번 = 왼쪽(페이지) 알약`, (s) => s.on && s.at === 'l')
      check(`${path}: 테두리 = 포커스한 단추에만`, (await rings(page)) === '100', await rings(page))
      await press(page, 'ArrowUp', 600)
      const texts = await walkMenu(page, `${path} 페이지 메뉴`, 'l')
      info(`${path} 페이지 메뉴 = ${texts.join(' / ')}`)
      await press(page, 'Alt', 600)
      await expectUi(page, `${path}: Alt = 꺼짐`, off)
      await sleep(400)
    }
    await page.goto(WEB_URL + '/admin?cam=0,0,1')
    await page.waitForSelector('[data-admin-page]', { timeout: 20000 })
    await sleep(1200)
    await openMenu(page, 'r')
    const texts = await walkMenu(page, '/admin 계정 메뉴', 'r')
    check('/admin 계정 메뉴에 탁자로', texts.some((t) => t === '탁자로'), texts)
    await press(page, 'Alt', 500)
    await sleep(400)
    await openMenu(page, 'l')
    await toItem(page, '탁자로')
    await press(page, 'Enter', 1500)
    const s = await ui(page)
    check('/admin 페이지 메뉴 Enter(탁자로) = 탁자 화면, 알약 포커스 끝', new URL(page.url()).pathname === '/' && off(s), { url: page.url(), s: brief(s) })
  })
}

// ============================================================ bell: 알림 패널
const CLICKABLE = 'button, [role="button"], [role="switch"], [role="tab"], input, textarea, select, a[href]'
const tagPanel = (page) =>
  page.evaluate((sel) => {
    const panel = document.querySelector('[data-push-panel]')
    const list = [...panel.querySelectorAll(sel)].filter((e) => !e.disabled && e.getAttribute('aria-disabled') !== 'true' && e.getClientRects().length)
    return list.map((e, i) => {
      e.setAttribute('data-f18', i)
      const row = e.closest('[data-push-item], [data-push-sendkey], [data-push-target], [data-push-zone], [data-push-device]')
      const rowName = row ? (row.querySelector('[data-push-title]')?.textContent ?? (row.hasAttribute('data-push-sendkey') ? 'sendkey' : row.hasAttribute('data-push-target') ? 'target' : row.hasAttribute('data-push-zone') ? 'zone' : 'device')) : ''
      return { tab: e.getAttribute('data-push-tab'), text: [rowName, e.getAttribute('data-act') ?? e.getAttribute('role') ?? e.tagName, e.textContent.trim().slice(0, 14)].filter(Boolean).join('|') }
    })
  }, CLICKABLE)
const focusSel = async (page, sel) => page.evaluate((s) => document.querySelector(s)?.focus(), sel)
async function selectTab(page, tab) {
  await focusSel(page, `[data-push-tab="${tab}"]`)
  await press(page, 'Enter', 600)
}
// 보이는 방향키만으로 갈 수 있는 곳 전부(탭 단추에서 시작해 너비 우선)
async function reach(page, label, tab) {
  await selectTab(page, tab)
  let all = await tagPanel(page)
  const start = all.findIndex((x) => x.tab === tab)
  const seen = new Set([start]), queue = [start], closed = []
  while (queue.length) {
    const i = queue.shift()
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) {
      await focusSel(page, `[data-f18="${i}"]`)
      await press(page, key, 30)
      const r = await page.evaluate(() => ({ bell: !!document.activeElement?.hasAttribute('data-push-bell'), j: document.activeElement?.getAttribute('data-f18') ?? null }))
      if (r.bell) {
        closed.push(`${key}@${all[i].text}`)
        await sleep(600)
        await press(page, 'ArrowUp', 900)
        await selectTab(page, tab)
        all = await tagPanel(page)
        continue
      }
      if (r.j !== null && !seen.has(Number(r.j))) {
        seen.add(Number(r.j))
        queue.push(Number(r.j))
      }
    }
  }
  const missing = all.filter((_, i) => !seen.has(i)).map((x) => x.text)
  check(`${label}: 모든 단추(${all.length})에 화살표만으로 갈 수 있음`, missing.length === 0 && all.length > 0, { missing, all: all.length })
  check(`${label}: 패널을 닫는 방향 = ↓만`, closed.every((c) => c.startsWith('ArrowDown')), closed)
  info(`${label}: ↓가 닫는 곳 = ${closed.map((c) => c.slice(10)).join(' · ')}`)
}
// 지금 포커스: 어느 줄의 무엇, 목록 상자 안에 보이는가
const where = (page) =>
  page.evaluate(() => {
    const a = document.activeElement
    const row = a?.closest('[data-push-item]')
    const body = document.querySelector('[data-push-body]')?.getBoundingClientRect()
    const r = a?.getBoundingClientRect()
    return {
      row: row?.querySelector('[data-push-title]')?.textContent ?? null,
      act: a?.getAttribute('data-act') ?? a?.getAttribute('data-push-tab') ?? a?.getAttribute('role') ?? a?.tagName,
      inBody: !!a?.closest('[data-push-body]'),
      visible: body && r ? r.top >= body.top - 1 && r.bottom <= body.bottom + 1 : null,
      y: r?.top, h: r?.height,
    }
  })
const titles = (page) => page.locator('[data-push-item] [data-push-title]').allInnerTexts()
const squash = (list) => list.filter((x, i) => x !== list[i - 1])

async function gBell() {
  allow(/status of (400|401|404|409)/)

  await step('B1(알림 0개: 열기·탭·↓ 닫기)', async () => {
    await clearInbox('a')
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openPanel(page)
    let w = await where(page)
    let s = await ui(page)
    check('↑ = 패널이 열리고 패널 안 단추에 포커스', s.on && s.panel && s.inPanel, { s: brief(s), w })
    info(`알림 0개 첫 포커스 = ${fmt(w)}`)
    const seen = [w.act]
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft']) {
      await press(page, k, 90)
      seen.push((await where(page)).act)
    }
    check('←/→ = 탭 셋 사이(끝에서 멈춤)', seen.join(' ') === 'inbox settings send send settings inbox inbox', seen)
    await press(page, 'ArrowDown', 700)
    s = await ui(page)
    check('알림 0개에서 ↓ = 닫고 종 알약', s.on && s.at === 'bell' && !s.panel, brief(s))
    await press(page, 'ArrowDown', 500)
    await expectUi(page, '한 번 더 ↓ = 탁자', off)
    await backInTerm(page, '종에서 나온 뒤 터미널에 글자')
    await sleep(500)
    await openPanel(page)
    await reach(page, '알림 0개 · 받은 알림 탭', 'inbox')
  })

  await step('B2(여러 개: 위아래 차례 · 지우기 열)', async () => {
    await clearInbox('a')
    addInbox('a', many(4))
    const page = await open('a')
    await openMain(page)
    await openPanel(page)
    const list = await titles(page)
    let w = await where(page)
    check('첫 포커스 = 맨 아래 알림 줄', w.row === list.at(-1) && w.act === 'button', { w, list })
    const up = [w.row]
    for (let i = 0; i < 3; i++) {
      await press(page, 'ArrowUp', 90)
      up.push((await where(page)).row)
    }
    check('↑ = 윗줄로 차례로', fmt(up) === fmt([...list].reverse()), { up, list })
    await press(page, 'ArrowUp', 90)
    w = await where(page)
    check('맨 윗줄에서 ↑ = 머리 줄(탭·비우기)', !w.inBody, w)
    const down = []
    for (let i = 0; i < 8 && down.at(-1) !== list.at(-1); i++) {
      await press(page, 'ArrowDown', 90)
      down.push((await where(page)).row)
    }
    info(`머리 줄에서 ↓ = ${fmt(down)}`)
    check('머리에서 ↓ = 윗줄부터 아랫줄로 차례로', fmt(squash(down.filter(Boolean))) === fmt(list), { down, list })
    // 지우기 열
    await page.locator('[data-push-item] [data-act="inbox-del"]').first().evaluate((e) => e.focus())
    const col = [await where(page)]
    for (let i = 0; i < 3; i++) {
      await press(page, 'ArrowDown', 90)
      col.push(await where(page))
    }
    check('지우기 단추에서 ↓ = 다음 줄 지우기', col.every((c) => c.act === 'inbox-del') && fmt(col.map((c) => c.row)) === fmt(list), col.map((c) => `${c.row}/${c.act}`))
    // 줄 <-> 시각 칸 <-> 지우기
    await page.locator('[data-push-item] [role="button"]').first().evaluate((e) => e.focus())
    const lr = []
    for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowLeft']) {
      await press(page, k, 90)
      const x = await where(page)
      lr.push(`${x.row}/${x.act}`)
    }
    // 시각 칸은 글자(단추 아님) -> 줄에서 ← 는 그대로
    check('줄에서 → = 지우기, ← = 줄, 한 번 더 ← = 그대로(같은 줄)', lr[0].endsWith('/inbox-del') && lr[1].endsWith('/button') && lr[2] === lr[1], lr)
    await focusSel(page, '[data-push-item] [role="button"]')
    await press(page, 'Enter', 500)
    check('줄에서 Enter = 펼침', (await page.locator('[data-push-item] [role="button"]').first().getAttribute('aria-expanded')) === 'true')
    await press(page, 'Enter', 500)
    await reach(page, '알림 4개 · 받은 알림 탭', 'inbox')
  })

  await step('B3(스크롤되는 개수 · 더 보기)', async () => {
    await clearInbox('a')
    addInbox('a', many(36, '많은'))
    const page = await open('a')
    await openMain(page)
    await openPanel(page)
    const list = await titles(page)
    const scroll = await page.locator('[data-push-body]').evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }))
    let w = await where(page)
    check('(전제) 목록이 스크롤됨(첫 쪽 + 더 보기)', scroll.sh > scroll.ch + 100 && (await page.locator('[data-act="inbox-more"]').count()) === 1, { scroll, n: list.length })
    check('첫 포커스 = 보이는 것 중 맨 아래(보임)', w.inBody && w.visible === true, w)
    info(`스크롤 목록 첫 포커스 = ${fmt(w)}`)
    await focusSel(page, '[data-push-item] [role="button"]')
    await page.locator('[data-push-body]').evaluate((e) => (e.scrollTop = 0))
    const down = [(await where(page)).row]
    let hidden = 0
    for (let i = 0; i < list.length - 1; i++) {
      await press(page, 'ArrowDown', 60)
      w = await where(page)
      down.push(w.row)
      if (w.visible !== true) hidden++
    }
    check(`↓로 첫 쪽 ${list.length}줄을 빠짐없이 차례로`, fmt(down) === fmt(list), { got: down.slice(0, 40), n: list.length })
    check('포커스한 줄이 늘 목록 안에 보임', hidden === 0, { hidden })
    await press(page, 'ArrowDown', 90)
    w = await where(page)
    check('마지막 줄에서 ↓ = 더 보기', w.act === 'inbox-more', w)
    await press(page, 'Enter', 1500)
    const s = await ui(page)
    const n2 = (await titles(page)).length
    w = await where(page)
    check('Enter(더 보기) = 다음 쪽을 읽고 패널·알약 포커스 그대로', n2 === 36 && s.on && s.panel, { n2, s: brief(s), w })
    await press(page, 'ArrowDown', 200)
    w = await where(page)
    check('더 보기 뒤(단추가 사라진 뒤) ↓ = 아랫줄로 이어감(패널 안 닫힘)', (await ui(page)).panel && !!w.row && list.indexOf(w.row) < 0, w)
    // ↑로 맨 위까지
    await page.locator('[data-push-item] [role="button"]').last().evaluate((e) => e.focus())
    let back = 0
    hidden = 0
    for (; back < 45; back++) {
      await press(page, 'ArrowUp', 40)
      w = await where(page)
      if (!w.inBody) break
      if (w.visible !== true) hidden++
    }
    check('↑로 맨 위까지(가려진 줄 없이) 올라간 뒤 머리 줄', back === 35 && hidden === 0, { back, hidden, w })
  })

  await step('B4(지운 뒤 화살표)', async () => {
    await clearInbox('a')
    addInbox('a', many(5, '지움'))
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openPanel(page)
    const list = await titles(page)
    const rows = () => page.locator('[data-push-item]').count()
    const toDel = async () => {
      if ((await where(page)).act !== 'inbox-del') await press(page, 'ArrowRight', 90)
      return where(page)
    }
    let w = await toDel()
    await presses(page, 'ArrowUp', 3, 90)
    w = await where(page)
    check('(전제) 화살표로 둘째 줄의 지우기', w.act === 'inbox-del' && w.row === list[1], { w, list })
    const y0 = w.y
    await press(page, 'Enter', 1200)
    let s = await ui(page)
    check('(전제) Enter = 지워짐, 패널·알약 포커스 그대로', (await rows()) === 4 && s.on && s.panel, brief(s))
    await press(page, 'ArrowDown', 200)
    w = await where(page)
    s = await ui(page)
    check('지운 뒤 ↓ = 그 자리(올라온 다음 줄)로, 패널 안 닫힘', s.panel && w.row === list[2] && Math.abs(w.y - y0) < 60, { w, y0, want: list[2], s: brief(s) })
    // 다른 방향
    for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowRight']) {
      const n = await rows()
      w = await toDel()
      if (!check(`(전제) ${key} 앞: 지우기 단추에 있음`, w.act === 'inbox-del', w)) break
      const y = w.y
      await press(page, 'Enter', 1200)
      await press(page, key, 200)
      w = await where(page)
      s = await ui(page)
      check(`지운 뒤 ${key} = 패널 안 가까운 것으로`, (await rows()) === n - 1 && s.panel && s.inPanel && Math.abs(w.y - y) < 90, { w, y, rows: await rows(), s: brief(s) })
    }
    // 마지막 하나를 지움
    await toDel()
    await press(page, 'Enter', 1200)
    await press(page, 'ArrowDown', 500)
    s = await ui(page)
    info(`마지막 알림을 지운 뒤 ↓ = ${fmt(brief(s))} ${fmt(await where(page))}`)
    check('마지막 알림을 지운 뒤 ↓ = 여전히 쓸 수 있음(패널 안 또는 종)', s.on && (s.inPanel || s.at === 'bell'), brief(s))
    if (s.panel) await press(page, 'Alt', 700)
    else await press(page, 'Escape', 600)
    await expectUi(page, '나옴', off)
    await backInTerm(page, '알림을 다 지운 뒤 나와도 터미널에 글자')
  })

  await step('B5([열기] 링크 알림)', async () => {
    await clearInbox('a')
    addInbox('a', [{ title: '아래 알림' }, { title: '링크 알림', link: `/b/${H2}?cam=0,0,1` }, { title: '위 알림' }])
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openPanel(page)
    const list = await titles(page)
    const at = list.indexOf('링크 알림')
    for (let i = 0; i < list.length - 1 - at; i++) await press(page, 'ArrowUp', 90)
    let w = await where(page)
    check('(전제) 링크 알림 줄', w.row === '링크 알림' && w.act === 'button', w)
    await press(page, 'ArrowDown', 90)
    w = await where(page)
    check('줄에서 ↓ = 줄 안의 [열기]', w.act === 'inbox-open', w)
    await press(page, 'ArrowUp', 90)
    w = await where(page)
    check('[열기]에서 ↑ = 그 줄', w.act === 'button' && w.row === '링크 알림', w)
    await press(page, 'ArrowDown', 90)
    await press(page, 'ArrowDown', 90)
    w = await where(page)
    check('[열기]에서 ↓ = 다음 줄', w.row === list[at + 1], { w, list })
    await press(page, 'ArrowUp', 90)
    if ((await where(page)).act !== 'inbox-open') await press(page, 'ArrowDown', 90)
    if ((await where(page)).act !== 'inbox-open') await focusSel(page, '[data-act="inbox-open"]')
    await press(page, 'Enter', 2000)
    const s = await ui(page)
    check('[열기] Enter = 링크의 탁자로, 패널 닫힘, 알약 포커스 끝, 종에 포커스 안 남음', page.url().includes(H2) && off(s), { url: page.url(), s: brief(s) })
    await openMain(page)
    await clickTerm(page)
    await openPanel(page)
    await reach(page, '링크 있는 알림 · 받은 알림 탭', 'inbox')
  })

  await step('B6(설정 탭: 모든 단추 · 스위치)', async () => {
    await clearInbox('a')
    const page = await open('a')
    await openMain(page)
    await openPanel(page)
    await reach(page, '설정 탭', 'settings')
    const cfg = () => must('GET', '/push/config')
    await selectTab(page, 'settings')
    let w
    const walk = []
    for (let i = 0; i < 10; i++) {
      await press(page, 'ArrowDown', 90)
      w = await where(page)
      walk.push(w.act)
      if (w.act === 'switch') break
    }
    check('설정 탭: 탭에서 ↓로 스위치까지', w.act === 'switch', walk)
    // 누른 뒤 포커스가 스위치에 남는지 따로 보고, 잃었으면 방향키 한 번으로 돌아와 이어 감
    let lost = 0
    const toSwitch = async () => {
      if ((await where(page)).act !== 'switch') {
        lost++
        await press(page, 'ArrowDown', 200)
      }
      return where(page)
    }
    await press(page, 'Enter', 900)
    await eq('스위치 Enter = 모든 알림 끔(서버)', async () => (await cfg()).pushOn, false)
    let s = await ui(page)
    check('누른 뒤에도 스위치에 포커스·패널 그대로', s.panel && s.inPanel && (await where(page)).act === 'switch', { s: brief(s), w: await where(page) })
    await press(page, 'Enter', 900)
    info(`이어서 Enter 한 번 더 = pushOn ${(await cfg()).pushOn}`)
    w = await toSwitch()
    check('포커스를 잃어도 방향키 한 번이면 그 스위치로', w.act === 'switch', w)
    if (!(await cfg()).pushOn) await press(page, 'Enter', 900)
    await eq('다시 Enter = 켬', async () => (await cfg()).pushOn, true)
    await toSwitch()
    await press(page, 'Space', 900)
    await eq('Space도 같음(끔)', async () => (await cfg()).pushOn, false)
    await toSwitch()
    await press(page, 'Space', 900)
    await eq('Space(켬)', async () => (await cfg()).pushOn, true)
    const zones = (await cfg()).zones
    if (zones.length) {
      await toSwitch()
      await press(page, 'ArrowDown', 90)
      await press(page, 'Enter', 900)
      await eq('구역 스위치: ↓ + Enter = 그 구역 알림 끔', async () => (await cfg()).zones.filter((z) => z.muted).length, 1)
      await toSwitch()
      await press(page, 'Enter', 900)
      await eq('다시 Enter = 켬', async () => (await cfg()).zones.filter((z) => z.muted).length, 0)
    } else info('내 구역이 없어 구역 스위치 확인 생략')
    info(`스위치를 누른 뒤 포커스를 잃어 방향키를 더 누른 횟수 = ${lost}`)
    await press(page, 'Escape', 600)
    s = await ui(page)
    check('설정 탭에서 Esc = 패널 닫고 종', s.on && s.at === 'bell' && !s.panel, brief(s))
  })

  await step('B7(보내기 탭: 입력칸 · 송신 키 메뉴 · 확인 창)', async () => {
    for (const k of await must('GET', '/push/send-keys')) await A().call('DELETE', `/push/send-keys/${k.id}`)
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openPanel(page)
    await selectTab(page, 'send')
    let w
    for (let i = 0; i < 6 && (w = await where(page)).act !== 'sendkey-add'; i++) await press(page, 'ArrowDown', 90)
    if (w.act !== 'sendkey-add') await press(page, 'ArrowRight', 90)
    w = await where(page)
    check('화살표로 [+ 송신 키]까지', w.act === 'sendkey-add', w)
    await focusSel(page, '[data-act="sendkey-add"]')
    await press(page, 'Enter', 800)
    const input = page.locator('.MuiDialog-root input')
    check('Enter = 이름 입력 창', (await input.count()) === 1 && (await input.evaluate((e) => e === document.activeElement)), await input.count())
    await input.fill('abc')
    for (const k of ['ArrowLeft', 'ArrowLeft']) await press(page, k, 90)
    let caret = await input.evaluate((e) => e.selectionStart)
    check('창 입력칸의 ←/→ = 글자 커서', caret === 1, caret)
    await press(page, 'ArrowUp', 90)
    await press(page, 'ArrowDown', 90)
    check('창 입력칸의 ↑/↓ 뒤에도 입력칸에 포커스, 패널 그대로', (await input.evaluate((e) => e === document.activeElement)) && (await ui(page)).panel)
    await press(page, 'Enter', 1200)
    let s = await ui(page)
    check('Enter = 키 만듦, 알약 포커스·패널 그대로', (await page.locator('[data-push-newkey]').count()) === 1 && s.on && s.panel, brief(s))
    w = await where(page)
    info(`키를 만든 뒤 포커스 = ${fmt(w)}`)
    await press(page, 'ArrowDown', 200)
    s = await ui(page)
    check('만든 뒤 ↓ = 패널 안에서 이어감', s.panel && s.inPanel, { s: brief(s), w: await where(page) })
    await reach(page, '보내기 탭(새 키 상자 · 송신 키 1)', 'send')

    await selectTab(page, 'send')
    await focusSel(page, '[data-act="sendkey-menu"]')
    await press(page, 'Enter', 700)
    const menuItem = () => page.evaluate(() => document.activeElement?.getAttribute('data-act') ?? null)
    const m1 = await menuItem()
    await press(page, 'ArrowDown', 90)
    const m2 = await menuItem()
    await press(page, 'ArrowUp', 90)
    const m3 = await menuItem()
    check('송신 키 메뉴: ↑/↓ = 메뉴 안에서', m1 === 'sendkey-rename' && m2 === 'sendkey-delete' && m3 === 'sendkey-rename', [m1, m2, m3])
    await press(page, 'ArrowLeft', 90)
    await press(page, 'ArrowRight', 90)
    s = await ui(page)
    check('송신 키 메뉴에서 ←/→ = 메뉴·패널 그대로(알약으로 안 감)', s.menu === 1 && s.panel && s.on && (await menuItem()) === 'sendkey-rename', brief(s))
    await press(page, 'Escape', 700)
    s = await ui(page)
    check('Esc = 메뉴만 닫음, ⋮에 포커스', !s.menu && s.panel && s.on && (await where(page)).act === 'sendkey-menu', { s: brief(s), w: await where(page) })
    await press(page, 'Enter', 700)
    await press(page, 'ArrowDown', 90)
    await press(page, 'Enter', 800)
    const confirm = page.locator('[data-app-dialog]')
    check('지우기 = 확인 창', (await confirm.count()) === 1, await confirm.count())
    const focusText = () => page.evaluate(() => (document.activeElement?.closest('[data-app-dialog]') ? document.activeElement.textContent : null))
    const f0 = await focusText()
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) await press(page, k, 90)
    s = await ui(page)
    check('확인 창이 겹친 동안 화살표 = 뒤 패널로 안 감', (await confirm.count()) === 1 && s.panel && s.on && !s.at, { f0, f1: await focusText(), s: brief(s) })
    await press(page, 'Escape', 800)
    s = await ui(page)
    check('Esc = 확인 창만 닫음(패널 그대로, 켜진 채)', (await confirm.count()) === 0 && s.panel && s.on, brief(s))
    await press(page, 'ArrowDown', 200)
    check('확인 창을 닫은 뒤 화살표 = 패널 안 이동', (await ui(page)).inPanel, { s: brief(await ui(page)), w: await where(page) })

  })

  // 패널에서 연 것(메뉴·확인 창·이름 창)이 겹친 채 Alt
  await step('B7b(패널 위에 겹친 채 Alt)', async () => {
    for (const k of await must('GET', '/push/send-keys')) await A().call('DELETE', `/push/send-keys/${k.id}`)
    await must('POST', '/push/send-keys', { name: 'over' })
    const page = await open('a')
    const toSend = async () => {
      await openMain(page)
      await clickTerm(page)
      await openPanel(page)
      await selectTab(page, 'send')
      await focusSel(page, '[data-act="sendkey-menu"]')
    }
    await toSend()
    await press(page, 'Enter', 700)
    check('(전제) 송신 키 메뉴 열림', (await ui(page)).menu === 1)
    // 원인 추적용: Alt 뒤 포커스가 옮겨 가는 순서
    await page.evaluate(() => {
      const log = (window.__f18 = [])
      const t0 = performance.now()
      const name = (e) => e?.getAttribute?.('data-act') ?? e?.closest?.('[data-term-uid]')?.tagName.concat('(term)') ?? (e?.hasAttribute?.('data-push-bell') ? 'bell' : (e?.getAttribute?.('role') ?? e?.tagName))
      for (const type of ['focusin', 'focusout']) document.addEventListener(type, (e) => log.push(`${Math.round(performance.now() - t0)} ${type === 'focusin' ? '+' : '-'}${name(e.target)}`), true)
    })
    await press(page, 'Alt', 900)
    info(`포커스 순서(ms, + 받음 - 잃음) = ${(await page.evaluate(() => window.__f18)).join(' ')}`)
    let s = await ui(page)
    check('송신 키 메뉴가 열린 채 Alt 한 번 = 다 닫고 꺼짐', off(s), brief(s))
    await backInTerm(page, '송신 키 메뉴에서 Alt: 원래 터미널로 돌아와 글자가 들어감')

    await toSend()
    await press(page, 'Enter', 700)
    await press(page, 'ArrowDown', 90)
    await press(page, 'Enter', 800)
    const confirm = page.locator('[data-app-dialog]')
    check('(전제) 지우기 확인 창', (await confirm.count()) === 1)
    await press(page, 'Alt', 800)
    s = await ui(page)
    info(`확인 창이 겹친 채 Alt 한 번 = ${fmt(brief(s))}, 확인 창 ${await confirm.count()}`)
    check('확인 창이 겹친 채 Alt = 창을 남겨 두거나 다 닫음(반쯤 닫히지 않음)', ((await confirm.count()) === 1 && s.panel && s.on) || ((await confirm.count()) === 0 && off(s)), { s: brief(s), confirm: await confirm.count() })
    if (await confirm.count()) await press(page, 'Escape', 800)
    await press(page, 'Alt', 900)
    s = await ui(page)
    check('확인 창을 Esc로 닫은 뒤 Alt = 다 닫고 꺼짐', off(s), brief(s))
    await backInTerm(page, '확인 창 뒤 Alt: 원래 터미널로 돌아와 글자가 들어감')

    await toSend()
    await focusSel(page, '[data-act="sendkey-add"]')
    await press(page, 'Enter', 800)
    const input = page.locator('.MuiDialog-root input')
    check('(전제) 이름 입력 창', (await input.count()) === 1)
    await press(page, 'Alt', 800)
    s = await ui(page)
    info(`이름 입력 창이 겹친 채 Alt 한 번 = ${fmt(brief(s))}, 입력 창 ${await input.count()}`)
    check('이름 입력 창이 겹친 채 Alt = 창을 남겨 두거나 다 닫음', ((await input.count()) === 1 && s.panel && s.on) || ((await input.count()) === 0 && off(s)), { s: brief(s), input: await input.count() })
    if (await input.count()) await press(page, 'Escape', 800)
    await press(page, 'Alt', 900)
    await expectUi(page, '창을 닫은 뒤 Alt = 다 닫고 꺼짐', off)
    await backInTerm(page, '이름 창 뒤 Alt: 원래 터미널로 돌아와 글자가 들어감')
  })

  await step('B8(Esc 한 단계씩 · Alt 다 닫기 · ↓ 누르고 있기)', async () => {
    await clearInbox('a')
    addInbox('a', many(6, '반복'))
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    await openPanel(page)
    await press(page, 'Escape', 700)
    let s = await ui(page)
    check('Esc = 패널만 닫고 종', s.on && s.at === 'bell' && !s.panel, brief(s))
    await press(page, 'Escape', 500)
    await expectUi(page, 'Esc = 탁자', off)
    await backInTerm(page, '터미널에 글자(Esc 두 번)')
    await sleep(500)
    const got = await gotBytes(page, async () => {
      await openPanel(page)
      await presses(page, 'ArrowUp', 2)
      await press(page, 'Alt', 900)
    })
    s = await ui(page)
    check('패널에서 Alt 한 번 = 다 닫고 탁자, 터미널로 샌 바이트 없음', off(s) && got === '', { got, s: brief(s) })
    await backInTerm(page, '터미널에 글자(패널에서 Alt)')
    await sleep(500)
    await openPanel(page)
    await presses(page, 'ArrowUp', 4)
    for (let i = 0; i < 14; i++) {
      await page.keyboard.down('ArrowDown')
      await sleep(40)
    }
    await page.keyboard.up('ArrowDown')
    await sleep(600)
    s = await ui(page)
    check('↓ 누르고 있기 = 맨 아래 줄에서 멈춤(패널 열린 채)', s.on && s.panel && (await where(page)).row === (await titles(page)).at(-1), { s: brief(s), w: await where(page) })
    await press(page, 'ArrowDown', 700)
    s = await ui(page)
    check('다시 누르면 닫고 종', s.on && s.at === 'bell' && !s.panel, brief(s))
    await press(page, 'ArrowRight', 200)
    check('이어서 → = 계정 알약', (await ui(page)).at === 'r')
  })
}

// ============================================================ dir: 고른 디렉토리 카드와 겹치지 않음
async function gDir() {
  await step('D1(알약 포커스 중 화살표·Ctrl+화살표·Enter를 카드가 안 받음)', async () => {
    const page = await open('a')
    const posts = goPosts(page)
    await openMain(page)
    await pick(page, M.f)
    await press(page, 'ArrowRight')
    await press(page, 'ArrowRight')
    const i0 = await gridAt(page, M.f), c0 = await crumbs(page, M.f), cam0 = await settleCam(page)
    check('(전제) 고른 폴더 카드, 칸 포커스 1', i0 === 1, i0)
    const same = async (name) => {
      const input = await loc(page, M.f).locator('[data-path-input]').count()
      const now = { i: await gridAt(page, M.f), c: input ? null : await crumbs(page, M.f), sel: await selected(page), posts: posts.length, input }
      check(name, now.i === i0 && now.c === c0 && now.sel === String(M.f) && !now.posts && !now.input && sameCam(await settleCam(page), cam0), now)
    }
    const COMBOS = ['Control+ArrowUp', 'Control+ArrowDown', 'Control+ArrowLeft', 'Control+ArrowRight']
    await enter(page)
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowLeft', ...COMBOS]) await press(page, k, 120)
    await sleep(300)
    await same('알약에서 ←/→·Ctrl+화살표 = 카드 그대로')
    await toAt(page, 'r')
    await press(page, 'Enter', 700)
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowUp', ...COMBOS]) await press(page, k, 120)
    await same('메뉴 안 화살표·Ctrl+화살표 = 카드 그대로')
    await press(page, 'Escape', 700)
    await press(page, 'ArrowLeft', 200)
    await press(page, 'ArrowUp', 900)
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...COMBOS]) await press(page, k, 120)
    await same('알림 패널 안 화살표·Ctrl+화살표 = 카드 그대로')
    await press(page, 'Alt', 800)
    await expectUi(page, '나옴', off)
    await same('나온 직후 카드 그대로(고른 채)')
    await press(page, 'ArrowRight', 200)
    check('나온 뒤 → = 칸 포커스 이동', (await gridAt(page, M.f)) === i0 + 1, await gridAt(page, M.f))
    await press(page, 'ArrowLeft', 200)
    await press(page, 'ArrowLeft', 200)
    await press(page, 'Enter', 800)
    await eq('나온 뒤 Enter = 폴더로 들어감', () => crumbs(page, M.f), `${c0}/d01`)
    await press(page, 'Control+ArrowUp', 800)
    await eq('나온 뒤 Ctrl+위 = 상위', () => crumbs(page, M.f), c0)
    // Ctrl+L은 카드가 늘 받는 기존 단축키(약속의 목록에 없음) -> 기록만
    await enter(page)
    await press(page, 'Control+l', 700)
    info(`알약 포커스 중 Ctrl+L = 경로 입력칸 ${await loc(page, M.f).locator('[data-path-input]').count()}, ${fmt(brief(await ui(page)))}`)
  })

  await step('D2(마우스로 알약을 눌렀다 닫은 뒤의 화살표 = 디렉토리 카드)', async () => {
    const page = await open('a')
    await openMain(page)
    for (const [label, sel] of [['계정 알약', '[aria-label="계정"]'], ['탁자 알약', '[aria-label="탁자 고르기"]'], ['종', '[data-push-bell]']]) {
      await openMain(page)
      await pick(page, M.f)
      await press(page, 'ArrowRight')
      await page.locator(sel).click()
      await sleep(800)
      await press(page, 'Escape', 800)
      const s = await ui(page)
      const i0 = await gridAt(page, M.f)
      await press(page, 'ArrowRight', 200)
      const i1 = await gridAt(page, M.f)
      check(`${label} 마우스로 열고 Esc: 알약 포커스 아님, → = 칸 포커스 이동`, !s.on && i1 === i0 + 1 && (await rings(page)) === '000', { s: brief(s), i0, i1 })
    }
  })
}

// ============================================================ roles: 손님 · 폰
const footLook = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-corner-pill]')].map((p) => {
      const r = p.getBoundingClientRect(), c = getComputedStyle(p)
      return {
        side: p.getAttribute('data-corner-pill'),
        box: [r.x, r.y, r.width, r.height].map((v) => Math.round(v)),
        radius: c.borderRadius,
        buttons: [...p.querySelectorAll(':scope > button')].map((b) => {
          const q = b.getBoundingClientRect(), s = getComputedStyle(b)
          return { box: [q.x, q.y, q.width, q.height].map((v) => Math.round(v)), radius: s.borderRadius, ring: s.boxShadow }
        }),
      }
    }),
  )

async function gRoles() {
  allow(/status of (401|403|404)/)

  await step('R1(손님: 왼쪽에 단추 없음 = 종부터)', async () => {
    const hash = await newBoard('f18-guest')
    await parkRoot(hash)
    const zone = await must('POST', `/boards/${hash}/zones`, { name: '손님 자리', x: 32, y: 112, w: 640, h: 480 })
    const link = await must('POST', `/zones/${zone.id}/invites`, { level: 30, expiresIn: 3600, allowGuest: true })
    const ctx = await T.browser.newContext({ ...PC, locale: 'ko-KR' })
    const res = await ctx.request.post(`${WEB_URL}/api/invites/${link.token}/accept`, { data: { guestName: 'f18손님' } })
    check('(전제) 손님 입장', res.status() === 200, res.status())
    const state = await ctx.storageState()
    await ctx.close()
    const page = await open('guest', { state })
    await goBoard(page, hash)
    await page.waitForSelector('[data-guest-tag]')
    check('(전제) 왼쪽 알약에 단추 없음', (await page.locator('[data-corner-pill="l"] button').count()) === 0)
    await enter(page)
    await expectUi(page, '손님: Alt 두 번 = 종부터', (s) => s.on && s.at === 'bell')
    const seen = [(await ui(page)).at]
    for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft']) {
      await press(page, k, 120)
      seen.push((await ui(page)).at)
    }
    check('손님: 종 <-> 아이디(왼쪽 끝 = 종)', seen.join(' ') === 'bell bell r r bell bell', seen)
    await toAt(page, 'r')
    await press(page, 'ArrowUp', 700)
    let s = await ui(page)
    const texts = await menuTexts(page)
    check('손님: 아이디 메뉴 = 나가기 하나에 포커스', fmt(texts) === fmt(['나가기']) && s.item === '나가기', { texts, s: brief(s) })
    await press(page, 'ArrowUp', 100)
    check('손님: ↑ = 그대로', (await ui(page)).item === '나가기')
    await press(page, 'ArrowDown', 700)
    s = await ui(page)
    check('손님: ↓ = 닫고 알약', s.on && s.at === 'r' && !s.menu, brief(s))
    await press(page, 'ArrowLeft', 150)
    await press(page, 'ArrowUp', 900)
    s = await ui(page)
    const tabs = await page.locator('[data-push-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-push-tab')))
    check('손님: 종 ↑ = 패널(탭 둘), 안에 포커스', s.panel && s.inPanel && tabs.join(',') === 'inbox,settings', { s: brief(s), tabs })
    await reach(page, '손님 받은 알림 탭', 'inbox')
    await reach(page, '손님 설정 탭', 'settings')
    await press(page, 'Alt', 800)
    await expectUi(page, '손님: Alt = 꺼짐', off)
  })

  await step('R2(폰 390x844: 겉모양 · 키보드로 들어가기)', async () => {
    const page = await open('a', { phone: true })
    await goBoard(page, M.hash, '0,0,0.6')
    const a = await footLook(page)
    check('평소 = 알약 높이 34, 단추에 테두리 없음', a.length === 2 && a.every((p) => p.box[3] === 34 && p.buttons.every((b) => b.ring === 'none')), a)
    info(`폰 알약 = ${fmt(a)}`)
    await page.screenshot({ path: `${OUT}/phone-foot.png` })
    await page.locator('[data-corner-pill="l"]').screenshot({ path: `${OUT}/phone-left.png` })
    await page.locator('[data-corner-pill="r"]').screenshot({ path: `${OUT}/phone-right.png` })
    // 이번에 늘 적용되게 바뀐 겉모양 = 알약 단추의 둥글기 -> 지운 것(전 모양)과 픽셀이 같은지
    const shot = async () => Promise.all(['l', 'r'].map((side) => page.locator(`[data-corner-pill="${side}"]`).screenshot()))
    await sleep(900) // 앞에서 누른 단추의 물결 효과가 사라진 뒤
    const now = await shot()
    const style = await page.addStyleTag({ content: '[data-corner-pill] > button[data-foot-stop]{border-radius:0 !important}' })
    await sleep(300)
    const before = await shot()
    await style.evaluate((e) => e.remove())
    for (const [i, side] of ['left', 'right'].entries()) {
      writeFileSync(`${OUT}/phone-${side}.png`, now[i])
      writeFileSync(`${OUT}/phone-${side}-before.png`, before[i])
    }
    const gaps = []
    for (const i of [0, 1]) gaps.push(await pixelGap(page, now[i], before[i]))
    check('폰 알약 = 단추 둥글기를 지운 전 모양과 같아 보임(왼쪽·오른쪽, 색 차이 12 이하)', gaps.every((g) => g <= 12), gaps) // 종 칸이 파랄 때(안 읽은 알림) 모서리 가장자리가 8까지 다름
    await page.locator('[aria-label="계정"]').tap()
    await sleep(600)
    await press(page, 'Escape', 600)
    const b = await footLook(page)
    check('눌렀다 닫아도 테두리·크기 그대로', fmt(a) === fmt(b), { a, b })
    await page.evaluate(() => document.activeElement?.blur()) // 들어가기 전 포커스가 알약이면 거기로 돌려주는 것이 맞음
    await enter(page)
    await expectUi(page, '폰(블루투스 키보드): Alt 두 번 = 왼쪽 알약', (s) => s.on && s.at === 'l')
    await toAt(page, 'bell')
    await press(page, 'ArrowUp', 1000)
    let s = await ui(page)
    check('폰: 종 ↑ = 아래 시트, 안에 포커스', s.panel && s.inPanel, brief(s))
    await reach(page, '폰 시트 받은 알림 탭', 'inbox')
    await press(page, 'Alt', 800)
    await expectUi(page, '폰: Alt = 닫고 꺼짐', off)
  })
}

// ============================================================ keys: 기본 키(이동 = 왼쪽 Shift) · Alt를 저장한 계정
const center = async (l) => {
  const b = await l.boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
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
const normal = (s) => !s.cam && !s.spot && !s.sel && !s.quick && !s.gauge && !s.on

async function gKeys() {
  await step('K1(새 계정: 왼쪽 Shift 길게·두 번 = 이동 모드, 뗄 때)', async () => {
    const s0 = await settingsOf('a')
    check('(전제) 모드 키를 저장한 적 없는 계정', !s0.moveKey && !s0.selKey && !s0.footKey, s0)
    const page = await open('a')
    await openMain(page)
    await page.keyboard.down('Shift')
    await sleep(450)
    const a = await ui(page)
    await sleep(600)
    const b = await ui(page)
    await page.keyboard.up('Shift')
    await sleep(500)
    const c = await ui(page)
    check('Shift 0.45초 = 이동 게이지, 1.05초 = 다 참(아직 안 켜짐), 뗄 때 이동 모드', a.gauge === 'move' && !a.cam && b.ready && !b.cam && c.cam && c.spot, { a: brief(a), b: brief(b), c: brief(c) })
    await hold(page, 'Shift')
    await expectUi(page, '다시 길게 = 끔', normal)
    await sleep(400)
    await twice(page, 'Shift')
    await expectUi(page, 'Shift 두 번 = 이동 모드', (s) => s.cam && s.spot)
    await sleep(400)
    await twice(page, 'Shift')
    await expectUi(page, '다시 두 번 = 끔', normal)
    await sleep(400)
    await press(page, 'Shift', 800)
    check('Shift 한 번 = 아무 일 없음', normal(await ui(page)), brief(await ui(page)))
    await hold(page, 'Shift', 500)
    check('0.5초에 뗌 = 아무 일 없음', normal(await ui(page)), brief(await ui(page)))
    await twice(page, 'ShiftRight')
    check('오른쪽 Shift 두 번 = 아무 일 없음', normal(await ui(page)), brief(await ui(page)))
    await eq('[이동] 단추 안내 = 왼쪽 Shift', async () => (await page.locator('[data-cam-toggle]').getAttribute('title')).includes('왼쪽 Shift 길게 · 두 번'), true)
    await hold(page, 'Alt')
    await expectUi(page, '왼쪽 Alt 길게 = 알약 포커스(이동 모드 아님)', (s) => s.on && !s.cam)
  })

  await step('K2(Shift+화살표: 0.2초 앞 = 터미널, 뒤 = 카드 고르기)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    for (const [ms, key, want] of [[30, 'ArrowLeft', '1b 5b 31 3b 32 44'], [110, 'ArrowRight', '1b 5b 31 3b 32 43']]) {
      let s
      const got = await gotBytes(page, async () => {
        await page.keyboard.down('Shift')
        await sleep(ms)
        await page.keyboard.press(key)
        await sleep(900)
        s = await ui(page)
        await page.keyboard.up('Shift')
      })
      check(`Shift ${ms}ms 뒤 ${key} = 터미널이 Shift+화살표를 받음, 카드 안 고름·모드 없음`, got === want && normal(s) && (await selected(page)) !== String(M.f) && (await inTerm(page)), { got, want, s: brief(s), sel: await selected(page) })
      await sleep(400)
    }
    let during
    const got = await gotBytes(page, async () => {
      await page.keyboard.down('Shift')
      await sleep(350)
      await page.keyboard.press('ArrowLeft')
      await sleep(400)
      during = { sel: await selected(page), s: await ui(page) }
      await page.keyboard.up('Shift')
      await sleep(500)
    })
    const after = await ui(page)
    check('Shift 0.35초 뒤 ← = 왼쪽 카드(폴더)를 고름, 터미널은 안 받음', got === '' && during.sel === String(M.f), { got, sel: during.sel, s: brief(during.s) })
    check('떼면 평소 모드', normal(after), brief(after))
    await page.keyboard.down('Shift')
    await sleep(350)
    await page.keyboard.press('ArrowRight')
    await sleep(300)
    await page.keyboard.up('Shift')
    await sleep(500)
    check('Shift 0.35초 뒤 → = 오른쪽 카드(터미널)로', (await selected(page)) === String(M.t.id), await selected(page))
  })

  await step('K3(Shift+글자 = 대문자 입력, 모드 없음)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    for (const [ms, key, want] of [[60, 'KeyA', '41'], [500, 'KeyB', '42'], [1100, 'KeyC', '43']]) {
      let s
      const got = await gotBytes(page, async () => {
        await page.keyboard.down('Shift')
        await sleep(ms)
        await page.keyboard.press(key)
        await sleep(1000)
        s = await ui(page)
        await page.keyboard.up('Shift')
      })
      check(`Shift ${ms}ms 뒤 ${key.slice(3)} = 대문자만, 모드 안 켜짐`, got === want && !s.cam && !s.gauge && !(await ui(page)).cam, { got, s: brief(s), after: brief(await ui(page)) })
      await sleep(400)
    }
    const got = await gotBytes(page, async () => {
      for (const k of ['Shift+KeyH', 'KeyI', 'Shift+Digit1']) await press(page, k, 60)
    })
    check('빠르게 섞어 친 Shift+글자 = 그대로', got === '48 69 21' && !(await ui(page)).cam, got)
  })

  await step('K4(Shift+끌기 = 화면 이동)', async () => {
    const page = await open('a')
    await openMain(page)
    await clickTerm(page)
    const c0 = await settleCam(page)
    const a = await dragWith(page, 'Shift', BLANK, { x: -120, y: -80 })
    check('Shift+끌기(바탕) = 간이 이동으로 화면 이동, 떼면 평소', (a.during.cam || a.during.quick) && Math.abs(a.cam.tx - c0.tx + 120) < 4 && Math.abs(a.cam.ty - c0.ty + 80) < 4 && normal(a.after), { during: brief(a.during), c0, cam: a.cam, after: brief(a.after) })
    await openMain(page)
    const at = await center(loc(page, M.t.id).locator('.xterm-screen'))
    const c1 = await settleCam(page)
    const b = await dragWith(page, 'Shift', at, { x: -100, y: 40 })
    info(`(알려 둔 겹침) 터미널 위 Shift+끌기 = 카메라 ${fmt({ dx: b.cam.tx - c1.tx, dy: b.cam.ty - c1.ty })}`)
  })

  await step('K5(moveKey=AltLeft 저장 계정: Alt = 이동 모드, 알약 포커스 꺼짐)', async () => {
    await putSetting('m', 'moveKey', 'AltLeft')
    const hash = await newBoard('f18-alt', 'm')
    const page = await open('m')
    await goBoard(page, hash)
    await page.keyboard.down('Alt')
    await sleep(450)
    const g = await ui(page)
    await sleep(600)
    const h = await ui(page)
    await page.keyboard.up('Alt')
    await sleep(400)
    check('Alt 길게 = 이동 게이지 -> 0.8초에 이동 모드(알약 포커스 아님)', g.gauge === 'move' && h.cam && !h.on, { g: brief(g), h: brief(h) })
    await hold(page, 'Alt')
    await expectUi(page, '다시 길게 = 끔', normal)
    await sleep(400)
    await twice(page)
    await expectUi(page, 'Alt 두 번 = 이동 모드', (s) => s.cam && !s.on)
    await sleep(400)
    await twice(page)
    await expectUi(page, '다시 두 번 = 끔(알약 포커스 안 켜짐)', normal)
    await hold(page, 'Shift')
    check('Shift 길게 = 아무 일 없음', normal(await ui(page)), brief(await ui(page)))
    await openSettings(page)
    const hint = await hintOf(page, 'footKey')
    check('설정 창 "아래 알약 키" = 붉은 안내', hint.tone === 'err' && hint.text === '이동 모드 키와 같아 작동하지 않습니다. 다른 키로 바꾸세요', hint)
    const others = [await hintOf(page, 'moveKey'), await hintOf(page, 'selKey')]
    check('다른 두 줄은 평소 안내', others.every((x) => x.tone !== 'err'), others)
    await dlg(page).locator('.MuiDialog-paper').screenshot({ path: `${OUT}/settings-alt-account.png` })
  })
}

// ============================================================ set: 설정 창 "아래 알약 키"
const dlg = (page) => page.locator('[data-dialog="account"]')
async function openSettings(page, touch = false) {
  const tap = (l) => (touch ? l.tap() : l.click())
  await tap(page.locator('[aria-label="계정"]'))
  await tap(page.locator('[role=menu] [data-act="settings"]'))
  await dlg(page).locator('[data-settings]').waitFor({ timeout: 8000 })
  await page.locator('[role=menu]').waitFor({ state: 'detached' })
  await sleep(400)
}
async function closeSettings(page) {
  if (!(await dlg(page).count())) return
  await dlg(page).locator('[data-dialog-btn="close"]').click()
  await dlg(page).waitFor({ state: 'detached' })
  await sleep(400)
}
const group = (page, setting) => dlg(page).locator(`[data-setting="${setting}"]`)
const keyBtn = (page, k) => group(page, k).locator('[data-key]')
const keyVal = (page, k) => keyBtn(page, k).getAttribute('data-key')
const keyVals = async (page) => ({ move: await keyVal(page, 'moveKey'), sel: await keyVal(page, 'selKey'), foot: await keyVal(page, 'footKey') })
const segVals = (page, setting) => group(page, setting).locator('[data-value]').evaluateAll((els) => els.map((e) => e.dataset.value).join(','))
const rowOf = (page, setting) => dlg(page).locator('[data-setting-row]').filter({ has: page.locator(`[data-setting="${setting}"]`) })
const hintOf = (page, setting) =>
  rowOf(page, setting).evaluate((row) => {
    const h = row.querySelector('[data-setting-hint]')
    return h ? { tone: h.getAttribute('data-setting-hint'), text: h.textContent } : null
  })
async function capture(page, k, key) {
  await keyBtn(page, k).click()
  await group(page, k).locator('[data-capture]').waitFor()
  await press(page, key, 500)
}
const DEFAULTS = { move: 'ShiftLeft', sel: 'Control', foot: 'AltLeft' }
const reset = () => putKeys('s', DEFAULTS.move, DEFAULTS.sel, DEFAULTS.foot)
const footOnBy = async (page, how, name, want = true) => {
  await how()
  await sleep(300)
  const s = await ui(page)
  check(name, s.on === want && (!want || !!s.at), brief(s))
  if (s.on) await press(page, 'Escape', 500)
  if (s.cam || s.sel) await press(page, 'Escape', 500)
  await sleep(400)
}

async function gSet() {
  allow(/status of (400|401|404)/)
  let hash
  const board = async () => (hash ??= await newBoard('f18-set', 's'))

  await step('S1(셋째 줄 · 직접 눌러 등록 F8 · 고정 단축키 목록)', async () => {
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    await goBoard(page, await board())
    await openSettings(page)
    const names = await dlg(page).locator('[data-setting-row]').evaluateAll((els) => els.map((e) => e.firstElementChild.firstElementChild.textContent))
    const i = names.indexOf('이동 모드 키')
    check('단축키 묶음 = 이동 모드 키 · 선택 모드 키 · 아래 알약 키', fmt(names.slice(i, i + 3)) === fmt(['이동 모드 키', '선택 모드 키', '아래 알약 키']), names)
    await eq('처음 = 왼쪽 Shift · Ctrl · 왼쪽 Alt', () => keyVals(page), DEFAULTS)
    check('칸 글자', (await keyBtn(page, 'moveKey').innerText()).trim() === '왼쪽 Shift' && (await keyBtn(page, 'footKey').innerText()).trim() === '왼쪽 Alt')
    const h0 = await hintOf(page, 'footKey')
    check('안내 글', h0.text === '길게 또는 두 번 = 화면 아래 알약(탁자·알림·계정)으로 · 한 번 = 돌아가기', h0)
    await keyBtn(page, 'footKey').click()
    await eq('칸 누름 = 등록 상태 + [취소]·[사용 안 함]', async () => [(await keyBtn(page, 'footKey').innerText()).trim(), await segVals(page, 'footKey')], ['키를 누르세요…', 'cancel,none'])
    await press(page, 'a', 200)
    check('글자 키는 거절', (await hintOf(page, 'footKey')).tone === 'err' && (await group(page, 'footKey').locator('[data-capture]').count()) === 1)
    await press(page, 'F8', 600)
    await eq('F8 등록 = 계정 저장', async () => [await keyVal(page, 'footKey'), (await serverKeys('s')).foot], ['F8', 'F8'])
    await eq('F키 안내', async () => (await hintOf(page, 'footKey')).text, 'F8 키는 이제 터미널에서 쓸 수 없습니다')
    await dlg(page).locator('[data-act="fixed-keys"]').click()
    const text = (await dlg(page).locator('[data-fixed-keys]').innerText()).replace(/\s+/g, ' ')
    check('고정 단축키 목록에 "화면 아래 알약에 포커스했을 때"', ['화면 아래 알약에 포커스했을 때', '옆 알약', '열기(Enter도 같음)', '탁자로 돌아가기(Esc도 같음)'].every((t) => text.includes(t)), text)
    await dlg(page).locator('.MuiDialogContent-root').evaluate((e) => (e.scrollTop = e.scrollHeight))
    await dlg(page).locator('.MuiDialog-paper').screenshot({ path: `${OUT}/settings-keys.png` })
    await closeSettings(page)
    await footOnBy(page, () => hold(page, 'F8'), 'F8 길게 = 알약 포커스')
    await footOnBy(page, () => twice(page, 'F8'), 'F8 두 번 = 알약 포커스')
    await enter(page).catch(() => {})
    check('앞 키 왼쪽 Alt = 안 들어감', !(await ui(page)).on, brief(await ui(page)))
    await footOnBy(page, () => hold(page, 'Alt'), '왼쪽 Alt 길게 = 아무 일 없음', false)
    await twice(page, 'F8')
    check('(전제) 켜짐', (await ui(page)).on)
    await press(page, 'F8', 600)
    await expectUi(page, 'F8 한 번 = 돌아감', (s) => !s.on && !s.menu && !s.panel)
  })

  await step('S2(사용 안 함 · 기본값)', async () => {
    await reset()
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    await goBoard(page, await board())
    await openSettings(page)
    await keyBtn(page, 'footKey').click()
    await group(page, 'footKey').locator('[data-value="none"]').click()
    await eq('[사용 안 함] = 서버 none', async () => [await keyVal(page, 'footKey'), (await serverKeys('s')).foot, (await keyBtn(page, 'footKey').innerText()).trim()], ['none', 'none', '사용 안 함'])
    await closeSettings(page)
    await footOnBy(page, () => hold(page, 'Alt'), '사용 안 함: Alt 길게 = 아무 일 없음', false)
    await footOnBy(page, () => twice(page), '사용 안 함: Alt 두 번 = 아무 일 없음', false)
    await openSettings(page)
    await group(page, 'footKey').locator('[data-value="default"]').click()
    await eq('[기본값] = 왼쪽 Alt', async () => [await keyVal(page, 'footKey'), (await serverKeys('s')).foot], ['AltLeft', 'AltLeft'])
    await closeSettings(page)
    await footOnBy(page, () => twice(page), '기본값 뒤 Alt 두 번 = 알약 포커스')
  })

  await step('S3(이 브라우저만)', async () => {
    await reset()
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    await goBoard(page, await board())
    await openSettings(page)
    await dlg(page).locator('[data-scope-pick] [data-value="browser"]').click()
    await capture(page, 'footKey', 'F9')
    const stored = () => page.evaluate(() => localStorage.getItem('nexus.user.settings.footKey'))
    await eq('이 브라우저 F9 = localStorage만, 계정 그대로', async () => [await keyVal(page, 'footKey'), await stored(), (await serverKeys('s')).foot], ['F9', '"F9"', 'AltLeft'])
    await closeSettings(page)
    await footOnBy(page, () => twice(page, 'F9'), '이 브라우저: F9 두 번 = 알약 포커스')
    await footOnBy(page, () => twice(page), '이 브라우저: 왼쪽 Alt = 아무 일 없음', false)
    const other = await open('s')
    await goBoard(other, await board())
    await footOnBy(other, () => twice(other), '다른 브라우저: 계정 키 Alt 그대로')
    await footOnBy(other, () => twice(other, 'F9'), '다른 브라우저: F9 = 아무 일 없음', false)
    await page.bringToFront()
    await openSettings(page)
    await dlg(page).locator('[data-scope-pick] [data-value="browser"]').click()
    await group(page, 'footKey').locator('[data-value="inherit"]').click()
    await eq('[계정 따름] = Alt', async () => [await keyVal(page, 'footKey'), await stored()], ['AltLeft', null])
    // 이 브라우저 값끼리 겹치게 된 뒤 한쪽을 계정 따름: 겹치는 상대도 계정 값으로
    await capture(page, 'footKey', 'ShiftLeft')
    const after = await keyVals(page)
    await group(page, 'footKey').locator('[data-value="inherit"]').click()
    await eq('이 브라우저 맞바꿈 뒤 [계정 따름] = 두 역할 다 계정 값', () => keyVals(page), DEFAULTS)
    info(`이 브라우저에서 알약 키 = 왼쪽 Shift 등록 직후 ${fmt(after)}`)
    check('이 브라우저 맞바꿈은 서버를 안 바꿈', fmt(await serverKeys('s')) === fmt(DEFAULTS), await serverKeys('s'))
  })

  await step('S4(세 역할 사이 맞바꿈)', async () => {
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    for (const [role, key, want, msg] of [
      ['footKey', 'ShiftLeft', { move: 'AltLeft', sel: 'Control', foot: 'ShiftLeft' }, '이동 모드 키와 맞바꿨습니다'],
      ['selKey', 'AltLeft', { move: 'ShiftLeft', sel: 'AltLeft', foot: 'Control' }, '아래 알약 키와 맞바꿨습니다'],
      ['moveKey', 'AltLeft', { move: 'AltLeft', sel: 'Control', foot: 'ShiftLeft' }, '아래 알약 키와 맞바꿨습니다'],
      ['moveKey', 'ControlLeft', { move: 'ControlLeft', sel: 'ShiftLeft', foot: 'AltLeft' }, '선택 모드 키와 맞바꿨습니다'],
      ['footKey', 'ControlRight', { move: 'ShiftLeft', sel: 'AltLeft', foot: 'ControlRight' }, '선택 모드 키와 맞바꿨습니다'],
    ]) {
      await reset()
      await goBoard(page, await board())
      await openSettings(page)
      await capture(page, role, key)
      const name = `${role} = ${key}`
      await eq(`${name}: 화면 값`, () => keyVals(page), want)
      await eq(`${name}: 서버 값(맞바꾼 둘 다 저장)`, () => serverKeys('s'), want)
      await eq(`${name}: 안내`, async () => (await hintOf(page, role)).text, msg)
      await closeSettings(page)
      await goBoard(page, await board())
      await openSettings(page)
      await eq(`${name}: 새로고침 뒤에도 같음`, () => keyVals(page), want)
      await closeSettings(page)
    }
    // 맞바꾼 키가 실제로 동작
    await putKeys('s', 'AltLeft', 'Control', 'ShiftLeft')
    await goBoard(page, await board())
    await hold(page, 'Alt')
    await expectUi(page, '맞바꿈 뒤: Alt 길게 = 이동 모드', (s) => s.cam && !s.on)
    await hold(page, 'Alt')
    await sleep(400)
    await page.keyboard.down('Shift')
    await sleep(1050)
    const a = await ui(page)
    await page.keyboard.up('Shift')
    await sleep(500)
    const b = await ui(page)
    check('맞바꿈 뒤: Shift = 알약 포커스(다 차면 대기, 뗄 때)', a.gauge === 'foot' && a.ready && !a.on && b.on && !!b.at, { a: brief(a), b: brief(b) })
    await press(page, 'Shift', 700)
    await expectUi(page, 'Shift 한 번 = 돌아감', off)
    await sleep(400)
    await putKeys('s', 'ShiftLeft', 'AltLeft', 'Control')
    await goBoard(page, await board())
    await page.keyboard.down('Control')
    await sleep(1050)
    await page.keyboard.up('Control')
    await sleep(500)
    await expectUi(page, 'Ctrl = 알약 포커스', (s) => s.on && !s.sel)
    await press(page, 'Control', 700)
    await expectUi(page, 'Ctrl 한 번 = 돌아감', off)
    await sleep(400)
    await hold(page, 'Alt')
    await expectUi(page, 'Alt = 선택 모드', (s) => s.sel && !s.on)
  })

  await step('S5(겹쳐서 "사용 안 함"이 되는 경우)', async () => {
    const page = await open('s', { viewport: { width: 1280, height: 1000 } })
    for (const [role, key, want, say] of [
      ['footKey', 'Control', { move: 'AltLeft', sel: 'none', foot: 'Control' }, '선택 모드 키는 사용 안 함이 됐습니다'],
      ['moveKey', 'ControlLeft', { move: 'ControlLeft', sel: 'AltLeft', foot: 'AltLeft' }, '선택 모드 키와 맞바꿨습니다'], // FB5: 알약 키는 전부터 막혀 있었으니 맞바꿈
    ]) {
      await putKeys('s', 'AltLeft', 'Control', 'AltLeft') // 이동 = Alt를 저장한 계정(알약 키는 기본값 Alt라 막힘)
      await goBoard(page, await board())
      await openSettings(page)
      check('(전제) 알약 키 줄 = 붉은 안내', (await hintOf(page, 'footKey')).tone === 'err')
      if (role === 'footKey') {
        // Control(좌우 모두)은 눌러서 못 만듦(왼쪽·오른쪽을 구분) -> 선택 키의 왼쪽 Ctrl을 고름
        await capture(page, role, 'ControlLeft')
        want.foot = 'ControlLeft'
      } else await capture(page, role, key)
      const name = `이동 = Alt 계정에서 ${role} = ${role === 'footKey' ? 'ControlLeft' : key}`
      const got = await keyVals(page)
      const server = await serverKeys('s')
      check(`${name}: 세 키 값(화면·서버)`, fmt(got) === fmt(want) && fmt(server) === fmt(want), { got, server, want })
      const msg = (await hintOf(page, role)).text
      check(`${name}: 안내 "${say}"`, msg === say, msg)
      await closeSettings(page)
    }
  })

  await step('S6(폰 설정 창: 셋째 줄 보기만)', async () => {
    await reset()
    const page = await open('s', { phone: true })
    await goBoard(page, await board())
    await openSettings(page, true)
    for (const k of ['moveKey', 'selKey', 'footKey']) {
      const h = await hintOf(page, k)
      const tag = await keyBtn(page, k).evaluate((e) => e.tagName)
      check(`폰: ${k} = 보기만`, tag !== 'BUTTON' && h.text === '키보드가 있는 기기에서 바꿉니다', { tag, h })
    }
    await eq('폰: 기본값이 보임', () => keyVals(page), DEFAULTS)
    const o = await dlg(page).locator('.MuiDialog-paper').evaluate((p) => {
      const c = p.querySelector('.MuiDialogContent-root')
      return { sw: c.scrollWidth, cw: c.clientWidth }
    })
    check('폰: 가로 넘침 없음', o.sw <= o.cw, o)
    await dlg(page).locator('.MuiDialog-paper').screenshot({ path: `${OUT}/settings-phone.png` })
  })
}

// ===== 실행 =====
const GROUPS = [
  ['enter', '들어가기 · 안 켜짐', gEnter],
  ['exit', '나오기 · 알약 사이', gExit],
  ['menu', '탁자·계정·관리 페이지 메뉴', gMenu],
  ['bell', '알림 패널', gBell],
  ['dir', '고른 디렉토리 카드', gDir],
  ['roles', '손님 · 폰', gRoles],
  ['keys', '기본 키 · Alt 저장 계정', gKeys],
  ['set', '설정 창 "아래 알약 키"', gSet],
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
  for (const key of ['a', 'b', 'm', 's']) APIS[key] = await env.makeUser(`f18-${key}`) // a = 첫 회원(관리자·장비 주인, 키 설정 없음)
  T.A = APIS.a
  T.inst = await env.startWorker(APIS.a)
  console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)
  const rawDir = join(env.fx, 'f18')
  mkdirSync(rawDir, { recursive: true })
  writeFileSync(join(rawDir, 'raw.py'), RAW_PY)
  F = { rawDir, devFolder: await mkNode(APIS.a, 'FOLDER', 'f18-dev', { dev: MAIN }) }

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  for (const key of ['a', 'm', 's']) STATES[key] = await loginState(`f18-${key}`)

  // 탁자: f18-main = 폴더 카드 + 터미널(raw), f18-둘째 = 옮겨 갈 곳
  const k = await mkNode(APIS.a, 'FOLDER', 'k18', { dev: MAIN })
  for (let i = 1; i <= 7; i++) await mkNode(APIS.a, 'FOLDER', `d${num(i)}`, { parent: k })
  await mkNode(APIS.a, 'SCRIPT', 's1.sh', { parent: k, content: '#!/bin/sh\necho F18; sleep 5\n' })
  const hash = await newBoard('f18-main')
  await parkRoot(hash)
  const f = await mkCard(hash, { kind: 'folder', nodeId: k }, { x: 0, y: 0, w: 480, h: 320 })
  H2 = await newBoard('f18-둘째')
  // 구역 스위치 확인용: a가 든 구역 하나(b의 탁자)
  const bh = await newBoard('f18-b', 'b')
  const bz = await APIS.b.must('POST', `/boards/${bh}/zones`, { name: '빌드실', x: 0, y: 0, w: 400, h: 300 })
  await APIS.b.must('PUT', `/zones/${bz.id}/members`, { members: [{ userId: APIS.a.uid, level: 20 }] })
  const t = await mkTerm(hash, [520, 0, 640, 320])
  M = { hash, f, t, ids: [f, t.id] }
  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await T.browser.newContext({ ...PC, storageState: STATES.a })
  const wp = await warm.newPage()
  for (const path of ['/', '/admin', '/devices', '/updater', `/b/${hash}`]) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()
  // 터미널을 raw 모드로(시험 내내 둠)
  const first = await open('a')
  await openMain(first)
  await clickTerm(first)
  if (!(await startRaw(first, t.uid))) throw new Error('raw 시작 실패')
  await closeAll()

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const at = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - at) / 100) / 10}초`)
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
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 600) : ''}`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
