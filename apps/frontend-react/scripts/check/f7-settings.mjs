// F7 시험 묶음 settings: F7-7(설정·계정 창 보강) — 계정 알약 메뉴 두 줄·탭, 설정 두 겹(계정 = 서버·push / 이 브라우저), 로그아웃, 로그인한 기기 쪽 넘김.
// 시험 계정 s(설정)·t(테마)·p(쪽 넘김)·a(다른 계정 확인, 끝나면 top으로 되돌림). SHOT_DIR=폴더 이면 눈으로 볼 스크린샷을 남김
import { join } from 'node:path'
import { PW, WEB_URL, account, allowStatus, attr, check, expect, go, hits, loginState, open, pathOf, setFocus, settle, skip, sleep, step, textOf, waitFor } from './f7-lib.mjs'

const snap = async (page, name) => {
  if (process.env.SHOT_DIR) await page.screenshot({ path: join(process.env.SHOT_DIR, `${name}.png`) }).catch(() => {})
}

// ===== 창·메뉴 =====
const dlg = (page) => page.locator('[data-dialog="account"]')
const menu = (page) => page.locator('[role=menu]')
const openMenu = async (page) => {
  await page.locator('[aria-label="계정"]').click()
  await menu(page).waitFor()
}
async function openDlg(page, act = 'settings') {
  await openMenu(page)
  await menu(page).locator(`[data-act="${act}"]`).click()
  await dlg(page).waitFor()
  await menu(page).waitFor({ state: 'detached' })
  await sleep(300)
}
async function closeDlg(page) {
  if (!(await dlg(page).count())) return
  await dlg(page).locator('[data-dialog-btn="close"]').click()
  await dlg(page).waitFor({ state: 'detached' })
}
// 앞 단계가 중간에 실패해 창이 닫혀 있어도 다음 단계가 이어지게
const ensureDlg = async (page) => {
  if (!(await dlg(page).locator('[data-settings]').count())) {
    await closeDlg(page)
    await openDlg(page)
  }
}
// 설정 창은 한 번에 한 겹만 보임(REF-shortcuts.md C) — 전환을 맞춘 뒤 읽고 누름
const toScope = async (page, scope) => {
  const b = dlg(page).locator(`[data-scope-pick] [data-value="${scope}"]`)
  if ((await b.getAttribute('aria-pressed')) !== 'true') await b.click()
}
const groupOf = (page, setting, scope) => dlg(page).locator(`[data-setting="${setting}"][data-scope="${scope}"]`)
const segOf = (page, setting, scope, value) => ({
  click: async () => {
    await toScope(page, scope)
    await groupOf(page, setting, scope).locator(`[data-value="${value}"]`).click()
  },
})
// 눌린 값. 이 브라우저에 값이 없어 계정 값을 보여 주는 묶음(data-via, [계정 따름] 칸 없음)은 "via:값"
const pressedOf = async (page, setting, scope) => {
  await toScope(page, scope)
  return groupOf(page, setting, scope).evaluate((g) => {
    const on = [...g.querySelectorAll('[aria-pressed="true"]')].map((e) => e.dataset.value).join(',')
    return g.hasAttribute('data-via') && !g.querySelector('[data-value="inherit"]') ? `via:${on}` : on
  })
}
const valuesOf = async (page, setting, scope) => {
  await toScope(page, scope)
  return groupOf(page, setting, scope).locator('[data-value]').evaluateAll((els) => els.map((e) => e.dataset.value).join(','))
}
const countOf = async (page, setting, view) => {
  await toScope(page, view)
  return [await dlg(page).locator(`[data-setting="${setting}"]`).count(), await groupOf(page, setting, 'account').count(), await groupOf(page, setting, 'browser').count()].join(',')
}
const seg = (page, scope, value) => segOf(page, 'tileBarAt', scope, value)
const pressed = (page, scope) => pressedOf(page, 'tileBarAt', scope)
const values = (page, scope) => valuesOf(page, 'tileBarAt', scope)
const tabs = (page) => dlg(page).locator('[data-tab]').evaluateAll((els) => els.map((e) => `${e.dataset.tab}:${e.getAttribute('aria-selected')}`).join(' '))
const title = (page) => textOf(dlg(page).locator('.MuiDialogTitle-root'))
// 모든 기기 쪽 안내: "이 브라우저는 따로 정한 값(…)을 쓰는 중"
const HERE_HINT = '이 브라우저는 따로 정한 값('
const hereHint = (value) => `${HERE_HINT}${value})을 쓰는 중`

// ===== 테마(밝게·어둡게) — 색은 앱 상수를 읽지 않고 직접 적음 =====
const BODY_LIGHT = 'rgb(243, 245, 248)' // #F3F5F8
const BODY_DARK = 'rgb(27, 32, 39)' // #1B2027
const DIALOG_DARK = 'rgb(44, 52, 63)' // #2C343F
const themeSeg = (page, scope, value) => segOf(page, 'theme', scope, value)
const themePressed = (page, scope) => pressedOf(page, 'theme', scope)
const themeValues = (page, scope) => valuesOf(page, 'theme', scope)
// 모든 기기 쪽 그 항목의 줄 전체 글(안내는 줄 아래에 있음)
const rowText = async (page, setting) => {
  await toScope(page, 'account')
  return textOf(dlg(page).locator('[data-setting-row]').filter({ has: page.locator(`[data-setting="${setting}"]`) }))
}
const tone = (page) => page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, scheme: getComputedStyle(document.documentElement).colorScheme }))
const isLight = (v) => v.bg === BODY_LIGHT && v.scheme === 'light'
const isDark = (v) => v.bg === BODY_DARK && v.scheme === 'dark'

// ===== 서버·브라우저 값 =====
const server = async (page) => (await (await page.context().request.get(`${WEB_URL}/api/settings`)).json()).settings
const prefs = (page) =>
  page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('nexus.user.settings')).map((k) => [k, localStorage.getItem(k)])))
