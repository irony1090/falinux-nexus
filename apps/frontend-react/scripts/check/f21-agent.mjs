// F21 시험: 에이전트(터미널 간 통신) 화면 — 카드 머리 로봇 단추·상태·창, 질문, 열기, 입력 섞임, 공유, 좁은 카드·폰. 약속 = vault REF-agent-mcp.md
// 격리 환경(f4-env: 임시 DB + supervisor 5071 + 시험용 worker f4-chk + vite 5072). 개발 서버·개발 DB는 안 건드림. AI 노릇은 셸의 토큰으로 /api/mcp를 직접 부른다(토큰 값은 출력하지 않음).
// 실행: node scripts/check/f21-agent.mjs     환경변수: ONLY=access,state,ask,log,open,mix,share,small,phone,place,edge,owner  SUPERVISOR_PORT·WEB_PORT·F4_DB KEEP=1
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

async function newCtx({ state = STATE.a, viewport = PC, phone = false, scheme = 'light', userAgent } = {}) {
  const ctx = await browser.newContext({ viewport, storageState: state, colorScheme: scheme, locale: 'ko-KR', ...(userAgent && { userAgent }), ...(phone && { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }) })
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
async function mkTerm(hash, name, at, parentId) {
  const out = join(env.fx, `${name}.tok`)
  const nodeId = await mkNode(A, 'SCRIPT', `${name}.sh`, { parent: folder, content: `#!/bin/bash\numask 077\nprintf %s "$NEXUS_AGENT_TOKEN" > ${out}.t; mv ${out}.t ${out}\nexport PS1="${name}> "\nexec bash --norc -i\n` })
  const r = await runner.evaluate(async (body) => {
    const res = await fetch('/api/processes/exec', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json() }
  }, { nodeId, authKey: inst, type: 'EXEC', place: { hash, at, ...(parentId && { parentId }) } })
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
  check('읽기+쓰기 경고 글', (await panel(p).innerText()).includes('명령을 실행하고, 카드의 자리와 크기를 바꿀 수 있게'))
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

// ===== 9. 자리 도구: 보는 화면(TAB:CAMERA)·in_view·크기·폰과 PC·로봇 창 (약속 = vault REF-agent-mcp.md "자리 도구") =====
const PHONE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' // 실제 폰처럼 'Mobile'이 있어야 "폰·태블릿"
const BAND = 40 // 아래 배율 알약 띠(zoneCam PILL_BAND)

// view_desk의 "보는 화면" 줄들
async function deskScreens(token) {
  const r = await tool(token, 'view_desk')
  return r.text.split('[구역]')[0].split('\n').flatMap((l) => {
    const m = l.match(/^\d+ \| (.+?) \| 보이는 영역 (-?\d+), (-?\d+) (\d+)x(\d+) \| 배율 (\d+)% \| 창 (\d+)x(\d+)px \| (.+)$/)
    return m ? [{ kind: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5], zoom: +m[6] / 100, vw: +m[7], vh: +m[8], ago: m[9] }] : []
  })
}
const domBox = (page, sel) => page.evaluate((s) => document.querySelector(s)?.getBoundingClientRect().toJSON() ?? null, sel)
// 화면(DOM)에서 거꾸로 셈한 "보이는 영역": 기준 카드의 화면 자리 <-> 서버 좌표
async function seenRect(page, id) {
  const [host, card, c] = [await domBox(page, '[data-board-host]'), await domBox(page, item(id)), await getCard(id)]
  const s = card.width / c.w
  return { x: c.x - (card.left - host.left) / s, y: c.y - (card.top - host.top) / s, w: host.width / s, h: (host.height - BAND) / s, s }
}
const sameView = (a, b) => !!a && Math.abs(a.x - b.x) <= 3 / b.s && Math.abs(a.y - b.y) <= 3 / b.s && Math.abs(a.w - b.w) <= 3 / b.s && Math.abs(a.h - b.h) <= 3 / b.s && Math.abs(a.zoom - b.s) <= 0.01
// 서버의 첫 줄이 DOM과 같아질 때까지 걸린 ms(안 같아지면 false)
async function viewMatches(token, page, id, ms = 3000) {
  const t = Date.now()
  let last
  const ok = await waitFor(async () => {
    const want = await seenRect(page, id)
    last = { got: (await deskScreens(token))[0], want }
    return sameView(last.got, want)
  }, ms, 50)
  return { ok: !!ok, ms: Date.now() - t, last }
}
// 카드가 화면에 다 보이나: 탁자 안 + 알약 띠 위 + 격자점마다 맨 위가 그 카드(다른 것에 안 덮임)
const covered = (page, id) =>
  page.evaluate(([sel, band]) => {
    const el = document.querySelector(sel), r = el.getBoundingClientRect()
    const h = document.querySelector('[data-board-host]').getBoundingClientRect()
    const out = r.left < h.left - 0.5 || r.top < h.top - 0.5 || r.right > h.right + 0.5 || r.bottom > h.bottom - band + 0.5
    const hits = new Set()
    const N = 16
    for (let i = 0; i <= N; i++)
      for (let j = 0; j <= N; j++) {
        const x = r.left + 3 + ((r.width - 6) * i) / N, y = r.top + 3 + ((r.height - 6) * j) / N
        // 크기 조절 손잡이는 투명해서 "가림"이 아님(카드끼리 붙어 있으면 이웃의 손잡이가 올라옴 -> 따로 FIND)
        const top = document.elementsFromPoint(x, y).find((e) => !e.closest('[data-board-resize]'))
        if (top && !el.contains(top)) {
          const tag = top.closest('[data-board-item],[data-act],[aria-label],button,header,nav') ?? top
          const name = tag.getAttribute('data-board-item') ?? tag.getAttribute('data-act') ?? tag.getAttribute('aria-label') ?? ((tag.textContent ?? '').slice(0, 30) || [...top.attributes].map((t) => `${t.name}=${t.value.slice(0, 40)}`).join(' '))
          if (![...hits].some((v) => v.startsWith(`${tag.tagName.toLowerCase()} ${name} @`))) hits.add(`${tag.tagName.toLowerCase()} ${name} @${Math.round(x - r.left)},${Math.round(y - r.top)}(${Math.round(r.width)}x${Math.round(r.height)}) in ${top.parentElement?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? '-'}`)
        }
      }
    return { out, hits: [...hits].slice(0, 6), card: [r.left, r.top, r.right, r.bottom].map(Math.round), host: [h.left, h.top, h.right, h.bottom].map(Math.round) }
  }, [item(id), BAND])
// 카드 없는 화면에서, 서버에 알린 "보이는 영역" 위를 덮는 것(떠 있는 단추·띠 등)
const overlays = (page) =>
  page.evaluate((band) => {
    const host = document.querySelector('[data-board-host]'), h = host.getBoundingClientRect()
    const found = new Map()
    for (let x = h.left + 17; x < h.right - 16; x += 12)
      for (let y = h.top + 17; y < h.bottom - band - 16; y += 12) {
        const top = document.elementFromPoint(x, y)
        if (!top || top.closest('[data-board-item]') || top === host) continue
        const tag = top.closest('[data-act],[aria-label],button,header,nav,[role]')
        if (!tag || tag === host || tag.contains(host)) continue
        const key = `${tag.tagName.toLowerCase()} ${tag.getAttribute('data-act') ?? tag.getAttribute('aria-label') ?? tag.getAttribute('role') ?? (tag.textContent ?? '').slice(0, 20)}`
        const r = tag.getBoundingClientRect()
        found.set(key, [r.left, r.top, r.width, r.height].map(Math.round))
      }
    return [...found]
  }, BAND)
const meets = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
// 새로 고치지 않고 화면의 카드가 서버 자리·크기로 옮겨졌나
const moved = (page, ref, id, ms = 4000) =>
  waitFor(async () => {
    const v = await seenRect(page, ref), c = await getCard(id), host = await domBox(page, '[data-board-host]'), r = await domBox(page, item(id))
    return Math.abs((r.left - host.left) / v.s + v.x - c.x) <= 3 / v.s && Math.abs((r.top - host.top) / v.s + v.y - c.y) <= 3 / v.s && Math.abs(r.width / v.s - c.w) <= 3 / v.s && Math.abs(r.height / v.s - c.h) <= 3 / v.s
  }, ms)
const xsize = (page, uid) => page.evaluate((u) => { const t = window.__term.handleOf(u).term; return { cols: t.cols, rows: t.rows } }, uid)

async function gPlace() {
  const hash = await newBoard('pl')
  const a = await mkTerm(hash, 'pl-a', { x: 40, y: 56 })
  const b = await mkTerm(hash, 'pl-b', { x: 5000, y: 3000 })
  await A.must('PUT', `/cards/${b.card}/agent`, { access: 'write' })
  const screens = () => deskScreens(a.token)
  check('(준비) 탁자를 보는 화면이 없으면 "없음"', (await screens()).length === 0 && (await tool(a.token, 'view_desk')).text.includes('없음'))

  // --- 1. 보는 화면 ---
  const p = await newPage(await newCtx(), 'pl-pc')
  const sent = []
  p.on('websocket', (ws) => ws.on('framesent', (f) => String(f.payload).includes('TAB:CAMERA') && sent.push(Date.now())))
  await go(p, hash, [a.card])
  let m = await viewMatches(a.token, p, a.card)
  let rows = await screens()
  check('탁자를 열기만 해도 view_desk에 PC 화면이 나옴', rows.length === 1 && rows[0].kind === 'PC' && rows[0].ago === '만진 적 없음', rows)
  check('보이는 영역·배율이 실제 화면과 같음(아래 띠 뺌)', m.ok, m.last)
  await sleep(3500)
  const host = await domBox(p, '[data-board-host]')
  const empty = { x: host.left + host.width - 200, y: host.top + host.height - 200 }
  await p.mouse.move(empty.x, empty.y)
  const camOf = async () => J(await seenRect(p, a.card))
  let before = await camOf()
  await p.mouse.wheel(60, 90)
  await sleep(100)
  m = await viewMatches(a.token, p, a.card, 2500)
  check('카메라를 옮기면 약 1초 안에 값이 바뀜', (await camOf()) !== before && m.ok && m.ms < 1500, { ms: m.ms, ...m.last })
  info(`카메라를 옮긴 뒤 서버 반영까지 약 ${m.ms + 100}ms`)
  check('만진 뒤에는 "n초 전에 만짐"', /^\d+초 전에 만짐$/.test((await screens())[0]?.ago), (await screens())[0])

  // 계속 움직이는 5초(3초 간격의 배수면 간격 알림이 "멈춘 뒤"에 섞여 세어짐)
  await sleep(3500)
  let n0 = sent.length, moves = 0
  const t0 = Date.now()
  while (Date.now() - t0 < 5000) {
    await p.mouse.wheel(0, moves % 40 < 20 ? 25 : -25)
    moves++
    await sleep(50)
  }
  const during = sent.length - n0
  check(`움직이는 동안 TAB:CAMERA가 계속 나가지 않음(휠 ${moves}번 · 5초)`, moves > 50 && during <= 3, `${during}번`)
  n0 = sent.length
  await sleep(1200)
  const after = sent.length - n0
  check('멈추면 한 번 보냄', after === 1, `${after}번`)
  n0 = sent.length
  await sleep(4000)
  check('가만히 두면 더 안 보냄', sent.length === n0, `${sent.length - n0}번`)
  m = await viewMatches(a.token, p, a.card, 500)
  check('멈춘 뒤 값 = 실제 화면', m.ok, m.last)
  info(`움직이는 5초 동안 ${during}번, 멈춘 뒤 ${after}번`)

  // 마우스로 끌어 옮기기
  await go(p, hash, [a.card])
  await viewMatches(a.token, p, a.card)
  await sleep(3200)
  before = await camOf()
  await p.mouse.move(empty.x, empty.y)
  n0 = sent.length
  await p.mouse.down()
  for (let i = 1; i <= 40; i++) (await p.mouse.move(empty.x - i * 4, empty.y - i * 3), await sleep(50))
  const dragging = sent.length - n0
  await p.mouse.up()
  const dragged = (await camOf()) !== before
  if (dragged) {
    check('끄는 동안 TAB:CAMERA는 누른 때 한 번뿐', dragging <= 1, `${dragging}번`)
    m = await viewMatches(a.token, p, a.card, 1500)
    check('끌기를 놓으면 값이 따라옴', m.ok, m.last)
  } else info('PC에서 빈 곳 끌기는 카메라를 옮기지 않음(끌기 검사 생략)')

  await p.setViewportSize({ width: 1200, height: 800 })
  m = await viewMatches(a.token, p, a.card, 2500)
  check('창 크기를 바꾸면 값이 따라옴', m.ok && m.last.got.w < 1300 / m.last.want.s, m.last)
  await p.setViewportSize(PC)

  // --- 2. in_view ---
  await go(p, hash, [a.card])
  m = await viewMatches(a.token, p, a.card)
  check('(준비) 다시 열면 값이 맞음', m.ok, m.last)
  let r = await tool(a.token, 'place_terminal', { terminal: b.card, in_view: true })
  check('place_terminal(in_view) 성공', r.ok, r.text)
  check('새로 고치지 않아도 화면에서 옮겨짐', await moved(p, a.card, b.card), [await domBox(p, item(b.card)), await getCard(b.card)])
  await sleep(600)
  let c = await covered(p, b.card)
  check('옮긴 카드가 화면 안에 다 보임(알약 띠·다른 것에 안 가림)', !c.out && !c.hits.length, c)
  check('다른 카드와 안 겹침', !meets(await domBox(p, item(a.card)), await domBox(p, item(b.card))))
  await shot(p, '18-place-in-view')

  // 아래쪽밖에 자리가 없을 때: 알약 띠 위에서 끝나야 함
  let v = (await screens())[0]
  await A.must('PATCH', `/cards/${a.card}`, { x: v.x + 16, y: v.y + 16, w: v.w - 32, h: 400 })
  await A.must('PATCH', `/cards/${b.card}`, { x: 6000, y: 3000 })
  await sleep(700)
  r = await tool(a.token, 'place_terminal', { terminal: b.card, in_view: true, width: 800, height: v.h - 16 - (16 + 400 + 32) })
  check('위가 차 있으면 아래 자리(화면 아래 끝까지 쓰는 크기)', r.ok, r.text)
  await moved(p, a.card, b.card)
  await sleep(600)
  c = await covered(p, b.card)
  check('아래 끝에 놓아도 알약 띠에 안 가림', r.ok && !c.out && !c.hits.length, c)
  await shot(p, '19-place-bottom')

  // 축소한 화면·옮긴 화면
  await A.must('PATCH', `/cards/${a.card}`, { x: 40, y: 56, w: 720, h: 450 })
  await A.must('PATCH', `/cards/${b.card}`, { x: 6000, y: 3000, w: 720, h: 450 })
  const d = await mkTerm(hash, 'pl-d', { x: 7000, y: 3000 })
  await A.must('PUT', `/cards/${d.card}/agent`, { access: 'write' })
  await go(p, hash, [a.card], '150,100,0.5')
  m = await viewMatches(a.token, p, a.card)
  check('축소 배율에서도 값 = 실제 화면', m.ok && Math.abs(m.last.got.zoom - 0.5) < 0.01, m.last)
  const r1 = await tool(a.token, 'place_terminal', { terminal: b.card, in_view: true })
  const r2 = await tool(a.token, 'place_terminal', { terminal: d.card, in_view: true })
  await moved(p, a.card, b.card)
  await moved(p, a.card, d.card)
  await sleep(600)
  const cs = [await covered(p, b.card), await covered(p, d.card)]
  const boxes = await Promise.all([a, b, d].map((t) => domBox(p, item(t.card))))
  check('축소 화면에 둘을 차례로 놓기: 다 보이고 서로 안 겹침', r1.ok && r2.ok && cs.every((x) => !x.out && !x.hits.length) && !meets(boxes[0], boxes[1]) && !meets(boxes[0], boxes[2]) && !meets(boxes[1], boxes[2]), { cs, r1: r1.text, r2: r2.text })
  const placed = await Promise.all([a, b, d].map((t) => getCard(t.card)))
  const apart = (x, y) => x.x >= y.x + y.w + 32 || y.x >= x.x + x.w + 32 || x.y >= y.y + y.h + 32 || y.y >= x.y + x.h + 32
  check('in_view로 놓은 카드는 다른 카드와 32 이상 띄움(PF1)', apart(placed[1], placed[0]) && apart(placed[2], placed[0]) && apart(placed[1], placed[2]), placed.map((x) => [x.x, x.y, x.w, x.h]))
  await shot(p, '20-place-zoomed')

  // 빈 화면 위를 덮는 것(in_view가 그 밑에 놓을 수 있는 곳)
  await go(p, hash, [], '-20000,-20000,1')
  await sleep(500)
  const over = await overlays(p)
  if (over.length) find(`PC: 서버에 알린 보이는 영역 위에 떠 있는 것(그 밑에 카드가 놓일 수 있음): ${J(over)}`)
  else info('PC: 보이는 영역 위에 떠 있는 것 없음')

  // --- 3. 크기 ---
  await A.must('PATCH', `/cards/${d.card}`, { x: 7000, y: 3000 })
  await A.must('PATCH', `/cards/${b.card}`, { x: 800, y: 56, w: 720, h: 450 })
  await go(p, hash, [a.card, b.card])
  await takeSize(p, b)
  await waitLine(p, b.uid, /> /)
  const box0 = await domBox(p, item(b.card)), size0 = await xsize(p, b.uid)
  r = await tool(a.token, 'place_terminal', { terminal: b.card, width: 500, height: 300 })
  check('크기 바꾸기 성공', r.ok, r.text)
  const shrunk = await waitFor(async () => {
    const x = await domBox(p, item(b.card)), z = await xsize(p, b.uid)
    return Math.abs(x.width - 500) < 2 && Math.abs(x.height - 300) < 2 && z.cols < size0.cols && z.rows < size0.rows
  }, 6000)
  const size1 = await xsize(p, b.uid)
  check('화면 카드 크기와 터미널 칸 수(cols·rows)가 줄어듦', shrunk && box0.width > 700, { box: await domBox(p, item(b.card)), size0, size1 })
  await sleep(800)
  await tool(a.token, 'send_input', { terminal: b.card, text: 'echo stty:$(stty size)' })
  const stty = await waitLine(p, b.uid, /^stty:\d+ \d+$/)
  check('셸(PTY)의 크기도 같음', stty === `stty:${size1.rows} ${size1.cols}`, [stty, size1])
  r = await tool(a.token, 'place_terminal', { terminal: b.card, width: 1000, height: 640 })
  const grown = await waitFor(async () => { const z = await xsize(p, b.uid); return z.cols > size0.cols && z.rows > size0.rows }, 6000)
  check('키우면 칸 수가 늘어남', r.ok && grown, { size0, now: await xsize(p, b.uid) })
  await A.must('PATCH', `/cards/${b.card}`, { w: 720, h: 450 })

  // --- 4. PC와 폰 ---
  await A.must('PATCH', `/cards/${b.card}`, { x: 6000, y: 3000 })
  await go(p, hash, [a.card])
  const ph = await newPage(await newCtx({ viewport: { width: 390, height: 844 }, phone: true, userAgent: PHONE_UA }), 'pl-phone')
  const phSent = []
  ph.on('websocket', (ws) => ws.on('framesent', (f) => String(f.payload).includes('TAB:CAMERA') && phSent.push(Date.now())))
  await go(ph, hash, [a.card], '0,0,0.5')
  check('PC와 폰이 둘 다 보임', await waitFor(async () => (await screens()).map((s) => s.kind).sort().join() === 'PC,폰·태블릿', 3000), await screens())
  const first = async (kind, ms = 2000) => waitFor(async () => (await screens())[0]?.kind === kind, ms, 50)
  const tapEmpty = () => ph.touchscreen.tap(200, 640)
  const clickEmpty = () => p.mouse.click(empty.x, empty.y)
  await sleep(3300)
  await clickEmpty()
  check('PC를 만지면 PC가 첫 줄', await first('PC'), await screens())
  await sleep(1200)
  await tapEmpty()
  check('폰을 만지면 폰이 첫 줄', await first('폰·태블릿'), await screens())
  await sleep(3300)
  await clickEmpty()
  check('다시 PC를 만지면 PC가 첫 줄', await first('PC'), await screens())
  await sleep(3300)
  await tapEmpty()
  check('다시 폰을 만지면 폰이 첫 줄', await first('폰·태블릿'), await screens())
  // PF4(만짐 3초 간격): 간격 안의 만짐도 버리지 않고 간격이 차면 한 번 보냄
  await sleep(3300)
  await clickEmpty() // PC 알림
  await sleep(500)
  await tapEmpty() // 폰 알림
  await sleep(700)
  let n0pc = sent.length
  await clickEmpty() // PC: 앞 알림에서 1.2초 -> 미뤘다 보냄
  await sleep(150)
  await clickEmpty()
  await sleep(150)
  await clickEmpty()
  check('3초 안에 번갈아 만져도 마지막에 만진 PC가 첫 줄', await first('PC', 3500), await screens())
  await sleep(1500)
  check('간격 안에 여러 번 만진 것은 한 번만 보냄', sent.length - n0pc === 1, `${sent.length - n0pc}번`)
  await sleep(3300)
  await tapEmpty() // 폰 알림
  await sleep(500)
  await clickEmpty() // PC 알림
  await sleep(600)
  await tapEmpty() // 폰: 앞 알림에서 1.1초 -> 미뤘다 보냄
  check('반대로도: 마지막에 만진 폰이 첫 줄', await first('폰·태블릿', 3500), await screens())
  // 번갈아 빠르게 여러 번 — 마지막에 만진 쪽이 남음
  for (const [last, taps] of [['PC', [tapEmpty, clickEmpty, tapEmpty, clickEmpty]], ['폰·태블릿', [clickEmpty, tapEmpty, clickEmpty, tapEmpty]]]) {
    for (const t of taps) (await t(), await sleep(400))
    await sleep(3400)
    check(`0.4초 간격으로 번갈아 만진 뒤 첫 줄 = ${last}`, (await screens())[0]?.kind === last, await screens())
  }
  // 열자마자(3초 안) 톡 한 번 만진 폰
  phSent.length = 0
  await go(ph, hash, [a.card], '0,0,0.5')
  await waitFor(async () => (await screens()).length === 2 && phSent.length > 0, 3000)
  const since = Date.now() - phSent[0]
  await tapEmpty()
  check('(준비) 첫 알림에서 3초 안에 만짐', since < 2900, `${since}ms`)
  const freshOf = async () => (await screens()).find((s) => s.kind !== 'PC')
  check('열고 3초 안에 한 번만 톡 만진 폰도 "만짐"으로 알려짐', await waitFor(async () => /초 전에 만짐$/.test((await freshOf())?.ago ?? ''), 4000), await freshOf())
  check('그 폰이 첫 줄', await first('폰·태블릿', 1000), await screens())

  // 폰을 만진 뒤 in_view -> 폰 화면에
  await sleep(3300)
  await tapEmpty()
  await first('폰·태블릿')
  r = await tool(a.token, 'place_terminal', { terminal: b.card, in_view: true, width: 640, height: 400 })
  check('폰을 만진 뒤 in_view = 폰 화면에 놓임', r.ok && (await moved(ph, a.card, b.card)), r.text)
  await sleep(700)
  c = await covered(ph, b.card)
  check('폰: 카드가 화면 안에 다 보임(알약 띠·다른 것에 안 가림)', r.ok && !c.out && !c.hits.length, c)
  await shot(ph, '21-place-phone')
  await go(ph, hash, [], '-20000,-20000,1')
  await sleep(500)
  const phOver = await overlays(ph)
  if (phOver.length) find(`폰: 보이는 영역 위에 떠 있는 것(그 밑에 카드가 놓일 수 있음): ${J(phOver)}`)
  else info('폰: 보이는 영역 위에 떠 있는 것 없음')
  await ph.context().close()
  check('닫은 폰 화면은 목록에서 빠짐', await waitFor(async () => (await screens()).map((s) => s.kind).join() === 'PC', 5000), await screens())

  // --- 5. 로봇 창 ---
  await A.must('PATCH', `/cards/${b.card}`, { x: 800, y: 56, w: 720, h: 450 })
  await go(p, hash, [a.card, b.card])
  r = await tool(a.token, 'place_terminal', { terminal: b.card, x: 820, y: 80, width: 700, height: 420 })
  await moved(p, a.card, b.card)
  await openPanel(p, b.card)
  const text = (await panel(p).innerText()).replace(/\s+/g, ' ')
  check('읽기+쓰기 안내 글에 자리·크기 말', /자리/.test(text) && /크기/.test(text), text.slice(0, 200))
  const logs = await panel(p).locator('[data-agent-log="place"]').allInnerTexts()
  check('기록에 "자리: …"', r.ok && logs.some((l) => l.replace(/\s+/g, ' ').includes('자리: 820, 80 700x420')), [logs, text.slice(0, 300)])
  const bx = await panelBox(p)
  check('창이 화면 안', inView(bx) && !bx.cut.length, bx)
  await shot(p, '22-panel-place')
  await p.locator('[data-agent-set="read"]').click()
  check('읽기만으로 바꾸면 자리 말 안내가 없음', await waitFor(async () => !(await panel(p).innerText()).includes('자리와 크기'), 3000))
  await closePanel(p)
  r = await tool(a.token, 'place_terminal', { terminal: b.card, x: 0, y: 0 })
  check('읽기만으로 바꾼 뒤 옮기기 거절', !r.ok && r.text.includes('읽기만'), r.text)
}

// ===== 10. 연결선(PL6): open_terminal로 연 카드 <- 부른 터미널 카드 =====
// 이음선 하나(좌표 = 탁자). 없으면 null
const edgeOf = (page, from, to) =>
  page.evaluate((k) => {
    const g = document.querySelector(`[data-board-host] g[data-k="${k}"]`)
    if (!g) return null
    const [path, dot, , end] = g.children
    const at = (c) => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy') })
    return { d: path.getAttribute('d'), s: at(dot), e: at(end), len: path.getTotalLength(), shown: g.checkVisibility({ visibilityProperty: true, opacityProperty: true }) }
  }, `${from}-${to}`)
const edgeKeys = (page) => page.evaluate(() => [...document.querySelectorAll('[data-board-host] g[data-k]')].map((g) => g.getAttribute('data-k')).sort())
const onBorder = (p, c, tol = 1.5) => {
  const inX = p.x >= c.x - tol && p.x <= c.x + c.w + tol, inY = p.y >= c.y - tol && p.y <= c.y + c.h + tol
  return (inX && (Math.abs(p.y - c.y) <= tol || Math.abs(p.y - c.y - c.h) <= tol)) || (inY && (Math.abs(p.x - c.x) <= tol || Math.abs(p.x - c.x - c.w) <= tol))
}
// 선이 지금 두 카드(자리 = 서버)의 테두리를 잇나
async function joins(page, from, to, ms = 5000) {
  let last
  const ok = await waitFor(async () => {
    const e = await edgeOf(page, from, to), a = await getCard(from), b = await getCard(to)
    last = { e, from: [a.x, a.y, a.w, a.h], to: [b.x, b.y, b.w, b.h] }
    return e && e.shown && e.len > 8 && onBorder(e.s, a) && onBorder(e.e, b)
  }, ms)
  return { ok: !!ok, last }
}
// 화면에 실제로 그려지나: 카드 밖을 지나는 점 둘레를 선이 있을 때·숨겼을 때 찍어 비교
async function painted(page, from, to) {
  const key = `[data-board-host] g[data-k="${from}-${to}"]`
  const clip = await page.evaluate((k) => {
    const g = document.querySelector(k)
    if (!g) return null
    const path = g.children[0], m = path.getScreenCTM(), L = path.getTotalLength()
    const cards = [...document.querySelectorAll('[data-board-item]')].map((e) => e.getBoundingClientRect())
    for (let i = 1; i < 20; i++) {
      const q = path.getPointAtLength((L * i) / 20).matrixTransform(m)
      if (q.x > 4 && q.y > 4 && q.x < innerWidth - 4 && q.y < innerHeight - 4 && !cards.some((r) => q.x > r.left - 3 && q.x < r.right + 3 && q.y > r.top - 3 && q.y < r.bottom + 3))
        return { x: q.x - 3, y: q.y - 3, width: 6, height: 6 }
    }
    return null
  }, key)
  if (!clip) return false
  const withIt = await page.screenshot({ clip })
  await page.evaluate((k) => (document.querySelector(k).style.display = 'none'), key)
  const without = await page.screenshot({ clip })
  await page.evaluate((k) => (document.querySelector(k).style.display = ''), key)
  return !withIt.equals(without)
}
// 머리를 마우스로 끌어 옮김(화면 px)
async function dragHead(page, id, dx, dy) {
  const h = await page.locator(`${item(id)} [data-card-head]`).first().boundingBox()
  const x = h.x + 40, y = h.y + h.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(x + (dx * i) / 12, y + (dy * i) / 12)
  await sleep(150)
  await page.mouse.up()
  await sleep(700)
}
const fromPage = (page, method, path, body) =>
  page.evaluate(async ([m, u, b]) => {
    const r = await fetch('/api' + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') }, ...(b && { body: JSON.stringify(b) }) })
    return { status: r.status, body: await r.json().catch(() => null) }
  }, [method, path, body])
const openKid = async (t) => {
  const r = await tool(t.token, 'open_terminal', { folder: env.fx })
  return { ...r, card: r.ok ? +r.text.match(/터미널 (\d+)을/)[1] : 0 }
}
// 끝난 터미널 카드의 닫기 단추를 누름
async function closeByUi(page, t) {
  await clickTerm(page, t)
  await page.keyboard.type('exit')
  await page.keyboard.press('Enter')
  await waitFor(async () => ['COMPLETED', 'FAILED'].includes((await A.must('GET', `/processes/lookup?uids=${t.uid}`))[0]?.status), 8000)
  await sleep(800)
  await page.locator(`${item(t.card)} [data-act="close"]`).first().click()
  return waitFor(async () => (await page.locator(item(t.card)).count()) === 0, 8000)
}

async function gEdge() {
  const hash = await newBoard('eg')
  const F = (await A.must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: folder, at: { x: 40, y: 56 } })).id
  const a = await mkTerm(hash, 'eg-a', { x: 640, y: 56 }, F)
  const p = await newPage(await newCtx(), 'eg')
  await go(p, hash, [a.card], '0,0,0.5')
  await takeSize(p, a)
  await waitLine(p, a.uid, /> /)
  let j = await joins(p, F, a.card)
  check('(준비) 폴더 -> 부른 터미널 이음선', j.ok, j.last)

  // 1. 열면 선이 보임(새로 고치지 않고)
  const k = await openKid(a)
  check('open_terminal 성공', k.ok, k.text)
  j = await joins(p, a.card, k.card)
  check('새로 고치지 않아도 부른 카드 -> 연 카드 이음선이 보임', j.ok, j.last)
  check('이음선이 화면에 실제로 그려짐', await painted(p, a.card, k.card), await edgeOf(p, a.card, k.card))
  check('이음선 = 폴더->터미널 + 부른->연 둘뿐', J(await edgeKeys(p)) === J([`${F}-${a.card}`, `${a.card}-${k.card}`].sort()), await edgeKeys(p))
  await sleep(800)
  await shot(p, '30-edge-open')

  // 2. 옮기면 따라옴
  let was = (await edgeOf(p, a.card, k.card))?.d
  let c0 = await getCard(k.card)
  await dragHead(p, k.card, 160, 180)
  let c1 = await getCard(k.card)
  j = await joins(p, a.card, k.card)
  check('연 카드를 끌어 옮기면 선이 따라옴', (c1.x !== c0.x || c1.y !== c0.y) && j.ok && j.last.e.d !== was && c1.parentId === a.card, { c0: [c0.x, c0.y], c1: [c1.x, c1.y], ...j.last })
  was = j.last.e?.d
  c0 = await getCard(a.card)
  await dragHead(p, a.card, -40, 220)
  c1 = await getCard(a.card)
  j = await joins(p, a.card, k.card)
  const j0 = await joins(p, F, a.card)
  check('부른 카드를 끌어 옮기면 두 선이 따라옴', (c1.x !== c0.x || c1.y !== c0.y) && j.ok && j0.ok && j.last.e.d !== was, { c0: [c0.x, c0.y], c1: [c1.x, c1.y], j: j.last, j0: j0.last })
  await A.must('PUT', `/cards/${k.card}/agent`, { access: 'write' })
  was = j.last.e?.d
  const r = await tool(a.token, 'place_terminal', { terminal: k.card, x: 1900, y: 900 })
  j = await joins(p, a.card, k.card)
  check('AI가 옮겨도 선이 따라옴', r.ok && j.ok && j.last.e.d !== was, { r: r.text, ...j.last })
  check('옮긴 뒤에도 그려짐', await painted(p, a.card, k.card))
  await shot(p, '31-edge-moved')

  // 3. 부른 카드를 닫으면 선이 부모(폴더)로
  check('(준비) 끝난 부른 카드를 화면에서 닫음', await closeByUi(p, a), await edgeKeys(p))
  j = await joins(p, F, k.card)
  check('부른 카드를 닫으면 선이 폴더 -> 연 카드로(새로 고치지 않고)', j.ok && (await getCard(k.card)).parentId === F, j.last)
  check('옛 선은 없음 · 새 선이 그려짐', J(await edgeKeys(p)) === J([`${F}-${k.card}`]) && (await painted(p, F, k.card)), await edgeKeys(p))
  await sleep(500)
  await shot(p, '32-edge-raised')

  // 4. 종료 요청 뒤 실행 중에 치우는 길에서도 화면의 선이 옮겨짐
  const b = await mkTerm(hash, 'eg-b', { x: 640, y: 1100 }, F)
  const kb = await openKid(b)
  j = await joins(p, b.card, kb.card)
  check('(준비) 둘째 부른 카드의 이음선', kb.ok && j.ok, j.last)
  const kill = await fromPage(p, 'POST', `/processes/kill/${b.uid}`, { force: false })
  await sleep(400)
  const hide = await fromPage(p, 'DELETE', `/cards/${b.card}`)
  check('(준비) 종료 요청 + 실행 중 치우기', kill.status < 300 && hide.status === 200 && hide.body?.kind === 'terminal', [kill, hide])
  j = await joins(p, F, kb.card, 20000)
  check('끝나서 지워지면 선이 폴더 -> 연 카드로', j.ok && (await getCard(kb.card)).parentId === F, { ...j.last, keys: await edgeKeys(p) })
  check('부른 카드와 옛 선이 화면에서 사라짐', (await p.locator(item(b.card)).count()) === 0 && !(await edgeKeys(p)).includes(`${b.card}-${kb.card}`), await edgeKeys(p))
  // 지워진 카드 신호를 받으면 한 번 다시 읽고 404로 치움(desk.store refetch) -> 그 404만 콘솔 오류에서 뺌
  await sleep(300)
  for (let i = ERR.length - 1; i >= 0; i--) if (ERR[i].who === 'eg' && ERR[i].text.includes('404') && ERR[i].text.endsWith(` /api/cards/${b.card}`)) ERR.splice(i, 1)

  // 5. 부모가 없는 부른 카드를 닫으면 선이 없어짐
  const c = await mkTerm(hash, 'eg-c', { x: 2000, y: 56 })
  await waitFor(async () => (await p.locator(`${item(c.card)} .xterm`).count()) > 0, 10000)
  await takeSize(p, c)
  await waitLine(p, c.uid, /> /)
  const kc = await openKid(c)
  j = await joins(p, c.card, kc.card)
  check('(준비) 부모 없는 부른 카드의 이음선', kc.ok && j.ok, j.last)
  check('(준비) 끝난 부른 카드를 화면에서 닫음', await closeByUi(p, c), await edgeKeys(p))
  check('연 카드에 닿는 선이 없어짐', await waitFor(async () => !(await edgeKeys(p)).some((key) => key.endsWith(`-${kc.card}`)) && (await getCard(kc.card)).parentId === null, 5000), await edgeKeys(p))
  await sleep(1500) // 닫는 연출이 끝난 뒤 찍음
  check('닫은 카드가 화면에 안 남음', (await p.locator(item(c.card)).count()) === 0 && !(await p.locator('[data-board-host]').innerText()).includes(c.uid.slice(-8)), await p.locator('[data-board-host]').innerText())
  await shot(p, '33-edge-noparent')

  // 6. 새로 고쳐도 같음
  const before = await edgeKeys(p)
  await go(p, hash, [], '0,0,0.5')
  check('새로 고쳐도 이음선이 같음', await waitFor(async () => J(await edgeKeys(p)) === J(before), 8000), [before, await edgeKeys(p)])
}

