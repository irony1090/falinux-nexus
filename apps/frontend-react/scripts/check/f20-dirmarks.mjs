// F20 시험: 장비 디렉토리 경로 북마크(2026-12-30). 약속 = vault REF-dir-marks.md
// 격리 환경(임시 DB + supervisor 5051 + 시험용 worker f4-chk + vite 5062, f4-env.mjs). 개발 서버·개발 DB는 안 건드림.
// 실행: env -u NEXUS_PUSH_URL -u PUSH_KEY -u NEXUS_PUSH_KEY -u CLAUDECODE node scripts/check/f20-dirmarks.mjs
// 환경변수: ONLY=api,roles,ui,sync,broken,phone,look,extra STALE_WAIT=초(탁자 복귀 뒤 더 기다려 다시 봄) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) SUPERVISOR_PORT·WEB_PORT·F4_DB KEEP=1
// 결과 이름의 앞 숫자 = 확인 항목 번호(1~15), X = 항목 밖 확인. 스크린샷 = out/f20/
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { psql } from './f2-env.mjs'
import { Api, DB, MAIN, PW, SUPERVISOR_URL, WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, allow, camOf, loginUI, setGroup as setF4Group, settleCam, sleep, touchOf, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f20')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) rmSync(join(OUT, f))
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()

// ===== 결과 =====
const results = []
const notes = []
let GROUP = 'setup'
let focus = null
let shotN = 0
const shots = []
function setGroup(g) {
  GROUP = g
  setF4Group(g)
}
function check(name, ok, note = '') {
  const text = typeof note === 'string' ? note : JSON.stringify(note)
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note: text })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${!ok && text ? '  -- ' + String(text).slice(0, 700) : ''}`)
  if (!ok && focus && !focus.isClosed()) shots.push(focus.screenshot({ path: `${OUT}/fail-${GROUP}-${++shotN}.png` }).catch(() => {}))
  return !!ok
}
const info = (text) => {
  notes.push(`[${GROUP}] ${text}`)
  console.log(`NOTE  [${GROUP}] ${text}`)
}
const J = (v) => JSON.stringify(v)
const within = (promise, ms, fallback) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, fallback).unref())])
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` }).catch(() => {})

// ===== 창 =====
const CTXS = []
const PC = { width: 1280, height: 800 }
const PHONE = { width: 360, height: 740 }
async function open({ phone = false, state = T.state, who = '', init } = {}) {
  const ctx = await T.browser.newContext({ viewport: phone ? PHONE : PC, locale: 'ko-KR', storageState: state ?? undefined, ...(phone && { hasTouch: true, isMobile: true }) })
  CTXS.push(ctx)
  if (init) await ctx.addInitScript(init.fn, init.arg)
  const page = watch(await ctx.newPage(), who || (phone ? 'phone' : 'pc'))
  focus = page
  return page
}
async function closeAll() {
  await Promise.all(shots)
  shots.length = 0
  focus = null
  for (const c of CTXS.splice(0)) await within(c.close().catch(() => {}), 8000)
}
async function step(name, fn, limit = 90_000) {
  const HUNG = Symbol('hung')
  try {
    if ((await within(fn(), limit, HUNG)) === HUNG) check(`${name} (${limit / 1000}초 안에 끝남)`, false, '멈춤')
  } catch (e) {
    check(`${name} (예외 없음)`, false, String(e?.stack ?? e).split('\n').slice(0, 6).join(' / '))
  }
  await closeAll()
}

// ===== API =====
const must = (m, p, b) => T.A.must(m, p, b)
const q = encodeURIComponent
const S = {} // 시험 자료: folder(장비 폴더 노드) · mainKey · subKey · 경로들
const addM = (api, path, { folderId = S.folder, mainKey = S.mainKey, subKey = S.subKey } = {}) => api.call('POST', '/dir-marks', { mainKey, subKey, folderId, path })
const listM = async (api, mainKey = S.mainKey) => (await api.call('GET', `/dir-marks?mainKey=${q(mainKey)}`)).body
const renM = (api, id, name) => api.call('PATCH', `/dir-marks/${id}`, { name })
const delM = (api, id) => api.call('DELETE', `/dir-marks/${id}`)
const clearM = async (api, mainKey = S.mainKey) => {
  for (const m of await listM(api, mainKey)) await delM(api, m.id)
}
const paths = (list) => (Array.isArray(list) ? list.map((m) => m.path) : list)
const countRows = (uid, mainKey) => Number(psql(`SELECT COUNT(*) FROM dir_marks WHERE user_id = ${uid} AND main_key = '${mainKey}'`, DB))

const newBoard = async (name) => {
  const hash = (await must('POST', '/boards', { name })).hash
  const root = (await must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await must('PATCH', `/cards/${root.id}`, { x: -4000, y: -4000 })
  return hash
}
const patchCard = (id, body) => must('PATCH', `/cards/${id}`, body)
async function mkCard(hash, body, place) {
  const c = await must('POST', `/boards/${hash}/cards`, body)
  await patchCard(c.id, place)
  return c.id
}
const devCard = (hash, path, place) => mkCard(hash, { kind: 'device', nodeId: S.folder, instance: T.inst, path }, place)
const serverCard = (id) => must('GET', `/cards/${id}`)
const cardCount = async (hash) => (await must('GET', `/boards/${hash}`)).cards.length
const goCard = (id, path) => must('POST', `/cards/${id}/go`, { path })

// ===== 화면 =====
const item = (id) => `[data-board-item="${id}"]`
const btn = (page, id) => page.locator(`${item(id)} [data-nav="marks"]`)
const marked = (page, id) => btn(page, id).getAttribute('data-marked')
const waitMarked = (page, id, v, ms = 8000) => waitFor(async () => (await marked(page, id)) === v, ms)
const menu = (page) => page.locator('[role=menu]')
const row = (page, path) => page.locator(`[role=menu] [data-mark="${path}"]`)
const rowsOf = (page) =>
  page.locator('[role=menu] [data-mark]').evaluateAll((els) =>
    els.map((e) => ({ path: e.dataset.mark, name: e.querySelector('.MuiListItemText-primary')?.textContent, selected: e.classList.contains('Mui-selected') })),
  )
const pathInputs = (page) => page.locator('[data-path-input]').count()
const dialog = (page) => page.locator('[data-dialog="mark-name"]')
async function openMenu(page, id, { touch = false } = {}) {
  if (touch) await btn(page, id).tap()
  else await btn(page, id).click()
  await menu(page).waitFor()
  await sleep(350) // 펼침 전환
}
async function menuGone(page) {
  return waitFor(async () => (await menu(page).count()) === 0, 4000)
}
async function closeMenu(page) {
  await page.keyboard.press('Escape')
  await menuGone(page)
}
const cellsReady = (page, id) => page.locator(item(id)).locator('[data-dir-cell], [data-list-empty], [data-list-error], [data-node-id]').first().waitFor({ state: 'attached', timeout: 15000 })
async function go(page, hash, ids = [], cam = '0,0,1') {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}?cam=${cam}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  for (const id of ids) {
    await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
    await cellsReady(page, id)
  }
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
}
// 카드가 그 폴더를 보여 주는지: 서버 카드 경로 + 화면의 표식 파일
const marker = (path) => `${path}/in-${path.split('/').pop().slice(0, 12)}.txt`
async function showing(page, id, path, ms = 8000) {
  return !!(await waitFor(async () => (await serverCard(id)).path === path && (await page.locator(`${item(id)} [data-entry-path="${marker(path)}"]`).count()) === 1, ms))
}
const rectOf = (loc) =>
  loc.first().evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }
  })
// 경로 줄의 빈 곳(여기를 누르면 직접 입력이 열림)
async function barBlank(page, id) {
  const b = await page.locator(`${item(id)} [data-crumbs]`).boundingBox()
  return { x: b.x + b.width + 10, y: b.y + b.height / 2 }
}
// 덮개가 받는 점(후보 중 첫 번째). 경로 줄이 메뉴에 가려지거나 조각이 줄을 꽉 채우는 폰용
async function backdropPoint(page) {
  for (const [x, y] of [[180, 20], [8, 200], [180, 200], [8, 600], [180, 720]]) if ((await hitAt(page, { x, y })) === 'backdrop') return { x, y }
  return null
}
const hitAt = (page, p) =>
  page.evaluate(([x, y]) => {
    const e = document.elementFromPoint(x, y)
    if (!e) return 'none'
    if (e.closest('.MuiBackdrop-root')) return 'backdrop'
    if (e.closest('.MuiPaper-root') && e.closest('.MuiMenu-root, .MuiDialog-root')) return 'paper'
    if (e.classList.contains('MuiDialog-container')) return 'backdrop' // 창 바깥 = 가운데 맞춤 상자
    return e.tagName + ' ' + (e.closest('[data-path-bar]') ? 'path-bar' : '')
  }, [p.x, p.y])
// 메뉴의 모양: 화면 안인지, 줄의 글자·단추가 넘치는지
const menuGeom = (page) =>
  page.evaluate(() => {
    const list = document.querySelector('[role=menu]')
    const paper = list.closest('.MuiPaper-root')
    const r = (e) => {
      const b = e.getBoundingClientRect()
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }
    }
    const rows = [...list.querySelectorAll('[data-mark]')].map((row) => {
      const p = row.querySelector('.MuiListItemText-primary'), s = row.querySelector('.MuiListItemText-secondary')
      return { row: r(row), pCut: p.scrollWidth > p.clientWidth, pEll: getComputedStyle(p).textOverflow, sCut: s.scrollWidth > s.clientWidth, sEll: getComputedStyle(s).textOverflow, text: r(p), btns: [...row.querySelectorAll('button')].map(r) }
    })
    return { vw: innerWidth, vh: innerHeight, paper: r(paper), sw: paper.scrollWidth, cw: paper.clientWidth, sh: paper.scrollHeight, ch: paper.clientHeight, rows }
  })
const inView = (g) => g.paper.x >= 0 && g.paper.y >= 0 && g.paper.r <= g.vw && g.paper.b <= g.vh
const rowsFit = (g) => g.sw <= g.cw && g.rows.every((x) => x.btns.length === 2 && x.btns.every((b) => b.r <= g.paper.r && b.x >= g.paper.x && b.x >= x.text.r - 1) && (!x.pCut || x.pEll === 'ellipsis') && (!x.sCut || x.sEll === 'ellipsis'))
const badRows = (g) => g.rows.filter((x) => x.btns.some((b) => b.r > g.paper.r || b.x < x.text.r - 1)).slice(0, 3)
const dialogGeom = (page) =>
  page.evaluate(() => {
    const paper = document.querySelector('[data-dialog="mark-name"] .MuiDialog-paper')
    const help = paper.querySelector('.MuiFormHelperText-root')
    const b = paper.getBoundingClientRect(), h = help.getBoundingClientRect()
    return { vw: innerWidth, vh: innerHeight, paper: { x: Math.round(b.x), y: Math.round(b.y), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width) }, helpOver: help.scrollWidth - help.clientWidth, helpRight: Math.round(h.right), helpH: Math.round(h.height), helpBottom: Math.round(h.bottom), helpText: help.textContent }
  })

