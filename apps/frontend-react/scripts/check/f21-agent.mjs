// F21 시험: 에이전트(터미널 간 통신) 화면 — 카드 머리 로봇 단추·상태·창, 질문, 열기, 입력 섞임, 공유, 좁은 카드·폰. 약속 = vault REF-agent-mcp.md
// 격리 환경(f4-env: 임시 DB + supervisor 5071 + 시험용 worker f4-chk + vite 5072). 개발 서버·개발 DB는 안 건드림. AI 노릇은 셸의 토큰으로 /api/mcp를 직접 부른다(토큰 값은 출력하지 않음).
// 실행: node scripts/check/f21-agent.mjs     환경변수: ONLY=access,state,ask,log,open,mix,share,small,phone  SUPERVISOR_PORT·WEB_PORT·F4_DB KEEP=1
// 결과: PASS/FAIL + FIND(설계상 위험을 재현한 것이 있으면 적음, 실패로 세지 않음). 스크린샷 = out/f21/
import { chromium } from 'playwright-core'
import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 순서 의존: f2-env·f4-env는 import 때 환경 변수를 읽음 -> 값을 먼저 넣고 동적으로 불러온다
process.env.F4_DB ||= 'nexus_f21agent_tmp'
process.env.SUPERVISOR_PORT ||= '5071'
process.env.WEB_PORT ||= '5072'
const { MAIN, PW, SUPERVISOR_URL, WEB_URL, mkNode, startEnv } = await import('./f4-env.mjs')

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f21')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) rmSync(join(OUT, f))
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const want = (g) => !ONLY.length || ONLY.includes(g)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const J = (v) => JSON.stringify(v)
const T0 = Date.now()

// ===== 결과 =====
const results = []
const finds = []
const store = new AsyncLocalStorage() // 묶음마다 { group, ctxs, focus, pending }
const cur = () => store.getStore() ?? { group: 'main', ctxs: [], focus: null, pending: [] }
let shotN = 0
function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : J(note)
  const { group, focus, pending } = cur()
  results.push({ group, name, ok: !!ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${group}] ${name}${!ok && text ? '  -- ' + text.slice(0, 500) : ''}`)
  if (!ok && focus && !focus.isClosed()) pending.push(focus.screenshot({ path: `${OUT}/fail-${group}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
const find = (text) => (finds.push(`[${cur().group}] ${text}`), console.log(`FIND  [${cur().group}] ${text}`))
const info = (text) => console.log(`NOTE  [${cur().group}] ${text}`)
const shot = (page, name, opts) => page.screenshot({ path: `${OUT}/${name}.png`, ...opts }).catch(() => {})

async function waitFor(fn, ms = 6000, every = 100) {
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
    await sleep(every)
  }
}

// ===== MCP(AI 노릇) =====
let rpcId = 0
async function tool(token, name, args = {}) {
  const r = await fetch(SUPERVISOR_URL + '/api/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` },
    body: J({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }),
    signal: AbortSignal.timeout(70000),
  })
  const body = await r.text()
  let res
  try {
    res = JSON.parse(body).result
  } catch {}
  if (!res) return { ok: false, text: `${r.status} ${body.slice(0, 200)}` }
  return { ok: !res.isError, text: res.content.map((c) => c.text).join('\n') }
}

// ===== 화면 도우미 =====
let env, browser, A, V, inst, folder, runner
const STATE = {}
const ERR = []
const FIVE = []
const PC = { width: 1600, height: 1000 }

async function newCtx({ state = STATE.a, viewport = PC, phone = false, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport, storageState: state, colorScheme: scheme, locale: 'ko-KR', ...(phone && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }) })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(WEB_URL).origin })
  cur().ctxs.push(ctx)
  return ctx
}
async function newPage(ctx, who) {
  const page = await ctx.newPage()
  page.setDefaultTimeout(10000)
  const g = cur()
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const url = m.location().url ?? ''
    if (url.endsWith('/api/users/session') && m.text().includes('401')) return
    ERR.push({ who, group: g.group, text: `${m.text().slice(0, 200)} ${url.replace(WEB_URL, '')}` })
  })
  page.on('pageerror', (e) => ERR.push({ who, group: g.group, text: 'pageerror: ' + e.message }))
  page.on('response', (r) => {
    if (r.status() >= 500 && r.url().includes('/api/')) FIVE.push(`${who} ${r.request().method()} ${r.url().replace(WEB_URL, '')} ${r.status()}`)
  })
  g.focus = page
  return page
}
async function loginUI(page, name) {
  await page.goto(WEB_URL + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 30000 })
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
}
async function go(page, hash, ids = [], cam = '0,0,1') {
  cur().focus = page
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of ids) await page.waitForSelector(`${item(id)} .xterm`, { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await sleep(500)
}

const item = (id) => `[data-board-item="${id}"]`
const robot = (page, id) => page.locator(`${item(id)} [data-act="agent"]`)
const label = (page, id) => page.locator(`${item(id)} [data-agent-label]`)
// 머리의 AI 표시 상태: '' | read | write | ask. 없으면 null
const stateOf = (page, id) =>
  page.evaluate((s) => document.querySelector(`${s} [data-agent-state]`)?.getAttribute('data-agent-state') ?? null, item(id))
const waitState = (page, id, v, ms = 4000) => waitFor(async () => (await stateOf(page, id)) === v, ms, 50)
const headText = async (page, id) => ((await page.locator(`${item(id)} [data-card-head]`).first().innerText()) || '').replace(/\s+/g, ' ')
const accessOf = (page, id) => robot(page, id).getAttribute('data-agent-access')
const panel = (page) => page.locator('[data-agent-panel]')
async function openPanel(page, id, touch = false) {
  if (touch) await robot(page, id).tap()
  else await robot(page, id).click()
  await panel(page).waitFor()
  await waitFor(async () => !(await panel(page).innerText()).includes('불러오는 중'), 4000)
  await sleep(350) // 펼침 전환
}
async function closePanel(page) {
  await page.keyboard.press('Escape')
  await waitFor(async () => (await panel(page).count()) === 0, 4000)
}
// 창이 화면 안에 다 들어오고 안의 글자·단추가 잘리지 않았나
const panelBox = (page) =>
  page.evaluate(() => {
    const p = document.querySelector('[role=dialog][aria-label="다른 터미널 허용"]')
    const r = p.getBoundingClientRect()
    const cut = [...p.querySelectorAll('[data-agent-set],[data-agent-go]')]
      .filter((e) => e.getBoundingClientRect().right > r.right + 0.5 || e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.textContent)
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, vw: innerWidth, vh: innerHeight, cut }
  })
