// 보드 제스처 손질(fix/board-gesture, 2026-12-04: 휠-A·B·C, 핀치 뒤 관성) 실제 브라우저 확인
// G = 이동 모드(옛 카메라 모드, 12-09 위치 판과 합침, vault REF-move-mode.md)(+ GA Alt 누르는 동안·GB 손질), H = 배율 칸·푸터 알약(feat/camera-mode, 2026-12-05, vault REF-camera-mode.md)
// I = 가장자리 카메라 밀기(카드 끌기·크기 조절·영역/공유 구역 그리기). 폴더 칸 끌기의 밀기는 f4-cards ONLY=drag가 봄
// J = 맞춤 여백(작업H, 2026-12-06: 영역 끌기·Alt+화살표 이동의 위 여백 0, 옆·아래 12/24, vault REF-camera-mode.md) + 머리 띠 두 번 = 기준 배율 50% 가운데(HD1, 12-09 · 12-19, REF-move-mode.md)
// 떠 있는 개발 서버(test1 vite 8011 -> supervisor 8022 + 개발 worker)를 쓴다. 서버는 띄우지도 끄지도 않음.
// 시험 탁자·폴더·터미널은 만들고 끝나면 지운다. 로그인 = 로그인 폼 기본값(.env.development.local) 그대로 누름
// K = 모드(이동·선택)에 들어가면 포커스·고른 카드 해제, PC는 나올 때 안 되돌림·카메라 그대로(작업K 12-07 · MF1(모드 포커스) 12-08, vault REF-camera-mode.md). 폰 쪽은 f6-cam.mjs "작업K 폰"
// P = 판정 거리 경계(DECIDE_PX 16, 2026-12-08): D1(두 번 탭 15px) · D2(두 손가락 15px)
// W = 휠 가속 확대(작업 9, 2026-12-08, vault REF-desk-1208.md): 한 칸 8% · 빠르면 칸당 최대 30% · 방향 바뀜·쉼 = 처음부터 · 터치패드 핀치 그대로 · Ctrl+작은 칸(53·80·99) = 그냥 휠(W7)
// WP = 휠 카메라 이동(12-18): Ctrl 없는 휠 = 카메라 이동, 고른 카드(푸른 테두리) 위만 카드 안, Ctrl+휠·핀치 = 예전 확대. A·B·G3·W의 기대값도 이 약속
// DZ = 기준 배율 걸림(12-18 100% -> 12-19 BZ 50%): 연속 확대(Ctrl+휠·핀치·두 번 탭 끌기)가 50%에서 멈췄다 넘어감. 걸림을 지나는 기존 확대 시험은 시작 배율을 떨어뜨림
// BZ = 기준 배율(12-19, vault REF-base-zoom.md): 걸림·배율 알약 두 번·Home/0·맞춤 상한·HD1·설정 화면·터치 기기. 계정 설정을 바꾸므로 OWN=1에서만
// 실행: node scripts/check/f6-gesture.mjs     환경변수: BASE(기본 http://localhost:8011) ONLY=A,B,C,D,E,F,G,H,I,J,K,P,W,WP,DZ,BZ
//   OWN=1 = 떠 있는 서버 대신 격리 환경(임시 DB + supervisor 5051 + vite 5062 + 시험용 worker, f4-env.mjs)을 띄우고 끝나면 정리. SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
import { ZOOM_PX as HOLD_PX } from './hold.mjs' // 터치 확대 걸림 문턱(01-01): 두 손가락 간격 변화·두 번 탭 끌기 세로 px
import { BZ, OUT, altKey, fitCenter, open, sleep } from './lib.mjs'

const OWN = !!process.env.OWN
const E = OWN ? await import('./f4-env.mjs') : null
const BASE = OWN ? E.WEB_URL : (process.env.BASE ?? 'http://localhost:8011')
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const VIEW = { width: 1400, height: 900 }
const NOTCH = 100 // 마우스 휠 한 칸(deltaY)
const PAN = 0.32 // WP 휠 카메라 이동 기본 양(gesture.ts PAN_BASE): 휠 1px = 화면 0.32px(한 칸 32px), 가속 1 ~ 3배는 여기에 곱함
// ---- 감각 숫자(조절되면 이 두 줄만) ----
const SENS = 0.25 // PC 확대 감도(gesture.ts PC_ZOOM_SENS): 마우스 Ctrl+휠·터치패드 핀치·마우스 두 번 눌러 끌기의 log 배율에 곱함, 터치는 그대로
const DZ_LOG = Math.log(1.2) // 기준 배율(BZ) 걸림 문턱(PC만): 기준 배율에서 같은 쪽으로 이만큼(20%) 넘게 밀어야 빠져나감
const SLOW = 1.08 ** SENS, FAST = 1.3 ** SENS // 한 칸만 / 빠르게 연달아 칸당 최대(WA1·WA2 x SENS)
const x3 = (v) => v.toFixed(3)
const REST = 320 // 250ms 넘게 쉬어야 가속이 처음부터(WA3)
const GAP = 30 // 빠르게 굴릴 때 칸 사이
const notchWant = (dy) => Math.pow(SLOW, -dy / NOTCH) // 쉰 뒤 한 칸의 기대 배율
const TEXT = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ-0123456789'

// ---- 결과 ----
const results = []
let GROUP = '?'
let focus = null
let shotN = 0
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))
async function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : fmt(note)
  results.push({ group: GROUP, name, ok: !!ok, note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}  ${text}`)
  if (!ok && focus && !focus.isClosed()) await focus.screenshot({ path: `${OUT}/f6g-${GROUP}-${++shotN}.png` }).catch(() => {})
  return !!ok
}
const info = (text) => console.log(`NOTE  [${GROUP}] ${text}`)

// ---- 도우미 ----
async function waitFor(fn, ms = 8000, step = 100) {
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
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const item = (id) => `[data-board-item="${id}"]`
const camOf = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
async function settleCam(page, ms = 4000) {
  let last = null, same = 0
  const end = Date.now() + ms
  while (Date.now() < end) {
    const k = await camOf(page)
    if (last && near(k.s, last.s, 0.0005) && near(k.tx, last.tx, 0.3) && near(k.ty, last.ty, 0.3)) {
      if (++same >= 4) return k
    } else same = 0
    last = k
    await sleep(80)
  }
  return last
}
const box = (page, sel) => page.locator(sel).first().boundingBox()
const at = (b, fx = 0.5, fy = 0.5) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy })
// 그 점에 무엇이 있나(시험 준비 확인용)
const hit = (page, p) =>
  page.evaluate(({ x, y }) => {
    const e = document.elementFromPoint(x, y)
    return {
      item: e?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null,
      ui: !!e?.closest('[data-board-ui]'),
      host: !!e?.closest('[data-board-host]'),
      xterm: !!e?.closest('.xterm'),
      cell: !!e?.closest('[data-dir-cell]'),
    }
  }, p)

// ---- 터미널 ----
const termState = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active, lines = []
    for (let i = 0; i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '')
    return { lines, cx: b.cursorX, cy: b.cursorY, vy: b.viewportY, hasSel: t.hasSelection(), sel: t.getSelection(), domSel: String(window.getSelection() ?? ''), cols: t.cols, rows: t.rows }
  }, uid)
const clearSel = (page, uid) =>
  page.evaluate((u) => {
    window.__term?.handleOf(u)?.term.clearSelection()
    window.getSelection()?.removeAllRanges()
  }, uid)

// ---- 마우스 ----
async function drag(page, from, d, { button = 'left', alt = false, during } = {}) {
  await page.mouse.move(from.x, from.y)
  if (alt) await page.keyboard.down('Alt')
  await page.mouse.down({ button })
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + (d.x * i) / 10, from.y + (d.y * i) / 10)
    await sleep(20)
  }
  if (during) await during()
  await sleep(160) // 멈춘 뒤 뗌 = 관성 없음
  await page.mouse.up({ button })
  if (alt) await page.keyboard.up('Alt')
  await sleep(150)
  return settleCam(page)
}
async function wheel(page, p, dy, ctrl) {
  const key = ctrl === 'alt' ? 'Alt' : ctrl ? 'Control' : '' // ctrl = true(Ctrl) | 'alt'(Alt) | false
  await page.mouse.move(p.x, p.y)
  await sleep(REST) // 앞 휠과 띄움(한 칸 판정). 보조 키를 누르기 전에 쉼
  await page.evaluate(() => (window.__wheels = []))
  if (key) await page.keyboard.down(key)
  await page.mouse.wheel(0, dy)
  await sleep(250)
  if (key) await page.keyboard.up(key)
  const cam = await settleCam(page)
  const ev = await page.evaluate(() => window.__wheels)
  return { cam, ev }
}
const delta = (a, b) => ({ dx: b.tx - a.tx, dy: b.ty - a.ty, ds: b.s - a.s })
const sameCam = (a, b, tol = 0.5) => near(a.s, b.s, 0.001) && near(a.tx, b.tx, tol) && near(a.ty, b.ty, tol)
const panned = (a, b, dx, dy) => near(b.tx - a.tx, dx, 2) && near(b.ty - a.ty, dy, 2) && near(b.s, a.s, 0.001) // a에서 b로 (dx, dy)만 이동, 배율 그대로

// ---- 준비 ----
const S = {} // hash·카드·노드
const { browser, context, page, errors } = await open(VIEW)
page.setDefaultTimeout(15000)
await context.addInitScript(() => {
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 씀 -> 이 브라우저 값만(개발 서버의 계정 설정은 안 건드림)
  localStorage.setItem('nexus.user.settings.moveKey', '"AltLeft"')
  window.__wheels = []
  // s = 이 휠이 처리되기 전 배율(window capture가 보드보다 먼저)
  window.addEventListener('wheel', (e) => {
    const w = document.querySelector('[data-board-world]')
    const m = w ? new DOMMatrixReadOnly(getComputedStyle(w).transform) : null
    window.__wheels.push({ ctrl: e.ctrlKey, dy: e.deltaY, mode: e.deltaMode, t: e.timeStamp, s: m?.a ?? null, ty: m?.f ?? null })
  }, { capture: true, passive: true })
})

const api = (method, path, body) =>
  page.evaluate(
    async ([method, path, body]) => {
      const r = await fetch('/api' + path, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await r.text()
      let parsed = text
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {}
      return { status: r.status, body: parsed }
    },
    [method, path, body],
  )
const must = async (method, path, body) => {
  const r = await api(method, path, body)
  if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status} ${fmt(r.body).slice(0, 200)}`)
  return r.body
}
const cardPos = async (id) => {
  const c = await must('GET', `/cards/${id}`)
  return { x: c.x, y: c.y, w: c.w, h: c.h }
}

async function goBoard(p = page, cam = '0,0,1') {
  focus = p
  await p.goto(`${BASE}/b/${S.hash}?cam=${cam}`)
  await p.waitForSelector('[data-board-host]')
  await p.waitForSelector(`${item(S.term)} .xterm-screen`, { state: 'attached' })
  await p.waitForSelector(`${item(S.dir)} [data-dir-cell]`)
  await waitFor(() => p.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await waitFor(async () => (await termState(p, S.uid))?.lines.some((l) => l.includes(TEXT)) || !S.filled, 10000)
  await sleep(300)
  return settleCam(p)
}
const termPoint = async (p = page) => at(await box(p, `${item(S.term)} .xterm-screen`), 0.5, 0.6)
const bgPoint = async (p = page, x = 400, y = 650) => {
  const h = await box(p, '[data-board-host]')
  return { x: h.x + x, y: h.y + y }
}

async function setup() {
  GROUP = '준비'
  await page.goto(BASE + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 60000 })
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 60000 })
  await sleep(500)

  const inst = (await must('GET', '/workers/instances')).find((i) => i.online)
  if (!inst) throw new Error('접속한 개발 worker가 없음')
  const devFolder = (await must('GET', '/nodes')).find((n) => n.deviceKey === inst.mainKey)
  if (!devFolder) throw new Error(`장비 폴더(${inst.mainKey})가 없음`)

  const stamp = Date.now()
  S.hash = (await must('POST', '/boards', { name: `f6-gesture-${stamp}` })).hash
  const root = (await must('GET', `/boards/${S.hash}`)).cards.find((c) => c.kind === 'root')
  await must('PATCH', `/cards/${root.id}`, { x: 5000, y: 5000 })

  S.folder = (await must('POST', '/nodes', { kind: 'FOLDER', name: `f6g-${stamp}` })).id
  S.kids = []
  for (const name of ['f6g-a', 'f6g-b', 'f6g-c', 'f6g-d']) S.kids.push((await must('POST', '/nodes', { kind: 'FOLDER', name, parentId: S.folder })).id)
  S.dir = (await must('POST', `/boards/${S.hash}/cards`, { kind: 'folder', nodeId: S.folder })).id
  await must('PATCH', `/cards/${S.dir}`, { x: 816, y: 48, w: 480, h: 416 })

  const run = await must('POST', `/workers/${encodeURIComponent(inst.mainKey)}/${encodeURIComponent(inst.subKey)}/exec`, {
    folderId: devFolder.id, cmd: '{WORKER_SHELL}', cwd: '/tmp', place: { hash: S.hash, at: { x: 48, y: 48 } },
  })
  S.uid = run.process.uid
  S.term = run.card.id

  await goBoard()
  const take = page.locator(`${item(S.term)} [data-act="take-size"]`)
  if (await waitFor(async () => (await take.count()) > 0, 3000)) await take.click()
  await sleep(600)
  await page.mouse.click(...Object.values(at(await box(page, `${item(S.term)} .xterm-screen`), 0.5, 0.85)))
  await sleep(500)
  // 앞 칸 공백 + unset HISTFILE = 개발자 셸 기록에 남기지 않음
  await page.keyboard.type(' unset HISTFILE')
  await page.keyboard.press('Enter')
  await page.keyboard.type(` clear; for i in $(seq 60); do echo ${TEXT}; done`)
  await page.keyboard.press('Enter')
  S.filled = true
  const ok = await waitFor(async () => (await termState(page, S.uid))?.lines.filter((l) => l === TEXT).length >= 10, 10000)
  await check('(준비) 터미널 카드 + 글자 줄', ok, { lines: (await termState(page, S.uid))?.lines.filter((l) => l === TEXT).length })
  await goBoard()
  const tp = await hit(page, await termPoint())
  await check('(준비) 터미널 점 = xterm 화면 위', tp.item === String(S.term) && tp.xterm, tp)
  const bp = await hit(page, await bgPoint())
  await check('(준비) 바탕 점 = 항목·UI 없음', bp.item === null && !bp.ui && bp.host, bp)
}

// ---- A. Ctrl+휠(터미널 위) ----
async function gA() {
  for (const dy of [NOTCH, -NOTCH]) {
    const k0 = await goBoard(page, '0,0,0.8') // 100% 걸림(DZ)을 피한 시작 배율
    const before = await termState(page, S.uid)
    const { cam: k1, ev } = await wheel(page, await termPoint(), dy, true)
    const want = notchWant(dy)
    await check(`터미널 위 Ctrl+휠 deltaY ${dy} = 탁자 배율 바뀜(기대 ${want.toFixed(4)}배)`, near(k1.s / k0.s, want, want * 0.01), { from: k0.s, to: k1.s, ratio: k1.s / k0.s, event: ev[0] })
    const after = await termState(page, S.uid)
    await check(`터미널 위 Ctrl+휠 deltaY ${dy} = 터미널은 스크롤 안 함`, after.vy === before.vy, { viewportY: [before.vy, after.vy] })
  }
  // WP: Alt+휠 = 카메라 이동(예전 = 확대), 고르지 않은 터미널 위 그냥 휠 = 카메라 이동(예전 = 터미널 것)
  for (const [name, mod] of [['Alt+휠', 'alt'], ['고르지 않은 터미널 위 그냥 휠', false]]) {
    for (const dy of [NOTCH, -NOTCH]) {
      const k0 = await goBoard()
      const before = await termState(page, S.uid)
      const { cam: k1, ev } = await wheel(page, await termPoint(), dy, mod)
      await check(`${name} deltaY ${dy} = 카메라 이동(${-dy * PAN}px), 배율 그대로`, panned(k0, k1, 0, -dy * PAN), { ...delta(k0, k1), event: ev[0] })
      const after = await termState(page, S.uid)
      await check(`${name} deltaY ${dy} = 터미널은 스크롤 안 함`, after.vy === before.vy, { viewportY: [before.vy, after.vy] })
    }
  }
}

// ---- B. 빈 바탕 휠 vs Ctrl+휠 ----
async function gB() {
  const ratio = async (dy, ctrl) => {
    const k0 = await goBoard(page, '0,0,0.8') // 100% 걸림(DZ)을 피한 시작 배율
    const { cam: k1, ev } = await wheel(page, await bgPoint(), dy, ctrl)
    return { r: k1.s / k0.s, ev: ev[0], k0, k1 }
  }
  for (const dy of [NOTCH, -NOTCH]) {
    const plain = await ratio(dy, false), ctrl = await ratio(dy, true)
    const want = notchWant(dy)
    await check(`바탕 deltaY ${dy}: Ctrl+휠 = 약 ${want.toFixed(3)}배(예전 그냥 휠 값)`, near(ctrl.r, want, want * 0.01), { ctrl: ctrl.r, event: ctrl.ev })
    await check(`바탕 deltaY ${dy}: 그냥 휠 = 카메라 이동 ${-dy * PAN}px, 배율 그대로(WP)`, panned(plain.k0, plain.k1, 0, -dy * PAN), { ...delta(plain.k0, plain.k1), event: plain.ev })
  }
  const pad = await ratio(10, true)
  await check('(추가) 바탕 Ctrl+휠 deltaY 10(터치패드 핀치) = 큰 배율 x SENS', near(pad.r, Math.exp(-10 * 0.01 * SENS), 0.002), { ratio: pad.r, event: pad.ev })
}

// ---- W. 휠 가속(작업 9) ----
// 연달아 굴림. steps = [{ dy, wait }](wait = 이 휠 앞에서 쉬는 ms). 칸별 배율 = 다음 휠이 온 순간의 배율 / 이 휠이 온 순간의 배율
async function burst(steps, { key = '', cam = '0,0,0.3', camera = false } = {}) { // 0.3 시작 = 빠른 6칸(약 3.3배)이 상한 125%(ZM1)에 안 걸림
  await goBoard(page, cam)
  const k0 = camera ? await camOn() : await camOf(page)
  const p = await bgPoint()
  const under = await hit(page, p)
  if (under.item !== null || under.ui) throw new Error('바탕 점이 아님 ' + fmt(under)) // 카드 위면 휠이 확대가 아니라서 헛통과·헛실패
  await page.mouse.move(p.x, p.y)
  await page.evaluate(() => (window.__wheels = []))
  if (key) await page.keyboard.down(key)
  // 하나씩 기다리면 간격이 약 70ms로 벌어짐(휠 처리 응답) -> 기다리지 않고 시간표대로 보냄. 실제 간격 = timeStamp로 기록
  const sent = []
  for (const { dy, wait = GAP } of steps) {
    await sleep(wait)
    sent.push(page.mouse.wheel(0, dy))
  }
  await Promise.all(sent)
  await sleep(250)
  if (key) await page.keyboard.up(key)
  const end = await settleCam(page)
  const ev = await page.evaluate(() => window.__wheels)
  const ratios = ev.map((e, i) => (i + 1 < ev.length ? ev[i + 1].s : end.s) / e.s)
  const moves = ev.map((e, i) => (i + 1 < ev.length ? ev[i + 1].ty : end.ty) - e.ty) // 칸별 세로 이동(px)
  const gaps = ev.slice(1).map((e, i) => Math.round(e.t - ev[i].t))
  return { ratios, moves, gaps, ev, from: k0.s, to: end.s, total: end.s / k0.s }
}
const fast = (n, dy) => Array.from({ length: n }, () => ({ dy }))
const r3 = (list) => list.map((v) => Math.round(v * 1000) / 1000)
// 약속(WA3)만으로 계산한 칸별 기대 배율: 최근 200ms 휠 합(이번 것 포함)/200ms, 0.5 이하 = SLOW · 2 이상 = FAST · 사이는 log 선형, 방향 바뀜·250ms 초과 = 끊음
const specSpeed = (ev) => // 칸별 속도 구간 0(0.5px/ms 이하) ~ 1(2px/ms 이상)
  ev.map((e, i) => {
    let sum = Math.abs(e.dy)
    for (let j = i - 1; j >= 0; j--) {
      if (Math.sign(ev[j].dy) !== Math.sign(e.dy) || ev[j + 1].t - ev[j].t > 250) break
      if (e.t - ev[j].t < 200) sum += Math.abs(ev[j].dy)
    }
    return Math.min(1, Math.max(0, (sum / 200 - 0.5) / 1.5))
  })
const specRatios = (ev) => specSpeed(ev).map((k, i) => Math.exp((-ev[i].dy / NOTCH) * (Math.log(SLOW) + (Math.log(FAST) - Math.log(SLOW)) * k)))
const specPans = (ev) => specSpeed(ev).map((k, i) => -ev[i].dy * PAN * (1 + 2 * k)) // WP 카메라 이동 = 기본 양의 1 ~ 3배
const matchesSpec = (r) => specRatios(r.ev).every((want, i) => near(r.ratios[i], want, want * 0.01))
const burstNote = (r) => ({ ratios: r3(r.ratios), gapsMs: r.gaps, scale: [r.from, r.to] })

async function gW() {
  await sub('W1', async () => {
    const k0 = await goBoard(page, '0,0,0.6') // 100% 걸림(DZ)을 피한 시작 배율
    const up = await wheel(page, await bgPoint(), -NOTCH, true)
    await check(`W1(한 칸) 쉰 뒤 바탕 Ctrl+휠 한 칸 위로 = ${x3(SLOW)}배(1%)`, near(up.cam.s / k0.s, SLOW, SLOW * 0.01), { ratio: up.cam.s / k0.s, event: up.ev[0] })
    const down = await wheel(page, await bgPoint(), NOTCH, true)
    await check(`W1(한 칸) 반대 방향 한 칸 = 1/${x3(SLOW)}(1%)`, near(down.cam.s / up.cam.s, 1 / SLOW, 0.01 / SLOW), { ratio: down.cam.s / up.cam.s, event: down.ev[0] })
  })
  await sub('W2', async () => {
    for (const [name, dy, cam, max] of [['위로(확대)', -NOTCH, '0,0,0.25', FAST], ['(추가) 아래로(축소)', NOTCH, '0,-400,0.9', 1 / FAST]]) { // 6칸(3.3배)이 100%(DZ)를 안 지나게
      const r = await burst(fast(6, dy), { cam, key: 'Control' })
      const size = r.ratios.map((v) => Math.abs(Math.log(v)))
      info(`W2 ${name}: timeStamp 간격 ${fmt(r.gaps)}ms, 칸별 ${fmt(r3(r.ratios))}, 6칸 전체 x${r.total.toFixed(3)}`)
      await check(`W2(빠르게) ${name} 6칸: 휠 6번 도착, 칸 배율이 줄지 않음`, r.ev.length === 6 && size.every((v, i) => !i || v >= size[i - 1] - 0.003), burstNote(r))
      await check(`W2(빠르게) ${name}: 첫 칸 약 ${x3(SLOW)}, 마지막 칸 약 ${x3(FAST)}(0.5%)`, near(r.ratios[0], Math.pow(SLOW, -dy / NOTCH), 0.004) && near(r.ratios.at(-1), max, max * 0.005), burstNote(r))
      await check(`(추가) W2 ${name}: 칸마다 약속 식(WA3, 잰 timeStamp로 계산) 값(1%)`, matchesSpec(r), { got: r3(r.ratios), want: r3(specRatios(r.ev)) })
    }
  })
  await sub('W3', async () => {
    const r = await burst([...fast(4, -NOTCH), { dy: NOTCH }], { key: 'Control' })
    info(`W3: timeStamp 간격 ${fmt(r.gaps)}ms`)
    await check(`(준비) W3 앞 4칸의 마지막 = 약 ${x3(FAST)}`, near(r.ratios[3], FAST, FAST * 0.02), burstNote(r))
    await check(`W3(방향 바뀜) 빠르게 4칸 뒤 바로 반대 한 칸 = 1/${x3(SLOW)}(1%)`, r.gaps.at(-1) < 200 && near(r.ratios[4], 1 / SLOW, 0.01 / SLOW), burstNote(r))
  })
  await sub('W4', async () => {
    const r = await burst([...fast(4, -NOTCH), { dy: -NOTCH, wait: 300 }], { key: 'Control' })
    info(`W4: timeStamp 간격 ${fmt(r.gaps)}ms`)
    await check(`(준비) W4 앞 4칸의 마지막 = 약 ${x3(FAST)}`, near(r.ratios[3], FAST, FAST * 0.02), burstNote(r))
    await check(`W4(쉼) 빠르게 4칸 뒤 300ms 쉬고 한 칸 = ${x3(SLOW)}(1%)`, r.gaps.at(-1) > 250 && near(r.ratios[4], SLOW, SLOW * 0.01), burstNote(r))
  })
  await sub('W5', async () => {
    const r = await burst(fast(6, 10), { key: 'Control', cam: '0,0,0.9' })
    info(`W5: timeStamp 간격 ${fmt(r.gaps)}ms`)
    const want = Math.exp(-10 * 0.01 * SENS)
    await check(`W5(핀치 그대로) Ctrl+deltaY 10을 6번 = 매번 ${x3(want)}배(가속 없음)`, r.ev.length === 6 && r.ev.every((e) => e.ctrl && e.dy === 10) && r.ratios.every((v) => near(v, want, 0.002)), burstNote(r))
  })
  // WA4: Ctrl+마우스 휠(100)은 위 W2~W4의 가속 규칙. WP: Alt+휠·이동 모드 휠은 카메라 이동 가속(1 ~ 3배)
  await sub('WA4', async () => {
    for (const [name, opt] of [['Alt+휠', { key: 'Alt' }], ['이동 모드 휠', { camera: true }]]) {
      const r = await burst(fast(6, -NOTCH), opt)
      const want = specPans(r.ev)
      await check(`(WP) WA4 ${name} 빠르게 6칸 = 카메라 이동 가속(마지막 칸 96px, 식 3px), 배율 그대로`, r.ev.length === 6 && r.moves.every((m, i) => near(m, want[i], 3)) && near(r.moves.at(-1), 3 * NOTCH * PAN, 3) && near(r.to, r.from, 0.001), { moves: r3(r.moves), want: r3(want), gapsMs: r.gaps, scale: [r.from, r.to] })
    }
  })
  // ZM1(최대 배율 125%): 휠은 125%에서 멈춤
  await sub('ZM1', async () => {
    const r = await burst(fast(6, -NOTCH), { cam: '0,0,1.1', key: 'Control' }) // 100% 걸림(DZ)을 안 지나게 110%에서
    await check('ZM1 휠: 110%에서 빠르게 위로 6칸 = 125%에서 멈춤(어느 순간에도 안 넘음)', r.ev.length === 6 && near(r.to, 1.25, 0.001) && r.ev.every((e) => e.s <= 1.2501), burstNote(r))
    const k = await settleCam(page), p = await bgPoint()
    const more = await wheel(page, p, -NOTCH, true)
    await check('ZM1 휠: 125%에서 Ctrl+휠 한 칸 더 위로 = 카메라 그대로', near(more.cam.s, 1.25, 0.001) && sameCam(k, more.cam), { from: k, to: more.cam })
    for (const [name, mod] of [['휠', false], ['Alt+휠', 'alt']]) {
      const k0 = await settleCam(page)
      const moved = await wheel(page, p, -NOTCH, mod)
      await check(`(WP) ZM1 휠: 125%에서 ${name} 한 칸 = 카메라 이동(125% 그대로)`, near(moved.cam.s, 1.25, 0.001) && panned(k0, moved.cam, 0, NOTCH * PAN), delta(k0, moved.cam))
    }
    const down = await wheel(page, p, NOTCH, true)
    await check(`ZM1 휠: 이어서 아래로 한 칸 = 바로 1.25/${x3(SLOW)}`, near(down.cam.s, 1.25 / SLOW, 0.004), { s: down.cam.s })
  })
  // WT2(핀치 경계 22): 한 칸이 100보다 작게 오는 마우스의 Ctrl+휠 = 핀치가 아니라 그냥 휠과 같은 양
  await sub('W7', async () => {
    for (const dy of [53, 80, 99]) {
      const plain = await burst([{ dy, wait: REST }], { cam: '0,0,0.8' })
      const ctrl = await burst([{ dy, wait: REST }], { key: 'Control', cam: '0,0,0.8' })
      const p = plain.ratios[0], c = ctrl.ratios[0], want = notchWant(dy)
      const sent = plain.ev.length === 1 && ctrl.ev.length === 1 && !plain.ev[0].ctrl && ctrl.ev[0].ctrl && ctrl.ev[0].dy === dy
      await check(`W7(Ctrl+작은 칸) deltaY ${dy} 한 번: Ctrl+휠 약 ${want.toFixed(3)}배(1/${(1 / want).toFixed(3)}), Ctrl 없이 = ${-dy * PAN}px 이동`, sent && near(c, want, want * 0.01) && near(p, 1, 0.001) && near(plain.moves[0], -dy * PAN, 2), { plain: p, moved: plain.moves[0], ctrl: c, want, events: [plain.ev[0], ctrl.ev[0]] })
    }
  })
  info('W6(창 크기 휠 그대로) 생략: 앱 화면이 BoardWindow(data-board-window)를 그리지 않고(src/board 밖에서 안 씀) scripts/check에 그 단계도 없음')
}

// ---- C. 휠 버튼 끌기(터미널 위) ----
async function gC() {
  for (const cam of ['0,0,1', '0,0,0.6']) {
    const k0 = await goBoard(page, cam)
    await clearSel(page, S.uid)
    const before = await termState(page, S.uid)
    const pos = await cardPos(S.term)
    const p = await termPoint()
    const under = await hit(page, p)
    let mid
    const k1 = await drag(page, p, { x: 100, y: 0 }, { button: 'middle', during: async () => (mid = await camOf(page)) })
    const after = await termState(page, S.uid)
    const d = delta(k0, k1)
    const tag = `배율 ${k0.s}`
    await check(`${tag}: 터미널 위 휠 버튼 100px 끌기 = 탁자 약 100px 이동`, under.xterm && near(d.dx, 100, 3) && near(d.dy, 0, 3) && near(d.ds, 0, 0.001), { ...d, during: delta(k0, mid) })
    await check(`${tag}: 터미널 글자 선택 없음`, !after.hasSel && after.domSel === '', { hasSel: after.hasSel, sel: after.sel, domSel: after.domSel })
    await check(`${tag}: 터미널 내용·커서 그대로(붙여넣기 없음), 카드 자리 그대로`, fmt([before.lines, before.cx, before.cy]) === fmt([after.lines, after.cx, after.cy]) && fmt(pos) === fmt(await cardPos(S.term)), { cursor: [before.cx, before.cy, after.cx, after.cy] })
  }
}

