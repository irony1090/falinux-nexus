// F3-6 시험: 터미널 카드(F3(터미널 카드))를 실제 supervisor + 시험용 worker(장비 f3-chk)에 붙여 headless Chrome으로 확인한다.
// 임시 DB(nexus_f3term_tmp) + supervisor(5051) + worker + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f3-env.mjs). 개발 서버·개발 DB·개발 worker는 안 건드림.
// 실행: node scripts/check/f3-term.mjs     환경변수: ONLY=open,io,restore,reconnect,owner,scale,wheel,drag,resize,close,keys,copy,seat,font(골라 실행) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 기준 = 약속 문서(vault REF-react-rework-f3·s2). 값(크기·글자)은 프론트 상수를 읽지 않고 이 파일에 직접 적었다. 문서에 없는 동작은 "(약속 밖)" 표시
// 터미널 화면 값은 개발 빌드의 window.__term(handleOf(uid).term, store.get())으로 읽는다
import { chromium } from 'playwright-core'
import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, altKey, sleep } from './lib.mjs'
import { PW, WEB_URL, mkNode, startEnv } from './f3-env.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()

// ---- 약속 문서의 값 ----
const PRIMARY = 'rgb(24, 103, 192)' // 고른 카드 테두리 #1867C0
const PROMPT = /f3\$/ // 시험용 셸의 프롬프트(f3-env.mjs가 HOME의 .bashrc에 적음)
const SHELL_TITLE = '셸'
const SHELL_TOKEN = '{WORKER_SHELL}'
const FIT_WAIT = 150 // 카드 크기 바뀐 뒤 fit까지(약속 새-5)

// ---- 결과 ----
const results = []
const notes = []
let GROUP = '?'
const FOCUS = { page: null }
const shots = []
let shotN = 0
function check(name, ok, note = '', extra = false) {
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${extra ? '  (약속 밖)' : ''}${!ok && note ? '  -- ' + String(note).slice(0, 300) : ''}`)
  if (!ok && FOCUS.page && !FOCUS.page.isClosed()) shots.push(FOCUS.page.screenshot({ path: `${OUT}/f3-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
function skip(name, why) {
  results.push({ group: GROUP, name, status: 'SKIP', note: why })
  console.log(`SKIP  [${GROUP}] ${name}  -- ${why}`)
}
function info(text) {
  notes.push({ group: GROUP, text })
  console.log(`NOTE  [${GROUP}] ${text}`)
}

// ---- 도우미 ----
async function waitFor(fn, ms = 4000, step = 100) {
  const end = Date.now() + ms
  for (;;) {
    let v
    try {
      v = await fn()
    } catch {
      v = false
    }
    if (v) return v
    if (Date.now() > end) return false
    await sleep(step)
  }
}
const near = (a, b, tol = 1.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol
const S = (id) => `[data-board-item="${id}"]`
const T = (uid) => `[data-term-uid="${uid}"]`
const fmt = (o) => JSON.stringify(o)
const has = async (page, sel) => (await page.locator(sel).count()) > 0
const enc = encodeURIComponent

const camOf = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    if (!w) return null
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
async function settleCam(page, ms = 4000) {
  let last = null, same = 0
  const end = Date.now() + ms
  while (Date.now() < end) {
    const k = await camOf(page)
    if (k && last && near(k.s, last.s, 0.0005) && near(k.tx, last.tx, 0.3) && near(k.ty, last.ty, 0.3)) {
      if (++same >= 4) return k
    } else same = 0
    last = k
    await sleep(100)
  }
  return last
}
const box = (page, sel) => page.locator(sel).first().boundingBox()
const selectedIds = (page) =>
  page.evaluate((primary) => {
    const out = []
    for (const it of document.querySelectorAll('[data-board-item]')) {
      const hit = [...it.children].some((c) => {
        const cs = getComputedStyle(c)
        return cs.pointerEvents === 'none' && cs.borderTopStyle === 'solid' && cs.borderTopColor === primary && parseFloat(cs.borderTopWidth) > 0
      })
      if (hit) out.push(it.getAttribute('data-board-item'))
    }
    return out
  }, PRIMARY)

// 마우스: 걸음마다 쉼(빠르게 끌면 전체 화면 프로그램이 선택으로 안 봄)
async function dragMouse(page, from, to, { steps = 12, hold = 160, pause = 0, during } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)
    if (pause) await sleep(pause)
  }
  await sleep(hold)
  if (during) await during()
  await page.mouse.up()
}

// ---- 터미널 화면 읽기(window.__term) ----
const termLines = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active, out = []
    for (let i = 0; i < b.length; i++) out.push(b.getLine(i)?.translateToString(true) ?? '')
    return out
  }, uid)
const termState = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active
    return { cols: t.cols, rows: t.rows, viewportY: b.viewportY, baseY: b.baseY, len: b.length, hasSel: t.hasSelection(), sel: t.getSelection(), mouse: t.modes.mouseTrackingMode }
  }, uid)
const procOf = (page, uid) => page.evaluate((u) => window.__term?.store.get().procs[u] ?? null, uid)
const ownerOf = (page, uid) => page.evaluate((u) => !!window.__term?.store.get().owners[u], uid)
// re와 맞는 줄(마지막 것)을 기다려 돌려줌
const waitLine = (page, uid, re, ms = 8000) =>
  waitFor(async () => {
    const ls = await termLines(page, uid)
    return ls ? [...ls].reverse().find((l) => re.test(l)) : false
  }, ms)
const countLines = async (page, uid, re) => ((await termLines(page, uid)) ?? []).filter((l) => re.test(l)).length
// 글자가 나온 횟수(같은 입력줄에 계속 찍히는 경우 줄 수로는 안 늘어남)
const occ = async (page, uid, needle) => (((await termLines(page, uid)) ?? []).join('\n').split(needle).length - 1)
const lastIndex = async (page, uid, re) => {
  const ls = (await termLines(page, uid)) ?? []
  for (let i = ls.length - 1; i >= 0; i--) if (re.test(ls[i])) return i
  return -1
}
const pillOf = async (page, cardId) => ((await page.locator(`${S(cardId)} [data-term-pill]`).first().innerText().catch(() => '')) || '').trim()
const waitPill = (page, cardId, re, ms = 8000) => waitFor(async () => re.test(await pillOf(page, cardId)), ms)
const cardHead = (page, cardId) => page.locator(`${S(cardId)} [data-card-head]`).first()

// 터미널 안을 눌러 포커스(+ 카드를 고름). 빈 자리(아래쪽)를 누른다
async function clickTerm(page, uid, fx = 0.5, fy = 0.85) {
  // 주인이 아닌 탭은 칸 수가 작아 상자 아래에 빈 자리가 생길 수 있어 xterm 화면 안쪽을 누른다
  const b = (await box(page, `${T(uid)} .xterm-screen`)) ?? (await box(page, T(uid)))
  await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy)
  await sleep(120)
}
async function typeLine(page, text) {
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}
async function runLine(page, uid, text) {
  await clickTerm(page, uid)
  await typeLine(page, text)
}
// 글자 칸 기하(화면 좌표). 배율이 있어도 .xterm-screen의 화면 크기 / 칸 수
const geomOf = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term.handleOf(u).term
    const r = [...document.querySelectorAll(`[data-term-uid="${u}"] .xterm-screen`)].find((e) => e.getBoundingClientRect().width > 0)?.getBoundingClientRect()
    return r ? { cols: t.cols, rows: t.rows, left: r.left, top: r.top, cw: r.width / t.cols, ch: r.height / t.rows, vy: t.buffer.active.viewportY } : null
  }, uid)
// 버퍼 줄 row의 c0 ~ c1(미포함) 칸을 끌어 선택
async function dragSelect(page, uid, bufRow, c0, c1, { pause = 45 } = {}) {
  const g = await geomOf(page, uid)
  const y = g.top + (bufRow - g.vy + 0.5) * g.ch
  const x0 = g.left + (c0 + 0.2) * g.cw, x1 = g.left + (c1 - 0.1) * g.cw
  await dragMouse(page, { x: x0, y }, { x: x1, y }, { steps: 8, hold: 80, pause })
  return { y, x0, x1, g }
}
const cellPoint = (g, bufRow, col) => ({ x: g.left + (col + 0.5) * g.cw, y: g.top + (bufRow - g.vy + 0.5) * g.ch })

const clip = (page) => page.evaluate(() => navigator.clipboard.readText())
const setClip = (page, text) => page.evaluate((t) => navigator.clipboard.writeText(t), text)
// 오른쪽 클릭 때 브라우저 "복사"가 쓰는 값 = 그 순간 포커스된 입력창의 value(init script가 contextmenu 직후에 모음)
const ctxVals = (page) => page.evaluate(() => window.__ctxVals ?? [])
async function rightClick(page, x, y) {
  const n = (await ctxVals(page)).length
  await page.mouse.click(x, y, { button: 'right' })
  await waitFor(async () => (await ctxVals(page)).length > n, 1500, 50)
  const v = await ctxVals(page)
  return v.length > n ? v[v.length - 1] : null
}

// ---- 브라우저 ----
let browser, env, fx
const STATE = {} // 로그인한 쿠키(계정별)
const CTXS = []
const ERR = []
const FIVE = []
const probeContext = () => {
  window.__ctxVals = []
  document.addEventListener('contextmenu', () => {
    const a = document.activeElement
    const ok = a && a.classList && a.classList.contains('xterm-helper-textarea')
    window.__ctxVals.push({ value: ok ? a.value : null, uid: ok ? a.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? null : null })
  })
}
async function newCtx(state = STATE.a, viewport = { width: 1280, height: 800 }) {
  const ctx = await browser.newContext({ viewport, storageState: state })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(WEB_URL).origin })
  await ctx.addInitScript(probeContext)
  CTXS.push(ctx)
  return ctx
}
async function newPage(ctx, who) {
  const page = await ctx.newPage()
  page.on('console', (m) => {
    if (m.type() === 'error') ERR.push({ who, group: GROUP, text: m.text(), url: m.location().url })
  })
  page.on('pageerror', (e) => ERR.push({ who, group: GROUP, text: 'pageerror: ' + e.message, url: '' }))
  page.on('response', (r) => {
    if (r.status() >= 500 && r.url().includes('/api/')) FIVE.push(`${who} ${r.request().method()} ${r.url().replace(WEB_URL, '')} ${r.status()}`)
  })
  FOCUS.page = page
  return page
}
async function loginUI(page, name) {
  await page.goto(WEB_URL + '/login')
  await page.waitForSelector('input[name=identification]')
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await sleep(400)
}
async function gotoBoard(page, hash, cam = '0,0,1', minItems = 1) {
  FOCUS.page = page
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(async () => (await page.locator('[data-board-item]').count()) >= minItems, 8000)
  await sleep(400)
  await waitFor(() => tabIdOf(page), 5000)
  return settleCam(page)
}
const tabIdOf = (page) => page.evaluate(() => sessionStorage.getItem('nexus.tabId') || '')

