// 작업I(핀치 깜빡임) 고친 뒤 동작 확인 C1~C5 + 레이어 배율 기준 L1~L6 (src 안 고침). 환경 = f3-env(임시 DB + supervisor 5051 + vite 5062). C·L1~L4는 폴더 카드·구역만, L5·L6만 시험용 worker(터미널)
// C1 핀치 도중(위·아래 두 방향) / C2 멈추고 ~450ms 뒤 / C3 한 손가락 끌기 / C4 PC Ctrl+휠 한 번 / C5 구역 이름표 크기 + 미니맵 사각형
// [2차, 12-07] 앱 동작: world·under·over = 정적 will-change(움직임으로 켜고 끄지 않음). "움직이는 중" = world의 data-board-moving 속성(시작 때 붙고 마지막 카메라 변화 250ms 뒤 지움).
//   배경 점 = 배율이 바뀐 움직임이면 인라인 opacity 0(transition none), 250ms 뒤 transition opacity 0.15s + opacity 지움(서서히 나타남). visibility는 안 씀 -> 점은 계산된 opacity로 판정
// [12-09 FD1a, REF-rest-flicker] 세 층 will-change는 기기로만 정함: 터치 기기(phone 프로필)는 배율과 상관없이 auto, PC는 늘 transform(12-08엔 phone 0.75 이상 transform)
// L1 phone 배율별 / L2 PC 배율별 / L3 phone 0.6 끌기·핀치 내내 auto / L4 phone 옛 경계 0.75를 넘나들어도 auto 그대로 / L5·L6 = 판정 없는 참고 숫자(info.json): 정지 중 터미널 출력, 낮은 배율 움직임의 새·옛(주입) 비교
// 실행: node scripts/check/f3-tagfix.mjs   결과: scripts/check/out/f3-tagfix/(run.log·result.json·info.json·shot-*.png)   환경변수: ONLY=C1,C2,...,L(=L1~L6),L1,... KEEP=1
import { chromium } from 'playwright-core'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, sleep } from './lib.mjs'
import { PW, WEB_URL, mkNode, startEnv } from './f3-env.mjs'

const DIR = join(OUT, 'f3-tagfix')
mkdirSync(DIR, { recursive: true })
const LOG = join(DIR, 'run.log')
writeFileSync(LOG, '')
const log = (...a) => {
  const s = a.join(' ')
  console.log(s)
  appendFileSync(LOG, s + '\n')
}
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const want = (g) => !ONLY.length || ONLY.includes(g) || (/^L\d/.test(g) && ONLY.includes('L'))
const OLD_EDGE = 0.75 // 12-08 옛 경계(phone이 이 위에서 레이어를 올렸음). 지금은 넘나들어도 값이 안 바뀌는지 볼 때만 씀
const infos = []
const results = []
const fmt = (o) => JSON.stringify(o, (_, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v))
const check = (group, name, ok, note = '') => {
  const text = typeof note === 'string' ? note : fmt(note)
  results.push({ group, name, ok: !!ok, note: text })
  log(`${ok ? 'PASS' : 'FAIL'}  [${group}] ${name}  ${text}`)
}
const info = (group, name, data) => {
  infos.push({ group, name, data })
  log(`INFO  [${group}] ${name}  ${fmt(data)}`)
}
const near = (a, b, tol) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol

const DEVICES = {
  phone: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  pc: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
}
const FOCAL = { x: 600, y: 700 }
let browser, env, state
const CTXS = []

async function waitFor(fn, ms = 5000, step = 100) {
  const end = Date.now() + ms
  for (;;) {
    let v
    try { v = await fn() } catch { v = false }
    if (v) return v
    if (Date.now() > end) return false
    await sleep(step)
  }
}
async function loginUI(page, name) {
  await page.goto(WEB_URL + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 30000 })
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await sleep(400)
}
// 판 하나: 폴더 카드 6개(3x2) + 공유 구역 1개(카드 4개를 덮음). 모아 보기 카드는 멀리 치움
async function buildBoard(A, name) {
  const hash = (await A.must('POST', '/boards', { name })).hash
  const root = (await A.must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await A.must('PATCH', `/cards/${root.id}`, { x: -4000, y: -4000 })
  const share = await mkNode(A, 'FOLDER', `fix-share-${name}`)
  for (const n of ['가', '나', '다']) await mkNode(A, 'FOLDER', n, { parent: share })
  const dirs = []
  for (const [x, y] of [[48, 560], [336, 560], [624, 560], [48, 768], [336, 768], [624, 768]]) {
    const c = await A.must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: share, at: { x, y } })
    await A.must('PATCH', `/cards/${c.id}`, { x, y, w: 256, h: 176 })
    dirs.push({ id: c.id, x, y, w: 256, h: 176 })
  }
  const zone = (await A.must('POST', `/boards/${hash}/zones`, { name: '공유 구역', x: 320, y: 544, w: 640, h: 464 })).id
  return { hash, dirs, zone }
}

