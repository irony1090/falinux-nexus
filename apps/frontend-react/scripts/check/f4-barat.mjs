// F4 시험 묶음 barat: 경로 줄 위치(F7-7c, 설정 tileBarAt) — 폴더·장비 카드의 경로 줄이 아래일 때 자리·경계선·진행 막대·직접 입력 후보(위로)·폰.
// 계정 A의 설정을 API로 바꾸고(열린 화면은 push로 따라옴) 끝나면 top으로 되돌린다. SHOT_DIR=폴더 이면 눈으로 볼 스크린샷을 남김
import { join } from 'node:path'
import { MAIN } from './f4-env.mjs'
import {
  T, allow, check, cleanup, goBoard, info, item, mk, newBoard, newPage, openCard, parkRoot, patchCard, setFocus, sleep, step, waitFor, watch,
} from './f4-lib.mjs'

const snap = async (page, name) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `${name}.png`) }).catch(() => {})
}
const setAt = (value) => T.A.must('PUT', '/settings/tileBarAt', { value })
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol

// 카드 몸통의 네 상자: 머리 띠 · 경로 줄 상자(bar, 경계선) · 경로 줄(path) · 스크롤 몸통(body)
const geo = (page, id) =>
  page.locator(item(id)).evaluate((el) => {
    const r = (e) => {
      const b = e.getBoundingClientRect()
      return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) }
    }
    const root = el.querySelector('[data-bar-at]')
    const bar = root.firstElementChild
    const cs = getComputedStyle(bar)
    return {
      at: root.dataset.barAt, head: r(el.querySelector('[data-card-head]')), root: r(root), bar: r(bar), path: r(el.querySelector('[data-path-bar]')),
      body: r(root.querySelector(':scope > [data-board-scroll]')), bt: cs.borderTopWidth, bb: cs.borderBottomWidth,
    }
  })
const placedTop = (g) => g.at === 'top' && near(g.bar.y, g.root.y) && g.path.b <= g.body.y + 0.5 && near(g.body.b, g.root.b)
const placedBottom = (g) => g.at === 'bottom' && near(g.body.y, g.head.b) && g.path.y >= g.body.b - 0.5 && near(g.bar.b, g.root.b)

// 경로 직접 입력의 펼침 상자: 입력칸·머리 띠·카드와의 관계, 보이는 후보가 실제로 눌리는 자리인지
const drop = (page, id) =>
  page.locator(item(id)).evaluate((el) => {
    const r = (e) => {
      const b = e.getBoundingClientRect()
      return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) }
    }
    const pi = el.querySelector('[data-path-input]')
    const dd = pi?.children[1]
    if (!dd) return null
    const cands = [...dd.querySelectorAll('[data-path-cand]')]
    const scroller = cands[0]?.parentElement
    const view = scroller?.getBoundingClientRect()
    const inView = (c) => {
      const b = c.getBoundingClientRect()
      return b.top >= view.top - 0.5 && b.bottom <= view.bottom + 0.5
    }
    const hitAt = (c) => {
      const b = c.getBoundingClientRect()
      return [0.05, 0.5, 0.95].every((k) => {
        const h = document.elementFromPoint(b.x + Math.min(b.width * k, b.width - 2) + 1, b.y + b.height / 2)
        return !!h && c.contains(h)
      })
    }
    const vis = cands.filter(inView)
    const hl = cands.findIndex((c) => getComputedStyle(c).backgroundColor !== 'rgba(0, 0, 0, 0)')
    const scrolled = []
    for (let e = pi; e && e !== el.parentElement; e = e.parentElement) if (e.scrollTop) scrolled.push({ tag: e.tagName, top: e.scrollTop })
    return {
      dd: r(dd), input: r(pi.firstElementChild), head: r(el.querySelector('[data-card-head]')), card: r(el), n: cands.length, vis: vis.length, hit: vis.filter(hitAt).length,
      labels: cands.map((c) => c.dataset.pathCand), hl, hlShown: hl >= 0 && inView(cands[hl]) && hitAt(cands[hl]), scrollable: !!scroller && scroller.scrollHeight > scroller.clientHeight + 1,
      scrolled, vw: innerWidth, vh: innerHeight,
    }
  })