// ---- API(주인 A 기준) ----
const newBoard = async (api, name) => (await api.must('POST', '/boards', { name })).hash
const readBoard = (api, hash) => api.must('GET', `/boards/${hash}`)
const getCard = (api, id) => api.call('GET', `/cards/${id}`)
async function parkRoot(api, hash, x = 5000, y = 5000) {
  const root = (await readBoard(api, hash)).cards.find((c) => c.kind === 'root')
  await api.must('PATCH', `/cards/${root.id}`, { x, y })
}
// 새 탁자 + 모아 보기 카드를 멀리 치움 + 로그인된 새 창에서 열기
async function scene(name, { cam = '0,0,1', state = STATE.a, viewport, who = 'f3chk-a', api = fx.A, minItems = 0 } = {}) {
  const hash = await newBoard(api, name)
  await parkRoot(api, hash)
  const ctx = await newCtx(state, viewport)
  const page = await newPage(ctx, `${GROUP}-${who}`)
  await gotoBoard(page, hash, cam, minItems)
  return { hash, ctx, page }
}
// 탭 id가 붙은 요청: 페이지 안에서 fetch(X-Tab-Id = sessionStorage nexus.tabId)
const inPage = (page, method, path, body) =>
  page.evaluate(
    async ([method, path, body]) => {
      const r = await fetch('/api' + path, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await r.text()
      let parsed = text
      try {
        parsed = text ? JSON.parse(text) : null
      } catch {}
      return { status: r.status, body: parsed }
    },
    [method, path, body],
  )
// 실행은 탁자를 안 보는 별도 "실행 탭"(fx.runner)이 한다: 앱에 실행 입구(F4)가 아직 없고(개발용 open-term.py도 다른 클라이언트에서 실행),
// 요청을 보낸 탭에는 서버가 신호를 안 보내므로(응답으로 받는 것이 약속) 보는 탭은 모두 신호로 카드를 받는다
async function runShell(hash, at = { x: 48, y: 48 }) {
  const i = fx.inst.lastIndexOf('#')
  const r = await inPage(fx.runner, 'POST', `/workers/${enc(fx.inst.slice(0, i))}/${enc(fx.inst.slice(i + 1))}/exec`, { folderId: env.devFolder, cmd: SHELL_TOKEN, cwd: env.cwd, place: { hash, at } })
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status} ${fmt(r.body)?.slice(0, 200)}`)
  return { uid: r.body.process.uid, cardId: r.body.card.id, card: r.body.card, proc: r.body.process }
}
async function runScript(hash, name, at = { x: 48, y: 48 }) {
  const r = await inPage(fx.runner, 'POST', '/processes/exec', { nodeId: env.scripts[name], authKey: fx.inst, place: { hash, at } })
  if (r.status !== 200) throw new Error(`스크립트(${name}) 실행 실패 ${r.status} ${fmt(r.body)?.slice(0, 200)}`)
  return { uid: r.body.process.uid, cardId: r.body.card.id, card: r.body.card, proc: r.body.process }
}
// 카드가 뜨고 xterm이 붙고 셸 프롬프트가 보일 때까지
async function waitShell(page, run, ms = 15000) {
  const ok = await waitFor(async () => (await has(page, `${S(run.cardId)} ${T(run.uid)} .xterm`)) && !!(await waitLine(page, run.uid, PROMPT, 100)), ms, 150)
  await sleep(200)
  return ok
}
// 이 탭을 크기 주인으로(실행 탭이 주인이라 보는 탭은 처음엔 주인이 아님). 머리 띠 "크기 가져오기" 버튼을 누른다
async function takeOwner(page, run) {
  if (await ownerOf(page, run.uid)) return true
  const btn = page.locator(`${S(run.cardId)} [data-act="take-size"]`)
  if (!(await waitFor(async () => (await btn.count()) > 0, 5000))) return false
  await btn.click()
  const ok = await waitFor(() => ownerOf(page, run.uid), 5000)
  await sleep(FIT_WAIT + 250) // 주인이 되면 이 탭 크기로 fit -> PTY 크기 반영
  return ok
}
// 새 탁자 + 셸 하나(카드는 (48,48), 720x450) + (owner면) 이 탭이 크기 주인
async function shellScene(name, opts = {}) {
  const sc = await scene(name, opts)
  const run = await runShell(sc.hash, opts.at)
  const ready = await waitShell(sc.page, run)
  const owned = opts.owner === false ? false : await takeOwner(sc.page, run)
  return { ...sc, run, ready, owned }
}

// =============== 묶음 ===============

// 1. 터미널 카드 열기
async function gOpen() {
  const { hash, ctx, page: p1 } = await scene('열기')
  const p2 = await newPage(ctx, 'open-2') // 같은 계정 둘째 탭
  await gotoBoard(p2, hash)
  const errBefore = ERR.length
  const run = await runShell(hash)
  const { uid, cardId } = run
  const card = `${S(cardId)} [data-card-kind="terminal"]`
  check('실행하면 실행한 탭의 탁자에 터미널 카드가 나타남(data-card-kind=terminal)', await waitFor(() => has(p1, card), 8000))
  check('다른 탭이 실행한 것도 새로고침 없이 신호로 나타남', await waitFor(() => has(p2, card), 8000))
  check('`.xterm`이 카드 안 터미널 상자(data-term-uid)에 붙음', await waitFor(() => has(p1, `${S(cardId)} ${T(uid)} .xterm`), 8000))
  check('프롬프트 글자가 xterm 버퍼에 있음', !!(await waitLine(p1, uid, PROMPT, 10000)), fmt((await termLines(p1, uid))?.filter(Boolean).slice(0, 4)))
  check('프롬프트 글자가 화면(DOM 줄)에도 보임', await waitFor(async () => PROMPT.test(await p1.locator(`${T(uid)} .xterm-rows`).first().innerText()), 5000))
  check('다른 탭도 `.xterm` + 프롬프트(스냅샷 복원)', (await waitFor(() => has(p2, `${S(cardId)} ${T(uid)} .xterm`), 8000)) && !!(await waitLine(p2, uid, PROMPT, 10000)))
  check('상태 칩 RUN', await waitPill(p1, cardId, /^RUN$/, 5000), await pillOf(p1, cardId))
  check('다른 탭의 상태 칩도 RUN', await waitPill(p2, cardId, /^RUN$/, 5000), await pillOf(p2, cardId))
  const head = await cardHead(p1, cardId).innerText()
  check('셸 카드의 제목 = `셸`', head.includes(SHELL_TITLE) && !head.includes(SHELL_TOKEN), head.replace(/\n/g, ' '))
  const head2 = await cardHead(p2, cardId).innerText()
  check('다른 탭의 셸 카드 제목도 `셸`(`{WORKER_SHELL}` 글자가 안 보임)', head2.includes(SHELL_TITLE) && !head2.includes(SHELL_TOKEN), head2.replace(/\n/g, ' '))
  info(`실행 탭이 실행했을 때 보는 탭의 크기 주인 = 탭1 ${await ownerOf(p1, uid)}, 탭2 ${await ownerOf(p2, uid)}(둘 다 false면 주인은 실행 탭)`)
  await sleep(500)
  const errs = ERR.slice(errBefore).filter((e) => !isOkErr(e))
  check('콘솔 오류 없음(이 묶음)', errs.length === 0, errs.slice(0, 3).map((e) => `${e.who}: ${e.text.slice(0, 120)} ${e.url}`).join(' | '))
}

// 2. 입력·출력
async function gIo() {
  const { page, run, ready } = await shellScene('입출력')
  const { uid, cardId } = run
  check('(준비) 셸 프롬프트가 뜸', ready)
  await runLine(page, uid, 'echo f3-io-$((20+22))')
  check('글자 입력 -> 출력: `f3-io-42`가 출력 줄로 나옴', !!(await waitLine(page, uid, /^f3-io-42$/)), fmt((await termLines(page, uid))?.filter(Boolean).slice(-4)))
  await typeLine(page, "printf '\\355\\225\\234\\352\\270\\200\\n'") // 한글(UTF-8 바이트 = 로케일과 무관하게)
  check('한글 출력(UTF-8 바이트): 줄에 `한글`', !!(await waitLine(page, uid, /^한글$/)), fmt((await termLines(page, uid))?.filter(Boolean).slice(-3)))
  check('한글이 화면(DOM 줄)에도 보임', await waitFor(async () => (await page.locator(`${T(uid)} .xterm-rows`).first().innerText()).includes('한글'), 3000))
  await page.keyboard.type('echo ')
  await page.keyboard.insertText('가나다')
  await page.keyboard.press('Enter')
  check('한글 입력(insertText) -> 셸이 받아 출력', !!(await waitLine(page, uid, /^가나다$/)), fmt((await termLines(page, uid))?.filter(Boolean).slice(-3)))

  // cat -v 실행 중 PgUp·PgDn 버튼 = ESC [ 5 ~ · ESC [ 6 ~
  await typeLine(page, 'cat -v')
  await waitLine(page, uid, /cat -v/)
  const pgup = page.locator(`${S(cardId)} [data-act="pgup"]`), pgdn = page.locator(`${S(cardId)} [data-act="pgdn"]`)
  check('고른 카드 + 실행 중 = PgUp·PgDn 버튼이 보임', await waitFor(async () => (await pgup.count()) === 1 && (await pgdn.count()) === 1, 3000))
  await pgup.click()
  await pgdn.click()
  await page.keyboard.press('Enter')
  const text = ((await waitFor(async () => { const ls = (await termLines(page, uid)) ?? []; const j = ls.join('\n'); return j.includes('^[[5~') && j.includes('^[[6~') ? j : false }, 4000)) || ((await termLines(page, uid)) ?? []).join('\n'))
  check('PgUp 버튼 = `^[[5~`가 cat -v에 찍힘', text.includes('^[[5~'))
  check('PgDn 버튼 = `^[[6~`가 cat -v에 찍힘', text.includes('^[[6~'))
  await page.keyboard.press('Control+C')
  await waitLine(page, uid, /\^C/)
  await sleep(300)
  check('cat 종료(Ctrl+C) 뒤 PgUp·PgDn 버튼이 다시 보임(고른 카드 + 실행 중)', (await pgup.count()) === 1)

  // 붙여넣기(Ctrl+V)
  await setClip(page, 'echo pasted-$((3+4))')
  await clickTerm(page, uid)
  await page.keyboard.press('Control+V')
  const pasted = await waitLine(page, uid, /echo pasted-\$\(\(3\+4\)\)/, 3000)
  check('붙여넣기(Ctrl+V) = 클립보드 글자가 입력줄에 들어감', !!pasted, fmt((await termLines(page, uid))?.filter(Boolean).slice(-3)))
  await page.keyboard.press('Enter')
  check('붙여넣은 명령이 실행됨(`pasted-7`)', !!(await waitLine(page, uid, /^pasted-7$/, 4000)))
}

// 3. 새로고침 복원
async function gRestore() {
  const { hash, page, run, ready } = await shellScene('복원')
  let { uid, cardId } = run
  check('(준비) 셸 프롬프트가 뜸', ready)
  await runLine(page, uid, 'for i in 1 2 3 4 5; do echo MARK-$i; done')
  await waitLine(page, uid, /^MARK-5$/)
  const marks = async () => ((await termLines(page, uid)) ?? []).filter((l) => /^MARK-\d$/.test(l))
  check('(준비) 표식 줄 5개(MARK-1 ~ MARK-5)', fmt(await marks()) === fmt(['MARK-1', 'MARK-2', 'MARK-3', 'MARK-4', 'MARK-5']), fmt(await marks()))
  await page.reload()
  await page.waitForSelector('[data-board-host]')
  await waitFor(() => has(page, `${S(cardId)} ${T(uid)} .xterm`), 10000)
  const back = await waitFor(async () => (await marks()).length >= 5, 10000)
  await sleep(800) // 늦게 오는 출력이 있어도 두 번 그려지지 않는지 보려고 잠깐 더
  check('새로고침 뒤 표식이 그대로 있음', !!back, fmt(await marks()))
  check('표식이 두 번 그려지지 않음(5줄 그대로, 순서 유지)', fmt(await marks()) === fmt(['MARK-1', 'MARK-2', 'MARK-3', 'MARK-4', 'MARK-5']), fmt(await marks()))
  check('프롬프트도 한 번만(마지막 줄 근처)', (await countLines(page, uid, /^f3\$ for i in 1 2 3 4 5/)) === 1, `${await countLines(page, uid, /^f3\$ for i in 1 2 3 4 5/)}번`)
  await waitFor(() => tabIdOf(page), 5000)
  await runLine(page, uid, 'echo after-reload-$((1+1))')
  check('새로고침 뒤에도 입력 됨', !!(await waitLine(page, uid, /^after-reload-2$/, 5000)))
  check('새로고침 뒤 상태 칩 RUN', await waitPill(page, cardId, /^RUN$/, 4000))

  // 끝난 터미널: 끝나는 순간을 화면이 지켜봄(slow = 1.5초 뒤 종료) -> 새로고침
  const end = await runScript(hash, 'slow', { x: 800, y: 48 })
  await waitFor(() => has(page, `${S(end.cardId)} ${T(end.uid)} .xterm`), 8000)
  check('끝난 터미널: 실행 중 카드가 끝나면 칩 DONE', await waitPill(page, end.cardId, /^DONE$/, 12000), await pillOf(page, end.cardId))
  const n1 = await countLines(page, end.uid, /process exited/)
  check('끝난 터미널: `process exited` 줄이 한 번만(지켜보던 화면)', n1 === 1, `${n1}줄`)
  await page.reload()
  await page.waitForSelector('[data-board-host]')
  await waitFor(() => has(page, `${S(end.cardId)} ${T(end.uid)} .xterm`), 10000)
  await waitLine(page, end.uid, /process exited/, 6000)
  await sleep(600)
  const n2 = await countLines(page, end.uid, /process exited/)
  check('끝난 터미널: 새로고침 뒤에도 `process exited` 줄이 한 번만', n2 === 1, `${n2}줄`)
  check('끝난 터미널: 새로고침 뒤 칩 DONE', await waitPill(page, end.cardId, /^DONE$/, 4000), await pillOf(page, end.cardId))
}

// 4. 재연결(소켓이 끊긴 사이 나온 출력)
async function gReconnect() {
  const hash = await newBoard(fx.A, '재연결')
  await parkRoot(fx.A, hash)
  const ctx = await newCtx()
  const page = await newPage(ctx, 'rec')
  // 구독 소켓을 중계하며 끊을 수 있게 함(서버 연결은 그대로 실제 supervisor)
  const ctl = { block: false, live: [] }
  await page.routeWebSocket(/\/api\/subscribe/, (ws) => {
    if (ctl.block) return void ws.close({ code: 1012 })
    const server = ws.connectToServer()
    ctl.live.push({ ws, server })
  })
  const cut = async () => {
    for (const { ws, server } of ctl.live.splice(0)) {
      await ws.close({ code: 1012 }).catch(() => {})
      await server.close().catch(() => {})
    }
  }
  await gotoBoard(page, hash, '0,0,1', 0)
  const run = await runShell(hash)
  const { uid, cardId } = run
  check('(준비) 셸 프롬프트가 뜸', await waitShell(page, run))
  await runLine(page, uid, 'sleep 3; echo RECON-MARK-$((40+2))')
  await waitLine(page, uid, /sleep 3; echo RECON/)
  // 오프라인 + 소켓 끊기(오프라인 에뮬레이션만으로는 열린 소켓이 안 끊길 수 있어 같이 씀)
  ctl.block = true
  await ctx.setOffline(true)
  await cut()
  const offAt = Date.now()
  await sleep(4500)
  const during = await countLines(page, uid, /^RECON-MARK-42$/)
  check('(통제) 끊긴 동안에는 화면에 표식이 안 나옴', during === 0, `${during}줄`)
  ctl.block = false
  await ctx.setOffline(false)
  const back = await waitFor(async () => (await countLines(page, uid, /^RECON-MARK-42$/)) >= 1, 30000, 250)
  await sleep(1200)
  const n = await countLines(page, uid, /^RECON-MARK-42$/)
  check('다시 붙은 뒤 끊긴 사이의 출력(MARK)이 보임', !!back, `${n}줄`)
  check('MARK가 한 번만 보임(두 번 그려지지 않음)', n === 1, `${n}줄`)
  info(`끊은 뒤 MARK 복원까지 ${Math.round((Date.now() - offAt) / 100) / 10}초(재연결 대기 포함)`)
  await runLine(page, uid, 'echo after-recon-$((1+1))')
  check('다시 붙은 뒤 입력 됨', !!(await waitLine(page, uid, /^after-recon-2$/, 6000)))
  check('다시 붙은 뒤 상태 칩 RUN', await waitPill(page, cardId, /^RUN$/, 3000), await pillOf(page, cardId))
}

// =============== (뒤 묶음은 아래에 이어서) ===============
// 5. 크기 주인(같은 계정 두 탭)
async function gOwner() {
  const hash = await newBoard(fx.A, '크기주인')
  await parkRoot(fx.A, hash)
  const ctx = await newCtx()
  const p1 = await newPage(ctx, 'own-1')
  const p2 = await newPage(ctx, 'own-2')
  await gotoBoard(p1, hash, '0,0,1', 0)
  await gotoBoard(p2, hash, '0,0,1', 0)
  const run = await runShell(hash)
  const { uid, cardId } = run
  const ok1 = await waitShell(p1, run)
  const ok2 = await waitFor(async () => (await has(p2, `${S(cardId)} ${T(uid)} .xterm`)) && !!(await waitLine(p2, uid, PROMPT, 100)), 12000)
  check('(준비) 두 탭 모두 셸이 뜸', ok1 && ok2)
  // 터미널 글자는 14px 고정(html 글자 크기 무관) -> 둘째 탭 xterm 글자만 키워 같은 카드 상자에서 칸 수가 다르게 나오게 함
  await p2.evaluate((u) => (window.__term.handleOf(u).term.options.fontSize = 18), uid)
  await sleep(500)
  const o = async (p) => (await p.locator(`${S(cardId)} ${T(uid)}`).first().getAttribute('data-term-owner'))
  let first = (await ownerOf(p1, uid)) ? p1 : (await ownerOf(p2, uid)) ? p2 : null
  const owners0 = [await o(p1), await o(p2)]
  info(`처음(다른 탭이 실행) data-term-owner = 탭1 ${owners0[0]}, 탭2 ${owners0[1]}`)
  // 한 탭을 주인으로 만들고 시작(실행 탭이 주인이면 둘 다 0)
  if (!first) {
    await takeOwner(p1, run)
    first = p1
  }
  const second = first === p1 ? p2 : p1
  const name = (p) => (p === p1 ? '탭1' : '탭2')
  check('한 탭만 data-term-owner="1"', (await o(first)) === '1' && (await o(second)) === '0', `${name(first)}=${await o(first)} ${name(second)}=${await o(second)}`)
  const takeBtn = (p) => p.locator(`${S(cardId)} [data-act="take-size"]`)
  check('주인이 아닌 탭에만 크기 가져오기 버튼', (await takeBtn(second).count()) === 1 && (await takeBtn(first).count()) === 0, `주인 ${await takeBtn(first).count()} / 아닌 탭 ${await takeBtn(second).count()}`)
  await sleep(600)
  const sz = async (p) => { const s = await termState(p, uid); return s && [s.cols, s.rows] }
  const before = [await sz(first), await sz(second)]
  const measure = async (label) => {
    for (const p of [first, second]) {
      const i = await fontInfo(p, uid)
      info(`${label} ${name(p)}: owner=${i.owner} ${i.size}px cols·rows ${i.cols}x${i.rows} propose ${fmt(i.propose)} 상자(scroll/client) 폭 ${i.box.sw}/${i.box.cw} 높이 ${i.box.sh}/${i.box.ch}`)
    }
  }
  await measure('가져오기 전')
  check('(주인이 아닌 탭은 주인의 칸 수로 맞춤) 처음 두 탭의 cols·rows가 같음', fmt(before[0]) === fmt(before[1]), fmt(before))
  const proc0 = await procOf(first, uid)
  check('서버가 아는 PTY 크기 = 주인 탭의 칸 수', proc0 && proc0.cols === before[0][0] && proc0.rows === before[0][1], `${proc0?.cols}x${proc0?.rows} / ${fmt(before[0])}`)

  // 가져오기
  await takeBtn(second).click()
  const flipped = await waitFor(async () => (await o(second)) === '1' && (await o(first)) === '0', 6000)
  check('누르면 주인이 바뀜(누른 탭 owner=1, 이전 주인 owner=0)', !!flipped, `${name(first)}=${await o(first)} ${name(second)}=${await o(second)}`)
  // 안내 칩(data-term-taken)은 서버가 "다른 계정" 닉네임(SizeOwnerEvent.By)을 보낼 때만 뜬다 -> 같은 계정 두 탭이면 안 뜨는 것이 맞음
  await sleep(500)
  check('같은 계정 탭이 가져가면 안내 칩(data-term-taken)이 안 뜸(다른 계정일 때만 = 서버 By)', !(await has(first, `${S(cardId)} [data-term-taken]`)), '', true)
  check('바뀐 뒤: 새 주인 탭에는 버튼이 없고 이전 주인 탭에 생김', (await waitFor(async () => (await takeBtn(second).count()) === 0 && (await takeBtn(first).count()) === 1, 4000)) === true)
  await sleep(700)
  const after = [await sz(first), await sz(second)]
  await measure('가져온 후')
  check('바뀐 뒤 두 탭의 cols·rows가 같음', fmt(after[0]) === fmt(after[1]), fmt(after))
  check('주인이 바뀌면 칸 수가 새 주인 탭 글자 크기에 맞게 바뀜(글자 크기가 다른 탭이라)', fmt(after[0]) !== fmt(before[0]), `${fmt(before[0])} -> ${fmt(after[0])}`)
  // 주인 아닌 탭에서 stty size = 주인 크기
  await runLine(first, uid, 'stty size')
  const line = await waitLine(first, uid, /^\d+ \d+$/, 5000)
  const [rows, cols] = String(line || '0 0').split(' ').map(Number)
  check('주인 아닌 탭에서 `stty size` = 주인(새 주인 탭)의 rows cols', rows === after[1][1] && cols === after[1][0], `stty ${line} / 주인 ${fmt(after[1])} / 마지막 줄 ${fmt(((await termLines(first, uid)) ?? []).filter(Boolean).slice(-3))}`)
  const sttyOther = await waitLine(second, uid, /^\d+ \d+$/, 3000)
  check('같은 출력이 주인 탭에도 보임', sttyOther === line, `${sttyOther}`)

  // 관찰-F3-3(주인 아닌 탭의 빈 자리): xterm 밖 몸통 빈 자리를 눌러도 입력이 터미널로 감
  {
    const spots = await first.evaluate((u) => {
      const view = [...document.querySelectorAll(`[data-term-uid="${u}"]`)].find((e) => e.getBoundingClientRect().width > 0)
      const body = view?.parentElement?.getBoundingClientRect(), scr = view?.querySelector('.xterm')?.getBoundingClientRect()
      if (!body || !scr) return null
      const out = [{ name: '왼쪽 여백', x: body.left + 3, y: body.top + body.height / 2 }]
      if (body.bottom - scr.bottom > 24) out.push({ name: `아래 빈 자리(${Math.round(body.bottom - scr.bottom)}px)`, x: body.left + body.width / 2, y: scr.bottom + (body.bottom - scr.bottom) / 2 })
      return out
    }, uid)
    const focused = (p) => p.evaluate((u) => document.activeElement?.classList?.contains('xterm-helper-textarea') && document.activeElement.closest('[data-term-uid]')?.getAttribute('data-term-uid') === u, uid)
    for (const sp of spots ?? []) {
      await first.evaluate(() => document.activeElement?.blur?.())
      await first.mouse.click(sp.x, sp.y)
      await sleep(150)
      check(`주인 아닌 탭: 몸통 ${sp.name} 누름 = 터미널에 포커스`, await focused(first), '', true)
    }
    check('(준비) 몸통 빈 자리를 찾음', (spots?.length ?? 0) > 0, fmt(spots), true)
    await first.keyboard.type('echo gap-$((20+3))\n')
    check('주인 아닌 탭: 빈 자리를 누른 뒤 친 글자가 터미널로 감', !!(await waitLine(first, uid, /^gap-23$/, 4000)), '', true)
  }

  skip('다른 계정이 크기를 가져갈 때 빼앗긴 탭의 안내 칩(data-term-taken)', '서버 규칙(K4): 칩은 스크립트 소유 계정이 다른 계정 탭에서 가져갈 때만 뜨고(sizeOwner.go By), 다른 계정 탭은 연결된 탭의 크기를 못 가져간다(403) -> 두 계정이 번갈아 주인이 되는 구성이 더 필요해 이번 시험 범위 밖')
}

// 6. 탁자 배율에서 선택·입력(배율 보정 R1)
async function gScale() {
  const { hash, page, run } = await shellScene('배율')
  const { uid, cardId } = run
  await runLine(page, uid, 'echo 0123456789abcdefghij; echo foo bar baz')
  await waitLine(page, uid, /^foo bar baz$/)
  for (const s of [0.5, 1, 1.25]) {
    const tag = `s${String(s).replace('.', '')}`
    await gotoBoard(page, hash, `0,0,${s}`, 1)
    const k = await camOf(page)
    await waitFor(() => has(page, `${S(cardId)} ${T(uid)} .xterm`), 10000)
    await waitLine(page, uid, /^foo bar baz$/, 8000)
    await sleep(500)
    check(`배율 ${s}: 카메라 배율이 그 값`, near(k?.s, s, 0.002), fmt(k))
    const row = await lastIndex(page, uid, /^0123456789abcdefghij$/)
    check(`배율 ${s}: (준비) 시험 줄이 복원돼 있음`, row >= 0)
    // TF(탭 포커스): 안 고른 카드의 몸통 끌기 = 카메라 -> 머리 띠를 눌러 먼저 고름(잘려 있으면 350ms 뒤 카메라가 맞춰지므로 기다림)
    const head = await page.locator(`[data-board-item="${cardId}"] [data-card-head]`).boundingBox()
    await page.mouse.click(head.x + 60 * s, head.y + head.height / 2)
    await sleep(700)
    // ① 끌어서 10글자
    await dragSelect(page, uid, row, 0, 10)
    const st = await termState(page, uid)
    check(`배율 ${s}: 끌어서 10글자 선택 = getSelection()이 그 10글자`, st?.sel === '0123456789', fmt(st?.sel))
    // 선택 풀기(빈 자리 누름)
    const g = await geomOf(page, uid)
    const rowFoo = await lastIndex(page, uid, /^foo bar baz$/)
    // ② 두 번 눌러 낱말(bar = 4~6칸)
    const pt = cellPoint(g, rowFoo, 5)
    await page.mouse.dblclick(pt.x, pt.y)
    await sleep(150)
    const st2 = await termState(page, uid)
    check(`배율 ${s}: 두 번 눌러 낱말 선택 = bar`, st2?.sel === 'bar', fmt(st2?.sel))
    // ③ 입력
    await clickTerm(page, uid)
    await typeLine(page, `echo ${tag}-$((6*7))`)
    check(`배율 ${s}: 입력 됨`, !!(await waitLine(page, uid, new RegExp(`^${tag}-42$`), 5000)))
  }
}

// 7. 휠(휠-1: 카드 위 휠)
async function gWheel() {
  const { hash, page, run, ready } = await shellScene('휠', { cam: '0,0,0.8' })
  const { uid, cardId } = run
  check('(준비) 셸 프롬프트가 뜸', ready)
  // 폴더 카드(장비 폴더 노드)를 오른쪽에
  const F = await fx.A.must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: env.devFolder, at: { x: 800, y: 48 } })
  await waitFor(() => has(page, S(F.id)), 6000)
  await runLine(page, uid, 'seq 1 200')
  await waitLine(page, uid, /^200$/)
  await sleep(300)
  const s0 = (await camOf(page)).s
  const st0 = await termState(page, uid)
  check('(준비) 스크롤백이 있고 맨 아래를 보는 중', st0.baseY > 0 && st0.viewportY === st0.baseY, fmt(st0))
  const tb = await box(page, T(uid))
  // WP: 위의 실행 줄 입력(runLine)이 터미널을 눌러 골라 둠 -> 바탕(왼쪽 가장자리) 탭으로 풀고 시작
  const h0 = await box(page, '[data-board-host]')
  await page.mouse.click(h0.x + 8, h0.y + h0.height * 0.55)
  check('(WP 준비) 바탕 탭 = 고름 풀림', await waitFor(async () => !(await has(page, '[data-board-item][data-board-sel]')), 2000))
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2)
  // WP: 고르지 않은 터미널 위 휠 = 카메라 이동, 스크롤백 그대로
  const c0 = await camOf(page)
  await page.mouse.wheel(0, -40)
  await sleep(400)
  const c1 = await camOf(page), stW = await termState(page, uid)
  check('(WP) 고르지 않은 터미널 위 휠 = 카메라 이동(배율 그대로), 스크롤백 그대로', near(c1.ty - c0.ty, 12.8, 2) && near(c1.s, c0.s, 0.0005) && stW.viewportY === st0.viewportY, `${fmt([c0, c1])} viewportY ${st0.viewportY} -> ${stW.viewportY}`)
  await page.mouse.wheel(0, 40) // 제자리로
  await sleep(400)
  // 몸통 가운데를 눌러 고름
  await page.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2)
  check('(WP) 터미널 몸통 누름 = 카드 골라짐', await waitFor(() => has(page, `${S(cardId)}[data-board-sel]`), 2000))
  await page.mouse.wheel(0, -400)
  await sleep(400)
  const st1 = await termState(page, uid)
  const s1 = (await camOf(page)).s
  check('터미널 위 휠 = 스크롤백이 움직임(위로)', st1.viewportY < st0.viewportY, `${st0.viewportY} -> ${st1.viewportY}`)
  check('터미널 위 휠 = 탁자 배율은 그대로', near(s1, s0, 0.0005), `${s0} -> ${s1}`)
  await page.mouse.wheel(0, 400)
  await sleep(400)
  const st2 = await termState(page, uid)
  check('터미널 위 휠(아래로) = 스크롤백이 다시 내려옴', st2.viewportY > st1.viewportY, `${st1.viewportY} -> ${st2.viewportY}`)
  // 고른 폴더 카드 위 휠 = 배율 그대로(스크롤할 것이 없는 카드)
  const fb = await box(page, S(F.id))
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2)
  // WP: 고르지 않은 카드 위 = 카메라 이동
  const f0 = await camOf(page)
  await page.mouse.wheel(0, -40)
  await sleep(400)
  const f1 = await camOf(page)
  check('(WP) 고르지 않은 폴더 카드 위 휠 = 카메라 이동(배율 그대로)', near(f1.ty - f0.ty, 12.8, 2) && near(f1.s, f0.s, 0.0005), fmt([f0, f1]))
  await page.mouse.wheel(0, 40)
  await sleep(400)
  const fh = await box(page, `${S(F.id)} [data-card-head]`)
  await page.mouse.click(fh.x + fh.width * 0.3, fh.y + fh.height / 2) // 머리 띠를 눌러 고름
  check('(WP) 폴더 카드 머리 띠 누름 = 카드 골라짐', await waitFor(() => has(page, `${S(F.id)}[data-board-sel]`), 2000))
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2)
  await page.mouse.wheel(0, -300)
  await page.mouse.wheel(0, 300)
  await sleep(400)
  const k3 = await settleCam(page)
  check('고른 폴더 카드 위 휠 = 배율 그대로', near(k3.s, s0, 0.0005), `${s0} -> ${k3.s}`)
  const tb1 = await box(page, T(uid))
  check('고른 폴더 카드 위 휠 = 카메라 위치도 그대로(안 움직임)', near(tb1.x, tb.x, 1) && near(tb1.y, tb.y, 1), `${fmt([tb.x, tb.y])} -> ${fmt([tb1.x, tb1.y])}`)
  // 배율을 바꾸는 시험: 시험마다 카메라를 처음(0.8)으로 되돌리고 한 칸(100)씩만 돌린다(최대 2.5에 닿으면 결과가 안 보임)
  const reset = async () => {
    await gotoBoard(page, hash, '0,0,0.8', 2)
    await waitFor(() => has(page, `${S(cardId)} ${T(uid)} .xterm`), 10000)
    await waitLine(page, uid, /^200$/, 8000)
    await sleep(300)
    return (await settleCam(page)).s
  }
  const wheelAt = async (pt, dy, ctrl) => {
    await page.mouse.move(pt.x, pt.y)
    if (ctrl) await page.keyboard.down('Control')
    await page.mouse.wheel(0, dy)
    if (ctrl) await page.keyboard.up('Control')
    await sleep(300)
    return (await settleCam(page)).s
  }
  const mid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  let s = await reset()
  const k4 = await wheelAt(mid(await box(page, S(F.id))), -100, true)
  check('폴더 카드 위 Ctrl+휠 = 배율 바뀜(확대)', k4 > s + 0.01, `${s} -> ${k4}`)
  s = await reset()
  const stB = await termState(page, uid)
  const k5 = await wheelAt(mid(await box(page, T(uid))), 100, true)
  check('터미널 위 Ctrl+휠 = 배율 바뀜(축소)', k5 < s - 0.01, `${s} -> ${k5}`)
  const stA = await termState(page, uid)
  check('터미널 위 Ctrl+휠 = 스크롤백은 안 움직임', stA.viewportY === stB.viewportY, `${stB.viewportY} -> ${stA.viewportY}`)
  // 탁자 바탕 위 휠(Ctrl 없이) = 카메라 이동(WP), Ctrl+휠 = 배율: 카드가 없는 자리(왼쪽 가장자리)
  s = await reset()
  const host = await box(page, '[data-board-host]')
  const bg = { x: host.x + 8, y: host.y + host.height * 0.55 }
  const over = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-board-item]'), [bg.x, bg.y])
  const m0 = await camOf(page)
  await wheelAt(bg, -100, false)
  const m1 = await camOf(page)
  check('탁자 바탕 위 휠(Ctrl 없이) = 카메라 이동(휠 100 = 32px), 배율 그대로', !over && near(m1.ty - m0.ty, 32, 2) && near(m1.tx, m0.tx, 0.5) && near(m1.s, m0.s, 0.0005), `${fmt([m0, m1])} (카드 위=${over})`)
  const k6 = await wheelAt(bg, -100, true)
  check('탁자 바탕 위 Ctrl+휠 = 배율 바뀜', !over && Math.abs(k6 - s) > 0.01, `${s} -> ${k6} (카드 위=${over})`)
}

// 8. 끄는 동안 xterm이 사본에 붙음
async function gDrag() {
  const { page, run, ready } = await shellScene('끌기')
  const { uid, cardId } = run
  check('(준비) 셸 프롬프트가 뜸', ready)
  await runLine(page, uid, 'echo 0123456789abcdefghij; echo drag-mark-$((6*7))')
  await waitLine(page, uid, /^drag-mark-42$/)
  const st0 = await termState(page, uid)
  const b0 = await box(page, S(cardId))
  const xt = () =>
    page.evaluate((u) => {
      const els = [...document.querySelectorAll(`[data-term-uid="${u}"] .xterm`)]
      return els.map((el) => {
        const r = el.getBoundingClientRect()
        return { inItem: !!el.closest('[data-board-item]'), w: r.width, h: r.height, x: r.x, y: r.y, text: el.querySelector('.xterm-rows')?.innerText ?? '' }
      })
    }, uid)
  const head = await box(page, `${S(cardId)} [data-card-head]`)
  const from = { x: head.x + 90, y: head.y + head.height / 2 }
  let mid = null
  await dragMouse(page, from, { x: from.x + 220, y: from.y + 130 }, {
    steps: 14,
    hold: 250,
    during: async () => {
      mid = await xt()
    },
  })
  check('끄는 동안 `.xterm`이 한 개뿐이고 사본(조상에 data-board-item 없음)에 붙음', mid?.length === 1 && mid[0].inItem === false, fmt(mid && mid.map((m) => ({ inItem: m.inItem, w: Math.round(m.w), h: Math.round(m.h) }))))
  check('끄는 동안 사본의 화면이 보임(크기 > 0 · 글자가 그대로)', !!mid?.[0] && mid[0].w > 100 && mid[0].h > 100 && mid[0].text.includes('drag-mark-42'), mid?.[0] && `${Math.round(mid[0].w)}x${Math.round(mid[0].h)}`)
  check('끄는 동안 사본이 원래 자리에서 옮겨져 있음', !!mid?.[0] && Math.abs(mid[0].x - b0.x) > 100, mid?.[0] && `x ${Math.round(mid[0].x)} (카드 ${Math.round(b0.x)})`)
  await shotIf(page, 'f3-drag-mid.png', false)
  const back = await waitFor(async () => { const r = await xt(); return r.length === 1 && r[0].inItem ? r : false }, 4000)
  check('놓은 뒤 xterm이 원본 카드 안으로 돌아옴(조상에 data-board-item)', !!back, fmt(await xt()))
  await sleep(500)
  const b1 = await box(page, S(cardId))
  check('카드가 끈 만큼 옮겨짐', Math.abs(b1.x - b0.x) > 100 && Math.abs(b1.y - b0.y) > 60, `${fmt([b0.x, b0.y])} -> ${fmt([b1.x, b1.y])}`)
  const st1 = await termState(page, uid)
  check('옮긴 뒤 cols·rows 그대로', st1.cols === st0.cols && st1.rows === st0.rows, `${st0.cols}x${st0.rows} -> ${st1.cols}x${st1.rows}`)
  check('옮긴 뒤 화면 글자가 그대로', (await countLines(page, uid, /^drag-mark-42$/)) === 1)
  await runLine(page, uid, 'echo after-drag-$((1+1))')
  check('옮긴 뒤 입력 됨', !!(await waitLine(page, uid, /^after-drag-2$/, 5000)))
  // 터미널 몸통을 끌면 카드도 카메라도 안 움직이고 글자가 선택됨
  const k0 = await camOf(page)
  const bb0 = await box(page, S(cardId))
  const row = await lastIndex(page, uid, /^0123456789abcdefghij$/)
  const sel = await dragSelect(page, uid, row, 0, 10)
  await sleep(300)
  const k1 = await camOf(page)
  const bb1 = await box(page, S(cardId))
  const st2 = await termState(page, uid)
  check('터미널 몸통 끌기: 글자가 선택됨', st2.sel === '0123456789', fmt(st2.sel))
  check('터미널 몸통 끌기: 카드가 안 움직임', near(bb1.x, bb0.x, 1) && near(bb1.y, bb0.y, 1), `${fmt([bb0.x, bb0.y])} -> ${fmt([bb1.x, bb1.y])}`)
  check('터미널 몸통 끌기: 카메라가 안 움직임', near(k1.tx, k0.tx, 0.5) && near(k1.ty, k0.ty, 0.5) && near(k1.s, k0.s, 0.0005), `${fmt(k0)} -> ${fmt(k1)}`)
}
async function shotIf(page, name, only = true) {
  await page.screenshot({ path: `${OUT}/${name}` }).catch(() => {})
}

// 9. 카드 크기 바꾸기 -> PTY 크기
async function gResize() {
  const { page, run, ready } = await shellScene('크기조절')
  const { uid, cardId } = run
  check('(준비) 셸 프롬프트가 뜸 + 이 탭이 크기 주인', ready && (await ownerOf(page, uid)))
  const s0 = await termState(page, uid)
  const b = await box(page, S(cardId))
  // 오른쪽 아래 꼭짓점 바깥을 끌어 키움(꼭짓점 바깥 5px = f2-desk와 같음)
  await dragMouse(page, { x: b.x + b.width + 5, y: b.y + b.height + 5 }, { x: b.x + b.width + 5 + 160, y: b.y + b.height + 5 + 96 }, { steps: 10, hold: 200 })
  const grew = await waitFor(async () => { const st = await termState(page, uid); return st.cols > s0.cols && st.rows > s0.rows ? st : false }, 5000)
  check('카드 꼭짓점을 끌어 키우면 놓은 뒤 cols·rows가 커짐', !!grew, `${s0.cols}x${s0.rows} -> ${fmt(await termState(page, uid))}`)
  await sleep(FIT_WAIT + 500)
  const s1 = await termState(page, uid)
  const p1 = await procOf(page, uid)
  check('서버가 아는 PTY 크기 = 화면 xterm 크기', p1?.cols === s1.cols && p1?.rows === s1.rows, `서버 ${p1?.cols}x${p1?.rows} / 화면 ${s1.cols}x${s1.rows}`)
  await runLine(page, uid, 'stty size')
  const line = await waitLine(page, uid, /^\d+ \d+$/, 5000)
  check('`stty size` = 화면 xterm의 rows cols', line === `${s1.rows} ${s1.cols}`, `stty ${line} / 화면 ${s1.rows} ${s1.cols}`)
  // 줄이기
  const b2 = await box(page, S(cardId))
  await dragMouse(page, { x: b2.x + b2.width + 5, y: b2.y + b2.height + 5 }, { x: b2.x + b2.width + 5 - 240, y: b2.y + b2.height + 5 - 120 }, { steps: 10, hold: 200 })
  const shrunk = await waitFor(async () => { const st = await termState(page, uid); return st.cols < s1.cols && st.rows < s1.rows ? st : false }, 5000)
  check('카드를 줄이면 cols·rows가 작아짐', !!shrunk, `${s1.cols}x${s1.rows} -> ${fmt(await termState(page, uid))}`)
  await sleep(FIT_WAIT + 500)
  const s2 = await termState(page, uid)
  await runLine(page, uid, 'stty size')
  const line2 = await waitFor(async () => { const ls = (await termLines(page, uid)) ?? []; const hit = ls.filter((l) => /^\d+ \d+$/.test(l)); return hit.length >= 2 ? hit[hit.length - 1] : false }, 5000)
  check('줄인 뒤에도 `stty size` = 화면 xterm의 rows cols', line2 === `${s2.rows} ${s2.cols}`, `stty ${line2} / 화면 ${s2.rows} ${s2.cols}`)
}

// 10. 닫기(종료·강제 종료·치움)
async function gClose() {
  const { hash, page } = await scene('닫기', { cam: '0,0,0.5' }) // 카드 6장이 한 화면에 들어가게 0.5배
  const x = (n) => ({ x: 48 + (n % 2) * 760, y: 48 + Math.floor(n / 2) * 470 }) // 카드끼리 안 겹치게
  const dlg = (id) => ({
    cancel: page.locator('[data-act="ask-cancel"]'),
    ok: page.locator('[data-act="ask-ok"]'),
    close: page.locator('[data-act="ask-close"]'),
  })
  const X = (id) => page.locator(`${S(id)} [data-act="close"]`)
  const appear = async (r) => waitFor(() => has(page, `${S(r.cardId)} ${T(r.uid)} .xterm`), 10000)

  // (가) 실행 중 X -> 확인창, 취소 = 그대로
  const a = await runScript(hash, 'loop', x(0))
  check('(준비) 실행 중 스크립트 카드가 뜸 + 칩 RUN', (await appear(a)) && (await waitPill(page, a.cardId, /^RUN$/, 8000)), await pillOf(page, a.cardId))
  await X(a.cardId).click()
  const d = dlg()
  check('실행 중 X = 확인창(종료·취소 버튼)', await waitFor(async () => (await d.ok.count()) === 1 && (await d.cancel.count()) === 1, 3000))
  check('확인창의 확인 버튼 글자 = 종료(강제 종료 아님)', ((await d.ok.innerText().catch(() => '')) || '').trim() === '종료', await d.ok.innerText().catch(() => ''))
  check('1차 확인창에는 `닫기`(내 화면에서 치움) 버튼이 없음', (await d.close.count()) === 0)
  await d.cancel.click()
  check('취소 = 확인창이 닫히고 카드·칩 그대로(RUN)', (await waitFor(async () => (await d.ok.count()) === 0, 3000)) && (await has(page, S(a.cardId))) && /^RUN$/.test(await pillOf(page, a.cardId)), await pillOf(page, a.cardId))
  const pa = await procOf(page, a.uid)
  check('취소 뒤 종료 요청이 안 갔음(terminating 아님)', !pa?.terminating, fmt(pa && { status: pa.status, terminating: pa.terminating }))

  // (나) 종료 -> 칩 종료 중 -> 끝나면 DONE 또는 FAIL (종료 요청을 받고 1.5초 뒤 끝나는 스크립트)
  const b = await runScript(hash, 'slowterm', x(1))
  await appear(b)
  await waitPill(page, b.cardId, /^RUN$/, 8000)
  await X(b.cardId).click()
  await waitFor(async () => (await d.ok.count()) === 1, 3000)
  await d.ok.click()
  check('종료를 누르면 칩이 `종료 중`', await waitPill(page, b.cardId, /^종료 중$/, 3000), await pillOf(page, b.cardId))
  check('종료 중에는 카드가 남아 있음', await has(page, S(b.cardId)))
  const ended = await waitFor(async () => { const t = await pillOf(page, b.cardId); return /^(DONE|FAIL)$/.test(t) ? t : false }, 12000)
  check('끝나면 칩이 DONE 또는 FAIL', !!ended, await pillOf(page, b.cardId))
  info(`종료 요청 뒤 끝난 칩 = ${ended}`)

  // (다) 종료 요청을 무시하는 스크립트: 종료 요청 뒤 X = 강제 종료 창 -> 강제 종료
  const c = await runScript(hash, 'trap', x(2))
  await appear(c)
  await waitPill(page, c.cardId, /^RUN$/, 8000)
  await X(c.cardId).click()
  await waitFor(async () => (await d.ok.count()) === 1, 3000)
  await d.ok.click()
  await waitPill(page, c.cardId, /^종료 중$/, 3000)
  await sleep(2500)
  check('SIGTERM을 무시하는 스크립트는 종료 요청 뒤에도 `종료 중`으로 남음', /^종료 중$/.test(await pillOf(page, c.cardId)), await pillOf(page, c.cardId))
  await X(c.cardId).click()
  const forceDlg = await waitFor(async () => (await d.ok.count()) === 1 && (await d.close.count()) === 1, 3000)
  check('종료 요청 뒤 X = 강제 종료 창(강제 종료 · 닫기 · 취소)', !!forceDlg)
  check('그 창의 확인 버튼 글자 = 강제 종료', ((await d.ok.innerText().catch(() => '')) || '').trim() === '강제 종료', await d.ok.innerText().catch(() => ''))
  await d.ok.click()
  const killed = await waitFor(async () => { const t = await pillOf(page, c.cardId); return /^(DONE|FAIL)$/.test(t) ? t : false }, 10000)
  check('강제 종료 = 프로세스가 끝남(칩 DONE 또는 FAIL)', !!killed, await pillOf(page, c.cardId))

  // (라) 강제 종료 창의 `닫기` = 내 화면에서 치움(프로세스는 그대로)
  const e = await runScript(hash, 'trap', x(3))
  await appear(e)
  await waitPill(page, e.cardId, /^RUN$/, 8000)
  await X(e.cardId).click()
  await waitFor(async () => (await d.ok.count()) === 1, 3000)
  await d.ok.click()
  await waitPill(page, e.cardId, /^종료 중$/, 3000)
  await X(e.cardId).click()
  await waitFor(async () => (await d.close.count()) === 1, 3000)
  await d.close.click()
  check('강제 종료 창의 `닫기` = 내 화면에서 카드가 사라짐', await waitFor(async () => !(await has(page, S(e.cardId))), 4000))
  const gc = await getCard(fx.A, e.cardId)
  check('서버: 볼 사람이 나뿐이라도 실행 중이면 카드 행은 hidden으로 남음(끝날 때까지 남김, 12-12)', gc.status === 200 && gc.body?.hidden === true, fmt(gc))
  const live = async () => { const r = await fx.A.call('GET', `/processes/lookup?uids=${e.uid}`); return Array.isArray(r.body) ? r.body[0] : null }
  const p0 = await live()
  check('닫은 직후 프로세스는 아직 실행 중(종료 요청됨·끝나지 않음)', !!p0 && /^(PROCESS|PENDING)$/.test(p0.status), fmt(p0 && { status: p0.status, terminating: p0.terminating }))
  info('강제 종료 ①(조작 이상이 모두 닫음)은 마지막 항목 뒤에 확인(종료 요청 10초 뒤)')

  // (마) 끝난 카드 X = 카드가 사라짐(확인창 없음)
  const f = await runScript(hash, 'quick', x(4))
  await appear(f)
  check('끝나는 스크립트의 칩 DONE', await waitPill(page, f.cardId, /^DONE$/, 8000), await pillOf(page, f.cardId))
  await X(f.cardId).click()
  check('끝난 카드 X = 확인창 없이 카드가 사라짐', (await waitFor(async () => !(await has(page, S(f.cardId))), 4000)) && (await d.ok.count()) === 0)
  const gf = await getCard(fx.A, f.cardId)
  check('서버: 볼 사람이 나뿐이라 카드 행이 삭제됨(404)', gf.status === 404, `${gf.status}`)
  // 실패로 끝난 카드의 칩
  const g = await runScript(hash, 'fail', x(5))
  await appear(g)
  check('실패로 끝나는 스크립트(exit 3)의 칩 FAIL', await waitPill(page, g.cardId, /^FAIL$/, 8000), await pillOf(page, g.cardId))
  // 강제 종료 ①: 종료 요청 10초 뒤, 그 카드를 보는 조작 이상 사람이 없으면 서버가 SIGKILL(S2 "종료·정리")
  const killedAuto = await waitFor(async () => { const r = await fx.A.call('GET', `/processes/lookup?uids=${e.uid}`); const p = Array.isArray(r.body) ? r.body[0] : null; return !!p && !/^(PROCESS|PENDING)$/.test(p.status) ? p : false }, 20000, 500)
  check('치운 카드의 프로세스는 종료 요청 10초 뒤 서버가 강제 종료함(강제 종료 ①)', !!killedAuto, fmt(killedAuto && killedAuto.status))
  const goneAfter = await waitFor(async () => (await getCard(fx.A, e.cardId)).status === 404, 3000, 200)
  check('서버: 치운 채 끝나면 카드 행이 지워짐(404, S2 "닫기")', !!goneAfter, fmt(await getCard(fx.A, e.cardId)))
}

// 11. 탁자 키(간이 Alt+화살표, 12-09 vault REF-move-mode.md) · 카드별 끄기
async function gKeys() {
  const hash = await newBoard(fx.A, '단축키')
  await parkRoot(fx.A, hash)
  const ctx = await newCtx()
  const page = await newPage(ctx, 'keys')
  await gotoBoard(page, hash, '0,0,0.5', 0)
  // 먼저 만든 카드 = 오른쪽, 나중 = 왼쪽. 시험 대상은 왼쪽 터미널
  const R = await runShell(hash, { x: 816, y: 48 })
  const L = await runShell(hash, { x: 48, y: 48 })
  const okR = await waitShell(page, R), okL = await waitShell(page, L)
  check('(준비) 터미널 두 개가 뜸(왼쪽 = 시험 대상)', okR && okL)
  const sel = () => selectedIds(page)
  const hasEsc = async (uid) => ((await termLines(page, uid)) ?? []).some((l) => l.includes('^['))
  const tail = async () => fmt(((await termLines(page, L.uid)) ?? []).filter(Boolean).slice(-3))
  // key를 눌렀을 때 cat -v에 seq가 새로 찍히고 고른 카드는 그대로인지
  const toTerm = async (name, seq, press) => {
    const n = await occ(page, L.uid, seq)
    await press()
    const got = await waitFor(async () => (await occ(page, L.uid, seq)) > n, 3000)
    await sleep(300)
    check(`${name} = 터미널로 감(\`${seq}\`가 cat -v에 찍힘) + 고른 카드 그대로`, !!got && fmt(await sel()) === fmt([String(L.cardId)]), `${await tail()} 고름 ${fmt(await sel())}`)
  }
  const keysBtn = page.locator(`${S(L.cardId)} [data-act="keys"]`)
  check('머리 띠에 단축키 끄기 버튼(처음엔 aria-pressed=false)', (await keysBtn.count()) === 1 && (await keysBtn.getAttribute('aria-pressed')) === 'false')
  check('그 단추의 title = 무엇을 터미널로 보내는지', (await keysBtn.getAttribute('title')) === '이 카드에서 탁자 단축키 끄기 (왼쪽 Alt·Ctrl 길게·두 번, 왼쪽 Alt+화살표를 터미널로)', await keysBtn.getAttribute('title'))

  await clickTerm(page, L.uid)
  check('(준비) 터미널을 누르면 그 카드가 골라짐', fmt(await sel()) === fmt([String(L.cardId)]), fmt(await sel()))
  await typeLine(page, 'cat -v')
  await waitLine(page, L.uid, /cat -v/)
  await sleep(200)
  // 끄기 전: Alt를 0.2초 넘게 누른 뒤 화살표 = 탁자가 가져감
  await altKey(page, 'ArrowRight')
  check('Alt 0.25초 뒤 → = 오른쪽 카드가 골라짐', !!(await waitFor(async () => fmt(await sel()) === fmt([String(R.cardId)]), 3000)), fmt(await sel()))
  await sleep(400)
  check('그 →는 터미널(cat -v)에는 안 찍힘', !(await hasEsc(L.uid)), await tail())
  // 빠른 Alt+화살표, 옛 Ctrl+Alt 조합, Alt+숫자 = 터미널로
  await clickTerm(page, L.uid)
  await toTerm('빠른 Alt+←', '^[[1;3D', () => page.keyboard.press('Alt+ArrowLeft'))
  await toTerm('빠른 Alt+→', '^[[1;3C', () => page.keyboard.press('Alt+ArrowRight'))
  await toTerm('Ctrl+Alt+→', '^[[1;7C', () => page.keyboard.press('Control+Alt+ArrowRight'))
  await toTerm('Ctrl+Alt+1', '^[1', () => page.keyboard.press('Control+Alt+Digit1'))
  await toTerm('Alt+1', '^[1', () => page.keyboard.press('Alt+Digit1'))

  // 단축키 끄기 켜기
  await keysBtn.click()
  check('keys 버튼을 누르면 aria-pressed=true', (await keysBtn.getAttribute('aria-pressed')) === 'true')
  await clickTerm(page, L.uid)
  await toTerm('끈 뒤 Alt 0.25초 뒤 →', '^[[1;3C', () => altKey(page, 'ArrowRight'))

  // 새로고침 뒤에도 켜짐 유지
  await page.reload()
  await page.waitForSelector('[data-board-host]')
  await waitFor(() => has(page, `${S(L.cardId)} ${T(L.uid)} .xterm`), 10000)
  await waitLine(page, L.uid, PROMPT, 8000)
  const keysBtn2 = page.locator(`${S(L.cardId)} [data-act="keys"]`)
  check('새로고침 뒤에도 keys 버튼 aria-pressed=true(이 브라우저에 저장)', (await waitFor(async () => (await keysBtn2.count()) === 1, 4000)) && (await keysBtn2.getAttribute('aria-pressed')) === 'true')
  await clickTerm(page, L.uid)
  await toTerm('새로고침 뒤에도 Alt 0.25초 뒤 →', '^[[1;3C', () => altKey(page, 'ArrowRight'))
  // 다시 켜면(끄기 해제) 탁자가 가져감
  await keysBtn2.click()
  await clickTerm(page, L.uid)
  await altKey(page, 'ArrowRight')
  check('단축키 끄기를 풀면 다시 탁자가 가져감(오른쪽 카드가 골라짐)', !!(await waitFor(async () => fmt(await sel()) === fmt([String(R.cardId)]), 3000)), fmt(await sel()))
}

// 12. 복사·붙여넣기
// 마우스 모드를 켜고, 왼쪽 누름을 받으면 40ms 뒤 같은 모드를 다시 보낸 뒤 끌기 움직임 보고(SGR 32) 수를 센다. 뗌을 받으면 끝
const REMODE_PY = String.raw`import os, re, select, termios, time, tty
ON = b'\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h'
old = termios.tcgetattr(0)
tty.setraw(0)
os.write(1, ON)
drags, resent, buf, done = 0, 0, b'', False
try:
    while not done:
        if not select.select([0], [], [], 20)[0]:
            break
        buf += os.read(0, 4096)
        end = 0
        for m in re.finditer(rb'\x1b\[<(\d+);\d+;\d+([Mm])', buf):
            end = m.end()
            code, press = int(m.group(1)), m.group(2) == b'M'
            if press and code == 0 and not resent:
                resent = 1
                time.sleep(0.04)
                os.write(1, ON)
            elif press and code == 32:
                drags += 1
            elif not press and resent:
                done = True
        buf = buf[end:]
finally:
    os.write(1, b'\x1b[?1003l\x1b[?1002l\x1b[?1000l\x1b[?1006l')
    termios.tcsetattr(0, termios.TCSADRAIN, old)
    print('DRAGS=%d RESENT=%d' % (drags, resent))
`

async function gCopy() {
  // (가) 셸 화면
  {
    const { page, run, ready } = await shellScene('복사-셸')
    const { uid } = run
    check('(가 준비) 셸 프롬프트가 뜸 + 이 탭이 크기 주인', ready)
    await runLine(page, uid, 'echo 0123456789abcdefghij')
    await waitLine(page, uid, /^0123456789abcdefghij$/)
    const row = await lastIndex(page, uid, /^0123456789abcdefghij$/)
    await setClip(page, 'before-copy')
    await dragSelect(page, uid, row, 0, 10)
    check('(가) 끌어서 선택 = 10글자', (await termState(page, uid)).sel === '0123456789', fmt((await termState(page, uid)).sel))
    await page.keyboard.press('Control+C')
    check('(가) 선택 뒤 Ctrl+C = 클립보드에 그 글자', !!(await waitFor(async () => (await clip(page)) === '0123456789', 3000)), await clip(page))
    await sleep(300)
    check('(가) 선택 뒤 Ctrl+C 때 프로세스는 안 죽음(`^C` 안 찍힘, 칩 RUN, 입력 됨)', (await countLines(page, uid, /\^C/)) === 0 && /^RUN$/.test(await pillOf(page, run.cardId)))
    await typeLine(page, 'echo still-alive-$((1+1))')
    check('(가) 복사 뒤에도 셸이 입력을 받음', !!(await waitLine(page, uid, /^still-alive-2$/, 4000)))
    // 선택 없이 Ctrl+C
    await page.keyboard.type('sleep 30')
    await page.keyboard.press('Control+C')
    check('(가) 선택 없이 Ctrl+C = `^C`가 셸로 감', !!(await waitLine(page, uid, /\^C/, 3000)))
    // 선택 뒤 오른쪽 클릭
    const row2 = await lastIndex(page, uid, /^0123456789abcdefghij$/)
    const sel = await dragSelect(page, uid, row2, 0, 10)
    const pt = cellPoint(sel.g, row2, 4)
    const rc = await rightClick(page, pt.x, pt.y)
    check('(가) 선택 뒤 오른쪽 클릭 = 입력창 값이 그 글자(브라우저 "복사"가 켜짐)', rc?.value === '0123456789', fmt(rc))
  }

  // (나) 마우스 모드(Claude Code 같은 전체 화면 프로그램)
  {
    const { page, run, ready } = await shellScene('복사-마우스')
    const { uid } = run
    check('(나 준비) 셸 프롬프트가 뜸', ready)
    await runLine(page, uid, 'echo 0123456789abcdefghij')
    await waitLine(page, uid, /^0123456789abcdefghij$/)
    await typeLine(page, "printf '\\033[?1000h\\033[?1002h\\033[?1003h\\033[?1006h'")
    check('(나 준비) 마우스 모드(1000·1002·1003·1006)가 켜짐', !!(await waitFor(async () => (await termState(page, uid)).mouse === 'any', 3000)), fmt((await termState(page, uid)).mouse))
    const row = await lastIndex(page, uid, /^0123456789abcdefghij$/)
    await page.keyboard.down('Shift')
    const sel = await dragSelect(page, uid, row, 0, 10)
    await page.keyboard.up('Shift')
    await sleep(200)
    check('(나) Shift+끌기 = 선택됨', (await termState(page, uid)).sel === '0123456789', fmt((await termState(page, uid)).sel))
    // 손을 떼고 마우스를 다른 칸으로 움직여도 선택이 남음
    const g = sel.g
    for (const [c, r] of [[20, 2], [30, 4], [12, 1], [5, 6]]) {
      const p = cellPoint(g, g.vy + r, c)
      await page.mouse.move(p.x, p.y, { steps: 4 })
      await sleep(60)
    }
    await sleep(300)
    const kept = await termState(page, uid)
    check('(나) 손을 떼고 마우스를 다른 칸으로 움직여도 선택이 남음', kept.hasSel && kept.sel === '0123456789', fmt({ hasSel: kept.hasSel, sel: kept.sel }))
    const pt = cellPoint(g, row, 4)
    const rc = await rightClick(page, pt.x, pt.y)
    check('(나) 오른쪽 클릭 = 입력창 값이 그 글자', rc?.value === '0123456789', fmt(rc))
    // 그냥 누르면 선택 풀림
    const p2 = cellPoint(g, g.vy + 8, 30)
    await page.mouse.click(p2.x, p2.y)
    await sleep(300)
    check('(나) 그냥(Shift 없이) 누르면 선택이 풀림', !(await termState(page, uid)).hasSel, fmt((await termState(page, uid)).sel))
  }

  // (다) OSC 52(프로그램의 복사 요청)
  {
    const { page, run, ready } = await shellScene('복사-OSC52')
    const { uid } = run
    check('(다 준비) 셸 프롬프트가 뜸', ready)
    const osc = (text, pre = '') => `${pre}printf '\\033]52;c;%s\\a' "$(printf '${text}' | base64)"`
    await setClip(page, 'before-osc')
    await runLine(page, uid, osc('osc-text'))
    check('(다) 포커스가 있을 때 OSC 52 쓰기 = 클립보드 `osc-text`', !!(await waitFor(async () => (await clip(page)) === 'osc-text', 4000)), await clip(page))
    const g = await geomOf(page, uid)
    const pt = cellPoint(g, g.vy + 3, 20)
    const rc = await rightClick(page, pt.x, pt.y)
    check('(다) 그 뒤 오른쪽 클릭 = 입력창 값 `osc-text`', rc?.value === 'osc-text', fmt(rc))
    // 읽기 요청: 아무 응답도 안 보냄(응답이 오면 tty가 ^[]52...로 되울림)
    await clickTerm(page, uid)
    await typeLine(page, "printf '\\033]52;c;?\\a'; sleep 1")
    await sleep(2500)
    const echoed = ((await termLines(page, uid)) ?? []).filter((l) => l.includes('^[]52'))
    check('(다) 읽기 요청(`?`)에 터미널이 아무 응답도 안 보냄', echoed.length === 0, fmt(echoed))
    check('(다) 읽기 요청이 클립보드를 안 바꿈', (await clip(page)) === 'osc-text', await clip(page))
    // 포커스가 없을 때: 탁자 바탕을 누른 뒤 늦게 실행
    await setClip(page, 'keep-me')
    await clickTerm(page, uid)
    await typeLine(page, osc('osc-late', 'sleep 2; '))
    await sleep(300)
    const host = await box(page, '[data-board-host]')
    await page.mouse.click(host.x + host.width - 40, host.y + host.height * 0.45) // 탁자 바탕(카드 없는 자리)
    const blurred = await page.evaluate(() => !document.activeElement?.classList?.contains('xterm-helper-textarea'))
    await sleep(3500)
    const lastLine = (((await termLines(page, uid)) ?? []).filter((l) => l.trim()).slice(-1)[0] ?? '').trim()
    check('(다) 포커스가 없을 때 온 OSC 52 = 클립보드 안 바뀜(명령은 끝나 프롬프트가 돌아옴)', blurred && (await clip(page)) === 'keep-me' && /^f3\$$/.test(lastLine), `blurred=${blurred} clip=${await clip(page)} 마지막 줄="${lastLine}"`)
    // 새로고침: 스냅샷 복원 때 다시 복사되지 않음
    await setClip(page, 'changed-by-test')
    await page.reload()
    await page.waitForSelector('[data-board-host]')
    await waitFor(() => has(page, `${T(uid)} .xterm`), 10000)
    await waitLine(page, uid, /osc-late|sleep 2/, 8000)
    await sleep(1500)
    check('(다) 새로고침 뒤 스냅샷 복원이 클립보드를 다시 덮지 않음', (await clip(page)) === 'changed-by-test', await clip(page))
  }

  // (라) 시험-F3-1(쉬었다가 끌면 드래그가 안 됨): 누른 직후 마우스 방식을 다시 보내는 프로그램(Claude Code가 쉬었다가 누르면 하는 일)
  {
    const { page, run, ready } = await shellScene('복사-모드재전송')
    const { uid } = run
    check('(라 준비) 셸 프롬프트가 뜸', ready)
    const prog = join(env.work, 'remode.py')
    writeFileSync(prog, REMODE_PY)
    await runLine(page, uid, `python3 ${prog}`)
    check('(라 준비) 프로그램이 마우스 모드를 켬', !!(await waitFor(async () => (await termState(page, uid)).mouse === 'any', 5000)), fmt((await termState(page, uid)).mouse))
    const g = await geomOf(page, uid)
    const from = cellPoint(g, g.vy + 2, 3), to = cellPoint(g, g.vy + 2, 30)
    await page.mouse.move(from.x, from.y)
    await sleep(200)
    await page.mouse.down()
    await sleep(250) // 누른 채로 프로그램의 모드 재전송(약 40ms 뒤)을 받는다
    for (let i = 1; i <= 9; i++) {
      await page.mouse.move(from.x + ((to.x - from.x) * i) / 9, from.y)
      await sleep(45)
    }
    await page.mouse.up()
    const line = await waitLine(page, uid, /^DRAGS=\d+ RESENT=\d$/, 5000)
    const m = /^DRAGS=(\d+) RESENT=(\d)$/.exec(line || '')
    check('(라 준비) 프로그램이 누름을 받고 모드를 다시 보냄', m?.[2] === '1', fmt(line))
    check('(라) 누른 채 모드가 다시 와도 끌기 움직임이 프로그램에 보고됨', Number(m?.[1] ?? 0) > 0, fmt(line))
    check('(라) 프로그램이 끝나면 마우스 모드가 꺼짐', !!(await waitFor(async () => (await termState(page, uid)).mouse === 'none', 3000)), fmt((await termState(page, uid)).mouse))
  }
}

// 13. 각자 닫음 자리 표시(주인 + 구역의 보기 단계 방문자)
async function gSeat() {
  const A = fx.A, V = fx.V
  const hash = await newBoard(A, '자리표시')
  await parkRoot(A, hash)
  const zone = await A.must('POST', `/boards/${hash}/zones`, { name: '공유', x: 0, y: 0, w: 3000, h: 2000 })
  await A.must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: V.uid, level: 10 }] })
  const cA = await newCtx(STATE.a)
  const cV = await newCtx(STATE.v)
  const pA = await newPage(cA, 'seat-A')
  const pV = await newPage(cV, 'seat-V')
  await gotoBoard(pA, hash, '0,0,0.6', 0)
  await gotoBoard(pV, hash, '0,0,0.6', 0)
  const end = await runScript(hash, 'quick', { x: 48, y: 48 })
  const sh = await runShell(hash, { x: 800, y: 48 })
  const inA = await waitFor(() => has(pA, `${S(end.cardId)} ${T(end.uid)} .xterm`), 10000)
  const inV = await waitFor(() => has(pV, `${S(end.cardId)} ${T(end.uid)} .xterm`), 10000)
  check('(준비) 구역 안에 놓인 터미널 카드가 주인·방문자 화면에 뜸', inA && inV)
  check('(준비) 끝난 터미널 칩 DONE(주인·방문자)', (await waitPill(pA, end.cardId, /^DONE$/, 8000)) && (await waitPill(pV, end.cardId, /^DONE$/, 8000)))
  const seat = (p) => p.locator(`[data-term-seat]`)
  // 스크립트 카드 제목 = 노드 이름(quick.sh). 방문자(보기 단계)는 노드를 못 읽어(404) 제목이 `노드 <id>`로 나온다
  const headA = ((await cardHead(pA, end.cardId).innerText().catch(() => '')) || '').replace(/\n/g, ' ')
  const headV = ((await waitFor(async () => { const t = ((await cardHead(pV, end.cardId).innerText().catch(() => '')) || '').replace(/\n/g, ' '); return t.includes('quick.sh') ? t : false }, 2500)) || (await cardHead(pV, end.cardId).innerText().catch(() => ''))).replace(/\n/g, ' ')
  check('(준비) 주인 화면의 스크립트 카드 제목 = 노드 이름(quick.sh)', headA.includes('quick.sh'), headA)
  check('방문자 화면의 스크립트 카드 제목도 노드 이름(quick.sh)', headV.includes('quick.sh'), headV, true)
  // 주인이 X
  FOCUS.page = pA
  await pA.locator(`${S(end.cardId)} [data-act="close"]`).click()
  check('끝난 터미널을 주인이 X = 주인 화면에서 카드가 빠짐', await waitFor(async () => !(await has(pA, `${S(end.cardId)} [data-card-kind="terminal"]`)), 5000))
  check('주인 화면에 자리 표시(data-term-seat)가 남음', await waitFor(async () => (await seat(pA).count()) === 1, 5000))
  if (process.env.SHOT) await pA.screenshot({ path: `${OUT}/f3-seat-look.png` }) // 모양을 눈으로 볼 때(SHOT=1)
  const txt = ((await seat(pA).first().innerText().catch(() => '')) || '').replace(/\n/g, ' ')
  check('자리 표시 글자에 "1명이 아직 봄"', txt.includes('1명이 아직 봄'), txt)
  check('방문자 화면에는 그 카드가 그대로 있음', await has(pV, `${S(end.cardId)} [data-card-kind="terminal"]`) && (await seat(pV).count()) === 0)
  // 다시 보기
  await pA.locator('[data-act="seat-show"]').click()
  check('seat-show(다시 보기) = 주인 화면에 카드가 다시 보이고 자리 표시는 사라짐', await waitFor(async () => (await has(pA, `${S(end.cardId)} [data-card-kind="terminal"]`)) && (await seat(pA).count()) === 0, 5000))
  check('다시 본 카드에 터미널 화면(.xterm)이 있음', await waitFor(() => has(pA, `${S(end.cardId)} ${T(end.uid)} .xterm`), 5000))
  // 다시 치우고 모두에게서 치우기
  await pA.locator(`${S(end.cardId)} [data-act="close"]`).click()
  await waitFor(async () => (await seat(pA).count()) === 1, 5000)
  await pA.locator('[data-act="seat-clear"]').click()
  check('seat-clear(모두에게서 치우기) = 주인 화면의 자리 표시도 사라짐', await waitFor(async () => (await seat(pA).count()) === 0 && !(await has(pA, S(end.cardId))), 5000))
  check('seat-clear = 방문자 화면에서도 카드가 사라짐', await waitFor(async () => !(await has(pV, S(end.cardId))), 6000))
  const gc = await getCard(A, end.cardId)
  check('서버: 그 카드가 삭제됨(404)', gc.status === 404, `${gc.status}`)

  // 방문자는 입력해도 PTY에 안 감 · 크기 가져오기 없음
  const inV2 = await waitFor(() => has(pV, `${S(sh.cardId)} ${T(sh.uid)} .xterm`), 10000)
  const inA2 = await waitShell(pA, sh)
  check('(준비) 구역 안 셸이 방문자·주인 화면에 뜸', inV2 && inA2)
  check('방문자 화면에는 크기 가져오기(take-size) 버튼이 없음', (await pV.locator(`${S(sh.cardId)} [data-act="take-size"]`).count()) === 0)
  FOCUS.page = pV
  await clickTerm(pV, sh.uid)
  await typeLine(pV, 'echo visitor-typed-$((1+1))')
  await sleep(1500)
  const onA = (await termLines(pA, sh.uid)) ?? []
  const onV = (await termLines(pV, sh.uid)) ?? []
  check('방문자가 친 글자가 PTY에 안 감(주인 화면에 안 나타남)', !onA.some((l) => l.includes('visitor-typed')), fmt(onA.filter(Boolean).slice(-3)))
  check('방문자가 친 글자가 셸로 안 가서 출력도 없음(방문자 화면)', !onV.some((l) => /^visitor-typed-2$/.test(l)), fmt(onV.filter(Boolean).slice(-3)))
  const sizeOf = await ownerOf(pV, sh.uid)
  check('방문자는 크기 주인이 아님', sizeOf === false)
  // 방문자 화면에는 PgUp·PgDn도 없음(조작 이상만)
  check('방문자 화면에는 PgUp·PgDn 버튼이 없음', (await pV.locator(`${S(sh.cardId)} [data-act="pgup"]`).count()) === 0)
  // 방문자 화면의 콘솔 오류(카드를 지운 뒤 카드 다시 읽기 404는 f2처럼 정상이라 제외). 스크립트 카드의 제목을 읽으려 /nodes/:id를 부르는데 보기 단계는 못 읽는다
  const vErr = ERR.filter((e) => e.who === 'seat-V' && !/\/api\/cards\/\d+$/.test(e.url))
  const titleV = await pV.locator(`${S(sh.cardId)} [data-card-head]`).first().innerText().catch(() => '')
  check('방문자 화면에 콘솔 오류 없음(카드 삭제 뒤 카드 다시 읽기 404 제외)', vErr.length === 0, vErr.slice(0, 3).map((e) => `${e.text.slice(0, 90)} ${e.url.replace(WEB_URL, '')}`).join(' | '))
}