// ===== 12. AI가 연 터미널의 크기 주인 = 마지막으로 만진 화면(PF6). "이 탭 크기로 맞추기"는 끝까지 안 누른다 =====
async function gOwner() {
  const hash = await newBoard('ow')
  const a = await mkTerm(hash, 'ow-a', { x: 40, y: 56 })
  const first = await newPage(await newCtx(), 'ow-first') // 먼저 붙고 안 만지는 화면
  await go(first, hash, [a.card])
  const second = await newPage(await newCtx(), 'ow-second')
  await go(second, hash, [a.card])
  const ownerOf = (page, uid) => page.evaluate((u) => document.querySelector(`[data-term-uid="${u}"]`)?.getAttribute('data-term-owner') ?? null, uid)
  const open = async (spot = {}) => {
    const r = await tool(a.token, 'open_terminal', { folder: '/tmp', ...spot })
    const card = Number(r.text.match(/터미널 (\d+)을/)?.[1])
    if (!card) throw new Error(r.text)
    const uid = (await getCard(card)).processUid
    for (const p of [first, second]) await p.waitForSelector(`${item(card)} .xterm`, { state: 'attached' })
    return { card, uid }
  }
  const touch = async (page) => {
    const h = await domBox(page, '[data-board-host]')
    await page.mouse.click(h.left + h.width - 60, h.top + h.height - 200)
    await sleep(3600) // 만짐은 3초에 한 번까지 알림
  }
  const owners = async (uid) => [await ownerOf(first, uid), await ownerOf(second, uid)]
  const isOwners = (uid, want) => waitFor(async () => J(await owners(uid)) === J(want), 4000)
  let nth = 0 // 앞서 잰 줄이 화면에 남아 있어 잴 때마다 표식을 다르게
  const ptyFits = async (page, t) => {
    await sleep(800)
    const tag = `stty${++nth}:`
    await tool(a.token, 'send_input', { terminal: t.card, text: `echo ${tag}$(stty size)` })
    const got = await waitLine(page, t.uid, new RegExp(`^${tag}\\d+ \\d+$`))
    const v = await page.evaluate((u) => { const h = window.__term.handleOf(u), f = h.fitSize(); return { term: `${h.term.rows} ${h.term.cols}`, fit: `${f?.rows} ${f?.cols}` } }, t.uid)
    return { ok: got === tag + v.term && got === tag + v.fit, got, ...v }
  }

  const t0 = await open()
  check('아무도 안 만졌으면 먼저 붙은 화면이 크기 주인', await isOwners(t0.uid, ['1', '0']), await owners(t0.uid))
  await touch(second)
  const t1 = await open({ width: 500, height: 300 })
  check('나중에 붙은 화면을 만졌으면 그 화면이 크기 주인', await isOwners(t1.uid, ['0', '1']), await owners(t1.uid))
  let f = await ptyFits(second, t1)
  check('연 크기에 셸(PTY)이 맞음', f.ok, f)
  const pl = await tool(a.token, 'place_terminal', { terminal: t1.card, width: 700, height: 420 })
  f = await ptyFits(second, t1)
  check('크기를 바꿔도 단추를 누르지 않고 셸(PTY)이 맞음', pl.ok && f.ok, [pl.text, f])
  check('place_terminal은 크기 주인을 안 바꿈', J(await owners(t1.uid)) === J(['0', '1']), await owners(t1.uid))
  await touch(first)
  check('다른 화면을 만져도 이미 연 터미널의 주인은 그대로', J(await owners(t1.uid)) === J(['0', '1']), await owners(t1.uid))
  const t2 = await open()
  check('먼저 붙은 화면을 나중에 만졌으면 그쪽이 새 터미널의 주인', await isOwners(t2.uid, ['1', '0']), await owners(t2.uid))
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
    lane(['small', gSmall], ['edge', gEdge], ['owner', gOwner]),
    lane(['phone', gPhone], ['place', gPlace]),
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
