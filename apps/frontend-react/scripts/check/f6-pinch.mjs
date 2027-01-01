// F6 시험 묶음 pinch: PF8(고른 터미널 두 손가락 끊김, 2026-12-30) — 사람처럼 첫 손가락이 먼저 닿아 움직여도 두 손가락이 탁자 확대·축소가 되는지 + 한 손가락 가로 쓸기
// 기준 = vault REF-agent-place.md "PF8" · REF-gesture-rules.md 5절. 조건 = 고른 카드 + PC가 크기 주인(이 폰은 크기가 고정된 상자를 봄)
// PINCH=out,in,own,side = 골라 실행. 헤드리스로 못 보는 것: 손가락 굵기, 실제 가상 키보드
import {
  PC, PHONE, camOf, check, goBoard, isOwner, kbClose, kbOpen, blur, near, newBoard, openPage, runShell, sameCam, serverCard, settle, sleep, step as stepRaw, takeOwner, tapTerm, termSel, termSize,
} from './f6-lib.mjs'

const WANT = (process.env.PINCH ?? '').split(',').filter(Boolean)
const step = (key, name, fn, limit) => (WANT.length && !WANT.includes(key) ? undefined : stepRaw(name, fn, limit))
const CAM = '10,60,0.65'
const SPEED = 0.4 // 손가락 px/ms
const ANGLE = { 가로: [1, 0], 비스듬히: [0.8, 0.6], 세로: [0, 1] }

const touches = async (page) => {
  const cdp = await page.context().newCDPSession(page)
  return (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
}
const watchCancel = (page) =>
  page.evaluate(() => {
    if (!window.__ev) for (const n of ['pointercancel', 'touchcancel']) window.addEventListener(n, () => window.__ev.push(n), true)
    window.__ev = []
  })
const cancels = (page) => page.evaluate(() => window.__ev.splice(0))
const boxOf = (page, uid) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel), b = e.getBoundingClientRect(), l = Math.max(b.left, 0), r = Math.min(b.right, innerWidth)
    return { left: e.scrollLeft, top: e.scrollTop, max: e.scrollWidth - e.clientWidth, k: b.width / e.offsetWidth, at: { x: (l + r) / 2, y: (b.top + Math.min(b.bottom, innerHeight)) / 2 } }
  }, termSel(uid))

// 두 손가락: 첫 손가락이 lag(ms)만큼 먼저 닿아 움직이기 시작, 둘 다 가운데에서 r0 -> r1
async function pinch(page, send, at, u, r0, r1, lag, span = 170) {
  const pos = (id, ms) => {
    const r = r0 + Math.sign(r1 - r0) * Math.min(Math.abs(r1 - r0), Math.max(0, ms) * SPEED), sg = id ? 1 : -1
    return { x: at.x + sg * u[0] * r, y: at.y + sg * u[1] * r, id }
  }
  await send('touchStart', [pos(0, 0)])
  let ms = 0
  for (; ms < lag; ms += 10) {
    await sleep(8)
    await send('touchMove', [pos(0, ms + 10)])
  }
  await send('touchStart', [pos(0, ms), pos(1, 0)])
  for (; ms < lag + span; ms += 10) {
    await sleep(8)
    await send('touchMove', [pos(0, ms + 10), pos(1, ms + 10 - lag)])
  }
  await sleep(60)
}

async function setup(tag, own) {
  const hash = await newBoard(`kb6-pinch-${tag}`)
  const t = await runShell(hash, { x: 48, y: 48, w: 720, h: 448 })
  if (!own) {
    const pc = await openPage(PC, { who: `${tag}-pc` })
    await goBoard(pc, hash, '0,0,1', [t])
    await takeOwner(pc, t)
  }
  const page = await openPage(PHONE, { who: tag })
  await goBoard(page, hash, CAM, [t])
  await page.evaluate(() => localStorage.setItem('nexus.user.settings.baseZoomTouch', '50'))
  if (own) await takeOwner(page, t)
  return { hash, t, page, send: await touches(page) }
}
// 처음 카메라로 돌아가 터미널을 탭해 고르고(키보드가 떴다 내려감) 재기 시작
async function ready({ page, hash, t }, kb) {
  await blur(page)
  await kbClose(page)
  await page.evaluate(() => localStorage.removeItem('nexus.user.desk.kbCam'))
  await goBoard(page, hash, CAM, [t])
  await watchCancel(page)
  const ok = await tapTerm(page, t)
  await sleep(250)
  await kbOpen(page)
  await settle(page, 250)
  if (!kb) {
    await kbClose(page)
    await settle(page, 250)
  }
  await cancels(page)
  return ok
}

