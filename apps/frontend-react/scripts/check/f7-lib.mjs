// F7(관리 탁자·업데이트·계정) 시험 공용: 결과 모으기 · 창(PC·폰) · 계정 · 주소(?t=) · 보드 읽기 · 확인 창.
// 격리 환경은 f4-env, 콘솔 오류 모으기·카메라 읽기는 f4-lib을 그대로 가져다 씀(고치지 않음). 화면 값은 앱 상수를 읽지 않고 여기에 직접 적는다
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DB, PW, WEB_URL } from './f4-env.mjs'
import { psql } from './f2-env.mjs'
import { T, allow, camOf, setGroup as setF4Group, settleCam, sleep, touchOf, waitFor, watch } from './f4-lib.mjs'

export { T, PW, WEB_URL, allow, camOf, settleCam, sleep, touchOf, waitFor, watch }

export const OUT7 = join(dirname(fileURLToPath(import.meta.url)), 'out/f7')
mkdirSync(OUT7, { recursive: true })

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
  // 지난 실행의 그 묶음 실패 스크린샷을 지움(이번 것과 섞이지 않게)
  for (const f of readdirSync(OUT7)) if (f.startsWith(`fail-${g}-`)) rmSync(join(OUT7, f))
}
export function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : JSON.stringify(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 600) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT7}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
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
export const look = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT7}/look-${name}.png` }).catch(() => {})
}
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
// 묶음 한 부분: 예외·시간 초과가 나도 다음 부분은 계속(실패로 셈). 떠 있는 창·메뉴는 Esc로 닫아 둠
export async function step(name, fn, limit = 150_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 6).join(' / '))
    await within(focus?.keyboard.press('Escape').catch(() => {}), 3000)
    await within(focus?.mouse.up().catch(() => {}), 3000)
  }
}
// 서버 값 등이 조건을 만족할 때까지: { ok, v }
export async function until(read, ok, ms = 6000) {
  let last
  const done = await waitFor(async () => ok((last = await read())), ms)
  return { ok: !!done, v: last }
}
// 조건이 될 때까지 기다린 뒤 판정(실패면 마지막 값을 남김)
export async function expect(name, read, ok, ms = 6000) {
  const r = await until(read, ok, ms)
  return check(name, r.ok, r.v === undefined ? '값 없음' : r.v)
}

// ===== 창 =====
export const PC = { viewport: { width: 1280, height: 800 } }
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const CTXS = []
export async function newCtx({ phone = false, state, userAgent } = {}) {
  const ctx = await T.browser.newContext({ ...(phone ? PHONE : PC), locale: 'ko-KR', storageState: state, acceptDownloads: true, ...(userAgent && { userAgent }) })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB_URL })
  CTXS.push(ctx)
  return ctx
}
export async function open(opts = {}) {
  const ctx = opts.ctx ?? (await newCtx(opts))
  const page = watch(await ctx.newPage(), opts.who)
  page.setDefaultTimeout(8000)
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

// ===== 계정 =====
export const accounts = {}
export async function loginState(name, password = PW, userAgent) {
  const ctx = await T.browser.newContext({ ...PC, ...(userAgent && { userAgent }) })
  const r = await ctx.request.post(`${WEB_URL}/api/users/session`, { data: { identification: name, password } })
  if (r.status() !== 200) throw new Error(`로그인 ${name}: ${r.status()}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}