// ---- D. Alt+왼쪽 끌기 ----
const dirState = async () => ({
  focused: await page.locator(`${item(S.dir)} [data-dir-cell][data-focused]`).count(),
  checked: await page.locator(`${item(S.dir)} [data-dir-cell][data-checked]`).count(),
  selBar: await page.locator(`${item(S.dir)} [data-sel-count]`).count(),
  names: await page.locator(`${item(S.dir)} [data-dir-cell] .dg-box > span[title]`).allTextContents(),
})
async function gD() {
  {
    const k0 = await goBoard()
    await clearSel(page, S.uid)
    const before = await termState(page, S.uid)
    const pos = await cardPos(S.term)
    const k1 = await drag(page, await termPoint(), { x: 100, y: 60 }, { alt: true })
    const after = await termState(page, S.uid)
    const d = delta(k0, k1)
    await check('터미널 위 Alt+왼쪽 끌기(100,60) = 탁자 이동', near(d.dx, 100, 3) && near(d.dy, 60, 3), d)
    await check('터미널 위 Alt+끌기: 선택 없음·내용·커서·카드 자리 그대로', !after.hasSel && after.domSel === '' && fmt([before.lines, before.cx, before.cy]) === fmt([after.lines, after.cx, after.cy]) && fmt(pos) === fmt(await cardPos(S.term)), { hasSel: after.hasSel, domSel: after.domSel, cursor: [before.cx, before.cy, after.cx, after.cy] })
  }
  const order = async () => (await must('GET', `/nodes?parentId=${S.folder}`)).map((n) => n.name)
  const spots = [
    ['항목 위', async () => at(await box(page, `${item(S.dir)} [data-dir-cell]`), 0.5, 0.5), true],
    ['빈 몸통', async () => at(await box(page, item(S.dir)), 0.5, 0.88), false],
  ]
  for (const [name, spot, onCell] of spots) {
    const k0 = await goBoard()
    const p = await spot()
    const under = await hit(page, p)
    const before = await dirState(), nodes = await order(), pos = await cardPos(S.dir)
    let chip = 0
    const k1 = await drag(page, p, { x: -100, y: 60 }, { alt: true, during: async () => (chip = await page.locator('[data-drag-chip]').count()) })
    await sleep(300)
    const after = await dirState(), d = delta(k0, k1)
    await check(`디렉토리 카드 ${name} Alt+끌기(-100,60) = 탁자 이동`, under.item === String(S.dir) && under.cell === onCell && near(d.dx, -100, 3) && near(d.dy, 60, 3), { ...d, under })
    await check(`디렉토리 카드 ${name} Alt+끌기: 항목 고름·옮김 없음, 카드 자리 그대로`, after.focused === 0 && after.checked === 0 && after.selBar === 0 && chip === 0 && fmt(after.names) === fmt(before.names) && fmt(await order()) === fmt(nodes) && fmt(await cardPos(S.dir)) === fmt(pos), { after, dragChip: chip })
  }
  // 위 "안 골라짐"이 의미 있는지: 그냥 누름은 같은 칸을 고른다
  await goBoard()
  const cell = at(await box(page, `${item(S.dir)} [data-dir-cell]`))
  await page.mouse.click(cell.x, cell.y)
  await sleep(300)
  const s = await dirState()
  await check('(대조) 같은 항목을 그냥 누르면 골라짐(data-focused 1)', s.focused === 1, s)
}

// ---- E. 회귀: 그냥 왼쪽 끌기 ----
async function gE() {
  {
    await goBoard()
    await tapTerm() // TF: 먼저 고름
    const k0 = await settleCam(page)
    await clearSel(page, S.uid)
    const g = await page.evaluate(([u, text]) => {
      const t = window.__term.handleOf(u).term
      const r = [...document.querySelectorAll(`[data-term-uid="${u}"] .xterm-screen`)].find((e) => e.getBoundingClientRect().width > 0).getBoundingClientRect()
      const b = t.buffer.active
      for (let row = b.viewportY + 3; row < b.viewportY + t.rows; row++)
        if (b.getLine(row)?.translateToString(true) === text) return { x: r.left, y: r.top + (row - b.viewportY + 0.5) * (r.height / t.rows), cw: r.width / t.cols }
      return null
    }, [S.uid, TEXT])
    const from = { x: g.x + 2.2 * g.cw, y: g.y }
    const k1 = await drag(page, from, { x: 14 * g.cw, y: 0 })
    const after = await termState(page, S.uid)
    await check('터미널 위 그냥 왼쪽 끌기 = 탁자 그대로', sameCam(k0, k1), delta(k0, k1))
    await check('터미널 위 그냥 왼쪽 끌기 = 터미널 글자 선택', after.hasSel && after.sel.length >= 10 && TEXT.includes(after.sel), { sel: after.sel })
  }
  const k0 = await goBoard()
  const k1 = await drag(page, await bgPoint(), { x: 100, y: -50 })
  const d = delta(k0, k1)
  await check('바탕 그냥 왼쪽 끌기(100,-50) = 탁자 이동', near(d.dx, 100, 3) && near(d.dy, -50, 3), d)
}

// ---- F. 터치 관성 ----
async function gF() {
  const ctx = await browser.newContext({ viewport: VIEW, hasTouch: true, storageState: await context.storageState() })
  const tp = await ctx.newPage()
  tp.setDefaultTimeout(15000)
  tp.on('pageerror', (e) => errors.push('pageerror(touch): ' + e.message))
  const cdp = await ctx.newCDPSession(tp)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })

  const record = () =>
    tp.evaluate(() => {
      const w = document.querySelector('[data-board-world]')
      const cam = () => {
        const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
        return { s: m.a, tx: m.e, ty: m.f }
      }
      window.__g = []
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
        window.addEventListener(type, (e) => window.__g.push({ type, id: e.pointerId, x: e.clientX, t: performance.now(), cam: cam() }), true)
    })
  // 마지막으로 뗀 순간의 카메라와 500ms 뒤 카메라
  const after = async () => {
    await sleep(500)
    const log = await tp.evaluate(() => window.__g)
    const ups = log.filter((e) => e.type === 'pointerup')
    const up = ups.at(-1)
    const later = await camOf(tp)
    return { log, ups, up, later, moved: Math.hypot(later.tx - up.cam.tx, later.ty - up.cam.ty) }
  }
  const prepare = async (cam) => {
    await goBoard(tp, cam)
    await record()
    return bgPoint(tp, 400, 650)
  }

  // 핀치 -> 한 손가락 뗌 -> 남은 손가락 n번 x step px
  const pinchThenDrag = async (n, step) => {
    const c = await prepare()
    const y = c.y
    let a = { x: c.x - 50, y, id: 0 }, b = { x: c.x + 50, y, id: 1 }
    await send('touchStart', a)
    await send('touchStart', a, b)
    for (let i = 1; i <= 5; i++) {
      await sleep(16)
      a = { ...a, x: c.x - 50 - 8 * i }
      b = { ...b, x: c.x + 50 + 8 * i }
      await send('touchMove', a, b)
    }
    await sleep(16)
    await send('touchEnd', b) // 둘째 손가락만 뗌(아래에서 사건 기록으로 확인)
    const x0 = a.x
    for (let i = 1; i <= n; i++) {
      await sleep(16)
      a = { ...a, x: x0 + step * i }
      await send('touchMove', a)
    }
    await send('touchEnd')
    const r = await after()
    const lift = r.ups[0]
    const downs = r.log.filter((e) => e.type === 'pointerdown')
    const seq = downs.length === 2 && r.ups.length === 2 && lift.id === downs[1].id && r.up.id === downs[0].id && !r.log.some((e) => e.type === 'pointercancel')
    return { ...r, seq, ms: r.up.t - lift.t, tracked: r.up.cam.tx - lift.cam.tx, scale: lift.cam.s, downs: downs.length }
  }

  {
    const r = await pinchThenDrag(3, 30)
    await check('(준비) 두 손가락 -> 둘째만 뗌 -> 첫째만 남음(사건 순서), 확대됨', r.seq && r.scale > 1.2, { downs: r.downs, ups: r.ups.length, scaleAtLift: r.scale })
    await check('(준비) 남은 손가락 끌기가 탁자를 옮김, 뗀 때까지 150ms 안', r.tracked > 40 && r.ms < 150 && r.ms >= 20, { trackedPx: r.tracked, liftToUpMs: r.ms })
    await check('핀치 -> 한 손가락 뗌 -> 16ms 3번 -> 바로 뗌: 500ms 뒤 카메라 그대로(2px)', r.moved <= 2, { movedPx: r.moved, atUp: r.up.cam, later: r.later })
  }
  {
    const c = await prepare()
    let a = { x: c.x - 150, y: c.y, id: 0 }
    const x0 = a.x
    await send('touchStart', a)
    for (let i = 1; i <= 8; i++) {
      await sleep(16)
      a = { ...a, x: x0 + 30 * i }
      await send('touchMove', a)
    }
    await send('touchEnd')
    const r = await after()
    await check('(비교) 한 손가락 빠른 끌기 16ms 8번 x 30px = 뗀 뒤에도 움직임(관성)', r.moved > 20, { movedPxAfterUp: r.moved, atUp: r.up.cam.tx, later: r.later.tx })
  }
  {
    const r = await pinchThenDrag(16, 12)
    await check('(추가) 핀치 뒤 남은 손가락을 150ms 넘게 끌면 관성 있음', r.seq && r.ms > 150 && r.moved > 10, { liftToUpMs: r.ms, movedPxAfterUp: r.moved, trackedPx: r.tracked })
  }
  // Q6(두 손가락 끌기 관성) · Q7(확대 중 관성), 2026-12-04: 두 손가락을 움직이다 둘째 뗌 -> 30ms 뒤 첫째 뗌
  const twoFinger = async (stepA, stepB, cam) => {
    const c = await prepare(cam)
    let a = { x: c.x - 150, y: c.y, id: 0 }, b = { x: c.x - 50, y: c.y, id: 1 }
    await send('touchStart', a)
    await send('touchStart', a, b)
    for (let i = 1; i <= 6; i++) {
      await sleep(16)
      a = { ...a, x: a.x + stepA }
      b = { ...b, x: b.x + stepB }
      await send('touchMove', a, b)
    }
    await sleep(16)
    await send('touchEnd', b)
    await sleep(30)
    await send('touchEnd')
    return after()
  }
  {
    const r = await twoFinger(30, 30)
    await check('두 손가락 나란히 끌기 = 이동만(배율 그대로, Q8(판정 고정))', r.up.cam.s === r.log[0].cam.s, { scaleDown: r.log[0].cam.s, scaleUp: r.up.cam.s })
    await check('두 손가락으로 끌다(16ms 6번 x 30px) 같이 뗌 = 뗀 뒤에도 움직임(관성)', r.moved > 20, { movedPxAfterUp: r.moved, atUp: r.up.cam.tx, later: r.later.tx, tail: r.log.slice(-8).map((e) => `${e.type[7] ?? e.type}:${e.id}@${Math.round(e.t)}`) })
  }
  {
    const r = await twoFinger(-10, 40, '0,0,0.3') // 벌리기가 큼(가운데 점도 15px씩 감) = 확대·축소로 정해짐. 0.3 시작 = 4배가 상한 125%(ZM1)에 안 걸림
    await check('벌리며 시작(가운데 점도 움직임) = 확대됨', r.up.cam.s > r.log[0].cam.s * 1.5, { scaleDown: r.log[0].cam.s, scaleUp: r.up.cam.s })
    await check('벌리다 같이 뗌 = 500ms 뒤 카메라 그대로(2px, Q7(확대 중 관성))', r.moved <= 2, { movedPxAfterUp: r.moved, scale: r.up.cam.s, later: r.later })
  }
  {
    const r = await twoFinger(-10, 40, '0,0,1') // 100%에서 4배 = 상한에 닿음
    const top = Math.max(...r.log.map((e) => e.cam.s))
    await check('ZM1 핀치: 100%에서 손가락 거리를 4배로 벌려도 125%에서 멈춤(어느 순간에도 안 넘음)', near(r.up.cam.s, 1.25, 0.001) && near(r.later.s, 1.25, 0.001) && top <= 1.2501, { atUp: r.up.cam.s, later: r.later.s, max: top })
    await check('ZM1 핀치: 상한에 닿은 채 같이 뗌 = 500ms 뒤 카메라 그대로(2px)', r.moved <= 2, { movedPxAfterUp: r.moved, later: r.later })
  }
  await ctx.close()
}

// ---- G·H 도우미(이동 모드·배율 칸·푸터) ----
const SEG = '[data-zoom-seg]'
const AREA_D = { x: 300, y: 150 }
const camUi = (p = page) =>
  p.evaluate(() => {
    const back = document.querySelector('[data-cam-back]')
    return {
      pill: !!document.querySelector('[data-cam-pill]'),
      frame: !!document.querySelector('[data-cam-frame]'),
      panel: !!document.querySelector('[data-spot-panel]'), // 이동 모드 = 알약·테두리·위치 판, 간이(Alt 누른 채) = 판 없음
      armed: document.querySelector('[data-cam-area]')?.getAttribute('aria-pressed') ?? null,
      back: back ? !back.disabled : null,
    }
  })
async function camOn(p = page, touch = false) {
  if (!(await p.locator('[data-cam-pill]').count())) {
    const t = p.locator('[data-cam-toggle]')
    await (touch ? t.tap() : t.click())
  }
  await p.waitForSelector('[data-cam-pill]', { timeout: 5000 })
  await sleep(150)
  return settleCam(p)
}
// 보드가 고른 항목 = 항목 바로 아래 선택 고리의 테두리 색이 투명이 아님
const selectedItems = (p = page) =>
  p.evaluate(() =>
    [...document.querySelectorAll('[data-board-item]')]
      .filter((el) => [...el.children].some((c) => c.style.borderStyle === 'solid' && c.style.pointerEvents === 'none' && !c.hasAttribute('data-board-mark') && c.style.borderColor !== 'transparent'))
      .map((el) => el.getAttribute('data-board-item')),
  )
// PC 미니맵(작업Q) = 카메라가 움직일 때만 보이고 멈춘 뒤 1.2초면 숨음 -> 바탕에서 휠 한 칸 이동·한 칸 되돌림(카메라 제자리)으로 띄움. 안 뜨면 null(부르는 쪽이 실패로 셈)
const MAP = '[data-minimap]'
async function peekMap() {
  const p = await bgPoint()
  await page.mouse.move(p.x, p.y)
  await page.mouse.wheel(0, -NOTCH) // WP: 그냥 휠 = 이동, 반대 한 칸 = 정확히 제자리
  await sleep(60)
  await page.mouse.wheel(0, NOTCH)
  await sleep(60)
  return (await waitFor(async () => (await page.locator(MAP).count()) > 0, 500, 30)) ? box(page, MAP) : null
}
// 영역 사각형이 한 번이라도 그려졌는지
const watchArea =(p = page) =>
  p.evaluate(() => {
    window.__areaSeen = 0
    window.__areaObs?.disconnect()
    window.__areaObs = new MutationObserver(() => document.querySelector('[data-board-area]') && window.__areaSeen++)
    window.__areaObs.observe(document.body, { subtree: true, childList: true, attributes: true })
  })
const areaSeen = (p = page) => p.evaluate(() => window.__areaSeen)
const areaBox = (p = page) =>
  p.evaluate(() => {
    const r = document.querySelector('[data-board-area]')?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  })
// 카드 요소에서 기록: 보드 host capture(eatClick)가 먹은 click은 여기까지 안 옴(window capture는 먹기 전이라 먹힌 것도 셌음)
const clickLog = (p = page) =>
  p.evaluate(() => {
    window.__clicks = []
    for (const el of document.querySelectorAll('[data-board-item]')) {
      if (el.__clickOn) continue
      el.__clickOn = true
      for (const t of ['click', 'dblclick', 'mousedown'])
        el.addEventListener(t, () => window.__clicks.push({ type: t, item: el.getAttribute('data-board-item') }), true)
    }
  })
const inCardEvents = async (p = page) => (await p.evaluate(() => window.__clicks)).filter((e) => e.item !== null).map((e) => `${e.type}:${e.item}`)
const boardCards = async () => (await must('GET', `/boards/${S.hash}`)).cards.map((c) => ({ id: c.id, z: c.z })).sort((a, b) => a.id - b.id)
const focusInfo = (p = page) =>
  p.evaluate(() => {
    const a = document.activeElement
    return { tag: a?.tagName ?? null, item: a?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? null }
  })

// 두 번 누르기(누름-뗌-누름, 300ms 안) 후 끌기
async function dblDrag(from, d, { during } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.up()
  await sleep(60)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + (d.x * i) / 10, from.y + (d.y * i) / 10)
    await sleep(20)
  }
  if (during) await during()
  await page.mouse.up()
  await sleep(150)
  return settleCam(page)
}
// HP(2026-12-18, vault REF-hold-pick.md): 영역·고르기 사각형 = 0.5초 누른 뒤 메뉴 쪽이 아닌 방향으로 끌기(예전 "두 번 누르고 옆 끌기"). 두 번 누르고 끌기 = 어느 방향이든 확대만
// aimPoint: 0.5초 누른 채 메뉴가 뜬 뒤 가는 첫 20px 점. 메뉴가 옆에 뜨면 반대 옆으로, 위에 뜨면 d가 가는 옆으로(메뉴 쪽 = 위)
async function aimPoint(p, from, d) {
  const rows = await p.evaluate(() =>
    [...document.querySelectorAll('[data-row]')]
      .filter((e) => getComputedStyle(e).visibility !== 'hidden' && !e.closest('.out'))
      .map((e) => {
        const r = e.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }),
  )
  const side = rows.length && rows.every((r) => Math.abs(r.x - from.x) > 20) ? Math.sign(rows[0].x - from.x) : 0 // 옆 목록이면 그쪽(1 오른쪽·-1 왼쪽)
  const dir = side ? -side : d.x < 0 ? -1 : 1
  return { x: from.x + dir * 20, y: from.y }
}
// 0.5초 누르고 메뉴 쪽이 아닌 방향으로 20px, 이어서 from + d까지 끌기(마우스)
async function holdDrag(from, d, { during } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await sleep(520)
  const a = await aimPoint(page, from, d)
  for (let i = 1; i <= 3; i++) {
    await page.mouse.move(from.x + ((a.x - from.x) * i) / 3, from.y)
    await sleep(20)
  }
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(a.x + ((from.x + d.x - a.x) * i) / 10, a.y + ((from.y + d.y - a.y) * i) / 10)
    await sleep(20)
  }
  if (during) await during()
  await page.mouse.up()
  await sleep(150)
  return settleCam(page)
}
// 영역 맞춤 기대 배율(작업H, CameraTools fitArea): min(125%(ZM1), (화면 폭 - 24) / 영역 폭, (화면 높이 - 12) / 영역 높이), 최소 20%
const fitScale = (h, rw, rh) => Math.max(0.2, Math.min(1.25, h.width / (rw || 1), (h.height - 12) / (rh || 1))) // 12-18: 아래 12px만 뺀 칸에 가득
// 끌기 전 카메라(k0)에서 그린 a~b가 맞춘 뒤(k1) 화면 어디에 있나. 12-18: 아래 12px를 뺀 칸의 가운데(offY), 가로 가운데(offX)
function areaFit(k0, k1, h, a, b) {
  const world = (p) => ({ x: (p.x - h.x - k0.tx) / k0.s, y: (p.y - h.y - k0.ty) / k0.s })
  const client = (w) => ({ x: h.x + k1.tx + w.x * k1.s, y: h.y + k1.ty + w.y * k1.s })
  const wa = world(a), wb = world(b)
  const p = client(wa), q = client(wb)
  return {
    top: p.y - h.y,
    offX: (p.x + q.x) / 2 - (h.x + h.width / 2),
    offY: (p.y + q.y) / 2 - (h.y + (h.height - 12) / 2),
    sideL: p.x - h.x,
    sideR: h.x + h.width - q.x,
    bottom: h.y + h.height - q.y,
    inside: p.x >= h.x - 1 && p.y >= h.y - 1 && q.x <= h.x + h.width + 1 && q.y <= h.y + h.height + 1,
    scale: [k0.s, k1.s],
    wantScale: fitScale(h, Math.abs(wb.x - wa.x), Math.abs(wb.y - wa.y)),
    shownW: q.x - p.x,
    shownH: q.y - p.y,
  }
}
const fitOk = (f) => Math.abs(f.offY) <= 2 && Math.abs(f.offX) <= 2 && f.inside && near(f.scale[1], f.wantScale, f.wantScale * 0.01) && Math.abs(f.scale[1] - f.scale[0]) > 0.05
const backOk = (a, b) => near(a.tx, b.tx, 2) && near(a.ty, b.ty, 2) && near(a.s, b.s, 0.01)
// 그린 사각형 = 누른 곳 ~ 지금
const rectIs = (r, a, d) => !!r && near(r.x, Math.min(a.x, a.x + d.x), 2) && near(r.y, Math.min(a.y, a.y + d.y), 2) && near(r.w, Math.abs(d.x), 2) && near(r.h, Math.abs(d.y), 2)
async function pressBack(p = page) {
  await p.locator('[data-cam-back]').click()
  await sleep(150)
  return settleCam(p)
}
async function sub(name, fn) {
  try {
    await fn()
  } catch (e) {
    await check(`${name} 예외 없음`, false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' / '))
    await page.mouse.up().catch(() => {})
  }
}
const shot = (p, name) => p.screenshot({ path: `${OUT}/f6g-look-${name}.png` }).catch(() => {})