const inView = (b) => b.l >= 0 && b.t >= 0 && b.r <= b.vw + 0.5 && b.b <= b.vh + 0.5
// 머리 띠 단추가 카드 밖으로 잘리거나 서로 덮이지 않았나
const headBox = (page, id) =>
  page.evaluate((s) => {
    const card = document.querySelector(s).getBoundingClientRect()
    const head = document.querySelector(`${s} [data-card-head]`)
    const btns = [...head.querySelectorAll('button, [data-agent-label]')].filter((e) => e.getBoundingClientRect().width > 0)
    const bad = btns
      .filter((e) => {
        const r = e.getBoundingClientRect()
        if (r.right > card.right + 0.5 || r.left < card.left - 0.5) return true
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return !(hit && (e === hit || e.contains(hit)))
      })
      .map((e) => e.getAttribute('data-act') ?? e.textContent)
    return { n: btns.length, bad, w: card.width, word: [...head.querySelectorAll('[data-agent-word]')].some((e) => e.getBoundingClientRect().width > 0) }
  }, item(id))

const lines = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return []
    const b = t.buffer.active
    return Array.from({ length: b.length }, (_, i) => b.getLine(i)?.translateToString(true) ?? '')
  }, uid)
const waitLine = (page, uid, re, ms = 6000) => waitFor(async () => (await lines(page, uid)).find((l) => re.test(l)), ms)
async function clickTerm(page, t) {
  const b = await page.locator(`${item(t.card)} .xterm-screen`).first().boundingBox()
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.8)
  await sleep(150)
}
async function takeSize(page, t) {
  const btn = page.locator(`${item(t.card)} [data-act="take-size"]`)
  if (await waitFor(async () => (await btn.count()) > 0, 2500)) await btn.click()
  await sleep(500)
}

// 머리의 제목: 말줄임이 걸린 상자의 보이는 폭 / 글 전체 폭
const titleBox = (page, id, text) =>
  page.locator(`${item(id)} [data-card-head]`).getByText(text).first().evaluate((e) => {
    let b = e
    while (b.parentElement && getComputedStyle(b).textOverflow !== 'ellipsis') b = b.parentElement
    return { shown: b.clientWidth, full: b.scrollWidth }
  })