const above = (v) => !!v && v.dd.b <= v.input.y + 0.5
const below = (v) => !!v && v.dd.y >= v.input.b - 0.5
const onScreen = (v) => !!v && v.dd.x >= 0 && v.dd.y >= 0 && v.dd.r <= v.vw + 0.5 && v.dd.b <= v.vh + 0.5
const inCard = (v) => !!v && v.dd.y >= v.head.b - 0.5 && v.dd.b <= v.card.b + 0.5
const brief = (v) => v && { dd: v.dd, input: v.input, headB: v.head.b, cardB: v.card.b, n: v.n, vis: v.vis, hit: v.hit, hl: v.hl, scrolled: v.scrolled }

const crumbs = async (page, id) => (await page.locator(`${item(id)} [data-crumbs]`).innerText()).replace(/\s+/g, '')
const cur = async (page, id) => (await page.locator(`${item(id)} [data-crumbs] [data-cur]`).first().innerText()).trim()
// 경로 줄 빈 곳(경로 조각 바로 오른쪽)을 눌러 직접 입력을 연다
async function openInput(page, id, tap = false) {
  const box = await page.locator(`${item(id)} [data-crumbs]`).boundingBox()
  const at = [box.x + box.width + 8, box.y + box.height / 2]
  if (tap) await page.touchscreen.tap(...at)
  else await page.mouse.click(...at)
  const input = page.locator(`${item(id)} [data-path-input] input`)
  await input.waitFor()
  return input
}
// 글자를 넣고 후보가 올 때까지
async function typed(page, id, input, text, min = 1) {
  await input.fill(text)
  await waitFor(async () => ((await drop(page, id))?.n ?? 0) >= min, 6000)
  await sleep(150)
  return drop(page, id)
}

// go 요청을 늦춰 진행 막대가 떠 있는 동안 자리를 잰다
async function busyAt(page, id, act) {
  await page.route('**/api/cards/*/go', async (route) => {
    await sleep(1500)
    await route.continue().catch(() => {})
  })
  await act()
  let v = null
  if (await waitFor(() => page.locator(`${item(id)} [data-card-busy]`).count(), 3000, 30)) {
    v = await page.locator(item(id)).evaluate((el) => {
      const busy = el.querySelector('[data-card-busy]')
      const b = busy.getBoundingClientRect()
      const bar = el.querySelector('[data-bar-at]').firstElementChild.getBoundingClientRect()
      const h = document.elementFromPoint(b.x + 6, b.y + 1)
      return { y: b.y, b: b.bottom, barY: bar.y, barB: bar.bottom, shown: !!h && busy.contains(h) }
    })
  }
  await sleep(1700)
  await page.unroute('**/api/cards/*/go')
  return v
}

