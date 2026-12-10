// F9 시험: shell 환경 변수 프리셋(작업C) — 모아 보기 카드 `환경 변수` 탭 · 입력 중 바로 확인 · 실행 결과(스냅샷) · 비공개 · 방문자 · 폰 폭
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker(장비 f4-chk) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f8 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f9-userenv.mjs   환경변수: ONLY=tab,check,run,privacy,visitor,phone SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 스크린샷 = scripts/check/out/f9/. 기준 = vault REF-user-env.md(결정 E1~E9). 화면 값(글자·개수)은 앱 상수를 읽지 않고 여기에 직접 적었다
import { chromium } from 'playwright-core'
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Api, MAIN, PW, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, allow, dragTo, setGroup as setF4Group, settleCam, sleep, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f9')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 스크린샷만 지움

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14
const DLG = '[data-app-dialog]'
const ENVDLG = '[data-dialog="env-text"]'
const RESERVED = 'NEXUS_로 시작하는 이름과 TERM은 쓸 수 없습니다'

// ===== 결과 =====
const results = []
const notes = []
let GROUP = '?'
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
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 600) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
function info(text) {
  notes.push({ group: GROUP, text })
  console.log(`NOTE  [${GROUP}] ${text}`)
}
async function expect(name, read, ok, ms = 8000) {
  let last
  const done = await waitFor(async () => ok((last = await read())), ms)
  return check(name, !!done, last === undefined ? '값 없음' : last)
}
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
async function step(name, fn, limit = 120_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 5).join(' / '))
    await within(focus?.keyboard.press('Escape').catch(() => {}), 3000)
    await within(focus?.mouse.up().catch(() => {}), 3000)
  }
}
const shot = async (page, name) => {
  await Promise.all(shots)
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

// ===== 창·계정 =====
const CTXS = []
const acc = {}
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
async function loginState(name) {
  const ctx = await T.browser.newContext()
  const r = await ctx.request.post(`${WEB_URL}/api/users/session`, { data: { identification: name, password: PW } })
  if (r.status() !== 200) throw new Error(`로그인 ${name}: ${r.status()}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}
async function account(key) {
  const name = `f9chk-${key}`
  const api = await T.env.makeUser(name)
  return (acc[key] = { key, name, api, uid: api.uid, state: await loginState(name) })
}
const dialogs = [] // 브라우저 기본 대화상자(confirm·alert) 기록 — 앱 창만 써야 함
async function open(who = 'a', { phone = false } = {}) {
  const ctx = await T.browser.newContext({ ...(phone ? PHONE : { viewport: { width: 1500, height: 900 } }), locale: 'ko-KR', storageState: acc[who].state })
  CTXS.push(ctx)
  const page = watch(await ctx.newPage(), `${who}${phone ? '-phone' : ''}`)
  page.on('dialog', (d) => {
    dialogs.push(`${d.type()}: ${d.message()}`)
    void d.dismiss().catch(() => {})
  })
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  runners.clear()
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}

// ===== API =====
const A = () => acc.a.api
const B = () => acc.b.api
const C = () => acc.c.api
const cardsOf = async (hash, api = A()) => (await api.must('GET', `/boards/${hash}`)).cards
const patchCard = (id, body) => A().must('PATCH', `/cards/${id}`, body)
const FX = () => join(T.env.fx, 'f9')
const WORKHOME = () => join(T.env.work, 'home')

// 시험 스크립트: NXT_* 와 HOME 만 `ENV|이름=값` 줄로 찍고 오래 돎(스냅샷은 실행 중에만 읽힘)
const SHOW = `#!/bin/sh\nenv | grep -Ei '^(nxt_|home=)' | sort | sed 's/^/ENV|/'\necho SHOW-DONE\nsleep 600\n`

// 프리셋 만들기(API): vars = [이름, 값, 켜짐=true]
async function mkPreset(api, name, { def = false, vars = [] } = {}) {
  const p = await api.must('POST', '/env-presets', { name })
  const out = []
  for (const [n, v, en = true] of vars) out.push(await api.must('POST', `/env-presets/${p.id}/vars`, { name: n, value: v, enabled: en }))
  if (def) await api.must('PATCH', `/env-presets/${p.id}`, { isDefault: true })
  return { ...p, isDefault: def, vars: out }
}
const wipe = async (api) => {
  for (const p of await api.must('GET', '/env-presets')) await api.call('DELETE', `/env-presets/${p.id}`)
}
const presetList = (api = A()) => api.must('GET', '/env-presets')

// 실행·종료는 "탭 id가 붙은 요청"이라 브라우저 창에서 보냄(그 계정의 쿠키 + 접속 중인 탭 id)
const runners = new Map()
async function runner(who) {
  if (runners.has(who)) return runners.get(who)
  const api = acc[who].api
  const hash = (await api.must('POST', '/boards', { name: `f9-runner-${who}` })).hash
  const page = await open(who)
  await page.goto(`${WEB_URL}/b/${hash}?cam=0,0,1`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
  await sleep(1500) // 탭 구독
  const r = { page, hash }
  runners.set(who, r)
  return r
}
async function call(who, method, path, body) {
  const { page } = await runner(who)
  return page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch('/api' + path, { method, headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId'), ...(body && { 'Content-Type': 'application/json' }) }, body: body ? JSON.stringify(body) : undefined })
      const t = await r.text()
      let b = t
      try {
        b = JSON.parse(t)
      } catch {}
      return { s: r.status, b, t }
    },
    { method, path, body },
  )
}
const sub = () => T.env.instKey.split('#')[1]
const execScript = (who, nodeId, extra = {}) => call(who, 'POST', '/processes/exec', { nodeId, authKey: T.env.instKey, ...extra })
const execFile = (who, cmd, extra = {}) => call(who, 'POST', `/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub())}/exec`, { folderId: devFolder, cmd, cwd: FX(), ...extra })
async function killAll(who) {
  const list = (await call(who, 'GET', '/processes')).b
  for (const pr of Array.isArray(list) ? list : []) await call(who, 'POST', `/processes/kill/${pr.uid}`, { force: true })
}

// 탁자의 터미널 카드를 끝내고 치움(쌓인 카드가 다른 카드의 버튼을 덮어 누를 수 없게 되는 것을 막음)
async function dropTerms(hash, who = ['a']) {
  for (const w of who) await killAll(w).catch(() => {})
  for (const c of (await cardsOf(hash)).filter((x) => x.kind === 'terminal')) await A().call('DELETE', `/cards/${c.id}?all=1`)
  await sleep(400)
}

// 터미널 출력(스냅샷) -> 변수 표. SHOW-DONE 줄이 나올 때까지 기다림
const snapText = async (api, uid) => {
  const r = await api.call('GET', `/processes/snapshot/${uid}`)
  return r.status === 200 && r.body?.data ? Buffer.from(r.body.data, 'base64').toString('utf8') : ''
}
const lines = (t) => t.split(/\r?\n/)
const envMap = (t) => {
  const m = new Map()
  for (const raw of lines(t)) {
    // 셸이 줄 앞에 붙이는 제어 문자(\x1b[?2004l 등)와 \r 앞쪽을 걷어냄
    const l = raw.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split('\r').pop()
    const x = /^ENV\|([^=]+)=(.*)$/.exec(l)
    if (x) m.set(x[1], x[2])
  }
  return m
}
async function readEnv(api, uid, ms = 12000) {
  let text = ''
  await waitFor(async () => /^SHOW-DONE\s*$/m.test((text = await snapText(api, uid))), ms, 200)
  return { text, map: envMap(text) }
}
// 기대: has = {이름: 값}, lacks = [이름] -> 어긋난 것만 모아 한 항목으로
function expectEnv(label, got, { has = {}, lacks = [] }) {
  const bad = []
  for (const [k, v] of Object.entries(has)) if (got.map.get(k) !== v) bad.push(`${k}: 기대 ${v} 받음 ${got.map.get(k) ?? '없음'}`)
  for (const k of lacks) if (got.map.has(k)) bad.push(`${k} 있으면 안 됨(${got.map.get(k)})`)
  return check(label, got.text.includes('SHOW-DONE') && !bad.length, bad.length ? { bad, snapshot: got.text.slice(-400) } : '')
}
// 새로 생긴 터미널 카드의 process uid
async function newTerm(hash, before, api = A(), ms = 15000) {
  let found
  await waitFor(async () => (found = (await cardsOf(hash, api)).find((c) => c.kind === 'terminal' && c.processUid && !before.has(c.id))), ms, 200)
  return found
}
const termIds = async (hash, api = A()) => new Set((await cardsOf(hash, api)).filter((c) => c.kind === 'terminal').map((c) => c.id))
// 실행 중 process의 시작 때 환경(/proc) — 셸·편집기처럼 출력에 환경을 안 찍는 것을 볼 때
async function procEnv(uid, ms = 8000) {
  let pid = null
  await waitFor(async () => (pid = (await A().must('GET', '/processes')).find((x) => x.uid === uid)?.pid ?? null), ms, 200)
  if (!pid) return { pid: null, text: null }
  try {
    return { pid, text: readFileSync(`/proc/${pid}/environ`, 'utf8') }
  } catch (e) {
    return { pid, text: null, err: String(e.message) }
  }
}

// ===== 화면 =====
const item = (id) => `[data-board-item="${id}"]`
const el = (page, id, sel = '') => page.locator(`${item(id)}${sel ? ' ' + sel : ''}`)
const count = (loc) => loc.count()
const textOf = async (loc) => ((await loc.count()) ? (await loc.first().innerText()).replace(/\s+/g, ' ').trim() : '')
const attr = async (loc, name) => ((await loc.count()) ? loc.first().getAttribute(name) : null)
const boxOf = async (loc) => {
  const b = await loc.first().boundingBox()
  return b && { x: b.x, y: b.y, w: b.width, h: b.height }
}
async function newBoard(name, rootRect = { x: 16, y: 16, w: 520, h: 700 }) {
  const hash = (await A().must('POST', '/boards', { name })).hash
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, rootRect)
  return { hash, rootId: root.id }
}
async function goBoard(page, hash, cam = '0,0,1', ids = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}${cam ? `?cam=${cam}` : ''}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  await page.waitForSelector('[data-card-kind=root]', { timeout: 15000, state: 'attached' }).catch(() => {})
  for (const id of ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
}
// 환경 변수 탭 열기(PC = 누름, 폰 = 탭)
async function envTab(page, rootId, { touch = false } = {}) {
  const tab = el(page, rootId, '[data-root-tabs] [data-tab="env"]')
  await (touch ? tab.tap() : tab.click())
  await el(page, rootId, '[data-env-tab]').waitFor()
  await waitFor(async () => !(await textOf(el(page, rootId, '[data-env-tab]'))).includes('불러오는 중'), 8000)
  await waitFor(async () => (await count(el(page, rootId, '[data-env-summary]'))) > 0, 8000)
  await sleep(300)
}
const box = (page, rootId, id) => el(page, rootId, `[data-preset-id="${id}"]`)
const presetNames = (page, rootId) => el(page, rootId, '[data-preset-name]').allInnerTexts()
const varRow = (b, name) => b.locator(`[data-var-id]:has([data-var-name]:text-is("${name}"))`)
const varState = (b, name) => attr(varRow(b, name), 'data-var-state')
const summary = async (page, rootId) => ({ n: Number(await attr(el(page, rootId, '[data-env-summary]'), 'data-count')), t: await textOf(el(page, rootId, '[data-env-summary]')) })
async function expand(page, rootId, id, want = true) {
  const b = box(page, rootId, id)
  if (((await attr(b, 'data-expanded')) !== null) !== want) await b.locator('[data-act="expand"]').click()
  await waitFor(async () => ((await attr(b, 'data-expanded')) !== null) === want, 3000)
}
async function uiAddPreset(page, rootId, name) {
  await el(page, rootId, '[data-act="add-preset"]').click()
  const d = page.locator(ENVDLG)
  await d.locator('[data-env-input]').fill(name)
  await d.locator('[data-dialog-btn="ok"]').click()
  await d.waitFor({ state: 'detached' })
}
async function uiAddVar(b, name, value) {
  await b.locator('[data-env-new="name"]').fill(name)
  await b.locator('[data-env-new="value"]').fill(value)
  await b.locator('[data-act="add-var"]').click()
}
const menuItem = (page, act) => page.locator(`[role=menu] [data-act="${act}"]`)
async function presetMenu(page, b, act) {
  await b.locator('[data-act="preset-menu"]').click()
  await menuItem(page, act).click()
}
async function varMenu(page, row, act) {
  await row.locator('[data-act="var-menu"]').click()
  await menuItem(page, act).click()
}
// 앱 확인 창(브라우저 confirm 아님): 누를 버튼 key
async function appConfirm(page, key) {
  const d = page.locator(DLG)
  await d.waitFor({ timeout: 5000 })
  const title = await textOf(d)
  await d.locator(`[data-dialog-btn=${key}]`).click()
  await d.waitFor({ state: 'detached' })
  return title
}
// 카드 안 가로 넘침·겹침: 줄마다 자식이 줄 안에 있고 앞 자식 오른쪽 <= 뒷 자식 왼쪽, 줄 높이는 한 줄 높이
const overflowEnv = (page, rootId) =>
  page.locator(item(rootId)).first().evaluate((card) => {
    const c = card.getBoundingClientRect()
    const s = c.width / card.offsetWidth || 1
    const out = []
    const rowsOf = (sel, h) => {
      for (const row of card.querySelectorAll(sel)) {
        const r = row.getBoundingClientRect()
        if (!r.width) continue
        if (r.left < c.left - 1 || r.right > c.right + 1) out.push(`${sel} 줄이 카드 밖 ${Math.round(r.left - c.left)}~${Math.round(r.right - c.left)} / ${Math.round(c.width)}`)
        if (r.height / s > h + 2) out.push(`${sel} 줄 높이 ${Math.round(r.height / s)} > ${h}(줄 바꿈?)`)
        const kids = [...row.children].map((k) => k.getBoundingClientRect()).filter((k) => k.width > 0)
        for (let i = 0; i < kids.length; i++) {
          if (kids[i].left < r.left - 1 || kids[i].right > r.right + 1) out.push(`${sel} 자식${i}가 줄 밖 ${Math.round(kids[i].left - r.left)}~${Math.round(kids[i].right - r.left)} / ${Math.round(r.width)}`)
          if (i && kids[i].left < kids[i - 1].right - 1) out.push(`${sel} 자식${i - 1}·${i} 겹침 ${Math.round(kids[i - 1].right - r.left)} > ${Math.round(kids[i].left - r.left)}`)
        }
      }
    }
    rowsOf('[data-preset-head]', 40)
    rowsOf('[data-var-id]', 34)
    rowsOf('[data-env-tab] > div:first-child', 36)
    // 탭 줄의 가로 스크롤은 일부러(240px에서 탭 넷이 안 들어감)라 목록 칸만 본다
    for (const e of card.querySelectorAll('[data-env-tab] [data-board-scroll]')) {
      if (e.scrollWidth <= e.clientWidth + 1) continue
      // 어느 요소가 칸 오른쪽 밖으로 나갔나(원인 후보)
      const er = e.getBoundingClientRect()
      const wide = [...e.querySelectorAll('*')]
        .map((x) => [x, x.getBoundingClientRect()])
        .filter(([, r]) => r.width && r.right > er.right + 1)
        .slice(0, 6)
        .map(([x, r]) => {
          const dat = (n) => (n ? [...n.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).join('') : '')
          return `${x.tagName.toLowerCase()}${dat(x)} "${(x.textContent ?? '').slice(0, 14)}" 부모 ${x.parentElement?.tagName.toLowerCase()}${dat(x.parentElement)} 조상 ${dat(x.closest('[data-var-id],[data-preset-head],[data-env-add]'))} 폭 ${Math.round(r.width)} 오른쪽 +${Math.round(r.right - er.right)}`
        })
      // 하나씩 숨겨 보며 scrollWidth가 줄어드는 요소(가장 안쪽)를 찾음
      const base = e.scrollWidth
      const hit = []
      for (const x of e.querySelectorAll('*')) {
        const prev = x.style.display
        x.style.display = 'none'
        if (e.scrollWidth < base) hit.push(x)
        x.style.display = prev
      }
      const deepest = hit.filter((x) => !hit.some((y) => y !== x && x.contains(y))).slice(0, 5)
      const dat = (n) => [...n.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}]`).join('')
      const why = deepest.map((x) => `${x.tagName.toLowerCase()}${dat(x)}.${String(x.className).split(' ').pop()} "${(x.textContent ?? '').slice(0, 10)}" 폭 ${Math.round(x.getBoundingClientRect().width)}`)
      out.push(`스크롤 칸 가로 넘침 ${e.scrollWidth} > ${e.clientWidth}: 숨기면 줄어드는 요소 = ${why.join(' | ') || '(하나만 숨겨서는 안 줄어듦)'} / 칸 밖으로 나간 요소 = ${wide.join(' | ')}`)
    }
    const cnt = card.querySelector('[data-env-count]')?.getBoundingClientRect()
    const add = card.querySelector('[data-act="add-preset"]')?.getBoundingClientRect()
    if (cnt && add && add.left < cnt.right - 1) out.push(`맨 위 줄 겹침 글자 ~${Math.round(cnt.right - c.left)} / 버튼 ${Math.round(add.left - c.left)}~${Math.round(add.right - c.left)}`)
    if (add && (add.left < c.left - 1 || add.right > c.right + 1)) out.push(`＋ 프리셋 버튼이 카드 밖 ${Math.round(add.left - c.left)}~${Math.round(add.right - c.left)} / ${Math.round(c.width)}`)
    for (const e of card.querySelectorAll('[data-env-add] input, [data-env-add] button')) {
      const r = e.getBoundingClientRect()
      if (r.width && (r.left < c.left - 1 || r.right > c.right + 1)) out.push(`추가 줄 ${e.getAttribute('data-env-new') ?? e.getAttribute('data-act')} 카드 밖 ${Math.round(r.left - c.left)}~${Math.round(r.right - c.left)} / ${Math.round(c.width)}`)
    }
    return out
  })
const pageOverflow = (page) => page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth }))

// ===== 공용 준비(묶음이 같이 씀) =====
let devFolder = 0
let scriptShow = 0
let vis = null // 방문자 구역 준비(visitor·privacy 묶음)

async function prepare() {
  mkdirSync(FX(), { recursive: true })
  writeFileSync(join(FX(), 'show.sh'), SHOW)
  chmodSync(join(FX(), 'show.sh'), 0o755)
  devFolder = await mkNode(A(), 'FOLDER', 'f9-dev', { dev: MAIN })
  scriptShow = await mkNode(A(), 'SCRIPT', 'show.sh', { parent: devFolder, content: SHOW })
}

// 방문자 구역: 주인 A의 탁자에 구역 + 폴더 카드(f9-dev), 방문자 B = 조작(20), C = 보기(10)
async function visitorFixture() {
  if (vis) return vis
  const hash = (await A().must('POST', '/boards', { name: 'f9-visitor' })).hash
  const root = (await cardsOf(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, { x: -3000, y: -3000, w: 420, h: 480 })
  const zone = await A().must('POST', `/boards/${hash}/zones`, { name: 'f9 구역', x: 16, y: 16, w: 1440, h: 860 })
  await A().must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: acc.b.uid, level: 20 }] })
  const fc0 = await A().must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: devFolder, at: { x: 32, y: 48 } })
  const fc = await patchCard(fc0.id, { x: 32, y: 48, w: 420, h: 300 })
  vis = { hash, zone, fc }
  return vis
}

// ===== 묶음 =====

// ---------- tab ----------
async function gTab() {
  allow(/status of (400|404|409)/)
  await wipe(A())
  const { hash, rootId } = await newBoard('f9-tab')
  const p = await open('a')
  await goBoard(p, hash)
  await step('탭 넷·빈 목록', async () => {
    const got = await el(p, rootId, '[data-root-tabs] [data-tab]').evaluateAll((es) => es.map((e) => `${e.dataset.tab}:${e.textContent.trim()}`))
    check('탭 넷: 카드 목록·내 루트·내 장비·환경 변수', JSON.stringify(got) === JSON.stringify(['cards:카드 목록', 'root:내 루트', 'devices:내 장비', 'env:환경 변수']), got)
    await envTab(p, rootId)
    check('프리셋 0개: 맨 위 줄 "프리셋 0 · 위쪽이 이김"', (await textOf(el(p, rootId, '[data-env-count]'))) === '프리셋 0 · 위쪽이 이김' && (await attr(el(p, rootId, '[data-env-count]'), 'data-env-count')) === '0')
    check('빈 목록 안내 + 요약 "기본 프리셋이 없습니다"', (await textOf(el(p, rootId, '[data-env-tab]'))).includes('프리셋이 없습니다') && (await summary(p, rootId)).t.includes('기본 프리셋이 없습니다'), await textOf(el(p, rootId, '[data-env-tab]')))
  })

  let p1
  await step('프리셋 만들기·변수 추가·값 수정·켜고 끄기', async () => {
    await uiAddPreset(p, rootId, 'p-one')
    await expect('만들면 목록에 1개 · 펼쳐짐 · 개수 줄 1', async () => ({ names: await presetNames(p, rootId), n: await attr(el(p, rootId, '[data-env-count]'), 'data-env-count'), open: await count(el(p, rootId, '[data-preset-id][data-expanded]')) }), (v) => v.names.join() === 'p-one' && v.n === '1' && v.open === 1)
    p1 = (await presetList())[0]
    check('서버에 프리셋 저장 · 기본 아님', p1?.name === 'p-one' && p1.isDefault === false, p1)
    const b = box(p, rootId, p1.id)
    await uiAddVar(b, 'NXT_ONE', 'v1')
    await expect('변수 추가 = 한 줄 "NXT_ONE = v1" · 상태 in', async () => ({ n: await count(b.locator('[data-var-id]')), name: await textOf(b.locator('[data-var-name]')), val: await textOf(b.locator('[data-var-value]')), st: await varState(b, 'NXT_ONE') }), (v) => v.n === 1 && v.name === 'NXT_ONE' && v.val === '= v1' && v.st === 'in')
    check('추가 뒤 입력칸 비워짐', (await b.locator('[data-env-new="name"]').inputValue()) === '' && (await b.locator('[data-env-new="value"]').inputValue()) === '')
    check('서버에 변수 저장', JSON.stringify((await presetList())[0].vars.map((v) => [v.name, v.value, v.enabled])) === JSON.stringify([['NXT_ONE', 'v1', true]]))
    // Enter로도 추가
    await b.locator('[data-env-new="name"]').fill('NXT_TWO')
    await b.locator('[data-env-new="value"]').fill('v2')
    await b.locator('[data-env-new="value"]').press('Enter')
    await expect('값 칸에서 Enter = 추가', () => count(b.locator('[data-var-id]')), (n) => n === 2)
    // 값 수정
    await varMenu(p, varRow(b, 'NXT_ONE'), 'edit-value')
    const d = p.locator(ENVDLG)
    check('값 수정 창 제목 "값 수정: NXT_ONE" · 현재 값이 들어 있음', (await textOf(d)).includes('값 수정: NXT_ONE') && (await d.locator('[data-env-input]').inputValue()) === 'v1')
    await d.locator('[data-env-input]').fill('v1b')
    await d.locator('[data-dialog-btn="ok"]').click()
    await d.waitFor({ state: 'detached' })
    await expect('값 수정 = 화면과 서버 모두 v1b', async () => ({ ui: await textOf(varRow(b, 'NXT_ONE').locator('[data-var-value]')), srv: (await presetList())[0].vars.find((v) => v.name === 'NXT_ONE')?.value }), (v) => v.ui === '= v1b' && v.srv === 'v1b')
    // 켜고 끄기
    const sw = varRow(b, 'NXT_ONE').locator('[data-act="toggle-var"]')
    check('스위치: role=switch · 켜짐', (await attr(sw, 'role')) === 'switch' && (await attr(sw, 'aria-checked')) === 'true')
    await sw.click()
    await expect('끄기 = aria-checked false · 상태 off · "꺼짐" 라벨 · 서버 enabled false', async () => ({ chk: await attr(sw, 'aria-checked'), st: await varState(b, 'NXT_ONE'), off: await count(varRow(b, 'NXT_ONE').locator('[data-env-off]')), srv: (await presetList())[0].vars.find((v) => v.name === 'NXT_ONE')?.enabled }), (v) => v.chk === 'false' && v.st === 'off' && v.off === 1 && v.srv === false)
    await sw.click()
    await expect('다시 켜기 = 상태 in · 꺼짐 라벨 없음 · 서버 enabled true', async () => ({ st: await varState(b, 'NXT_ONE'), off: await count(varRow(b, 'NXT_ONE').locator('[data-env-off]')), srv: (await presetList())[0].vars.find((v) => v.name === 'NXT_ONE')?.enabled }), (v) => v.st === 'in' && v.off === 0 && v.srv === true)
    check('프리셋 줄 요약 "변수 2 · 켜짐 2"', (await textOf(b.locator('[data-preset-head]'))).includes('변수 2 · 켜짐 2'), await textOf(b.locator('[data-preset-head]')))
  })

  await step('기본 켜고 끄기 · 요약 줄 숫자', async () => {
    const b = box(p, rootId, p1.id)
    const def = b.locator('[data-act="default"]')
    check('기본 버튼: 처음 aria-pressed=false', (await attr(def, 'aria-pressed')) === 'false')
    await def.click()
    await expect('기본 켜기 = pressed · data-default · 서버 isDefault · 요약 2개', async () => ({ pr: await attr(def, 'aria-pressed'), d: await attr(b, 'data-default'), srv: (await presetList())[0].isDefault, s: await summary(p, rootId) }), (v) => v.pr === 'true' && v.d === '' && v.srv === true && v.s.n === 2 && v.s.t.includes('기본 프리셋 p-one'))
    await def.click()
    await expect('기본 끄기 = 요약 0 · "기본 프리셋이 없습니다"', async () => ({ pr: await attr(def, 'aria-pressed'), s: await summary(p, rootId) }), (v) => v.pr === 'false' && v.s.n === 0 && v.s.t.includes('기본 프리셋이 없습니다'))
    await def.click() // 다시 켬(아래 시나리오가 이어서 씀)
    await waitFor(async () => (await attr(def, 'aria-pressed')) === 'true', 3000)
    await uiAddVar(b, 'NXT_OFF', 'off-val')
    await waitFor(async () => (await count(b.locator('[data-var-id]'))) === 3, 3000)
    await varRow(b, 'NXT_OFF').locator('[data-act="toggle-var"]').click()
    await waitFor(async () => (await varState(b, 'NXT_OFF')) === 'off', 3000)
    // 요약 시나리오: p-one(기본) NXT_ONE·NXT_TWO·NXT_OFF(꺼짐) · p-two(기본) nxt_one(대소문자 달라도 가려짐)·NXT_THREE · p-three(기본 아님) NXT_ONE·NXT_FOUR
    const p2 = await mkPreset(A(), 'p-two', { def: true, vars: [['nxt_one', 'b1'], ['NXT_THREE', 'b3']] })
    const p3 = await mkPreset(A(), 'p-three', { vars: [['NXT_ONE', 'c1'], ['NXT_FOUR', 'c4']] })
    await goBoard(p, hash)
    await envTab(p, rootId)
    for (const id of [p1.id, p2.id, p3.id]) await expand(p, rootId, id)
    const s = await summary(p, rootId)
    check('요약 = 기본 프리셋만 세어 3개(NXT_ONE·NXT_TWO·NXT_THREE) + "가려짐 1"', s.n === 3 && s.t.includes('가려짐 1') && s.t.includes('기본 프리셋 p-one · p-two'), s)
    check('요약에 장비 경고 없음(이 변수들은 장비 env에 없음)', !s.t.includes('장비 경고'), s.t)
    const [b1, b2, b3] = [p1.id, p2.id, p3.id].map((id) => box(p, rootId, id))
    check('p-one: NXT_ONE = in · NXT_OFF = off', (await varState(b1, 'NXT_ONE')) === 'in' && (await varState(b1, 'NXT_OFF')) === 'off', [await varState(b1, 'NXT_ONE'), await varState(b1, 'NXT_OFF')])
    check('p-two: nxt_one = shadow(위쪽 p-one이 이김, 대소문자 무시) · NXT_THREE = in', (await varState(b2, 'nxt_one')) === 'shadow' && (await varState(b2, 'NXT_THREE')) === 'in', [await varState(b2, 'nxt_one'), await varState(b2, 'NXT_THREE')])
    check('p-three(기본 아님): NXT_ONE에 가려짐 표시가 안 붙음(그냥 실행 기준)', (await varState(b3, 'NXT_ONE')) === 'in' && (await count(b3.locator('[data-env-warn="shadow"]'))) === 0, [await varState(b3, 'NXT_ONE'), await count(b3.locator('[data-env-warn="shadow"]'))])
    await shot(p, 'tab-pc')
    acc.a.ids = { p1: p1.id, p2: p2.id, p3: p3.id }
  })

  await step('이름 변경 · 복제 · 삭제(확인 창)', async () => {
    const { p1: i1, p2: i2 } = acc.a.ids
    const b2 = box(p, rootId, i2)
    await presetMenu(p, b2, 'rename')
    const d = p.locator(ENVDLG)
    check('이름 변경 창: 현재 이름이 들어 있음', (await d.locator('[data-env-input]').inputValue()) === 'p-two' && (await textOf(d)).includes('프리셋 이름 변경'))
    await d.locator('[data-env-input]').fill('p-two-renamed')
    await d.locator('[data-dialog-btn="ok"]').click()
    await d.waitFor({ state: 'detached' })
    await expect('이름 변경 = 화면·서버 같음', async () => ({ ui: await textOf(b2.locator('[data-preset-name]')), srv: (await presetList()).find((x) => x.id === i2)?.name }), (v) => v.ui === 'p-two-renamed' && v.srv === 'p-two-renamed')
    check('요약의 기본 프리셋 이름도 바뀜', (await summary(p, rootId)).t.includes('p-one · p-two-renamed'), (await summary(p, rootId)).t)
    // 복제
    const before = (await presetList()).map((x) => x.name)
    await presetMenu(p, b2, 'copy')
    await expect('복제 = 원본 바로 아래 "p-two-renamed 복사"', async () => (await presetList()).map((x) => x.name), (v) => JSON.stringify(v) === JSON.stringify([before[0], before[1], 'p-two-renamed 복사', before[2]]))
    const list = await presetList()
    const cp = list[2]
    check('복제본: 기본 아님 · 변수 2개 복사', cp.isDefault === false && cp.vars.length === 2 && cp.vars.map((v) => v.name).join() === 'nxt_one,NXT_THREE', cp)
    await expect('화면 목록 순서도 서버와 같음', () => presetNames(p, rootId), (v) => JSON.stringify(v) === JSON.stringify(list.map((x) => x.name)))
    await presetMenu(p, b2, 'copy')
    await expect('한 번 더 = "… 복사 2"', async () => (await presetList()).map((x) => x.name).includes('p-two-renamed 복사 2'), (v) => v)
    // 삭제: 브라우저 confirm이 아니라 앱 창, 취소하면 그대로
    const d0 = dialogs.length
    await presetMenu(p, box(p, rootId, cp.id), 'remove')
    const t1 = await appConfirm(p, 'cancel')
    check('삭제 앞에 앱 확인 창(제목 "프리셋 삭제"·이름·변수 수) + 취소하면 안 지워짐', t1.includes('프리셋 삭제') && t1.includes(cp.name) && t1.includes('변수 2개') && (await presetList()).some((x) => x.id === cp.id), t1)
    await presetMenu(p, box(p, rootId, cp.id), 'remove')
    await appConfirm(p, 'ok')
    await expect('확인하면 삭제(화면·서버)', async () => ({ ui: await count(box(p, rootId, cp.id)), srv: (await presetList()).some((x) => x.id === cp.id) }), (v) => v.ui === 0 && v.srv === false)
    check('브라우저 기본 대화상자(confirm·alert)는 안 뜸', dialogs.length === d0, dialogs.slice(d0))
    // 변수 삭제
    const b1 = box(p, rootId, i1)
    const n0 = await count(b1.locator('[data-var-id]'))
    await varMenu(p, varRow(b1, 'NXT_OFF'), 'remove-var')
    const t2 = await appConfirm(p, 'cancel')
    check('변수 삭제 앞에 앱 확인 창 + 취소하면 그대로', t2.includes('변수 삭제') && t2.includes('NXT_OFF') && (await count(b1.locator('[data-var-id]'))) === n0, t2)
    await varMenu(p, varRow(b1, 'NXT_OFF'), 'remove-var')
    await appConfirm(p, 'ok')
    await expect('변수 삭제 = 줄 하나 줄고 서버에서도 없어짐', async () => ({ ui: await count(b1.locator('[data-var-id]')), srv: (await presetList()).find((x) => x.id === i1).vars.map((v) => v.name) }), (v) => v.ui === n0 - 1 && !v.srv.includes('NXT_OFF'))
    check('브라우저 기본 대화상자도 안 뜸(변수 삭제 뒤)', dialogs.length === d0, dialogs.slice(d0))
    await wipe(A()) // 순서 시험용으로 새로
  })

  await step('끌어서 순서 바꾸기(위로 · 새로고침 유지 · 제자리 · 아래로)', async () => {
    const [a, b, c] = [await mkPreset(A(), 'o-a'), await mkPreset(A(), 'o-b'), await mkPreset(A(), 'o-c')]
    const load = async () => {
      await goBoard(p, hash)
      await envTab(p, rootId)
      // 끄는 도중 손잡이가 포인터 캡처를 잃는지 보려고 기록(끝나지 않는 끌기의 원인 확인용)
      await p.evaluate(() => {
        window.__lpc = 0
        document.addEventListener('lostpointercapture', () => window.__lpc++, true)
      })
    }
    await load()
    check('처음 순서 = o-a · o-b · o-c', JSON.stringify(await presetNames(p, rootId)) === '["o-a","o-b","o-c"]', await presetNames(p, rootId))
    const handle = (id) => box(p, rootId, id).locator('[data-act="drag"]')
    const center = async (loc) => {
      const r = await boxOf(loc)
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
    }
    const dragging = () => count(el(p, rootId, '[data-dragging]'))
    // 위로: o-c의 손잡이를 맨 위(o-a 가운데 위)로
    const from = await center(handle(c.id))
    const a0 = await boxOf(box(p, rootId, a.id))
    await dragTo(p, from, { x: from.x, y: a0.y + 4 }, { steps: 14, pause: 25 })
    check('끄는 동안 data-dragging 표시', (await attr(box(p, rootId, c.id), 'data-dragging')) !== null)
    await sleep(150)
    check('끄는 동안 화면 순서가 바로 바뀜(o-c · o-a · o-b)', JSON.stringify(await presetNames(p, rootId)) === '["o-c","o-a","o-b"]', await presetNames(p, rootId))
    await p.mouse.up()
    await sleep(300)
    check('놓으면 끌기 표시가 사라짐(위로)', (await dragging()) === 0, await dragging())
    await expect('놓으면 서버 순서 저장(위로)', async () => (await presetList()).map((x) => x.name), (v) => JSON.stringify(v) === '["o-c","o-a","o-b"]')
    // 새로고침 뒤에도 같은 순서
    await load()
    check('새로고침 뒤에도 순서 유지', JSON.stringify(await presetNames(p, rootId)) === '["o-c","o-a","o-b"]', await presetNames(p, rootId))
    // 제자리에 놓기 = 요청 없음
    let puts = 0
    const onReq = (r) => {
      if (r.method() === 'PUT' && r.url().includes('/env-presets/order')) puts++
    }
    p.on('request', onReq)
    const f3 = await center(handle(c.id))
    await dragTo(p, f3, { x: f3.x, y: f3.y + 2 }, { steps: 6, pause: 20 })
    await p.mouse.up()
    await sleep(500)
    p.off('request', onReq)
    check('제자리에 놓으면 순서 저장 요청 없음', puts === 0 && (await dragging()) === 0, { puts, dragging: await dragging() })
    // 아래로: o-c를 맨 아래(마지막 프리셋 아래 빈 곳)로
    await p.evaluate(() => (window.__lpc = 0))
    const from2 = await center(handle(c.id))
    const last = await boxOf(box(p, rootId, b.id))
    await dragTo(p, from2, { x: from2.x, y: last.y + last.h + 20 }, { steps: 14, pause: 25 })
    await sleep(150)
    const mid = await presetNames(p, rootId)
    const lost = await p.evaluate(() => window.__lpc)
    await p.mouse.up()
    await sleep(500)
    const after = { dragging: await dragging(), lostCapture: await p.evaluate(() => window.__lpc), ui: await presetNames(p, rootId), srv: (await presetList()).map((x) => x.name) }
    check('끄는 동안 화면 순서가 바로 바뀜(아래로: o-a · o-b · o-c)', JSON.stringify(mid) === '["o-a","o-b","o-c"]', mid)
    info(`아래로 끌기: 끄는 도중 lostpointercapture ${lost}번 · 놓은 뒤 ${JSON.stringify(after)}`)
    check('놓으면 끌기 표시가 사라짐(아래로)', after.dragging === 0, after)
    await expect('놓으면 서버 순서 저장(아래로 = o-a · o-b · o-c)', async () => (await presetList()).map((x) => x.name), (v) => JSON.stringify(v) === '["o-a","o-b","o-c"]', 3000)
    await load()
    await wipe(A())
  })

  // T1(아래로 끌기) 확장: 두 칸 아래 · 맨 아래 · 놓은 뒤 data-dragging 0개 · 새로고침 뒤 서버 순서 유지
  await step('T1 끌어서 순서 바꾸기: 두 칸 아래로 · 맨 아래로 · 새로고침 유지', async () => {
    const ps = []
    for (const n of ['d-1', 'd-2', 'd-3', 'd-4']) ps.push(await mkPreset(A(), n))
    const reload = async () => {
      await goBoard(p, hash)
      await envTab(p, rootId)
    }
    await reload()
    const names = () => presetNames(p, rootId)
    const srv = async () => (await presetList()).map((x) => x.name)
    const dragging = () => count(el(p, rootId, '[data-dragging]'))
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    const handleCenter = async (id) => {
      const r = await boxOf(box(p, rootId, id).locator('[data-act="drag"]'))
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
    }
    check('T1 처음 순서 = d-1 · d-2 · d-3 · d-4', same(await names(), ['d-1', 'd-2', 'd-3', 'd-4']), await names())
    // 두 칸 아래: d-1을 d-3과 d-4 사이(d-3 원래 위치 + 30)로
    const r3 = await boxOf(box(p, rootId, ps[2].id))
    const f1 = await handleCenter(ps[0].id)
    await dragTo(p, f1, { x: f1.x, y: r3.y + 30 }, { steps: 14, pause: 25 })
    await sleep(150)
    const mid1 = await names()
    const ing1 = await dragging()
    await p.mouse.up()
    await sleep(500)
    check('T1 두 칸 아래: 끄는 동안 화면 순서 d-2 · d-3 · d-1 · d-4 · 끄는 줄 data-dragging 1개', same(mid1, ['d-2', 'd-3', 'd-1', 'd-4']) && ing1 === 1, { mid1, ing1 })
    check('T1 두 칸 아래: 놓은 뒤 data-dragging 0개', (await dragging()) === 0, await dragging())
    await expect('T1 두 칸 아래: 서버 순서 저장(d-2 · d-3 · d-1 · d-4)', srv, (v) => same(v, ['d-2', 'd-3', 'd-1', 'd-4']), 4000)
    await reload()
    check('T1 두 칸 아래: 새로고침 뒤에도 유지', same(await names(), ['d-2', 'd-3', 'd-1', 'd-4']), await names())
    // 맨 아래: 맨 위 d-2를 마지막 줄 아래 빈 곳으로
    const lastBox = await boxOf(box(p, rootId, ps[3].id))
    const f2 = await handleCenter(ps[1].id)
    await dragTo(p, f2, { x: f2.x, y: lastBox.y + lastBox.h + 20 }, { steps: 16, pause: 25 })
    await sleep(150)
    const mid2 = await names()
    await p.mouse.up()
    await sleep(500)
    check('T1 맨 아래: 끄는 동안 화면 순서 d-3 · d-1 · d-4 · d-2', same(mid2, ['d-3', 'd-1', 'd-4', 'd-2']), mid2)
    check('T1 맨 아래: 놓은 뒤 data-dragging 0개', (await dragging()) === 0, await dragging())
    await expect('T1 맨 아래: 서버 순서 저장(d-3 · d-1 · d-4 · d-2)', srv, (v) => same(v, ['d-3', 'd-1', 'd-4', 'd-2']), 4000)
    await reload()
    check('T1 맨 아래: 새로고침 뒤에도 유지', same(await names(), ['d-3', 'd-1', 'd-4', 'd-2']), await names())
    // 바로 이어서 한 칸 위로(놓은 뒤 다음 끌기가 정상 시작되는지)
    const lb = await boxOf(box(p, rootId, ps[1].id))
    const f3 = await handleCenter(ps[1].id)
    const topBox = await boxOf(box(p, rootId, ps[2].id))
    await dragTo(p, f3, { x: f3.x, y: topBox.y + 4 }, { steps: 14, pause: 25 })
    await p.mouse.up()
    await sleep(500)
    check('T1 이어서 맨 위로: 화면·서버 d-2 · d-3 · d-1 · d-4', same(await names(), ['d-2', 'd-3', 'd-1', 'd-4']) && same(await srv(), ['d-2', 'd-3', 'd-1', 'd-4']) && (await dragging()) === 0, { ui: await names(), srv: await srv(), lb: lb && Math.round(lb.y) })
    await wipe(A())
  })

  // T2(회색 원): 펼치기·접기를 누르고 1.5초 기다린 뒤에도 프리셋 줄에 물결(ripple) 요소가 남는지 사실만 기록
  await step('T2 펼치기·접기 뒤 1.5초: 프리셋 줄에 물결 요소가 남지 않음', async () => {
    const pr = await mkPreset(A(), 'rip-a', { vars: [['NXT_R', '1']] })
    await mkPreset(A(), 'rip-b')
    await goBoard(p, hash)
    await envTab(p, rootId)
    const head = box(p, rootId, pr.id).locator('[data-preset-head]')
    const ripples = () =>
      head.evaluate((h) => {
        const kids = [...h.querySelectorAll('.MuiTouchRipple-root *')]
        return kids.map((k) => ({ cls: String(k.className).split(' ').filter((c) => c.includes('ipple')).join('.'), w: Math.round(k.getBoundingClientRect().width), bg: getComputedStyle(k).backgroundColor, op: getComputedStyle(k).opacity }))
      })
    const exp = box(p, rootId, pr.id).locator('[data-act="expand"]')
    await exp.click() // 펼치기
    await sleep(1500)
    const afterOpen = await ripples()
    check('T2 펼치기 누르고 1.5초 뒤 프리셋 줄에 물결 요소 없음', afterOpen.length === 0, afterOpen)
    await exp.click() // 접기
    await sleep(1500)
    const afterClose = await ripples()
    await p.screenshot({ path: `${OUT}/ripple-after.png`, clip: await (async () => { const r = await boxOf(el(p, rootId, '[data-env-tab]')); return { x: r.x, y: r.y, width: r.w, height: Math.min(r.h, 260) } })() })
    check('T2 접기 누르고 1.5초 뒤 프리셋 줄에 물결 요소 없음', afterClose.length === 0, afterClose)
    // 마우스를 치운 상태와 비교(포인터가 올라가 있는 hover 색인지 구분용 사실)
    await p.mouse.move(5, 5)
    await sleep(500)
    info(`T2 마우스를 치운 뒤 물결 요소 ${(await ripples()).length}개 · 스크린샷 ${OUT}/ripple-after.png`)
    await wipe(A())
  })
}

// ---------- check ----------
async function gCheck() {
  allow(/status of (400|404|409)/)
  await wipe(A())
  const { hash, rootId } = await newBoard('f9-check')
  const base = await mkPreset(A(), 'chk-a', { vars: [['NXT_DUP', 'x']] })
  const p = await open('a')
  await goBoard(p, hash)
  await envTab(p, rootId)
  await expand(p, rootId, base.id)
  const b = box(p, rootId, base.id)
  const nameIn = b.locator('[data-env-new="name"]')
  const valIn = b.locator('[data-env-new="value"]')
  const addBtn = b.locator('[data-act="add-var"]')
  const hint = (k) => b.locator(`[data-env-hint="${k}"]`)
  const rgb = (c) => (/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c) ?? []).slice(1, 4).map(Number)
  const bg = () => nameIn.evaluate((e) => getComputedStyle(e.parentElement).backgroundColor).then(rgb)
  // 이름을 치는 동안 바로: 힌트 {error, device} 와 추가 버튼 켜짐
  const typed = async (name, value = '') => {
    await nameIn.fill(name)
    await valIn.fill(value)
    await sleep(120)
    return { err: await textOf(hint('error')), dev: await textOf(hint('device')), disabled: await addBtn.isDisabled() }
  }
  await step('금지 이름·형식 오류 = 빨강 + 추가 막힘', async () => {
    await waitFor(async () => (await count(el(p, rootId, '[data-env-tab]'))) === 1, 3000)
    const idle = await typed('')
    check('이름이 비면 안내 없이 추가만 막힘', idle.err === '' && idle.dev === '' && idle.disabled, idle)
    for (const n of ['NEXUS_X', 'nexus_lower', 'NEXUS_', 'term', 'Term', 'TERM']) {
      const r = await typed(n)
      check(`"${n}" = 빨강 "${RESERVED}" + 추가 막힘`, r.err === RESERVED && r.disabled && r.dev === '', r)
    }
    await typed('NEXUS_X')
    const [er, eg, eb] = await bg()
    check('금지 이름을 칠 때 이름 칸 바탕이 빨강 계열', er - eg > 60 && er - eb > 60, [er, eg, eb])
    await typed('NXT_NEUTRAL')
    const [nr, ng, nb] = await bg()
    check('문제 없는 이름이면 이름 칸 바탕이 무채색(빨강·주황 아님)', Math.abs(nr - ng) < 25 && Math.abs(ng - nb) < 25, [nr, ng, nb])
    const ok = await typed('TERMINAL_X')
    check('TERMINAL_X(TERM 접두어일 뿐)는 허용', ok.err === '' && !ok.disabled, ok)
    const ok2 = await typed('NEXUSX')
    check('NEXUSX(NEXUS_ 아님)는 허용', ok2.err === '' && !ok2.disabled, ok2)
    for (const n of ['1BAD', 'A-B', 'a b', 'A.B', '한글']) {
      const r = await typed(n)
      check(`"${n}" = 형식 오류 + 추가 막힘`, r.err.includes('영문·숫자·_만 쓰고 숫자로 시작할 수 없습니다') && r.disabled, r)
    }
    const long = await typed('A'.repeat(129))
    check('129자 이름 = "이름은 128자까지입니다" + 막힘', long.err === '이름은 128자까지입니다' && long.disabled, long)
    const ok3 = await typed('A'.repeat(128))
    check('128자 이름은 허용', ok3.err === '' && !ok3.disabled, ok3)
    const big = await typed('NXT_BIG', 'x'.repeat(4097))
    check('값 4097바이트 = "값은 4096바이트까지입니다" + 막힘', big.err === '값은 4096바이트까지입니다' && big.disabled, big)
    const big2 = await typed('NXT_BIG', '가'.repeat(1366))
    check('값 한글 1366자(4098바이트) = 막힘(글자 수 아닌 바이트)', big2.err === '값은 4096바이트까지입니다' && big2.disabled, big2)
    const ok4 = await typed('NXT_BIG', 'x'.repeat(4096))
    check('값 4096바이트는 허용', ok4.err === '' && !ok4.disabled, ok4)
    await shot(p, 'check-pc-error')
    await typed('NEXUS_X')
    const before = (await presetList())[0].vars.length
    await nameIn.press('Enter')
    await sleep(500)
    check('금지 이름은 Enter로도 안 들어감(서버에 요청 없이 막힘)', (await presetList())[0].vars.length === before && (await count(b.locator('[data-var-id]'))) === before)
  })

  await step('장비 환경에 있는 이름 = 주황 안내(막지는 않음)', async () => {
    await expect('장비 이름 목록을 받음(HOME 입력 시 안내가 뜰 때까지)', async () => (await typed('HOME')).dev, (t) => t.includes('이미 있는 이름입니다'), 10000)
    const h = await typed('HOME')
    check('HOME = 주황 안내 "f4-chk 장비 환경에 이미 있는 이름입니다. 그 장비에서는 들어가지 않습니다." + 빨강 없음 + 추가 켜짐', h.dev.includes('f4-chk 장비 환경에 이미 있는 이름입니다') && h.dev.includes('그 장비에서는 들어가지 않습니다') && h.err === '' && !h.disabled, h)
    check('안내 아래 "꺼진 장비는 실행할 때 다시 확인합니다."', (await textOf(b.locator('[data-env-add]'))).includes('꺼진 장비는 실행할 때 다시 확인합니다.'))
    const [wr, wg, wb] = await bg()
    check('이름 칸이 주황 바탕(빨강과 구별: 초록 성분이 파랑보다 뚜렷이 큼)', wr - wb > 100 && wg - wb > 40, [wr, wg, wb])
    const lc = await typed('path')
    check('소문자 "path"도 장비 PATH로 비교(대소문자 무시)', lc.dev.includes('이미 있는 이름입니다') && !lc.disabled, lc)
    const no = await typed('NXT_NOT_THERE')
    check('장비에 없는 이름 = 안내 없음', no.dev === '' && no.err === '', no)
    await shot(p, 'check-pc')
    // 주황이어도 추가는 됨 -> 줄에 "장비 1곳에 있음"
    await typed('HOME', '/x')
    await addBtn.click()
    await expect('HOME 추가됨 · 줄 상태 device · 라벨 "장비 1곳에 있음"', async () => ({ st: await varState(b, 'HOME'), lbl: await textOf(varRow(b, 'HOME').locator('[data-env-warn="device"]')) }), (v) => v.st === 'device' && v.lbl === '장비 1곳에 있음')
    const tip = await attr(varRow(b, 'HOME').locator('[data-env-warn="device"]'), 'title')
    check('라벨 title에 장비 이름 + "그 장비에서는 들어가지 않습니다"', !!tip && tip.includes('f4-chk') && tip.includes('들어가지 않습니다'), tip)
    await typed('')
    check('HOME 기본 프리셋이면 요약에 "장비 경고"', await (async () => {
      await b.locator('[data-act="default"]').click()
      await waitFor(async () => (await summary(p, rootId)).t.includes('장비 경고 1'), 4000)
      return (await summary(p, rootId)).t.includes('장비 경고 1')
    })(), (await summary(p, rootId)).t)
  })

  await step('같은 프리셋 안 대소문자 겹침 · 서버 409', async () => {
    const r = await typed('nxt_dup')
    check('"nxt_dup"(NXT_DUP과 대소문자만 다름) = 빨강 "이 프리셋에 같은 이름이 있습니다" + 막힘', r.err === '이 프리셋에 같은 이름이 있습니다' && r.disabled, r)
    const dup = await A().call('POST', `/env-presets/${base.id}/vars`, { name: 'nxt_dup', value: 'y' })
    check('서버도 같은 이름(대소문자 무시) = 409', dup.status === 409, dup)
    const dup2 = await A().call('POST', `/env-presets/${base.id}/vars`, { name: 'NXT_DUP', value: 'y' })
    check('서버: 같은 이름 그대로도 409', dup2.status === 409, dup2.status)
    const ren = await A().call('PATCH', `/env-vars/${(await presetList())[0].vars[0].id}`, { name: 'nxt_dup' })
    check('서버: 자기 이름을 대소문자만 바꿔 저장 = 200(자기 자신은 겹침 아님)', ren.status === 200, ren)
    await A().must('PATCH', `/env-vars/${(await presetList())[0].vars[0].id}`, { name: 'NXT_DUP' })
    // 화면이 모르는 사이 다른 곳이 같은 이름을 먼저 넣음 -> 화면 검사는 통과, 서버가 409, 줄은 늘지 않음
    const n0 = await count(b.locator('[data-var-id]'))
    await A().must('POST', `/env-presets/${base.id}/vars`, { name: 'NXT_STALE', value: 'api' })
    await typed('nxt_stale', 'ui')
    check('화면은 아직 모름 = 오류 안내 없음', (await textOf(hint('error'))) === '' && !(await addBtn.isDisabled()))
    await addBtn.click()
    const d = p.locator(DLG)
    await d.waitFor({ timeout: 5000 })
    const msg = await textOf(d)
    check('서버 409 = 앱 알림 창 "이 프리셋에 같은 이름의 변수가 있습니다"', msg.includes('같은 이름'), msg)
    await d.locator('[data-dialog-btn]').last().click()
    await d.waitFor({ state: 'detached' })
    check('화면 줄 수 그대로 · 입력칸 글자 남음(다시 고칠 수 있음)', (await count(b.locator('[data-var-id]'))) === n0 && (await nameIn.inputValue()) === 'nxt_stale', { n: await count(b.locator('[data-var-id]')), name: await nameIn.inputValue() })
    check('서버에는 NXT_STALE 하나뿐', (await presetList())[0].vars.filter((v) => v.name.toUpperCase() === 'NXT_STALE').length === 1)
    await typed('')
  })

  await step('프리셋 이름 검사 · 겹침', async () => {
    await el(p, rootId, '[data-act="add-preset"]').click()
    const d = p.locator(ENVDLG)
    const ok = d.locator('[data-dialog-btn="ok"]')
    await d.locator('[data-env-input]').fill('')
    check('빈 이름 = 확인 막힘', await ok.isDisabled())
    await d.locator('[data-env-input]').fill('   ')
    check('공백만 = 확인 막힘', await ok.isDisabled())
    await d.locator('[data-env-input]').fill('x'.repeat(41))
    await sleep(100)
    check('41자 = "이름은 40자까지입니다" + 막힘', (await textOf(d)).includes('이름은 40자까지입니다') && (await ok.isDisabled()), await textOf(d))
    await d.locator('[data-env-input]').fill('x'.repeat(40))
    check('40자는 허용', !(await ok.isDisabled()))
    await d.locator('[data-env-input]').fill('chk-a')
    await ok.click()
    const a = p.locator(DLG)
    await a.waitFor({ timeout: 5000 })
    const msg = await textOf(a)
    check('같은 이름의 프리셋 = 서버 409 -> 앱 알림 "같은 이름의 프리셋이 있습니다"', msg.includes('같은 이름의 프리셋'), msg)
    await a.locator('[data-dialog-btn]').last().click()
    await a.waitFor({ state: 'detached' })
    check('알림 뒤에도 입력 창은 열려 있고 프리셋은 늘지 않음', (await count(d)) === 1 && (await presetList()).length === 1, (await presetList()).length)
    await d.locator('[data-dialog-btn="cancel"]').click()
    await d.waitFor({ state: 'detached' })
    // T3(프리셋 이름 대소문자): 서버는 겹침을 대소문자 무시로 본다 — 만들기·이름 변경 = 409, 자기 이름의 대소문자만 바꾸기 = 200
    const dupApi = await A().call('POST', '/env-presets', { name: 'CHK-A' })
    check('T3 서버: 대소문자만 다른 이름("CHK-A")으로 만들기 = 409', dupApi.status === 409, dupApi)
    if (dupApi.status === 200) await A().call('DELETE', `/env-presets/${dupApi.body.id}`)
    const other = await A().must('POST', '/env-presets', { name: 'chk-other' })
    const renDup = await A().call('PATCH', `/env-presets/${other.id}`, { name: 'Chk-A' })
    check('T3 서버: 이름 변경을 대소문자만 다른 이름("Chk-A")으로 = 409', renDup.status === 409, renDup)
    const renSelf = await A().call('PATCH', `/env-presets/${base.id}`, { name: 'CHK-A' })
    check('T3 서버: 자기 이름의 대소문자만 바꾸기("chk-a" -> "CHK-A") = 200(자기 자신은 겹침 아님)', renSelf.status === 200, renSelf)
    await A().must('PATCH', `/env-presets/${base.id}`, { name: 'chk-a' })
    await A().call('DELETE', `/env-presets/${other.id}`)
    check('T3 409 뒤 프리셋 수는 그대로 1개 · 이름 chk-a', (await presetList()).length === 1 && (await presetList())[0].name === 'chk-a', (await presetList()).map((x) => x.name))
  })

  await step('가려짐 라벨 = 위쪽 프리셋이 이김(순서를 바꾸면 따라 바뀜)', async () => {
    await wipe(A())
    const up = await mkPreset(A(), 'win-up', { def: true, vars: [['NXT_ONE', 'u1'], ['nxt_two', 'u2']] })
    const dn = await mkPreset(A(), 'win-down', { def: true, vars: [['nxt_one', 'd1'], ['NXT_TWO', 'd2'], ['NXT_ONLY', 'd3']] })
    await goBoard(p, hash)
    await envTab(p, rootId)
    for (const x of [up, dn]) await expand(p, rootId, x.id)
    const bu = box(p, rootId, up.id), bd = box(p, rootId, dn.id)
    const lbl = (bx, n) => textOf(varRow(bx, n).locator('[data-env-warn="shadow"]'))
    check('아래 프리셋의 겹친 이름 둘 = "가려짐 · win-up"(대소문자 달라도)', (await lbl(bd, 'nxt_one')) === '가려짐 · win-up' && (await lbl(bd, 'NXT_TWO')) === '가려짐 · win-up', [await lbl(bd, 'nxt_one'), await lbl(bd, 'NXT_TWO')])
    check('위쪽 프리셋 줄에는 가려짐 표시 없음', (await count(bu.locator('[data-env-warn="shadow"]'))) === 0)
    check('가려진 줄: 이름·값에 취소선, 이긴 줄은 아님', await varRow(bd, 'nxt_one').locator('[data-var-name]').evaluate((e) => getComputedStyle(e).textDecorationLine).then((v) => v.includes('line-through')) && !(await varRow(bu, 'NXT_ONE').locator('[data-var-name]').evaluate((e) => getComputedStyle(e).textDecorationLine).then((v) => v.includes('line-through'))))
    const tip = await attr(varRow(bd, 'nxt_one').locator('[data-env-warn="shadow"]'), 'title')
    check('가려짐 라벨 title = "위 프리셋 win-up의 같은 이름이 이깁니다"', tip === '위 프리셋 win-up의 같은 이름이 이깁니다', tip)
    check('요약 "3개 … 가려짐 2"(NXT_ONE·nxt_two·NXT_ONLY 세 개가 들어감)', await (async () => {
      const s = await summary(p, rootId)
      return s.n === 3 && s.t.includes('가려짐 2')
    })(), await summary(p, rootId))
    await shot(p, 'check-pc-shadow')
    // 순서를 서버에서 뒤집고 새로 읽음
    await A().must('PUT', '/env-presets/order', { ids: [dn.id, up.id] })
    await goBoard(p, hash)
    await envTab(p, rootId)
    for (const x of [up, dn]) await expand(p, rootId, x.id)
    const bu2 = box(p, rootId, up.id), bd2 = box(p, rootId, dn.id)
    check('순서를 뒤집으면 이긴 쪽이 바뀜: win-up 쪽이 "가려짐 · win-down"', (await textOf(varRow(bu2, 'NXT_ONE').locator('[data-env-warn="shadow"]'))) === '가려짐 · win-down' && (await count(bd2.locator('[data-env-warn="shadow"]'))) === 0, await textOf(varRow(bu2, 'NXT_ONE')))
    // 한쪽을 끄면 가려짐이 사라짐
    await bd2.locator('[data-act="default"]').click()
    await expect('위쪽 프리셋을 기본에서 빼면 아래 프리셋의 가려짐이 풀림(그냥 실행 기준)', async () => ({ s: await count(bu2.locator('[data-env-warn="shadow"]')), v: await varState(bu2, 'NXT_ONE') }), (v) => v.s === 0 && v.v === 'in')
    await wipe(A())
  })
}

// ---------- run ----------
async function gRun() {
  allow(/status of (400|404|409)/)
  await wipe(A())
  const r1 = await mkPreset(A(), 'r1', { def: true, vars: [['NXT_ONE', 'from-1'], ['NXT_SHARED', 's1'], ['NXT_OFF', 'off', false], ['HOME', '/nope-r1']] })
  const r2 = await mkPreset(A(), 'r2', { def: true, vars: [['nxt_one', 'from-2'], ['NXT_TWO', 'two']] })
  const r3 = await mkPreset(A(), 'r3', { vars: [['NXT_ONE', 'from-3'], ['NXT_THREE', 'three']] })
  const home = WORKHOME()
  await step('API 실행: 기본 · 고른 것만 · 위쪽이 이김 · 장비 값 우선', async () => {
    const run = async (extra) => {
      const r = await execScript('a', scriptShow, extra)
      if (r.s !== 200) return { status: r.s, body: r.b }
      return { status: 200, uid: r.b.process.uid, res: r.b, ...(await readEnv(A(), r.b.process.uid)) }
    }
    const d = await run({})
    check('그냥 실행(presetIds 없음) = 200', d.status === 200, d)
    expectEnv('그냥 실행 = 기본 프리셋 r1·r2: NXT_ONE=from-1(위쪽 r1) · NXT_SHARED · NXT_TWO, 꺼진 NXT_OFF·기본 아닌 r3의 NXT_THREE·가려진 nxt_one 없음', d, { has: { NXT_ONE: 'from-1', NXT_SHARED: 's1', NXT_TWO: 'two' }, lacks: ['NXT_OFF', 'NXT_THREE', 'nxt_one'] })
    expectEnv('장비에 이미 있는 이름 HOME = 장비 값 그대로(프리셋의 /nope-r1이 안 들어감)', d, { has: { HOME: home } })
    const e = await run({ presetIds: [] })
    expectEnv('presetIds [] = 프리셋 없이(NXT_ 변수 하나도 없음, HOME은 장비 값)', e, { has: { HOME: home }, lacks: ['NXT_ONE', 'NXT_SHARED', 'NXT_TWO', 'NXT_THREE', 'nxt_one'] })
    const only3 = await run({ presetIds: [r3.id] })
    expectEnv('presetIds [r3] = r3만(기본 r1·r2 대신): NXT_ONE=from-3 · NXT_THREE', only3, { has: { NXT_ONE: 'from-3', NXT_THREE: 'three' }, lacks: ['NXT_SHARED', 'NXT_TWO', 'nxt_one'] })
    const both = await run({ presetIds: [r3.id, r1.id] })
    expectEnv('presetIds [r3, r1] = 보낸 순서와 무관하게 목록 순서(r1 위): NXT_ONE=from-1 · NXT_THREE · NXT_SHARED', both, { has: { NXT_ONE: 'from-1', NXT_THREE: 'three', NXT_SHARED: 's1' }, lacks: ['NXT_TWO'] })
    const swapped = await run({ presetIds: [r2.id, r1.id] })
    expectEnv('presetIds [r2, r1] = r1이 이김(대소문자 달라도): NXT_ONE=from-1, 소문자 nxt_one 없음', swapped, { has: { NXT_ONE: 'from-1', NXT_TWO: 'two' }, lacks: ['nxt_one'] })
    await killAll('a')
    const bad = await execScript('a', scriptShow, { presetIds: [999999] })
    check('없는 id = 400(한국어 메시지)', bad.s === 400 && /프리셋/.test(bad.b?.message ?? ''), bad)
    // 대소문자: r1을 위로 올린 뒤 r2만
    // 위쪽이 이김을 목록 순서로 확인: 순서를 뒤집고 다시
    await A().must('PUT', '/env-presets/order', { ids: [r3.id, r2.id, r1.id] })
    const flipped = await run({ presetIds: [r1.id, r2.id, r3.id] })
    expectEnv('순서를 r3 · r2 · r1로 바꾸고 셋 다 고르면 r3이 이김: NXT_ONE=from-3', flipped, { has: { NXT_ONE: 'from-3', NXT_TWO: 'two', NXT_THREE: 'three' }, lacks: ['nxt_one'] })
    await A().must('PUT', '/env-presets/order', { ids: [r1.id, r2.id, r3.id] })
    await killAll('a')
  })

  await step('API 실행: 장비 파일 · 여기서 셸 · 편집(vi)에는 안 들어감', async () => {
    const f = await execFile('a', join(FX(), 'show.sh'))
    check('장비 파일 실행(그냥) = 200', f.s === 200, f)
    if (f.s === 200) expectEnv('장비 파일 그냥 실행 = 기본 프리셋(NXT_ONE=from-1 · NXT_TWO), HOME은 장비 값', await readEnv(A(), f.b.process.uid), { has: { NXT_ONE: 'from-1', NXT_TWO: 'two', HOME: home }, lacks: ['NXT_THREE', 'NXT_OFF'] })
    const f2 = await execFile('a', join(FX(), 'show.sh'), { presetIds: [r3.id] })
    if (f2.s === 200) expectEnv('장비 파일 presetIds [r3] = r3만', await readEnv(A(), f2.b.process.uid), { has: { NXT_ONE: 'from-3', NXT_THREE: 'three' }, lacks: ['NXT_TWO', 'NXT_SHARED'] })
    else check('장비 파일 presetIds [r3] = 200', false, f2)
    const bad = await execFile('a', join(FX(), 'show.sh'), { presetIds: [999999] })
    check('장비 파일: 없는 presetIds = 400', bad.s === 400, bad)
    // 양성 대조 + 편집: 출력에 환경을 안 찍는 process는 /proc/<pid>/environ으로
    const plain = await execScript('a', scriptShow)
    const penv = await procEnv(plain.b.process.uid)
    if (penv.text === null) info(`/proc/<pid>/environ을 못 읽음(pid ${penv.pid}${penv.err ? ' ' + penv.err : ''}) — vi 항목은 판정하지 못함`)
    else {
      check('대조: 그냥 실행 process의 시작 환경에는 NXT_ONE=from-1이 있음(/proc 읽는 법이 맞음)', penv.text.split('\0').includes('NXT_ONE=from-1'), { pid: penv.pid })
      const edit = await execScript('a', scriptShow, { type: 'EDIT' })
      check('편집(vi, type EDIT) = 200', edit.s === 200, edit)
      const eenv = await procEnv(edit.b.process.uid)
      check('편집(vi) process의 시작 환경에는 사용자 변수가 없음(NXT_ 0개)', eenv.text !== null && !eenv.text.split('\0').some((x) => x.startsWith('NXT_') || x.startsWith('nxt_')), { pid: eenv.pid, err: eenv.err })
      const edit2 = await execScript('a', scriptShow, { type: 'EDIT', presetIds: [r1.id] })
      const e2 = await procEnv(edit2.b?.process?.uid)
      check('편집에 presetIds를 보내도 안 들어감', e2.text !== null && !e2.text.split('\0').some((x) => x.startsWith('NXT_')), { s: edit2.s, pid: e2.pid })
    }
    // 셸: 입력 없이 /proc으로 시작 환경
    const sh = await execFile('a', '{WORKER_SHELL}')
    check('여기서 셸(그냥) = 200', sh.s === 200, sh)
    if (sh.s === 200) {
      const se = await procEnv(sh.b.process.uid)
      if (se.text === null) info(`셸 pid ${se.pid} 환경을 못 읽음`)
      else {
        const kv = se.text.split('\0')
        check('셸(그냥) 시작 환경 = 기본 프리셋: NXT_ONE=from-1 · NXT_TWO, 장비 HOME 그대로, 꺼진·기본 아닌 것 없음', kv.includes('NXT_ONE=from-1') && kv.includes('NXT_TWO=two') && kv.includes(`HOME=${home}`) && !kv.some((x) => x.startsWith('NXT_OFF=') || x.startsWith('NXT_THREE=')), { n: kv.filter((x) => /^nxt_/i.test(x)) })
      }
    }
    const sh2 = await execFile('a', '{WORKER_SHELL}', { presetIds: [r3.id] })
    if (sh2.s === 200) {
      const se = await procEnv(sh2.b.process.uid)
      if (se.text !== null) {
        const kv = se.text.split('\0')
        check('셸 presetIds [r3] = r3만', kv.includes('NXT_ONE=from-3') && kv.includes('NXT_THREE=three') && !kv.some((x) => x.startsWith('NXT_TWO=')), { n: kv.filter((x) => /^nxt_/i.test(x)) })
      }
    } else check('셸 presetIds [r3] = 200', false, sh2)
    await killAll('a')
  })

  // ===== UI: 폴더 카드 스크립트 노드 · 장비 디렉토리 카드 파일 =====
  const { hash, rootId } = await newBoard('f9-run', { x: -3000, y: -3000, w: 420, h: 480 })
  const fc0 = await A().must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: devFolder, at: { x: 16, y: 16 } })
  const fc = await patchCard(fc0.id, { x: 16, y: 16, w: 480, h: 360 })
  const dc0 = await A().must('POST', `/boards/${hash}/cards`, { kind: 'device', nodeId: devFolder, instance: T.env.instKey, path: FX(), at: { x: 528, y: 16 } })
  const dc = await patchCard(dc0.id, { x: 528, y: 16, w: 560, h: 400 })
  const p = await open('a')
  await goBoard(p, hash, '0,0,1', [fc.id, dc.id])
  const clean = () => dropTerms(hash, ['a']) // 터미널 카드가 쌓여 다른 카드를 덮지 않게
  const node = () => el(p, fc.id, `[data-node-id="${scriptShow}"]`)
  const entry = () => el(p, dc.id, `[data-entry-path="${join(FX(), 'show.sh')}"]`)
  const pick = p.locator('[data-preset-pick]')
  const pickIds = () => pick.locator('[data-preset-id]').evaluateAll((es) => es.map((e) => ({ id: Number(e.dataset.presetId), on: e.getAttribute('aria-checked') === 'true', dflt: e.hasAttribute('data-default') })))
  const pickRows = () => pick.locator('[data-pick-rows] [data-var-id]').evaluateAll((es) => es.map((e) => `${e.querySelector('span')?.textContent}:${e.dataset.varState}`))
  const pickCount = async () => Number(await attr(pick.locator('[data-pick-count]'), 'data-pick-count'))
  const toggle = (id) => pick.locator(`[data-preset-id="${id}"]`).click()
  async function openPick(openMenu) {
    await openMenu()
    await menuItem(p, 'execPreset').click()
    await pick.locator('[data-act="run"]').waitFor({ timeout: 8000 })
    await waitFor(async () => (await count(pick.locator('[data-preset-id]'))) >= 3, 5000)
    await sleep(500) // 장비 env 이름 목록
  }
  const nodeMenu = async () => {
    await node().locator('[data-row-menu]').click()
    await menuItem(p, 'execPreset').waitFor()
  }
  const entryMenu = async () => {
    await entry().locator('[data-row-menu]').click()
    await menuItem(p, 'execPreset').waitFor()
  }
  const runFrom = async (action) => {
    const before = await termIds(hash)
    await action()
    const t = await newTerm(hash, before)
    return t ? { t, ...(await readEnv(A(), t.processUid)) } : null
  }

  await step('폴더 카드 스크립트 ▸ 실행 = 기본 프리셋', async () => {
    check('스크립트 칸의 ▸ 실행 버튼이 켜져 있음', (await count(node().locator('[data-act="exec"]'))) === 1 && !(await node().locator('[data-act="exec"]').isDisabled()))
    const r = await runFrom(() => node().locator('[data-act="exec"]').click())
    check('터미널 카드가 열림', !!r)
    if (r) {
      expectEnv('▸ 실행 = 기본 프리셋(r1·r2): NXT_ONE=from-1 · NXT_SHARED · NXT_TWO, HOME은 장비 값, 꺼짐·기본 아님·가려짐 없음', r, { has: { NXT_ONE: 'from-1', NXT_SHARED: 's1', NXT_TWO: 'two', HOME: home }, lacks: ['NXT_OFF', 'NXT_THREE', 'nxt_one'] })
    }
    await clean()
  })

  await step('폴더 카드 ⋮ `프리셋 골라 실행…`: 창 미리 체크 · 목록 갱신 · 되돌리기 · 고른 것만', async () => {
    await openPick(nodeMenu)
    const ids = await pickIds()
    check('고르는 창: 프리셋 셋(r1·r2·r3) 목록, 기본 r1·r2는 미리 체크 · r3은 체크 안 됨', JSON.stringify(ids) === JSON.stringify([{ id: r1.id, on: true, dflt: true }, { id: r2.id, on: true, dflt: true }, { id: r3.id, on: false, dflt: false }]), ids)
    check('고르는 창 제목 "프리셋 골라 실행" · 스크립트 이름 · 장비 이름', await (async () => {
      const t = await textOf(pick)
      return t.includes('프리셋 골라 실행') && t.includes('show.sh') && t.includes('f4-chk')
    })(), await textOf(pick))
    const rows0 = await pickRows()
    check('들어갈 변수 목록(기본 r1·r2): NXT_ONE·NXT_SHARED 들어감 · HOME 장비에 있음 · nxt_one 가려짐 · NXT_TWO 들어감, 꺼진 NXT_OFF는 안 보임', JSON.stringify(rows0) === JSON.stringify(['NXT_ONE:in', 'NXT_SHARED:in', 'HOME:device', 'nxt_one:shadow', 'NXT_TWO:in']), rows0)
    check('들어갈 변수 개수 = 3개(HOME은 장비에 있어 빼고 센다)', (await pickCount()) === 3 && (await textOf(pick)).includes('들어갈 변수 3개'), await pickCount())
    check('HOME 줄 라벨 "이 장비에 있음" · nxt_one 줄 라벨 "가려짐 · r1"', (await textOf(pick.locator('[data-var-state="device"] [data-env-warn]'))) === '이 장비에 있음' && (await textOf(pick.locator('[data-var-state="shadow"] [data-env-warn]'))) === '가려짐 · r1')
    check('처음엔 `기본으로 되돌리기`가 꺼져 있음', await pick.locator('[data-act="reset"]').isDisabled())
    await shot(p, 'picker-pc')
    await toggle(r3.id)
    await expect('r3을 더 체크 = 목록에 r3 변수가 붙음(NXT_ONE은 r1이 이겨 가려짐, NXT_THREE 들어감) · 개수 4개', async () => ({ rows: await pickRows(), n: await pickCount() }), (v) => v.n === 4 && v.rows.includes('NXT_THREE:in') && v.rows.filter((x) => x === 'NXT_ONE:shadow').length === 1)
    await toggle(r1.id)
    await toggle(r2.id)
    await expect('r1·r2를 빼면 r3만: NXT_ONE 들어감 · NXT_THREE 들어감 · 개수 2개', async () => ({ rows: await pickRows(), n: await pickCount() }), (v) => JSON.stringify(v.rows) === JSON.stringify(['NXT_ONE:in', 'NXT_THREE:in']) && v.n === 2)
    check('바꾸면 `기본으로 되돌리기`가 켜짐', !(await pick.locator('[data-act="reset"]').isDisabled()))
    await pick.locator('[data-act="reset"]').click()
    await expect('기본으로 되돌리기 = r1·r2 체크 · r3 체크 해제 · 개수 3 · 버튼 다시 꺼짐', async () => ({ ids: (await pickIds()).map((x) => x.on).join(), n: await pickCount(), off: await pick.locator('[data-act="reset"]').isDisabled() }), (v) => v.ids === 'true,true,false' && v.n === 3 && v.off)
    await toggle(r1.id)
    await toggle(r2.id)
    await toggle(r3.id)
    const r = await runFrom(() => pick.locator('[data-act="run"]').click())
    await pick.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    check('실행하면 창이 닫히고 터미널 카드가 열림', !!r && (await count(pick)) === 0)
    if (r) expectEnv('r3만 고르고 실행 = NXT_ONE=from-3 · NXT_THREE=three, 기본 r1·r2의 NXT_SHARED·NXT_TWO는 없음, HOME은 장비 값', r, { has: { NXT_ONE: 'from-3', NXT_THREE: 'three', HOME: home }, lacks: ['NXT_SHARED', 'NXT_TWO', 'nxt_one'] })
    await clean()
  })

  await step('폴더 카드: 취소 = 실행 안 함 · 모두 빼면 프리셋 없이 · 체크 안 바꾸고 실행 = 기본과 같음', async () => {
    const before = await termIds(hash)
    await openPick(nodeMenu)
    await pick.locator('[data-act="cancel"]').click()
    await pick.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
    await sleep(800)
    check('취소 = 창만 닫힘, 터미널 카드 안 생김', (await count(pick)) === 0 && (await termIds(hash)).size === before.size, [...(await termIds(hash))])
    await openPick(nodeMenu)
    await toggle(r1.id)
    await toggle(r2.id)
    await expect('모두 빼면 "프리셋 없이 실행합니다" · 개수 0개', async () => ({ t: await textOf(pick.locator('[data-pick-rows]')), n: await pickCount() }), (v) => v.t.includes('프리셋 없이 실행합니다') && v.n === 0)
    const r = await runFrom(() => pick.locator('[data-act="run"]').click())
    if (r) expectEnv('모두 빼고 실행 = NXT_ 변수 없이(HOME은 장비 값)', r, { has: { HOME: home }, lacks: ['NXT_ONE', 'NXT_SHARED', 'NXT_TWO', 'NXT_THREE', 'nxt_one'] })
    else check('모두 빼고 실행 = 터미널 카드가 열림', false)
    await clean()
    await openPick(nodeMenu)
    const r2x = await runFrom(() => pick.locator('[data-act="run"]').click())
    if (r2x) expectEnv('체크를 안 바꾸고 실행 = 기본과 같은 결과', r2x, { has: { NXT_ONE: 'from-1', NXT_SHARED: 's1', NXT_TWO: 'two' }, lacks: ['NXT_THREE', 'NXT_OFF'] })
    else check('체크 안 바꾸고 실행 = 터미널 카드가 열림', false)
    await clean()
  })

  await step('폴더 카드 vi로 편집(UI) = 사용자 변수 안 들어감', async () => {
    const before = await termIds(hash)
    await node().locator('[data-row-menu]').click()
    await menuItem(p, 'vi').click()
    const t = await newTerm(hash, before)
    check('vi 편집 터미널 카드가 열림', !!t)
    if (t) {
      const e = await procEnv(t.processUid)
      if (e.text === null) info(`vi 편집 pid ${e.pid} 환경을 못 읽음`)
      else check('vi 편집 process의 시작 환경에 NXT_ 변수 없음', !e.text.split('\0').some((x) => /^nxt_/i.test(x)), { pid: e.pid })
    }
    await clean()
  })

  await step('장비 디렉토리 카드 파일 ▸ 실행 · ⋮ 프리셋 골라 실행', async () => {
    check('실행 파일 칸에 ▸ 실행 버튼', (await count(entry().locator('[data-act="exec"]'))) === 1 && !(await entry().locator('[data-act="exec"]').isDisabled()))
    const r = await runFrom(() => entry().locator('[data-act="exec"]').click())
    if (r) expectEnv('장비 파일 ▸ 실행 = 기본 프리셋', r, { has: { NXT_ONE: 'from-1', NXT_SHARED: 's1', NXT_TWO: 'two', HOME: home }, lacks: ['NXT_OFF', 'NXT_THREE', 'nxt_one'] })
    else check('장비 파일 ▸ 실행 = 터미널 카드가 열림', false)
    await clean()
    await openPick(entryMenu)
    const ids = await pickIds()
    check('장비 파일 고르는 창: 기본 r1·r2 미리 체크 · r3 안 됨', JSON.stringify(ids.map((x) => x.on)) === '[true,true,false]', ids)
    check('고르는 창 제목에 파일 이름 show.sh · 장비 f4-chk', (await textOf(pick)).includes('show.sh') && (await textOf(pick)).includes('f4-chk'), await textOf(pick))
    await toggle(r3.id)
    await expect('체크를 바꾸면 들어갈 변수 목록 갱신(4개)', pickCount, (n) => n === 4)
    await pick.locator('[data-act="reset"]').click()
    await expect('기본으로 되돌리기', async () => (await pickIds()).map((x) => x.on).join(), (v) => v === 'true,true,false')
    await toggle(r1.id)
    await toggle(r2.id)
    await toggle(r3.id)
    const r2x = await runFrom(() => pick.locator('[data-act="run"]').click())
    if (r2x) expectEnv('장비 파일 r3만 고르고 실행', r2x, { has: { NXT_ONE: 'from-3', NXT_THREE: 'three', HOME: home }, lacks: ['NXT_SHARED', 'NXT_TWO'] })
    else check('장비 파일 r3만 실행 = 터미널 카드가 열림', false)
    await clean()
    await openPick(entryMenu)
    await toggle(r1.id)
    await toggle(r2.id)
    const r3x = await runFrom(() => pick.locator('[data-act="run"]').click())
    if (r3x) expectEnv('장비 파일 모두 빼고 실행 = 없이', r3x, { has: { HOME: home }, lacks: ['NXT_ONE', 'NXT_TWO', 'NXT_THREE'] })
    else check('장비 파일 모두 빼고 실행 = 터미널 카드가 열림', false)
    await clean()
  })

  await step('장비 디렉토리 카드 ⋮ 메뉴 항목 순서 · 장비 카드 `여기서 셸`(UI)', async () => {
    await goBoard(p, hash, '0,0,1', [fc.id, dc.id]) // 앞 단계에서 터미널 카드를 열며 카메라가 움직였으니 두 카드가 다 보이게 다시 맞춤
    await entry().locator('[data-row-menu]').click()
    const acts = await p.locator('[role=menu] [data-act]').evaluateAll((es) => es.map((e) => e.dataset.act))
    check('파일 ⋮ 메뉴: `선택` 바로 아래 `프리셋 골라 실행…`', acts[0] === 'select' && acts[1] === 'execPreset', acts)
    await p.keyboard.press('Escape')
    await p.locator('[role=menu]').waitFor({ state: 'detached' })
    await node().locator('[data-row-menu]').click()
    const nacts = await p.locator('[role=menu] [data-act]').evaluateAll((es) => es.map((e) => e.dataset.act))
    check('스크립트 ⋮ 메뉴: `선택` 바로 아래 `프리셋 골라 실행…`', nacts[0] === 'select' && nacts[1] === 'execPreset', nacts)
    await p.keyboard.press('Escape')
    await p.locator('[role=menu]').waitFor({ state: 'detached' })
    const before = await termIds(hash)
    await el(p, dc.id, '[data-tool="shell"]').click()
    const t = await newTerm(hash, before)
    check('여기서 셸(UI) = 터미널 카드가 열림', !!t)
    if (t) {
      const e = await procEnv(t.processUid)
      if (e.text === null) info(`UI 셸 pid ${e.pid} 환경을 못 읽음`)
      else {
        const kv = e.text.split('\0')
        check('여기서 셸(UI) 시작 환경 = 기본 프리셋(NXT_ONE=from-1 · NXT_TWO) · HOME 장비 값', kv.includes('NXT_ONE=from-1') && kv.includes('NXT_TWO=two') && kv.includes(`HOME=${home}`), { n: kv.filter((x) => /^nxt_/i.test(x)) })
      }
      // 터미널에서 직접 환경을 읽어 봄(스냅샷에 글자가 나옴)
      await waitFor(async () => (await snapText(A(), t.processUid)).includes('f4$'), 10000, 200)
      const ta = p.locator(`[data-term-uid="${t.processUid}"] .xterm-helper-textarea`)
      if (await ta.count()) {
        await ta.focus()
        await p.keyboard.type("env | grep -Ei '^(nxt_|home=)' | sort | sed 's/^/ENV|/'; echo SHOW-DONE", { delay: 5 })
        await p.keyboard.press('Enter')
        const got = await readEnv(A(), t.processUid, 10000)
        expectEnv('셸에서 `env`를 쳐 보면(터미널 출력) 기본 프리셋 변수가 보임', got, { has: { NXT_ONE: 'from-1', NXT_TWO: 'two', HOME: home } })
      } else info('UI 셸의 xterm 입력칸을 못 찾아 입력은 건너뜀')
    }
    await clean()
  })
  await clean().catch(() => {})
  await closeAll()
}

// ---------- privacy ----------
async function gPrivacy() {
  allow(/status of (400|401|403|404|409)/)
  await wipe(A())
  const SECRET = 'SECRET-VALUE-A-9f3c'
  const pa = await mkPreset(A(), 'pv-a', { def: true, vars: [['NXT_SECRET', SECRET], ['NXT_PLAIN', 'plain-a']] })
  const c = acc.c ?? (await account('c'))
  const pc = await mkPreset(C(), 'pv-c', { def: true, vars: [['NXT_CSEC', 'c-secret-77']] })
  const v = await visitorFixture()

  await step('실행된 process 응답·터미널 카드·목록에 프리셋 값이 없음', async () => {
    const before = await termIds(v.hash)
    const r = await execScript('a', scriptShow, { place: { hash: v.hash, parentId: v.fc.id } })
    check('주인 실행 = 200', r.s === 200, r.s)
    const uid = r.b.process.uid
    const got = await readEnv(A(), uid)
    expectEnv('(전제) 이 실행에는 값이 실제로 들어감', got, { has: { NXT_SECRET: SECRET } })
    check('실행 응답(process + card)에 값·변수 이름이 없음', !r.t.includes(SECRET) && !r.t.includes('plain-a') && !r.t.includes('NXT_SECRET'), r.t.slice(0, 300))
    check('실행 응답 process.env에 프리셋 변수가 없음', Array.isArray(r.b.process.env) && !r.b.process.env.some((x) => /^nxt_/i.test(x)), r.b.process.env)
    const list = await call('a', 'GET', '/processes')
    check('GET /processes(주인)에 값이 없음', list.s === 200 && !list.t.includes(SECRET) && !list.t.includes('NXT_SECRET'), list.s)
    const look = await call('a', 'GET', `/processes/lookup?uids=${uid}`)
    check('GET /processes/lookup(주인)에 값이 없음', look.s === 200 && look.t.includes(uid) && !look.t.includes(SECRET), look.s)
    const bd = await call('a', 'GET', `/boards/${v.hash}`)
    check('GET /boards/:hash(주인, 터미널 카드 목록)에 값이 없음', bd.s === 200 && bd.t.includes('"terminal"') && !bd.t.includes(SECRET) && !bd.t.includes('NXT_SECRET'), { s: bd.s, hasTerm: bd.t.includes('"terminal"') })
    const term = (await cardsOf(v.hash)).find((x) => x.kind === 'terminal' && !before.has(x.id))
    info(`주인이 연 터미널 카드의 zoneId = ${term?.zoneId ?? '카드 없음'}(구역 ${v.zone.id}) — 같으면 방문자 B 화면에도 보이는 자리`)
    // 방문자(구역 조작 사람)가 보는 응답
    const bl = await call('b', 'GET', '/processes')
    check('GET /processes(방문자 B)에 주인 프리셋 값이 없음', bl.s === 200 && !bl.t.includes(SECRET) && !bl.t.includes('plain-a') && !bl.t.includes('NXT_SECRET'), { s: bl.s, sawProcess: bl.t.includes(uid) })
    info(`방문자 B의 GET /processes에 주인 process가 ${bl.t.includes(uid) ? '보임(값은 없음)' : '안 보임'}`)
    const bb = await call('b', 'GET', `/boards/${v.hash}`)
    check('GET /boards/:hash(방문자 B)에 주인 프리셋 값이 없음', bb.s === 200 && !bb.t.includes(SECRET) && !bb.t.includes('NXT_SECRET'), bb.s)
    const bl2 = await call('b', 'GET', `/processes/lookup?uids=${uid}`)
    check('GET /processes/lookup(방문자 B)에 값이 없음', bl2.s === 200 && !bl2.t.includes(SECRET), bl2.s)
    const snapB = await B().call('GET', `/processes/snapshot/${uid}`)
    info(`방문자 B가 주인 터미널 스냅샷을 읽음 = ${snapB.status}(터미널 출력은 보는 사람이 원래 보는 것)`)
    await dropTerms(v.hash, ['a', 'b'])
  })

  await step('장비 env 이름 목록(값 없음) · 남의 장비는 안 보임', async () => {
    const devs = await A().must('GET', '/env-presets/devices')
    check('주인 GET /env-presets/devices = f4-chk 한 대, 이름만(= 없음)', devs.length === 1 && devs[0].instance === T.env.instKey && Array.isArray(devs[0].names) && devs[0].names.includes('HOME') && devs[0].names.includes('PATH') && devs[0].names.every((n) => !n.includes('=')), devs.map((d) => ({ i: d.instance, n: d.names?.length })))
    check('이름 목록에 사용자 프리셋 값이 안 섞임(NXT_SECRET 값 없음)', !JSON.stringify(devs).includes(SECRET))
    const bd = await B().must('GET', '/env-presets/devices')
    check('방문자 B(장비 없음)의 /env-presets/devices = 빈 목록', Array.isArray(bd) && bd.length === 0, bd)
    const cd = await C().must('GET', '/env-presets/devices')
    check('다른 회원 C도 빈 목록', cd.length === 0, cd)
  })

  await step('다른 회원은 내 프리셋 id로 404(조회·수정·삭제·복제·변수·순서) · 실행 presetIds=400', async () => {
    const av = pa.vars[0]
    const lc = await C().must('GET', '/env-presets')
    check('C의 목록에는 C 것만(pv-c)', lc.length === 1 && lc[0].name === 'pv-c' && !JSON.stringify(lc).includes(SECRET), lc.map((x) => x.name))
    const st = async (m, path, body, api = C()) => (await api.call(m, path, body)).status
    const rows = {
      'PATCH /env-presets/:idA 이름': await st('PATCH', `/env-presets/${pa.id}`, { name: 'hijack' }),
      'PATCH /env-presets/:idA 기본': await st('PATCH', `/env-presets/${pa.id}`, { isDefault: false }),
      'DELETE /env-presets/:idA': await st('DELETE', `/env-presets/${pa.id}`),
      'POST /env-presets/:idA/copy': await st('POST', `/env-presets/${pa.id}/copy`),
      'POST /env-presets/:idA/vars': await st('POST', `/env-presets/${pa.id}/vars`, { name: 'NXT_X', value: 'x' }),
      'PATCH /env-vars/:varA': await st('PATCH', `/env-vars/${av.id}`, { value: 'hijack' }),
      'DELETE /env-vars/:varA': await st('DELETE', `/env-vars/${av.id}`),
    }
    check('남의 프리셋·변수 = 전부 404', Object.values(rows).every((s) => s === 404), rows)
    const ord = await st('PUT', '/env-presets/order', { ids: [pc.id, pa.id] })
    check('순서 바꾸기에 남의 id가 섞이면 400', ord === 400, ord)
    const mine = await presetList()
    check('주인 것은 그대로(이름·기본·변수 값)', mine.length === 1 && mine[0].name === 'pv-a' && mine[0].isDefault && mine[0].vars[0].value === SECRET, mine)
    const bad = await call('b', 'POST', '/processes/exec', { nodeId: scriptShow, authKey: T.env.instKey, place: { hash: v.hash, parentId: v.fc.id }, presetIds: [pa.id] })
    check('방문자 B가 주인 프리셋 id로 실행 = 400(주인 프리셋이 안 읽힘)', bad.s === 400 && !bad.t.includes(SECRET), bad)
    const bad2 = await call('b', 'POST', `/workers/${encodeURIComponent(MAIN)}/${encodeURIComponent(sub())}/exec`, { folderId: devFolder, cmd: join(FX(), 'show.sh'), cwd: FX(), presetIds: [pa.id] })
    check('방문자 B의 장비 파일 실행에 주인 프리셋 id = 거절(400·403·404), 프로세스는 안 뜸', [400, 403, 404].includes(bad2.s) && !bad2.t.includes(SECRET), { s: bad2.s, m: bad2.b?.message })
    const none = await A().call('GET', '/env-presets/999999')
    info(`GET /env-presets/:id 같은 개별 조회 경로 = ${none.status}(계약에 없음)`)
    const anon = new Api(T.env, 'anon')
    const codes = [(await anon.call('GET', '/env-presets')).status, (await anon.call('POST', '/env-presets', { name: 'x' })).status, (await anon.call('GET', '/env-presets/devices')).status, (await anon.call('PATCH', `/env-vars/${av.id}`, { value: 'x' })).status]
    check('로그인 안 한 요청 = 전부 401', codes.every((s) => s === 401), codes)
  })
  await closeAll()
}

// ---------- visitor ----------
async function gVisitor() {
  allow(/status of (400|403|404|409)/)
  await wipe(A())
  await wipe(B())
  const own = await mkPreset(A(), 'own-def', { def: true, vars: [['NXT_OWNER', 'owner-secret'], ['NXT_BOTH', 'from-owner']] })
  const vp = await mkPreset(B(), 'vis-def', { def: true, vars: [['NXT_VISITOR', 'visitor-val'], ['NXT_BOTH', 'from-visitor']] })
  const v = await visitorFixture()
  void own
  void vp
  await step('API: 방문자가 공유 구역에서 주인 스크립트를 실행 = 방문자 프리셋만', async () => {
    const r = await call('b', 'POST', '/processes/exec', { nodeId: scriptShow, authKey: T.env.instKey, place: { hash: v.hash, parentId: v.fc.id } })
    check('방문자 B 실행 = 200', r.s === 200, { s: r.s, m: r.b?.message })
    if (r.s !== 200) return
    const got = await readEnv(B(), r.b.process.uid)
    expectEnv('출력에 NXT_VISITOR=visitor-val · NXT_BOTH=from-visitor(방문자 것)만, 주인의 NXT_OWNER 없음', got, { has: { NXT_VISITOR: 'visitor-val', NXT_BOTH: 'from-visitor' }, lacks: ['NXT_OWNER'] })
    check('출력 어디에도 주인 값 "owner-secret"·"from-owner"가 없음', !got.text.includes('owner-secret') && !got.text.includes('from-owner'))
    const a = await execScript('a', scriptShow, { place: { hash: v.hash, parentId: v.fc.id } })
    check('주인 A 실행(같은 스크립트) = 200', a.s === 200, a.s)
    if (a.s === 200) expectEnv('주인이 실행하면 주인 것: NXT_OWNER · NXT_BOTH=from-owner, 방문자의 NXT_VISITOR 없음', await readEnv(A(), a.b.process.uid), { has: { NXT_OWNER: 'owner-secret', NXT_BOTH: 'from-owner' }, lacks: ['NXT_VISITOR'] })
    // 서로의 process 응답에 서로의 값이 없음
    const al = await call('a', 'GET', '/processes')
    check('주인 GET /processes에 방문자 프리셋 값이 없음', al.s === 200 && !al.t.includes('visitor-val') && !al.t.includes('from-visitor') && !al.t.includes('NXT_VISITOR'), al.s)
    info(`주인 GET /processes에 방문자 process가 ${al.t.includes(r.b.process.uid) ? '보임' : '안 보임'}`)
    const bl = await call('b', 'GET', '/processes')
    check('방문자 GET /processes에 주인 프리셋 값이 없음', bl.s === 200 && !bl.t.includes('owner-secret') && !bl.t.includes('from-owner') && !bl.t.includes('NXT_OWNER'), bl.s)
    check('방문자 실행 응답(process·card)에 방문자 프리셋 값이 없음', !r.t.includes('visitor-val') && !r.t.includes('NXT_VISITOR'), r.t.slice(0, 200))
    const ab = await call('a', 'GET', `/boards/${v.hash}`)
    check('주인이 보는 탁자 응답에 방문자 값이 없음', ab.s === 200 && !ab.t.includes('visitor-val') && !ab.t.includes('NXT_VISITOR'), ab.s)
    await dropTerms(v.hash, ['a', 'b'])
  })

  await step('UI: 방문자 화면에서 ▸ 실행 · 프리셋 골라 실행(자기 프리셋만 보임)', async () => {
    const pb = await open('b')
    await pb.goto(`${WEB_URL}/b/${v.hash}?cam=0,0,1`)
    await pb.waitForSelector(item(v.fc.id), { timeout: 20000, state: 'attached' })
    await waitFor(() => pb.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
    await sleep(1500)
    const node = el(pb, v.fc.id, `[data-node-id="${scriptShow}"]`)
    await node.waitFor({ timeout: 10000 })
    const before = await termIds(v.hash, B())
    await node.locator('[data-act="exec"]').click()
    const t = await newTerm(v.hash, before, B())
    check('방문자 ▸ 실행 = 터미널 카드가 열림', !!t)
    if (t) expectEnv('방문자 화면 ▸ 실행 = 방문자 기본 프리셋(NXT_VISITOR), 주인 NXT_OWNER 없음', await readEnv(B(), t.processUid), { has: { NXT_VISITOR: 'visitor-val', NXT_BOTH: 'from-visitor' }, lacks: ['NXT_OWNER'] })
    await dropTerms(v.hash, ['a', 'b'])
    // 고르는 창: 방문자 자신의 프리셋만
    await node.locator('[data-row-menu]').click()
    await menuItem(pb, 'execPreset').click()
    const pick = pb.locator('[data-preset-pick]')
    await pick.locator('[data-act="run"]').waitFor({ timeout: 8000 })
    await waitFor(async () => (await count(pick.locator('[data-preset-id]'))) >= 1, 5000)
    await sleep(500)
    const names = await pick.locator('[data-preset-id]').evaluateAll((es) => es.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))
    check('고르는 창 목록 = 방문자의 vis-def 하나(기본·체크됨), 주인의 own-def 없음', names.length === 1 && names[0].includes('vis-def') && !names.some((n) => n.includes('own-def')) && (await attr(pick.locator('[data-preset-id]'), 'aria-checked')) === 'true', names)
    check('들어갈 변수에 NXT_VISITOR·NXT_BOTH만, NXT_OWNER 없음', JSON.stringify(await pick.locator('[data-pick-rows] [data-var-id]').evaluateAll((es) => es.map((e) => e.querySelector('span')?.textContent))) === '["NXT_VISITOR","NXT_BOTH"]')
    await shot(pb, 'visitor-picker-pc')
    const before2 = await termIds(v.hash, B())
    await pick.locator('[data-act="run"]').click()
    const t2 = await newTerm(v.hash, before2, B())
    if (t2) expectEnv('방문자 프리셋 골라 실행 = 방문자 것만', await readEnv(B(), t2.processUid), { has: { NXT_VISITOR: 'visitor-val' }, lacks: ['NXT_OWNER'] })
    else check('방문자 프리셋 골라 실행 = 터미널 카드가 열림', false)
    await dropTerms(v.hash, ['a', 'b'])
  })
  await closeAll()
}

// ---------- phone ----------
async function gPhone() {
  allow(/status of (400|404|409)/)
  await wipe(A())
  const LONGP = 'long-preset-name-'.padEnd(40, 'x') // 40자
  const a = await mkPreset(A(), LONGP, { def: true, vars: [['NXT_ONE', 'v'.repeat(120)], ['NXT_' + 'LONG_NAME_'.repeat(8), 'short'], ['HOME', '/x'], ['NXT_OFF', 'off', false]] })
  const b = await mkPreset(A(), 'second-preset-with-a-long-name-yes-yes', { def: true, vars: [['nxt_one', 'dup'], ['NXT_TWO', 'two']] })
  const c = await mkPreset(A(), 'third', { vars: [['NXT_THREE', 'x']] })
  const { hash, rootId } = await newBoard('f9-phone', { x: 16, y: 16, w: 368, h: 700 })
  const p = await open('a', { phone: true })
  const setup = async () => {
    await goBoard(p, hash, '0,0,1')
    await envTab(p, rootId, { touch: true })
    for (const id of [a.id, b.id]) await expand(p, rootId, id)
  }
  await step('폰 390px: 화면 폭 카드(368px)', async () => {
    await setup()
    const over = await overflowEnv(p, rootId)
    check('368px 카드: 맨 위 줄·프리셋 줄·변수 줄 겹침·가로 넘침 없음', over.length === 0, over)
    const doc = await pageOverflow(p)
    check('페이지 가로 넘침 없음', doc.doc <= 390 && doc.body <= 390, doc)
    const rb = await boxOf(el(p, rootId))
    check('카드가 화면 안(0~390)', rb.x >= 0 && rb.x + rb.w <= 390, rb)
    const tabsBox = await el(p, rootId, '[data-root-tabs]').first().evaluate((e) => ({ ox: getComputedStyle(e).overflowX, sw: e.scrollWidth, cw: e.clientWidth }))
    check('탭 넷이 한 줄에 있고 안 잘림(넘치면 가로 스크롤로 밀어 볼 수 있음)', tabsBox.sw <= tabsBox.cw + 1 || tabsBox.ox === 'auto' || tabsBox.ox === 'scroll', tabsBox)
    await shot(p, 'phone-tab')
    // 추가 줄에 긴 안내(장비 이름·금지 이름)
    const bx = box(p, rootId, a.id)
    await bx.locator('[data-env-new="name"]').fill('HOME')
    await sleep(300)
    check('추가 줄에 주황 안내가 떠도 넘침 없음', (await overflowEnv(p, rootId)).length === 0, await overflowEnv(p, rootId))
    await bx.locator('[data-env-new="name"]').fill('NEXUS_X')
    await sleep(200)
    check('추가 줄에 빨강 안내가 떠도 넘침 없음', (await overflowEnv(p, rootId)).length === 0, await overflowEnv(p, rootId))
    await shot(p, 'phone-tab-hint')
  })
  await step('폰: 카드 최소 폭 240px', async () => {
    const small = await patchCard(rootId, { w: 240, h: 700 })
    check('카드 폭이 240으로 줄어듦(서버 최소 폭)', small.w === 240, { w: small.w })
    await setup()
    const rb = await boxOf(el(p, rootId))
    check('화면의 카드 폭 240', Math.abs(rb.w - small.w) <= 1, rb)
    const over = await overflowEnv(p, rootId)
    check('240px 카드: 맨 위 줄·프리셋 줄·변수 줄 겹침·가로 넘침 없음', over.length === 0, over)
    const doc = await pageOverflow(p)
    check('페이지 가로 넘침 없음', doc.doc <= 390 && doc.body <= 390, doc)
    const strip = await el(p, rootId, '[data-root-tabs] [data-tab]').first().evaluate((t) => {
      let n = t
      while (n && n.parentElement && !(n.scrollWidth > n.clientWidth + 1)) n = n.parentElement
      const tabs = [...t.parentElement.querySelectorAll('[data-tab]')]
      return { sw: n.scrollWidth, cw: n.clientWidth, ox: getComputedStyle(n).overflowX, tabsW: Math.round(tabs.reduce((w, x) => w + x.getBoundingClientRect().width, 0)) }
    })
    check('240px 탭 줄: 탭 넷 폭(약 254)이 카드보다 넓어 가로 스크롤로 밀어 봄(overflow-x auto·scroll) — 밀리지 않고 잘리는 게 아님', strip.sw > strip.cw && (strip.ox === 'auto' || strip.ox === 'scroll'), strip)
    const cut = await el(p, rootId, `[data-preset-id="${a.id}"] [data-preset-name]`).evaluate((e) => ({ ell: getComputedStyle(e).textOverflow, clipped: e.scrollWidth > e.clientWidth }))
    check('40자 프리셋 이름은 "…"로 줄어듦(text-overflow ellipsis + 잘림)', cut.ell === 'ellipsis' && cut.clipped, cut)
    await shot(p, 'phone-tab-240')
    // 변수 줄 버튼이 눌릴 만한 크기(터치): ⋮ 폭 >= 28
    const menus = await el(p, rootId, '[data-act="var-menu"], [data-act="preset-menu"]').evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().width)))
    check('⋮ 버튼 폭 28 이상(240px에서도 안 눌림 없음)', menus.length > 0 && menus.every((w) => w >= 28), menus)
    // 폰에서 프리셋 만들기 창
    await el(p, rootId, '[data-act="add-preset"]').tap()
    const d = p.locator(ENVDLG)
    await d.locator('[data-env-input]').waitFor()
    const db = await boxOf(d.locator('.MuiDialog-paper'))
    check('프리셋 이름 창이 화면 안(0~390)', db.x >= 0 && db.x + db.w <= 390, db)
    await shot(p, 'phone-dialog')
    await d.locator('[data-dialog-btn="cancel"]').tap()
    await d.waitFor({ state: 'detached' })
    void c
  })
  await closeAll()
}

// ===== 실행 =====
const GROUPS = [
  ['tab', '탭 화면', gTab],
  ['check', '입력 중 바로 확인', gCheck],
  ['run', '실행 결과', gRun],
  ['privacy', '비공개', gPrivacy],
  ['visitor', '방문자', gVisitor],
  ['phone', '폰 폭', gPhone],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const hard = setTimeout(async () => {
  console.log('시간 초과(25분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 25 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 순서 의존: a가 첫 회원(관리자). 상한을 올린 뒤 로그인해야 함
  const first = await env.makeUser('f9chk-a')
  await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: LIMIT })
  acc.a = { key: 'a', name: 'f9chk-a', api: first, uid: first.uid, state: await loginState('f9chk-a') }
  await account('b')
  await account('c')
  env.instKey = await env.startWorker(first)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  await prepare()

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await T.browser.newContext({ viewport: { width: 1280, height: 800 }, storageState: acc.a.state })
  const wp = await warm.newPage()
  for (const path of ['/', '/devices', '/']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  for (const e of bad) console.log(`    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`)
  check('콘솔 오류 없음(일부러 낸 실패 응답 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 200)} ${e.url}`).join(''))
  info(`거른 콘솔 오류(일부러 낸 실패) ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(흔들림 원인 후보)`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup (정리) ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
const num = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${num(r, 'PASS')} | ${num(r, 'FAIL')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${num(results, 'PASS')} · 실패 ${fails.length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 600) : ''}`)
for (const n of notes) console.log(`  NOTE [${n.group}] ${n.text}`)
console.log(`스크린샷: ${OUT}/`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