// 14. 글꼴·글자 크기 고정(fix/term-font): 14px Cousine(앱에 내장). 값은 여기 직접 적음
const FONT_PX = 14
const FONT_FILE = /cousine[^/]*\.woff2?(\?|$)/i
const PHONE = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
const r3 = (n) => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n)
const firstFamily = (list) => String(list ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '')
const diffPct = (a, b) => (a > 0 && b > 0 ? (Math.abs(b - a) / a) * 100 : NaN)

// 터미널의 글꼴·칸·크기 값. w·h = .xterm-screen 화면 크기 / 탁자 배율(= 카드 안 실제 CSS px)
const fontInfo = (page, uid) =>
  page.evaluate((u) => {
    const h = window.__term.handleOf(u), t = h.term
    const view = [...document.querySelectorAll(`[data-term-uid="${u}"]`)].find((e) => e.getBoundingClientRect().width > 0)
    const r = view.querySelector('.xterm-screen').getBoundingClientRect()
    const k = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform).a
    const span = view.querySelector('.xterm-rows span')
    const cs = span ? getComputedStyle(span) : null
    const cell = t._core?._renderService?.dimensions?.css?.cell
    const p = h.fit.proposeDimensions()
    return {
      cols: t.cols, rows: t.rows, propose: p ? { cols: p.cols, rows: p.rows } : null,
      fam: t.options.fontFamily, size: t.options.fontSize, spanFam: cs?.fontFamily ?? null, spanSize: cs?.fontSize ?? null,
      scale: k, w: r.width / k, h: r.height / k, cw: cell?.width ?? null, ch: cell?.height ?? null,
      box: { sw: view.scrollWidth, cw: view.clientWidth, sh: view.scrollHeight, ch: view.clientHeight },
      owner: view.getAttribute('data-term-owner'), dpr: window.devicePixelRatio, html: getComputedStyle(document.documentElement).fontSize,
    }
  }, uid)
