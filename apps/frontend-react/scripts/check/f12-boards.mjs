// F12 시험: 묶음 B(탁자 이름 바꾸기·지우기, 2026-12-08). B1 메뉴 보임 · B2 이름 바꾸기 · B3 다른 탭 · B4 지우기 취소 · B5 지우기 · B6 실행 중 터미널 옮김 · B7 방문자 · B8 창 안 키
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051, 작업 트리 서버 코드) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). worker(장비 f4-chk)는 B6에서만. 다른 f 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f12-boards.mjs   환경변수: B_STEPS=B2,B6(그 단계만) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1   결과 스크린샷: out/f12/(눈으로 볼 것), out/f5/fail-B*-n.png(실패)
// 판정은 앱 상수를 읽지 않고 화면(data-* 속성·글자)·URL·API 응답으로만 한다. 헤드리스로 못 보는 것: 실제 한글 IME(CDP 조합 이벤트로 흉내)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, allow, camOf, settleCam, sleep, unexpectedErrors, waitFor } from './f4-lib.mjs'
import { altKey, altTwice, ctrlTwice } from './lib.mjs'
import {
  A, OUT5, account, accounts, check, closeAll, count, info, mkCard, mkZone, newBoard, notes, open, putMembers, readBoard, results, setFocus, setGroup, skip, step,
} from './f5-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f12')
mkdirSync(OUT, { recursive: true })
mkdirSync(OUT5, { recursive: true })
const WANT = (process.env.B_STEPS ?? '').split(',').filter(Boolean)
// 이번에 돌리는 단계의 지난 화면만 지움
const mine = (f) => !WANT.length || WANT.some((k) => f.includes(k))
for (const f of readdirSync(OUT)) if (mine(f)) rmSync(join(OUT, f))
for (const f of readdirSync(OUT5)) if (/^fail-B\d/.test(f) && mine(f)) rmSync(join(OUT5, f))

const T0 = Date.now()
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {})

// ===== 화면 =====
const PILL = '[aria-label="탁자 고르기"]'
const R_ITEM = '[data-board-rename]'
const D_ITEM = '[data-board-delete]'
const R_DLG = '[data-board-rename-dialog]'
const D_DLG = '[data-board-delete-dialog]'
const R_INPUT = `${R_DLG} input`
const R_OK = '[data-board-rename-ok]'
const D_OK = '[data-board-delete-ok]'
const DEFAULT = '기본 탁자'
const NONAME = '이름 없는 탁자'
// BT3·D1(지우기 문구): "카드 N장" = 모아 보기(root)·터미널 빼고 셈 · 터미널이 있을 때만 터미널 문장 · 지울 카드·구역·터미널이 다 없으면 빈 탁자
const TAIL = '되돌릴 수 없습니다.'
const TERMS = (k) => `터미널 카드 ${k}장은 실행 중이면 기본 탁자로 옮기고, 끝났으면 지웁니다. `
const bodyOf = async (page) => squash(await page.locator(`${D_DLG} .MuiDialogContent-root`).innerText())

const squash = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
const pillText = async (page) => squash(await page.locator(PILL).innerText())
const waitPill = (page, want, ms = 6000) => waitFor(async () => (await pillText(page)) === want, ms)
async function openMenu(page) {
  await page.locator(PILL).click()
  await page.getByRole('menu').waitFor()
  await sleep(250)
}
async function closeMenu(page) {
  await page.keyboard.press('Escape')
  await page.waitForSelector('[role=menu]', { state: 'detached', timeout: 5000 })
}
// 메뉴를 위에서부터 읽음: 항목 = 글자, 구분선 = '---', 소제목 = '# 글자'
const menuLines = (page) =>
  page.getByRole('menu').evaluate((ul) =>
    [...ul.children]
      .map((e) => {
        if (e.tagName === 'HR') return '---'
        const t = e.innerText.replace(/\s+/g, ' ').trim()
        return e.getAttribute('role') === 'menuitem' ? t : t ? '# ' + t : ''
      })
      .filter(Boolean),
  )