// ---- G. 이동 모드 ----
async function menuPick(label) {
  const bg = await bgPoint()
  await page.mouse.click(bg.x, bg.y, { button: 'right' })
  const row = page.locator('[data-row]').filter({ hasText: label })
  await row.waitFor({ state: 'visible', timeout: 5000 })
  await sleep(300)
  const labels = await page.locator('[data-row]').allTextContents()
  const c = at(await row.boundingBox())
  await page.mouse.move(c.x, c.y, { steps: 4 })
  await sleep(120)
  await page.mouse.down()
  await page.mouse.up()
  await sleep(300)
  return labels
}
async function gG() {
  await sub('G1', async () => {
    await goBoard()
    const before = await camUi()
    const labels = await menuPick('이동 모드')
    const on = await camUi()
    const hint = await page.locator('[data-cam-hint]').count()
    const hintText = hint ? await page.locator('[data-cam-hint]').innerText() : ''
    await shot(page, 'cam-on')
    await check('G1 바탕 오른쪽 클릭 메뉴 "이동 모드" = 파란 알약·화면 테두리·위치 판', !before.pill && !before.frame && !before.panel && on.pill && on.frame && on.panel, { labels, before, on })
    await check('(추가) G1 안내 글 = "이동 모드 · …", 메뉴에 "카메라 모드" 글자 없음', hintText.startsWith('이동 모드 ·') && !labels.some((l) => l.includes('카메라 모드')), { hintText, labels })
    await sleep(3200)
    const hintLater = await page.locator('[data-cam-hint]').count()
    await check('(추가) G1 안내 글 = 켜면 보이고 3초 뒤 사라짐', hint === 1 && hintLater === 0, { hint, hintLater })
    await page.locator('[data-cam-toggle]').click()
    await sleep(200)
    const off = await camUi()
    await page.locator('[data-cam-toggle]').click()
    await sleep(200)
    const again = await camUi()
    await check('G1 알약 [이동 모드 X]로 끄고 [이동] 단추로 다시 켜기(판도 같이)', !off.pill && !off.frame && !off.panel && again.pill && again.frame && again.panel && again.back === false && again.armed === 'false', { off, again })
    const labels2 = await menuPick('이동 모드 끝내기')
    const off2 = await camUi()
    await check('(추가) G1 켜진 동안 메뉴 = "이동 모드 끝내기" -> 꺼짐(판도)', !off2.pill && !off2.frame && !off2.panel, { labels: labels2, off2 })
  })

  await sub('G2', async () => {
    for (const cam of ['0,0,1', '0,0,0.6']) {
      await goBoard(page, cam)
      const k0 = await camOn()
      await clearSel(page, S.uid)
      const before = await termState(page, S.uid)
      const pos = await cardPos(S.term)
      const p = await termPoint()
      const under = await hit(page, p)
      let mid
      const k1 = await drag(page, p, { x: 100, y: 0 }, { during: async () => (mid = { cam: await camOf(page), ...(await termState(page, S.uid)) }) })
      const after = await termState(page, S.uid)
      const d = delta(k0, k1)
      await check(`G2 배율 ${k0.s}: 터미널 위 왼쪽 끌기 100px = 탁자 약 100px 이동`, under.xterm && near(d.dx, 100, 3) && near(d.dy, 0, 3) && near(d.ds, 0, 0.001), { ...d, during: delta(k0, mid.cam) })
      await check(`G2 배율 ${k0.s}: xterm 글자 선택 없음, 커서·내용·카드 자리 그대로`, !mid.hasSel && !after.hasSel && after.domSel === '' && fmt([before.lines, before.cx, before.cy]) === fmt([after.lines, after.cx, after.cy]) && fmt(pos) === fmt(await cardPos(S.term)), { hasSelDuring: mid.hasSel, hasSel: after.hasSel, domSel: after.domSel })
    }
    await goBoard()
    const k0 = await camOn()
    const pos = await cardPos(S.term)
    const head = at(await box(page, `${item(S.term)} [data-card-head]`), 0.3, 0.5)
    const k1 = await drag(page, head, { x: 80, y: 60 })
    const d = delta(k0, k1)
    await check('(추가) G2 터미널 머리 띠 끌기 = 탁자 이동, 카드는 안 옮겨짐', near(d.dx, 80, 3) && near(d.dy, 60, 3) && fmt(pos) === fmt(await cardPos(S.term)), { ...d, card: [pos, await cardPos(S.term)] })
  })

  await sub('G3', async () => {
    for (const dy of [NOTCH, -NOTCH]) {
      const off0 = await goBoard()
      const offB = await termState(page, S.uid)
      const offW = await wheel(page, await termPoint(), dy, false)
      await check(`G3 모드 끔: 고르지 않은 터미널 위 그냥 휠 ${dy} = 카메라 이동, 배율·터미널 그대로(WP)`, panned(off0, offW.cam, 0, -dy * PAN) && (await termState(page, S.uid)).vy === offB.vy, delta(off0, offW.cam))
      await goBoard(page, '0,0,0.8') // 뒤의 Ctrl+휠이 100%(DZ)에 안 걸리게
      const k0 = await camOn()
      const before = await termState(page, S.uid)
      const { cam: k1, ev } = await wheel(page, await termPoint(), dy, false)
      const after = await termState(page, S.uid)
      await check(`G3 모드 켬: 터미널 위 그냥 휠 ${dy} = 카메라 이동(${-dy * PAN}px), 배율 그대로, 터미널 스크롤 없음(WP)`, panned(k0, k1, 0, -dy * PAN) && after.vy === before.vy, { ...delta(k0, k1), viewportY: [before.vy, after.vy], event: ev[0] })
      const want = notchWant(dy)
      const c = await wheel(page, await termPoint(), dy, true)
      await check(`(WP) G3 모드 켬: 터미널 위 Ctrl+휠 ${dy} = 탁자 배율(기대 ${want.toFixed(4)}배), 터미널 스크롤 없음`, near(c.cam.s / k1.s, want, want * 0.01) && (await termState(page, S.uid)).vy === before.vy, { ratio: c.cam.s / k1.s })
    }
    await goBoard()
    const k0 = await camOn()
    const { cam: k1 } = await wheel(page, at(await box(page, `${item(S.dir)} [data-dir-cell]`)), NOTCH, false)
    await check('(추가) G3 모드 켬: 폴더 카드 항목 위 그냥 휠 = 카메라 이동(WP)', panned(k0, k1, 0, -NOTCH * PAN), delta(k0, k1))
  })

  await sub('G4', async () => {
    await goBoard()
    await page.mouse.click(...Object.values(await termPoint())) // 모드 끈 채 터미널을 골라 둠
    await sleep(900)
    const base = await selectedItems()
    await check('(대조) G4 모드 끔: 터미널을 누르면 그 카드가 골라짐', fmt(base) === fmt([String(S.term)]), { selected: base, term: S.term })
    await camOn()
    const sel0 = await selectedItems(), cards0 = await boardCards(), dir0 = await dirState()
    await clickLog()
    const cell = at(await box(page, `${item(S.dir)} [data-dir-cell]`))
    const under = await hit(page, cell)
    await page.mouse.click(cell.x, cell.y)
    await sleep(900)
    const sel1 = await selectedItems(), cards1 = await boardCards(), dir1 = await dirState(), events = await inCardEvents()
    await check('G4 폴더 카드 항목 클릭 = 카드 수 그대로(새 카드 안 열림)', under.cell && cards1.length === cards0.length, { cards: [cards0.length, cards1.length] })
    await check('G4 폴더 카드 항목 클릭 = 고른 카드 바뀌지 않음', fmt(sel1) === fmt(sel0), { selected: [sel0, sel1], term: S.term, dir: S.dir })
    await check('(추가) G4 같은 클릭: 카드 겹침 순서(z) 그대로', fmt(cards1) === fmt(cards0), { before: cards0, after: cards1 })
    await check('(추가) G4 같은 클릭: 항목 포커스·체크 없음, 카드 안 요소가 click·mousedown을 안 받음', dir1.focused === 0 && dir1.checked === 0 && fmt(dir1.names) === fmt(dir0.names) && events.length === 0, { focused: dir1.focused, checked: dir1.checked, events })
    await sleep(400)
    await page.mouse.dblclick(cell.x, cell.y)
    await sleep(1200)
    const dir2 = await dirState(), cards2 = await boardCards()
    await check('(추가) G4 항목 두 번 클릭 = 폴더 안 들어감·카드 수 그대로', fmt(dir2.names) === fmt(dir0.names) && cards2.length === cards0.length, { names: [dir0.names, dir2.names], cards: cards2.length, events: await inCardEvents() })
    // 끌기만 해도 고름·앞으로 가져오기가 일어나는지: 반대쪽 카드를 골라 둔 뒤
    for (const [name, other, spot] of [
      ['폴더', () => termPoint(), async () => at(await box(page, `${item(S.dir)} [data-dir-cell]`))],
      ['터미널', async () => at(await box(page, `${item(S.dir)} [data-dir-cell]`)), () => termPoint()],
    ]) {
      await goBoard()
      await page.mouse.click(...Object.values(await other()))
      await sleep(900)
      await camOn()
      const s0 = await selectedItems(), c0 = await boardCards()
      await drag(page, await spot(), { x: 60, y: 40 })
      await sleep(900)
      const s1 = await selectedItems(), c1 = await boardCards()
      await check(`(추가) G4 ${name} 카드 위에서 끌기만 = 고른 카드·겹침 순서 그대로`, fmt(s0) === fmt(s1) && fmt(c0) === fmt(c1), { selected: [s0, s1], z: [c0.map((c) => c.z), c1.map((c) => c.z)] })
    }
  })

  await sub('G5', async () => {
    for (const [name, spot] of [['바탕', () => bgPoint()], ['터미널 위', () => termPoint()]]) {
      await goBoard()
      const k0 = await camOn()
      const h = await box(page, '[data-board-host]')
      const a = await spot(), b = { x: a.x + AREA_D.x, y: a.y + AREA_D.y }
      const before = await camUi()
      await watchArea()
      let during
      const k1 = await holdDrag(a, AREA_D, {
        during: async () => {
          during = { box: await areaBox(), cam: await camOf(page) }
          await shot(page, 'area')
        },
      })
      const f = areaFit(k0, k1, h, a, b)
      const ui = await camUi(), left = await areaBox()
      await check(`G5 ${name}: 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끄는 동안 점선 영역 보임(카메라 그대로), 떼면 사라짐`, rectIs(during.box, a, AREA_D) && sameCam(k0, during.cam) && !left, { during: during.box, from: a, after: left })
      await check(`G5 ${name}: 뗀 뒤 영역 세로 가운데(아래 12px 뺀 칸, 2px)·가로 가운데(2px)·배율 = 맞춤 식(1%)·[이전] 활성`, fitOk(f) && before.back === false && ui.back === true && ui.pill, { ...f, back: [before.back, ui.back] })
      const k2 = await pressBack()
      await check(`G5 ${name}: [이전] = 끌기 전 카메라로(2px, 배율 0.01)`, backOk(k2, k0) && (await camUi()).back === false, { k0, k2 })
    }
    await goBoard()
    const k0 = await camOn()
    const k1 = await holdDrag(await bgPoint(), AREA_D)
    const k2 = await holdDrag({ x: 500, y: 300 }, { x: -200, y: -120 }) // 왼쪽 위 방향으로도
    const b1 = await pressBack()
    const mid = await camUi()
    const b2 = await pressBack()
    const end = await camUi()
    await check('(추가) G5 영역 맞춤 두 번(둘째 = 왼쪽 위 방향) -> [이전] 두 번에 차례로 되돌아감', !backOk(k2, k1) && backOk(b1, k1) && mid.back === true && backOk(b2, k0) && end.back === false, { k0, k1, k2, b1, b2 })
    await holdDrag(await bgPoint(), AREA_D)
    const had = (await camUi()).back
    await page.locator('[data-cam-toggle]').click()
    await sleep(200)
    await camOn()
    await check('(추가) G5 모드를 끄면 [이전] 기록 버림', had === true && (await camUi()).back === false, { had, after: await camUi() })
    await goBoard()
    const s0 = await camOn()
    await watchArea()
    const s1 = await holdDrag(await bgPoint(), { x: 14, y: 9 }) // 방향 판정(20px) 뒤 14 x 9px 자리로 되돌림 · 가로·세로는 16px 미만
    const small = await areaSeen()
    await check('(추가) G5 아주 작은 영역(14 x 9px, 16px 미만) = 그려져도 취소(카메라 그대로, 기록 없음)', small > 0 && sameCam(s0, s1) && (await camUi()).back === false && !(await areaBox()), { s0, s1, areaSeen: small })
  })

  await sub('G6', async () => {
    // HP E3(12-18): 두 번 누르고 끌기 = 방향과 상관없이 확대·축소만(옛 "세로에서 35° 밖 = 영역"이 없어짐). 가로로만 끌면 배율 그대로
    for (const [name, d] of [
      ['아래로 50px', { x: 0, y: 50 }],
      ['위로 50px', { x: 0, y: -50 }],
      ['(추가) 세로에서 10° 기움', { x: 9, y: 50 }],
      ['(바뀜) 세로에서 48° 기움(옛 영역 자리)', { x: 45, y: 40 }],
      ['(바뀜) 가로로만 100px(옛 영역 자리)', { x: 100, y: 0 }],
    ]) {
      await goBoard(page, '0,0,0.6') // 0.6 시작 = 50px 끌기(1.65배)가 상한 125%(ZM1)에 안 걸림
      const k0 = await camOn()
      await watchArea()
      const a = await termPoint()
      const k1 = await dblDrag(a, d)
      const seen = await areaSeen(), ui = await camUi()
      const want = Math.exp(d.y * 0.01 * SENS)
      await check(`G6 두 번 누르고 ${name} 끌기 = 배율 바뀜(기대 ${want.toFixed(3)}배), 영역 한 번도 안 보임`, near(k1.s / k0.s, want, want * 0.03 + 0.003) && seen === 0 && ui.back === false, { s: [k0.s, k1.s], ratio: k1.s / k0.s, areaSeen: seen, back: ui.back })
    }
    await goBoard()
    await camOn()
    const kz = await dblDrag(await termPoint(), { x: 0, y: 220 }) // log 0.01 x SENS x 220px - DZ_LOG > ln 1.25
    await check('ZM1 두 번 누르고 아래로 220px 끌기(100%에서) = 125%에서 멈춤', near(kz.s, 1.25, 0.001), { s: kz.s })
  })

  await sub('G7', async () => {
    await goBoard()
    const k0 = await camOn()
    const h = await box(page, '[data-board-host]')
    await page.locator('[data-cam-area]').click()
    await sleep(100)
    const armed = await camUi()
    await check('G7 [영역] 누름 = aria-pressed true', armed.armed === 'true', armed)
    const a = await termPoint(), b = { x: a.x + AREA_D.x, y: a.y + AREA_D.y }
    let during
    const k1 = await drag(page, a, AREA_D, { during: async () => (during = await areaBox()) })
    const f = areaFit(k0, k1, h, a, b), ui = await camUi()
    await check('G7 한 번 끌기 = 영역 그리기 + 맞춤', rectIs(during, a, AREA_D) && fitOk(f) && ui.back === true, { during, ...f, back: ui.back })
    await check('G7 그 뒤 aria-pressed false', ui.armed === 'false', ui)
    const k2 = await drag(page, await bgPoint(), { x: 100, y: -50 })
    const d = delta(k1, k2)
    await check('(추가) G7 다음 한 번 끌기 = 다시 화면 이동', near(d.dx, 100, 3) && near(d.dy, -50, 3), d)
    await page.locator('[data-cam-area]').click()
    await page.locator('[data-cam-area]').click()
    await sleep(100)
    await check('(추가) G7 [영역] 두 번 = 꺼짐', (await camUi()).armed === 'false', await camUi())
  })

  await sub('G8', async () => {
    await goBoard()
    await camOn()
    await page.evaluate(() => document.activeElement?.blur())
    const focus0 = await focusInfo()
    await page.keyboard.press('Escape')
    await sleep(300)
    const off = await camUi()
    await check('G8 Esc(포커스 body) = 모드 꺼짐', focus0.tag === 'BODY' && !off.pill && !off.frame, { focus: focus0, ui: off })

    // 알약 단추로 켠 직후 = 포커스 body(작업K: 모드에 들어가면 포커스를 풂)에서 Esc
    await goBoard()
    await camOn()
    const focusBtn = await focusInfo()
    await page.keyboard.press('Escape')
    await sleep(300)
    await check('(추가) G8 단추로 켠 직후(포커스 body) Esc = 꺼짐', focusBtn.tag === 'BODY' && !(await camUi()).pill, { focus: focusBtn })

    // 터미널에 포커스를 둔 채 켬 = 포커스 풀림. 이동 모드는 카드 안 클릭을 가져가므로 켜진 동안 터미널을 눌러도 포커스가 안 생기고 글자도 터미널에 안 들어감
    await goBoard()
    await pickTerm()
    const focusPre = await focusInfo(), selPre = await selectedItems()
    await camOn()
    const focus1 = await focusInfo(), sel1 = await selectedItems()
    await drag(page, await bgPoint(), { x: 40, y: 0 })
    await page.mouse.click(...Object.values(await termPoint()))
    await sleep(300)
    const focus2 = await focusInfo()
    await page.keyboard.type('qzcamq')
    await sleep(600)
    const leaked = (await termState(page, S.uid)).lines.some((l) => l.includes('qzcamq'))
    await check('G8 터미널에 포커스를 두고 이동 모드를 켜면 포커스가 풀림(body)·고른 카드도', isTerm(focusPre) && onlyTerm(selPre) && isBody(focus1) && !sel1.length && (await camUi()).pill, { before: focusPre, after: focus1, selected: [selPre, sel1] })
    await check('(추가) G8 켜진 동안 끌기·터미널 클릭해도 포커스 안 생김(카드 안 클릭은 이동 모드가 가져감), 글자도 터미널에 안 들어감', isBody(focus2) && !leaked, { focus: [focus1, focus2], leaked })
    await page.keyboard.press('Escape')
    await sleep(500)
    const ui = await camUi(), focus3 = await focusInfo(), sel3 = await selectedItems()
    await check('G8 포커스가 풀려 있으므로 Esc로 꺼짐 + 포커스 body·고른 카드 없음(MF1(모드 포커스): PC는 안 되돌림)', !ui.pill && !ui.frame && isBody(focus3) && !sel3.length, { focus: focus3, selected: sel3, ui })
    await page.keyboard.type('qzoffq')
    await sleep(600)
    const typedOff = (await termState(page, S.uid)).lines.some((l) => l.includes('qzoffq'))
    await check('(추가) G8 꺼진 뒤 친 글자는 터미널에 안 들어감', !typedOff, { typedOff })

    // 모드 안에서 터미널에 직접 포커스(프로그램) = 위치 판이 닫힘 = 이동 모드 끝(한글 조합은 keydown 없이 들어가 막을 수 없음)
    await goBoard()
    await camOn()
    await focusTerm()
    await sleep(500)
    const focus4 = await focusInfo()
    const ui4 = await camUi()
    await check('G8 모드 안에서 터미널에 포커스를 주면 이동 모드 끝(알약·테두리·판 없음) + 포커스는 터미널 그대로', isTerm(focus4) && !ui4.pill && !ui4.frame && !ui4.panel, { focus: focus4, ui: ui4 })

    // 터미널에 입력하던 중 모드를 켬: 알약 단추·바탕 메뉴 둘 다 포커스 body (작업K, 위 info 2줄이던 것)
    for (const [how, enter] of [['알약 [이동] 단추', () => page.locator('[data-cam-toggle]').click()], ['바탕 메뉴', () => menuPick('이동 모드')]]) {
      await goBoard()
      await focusTerm()
      await enter()
      await sleep(300)
      const f = await focusInfo()
      await check(`G8 터미널 포커스 상태에서 ${how}로 켬 -> 포커스 body`, isBody(f) && (await camUi()).pill, { focus: f })
    }
  })

  await sub('G9', async () => {
    const ctx = await browser.newContext({ viewport: VIEW, hasTouch: true, storageState: await context.storageState() })
    try {
      const tp = await ctx.newPage()
      tp.setDefaultTimeout(15000)
      tp.on('pageerror', (e) => errors.push('pageerror(touch): ' + e.message))
      const cdp = await ctx.newCDPSession(tp)
      const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      const swipe = async (from, d, { double = false, hold = false, during } = {}) => {
        if (double) {
          await send('touchStart', { ...from, id: 0 })
          await sleep(30)
          await send('touchEnd')
          await sleep(80)
        }
        await send('touchStart', { ...from, id: 0 })
        let o = from
        if (hold) {
          // HP: 0.5초 누른 뒤 메뉴 쪽이 아닌 방향으로 20px(방향 판정) -> 거기서부터 끌기
          await sleep(520)
          o = await aimPoint(tp, from, d)
          for (let i = 1; i <= 3; i++) {
            await sleep(16)
            await send('touchMove', { x: from.x + ((o.x - from.x) * i) / 3, y: from.y, id: 0 })
          }
        }
        for (let i = 1; i <= 10; i++) {
          await sleep(16)
          await send('touchMove', { x: o.x + ((from.x + d.x - o.x) * i) / 10, y: o.y + ((from.y + d.y - o.y) * i) / 10, id: 0 })
        }
        if (during) {
          await sleep(60) // 마지막 touchMove가 그려진 뒤 읽음(바로 읽으면 한 걸음 앞 크기)
          await during()
        }
        await sleep(200) // 멈춘 뒤 뗌 = 관성 없음
        await send('touchEnd')
        await sleep(150)
        return settleCam(tp)
      }
      const start = async (cam) => {
        await goBoard(tp, cam)
        return camOn(tp, true)
      }

      await tp.addInitScript(() => {
        window.__cancel = 0
        window.addEventListener('pointercancel', () => window.__cancel++, true)
      })
      const cancels = () => tp.evaluate(() => window.__cancel)
      const spots = {
        바탕: () => bgPoint(tp),
        터미널: () => termPoint(tp),
        '폴더 카드': async () => at(await box(tp, `${item(S.dir)} [data-dir-cell]`)),
      }
      // 한 손가락 끌기: 터미널(지시 항목), 바탕·폴더 카드·터미널 세로(추가)
      for (const [label, where, d] of [
        ['G9 터치: 터미널 위', '터미널', { x: 100, y: 60 }],
        ['(추가) G9 터치: 바탕', '바탕', { x: 100, y: 60 }],
        ['(추가) G9 터치: 폴더 카드 위', '폴더 카드', { x: 100, y: 60 }],
        ['(추가) G9 터치: 터미널 위 세로', '터미널', { x: 0, y: 120 }],
      ]) {
        await sub(label, async () => {
          const k0 = await start()
          await clearSel(tp, S.uid)
          const before = await termState(tp, S.uid)
          const k1 = await swipe(await spots[where](), d)
          const moved = delta(k0, k1), t = await termState(tp, S.uid)
          await check(`${label} 한 손가락 끌기(${d.x},${d.y}) = 탁자 이동, 터미널 선택·스크롤 없음`, near(moved.dx, d.x, 3) && near(moved.dy, d.y, 3) && near(moved.ds, 0, 0.001) && !t.hasSel && t.domSel === '' && t.vy === before.vy, { ...moved, pointercancel: await cancels(), viewportY: [before.vy, t.vy], hasSel: t.hasSel })
        })
      }
      // 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기(HP, 예전 두 번 탭 후 옆 끌기): 터미널(지시 항목), 바탕(추가)
      for (const [label, where] of [
        ['G9 터치: 터미널 위', '터미널'],
        ['(추가) G9 터치: 바탕', '바탕'],
      ]) {
        await sub(label, async () => {
          const k0 = await start()
          const h = await box(tp, '[data-board-host]')
          const p = await spots[where]()
          await watchArea(tp)
          let during
          const k1 = await swipe(p, AREA_D, { hold: true, during: async () => (during = await areaBox(tp)) })
          const f = areaFit(k0, k1, h, p, { x: p.x + AREA_D.x, y: p.y + AREA_D.y }), ui = await camUi(tp)
          await check(`${label} 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기 = 영역 맞춤(세로·가로 가운데·배율 맞춤 식)·[이전] 활성`, rectIs(during, p, AREA_D) && fitOk(f) && ui.back === true && !(await areaBox(tp)), { during, ...f, back: ui.back, pointercancel: await cancels() })
          if (!ui.back) return
          await tp.locator('[data-cam-back]').tap()
          await sleep(150)
          const k2 = await settleCam(tp)
          await check(`${label} [이전] 탭 = 끌기 전 카메라로`, backOk(k2, k0), { k0, k2 })
        })
      }

      let k0 = await start('0,0,0.6') // 아래 50px(1.65배)가 상한 125%(ZM1)에 안 걸리게
      await watchArea(tp)
      const k1 = await swipe(await termPoint(tp), { x: 0, y: 50 }, { double: true })
      const seen = await areaSeen(tp)
      await check('(추가) G9 터치: 두 번 탭 후 아래로 끌기 = 확대, 영역 안 보임', near(k1.s / k0.s, Math.exp(0.5), 0.06) && seen === 0, { ratio: k1.s / k0.s, areaSeen: seen })

      await start()
      const sel0 = await selectedItems(tp), cards0 = await boardCards(), dir0 = fmt(await tp.locator(`${item(S.dir)} [data-dir-cell][data-focused]`).count())
      await clickLog(tp)
      const cell = at(await box(tp, `${item(S.dir)} [data-dir-cell]`))
      await send('touchStart', { ...cell, id: 0 })
      await sleep(40)
      await send('touchEnd')
      await sleep(900)
      const sel1 = await selectedItems(tp), cards1 = await boardCards()
      await check('(추가) G9 터치: 폴더 항목 탭 = 고른 카드·카드 수·겹침 순서 그대로', fmt(sel0) === fmt(sel1) && fmt(cards0) === fmt(cards1), { selected: [sel0, sel1], cards: [cards0, cards1], focusedCells: [dir0, await tp.locator(`${item(S.dir)} [data-dir-cell][data-focused]`).count()], events: await inCardEvents(tp) })

      await start()
      const p = await termPoint(tp)
      await send('touchStart', { ...p, id: 0 })
      await sleep(900)
      const rows = await tp.locator('[data-row]').allTextContents()
      await send('touchCancel')
      await check('(추가) G9 터치: 터미널 위 길게 누르기 = 탁자 메뉴("이동 모드 끝내기")', rows.some((r) => r.includes('이동 모드 끝내기')), { rows })

      // 카드 안 단추 탭도 아무 일 없어야 함(새 카드가 생기면 지워 뒤 항목에 남기지 않음)
      await sub('(추가) G9 터치 단추', async () => {
        await start()
        const c0 = await boardCards()
        await clickLog(tp)
        const chip = at(await tp.locator(`${item(S.dir)} [data-dir-cell]`).first().getByText('새 카드').boundingBox())
        await send('touchStart', { ...chip, id: 0 })
        await sleep(40)
        await send('touchEnd')
        await sleep(1500)
        const added = (await boardCards()).filter((c) => !c0.some((o) => o.id === c.id))
        const events = await inCardEvents(tp)
        for (const c of added) await api('DELETE', `/cards/${c.id}?all=1`)
        await check('(추가) G9 터치: 폴더 항목의 "새 카드" 단추 탭 = 카드 안 열림, 카드가 click을 안 받음', added.length === 0 && events.length === 0, { added: added.map((c) => c.id), events })
      })
    } finally {
      await ctx.close()
    }
  })

  await gAlt()
}

// ---- GA. Alt 누르는 동안 간이 이동 모드 / GB. 손질(포커스·click 먹기·360px) ----
// Alt만 0.2초 안에 눌렀다 뗀 탭이 0.35초 안에 두 번이면 이동 모드가 전환됨(CM2a) -> 그럴 뜻이 아닌 Alt 누름 사이는 0.5초 이상 띄움
const MODS = ['Alt', 'Control', 'Shift', 'Meta']
const releaseMods = async (p = page) => {
  for (const k of MODS) await p.keyboard.up(k).catch(() => {})
}
// 누른 보조 키가 다음 항목에 남지 않게
const subAlt = (name, fn) =>
  sub(name, async () => {
    try {
      await fn()
    } finally {
      await releaseMods()
    }
  })
// 화면 표시 + 보드의 카메라 규칙 표시(host data-board-cam)
const altUi = async (p = page) => ({
  ...(await camUi(p)),
  ...(await p.evaluate(() => ({
    host: !!document.querySelector('[data-board-host]')?.hasAttribute('data-board-cam'),
    altFrame: !!document.querySelector('[data-cam-frame][data-cam-alt]'),
    hint: !!document.querySelector('[data-cam-hint]'),
    gauge: document.querySelector('[data-hold-gauge]')?.getAttribute('data-hold-to') ?? null, // 작업E(12-06): Alt를 0.2초 넘게 누르면 알약 대신 게이지(to = 갈 모드)
  }))),
})
const altOff = (u) => !u.pill && !u.frame && !u.panel && !u.host && !u.gauge
// 알약·안내가 한 번이라도 나타났는지 + Alt 누름·뗌 시각(쪽 안 시계)
const watchAltUi = (p = page) =>
  p.evaluate(() => {
    window.__altUi = { pill: 0, hint: 0, gauge: 0, shownAt: null, downAt: null, upAt: null }
    window.__altObs?.disconnect()
    window.__altObs = new MutationObserver(() => {
      const u = window.__altUi
      if (document.querySelector('[data-cam-pill]')) {
        u.pill++
        u.shownAt ??= performance.now()
      }
      if (document.querySelector('[data-cam-hint]')) u.hint++
      if (document.querySelector('[data-hold-gauge]')) u.gauge++
    })
    window.__altObs.observe(document.body, { subtree: true, childList: true, attributes: true })
    if (window.__altKeys) return
    window.__altKeys = true
    window.addEventListener('keydown', (e) => e.key === 'Alt' && !e.repeat && (window.__altUi.downAt = performance.now()), true)
    window.addEventListener('keyup', (e) => e.key === 'Alt' && (window.__altUi.upAt = performance.now()), true)
  })
const altSeen = (p = page) =>
  p.evaluate(() => {
    const u = window.__altUi
    return { pill: u.pill, hint: u.hint, gauge: u.gauge, showAfterMs: u.shownAt && u.downAt ? Math.round(u.shownAt - u.downAt) : null, heldMs: u.upAt && u.downAt ? Math.round(u.upAt - u.downAt) : null }
  })
const focusTerm = async (p = page) => {
  await p.evaluate((u) => window.__term.handleOf(u).term.focus(), S.uid)
  await sleep(200)
}
const dirBody = async (p = page) => at(await box(p, item(S.dir)), 0.5, 0.88)
// TF(탭 포커스): 안 고른 카드의 몸통 끌기 = 화면 이동 -> 터미널 글자 선택을 보는 시험은 머리 띠를 눌러 먼저 고름
const tapTerm = async (p = page) => {
  const q = at(await box(p, `${item(S.term)} [data-card-head]`), 0.3, 0.5)
  await p.mouse.click(q.x, q.y)
  await sleep(700)
}
// 고른 카드 = 폴더(빈 몸통 클릭)로 두고 시작
async function pickDir() {
  await page.mouse.click(...Object.values(await dirBody()))
  await sleep(900)
  return selectedItems()
}
async function altTap(ms) {
  await page.keyboard.down('Alt')
  await sleep(ms)
  await page.keyboard.up('Alt')
  await sleep(200)
}

