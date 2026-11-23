// 이메일 인증·비밀번호 재설정·아이디 찾기 브라우저 확인(가입 -> 428 -> 재발송 -> 인증 -> 로그인 / 찾기 -> 재설정 -> 새 비밀번호 로그인 / 폰 가로 넘침). 실행 = run.sh(격리 supervisor가 BASE에 떠 있어야 함)
// 메일은 발송이 꺼진 supervisor 로그(SUP_LOG)에서 읽는다. EMAIL_SHOT_DIR(없으면 SHOT_DIR)이 있으면 화면을 그 폴더에 찍는다 — REF-email.md
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
const { chromium } = createRequire(`${process.env.PW_DIR}/`)('playwright-core')
const BASE = process.env.BASE, DB = process.env.CHECK_DB, LOG = process.env.SUP_LOG, SHOT = process.env.EMAIL_SHOT_DIR || process.env.SHOT_DIR

let fails = 0
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${cond ? '' : extra}`); if (!cond) fails++ }
const sql = q => execFileSync('docker', ['exec', 'postgres15', 'psql', '-U', 'irony', '-d', DB, '-Atc', q]).toString().trim()
if (SHOT) mkdirSync(SHOT, { recursive: true })
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: join(SHOT, `${name}.png`) }) }
if (!LOG) throw new Error('SUP_LOG(supervisor 로그 경로)가 필요합니다')

// ---- 메일 = supervisor 로그 ----
const TS = /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}(\.\d+)? /
const HEAD = /\[mail\] \(발송 꺼짐\) to=(\S+) subject=(.*)$/
const mails = () => {
    const out = []
    let cur = null
    for (const line of readFileSync(LOG, 'utf8').split('\n')) {
        if (TS.test(line)) {
            const m = HEAD.exec(line)
            cur = m ? { to: m[1], subject: m[2], body: '' } : null
            if (cur) out.push(cur)
        } else if (cur) cur.body += (cur.body ? '\n' : '') + line
    }
    return out
}
const mark = () => mails().length
const nap = ms => new Promise(r => setTimeout(r, ms))
// since 이후 to 앞으로 온 메일(제목에 kind) — 발송이 커밋 뒤 비동기라 잠깐 기다린다
const waitMail = async (to, since, kind, timeout = 4000) => {
    for (const t0 = Date.now(); ; await nap(100)) {
        const m = mails().slice(since).find(x => x.to.toLowerCase() === to.toLowerCase() && (!kind || x.subject.includes(kind)))
        if (m || Date.now() - t0 > timeout) return m
    }
}
const tokenOf = (m, kind) => m && new RegExp(`/${kind}\\?token=([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])`).exec(m.body)?.[1]

const browser = await chromium.launch({ executablePath: process.env.CHROME })
const run = Date.now()
const id = `eml${run}`, nick = `메일${run % 100000}`, pw = 'Check1234!', pw2 = 'Changed5678!'
const email = `${id}@check.test`, email2 = `${id}-new@check.test`

const track = (page, errors) => {
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
}
const dialog = page => page.locator('.v-dialog.v-overlay--active')
const status = (page, text) => page.locator('[role=status], [role=alert]', { hasText: text }).first()
// 보이는지 확인 — 안 보이면 예외 대신 FAIL 한 줄
const see = async (name, loc, timeout = 6000) => ok(name, await loc.waitFor({ timeout }).then(() => true, () => false))
const overflowX = p => p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth)
// 타일이 넘침을 잘라 숨기면 scrollWidth에 안 잡힌다 — 타일 안 요소가 타일 좌우 밖으로 나갔는지(나간 요소 목록)
const clipped = async p => {
    await p.mouse.move(2, 2)   // 마우스가 버튼 위에 있으면 hover 모양이 재어짐
    await p.waitForTimeout(300)
    return p.evaluate(() => {
        const t = document.querySelector('.AuthTile .mb-tile')
        if (!t) return ['타일 없음']
        const r = t.getBoundingClientRect()
        const out = e => { const b = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}.${e.className}[${Math.round(b.left)}..${Math.round(b.right)} / 타일 ${Math.round(r.left)}..${Math.round(r.right)}]` }
        return [...t.querySelectorAll('*:not(.v-progress-linear, .v-progress-linear *)')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1) }).map(out)
    })
}
const inTile = async (p, name) => { const c = await clipped(p); ok(`${name} = 타일 밖으로 삐져나온 내용 없음`, c.length === 0, c.join(', ')) }
// 첫 화면이 그려질 때까지(AuthTile) 기다린다
const open = async (p, path) => { await p.goto(`${BASE}${path}`); await p.locator('.AuthTile').waitFor() }
const login = async (p, who, pass) => {
    await open(p, '/login')
    await p.locator('#au-id').fill(who)
    await p.locator('#au-pw').fill(pass)
    await p.locator('button[type=submit]').click()
}
const signupDone = async (p, who, mail, pass, nickname) => {
    await open(p, '/signup')
    await p.locator('#au-id').fill(who)
    await p.locator('#au-nick').fill(nickname)
    await p.locator('#au-email').fill(mail)
    await p.locator('#au-pw').fill(pass)
    await p.locator('#au-pw2').fill(pass)
    await p.getByText('쓸 수 있는 이메일입니다').waitFor()
    await p.locator('button[type=submit]').click()
}

