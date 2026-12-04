// F5 시험 묶음 visitor: 방문자 화면(F5-5(방문자 화면)) — 주인·방문자 두 창 · 이름표 · 누가 와 있나 · 단계 · 구역 밖 금지 · 손님 · 빠짐
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { allow } from './f4-lib.mjs'
import {
  GONE_404,
  A, T, WEB_URL, account, bodyText, cardRect, cardsOfBoard, check, count, delBoard, deviceNode, drag, folderNode, getCard, goBoard, headPoint, info, item, look, mkCard, mkZone, moveSteps,
  newBoard, open, patchCard, pick, png, press, putMembers, rectOf, same, setFocus, sleep, step, text, until, waitFor, zoneRect,
} from './f5-lib.mjs'

const NOTICE = '.MuiSnackbarContent-message'
const OUT_MSG = '구역 밖으로는 주인만 꺼낼 수 있습니다'
const lab = (z) => `[data-zone-label="${z}"]`
const present = async (page, z) => {
  const el = page.locator(`${lab(z)} [data-zone-present]`)
  if (!(await el.count())) return null
  return { n: Number(await el.getAttribute('data-zone-present')), t: (await el.innerText()).replace(/\s+/g, ''), faces: await el.locator('[title]').evaluateAll((es) => es.map((e) => e.getAttribute('title'))) }
}
const waitPresent = (page, z, n, ms = 8000) => waitFor(async () => (await present(page, z))?.n === n, ms)
const ids = (page) => page.locator('[data-board-item]').evaluateAll((els) => [...new Set(els.map((e) => Number(e.getAttribute('data-board-item'))))].sort((x, y) => x - y))