const loadedWeights = (page) =>
  page.evaluate(() => [...new Set([...document.fonts].filter((f) => /cousine/i.test(f.family) && f.status === 'loaded').map((f) => f.weight))].sort())
const waitCousine = (page) => waitFor(async () => (await loadedWeights(page)).length >= 2, 8000)
// 그 노드의 글자를 실제로 그린 글꼴(custom = 웹 글꼴, 시스템 글꼴 아님)
async function platformFonts(page, selector) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  await cdp.detach()
  return fonts.map((f) => ({ family: f.familyName, custom: f.isCustomFont, glyphs: f.glyphCount }))
}
const brief = (i) => ({ cols: i.cols, rows: i.rows, cell: [r3(i.cw), r3(i.ch)], screen: [r3(i.w), r3(i.h)], box: i.box, dpr: i.dpr, scale: r3(i.scale) })
async function emptyBoard(name, ctx, who) {
  const hash = await newBoard(fx.A, name)
  await parkRoot(fx.A, hash)
  const page = await newPage(ctx, who)
  await gotoBoard(page, hash, '0,0,1', 0)
  return { hash, page }
}

async function gFont() {
  // font1(글꼴 적용) + font2(앱 내장)
  let base = null
  {
    const ctx = await newCtx()
    const reqs = []
    ctx.on('request', (r) => reqs.push({ url: r.url(), type: r.resourceType() })) // 첫 로드 전부터 모음
    const { hash, page } = await emptyBoard('글꼴', ctx, 'font-1')
    const run = await runShell(hash)
    check('font1(준비): 셸 프롬프트가 뜸 + 이 탭이 크기 주인', (await waitShell(page, run)) && (await takeOwner(page, run)))
    await waitCousine(page)
    await sleep(FIT_WAIT + 400)
    const i = (base = await fontInfo(page, run.uid))
    const checked = await page.evaluate((px) => document.fonts.check(`${px}px Cousine`), FONT_PX)
    check("font1: document.fonts.check('14px Cousine') = true", checked === true, String(checked))
    const w = await loadedWeights(page)
    check('font1: Cousine FontFace가 실제로 loaded(400·700)', w.includes('400') && w.includes('700'), fmt(w))
    check('font1: .xterm-rows span의 font-family 첫 글꼴 = Cousine', firstFamily(i.spanFam) === 'Cousine', String(i.spanFam))
    check('font1: .xterm-rows span의 font-size = 14px', i.spanSize === `${FONT_PX}px` && i.size === FONT_PX, `span ${i.spanSize} / options ${i.size}`)
    const pf = await platformFonts(page, `${T(run.uid)} .xterm-rows span`)
    check('font1: 글자를 실제로 그린 글꼴 = Cousine 웹 글꼴(CDP)', pf.length === 1 && pf[0].family === 'Cousine' && pf[0].custom === true, fmt(pf))
    info(`font1 값: span ${i.spanFam} ${i.spanSize}, options ${i.fam} ${i.size}, 그린 글꼴 ${fmt(pf)}, loaded weight ${fmt(w)}, ${fmt(brief(i))}`)

    const origin = new URL(WEB_URL).origin
    const fontReqs = reqs.filter((r) => r.type === 'font' || /\.(woff2?|ttf|otf)(\?|$)/i.test(r.url))
    const cousine = fontReqs.filter((r) => FONT_FILE.test(r.url))
    const paths = cousine.map((r) => new URL(r.url).pathname)
    check('font2: Cousine woff2(400·700) 요청이 있음', paths.some((p) => /400[^/]*\.woff2$/.test(p)) && paths.some((p) => /700[^/]*\.woff2$/.test(p)), fmt(paths))
    const badFont = fontReqs.filter((r) => new URL(r.url).origin !== origin)
    check('font2: 글꼴 파일 요청이 모두 앱 주소(같은 origin)', fontReqs.length > 0 && badFont.length === 0, fmt(badFont.map((r) => r.url)))
    const external = reqs.filter((r) => /^(https?|wss?):/.test(r.url) && new URL(r.url).host !== new URL(WEB_URL).host)
    check('font2: 외부 주소 요청 없음(모든 요청)', external.length === 0, fmt(external.map((r) => r.url).slice(0, 5)))
    info(`font2 값: 전체 요청 ${reqs.length}건, 외부 ${external.length}건, 글꼴 요청 ${fontReqs.length}건(origin ${fmt([...new Set(fontReqs.map((r) => new URL(r.url).origin))])}), Cousine ${fmt(paths)}`)
  }

  // font3(html 글자 크기 무관)
  {
    const ctx = await newCtx()
    const { hash, page } = await emptyBoard('글꼴-html20', ctx, 'font-3')
    await page.evaluate(() => (document.documentElement.style.fontSize = '20px'))
    const run = await runShell(hash) // 바꾼 뒤에 새로 여는 터미널
    check('font3(준비): 셸 프롬프트가 뜸 + 이 탭이 크기 주인', (await waitShell(page, run)) && (await takeOwner(page, run)))
    await waitCousine(page)
    await sleep(FIT_WAIT + 400)
    const i = await fontInfo(page, run.uid)
    check('font3(통제): html 글자 크기가 20px로 바뀌어 있음', i.html === '20px', i.html)
    check('font3: 새로 연 터미널 글자 = 14px', i.size === FONT_PX && i.spanSize === `${FONT_PX}px`, `span ${i.spanSize} / options ${i.size}`)
    check('font3: 글자 칸 크기가 html 16px 때와 같음', !!base && near(i.cw, base.cw, 0.01) && near(i.ch, base.ch, 0.01), `${fmt([r3(base?.cw), r3(base?.ch)])} -> ${fmt([r3(i.cw), r3(i.ch)])}`)
    info(`font3 값: html ${i.html}, ${i.spanSize}, ${fmt(brief(i))} (html 16px 때 cols·rows ${base?.cols}x${base?.rows})`)
  }

  // font4(PC와 폰 같은 폭): 주인 = 데스크톱 창, 보기만 = 폰 흉내
  {
    const pc = await shellScene('글꼴-폭', { viewport: { width: 1440, height: 900 }, who: 'font-pc' })
    const { uid, cardId } = pc.run
    check('font4(준비): PC(1440x900) 셸 + 크기 주인', pc.ready && pc.owned)
    await waitCousine(pc.page)
    await sleep(FIT_WAIT + 600)
    const pctx = await browser.newContext({ ...PHONE, storageState: STATE.a })
    CTXS.push(pctx)
    const phone = await newPage(pctx, 'font-phone')
    await gotoBoard(phone, pc.hash, '0,0,0.45', 1) // 카드 전체가 360px 폭에 들어가는 배율
    const shown = (await waitFor(() => has(phone, `${S(cardId)} ${T(uid)} .xterm`), 10000)) && !!(await waitLine(phone, uid, PROMPT, 10000))
    check('font4(준비): 폰 흉내(360x740, dpr 3)에 같은 터미널이 뜸', shown)
    await waitCousine(phone)
    await runLine(pc.page, uid, `printf '%*s\\n' $((COLUMNS-1)) '' | tr ' ' W`) // 눈으로 볼 때 오른쪽 끝까지 찬 줄
    await sleep(1200)
    const a = await fontInfo(pc.page, uid)
    const b = await fontInfo(phone, uid)
    info(`font4 PC: ${fmt(brief(a))} owner=${a.owner} ${a.fam}`)
    info(`font4 폰: ${fmt(brief(b))} owner=${b.owner} ${b.fam}`)
    check('font4(통제): PC = 주인·dpr 1, 폰 = 보기만·dpr 3', a.owner === '1' && b.owner === '0' && a.dpr === 1 && b.dpr === 3, fmt([a.owner, a.dpr, b.owner, b.dpr]))
    check('font4: 두 쪽 cols·rows가 같음', a.cols === b.cols && a.rows === b.rows, `${a.cols}x${a.rows} / ${b.cols}x${b.rows}`)
    for (const [label, k] of [['.xterm-screen 폭', 'w'], ['.xterm-screen 높이', 'h'], ['글자 칸 폭', 'cw'], ['글자 칸 높이', 'ch']]) {
      const d = diffPct(a[k], b[k])
      check(`font4: ${label} 차이 1% 안쪽`, d <= 1, `PC ${r3(a[k])} / 폰 ${r3(b[k])} = ${r3(d)}%`)
      info(`font4 ${label}: PC ${r3(a[k])} / 폰 ${r3(b[k])} (차이 ${r3(d)}%)`)
    }
    check('font4: 폰 터미널 상자에 가로 스크롤 없음', b.box.sw <= b.box.cw, `scrollWidth ${b.box.sw} / clientWidth ${b.box.cw}`)
    check('font4: 폰 터미널 상자에 세로 스크롤 없음', b.box.sh <= b.box.ch, `scrollHeight ${b.box.sh} / clientHeight ${b.box.ch}`)
    await pc.page.screenshot({ path: `${OUT}/f3-font-pc.png` }).catch(() => {})
    await phone.screenshot({ path: `${OUT}/f3-font-phone.png` }).catch(() => {})
  }

  // font5(받은 뒤 다시 맞춤): 글꼴 요청을 붙잡아 두고 터미널을 연 뒤 놓아 줌.
  // 이 PC의 대체 글꼴 courier는 Cousine과 폭이 비슷할 수 있어, 대체 글꼴을 130%로 키운 대조 실행을 하나 더 한다(다시 맞추지 않으면 FAIL)
  for (const inflate of [false, true]) {
    const tag = inflate ? 'font5-대조(대체 글꼴 130%)' : 'font5'
    const ctx = await newCtx()
    let release, firstAt = 0
    const gate = new Promise((resolve) => (release = resolve))
    await ctx.route(FONT_FILE, async (route) => {
      firstAt ||= Date.now()
      await gate
      await route.continue().catch(() => {})
    })
    const { hash, page } = await emptyBoard(`글꼴-늦음${inflate ? '-대조' : ''}`, ctx, tag)
    if (inflate) {
      await page.evaluate(async () => {
        const face = new FontFace('courier', "local('DejaVu Sans Mono')", { sizeAdjust: '130%' })
        document.fonts.add(face)
        await face.load()
      })
    }
    const run = await runShell(hash)
    const ready = (await waitShell(page, run)) && (await takeOwner(page, run))
    check(`${tag}(준비): 글꼴이 안 온 채 셸 + 크기 주인`, ready)
    await sleep(FIT_WAIT + 500)
    const b = await fontInfo(page, run.uid)
    const pb = await procOf(page, run.uid)
    check(`${tag}(통제): 받기 전 = Cousine 미로드 + xterm 대체 글꼴`, firstAt > 0 && (await loadedWeights(page)).length === 0 && firstFamily(b.fam) !== 'Cousine', `요청 ${firstAt > 0} / ${b.fam}`)
    const waited = firstAt ? Date.now() - firstAt : 0
    release()
    check(`${tag}: 받은 뒤 xterm fontFamily가 Cousine으로 바뀜`, !!(await waitFor(async () => firstFamily((await fontInfo(page, run.uid)).fam) === 'Cousine', 8000)))
    await sleep(FIT_WAIT + 800)
    const a = await fontInfo(page, run.uid)
    const pa = await procOf(page, run.uid)
    info(`${tag} 전: ${b.cols}x${b.rows} 칸 ${fmt([r3(b.cw), r3(b.ch)])} propose ${fmt(b.propose)} 서버 ${pb?.cols}x${pb?.rows} (글꼴 지연 ${waited}ms)`)
    info(`${tag} 후: ${a.cols}x${a.rows} 칸 ${fmt([r3(a.cw), r3(a.ch)])} propose ${fmt(a.propose)} 서버 ${pa?.cols}x${pa?.rows} 상자 ${fmt(a.box)}`)
    check(`${tag}: 받은 뒤 칸 = Cousine 14px 칸(미리 받은 화면과 같음)`, !!base && near(a.cw, base.cw, 0.01) && near(a.ch, base.ch, 0.01), `${fmt([r3(a.cw), r3(a.ch)])} / ${fmt([r3(base?.cw), r3(base?.ch)])}`)
    check(`${tag}: 받은 뒤 cols·rows = fit.proposeDimensions()`, a.propose?.cols === a.cols && a.propose?.rows === a.rows, `${a.cols}x${a.rows} / ${fmt(a.propose)}`)
    check(`${tag}: 서버 PTY 크기 = 화면 cols·rows`, pa?.cols === a.cols && pa?.rows === a.rows, `서버 ${pa?.cols}x${pa?.rows} / 화면 ${a.cols}x${a.rows}`)
    await runLine(page, run.uid, 'stty size')
    const line = await waitLine(page, run.uid, /^\d+ \d+$/, 5000)
    check(`${tag}: stty size = 화면 rows cols`, line === `${a.rows} ${a.cols}`, `stty ${line} / 화면 ${a.rows} ${a.cols}`)
    if (inflate) check(`${tag}(통제): 대체 글꼴 칸이 더 컸고 받은 뒤 cols가 늘어남`, b.cw > a.cw * 1.15 && a.cols > b.cols, `칸 폭 ${r3(b.cw)} -> ${r3(a.cw)}, cols ${b.cols} -> ${a.cols}`)
  }
}


