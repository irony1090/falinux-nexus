// F13(웹 푸시 화면) 시험 공용: 결과 모으기 · 창 열기(PC·폰) · 계정 · 보내기/DB 준비 · 흉내(config·브라우저 푸시 API).
// 격리 환경과 기본 도우미는 f4-env·f4-lib을 그대로 가져다 쓴다(고치지 않음). 화면 값은 앱 상수를 읽지 않고 약속 문서(vault REF-web-push.md "화면 시안"·REF-web-push-api.md)대로 여기에 직접 적는다
import { createECDH, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB, SUPERVISOR_URL, WEB_URL } from './f4-env.mjs'
import { psql } from './f2-env.mjs'
import { T, loginUI, setGroup as setF4Group, sleep, waitFor, watch } from './f4-lib.mjs'

export { SUPERVISOR_URL, T, WEB_URL, sleep, waitFor }

export const OUT13 = join(dirname(fileURLToPath(import.meta.url)), 'out/f13')
mkdirSync(OUT13, { recursive: true })

// ===== 결과 =====
export const results = []
export const notes = []
let GROUP = '?'
let focus = null
let shotN = 0
const shots = []
export const setGroup = (g) => {
  GROUP = g
  shotN = 0
  setF4Group(g)
}
export function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : JSON.stringify(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 500) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT13}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
export function skip(name, why) {
  results.push({ group: GROUP, name, status: 'SKIP', note: why })
  console.log(`SKIP  [${GROUP}] ${name}  -- ${why}`)
}
export function info(text) {
  notes.push({ group: GROUP, text })
  console.log(`NOTE  [${GROUP}] ${text}`)
}
export const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])

// 묶음 한 부분: 예외가 나도 다음 부분은 계속(실패로 셈). limit 안에 안 끝나면 그 창을 닫고 실패로 셈
export async function step(name, fn, limit = 100_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) {
      check(`${name} (${limit / 1000}초 안에 끝남)`, false, '시간 초과')
      if (focus && !focus.isClosed()) await within(focus.close().catch(() => {}), 4000)
    }
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' / '))
    await within(focus?.keyboard.press('Escape').catch(() => {}), 3000)
  }
}

// ===== 창 =====
const CTXS = []
export const PC = { viewport: { width: 1280, height: 800 } }
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
export { IPHONE_UA }

// 새 창(컨텍스트 하나 + 페이지 하나). init = 페이지 시작 전에 돌릴 [함수, 인자] 목록, routes = 컨텍스트 route 설정 함수
export async function open({ phone = false, dark = false, state, who = '', permissions, ua, viewport, init = [], routes } = {}) {
  const ctx = await T.browser.newContext({ ...(phone ? PHONE : PC), ...(viewport ? { viewport } : {}), locale: 'ko-KR', colorScheme: dark ? 'dark' : 'light', storageState: state, permissions, userAgent: ua })
  CTXS.push(ctx)
  for (const [fn, arg] of init) await ctx.addInitScript(fn, arg)
  if (routes) await routes(ctx)
  const page = watch(await ctx.newPage(), who)
  focus = page
  return page
}
export const setFocus = (page) => (focus = page)
export async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
export const shot = (page, name) => page.screenshot({ path: `${OUT13}/${name}.png` }).catch(() => {})

// ===== 계정(모두 임시 DB의 시험 계정) =====
export const accounts = {}
export async function account(key) {
  if (accounts[key]) return accounts[key]
  const name = `f13-${key}`
  const api = await T.env.makeUser(name)
  const ctx = await T.browser.newContext(PC)
  const page = await ctx.newPage()
  await loginUI(page, name)
  await sleep(300)
  const state = await ctx.storageState()
  await ctx.close()
  const cfg = await api.must('GET', '/push/config')
  return (accounts[key] = { key, name, api, uid: api.uid, state, pushKey: cfg.pushKey })
}

// 시험 세계: a = 탁자 주인 · b = 구역 둘(빌드실·디자인 리뷰)에 든 회원 · c = 빌드실만 든 회원 · d = 구역 없음. 구역·탁자는 한 번만 만든다
export const world = {}
export const BOARD_NAME = 'f13-탁자'
export async function makeWorld() {
  const a = await account('a'), b = await account('b'), c = await account('c'), d = await account('d')
  const hash = (await a.api.must('POST', '/boards', { name: BOARD_NAME })).hash
  const z1 = await a.api.must('POST', `/boards/${hash}/zones`, { name: '빌드실', x: 0, y: 0, w: 400, h: 300 })
  const z2 = await a.api.must('POST', `/boards/${hash}/zones`, { name: '디자인 리뷰', x: 600, y: 0, w: 400, h: 300 })
  await a.api.must('PUT', `/zones/${z1.id}/members`, { members: [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }] })
  await a.api.must('PUT', `/zones/${z2.id}/members`, { members: [{ userId: b.uid, level: 20 }] })
  Object.assign(world, { a, b, c, d, hash, z1, z2 })
  return world
}