// 계정 = 따로 로그인한 세션
async function account(name) {
  const api = await T.env.makeUser(name)
  const ctx = await T.browser.newContext({ viewport: PC })
  const page = await ctx.newPage()
  await loginUI(page, name)
  await sleep(300)
  const state = await ctx.storageState()
  await ctx.close()
  return { name, api, uid: api.uid, state }
}
const ACC = {}
const acc = async (key) => (ACC[key] ||= await account(`f20chk-${key}`))

function fixtures(env) {
  const root = join(env.fx, 'bm')
  const dir = (p) => {
    mkdirSync(p, { recursive: true })
    writeFileSync(marker(p), 'x\n')
    return p
  }
  S.root = root
  for (const n of ['alpha', 'beta', 'gamma', 'shared']) S[n] = dir(join(root, n))
  S.sub = dir(join(S.shared, 'sub'))
  S.long = dir(join(root, 'quarterly_financial_report_archive_backup_2026_final_revision_v2'))
  S.deep = dir(join(root, 'deep', 'first-level-directory', 'second-level-directory', 'third-level-directory', 'target'))
}

// =====================================================================================
async function gApi() {
  const A = T.A, B = (await acc('b')).api, p1 = S.alpha, p2 = S.beta, p3 = S.gamma
  await clearM(A)

  await step('1 추가·목록', async () => {
    check('1: 처음 목록 = 빈 배열', J(await listM(A)) === '[]', await listM(A))
    const r1 = await addM(A, p1), r2 = await addM(A, p2), r3 = await addM(A, p3)
    check('1: 추가 = 200 + 그 장비의 새 목록', [r1, r2, r3].every((r) => r.status === 200) && J(paths(r3.body)) === J([p1, p2, p3]), { s: [r1.status, r2.status, r3.status], got: paths(r3.body) })
    check('1: 목록 = 추가한 순서', J(paths(await listM(A))) === J([p1, p2, p3]), paths(await listM(A)))
    const id2 = (await listM(A))[1].id
    await renM(A, id2, '둘')
    const again = await addM(A, p2)
    check('1: 같은 경로 다시 추가 = 200, 하나 그대로, 이름·순서 유지', again.status === 200 && J(paths(again.body)) === J([p1, p2, p3]) && again.body[1].name === '둘' && again.body[1].id === id2 && countRows(A.uid, S.mainKey) === 3, { status: again.status, body: again.body })
    const zero = await addM(A, p1, { folderId: 0 })
    check('1: 주인의 folderId 0 추가(이미 있는 경로) = 200, 그대로', zero.status === 200 && zero.body.length === 3, { status: zero.status, body: zero.body })
  })

  await step('2 이름 바꾸기', async () => {
    const id = (await listM(A))[0].id
    const name = async () => (await listM(A))[0].name
    const r = await renM(A, id, '  작업 폴더  ')
    check('2: 이름 바꾸기 = 200, 앞뒤 공백 뺌', r.status === 200 && (await name()) === '작업 폴더', { status: r.status, name: await name() })
    const e = await renM(A, id, '')
    check('2: 빈 이름 = "" 로 되돌림', e.status === 200 && (await name()) === '', { status: e.status, name: await name() })
    await renM(A, id, 'x')
    const sp = await renM(A, id, '   ')
    check('2: 공백만 = ""', sp.status === 200 && (await name()) === '', { status: sp.status, name: await name() })
    const k40 = '가'.repeat(40)
    const ok40 = await renM(A, id, k40)
    check('2: 한글 40자 = 200', ok40.status === 200 && (await name()) === k40, ok40.status)
    const bad = await renM(A, id, '가'.repeat(41)), badA = await renM(A, id, 'a'.repeat(41))
    check('2: 41자 = 400, 이름 그대로', bad.status === 400 && badA.status === 400 && (await name()) === k40, { s: [bad.status, badA.status], body: bad.body, name: await name() })
    const emoji = await renM(A, id, '📁'.repeat(40))
    check('2: 이모지 40글자(코드 포인트) = 200', emoji.status === 200, { status: emoji.status, body: emoji.body })
    await renM(A, id, '')
  })

  await step('3 삭제·남의 id', async () => {
    const list = await listM(A), last = list[2]
    const d = await delM(A, last.id)
    check('3: 삭제 = 200 + 남은 목록', d.status === 200 && J(paths(d.body)) === J([p1, p2]), { status: d.status, got: paths(d.body) })
    const again = await delM(A, last.id), none = await delM(A, 999999999), noneP = await renM(A, 999999999, 'x')
    check('3: 없는 id DELETE·PATCH = 404', again.status === 404 && none.status === 404 && noneP.status === 404, [again.status, none.status, noneP.status])
    const bad = await delM(A, 'abc')
    check('3: 숫자 아닌 id = 400', bad.status === 400, bad.status)
    const before = psql(`SELECT id, user_id, main_key, path, name FROM dir_marks WHERE id = ${list[1].id}`, DB)
    const bp = await renM(B, list[1].id, '뺏기'), bd = await delM(B, list[1].id)
    const after = psql(`SELECT id, user_id, main_key, path, name FROM dir_marks WHERE id = ${list[1].id}`, DB)
    check('3: 다른 회원의 PATCH·DELETE = 404, 원래 행 그대로', bp.status === 404 && bd.status === 404 && before === after && before !== '', { s: [bp.status, bd.status], before, after })
  })

  await step('4 다른 회원', async () => {
    const zero = await addM(B, p1, { folderId: 0 })
    check('4: 다른 회원이 folderId 0으로 남의 장비에 추가 = 404', zero.status === 404 && countRows(B.uid, S.mainKey) === 0, { status: zero.status, body: zero.body })
    const omit = await B.call('POST', '/dir-marks', { mainKey: S.mainKey, subKey: S.subKey, path: p1 })
    check('4: folderId를 빼도 404', omit.status === 404, omit.status)
    const viaFolder = await addM(B, p1)
    check('4: 공유받지 않은 회원이 주인의 folderId로 추가 = 404', viaFolder.status === 404, { status: viaFolder.status, body: viaFolder.body })
    check('4: 다른 회원의 목록 = 빈 배열', J(await listM(B)) === '[]' && (await listM(A)).length === 2, { b: await listM(B), a: (await listM(A)).length })
    const anon = await fetch(`${SUPERVISOR_URL}/api/dir-marks?mainKey=${q(S.mainKey)}`)
    check('X: 로그인 안 함 = 401', anon.status === 401, anon.status)
  })

  await step('5 경로 길이', async () => {
    await clearM(A)
    const e = await addM(A, ''), none = await A.call('POST', '/dir-marks', { mainKey: S.mainKey, subKey: S.subKey, folderId: S.folder })
    check('5: 빈 경로·경로 없음 = 400', e.status === 400 && none.status === 400, [e.status, none.status])
    // 압축이 안 되는 글자(색인 한 줄 한도를 넘는지 보려고)
    const rnd = (n) => Array.from({ length: n }, () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 62)]).join('')
    const p3500 = '/' + rnd(3499), p4096 = '/' + rnd(4095), p4097 = '/' + rnd(4096)
    const a = await addM(A, p3500), b = await addM(A, p4096)
    check('5: 3500바이트 경로 추가 = 200', a.status === 200 && paths(a.body).includes(p3500), { status: a.status, body: typeof a.body === 'string' ? a.body.slice(0, 200) : a.body?.message })
    check('5: 정확히 4096바이트 = 200', b.status === 200 && paths(b.body).includes(p4096), { status: b.status, msg: b.body?.message })
    const c = await addM(A, p4097)
    check('5: 4097바이트 = 400', c.status === 400, { status: c.status, msg: c.body?.message })
    const k = '/' + '가'.repeat(1365)
    const m1 = await addM(A, k), m2 = await addM(A, k + 'a')
    check('5: 한글 경로 4096바이트 = 200, 4097바이트 = 400(바이트로 셈)', m1.status === 200 && m2.status === 400, { bytes: [Buffer.byteLength(k), Buffer.byteLength(k + 'a')], s: [m1.status, m2.status] })
    const dup = await addM(A, p4096)
    check('5: 긴 경로 다시 추가 = 하나 그대로', dup.status === 200 && dup.body.length === 3, { status: dup.status, n: dup.body?.length })
    const nul = await addM(A, '/a\u0000b')
    check('X: NUL이 든 경로 = 400', nul.status === 400, nul.status)
    await clearM(A)
  })

  await step('6 50개 한도', async () => {
    await must('POST', '/devices', { mainKey: 'f20-lim' })
    const on = { folderId: 0, mainKey: 'f20-lim', subKey: '1' }
    const codes = []
    for (let i = 1; i <= 50; i++) codes.push((await addM(A, `/lim/${i}`, on)).status)
    check('6: 50개까지 200', codes.every((s) => s === 200) && countRows(A.uid, 'f20-lim') === 50, { codes: [...new Set(codes)], n: countRows(A.uid, 'f20-lim') })
    const over = await addM(A, '/lim/51', on)
    check('6: 51번째 = 400, 50개 그대로(되돌려짐)', over.status === 400 && countRows(A.uid, 'f20-lim') === 50, { status: over.status, msg: over.body?.message, n: countRows(A.uid, 'f20-lim') })
    await renM(A, (await listM(A, 'f20-lim'))[6].id, '일곱')
    const dup = await addM(A, '/lim/7', on)
    check('6: 꽉 찬 상태에서 이미 있는 경로 다시 추가 = 200(이름 유지)', dup.status === 200 && dup.body.length === 50 && dup.body[6].name === '일곱', { status: dup.status, n: dup.body?.length })
    const other = await addM(A, p1)
    check('X: 다른 장비에는 계속 추가됨(한도 = 장비마다)', other.status === 200, other.status)
    await delM(A, (await listM(A, 'f20-lim'))[0].id)
    const free = await addM(A, '/lim/51', on)
    check('X: 하나 빼면 다시 추가됨', free.status === 200 && countRows(A.uid, 'f20-lim') === 50, free.status)
    // 동시 추가: 49개에서 20개를 한꺼번에
    await delM(A, (await listM(A, 'f20-lim'))[0].id)
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => addM(A, `/race/${i}`, on)))
    const n = countRows(A.uid, 'f20-lim')
    check('X: 같은 로그인 세션에서 동시에 20개를 추가해도 50개를 안 넘음', n <= 50, { n, ok: all.filter((r) => r.status === 200).length, over: all.filter((r) => r.status === 400).length })
    info(`동시 추가(49개 + 20개 동시): 200 ${all.filter((r) => r.status === 200).length}건, 400 ${all.filter((r) => r.status === 400).length}건, 남은 행 ${n}`)
    // 로그인 세션 여럿에서 동시에(기기 여러 대)
    const many = []
    for (let i = 0; i < 6; i++) {
      const c = new Api(T.env, `a${i}`)
      await c.must('POST', '/users/session', { identification: 'f20chk-a', password: PW })
      many.push(c)
    }
    let worst = 0
    for (let round = 0; round < 5; round++) {
      await clearM(A, 'f20-lim')
      for (let i = 1; i <= 49; i++) await addM(A, `/lim/${i}`, on)
      await Promise.all(Array.from({ length: 24 }, (_, i) => addM(many[i % many.length], `/race2/${round}/${i}`, on)))
      worst = Math.max(worst, countRows(A.uid, 'f20-lim'))
    }
    check('X: 로그인 세션 6개에서 동시에 추가해도 50개를 안 넘음(49개 + 24건, 5회)', worst <= 50, { worst })
    info(`여러 세션 동시 추가 5회 중 가장 많이 남은 행 = ${worst}`)
    await clearM(A, 'f20-lim')
    await clearM(A)
  }, 180_000)
}

