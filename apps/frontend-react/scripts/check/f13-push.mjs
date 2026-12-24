// F13(웹 푸시 화면) 프론트 시험: 격리 환경(임시 DB + supervisor 5051 + vite 5062)에서 headless Chrome으로 PC(1280x800)·폰(390x844 터치)의 알림 칸·패널·받은 알림·설정·보내기·손님을 확인한다.
// 서버 API 자체는 scripts/check/supervisor/push.py 몫(429/431) — 여기서는 화면에 보이는 것과 누른 결과(서버 값 확인 포함)를 본다. 개발 서버·개발 DB는 안 건드림. f4-cards·f5-*·supervisor/*.py와 동시에 돌리지 않음
// 실행: node scripts/check/f13-push.mjs   환경변수: ONLY=bell,panel,inbox,settings,send,guest,look  SUPERVISOR_BIN(빌드 건너뜀) KEEP=1   (worker는 안 쓰므로 빌드하지 않음)
// 기준 = 약속 문서(vault REF-web-push.md "화면 시안"·REF-web-push-api.md). 값(간격·크기·글)은 앱 상수를 읽지 않고 시험 파일에 직접 적었다.
// 진짜 구독·OS 알림은 headless로 안 됨(WP7 실기기 확인) -> 상태별 브라우저 줄은 Notification·PushManager·서비스 워커를 흉내 내서 보며, 이름에 "(흉내)"를 붙인다
import { chromium } from 'playwright-core'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { dbExists, startEnv } from './f4-env.mjs'
import { ERR, FIVE, allow, unexpectedErrors } from './f4-lib.mjs'
import {
  APPDLG, BELL, BODY, CLIP, IPHONE_UA, OUT13, PANEL, PC, PILL, T, WEB_URL, account, answer, attr, bodyText, bulkInbox, check, clearInboxOf, clipboard, closeAll, cnt, configFails, configOf, dialogText, fakeKeys,
  fakePushInit, fakeVapid, forgetSendKey, goHome, hits, info, inboxOf, isDark, itemOf, makeWorld, noScrollX, notes, open, openPanel, paperRect, pillRect, pressCenter, rectOf, results, rowsCount, scrollBodyEnd,
  sendFrom, setGroup, shot, sleep, sql, step, subCount, tab, titlesOf, txt, unreadOf, waitFor, waitUnread, within, world, BOARD_NAME,
} from './f13-lib.mjs'

process.env.WORKER_BIN ??= '/bin/true' // worker는 이 시험이 안 씀(f4-env가 빌드를 건너뜀)
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const near = (v, want, tol) => Math.abs(v - want) <= tol
const bgOf = (p) => p.locator(BELL).evaluate((e) => getComputedStyle(e).backgroundColor)
const sw = (z) => `[data-push-zone="${z.id}"] [role=switch]`
const GAP_NOTE = '약속 밖'

// ============================================================ bell: 알림 칸
async function gBell() {
  const { a, b, c } = world
  await clearInboxOf(a)

  await step('PC 알림 칸', async () => {
    const p = await open({ state: a.state, who: 'bell-pc' })
    await goHome(p)
    check('종이 오른쪽 알약(data-corner-pill=r) 안에 있음', (await cnt(p, `${PILL} ${BELL}`)) === 1)
    check('안 읽음 0: data-push-unread=0 · 수 글자 없음 · aria-label=알림', (await unreadOf(p)) === 0 && (await cnt(p, '[data-push-count]')) === 0 && (await attr(p, BELL, 'aria-label')) === '알림', { unread: await unreadOf(p) })
    const bg0 = await bgOf(p)
    const pill = await rectOf(p, PILL), bell = await rectOf(p, BELL), acct = await rectOf(p, `${PILL} [aria-label="계정"]`)
    check('종이 알약 안 왼쪽 끝(테두리 1px 안쪽)', bell.x >= pill.x && bell.x - pill.x <= 2.5, { pill, bell })
    check('알림 칸과 계정 칸 사이 1px', near(acct.x - bell.r, 1, 0.6), { gap: acct.x - bell.r })
    check('알림 칸 높이 = 알약 안쪽 높이(테두리 2px 뺀 값)', near(bell.h, pill.h - 2, 1), { bell: bell.h, pill: pill.h })

    const r1 = await sendFrom(b, { to: [a.pushKey], title: '빌드 끝', body: 'ok' })
    check('전제: b -> a 보내기 200 · sent 1', r1.status === 200 && r1.body?.sent?.length === 1, r1)
    check('다른 계정이 보내면 새로고침 없이 수가 1로 늘어남(PUSH:CHANGE)', await waitUnread(p, 1), await unreadOf(p))
    check('수 글자 = 1 · aria-label = 알림 1개 안 읽음', (await txt(p, '[data-push-count]')) === '1' && (await attr(p, BELL, 'aria-label')) === '알림 1개 안 읽음')
    check('안 읽음이 있으면 칸 바탕색이 생김(0일 때와 다름)', (await bgOf(p)) !== bg0, { bg0, now: await bgOf(p) })
    await sendFrom(c, { to: [a.pushKey], title: '두 번째' })
    check('두 번째를 받으면 2', await waitUnread(p, 2), await unreadOf(p))
    await clearInboxOf(a)
    check('알림이 지워지면 새로고침 없이 0 · 수 글자 사라짐', (await waitUnread(p, 0)) && (await cnt(p, '[data-push-count]')) === 0)

    bulkInbox(a, 100)
    await goHome(p)
    check('100개 안 읽음 = 수 글자 99+', (await txt(p, '[data-push-count]')) === '99+' && (await unreadOf(p)) === 100, { text: await txt(p, '[data-push-count]'), unread: await unreadOf(p) })
    await clearInboxOf(a)
  })

  await step('폰 알림 칸', async () => {
    const p = await open({ phone: true, state: a.state, who: 'bell-phone' })
    await goHome(p)
    const pill = await rectOf(p, PILL), bell = await rectOf(p, BELL), acct = await rectOf(p, `${PILL} [aria-label="계정"]`)
    check('폰: 종이 알약 안 왼쪽 · 칸 사이 1px · 알약이 화면 안', bell.x >= pill.x && near(acct.x - bell.r, 1, 0.6) && pill.r <= 390, { pill, bell, acct })
    check('폰: 알림 칸 높이 = 알약 안쪽 높이', near(bell.h, pill.h - 2, 1), { bell: bell.h, pill: pill.h })
    check('폰: 왼쪽 알약(탁자)과 겹치지 않음', await p.evaluate(() => {
      const l = document.querySelector('[data-corner-pill="l"]')?.getBoundingClientRect(), r = document.querySelector('[data-corner-pill="r"]')?.getBoundingClientRect()
      return !l || !r || l.right <= r.left + 0.5
    }))
    await sendFrom(b, { to: [a.pushKey], title: '폰 확인' })
    check('폰: 보내면 수 1', await waitUnread(p, 1), await unreadOf(p))
    check('폰: 가로 넘침 없음', await noScrollX(p))
    await clearInboxOf(a)
  })
}

// ============================================================ panel: 패널 위치·크기·열고 닫기
// PC 패널 상자 검사(약속: 알약 위에 붙고, 화면 안, 폭 400, 높이 min(560px, 70vh) 고정)
async function pcBox(p, tag, wantH) {
  const pr = await paperRect(p), pill = await pillRect(p), vp = p.viewportSize()
  check(`${tag}: 화면 안(위·아래·양옆 넘침 없음)`, pr.y >= 0 && pr.x >= 0 && pr.r <= vp.width && pr.b <= vp.height, { pr, vp })
  check(`${tag}: 알약 위에 붙음(아래가 알약 위 0~12px)`, pr.b <= pill.y + 0.5 && pill.y - pr.b <= 12, { gap: pill.y - pr.b })
  check(`${tag}: 알약을 안 가림(겹침 없음)`, !(pr.r > pill.x && pr.x < pill.r && pr.b > pill.y && pr.y < pill.b), { pr, pill })
  check(`${tag}: 오른쪽 끝이 알약 오른쪽 끝보다 안쪽 16px 이내(MUI Popover 화면 가장자리 여백 16px)`, pr.r <= pill.r + 0.5 && pill.r - pr.r <= 16, { pr: pr.r, pill: pill.r })
  check(`${tag}: 폭 400`, near(pr.w, 400, 1), pr.w)
  check(`${tag}: 높이 = min(560, 70vh) = ${wantH}`, near(pr.h, wantH, 1.5), pr.h)
  return pr
}
// 스크롤해서 맨 아래 단추를 누를 수 있는지: 몸통 안에 보이고 · 다른 것에 안 가려지고
async function reachable(p, s) {
  const body = await rectOf(p, BODY), r = await rectOf(p, s)
  return { ok: r.y >= body.y - 0.5 && r.b <= body.b + 0.5 && (await hits(p, s)), body, r }
}