// ===== 보내기·DB(시험 준비용) =====
const keyCache = new Map() // uid -> 송신 키
export async function sendKeyOf(acc) {
  if (!keyCache.has(acc.uid)) keyCache.set(acc.uid, (await acc.api.must('POST', '/push/send-keys', { name: 'f13-시험' })).key)
  return keyCache.get(acc.uid)
}
export const forgetSendKey = (acc) => keyCache.delete(acc.uid)
// 송신 키(Bearer)로 보냄 -> {status, body}
export async function sendFrom(acc, body, key) {
  const k = key ?? (await sendKeyOf(acc))
  const r = await fetch(SUPERVISOR_URL + '/api/push/send', { method: 'POST', headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const text = await r.text()
  let json = text
  try {
    json = JSON.parse(text)
  } catch {}
  return { status: r.status, body: json }
}
export const clearInboxOf = (acc) => acc.api.call('DELETE', '/push/inbox')
export const inboxOf = async (acc) => (await acc.api.must('GET', '/push/inbox?size=100')).items
export const configOf = (acc) => acc.api.must('GET', '/push/config')
export const sql = (text) => psql(text, DB)
// 받은 알림 여러 개를 DB에 바로 넣음(31개 이상·99+ 시험 — 보내기 횟수 제한 분당 30을 피함). 제목 "<prefix> 1"…"<prefix> n", 번호가 클수록 최신
export function bulkInbox(acc, n, prefix = '대량') {
  sql(`INSERT INTO push_inbox (user_id, sender_id, sender_name, title, body, link, created_at) SELECT ${acc.uid}, ${world.b.uid}, '${world.b.name}', '${prefix} ' || g, '본문 ' || g, '', NOW() - ((${n} - g) || ' seconds')::interval FROM generate_series(1, ${n}) g`)
}
export const subCount = (acc) => Number(sql(`SELECT count(*) FROM push_subscriptions WHERE user_id = ${acc.uid}`))

// ===== 화면 도우미 =====
export const cnt = (page, s) => page.locator(s).count()
export const txt = async (page, s) => ((await page.locator(s).count()) ? (await page.locator(s).first().innerText()).replace(/\s+/g, ' ').trim() : '')
export const attr = (page, s, name) => page.locator(s).first().getAttribute(name)
export const rectOf = (page, s) =>
  page.locator(s).first().evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }
  })
export const bodyText = (page) => page.locator('body').innerText()
export const noScrollX = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
export const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText())
export const CLIP = ['clipboard-read', 'clipboard-write']

export const PILL = '[data-corner-pill="r"]'
export const BELL = '[data-push-bell]'
export const PANEL = '[data-push-panel]'
export const BODY = '[data-push-body]'
export async function goHome(page) {
  await page.goto(WEB_URL + '/')
  await page.waitForSelector(BELL, { timeout: 25000 })
  await sleep(700)
}
const tapOrClick = (loc, phone) => (phone ? loc.tap() : loc.click())
export async function openPanel(page, phone = false) {
  await tapOrClick(page.locator(BELL), phone)
  await page.waitForSelector(PANEL, { timeout: 8000 })
  await sleep(400) // 열리는 움직임
}
export async function tab(page, t, phone = false) {
  await tapOrClick(page.locator(`[data-push-tab=${t}]`), phone)
  await sleep(350)
}
// 패널 상자(PC = Popover 종이, 폰 = Drawer 종이)
export const paperRect = (page) =>
  page.locator(PANEL).evaluate((el) => {
    const r = el.closest('.MuiPaper-root').getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }
  })
