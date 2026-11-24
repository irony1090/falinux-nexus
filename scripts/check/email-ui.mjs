// 이메일 인증번호(6칸)·비밀번호 재설정·계정 탭 브라우저 확인(가입 -> 번호 -> 보드 / 로그인 428 / 칸 동작 / 계정 탭 / 찾기 / 옛 링크 / 하루 20번 / 폰). 실행 = run.sh(격리 supervisor가 BASE에 떠 있어야 함)
// 번호는 발송이 꺼진 supervisor 로그(SUP_LOG) 메일 본문의 6자리 줄에서 읽는다. EMAIL_SHOT_DIR(없으면 SHOT_DIR)이 있으면 화면을 그 폴더에 찍는다 — REF-email.md · REF-email-pin.md
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
const { chromium } = createRequire(`${process.env.PW_DIR}/`)('playwright-core')
const BASE = process.env.BASE, DB = process.env.CHECK_DB, LOG = process.env.SUP_LOG, SHOT = process.env.EMAIL_SHOT_DIR || process.env.SHOT_DIR

let fails = 0, passes = 0
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${cond ? '' : extra}`); if (cond) passes++; else fails++ }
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
const mailsTo = (to, since = 0) => mails().slice(since).filter(x => x.to.toLowerCase() === to.toLowerCase())
// since 이후 to 앞으로 온 메일(제목에 kind) — 발송이 커밋 뒤 비동기라 잠깐 기다린다
const waitMail = async (to, since, kind, timeout = 4000) => {
    for (const t0 = Date.now(); ; await nap(100)) {
        const m = mails().slice(since).find(x => x.to.toLowerCase() === to.toLowerCase() && (!kind || x.subject.includes(kind)))
        if (m || Date.now() - t0 > timeout) return m
    }
}
const VERIFY = '이메일 인증번호', RESET = '비밀번호 재설정 인증번호', FINDID = '아이디 안내'
const codeOf = m => m && /^(\d{6})$/m.exec(m.body)?.[1]   // 번호는 문자열 그대로(앞자리 0)
const wrongOf = (real, k = 0) => { const c = String((100003 + k * 7919) % 1000000).padStart(6, '0'); return c === real ? String((100004 + k * 7919) % 1000000).padStart(6, '0') : c }
const spaced = c => ` ${c.slice(0, 3)} ${c.slice(3)} `

const browser = await chromium.launch({ executablePath: process.env.CHROME })
const run = Date.now()
const pw = 'Check1234!', pw2 = 'Changed5678!'
const PERM = ['clipboard-read', 'clipboard-write']
const errors = []

const track = (page, errs) => {
    page.on('pageerror', e => errs.push(e.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()) })
}
const dialog = page => page.locator('.v-dialog.v-overlay--active')
const status = (page, text) => page.locator('[role=status], [role=alert]', { hasText: text }).first()
// 보이는지 확인 — 안 보이면 예외 대신 FAIL 한 줄
const see = async (name, loc, timeout = 6000) => ok(name, await loc.waitFor({ timeout }).then(() => true, () => false))
const gone = async (name, loc, timeout = 6000) => ok(name, await loc.waitFor({ state: 'detached', timeout }).then(() => true, () => false))
const overflowX = p => p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth)
// 타일(또는 창) 안 요소가 좌우 밖으로 나갔는지(나간 요소 목록). 넘침을 잘라 숨기면 scrollWidth에 안 잡혀 따로 잰다 — Vuetify가 칸마다 숨겨 둔 spacer 입력은 안 보이므로 뺀다
const clipped = async (p, sel = '.AuthTile .mb-tile') => {
    await p.mouse.move(2, 2)   // 마우스가 버튼 위에 있으면 hover 모양이 재어짐
    await p.waitForTimeout(300)
    return p.evaluate(s => {
        const t = document.querySelector(s)
        if (!t) return ['컨테이너 없음']
        const r = t.getBoundingClientRect()
        const out = e => { const b = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}.${e.className}[${Math.round(b.left)}..${Math.round(b.right)} / 컨테이너 ${Math.round(r.left)}..${Math.round(r.right)}]` }
        return [...t.querySelectorAll('*:not(.v-progress-linear, .v-progress-linear *, .v-overlay-container *, .v-otp-input__spacer)')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > r.right + 1 || b.left < r.left - 1) }).map(out)
    }, sel)
}
const inTile = async (p, name, sel) => { const c = await clipped(p, sel); ok(`${name} = 컨테이너 밖으로 삐져나온 내용 없음`, c.length === 0, c.join(', ')) }
const fits = async (p, name, sel) => { ok(`${name} = 가로 넘침 없음`, await overflowX(p), await p.evaluate(() => `${document.scrollingElement.scrollWidth} > ${innerWidth}`)); await inTile(p, name, sel) }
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
const openAccountTab = async p => {
    const desk = p.locator('button[aria-label^="계정 메뉴"]'), more = p.locator('button[aria-label^="더 보기"]')
    await desk.or(more).first().waitFor()
    if (await desk.count()) {
        await desk.click()
        await p.locator('.v-overlay--active .v-list-item', { hasText: '설정' }).click()
    } else {
        await more.click()
        await p.locator('button[title="설정"]').click()
    }
    await dialog(p).waitFor()
    await dialog(p).locator('button[role=tab]', { hasText: '계정' }).click()
    await dialog(p).getByText('아이디·비밀번호 찾기에 씁니다').waitFor()
}

