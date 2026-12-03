// F6 시험 묶음 cam: 카메라 방식(F6-3a) — 카드 전체가 [보이는 영역 - 키 줄] 안 · 배율 한도 · 높이 바뀜 · 다른 터미널 · 닫힘 복귀 · 가로 600 경계 · 56 줄임
import {
  BAR, KB, PHONE, TABLET, PAD, around, barOf, blur, camOf, check, checkFit, cleanup, closeAll, finger, focusedUid, goBoard, item, kbClose, kbOpen, look, newBoard, openPage, patchCard,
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
      if (key !== 'huge') check(`${name}: 가로·세로 모두 여백 8 안`, r.x >= PAD - 1 && r.x + r.w <= PHONE.w - PAD + 1 && r.y >= PAD - 1 && r.y + r.h <= visH - BAR - PAD + 1, round(r))
      check(`${name}: (준비) 카메라가 실제로 움직임`, !sameCam(await camOf(page), b.k0), { k0: b.k0, now: await camOf(page) })
      await unchanged(`${name}: 열린 동안`, b)
      await look(page, `cam-${key}`)
      await kbClose(page)
      check(`${name}: 닫히면 열기 전 카메라`, sameCam(await camOf(page), b.k0), { k0: round(b.k0), now: round(await camOf(page)) })
      await unchanged(`${name}: 닫힌 뒤`, b)
      await blur(page)
    })
  }
  skip('확대 상한 200%', '터미널 카드 최소 크기 320x200이라 카메라가 움직이는 화면(가로 600 미만)에서 배율이 (599-16)/320 = 1.82를 못 넘음. 상한 식은 vitest kbFit.test.ts')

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
    check('(준비) 바탕을 밀어 카메라를 옮김 + 터미널 포커스 그대로', !sameCam(k1, b.k0) && (await focusedUid(page)) === t.uid, { k0: round(b.k0), k1: round(k1), focus: await focusedUid(page) })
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
      if (moves) await checkFit(`가로 ${w}: 카메라 맞춤(작은 카드 = ${(583 / 320).toFixed(2)}배)`, page, t, b.card, 844 - KB)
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

  await closeAll()
  await cleanup([hash], [])

  // 뒤 항목의 화면에서 둘째 카드를 치움
  async function moveAway(run) {
    await patchCard(run.id, { x: 3000, y: 3000 })
  }
}