// ===== 준비 =====
const getCard = async (id) => (await A.must('GET', `/cards/${id}`))
const newBoard = async (name) => {
  const hash = (await A.must('POST', '/boards', { name })).hash
  const root = (await A.must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await A.must('PATCH', `/cards/${root.id}`, { x: -6000, y: -6000 })
  return hash
}
// 셸 = 토큰을 파일에 남기는 스크립트 노드. 실행은 탁자를 안 보는 실행 탭(runner)이 함
async function mkTerm(hash, name, at) {
  const out = join(env.fx, `${name}.tok`)
  const nodeId = await mkNode(A, 'SCRIPT', `${name}.sh`, { parent: folder, content: `#!/bin/bash\numask 077\nprintf %s "$NEXUS_AGENT_TOKEN" > ${out}.t; mv ${out}.t ${out}\nexport PS1="${name}> "\nexec bash --norc -i\n` })
  const r = await runner.evaluate(async (body) => {
    const res = await fetch('/api/processes/exec', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }, { nodeId, authKey: inst, type: 'EXEC', place: { hash, at } })
  if (r.status !== 200) throw new Error(`실행 실패 ${r.status} ${J(r.body).slice(0, 200)}`)
  if (!(await waitFor(() => existsSync(out), 10000))) throw new Error('토큰 파일이 안 생김')
  return { name, card: r.body.card.id, uid: r.body.process.uid, token: readFileSync(out, 'utf8') }
}
// 탁자 하나에 셸 둘(a 왼쪽, b 오른쪽) + 보는 탭. b·a 크기는 첫 탭이 가져감
async function scene(name, { pages = 1 } = {}) {
  const hash = await newBoard(name)
  const a = await mkTerm(hash, `${name}-a`, { x: 40, y: 56 })
  const b = await mkTerm(hash, `${name}-b`, { x: 800, y: 56 })
  const ctx = await newCtx()
  const ps = []
  for (let i = 0; i < pages; i++) {
    const p = await newPage(ctx, `${name}-${i + 1}`)
    await go(p, hash, [a.card, b.card])
    ps.push(p)
  }
  await takeSize(ps[0], a)
  await takeSize(ps[0], b)
  await waitLine(ps[0], a.uid, /> /)
  await waitLine(ps[0], b.uid, /> /)
  return { hash, ctx, p: ps[0], p2: ps[1], a, b }
}
async function group(name, fn) {
  if (!want(name)) return
  const g = { group: name, ctxs: [], focus: null, pending: [] }
  await store.run(g, async () => {
    const t = Date.now()
    try {
      await fn()
    } catch (e) {
      check('(예외 없음)', false, String(e?.stack ?? e).split('\n').slice(0, 4).join(' / '))
    }
    await Promise.all(g.pending)
    for (const c of g.ctxs) await c.close().catch(() => {})
    info(`${((Date.now() - t) / 1000).toFixed(1)}초`)
  })
}

// ===== 1. 허용 값(단추·창) =====
async function gAccess() {
  const { p, p2, a, b } = await scene('acc', { pages: 2 })
  check('로봇 단추 기본 = 읽기(두 카드·두 탭)', (await accessOf(p, a.card)) === 'read' && (await accessOf(p, b.card)) === 'read' && (await accessOf(p2, b.card)) === 'read')
  check('쉬는 중 = 상태 없음', (await stateOf(p, b.card)) === '')
  await clickTerm(p, b)
  await openPanel(p, b.card)
  await p.locator('[data-agent-set="block"]').click()
  check('창에서 막기 -> 서버 값', await waitFor(async () => (await getCard(b.card)).agentAccess === 'block'))
  check('내 탭 단추 = 막기', await waitFor(async () => (await accessOf(p, b.card)) === 'block'))
  check('다른 탭에도 반영(새로고침 없이)', await waitFor(async () => (await accessOf(p2, b.card)) === 'block'))
  let r = await tool(a.token, 'read_terminal', { terminal: b.card })
  check('막으면 AI 읽기 거절', !r.ok && r.text.includes('막아'), r.text)
  await p.locator('[data-agent-set="write"]').click()
  check('읽기+쓰기 -> 서버·다른 탭', await waitFor(async () => (await getCard(b.card)).agentAccess === 'write' && (await accessOf(p2, b.card)) === 'write'))
  check('읽기+쓰기 경고 글', (await panel(p).innerText()).includes('명령을 실행할 수 있게'))
  await shot(p, '01-panel-write')
  await closePanel(p)
  await p.keyboard.type('echo back-$((1+1))')
  await p.keyboard.press('Enter')
  check('창을 닫으면 키 입력이 그 터미널로 돌아감', !!(await waitLine(p, b.uid, /^back-2$/, 4000)), (await lines(p, b.uid)).filter(Boolean).slice(-3))
  await openPanel(p, b.card)
  await p.mouse.click(1550, 980)
  check('바깥을 누르면 창이 닫힘', await waitFor(async () => (await panel(p).count()) === 0, 3000))
}

// ===== 2. 읽는 중·입력 중 =====
async function gState() {
  const { p, p2, a, b } = await scene('st', { pages: 2 })
  await A.must('PUT', `/cards/${b.card}/agent`, { access: 'write' })
  let t = Date.now()
  await tool(a.token, 'read_terminal', { terminal: b.card })
  check('읽으면 "읽는 중"(두 탭)', (await waitState(p, b.card, 'read')) && (await waitState(p2, b.card, 'read')) && (await headText(p, b.card)).includes('읽는 중'), await headText(p, b.card))
  check('읽는 쪽 카드에는 표시 없음', (await stateOf(p, a.card)) === '')
  await shot(p, '02-state-read')
  const off = await waitState(p, b.card, '', 6000)
  const readFor = (Date.now() - t) / 1000
  check('3초쯤 뒤 꺼짐', off && readFor > 2.4 && readFor < 4.6, `${readFor.toFixed(1)}초`)

  // 기다리는 7초 동안 끊기지 않고 "읽는 중"
  const waiting = tool(a.token, 'wait_terminal', { terminal: b.card, text: '안-나올-글자', timeout_seconds: 7 })
  await waitState(p, b.card, 'read')
  const seen = []
  const end = Date.now() + 6500
  while (Date.now() < end) (seen.push(await stateOf(p, b.card)), await sleep(100))
  await waiting
  check('wait_terminal 동안 "읽는 중"이 깜빡이지 않음', seen.every((s) => s === 'read'), `${seen.filter((s) => s !== 'read').length}/${seen.length}번 꺼짐`)
  await waitState(p, b.card, '', 5000)

  t = Date.now()
  const sent = await tool(a.token, 'send_input', { terminal: b.card, text: 'echo ag-$((3+4))' })
  check('입력하면 "입력 중"(두 탭)', sent.ok && (await waitState(p, b.card, 'write')) && (await waitState(p2, b.card, 'write')) && (await headText(p, b.card)).includes('입력 중'), sent.text)
  await shot(p, '03-state-write')
  check('AI 입력이 화면에 나옴', !!(await waitLine(p, b.uid, /^ag-7$/)))
  const offW = await waitState(p, b.card, '', 6000)
  const writeFor = (Date.now() - t) / 1000
  check('3초쯤 뒤 꺼짐(입력 중)', offW && writeFor > 2.4 && writeFor < 4.8, `${writeFor.toFixed(1)}초`)
}

// ===== 3. 질문 =====
async function gAsk() {
  const { p, p2, a, b, hash } = await scene('ask', { pages: 2 })
  const ask = () => tool(b.token, 'report', { status: 'question', text: '왼쪽과 오른쪽 중 어느 쪽으로 할까요?' })
  let r = await ask()
  check('report(question) -> "질문"(두 탭)', r.ok && (await waitState(p, b.card, 'ask')) && (await waitState(p2, b.card, 'ask')) && (await headText(p, b.card)).includes('질문'), r.text)
  await sleep(3800)
  check('3초가 지나도 질문이 남음', (await stateOf(p, b.card)) === 'ask')
  await tool(a.token, 'read_terminal', { terminal: b.card })
  await sleep(300)
  check('AI가 읽어도 "읽는 중"이 질문을 덮지 않음', (await stateOf(p, b.card)) === 'ask')
  await shot(p, '04-state-ask')
  await p.reload()
  await p.waitForSelector(`${item(b.card)} .xterm`, { state: 'attached', timeout: 15000 })
  check('새로고침해도 질문이 보임', await waitState(p, b.card, 'ask', 5000), await stateOf(p, b.card))
  await sleep(500)
  await clickTerm(p, b)
  await p.keyboard.type('echo right')
  await sleep(400)
  check('Enter 전에는 질문이 남음', (await stateOf(p, b.card)) === 'ask')
  await p.keyboard.press('Enter')
  check('답하고 Enter -> 질문 꺼짐(두 탭)', (await waitState(p, b.card, '', 3000)) && (await waitState(p2, b.card, '', 3000)), [await stateOf(p, b.card), await stateOf(p2, b.card)])
  await p.reload()
  await p.waitForSelector(`${item(b.card)} .xterm`, { state: 'attached', timeout: 15000 })
  await sleep(500)
  check('답한 뒤 새로고침해도 질문 없음', (await stateOf(p, b.card)) === '')

  await ask()
  await waitState(p, b.card, 'ask')
  await tool(b.token, 'report', { status: 'done', text: '끝' })
  check('다음 보고(done)가 오면 질문 꺼짐', await waitState(p, b.card, '', 3000))

  // 여러 줄을 붙여넣기만 하고 제출하지 않음
  await ask()
  await waitState(p, b.card, 'ask')
  await clickTerm(p, b)
  await p.evaluate(() => navigator.clipboard.writeText('first line\nsecond line'))
  await p.keyboard.press('Control+V')
  const pasted = await waitLine(p, b.uid, /second line/, 4000)
  await sleep(500)
  check('여러 줄을 붙여넣기만 하면 질문이 남음', !!pasted && (await stateOf(p, b.card)) === 'ask', [!!pasted, await stateOf(p, b.card)])
  await p.keyboard.press('Enter')
  check('붙여넣고 Enter -> 질문 꺼짐', await waitState(p, b.card, '', 3000))
  void hash
}

// ===== 4. 최근 한 일 · 카드로 가기 =====
async function gLog() {
  const { p, a, b } = await scene('log')
  await A.must('PUT', `/cards/${b.card}/agent`, { access: 'write' })
  await openPanel(p, b.card)
  check('기록 없음 = "아직 없습니다"', (await panel(p).innerText()).includes('아직 없습니다'))
  await closePanel(p)
  await tool(b.token, 'list_terminals') // 맡을 AI가 도구에 붙음
  await tool(a.token, 'read_terminal', { terminal: b.card })
  await tool(a.token, 'send_input', { terminal: b.card, text: 'echo 빌드를 돌리고 실패한 시험 이름만 알려 주세요', ask_report: true })
  await tool(b.token, 'report', { status: 'question', text: '어느 폴더에서 돌릴까요? apps/core 와 apps/frontend-react 중에 골라 주세요' })
  await tool(a.token, 'wait_terminal', { terminal: b.card, idle_seconds: 1, timeout_seconds: 8 })
  await openPanel(p, b.card)
  const groups = await panel(p).locator('[data-agent-from]').evaluateAll((els) =>
    els.map((g) => ({ from: g.getAttribute('data-agent-from'), head: g.firstElementChild.innerText.replace(/\s+/g, ' '), rows: [...g.querySelectorAll('[data-agent-log]')].map((r) => r.innerText.replace(/\s+/g, ' ')) })),
  )
  info('창 내용(새것부터): ' + J(groups.map((g) => ({ head: g.head, rows: g.rows.map((r) => r.slice(0, 60)) }))))
  const kinds = await panel(p).locator('[data-agent-log]').evaluateAll((els) => els.map((e) => e.getAttribute('data-agent-log')))
  check('읽기·입력·보고가 모두 나옴', ['read', 'write', 'report'].every((k) => kinds.includes(k)), kinds)
  const mine = groups.find((g) => g.from === b.uid)
  const theirs = groups.find((g) => g.from === a.uid)
  check('부른 터미널 묶음 = "○○의 AI [카드로 가기]"', !!theirs && theirs.head.includes(`${a.name}.sh의 AI`) && theirs.head.includes('카드로 가기'), theirs?.head)
  check('자기 보고 = "이 터미널의 AI" 묶음(카드로 가기 없음)', !!mine && mine.head.includes('이 터미널의 AI') && !mine.head.includes('카드로 가기') && mine.rows.some((r) => r.includes('보고: 질문')), mine)
  const box = await panelBox(p)
  check('창이 화면 안', inView(box) && !box.cut.length, box)
  const row = panel(p).locator('[data-agent-log="report"]').first()
  const h0 = (await row.boundingBox()).height
  await row.click()
  const long = await row.evaluate((e) => ({ open: e.getAttribute('aria-expanded'), cut: [...e.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1), text: e.innerText }))
  check('기록 줄을 누르면 전문이 펼쳐짐', long.open === 'true' && !long.cut && long.text.includes('중에 골라 주세요') && (await row.boundingBox()).height > h0 * 1.8, long)
  await shot(p, '05-panel-log')
  await row.click()
  check('다시 누르면 접힘', (await row.boundingBox()).height === h0)
  await panel(p).locator(`[data-agent-go="${a.card}"]`).first().click()
  await waitFor(async () => (await panel(p).count()) === 0, 3000)
  await sleep(900)
  await p.keyboard.type('echo went-$((2+2))')
  await p.keyboard.press('Enter')
  check('카드로 가기 뒤 키 입력이 그 터미널로', !!(await waitLine(p, a.uid, /^went-4$/, 4000)), (await lines(p, a.uid)).filter(Boolean).slice(-3))
}

// ===== 5. 터미널 열기 =====
async function gOpen() {
  const { p, p2, a, b, hash } = await scene('op', { pages: 2 })
  const t = Date.now()
  const r = await tool(a.token, 'open_terminal', { folder: env.fx, name: '일꾼' })
  const id = Number(r.text.match(/터미널 (\d+)을/)?.[1])
  check('open_terminal 성공', r.ok && !!id, r.text)
  info(`열기 응답까지 ${((Date.now() - t) / 1000).toFixed(1)}초`)
  const there = await waitFor(async () => (await p.locator(`${item(id)} .xterm`).count()) > 0 && (await p2.locator(`${item(id)} .xterm`).count()) > 0, 8000)
  check('새로고침 없이 두 탭에 카드가 나타남', there)
  const card = await getCard(id)
  const all = (await A.must('GET', `/boards/${hash}`)).cards
  const hit = all.filter((c) => c.id !== id && c.x < card.x + card.w && card.x < c.x + c.w && c.y < card.y + card.h && card.y < c.y + c.h)
  const src = await getCard(a.card)
  check('부른 카드 옆 · 다른 카드와 안 겹침', !hit.length && Math.hypot(card.x - src.x, card.y - src.y) < 1600, { card: [card.x, card.y, card.w, card.h], src: [src.x, src.y], hit: hit.map((c) => c.id) })
  const head = await headText(p, id)
  check('이름 "일꾼" · "AI가 엶" 표시', head.includes('일꾼') && head.includes('AI가 엶'), head)
  check('연 카드의 로봇 단추 = 읽기+쓰기', (await accessOf(p, id)) === 'write')
  await sleep(1200)
  const uid = card.processUid
  const fit = (page) =>
    page.evaluate(([s, u]) => {
      const view = document.querySelector(`${s} [data-term-uid="${u}"]`)
      const scr = view.querySelector('.xterm-screen').getBoundingClientRect()
      const box = view.getBoundingClientRect()
      const t = window.__term.handleOf(u).term
      return { owner: view.getAttribute('data-term-owner'), cols: t.cols, rows: t.rows, sw: scr.width, sh: scr.height, bw: box.width, bh: box.height, pty: window.__term.store.get().procs[u] }
    }, [item(id), uid])
  const f = [await fit(p), await fit(p2)]
  const own = f.find((x) => x.owner === '1')
  info(`새 카드 화면: ${J(f.map((x) => ({ owner: x.owner, cols: x.cols, rows: x.rows, screen: [Math.round(x.sw), Math.round(x.sh)], box: [Math.round(x.bw), Math.round(x.bh)], pty: [x.pty?.cols, x.pty?.rows] })))}`)
  check('보는 탭 하나가 크기 주인', f.filter((x) => x.owner === '1').length === 1)
  check('화면이 카드 크기에 맞게 그려짐', !!own && own.sw <= own.bw + 1 && own.sw > own.bw * 0.9 && own.sh <= own.bh + 1 && own.sh > own.bh * 0.85 && own.pty.cols === own.cols, own)
  const user = f[0].owner === '1' ? p : p2
  await user.bringToFront()
  await clickTerm(user, { card: id })
  await user.keyboard.type('echo typed-$((5+5)); pwd')
  await user.keyboard.press('Enter')
  check('사용자가 연 카드에 입력할 수 있음', !!(await waitLine(user, uid, /^typed-10$/)) && !!(await waitLine(user, uid, new RegExp(`^${env.fx}$`))), (await lines(user, uid)).filter(Boolean).slice(-4))
  await shot(user, '06-opened')
  await openPanel(user, id)
  check('연 카드의 기록 = "이 터미널을 엶"', (await panel(user).innerText()).includes('이 터미널을 엶'))
  await shot(user, '07-opened-panel')
  await closePanel(user)
  const c = await tool(a.token, 'close_terminal', { terminal: id, force: true })
  check('close_terminal -> 칩이 바뀌고 로봇 단추가 사라짐', c.ok && (await waitFor(async () => (await robot(p, id).count()) === 0, 8000)), c.text)
  info(`닫은 뒤 머리: ${await headText(p, id)}`)
  void b
}

// ===== 6. 입력이 섞이지 않음 =====
async function gMix() {
  const { p, a, b } = await scene('mx')
  await A.must('PUT', `/cards/${b.card}/agent`, { access: 'write' })
  await clickTerm(p, b)
  const typing = p.keyboard.type('echo user-abcdefghijklmnop', { delay: 110 })
  await sleep(600)
  let t = Date.now()
  const sending = tool(a.token, 'send_input', { terminal: b.card, text: 'echo agent-1' })
  await typing
  await p.keyboard.press('Enter')
  const r = await sending
  await waitLine(p, b.uid, /^agent-1$/)
  let ls = (await lines(p, b.uid)).filter(Boolean)
  check('치는 중에 온 AI 입력은 미뤄지고 사용자 줄이 온전', r.ok && ls.includes('user-abcdefghijklmnop') && ls.includes('agent-1') && ls.indexOf('user-abcdefghijklmnop') < ls.indexOf('agent-1'), ls.slice(-5))
  info(`AI 입력이 미뤄진 시간 ${((Date.now() - t) / 1000).toFixed(1)}초`)

  // AI가 보내는 동안(여러 키 = 약 3초) 사용자가 침 -> 맡아 뒀다가 뒤에
  await p.keyboard.type('clear; cat')
  await p.keyboard.press('Enter')
  await sleep(2200)
  const busy = tool(a.token, 'send_input', { terminal: b.card, text: 'AAAA', enter: false, keys: [...Array(18).fill('space'), 'enter'] })
  await sleep(600)
  await p.keyboard.type('zzzz', { delay: 60 })
  await p.keyboard.press('Enter')
  await busy
  // 친 글자의 표시(z)가 cat의 출력(AAAA)보다 먼저 찍힐 수 있어 줄 앞의 z는 떼고 봄. cat이 받은 줄 = 마지막 zzzz
  const whole = () => ls.filter((l) => l.trim().replace(/^z+/, '') === 'AAAA').length === 2 && ls.at(-1) === 'zzzz' && ls.join('').replace(/[^z]/g, '').length === 8
  await waitFor(async () => ((ls = (await lines(p, b.uid)).filter(Boolean)), whole()), 5000)
  check('AI가 보내는 중에 친 글자는 뒤에 이어짐(글 중간에 안 끼어듦)', whole(), ls.slice(-6))
  await p.keyboard.press('Control+C')
  await sleep(300)

  // 사용자가 줄을 치다 2초 넘게 멈춘 경우
  await p.keyboard.type('echo half')
  await sleep(2400)
  t = Date.now()
  let h = await tool(a.token, 'send_input', { terminal: b.card, text: 'echo agent-2' })
  ls = (await lines(p, b.uid)).filter(Boolean)
  check('치다 만 줄이 있으면 AI 글이 안 붙음(거절)', !h.ok && h.text.includes('치다 만') && ls.at(-1).endsWith('echo half'), [h.text, ls.at(-1)])
  await shot(p, '08-half-line')
  await p.keyboard.press('Enter')
  h = await tool(a.token, 'send_input', { terminal: b.card, text: 'echo agent-3' })
  check('Enter로 보낸 뒤에는 AI 입력이 됨', h.ok && !!(await waitLine(p, b.uid, /^half$/)) && !!(await waitLine(p, b.uid, /^agent-3$/)), h.text)
}

// ===== 7. 공유 구역 =====
async function gShare() {
  const hash = await newBoard('sh')
  const a = await mkTerm(hash, 'sh-a', { x: 40, y: 56 })
  const b = await mkTerm(hash, 'sh-b', { x: 800, y: 56 })
  await tool(b.token, 'report', { status: 'question', text: '공유 전에 남긴 질문' })
  const zone = await A.must('POST', `/boards/${hash}/zones`, { name: '공유', x: 780, y: 32, w: 760, h: 500 })
  if ((await getCard(b.card)).zoneId !== zone.id) await A.must('PATCH', `/cards/${b.card}`, { x: 801, y: 56 })
  await A.must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: V.uid, level: 20 }] })
  check('(준비) b만 공유 구역 안', (await getCard(b.card)).zoneId === zone.id && (await getCard(a.card)).zoneId == null)
  const own = await newPage(await newCtx(), 'sh-own')
  await go(own, hash, [a.card, b.card])
  const vis = await newPage(await newCtx({ state: STATE.v }), 'sh-vis')
  await go(vis, hash, [b.card])

  check('방문자: 로봇 단추 없음', (await robot(vis, b.card).count()) === 0)
  check('방문자: 공유 전 질문이 라벨로 보임', (await waitState(vis, b.card, 'ask', 4000)) && (await label(vis, b.card).count()) === 1 && (await label(vis, b.card).evaluate((e) => e.tagName)) === 'SPAN', await headText(vis, b.card))
  await label(vis, b.card).click()
  await sleep(400)
  check('방문자: 라벨을 눌러도 창이 안 뜸', (await panel(vis).count()) === 0)
  await shot(vis, '09-visitor-ask')
  const vcard = (await V.call('GET', `/cards/${b.card}`)).body
  check('방문자 응답: agentAccess = null', vcard.agentAccess === null, vcard.agentAccess)
  const put = await V.call('PUT', `/cards/${b.card}/agent`, { access: 'write' })
  const log = await V.call('GET', `/cards/${b.card}/agent/log`)
  check('방문자: 값 바꾸기·기록 읽기 거절', put.status === 403 && log.status === 403, [put.status, log.status])

  let r = await tool(b.token, 'list_terminals')
  check('남이 조작할 수 있게 공유된 터미널에서는 도구 거절', !r.ok && r.text.includes('공유'), r.text)
  r = await tool(b.token, 'report', { status: 'done', text: 'x' })
  check('공유된 터미널은 report도 거절', !r.ok, r.text)
  await clickTerm(vis, b)
  await vis.keyboard.type(`printf %s "$NEXUS_AGENT_TOKEN" > ${env.fx}/seen.tok`)
  await vis.keyboard.press('Enter')
  check('방문자(조작)가 답을 치면 질문이 꺼짐', await waitState(own, b.card, '', 3000), await stateOf(own, b.card))
  await tool(a.token, 'read_terminal', { terminal: b.card })
  check('방문자: 상태만 보임("읽는 중")', (await waitState(vis, b.card, 'read')) && (await label(vis, b.card).count()) === 1)
  await shot(vis, '10-visitor-read')
  check('방문자: 상태가 꺼지면 라벨도 없음', await waitFor(async () => (await label(vis, b.card).count()) === 0, 5000))
  await A.must('PUT', `/cards/${b.card}/agent`, { access: 'write' })
  const askSh = await tool(a.token, 'send_input', { terminal: b.card, text: 'echo shared-$((6+1))', ask_report: true })
  check('공유된 터미널에 맡기면 안내를 안 붙이고 알려 줌', askSh.ok && askSh.text.includes('보고 안내를 붙이지 않았으니') && !!(await waitLine(own, b.uid, /^shared-7$/)) && !(await lines(own, b.uid)).some((l) => l.includes('nexus MCP')), askSh.text)

  const got = await waitFor(() => existsSync(`${env.fx}/seen.tok`) && readFileSync(`${env.fx}/seen.tok`, 'utf8'), 4000)
  await vis.context().close() // 공유를 끊으면 방문자 탭은 404를 받음(정상)
  if (got && got === b.token) {
    await A.must('PUT', `/zones/${zone.id}/members`, { members: [] })
    r = await tool(got, 'list_terminals')
    const w = await tool(got, 'open_terminal', { folder: env.fx })
    check('방문자가 입력했던 터미널의 토큰은 공유를 끊어도 거절', !r.ok && !w.ok && r.text.includes('다른 사람이 이 터미널에 입력한 적'), [r.text, w.text])
    const back = await tool(a.token, 'read_terminal', { terminal: b.card })
    check('그 터미널을 읽는 것은 그대로 됨(다른 터미널에서)', back.ok, back.text)
  } else check('(준비) 방문자가 토큰 파일을 남김', false, 'seen.tok 없음')
}

