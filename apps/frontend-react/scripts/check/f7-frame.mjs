// F7 시험 묶음 frame(F7-1(관리 탁자 틀)): 라우트·권한 · 주소 복원/쓰기 · 자리 · 이음선 · 닫기 · 끌기·크기 · 첫 클릭 · 이동 메뉴 · 단축키 · 카메라.
// 기준 = vault REF-react-rework-f7.md. 자리 값은 약속(오른쪽 -> 아래 -> 왼쪽 -> 위, 간격 32, 다 막히면 가장 오른쪽 카드의 오른쪽)으로 손계산해 적음
import {
  A, ADMIN_LISTS, ADMIN_T, APPDLG, LIST, LIST_KEYS, PC, WEB_URL, account, allVisible, allowStatus, attr, boardMenu, camOf, card, cardAt, check, clickAt, closeBoardMenu, dragBy, edges, encodeT, ensureDevices, expect, fit, go, headBlank, headPoint, info, item,
  keysOn, layout, look, near, newCtx, onTop, open, parentOf, pathOf, pickRow, rawT, rectOf, round, rs, sameCards, selectedKey, settle, sleep, step, textOf, waitFor, zIndexes, zoomOut,
} from './f7-lib.mjs'
import { altKey, fitCenter } from './lib.mjs'

const NAV = '[data-nav]'
const navNames = (page) => page.locator('[role="menu"] [data-nav]').evaluateAll((els) => els.map((e) => e.getAttribute('data-nav')))
const pagePill = (page) => page.locator('[aria-label="관리 페이지 고르기"]')
const accountPill = (page) => page.locator('[aria-label="계정"]')
const closeMenu = async (page) => {
  await page.keyboard.press('Escape')
  await page.waitForSelector('[role="menu"]', { state: 'detached' }).catch(() => {})
}
const row = (page, key, rowKey) => card(page, key).locator(`[data-row="${rowKey}"]`)
const visible = (r, v = PC.viewport) => !!r && r.x >= -1 && r.y >= -1 && r.x + r.w <= v.width + 1 && r.y + r.h <= v.height + 1