// 페이지 안 감시(한 번 설치): 프레임마다 world 배율·세 층 will-change·배경 점 visibility·--board-s·이름표 scale·이름표 수 + 이름표 생성/삭제 시각
function installSampler() {
  if (window.__smp) return
  const q = (s) => document.querySelector(s)
  const S = (window.__smp = { frames: [], ev: [], on: true })
  const over = q('[data-board-over]')
  const isTag = (el) => {
    return el.nodeType === 1 && el.parentElement === over && el.hasAttribute('data-name-tag') // NL3: 모양이 바뀌어 속성으로 찾음
  }
  new MutationObserver((recs) => {
    for (const r of recs) {
      for (const n of r.addedNodes) if (isTag(n)) S.ev.push({ t: performance.now(), k: 'add' })
      for (const n of r.removedNodes) if (n.nodeType === 1 && !n.hasAttribute('data-zone-label') && !n.hasAttribute('data-board-ui')) S.ev.push({ t: performance.now(), k: 'rm?' })
    }
  }).observe(over, { childList: true })
  const f = () => {
    const world = q('[data-board-world]'), under = q('[data-board-under]'), ov = q('[data-board-over]')
    const dots = q('[data-board-host] > div > div[style*="radial-gradient"]')
    const wm = new DOMMatrixReadOnly(getComputedStyle(world).transform)
    const s = wm.a
    const tags = [...ov.children].filter(isTag)
    S.frames.push({
      t: performance.now(),
      s,
      raw: window.__rawS ?? null, // 앱이 쓴 배율 원래 값(watchRaw를 건 때만)
      e: wm.e,
      f: wm.f,
      wc: [world, under, ov].map((e) => (e ? getComputedStyle(e).willChange : 'none')),
      mv: world.hasAttribute('data-board-moving'), // 앱의 "움직이는 중" 표시(will-change는 늘 걸려 있어 판정에 못 씀)
      dotOp: dots ? parseFloat(getComputedStyle(dots).opacity) : null, // 배경 점 계산된 opacity(null = 점 층을 못 찾음)
      dots: dots ? getComputedStyle(dots).visibility : 'none',
      bs: parseFloat(ov.style.getPropertyValue('--board-s')),
      tagA: tags.length ? new DOMMatrixReadOnly(getComputedStyle(tags[0]).transform).a : null,
      tags: tags.length,
    })
    if (S.on) requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
}

async function openView(dev, board, s0) {
  const ctx = await browser.newContext({ ...DEVICES[dev], storageState: state, locale: 'ko-KR' })
  CTXS.push(ctx)
  // 이 시험의 주제는 0.5 경계(이름표·레이어)를 확대로 지나는 것 -> 기준 배율 걸림(DZ)을 0.5에서 치움(100%)
  await ctx.addInitScript(() => ['baseZoomPc', 'baseZoomTouch'].forEach((k) => localStorage.setItem(`nexus.user.settings.${k}`, '100')))
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const open = async (cam) => {
    await page.goto(`${WEB_URL}/b/${board.hash}?cam=${cam}`)
    await page.waitForSelector(`[data-board-item="${board.dirs[0].id}"]`, { timeout: 15000, state: 'attached' })
    await page.waitForSelector(`[data-zone-label="${board.zone}"]`, { timeout: 15000, state: 'attached' })
  }
  await open('0,0,1')
  const host = await page.evaluate(() => { const r = document.querySelector('[data-board-host]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const camStr = (s) => `${Math.round(host.w / 2 - FOCAL.x * s)},${Math.round(host.h / 2 - FOCAL.y * s)},${s}`
  await open(camStr(s0))
  await sleep(700)
  const cdp = await ctx.newCDPSession(page)
  return { dev, ctx, page, cdp, host, errors, open, camStr, c: { x: Math.round(host.x + host.w / 2), y: Math.round(host.y + host.h / 2) } }
}
const camOf = (page) =>
  page.evaluate(() => {
    const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
const sample = (v) => v.page.evaluate(installSampler)
const mark = (v) => v.page.evaluate(() => performance.now())
const frames = (v) => v.page.evaluate(() => window.__smp.frames)
const events = (v) => v.page.evaluate(() => window.__smp.ev)

// 마지막으로 world 배율·위치가 바뀐 뒤 ms 동안 가만히 있을 때까지(최대 limit) 기다림
async function idleAfter(v, ms = 450, limit = 6000) {
  const end = Date.now() + limit
  for (;;) {
    const r = await v.page.evaluate(() => {
      const F = window.__smp.frames
      let last = F[0]?.t ?? 0
      for (let i = F.length - 1; i > 0; i--) if (Math.abs(F[i].s - F[i - 1].s) > 1e-5 || Math.abs(F[i].e - F[i - 1].e) > 0.01 || Math.abs(F[i].f - F[i - 1].f) > 0.01) { last = F[i].t; break }
      return { quiet: performance.now() - last }
    })
    // 위치(tx,ty)만 바뀌는 끌기도 막판까지 기다리도록 두 번 읽어 비교
    if (r.quiet >= ms) {
      const a = await camOf(v.page)
      await sleep(120)
      const b = await camOf(v.page)
      if (near(a.tx, b.tx, 0.05) && near(a.ty, b.ty, 0.05) && near(a.s, b.s, 1e-5)) return true
    }
    if (Date.now() > end) return false
    await sleep(60)
  }
}

// 한 방향 핀치(두 손가락 d0 -> d1, N걸음). 시작·끝 시각을 돌려줌
async function pinch(v, d0, d1, N = 36, onMid) {
  const pts = (d) => [{ x: v.c.x - d / 2, y: v.c.y, id: 1 }, { x: v.c.x + d / 2, y: v.c.y, id: 2 }]
  const t0 = await mark(v)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) })
  for (let i = 1; i <= N; i++) {
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + ((d1 - d0) * i) / N) })
    if (i === Math.round(N / 2) && onMid) await onMid()
    await sleep(16)
  }
  const t1 = await mark(v)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  return { t0, t1 }
}

const allT = (arr, x) => arr.every((a) => a === x)