async function gPanel() {
  const { a } = world
  await clearInboxOf(a)
  let h0 = 0

  await step('PC 패널(알림 0개)', async () => {
    const p = await open({ state: a.state, permissions: CLIP, who: 'panel-pc' })
    await goHome(p)
    await openPanel(p)
    h0 = (await pcBox(p, 'PC 알림 0개', 560)).h
    const tabs = await p.locator('[data-push-tab]').evaluateAll((els) => els.map((e) => [e.getAttribute('data-push-tab'), e.textContent.trim(), e.getAttribute('aria-selected')]))
    check('탭 3개 = 받은 알림 · 설정 · 보내기(회원), 처음 = 받은 알림', JSON.stringify(tabs) === JSON.stringify([['inbox', '받은 알림', 'true'], ['settings', '설정', 'false'], ['send', '보내기', 'false']]), tabs)
    check('PC: 닫기 단추(push-close) 없음', (await cnt(p, '[data-act=push-close]')) === 0)
    check('몸통 높이 200 이상', (await rectOf(p, BODY)).h >= 200)

    // 맨 아래 단추를 스크롤로 누름
    await tab(p, 'settings')
    await scrollBodyEnd(p)
    const k = await reachable(p, '[data-act=push-key-copy]')
    check('설정: 맨 아래 공개키 `복사`가 몸통 안에서 눌림', k.ok, k)
    await pressCenter(p, '[data-act=push-key-copy]')
    check('설정: 누르면 `복사됨`', (await waitFor(async () => (await txt(p, '[data-act=push-key-copy]')) === '복사됨', 3000)), await txt(p, '[data-act=push-key-copy]'))
    await tab(p, 'send')
    await p.waitForSelector('[data-push-target]', { timeout: 8000 })
    await scrollBodyEnd(p)
    const e1 = await reachable(p, '[data-act=example-copy]'), e2 = await reachable(p, '[data-act=example-hook]')
    check('보내기: 맨 아래 `예 복사`·`Claude Stop 훅 예`가 몸통 안에서 눌림', e1.ok && e2.ok, { e1, e2 })
    await pressCenter(p, '[data-act=example-copy]')
    check('보내기: `예 복사`를 누르면 `복사됨`', await waitFor(async () => (await txt(p, '[data-act=example-copy]')) === '복사됨', 3000))
    await pressCenter(p, '[data-act=example-hook]')
    check('보내기: 맨 아래 훅 단추를 누르면 훅 창이 열림', await p.locator('[data-dialog=push-hook]').waitFor({ timeout: 4000 }).then(() => true, () => false))
    await p.locator('[data-dialog=push-hook] [data-dialog-btn=close]').click()
    await p.locator('[data-dialog=push-hook]').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {})

    // 바깥 누름
    await p.mouse.click(640, 250)
    check('바깥(탁자)을 누르면 패널이 닫힘', await waitFor(async () => (await cnt(p, PANEL)) === 0, 3000))
    await openPanel(p)
    await p.keyboard.press('Escape')
    check(`Esc로도 닫힘 (${GAP_NOTE})`, await waitFor(async () => (await cnt(p, PANEL)) === 0, 3000))
  })

  await step('PC 패널(알림 많음) · 짧은 화면', async () => {
    bulkInbox(a, 45)
    const p = await open({ state: a.state, who: 'panel-pc-many' })
    await goHome(p)
    await openPanel(p)
    await waitFor(async () => (await rowsCount(p)) >= 30, 6000)
    const pr = await pcBox(p, 'PC 알림 많음', 560)
    check('알림 0개일 때와 패널 높이가 같음(내용이 자라도 높이 고정)', near(pr.h, h0, 1), { h0, many: pr.h })
    await scrollBodyEnd(p)
    const more = await reachable(p, '[data-act=inbox-more]')
    check('받은 알림: 맨 아래 `더 보기`가 몸통 안에서 눌림', more.ok, more)
    check('몸통이 패널 안에서 스크롤됨(내용이 몸통보다 큼)', await p.locator(BODY).evaluate((e) => e.scrollHeight > e.clientHeight + 50))

    await p.keyboard.press('Escape')
    await p.setViewportSize({ width: 1280, height: 500 })
    await sleep(300)
    await openPanel(p)
    await pcBox(p, 'PC 짧은 화면(높이 500)', 350)
    await p.keyboard.press('Escape')
    await p.setViewportSize({ width: 1280, height: 800 })
    await clearInboxOf(a)
  })

  await step('PC 패널 안 키가 탁자 단축키로 새지 않음', async () => {
    // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
    await a.api.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
    const p = await open({ state: a.state, who: 'panel-key' })
    await goHome(p)
    // 대조군: 패널이 없을 때 Alt를 0.45초 누르면 길게 누름 게이지가 떠야 시험이 의미 있음
    await p.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur())
    await p.keyboard.down('Alt')
    await sleep(450)
    const control = await cnt(p, '[data-hold-gauge]')
    await p.keyboard.up('Alt')
    await sleep(200)
    if (!control) return void info('대조군 실패: 패널 없이 Alt를 눌러도 게이지(data-hold-gauge)가 안 보여 키 새는지 판정 불가(시험 한계)')
    await openPanel(p)
    await p.locator('[data-push-tab=inbox]').click() // 포커스를 패널 안으로
    const where = await p.evaluate(() => {
      const t = document.activeElement
      return { tag: t?.tagName, role: t?.closest('[role]')?.getAttribute('role'), inPanel: !!t?.closest('[data-push-panel]') }
    })
    await p.keyboard.down('Alt')
    await sleep(450)
    const leaked = await cnt(p, '[data-hold-gauge]')
    await sleep(500) // 0.8초(HOLD_FIRE_MS)를 넘겨 모드가 실제로 바뀌는지까지
    const moved = await cnt(p, '[data-cam-pill]')
    await p.keyboard.up('Alt')
    check('패널 안에서 Alt를 길게 눌러도 탁자 길게 누름 게이지·이동 모드가 안 켜짐(키 안 샘)', leaked === 0 && moved === 0, { 게이지: leaked, 이동모드알약: moved, 포커스: where, 원인후보: 'Popover 종이는 role=dialog가 아니라 CameraTools skipKey([role=dialog])에 안 걸림' })
    await p.keyboard.press('Escape')
  })

  await step('폰 패널(시트)', async () => {
    bulkInbox(a, 45)
    const p = await open({ phone: true, permissions: CLIP, state: a.state, who: 'panel-phone' })
    await goHome(p)
    await openPanel(p, true)
    await waitFor(async () => (await rowsCount(p)) >= 30, 6000)
    const pr = await paperRect(p), vp = p.viewportSize()
    check('폰: 아래에서 올라오는 시트 — 폭 꽉(390) · 맨 아래에 붙음', near(pr.x, 0, 1) && near(pr.w, 390, 1) && near(pr.b, vp.height, 1.5), pr)
    check('폰: 높이 화면의 75% 이하 · 화면 안', pr.h <= vp.height * 0.75 + 1 && pr.y >= 0, { h: pr.h, max: vp.height * 0.75 })
    check('폰: 가로 넘침 없음', await noScrollX(p))
    const tabs = await p.locator('[data-push-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-push-tab')))
    check('폰: 탭 3개', JSON.stringify(tabs) === JSON.stringify(['inbox', 'settings', 'send']), tabs)
    const close = await rectOf(p, '[data-act=push-close]'), acts = await rectOf(p, '[data-act=inbox-read-all]'), tabBar = await rectOf(p, '[data-push-tab=inbox]')
    check('폰: `닫기`가 머리 줄 오른쪽에 있음', close.r > pr.r - 40 && close.y < tabBar.b, { close, tabBar })
    check('폰: `모두 읽음`·`비우기`는 탭 줄 아래 줄에 있음', acts.y >= tabBar.b - 1, { acts, tabBar })
    await scrollBodyEnd(p)
    const more = await reachable(p, '[data-act=inbox-more]')
    check('폰: 받은 알림 맨 아래 `더 보기`가 눌림', more.ok, more)
    await tab(p, 'settings', true)
    await scrollBodyEnd(p)
    const k = await reachable(p, '[data-act=push-key-copy]')
    check('폰: 설정 맨 아래 공개키 `복사`가 눌림', k.ok, k)
    await tab(p, 'send', true)
    await p.waitForSelector('[data-push-target]', { timeout: 8000 })
    await scrollBodyEnd(p)
    const e1 = await reachable(p, '[data-act=example-copy]')
    check('폰: 보내기 맨 아래 `예 복사`가 눌림', e1.ok, e1)
    await pressCenter(p, '[data-act=example-copy]', true)
    check('폰: `예 복사`를 누르면 `복사됨`', await waitFor(async () => (await txt(p, '[data-act=example-copy]')) === '복사됨', 3000))
    await p.locator('[data-act=push-close]').tap()
    check('폰: `닫기`를 누르면 시트가 닫힘', await waitFor(async () => (await cnt(p, PANEL)) === 0, 3000))
    await openPanel(p, true)
    await p.touchscreen.tap(195, 60)
    check('폰: 시트 밖(위쪽 탁자)을 누르면 닫힘', await waitFor(async () => (await cnt(p, PANEL)) === 0, 3000))
    await clearInboxOf(a)
    await openPanel(p, true)
    await sleep(500)
    const e = await paperRect(p)
    check('폰: 알림 0개여도 시트가 화면 안', e.y >= 0 && e.b <= p.viewportSize().height + 1 && near(e.w, 390, 1), e)
  })
}