export async function gFrame() {
  const a = await account('a')
  const b = await account('b')
  await ensureDevices(a.uid, ['f7d1', 'f7d2', 'f7d3', 'f7d4', 'f7d5'])
  await ensureDevices(b.uid, ['f7bd1'])

  await step('로그인 안 함 -> 로그인 화면, 로그인하면 원래 주소로', async () => {
    const p = await open({ who: 'anon' })
    for (const path of ['/devices', '/admin', '/updater']) {
      await p.goto(WEB_URL + path)
      await p.waitForSelector('input[name=identification]')
      const u = new URL(p.url())
      check(`${path}: 로그인 안 함 -> /login?redirect=${path}`, u.pathname === '/login' && u.searchParams.get('redirect') === path, u.pathname + u.search)
    }
    await p.locator('input[name=identification]').fill(a.name)
    await p.locator('input[name=password]').fill('pw-1234-check')
    await p.getByRole('button', { name: '로그인', exact: true }).click()
    await expect('로그인하면 원래 주소(/updater)의 목록 카드로', async () => ({ path: pathOf(p), list: await card(p, 'list').count() }), (v) => v.path === '/updater' && v.list === 1, 15000)
  })

  await step('권한: 보통 회원 / 관리자', async () => {
    const m = await open({ state: b.state, who: 'member-b' })
    await go(m, '/devices', { cam: null })
    check('보통 회원: /devices 열림(내 장비)', pathOf(m) === '/devices' && (await attr(m.locator('[data-admin-page]'), 'data-admin-page')) === 'mine', pathOf(m))
    for (const path of ['/admin', '/updater']) {
      await m.goto(WEB_URL + path)
      await m.waitForSelector('[data-board-host]')
      await settle(m)
      check(`보통 회원: ${path} -> /(탁자)로`, pathOf(m) === '/' && (await m.locator('[data-admin-page]').count()) === 0 && (await m.locator('[data-card-kind=root]').count()) === 1, pathOf(m))
    }
    const ad = await open({ state: a.state, who: 'admin-a' })
    for (const [path, page] of [['/devices', 'mine'], ['/admin', 'admin'], ['/updater', 'updater']]) {
      await go(ad, path, { cam: null })
      check(`관리자: ${path} 열림(${page})`, pathOf(ad) === path && (await attr(ad.locator('[data-admin-page]'), 'data-admin-page')) === page, pathOf(ad))
      const want = page === 'admin' ? ADMIN_T : 'list@0_0_416_640'
      check(`${path}: 처음 주소 ?t= = ${page === 'admin' ? '목록 카드 넷(회원 말고는 접힘)' : '목록 카드 하나(0,0,416,640)'}`, rawT(ad) === want, rawT(ad))
      for (const k of page === 'admin' ? LIST_KEYS : ['list']) check(`${path}: 목록 카드(${k})에 닫기 버튼 없음`, (await card(ad, k).count()) === 1 && (await card(ad, k).locator('[data-card-head] [data-act="close"]').count()) === 0)
      check(`${path}: 축소 지도·배율 알약 있음`, (await ad.locator('[title="탁자 전체 — 눌러서 이동"]').count()) === 1 && (await ad.locator('[data-zoom-seg]').count()) === 1 && (await ad.locator('[data-cam-toggle]').count()) === 1)
    }
    await look(ad, 'frame-updater')
  })

  await step('권한: 초대 링크 손님', async () => {
    allowStatus(403, 404) // 손님이 `/`에서 회원 전용 요청을 하면 403
    const hash = (await A().must('POST', '/boards', { name: 'f7-guest' })).hash
    const zone = await A().must('POST', `/boards/${hash}/zones`, { name: '구역', x: 64, y: 64, w: 480, h: 320 })
    const link = await A().must('POST', `/zones/${zone.id}/invites`, { level: 10, expiresIn: 3600, allowGuest: true })
    const ctx = await newCtx()
    const r = await ctx.request.post(`${WEB_URL}/api/invites/${link.token}/accept`, { data: { guestName: 'f7손님' } })
    check('손님 만들기(초대 링크 수락)', r.status() === 200, r.status())
    const g = await open({ ctx, who: 'guest' })
    for (const path of ['/devices', '/admin', '/updater']) {
      await g.goto(WEB_URL + path)
      await g.waitForSelector('[data-board-host]', { timeout: 15000 })
      await settle(g)
      check(`손님: ${path} -> 탁자로(관리 탁자 아님)`, (pathOf(g) === '/' || pathOf(g).startsWith('/b/')) && (await g.locator('[data-admin-page]').count()) === 0, pathOf(g))
    }
    await accountPill(g).click()
    await g.locator('[role="menu"]').waitFor()
    check('손님 계정 메뉴: "계정"·관리 페이지 줄 없음', (await g.locator('[data-act="account"]').count()) === 0 && (await g.locator(`[role="menu"] ${NAV}`).count()) === 0, await textOf(g.locator('[role="menu"]')))
    await A().call('DELETE', `/boards/${hash}`)
  })

  await step('이동 메뉴(페이지 알약)·계정 알약 메뉴', async () => {
    const p = await open({ state: a.state, who: 'nav' })
    await go(p, '/devices', { cam: null })
    await pagePill(p).click()
    await p.locator('[role="menu"]').waitFor()
    check('관리자 페이지 알약 메뉴 = 탁자로·내 장비·관리자·업데이트', JSON.stringify(await navNames(p)) === '["desk","mine","admin","updater"]', await navNames(p))
    await p.locator('[role="menu"] [data-nav="admin"]').click()
    await expect('알약 메뉴 "관리자" -> /admin(목록 카드 넷, 탭 없음)', async () => ({ path: pathOf(p), cards: await Promise.all(LIST_KEYS.map((k) => card(p, k).count())), tabs: await p.locator('[data-board-item] [data-tab]').count() }), (v) => v.path === '/admin' && v.cards.join() === '1,1,1,1' && v.tabs === 0)
    await pagePill(p).click()
    await p.locator('[role="menu"] [data-nav="updater"]').click()
    await expect('알약 메뉴 "업데이트" -> /updater', async () => ({ path: pathOf(p), add: await card(p, 'list').locator('[data-act="add-device"]').count() }), (v) => v.path === '/updater' && v.add === 1)
    await pagePill(p).click()
    await p.locator('[role="menu"] [data-nav="mine"]').click()
    await expect('알약 메뉴 "내 장비" -> /devices', async () => pathOf(p), (v) => v === '/devices')
    await accountPill(p).click()
    await p.locator('[role="menu"]').waitFor()
    check('관리 탁자 계정 메뉴 = 계정 + 관리 페이지 줄 + 탁자로', (await p.locator('[data-act="account"]').count()) === 1 && JSON.stringify(await navNames(p)) === '["mine","admin","updater","desk"]', await navNames(p))
    await closeMenu(p)
    await pagePill(p).click()
    await p.locator('[role="menu"] [data-nav="desk"]').click()
    await expect('알약 메뉴 "탁자로" -> /', async () => ({ path: pathOf(p), root: await p.locator('[data-card-kind=root]').count() }), (v) => v.path === '/' && v.root === 1)
    await accountPill(p).click()
    await p.locator('[role="menu"]').waitFor()
    check('일반 탁자 계정 메뉴(관리자) = 계정 + 내 장비·관리자·업데이트(탁자로 없음)', (await p.locator('[data-act="account"]').count()) === 1 && JSON.stringify(await navNames(p)) === '["mine","admin","updater"]', await navNames(p))
    await p.locator('[role="menu"] [data-nav="admin"]').click()
    await expect('일반 탁자 계정 메뉴 "관리자" -> /admin', async () => pathOf(p), (v) => v === '/admin')

    const m = await open({ state: b.state, who: 'nav-member' })
    await go(m, '/devices', { cam: null })
    await pagePill(m).click()
    await m.locator('[role="menu"]').waitFor()
    check('보통 회원 페이지 알약 메뉴 = 탁자로·내 장비', JSON.stringify(await navNames(m)) === '["desk","mine"]', await navNames(m))
    await m.locator('[role="menu"] [data-nav="desk"]').click()
    await expect('보통 회원 탁자로', async () => pathOf(m), (v) => v === '/')
    await accountPill(m).click()
    await m.locator('[role="menu"]').waitFor()
    check('보통 회원 일반 탁자 계정 메뉴 = 계정 + 내 장비', (await m.locator('[data-act="account"]').count()) === 1 && JSON.stringify(await navNames(m)) === '["mine"]', await navNames(m))
    await closeMenu(m)
  })

  await step('주소 ?t= 복원·새로고침·주소 복사', async () => {
    const p = await open({ state: a.state, who: 'url' })
    const t = encodeT([...ADMIN_LISTS, ['new', 448, 0, 480, 432, 'list'], ['df4-chk', 448, 464, 480, 432, 'new']])
    await go(p, '/admin', { t, wait: ['list', 'new', 'df4-chk'] })
    const rects = [await rectOf(p, 'list'), await rectOf(p, 'new'), await rectOf(p, 'df4-chk')].map(round)
    check('주소로 카드 복원(cam 0,0,1에서 화면 자리 = 주소 자리)', JSON.stringify(rects.map(rs2)) === '["0,0,416,640","448,0,480,432","448,464,480,432"]', rects)
    check('이음선 = 목록->new, new->장비', JSON.stringify(await edges(p)) === JSON.stringify(['list>new', 'new>df4-chk']), await edges(p))
    check('복원한 주소는 그대로', rawT(p) === t, rawT(p))
    check('쌓임 = 주소 순서(뒤가 위)', await onTop(p, 'df4-chk'), await zIndexes(p))
    await look(p, 'frame-three')
    await p.reload()
    await p.waitForSelector(item('df4-chk'), { state: 'attached' })
    await settle(p)
    check('새로고침해도 같은 배치', rawT(p) === t && (await rectOf(p, 'new'))?.x === 448, rawT(p))
    const copy = await open({ state: a.state, who: 'url-copy' })
    await copy.goto(p.url())
    await copy.waitForSelector(item('df4-chk'), { state: 'attached', timeout: 15000 })
    await settle(copy)
    check('주소를 복사해 새 창에서 열어도 같은 배치', rawT(copy) === t && JSON.stringify(round(await rectOf(copy, 'df4-chk'))) === JSON.stringify({ x: 448, y: 464, w: 480, h: 432 }), { t: rawT(copy), r: await rectOf(copy, 'df4-chk') })
  })

  await step('주소의 잘못된 조각', async () => {
    allowStatus(404)
    const p = await open({ state: a.state, who: 'url-bad' })
    const bad = ['list@0_0_416_640', 'zz@0_0_100_100', 'new@a_b_c_d', `m${b.uid}@448_0_10_10@nothing`, 'df4-chk@960_0_480_432@zz', 'df4-chk@0_700_480_432', '%E0%A4%A@0_0_1_1', '@0_0_1_1', 'new@1_2_3'].join(',')
    await go(p, '/admin', { t: bad, wait: ['list', `m${b.uid}`, 'df4-chk'] })
    // 빠진 목록 카드(장비·페이지·환경 변수)는 접혀서 있는 목록 카드 아래에 붙고, 주소(쌓임)에서는 맨 앞
    const want = `ldev@0_672_416_640@@f,lpage@0_768_416_640@@f,lenv@0_864_560_640@@f,list@0_0_416_640,m${b.uid}@448_0_368_288,df4-chk@960_0_480_432`
    await expect('잘못된 조각·모르는 키·같은 키는 버리고, 작은 크기는 최소로, 틀린 부모는 비움', async () => rawT(p), (v) => v === want)
    check('버린 뒤 카드 = 목록 넷 + 둘', (await p.locator('[data-board-item]').count()) === 6, await p.locator('[data-board-item]').count())
    await go(p, '/admin', { t: 'new@448_0_480_432', wait: ['list', 'new'] })
    check('주소에 목록 카드가 없어도 (0,0)부터 넷이 늘 생김', rawT(p) === `${ADMIN_T},new@448_0_480_432`, rawT(p))
    await go(p, '/devices', { t: `list@0_0_416_640,m${a.uid}@448_0_480_432@list` })
    await expect('내 장비 페이지는 회원 카드 키를 버림', async () => rawT(p), (v) => v === 'list@0_0_416_640')
  })

  // 4방향 규칙은 화면 가운데가 연 곳(목록) 안일 때만. 밖이면 화면 가운데 쪽에 놓음(12-06 작업D, place.ts towardView) -> 목록을 화면 가운데에 두고 누름
  await step('새 카드 자리 = 오른쪽 -> 아래 -> 왼쪽 -> 위 -> 가장 오른쪽 옆', async () => {
    const p = await open({ state: a.state, who: 'place' })
    await go(p, '/devices')
    const want = [['df7d1', '448,0,480,432', '오른쪽'], ['df7d2', '0,672,480,432', '아래'], ['df7d3', '-512,0,480,432', '왼쪽'], ['df7d4', '0,-464,480,432', '위'], ['df7d5', '960,0,480,432', '4방향이 다 막히면 가장 오른쪽 카드의 오른쪽(겹침 없음)']]
    for (const [key, rect, where] of want) {
      await go(p, '/devices', { t: rawT(p), cam: '432,80,1' }) // 화면 가운데(640,400) = 목록 중심(208,320)
      await row(p, 'list', key).click()
      await waitFor(() => keysOn(p).includes(key))
      await settle(p)
      check(`${where} 자리 = ${rect} · 부모 = 목록`, rs(cardAt(p, key)) === rect && parentOf(p, key) === 'list', { got: rs(cardAt(p, key)), parent: parentOf(p, key) })
      check(`연 카드(${key})는 고른 카드 · 맨 위`, (await selectedKey(p)) === key && (await onTop(p, key)), { sel: await selectedKey(p), z: await zIndexes(p) })
      check(`연 카드(${key})는 화면 안으로 옴`, visible(await rectOf(p, key)), round(await rectOf(p, key)))
    }
    const all = layout(p)
    check('연 카드 다섯과 목록 카드가 서로 안 겹침(placeFree)', all.every((x, i) => all.slice(i + 1).every((y) => !(x.x < y.x + y.w && y.x < x.x + x.w && x.y < y.y + y.h && y.y < x.y + x.h))), all.map((c) => `${c.key} ${rs(c)}`))
    check('이음선 다섯(목록 -> 카드)', JSON.stringify(await edges(p)) === JSON.stringify(want.map(([k]) => `list>${k}`).sort()), await edges(p))
    check('열린 항목의 목록 줄 표시(data-open)', (await card(p, 'list').locator('[data-row][data-open]').count()) === 5, await card(p, 'list').locator('[data-row][data-open]').count())
    await look(p, 'frame-place')

    // 이미 열린 키 다시 열기
    const before = layout(p)
    check('(전제) df7d1은 맨 위가 아님', !(await onTop(p, 'df7d1')))
    await fit(p)
    await row(p, 'list', 'df7d1').click()
    await settle(p)
    const after = layout(p)
    check('이미 열린 키를 다시 열면 새로 안 만들고 맨 위로(주소 순서 끝)', after.length === before.length && after.at(-1).key === 'df7d1' && rs(cardAt(p, 'df7d1')) === '448,0,480,432', after.map((c) => c.key))
    check('다시 연 카드가 고른 카드 · 맨 위', (await selectedKey(p)) === 'df7d1' && (await onTop(p, 'df7d1')), { sel: await selectedKey(p), z: await zIndexes(p) })
  })

  await step('화면 밖 자리면 카메라가 따라감(배율 그대로)', async () => {
    const p = await open({ state: a.state, who: 'reveal' })
    // 창 900 + 최대 배율 1.25: 화면 가운데가 목록 안(360,320) -> 4방향 규칙, 왼쪽 자리(-512..-32)는 화면 밖
    await p.setViewportSize({ width: 900, height: 800 })
    await go(p, '/devices', { t: [LIST, ['df7d1', 448, 0, 480, 432, 'list'], ['df7d2', 0, 672, 480, 432, 'list']], cam: '0,0,1.25', wait: ['list', 'df7d1', 'df7d2'] })
    await row(p, 'list', 'df7d3').click() // 왼쪽 자리(-512,0) = 화면 밖
    await waitFor(() => keysOn(p).includes('df7d3'))
    await settle(p, 600)
    const k = await camOf(p), r = await rectOf(p, 'df7d3')
    check('왼쪽(화면 밖)에 연 카드가 보이게 카메라 이동, 배율 1.25 그대로', rs(cardAt(p, 'df7d3')) === '-512,0,480,432' && near(k.s, 1.25, 0.001) && visible(r, { width: 900, height: 800 }) && near(r.x, 24, 2), { cam: round(k), rect: round(r) })
  })

  await step('카드 안에서 연 카드 = 그 카드 옆 + 이음선 · 닫으면 자식은 연 곳의 연 곳으로', async () => {
    const p = await open({ state: a.state, who: 'child' })
    const user = `m${b.uid}`
    await go(p, '/admin', { t: [LIST, [user, 448, 0, 480, 528, 'list']], wait: ['list', user] })
    await row(p, user, 'df7bd1').click()
    await waitFor(() => keysOn(p).includes('df7bd1'))
    await settle(p)
    check('회원 카드 안 장비 줄 -> 회원 카드 오른쪽(960,0) + 부모 = 회원 카드', rs(cardAt(p, 'df7bd1')) === '960,0,480,432' && parentOf(p, 'df7bd1') === user, { got: rs(cardAt(p, 'df7bd1')), parent: parentOf(p, 'df7bd1') })
    check('이음선 = 목록->회원, 회원->장비', JSON.stringify(await edges(p)) === JSON.stringify([`list>${user}`, `${user}>df7bd1`].sort()), await edges(p))
    await fit(p)
    await card(p, user).locator('[data-card-head] [data-act="close"]').click()
    await expect('가운데 카드를 닫으면 자식의 연 곳 = 닫은 카드의 연 곳(목록)', async () => ({ keys: keysOn(p), parent: parentOf(p, 'df7bd1') }), (v) => !v.keys.includes(user) && v.parent === 'list')
    await expect('이음선 = 목록->장비 하나', () => edges(p), (v) => JSON.stringify(v) === '["list>df7bd1"]')
    await fit(p)
    await card(p, 'df7bd1').locator('[data-card-head] [data-act="close"]').click()
    await expect('마저 닫으면 목록 카드 넷만, 이음선 없음', async () => ({ t: rawT(p), e: await edges(p) }), (v) => sameCards(v.t, ADMIN_T) && v.e.length === 0)
  })

  await step('머리 띠 끌기 = 이동(16 단위) · 몸통 끌기는 안 움직임', async () => {
    const p = await open({ state: a.state, who: 'drag' })
    await go(p, '/devices', { t: [LIST, ['new', 448, 0, 480, 432, 'list']], wait: ['list', 'new'] })
    await dragBy(p, await headPoint(p, 'new'), 100, 50)
    const n = cardAt(p, 'new')
    check('머리 띠 끌기가 주소에 반영(+100,+50, 16 단위)', n.x % 16 === 0 && n.y % 16 === 0 && Math.abs(n.x - 548) <= 8 && Math.abs(n.y - 50) <= 8 && n.w === 480 && n.h === 432, n)
    check('옮긴 뒤 이음선 유지', JSON.stringify(await edges(p)) === '["list>new"]', await edges(p))
    await dragBy(p, await headPoint(p, 'list'), 0, 64)
    check('목록 카드도 머리 띠로 옮겨지고 주소에 남음', cardAt(p, 'list').y === 64 && cardAt(p, 'list').x === 0, cardAt(p, 'list'))
    const t = rawT(p)
    await p.reload()
    await p.waitForSelector(item('new'), { state: 'attached' })
    await settle(p)
    check('새로고침해도 옮긴 자리', rawT(p) === t && round(await rectOf(p, 'new')).x === n.x, { t: rawT(p), want: t })
    const before = rs(cardAt(p, 'new')), r = await rectOf(p, 'new')
    await dragBy(p, { x: r.x + r.w / 2, y: r.y + r.h - 60 }, 90, -40)
    check('몸통 끌기로는 카드가 안 움직임', rs(cardAt(p, 'new')) === before, { before, after: rs(cardAt(p, 'new')) })
  })

  await step('카드 크기 바꾸기(가장자리 끌기) = 16 단위 · 최소 크기 · 주소 반영', async () => {
    const p = await open({ state: a.state, who: 'resize' })
    await go(p, '/devices', { t: [LIST, ['new', 480, 32, 480, 432, 'list']], wait: ['list', 'new'] })
    const zones = await p.locator('[data-board-resize="new"]').count()
    info(`관리 탁자의 크기 조절 영역(data-board-resize) 수 = ${zones}`)
    const r = await rectOf(p, 'new')
    await dragBy(p, { x: r.x + r.w + 3, y: r.y + r.h + 3 }, 80, 64) // 오른쪽 아래 꼭짓점 바깥
    const c1 = cardAt(p, 'new')
    const corner = check('오른쪽 아래 꼭짓점을 끌면 크기가 바뀌고 주소에 16 단위로 반영', c1.w > 480 && c1.h > 432 && c1.w % 16 === 0 && c1.h % 16 === 0, { rect: rs(c1), zones })
    await go(p, '/devices', { t: [LIST, ['new', 480, 32, 480, 432, 'list']], wait: ['list', 'new'] })
    const r2 = await rectOf(p, 'new')
    await dragBy(p, { x: r2.x + r2.w + 3, y: r2.y + r2.h / 2 }, 96, 0) // 오른쪽 변 바깥
    const c2 = cardAt(p, 'new')
    const side = check('오른쪽 변을 끌면 너비만 바뀜', c2.w > 480 && c2.h === 432 && c2.w % 16 === 0, { rect: rs(c2), zones })
    if (!corner && !side) return void info('크기 조절이 안 돼 최소 크기 항목은 건너뜀')
    await go(p, '/devices', { t: [LIST, ['new', 480, 32, 480, 432, 'list']], wait: ['list', 'new'] })
    const r3 = await rectOf(p, 'new')
    await dragBy(p, { x: r3.x + r3.w + 3, y: r3.y + r3.h + 3 }, -400, -380)
    check('아무리 줄여도 최소 크기(368x288)', rs(cardAt(p, 'new')) === '480,32,368,288', rs(cardAt(p, 'new')))
  })

  await step('맨 위가 아닌 카드의 마우스 첫 클릭(재발 방지)', async () => {
    const p = await open({ state: a.state, who: 'first-click' })
    const user = `m${b.uid}`
    await go(p, '/admin', { t: [LIST, [user, 448, 0, 480, 528, 'list'], ['new', 0, 672, 480, 432, 'list']], wait: ['list', user, 'new'] })
    check('(전제) 목록 카드는 맨 위가 아님', !(await onTop(p, 'list')), await zIndexes(p))
    const domBefore = await p.locator('[data-board-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-board-item')))
    await clickAt(p, card(p, 'list').locator('[data-filter="noreg"]'))
    await expect('맨 위가 아닌 카드의 버튼(필터)이 첫 클릭에 눌림', () => attr(card(p, 'list').locator('[data-filter="noreg"]'), 'aria-pressed'), (v) => v === 'true', 2000)
    check('누른 카드가 맨 위로', await onTop(p, 'list'), await zIndexes(p))
    const domAfter = await p.locator('[data-board-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-board-item')))
    check('쌓임이 바뀌어도 카드의 DOM 순서는 그대로', JSON.stringify(domBefore) === JSON.stringify(domAfter), { domBefore, domAfter })
    await clickAt(p, card(p, 'list').locator('[data-filter="all"]'))
    await sleep(600)
    check('(전제) 회원 카드는 맨 위가 아님', !(await onTop(p, user)), await zIndexes(p))
    const limit = card(p, user).locator('[data-limit]')
    const was = await textOf(limit)
    await clickAt(p, card(p, user).locator('[data-act="limit-up"]'))
    await expect('맨 위가 아닌 회원 카드의 + 버튼이 첫 클릭에 눌림', () => textOf(limit), (v) => v !== was, 4000)
    await clickAt(p, card(p, user).locator('[data-act="limit-down"]'))
    await expect('상한 되돌림', () => textOf(limit), (v) => v === was)
    await go(p, '/admin', { t: [['new', 448, 0, 480, 432, 'list'], LIST], wait: ['list', 'new'] })
    check('(전제) new 카드는 맨 위가 아님', !(await onTop(p, 'new')), await zIndexes(p))
    await clickAt(p, card(p, 'new').locator('#nf-name'))
    await p.keyboard.type('abc')
    await expect('맨 위가 아닌 카드의 입력칸이 첫 클릭에 포커스를 받음', () => card(p, 'new').locator('#nf-name').inputValue(), (v) => v === 'abc', 3000)
    check('(전제) 이제 목록 카드가 맨 위가 아님', !(await onTop(p, 'list')), await zIndexes(p))
    await clickAt(p, card(p, 'list').locator('input[aria-label="검색"]'))
    await p.keyboard.type('zz')
    await expect('목록 검색칸도 첫 클릭에 포커스', () => card(p, 'list').locator('input[aria-label="검색"]').inputValue(), (v) => v === 'zz', 3000)
    await card(p, 'list').locator('input[aria-label="검색"]').fill('')
    await sleep(700)
    await go(p, '/devices', { t: [LIST, ['new', 448, 0, 480, 432, 'list']], wait: ['list', 'new'] })
    await card(p, 'list').locator('[data-row="df7d1"]').waitFor()
    await clickAt(p, card(p, 'list').locator('[data-row="df7d1"]'))
    await expect('맨 위가 아닌 목록 카드의 줄이 첫 클릭에 카드를 엶', () => keysOn(p), (v) => v.includes('df7d1'), 3000)
  })

  await step('머리 띠 두 번 = 기준 배율 50% 가운데(HD1, 관리 탁자도 같음)', async () => {
    const p = await open({ state: a.state, who: 'fit-card' })
    // 시작 카메라 = 카드 왼쪽 위가 화면 (100,100)
    for (const [label, w, h, from, want] of [
      ['다 들어가는 카드(480x432, 60%에서)', 480, 432, 0.6, 0.5],
      ['다 들어가는 카드(480x432, 125%에서)', 480, 432, 1.25, 0.5],
      ['세로가 안 들어가는 카드(1600x1600)', 1600, 1600, 0.5, (800 - 32) / 1600],
      ['가로가 안 들어가는 카드(3200x432)', 3200, 432, 0.5, 1280 / 3200],
    ]) {
      await go(p, '/devices', { t: [LIST, ['new', 448, 0, w, h, 'list']], cam: `${100 - 448 * from},100,${from}`, wait: ['list', 'new'] })
      const at = await headBlank(p, 'new')
      await p.mouse.dblclick(at.x, at.y)
      await settle(p, 600)
      const k = await camOf(p), r = await rectOf(p, 'new')
      const f = fitCenter(await p.locator('[data-board-host]').boundingBox(), r, k.s)
      check(`HD1 ${label}: 배율 ${want.toFixed(3)} + 아래 32px 뺀 화면 가운데`, f.ok && near(k.s, want, 0.005), { cam: round(k), rect: round(r), want: f.want, off: f.off && round(f.off) })
      check(`HD1 ${label}: 카드 크기·자리는 그대로`, rs(cardAt(p, 'new')) === `448,0,${w},${h}`, rs(cardAt(p, 'new')))
    }
  })

  await step('Alt+화살표 = 가까운 카드(옛 Ctrl+Alt+화살표는 없음)', async () => {
    const p = await open({ state: a.state, who: 'keys' })
    await go(p, '/devices', { t: [LIST, ['new', 448, 0, 480, 432, 'list'], ['df4-chk', 448, 464, 480, 432, 'list']], wait: ['list', 'new', 'df4-chk'] })
    const head = await headBlank(p, 'list')
    await p.mouse.click(head.x, head.y)
    await settle(p)
    check('(전제) 목록 카드를 고름', (await selectedKey(p)) === 'list', await selectedKey(p))
    await p.keyboard.press('Control+Alt+ArrowRight')
    await settle(p, 500)
    check('Ctrl+Alt+ArrowRight = 아무 일 없음(목록 카드 그대로)', (await selectedKey(p)) === 'list', await selectedKey(p))
    const url = p.url()
    await p.keyboard.press('Alt+ArrowRight')
    await p.keyboard.press('Alt+ArrowLeft')
    await settle(p, 500)
    check('빠른 Alt+→·← = 안 고름 + 주소 그대로(뒤로·앞으로 가기 안 됨)', (await selectedKey(p)) === 'list' && p.url() === url, { sel: await selectedKey(p), url, now: p.url() })
    for (const [key, want] of [['ArrowRight', 'new'], ['ArrowDown', 'df4-chk'], ['ArrowUp', 'new'], ['ArrowLeft', 'list']]) {
      await altKey(p, key) // Alt를 0.2초 넘게 누른 뒤
      await settle(p, 500)
      check(`Alt+${key} -> ${want}`, (await selectedKey(p)) === want, await selectedKey(p))
    }
    await altKey(p, 'ArrowRight')
    await altKey(p, 'ArrowDown')
    await settle(p, 600)
    check('옮겨 간 카드가 화면 안으로(df4-chk)', visible(await rectOf(p, 'df4-chk')), round(await rectOf(p, 'df4-chk')))
  })

  await step('AR: /devices·/updater에서도 자리 되돌리기', async () => {
    const UPD = 'f7arupd'
    await A().must('POST', '/admin/updates/devices', { mainKey: UPD, memo: '' })
    try {
      const p = await open({ state: a.state, who: 'ar-other' })
      for (const [path, key] of [['/devices', 'df7d1'], ['/updater', `u${UPD}`]]) {
        await go(p, path)
        const first = await boardMenu(p)
        check(`${path}: 처음 배치 = "자리 되돌리기" 흐림`, first.dis, rawT(p))
        await closeBoardMenu(p, first.row)
        await row(p, 'list', key).click()
        await card(p, key).waitFor({ state: 'attached' })
        await settle(p)
        await fit(p)
        await dragBy(p, await headPoint(p, 'list'), -64, 192)
        await dragBy(p, await headPoint(p, key), 160, 128)
        check(`${path}: (전제) 목록 카드와 연 카드를 옮김`, cardAt(p, 'list').y !== 0 && rs(cardAt(p, key)) !== '448,0,480,432', rawT(p))
        const order = keysOn(p)
        const m = await boardMenu(p)
        if (!check(`${path}: 옮긴 뒤 = 메뉴 켜짐`, !m.dis, rawT(p))) {
          await closeBoardMenu(p, m.row)
          continue
        }
        await pickRow(p, m.row)
        const want = order.map((k) => (k === 'list' ? 'list@0_0_416_640' : `${k}@448_0_480_432@list`)).join(',')
        await expect(`${path}: 목록 (0,0) · 연 카드 = 목록 오른쪽(448,0,480,432) · 순서 그대로`, () => rawT(p), (v) => v === want)
        await expect(`${path}: 되돌린 뒤 모든 카드가 화면 안 · 배율 1 이하`, async () => ({ all: await allVisible(p), s: (await camOf(p)).s }), (v) => v.all && v.s <= 1.001)
        await look(p, `ar-${path.slice(1)}`)
        const last = await boardMenu(p)
        check(`${path}: 되돌린 뒤 = 메뉴 흐림`, last.dis, rawT(p))
        await closeBoardMenu(p, last.row)
      }
    } finally {
      await A().call('DELETE', `/admin/updates/devices/${UPD}`)
    }
  })

  await step('카메라는 ?cam=에 · 새로고침에 유지 · 배율 알약', async () => {
    const p = await open({ state: a.state, who: 'cam' })
    await go(p, '/devices', { t: [LIST, ['new', 448, 0, 480, 432, 'list']], wait: ['list', 'new'] })
    await zoomOut(p)
    await settle(p, 800)
    const k = await camOf(p)
    check('배율 칸 왼쪽 = 한 단계 아래(90%)', near(k.s, 0.9, 0.002), round(k))
    await expect('주소 ?cam= 갱신', async () => new URL(p.url()).searchParams.get('cam'), (v) => !!v && Math.abs(Number(v.split(',')[2]) - k.s) < 0.002)
    await p.reload()
    await p.waitForSelector(item('new'), { state: 'attached' })
    await settle(p, 600)
    const k2 = await camOf(p)
    check('새로고침해도 같은 카메라', near(k2.s, k.s, 0.002) && near(k2.tx, k.tx, 1) && near(k2.ty, k.ty, 1), { before: round(k), after: round(k2) })
    await fit(p)
    check('"전체" = 모든 카드가 화면 안', visible(await rectOf(p, 'list')) && visible(await rectOf(p, 'new')), [round(await rectOf(p, 'list')), round(await rectOf(p, 'new'))])
    check('확인 창이 떠 있지 않음', (await p.locator(APPDLG).count()) === 0)
  })
}

// 화면 자리(소수 반올림) -> "x,y,w,h"
function rs2(r) {
  return r && [r.x, r.y, r.w, r.h].map(Math.round).join(',')
}