// =====================================================================================
async function gRoles() {
  const A = T.A, b = await acc('b'), c = await acc('c'), d = await acc('d')
  await clearM(A)
  const hash = await newBoard('f20-roles')
  const z = await must('POST', `/boards/${hash}/zones`, { name: '공유', x: 16, y: 16, w: 960, h: 640 })
  await must('PUT', `/zones/${z.id}/members`, { members: [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }] })
  const cid = await devCard(hash, S.shared, { x: 48, y: 80, w: 640, h: 480 })

  await step('7 공유 회원 API', async () => {
    const card = await serverCard(cid)
    check('7: (준비) 장비 카드가 구역 위, 공유 뿌리 = shared', card.zoneId === z.id && card.rootPath === S.shared, { zone: card.zoneId, root: card.rootPath })
    const ok1 = await addM(b.api, S.shared), ok2 = await addM(b.api, S.sub)
    check('7: 공유 회원(조작) 범위 안 경로 추가 = 200', ok1.status === 200 && ok2.status === 200 && J(paths(ok2.body)) === J([S.shared, S.sub]), { s: [ok1.status, ok2.status], body: ok2.body })
    for (const [label, path] of [['형제 폴더', S.alpha], ['윗 폴더', S.root], ['.. 로 벗어남', `${S.shared}/../alpha`], ['이름 앞부분만 같은 폴더', `${S.shared}-evil`], ['루트', '/']]) {
      const r = await addM(b.api, path)
      check(`7: 공유 회원 범위 밖(${label}) = 거절`, r.status === 404 || r.status === 403, { status: r.status, path })
    }
    const zero = await addM(b.api, S.shared, { folderId: 0 })
    check('7: 공유 회원도 folderId 0 = 404', zero.status === 404, zero.status)
    const wrong = await addM(b.api, S.shared, { subKey: 'no-such-sub' })
    check('X: 카드에 없는 subKey = 거절', wrong.status === 404 || wrong.status === 403, wrong.status)
    const v = await addM(c.api, S.sub)
    check('7: 공유 회원(보기) 범위 안 추가 = 200(API, 목록 보기와 같은 판정)', v.status === 200 && v.body.length === 1, { status: v.status, body: v.body })
    const non = await addM(d.api, S.shared)
    check('7: 구역에 없는 회원 = 404', non.status === 404, non.status)
    check('7: 회원마다 자기 것만(주인 목록에 회원 것 안 섞임)', J(await listM(A)) === '[]' && (await listM(b.api)).length === 2 && (await listM(c.api)).length === 1, { a: await listM(A), b: paths(await listM(b.api)), c: paths(await listM(c.api)) })
  })

  await step('7·14 손님', async () => {
    const link = await must('POST', `/zones/${z.id}/invites`, { level: 20, expiresIn: 3600, allowGuest: true })
    const g = await open({ state: null, who: 'guest' })
    const asked = []
    g.on('request', (r) => r.url().includes('/api/dir-marks') && asked.push(r.method() + ' ' + r.url()))
    await g.goto(`${WEB_URL}/invite/${link.token}`)
    await g.locator('[data-inv="guest-name"]').fill('손님20')
    await g.locator('[data-inv="guest-enter"]').click()
    await g.waitForURL(`**/b/${hash}*`)
    await go(g, hash, [cid])
    const nav = await g.locator(`${item(cid)} [data-card-nav]`).count()
    check('14: 손님 화면 = 장비 카드 경로 줄은 있고 북마크 버튼 없음', nav === 1 && (await g.locator('[data-nav="marks"]').count()) === 0 && (await g.locator(`${item(cid)} [data-dir-cell]`).count()) > 0, { nav, marks: await g.locator('[data-nav="marks"]').count() })
    await sleep(800)
    check('14: 손님 화면은 /dir-marks를 부르지 않음', asked.length === 0, asked)
    await shot(g, 'guest-card')
    const call = (method, path, body) =>
      g.evaluate(
        async ([m, p, bd]) => {
          const r = await fetch('/api' + p, { method: m, headers: bd ? { 'Content-Type': 'application/json' } : {}, body: bd ? JSON.stringify(bd) : undefined })
          return { status: r.status, body: await r.json().catch(() => null) }
        },
        [method, path, body],
      )
    const anyId = (await listM(b.api))[0].id
    const got = {
      get: (await call('GET', `/dir-marks?mainKey=${q(S.mainKey)}`)).status,
      post: (await call('POST', '/dir-marks', { mainKey: S.mainKey, subKey: S.subKey, folderId: S.folder, path: S.shared })).status,
      patch: (await call('PATCH', `/dir-marks/${anyId}`, { name: 'x' })).status,
      del: (await call('DELETE', `/dir-marks/${anyId}`)).status,
    }
    check('7: 손님 = 403(목록·추가·이름·삭제)', Object.values(got).every((s) => s === 403), got)
  })

  await step('14 Nexus 폴더 카드', async () => {
    const h = await newBoard('f20-folder')
    const fid = await mkCard(h, { kind: 'folder', nodeId: S.folder }, { x: 40, y: 60, w: 480, h: 400 })
    const rid = await mkCard(h, { kind: 'folder' }, { x: 560, y: 60, w: 480, h: 400 })
    const p = await open()
    await go(p, h, [], '0,0,1')
    await p.locator(`${item(fid)} [data-card-nav]`).waitFor()
    await p.locator(`${item(rid)} [data-card-nav]`).waitFor()
    await sleep(800)
    check('14: Nexus 폴더 카드(장비 지정 폴더·내 루트)에는 북마크 버튼 없음', (await p.locator('[data-nav="marks"]').count()) === 0, await p.locator('[data-nav="marks"]').count())
  })

  await step('X 공유 회원 화면', async () => {
    await clearM(b.api)
    const pa = await open({ who: 'owner' })
    const pb = await open({ state: b.state, who: 'member20' })
    const frames = { a: 0, b: 0 }
    for (const [k, p] of [['a', pa], ['b', pb]]) p.on('websocket', (ws) => ws.on('framereceived', (f) => String(f.payload).includes('DIRMARK:CHANGE') && frames[k]++))
    await go(pa, hash, [cid])
    await go(pb, hash, [cid])
    check('X: 공유 회원(조작) 화면에 북마크 버튼 켜짐', (await btn(pb, cid).count()) === 1 && !(await btn(pb, cid).isDisabled()))
    await openMenu(pb, cid)
    await pb.locator('[data-mark-act="add-here"]').click()
    check('X: 공유 회원이 화면에서 추가', await waitMarked(pb, cid, '1'), await marked(pb, cid))
    await sleep(800)
    check('X: 신호(DIRMARK:CHANGE)는 자기 계정에만(주인 창은 안 받음)', frames.b >= 1 && frames.a === 0 && (await marked(pa, cid)) === '0', frames)
    // 주인이 더 안쪽으로 이동 -> 공유 뿌리가 좁아짐 -> 회원의 옛 북마크는 범위 밖
    await goCard(cid, S.sub)
    await showing(pb, cid, S.sub)
    await openMenu(pb, cid)
    await row(pb, S.shared).click()
    const alertBox = pb.locator('[data-app-dialog] [role=dialog]')
    const seen = await alertBox.waitFor({ timeout: 6000 }).then(() => true, () => false)
    const text = seen ? (await alertBox.innerText()).replace(/\s+/g, ' ') : ''
    check('X: 범위 밖이 된 북마크를 고르면 안내가 뜨고 카드는 그대로', seen && (await serverCard(cid)).path === S.sub, { text, path: (await serverCard(cid)).path })
    info(`뿌리가 좁아진 뒤 회원이 옛 북마크를 고름 -> 안내 "${text}"`)
    await goCard(cid, S.shared)

    const pc = await open({ state: c.state, who: 'member10' })
    await go(pc, hash, [cid])
    check('X: 보기 단계 회원 = 버튼 흐림', (await btn(pc, cid).count()) === 1 && (await btn(pc, cid).isDisabled()), await btn(pc, cid).count())
  })
  await clearM(b.api)
  await clearM(c.api)
}

