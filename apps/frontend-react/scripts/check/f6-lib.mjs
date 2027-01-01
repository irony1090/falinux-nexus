// F6(모바일 키보드) 시험 공용: 결과 모으기 · 기기 창 · 키보드 흉내 · 터미널·키 줄 도우미.
// 격리 환경은 f4-env, 콘솔 오류 모으기·카메라 읽기는 f4-lib을 그대로 가져다 쓴다(고치지 않음). 화면 값은 앱 상수를 읽지 않고 여기에 직접 적는다
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WEB_URL, mkNode } from './f4-env.mjs'
import { T, camOf, cleanup, loginUI, settleCam, sleep, waitFor, watch, setGroup as setF4Group } from './f4-lib.mjs'

export { T, WEB_URL, camOf, cleanup, loginUI, settleCam, sleep, waitFor }

export const OUT6 = join(dirname(fileURLToPath(import.meta.url)), 'out/f6')
mkdirSync(OUT6, { recursive: true })

// ===== 약속 값 =====
export const KB = 340 // 흉내 낼 키보드 높이
export const BAR = 40 // 키 줄 높이
export const PAD = 0 // 카메라 맞춤 여백(01-01 KE: 8 -> 0, 걸림 선과 같게)
export const KEYS = ['Esc', 'Tab', 'Ctrl', 'Alt', '←', '↑', '↓', '→', '|', '~', '/', '-', 'PgUp', 'PgDn']
export const PHONE = { w: 390, h: 844, touch: true }
export const TABLET = { w: 820, h: 1100, touch: true }
export const PC = { w: 1280, h: 800, touch: false }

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
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT6}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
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
  if (process.env.SHOTS) await page.screenshot({ path: `${OUT6}/look-${name}.png` }).catch(() => {})
}
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
// 묶음 한 부분: 예외·시간 초과가 나도 다음 부분은 계속(실패로 셈)
export async function step(name, fn, limit = 120_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' / '))
  }
}

// ===== 창 =====
const CTXS = []
export async function openPage(dev, { state = T.state, init, who = '' } = {}) {
  const ctx = await T.browser.newContext({
    viewport: { width: dev.w, height: dev.h }, isMobile: dev.touch, hasTouch: dev.touch, deviceScaleFactor: dev.touch ? 2 : 1, locale: 'ko-KR', storageState: state,
  })
  CTXS.push(ctx)
  if (init) await ctx.addInitScript(init)
  const page = watch(await ctx.newPage(), who)
  page.dev = dev
  focus = page
  return page
}
export async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}

// ===== 키보드 흉내(Android resizes-content = 창 높이 줄이기) =====
export async function settle(page, ms = 450) {
  await sleep(ms) // 카메라 이동이 시작되기 전에 "멈춤"으로 읽지 않게
  await settleCam(page)
  await sleep(350) // 터미널 fit(150ms 모음) + 크기 요청
}
export async function kbOpen(page, h = KB) {
  await Promise.all(shots) // 순서 의존: 실패 스크린샷이 창 크기 변경과 겹치면 크기가 어긋남
  await page.setViewportSize({ width: page.dev.w, height: page.dev.h - h })
  await settle(page)
}
export async function kbClose(page) {
  await Promise.all(shots)
  await page.setViewportSize({ width: page.dev.w, height: page.dev.h })
  await settle(page)
}