// 앱이 쓰는 저장소 모듈을 같은 주소로 가져와 메모리 값을 직접 읽음(화면에 안 드러나는 값). 같은 모듈인지는 화면 조작이 반영되는지로 확인
const holdStore = (page) => page.evaluate(async () => void (window.__st = await import('/src/feature/settings/settings.store.ts')))
const mem = (page) => page.evaluate(() => window.__st?.settingsStore.get() ?? null)
const mark = (page) => page.evaluate(() => void (window.__mark = 1))
const marked = (page) => page.evaluate(() => window.__mark === 1)

export async function gSettings() {
  const a = await account('a')
  const s = await account('s')
  // a의 저장이 s의 저장보다 "옛것"이 되게 맨 먼저 저장(계정을 바꾼 뒤 rev 비교가 초기화되는지 볼 때 씀)
  await a.api.must('PUT', '/settings/tileBarAt', { value: 'bottom' })

  const board = await s.api.must('POST', '/boards', { name: 'f7s' })
  const cardId = (await s.api.must('POST', `/boards/${board.hash}/cards`, { kind: 'folder' })).id
  await s.api.must('PATCH', `/cards/${cardId}`, { x: 0, y: 0, w: 480, h: 432 })
  const item = `[data-board-item="${cardId}"]`
  const barAt = (page) => attr(page.locator(`${item} [data-bar-at]`), 'data-bar-at')
  const ready = async (page) => {
    await page.waitForSelector(`${item} [data-path-bar]`, { timeout: 20000 })
    await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
    await settle(page)
  }
  const openDesk = async (page) => {
    await page.goto(`${WEB_URL}/b/${board.hash}?cam=0,0,1`)
    await ready(page)
  }
  const newTab = async (opts = {}) => open({ state: await loginState(s.name), who: 'set', ...opts })

  let A, B

  await step('계정 알약 메뉴 두 줄 · 열리는 탭 · 탭 바꾸기', async () => {
    A = await newTab({ who: 'set-A' })
    await openDesk(A)
    await openMenu(A)
    const rows = await menu(A).locator('[role=menuitem]').evaluateAll((els) => els.map((e) => ({ act: e.dataset.act ?? null, t: e.innerText.trim() })))
    check('메뉴 첫 두 줄 = 설정(data-act=settings) · 계정(data-act=account)', rows[0]?.act === 'settings' && rows[0]?.t === '설정' && rows[1]?.act === 'account' && rows[1]?.t === '계정', rows)
    await A.keyboard.press('Escape')
    await menu(A).waitFor({ state: 'detached' })

    await openDlg(A, 'settings')
    check('"설정" 줄 = 설정 탭으로 열림(제목·aria-selected)', (await title(A)) === '설정' && (await tabs(A)) === 'settings:true account:false', [await title(A), await tabs(A)])
    check('설정 탭 = 설정 몸통만(기기 목록·닉네임 없음)', (await dlg(A).locator('[data-settings]').count()) === 1 && (await dlg(A).locator('[data-login]').count()) === 0 && (await dlg(A).getByLabel('닉네임').count()) === 0)
    check('탭 묶음 = 창 오른쪽 벽에 붙음', await dlg(A).evaluate((el) => {
      const p = el.querySelector('.MuiDialog-paper').getBoundingClientRect()
      const g = el.querySelector('[role=tablist]').getBoundingClientRect()
      return Math.abs(p.right - g.right) <= 1.5
    }))
    await closeDlg(A)
    await openDlg(A, 'account')
    check('"계정" 줄 = 계정 탭으로 열림', (await title(A)) === '계정' && (await tabs(A)) === 'settings:false account:true', [await title(A), await tabs(A)])
    await expect('계정 탭 = 닉네임·기기 목록, 설정 몸통 없음', async () => ({ n: await dlg(A).getByLabel('닉네임').count(), l: await dlg(A).locator('[data-login]').count(), s: await dlg(A).locator('[data-settings]').count() }), (v) => v.n === 1 && v.l >= 1 && v.s === 0)
    await dlg(A).locator('[data-tab="settings"]').click()
    await expect('설정 탭 누름 -> 설정(창 그대로)', async () => ({ t: await title(A), s: await dlg(A).locator('[data-settings]').count(), tabs: await tabs(A) }), (v) => v.t === '설정' && v.s === 1 && v.tabs === 'settings:true account:false')
    await dlg(A).locator('[data-tab="account"]').click()
    await expect('계정 탭 누름 -> 계정', async () => ({ t: await title(A), n: await dlg(A).getByLabel('닉네임').count() }), (v) => v.t === '계정' && v.n === 1)
    await A.keyboard.press('Escape')
    await expect('Esc로 닫힘', () => dlg(A).count(), (v) => v === 0)
    await openDlg(A, 'settings')
    check('계정 탭에서 닫았어도 "설정" 줄은 설정 탭', (await tabs(A)) === 'settings:true account:false', await tabs(A))
    await closeDlg(A)
  })

  await step('설정 탭 모양 · 처음 값', async () => {
    await openDlg(A)
    const n = [await countOf(A, 'tileBarAt', 'account'), await countOf(A, 'tileBarAt', 'browser')]
    const v = [await values(A, 'account'), await values(A, 'browser')]
    check('전환마다 묶음 하나: 모든 기기 = 위·아래 / 이 브라우저만 = 위·아래(따로 안 정하면 [계정 따름] 없음)', n.join(' ') === '1,1,0 1,0,1' && v.join(' ') === 'top,bottom top,bottom', { n, v })
    const p = [await pressed(A, 'account'), await pressed(A, 'browser')]
    check('처음: 계정 = 위 눌림 · 브라우저 = 계정 값(위)을 따름 · 카드 경로 줄 위', p[0] === 'top' && p[1] === 'via:top' && (await barAt(A)) === 'top', [...p, await barAt(A)])
    check('손님이 아닌 계정의 서버 값 = 빈 것', JSON.stringify(await server(A)) === '{}', await server(A))
  })

  await step('계정 값이 아직 없을 때 브라우저 값만 고름', async () => {
    await seg(A, 'browser', 'bottom').click()
    await expect('브라우저 = 아래 -> 카드 경로 줄 아래', () => barAt(A), (v) => v === 'bottom')
    check('계정에는 저장하지 않음', JSON.stringify(await server(A)) === '{}', await server(A))
    check('따로 정하면 [계정 따름] 칸이 맨 앞', (await values(A, 'browser')) === 'inherit,top,bottom', await values(A, 'browser'))
    check('계정 묶음은 계정 값(없으면 기본 = 위)을 눌림으로 표시', (await pressed(A, 'account')) === 'top', { 기대: 'top', 계정묶음_눌림: await pressed(A, 'account'), 브라우저묶음: await pressed(A, 'browser'), 서버: await server(A) })
    await snap(A, 'settings-browser-only')
    await seg(A, 'browser', 'inherit').click()
    await expect('계정 따름 -> 위로', async () => ({ c: await barAt(A), a: await pressed(A, 'account') }), (v) => v.c === 'top' && v.a === 'top')
  })

  await step('계정 값 바꾸기 -> 서버 저장 · 다른 기기에 push', async () => {
    B = await newTab({ who: 'set-B' })
    await openDesk(B)
    await openDlg(B)
    await mark(B)
    check('(전제) 다른 기기: 위', (await barAt(B)) === 'top' && (await pressed(B, 'account')) === 'top')
    setFocus(A)
    await seg(A, 'account', 'bottom').click()
    await expect('누른 화면: 아래 눌림 + 카드 경로 줄 아래', async () => ({ p: await pressed(A, 'account'), c: await barAt(A) }), (v) => v.p === 'bottom' && v.c === 'bottom')
    await expect('서버에 저장', () => server(A), (v) => v.tileBarAt === 'bottom')
    await expect('다른 기기: 새로고침 없이 카드·설정 창 눌림 반영', async () => ({ c: await barAt(B), p: await pressed(B, 'account'), same: await marked(B) }), (v) => v.c === 'bottom' && v.p === 'bottom' && v.same)
    const p = await prefs(A)
    check('이 브라우저 = 계정 사본만(브라우저 값 없음)', p['nexus.user.settingsAccount'] === '{"tileBarAt":"bottom"}' && !('nexus.user.settings.tileBarAt' in p), p)
    await snap(A, 'settings-tab')
    await closeDlg(B)
    await closeDlg(A)
  })

  await step('새로고침 뒤 그대로', async () => {
    await openDesk(A)
    check('새로고침 -> 카드 경로 줄 아래', (await barAt(A)) === 'bottom', await barAt(A))
    await openDlg(A)
    check('새로고침 -> 계정 = 아래 눌림', (await pressed(A, 'account')) === 'bottom', await pressed(A, 'account'))
    await closeDlg(A)
    let served = 0
    await A.route('**/api/settings', async (route) => {
      await sleep(4000)
      served++
      await route.continue().catch(() => {})
    })
    await openDesk(A)
    const early = { c: await barAt(A), served }
    check('서버 응답 전에도 아래(사본, 깜빡임 막기)', early.c === 'bottom' && early.served === 0, early)
    await waitFor(() => served > 0, 6000)
    await A.unrouteAll({ behavior: 'wait' })
    const C = await newTab({ who: 'set-fresh' })
    await openDesk(C)
    await expect('새 로그인(사본 없는 브라우저)도 아래 = 서버 값', () => barAt(C), (v) => v === 'bottom')
    await C.context().close()
    setFocus(A)
  })

  await step('브라우저 값이 계정 값보다 우선', async () => {
    await openDlg(A)
    await seg(A, 'browser', 'top').click()
    await expect('이 브라우저만 위로', async () => ({ c: await barAt(A), b: await pressed(A, 'browser'), a: await pressed(A, 'account') }), (v) => v.c === 'top' && v.b === 'top' && v.a === 'bottom')
    check('계정(서버)은 그대로 · 다른 기기도 아래', (await server(A)).tileBarAt === 'bottom' && (await barAt(B)) === 'bottom', [await server(A), await barAt(B)])
    check('모든 기기 쪽에 "이 브라우저는 따로 정한 값(위)을 쓰는 중" 안내', (await rowText(A, 'tileBarAt')).includes(hereHint('위')), await rowText(A, 'tileBarAt'))
    check('localStorage에 브라우저 값', (await prefs(A))['nexus.user.settings.tileBarAt'] === '"top"', await prefs(A))
    await snap(A, 'settings-browser-wins')

    const A2 = await open({ ctx: A.context(), who: 'set-A2' })
    await openDesk(A2)
    check('같은 브라우저의 새 탭도 위', (await barAt(A2)) === 'top', await barAt(A2))
    await openDlg(A2)
    await seg(A2, 'browser', 'bottom').click()
    await expect('다른 탭에서 바꾸면 이 탭도 따라감(아래)', async () => ({ c: await barAt(A), b: await pressed(A, 'browser') }), (v) => v.c === 'bottom' && v.b === 'bottom')
    await seg(A2, 'browser', 'top').click()
    await expect('다시 위로 따라감', () => barAt(A), (v) => v === 'top')
    await A2.close()
    setFocus(A)

    await openDesk(A)
    check('새로고침 뒤에도 브라우저 값(위)', (await barAt(A)) === 'top', await barAt(A))
    await openDlg(A)
    await openDlg(B)
    setFocus(A)
    await seg(B, 'account', 'top').click()
    await expect('다른 기기가 계정을 위로 -> 이 창의 계정 눌림 반영', () => pressed(A, 'account'), (v) => v === 'top')
    await seg(B, 'account', 'bottom').click()
    await expect('계정을 아래로 -> 눌림은 아래, 이 브라우저 카드는 계속 위', async () => ({ a: await pressed(A, 'account'), c: await barAt(A) }), (v) => v.a === 'bottom' && v.c === 'top')
  })

  await step('계정 따름으로 되돌림', async () => {
    await ensureDlg(A)
    await seg(A, 'browser', 'inherit').click()
    await expect('계정 값(아래)을 따름', async () => ({ c: await barAt(A), b: await pressed(A, 'browser') }), (v) => v.c === 'bottom' && v.b === 'via:bottom')
    const row = await rowText(A, 'tileBarAt')
    check('localStorage 브라우저 값 지워짐 · 안내 사라짐', !('nexus.user.settings.tileBarAt' in (await prefs(A))) && !row.includes(HERE_HINT), [await prefs(A), row])
  })

  await step('저장 실패 -> 서버 값으로 되돌아감', async () => {
    allowStatus(400)
    await ensureDlg(A)
    let hit = 0
    await A.route('**/api/settings/tileBarAt', async (route) => {
      hit++
      await sleep(900)
      await route.fulfill({ status: 400, contentType: 'application/json', body: '{"message":"시험 거절"}' })
    })
    await seg(A, 'account', 'top').click()
    await expect('요청 중에는 고른 값(위)', async () => ({ a: await pressed(A, 'account'), c: await barAt(A) }), (v) => v.a === 'top' && v.c === 'top', 700)
    await expect('거절되면 아래로 되돌아감', async () => ({ a: await pressed(A, 'account'), c: await barAt(A), hit }), (v) => v.a === 'bottom' && v.c === 'bottom' && v.hit === 1)
    check('서버·사본 그대로', (await server(A)).tileBarAt === 'bottom' && (await prefs(A))['nexus.user.settingsAccount'] === '{"tileBarAt":"bottom"}', [await server(A), await prefs(A)])
    await A.unrouteAll({ behavior: 'wait' })
  })

  await step('빠르게 여러 번 눌러도 마지막 값', async () => {
    await ensureDlg(A)
    for (const v of ['top', 'bottom', 'top', 'bottom', 'top']) await seg(A, 'account', v).click()
    await sleep(1500)
    const got = { a: await pressed(A, 'account'), ac: await barAt(A), s: (await server(A)).tileBarAt, b: await pressed(B, 'account'), bc: await barAt(B) }
    check('누른 화면·서버·다른 기기 모두 위', Object.values(got).every((v) => v === 'top'), got)
    await seg(A, 'account', 'bottom').click()
    await expect('다시 아래(모두)', async () => ({ s: (await server(A)).tileBarAt, bc: await barAt(B) }), (v) => v.s === 'bottom' && v.bc === 'bottom')
    await closeDlg(B)
  })

  await step('끊긴 동안 놓친 변경 = 다시 연결되면 읽음', async () => {
    await ensureDlg(A)
    const C = await newTab({ who: 'set-cut' })
    const ctl = { live: [], dropped: 0, opened: 0 }
    await C.routeWebSocket(/\/api\/subscribe/, (ws) => {
      ctl.opened++
      const srv = ws.connectToServer()
      // 설정 push만 버려서 "놓친 변경"을 만듦
      srv.onMessage((m) => {
        if (String(m).includes('"SETTINGS:UPDATE"')) return void ctl.dropped++
        ws.send(m)
      })
      ctl.live.push({ ws, srv })
    })
    await openDesk(C)
    check('(전제) 아래', (await barAt(C)) === 'bottom')
    await seg(A, 'account', 'top').click()
    await waitFor(() => ctl.dropped > 0, 5000)
    await sleep(500)
    check('(전제) push를 버려 옛 값 그대로', ctl.dropped > 0 && (await barAt(C)) === 'bottom', { dropped: ctl.dropped, bar: await barAt(C) })
    for (const { ws, srv } of ctl.live.splice(0)) {
      await ws.close({ code: 1012 }).catch(() => {})
      await srv.close().catch(() => {})
    }
    await expect('다시 연결 -> 서버 값(위)', async () => ({ c: await barAt(C), opened: ctl.opened }), (v) => v.c === 'top' && v.opened >= 2, 12000)
    await C.context().close()
    setFocus(A)
    await seg(A, 'account', 'bottom').click()
    await expect('아래로 되돌림', () => server(A), (v) => v.tileBarAt === 'bottom')
  })

  await step('로그아웃 직후 브라우저 값 사라짐 -> 다시 로그인하면 계정 값만', async () => {
    allowStatus(401)
    await ensureDlg(A)
    await seg(A, 'browser', 'top').click()
    await holdStore(A)
    await mark(A)
    await seg(A, 'browser', 'bottom').click()
    const m1 = (await mem(A))?.browser?.tileBarAt
    await seg(A, 'browser', 'top').click()
    const m2 = (await mem(A))?.browser?.tileBarAt
    check('(전제) 가져온 저장소 = 앱이 쓰는 것(화면 조작이 반영)', m1 === 'bottom' && m2 === 'top', [m1, m2])
    check('(전제) 로그아웃 전: 브라우저 위 · 계정 아래', (await mem(A))?.account?.tileBarAt === 'bottom' && (await barAt(A)) === 'top', await mem(A))
    await closeDlg(A)
    await openMenu(A)
    await A.getByRole('menuitem', { name: '로그아웃' }).click()
    await expect('로그인 화면', async () => pathOf(A), (v) => v === '/login', 10000)
    check('(전제) 새로고침 없이 이동', await marked(A))
    const now = await mem(A)
    check('로그아웃 직후 메모리의 브라우저·계정 값 비움, 쓰이는 값 = 위', !!now && JSON.stringify(now.browser) === '{}' && JSON.stringify(now.account) === '{}' && now.value.tileBarAt === 'top', now)
    check('로그아웃 직후 localStorage 설정 키 없음', Object.keys(await prefs(A)).length === 0, await prefs(A))

    await A.locator('input[name=identification]').fill(s.name)
    await A.locator('input[name=password]').fill(PW)
    await A.getByRole('button', { name: '로그인', exact: true }).click()
    await ready(A)
    await expect('다시 로그인 -> 계정 값(아래), 브라우저 값 없음', async () => ({ c: await barAt(A), same: await marked(A), p: await prefs(A) }), (v) => v.c === 'bottom' && v.same && !('nexus.user.settings.tileBarAt' in v.p))
    await openDlg(A)
    check('다시 로그인 -> 브라우저 = 계정 값(아래)을 따름 · 계정 = 아래', (await pressed(A, 'browser')) === 'via:bottom' && (await pressed(A, 'account')) === 'bottom', [await pressed(A, 'browser'), await pressed(A, 'account')])
  })

  await step('같은 탭에서 다른 계정으로 로그인', async () => {
    allowStatus(401)
    await ensureDlg(A)
    await seg(A, 'account', 'top').click() // s의 저장이 a의 저장보다 새것이 되게
    await expect('(전제) s = 위', () => server(A), (v) => v.tileBarAt === 'top')
    await closeDlg(A)
    await go(A, '/devices', { cam: null })
    await holdStore(A)
    await mark(A)
    await openMenu(A)
    await A.getByRole('menuitem', { name: '로그아웃' }).click()
    await expect('로그인 화면', async () => pathOf(A), (v) => v === '/login', 10000)
    await A.locator('input[name=identification]').fill(a.name)
    await A.locator('input[name=password]').fill(PW)
    await A.getByRole('button', { name: '로그인', exact: true }).click()
    await A.waitForSelector('[data-board-host]', { timeout: 15000 })
    await expect('다른 계정의 값(아래)이 보임 — 앞 계정의 새 rev에 밀리지 않음', async () => ({ m: await mem(A), same: await marked(A) }), (v) => v.same && v.m?.account?.tileBarAt === 'bottom' && v.m?.value?.tileBarAt === 'bottom' && JSON.stringify(v.m?.browser) === '{}')
    await a.api.must('PUT', '/settings/tileBarAt', { value: 'top' })
    await expect('a 계정 = 위로 되돌림(뒤 묶음에 영향 없게)', async () => (await mem(A))?.value?.tileBarAt, (v) => v === 'top')
    await s.api.must('PUT', '/settings/tileBarAt', { value: 'bottom' })
  })

  await step('다른 기기에서 끝낸 로그아웃도 비움', async () => {
    allowStatus(401)
    const C = await newTab({ who: 'set-ended' })
    await openDesk(C)
    await openDlg(C)
    await seg(C, 'browser', 'top').click()
    await holdStore(C)
    await mark(C)
    await closeDlg(C)
    check('(전제) 브라우저 위 · 계정 아래', (await mem(C))?.browser?.tileBarAt === 'top' && (await mem(C))?.account?.tileBarAt === 'bottom', await mem(C))
    const items = (await (await C.context().request.get(`${WEB_URL}/api/users/sessions`)).json()).items
    const key = items.find((l) => l.current).key
    const r = await s.api.call('DELETE', `/users/sessions/${encodeURIComponent(key)}`)
    check('(전제) 다른 기기에서 이 세션 끝냄', r.status === 200, r.status)
    await expect('로그인 화면', async () => pathOf(C), (v) => v === '/login', 10000)
    const now = await mem(C)
    check('세션 끝 직후에도 메모리·localStorage 비움', (await marked(C)) && JSON.stringify(now?.browser) === '{}' && JSON.stringify(now?.account) === '{}' && Object.keys(await prefs(C)).length === 0, [now, await prefs(C)])
    await C.context().close()
  })

  await themeSteps()

  skip('손님 메뉴에 설정·계정 줄 없음', 'f7-lib에 손님 세션 준비가 없음')

  await step('로그인한 기기 쪽 넘김', () => pager(), 150_000)
}