// =====================================================================================
async function gUi() {
  const A = T.A
  await clearM(A)
  const hash = await newBoard('f20-ui')
  const cid = await devCard(hash, S.alpha, { x: 40, y: 60, w: 640, h: 480 })
  const empty = async (page) => (await menu(page).innerText()).includes('북마크가 없습니다')

  await step('8 추가', async () => {
    const p = await open()
    await go(p, hash, [cid])
    check('8: 북마크 버튼이 있고 처음엔 data-marked=0', (await btn(p, cid).count()) === 1 && (await marked(p, cid)) === '0', await marked(p, cid))
    await openMenu(p, cid) // 카드를 먼저 고르지 않고 바로 누름
    check('8: 메뉴 = "이 폴더 북마크" + "북마크가 없습니다"', (await p.locator('[data-mark-act="add-here"]').count()) === 1 && (await empty(p)), await menu(p).innerText())
    await p.locator('[data-mark-act="add-here"]').click()
    check('8: "이 폴더 북마크" -> data-marked=1, 메뉴 닫힘', (await waitMarked(p, cid, '1')) && (await menuGone(p)), await marked(p, cid))
    check('8: 서버에 지금 폴더가 들어감', J(paths(await listM(A))) === J([S.alpha]), paths(await listM(A)))
    await openMenu(p, cid)
    const rows = await rowsOf(p)
    check('8: 목록 줄 = 폴더 이름 + 지금 폴더 표시, 위 항목 = "빼기"', J(rows) === J([{ path: S.alpha, name: 'alpha', selected: true }]) && (await p.locator('[data-mark-act="remove-here"]').count()) === 1, rows)
    await p.locator('[data-mark-act="remove-here"]').click()
    check('8: "이 폴더 북마크 빼기" -> data-marked=0, 서버에서 지워짐', (await waitMarked(p, cid, '0')) && J(await listM(A)) === '[]', await listM(A))
    await openMenu(p, cid)
    await p.locator('[data-mark-act="add-here"]').click()
    await waitMarked(p, cid, '1')
  })

  await step('9 고르면 이동·뒤로', async () => {
    const p = await open()
    await go(p, hash, [cid])
    const n0 = await cardCount(hash)
    await goCard(cid, S.beta)
    await showing(p, cid, S.beta)
    check('9: 다른 폴더 = data-marked=0', await waitMarked(p, cid, '0'), await marked(p, cid))
    await openMenu(p, cid)
    await p.locator('[data-mark-act="add-here"]').click()
    await waitMarked(p, cid, '1')
    await goCard(cid, S.gamma)
    await showing(p, cid, S.gamma)
    await openMenu(p, cid)
    await row(p, S.alpha).click()
    check('9: 목록에서 고르면 같은 카드가 그 경로로 이동', await showing(p, cid, S.alpha), (await serverCard(cid)).path)
    check('9: 새 카드는 안 생김, 메뉴 닫힘', (await cardCount(hash)) === n0 && (await menuGone(p)), { n0, n: await cardCount(hash) })
    check('9: 이동한 폴더 = data-marked=1', await waitMarked(p, cid, '1'))
    await p.locator(`${item(cid)} [data-nav=back]`).click()
    check('9: 뒤로 가기로 돌아옴', await showing(p, cid, S.gamma), (await serverCard(cid)).path)
    await p.locator(`${item(cid)} [data-nav=fwd]`).click()
    check('9: 앞으로 = 다시 북마크 폴더', await showing(p, cid, S.alpha), (await serverCard(cid)).path)
    const len = async () => (await serverCard(cid)).state.back?.length ?? 0
    const b0 = await len()
    await openMenu(p, cid)
    await row(p, S.alpha).click()
    await sleep(700)
    check('X: 지금 폴더의 줄을 누르면 닫기만(뒤로 기록 안 늘어남)', (await menuGone(p)) && (await len()) === b0, { b0, b: await len() })
  })

  await step('10 이름 바꾸기·줄 단추', async () => {
    const p = await open()
    await goCard(cid, S.gamma)
    await go(p, hash, [cid])
    const state = async () => {
      const c = await serverCard(cid)
      return J([c.path, c.state.back?.length ?? 0])
    }
    const s0 = await state()
    const rename = async () => {
      await openMenu(p, cid)
      await row(p, S.beta).locator('[data-mark-act="rename"]').click()
      await dialog(p).locator('input').waitFor()
      await sleep(400)
    }
    const nameOnServer = async () => (await listM(A)).find((m) => m.path === S.beta)?.name
    await rename()
    const input = dialog(p).locator('input')
    check('10: 연필 = 이름 창(메뉴 닫힘, 이동 안 함)', (await dialog(p).count()) === 1 && (await menu(p).count()) === 0 && (await state()) === s0, { menu: await menu(p).count(), state: await state(), s0 })
    const focusSel = await input.evaluate((e) => ({ focused: document.activeElement === e, value: e.value, sel: e.value.slice(e.selectionStart, e.selectionEnd) }))
    check('X: 이름 입력칸에 포커스 + 폴더 이름이 통째로 선택됨', focusSel.focused && focusSel.value === 'beta' && focusSel.sel === 'beta', focusSel)
    await shot(p, 'dialog-pc')
    const cam0 = await camOf(p)
    await p.keyboard.type('Ab 12 cd ?/', { delay: 20 })
    check('X: 창에서 친 글자가 그대로(탁자 단축키가 안 가져감)', (await input.inputValue()) === 'Ab 12 cd ?/' && J(await camOf(p)) === J(cam0) && (await dialog(p).count()) === 1, { value: await input.inputValue(), cam0, cam: await camOf(p) })
    await input.fill('베타 서버')
    await input.press('Enter')
    check('10: Enter -> 창 닫힘, 서버 이름 바뀜', (await waitFor(async () => (await dialog(p).count()) === 0)) && !!(await waitFor(async () => (await nameOnServer()) === '베타 서버')), await nameOnServer())
    await openMenu(p, cid)
    check('10: 바꾼 이름이 목록에 보임', await waitFor(async () => (await rowsOf(p)).find((r) => r.path === S.beta)?.name === '베타 서버'), await rowsOf(p))
    await closeMenu(p)
    await rename()
    await dialog(p).locator('input').fill('버릴 이름')
    await dialog(p).locator('[data-act=cancel]').click()
    await sleep(500)
    check('X: 취소 = 이름 그대로', (await dialog(p).count()) === 0 && (await nameOnServer()) === '베타 서버', await nameOnServer())
    await rename()
    await dialog(p).locator('input').fill('')
    await dialog(p).locator('[data-act=ok]').click()
    check('10: 비우고 확인 -> 서버 이름 "" ', !!(await waitFor(async () => (await nameOnServer()) === '')), await nameOnServer())
    await openMenu(p, cid)
    check('10: 비우면 목록에 폴더 이름', await waitFor(async () => (await rowsOf(p)).find((r) => r.path === S.beta)?.name === 'beta'), await rowsOf(p))
    await closeMenu(p)
    await rename()
    await dialog(p).locator('[data-act=ok]').click()
    await sleep(600)
    check('X: 폴더 이름 그대로 확인 = 서버 이름 ""(자동 유지)', (await nameOnServer()) === '', await nameOnServer())
    await openMenu(p, cid)
    await row(p, S.beta).locator('[data-mark-act="remove"]').click()
    check('10: 줄의 X = 그 북마크만 빠짐, 이동 안 함', (await waitFor(async () => (await row(p, S.beta).count()) === 0 && (await row(p, S.alpha).count()) === 1)) && (await state()) === s0 && J(paths(await listM(A))) === J([S.alpha]), { rows: await rowsOf(p), state: await state(), s0 })
    info(`줄의 X를 누른 뒤 메뉴 = ${(await menu(p).count()) ? '열린 채' : '닫힘'}`)
    check('10: 연필·X를 눌러도 경로 입력칸 안 열림', (await pathInputs(p)) === 0, await pathInputs(p))
    await closeMenu(p)
    await addM(A, S.beta)
  })

  await step('11 누름이 경로 입력으로 새지 않음', async () => {
    const p = await open()
    await goCard(cid, S.gamma)
    await go(p, hash, [cid])
    const blank = await barBlank(p, cid)
    await p.mouse.click(blank.x, blank.y)
    check('11: (대조) 경로 줄 빈 곳을 누르면 입력칸이 열림', !!(await waitFor(async () => (await pathInputs(p)) === 1, 3000)), await hitAt(p, blank))
    await p.keyboard.press('Escape')
    await waitFor(async () => (await pathInputs(p)) === 0)
    const none = async (label) => {
      await sleep(350)
      const n = await pathInputs(p)
      check(`11: ${label} -> 경로 입력칸 안 열림`, n === 0, n)
      if (n) {
        await p.locator('[data-path-input] input').press('Escape')
        await waitFor(async () => (await pathInputs(p)) === 0)
      }
    }
    // 메뉴: 안쪽 여백 · 구분선 · 지금 폴더가 아닌 곳 · 바깥 덮개
    await openMenu(p, cid)
    const paper = await rectOf(p.locator('.MuiMenu-paper'))
    await p.mouse.click(paper.x + paper.w / 2, paper.y + 3)
    await none('메뉴 위 여백 누름')
    const hr = await rectOf(p.locator('[role=menu] hr'))
    await p.mouse.click(hr.x + hr.w / 2, hr.y)
    await none('메뉴 구분선 누름')
    const addHere = await rectOf(p.locator('[data-mark-act="add-here"] .MuiListItemIcon-root'))
    check('X: 여백 누름 뒤에도 메뉴는 열린 채', (await menu(p).count()) === 1, addHere)
    await p.mouse.dblclick(paper.x + paper.w / 2, paper.y + 3)
    await none('메뉴 여백 두 번 누름')
    await p.mouse.click(paper.x + paper.w / 2, paper.y + 3, { button: 'right' })
    await none('메뉴 여백 오른쪽 누름')
    check('X: 메뉴 안 오른쪽 누름에 다른 메뉴가 안 뜸', (await menu(p).count()) === 1, await menu(p).count())
    check('11: 바깥 덮개 아래가 경로 줄 빈 곳(시험 자리 확인)', (await hitAt(p, blank)) === 'backdrop', await hitAt(p, blank))
    await p.mouse.click(blank.x, blank.y)
    check('11: 바깥 덮개(경로 줄 위) 누름 -> 메뉴 닫힘', await menuGone(p))
    await none('메뉴 바깥 덮개(경로 줄 위) 누름')
    await openMenu(p, cid)
    await p.keyboard.press('Escape')
    check('11: Esc = 메뉴 닫힘', await menuGone(p))
    await none('Esc로 메뉴 닫기')
    // 비어 있을 때의 흐린 항목
    // 창: 제목 · 내용 여백 · 도움말 · 입력칸 · 아래 줄 빈 곳 · 바깥
    const openDlg = async () => {
      await openMenu(p, cid)
      await row(p, S.beta).locator('[data-mark-act="rename"]').click()
      await dialog(p).locator('input').waitFor()
      await sleep(400)
    }
    await openDlg()
    for (const [label, sel, fx, fy] of [
      ['창 제목', '.MuiDialogTitle-root', 0.8, 0.5],
      ['창 도움말', '.MuiFormHelperText-root', 0.8, 0.5],
      ['창 입력칸', 'input', 0.5, 0.5],
      ['창 왼쪽 여백', '.MuiDialog-paper', 0.02, 0.5],
      ['창 아래 줄 빈 곳', '.MuiDialog-paper', 0.1, 0.92],
    ]) {
      const r = await rectOf(dialog(p).locator(sel))
      await p.mouse.click(r.x + r.w * fx, r.y + r.h * fy)
      await none(`${label} 누름`)
    }
    check('X: 창 안을 눌러도 창은 열린 채', (await dialog(p).count()) === 1)
    const title = await rectOf(dialog(p).locator('.MuiDialogTitle-root'))
    await p.mouse.click(title.x + 40, title.y + title.h / 2, { button: 'right' })
    await none('창 제목 오른쪽 누름')
    check('11: 창 바깥이 경로 줄 빈 곳(시험 자리 확인)', (await hitAt(p, blank)) === 'backdrop', await hitAt(p, blank))
    await p.mouse.click(blank.x, blank.y)
    check('11: 창 바깥 덮개 누름 -> 창 닫힘', !!(await waitFor(async () => (await dialog(p).count()) === 0, 4000)))
    await none('창 바깥 덮개(경로 줄 위) 누름')
    await openDlg()
    await p.keyboard.press('Escape')
    check('11: Esc = 창 닫힘', !!(await waitFor(async () => (await dialog(p).count()) === 0, 4000)))
    await none('Esc로 창 닫기')
    await openDlg()
    await dialog(p).locator('[data-act=cancel]').click()
    await none('창 취소 버튼')
    await openDlg()
    await dialog(p).locator('[data-act=ok]').click()
    await none('창 확인 버튼')
  })

  await step('X 키보드', async () => {
    const p = await open()
    await goCard(cid, S.gamma)
    await go(p, hash, [cid])
    await p.locator(`${item(cid)} [data-card-head]`).click({ position: { x: 150, y: 16 } })
    await sleep(500)
    await openMenu(p, cid)
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('ArrowDown')
    const where = await p.evaluate(() => ({ inMenu: !!document.activeElement?.closest('[role=menu]'), mark: document.activeElement?.dataset.mark ?? '' }))
    check('X: 메뉴의 화살표는 메뉴 안에서만(카드 목록 포커스 안 움직임)', where.inMenu && (await p.locator(`${item(cid)} [data-dir-cell][data-focused]`).count()) === 0, where)
    if (where.mark) {
      await p.keyboard.press('Enter')
      check('X: 메뉴에서 Enter로 북마크 폴더 이동', await showing(p, cid, where.mark), { mark: where.mark, path: (await serverCard(cid)).path })
    } else check('X: 화살표로 북마크 줄에 닿음', false, where)
    check('X: 키보드 이동 뒤 경로 입력칸 안 열림', (await pathInputs(p)) === 0)
  })
}