async function gAlt() {
  await subAlt('GA1', async () => {
    await goBoard()
    const sel0 = await pickDir()
    const cards0 = await boardCards()
    const k0 = await settleCam(page)
    await clearSel(page, S.uid)
    const before = await termState(page, S.uid)
    const p = await termPoint()
    const under = await hit(page, p)
    let mid
    const k1 = await drag(page, p, { x: 100, y: 0 }, { alt: true, during: async () => (mid = { ui: await altUi(), cam: await camOf(page), ...(await termState(page, S.uid)) }) })
    await sleep(900)
    const after = await termState(page, S.uid), sel1 = await selectedItems(), cards1 = await boardCards(), d = delta(k0, k1)
    await check('GA1 Alt 누르는 동안 터미널 위 왼쪽 끌기 100px = 탁자 약 100px 이동', under.xterm && near(d.dx, 100, 3) && near(d.dy, 0, 3) && near(d.ds, 0, 0.001) && mid.ui.host, { ...d, during: delta(k0, mid.cam), hostCam: mid.ui.host })
    await check('GA1 Alt+끌기: 글자 선택 없음·커서·내용 그대로', !mid.hasSel && !after.hasSel && after.domSel === '' && fmt([before.lines, before.cx, before.cy]) === fmt([after.lines, after.cx, after.cy]), { hasSelDuring: mid.hasSel, hasSel: after.hasSel, domSel: after.domSel })
    await check('GA1 Alt+끌기: 고른 카드 그대로(폴더), 겹침 순서(z) 그대로', fmt(sel0) === fmt([String(S.dir)]) && fmt(sel1) === fmt(sel0) && fmt(cards1) === fmt(cards0), { selected: [sel0, sel1], dir: S.dir, term: S.term, zSame: fmt(cards1) === fmt(cards0) })
    // 대조: Alt를 뗀 뒤 같은 끌기 = 카메라 규칙 아님
    await clearSel(page, S.uid)
    const off = await altUi()
    await tapTerm() // TF: 평소 끌기의 글자 선택은 고른 카드에서
    const k1b = await settleCam(page)
    const k2 = await drag(page, await termPoint(), { x: 100, y: 0 })
    await sleep(900)
    const plain = await termState(page, S.uid), sel2 = await selectedItems()
    await check('GA1 Alt를 뗀 뒤 같은 끌기 = 간이 이동 모드 아님(탁자 그대로·글자 선택·터미널 카드 고름)', altOff(off) && sameCam(k1b, k2) && plain.hasSel && fmt(sel2) === fmt([String(S.term)]), { ui: off, moved: delta(k1b, k2), sel: plain.sel, selected: sel2 })

    await goBoard()
    const m0 = await settleCam(page)
    await clearSel(page, S.uid)
    const q = await termPoint()
    await page.mouse.move(q.x, q.y)
    await page.keyboard.down('Alt')
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      if (i === 6) await page.keyboard.up('Alt')
      await page.mouse.move(q.x + 10 * i, q.y)
      await sleep(20)
    }
    await sleep(160)
    await page.mouse.up()
    await sleep(150)
    const m1 = await settleCam(page), t = await termState(page, S.uid), md = delta(m0, m1)
    await check('(추가) GA1 끌기 도중 Alt를 떼도 그 끌기는 끝까지 이동, 선택 없음', near(md.dx, 100, 3) && near(md.dy, 0, 3) && !t.hasSel && altOff(await altUi()), { ...md, hasSel: t.hasSel })

    // 대조: 위 G4·G9의 "카드가 click을 안 받음" 기록이 평소 클릭은 잡는지
    await goBoard()
    await pickDir() // TF: 안 고른 카드의 첫 마우스 누름은 mousedown이 없음 -> 고른 카드에서 대조
    await clickLog()
    await page.mouse.click(...Object.values(await dirBody()))
    await sleep(300)
    const seen = await inCardEvents()
    await check('(대조) 카드 요소 기록: 평소 클릭은 click·mousedown이 잡힘', seen.includes(`click:${S.dir}`) && seen.includes(`mousedown:${S.dir}`), { events: seen })
  })

  await subAlt('GA2', async () => {
    let check0
    await goBoard()
    await watchAltUi()
    await page.keyboard.down('Alt')
    await sleep(40)
    const during = await altUi()
    await page.keyboard.up('Alt')
    await sleep(500)
    const short = await altSeen(), after = await altUi()
    await check('GA2 0.1초 안에 뗌 = 알약·게이지 한 번도 안 보임', short.pill === 0 && short.gauge === 0 && short.heldMs !== null && short.heldMs <= 100 && altOff(after) && !after.hint, { ...short, ui: after })
    await check('(추가) GA2 누른 직후(0.2초 전) = 보드는 카메라 규칙, 표시는 없음', during.host && !during.pill && !during.frame, during)
    await watchAltUi()
    await page.keyboard.down('Alt')
    await sleep(300)
    const shown = await altUi()
    await shot(page, 'alt-on')
    await page.keyboard.up('Alt')
    await sleep(150)
    const off = await altUi(), long = await altSeen()
    // 작업E(12-06): 예전 "0.2초 뒤 파란 일시 알약"이 게이지로 바뀜. 알약은 누른 채 마우스를 쓸 때만(아래)
    await check('GA2 0.3초 누름 = 게이지(data-hold-gauge, 갈 모드 cam), 알약·파란 테두리·안내 없음', shown.gauge === 'cam' && !shown.pill && !shown.frame && !shown.hint && long.hint === 0, { ui: shown, heldMs: long.heldMs, hintSeen: long.hint })
    await check('GA2 0.8초 전에 떼면 게이지·모드 없음(취소)', altOff(off), off)
    await sleep(900)
    check0 = await altUi()
    await check('(추가) GA2 뗀 뒤 0.9초가 지나도 이동 모드 안 켜짐(타이머 없음)', altOff(check0), check0)
    await page.keyboard.down('Alt')
    await sleep(950)
    const fired = await altUi()
    await page.keyboard.up('Alt')
    await sleep(250)
    const kept = await altUi()
    await check('(추가) GA2 0.95초 누름 = 이동 모드 켜짐(알약·파란 테두리·위치 판, 일시 모드 아님), 떼도 그대로', fired.pill && fired.frame && fired.panel && !fired.altFrame && !fired.gauge && kept.pill && kept.frame && kept.panel, { fired, kept })
    await page.locator('[data-cam-pill] [data-cam-toggle]').click()
    await sleep(200)
    // 누른 채 마우스 = 간이 이동 모드(알약 + data-cam-alt 테두리, 판·안내 없음), 떼면 끝
    await watchAltUi()
    const bgp = await bgPoint()
    await page.mouse.move(bgp.x, bgp.y)
    await page.keyboard.down('Alt')
    await sleep(60)
    await page.mouse.down()
    await sleep(200)
    const temp = await altUi(), tseen = await altSeen()
    await page.mouse.up()
    await page.keyboard.up('Alt')
    await sleep(250)
    const tOff = await altUi()
    await check('GA2 Alt를 누른 채 마우스 = 게이지 없이 알약 + [data-cam-frame][data-cam-alt], 위치 판·안내 없음', temp.pill && temp.altFrame && !temp.panel && !temp.hint && !temp.gauge && tseen.gauge === 0, { ui: temp, seen: tseen })
    await check('GA2 그때 Alt를 떼면 알약·테두리 둘 다 없음(일시 모드는 끝)', altOff(tOff), tOff)
  })

  await subAlt('GA3', async () => {
    for (const [name, spot] of [['바탕', () => bgPoint()], ['터미널 위', () => termPoint()]]) {
      await goBoard()
      const k0 = await settleCam(page)
      const h = await box(page, '[data-board-host]')
      const a = await spot(), b = { x: a.x + AREA_D.x, y: a.y + AREA_D.y }
      await page.keyboard.down('Alt')
      await watchArea()
      let during
      const k1 = await holdDrag(a, AREA_D, { during: async () => (during = await areaBox()) })
      const held = await altUi()
      const f = areaFit(k0, k1, h, a, b)
      await page.keyboard.up('Alt')
      await sleep(300)
      const off = await altUi(), k2 = await settleCam(page)
      await check(`GA3 ${name}: Alt 누른 채 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기 = 영역 맞춤(배율 바뀜)·[이전] 활성`, rectIs(during, a, AREA_D) && fitOk(f) && held.pill && held.back === true, { during, ...f, back: held.back })
      // 켜기 단추는 setCamMode가 기록을 늘 비우므로, 기록이 "뗄 때" 버려졌는지는 Alt를 다시 눌러 읽음
      // 작업E(12-06): Alt만으로는 알약이 안 뜨므로 누른 채 마우스를 댐(일시 모드)
      await page.mouse.move(a.x, a.y)
      await page.keyboard.down('Alt')
      await sleep(60)
      await page.mouse.down()
      await sleep(250)
      const again = await altUi()
      await page.mouse.up()
      await page.keyboard.up('Alt')
      await sleep(150)
      await check(`GA3 ${name}: Alt 뗀 뒤 다시 Alt+마우스 = [이전] disabled(기록 버림)`, altOff(off) && again.pill && again.back === false && sameCam(k1, k2), { off, back: again.back, camKept: sameCam(k1, k2) })
      await camOn()
      await check(`GA3 ${name}: 단추로 다시 이동 모드 켬 = [data-cam-back] disabled`, (await camUi()).back === false, await camUi())
    }
  })

  await subAlt('GA4', async () => {
    // (1) 0.2초 전에 b
    await goBoard()
    const sel0 = await pickDir()
    await focusTerm()
    const focus0 = await focusInfo()
    await page.keyboard.press('Control+c')
    await sleep(300)
    await page.keyboard.type(' echo alpha bravo')
    await sleep(500)
    const cx0 = (await termState(page, S.uid)).cx
    await watchAltUi()
    await page.keyboard.down('Alt')
    await page.keyboard.press('b')
    await sleep(400)
    const seen = await altSeen(), ui = await altUi()
    await check('GA4 Alt+b(바로) = 취소: 알약 한 번도 안 보임·카메라 규칙 꺼짐', seen.pill === 0 && altOff(ui), { pillSeen: seen.pill, ui })
    const moved = await waitFor(async () => (await termState(page, S.uid)).cx === cx0 - 5, 3000)
    const cx1 = (await termState(page, S.uid)).cx
    await check('GA4 터미널 포커스면 b가 터미널로 감(Alt+B = 한 단어 뒤로, 커서 -5)', focus0.item === String(S.term) && !!moved, { focus: focus0, cursorX: [cx0, cx1] })
    await page.keyboard.down('Alt') // 이미 눌린 키를 다시 down = 자동 반복
    await sleep(350)
    const rep = await altUi()
    await check('(추가) GA4 취소 뒤 Alt 자동 반복 = 다시 안 켜짐', altOff(rep), rep)
    await clearSel(page, S.uid)
    const selMid = await selectedItems()
    const k0 = await settleCam(page)
    const k1 = await drag(page, await termPoint(), { x: 100, y: 0 })
    await sleep(900)
    const selDrag = await selectedItems(), t = await termState(page, S.uid)
    // TF(F3): 끌기 = 화면 이동만. 카메라 규칙이 아닌 것은 이어지는 클릭이 카드를 고르는 것으로 봄(이동 모드의 클릭은 안 고름)
    await page.mouse.click(...Object.values(await termPoint()))
    await sleep(900)
    const sel1 = await selectedItems()
    await page.keyboard.up('Alt')
    await check('GA4 취소 뒤(Alt 누른 채) 끌기 = 화면 이동만(안 고름·글자 선택 없음), 그 뒤 클릭 = 터미널 카드 고름(카메라 규칙 아님)', fmt(selMid) === fmt(sel0) && fmt(selDrag) === fmt(sel0) && near(delta(k0, k1).dx, 100, 3) && !t.hasSel && fmt(sel1) === fmt([String(S.term)]), { selected: [selMid, selDrag, sel1], term: S.term, moved: delta(k0, k1), hasSel: t.hasSel })
    await focusTerm()
    await page.keyboard.press('Control+c')

    // (2) 표시가 뜬 뒤 b
    await goBoard()
    await page.keyboard.down('Alt')
    await sleep(350)
    const on = await altUi()
    await page.keyboard.press('b')
    await sleep(200)
    const cancelled = await altUi()
    await sleep(300)
    const still = await altUi()
    await page.keyboard.up('Alt')
    await check('(추가) GA4 게이지가 뜬 뒤 b = 그 순간 사라지고 Alt를 계속 눌러도 안 켜짐(0.8초 지나도)', on.gauge === 'cam' && altOff(cancelled) && altOff(still), { on: on.gauge, after: cancelled, later: still })
  })

  await subAlt('GA5', async () => {
    await goBoard()
    for (const [name, keys, gap, tag] of [
      ['Ctrl 먼저 -> Alt', ['Control', 'Alt'], 0, 'GA5'],
      ['Alt -> 0.2초 안에 Ctrl', ['Alt', 'Control'], 30, 'GA5'],
      ['Shift -> Alt', ['Shift', 'Alt'], 0, '(추가) GA5'],
      ['Meta -> Alt', ['Meta', 'Alt'], 0, '(추가) GA5'],
    ]) {
      await watchAltUi()
      await page.keyboard.down(keys[0])
      if (gap) await sleep(gap)
      await page.keyboard.down(keys[1])
      await sleep(350)
      const ui = await altUi(), seen = await altSeen()
      await releaseMods()
      await sleep(150)
      // Ctrl+Alt는 아무것도 아님(위치 판 게이지 없앰, 12-09)
      await check(`${tag} ${name} = 알약·게이지·위치 판 안 보임·카메라 규칙 아님`, seen.pill === 0 && altOff(ui), { pillSeen: seen.pill, ui })
    }
    await page.keyboard.down('Alt')
    await sleep(350)
    const on = await altUi()
    await page.keyboard.down('Control')
    await sleep(150)
    const off = await altUi()
    await releaseMods()
    await check('(추가) GA5 Alt 게이지가 뜬 뒤 Ctrl = 사라짐', on.gauge === 'cam' && altOff(off), { on: on.gauge, after: off })
    await goBoard()
    await page.mouse.click(...Object.values(await termPoint()))
    await sleep(900)
    const s0 = await selectedItems()
    await page.keyboard.press('Control+Alt+ArrowRight')
    await sleep(900)
    const s1 = await selectedItems()
    await check('(추가) GA5 Ctrl+Alt+오른쪽 화살표 = 아무 일 없음(고른 카드 그대로)', fmt(s0) === fmt([String(S.term)]) && fmt(s1) === fmt(s0), { selected: [s0, s1] })
    await altKey(page, 'ArrowRight')
    await sleep(900)
    const s2 = await selectedItems()
    await check('(추가) GA5 Alt 0.25초 뒤 오른쪽 화살표 = 옆 카드 고름(터미널 안에서도)', fmt(s2) === fmt([String(S.dir)]), { selected: [s1, s2] })
  })

  await subAlt('GA6', async () => {
    await goBoard()
    await menuPick('이동 모드')
    const on = await altUi()
    await page.keyboard.down('Alt')
    await sleep(350)
    const held = await altUi()
    await page.keyboard.up('Alt')
    await sleep(200)
    const after = await altUi()
    // 작업E(12-06): 켠 모드에서 Alt를 0.2초 넘게 누르면 알약 자리에 끄기 게이지(to = normal)가 잠깐 뜸. 0.8초 전에 떼면 알약 그대로
    await check('GA6 메뉴로 켠 모드에서 Alt 0.35초 눌렀다 뗌 = 게이지(끄기)가 잠깐 뜨고 뗀 뒤 알약 그대로', on.pill && held.gauge === 'normal' && !held.altFrame && after.pill && after.frame && after.host && !after.altFrame && !after.gauge, { on: on.pill, held, after })
    await sleep(500) // 두 번 누름(CM2a)으로 안 읽히게
    await altTap(40)
    await check('(추가) GA6 짧게 눌렀다 떼도 그대로', (await altUi()).pill && (await altUi()).panel, await altUi())
    await holdDrag(await bgPoint(), AREA_D)
    await page.locator('[data-cam-area]').click()
    await sleep(100)
    const b0 = await camUi()
    await sleep(500)
    await altTap(350)
    const b1 = await camUi()
    await check('(추가) GA6 켠 모드의 [이전] 기록·[영역] 눌림 = Alt를 떼도 그대로', b0.back === true && b1.back === true && b0.armed === 'true' && b1.armed === 'true', { before: b0, after: b1 })
  })

  await subAlt('GA7', async () => {
    await goBoard()
    await page.keyboard.down('Alt')
    await sleep(350)
    const on = await altUi()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await sleep(200)
    const off = await altUi()
    await page.keyboard.up('Alt')
    await sleep(100)
    await check('GA7 Alt 누른 채 창 blur(흉내: window blur 사건) = 꺼짐', on.gauge === 'cam' && altOff(off), { on: on.gauge, after: off })
    await sleep(500)
    await watchAltUi()
    await page.keyboard.down('Alt')
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await sleep(400)
    const quick = await altUi(), seen = await altSeen()
    await page.keyboard.up('Alt')
    await check('(추가) GA7 0.2초 전에 blur = 게이지·알약이 뒤늦게 안 뜸', seen.pill === 0 && seen.gauge === 0 && altOff(quick), { pillSeen: seen.pill, gaugeSeen: seen.gauge, ui: quick })
    await sleep(500)
    await page.keyboard.down('Alt')
    await sleep(350)
    const on2 = await altUi()
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await sleep(200)
    const hidden = await altUi()
    await page.evaluate(() => {
      delete document.visibilityState
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.keyboard.up('Alt')
    await check('(추가) GA7 visibilitychange(hidden, 흉내) = 꺼짐', on2.gauge === 'cam' && altOff(hidden), { on: on2.gauge, after: hidden })
  })

  await subAlt('GA8', async () => {
    await goBoard()
    // 앱 리스너(capture)보다 나중에 단 것이라 preventDefault 결과가 보임
    await page.evaluate(() => {
      window.__alt = []
      for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => e.key === 'Alt' && window.__alt.push({ type, prevented: e.defaultPrevented, ctrl: e.ctrlKey }), true)
    })
    const log = () => page.evaluate(() => window.__alt.splice(0))
    await page.evaluate(() => document.activeElement?.blur())
    await altTap(50)
    const body = await log()
    await focusTerm()
    const f0 = await focusInfo(), t0 = await termState(page, S.uid)
    await sleep(500)
    await altTap(350)
    const term = await log(), f1 = await focusInfo(), t1 = await termState(page, S.uid)
    const both = (l) => l.length === 2 && l[0].type === 'keydown' && l[1].type === 'keyup' && l.every((e) => e.prevented)
    await check('GA8 Alt keydown·keyup defaultPrevented = true(포커스 body·터미널)', both(body) && both(term), { body, term })
    await check('(추가) GA8 Alt만 눌렀다 떼도 터미널 포커스·커서·내용 그대로', f0.tag === 'TEXTAREA' && fmt(f0) === fmt(f1) && fmt([t0.lines, t0.cx, t0.cy]) === fmt([t1.lines, t1.cx, t1.cy]), { focus: [f0, f1], cursor: [t0.cx, t0.cy, t1.cx, t1.cy] })
    await page.keyboard.down('Control')
    await page.keyboard.down('Alt')
    await releaseMods()
    const combo = await log()
    info(`Ctrl+Alt의 Alt 사건: ${fmt(combo)}`)
  })

  await subAlt('GA9', async () => {
    await goBoard()
    // defaultPrevented는 전달이 끝난 뒤에도 사건 객체에 남음
    await page.evaluate(() => {
      window.__altE = []
      for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => e.key === 'Alt' && window.__altE.push(e), true)
    })
    const log = () => page.evaluate(() => window.__altE.splice(0).map((e) => ({ type: e.type, code: e.code, prevented: e.defaultPrevented })))
    const right = async () => {
      await watchAltUi()
      await page.keyboard.down('AltRight')
      await sleep(400)
      const ui = await altUi(), seen = await altSeen()
      await page.keyboard.up('AltRight')
      await sleep(150)
      return { ui, pillSeen: seen.pill, gaugeSeen: seen.gauge, ev: await log() }
    }
    const ignored = (r) => r.pillSeen === 0 && r.gaugeSeen === 0 && altOff(r.ui) && r.ev.length === 2 && r.ev.every((e) => e.code === 'AltRight' && !e.prevented)
    await page.evaluate(() => document.activeElement?.blur())
    const body = await right()
    await focusTerm()
    const term = await right()
    await check('GA9 오른쪽 Alt(AltRight) 0.4초 = 알약·게이지 안 보임·카메라 규칙 아님·defaultPrevented false(포커스 body·터미널)', ignored(body) && ignored(term), { body, term })
    await page.evaluate(() => document.activeElement?.blur())
    await sleep(500)
    await page.keyboard.down('Alt')
    await sleep(350)
    const on = await altUi()
    await page.keyboard.up('Alt')
    await sleep(150)
    const ev = await log()
    await check('(대조) GA9 같은 방법의 왼쪽 Alt = 게이지 보임·code AltLeft·defaultPrevented true', on.gauge === 'cam' && ev.length === 2 && ev.every((e) => e.code === 'AltLeft' && e.prevented), { on: on.gauge, ev })
    await goBoard()
    const k0 = await settleCam(page)
    await page.keyboard.down('AltRight')
    const k1 = await drag(page, await termPoint(), { x: 100, y: 0 })
    await page.keyboard.up('AltRight')
    info(`참고: 오른쪽 Alt를 누른 채 터미널 위 왼쪽 끌기 100px -> 탁자 이동 ${fmt(delta(k0, k1))} (휠-B Alt 끌기는 마우스 사건의 altKey를 봄)`)
  })

  await subAlt('GA10', async () => {
    const KEYS = `${item(S.term)} [data-act="keys"]`
    const pressed = () => page.locator(KEYS).getAttribute('aria-pressed')
    await goBoard()
    await page.locator(KEYS).click()
    try {
      await sleep(200)
      const set = await pressed()
      const sel0 = await pickDir()
      await focusTerm()
      const f0 = await focusInfo()
      await watchAltUi()
      await page.keyboard.down('Alt')
      await sleep(300)
      const ui = await altUi(), seen = await altSeen()
      await check('GA10 탁자 단축키 끈 터미널에 포커스 + 왼쪽 Alt 0.3초 = 알약·게이지 안 보임·카메라 규칙 아님', set === 'true' && f0.item === String(S.term) && seen.pill === 0 && seen.gauge === 0 && altOff(ui), { keysOff: set, focus: f0, pillSeen: seen.pill, gaugeSeen: seen.gauge, ui })
      await clearSel(page, S.uid)
      const k0 = await settleCam(page)
      const k1 = await drag(page, await termPoint(), { x: 100, y: 0 })
      await sleep(900)
      const selDrag = await selectedItems()
      await page.mouse.click(...Object.values(await termPoint())) // TF(F3): 끌기는 화면 이동만 -> 클릭이 고름(이동 모드의 클릭은 안 고름)
      await sleep(900)
      const sel1 = await selectedItems(), k1c = await settleCam(page)
      await watchArea()
      const k2 = await dblDrag(await bgPoint(), AREA_D)
      const area = await areaSeen(), still = await altUi()
      await page.keyboard.up('Alt')
      await check('GA10 그 상태의 마우스 = 카메라 규칙 아님(터미널 끌기 = 화면 이동만·안 고름, 클릭 = 카드 고름, 두 번 누르고 끌기 = 확대만이라 영역 없음)', fmt(sel0) === fmt([String(S.dir)]) && fmt(selDrag) === fmt(sel0) && near(delta(k0, k1).dx, 100, 3) && fmt(sel1) === fmt([String(S.term)]) && area === 0 && altOff(still), { selected: [sel0, selDrag, sel1], areaSeen: area, altDragMoved: delta(k0, k1), dblDragMoved: delta(k1c, k2), ui: still })
      // (추가) 같은 설정이라도 포커스가 그 터미널 밖이면 받음
      await page.evaluate(() => document.activeElement?.blur())
      await sleep(500)
      await page.keyboard.down('Alt')
      await sleep(350)
      const out = await altUi()
      await page.keyboard.up('Alt')
      await check('(추가) GA10 설정은 꺼짐 그대로, 포커스가 body면 Alt = 게이지 보임', out.gauge === 'cam' && out.host, out)
    } finally {
      await releaseMods()
      await goBoard() // 위 끌기로 탁자가 밀려 [단축키] 단추가 화면 밖
      if ((await pressed()) === 'true') await page.locator(KEYS).click()
      await sleep(200)
    }
    await focusTerm()
    await page.keyboard.down('Alt')
    await sleep(350)
    const back = await altUi()
    await page.keyboard.up('Alt')
    await check('(대조) GA10 단축키를 다시 켠 같은 터미널에 포커스 + 왼쪽 Alt = 게이지 보임', (await pressed()) === 'false' && back.gauge === 'cam' && back.host, back)
  })

  await subAlt('GA11', async () => {
    const X = '[data-cam-pill] [data-cam-toggle]'
    await goBoard()
    await page.evaluate(() => document.activeElement?.blur())
    // 작업E(12-06): Alt만으로는 알약이 안 뜸 -> 누른 채 바탕을 눌러(일시 모드) 알약을 띄운 뒤 X
    await page.keyboard.down('Alt')
    await sleep(60)
    const bg0 = await bgPoint()
    await page.mouse.move(bg0.x, bg0.y)
    await page.mouse.down()
    await page.mouse.up()
    await sleep(250)
    const on = await altUi()
    const p = at(await box(page, X))
    await page.mouse.click(p.x, p.y)
    await sleep(250)
    const clicked = await altUi()
    await watchAltUi()
    await page.keyboard.down('Alt') // 이미 눌린 키 = 자동 반복
    await sleep(600)
    const held = await altUi(), seen = await altSeen()
    await page.keyboard.up('Alt')
    await sleep(200)
    const released = await altUi()
    await page.keyboard.down('Alt')
    await sleep(350)
    const again = await altUi()
    await page.keyboard.up('Alt')
    await sleep(200)
    await check('GA11 Alt 누른 채 알약 X 클릭 = 알약 사라짐, Alt 계속 눌러도(자동 반복 포함) 안 뜸', on.pill && altOff(clicked) && altOff(held) && seen.pill === 0 && seen.gauge === 0, { on: on.pill, afterClick: clicked, later: held, pillSeen: seen.pill, gaugeSeen: seen.gauge })
    await check('GA11 Alt를 뗐다 다시 누르면 다시 시작(게이지)', altOff(released) && again.gauge === 'cam' && again.host, { released, again })
    // (추가) 메뉴로 켠 모드에서 Alt 누른 채 X
    await goBoard()
    await menuPick('이동 모드')
    await page.keyboard.down('Alt')
    await sleep(60)
    const bg1 = await bgPoint()
    await page.mouse.move(bg1.x, bg1.y)
    await page.mouse.down()
    await page.mouse.up()
    await sleep(250)
    const q = at(await box(page, X))
    await page.mouse.click(q.x, q.y)
    await sleep(300)
    const both = await altUi()
    await page.keyboard.up('Alt')
    await sleep(200)
    const after = await altUi()
    await check('(추가) GA11 메뉴로 켠 모드 + Alt 누른 채 X = 켠 모드·일시 모드 모두 꺼짐, 떼도 그대로', altOff(both) && altOff(after), { clicked: both, released: after })
  })

  await subAlt('GB1', async () => {
    await goBoard()
    await focusTerm()
    const f0 = await focusInfo()
    await page.mouse.click(...Object.values(await bgPoint()))
    await sleep(300)
    const f1 = await focusInfo()
    await page.locator('[data-cam-toggle]').click()
    await sleep(500)
    const f2 = await focusInfo(), ui = await camUi()
    await check('GB1 터미널 -> 바탕 클릭(body) -> 알약 [이동] 단추 = 포커스 body 유지', f0.tag === 'TEXTAREA' && f1.tag === 'BODY' && f2.tag === 'BODY' && ui.pill, { focus: [f0.tag, f1.tag, f2.tag] })
    await goBoard()
    await focusTerm()
    const g0 = await focusInfo()
    await menuPick('이동 모드')
    await sleep(300)
    const g1 = await focusInfo()
    // 작업K·MF1(모드 포커스): 모드에 들어가면 포커스를 풀고, PC는 나올 때도 안 되돌림
    await check('GB1 터미널 -> 바탕 오른쪽 클릭 메뉴 "이동 모드" = 포커스 body(풀림, 작업K)', g0.item === String(S.term) && g1.tag === 'BODY' && (await camUi()).pill, { focus: [g0, g1] })
    await goBoard()
    await focusTerm()
    await page.locator('[data-cam-toggle]').click()
    await sleep(400)
    const h1 = await focusInfo()
    await page.locator('[data-cam-toggle]').click()
    await sleep(400)
    const h2 = await focusInfo()
    await check('(추가) GB1 터미널 입력 중 알약 단추로 켜면 포커스 body, 끄면 body 그대로(MF1(모드 포커스): PC는 안 되돌림)', h1.tag === 'BODY' && h2.tag === 'BODY', { focus: [h1, h2] })
  })

  await subAlt('GB2', async () => {
    // 보드 host 안 + 카드 밖에서 누를 것 = 구역 이름표의 [구역 설정](eatClick이 걸리는 범위)
    const zone = await must('POST', `/boards/${S.hash}/zones`, { x: 48, y: 640, w: 640, h: 320, name: 'f6g-z' })
    const SET = '[data-zone-settings]'
    const timeLog = (p) =>
      p.evaluate((sel) => {
        window.__t = []
        for (const type of ['pointerup', 'click']) window.addEventListener(type, (e) => window.__t.push({ type, on: !!e.target.closest?.(sel), t: performance.now() }), true)
      }, SET)
    // 끌기 뒤 첫 pointerup -> 단추 click까지, 그 사이에 온 다른 click 수
    const timing = (p) =>
      p.evaluate(() => {
        const log = window.__t, up = log.find((e) => e.type === 'pointerup'), hitClick = log.find((e) => e.type === 'click' && e.on)
        return { gapMs: up && hitClick ? Math.round(hitClick.t - up.t) : null, dragClicks: log.filter((e) => e.type === 'click' && !e.on).length }
      })
    const opened = (p) => waitFor(async () => (await p.locator('[role=dialog]').count()) > 0, 2000)
    try {
      await goBoard()
      await camOn()
      await page.waitForSelector(SET)
      const c = at(await box(page, SET))
      const to = { x: c.x + 100, y: c.y }
      const spot = at(await box(page, `${item(S.dir)} [data-dir-cell]`))
      await timeLog(page)
      await page.mouse.move(spot.x, spot.y)
      await page.mouse.down()
      for (let i = 1; i <= 10; i++) {
        await page.mouse.move(spot.x + 10 * i, spot.y)
        await sleep(20)
      }
      await sleep(160)
      await page.mouse.up()
      await page.mouse.move(to.x, to.y)
      await page.mouse.down()
      await page.mouse.up()
      const ok = await opened(page), t = await timing(page)
      await check('GB2 마우스: 카드 위 끌기 직후 [구역 설정] 클릭 = 안 먹힘(창 열림)', !!ok && t.gapMs !== null && t.gapMs <= 100, { dialog: !!ok, ...t })

      const ctx = await browser.newContext({ viewport: VIEW, hasTouch: true, storageState: await context.storageState() })
      try {
        const tp = await ctx.newPage()
        tp.setDefaultTimeout(15000)
        tp.on('pageerror', (e) => errors.push('pageerror(touch): ' + e.message))
        const cdp = await ctx.newCDPSession(tp)
        const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
        const run = async (then) => {
          await goBoard(tp)
          await camOn(tp, true)
          await tp.waitForSelector(SET)
          const b = at(await box(tp, SET))
          const from = at(await box(tp, `${item(S.dir)} [data-dir-cell]`))
          const k0 = await camOf(tp)
          await timeLog(tp)
          await send('touchStart', { ...from, id: 0 })
          for (let i = 1; i <= 10; i++) {
            await sleep(16)
            await send('touchMove', { x: from.x + 10 * i, y: from.y, id: 0 })
          }
          await sleep(200)
          await send('touchEnd')
          await then({ x: b.x + 100, y: b.y })
          const ok = await opened(tp)
          return { dialog: !!ok, moved: delta(k0, await camOf(tp)).dx, ...(await timing(tp)) }
        }
        // 대조: pointerdown 없는 click(스크립트)은 남은 먹기에 걸림 = 이 시험 조건에서 먹기가 대기 중
        const ctrl = await run(() => tp.evaluate((sel) => document.querySelector(sel).click(), SET))
        await check('(대조) GB2 터치 끌기 뒤 pointerdown 없는 click = 먹힘(먹기가 대기 중)', !ctrl.dialog && ctrl.dragClicks === 0 && near(ctrl.moved, 100, 3), ctrl)
        const real = await run(async (to) => {
          await send('touchStart', { ...to, id: 0 })
          await sleep(20)
          await send('touchEnd')
        })
        await check('GB2 터치: 카드 위 끌기 직후 [구역 설정] 탭 = 안 먹힘(창 열림)', real.dialog && real.gapMs !== null && real.gapMs <= 100 && near(real.moved, 100, 3), real)
      } finally {
        await ctx.close()
      }
    } finally {
      await goBoard().catch(() => {})
      const r = await api('DELETE', `/zones/${zone.id}`)
      if (r.status >= 300) info(`구역 지우기 실패 ${r.status}`)
    }
  })

  await subAlt('GB3', async () => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, storageState: await context.storageState() })
    try {
      const m = await ctx.newPage()
      m.on('pageerror', (e) => errors.push('pageerror(phone): ' + e.message))
      for (const w of [360, 390]) {
        await m.setViewportSize({ width: w, height: 780 })
        await m.goto(`${BASE}/b/${S.hash}?cam=0,0,1`)
        await m.waitForSelector('[data-zoom-seg]')
        await sleep(800)
        await camOn(m, true)
        const g = await m.evaluate(() => {
          const r = (el) => el.getBoundingClientRect()
          const board = r(document.querySelector('[data-desk-foot] [aria-label="탁자 고르기"]').parentElement)
          const account = r(document.querySelector('[data-desk-foot] [aria-label="계정"]').parentElement)
          const pill = document.querySelector('[data-cam-pill]'), c = r(pill)
          // 칸별 폭·최소 폭·좌우 여백·속 내용 폭(여백을 줄여도 최소 폭에 걸리면 칸이 안 줄어듦)
          const part = (e) => {
            const s = getComputedStyle(e)
            return { w: Math.round(r(e).width), minW: s.minWidth, pad: `${parseFloat(s.paddingLeft)}/${parseFloat(s.paddingRight)}`, inner: Math.round([...e.children].reduce((n, x) => n + r(x).width, 0)) }
          }
          return { gapL: c.left - board.right, gapR: account.left - c.right, x: [c.left, c.right], clipped: pill.scrollWidth > pill.clientWidth, board: [board.left, board.right], account: [account.left, account.right], parts: [...pill.children].map(part) }
        })
        await shot(m, `alt-phone-${w}-cam`)
        const okL = w === 360 ? g.gapL > 1 : g.gapL >= 0
        await check(`${w === 360 ? '' : '(추가) '}GB3 폭 ${w} 이동 모드 알약: 왼쪽 틈 ${w === 360 ? '> 1px' : '>= 0'}·오른쪽 틈 >= 0·잘림 없음`, okL && g.gapR >= 0 && !g.clipped, g)
      }
    } finally {
      await ctx.close()
    }
  })
}

// ---- H. 배율 칸 · 푸터 알약 ----
async function segClick(fx) {
  const b = await box(page, SEG)
  await page.mouse.click(b.x + b.width * fx, b.y + b.height / 2)
  await sleep(100)
  return settleCam(page)
}
async function segDrag(dx) {
  const p = at(await box(page, SEG))
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(p.x + (dx * i) / 8, p.y)
    await sleep(20)
  }
  await page.mouse.up()
  const atUp = await camOf(page)
  await sleep(150)
  return { atUp, cam: await settleCam(page) }
}
const pct = () => page.locator(SEG).getAttribute('aria-valuenow')
async function gH() {
  await sub('H1', async () => {
    await goBoard()
    await sleep(450)
    const s0 = (await camOf(page)).s
    const a = await segClick(0.8)
    await check('H1 100%에서 오른쪽 반 클릭 = 110%', near(s0, 1, 0.001) && near(a.s, 1.1, 0.002) && (await pct()) === '110', { from: s0, to: a.s, label: await pct() })
    await sleep(450)
    const b = await segClick(0.2)
    await sleep(450)
    const c = await segClick(0.2)
    await check('H1 왼쪽 반 클릭 두 번(400ms 넘게 띄움) = 100% -> 90%', near(b.s, 1, 0.002) && near(c.s, 0.9, 0.002) && (await pct()) === '90', { first: b.s, second: c.s })
    for (const [side, fx, want] of [['오른쪽', 0.8, 1.1], ['왼쪽', 0.2, 1]]) {
      await goBoard()
      const d = await segDrag(12)
      await sleep(450)
      const e = await segClick(fx)
      await check(`H1 사이 값 ${Math.round(d.cam.s * 100)}%(끌기)에서 ${side} = ${Math.round(want * 100)}%`, near(d.cam.s, Math.exp(12 / 150), 0.005) && near(e.s, want, 0.002), { dragged: d.cam.s, clicked: e.s })
    }
    // 기준점 = 화면 가운데, 단계를 빨리 이어 누름
    const k0 = await goBoard(page, '100,50,1')
    const h = await box(page, '[data-board-host]')
    const mid = (k) => ({ x: (h.width / 2 - k.tx) / k.s, y: (h.height / 2 - k.ty) / k.s })
    await sleep(450)
    const k1 = await segClick(0.8)
    await check('(추가) H1 배율 바뀌어도 화면 가운데의 탁자 점 그대로(2px)', near(mid(k0).x, mid(k1).x, 2) && near(mid(k0).y, mid(k1).y, 2), { before: mid(k0), after: mid(k1) })
    await goBoard()
    await page.locator(SEG).focus()
    await page.keyboard.press('ArrowRight')
    await sleep(500)
    const r = (await settleCam(page)).s
    await page.keyboard.press('ArrowLeft')
    await sleep(500)
    const l = (await settleCam(page)).s
    await check('(추가) H1 키보드 화살표 = 단계(110 -> 100)', near(r, 1.1, 0.002) && near(l, 1, 0.002), { right: r, left: l })
  })

  await sub('H2', async () => {
    for (const [cam, fx, side] of [['0,0,0.6', 0.8, '오른쪽'], ['0,0,1.25', 0.2, '왼쪽']]) {
      const k0 = await goBoard(page, cam)
      const b = await box(page, SEG)
      const p = { x: b.x + b.width * fx, y: b.y + b.height / 2 }
      await page.mouse.click(p.x, p.y)
      await sleep(90)
      // 글자 폭이 바뀌어 칸이 조금 움직일 수 있음 -> 같은 자리를 다시 누름(사람 손처럼)
      await page.mouse.click(p.x, p.y)
      await sleep(200)
      const k1 = await settleCam(page)
      await check(`H2 ${k0.s * 100}%에서 ${side} 반 두 번 누르기(300ms 안) = 기준 배율 50%`, near(k1.s, BZ, 0.002) && (await pct()) === '50', { from: k0.s, to: k1.s })
    }
  })

  await sub('H3', async () => {
    for (const [cam, dx] of [['0,0,0.75', 75], ['0,0,0.6', 75], ['0,0,1', -75]]) {
      const k0 = await goBoard(page, cam)
      await sleep(450)
      const r = await segDrag(dx)
      await sleep(600)
      const later = await camOf(page)
      const want = k0.s * Math.exp(dx / 150)
      await check(`${dx < 0 ? '(추가) ' : ''}H3 ${k0.s * 100}%에서 ${dx}px 끌기 = x${Math.exp(dx / 150).toFixed(3)}(5% 안), 뗀 뒤 단계 클릭 없음`, near(r.cam.s, want, want * 0.05) && near(r.atUp.s, r.cam.s, 0.002) && near(later.s, r.cam.s, 0.002), { from: k0.s, atUp: r.atUp.s, to: r.cam.s, later: later.s, ratio: r.cam.s / k0.s, want })
    }
  })

  // ZM1(최대 배율 125%): 배율 칸 끌기·누름은 125%에서 멈춤
  await sub('ZM1', async () => {
    await goBoard()
    await sleep(450)
    const r = await segDrag(150)
    await sleep(600)
    await check('ZM1 H 100%에서 150px 끌기(x2.72) = 125%에서 멈춤', near(r.cam.s, 1.25, 0.001) && (await pct()) === '125', { s: r.cam.s, label: await pct() })
    const e = await segClick(0.8)
    await check('ZM1 H 125%에서 오른쪽 반 클릭 = 125% 그대로', near(e.s, 1.25, 0.001) && sameCam(r.cam, e), { from: r.cam, to: e })
    await sleep(450)
    await page.locator(SEG).focus()
    await page.keyboard.press('ArrowRight')
    await sleep(500)
    const k = await settleCam(page)
    await check('ZM1 H 125%에서 키보드 → = 125% 그대로', near(k.s, 1.25, 0.001), { s: k.s })
  })

  await sub('H4', async () => {
    const geom = (p) =>
      p.evaluate(() => {
        const info = (el) => {
          if (!el) return null
          const r = el.getBoundingClientRect(), c = getComputedStyle(el)
          return { left: r.left, right: innerWidth - r.right, bottom: innerHeight - r.bottom, top: r.top, x0: r.left, x1: r.right, h: r.height, radius: [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius].join(' ') }
        }
        return {
          board: info(document.querySelector('[data-desk-foot] [aria-label="탁자 고르기"]')?.parentElement),
          account: info(document.querySelector('[data-desk-foot] [aria-label="계정"]')?.parentElement),
          zoom: info(document.querySelector('[data-zoom-seg]')?.parentElement),
          map: info(document.querySelector('[data-minimap]')),
        }
      })
    await goBoard()
    await peekMap()
    const g = await geom(page)
    await shot(page, 'foot')
    await check('H4 탁자 알약: 아래 8px·왼쪽 8px, 둥글기 10 24 10 10', near(g.board.bottom, 8, 1) && near(g.board.left, 8, 1) && g.board.radius === '10px 24px 10px 10px', { bottom: g.board.bottom, left: g.board.left, h: g.board.h, radius: g.board.radius })
    await check('H4 계정 알약: 아래 8px·오른쪽 8px, 둥글기 24 10 10 10', near(g.account.bottom, 8, 1) && near(g.account.right, 8, 1) && g.account.radius === '24px 10px 10px 10px', { bottom: g.account.bottom, right: g.account.right, h: g.account.h, radius: g.account.radius })
    await check('H4 배율 알약: 아래 8px', near(g.zoom.bottom, 8, 1), { bottom: g.zoom.bottom, h: g.zoom.h })
    await check('(추가) H4 축소 지도(카메라를 움직여 띄움)가 계정 알약을 덮지 않음', !!g.map && g.account.top - (900 - g.map.bottom) >= 0, { shown: !!g.map, mapBottomEdge: g.map && 900 - g.map.bottom, accountTop: g.account.top })
    await camOn()
    const g2 = await geom(page)
    await check('(추가) H4 이동 모드 알약도 아래 8px', near(g2.zoom.bottom, 8, 1), { bottom: g2.zoom.bottom, h: g2.zoom.h })

    // 참고: 폰 폭에서 가운데 알약과 양끝 알약
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, storageState: await context.storageState() })
    try {
      const m = await ctx.newPage()
      m.on('pageerror', (e) => errors.push('pageerror(phone): ' + e.message))
      for (const w of [360, 390]) {
        await m.setViewportSize({ width: w, height: 780 })
        await m.goto(`${BASE}/b/${S.hash}?cam=0,0,1`)
        await m.waitForSelector('[data-zoom-seg]')
        await sleep(800)
        for (const mode of ['평소', '이동 모드']) {
          if (mode === '이동 모드') await camOn(m, true)
          const q = await geom(m)
          const gapL = q.zoom.x0 - q.board.x1, gapR = q.account.x0 - q.zoom.x1
          info(`폰 폭 ${w} ${mode} 알약: 가운데 ${Math.round(q.zoom.x0)}~${Math.round(q.zoom.x1)}, 왼쪽 알약과 틈 ${Math.round(gapL)}px, 오른쪽 알약과 틈 ${Math.round(gapR)}px`)
          await shot(m, `phone-${w}-${mode === '평소' ? 'normal' : 'cam'}`)
        }
      }
    } finally {
      await ctx.close()
    }
  })
}

