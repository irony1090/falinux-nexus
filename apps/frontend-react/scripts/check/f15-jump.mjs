// F15 시험(NJ 알림 눌러 카드로): 셸의 NEXUS_PUSH_LINK(NJ-5) · 보낼 때 받는 사람별 링크 판정(NJ-4) · 링크로 도착하면 카메라만 카드로(NJ-3)
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f14 시험과 동시에 돌리지 않음.
// 실행: env -u NEXUS_PUSH_URL -u PUSH_KEY -u NEXUS_PUSH_KEY -u CLAUDECODE node scripts/check/f15-jump.mjs   환경변수: ONLY=api,screen STEP=<단계 이름 일부> SHOTS=1(도착 화면 out/f15/) KEEP=1 SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀)
// 판정은 앱 상수를 읽지 않고 셸 환경(/proc·터미널 글)·받은 알림 API·주소·카메라·화면 상자로만 한다. 기기 알림 누름 = 서비스 워커 message 사건을 흉내
import { chromium } from 'playwright-core'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, camOf, setGroup as setF4Group, settleCam, sleep, touchOf, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'
import { PANEL, clearInboxOf, inboxOf, itemOf, openPanel, sendFrom } from './f13-lib.mjs'
import { fitCenter } from './lib.mjs'

// 순서 의존: startEnv 전에 지움 — 시험을 돌리는 셸에 이 값이 있으면 worker가 물려받아(장비 환경이 앞섬) 셸 값 판정이 틀어짐
for (const k of ['NEXUS_PUSH_LINK', 'NEXUS_PUSH_URL', 'NEXUS_SERVICE_GUIDE', 'PUSH_KEY', 'NEXUS_PUSH_KEY']) delete process.env[k]

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f15')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 사진만 지움

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const SHELL = '{WORKER_SHELL}'
const EDITOR = '{WORKER_EDITOR}'
const PRINT = '#!/bin/sh\necho "LINK|$(printenv NEXUS_PUSH_LINK)|END"\nsleep 600\n'
const linkOf = (hash, uid) => `/b/${hash}?proc=${uid}`

// ===== 결과 =====
const results = []
const notes = []
let GROUP = 'setup'
let focus = null
let shotN = 0
const shots = []
function setGroup(g) {
  GROUP = g
  shotN = 0
  setF4Group(g)
}
function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : JSON.stringify(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 700) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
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
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
async function step(name, fn, limit = 120_000) {
  if (process.env.STEP && !name.includes(process.env.STEP)) return // 실패한 단계만 다시 돌릴 때
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
    await within(focus?.keyboard.press('Escape').catch(() => {}), 3000)
    await within(focus?.mouse.up().catch(() => {}), 3000)
  }
  await closeAll()
}