// =====================================================================================
async function gSync() {
  const A = T.A
  await clearM(A)
  const hash = await newBoard('f20-sync')
  const c1 = await devCard(hash, S.alpha, { x: 24, y: 60, w: 560, h: 440 })
  const c2 = await devCard(hash, S.alpha, { x: 616, y: 60, w: 560, h: 440 })

  await step('12 같은 장비 카드 두 장·다른 탭', async () => {
    const p1 = await open({ who: 'tab1' })
    const p2 = await open({ who: 'tab2' })
    let frames2 = 0
    p2.on('websocket', (ws) => ws.on('framereceived', (f) => String(f.payload).includes('DIRMARK:CHANGE') && frames2++))
    await go(p1, hash, [c1, c2])
    await go(p2, hash, [c1, c2])
    await p2.evaluate(() => (window.__noReload = 1))
    await openMenu(p1, c1)
    await p1.locator('[data-mark-act="add-here"]').click()
    check('12: 한쪽에서 추가 -> 다른 카드의 표시도 바뀜', (await waitMarked(p1, c1, '1')) && (await waitMarked(p1, c2, '1')), [await marked(p1, c1), await marked(p1, c2)])
    await openMenu(p1, c2)
    check('12: 다른 카드의 목록에도 보임', J(paths(await rowsOf(p1))) === J([S.alpha]), await rowsOf(p1))
    await closeMenu(p1)
    check('12: 다른 탭 = 새로 고침 없이 표시가 바뀜', (await waitMarked(p2, c1, '1')) && (await waitMarked(p2, c2, '1')) && (await p2.evaluate(() => window.__noReload === 1)), { m: [await marked(p2, c1), await marked(p2, c2)], frames2 })
    check('12: 다른 탭이 DIRMARK:CHANGE 신호를 받음', frames2 >= 1, frames2)
    // 다른 탭의 메뉴를 열어 둔 채 이름·삭제
    await openMenu(p2, c1)
    await openMenu(p1, c2)
    await row(p1, S.alpha).locator('[data-mark-act="rename"]').click()
    await dialog(p1).locator('input').fill('알파 작업')
    await dialog(p1).locator('input').press('Enter')
    check('12: 이름 바꾸기가 열려 있던 다른 탭 목록에 바로 반영', !!(await waitFor(async () => (await rowsOf(p2))[0]?.name === '알파 작업')), await rowsOf(p2))
    await openMenu(p1, c2)
    await row(p1, S.alpha).locator('[data-mark-act="remove"]').click()
    check('12: 삭제가 다른 카드·다른 탭에 반영', !!(await waitFor(async () => (await row(p2, S.alpha).count()) === 0)) && (await waitMarked(p1, c1, '0')) && (await waitMarked(p2, c2, '0')), { rows: await rowsOf(p2), m: [await marked(p1, c1), await marked(p2, c2)] })
    await closeMenu(p1)
    await closeMenu(p2)
    // 다른 기기(API 세션)에서 바꿈
    await addM(A, S.alpha)
    check('12: 다른 세션(API)의 추가도 두 탭에 반영', (await waitMarked(p1, c1, '1')) && (await waitMarked(p2, c1, '1')), [await marked(p1, c1), await marked(p2, c1)])
    check('12: 끝까지 새로 고침 없음', await p2.evaluate(() => window.__noReload === 1))
  })

  await step('X 소켓이 끊긴 동안의 변경', async () => {
    await clearM(A)
    const p = await open()
    let blocked = false
    const live = []
    await p.routeWebSocket(/\/api\/subscribe/, (ws) => {
      if (blocked) return void ws.close()
      ws.connectToServer()
      live.push(ws)
    })
    await go(p, hash, [c1])
    blocked = true
    for (const ws of live.splice(0)) await ws.close().catch(() => {})
    await sleep(500)
    await addM(A, S.alpha)
    await sleep(1200)
    const during = await marked(p, c1)
    blocked = false
    check('X: 끊긴 동안의 변경이 다시 연결되면 반영(resync)', during === '0' && (await waitMarked(p, c1, '1', 45_000)), { during, after: await marked(p, c1) })
  })
}

// =====================================================================================
async function gBroken() {
  const A = T.A
  await clearM(A)
  const gone = join(S.root, 'gone')
  mkdirSync(gone, { recursive: true })
  writeFileSync(marker(gone), 'x\n')
  const hash = await newBoard('f20-broken')
  const cid = await devCard(hash, S.alpha, { x: 40, y: 60, w: 640, h: 480 })
  await addM(A, S.alpha)
  await addM(A, gone)

  await step('13 지워진 폴더', async () => {
    const p = await open()
    await go(p, hash, [cid])
    rmSync(gone, { recursive: true })
    await openMenu(p, cid)
    await row(p, gone).click()
    const err = p.locator(`${item(cid)} [data-list-error]`)
    check('13: 지운 폴더의 북마크를 고르면 목록 오류', !!(await err.waitFor({ timeout: 8000 }).then(() => true, () => false)) && (await serverCard(cid)).path === gone, (await serverCard(cid)).path)
    info(`지운 폴더 오류 글 = "${(await err.innerText()).replace(/\s+/g, ' ')}"`)
    await shot(p, 'broken')
    check('13: 북마크는 남음(서버)', J(paths(await listM(A))) === J([S.alpha, gone]), paths(await listM(A)))
    await openMenu(p, cid)
    check('13: 북마크는 남음(메뉴)', (await row(p, gone).count()) === 1 && (await row(p, S.alpha).count()) === 1, await rowsOf(p))
    const addDisabled = (await p.locator('[data-mark-act="add-here"]').getAttribute('aria-disabled')) === 'true'
    check('X: 오류 상태에서 "이 폴더 북마크"는 흐림', addDisabled)
    info(`오류 상태: data-marked=${await marked(p, cid)}, 지금(깨진) 북마크 줄 선택 표시=${(await rowsOf(p)).find((r) => r.path === gone)?.selected}`)
    await row(p, S.alpha).click()
    check('13: 그 상태에서 다른 북마크로 이동됨', (await showing(p, cid, S.alpha)) && (await err.count()) === 0, { path: (await serverCard(cid)).path, err: await err.count() })
    await p.locator(`${item(cid)} [data-nav=back]`).click()
    check('X: 뒤로 = 지워진 폴더의 오류 화면', !!(await err.waitFor({ timeout: 8000 }).then(() => true, () => false)))
    await openMenu(p, cid)
    await row(p, gone).locator('[data-mark-act="remove"]').click()
    check('X: 깨진 북마크는 줄의 X로 뺄 수 있음', !!(await waitFor(async () => J(paths(await listM(A))) === J([S.alpha]))), paths(await listM(A)))
    await closeMenu(p)
  })
}