// ---- I. 가장자리 카메라 밀기 ----
// 약속 값(vault REF-camera-mode.md): 가장자리 28px 안, 한 프레임 최대 14px, 깊을수록 빠름·밖은 최대
const DIR0 = { x: 816, y: 48, w: 480, h: 416 }
const resetDir = () => must('PATCH', `/cards/${S.dir}`, DIR0)
const hostBox = () => box(page, '[data-board-host]')
const rectOfSel = (sel) =>
  page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect()
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null
  }, sel)
// 단추를 누른 채 from -> to로 옮김
async function slide(from, to, n = 12) {
  for (let i = 1; i <= n; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / n, from.y + ((to.y - from.y) * i) / n)
    await sleep(20)
  }
}
// 머무는 동안(포인터 안 움직임) 일정 간격으로 잼. 카메라와 sel 사각형(el)은 한 번에 읽음(따로 읽으면 그 사이 프레임만큼 어긋남)
async function samples(sel = null, ms = 1000, step = 100) {
  const out = [], t0 = Date.now()
  for (;;) {
    const t = Date.now() - t0
    const v = await page.evaluate((q) => {
      const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
      const r = q ? document.querySelector(q)?.getBoundingClientRect() : null
      return { cam: { s: m.a, tx: m.e, ty: m.f }, el: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null }
    }, sel)
    out.push({ t, ...v })
    if (t >= ms) return out
    await sleep(step)
  }
}
// 프레임마다 카메라 이동량(중앙값)
const perFrame = (n = 20) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const w = document.querySelector('[data-board-world]'), xs = []
        const tick = () => {
          const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
          xs.push([m.e, m.f])
          if (xs.length <= n) return requestAnimationFrame(tick)
          const med = (i) => xs.slice(1).map((v, j) => v[i] - xs[j][i]).sort((a, b) => a - b)[Math.floor(n / 2)]
          done({ dx: med(0), dy: med(1) })
        }
        requestAnimationFrame(tick)
      }),
    n,
  )
// 뗄 때의 카메라(window capture = 보드가 놓기를 처리하기 전)
async function releaseAt() {
  await page.evaluate(() => {
    window.__upCam = null
    window.addEventListener(
      'pointerup',
      () => {
        const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
        window.__upCam = { s: m.a, tx: m.e, ty: m.f }
      },
      { capture: true, once: true },
    )
  })
  await page.mouse.up()
  return page.evaluate(() => window.__upCam)
}
const falling = (xs) => xs.every((v, i) => i === 0 || v < xs[i - 1])
const spread = (xs) => Math.max(...xs) - Math.min(...xs)
// 뗀 뒤 카메라가 멈춰 있나
async function stopped(wait = 700) {
  await sleep(150)
  const a = await camOf(page)
  await sleep(wait)
  const b = await camOf(page)
  return { still: sameCam(a, b, 0.5), a, b }
}
const savedCard = async (id, was) => {
  await waitFor(async () => fmt(await cardPos(id)) !== fmt(was), 4000)
  await sleep(300)
  return cardPos(id)
}
const dirHead = async () => at(await box(page, `${item(S.dir)} [data-card-head]`), 0.3, 0.5)
const brief = (xs) => ({ n: xs.length, ms: xs.at(-1).t, tx: xs.map((v) => Math.round(v.cam.tx)), ty: [Math.round(xs[0].cam.ty), Math.round(xs.at(-1).cam.ty)] })

