// F4 시험 묶음 drag: 끌기(F4-5(끌기)) — Claude의 drag(폴더)·ddrag(장비·터치) 스크립트 + 가장자리 카메라·목록 자동 스크롤·Ctrl 복사·사본·전송 줄
// 끌기 전에 화면 좌표를 다시 잰다(새 카드가 열리면 카메라가 움직임). 기준 값: 가장자리 28px · 목록 끝 32px · 머물기 0.6초 · 터치 길게 0.5초
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MAIN, png } from './f4-env.mjs'
import {
  T, allow, api, camOf, cardsOf, center, check, chip, chipText, chipTo, cleanup, countKind, dragTo, goBoard, item, kidNames, kids, look, mk, newBoard, tapSelect,
  info, newPage, openCard, parkRoot, rect, skip, sleep, step, touchOf, waitFor,
} from './f4-lib.mjs'

const VIEW = { width: 1500, height: 900 }

export async function gDrag() {
  allow(/status of (400|403|404|409)/)
  allow(/net::ERR_ABORTED|net::ERR_FAILED/)
  const hashes = [], nodes = []
  const page = await newPage({ viewport: VIEW, who: 'drag' })

  const cell = (card, id, pg = page) => pg.locator(`${item(card)} [data-node-id="${id}"]`)
  const names = (card) => page.locator(`${item(card)} [data-node-id]`).evaluateAll((els) => els.map((e) => e.querySelector('.dg-box > span[title]')?.textContent))
  const dragAttr = (card, id) => cell(card, id).getAttribute('data-drag', { timeout: 300 })
  const drop = async () => {
    await page.mouse.up()
    await waitFor(async () => (await chip(page).count()) === 0, 3000)
  }
  // Esc = 끌기 취소(놓기 아님)
  const cancel = async () => {
    await page.keyboard.press('Escape')
    await waitFor(async () => (await chip(page).count()) === 0, 3000)
    await page.mouse.up()
  }
  // 폴더 칸 가운데로 끌어가 머묾 — 오는 동안 순서 미리보기로 칸이 비켜 갈 수 있어 다시 재서 옮긴다
  const hoverCenter = async (from, card, id) => {
    await dragTo(page, from, await center(cell(card, id)))
    await sleep(80)
    const c = await center(cell(card, id))
    await page.mouse.move(c.x, c.y, { steps: 3 })
    return c
  }

  // ===== 폴더 =====
  const top = await mk('FOLDER', 'dg-top')
  nodes.push(top)
  const ids = {}
  for (const n of ['d1', 'd2', 'd3']) ids[n] = await mk('FOLDER', n, { parent: top })
  ids.s1 = await mk('SCRIPT', 's1', { parent: top })
  ids.cp = await mk('SCRIPT', 'cp', { parent: top })
  const hash = await newBoard('f4-drag')
  hashes.push(hash)
  await parkRoot(hash)
  const c1 = (await openCard(hash, { kind: 'folder', nodeId: top }, { x: 24, y: 24, w: 704, h: 360 })).id
  let c2

  const openC1 = async (extra = []) => {
    await goBoard(page, hash, '0,0,1', [c1, ...extra])
    await page.locator(`${item(c1)} [data-node-id]`).first().waitFor()
    for (const id of extra) await page.locator(`${item(id)} [data-board-scroll]`).waitFor()
    await tapSelect(page, c1) // TF: 끌기 출발 카드를 먼저 고름
  }

  await step('폴더: 칸 순서 바꾸기(가장자리 1/4)', async () => {
    await openC1()
    check('처음 순서', (await names(c1)).join() === 'd1,d2,d3,s1,cp', await names(c1))
    await dragTo(page, await center(cell(c1, ids.d3)), await center(cell(c1, ids.d1), 0.1))
    check('끄는 중 칩 = 칸 이름, 놓을 글 없음(순서)', (await chipText(page)).includes('d3') && (await chipTo(page)) === '', await chipText(page))
    check('끄는 중 순서 미리보기', await waitFor(async () => (await names(c1)).join() === 'd3,d1,d2,s1,cp', 3000), await names(c1))
    check('끄는 칸 = 빈 자리 표시', (await dragAttr(c1, ids.d3)) === 'slot', await dragAttr(c1, ids.d3))
    await drop()
    check('놓으면 서버 순서 저장', await waitFor(async () => (await kidNames(top)).join() === 'd3,d1,d2,s1,cp', 5000), await kidNames(top))
    check('다시 열어도 같은 순서', await openC1().then(() => waitFor(async () => (await names(c1)).join() === 'd3,d1,d2,s1,cp', 5000)), await names(c1))
  })

  await step('폴더: 가운데에 0.6초 머물면 안으로 넣기', async () => {
    await openC1()
    // 칸의 data-drag 변화를 시각과 함께 기록(짧은 dwell 구간을 놓치지 않게)
    await cell(c1, ids.d2).evaluate((el) => {
      window.__drag = []
      new MutationObserver(() => window.__drag.push([el.getAttribute('data-drag'), performance.now()])).observe(el, { attributes: true, attributeFilter: ['data-drag'] })
    })
    await hoverCenter(await center(cell(c1, ids.s1)), c1, ids.d2)
    check('0.6초 뒤 = 넣기 대상(into) + 칩 "→ d2"', await waitFor(async () => (await dragAttr(c1, ids.d2)) === 'into' && (await chipTo(page)) === '→ d2', 5000), { attr: await dragAttr(c1, ids.d2), to: await chipTo(page) })
    const seen = await page.evaluate(() => window.__drag)
    const into = seen.findIndex(([v]) => v === 'into')
    const dwell = seen.slice(0, into).findLast(([v]) => v === 'dwell')
    const waited = dwell && into >= 0 ? Math.round(seen[into][1] - dwell[1]) : 0
    check('머무는 중 = 테두리 차오름(dwell) 다음에 0.6초가 지나서 into', !!dwell && waited >= 500, { seen: seen.map(([v]) => v), waited })
    await look(page, 'drag-chip-into')
    await drop()
    check('놓으면 d2 안으로 이동', await waitFor(async () => (await kidNames(ids.d2)).includes('s1') && !(await kidNames(top)).includes('s1'), 5000), { top: await kidNames(top), d2: await kidNames(ids.d2) })
    check('목록에서도 빠짐', await waitFor(async () => !(await names(c1)).includes('s1'), 5000), await names(c1))
  })

  await step('폴더: 탁자 빈 곳 = 새 카드(F4-Q2(끌어서 새 카드))', async () => {
    await openC1()
    const b = await rect(page.locator(item(c1)))
    await dragTo(page, await center(cell(c1, ids.d1)), { x: b.x + 160, y: b.y + b.h + 140 })
    check('칩 "→ 새 카드로 열기" + 놓일 자리 그림자', (await chipTo(page)) === '→ 새 카드로 열기' && (await page.locator('[data-board-landing]').count()) === 1, { to: await chipTo(page), landing: await page.locator('[data-board-landing]').count() })
    await look(page, 'drag-chip-newcard')
    await drop()
    const made = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'folder' && c.nodeId === ids.d1), 6000)
    check('새 폴더 카드(d1), 부모 = 출발 카드(이음선)', made && made.parentId === c1, made)
    check('새 카드가 놓은 자리 근처(격자 16)', made && Math.abs(made.x - (b.x + 160 - 24)) <= 16 && Math.abs(made.y - (b.y + b.h + 140 - 24)) <= 16 && made.x % 16 === 0, made && { x: made.x, y: made.y })
    check('놓을 자리 그림자 사라짐', await waitFor(async () => (await page.locator('[data-board-landing]').count()) === 0, 3000))
    check('원본은 그대로(이동 아님)', (await kidNames(top)).includes('d1'))
    c2 = made.id
  })

  await step('폴더: 다른 카드로 옮기기', async () => {
    await api('PATCH', `/cards/${c2}`, { x: 752, y: 24, w: 480, h: 360 })
    await openC1([c2])
    const body = page.locator(`${item(c2)} [data-board-scroll]`)
    await dragTo(page, await center(cell(c1, ids.d3)), await center(body, 0.5, 0.7))
    check('다른 카드 위 칩 = "→ d1"', await waitFor(async () => (await chipTo(page)) === '→ d1', 3000), await chipText(page))
    await drop()
    check('d3가 d1 안으로 이동', await waitFor(async () => (await kidNames(ids.d1)).includes('d3') && !(await kidNames(top)).includes('d3'), 5000), { top: await kidNames(top), d1: await kidNames(ids.d1) })
    check('받은 카드 목록에 보임', await waitFor(async () => (await cell(c2, ids.d3).count()) === 1, 5000))
    // 다른 카드의 폴더 칸 위 = 그 폴더 안
    await dragTo(page, await center(cell(c1, ids.cp)), await center(cell(c2, ids.d3)))
    check('다른 카드의 폴더 칸 위 칩 = "→ d3"', await waitFor(async () => (await chipTo(page)) === '→ d3', 3000), await chipText(page))
    await drop()
    check('그 폴더 안으로 이동', await waitFor(async () => (await kidNames(ids.d3)).includes('cp') && !(await kidNames(top)).includes('cp'), 5000), { top: await kidNames(top), d3: await kidNames(ids.d3) })
    await api('DELETE', `/cards/${c2}`)
  })

  await step('폴더: Ctrl 넣기 = 복사, 순서 바꾸기는 Ctrl 무시', async () => {
    ids.src = await mk('SCRIPT', 'cc', { parent: top, content: 'echo cc\n' })
    ids.tgt = await mk('FOLDER', 'tgt', { parent: top })
    await openC1()
    await hoverCenter(await center(cell(c1, ids.src)), c1, ids.tgt)
    await page.keyboard.down('Control')
    const c = await center(cell(c1, ids.tgt))
    await page.mouse.move(c.x + 1, c.y + 1)
    check('Ctrl 누른 넣기 칩 = "→ tgt에 복사"', await waitFor(async () => (await chipTo(page)) === '→ tgt에 복사', 3000), await chipText(page))
    await page.keyboard.up('Control')
    check('Ctrl 떼면 다시 이동("→ tgt")', await waitFor(async () => (await chipTo(page)) === '→ tgt', 2000), await chipText(page))
    await page.keyboard.down('Control')
    check('다시 누르면 복사', await waitFor(async () => (await chipTo(page)) === '→ tgt에 복사', 2000), await chipText(page))
    await drop()
    await page.keyboard.up('Control')
    check('원본이 남음', await waitFor(async () => (await kidNames(ids.tgt)).includes('cc') && (await kidNames(top)).includes('cc'), 5000), { top: await kidNames(top), tgt: await kidNames(ids.tgt) })
    const copy = (await kids(ids.tgt)).find((n) => n.name === 'cc')
    check('대상에는 사본(다른 노드)', !!copy && copy.id !== ids.src, copy && { id: copy.id, src: ids.src })
    check('원본 칸이 목록에 그대로 보임', (await cell(c1, ids.src).count()) === 1)

    await openC1()
    const before = await kidNames(top)
    await page.keyboard.down('Control')
    // Ctrl을 누른 채 시작 — 칸 누르기의 Ctrl(선택)이 아니라 끌기가 되어야 한다
    await dragTo(page, await center(cell(c1, ids.tgt)), await center(cell(c1, ids.d1), 0.1))
    check('Ctrl을 누른 채 순서 끌기: 칩에 "복사" 없음', (await chip(page).count()) === 1 && (await chipTo(page)) === '', await chipText(page))
    await drop()
    await page.keyboard.up('Control')
    const want = ['tgt', ...before.filter((n) => n !== 'tgt')]
    check('순서만 바뀜(복사 안 됨)', await waitFor(async () => (await kidNames(top)).join() === want.join(), 5000), { before, after: await kidNames(top) })
    check('Ctrl 끌기 뒤 선택 모드가 아님', (await page.locator(`${item(c1)} [data-sel-bar]`).count()) === 0)
  })

  await step('폴더: 여러 칸 선택 중 끌기 = 전부(끌기-Q4)', async () => {
    const a = await mk('FOLDER', 'm1', { parent: top }), b = await mk('FOLDER', 'm2', { parent: top })
    await openC1()
    await cell(c1, a).click({ modifiers: ['Control'] })
    await cell(c1, b).click()
    await page.locator(`${item(c1)} [data-sel-bar]`).waitFor()
    await hoverCenter(await center(cell(c1, a)), c1, ids.d2)
    check('칩에 "외 1개"', (await chipText(page)).includes('외 1개'), await chipText(page))
    await waitFor(async () => (await chipTo(page)) === '→ d2', 3000)
    await drop()
    check('고른 둘이 같이 이동', await waitFor(async () => {
      const d2 = await kidNames(ids.d2)
      return d2.includes('m1') && d2.includes('m2')
    }, 5000), await kidNames(ids.d2))
    check('이동 뒤 선택 끝', await waitFor(async () => (await page.locator(`${item(c1)} [data-sel-bar]`).count()) === 0, 3000))
  })

  await step('폴더: 스크립트는 빈 곳에 못 놓음(끌기-Q2)', async () => {
    await openC1()
    const n = (await cardsOf(hash)).length, before = await kidNames(top)
    const b = await rect(page.locator(item(c1)))
    await dragTo(page, await center(cell(c1, ids.src)), { x: b.x + 200, y: b.y + b.h + 160 })
    check('빈 곳 위 칩에 놓을 글 없음, 그림자 없음', (await chip(page).count()) === 1 && (await chipTo(page)) === '' && (await page.locator('[data-board-landing]').count()) === 0, await chipText(page))
    await drop()
    await sleep(800)
    check('놓아도 새 카드·변화 없음', (await cardsOf(hash)).length === n && (await kidNames(top)).join() === before.join())
  })

  // ===== 가장자리 =====
  await step('탁자 가장자리(28px 안) = 카메라 이동', async () => {
    await openC1()
    const n = (await cardsOf(hash)).length
    for (const [label, x, sign] of [['왼쪽', 10, 1], ['오른쪽', VIEW.width - 10, -1]]) {
      await openC1()
      const cam0 = await camOf(page), r0 = await rect(page.locator(item(c1)))
      await dragTo(page, await center(cell(c1, ids.d1)), { x, y: 600 })
      const moved = await waitFor(async () => ((await camOf(page)).tx - cam0.tx) * sign > 60, 4000, 50)
      const cam1 = await camOf(page), r1 = await rect(page.locator(item(c1)))
      check(`${label} 가장자리에 머물면 카메라가 ${sign > 0 ? '오른쪽' : '왼쪽'}으로 탁자를 옮김`, !!moved && Math.sign(cam1.tx - cam0.tx) === sign && Math.sign(r1.x - r0.x) === sign && Math.abs(cam1.s - cam0.s) < 0.001, { cam0, cam1, r0: r0.x, r1: r1.x })
      await cancel()
      check(`${label}: 주소의 cam도 따라 바뀜`, await waitFor(async () => {
        const tx = Number(new URL(page.url()).searchParams.get('cam')?.split(',')[0])
        return Math.sign(tx) === sign && Math.abs(tx) > 60
      }, 3000), new URL(page.url()).searchParams.get('cam'))
    }
    await openC1()
    const cam0 = await camOf(page)
    await dragTo(page, await center(cell(c1, ids.d1)), { x: 700, y: 600 })
    await sleep(700)
    check('가장자리가 아니면 카메라 그대로', Math.abs((await camOf(page)).tx - cam0.tx) < 0.5 && Math.abs((await camOf(page)).ty - cam0.ty) < 0.5)
    await cancel()
    await sleep(300)
    check('Esc 취소 = 새 카드 안 생김', (await cardsOf(hash)).length === n, (await cardsOf(hash)).length)
  })

  await step('폴더 목록 끝(32px 안) = 자동 스크롤', async () => {
    const long = await mk('FOLDER', 'dg-long')
    nodes.push(long)
    const first = []
    for (let i = 1; i <= 40; i++) first.push(await mk('FOLDER', `L${String(i).padStart(2, '0')}`, { parent: long }))
    const h = await newBoard('f4-drag-long')
    hashes.push(h)
    await parkRoot(h)
    const lc = (await openCard(h, { kind: 'folder', nodeId: long }, { x: 120, y: 80, w: 480, h: 360 })).id
    await goBoard(page, h, '0,0,1', [lc])
    const sc = page.locator(`${item(lc)} [data-board-scroll]`)
    await cell(lc, first[0]).waitFor()
    await tapSelect(page, lc)
    const top0 = () => sc.evaluate((e) => e.scrollTop)
    const before = await kidNames(long)
    const r = await rect(sc)
    const cam0 = await camOf(page)
    await dragTo(page, await center(cell(lc, first[0])), { x: r.x + r.w / 2, y: r.y + r.h - 8 })
    const a = await waitFor(async () => (await top0()) > 40 && (await top0()), 15000, 50)
    const t0 = Date.now()
    const b = await waitFor(async () => (await top0()) > a + 40 && (await top0()), 15000, 50)
    if (b) info(`폴더 목록(40칸) 자동 스크롤 속도 약 ${Math.round((b - a) / ((Date.now() - t0) / 1000))}px/s (개발 빌드)`)
    check('아래 끝에 머물면 목록이 아래로 계속 스크롤', !!a && !!b, { a, b, now: await top0() })
    await page.mouse.move(r.x + r.w / 2, r.y + r.h / 2, { steps: 3 })
    // 멈춘 값이 목록 끝이면 "끝까지 가서 멈춘 것"이라 통과로 치지 않음
    const max = await sc.evaluate((e) => e.scrollHeight - e.clientHeight)
    const still = await waitFor(async () => {
      const v = await top0()
      await sleep(500)
      return (await top0()) === v && v
    }, 5000)
    check('끝에서 벗어나면 스크롤 멈춤', !!still && still < max - 20, { still, max, now: await top0() })
    await page.mouse.move(r.x + r.w / 2, r.y + 8, { steps: 3 })
    check('위 끝에 머물면 위로 스크롤', await waitFor(async () => (await top0()) < still - 40, 15000, 50), { still, now: await top0() })
    check('목록 스크롤 중에는 카메라 그대로', Math.abs((await camOf(page)).ty - cam0.ty) < 0.5, { cam0, now: await camOf(page) })
    await cancel()
    await sleep(500)
    check('Esc 취소 = 순서 그대로', (await kidNames(long)).join() === before.join())
  })

  // ===== 장비 =====
  const dev = await mk('FOLDER', 'dg-dev', { dev: MAIN })
  nodes.push(dev)
  const A = T.fx.dragA, B = T.fx.dragB
  const hasVideo = !!T.fx.videos.mp4
  if (hasVideo) copyFileSync(T.fx.videos.mp4, join(A, 'vid.mp4'))
  const dh = await newBoard('f4-drag-device')
  hashes.push(dh)
  await parkRoot(dh)
  const da = (await openCard(dh, { kind: 'device', nodeId: dev, instance: T.inst, path: A }, { x: 24, y: 24, w: 480, h: 360 })).id
  const db = (await openCard(dh, { kind: 'device', nodeId: dev, instance: T.inst, path: B }, { x: 528, y: 24, w: 480, h: 360 })).id
  const entry = (card, name, pg = page) => pg.locator(`${item(card)} [data-entry-path$="/${name}"]`)
  const entries = (card, pg = page) => pg.locator(`${item(card)} [data-entry-path]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-entry-path').split('/').pop()))
  const list = (card, pg = page) => pg.locator(`${item(card)} [data-device-list]`)
  // 새 카드를 지우고 A·B만
  const only = async () => {
    for (const c of await cardsOf(dh)) if (![da, db].includes(c.id) && c.kind !== 'root') await api('DELETE', `/cards/${c.id}`)
  }
  const openD = async (pg = page, touch = false) => {
    await goBoard(pg, dh, '0,0,1', [da, db])
    await entry(da, 'hello.txt', pg).waitFor()
    await pg.locator(`${item(db)} [data-dir-cell], ${item(db)} [data-list-empty]`).first().waitFor()
    await tapSelect(pg, da, { touch }) // TF: 끌기·길게 누르기 출발 카드를 먼저 고름
  }

  await step('장비: 다른 장비 카드 폴더로 보내기(copyTo)', async () => {
    await openD()
    await dragTo(page, await center(entry(da, 'hello.txt')), await center(list(db), 0.5, 0.7))
    check('칩 "→ b(으)로 보내기"', await waitFor(async () => (await chipTo(page)) === '→ b(으)로 보내기', 3000), await chipText(page))
    await look(page, 'drag-chip-send')
    await drop()
    check('받는 카드에 파일, 내용 일치, 원본 남음', await waitFor(async () => (await entries(db)).includes('hello.txt') && readFileSync(join(B, 'hello.txt'), 'utf8') === 'drag me\n' && existsSync(join(A, 'hello.txt')), 15000), await entries(db))
  })

  await step('장비: 같은 카드 안·섞인 놓기는 막힘(끌기-Q3)', async () => {
    await openD()
    const n = (await cardsOf(dh)).length
    await dragTo(page, await center(entry(da, 'pic.png')), await center(list(da), 0.8, 0.8))
    check('같은 카드 안 = 놓을 글 없음', (await chip(page).count()) === 1 && (await chipTo(page)) === '', await chipText(page))
    await drop()
    // 폴더 칸 -> 장비 카드, 장비 칸 -> 폴더 카드 = 막음
    const fc = (await openCard(dh, { kind: 'folder', nodeId: top }, { x: 24, y: 408, w: 704, h: 360 })).id
    await goBoard(page, dh, '0,0,1', [da, db, fc])
    await entry(da, 'hello.txt').waitFor()
    await cell(fc, ids.d1).waitFor()
    const before = await kidNames(top), onDisk = await entries(da)
    await tapSelect(page, fc)
    await dragTo(page, await center(cell(fc, ids.d1)), await center(list(db), 0.5, 0.7))
    check('폴더 칸 -> 장비 카드 = 놓을 글 없음', (await chip(page).count()) === 1 && (await chipTo(page)) === '', await chipText(page))
    await drop()
    await tapSelect(page, da)
    await dragTo(page, await center(entry(da, 'pic.png')), await center(page.locator(`${item(fc)} [data-board-scroll]`), 0.5, 0.8))
    check('장비 칸 -> 폴더 카드 = 놓을 글 없음', (await chip(page).count()) === 1 && (await chipTo(page)) === '', await chipText(page))
    await drop()
    await sleep(1000)
    check('막힌 놓기 뒤 아무 변화 없음', (await kidNames(top)).join() === before.join() && (await entries(da)).join() === onDisk.join() && !existsSync(join(B, 'pic.png')) && (await cardsOf(dh)).length === n + 1)
    await api('DELETE', `/cards/${fc}`)
  })

  await step('장비: 디렉토리·이미지·영상을 빈 곳 = 새 카드', async () => {
    const cases = [
      ['sub', 'device', '디렉토리 -> 장비 카드'],
      ['pic.png', 'image', '이미지 -> 이미지 카드'],
      ...(hasVideo ? [['vid.mp4', 'video', '영상 -> 영상 카드']] : []),
    ]
    for (const [name, kind, label] of cases) {
      await only()
      await openD()
      await dragTo(page, await center(entry(da, name)), { x: 200, y: 560 })
      const to = await chipTo(page)
      await drop()
      const made = await waitFor(async () => (await cardsOf(dh)).find((c) => c.kind === kind && ![da, db].includes(c.id)), 8000)
      check(`${label}(칩 "→ 새 카드로 열기", 부모 = 출발 카드)`, to === '→ 새 카드로 열기' && made && made.path === join(A, name) && made.parentId === da, { to, made })
    }
    await only()
    await openD()
    const n = (await cardsOf(dh)).length
    await dragTo(page, await center(entry(da, 'hello.txt')), { x: 200, y: 560 })
    check('그 밖 파일은 빈 곳에 못 놓음', (await chipTo(page)) === '', await chipText(page))
    await drop()
    await sleep(600)
    check('그 밖 파일 놓아도 새 카드 없음', (await cardsOf(dh)).length === n)
  })

  await step('장비 목록 끝 = 자동 스크롤', async () => {
    const h = await newBoard('f4-drag-many')
    hashes.push(h)
    await parkRoot(h)
    const mc = (await openCard(h, { kind: 'device', nodeId: dev, instance: T.inst, path: T.fx.many }, { x: 120, y: 80, w: 480, h: 360 })).id
    await goBoard(page, h, '0,0,1', [mc])
    const sc = list(mc)
    await entry(mc, 'f001.txt').waitFor()
    await tapSelect(page, mc)
    const r = await rect(sc)
    await dragTo(page, await center(entry(mc, 'f001.txt')), { x: r.x + r.w / 2, y: r.y + r.h - 8 })
    // 속도는 약속에 없어 "계속 늘어남"만 판정(항목이 많으면 느려짐 -> 속도를 알림으로 남김)
    const topNow = () => sc.evaluate((e) => e.scrollTop)
    const a = await waitFor(async () => (await topNow()) > 0 && (await topNow()), 15000, 50)
    const t0 = Date.now(), s0 = await topNow()
    const b = await waitFor(async () => (await topNow()) > s0 + 40 && (await topNow()), 15000, 50)
    check('장비 목록 아래 끝에 머물면 계속 스크롤', !!a && !!b, { a, b, now: await topNow() })
    await sleep(1000)
    info(`장비 목록(500칸) 자동 스크롤 속도 약 ${Math.round(((await topNow()) - s0) / ((Date.now() - t0) / 1000))}px/s (개발 빌드)`)
    await cancel()
  })

  // ===== 터치 =====
  await step('터치: 길게 눌러 끌어 보내기 / 길게 누르기만 = 체크', async () => {
    writeFileSync(join(A, 'touch.png'), png(40, 30))
    await only()
    const tp = await newPage({ viewport: VIEW, touch: true, who: 'drag-touch' })
    await openD(tp, true)
    await entry(da, 'touch.png', tp).waitFor()
    const touch = await touchOf(tp)
    const from = await center(entry(da, 'touch.png', tp)), to = await center(list(db, tp), 0.5, 0.8)
    await touch.start(from)
    check('길게 누르면 칸이 들림(커짐)', await waitFor(async () => (await entry(da, 'touch.png', tp).evaluate((e) => getComputedStyle(e).scale)) === '1.06', 3000), await entry(da, 'touch.png', tp).evaluate((e) => getComputedStyle(e).scale))
    check('들리기만 하면 아직 끌기 아님(칩 없음)', (await chip(tp).count()) === 0)
    for (let i = 1; i <= 15; i++) {
      await touch.move({ x: from.x + ((to.x - from.x) * i) / 15, y: from.y + ((to.y - from.y) * i) / 15 })
      await sleep(30)
    }
    check('8px 넘게 움직이면 끌기 + 칩 "→ b(으)로 보내기"', await waitFor(async () => (await chipTo(tp)) === '→ b(으)로 보내기', 3000), await chipText(tp))
    await touch.end()
    check('터치로 놓으면 받는 카드에 파일', await waitFor(async () => (await entries(db, tp)).includes('touch.png'), 15000), await entries(db, tp))
    check('터치 끌기 뒤 체크 안 됨', (await tp.locator(`${item(da)} [data-checked]`).count()) === 0)

    const cam0 = await camOf(tp)
    await touch.start(await center(entry(da, 'hello.txt', tp)))
    await sleep(750)
    await touch.end()
    check('길게 눌렀다 안 움직이고 뗌 = 체크(끌기 아님)', await waitFor(async () => (await tp.locator(`${item(da)} [data-checked]`).count()) === 1, 3000), await tp.locator(`${item(da)} [data-checked]`).count())
    await sleep(500)
    check('체크만 되고 칩·새 카드 없음, 카메라 그대로', (await chip(tp).count()) === 0 && (await cardsOf(dh)).length === 3 && Math.abs((await camOf(tp)).tx - cam0.tx) < 0.5)
    await tp.close()
    await page.bringToFront()
  })

  // ===== 끌기 사본(Ghost) =====
  await step('영상 카드를 끄는 동안 사본 = FrameCopy(copy 값)', async () => {
    if (!hasVideo) return skip('영상 카드 끌기 사본', '영상 파일 없음')
    const h = await newBoard('f4-drag-ghost')
    hashes.push(h)
    await parkRoot(h)
    const vc = (await openCard(h, { kind: 'video', nodeId: dev, instance: T.inst, path: join(A, 'vid.mp4') }, { x: 120, y: 80, w: 640, h: 400 })).id
    let fileReqs = 0
    page.on('request', (r) => {
      if (/\/file\?/.test(r.url()) && r.url().includes('vid.mp4')) fileReqs++
    })
    await goBoard(page, h, '0,0,1', [vc])
    const v = page.locator(`${item(vc)} video[data-video]`)
    await waitFor(async () => (await v.getAttribute('data-status')) === 'ok', 15000)
    await v.evaluate((e) => {
      e.muted = true
      e.__mark = 1
      return e.play()
    })
    await waitFor(async () => (await v.evaluate((e) => e.currentTime)) > 1, 8000)
    const stat = () =>
      page.evaluate(() => ({
        videos: document.querySelectorAll('video').length,
        playing: [...document.querySelectorAll('video')].filter((e) => !e.paused && !e.ended).length,
        canvas: [...document.querySelectorAll('canvas')].filter((e) => e.width === 320 && e.height === 240 && e.getBoundingClientRect().width > 0).length,
      }))
    const s0 = await stat()
    await sleep(800)
    const req0 = fileReqs
    const head = await rect(page.locator(`${item(vc)} [data-card-head]`))
    await page.mouse.move(head.x + 200, head.y + head.h / 2)
    await page.mouse.down()
    await page.mouse.move(head.x + 380, head.y + 140, { steps: 12 })
    const s1 = await waitFor(async () => {
      const s = await stat()
      return s.canvas === 1 && s
    }, 3000)
    await sleep(600)
    const s2 = await stat()
    const drawn = await page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].find((e) => e.width === 320)
      return !!c && c.getContext('2d').getImageData(0, 0, 320, 240).data.some((x, i) => i % 4 !== 3 && x > 40)
    })
    await look(page, 'drag-video-ghost')
    check('끄는 동안 사본 = 지금 장면 canvas 한 장(그림이 있음)', !!s1 && drawn, { s0, s1, drawn })
    check('끄는 동안 <video>는 하나, 재생 중인 것도 하나(두 번 재생 안 됨)', s2.videos === 1 && s2.playing === 1, { s0, s2 })
    check('끄는 동안 파일을 다시 안 읽음', fileReqs === req0, `${req0} -> ${fileReqs}`)
    const t1 = await v.evaluate((e) => e.currentTime)
    await page.mouse.up()
    await sleep(800)
    const after = await v.evaluate((e) => ({ t: e.currentTime, paused: e.paused, same: e.__mark === 1 }))
    const s3 = await stat()
    check('놓은 뒤 사본 사라지고 같은 <video>가 이어서 재생', s3.canvas === 0 && s3.videos === 1 && after.same && !after.paused && after.t >= t1, { s3, after, t1 })
  })

  // ===== 영상 카드 전송 줄 =====
  await step('영상 카드 전송 줄 = 그 카드로 시작한 전송만', async () => {
    writeFileSync(join(T.fx.view, 'broken2.mp4'), 'also not a video\n')
    const h = await newBoard('f4-drag-transfer')
    hashes.push(h)
    await parkRoot(h)
    const open = (name, x) => openCard(h, { kind: 'video', nodeId: dev, instance: T.inst, path: join(T.fx.view, name) }, { x, y: 40, w: 480, h: 360 })
    const v1 = (await open('broken.mp4', 24)).id, v2 = (await open('broken2.mp4', 528)).id
    const held = []
    await page.route('**/api/transfers/*/data*', (route) => (route.request().method() === 'GET' ? held.push(route) : route.continue()))
    await goBoard(page, h, '0,0,1', [v1, v2])
    const rows = (card) => page.locator(`${item(card)} [data-card-transfers] [data-transfer-row]`)
    const texts = (card) => rows(card).allInnerTexts().then((a) => a.map((t) => t.replace(/\s+/g, ' ')))
    const only1 = async (card, name) => {
      const t = await texts(card)
      return t.length === 1 && t[0].includes(name)
    }
    await page.locator(`${item(v1)} [data-act=download]`).click()
    check('첫 영상 카드에서 시작 = 첫 카드에만 줄', await waitFor(async () => (await only1(v1, 'broken.mp4')) && (await rows(v2).count()) === 0, 8000), { v1: await texts(v1), v2: await texts(v2) })
    check('줄 상태 = 진행', (await rows(v1).first().getAttribute('data-transfer-state')) === 'running')
    check('아래 줄 알약 진행 1', await waitFor(async () => (await page.locator('[data-transfer-running="1"]').count()) === 1, 3000))
    await page.locator(`${item(v2)} [data-act=download]`).click()
    check('둘째 카드에서 시작 = 각자 자기 줄 하나씩', await waitFor(async () => (await only1(v1, 'broken.mp4')) && (await only1(v2, 'broken2.mp4')), 8000), { v1: await texts(v1), v2: await texts(v2) })
    await look(page, 'drag-video-transfers')
    for (const card of [v1, v2]) await rows(card).locator('[data-act=abort]').click()
    check('중단하면 두 카드의 줄이 사라짐', await waitFor(async () => (await page.locator('[data-card-transfers]').count()) === 0, 8000))
    for (const r of held) await r.abort().catch(() => {})
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  await cleanup(hashes, nodes)
}
