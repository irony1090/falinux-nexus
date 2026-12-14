// F7 시험 묶음 pages(/admin 목록 카드 넷 AL·GE · 접으면 따라옴 AF · 장비 카드 머리 띠 AL-2 · 공개 페이지 PP · 관리 탁자 주소 기억 AU). 기준 = vault REF-public-page.md
// 페이지는 격리 DB에만 만듦. SHOTS=1이면 out/f7/look-pages-*.png
import {
  A, ADMIN_LISTS, ADMIN_T, APPDLG, LIST_KEYS, WEB_URL, account, allVisible, allowStatus, answer, attr, boardMenu, camOf, card, cardAt, check, closeBoardMenu, dialogText, dragBy, edges, expect, fit, go, headBlank, headPoint,
  hits, info, keysOn, layout, look, near, newCtx, open, parentOf, pathOf, pickRow, rawT, rectOf, round, rs, sameCards, settle, sleep, step, textOf, waitFor, zoomOut,
} from './f7-lib.mjs'

const SLUG = 'f7-page'
const TITLE = 'f7 시험 페이지'
const BODY = '# 큰 제목\n\n**굵게** 글\n\n<script>window.__pp = 1</script>\n\n[나쁜 링크](javascript:alert(1))\n\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n'
const WARN = '[data-url-warn]'
const DEFAULT_T = ADMIN_T
// 목록(펼침) 옆에 편집 카드를 둔 배치 — 서로 안 겹침(회원·장비·환경 변수는 왼쪽 화면 밖)
const EDITING = (key) => [['list', -448, 0, 416, 640], ['ldev', -448, 672, 416, 640, null, true], ['lpage', 0, 0, 416, 640], ['lenv', -448, 768, 560, 640, null, true], [key, 448, 0, 832, 640, 'lpage']]

const act = (page, key, name) => card(page, key).locator(`[data-act="${name}"]`)
const rows = (page) => card(page, 'lpage').locator('[data-row]')
const row = (page, id) => card(page, 'lpage').locator(`[data-row="p${id}"]`)
const title = (page, key) => textOf(card(page, key).locator('[data-card-title]'))
const summary = (page, key) => textOf(card(page, key).locator('[data-fold-summary]'))
const slugBox = (page, key) => card(page, key).getByLabel('주소', { exact: true })
const titleBox = (page, key) => card(page, key).getByLabel('제목', { exact: true })
const bodyBox = (page, key) => card(page, key).locator('textarea[aria-label="본문 md"]')
const preview = (page, key) => card(page, key).locator('[data-preview]')
const dirtyCount = (page, key) => card(page, key).locator('[data-dirty]').count()
const errorText = (page, key) => textOf(card(page, key).locator('[data-error]'))
const pageCards = (page) => keysOn(page).filter((k) => /^p(\d+|new)$/.test(k))
const list = (q = 'size=50') => A().must('GET', `/admin/pages?${q}`)
const bySlug = async (slug) => (await list()).items.find((p) => p.slug === slug)
const make = async (slug, heading = slug, extra = {}) => {
  const made = await A().must('POST', '/admin/pages', { slug, title: heading, body: `# ${heading}\n` })
  return Object.keys(extra).length ? A().must('PATCH', `/admin/pages/${made.id}`, extra) : made
}
const drop = (id) => A().call('DELETE', `/admin/pages/${id}`)

async function foldCard(page, key, folded) {
  await fit(page)
  await act(page, key, folded ? 'fold' : 'unfold').click()
  await waitFor(() => !!cardAt(page, key)?.folded === folded)
  await settle(page)
}
// 머리 띠를 눌러 맨 위로
async function raise(page, key) {
  await fit(page)
  const at = await headBlank(page, key)
  await page.mouse.click(at.x, at.y)
  await settle(page, 300)
}
async function press(page, loc) {
  await fit(page)
  await loc.click()
  await settle(page, 300)
}
async function openNew(page) {
  await press(page, act(page, 'lpage', 'add'))
  await card(page, 'pnew').waitFor()
  await settle(page)
  await fit(page)
}
async function closeBtn(page, key) {
  await press(page, card(page, key).locator('[data-card-head] [data-act="close"]'))
}
const goMenu = async (page, name) => {
  await page.locator('[aria-label="관리 페이지 고르기"]').click()
  await page.locator(`[role="menu"] [data-nav="${name}"]`).click()
  await page.waitForSelector('[role="menu"]', { state: 'detached' }).catch(() => {})
  await page.waitForSelector('[data-board-host]')
  await settle(page)
}
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
// 화면 좌표의 상자
const boxOf = (loc) => loc.first().evaluate((e) => {
  const r = e.getBoundingClientRect()
  return { l: r.left, r: r.right, t: r.top, w: r.width, h: r.height }
})