// ===== 서버(주인 계정 A) =====
export const must = (method, path, body) => T.A.must(method, path, body)
export async function newBoard(name) {
  const hash = (await must('POST', '/boards', { name })).hash
  const root = (await must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await must('PATCH', `/cards/${root.id}`, { x: -4000, y: -4000 }) // 모아 보기 카드는 시험 자리에서 멀리
  return hash
}
export const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
// 일반 입력칸 시험용 폴더 노드(하위 폴더 둘)
export async function mkFolder() {
  const id = await mkNode(T.A, 'FOLDER', 'f6-folder')
  for (const n of ['a', 'b']) await mkNode(T.A, 'FOLDER', n, { parent: id })
  return id
}
export const serverCard = async (hash, id) => {
  const c = (await must('GET', `/boards/${hash}`)).cards.find((x) => x.id === id)
  return c && { x: c.x, y: c.y, w: c.w, h: c.h }
}
export const serverSize = async (uid) => {
  const [p] = await must('GET', `/processes/lookup?uids=${uid}`)
  return p && { cols: p.cols, rows: p.rows }
}

// 실행은 별도 "실행 탭"(T.runner)이 한다(f3-term과 같음) -> 보는 탭은 처음에 크기 주인이 아님
export async function runShell(hash, { x = 48, y = 48, w = 720, h = 448 } = {}) {
  const i = T.inst.lastIndexOf('#')
  const path = `/workers/${encodeURIComponent(T.inst.slice(0, i))}/${encodeURIComponent(T.inst.slice(i + 1))}/exec`
  const body = { folderId: T.devFolder, cmd: '{WORKER_SHELL}', cwd: T.cwd, place: { hash, at: { x, y } } }
  const r = await T.runner.evaluate(
    async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [path, body],
  )
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status} ${JSON.stringify(r.body)?.slice(0, 200)}`)
  const run = { uid: r.body.process.uid, id: r.body.card.id }
  const card = await patchCard(run.id, { x, y, w, h })
  run.card = { x: card.x, y: card.y, w: card.w, h: card.h }
  return run
}

// ===== 화면 =====
export const item = (id) => `[data-board-item="${id}"]`
export const termSel = (uid) => `[data-term-uid="${uid}"]`
export const count = (page, sel) => page.locator(sel).count()
export const rectOf = (page, sel) =>
  page.evaluate((sel) => {
    const r = document.querySelector(sel)?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  }, sel)
export const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
export const sameRect = (a, b, tol = 1.5) => !!a && !!b && ['x', 'y', 'w', 'h'].every((k) => near(a[k], b[k], tol))
export const sameCam = (a, b) => !!a && !!b && near(a.s, b.s, 0.002) && near(a.tx, b.tx, 1) && near(a.ty, b.ty, 1)
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export const round = (o) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v]))

export async function goBoard(page, hash, cam = '0,300,0.5', runs = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const r of runs) {
    await page.waitForSelector(`${item(r.id)} ${termSel(r.uid)} .xterm`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => /f4\$/.test((await termText(page, r.uid)) ?? ''), 10000)
  }
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settle(page, 200)
}

// ===== 터미널(개발 빌드의 window.__term) =====
export const termText = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active
    let out = ''
    for (let i = 0; i < b.length; i++) out += b.getLine(i)?.translateToString(true) ?? '' // 줄 바꿈 없이 이어 붙임(접힌 줄)
    return out
  }, uid)
export const termSize = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    return t ? { cols: t.cols, rows: t.rows } : null
  }, uid)
export const isOwner = (page, uid) => page.evaluate((u) => !!window.__term?.store.get().owners[u], uid)
export const statusOf = (page, uid) => page.evaluate((u) => window.__term?.store.get().procs[u]?.status ?? null, uid)
export const focusedUid = (page) => page.evaluate(() => document.activeElement?.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? null)

// 이 탭을 크기 주인으로(머리 띠 "크기 가져오기"). 작은 화면에선 버튼이 화면 밖일 수 있어 click을 직접
export async function takeOwner(page, run) {
  if (!(await isOwner(page, run.uid))) {
    const sel = `${item(run.id)} [data-act="take-size"]`
    await page.waitForSelector(sel, { state: 'attached', timeout: 8000 })
    await page.evaluate((sel) => document.querySelector(sel).click(), sel)
    await waitFor(() => isOwner(page, run.uid), 5000)
  }
  await sleep(700)
  return isOwner(page, run.uid)
}
// 터미널 화면의 왼쪽 위를 눌러 포커스(터치 기기 = 실제 터치)
export async function tapTerm(page, run) {
  const r = await rectOf(page, `${termSel(run.uid)} .xterm-screen`)
  const at = { x: r.x + Math.min(30, r.w / 4), y: r.y + Math.min(20, r.h / 4) }
  if (page.dev.touch) await page.touchscreen.tap(at.x, at.y)
  else await page.mouse.click(at.x, at.y)
  await sleep(200)
  return (await focusedUid(page)) === run.uid
}
// 누르지 않고 포커스만(카드 고르기·앞으로 가져오기가 따라오지 않음, 화면 밖 터미널)
export async function focusOnly(page, run) {
  await page.evaluate((u) => window.__term.handleOf(u).term.focus(), run.uid)
  await sleep(200)
  return (await focusedUid(page)) === run.uid
}
export const blur = (page) => page.evaluate(() => document.activeElement?.blur())
export async function typeLine(page, text) {
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

// ===== 받은 바이트(raw 모드 python이 [hh]로 찍음) =====
export const RAW_PY = `import os, sys, tty, termios
old = termios.tcgetattr(0)
tty.setraw(0)
os.write(1, b'RAW-READY\\r\\n')
try:
    while True:
        for c in os.read(0, 256):
            os.write(1, b'[%02x]' % c)
            if c == 0x6d: os.write(1, b'\\x1b[?1h')  # m = 앱 커서 모드 켬
            elif c == 0x6e: os.write(1, b'\\x1b[?1l')  # n = 끔
            elif c == 0x71: sys.exit(0)  # q = 끝
finally:
    termios.tcsetattr(0, termios.TCSADRAIN, old)
    os.write(1, b'RAW-END\\r\\n')
`
export const rawBytes = async (page, uid) => {
  const text = (await termText(page, uid)) ?? ''
  const i = text.lastIndexOf('RAW-READY')
  return i < 0 ? [] : [...text.slice(i).matchAll(/\[([0-9a-f]{2})\]/g)].map((m) => m[1])
}
export async function startRaw(page, uid) {
  const runs = async () => ((await termText(page, uid)) ?? '').split('RAW-READY').length - 1
  const before = await runs()
  await typeLine(page, 'python3 raw.py')
  return !!(await waitFor(async () => (await runs()) > before, 8000))
}
export async function stopRaw(page, uid) {
  const ends = async () => ((await termText(page, uid)) ?? '').split('RAW-END').length - 1
  const before = await ends()
  await page.keyboard.type('q')
  await waitFor(async () => (await ends()) > before, 5000)
  await sleep(200)
}
// action 뒤에 새로 받은 바이트를 want("1b 5b 41", 없음 = '')와 비교
export async function bytesCheck(name, page, uid, action, want) {
  const before = (await rawBytes(page, uid)).length
  await action()
  const n = want ? want.split(' ').length : 0
  if (n) await waitFor(async () => (await rawBytes(page, uid)).length >= before + n, 4000)
  await sleep(n ? 250 : 700) // 더 오는 것이 없는지
  const got = (await rawBytes(page, uid)).slice(before).join(' ')
  return check(`${name} -> ${want || '아무것도 안 감'}`, got === want, { got, want })
}

// ===== 키 줄 =====
export const barOf = (page) =>
  page.evaluate(() => {
    const e = document.querySelector('[data-term-keybar]')
    if (!e) return null
    const r = e.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, pos: getComputedStyle(e).position, scrollW: e.scrollWidth, clientW: e.clientWidth, left: e.scrollLeft }
  })
export const keySel = (label) => `[data-term-keybar] [data-key="${label}"]`
export async function keyCenter(page, label) {
  // 가로 스크롤을 먼저 끝냄: 누르는 중에 scroll 사건이 오면 앱이 "밀기"로 보고 Ctrl·Alt를 되돌림
  await page.evaluate((sel) => document.querySelector(sel).scrollIntoView({ inline: 'nearest', block: 'nearest' }), keySel(label))
  await sleep(100)
  const r = await rectOf(page, keySel(label))
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}
export async function tapKey(page, label) {
  const at = await keyCenter(page, label)
  await page.touchscreen.tap(at.x, at.y)
  await sleep(120)
}
export const keyOn = async (page, label) => (await page.locator(keySel(label)).getAttribute('data-on')) === '1'
export const barScroll = async (page, left) => {
  await page.evaluate((left) => (document.querySelector('[data-term-keybar]').scrollLeft = left), left)
  await sleep(150)
}
// 걸린 Ctrl·Alt가 남아 있으면(앞 항목 실패) 풀어 뒤 항목이 흔들리지 않게
export async function disarm(page) {
  for (const k of ['Ctrl', 'Alt']) if ((await count(page, keySel(k))) && (await keyOn(page, k))) await tapKey(page, k)
}
// 손가락 하나(CDP 실제 터치 사건): 누른 채·취소·밀기
export async function finger(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y, id: 1 }] : [] })
  return {
    down: (at) => send('touchStart', at),
    move: (at) => send('touchMove', at),
    up: () => send('touchEnd'),
    cancel: () => send('touchCancel'),
    async swipe(from, dx, dy = 0, { steps = 10, pause = 18 } = {}) {
      await send('touchStart', from)
      await sleep(30)
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', { x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps })
        await sleep(pause)
      }
      await sleep(80)
      await send('touchEnd')
      await sleep(600) // 관성 스크롤이 멈출 때까지
    },
  }
}

// ===== 터미널 곁 화면 =====
// 아래 알약 띠 · 배율/축소 지도 · 카드의 PgUp·PgDn
export const around = (page, run) =>
  page.evaluate((id) => {
    const disp = (s) => {
      const e = document.querySelector(s)
      return e ? getComputedStyle(e).display : null
    }
    const it = `[data-board-item="${id}"]`
    return { foot: disp('[data-desk-foot]'), tools: disp('[data-desk-tools]'), pg: document.querySelectorAll(`${it} [data-act="pgup"], ${it} [data-act="pgdn"]`).length }
  }, run?.id ?? -1)

// ===== 약속 식: 카메라 맞춤 = 카드 전체가 [보이는 영역 - 키 줄] 안(여백 0, 가운데, 0.2 ~ 1.25배 = ZM1) =====
export function fitExpect(card, w, visH, { top = 0, bar = BAR } = {}) {
  const bottom = top + visH - bar
  const s = Math.max(0.2, Math.min(1.25, (w - 2 * PAD) / card.w, (bottom - top - 2 * PAD) / card.h))
  return { s, rect: { x: w / 2 - (card.w * s) / 2, y: (top + bottom) / 2 - (card.h * s) / 2, w: card.w * s, h: card.h * s } }
}
export async function checkFit(name, page, run, card, visH, opts) {
  const want = fitExpect(card, page.dev.w, visH, opts)
  const rect = await rectOf(page, item(run.id)), k = await camOf(page)
  return check(name, sameRect(rect, want.rect, 2) && near(k.s, want.s, 0.003), { rect: round(rect), want: round(want.rect), s: k.s, wantS: want.s })
}