// ===== 창·계정 =====
const CTXS = []
const PC = { viewport: { width: 1280, height: 800 } }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const acc = {}
async function loginState(name) {
  const ctx = await T.browser.newContext()
  const r = await ctx.request.post(`${WEB_URL}/api/users/session`, { data: { identification: name, password: PW } })
  if (r.status() !== 200) throw new Error(`로그인 ${name}: ${r.status()}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}
async function account(key) {
  const name = `f15-${key}`
  const api = await T.env.makeUser(name)
  const state = await loginState(name)
  const pushKey = (await api.must('GET', '/push/config')).pushKey
  return (acc[key] = { key, name, api, uid: api.uid, state, pushKey })
}
// state: undefined = 그 계정으로 로그인한 창 / null = 로그인 안 한 창
async function open({ phone = false, who = 'a', state } = {}) {
  const ctx = await T.browser.newContext({ ...(phone ? PHONE : PC), locale: 'ko-KR', storageState: state === null ? undefined : acc[who].state })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), `${who}${phone ? '-phone' : ''}`)
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}

// ===== API =====
const A = () => acc.a.api
const cardsOf = async (hash, api = A()) => (await api.must('GET', `/boards/${hash}`)).cards
const patchCard = (id, body) => A().must('PATCH', `/cards/${id}`, body)
async function newBoard(name) {
  const hash = (await A().must('POST', '/boards', { name })).hash
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, { x: -4000, y: -4000 }) // 모아 보기 카드는 시험 자리에서 멀리
  return hash
}
async function mkZone(hash, rect, name, members) {
  const z = await A().must('POST', `/boards/${hash}/zones`, { name, ...rect })
  await A().must('PUT', `/zones/${z.id}/members`, { members })
  return z
}

// 실행·종료는 "탭 id가 붙은 요청"이라 따로 열어 둔 창에서 보냄(끝날 때까지 안 닫음)
let runner = null
async function asTab(method, path, body) {
  if (!runner) {
    const hash = (await A().must('POST', '/boards', { name: 'f15-runner' })).hash
    const ctx = await T.browser.newContext({ viewport: { width: 800, height: 600 }, storageState: acc.a.state })
    runner = await ctx.newPage()
    await runner.goto(`${WEB_URL}/b/${hash}?cam=0,0,1`)
    await runner.waitForSelector('[data-board-host]', { timeout: 20000 })
    await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
    await sleep(1500) // 탭 구독
  }
  return runner.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch('/api' + path, { method, headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId'), ...(body && { 'Content-Type': 'application/json' }) }, body: body ? JSON.stringify(body) : undefined })
      const t = await r.text()
      let b = t
      try {
        b = JSON.parse(t)
      } catch {}
      return { s: r.status, b }
    },
    { method, path, body },
  )
}

let devFolder = 0
let scriptPrint = 0
let scriptEdit = 0
const sub = () => T.env.instKey.split('#')[1]
const fileUrl = () => `/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub())}/exec`
const ran = (r, what) => {
  if (r.s !== 200) throw new Error(`${what} 실행 ${r.s} ${JSON.stringify(r.b).slice(0, 200)}`)
  return { uid: String(r.b.process.uid), id: r.b.card.id }
}
const execShell = async (place) => ran(await asTab('POST', fileUrl(), { folderId: devFolder, cmd: SHELL, cwd: T.env.fx, place }), '여기서 셸')
const execFile = async (place) => ran(await asTab('POST', fileUrl(), { folderId: devFolder, cmd: join(T.env.fx, 'link.sh'), cwd: T.env.fx, place }), '장비 파일')
const execEditor = async (place) => ran(await asTab('POST', fileUrl(), { folderId: devFolder, cmd: EDITOR, args: [join(T.env.fx, 'note.txt')], cwd: T.env.fx, place }), '장비 편집기')
const execScript = async (nodeId, place, type) => ran(await asTab('POST', '/processes/exec', { nodeId, authKey: T.env.instKey, place, ...(type && { type }) }), type === 'EDIT' ? '스크립트 편집' : '스크립트')
// 터미널 카드를 정확한 자리·크기에
async function termAt(hash, [x, y, w, h]) {
  const t = await execShell({ hash, at: { x, y } })
  const c = await patchCard(t.id, { x, y, w, h })
  return { ...t, rect: { x: c.x, y: c.y, w: c.w, h: c.h } }
}
async function closeTerm(t) {
  await asTab('POST', `/processes/kill/${t.uid}`, { force: true })
  await A().call('DELETE', `/cards/${t.id}?all=1`)
  await sleep(600)
}
// 실행 중 process의 시작 때 환경
async function procEnv(uid, ms = 10000) {
  let pid = null
  await waitFor(async () => (pid = (await A().must('GET', '/processes')).find((x) => String(x.uid) === uid)?.pid ?? null), ms, 200)
  if (!pid) return null
  let env = null
  await waitFor(() => (env = readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').filter(Boolean)).length > 0, 3000)
  return env && new Map(env.map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
}
async function printed(uid, ms = 12000) {
  let text = ''
  await waitFor(async () => {
    const r = await A().call('GET', `/processes/snapshot/${uid}`)
    text = r.status === 200 && r.body?.data ? Buffer.from(r.body.data, 'base64').toString('utf8') : ''
    return /LINK\|.*\|END/.test(text)
  }, ms, 200)
  return /LINK\|(.*)\|END/.exec(text)?.[1] ?? null
}
const termText = (page, uid) =>
  page.evaluate((u) => {
    const b = window.__term?.handleOf(u)?.term?.buffer.active
    let out = ''
    for (let i = 0; b && i < b.length; i++) out += b.getLine(i)?.translateToString(true) ?? ''
    return out
  }, uid)

// from -> 받는 사람들에게 link로 한 번 보내고, 각 사람이 받은 알림의 link를 돌려줌
let sendN = 0
async function delivered(from, tos, link) {
  const title = `f15-${++sendN}`
  const r = await sendFrom(acc[from], { to: tos.map((k) => acc[k].pushKey), title, link })
  if (r.status !== 200 || r.body?.sent?.length !== tos.length) throw new Error(`보내기 전제 실패 ${r.status} ${JSON.stringify(r.body)}`)
  const out = {}
  for (const k of tos) out[k] = (await inboxOf(acc[k])).find((x) => x.title === title)?.link
  return out
}
const linkCheck = async (name, from, link, want) => {
  const got = await delivered(from, Object.keys(want), link)
  return check(name, Object.entries(want).every(([k, v]) => got[k] === v), { sent: link, want, got })
}

// ============================================================ api
async function gApi() {
  const h1 = await newBoard('f15-api'), h2 = await newBoard('f15-api-other')
  const def = (await A().must('GET', '/boards')).find((b) => b.isDefault).hash
  // a = 주인 · b = 카드가 든 구역에 보기 · d = 다른 탁자 구역만 · e = 같은 탁자의 다른 구역만
  await mkZone(h1, { x: 1960, y: 1560, w: 720, h: 480 }, '카드 구역', [{ userId: acc.b.uid, level: 10 }])
  await mkZone(h1, { x: -2000, y: -2000, w: 600, h: 400 }, '빈 구역', [{ userId: acc.e.uid, level: 10 }])
  await mkZone(h2, { x: 0, y: 0, w: 600, h: 400 }, '다른 구역', [{ userId: acc.d.uid, level: 10 }])
  let shell = null

  await step('셸에 넣는 값(NJ-5)', async () => {
    shell = await termAt(h1, [2000, 1600, 560, 320])
    const env = await procEnv(shell.uid)
    check('여기서 셸: NEXUS_PUSH_LINK = /b/<카드 탁자>?proc=<응답 uid>', env?.get('NEXUS_PUSH_LINK') === linkOf(h1, shell.uid), { got: env?.get('NEXUS_PUSH_LINK') ?? null, want: linkOf(h1, shell.uid), url: env?.has('NEXUS_PUSH_URL') })

    const p = await open()
    await p.goto(`${WEB_URL}/b/${h1}?cam=-1900,-1500,1`)
    await p.waitForSelector(`[data-board-item="${shell.id}"] .xterm`, { timeout: 20000 })
    await waitFor(async () => /f4\$/.test(await termText(p, shell.uid)), 12000)
    await p.locator(`[data-board-item="${shell.id}"] .xterm`).click()
    await p.keyboard.type('printenv NEXUS_PUSH_LINK')
    await p.keyboard.press('Enter')
    const want = linkOf(h1, shell.uid)
    check('여기서 셸에서 `printenv NEXUS_PUSH_LINK` 출력 = 그 링크', await waitFor(async () => (await termText(p, shell.uid)).includes(want), 8000), { want, text: (await termText(p, shell.uid)).slice(-200) })

    const s = await execScript(scriptPrint, { hash: h1, at: { x: 600, y: 0 } })
    const out = await printed(s.uid)
    check('스크립트 실행: printenv 출력 = /b/<카드 탁자>?proc=<uid>', out === linkOf(h1, s.uid), { out, want: linkOf(h1, s.uid) })
    check('스크립트 실행: 터미널 카드가 그 탁자에 있음(전제)', (await cardsOf(h1)).some((c) => c.id === s.id))

    const f = await execFile()
    const fout = await printed(f.uid)
    check('장비 파일 실행(자리 안 줌): 값의 탁자 = 기본 탁자', fout === linkOf(def, f.uid), { fout, want: linkOf(def, f.uid) })
    check('장비 파일 실행: 터미널 카드가 기본 탁자에 있음(전제)', (await cardsOf(def)).some((c) => c.id === f.id))
  })

  await step('편집·편집기 실행에는 없음', async () => {
    const es = await execScript(scriptEdit, { hash: h1, at: { x: 0, y: 700 } }, 'EDIT')
    const e1 = await procEnv(es.uid)
    check('스크립트 편집(EDIT): 환경을 읽었고 NEXUS_PUSH_LINK 없음', !!e1?.has('PATH') && !e1.has('NEXUS_PUSH_LINK'), { read: !!e1, link: e1?.get('NEXUS_PUSH_LINK') })
    const ed = await execEditor({ hash: h1, at: { x: 700, y: 700 } })
    const e2 = await procEnv(ed.uid)
    check('장비 편집기: 환경을 읽었고 NEXUS_PUSH_LINK 없음', !!e2?.has('PATH') && !e2.has('NEXUS_PUSH_LINK'), { read: !!e2, link: e2?.get('NEXUS_PUSH_LINK') })
  })

  await step('받는 사람별 링크 판정(NJ-4)', async () => {
    if (!shell) return void skip('받는 사람별 링크 판정', '셸 실행 실패')
    check('전제: 구역 방문자 b에게 그 카드가 보임', (await cardsOf(h1, acc.b.api)).some((c) => c.id === shell.id))
    check('전제: e(같은 탁자 다른 구역)에게는 그 카드가 안 보임', !(await cardsOf(h1, acc.e.api)).some((c) => c.id === shell.id))
    const good = linkOf(h1, shell.uid)
    await linkCheck('본인(주인)에게: 링크 그대로', 'a', good, { a: good })
    await linkCheck('권한 없는 계정(다른 탁자 구역만)에게: 링크 = ""', 'a', good, { d: '' })
    await linkCheck('같은 탁자 다른 구역 사람에게: 링크 = ""', 'a', good, { e: '' })
    await linkCheck('카드가 든 구역에 보기인 사람에게: 링크 그대로', 'a', good, { b: good })
    await linkCheck('한 번에 넷에게: 사람마다 따로 판정', 'a', good, { a: good, b: good, d: '', e: '' })
    await linkCheck('보낸 사람이 권한 없어도 받는 사람(주인) 기준으로 링크 그대로', 'd', good, { a: good })

    await linkCheck('모르는 uid: 링크 = ""', 'a', linkOf(h1, 'f15nouid00000000'), { a: '' })
    const gone = await termAt(h1, [-900, 0, 560, 320])
    await closeTerm(gone)
    check('전제: 닫은 카드가 탁자에 없음', !(await cardsOf(h1)).some((c) => c.id === gone.id))
    await linkCheck('닫힌 카드: 링크 = ""', 'a', linkOf(h1, gone.uid), { a: '' })

    await linkCheck('탁자 hash가 다르면 카드가 있는 탁자로 고쳐 넣음', 'a', linkOf(h2, shell.uid), { a: good })
    await linkCheck('없는 탁자 hash도 카드가 있는 탁자로 고쳐 넣음', 'a', linkOf('000000000000', shell.uid), { a: good })
    await linkCheck('권한 없는 사람에게는 hash를 고쳐 주지 않음(빈 값)', 'a', linkOf(h2, shell.uid), { d: '' })

    for (const link of ['/settings', `/b/${h1}`, `/b/${h1}?cam=0,0,1`, `/settings?proc=${shell.uid}`]) await linkCheck(`다른 모양의 링크는 그대로: ${link.replace(h1, '<hash>').replace(shell.uid, '<uid>')}`, 'a', link, { a: link, d: link })
  })

  await step('카드가 다른 탁자로 옮겨진 뒤', async () => {
    const h3 = await newBoard('f15-api-del')
    const t = await termAt(h3, [0, 0, 560, 320])
    await A().must('DELETE', `/boards/${h3}`)
    check('전제: 탁자를 지우면 실행 중 카드가 기본 탁자로 옮겨짐', await waitFor(async () => (await cardsOf(def)).some((c) => c.id === t.id), 6000))
    await linkCheck('옛 탁자 hash로 보내면 지금 탁자(기본) hash로 고쳐 넣음', 'a', linkOf(h3, t.uid), { a: linkOf(def, t.uid) })
  })

  await step('관리자 전역 변수로는 못 넣음', async () => {
    for (const name of ['NEXUS_PUSH_LINK', 'nexus_push_link']) {
      const r = await A().call('POST', '/admin/env', { name, value: '/x' })
      check(`POST /admin/env ${name} = 400`, r.status === 400, r)
    }
  })
  for (const k of ['a', 'b', 'd', 'e']) await clearInboxOf(acc[k])
}

// ============================================================ screen
const item = (id) => `[data-board-item="${id}"]`
const rectOf = (page, s) =>
  page.locator(s).first().evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
const procGone = (page) => !new URL(page.url()).searchParams.has('proc')
const pathOf = (page) => new URL(page.url()).pathname
const histLen = (page) => page.evaluate(() => history.length)
// HD1 맞춤(기준 배율 50%로 다 들어가면 50%, 아니면 카드 전체) 상태
async function fitState(page, id) {
  const host = await rectOf(page, '[data-board-host]'), box = await rectOf(page, item(id))
  return fitCenter(host, box, (await camOf(page))?.s)
}
const sameCam = (a, b) => !!a && !!b && Math.abs(a.s - b.s) < 0.003 && Math.abs(a.tx - b.tx) < 2 && Math.abs(a.ty - b.ty) < 2
const urlCam = (page) => {
  const [tx, ty, s] = (new URL(page.url()).searchParams.get('cam') ?? '').split(',').map(Number)
  return s ? { tx, ty, s } : null
}
// 고른 고리·선택·터미널 포커스(고리 = 카드의 테두리 div 색이 투명이 아님)
const marks = (page) =>
  page.evaluate(() => ({
    ring: [...document.querySelectorAll('[data-board-item]')]
      .filter((it) => [...it.children].some((c) => c.style.pointerEvents === 'none' && c.style.borderStyle === 'solid' && !c.hasAttribute('data-board-mark') && getComputedStyle(c).borderTopColor !== 'rgba(0, 0, 0, 0)'))
      .map((it) => it.getAttribute('data-board-item')),
    picked: document.querySelectorAll('[data-board-picked]').length,
    focus: document.activeElement?.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? null,
  }))
async function ready(page, ids = []) {
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
  await settleCam(page)
  await sleep(500) // 주소 cam 쓰기(움직임이 멈춘 뒤)
}
async function goTo(page, path, ids = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(WEB_URL + path)
  await ready(page, ids)
}
async function arrive(page, name, term, { plain = true } = {}) {
  await waitFor(async () => procGone(page) && (await fitState(page, term.id)).ok, 10000, 150)
  await settleCam(page)
  const st = await fitState(page, term.id)
  check(`${name}: 카드에 맞춤(50%로 들어가면 50%, 아니면 전체가 들어가게 · 가운데)`, st.ok, st)
  check(`${name}: 주소에 proc 없음`, procGone(page), page.url())
  await sleep(1200) // 늦게 오는 주소 cam 쓰기·다시 그리기에 되돌아가지 않는지
  const late = await fitState(page, term.id)
  check(`${name}: 1.2초 뒤에도 그대로`, late.ok, late)
  const live = await camOf(page), saved = urlCam(page)
  check(`${name}: 주소 cam = 맞춘 카메라`, sameCam(saved, live), { url: saved, live })
  const m = await marks(page)
  check(`${name}: 그 카드를 고르지 않고 터미널 포커스도 안 줌`, !m.ring.includes(String(term.id)) && m.focus !== term.uid && (!plain || (!m.ring.length && !m.picked && m.focus === null)), m)
}
async function stays(page, name, cam, term) {
  await settleCam(page)
  await sleep(1500)
  const now = await camOf(page)
  const fit = await fitState(page, term.id)
  check(`${name}: 카메라가 그대로(카드로 안 튐)`, sameCam(now, cam) && !fit.ok, { want: cam, got: now })
}
// 빈 바탕에서 카메라를 옮겨 놓음: PC = 휠(배율이 바뀜, 왼쪽 끌기는 판을 안 옮김) · 폰 = 한 손가락 끌기(놓기 전에 멈춰 관성 없음)
async function panAway(page, phone) {
  const before = await camOf(page)
  const at = await page.evaluate((w) => {
    for (let y = 90; y < innerHeight - 90; y += 30)
      for (let x = w; x > 20; x -= 30) {
        const el = document.elementFromPoint(x, y)
        if (el?.closest('[data-board-host]') && !el.closest('[data-board-item], [data-board-ui]')) return { x, y }
      }
    return null
  }, phone ? 350 : 110)
  if (!at) throw new Error('전제: 빈 바탕을 못 찾음')
  if (phone) {
    const t = await touchOf(page), to = { x: at.x - 300, y: at.y }
    await t.start(at)
    for (let i = 1; i <= 12; i++) (await t.move({ x: at.x - 25 * i, y: at.y }), await sleep(20))
    await sleep(250)
    await t.move(to)
    await t.end()
  } else {
    await page.mouse.move(at.x, at.y)
    await page.keyboard.down('Control') // Ctrl+휠 = 축소(WP: Ctrl 없는 휠은 이동만)
    for (let i = 0; i < 4; i++) (await page.mouse.wheel(0, 400), await sleep(60))
    await page.keyboard.up('Control')
  }
  await settleCam(page)
  await sleep(700) // 주소 cam 쓰기
  const after = await camOf(page)
  if (Math.abs(after.tx - before.tx) < 100 && Math.abs(after.s - before.s) < 0.05) throw new Error(`전제: 카메라가 안 옮겨짐 ${JSON.stringify({ before, after, at })}`)
  return after
}
async function openLink(page, title, phone) {
  await openPanel(page, phone)
  const b = itemOf(page, title).locator('[data-act=inbox-open]')
  await (phone ? b.tap() : b.click())
  check(`\`열기\`(${title}): 패널이 닫힘`, await waitFor(async () => (await page.locator(PANEL).count()) === 0, 4000))
}
// 기기 알림 누름 흉내: 서비스 워커가 보내는 message(push.store의 받는 곳을 그대로 지남)
const notifyClick = (page, link) => page.evaluate((l) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'push:open', link: l } })), link)