// ============================================================ inbox: 받은 알림
async function gInbox() {
  const { a, b, c, hash } = world
  await clearInboxOf(a)
  const LONG = '첫째 줄\n둘째 줄\n셋째 줄\n넷째 줄 — 펼치기 전에는 두 줄까지만 보여야 합니다'
  const link = `/b/${hash}?cam=0,0,1`
  const r1 = await sendFrom(b, { to: [a.pushKey], title: 'T1 긴 본문', body: LONG })
  const r2 = await sendFrom(c, { to: [a.pushKey], title: 'T2 링크', body: '링크 있는 알림', link })
  const r3 = await sendFrom(a, { title: 'T3 내가 보냄', body: '나에게' })
  check('전제: 보내기 셋 200', [r1, r2, r3].every((r) => r.status === 200), [r1.status, r2.status, r3.status])
  const clampOf = (row) => row.locator('[data-push-text]').evaluate((e) => ({ clamp: getComputedStyle(e).webkitLineClamp, cut: e.scrollHeight > e.clientHeight + 1, h: Math.round(e.clientHeight) }))

  await step('PC 받은 알림', async () => {
    const p = await open({ state: a.state, who: 'inbox-pc' })
    await goHome(p)
    check('안 읽음 3', await waitUnread(p, 3), await unreadOf(p))
    await openPanel(p)
    await waitFor(async () => (await rowsCount(p)) === 3, 6000)
    check('최신순(T3 · T2 · T1)', JSON.stringify(await titlesOf(p)) === JSON.stringify(['T3 내가 보냄', 'T2 링크', 'T1 긴 본문']), await titlesOf(p))
    check('안 읽음 표시(data-unread) 3줄', (await cnt(p, '[data-push-item][data-unread]')) === 3)
    check('보낸 사람 = 나 · f13-c · f13-b', JSON.stringify((await p.locator('[data-push-sender]').allInnerTexts()).map((t) => t.trim())) === JSON.stringify(['나', 'f13-c', 'f13-b']), await p.locator('[data-push-sender]').allInnerTexts())
    check('시각 라벨 = 방금(세 줄 모두)', JSON.stringify((await p.locator('[data-push-time]').allInnerTexts()).map((t) => t.trim())) === JSON.stringify(['방금', '방금', '방금']), await p.locator('[data-push-time]').allInnerTexts())
    check('맨 아래 7일 안내 글', (await bodyText(p)).includes('7일 지난 알림은 자동으로 지워집니다'))
    check('`열기`는 링크 있는 줄(T2)에만', (await cnt(p, '[data-act=inbox-open]')) === 1 && (await itemOf(p, 'T2 링크').locator('[data-act=inbox-open]').count()) === 1)
    check('`모두 읽음`·`비우기`가 머리 줄에 있고 켜져 있음', (await p.locator('[data-act=inbox-read-all]').isEnabled()) && (await p.locator('[data-act=inbox-clear]').isEnabled()))

    // 펼침 + 읽음
    const t1 = itemOf(p, 'T1 긴 본문')
    const before = await clampOf(t1)
    check('접힌 본문 = 두 줄까지만(자름)', before.clamp === '2' && before.cut, before)
    await t1.locator('[role=button]').click({ position: { x: 40, y: 14 } })
    check('행 본문을 누르면 펼쳐짐(aria-expanded=true)', await waitFor(async () => (await t1.locator('[role=button]').getAttribute('aria-expanded')) === 'true', 2000))
    const after = await clampOf(t1)
    check('펼친 본문 = 자르지 않음 · 더 커짐', after.clamp === 'none' && !after.cut && after.h > before.h, { before, after })
    check('펼치면서 읽음(안 읽음 표시 사라짐) · 칸 수 2', !(await t1.getAttribute('data-unread') !== null) && (await waitUnread(p, 2)), { unread: await unreadOf(p) })
    await t1.locator('[role=button]').click({ position: { x: 40, y: 14 } })
    check('다시 누르면 접힘 · 수는 그대로 2', (await waitFor(async () => (await clampOf(t1)).clamp === '2', 2000)) && (await unreadOf(p)) === 2)

    // 열기 = 이동 + 패널 닫힘
    await itemOf(p, 'T2 링크').locator('[data-act=inbox-open]').click()
    check('`열기` = 그 주소(/b/<탁자>)로 이동', await waitFor(() => new URL(p.url()).pathname === `/b/${hash}`, 6000), p.url())
    check('`열기` = 패널이 닫힘', await waitFor(async () => (await cnt(p, PANEL)) === 0, 3000))
    check('`열기`를 누른 알림이 읽음 처리돼 수 1', await waitUnread(p, 1), await unreadOf(p))
    await p.waitForSelector(BELL)
    await openPanel(p)
    await waitFor(async () => (await rowsCount(p)) === 3, 6000)
    check('다시 열면 T2는 읽음 · T3만 안 읽음', (await cnt(p, '[data-push-item][data-unread]')) === 1 && (await itemOf(p, 'T3 내가 보냄').getAttribute('data-unread')) !== null)

    // 지우기
    await itemOf(p, 'T3 내가 보냄').locator('[data-act=inbox-del]').click()
    check('지우기(×) = 그 줄이 사라지고 수 0', (await waitFor(async () => (await rowsCount(p)) === 2, 3000)) && (await waitUnread(p, 0)), await titlesOf(p))
    check('지우기 = 서버에서도 지워짐', !(await inboxOf(a)).some((x) => x.title === 'T3 내가 보냄'))

    // 새로 받음(패널이 열린 채) + 모두 읽음
    await sendFrom(b, { to: [a.pushKey], title: 'T4' })
    await sendFrom(c, { to: [a.pushKey], title: 'T5' })
    check('패널이 열린 채 새 알림을 받으면 새로고침 없이 맨 위에 생김', await waitFor(async () => JSON.stringify((await titlesOf(p)).slice(0, 2)) === JSON.stringify(['T5', 'T4']), 6000), await titlesOf(p))
    check('새 알림 2줄이 안 읽음 · 수 2', (await cnt(p, '[data-push-item][data-unread]')) === 2 && (await waitUnread(p, 2)))
    await p.locator('[data-act=inbox-read-all]').click()
    check('`모두 읽음` = 안 읽음 표시 모두 사라짐 · 수 0', (await waitFor(async () => (await cnt(p, '[data-push-item][data-unread]')) === 0, 3000)) && (await waitUnread(p, 0)))
    check('`모두 읽음`은 안 읽음이 없으면 꺼짐', await p.locator('[data-act=inbox-read-all]').isDisabled())
    check('`모두 읽음` = 서버 unread 0', (await configOf(a)).unread === 0)

    // 비우기: 취소 -> 확인
    await p.locator('[data-act=inbox-clear]').click()
    const txtDlg = await dialogText(p)
    check('비우기 확인 창: 제목·개수·되돌릴 수 없음', txtDlg.includes('알림 비우기') && txtDlg.includes('4개') && txtDlg.includes('되돌릴 수 없습니다'), txtDlg)
    await answer(p, 'cancel')
    check('비우기 취소 = 그대로 4줄(서버도)', (await rowsCount(p)) === 4 && (await inboxOf(a)).length === 4)
    await p.locator('[data-act=inbox-clear]').click()
    await dialogText(p)
    await answer(p, 'ok')
    check('비우기 확인 = 줄 0 · 서버도 0', (await waitFor(async () => (await rowsCount(p)) === 0, 3000)) && (await inboxOf(a)).length === 0)
    check('빈 목록 글 "받은 알림이 없습니다"', (await bodyText(p)).includes('받은 알림이 없습니다'))
    check('빈 목록: `모두 읽음`·`비우기` 꺼짐 · 7일 안내는 그대로', (await p.locator('[data-act=inbox-read-all]').isDisabled()) && (await p.locator('[data-act=inbox-clear]').isDisabled()) && (await bodyText(p)).includes('7일 지난 알림은 자동으로 지워집니다'))
    check('빈 목록: `더 보기` 없음', (await cnt(p, '[data-act=inbox-more]')) === 0)

    // 더 보기
    bulkInbox(a, 45)
    await goHome(p)
    await openPanel(p)
    check('45개: 처음엔 30줄 + `더 보기`', (await waitFor(async () => (await rowsCount(p)) === 30, 6000)) && (await cnt(p, '[data-act=inbox-more]')) === 1, await rowsCount(p))
    const t = await titlesOf(p)
    check('처음 쪽 최신순(대량 45 … 대량 16)', t[0] === '대량 45' && t[29] === '대량 16', [t[0], t[29]])
    await p.locator('[data-act=inbox-more]').click()
    check('`더 보기` = 15줄 더(45줄) · 버튼 사라짐', (await waitFor(async () => (await rowsCount(p)) === 45, 5000)) && (await cnt(p, '[data-act=inbox-more]')) === 0, await rowsCount(p))
    const t2 = await titlesOf(p)
    check('더 읽은 뒤에도 최신순 · 중복 없음(대량 45 … 대량 1)', t2[0] === '대량 45' && t2[44] === '대량 1' && new Set(t2).size === 45, [t2[0], t2[44], new Set(t2).size])
    check('안 읽음 수 45', await waitUnread(p, 45), await unreadOf(p))
  })

  await step('폰 받은 알림(모두 읽음 · 비우기 확인 창)', async () => {
    const p = await open({ phone: true, state: a.state, who: 'inbox-phone' })
    await goHome(p)
    await openPanel(p, true)
    await waitFor(async () => (await rowsCount(p)) >= 30, 6000)
    await p.locator('[data-push-item]').first().locator('[role=button]').tap({ position: { x: 40, y: 14 } })
    check('폰: 행을 두드리면 펼침 + 읽음(수 44)', (await waitFor(async () => (await p.locator('[data-push-item]').first().locator('[role=button]').getAttribute('aria-expanded')) === 'true', 2000)) && (await waitUnread(p, 44)), await unreadOf(p))
    await p.locator('[data-act=inbox-read-all]').tap()
    check('폰: `모두 읽음` = 수 0', (await waitUnread(p, 0)) && (await cnt(p, '[data-push-item][data-unread]')) === 0)
    await p.locator('[data-act=inbox-clear]').tap()
    const d = await dialogText(p)
    check('폰: 비우기 확인 창이 시트 위에 뜸(눌림)', d.includes('알림 비우기') && (await hits(p, `${APPDLG} [data-dialog-btn=ok]`)), d)
    await answer(p, 'ok', true)
    check('폰: 비우기 확인 = 줄 0', (await waitFor(async () => (await rowsCount(p)) === 0, 3000)) && (await inboxOf(a)).length === 0)
  })
}

