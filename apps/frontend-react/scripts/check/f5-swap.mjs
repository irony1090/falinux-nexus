// F5 시험 묶음 swap: 맞춘 카드끼리 칸 맞바꾸기(작업N) — 맞춘 카드 A를 같은 구역의 다른 칸에 맞춘 카드 B 위에 0.6초 -> 미리보기(wait -> armed) -> 놓으면 A <-> B 칸 맞바꿈
// 기준 = 작업N 약속(NQ1~NQ4) + 서버 API `POST /api/cards/:id/swap {with}` -> {cards:[A,B]}. 값(0.6초·48px·칸 식)은 앱 상수를 읽지 않고 f5-lib의 약속 식과 여기 적은 값을 씀
// 이 묶음은 이미지 카드(N4 못 바꾸는 경우)가 있어 시험용 worker가 필요함(f5-zones.mjs의 GROUPS 4번째 칸 'worker')
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { allow } from './f4-lib.mjs'
import {
  GONE_404, T, account, png, cardRect, check, count, delBoard, deviceNode, getCard, goBoard, headPoint, info, look, mkCard, mkZone, moveSteps, newBoard, open, patchCard, pick, press, putMembers, rectOf,
  same, setFocus, sleep, slotRect, step, touchOf, until, waitFor,
} from './f5-lib.mjs'

const HALF = { x: 0.5, yl: 0.5, yr: 0.5 }
const SWAP_URL = /\/api\/cards\/\d+\/swap$/
const SNAP = '[data-zone-snap]'

// 화면 미리보기 한 장의 모양
const preview = (page) =>
  page.locator(SNAP).first().evaluate((e) => ({
    state: e.getAttribute('data-zone-snap'), slot: e.getAttribute('data-zone-snap-slot'), swap: e.getAttribute('data-zone-swap'), text: e.innerText.replace(/\s+/g, ' ').trim(), border: getComputedStyle(e).borderTopColor,
    x: e.getBoundingClientRect().x, y: e.getBoundingClientRect().y, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height,
  }), null, { timeout: 500 }).catch(() => null)