async function pinches(s, list) {
  for (const [dir, an, lag, kb] of list) {
    const picked = await ready(s, kb)
    // 키보드가 열리면 맞춤 배율(걸림 지점)에서 시작 = HOLD_PX를 넘겨야 풀림(KE). 닫힘은 걸림 지점이 아닌 0.65에서 시작
    const [lo, hi] = kb ? [35, 155] : [45, 105], [r0, r1] = dir === '축소' ? [hi, lo] : [lo, hi]
    const b = await boxOf(s.page, s.t.uid), a = await camOf(s.page)
    await pinch(s.page, s.send, b.at, ANGLE[an], r0, r1, lag, kb ? 320 : 170)
    const c = await camOf(s.page), ev = await cancels(s.page)
    await s.send('touchEnd', [])
    await sleep(80)
    const r = c.s / a.s
    check(`${dir} ${an} · 첫 손가락 ${lag}ms 먼저${kb ? ' · 키보드 열림' : ''} = 탁자 ${dir}`, picked && !ev.length && (dir === '축소' ? r < 0.9 : r > 1.1), { picked, ev, from: a.s, to: c.s })
  }
}

// 한 손가락 쓸기. flick = 손을 뗄 때 멈추지 않음(관성)
async function swipe(send, at, dx, dy, flick) {
  const steps = flick ? 6 : 12, p = (i) => [{ x: at.x + (dx * i) / steps, y: at.y + (dy * i) / steps, id: 1 }]
  await send('touchStart', p(0))
  for (let i = 1; i <= steps; i++) {
    await sleep(12)
    await send('touchMove', p(i))
  }
  if (!flick) await sleep(150)
  await send('touchEnd', [])
}

export async function gPinch() {
  for (const [key, d] of [['out', '축소'], ['in', '확대']])
    await step(key, `P1 PC가 크기 주인 + 고른 터미널: 시간차 두 손가락 ${d}`, async () => {
      const s = await setup(key, false)
      check('(준비) 이 폰은 크기 주인이 아님', !(await isOwner(s.page, s.t.uid)))
      await pinches(s, [[d, '가로', 30], [d, '가로', 60], [d, '가로', 100], [d, '비스듬히', 60], [d, '세로', 60], [d, '가로', 60, true]])
    })

  await step('own', 'P2 폰이 크기 주인: 두 손가락 + 가로 쓸기는 아무 일 없음', async () => {
    const s = await setup('own', true)
    check('(준비) 이 폰이 크기 주인', await isOwner(s.page, s.t.uid))
    await pinches(s, [['축소', '가로', 60], ['확대', '비스듬히', 60]])
    await ready(s)
    const b = await boxOf(s.page, s.t.uid), c0 = await camOf(s.page)
    await swipe(s.send, b.at, -120, 0)
    await sleep(400)
    const e = await boxOf(s.page, s.t.uid)
    check('가로로 쓸어도 상자·카메라 그대로', e.left === 0 && e.top === 0 && sameCam(c0, await camOf(s.page)), { b, e })
  })

  await step('side', 'P3 한 손가락 가로 쓸기 = 넘치는 화면이 옆으로 스크롤', async () => {
    const s = await setup('side', false)
    await ready(s)
    const { page, send, t } = s
    const size = await termSize(page, t.uid)
    await page.evaluate(([u, c, r]) => window.__term.handleOf(u).resize(c, r), [t.uid, size.cols * 2, size.rows]) // 주인 화면이 카드보다 넓은 때
    await sleep(300)
    const card0 = await serverCard(s.hash, t.id), c0 = await camOf(page), b0 = await boxOf(page, t.uid)
    check('(준비) 상자가 가로로 넘침', b0.max > 300 && b0.left === 0, b0)
    await swipe(send, b0.at, -130, 0)
    await sleep(300)
    const b1 = await boxOf(page, t.uid), full = 130 / b0.k
    check('왼쪽으로 130px 쓸면 그만큼 오른쪽이 보임(탭 판정 거리만큼 덜)', b1.left > full * 0.8 && b1.left <= full + 1, { b1, full })
    check('카메라·카드 자리·세로 자리 그대로, 끊김 없음', sameCam(c0, await camOf(page)) && near(b1.top, b0.top) && JSON.stringify(await serverCard(s.hash, t.id)) === JSON.stringify(card0) && !(await cancels(page)).length, { b0, b1 })
    await swipe(send, b1.at, 0, -100)
    await sleep(500)
    check('세로 쓸기는 가로 자리를 안 바꿈', near((await boxOf(page, t.uid)).left, b1.left), await boxOf(page, t.uid))
    await swipe(send, b1.at, -60, 0, true)
    const f0 = (await boxOf(page, t.uid)).left
    await sleep(900)
    const f1 = (await boxOf(page, t.uid)).left
    check('빠르게 쓸고 떼면 관성으로 더 감', f1 > f0 + 5 && f1 > b1.left + 60 / b0.k, { from: b1.left, up: f0, rest: f1 })
    for (let i = 0; i < 5; i++) await swipe(send, b1.at, 170, 0)
    await sleep(500)
    check('오른쪽으로 계속 쓸면 처음 자리(0)에서 멈춤', (await boxOf(page, t.uid)).left === 0, await boxOf(page, t.uid))
    const a = await camOf(page), b2 = await boxOf(page, t.uid)
    await pinch(page, send, b2.at, ANGLE.가로, 105, 45, 60)
    const z = await camOf(page)
    await send('touchEnd', [])
    check('넘치는 화면에서도 두 손가락 축소가 됨', z.s / a.s < 0.9 && !(await cancels(page)).length, { from: a.s, to: z.s })
  })
}