async function gScreen(phone, fx) {
  const who = phone ? '폰' : 'PC'
  const { hash, other, t1, t2, big, gone } = fx
  const link = linkOf(hash, t1.uid)
  const ids = [t1.id, t2.id, big.id]
  const FAR = 'cam=0,0,1'

  await step(`${who} 새로 열기 · 새로고침`, async () => {
    const p = await open({ phone })
    await goTo(p, `/b/${hash}?${FAR}`, ids)
    const box = await rectOf(p, item(t1.id))
    check(`${who} 전제: cam=0,0,1이면 카드가 화면 밖`, box.x > p.viewportSize().width || box.y > p.viewportSize().height, box)
    const n0 = await histLen(p)
    await p.goto(`${WEB_URL}/b/${hash}?${FAR}&proc=${t1.uid}&f15=1`)
    await ready(p, ids)
    await arrive(p, `${who} 링크로 새로 열기(먼 cam)`, t1)
    check(`${who} 뒤로 가기 기록은 연 것 하나만 늘어남`, (await histLen(p)) === n0 + 1, { n0, now: await histLen(p) })
    const q = new URL(p.url()).searchParams
    check(`${who} proc만 지우고 다른 값(cam·f15)은 남음`, q.has('cam') && q.get('f15') === '1', p.url())
    if (process.env.SHOTS) await p.screenshot({ path: `${OUT}/arrive-${phone ? 'phone' : 'pc'}.png` })

    const moved = await panAway(p, phone)
    await p.reload()
    await ready(p, ids)
    await stays(p, `${who} 새로고침`, moved, t1)

    await p.goto(`${WEB_URL}${link}`)
    await ready(p, ids)
    await arrive(p, `${who} cam 없이 링크로 열기`, t1)

    await p.goto(`${WEB_URL}${linkOf(hash, big.uid)}`)
    await ready(p, ids)
    await arrive(p, `${who} 화면보다 큰 카드`, big)
    check(`${who} 큰 카드는 기준 배율 50%보다 작게 맞춤`, (await camOf(p)).s < 0.49, await camOf(p))
  })

  await step(`${who} 같은 탁자에서 \`열기\` · 뒤로/앞으로`, async () => {
    const p = await open({ phone })
    await goTo(p, `/b/${hash}?${FAR}`, ids)
    const n0 = await histLen(p)
    await openLink(p, 'F15-T1', phone)
    await arrive(p, `${who} 같은 탁자 \`열기\``, t1)
    check(`${who} \`열기\` 한 번 = 기록 하나 늘어남(proc 지우기는 안 늘림)`, (await histLen(p)) === n0 + 1, { n0, now: await histLen(p) })
    await panAway(p, phone)
    await openLink(p, 'F15-T1', phone)
    await arrive(p, `${who} 같은 알림 다시 \`열기\``, t1)

    const moved = await panAway(p, phone)
    await p.goBack()
    await sleep(500)
    check(`${who} 뒤로: 같은 탁자 · proc 없음`, pathOf(p) === `/b/${hash}` && procGone(p), p.url())
    await stays(p, `${who} 뒤로`, moved, t1)
    await p.goForward()
    await sleep(500)
    check(`${who} 앞으로: proc 없음`, procGone(p), p.url())
    await stays(p, `${who} 앞으로`, moved, t1)
  })

  await step(`${who} 다른 탁자에서 \`열기\` · 뒤로/앞으로`, async () => {
    const p = await open({ phone })
    await goTo(p, `/b/${other}`)
    await openLink(p, 'F15-T1', phone)
    check(`${who} 다른 탁자에서 \`열기\`: 그 탁자로 이동`, await waitFor(() => pathOf(p) === `/b/${hash}`, 8000), p.url())
    await arrive(p, `${who} 다른 탁자에서 \`열기\``, t1)
    const moved = await panAway(p, phone)
    await p.goBack()
    check(`${who} 뒤로: 앞 탁자 · proc 없음`, await waitFor(() => pathOf(p) === `/b/${other}` && procGone(p), 6000), p.url())
    await sleep(1500)
    check(`${who} 뒤로: 1.5초 뒤에도 앞 탁자(카드로 다시 안 튐)`, pathOf(p) === `/b/${other}` && procGone(p), p.url())
    await p.goForward()
    await waitFor(() => pathOf(p) === `/b/${hash}`, 6000)
    await ready(p, ids)
    check(`${who} 앞으로: 그 탁자 · proc 없음`, pathOf(p) === `/b/${hash}` && procGone(p), p.url())
    await stays(p, `${who} 앞으로(다시 그린 탁자)`, moved, t1)
  })

  await step(`${who} 기기 알림 누름(흉내)`, async () => {
    const p = await open({ phone })
    await goTo(p, `/b/${hash}?${FAR}`, ids)
    check(`${who} 전제: 서비스 워커 message를 흉내 낼 수 있음`, await p.evaluate(() => 'serviceWorker' in navigator))
    const n0 = await histLen(p)
    await notifyClick(p, link)
    await arrive(p, `${who} 알림 누름(같은 탁자)`, t1)
    check(`${who} 알림 누름 = 기록 하나 늘어남`, (await histLen(p)) === n0 + 1, { n0, now: await histLen(p) })
    await panAway(p, phone)
    await notifyClick(p, link)
    await arrive(p, `${who} 같은 알림 다시 누름`, t1)

    await goTo(p, `/b/${other}`)
    await notifyClick(p, link)
    check(`${who} 알림 누름(다른 탁자): 그 탁자로`, await waitFor(() => pathOf(p) === `/b/${hash}`, 8000), p.url())
    await arrive(p, `${who} 알림 누름(다른 탁자)`, t1)
  })

  if (!phone) {
    await step('PC 다른 터미널에 입력 중 알림 누름', async () => {
      const p = await open()
      const typingOn = async () => {
        await goTo(p, linkOf(hash, t2.uid), ids)
        await waitFor(async () => (await fitState(p, t2.id)).ok, 8000)
        await settleCam(p)
        await p.locator(`${item(t2.id)} .xterm`).click()
        await sleep(900) // 포커스가 늦게 카메라를 맞추는 것이 끝난 뒤
      }
      await typingOn()
      const m = await marks(p)
      check('대조군: 터미널을 누르면 고리·포커스가 잡힘(판정 방법 확인)', m.ring.includes(String(t2.id)) && m.focus === t2.uid, m)
      await notifyClick(p, link)
      await arrive(p, 'PC 입력 중 알림 누름', t1, { plain: false })

      // 알림을 눌러 창이 앞으로 올 때의 순서 흉내: 브라우저가 옛 입력칸에 포커스를 되돌린(focusin) 바로 뒤에 서비스 워커 message
      await typingOn()
      await p.evaluate((l) => {
        const el = document.activeElement
        el.blur()
        el.focus()
        navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'push:open', link: l } }))
      }, link)
      await arrive(p, 'PC 포커스가 되돌아온 직후 알림 누름', t1, { plain: false })

      await typingOn()
      await openLink(p, 'F15-T1', false)
      await arrive(p, 'PC 입력 중 종 -> `열기`', t1, { plain: false })
    })
  }

  await step(`${who} 닫힌 카드의 링크`, async () => {
    const p = await open({ phone })
    for (const [label, uid] of [['닫힌 카드', gone.uid], ['모르는 uid', 'f15nouid00000000']]) {
      await goTo(p, `/b/${hash}?cam=100,100,1&proc=${uid}`, ids)
      check(`${who} ${label}: 탁자는 열리고 proc 지워짐`, (await waitFor(() => procGone(p), 8000)) && pathOf(p) === `/b/${hash}`, p.url())
      await sleep(1500)
      check(`${who} ${label}: 카메라는 주소의 cam 그대로`, sameCam(await camOf(p), { s: 1, tx: 100, ty: 100 }), await camOf(p))
      check(`${who} ${label}: 오류 표시 없음`, (await p.locator('.MuiSnackbar-root, [role=alert]').count()) === 0)
    }
    await goTo(p, `/b/${hash}`, ids)
    const usual = await camOf(p)
    await goTo(p, linkOf(hash, gone.uid), ids)
    await sleep(1500)
    check(`${who} 닫힌 카드 · cam 없음: 평소 열기와 같은 카메라`, procGone(p) && sameCam(await camOf(p), usual), { usual, got: await camOf(p) })
    await goTo(p, `/b/${hash}?cam=100,100,1`, ids)
    await openLink(p, 'F15-닫힘', phone)
    await sleep(1500)
    check(`${who} 닫힌 카드 \`열기\`(같은 탁자): 카메라 그대로 · proc 지워짐`, procGone(p) && sameCam(await camOf(p), { s: 1, tx: 100, ty: 100 }), { url: p.url(), cam: await camOf(p) })
  })

  await step(`${who} 로그인 풀린 채 링크`, async () => {
    const p = await open({ phone, state: null })
    await p.goto(WEB_URL + link)
    await p.waitForSelector('input[name=identification]', { timeout: 20000 })
    const back = new URL(p.url()).searchParams.get('redirect')
    check(`${who} 로그인 화면이 원래 주소(proc 포함)를 들고 있음`, back === link, p.url())
    await p.locator('input[name=identification]').fill(acc.a.name)
    await p.locator('input[name=password]').fill(PW)
    await p.getByRole('button', { name: '로그인', exact: true }).click()
    await ready(p, ids)
    check(`${who} 로그인 뒤 그 탁자`, pathOf(p) === `/b/${hash}`, p.url())
    await arrive(p, `${who} 로그인 뒤 도착`, t1)
  })
}