// =====================================================================================
async function gPhone() {
  const A = T.A
  const hash = await newBoard('f20-phone')
  const cid = await devCard(hash, S.alpha, { x: 0, y: 0, w: 352, h: 420 })

  for (const [bar, cam] of [['top', '4,48,1'], ['bottom', '4,268,1']]) {
    const label = bar === 'top' ? '위' : '아래'
    await step(`15 폰 360px 메뉴 줄 ${label}`, async () => {
      await clearM(A)
      await goCard(cid, S.alpha)
      const p = await open({ phone: true, init: bar === 'bottom' ? { fn: () => localStorage.setItem('nexus.user.settings.tileBarAt', '"bottom"') } : undefined })
      await go(p, hash, [cid], cam)
      check(`15(${label}): 메뉴 줄 위치`, (await p.locator(`${item(cid)} [data-bar-at="${bar}"]`).count()) === 1)
      const b = await rectOf(btn(p, cid))
      const hit = await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-nav="marks"]'), [b.x + b.w / 2, b.y + b.h / 2])
      check(`15(${label}): 버튼이 화면 안에 보이고 눌리는 자리`, b.x >= 0 && b.r <= 360 && b.y >= 0 && b.b <= 740 && hit, { b, hit })
      info(`폰 ${label}: 버튼 크기 ${b.w}x${b.h}`)
      await openMenu(p, cid, { touch: true })
      let g = await menuGeom(p)
      check(`15(${label}): 메뉴가 화면 안에 뜸`, inView(g), g.paper)
      await shot(p, `menu-phone-${bar}-empty`)
      await p.locator('[data-mark-act="add-here"]').tap()
      check(`15(${label}): 터치로 추가`, (await waitMarked(p, cid, '1')) && J(paths(await listM(A))) === J([S.alpha]), await marked(p, cid))
      await addM(A, S.long)
      await addM(A, S.deep)
      await renM(A, (await addM(A, S.beta)).body.at(-1).id, '이름이 아주 긴 북마크 마흔 글자까지 채워서 넘침을 보는 시험용 이름')
      await goCard(cid, S.gamma)
      await showing(p, cid, S.gamma)
      await openMenu(p, cid, { touch: true })
      await waitFor(async () => (await rowsOf(p)).length === 4)
      await sleep(300)
      g = await menuGeom(p)
      check(`15(${label}): 긴 이름·경로에도 메뉴가 화면 안, 가로 넘침 없음, 단추가 안에`, inView(g) && rowsFit(g), { paper: g.paper, sw: g.sw, cw: g.cw, bad: badRows(g) })
      info(`폰 ${label}: 줄 단추 크기 ${g.rows[0].btns.map((x) => `${x.w}x${x.h}`).join(', ')}`)
      await shot(p, `menu-phone-${bar}`)
      await row(p, S.alpha).tap()
      check(`15(${label}): 터치로 이동`, await showing(p, cid, S.alpha), (await serverCard(cid)).path)
      const path0 = (await serverCard(cid)).path
      await openMenu(p, cid, { touch: true })
      await row(p, S.long).locator('[data-mark-act="rename"]').tap()
      await dialog(p).locator('input').waitFor()
      await sleep(500)
      const d = await dialogGeom(p)
      check(`15(${label}): 터치 연필 = 이름 창, 이동 안 함`, (await serverCard(cid)).path === path0 && (await dialog(p).count()) === 1, (await serverCard(cid)).path)
      check(`15(${label}): 이름 창이 화면 안`, d.paper.x >= 0 && d.paper.r <= d.vw && d.paper.y >= 0 && d.paper.b <= d.vh, d)
      check(`X: 폰 ${label} 이름 창 도움말의 긴 폴더 이름이 창 밖으로 잘리지 않음`, d.helpRight + Math.max(0, d.helpOver) <= d.paper.r, d)
      check(`X: 폰 ${label} 이름 창 도움말이 글 칸을 넘치지 않음(줄바꿈)`, d.helpOver <= 0, d)
      info(`폰 ${label} 이름 창: 창 x=${d.paper.x}~${d.paper.r}, 도움말 오른쪽 ${d.helpRight}, 넘침 ${d.helpOver}px, 높이 ${d.helpH}px`)
      await shot(p, `dialog-phone-${bar}`)
      // 창 안·바깥 터치
      const t = await rectOf(dialog(p).locator('.MuiDialogTitle-root'))
      await p.touchscreen.tap(t.x + t.w * 0.8, t.y + t.h / 2)
      await sleep(350)
      check(`11(폰 ${label}): 창 안 터치 -> 입력칸 안 열림`, (await pathInputs(p)) === 0 && (await dialog(p).count()) === 1)
      await p.touchscreen.tap(8, d.paper.y > 40 ? 20 : 730)
      await sleep(500)
      check(`11(폰 ${label}): 창 바깥 터치 = 닫기만`, (await dialog(p).count()) === 0 && (await pathInputs(p)) === 0, { dlg: await dialog(p).count(), input: await pathInputs(p) })
      await openMenu(p, cid, { touch: true })
      await row(p, S.beta).locator('[data-mark-act="remove"]').tap()
      check(`15(${label}): 터치 X = 빠짐, 이동 안 함`, !!(await waitFor(async () => (await listM(A)).length === 3)) && (await serverCard(cid)).path === path0, { n: (await listM(A)).length, path: (await serverCard(cid)).path })
      await sleep(300)
      g = await menuGeom(p)
      await p.touchscreen.tap(g.paper.x + g.paper.w / 2, g.paper.y + 3)
      await sleep(350)
      check(`11(폰 ${label}): 메뉴 여백 터치 -> 입력칸 안 열림`, (await pathInputs(p)) === 0 && (await menu(p).count()) === 1)
      const out = await backdropPoint(p)
      if (out) await p.touchscreen.tap(out.x, out.y)
      await sleep(500)
      check(`11(폰 ${label}): 메뉴 바깥 덮개 터치 = 닫기만`, !!out && (await menu(p).count()) === 0 && (await pathInputs(p)) === 0, { out, menu: await menu(p).count(), input: await pathInputs(p) })
      // 대조: 덮개가 없을 때 경로 줄의 지금 폴더 글자를 터치하면 입력칸이 열림
      await p.locator(`${item(cid)} [data-crumbs] [data-cur]`).tap()
      check(`11(폰 ${label}): (대조) 메뉴가 없으면 경로 줄 터치로 입력칸이 열림`, !!(await waitFor(async () => (await pathInputs(p)) === 1, 3000)))
    })
  }

  await step('X 폰: 고르지 않은 카드·50개 스크롤', async () => {
    await clearM(A)
    const h = await newBoard('f20-phone2')
    const x1 = await devCard(h, S.alpha, { x: 0, y: 0, w: 352, h: 300 })
    const x2 = await devCard(h, S.alpha, { x: 0, y: 320, w: 352, h: 300 })
    for (let i = 1; i <= 50; i++) await addM(A, `${S.root}/many/dir-${String(i).padStart(2, '0')}`)
    const p = await open({ phone: true })
    await go(p, h, [x1, x2], '4,48,1')
    await p.touchscreen.tap(180, 48 + 200) // 첫 카드를 고름
    await sleep(800)
    await btn(p, x2).tap()
    const opened = await menu(p).waitFor({ timeout: 2500 }).then(() => true, () => false)
    info(`폰: 고르지 않은 카드의 북마크 버튼 한 번 터치 -> 메뉴 ${opened ? '바로 열림' : '안 열림(먼저 고르기만)'}`)
    if (!opened) await openMenu(p, x2, { touch: true })
    await sleep(400)
    let g = await menuGeom(p)
    check('15: 50개 목록 = 화면 안 + 안에서 스크롤', inView(g) && g.sh > g.ch && g.rows.length === 50, { paper: g.paper, sh: g.sh, ch: g.ch, n: g.rows.length })
    await shot(p, 'menu-phone-50')
    const top = () => p.locator('.MuiMenu-paper').evaluate((e) => e.scrollTop)
    const s0 = await top(), cam0 = await camOf(p), path0 = (await serverCard(x2)).path
    const touch = await touchOf(p)
    const mid = { x: g.paper.x + 90, y: g.paper.y + g.paper.h * 0.75 }
    await touch.swipe(mid, { x: mid.x, y: g.paper.y + g.paper.h * 0.25 }, { steps: 12 })
    await sleep(900)
    check('15: 터치로 밀어 목록 스크롤(탁자·카드는 안 움직임)', (await top()) > s0 && J(await camOf(p)) === J(cam0) && (await serverCard(x2)).path === path0 && (await menu(p).count()) === 1, { s0, s: await top(), cam0, cam: await camOf(p), path: (await serverCard(x2)).path, menu: await menu(p).count() })
  })
  await clearM(A)
}