export async function gBarat() {
  allow(/status of (400|403|404)|status of 502/) // 없는 경로 입력
  const hashes = [], nodes = []
  const WORK = T.fx.work
  await setAt('top')
  const X = await mk('FOLDER', 'ba-X', { dev: MAIN })
  nodes.push(X)
  const many = await mk('FOLDER', 'ba-many', { parent: X })
  for (let i = 1; i <= 14; i++) await mk('FOLDER', `m${String(i).padStart(2, '0')}`, { parent: many })
  await mk('FOLDER', 'ba-s1', { parent: X })
  await mk('FOLDER', 'ba-s2', { parent: X })

  const hash = await newBoard('f4-barat')
  hashes.push(hash)
  await parkRoot(hash, -640, 0)
  const FOLDER = { x: 0, y: 64, w: 480, h: 432 }
  const f = (await openCard(hash, { kind: 'folder', nodeId: X }, FOLDER)).id
  const d = (await openCard(hash, { kind: 'device', nodeId: X, instance: T.inst, path: WORK }, { x: 512, y: 64, w: 720, h: 512 })).id

  const page = await newPage({ who: 'barat' })
  const card = (id) => page.locator(item(id))
  const cell = (name) => card(f).locator('[data-node-id]').filter({ has: page.getByText(name, { exact: true }) })
  const entry = (name) => card(d).locator(`[data-entry-path="${join(WORK, name)}"]`)
  const home = `기본/ba-X`
  const away = () => page.mouse.move(1400, 880)

  try {
    await step('위(처음 값)', async () => {
      await goBoard(page, hash, '0,0,1', [f, d])
      await card(f).locator('[data-folder-list] [data-node-id]').first().waitFor()
      await entry('hello.txt').waitFor()
      for (const [id, name] of [[f, '폴더'], [d, '장비']]) {
        const g = await geo(page, id)
        check(`${name} 카드: 경로 줄이 몸통 위 · 경계선은 아래쪽`, placedTop(g) && g.bb === '1px' && g.bt === '0px', g)
      }
      const b = await busyAt(page, f, () => cell('ba-s1').dblclick())
      check('위: 진행 막대 = 경로 줄 상자 아래 끝', !!b && near(b.b, b.barB) && b.shown, b)
      await card(f).locator('[data-nav=back]').click()
      await waitFor(async () => (await crumbs(page, f)) === home)
    })

    await step('아래로 바꿈(열린 화면에 push)', async () => {
      await page.evaluate(() => void (window.__mark = 1))
      await setAt('bottom')
      check('새로고침 없이 두 카드 모두 data-bar-at=bottom', await waitFor(async () => (await geo(page, f)).at === 'bottom' && (await geo(page, d)).at === 'bottom' && (await page.evaluate(() => window.__mark === 1))))
      await sleep(300)
      for (const [id, name] of [[f, '폴더'], [d, '장비']]) {
        const g = await geo(page, id)
        check(`${name} 카드: 경로 줄이 몸통 아래(카드 바닥)`, placedBottom(g), g)
        check(`${name} 카드: 경계선은 경로 줄 위쪽`, g.bt === '1px' && g.bb === '0px', g)
      }
      await snap(page, 'barat-cards-bottom')
    })

    await step('아래: 진행 막대 자리', async () => {
      for (const [id, name, act] of [[f, '폴더', () => cell('ba-s1').dblclick()], [d, '장비', () => entry('sub').dblclick()]]) {
        const b = await busyAt(page, id, act)
        check(`${name} 카드: 진행 막대 = 경로 줄 상자 위 끝(보임)`, !!b && near(b.y, b.barY) && b.shown, b)
        await card(id).locator('[data-nav=back]').click()
        await sleep(400)
      }
    })

    await step('아래: 칸 들어가기·뒤로·앞으로·경로 조각', async () => {
      await waitFor(async () => (await crumbs(page, f)) === home)
      await cell('ba-s2').dblclick()
      check('칸 두 번 누름 = 들어감', await waitFor(async () => (await crumbs(page, f)) === `${home}/ba-s2`), await crumbs(page, f))
      await card(f).locator('[data-nav=back]').click()
      check('뒤로', await waitFor(async () => (await crumbs(page, f)) === home), await crumbs(page, f))
      await card(f).locator('[data-nav=fwd]').click()
      check('앞으로', await waitFor(async () => (await crumbs(page, f)) === `${home}/ba-s2`), await crumbs(page, f))
      await card(f).locator('[data-crumbs] button[title="ba-X"]').click()
      check('경로 조각 누름', await waitFor(async () => (await crumbs(page, f)) === home), await crumbs(page, f))
    })

    await step('아래: 폴더 카드 직접 입력', async () => {
      let input = await openInput(page, f)
      check('경로 줄 빈 곳 = 직접 입력, 초기값 = 지금 경로', (await input.inputValue()) === home, await input.inputValue())
      const g = await geo(page, f)
      check('입력 중에도 경로 줄은 아래', placedBottom(g), g)
      let v = await typed(page, f, input, `${home}/`, 3)
      check('후보 목록이 입력칸 위', above(v), brief(v))
      check('후보 목록이 화면 안 · 카드 안(머리 띠에 안 잘림)', onScreen(v) && inCard(v), brief(v))
      check('보이는 후보가 모두 눌리는 자리(칸·단추에 안 가림)', !!v && v.vis >= 3 && v.hit === v.vis, brief(v))
      await snap(page, 'barat-cands-up')
      const [first, second] = v.labels
      await input.press('ArrowDown')
      const h0 = (await drop(page, f)).hl
      await input.press('ArrowDown')
      const h1 = (await drop(page, f)).hl
      await input.press('ArrowUp')
      const h2 = (await drop(page, f)).hl
      check('↓↓↑ 강조 = 0 -> 1 -> 0(위일 때와 같음)', h0 === 0 && h1 === 1 && h2 === 0, [h0, h1, h2, second])
      await input.press('Enter')
      check('Enter = 고른 후보를 채움', await waitFor(async () => (await input.inputValue()) === `${home}/${first}/`), await input.inputValue())
      await input.press('Enter')
      check('다시 Enter = 이동', await waitFor(async () => (await crumbs(page, f)) === `${home}/${first}`), await crumbs(page, f))
      check('이동 뒤 입력칸 닫힘 · 경로 줄 아래 그대로', (await card(f).locator('[data-path-input]').count()) === 0 && placedBottom(await geo(page, f)))
      await card(f).locator('[data-nav=back]').click()
      await waitFor(async () => (await crumbs(page, f)) === home)

      await cell('ba-s1').click()
      await page.keyboard.press('Control+l')
      input = card(f).locator('[data-path-input] input')
      check('고른 카드에서 Ctrl+L = 직접 입력', await waitFor(async () => (await input.count()) === 1))
      await input.fill('기본/ba-없음')
      await sleep(400)
      await input.press('Enter')
      check('잘못된 경로 = 오류 글, 입력 유지', await waitFor(async () => (await card(f).locator('[data-path-bar]').innerText()).includes('폴더가 없습니다') && (await input.count()) === 1))
      const err = await card(f).locator('[data-path-input]').evaluate((pi) => {
        const e = pi.children[1]?.firstElementChild
        if (!e) return null
        const b = e.getBoundingClientRect()
        const h = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
        return { b: b.bottom, inputY: pi.firstElementChild.getBoundingClientRect().y, shown: !!h && e.contains(h), text: e.textContent }
      })
      check('오류 글이 입력칸 위에 보임', !!err && err.b <= err.inputY + 0.5 && err.shown, err)
      await input.press('Escape')
      check('Esc = 닫기', await waitFor(async () => (await input.count()) === 0))

      input = await openInput(page, f)
      v = await typed(page, f, input, `${home}/`, 3)
      await card(f).locator('[data-path-cand="ba-s2"]').click()
      check('후보 마우스 누름 = 채움, 입력칸 유지·포커스', await waitFor(async () => (await input.count()) === 1 && (await input.inputValue()) === `${home}/ba-s2/` && (await input.evaluate((e) => e === document.activeElement))), await input.inputValue().catch(() => '닫힘'))
      await typed(page, f, input, `${home}/ba-m`)
      await input.press('Tab')
      check('Tab 완성 = 구분자까지', await waitFor(async () => (await input.inputValue()) === `${home}/ba-many/`), await input.inputValue())
      await away()
      await page.mouse.click(1400, 700) // 빈 바탕(880은 아래 알림·계정 알약이라 메뉴가 열림)
      check('바깥 누름 = 닫기', await waitFor(async () => (await card(f).locator('[data-path-input]').count()) === 0))
    })

    await step('아래: 후보가 많을 때', async () => {
      const input = await openInput(page, f)
      await away()
      let v = await typed(page, f, input, `${home}/ba-many/`, 14)
      check('14개: 위로 펼침 · 카드 안 · 안에서 스크롤', v.n === 14 && above(v) && inCard(v) && v.scrollable && v.hit === v.vis, brief(v))
      const before = await geo(page, f)
      const bad = []
      for (let i = 0; i < 14; i++) {
        await input.press('ArrowDown')
        await sleep(60)
        v = await drop(page, f)
        if (v.hl !== i || !v.hlShown) bad.push([i, v.hl, v.hlShown])
      }
      check('↓로 끝까지: 강조한 후보가 늘 보임', bad.length === 0, bad)
      const after = await geo(page, f)
      check('후보를 옮겨도 카드 안은 밀리지 않음', JSON.stringify(before) === JSON.stringify(after) && v.scrolled.length === 0, { before: before.path, after: after.path, scrolled: v.scrolled })
      await typed(page, f, input, `${home}/ba-many/m`, 14)
      await input.press('ArrowUp')
      await sleep(80)
      v = await drop(page, f)
      check('강조 없을 때 ↑ = 마지막 후보(보임)', v.hl === v.n - 1 && v.hlShown, brief(v))
      // 오류 줄이 목록 위에 있을 때 ↓ 끝 -> ↑ 처음: 강조가 오류 줄 높이만큼 어긋나지 않음(시험-F7-7-3)
      await typed(page, f, input, `${home}/ba-many/`, 14) // 같은 글자를 다시 채우면 강조가 안 풀려 Enter가 후보를 고름
      await typed(page, f, input, `${home}/ba-many/m`, 14)
      await input.press('Enter')
      check('없는 폴더 Enter = 오류 줄 + 후보 유지', await waitFor(async () => (await card(f).locator('[data-path-bar]').innerText()).includes('폴더가 없습니다') && (await drop(page, f))?.n === 14))
      const badErr = []
      for (let i = 0; i < 14; i++) {
        await input.press('ArrowDown')
        await sleep(60)
        v = await drop(page, f)
        if (v.hl !== i || !v.hlShown) badErr.push(['down', i, v.hl])
      }
      for (let i = 12; i >= 0; i--) {
        await input.press('ArrowUp')
        await sleep(60)
        v = await drop(page, f)
        if (v.hl !== i || !v.hlShown) badErr.push(['up', i, v.hl])
      }
      check('오류 줄 있을 때 ↓ 끝 -> ↑ 처음: 강조한 후보가 늘 보임', badErr.length === 0, badErr)
      await input.press('Escape')
    })

    await step('아래: 장비 카드 직접 입력', async () => {
      let input = await openInput(page, d)
      await away()
      const v = await typed(page, d, input, `${WORK}/`, 3)
      check('장비: 후보가 입력칸 위 · 화면 안 · 카드 안', above(v) && onScreen(v) && inCard(v), brief(v))
      check('장비: 보이는 후보가 모두 눌리는 자리', v.vis >= 3 && v.hit === v.vis, brief(v))
      await snap(page, 'barat-device-cands-up')
      await card(d).locator('[data-path-cand="sub"]').click()
      check('장비: 후보 누름 = 채움', await waitFor(async () => (await input.inputValue()) === `${WORK}/sub/`), await input.inputValue())
      await sleep(400)
      await input.press('Enter')
      check('장비: Enter = 이동', await waitFor(async () => (await cur(page, d)) === 'sub' && (await entry('sub/inner.txt').count()) === 1), await cur(page, d))
      await card(d).locator('[data-nav=back]').click()
      check('장비: 뒤로', await waitFor(async () => (await cur(page, d)) === 'work'))
      await card(d).locator('[data-nav=fwd]').click()
      check('장비: 앞으로', await waitFor(async () => (await cur(page, d)) === 'sub'))
      await card(d).locator('[data-nav=back]').click()
      await waitFor(async () => (await cur(page, d)) === 'work')
      await card(d).locator('[data-card-head]').click({ position: { x: 150, y: 16 } })
      await page.keyboard.press('Control+l')
      input = card(d).locator('[data-path-input] input')
      check('장비: Ctrl+L', await waitFor(async () => (await input.count()) === 1))
      await input.fill(join(WORK, 'nope'))
      await sleep(300)
      await input.press('Enter')
      await sleep(900)
      check('장비: 없는 경로 = 입력칸에 남음 · 경로 줄 아래 그대로', (await input.count()) === 1 && placedBottom(await geo(page, d)))
      await input.press('Escape')
    })

    // 약속 밖: 낮은 카드에서 후보 목록(최대 240px)이 카드를 넘을 때. 값만 남김(아래·위 비교)
    const small = async (label) => {
      await patchCard(f, { h: 240 })
      await sleep(600)
      const input = await openInput(page, f)
      await away()
      const v = await typed(page, f, input, `${home}/ba-many/`, 14)
      const over = label === '아래' ? v.head.b - v.dd.y : v.dd.b - v.card.b
      const hidden = []
      let last
      for (let i = 0; i < 14; i++) {
        await input.press('ArrowDown')
        await sleep(60)
        last = await drop(page, f)
        if (!last.hlShown) hidden.push(i)
      }
      const g = await geo(page, f)
      info(`낮은 카드(480x240) ${label}: 목록이 카드 ${label === '아래' ? '머리 띠 위' : '바닥 아래'}로 ${over.toFixed(0)}px 넘침 · 펼친 직후 보이는 ${v.vis}개 중 눌리는 ${v.hit}개 · ↓ 14번 중 강조가 안 보인 순번 ${JSON.stringify(hidden)} · 밀린 상자 ${JSON.stringify(last.scrolled)} · 경로 줄 y ${g.path.y}(카드 ${last.card.y}~${last.card.b})`)
      await snap(page, `barat-small-${label === '아래' ? 'bottom' : 'top'}`)
      await input.press('Escape')
      await sleep(200)
      const closed = await geo(page, f)
      info(`낮은 카드 ${label}: 닫은 뒤 경로 줄 y ${closed.path.y} · 몸통 ${closed.body.y}~${closed.body.b} · 머리 띠 바닥 ${closed.head.b}`)
      await patchCard(f, { h: FOLDER.h })
      await goBoard(page, hash, '0,0,1', [f, d]) // 밀린 상태가 남지 않게 새로 엶
      await card(f).locator('[data-folder-list] [data-node-id]').first().waitFor()
      return { over, hidden }
    }
    await step('낮은 카드(아래)', () => small('아래'))

    await step('폰(390x844): 아래', async () => {
      const h2 = await newBoard('f4-barat-phone')
      hashes.push(h2)
      await parkRoot(h2, -640, 0)
      const pf = (await openCard(h2, { kind: 'folder', nodeId: X }, { x: 0, y: 64, w: 384, h: 560 })).id
      const ctx = await T.browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: T.state })
      try {
        const m = watch(await ctx.newPage(), 'barat-phone')
        await goBoard(m, h2, '0,0,1', [pf])
        await m.locator(`${item(pf)} [data-folder-list] [data-node-id]`).first().waitFor()
        const g = await geo(m, pf)
        check('폰: 경로 줄이 몸통 아래 · 화면 안', placedBottom(g) && g.path.x >= 0 && g.path.r <= 390 && g.path.b <= 844, g)
        await snap(m, 'barat-phone-bottom')
        const input = await openInput(m, pf, true)
        const v = await typed(m, pf, input, `${home}/`, 3)
        check('폰: 후보가 입력칸 위 · 화면 안 · 눌리는 자리', above(v) && onScreen(v) && inCard(v) && v.hit === v.vis && v.vis >= 3, brief(v))
        await snap(m, 'barat-phone-cands')
        const box = await m.locator(`${item(pf)} [data-path-cand="ba-s2"]`).boundingBox()
        await m.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
        check('폰: 후보 누름 = 채움, 입력칸 유지', await waitFor(async () => (await input.count()) === 1 && (await input.inputValue()) === `${home}/ba-s2/`))
        await sleep(400)
        await input.press('Enter')
        check('폰: Enter = 이동, 경로 줄 아래 그대로', await waitFor(async () => (await crumbs(m, pf)) === `${home}/ba-s2` && placedBottom(await geo(m, pf))), await crumbs(m, pf))
      } finally {
        await ctx.close()
        setFocus(page)
        await page.bringToFront()
      }
    })

    await step('위로 되돌림', async () => {
      await goBoard(page, hash, '0,0,1', [f, d])
      await card(f).locator('[data-folder-list] [data-node-id]').first().waitFor()
      await entry('hello.txt').waitFor()
      check('(전제) 아래', (await geo(page, f)).at === 'bottom' && (await geo(page, d)).at === 'bottom')
      await setAt('top')
      check('push로 두 카드 모두 위', await waitFor(async () => (await geo(page, f)).at === 'top' && (await geo(page, d)).at === 'top'))
      await sleep(300)
      for (const [id, name, path] of [[f, '폴더', `${home}/`], [d, '장비', `${WORK}/`]]) {
        const g = await geo(page, id)
        check(`${name} 카드: 원래대로(경로 줄 위 · 경계선 아래쪽)`, placedTop(g) && g.bb === '1px' && g.bt === '0px', g)
        const input = await openInput(page, id)
        await away()
        const v = await typed(page, id, input, path, 3)
        check(`${name} 카드: 후보는 다시 입력칸 아래 · 화면 안`, below(v) && onScreen(v) && inCard(v) && v.hit === v.vis, brief(v))
        await input.press('Escape')
      }
    })
    await step('낮은 카드(위, 비교)', () => small('위'))
  } finally {
    await setAt('top').catch(() => {})
    await cleanup(hashes, nodes).catch((e) => info('정리 실패: ' + e.message))
  }
}