// key -> f7chk-<key>. 첫 호출(a)이 첫 회원 = 관리자라 실행기가 맨 먼저 만든다
export async function account(key) {
  if (accounts[key]) return accounts[key]
  const name = `f7chk-${key}`
  const api = await T.env.makeUser(name)
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀 (a만: f7-settings가 다른 계정의 빈 설정을 봄)
  if (key === 'a') await api.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  return (accounts[key] = { key, name, api, uid: api.uid, state: await loginState(name) })
}
export const A = () => accounts.a.api
export const sql = (q) => psql(q, DB)
export const apiLoginStatus = async (name, password) => {
  const r = await fetch(`${WEB_URL}/api/users/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identification: name, password }) })
  return r.status
}
// 관리자 API로 장비 등록(상한·권한 무시) — 이미 있으면 그대로
export async function ensureDevices(ownerId, mainKeys) {
  for (const mainKey of mainKeys) {
    const r = await A().call('POST', '/admin/devices', { ownerId, mainKey, apiKey: '' })
    if (r.status !== 200 && r.status !== 409) throw new Error(`장비 만들기 ${mainKey}: ${r.status} ${JSON.stringify(r.body)}`)
  }
}
export const fakeInstance = (mainKey, subKey, label = '') =>
  sql(`INSERT INTO worker_instances (main_key, sub_key, os, label) VALUES ('${mainKey}', '${subKey}', 'linux', '${label}') ON CONFLICT DO NOTHING`)
export const supervisorLog = () => readFileSync(T.env.supervisorLog, 'utf8')

// ===== 주소(?t= = 키@x_y_w_h[@부모키], 쉼표) =====
export const encodeT = (cards) =>
  cards.map(([k, x, y, w, h, p, f]) => `${encodeURIComponent(k)}@${x}_${y}_${w}_${h}${p || f ? `@${p ? encodeURIComponent(p) : ''}` : ''}${f ? '@f' : ''}`).join(',')
export const parseT = (s) =>
  (s ?? '').split(',').filter(Boolean).map((part) => {
    const [k, rect = '', p, f] = part.split('@')
    const [x, y, w, h] = rect.split('_').map(Number)
    return { key: decodeURIComponent(k), x, y, w, h, parent: p ? decodeURIComponent(p) : null, ...(f === 'f' && { folded: true }) }
  })
export const rawT = (page) => new URL(page.url()).searchParams.get('t')
export const layout = (page) => parseT(rawT(page))
export const cardAt = (page, key) => layout(page).find((c) => c.key === key)
export const keysOn = (page) => layout(page).map((c) => c.key)
export const rs = (c) => (c ? `${c.x},${c.y},${c.w},${c.h}` : null)
export const parentOf = (page, key) => cardAt(page, key)?.parent
export const pathOf = (page) => new URL(page.url()).pathname

// 관리 탁자 카드 줄 [키, x, y, w, h, 부모]
export const LIST = ['list', 0, 0, 416, 640]
export const UPD_LIST = LIST
// /admin 목록 카드 넷(AL + GE(전역 환경 변수))의 처음 자리: 회원 펼침, 장비·페이지·환경 변수는 그 아래 접혀 쌓임(접힌 높이 64 + 사이 32)
export const LDEV = ['ldev', 0, 672, 416, 640, null, true]
export const LPAGE = ['lpage', 0, 768, 416, 640, null, true]
export const LENV = ['lenv', 0, 864, 560, 640, null, true]
export const ADMIN_LISTS = [LIST, LDEV, LPAGE, LENV]
export const ADMIN_T = 'list@0_0_416_640,ldev@0_672_416_640@@f,lpage@0_768_416_640@@f,lenv@0_864_560_640@@f'
export const LIST_KEYS = ['list', 'ldev', 'lpage', 'lenv']
// 주소 순서(쌓임)를 무시하고 카드 줄을 비교
export const sameCards = (t, want) => (t ?? '').split(',').sort().join(',') === want.split(',').sort().join(',')

// ===== 화면 =====
export const item = (key) => `[data-board-item="${String(key).replace(/["\\]/g, '\\$&')}"]`
export const card = (page, key) => page.locator(item(key))
export const count = (loc) => loc.count()
export const textOf = async (loc) => ((await loc.count()) ? (await loc.first().innerText()).replace(/\s+/g, ' ').trim() : '')
export const attr = async (loc, name) => ((await loc.count()) ? loc.first().getAttribute(name) : null)
export async function settle(page, ms = 350) {
  await sleep(ms)
  await settleCam(page)
}
// 관리 탁자를 열고 카드가 붙을 때까지. cam "0,0,1"이면 카드 좌표 = 화면 좌표. t = 카드 줄 배열 또는 글자
// t를 안 주면 빈 `?t=`로 처음 배치를 연다(AU: ?t=가 아예 없으면 브라우저가 기억한 배치로 바뀜). t = null이면 ?t= 없이(기억 복원 시험)
export async function go(page, path, { t, cam = '0,0,1', wait = ['list'] } = {}) {
  await Promise.all(shots) // 실패 스크린샷이 화면 이동과 겹치지 않게
  focus = page
  const q = new URLSearchParams()
  if (t !== null) q.set('t', Array.isArray(t) ? encodeT(t) : (t ?? ''))
  if (cam) q.set('cam', cam)
  // 화면이 안 뜨는 드문 실패를 진단: 끝나지 않은 요청과 화면 상태를 남김
  const pending = new Set()
  const add = (r) => pending.add(r), done = (r) => pending.delete(r)
  page.on('request', add).on('requestfinished', done).on('requestfailed', done)
  try {
    await page.goto(`${WEB_URL}${path}${q.size ? `?${q}` : ''}`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  } catch (e) {
    const state = await page.evaluate(() => ({ ready: document.readyState, root: document.getElementById('root')?.innerHTML.length, loaded: performance.getEntriesByType('resource').length })).catch((x) => String(x))
    info(`화면이 안 뜸 ${path}: ${JSON.stringify(state)} · 안 끝난 요청 ${pending.size}: ${[...pending].slice(0, 8).map((r) => r.url().replace(WEB_URL, '').slice(0, 80)).join(' ')}`)
    throw e
  } finally {
    page.off('request', add).off('requestfinished', done).off('requestfailed', done)
  }
  for (const k of wait) await page.waitForSelector(item(k), { state: 'attached', timeout: 15000 })
  await settle(page)
}
// 전체 보기 = 빈 바탕 오른쪽 누름 메뉴(AM(관리 탁자 모드): 알약 [전체] 단추 자리는 [이동]). 화면에 빈 바탕이 없으면 배율을 낮춰 만듦
export async function fit(page) {
  let at = await blankPoint(page)
  for (let i = 0; !at && i < 6; i++) {
    await zoomOut(page)
    await settle(page, 300)
    at = await blankPoint(page)
  }
  if (!at) throw new Error('전체 보기: 빈 바탕이 없음')
  await page.mouse.click(at.x, at.y, { button: 'right' })
  const row = page.locator('[data-row]').filter({ hasText: '전체 보기' })
  await row.waitFor({ state: 'visible', timeout: 5000 })
  await sleep(150)
  const b = await row.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
  await sleep(100)
  await page.mouse.down()
  await page.mouse.up()
  await row.waitFor({ state: 'detached', timeout: 5000 })
  await settle(page, 400)
}
// 배율 칸([data-zoom-seg])의 왼쪽 반 = 한 단계 축소
export async function zoomOut(page) {
  const b = await page.locator('[data-zoom-seg]').boundingBox()
  await page.mouse.click(b.x + b.width * 0.15, b.y + b.height / 2)
}
export const rectOf = (page, key) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  }, item(key))
export const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
export const sameRect = (a, b, tol = 1.5) => !!a && !!b && ['x', 'y', 'w', 'h'].every((k) => near(a[k], b[k], tol))
export const round = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 100) / 100 : v]))
export const edges = (page) => page.locator('g[data-k]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-k')))].sort())
export const zIndexes = (page) =>
  page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-board-item]')].filter((e) => e.style.zIndex).map((e) => [e.getAttribute('data-board-item'), Number(e.style.zIndex)])))