export async function gVisitor() {
  allow(GONE_404)
  allow(/status of (401|404)/)
  const hashes = []
  const a = await account('a'), b = await account('b'), c = await account('c')
  const hash = await newBoard('f5-visitor')
  hashes.push(hash)
  const V = { x: 256, y: 160, w: 640, h: 448 }
  const z = await mkZone(hash, V, '방문 구역')
  const other = await mkZone(hash, { x: 960, y: 160, w: 288, h: 288 }, '남의 구역')
  await putMembers(z.id, [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }])
  const HOME = { x: 416, y: 288, w: 256, h: 176 }
  const c1 = await mkCard(hash, HOME.x, HOME.y)
  const cOut = await mkCard(hash, 960, 520)
  const cOther = await mkCard(hash, 976, 176)

  const reset = () => patchCard(c1.id, HOME)
  let vb, owner

  await step('방문자는 자기 구역과 그 위 카드만', async () => {
    vb = await open({ state: b.state, who: 'visitor-b' })
    await goBoard(vb, hash, '0,0,1', [c1.id])
    await vb.locator(lab(z.id)).waitFor()
    await sleep(500)
    check('구역 = 내 구역 하나', (await count(vb, '[data-zone]')) === 1 && (await count(vb, `[data-zone="${z.id}"]`)) === 1, await count(vb, '[data-zone]'))
    check('카드 = 내 구역 위 하나(밖·남의 구역·모아 보기 카드 없음)', JSON.stringify(await ids(vb)) === JSON.stringify([c1.id]) && (await count(vb, '[data-card-kind="root"]')) === 0, { got: await ids(vb), cOut: cOut.id, cOther: cOther.id })
    check('이름표 = "내 단계 · 조작"', (await text(vb, `${lab(z.id)} [data-zone-level]`)) === '내 단계 · 조작', await text(vb, `${lab(z.id)} [data-zone-level]`))
    check('이름표 = "주인 이름"', (await text(vb, `${lab(z.id)} [data-zone-owner]`)) === `주인 ${a.name}`, await text(vb, `${lab(z.id)} [data-zone-owner]`))
    const p = await present(vb, z.id)
    check('아무도 없으면 "아무도 없음"', p?.n === 0 && p.t.includes('아무도없음'), p)
    check('방문자: 설정·손잡이 없음', (await count(vb, '[data-zone-settings]')) === 0 && (await count(vb, '[data-zone-handle]')) === 0)
  })

  await step('누가 와 있나(주인·방문자 두 창)', async () => {
    owner = await open({ state: a.state, who: 'visitor-owner' })
    await goBoard(owner, hash, '0,0,1', [c1.id])
    check('주인이 들어오면 방문자 이름표 1명', await waitPresent(vb, z.id, 1), await present(vb, z.id))
    check('그 얼굴 = 주인', (await present(vb, z.id))?.faces.join() === `${a.name} (주인)`, await present(vb, z.id))
    check('주인 이름표 = "사람 2" + 1명(방문자)', (await waitPresent(owner, z.id, 1)) && (await text(owner, lab(z.id))).includes('사람 2'), { t: await text(owner, lab(z.id)), p: await present(owner, z.id) })
    check('주인 이름표에는 "내 단계"·"주인 X" 없음', (await count(owner, `${lab(z.id)} [data-zone-level]`)) === 0 && (await count(owner, `${lab(z.id)} [data-zone-owner]`)) === 0)
    check('아무도 없는 구역의 주인 이름표 = "아무도 없음"', (await present(owner, other.id))?.n === 0, await present(owner, other.id))
    const vc = await open({ state: c.state, who: 'visitor-c' })
    await goBoard(vc, hash, '0,0,1', [c1.id])
    check('셋째 사람이 오면 방문자 2명', await waitPresent(vb, z.id, 2), await present(vb, z.id))
    check('주인도 2명, 얼굴 = 두 방문자', (await waitPresent(owner, z.id, 2)) && [...(await present(owner, z.id)).faces].sort().join() === [b.name, c.name].sort().join(), await present(owner, z.id))
    await look(owner, 'visitor-owner')
    await look(vb, 'visitor-b')
    check('보기 방문자 이름표 = "내 단계 · 보기"', (await text(vc, `${lab(z.id)} [data-zone-level]`)) === '내 단계 · 보기', await text(vc, `${lab(z.id)} [data-zone-level]`))
    await vc.close()
    check('나가면 바로 줄어듦(2 -> 1)', (await waitPresent(vb, z.id, 1)) && (await waitPresent(owner, z.id, 1)), { vb: await present(vb, z.id), owner: await present(owner, z.id) })
    const hOther = await A().must('POST', '/boards', { name: 'f5-visitor-other' })
    hashes.push(hOther.hash)
    await owner.goto(`${WEB_URL}/b/${hOther.hash}`)
    check('주인이 다른 탁자로 가면 방문자 "아무도 없음"', await waitPresent(vb, z.id, 0), await present(vb, z.id))
  })

  await step('폰 이름표 = 있을 때 "N명"만', async () => {
    const tp = await open({ phone: true, state: b.state, who: 'visitor-phone' })
    await goBoard(tp, hash, '-180,40,0.75', [c1.id])
    await tp.locator(lab(z.id)).waitFor()
    await sleep(800)
    check('폰: 아무도 없으면 사람 자리 없음', (await present(tp, z.id)) === null, await present(tp, z.id))
    check('폰: "내 단계"·"주인" 없음', (await count(tp, `${lab(z.id)} [data-zone-level]`)) === 0 && (await count(tp, `${lab(z.id)} [data-zone-owner]`)) === 0, await text(tp, lab(z.id)))
    await goBoard(owner, hash, '0,0,1', [c1.id])
    check('폰: 주인이 오면 "1명"', await waitFor(async () => (await present(tp, z.id))?.t === '1명', 8000), await present(tp, z.id))
    check('폰: 얼굴 없음', (await present(tp, z.id))?.faces.length === 0, await present(tp, z.id))
    await look(tp, 'visitor-phone')
    await tp.close()
    await owner.goto(`${WEB_URL}/login`)
    setFocus(vb)
  })

  await step('조작: 구역 안에서 옮기기 = 저장', async () => {
    await reset()
    await goBoard(vb, hash, '0,0,1', [c1.id])
    check('조작: 닫기 버튼·크기 손잡이 있음', (await count(vb, `${item(c1.id)} [data-act="close"]`)) === 1 && (await count(vb, `[data-board-resize="${c1.id}"]`)) > 0)
    const h = await headPoint(vb, c1.id)
    await press(vb, h)
    await moveSteps(vb, h, { x: h.x + 96, y: h.y + 64 }, 10)
    await sleep(150)
    check('구역 안에서 끄는 동안 빨간 점선 없음', (await count(vb, '[data-card-out]')) === 0)
    await vb.mouse.up()
    const got = await until(() => getCard(c1.id), (v) => v.x === 512 && v.y === 352)
    check('놓으면 저장(구역 소속 유지)', got.ok && got.v.zoneId === z.id, got.v && pick(got.v))
  })

  // 머리 띠 오른쪽(카드 왼쪽에서 200px)을 잡아야 걸쳐 나갈 때 포인터가 벽 36px(맞춤 자리) 밖에 남음
  await step('조작: 걸쳐 나감 50% 경계', async () => {
    for (const [x, share, red] of [[160, '62.5%', false], [128, '정확히 50%', false], [112, '43.75%', true]]) {
      await reset()
      await goBoard(vb, hash, '0,0,1', [c1.id])
      const h = { x: HOME.x + 200, y: HOME.y + 16 }
      const to = { x: h.x + (x - HOME.x), y: h.y }
      await press(vb, h)
      await moveSteps(vb, h, to, 12)
      await sleep(150)
      const marked = (await count(vb, '[data-card-out]')) === 1
      const snapping = await count(vb, '[data-zone-snap]')
      check(`구역 위 ${share}: 빨간 점선 ${red ? '있음' : '없음'}`, marked === red && snapping === 0, { marked, snapping })
      await vb.mouse.up()
      await sleep(900)
      const k = await getCard(c1.id)
      const want = red ? HOME : { ...HOME, x }
      check(`구역 위 ${share}: 놓으면 ${red ? '제자리' : '저장(구역 소속 유지)'}`, same(pick(k), want) && k.zoneId === z.id, { want, got: pick(k), zoneId: k.zoneId })
    }
  })

  await step('조작: 구역 밖으로 절반 넘게 = 빨간 점선·제자리', async () => {
    await reset()
    await goBoard(vb, hash, '0,0,1', [c1.id])
    const start = await getCard(c1.id)
    const h = await headPoint(vb, c1.id)
    await press(vb, h)
    await moveSteps(vb, h, { x: h.x - 340, y: h.y }, 14)
    await sleep(200)
    check('절반 넘게 밖(이동 -340) = 빨간 점선(data-card-out)', (await count(vb, '[data-card-out]')) === 1)
    const out = (await count(vb, '[data-card-out]')) ? await rectOf(vb.locator('[data-card-out]')) : null
    check('점선 = 끄는 카드 둘레', !!out && Math.abs(out.x - (HOME.x - 340 - 2)) < 3 && Math.abs(out.w - 260) < 3, out)
    await look(vb, 'visitor-out')
    await vb.mouse.up()
    check('놓으면 알림 "' + OUT_MSG + '"', await waitFor(async () => (await text(vb, NOTICE)).includes(OUT_MSG), 3000), await text(vb, NOTICE))
    await sleep(900)
    const k = await getCard(c1.id)
    check('서버 값 그대로', same(pick(k), pick(start)) && k.rev === start.rev && k.zoneId === z.id, { start: pick(start), k: pick(k), rev: [start.rev, k.rev] })
    check('화면 카드 제자리·점선 없어짐', same(await cardRect(vb, c1.id), pick(start), 1.5) && (await count(vb, '[data-card-out]')) === 0, await cardRect(vb, c1.id))
    // 맞춘 카드를 끌어 나가도 맞춤 그대로
    await patchCard(c1.id, { snap: { zoneId: z.id, slot: 'l' } })
    await goBoard(vb, hash, '0,0,1', [c1.id])
    const s0 = await getCard(c1.id)
    const h3 = await headPoint(vb, c1.id)
    await press(vb, h3)
    await moveSteps(vb, h3, { x: h3.x - 320, y: h3.y + 20 }, 14)
    await sleep(200)
    const red = (await count(vb, '[data-card-out]')) === 1
    await vb.mouse.up()
    await sleep(1000)
    const s1 = await getCard(c1.id)
    check('맞춘 카드를 밖으로 = 점선, 놓으면 맞춤·자리 그대로', red && s1.snap?.slot === 'l' && same(pick(s1), pick(s0)) && same(await cardRect(vb, c1.id), pick(s0), 1.5), { red, s1: pick(s1), snap: s1.snap, screen: await cardRect(vb, c1.id) })
    await reset()
  })

  await step('보기 단계: 끌기·크기·닫기 없음', async () => {
    const vc = await open({ state: c.state, who: 'visitor-view' })
    await goBoard(vc, hash, '0,0,1', [c1.id])
    check('보기: 닫기 버튼 없음', (await count(vc, `${item(c1.id)} [data-act="close"]`)) === 0)
    check('보기: 크기 손잡이 없음', (await count(vc, '[data-board-resize]')) === 0, await count(vc, '[data-board-resize]'))
    const rel = async () => {
      const k = await cardRect(vc, c1.id), r = await zoneRect(vc, z.id)
      return { x: Math.round(k.x - r.x), y: Math.round(k.y - r.y), w: Math.round(k.w), h: Math.round(k.h) }
    }
    const before = await rel()
    const start = await getCard(c1.id)
    const h = await headPoint(vc, c1.id)
    await drag(vc, h, { x: h.x + 96, y: h.y + 64 })
    await sleep(800)
    const k = await getCard(c1.id)
    check('보기: 머리 띠를 끌어도 카드는 안 옮겨짐(서버·구역 안 자리)', same(pick(k), pick(start)) && JSON.stringify(await rel()) === JSON.stringify(before), { before, after: await rel(), k: pick(k) })
    const r = await cardRect(vc, c1.id)
    await drag(vc, { x: r.x + r.w + 2, y: r.y + r.h + 2 }, { x: r.x + r.w + 66, y: r.y + r.h + 66 })
    await sleep(700)
    check('보기: 꼭짓점을 끌어도 크기 그대로', same(pick(await getCard(c1.id)), pick(start)))
    await vc.close()
    setFocus(vb)
  })

  // ===== 손님 =====
  writeFileSync(join(T.env.fx, 'f5.png'), png(240, 160))
  writeFileSync(join(T.env.fx, 'f5.txt'), 'f5 visitor\n')
  const dn = await deviceNode()
  await step('손님: 보기까지 · 403 없음', async () => {
    const hg = await A().must('POST', '/boards', { name: 'f5-guest' })
    hashes.push(hg.hash)
    const zg = await mkZone(hg.hash, { x: 32, y: 96, w: 1216, h: 560 }, '손님 구역')
    const folder = await mkCard(hg.hash, 64, 128, 320, 240)
    const device = await mkCard(hg.hash, 416, 128, 416, 320, { kind: 'device', nodeId: dn, instance: T.inst, path: T.env.fx })
    const image = await mkCard(hg.hash, 864, 128, 320, 240, { kind: 'image', nodeId: dn, instance: T.inst, path: join(T.env.fx, 'f5.png') })
    check('전제: 카드 셋이 구역 위', [folder, device, image].every((k) => k.zoneId === zg.id), [folder.zoneId, device.zoneId, image.zoneId])
    const link = await A().must('POST', `/zones/${zg.id}/invites`, { level: 30, expiresIn: 3600, allowGuest: true })
    const g = await open({ who: 'visitor-guest' })
    const bad = []
    const asked = []
    let joined = false
    g.on('request', (r) => joined && r.url().includes('/api/') && asked.push(new URL(r.url()).pathname.replace('/api', '')))
    g.on('response', (r) => {
      if (joined && r.status() >= 400 && r.url().includes('/api/')) bad.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname.replace('/api', '')}`)
    })
    await g.goto(`${WEB_URL}/invite/${link.token}`)
    await g.locator('[data-inv="guest-name"]').fill('손님하나')
    joined = true
    await g.locator('[data-inv="guest-enter"]').click()
    await g.waitForURL(`**/b/${hg.hash}*`)
    await g.goto(`${WEB_URL}/b/${hg.hash}?cam=0,0,1`)
    await g.waitForSelector(item(image.id), { timeout: 15000 })
    await sleep(2500)
    await look(g, 'visitor-guest')
    check('손님 이름표 = "내 단계 · 보기"(링크가 편집이어도)', (await text(g, `${lab(zg.id)} [data-zone-level]`)) === '내 단계 · 보기', await text(g, `${lab(zg.id)} [data-zone-level]`))
    check('손님: 카드 셋(폴더·장비·이미지)', JSON.stringify(await ids(g)) === JSON.stringify([folder.id, device.id, image.id].sort((x, y) => x - y)), await ids(g))
    check('손님: 장비 카드 목록·이미지가 보임', (await waitFor(async () => (await text(g, item(device.id))).includes('f5.txt'), 8000)) && (await waitFor(async () => (await count(g, `${item(image.id)} [data-image-box][data-status="ok"]`)) === 1, 8000)), { device: (await text(g, item(device.id))).slice(0, 120) })
    check('손님: 닫기·크기 손잡이 없음', (await count(g, '[data-act="close"]')) === 0 && (await count(g, '[data-board-resize]')) === 0, { close: await count(g, '[data-act="close"]'), resize: await count(g, '[data-board-resize]') })
    const start = await getCard(folder.id)
    const h = await headPoint(g, folder.id)
    await drag(g, h, { x: h.x + 64, y: h.y + 320 })
    await sleep(700)
    check('손님: 카드를 못 옮김', same(pick(await getCard(folder.id)), pick(start)))
    check('손님: 403 응답 없음(GET /transfers·GET /workers/instances 포함)', !bad.some((x) => x.startsWith('403')), bad)
    check('손님: GET /transfers를 부르지 않음', !asked.some((x) => x === '/transfers'), asked.filter((x) => x.startsWith('/transfers')))
    if (bad.length) info(`손님 화면의 4xx·5xx 응답: ${[...new Set(bad)].join(', ')}`)

    await goBoard(owner, hg.hash, '0,0,1', [folder.id])
    check('주인 이름표에 손님이 와 있음(1명, 손님 표시)', (await waitPresent(owner, zg.id, 1)) && (await present(owner, zg.id)).faces[0].includes('(손님)'), await present(owner, zg.id))

    await g.goto(`${WEB_URL}/b/nope-board-hash`)
    await g.getByText('탁자를 찾을 수 없습니다').waitFor({ timeout: 8000 })
    check('손님의 탁자 없음 화면 버튼 = "볼 수 있는 탁자로"', (await g.getByRole('button', { name: '볼 수 있는 탁자로' }).count()) === 1 && (await g.getByRole('button', { name: '내 기본 탁자로' }).count()) === 0, await bodyText(g))
    await look(g, 'visitor-guest-missing')
    await g.getByRole('button', { name: '볼 수 있는 탁자로' }).click()
    check('누르면 든 탁자로', await waitFor(async () => new URL(g.url()).pathname === `/b/${hg.hash}` && (await count(g, `[data-zone="${zg.id}"]`)) === 1, 8000), new URL(g.url()).pathname)
    await g.close()
    await owner.goto(`${WEB_URL}/login`)
    setFocus(vb)
  })

  await step('사람에서 빠지면 "탁자를 찾을 수 없습니다"', async () => {
    await vb.goto(`${WEB_URL}/b/nope-board-hash`)
    await vb.getByText('탁자를 찾을 수 없습니다').waitFor({ timeout: 8000 })
    check('회원의 탁자 없음 화면 버튼 = "내 기본 탁자로"', (await vb.getByRole('button', { name: '내 기본 탁자로' }).count()) === 1)
    await goBoard(vb, hash, '0,0,1', [c1.id])
    await putMembers(z.id, [{ userId: c.uid, level: 10 }])
    check('보고 있던 탁자에서 바로 "탁자를 찾을 수 없습니다"', await waitFor(async () => (await bodyText(vb)).includes('탁자를 찾을 수 없습니다'), 8000), (await bodyText(vb)).slice(0, 120))
    check('구역·카드는 화면에서 없어짐', (await count(vb, '[data-zone]')) === 0 && (await count(vb, '[data-board-item]')) === 0)
    await look(vb, 'visitor-removed')
  })

  // ===== 루트 표시: 방문자에게 안 주는 "내 루트"·모아 보기 카드의 알림 띠(주인에게만) =====
  const NOTE = '[data-zone-note="unshared"]'
  const NOTE_FOLDER = '구역 사람에게 보이지 않는 카드입니다. 폴더 안으로 들어가면 공유됩니다.'
  const NOTE_ROOT = '구역 사람에게 보이지 않는 카드입니다.'
  const noteOf = (id) => `${item(id)} ${NOTE}`
  const crumbsOf = async (page, id) => (await text(page, `${item(id)} [data-crumbs]`)).replace(/\s+/g, '')
  const hr = await newBoard('f5-rootmark')
  hashes.push(hr)
  const zr = await mkZone(hr, { x: 32, y: 96, w: 704, h: 560 }, '표시 구역')
  await putMembers(zr.id, [{ userId: b.uid, level: 20 }])
  const rl = await mkCard(hr, 64, 128, 320, 240, { kind: 'folder' })
  const fz = await mkCard(hr, 400, 128, 320, 240)
  const ro = await mkCard(hr, 800, 400, 320, 240, { kind: 'folder' })
  const root = (await cardsOfBoard(hr)).find((k) => k.kind === 'root')
  let ow
  const shot = async (name) => {
    if (process.env.SHOT_DIR) await ow.screenshot({ path: join(process.env.SHOT_DIR, `${name}.png`), clip: { x: 0, y: 64, width: 768, height: 616 } })
  }

  await step('루트 표시: 주인 화면의 띠', async () => {
    check('루트 표시: 전제 = 구역 위 둘(zoneId), 밖 하나', rl.zoneId === zr.id && fz.zoneId === zr.id && ro.zoneId === null && rl.nodeId === null, [rl.zoneId, fz.zoneId, ro.zoneId])
    ow = await open({ state: a.state, who: 'rootmark-owner' })
    await goBoard(ow, hr, '0,0,1', [rl.id, fz.id, ro.id])
    check('루트 표시: 구역 위 "내 루트" 카드에 띠 + 문구', (await waitFor(async () => (await count(ow, noteOf(rl.id))) === 1, 5000)) && (await text(ow, noteOf(rl.id))) === NOTE_FOLDER, await text(ow, noteOf(rl.id)))
    check('루트 표시: role="note"', (await ow.locator(noteOf(rl.id)).getAttribute('role')) === 'note')
    check('루트 표시: 구역 밖 "내 루트" 카드에는 없음', (await count(ow, noteOf(ro.id))) === 0)
    check('루트 표시: 구역 위 폴더(nodeId 있음) 카드에는 없음', (await count(ow, noteOf(fz.id))) === 0)
  })

  await step('루트 표시: 폴더로 들어가면 사라지고 루트로 오면 다시', async () => {
    const dir = await folderNode()
    await ow.locator(`${item(rl.id)} [data-node-id="${dir}"]`).dblclick()
    check('루트 표시: 들어가면 띠 없음', (await waitFor(async () => (await crumbsOf(ow, rl.id)) === '기본/f5-공유폴더' && (await count(ow, noteOf(rl.id))) === 0, 5000)) && (await getCard(rl.id)).nodeId === dir, await crumbsOf(ow, rl.id))
    await ow.locator(`${item(rl.id)} [data-crumbs] button`).first().click()
    check('루트 표시: 루트로 올라오면 다시 보임', await waitFor(async () => (await crumbsOf(ow, rl.id)) === '기본' && (await count(ow, noteOf(rl.id))) === 1, 5000), await crumbsOf(ow, rl.id))
  })

  // 띠 = 카드 본문 안, 목록 바로 위(메뉴 줄이 위면 경로 줄 바로 아래)
  const layout = (page, id) =>
    page.locator(item(id)).first().evaluate((el) => {
      const r = (s) => el.querySelector(s).getBoundingClientRect()
      const n = el.querySelector('[data-zone-note]'), nr = n.getBoundingClientRect(), list = r('[data-board-scroll]'), bar = r('[data-path-bar]'), box = el.getBoundingClientRect()
      return { noteTop: nr.top, noteBottom: nr.bottom, listTop: list.top, barTop: bar.top, barBottom: bar.bottom, inside: nr.left >= box.left && nr.right <= box.right, over: n.scrollWidth - n.clientWidth }
    })
  await step('루트 표시: 자리·좁은 카드·메뉴 줄 아래', async () => {
    const top = await layout(ow, rl.id)
    check('루트 표시: 경로 줄 아래, 목록 위', top.noteTop >= top.barBottom - 1 && top.noteTop - top.barBottom < 4 && Math.abs(top.noteBottom - top.listTop) < 1.5, top)
    await patchCard(rl.id, { w: 240, h: 160 })
    await waitFor(async () => Math.abs((await cardRect(ow, rl.id)).w - 240) < 2, 5000)
    const narrow = await layout(ow, rl.id)
    check('루트 표시: 가장 좁은 카드에서도 안 넘침', narrow.inside && narrow.over <= 0, narrow)
    await patchCard(rl.id, { w: 320, h: 240 })
    await ow.evaluate(() => localStorage.setItem('nexus.user.settings.tileBarAt', '"bottom"'))
    await goBoard(ow, hr, '0,0,1', [rl.id])
    await ow.locator(noteOf(rl.id)).waitFor()
    const low = await layout(ow, rl.id)
    check('루트 표시: 메뉴 줄이 아래여도 목록 위', Math.abs(low.noteBottom - low.listTop) < 1.5 && low.barTop > low.noteBottom, low)
    await ow.evaluate(() => localStorage.removeItem('nexus.user.settings.tileBarAt'))
    await goBoard(ow, hr, '0,0,1', [rl.id, fz.id])
  })

  await step('루트 표시: 모아 보기 카드', async () => {
    check('루트 표시: 구역 밖 모아 보기 카드에는 없음', root.zoneId === null && (await count(ow, noteOf(root.id))) === 0, root.zoneId)
    const on = await patchCard(root.id, { x: 64, y: 400, w: 320, h: 240 })
    check('루트 표시: 서버가 모아 보기 카드에도 zoneId를 채움', on.zoneId === zr.id, on.zoneId)
    check('루트 표시: 구역 위 모아 보기 카드에 띠 + 문구', (await waitFor(async () => (await count(ow, noteOf(root.id))) === 1, 5000)) && (await text(ow, noteOf(root.id))) === NOTE_ROOT, await text(ow, noteOf(root.id)))
  })

  // 계산한 색을 canvas에 칠해 읽음(color-mix·rgba 표기에 상관없게)
  const contrast = (page, sel) =>
    page.locator(sel).first().evaluate((el) => {
      const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
      const paint = (...colors) => {
        for (const c of colors) {
          g.fillStyle = c
          g.fillRect(0, 0, 1, 1)
        }
        return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3)
      }
      const s = getComputedStyle(el)
      const bg = paint('#fff', s.backgroundColor), fg = paint('#fff', s.backgroundColor, s.color)
      const lum = (c) => c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
      const [lo, hi] = [lum(bg), lum(fg)].sort((x, y) => x - y)
      return { ratio: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100, bg, fg }
    })
  await step('루트 표시: 밝게·어둡게 대비', async () => {
    await ow.mouse.move(1200, 780)
    const light = await contrast(ow, noteOf(rl.id))
    await shot('rootmark-light')
    await ow.emulateMedia({ colorScheme: 'dark' })
    await waitFor(async () => (await contrast(ow, noteOf(rl.id))).bg[0] < 128, 5000)
    const dark = await contrast(ow, noteOf(rl.id))
    await shot('rootmark-dark')
    await ow.emulateMedia({ colorScheme: 'light' })
    info(`띠 대비 밝게 ${JSON.stringify(light)} · 어둡게 ${JSON.stringify(dark)}`)
    check('루트 표시: 밝게 = 밝은 바탕, 대비 3 이상', light.bg[0] > 128 && light.ratio >= 3, light)
    check('루트 표시: 어둡게 = 어두운 바탕, 대비 3 이상', dark.bg[0] < 128 && dark.ratio >= 3, dark)
  })

  await step('루트 표시: 방문자에게는 안 옴', async () => {
    const v = await open({ state: b.state, who: 'rootmark-visitor' })
    await goBoard(v, hr, '0,0,1', [fz.id])
    await sleep(800)
    check('루트 표시: 방문자 = 구역 위 "내 루트"·모아 보기 카드 없음, 띠 없음', JSON.stringify(await ids(v)) === JSON.stringify([fz.id]) && (await count(v, NOTE)) === 0, { got: await ids(v), rl: rl.id, root: root.id })
    await v.close()
    setFocus(ow)
  })

  await step('루트 표시: 구역 밖으로 옮기면 사라짐', async () => {
    const h = await headPoint(ow, rl.id)
    await drag(ow, h, { x: h.x + 736, y: h.y })
    const got = await until(() => getCard(rl.id), (k) => k.zoneId === null)
    check('루트 표시: 끌어서 구역 밖에 놓으면 띠 없음', got.ok && (await waitFor(async () => (await count(ow, noteOf(rl.id))) === 0, 5000)), got.v && { ...pick(got.v), zoneId: got.v.zoneId })
    await patchCard(root.id, { x: -4000, y: -4000 })
    check('루트 표시: 모아 보기 카드도 밖으로 가면 띠 없음', await waitFor(async () => (await count(ow, NOTE)) === 0, 5000), await count(ow, NOTE))
  })

  for (const h of hashes) await delBoard(h)
}
