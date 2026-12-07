// F6 시험 묶음 float: 띄우기(F6-3b)·방식 버튼(F6-3c) — 화면 상자 · 맨 위 층 · 서버 크기 불변 · PTY(주인/아님) · 끌기·크기 없음 · 방식 바꾸기 · 새로고침 · 다른 터미널 · 태블릿
import {
  BAR, KB, PC, PHONE, TABLET, T, around, barOf, blur, camOf, check, checkFit, cleanup, closeAll, count, finger, focusOnly, focusedUid, goBoard, info, isOwner, item, kbClose, kbOpen, look, must, newBoard,
  openPage, patchCard, rectOf, round, runShell, same, sameCam, sameRect, serverCard, serverSize, settle, sleep, statusOf, step, takeOwner, tapTerm, termSel, termSize, typeLine, waitFor,
} from './f6-lib.mjs'

const btn = (run) => `${item(run.id)} [data-act="kb-mode"]`
const modeOf = (page, run) => page.locator(btn(run)).getAttribute('data-kb-mode')
const stored = (page) => page.evaluate(() => localStorage.getItem('nexus.user.term.kbMode'))
// 방식 버튼을 (필요할 때) 눌러 맞춤
async function setMode(page, run, want) {
  if ((await modeOf(page, run)) !== want) await page.locator(btn(run)).tap()
  await sleep(150)
}
const lines = (page, uid) =>
  page.evaluate((u) => {
    const b = window.__term.handleOf(u).term.buffer.active, out = []
    for (let i = 0; i < b.length; i++) out.push(b.getLine(i)?.translateToString(true) ?? '')
    return out.filter(Boolean)
  }, uid)
// 터미널 상자와 xterm 화면: 넘침·글자 칸 크기
const boxOf = (page, uid) =>
  page.evaluate((u) => {
    const box = document.querySelector(`[data-board-item] [data-term-uid="${u}"]`)
    const screen = box.querySelector('.xterm-screen')
    return { cw: box.clientWidth, ch: box.clientHeight, sw: box.scrollWidth, sh: box.scrollHeight, overflow: getComputedStyle(box).overflow, w: screen.offsetWidth, h: screen.offsetHeight }
  }, uid)
// 카드 자리 안 여러 점을 실제로 누가 받는지(다른 카드·구역이 위에 있으면 그 이름)
const coveredBy = (page, run) =>
  page.evaluate((id) => {
    const r = document.querySelector(`[data-board-item="${id}"]`).getBoundingClientRect()
    const bad = []
    for (const fx of [0.03, 0.3, 0.5, 0.7, 0.97])
      for (const fy of [0.02, 0.2, 0.45, 0.7, 0.98]) {
        const x = r.x + r.width * fx, y = r.y + r.height * fy
        const hit = document.elementFromPoint(x, y)
        if (hit?.closest(`[data-board-item="${id}"]`)) continue
        bad.push(`${Math.round(x)},${Math.round(y)}=${hit?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? hit?.closest('[data-zone-label],[data-zone-handle]')?.outerHTML.slice(0, 40) ?? hit?.tagName}`)
      }
    return bad
  }, run.id)
const zoneThings = async (page) => ({ label: await count(page, '[data-zone-label]'), handle: await count(page, '[data-zone-handle]') })
const floatRect = (dev, visH, { top = 0, bar = BAR } = {}) => ({ x: 0, y: top, w: dev.w, h: visH - bar })