// ===== 테마(계정 t) =====
async function themeSteps() {
  const t = await account('t')
  const board = await t.api.must('POST', '/boards', { name: 'f7t' })
  const openDesk = async (page) => {
    await page.goto(`${WEB_URL}/b/${board.hash}?cam=0,0,1`)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
    await settle(page)
  }
  // 시스템 밝기를 정한 새 컨텍스트(= 다른 기기)
  const device = async (colorScheme, who) => {
    const page = await open({ state: await loginState(t.name), who })
    await page.emulateMedia({ colorScheme })
    await openDesk(page)
    return page
  }

  let A, B

  await step('테마: 설정 탭 줄 · 값 목록 · 처음 값', async () => {
    A = await device('light', 'theme-A')
    check('처음(시스템 밝음): 밝은 바탕 · color-scheme light', isLight(await tone(A)), await tone(A))
    await openDlg(A)
    const n = [await countOf(A, 'theme', 'account'), await countOf(A, 'theme', 'browser')]
    check('테마 묶음 = 전환마다 하나(계정 · 이 브라우저)', n.join(' ') === '1,1,0 1,0,1', n)
    const v = [await themeValues(A, 'account'), await themeValues(A, 'browser')]
    check('테마 값 목록: 두 겹 다 system,light,dark(따로 안 정하면 [계정 따름] 없음)', v[0] === 'system,light,dark' && v[1] === 'system,light,dark', v)
    const p = [await themePressed(A, 'account'), await themePressed(A, 'browser')]
    check('테마 처음 눌림: 계정 system · 브라우저 = 계정 값(system)을 따름', p[0] === 'system' && p[1] === 'via:system', p)
    check('새 계정의 서버 값 = 빈 것', JSON.stringify(await server(A)) === '{}', await server(A))
    await snap(A, 'theme-light-settings')
    await closeDlg(A)
  })

  await step('테마: 계정 어둡게 -> 바로 적용 · 서버 저장 · 다른 기기에 push', async () => {
    B = await device('light', 'theme-B')
    await openDlg(B)
    await mark(B)
    check('(전제) 다른 기기: 밝음 · 계정 system', isLight(await tone(B)) && (await themePressed(B, 'account')) === 'system', [await tone(B), await themePressed(B, 'account')])
    setFocus(A)
    await openDlg(A)
    await mark(A)
    await themeSeg(A, 'account', 'dark').click()
    await expect('누른 화면: 새로고침 없이 어두운 바탕 · dark 눌림', async () => ({ ...(await tone(A)), p: await themePressed(A, 'account'), same: await marked(A) }), (v) => isDark(v) && v.p === 'dark' && v.same)
    await expect('서버에 theme=dark 저장', () => server(A), (v) => v.theme === 'dark')
    await expect('다른 기기: 새로고침 없이 어두움 · 눌림 반영', async () => ({ ...(await tone(B)), p: await themePressed(B, 'account'), same: await marked(B) }), (v) => isDark(v) && v.p === 'dark' && v.same)
    await closeDlg(B)
  })

  await step('테마: 어둡게 설정 창 바탕', async () => {
    setFocus(A)
    await ensureDlg(A)
    const paper = await dlg(A).locator('.MuiDialog-paper').evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, img: getComputedStyle(el).backgroundImage }))
    check('어둡게 설정 창 바탕 = #2C343F · background-image none', paper.bg === DIALOG_DARK && paper.img === 'none', paper)
    await snap(A, 'theme-dark-settings')
    await closeDlg(A)
    await snap(A, 'theme-dark-desk')
  })

  await step('테마: 새로고침 뒤 그대로 어두움', async () => {
    await openDesk(A)
    check('새로고침 -> 어두운 바탕', isDark(await tone(A)), await tone(A))
    await openDlg(A)
    check('새로고침 -> 계정 dark 눌림', (await themePressed(A, 'account')) === 'dark', await themePressed(A, 'account'))
    await closeDlg(A)
  })

  await step('테마: 새로고침 -> 설정 응답 전에도 어두움(시스템은 밝음)', async () => {
    setFocus(A)
    let served = 0
    await A.route('**/api/settings', async (route) => {
      await sleep(2000)
      served++
      await route.continue().catch(() => {})
    })
    await A.goto(`${WEB_URL}/b/${board.hash}?cam=0,0,1`)
    await waitFor(async () => [BODY_LIGHT, BODY_DARK].includes((await tone(A)).bg), 8000) // 앱이 바탕을 처음 칠한 때
    const early = { ...(await tone(A)), served }
    check('설정 응답 전: 어두운 바탕', isDark(early) && early.served === 0, early)
    await waitFor(() => served > 0, 8000)
    check('(전제) 늦춘 설정 요청이 실제로 나감', served > 0, served)
    await A.unrouteAll({ behavior: 'wait' })
    check('설정 응답 뒤에도 어두움', isDark(await tone(A)), await tone(A))
  })

  await step('테마: 브라우저 값 밝게 = 이 브라우저만 -> 계정 따름으로 되돌림', async () => {
    await ensureDlg(A)
    await themeSeg(A, 'browser', 'light').click()
    await expect('이 브라우저만 밝음(브라우저 light · 계정 dark 눌림)', async () => ({ ...(await tone(A)), b: await themePressed(A, 'browser'), a: await themePressed(A, 'account') }), (v) => isLight(v) && v.b === 'light' && v.a === 'dark')
    await sleep(800)
    check('다른 기기는 어두움 · 서버 값 dark 그대로', isDark(await tone(B)) && (await server(A)).theme === 'dark', [await tone(B), await server(A)])
    const hint = { theme: await rowText(A, 'theme'), bar: await rowText(A, 'tileBarAt') }
    check('테마 줄에만 "이 브라우저는 따로 정한 값(밝게)을 쓰는 중" 안내', hint.theme.includes(hereHint('밝게')) && !hint.bar.includes(HERE_HINT), hint)
    check('브라우저 테마를 정하면 [계정 따름] 칸이 맨 앞', (await themeValues(A, 'browser')) === 'inherit,system,light,dark', await themeValues(A, 'browser'))
    check('localStorage에 브라우저 테마 값', (await prefs(A))['nexus.user.settings.theme'] === '"light"', await prefs(A))
    await A.emulateMedia({ colorScheme: 'dark' })
    await sleep(500)
    check('시스템이 어두워도 브라우저 값 밝게가 우선', isLight(await tone(A)), await tone(A))
    await A.emulateMedia({ colorScheme: 'light' })
    await themeSeg(A, 'browser', 'inherit').click()
    await expect('계정 따름 -> 다시 어두움', async () => ({ ...(await tone(A)), b: await themePressed(A, 'browser') }), (v) => isDark(v) && v.b === 'via:dark')
    check('localStorage 브라우저 테마 값 지워짐 · 안내 사라짐', !('nexus.user.settings.theme' in (await prefs(A))) && !(await rowText(A, 'theme')).includes(HERE_HINT), [await prefs(A), await rowText(A, 'theme')])
  })

  await step('테마: 계정 system = 기기의 시스템 밝기를 따라감', async () => {
    await ensureDlg(A)
    await mark(A)
    await themeSeg(A, 'account', 'system').click()
    await expect('계정 system · 시스템 밝음 -> 밝음', () => tone(A), isLight)
    await expect('서버에 theme=system 저장', () => server(A), (v) => v.theme === 'system')
    const C = await device('dark', 'theme-C')
    check('어두운 시스템의 기기 = 어두움, 밝은 시스템의 기기 = 밝음', isDark(await tone(C)) && isLight(await tone(A)), { 어두운_시스템: await tone(C), 밝은_시스템: await tone(A) })
    await C.context().close()
    setFocus(A)
    await A.emulateMedia({ colorScheme: 'dark' })
    await expect('시스템을 어둡게 -> 새로고침 없이 어두움', async () => ({ ...(await tone(A)), same: await marked(A) }), (v) => isDark(v) && v.same)
    await A.emulateMedia({ colorScheme: 'light' })
    await expect('시스템을 밝게 -> 새로고침 없이 밝음', async () => ({ ...(await tone(A)), same: await marked(A) }), (v) => isLight(v) && v.same)
  })

  await step('테마: 로그아웃 뒤 로그인 화면 = 시스템 밝기', async () => {
    allowStatus(401)
    await ensureDlg(A)
    await themeSeg(A, 'account', 'dark').click()
    await expect('(전제) 서버 dark', () => server(A), (v) => v.theme === 'dark')
    await themeSeg(A, 'browser', 'dark').click()
    await expect('(전제) 로그아웃 전: 시스템은 밝은데 화면은 어두움', () => tone(A), isDark)
    check('(전제) localStorage에 브라우저 테마 dark', (await prefs(A))['nexus.user.settings.theme'] === '"dark"', await prefs(A))
    await closeDlg(A)
    await mark(A)
    await openMenu(A)
    await A.getByRole('menuitem', { name: '로그아웃' }).click()
    await expect('로그인 화면', async () => pathOf(A), (v) => v === '/login', 10000)
    await expect('로그인 화면 = 밝음(시스템), 새로고침 없이', async () => ({ ...(await tone(A)), same: await marked(A) }), (v) => isLight(v) && v.same)
    check('로그아웃 뒤 localStorage 설정 키 없음', Object.keys(await prefs(A)).length === 0, await prefs(A))
    await snap(A, 'theme-login-light')
    await A.emulateMedia({ colorScheme: 'dark' })
    await expect('로그인 화면: 시스템을 어둡게 -> 어두움', () => tone(A), isDark)
    await snap(A, 'theme-login-dark')
    await A.emulateMedia({ colorScheme: 'light' })
    await expect('로그인 화면: 시스템을 밝게 -> 밝음', () => tone(A), isLight)

    await A.locator('input[name=identification]').fill(t.name)
    await A.locator('input[name=password]').fill(PW)
    await A.getByRole('button', { name: '로그인', exact: true }).click()
    await A.waitForSelector('[data-board-host]', { timeout: 15000 })
    await expect('다시 로그인 -> 계정 값(어두움), 브라우저 값 없음', async () => ({ ...(await tone(A)), same: await marked(A), p: await prefs(A) }), (v) => isDark(v) && v.same && !('nexus.user.settings.theme' in v.p))
  })

  skip('테마: 어둡게에서 터미널 안 색은 그대로', 'settings 묶음 시험 환경에 터미널 카드가 없음(시험 계정에 장비 없음) — 다른 묶음은 고치지 않음')
}

