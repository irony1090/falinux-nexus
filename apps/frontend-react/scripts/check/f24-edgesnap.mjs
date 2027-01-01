// F24 시험: KE(키보드가 열린 동안 걸림) · HK(머리 띠 키보드) · ES(화면 가장자리 맞춤). 약속 = vault REF-edge-snap.md
// 격리 환경(임시 DB + supervisor + worker + vite, f4-env.mjs). 개발 서버·8013은 안 건드림
// 실행: node scripts/check/f24-edgesnap.mjs   환경변수: ONLY=es-label,hk,es-pc,es-phone,kb,es-first,es-off,es-save SUPERVISOR_PORT WEB_PORT F4_DB F4_VITE_CACHE SUPERVISOR_BIN·WORKER_BIN KEEP=1
// 값은 앱 상수를 읽지 않고 여기 직접 적음. 입력은 진짜 입력(CDP 터치·page.mouse)만
import { chromium } from 'playwright-core'
import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, unexpectedErrors, FIVE } from './f4-lib.mjs'
import { EDGE_PX, ZOOM_PX } from './hold.mjs'
import {
  KB, OUT6, PHONE, camOf, RAW_PY, T, blur, check, cleanup, closeAll, finger, focusedUid, goBoard, info, item, kbClose, kbOpen, loginUI, mkFolder, must, newBoard, openPage, patchCard, rectOf, results,
  runShell, setGroup, settle, sleep, step, tapTerm, waitFor,
} from './f6-lib.mjs'

// ===== hk: 머리 띠 탭은 가상 키보드를 안 띄움(= 입력칸에 포커스를 안 줌) =====
const active = (page) =>
  page.evaluate(() => {
    const a = document.activeElement
    return a && a !== document.body ? `${a.tagName}@${a.closest('[data-board-item]')?.getAttribute('data-board-item') ?? '-'}` : null
  })
const headAt = async (page, id, fy, fx = 0.5) => {
  const r = await rectOf(page, `${item(id)} [data-card-head]`)
  return { x: Math.min(r.x + r.w * fx, page.dev.w - 20), y: r.y + r.h * fy }
}
async function gHk() {
  const hash = await newBoard('f24-hk')
  const a = await runShell(hash, { x: 0, y: 0, w: 720, h: 448 })
  const b = await runShell(hash, { x: 0, y: 520, w: 720, h: 448 })
  const root = (await must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  const f = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: await mkFolder(), parentId: root.id })
  await patchCard(f.id, { x: 0, y: 1040, w: 720, h: 320 })
  const page = await openPage(PHONE, { who: 'hk' })
  const tap = async (at) => {
    await page.touchscreen.tap(at.x, at.y)
    await sleep(500)
  }
  const fresh = (s) => goBoard(page, hash, `15,60,${s}`, [a, b])

  for (const s of [0.5, 0.35]) {
    await step(`처음 누르는 머리 띠(배율 ${s})`, async () => {
      for (const [name, id] of [['터미널', a.id], ['폴더', f.id]])
        for (const fy of [0.3, 0.6, 0.9]) {
          await fresh(s)
          await tap(await headAt(page, id, fy))
          const got = await active(page)
          check(`배율 ${s} ${name} 머리 띠 ${Math.round(fy * 100)}% 높이 탭 = 입력칸 포커스 없음`, got === null, got)
        }
    })
  }
  await step('다른 터미널을 쓰다가', async () => {
    await fresh(0.5)
    check('(대조) 몸통 탭 = 그 터미널에 포커스', await tapTerm(page, a), await active(page))
    for (const fy of [0.3, 0.9]) {
      await blur(page)
      await tapTerm(page, a)
      await sleep(400)
      await tap(await headAt(page, b.id, fy))
      check(`터미널 A를 쓰다 B 머리 띠 ${fy * 100}% 탭 = 포커스 풀림`, (await active(page)) === null, await active(page))
    }
    await tapTerm(page, a)
    await sleep(400)
    await kbOpen(page)
    await tap(await headAt(page, a.id, 0.5, 0.3))
    check('키보드가 열린 채 그 카드의 머리 띠 = 포커스 유지', (await focusedUid(page)) === a.uid, await active(page))
    await kbClose(page)
    await tap(await headAt(page, a.id, 0.5, 0.3))
    check('키보드를 닫은 뒤(포커스는 남음) 그 카드의 머리 띠 = 포커스 풀림', (await active(page)) === null, await active(page))
  })
}