// ---- C1 + C2 ----
async function c1c2(board) {
  for (const [dir, s0, d0, d1] of [['up', 0.35, 100, 200], ['down', 0.7, 200, 100]]) {
    const v = await openView('phone', board, s0)
    await sample(v)
    const start = await camOf(v.page)
    const { t0, t1 } = await pinch(v, d0, d1, 36, () => v.page.screenshot({ path: join(DIR, `shot-C1-${dir}-mid.png`) }))
    const F = (await frames(v)).filter((f) => f.t >= t0 && f.t <= t1)
    const ev = (await events(v)).filter((e) => e.t >= t0 && e.t <= t1)
    const mv = F.filter((f) => f.mv)
    const zoomed = mv.filter((f) => Math.abs(f.s - start.s) > 1e-3)
    const sMin = Math.min(...F.map((f) => f.s)), sMax = Math.max(...F.map((f) => f.s))
    const crossed = sMin < 0.5 && sMax > 0.5
    const G = `C1-${dir}`
    const firstMv = F.findIndex((f) => f.mv)
    check(G, `핀치가 0.5 경계를 넘음(배율 ${start.s.toFixed(3)} 시작)`, crossed, { sMin, sMax, frames: F.length, moving: mv.length })
    check(G, '핀치 도중 world에 data-board-moving 있음(첫 움직임부터 놓기 전까지 끊김 없음)', firstMv >= 0 && mv.length > 5 && F.slice(firstMv).every((f) => f.mv), { moving: mv.length, frames: F.length, gapsAfterFirst: firstMv >= 0 ? F.slice(firstMv).filter((f) => !f.mv).length : null })
    check(G, 'under·over·world 셋 다 will-change: auto (phone, 움직이는 모든 프레임)', mv.length > 5 && mv.every((f) => allT(f.wc, 'auto')), { sMax, moving: mv.length, bad: mv.filter((f) => !allT(f.wc, 'auto')).length, sampleWc: mv[mv.length >> 1]?.wc })
    check(G, '배율이 바뀐 프레임마다 배경 점 opacity 0(계산값)', zoomed.length > 5 && zoomed.every((f) => f.dotOp === 0), { zoomedFrames: zoomed.length, notZero: zoomed.filter((f) => f.dotOp !== 0).length, dotOp: zoomed[0]?.dotOp })
    check(G, '배경 점 visibility는 안 건드림(visible)', zoomed.length > 5 && zoomed.every((f) => f.dots === 'visible'), { hidden: zoomed.filter((f) => f.dots !== 'visible').length, dots: zoomed[0]?.dots })
    check(G, '--board-s = 핀치 시작 배율 그대로', mv.length > 5 && mv.every((f) => near(f.bs, start.s, 0.003)), { start: start.s, min: Math.min(...mv.map((f) => f.bs)), max: Math.max(...mv.map((f) => f.bs)) })
    const withTags = mv.filter((f) => f.tagA !== null)
    if (dir === 'up') check(G, '이름표 scale = 1/시작 배율 그대로(핀치 내내 이름표 있음)', withTags.length === mv.length && withTags.every((f) => near(f.tagA, 1 / start.s, 0.02)), { withTags: withTags.length, moving: mv.length, expect: 1 / start.s, min: Math.min(...withTags.map((f) => f.tagA)), max: Math.max(...withTags.map((f) => f.tagA)) })
    else check(G, '이름표 없는 채로 유지(시작 0.7 -> 0.5 아래로 내려가도 안 생김)', mv.every((f) => f.tags === 0), { maxTags: Math.max(...mv.map((f) => f.tags)) })
    check(G, '핀치 중 이름표 DOM 생성·삭제 0', ev.length === 0, { events: ev.length })
    // C2: 멈추고
    const quiet = await idleAfter(v, 450)
    const f2 = await frames(v)
    const last = f2[f2.length - 1]
    const cam2 = await camOf(v.page)
    const lastChange = (() => { for (let i = f2.length - 1; i > 0; i--) if (Math.abs(f2[i].s - f2[i - 1].s) > 1e-5) return f2[i].t; return t1 })()
    const rel = f2.find((f) => f.t > lastChange && !f.mv)
    const G2 = `C2-${dir}`
    check(G2, `멈춘 뒤 안정(배율 ${cam2.s.toFixed(3)})`, quiet && Math.abs(cam2.s - start.s) > 0.05, { start: start.s, now: cam2.s, quiet })
    const relMs = rel ? Math.round(rel.t - lastChange) : null
    check(G2, 'data-board-moving 없음(마지막 카메라 변화 뒤 약 250ms에 지워짐)', !last.mv && relMs !== null && relMs >= 150 && relMs <= 450, { mvNow: last.mv, releaseMsAfterLastChange: relMs })
    check(G2, '멈춘 뒤에도 셋 다 will-change: auto (phone)', allT(last.wc, 'auto'), { s: cam2.s, wc: last.wc })
    check(G2, '배경 점 다시 보임(계산된 opacity 1, visibility visible)', last.dotOp !== null && last.dotOp >= 0.999 && last.dots === 'visible', { dotOp: last.dotOp, dots: last.dots })
    check(G2, '--board-s = 지금 배율', near(last.bs, cam2.s, 0.002), { bs: last.bs, s: cam2.s })
    if (cam2.s >= 0.5) check(G2, '0.5 이상이면 이름표 없음', last.tags === 0, { tags: last.tags, s: cam2.s })
    else check(G2, '이름표 scale = 1/지금 배율', last.tags > 0 && near(last.tagA, 1 / cam2.s, 0.02), { tags: last.tags, tagA: last.tagA, expect: 1 / cam2.s })
    await v.page.screenshot({ path: join(DIR, `shot-C2-${dir}-after.png`) })
    if (v.errors.length) log('  페이지 오류: ' + [...new Set(v.errors)].slice(0, 3).join(' / '))
    await v.ctx.close()
  }
}

// ---- C3 한 손가락 끌기(배율 그대로) ----
async function c3(board) {
  const v = await openView('phone', board, 0.35)
  await sample(v)
  const start = await camOf(v.page)
  const t0 = await mark(v)
  // 보드 위쪽 빈 곳(카드 없음)에서 시작해 옆·아래로 끎
  const x0 = Math.round(v.host.w / 2), y0 = 60
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] })
  for (let i = 1; i <= 24; i++) {
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 3, y: y0 + i * 4, id: 1 }] })
    await sleep(16)
  }
  const t1 = await mark(v)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const F = (await frames(v)).filter((f) => f.t >= t0 && f.t <= t1)
  const mv = F.filter((f) => f.mv)
  const cam1 = await camOf(v.page)
  const sMin = Math.min(...F.map((f) => f.s)), sMax = Math.max(...F.map((f) => f.s))
  const moved = Math.abs(cam1.tx - start.tx) + Math.abs(cam1.ty - start.ty)
  check('C3', '끌기로 카메라가 움직이고 배율은 그대로', moved > 5 && sMax - sMin < 1e-4, { moved, sMin, sMax, start, cam1 })
  const firstMv = F.findIndex((f) => f.mv)
  check('C3', '움직이는 동안 world에 data-board-moving 있음(끊김 없음)', firstMv >= 0 && mv.length > 3 && F.slice(firstMv).every((f) => f.mv), { moving: mv.length, frames: F.length, gapsAfterFirst: firstMv >= 0 ? F.slice(firstMv).filter((f) => !f.mv).length : null })
  check('C3', '움직이는 동안 will-change 셋 다 auto (phone 0.35)', mv.length > 3 && mv.every((f) => allT(f.wc, 'auto')), { moving: mv.length, bad: mv.filter((f) => !allT(f.wc, 'auto')).length })
  check('C3', '배경 점이 안 숨음(계산된 opacity 1·visibility visible)', mv.length > 3 && mv.every((f) => f.dotOp !== null && f.dotOp >= 0.999 && f.dots === 'visible'), { notOne: mv.filter((f) => !(f.dotOp >= 0.999)).length, dotOp: mv[0]?.dotOp, dots: mv[0]?.dots })
  await idleAfter(v, 450)
  const f2 = await frames(v)
  const last = f2[f2.length - 1]
  check('C3', '멈추고 data-board-moving 없음·will-change 셋 다 여전히 auto·점 보임(opacity 1)', !last.mv && allT(last.wc, 'auto') && last.dotOp >= 0.999 && last.dots === 'visible', { mv: last.mv, wc: last.wc, dotOp: last.dotOp, dots: last.dots })
  await v.ctx.close()
}