async function gI() {
  await sub('I1', async () => {
    await resetDir()
    await goBoard()
    const h = await hostBox(), P0 = await cardPos(S.dir), k0 = await camOf(page)
    const from = await dirHead(), edge = { x: h.x + h.width - 10, y: from.y }
    const under = await page.evaluate(({ x, y }) => ({ head: !!document.elementFromPoint(x, y)?.closest('[data-card-head]'), button: !!document.elementFromPoint(x, y)?.closest('button') }), from)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await slide(from, edge)
    const xs = await samples('[data-board-landing]')
    const rate = await perFrame()
    await shot(page, 'edge-card')
    const kUp = await releaseAt()
    const after = await stopped()
    const pos = await savedCard(S.dir, P0)
    const tx = xs.map((v) => v.cam.tx), drop = tx[0] - tx.at(-1)
    await check('I1 카드 머리를 잡고 오른쪽 가장자리 10px 안에서 1초 머묾 = 카메라 tx가 계속 줄어듦(ty·배율 그대로)', under.head && !under.button && falling(tx) && drop > 200 && xs.every((v) => near(v.cam.ty, k0.ty, 0.5) && near(v.cam.s, k0.s, 0.001)), { hostW: h.width, drop, ...brief(xs) })
    await check('(추가) I1 10px 안(깊이 18) = 프레임당 약 -9px', near(rate.dx, -9, 1) && near(rate.dy, 0, 0.5), rate)
    const lx = xs.map((v) => v.el?.x).filter((v) => v !== undefined)
    await check('(추가) I1 미는 동안 놓일 자리 그림자가 포인터 아래에 머묾(화면 x 변화 32px 안)', lx.length === xs.length && spread(lx) <= 32, { screenX: lx.map(Math.round) })
    const moved = (edge.x - from.x) / k0.s, pushed = (k0.tx - kUp.tx) / k0.s
    const want = P0.x + moved + pushed
    await check('I1 놓으면 카드가 (화면에서 끈 거리 + 밀린 만큼) 오른쪽에 놓임(24px 안)', near(pos.x, want, 24) && pos.x - (P0.x + moved) >= pushed - 24 && pushed > 200 && near(pos.y, P0.y, 8), { x0: P0.x, x: pos.x, want, screenDrag: moved, pushed, withoutPush: P0.x + moved, y: pos.y })
    await check('(추가) I1 놓은 뒤 카메라 멈춤', after.still, after)
  })

  await sub('I1-start', async () => {
    await resetDir()
    await goBoard()
    const h = await hostBox()
    const tx = Math.round(h.width - 10 - (DIR0.x + DIR0.w * 0.3))
    await goBoard(page, `${tx},0,1`)
    const from = await dirHead()
    const k0 = await camOf(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    const down = { x: from.x, y: from.y + 100 }
    await slide(from, down)
    const xs = await samples()
    const chip = await rectOfSel('[data-board-landing]')
    await check('I1 가장자리(10px 안)에서 잡기 시작해 그 띠 안에 머물면 1초 동안 안 밀림(끌기는 시작됨)', near(from.x, h.x + h.width - 10, 3) && !!chip && xs.every((v) => sameCam(k0, v.cam)), { fromRight: h.x + h.width - from.x, dragging: !!chip, ...brief(xs) })
    // EA(01-01): 끝에서 시작해 안 밀리는 채 멈추면 가장자리 맞춤이 켜지고 그 끌기에선 안 밀림 -> 안쪽에 갔다 오는 것은 멈추지 않는 새 끌기로
    await check('(추가) I1 가장자리에서 시작해 1초 멈춤 = 가장자리 맞춤 켜짐(EA)', (await page.locator('[data-edge-snap]').count()) === 1)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await sleep(500)
    await resetDir()
    await goBoard(page, `${tx},0,1`)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await slide(from, down)
    const inside = { x: from.x - 200, y: down.y }
    await slide(down, inside)
    await slide(inside, down)
    const ys = await samples(null, 500)
    await page.mouse.up()
    await check('(추가) I1 같은 끌기에서 한 번 안쪽에 들어갔다 다시 가장자리 = 밀림', falling(ys.map((v) => v.cam.tx)) && k0.tx - ys.at(-1).cam.tx > 100, brief(ys))
    await sleep(500)
  })

  await sub('I1-depth', async () => {
    await resetDir()
    await goBoard()
    const h = await hostBox()
    const from = await dirHead()
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    const mid = { x: 700, y: 450 }
    await slide(from, mid)
    const R = h.x + h.width, B = h.y + h.height
    const rows = []
    for (const [name, p, wx, wy] of [
      ['right-30', { x: R - 30, y: 450 }, 0, 0],
      ['right-24', { x: R - 24, y: 450 }, -2, 0],
      ['right-10', { x: R - 10, y: 450 }, -9, 0],
      ['right-2', { x: R - 2, y: 450 }, -13, 0],
      ['right+40(outside)', { x: R + 40, y: 450 }, -14, 0],
      ['left+10', { x: h.x + 10, y: 450 }, 9, 0],
      ['top+10', { x: 700, y: h.y + 10 }, 0, 9],
      ['bottom-10', { x: 700, y: B - 10 }, 0, -9],
    ]) {
      await page.mouse.move(p.x, p.y)
      await sleep(80)
      const r = await perFrame(12)
      rows.push({ name, dx: r.dx, dy: r.dy, want: [wx, wy], ok: near(r.dx, wx, 1) && near(r.dy, wy, 1) })
      await page.mouse.move(mid.x, mid.y)
      await sleep(60)
    }
    const k1 = await camOf(page)
    await sleep(300)
    const k2 = await camOf(page)
    await page.mouse.move(from.x, from.y)
    await page.mouse.up()
    await check('(추가) I1 깊이별·네 변 프레임당 이동량(28px 밖 0, 깊을수록 빠름, 화면 밖 14)', rows.every((r) => r.ok), rows.map((r) => `${r.name}: ${Math.round(r.dx * 10) / 10},${Math.round(r.dy * 10) / 10}${r.ok ? '' : ' !want ' + r.want}`))
    await check('(추가) I1 가장자리에서 안쪽으로 돌아오면 멈춤', sameCam(k1, k2), { k1, k2 })
    await sleep(500)
  })

  await sub('I2', async () => {
    await resetDir()
    await goBoard()
    const h = await hostBox(), P0 = await cardPos(S.dir), k0 = await camOf(page)
    const sel = `[data-board-resize="${S.dir}"][data-board-corner="se"]`
    const from = at(await box(page, sel))
    const under = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-board-corner'), from)
    const to = { x: h.x + h.width - 10, y: h.y + h.height - 10 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await slide(from, to)
    const xs = await samples()
    const rate = await perFrame()
    await shot(page, 'edge-resize')
    const kUp = await releaseAt()
    const after = await stopped()
    const pos = await savedCard(S.dir, P0)
    const drag = { w: (to.x - from.x) / k0.s, h: (to.y - from.y) / k0.s }
    const pushed = { w: (k0.tx - kUp.tx) / k0.s, h: (k0.ty - kUp.ty) / k0.s }
    const want = { w: P0.w + drag.w + pushed.w, h: P0.h + drag.h + pushed.h }
    await check('I2 오른쪽 아래 모서리를 잡아 화면 오른쪽 아래 가장자리에서 1초 = 카메라 tx·ty 계속 줄어듦', under === 'se' && falling(xs.map((v) => v.cam.tx)) && falling(xs.map((v) => v.cam.ty)) && pushed.w > 200 && pushed.h > 200, { corner: under, perFrame: rate, pushed, tx: xs.map((v) => Math.round(v.cam.tx)), ty: xs.map((v) => Math.round(v.cam.ty)) })
    await check('I2 놓으면 w·h = 처음 + 화면에서 끈 거리 + 밀린 만큼(16px 안), 왼쪽 위 자리 그대로', near(pos.w, want.w, 16) && near(pos.h, want.h, 16) && pos.x === P0.x && pos.y === P0.y, { before: P0, after: pos, want, screenDrag: drag, pushed })
    await check('(추가) I2 놓은 뒤 카메라 멈춤', after.still, after)
    await resetDir()
  })

  // I3: 영역 그리기. how = 'armed'([영역] 한 번 끌기) | 'hold'(0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기, HP 12-18)
  for (const how of ['armed', 'hold']) {
    await sub(`I3-${how}`, async () => {
      const tag = how === 'armed' ? 'I3 [영역] 끌기' : '(추가) I3 0.5초 누르고 끌기'
      const start = async () => {
        await goBoard()
        const k0 = await camOn()
        const h = await hostBox()
        const a = { x: h.x + 300, y: h.y + 250 }
        if (how === 'armed') await page.locator('[data-cam-area]').click()
        await sleep(450)
        await page.mouse.move(a.x, a.y)
        await page.mouse.down()
        if (how === 'hold') await sleep(520)
        return { k0, h, a }
      }
      // 대조: 28px 밖(오른쪽에서 40px)까지만 = 밀지 않은 영역
      const c = await start()
      const by = c.a.y + 300, cb = { x: c.h.x + c.h.width - 40, y: by }
      await slide(c.a, cb)
      const cs = await samples(null, 500)
      await page.mouse.up()
      await sleep(150)
      const kc = await settleCam(page)

      const { k0, h, a } = await start()
      const b = { x: h.x + h.width - 10, y: by }
      await slide(a, b)
      const xs = await samples('[data-board-area]')
      await shot(page, `edge-area-${how}`)
      const kUp = await releaseAt()
      await sleep(150)
      const k1 = await settleCam(page)
      const after = await stopped()
      const tx = xs.map((v) => v.cam.tx), left = xs.map((v) => v.el?.x), width = xs.map((v) => v.el?.w)
      const err = Math.max(...xs.map((v) => Math.abs((v.el?.x ?? 1e9) - (a.x + (v.cam.tx - k0.tx)))))
      await check(`${tag}: 오른쪽 가장자리에서 1초 = 카메라 밀림, 영역 왼쪽 끝이 시작점(보드 좌표)을 따라 왼쪽으로`, falling(tx) && falling(left) && width.at(-1) > width[0] && err <= 2, { tx: tx.map(Math.round), areaLeft: left.map((v) => Math.round(v)), areaWidth: width.map((v) => Math.round(v)), maxErrPx: err })
      const world = (k, p) => ({ x: (p.x - h.x - k.tx) / k.s, y: (p.y - h.y - k.ty) / k.s })
      const w0 = world(k0, a), w1 = world(kUp, b)
      const client = (w) => ({ x: h.x + k1.tx + w.x * k1.s, y: h.y + k1.ty + w.y * k1.s })
      const p = client(w0), q = client(w1)
      const fit = { top: p.y - h.y, offX: (p.x + q.x) / 2 - (h.x + h.width / 2), offY: (p.y + q.y) / 2 - (h.y + (h.height - 12) / 2), inside: p.x >= h.x - 1 && p.y >= h.y - 1 && q.x <= h.x + h.width + 1 && q.y <= h.y + h.height + 1, wantScale: fitScale(h, w1.x - w0.x, Math.abs(w1.y - w0.y)) }
      await check(`${tag}: 떼면 밀린 범위까지 포함해 맞춤(세로·가로 가운데·배율 맞춤 식·화면 안), 배율 < 안 밀고 그렸을 때`, Math.abs(fit.offY) <= 2 && Math.abs(fit.offX) <= 2 && fit.inside && near(k1.s, fit.wantScale, fit.wantScale * 0.01) && k1.s < kc.s - 0.05 && cs.every((v) => sameCam(c.k0, v.cam)), { ...fit, scale: k1.s, scaleNoPush: kc.s, rectW: w1.x - w0.x, rectWNoPush: cb.x - c.a.x, pushed: k0.tx - kUp.tx, controlCamStill: cs.every((v) => sameCam(c.k0, v.cam)) })
      await check(`(추가) ${tag.replace('(추가) ', '')}: 맞춘 뒤 카메라 멈춤·영역 사각형 사라짐`, after.still && !(await areaBox()), after)
    })
  }

  // 공유 구역 그리기: 만든 구역 응답을 받아 두고 끝나면 지움
  const zoneIds = []
  const zonesNow = async () => ((await must('GET', `/boards/${S.hash}`)).zones ?? []).length
  const startZone = async (cam = '0,0,1', a0) => {
    await goBoard(page, cam)
    await menuPick('공유 구역 그리기')
    await page.waitForSelector('[data-zone-draw-hint]', { timeout: 5000 })
    const h = await hostBox(), k0 = await camOf(page)
    const a = a0 ? a0(h) : { x: h.x + 300, y: h.y + 540 }
    const under = await hit(page, a)
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    return { h, k0, a, under }
  }
  try {
    await sub('I4', async () => {
      // 터미널 아래(498)에서 시작, 끝점은 축소 지도(y 742~850)보다 위, 높이는 구역 최소(208) 넘게
      const { h, k0, a, under } = await startZone('0,0,1', (hb) => ({ x: hb.x + 300, y: hb.y + 510 }))
      const b = { x: h.x + h.width - 10, y: a.y + 224 }
      await slide(a, b)
      const xs = await samples('[data-zone-draw]')
      await shot(page, 'edge-zone')
      const made = page.waitForResponse((r) => r.request().method() === 'POST' && /\/boards\/[^/]+\/zones$/.test(new URL(r.url()).pathname), { timeout: 8000 }).catch(() => null)
      const kUp = await releaseAt()
      const res = await made
      const zone = res ? await res.json() : null
      if (zone?.id) zoneIds.push(zone.id)
      const after = await stopped()
      const tx = xs.map((v) => v.cam.tx), left = xs.map((v) => v.el?.x), width = xs.map((v) => v.el?.w)
      await check('I4 공유 구역 그리기: 오른쪽 가장자리에서 1초 = 카메라 밀림(세로는 그대로), 그리는 사각형이 시작점에서 커짐', under.item === null && falling(tx) && xs.every((v) => near(v.cam.ty, k0.ty, 0.5)) && width.at(-1) - width[0] > 200 && left.at(-1) < left[0] - 200, { start: under, ty: [xs[0].cam.ty, xs.at(-1).cam.ty], tx: tx.map(Math.round), drawLeft: left.map((v) => Math.round(v)), drawWidth: width.map((v) => Math.round(v)) })
      const screenW = (b.x - a.x) / k0.s, pushed = (k0.tx - kUp.tx) / k0.s
      const x0 = (a.x - h.x - k0.tx) / k0.s, x1 = (b.x - h.x - kUp.tx) / kUp.s
      const want = Math.round(x1 / 16) * 16 - Math.round(x0 / 16) * 16
      await check('I4 뗌 = 만들어진 구역 폭 > 화면에서 끈 거리/배율(밀린 만큼, 16px 안)', !!zone && zone.w > screenW + 200 && near(zone.w, want, 16), { status: res?.status(), zone: zone && { x: zone.x, y: zone.y, w: zone.w, h: zone.h }, screenDragW: screenW, pushed, want })
      await check('(추가) I4 뗀 뒤 카메라 멈춤', after.still, after)
    })
    for (const id of zoneIds.splice(0)) await api('DELETE', `/zones/${id}`)

    await sub('I4-esc', async () => {
      const n0 = await zonesNow()
      const { h, a, k0 } = await startZone()
      await slide(a, { x: h.x + h.width - 10, y: a.y + 160 })
      await sleep(300)
      const pushing = await camOf(page)
      await page.keyboard.press('Escape')
      const after = await stopped()
      await page.mouse.up()
      await sleep(600)
      await check('(추가) I4 가장자리에서 미는 중 Esc = 밀기 멈춤·그리기 끝·구역 안 만들어짐', pushing.tx < k0.tx - 50 && after.still && (await page.locator('[data-zone-draw], [data-zone-draw-hint]').count()) === 0 && (await zonesNow()) === n0, { pushed: k0.tx - pushing.tx, ...after, zones: [n0, await zonesNow()] })
    })

    // I5(대조): 가운데에서 끄는 동안은 카메라가 안 움직임
    await sub('I5', async () => {
      const still = async (k0) => {
        const xs = await samples()
        return { ok: xs.every((v) => sameCam(k0, v.cam)), tx: [k0.tx, xs.at(-1).cam.tx], ty: [k0.ty, xs.at(-1).cam.ty] }
      }
      const got = {}
      await resetDir()
      await goBoard()
      let k0 = await camOf(page)
      let from = await dirHead()
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await slide(from, { x: 700, y: 450 })
      got.card = await still(k0)
      await page.mouse.up()
      await sleep(600)
      await resetDir()
      await goBoard()
      k0 = await camOf(page)
      from = at(await box(page, `[data-board-resize="${S.dir}"][data-board-corner="se"]`))
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await slide(from, { x: from.x - 60, y: from.y + 120 })
      got.resize = await still(k0)
      await page.mouse.up()
      await sleep(600)
      await resetDir()
      await goBoard()
      k0 = await camOn()
      await page.locator('[data-cam-area]').click()
      await sleep(200)
      await page.mouse.move(300, 300)
      await page.mouse.down()
      await slide({ x: 300, y: 300 }, { x: 800, y: 600 })
      got.area = await still(k0)
      await page.mouse.up()
      const z = await startZone()
      await slide(z.a, { x: z.a.x + 500, y: z.a.y + 240 })
      got.zone = await still(z.k0)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await check('I5 (대조) 가운데에서 카드 끌기·크기 조절·영역 그리기·구역 그리기 1초 = 카메라 그대로', Object.values(got).every((v) => v.ok), got)
    })

    // 끄는 동안 마우스가 축소 지도 위(가장자리 밀기 띠 밖)에 가도 카메라는 그대로여야 함
    await sub('I-map', async () => {
      // ok = 지도가 뜬 채 포인터가 그 위에서 움직였고 카메라가 그대로. 지도가 안 떴거나 지나기 전에 숨으면 실패
      // alt = 간이 이동 모드(Alt 누른 채 0.5초 누르고 끌기 = 영역, HP). 이동 모드에는 위치 판이 있어 미니맵이 안 뜸
      const overMap = async (start, { alt = false } = {}) => {
        const shown = await peekMap()
        if (!shown) return { ok: false, shown: false }
        const m = at(shown), end = { x: m.x + 12, y: m.y + 8 }
        const k0 = await camOf(page)
        await page.mouse.move(start.x, start.y)
        if (alt) await page.keyboard.down('Alt')
        await page.mouse.down()
        if (alt) await sleep(520)
        await slide(start, m)
        await page.mouse.move(end.x, end.y, { steps: 3 })
        const onMap = await page.evaluate(({ x, y, sel }) => {
          const r = document.querySelector(sel)?.getBoundingClientRect()
          return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
        }, { ...end, sel: MAP })
        await sleep(300)
        const k1 = await camOf(page)
        return { ok: onMap && sameCam(k0, k1), shown: true, onMap, still: sameCam(k0, k1), at: [Math.round(m.x), Math.round(m.y)], from: [Math.round(k0.tx), Math.round(k0.ty)], to: [Math.round(k1.tx), Math.round(k1.ty)] }
      }
      const end = async () => {
        await page.keyboard.press('Escape')
        await page.mouse.up()
        await page.keyboard.up('Alt')
        await sleep(500)
      }
      const got = {}
      await resetDir()
      await goBoard()
      got.card = await overMap(await dirHead())
      await end()
      await resetDir()
      await goBoard()
      got.resize = await overMap(at(await box(page, `[data-board-resize="${S.dir}"][data-board-corner="se"]`)))
      await end()
      await resetDir()
      await goBoard()
      await camOn()
      const inMode = await peekMap()
      await check('(추가) I-map 이동 모드(위치 판)에서는 카메라가 움직여도 PC 미니맵이 안 뜸', inMode === null, { map: inMode, ui: await camUi() })
      await goBoard()
      got.area = await overMap({ x: 300, y: 300 }, { alt: true })
      await end()
      await check('(추가) I-map 카드 끌기·크기 조절·영역 그리기 중 축소 지도 위를 지나도 카메라 그대로', Object.values(got).every((v) => v.ok), got)
      await goBoard()
      await menuPick('공유 구역 그리기')
      await page.waitForSelector('[data-zone-draw-hint]', { timeout: 5000 })
      const zone = await overMap({ x: 300, y: 540 })
      await shot(page, 'edge-map-zone')
      await end()
      await check('(추가) I-map 공유 구역 그리기 중 축소 지도 위를 지나도 카메라 그대로', zone.ok, zone)
      await resetDir()
      await goBoard()
      await pickDir() // TF: 칸 끌기 출발 카드를 먼저 고름
      const cell = await overMap(at(await box(page, `${item(S.dir)} [data-dir-cell]`)))
      const chip = await page.locator('[data-drag-chip]').count()
      await shot(page, 'edge-map-cell')
      await end()
      await check('(추가) I-map 폴더 칸 끌기 중 축소 지도 위를 지나도 카메라 그대로', chip === 1 && cell.ok, { ...cell, dragChip: chip })
    })

    // 맞춤 후보와 밀기(12-05): 밀기가 쓸고 지나가며 생긴 후보는 무시, 손으로 온 후보만 밀기를 막음
    await sub('I-wall', async () => {
      const mkZone = async (rect) => {
        const z = await must('POST', `/boards/${S.hash}/zones`, { name: 'wall', ...rect })
        zoneIds.push(z.id)
        return z
      }
      const watchSnap = (p) =>
        p.evaluate(() => {
          window.__snapSeen = []
          new MutationObserver(() => {
            if (!document.querySelector('[data-zone-snap]')) return
            const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
            window.__snapSeen.push(Math.round(m.e))
          }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-zone-snap'] })
        })

      // 구역(x -1200..-400)이 화면 왼쪽 밖: 카드를 왼쪽 끝에 두면 밀기가 오른쪽 벽을 포인터 밑으로 지나가게 함
      const z3 = await mkZone({ x: -1200, y: 0, w: 800, h: 912 })
      await resetDir()
      await goBoard()
      const h = await hostBox(), k0 = await camOf(page)
      await watchSnap(page)
      const from = await dirHead(), edge = { x: h.x + 10, y: h.y + 450 }
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await slide(from, edge)
      const xs = await samples(null, 1500)
      const seen = await page.evaluate(() => window.__snapSeen)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await sleep(600)
      const tx = xs.map((v) => v.cam.tx), wallTx = edge.x - h.x - (z3.x + z3.w)
      await check('(추가) I-wall 밀다가 구역 오른쪽 벽이 포인터 밑을 지나가도(후보가 잠깐 뜸) 밀기 계속', falling(tx.map((v) => -v)) && seen.length > 0 && tx.at(-1) > wallTx + 150, { tx0: k0.tx, tx: tx.map(Math.round), wallAtTx: wallTx, snapSeenAtTx: seen.length ? [Math.min(...seen), Math.max(...seen)] : [] })
      await api('DELETE', `/zones/${z3.id}`)
      zoneIds.splice(zoneIds.indexOf(z3.id), 1)

      // 폰: 손가락이 벽 안 후보(화면 x=26)에 있으면 안 밀리고, 벽 밖(x=8)으로 나가면 밀림
      const z4 = await mkZone({ x: 656, y: -96, w: 800, h: 912 })
      await resetDir()
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, storageState: await context.storageState() })
      try {
        const m = await ctx.newPage()
        m.on('pageerror', (e) => errors.push('pageerror(phone): ' + e.message))
        await goBoard(m, '-640,0,1')
        const cdp = await ctx.newCDPSession(m)
        const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
        const line = async (a, b, n) => {
          for (let i = 1; i <= n; i++) {
            await send('touchMove', { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n })
            await sleep(20)
          }
        }
        const hm = await box(m, '[data-board-host]')
        const head = at(await box(m, `${item(S.dir)} [data-card-head]`), 0.3, 0.5)
        const inWall = { x: hm.x + 26, y: hm.y + 360 }, outWall = { x: hm.x + 8, y: hm.y + 360 }
        const snapState = () => m.evaluate(() => document.querySelector('[data-zone-snap]')?.getAttribute('data-zone-snap') ?? null)
        const read = async (ms) => {
          const a = await camOf(m)
          await sleep(ms)
          return [a.tx, (await camOf(m)).tx]
        }
        const k = await camOf(m)
        await send('touchStart', head)
        await sleep(60)
        await line(head, inWall, 14)
        await sleep(80) // EA(01-01): 후보에서 0.6초 멈추면 가장자리 맞춤이 켜져 안 밀리므로 그 전에 나감
        const held = await read(300), heldSnap = await snapState()
        await line(inWall, outWall, 4)
        const out = await read(600), outSnap = await snapState()
        await shot(m, 'edge-wall-phone')
        await m.keyboard.press('Escape') // touchCancel은 카드를 그 자리에 놓아 버림
        await send('touchEnd')
        await sleep(600)
        await check('(추가) I-wall 폰: 손가락이 맞춤 후보(x=26)에 있으면 안 밀림', heldSnap !== null && near(held[0], k.tx, 0.5) && near(held[1], k.tx, 0.5), { tx0: k.tx, held, snap: heldSnap })
        await check('(추가) I-wall 폰: 후보에서 구역 벽 바깥(x=8, 가장자리 띠)으로 나가면 다시 밀림', outSnap === null && out[1] - out[0] > 100, { tx: out, moved: out[1] - out[0], snap: outSnap })
      } finally {
        await ctx.close()
        focus = page
        await api('DELETE', `/zones/${z4.id}`)
        zoneIds.splice(zoneIds.indexOf(z4.id), 1)
        await resetDir()
      }
    })

    await sub('I5-start', async () => {
      const got = {}
      const run = async (name, a, k0) => {
        const down = { x: a.x, y: a.y + 80 }
        await slide(a, down)
        const xs = await samples(null, 700)
        const inside = { x: a.x - 200, y: down.y }
        await slide(down, inside)
        await slide(inside, down)
        const ys = await samples(null, 400)
        got[name] = { stillAtStart: xs.every((v) => sameCam(k0, v.cam)), pushedAfter: k0.tx - ys.at(-1).cam.tx }
        await page.keyboard.press('Escape')
        await page.mouse.up()
        await sleep(400)
      }
      await goBoard()
      const k0 = await camOn()
      const h = await hostBox()
      await page.locator('[data-cam-area]').click()
      await sleep(200)
      const a = { x: h.x + h.width - 10, y: h.y + 400 }
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      await run('area', a, k0)
      const z = await startZone('0,0,1', (hb) => ({ x: hb.x + hb.width - 10, y: hb.y + 540 }))
      await run('zone', z.a, z.k0)
      await check('(추가) I5 영역·구역 그리기도 가장자리에서 시작하면 안 밀림, 안쪽에 갔다 오면 밀림', Object.values(got).every((v) => v.stillAtStart && v.pushedAfter > 80), got)
    })
  } finally {
    await page.mouse.up().catch(() => {})
    await goBoard().catch(() => {})
    for (const id of zoneIds) await api('DELETE', `/zones/${id}`)
    // (대조)·Esc 항목이 실수로 만든 구역도 남기지 않음
    for (const z of (await api('GET', `/boards/${S.hash}`)).body?.zones ?? []) await api('DELETE', `/zones/${z.id}`)
    await resetDir().catch(() => {})
  }
  info('I6 폴더 칸 끌기 가장자리 밀기 = node scripts/check/f4-cards.mjs ONLY=drag의 "탁자 가장자리(28px 안) = 카메라 이동"으로 갈음')
}


// ---- J. 맞춤 여백(작업H)·머리 띠 두 번(HD1) ----
// 새 카드 = 폴더 카드(새 폴더 노드). 시험 끝에 탁자·노드째 지움
async function jCard(name, rect) {
  const node = (await must('POST', '/nodes', { kind: 'FOLDER', name, parentId: S.folder })).id
  S.kids.push(node)
  const id = (await must('POST', `/boards/${S.hash}/cards`, { kind: 'folder', nodeId: node })).id
  await must('PATCH', `/cards/${id}`, rect)
  return { id, node, name, ...rect }
}
// 카드 머리 띠 제목 오른쪽 빈 자리 = 두 번 누르기 자리(제목 글자 위는 주인 이름 고치기)
async function headBlank(id) {
  const t = await box(page, `${item(id)} [data-card-title]`)
  const hd = await box(page, `${item(id)} [data-card-head]`)
  return { x: t.x + t.width + 12, y: hd.y + hd.height / 2 }
}
// 응답을 기다리지 않고 보냄: 첫 탭이 카드를 앞으로 올리며 페이지가 0.25~0.5초 바쁠 수 있고(부하 때), 하나씩 기다리면 둘째 누름이 그 뒤에 처리돼 두 번 탭(300ms)이 안 됨
async function dblClickAt(p) {
  await page.mouse.move(p.x, p.y)
  const sent = [page.mouse.down(), page.mouse.up()]
  await sleep(30)
  sent.push(page.mouse.down(), page.mouse.up())
  await Promise.all(sent)
  await sleep(300)
  return settleCam(page)
}
async function gJ() {
  const J = {}
  await sub('J0', async () => {
    J.wide = await jCard('f6j-wide', { x: 2000, y: 48, w: 800, h: 304 }) // 50%로 다 들어감
    J.small = await jCard('f6j-small', { x: 2000, y: 480, w: 480, h: 304 }) // 50%로 다 들어감(그보다 확대 안 함)
    J.tall = await jCard('f6j-tall', { x: 3000, y: 48, w: 480, h: 2400 }) // 50%면 세로가 안 들어감
    J.up = await jCard('f6j-up', { x: 300, y: -900, w: 480, h: 304 }) // 화면 위로 넘침(cam 0,0,1)
    J.down = await jCard('f6j-down', { x: 300, y: 1200, w: 480, h: 304 }) // 화면 아래로 넘침
    J.vis = await jCard('f6j-vis', { x: 1050, y: 10, w: 288, h: 240 }) // 위가 화면 10px = 0~24px 사이, 다 보임
    const cards = (await must('GET', `/boards/${S.hash}`)).cards
    await check('(준비) J 시험 카드 6장 만듦(크기 그대로)', Object.values(J).filter((c) => c.id).every((c) => { const g = cards.find((x) => x.id === c.id); return g && g.x === c.x && g.y === c.y && g.w === c.w && g.h === c.h }), Object.values(J).map((c) => [c.id, cards.find((x) => x.id === c.id)?.h]))
  })

  const fitStart = async (cam = '0,0,1') => {
    await goBoard(page, cam)
    return { h: await box(page, '[data-board-host]'), k0: await settleCam(page) }
  }

  // J1 영역 끌기(가로로 긴 영역, 0.5초 누르고 메뉴 쪽이 아닌 방향으로 끌기)
  await sub('J1', async () => {
    const { h, k0 } = await fitStart('0,0,0.6') // 맞춤 배율이 상한 125%(ZM1) 아래라야 옆 여백 12px
    await camOn()
    const a = { x: h.x + 300, y: h.y + 400 }, d = { x: 700, y: 100 }, b = { x: a.x + d.x, y: a.y + d.y }
    const k1 = await holdDrag(a, d)
    const f = areaFit(k0, k1, h, a, b)
    await shot(page, 'fit-area')
    await check('J1 영역 끌기(가로로 긴 영역 700x100): 영역 세로 가운데(아래 12px 뺀 칸, 2px)', Math.abs(f.offY) <= 2, { offY: f.offY, top: f.top })
    await check('J1 영역 왼쪽·오른쪽 여백 0px(2px)', near(f.sideL, 0, 2) && near(f.sideR, 0, 2), { sideL: f.sideL, sideR: f.sideR })
    await check('J1 배율 = min(125%, 폭 / 영역 폭, (높이 - 12) / 영역 높이)(1%)', near(k1.s, f.wantScale, f.wantScale * 0.01), { s: k1.s, want: f.wantScale })
    await check('(추가) J1 영역이 화면 안·[이전] 활성', f.inside && (await camUi()).back === true, { inside: f.inside, ...f })
  })

  // J2 영역 끌기(세로로 긴 영역, [영역] 단추)
  await sub('J2', async () => {
    const { h, k0 } = await fitStart('0,0,0.6') // 맞춤 배율이 상한 125%(ZM1) 아래라야 아래 여백 12px
    await camOn()
    await page.locator('[data-cam-area]').click()
    await sleep(150)
    const a = { x: h.x + 300, y: h.y + 100 }, d = { x: 150, y: 600 }, b = { x: a.x + d.x, y: a.y + d.y }
    const k1 = await drag(page, a, d)
    const f = areaFit(k0, k1, h, a, b)
    await check('J2 영역 끌기(세로로 긴 영역 150x600): 영역 위 = 화면 0px(2px)·세로 가운데(2px)', Math.abs(f.top) <= 2 && Math.abs(f.offY) <= 2, { top: f.top, offY: f.offY })
    await check('J2 영역 아래 여백 12px(2px)', near(f.bottom, 12, 2), { bottom: f.bottom, s: k1.s, want: f.wantScale })
    await check('J2 영역 가로 가운데(2px)', Math.abs(f.offX) <= 2, { offX: f.offX })
    await check('(추가) J2 배율 = 맞춤 식(1%)', near(k1.s, f.wantScale, f.wantScale * 0.01), { s: k1.s, want: f.wantScale })
  })

  // 머리 띠 두 번 누르기(HD1): 카드 화면 상자를 재서 비교
  const headFitCheck = async (name, c, { shrink }) => {
    const { h } = await fitStart(`${Math.round(100 - c.x * 0.6)},0,0.6`) // 카드 머리 띠가 화면 안(왼쪽에서 100px)
    const p = await headBlank(c.id)
    const k1 = await dblClickAt(p)
    const b = await box(page, item(c.id))
    const want = shrink ? (h.height - 32) / c.h : BZ
    const f = fitCenter(h, b, k1.s)
    await shot(page, `fit-${name.split(' ')[0]}`)
    await check(`${name}: 배율 ${shrink ? '= (높이 - 32) / 카드 높이' : '50%'}(0.5%)`, near(k1.s, want, 0.005), { s: k1.s, want, boxH: b.height, hostH: h.height })
    await check(`${name}: 아래 32px 뺀 화면 가운데(3px), 전체가 화면 안`, f.ok && b.y >= h.y - 1 && b.y + b.height <= h.y + h.height - 32 + 1, { off: f.off, top: b.y - h.y, bottom: h.y + h.height - b.y - b.height })
  }
  await sub('J3', async () => {
    await headFitCheck('J3a 작은 카드(480x304)', J.small, { shrink: false })
    await headFitCheck('J3b 넓은 카드(800x304)', J.wide, { shrink: false })
  })
  await sub('J4', async () => {
    await headFitCheck('J4 세로가 안 들어가는 카드(480x2400)', J.tall, { shrink: true })
  })

  // J5 이동 모드 숫자: n번째 카드를 화면 가운데로(배율 그대로, 안 고름). 모아 보기 목록 번호는 목록 카드에서 읽음
  await sub('J5', async () => {
    const digitOf = async (c) => {
      const root = (await must('GET', `/boards/${S.hash}`)).cards.find((x) => x.kind === 'root')
      const rows = await page.$$eval(`${item(root.id)} button:not([data-tab])`, (bs) => bs.map((b) => ({ n: b.querySelector('span')?.textContent ?? '', text: b.textContent ?? '' })))
      return { n: rows.find((r) => r.text.includes(c.name))?.n, rows }
    }
    await fitStart()
    const dg = {}
    for (const key of ['up', 'down', 'vis']) dg[key] = (await digitOf(J[key])).n
    info(`목록 번호: ${fmt(dg)}`)
    if (!Object.values(dg).every((n) => /^[1-9]$/.test(n ?? ''))) {
      await check('J5 (준비) 목록 카드에서 시험 카드 번호를 읽음', false, await digitOf(J.up))
      return
    }
    for (const key of ['up', 'down', 'vis']) {
      const { h, k0 } = await fitStart()
      await camOn()
      await page.keyboard.press(`Digit${dg[key]}`)
      await sleep(350)
      const k = await settleCam(page)
      const b = await box(page, item(J[key].id))
      const off = { x: b.x + b.width / 2 - (h.x + h.width / 2), y: b.y + b.height / 2 - (h.y + h.height / 2) }
      const picked = await selectedItems(), ui = await camUi()
      await check(`J5 이동 모드 숫자(${key}) = 그 카드가 화면 가운데(3px)·배율 그대로·안 고름·모드 유지`, Math.abs(off.x) <= 3 && Math.abs(off.y) <= 3 && near(k.s, k0.s, 0.001) && !picked.length && ui.pill && ui.panel, { off, s: [k0.s, k.s], selected: picked, ui })
    }
  })

  // J5b 간이 Alt+화살표: 기억이 없는 카드로 감 = 화면 가운데를 두고 기준 배율(BZ)로 + 화면 밖일 때만 보이는 만큼(위 0·아래 32)(KL5, 12-31). 출발 카드를 눌러 두고 방향을 줌
  await sub('J5b', async () => {
    const sel = async () => fmt(await selectedItems())
    const from = async (click) => {
      const r = await fitStart()
      await page.mouse.click(...Object.values(await click()))
      await sleep(500)
      await page.evaluate(() => document.activeElement?.blur())
      return { ...r, k0: await settleCam(page) }
    }
    const mid = (k0, h) => ({ s: BZ, tx: h.width / 2 - ((h.width / 2 - k0.tx) * BZ) / k0.s, ty: h.height / 2 - ((h.height / 2 - k0.ty) * BZ) / k0.s })
    const go = async (key) => {
      await altKey(page, key)
      await sleep(350)
      return settleCam(page)
    }
    // 위로 넘친 카드: 터미널에서 위
    let { h, k0 } = await from(termPoint)
    let k = await go('ArrowUp')
    let b = await box(page, item(J.up.id))
    await check('J5b Alt+↑ = 위로 넘친 카드를 고름: 카드 위 화면 0px(2px)·기준 배율', near(b.y - h.y, 0, 2) && near(k.s, BZ, 0.001) && (await sel()) === fmt([String(J.up.id)]), { top: b.y - h.y, s: [k0.s, k.s], sel: await sel() })
    await check('(추가) J5b 위로 넘친 카드: 가로는 화면 가운데를 둔 채(이미 보임)', near(k.tx, mid(k0, h).tx, 0.6), { tx: [k0.tx, k.tx], want: mid(k0, h).tx })
    // 아래로 넘친 카드: 터미널에서 아래
    ;({ h, k0 } = await from(termPoint))
    k = await go('ArrowDown')
    b = await box(page, item(J.down.id))
    await check('J5b Alt+↓ = 아래로 넘친 카드를 고름: 카드 아래 = 화면 아래에서 32px(2px)·기준 배율', near(h.y + h.height - (b.y + b.height), 32, 2) && near(k.s, BZ, 0.001) && (await sel()) === fmt([String(J.down.id)]), { bottomGap: h.y + h.height - (b.y + b.height), s: [k0.s, k.s], sel: await sel() })
    // 이미 다 보이는 카드(위가 10px): 폴더 카드(아래쪽 빈 몸통)에서 오른쪽
    ;({ h, k0 } = await from(() => dirBody()))
    const bv0 = await box(page, item(J.vis.id))
    k = await go('ArrowRight')
    const bv1 = await box(page, item(J.vis.id))
    await check('J5b Alt+→ = 이미 다 보이는 카드(위 10px)를 고름: 화면 가운데를 둔 기준 배율, 더 옮기지 않음', near(k.s, BZ, 0.001) && near(k.tx, mid(k0, h).tx, 0.6) && near(k.ty, mid(k0, h).ty, 0.6) && near(bv0.y - h.y, 10, 2) && (await sel()) === fmt([String(J.vis.id)]), { top: [bv0.y - h.y, bv1.y - h.y], cam: [k0, k], sel: await sel() })
  })

  // J6 전체 보기·위치 판 [전체](사용자 탁자 알약에는 [전체] 없음, 이동 모드 판 안에만) = 그전과 같음(사방 여백이 12px보다 큼)
  await sub('J6', async () => {
    // 지금 탁자는 목록 카드가 5000,5000이라 전체 보기가 최소 배율(20%)에 걸림 -> 시험 카드를 지우고 목록 카드를 가까이 옮겨 걸리지 않게 함
    for (const c of Object.values(J)) if (c.id) await api('DELETE', `/cards/${c.id}`)
    const root = (await must('GET', `/boards/${S.hash}`)).cards.find((c) => c.kind === 'root')
    await must('PATCH', `/cards/${root.id}`, { x: 900, y: 520 })
    // 맞춘 뒤 화면에 그려진 모든 카드의 합친 상자에서 사방 여백을 잼
    const margins = async (k, h) => {
      const r = await page.evaluate(() => {
        const rs = [...document.querySelectorAll('[data-board-item]')].map((e) => e.getBoundingClientRect())
        return { x0: Math.min(...rs.map((r) => r.left)), y0: Math.min(...rs.map((r) => r.top)), x1: Math.max(...rs.map((r) => r.right)), y1: Math.max(...rs.map((r) => r.bottom)), n: rs.length }
      })
      return { left: r.x0 - h.x, top: r.y0 - h.y, right: h.x + h.width - r.x1, bottom: h.y + h.height - r.y1, s: k.s, items: r.n }
    }
    const all = (m) => m.left > 12 && m.top > 12 && m.right > 12 && m.bottom > 12
    const { h, k0 } = await fitStart('0,0,1')
    await menuPick('전체 보기')
    const k1 = await settleCam(page)
    const m1 = await margins(k1, h)
    await check('J6 메뉴 "전체 보기" = 카메라 바뀜·사방 여백이 12px보다 큼(위 0 아님)', !sameCam(k0, k1) && all(m1), m1)
    await fitStart('0,0,1')
    await camOn()
    await page.waitForSelector('[data-spot-panel]', { timeout: 5000 })
    await page.locator('[data-spot-fit]').click()
    await sleep(300)
    const k2 = await settleCam(page)
    const m2 = await margins(k2, h)
    await check('J6 위치 판 "전체" = 카메라 바뀜·사방 여백이 12px보다 큼(위 0 아님)', !sameCam(k0, k2) && all(m2), m2)
    await page.locator('[data-spot-close]').click()
  })
}

// ---- K. 모드에 들어가면 포커스 해제(작업K, 2026-12-07 · MF1(모드 포커스) 2026-12-08, vault REF-camera-mode.md) ----
// 규칙: 기본 -> 이동·선택(알약 단추·메뉴·Alt 길게) = 포커스와 고른 카드(푸른 테두리)를 같이 풂 / 모드 -> 기본(Esc·끝내기 단추·메뉴) = PC는 아무것도 안 되돌림(카메라 그대로)
//       Alt 짧게·누르는 동안 일시 모드 = 포커스 그대로 / 선택 모드 안에서 입력칸에 준 포커스 = 나올 때 그대로 / 이동 모드 안에서 입력칸·터미널에 포커스를 주면 이동 모드 끝(위치 판)
// 고른 카드는 실제로 눌러야 생김(term.focus()만으로는 안 생김) -> pickTerm. 선택 모드 안의 테두리는 선택 모드에서 고른 것만 보여 줘서, 그 모드는 "끈 뒤" 검사가 판정
// 폰(키보드 열린 채 들어감 등)은 f6-cam.mjs "작업K 폰"이 봄. 선택 모드 "두 번 탭 뒤 옆으로 끌기"는 첫 누름이 바탕을 눌러 포커스가 원래 풀리므로 포커스 시험 대상 아님
const modeOf = (p = page) =>
  p.evaluate(() => ({ cam: !!document.querySelector('[data-cam-pill]'), sel: !!document.querySelector('[data-sel-pill]') }))
const isTerm = (f) => f.tag === 'TEXTAREA' && f.item === String(S.term)
const isBody = (f) => f.tag === 'BODY'
const camBtn = () => page.locator('[data-cam-toggle]').click()
const endBtn = (mode) => page.locator(`[data-${mode}-pill] [data-${mode}-toggle]`).click()
const NAME = { cam: '이동 모드', sel: '선택 모드' }

// 터미널을 실제로 누름 = 포커스 + 고른 카드
async function pickTerm(p = page) {
  const q = await termPoint(p)
  await p.mouse.click(q.x, q.y)
  await sleep(450) // 포커스 뒤 화면 따라가기(0.25초)까지
  await settleCam(p)
}
const onlyTerm = (s) => s.length === 1 && s[0] === String(S.term)
// 바탕을 크게 끌어 터미널을 화면 밖(위)으로. ok = 정말 밖(옛 동작처럼 포커스를 되돌리면 카메라가 터미널로 가는 자리)
// 선택 모드의 왼쪽 끌기는 고르기 사각형이라 화면 이동은 가운데 단추
async function moveOff() {
  await sleep(450) // 앞 바탕 누름과 두 번 탭으로 이어지지 않게
  const k0 = await settleCam(page)
  const k = await drag(page, await bgPoint(), { x: 0, y: -600 }, { button: (await modeOf()).sel ? 'middle' : 'left' })
  const h = await box(page, '[data-board-host]'), t = await box(page, item(S.term))
  return { k, ok: !sameCam(k0, k) && t.y + t.height <= h.y }
}
// 화면을 옮김 -> exit 로 끔 -> 0.8초 뒤: 아무것도 안 되돌아오고 카메라는 옮긴 자리
async function kOff(label, exit) {
  const away = await moveOff()
  await exit()
  await sleep(800)
  const off = await modeOf(), f = await focusInfo(), s = await selectedItems(), k = await camOf(page)
  await check(`${label}: 꺼짐 + 포커스 body + 고른 카드 없음 + 카메라는 모드에서 옮긴 자리 그대로(0.8초 뒤)`, away.ok && !off.cam && !off.sel && isBody(f) && !s.length && sameCam(away.k, k), { movedOff: away.ok, off, f, selected: s, cam: [away.k, k] })
}

// 터미널을 누름 -> enter 로 mode 켬(포커스·고른 카드 해제) -> 화면을 옮김 -> exit 로 끔
async function kRun(label, mode, enter, exit) {
  await goBoard()
  await pickTerm()
  const f0 = await focusInfo(), s0 = await selectedItems()
  await enter()
  await sleep(300)
  const on = await modeOf(), f1 = await focusInfo(), s1 = await selectedItems()
  const other = mode === 'cam' ? 'sel' : 'cam'
  await check(`K ${label}: 켜짐(${NAME[mode]}) + 포커스 풀림(body) + 고른 카드 없음`, isTerm(f0) && onlyTerm(s0) && on[mode] && !on[other] && isBody(f1) && !s1.length, { f0, s0, on, f1, s1 })
  await kOff(`K ${label}`, exit)
}

async function gK() {
  const EXIT = {
    Esc: () => page.keyboard.press('Escape'),
    '끝내기 단추': (mode) => endBtn(mode),
    '바탕 메뉴': (mode) => menuPick(`${NAME[mode]} 끝내기`),
  }
  await sub('K1', async () => {
    await kRun('알약 [이동] 단추 -> Esc', 'cam', camBtn, EXIT.Esc)
    await kRun('알약 [이동] 단추 -> 끝내기 단추', 'cam', camBtn, () => EXIT['끝내기 단추']('cam'))
    await kRun('알약 [이동] 단추 -> 바탕 메뉴 끝내기', 'cam', camBtn, () => EXIT['바탕 메뉴']('cam'))
  })
  await sub('K2', async () => {
    await kRun('바탕 메뉴 이동 모드 -> Esc', 'cam', () => menuPick('이동 모드'), EXIT.Esc)
    await kRun('바탕 메뉴 이동 모드 -> 끝내기 단추', 'cam', () => menuPick('이동 모드'), () => EXIT['끝내기 단추']('cam'))
  })
  await sub('K3', async () => {
    await kRun('바탕 메뉴 선택 모드 -> Esc', 'sel', () => menuPick('선택 모드'), EXIT.Esc)
    await kRun('바탕 메뉴 선택 모드 -> 끝내기 단추', 'sel', () => menuPick('선택 모드'), () => EXIT['끝내기 단추']('sel'))
    await kRun('바탕 메뉴 선택 모드 -> 바탕 메뉴 끝내기', 'sel', () => menuPick('선택 모드'), () => EXIT['바탕 메뉴']('sel'))
  })

  // 이동 <-> 선택으로 바로 바꿔도 그대로 풀려 있고, 기본으로 오면 PC는 안 되돌림
  await sub('K4', async () => {
    for (const [from, to, enter] of [['cam', 'sel', camBtn], ['sel', 'cam', () => menuPick('선택 모드')]]) {
      await goBoard()
      await pickTerm()
      await enter()
      await sleep(300)
      const f1 = await focusInfo(), m1 = await modeOf()
      await waitFor(async () => (await page.locator('[data-row]').count()) === 0, 3000) // 앞 메뉴가 사라지는 중이면 같은 이름 줄이 둘 잡힘
      await menuPick(NAME[to])
      await sleep(300)
      const f2 = await focusInfo(), m2 = await modeOf(), s2 = await selectedItems()
      const label = `K4 ${NAME[from]} -> 메뉴로 ${NAME[to]}로 바꿈`
      await check(`${label}: 바꾸는 동안 포커스 body·고른 카드 없음`, m1[from] && m2[to] && !m2[from] && isBody(f1) && isBody(f2) && !s2.length, { f1, f2, s2, m1, m2 })
      await kOff(`${label} -> Esc`, EXIT.Esc)
    }
  })

  // Alt: 짧게(게이지 다 차기 전)·누르는 동안 일시 모드 = 포커스·고른 카드 그대로 / 길게(게이지 다 참) = 모드 켜짐 + 둘 다 해제, Esc = 안 되돌림
  await subAlt('K5', async () => {
    await goBoard()
    await pickTerm()
    await page.keyboard.down('Alt')
    await sleep(300)
    const mid = { f: await focusInfo(), ui: await altUi() }
    await page.keyboard.up('Alt')
    await sleep(250)
    const after = { f: await focusInfo(), ui: await altUi(), s: await selectedItems() }
    await check('K5 터미널 포커스 + Alt 0.3초(게이지 다 차기 전 뗌) = 게이지만 뜨고 포커스·고른 카드 그대로, 모드 없음', mid.ui.gauge === 'cam' && isTerm(mid.f) && isTerm(after.f) && onlyTerm(after.s) && altOff(after.ui), { mid, after })

    await goBoard()
    await pickTerm()
    let during
    await drag(page, await termPoint(), { x: 100, y: 0 }, { alt: true, during: async () => (during = { f: await focusInfo(), ui: await altUi(), s: await selectedItems() }) })
    const f2 = await focusInfo(), ui2 = await altUi(), s2 = await selectedItems()
    await check('K5 터미널 포커스 + Alt 누른 채 끌기(간이 이동 모드) = 끄는 동안·뗀 뒤 포커스·고른 카드 그대로', during.ui.pill && isTerm(during.f) && onlyTerm(during.s) && isTerm(f2) && onlyTerm(s2) && altOff(ui2), { during, after: { f2, s2, ui2 } })

    await goBoard()
    await pickTerm()
    await page.keyboard.down('Alt')
    await sleep(950)
    const fired = { f: await focusInfo(), m: await modeOf() }
    await page.keyboard.up('Alt')
    await sleep(250)
    const kept = { f: await focusInfo(), m: await modeOf(), s: await selectedItems() }
    await check('K5 터미널 포커스 + Alt 0.95초(게이지 다 참) = 이동 모드 켜짐 + 포커스 풀림(body)·고른 카드 없음, 떼도 그대로', fired.m.cam && isBody(fired.f) && kept.m.cam && isBody(kept.f) && !kept.s.length, { fired, kept })
    await kOff('K5 그 모드에서 Esc', EXIT.Esc)
  })

  // 모드 안에서 입력칸에 포커스를 줌: 선택 모드 = 모드 그대로(그 칸이 Esc를 받음) / 이동 모드 = 판이 닫힘 = 모드 끝. 어느 쪽이든 포커스를 터미널로 안 되돌림
  await sub('K6', async () => {
    const mkInput = () =>
      page.evaluate(() => {
        const i = document.createElement('input')
        i.id = 'f6k-input'
        document.body.appendChild(i)
        i.focus()
      })
    const inputFocused = () => page.evaluate(() => document.activeElement?.id === 'f6k-input')
    await goBoard()
    await pickTerm()
    await menuPick('선택 모드')
    await sleep(300)
    await mkInput()
    await sleep(100)
    await page.keyboard.press('Escape')
    await sleep(300)
    const still = await modeOf(), keptInput = await inputFocused()
    await check('K6 선택 모드 안에서 입력칸에 포커스 + Esc = 그 칸이 받아 모드 그대로', still.sel && keptInput, { still, keptInput })
    await endBtn('sel')
    await sleep(400)
    const off = await modeOf(), f = await focusInfo(), onInput = await inputFocused(), s = await selectedItems()
    await check('K6 그 뒤 끝내기 단추 = 꺼짐 + 포커스는 그 입력칸 그대로(터미널로 안 되돌림)·고른 카드 없음', !off.cam && !off.sel && onInput && !isTerm(f) && !s.length, { off, f, onInput, selected: s })
    await page.evaluate(() => document.getElementById('f6k-input')?.remove())

    await goBoard()
    await pickTerm()
    await camBtn()
    await sleep(300)
    await mkInput()
    await sleep(500)
    const c1 = await camUi(), in1 = await inputFocused(), s1 = await selectedItems()
    await check('K6 이동 모드 안에서 입력칸에 포커스 = 이동 모드 끝(알약·테두리·판 없음) + 포커스는 그 입력칸·고른 카드 없음', !c1.pill && !c1.frame && !c1.panel && in1 && !s1.length, { ui: c1, onInput: in1, selected: s1 })
    await page.evaluate(() => document.getElementById('f6k-input')?.remove())
    // 터미널에 직접 포커스(프로그램으로)도 같음
    await goBoard()
    await camOn()
    await focusTerm()
    await sleep(500)
    const t1 = await camUi(), tf = await focusInfo()
    await check('(추가) K6 이동 모드 안에서 터미널에 포커스를 주면 이동 모드 끝 + 포커스는 터미널 그대로', !t1.pill && !t1.panel && isTerm(tf), { t1, tf })
  })

  // 사용자 신고 그대로(12-08): 터미널에 포커스 -> 이동 모드로 화면을 옮김 -> 끔 -> 터미널로 튀면 안 됨
  await sub('K7', async () => {
    await goBoard()
    await pickTerm()
    const f0 = await focusInfo(), s0 = await selectedItems()
    await camBtn()
    await sleep(300)
    const away = await moveOff()
    const m = await modeOf()
    await check('K7(옮긴 뒤 안 튐) (준비) 터미널 클릭 -> 이동 모드 -> 바탕을 크게 끌어 터미널이 화면 밖', isTerm(f0) && onlyTerm(s0) && m.cam && away.ok, { f0, s0, m, movedOff: away.ok, cam: away.k })
    await endBtn('cam')
    await sleep(800)
    const k = await camOf(page), f = await focusInfo(), s = await selectedItems(), off = await modeOf()
    await check('K7(옮긴 뒤 안 튐) 끝내기 -> 0.8초 뒤 카메라 = 끝내기 직전 그대로(터미널로 안 감) + 포커스 body + 고른 카드 없음', !off.cam && !off.sel && sameCam(away.k, k) && isBody(f) && !s.length, { before: away.k, after: k, f, selected: s })
    await focusTerm()
    await sleep(800)
    const k2 = await settleCam(page)
    await check('(대조) K7 이 자리에서 터미널에 포커스를 주면 카메라가 터미널로 감(위 검사가 옛 동작을 잡는 자리)', !sameCam(k, k2), { before: k, after: k2 })
  })
}

// ---- 실행 ----
// ---- P. 판정 거리 경계(DECIDE_PX 16, 2026-12-08): D1 누르고 있기 뒤 첫 방향(HP 12-18, 예전 두 번 탭 끌기) · D2 두 손가락. 15px = 아직 아무것도 안 함. 두 번 탭 끌기는 8px 넘으면 바로 확대(16px 기다림 없음) ----
async function gP() {
  const ctx = await browser.newContext({ viewport: VIEW, hasTouch: true, storageState: await context.storageState() })
  try {
    const tp = await ctx.newPage()
    tp.setDefaultTimeout(15000)
    tp.on('pageerror', (e) => errors.push('pageerror(touch): ' + e.message))
    const cdp = await ctx.newCDPSession(tp)
    const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })

    // 두 번 누르고(dbl) 또는 0.5초 누르고(hold) 쥔 채로 둠: move(점) = 앞 자리에서 3걸음, up() = 뗌. hold = 메뉴가 뜬 쪽에 따라 x를 뒤집는 sx를 정함(메뉴가 옆 오른쪽이면 -1)
    const hand = (kind, p, from) => {
      let cur = from
      const down = () => (kind === '터치' ? send('touchStart', { ...from, id: 0 }) : p.mouse.down())
      const up = () => (kind === '터치' ? send('touchEnd') : p.mouse.up())
      const me = {
        sx: 1,
        async hold() {
          if (kind !== '터치') await p.mouse.move(from.x, from.y)
          await down()
          await sleep(520)
          const a = await aimPoint(p, from, { x: 1, y: 0 })
          me.sx = Math.sign(a.x - from.x) || 1
        },
        async dbl() {
          if (kind !== '터치') await p.mouse.move(from.x, from.y)
          await down()
          await sleep(30)
          await up()
          await sleep(80)
          await down()
        },
        async move(d) {
          const a = cur, b = { x: from.x + me.sx * d.x, y: from.y + d.y }
          for (let i = 1; i <= 3; i++) {
            const q = { x: a.x + ((b.x - a.x) * i) / 3, y: a.y + ((b.y - a.y) * i) / 3 }
            await (kind === '터치' ? send('touchMove', { ...q, id: 0 }) : p.mouse.move(q.x, q.y))
            await sleep(16)
          }
          cur = b
          await sleep(120) // 마지막 움직임이 그려진 뒤 읽음
        },
        up,
      }
      return me
    }
    const state = async (p) => ({ cam: await camOf(p), area: await p.evaluate(() => document.querySelector('[data-board-area]')?.getAttribute('data-board-area') ?? null), seen: await areaSeen(p), sel: (await p.locator('[data-sel-pill]').count()) > 0 })

    for (const mode of ['이동 모드', '기본 모드']) {
      for (const kind of ['마우스', '터치']) {
        const p = kind === '터치' ? tp : page
        const label = `D1(누르고 있기 뒤 15px) ${mode} ${kind}`
        const cam = mode === '이동 모드'
        const start = async (at, how = 'dbl') => {
          const k = await goBoard(p, at)
          const k0 = cam ? await camOn(p, kind === '터치') : k
          await sleep(450) // 앞 누름과 두 번 탭으로 이어지지 않게
          await watchArea(p)
          const from = await bgPoint(p)
          const h = hand(kind, p, from)
          await h[how]()
          return { k0, from, h }
        }
        await sub(label, async () => {
          const { k0, from, h } = await start(undefined, 'hold')
          await h.move({ x: 15, y: 0 })
          const a = await state(p)
          await check(`${label}: 0.5초 누른 뒤 옆으로 15px = 방향 아직 안 정함(사각형 없음)·카메라 그대로·모드 변화 없음`, a.area === null && a.seen === 0 && sameCam(k0, a.cam) && !a.sel, a)
          await h.move(AREA_D)
          const b = await state(p), r = await areaBox(p)
          await check(`${label}: 이어서 옆으로 더 가면 사각형(${cam ? '영역' : '고르기'}, 누른 곳부터)·카메라 그대로`, b.area === (cam ? '' : 'pick') && rectIs(r, from, { x: h.sx * AREA_D.x, y: AREA_D.y }) && sameCam(k0, b.cam), { area: b.area, box: r, from, sx: h.sx })
          await h.up()
          await sleep(300)
        })
        await sub(`(추가) ${label} 아래`, async () => {
          const { k0, h } = await start('0,0,0.6') // 50px(1.65배)가 상한 125%(ZM1)에 안 걸리게
          await h.move({ x: 0, y: 15 })
          const a = await state(p)
          await check(`(추가) ${label.replace('누르고 있기 뒤', '두 번 탭')}: 아래로 15px = 바로 확대(HP: 8px 넘으면 16px 기다림 없이, ${Math.exp(0.15 * (kind === '마우스' ? SENS : 1)).toFixed(3)}배)·사각형 없음`, near(a.cam.s / k0.s, Math.exp(0.15 * (kind === '마우스' ? SENS : 1)), 0.02) && a.seen === 0, { ratio: a.cam.s / k0.s, seen: a.seen })
          await h.move({ x: 0, y: 50 })
          const b = await state(p)
          const want = Math.exp(0.5 * (kind === '마우스' ? SENS : 1)) // PC만 절반
          await check(`(추가) ${label.replace('누르고 있기 뒤', '두 번 탭')}: 이어서 50px까지 = 누른 곳부터의 거리만큼 확대(${want.toFixed(3)}배), 사각형 없음`, near(b.cam.s / k0.s, want, want * 0.03) && b.seen === 0, { ratio: b.cam.s / k0.s, areaSeen: b.seen })
          await h.up()
          await sleep(300)
        })
      }
    }

    // D2: 두 손가락(간격 100px)
    const two = async (cam) => {
      const k0 = await goBoard(tp, cam)
      await sleep(450)
      const c = await bgPoint(tp, 400, 650)
      const a = { x: c.x - 50, y: c.y }, b = { x: c.x + 50, y: c.y }
      const move = async (da, db) => {
        await send('touchMove', { x: a.x + da.x, y: a.y + da.y, id: 0 }, { x: b.x + db.x, y: b.y + db.y, id: 1 })
        await sleep(30)
      }
      await send('touchStart', { ...a, id: 0 })
      await sleep(30)
      await send('touchStart', { ...a, id: 0 }, { ...b, id: 1 })
      await sleep(30)
      return { k0, a, b, move }
    }
    const lift = async () => {
      await sleep(220) // 멈춘 뒤 뗌 = 관성 없음
      await send('touchEnd')
      await sleep(150)
    }
    const read = async () => {
      await sleep(120)
      return camOf(tp)
    }
    await sub('D2(두 손가락 15px)', async () => {
      const { k0, move } = await two()
      for (const x of [5, 10, 15]) await move({ x, y: 0 }, { x, y: 0 })
      const k1 = await read()
      await check('D2(두 손가락 15px): 나란히 15px = 화면 그대로', sameCam(k0, k1), delta(k0, k1))
      await move({ x: 20, y: 0 }, { x: 20, y: 0 })
      const k2 = await read(), d2 = delta(k0, k2)
      await check('D2(두 손가락 15px): 20px가 되는 순간 시작부터의 20px를 한 번에 따라옴(배율 그대로)', near(d2.dx, 20, 1) && near(d2.dy, 0, 1) && near(d2.ds, 0, 0.001), d2)
      for (const x of [40, 60]) await move({ x, y: 0 }, { x, y: 0 })
      const k3 = await read(), d3 = delta(k0, k3)
      await lift()
      await check('D2(두 손가락 15px): 이어서 60px까지 = 화면 이동 60px', near(d3.dx, 60, 1) && near(d3.dy, 0, 1) && near(d3.ds, 0, 0.001), d3)
    })
    await sub('(추가) D2 벌리기', async () => {
      const { k0, move } = await two('0,0,0.6') // 1.2배가 100%(DZ)를 안 지나게
      await move({ x: -3, y: 0 }, { x: 4, y: 0 })
      await move({ x: -7, y: 0 }, { x: 8, y: 0 })
      const k1 = await read()
      await check('(추가) D2 벌리기: 거리 +15px = 화면 그대로', sameCam(k0, k1), delta(k0, k1))
      await move({ x: -10, y: 0 }, { x: 10, y: 0 })
      const k2 = await read()
      await lift()
      await check('(추가) D2 벌리기: 거리 +20px가 되는 순간 시작 거리 기준 배율(1.2배)', near(k2.s / k0.s, 1.2, 0.01), { ratio: k2.s / k0.s })
    })
  } finally {
    await ctx.close()
    focus = page
  }
}