// ---- 번호 칸(.ct-otp) ----
const otp = (scope) => scope.locator('.ct-otp .v-otp-input__input').first()
const cells = scope => scope.locator('.ct-otp .v-field')
const cellTexts = scope => cells(scope).evaluateAll(es => es.map(e => e.textContent.trim()))
const focusedCell = scope => cells(scope).evaluateAll(es => es.findIndex(e => e.classList.contains('v-field--focused')))
const errCells = scope => cells(scope).evaluateAll(es => es.filter(e => e.classList.contains('v-field--error')).length)
const otpFocused = p => p.evaluate(() => document.activeElement?.classList.contains('v-otp-input__input') === true)
const typeCode = async (p, s, scope = p) => { await otp(scope).focus(); await p.keyboard.type(s, { delay: 15 }) }
const clearCode = async (p, scope = p) => { await otp(scope).focus(); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace') }
const pasteCode = async (p, text, scope = p) => { await p.evaluate(t => navigator.clipboard.writeText(t), text); await otp(scope).focus(); await p.keyboard.press('Control+v') }
const tapCell = async (p, i, scope = p, how = 'mouse') => {
    const b = await cells(scope).nth(i).boundingBox()
    const x = b.x + b.width / 2, y = b.y + b.height / 2
    if (how === 'touch') await p.touchscreen.tap(x, y)
    else await p.mouse.click(x, y)
    await p.waitForTimeout(150)   // 선택 변경(selectionchange)이 칸 모양에 반영되기까지
}
// 활성 칸이 i가 될 때까지 기다려 확인(선택 변경은 비동기)
const cellIs = async (scope, i, ms = 1500) => { for (const t0 = Date.now(); ; await nap(50)) { const at = await focusedCell(scope); if (at === i || Date.now() - t0 > ms) return at } }
const emptyBox = async (name, p, scope = p) => ok(name, (await otp(scope).inputValue()) === '' && (await cellTexts(scope)).every(t => t === ''), JSON.stringify(await cellTexts(scope)))

// 계정 탭 본문 = .AccountPanel을 담은 스크롤 컨테이너(overflow auto)가 가로로 밀리는지
const noHScroll = scope => scope.locator('.AccountPanel').evaluate(e => e.parentElement.scrollWidth <= e.parentElement.clientWidth)
const hScrollInfo = scope => scope.locator('.AccountPanel').evaluate(e => `${e.parentElement.scrollWidth} > ${e.parentElement.clientWidth}`)

// ---- 계정 도우미 ----
const api = (ctx, who, mail, nickname) => ctx.request.post(`${BASE}/api/users`, { data: { identification: who, nickname, password: pw, email: mail } })
// 가입 -> 메일 번호로 인증(그 컨텍스트가 로그인됨). 돌려주는 값 = 번호
const apiVerified = async (ctx, who, mail) => {
    const m0 = mark()
    const r = await api(ctx, who, mail, who)
    const code = codeOf(await waitMail(mail, m0, VERIFY))
    const v = await ctx.request.post(`${BASE}/api/users/verify`, { data: { identification: who, password: pw, code } })
    if (r.status() !== 200 || v.status() !== 200) throw new Error(`가입·인증 실패 ${r.status()} ${v.status()}`)
}
// 가입만(인증 전) — 첫 번호 돌려줌
const apiPending = async (ctx, who, mail) => {
    const m0 = mark()
    const r = await api(ctx, who, mail, who)
    if (r.status() !== 200) throw new Error(`가입 실패 ${r.status()}`)
    return codeOf(await waitMail(mail, m0, VERIFY))
}
const attemptsOf = who => Number(sql(`SELECT count(*) FROM email_attempts WHERE user_id = (SELECT id FROM users WHERE identification = '${who}')`))
const normalize = (t, ...addrs) => addrs.reduce((s, a) => s.split(a).join('ADDR'), t).replace(/\(\d+초\)/g, '(N초)').replace(/\s+/g, ' ')

// 시나리오 하나 = 예외가 나도 다음으로 간다
const scene = async (name, fn) => {
    const t0 = Date.now()
    console.log(`\n# ${name}`)
    try { await fn() } catch (e) { ok(`${name}: 실행 중 예외 없음`, false, e.stack.split('\n').slice(0, 4).join(' / ')) }
    console.log(`  (${((Date.now() - t0) / 1000).toFixed(1)}초)`)
}

// 첫 계정은 인증이 면제라 번호 시험에 못 쓴다 — DB가 비었으면 하나 만들어 둔다
if (sql('SELECT count(*) FROM users') === '0') {
    const boot = await browser.newContext()
    await api(boot, `boot${run}`, `boot${run}@check.test`, `boot${run}`)
    await boot.close()
}

// ====== 1. 데스크톱: 가입 -> 같은 타일이 번호 칸 -> 틀림 -> 6칸이 차면 버튼 없이 보드로 ======
await scene('1. 가입 번호 칸', async () => {
    const id = `eml${run}`, mail = `${id}@check.test`
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: PERM })
    const page = await ctx.newPage()
    track(page, errors)
    const m0 = mark()
    await signupDone(page, id, mail, pw, `메일${run % 100000}`)
    await see('가입 = 같은 타일이 번호 칸으로', page.locator('.ct-otp'))
    ok('번호 화면 제목 = 이메일 인증 · 같은 /signup 주소 · 가입 입력칸은 사라짐', (await page.locator('.AuthTile h1').textContent()) === '이메일 인증' && new URL(page.url()).pathname === '/signup' && (await page.locator('#au-id').count()) === 0)
    ok('번호 화면 = 보낸 주소 표시', (await page.locator('.mb-msg b').textContent()) === mail, await page.locator('.mb-msg').textContent())
    ok('번호 화면 = 왼쪽 ‹ 로그인 · 새 번호 받기 · 확인 버튼', await page.locator('.mb-start').getByText('로그인').isVisible() && await page.getByRole('button', { name: '새 번호 받기' }).isVisible() && await page.getByRole('button', { name: '확인', exact: true }).isVisible())
    ok('첫 칸에 포커스(입력칸이 포커스 · 첫 칸이 활성)', await otpFocused(page) && (await focusedCell(page)) === 0, await focusedCell(page))
    ok('칸 6개', (await cells(page).count()) === 6)
    ok('확인 버튼 = 6칸 전엔 꺼짐', await page.getByRole('button', { name: '확인', exact: true }).isDisabled())
    await shot(page, 'pin-01-signup-code')
    const mailSignup = await waitMail(mail, m0, VERIFY)
    const code = codeOf(mailSignup)
    ok('가입 메일 = 그 주소로 1통 · 번호 줄 6자리 · 첫 줄 가입 화면', !!code && mailsTo(mail, m0).length === 1 && /가입 화면/.test(mailSignup.body.split('\n')[0]), mailSignup?.body)

    await typeCode(page, wrongOf(code))
    await see('틀림 = 4번 남음 안내', status(page, '인증번호가 맞지 않습니다 · 4번 남음'))
    await emptyBox('틀림 = 칸 비움', page)
    ok('틀림 = 6칸이 오류 모양', (await errCells(page)) === 6, await errCells(page))
    ok('틀림 뒤 포커스가 입력칸에 남음 · 첫 칸 활성(바로 다시 입력)', await otpFocused(page) && (await focusedCell(page)) === 0, await focusedCell(page))
    ok('틀림 뒤에도 같은 화면 · 확인 버튼 꺼짐', new URL(page.url()).pathname === '/signup' && await page.getByRole('button', { name: '확인', exact: true }).isDisabled())
    await shot(page, 'pin-02-signup-wrong')

    await page.keyboard.type(code.slice(0, 5), { delay: 15 })   // 칸을 다시 누르지 않고 바로 입력
    ok('다시 입력하면 오류 모양·안내가 사라짐', (await errCells(page)) === 0 && (await page.locator('[role=alert]').count()) === 0)
    ok('5칸까지는 확인 버튼 꺼짐 · 아직 가입 화면', await page.getByRole('button', { name: '확인', exact: true }).isDisabled() && new URL(page.url()).pathname === '/signup')
    ok('입력한 5자리가 칸에 그대로', (await cellTexts(page)).join('') === code.slice(0, 5), JSON.stringify(await cellTexts(page)))
    await page.keyboard.type(code[5])
    await page.waitForURL(u => new URL(u).pathname === '/')   // 확인 버튼은 누르지 않았다
    await see('6칸이 차면 버튼 없이 보드로', page.locator('button[aria-label^="계정 메뉴"]'))
    const s = await ctx.request.get(`${BASE}/api/users/session`)
    const sj = await s.json()
    ok('그 로그인으로 세션 200 · 인증됨 · 주소 그대로', s.status() === 200 && sj.emailVerified === true && sj.email === mail, JSON.stringify(sj))
    ok('틀린 1번만 시도 행으로 남음', attemptsOf(id) === 1, attemptsOf(id))
    await ctx.close()
})

