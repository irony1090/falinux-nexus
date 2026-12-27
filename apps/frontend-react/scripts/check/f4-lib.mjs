// F4 시험 공용: 결과 모으기 · 브라우저 창 · API 준비 · 화면 도우미. 묶음 파일(f4-*.mjs)과 실행기(f4-cards.mjs)가 씀
// 환경변수: SHOTS=1 이면 눈으로 볼 스크린샷(out/f4-look-*.png)도 남김(평소에는 실패 때만 out/f4-<묶음>-n.png)
import { OUT, sleep } from './lib.mjs'
import { PW, WEB_URL, mkNode } from './f4-env.mjs'

export { OUT, sleep, WEB_URL }

export const T = { env: null, A: null, browser: null, fx: null, inst: '', state: null }
export const results = []
export const notes = []
export const ERR = [] // 콘솔 오류
export const FIVE = [] // 브라우저가 본 5xx
const ALLOW = [] // 일부러 낸 실패(묶음별)
const CTXS = []
const shots = []
let shotN = 0
let focus = null
export let GROUP = '?'
export const setGroup = (g) => (GROUP = g)

export function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : JSON.stringify(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 400) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/f4-${GROUP}-${++shotN}.png` }).catch(() => {}))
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
// 이 묶음에서 일부러 낸 실패 응답(콘솔의 "Failed to load resource" 등)은 오류로 치지 않는다. re는 "글자 주소"에 맞춤
export const allow = (re) => ALLOW.push({ group: GROUP, re })
export const unexpectedErrors = () => ERR.filter((e) => !ALLOW.some((a) => a.group === e.group && a.re.test(`${e.text} ${e.url}`)))

export const look = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/f4-look-${name}.png` }).catch(() => {})
}

// 묶음 한 부분: 예외가 나도 다음 부분은 계속(실패로 셈)
export async function step(name, fn) {
  try {
    await fn()
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' / '))
    await focus?.keyboard.press('Escape').catch(() => {})
    await focus?.mouse.up().catch(() => {})
    await focus?.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {})
  }
}

export async function waitFor(fn, ms = 8000, every = 100) {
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
    await sleep(every)
  }
}

// ===== 브라우저 =====
export async function newCtx({ viewport = { width: 1500, height: 900 }, touch = false, state = T.state, downloads = true } = {}) {
  const ctx = await T.browser.newContext({ viewport, storageState: state ?? undefined, hasTouch: touch, acceptDownloads: downloads })
  CTXS.push(ctx)
  return ctx
}
export function watch(page, who = '') {
  page.setDefaultTimeout(8000)
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const url = m.location().url ?? ''
    if (url.endsWith('/api/users/session') && m.text().includes('401')) return // 로그인 전 세션 확인
    ERR.push({ group: GROUP, who, text: m.text().slice(0, 300), url: url.replace(WEB_URL, '') })
  })
  page.on('pageerror', (e) => ERR.push({ group: GROUP, who, text: 'pageerror: ' + e.message, url: '' }))
  page.on('response', (r) => {
    if (r.status() >= 500 && r.url().includes('/api/')) FIVE.push({ group: GROUP, text: `${r.request().method()} ${r.url().replace(WEB_URL, '')} ${r.status()}` })
  })
  focus = page
  return page
}
export async function newPage(opts = {}) {
  const ctx = opts.ctx ?? (await newCtx(opts))
  return watch(await ctx.newPage(), opts.who)
}
export const setFocus = (page) => (focus = page)
export async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await c.close().catch(() => {})
}

export async function loginUI(page, name) {
  await page.goto(WEB_URL + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 30000 })
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-card-kind=root]', { timeout: 15000 })
}

