// F5 시험 묶음 size: 크기 라벨(작업M) — 카드 크기 조절 라벨(보드 맨 위 층·화면 px·잡은 쪽 바깥) · 구역 손잡이 크기 라벨
// 기준 = 작업M 약속(MQ1~MQ4): 라벨은 [data-board-item] 밖 `[data-board-size-tag="<잡은 꼭짓점·변>"]`, 잡은 쪽 바깥 8px, 화면 밖이면 안쪽으로(아래 배율 알약 띠 40px도 피함)
// 값(8px·40px)은 앱 상수를 읽지 않고 여기에 직접 적었다. 폰은 이 묶음에 없음(라벨 위치는 화면 px 식이라 PC와 같음)
import { allow } from './f4-lib.mjs'
import {
  GONE_404, A, account, cardRect, center, check, count, delBoard, getCard, goBoard, info, look, mkCard, mkZone, moveSteps, newBoard, open, patchCard, patchZone, pick, press, rectOf, same,
  sleep, step, until, waitFor, zoneOf, zoneRect,
} from './f5-lib.mjs'

const TAG = '[data-board-size-tag]'
const GAP = 8 // 잡은 쪽 바깥 간격(화면 px)
const BAND = 40 // 아래 배율 알약 띠(화면 px)
const TOL = 9 // 카드는 격자(16)에 맞춰 보이고 라벨은 끄는 값(격자 전) 기준이라 반 칸 + 여유
const SHARE_RGB = ['rgb(31, 143, 134)', 'rgb(79, 209, 197)'] // 구역 색(밝은 테마 #1F8F86 · 어두운 테마 #4FD1C5)
const resizer = (id, c) => `[data-board-resize="${id}"][data-board-corner="${c}"]`
const handle = (id, h) => `[data-zone-handle="${id}-${h}"]`
const lab = (id) => `[data-zone-label="${id}"]`
const label = (w, h) => `${w} × ${h}`
const g16 = (v) => Math.floor(v / 16) * 16

// 라벨 하나의 모양: 어디서 그려졌나·글자·자리·색
const tagInfo = (page) =>
  page.evaluate((sel) => {
    const els = document.querySelectorAll(sel)
    const t = els[0]
    if (!t) return null
    const r = t.getBoundingClientRect(), cs = getComputedStyle(t)
    return { n: els.length, at: t.getAttribute('data-board-size-tag'), text: t.textContent.replace(/\s+/g, ' ').trim(), x: r.x, y: r.y, w: r.width, h: r.height, inItem: !!t.closest('[data-board-item]'), bg: cs.backgroundColor, pe: cs.pointerEvents }
  }, TAG)

// 라벨 가운데 점의 겹침 순서(앞 -> 뒤). 라벨은 pointer-events none이라 elementsFromPoint에 안 잡히므로,
// 같은 동기 구간 안에서만 라벨의 pointer-events를 auto로 바꿔 순서를 읽고 곧바로 되돌린다(그 사이 사건이 끼어들 수 없음)
const stackAtTag = (page) =>
  page.evaluate((sel) => {
    const st = document.createElement('style')
    st.textContent = `${sel}{pointer-events:auto !important}`
    document.head.append(st)
    try {
      const t = document.querySelector(sel)
      if (!t) return null
      const r = t.getBoundingClientRect()
      const name = (e) => (e.closest(sel) ? 'tag' : e.closest('[data-board-item]') ? `item:${e.closest('[data-board-item]').getAttribute('data-board-item')}` : e.closest('[data-zone-label]') ? `label:${e.closest('[data-zone-label]').getAttribute('data-zone-label')}` : e.tagName.toLowerCase())
      const seq = []
      for (const e of document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2)) {
        const n = name(e)
        if (seq[seq.length - 1] !== n) seq.push(n)
      }
      return seq
    } finally {
      st.remove()
    }
  }, TAG)

// 라벨이 한 번이라도 생겼는지 지켜보기(끌기 동안 짧게 떴다 지는 것도 잡음)
const watchTag = (page) =>
  page.evaluate((sel) => {
    window.__tagSeen = 0
    new MutationObserver(() => {
      if (document.querySelector(sel)) window.__tagSeen++
    }).observe(document.body, { subtree: true, childList: true, attributes: true })
  }, TAG)
const tagSeen = (page) => page.evaluate(() => window.__tagSeen)