// ====== 2. 로그인 428: 자동 발송 없음 · 새 번호 받기 · 돌아가기 · 5번 잠김 · 붙여넣기 로그인 · 아이디 저장 ======
await scene('2. 로그인 428 번호 칸', async () => {
    const id = `lgn${run}`, mail = `${id}@check.test`
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: PERM })
    const page = await ctx.newPage()
    track(page, errors)
    const code0 = await apiPending(ctx, id, mail)
    ok('가입 메일 번호', !!code0)
    const n0 = mailsTo(mail).length

    await open(page, '/login')
    await page.locator('#au-id').fill(id)
    await page.locator('#au-pw').fill(pw)
    await page.getByRole('button', { name: '아이디 저장' }).click()
    ok('아이디 저장 켬', (await page.getByRole('button', { name: '아이디 저장' }).getAttribute('aria-pressed')) === 'true')
    await page.locator('button[type=submit]').click()
    await see('인증 전 로그인 = 번호 타일', page.locator('.ct-otp'))
    ok('번호 타일 = 제목 이메일 인증 · 가입할 때 보낸 안내 · 보낸 주소 · /login 그대로', (await page.locator('.AuthTile h1').textContent()) === '이메일 인증' && /^가입할 때 .*로 보낸 인증번호를 입력하세요/.test(await page.locator('.mb-msg').textContent()) && (await page.locator('.mb-msg b').textContent()) === mail && new URL(page.url()).pathname === '/login')
    ok('번호 타일 = 첫 칸 포커스 · 안내 "없으면 [새 번호 받기]를 누르세요"', await otpFocused(page) && (await page.locator('.mb-note').textContent()).includes('없으면 [새 번호 받기]를 누르세요'), await page.locator('.mb-note').textContent())
    await nap(1500)
    ok('428 = 자동 발송 없음(메일 수 그대로)', mailsTo(mail).length === n0, mailsTo(mail).length - n0)
    await shot(page, 'pin-03-login-code')

    const m1 = mark()
    await page.getByRole('button', { name: '새 번호 받기' }).click()
    const mailResend = await waitMail(mail, m1, VERIFY)
    const code1 = codeOf(mailResend)
    ok('새 번호 받기 = 메일 1통 · 새 번호 · 첫 줄 로그인 화면', !!code1 && code1 !== code0 && mailsTo(mail).length === n0 + 1 && /로그인 화면/.test(mailResend.body.split('\n')[0]), mailResend?.body)
    await see('새 번호 받기 뒤 초록 안내', status(page, '새 번호를 보냈습니다. 전에 받은 번호는 쓸 수 없습니다'))
    ok('새 번호 받기 뒤 버튼 = "새 번호 (NN초)" 꺼짐', /^새 번호 \(\d+초\)$/.test((await page.locator('.mb-end .mb-btn').first().textContent()).trim()) && await page.locator('.mb-end .mb-btn').first().isDisabled(), await page.locator('.mb-end .mb-btn').first().textContent())
    ok('새 번호 받기 뒤 안내 "30분 안에 입력" · 칸 비어 있고 포커스', (await page.locator('.mb-note').textContent()).includes('30분 안에 입력') && await otpFocused(page) && (await otp(page).inputValue()) === '')
    await shot(page, 'pin-04-login-resent')

    await typeCode(page, code0)
    await see('옛 번호 = 틀림(4번 남음)', status(page, '인증번호가 맞지 않습니다 · 4번 남음'))
    await emptyBox('옛 번호 틀림 = 칸 비움', page)
    ok('새 번호를 받은 뒤엔 틀려도 "보낸 새 인증번호" 문구 유지', /로 보낸 새 인증번호를 입력하세요/.test(await page.locator('.mb-msg').textContent()) && (await page.locator('.mb-note').textContent()).includes('30분 안에 입력'), await page.locator('.mb-msg').textContent())

    // ‹ 로그인으로 돌아가면 입력값 유지
    await page.locator('.mb-start').getByText('로그인').click()
    await page.locator('#au-id').waitFor()
    ok('‹ 로그인 = 로그인 화면으로 · 아이디·비밀번호·아이디 저장 그대로', (await page.locator('#au-id').inputValue()) === id && (await page.locator('#au-pw').inputValue()) === pw && (await page.getByRole('button', { name: '아이디 저장' }).getAttribute('aria-pressed')) === 'true')
    await page.locator('button[type=submit]').click()
    await see('다시 로그인 = 번호 타일(428)', page.locator('.ct-otp'))
    ok('다시 연 번호 타일 = 새 번호 버튼 켜짐(남은 초 처음부터)', (await page.getByRole('button', { name: '새 번호 받기' }).isEnabled()))

    // 5번 틀리면 칸 잠김(이미 1번 틀림 -> 3,2,1 남음 -> 5번째)
    for (const left of [3, 2, 1]) {
        await typeCode(page, wrongOf(code1, left))
        await see(`틀림 = ${left}번 남음`, status(page, `인증번호가 맞지 않습니다 · ${left}번 남음`))
        await emptyBox(`틀림(${left}번 남음) = 칸 비움`, page)
    }
    await typeCode(page, wrongOf(code1, 9))
    await see('5번째 틀림 = 번호 끝 안내', status(page, '5번 틀렸거나 30분이 지났습니다. 새 번호를 받으세요'))
    ok('5번 잠김 = 칸 꺼짐 · 확인 버튼 꺼짐 · 새 번호 받기는 켜짐', await otp(page).isDisabled() && await page.getByRole('button', { name: '확인', exact: true }).isDisabled() && await page.getByRole('button', { name: '새 번호 받기' }).isEnabled())
    ok('5번 잠김 = 안내 줄의 "새 번호를 받으세요"만 보임(남은 횟수 문구 없음)', !(await page.locator('.mb-fields').textContent()).includes('번 남음'))
    await shot(page, 'pin-05-login-locked')

    const m2 = mark()
    await page.getByRole('button', { name: '새 번호 받기' }).click()
    const code2 = codeOf(await waitMail(mail, m2, VERIFY))
    await see('새 번호로 풀림 = 초록 안내', status(page, '새 번호를 보냈습니다'))
    ok('새 번호로 풀림 = 칸 켜짐 · 포커스 · 오류 안내 없음', await otp(page).isEnabled() && await otpFocused(page) && (await page.locator('[role=alert]').count()) === 0 && !!code2 && code2 !== code1)

    await pasteCode(page, spaced(code2))   // " 482 913 " 모양
    await page.waitForURL(u => new URL(u).pathname === '/')
    await see('공백 섞인 붙여넣기 = 로그인 -> 보드', page.locator('button[aria-label^="계정 메뉴"]'))
    const ck = (await ctx.cookies(BASE)).find(c => c.name === 'remember_id')
    ok('아이디 저장 쿠키 = 번호 로그인에도 저장됨(값 = 아이디)', ck?.value === id, JSON.stringify(ck))
    await ctx.close()
})