// ===== es: 화면 가장자리 맞춤 =====
const PC14 = { w: 1400, h: 900, touch: false }
const BAND = 32, GAP = 8 * 0.5 // 아래 여백(옆·위 0) · 칸 사이(탁자 기준 8, 이 시험은 배율 0.5)
const cellOf = (v, k) => {
  const W = v.w, H = v.h - BAND, hw = (W - GAP) / 2, hh = (H - GAP) / 2
  const x = k === 'c' ? [(W - hw) / 2, hw] : k.includes('l') ? [0, hw] : k.includes('r') ? [GAP + hw, hw] : [0, W]
  const y = k === 'c' ? [(H - hh) / 2, hh] : k.includes('t') ? [0, hh] : k.startsWith('b') ? [GAP + hh, hh] : [0, H]
  return { x: x[0], y: y[0], w: x[1], h: y[1] }
}
const spotOf = (v, k) => (k === 'c' ? { x: v.w / 2, y: (v.h - BAND) / 2 } : { x: k.includes('l') ? 20 : k.includes('r') ? v.w - 20 : v.w / 2, y: k.includes('t') ? 20 : k.startsWith('b') ? v.h - 20 : v.h / 2 })
const live = (page) => page.evaluate(() => document.querySelector('[data-edge-snap]')?.getAttribute('data-edge-snap') ?? null) // null = 꺼짐, '' = 켜짐·칸 없음
// 누르고 옮기고 떼는 손(PC = 마우스, 폰 = 터치)
async function hand(page) {
  if (page.dev.touch) return finger(page)
  return { down: async (p) => (await page.mouse.move(p.x, p.y), page.mouse.down()), move: (p) => page.mouse.move(p.x, p.y), up: () => page.mouse.up() }
}
const glide = async (h, a, b, n = 12) => {
  for (let i = 1; i <= n; i++) {
    await h.move({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n })
    await sleep(16)
  }
}
const nearR = (a, b, tol = 1.5) => !!a && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol)
async function gEs(dev) {
  {
    const who = dev.touch ? '폰' : 'PC', hash = await newBoard(`f24-es-${dev.touch ? 'm' : 'p'}`)
    const root = (await must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
    const f = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: await mkFolder(), parentId: root.id })
    const C0 = dev.touch ? { x: 60, y: 300, w: 480, h: 320 } : { x: 600, y: 300, w: 480, h: 320 }
    const page = await openPage(dev, { who: 'es' })
    const fresh = async () => {
      await patchCard(f.id, C0)
      await goBoard(page, hash, '0,0,0.5')
    }
    const card = () => rectOf(page, item(f.id))
    const head = () => headAt(page, f.id, 0.3, 0.4)
    await step(`${who}: 아홉 칸`, async () => {
      for (const k of ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br']) {
        await fresh()
        const h = await hand(page), p = await head(), to = spotOf(dev, k)
        await h.down(p)
        await sleep(450)
        const early = await live(page)
        await sleep(350)
        const on = await live(page)
        await glide(h, p, to)
        await sleep(80)
        const hit = await live(page)
        if (k === 'tr' || k === 'c') await page.screenshot({ path: `${OUT6}/es-${dev.touch ? 'm' : 'p'}-${k}.png` })
        await h.up()
        await sleep(700)
        const r = await card()
        check(`${who} ${k}: 0.6초 뒤 켜짐 -> 칸 -> 놓으면 그 크기`, early === null && on === '' && hit === k && (await live(page)) === null && nearR(r, cellOf(dev, k)), { early, on, hit, r, want: cellOf(dev, k) })
      }
    })
    await step(`${who}: 되돌리기 · 그냥 놓기 · 탭`, async () => {
      const h = await hand(page)
      let p = await head()
      await h.down(p)
      await glide(h, p, { x: p.x - 90, y: p.y - 90 })
      await h.up()
      await sleep(700)
      let r = await card()
      check(`${who}: 맞춘 카드를 끌어내면 원래 크기`, Math.abs(r.w - C0.w / 2) < 1.5 && Math.abs(r.h - C0.h / 2) < 1.5, r)
      await fresh()
      const r0 = await card()
      p = await head()
      await h.down(p)
      await sleep(900)
      const on = await live(page)
      await h.up()
      await sleep(500)
      check(`${who}: 켜진 뒤 움직이지 않고 떼면 그대로`, on === '' && (await live(page)) === null && nearR(await card(), r0), { on, r0, r: await card() })
      p = await head()
      await h.down(p)
      await sleep(800)
      await glide(h, p, { x: p.x + 60, y: p.y + 80 })
      await sleep(100)
      await h.up()
      await sleep(600)
      r = await card()
      check(`${who}: 켜진 뒤 안쪽에 놓으면 크기 그대로 옮겨짐`, Math.abs(r.w - r0.w) < 1 && Math.abs(r.x - r0.x - 60) < 10, { r0, r })
    })
    await step(`${who}: 밀기 · 끌다 멈춤`, async () => {
      await fresh()
      const h = await hand(page)
      const cam = () => page.evaluate(() => new URL(location.href).searchParams.get('cam'))
      let p = await head(), edge = { x: dev.w - 8, y: 380 }
      await h.down(p)
      await glide(h, p, edge)
      await sleep(900)
      const pushed = await live(page)
      const r1 = await rectOf(page, item(root.id))
      await h.up()
      await sleep(500)
      check(`${who}: 멈추지 않고 끝으로 가면 화면이 밀리고 안 켜짐`, pushed === null && r1 !== null, { pushed, cam: await cam() })
      await fresh()
      p = await head()
      const mid = { x: dev.w / 2 + 50, y: 260 }
      await h.down(p)
      await glide(h, p, mid)
      await sleep(750)
      const on = await live(page), a = await rectOf(page, item(root.id))
      await glide(h, mid, edge)
      await sleep(700)
      const b = await rectOf(page, item(root.id)), hit = await live(page)
      await h.up()
      await sleep(600)
      check(`${who}: 끌다 멈추면 켜지고 그 뒤엔 안 밀림`, on === '' && hit === 'r' && nearR(a, b, 0.5), { on, hit, a, b })
      // 켜질 때 손 밑의 칸: 0.6초 더 머물러야
      await patchCard(f.id, { x: 0, y: 760, w: 480, h: 320 })
      await sleep(600)
      p = { ...(await head()), x: 30 }
      await h.down(p)
      await sleep(700)
      await glide(h, p, { x: 30, y: p.y + 14 }, 3)
      const l0 = await live(page)
      if (l0 === null) info(JSON.stringify({ p, r: await card(), at: await page.evaluate(({ x, y }) => document.elementsFromPoint(x, y).slice(0, 4).map((e) => e.outerHTML.slice(0, 140)), p) })), await page.screenshot({ path: `${OUT6}/es-lock.png` })
      await sleep(700)
      const l1 = await live(page)
      await h.up()
      check(`${who}: 켜질 때 손 밑의 칸은 더 머물러야 골라짐`, l0 === '' && l1 === 'l', { l0, l1 })
    })
    await page.context().close()
  }
}