// =====================================================================================
async function gLook() {
  const A = T.A
  await clearM(A)
  const hash = await newBoard('f20-look')
  const cid = await devCard(hash, S.alpha, { x: 40, y: 60, w: 640, h: 480 })
  const narrow = await devCard(hash, S.deep, { x: 720, y: 60, w: 240, h: 320 })
  const narrow2 = await devCard(hash, S.alpha, { x: 1000, y: 60, w: 240, h: 320 })

  await step('X PC 모양', async () => {
    await addM(A, S.alpha)
    await addM(A, S.beta)
    await addM(A, S.long)
    await addM(A, S.deep)
    await addM(A, '/')
    await renM(A, (await listM(A))[1].id, '이름이 아주 긴 북마크 마흔 글자까지 채워서 넘침을 보는 시험용 이름')
    const p = await open()
    await go(p, hash, [cid, narrow, narrow2])
    await openMenu(p, cid)
    const g = await menuGeom(p)
    check('X: PC 메뉴 = 화면 안, 긴 이름·경로는 말줄임, 단추가 안에', inView(g) && rowsFit(g), { paper: g.paper, sw: g.sw, cw: g.cw, bad: badRows(g) })
    await shot(p, 'menu-pc')
    check('X: 루트("/") 북마크의 이름 = "/"', (await rowsOf(p)).find((r) => r.path === '/')?.name === '/', await rowsOf(p))
    await row(p, S.long).locator('[data-mark-act="rename"]').click()
    await dialog(p).locator('input').waitFor()
    await sleep(400)
    const d = await dialogGeom(p)
    check('X: PC 이름 창 도움말의 긴 폴더 이름이 창 밖으로 잘리지 않음', d.helpRight + Math.max(0, d.helpOver) <= d.paper.r, d)
    if (d.helpOver > 0) info(`PC 이름 창 도움말: 긴 이름이 글 칸보다 ${d.helpOver}px 넘쳐 오른쪽 여백을 침범(창 안, 안 잘림)`)
    await shot(p, 'dialog-pc-long')
    const v = await dialog(p).locator('input').inputValue()
    info(`긴 폴더 이름(${S.long.split('/').pop().length}자)의 이름 창 처음 값 = ${v.length}자(상한 40자)`)
    await dialog(p).locator('input').press('End')
    await dialog(p).locator('input').press('Backspace')
    allow(/status of 400/)
    await dialog(p).locator('input').press('Enter')
    const alertBox = p.locator('[data-app-dialog] [role=dialog]')
    const seen = await alertBox.waitFor({ timeout: 4000 }).then(() => true, () => false)
    const text = seen ? (await alertBox.innerText()).replace(/\s+/g, ' ') : ''
    check('X: 40자 넘는 폴더 이름에서 채워진 값을 조금 고쳐도 저장됨', !seen, text)
    if (seen) await p.locator('[data-dialog-btn=ok]').click()
    await sleep(500)
    const saved = (await listM(A)).find((m) => m.path === S.long)?.name
    check('X: 그 저장 값 = 창에 남긴 글자 그대로', saved === v.slice(0, -1), { expected: v.slice(0, -1), saved })
    info(`긴 이름을 한 글자 지우고 저장한 서버 이름 = ${J(saved)}`)

    // 좁은 카드(240): 북마크 칸이 있을 때와 숨겼을 때의 지금 폴더 글자 자리를 비교
    const curW = async (id) => (await rectOf(p.locator(`${item(id)} [data-crumbs] [data-cur]`))).w
    for (const [id, label] of [[narrow, '깊은 경로(target)'], [narrow2, '얕은 경로(alpha)']]) {
      const nb = await rectOf(p.locator(item(id))), b = await rectOf(btn(p, id))
      const crumbW = async () => (await rectOf(p.locator(`${item(id)} [data-crumbs]`))).w
      const w1 = await curW(id), c1 = await crumbW()
      await p.screenshot({ path: `${OUT}/narrow-${id === narrow ? 'deep' : 'shallow'}.png`, clip: { x: nb.x, y: nb.y, width: nb.w, height: 120 } }).catch(() => {})
      await btn(p, id).evaluate((e) => (e.style.display = 'none'))
      const w0 = await curW(id), c0 = await crumbW()
      await btn(p, id).evaluate((e) => (e.style.display = ''))
      check(`X: 좁은 카드(240) ${label}: 북마크 버튼이 카드 안`, b.x >= nb.x && b.r <= nb.r, { card: nb, btn: b })
      check(`X: 좁은 카드(240) ${label}: 지금 폴더 이름이 북마크 칸 때문에 사라지지 않음`, !(w1 < 20 && w0 > w1), { withButton: w1, withoutButton: w0 })
      info(`좁은 카드(240px) ${label}: 지금 폴더 글자 자리 = 북마크 칸 있음 ${w1}px / 숨김 ${w0}px, 경로 조각 전체 자리 = ${c1}px / ${c0}px`)
    }
    await openMenu(p, narrow)
    const g2 = await menuGeom(p)
    check('X: 좁은 카드의 메뉴 = 화면 안', inView(g2) && rowsFit(g2), g2.paper)
    await shot(p, 'menu-pc-narrow')
    await closeMenu(p)
  })

  await step('X PC 메뉴 줄 아래', async () => {
    const p = await open({ init: { fn: () => localStorage.setItem('nexus.user.settings.tileBarAt', '"bottom"') } })
    await go(p, hash, [cid], '0,240,1') // 카드 아래 끝 = 780(창 800)
    await openMenu(p, cid)
    const g = await menuGeom(p)
    check('15: PC 메뉴 줄 아래에서도 메뉴가 화면 안', inView(g) && (await p.locator(`${item(cid)} [data-bar-at=bottom]`).count()) === 1, g.paper)
    await shot(p, 'menu-pc-bottom')
  })

  await step('X 50개 PC·51번째 안내', async () => {
    await clearM(A)
    for (let i = 1; i <= 50; i++) await addM(A, `${S.root}/many/dir-${String(i).padStart(2, '0')}`)
    const p = await open()
    await go(p, hash, [cid])
    await openMenu(p, cid)
    let g = await menuGeom(p)
    check('X: PC 50개 = 화면 안 + 안에서 스크롤', inView(g) && g.sh > g.ch && g.rows.length === 50, { paper: g.paper, sh: g.sh, ch: g.ch })
    const cam0 = await camOf(p)
    const top = () => p.locator('.MuiMenu-paper').evaluate((e) => e.scrollTop)
    await p.mouse.move(g.paper.x + 80, g.paper.y + g.paper.h / 2)
    await p.mouse.wheel(0, 600)
    await sleep(600)
    check('X: 메뉴 위 휠 = 목록 스크롤(탁자 배율 그대로)', (await top()) > 0 && J(await camOf(p)) === J(cam0), { top: await top(), cam0, cam: await camOf(p) })
    await shot(p, 'menu-pc-50')
    await p.locator('.MuiMenu-paper').evaluate((e) => (e.scrollTop = 0))
    allow(/status of 400/)
    await p.locator('[data-mark-act="add-here"]').click()
    const alertBox = p.locator('[data-app-dialog] [role=dialog]')
    const seen = await alertBox.waitFor({ timeout: 6000 }).then(() => true, () => false)
    const text = seen ? (await alertBox.innerText()).replace(/\s+/g, ' ') : ''
    check('X: 51번째를 화면에서 추가 = 안내 창, 표시는 0', seen && text.includes('50개까지') && (await marked(p, cid)) === '0', { text })
    await shot(p, 'alert-51')
    if (seen) await p.locator('[data-dialog-btn=ok]').click()
  })
  await clearM(A)
}