// ---- C4 PC Ctrl+휠 한 번 ----
async function c4(board) {
  const v = await openView('pc', board, 0.6)
  await sample(v)
  await v.page.mouse.move(v.c.x, v.c.y)
  await sleep(300)
  const start = await camOf(v.page)
  const t0 = await mark(v)
  await v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: v.c.x, y: v.c.y, deltaX: 0, deltaY: -60, modifiers: 2 })
  await sleep(1500)
  const F = (await frames(v)).filter((f) => f.t >= t0)
  const cam1 = await camOf(v.page)
  let lastChange = t0
  for (let i = F.length - 1; i > 0; i--) if (Math.abs(F[i].s - F[i - 1].s) > 1e-5) { lastChange = F[i].t; break }
  const firstHidden = F.find((f) => f.dotOp === 0) // 점 opacity 0이 처음 보인 프레임
  const fadeStart = F.find((f) => f.t > (firstHidden?.t ?? Infinity) && f.dotOp > 0) // 서서히 나타나기 시작
  const back = F.find((f) => f.t > (firstHidden?.t ?? Infinity) && f.dotOp >= 0.999) // 완전히 다시 1
  const mid = F.filter((f) => f.t > (firstHidden?.t ?? Infinity) && f.dotOp > 0 && f.dotOp < 0.999) // 서서히 = 중간 값 프레임
  const mvOn = F.filter((f) => f.mv)
  check('C4', 'Ctrl+휠 한 번에 배율이 바뀜', Math.abs(cam1.s - start.s) > 0.01, { start: start.s, now: cam1.s })
  check('C4', '점이 잠깐 opacity 0(계산값)', !!firstHidden, { firstHiddenAfterMs: firstHidden ? Math.round(firstHidden.t - t0) : null })
  check('C4', '움직이는 동안 data-board-moving 있음', mvOn.length > 0, { mvFrames: mvOn.length, mvFirstAfterMs: mvOn[0] ? Math.round(mvOn[0].t - t0) : null })
  check('C4', '마지막 배율 변화 뒤 약 250ms에 서서히 나타나기 시작(150~450ms), 중간 opacity 프레임 있음', !!fadeStart && fadeStart.t - lastChange >= 150 && fadeStart.t - lastChange <= 450 && mid.length > 0, { lastChangeAfterMs: Math.round(lastChange - t0), fadeStartMsAfterLastChange: fadeStart ? Math.round(fadeStart.t - lastChange) : null, midFrames: mid.length, midSample: mid.slice(0, 3).map((f) => +f.dotOp.toFixed(2)) })
  check('C4', '완전히 다시 1이 되는 데 마지막 배율 변화 뒤 250~650ms', !!back && back.t - lastChange >= 250 && back.t - lastChange <= 650, { fullAgainMsAfterLastChange: back ? Math.round(back.t - lastChange) : null, hiddenMs: back && firstHidden ? Math.round(back.t - firstHidden.t) : null })
  const last = F[F.length - 1]
  check('C4', '끝: data-board-moving 없음·점 opacity 1·will-change 셋 다 여전히 transform·--board-s = 지금 배율', !last.mv && last.dotOp >= 0.999 && allT(last.wc, 'transform') && near(last.bs, cam1.s, 0.002), { mv: last.mv, dotOp: last.dotOp, wc: last.wc, bs: last.bs, s: cam1.s })
  await v.ctx.close()
}