const hostOf = (page) => rectOf(page.locator('[data-board-host]'))
// 손잡이 칸(sel) 안에서 실제로 그 손잡이가 누름을 받는 점. 화면 오른쪽 아래에는 미니맵(오른쪽 8·아래 50, 172x108)·푸터가 있어 손잡이 가운데가 가려질 수 있음.
// 칸 사각형을 inflate만큼 넓혀 훑고(손잡이 ::after 잡는 자리 포함), 바깥 모서리 쪽 점을 고름. 없으면 null
const grabPoint = (page, sel, inflate = 0) =>
  page.evaluate(({ sel, inflate }) => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    let best = null
    for (let x = Math.floor(r.x - inflate); x <= r.right + inflate; x += 2)
      for (let y = Math.floor(r.y - inflate); y <= r.bottom + inflate; y += 2) {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue
        const hit = document.elementFromPoint(x, y)
        if (hit && el.contains(hit) && (!best || x + y > best.x + best.y)) best = { x, y }
      }
    return best
  }, { sel, inflate })
const screenIs = (page, id, want) => waitFor(async () => same(await cardRect(page, id), want, 1.5), 4000)

// 카드 크기 손잡이를 (dx, dy)만큼 끌고 150ms 머문 뒤 during()을 부르고 놓음. at = 손잡이 시작점(카드 사각형 기준)
const START = {
  se: (r) => ({ x: r.x + r.w + 5, y: r.y + r.h + 5 }),
  nw: (r) => ({ x: r.x - 5, y: r.y - 5 }),
  e: (r) => ({ x: r.x + r.w + 6, y: r.y + r.h / 2 }),
  n: (r) => ({ x: r.x + r.w / 2, y: r.y - 6 }),
}
async function resizeHold(page, id, c, dx, dy, during, at) {
  const from = at ?? START[c](await cardRect(page, id))
  await press(page, from)
  await moveSteps(page, from, { x: from.x + dx, y: from.y + dy }, 10)
  await sleep(150)
  const seen = await during()
  await page.mouse.up()
  await sleep(700)
  return seen
}