export const onTop = async (page, key) => {
  const z = await zIndexes(page)
  return Object.keys(z).length > 0 && Object.entries(z).every(([k, v]) => k === key || v < z[key])
}
// 고른 카드 = 바깥 테두리(고리)에 색이 있는 카드
export const selectedKey = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-board-item]')) {
      const ring = [...el.children].find((c) => c.style.borderStyle === 'solid' && c.style.pointerEvents === 'none')
      if (ring && ring.style.borderColor && ring.style.borderColor !== 'transparent') return el.getAttribute('data-board-item')
    }
    return null
  })
// 머리 띠에서 끌기를 시작할 점(제목 글자 위) / 제목 글자 오른쪽 빈 자리(두 번 누르기)
export async function headPoint(page, key) {
  const r = await rectOf(page, key)
  const s = (await camOf(page))?.s ?? 1
  return { x: r.x + Math.min(60 * s, r.w * 0.3), y: r.y + 16 * s }
}
export const headBlank = (page, key) =>
  page.locator(`${item(key)} [data-card-head]`).evaluate((head) => {
    const h = head.getBoundingClientRect()
    const t = head.querySelector('[data-card-title]')?.getBoundingClientRect()
    return { x: (t ? t.right : h.x + 40) + 16, y: h.y + h.height / 2 }
  })