// 7-2. AI가 연 카드가 옆의 공유 구역 위에 놓이는 경우
async function gShareOpen() {
  const hash = await newBoard('so')
  const a = await mkTerm(hash, 'so-a', { x: 40, y: 56 })
  const zone = await A.must('POST', `/boards/${hash}/zones`, { name: '옆 공유', x: 776, y: 0, w: 900, h: 640 })
  await A.must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: V.uid, level: 20 }] })
  const vis = await newPage(await newCtx({ state: STATE.v }), 'so-vis')
  await go(vis, hash)
  const r = await tool(a.token, 'open_terminal', { folder: env.fx, name: '일꾼' })
  const id = Number(r.text.match(/터미널 (\d+)을/)?.[1])
  const card = id && (await getCard(id))
  const over = card && card.x < zone.x + zone.w && zone.x < card.x + card.w && card.y < zone.y + zone.h && zone.y < card.y + card.h
  await sleep(1500)
  check('AI가 연 카드는 옆 공유 구역을 피해 놓임(방문자에게 안 보임)', !!card && card.zoneId == null && !over && (await vis.locator(item(id)).count()) === 0, card && [card.x, card.y, card.zoneId])
}

// ===== 8. 좁은 카드·폰·어두운 테마 =====
async function gSmall() {
  const hash = await newBoard('sm')
  const a = await mkTerm(hash, 'sm-a', { x: 40, y: 56 })
  const b = await mkTerm(hash, 'sm-b', { x: 800, y: 56 })
  await A.must('PATCH', `/cards/${b.card}`, { w: 320 })
  await A.must('PUT', `/cards/${a.card}/agent`, { access: 'write' })
  await tool(a.token, 'read_terminal', { terminal: b.card })
  await tool(b.token, 'report', { status: 'question', text: '어느 쪽으로 할까요?' })

  for (const scheme of ['light', 'dark']) {
    const p = await newPage(await newCtx({ scheme }), `sm-${scheme}`)
    await go(p, hash, [a.card, b.card])
    await takeSize(p, a)
    let h = await headBox(p, b.card)
    check(`${scheme} 폭 320 카드: 머리 단추가 안 잘림(질문)`, Math.round(h.w) === 320 && !h.bad.length && !h.word, h)
    const title = await titleBox(p, b.card, 'sm-b.sh')
    check(`${scheme} 폭 320: 제목이 남아 있음`, title.shown > 24, title)
    info(`${scheme} 폭 320(PC): 제목 ${title.shown}/${title.full}px 보임`)
    await tool(b.token, 'report', { status: 'done', text: '확인' })
    await waitState(p, b.card, '')
    h = await headBox(p, b.card)
    check(`${scheme} 폭 320: 쉬는 상태 단추도 안 잘림`, !h.bad.length, h)
    await openPanel(p, b.card)
    let bx = await panelBox(p)
    check(`${scheme} 폭 320 카드의 창이 안 잘림`, inView(bx) && !bx.cut.length, bx)
    await closePanel(p)
    await A.must('PUT', `/cards/${b.card}/agent`, { access: 'write' })
    await tool(b.token, 'report', { status: 'question', text: '어느 쪽으로 할까요?' })
    await tool(a.token, 'send_input', { terminal: b.card, text: 'echo dark' })
    await waitState(p, b.card, 'write')
    await shot(p, `12-${scheme}-head-write`, { clip: { x: 0, y: 0, width: 1160, height: 300 } })
    await tool(b.token, 'report', { status: 'question', text: '어느 쪽으로 할까요?' })
    await tool(a.token, 'read_terminal', { terminal: a.card })
    await waitState(p, b.card, 'ask', 6000)
    await shot(p, `13-${scheme}-head-ask`, { clip: { x: 0, y: 0, width: 1160, height: 300 } })
    await openPanel(p, b.card)
    await shot(p, `14-${scheme}-panel-320`)
    await closePanel(p)
    await A.must('PUT', `/cards/${b.card}/agent`, { access: scheme === 'light' ? 'block' : 'read' })
    await tool(b.token, 'report', { status: 'done', text: '확인' }) // 막으면 거절되지 않음(자기 보고)
    await waitFor(async () => (await accessOf(p, b.card)) !== 'write' && (await stateOf(p, b.card)) === '', 6000)
    await shot(p, `15-${scheme}-head-idle`, { clip: { x: 0, y: 0, width: 1160, height: 130 } })
  }

}

