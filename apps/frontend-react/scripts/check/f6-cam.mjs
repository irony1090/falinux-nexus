// F6 시험 묶음 cam: 카메라 방식(F6-3a) — 카드 전체가 [보이는 영역 - 키 줄] 안 · 배율 한도 · 높이 바뀜 · 다른 터미널 · 닫힘 복귀 · 가로 600 경계 · 56 줄임
// + 작업K 폰(12-07) · MF2(탁자 포커스 규칙, 12-08): 모드(이동·선택, 이동 모드 = vault REF-move-mode.md)에 들어가면 포커스·고른 카드 해제, 끝에 안 되돌림 (PC는 f6-gesture.mjs 묶음 K)
import {
  BAR, KB, PHONE, TABLET, PAD, around, barOf, blur, camOf, check, checkFit, cleanup, closeAll, finger, focusOnly, focusedUid, goBoard, info, item, kbClose, kbOpen, look, near, newBoard, openPage, patchCard,
  rectOf, round, runShell, same, sameCam, sameRect, serverCard, serverSize, settle, skip, sleep, step, takeOwner, tapTerm, termSize,
} from './f6-lib.mjs'

export async function gCam() {
  const hash = await newBoard('f6-cam')
  const t = await runShell(hash, { x: 48, y: 48, w: 720, h: 240 })
  const visH = PHONE.h - KB
  const CAM = '0,300,0.5'
  let page = await openPage(PHONE, { who: 'cam-phone' })

  // 카드 크기를 바꾸고 새로 연 뒤 이 탭을 크기 주인으로(카드 크기가 바뀌면 PTY도 바뀌므로 "불변"을 볼 수 있음)
  const prepare = async (size, cam = CAM, p = page) => {
    await patchCard(t.id, { x: 48, y: 48, ...size })
    await goBoard(p, hash, cam, [t])
    const owned = await takeOwner(p, t)
    await settle(p, 200)
    return { card: await serverCard(hash, t.id), size: await termSize(p, t.uid), server: await serverSize(t.uid), k0: await camOf(p), owned }
  }
  const unchanged = async (what, before, p = page) => {
    check(`${what}: PTY 크기 그대로(화면·서버)`, same(await termSize(p, t.uid), before.size) && same(await serverSize(t.uid), before.server), { before: before.size, now: await termSize(p, t.uid), server: await serverSize(t.uid) })
    check(`${what}: 서버의 카드 크기 그대로`, same(await serverCard(hash, t.id), before.card), { before: before.card, now: await serverCard(hash, t.id) })
  }

  const CASES = [
    ['넓은 카드(720x240, 가로에 맞음)', { w: 720, h: 240 }, 'wide', CAM],
    ['긴 카드(320x800, 세로에 맞음)', { w: 320, h: 800 }, 'long', CAM],
    ['작은 카드(320x208, 확대)', { w: 320, h: 208 }, 'small', CAM],
    ['아주 큰 카드(2400x2400, 배율 하한 0.2)', { w: 2400, h: 2400 }, 'huge', '0,300,0.2'],
  ]
  for (const [name, size, key, cam] of CASES) {
    await step(name, async () => {
      const b = await prepare(size, cam)
      check(`${name}: (준비) 이 탭이 크기 주인`, b.owned)
      check(`${name}: (준비) 터미널 포커스`, await tapTerm(page, t), await focusedUid(page))
      await sleep(300)
      b.k0 = await camOf(page)
      await kbOpen(page)
      await checkFit(`${name}: 카드 전체(머리 띠 포함)가 키 줄 위, 가운데`, page, t, b.card, visH)
      const r = await rectOf(page, item(t.id))
      if (key !== 'huge') check(`${name}: 가로·세로 모두 보이는 칸 안`, r.x >= PAD - 1 && r.x + r.w <= PHONE.w - PAD + 1 && r.y >= PAD - 1 && r.y + r.h <= visH - BAR - PAD + 1, round(r))
      check(`${name}: (준비) 카메라가 실제로 움직임`, !sameCam(await camOf(page), b.k0), { k0: b.k0, now: await camOf(page) })
      await unchanged(`${name}: 열린 동안`, b)
      await look(page, `cam-${key}`)
      await kbClose(page)
      check(`${name}: 닫히면 열기 전 카메라`, sameCam(await camOf(page), b.k0), { k0: round(b.k0), now: round(await camOf(page)) })
      await unchanged(`${name}: 닫힌 뒤`, b)
      await blur(page)
    })
  }

  await step('키보드 높이가 바뀌면 다시 맞춤', async () => {
    const b = await prepare({ w: 320, h: 800 })
    await tapTerm(page, t)
    await sleep(300)
    b.k0 = await camOf(page)
    await kbOpen(page, 340)
    await checkFit('340 열림', page, t, b.card, PHONE.h - 340)
    await kbOpen(page, 280)
    await checkFit('340 -> 280(낮아진 키보드)에서 다시 맞춤', page, t, b.card, PHONE.h - 280)
    check('280에서 키 줄 아래 끝 = 보이는 아래 끝', Math.abs((await barOf(page))?.bottom - (PHONE.h - 280)) <= 1, await barOf(page))
    await kbOpen(page, 380)
    await checkFit('280 -> 380(높아진 키보드)에서 다시 맞춤', page, t, b.card, PHONE.h - 380)
    await kbClose(page)
    check('높이를 여러 번 바꾼 뒤 닫아도 처음 카메라', sameCam(await camOf(page), b.k0), { k0: round(b.k0), now: round(await camOf(page)) })
    await unchanged('높이 바꿈', b)
  })

  await step('포커스를 둔 채 다시 열기', async () => {
    const b = await prepare({ w: 720, h: 240 })
    await tapTerm(page, t)
    await sleep(300)
    b.k0 = await camOf(page)
    for (const n of [1, 2]) {
      await kbOpen(page)
      await checkFit(`${n}번째 열림 = 맞춤`, page, t, b.card, visH)
      await kbClose(page)
      check(`${n}번째 닫힘 = 처음 카메라`, sameCam(await camOf(page), b.k0), { k0: round(b.k0), now: round(await camOf(page)) })
    }
    // 포커스한 지 오래(1초 넘게) 된 뒤 카메라를 밀고 열면 "열리기 전" = 민 뒤의 카메라
    await sleep(1300)
    const f = await finger(page)
    await f.swipe({ x: 200, y: 120 }, -40, 60)
    await settle(page, 600)
    const k1 = await camOf(page)
    // 작업F(bfb3e7b): 키보드가 닫힌 채 터치하면 터미널 포커스를 풂(뒤로 버튼으로 내린 키보드가 다시 안 뜨게) -> 밀기 뒤 포커스를 프로그램으로 다시 줌
    const droppedByTouch = (await focusedUid(page)) === null
    await focusOnly(page, t)
    check('(준비) 바탕을 밀어 카메라를 옮김 + 터미널 포커스(밀기가 풀었으면 다시 줌)', !sameCam(k1, b.k0) && (await focusedUid(page)) === t.uid, { k0: round(b.k0), k1: round(k1), focus: await focusedUid(page), droppedByTouch })
    await kbOpen(page)
    await checkFit('카메라를 옮긴 뒤 열림 = 맞춤', page, t, b.card, visH)
    await kbClose(page)
    check('닫힘 = 열리기 직전(옮긴 뒤) 카메라', sameCam(await camOf(page), k1), { k1: round(k1), now: round(await camOf(page)) })
    await blur(page)
  })

  await step('열린 채 다른 터미널로 포커스', async () => {
    await patchCard(t.id, { x: 48, y: 48, w: 720, h: 240 })
    const t2 = await runShell(hash, { x: 48, y: 304, w: 720, h: 240 })
    await goBoard(page, hash, CAM, [t, t2])
    const c1 = await serverCard(hash, t.id), c2 = await serverCard(hash, t2.id)
    check('(준비) 첫 터미널 포커스', await tapTerm(page, t))
    await sleep(300)
    const k0 = await camOf(page)
    await kbOpen(page)
    await checkFit('첫 터미널에 맞춤', page, t, c1, visH)
    check('(준비) 둘째 터미널을 누름', await tapTerm(page, t2), await focusedUid(page))
    await settle(page)
    await checkFit('둘째 터미널로 포커스 = 그 카드에 맞춤', page, t2, c2, visH)
    check('키 줄 유지', !!(await barOf(page)))
    await look(page, 'cam-second')
    check('(준비) 다시 첫 터미널', await tapTerm(page, t), await focusedUid(page))
    await settle(page)
    await checkFit('다시 첫 터미널에 맞춤', page, t, c1, visH)
    await kbClose(page)
    check('닫힘 = 처음 열기 전 카메라(중간에 옮겨 다닌 자리 아님)', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    await moveAway(t2)
  })

  await step('56 줄임 = 키보드 아님', async () => {
    const b = await prepare({ w: 720, h: 240 })
    await tapTerm(page, t)
    await sleep(300)
    const k0 = await camOf(page), r0 = await rectOf(page, item(t.id)), a0 = await around(page, t)
    await kbOpen(page, 56)
    check('56 줄임: 키 줄 없음', (await barOf(page)) === null)
    // 창 크기가 바뀌면 화면 가운데를 지키는 보드의 원래 규칙(F6 전부터)만 걸림 -> 카드 맞춤 없이 위로 28(줄인 높이의 절반)
    const k1 = await camOf(page), r1 = await rectOf(page, item(t.id))
    check('56 줄임: 키보드 맞춤 없음(배율 그대로, 보드의 화면 가운데 유지 -28만)', sameCam(k1, { ...k0, ty: k0.ty - 28 }) && sameRect(r1, { ...r0, y: r0.y - 28 }), { k0: round(k0), now: round(k1), r0: round(r0), r1: round(r1) })
    check('56 줄임: 알약 띠·PgUp·PgDn 그대로', same(await around(page, t), a0) && a0.foot === 'flex', { a0, now: await around(page, t) })
    await unchanged('56 줄임', b)
    await kbClose(page)
    check('56 되돌림: 카메라 그대로', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  })
  await page.context().close()

  await step('가로 600 경계', async () => {
    for (const [w, moves] of [[599, true], [600, false]]) {
      page = await openPage({ w, h: 844, touch: true }, { who: `cam-${w}` })
      const b = await prepare({ w: 320, h: 208 })
      check(`가로 ${w}: (준비) 터미널 포커스`, await tapTerm(page, t), await focusedUid(page))
      await sleep(300)
      const k0 = await camOf(page)
      await kbOpen(page)
      check(`가로 ${w}: 키 줄 있음`, !!(await barOf(page)))
      if (moves) {
        await checkFit(`가로 ${w}: 카메라 맞춤(작은 카드 = 125% 상한)`, page, t, b.card, 844 - KB)
        const s = (await camOf(page)).s
        check(`ZM1 가로 ${w}: 작은 터미널 카드(320x208, 가로로는 ${(583 / 320).toFixed(2)}배 들어감)의 키보드 맞춤 = 125%를 안 넘음`, near(s, 1.25, 0.003), { s })
      }
      else check(`가로 ${w}: 카메라 그대로`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
      await kbClose(page)
      check(`가로 ${w}: 닫힘 = 처음 카메라`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
      await page.context().close()
    }
  })

  await step('태블릿 = 카메라 그대로', async () => {
    page = await openPage(TABLET, { who: 'cam-tablet' })
    const b = await prepare({ w: 720, h: 448 }, '0,300,1')
    check('태블릿: (준비) 터미널 포커스', await tapTerm(page, t), await focusedUid(page))
    await sleep(300)
    const k0 = await camOf(page), r0 = await rectOf(page, item(t.id))
    await kbOpen(page)
    check('태블릿: 키 줄 있음', !!(await barOf(page)))
    check('태블릿: 카메라 그대로(카드가 가려져도)', sameCam(await camOf(page), k0) && sameRect(await rectOf(page, item(t.id)), r0), { k0: round(k0), now: round(await camOf(page)), r0: round(r0), r: round(await rectOf(page, item(t.id))) })
    await unchanged('태블릿 열림', b)
    await look(page, 'cam-tablet')
    await kbClose(page)
    check('태블릿: 닫혀도 그대로', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  })

  // ===== 작업K(2026-12-07) · MF1(모드 포커스)·MF2(위치 판 포커스, 12-08), vault REF-desk-1208.md: 모드(이동·선택)에 들어가면 포커스와 고른 카드(푸른 테두리)를 같이 풂 =====
  // 나올 때는 폰도 아무것도 안 되돌림(KQ2b(키보드 다시 열기) 없어짐). headless는 진짜 키보드가 없어서 "포커스 해제 뒤 키보드 닫힘"은 kbClose로 흉내(포커스가 있어도 창 높이는 그대로라 알아서 안 닫힘)
  const BG = { x: 195, y: 60 } // 카드(가로 맞춤, 화면 가운데) 밖 바탕
  const activeTag = (p) => p.evaluate(() => document.activeElement?.tagName ?? null)
  const modeUi = (p) => p.evaluate(() => ({ cam: !!document.querySelector('[data-cam-pill]'), sel: !!document.querySelector('[data-sel-pill]'), panel: !!document.querySelector('[data-spot-panel]') }))
  // 길게 누르기 메뉴: 바탕을 누른 채 기다려 메뉴가 뜨면 그 줄 위로 밀어 뗌(누른 채 밀어서 고름)
  async function longMenu(p, label) {
    const f = await finger(p)
    await f.down(BG)
    const row = p.locator('[data-row]').filter({ hasText: label }).first()
    const shown = await row.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false)
    if (shown) {
      await sleep(250)
      const r = await row.boundingBox()
      await f.move({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
      await sleep(120)
    }
    await f.up()
    await sleep(350)
    return shown
  }
  const endTap = (p, mode) => p.locator(`[data-${mode}-pill] [data-${mode}-toggle]`).tap()
  // 고른 카드 = 항목 바로 아래 선택 고리의 테두리 색이 투명이 아님(f6-gesture selectedItems와 같음). 선택 모드 안에서는 선택 모드에서 고른 것만 보임
  const selected = (p) =>
    p.evaluate(() =>
      [...document.querySelectorAll('[data-board-item]')]
        .filter((el) => [...el.children].some((c) => c.style.borderStyle === 'solid' && c.style.pointerEvents === 'none' && !c.hasAttribute('data-board-mark') && c.style.borderColor !== 'transparent'))
        .map((el) => el.getAttribute('data-board-item')),
    )
  const onlyT = (s) => s.length === 1 && s[0] === String(t.id)

  await step('작업K 폰: 키보드 열린 채 길게 누르기 메뉴로 이동 모드', async () => {
    page = await openPage(PHONE, { who: 'cam-k-phone' })
    const b = await prepare({ w: 720, h: 240 })
    check('(준비) pointer: coarse(폰 판정) + 이 탭이 크기 주인', b.owned && (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)))
    check('(준비) 터미널 포커스', await tapTerm(page, t), await focusedUid(page))
    await sleep(300)
    const k0 = await camOf(page)
    await kbOpen(page)
    await checkFit('키보드 열림 = 카드에 맞춤(k1)', page, t, b.card, visH)
    const k1 = await camOf(page)
    check('(준비) 카메라가 실제로 움직임(k0 != k1)', !sameCam(k1, k0), { k0: round(k0), k1: round(k1) })
    check('(준비) 키보드+터미널 포커스 동안 알약 숨김', (await around(page, t)).tools === 'none', await around(page, t))
    check('(준비) 누른 터미널 카드가 고른 카드', onlyT(await selected(page)), await selected(page))

    check('길게 누르기 메뉴에 "이동 모드"가 뜸', await longMenu(page, '이동 모드'))
    await sleep(400)
    const m = await modeUi(page), tag = await activeTag(page), foc = await focusedUid(page), s1 = await selected(page)
    check('메뉴로 이동 모드 켜짐(알약 + 위치 판) + 포커스 풀림(터미널 아님, body) + 고른 카드 없음', m.cam && m.panel && foc === null && tag === 'BODY' && !s1.length, { m, tag, foc, selected: s1 })
    check('포커스가 풀려 키 줄이 사라지고 알약이 보임', (await barOf(page)) === null && (await around(page, t)).tools !== 'none', { bar: await barOf(page), around: await around(page, t) })
    // 키보드가 닫힘을 흉내: 열기 전 카메라(k0)로 돌아가지 않고 그 자리(k1, 창이 커지면 보드가 화면 가운데를 지키는 원래 규칙으로 아래로 KB/2)
    await kbClose(page)
    const k2 = await camOf(page)
    const inPlace = sameCam(k2, k1), shifted = sameCam(k2, { ...k1, ty: k1.ty + KB / 2 })
    check('키보드 닫힘 흉내 = 열기 전 카메라(k0)로 안 돌아감', !sameCam(k2, k0), { k0: round(k0), k1: round(k1), k2: round(k2) })
    check('키보드 닫힘 흉내 = 카메라가 그 자리(k1, 또는 창이 커지는 화면 가운데 규칙 +KB/2)', inPlace || shifted, { k1: round(k1), k2: round(k2), inPlace, shifted })
    info(`작업K 폰: 닫힘 뒤 카메라 = ${inPlace ? 'k1 그대로' : shifted ? 'k1에서 ty +KB/2(화면 가운데 규칙)' : '둘 다 아님'}`)

    // 모드 안에서 화면을 옮겨 터미널을 화면 밖으로(옮긴 뒤 안 튐)
    // 위치 판이 화면 아래쪽을 덮음 -> 판 위(y 440)에서 두 번 밀기
    for (let i = 0; i < 2; i++) await (await finger(page)).swipe({ x: 195, y: 440 }, 0, -400)
    await settle(page, 600)
    const k3 = await camOf(page), r3 = await rectOf(page, item(t.id))
    check('(준비) 이동 모드에서 한 손가락 끌기 = 터미널 카드가 화면 밖(위)', !sameCam(k3, k2) && !!r3 && r3.y + r3.h <= 0, { k2: round(k2), k3: round(k3), r3: round(r3) })

    await endTap(page, 'cam')
    await sleep(800)
    const e = await modeUi(page), foc2 = await focusedUid(page), s2 = await selected(page), k4 = await camOf(page)
    check('끝내기 단추 = 모드 꺼짐 + 포커스 안 돌아옴(body, 키보드 안 다시 열림)', !e.cam && !e.sel && foc2 === null && (await activeTag(page)) === 'BODY' && (await barOf(page)) === null, { e, foc2, tag: await activeTag(page), bar: await barOf(page) })
    check('끝내기 단추 = 고른 카드도 안 돌아옴', !s2.length, { selected: s2, card: t.id })
    check('끝내기 단추 0.8초 뒤 = 카메라는 모드에서 옮긴 자리 그대로', sameCam(k4, k3), { k3: round(k3), now: round(k4) })
    await blur(page)
  })

  await step('작업K 폰: 키보드 열린 채 선택 모드(길게 누르기 메뉴)도 같음', async () => {
    await prepare({ w: 720, h: 240 })
    check('(준비) 터미널 포커스', await tapTerm(page, t), await focusedUid(page))
    await sleep(300)
    await kbOpen(page)
    check('(준비) 누른 터미널 카드가 고른 카드', onlyT(await selected(page)), await selected(page))
    check('길게 누르기 메뉴에 "선택 모드"가 뜸', await longMenu(page, '선택 모드'))
    await sleep(400)
    const m = await modeUi(page), foc = await focusedUid(page), s1 = await selected(page)
    check('메뉴로 선택 모드 켜짐 + 포커스 풀림 + 테두리 없음', m.sel && !m.cam && foc === null && (await activeTag(page)) === 'BODY' && !s1.length, { m, foc, selected: s1 })
    await kbClose(page)
    const k2 = await camOf(page)
    await endTap(page, 'sel')
    await sleep(800)
    check('끝내기 단추 = 선택 모드 꺼짐 + 포커스 안 돌아옴(body, 키보드 안 다시 열림)', !(await modeUi(page)).sel && (await focusedUid(page)) === null && (await activeTag(page)) === 'BODY' && (await barOf(page)) === null, { m: await modeUi(page), foc: await focusedUid(page), tag: await activeTag(page) })
    check('끝내기 단추 = 고른 카드도 안 돌아옴', !(await selected(page)).length, { selected: await selected(page), card: t.id })
    check('끝내기 단추 0.8초 뒤 = 카메라 그대로', sameCam(await camOf(page), k2), { k2: round(k2), now: round(await camOf(page)) })
    await blur(page)
  })

  await step('작업K 폰: 키보드 닫힌 채 터미널 포커스 -> 모드 -> 끝 = 포커스 안 돌아옴', async () => {
    await prepare({ w: 720, h: 240 })
    check('(준비) 터미널 포커스(키보드 안 열음)', await tapTerm(page, t), await focusedUid(page))
    await sleep(300)
    check('(준비) 누른 터미널 카드가 고른 카드', onlyT(await selected(page)), await selected(page))
    check('길게 누르기 메뉴에 "이동 모드"가 뜸', await longMenu(page, '이동 모드'))
    await sleep(400)
    const m = await modeUi(page), foc = await focusedUid(page), s1 = await selected(page)
    check('메뉴로 이동 모드 켜짐(알약 + 위치 판) + 포커스 풀림 + 고른 카드 없음', m.cam && m.panel && foc === null && (await activeTag(page)) === 'BODY' && !s1.length, { m, foc, tag: await activeTag(page), selected: s1 })
    await endTap(page, 'cam')
    await sleep(500)
    const e = await modeUi(page), foc2 = await focusedUid(page), s2 = await selected(page)
    check('끝내기 단추 = 모드 꺼짐 + 포커스는 안 돌아옴', !e.cam && foc2 === null && (await activeTag(page)) === 'BODY', { e, foc2, tag: await activeTag(page) })
    check('끝내기 단추 = 고른 카드도 안 돌아옴', !s2.length, { selected: s2 })
  })

  await closeAll()
  await cleanup([hash], [])

  // 뒤 항목의 화면에서 둘째 카드를 치움
  async function moveAway(run) {
    await patchCard(run.id, { x: 3000, y: 3000 })
  }
}