const errors = []
try {
// ====== 데스크톱: 가입 -> 428 -> 재발송 -> 인증 -> 로그인 ======
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await ctx.newPage()
track(page, errors)

const m0 = mark()
await signupDone(page, id, email, pw, nick)
await status(page, '인증 메일을').waitFor()
ok('가입 = 안내 화면(보낸 주소 표시)', (await status(page, '인증 메일을').textContent()).includes(email), await status(page, '인증 메일을').textContent())
ok('가입 안내 화면 = 로그인으로 버튼', await page.getByRole('button', { name: '로그인으로' }).isVisible())
await shot(page, 'email-01-signup-done')
const mailSignup = await waitMail(email, m0, '이메일 인증')
const tokSignup = tokenOf(mailSignup, 'verify')
ok('가입 메일 = 그 주소로 · 링크 토큰', !!tokSignup, mailSignup?.body)
ok('가입 메일 링크 = 이 화면 주소(Origin)', mailSignup?.body.includes(`${BASE}/verify?token=`), mailSignup?.body)

await page.getByRole('button', { name: '로그인으로' }).click()
await page.waitForURL(u => new URL(u).pathname === '/login')
await page.locator('#au-id').fill(id)
await page.locator('#au-pw').fill(pw)
await page.locator('button[type=submit]').click()
await see('인증 전 로그인 = 428 안내', status(page, '이메일 인증이 필요합니다'))
ok('인증 전 로그인 = 재발송 버튼', await page.getByRole('button', { name: '인증 메일 다시 보내기' }).isVisible())
ok('인증 전 로그인 = 로그인 화면에 머묾', new URL(page.url()).pathname === '/login')
await shot(page, 'email-02-login-428')

const m1 = mark()
await page.getByRole('button', { name: '인증 메일 다시 보내기' }).click()
await see('재발송 = 성공 안내', status(page, '인증 메일을 다시 보냈습니다'))
const mailResend = await waitMail(email, m1, '이메일 인증')
const tokResend = tokenOf(mailResend, 'verify')
ok('재발송 메일 = 새 토큰', !!tokResend && tokResend !== tokSignup, `${tokSignup} / ${tokResend}`)
await shot(page, 'email-03-login-resent')
await page.locator('#au-pw').fill(pw + 'x')
ok('입력을 바꾸면 428 안내·재발송 버튼 사라짐', await page.getByRole('button', { name: '인증 메일 다시 보내기' }).count() === 0)

// 옛 링크 = 만료, 새 링크 = 인증
const old = await ctx.newPage()
track(old, errors)
await old.goto(`${BASE}/verify?token=${tokSignup}`)
await see('첫 메일 링크 = 만료 안내', status(old, '만료'))
await old.close()
const vp = await ctx.newPage()
track(vp, errors)
await vp.goto(`${BASE}/verify?token=${tokResend}`)
await see('최신 링크 = 가입이 끝났습니다', status(vp, '가입이 끝났습니다. 로그인해 주세요'))
ok('인증 화면 = 로그인으로 버튼', await vp.getByRole('button', { name: '로그인으로' }).isVisible())
await shot(vp, 'email-04-verify-ok')
await vp.reload()
await see('인증 링크 새로고침(두 번째) = 만료 안내', status(vp, '만료'))
await vp.close()

// 인증 뒤 로그인 -> 보드
await login(page, id, pw)
await page.waitForURL(u => new URL(u).pathname === '/')
await page.locator('button[aria-label^="계정 메뉴"]').waitFor()
ok('인증 뒤 로그인 = 보드로 이동', new URL(page.url()).pathname === '/')

// ---- 설정 창 계정 탭 · 이메일 ----
await page.locator('button[aria-label^="계정 메뉴"]').click()
await page.locator('.v-overlay--active .v-list-item', { hasText: '설정' }).click()
await dialog(page).waitFor()
await dialog(page).locator('button[role=tab]', { hasText: '계정' }).click()
const D = dialog(page)
await D.getByText('아이디·비밀번호 찾기에 씁니다').waitFor()
ok('계정 탭 = 가입 이메일 · 인증됨', (await D.locator('.name', { hasText: email }).count()) === 1 && await D.getByText('인증됨', { exact: true }).isVisible())
ok('계정 탭 = 인증 메일 보내기 버튼 처음엔 꺼짐', await D.getByRole('button', { name: '인증 메일 보내기' }).isDisabled())
await D.locator('[aria-label="새 이메일"]').fill(email2)
await D.getByText('쓸 수 있는 이메일입니다').waitFor()
const m2 = mark()
await D.getByRole('button', { name: '인증 메일 보내기' }).click()
await see('주소 변경 = 보냈다는 안내', D.getByText('인증 메일을 보냈습니다. 메일의 링크를 열면 바뀝니다'))
await shot(page, 'email-05-settings-account')
const mailChange = await waitMail(email2, m2, '이메일 인증')
const tokChange = tokenOf(mailChange, 'verify')
ok('주소 변경 메일 = 새 주소로 · 링크 토큰', !!tokChange, mailChange?.body)
ok('주소 변경 중에도 계정 주소는 옛 주소', (await D.locator('.name', { hasText: email }).count()) === 1)
// 같은 브라우저(로그인 중)에서 링크를 열면 인증 · 화면 계정 정보가 새로 읽힘
const vp2 = await ctx.newPage()
track(vp2, errors)
await vp2.goto(`${BASE}/verify?token=${tokChange}`)
await see('주소 변경 링크 = 이메일 주소가 등록되었습니다', status(vp2, '이메일 주소가 등록되었습니다'))
ok('로그인 중 인증 화면 = 확인 버튼(로그인으로 안 감)', await vp2.getByRole('button', { name: '확인', exact: true }).isVisible())
await vp2.close()
await page.reload()
await page.locator('button[aria-label^="계정 메뉴"]').click()
await page.locator('.v-overlay--active .v-list-item', { hasText: '설정' }).click()
await dialog(page).locator('button[role=tab]', { hasText: '계정' }).click()
await see('인증 뒤 계정 탭 = 새 주소', dialog(page).locator('.name', { hasText: email2 }))
await page.keyboard.press('Escape')

// ====== 찾기 -> 재설정 (로그인하지 않은 새 브라우저) ======
const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const anon = await ctx2.newPage()
track(anon, errors)
await open(anon, '/login')
await anon.getByRole('button', { name: '아이디·비밀번호 찾기' }).click()
await anon.waitForURL(u => new URL(u).pathname === '/find')
ok('로그인 화면 = 찾기 링크로 /find 이동', new URL(anon.url()).pathname === '/find')
await anon.locator('#au-email').fill(email2)

const m3 = mark()
await anon.getByRole('button', { name: '아이디 찾기' }).click()
await status(anon, '등록된 이메일이면 메일을 보냈습니다').waitFor()
const mailId = await waitMail(email2, m3, '아이디')
ok('아이디 찾기 메일 = 로그인 아이디', !!mailId && mailId.body.includes(id), mailId?.body)

const m4 = mark()
await anon.locator('button[type=submit]').click()
await anon.getByRole('button', { name: '아이디 찾기' }).waitFor()
await status(anon, '등록된 이메일이면 메일을 보냈습니다').waitFor()
await shot(anon, 'email-06-find-message')
const mailReset = await waitMail(email2, m4, '비밀번호 재설정')
const tokReset = tokenOf(mailReset, 'reset')
ok('재설정 메일 = 링크 토큰', !!tokReset, mailReset?.body)
ok('재설정 메일 링크 = 이 화면 주소(Origin)', mailReset?.body.includes(`${BASE}/reset?token=`), mailReset?.body)

await anon.locator('#au-email').fill(`nobody${run}@check.test`)
const m5 = mark()
await anon.locator('button[type=submit]').click()
await status(anon, '등록된 이메일이면 메일을 보냈습니다').waitFor()
await nap(1000)
ok('없는 주소 = 같은 안내 · 메일 없음', !mails().slice(m5).some(x => x.to.includes(`nobody${run}`)))
await anon.locator('#au-email').fill('nope')
await anon.locator('button[type=submit]').click()
await see('형식 오류 = 오류 안내', status(anon, '이메일 형식이 아닙니다'))

// 로그인 중이던 첫 브라우저(재설정 전)는 아직 로그인 상태
const before = await ctx.request.get(`${BASE}/api/users/session`)
ok('재설정 전 첫 브라우저 세션 200', before.status() === 200, before.status())

await open(anon, `/reset?token=${tokReset}`)
await anon.locator('#au-pw').fill(pw2)
await anon.locator('#au-pw2').fill(pw2 + '!')
await anon.getByText('비밀번호가 서로 다릅니다').waitFor()
await anon.locator('button[type=submit]').click()
await see('재설정 = 확인이 다르면 막음', status(anon, '비밀번호 확인이 다릅니다'))
await anon.locator('#au-pw2').fill(pw2)
await anon.locator('button[type=submit]').click()
await see('재설정 = 비밀번호를 바꿨습니다', status(anon, '비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요'))
await shot(anon, 'email-07-reset-ok')
const after = await ctx.request.get(`${BASE}/api/users/session`)
ok('재설정 뒤 첫 브라우저 세션 = 401(모든 기기 로그아웃)', after.status() === 401, after.status())

await anon.getByRole('button', { name: '로그인으로' }).click()
await anon.waitForURL(u => new URL(u).pathname === '/login')
await anon.locator('#au-id').fill(id)
await anon.locator('#au-pw').fill(pw)
await anon.locator('button[type=submit]').click()
await see('재설정 뒤 옛 비밀번호 = 로그인 안 됨', status(anon, '존재하지 않는 계정입니다'))
await anon.locator('#au-pw').fill(pw2)
await anon.locator('button[type=submit]').click()
await anon.waitForURL(u => new URL(u).pathname === '/')
await see('재설정 뒤 새 비밀번호 = 로그인 -> 보드', anon.locator('button[aria-label^="계정 메뉴"]'))

// 쓴 링크 = 만료
await open(anon, `/reset?token=${tokReset}`)
await anon.locator('#au-pw').fill('Third9999!')
await anon.locator('#au-pw2').fill('Third9999!')
await anon.locator('button[type=submit]').click()
await see('쓴 재설정 링크 = 만료 안내', status(anon, '만료'))

// ====== 인증 대기(428) 사용자가 아니어도 막히는 길: 인증 안 한 첫 화면들 ======
await ctx2.close()
await ctx.close()

// ====== 폰(390px) 가로 넘침 ======
const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
const ph = await phoneCtx.newPage()
track(ph, errors)
for (const [name, path] of [['/find', '/find'], ['/verify(토큰 없음)', '/verify'], ['/reset(토큰 없음)', '/reset'], ['/signup', '/signup'], ['/login', '/login'], ['/reset?token=(새 비밀번호 입력)', '/reset?token=x']]) {
    await open(ph, path)
    await ph.waitForTimeout(300)
    ok(`폰 390px ${name} = 가로 넘침 없음`, await overflowX(ph), await ph.evaluate(() => `${document.scrollingElement.scrollWidth} > ${innerWidth}`))
    await inTile(ph, `폰 390px ${name}`)
}
await open(ph, '/verify')
await see('/verify 토큰 없음 = 오류 안내', status(ph, '인증 링크가 올바르지 않습니다'))
await open(ph, '/reset')
await see('/reset 토큰 없음 = 오류 안내', status(ph, '재설정 링크가 올바르지 않습니다'))
await open(ph, '/find')
await ph.locator('#au-email').fill(`phone${run}@check.test`)
await ph.locator('button[type=submit]').click()
await status(ph, '등록된 이메일이면 메일을 보냈습니다').waitFor()
await shot(ph, 'email-08-phone-find')
ok('폰 390px /find 안내 문구 뒤 = 가로 넘침 없음', await overflowX(ph))
await inTile(ph, '폰 390px /find 안내 문구 뒤')

// 긴 주소로 가입한 안내 화면
const longId = `lng${run}`, longMail = `very.long.address.${run}.${'x'.repeat(30)}@subdomain.verylongexample.check.test`
const m6 = mark()
await signupDone(ph, longId, longMail, pw, `긴주소${run % 100000}`)
await status(ph, '인증 메일을').waitFor()
await shot(ph, 'email-09-phone-signup-done')
ok('폰 390px 가입 안내(긴 이메일) = 가로 넘침 없음', await overflowX(ph), await ph.evaluate(() => `${document.scrollingElement.scrollWidth} > ${innerWidth}`))
await inTile(ph, '폰 390px 가입 안내(긴 이메일)')
// 인증 뒤 안내 · 428 화면
const mailLong = await waitMail(longMail, m6, '이메일 인증')
await login(ph, longId, pw)
await status(ph, '이메일 인증이 필요합니다').waitFor()
await ph.getByRole('button', { name: '인증 메일 다시 보내기' }).click()
await status(ph, '인증 메일을 다시 보냈습니다').waitFor()
await shot(ph, 'email-10-phone-login-428')
ok('폰 390px 로그인 428 + 재발송 안내 = 가로 넘침 없음', await overflowX(ph), await ph.evaluate(() => `${document.scrollingElement.scrollWidth} > ${innerWidth}`))
await inTile(ph, '폰 390px 로그인 428 + 재발송 안내')
const tokLong = tokenOf(await waitMail(longMail, m6 + 1, '이메일 인증'), 'verify')
await ph.goto(`${BASE}/verify?token=${tokLong}`)
await status(ph, '가입이 끝났습니다').waitFor()
await shot(ph, 'email-11-phone-verify-ok')
ok('폰 390px 인증 성공 = 가로 넘침 없음', await overflowX(ph))
await inTile(ph, '폰 390px 인증 성공')
ok('긴 주소 가입 메일도 링크 토큰 있음', !!mailLong && !!tokenOf(mailLong, 'verify'))
await phoneCtx.close()
} catch (e) { ok('실행 중 예외 없음', false, e.stack) }

ok('콘솔·페이지 오류 없음', errors.length === 0, errors.join(' | '))
await browser.close()
console.log(fails ? `email-ui: ${fails}개 실패` : 'email-ui: 전부 통과')
process.exit(fails ? 1 : 0)