export async function gSize() {
  allow(GONE_404)
  const a = await account('a')
  const page = await open({ state: a.state, who: 'size' })
  const hash = await newBoard('f5-size')
  const hashes = [hash]
  const HOME = { x: 448, y: 240, w: 256, h: 176 }
  const c1 = await mkCard(hash, HOME.x, HOME.y)
  await goBoard(page, hash, '0,0,1', [c1.id])
  const home = async () => {
    await patchCard(c1.id, HOME)
    await screenIs(page, c1.id, HOME)
  }
  // 라벨 자리 판정: 잡은 쪽 바깥 8px(카드 사각형 r 기준), 변은 그 변 바깥 가운데
  const placed = (t, r, dir) => {
    const okX = dir.x > 0 ? Math.abs(t.x - (r.x + r.w + GAP)) <= TOL : dir.x < 0 ? Math.abs(t.x + t.w - (r.x - GAP)) <= TOL : Math.abs(t.x + t.w / 2 - (r.x + r.w / 2)) <= TOL
    const okY = dir.y > 0 ? Math.abs(t.y - (r.y + r.h + GAP)) <= TOL : dir.y < 0 ? Math.abs(t.y + t.h - (r.y - GAP)) <= TOL : Math.abs(t.y + t.h / 2 - (r.y + r.h / 2)) <= TOL
    return okX && okY
  }

  await step('M1 카드 se 모서리: 라벨이 카드 밖 오른쪽 아래 바깥, 글자 = 격자 맞춘 크기', async () => {
    check('전제: 평소엔 라벨 없음', (await count(page, TAG)) === 0)
    const seen = await resizeHold(page, c1.id, 'se', 51, 35, async () => ({ tag: await tagInfo(page), card: await cardRect(page, c1.id) }))
    const { tag: t, card: r } = seen
    await look(page, 'size-card-se')
    check('끄는 동안 라벨이 하나 뜸, 값 = 잡은 꼭짓점(se)', !!t && t.n === 1 && t.at === 'se', t)
    check('라벨이 카드 요소([data-board-item]) 밖에 있음', !!t && t.inItem === false, t)
    check('라벨은 pointer-events none', !!t && t.pe === 'none', t?.pe)
    check('자리 = 카드 오른쪽 아래 바깥 8px(±9)', !!t && placed(t, r, { x: 1, y: 1 }), { tag: t && pick(t), card: r })
    const k = await until(() => getCard(c1.id), (c) => c.w !== HOME.w || c.h !== HOME.h)
    check('글자 = 격자에 맞춘 크기 `w × h` = 놓은 뒤 서버 값(16 배수)', !!t && k.ok && t.text === label(k.v.w, k.v.h) && k.v.w % 16 === 0 && k.v.h % 16 === 0, { text: t?.text, server: k.v && pick(k.v) })
    check('놓으면 라벨이 사라짐', await waitFor(async () => (await count(page, TAG)) === 0, 2000), await count(page, TAG))
    await home()
  })

  await step('M2 nw·e·n 손잡이: 그쪽 바깥', async () => {
    const cases = [
      { c: 'nw', d: [-35, -29], dir: { x: -1, y: -1 }, name: '왼쪽 위 바깥' },
      { c: 'e', d: [40, 0], dir: { x: 1, y: 0 }, name: '오른쪽 바깥 세로 가운데' },
      { c: 'n', d: [0, -37], dir: { x: 0, y: -1 }, name: '위 바깥 가로 가운데' },
    ]
    for (const { c, d, dir, name } of cases) {
      await home()
      const { tag: t, card: r } = await resizeHold(page, c1.id, c, d[0], d[1], async () => ({ tag: await tagInfo(page), card: await cardRect(page, c1.id) }))
      check(`${c}: 라벨 값 = ${c} · 카드 밖`, !!t && t.at === c && t.n === 1 && t.inItem === false, t)
      check(`${c}: 자리 = ${name} 8px(±9)`, !!t && placed(t, r, dir), { tag: t && pick(t), card: r })
      const k = await until(() => getCard(c1.id), (v) => !same(pick(v), HOME))
      check(`${c}: 글자 = 놓은 뒤 서버 크기`, !!t && k.ok && t.text === label(k.v.w, k.v.h), { text: t?.text, server: k.v && pick(k.v) })
      check(`${c}: 놓으면 사라짐`, await waitFor(async () => (await count(page, TAG)) === 0, 2000))
    }
    await home()
  })

  await step('M3 위에 겹친 다른 카드가 있어도 라벨이 보이는 영역(라벨이 마지막 층)', async () => {
    // B = A의 se 라벨이 놓일 자리(오른쪽 아래 바깥)를 덮는 카드. 나중에 만들었으니 z가 위
    const B = await mkCard(hash, 800, 448)
    await goBoard(page, hash, '0,0,1', [c1.id, B.id])
    const seen = await resizeHold(page, c1.id, 'se', 112, 64, async () => ({ tag: await tagInfo(page), stack: await stackAtTag(page), z: [(await getCard(c1.id)).z, (await getCard(B.id)).z] }))
    const { tag: t, stack } = seen
    await look(page, 'size-over-card')
    check('전제: 라벨 가운데 점에 다른 카드 B가 있음(가리는 자리)', !!stack && stack.includes(`item:${B.id}`), stack)
    check('라벨이 그 점에서 맨 앞(B보다 앞)', !!stack && stack[0] === 'tag' && stack.indexOf(`item:${B.id}`) > 0, stack)
    check('라벨은 어느 카드의 자식도 아님(옛 버그: 카드 안이라 위 카드에 가려짐)', !!t && t.inItem === false, t)
    info(`겹침 순서(앞 -> 뒤) ${JSON.stringify(stack)} · z A·B = ${JSON.stringify(seen.z)} · 판정 = 시험 동안만 라벨 pointer-events를 auto로 바꿔 elementsFromPoint 순서를 읽음(라벨은 평소 none이라 elementsFromPoint에 안 잡힘)`)
    await A().must('DELETE', `/cards/${B.id}`)
    await home()
    await goBoard(page, hash, '0,0,1', [c1.id])
  })

  await step('M4 카드가 화면 오른쪽 아래 끝: 라벨이 화면 안 + 아래 40px 위', async () => {
    const H = await hostOf(page)
    // 오른쪽 변이 화면 끝에서 16, 아래 변이 화면 아래에서 64(푸터 위, 알약 띠 40 위). 미니맵이 손잡이 가운데를 가리므로 잡을 수 있는 점을 찾아 누름
    const E = { x: g16(H.x + H.w - 256 - 16), y: g16(H.y + H.h - 64) - 176, w: 256, h: 176 }
    await patchCard(c1.id, E)
    await screenIs(page, c1.id, E)
    const gp = await grabPoint(page, resizer(c1.id, 'se'), 0)
    info(`M4 se 손잡이를 잡을 수 있는 점 = ${JSON.stringify(gp)} (손잡이 칸 가운데는 미니맵에 가려짐: ${JSON.stringify(START.se(E))})`)
    check('전제: se 손잡이를 잡을 수 있는 점이 있음(미니맵·푸터가 일부만 가림)', !!gp, E)
    // 안쪽·아래로 16(격자 한 칸): 포인터는 창 안에 두고, 라벨 자리(원래 오른쪽 아래 바깥)가 화면 밖·알약 띠 안이 되게
    const { tag: t, card: r } = gp ? await resizeHold(page, c1.id, 'se', -16, 16, async () => ({ tag: await tagInfo(page), card: await cardRect(page, c1.id) }), gp) : { tag: null, card: E }
    await look(page, 'size-corner')
    const right = t ? t.x + t.w : 0, tb = t ? t.y + t.h : 0
    check('전제: 밀어 넣지 않으면 자리가 없음(오른쪽은 화면 밖, 아래는 알약 띠 안)', !!t && r.x + r.w + GAP + t.w > H.x + H.w && r.y + r.h + GAP + t.h > H.y + H.h - BAND, { card: r, host: H, tag: t && pick(t) })
    check('라벨이 화면 안(왼쪽·위·오른쪽)', !!t && t.x >= H.x - 0.5 && t.y >= H.y - 0.5 && right <= H.x + H.w + 0.5, { tag: t && pick(t), host: H })
    check('라벨 아래 끝 = 화면 아래에서 40px 위(배율 알약 띠를 피함)', !!t && Math.abs(tb - (H.y + H.h - BAND)) <= 1.5, { bottom: tb, want: H.y + H.h - BAND })
    check('오른쪽은 화면 끝에 닿게 밀어 넣음', !!t && Math.abs(right - (H.x + H.w)) <= 1.5, { right, want: H.x + H.w })
    await home()
  })

  // ===== 구역 손잡이 =====
  await step('M5 구역 손잡이(꼭짓점 4 + 변 4): 끄는 동안 구역 색 라벨(구역 크기 글자), 놓으면 없음', async () => {
    const hz = await newBoard('f5-size-zone')
    hashes.push(hz)
    const Z = { x: 320, y: 192, w: 640, h: 400 }
    const zone = await mkZone(hz, Z, '크기')
    await goBoard(page, hz, '0,0,1')
    const zoneIs = (want) => waitFor(async () => same(await zoneRect(page, zone.id), want, 1.5), 4000)
    const cases = [ // 손잡이, 끈 양(16 배수라 그대로 반영)
      ['br', 48, 32], ['tl', -48, -32], ['tr', 48, -32], ['bl', -48, 32],
      ['r', 48, 0], ['l', -48, 0], ['b', 0, 32], ['t', 0, -32],
    ]
    for (const [h, dx, dy] of cases) {
      await patchZone(zone.id, Z)
      await zoneIs(Z)
      const r0 = await rectOf(page.locator(handle(zone.id, h)))
      const at = center(r0)
      await press(page, at)
      await moveSteps(page, at, { x: at.x + dx, y: at.y + dy }, 10)
      await sleep(150)
      const t = await tagInfo(page), zr = await zoneRect(page, zone.id), stack = await stackAtTag(page)
      const want = { w: Z.w + (h.includes('r') ? dx : h.includes('l') ? -dx : 0), h: Z.h + (h.includes('b') ? dy : h.includes('t') ? -dy : 0) }
      const dir = { x: h.includes('r') ? 1 : h.includes('l') ? -1 : 0, y: h.includes('b') ? 1 : h.includes('t') ? -1 : 0 }
      if (h === 'br' || h === 't') await look(page, `size-zone-${h}`)
      check(`${h}: 라벨 하나 · 값 = 손잡이 이름(${h}) · 카드 요소 밖`, !!t && t.n === 1 && t.at === h && t.inItem === false, t)
      check(`${h}: 글자 = 구역 크기 ${label(want.w, want.h)}(화면 구역 ${Math.round(zr.w)}x${Math.round(zr.h)})`, !!t && t.text === label(want.w, want.h) && Math.abs(zr.w - want.w) <= 1.5 && Math.abs(zr.h - want.h) <= 1.5, { text: t?.text, want, zr })
      check(`${h}: 구역 색(share)`, !!t && SHARE_RGB.includes(t.bg), t?.bg)
      check(`${h}: 자리 = 잡은 쪽 바깥 8px`, !!t && placed(t, { x: zr.x, y: zr.y, w: zr.w, h: zr.h }, dir), { tag: t && pick(t), zone: zr })
      check(`${h}: 라벨이 그 점에서 맨 앞(구역 이름표·구역 위 층보다 앞)`, !!stack && stack[0] === 'tag', stack)
      await page.mouse.up()
      const z = await until(() => zoneOf(hz, zone.id), (v) => v.w === want.w && v.h === want.h)
      check(`${h}: 놓으면 라벨 사라짐 · 서버 구역 크기 = 라벨 글자`, (await waitFor(async () => (await count(page, TAG)) === 0, 2000)) && z.ok, { zone: z.v && pick(z.v), tags: await count(page, TAG) })
      await sleep(300)
    }

    // 이름표 끌어 옮기기·변 두 번 누르기(카메라-2)에는 안 뜸
    await patchZone(zone.id, Z)
    await zoneIs(Z)
    await watchTag(page)
    const from = await rectOf(page.locator(`${lab(zone.id)} [data-zone-name]`))
    const nameAt = { x: from.x + 24, y: from.y + from.h / 2 }
    await press(page, nameAt)
    await moveSteps(page, nameAt, { x: nameAt.x + 64, y: nameAt.y + 48 }, 10)
    await sleep(200)
    const during = await count(page, TAG)
    await page.mouse.up()
    await until(() => zoneOf(hz, zone.id), (v) => v.x === Z.x + 64 && v.y === Z.y + 48)
    check('이름표를 끌어 옮기는 동안 크기 라벨 없음(한 번도 안 생김)', during === 0 && (await tagSeen(page)) === 0, { during, seen: await tagSeen(page) })
    await patchZone(zone.id, Z)
    await zoneIs(Z)
    const r = await rectOf(page.locator(handle(zone.id, 'r')))
    const dbl = center(r)
    await page.mouse.click(dbl.x, dbl.y)
    await sleep(60)
    await page.mouse.click(dbl.x, dbl.y)
    const mid = await count(page, TAG)
    await sleep(900)
    check('변 두 번 누르기(카메라-2)에도 크기 라벨 없음(한 번도 안 생김)', mid === 0 && (await tagSeen(page)) === 0, { mid, seen: await tagSeen(page) })

    // 구역이 화면 오른쪽 아래 끝에 있을 때도 아래 40px 위(오른쪽 변 = 화면 끝에서 16, 아래 변 = 화면 아래에서 64)
    const H = await hostOf(page)
    const Zc = { x: g16(H.x + H.w - 464 - 16), y: g16(H.y + H.h - 64) - 288, w: 464, h: 288 }
    await patchZone(zone.id, Zc)
    await zoneIs(Zc)
    const gp = await grabPoint(page, handle(zone.id, 'br'), 12)
    info(`M5 구역 br 손잡이를 잡을 수 있는 점 = ${JSON.stringify(gp)} (칸 가운데: ${JSON.stringify(center(await rectOf(page.locator(handle(zone.id, 'br')))))})`)
    check('전제: br 손잡이를 잡을 수 있는 점이 있음(미니맵·푸터가 일부만 가림)', !!gp, Zc)
    let t = null
    if (gp) {
      await press(page, gp)
      await moveSteps(page, gp, { x: gp.x - 16, y: gp.y + 16 }, 6)
      await sleep(150)
      t = await tagInfo(page)
      await page.mouse.up()
      await sleep(500)
    }
    check('구역 br 손잡이가 화면 오른쪽 아래 끝: 라벨이 화면 안 + 아래 40px 위', !!t && t.x + t.w <= H.x + H.w + 0.5 && Math.abs(t.y + t.h - (H.y + H.h - BAND)) <= 1.5, { tag: t && pick(t), host: H })
  })

  for (const h of hashes) await delBoard(h)
}