// ============================================================ settings: 설정 탭
async function gSettings() {
  const { a, b, d, z1, z2 } = world
  await clearInboxOf(a)
  await a.api.must('PUT', '/push/on', { on: true })
  for (const z of [z1, z2]) await a.api.must('PUT', `/push/zones/${z.id}/mute`, { muted: false })
  allow(/status of 500[^]*\/api\/push\/config/)

  await step('이 브라우저 줄(서버 VAPID 없음 = no-server) · 스위치 · 공개키', async () => {
    const p = await open({ state: a.state, permissions: CLIP, who: 'set-pc' })
    await goHome(p)
    await openPanel(p)
    await tab(p, 'settings')
    await p.waitForSelector('[data-push-settings]', { timeout: 6000 })
    check('이 브라우저 줄 = no-server(이 환경 기본)', (await attr(p, '[data-push-device]', 'data-push-device')) === 'no-server')
    check('라벨 `쓸 수 없음` · 글 "서버에서 웹 푸시를 켜지 않았습니다"', (await txt(p, '[data-push-state=no-server]')) === '쓸 수 없음' && (await txt(p, '[data-push-device]')).includes('서버에서 웹 푸시를 켜지 않았습니다'), await txt(p, '[data-push-device]'))
    check('no-server: 받기 단추 없음', (await cnt(p, '[data-act=push-enable]')) === 0)

    check('모든 알림 받기: 처음 켜짐(on · aria-checked=true)', (await attr(p, '[data-push-on]', 'data-push-on')) === 'on' && (await attr(p, '[data-push-on]', 'aria-checked')) === 'true')
    await p.locator('[data-push-on]').click()
    check('모든 알림 받기 끔 = 서버 pushOn=false', await waitFor(async () => (await configOf(a)).pushOn === false, 4000))
    check('끄면 화면 스위치도 off', await waitFor(async () => (await attr(p, '[data-push-on]', 'data-push-on')) === 'off', 3000))
    const dim = await p.locator('[data-push-zone]').evaluateAll((els) => els.map((e) => ({ op: getComputedStyle(e).opacity, pe: getComputedStyle(e).pointerEvents, dis: e.querySelector('[role=switch]').disabled })))
    check('끄면 구역 줄이 흐려지고(opacity .5) 못 누르고(pointer-events none) 스위치 disabled', dim.length === 2 && dim.every((x) => x.op === '0.5' && x.pe === 'none' && x.dis), dim)
    await p.locator('[data-push-on]').click()
    check('다시 켬 = 서버 pushOn=true · 구역 줄이 돌아옴', (await waitFor(async () => (await configOf(a)).pushOn === true, 4000)) && (await p.locator('[data-push-zone]').evaluateAll((els) => els.every((e) => getComputedStyle(e).opacity === '1' && getComputedStyle(e).pointerEvents !== 'none'))))

    check('구역 줄 2개 · 처음엔 둘 다 켜짐', (await cnt(p, '[data-push-zone]')) === 2 && (await attr(p, sw(z1), 'aria-checked')) === 'true' && (await attr(p, sw(z2), 'aria-checked')) === 'true')
    const l1 = await txt(p, `[data-push-zone="${z1.id}"]`), l2 = await txt(p, `[data-push-zone="${z2.id}"]`)
    check('구역 줄 글(내 탁자): 빌드실 · 내 탁자 · 사람 2명', l1.includes('빌드실') && l1.includes('내 탁자 · 사람 2명'), l1)
    check('구역 줄 글(내 탁자): 디자인 리뷰 · 내 탁자 · 사람 1명', l2.includes('디자인 리뷰') && l2.includes('내 탁자 · 사람 1명'), l2)
    await p.locator(sw(z2)).click()
    check('구역 스위치 끔 = 그 구역만 꺼짐 표시(data-muted · aria-checked=false)', (await waitFor(async () => (await p.locator(`[data-push-zone="${z2.id}"]`).getAttribute('data-muted')) !== null, 3000)) && (await attr(p, sw(z2), 'aria-checked')) === 'false' && (await p.locator(`[data-push-zone="${z1.id}"]`).getAttribute('data-muted')) === null)
    const cfg = await configOf(a)
    check('구역 끔 = 서버 mutedZones에 그 구역만', JSON.stringify(cfg.mutedZones) === JSON.stringify([z2.id]) && cfg.zones.find((z) => z.id === z2.id)?.muted === true && cfg.zones.find((z) => z.id === z1.id)?.muted === false, cfg.mutedZones)
    await p.locator(sw(z2)).click()
    check('구역 스위치 다시 켬 = 서버 mutedZones 비움 · 표시 사라짐', (await waitFor(async () => (await configOf(a)).mutedZones.length === 0, 3000)) && (await attr(p, sw(z2), 'aria-checked')) === 'true')

    const keyAttr = await attr(p, '[data-push-key]', 'data-push-key')
    check('내 수신 공개키 = 서버 pushKey · nxp_ + 32자 hex', keyAttr === a.pushKey && /^nxp_[0-9a-f]{32}$/.test(keyAttr) && (await txt(p, '[data-push-key]')) === a.pushKey, { keyAttr })
    await p.locator('[data-act=push-key-copy]').click()
    check('공개키 `복사` = 클립보드에 pushKey · 단추 글 `복사됨`', (await waitFor(async () => (await txt(p, '[data-act=push-key-copy]')) === '복사됨', 3000)) && (await p.evaluate(() => navigator.clipboard.readText())) === a.pushKey)
    check('공개키 안내 글 "비밀 아님"', (await bodyText(p)).includes('비밀 아님'))
  })

  await step('남의 탁자 이름 · 구역 없는 회원', async () => {
    const pb = await open({ state: b.state, who: 'set-b' })
    await goHome(pb)
    await openPanel(pb)
    await tab(pb, 'settings')
    await pb.waitForSelector('[data-push-settings]', { timeout: 6000 })
    const t1 = await txt(pb, `[data-push-zone="${z1.id}"]`), t2 = await txt(pb, `[data-push-zone="${z2.id}"]`)
    check('남의 탁자 줄: "<주인>의 <탁자> · 사람 2명"(빌드실)', t1.includes('빌드실') && t1.includes(`${a.name}의 ${BOARD_NAME} · 사람 2명`), t1)
    check('남의 탁자 줄: "<주인>의 <탁자> · 사람 1명"(디자인 리뷰)', t2.includes('디자인 리뷰') && t2.includes(`${a.name}의 ${BOARD_NAME} · 사람 1명`), t2)
    await pb.context().close()
    const pd = await open({ state: d.state, who: 'set-d' })
    await goHome(pd)
    await openPanel(pd)
    await tab(pd, 'settings')
    await pd.waitForSelector('[data-push-settings]', { timeout: 6000 })
    check('구역에 안 든 회원: "든 구역이 없습니다"', (await bodyText(pd)).includes('든 구역이 없습니다') && (await cnt(pd, '[data-push-zone]')) === 0)
  })

  await step('설정 읽기 실패 -> 다시 시도로 회복', async () => {
    const p = await open({ state: a.state, who: 'set-fail', routes: configFails })
    await goHome(p)
    await openPanel(p)
    await tab(p, 'settings')
    check('실패: "설정을 불러오지 못했습니다" + `다시 시도`', (await waitFor(async () => (await bodyText(p)).includes('설정을 불러오지 못했습니다'), 5000)) && (await cnt(p, '[data-act=push-config-retry]')) === 1, (await bodyText(p)).slice(-200))
    check('실패: 설정 본문은 안 그려짐', (await cnt(p, '[data-push-settings]')) === 0)
    await p.context().unroute('**/api/push/config')
    await p.locator('[data-act=push-config-retry]').click()
    check('`다시 시도` = 설정이 그려짐(구역 줄 2개)', (await p.waitForSelector('[data-push-settings]', { timeout: 8000 }).then(() => true, () => false)) && (await cnt(p, '[data-push-zone]')) === 2)
  })

  await step('이 브라우저 상태별 줄 (흉내)', async () => {
    const V = fakeKeys()
    const settings = async (p) => {
      await goHome(p)
      await openPanel(p)
      await tab(p, 'settings')
      await p.waitForSelector('[data-push-settings]', { timeout: 6000 })
    }
    const dev = (p) => attr(p, '[data-push-device]', 'data-push-device')
    const mark = (p) => p.evaluate((id) => localStorage.getItem('push.on.' + id), a.uid)

    { // off + 받기 -> 권한 창이 막으면 denied
      const p = await open({ state: a.state, who: 'set-off', routes: fakeVapid(V.vapid), init: [[fakePushInit, { permission: 'default', request: 'denied' }]] })
      await settings(p)
      check('(흉내) off: 줄 상태 · `받기` 단추 · 글', (await dev(p)) === 'off' && (await txt(p, '[data-act=push-enable]')) === '받기' && (await txt(p, '[data-push-device]')).includes('이 브라우저로 알림을 받습니다'), await txt(p, '[data-push-device]'))
      await p.locator('[data-act=push-enable]').click()
      check('(흉내) off: `받기` -> 권한 창이 한 번 뜨고 막으면 denied · 라벨 `차단됨`', (await waitFor(async () => (await dev(p)) === 'denied', 3000)) && (await p.evaluate(() => window.__f13Asked)) === 1 && (await txt(p, '[data-push-state=denied]')) === '차단됨')
      check('(흉내) denied: `받기` 단추가 사라짐', (await cnt(p, '[data-act=push-enable]')) === 0)
    }
    { // denied
      const p = await open({ state: a.state, who: 'set-denied', routes: fakeVapid(V.vapid), init: [[fakePushInit, { permission: 'denied' }]] })
      await settings(p)
      check('(흉내) denied: 줄 상태 · 라벨 `차단됨` · 글 "알림이 차단되어 있습니다"', (await dev(p)) === 'denied' && (await txt(p, '[data-push-state=denied]')) === '차단됨' && (await txt(p, '[data-push-device]')).includes('알림이 차단되어 있습니다'), await txt(p, '[data-push-device]'))
    }
    { // needs-install (아이폰 사파리 탭)
      const p = await open({ state: a.state, who: 'set-ios', ua: IPHONE_UA, routes: fakeVapid(V.vapid), init: [[fakePushInit, { permission: 'default', noPush: true }]] })
      await settings(p)
      check('(흉내) needs-install(아이폰 탭, PushManager 없음): 줄 상태 · 라벨 `설치 필요` · 홈 화면 안내', (await dev(p)) === 'needs-install' && (await txt(p, '[data-push-state=needs-install]')) === '설치 필요' && (await txt(p, '[data-push-device]')).includes('홈 화면에 추가'), await txt(p, '[data-push-device]'))
    }
    { // unsupported
      const p = await open({ state: a.state, who: 'set-unsup', routes: fakeVapid(V.vapid), init: [[fakePushInit, { permission: 'default', noPush: true }]] })
      await settings(p)
      check('(흉내) unsupported(PushManager 없음): 줄 상태 · 라벨 `쓸 수 없음` · 글', (await dev(p)) === 'unsupported' && (await txt(p, '[data-push-state=unsupported]')) === '쓸 수 없음' && (await txt(p, '[data-push-device]')).includes('웹 푸시를 지원하지 않습니다'), await txt(p, '[data-push-device]'))
    }
    { // on: 받기 -> 받는 중 -> 끄기
      const p = await open({ state: a.state, who: 'set-on', routes: fakeVapid(V.vapid), init: [[fakePushInit, { permission: 'default', request: 'granted', sw: { p256dh: V.p256dh, auth: V.auth } }]] })
      await settings(p)
      check('(흉내) 받기 전: off · 서버 구독 0 · 표시 없음', (await dev(p)) === 'off' && subCount(a) === 0 && (await mark(p)) === null)
      await p.locator('[data-act=push-enable]').click()
      check('(흉내) 받기 -> 받는 중(on) · 라벨 `받는 중` · `끄기` 단추', (await waitFor(async () => (await dev(p)) === 'on', 4000)) && (await txt(p, '[data-push-state=on]')) === '받는 중' && (await txt(p, '[data-act=push-disable]')) === '끄기')
      check('(흉내) 받기 = 서버에 구독 1개 · 이 브라우저 표시 저장', subCount(a) === 1 && (await mark(p)) === '1', { subs: subCount(a), mark: await mark(p) })
      check('(흉내) 받는 중 줄 글 "이 브라우저로 알림이 옵니다"', (await txt(p, '[data-push-device]')).includes('이 브라우저로 알림이 옵니다'))
      await p.locator('[data-act=push-disable]').click()
      check('(흉내) 끄기 -> off · 서버 구독 0 · 표시 지움', (await waitFor(async () => (await dev(p)) === 'off', 4000)) && subCount(a) === 0 && (await mark(p)) === null, { subs: subCount(a), mark: await mark(p) })
    }
    { // 표시 + 허용이면 열자마자 on, 자동 재등록
      const p = await open({ state: a.state, who: 'set-auto', routes: fakeVapid(V.vapid), init: [[fakePushInit, { permission: 'granted', mark: a.uid, sw: { p256dh: V.p256dh, auth: V.auth } }]] })
      await settings(p)
      check('(흉내) 표시 + 권한 허용 = 처음부터 받는 중', (await dev(p)) === 'on')
      check('(흉내) 다시 열면 구독이 자동으로 다시 등록됨(서버 1개)', await waitFor(() => subCount(a) === 1, 5000), subCount(a))
      await p.locator('[data-act=push-disable]').click()
      await waitFor(() => subCount(a) === 0, 4000)
    }
  })
}

