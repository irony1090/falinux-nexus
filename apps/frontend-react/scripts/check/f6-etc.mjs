// F6 시험 묶음 input(터미널이 아닌 입력칸 = 보드 기본 맞춤)·pc(터치 없음)·ios(가짜 visualViewport 경로)
import {
  BAR, KB, PC, PHONE, around, barOf, blur, camOf, check, checkFit, cleanup, closeAll, count, focusOnly, focusedUid, goBoard, item, kbClose, kbOpen, look, mkFolder, newBoard, openPage,
  info, must, patchCard, rectOf, round, runShell, same, sameCam, sameRect, serverCard, serverSize, settle, sleep, step, takeOwner, tapTerm, termSize, waitFor,
} from './f6-lib.mjs'

const PATH_INPUT = '[data-path-input] input'
const NAME_INPUT = '[data-card-name] input'
const isFocused = (page, sel) => page.evaluate((sel) => document.activeElement === document.querySelector(sel), sel)

// 폴더 카드의 경로 줄 빈 곳을 누름 -> 직접 입력
async function tapPathBar(page, id) {
  const p = await page.evaluate((id) => {
    const c = document.querySelector(`[data-board-item="${id}"] [data-crumbs]`).getBoundingClientRect()
    return { x: c.right + 6, y: c.y + c.height / 2 }
  }, id)
  await page.touchscreen.tap(p.x, p.y)
  await sleep(300)
  return isFocused(page, PATH_INPUT)
}
async function doubleTapTitle(page, id) {
  const r = await rectOf(page, `${item(id)} [data-card-title]`)
  const at = { x: r.x + Math.min(12, r.w / 2), y: r.y + r.h / 2 }
  await page.touchscreen.tap(at.x, at.y)
  await sleep(90)
  await page.touchscreen.tap(at.x, at.y)
  await sleep(400)
  return isFocused(page, NAME_INPUT)
}
// 보드 기본 맞춤: 입력칸 가운데 = 보이는 영역 가운데, 배율 1 미만이면 1까지(화면에 들어가는 만큼)
async function checkInputFit(name, page, sel, before, visH) {
  const r = await rectOf(page, sel), k = await camOf(page)
  const c = { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  check(`${name}: 입력칸이 키보드 위 가운데`, Math.abs(c.x - page.dev.w / 2) <= 3 && Math.abs(c.y - visH / 2) <= 3, { center: round(c), want: { x: page.dev.w / 2, y: visH / 2 } })
  const world = r.w / k.s // 입력칸의 탁자 위 가로
  const want = Math.min((page.dev.w - 32) / world, Math.max(1, before.s))
  check(`${name}: 배율 ${want.toFixed(3)}(1 미만이면 1까지)`, Math.abs(k.s - want) <= 0.01, { s: k.s, want, before: before.s })
}
async function checkPlain(name, page) {
  const a = await around(page)
  check(`${name}: 키 줄 없음`, (await barOf(page)) === null)
  check(`${name}: 알약 띠·축소 지도 그대로`, a.foot === 'flex' && a.tools !== 'none', a)
}

export async function gInput() {
  const hash = await newBoard('f6-input')
  const t = await runShell(hash, { x: 48, y: 480, w: 720, h: 240 })
  const folder = await must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: await mkFolder(), at: { x: 48, y: 48 } })
  await patchCard(folder.id, { x: 48, y: 48, w: 320, h: 304 })
  const CAM = '0,200,0.75'
  const visH = PHONE.h - KB
  const page = await openPage(PHONE, { who: 'input-phone' })

  const run = async (name, focusIt, sel) => {
    check(`${name}: (준비) 입력칸 포커스`, await focusIt())
    await settle(page, 200)
    const k0 = await camOf(page)
    await kbOpen(page)
    await checkInputFit(name, page, sel, k0, visH)
    await checkPlain(name, page)
    check(`${name}: 입력칸 포커스 유지`, await isFocused(page, sel))
    await look(page, `input-${name.replace(/\s+/g, '-')}`)
    await kbClose(page)
    check(`${name}: 닫힘 = 열기 전 카메라`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    await page.keyboard.press('Escape')
    await blur(page)
    await sleep(300)
  }

  await step('폴더 카드 경로 입력', async () => {
    await goBoard(page, hash, CAM, [t])
    await page.waitForSelector(`${item(folder.id)} [data-crumbs]`, { timeout: 10000 })
    await sleep(500)
    await run('경로 입력', () => tapPathBar(page, folder.id), PATH_INPUT)
  })
  await step('카드 이름 고치기', async () => {
    await goBoard(page, hash, CAM, [t])
    await page.waitForSelector(`${item(folder.id)} [data-crumbs]`, { timeout: 10000 })
    await run('폴더 카드 이름', () => doubleTapTitle(page, folder.id), NAME_INPUT)
    await goBoard(page, hash, '0,-100,0.75', [t])
    await run('터미널 카드 이름', () => doubleTapTitle(page, t.id), NAME_INPUT)
  })
  // 방식 버튼이 폰 화면 밖일 수 있어 준비 누름은 click을 직접
  const toggleMode = async () => {
    await page.evaluate((id) => document.querySelector(`[data-board-item="${id}"] [data-act="kb-mode"]`).click(), t.id)
    await sleep(300)
  }
  await step('float 방식이어도 일반 입력칸은 기본 맞춤', async () => {
    await goBoard(page, hash, CAM, [t])
    await toggleMode()
    check('(준비) 방식 float', (await page.locator(`${item(t.id)} [data-act="kb-mode"]`).getAttribute('data-kb-mode')) === 'float')
    await blur(page)
    await run('float 방식 + 경로 입력', () => tapPathBar(page, folder.id), PATH_INPUT)
    await toggleMode()
  })
  await step('열린 채 터미널 <-> 일반 입력칸', async () => {
    await goBoard(page, hash, CAM, [t])
    await takeOwner(page, t)
    const card = await serverCard(hash, t.id)
    check('(준비) 경로 입력 포커스', await tapPathBar(page, folder.id))
    await settle(page, 200)
    const k0 = await camOf(page)
    await kbOpen(page)
    check('(준비) 터미널로 포커스', await focusOnly(page, t), await focusedUid(page))
    await settle(page)
    await checkFit('입력칸 -> 터미널: 카드 전체 맞춤', page, t, card, visH)
    const a = await around(page, t)
    check('입력칸 -> 터미널: 키 줄·알약 띠 숨김', !!(await barOf(page)) && a.foot === 'none', a)
    // 화면 밖일 수 있어 경로 줄을 직접 click
    await page.evaluate((id) => document.querySelector(`[data-board-item="${id}"] [data-path-bar]`).click(), folder.id)
    await settle(page)
    check('(준비) 터미널 -> 경로 입력 포커스', await isFocused(page, PATH_INPUT))
    await checkPlain('터미널 -> 입력칸', page)
    await checkInputFit('터미널 -> 입력칸', page, PATH_INPUT, { s: (await camOf(page)).s }, visH)
    await kbClose(page)
    check('닫힘 = 처음 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  })

  await step('(약속 밖) 입력칸 포커스 없이 높이가 줄었다 돌아옴', async () => {
    await goBoard(page, hash, CAM, [t])
    await blur(page)
    const k0 = await camOf(page)
    await kbOpen(page)
    await kbClose(page)
    info(`보드 입력칸에 포커스 없이 340 줄였다 되돌림: 카메라 ${JSON.stringify(round(k0))} -> ${JSON.stringify(round(await camOf(page)))}`)
  })

  await closeAll()
  await cleanup([hash], [])
}

export async function gPc() {
  const hash = await newBoard('f6-pc')
  const t = await runShell(hash, { x: 48, y: 48, w: 720, h: 448 })
  const page = await openPage(PC, { who: 'pc' })

  const once = async (name) => {
    check(`${name}: (준비) 크기 주인`, await takeOwner(page, t))
    check(`${name}: (준비) 터미널 클릭(고름 + 포커스)`, await tapTerm(page, t), await focusedUid(page))
    await settle(page)
    const k0 = await camOf(page), r0 = await rectOf(page, item(t.id)), size = await termSize(page, t.uid), server = await serverSize(t.uid), a0 = await around(page, t)
    check(`${name}: (준비) 알약 띠 보임, PgUp·PgDn 둘`, a0.foot === 'flex' && a0.pg === 2, a0)
    await kbOpen(page)
    const a = await around(page, t)
    check(`${name}: 창 높이 340 줄여도 키 줄 없음`, (await barOf(page)) === null)
    check(`${name}: 알약 띠·축소 지도 그대로`, a.foot === 'flex' && a.tools !== 'none', a)
    check(`${name}: PgUp·PgDn 버튼 그대로`, a.pg === 2, a)
    // 터치 기기가 아니면 키보드가 아니라 창 크기 변화 = 보드의 원래 규칙(화면 가운데 유지)으로 줄인 높이의 절반만(시험-F6-6, F6-Q5(PC 창 높이 줄임))
    check(`${name}: 키보드 맞춤 없음(배율 그대로, 화면 가운데 유지로 -${KB / 2}만)`, sameCam(await camOf(page), { ...k0, ty: k0.ty - KB / 2 }) && sameRect(await rectOf(page, item(t.id)), { ...r0, y: r0.y - KB / 2 }), { k0: round(k0), now: round(await camOf(page)) })
    check(`${name}: PTY 크기 그대로`, same(await termSize(page, t.uid), size) && same(await serverSize(t.uid), server), { size, now: await termSize(page, t.uid) })
    await look(page, name === 'PC' ? 'pc-shrunk' : 'pc-shrunk-float')
    await kbClose(page)
    check(`(약속 밖) ${name}: 줄였다 되돌려도 카메라 그대로`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  }
  await step('PC', async () => {
    await goBoard(page, hash, '0,0,1', [t])
    check('PC: 방식 버튼 없음', (await count(page, '[data-act="kb-mode"]')) === 0)
    await once('PC')
  })
  await step('PC, 저장된 방식이 float', async () => {
    await page.evaluate(() => localStorage.setItem('nexus.user.term.kbMode', '"float"'))
    await goBoard(page, hash, '0,0,1', [t])
    check('PC(float 저장): 방식 버튼 없음', (await count(page, '[data-act="kb-mode"]')) === 0)
    await once('PC(float 저장)')
  })

  await closeAll()
  await cleanup([hash], [])
}

// iOS = 레이아웃은 그대로, visualViewport만 줄고 위로 밀릴 수 있음(offsetTop)
const fakeViewport = () => {
  const real = window.visualViewport
  let kb = 0, off = 0
  const fake = new EventTarget()
  Object.defineProperties(fake, {
    width: { get: () => real.width },
    height: { get: () => real.height - kb },
    offsetTop: { get: () => off },
    offsetLeft: { get: () => 0 },
    pageTop: { get: () => off },
    pageLeft: { get: () => 0 },
    scale: { get: () => 1 },
  })
  real.addEventListener('resize', () => fake.dispatchEvent(new Event('resize')))
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake })
  window.__kb = (h, top = 0) => {
    kb = h
    off = top
    fake.dispatchEvent(new Event('resize'))
  }
}

export async function gIos() {
  const hash = await newBoard('f6-ios')
  const t = await runShell(hash, { x: 48, y: 48, w: 720, h: 448 })
  const page = await openPage(PHONE, { who: 'ios', init: fakeViewport })
  const visH = PHONE.h - KB
  const vv = async (h, top = 0) => {
    await page.evaluate(([h, top]) => window.__kb(h, top), [h, top])
    await settle(page)
  }
  const barAt = async (name, bottom) => {
    const b = await barOf(page)
    check(`${name}: 키 줄 아래 끝 = ${bottom}`, !!b && Math.abs(b.bottom - bottom) <= 1 && Math.abs(b.h - BAR) <= 0.5, round(b))
  }
  const floatAt = async (name, top) => {
    const r = await rectOf(page, item(t.id))
    check(`${name}: 띄운 카드 = (0, ${top}) ${PHONE.w}x${visH - BAR}`, sameRect(r, { x: 0, y: top, w: PHONE.w, h: visH - BAR }), round(r))
  }

  await step('카메라 방식', async () => {
    await goBoard(page, hash, '0,300,0.5', [t])
    check('(준비) 가짜 visualViewport', await page.evaluate(() => typeof window.__kb === 'function' && window.visualViewport.height === window.innerHeight))
    await takeOwner(page, t)
    check('(준비) 터미널 포커스', await tapTerm(page, t))
    await settle(page)
    const k0 = await camOf(page), card = await serverCard(hash, t.id)
    await vv(KB)
    check('(준비) 창 높이는 그대로', (await page.evaluate(() => window.innerHeight)) === PHONE.h)
    await barAt('열림', visH)
    check('알약 띠 숨김', (await around(page, t)).foot === 'none', await around(page, t))
    await checkFit('카드 전체가 보이는 영역의 키 줄 위', page, t, card, visH)
    await look(page, 'ios-cam')
    await vv(0)
    check('닫힘 = 키 줄 없음·처음 카메라', (await barOf(page)) === null && sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    await vv(56)
    // cam 묶음과 같이: 보드의 원래 규칙(화면 가운데 유지)으로 -28만, 키보드 맞춤·키 줄 없음
    check('56 줄임 = 키보드 아님(키 줄 없음, 배율 그대로, -28만)', (await barOf(page)) === null && sameCam(await camOf(page), { ...k0, ty: k0.ty - 28 }), { k0: round(k0), now: round(await camOf(page)) })
    await vv(0)
    check('56 되돌림 = 처음 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    // 밀어 올림(offsetTop)과 함께 열림
    await vv(KB, 120)
    await barAt('offsetTop 120으로 열림', 120 + visH)
    await checkFit('offsetTop 120: 보이는 영역 안에 맞춤', page, t, card, visH, { top: 120 })
    await vv(0)
    check('닫힘 = 처음 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  })

  await step('띄우기', async () => {
    await page.locator(`${item(t.id)} [data-act="kb-mode"]`).tap()
    await sleep(300)
    await focusOnly(page, t) // 작업F(bfb3e7b): 키보드가 닫힌 채 터치(이 단추)는 터미널 포커스를 풂 -> 키보드를 여는 쪽(vv(KB))이 터미널 포커스를 쥐도록 다시 줌
    const k0 = await camOf(page), r0 = await rectOf(page, item(t.id)), size = await termSize(page, t.uid)
    await vv(KB)
    await barAt('열림', visH)
    await floatAt('열림', 0)
    await look(page, 'ios-float')
    await vv(0)
    await waitFor(async () => same(await termSize(page, t.uid), size), 4000)
    check('닫힘 = 카드·카메라·PTY 복귀', sameRect(await rectOf(page, item(t.id)), r0) && sameCam(await camOf(page), k0) && same(await termSize(page, t.uid), size), { r0: round(r0), now: round(await rectOf(page, item(t.id))), size: await termSize(page, t.uid) })

    await vv(KB, 120)
    await barAt('offsetTop 120으로 열림', 120 + visH)
    await floatAt('offsetTop 120으로 열림', 120)
    await vv(0)
    await vv(KB)
    await floatAt('(준비) offsetTop 0으로 열림', 0)
    await vv(KB, 120)
    await barAt('열린 채 offsetTop 0 -> 120', 120 + visH)
    await floatAt('열린 채 offsetTop 0 -> 120', 120)
    await look(page, 'ios-float-offset-changed')
    await vv(0)
    check('닫힘 = 카드·카메라 복귀', sameRect(await rectOf(page, item(t.id)), r0) && sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  })

  await closeAll()
  await cleanup([hash], [])
}
