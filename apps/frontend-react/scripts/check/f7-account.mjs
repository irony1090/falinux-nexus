// F7 시험 묶음 account: 계정 창(F7-4(계정 창)) — 닉네임·이메일·비밀번호·로그인한 기기·모든 기기 로그아웃. 시험 계정 d로만.
// 이메일 인증번호는 격리 supervisor가 메일을 안 보내고 로그에 찍는 것(BREVO_API_KEY 빈 값)을 확인한 뒤에만 누름
import { APPDLG, LIST, PW, account, allowStatus, answer, apiLoginStatus, card, check, supervisorLog, dialogText, expect, go, info, look, loginState, open, pathOf, setFocus, settle, skip, sleep, step, textOf, waitFor } from './f7-lib.mjs'

const UA_A = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const UA_B = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0'
const NICK = 'f7chk-d2'
const PW1 = 'pw-f7-acct-1111'
const PW2 = 'pw-f7-acct-2222'
const MAIL = 'f7chk-d-new@check.test'

const dlg = (page) => page.locator('[data-dialog="account"]')
const btn = (page, name) => dlg(page).locator(`[data-act="${name}"]`)
const logins = (page) => dlg(page).locator('[data-login]')
const txt = (page) => textOf(dlg(page).locator('.MuiDialog-paper'))
export async function openAccount(page) {
  await page.locator('[aria-label="계정"]').click()
  await page.locator('[data-act="account"]').click()
  await dlg(page).waitFor()
  await sleep(500)
}
async function closeAccount(page) {
  if (!(await dlg(page).count())) return
  await dlg(page).locator('[data-dialog-btn="close"]').click()
  await dlg(page).waitFor({ state: 'detached' })
}
// 로그에 찍힌 그 주소의 마지막 인증번호
function codeFor(to) {
  const log = supervisorLog()
  const at = log.lastIndexOf(`to=${to} `)
  return at < 0 ? null : (/\n\n(\d{6})\n\n/.exec(log.slice(at))?.[1] ?? null)
}