export const pillRect = (page) => rectOf(page, PILL)
export const unreadOf = async (page) => Number(await attr(page, BELL, 'data-push-unread'))
export const waitUnread = (page, n, ms = 6000) => waitFor(async () => (await unreadOf(page)) === n, ms, 150)
export const titlesOf = async (page) => (await page.locator('[data-push-item] [data-push-title]').allInnerTexts()).map((t) => t.trim())
export const itemOf = (page, title) => page.locator('[data-push-item]').filter({ has: page.locator('[data-push-title]', { hasText: title }) })
export const rowsCount = (page) => cnt(page, '[data-push-item]')
export const isUnreadRow = async (row) => (await row.getAttribute('data-unread')) !== null

// 앱 확인·알림 창([data-app-dialog])
export const APPDLG = '[data-app-dialog]'
export async function answer(page, key = 'ok', phone = false) {
  const b = page.locator(`${APPDLG} [data-dialog-btn="${key}"]`)
  await b.waitFor()
  await sleep(250)
  await tapOrClick(b, phone)
  await page.locator(APPDLG).waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
}
export const dialogText = async (page) => {
  await page.locator(APPDLG).waitFor({ timeout: 5000 })
  await sleep(250)
  return (await page.locator(`${APPDLG} .MuiDialog-paper`).innerText()).replace(/\s+/g, ' ')
}

// 이 점을 누르면 이 요소가 받는지(가려지지 않았는지)
export const hits = (page, s) =>
  page.locator(s).first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return !!h && (el === h || el.contains(h))
  })
// 가운데를 마우스로 누름(사람 손처럼)
export async function pressCenter(page, s, phone = false) {
  const b = await page.locator(s).first().boundingBox()
  if (!b) throw new Error('누를 요소가 화면에 없음: ' + s)
  if (phone) return page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
  return page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { delay: 60 })
}
export const scrollBodyEnd = (page) => page.locator(BODY).first().evaluate((el) => void (el.scrollTop = el.scrollHeight))
export const isDark = (page) =>
  page.evaluate(() => {
    const m = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255]
    return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000 < 90
  })

// ===== 흉내 =====
const b64u = (buf) => Buffer.from(buf).toString('base64url')
// 가짜 VAPID 공개키(P-256 점)·구독 키 — 진짜 푸시 서비스는 안 씀
export function fakeKeys() {
  const pt = () => {
    const e = createECDH('prime256v1')
    e.generateKeys()
    return b64u(e.getPublicKey())
  }
  return { vapid: pt(), p256dh: pt(), auth: b64u(randomBytes(16)) }
}
// config 응답의 vapidPublicKey를 가짜 값으로 바꿔 줌(서버는 VAPID 키가 없어 "" = no-server)
export const fakeVapid = (vapid) => (ctx) =>
  ctx.route('**/api/push/config', async (route) => {
    const res = await route.fetch()
    const j = await res.json()
    j.vapidPublicKey = vapid
    await route.fulfill({ status: res.status(), contentType: 'application/json', body: JSON.stringify(j) })
  })
// config를 읽는 요청만 서버 오류로
export const configFails = (ctx) => ctx.route('**/api/push/config', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"f13 시험용 오류"}' }))

// 브라우저 푸시 API 흉내(addInitScript용, 페이지 안에서 돎 — 바깥 값을 쓰지 말 것).
// o = {permission, request(권한 창 결과), noPush(PushManager 없앰), sw(서비스 워커·구독 흉내 + 서버가 받는 가짜 구독 키), mark(이 사람 표시 localStorage)}
export function fakePushInit(o) {
  try {
    let perm = o.permission ?? 'default'
    Object.defineProperty(Notification, 'permission', { get: () => perm, configurable: true })
    Notification.requestPermission = async () => {
      window.__f13Asked = (window.__f13Asked ?? 0) + 1
      perm = o.request ?? 'denied'
      return perm
    }
    if (o.noPush) delete window.PushManager
    if (o.sw) {
      let cur = null
      const sub = () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/f13-' + Math.random().toString(36).slice(2),
        options: { applicationServerKey: null },
        toJSON: () => ({ keys: { p256dh: o.sw.p256dh, auth: o.sw.auth } }),
        unsubscribe: async () => {
          cur = null
          return true
        },
      })
      const reg = { pushManager: { getSubscription: async () => cur, subscribe: async () => (cur = sub()) } }
      Object.defineProperty(navigator, 'serviceWorker', {
        value: { register: async () => reg, ready: Promise.resolve(reg), getRegistration: async () => reg, addEventListener() {}, removeEventListener() {} },
        configurable: true,
      })
    }
    if (o.mark) localStorage.setItem('push.on.' + o.mark, '1')
  } catch {}
}