// ====== 3. 칸 동작(찾기 화면의 번호 칸 — 자동 제출이 없어 시도를 안 씀) ======
await scene('3. 칸 동작', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: PERM })
    const p = await ctx.newPage()
    track(p, errors)
    await open(p, '/find')
    await p.locator('#au-email').fill(`cell${run}@check.test`)
    await p.locator('button[type=submit]').click()
    await see('찾기 = 번호 칸', p.locator('.ct-otp'))
    await typeCode(p, '123456')
    ok('숫자 6개 = 6칸에 하나씩', (await cellTexts(p)).join(',') === '1,2,3,4,5,6' && (await otp(p).inputValue()) === '123456', JSON.stringify(await cellTexts(p)))
    await tapCell(p, 2)
    ok('가운데(3번째) 칸을 누르면 그 칸이 활성', (await cellIs(p, 2)) === 2, await focusedCell(p))
    await p.keyboard.type('9')
    ok('가운데 칸 숫자 하나 바꾸기 = 123456 -> 129456', (await otp(p).inputValue()) === '129456' && (await cellTexts(p)).join('') === '129456', await otp(p).inputValue())
    await tapCell(p, 5)
    await p.keyboard.press('Backspace')
    ok('마지막 칸 누르고 지우기 = 12945', (await otp(p).inputValue()) === '12945' && (await cellTexts(p)).join(',') === '1,2,9,4,5,', JSON.stringify(await cellTexts(p)))
    for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace')
    await emptyBox('Backspace로 끝까지 지움 = 전부 빔', p)
    await typeCode(p, 'abc')
    ok('영문(abc)은 안 들어감', (await otp(p).inputValue()) === '')
    await typeCode(p, '한글')
    ok('한글(타자)은 안 들어감', (await otp(p).inputValue()) === '')
    await p.keyboard.insertText('한글')
    ok('한글(insertText)도 안 들어감', (await otp(p).inputValue()) === '')
    await typeCode(p, '1a2한3-4')
    ok('섞어 치면 숫자만 = 1234', (await otp(p).inputValue()) === '1234', await otp(p).inputValue())
    await tapCell(p, 5)
    ok('4자리만 있을 때 뒤쪽 빈 칸을 눌러도 이어 쓸 자리(5번째 칸)가 활성', (await cellIs(p, 4)) === 4, await focusedCell(p))
    await p.keyboard.type('78')
    ok('이어서 입력 = 123478(7자 넘으면 6자리에서 멈춤)', (await otp(p).inputValue()) === '123478', await otp(p).inputValue())
    await p.waitForTimeout(150)   // 6칸이 차면 마지막 칸이 선택됨 — 반영된 뒤에 친다
    await p.keyboard.type('9')
    ok('6칸이 찬 뒤 더 치면 마지막 칸만 바뀌고 6자리 유지(123479)', (await otp(p).inputValue()) === '123479', await otp(p).inputValue())
    await clearCode(p)
    await pasteCode(p, '482913')
    ok('붙여넣기 = 칸마다 채워짐', (await cellTexts(p)).join(',') === '4,8,2,9,1,3', JSON.stringify(await cellTexts(p)))
    await clearCode(p)
    await pasteCode(p, '48 29-13 abc')
    ok('공백·기호 섞인 붙여넣기 = 숫자만 462913 식으로 채움(482913)', (await otp(p).inputValue()) === '482913', await otp(p).inputValue())
    await clearCode(p)
    await typeCode(p, '123')
    await pasteCode(p, '456789')
    ok('앞 3자리가 있을 때 붙여넣기 = 6자리까지만', (await otp(p).inputValue()).length === 6, await otp(p).inputValue())
    await shot(p, 'pin-06-cells')
    await ctx.close()
})

