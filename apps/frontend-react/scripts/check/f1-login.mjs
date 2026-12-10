// F1 시험: 로그인 -> `/` 탁자 -> 새로고침해도 유지 -> 로그아웃 -> `/`가 `/login`으로, 소켓 연결·돌아갈 주소 유지.
// 기본 = 실제 supervisor(8022, 개발 서버 8021이 프록시). `--mock` = 가짜 세션·소켓(supervisor 없이 화면 흐름만)
// 실행: node scripts/check/f1-login.mjs [--mock]   (계정 = SUPERVISOR_ID / SUPERVISOR_PW, 기본 deskadmin / Desk!2026)
import { BASE, OUT, finish, mockServer, open, sleep } from './lib.mjs'

const MOCK = process.argv.includes('--mock')
const ID = process.env.SUPERVISOR_ID ?? 'deskadmin'
const PW = process.env.SUPERVISOR_PW ?? 'Desk!2026'

const { browser, page, errors } = await open()
setTimeout(() => { console.log('시간 초과(60초)'); process.exit(2) }, 60_000).unref()
const results = []
const check = (name, ok, note) => {
  results.push({ name, ok, note })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? '  ' + note : ''}`)
}
const path = () => new URL(page.url()).pathname
const search = () => new URL(page.url()).search

// 소켓: 열린 /api/subscribe 연결과 받은 프레임을 모은다
const sockets = []
page.on('websocket', (ws) => {
  const rec = { url: ws.url(), opened: true, closed: false, frames: [] }
  sockets.push(rec)
  ws.on('framereceived', (f) => rec.frames.push(String(f.payload)))
  ws.on('close', () => (rec.closed = true))
})
let mock
// mock 모드의 소켓은 page 'websocket' 이벤트로 안 보여서 가짜 서버가 센 값을 쓴다
const liveSocket = () => (MOCK ? (mock.open > 0 ? { url: mock.urls.at(-1) } : undefined) : sockets.filter((s) => !s.closed && s.url.includes('/api/subscribe')).at(-1))
const gotTabId = async () => {
  for (let i = 0; i < 30; i++) {
    const s = liveSocket()
    if (MOCK ? s && (await page.evaluate(() => sessionStorage.getItem('nexus.tabId'))) === 'mock-tab' : s?.frames.some((f) => f.includes('TAB:ID'))) return true
    await sleep(100)
  }
  return false
}
const waitPath = async (p, ms = 5000) => {
  for (let i = 0; i < ms / 100 && path() !== p; i++) await sleep(100)
  return path() === p
}

if (MOCK) mock = await mockServer(page, { authed: false })
console.log(MOCK ? '모드: mock(가짜 서버)' : '모드: 실제 supervisor')

// 1. 로그인 전: `/` -> `/login`
await page.goto(BASE + '/')
await page.waitForSelector('form')
check('로그인 전 `/` 가 `/login` 으로', path() === '/login', page.url())

// 2. 돌아갈 주소 유지: 깊은 주소 -> /login?redirect=...
await page.goto(BASE + '/?cam=10,20,1')
await page.waitForSelector('form')
check('돌아갈 주소가 redirect 로 남음', path() === '/login' && new URLSearchParams(search()).get('redirect') === '/?cam=10,20,1', search())

// 3. 로그인 폼: 개발 기본값이 채워져 있음(.env.development.local)
const idVal = await page.locator('input[name=identification]').inputValue()
const pwVal = await page.locator('input[name=password]').inputValue()
check('개발 기본값이 폼에 채워짐(VITE_DEV_LOGIN_*)', idVal === ID && pwVal === PW, `id=${idVal}`)
await page.screenshot({ path: `${OUT}/f1-login.png` })

// 4. 로그인 -> 원래 주소(`/?cam=10,20,1`)로 돌아가 탁자가 보임
await page.locator('input[name=identification]').fill(ID)
await page.locator('input[name=password]').fill(PW)
await page.getByRole('button', { name: '로그인', exact: true }).click()
await page.waitForSelector('[data-board-host]', { timeout: 8000 }).catch(() => {})
const boardShown = (await page.locator('[data-board-host]').count()) === 1
check('로그인하면 탁자가 보임', boardShown && path() === '/', page.url())
check('돌아갈 주소(?cam=)가 유지됨', search().includes('cam='), search())
const nick = await page.locator('[data-board-ui] p').first().textContent().catch(() => '')
check('오른쪽 위에 닉네임이 보임', !!nick, `nick=${nick}`)
check('소켓이 연결되고 TAB:ID 를 받음', await gotTabId(), `url=${liveSocket()?.url}`)
const tabId = await page.evaluate(() => sessionStorage.getItem('nexus.tabId'))
check('탭 id 가 sessionStorage 에 저장됨', !!tabId, `tabId=${tabId}`)
await page.screenshot({ path: `${OUT}/f1-table.png` })

// 5. 새로고침해도 로그인 유지 + 소켓 다시 연결 + 같은 탭 id 로 접속
await page.reload()
await page.waitForSelector('[data-board-host]', { timeout: 8000 }).catch(() => {})
check('새로고침해도 `/` 탁자 유지', (await page.locator('[data-board-host]').count()) === 1 && path() === '/', page.url())
check('새로고침 뒤 소켓 다시 연결', await gotTabId())
check('새로고침 뒤 소켓 주소에 탭 id 를 실음', liveSocket()?.url.includes('tabId=' + encodeURIComponent(tabId ?? '__none__')) === true, liveSocket()?.url)

// 6. 로그인 상태에서 `/login` 은 `/` 로
await page.goto(BASE + '/login')
await page.waitForSelector('[data-board-host]', { timeout: 8000 }).catch(() => {})
check('로그인 상태로 `/login` 을 열면 `/` 로', path() === '/', page.url())

// 7. 로그아웃 -> `/login`, 소켓 끊김, `/` 로 가도 `/login`
await page.getByRole('button', { name: '로그아웃' }).click()
check('로그아웃하면 `/login`', await waitPath('/login'), page.url())
await sleep(500)
check('로그아웃하면 소켓이 닫힘', liveSocket() === undefined)
await page.goto(BASE + '/')
await page.waitForSelector('form')
check('로그아웃 뒤 `/` 가 `/login` 으로', path() === '/login', page.url())

// 8. 다른 기기가 이 세션을 끝냄(SESSION:END) -> 세션을 다시 확인해 401이면 로그아웃 화면으로
await page.locator('input[name=identification]').fill(ID)
await page.locator('input[name=password]').fill(PW)
await page.getByRole('button', { name: '로그인', exact: true }).click()
await page.waitForSelector('[data-board-host]', { timeout: 8000 }).catch(() => {})
await gotTabId()
const ended = await page.evaluate(async () => (await fetch('/api/users/sessions', { method: 'DELETE', credentials: 'include' })).status)
if (ended === 200) check('모든 기기 로그아웃(SESSION:END)을 받으면 `/login` 으로', await waitPath('/login'), page.url())
else console.log(`건너뜀  SESSION:END 시험 — DELETE /api/users/sessions 가 ${ended} 를 돌려줌`)

await browser.close()
console.log('스크린샷: ' + OUT + '/f1-login.png , ' + OUT + '/f1-table.png')
finish(results, errors, true)