// ---- C5 구역 이름표 크기 + 미니맵 사각형 ----
async function c5(board) {
  const label = (page) => page.evaluate((id) => { const r = document.querySelector(`[data-zone-label="${id}"]`).getBoundingClientRect(); return { h: r.height, w: r.width } }, board.zone)
  const v = await openView('pc', board, 0.6)
  const rows = []
  for (const s of [0.6, 1.25, 1]) { // 끝을 1로 = 아래 휠 확대가 상한(ZM1)에 안 걸리게
    await v.page.goto(`${WEB_URL}/b/${board.hash}?cam=${Math.round(v.host.w / 2 - FOCAL.x * s)},${Math.round(v.host.h / 2 - FOCAL.y * s)},${s}`)
    await v.page.waitForSelector(`[data-zone-label="${board.zone}"]`, { state: 'attached', timeout: 15000 })
    await sleep(900)
    const cam = await camOf(v.page)
    rows.push({ via: 'load', s: +cam.s.toFixed(3), ...(await label(v.page)) })
    if (s === 1) await v.page.screenshot({ path: join(DIR, 'shot-C5-s1.png') })
  }
  check('C5', '구역 이름표 높이가 배율 0.6·1.25·1(주소로 열기)에서 ±1px', rows.every((r) => near(r.h, rows[0].h, 1)), rows)
  // 확대·축소를 거친 뒤(--board-s를 바꿔 쓴 경로)도 같은지
  await sample(v)
  await v.page.mouse.move(v.c.x, v.c.y)
  const rows2 = []
  for (const dy of [-50, -50, 120, 40]) {
    await v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: v.c.x, y: v.c.y, deltaX: 0, deltaY: dy, modifiers: 2 })
    await sleep(100)
    await idleAfter(v, 450)
    const cam = await camOf(v.page)
    rows2.push({ via: 'wheel', s: +cam.s.toFixed(3), ...(await label(v.page)) })
  }
  check('C5', '구역 이름표 높이가 Ctrl+휠로 배율을 바꾼 뒤에도 같음(±1px)', rows2.every((r) => near(r.h, rows[0].h, 1)), rows2)
  // 미니맵: 카드 박스로 비율 k를 구하고, 보이는 영역 사각형이 카메라(보이는 월드 영역)와 맞는지
  const mini = async () =>
    v.page.evaluate((cards) => {
      const box = document.querySelector('[data-board-ui][title^="탁자 전체"]')
      if (!box) return null
      const br = box.getBoundingClientRect()
      // 카드 표시는 첫 자식(묶음, transform) 아래, 등록 위치·보이는 영역은 바로 아래(12-11 G7)
      const kids = [...box.firstElementChild.children, ...[...box.children].slice(1)].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left - br.left, t: r.top - br.top, w: r.width, h: r.height, cs: e.style.left } })
      const view = kids[kids.length - 1], ks = kids.slice(0, -1)
      const host = document.querySelector('[data-board-host]').getBoundingClientRect()
      const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
      const c0 = cards[0]
      // 폴더 카드 하나(48,560 256x176)에 해당하는 박스 = 세로 크기 176*k
      const cand = ks.find((e) => Math.abs(e.w / e.h - 256 / 176) < 0.02 && e.w > 1)
      if (!cand) return { err: '카드 박스 못 찾음', n: ks.length }
      const k = cand.w / c0.w
      const vx = -m.e / m.a, vy = -m.f / m.a, vw = host.width / m.a, vh = host.height / m.a
      const exp = { l: cand.l + (vx - c0.x) * k, t: cand.t + (vy - c0.y) * k, w: vw * k, h: vh * k }
      return { n: ks.length, k, view: { l: view.l, t: view.t, w: view.w, h: view.h, styleLeft: view.cs }, exp, s: m.a }
    }, board.dirs)
  const mrows = []
  for (const dy of [0, -60, 80, 120]) {
    if (dy) {
      await v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: v.c.x, y: v.c.y, deltaX: 0, deltaY: dy, modifiers: 2 })
      await sleep(100)
      await idleAfter(v, 450)
    }
    mrows.push(await mini())
  }
  const okMini = mrows.every((m) => m && !m.err && near(m.view.l, m.exp.l, 2.5) && near(m.view.t, m.exp.t, 2.5) && near(m.view.w, m.exp.w, 2.5) && near(m.view.h, m.exp.h, 2.5))
  check('C5', '미니맵 보이는 영역 사각형이 카메라를 따라감(카메라 바꿀 때마다 위치·크기가 보이는 월드 영역과 ±2.5px)', okMini, mrows.map((m) => (m?.err ? m : { s: +m.s.toFixed(3), view: [m.view.l, m.view.t, m.view.w, m.view.h].map((x) => +x.toFixed(1)), exp: [m.exp.l, m.exp.t, m.exp.w, m.exp.h].map((x) => +x.toFixed(1)) })))
  check('C5', '미니맵 사각형이 카메라에 따라 실제로 바뀜(서로 다른 값 3개 이상)', new Set(mrows.map((m) => m && !m.err ? m.view.w.toFixed(1) + m.view.l.toFixed(1) : 'x')).size >= 3, mrows.map((m) => m?.view?.w))
  await v.page.screenshot({ path: join(DIR, 'shot-C5-minimap.png') })
  await v.ctx.close()
}

// ---- L 레이어 기준(12-08 배율 -> 12-09 FD1a 기기로만) ----
const layerNow = (page) =>
  page.evaluate(() => {
    const els = ['world', 'under', 'over'].map((n) => document.querySelector(`[data-board-${n}]`))
    return {
      s: new DOMMatrixReadOnly(getComputedStyle(els[0]).transform).a,
      wc: els.map((e) => (e ? getComputedStyle(e).willChange : null)),
      mv: els[0].hasAttribute('data-board-moving'),
      coarse: matchMedia('(pointer: coarse)').matches,
    }
  })
// 세 층의 will-change 값이 바뀔 때마다 기록(프레임 표본 사이의 깜짝 전환까지 잡음)
const watchWc = (v) =>
  v.page.evaluate(() => {
    const log = (window.__wc = [])
    for (const n of ['world', 'under', 'over']) {
      const el = document.querySelector(`[data-board-${n}]`)
      let last = el.style.willChange
      new MutationObserver(() => {
        if (el.style.willChange === last) return
        log.push({ t: performance.now(), n, from: last, to: el.style.willChange, s: new DOMMatrixReadOnly(el.style.transform).a })
        last = el.style.willChange
      }).observe(el, { attributes: true, attributeFilter: ['style'] })
    }
  })
const wcLog = (v) => v.page.evaluate(() => window.__wc)
// 앱이 world에 쓴 transform의 배율을 원래 값으로 남김. computed·inline 읽기는 6자리로 줄어 0.7499999…가 0.75로 보인다(경계 판정용)
const watchRaw = (v) =>
  v.page.evaluate(() => {
    const st = document.querySelector('[data-board-world]').style
    Object.defineProperty(st, 'transform', {
      configurable: true,
      get: () => st.getPropertyValue('transform'),
      set: (x) => {
        const m = /scale\(([^)]+)\)/.exec(x)
        if (m) window.__rawS = Number(m[1])
        st.setProperty('transform', x)
      },
    })
  })

async function levels(group, dev, board, list) {
  const v = await openView(dev, board, list[0][0])
  for (const [s, expect] of list) {
    await v.open(v.camStr(s))
    await sleep(600)
    const r = await layerNow(v.page)
    check(group, `${dev} 배율 ${s}: 세 층 will-change = ${expect}`, near(r.s, s, 0.001) && r.coarse === (dev === 'phone') && r.wc.every((x) => x === expect), r)
  }
  if (v.errors.length) log('  페이지 오류: ' + [...new Set(v.errors)].slice(0, 3).join(' / '))
  await v.ctx.close()
}
const l1 = (board) => levels('L1', 'phone', board, [1.25, 1, 0.9, 0.76, 0.75, 0.74, 0.5, 0.25].map((s) => [s, 'auto']))
async function l2(board) {
  await levels('L2', 'pc', board, [0.25, 0.5, 0.74, 0.75, 0.9, 1, 1.25].map((s) => [s, 'transform']))
  // (추가) PC에서 Ctrl+휠로 0.75를 넘나들어도 값이 한 번도 안 바뀜
  const v = await openView('pc', board, 0.9)
  await sample(v)
  await watchWc(v)
  await v.page.mouse.move(v.c.x, v.c.y)
  // 0.65 아래까지 내렸다가 0.85 위까지 올림(휠 한 번의 변화량에 기대지 않게 배율을 보며 반복)
  for (const [dy, done] of [[80, (s) => s < 0.65], [-80, (s) => s > 0.85]]) {
    for (let i = 0; i < 20 && !done((await camOf(v.page)).s); i++) {
      await v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: v.c.x, y: v.c.y, deltaX: 0, deltaY: dy, modifiers: 2 })
      await sleep(150)
    }
  }
  await idleAfter(v, 450)
  const F = await frames(v)
  const sMin = Math.min(...F.map((f) => f.s)), sMax = Math.max(...F.map((f) => f.s))
  const changes = await wcLog(v)
  check('L2', '(추가) PC Ctrl+휠로 0.75를 넘나드는 동안 값 바뀜 0·모든 프레임 transform', sMin < OLD_EDGE && sMax > OLD_EDGE && changes.length === 0 && F.every((f) => allT(f.wc, 'transform')), { sMin, sMax, changes: changes.length, frames: F.length })
  await v.ctx.close()
}