// ====== 4. 설정 창 계정 탭: 인증번호 받기 -> 번호 줄 -> 취소 -> 다시 -> 틀림 -> 맞음 ======
await scene('4. 계정 탭', async () => {
    const id = `acc${run}`, mail = `${id}@check.test`, mail2 = `${id}-new@check.test`
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: PERM })
    const page = await ctx.newPage()
    track(page, errors)
    await apiVerified(ctx, id, mail)
    await page.goto(`${BASE}/`)
    await page.locator('button[aria-label^="계정 메뉴"]').waitFor()
    await openAccountTab(page)
    const D = dialog(page)
    ok('계정 탭 = 가입 이메일 · 인증됨', (await D.locator('.name', { hasText: mail }).count()) === 1 && await D.getByText('인증됨', { exact: true }).isVisible())
    ok('계정 탭 = 인증번호 받기 버튼 처음엔 꺼짐 · 번호 줄 없음', await D.getByRole('button', { name: '인증번호 받기' }).isDisabled() && (await D.locator('.ct-otp').count()) === 0)
    await D.locator('[aria-label="새 이메일"]').fill(mail2)
    await D.getByText('쓸 수 있는 이메일입니다').waitFor()

    const m1 = mark()
    await D.getByRole('button', { name: '인증번호 받기' }).click()
    await see('인증번호 받기 = 아래에 번호 줄', D.locator('.ct-otp'))
    const mail1 = await waitMail(mail2, m1, VERIFY)
    const code1 = codeOf(mail1)
    ok('번호 메일 = 새 주소로 1통 · 첫 줄 설정의 계정 화면 · 옛 주소로는 없음', !!code1 && /설정의 계정 화면/.test(mail1.body.split('\n')[0]) && mailsTo(mail, m1).length === 0, mail1?.body)
    ok('번호 줄 = 보낸 주소 안내 · 입력칸 포커스 · 칸 32px대 작은 칸', (await D.locator('.hint.mail').textContent()).includes(`${mail2}(으)로 보냈습니다`) && await otpFocused(page) && (await cells(D).first().boundingBox()).height < 40, await D.locator('.hint.mail').textContent())
    ok('번호 줄 = 오른쪽 취소 버튼 · 확인 버튼은 없음', await D.getByRole('button', { name: '취소' }).isVisible() && (await D.getByRole('button', { name: '확인', exact: true }).count()) === 0)
    ok('번호 줄이 열린 동안 인증번호 받기는 꺼짐(번호를 입력해야 바뀝니다)', await D.getByRole('button', { name: '인증번호 받기' }).isDisabled() && (await D.getByText('번호를 입력해야 바뀝니다').count()) === 1)
    ok('번호 줄이 열려도 계정 주소는 옛 주소 그대로', (await D.locator('.name', { hasText: mail }).count()) === 1)
    ok('번호 줄이 열려도 계정 탭 본문이 가로로 스크롤되지 않음', await noHScroll(D), await hScrollInfo(D))
    await shot(page, 'pin-07-account-code')

    await D.getByRole('button', { name: '취소' }).click()
    await gone('취소 = 번호 줄 닫힘', D.locator('.ct-otp'))
    const rc = await ctx.request.post(`${BASE}/api/users/email/verify`, { data: { code: code1 } })
    const rj = await rc.json()
    ok('취소 뒤 그 번호 = API로도 무효(400 lock code)', rc.status() === 400 && rj.lock === 'code', JSON.stringify(rj))
    ok('취소 뒤 입력한 새 이메일은 칸에 남고 인증번호 받기가 다시 켜짐', (await D.locator('[aria-label="새 이메일"]').inputValue()) === mail2 && await D.getByRole('button', { name: '인증번호 받기' }).isEnabled())

    const m2 = mark()
    await D.getByRole('button', { name: '인증번호 받기' }).click()
    await see('다시 받기 = 번호 줄', D.locator('.ct-otp'))
    const code2 = codeOf(await waitMail(mail2, m2, VERIFY))
    ok('다시 받기 = 새 번호', !!code2 && code2 !== code1)

    await typeCode(page, wrongOf(code2), D)
    await see('틀림 = 4번 남음', D.locator('.hint.err', { hasText: '인증번호가 맞지 않습니다 · 4번 남음' }))
    await emptyBox('틀림 = 칸 비움 · 번호 줄은 그대로', page, D)
    ok('틀림 뒤에도 번호 줄 유지 · 입력칸 포커스 · 6칸 오류 모양', (await D.locator('.ct-otp').count()) === 1 && await otpFocused(page) && (await errCells(D)) === 6)

    await typeCode(page, code2, D)
    await see('맞는 번호 = 이메일을 바꿨습니다', D.locator('.hint.ok', { hasText: '이메일을 바꿨습니다' }))
    ok('맞는 번호 = 새 주소 표시 · 인증됨 · 번호 줄 닫힘', (await D.locator('.name', { hasText: mail2 }).count()) === 1 && (await D.locator('.ct-otp').count()) === 0 && await D.getByText('인증됨', { exact: true }).isVisible())
    ok('맞는 번호 = 입력칸 비움 · 인증번호 받기 꺼짐', (await D.locator('[aria-label="새 이메일"]').inputValue()) === '' && await D.getByRole('button', { name: '인증번호 받기' }).isDisabled())
    await shot(page, 'pin-08-account-done')
    await ctx.close()
})