// ============================================================ send: 보내기 탭
async function gSend() {
  const { a, b, c, d } = world
  for (const k of await a.api.must('GET', '/push/send-keys')) await a.api.call('DELETE', `/push/send-keys/${k.id}`)
  forgetSendKey(a)
  for (const pr of await a.api.must('GET', '/env-presets')) await a.api.call('DELETE', `/env-presets/${pr.id}`)
  const keys = () => a.api.must('GET', '/push/send-keys')
  const presets = () => a.api.must('GET', '/env-presets')
  const newKey = async (p, name) => {
    if (await cnt(p, '[data-push-newkey]')) await p.locator('[data-act=newkey-close]').click() // 앞 키 상자가 남아 있으면 닫고(새 값과 헷갈리지 않게)
    await p.locator('[data-act=sendkey-add]').click()
    await p.waitForSelector('[data-dialog=env-text]')
    await p.locator('[data-dialog=env-text] input').fill(name)
    await p.keyboard.press('Enter')
    await p.waitForSelector('[data-push-newkey]', { timeout: 6000 })
    return attr(p, '[data-push-newkey-value]', 'data-push-newkey-value')
  }
  const rowOf = (p, id) => p.locator(`[data-push-sendkey="${id}"]`)

  await step('보낼 수 있는 사람 · 키 만들기·복사·이름 변경·지우기', async () => {
    const p = await open({ state: a.state, permissions: CLIP, who: 'send-pc' })
    await goHome(p)
    await openPanel(p)
    await tab(p, 'send')
    await p.waitForSelector('[data-push-target]', { timeout: 8000 })
    check('송신 키 0개: 안내 글 · 개수 0 · 제목 "송신 키 0 / 16"', (await attr(p, '[data-push-sendkey-count]', 'data-push-sendkey-count')) === '0' && (await bodyText(p)).includes('송신 키가 없습니다') && (await txt(p, '[data-push-sendkey-count]')).includes('송신 키 0 / 16'), await txt(p, '[data-push-sendkey-count]'))

    // 보낼 수 있는 사람
    const tg = await p.locator('[data-push-target]').evaluateAll((els) => els.map((e) => e.getAttribute('data-push-target')))
    check('보낼 수 있는 사람 = 나 + 같은 구역 사람 3명(a·b·c), 다른 구역(구역 없는 d) 없음', tg.length === 3 && [a, b, c].every((u) => tg.includes(u.pushKey)) && !tg.includes(d.pushKey), tg)
    check('제목 "보낼 수 있는 사람 3"', (await bodyText(p)).includes('보낼 수 있는 사람 3'))
    check('본인 줄 = 이름 대신 "나"', (await txt(p, `[data-push-target="${a.pushKey}"] div`)).startsWith('나'), await txt(p, `[data-push-target="${a.pushKey}"]`))
    const zb = (await txt(p, `[data-push-target="${b.pushKey}"] [data-push-target-zones]`)).split(' · ').sort(), zc = (await txt(p, `[data-push-target="${c.pushKey}"] [data-push-target-zones]`)).split(' · ').sort()
    check('b 줄: 구역 이름 = 빌드실 · 디자인 리뷰 / c 줄: 빌드실', JSON.stringify(zb) === JSON.stringify(['디자인 리뷰', '빌드실']) && JSON.stringify(zc) === JSON.stringify(['빌드실']), { zb, zc })
    check('b 줄: 닉네임 · 짧은 공개키(앞 8자…뒤 4자)', (await txt(p, `[data-push-target="${b.pushKey}"]`)).includes(b.name) && (await txt(p, `[data-push-target="${b.pushKey}"]`)).includes(`${b.pushKey.slice(0, 8)}…${b.pushKey.slice(-4)}`), await txt(p, `[data-push-target="${b.pushKey}"]`))
    await p.locator(`[data-push-target="${b.pushKey}"] [data-act=target-copy]`).click()
    check('`키 복사` = 클립보드에 b의 공개키 · `복사됨`', (await waitFor(async () => (await txt(p, `[data-push-target="${b.pushKey}"] [data-act=target-copy]`)) === '복사됨', 3000)) && (await clipboard(p)) === b.pushKey)

    // 만들기
    await p.locator('[data-act=sendkey-add]').click()
    await p.waitForSelector('[data-dialog=env-text]')
    check('이름 창: 제목 "새 송신 키" · 빈 이름이면 확인 꺼짐', (await txt(p, '[data-dialog=env-text]')).includes('새 송신 키') && (await p.locator('[data-dialog=env-text] [data-dialog-btn=ok]').isDisabled()))
    await p.locator('[data-dialog=env-text] input').fill('노트북 Claude')
    await p.keyboard.press('Enter')
    await p.waitForSelector('[data-push-newkey]', { timeout: 6000 })
    const key = await attr(p, '[data-push-newkey-value]', 'data-push-newkey-value')
    check('키 상자: nxs_ + 43자 · 화면에 보이는 글과 같음', /^nxs_[A-Za-z0-9_-]{43}$/.test(key) && (await txt(p, '[data-push-newkey-value]')) === key, key?.slice(0, 8))
    check('키 상자 안내 "이 키는 지금만 보입니다"', (await txt(p, '[data-push-newkey]')).includes('이 키는 지금만 보입니다'))
    const list = await keys()
    check('목록에 줄이 생김(노트북 Claude · 개수 1) · 서버에도 1개', (await cnt(p, '[data-push-sendkey]')) === 1 && (await attr(p, '[data-push-sendkey-count]', 'data-push-sendkey-count')) === '1' && (await txt(p, '[data-push-sendkey]')).includes('노트북 Claude') && list.length === 1, list)
    check('새 줄 글 = "<날짜> 만듦 · 안 씀"', /\d+월 \d+일 만듦 · 안 씀/.test(await txt(p, '[data-push-sendkey]')), await txt(p, '[data-push-sendkey]'))
    const r = await sendFrom(a, { title: '키 확인' }, key)
    check('화면에 나온 키로 실제 보내기 200 (sent = 본인)', r.status === 200 && r.body?.sent?.[0] === a.pushKey, r)
    await p.locator('[data-act=newkey-copy]').click()
    check('`복사` = 클립보드에 그 키 · `복사됨`', (await waitFor(async () => (await txt(p, '[data-act=newkey-copy]')) === '복사됨', 3000)) && (await clipboard(p)) === key)
    await tab(p, 'settings')
    await tab(p, 'send')
    check(`다른 탭에 다녀와도 방금 만든 키 상자가 남음 (${GAP_NOTE})`, (await cnt(p, '[data-push-newkey]')) === 1)
    await p.locator('[data-act=newkey-close]').click()
    check('`닫기` = 키 상자 사라짐 · 화면 어디에도 키 글자 없음', (await cnt(p, '[data-push-newkey]')) === 0 && !(await bodyText(p)).includes(key))
    await p.keyboard.press('Escape')
    await openPanel(p)
    await tab(p, 'send')
    await p.waitForSelector('[data-push-sendkey]', { timeout: 6000 })
    check('패널을 닫았다 다시 열어도 키는 다시 안 보임 · 줄은 "마지막 사용 방금"', !(await bodyText(p)).includes(key) && (await cnt(p, '[data-push-newkey]')) === 0 && (await txt(p, '[data-push-sendkey]')).includes('마지막 사용 방금'), await txt(p, '[data-push-sendkey]'))

    // 이름 변경
    const id = Number(await attr(p, '[data-push-sendkey]', 'data-push-sendkey'))
    await rowOf(p, id).locator('[data-act=sendkey-menu]').click()
    check('⋮ 메뉴 = 이름 변경 · 지우기', (await txt(p, '[data-act=sendkey-rename]')) === '이름 변경' && (await txt(p, '[data-act=sendkey-delete]')) === '지우기')
    await p.locator('[data-act=sendkey-rename]').click()
    await p.waitForSelector('[data-dialog=env-text]')
    check('이름 변경 창: 제목 · 처음 값 = 지금 이름', (await txt(p, '[data-dialog=env-text]')).includes('송신 키 이름 변경') && (await p.locator('[data-dialog=env-text] input').inputValue()) === '노트북 Claude')
    await p.locator('[data-dialog=env-text] input').fill('새 이름')
    await p.keyboard.press('Enter')
    check('이름 변경 = 줄 이름 · 서버 이름이 같이 바뀜', (await waitFor(async () => (await txt(p, `[data-push-sendkey="${id}"]`)).includes('새 이름'), 3000)) && (await keys())[0]?.name === '새 이름')

    // 지우기: 취소 -> 확인
    await rowOf(p, id).locator('[data-act=sendkey-menu]').click()
    await p.locator('[data-act=sendkey-delete]').click()
    const dt = await dialogText(p)
    check('지우기 확인 창: 제목 · 이름 · 못 보냄 안내', dt.includes('송신 키 지우기') && dt.includes('"새 이름" 키를 지웁니다') && dt.includes('더 이상 못 보냅니다'), dt)
    await answer(p, 'cancel')
    check('지우기 취소 = 줄 그대로 · 서버도 1개', (await cnt(p, '[data-push-sendkey]')) === 1 && (await keys()).length === 1)
    await rowOf(p, id).locator('[data-act=sendkey-menu]').click()
    await p.locator('[data-act=sendkey-delete]').click()
    await dialogText(p)
    await answer(p, 'ok')
    check('지우기 확인 = 줄 사라짐 · 서버 0개 · 안내 글 돌아옴', (await waitFor(async () => (await cnt(p, '[data-push-sendkey]')) === 0, 3000)) && (await keys()).length === 0 && (await bodyText(p)).includes('송신 키가 없습니다'))
    check('지운 키로 보내면 401', (await sendFrom(a, { title: 'x' }, key)).status === 401)
  })

  await step('환경 변수에 넣기 · 예 복사 · 훅 창', async () => {
    const p = await open({ state: a.state, permissions: CLIP, who: 'send-env' })
    await goHome(p)
    await openPanel(p)
    await tab(p, 'send')
    await p.waitForSelector('[data-push-target]', { timeout: 8000 })
    check('시작: 프리셋 0개', (await presets()).length === 0)

    // 프리셋 0개 -> 새 프리셋 "알림" + NEXUS_PUSH_KEY
    const k1 = await newKey(p, '환경용')
    await p.locator('[data-act=newkey-env]').click()
    await p.waitForSelector('[data-dialog=push-add-env]', { timeout: 4000 })
    await sleep(500)
    check('프리셋 0개: 변수 이름 기본값 NEXUS_PUSH_KEY', (await p.locator('[data-push-env-name]').inputValue()) === 'NEXUS_PUSH_KEY')
    check('프리셋 0개: 고를 것은 `새 프리셋 "알림" 만들기` 하나(고른 상태)', (await cnt(p, '[data-push-env-preset]')) === 1 && (await attr(p, '[data-push-env-preset=new]', 'aria-checked')) === 'true' && (await txt(p, '[data-push-env-preset=new]')).includes('새 프리셋 "알림" 만들기'), await txt(p, '[data-dialog=push-add-env]'))
    await p.locator('[data-dialog=push-add-env] [data-dialog-btn=ok]').click()
    check('넣기 = 안내 창 "알림 프리셋에 NEXUS_PUSH_KEY 변수를 넣었습니다"', (await dialogText(p)).includes('알림 프리셋에 NEXUS_PUSH_KEY 변수를 넣었습니다'))
    await answer(p, 'ok')
    const ps = await presets()
    check('env API: 프리셋 1개 "알림" · 변수 NEXUS_PUSH_KEY = 그 송신 키', ps.length === 1 && ps[0].name === '알림' && ps[0].vars.length === 1 && ps[0].vars[0].name === 'NEXUS_PUSH_KEY' && ps[0].vars[0].value === k1, ps.map((x) => [x.name, x.vars.map((v) => v.name)]))
    check('넣고 나면 환경 변수 창은 닫힘', (await cnt(p, '[data-dialog=push-add-env]')) === 0)

    // 프리셋 있음 -> 기본 프리셋이 골라져 있음
    const other = await a.api.must('POST', '/env-presets', { name: '기본용' })
    await a.api.must('PATCH', `/env-presets/${other.id}`, { isDefault: true })
    const k2 = await newKey(p, '환경용2')
    await p.locator('[data-act=newkey-env]').click()
    await p.waitForSelector('[data-dialog=push-add-env]', { timeout: 4000 })
    await waitFor(async () => (await cnt(p, '[data-push-env-preset]')) === 3, 4000)
    check('프리셋 있음: 선택지 = 알림 · 기본용 · 새 프리셋(3개)', (await cnt(p, '[data-push-env-preset]')) === 3, await txt(p, '[data-dialog=push-add-env]'))
    check('프리셋 있음: 기본 프리셋("기본용")이 골라져 있고 `기본` 표시', (await attr(p, `[data-push-env-preset="${other.id}"]`, 'aria-checked')) === 'true' && (await txt(p, '[data-dialog=push-add-env]')).includes('기본'), await txt(p, '[data-dialog=push-add-env]'))
    check('새 프리셋 선택지 이름이 겹치지 않음("알림 2")', (await txt(p, '[data-push-env-preset=new]')).includes('"알림 2"'), await txt(p, '[data-push-env-preset=new]'))
    for (const bad of ['1bad', 'TERM', '이름']) { // NEXUS_*는 허용(NX-1), TERM만 금지
      await p.locator('[data-push-env-name]').fill(bad)
      check(`변수 이름 "${bad}" = 넣기 꺼짐(이름 규칙)`, await p.locator('[data-dialog=push-add-env] [data-dialog-btn=ok]').isDisabled())
    }
    await p.locator('[data-dialog=push-add-env] [data-dialog-btn=cancel]').click()
    check('취소 = 창 닫힘 · env 변경 없음', (await cnt(p, '[data-dialog=push-add-env]')) === 0 && (await presets()).every((x) => x.vars.length === (x.name === '알림' ? 1 : 0)))
    await p.locator('[data-act=newkey-env]').click()
    await p.waitForSelector('[data-dialog=push-add-env]', { timeout: 4000 })
    await waitFor(async () => (await cnt(p, '[data-push-env-preset]')) === 3, 4000)
    const first = ps[0]
    await p.locator(`[data-push-env-preset="${first.id}"]`).click()
    await p.locator('[data-push-env-name]').fill('NEXUS_PUSH_KEY')
    check('같은 이름이 이미 있는 프리셋 = 넣기 꺼짐', await p.locator('[data-dialog=push-add-env] [data-dialog-btn=ok]').isDisabled())
    await p.locator('[data-push-env-name]').fill('MY_PUSH')
    await p.locator('[data-dialog=push-add-env] [data-dialog-btn=ok]').click()
    await dialogText(p)
    await answer(p, 'ok')
    const ps2 = await presets()
    const added = ps2.find((x) => x.id === first.id)
    check('고른 프리셋("알림")에 MY_PUSH = 새 송신 키가 들어가고 기존 NEXUS_PUSH_KEY는 그대로', added?.vars.length === 2 && added.vars.find((v) => v.name === 'MY_PUSH')?.value === k2 && added.vars.find((v) => v.name === 'NEXUS_PUSH_KEY')?.value === k1, added?.vars.map((v) => v.name))
    check('안 고른 프리셋("기본용")은 변수 0', (ps2.find((x) => x.id === other.id)?.vars.length ?? -1) === 0)

    // 예·훅
    const ex = (await txt(p, '[data-push-example]')).replace(/\s+/g, ' ')
    check('보내기 예: curl · NEXUS_PUSH_URL · Bearer $NEXUS_PUSH_KEY', ex.includes('curl') && ex.includes('$NEXUS_PUSH_URL') && ex.includes('Authorization: Bearer $NEXUS_PUSH_KEY'), ex)
    await p.locator('[data-act=example-copy]').click()
    check('`예 복사` = 클립보드가 화면의 예와 같음 · `복사됨`', (await waitFor(async () => (await txt(p, '[data-act=example-copy]')) === '복사됨', 3000)) && (await clipboard(p)).trim() === (await p.locator('[data-push-example]').innerText()).trim())
    await p.locator('[data-act=example-hook]').evaluate((e) => e.click())
    await p.waitForSelector('[data-dialog=push-hook]', { timeout: 4000 })
    const hook = await p.locator('[data-push-hook]').innerText()
    let parsed = null
    try {
      parsed = JSON.parse(hook)
    } catch {}
    check('훅 창: 제목 "Claude Stop 훅 예" · 내용이 올바른 JSON(hooks.Stop)이고 $NEXUS_PUSH_URL·$NEXUS_PUSH_KEY·$NEXUS_PUSH_LINK 사용', (await txt(p, '[data-dialog=push-hook]')).includes('Claude Stop 훅 예') && !!parsed?.hooks?.Stop && hook.includes('$NEXUS_PUSH_URL') && hook.includes('$NEXUS_PUSH_KEY') && hook.includes('$NEXUS_PUSH_LINK'), hook.slice(0, 80))
    await p.locator('[data-dialog=push-hook] [data-dialog-btn=copy]').click()
    check('훅 창 `복사` = 클립보드가 화면의 JSON과 같음', await waitFor(async () => (await clipboard(p)).trim() === hook.trim(), 3000))
    await p.locator('[data-dialog=push-hook] [data-dialog-btn=close]').click()
    check('훅 창 `닫기`', await p.locator('[data-dialog=push-hook]').waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false))
  })

  await step('송신 키 16개 한도', async () => {
    for (const k of await keys()) await a.api.call('DELETE', `/push/send-keys/${k.id}`)
    for (let i = 1; i <= 16; i++) await a.api.must('POST', '/push/send-keys', { name: `한도 ${i}` })
    const p = await open({ state: a.state, who: 'send-max' })
    await goHome(p)
    await openPanel(p)
    await tab(p, 'send')
    await p.waitForSelector('[data-push-sendkey]', { timeout: 6000 })
    check('16개: 개수 16 · 제목 "송신 키 16 / 16"', (await cnt(p, '[data-push-sendkey]')) === 16 && (await txt(p, '[data-push-sendkey-count]')).includes('송신 키 16 / 16'), await txt(p, '[data-push-sendkey-count]'))
    check('16개: `+ 송신 키`가 꺼짐 · 안내(title) "송신 키는 16개까지입니다"', (await p.locator('[data-act=sendkey-add]').isDisabled()) && (await attr(p, '[data-act=sendkey-add]', 'title')) === '송신 키는 16개까지입니다')
    await pressCenter(p, '[data-act=sendkey-add]')
    await sleep(500)
    check('16개: 눌러도 이름 창이 안 뜸', (await cnt(p, '[data-dialog=env-text]')) === 0)
    for (const k of await keys()) await a.api.call('DELETE', `/push/send-keys/${k.id}`)
    forgetSendKey(a)
  })
}