// 한 손가락 끌기(from에서 걸음 d씩 N번). 시작·놓기 시각을 돌려줌
async function drag1(v, from, d, N = 24) {
  const t0 = await mark(v)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...from, id: 1 }] })
  for (let i = 1; i <= N; i++) {
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + d.x * i, y: from.y + d.y * i, id: 1 }] })
    await sleep(16)
  }
  const t1 = await mark(v)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  return { t0, t1 }
}
// 동작 하나의 "움직이는 중" 표시: 전에는 없음, 첫 이동부터 놓을 때까지 끊김 없음, 멈추면 지워짐
function movingOnly(F, t0, t1) {
  const before = F.filter((f) => f.t < t0).slice(-10)
  const during = F.filter((f) => f.t >= t0 && f.t <= t1)
  const first = during.findIndex((f) => f.mv)
  const gaps = first >= 0 ? during.slice(first).filter((f) => !f.mv).length : null
  const last = F[F.length - 1]
  return { ok: before.every((f) => !f.mv) && first >= 0 && gaps === 0 && !last.mv, before: before.filter((f) => f.mv).length, moving: during.filter((f) => f.mv).length, during: during.length, gaps, endMv: last.mv }
}
async function l3(board) {
  const v = await openView('phone', board, 0.6)
  await sample(v)
  await watchWc(v)
  await sleep(300)
  for (const [name, act] of [
    ['한 손가락 끌기(0.6)', () => drag1(v, { x: Math.round(v.host.w / 2), y: 60 }, { x: -3, y: 4 })],
    ['핀치 0.6 -> 0.4', () => pinch(v, 150, 100)],
  ]) {
    const a = await camOf(v.page)
    const { t0, t1 } = await act()
    await idleAfter(v, 450)
    await sleep(200)
    const b = await camOf(v.page)
    const F = await frames(v)
    const span = F.filter((f) => f.t >= t0 - 100)
    const moved = name.startsWith('핀치') ? near(a.s, 0.6, 0.002) && near(b.s, 0.4, 0.015) : near(a.s, b.s, 1e-4) && Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty) > 5
    check('L3', `${name}: 카메라가 뜻한 대로 바뀜`, moved, { a, b })
    const changes = await wcLog(v)
    check('L3', `${name}: 하는 동안·멈춘 뒤 모든 프레임에서 세 층 auto, 값 바뀜 0`, span.length > 10 && span.every((f) => allT(f.wc, 'auto')) && changes.length === 0, { frames: span.length, bad: span.filter((f) => !allT(f.wc, 'auto')).length, changes: changes.length })
    const m = movingOnly(F, t0, t1)
    check('L3', `${name}: data-board-moving은 움직이는 동안만`, m.ok, m)
  }
  if (v.errors.length) log('  페이지 오류: ' + [...new Set(v.errors)].slice(0, 3).join(' / '))
  await v.ctx.close()
}
async function l4(board) {
  const v = await openView('phone', board, 0.6)
  await watchRaw(v)
  await sample(v)
  await watchWc(v)
  await sleep(300)
  for (const [name, d0, d1, s1] of [['0.6 -> 0.9', 100, 150, 0.9], ['0.9 -> 0.6', 150, 100, 0.6]]) {
    const n0 = (await wcLog(v)).length
    const { t0, t1 } = await pinch(v, d0, d1)
    await idleAfter(v, 450)
    await sleep(200)
    const cam = await camOf(v.page)
    const F = (await frames(v)).filter((f) => f.t >= t0)
    const changes = (await wcLog(v)).slice(n0)
    const bad = F.filter((f) => !allT(f.wc, 'auto'))
    const sMin = Math.min(...F.map((f) => f.raw ?? f.s)), sMax = Math.max(...F.map((f) => f.raw ?? f.s))
    const end = await layerNow(v.page)
    check('L4', `핀치 ${name}: 끝 배율에서 세 층 auto`, near(cam.s, s1, 0.02) && end.wc.every((x) => x === 'auto'), { s: cam.s, wc: end.wc })
    check('L4', `핀치 ${name}: 옛 경계 0.75를 넘는 동안 모든 프레임 auto`, F.length > 10 && sMin < OLD_EDGE && sMax > OLD_EDGE && bad.length === 0, { frames: F.length, sMin, sMax, bad: bad.length, sample: bad.slice(0, 2).map((f) => ({ s: f.s, raw: String(f.raw), wc: f.wc })) })
    check('L4', `핀치 ${name}: 층 will-change 값 바뀜 0(레이어를 새로 만들지 않음)`, changes.length === 0, changes.map((c) => ({ n: c.n, from: c.from, to: c.to, s: c.s })))
    const m = movingOnly(await frames(v), t0, t1)
    check('L4', `핀치 ${name}: data-board-moving은 움직이는 동안만`, m.ok, m)
    await v.page.screenshot({ path: join(DIR, `shot-L4-${s1}.png`) })
  }
  if (v.errors.length) log('  페이지 오류: ' + [...new Set(v.errors)].slice(0, 3).join(' / '))
  await v.ctx.close()
}