export async function gFloat() {
  const hash = await newBoard('f6-float')
  const t1 = await runShell(hash, { x: 48, y: 48, w: 720, h: 448 })
  const t2 = await runShell(hash, { x: 48, y: 512, w: 720, h: 240 })
  await must('POST', `/boards/${hash}/zones`, { name: 'f6-구역', x: 0, y: 0, w: 1200, h: 1000 })
  const CAM = '0,100,0.5'
  const visH = PHONE.h - KB
  let page = await openPage(PHONE, { who: 'float-phone' })
  let folder

  const snap = async (p, run) => ({ rect: await rectOf(p, item(run.id)), size: await termSize(p, run.uid), server: await serverSize(run.uid), card: await serverCard(hash, run.id), k0: await camOf(p) })
  const checkFloat = async (name, p, run, vis = visH, opts) => {
    const want = floatRect(p.dev, vis, opts)
    const r = await rectOf(p, item(run.id)), k = await camOf(p)
    check(`${name}: 카드 = (0, ${want.y}) ${want.w}x${want.h}`, sameRect(r, want, 1.5), { got: round(r), want })
    check(`${name}: 배율 1`, Math.abs(k.s - 1) < 0.002, round(k))
  }
  const checkRestored = async (name, p, run, b, { size = true } = {}) => {
    check(`${name}: 카드 화면 자리·크기 = 열기 전`, sameRect(await rectOf(p, item(run.id)), b.rect), { before: round(b.rect), now: round(await rectOf(p, item(run.id))) })
    check(`${name}: 카메라 = 열기 전`, sameCam(await camOf(p), b.k0), { k0: round(b.k0), now: round(await camOf(p)) })
    if (size) {
      await waitFor(async () => same(await termSize(p, run.uid), b.size) && same(await serverSize(run.uid), b.server), 4000)
      check(`${name}: PTY 크기 = 열기 전(화면·서버)`, same(await termSize(p, run.uid), b.size) && same(await serverSize(run.uid), b.server), { before: b.size, screen: await termSize(p, run.uid), server: await serverSize(run.uid) })
    }
    check(`${name}: 서버의 카드 크기 그대로`, same(await serverCard(hash, run.id), b.card), { before: b.card, now: await serverCard(hash, run.id) })
  }

  await step('방식 버튼', async () => {
    await goBoard(page, hash, CAM, [t1, t2])
    check('기본 방식 = cam', (await modeOf(page, t1)) === 'cam' && (await modeOf(page, t2)) === 'cam', await modeOf(page, t1))
    check('(준비) 이 탭이 첫 터미널의 크기 주인', await takeOwner(page, t1))
    check('(준비) 터미널 포커스', await tapTerm(page, t1), await focusedUid(page))
    const k = await camOf(page), r = await rectOf(page, item(t1.id))
    await page.locator(btn(t1)).tap()
    await sleep(300)
    check('누르면 float', (await modeOf(page, t1)) === 'float', await modeOf(page, t1))
    // 작업F(bfb3e7b): 키보드가 닫힌 채 터치하면 터미널 포커스를 풂(뒤로 버튼으로 내린 키보드가 다시 안 뜨게). 이 단추는 그 뒤에도 방식만 바꿈
    check('키보드가 닫힌 채 눌러도 방식만 바뀌고 터미널 포커스는 풀림(작업F)', (await focusedUid(page)) === null, await focusedUid(page))
    check('모든 터미널에 하나(다른 카드 버튼도 float)', (await modeOf(page, t2)) === 'float', await modeOf(page, t2))
    check('이 브라우저에 저장(localStorage)', (await stored(page)) === '"float"', await stored(page))
    check('키보드가 닫힌 채 방식을 바꿔도 카드·카메라 그대로', sameRect(await rectOf(page, item(t1.id)), r) && sameCam(await camOf(page), k))
    await page.locator(btn(t1)).tap()
    await sleep(300)
    check('다시 누르면 cam', (await modeOf(page, t1)) === 'cam' && (await stored(page)) === '"cam"', { mode: await modeOf(page, t1), stored: await stored(page) })
    folder = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: T.devFolder, at: { x: 160, y: 160 } })
    await patchCard(folder.id, { x: 160, y: 160, w: 256, h: 256 }) // 띄운 자리를 가로지르는 위층 카드
    await page.waitForSelector(item(folder.id), { state: 'attached', timeout: 8000 })
    check('터미널이 아닌 카드에는 방식 버튼 없음', (await count(page, `${item(folder.id)} [data-act="kb-mode"]`)) === 0)
    await setMode(page, t1, 'float')
    await blur(page)
  })

  await step('띄우기(크기 주인 탭)', async () => {
    await goBoard(page, hash, CAM, [t1, t2])
    await takeOwner(page, t1)
    await settle(page, 200)
    const zones0 = await zoneThings(page)
    check('(준비) 구역 이름표·손잡이가 보이는 탁자', zones0.label > 0 && zones0.handle > 0, zones0)
    const z = await page.evaluate(([a, b]) => [a, b].map((s) => Number(getComputedStyle(document.querySelector(s)).zIndex)), [item(t1.id), item(folder.id)])
    check('(준비) 폴더 카드가 터미널보다 위층, 크기 조절 손잡이 있음', z[1] > z[0] && (await count(page, `[data-board-resize="${t1.id}"]`)) > 0, { z, resize: await count(page, `[data-board-resize="${t1.id}"]`) })
    check('(준비) 누르지 않고 포커스', await focusOnly(page, t1), await focusedUid(page))
    const b = await snap(page, t1)
    await kbOpen(page)
    await checkFloat('열림', page, t1)
    const bar = await barOf(page)
    check('키 줄은 띄운 상자 바로 아래', !!bar && Math.abs(bar.y - (visH - BAR)) <= 1, round(bar))
    check('서버의 카드 크기 그대로', same(await serverCard(hash, t1.id), b.card), await serverCard(hash, t1.id))
    const cov = await coveredBy(page, t1)
    check('맨 위 층: 상자 안 어느 점도 다른 카드·구역이 덮지 않음', cov.length === 0, cov.slice(0, 5))
    const zones = await zoneThings(page)
    check('띄운 동안 구역 이름표·손잡이 없음', zones.label === 0 && zones.handle === 0, zones)
    check('띄운 동안 크기 조절 손잡이 없음(그 카드)', (await count(page, `[data-board-resize="${t1.id}"]`)) === 0, await count(page, `[data-board-resize="${t1.id}"]`))
    const a = await around(page, t1)
    check('알약 띠·축소 지도·PgUp·PgDn 숨김', a.foot === 'none' && a.tools === 'none' && a.pg === 0, a)

    const size = await termSize(page, t1.uid)
    check('크기 주인: PTY 칸·줄이 상자에 맞게 바뀜', !same(size, b.size) && size.cols < b.size.cols, { before: b.size, now: size })
    await waitFor(async () => same(await serverSize(t1.uid), size), 4000)
    check('서버 process 크기 = 화면 xterm', same(await serverSize(t1.uid), size), { screen: size, server: await serverSize(t1.uid) })
    const box = await boxOf(page, t1.uid)
    const cell = { w: box.w / size.cols, h: box.h / size.rows }
    check('xterm 화면이 상자 안에 들어가고 남는 자리는 한 칸 안팎', box.w <= box.cw && box.h <= box.ch && box.cw - box.w < cell.w * 3 && box.ch - box.h < cell.h * 2, { box, cell })
    await typeLine(page, 'clear; stty size')
    const want = `${size.rows} ${size.cols}`
    check('셸의 stty size = 같은 값', !!(await waitFor(async () => (await lines(page, t1.uid)).includes(want), 5000)), { want, got: (await lines(page, t1.uid)).slice(-4) })
    await look(page, 'float-phone-owner')

    // 머리 띠를 끌어도 카드가 안 옮겨짐
    const f = await finger(page)
    const head = await rectOf(page, `${item(t1.id)} [data-card-head]`)
    const r0 = await rectOf(page, item(t1.id)), k = await camOf(page)
    await f.swipe({ x: head.x + 110, y: head.y + head.h / 2 }, 60, 140)
    await settle(page, 400)
    check('머리 띠를 끌어도 서버의 카드 자리 그대로', same(await serverCard(hash, t1.id), b.card), { before: b.card, now: await serverCard(hash, t1.id) })
    check('머리 띠를 끌어도 화면의 띄운 상자 그대로', sameRect(await rectOf(page, item(t1.id)), r0) && sameCam(await camOf(page), k), { before: round(r0), now: round(await rectOf(page, item(t1.id))), cam: [round(k), round(await camOf(page))] })
    check('(준비) 끈 뒤에도 포커스·키 줄', (await focusedUid(page)) === t1.uid && !!(await barOf(page)), await focusedUid(page))

    await kbOpen(page, 280)
    await checkFloat('높이 340 -> 280', page, t1, PHONE.h - 280)
    const size2 = await termSize(page, t1.uid)
    check('높아진 상자만큼 줄 수가 늘고 칸 수는 같음', size2.rows > size.rows && size2.cols === size.cols, { size, size2 })
    await kbOpen(page, KB)
    await checkFloat('다시 340', page, t1)
    await kbClose(page)
    await checkRestored('닫힘', page, t1, b)
    const zones1 = await zoneThings(page)
    check('닫힘: 구역 이름표·손잡이 복귀, 크기 조절 손잡이 복귀', same(zones1, zones0) && (await count(page, `[data-board-resize="${t1.id}"]`)) > 0, { zones0, zones1 })
    await blur(page)
  })

  await step('눌러서 포커스한 뒤 띄우기', async () => {
    check('(준비) 터미널을 누름', await tapTerm(page, t1), await focusedUid(page))
    await settle(page)
    const b = await snap(page, t1)
    await kbOpen(page)
    await checkFloat('열림(카드를 골라 앞으로 온 상태)', page, t1)
    await look(page, 'float-phone-tapped')
    await kbClose(page)
    await checkRestored('닫힘', page, t1, b)
    await blur(page)
  })

  await step('열린 채 방식 바꾸기', async () => {
    await goBoard(page, hash, CAM, [t1, t2])
    await takeOwner(page, t1)
    check('(준비) 터미널 포커스', await tapTerm(page, t1))
    await settle(page)
    const toggle = async (want) => {
      await page.locator(btn(t1)).tap()
      await settle(page)
      check(`(${want}) 눌러도 터미널 포커스 유지`, (await focusedUid(page)) === t1.uid && (await modeOf(page, t1)) === want, { focus: await focusedUid(page), mode: await modeOf(page, t1) })
    }
    const asCam = async (name, b) => {
      await checkFit(`${name}: 카메라 방식(카드 전체가 키 줄 위)`, page, t1, b.card, visH)
      await waitFor(async () => same(await termSize(page, t1.uid), b.size), 4000)
      check(`${name}: PTY 크기 = 열기 전`, same(await termSize(page, t1.uid), b.size) && same(await serverSize(t1.uid), b.server), { before: b.size, now: await termSize(page, t1.uid) })
    }

    // float로 열고 -> cam -> float -> cam -> 닫기
    await setMode(page, t1, 'float')
    let b = await snap(page, t1)
    await kbOpen(page)
    await checkFloat('float로 열림', page, t1)
    await toggle('cam')
    await asCam('float -> cam', b)
    await look(page, 'float-to-cam')
    await toggle('float')
    await checkFloat('cam -> float', page, t1)
    await toggle('cam')
    await asCam('다시 cam', b)
    await kbClose(page)
    await checkRestored('float로 열고 cam에서 닫음', page, t1, b)

    // cam으로 열고 -> float -> 닫기
    await setMode(page, t1, 'cam')
    b = await snap(page, t1)
    await kbOpen(page)
    await asCam('cam으로 열림', b)
    await toggle('float')
    await checkFloat('cam -> float', page, t1)
    await kbClose(page)
    await checkRestored('cam으로 열고 float에서 닫음', page, t1, b)

    // float로 열고 -> cam -> 닫기
    b = await snap(page, t1)
    await kbOpen(page)
    await toggle('cam')
    await kbClose(page)
    await checkRestored('float로 열고 바로 cam으로 바꿔 닫음', page, t1, b)
    await blur(page)
  })

  // 폰에서 입력칸 밖을 누르면 포커스가 먼저 빠지고 그다음 키보드가 닫힘. "닫히면 카드·카메라가 열리기 전으로"
  await step('포커스가 먼저 빠지고 키보드가 닫힘', async () => {
    const headBlank = () =>
      page.evaluate((id) => {
        const h = document.querySelector(`[data-board-item="${id}"] [data-card-head]`).getBoundingClientRect()
        const t = document.querySelector(`[data-board-item="${id}"] [data-card-title]`).getBoundingClientRect()
        return { x: t.right + 30, y: h.y + h.height / 2 }
      }, t1.id)
    for (const [mode, how] of [['cam', 'blur'], ['float', 'blur'], ['float', '머리 띠 누름']]) {
      const name = `${mode} 방식, ${how}`
      await goBoard(page, hash, CAM, [t1, t2])
      await takeOwner(page, t1)
      await setMode(page, t1, mode)
      check(`${name}: (준비) 터미널 포커스`, await tapTerm(page, t1), await focusedUid(page))
      await settle(page)
      const b = await snap(page, t1)
      await kbOpen(page)
      if (how === 'blur') await blur(page)
      else {
        const at = await headBlank()
        await page.touchscreen.tap(at.x, at.y)
      }
      await settle(page, 700)
      if ((await focusedUid(page)) !== null) {
        info(`${name}: 포커스가 터미널에 남음 — 이 경로는 해당 없음`)
        await kbClose(page)
        await blur(page)
        continue
      }
      if (mode === 'float') check(`${name}: 포커스가 빠지면 카드가 원래 크기로`, Math.abs((await rectOf(page, item(t1.id))).w - b.card.w * (await camOf(page)).s) <= 2, round(await rectOf(page, item(t1.id))))
      await kbClose(page)
      check(`${name}: 그 뒤 닫히면 열기 전 카메라`, sameCam(await camOf(page), b.k0), { k0: round(b.k0), now: round(await camOf(page)) })
    }
    await setMode(page, t1, 'float')
  })

  await step('새로고침 뒤 유지 · 다른 터미널(주인 아닌 탭)', async () => {
    await setMode(page, t1, 'float')
    await page.reload()
    await page.waitForSelector(`${item(t2.id)} ${termSel(t2.uid)} .xterm`, { state: 'attached', timeout: 15000 })
    await settle(page, 600)
    check('새로고침 뒤에도 float', (await modeOf(page, t1)) === 'float' && (await modeOf(page, t2)) === 'float', await modeOf(page, t1))
    await goBoard(page, hash, '0,-100,0.5', [t1, t2])
    // 서버는 그 탁자를 보는 탭에게 크기를 넘기므로, 주인 아닌 탭 = 둘째 탭(PC)이 먼저 가져간 상태
    const other = await openPage(PC, { who: 'float-owner-tab' })
    await goBoard(other, hash, '0,0,0.6', [t2])
    check('(준비) 둘째 탭이 둘째 터미널의 크기 주인', await takeOwner(other, t2))
    await waitFor(async () => !(await isOwner(page, t2.uid)), 5000)
    await settle(page)
    check('(준비) 이 탭은 둘째 터미널의 크기 주인 아님', !(await isOwner(page, t2.uid)))
    check('(준비) 둘째 터미널을 누름', await tapTerm(page, t2), await focusedUid(page))
    await settle(page)
    const b = await snap(page, t2)
    await kbOpen(page)
    await checkFloat('새로고침 뒤 다른 터미널도 띄움', page, t2)
    check('주인 아닌 탭: PTY 크기 그대로(화면·서버)', same(await termSize(page, t2.uid), b.size) && same(await serverSize(t2.uid), b.server), { before: b.size, screen: await termSize(page, t2.uid), server: await serverSize(t2.uid) })
    const box = await boxOf(page, t2.uid)
    check('주인 아닌 탭: 상자 안 스크롤(xterm이 상자보다 넓음)', box.overflow === 'auto' && box.sw > box.cw && box.w > box.cw, box)
    const f = await finger(page)
    const r = await rectOf(page, `${item(t2.id)} ${termSel(t2.uid)}`)
    await f.swipe({ x: r.x + r.w - 40, y: r.y + 60 }, -200, 0)
    const left = await page.evaluate((u) => document.querySelector(`[data-board-item] [data-term-uid="${u}"]`).scrollLeft, t2.uid)
    check('상자 안을 가로로 밀면 상자가 스크롤됨(카드는 그대로)', left > 20 && sameRect(await rectOf(page, item(t2.id)), floatRect(PHONE, visH)), { left })
    await look(page, 'float-not-owner')
    await kbClose(page)
    await checkRestored('닫힘', page, t2, b)
    await blur(page)
    await other.context().close()
  })

  await step('띄운 채 다른 터미널로 포커스', async () => {
    await goBoard(page, hash, CAM, [t1, t2])
    await takeOwner(page, t1)
    await setMode(page, t1, 'float')
    check('(준비) 첫 터미널 포커스', await tapTerm(page, t1))
    await settle(page)
    const b1 = await snap(page, t1), b2 = await snap(page, t2)
    await kbOpen(page)
    await checkFloat('첫 터미널 띄움', page, t1)
    check('(준비) 둘째로 포커스', await focusOnly(page, t2), await focusedUid(page))
    await settle(page)
    await checkFloat('둘째 터미널로 포커스 = 그 카드를 띄움', page, t2)
    const r1 = await rectOf(page, item(t1.id))
    check('첫 카드는 원래 크기로', Math.abs(r1.w - b1.card.w) <= 1.5 && Math.abs(r1.h - b1.card.h) <= 1.5, { r1: round(r1), card: b1.card })
    await waitFor(async () => same(await termSize(page, t1.uid), b1.size), 4000)
    check('첫 터미널 PTY 크기 복귀', same(await termSize(page, t1.uid), b1.size) && same(await serverSize(t1.uid), b1.server), { before: b1.size, now: await termSize(page, t1.uid) })
    await kbClose(page)
    check('닫힘 = 처음 열기 전 카메라', sameCam(await camOf(page), b1.k0), { k0: round(b1.k0), now: round(await camOf(page)) })
    check('닫힘: 두 카드 모두 원래 자리·크기', sameRect(await rectOf(page, item(t1.id)), b1.rect) && sameRect(await rectOf(page, item(t2.id)), b2.rect), { t1: round(await rectOf(page, item(t1.id))), t2: round(await rectOf(page, item(t2.id))) })
    await blur(page)
  })

  await step('띄운 채 실행이 끝남 = 키 줄 없으면 보이는 높이 전체', async () => {
    check('(준비) 둘째 터미널 포커스', await focusOnly(page, t2))
    await kbOpen(page)
    await checkFloat('(준비) 띄움', page, t2)
    await typeLine(page, 'exit')
    check('(준비) 셸이 끝남', !!(await waitFor(async () => (await statusOf(page, t2.uid)) === 'COMPLETED', 8000)), await statusOf(page, t2.uid))
    await settle(page)
    check('키 줄 없음', (await barOf(page)) === null)
    await checkFloat('상자 = 보이는 높이 전체', page, t2, visH, { bar: 0 })
    await look(page, 'float-ended')
    // 원인 구분용: 키보드 높이를 1px 바꿔 탁자를 다시 그리게 하면 상자 높이가 맞춰지는지
    await kbOpen(page, KB + 1)
    info(`키보드 높이를 1px 바꾼 뒤 상자 ${JSON.stringify(round(await rectOf(page, item(t2.id))))} (보이는 높이 ${PHONE.h - KB - 1})`)
    await kbClose(page)
    await blur(page)
  })

  await step('띄운 상태의 머리 띠 두 번(작업J 3단계) · (약속 밖) 두 손가락', async () => {
    await goBoard(page, hash, CAM, [t1])
    await takeOwner(page, t1)
    await setMode(page, t1, 'float')
    await tapTerm(page, t1)
    await settle(page)
    const k0 = await camOf(page)
    await kbOpen(page)
    const kOpen = await camOf(page)
    const head = await page.evaluate((id) => {
      const h = document.querySelector(`[data-board-item="${id}"] [data-card-head]`).getBoundingClientRect()
      const t = document.querySelector(`[data-board-item="${id}"] [data-card-title]`).getBoundingClientRect()
      return { x: t.right + 30, y: h.y + h.height / 2 }
    }, t1.id)
    await page.touchscreen.tap(head.x, head.y)
    await sleep(80)
    await page.touchscreen.tap(head.x, head.y)
    await settle(page, 700)
    // 작업J 3단계(JQ5 안 A): 띄운 카드의 머리 띠 두 번(키보드 열린 채) = 기억만 지우고 카메라는 안 움직임(띄운 채 그대로), 포커스·키 줄 유지
    await checkFloat('띄운 머리 띠 빈 자리 두 번(키보드 열린 채): 띄운 카드 그대로', page, t1)
    check('띄운 머리 띠 두 번: 카메라 안 움직임', sameCam(await camOf(page), kOpen), { kOpen: round(kOpen), now: round(await camOf(page)) })
    check('띄운 머리 띠 두 번: 포커스(터미널)·키 줄 유지', (await focusedUid(page)) === t1.uid && !!(await barOf(page)), { focus: await focusedUid(page), bar: await barOf(page) })
    await look(page, 'float-extra-dbltap')
    await kbClose(page)
    check('그 뒤 닫힘: 처음 카메라 복귀', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    await blur(page)
    await goBoard(page, hash, CAM, [t1])
    await takeOwner(page, t1)
    await tapTerm(page, t1)
    await settle(page)
    await kbOpen(page)
    const cdp = await page.context().newCDPSession(page)
    const h = await rectOf(page, `${item(t1.id)} [data-card-head]`)
    const pts = (d) => [{ x: h.x + 150 - d, y: h.y + h.h / 2, id: 1 }, { x: h.x + 240 + d, y: h.y + h.h / 2, id: 2 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) })
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(-i * 4) })
      await sleep(30)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await settle(page, 700)
    info(`띄운 머리 띠에서 두 손가락 오므리기 -> 카드 ${JSON.stringify(round(await rectOf(page, item(t1.id))))}, 배율 ${(await camOf(page)).s.toFixed(3)}`)
    await kbClose(page)
    await blur(page)
  })
  await page.context().close()

  await step('보기 방문자 띄우기', async () => {
    const zone = (await must('GET', `/boards/${hash}`)).zones[0]
    await must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: T.V.uid, level: 10 }] })
    const vp = await openPage(PHONE, { state: T.stateV, who: 'float-viewer' })
    await goBoard(vp, hash, CAM, [t1])
    check('보기 방문자 터치 기기에도 방식 버튼', (await count(vp, btn(t1))) === 1)
    await setMode(vp, t1, 'float')
    check('(준비) 방식 float, 터미널 포커스', (await modeOf(vp, t1)) === 'float' && (await tapTerm(vp, t1)), await focusedUid(vp))
    await settle(vp)
    const b = await snap(vp, t1)
    await kbOpen(vp)
    check('보기: 키 줄 없음', (await barOf(vp)) === null)
    await checkFloat('보기: 상자 = 보이는 높이 전체', vp, t1, visH, { bar: 0 })
    check('보기: PTY 크기 그대로', same(await termSize(vp, t1.uid), b.size) && same(await serverSize(t1.uid), b.server), { before: b.size, now: await termSize(vp, t1.uid) })
    await look(vp, 'float-viewer')
    await kbClose(vp)
    await checkRestored('보기: 닫힘', vp, t1, b)
  })

  await step('태블릿 띄우기', async () => {
    const tb = await openPage(TABLET, { who: 'float-tablet' })
    await patchCard(folder.id, { x: 800, y: 600 })
    await goBoard(tb, hash, '0,40,0.8', [t1])
    check('(준비) 태블릿: 크기 주인', await takeOwner(tb, t1))
    await setMode(tb, t1, 'float')
    check('(준비) 태블릿: 터미널 포커스', await tapTerm(tb, t1), await focusedUid(tb))
    await settle(tb)
    const b = await snap(tb, t1)
    await kbOpen(tb)
    await checkFloat('태블릿', tb, t1, TABLET.h - KB)
    const size = await termSize(tb, t1.uid)
    await waitFor(async () => same(await serverSize(t1.uid), size), 4000)
    check('태블릿: PTY가 상자에 맞게 바뀜(서버도)', !same(size, b.size) && same(await serverSize(t1.uid), size), { before: b.size, now: size, server: await serverSize(t1.uid) })
    check('태블릿: 맨 위 층', (await coveredBy(tb, t1)).length === 0, (await coveredBy(tb, t1)).slice(0, 4))
    await look(tb, 'float-tablet')
    await kbClose(tb)
    await checkRestored('태블릿: 닫힘', tb, t1, b)
    await kbOpen(tb)
    await tb.locator(btn(t1)).tap()
    await settle(tb)
    check('태블릿: 띄우기 -> 카메라 = 열기 전 카메라·크기', sameCam(await camOf(tb), b.k0) && sameRect(await rectOf(tb, item(t1.id)), b.rect), { k0: round(b.k0), now: round(await camOf(tb)) })
    await tb.locator(btn(t1)).tap()
    await settle(tb)
    await checkFloat('태블릿: 카메라 -> 띄우기', tb, t1, TABLET.h - KB)
    await kbClose(tb)
    await checkRestored('태블릿: 방식을 오간 뒤 닫힘', tb, t1, b)
  })

  await closeAll()
  await cleanup([hash], [])
}