// ============================================================ guest: 초대 링크 손님
async function gGuest() {
  const { a, b, d, hash, z1 } = world
  await clearInboxOf(a)
  allow(/status of 403[^]*\/api\/push\/send-keys/) // 시험이 손님 세션으로 직접 부른 송신 키 API(403 확인)
  const link = await a.api.must('POST', `/zones/${z1.id}/invites`, { level: 30, expiresIn: 3600, allowGuest: true })
  await step('손님 화면', async () => {
    const p = await open({ who: 'guest', permissions: CLIP })
    await p.goto(`${WEB_URL}/invite/${link.token}`)
    await p.locator('[data-inv="guest-name"]').fill('손님f13')
    await p.locator('[data-inv="guest-name"]').press('Enter')
    await p.waitForURL(`**/b/${hash}*`, { timeout: 15000 })
    await p.waitForSelector(BELL, { timeout: 20000 })
    await sleep(800)
    check('손님에게도 종(알림 칸)이 보임', (await cnt(p, BELL)) === 1)
    const cfg = await p.evaluate(() => fetch('/api/push/config').then((r) => r.json()))
    check('손님도 수신 공개키를 가짐(nxp_)', /^nxp_[0-9a-f]{32}$/.test(cfg.pushKey), cfg.pushKey)
    await openPanel(p)
    const tabs = await p.locator('[data-push-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-push-tab')))
    check('손님 탭 = 받은 알림 · 설정 둘뿐(보내기 없음)', JSON.stringify(tabs) === JSON.stringify(['inbox', 'settings']), tabs)
    check('손님: 보내기 화면 요소가 없음', (await cnt(p, '[data-push-send]')) === 0 && (await cnt(p, '[data-push-tab=send]')) === 0)
    await tab(p, 'settings')
    await p.waitForSelector('[data-push-settings]', { timeout: 6000 })
    check('손님 설정: 든 구역(빌드실) 줄 하나 · 공개키 보임', (await cnt(p, '[data-push-zone]')) === 1 && (await cnt(p, `[data-push-zone="${z1.id}"]`)) === 1 && (await attr(p, '[data-push-key]', 'data-push-key')) === cfg.pushKey)
    check('손님 설정: 이 브라우저 줄 · 모든 알림 받기 스위치 있음', (await cnt(p, '[data-push-device]')) === 1 && (await cnt(p, '[data-push-on]')) === 1)
    check('손님: 송신 키 API는 막힘(403)', (await p.evaluate(() => fetch('/api/push/send-keys').then((r) => r.status))) === 403)
    await tab(p, 'inbox')

    // 같은 구역 회원이 보내면 받음
    const r = await sendFrom(b, { to: [cfg.pushKey], title: '손님에게', body: 'b가 보냄' })
    check('같은 구역 회원(b)이 손님에게 보내기 200 · sent', r.status === 200 && r.body?.sent?.[0] === cfg.pushKey, r)
    check('손님 종 수가 새로고침 없이 1', await waitUnread(p, 1), await unreadOf(p))
    check('손님 받은 알림에 줄이 생김(제목 · 보낸 사람 b)', (await waitFor(async () => (await titlesOf(p)).includes('손님에게'), 4000)) && (await txt(p, '[data-push-item] [data-push-sender]')) === b.name)
    const r2 = await sendFrom(a, { to: [cfg.pushKey], title: '주인이 보냄' })
    check('탁자 주인(a)이 보내도 받음', r2.status === 200 && r2.body?.sent?.length === 1, r2)
    const r3 = await sendFrom(d, { to: [cfg.pushKey], title: '남이 보냄' })
    check('관계 없는 회원(d)이 보내면 거절(rejected)', r3.status === 200 && r3.body?.rejected?.[0] === cfg.pushKey && !r3.body?.sent?.length, r3)
    await sleep(500)
    check('거절된 알림은 손님 목록에 없음', !(await titlesOf(p)).includes('남이 보냄'), await titlesOf(p))
    await p.locator('[data-act=inbox-clear]').click()
    await dialogText(p)
    await answer(p, 'ok')
    check('손님도 받은 알림 비우기 가능', await waitFor(async () => (await rowsCount(p)) === 0, 3000))
  })
}