// ---- L5·L6 참고 숫자(판정 아님) ----
const OLD_CSS = '[data-board-world], [data-board-under], [data-board-over] { will-change: transform !important }' // 옛 동작 = 늘 레이어
let termBoard
async function buildTermBoard(A) {
  const inst = await env.startWorker(A)
  const rctx = await browser.newContext({ viewport: { width: 800, height: 600 }, storageState: state })
  const runner = await rctx.newPage()
  await runner.goto(WEB_URL + '/')
  await runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
  const board = await buildBoard(A, 'tagfix-term')
  const i = inst.lastIndexOf('#')
  const path = `/workers/${encodeURIComponent(inst.slice(0, i))}/${encodeURIComponent(inst.slice(i + 1))}/exec`
  board.terms = []
  for (const y of [48, -432]) {
    const body = { folderId: env.devFolder, cmd: '{WORKER_SHELL}', cwd: env.cwd, place: { hash: board.hash, at: { x: 48, y } } }
    const r = await runner.evaluate(async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    }, [path, body])
    if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status}`)
    await A.must('PATCH', `/cards/${r.body.card.id}`, { x: 48, y, w: 720, h: 448 })
    board.terms.push({ uid: r.body.process.uid, id: r.body.card.id })
  }
  await rctx.close()
  return board
}
const bufHas = (page, uid, re) =>
  page.evaluate(([u, src]) => {
    const b = window.__term?.handleOf(u)?.term.buffer.active
    if (!b) return false
    const re = new RegExp(src)
    for (let i = b.length - 1; i >= 0; i--) if (re.test(b.getLine(i)?.translateToString(true) ?? '')) return true
    return false
  }, [uid, re.source])
// 터미널 판을 phone으로 열기: 보드 좌표 foc가 화면 가운데, old = 옛 동작 주입
async function openTerm(s, foc, old) {
  const v = await openView('phone', termBoard, 0.6)
  await v.open(`${Math.round(v.host.w / 2 - foc.x * s)},${Math.round(v.host.h / 2 - foc.y * s)},${s}`)
  for (const t of termBoard.terms) {
    await v.page.waitForSelector(`[data-term-uid="${t.uid}"] .xterm`, { timeout: 20000, state: 'attached' })
    if (!(await waitFor(() => bufHas(v.page, t.uid, /f3\$/), 10000))) throw new Error('셸 프롬프트가 안 보임')
  }
  if (old) await v.page.addStyleTag({ content: OLD_CSS })
  await sleep(6500) // 앞 화면·앞 배율의 안 쓰는 타일이 풀에서 사라진 뒤(cc 자원 풀 만료 5초) 재야 메모리 값이 안 섞임
  const r = await layerNow(v.page)
  const expect = old ? 'transform' : 'auto'
  if (!r.wc.every((x) => x === expect)) throw new Error(`${s}${old ? ' 옛 동작 주입' : ''}: will-change가 ${r.wc} (기대 ${expect})`)
  return v
}
// 추적 결과에서 래스터 작업 수·ms와 그린 프레임 수. console.timeStamp('CUT')가 있으면 그 뒤는 after로 따로 셈
function rasterOf(buf) {
  const events = JSON.parse(buf.toString()).traceEvents
  const cut = events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === 'CUT')?.ts ?? Infinity
  const part = () => ({ n: 0, ms: 0, frames: 0 })
  const before = part(), after = part(), buckets = {} // buckets = CUT 뒤 100ms 칸별 작업 수
  const at = (ts) => (ts < cut ? before : after)
  const add = (ts, us) => {
    at(ts).n++, (at(ts).ms += us / 1000)
    if (ts >= cut) buckets[Math.floor((ts - cut) / 100000) * 100] = (buckets[Math.floor((ts - cut) / 100000) * 100] ?? 0) + 1
  }
  const open = new Map()
  for (const e of events) {
    if (e.name === 'DrawFrame') at(e.ts).frames++
    if (e.name !== 'RasterTask') continue
    const key = e.pid + ':' + e.tid
    if (e.ph === 'X') add(e.ts, e.dur ?? 0)
    else if (e.ph === 'B') open.set(key, e.ts)
    else if (e.ph === 'E' && open.has(key)) add(open.get(key), e.ts - open.get(key)), open.delete(key)
  }
  for (const p of [before, after]) p.ms = +p.ms.toFixed(1)
  return { ...before, after: { ...after, buckets } }
}
const TRACE_CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame']
// 지금 타일 메모리(MB): memory-infra의 cc/tile_memory 잎 항목 합. 페이지를 하나만 연 상태에서 부름
async function tileMB() {
  const bs = await browser.newBrowserCDPSession()
  const events = []
  bs.on('Tracing.dataCollected', (e) => events.push(...e.value))
  await bs.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'] } })
  await bs.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' })
  const done = new Promise((r) => bs.once('Tracing.tracingComplete', r))
  await bs.send('Tracing.end')
  await done
  await bs.detach()
  const sizes = new Map()
  for (const e of events) {
    for (const [name, a] of Object.entries(e.args?.dumps?.allocators ?? {})) {
      if (!name.startsWith('cc/tile_memory') || !a.attrs?.size) continue
      sizes.set(`${e.pid} ${name}`, parseInt(a.attrs.size.value, 16))
    }
  }
  if (!sizes.size) return null
  const keys = [...sizes.keys()]
  const leaf = keys.filter((k) => !keys.some((o) => o.startsWith(k + '/')))
  return +(leaf.reduce((a, k) => a + sizes.get(k), 0) / 1048576).toFixed(1)
}
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]

// L5: 멈춘 상태에서 터미널 둘에 출력이 흐를 때의 타일 메모리·래스터
async function l5() {
  const foc = { x: 408, y: 32 } // 터미널 두 장의 가운데
  for (const [name, s, old] of [['새 0.5', 0.5, false], ['옛(주입) 0.5', 0.5, true], ['새 0.25', 0.25, false], ['옛(주입) 0.25', 0.25, true], ['새 0.9(= 옛과 같음)', 0.9, false]]) {
    const v = await openTerm(s, foc, old)
    const rest = await tileMB()
    const tag = 'END' + Math.floor(Math.random() * 1e6)
    for (const t of termBoard.terms)
      await v.page.evaluate(([u, tag]) => window.__term.handleOf(u).term.input(`clear; i=0; while [ $i -lt 360 ]; do echo "out $i $RANDOM$RANDOM$RANDOM$RANDOM$RANDOM$RANDOM$RANDOM$RANDOM"; i=$((i+1)); sleep 0.02; done; echo ${tag.slice(0, 3)}""${tag.slice(3)}\r`), [t.uid, tag])
    await sleep(1500)
    await browser.startTracing(v.page, { categories: TRACE_CATS })
    await sleep(3000)
    const tr = rasterOf(await browser.stopTracing())
    const flowing = !(await bufHas(v.page, termBoard.terms[0].uid, new RegExp(tag)))
    const busy = await tileMB()
    const cam = await camOf(v.page)
    await v.page.screenshot({ path: join(DIR, `shot-L5-${s}${old ? '-old' : ''}.png`) })
    info('L5', name, { s: cam.s, tileMB_rest: rest, tileMB_output: busy, rasterPerSec: +(tr.n / 3).toFixed(1), rasterMsPerSec: +(tr.ms / 3).toFixed(1), rasterPerFrame: tr.frames ? +(tr.n / tr.frames).toFixed(2) : null, frames: tr.frames, outputStillFlowing: flowing })
    for (const t of termBoard.terms) await waitFor(() => bufHas(v.page, t.uid, new RegExp(tag)), 20000)
    await v.ctx.close()
  }
}

// L6: 낮은 배율로 움직이는 동안의 프레임당 래스터(새 vs 옛 주입). 마지막 이동 뒤(멈춤 250ms 타이머 + 놓기, 700ms)는 따로
async function moveOnce(v, kind) {
  const N = 110
  const pts = (i) => {
    if (kind === 'pinch') {
      const d = 200 - (100 * i) / N // 0.6 -> 0.3
      return [{ x: v.c.x - d / 2, y: v.c.y, id: 1 }, { x: v.c.x + d / 2, y: v.c.y, id: 2 }]
    }
    const w = (n, half) => half - Math.abs((n % (2 * half)) - half) // 0 -> half -> 0 왕복
    return [{ x: 60 + w(i, 60) * 3.5, y: 60 + w(i, 40) * 3, id: 1 }]
  }
  const a = await camOf(v.page)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) })
  for (let i = 1; i <= N; i++) {
    if (i === 8) await browser.startTracing(v.page, { categories: TRACE_CATS })
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(i) })
    await sleep(16)
  }
  await v.page.evaluate(() => console.timeStamp('CUT'))
  const atCut = await camOf(v.page)
  await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(700)
  const moving = rasterOf(await browser.stopTracing())
  const mem = await tileMB()
  const b = await camOf(v.page)
  return { a, b, moving, release: moving.after, mem, glidePx: Math.round(Math.abs(b.tx - atCut.tx) + Math.abs(b.ty - atCut.ty)) }
}
async function l6() {
  for (const [kind, name, s, foc] of [['pinch', '핀치 0.6 -> 0.3', 0.6, { x: 408, y: 272 }], ['drag', '한 손가락 끌기 0.4', 0.4, { x: 408, y: 272 }]]) {
    for (const old of [false, true]) {
      const runs = []
      for (let k = 0; k < 3; k++) {
        const v = await openTerm(s, foc, old)
        runs.push(await moveOnce(v, kind))
        await v.ctx.close()
      }
      const r = runs[0]
      info('L6', `${name} / ${old ? '옛(주입)' : '새'}`, {
        s: [r.a.s, r.b.s], movedPx: Math.round(Math.abs(r.b.tx - r.a.tx) + Math.abs(r.b.ty - r.a.ty)),
        rasterPerFrame: median(runs.map((x) => +(x.moving.n / x.moving.frames).toFixed(2))), msPerFrame: median(runs.map((x) => +(x.moving.ms / x.moving.frames).toFixed(2))),
        runsPerFrame: runs.map((x) => +(x.moving.n / x.moving.frames).toFixed(2)), frames: runs.map((x) => x.moving.frames),
        releaseRaster: median(runs.map((x) => x.release.n)), releaseMs: median(runs.map((x) => x.release.ms)), releaseBy100ms: r.release.buckets, movedAfterLastTouchPx: runs.map((x) => x.glidePx), tileMB_after: median(runs.map((x) => x.mem)),
      })
    }
  }
}

const hard = setTimeout(async () => {
  log('시간 초과(25분) — 중단하고 정리')
  await env?.stop().catch(() => {})
  process.exit(2)
}, 25 * 60_000)
hard.unref()

let failed = false
try {
  env = await startEnv(log)
  const A = await env.makeUser('f3fix-a')
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? exe, headless: true, args: ['--no-sandbox'] })
  const wctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const warm = await wctx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await loginUI(warm, 'f3fix-a')
  state = await wctx.storageState()
  await wctx.close()
  const board = await buildBoard(A, 'tagfix')
  log(`판 ${board.hash}: 폴더 카드 ${board.dirs.length} + 구역 1`)
  const groups = [['C1', c1c2], ['C3', c3], ['C4', c4], ['C5', c5], ['L1', l1], ['L2', l2], ['L3', l3], ['L4', l4], ['L5', l5], ['L6', l6]]
  for (const [g, fn] of groups) {
    if (!want(g) && !(g === 'C1' && want('C2'))) continue
    log(`\n== ${g} ==`)
    try {
      if (g === 'L5' || g === 'L6') termBoard ??= await buildTermBoard(A)
      await fn(board)
    } catch (e) {
      check(g, '실행 중 오류', false, String(e?.stack ?? e).slice(0, 400))
    }
    for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  }
} catch (e) {
  failed = true
  log('실패: ' + (e?.stack ?? String(e)))
} finally {
  for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  await browser?.close().catch(() => {})
  await env?.stop().catch((e) => log('정리 실패: ' + e.message))
}
const pass = results.filter((r) => r.ok).length
log(`\n== 결과 ${pass}/${results.length} PASS ==`)
for (const r of results.filter((r) => !r.ok)) log(`FAIL [${r.group}] ${r.name} ${r.note}`)
writeFileSync(join(DIR, 'result.json'), JSON.stringify(results, null, 1))
if (infos.length) writeFileSync(join(DIR, 'info.json'), JSON.stringify(infos, null, 1))
if (env?.leftPids?.length) log('남은 프로세스: ' + env.leftPids.join(','))
process.exit(failed || pass < results.length ? 1 : 0)
