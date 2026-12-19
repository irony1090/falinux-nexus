// F0 시험: `/` 빈 탁자 — 콘솔 오류 없음, 끌면 ?cam= 바뀜, 휠 확대·축소. 개발 서버(8021)가 떠 있어야 함. 실행: node scripts/check/f0-board.mjs
import { BASE, OUT, camOf, finish, mockServer, open, sleep } from './lib.mjs'

const { browser, page, errors } = await open()
const results = []
const check = (name, ok, note) => results.push({ name, ok, note })

await mockServer(page) // F1 뒤에는 `/`가 로그인을 요구하므로 로그인된 상태로 가장한다(F0 화면만 봄)
await page.goto(BASE + '/')
await page.waitForSelector('[data-board-host]')
await sleep(500)
check('빈 탁자가 보임', (await page.locator('[data-board-host]').count()) === 1)
check('처음에는 ?cam= 없음', camOf(page) === null, `cam=${camOf(page)}`)

// 끌기 = 카메라 이동 (바탕을 마우스로 끌기)
await page.mouse.move(400, 400)
await page.mouse.down()
for (let i = 1; i <= 12; i++) { await page.mouse.move(400 + i * 15, 400 - i * 5); await sleep(16) }
await page.mouse.up()
const settle = async (until) => { for (let i = 0; i < 40 && !until(); i++) await sleep(100) } // 관성이 끝나고 주소가 써질 때까지(멈춘 뒤 300ms)
await settle(() => camOf(page))
const afterDrag = camOf(page)
check('끌면 ?cam= 이 바뀜', !!afterDrag, `cam=${afterDrag}`)

// Ctrl+휠 = 확대·축소(WP: Ctrl 없는 휠 = 카메라 이동)
await page.mouse.move(640, 400)
await page.keyboard.down('Control')
await page.mouse.wheel(0, -400)
await sleep(100)
await page.mouse.wheel(0, -400) // 처음 배율 = 기준 배율 50%라 첫 번째가 걸림(DZ)에 잡힐 수 있음
await page.keyboard.up('Control')
await settle(() => camOf(page) !== afterDrag)
const afterWheel = camOf(page)
check('Ctrl+휠로 ?cam= 의 배율이 바뀜', !!afterWheel && afterWheel !== afterDrag && Number(afterWheel.split(',')[2]) !== Number(afterDrag?.split(',')[2]), `cam=${afterWheel}`)

await page.screenshot({ path: `${OUT}/f0-board.png` })
console.log('스크린샷: ' + OUT + '/f0-board.png')
await browser.close()
finish(results, errors)