// =====================================================================================
async function gExtra() {
  const A = T.A, b = await acc('b')
  await clearM(A)
  await clearM(b.api)

  await step('X 탁자를 옮겨 다니는 동안의 변경', async () => {
    const h1 = await newBoard('f20-stale-1'), h2 = await newBoard('f20-stale-2')
    const cid = await devCard(h1, S.alpha, { x: 40, y: 60, w: 640, h: 480 })
    for (const h of [h1, h2]) await patchCard((await must('GET', `/boards/${h}`)).cards.find((c) => c.kind === 'root').id, { x: 720, y: 60 })
    const p = await open()
    await go(p, h1, [cid])
    check('X: (준비) 처음 표시 0', await waitMarked(p, cid, '0'))
    await p.evaluate(() => (window.__noReload = 1))
    const toBoard = async (name) => {
      await p.locator('[aria-label="탁자 고르기"]').click()
      await p.locator('[role=menu] [role=menuitem]').filter({ hasText: name }).first().click()
    }
    await toBoard('f20-stale-2')
    await p.waitForURL(`**/b/${h2}*`)
    check('X: (준비) 다른 탁자 = 장비 카드 없음', !!(await waitFor(async () => (await p.locator(item(cid)).count()) === 0)))
    await addM(A, S.alpha) // 다른 기기에서 추가
    await sleep(1000)
    await toBoard('f20-stale-1')
    await p.waitForURL(`**/b/${h1}*`)
    await p.waitForSelector(item(cid), { state: 'attached' })
    await cellsReady(p, cid)
    const ok = await waitMarked(p, cid, '1', 6000)
    check('X: 돌아오면 그 사이 다른 기기에서 추가한 북마크가 보임(새로 고침 없이)', !!ok && (await p.evaluate(() => window.__noReload === 1)), { marked: await marked(p, cid), server: paths(await listM(A)) })
    await settleCam(p)
    await openMenu(p, cid)
    const screen = paths(await rowsOf(p))
    check('X: 돌아온 뒤 메뉴 목록 = 서버 목록', J(screen) === J(paths(await listM(A))), { screen, server: paths(await listM(A)) })
    info(`탁자에 돌아온 뒤: 표시=${await marked(p, cid)}, 메뉴 줄=${J(screen)}`)
    await shot(p, 'stale-after-return')
    await closeMenu(p)
    if (process.env.STALE_WAIT) {
      await sleep(Number(process.env.STALE_WAIT) * 1000)
      await openMenu(p, cid)
      info(`${process.env.STALE_WAIT}초 더 기다린 뒤에도: 표시=${await marked(p, cid)}, 메뉴 줄=${J(paths(await rowsOf(p)))}`)
    }
  }, 90_000 + 1000 * Number(process.env.STALE_WAIT || 0))

  await step('X 같은 탭에서 계정 바꾸기', async () => {
    await clearM(A)
    const h = await newBoard('f20-switch')
    const z = await must('POST', `/boards/${h}/zones`, { name: '공유', x: 16, y: 16, w: 960, h: 640 })
    await must('PUT', `/zones/${z.id}/members`, { members: [{ userId: b.uid, level: 20 }] })
    const cid = await devCard(h, S.shared, { x: 48, y: 80, w: 640, h: 480 })
    await addM(A, S.alpha) // 주인만의 북마크
    await addM(A, S.shared)
    const p = await open({ state: null, who: 'switch' })
    await loginUI(p, 'f20chk-a') // 따로 로그인한 세션(로그아웃해도 다른 창의 세션은 남음)
    await go(p, h, [cid])
    check('X: (준비) 주인 화면 = 표시 1', await waitMarked(p, cid, '1'))
    await p.evaluate(() => (window.__noReload = 1))
    await p.locator('[aria-label="계정"]').click()
    await p.locator('[role=menu] [role=menuitem]').filter({ hasText: '로그아웃' }).click()
    await p.waitForURL('**/login*')
    await p.locator('input[name=identification]').fill('f20chk-b')
    await p.locator('input[name=password]').fill(PW)
    await p.getByRole('button', { name: '로그인', exact: true }).click()
    await p.waitForURL(`**/b/${h}*`, { timeout: 15000 })
    await p.waitForSelector(item(cid), { state: 'attached', timeout: 15000 })
    await cellsReady(p, cid)
    await sleep(2500)
    await openMenu(p, cid)
    const rows = paths(await rowsOf(p))
    check('X: 로그아웃 뒤 다른 계정으로 들어오면 앞 계정의 북마크가 안 보임', J(rows) === J(paths(await listM(b.api))) && (await p.evaluate(() => window.__noReload === 1)), { screen: rows, server_b: paths(await listM(b.api)), server_a: paths(await listM(A)), noReload: await p.evaluate(() => window.__noReload === 1) })
    info(`계정 바꾼 뒤(북마크): 화면 줄=${J(rows)}, B 서버=${J(paths(await listM(b.api)))}, A 서버 ${paths(await listM(A)).length}건`)
    await shot(p, 'account-switch')
    if (rows.includes(S.alpha)) {
      const n0 = countRows(A.uid, S.mainKey)
      await row(p, S.alpha).locator('[data-mark-act="remove"]').click()
      const alertBox = p.locator('[data-app-dialog] [role=dialog]')
      const seen = await alertBox.waitFor({ timeout: 5000 }).then(() => true, () => false)
      info(`남은 앞 계정 줄의 X -> 안내 "${seen ? (await alertBox.innerText()).replace(/\s+/g, ' ') : '(없음)'}"`)
      check('X: 남의 줄의 X를 눌러도 서버의 앞 계정 북마크는 그대로', countRows(A.uid, S.mainKey) === n0, { n0, n: countRows(A.uid, S.mainKey) })
      await p.reload()
      await p.waitForSelector(item(cid), { state: 'attached', timeout: 15000 })
      await cellsReady(p, cid)
      await openMenu(p, cid)
      check('X: (대조) 새로 고치면 자기 목록(빈 것)', (await rowsOf(p)).length === 0, await rowsOf(p))
    }
  }, 150_000)

  // (a) BM-B1과 같은 방식: 환경 변수 프리셋 화면. B의 GET /env-presets 응답을 붙잡아 둔 동안에도 A의 이름이 안 보여야 함
  await step('X 같은 탭에서 계정 바꾸기 — 환경 변수 프리셋', async () => {
    const ea = await acc('ea'), eb = await acc('eb')
    const NAME_A = 'A계정전용프리셋-zq7', NAME_B = 'B계정프리셋-kw3'
    await ea.api.must('POST', '/env-presets', { name: NAME_A })
    await eb.api.must('POST', '/env-presets', { name: NAME_B })
    const rootOf = async (u) => {
      const def = (await u.api.must('GET', '/boards')).find((x) => x.isDefault)
      const root = (await u.api.must('GET', `/boards/${def.hash}`)).cards.find((c) => c.kind === 'root')
      await u.api.must('PATCH', `/cards/${root.id}`, { x: 16, y: 16, w: 520, h: 700 })
      return root.id
    }
    const rootA = await rootOf(ea), rootB = await rootOf(eb)

    const p = await open({ state: null, who: 'env-switch' })
    let gate = null, release = () => {}, held = 0
    const shut = () => (gate = new Promise((r) => (release = () => ((gate = null), r()))))
    await p.route(
      (url) => url.pathname === '/api/env-presets',
      async (route) => {
        if (route.request().method() !== 'GET') return route.fallback()
        if (gate) {
          held++
          await gate
        }
        await route.continue().catch(() => {})
      },
    )
    // DOM에 그 이름이 한 번이라도 붙으면 기록(React가 그리기 전에 불림)
    const watchName = (name) =>
      p.evaluate((n) => {
        window.__seen = []
        window.__mo?.disconnect()
        const look = (records) => {
          if (records.some((r) => [...r.addedNodes].some((x) => (x.textContent ?? '').includes(n))) || document.documentElement.innerHTML.includes(n)) window.__seen.push(location.pathname)
        }
        window.__mo = new MutationObserver(look)
        window.__mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true })
        look([])
      }, name)
    const seenCount = () => p.evaluate(() => window.__seen.length)
    const tab = (rootId, key) => p.locator(`${item(rootId)} [data-root-tabs] [data-tab="${key}"]`).click()
    const names = () => p.locator('[data-preset-name]').allInnerTexts()
    const envText = async (rootId) => ((await p.locator(`${item(rootId)} [data-env-tab]`).count()) ? (await p.locator(`${item(rootId)} [data-env-tab]`).innerText()).replace(/\s+/g, ' ') : '(탭 없음)')

    await loginUI(p, ea.name)
    await p.goto(`${WEB_URL}/?cam=0,0,1`)
    await p.waitForSelector(item(rootA), { state: 'attached', timeout: 15000 })
    await settleCam(p)
    await p.evaluate(() => (window.__noReload = 1))
    await tab(rootA, 'env')
    check('X: (준비) A의 환경 변수 탭에 A의 프리셋이 보임', !!(await waitFor(async () => J(await names()) === J([NAME_A]))), await names())

    // 대조: 캐시가 남아 있으면 응답을 붙잡아도 이름이 바로 그려지고, 감시기가 그걸 잡는다
    await tab(rootA, 'cards')
    await waitFor(async () => (await names()).length === 0)
    await watchName(NAME_A)
    const before = await seenCount()
    shut()
    await tab(rootA, 'env')
    await waitFor(() => held >= 1)
    await sleep(500)
    const cached = await names()
    check('X: (대조) 같은 계정은 응답을 붙잡아도 캐시의 이름이 보이고 감시기가 잡음', before === 0 && held >= 1 && J(cached) === J([NAME_A]) && (await seenCount()) > 0, { before, held, cached, seen: await seenCount() })
    release()
    await sleep(500)

    await p.locator('[aria-label="계정"]').click()
    await p.locator('[role=menu] [role=menuitem]').filter({ hasText: '로그아웃' }).click()
    await p.waitForURL('**/login*')
    await p.locator('input[name=password]').waitFor()
    await waitFor(async () => (await names()).length === 0)
    await watchName(NAME_A)
    check('X: (준비) 로그인 화면에는 A의 이름이 없음', (await seenCount()) === 0, await seenCount())
    held = 0
    shut()
    await p.locator('input[name=identification]').fill(eb.name)
    await p.locator('input[name=password]').fill(PW)
    await p.getByRole('button', { name: '로그인', exact: true }).click()
    await p.waitForSelector(item(rootB), { state: 'attached', timeout: 15000 })
    await settleCam(p)
    await tab(rootB, 'env')
    const arrived = !!(await waitFor(() => held >= 1, 8000))
    const samples = []
    for (let i = 0; i < 20; i++) {
      samples.push({ names: await names(), text: await envText(rootB) })
      await sleep(100)
    }
    await shot(p, 'account-switch-env-held')
    check(
      'X: B의 응답이 오기 전 환경 변수 탭 = 불러오는 중, 프리셋 이름 없음',
      arrived && samples.every((x) => x.names.length === 0 && x.text.includes('불러오는 중') && !x.text.includes(NAME_A)),
      { arrived, held, first: samples[0], last: samples.at(-1) },
    )
    info(`B 응답을 붙잡은 2초 동안 환경 변수 탭 글 = ${J([...new Set(samples.map((x) => x.text))])}`)
    release()
    const after = !!(await waitFor(async () => J(await names()) === J([NAME_B])))
    await sleep(500)
    await shot(p, 'account-switch-env-after')
    check('X: 응답 뒤 = B의 프리셋만', after, await names())
    check('X: 로그아웃~B 화면까지 A의 프리셋 이름이 한 번도 안 그려짐(새로 고침 없이)', (await seenCount()) === 0 && (await p.evaluate(() => window.__noReload === 1)), { seen: await p.evaluate(() => window.__seen.slice(0, 5)), noReload: await p.evaluate(() => window.__noReload === 1), url: p.url().replace(WEB_URL, '') })
    info(`계정 바꾼 뒤(프리셋): A 이름 감지 ${await seenCount()}회, 화면 프리셋=${J(await names())}`)
  }, 150_000)

  // (b) 40자 넘는 폴더 이름: 이름 창을 열어 그대로 확인하면 "" (자동) 그대로
  await step('X 긴 폴더 이름 그대로 확인', async () => {
    await clearM(A)
    // 40번째 글자가 공백인 이름(공백 든 폴더 이름)
    const spaced = join(S.root, 'quarterly financial report archive copy of the original')
    mkdirSync(spaced, { recursive: true })
    const h = await newBoard('f20-longname')
    const cid = await devCard(h, S.alpha, { x: 40, y: 60, w: 640, h: 480 })
    await addM(A, S.long)
    await addM(A, spaced)
    const p = await open()
    await go(p, h, [cid])
    const rowOf = async (path) => (await listM(A)).find((m) => m.path === path)
    for (const [label, path, how] of [
      ['확인 단추', S.long, 'ok'],
      ['Enter', S.long, 'enter'],
      ['40번째 글자가 공백인 이름, 확인 단추', spaced, 'ok'],
    ]) {
      await renM(A, (await rowOf(path)).id, '')
      await openMenu(p, cid)
      await row(p, path).locator('[data-mark-act="rename"]').click()
      await dialog(p).locator('input').waitFor()
      await sleep(400)
      const value = await dialog(p).locator('input').inputValue()
      const resp = p.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/dir-marks/'), { timeout: 6000 })
      if (how === 'ok') await dialog(p).locator('[data-act=ok]').click()
      else await dialog(p).locator('input').press('Enter')
      const r = await resp
      const sent = r.request().postDataJSON()
      const server = (await rowOf(path)).name
      const base = path.split('/').pop()
      check(`X: 긴 폴더 이름 그대로 확인(${label}) -> 이름 ""(자동) 유지`, r.status() === 200 && sent?.name === '' && server === '', { folderLen: [...base].length, value, sent, server })
      info(`긴 폴더 이름(${label}, ${[...base].length}자): 처음 값 ${J(value)} -> 보낸 이름 ${J(sent?.name)}, 서버 이름 ${J(server)}`)
      await waitFor(async () => (await dialog(p).count()) === 0)
      await sleep(300)
    }
  })
  await clearM(A)
}

// =====================================================================================
const GROUPS = [
  ['api', gApi],
  ['roles', gRoles],
  ['ui', gUi],
  ['sync', gSync],
  ['broken', gBroken],
  ['phone', gPhone],
  ['look', gLook],
  ['extra', gExtra],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')}`)
  process.exit(2)
}
const hard = setTimeout(async () => {
  console.log('시간 초과(10분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 10 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} · vite pid ${env.vitePid} · DB ${DB} · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  T.A = await env.makeUser('f20chk-a')
  T.inst = await env.startWorker(T.A)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  const i = T.inst.lastIndexOf('#')
  S.mainKey = T.inst.slice(0, i)
  S.subKey = T.inst.slice(i + 1)
  S.folder = await mkNode(T.A, 'FOLDER', 'f20-장비', { dev: MAIN })
  fixtures(env)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })
  // 새 vite의 의존성 다듬기를 시험 밖에서 끝냄 + 로그인 상태 받아 두기
  const ctx = await T.browser.newContext({ viewport: PC })
  const warm = await ctx.newPage()
  await warm.goto(`${WEB_URL}/login`)
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await loginUI(warm, 'f20chk-a')
  await sleep(500)
  T.state = await ctx.storageState()
  await ctx.close()

  allow(/status of (400|401|403|404|409)/)
  for (const [key, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    allow(/status of (400|401|403|404|409)/)
    if (key === 'sync') allow(/WebSocket|net::ERR_/) // 일부러 끊은 소켓
    const t = Date.now()
    console.log(`\n=== ${key} ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(일부러 낸 실패 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 200)} ${e.url}`).join(''))
  info(`거른 콘솔 오류(일부러 낸 실패) ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  // f4-env의 supervisorLogProblems는 주소 속 id(예: /dir-marks/500)를 5xx로 셈 -> id를 가리고 같은 식으로 봄
  const logp = readFileSync(env.supervisorLog, 'utf8')
    .split('\n')
    .map((l) => l.replace(/\/\d+(?=[\]/?])/g, '/ID'))
    .filter((l) => /panic|\b5\d\d\b.*(GET|POST|PATCH|PUT|DELETE)|(GET|POST|PATCH|PUT|DELETE).*\b5\d\d\b/i.test(l))
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, `${logp.length}줄: ` + logp.slice(0, 5).join(' | ').slice(0, 600))
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
    check('작업 폴더 지워짐', !!process.env.KEEP || !existsSync(T.env.work), T.env.work)
  }
}

// ---- 요약 ----
const fails = results.filter((r) => r.status === 'FAIL')
console.log('\n항목 | 수 | 통과 | 실패')
const keys = [...new Set(results.map((r) => /^(\d+|X)[:(]/.exec(r.name)?.[1] ?? '-'))].sort((a, b) => (Number(a) || 99) - (Number(b) || 99))
for (const k of keys) {
  const r = results.filter((x) => (/^(\d+|X)[:(]/.exec(x.name)?.[1] ?? '-') === k)
  console.log(`${k} | ${r.length} | ${r.filter((x) => x.status === 'PASS').length} | ${r.filter((x) => x.status === 'FAIL').length}`)
}
console.log(`합계 ${results.length} · 통과 ${results.length - fails.length} · 실패 ${fails.length} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 600) : ''}`)
console.log('\n관찰:')
for (const n of notes) console.log('  ' + n)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
