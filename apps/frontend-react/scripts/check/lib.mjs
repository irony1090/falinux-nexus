// headless 시험 공용: 브라우저 열기·콘솔 오류 모으기·가짜 서버(supervisor 없이 화면 흐름만 볼 때)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BASE = process.env.BASE ?? 'http://127.0.0.1:8021'
export const OUT = process.env.OUT ?? join(dirname(fileURLToPath(import.meta.url)), 'out')
mkdirSync(OUT, { recursive: true })

const CHROMES = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome']

export async function open({ width = 1280, height = 800 } = {}) {
  const executablePath = CHROMES.find(existsSync)
  if (!executablePath) throw new Error('chrome 실행 파일을 찾지 못함: ' + CHROMES.join(', '))
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width, height } })
  const page = await context.newPage()
  const errors = []
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    // 로그인 전 세션 확인(GET /api/users/session)의 401은 정상 응답이라 오류로 치지 않는다
    if (m.location().url.endsWith('/api/users/session') && m.text().includes('401')) return
    errors.push('console: ' + m.text())
  })
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  return { browser, context, page, errors }
}

export const USER = {
  id: 1, identification: 'deskadmin', nickname: 'desk', createdAt: 1_700_000_000, updatedAt: null,
  perms: ['admin'], workerLimit: 0, email: 'desk@example.com', emailVerified: true, signupPending: false,
}

// supervisor가 없을 때: 세션 API와 소켓을 가짜로 대신한다. state.authed로 로그인 상태를 바꾼다
export async function mockServer(page, state = { authed: true }) {
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  await page.route('**/api/users/session', (route) => {
    const m = route.request().method()
    if (m === 'GET') return state.authed ? json(route, 200, USER) : json(route, 401, { message: 'unauthorized' })
    if (m === 'POST') {
      const b = route.request().postDataJSON()
      if (b.identification === 'deskadmin' && b.password === 'Desk!2026') { state.authed = true; return json(route, 200, USER) }
      return json(route, 401, { message: '아이디 또는 비밀번호가 올바르지 않습니다' })
    }
    if (m === 'DELETE') { state.authed = false; return json(route, 200, {}) }
    return route.continue()
  })
  // 다른 기기에서 이 세션을 끝냄: 서버는 SESSION:END를 보내고 소켓을 끊는다
  await page.route('**/api/users/sessions', (route) => {
    if (route.request().method() !== 'DELETE') return route.continue()
    state.authed = false
    state.last?.send(JSON.stringify({ k: 2, id: 0, t: 'SESSION:END', d: {} }))
    return json(route, 200, {})
  })
  state.sockets = 0 // 지금까지 연결 수
  state.open = 0 // 지금 열려 있는 수
  state.urls = []
  await page.routeWebSocket('**/api/subscribe**', (ws) => {
    state.sockets++
    state.open++
    state.urls.push(ws.url())
    state.last = ws
    ws.onClose(() => state.open--)
    ws.send(JSON.stringify({ k: 2, id: 0, t: 'TAB:ID', d: { tabId: 'mock-tab' } }))
    ws.onMessage((raw) => {
      const f = JSON.parse(String(raw))
      if (f.k === 0) ws.send(JSON.stringify({ k: 1, id: f.id, t: f.t, d: {} }))
    })
  })
  return state
}

export const camOf = (page) => new URL(page.url()).searchParams.get('cam')
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 이동 모드 키(vault REF-move-mode.md). 간이 카드 고르기 = Alt를 0.2초 넘게 누른 뒤 키(CM4a)
export async function altKey(page, key, wait = 250) {
  await page.keyboard.down('Alt')
  await sleep(wait)
  await page.keyboard.press(key)
  await page.keyboard.up('Alt')
}
// 그 키만 짧게(0.2초 안) 두 번(CM2a·CM8). 둘째를 뗄 때 전환. gap = 첫 뗌에서 둘째 누름까지(0.35초 안이어야)
// Alt = 이동 모드, Control = 선택 모드
export async function keyTwice(page, key, gap = 120) {
  await page.keyboard.press(key)
  await sleep(gap)
  await page.keyboard.press(key)
}
export const altTwice = (page, gap) => keyTwice(page, 'Alt', gap)
export const ctrlTwice = (page, gap) => keyTwice(page, 'Control', gap)

// 카드 맞춤 HD1(머리 띠 두 번 = 기준 배율 BZ 가운데, vault REF-move-mode.md · REF-base-zoom.md): 화면 = 보드에서 아래 32px(알약 띠)를 뺀 곳.
// BZ로 다 들어가면 BZ, 아니면 다 들어가는 가장 큰 배율 -> 늘 가운데. host·box = 화면 상자(w/h 또는 width/height), s = 지금 배율
export const BZ = 0.5 // 설정이 없을 때의 기준 배율(PC·터치 같음)
export const FIT_BAND = 32
export function fitCenter(host, box, s, tol = 3, max = BZ) {
  if (!host || !box || !s) return { ok: false, host, box, s }
  const w = (r) => r.w ?? r.width, h = (r) => r.h ?? r.height
  const W = w(host), H = h(host) - FIT_BAND
  const want = Math.min(max, (W * s) / w(box), (H * s) / h(box))
  const off = { x: box.x + w(box) / 2 - (host.x + W / 2), y: box.y + h(box) / 2 - (host.y + H / 2) }
  return { ok: Math.abs(s - want) <= 0.005 && Math.abs(off.x) <= tol && Math.abs(off.y) <= tol, s, want, off }
}

export function finish(results, errors, printed = false) {
  if (!printed) for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.note ? '  ' + r.note : ''}`)
  if (errors.length) console.log('콘솔 오류:\n  ' + errors.join('\n  '))
  const ok = results.every((r) => r.ok) && errors.length === 0
  console.log(ok ? 'OK' : 'FAILED')
  process.exit(ok ? 0 : 1)
}