// ===== es-first · es-off · es-save 공용 =====
// 탁자 하나에 폴더 카드 하나(부모 = 모아 보기, 멀리 있음)
async function oneCard(name, rect) {
  const hash = await newBoard(name)
  const root = (await must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  const c = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: await mkFolder(), parentId: root.id })
  await patchCard(c.id, rect)
  return { hash, id: c.id, root: root.id }
}
const srv = async (b, id = b.id) => (await must('GET', `/boards/${b.hash}`)).cards.find((c) => c.id === id)
const geo = (c) => c && { x: c.x, y: c.y, w: c.w, h: c.h, area: c.area && { key: c.area.key, slot: c.area.slot }, snap: c.snap?.slot ?? null, zoneId: c.zoneId }
const openAt = async (page, b) => {
  await goBoard(page, b.hash, '0,0,0.5')
  await page.waitForSelector(item(b.id), { timeout: 15000 })
  await sleep(300)
}
const marks = (page, sel) => page.locator(sel).count()
// 머리 띠를 잡고 가만히(켜짐 대기) -> to로 끎. 놓지는 않음
async function pickUp(page, id, to, { still = 900 } = {}) {
  const h = await hand(page), p = await headAt(page, id, 0.3, 0.4)
  await h.down(p)
  await sleep(still)
  const on = await live(page)
  if (to) {
    await glide(h, p, to)
    await sleep(150)
  }
  return { h, p, on }
}
const drop = async (h) => {
  await h.up()
  await sleep(800)
}
const PC0 = { x: 1200, y: 500, w: 480, h: 320 } // 배율 0.5 화면 600..840 x 250..410