// ---- WP. 휠 카메라 이동(12-18): Ctrl 없는 휠 = 카메라 이동, 고른 카드 위만 카드 안, Ctrl+휠 = 예전 확대 ----
const pickedCards = () => page.evaluate(() => [...document.querySelectorAll('[data-board-item][data-board-sel]')].map((e) => e.getAttribute('data-board-item')))
// 쉰 뒤 한 번 굴림(이동 1배). key = 누른 채 굴릴 보조 키
async function roll(p, dx, dy, key = '') {
  await page.mouse.move(p.x, p.y)
  await sleep(REST)
  if (key) await page.keyboard.down(key)
  await page.mouse.wheel(dx, dy)
  await sleep(250)
  if (key) await page.keyboard.up(key)
  return settleCam(page)
}
const headPoint = async (id) => at(await box(page, `${item(id)} [data-card-head]`), 0.3, 0.5)
async function pickAt(p, id) {
  await sleep(350) // 앞 탭과 두 번 누름이 되지 않게
  await page.mouse.click(p.x, p.y)
  return !!(await waitFor(async () => (await pickedCards()).join() === String(id), 3000))
}
async function unpick() {
  await sleep(350)
  const p = await bgPoint()
  await page.mouse.click(p.x, p.y)
  return !!(await waitFor(async () => !(await pickedCards()).length, 3000))
}
// 카드 안에서 실제로 넘치는 스크롤 칸(자리·값). top을 주면 먼저 그 값으로
const scroller = (id, top) =>
  page.evaluate(
    ([id, top]) => {
      const sc = [...document.querySelectorAll(`[data-board-item="${id}"] [data-board-scroll]`)].find((e) => e.scrollHeight > e.clientHeight + 1)
      if (!sc) return null
      if (top !== null) sc.scrollTop = top
      const r = sc.getBoundingClientRect()
      return { top: sc.scrollTop, max: sc.scrollHeight - sc.clientHeight, x: r.x + r.width / 2, y: r.y + r.height / 2 }
    },
    [id, top ?? null],
  )
async function gWP() {
  const stamp = Date.now()
  const folder = (await must('POST', '/nodes', { kind: 'FOLDER', name: `f6g-wp-${stamp}` })).id
  const kids = []
  for (let i = 0; i < 40; i++) kids.push((await must('POST', '/nodes', { kind: 'FOLDER', name: `wp-${String(i).padStart(2, '0')}`, parentId: folder })).id)
  const tall = (await must('POST', `/boards/${S.hash}/cards`, { kind: 'folder', nodeId: folder })).id
  await must('PATCH', `/cards/${tall}`, { x: 816, y: 496, w: 400, h: 304 })
  const go = async (cam) => {
    await goBoard(page, cam)
    await page.waitForSelector(`${item(tall)} [data-dir-cell]`)
    return settleCam(page)
  }
  try {
    await sub('WP1', async () => {
      const k0 = await go()
      const under = await hit(page, await bgPoint())
      const k1 = await roll(await bgPoint(), 0, NOTCH)
      await check('WP1 바탕 휠 아래 한 칸(100) = ty -32(±2)·배율 그대로', under.item === null && !under.ui && panned(k0, k1, 0, -NOTCH * PAN), delta(k0, k1))
      const k2 = await roll(await bgPoint(), 0, -NOTCH)
      await check('WP1 바탕 휠 위로 한 칸 = ty +32', panned(k1, k2, 0, NOTCH * PAN), delta(k1, k2))
      const k3 = await roll(await bgPoint(), NOTCH, 0)
      await check('WP1 deltaX 100 = tx -32', panned(k2, k3, -NOTCH * PAN, 0), delta(k2, k3))
      const url = await waitFor(async () => {
        const [x, y, z] = (new URL(page.url()).searchParams.get('cam') ?? '').split(',').map(Number)
        return near(x, k3.tx, 1) && near(y, k3.ty, 1) && near(z, k3.s, 0.001)
      }, 3000)
      await check('(추가) WP1 휠로 옮긴 카메라가 주소 ?cam= 에 남음', !!url, { url: new URL(page.url()).search, cam: k3 })
    })
    await sub('WP2', async () => {
      const k0 = await go()
      const r = await page.evaluate(
        async ({ x, y }) => {
          const w = document.querySelector('[data-board-world]')
          const ty = () => new DOMMatrixReadOnly(getComputedStyle(w).transform).f
          const t = document.elementFromPoint(x, y)
          const steps = [], times = []
          const start = ty()
          let total = 0
          for (const dy of [100, 100, 100, 100, 100, 100, -100]) {
            const a = ty()
            const e = new WheelEvent('wheel', { deltaY: dy, clientX: x, clientY: y, bubbles: true, cancelable: true })
            t.dispatchEvent(e)
            times.push(e.timeStamp)
            await new Promise((res) => setTimeout(res, 30))
            steps.push(a - ty())
            if (steps.length === 6) total = start - ty()
          }
          return { steps, total, gaps: times.slice(1).map((v, i) => Math.round(v - times[i])) }
        },
        await bgPoint(),
      )
      const k1 = await settleCam(page)
      await check('WP2 빠르게 6칸(30ms 간격) = 마지막 칸 이동 > 64px(가속), 배율 그대로', r.steps[5] > 200 * PAN && near(r.steps[0], 100 * PAN, 2) && r.total > 1000 * PAN && near(k1.s, k0.s, 0.001), r)
      await check('(추가) WP2 이어서 바로 반대 방향 한 칸 = 다시 1배(32px)', near(r.steps[6], -100 * PAN, 2), r)
    })
    await sub('WP3', async () => {
      await go()
      const before = await termState(page, S.uid)
      let k0 = await camOf(page)
      let k1 = await roll(await termPoint(), 0, -NOTCH)
      let after = await termState(page, S.uid)
      await check('WP3 고르지 않은 터미널 위 휠 위로 = 카메라 이동, 터미널 기록 그대로, 안 골라짐', panned(k0, k1, 0, NOTCH * PAN) && after.vy === before.vy && !(await pickedCards()).length, { ...delta(k0, k1), viewportY: [before.vy, after.vy] })
      k0 = k1
      k1 = await roll(await termPoint(), NOTCH, 0)
      await check('WP3 고르지 않은 터미널 위 deltaX = 카메라 가로 이동', panned(k0, k1, -NOTCH * PAN, 0), delta(k0, k1))
    })
    await sub('WP4', async () => {
      await go()
      await check('(준비) WP4 터미널 몸통 누름 = 골라짐(푸른 테두리)', await pickAt(await termPoint(), S.term), { sel: await pickedCards() })
      const b0 = await termState(page, S.uid), k0 = await settleCam(page)
      let k1 = await roll(await termPoint(), 0, -3 * NOTCH)
      const up = await termState(page, S.uid)
      await check('WP4 고른 터미널 위 휠 위로 = 기록이 올라감, 카메라 그대로', up.vy < b0.vy && sameCam(k0, k1), { viewportY: [b0.vy, up.vy], ...delta(k0, k1) })
      k1 = await roll(await termPoint(), 0, 30 * NOTCH)
      const bottom = await termState(page, S.uid)
      await check('WP4 고른 터미널 위 휠 아래로 = 맨 아래까지, 카메라 그대로', bottom.vy === b0.vy && sameCam(k0, k1), { viewportY: [up.vy, bottom.vy], ...delta(k0, k1) })
      k1 = await roll(await termPoint(), 0, 3 * NOTCH)
      await check('WP4 고른 터미널 맨 아래에서 더 아래로 = 아무 일 없음(카메라·배율 그대로)', sameCam(k0, k1) && (await termState(page, S.uid)).vy === b0.vy, delta(k0, k1))
      await page.evaluate((u) => window.__term.handleOf(u).term.scrollToTop(), S.uid)
      await sleep(300)
      k1 = await roll(await termPoint(), 0, -3 * NOTCH)
      await check('WP4 고른 터미널 맨 위에서 더 위로 = 아무 일 없음', sameCam(k0, k1) && (await termState(page, S.uid)).vy === 0, delta(k0, k1))
      k1 = await roll(await termPoint(), 3 * NOTCH, 0)
      await check('(추가) WP4 고른 터미널 위 deltaX = 카메라 그대로', sameCam(k0, k1), delta(k0, k1))
      const off = await unpick()
      const k2 = await settleCam(page)
      const k3 = await roll(await termPoint(), 0, NOTCH)
      await check('(추가) WP4 바탕 탭으로 풀면 같은 터미널 위 휠 = 카메라 이동', off && panned(k2, k3, 0, -NOTCH * PAN), { off, ...delta(k2, k3) })
    })
    await sub('WP5', async () => {
      const k0 = await go()
      const s0 = await scroller(tall)
      await check('(준비) WP5 폴더 카드에 넘치는 스크롤 칸', !!s0 && s0.max > NOTCH && s0.top === 0, s0)
      const k1 = await roll(s0, 0, NOTCH)
      const s1 = await scroller(tall)
      await check('WP5 고르지 않은 스크롤 칸 위 휠 = 카메라 이동, scrollTop 그대로', panned(k0, k1, 0, -NOTCH * PAN) && s1.top === 0, { ...delta(k0, k1), top: s1.top })
    })
    await sub('WP6', async () => {
      await go()
      await check('(준비) WP6 폴더 카드 머리 띠 누름 = 골라짐', await pickAt(await headPoint(tall), tall), { sel: await pickedCards() })
      const k0 = await settleCam(page)
      let k1 = await roll(await scroller(tall), 0, NOTCH)
      let sc = await scroller(tall)
      await check('WP6 고른 스크롤 칸 위 휠 = scrollTop 바뀜, 카메라 그대로', sc.top > 0 && sameCam(k0, k1), { top: sc.top, ...delta(k0, k1) })
      await scroller(tall, 100000)
      k1 = await roll(await scroller(tall), 0, NOTCH)
      sc = await scroller(tall)
      await check('WP6 고른 카드 맨 끝에서 더 = 카메라·배율 그대로', near(sc.top, sc.max, 1) && sameCam(k0, k1), { top: sc.top, max: sc.max, ...delta(k0, k1) })
      await scroller(tall, 0)
      k1 = await roll(await scroller(tall), 0, -NOTCH)
      await check('WP6 고른 카드 맨 위에서 더 위로 = 카메라·배율 그대로', (await scroller(tall)).top === 0 && sameCam(k0, k1), delta(k0, k1))
      k1 = await roll(await headPoint(tall), 0, NOTCH)
      await check('(추가) WP6 고른 카드의 스크롤 칸 밖(머리 띠) 휠 = 아무 일 없음', (await scroller(tall)).top === 0 && sameCam(k0, k1), delta(k0, k1))
      const before = await termState(page, S.uid)
      k1 = await roll(await termPoint(), 0, -NOTCH)
      await check('(추가) WP6 다른 카드가 골라진 동안 고르지 않은 터미널 위 = 카메라 이동', panned(k0, k1, 0, NOTCH * PAN) && (await termState(page, S.uid)).vy === before.vy, delta(k0, k1))
    })
    await sub('WP7', async () => {
      await go()
      await pickAt(await headPoint(tall), tall)
      const k0 = await settleCam(page)
      const k1 = await roll(await scroller(tall), 0, NOTCH, 'Alt')
      await check('WP7 Alt+휠 = 고른 카드의 스크롤 칸 위여도 카메라 이동, scrollTop 그대로, 고름 유지', panned(k0, k1, 0, -NOTCH * PAN) && (await scroller(tall)).top === 0 && (await pickedCards()).join() === String(tall), { ...delta(k0, k1), sel: await pickedCards() })
    })
    await sub('WP8', async () => {
      await go()
      await pickAt(await termPoint(), S.term)
      const k0 = await camOn()
      await check('WP8 이동 모드에 들어가면 고름 풀림', !(await pickedCards()).length, { sel: await pickedCards() })
      const before = await termState(page, S.uid)
      const k1 = await roll(await termPoint(), 0, -NOTCH)
      await check('WP8 이동 모드: 고른 카드 없이 터미널 위 휠 = 카메라 이동, 기록 그대로', panned(k0, k1, 0, NOTCH * PAN) && (await termState(page, S.uid)).vy === before.vy, delta(k0, k1))
      const k2 = await roll(await scroller(tall), 0, NOTCH)
      await check('WP8 이동 모드: 스크롤 칸 위 휠 = 카메라 이동, scrollTop 그대로', panned(k1, k2, 0, -NOTCH * PAN) && (await scroller(tall)).top === 0, delta(k1, k2))
    })
    await sub('WP9', async () => {
      await go()
      await pickAt(await termPoint(), S.term)
      await sleep(350)
      await menuPick('선택 모드')
      const on = await page.locator('[data-board-cam]').count()
      const k0 = await settleCam(page), before = await termState(page, S.uid)
      const k1 = await roll(await termPoint(), 0, -NOTCH)
      await check('(추가) WP9 선택 모드: 고름 풀림, 카드 위 휠 = 카메라 이동·기록 그대로', !(await pickedCards()).length && panned(k0, k1, 0, NOTCH * PAN) && (await termState(page, S.uid)).vy === before.vy, { boardCam: on, sel: await pickedCards(), ...delta(k0, k1) })
    })
    await sub('WP10', async () => {
      await go('0,0,0.8')
      let k0 = await camOf(page)
      let k1 = await roll(await bgPoint(), 0, NOTCH, 'Control')
      await check(`WP10 Ctrl+휠 아래 한 칸 = 1/${x3(SLOW)}배(PC 감도)`, near(k1.s / k0.s, 1 / SLOW, 0.01), { ratio: k1.s / k0.s })
      k0 = k1
      k1 = await roll(await bgPoint(), 0, 10, 'Control')
      await check(`WP10 Ctrl+deltaY 10(터치패드 핀치) = ${x3(Math.exp(-0.1 * SENS))}배(PC 감도)`, near(k1.s / k0.s, Math.exp(-0.1 * SENS), 0.002), { ratio: k1.s / k0.s })
      await go('0,0,0.8')
      await pickAt(await headPoint(tall), tall)
      k0 = await settleCam(page)
      k1 = await roll(await scroller(tall), 0, -NOTCH, 'Control')
      await check(`WP10 고른 카드의 스크롤 칸 위 Ctrl+휠 = 확대(${x3(SLOW)}), scrollTop 그대로`, near(k1.s / k0.s, SLOW, 0.012) && (await scroller(tall)).top === 0, { ratio: k1.s / k0.s })
      await go('0,0,0.8')
      await pickAt(await termPoint(), S.term)
      const before = await termState(page, S.uid)
      k0 = await settleCam(page)
      k1 = await roll(await termPoint(), 0, NOTCH, 'Control')
      await check(`WP10 고른 터미널 위 Ctrl+휠 = 축소(1/${x3(SLOW)}), 기록 그대로`, near(k1.s / k0.s, 1 / SLOW, 0.01) && (await termState(page, S.uid)).vy === before.vy, { ratio: k1.s / k0.s })
    })
    await sub('WP11', async () => {
      // 약속 밖: 끌기 관성 중에 휠을 굴리면 관성이 멈추나(Ctrl+휠 = 확대는 관성을 멈춤) — 재기만 함
      for (const [name, key] of [['휠', ''], ['Ctrl+휠', 'Control']]) {
        await go('0,0,0.8')
        const p = await bgPoint()
        await page.mouse.move(p.x, p.y)
        await page.mouse.down()
        for (let i = 1; i <= 8; i++) {
          await page.mouse.move(p.x + 40 * i, p.y)
          await sleep(10)
        }
        await page.mouse.up()
        await sleep(30)
        if (key) await page.keyboard.down(key)
        await page.mouse.wheel(0, 40)
        if (key) await page.keyboard.up(key)
        await sleep(60)
        const a = await camOf(page)
        await sleep(300)
        const b = await camOf(page)
        info(`WP11(약속 밖) 관성 중 ${name}: 휠 60ms 뒤 -> 360ms 뒤 tx ${a.tx.toFixed(0)} -> ${b.tx.toFixed(0)} (${Math.abs(b.tx - a.tx) > 5 ? '관성 계속' : '멈춤'})`)
      }
    })
    await sub('WP12', async () => {
      await page.goto(`${BASE}/admin`)
      await page.waitForSelector('[data-board-host] [data-board-item] [data-card-head]', { timeout: 30000 })
      await sleep(800)
      const free = () =>
        page.evaluate(() => {
          for (let y = innerHeight - 120; y > 90; y -= 40)
            for (let x = 40; x < innerWidth - 40; x += 40) {
              const e = document.elementFromPoint(x, y)
              if (e?.closest('[data-board-host]') && !e.closest('[data-board-item], [data-board-ui]')) return { x, y }
            }
          return null
        })
      const k0 = await settleCam(page)
      const p = await free()
      const k1 = await roll(p, 0, NOTCH)
      await check('WP12 관리 탁자(/admin) 바탕 휠 = 카메라 이동(ty -32), 배율 그대로', !!p && panned(k0, k1, 0, -NOTCH * PAN), { at: p, url: page.url(), ...delta(k0, k1) })
      const id = await page.locator('[data-board-item]').first().getAttribute('data-board-item')
      const body = at(await box(page, item(id)), 0.5, 0.6)
      const k2 = await roll(body, 0, 40)
      await check('WP12 관리 탁자: 고르지 않은 카드 위 휠 = 카메라 이동', panned(k1, k2, 0, -40 * PAN), { id, ...delta(k1, k2) })
      await check('(준비) WP12 관리 카드 머리 띠 누름 = 골라짐', await pickAt(await headPoint(id), id), { id, sel: await pickedCards() })
      const k3 = await settleCam(page)
      const k4 = await roll(at(await box(page, item(id)), 0.5, 0.6), 0, 40)
      await check('WP12 관리 탁자: 고른 카드 위 휠 = 카메라·배율 그대로', sameCam(k3, k4), delta(k3, k4))
    })
  } finally {
    await page.goto(BASE + '/login').catch(() => {})
    await api('DELETE', `/cards/${tall}?all=1`)
    for (const id of [...kids, folder]) await api('DELETE', `/nodes/${id}`)
  }
}

// ---- DZ. 기준 배율 걸림(12-18, 12-19부터 BZ 50%): 연속 확대가 50%를 지나면 늘 50%에 멈춤(넘친 양 버림), 같은 쪽으로 DZ_LOG 넘게 더 밀면 넘친 만큼만 빠져나감, 400ms 넘게 쉬면 잊음 ----
const NLOG = Math.log(SLOW) // PC 휠 한 칸의 log 배율
const HOLD_N = Math.floor(DZ_LOG / NLOG + 1e-9) // 50%에 선 채 눌러 둘 수 있는 칸 수(문턱 이하). 다음 칸에 빠져나감
const OUT_S = Math.exp((HOLD_N + 1) * NLOG - DZ_LOG) // 빠져나간 첫 배율 / 기준 배율(위쪽)
const atB = (v) => Math.abs(v - BZ) < 0.00025
const bzCam = (k) => `0,0,${BZ * k}` // 시작 배율 = 기준 배율 x k
// 바탕 p에 Ctrl+휠을 차례로(페이지 안에서 보내 간격을 정확히). seq = [{ dy, wait }](wait = 이 휠 앞에서 쉬는 ms). s = 시작과 칸마다의 배율, gaps = 실제 간격
const dzWheel = (p, seq) =>
  page.evaluate(
    async ({ x, y, seq }) => {
      const w = document.querySelector('[data-board-world]')
      const scale = () => new DOMMatrixReadOnly(getComputedStyle(w).transform).a
      const t = document.elementFromPoint(x, y)
      const s = [scale()], times = []
      for (const { dy, wait = 0 } of seq) {
        if (wait) await new Promise((r) => setTimeout(r, wait))
        const e = new WheelEvent('wheel', { deltaY: dy, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true })
        t.dispatchEvent(e)
        times.push(e.timeStamp)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        s.push(scale())
      }
      return { s, gaps: times.slice(1).map((v, i) => Math.round(v - times[i])) }
    },
    { x: p.x, y: p.y, seq },
  )