async function menuNames(page) {
  await openMenu(page)
  const lines = await menuLines(page)
  await closeMenu(page)
  return lines
}
// 탁자를 열고 목록(알약 이름)까지 붙을 때까지
async function go(page, hash) {
  setFocus(page)
  await page.goto(hash ? `${WEB_URL}/b/${hash}?cam=0,0,1` : `${WEB_URL}/`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  await page.waitForSelector(PILL)
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await waitFor(async () => (await pillText(page)) !== '탁자', 5000)
  await settleCam(page)
  await sleep(200)
}
const pageA = async (hash, who = 'a') => {
  const page = await open({ state: accounts.a.state, who })
  await go(page, hash)
  return page
}
async function openDialog(page, kind) {
  await openMenu(page)
  await page.locator(kind === 'rename' ? R_ITEM : D_ITEM).click()
  const dlg = kind === 'rename' ? R_DLG : D_DLG
  await page.waitForSelector(dlg)
  await sleep(350) // 열리는 움직임·자동 포커스
}
const dlgGone = (page, sel, ms = 6000) => page.waitForSelector(sel, { state: 'detached', timeout: ms }).then(() => true, () => false)

// 창이 닫힌 뒤 탁자 메뉴가 저절로 다시 열리지 않았나(열렸으면 닫고 계속)
async function noMenuAfter(page, what) {
  await sleep(500)
  const n = await count(page, '[role=menu]')
  if (n) await shot(page, `menu-reopened-${what.slice(0, 2)}`)
  check(`${what} 뒤 탁자 메뉴가 다시 열리지 않음`, !n, { menu: n ? await menuLines(page) : null })
  if (n) await closeMenu(page)
}

// 이 화면이 보낸 탁자 바꾸기·지우기 요청
function reqLog(page) {
  const log = []
  page.on('request', (r) => {
    const m = r.method()
    if ((m === 'PATCH' || m === 'DELETE') && /\/api\/boards\/[^/]+$/.test(r.url())) log.push({ m, path: r.url().replace(WEB_URL, ''), body: r.postData() })
  })
  return log
}
const myBoards = () => A().must('GET', '/boards')
const nameOnServer = async (hash) => (await myBoards()).find((b) => b.hash === hash)?.name
const mkBoard = async (name) => newBoard(name)

// ===== B1 메뉴 보임 =====
async function b1() {
  allow(/status of 401/) // 초대 페이지의 로그인 전 확인
  const mine = await mkBoard('B1 내 탁자')
  const b = await account('b')
  const theirs = (await b.api.must('POST', '/boards', { name: 'B1 남의 탁자' })).hash
  const z = await b.api.must('POST', `/boards/${theirs}/zones`, { name: '손님 자리', x: 256, y: 160, w: 480, h: 320 })
  await b.api.must('PUT', `/zones/${z.id}/members`, { members: [{ userId: accounts.a.uid, level: 20 }] })
  const def = (await myBoards()).find((x) => x.isDefault)

  const page = await pageA()
  await openMenu(page)
  const onDef = await menuLines(page)
  check('B1 기본 탁자(/): 이름 바꾸기·지우기 둘 다 없음', (await count(page, R_ITEM)) === 0 && (await count(page, D_ITEM)) === 0, onDef)
  await shot(page, 'B1-menu-default')
  await closeMenu(page)
  await go(page, def.hash)
  await openMenu(page)
  check('B1 기본 탁자(/b/해시): 둘 다 없음', (await count(page, R_ITEM)) === 0 && (await count(page, D_ITEM)) === 0, await menuLines(page))
  await closeMenu(page)

  await go(page, mine)
  await openMenu(page)
  const lines = await menuLines(page)
  check('B1 내 새 탁자: 둘 다 있음', (await count(page, R_ITEM)) === 1 && (await count(page, D_ITEM)) === 1, lines)
  check('B1 맨 아래 = 구분선 · 이름 바꾸기 · 지우기', JSON.stringify(lines.slice(-3)) === JSON.stringify(['---', '이 탁자 이름 바꾸기', '이 탁자 지우기']), lines)
  check('B1 "나를 넣은 탁자" 목록 아래에 붙음', lines.indexOf('# 나를 넣은 탁자') >= 0 && lines.indexOf('# 나를 넣은 탁자') < lines.indexOf('이 탁자 이름 바꾸기'), lines)
  await shot(page, 'B1-menu-mine')
  await closeMenu(page)

  await go(page, theirs)
  await openMenu(page)
  check('B1 남의 탁자(나를 넣은 탁자): 둘 다 없음', (await count(page, R_ITEM)) === 0 && (await count(page, D_ITEM)) === 0, await menuLines(page))
  check('B1 남의 탁자 알약 = "이름 (주인)"', (await pillText(page)) === `B1 남의 탁자 (${b.name})`, await pillText(page))
  await closeMenu(page)

  // 손님(초대 링크)
  const link = await b.api.must('POST', `/zones/${z.id}/invites`, { level: 10, expiresIn: 3600, allowGuest: true })
  const guest = await open({ who: 'guest' })
  await guest.goto(`${WEB_URL}/invite/${link.token}`)
  await guest.waitForSelector('[data-page="invite"][data-invite-state="none"]', { timeout: 15000 })
  await guest.locator('[data-inv="guest-name"] input, input[data-inv="guest-name"]').first().fill('손님1')
  await guest.locator('[data-inv="guest-enter"]').click()
  await guest.waitForSelector('[data-guest-board]', { timeout: 15000 })
  check('B1 손님: 탁자 메뉴(알약 버튼)·이름 바꾸기·지우기 없음', (await count(guest, PILL)) === 0 && (await count(guest, R_ITEM)) === 0 && (await count(guest, D_ITEM)) === 0, { pill: await count(guest, PILL) })
  await shot(guest, 'B1-guest')
}

// ===== B2 이름 바꾸기 =====
async function b2() {
  const hash = await mkBoard('B2 처음')
  const page = await pageA(hash)
  const log = reqLog(page)
  const patches = () => log.filter((r) => r.m === 'PATCH')

  await openDialog(page, 'rename')
  const input = page.locator(R_INPUT)
  check('B2 창: 입력칸에 지금 이름, 포커스', (await input.inputValue()) === 'B2 처음' && (await input.evaluate((e) => e === document.activeElement)), { v: await input.inputValue() })
  check('B2 창: maxLength 64', (await input.getAttribute('maxlength')) === '64', await input.getAttribute('maxlength'))
  await shot(page, 'B2-rename-dialog')
  await input.fill('B2 저장 단추')
  await page.locator(R_OK).click()
  check('B2 [저장] = 창 닫힘', await dlgGone(page, R_DLG))
  check('B2 알약 글자가 바로 바뀜', await waitPill(page, 'B2 저장 단추'), await pillText(page))
  const m1 = await menuNames(page)
  check('B2 메뉴 목록 이름이 바뀜(옛 이름 없음)', m1.includes('B2 저장 단추') && !m1.includes('B2 처음'), m1)
  check('B2 GET /boards 이름', (await nameOnServer(hash)) === 'B2 저장 단추', await nameOnServer(hash))
  check('B2 요청 = PATCH /api/boards/:hash 1번', patches().length === 1 && patches()[0].path === `/api/boards/${hash}`, patches())

  await openDialog(page, 'rename')
  await input.fill('B2 엔터')
  await input.press('Enter')
  check('B2 Enter = 저장·닫힘', (await dlgGone(page, R_DLG)) && (await waitPill(page, 'B2 엔터')) && (await nameOnServer(hash)) === 'B2 엔터', { pill: await pillText(page), server: await nameOnServer(hash) })
  await noMenuAfter(page, 'B2 새 이름 Enter')

  const before = patches().length
  await openDialog(page, 'rename')
  await input.fill('B2 취소될 이름')
  await page.locator(R_DLG).getByRole('button', { name: '취소' }).click()
  check('B2 [취소] = 닫힘', await dlgGone(page, R_DLG))
  await openDialog(page, 'rename')
  check('B2 다시 열면 지금 이름(취소한 글자 안 남음)', (await input.inputValue()) === 'B2 엔터', await input.inputValue())
  await input.fill('B2 이스케이프')
  await input.press('Escape')
  check('B2 Esc = 닫힘', await dlgGone(page, R_DLG))
  await sleep(500)
  check('B2 취소·Esc = 요청 없음·안 바뀜', patches().length === before && (await pillText(page)) === 'B2 엔터' && (await nameOnServer(hash)) === 'B2 엔터', { patches: patches().length - before, server: await nameOnServer(hash) })

  await openDialog(page, 'rename')
  await input.press('Enter')
  check('B2 이름 그대로 Enter = 닫힘', await dlgGone(page, R_DLG))
  await noMenuAfter(page, 'B2 이름 그대로 Enter')
  await openDialog(page, 'rename')
  await input.fill('  B2 엔터  ')
  await page.locator(R_OK).click()
  check('B2 앞뒤 공백만 더한 같은 이름 [저장] = 닫힘', await dlgGone(page, R_DLG))
  await sleep(400)
  check('B2 이름이 그대로면 요청 없음', patches().length === before, patches().slice(before))

  await openDialog(page, 'rename')
  await input.fill('')
  await input.pressSequentially('가'.repeat(70))
  const typed = await input.inputValue()
  check('B2 70자를 쳐도 입력칸은 64자', [...typed].length === 64, [...typed].length)
  await input.press('Enter')
  await dlgGone(page, R_DLG)
  const long = await waitFor(async () => (await nameOnServer(hash)) === '가'.repeat(64), 5000)
  check('B2 서버에 64자 저장(400 없음)', long, [...((await nameOnServer(hash)) ?? '')].length)
  await shot(page, 'B2-long-name')

  await openDialog(page, 'rename')
  await input.fill('   앞뒤 공백   ')
  await input.press('Enter')
  await dlgGone(page, R_DLG)
  check('B2 앞뒤 공백은 잘려 저장·표시', (await waitFor(async () => (await nameOnServer(hash)) === '앞뒤 공백', 5000)) && (await waitPill(page, '앞뒤 공백')), { server: await nameOnServer(hash), pill: await pillText(page) })

  for (const [label, value] of [['공백만', '    '], ['다 지움', '']]) {
    if (label === '다 지움') {
      await openDialog(page, 'rename')
      await input.fill('B2 다시 이름')
      await input.press('Enter')
      await dlgGone(page, R_DLG)
      await waitPill(page, 'B2 다시 이름')
    }
    await openDialog(page, 'rename')
    await input.fill(value)
    await page.locator(R_OK).click()
    await dlgGone(page, R_DLG)
    check(`B2 ${label} 저장 = 서버 빈 이름`, await waitFor(async () => (await nameOnServer(hash)) === '', 5000), await nameOnServer(hash))
    check(`B2 ${label}: 알약 "${NONAME}"`, await waitPill(page, NONAME), await pillText(page))
    const m = await menuNames(page)
    check(`B2 ${label}: 메뉴에 "${NONAME}"`, m.includes(NONAME), m)
  }
  await openDialog(page, 'rename')
  check('B2 이름 없는 탁자의 입력칸 = 빈 칸 + placeholder', (await input.inputValue()) === '' && (await input.getAttribute('placeholder')) === NONAME, { v: await input.inputValue(), p: await input.getAttribute('placeholder') })

  // 한글 조합 흉내: CDP 조합 -> 조합 중 Enter(isComposing) -> 확정 -> Enter
  const n0 = patches().length
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: '한', selectionStart: 1, selectionEnd: 1 })
  await sleep(100)
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 })
  await input.evaluate((e) => e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, bubbles: true, cancelable: true })))
  await sleep(500)
  check('B2 조합 중 Enter(isComposing) = 저장 안 함·창 유지', (await count(page, R_DLG)) === 1 && patches().length === n0, { dlg: await count(page, R_DLG), sent: patches().length - n0 })
  await cdp.send('Input.insertText', { text: '한글 이름' })
  await sleep(150)
  check('B2 조합 확정 뒤 입력칸 = 한글', (await input.inputValue()) === '한글 이름', await input.inputValue())
  await input.press('Enter')
  check('B2 확정 뒤 Enter = 저장', (await dlgGone(page, R_DLG)) && (await waitPill(page, '한글 이름')) && (await nameOnServer(hash)) === '한글 이름', { pill: await pillText(page), server: await nameOnServer(hash) })
}