// cam = "tx,ty,s"(없으면 보드가 카드 전체에 맞춤). cam "0,0,1"이면 카드 좌표 = 화면 좌표
export async function goBoard(page, hash, cam = '0,0,1', cards = []) {
  await Promise.all(shots) // 실패 스크린샷이 화면 이동과 겹치면 빈 화면이 찍힘
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}${cam ? `?cam=${cam}` : ''}`)
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await page.waitForSelector('[data-card-kind=root]', { timeout: 15000, state: 'attached' })
  for (const id of cards) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
}

// ===== 화면 =====
export const item = (id) => `[data-board-item="${id}"]`
// TF(탭 포커스): 안 고른 카드의 몸통 끌기·길게 누르기는 카메라 이동·고르기가 먼저 -> 머리 띠를 눌러 먼저 고름(잘려 있으면 350ms 뒤 카메라가 맞춰지므로 기다림)
export async function tapSelect(page, id, { touch = false } = {}) {
  const b = await page.locator(`${item(id)} [data-card-head]`).first().boundingBox()
  const x = b.x + Math.min(40, b.width / 4), y = b.y + b.height / 2
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await sleep(600)
  await settleCam(page)
}
export const rect = (loc) =>
  loc.first().evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
export async function center(loc, fx = 0.5, fy = 0.5) {
  const r = await rect(loc)
  return { x: r.x + r.w * fx, y: r.y + r.h * fy }
}
export const camOf = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    if (!w) return null
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
export async function settleCam(page, ms = 4000) {
  let last = null, same = 0
  const end = Date.now() + ms
  while (Date.now() < end) {
    const k = await camOf(page)
    if (k && last && Math.abs(k.s - last.s) < 0.0005 && Math.abs(k.tx - last.tx) < 0.3 && Math.abs(k.ty - last.ty) < 0.3) {
      if (++same >= 4) return k
    } else same = 0
    last = k
    await sleep(80)
  }
  return last
}

// 마우스 끌기(놓기 전까지). 여러 걸음으로 움직여야 끌기가 시작된다
export async function dragTo(page, from, to, { steps = 12, pause = 20 } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
    await sleep(pause)
  }
}
export const chip = (page) => page.locator('[data-drag-chip]')
export const chipText = async (page) => ((await chip(page).count()) ? (await chip(page).innerText()).replace(/\s+/g, ' ') : '')
export const chipTo = async (page) => {
  const to = page.locator('[data-drag-to]')
  return (await to.count()) ? (await to.innerText()).replace(/\s+/g, ' ').trim() : ''
}

// 터치(hasTouch 컨텍스트): CDP로 실제 터치 사건을 보냄
export async function touchOf(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })) })
  return {
    start: (...pts) => send('touchStart', pts),
    move: (...pts) => send('touchMove', pts),
    end: () => send('touchEnd', []),
    async swipe(from, to, { steps = 10, pause = 16 } = {}) {
      await send('touchStart', [from])
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }])
        await sleep(pause)
      }
      await send('touchEnd', [])
    },
  }
}

// ===== API 준비(계정 A) =====
export const api = (method, path, body) => T.A.call(method, path, body)
export const must = (method, path, body) => T.A.must(method, path, body)
export const mk = (kind, name, opts) => mkNode(T.A, kind, name, opts)
export const kids = (id) => must('GET', id === null || id === undefined ? '/nodes' : `/nodes?parentId=${id}`)
export const kidNames = async (id) => (await kids(id)).map((n) => n.name)
export const newBoard = async (name) => (await must('POST', '/boards', { name })).hash
export const cardsOf = async (hash) => (await must('GET', `/boards/${hash}`)).cards
export const countKind = async (hash, kind) => (await cardsOf(hash)).filter((c) => c.kind === kind).length
export const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
export async function openCard(hash, body, place) {
  const c = await must('POST', `/boards/${hash}/cards`, body)
  if (place) await patchCard(c.id, place)
  return { ...c, ...place }
}
// 모아 보기 카드를 옮김(기본 자리가 시험 카드와 겹치지 않게)
export async function parkRoot(hash, x = -2000, y = 0) {
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, { x, y })
  return root.id
}
export const posOf = async (path) => (await must('GET', `/viewers/video/position?instance=${encodeURIComponent(T.inst)}&path=${encodeURIComponent(path)}`))?.pos
// 터미널 카드 = 실행 중이면 끝내고 카드 치움
export async function dropTerms(hash) {
  const terms = (await cardsOf(hash)).filter((c) => c.kind === 'terminal')
  for (const c of terms) {
    if (c.processUid) await api('POST', `/processes/kill/${c.processUid}`, { force: true })
    await api('DELETE', `/cards/${c.id}?all=1`)
  }
  if (terms.length) await waitFor(async () => (await countKind(hash, 'terminal')) === 0, 6000)
}
// 묶음 끝 정리: 탁자의 터미널을 끝내고 만든 루트 노드를 지움(다음 묶음의 "내 루트" 목록에 안 섞이게)
export async function cleanup(hashes, nodeIds) {
  for (const h of hashes) await dropTerms(h).catch(() => {})
  for (const h of hashes) await api('DELETE', `/boards/${h}`)
  for (const id of nodeIds) await api('DELETE', `/nodes/${id}`)
}
