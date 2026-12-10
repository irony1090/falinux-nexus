// F1 화면 시험(가짜 서버): 로그인 428 -> 인증번호 흐름, 가입 중복 확인·확인 불일치, 찾기 -> 재설정. supervisor 없이 돈다
// 실행: node scripts/check/f1-screens.mjs
import { BASE, OUT, finish, mockServer, open, sleep, USER } from './lib.mjs'

const { browser, page, errors } = await open({ width: 420, height: 800 })
setTimeout(() => { console.log('시간 초과(60초)'); process.exit(2) }, 60_000).unref()
const results = []
const check = (name, ok, note) => {
  results.push({ name, ok, note })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? '  ' + note : ''}`)
}
const path = () => new URL(page.url()).pathname
const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
const calls = []

const state = await mockServer(page, { authed: false })
state.verifyOk = false
await page.route('**/api/users/session', (route) => {
  // 로그인(POST)만 가로챔: 인증 전 계정 = 428. 나머지는 mockServer 규칙
  if (route.request().method() === 'POST' && !state.verified) return json(route, 428, { message: '이메일 인증이 필요합니다', email: 'a***@x.com' })
  return route.fallback()
})
await page.route('**/api/users/verify', (route) => {
  calls.push(['verify', route.request().postDataJSON()])
  if (state.verifyOk) { state.verified = true; state.authed = true; return json(route, 200, USER) }
  return json(route, 400, { message: '번호가 맞지 않습니다', left: 2 })
})
await page.route('**/api/users/verify/resend', (route) => { calls.push(['resend']); return json(route, 200, {}) })
await page.route('**/api/users/available**', (route) => {
  const q = new URL(route.request().url()).searchParams
  return json(route, 200, q.get('identification') === 'taken' ? { available: false, message: '이미 사용 중인 아이디입니다' } : { available: true, message: '' })
})
await page.route('**/api/users/password/reset-request', (route) => json(route, 200, { message: 'ok' }))
await page.route('**/api/users/password/reset', (route) => { calls.push(['reset', route.request().postDataJSON()]); return json(route, 200, {}) })
await page.route('**/api/users/identification/find', (route) => json(route, 200, { message: '가입한 이메일로 아이디를 보냈습니다' }))

const field = (label) => page.getByRole('textbox', { name: label, exact: false })

// ---- 로그인 428 -> 인증번호 ----
await page.goto(BASE + '/login')
await page.getByRole('button', { name: '로그인', exact: true }).click()
await page.getByText('이메일 인증').first().waitFor()
check('428 이면 인증번호 카드가 뜸(번호를 보낸 주소 표시)', await page.getByText('a***@x.com').count() > 0)
await field('인증번호').fill('12 34 56') // 공백 섞인 붙여넣기도 숫자만
check('공백 섞인 입력은 숫자 6자리로', (await field('인증번호').inputValue()) === '123456')
await page.getByText('번호가 맞지 않습니다').waitFor()
check('6자리가 차면 바로 확인 요청', calls.some((c) => c[0] === 'verify' && c[1].code === '123456'))
check('틀리면 오류 줄 + 칸 비움', (await field('인증번호').inputValue()) === '')
await sleep(500) // 라벨 전환이 끝난 뒤에 찍는다
await page.screenshot({ path: `${OUT}/f1-code.png` })
state.verifyOk = true
await field('인증번호').fill('654321')
await page.waitForSelector('[data-board-host]', { timeout: 5000 })
check('맞으면 로그인되어 탁자로', path() === '/')
await page.getByRole('button', { name: '로그아웃' }).click()
await page.waitForSelector('form')

// ---- 가입 ----
await page.goto(BASE + '/signup')
await page.waitForSelector('form')
await field('아이디').fill('taken')
await page.getByText('이미 사용 중인 아이디입니다').waitFor()
check('가입: 입력이 멈추면 중복 확인, 쓸 수 없으면 오류 표시', true)
await field('닉네임').fill('nick')
await page.getByText('쓸 수 있는 닉네임입니다').waitFor()
check('가입: 쓸 수 있으면 안내 표시', true)
await page.getByLabel('비밀번호', { exact: true }).fill('abc')
await page.getByLabel('비밀번호 확인').fill('abd')
check('가입: 비밀번호 확인이 다르면 즉시 표시', (await page.getByText('비밀번호가 서로 다릅니다').count()) === 1)
await sleep(500)
await page.screenshot({ path: `${OUT}/f1-signup.png` })

// ---- 찾기 ----
await page.goto(BASE + '/find')
await page.waitForSelector('form')
await field('이메일').fill('a@x.com')
await page.getByRole('button', { name: '아이디 찾기' }).click()
await page.getByText('가입한 이메일로 아이디를 보냈습니다').waitFor()
check('찾기: 아이디 찾기 안내 문구', true)
await page.getByRole('button', { name: '재설정 번호 받기' }).click()
await page.getByText('비밀번호 재설정').first().waitFor()
check('찾기: 재설정 번호 단계로', (await page.getByText('인증번호를 보냈습니다').count()) === 1)
await field('인증번호').fill('111222')
await sleep(500)
await page.screenshot({ path: `${OUT}/f1-find-code.png` })
await page.getByLabel('새 비밀번호').fill('newpw1')
await page.getByLabel('비밀번호 확인').fill('newpw1')
await page.getByRole('button', { name: '바꾸기' }).click()
await page.getByText('비밀번호를 바꿨습니다').waitFor()
check('찾기: 재설정 요청에 이메일·번호·새 비밀번호를 보냄', calls.some((c) => c[0] === 'reset' && c[1].email === 'a@x.com' && c[1].code === '111222' && c[1].password === 'newpw1'))
await page.screenshot({ path: `${OUT}/f1-find.png` })

await browser.close()
// 428(인증 전 로그인)·400(번호 틀림)은 이 시험이 일부러 일으킨 응답이라 브라우저가 남기는 로그를 뺀다
finish(results, errors.filter((e) => !/status of (428|400)\b/.test(e)), true)