const NEXT = 270 // '바로' 한 칸 = 250ms 넘게(가속 없이 한 칸) · 400ms 안(밀어 둔 양 유지)
const FORGET = 550 // 400ms 넘게 쉼
const soon = (g) => g.every((v) => v > 250 && v < 398)
const r4 = (list) => list.map((v) => Math.round(v * 10000) / 10000)
// 걸림 확인: 값이 한 방향으로만 가고, 기준 배율에 n번 이상 머물고, 칸 사이 튐이 max배 안
const stuck = (list, max) => {
  const up = list.at(-1) > list[0]
  return {
    mono: list.every((v, i) => !i || (up ? v >= list[i - 1] - 0.0005 : v <= list[i - 1] + 0.0005)),
    held: list.filter(atB).length,
    jump: Math.max(...list.slice(1).map((v, i) => Math.max(v / list[i], list[i] / v))),
    ok(n) {
      return this.mono && this.held >= n && this.jump <= max
    },
  }
}
async function gDZ() {
  const run = async (cam, seq) => {
    await goBoard(page, cam)
    await sleep(500)
    return dzWheel(await bgPoint(), seq)
  }
  const notches = (dy, ...waits) => [{ dy }, ...waits.map((wait) => ({ dy, wait }))]
  const quick = (n) => Array(n).fill(NEXT)
  const allB = (list, from, n) => list.slice(from, from + n).every(atB)
  const fromNear = (up) => bzCam(up ? 0.99 : 1.01) // 한 칸에 50%를 지나는 시작
  await sub('DZ1', async () => {
    const r = await run(fromNear(true), notches(-NOTCH, ...quick(HOLD_N + 1)))
    await check('DZ1 49.5%에서 Ctrl+휠 한 칸 = 50%에 멈춤', atB(r.s[1]), { s: r4(r.s) })
    await check(`DZ1 바로 ${HOLD_N}칸 더 = 50% 그대로, 그다음 칸 = ${x3(BZ * OUT_S)}(넘친 만큼만)`, soon(r.gaps) && allB(r.s, 2, HOLD_N) && near(r.s[HOLD_N + 2], BZ * OUT_S, 0.002), { s: r4(r.s), gaps: r.gaps })
  })
  await sub('DZ2', async () => {
    // 잊음이 없으면 (HOLD_N - 2) + 3칸 만에 빠져나감
    const r = await run(fromNear(true), notches(-NOTCH, ...quick(HOLD_N - 2), FORGET, ...quick(HOLD_N)))
    await check(`DZ2 ${HOLD_N - 2}칸 민 뒤 400ms 넘게 쉬면 잊음: 다시 ${HOLD_N}칸 = 50% 그대로, 그다음 칸 = 빠져나감`, r.gaps[HOLD_N - 2] > 400 && allB(r.s, 1, 2 * HOLD_N - 1) && near(r.s[2 * HOLD_N], BZ * OUT_S, 0.002), { s: r4(r.s), gaps: r.gaps })
  })
  await sub('DZ3', async () => {
    const r = await run(bzCam(1), notches(-NOTCH, ...quick(HOLD_N)))
    await check(`DZ3 50%에서 시작: ${HOLD_N}칸까지 50% 그대로, 그다음 칸 = 빠져나감`, soon(r.gaps) && allB(r.s, 0, HOLD_N + 1) && near(r.s[HOLD_N + 1], BZ * OUT_S, 0.002), { s: r4(r.s), gaps: r.gaps })
  })
  await sub('DZ4', async () => {
    const r = await run(fromNear(false), notches(NOTCH, ...quick(HOLD_N + 1)))
    await check('DZ4 반대 방향: 50.5%에서 아래로 = 50%에 멈춤, 같은 칸 수 뒤에 빠져나감', soon(r.gaps) && allB(r.s, 1, HOLD_N + 1) && near(r.s[HOLD_N + 2], BZ / OUT_S, 0.002), { s: r4(r.s), gaps: r.gaps })
    const q = await run(bzCam(1), notches(NOTCH, ...quick(HOLD_N)))
    await check('DZ4 50%에서 아래로도 같음', soon(q.gaps) && allB(q.s, 0, HOLD_N + 1) && near(q.s[HOLD_N + 1], BZ / OUT_S, 0.002), { s: r4(q.s), gaps: q.gaps })
  })
  // 터치패드 핀치(Ctrl deltaY 2): 칸당 log 0.02 x SENS. 3번째에 50%를 지나게 시작, 그 뒤 NS칸을 머묾
  const slog = 0.02 * SENS, NS = Math.floor(DZ_LOG / slog), total = 3 + NS + 12
  await sub('DZ5', async () => {
    const small = (dy) => Array.from({ length: total }, () => ({ dy, wait: 15 }))
    const want = BZ * Math.exp((total - 3) * slog - DZ_LOG)
    const r = await run(bzCam(Math.exp(-2.5 * slog)), small(-2)), a = stuck(r.s, 1 + slog * 1.3)
    await check('DZ5 터치패드 핀치(Ctrl+작은 값)로 50% 지나기 = 50%에 머물다 이어짐, 튐 없음', a.ok(NS - 1) && near(r.s.at(-1), want, want * 0.01), { end: r.s.at(-1), want, held: a.held, jump: a.jump, maxGap: Math.max(...r.gaps) })
    const q = await run(bzCam(Math.exp(2.5 * slog)), small(2)), b = stuck(q.s, 1 + slog * 1.3)
    await check('DZ5 반대 방향(오므림)도 같음', b.ok(NS - 1) && near(q.s.at(-1), (BZ * BZ) / want, 0.005), { end: q.s.at(-1), want: (BZ * BZ) / want, held: b.held, jump: b.jump })
  })
  await sub('DZ6', async () => {
    const list = []
    for (const [cam, key] of [[fromNear(true), -NOTCH], [fromNear(false), NOTCH]]) {
      await goBoard(page, cam)
      await sleep(500)
      const p = await bgPoint()
      await page.mouse.move(p.x, p.y)
      await page.keyboard.down('Control')
      await page.mouse.wheel(0, key)
      await sleep(150)
      await page.keyboard.up('Control')
      list.push((await settleCam(page)).s)
    }
    await check('(추가) DZ6 진짜 입력(Playwright Ctrl+휠) 49.5%·50.5%에서 한 칸 = 50%에 멈춤', list.every(atB), { s: list })
    const r = await run(bzCam(0.9), [{ dy: -4 * NOTCH }, { dy: -NOTCH, wait: NEXT }]) // 한 번에 50%를 크게 넘는 양, 이어서 한 칸
    await check('(추가) DZ6 넘친 양이 커도 50%에 멈추고 버림: 바로 한 칸 더 = 50% 그대로', atB(r.s[1]) && atB(r.s[2]), { s: r4(r.s) })
  })
  await sub('DZ7', async () => {
    await goBoard(page, bzCam(0.9))
    await sleep(500)
    const p = await bgPoint()
    // 두 번 눌러 끌기(마우스, PC 감도): 아래 2px씩. 1px = log 0.01 x SENS
    const ppx = 0.01 * SENS, yCross = Math.ceil(Math.log(1 / 0.9) / ppx / 2) * 2, yMax = yCross + Math.ceil(DZ_LOG / ppx / 2) * 2 + 40
    await page.mouse.click(p.x, p.y)
    await sleep(90)
    await page.mouse.down()
    const list = [(await camOf(page)).s]
    for (let y = 2; y <= yMax; y += 2) {
      await page.mouse.move(p.x, p.y + y)
      await sleep(10)
      list.push((await camOf(page)).s)
    }
    await page.mouse.up()
    const end = (await settleCam(page)).s
    const want = BZ * Math.exp(ppx * (yMax - yCross) - DZ_LOG)
    const a = stuck(list.filter((v, i) => i === 0 || Math.abs(v - list[0]) > 0.001), Math.exp(ppx * 9)) // 첫 확대 = 8px 만큼 한 번에
    await check('DZ7 마우스 두 번 눌러 끌기로 50% 지나기 = 50%에 머물다 이어짐, 튐 없음', a.ok(Math.floor(DZ_LOG / ppx / 2) - 2) && near(end, want, want * 0.012), { end, want, held: a.held, jump: a.jump, yCross, yMax })
  })
  await sub('DZ8', async () => {
    const ctx = await browser.newContext({ viewport: VIEW, hasTouch: true, storageState: await context.storageState() })
    const tp = await ctx.newPage()
    tp.on('pageerror', (e) => errors.push('pageerror(dz): ' + e.message))
    try {
      const cdp = await ctx.newCDPSession(tp)
      const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      focus = tp
      await goBoard(tp, bzCam(0.8))
      await sleep(500)
      const c = await bgPoint(tp, 400, 650)
      const two = (d) => [{ x: c.x - d / 2, y: c.y, id: 0 }, { x: c.x + d / 2, y: c.y, id: 1 }]
      await send('touchStart', two(100)[0])
      await send('touchStart', ...two(100))
      const spread = async (from, to) => {
        const out = []
        for (let d = from; from < to ? d <= to : d >= to; d += from < to ? 2 : -2) {
          await send('touchMove', ...two(d))
          await sleep(15)
          out.push((await camOf(tp)).s)
        }
        // 마지막 값만 화면이 갱신된 뒤에 다시 읽음: 부하가 있으면 위 읽기가 한 걸음(2px) 앞의 값
        await tp.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        out[out.length - 1] = (await camOf(tp)).s
        return out
      }
      // 터치는 감도 그대로: 0.4 x d/100. 50% = 간격 125, 걸림 = 그 뒤 간격 HOLD_PX
      const top = 2 * Math.ceil((125 + HOLD_PX) / 2 + 12) // 걸림을 빠져나간 뒤 24px 남게
      const pass = (125 + HOLD_PX) / 125 // 빠져나간 뒤의 배율 = 손가락 비율 / 이 값
      const out = await spread(102, top)
      // 실패 때 가를 재료: 손가락 이벤트마다 [번호, x, 처리 전 배율, 앞 이벤트와 간격 ms]
      await tp.evaluate(() => {
        window.__pm = []
        let t = 0
        window.addEventListener('pointermove', (e) => {
          const s = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform).a
          window.__pm.push([e.pointerId % 10, e.clientX, +s.toFixed(3), t ? Math.round(e.timeStamp - t) : 0])
          t = e.timeStamp
        }, true)
      })
      const back = await spread(top - 2, 110)
      await sleep(220)
      await send('touchEnd')
      const n = Math.floor(HOLD_PX / 2) - 2 // 50%에 머무는 읽기 수(2px마다)
      const zoomed = out.filter((v) => Math.abs(v - 0.8 * BZ) > 0.001) // 판정 전(16px 안) 값은 뺌
      const a = stuck(zoomed, 1.04), b = stuck([out.at(-1), ...back], 1.04) // 부하가 있으면 갱신 전 값을 읽어 2px 두 번(3.5%)이 한 번에 보임
      const up = (0.8 * BZ * top) / 100 / pass
      await check('DZ8 두 손가락 벌리기로 50% 지나기 = 50%에서 멈춤, 더 벌리면 넘어감, 튐 없음', a.ok(n) && near(out.at(-1), up, up * 0.02), { s: r3(out), held: a.held, jump: a.jump, want: up })
      const down = ((out.at(-1) * 110) / top) * pass
      const pm = await tp.evaluate(() => window.__pm)
      const ok = await check('DZ8 이어서 오므려 돌아올 때도 50%에서 멈췄다 넘어감', b.ok(n) && near(back.at(-1), down, down * 0.02), { s: r3(back), held: b.held, jump: b.jump, want: down, maxGap: Math.max(...pm.map((e) => e[3])) })
      if (!ok) info(`DZ8 손가락 이벤트(50% 앞뒤): ${fmt(pm.slice(20, 80))}`)
    } finally {
      focus = page
      await ctx.close()
    }
  })
  await sub('DZ9', async () => {
    await goBoard(page, bzCam(1))
    await sleep(500)
    const up = (await segClick(0.85)).s
    await goBoard(page, bzCam(1))
    await sleep(500)
    const down = (await segClick(0.15)).s
    await check('DZ9 배율 알약 단추는 그대로(50%에서 한 번에 벗어남)', up > BZ * 1.01 && down < BZ * 0.99, { up, down })
  })
  await sub('DZ10', async () => {
    const r = await run(fromNear(true), [{ dy: -NOTCH }, ...Array(HOLD_N + 2).fill({ dy: NOTCH, wait: NEXT })])
    info(`DZ10(약속 밖) 50%에 멈춘 직후 반대 방향 ${HOLD_N + 2}칸: ${fmt(r4(r.s))}`)
  })
  // (추가) 천천히 계속 굴리면 결국 빠져나가야 함. 문턱이 휠 칸 수의 정수배면 반올림에 따라 50%에 갇힐 수 있음
  await sub('(추가) DZ11', async () => {
    for (const [name, cam, dy] of [['50%에서 위로', bzCam(1), -NOTCH], ['49.5%에서 위로', fromNear(true), -NOTCH], ['50%에서 아래로', bzCam(1), NOTCH], ['50.5%에서 아래로', fromNear(false), NOTCH]]) {
      const r = await run(cam, notches(dy, ...quick(2 * HOLD_N + 3)))
      const out = dy < 0 ? r.s.at(-1) > 1.02 * BZ : r.s.at(-1) < 0.98 * BZ
      await check(`(추가) DZ11 ${name} 천천히(270ms) ${2 * HOLD_N + 4}칸 계속 = 결국 50%를 빠져나감`, soon(r.gaps) && out, { s: r4(r.s), gaps: r.gaps })
    }
  })
}

// ---- BZ. 기준 배율(12-19, vault REF-base-zoom.md): 설정이 없으면 50%. 계정 설정을 바꾸므로 격리 계정에서만 ----
const pctText = () => page.locator(SEG).getAttribute('aria-valuenow')
const zoomTitle = (p) => p.locator(SEG).getAttribute('title')
// 배율 칸 두 번 누름(touch = 손가락). 글자 폭이 바뀌어 칸이 조금 움직일 수 있어 같은 자리를 다시 누름
async function segTwice(p, { fx = 0.8, touch = false } = {}) {
  await sleep(450) // 앞 누름과 두 번으로 안 읽히게
  const b = await box(p, SEG)
  const at1 = { x: b.x + b.width * fx, y: b.y + b.height / 2 }
  const press = () => (touch ? p.touchscreen.tap(at1.x, at1.y) : p.mouse.click(at1.x, at1.y))
  await press()
  await sleep(90)
  await press()
  await sleep(300)
  return settleCam(p)
}
const putSetting = (k, v) => must('PUT', `/settings/${k}`, { value: v })
const serverSettings = async () => (await must('GET', '/settings')).settings
const localSetting = (p, k) => p.evaluate((k) => localStorage.getItem(`nexus.user.settings.${k}`), k)
const dlg = (p) => p.locator('[data-dialog="account"]')
async function openSettings(p, touch = false) {
  const press = (l) => (touch ? l.tap() : l.click())
  await press(p.locator('[aria-label="계정"]'))
  await press(p.locator('[role=menu] [data-act="settings"]'))
  await dlg(p).locator('[data-settings]').waitFor({ timeout: 8000 })
  await p.locator('[role=menu]').waitFor({ state: 'detached' })
  await sleep(300)
}
async function closeSettings(p) {
  await dlg(p).locator('[data-dialog-btn="close"]').click()
  await dlg(p).waitFor({ state: 'detached' })
}
const zoomRow = (p, key, scope) => dlg(p).locator(`[data-setting="${key}"][data-scope="${scope}"]`)
const rowValue = async (p, key, scope) => ({
  input: Number(await zoomRow(p, key, scope).locator('input[type=range]').inputValue()),
  text: (await zoomRow(p, key, scope).locator('[data-zoom-pct]').textContent())?.trim(),
})
// 설정 창은 한 번에 한 겹만 보임(REF-shortcuts.md C) — 전환 [모든 기기 | 이 브라우저만]을 맞춘 뒤 그 겹을 읽음
async function toScope(p, scope, touch = false) {
  const b = dlg(p).locator(`[data-scope-pick] [data-value="${scope}"]`)
  if ((await b.getAttribute('aria-pressed')) === 'true') return
  await (touch ? b.tap() : b.click())
  await sleep(150)
}
// 이 브라우저만 쪽: 'true' = 계정 값을 따름(data-via, [계정 따름] 칸 없음) · 'false' = 따로 정함([계정 따름] 칸이 있고 안 눌림)
async function inheritOn(p, key) {
  await toScope(p, 'browser')
  return zoomRow(p, key, 'browser').evaluate((g) => {
    const b = g.querySelector('[data-value="inherit"]')
    if (g.hasAttribute('data-via') && !b) return 'true'
    if (!g.hasAttribute('data-via') && b && b.getAttribute('aria-pressed') !== 'true') return 'false'
    return 'mixed'
  })
}

async function gBZ() {
  if (!OWN) return info('BZ 생략: 계정 설정을 바꾸므로 OWN=1(격리 환경)에서만 돌림')
  const seq = (dy, n) => Array.from({ length: n }, (_, i) => ({ dy, wait: i ? NEXT : 0 }))
  const wheelFrom = async (s, steps) => {
    await goBoard(page, `0,0,${s}`)
    await sleep(500)
    return dzWheel(await bgPoint(), steps)
  }
  const atS = (b) => (v) => Math.abs(v - b) < 0.0005 * b

  await sub('BZ1', async () => {
    for (const [name, from, dy] of [['60%에서 축소', 0.6, NOTCH], ['40%에서 확대', 0.4, -NOTCH]]) {
      const k = Math.ceil(Math.abs(Math.log(BZ / from)) / NLOG) // k번째 칸에서 50%를 지남
      const out = dy < 0 ? BZ * OUT_S : BZ / OUT_S
      const r = await wheelFrom(from, seq(dy, k + HOLD_N + 1))
      await check(`BZ1 ${name}: ${k}번째 칸에서 50%에 멈춤`, !r.s.slice(0, k).some(atB) && atB(r.s[k]), { s: r4(r.s) })
      await check(`BZ1 ${name}: 바로 ${HOLD_N}칸 더 = 50% 그대로, 그다음 칸 = ln 1.2를 넘긴 만큼만 빠져나감(${x3(out)})`, soon(r.gaps) && r.s.slice(k, k + HOLD_N + 1).every(atB) && near(r.s[k + HOLD_N + 1], out, 0.002), { s: r4(r.s), gaps: r.gaps })
      // HOLD_N - 2칸 밀고 쉼 = 잊음: 쉰 뒤 첫 칸 + HOLD_N - 1칸은 머물고 그다음에 빠져나감
      const q = await wheelFrom(from, [...seq(dy, k + HOLD_N - 2), { dy, wait: FORGET }, ...Array(HOLD_N).fill({ dy, wait: NEXT })])
      const n = k + HOLD_N - 2 + 1 + HOLD_N
      await check(`BZ1 ${name}: 400ms 넘게 쉬면 밀어 둔 양을 잊고 다시 멈춤`, q.gaps[k + HOLD_N - 3] > 400 && q.s.slice(k, n).every(atB) && near(q.s[n], out, 0.002), { s: r4(q.s), gaps: q.gaps })
    }
    for (const [name, from, dy] of [['90% -> 110%', 0.9, -NOTCH], ['110% -> 90%', 1.1, NOTCH]]) {
      const r = await wheelFrom(from, seq(dy, 11))
      const want = dy < 0 ? SLOW : 1 / SLOW
      const ratios = r.s.slice(1).map((v, i) => v / r.s[i])
      await check(`BZ1 ${name}: 100%에서 안 걸림(칸마다 같은 배율)`, ratios.every((v) => near(v, want, 0.002)) && (dy < 0 ? r.s.at(-1) > 1.1 : r.s.at(-1) < 0.91), { s: r4(r.s) })
    }
  })

  // 이름표는 50% "아래"에서만(CameraTools FAR) — 기준 배율 50%에 걸린 값이 부동소수 오차로 0.4999…가 되면 뜬다
  await sub('BZ1 이름표', async () => {
    const tags = () => page.locator('[data-board-over] > *').count()
    await goBoard(page, '0,0,0.5')
    await sleep(500)
    const exact = await tags()
    await goBoard(page, '0,0,0.497')
    await sleep(500)
    const below = await tags()
    await check('(준비) BZ1 49.7%로 연 화면은 이름표 있음 · 50%로 연 화면은 없음', below > 0 && exact === 0, { below, exact })
    const r = await dzWheel(await bgPoint(), seq(-NOTCH, 1))
    await sleep(600)
    const held = await tags()
    await check('BZ1 49.7%에서 확대해 50%에 걸린 화면 = 이름표 없음(50% 아래에서만)', atB(r.s[1]) && held === 0, { s: r.s, tags: held, label: await pctText() })
    await shot(page, 'bz-held-tags')
  })

  await sub('BZ2', async () => {
    for (const [from, fx, side] of [[1, 0.8, '오른쪽'], [0.25, 0.2, '왼쪽']]) {
      await goBoard(page, `0,0,${from}`)
      const k = await segTwice(page, { fx })
      await check(`BZ2 ${from * 100}%에서 배율 알약 ${side} 반 두 번 = 50%`, near(k.s, 0.5, 0.002) && (await pctText()) === '50', { s: k.s })
    }
    for (const key of ['Home', '0']) {
      await goBoard(page, '0,0,1')
      await page.locator(SEG).focus()
      await page.keyboard.press(key)
      await sleep(400)
      const k = await settleCam(page)
      await check(`BZ2 배율 칸에서 ${key} 키 = 50%`, near(k.s, 0.5, 0.002), { s: k.s })
    }
    await check('BZ2 툴팁에 `두 번 = 50%`', (await zoomTitle(page))?.includes('두 번 = 50%'), await zoomTitle(page))
  })

  // 맞춤용 탁자: 내용이 작아 50%보다 크게 들어감(모아 보기 + 폴더 카드 하나)
  let fitHash = null, fitCard = null
  const inside = (p) =>
    p.evaluate(() => {
      const h = document.querySelector('[data-board-host]').getBoundingClientRect()
      const rs = [...document.querySelectorAll('[data-board-item]')].map((e) => e.getBoundingClientRect())
      return { n: rs.length, in: rs.every((r) => r.left >= h.left - 1 && r.top >= h.top - 1 && r.right <= h.right + 1 && r.bottom <= h.bottom + 1), fill: (Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left))) / h.width }
    })
  const openFit = async (p, cam) => {
    focus = p
    await p.goto(`${BASE}/b/${fitHash}${cam ? `?cam=${cam}` : ''}`)
    await p.waitForSelector(`${item(fitCard)} [data-card-head]`, { timeout: 15000, state: 'attached' })
    await waitFor(() => p.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
    await sleep(500)
    return settleCam(p)
  }
  try {
    fitHash = (await must('POST', '/boards', { name: `f6-bz-${Date.now()}` })).hash
    const root = (await must('GET', `/boards/${fitHash}`)).cards.find((c) => c.kind === 'root')
    await must('PATCH', `/cards/${root.id}`, { x: 0, y: 0 })
    fitCard = (await must('POST', `/boards/${fitHash}/cards`, { kind: 'folder', nodeId: S.folder })).id
    await must('PATCH', `/cards/${fitCard}`, { x: 512, y: 0, w: 480, h: 304 })

    await sub('BZ3', async () => {
      const k = await openFit(page)
      const v = await inside(page)
      await check('BZ3 처음 화면(?cam= 없음): 작은 내용이어도 50%에서 멈춤, 모든 카드가 화면 안', near(k.s, 0.5, 0.002) && v.n === 2 && v.in, { s: k.s, ...v })
      await openFit(page, '0,0,1')
      await menuPick('전체 보기')
      const m = await settleCam(page)
      await check('BZ3 바탕 메뉴 "전체 보기" = 50%까지만', near(m.s, 0.5, 0.002) && (await inside(page)).in, { s: m.s })
      await openFit(page, '0,0,1')
      await camOn()
      await page.waitForSelector('[data-spot-panel]', { timeout: 5000 })
      await page.locator('[data-spot-fit]').click()
      await sleep(300)
      const f = await settleCam(page)
      await check('BZ3 위치 판 [전체] = 50%까지만', near(f.s, 0.5, 0.002) && (await inside(page)).in, { s: f.s })
      await page.locator('[data-spot-close]').click()
    })

    await sub('BZ4', async () => {
      await openFit(page, '0,0,0.75')
      const k = await dblClickAt(await headBlank(fitCard))
      const h = await box(page, '[data-board-host]'), b = await box(page, item(fitCard))
      const f = fitCenter(h, b, k.s)
      await check('BZ4 HD1: 50%로 다 들어가는 카드의 머리 띠 두 번 = 배율 0.5, 아래 띠 뺀 가운데', f.ok && near(k.s, 0.5, 0.002), { s: k.s, off: f.off })
    })

    await sub('BZ5', async () => {
      const puts = []
      const onReq = (r) => r.method() === 'PUT' && r.url().includes('/api/settings/') && puts.push(`${r.url().split('/api/settings/')[1]}=${r.postData()}`)
      page.on('request', onReq)
      try {
        await openFit(page, '0,0,1')
        await page.evaluate(() => (window.__noReload = 1))
        await openSettings(page)
        const before = { pc: await rowValue(page, 'baseZoomPc', 'account'), touch: await rowValue(page, 'baseZoomTouch', 'account') }
        await toScope(page, 'browser')
        const rows = { pcHere: await zoomRow(page, 'baseZoomPc', 'browser').count(), touchHere: await zoomRow(page, 'baseZoomTouch', 'browser').count() }
        const via = { inherit: await inheritOn(page, 'baseZoomPc'), row: await rowValue(page, 'baseZoomPc', 'browser') }
        await check('BZ5 설정 탭: 모든 기기 PC·터치 슬라이더 둘 다 50, 이 브라우저만 줄은 PC 하나 · 계정 값(50)을 따름', before.pc.input === 50 && before.pc.text === '50%' && before.touch.input === 50 && rows.pcHere === 1 && rows.touchHere === 0 && via.inherit === 'true' && via.row.input === 50, { before, rows, via })
        await toScope(page, 'account')
        // 끌기: 20~125 중 75 자리에서 놓음
        const rail = await zoomRow(page, 'baseZoomPc', 'account').locator('.MuiSlider-root').boundingBox()
        const thumb = await zoomRow(page, 'baseZoomPc', 'account').locator('.MuiSlider-thumb').boundingBox()
        const y = rail.y + rail.height / 2
        await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2)
        await page.mouse.down()
        for (let i = 1; i <= 8; i++) {
          await page.mouse.move(rail.x + rail.width * (30 / 105 + ((55 - 30) / 105) * (i / 8)), y)
          await sleep(20)
        }
        const during = { row: await rowValue(page, 'baseZoomPc', 'account'), puts: puts.length }
        await page.mouse.up()
        await sleep(600)
        await check('BZ5 계정 PC 슬라이더 끄는 동안 = 화면 값만(PUT 0), 놓으면 75 · PUT 한 번', during.row.input === 75 && during.puts === 0 && puts.length === 1 && puts[0].startsWith('baseZoomPc=') && (await serverSettings()).baseZoomPc === 75, { during, puts })
        await zoomRow(page, 'baseZoomPc', 'account').locator('input[type=range]').focus()
        await page.keyboard.press('ArrowRight')
        await sleep(400)
        const up = (await serverSettings()).baseZoomPc
        await page.keyboard.press('ArrowLeft')
        await sleep(400)
        const down = (await serverSettings()).baseZoomPc
        await check('BZ5 키보드 화살표 = 5씩 저장(80 -> 75)', up === 80 && down === 75, { up, down })
        await closeSettings(page)
        const k = await segTwice(page)
        await check('BZ5 새로고침 없이 배율 알약 두 번 = 75%, 툴팁도 75%', near(k.s, 0.75, 0.002) && (await zoomTitle(page)).includes('두 번 = 75%') && (await page.evaluate(() => window.__noReload === 1)), { s: k.s, title: await zoomTitle(page) })
        // 걸림: 75%에서 걸리고 50%에선 안 걸림 (goBoard = 새 문서, 값은 계정 사본 + 서버)
        const a = await wheelFrom(0.76, seq(NOTCH, 3))
        await check('BZ5 걸림이 75%로: 76%에서 축소 = 75%에 멈춤', a.s.slice(1).every(atS(0.75)), { s: r4(a.s) })
        const b = await wheelFrom(0.51, seq(NOTCH, 3))
        const br = b.s.slice(1).map((v, i) => v / b.s[i])
        await check('BZ5 50%에선 안 걸림: 51%에서 축소 = 그냥 지나감', br.every((v) => near(v, 1 / SLOW, 0.002)) && b.s.at(-1) < 0.49, { s: r4(b.s) })
        // 새로고침 뒤에도 75(서버 저장): 브라우저에 둔 계정 사본을 지우고 다시 엶
        await openFit(page, '0,0,1')
        await page.evaluate(() => localStorage.removeItem('nexus.user.settingsAccount'))
        await openFit(page, '0,0,1')
        await sleep(500)
        const r = await segTwice(page)
        await check('BZ5 새로고침(계정 사본 지움) 뒤에도 75%', near(r.s, 0.75, 0.002), { s: r.s })
        const init = await openFit(page)
        await check('BZ5 처음 화면 상한도 따름(75%)', near(init.s, 0.75, 0.002), { s: init.s })
        // 이 브라우저 값 30: Home(20) 뒤 화살표 두 번
        await openSettings(page)
        const n0 = puts.length
        await toScope(page, 'browser')
        await zoomRow(page, 'baseZoomPc', 'browser').locator('input[type=range]').focus()
        for (const key of ['Home', 'ArrowRight', 'ArrowRight']) {
          await page.keyboard.press(key)
          await sleep(150)
        }
        const here = { row: await rowValue(page, 'baseZoomPc', 'browser'), local: await localSetting(page, 'baseZoomPc'), inherit: await inheritOn(page, 'baseZoomPc'), account: (await serverSettings()).baseZoomPc }
        await check('BZ5 이 브라우저 슬라이더 30: localStorage에만 저장(계정 75 그대로, PUT 없음), 계정 따름 안 눌림', here.row.input === 30 && here.row.text === '30%' && here.local === '30' && here.inherit === 'false' && here.account === 75 && puts.length === n0, { here, puts: puts.slice(n0) })
        await closeSettings(page)
        const h = await segTwice(page)
        await check('BZ5 이 브라우저 값이 계정보다 우선: 알약 두 번 = 30%', near(h.s, 0.3, 0.002), { s: h.s })
        await openSettings(page)
        await toScope(page, 'browser')
        await zoomRow(page, 'baseZoomPc', 'browser').locator('[data-value="inherit"]').click()
        await sleep(300)
        const back = { local: await localSetting(page, 'baseZoomPc'), inherit: await inheritOn(page, 'baseZoomPc'), row: await rowValue(page, 'baseZoomPc', 'browser') }
        await closeSettings(page)
        const c = await segTwice(page)
        await check('BZ5 `계정 따름` = 브라우저 값 지움, 다시 75%', back.local === null && back.inherit === 'true' && back.row.input === 75 && near(c.s, 0.75, 0.002), { back, s: c.s })
      } finally {
        page.off('request', onReq)
      }
    })

    await sub('BZ6', async () => {
      await putSetting('baseZoomPc', 90)
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, storageState: await context.storageState() })
      const tp = await ctx.newPage()
      tp.setDefaultTimeout(15000)
      tp.on('pageerror', (e) => errors.push('pageerror(bz): ' + e.message))
      try {
        await openFit(tp, '0,0,1')
        await check('(준비) BZ6 터치 창 = pointer: coarse', await tp.evaluate(() => matchMedia('(pointer: coarse)').matches))
        await sleep(500)
        const d = await segTwice(tp, { touch: true })
        await check('BZ6 터치 기기: PC 값(90)은 안 따름 = 터치 기본 50%', near(d.s, 0.5, 0.002), { s: d.s })
        await putSetting('baseZoomTouch', 35) // 다른 탭(PC)에서 바꿈 -> push
        await waitFor(async () => (await zoomTitle(tp)).includes('35%'), 5000)
        const e = await segTwice(tp, { touch: true })
        await check('BZ6 계정 터치 값 35 = 새로고침 없이 따름', near(e.s, 0.35, 0.002) && (await zoomTitle(tp)).includes('두 번 = 35%'), { s: e.s, title: await zoomTitle(tp) })
        const init = await openFit(tp)
        await check('BZ6 터치 기기 처음 화면 상한 = 35% 이하', init.s <= 0.352 && (await inside(tp)).in, { s: init.s })
        await openSettings(tp, true)
        const acc = { touch: await rowValue(tp, 'baseZoomTouch', 'account'), pc: await rowValue(tp, 'baseZoomPc', 'account') }
        await toScope(tp, 'browser', true)
        const rows = { touchHere: await zoomRow(tp, 'baseZoomTouch', 'browser').count(), pcHere: await zoomRow(tp, 'baseZoomPc', 'browser').count(), ...acc }
        await check('BZ6 설정 탭: 이 브라우저만 줄 = baseZoomTouch 하나, 모든 기기 값 터치 35 · PC 90', rows.touchHere === 1 && rows.pcHere === 0 && rows.touch.input === 35 && rows.pc.input === 90, rows)
        await shot(tp, 'bz-settings-phone')
      } finally {
        focus = page
        await ctx.close()
      }
    })
  } finally {
    await putSetting('baseZoomPc', 50).catch(() => {})
    await putSetting('baseZoomTouch', 50).catch(() => {})
    await page.evaluate(() => localStorage.removeItem('nexus.user.settings.baseZoomPc')).catch(() => {})
    await page.goto(BASE + '/login').catch(() => {}) // 열어 둔 탁자를 지우면 404가 콘솔에 남음
    if (fitHash) await api('DELETE', `/boards/${fitHash}`)
  }
}

const GROUPS = { A: gA, B: gB, C: gC, D: gD, E: gE, F: gF, G: gG, H: gH, I: gI, J: gJ, K: gK, P: gP, W: gW, WP: gWP, DZ: gDZ, BZ: gBZ }

// ---- 격리 환경(OWN=1) ----
let env = null
async function startOwn() {
  // 순서 의존: startEnv보다 먼저. 로그인 폼 기본값 = 임시 계정(vite는 이미 있는 환경 변수를 .env 파일보다 먼저 씀)
  process.env.VITE_DEV_LOGIN_ID = 'f6gchk'
  process.env.VITE_DEV_LOGIN_PW = E.PW
  env = await E.startEnv()
  const owner = await env.makeUser('f6gchk')
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await owner.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  await env.startWorker(owner)
  await E.mkNode(owner, 'FOLDER', 'f6g-dev', { dev: E.MAIN })
}
async function stopOwn() {
  if (!env) return
  const bad = env.supervisorLogProblems()
  await check('(격리) supervisor 로그에 패닉·5xx 없음', !bad.length && !env.serverErrors.length, { log: bad, api: env.serverErrors })
  await env.stop()
  const { portFree, SUPERVISOR_PORT, WEB_PORT } = await import('./f2-env.mjs')
  const free = [await portFree(SUPERVISOR_PORT), await portFree(WEB_PORT)]
  await check('(격리) 정리: 5051·5062 비었음, 남은 프로세스 0', free[0] && free[1] && !env.leftPids.length && !env.children().length, { free, left: env.leftPids, children: env.children() })
}
try {
  if (OWN) await startOwn()
  await setup()
  for (const [name, fn] of Object.entries(GROUPS)) {
    if (ONLY.length && !ONLY.includes(name)) continue
    GROUP = name
    try {
      await fn()
    } catch (e) {
      await check('예외 없음', false, String(e?.stack ?? e).split('\n').slice(0, 3).join(' / '))
      await page.keyboard.up('Alt').catch(() => {})
      await page.keyboard.up('Control').catch(() => {})
      await page.mouse.up().catch(() => {})
    }
  }
} catch (e) {
  await check('예외 없음', false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' / '))
} finally {
  GROUP = '정리'
  focus = null
  try {
    await page.goto(BASE + '/login') // 탁자를 벗어난 뒤 지움
    if (S.uid) await api('POST', `/processes/kill/${S.uid}`, { force: true })
    await sleep(800)
    if (S.term) await api('DELETE', `/cards/${S.term}?all=1`)
    if (S.hash) await api('DELETE', `/boards/${S.hash}`)
    for (const id of [...(S.kids ?? []), S.folder].filter(Boolean)) await api('DELETE', `/nodes/${id}`)
    const boards = (await api('GET', '/boards')).body
    const nodes = (await api('GET', '/nodes')).body
    await check('시험 탁자·폴더 지움', Array.isArray(boards) && !boards.some((b) => b.hash === S.hash) && Array.isArray(nodes) && !nodes.some((n) => n.id === S.folder), { boardLeft: boards?.some?.((b) => b.hash === S.hash), folderLeft: nodes?.some?.((n) => n.id === S.folder) })
    await api('DELETE', '/users/session') // 이 시험이 만든 로그인만 끝냄
  } catch (e) {
    console.log('정리 실패: ' + e.message)
  }
  await browser.close()
  await stopOwn()
}

// vite HMR 소켓(개발 서버가 443으로 붙게 설정됨)과 로그아웃 뒤 401은 오류로 치지 않음
const NOISE = /\[vite\]|Failed to send error to Vite server|WebSocket closed without opened|WebSocket connection to 'wss?:\/\/localhost:443|status of 401/
const bad = errors.filter((e) => !NOISE.test(e))
console.log(`콘솔: vite HMR 소켓·401로 뺀 것 ${errors.length - bad.length}줄`)
if (bad.length) console.log('콘솔 오류:\n  ' + bad.join('\n  '))
const fail = results.filter((r) => !r.ok)
console.log(`\n합계 PASS ${results.length - fail.length} / FAIL ${fail.length}, 콘솔 오류 ${bad.length}`)
process.exit(fail.length ? 1 : 0)