// ===== es-first: 공유 구역·등록한 위치가 화면 가장자리보다 먼저 =====
// 화면 (20, 420) = 왼쪽 가장자리 띠(64px) 안이면서, WALL 사각형(화면 0..400 x 100..700)의 왼쪽 벽
const WALL = { x: 0, y: 200, w: 800, h: 1200 }, HIT = { x: 20, y: 420 }
const HALFL = { x: 8, y: 208, w: 388, h: 1184 } // 그 사각형의 왼쪽 반(벽 8, 칸 사이 8)
const WIDE = { x: -400, y: -200, w: 1600, h: 2200 } // 화면 -200..600: HIT가 구역 안이지만 벽에서 멂
async function gEsFirst() {
  const edgeL = cellOf(PC14, 'l')
  const page = await openPage(PC14, { who: 'es-first' })
  await step('(대조) 구역·위치 없이 같은 자리', async () => {
    const b = await oneCard('f24-first0', PC0)
    await openAt(page, b)
    const { h, on } = await pickUp(page, b.id, HIT)
    const hit = await live(page), zone = await marks(page, '[data-zone-snap]')
    await sleep(900)
    await drop(h)
    const c = await srv(b), r = await rectOf(page, item(b.id))
    check('(대조) 구역·위치가 없으면 화면 왼쪽 반 칸(저장 열쇠 screen)', on === '' && hit === 'l' && !zone && c.area?.key === 'screen' && nearR(r, edgeL), { on, hit, zone, c: geo(c), r })
  })
  await step('공유 구역의 벽', async () => {
    const b = await oneCard('f24-first1', PC0)
    const z = await must('POST', `/boards/${b.hash}/zones`, { name: '먼저', ...WALL })
    await openAt(page, b)
    const { h, on } = await pickUp(page, b.id, HIT)
    const hit = await live(page), cell = await marks(page, '[data-edge-cell]'), zone = await marks(page, '[data-zone-snap]')
    await sleep(900)
    await drop(h)
    const c = await srv(b)
    check('구역 벽과 화면 가장자리가 겹치면 구역 칸만 미리보기', on === '' && hit === '' && !cell && zone > 0, { on, hit, cell, zone })
    check('놓으면 구역의 왼쪽 반 칸(화면 칸 아님)', c.snap?.slot === 'l' && c.zoneId === z.id && c.area === null && nearR(c, HALFL), { c: geo(c), want: HALFL })
  })
  await step('공유 구역 안(벽에서 멂)', async () => {
    const b = await oneCard('f24-first2', PC0)
    const z = await must('POST', `/boards/${b.hash}/zones`, { name: '안', ...WIDE })
    await openAt(page, b)
    const { h } = await pickUp(page, b.id, HIT)
    const hit = await live(page), zone = await marks(page, '[data-zone-snap]')
    await drop(h)
    const c = await srv(b), r = await rectOf(page, item(b.id))
    check('구역 안이라도 벽에서 멀면 화면 칸 크기 + 그 구역 카드가 됨', hit === 'l' && !zone && nearR(r, edgeL) && c.zoneId === z.id && c.area?.key === 'screen' && c.snap === null, { hit, zone, c: geo(c), r })
  })
  await step('등록한 위치(A)의 벽', async () => {
    const b = await oneCard('f24-first3', PC0)
    // 저장값 = 가운데·배율·화면 크기(영역 = 화면 크기 / 배율 = WALL)
    const spot = { x: WALL.x + WALL.w / 2, y: WALL.y + WALL.h / 2, s: 1.25, t: 1, id: 'area-a', sw: WALL.w * 1.25, sh: WALL.h * 1.25 }
    const p2 = await openPage(PC14, { who: 'es-first-spot', init: `localStorage.setItem('nexus.user.desk.camSpots', ${JSON.stringify(JSON.stringify({ [b.hash]: { A: spot } }))})` })
    await openAt(p2, b)
    const { h, on } = await pickUp(p2, b.id, HIT)
    const hit = await live(p2), cell = await marks(p2, '[data-edge-cell]'), zone = await marks(p2, '[data-zone-snap]')
    await sleep(900)
    await drop(h)
    const c = await srv(b)
    check('위치 영역 벽과 화면 가장자리가 겹치면 위치 칸만 미리보기', on === '' && hit === '' && !cell && zone > 0, { on, hit, cell, zone })
    check('놓으면 위치의 왼쪽 반 칸(열쇠 = 그 위치)', c.area?.key === 'area-a' && c.area.slot === 'l' && nearR(c, HALFL), { c: geo(c), want: HALFL })
    await p2.context().close()
  })
  await page.context().close()
}