// ====== 5. 찾기: 아이디 찾기 -> 재설정 번호 + 새 비밀번호 -> 성공 -> 로그인 ======
await scene('5. 찾기·재설정', async () => {
    const id = `fnd${run}`, mail = `${id}@check.test`, ghost = `nobody${run}@check.test`
    const ctxOld = await browser.newContext()   // 재설정 전 로그인해 둔 다른 기기
    await apiVerified(ctxOld, id, mail)
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: PERM })
    const anon = await ctx.newPage()
    track(anon, errors)
    await open(anon, '/login')
    await anon.getByRole('button', { name: '아이디·비밀번호 찾기' }).click()
    await anon.waitForURL(u => new URL(u).pathname === '/find')
    await anon.locator('#au-email').fill(mail)

    const m3 = mark()
    await anon.getByRole('button', { name: '아이디 찾기' }).click()
    await status(anon, '등록된 이메일이면 메일을 보냈습니다').waitFor()
    const mailId = await waitMail(mail, m3, FINDID)
    ok('아이디 찾기 메일 = 로그인 아이디가 한 줄에', !!mailId && mailId.body.split('\n').includes(id), mailId?.body)
    ok('아이디 찾기 뒤에도 같은 화면(번호 칸 없음)', (await anon.locator('.ct-otp').count()) === 0)
    await shot(anon, 'pin-09-find-message')
    await anon.locator('#au-email').fill('nope')
    await anon.getByRole('button', { name: '아이디 찾기' }).click()
    await see('형식 오류 = 오류 안내', status(anon, '이메일 형식이 아닙니다'))

    // 없는 주소 = 같은 화면
    await anon.locator('#au-email').fill(ghost)
    const m5 = mark()
    await anon.locator('button[type=submit]').click()
    await see('없는 주소도 번호 화면으로', anon.locator('.ct-otp'))
    const ghostScreen = normalize(await anon.locator('.AuthTile').innerText(), ghost)
    await nap(800)
    ok('없는 주소 = 메일 안 감', mailsTo(ghost, m5).length === 0)
    await typeCode(anon, '123456')
    await anon.locator('#au-pw').fill(pw2)
    await anon.locator('#au-pw2').fill(pw2)
    await anon.locator('button[type=submit]').click()
    await see('없는 주소 + 임의 번호 = 맞지 않거나 만료 문구', status(anon, '인증번호가 맞지 않거나 만료되었습니다'))
    const ghostMsg = await anon.locator('[role=alert]').first().textContent()

    // 있는 주소
    await open(anon, '/find')
    await anon.locator('#au-email').fill(mail)
    const m4 = mark()
    await anon.locator('button[type=submit]').click()
    await see('재설정 번호 받기 = 번호 + 새 비밀번호 화면', anon.locator('.ct-otp'))
    const mailReset = await waitMail(mail, m4, RESET)
    const code = codeOf(mailReset)
    ok('재설정 메일 = 번호 한 줄 6자리', !!code, mailReset?.body)
    ok('번호 화면 = 제목 비밀번호 재설정 · 안내에 주소 · 첫 칸 포커스', (await anon.locator('.AuthTile h1').textContent()) === '비밀번호 재설정' && (await anon.locator('.mb-msg b').textContent()) === mail && await otpFocused(anon))
    ok('번호 화면 = [새 번호 (NN초)] 꺼짐 · 자동 제출 없음([바꾸기] 버튼)', /^새 번호 \(\d+초\)$/.test((await anon.locator('.mb-end .mb-btn').first().textContent()).trim()) && await anon.locator('.mb-end .mb-btn').first().isDisabled() && await anon.getByRole('button', { name: '바꾸기' }).isVisible())
    const realScreen = normalize(await anon.locator('.AuthTile').innerText(), mail)
    ok('없는 주소와 있는 주소의 번호 화면이 같음(주소만 다름)', realScreen === ghostScreen, `${ghostScreen} <> ${realScreen}`)
    await shot(anon, 'pin-10-find-code')

    ok('재설정 전 다른 기기 세션 200', (await ctxOld.request.get(`${BASE}/api/users/session`)).status() === 200)
    const before = attemptsOf(id)
    await typeCode(anon, code)
    ok('번호 6칸이 차도 자동 제출 안 됨(찾기는 버튼으로만)', new URL(anon.url()).pathname === '/find' && (await anon.getByRole('button', { name: '바꾸기' }).isVisible()) && attemptsOf(id) === before)
    await anon.locator('#au-pw').fill(pw2)
    await anon.locator('#au-pw2').fill(pw2 + '!')
    await anon.getByText('비밀번호가 서로 다릅니다').waitFor()
    await anon.getByRole('button', { name: '바꾸기' }).click()
    await see('확인이 다르면 막음', status(anon, '비밀번호 확인이 다릅니다'))
    ok('확인 불일치 = 서버에 안 보냄(시도 행 그대로) · 번호 칸 그대로', attemptsOf(id) === before && (await otp(anon).inputValue()) === code)

    await clearCode(anon)
    await typeCode(anon, wrongOf(code))
    await anon.locator('#au-pw2').fill(pw2)
    await anon.getByRole('button', { name: '바꾸기' }).click()
    await see('틀림 = 맞지 않거나 만료 문구', status(anon, '인증번호가 맞지 않거나 만료되었습니다'))
    const realMsg = await anon.locator('[role=alert]').first().textContent()
    ok('틀림 문구에 남은 횟수 없음 · 없는 주소와 같은 문구', !realMsg.includes('남음') && realMsg === ghostMsg, `${realMsg} / ${ghostMsg}`)
    await emptyBox('틀림 = 번호 칸 비움', anon)
    ok('틀림 = 6칸 오류 모양 · 새 비밀번호는 그대로 · 입력칸 포커스', (await errCells(anon)) === 6 && (await anon.locator('#au-pw').inputValue()) === pw2 && await otpFocused(anon))
    await shot(anon, 'pin-11-find-wrong')

    await typeCode(anon, code)
    await anon.getByRole('button', { name: '바꾸기' }).click()
    await see('재설정 = 비밀번호를 바꿨습니다', status(anon, '비밀번호를 바꿨습니다. 로그인한 모든 기기에서 로그아웃했습니다'))
    await shot(anon, 'pin-12-find-done')
    ok('재설정 뒤 다른 기기 세션 = 401(모든 기기 로그아웃)', (await ctxOld.request.get(`${BASE}/api/users/session`)).status() === 401)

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
    await ctx.close()
    await ctxOld.close()
})

