// F7 시험 묶음 phone(390x844, 터치): 세 페이지 열기 · 목록 줄 -> 카드 · 화면 안으로 옴 · 닫기 · 카드 맞춤(HD1) · 스크롤 · 끌기 · 이동 메뉴 · 계정 창
import { A, LIST, account, allowStatus, camOf, card, cardAt, check, ensureDevices, expect, fakeInstance, fit, go, headBlank, keysOn, layout, look, near, open, parentOf, pathOf, rectOf, round, rs, settle, sleep, step, textOf, touchOf, waitFor } from './f7-lib.mjs'
import { fitCenter } from './lib.mjs'

const W = 390, H = 844
// 카드가 화면 안: 화면보다 작으면 통째로, 크면 왼쪽 위가 보이게(여백 24)
const shown = (r) => {
  if (!r) return false
  const x = r.w + 48 >= W ? near(r.x, 24, 2) : r.x >= -1 && r.x + r.w <= W + 1
  const y = r.h + 48 >= H ? near(r.y, 24, 2) : r.y >= -1 && r.y + r.h <= H + 1
  return x && y
}
const head = (page, key) => card(page, key).locator('[data-card-head]')
const row = (page, key, r) => card(page, key).locator(`[data-row="${r}"]`)
// 머리 띠 두 번 = 그 카드 맞춤(HD1: 기준 배율 50% 또는 전체가 들어가게 가운데) — 작게 보일 때 누르기 쉽게
async function fitHead(page, key) {
  const at = await headBlank(page, key)
  await page.touchscreen.tap(at.x, at.y)
  await sleep(90)
  await page.touchscreen.tap(at.x, at.y)
  await settle(page, 700)
}
async function showAll(page) {
  await fit(page)
  await settle(page, 600)
}