// ===== es-off: 켜지지 않거나 꺼지는 때 =====
// 두 손가락(CDP). pts = [{x,y,id}]
async function touches(page) {
  const cdp = await page.context().newCDPSession(page)
  return (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
}
const slide = async (send, from, to, rest = [], n = 12) => {
  for (let i = 1; i <= n; i++) {
    await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n, id: from.id }, ...rest])
    await sleep(16)
  }
}
const PH0 = { x: 60, y: 300, w: 480, h: 320 }
async function gEsOff() {
  const phone = await openPage(PHONE, { who: 'es-off-m' })
  const edge = { x: PHONE.w - 20, y: 420, id: 1 }, second = { x: 150, y: 600, id: 2 }
  const start = async (name) => {
    const b = await oneCard(name, PH0)
    await openAt(phone, b)
    const send = await touches(phone), p = { ...(await headAt(phone, b.id, 0.3, 0.4)), id: 1 }
    await send('touchStart', [p])
    await sleep(900)
    return { b, send, p, on: await live(phone) }
  }
  await step('(대조) 둘째 손가락 없이', async () => {
    const { b, send, p, on } = await start('f24-off0')
    await slide(send, p, edge)
    await sleep(150)
    const hit = await live(phone)
    await send('touchEnd', [])
    await sleep(800)
    const c = await srv(b)
    check('(대조) 같은 길을 한 손가락으로 = 오른쪽 반 칸에 맞춤', on === '' && hit === 'r' && c.area?.key === 'screen', { on, hit, c: geo(c) })
  })
  await step('끄는 중 둘째 손가락 = 크기 조절', async () => {
    const { b, send, p, on } = await start('f24-off1')
    await slide(send, p, edge)
    await sleep(150)
    const hit = await live(phone)
    await send('touchStart', [edge, second])
    await sleep(200)
    const off = await live(phone), cell = await marks(phone, '[data-edge-cell]')
    const r0 = await rectOf(phone, item(b.id))
    const end = { x: second.x - 60, y: second.y + 80, id: 2 }
    await slide(send, second, end, [edge])
    await sleep(900) // 켜짐 대기(0.6초)보다 오래 머물러도 다시 안 켜짐
    const again = await live(phone), r1 = await rectOf(phone, item(b.id))
    await send('touchEnd', [])
    await sleep(900)
    const c = await srv(b), after = await live(phone)
    check('켜진 채 오른쪽 칸을 고른 뒤 둘째 손가락 = 표시·미리보기 사라짐', on === '' && hit === 'r' && off === null && !cell, { on, hit, off, cell })
    check('크기 조절이 되고(대조: 둘째 손가락이 먹음), 머물러도 다시 안 켜짐', (Math.abs(r1.w - r0.w) > 20 || Math.abs(r1.h - r0.h) > 20) && again === null, { r0, r1, again })
    check('놓아도 가장자리 칸에 안 맞춰짐', after === null && c.area === null && (Math.abs(c.w - PH0.w) > 20 || Math.abs(c.h - PH0.h) > 20), { c: geo(c) })
  })
  await step('누르고만 있다 둘째 손가락(핀치)', async () => {
    const { b, send, p, on } = await start('f24-off2')
    await send('touchStart', [p, second])
    await sleep(200)
    const off = await live(phone)
    await slide(send, second, { x: second.x + 30, y: second.y + 40, id: 2 }, [p])
    await sleep(900)
    const again = await live(phone)
    await send('touchEnd', [])
    await sleep(800)
    const c = await srv(b)
    check('켜진 뒤 움직이기 전에 둘째 손가락 = 꺼지고 카드 그대로', on === '' && off === null && again === null && c.area === null && nearR(c, PH0), { on, off, again, c: geo(c) })
  })
  await phone.context().close()

  const pc = await openPage(PC14, { who: 'es-off-p' })
  const AT = { x: 45, y: 420 } // 왼쪽 띠 안, 화면 밀기(28px) 밖
  const C1 = { x: 1200, y: 500, w: 480, h: 320 }, C2 = { x: 1200, y: 900, w: 480, h: 320 }
  const pair = async (name) => {
    const b = await oneCard(name, C1)
    const d = await must('POST', `/boards/${b.hash}/cards`, { kind: 'folder', nodeId: await mkFolder(), parentId: b.root })
    await patchCard(d.id, C2)
    b.id2 = d.id
    await openAt(pc, b)
    await pc.waitForSelector(item(b.id2))
    return b
  }
  // 누름 -> 0.9초 -> AT로 끌기. 두 시점의 표시
  const tryEdge = async (id, to = AT) => {
    const { h, on } = await pickUp(pc, id, to)
    await sleep(300)
    const moved = await live(pc)
    await drop(h)
    return { on, moved }
  }
  const selN = () => marks(pc, '[data-board-picked]')
  await step('선택 모드', async () => {
    const b = await pair('f24-off-sel')
    const tapHead = await headAt(pc, b.id, 0.3, 0.4)
    await pc.mouse.move(tapHead.x, tapHead.y)
    await pc.mouse.down()
    await sleep(900)
    const base = await live(pc)
    await pc.mouse.up()
    await sleep(500)
    check('(대조) 기본 모드에서는 그 머리 띠에서 켜짐', base === '', { base })
    await pc.evaluate(() => document.activeElement?.blur())
    await pc.keyboard.down('Control')
    await sleep(950)
    await pc.keyboard.up('Control')
    await waitFor(() => marks(pc, '[data-sel-pill]'), 3000)
    const sel = await marks(pc, '[data-sel-pill]')
    const pickAt = async (id) => {
      const p = await headAt(pc, id, 0.3, 0.4)
      await pc.mouse.click(p.x, p.y)
      await sleep(500)
    }
    await pickAt(b.id)
    await pickAt(b.id2)
    const n = await selN()
    const a0 = await srv(b), d0 = await srv(b, b.id2)
    const two = await tryEdge(b.id)
    const a1 = await srv(b), d1 = await srv(b, b.id2)
    check('(준비) 선택 모드에서 2장 고름', sel > 0 && n === 2, { sel, n })
    check('여러 장 같이 끌기 = 안 켜짐', two.on === null && two.moved === null, two)
    check('2장이 같이 옮겨지고 크기 그대로·저장 열쇠 없음', a1.x !== a0.x && a1.x - a0.x === d1.x - d0.x && a1.y - a0.y === d1.y - d0.y && a1.w === C1.w && d1.w === C2.w && a1.area === null && d1.area === null, { a: geo(a1), d: geo(d1) })
    await pickAt(b.id2) // 1장만 고른 상태
    const a2 = await srv(b), one = await tryEdge(b.id, { x: AT.x, y: AT.y + 40 }), a3 = await srv(b)
    check('선택 모드에서 1장 끌기도 안 켜짐', (await selN()) === 1 && one.on === null && one.moved === null && a3.area === null && a3.w === C1.w && (a3.x !== a2.x || a3.y !== a2.y), { ...one, a: geo(a3) })
    await pc.keyboard.press('Escape')
    await sleep(400)
  })
  await step('이동 모드', async () => {
    const b = await oneCard('f24-off-cam', C1)
    await openAt(pc, b)
    await pc.locator('[data-cam-toggle]').click()
    await waitFor(() => marks(pc, '[data-cam-pill]'), 3000)
    const cam = await marks(pc, '[data-cam-pill]')
    const got = await tryEdge(b.id)
    const c = await srv(b)
    check('이동 모드 = 머리 띠를 눌러도 안 켜지고 카드 그대로', cam > 0 && got.on === null && got.moved === null && nearR(c, C1) && c.area === null, { cam, ...got, c: geo(c) })
    await pc.keyboard.press('Escape')
    await sleep(300)
    if (await marks(pc, '[data-cam-pill]')) await pc.keyboard.press('Escape')
    await openAt(pc, b)
    const { h, on } = await pickUp(pc, b.id)
    await drop(h)
    check('(대조) 이동 모드를 끄면 같은 카드에서 켜짐', (await marks(pc, '[data-cam-pill]')) === 0 && on === '', { on })
  })
  await pc.context().close()

  await step('방문자', async () => {
    const b = await oneCard('f24-off-v', { x: 0, y: 0, w: 480, h: 320 })
    const z = await must('POST', `/boards/${b.hash}/zones`, { name: '방문', ...WIDE })
    await must('PUT', `/zones/${z.id}/members`, { members: [{ userId: T.O.uid, level: 20 }, { userId: T.V.uid, level: 10 }] })
    const C = { x: 400, y: 400, w: 480, h: 320 } // 화면 200..440 x 200..360
    const run = async (state, who) => {
      await patchCard(b.id, C)
      const page = await openPage(PC14, { state, who })
      await openAt(page, b)
      const { h, on } = await pickUp(page, b.id, AT)
      await sleep(300)
      const moved = await live(page)
      await drop(h)
      const c = await srv(b)
      await page.context().close()
      return { on, moved, c }
    }
    const o = await run(T.stateO, 'es-off-o')
    check('조작 방문자 = 안 켜짐(카드는 옮겨지고 크기 그대로)', o.c.zoneId === z.id && o.on === null && o.moved === null && o.c.area === null && o.c.w === C.w && o.c.h === C.h && o.c.x !== C.x, { on: o.on, moved: o.moved, c: geo(o.c) })
    const v = await run(T.stateV, 'es-off-v')
    check('보기 방문자 = 안 켜짐(카드 그대로)', v.on === null && v.moved === null && v.c.area === null && nearR(v.c, C), { on: v.on, moved: v.moved, c: geo(v.c) })
    const a = await run(T.state, 'es-off-a')
    check('(대조) 주인이 같은 탁자·같은 길 = 켜지고 왼쪽 반 칸', a.on === '' && a.moved === 'l' && a.c.area?.key === 'screen', { on: a.on, moved: a.moved, c: geo(a.c) })
  })
}