// ====== 6. 옛 링크 ======
await scene('6. 옛 링크', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const p = await ctx.newPage()
    track(p, errors)
    await p.goto(`${BASE}/verify?token=x`)
    await p.waitForURL(u => new URL(u).pathname === '/login')
    ok('/verify?token=x = /login(query 없음)', new URL(p.url()).pathname === '/login' && new URL(p.url()).search === '', p.url())
    await p.locator('.AuthTile').waitFor()
    ok('/verify 이동 뒤 로그인 화면이 그려짐', await p.locator('#au-id').isVisible())
    await p.goto(`${BASE}/reset?token=x`)
    await p.waitForURL(u => new URL(u).pathname === '/find')
    ok('/reset?token=x = /find(query 없음)', new URL(p.url()).pathname === '/find' && new URL(p.url()).search === '', p.url())
    await p.locator('.AuthTile').waitFor()
    ok('/reset 이동 뒤 찾기 화면이 그려짐', await p.locator('#au-email').isVisible())
    await ctx.close()
})

// ====== 7. 하루 20번 ======
await scene('7. 하루 20번', async () => {
    const id = `day${run}`, mail = `${id}@check.test`
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    track(page, errors)
    const code = await apiPending(ctx, id, mail)
    sql(`INSERT INTO email_attempts (user_id, created_at) SELECT id, NOW() FROM users, generate_series(1, 19) WHERE identification = '${id}'`)
    await login(page, id, pw)
    await see('428 번호 타일', page.locator('.ct-otp'))
    await typeCode(page, wrongOf(code))
    await see('20번째 틀림 = 오늘은 더 시도할 수 없습니다', status(page, '오늘은 더 시도할 수 없습니다. 내일 다시 시도하세요'))
    ok('하루 20번 = 칸 꺼짐 · 확인 꺼짐', await otp(page).isDisabled() && await page.getByRole('button', { name: '확인', exact: true }).isDisabled())
    ok('하루 20번 = [새 번호 받기] 꺼짐(남은 초 표시도 아님)', (await page.getByRole('button', { name: '새 번호 받기' }).isDisabled()), await page.locator('.mb-end .mb-btn').first().textContent())
    ok('하루 20번 = 시도 행 20개', attemptsOf(id) === 20, attemptsOf(id))
    await shot(page, 'pin-13-day-locked')
    await ctx.close()
})