// 오류(모든 묶음이 끝난 뒤, 모은 콘솔 오류·5xx)
const OKERR = [
  ['로그인 전 세션 401', (e) => e.url.endsWith('/api/users/session') && /\b401\b/.test(e.text)],
  ['카드 지운 뒤 카드 다시 읽기 404', (e) => /\/api\/cards\/\d+$/.test(e.url) && /\b(404|403)\b/.test(e.text)],
  ['방문자(보기 단계)의 노드 이름 읽기 404 — seat 묶음에서 따로 판정', (e) => e.who === 'seat-V' && /\/api\/nodes\/\d+$/.test(e.url) && /\b(404|403)\b/.test(e.text)],
  ['시험이 일부러 끊은 소켓', (e) => e.who === 'rec' && (/WebSocket/i.test(e.text) || /ERR_INTERNET_DISCONNECTED/.test(e.text))],
]
function isOkErr(e) {
  return OKERR.some(([, f]) => f(e))
}
function gError() {
  const skipped = {}, unexpected = []
  for (const e of ERR) {
    const hit = OKERR.find(([, f]) => f(e))
    if (hit) skipped[hit[0]] = (skipped[hit[0]] ?? 0) + 1
    else unexpected.push(e)
  }
  check('콘솔 오류 없음(전 묶음)', unexpected.length === 0, unexpected.slice(0, 5).map((e) => `[${e.group}/${e.who}] ${e.text.slice(0, 140)} ${e.url}`).join('\n    '))
  info('거른 콘솔 오류: ' + (Object.entries(skipped).map(([k, n]) => `${k} ${n}건`).join(', ') || '없음'))
  const five = [...FIVE, ...env.serverErrors]
  check('서버 5xx 없음(브라우저·시험 API 호출 모두)', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
}

// =============== 실행 ===============
const GROUPS = [
  ['open', '터미널 카드 열기', gOpen],
  ['io', '입력·출력', gIo],
  ['restore', '새로고침 복원', gRestore],
  ['reconnect', '재연결', gReconnect],
  ['owner', '크기 주인', gOwner],
  ['scale', '탁자 배율', gScale],
  ['wheel', '휠', gWheel],
  ['drag', '끌기', gDrag],
  ['resize', '카드 크기 조절', gResize],
  ['close', '닫기', gClose],
  ['keys', '단축키', gKeys],
  ['copy', '복사', gCopy],
  ['seat', '자리 표시', gSeat],
  ['font', '글꼴·글자 크기 고정', gFont],
]
const wanted = (k) => ONLY.length === 0 || ONLY.includes(k)

const hard = setTimeout(async () => {
  console.log('시간 초과(10분) — 중단하고 정리')
  await env?.stop().catch(() => {})
  process.exit(2)
}, 10 * 60_000)
hard.unref()

try {
  env = await startEnv()
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (${WEB_URL}) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const A = await env.makeUser('f3chk-a') // 첫 회원(관리자)
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await A.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  const V = await env.makeUser('f3chk-v')
  const inst = await env.startWorker(A)
  fx = { A, V, inst }
  console.log(`worker pid ${env.workerPid} 접속: 장비 f3-chk`)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄 + 계정별 로그인 쿠키를 받아 둠
  for (const [key, name] of [['a', 'f3chk-a'], ['v', 'f3chk-v']]) {
    const wctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const warm = await wctx.newPage()
    await warm.goto(WEB_URL + '/login')
    await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
    await sleep(key === 'a' ? 1500 : 300)
    if (key === 'a') {
      await warm.reload()
      await warm.waitForSelector('input[name=identification]')
      await sleep(500)
    }
    await loginUI(warm, name)
    STATE[key] = await wctx.storageState()
    await wctx.close()
  }

  // 실행 탭: 계정 A로 로그인한 채 기본 탁자만 보며 실행 요청을 보낸다(끝까지 열어 둠)
  const rctx = await browser.newContext({ viewport: { width: 800, height: 600 }, storageState: STATE.a })
  fx.runner = await rctx.newPage()
  fx.runner.on('console', (m) => m.type() === 'error' && ERR.push({ who: 'runner', group: GROUP, text: m.text(), url: m.location().url }))
  await fx.runner.goto(WEB_URL + '/')
  await fx.runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => tabIdOf(fx.runner), 8000)

  for (const [key, label, fn] of GROUPS) {
    if (!wanted(key)) continue
    GROUP = key
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await Promise.all(shots)
    shots.length = 0
    for (const c of CTXS.splice(0)) await c.close().catch(() => {})
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }
  GROUP = 'error'
  console.log('\n=== error (오류) ===')
  gError()
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite 가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(시험 흔들림 원인 후보)`)
} catch (e) {
  GROUP = 'setup'
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await Promise.all(shots)
  for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  await browser?.close().catch(() => {})
  await env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${r.filter((x) => x.status === 'PASS').length} | ${r.filter((x) => x.status === 'FAIL').length} | ${r.filter((x) => x.status === 'SKIP').length}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${results.filter((r) => r.status === 'PASS').length} · 실패 ${fails.length} · 건너뜀 ${results.filter((r) => r.status === 'SKIP').length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note : ''}`)
if (env?.leftPids?.length) console.log(`남은 프로세스: ${env.leftPids.join(',')}`)
console.log(`스크린샷: ${OUT}/f3-*.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