// ===== es-save: 맞춘 것이 저장됨 =====
async function gEsSave() {
  for (const dev of [PC14, PHONE]) {
    const who = dev.touch ? '폰' : 'PC', C0 = dev.touch ? PH0 : PC0
    const page = await openPage(dev, { who: 'es-save' })
    for (const k of ['tr', 'c']) {
      await step(`${who} ${k}: 새로고침 · 끌어내기`, async () => {
        const b = await oneCard(`f24-save-${dev.touch ? 'm' : 'p'}-${k}`, C0)
        await openAt(page, b)
        const { h } = await pickUp(page, b.id, spotOf(dev, k))
        await drop(h)
        const c1 = await srv(b), r1 = await rectOf(page, item(b.id))
        const want = cellOf(dev, k)
        await openAt(page, b) // 주소를 다시 엶 = 새로고침(카메라 같음)
        const c2 = await srv(b), r2 = await rectOf(page, item(b.id))
        check(`${who} ${k}: 새로고침해도 같은 자리·크기(저장됨)`, c1.area?.key === 'screen' && !nearR(want, { x: C0.x / 2, y: C0.y / 2, w: C0.w / 2, h: C0.h / 2 }, 20) && nearR(r1, want) && nearR(r2, want) && nearR(c2, c1, 0.01) && c2.area?.key === 'screen', { c1: geo(c1), c2: geo(c2), r1, r2, want })
        const p = await headAt(page, b.id, 0.3, 0.4), h2 = await hand(page)
        await h2.down(p)
        await glide(h2, p, { x: p.x - 90, y: p.y + 90 })
        await drop(h2)
        const c3 = await srv(b)
        await openAt(page, b)
        const c4 = await srv(b), r4 = await rectOf(page, item(b.id))
        check(`${who} ${k}: 끌어내면 맞추기 전 크기, 새로고침해도 그대로`, c2.area?.key === 'screen' && c2.w !== C0.w && c3.area === null && c3.w === C0.w && c3.h === C0.h && nearR(c4, c3, 0.01) && Math.abs(r4.w - C0.w / 2) < 1.5 && Math.abs(r4.h - C0.h / 2) < 1.5, { c3: geo(c3), c4: geo(c4), r4 })
      })
    }
    await page.context().close()
  }
}