// 화면 묶음 준비: 탁자 둘 + 터미널(가까이 있지 않게), b가 주인 a에게 알림 두 개
async function screenFixture() {
  const hash = await newBoard('f15-화면'), other = await newBoard('f15-다른화면')
  const t1 = await termAt(hash, [2400, 1800, 560, 320])
  const t2 = await termAt(hash, [-2000, 900, 560, 320])
  const big = await termAt(hash, [-400, -3500, 1800, 2000]) // 50%에도 안 들어가는 크기(폰에서도 최소 20% 위)
  const gone = await termAt(hash, [900, 2800, 560, 320])
  await mkZone(await newBoard('f15-알림구역'), { x: 0, y: 0, w: 400, h: 300 }, '알림', [{ userId: acc.b.uid, level: 10 }])
  await clearInboxOf(acc.a)
  for (const [title, t] of [['F15-T1', t1], ['F15-닫힘', gone]]) {
    const r = await sendFrom(acc.b, { to: [acc.a.pushKey], title, link: linkOf(hash, t.uid) })
    if (r.status !== 200 || r.body?.sent?.length !== 1) throw new Error(`알림 준비 실패 ${r.status} ${JSON.stringify(r.body)}`)
  }
  await closeTerm(gone) // 보낸 뒤에 닫음 = 받은 알림의 링크는 남고 카드만 없음
  return { hash, other, t1, t2, big, gone }
}