export async function gPhone() {
  const a = await account('a')
  const m = await account('ph')
  await ensureDevices(m.uid, ['f7ph-1', 'f7ph-2'])
  await ensureDevices(a.uid, Array.from({ length: 9 }, (_, i) => `f7ph-a${i + 1}`))
  fakeInstance('f7ph-1', 'f7phsub')
  let p

  await step('세 페이지 열기 · 목록 카드가 화면 안', async () => {
    p = await open({ phone: true, state: a.state, who: 'phone' })
    for (const [path, name] of [['/devices', 'mine'], ['/admin', 'admin'], ['/updater', 'updater']]) {
      await go(p, path, { cam: null })
      const r = await rectOf(p, 'list')
      check(`${path}: 목록 카드가 화면 안(가로·세로)`, r.x >= -1 && r.x + r.w <= W + 1 && r.y >= -1 && r.y + r.h <= H + 1, round(r))
      const label = p.locator('[data-admin-page]')
      check(`${path}: 왼쪽 알약 = ${name} 페이지(폰에서는 이름 글자 숨김, AM-B2) · [이동] · 배율 알약`, (await label.getAttribute('data-admin-page')) === name && !(await label.isVisible()) && (await p.locator('[data-cam-toggle]').count()) === 1 && (await p.locator('[data-zoom-seg]').count()) === 1, { page: await label.getAttribute('data-admin-page'), visible: await label.isVisible() })
      check(`${path}: 폰에서는 축소 지도 숨김`, !(await p.locator('[title="탁자 전체 — 눌러서 이동"]').isVisible().catch(() => false)))
      const doc = await p.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }))
      check(`${path}: 페이지 자체는 스크롤 없음`, doc.w <= W && doc.h <= H, doc)
      await look(p, `phone${path.replace('/', '-')}`)
    }
  })

  await step('내 장비: 줄 -> 카드 -> 화면 안으로 · 새로고침 · 닫기', async () => {
    const q = await open({ phone: true, state: m.state, who: 'phone-m' })
    await go(q, '/devices', { cam: null })
    await row(q, 'list', 'df7ph-1').tap()
    await card(q, 'df7ph-1').waitFor({ state: 'attached' })
    await settle(q, 700)
    check('줄을 누르면 장비 카드(부모 = 목록)', parentOf(q, 'df7ph-1') === 'list', layout(q))
    check('연 카드가 화면 안으로 옴', shown(await rectOf(q, 'df7ph-1')), { rect: round(await rectOf(q, 'df7ph-1')), cam: round(await camOf(q)) })
    await look(q, 'phone-opened')
    await fitHead(q, 'df7ph-1')
    const r = await rectOf(q, 'df7ph-1'), k = await camOf(q)
    const f = fitCenter(await q.locator('[data-board-host]').boundingBox(), r, k.s)
    check('머리 띠 두 번 = 480폭 카드가 기준 배율 50%(240px)로 아래 32px 뺀 화면 가운데(HD1)', f.ok && near(r.x, (W - 240) / 2, 2) && near(r.w, 240, 3), { rect: round(r), s: k.s, want: f.want, off: f.off && round(f.off) })
    await look(q, 'phone-device')
    const t = cardAt(q, 'df7ph-1')
    await q.reload()
    await card(q, 'df7ph-1').waitFor({ state: 'attached' })
    await settle(q, 700)
    check('새로고침해도 같은 배치', rs(cardAt(q, 'df7ph-1')) === rs(t), { before: rs(t), after: rs(cardAt(q, 'df7ph-1')) })
    await fitHead(q, 'df7ph-1')
    const label = card(q, 'df7ph-1').locator('input[aria-label="라벨"]')
    await label.tap()
    check('입력칸이 첫 탭에 포커스', await label.evaluate((e) => document.activeElement === e))
    await q.keyboard.type('phone')
    await q.keyboard.press('Enter')
    await expect('라벨 저장', async () => (await m.api.must('GET', '/devices/f7ph-1')).instances[0].label, (v) => v === 'phone')
    await head(q, 'df7ph-1').locator('[data-act="close"]').tap()
    await expect('닫기 버튼 탭 -> 카드 닫힘', () => keysOn(q), (v) => JSON.stringify(v) === '["list"]')
  })

  await step('맨 위가 아닌 카드의 첫 탭', async () => {
    const q = await open({ phone: true, state: m.state, who: 'phone-tap' })
    await go(q, '/devices', { t: [LIST, ['new', 448, 0, 480, 432, 'list']], cam: null, wait: ['list', 'new'] })
    await showAll(q)
    await row(q, 'list', 'df7ph-2').tap()
    await expect('맨 위가 아닌 목록 카드의 줄이 첫 탭에 열림', () => keysOn(q), (v) => v.includes('df7ph-2'), 3000)
  })

  await step('목록 안 터치 스크롤(보드는 안 움직임) · 몸통 밖 바탕 끌기 = 보드 이동', async () => {
    await go(p, '/devices', { cam: null })
    await fitHead(p, 'list')
    const scroller = card(p, 'list').locator('[data-row]').first().locator('xpath=ancestor::*[@data-board-scroll][1]')
    await scroller.waitFor()
    const info1 = await scroller.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }))
    check('(전제) 목록이 넘침', info1.sh > info1.ch + 40, info1)
    const sb = await scroller.boundingBox()
    const cam0 = await camOf(p)
    const touch = await touchOf(p)
    await touch.swipe({ x: sb.x + sb.width / 2, y: sb.y + sb.height * 0.8 }, { x: sb.x + sb.width / 2, y: sb.y + sb.height * 0.2 }, { steps: 12, pause: 16 })
    await sleep(900)
    const top = await scroller.evaluate((e) => e.scrollTop)
    const cam1 = await camOf(p)
    check('목록이 터치로 스크롤됨 · 보드는 그대로', top > 20 && near(cam1.tx, cam0.tx, 1) && near(cam1.ty, cam0.ty, 1), { top, cam0: round(cam0), cam1: round(cam1) })
  })

  await step('머리 띠 터치 끌기 = 카드 이동(주소 반영)', async () => {
    await go(p, '/devices', { t: [LIST, ['new', 0, 672, 480, 432, 'list']], cam: '0,0,0.5', wait: ['list', 'new'] })
    const r = await rectOf(p, 'new')
    const from = { x: r.x + 60, y: r.y + 8 }
    const touch = await touchOf(p)
    await touch.swipe(from, { x: from.x + 40, y: from.y + 48 }, { steps: 10, pause: 20 })
    await settle(p, 600)
    const c = cardAt(p, 'new')
    check('손가락 40x48 = 보드 80x96(16 단위)로 이동', c.x % 16 === 0 && c.y % 16 === 0 && Math.abs(c.x - 80) <= 8 && Math.abs(c.y - 768) <= 8, c)
  })

  await step('관리자·업데이트: 줄 -> 카드 -> 닫기', async () => {
    await go(p, '/admin', { cam: null })
    await row(p, 'list', `m${m.uid}`).tap()
    await card(p, `m${m.uid}`).waitFor({ state: 'attached' })
    await settle(p, 700)
    check('관리자: 회원 카드가 화면 안으로', shown(await rectOf(p, `m${m.uid}`)), round(await rectOf(p, `m${m.uid}`)))
    await fitHead(p, `m${m.uid}`)
    await card(p, `m${m.uid}`).locator('[data-act="limit-up"]').tap()
    await expect('관리자: 회원 카드 버튼(상한 +) 탭', () => textOf(card(p, `m${m.uid}`).locator('[data-limit]')), (v) => v.endsWith('/ 4'))
    await card(p, `m${m.uid}`).locator('[data-act="limit-down"]').tap()
    await expect('상한 되돌림', () => textOf(card(p, `m${m.uid}`).locator('[data-limit]')), (v) => v.endsWith('/ 3'))
    await card(p, `m${m.uid}`).locator('[data-act="account-edit"]').tap()
    const D = p.locator('[data-dialog="member-account"]')
    await D.waitFor()
    await sleep(500)
    const over = await D.locator('.MuiDialogContent-root').evaluate((e) => e.scrollWidth - e.clientWidth)
    check('계정 수정 창 가로 넘침 없음', over <= 0, over)
    await look(p, 'phone-member-account')
    await D.locator('[data-dialog-btn="close"]').tap()
    await D.waitFor({ state: 'detached' })
    await head(p, `m${m.uid}`).locator('[data-act="close"]').tap()
    await expect('관리자: 닫기', () => keysOn(p), (v) => [...v].sort().join() === 'ldev,lenv,list,lpage')

    allowStatus(404)
    await A().must('POST', '/admin/updates/devices', { mainKey: 'f7ph-upd' })
    await go(p, '/updater', { cam: null })
    await row(p, 'list', 'uf7ph-upd').tap()
    await card(p, 'uf7ph-upd').waitFor({ state: 'attached' })
    await settle(p, 700)
    check('업데이트: 장비 카드가 화면 안으로', shown(await rectOf(p, 'uf7ph-upd')), round(await rectOf(p, 'uf7ph-upd')))
    await fitHead(p, 'uf7ph-upd')
    await card(p, 'uf7ph-upd').locator('[data-act="add-build"]').tap()
    const prompt = p.locator('[data-dialog="upd-prompt"]')
    await prompt.waitFor()
    await look(p, 'phone-upd-prompt')
    await prompt.locator('input[name="version"]').fill('p1')
    await prompt.locator('[data-dialog-btn="ok"]').tap()
    await card(p, 'bf7ph-upd~p1').waitFor({ state: 'attached' })
    await settle(p, 700)
    check('업데이트: 새 빌드 카드가 화면 안으로(부모 = 장비)', shown(await rectOf(p, 'bf7ph-upd~p1')) && parentOf(p, 'bf7ph-upd~p1') === 'uf7ph-upd', { rect: round(await rectOf(p, 'bf7ph-upd~p1')), l: layout(p) })
    await look(p, 'phone-upd-build')
    await head(p, 'bf7ph-upd~p1').locator('[data-act="close"]').tap()
    await expect('업데이트: 닫기', () => keysOn(p), (v) => !v.includes('bf7ph-upd~p1'))
    await A().call('DELETE', '/admin/updates/bundles/build/f7ph-upd/p1')
    await A().call('DELETE', '/admin/updates/devices/f7ph-upd')
  })

  await step('바탕 길게 누르기 = 전체 보기', async () => {
    await go(p, '/devices', { t: [LIST], cam: '0,0,1' })
    const touch = await touchOf(p)
    const at = { x: 200, y: 700 } // 목록 카드(0..416 x 0..640) 아래 빈 바탕
    await touch.start(at)
    await sleep(900)
    const menu = p.getByText('전체 보기', { exact: true })
    const opened = await waitFor(() => menu.first().isVisible(), 2000)
    check('바탕을 길게 누르면 "전체 보기" 메뉴', !!opened)
    if (!opened) return void (await touch.end())
    const b = await menu.first().boundingBox()
    const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    for (let i = 1; i <= 8; i++) {
      await touch.move({ x: at.x + ((to.x - at.x) * i) / 8, y: at.y + ((to.y - at.y) * i) / 8 })
      await sleep(30)
    }
    await sleep(200)
    await touch.end()
    await settle(p, 900)
    const r = await rectOf(p, 'list')
    check('"전체 보기" = 모든 카드가 화면 안', r.x >= -1 && r.x + r.w <= W + 1 && r.y >= -1 && r.y + r.h <= H + 1, round(r))
  })

  await step('폰: 페이지 이동 메뉴 · 계정 창', async () => {
    await go(p, '/devices', { cam: null })
    await p.locator('[aria-label="관리 페이지 고르기"]').tap()
    await p.locator('[role="menu"] [data-nav="admin"]').tap()
    await expect('알약 메뉴로 /admin', () => pathOf(p), (v) => v === '/admin')
    await p.locator('[aria-label="계정"]').tap()
    await p.locator('[data-act="account"]').tap()
    const D = p.locator('[data-dialog="account"]')
    await D.waitFor()
    await sleep(700)
    const over = await D.locator('.MuiDialogContent-root').evaluate((e) => e.scrollWidth - e.clientWidth)
    const paper = await D.locator('.MuiDialog-paper').boundingBox()
    check('계정 창이 화면 안 · 가로 넘침 없음', over <= 0 && paper.x >= 0 && paper.x + paper.width <= W && paper.y >= 0 && paper.y + paper.height <= H, { over, paper })
    await look(p, 'phone-account')
    await D.locator('[data-act="login-end-all"]').scrollIntoViewIfNeeded()
    check('창 아래쪽(모든 기기 로그아웃)까지 스크롤로 닿음', await D.locator('[data-act="login-end-all"]').isVisible())
    await D.locator('[data-dialog-btn="close"]').tap()
    await expect('닫기', () => D.count(), (v) => v === 0)
    await p.locator('[aria-label="관리 페이지 고르기"]').tap()
    await p.locator('[role="menu"] [data-nav="desk"]').tap()
    await expect('탁자로', () => pathOf(p), (v) => v === '/')
  })
}