export async function dragBy(page, from, dx, dy, { steps = 10, hold = 80 } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps)
    await sleep(15)
  }
  await sleep(hold)
  await page.mouse.up()
  await settle(page, 300)
}
export async function clickAt(page, loc) {
  const b = await loc.first().boundingBox()
  if (!b) throw new Error('누를 요소가 화면에 없음')
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { delay: 80 }) // 사람 손처럼 눌렀다 뗌
}
// 누름 점이 실제로 그 요소에 닿는지(다른 층에 가려지지 않았는지)
export const hits = (loc) =>
  loc.first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return !!h && (el === h || el.contains(h))
  })

// ===== 빈 바탕 메뉴(AR(관리 탁자 자리 되돌리기)) =====
// 카드·알약·지도가 없는 빈 바탕 점
export const blankPoint = (page) =>
  page.evaluate(() => {
    const free = (x, y) => {
      const h = document.elementFromPoint(x, y)
      return !!h?.closest('[data-board-host]') && !h.closest('[data-board-item], [data-board-ui]')
    }
    for (let y = 24; y < innerHeight - 80; y += 24)
      for (let x = innerWidth - 24; x > 24; x -= 24) if ([[0, 0], [-12, 0], [12, 0], [0, -12], [0, 12]].every(([dx, dy]) => free(x + dx, y + dy))) return { x, y }
    return null
  })
export async function boardMenu(page, label = '자리 되돌리기') {
  const at = await blankPoint(page)
  if (!at) throw new Error('빈 바탕이 없음')
  await page.mouse.click(at.x, at.y, { button: 'right' })
  const row = page.locator('[data-row]').filter({ hasText: label })
  await row.waitFor({ state: 'visible', timeout: 5000 })
  await sleep(300)
  return { row, dis: await row.evaluate((el) => el.classList.contains('dis')) }
}
// 메뉴 줄 누름(흐린 줄이면 아무 일 없어야 함) — 끝나면 메뉴를 닫음
export async function pickRow(page, row) {
  const b = await row.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
  await sleep(120)
  await page.mouse.down()
  await page.mouse.up()
  await closeBoardMenu(page, row)
  await settle(page, 900)
}
export async function closeBoardMenu(page, row) {
  if (await row.count()) await page.keyboard.press('Escape')
  await row.waitFor({ state: 'detached', timeout: 5000 })
}
// 모든 카드가 창 안
export const allVisible = async (page) => {
  const v = page.viewportSize()
  const rects = await Promise.all(keysOn(page).map((k) => rectOf(page, k)))
  return rects.every((r) => !!r && r.x >= -1 && r.y >= -1 && r.x + r.w <= v.width + 1 && r.y + r.h <= v.height + 1)
}

// ===== 창(확인·알림) =====
export const APPDLG = '[data-app-dialog]'
export async function dialogText(page, sel = APPDLG) {
  await page.locator(sel).waitFor()
  await sleep(250)
  return textOf(page.locator(`${sel} .MuiDialog-paper`))
}
export async function answer(page, key = 'ok') {
  await page.locator(`${APPDLG} [data-dialog-btn="${key}"]`).click()
  await page.locator(APPDLG).waitFor({ state: 'detached' }).catch(() => {})
}
export const gone = (page, sel, ms = 8000) => page.waitForSelector(sel, { state: 'detached', timeout: ms }).then(() => true, () => false)
export const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText())

// 이 묶음에서 일부러 낸 실패 응답(콘솔 "Failed to load resource")
export const allowStatus = (...codes) => allow(new RegExp(`status of (${codes.join('|')})`))
