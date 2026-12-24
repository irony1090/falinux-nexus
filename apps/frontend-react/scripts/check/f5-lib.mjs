// F5 시험 공용: 결과 모으기 · 창 열기(PC·폰) · 계정 · 구역/카드 API · 마우스·터치 · 약속 식(구역 맞춤).
// 격리 환경과 기본 도우미는 f4-env·f4-lib을 그대로 가져다 쓴다(고치지 않음). 화면 값은 앱 상수를 읽지 않고 여기에 직접 적는다
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Api, WEB_URL, mkNode, png } from './f4-env.mjs'
import { T, camOf, loginUI, setGroup as setF4Group, settleCam, sleep, waitFor, watch } from './f4-lib.mjs'

export { T, WEB_URL, camOf, settleCam, sleep, waitFor, png }

export const OUT5 = join(dirname(fileURLToPath(import.meta.url)), 'out/f5')
mkdirSync(OUT5, { recursive: true })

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
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT5}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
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
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT5}/look-${name}.png` }).catch(() => {})
}
export const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
// 멈춘 화면의 렌더러를 끝냄(그냥 두면 CPU를 계속 써서 뒤 항목이 느려짐)
export async function killPage(page) {
  await within(page.context().newCDPSession(page).then((cdp) => cdp.send('Page.crash')).catch(() => {}), 4000)
  await within(page.close().catch(() => {}), 4000)
}
// 화면이 멈췄을 때: JS를 잠깐 세워 실행 위치를 적음(무한 반복이면 그 줄이 보임). 대답이 없으면 그 사실만.
// 멈춘 뒤에는 새 CDP 연결이 안 될 수 있음 -> 멈출 만한 조작 전에 watchJs로 연결해 두고 넘김
const watched = new WeakMap()
export async function watchJs(page) {
  let cdp = watched.get(page)
  if (cdp) return cdp
  cdp = await page.context().newCDPSession(page)
  await cdp.send('Debugger.enable')
  watched.set(page, cdp)
  return cdp
}
export async function stuckAt(page, cdp = watched.get(page)) {
  const probe = async () => {
    const alive = await within(page.evaluate(() => document.visibilityState), 3000, null)
    if (alive) return `화면 읽기는 됨(${alive})`
    const d = cdp ?? (await watchJs(page))
    const paused = new Promise((r) => d.once('Debugger.paused', r))
    await d.send('Debugger.pause')
    const ev = await paused
    const at = ev.callFrames.slice(0, 3).map((f) => `${f.functionName || '(익명)'}:${f.location.lineNumber + 1}`).join(' <- ')
    const cam = await d.send('Debugger.evaluateOnCallFrame', { callFrameId: ev.callFrames[0].callFrameId, expression: "typeof k === 'object' ? 'k.s=' + k.s : ''", returnByValue: true })
    return `JS가 안 끝남: ${at} ${cam.result?.value ?? ''}`
  }
  return within(probe().catch((e) => '알 수 없음: ' + e.message.split('\n')[0]), 10000, '렌더러가 대답하지 않음(JS 위치도 못 읽음)')
}
// 묶음 한 부분: 예외가 나도 다음 부분은 계속(실패로 셈). limit 안에 안 끝나면 화면 멈춤으로 보고 그 창을 닫음
export async function step(name, fn, limit = 120_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) {
      const where = focus && !focus.isClosed() ? await stuckAt(focus) : '창 없음'
      check(`${name} (${limit / 1000}초 안에 끝남)`, false, where)
      if (focus) await killPage(focus)
    }
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' / '))
    // 순서 의존: 멈춘 화면에는 대답이 안 오므로 뒷정리에도 시간 제한
    await within(focus?.keyboard.press('Escape').catch(() => {}), 3000)
    await within(focus?.mouse.up().catch(() => {}), 3000)
  }
}

// ===== 창 =====
const CTXS = []
export const PC = { viewport: { width: 1280, height: 800 } }
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
export async function open({ phone = false, state, who = '', permissions } = {}) {
  const ctx = await T.browser.newContext({ ...(phone ? PHONE : PC), locale: 'ko-KR', storageState: state, permissions })
  CTXS.push(ctx)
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

// ===== 계정: a = 탁자 주인(첫 회원) · b = 조작 방문자 · c = 보기 방문자 · d = 링크로 들어올 회원 =====
export const accounts = {}
export async function account(key) {
  if (accounts[key]) return accounts[key]
  const name = `f5chk-${key}`
  const api = await T.env.makeUser(name)
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await api.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  const ctx = await T.browser.newContext(PC)
  const page = await ctx.newPage()
  await loginUI(page, name)
  await sleep(300)
  const state = await ctx.storageState()
  await ctx.close()
  return (accounts[key] = { key, name, api, uid: api.uid, state })
}
export const anonApi = () => new Api(T.env, 'anon')
export const A = () => accounts.a.api

// ===== 탁자·구역·카드(주인 API) =====
export async function newBoard(name) {
  const hash = (await A().must('POST', '/boards', { name })).hash
  // 모아 보기 카드는 시험 자리에서 멀리 치움
  const root = (await readBoard(hash)).cards.find((c) => c.kind === 'root')
  await A().must('PATCH', `/cards/${root.id}`, { x: -4000, y: -4000 })
  return hash
}
export const delBoard = (hash) => A().call('DELETE', `/boards/${hash}`)
export const readBoard = (hash, api = A()) => api.must('GET', `/boards/${hash}`)
export const cardsOfBoard = async (hash) => (await readBoard(hash)).cards
export const zonesOf = async (hash) => (await readBoard(hash)).zones
export const zoneOf = async (hash, id) => (await zonesOf(hash)).find((z) => z.id === id)
export const getCard = (id, api = A()) => api.must('GET', `/cards/${id}`)
export const mkZone = (hash, rect, name = '구역') => A().must('POST', `/boards/${hash}/zones`, { name, ...rect })
export const patchZone = (id, body) => A().must('PATCH', `/zones/${id}`, body)
export const putMembers = (id, members) => A().must('PUT', `/zones/${id}/members`, { members })
export const patchCard = (id, body) => A().must('PATCH', `/cards/${id}`, body)

let shareNode = 0
// 방문자에게도 보이는 폴더 카드 = 폴더 노드를 보는 카드(루트 목록 카드는 방문자에게 안 보임, S3-Q2)
export async function folderNode() {
  if (shareNode) return shareNode
  shareNode = await mkNode(A(), 'FOLDER', 'f5-공유폴더')
  for (const n of ['가', '나', '다']) await mkNode(A(), 'FOLDER', n, { parent: shareNode })
  return shareNode
}
export async function mkCard(hash, x, y, w = 256, h = 176, body) {
  const b = body ?? { kind: 'folder', nodeId: await folderNode() }
  const c = await A().must('POST', `/boards/${hash}/cards`, { ...b, at: { x, y } })
  return A().must('PATCH', `/cards/${c.id}`, { x, y, w, h })
}
// 장비·이미지 카드(시험용 worker가 있어야 함)
let devNode = 0
export async function deviceNode() {
  devNode ||= await mkNode(A(), 'FOLDER', 'f5-장비폴더', { dev: 'f4-chk' })
  return devNode
}
export const resetState = () => {
  for (const k of Object.keys(accounts)) delete accounts[k]
  shareNode = 0
  devNode = 0
}

// ===== 화면 =====
export const item = (id) => `[data-board-item="${id}"]`
export const rectOf = async (loc) =>
  loc.first().evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
export const cardRect = (page, id) => rectOf(page.locator(item(id)))
export const zoneRect = (page, id) => rectOf(page.locator(`[data-zone="${id}"]`))
export const count = (page, sel) => page.locator(sel).count()
export const text = async (page, sel) => ((await page.locator(sel).count()) ? (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim() : '')
export const bodyText = (page) => page.locator('body').innerText()
export const center = (r, fx = 0.5, fy = 0.5) => ({ x: r.x + r.w * fx, y: r.y + r.h * fy })

// 탁자를 열고 카드가 붙을 때까지. cam "0,0,1"이면 탁자 좌표 = 화면 좌표(보드 = 창 전체)
export async function goBoard(page, hash, cam = '0,0,1', cards = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}${cam ? `?cam=${cam}` : ''}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of cards) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
}
export const camSet = async (page, hash, cam) => {
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]')
  await settleCam(page)
}

// 머리 띠에서 끌기를 시작할 점(제목 글자 위, 창 버튼 밖)
export async function headPoint(page, id) {
  const r = await cardRect(page, id)
  const s = (await camOf(page))?.s ?? 1
  return { x: r.x + Math.min(110 * s, r.w * 0.45), y: r.y + 16 * s }
}
// 머리 띠의 빈 자리(제목 글자 오른쪽) — 두 번 누르기용
export async function headBlank(page, id) {
  const p = await page.locator(`${item(id)} [data-card-head]`).evaluate((head) => {
    const h = head.getBoundingClientRect()
    const t = head.querySelector('[data-card-title]')?.getBoundingClientRect()
    return { x: (t ? t.right : h.x + 40) + 24, y: h.y + h.height / 2 }
  })
  return p
}

// 이름표 버튼(sel)의 가운데를 누가 받는지. by = 가린 것, free = 버튼 안에서 안 가려진 점(없으면 null)
export const hitOf = (page, sel) =>
  page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const at = (fx, fy) => ({ x: r.x + r.width * fx, y: r.y + r.height * fy })
    const mine = (p) => {
      const h = document.elementFromPoint(p.x, p.y)
      return !!h && el.contains(h)
    }
    const c = at(0.5, 0.5)
    const top = document.elementFromPoint(c.x, c.y)
    let free = mine(c) ? c : null
    for (const fy of [0.5, 0.25, 0.1]) for (const fx of [0.5, 0.2, 0.8]) if (!free && mine(at(fx, fy))) free = at(fx, fy)
    return { ok: mine(c), by: mine(c) ? '' : (top?.closest('[data-zone-handle]')?.getAttribute('data-zone-handle')?.replace(/^\d+-/, '손잡이 ') ?? top?.tagName ?? '화면 밖'), free }
  })
// 이름표 버튼 누르기. 가운데가 가려져 있어도 다른 항목을 계속 보도록 안 가려진 점을 누름(가림 자체는 layer 묶음의 항목이 판정)
export async function pressSeg(page, sel, { phone = false } = {}) {
  await page.locator(sel).first().waitFor()
  const h = await hitOf(page, sel)
  if (!h.ok) info(`${sel} 가운데가 ${h.by}에 가려져 ${h.free ? '다른 점을 누름' : 'click 사건을 직접 보냄'}`)
  if (!h.free) return page.locator(sel).first().dispatchEvent('click')
  return phone ? page.touchscreen.tap(h.free.x, h.free.y) : page.mouse.click(h.free.x, h.free.y)
}

// ===== 마우스 =====
export async function moveSteps(page, from, to, steps = 10, pause = 12) {
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
    await sleep(pause)
  }
}
export async function press(page, at) {
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
}
// 끌어서 놓기
export async function drag(page, from, to, { steps = 12, hold = 60 } = {}) {
  await press(page, from)
  await moveSteps(page, from, to, steps)
  await sleep(hold)
  await page.mouse.up()
}

// 같은 알림이 떠 있는 채 다음 실패를 내면 그 누름이 알림을 닫으므로, 알림을 검사하기 전에 앞 알림이 없어지길 기다림
export const noticeGone = (page) => page.waitForSelector('.MuiSnackbarContent-message', { state: 'detached', timeout: 8000 }).catch(() => {})
// 시험이 API로 지운 카드·탁자를 열려 있던 화면이 한 번 더 읽는 404(약속된 동작 "404 = 화면에서 지움")
export const GONE_404 = /status of 404 .*\/api\/(cards|boards)\/[^ ]*$/

// 길게 누름 메뉴의 줄 자리(사라지는 중인 앞 메뉴 `.out`은 뺌)
export const menuRows = (page) =>
  page.locator('[data-row]').evaluateAll((els) =>
    els
      .map((e) => {
        const r = e.getBoundingClientRect()
        const shown = getComputedStyle(e).visibility !== 'hidden' && r.width > 0 && !e.closest('.out')
        return shown ? { t: e.textContent.trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 } : null
      })
      .filter(Boolean),
  )
export const rowOf = (rows, label) => rows.find((r) => r.t.includes(label))

// ===== 터치(CDP): 점마다 id를 줌. start/move는 지금 닿아 있는 점 전부를 보냄 =====
export async function touchOf(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: p.id ?? 1 })) })
  return {
    start: (...pts) => send('touchStart', pts),
    move: (...pts) => send('touchMove', pts),
    end: (...rest) => send('touchEnd', rest), // rest = 아직 닿아 있는 점
    async line(from, to, { steps = 10, pause = 16 } = {}) {
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }])
        await sleep(pause)
      }
    },
    async swipe(from, to, { steps = 10, hold = 60 } = {}) {
      await send('touchStart', [from])
      await sleep(40)
      await this.line(from, to, { steps })
      await sleep(hold)
      await send('touchEnd', [])
    },
    async tap(at) {
      await send('touchStart', [at])
      await sleep(40)
      await send('touchEnd', [])
    },
    // 두 손가락: a를 먼저 대고 b를 댄 뒤, 각각 da·db만큼 옮기고 b -> a 순서로 뗌
    async two(a, b, da, db, { steps = 8 } = {}) {
      const p = { ...a, id: 1 }, q = { ...b, id: 2 }
      await send('touchStart', [p])
      await sleep(50)
      await send('touchStart', [p, q])
      await sleep(50)
      let p1 = p, q1 = q
      for (let i = 1; i <= steps; i++) {
        p1 = { id: 1, x: a.x + (da.x * i) / steps, y: a.y + (da.y * i) / steps }
        q1 = { id: 2, x: b.x + (db.x * i) / steps, y: b.y + (db.y * i) / steps }
        await send('touchMove', [p1, q1])
        await sleep(20)
      }
      await send('touchEnd', [p1])
      await sleep(40)
      await send('touchEnd', [])
    },
  }
}

// ===== 약속 식(S5(서버 보강) "맞춤") — 앱 코드를 읽지 않고 약속 문서대로 =====
const GAP = 8 // 벽과 카드 사이
const SHARE = 0.15
const cut = (len, ratio) => Math.round(len * ratio)
export function slotRect(z, sp, slot) {
  // 위아래로 나눈 구역(FL): t·b는 늘, 네 귀·꽉은 sp.dir이 row일 때. 가로 경계선 y(높이) + 위 행 xt · 아래 행 xb(폭)
  if (sp.dir === 'row' || slot === 't' || slot === 'b') {
    const top = ['t', 'tl', 'tr'].includes(slot), bottom = ['b', 'bl', 'br'].includes(slot)
    const left = ['tl', 'bl'].includes(slot), right = ['tr', 'br'].includes(slot)
    let x0 = z.x + GAP, x1 = z.x + z.w - GAP, y0 = z.y + GAP, y1 = z.y + z.h - GAP
    if (top) y1 = z.y + cut(z.h, sp.y ?? 0.5) - GAP / 2
    if (bottom) y0 = z.y + cut(z.h, sp.y ?? 0.5) + GAP / 2
    const rx = (bottom ? sp.xb : sp.xt) ?? 0.5
    if (left) x1 = z.x + cut(z.w, rx) - GAP / 2
    if (right) x0 = z.x + cut(z.w, rx) + GAP / 2
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  }
  const left = ['l', 'tl', 'bl'].includes(slot), right = ['r', 'tr', 'br'].includes(slot)
  const top = ['tl', 'tr'].includes(slot), bottom = ['bl', 'br'].includes(slot)
  let x0 = z.x + GAP, x1 = z.x + z.w - GAP, y0 = z.y + GAP, y1 = z.y + z.h - GAP
  if (left) x1 = z.x + cut(z.w, sp.x) - GAP / 2
  if (right) x0 = z.x + cut(z.w, sp.x) + GAP / 2
  const ry = right ? sp.yr : sp.yl
  if (top) y1 = z.y + cut(z.h, ry) - GAP / 2
  if (bottom) y0 = z.y + cut(z.h, ry) + GAP / 2
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
// 한쪽 칸 = 그 칸 카드 최소 이상 + 구역의 15% 이상일 때 경계선이 갈 수 있는 [아래, 위](변의 시작에서 px)
export const splitRange = (len, minBefore, minAfter) => {
  const share = Math.ceil(len * SHARE), pad = GAP + GAP / 2
  return [Math.max(minBefore, share) + pad, len - Math.max(minAfter, share) - pad]
}
export const FOLDER_MIN = { w: 240, h: 160 }
export const same = (a, b, tol = 0) => ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol)
export const pick = (c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })
export const snap16 = (v) => Math.round(v / 16) * 16
export const splitOf = (z) => ({ x: z.splitX, yl: z.splitYl, yr: z.splitYr })

// 서버 값이 조건을 만족할 때까지
export async function until(read, ok, ms = 5000) {
  let last
  const done = await waitFor(async () => ok((last = await read())), ms)
  return { ok: !!done, v: last }
}