// ===== 쪽 넘김(계정 p) =====
const OS = { Windows: 'Windows NT 10.0; Win64; x64', macOS: 'Macintosh; Intel Mac OS X 10_15_7', Linux: 'X11; Linux x86_64' }
const BASE = (os) => `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36`
const UA = {
  Chrome: (os) => BASE(os),
  Edge: (os) => `${BASE(os)} Edg/140.0`,
  Opera: (os) => `${BASE(os)} OPR/115.0`,
  Firefox: (os) => `Mozilla/5.0 (${os}; rv:141.0) Gecko/20100101 Firefox/141.0`,
  Safari: (os) => `Mozilla/5.0 (${os}) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`,
}
const ME = ['Chrome', 'Linux'] // 지금 기기. 나머지 11대는 서로 다른 브라우저·OS라 줄 글자로 구별됨
const COMBOS = Object.keys(UA)
  .flatMap((b) => Object.keys(OS).map((o) => [b, o]))
  .filter(([b, o]) => !(b === ME[0] && o === ME[1]))
  .slice(0, 11)

async function pager() {
  allowStatus(401)
  const p = await account('p')
  await p.api.call('DELETE', '/users/sessions') // 준비용 로그인까지 모두 끝내고 대수를 정확히
  const meUA = UA[ME[0]](OS[ME[1]])
  const me = await open({ state: await loginState(p.name, PW, meUA), userAgent: meUA, who: 'pager' })
  await go(me, '/devices')

  let made = 0
  const addTo = async (others) => {
    for (; made < others; made++) {
      const [b, o] = COMBOS[made]
      const r = await fetch(`${WEB_URL}/api/users/session`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA[b](OS[o]) }, body: JSON.stringify({ identification: p.name, password: PW }) })
      if (r.status !== 200) throw new Error(`로그인 ${made}: ${r.status}`)
      await sleep(30)
    }
  }
  const label = (ua) => {
    const hit = COMBOS.find(([b, o]) => UA[b](OS[o]) === ua)
    return hit ? hit.join(' · ') : ME.join(' · ')
  }
  const serverOthers = async () => (await (await me.context().request.get(`${WEB_URL}/api/users/sessions`)).json()).items.filter((l) => !l.current).map((l) => label(l.userAgent))
  const rows = () =>
    dlg(me)
      .locator('[data-login]')
      .evaluateAll((els) => els.map((e) => ({ k: e.dataset.login, n: /(Chrome|Edge|Opera|Firefox|Safari) · (Windows|macOS|Linux)/.exec(e.textContent)?.[0] ?? e.textContent })))
  const nav = () => dlg(me).locator('[data-login-pager]')
  const state = async () => {
    const r = await rows()
    const has = await nav().count()
    return {
      n: r.length,
      first: r[0]?.k,
      currents: r.filter((x) => x.k === 'current').length,
      others: r.filter((x) => x.k === 'other').map((x) => x.n),
      pager: has,
      pages: has ? await nav().locator('[data-act="login-page"]').evaluateAll((els) => els.map((e) => e.dataset.page).join(',')) : '',
      cur: has ? await attr(nav().locator('[aria-current="page"]'), 'data-page') : null,
      prevOff: has ? await nav().locator('[data-act="login-prev"]').isDisabled() : null,
      nextOff: has ? await nav().locator('[data-act="login-next"]').isDisabled() : null,
      total: /(\d+)대/.exec(await textOf(dlg(me).locator('.MuiDialogContent-root')))?.[1],
    }
  }
  const reopen = async (total) => {
    await closeDlg(me)
    await openDlg(me, 'account')
    await waitFor(async () => (await state()).total === String(total), 6000)
  }
  const goPage = async (act, page) => {
    await nav().locator(page ? `[data-act="login-page"][data-page="${page}"]` : `[data-act="${act}"]`).click()
    await sleep(250)
  }

  await addTo(5)
  await reopen(6)
  let v = await state()
  check('6대(지금 + 5) = 쪽 넘김 없음 · 6줄', v.total === '6' && v.n === 6 && v.first === 'current' && v.pager === 0, v)

  await addTo(6)
  await reopen(7)
  v = await state()
  check('7대 = 쪽 2개, 1쪽 = 지금 기기 + 5', v.total === '7' && v.pages === '1,2' && v.cur === '1' && v.n === 6 && v.first === 'current' && v.prevOff === true && v.nextOff === false, v)
  await goPage('login-next')
  v = await state()
  check('7대의 2쪽 = 지금 기기 + 1', v.cur === '2' && v.n === 2 && v.first === 'current' && v.currents === 1 && v.nextOff === true, v)

  await addTo(11)
  await reopen(12)
  const order = await serverOthers()
  check('(전제) 서버 순서 = 최근 로그인 먼저, 11대', order.length === 11 && order[0] === COMBOS[10].join(' · ') && order[10] === COMBOS[0].join(' · '), order)
  const p1 = await state()
  check('12대 = 쪽 3개, 처음 1쪽 · 이전 꺼짐', p1.total === '12' && p1.pages === '1,2,3' && p1.cur === '1' && p1.prevOff === true && p1.nextOff === false, p1)
  check('쪽 넘김 = 창 오른쪽 벽에 붙음 · 눌리는 자리', (await dlg(me).evaluate((el) => Math.abs(el.querySelector('.MuiDialog-paper').getBoundingClientRect().right - el.querySelector('[data-login-pager] > *').getBoundingClientRect().right) <= 1.5)) && (await nav().locator('[data-act="login-next"]').scrollIntoViewIfNeeded().then(() => hits(nav().locator('[data-act="login-next"]')))))
  await nav().scrollIntoViewIfNeeded()
  await snap(me, 'login-pager-1')
  await goPage('login-next')
  const p2 = await state()
  await goPage('login-next')
  const p3 = await state()
  await nav().scrollIntoViewIfNeeded()
  await snap(me, 'login-pager-3')
  check('각 쪽 맨 위 = 지금 기기(하나씩)', [p1, p2, p3].every((x) => x.first === 'current' && x.currents === 1), [p1, p2, p3].map((x) => [x.first, x.currents]))
  check('쪽마다 줄 수 6 · 6 · 2', p1.n === 6 && p2.n === 6 && p3.n === 2, [p1.n, p2.n, p3.n])
  check('세 쪽의 다른 기기 = 서버 순서 그대로(빠짐·겹침 없음)', JSON.stringify([...p1.others, ...p2.others, ...p3.others]) === JSON.stringify(order), [p1.others, p2.others, p3.others])
  check('3쪽 = 다음 꺼짐', p3.cur === '3' && p3.nextOff === true && p3.prevOff === false, p3)
  await goPage('login-prev')
  check('이전 -> 2쪽', (await state()).cur === '2', await state())
  await goPage(null, 1)
  check('쪽 번호 1 누름', (await state()).cur === '1', await state())
  await goPage(null, 3)
  check('쪽 번호 3 누름', (await state()).cur === '3', await state())

  const endOne = async () => {
    const before = await state()
    const row = dlg(me).locator('[data-login="other"]').first()
    const name = (await rows()).find((x) => x.k === 'other').n
    await row.locator('[data-act="login-end"]').click()
    await waitFor(async () => Number((await state()).total) === Number(before.total) - 1, 6000)
    await sleep(200)
    return { name, gone: !(await serverOthers()).includes(name) }
  }
  const first = await endOne()
  v = await state()
  check('3쪽의 마지막 기기 로그아웃 -> 그 기기가 서버에서 끝남', first.gone && first.name === order[10], first)
  check('끝 쪽이 사라지면 앞 쪽(2쪽), 11대 · 쪽 2개', v.total === '11' && v.cur === '2' && v.pages === '1,2' && v.n === 6 && v.first === 'current' && v.nextOff === true, v)

  const seen = []
  let allGone = true
  for (let i = 0; i < 4; i++) {
    const r = await endOne()
    allGone &&= r.gone && r.name === order[5 + i]
    const x = await state()
    seen.push({ total: x.total, cur: x.cur, n: x.n, first: x.first })
  }
  check('2쪽에서 하나씩 로그아웃: 눌린 그 기기가 끝남', allGone)
  check('남은 것이 있는 동안 2쪽 유지(줄 5·4·3·2)', JSON.stringify(seen.map((x) => `${x.total}/${x.cur}/${x.n}/${x.first}`)) === JSON.stringify(['10/2/5/current', '9/2/4/current', '8/2/3/current', '7/2/2/current']), seen)
  await endOne()
  v = await state()
  check('2쪽의 남은 기기까지 로그아웃 -> 1쪽 · 6대면 쪽 넘김 없음', v.total === '6' && v.n === 6 && v.pager === 0 && v.first === 'current', v)
  check('1쪽 = 남은 5대(서버와 같음) · 지금 창은 그대로', JSON.stringify(v.others) === JSON.stringify(await serverOthers()) && pathOf(me) === '/devices', [v.others, await serverOthers()])
}