export async function gAccount() {
  const a = await account('a')
  const d = await account('d')
  await d.api.call('DELETE', '/users/sessions') // 앞 로그인(시험 준비용)을 모두 끝내 목록을 두 대로
  let A, B
  const newB = async (password) => {
    if (B) await B.context().close()
    B = await open({ state: await loginState(d.name, password, UA_B), userAgent: UA_B, who: 'acct-B' })
    await go(B, '/devices')
    setFocus(A)
  }

  await step('창 열기 · 로그인한 기기 두 대', async () => {
    allowStatus(401) // 다른 기기에서 로그아웃된 창의 남은 요청
    A = await open({ state: await loginState(d.name, PW, UA_A), userAgent: UA_A, who: 'acct-A' })
    await go(A, '/devices')
    await newB(PW)
    await openAccount(A)
    await expect('로그인한 기기 2대(지금 기기 먼저)', async () => ({ n: await logins(A).count(), first: await logins(A).first().getAttribute('data-login') }), (v) => v.n === 2 && v.first === 'current')
    check('브라우저·OS 표시', (await textOf(logins(A).nth(0))).includes('Chrome · Linux') && (await textOf(logins(A).nth(1))).includes('Edge · Windows'), [await textOf(logins(A).nth(0)), await textOf(logins(A).nth(1))])
    check('지금 기기에는 로그아웃 버튼 없음', (await logins(A).nth(0).locator('[data-act="login-end"]').count()) === 0 && (await logins(A).nth(1).locator('[data-act="login-end"]').count()) === 1)
    check('아이디 표시', (await txt(A)).includes(`아이디 ${d.name}`))
    await look(A, 'account')
  })

  await step('닉네임', async () => {
    allowStatus(400)
    check('바꾼 것이 없으면 변경 꺼짐', await btn(A, 'nick-save').isDisabled())
    await dlg(A).getByLabel('닉네임').fill(a.name)
    await expect('남의 닉네임 = 안내 + 변경 꺼짐', async () => ({ t: await txt(A), off: await btn(A, 'nick-save').isDisabled() }), (v) => v.t.includes('이미 쓰는 닉네임') && v.off)
    await dlg(A).getByLabel('닉네임').fill(NICK)
    await expect('쓸 수 있는 닉네임 안내', () => txt(A), (v) => v.includes('쓸 수 있는 닉네임입니다'))
    await dlg(A).getByLabel('닉네임').press('Enter')
    await expect('Enter로 바꿈', async () => ({ t: await txt(A), s: (await (await A.context().request.get(`${new URL(A.url()).origin}/api/users/session`)).json()).nickname }), (v) => v.t.includes('바꿨습니다') && v.s === NICK)
    await expect('아래 계정 알약의 이름도 바뀜', () => textOf(A.locator('[aria-label="계정"]')), (v) => v.includes(NICK))
  })

  await step('비밀번호 입력 검사', async () => {
    await btn(A, 'pw-save').click()
    await expect('빈 칸 거절', () => txt(A), (v) => v.includes('현재 비밀번호와 새 비밀번호를 입력하세요'))
    await dlg(A).getByLabel('현재 비밀번호').fill(PW)
    await dlg(A).getByLabel('새 비밀번호', { exact: true }).fill(PW1)
    await dlg(A).getByLabel('새 비밀번호 확인').fill(PW2)
    await btn(A, 'pw-save').click()
    await expect('확인이 다르면 거절', () => txt(A), (v) => v.includes('새 비밀번호 확인이 다릅니다'))
    await dlg(A).getByLabel('현재 비밀번호').fill('pw-wrong-0000')
    await dlg(A).getByLabel('새 비밀번호 확인').fill(PW1)
    await btn(A, 'pw-save').click()
    await expect('현재 비밀번호가 틀리면 거절', () => txt(A), (v) => v.includes('현재 비밀번호가 다릅니다'))
    check('거절한 동안 옛 비밀번호 그대로', (await apiLoginStatus(d.name, PW)) === 200)
    await dlg(A).getByLabel('현재 비밀번호').fill('')
    await dlg(A).getByLabel('새 비밀번호', { exact: true }).fill('')
    await dlg(A).getByLabel('새 비밀번호 확인').fill('')
  })

  await step('다른 기기 로그아웃', async () => {
    await closeAccount(A)
    await openAccount(A)
    // 바로 위 로그인 확인이 만든 줄까지 모두 끝냄: 지금 기기만 남을 때까지
    for (let i = 0; i < 5 && (await dlg(A).locator('[data-act="login-end"]').count()); i++) {
      const before = await logins(A).count()
      await dlg(A).locator('[data-act="login-end"]').first().click()
      await waitFor(async () => (await logins(A).count()) < before)
    }
    await expect('다른 기기를 로그아웃 -> 지금 기기만', () => logins(A).count(), (v) => v === 1)
    await expect('로그아웃된 창은 로그인 화면으로', async () => pathOf(B), (v) => v === '/login', 10000)
    check('지금 창은 그대로', pathOf(A) === '/devices' && (await dlg(A).count()) === 1)
  })

  await step('비밀번호 바꾸기 -> 다른 기기 로그아웃', async () => {
    await closeAccount(A)
    await newB(PW)
    await openAccount(A)
    await dlg(A).getByLabel('현재 비밀번호').fill(PW)
    await dlg(A).getByLabel('새 비밀번호', { exact: true }).fill(PW1)
    await dlg(A).getByLabel('새 비밀번호 확인').fill(PW1)
    await btn(A, 'pw-save').click()
    await expect('바꿈 안내', () => txt(A), (v) => v.includes('바꿨습니다 · 다른 기기는 로그아웃했습니다'))
    await expect('기기 목록을 다시 읽어 1대', () => logins(A).count(), (v) => v === 1)
    await expect('다른 기기는 로그인 화면으로', async () => pathOf(B), (v) => v === '/login', 10000)
    check('입력칸은 비워짐', (await dlg(A).getByLabel('현재 비밀번호').inputValue()) === '' && (await dlg(A).getByLabel('새 비밀번호', { exact: true }).inputValue()) === '')
    check('옛 비밀번호 안 됨 · 새 비밀번호 됨', (await apiLoginStatus(d.name, PW)) !== 200 && (await apiLoginStatus(d.name, PW1)) === 200)
  })

  await step('이메일 인증번호(메일 발송 꺼짐 확인 뒤)', async () => {
    if (!supervisorLog().includes('[mail] 발송 켜짐=false')) return void skip('이메일 인증번호', 'supervisor 로그에서 메일 발송 꺼짐을 확인하지 못함')
    allowStatus(400)
    const mail = () => dlg(A).getByLabel('새 이메일')
    await mail().fill('bad')
    await expect('형식이 틀리면 안내 + 보내기 꺼짐', async () => ({ t: await txt(A), off: await btn(A, 'mail-send').isDisabled() }), (v) => v.t.includes('이메일 형식이 아닙니다') && v.off)
    await mail().fill(`${a.name}@check.test`)
    await expect('남의 주소면 안내 + 보내기 꺼짐', async () => ({ t: await txt(A), off: await btn(A, 'mail-send').isDisabled() }), (v) => v.t.includes('이미 쓰는 이메일') && v.off)
    await mail().fill(MAIL)
    await expect('쓸 수 있는 주소 -> 보내기 켜짐', () => btn(A, 'mail-send').isEnabled(), (v) => v)
    await btn(A, 'mail-send').click()
    const otp = dlg(A).getByLabel('인증번호 6자리')
    await expect('보내면 번호 입력 줄 + 안내', async () => ({ n: await otp.count(), t: await txt(A) }), (v) => v.n === 1 && v.t.includes(`${MAIL}(으)로 보냈습니다`))
    await btn(A, 'mail-cancel').click()
    await expect('취소 -> 번호 줄 사라짐', () => otp.count(), (v) => v === 0)
    await mail().fill(MAIL)
    await expect('다시 보내기 켜짐', () => btn(A, 'mail-send').isEnabled(), (v) => v)
    await btn(A, 'mail-send').click()
    await otp.waitFor()
    const code = (await waitFor(() => codeFor(MAIL))) || ''
    check('인증번호가 supervisor 로그에 찍힘(실제 발송 없음)', /^\d{6}$/.test(code))
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0')
    await otp.fill(wrong)
    await expect('틀린 번호 -> 오류 글', () => textOf(dlg(A).locator('[role="alert"]')), (v) => v.length > 0)
    await otp.fill(code)
    await expect('맞는 번호 -> 바뀜 · 번호 줄 사라짐', async () => ({ t: await txt(A), n: await otp.count() }), (v) => v.t.includes('이메일을 바꿨습니다') && v.n === 0 && v.t.includes(MAIL) && v.t.includes('인증됨'))
    info('이메일 인증번호는 격리 supervisor의 로그 모드에서 보냄(실제 메일 없음)')
  })

  await step('창 닫기(Esc·버튼) · 다시 열기', async () => {
    // 번호 칸이 사라지면 포커스가 잠깐 body로 감(창의 포커스 가두기가 되돌림) -> 돌아온 뒤에 Esc. 걸린 시간은 남김
    const t0 = Date.now()
    const back = await waitFor(() => A.evaluate(() => !!document.activeElement?.closest('[data-dialog="account"]')), 3000, 10)
    info(`이메일 번호 확인 직후 포커스가 계정 창 안으로 돌아오기까지 ${back ? `${Date.now() - t0}ms 이하` : '3초 넘음'}`)
    check('(전제) 포커스가 계정 창 안', !!back)
    await A.keyboard.press('Escape')
    await expect('Esc로 닫힘', () => dlg(A).count(), (v) => v === 0)
    await openAccount(A)
    check('다시 열면 비밀번호 칸은 빈 칸', (await dlg(A).getByLabel('현재 비밀번호').inputValue()) === '')
    await closeAccount(A)
    check('닫기 버튼', (await dlg(A).count()) === 0)
  })

  await step('모든 기기에서 로그아웃', async () => {
    await newB(PW1)
    await openAccount(A)
    await btn(A, 'login-end-all').click()
    check('확인 창', (await dialogText(A)).includes('모든 기기에서 로그아웃'))
    await answer(A, 'cancel')
    check('취소하면 창·로그인 그대로', (await dlg(A).count()) === 1 && pathOf(A) === '/devices' && pathOf(B) === '/devices')
    await btn(A, 'login-end-all').click()
    await answer(A, 'ok')
    await expect('확인하면 두 창 모두 로그인 화면 · 계정 창 닫힘', async () => ({ a: pathOf(A), b: pathOf(B), d: await dlg(A).count(), c: await A.locator(APPDLG).count() }), (v) => v.a === '/login' && v.b === '/login' && v.d === 0 && v.c === 0, 10000)
    await A.locator('input[name=identification]').fill(d.name)
    await A.locator('input[name=password]').fill(PW1)
    await A.getByRole('button', { name: '로그인', exact: true }).click()
    await expect('다시 로그인(원래 주소 /devices)', async () => ({ p: pathOf(A), l: await card(A, 'list').count() }), (v) => v.p === '/devices' && v.l === 1, 15000)
    await sleep(700)
    check('다시 로그인해도 계정 창이 저절로 안 뜸', (await dlg(A).count()) === 0)
  })

  await step('일반 탁자·관리자 페이지에서도 열림', async () => {
    const p = await open({ state: a.state, who: 'acct-desk' })
    await p.goto(`${new URL(A.url()).origin}/`)
    await p.waitForSelector('[data-card-kind=root]')
    await settle(p)
    await openAccount(p)
    check('일반 탁자에서 계정 창', (await dlg(p).count()) === 1 && (await txt(p)).includes(`아이디 ${a.name}`))
    await closeAccount(p)
    await go(p, '/admin', { t: [LIST] })
    await openAccount(p)
    check('관리자 페이지에서 계정 창', (await dlg(p).count()) === 1 && pathOf(p) === '/admin')
    await closeAccount(p)
  })
}