// 폰: 390 x 844 터치. 기본 배율 0.5에서 a(720) 카드, 배율 1에서 b(320) 카드
async function gPhone() {
  const hash = await newBoard('ph')
  const a = await mkTerm(hash, 'ph-a', { x: 40, y: 56 })
  const b = await mkTerm(hash, 'ph-b', { x: 800, y: 56 })
  await A.must('PATCH', `/cards/${b.card}`, { w: 320 })
  await A.must('PUT', `/cards/${a.card}/agent`, { access: 'write' })
  for (const scheme of ['light', 'dark']) {
    for (const [t, cam, tag] of [[a, '0,0,0.5', 'wide'], [b, '-765,0,1', 'narrow']]) {
      const p = await newPage(await newCtx({ viewport: { width: 390, height: 844 }, phone: true, scheme }), `ph-${scheme}-${tag}`)
      await go(p, hash, [t.card], cam)
      await tool(b.token, 'report', { status: 'question', text: '어느 쪽으로 할까요?' })
      if (tag === 'narrow') await waitState(p, b.card, 'ask')
      const h = await headBox(p, t.card)
      check(`폰 ${scheme} ${tag}: 머리 단추가 안 잘림`, !h.bad.length, h)
      if (tag === 'narrow') {
        const title = await titleBox(p, b.card, 'ph-b.sh')
        info(`폰 ${scheme} 폭 320: 제목 ${title.shown}/${title.full}px 보임`)
      }
      await shot(p, `16-phone-${scheme}-${tag}-head`)
      await openPanel(p, t.card, true)
      const bx = await panelBox(p)
      check(`폰 ${scheme} ${tag}: 창이 안 잘림`, inView(bx) && !bx.cut.length, bx)
      await shot(p, `17-phone-${scheme}-${tag}-panel`)
      const next = (await getCard(t.card)).agentAccess === 'read' ? 'write' : 'read'
      await p.locator(`[data-agent-set="${next}"]`).tap()
      check(`폰 ${scheme} ${tag}: 탭으로 값 바꾸기`, await waitFor(async () => (await getCard(t.card)).agentAccess === next))
    }
  }
}