// ===== B3 다른 탭 =====
async function b3() {
  allow(/status of 404 .*\/api\/(cards|boards)\//)
  const hash = await mkBoard('B3 둘 다 보는 탁자')
  const keep = await mkBoard('B3 남는 탁자')
  const one = await pageA(hash, 'tab1')
  const two = await pageA(keep, 'tab2')
  const three = await pageA(hash, 'tab3') // 지울 탁자를 같이 보는 내 탭
  setFocus(one)

  await openDialog(one, 'rename')
  await one.locator(R_INPUT).fill('B3 바뀐 이름')
  await one.locator(R_INPUT).press('Enter')
  await dlgGone(one, R_DLG)
  check('B3 같은 탁자를 보는 둘째 탭의 알약 이름이 바뀜', await waitPill(three, 'B3 바뀐 이름'), await pillText(three))
  await openMenu(two)
  const live = await waitFor(async () => (await menuLines(two)).includes('B3 바뀐 이름'), 6000)
  check('B3 다른 탁자를 보는 탭의 메뉴 목록 이름이 바뀜', live && !(await menuLines(two)).includes('B3 둘 다 보는 탁자'), await menuLines(two))
  await closeMenu(two)

  await openDialog(one, 'delete')
  await one.locator(D_OK).click()
  await dlgGone(one, D_DLG)
  await openMenu(two)
  const gone = await waitFor(async () => !(await menuLines(two)).includes('B3 바뀐 이름'), 6000)
  check('B3 다른 탭의 메뉴 목록에서 지운 탁자가 빠짐', gone && (await menuLines(two)).includes('B3 남는 탁자'), await menuLines(two))
  await closeMenu(two)

  await sleep(1500)
  await openMenu(three)
  const l3 = await menuLines(three)
  check('B3 지운 탁자를 보던 내 탭: 메뉴 목록에서 빠짐·바꾸기/지우기 줄 없음', !l3.includes('B3 바뀐 이름') && (await count(three, R_ITEM)) === 0, l3)
  await closeMenu(three)
  const body = squash(await three.locator('body').innerText())
  info(`B3 지운 탁자를 보던 내 둘째 탭(구역 없는 탁자): 알약="${await pillText(three)}" 안내문=${body.includes('탁자를 찾을 수 없습니다') ? '있음' : '없음'} url=${three.url().replace(WEB_URL, '')}`)
  await shot(three, 'B3-my-other-tab-after-delete')
  check('B3 지운 탁자를 보던 내 탭: 화면에서 치워짐("탁자를 찾을 수 없습니다")', body.includes('탁자를 찾을 수 없습니다'), body.slice(0, 200))
}

// ===== B4 지우기 취소 =====
async function b4() {
  const hash = await mkBoard('B4 문구')
  await mkCard(hash, 64, 96)
  await mkCard(hash, 448, 96)
  await mkZone(hash, { x: 64, y: 400, w: 480, h: 320 }, 'B4 구역')
  const cards = (await readBoard(hash)).cards.length // 모아 보기 카드 포함
  const page = await pageA(hash)
  const log = reqLog(page)
  await waitFor(async () => (await page.locator('[data-board-item]').count()) >= cards, 8000)

  await openDialog(page, 'delete')
  const dlg = page.locator(D_DLG)
  const title = squash(await dlg.locator('h2').innerText())
  const body = squash(await dlg.locator('.MuiDialogContent-root').innerText())
  check('B4 제목 = "<이름> 지우기"', title === 'B4 문구 지우기', title)
  const want = `카드 ${cards - 1}장, 구역 1개가 같이 지워집니다. ${TAIL}`
  check('B4 본문 = 카드(모아 보기 빼고)·구역 수, 터미널 문장 없음', body === want, { got: body, want })
  check('B4 기본 포커스 = 취소', await dlg.getByRole('button', { name: '취소' }).evaluate((e) => e === document.activeElement), await page.evaluate(() => document.activeElement?.textContent))
  await shot(page, 'B4-delete-dialog')

  await dlg.getByRole('button', { name: '취소' }).click()
  check('B4 [취소] = 닫힘', await dlgGone(page, D_DLG))
  await openDialog(page, 'delete')
  await page.keyboard.press('Escape')
  check('B4 Esc = 닫힘', await dlgGone(page, D_DLG))
  await openDialog(page, 'delete')
  await page.keyboard.press('Enter')
  check('B4 열자마자 Enter = 취소(지우지 않고 닫힘)', await dlgGone(page, D_DLG))
  await noMenuAfter(page, 'B4 취소 단추에서 Enter')
  check('B4 취소·Esc·Enter 뒤: DELETE 요청 없음, 탁자 그대로', !log.some((r) => r.m === 'DELETE') && new URL(page.url()).pathname === `/b/${hash}` && (await myBoards()).some((b) => b.hash === hash) && (await readBoard(hash)).cards.length === cards, { log, url: page.url() })

  // 빈 탁자(모아 보기 카드만) · 구역만 · 카드만
  const check1 = async (name, hash, want) => {
    await go(page, hash)
    await openDialog(page, 'delete')
    const got = await bodyOf(page)
    check(name, got === want, { got, want })
    await page.keyboard.press('Escape')
    await dlgGone(page, D_DLG)
  }
  const empty = await mkBoard('B4 빈 탁자')
  await check1('B4 모아 보기 카드만 = "빈 탁자입니다."', empty, `빈 탁자입니다. ${TAIL}`)
  await mkZone(empty, { x: 64, y: 96, w: 480, h: 320 }, 'B4 구역만')
  await check1('B4 구역만 = "구역 1개가 같이 지워집니다."', empty, `구역 1개가 같이 지워집니다. ${TAIL}`)
  const cardOnly = await mkBoard('B4 카드만')
  await mkCard(cardOnly, 64, 96)
  await check1('B4 카드만 = "카드 1장이 같이 지워집니다."', cardOnly, `카드 1장이 같이 지워집니다. ${TAIL}`)
}

// ===== B5 지우기 =====
async function b5() {
  allow(/status of 404 .*\/api\/(cards|boards)\//)
  const defName = (await myBoards()).find((b) => b.isDefault).name || DEFAULT
  const hash = await mkBoard('B5 지울 탁자')
  const ids = [(await mkCard(hash, 64, 96)).id, (await mkCard(hash, 448, 96)).id]
  const z = await mkZone(hash, { x: 64, y: 400, w: 480, h: 320 }, 'B5 구역')
  const page = await pageA()
  await go(page, hash)
  const log = reqLog(page)
  await openDialog(page, 'delete')
  await page.locator(D_OK).click()
  check('B5 [지우기] = 창 닫힘', await dlgGone(page, D_DLG))
  check('B5 주소 = /', await waitFor(() => new URL(page.url()).pathname === '/', 6000), page.url())
  check(`B5 알약 = "${defName}"`, await waitPill(page, defName), await pillText(page))
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  check('B5 기본 탁자 화면이 그려짐(지운 탁자의 카드 없음)', (await count(page, '[data-card-kind=root]')) >= 1 && (await count(page, `[data-board-item="${ids[0]}"]`)) === 0)
  check('B5 요청 = DELETE /api/boards/:hash 1번', log.filter((r) => r.m === 'DELETE').length === 1 && log[0].path === `/api/boards/${hash}`, log)
  const menu = await menuNames(page)
  check('B5 메뉴 목록에서 빠짐', !menu.includes('B5 지울 탁자'), menu)
  check('B5 GET /boards 목록에서 빠짐', !(await myBoards()).some((b) => b.hash === hash))
  const r = await A().call('GET', `/boards/${hash}`)
  check('B5 GET /boards/:hash = 404', r.status === 404, r.status)
  const cards = await Promise.all(ids.map((id) => A().call('GET', `/cards/${id}`)))
  check('B5 그 탁자의 카드도 지워짐(404)', cards.every((c) => c.status === 404), cards.map((c) => c.status))
  const zr = await A().call('PATCH', `/zones/${z.id}`, { name: 'x' })
  check('B5 그 탁자의 구역도 지워짐(404)', zr.status === 404, zr.status)
  check('B5 알림(오류) 없음', (await count(page, '.MuiSnackbarContent-message')) === 0)
  await shot(page, 'B5-after-delete')
  await page.goBack()
  await sleep(1200)
  info(`B5 지운 뒤 뒤로 가기: url=${page.url().replace(WEB_URL, '') || '/'} (replace 이동이라 지운 탁자 주소가 기록에서 바뀜)`)
  check('B5 뒤로 가기로 지운 탁자 주소에 안 돌아감', !page.url().includes(hash), page.url())
}

// ===== B6 실행 중 터미널 옮김 =====
let devFolder = 0
async function b6() {
  allow(/status of 404 .*\/api\/(cards|boards)\//)
  const first = accounts.a.api
  if (!T.env.instKey) {
    await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: 8 })
    T.env.instKey = await T.env.startWorker(first)
    devFolder = await mkNode(first, 'FOLDER', 'f12-dev', { dev: MAIN })
  }
  const hash = await mkBoard('B6 터미널 탁자')
  const def = (await myBoards()).find((b) => b.isDefault)
  const page = await pageA(hash)
  const sub = T.env.instKey.split('#')[1]
  // 터미널 실행은 "탭 id가 붙은 요청"이라 화면 안에서 보냄
  const exec = (x, to = hash) =>
    page.evaluate(
      async ({ url, body }) => {
        const r = await fetch(url, { method: 'POST', headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId'), 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        return { s: r.status, b: await r.json().catch(() => null) }
      },
      { url: `/api/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub)}/exec`, body: { folderId: devFolder, cmd: '{WORKER_SHELL}', cwd: T.env.fx, place: { hash: to, at: { x, y: 96 } } } },
    )
  const live = await exec(64), dead = await exec(720)
  if (live.s !== 200 || dead.s !== 200) throw new Error(`터미널 실행 ${live.s}/${dead.s} ${JSON.stringify(live.b).slice(0, 200)}`)
  const liveId = live.b.card.id, deadId = dead.b.card.id, liveUid = String(live.b.process.uid), deadUid = String(dead.b.process.uid)
  const plain = (await mkCard(hash, 64, 640)).id
  await sleep(1200)
  const kill = await first.call('POST', `/processes/kill/${deadUid}`, { force: true })
  await sleep(2000)
  info(`B6 둘째 터미널 끝냄: kill ${kill.status}`)
  await go(page, hash)
  await page.waitForSelector(`[data-board-item="${liveId}"] .xterm`, { timeout: 15000, state: 'attached' })
  await openDialog(page, 'delete')
  const got = await bodyOf(page), want = `카드 1장이 같이 지워집니다. ${TERMS(2)}${TAIL}` // 폴더 1 · 터미널 2는 따로(모아 보기 제외)
  check('B6 확인 창 본문 = 카드 1장(터미널 빼고) + "터미널 카드 2장은 …" 문장', got === want, { got, want })
  await shot(page, 'B6-delete-dialog')
  await page.locator(D_OK).click()
  await dlgGone(page, D_DLG)
  check('B6 주소 = /', await waitFor(() => new URL(page.url()).pathname === '/', 6000), page.url())
  check('B6 지운 탁자 = 404', (await first.call('GET', `/boards/${hash}`)).status === 404)
  const dcards = (await first.must('GET', `/boards/${def.hash}`)).cards
  const moved = dcards.find((c) => c.id === liveId)
  check('B6 서버: 기본 탁자에 실행 중 터미널 카드가 있음(같은 카드·같은 process)', !!moved && moved.kind === 'terminal' && String(moved.processUid) === liveUid, { moved, ids: dcards.map((c) => `${c.id}:${c.kind}`) })
  check('B6 화면: 기본 탁자에 그 터미널 카드가 새로고침 없이 보임', await waitFor(async () => (await count(page, `[data-board-item="${liveId}"] .xterm`)) > 0, 10000), { items: await count(page, `[data-board-item="${liveId}"]`) })
  const deadR = await first.call('GET', `/cards/${deadId}`)
  check('B6 끝난 process의 터미널 카드는 같이 지워짐', deadR.status === 404 && !dcards.some((c) => c.id === deadId), { status: deadR.status, body: deadR.body })
  check('B6 보통 카드도 같이 지워짐', (await first.call('GET', `/cards/${plain}`)).status === 404)
  // 옮긴 터미널이 아직 살아 있나
  await page.locator(`[data-board-item="${liveId}"] .xterm`).click({ force: true }).catch(() => {})
  await page.keyboard.type('echo B6-$((20+22))\n')
  const alive = await waitFor(() => page.locator(`[data-board-item="${liveId}"] .xterm-rows`).innerText().then((t) => t.includes('B6-42')), 8000)
  if (alive) check('B6 옮긴 터미널에 입력·출력이 됨', true)
  else info('B6 옮긴 터미널의 글자를 화면에서 못 읽음(카드가 화면 밖이거나 WebGL 렌더러일 수 있어 판정 안 함)')
  await shot(page, 'B6-default-board')
  await first.call('POST', `/processes/kill/${liveUid}`, { force: true })
  await sleep(800)

  // D1: 터미널 1장만 있는 탁자 = "빈 탁자"·"카드 N장" 없이 터미널 문장만
  const solo = await mkBoard('B6 터미널만')
  await go(page, solo)
  const one = await exec(64, solo)
  if (one.s !== 200) throw new Error(`터미널 실행 ${one.s} ${JSON.stringify(one.b).slice(0, 200)}`)
  await sleep(1200)
  await go(page, solo) // 직접 보낸 실행 요청의 카드는 이 탭에 안 붙음 -> 다시 열기
  await page.waitForSelector(`[data-board-item="${one.b.card.id}"] .xterm`, { timeout: 15000, state: 'attached' })
  await openDialog(page, 'delete')
  const soloGot = await bodyOf(page), soloWant = `${TERMS(1)}${TAIL}`
  check('B6 터미널 1장만 있는 탁자 = 터미널 문장 + "되돌릴 수 없습니다."만("빈 탁자"·"카드 1장이" 없음)', soloGot === soloWant, { got: soloGot, want: soloWant })
  await shot(page, 'B6-delete-dialog-term-only')
  await page.keyboard.press('Escape')
  await dlgGone(page, D_DLG)
  await first.call('POST', `/processes/kill/${one.b.process.uid}`, { force: true })
  await sleep(800)
}

// ===== B7 방문자 =====
async function b7() {
  allow(/status of (403|404)/)
  const c = await account('c')
  const hash = await mkBoard('B7 방문 탁자')
  const z = await mkZone(hash, { x: 256, y: 160, w: 640, h: 448 }, 'B7 구역')
  await putMembers(z.id, [{ userId: c.uid, level: 20 }])
  const card = (await mkCard(hash, 320, 240)).id
  const owner = await pageA(hash, 'owner')
  const visitor = await open({ state: c.state, who: 'visitor' })
  await go(visitor, hash)
  await visitor.waitForSelector(`[data-board-item="${card}"]`)
  setFocus(owner)
  await openDialog(owner, 'delete')
  await owner.locator(D_OK).click()
  await dlgGone(owner, D_DLG)
  setFocus(visitor)
  const gone = await waitFor(async () => squash(await visitor.locator('body').innerText()).includes('탁자를 찾을 수 없습니다'), 8000)
  check('B7 방문자 화면에서 치워짐("탁자를 찾을 수 없습니다")', gone && (await count(visitor, `[data-board-item="${card}"]`)) === 0, squash(await visitor.locator('body').innerText()).slice(0, 200))
  await openMenu(visitor)
  const lines = await menuLines(visitor)
  check('B7 방문자 메뉴 "나를 넣은 탁자"에서 빠짐', !lines.some((l) => l.startsWith('B7 방문 탁자')), lines)
  await closeMenu(visitor)
  await shot(visitor, 'B7-visitor')
}

// ===== B8 창 안 키 =====
async function b8() {
  const hash = await mkBoard('B8 키')
  await mkCard(hash, 64, 96)
  await mkCard(hash, 2400, 96)
  const page = await pageA(hash)
  const state = () =>
    page.evaluate(() => ({
      panel: !!document.querySelector('[data-spot-panel]'),
      sel: !!document.querySelector('[data-sel-pill]'),
      cam: !!document.querySelector('[data-cam-pill]'),
      gauge: document.querySelector('[data-hold-gauge]')?.getAttribute('data-hold-gauge') ?? null,
      active: document.activeElement?.tagName,
      spots: localStorage.getItem('nexus.user.desk.camSpots'),
    }))
  const sameCam = (a, b) => Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1 && Math.abs(a.s - b.s) < 0.002

  // 대조: 창이 없으면 Alt(0.25초)+오른쪽이 카메라를 옮김(이 판정이 의미 있으려면)
  const k0 = await camOf(page)
  await altKey(page, 'ArrowRight')
  await altKey(page, 'ArrowRight')
  await sleep(300)
  const k1 = await settleCam(page)
  check('B8 (대조) 창 없이 Alt(0.25초)+→ = 카메라가 움직임', !sameCam(k0, k1), { k0, k1 })

  for (const kind of ['rename', 'delete']) {
    const ko = kind === 'rename' ? '이름 창' : '지우기 창'
    const dlg = kind === 'rename' ? R_DLG : D_DLG
    await go(page, hash)
    await openDialog(page, kind)
    const a = await camOf(page)
    await altKey(page, 'ArrowRight')
    await altKey(page, 'ArrowRight')
    for (const key of ['Control+Alt+ArrowRight', 'Control+Alt+Digit1']) await page.keyboard.press(key)
    await sleep(300)
    const b = await settleCam(page)
    check(`B8 ${ko}: Alt(0.25초)+화살표·Ctrl+Alt+화살표·숫자가 탁자로 안 감`, sameCam(a, b) && (await count(page, dlg)) === 1, { a, b })

    // 왼쪽 Alt 길게 -> 떼기, Alt 두 번(이동 모드 여는 키)
    await sleep(500)
    await page.keyboard.down('AltLeft')
    await sleep(500)
    const mid = await state()
    await sleep(600)
    await page.keyboard.up('AltLeft')
    await sleep(500)
    const after = await state()
    await shot(page, `B8-${kind}-after-alt-hold`)
    check(`B8 ${ko}: Alt 길게 = 게이지·이동 모드·위치 판 안 뜸`, !mid.gauge && !after.cam && !after.panel, { mid: { gauge: mid.gauge, panel: mid.panel }, after: { cam: after.cam, panel: after.panel, active: after.active } })
    await altTwice(page)
    await sleep(500)
    const twice = await state()
    check(`B8 ${ko}: Alt 두 번 = 이동 모드·위치 판 안 뜸`, !twice.cam && !twice.panel, { cam: twice.cam, panel: twice.panel })
    // 사용자처럼 포커스를 다시 주지 않고 그대로 침
    if (kind === 'rename') {
      const input = page.locator(R_INPUT)
      const before = await input.inputValue()
      await page.keyboard.press('q')
      await sleep(300)
      const v = await input.inputValue()
      const s = await state()
      check('B8 이름 창: Alt 길게·두 번 뒤 그대로 친 글자가 입력칸에 들어감', v.includes('q'), { before, after: v, active: s.active, panel: s.panel, spots: s.spots })
    }
    await page.keyboard.press('Escape')
    await sleep(500)
    const esc = await state()
    check(`B8 ${ko}: Alt 길게·두 번 뒤 Esc 한 번 = 창이 닫힘`, (await count(page, dlg)) === 0, { dialog: await count(page, dlg), panel: esc.panel })
    await page.evaluate(() => localStorage.removeItem('nexus.user.desk.camSpots'))
  }

  // 이름 입력 중 Shift+글자(대문자)
  await go(page, hash)
  await openDialog(page, 'rename')
  const input = page.locator(R_INPUT)
  await input.fill('')
  await page.keyboard.down('Shift')
  await sleep(300)
  await page.keyboard.press('KeyA')
  await sleep(900)
  await page.keyboard.press('KeyB')
  await page.keyboard.up('Shift')
  await sleep(400)
  const s1 = await state()
  check('B8 이름 입력 중 Shift+글자(오래 누름) = 대문자만, 선택 모드 안 켜짐', (await input.inputValue()) === 'AB' && !s1.sel && !s1.panel, { v: await input.inputValue(), sel: s1.sel })
  await page.keyboard.down('Shift')
  await sleep(1000) // 다 찬 뒤 글자(OQ8(입력 중 길게 누르기))
  await page.keyboard.press('KeyC')
  await page.keyboard.up('Shift')
  await sleep(400)
  const s2 = await state()
  check('B8 이름 입력 중 Shift를 1초 누른 뒤 글자 = 선택 모드 안 켜짐', (await input.inputValue()) === 'ABC' && !s2.sel, { v: await input.inputValue(), sel: s2.sel })

  // BT1(창 안 키 무시): 수식키 하나만 길게 · 창 몸 글자를 눌러 포커스가 입력칸 밖일 때
  const hold = async (...keys) => {
    for (const k of keys) await page.keyboard.down(k)
    await sleep(1100)
    for (const k of [...keys].reverse()) await page.keyboard.up(k)
    await sleep(500)
    const s = await state()
    return { sel: s.sel, cam: s.cam, panel: s.panel, gauge: s.gauge }
  }
  const off = (r) => !r.sel && !r.cam && !r.panel
  for (const kind of ['rename', 'delete']) {
    const ko = kind === 'rename' ? '이름 창' : '지우기 창'
    for (const [label, keys] of [['Shift', ['Shift']], ['Ctrl', ['Control']], ['왼쪽 Alt', ['AltLeft']]]) {
      await go(page, hash)
      await openDialog(page, kind)
      const r = await hold(...keys)
      check(`B8 ${ko}: ${label}만 길게 = 게이지·모드 안 켜짐`, off(r) && !r.gauge, r)
    }
    await go(page, hash)
    await openDialog(page, kind)
    await ctrlTwice(page)
    await sleep(500)
    const tw = await state()
    check(`B8 ${ko}: Ctrl 두 번 = 선택 모드 안 켜짐`, off(tw), { sel: tw.sel, cam: tw.cam, panel: tw.panel })
    await go(page, hash)
    await openDialog(page, kind)
    await page.locator(`${kind === 'rename' ? R_DLG : D_DLG} h2`).click()
    const where = await page.evaluate(() => `${document.activeElement?.tagName} role=${document.activeElement?.getAttribute('role')}`)
    for (const [label, keys] of [['Ctrl+Alt', ['Control', 'AltLeft']], ['Shift', ['Shift']], ['Ctrl', ['Control']], ['왼쪽 Alt', ['AltLeft']]]) {
      const r = await hold(...keys)
      check(`B8 ${ko} 제목 글자를 누른 뒤 ${label} 길게 = 안 켜짐`, off(r), { ...r, focus: where })
    }
  }

  // 대조: 창을 닫으면 길게 누르기가 다시 됨
  await go(page, hash)
  await openDialog(page, 'rename')
  await page.keyboard.press('Escape')
  await dlgGone(page, R_DLG)
  await sleep(300)
  const ca = await hold('Control', 'AltLeft')
  check('B8 창 밖에서도 Ctrl+Alt 길게 = 아무것도 안 켜짐(없앰)', off(ca) && !ca.gauge, ca)
  const p = await hold('AltLeft')
  check('B8 (대조) 창을 닫은 뒤 Alt 길게 = 이동 모드(알약 + 위치 판)', p.cam && p.panel, p)
  const c = await hold('Control')
  check('B8 (대조) 이어서 Ctrl 길게(뗄 때) = 선택 모드', c.sel && !c.panel, c)
}

// ===== 실행 =====
const STEPS = [['B1', '메뉴 보임', b1], ['B2', '이름 바꾸기', b2], ['B3', '다른 탭', b3], ['B4', '지우기 취소', b4], ['B5', '지우기', b5], ['B6', '실행 중 터미널 옮김', b6], ['B7', '방문자', b7], ['B8', '창 안 키', b8]]
const hard = setTimeout(async () => {
  console.log('시간 초과(12분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 12 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄. 순서 의존: a가 첫 회원(관리자)
  setGroup('setup')
  const a = await account('a')
  const warm = await T.browser.newContext({ storageState: a.state })
  const wp = await warm.newPage()
  for (const path of ['/', '/devices', '/']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()

  for (const [key, label, run] of STEPS) {
    if (WANT.length && !WANT.includes(key)) continue
    setGroup(key)
    console.log(`\n=== ${key}(${label}) ===`)
    const t = Date.now()
    await step(`${key}(${label})`, run, 150_000)
    await closeAll()
    console.log(`    ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(일부러 낸 404 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `[${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(' | '))
  check('서버 5xx 없음', FIVE.length === 0, FIVE.slice(0, 5).map((e) => `[${e.group}] ${e.text}`).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
const num = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${num(r, 'PASS')} | ${num(r, 'FAIL')} | ${num(r, 'SKIP')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${num(results, 'PASS')} · 실패 ${fails.length} · 건너뜀 ${num(results, 'SKIP')} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 700) : ''}`)
for (const n of notes) console.log(`  NOTE [${n.group}] ${n.text}`)
console.log(`화면: ${OUT}/  실패 스크린샷: ${OUT5}/fail-B*.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