// ============================================================ look: 모양·넘침
const heightsOfParents = (p, sels) => p.evaluate((ss) => ss.flatMap((s) => [...document.querySelectorAll(s)].map((e) => ({ s, h: Math.round(e.parentElement.getBoundingClientRect().height * 10) / 10 }))), sels)

async function gLook() {
  const { a } = world
  await clearInboxOf(a)
  bulkInbox(a, 6, '모양')
  await a.api.must('POST', '/push/inbox/read', { ids: [(await inboxOf(a))[3].id] })
  for (const n of ['노트북 Claude', '빌드 서버']) await a.api.must('POST', '/push/send-keys', { name: n })
  const envs = [['pc-light', {}], ['pc-dark', { dark: true }], ['phone', { phone: true }]]
  for (const [name, opt] of envs) {
    await step(`모양 ${name}`, async () => {
      const phone = !!opt.phone
      const p = await open({ ...opt, state: a.state, who: `look-${name}` })
      await goHome(p)
      if (opt.dark) check('어두운 테마가 적용됨(바탕이 어두움)', await isDark(p))
      await shot(p, `look-${name}-closed`)
      check(`${name}: 닫힌 화면 가로 넘침 없음`, await noScrollX(p))
      await openPanel(p, phone)
      for (const t of ['inbox', 'settings', 'send']) {
        await tab(p, t, phone)
        if (t === 'send') await p.waitForSelector('[data-push-target]', { timeout: 8000 })
        if (t === 'settings') await p.waitForSelector('[data-push-settings]', { timeout: 6000 })
        await sleep(400)
        await shot(p, `look-${name}-${t}`)
        const ov = await p.evaluate(() => {
          const body = document.querySelector('[data-push-body]'), paper = document.querySelector('[data-push-panel]').closest('.MuiPaper-root')
          return { body: body.scrollWidth - body.clientWidth, paper: paper.scrollWidth - paper.clientWidth, page: document.documentElement.scrollWidth - window.innerWidth }
        })
        check(`${name} ${t}: 가로 넘침 없음(몸통·패널·화면)`, ov.body <= 0 && ov.paper <= 0 && ov.page <= 0, ov)
        const sels = t === 'settings' ? ['[data-act=push-key-copy]', '[data-push-state]'] : t === 'send' ? ['[data-act=sendkey-menu]', '[data-act=target-copy]'] : []
        if (sels.length) {
          const hs = await heightsOfParents(p, sels)
          check(`${name} ${t}: 줄 끝 찰떡 묶음 높이 26px (${hs.length}개)`, hs.length > 0 && hs.every((x) => near(x.h, 26, 0.6)), hs)
        }
      }
    })
  }
}