// B가 갈 칸 점선(data-zone-swap-to)의 자리
const swapTo = async (page) => ((await count(page, '[data-zone-swap-to]')) ? rectOf(page.locator('[data-zone-swap-to]')) : null)
const mid = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const screenIs = (page, id, want) => waitFor(async () => same(await cardRect(page, id), want, 1.5), 4000)
// 이 화면이 낸 swap 요청 모으기
const trackSwaps = (page) => {
  const reqs = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && SWAP_URL.test(r.url())) reqs.push({ url: r.url().replace(/^.*\/api/, ''), body: r.postData() })
  })
  return reqs
}
// 미리보기가 처음 wait·armed가 된 시각을 화면 안에서 잼(시험 쪽 지연과 무관하게)
const watchSnapTimes = (page) =>
  page.evaluate(() => {
    const at = (window.__swapAt = {})
    new MutationObserver(() => {
      const e = document.querySelector('[data-zone-snap]')
      const s = e?.getAttribute('data-zone-snap'), w = e?.getAttribute('data-zone-swap')
      if (s && w && at[`${s}|${w}`] === undefined) at[`${s}|${w}`] = performance.now() // 맞바꾸기 대상이 정해진 뒤의 상태만(맞춘 카드를 위쪽 벽 근처에서 집으면 벽 후보 wait가 먼저 한 번 뜸)
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-zone-snap'] })
  })

// 카드 A의 from(머리 띠 위 점)을 잡아 target 위까지 끌고 wait ms 머무름(놓지 않음)
async function holdOn(page, from, target, wait = 150) {
  await press(page, from)
  await moveSteps(page, from, { x: from.x + 20, y: from.y - 24 }, 4)
  await moveSteps(page, { x: from.x + 20, y: from.y - 24 }, target, 14)
  await sleep(wait)
}

export async function gSwap() {
  allow(GONE_404)
  const a = await account('a')
  const page = await open({ state: a.state, who: 'swap' })
  const reqs = trackSwaps(page)
  const hashes = []
  const Z = { x: 256, y: 96, w: 640, h: 480 }
  // 보드 + 구역 + 맞춘 카드들. spec = [[slot, 맞추기 전 w, h]] -> 맞춘 카드 목록
  async function setup(name, spec, zone = Z) {
    const hash = await newBoard(name)
    hashes.push(hash)
    const z = await mkZone(hash, zone, '바꾸기')
    const cards = []
    for (const [slot, w, h] of spec) {
      const c = await mkCard(hash, zone.x + 32, zone.y + 48, w, h)
      await patchCard(c.id, { snap: { zoneId: z.id, slot } })
      cards.push(await getCard(c.id))
    }
    return { hash, z, cards }
  }
  const load = async (pg, s) => {
    await goBoard(pg, s.hash, '0,0,1', s.cards.map((c) => c.id))
    for (const c of s.cards) await screenIs(pg, c.id, pick(await getCard(c.id)))
  }

  await step('N1 1/2(l) <-> 1/2(r): 미리보기 wait -> armed, 놓으면 서버·화면 칸 바뀜, 맞추기 전 크기 유지', async () => {
    const s = await setup('f5-swap-half', [['l', 256, 176], ['r', 288, 192]])
    const [ca, cb] = s.cards
    await load(page, s)
    check('전제: A = l 칸 · B = r 칸 자리(약속 식)', same(pick(ca), slotRect(Z, HALF, 'l')) && same(pick(cb), slotRect(Z, HALF, 'r')) && ca.snap.preW === 256 && cb.snap.preW === 288, { a: pick(ca), b: pick(cb) })
    await watchSnapTimes(page)
    const rb = await cardRect(page, cb.id)
    await holdOn(page, await headPoint(page, ca.id), mid(rb), 150)
    const p0 = await preview(page)
    check('B 위에 머묾 = 미리보기 wait(아직 armed 아님) · 대상 B · 자리 = B 칸(r)', p0?.state === 'wait' && p0.swap === String(cb.id) && p0.slot === 'r' && same(p0, slotRect(Z, HALF, 'r'), 2), p0)
    const to = await swapTo(page)
    check('B가 갈 칸 점선 = A가 있던 칸(l)', !!to && same(to, slotRect(Z, HALF, 'l'), 2), to)
    check('글자 "바꾸기"', p0?.text.includes('바꾸기'), p0?.text)
    await sleep(800)
    const p1 = await preview(page)
    const t = await page.evaluate(() => window.__swapAt)
    const tw = t[`wait|${cb.id}`], ta = t[`armed|${cb.id}`]
    check('머무르면 armed(B 위 미리보기가 뜬 뒤 0.6초)', p1?.state === 'armed' && p1.swap === String(cb.id) && ta - tw >= 560 && ta - tw <= 850, { p1: p1 && p1.state, ms: Math.round((ta ?? 0) - (tw ?? 0)), t })
    await look(page, 'swap-armed')
    await page.mouse.up()
    const got = await until(async () => [await getCard(ca.id), await getCard(cb.id)], ([x, y]) => x.snap?.slot === 'r' && y.snap?.slot === 'l', 5000)
    const [ka, kb] = got.v
    check('놓은 뒤 서버: A = r 칸 · B = l 칸(자리 = 약속 식)', got.ok && same(pick(ka), slotRect(Z, HALF, 'r')) && same(pick(kb), slotRect(Z, HALF, 'l')), { a: pick(ka), b: pick(kb) })
    check('맞추기 전 크기 각자 유지(A 256x176 · B 288x192) · 같은 구역', ka.snap.preW === 256 && ka.snap.preH === 176 && kb.snap.preW === 288 && kb.snap.preH === 192 && ka.zoneId === s.z.id && kb.zoneId === s.z.id, { a: ka.snap, b: kb.snap })
    check('A가 맨 앞(z)', ka.z > kb.z && ka.z > ca.z, { z: [ca.z, ka.z, cb.z, kb.z] })
    check('화면 = 서버(둘 다)', (await screenIs(page, ca.id, pick(ka))) && (await screenIs(page, cb.id, pick(kb))), { a: await cardRect(page, ca.id), b: await cardRect(page, cb.id) })
    check('swap 요청 1번 · {with: B}', reqs.length === 1 && reqs[0].url === `/cards/${ca.id}/swap` && JSON.parse(reqs[0].body).with === cb.id, reqs)
    check('놓은 뒤 미리보기·점선 없음', (await waitFor(async () => (await count(page, SNAP)) === 0 && (await count(page, '[data-zone-swap-to]')) === 0, 2000)), await count(page, SNAP))
    check('끌어 놓은 카드는 맞춤 상태(크기 손잡이 없음)', (await count(page, `[data-board-resize="${ca.id}"]`)) === 0)
    reqs.length = 0
  })

  await step('N2 1/2 <-> 1/4: l <-> tr 맞바꿈, 반대 방향(1/4 -> 1/2)도', async () => {
    const s = await setup('f5-swap-quarter', [['l', 256, 176], ['tr', 256, 176], ['br', 256, 176]])
    const [ca, cb, cc] = s.cards
    await load(page, s)
    check('전제: tr 칸 = 1/4 자리(약속 식)', same(pick(cb), slotRect(Z, HALF, 'tr')) && same(pick(ca), slotRect(Z, HALF, 'l')), { a: pick(ca), b: pick(cb) })
    await holdOn(page, await headPoint(page, ca.id), mid(await cardRect(page, cb.id)), 150)
    const p0 = await preview(page)
    check('l 카드를 tr 카드 위: 미리보기 wait · 대상 = tr 카드 · 자리 = tr 칸', p0?.state === 'wait' && p0.swap === String(cb.id) && p0.slot === 'tr' && same(p0, slotRect(Z, HALF, 'tr'), 2), p0)
    const to = await swapTo(page)
    check('점선 = l 칸(반)', !!to && same(to, slotRect(Z, HALF, 'l'), 2), to)
    await sleep(800)
    const p1 = await preview(page)
    await page.mouse.up()
    const got = await until(async () => [await getCard(ca.id), await getCard(cb.id)], ([x, y]) => x.snap?.slot === 'tr' && y.snap?.slot === 'l', 5000)
    const [ka, kb] = got.v
    check('1/2 <-> 1/4: A = tr(1/4) · B = l(1/2) · armed였음', p1?.state === 'armed' && got.ok && same(pick(ka), slotRect(Z, HALF, 'tr')) && same(pick(kb), slotRect(Z, HALF, 'l')), { p1: p1?.state, a: pick(ka), b: pick(kb) })
    check('화면 = 서버(둘 다)', (await screenIs(page, ca.id, pick(ka))) && (await screenIs(page, cb.id, pick(kb))), { a: await cardRect(page, ca.id), b: await cardRect(page, cb.id) })
    const kc = await getCard(cc.id)
    check('같은 구역의 다른 맞춘 카드(br)는 그대로', same(pick(kc), pick(cc)) && kc.snap.slot === 'br' && kc.rev === cc.rev, { before: pick(cc), after: pick(kc) })
    // 반대 방향: 지금 l 칸인 B(1/2)를 tr 칸인 A(1/4) 위로
    await sleep(500)
    await holdOn(page, await headPoint(page, cb.id), mid(await cardRect(page, ca.id)), 900)
    const q = await preview(page)
    await page.mouse.up()
    const back = await until(async () => [await getCard(ca.id), await getCard(cb.id)], ([x, y]) => x.snap?.slot === 'l' && y.snap?.slot === 'tr', 5000)
    check('1/2(B) -> 1/4(A) 반대 방향: armed · 서버 원래 칸으로', q?.state === 'armed' && q.swap === String(ca.id) && back.ok && same(pick(back.v[0]), slotRect(Z, HALF, 'l')) && same(pick(back.v[1]), slotRect(Z, HALF, 'tr')), { q, a: pick(back.v[0]), b: pick(back.v[1]) })
    check('반대 방향 화면 = 서버', (await screenIs(page, ca.id, pick(back.v[0]))) && (await screenIs(page, cb.id, pick(back.v[1]))))
  })

  await step('N3 0.6초 안에 놓음 = 맞춤 풀림(기존 동작), B는 그대로', async () => {
    reqs.length = 0
    const s = await setup('f5-swap-early', [['l', 256, 176], ['r', 288, 192]])
    const [ca, cb] = s.cards
    await load(page, s)
    await holdOn(page, await headPoint(page, ca.id), mid(await cardRect(page, cb.id)), 120)
    const p = await preview(page)
    await page.mouse.up()
    const got = await until(() => getCard(ca.id), (c) => c.snap === null, 5000)
    const ka = got.v, kb = await getCard(cb.id)
    check('0.6초 전: 미리보기는 wait(아직 armed 아님)', p?.state === 'wait' && p.swap === String(cb.id), p)
    check('놓으면 A 맞춤 풀림 · 맞추기 전 크기(256x176) · 16 격자 · B 위쪽 자리로 옮김', got.ok && ka.w === 256 && ka.h === 176 && ka.x % 16 === 0 && ka.y % 16 === 0, { snap: ka.snap, ...pick(ka) })
    check('B = r 칸 그대로(자리·rev)', kb.snap?.slot === 'r' && same(pick(kb), pick(cb)) && kb.rev === cb.rev, { before: pick(cb), after: pick(kb) })
    check('swap 요청 0번', reqs.length === 0, reqs)
    check('화면도 같음 · 미리보기 없음', (await screenIs(page, ca.id, pick(ka))) && (await count(page, SNAP)) === 0, await cardRect(page, ca.id))
  })

  await step('N4 못 바꾸는 경우(최소가 큰 종류를 좁은 칸으로) = 빨강 bad, armed 안 됨, 놓아도 안 바뀜(A는 원래 칸)', async () => {
    reqs.length = 0
    const dn = await deviceNode()
    writeFileSync(join(T.env.fx, 'f5.png'), png(240, 160))
    const NZ = { x: 256, y: 96, w: 304, h: 400 }
    const hash = await newBoard('f5-swap-bad')
    hashes.push(hash)
    const z = await mkZone(hash, NZ, '좁음')
    // 서버 zones.py swap_split과 같은 짜임: 폭 300대 구역, 폴더 full + 이미지 l 은 되지만 바꾸면 폴더 l(240 + 빈 오른쪽 15%)이 안 들어감
    const fld = await mkCard(hash, 272, 112, 240, 160)
    const img = await mkCard(hash, 320, 320, 176, 144, { kind: 'image', nodeId: dn, instance: T.inst, path: join(T.env.fx, 'f5.png') })
    await patchCard(fld.id, { snap: { zoneId: z.id, slot: 'full' } })
    await patchCard(img.id, { snap: { zoneId: z.id, slot: 'l' } })
    const f0 = await getCard(fld.id), i0 = await getCard(img.id)
    check('전제: 폴더 = full · 이미지 = l (둘 다 맞춤)', f0.snap?.slot === 'full' && i0.snap?.slot === 'l', { f: f0.snap, i: i0.snap })
    await goBoard(page, hash, '0,0,1', [fld.id, img.id])
    await screenIs(page, img.id, pick(i0))
    const rf = await cardRect(page, fld.id)
    const from = { x: rf.x + rf.w - 40, y: rf.y + 16 } // 폴더(full)의 머리 띠 오른쪽 끝 = 이미지(l)에 안 가린 곳
    await holdOn(page, from, mid(await cardRect(page, img.id)), 150)
    const p0 = await preview(page)
    check('이미지(l) 위: 빨강 bad · 대상 = 이미지 · 글자 "좁아서 못 바꿈"', p0?.state === 'bad' && p0.swap === String(img.id) && p0.text.includes('좁아서 못 바꿈'), p0)
    const [r, g, b] = (p0?.border.match(/\d+/g) ?? []).map(Number)
    check('테두리 색 = 빨강 계열(구역 색 아님)', r > 150 && g < 100 && b < 100, p0?.border)
    await look(page, 'swap-bad')
    await sleep(900)
    const p1 = await preview(page)
    check('1초 가까이 머물러도 armed 안 됨(여전히 bad)', p1?.state === 'bad' && p1.swap === String(img.id), p1)
    await page.mouse.up()
    await sleep(1200)
    const f1 = await getCard(fld.id), i1 = await getCard(img.id)
    check('swap 요청 안 감', reqs.length === 0, reqs)
    check('이미지 = l 칸 그대로(자리·rev) · 폴더가 l 칸으로 가지 않음', i1.snap?.slot === 'l' && same(pick(i1), pick(i0)) && i1.rev === i0.rev && f1.snap?.slot !== 'l', { before: pick(i0), after: pick(i1), fld: f1.snap })
    check('NQ5: 폴더 A = full 칸 그대로(맞춤 유지·자리 같음, rev는 누를 때 맨 앞으로 올라 바뀔 수 있음)', f1.snap?.slot === 'full' && same(pick(f1), pick(f0)), { before: pick(f0), after: pick(f1), snap: f1.snap })
    check('화면도 폴더 A = 원래 칸 자리', await screenIs(page, fld.id, pick(f0)))
    check('놓은 뒤 미리보기 없음', await waitFor(async () => (await count(page, SNAP)) === 0, 2000))
  })

  await step('N5 다른 탭(같은 계정 · 조작 방문자)이 바뀐 자리를 실시간으로 받음', async () => {
    reqs.length = 0
    const b = await account('b')
    const s = await setup('f5-swap-live', [['l', 256, 176], ['r', 288, 192]])
    const [ca, cb] = s.cards
    await putMembers(s.z.id, [{ userId: b.uid, level: 20 }])
    const same2 = await open({ state: a.state, who: 'swap-tab2' })
    const vb = await open({ state: b.state, who: 'swap-visitor' })
    setFocus(page)
    await load(page, s)
    await load(same2, s)
    await load(vb, s)
    setFocus(page)
    check('전제: 세 화면 모두 처음 자리', (await screenIs(same2, ca.id, pick(ca))) && (await screenIs(vb, cb.id, pick(cb))))
    await holdOn(page, await headPoint(page, ca.id), mid(await cardRect(page, cb.id)), 900)
    const p = await preview(page)
    const t0 = Date.now()
    await page.mouse.up()
    const wantA = slotRect(Z, HALF, 'r'), wantB = slotRect(Z, HALF, 'l')
    const two = await waitFor(async () => same(await cardRect(same2, ca.id), wantA, 1.5) && same(await cardRect(same2, cb.id), wantB, 1.5), 6000)
    const ms2 = Date.now() - t0
    const vis = await waitFor(async () => same(await cardRect(vb, ca.id), wantA, 1.5) && same(await cardRect(vb, cb.id), wantB, 1.5), 6000)
    check('armed였고 같은 계정 다른 탭이 새로고침 없이 칸이 바뀐 자리를 받음', p?.state === 'armed' && two, { p: p?.state, a: await cardRect(same2, ca.id), b: await cardRect(same2, cb.id) })
    check('조작 방문자 화면도 바뀐 자리를 받음', vis, { a: await cardRect(vb, ca.id), b: await cardRect(vb, cb.id) })
    info(`같은 계정 다른 탭이 받기까지 약 ${ms2}ms(놓은 순간부터)`)
    const srv = await getCard(ca.id)
    check('서버도 같은 값', srv.snap?.slot === 'r' && same(pick(srv), wantA), pick(srv))
    await same2.close()
    await vb.close()
    setFocus(page)
  })

  await step('N6 맞추지 않은 카드·겹친 칸·방문자: 맞추지 않은 카드는 맞바꾸기 없음, 겹친 칸은 맨 위 하나와', async () => {
    reqs.length = 0
    // 맞추지 않은 카드 C가 맞춘 카드 B 위에 머묾 = 맞바꾸기 미리보기 없음(가장자리 띠가 아니므로 맞춤 미리보기도 없음)
    const s = await setup('f5-swap-free', [['l', 256, 176], ['r', 288, 192]])
    const [ca, cb] = s.cards
    const cf = await mkCard(s.hash, 960, 96)
    await load(page, s)
    await goBoard(page, s.hash, '0,0,1', [ca.id, cb.id, cf.id])
    await holdOn(page, await headPoint(page, cf.id), mid(await cardRect(page, cb.id)), 900)
    const p = await preview(page)
    await page.mouse.up()
    await sleep(800)
    const kb = await getCard(cb.id), ka = await getCard(ca.id)
    check('맞추지 않은 카드를 맞춘 카드 위에 머물러도 맞바꾸기 미리보기 없음', p === null || p.swap === null, p)
    check('맞춘 카드 둘은 그대로 · swap 요청 0번', ka.snap?.slot === 'l' && kb.snap?.slot === 'r' && same(pick(ka), pick(ca)) && same(pick(kb), pick(cb)) && reqs.length === 0, { a: pick(ka), b: pick(kb), reqs })
    // 같은 칸(r)에 두 장: 포인터 아래 맨 위(z, 같으면 id 큰 쪽)와 맞바꿈
    const cb2 = await mkCard(s.hash, 960, 320, 256, 176)
    await patchCard(cb2.id, { snap: { zoneId: s.z.id, slot: 'r' } })
    const [t1, t2] = [await getCard(cb.id), await getCard(cb2.id)]
    const top = t2.z > t1.z || (t2.z === t1.z && t2.id > t1.id) ? t2 : t1, under = top.id === t2.id ? t1 : t2
    await goBoard(page, s.hash, '0,0,1', [ca.id, cb.id, cb2.id, cf.id])
    await holdOn(page, await headPoint(page, ca.id), mid(await cardRect(page, top.id)), 900)
    const q = await preview(page)
    await page.mouse.up()
    const got = await until(async () => [await getCard(ca.id), await getCard(top.id), await getCard(under.id)], ([x, y]) => x.snap?.slot === 'r' && y.snap?.slot === 'l', 5000)
    check('같은 칸에 두 장: 맨 위 카드(z 큰 쪽, 같으면 id 큰 쪽)가 대상 · armed', q?.state === 'armed' && q.swap === String(top.id), { q, top: top.id, z: [t1.z, t2.z] })
    check('맨 위 카드와만 바뀜: A = r · 맨 위 = l · 아래 카드는 r 칸 그대로', got.ok && got.v[2].snap?.slot === 'r' && same(pick(got.v[2]), pick(under)), { a: got.v[0].snap, top: got.v[1].snap, under: got.v[2].snap })
    check('화면 = 서버(A·맨 위 카드)', (await screenIs(page, ca.id, pick(got.v[0]))) && (await screenIs(page, top.id, pick(got.v[1]))))
  })

  // ===== 폰 =====
  await step('N7 폰: 손가락으로 끌어(머리 띠) B 위에 머물면 armed, 놓으면 맞바꿈', async () => {
    reqs.length = 0
    const P = { x: 16, y: 176, w: 352, h: 480 }
    const hash = await newBoard('f5-swap-phone')
    hashes.push(hash)
    const z = await mkZone(hash, P, '폰 구역')
    // 폭 352에서 왼쪽 열 폴더(240)는 경계선을 252/352로 옮기므로, 같은 열의 위(tl)·아래(bl)를 맞바꿈
    const top = await mkCard(hash, 48, 208, 256, 176), bot = await mkCard(hash, 48, 432, 256, 176)
    await patchCard(top.id, { snap: { zoneId: z.id, slot: 'tl' } })
    await patchCard(bot.id, { snap: { zoneId: z.id, slot: 'bl' } })
    const [t0, b0] = [await getCard(top.id), await getCard(bot.id)]
    const tp = await open({ phone: true, state: a.state, who: 'swap-phone' })
    const preqs = trackSwaps(tp)
    await goBoard(tp, hash, '0,0,1', [top.id, bot.id])
    await screenIs(tp, top.id, pick(t0))
    await screenIs(tp, bot.id, pick(b0))
    const touch = await touchOf(tp)
    const h = await headPoint(tp, top.id)
    const target = mid(await cardRect(tp, bot.id))
    await touch.start(h)
    await sleep(60)
    await touch.line(h, { x: h.x + 20, y: h.y - 30 }, { steps: 4 })
    await touch.line({ x: h.x + 20, y: h.y - 30 }, target, { steps: 14 })
    await sleep(900)
    const p = await preview(tp)
    await look(tp, 'swap-phone-armed')
    await touch.end()
    const got = await until(async () => [await getCard(top.id), await getCard(bot.id)], ([x, y]) => x.snap?.slot === 'bl' && y.snap?.slot === 'tl', 5000)
    check('폰: 아래 카드 위에 머물면 armed · 대상 = 아래 카드', p?.state === 'armed' && p.swap === String(bot.id) && p.slot === 'bl', p)
    check('폰: 놓으면 서버에서 위 <-> 아래 칸 맞바꿈(자리 = 서로의 칸)', got.ok && same(pick(got.v[0]), pick(b0)) && same(pick(got.v[1]), pick(t0)), { top: pick(got.v[0]), bot: pick(got.v[1]), want: [pick(b0), pick(t0)] })
    check('폰: 화면 = 서버', (await screenIs(tp, top.id, pick(got.v[0]))) && (await screenIs(tp, bot.id, pick(got.v[1]))), { top: await cardRect(tp, top.id), bot: await cardRect(tp, bot.id) })
    check('폰: swap 요청 1번', preqs.length === 1 && preqs[0].url === `/cards/${top.id}/swap`, preqs)
    info('폰 끌기 방식 = f5-snap 폰과 같음(머리 띠를 손가락으로 바로 끌기, 길게 누르지 않음). "길게 눌러 끌기"는 따로 시험하지 않음')
    await tp.close()
    setFocus(page)
  })

  for (const h of hashes) await delBoard(h)
}