export async function gPages() {
  const a = await account('a')
  const m = await account('pgm')
  const anon = await newCtx()
  const read = async (path) => {
    const r = await anon.request.get(`${WEB_URL}${path}`)
    return { status: r.status(), headers: r.headers(), text: await r.text() }
  }
  let p, id

  await step('처음 /admin = 목록 카드 넷', async () => {
    p = await open({ state: a.state, who: 'pages' })
    await go(p, '/admin', { t: null })
    check('처음 주소 = 회원 펼침, 장비·페이지·환경 변수 접혀 아래로 쌓임', rawT(p) === DEFAULT_T, rawT(p))
    const r = await Promise.all(LIST_KEYS.map(async (k) => round(await rectOf(p, k))))
    check('화면 자리: 회원 416x640, 장비·페이지 416x64, 환경 변수 560x64, 사이 32', JSON.stringify(r.map((x) => [x.x, x.y, x.w, x.h])) === '[[0,0,416,640],[0,672,416,64],[0,768,416,64],[0,864,560,64]]', r)
    check('회원 = [접기], 장비·페이지·환경 변수 = [펼치기]', (await act(p, 'list', 'fold').count()) === 1 && (await act(p, 'ldev', 'unfold').count()) === 1 && (await act(p, 'lpage', 'unfold').count()) === 1 && (await act(p, 'lenv', 'unfold').count()) === 1)
    check('목록 카드 넷에 닫기 버튼 없음', (await p.locator('[data-board-item] [data-act="close"]').count()) === 0)
    const dev = (await A().must('GET', '/admin/devices?size=1')).counts
    const pg = (await list('size=1')).counts
    await expect('장비 요약 = 접속 중·꺼짐·기록 없음(서버 수)', () => summary(p, 'ldev'), (v) => v === `접속 중 ${dev.on ?? 0} · 꺼짐 ${dev.off ?? 0} · 기록 없음 ${dev.none ?? 0}`)
    await expect('페이지 요약 = 공개·비공개(서버 수)', () => summary(p, 'lpage'), (v) => v === `공개 ${pg.public ?? 0} · 비공개 ${pg.private ?? 0}`)
    await expect('머리 띠 개수(장비·페이지)', async () => [await title(p, 'ldev'), await title(p, 'lpage')], (v) => v[0].replace(/\s/g, '') === `장비${dev.all}` && v[1].replace(/\s/g, '') === `페이지${pg.all ?? 0}`)
    check('접힌 카드에는 줄·검색칸 없음', (await card(p, 'ldev').locator('[data-row], input').count()) === 0 && (await card(p, 'lpage').locator('[data-row], input').count()) === 0 && (await card(p, 'lenv').locator('[data-var], [data-server], input').count()) === 0)
    // 진짜 첫 진입 = 배치 기억 없는 새 창 + 주소 /admin 그대로(?t=·?cam= 없음)
    const f = await open({ state: a.state, who: 'first' })
    const had = (await f.context().storageState()).origins.some((o) => o.localStorage.some((x) => x.name === 'nexus.user.admin.layout.admin'))
    await f.goto(`${WEB_URL}/admin`)
    await card(f, 'lpage').waitFor()
    await settle(f, 800)
    await look(f, 'pages-first')
    const lp = await rectOf(f, 'lpage'), le = await rectOf(f, 'lenv')
    const pills = await f.locator('[data-desk-foot] > *').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    }))
    check('첫 진입(기억·cam 없음): 페이지·환경 변수 카드가 아래 왼쪽 관리자 알약·오른쪽 계정 알약과 안 겹침', !had && !!lp && !!le && pills.length === 2 && pills.every((x) => !overlap(lp, x) && !overlap(le, x)), { had, cam: round(await camOf(f)), lp: round(lp), le: round(le), pills: pills.map(round) })
  })

  await step('접기·펼치기 · 새로고침 유지 · 접힌 카드 끌기·크기', async () => {
    await go(p, '/admin')
    const users = (await A().must('GET', '/admin/users?size=1')).counts
    await foldCard(p, 'list', true)
    await expect('회원 카드 접기 = 높이 64 + 주소 @f(펼친 높이 640 남김)', async () => ({ h: (await rectOf(p, 'list')).h, t: rawT(p) }), (v) => v.h < 70 && v.t.includes('list@0_0_416_640@@f'))
    check('접힌 회원 카드 높이 = 64(화면 배율 반영)', near((await rectOf(p, 'list')).h, 64 * (await camOf(p)).s, 1), { h: (await rectOf(p, 'list')).h, s: (await camOf(p)).s })
    await expect('회원 요약 = 관리자·정지·등록 막힘', () => summary(p, 'list'), (v) => v === `관리자 ${users.admin ?? 0} · 정지 ${users.suspended ?? 0} · 등록 막힘 ${users.noreg ?? 0}`)
    await look(p, 'pages-folded3')
    await foldCard(p, 'list', false)
    check('다시 펼치면 640 · @f 없음', near((await rectOf(p, 'list')).h, 640 * (await camOf(p)).s, 1) && !cardAt(p, 'list').folded, rawT(p))

    await foldCard(p, 'ldev', false)
    await expect('장비 카드 펼치기 = 줄이 보임', () => card(p, 'ldev').locator('[data-row="df4-chk"]').count(), (v) => v === 1)
    await fit(p)
    await look(p, 'pages-unfold-ldev')
    const reach = await Promise.all(['input[aria-label="검색"]', '[data-filter="all"]', '[data-act="size"][data-size="20"]'].map((s) => hits(card(p, 'ldev').locator(s))))
    check('처음 배치에서 장비 카드를 펼쳐도 검색칸·필터·줄 수 단추가 다른 카드에 안 가려짐', reach.every(Boolean), { '검색·필터·줄수 눌림': reach, 장비: rs(cardAt(p, 'ldev')), '페이지(접힘)': rs(cardAt(p, 'lpage')) })
    check('장비 펼침 = 페이지·환경 변수 카드가 아래로 밀림(y = 672 + 640 + 32 = 1344 · 1440, 접힘 유지)', cardAt(p, 'lpage').y === 1344 && cardAt(p, 'lpage').folded && cardAt(p, 'lenv').y === 1440 && cardAt(p, 'lenv').folded, rawT(p))
    await foldCard(p, 'ldev', true)
    check('다시 접으면 @f · 닫기 버튼 여전히 없음', cardAt(p, 'ldev').folded && (await p.locator('[data-board-item] [data-act="close"]').count()) === 0, rawT(p))
    check('AF: 다시 접으면 밀렸던 카드가 따라 올라옴(페이지 768 · 환경 변수 864)', cardAt(p, 'lpage').y === 768 && cardAt(p, 'lenv').y === 864, rawT(p))

    await foldCard(p, 'list', true)
    await foldCard(p, 'lpage', false)
    const t = rawT(p)
    await p.reload()
    await card(p, 'lpage').waitFor()
    await settle(p)
    check('새로고침해도 접힘·펼침 그대로', rawT(p) === t && (await act(p, 'list', 'unfold').count()) === 1 && (await act(p, 'lpage', 'fold').count()) === 1 && (await act(p, 'ldev', 'unfold').count()) === 1, { before: t, after: rawT(p) })

    await go(p, '/admin')
    await dragBy(p, await headPoint(p, 'ldev'), 480, 0)
    const moved = cardAt(p, 'ldev')
    check('접힌 카드 머리 띠 끌기 = 이동, 펼칠 높이 640·접힘 유지', moved.x === 480 && moved.y === 672 && moved.h === 640 && moved.folded, moved)
    const r = await rectOf(p, 'ldev')
    await dragBy(p, { x: r.x + r.w + 3, y: r.y + r.h / 2 }, 96, 0)
    const sized = cardAt(p, 'ldev')
    check('접힌 카드 오른쪽 변 끌기 = 너비만, 높이 640 유지', sized.w > 416 && sized.h === 640 && sized.folded && near((await rectOf(p, 'ldev')).h, 64, 1), { sized, r: round(await rectOf(p, 'ldev')) })
    const r2 = await rectOf(p, 'ldev')
    await dragBy(p, { x: r2.x + r2.w / 2, y: r2.y + r2.h + 3 }, 0, 96)
    check('접힌 카드 아래 변을 끌어도 높이 64·저장 높이 640', cardAt(p, 'ldev').h === 640 && near((await rectOf(p, 'ldev')).h, 64, 1), cardAt(p, 'ldev'))
  })

  await step('AF: 목록 카드를 접으면 아래에 딱 붙은 카드가 따라 올라옴', async () => {
    const ys = () => ['ldev', 'lpage', 'lenv'].map((k) => cardAt(p, k).y).join()
    // ① 처음 배치에서 회원 카드 접기·펼치기
    await go(p, '/admin')
    await foldCard(p, 'list', true)
    check('AF ① 회원 카드 접기 = 장비 96 · 페이지 192 · 환경 변수 288(사슬, 640 - 64 = 576 올라옴)', ys() === '96,192,288', rawT(p))
    check('AF ① 올라온 카드의 x·너비·높이·접힘은 그대로', ['ldev', 'lpage', 'lenv'].every((k) => cardAt(p, k).x === 0 && cardAt(p, k).h === 640 && cardAt(p, k).folded) && cardAt(p, 'lenv').w === 560 && cardAt(p, 'lpage').w === 416, rawT(p))
    await foldCard(p, 'list', false)
    check('AF ① 다시 펼치면 672 · 768 · 864(펼침 밀기) = 처음 배치', ys() === '672,768,864' && sameCards(rawT(p), ADMIN_T), rawT(p))

    // ② 머리 띠로 옮겨 그 자리를 벗어난 카드는 안 따라옴. cam ty -300 = 끄는 곳이 화면 아래 끝에 닿지 않게
    await go(p, '/admin', { cam: '0,-300,1' })
    await dragBy(p, await headPoint(p, 'lpage'), 992, 0)
    check('AF ② (전제) 페이지 카드를 오른쪽으로 옮김(992,768)', rs(cardAt(p, 'lpage')) === '992,768,416,640', rawT(p))
    await foldCard(p, 'ldev', false)
    check('AF ② 장비 펼치기: 안 겹치는 페이지 카드는 그대로, 환경 변수만 1344', rs(cardAt(p, 'lpage')) === '992,768,416,640' && cardAt(p, 'lenv').y === 1344, rawT(p))
    await foldCard(p, 'ldev', true)
    check('AF ② 장비 접기: 옮긴 페이지 카드는 그대로(992,768)', rs(cardAt(p, 'lpage')) === '992,768,416,640' && cardAt(p, 'lpage').folded, rawT(p))
    check('AF ② 붙어 있던 환경 변수 카드는 올라옴(1344 - 576 = 768)', cardAt(p, 'lenv').y === 768, rawT(p))

    // ③ 새로고침해도 접은 결과 그대로
    const t = rawT(p)
    await p.reload()
    await card(p, 'lenv').waitFor()
    await settle(p)
    check('AF ③ 새로고침해도 접은 결과 그대로', rawT(p) === t, { before: t, after: rawT(p) })

    // ④ 16 어긋남 · x 안 겹침 = 안 움직임
    await go(p, '/admin', { t: [ADMIN_LISTS[0], ['ldev', 0, 688, 416, 640, null, true], ['lpage', 992, 672, 416, 640, null, true], ['lenv', 0, 880, 560, 640, null, true]] })
    await foldCard(p, 'list', true)
    check('AF ④ 딱 붙지 않았거나(16 아래) x가 안 겹치면 안 움직임', ys() === '688,672,880', rawT(p))

    // ⑤ 목록이 아닌 카드도 딱 붙어 있으면 따라옴
    await go(p, '/admin', { t: [ADMIN_LISTS[0], ['new', 0, 672, 480, 432, 'list'], ['ldev', 992, 0, 416, 640, null, true], ['lpage', 992, 96, 416, 640, null, true], ['lenv', 992, 192, 560, 640, null, true]], wait: ['list', 'new'] })
    await foldCard(p, 'list', true)
    check('AF ⑤ 목록 아래에 붙은 일반 카드(새 장비)도 올라옴(96), 옆 목록 카드는 그대로', cardAt(p, 'new').y === 96 && ys() === '0,96,192', rawT(p))
  })

  await step('장비 카드 머리 띠: 주소 변경 · 대신 등록(AL-2)', async () => {
    await go(p, '/admin')
    check('회원 카드에는 주소 변경·대신 등록 없음', (await act(p, 'list', 'move').count()) === 0 && (await act(p, 'list', 'add').count()) === 0)
    check('장비 카드 머리 띠에 두 버튼(접힌 채로도)', (await card(p, 'ldev').locator('[data-card-head] [data-act="move"]').count()) === 1 && (await card(p, 'ldev').locator('[data-card-head] [data-act="add"]').count()) === 1)
    check('페이지 카드에는 주소 변경 없음', (await act(p, 'lpage', 'move').count()) === 0)
    check('열린 장비가 없으면 주소 변경 꺼짐 + 안내', (await act(p, 'ldev', 'move').isDisabled()) && (await attr(act(p, 'ldev', 'move'), 'title')) === '열린 장비 카드에 접속 중인 instance가 없습니다', await attr(act(p, 'ldev', 'move'), 'title'))
    await press(p, act(p, 'ldev', 'add'))
    await card(p, 'new').waitFor()
    await settle(p)
    check('[대신 등록] -> 등록 카드(부모 = 장비 카드) + 이음선', parentOf(p, 'new') === 'ldev' && (await edges(p)).includes('ldev>new'), { parent: parentOf(p, 'new'), e: await edges(p) })
    await closeBtn(p, 'new')
    await foldCard(p, 'ldev', false)
    await raise(p, 'ldev')
    await card(p, 'ldev').locator('[data-row="df4-chk"]').click()
    await card(p, 'df4-chk').waitFor()
    await settle(p)
    const dv = cardAt(p, 'df4-chk'), list = cardAt(p, 'ldev')
    if (!check('장비 목록 줄에서 연 장비 카드 = 연 곳이 장비 목록(ldev) · 목록을 안 덮음', dv.parent === 'ldev' && !overlap(dv, list), { parent: dv.parent, '장비 카드': rs(dv), '장비 목록': rs(list) })) {
      // 뒤 항목(주소 변경 창)은 겹치지 않는 배치에서 이어 확인
      await go(p, '/admin', { t: [ADMIN_LISTS[0], ['ldev', 0, 672, 416, 640], ['lpage', 0, 1344, 416, 640, null, true], ['df4-chk', 448, 672, 480, 432, 'ldev']], wait: ['ldev', 'df4-chk'] })
    }
    await expect('접속 장비 카드를 열면 주소 변경 켜짐', () => act(p, 'ldev', 'move').isEnabled(), (v) => v)
    await raise(p, 'ldev')
    await act(p, 'ldev', 'move').click()
    const dlg = p.locator('[data-dialog="device-move"]')
    await dlg.waitFor()
    await expect('주소 변경 창: 대상 1개', () => dlg.locator('[data-target]').count(), (v) => v === 1)
    await dlg.locator('[data-dialog-btn="cancel"]').click()
    await expect('창 닫기', () => dlg.count(), (v) => v === 0)
  })

  await step('새 페이지: 만들기 · 미리보기 · 저장', async () => {
    await go(p, '/admin')
    await openNew(p)
    check('[+ 페이지] -> 새 페이지 카드(부모 = 페이지 목록) + 이음선', parentOf(p, 'pnew') === 'lpage' && (await edges(p)).includes('lpage>pnew'), { parent: parentOf(p, 'pnew'), e: await edges(p) })
    check('제목 = 새 페이지', (await title(p, 'pnew')).includes('새 페이지'), await title(p, 'pnew'))
    check('처음: 저장·보기·삭제 꺼짐, 저장 안 됨 표시 없음', (await act(p, 'pnew', 'save').isDisabled()) && (await act(p, 'pnew', 'delete').isDisabled()) && (await attr(act(p, 'pnew', 'view'), 'href')) === null && (await dirtyCount(p, 'pnew')) === 0)
    check('처음 미리보기 안내', (await textOf(preview(p, 'pnew'))).includes('본문을 쓰면'))
    check('새 페이지는 비공개가 눌려 있음', (await attr(act(p, 'pnew', 'public-off'), 'aria-pressed')) === 'true' && (await attr(act(p, 'pnew', 'public-on'), 'aria-pressed')) === 'false')
    const at = rs(cardAt(p, 'pnew'))
    await slugBox(p, 'pnew').fill(SLUG)
    await titleBox(p, 'pnew').fill(TITLE)
    await bodyBox(p, 'pnew').fill(BODY)
    await expect('미리보기 = 서버 렌더(h1·굵게·표)', () => preview(p, 'pnew').locator('h1, strong, table').evaluateAll((es) => es.map((e) => e.tagName).join()), (v) => v === 'H1,STRONG,TABLE')
    const html = await preview(p, 'pnew').innerHTML()
    check('미리보기에 <script>·javascript: 링크 없음, 스크립트 안 돎', !/<script/i.test(html) && !/javascript:/i.test(html) && (await p.evaluate(() => window.__pp)) === undefined, html.slice(0, 300))
    await bodyBox(p, 'pnew').fill(`${BODY}\n## 둘째 제목\n`)
    await expect('본문을 고치면 미리보기 갱신', () => textOf(preview(p, 'pnew')), (v) => v.includes('둘째 제목'))
    check('저장 안 됨 표시 · 저장 켜짐', (await dirtyCount(p, 'pnew')) === 1 && (await act(p, 'pnew', 'save').isEnabled()))
    await press(p, act(p, 'pnew', 'save'))
    await expect('저장 -> 카드 키 p<id>', () => pageCards(p), (v) => v.length === 1 && /^p\d+$/.test(v[0]))
    const made = await bySlug(SLUG)
    id = made.id
    const key = `p${id}`
    await card(p, key).waitFor()
    await settle(p)
    check('서버에 비공개로 저장', made.public === false && made.title === TITLE, made)
    check('같은 자리·같은 부모의 편집 카드 + 이음선', rs(cardAt(p, key)) === at && parentOf(p, key) === 'lpage' && (await edges(p)).includes(`lpage>${key}`), { got: rs(cardAt(p, key)), at })
    await expect('카드 제목 = 주소, 저장 안 됨 사라짐', async () => ({ t: await title(p, key), d: await dirtyCount(p, key) }), (v) => v.t.includes(SLUG) && v.d === 0)
    check('저장 뒤 본문 그대로', (await bodyBox(p, key).inputValue()) === `${BODY}\n## 둘째 제목\n`)
    check('[보기] = /page/<slug> 새 창 링크', (await attr(act(p, key, 'view'), 'href')) === `/page/${SLUG}` && (await attr(act(p, key, 'view'), 'target')) === '_blank')
    await expect('접힌 목록 요약 = 비공개 1', () => summary(p, 'lpage'), (v) => v === '공개 0 · 비공개 1')
    // 처음 배치에서는 편집 카드가 접힌 목록 카드에 겹쳐 놓일 수 있어, 겹치지 않는 배치로 다시 열고 이어감
    await go(p, '/admin', { t: EDITING(key), wait: ['lpage', key] })
    await titleBox(p, key).waitFor()
    await expect('목록에 줄(제목·주소) + 비공개 칩', () => textOf(row(p, id)), (v) => v.includes(TITLE) && v.includes(`/page/${SLUG}`) && v.includes('비공개'))
    check('열린 페이지의 목록 줄 표시', (await attr(row(p, id), 'data-open')) === '')
    await look(p, 'pages-editor')
    check('비공개: 로그인 없이 404(HTML·md)', (await read(`/page/${SLUG}`)).status === 404 && (await read(`/page/${SLUG}.md`)).status === 404)
    const mine = await p.context().request.get(`${WEB_URL}/page/${SLUG}`)
    check('비공개: 관리자는 200 + "비공개" 표시', mine.status() === 200 && (await mine.text()).includes('비공개 — 관리자만 봅니다'), mine.status())
  })

  await step('공개로 저장 · 읽기 화면 · 다시 비공개', async () => {
    const key = `p${id}`
    await press(p, act(p, key, 'public-on'))
    check('공개 누름 = 저장 안 됨 표시(아직 비공개)', (await dirtyCount(p, key)) === 1 && (await read(`/page/${SLUG}`)).status === 404)
    await press(p, act(p, key, 'public-off'))
    check('되돌려 누르면 저장 안 됨 사라짐 · 저장 꺼짐', (await dirtyCount(p, key)) === 0 && (await act(p, key, 'save').isDisabled()))
    await press(p, act(p, key, 'public-on'))
    await press(p, act(p, key, 'save'))
    await expect('저장 -> 서버 공개', async () => (await bySlug(SLUG)).public, (v) => v === true)
    const pub = await read(`/page/${SLUG}`)
    check('공개: 로그인 없이 200 + 제목·본문, <script> 없음', pub.status === 200 && pub.text.includes(`<title>${TITLE}</title>`) && pub.text.includes('<table>') && !/<script/i.test(pub.text), { s: pub.status, t: pub.text.slice(-500) })
    const md = await read(`/page/${SLUG}.md`)
    check('원문 .md = text/plain + 쓴 그대로', md.status === 200 && md.headers['content-type'].startsWith('text/plain') && md.text === `${BODY}\n## 둘째 제목\n`, md.headers['content-type'])
    const dl = await read(`/page/${SLUG}.md?download`)
    check('?download = 내려받기 머리말', dl.status === 200 && dl.headers['content-disposition'] === `attachment; filename="${SLUG}.md"`, dl.headers['content-disposition'])
    await expect('목록 줄에서 비공개 칩 사라짐', () => textOf(row(p, id)), (v) => v.includes(TITLE) && !v.includes('비공개'))
    await fit(p)
    const [popup] = await Promise.all([p.context().waitForEvent('page'), act(p, key, 'view').click()])
    await popup.waitForLoadState()
    check('[보기] -> 새 창에 읽는 화면', new URL(popup.url()).pathname === `/page/${SLUG}` && (await popup.locator('main h1').first().innerText()) === TITLE, popup.url())
    await popup.close()
    check('관리 탁자 창은 그대로', pathOf(p) === '/admin')
    await press(p, act(p, key, 'public-off'))
    await press(p, act(p, key, 'save'))
    await expect('비공개로 되돌리면 로그인 없이 404', async () => (await read(`/page/${SLUG}`)).status, (v) => v === 404)
    await expect('목록 줄에 비공개 칩', () => textOf(row(p, id)), (v) => v.includes('비공개'))
  })

  await step('같은 주소 409 · 잘못된 입력 · 새 페이지 닫기 확인', async () => {
    allowStatus(409)
    const total = (await list()).total
    await openNew(p)
    await slugBox(p, 'pnew').fill(SLUG)
    await titleBox(p, 'pnew').fill('f7 겹침')
    await press(p, act(p, 'pnew', 'save'))
    await expect('같은 주소 저장 = 409 오류 글', () => errorText(p, 'pnew'), (v) => v.includes('같은 주소의 페이지가 있습니다'))
    check('카드·서버 개수 그대로', keysOn(p).includes('pnew') && (await list()).total === total)
    await slugBox(p, 'pnew').fill(`${SLUG}-2`)
    check('주소를 고치면 오류 글 사라짐', (await card(p, 'pnew').locator('[data-error]').count()) === 0)
    for (const bad of ['Bad', 'a b', '-ab', 'ab-', 'a_b', '한글']) {
      await slugBox(p, 'pnew').fill(bad)
      check(`잘못된 주소 "${bad}" = 저장 꺼짐 + 안내`, (await act(p, 'pnew', 'save').isDisabled()) && (await textOf(card(p, 'pnew'))).includes('주소는 영문 소문자') && (await slugBox(p, 'pnew').getAttribute('aria-invalid')) === 'true')
    }
    await slugBox(p, 'pnew').fill('f7-ok')
    await titleBox(p, 'pnew').fill('   ')
    check('빈 제목 = 저장 꺼짐', await act(p, 'pnew', 'save').isDisabled())
    await titleBox(p, 'pnew').fill('가'.repeat(121))
    check('제목 121자 = 저장 꺼짐 + 안내', (await act(p, 'pnew', 'save').isDisabled()) && (await textOf(card(p, 'pnew'))).includes('제목은 120자까지'))
    await closeBtn(p, 'pnew')
    check('저장 안 하고 닫기 = 확인 창', (await dialogText(p)).includes('저장하지 않고 닫기'))
    await answer(p, 'cancel')
    check('취소 = 카드·입력 그대로', keysOn(p).includes('pnew') && (await slugBox(p, 'pnew').inputValue()) === 'f7-ok')
    await closeBtn(p, 'pnew')
    await answer(p, 'ok')
    await expect('버리고 닫기 = 카드 닫힘', () => keysOn(p), (v) => !v.includes('pnew'))
    await openNew(p)
    check('다시 열면 빈 칸', (await slugBox(p, 'pnew').inputValue()) === '' && (await dirtyCount(p, 'pnew')) === 0)
    await closeBtn(p, 'pnew')
    check('안 고친 카드는 확인 없이 닫힘', (await p.locator(APPDLG).count()) === 0 && !keysOn(p).includes('pnew'), keysOn(p))
  })

  await step('고친 페이지: 끌어도 남음 · 닫기 확인 · Ctrl+S', async () => {
    const key = `p${id}`
    await titleBox(p, key).fill(`${TITLE} 고침`)
    const before = rs(cardAt(p, key))
    await fit(p)
    await dragBy(p, await headPoint(p, key), 40, 40)
    check('(전제) 카드가 옮겨짐', rs(cardAt(p, key)) !== before, { before, after: rs(cardAt(p, key)) })
    check('끌어 옮겨도 고친 내용 남음', (await titleBox(p, key).inputValue()) === `${TITLE} 고침` && (await dirtyCount(p, key)) === 1)
    await closeBtn(p, key)
    check('고친 페이지 닫기 = 확인 창', (await dialogText(p)).includes('저장하지 않고 닫기'))
    await answer(p, 'ok')
    await expect('카드 닫힘, 서버 제목 그대로', async () => ({ k: keysOn(p).includes(key), t: (await bySlug(SLUG)).title }), (v) => !v.k && v.t === TITLE)
    await raise(p, 'lpage')
    await row(p, id).click()
    await card(p, key).waitFor()
    await settle(p)
    await expect('다시 열면 서버 값 · 저장 안 됨 없음', async () => ({ v: await titleBox(p, key).inputValue(), d: await dirtyCount(p, key) }), (v) => v.v === TITLE && v.d === 0)
    await fit(p)
    await bodyBox(p, key).fill('# Ctrl S\n')
    await bodyBox(p, key).press('Control+s')
    await expect('본문에서 Ctrl+S = 저장', async () => (await A().must('GET', `/admin/pages/${id}`)).body, (v) => v === '# Ctrl S\n')
    await expect('저장 안 됨 사라짐', () => dirtyCount(p, key), (v) => v === 0)
  })

  await step('삭제(확인 창)', async () => {
    allowStatus(404)
    const key = `p${id}`
    await press(p, act(p, key, 'delete'))
    const text = await dialogText(p)
    check('삭제 = 확인 창(제목·주소)', text.includes(`${TITLE} 삭제`) && text.includes(`/page/${SLUG}`), text)
    await answer(p, 'cancel')
    check('취소 = 그대로', keysOn(p).includes(key) && !!(await bySlug(SLUG)))
    await press(p, act(p, key, 'delete'))
    await answer(p, 'ok')
    await expect('삭제 -> 카드 닫힘 · 목록 줄 없음 · 서버 404', async () => ({ k: keysOn(p).includes(key), r: await row(p, id).count(), s: (await A().call('GET', `/admin/pages/${id}`)).status }), (v) => !v.k && v.r === 0 && v.s === 404)
  })

  await step('다른 곳에서 지운 페이지 카드는 닫힘', async () => {
    allowStatus(404)
    const made = await make('f7-gone')
    await go(p, '/admin', { t: [...ADMIN_LISTS, [`p${made.id}`, 448, 0, 864, 640, 'lpage']], wait: ['lpage', `p${made.id}`] })
    await expect('(전제) 편집 카드 열림', () => titleBox(p, `p${made.id}`).inputValue(), (v) => v === 'f7-gone')
    await drop(made.id)
    await p.reload()
    await card(p, 'lpage').waitFor()
    await expect('없는 페이지 카드는 닫힘', () => pageCards(p), (v) => v.length === 0, 10000)
  })

  await step('guide 주소 = 안내 띠 + "서비스 안내" 칩(SG)', async () => {
    await go(p, '/admin')
    await foldCard(p, 'lpage', false)
    await openNew(p)
    check('(전제) 안내 띠 없음', (await card(p, 'pnew').locator('[data-guide-note]').count()) === 0)
    await slugBox(p, 'pnew').fill('guide')
    await expect('주소 guide -> 안내 띠', () => textOf(card(p, 'pnew').locator('[data-guide-note]')), (v) => v.includes('NEXUS_SERVICE_GUIDE'))
    await slugBox(p, 'pnew').fill('guidex')
    check('다른 주소면 띠 사라짐', (await card(p, 'pnew').locator('[data-guide-note]').count()) === 0)
    await slugBox(p, 'pnew').fill('push')
    check('옛 주소 push는 보통 페이지(띠 없음)', (await card(p, 'pnew').locator('[data-guide-note]').count()) === 0)
    await slugBox(p, 'pnew').fill('guide')
    await titleBox(p, 'pnew').fill('서비스 안내')
    await press(p, act(p, 'pnew', 'public-on'))
    await press(p, act(p, 'pnew', 'save'))
    await expect('새 페이지를 공개로 저장 -> 로그인 없이 200', async () => (await read('/page/guide')).status, (v) => v === 200)
    const made = await bySlug('guide')
    await expect('목록에 "서비스 안내" 칩', () => textOf(row(p, made.id)), (v) => v.includes('서비스 안내'))
    check('저장한 편집 카드에도 안내 띠', (await card(p, `p${made.id}`).locator('[data-guide-note]').count()) === 1)
    await look(p, 'pages-guide')
    await drop(made.id)
  })

  await step('목록: 필터·검색·쪽 · 새로고침 유지', async () => {
    for (const x of (await list()).items) await drop(x.id) // 앞 단계가 남긴 것
    const made = []
    for (let i = 1; i <= 12; i++) made.push(await make(`f7-list-${String(i).padStart(2, '0')}`, `목록 ${i}`, i <= 3 ? { public: true } : {}))
    await go(p, '/admin')
    await foldCard(p, 'lpage', false)
    await raise(p, 'lpage')
    const L = card(p, 'lpage')
    const range = () => textOf(L.locator('[data-range]'))
    const filter = (k) => L.locator(`[data-filter="${k}"]`)
    await expect('한 쪽 10줄 · 1–10 / 12', async () => ({ n: await rows(p).count(), r: await range() }), (v) => v.n === 10 && v.r === '1–10 / 12')
    await expect('필터 개수(전체 12 · 공개 3 · 비공개 9)', async () => (await Promise.all(['all', 'public', 'private'].map((k) => textOf(filter(k))))).join('|').replace(/\s/g, ''), (v) => v === '전체12|공개3|비공개9')
    await L.locator('[data-act="next"]').click()
    await expect('다음 쪽 11–12', range, (v) => v === '11–12 / 12')
    await filter('public').click()
    await expect('필터 공개 = 3줄', () => rows(p).count(), (v) => v === 3)
    await L.locator('input[aria-label="검색"]').fill('list-02')
    await expect('주소 검색 1줄', () => rows(p).count(), (v) => v === 1)
    await sleep(300)
    await p.reload()
    await L.waitFor()
    await settle(p)
    await expect('새로고침해도 검색·필터 유지', async () => ({ q: await L.locator('input[aria-label="검색"]').inputValue(), f: await attr(filter('public'), 'aria-pressed') }), (v) => v.q === 'list-02' && v.f === 'true')
    await raise(p, 'lpage')
    await L.locator('input[aria-label="검색"]').fill('')
    await filter('all').click()
    for (const x of made) await drop(x.id)
  })

  await step('편집 카드 모양: 공개 칸 같은 폭 · 오른쪽 벽', async () => {
    const made = await make('f7-wall', '벽 시험')
    const key = `p${made.id}`
    for (const w of [864, 560]) {
      await go(p, '/admin', { t: [...ADMIN_LISTS, [key, 448, 0, w, 640, 'lpage']], wait: ['lpage', key] })
      await titleBox(p, key).waitFor()
      const inner = (await boxOf(card(p, key).locator('[data-card-kind]'))).r - 1
      const [on, off, view, del, save] = await Promise.all(['public-on', 'public-off', 'view', 'delete', 'save'].map((n) => boxOf(act(p, key, n))))
      check(`폭 ${w}: 공개 두 칸 같은 폭`, near(on.w, off.w, 1) && near(on.r, off.l, 2), { on, off })
      check(`폭 ${w}: 공개 오른쪽 칸 끝 = 카드 안쪽 오른쪽 끝(±2)`, near(off.r, inner, 2), { off: off.r, inner })
      check(`폭 ${w}: [보기][삭제][저장] 붙어 있고 [저장] 끝 = 오른쪽 벽(±2)`, near(save.r, inner, 2) && near(view.r, del.l, 2) && near(del.r, save.l, 2) && near(view.t, save.t, 1), { view, del, save, inner })
    }
    await go(p, '/admin', { t: [...ADMIN_LISTS, [key, 448, 0, 832, 640, 'lpage']], wait: ['lpage', key] })
    await titleBox(p, key).waitFor()
    await sleep(800)
    await look(p, 'pages-editor-wide')
    await drop(made.id)
  })

  await step('AR: 자리 되돌리기(메뉴 흐림·켜짐 · 되돌림 · 새로고침)', async () => {
    const made = await make('f7-ar', 'AR 시험')
    const key = `p${made.id}`
    const q = await open({ state: a.state, who: 'ar' })
    await go(q, '/admin', { t: null, cam: null })
    const sameCam = (x, y) => near(x.s, y.s, 0.002) && near(x.tx, y.tx, 1) && near(x.ty, y.ty, 1)
    const still = async (label) => {
      const t = rawT(q), cam = await camOf(q)
      const m = await boardMenu(q)
      check(`${label}: 메뉴 "자리 되돌리기" 흐림`, m.dis, t)
      await pickRow(q, m.row)
      const now = await camOf(q)
      check(`${label}: 흐린 줄을 눌러도 배치·카메라 그대로`, rawT(q) === t && sameCam(now, cam), { t: rawT(q), was: t, cam: round(now), before: round(cam) })
    }
    // 고르기: 결과 글자(want)를 주면 그대로, 없으면 처음 배치(쌓임 순서는 누르기 전 그대로)
    const reset = async (label, want) => {
      const order = keysOn(q).join()
      const m = await boardMenu(q)
      if (!check(`${label}: 메뉴 켜짐`, !m.dis, rawT(q))) return closeBoardMenu(q, m.row)
      await pickRow(q, m.row)
      await expect(`${label}: 고르면 되돌린 배치`, () => rawT(q), (v) => (want ? v === want : sameCards(v, ADMIN_T)))
      check(`${label}: 쌓임(주소 순서) 그대로`, keysOn(q).join() === order, { was: order, now: keysOn(q).join() })
      await expect(`${label}: 모든 카드가 화면 안 · 배율 1 이하`, async () => ({ all: await allVisible(q), s: (await camOf(q)).s }), (v) => v.all && v.s <= 1.001)
    }
    await still('처음 배치')
    await dragBy(q, await headPoint(q, 'ldev'), 320, 64)
    check('(전제) 장비 카드를 끌어 옮김', cardAt(q, 'ldev').x !== 0, rawT(q))
    await reset('머리 띠 끌기 뒤')
    await still('되돌린 뒤')
    await fit(q)
    const r = await rectOf(q, 'list')
    await dragBy(q, { x: r.x + r.w + 3, y: r.y + r.h / 2 }, 120, 0)
    check('(전제) 회원 카드 너비를 바꿈', cardAt(q, 'list').w > 416, rawT(q))
    await reset('크기 바꾼 뒤')
    await foldCard(q, 'ldev', false)
    await foldCard(q, 'ldev', true)
    check('AF: 펼쳤다 접으면 빈틈 없이 처음 자리(페이지 768 · 환경 변수 864)', cardAt(q, 'lpage').y === 768 && cardAt(q, 'lenv').y === 864, rawT(q))
    await still('펼쳤다 접은 뒤')

    // 섞은 배치: 회원 접힘·장비 펼침, 카드 연 곳 = 페이지 목록(편집·새 페이지) / 편집 카드(장비) / 없음(장비 등록). 자리 = 손계산
    const messy = [['df4-chk', -900, -500, 600, 500, key], [key, 1500, 900, 704, 496, 'lpage'], ['list', 200, 128, 496, 704, null, true], ['new', -704, 304, 400, 304], ['ldev', 896, 48, 704, 896], ['lpage', 48, 2000, 496, 704, null, true], ['pnew', 2000, -896, 608, 448, 'lpage'], ['lenv', 2600, 40, 560, 640, null, true]]
    // 환경 변수(560폭)가 페이지 목록 아래를 막아 편집 카드는 왼쪽(-896,768). 새 페이지는 부모 둘레 네 곳이 다 막혀 placeFree가 가장 오른쪽 카드(장비 등록, 끝 928)의 오른쪽 (960,768)
    const want = `df4-chk@-896_1440_480_432@${key},${key}@-896_768_864_640@lpage,list@0_0_416_640@@f,new@448_0_480_432,ldev@0_96_416_640,lpage@0_768_416_640@@f,pnew@960_768_864_640@lpage,lenv@0_864_560_640@@f`
    await go(q, '/admin', { t: messy, wait: messy.map((c) => c[0]) })
    const lines = await edges(q)
    await reset('섞은 배치(편집·새 카드·장비)', want)
    check('섞은 배치: 이음선 그대로', JSON.stringify(await edges(q)) === JSON.stringify(lines), { was: lines, now: await edges(q) })
    await look(q, 'ar-mixed')
    await still('섞은 배치 되돌린 뒤')
    await q.reload()
    await card(q, key).waitFor()
    await settle(q, 800)
    check('새로고침해도 되돌린 배치 그대로(주소에 들어감)', rawT(q) === want, rawT(q))
    await still('새로고침 뒤')
    await drop(made.id)
  })

  await step('AU: 빈 주소 = 기억한 배치·카메라 · 새로고침', async () => {
    const q = await open({ state: a.state, who: 'au' })
    await go(q, '/admin', { t: null, cam: null })
    await foldCard(q, 'list', true)
    await foldCard(q, 'ldev', false)
    await fit(q)
    await dragBy(q, await headPoint(q, 'lpage'), 200, 0)
    await zoomOut(q)
    await settle(q, 900)
    const want = rawT(q), cam = await camOf(q)
    const camParam = () => new URL(q.url()).searchParams.get('cam')
    check('(전제) 배치·접힘을 바꿈', want !== DEFAULT_T && !!camParam(), want)
    const same = async () => {
      const k = await camOf(q)
      return { t: rawT(q), cam: near(k.s, cam.s, 0.002) && near(k.tx, cam.tx, 1) && near(k.ty, cam.ty, 1), now: round(k), want: round(cam) }
    }
    await goMenu(q, 'mine')
    check('/devices는 자기 배치(관리자 것이 섞이지 않음)', pathOf(q) === '/devices' && rawT(q) === 'list@0_0_416_640', rawT(q))
    await goMenu(q, 'admin')
    await expect('알약 메뉴로 빈 /admin -> 배치·접힘·카메라 복원', same, (v) => v.t === want && v.cam)
    await q.goto(`${WEB_URL}/devices`)
    await q.waitForSelector('[data-board-host]')
    await settle(q)
    await q.goto(`${WEB_URL}/admin`)
    await card(q, 'lpage').waitFor()
    await settle(q, 600)
    await expect('주소창에 /admin만 -> 복원(카메라 포함)', same, (v) => v.t === want && v.cam)
    await q.goBack()
    await settle(q, 600)
    check('바꿔 여는 것은 기록에 안 남음(뒤로 = /devices)', pathOf(q) === '/devices', q.url())
    await q.goForward()
    await card(q, 'lpage').waitFor()
    await settle(q, 600)
    await q.reload()
    await card(q, 'lpage').waitFor()
    await settle(q, 600)
    await expect('새로고침 복원', same, (v) => v.t === want && v.cam)
    await go(q, '/admin', { t: ADMIN_LISTS })
    check('?t=를 직접 주면 기억보다 주소가 우선', rawT(q) === DEFAULT_T, rawT(q))
  })

  await step('AU-2: 긴 주소 안내', async () => {
    const q = await open({ state: a.state, who: 'long' })
    const made = []
    for (let i = 1; i <= 120; i++) made.push(await make(`f7-long-${String(i).padStart(3, '0')}`))
    const t = [...ADMIN_LISTS, ...made.map((x) => [`p${x.id}`, 448, 0, 560, 416, 'lpage'])]
    await go(q, '/admin', { t: ADMIN_LISTS })
    check('짧은 주소에는 안내 없음', (await q.locator(WARN).count()) === 0, q.url().length)
    await go(q, '/admin', { t, wait: ['lpage', `p${made.at(-1).id}`] })
    await settle(q, 1500)
    check('페이지 카드 120개 열림', pageCards(q).length === 120 && (await q.locator('[data-board-item]').count()) === 124, pageCards(q).length)
    await expect('주소 2000자 넘음 -> 안내', async () => ({ n: q.url().length, w: await textOf(q.locator(WARN)) }), (v) => v.n > 2000 && v.w === '열린 카드가 많습니다. 안 쓰는 카드를 닫아 주세요')
    check('안내는 누름을 가로채지 않음', (await q.locator(WARN).evaluate((e) => getComputedStyle(e).pointerEvents)) === 'none')
    await look(q, 'pages-url-warn')
    await q.goto(`${WEB_URL}/admin`)
    await card(q, 'lpage').waitFor()
    await settle(q, 1500)
    check('긴 배치도 빈 주소에서 복원 + 안내(막지 않음)', pageCards(q).length === 120 && (await q.locator(WARN).count()) === 1, pageCards(q).length)
    // 위 카드부터 닫음: 처음 둘은 실제 누름, 나머지는 click 이벤트
    let last = q.url().length, closed = 0
    for (let i = made.length - 1; i >= 0 && (await q.locator(WARN).count()); i--) {
      const key = `p${made[i].id}`
      last = q.url().length
      const x = card(q, key).locator('[data-card-head] [data-act="close"]')
      if (closed < 2) await x.click()
      else await x.dispatchEvent('click')
      await waitFor(() => !keysOn(q).includes(key))
      await sleep(30)
      // 주소가 먼저 바뀌고 안내는 다음 렌더에서 따라옴 -> 둘이 맞을 때까지(안 맞으면 마지막 판정이 잡음)
      await waitFor(async () => (await q.locator(WARN).count()) > 0 === q.url().length > 2000, 1000)
      closed++
    }
    info(`긴 주소: ${closed}개 닫아 ${q.url().length}자(직전 ${last}자), 남은 페이지 카드 ${pageCards(q).length}`)
    check('카드를 닫아 2000자 이하가 되면 안내 사라짐(직전은 넘었음)', (await q.locator(WARN).count()) === 0 && q.url().length <= 2000 && last > 2000, { now: q.url().length, last })
    for (const x of made) await drop(x.id)
  })

  await step('옛 주소(list만·목록 셋) -> 빠진 목록 카드가 아래에 접혀 붙음', async () => {
    const q = await open({ state: a.state, who: 'old-url' })
    await go(q, '/admin', { t: 'list@0_0_416_640' })
    check('장비·페이지·환경 변수가 회원 카드 아래에 접혀 붙음', rawT(q) === 'ldev@0_672_416_640@@f,lpage@0_768_416_640@@f,lenv@0_864_560_640@@f,list@0_0_416_640', rawT(q))
    await go(q, '/admin', { t: 'list@320_128_416_640' })
    check('옮겨 둔 회원 카드면 그 아래에', rawT(q) === 'ldev@320_800_416_640@@f,lpage@320_896_416_640@@f,lenv@320_992_560_640@@f,list@320_128_416_640', rawT(q))
    await go(q, '/admin', { t: 'list@0_0_416_640@@f' })
    check('접힌 회원 카드면 접힌 높이 바로 아래', rawT(q) === 'ldev@0_96_416_640@@f,lpage@0_192_416_640@@f,lenv@0_288_560_640@@f,list@0_0_416_640@@f', rawT(q))
    await go(q, '/admin', { t: 'list@0_0_416_640,ldev@0_672_416_640@@f,lpage@0_768_416_640@@f' })
    check('GE 전에 기억한 목록 셋 주소 -> 환경 변수 카드만 맨 아래에 접혀 붙음', rawT(q) === 'lenv@0_864_560_640@@f,list@0_0_416_640,ldev@0_672_416_640@@f,lpage@0_768_416_640@@f', rawT(q))
  })

  await step('비관리자', async () => {
    const q = await open({ state: m.state, who: 'pages-member' })
    await q.goto(`${WEB_URL}/admin`)
    await q.waitForSelector('[data-board-host]')
    await settle(q)
    check('보통 회원 /admin -> /(탁자)', pathOf(q) === '/' && (await q.locator('[data-admin-page]').count()) === 0, pathOf(q))
    check('보통 회원의 페이지 API = 403', (await m.api.call('GET', '/admin/pages')).status === 403)
    await go(q, '/devices', { t: 'list@0_0_416_640,ldev@448_0_416_640,lpage@896_0_416_640,pnew@0_672_864_640,p1@0_0_864_640,lenv@0_0_560_640' })
    await expect('/devices는 장비·페이지·환경 변수 목록·페이지 카드 키를 버림', async () => rawT(q), (v) => v === 'list@0_0_416_640')
  })

  info(`남은 페이지 ${(await list()).total} · 마지막 카드 ${layout(p).length}`)
}