// ============================================================ 실행기
const GROUPS = [
  ['api', gApi],
  ['screen', async () => {
    const fx = await screenFixture()
    await gScreen(false, fx)
    await gScreen(true, fx)
  }],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}

const hard = setTimeout(() => {
  console.log('시간 초과(10분) — 중단하고 정리')
  process.kill(process.pid, 'SIGTERM')
}, 10 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  writeFileSync(join(env.fx, 'link.sh'), PRINT)
  chmodSync(join(env.fx, 'link.sh'), 0o755)
  writeFileSync(join(env.fx, 'note.txt'), 'f15\n')
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await (await T.browser.newContext(PC)).newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await warm.context().close()

  for (const k of ['a', 'b', 'd', 'e']) await account(k) // 첫 회원 a = 관리자
  await env.startWorker(acc.a.api)
  devFolder = await mkNode(A(), 'FOLDER', 'f15-dev', { dev: MAIN })
  scriptPrint = await mkNode(A(), 'SCRIPT', 'link.sh', { parent: devFolder, content: PRINT })
  scriptEdit = await mkNode(A(), 'SCRIPT', 'edit.sh', { parent: devFolder, content: PRINT })

  for (const [key, fn] of GROUPS.filter(([g]) => !ONLY.length || ONLY.includes(g))) {
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  const bad = unexpectedErrors()
  check('페이지 오류(pageerror)·콘솔 오류 없음', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
  info(`콘솔 오류 ${ERR.length}건`)
  const five = [...FIVE.map((e) => e.text), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await within(T.browser?.close().catch(() => {}), 15000)
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', await waitFor(() => !dbExists(), 15000))
  }
}

console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
const count = (list, s) => list.filter((r) => r.status === s).length
for (const g of new Set(results.map((r) => r.group))) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${count(r, 'PASS')} | ${count(r, 'FAIL')} | ${count(r, 'SKIP')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${count(results, 'PASS')} · 실패 ${fails.length} · 건너뜀 ${count(results, 'SKIP')} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 500) : ''}`)
if (notes.length) for (const n of notes) console.log(`  NOTE [${n.group}] ${n.text}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