// ===== es-label(EB): 머리 띠를 탭한 뒤 뜨는 부모 라벨이 머리 띠를 안 덮음 = 1.5초 안에도 왼쪽 끝을 잡아 끌고 켤 수 있음 =====
async function gEsLabel() {
  const page = await openPage(PHONE, { who: 'es-label' })
  const b = await oneCard('f24-label', { x: 0, y: 370, w: 480, h: 320 })
  for (const y of [0, 110, 340, 370, 400, 760]) {
    await step(`폰: 카드 위 ${y / 2}px`, async () => {
      const C = { x: 0, y, w: 480, h: 320 }
      await patchCard(b.id, C)
      await openAt(page, b)
      const hd = await rectOf(page, `${item(b.id)} [data-card-head]`)
      await page.touchscreen.tap(150, hd.y + hd.h / 2)
      await sleep(450)
      const l = await rectOf(page, '[data-nav-label]')
      check(`폰: 카드 위 ${y / 2}px = 라벨이 떠 있고 머리 띠와 12px 넘게 떨어짐`, !!l && (l.y + l.h + 11.5 <= hd.y || l.y >= hd.y + hd.h + 11.5), { l, hd })
      const h = await hand(page), p = { x: 30, y: hd.y + hd.h / 2 }
      await h.down(p)
      await sleep(800)
      const on = await live(page)
      await glide(h, p, { x: 190, y: 330 })
      await drop(h)
      const c = await srv(b)
      check(`폰: 카드 위 ${y / 2}px = 탭 직후 왼쪽 끝을 눌러도 켜지고 끌면 옮겨짐`, on === '' && Math.abs(c.x - C.x) > 200, { on, c: geo(c) })
    })
  }
  await page.context().close()
}

const GROUPS = [['es-label', '머리 띠를 피하는 부모 라벨', gEsLabel], ['hk', '머리 띠 키보드', gHk], ['es-pc', '가장자리 맞춤 PC', () => gEs(PC14)], ['es-phone', '가장자리 맞춤 폰', () => gEs(PHONE)], ['kb', '키보드가 열린 동안 걸림', gKb], ['es-first', '구역·위치가 먼저', gEsFirst], ['es-off', '켜지지 않는 때', gEsOff], ['es-save', '저장', gEsSave]]
// ===== kb: 키보드가 열린 동안의 걸림(KE). 칸 = 키보드와 키 줄(40) 위, 여백 0. 밀어야 지나가는 거리 = hold.mjs =====
async function gKb() {
  const hash = await newBoard('f24-kb')
  const a = await runShell(hash, { x: 0, y: 0, w: 720, h: 448 })
  const page = await openPage(PHONE, { who: 'kb' })
  const H = PHONE.h - KB - 40, S = PHONE.w / 720, cardH = 448 * S, mid = (H - cardH) / 2 // 맞춘 자리: 가로 꽉, 세로 가운데
  const card = () => rectOf(page, item(a.id))
  const near = (v, w, tol = 1.5) => Math.abs(v - w) <= tol
  const ready = async () => {
    await kbClose(page)
    if (page.url().startsWith('http')) await page.evaluate(() => localStorage.removeItem('nexus.user.desk.kbCam')) // 앞 시험에서 손으로 맞춘 카메라 기억
    await goBoard(page, hash, '15,60,0.5', [a])
    await tapTerm(page, a)
    await sleep(400)
    await kbOpen(page)
    await sleep(700)
  }
  const drag = async (from, moves) => {
    const h = await hand(page), seen = []
    let at = from
    await h.down(at)
    for (const [dx, dy] of moves) {
      const to = { x: at.x + dx, y: at.y + dy }
      await glide(h, at, to, Math.ceil(Math.hypot(dx, dy) / 8))
      at = to
      await sleep(60)
      seen.push(await card())
    }
    await sleep(120)
    await h.up()
    await sleep(300)
    return seen
  }
  await step('키보드가 뜰 때 맞춤 = 걸림 선에 딱', async () => {
    await ready()
    const r = await card()
    check('카드가 가로로 꽉(여백 0), 세로는 키 줄 위 가운데', near(r.x, 0) && near(r.w, PHONE.w) && near(r.y, mid), { r, mid })
  })
  await step('아래·위 선', async () => {
    await ready()
    const low = await drag({ x: 195, y: 24 }, [[0, mid + 60], [0, 90], [0, 40]])
    check('내리면 카드 아래가 키 줄 바로 위에서 멈춤', near(low[0].y + low[0].h, H, 2) && near(low[1].y + low[1].h, H, 2), { low, H })
    check(`${EDGE_PX}px 넘게 밀면 지나감`, near(low[2].y + low[2].h, H + 190 - EDGE_PX, 12), { low, want: H + 190 - EDGE_PX })
    await kbClose(page)
    await ready()
    const up = await drag({ x: 195, y: H - 20 }, [[0, -(mid + 60)]])
    check('올리면 카드 위가 화면 위 끝에서 멈춤', near(up[0].y, 0, 2), up)
    await kbClose(page)
  })
  await step('옆 선: 맞춘 직후엔 안 걸리고, 벗어났다 오면 걸림', async () => {
    await ready()
    const r = await drag({ x: 120, y: H - 24 }, [[80, 0], [-130, 0]])
    check('맞춘 직후 옆으로 밀면 바로 움직임', r[0].x > 60, r[0])
    check('되돌아오면 옆 끝에서 멈춤', near(r[1].x, 0, 2), r[1])
    await kbClose(page)
  })
  await step('두 손가락: 카드 맞춤 배율에 걸림', async () => {
    await ready()
    const cdp = await page.context().newCDPSession(page)
    const two = (d) => [{ x: 195 - d / 2, y: 230, id: 0 }, { x: 195 + d / 2, y: 230, id: 1 }]
    const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const pinch = async (from, to, stop) => {
      await send('touchStart', [two(from)[0]])
      await send('touchStart', two(from))
      let d = from, hit = null
      while (d !== to) {
        d = d < to ? Math.min(to, d + 2) : Math.max(to, d - 2)
        await send('touchMove', two(d))
        await sleep(16)
        if (stop && hit === null && Math.abs((await camOf(page)).s - S) < 5e-4) ((hit = d), (to = d + stop))
      }
      const s = (await camOf(page)).s
      await send('touchEnd', [])
      await sleep(700)
      return { hit, s }
    }
    const big = await pinch(70, 310)
    check(`맞춘 배율에서 벌리면 ${ZOOM_PX}px 뒤 확대`, big.s > S * 1.3, big)
    await kbClose(page)
    await ready()
    await pinch(300, 60)
    const small = (await camOf(page)).s
    check('(준비) 맞춤보다 작게 줄임', small < S - 0.02, { small, S })
    const b = await pinch(60, 320, ZOOM_PX - 20)
    check(`벌리면 맞춤 배율에 걸려 ${ZOOM_PX - 20}px 더 벌려도 그대로`, b.hit !== null && Math.abs(b.s - S) < 5e-4, { b, S })
    const r = await card()
    check('손을 떼면 맞춤 자리로(키 줄 위 가운데)', near(r.x, 0) && near(r.y, mid), { r, mid })
    await page.screenshot({ path: `${OUT6}/kb-fit.png` })
    await kbClose(page)
    await sleep(600)
    const k = await camOf(page)
    check('키보드를 닫으면 열기 전 배율로 돌아감', Math.abs(k.s - 0.5) < 1e-3, k)
  })
}

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}