// ====== 8. 폰 360·390px (라이트·다크) ======
const phone = async (w, scheme) => {
    const label = `폰 ${w}px ${scheme === 'dark' ? '다크' : '라이트'}`
    const tag = `${w}${scheme[0]}`
    const id = `ph${tag}${run}`, mail = `very.long.address.${tag}.${run}.${'x'.repeat(30)}@subdomain.verylongexample.check.test`
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, hasTouch: true, colorScheme: scheme, permissions: PERM })
    const p = await ctx.newPage()
    track(p, errors)
    const m0 = mark()
    await signupDone(p, id, mail, pw, `긴${tag}${run % 100000}`)
    await see(`${label} 가입 번호 칸`, p.locator('.ct-otp'))
    ok(`${label} 테마 = ${scheme}`, (await p.locator('.v-application, body, #app').first().evaluate(() => document.documentElement.className + ' ' + document.body.className + ' ' + (document.querySelector('.v-application')?.className ?? ''))).includes(`v-theme--${scheme}`))
    await fits(p, `${label} 가입 번호 칸(긴 이메일)`)
    await p.evaluate(() => document.activeElement?.blur())
    await tapCell(p, 3, p, 'touch')
    ok(`${label} 터치로 칸을 탭 = 입력칸 포커스`, await otpFocused(p))
    const code = codeOf(await waitMail(mail, m0, VERIFY))
    await typeCode(p, wrongOf(code))
    await see(`${label} 틀림 문구`, status(p, '인증번호가 맞지 않습니다 · 4번 남음'))
    await fits(p, `${label} 가입 번호 틀림 문구`)
    await shot(p, `pin-14-phone-${tag}-signup`)

    await login(p, id, pw)
    await see(`${label} 로그인 번호 칸(428)`, p.locator('.ct-otp'))
    await fits(p, `${label} 로그인 번호 칸(긴 이메일)`)
    await p.getByRole('button', { name: '새 번호 받기' }).click()
    await see(`${label} 새 번호 안내`, status(p, '새 번호를 보냈습니다'))
    await fits(p, `${label} 로그인 번호 칸 + 새 번호 안내`)
    await p.evaluate(() => document.activeElement?.blur())
    await tapCell(p, 0, p, 'touch')
    ok(`${label} 로그인 번호 칸 터치 탭 = 입력칸 포커스`, await otpFocused(p))
    await shot(p, `pin-15-phone-${tag}-login`)

    await open(p, '/find')
    await p.locator('#au-email').fill(mail)
    await p.locator('button[type=submit]').click()
    await see(`${label} 찾기 번호 칸`, p.locator('.ct-otp'))
    await fits(p, `${label} 찾기 번호 칸(긴 이메일)`)
    await p.evaluate(() => document.activeElement?.blur())
    await tapCell(p, 5, p, 'touch')
    ok(`${label} 찾기 번호 칸 터치 탭 = 입력칸 포커스`, await otpFocused(p))
    await typeCode(p, '123456')
    await p.locator('#au-pw').fill('x'.repeat(30))
    await p.locator('#au-pw2').fill('y'.repeat(30))
    await p.locator('button[type=submit]').click()
    await see(`${label} 찾기 오류 문구`, status(p, '비밀번호 확인이 다릅니다'))
    await fits(p, `${label} 찾기 번호 + 오류 문구`)
    await shot(p, `pin-16-phone-${tag}-find`)

    // 계정 탭 — 인증된 계정으로
    const id2 = `pa${tag}${run}`, mail2 = `acc.${tag}.${run}@check.test`, longNew = `very.long.new.address.${tag}.${run}.${'z'.repeat(30)}@subdomain.verylongexample.check.test`
    await apiVerified(ctx, id2, mail2)
    await p.goto(`${BASE}/`)
    await openAccountTab(p)
    const D = dialog(p)
    await D.locator('[aria-label="새 이메일"]').fill(longNew)
    await D.getByText('쓸 수 있는 이메일입니다').waitFor()
    await D.getByRole('button', { name: '인증번호 받기' }).click()
    await see(`${label} 계정 탭 번호 줄`, D.locator('.ct-otp'))
    ok(`${label} 계정 탭 가로 넘침 없음`, await overflowX(p))
    await inTile(p, `${label} 계정 탭(긴 이메일)`, '.v-dialog.v-overlay--active .v-overlay__content')
    ok(`${label} 계정 탭 본문이 가로로 스크롤되지 않음(scrollWidth ≤ clientWidth)`, await noHScroll(D), await hScrollInfo(D))
    await p.evaluate(() => document.activeElement?.blur())
    await tapCell(p, 2, D, 'touch')
    ok(`${label} 계정 탭 번호 칸 터치 탭 = 입력칸 포커스`, await otpFocused(p))
    await typeCode(p, wrongOf('000000'), D)
    await see(`${label} 계정 탭 틀림 문구`, D.locator('.hint.err', { hasText: '인증번호가 맞지 않습니다' }))
    await inTile(p, `${label} 계정 탭 틀림 문구`, '.v-dialog.v-overlay--active .v-overlay__content')
    await shot(p, `pin-17-phone-${tag}-account`)
    await ctx.close()
}
for (const [w, scheme] of [[360, 'light'], [360, 'dark'], [390, 'light'], [390, 'dark']]) await scene(`8. 폰 ${w}px ${scheme}`, () => phone(w, scheme))

ok('콘솔·페이지 오류 없음', errors.length === 0, errors.join(' | '))
await browser.close()
console.log(fails ? `email-ui: ${fails}개 실패 (통과 ${passes})` : `email-ui: 전부 통과 (${passes})`)
process.exit(fails ? 1 : 0)