// ============================================================ 실행기
const GROUPS = [
  ['bell', '알림 칸', gBell],
  ['panel', '패널 위치·크기·열고 닫기', gPanel],
  ['inbox', '받은 알림', gInbox],
  ['settings', '설정 탭', gSettings],
  ['send', '보내기 탭', gSend],
  ['guest', '초대 링크 손님', gGuest],
  ['look', '모양·넘침·사진', gLook],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const run = GROUPS.filter(([g]) => !ONLY.length || ONLY.includes(g))
for (const f of readdirSync(OUT13)) if (run.some(([g]) => f.startsWith(`fail-${g}-`))) rmSync(join(OUT13, f))

let signaled = false
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => (signaled = true))
const hard = setTimeout(() => {
  console.log('시간 초과(10분) — 중단하고 정리')
  process.kill(process.pid, 'SIGTERM')
}, 10 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warmCtx = await T.browser.newContext(PC)
  const warm = await warmCtx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await warmCtx.close()

  setGroup('setup')
  await makeWorld()

  for (const [key, label, fn] of run) {
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(전 묶음, 일부러 낸 설정 읽기 실패 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
  info(`거른 콘솔 오류(일부러 낸 실패) ${ERR.length - bad.length}건`)
  const five = [...FIVE.filter((e) => !(e.group === 'settings' && e.text.includes('/api/push/config'))).map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음(브라우저·시험 API 호출 모두, 일부러 낸 config 500 제외)', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(흔들림 원인 후보)`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await within(T.browser?.close().catch(() => {}), 15000)
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup (정리) ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', await waitFor(() => !dbExists(), 15000))
  }
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
const count = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${count(r, 'PASS')} | ${count(r, 'FAIL')} | ${count(r, 'SKIP')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${count(results, 'PASS')} · 실패 ${fails.length} · 건너뜀 ${count(results, 'SKIP')} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 500) : ''}`)
for (const r of results.filter((x) => x.status === 'SKIP')) console.log(`  SKIP [${r.group}] ${r.name} -- ${r.note}`)
const out = results.filter((r) => r.name.includes(`(${GAP_NOTE})`))
if (out.length || notes.length) {
  console.log('\nNOTE 모음')
  for (const r of out) console.log(`  (${GAP_NOTE}) [${r.group}] ${r.name.replace(`(${GAP_NOTE})`, '').trim()} -> ${r.status}`)
  for (const n of notes) console.log(`  [${n.group}] ${n.text}`)
}
if (fails.length) console.log(`실패 스크린샷: ${OUT13}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
if (!signaled) process.exit(fails.length ? 1 : 0)