// ===== 실행 =====
env = await startEnv()
try {
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  A = await env.makeUser('f21own')
  V = await env.makeUser('f21vis')
  inst = await env.startWorker(A)
  folder = await mkNode(A, 'FOLDER', 'dev', { dev: MAIN })
  const rctx = await browser.newContext()
  runner = await rctx.newPage()
  await loginUI(runner, 'f21own')
  STATE.a = await rctx.storageState()
  const vctx = await browser.newContext()
  const vp = await vctx.newPage()
  await loginUI(vp, 'f21vis')
  STATE.v = await vctx.storageState()
  await vctx.close()
  info(`준비 ${((Date.now() - T0) / 1000).toFixed(1)}초`)

  // 묶음마다 탁자가 따로라 줄 5개를 동시에 돌림
  const lane = async (...list) => {
    for (const [n, fn] of list) await group(n, fn)
  }
  await Promise.all([
    lane(['access', gAccess], ['log', gLog], ['share', async () => (await gShare(), await gShareOpen())]),
    lane(['state', gState], ['open', gOpen]),
    lane(['ask', gAsk], ['mix', gMix]),
    lane(['small', gSmall]),
    lane(['phone', gPhone]),
  ])

  check('콘솔 오류 없음', !ERR.length, ERR.slice(0, 5).map((e) => `${e.who} ${e.text}`))
  check('브라우저가 본 5xx 없음', !FIVE.length, FIVE.slice(0, 5))
  const bad = env.supervisorLogProblems()
  check('supervisor 로그에 panic·5xx 없음', !bad.length, bad)
} finally {
  await browser?.close().catch(() => {})
  await env.stop()
}
const fail = results.filter((r) => !r.ok)
console.log(`\n${results.length - fail.length}/${results.length} 통과 · FIND ${finds.length}건 · ${((Date.now() - T0) / 1000).toFixed(0)}초`)
for (const f of finds) console.log('FIND  ' + f)
console.log('스크린샷: ' + OUT)
process.exit(fail.length ? 1 : 0)