const hard = setTimeout(async () => {
  console.log('시간 초과(20분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 20 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  T.A = await env.makeUser('f24-a') // 첫 회원(관리자) = 탁자 주인
  T.V = await env.makeUser('f24-v') // 보기 방문자
  T.O = await env.makeUser('f24-o') // 조작 방문자
  T.inst = await env.startWorker(T.A)
  console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)
  T.devFolder = await mkNode(T.A, 'FOLDER', 'f6-dev', { dev: 'f4-chk' })
  T.cwd = join(env.work, 'wrk')
  writeFileSync(join(T.cwd, 'raw.py'), RAW_PY)
  await sleep(700)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄 + 계정별 로그인 쿠키
  for (const [key, name] of [['state', 'f24-a'], ['stateV', 'f24-v'], ['stateO', 'f24-o']]) {
    const ctx = await T.browser.newContext({ viewport: { width: 1280, height: 800 } })
    const warm = await ctx.newPage()
    await warm.goto(`${WEB_URL}/login`)
    await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
    if (key === 'state') {
      await sleep(1500)
      await warm.reload()
    }
    await loginUI(warm, name)
    await sleep(300)
    T[key] = await ctx.storageState()
    await ctx.close()
  }
  // 실행 탭: 계정 A, 기본 탁자만 봄(f3-term과 같음)
  const rctx = await T.browser.newContext({ viewport: { width: 800, height: 600 }, storageState: T.state })
  T.runner = await rctx.newPage()
  T.runner.on('console', (m) => m.type() === 'error' && ERR.push({ group: 'runner', who: 'runner', text: m.text(), url: m.location().url }))
  await T.runner.goto(`${WEB_URL}/`)
  await T.runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => T.runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(전 묶음, 로그인 전 401 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(흔들림 원인 후보)`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup (정리) ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
const count = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${count(r, 'PASS')} | ${count(r, 'FAIL')} | ${count(r, 'SKIP')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${count(results, 'PASS')} · 실패 ${fails.length} · 건너뜀 ${count(results, 'SKIP')} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 400) : ''}`)
for (const r of results.filter((x) => x.status === 'SKIP')) console.log(`  SKIP [${r.group}] ${r.name} -- ${r.note}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT6}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
