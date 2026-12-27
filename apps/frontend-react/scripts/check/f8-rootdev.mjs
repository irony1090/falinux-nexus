// F8 시험: 모아 보기 카드 `내 장비` 탭 + 장비 상세(devinfo)·장비 등록(devnew) 카드 + 맨 위 줄 버튼 묶음·주소 변경 대상·폴더 없는 주인 전용 장비 디렉토리를
// 실제 supervisor + 시험용 worker(장비 f4-chk, 묶음에 따라 worker 더)에 붙여 headless Chrome으로 확인한다.
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f7 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f8-rootdev.mjs   환경변수: ONLY=tab,detail,register,delete,move,visitor,api,group,target,rowdir,ownerapi,phone SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1
// 스크린샷 = scripts/check/out/f8/. 기준 = vault REF-root-devices.md. 화면 값(글자·개수)은 앱 상수를 읽지 않고 여기에 직접 적었다
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SUPERVISOR_PORT, cleanEnv, psql } from './f2-env.mjs'
import { Api, DB, MAIN, PW, WEB_URL, dbExists, mkNode, png, startEnv } from './f4-env.mjs'
import { ERR, FIVE, T, allow, camOf, center, chipTo, dragTo, setGroup as setF4Group, settleCam, sleep, tapSelect, unexpectedErrors, waitFor, watch } from './f4-lib.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'out/f8')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.startsWith('fail-')) rmSync(join(OUT, f)) // 지난 실행의 실패 스크린샷만 지움

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const LIMIT = 14 // 시험 회원 a의 장비 상한
const MOVE_LABEL = '열린 장비 supervisor 주소 변경' // 내 장비 페이지·관리자 목록·모아 보기 탭 같음
const MOVE_OFF = '열린 장비 상세·장비 디렉토리 카드에 접속 중인 instance가 없습니다' // 모아 보기 탭
const LIST_OFF = '열린 장비 카드에 접속 중인 instance가 없습니다' // 내 장비 페이지·관리자 목록
const MOVE_WHAT = '열린 장비 상세·장비 디렉토리 카드의 instance 중'
const DIR_OFF = '접속 중인 instance가 없습니다'
const NODEV = '장비를 찾을 수 없습니다'
const NOTICE = '.MuiSnackbarContent-message'
const DLG = '[data-app-dialog]'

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
async function step(name, fn, limit = 90_000) {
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
  const name = `f8chk-${key}`
  const api = await T.env.makeUser(name)
  return (acc[key] = { key, name, api, uid: api.uid, state: await loginState(name) })
}
async function open(who = 'a', { phone = false } = {}) {
  const ctx = await T.browser.newContext({ ...(phone ? PHONE : { viewport: { width: 1500, height: 900 } }), locale: 'ko-KR', storageState: acc[who].state })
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
const B = () => acc.b.api
const sql = (q) => psql(q, DB)
const board = (hash, api = A()) => api.must('GET', `/boards/${hash}`)
const cards = async (hash, api = A()) => (await board(hash, api)).cards
const ofKind = async (hash, kind) => (await cards(hash)).filter((c) => c.kind === kind)
const cardById = async (hash, id) => (await cards(hash)).find((c) => c.id === id)
const openApi = (hash, body, api = A()) => api.call('POST', `/boards/${hash}/cards`, body)
const patchCard = (id, body) => A().must('PATCH', `/cards/${id}`, body)
const addDevice = async (ownerId, mainKey) => A().must('POST', '/admin/devices', { ownerId, mainKey, apiKey: '' })
const deviceTotal = async () => (await A().must('GET', '/devices?size=1')).total
const setLimit = (n) => A().must('PATCH', `/admin/users/${acc.a.uid}`, { workerLimit: n })
const pick = (c) => c && { id: c.id, kind: c.kind, parentId: c.parentId, x: c.x, y: c.y, w: c.w, h: c.h, instance: c.instance, zoneId: c.zoneId, rev: c.rev }
const sameRect = (a, b, tol = 0) => !!a && !!b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol)

// 탁자 하나 + 모아 보기 카드 자리(cam 0,0,1이면 탁자 좌표 = 화면 좌표)
async function newBoard(name, rootRect = { x: 16, y: 16, w: 420, h: 480 }) {
  const hash = (await A().must('POST', '/boards', { name })).hash
  const root = (await cards(hash)).find((c) => c.kind === 'root')
  await patchCard(root.id, rootRect)
  return { hash, rootId: root.id }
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
const kindCount = (page, kind) => page.locator(`[data-card-kind="${kind}"]`).count()
async function goBoard(page, hash, cam = '0,0,1', ids = []) {
  await Promise.all(shots)
  focus = page
  await page.goto(`${WEB_URL}/b/${hash}${cam ? `?cam=${cam}` : ''}`)
  await page.waitForSelector('[data-board-host]', { timeout: 20000 })
  await page.waitForSelector('[data-card-kind=root]', { timeout: 15000, state: 'attached' })
  for (const id of ids) await page.waitForSelector(item(id), { timeout: 15000, state: 'attached' })
  await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
  await settleCam(page)
}
const devTab = async (page, rootId) => {
  await el(page, rootId, '[data-root-tabs] [data-tab="devices"]').click()
  await el(page, rootId, 'input[aria-label="검색"]').waitFor()
  await waitFor(async () => (await textOf(el(page, rootId, '[data-range]'))) !== '0건', 5000)
}
const rows = (page, rootId) => el(page, rootId, '[data-row]')
const row = (page, rootId, main) => el(page, rootId, `[data-row="d${main}"]`)
const range = (page, rootId) => textOf(el(page, rootId, '[data-range]'))
const devCount = (page, rootId) => textOf(el(page, rootId, '[data-device-count]'))
const addBtn = (page, rootId) => el(page, rootId, '[data-act="add"]')
const moveBtn = (page, rootId) => el(page, rootId, '[data-act="move"]')
async function search(page, rootId, q) {
  await el(page, rootId, 'input[aria-label="검색"]').fill(q)
  if (q) await waitFor(async () => {
    const keys = await rows(page, rootId).evaluateAll((els) => els.map((e) => e.getAttribute('data-row')))
    return keys.every((k) => k.includes(q))
  }, 5000)
  await sleep(700) // 검색어는 입력이 멈추고 0.5초 뒤에 보냄
}
// 줄을 눌러 상세 카드를 열고 서버 카드를 돌려줌
async function openRow(page, hash, rootId, main) {
  await search(page, rootId, main)
  await row(page, rootId, main).click()
  let c
  await waitFor(async () => (c = (await ofKind(hash, 'devinfo')).find((x) => x.instance === main)), 6000)
  if (c) await page.waitForSelector(`${item(c.id)} [data-card-kind="devinfo"]`, { state: 'attached' })
  await settleCam(page)
  return c
}
// 고른 카드 = 바깥 테두리(고리)에 색이 있는 카드
const selectedKey = (page) =>
  page.evaluate(() => {
    for (const it of document.querySelectorAll('[data-board-item]')) {
      const ring = [...it.children].find((c) => c.style.borderStyle === 'solid' && c.style.pointerEvents === 'none')
      if (ring && ring.style.borderColor && ring.style.borderColor !== 'transparent') return Number(it.getAttribute('data-board-item'))
    }
    return null
  })
const onScreen = async (page, id) => {
  const b = await boxOf(el(page, id)), v = page.viewportSize()
  if (!b) return false
  return b.x + b.w > 40 && b.y + b.h > 40 && b.x < v.width - 40 && b.y < v.height - 40
}
const headPoint = async (page, id) => {
  const b = await boxOf(el(page, id, '[data-card-head]'))
  return { x: b.x + 56, y: b.y + b.h / 2 }
}
async function dragBy(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from.x + (dx * i) / 10, from.y + (dy * i) / 10)
    await sleep(15)
  }
  await sleep(100)
  await page.mouse.up()
}
// 카드 안에서 가로로 넘친 것: 조작 요소가 카드 밖으로 나갔는지 + 목록 스크롤 칸의 가로 넘침 + 맨 위 줄 겹침
const overflowOf = (page, rootId) =>
  page.locator(item(rootId)).first().evaluate((card) => {
    const c = card.getBoundingClientRect()
    const out = []
    const sel = ['[data-tab]', '[data-act="move"]', '[data-device-count]', '[data-act="add"]', 'input[aria-label="검색"]', '[data-act="filter"]', '[data-range]', '[data-act="size"]', 'nav[aria-label="페이지"] button', '[data-row]', '[data-act="dir"]']
    for (const s of sel)
      for (const e of card.querySelectorAll(s)) {
        const r = e.getBoundingClientRect()
        if (r.width && (r.left < c.left - 1 || r.right > c.right + 1)) out.push(`${s} ${Math.round(r.left - c.left)}~${Math.round(r.right - c.left)} / ${Math.round(c.width)}`)
      }
    for (const e of card.querySelectorAll('[data-board-scroll]')) {
      const isFilter = !!e.querySelector('[data-act="filter"]') && !e.querySelector('[data-row]')
      if (e.scrollWidth > e.clientWidth + 1) out.push(`${isFilter ? '필터 줄' : '스크롤 칸'} 가로 넘침 ${e.scrollWidth} > ${e.clientWidth}`)
    }
    const r = (s) => card.querySelector(s)?.getBoundingClientRect()
    const m = r('[data-act="move"]'), n = r('[data-device-count]'), a = r('[data-act="add"]')
    if (m && n && a && (m.left < n.right - 1 || a.left < m.right - 1)) out.push(`맨 위 줄 겹침 count ${Math.round(n.left)}~${Math.round(n.right)} move ${Math.round(m.left)}~${Math.round(m.right)} add ${Math.round(a.left)}`)
    const s = card.getBoundingClientRect().width / card.offsetWidth || 1
    if (a && a.height / s > 40) out.push(`장비 등록 버튼 줄 바꿈 높이 ${Math.round(a.height / s)}`)
    if (n && n.height / s > 24) out.push(`개수 글자 줄 바꿈 높이 ${Math.round(n.height / s)}`)
    return out
  })
// 장비 줄과 줄 끝 버튼이 카드 밖으로 나간 것
const rowsOutOf = (page, rootId) =>
  page.locator(item(rootId)).first().evaluate((card) => {
    const c = card.getBoundingClientRect()
    const out = []
    for (const e of card.querySelectorAll('[data-row], [data-act="dir"], [data-act="unregistered"]')) {
      const r = e.getBoundingClientRect()
      if (r.width && (r.left < c.left - 1 || r.right > c.right + 1)) out.push(`${e.dataset.act ?? e.dataset.row} ${Math.round(r.left - c.left)}~${Math.round(r.right - c.left)} / ${Math.round(c.width)}`)
    }
    return out
  })
const pageOverflow = (page) => page.evaluate(() => ({ doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, win: window.innerWidth }))

// ===== 묶음 =====

async function gTab() {
  const { hash, rootId } = await newBoard('f8-tab')
  const p = await open('a')
  await step('탭 넷', async () => {
    await goBoard(p, hash)
    const tabs = el(p, rootId, '[data-root-tabs] [data-tab]')
    const got = await tabs.evaluateAll((els) => els.map((e) => `${e.dataset.tab}:${e.textContent.trim()}`))
    check('탭 넷: 카드 목록·내 루트·내 장비·환경 변수', JSON.stringify(got) === JSON.stringify(['cards:카드 목록', 'root:내 루트', 'devices:내 장비', 'env:환경 변수']), got)
    check('처음 = 카드 목록(검색 칸 없음)', (await count(el(p, rootId, 'input[aria-label="검색"]'))) === 0)
  })
  await step('내 장비 탭 내용', async () => {
    await devTab(p, rootId)
    const total = await deviceTotal()
    const visible = async (sel) => (await count(el(p, rootId, sel))) > 0 && (await el(p, rootId, sel).first().isVisible())
    await expect('목록: 10줄 + 범위 글 "1–10 / N"', async () => ({ n: await count(rows(p, rootId)), r: await range(p, rootId) }), (v) => v.n === 10 && v.r === `1–10 / ${total}`)
    check('검색 칸 보임', await visible('input[aria-label="검색"]'))
    const filters = await el(p, rootId, '[data-act="filter"]').evaluateAll((els) => els.map((e) => e.dataset.filter))
    check('필터 넷(all·on·off·none) 보임', JSON.stringify(filters) === '["all","on","off","none"]' && (await visible('[data-act="filter"]')), filters)
    const sizes = await el(p, rootId, '[data-act="size"]').evaluateAll((els) => els.map((e) => e.dataset.size))
    check('한 페이지 줄 수 10·20·50 보임', JSON.stringify(sizes) === '["10","20","50"]' && (await visible('[data-act="size"]')), sizes)
    check('쪽 넘김 줄(이전·1·2·다음) 보임', (await visible('nav[aria-label="페이지"]')) && (await count(el(p, rootId, '[data-act="page"]'))) === 2 && (await el(p, rootId, '[data-act="prev"]').isDisabled()) && (await el(p, rootId, '[data-act="next"]').isEnabled()))
    await expect(`개수 = "${total} / ${LIMIT}"`, () => devCount(p, rootId), (v) => v === `${total} / ${LIMIT}`)
    check('장비 등록 버튼 보임·켜짐', (await visible('[data-act="add"]')) && (await addBtn(p, rootId).isEnabled()) && (await textOf(addBtn(p, rootId))) === '장비 등록', await textOf(addBtn(p, rootId)))
    check('주소 변경 버튼 보임 + aria-label', (await visible('[data-act="move"]')) && (await attr(moveBtn(p, rootId), 'aria-label')) === MOVE_LABEL, await attr(moveBtn(p, rootId), 'aria-label'))
    const mb = await boxOf(moveBtn(p, rootId)), cb = await boxOf(el(p, rootId, '[data-device-count]')), ab = await boxOf(addBtn(p, rootId))
    check('맨 위 줄 순서: 개수 - 주소 변경 - 장비 등록', cb.x < mb.x && mb.x < ab.x && Math.abs(mb.y + mb.h / 2 - (ab.y + ab.h / 2)) < 8 && Math.abs(cb.y + cb.h / 2 - (ab.y + ab.h / 2)) < 8, { cb, mb, ab })
    check('회원/장비 탭(관리자 목록) 없음', (await count(el(p, rootId, '[data-tab="users"]'))) === 0)
    check('남의 장비는 안 보임(관리자라도)', (await count(row(p, rootId, 'f8-bdev'))) === 0)
    const over = await overflowOf(p, rootId)
    check('기본 크기(420x480)에서 가로 넘침 없음', over.length === 0, over)
    await shot(p, 'tab-pc')
  })
  await step('쪽 넘김·줄 수', async () => {
    const total = await deviceTotal()
    await el(p, rootId, '[data-act="next"]').click()
    await expect(`다음 쪽 = ${total - 10}줄`, async () => ({ n: await count(rows(p, rootId)), r: await range(p, rootId) }), (v) => v.n === total - 10 && v.r === `11–${total} / ${total}`)
    await el(p, rootId, '[data-act="prev"]').click()
    await expect('이전 쪽 = 10줄', () => count(rows(p, rootId)), (v) => v === 10)
    await el(p, rootId, '[data-act="size"][data-size="20"]').click()
    await expect('줄 수 20 = 전부', () => count(rows(p, rootId)), (v) => v === total)
    await el(p, rootId, '[data-act="size"][data-size="10"]').click()
  })
  await step('검색·필터', async () => {
    await search(p, rootId, 'f4-chk')
    await expect('검색어 "f4-chk" = 1줄', async () => ({ n: await count(rows(p, rootId)), r: await range(p, rootId) }), (v) => v.n === 1 && v.r === '1–1 / 1')
    // 모아 보기 탭의 상태 글자는 줄 버튼 밖, 줄 끝 묶음의 첫 칸(③)
    check('그 줄 = f4-chk, 접속 1', (await textOf(row(p, rootId, MAIN))).includes(MAIN) && (await rowEndOf(p, rootId, MAIN)).parts[0] === '접속 1', await rowEndOf(p, rootId, MAIN))
    check('검색해도 개수 "N / 상한"은 전체 기준', (await devCount(p, rootId)) === `${await deviceTotal()} / ${LIMIT}`, await devCount(p, rootId))
    await search(p, rootId, 'zzz-none')
    await expect('없는 검색어 = 안내 글', () => textOf(el(p, rootId)), (v) => v.includes('조건에 맞는 항목이 없습니다'))
    await search(p, rootId, '')
    await expect('검색어를 지우면 다시 10줄', () => count(rows(p, rootId)), (v) => v === 10)
    await el(p, rootId, '[data-act="filter"][data-filter="on"]').click()
    await expect('필터 "접속 중" = f4-chk 하나', async () => rows(p, rootId).evaluateAll((els) => els.map((e) => e.dataset.row)), (v) => JSON.stringify(v) === JSON.stringify([`d${MAIN}`]))
    await el(p, rootId, '[data-act="filter"][data-filter="all"]').click()
    await expect('필터 "전체" = 10줄', () => count(rows(p, rootId)), (v) => v === 10)
  })
  await step('탭 오가기·휠', async () => {
    const picked = () => p.locator(`${item(rootId)}[data-board-sel]`).count()
    const host = await p.locator('[data-board-host]').boundingBox()
    await p.mouse.click(host.x + host.width - 80, host.y + host.height / 2) // 바탕 탭 = 고름 풀기
    await sleep(400)
    // WP: 카드를 누르면 골라짐 — 목록 몸통(맨 위 줄의 "N / 상한" 글자)을 눌러 봄
    await el(p, rootId, '[data-device-count]').click()
    await sleep(400)
    check('(WP) 루트 카드 목록 몸통 누름 = 카드 골라짐', (await picked()) === 1, { sel: await picked() })
    // 몸통으로 안 골라져도 목록 휠은 볼 수 있게 머리 띠로 고름
    if (!(await picked())) {
      const h = await el(p, rootId, '[data-card-head]').boundingBox()
      await p.mouse.click(h.x + h.width * 0.3, h.y + h.height / 2)
      await sleep(400)
    }
    check('(WP 준비) 루트 카드가 골라져 있음', (await picked()) === 1)
    const cam = await camOf(p)
    const list = await boxOf(rows(p, rootId).first())
    await p.mouse.move(list.x + 100, list.y + 20)
    await p.mouse.wheel(0, 200)
    await sleep(500)
    const top = await rows(p, rootId).first().evaluate((e) => e.closest('[data-board-scroll]').scrollTop)
    check('목록 위 휠 = 목록 스크롤(탁자는 안 움직임)', top > 0 && JSON.stringify(await camOf(p)) === JSON.stringify(cam), { top, before: cam, after: await camOf(p) })
    await el(p, rootId, '[data-tab="cards"]').click()
    await expect('카드 목록 탭으로 돌아감', () => textOf(el(p, rootId)), (v) => v.includes('탁자에 놓인 카드가 없습니다'))
    await el(p, rootId, '[data-tab="root"]').click()
    await expect('내 루트 탭도 그대로', () => count(el(p, rootId, '[data-root-list]')), (v) => v === 1)
  })
}

async function gDetail() {
  allow(/status of 404 .*\/api\/cards\/\d+$/) // 시험이 API로 지운 카드를 열린 화면이 한 번 더 읽음
  const { hash, rootId } = await newBoard('f8-detail')
  const p = await open('a')
  let first, second
  await step('줄 누름 -> 상세 카드', async () => {
    await goBoard(p, hash)
    await devTab(p, rootId)
    first = await openRow(p, hash, rootId, MAIN)
    const list = await ofKind(hash, 'devinfo')
    check('devinfo 카드 1장(참조 = 메인키)', list.length === 1 && list[0].instance === MAIN, list.map(pick))
    check('부모 = 모아 보기 카드', first.parentId === rootId, pick(first))
    const root = await cardById(hash, rootId)
    const apart = first.x >= root.x + root.w || first.x + first.w <= root.x || first.y >= root.y + root.h || first.y + first.h <= root.y
    check('모아 보기 카드 옆(겹치지 않음)', apart, { root: pick(root), card: pick(first) })
    check('화면: data-card-kind=devinfo 틀 1장', (await kindCount(p, 'devinfo')) === 1 && (await count(el(p, first.id, '[data-card-kind="devinfo"]'))) === 1)
    const title = await textOf(el(p, first.id, '[data-card-title]'))
    check('제목 = 메인키 + "내 장비"', title.startsWith(MAIN) && title.includes('내 장비'), title)
    await expect('몸통 = 장비 카드(상태 접속 1·API 키·인스턴스·삭제)', async () => ({
      s: await textOf(el(p, first.id, '[data-state]')), k: await count(el(p, first.id, '[data-act="key-show"]')), i: await count(el(p, first.id, '[data-instance]')), d: await count(el(p, first.id, '[data-act="delete"]')),
    }), (v) => v.s === '접속 1' && v.k === 1 && v.i >= 1 && v.d === 1)
    await expect('줄에 "열림" 표시', () => attr(row(p, rootId, MAIN), 'data-open'), (v) => v === '')
    check('이음선 있음', (await count(p.locator(`g[data-k="${rootId}-${first.id}"]`))) === 1, await p.locator('g[data-k]').evaluateAll((els) => els.map((e) => e.dataset.k)))
    await shot(p, 'detail-pc')
  })
  await step('상세 카드: 키 보기·env·라벨', async () => {
    await el(p, first.id, '[data-act="key-show"]').click()
    const server = (await A().must('GET', `/devices/${MAIN}/key`)).apiKey
    await expect('보기 -> 키 = 서버 키', () => el(p, first.id, '[data-api-key]').inputValue(), (v) => v === server)
    await expect('env 두 줄', async () => (await el(p, first.id, '[data-env]').innerText()).trim(), (v) => v === `NAME="${MAIN}"\nAPI_KEY="${server}"`)
    await el(p, first.id, '[data-act="key-show"]').click()
    const label = el(p, first.id, 'input[aria-label="라벨"]').first()
    await label.fill('f8 라벨')
    await label.press('Enter')
    await expect('라벨 저장(서버)', async () => sql(`SELECT label FROM worker_instances WHERE main_key='${MAIN}' AND label <> ''`), (v) => v === 'f8 라벨')
    await expect('목록 줄에도 라벨', () => textOf(row(p, rootId, MAIN)), (v) => v.includes('f8 라벨'))
  })
  await step('같은 줄 다시 = 새로 안 열고 그 카드로', async () => {
    await patchCard(first.id, { x: 4000, y: 64 })
    // 순서 의존: 다시 열어야 카메라가 0,0,1 — 입력칸 포커스 직후(0.25초 안)에 카드를 옮기면 보드의 '입력칸 보이기'가 따라감
    await goBoard(p, hash, '0,0,1', [first.id])
    await devTab(p, rootId)
    await search(p, rootId, MAIN)
    check('전제: 상세 카드가 화면 밖', !(await onScreen(p, first.id)), await boxOf(el(p, first.id)))
    await row(p, rootId, MAIN).click()
    await expect('카메라가 그 카드로 감(화면 안)', () => onScreen(p, first.id), (v) => v)
    await expect('그 카드가 골라짐', () => selectedKey(p), (v) => v === first.id)
    await sleep(800)
    check('카드 수 그대로(devinfo 1장)', (await ofKind(hash, 'devinfo')).length === 1 && (await kindCount(p, 'devinfo')) === 1, (await ofKind(hash, 'devinfo')).map(pick))
    await patchCard(first.id, { x: 480, y: 16 })
  })
  await step('다른 장비 = 카드 하나 더 · 빠른 두 번 누름', async () => {
    await goBoard(p, hash, '0,0,1', [first.id])
    await devTab(p, rootId)
    second = await openRow(p, hash, rootId, 'f8-d01')
    check('다른 장비 줄 = 상세 카드 2장', (await ofKind(hash, 'devinfo')).length === 2, (await ofKind(hash, 'devinfo')).map(pick))
    await goBoard(p, hash, '0,0,1', [first.id, second.id])
    await devTab(p, rootId)
    await search(p, rootId, 'f8-d02')
    await row(p, rootId, 'f8-d02').dblclick({ delay: 20 })
    await sleep(1500)
    const n = (await ofKind(hash, 'devinfo')).filter((c) => c.instance === 'f8-d02')
    info(`안 열린 장비 줄을 빠르게 두 번 누름 -> 그 장비의 상세 카드 ${n.length}장(약속에 없는 경우, 2장이면 첫 열기가 끝나기 전 두 번째 누름이 새로 엶)`)
    for (const c of n) await A().must('DELETE', `/cards/${c.id}`)
  })
  await step('닫기·끌기', async () => {
    await goBoard(p, hash, '0,0,1', [first.id, second.id])
    await patchCard(second.id, { x: 992, y: 16 })
    await waitFor(async () => Math.abs((await boxOf(el(p, second.id))).x - 992) < 2, 5000)
    const before = await cardById(hash, first.id)
    await dragBy(p, await headPoint(p, first.id), 32, 64)
    await expect('머리 띠 끌기 = 자리 저장', async () => pick(await cardById(hash, first.id)), (v) => v.x === before.x + 32 && v.y === before.y + 64)
    await devTab(p, rootId)
    await search(p, rootId, 'f8-d01')
    await expect('전제: 열림 표시', () => attr(row(p, rootId, 'f8-d01'), 'data-open'), (v) => v === '')
    await el(p, second.id, '[data-card-head] [data-act="close"]').click()
    await expect('닫기 버튼 = 카드 사라짐(서버·화면)', async () => ({ s: (await ofKind(hash, 'devinfo')).length, v: await kindCount(p, 'devinfo') }), (v) => v.s === 1 && v.v === 1)
    await expect('닫으면 줄의 열림 표시 없음', () => attr(row(p, rootId, 'f8-d01'), 'data-open'), (v) => v === null)
  })
  await step('새로고침 뒤에도 남음', async () => {
    await p.reload()
    await p.waitForSelector(`${item(first.id)} [data-card-kind="devinfo"]`, { timeout: 15000, state: 'attached' })
    await settleCam(p)
    check('새로고침 뒤 상세 카드 1장·제목', (await kindCount(p, 'devinfo')) === 1 && (await textOf(el(p, first.id, '[data-card-title]'))).startsWith(MAIN))
    await expect('새로고침 뒤 목록 카드에 "장비 상세 1"', () => textOf(el(p, rootId)), (v) => v.includes('장비 상세 1') && v.includes(MAIN))
    await devTab(p, rootId)
    await search(p, rootId, MAIN)
    await expect('새로고침 뒤에도 열림 표시', () => attr(row(p, rootId, MAIN), 'data-open'), (v) => v === '')
  })
  await step('머리 띠 제목 두 번 누르기(관찰)', async () => {
    await goBoard(p, hash, '0,0,1', [first.id])
    await el(p, first.id, '[data-card-title]').dblclick()
    await sleep(600)
    const inputs = await count(el(p, first.id, '[data-card-head] input'))
    info(`장비 상세 카드 제목을 두 번 누름 -> 이름 입력칸 ${inputs}개, 카메라 ${JSON.stringify(await camOf(p))}(다른 서버 탁자 카드는 이름 입력칸이 뜸)`)
    await shot(p, 'detail-title-dblclick')
    const r = await A().call('PUT', `/cards/${first.id}/name`, { name: 'f8 이름' })
    await sleep(800)
    info(`장비 상세 카드에 API로 이름 지정(${r.status}) -> 머리 띠 글 "${await textOf(el(p, first.id, '[data-card-title]'))}"`)
    await A().call('PUT', `/cards/${first.id}/name`, { name: '' })
  })
}

async function gRegister() {
  allow(/status of 409/) // 이미 쓰는 이름
  const { hash, rootId } = await newBoard('f8-register')
  const p = await open('a')
  const other = await open('a')
  focus = p
  const total0 = await deviceTotal()
  const AT = { x: 480, y: 128, w: 496, h: 448 }
  let card
  await step('장비 등록 -> 등록 카드', async () => {
    await goBoard(p, hash)
    await goBoard(other, hash)
    focus = p
    await devTab(p, rootId)
    await addBtn(p, rootId).click()
    await expect('devnew 카드 1장(서버·화면)', async () => ({ s: (await ofKind(hash, 'devnew')).length, v: await kindCount(p, 'devnew') }), (v) => v.s === 1 && v.v === 1)
    card = (await ofKind(hash, 'devnew'))[0]
    check('부모 = 모아 보기 카드 · 참조 없음', card.parentId === rootId && card.instance === null, pick(card))
    check('제목 = 장비 등록', (await textOf(el(p, card.id, '[data-card-title]'))).startsWith('장비 등록'), await textOf(el(p, card.id, '[data-card-title]')))
    await expect('안내 "내 장비 N / 상한"', () => textOf(el(p, card.id)), (v) => v.includes(`내 장비 ${total0} / ${LIMIT}`))
    card = await patchCard(card.id, AT)
    await waitFor(async () => Math.abs((await boxOf(el(p, card.id))).x - AT.x) < 2, 5000)
    await addBtn(p, rootId).click()
    await sleep(800)
    check('등록 카드가 있을 때 다시 눌러도 1장', (await ofKind(hash, 'devnew')).length === 1, (await ofKind(hash, 'devnew')).map(pick))
    await expect('그 카드가 골라짐', () => selectedKey(p), (v) => v === card.id)
  })
  await step('남이 쓰는 이름 = 오류, 카드 그대로', async () => {
    await el(p, card.id, '#nf-name').fill('f8-bdev')
    await el(p, card.id, '[data-act="create"]').click()
    await expect('카드 안 오류 글', () => textOf(el(p, card.id, '[data-error]')), (v) => v.includes('이미 사용 중'))
    check('카드는 여전히 devnew', (await cardById(hash, card.id)).kind === 'devnew')
  })
  await step('등록 -> 같은 카드가 상세 카드로', async () => {
    await el(p, rootId, '[data-tab="cards"]').click() // 모아 보기 탭이 내 장비가 아니어도 바뀌어야 함
    const before = await cardById(hash, card.id)
    const screenBefore = await boxOf(el(p, card.id))
    await shot(p, 'register-before')
    await el(p, card.id, '#nf-name').fill('f8-new')
    await el(p, card.id, '[data-act="create"]').click()
    await expect('서버: 같은 id가 devinfo(f8-new)', async () => pick(await cardById(hash, card.id)), (v) => v?.kind === 'devinfo' && v.instance === 'f8-new')
    const after = await cardById(hash, card.id)
    check('자리·크기·부모 그대로', sameRect(before, after) && sameRect(after, AT) && after.parentId === before.parentId && after.zoneId === before.zoneId, { before: pick(before), after: pick(after) })
    await expect('화면: 같은 카드 틀이 devinfo, devnew 없음', async () => ({ i: await count(el(p, card.id, '[data-card-kind="devinfo"]')), n: await kindCount(p, 'devnew'), all: await kindCount(p, 'devinfo') }), (v) => v.i === 1 && v.n === 0 && v.all === 1)
    check('화면 자리·크기 그대로', sameRect(screenBefore, await boxOf(el(p, card.id)), 1.5), { before: screenBefore, after: await boxOf(el(p, card.id)) })
    const server = (await A().must('GET', '/devices/f8-new/key')).apiKey
    await expect('새 키가 펼쳐져 보임(= 서버 키)', async () => ((await count(el(p, card.id, '[data-api-key]'))) ? el(p, card.id, '[data-api-key]').inputValue() : null), (v) => v === server)
    await expect('env 두 줄', async () => ((await count(el(p, card.id, '[data-env]'))) ? (await el(p, card.id, '[data-env]').innerText()).trim() : ''), (v) => v === `NAME="f8-new"\nAPI_KEY="${server}"`)
    check('제목 = 새 메인키', (await textOf(el(p, card.id, '[data-card-title]'))).startsWith('f8-new'))
    await shot(p, 'register-after')
    await devTab(p, rootId)
    await expect(`개수 N+1 = "${total0 + 1} / ${LIMIT}"`, () => devCount(p, rootId), (v) => v === `${total0 + 1} / ${LIMIT}`)
    await search(p, rootId, 'f8-new')
    await expect('목록에 새 줄 + 열림 표시', async () => ({ n: await count(row(p, rootId, 'f8-new')), o: await attr(row(p, rootId, 'f8-new'), 'data-open') }), (v) => v.n === 1 && v.o === '')
    await expect('같은 탁자를 보는 다른 창도 상세 카드로', async () => ({ i: await count(el(other, card.id, '[data-card-kind="devinfo"]')), n: await kindCount(other, 'devnew') }), (v) => v.i === 1 && v.n === 0)
    check('다른 창에는 키가 펼쳐지지 않음', (await count(el(other, card.id, '[data-env]'))) === 0)
    check('실패 알림 없음', (await count(p.locator(DLG))) === 0 && (await count(p.locator(NOTICE))) === 0, { dlg: await textOf(p.locator(DLG)), n: await textOf(p.locator(NOTICE)) })
  })
  await step('새로고침 · 상한', async () => {
    await p.reload()
    await p.waitForSelector(`${item(card.id)} [data-card-kind="devinfo"]`, { timeout: 15000, state: 'attached' })
    await settleCam(p)
    await expect('새로고침 뒤 상세 카드, 키는 가려짐', async () => ({ k: await count(el(p, card.id, '[data-act="key-show"]')), e: await count(el(p, card.id, '[data-env]')) }), (v) => v.k === 1 && v.e === 0)
    await setLimit(total0 + 1)
    await p.reload()
    await p.waitForSelector(item(rootId), { timeout: 15000, state: 'attached' })
    await settleCam(p)
    await devTab(p, rootId)
    await expect('상한에 닿으면 장비 등록 꺼짐', async () => ({ off: await addBtn(p, rootId).isDisabled(), c: await devCount(p, rootId) }), (v) => v.off && v.c === `${total0 + 1} / ${total0 + 1}`)
    await setLimit(LIMIT)
  })
  await A().call('DELETE', '/admin/devices/f8-new')
}

async function gDelete() {
  allow(/status of (404|409)/) // 지워진 장비 조회 404 · 접속 중 장비 삭제 거절 409
  const { hash, rootId } = await newBoard('f8-delete')
  const p = await open('a')
  const closes = [] // 브라우저가 보낸 카드 닫기와 응답
  p.on('response', (r) => r.request().method() === 'DELETE' && /\/api\/cards\/\d+/.test(r.url()) && closes.push(`${r.url().split('/api')[1]} ${r.status()}`))
  await step('상세 카드에서 삭제(취소 -> 확인)', async () => {
    await addDevice(acc.a.uid, 'f8-del1')
    await goBoard(p, hash)
    await devTab(p, rootId)
    const c = await openRow(p, hash, rootId, 'f8-del1')
    const n = await deviceTotal()
    await el(p, c.id, '[data-act="delete"]').click()
    await p.locator(DLG).waitFor()
    await expect('삭제 = 확인 창', () => textOf(p.locator(DLG)), (v) => v.includes('f8-del1 삭제'))
    await p.locator(`${DLG} [data-dialog-btn="cancel"]`).click()
    await sleep(600)
    check('취소 = 카드·장비 그대로', !!(await cardById(hash, c.id)) && (await A().call('GET', '/devices/f8-del1')).status === 200)
    await el(p, c.id, '[data-act="delete"]').click()
    await p.locator(`${DLG} [data-dialog-btn="ok"]`).click()
    await expect('확인 = 카드 닫힘(서버·화면)', async () => ({ s: !!(await cardById(hash, c.id)), v: await count(el(p, c.id)) }), (v) => !v.s && v.v === 0)
    await expect('목록에서 사라짐', async () => ({ n: await count(row(p, rootId, 'f8-del1')), t: await textOf(el(p, rootId)) }), (v) => v.n === 0 && v.t.includes('조건에 맞는 항목이 없습니다'))
    await expect('개수 N-1', () => devCount(p, rootId), (v) => v === `${n - 1} / ${LIMIT}`)
  })
  await step('삭제 뒤 실패 알림·닫기 중복 없음(5번 반복)', async () => {
    const bad = []
    for (let i = 1; i <= 5; i++) {
      const name = `f8-rep${i}`
      await addDevice(acc.a.uid, name)
      const made = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: name, parentId: rootId, at: { x: 480, y: 16 } })
      await goBoard(p, hash, '0,0,1', [made.id])
      await el(p, made.id, '[data-act="delete"]').waitFor()
      const from = closes.length
      await el(p, made.id, '[data-act="delete"]').click()
      await p.locator(`${DLG} [data-dialog-btn="ok"]`).click()
      await waitFor(async () => (await count(el(p, made.id))) === 0, 6000)
      await sleep(900)
      const notice = await textOf(p.locator(NOTICE))
      const sent = closes.slice(from)
      if (notice || sent.length !== 1) bad.push({ i, notice, sent })
      if (notice && bad.length === 1) await shot(p, 'delete-notice')
    }
    check('상세 카드에서 삭제하면 카드 닫기 요청은 한 번, 실패 알림 없음', bad.length === 0, bad)
  }, 120_000)
  await step('보고 있는 중에 다른 곳에서 삭제', async () => {
    await addDevice(acc.a.uid, 'f8-del2')
    const made = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: 'f8-del2', parentId: rootId, at: { x: 480, y: 16 } })
    await goBoard(p, hash, '0,0,1', [made.id])
    await el(p, made.id, '[data-act="delete"]').waitFor()
    await A().must('DELETE', '/devices/f8-del2')
    await expect('API 삭제 -> 열린 상세 카드 닫힘', async () => ({ s: !!(await cardById(hash, made.id)), v: await count(el(p, made.id)) }), (v) => !v.s && v.v === 0, 10000)
    await sleep(800)
    check('한 창: 실패 알림 없음', (await count(p.locator(NOTICE))) === 0, await textOf(p.locator(NOTICE)))
  })
  await step('두 창에서 보는 중에 다른 곳에서 삭제(5번)', async () => {
    const q = await open('a')
    q.on('response', (r) => r.request().method() === 'DELETE' && /\/api\/cards\/\d+/.test(r.url()) && closes.push(`${r.url().split('/api')[1]} ${r.status()}`))
    const bad = []
    const start = closes.length
    for (let i = 1; i <= 5; i++) {
      const name = `f8-two${i}`
      await addDevice(acc.a.uid, name)
      const made = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: name, parentId: rootId, at: { x: 480, y: 16 } })
      for (const page of [p, q]) {
        await goBoard(page, hash, '0,0,1', [made.id])
        await el(page, made.id, '[data-act="delete"]').waitFor()
      }
      const from = closes.length
      await A().must('DELETE', `/devices/${name}`)
      await waitFor(async () => (await count(el(p, made.id))) === 0 && (await count(el(q, made.id))) === 0, 10000)
      await sleep(900)
      const noticed = [await textOf(p.locator(NOTICE)), await textOf(q.locator(NOTICE))]
      if (noticed.some(Boolean)) bad.push({ i, noticed, sent: closes.slice(from) })
    }
    check('두 창에서 보는 중 삭제: 어느 창에도 실패 알림 없음', bad.length === 0, bad)
    const sent = closes.slice(start)
    info(`두 창 5번: 알림 난 회 ${bad.length} · 닫기 요청 ${sent.length}건(404 응답 ${sent.filter((s) => s.endsWith(' 404')).length}건)`)
    await q.close()
    focus = p
  }, 150_000)
  await step('지워진 장비의 상세 카드가 있는 탁자를 열면 닫힘', async () => {
    await addDevice(acc.a.uid, 'f8-del3')
    await p.goto(`${WEB_URL}/devices`)
    await p.waitForSelector('[data-board-host]')
    const made = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: 'f8-del3', parentId: rootId, at: { x: 480, y: 16 } })
    await A().must('DELETE', '/devices/f8-del3')
    check('전제: 서버에 카드가 남아 있음', !!(await cardById(hash, made.id)))
    const from = closes.length
    await goBoard(p, hash)
    await expect('탁자를 열면 카드 닫힘(서버·화면)', async () => ({ s: !!(await cardById(hash, made.id)), v: await count(el(p, made.id)) }), (v) => !v.s && v.v === 0, 10000)
    await sleep(800)
    check('닫기 요청 한 번·실패 알림 없음', closes.length - from === 1 && (await count(p.locator(NOTICE))) === 0, { sent: closes.slice(from), n: await textOf(p.locator(NOTICE)) })
  })
  await step('접속 중인 장비는 삭제 거절', async () => {
    const made = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: MAIN, parentId: rootId, at: { x: 480, y: 16 } })
    await goBoard(p, hash, '0,0,1', [made.id])
    await el(p, made.id, '[data-act="delete"]').click()
    await p.locator(`${DLG} [data-dialog-btn="ok"]`).click()
    await expect('카드 안 오류 글 + 카드 그대로', async () => ({ e: await textOf(el(p, made.id, '[data-error]')), s: !!(await cardById(hash, made.id)) }), (v) => v.e.includes('접속') && v.s)
  })
}

async function gMove() {
  allow(/status of (404|409)/) // 끊긴 instance의 장비 디렉토리 카드
  const { hash, rootId } = await newBoard('f8-move')
  const folder = await mkNode(A(), 'FOLDER', 'f8-devfolder', { dev: MAIN })
  sql(`INSERT INTO worker_instances (main_key, sub_key, os, label) VALUES ('${MAIN}', 'f8off', 'linux', '') ON CONFLICT DO NOTHING`)
  const p = await open('a')
  const moves = []
  p.on('request', (r) => r.method() === 'POST' && /\/devices\/move/.test(r.url()) && moves.push(r.url()))
  const offTitle = () => attr(moveBtn(p, rootId), 'title') // title은 버튼 자신에 붙음
  const dlg = p.locator('[data-dialog="device-move"]')
  const openDir = (instance, x, y) => A().must('POST', `/boards/${hash}/cards`, { kind: 'device', nodeId: folder, instance, path: '', parentId: rootId, at: { x, y } })
  const closeApi = (c) => A().must('DELETE', `/cards/${c.id}`)
  let on, off
  await step('열린 카드 없음 = 꺼짐 · 장비 상세 카드만 열려도 켜짐', async () => {
    await goBoard(p, hash)
    await devTab(p, rootId)
    await sleep(800)
    check('버튼 꺼짐 + 안내 title', (await moveBtn(p, rootId).isDisabled()) && (await offTitle()) === MOVE_OFF, await offTitle())
    const info1 = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: MAIN, parentId: rootId, at: { x: 480, y: 480 } })
    await p.waitForSelector(item(info1.id), { state: 'attached' })
    await sleep(1200)
    check('접속 중인 장비의 상세 카드만 열려 있어도 켜짐', await moveBtn(p, rootId).isEnabled())
    await closeApi(info1)
    await expect('상세 카드를 닫으면 꺼짐', () => moveBtn(p, rootId).isDisabled(), (v) => v)
  })
  await step('끊긴 instance의 디렉토리 카드 = 꺼짐', async () => {
    off = await openDir(`${MAIN}#f8off`, 480, 480)
    await p.waitForSelector(item(off.id), { state: 'attached' })
    await sleep(1500)
    check('접속 중이 아니면 꺼짐', await moveBtn(p, rootId).isDisabled())
    await closeApi(off)
    await waitFor(async () => (await count(el(p, off.id))) === 0, 5000)
  })
  await step('접속 중 instance의 디렉토리 카드 = 켜짐 · 창 대상', async () => {
    on = await openDir(T.env.instKey, 480, 16)
    await p.waitForSelector(item(on.id), { state: 'attached' })
    await expect('버튼 켜짐', () => moveBtn(p, rootId).isEnabled(), (v) => v)
    check('켜진 버튼 title = 이름표', (await offTitle()) === MOVE_LABEL, await offTitle())
    await moveBtn(p, rootId).click()
    await dlg.waitFor()
    const targets = () => dlg.locator('[data-target]').evaluateAll((els) => els.map((e) => ({ key: e.dataset.target, checked: e.querySelector('input[type=checkbox]').checked, disabled: e.querySelector('input[type=checkbox]').disabled })))
    await expect('창 대상 = 그 instance 하나만, 체크됨(같은 장비의 다른 instance 없음)', targets, (v) => v.length === 1 && v[0].key === T.env.instKey && v[0].checked && !v[0].disabled)
    await expect(`창 문구 = "${MOVE_WHAT} ..."`, () => textOf(dlg), (v) => v.includes(MOVE_WHAT))
    await sleep(500) // 창이 다 뜬 뒤에 찍음
    await shot(p, 'move-dialog')
    await dlg.locator('[data-dialog-btn="cancel"]').click()
    await expect('창 닫힘', () => count(dlg), (v) => v === 0)
    off = await openDir(`${MAIN}#f8off`, 480, 480)
    await p.waitForSelector(item(off.id), { state: 'attached' })
    await sleep(1200)
    await moveBtn(p, rootId).click()
    await dlg.waitFor()
    await expect('둘 다 열면: 대상 2, 접속 중 것만 체크', targets, (v) => v.length === 2 && v.filter((t) => t.checked).map((t) => t.key).join() === T.env.instKey && v.find((t) => t.key === `${MAIN}#f8off`)?.disabled)
    await p.keyboard.press('Escape')
    await expect('Esc로 창 닫힘', () => count(dlg), (v) => v === 0)
    check('주소 변경 요청은 안 보냄', moves.length === 0, moves)
    await closeApi(off)
    await closeApi(on)
    await expect('디렉토리 카드를 닫으면 다시 꺼짐', () => moveBtn(p, rootId).isDisabled(), (v) => v)
  })
  await step('내 장비 페이지 버튼 이름 그대로', async () => {
    await p.goto(`${WEB_URL}/devices`)
    await p.waitForSelector('[data-act="move"]', { timeout: 15000 })
    check('/devices: aria-label = "열린 장비 supervisor 주소 변경"', (await attr(p.locator('[data-act="move"]'), 'aria-label')) === '열린 장비 supervisor 주소 변경', await attr(p.locator('[data-act="move"]'), 'aria-label'))
    check('/devices: 열린 장비 카드 없으면 꺼짐', await p.locator('[data-act="move"]').isDisabled())
  })
  sql(`DELETE FROM worker_instances WHERE main_key='${MAIN}' AND sub_key='f8off'`)
  await A().call('DELETE', `/nodes/${folder}`)
}

async function gVisitor() {
  allow(/status of (403|404)/)
  const { hash } = await newBoard('f8-visitor', { x: -3000, y: -3000, w: 420, h: 480 })
  const folder = await mkNode(A(), 'FOLDER', 'f8-shared')
  const zone = await A().must('POST', `/boards/${hash}/zones`, { name: 'f8 구역', x: 224, y: 80, w: 1200, h: 760 })
  await A().must('PUT', `/zones/${zone.id}/members`, { members: [{ userId: acc.b.uid, level: 30 }] })
  let fc = await A().must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: folder, at: { x: 240, y: 112 } })
  fc = await patchCard(fc.id, { x: 240, y: 112, w: 272, h: 208 })
  const v = await open('b')
  let di, dn
  const seen = () => v.locator('[data-board-item]').evaluateAll((els) => [...new Set(els.map((e) => Number(e.dataset.boardItem)))])
  await step('주인이 구역 안에 두 카드를 둠', async () => {
    focus = v
    await v.goto(`${WEB_URL}/b/${hash}?cam=0,0,1`) // 방문자 화면에는 모아 보기 카드가 없어 goBoard를 안 씀
    await v.waitForSelector(item(fc.id), { timeout: 20000, state: 'attached' })
    await waitFor(() => v.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 5000)
    di = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devinfo', instance: MAIN, at: { x: 528, y: 112 } })
    dn = await A().must('POST', `/boards/${hash}/cards`, { kind: 'devnew', at: { x: 928, y: 112 } })
    di = await patchCard(di.id, { x: 528, y: 112, w: 368, h: 288 })
    dn = await patchCard(dn.id, { x: 928, y: 112, w: 368, h: 288 })
    check('전제: 두 카드의 zoneId = 공유 구역', di.zoneId === zone.id && dn.zoneId === zone.id, [pick(di), pick(dn)])
  })
  await step('방문자에게 안 보임', async () => {
    await sleep(1500)
    check('방문자 화면(실시간): 폴더 카드만', JSON.stringify(await seen()) === JSON.stringify([fc.id]) && (await kindCount(v, 'devinfo')) === 0 && (await kindCount(v, 'devnew')) === 0, await seen())
    await v.reload()
    await v.waitForSelector(item(fc.id), { timeout: 15000, state: 'attached' })
    await sleep(1200)
    check('방문자 화면(새로고침): 폴더 카드만', JSON.stringify(await seen()) === JSON.stringify([fc.id]), await seen())
    const got = await cards(hash, B())
    check('GET /boards/:hash(방문자)에 두 카드 없음', got.length === 1 && got[0].id === fc.id, got.map((c) => `${c.id}:${c.kind}`))
    const r = [(await B().call('GET', `/cards/${di.id}`)).status, (await B().call('GET', `/cards/${dn.id}`)).status]
    check('GET /cards/:id(방문자) = 404', r.join() === '404,404', r)
    await shot(v, 'visitor')
  })
  await step('방문자의 열기 403 · 교체 404', async () => {
    const openAs = async (body) => (await openApi(hash, body, B())).status
    const o = {
      devinfo: await openAs({ kind: 'devinfo', instance: MAIN, parentId: fc.id }),
      devnew: await openAs({ kind: 'devnew', parentId: fc.id }),
      devinfoOwnDevice: await openAs({ kind: 'devinfo', instance: 'f8-bdev', parentId: fc.id }),
      devinfoNoParent: await openAs({ kind: 'devinfo', instance: MAIN }),
      devnewHiddenParent: await openAs({ kind: 'devnew', parentId: dn.id }),
    }
    check('방문자 열기 = 전부 403', Object.values(o).every((s) => s === 403), o)
    const rep = async (id, mainKey) => (await B().call('POST', `/cards/${id}/registered`, { mainKey })).status
    const rr = { devnew: await rep(dn.id, MAIN), devnewOwn: await rep(dn.id, 'f8-bdev'), devinfo: await rep(di.id, MAIN), folder: await rep(fc.id, MAIN), badKey: await rep(dn.id, 'a#b') }
    check('방문자 교체 = 전부 404', Object.values(rr).every((s) => s === 404), rr)
    const w = {
      patch: (await B().call('PATCH', `/cards/${di.id}`, { x: 240 })).status,
      del: (await B().call('DELETE', `/cards/${di.id}`)).status,
      name: (await B().call('PUT', `/cards/${dn.id}/name`, { name: 'x' })).status,
    }
    check('방문자 자리·닫기·이름 = 404', Object.values(w).every((s) => s === 404), w)
    check('카드 그대로(수·종류)', (await ofKind(hash, 'devinfo')).length === 1 && (await ofKind(hash, 'devnew')).length === 1, (await cards(hash)).map(pick))
  })
  await step('주인 화면 · 교체 뒤에도 방문자에게 안 보임', async () => {
    const p = await open('a')
    await goBoard(p, hash, '0,0,1', [fc.id, di.id, dn.id])
    await sleep(1000)
    check('주인 화면에는 두 카드가 보임', (await kindCount(p, 'devinfo')) === 1 && (await kindCount(p, 'devnew')) === 1)
    for (const [label, c] of [['상세', di], ['등록', dn]]) {
      const note = el(p, c.id, '[data-zone-note="unshared"]')
      await expect(`구역 위 장비 ${label} 카드 안에 "보이지 않는 카드" 띠 1개`, async () => ({ n: await count(note), t: await textOf(note) }), (v) => v.n === 1 && v.t === '구역 사람에게 보이지 않는 카드입니다.')
    }
    await shot(p, 'visitor-owner')
    focus = v
    await addDevice(acc.a.uid, 'f8-vis')
    await A().must('POST', `/cards/${dn.id}/registered`, { mainKey: 'f8-vis' })
    await sleep(1500)
    check('devnew -> devinfo 교체 신호 뒤에도 방문자 = 폴더 카드만', JSON.stringify(await seen()) === JSON.stringify([fc.id]), await seen())
    check('GET /boards(방문자)도 그대로', (await cards(hash, B())).length === 1)
    await A().call('DELETE', '/admin/devices/f8-vis')
  })
  await A().call('DELETE', `/boards/${hash}`)
  await A().call('DELETE', `/nodes/${folder}`)
}

async function gApi() {
  const { hash, rootId } = await newBoard('f8-api')
  const bHash = (await B().must('POST', '/boards', { name: 'f8-api-b' })).hash
  const folder = await mkNode(A(), 'FOLDER', 'f8-apifolder')
  const st = async (body, api = A(), h = hash) => (await openApi(h, body, api)).status
  const eq = (name, got, want) => check(`${name} = ${want}`, got === want, `받음 ${got}`)
  await step('열기 devinfo 오류', async () => {
    const n0 = (await cards(hash)).length
    eq('남의 장비(관리자 주인)', await st({ kind: 'devinfo', instance: 'f8-bdev' }), 404)
    eq('남의 장비(일반 회원 주인)', await st({ kind: 'devinfo', instance: MAIN }, B(), bHash), 404)
    eq('없는 장비', await st({ kind: 'devinfo', instance: 'f8-nope' }), 404)
    eq('instance 없음', await st({ kind: 'devinfo' }), 400)
    eq('instance 빈 값', await st({ kind: 'devinfo', instance: '' }), 400)
    eq('instance에 # (인스턴스 키)', await st({ kind: 'devinfo', instance: T.env.instKey }), 400)
    eq('instance "#"만', await st({ kind: 'devinfo', instance: '#' }), 400)
    eq('devinfo에 nodeId', await st({ kind: 'devinfo', instance: MAIN, nodeId: folder }), 400)
    eq('devinfo에 path', await st({ kind: 'devinfo', instance: MAIN, path: '' }), 400)
    eq('devnew에 instance', await st({ kind: 'devnew', instance: MAIN }), 400)
    eq('남의 탁자에 devnew', await st({ kind: 'devnew' }, B()), 404)
    check('실패한 열기는 카드를 안 만듦', (await cards(hash)).length === n0 && (await cards(bHash, B())).length === 1)
  })
  await step('교체 오류', async () => {
    const dn = (await openApi(hash, { kind: 'devnew', parentId: rootId })).body
    const di = (await openApi(hash, { kind: 'devinfo', instance: MAIN, parentId: rootId })).body
    const fc = (await openApi(hash, { kind: 'folder', nodeId: folder })).body
    const rep = async (id, body, api = A()) => (await api.call('POST', `/cards/${id}/registered`, body)).status
    eq('devinfo 카드를 교체', await rep(di.id, { mainKey: MAIN }), 400)
    eq('폴더 카드를 교체', await rep(fc.id, { mainKey: MAIN }), 400)
    eq('모아 보기 카드를 교체', await rep(rootId, { mainKey: MAIN }), 400)
    eq('주인 아님', await rep(dn.id, { mainKey: 'f8-bdev' }, B()), 404)
    eq('없는 카드', await rep(999999, { mainKey: MAIN }), 404)
    eq('남의 장비', await rep(dn.id, { mainKey: 'f8-bdev' }), 404)
    eq('없는 장비', await rep(dn.id, { mainKey: 'f8-nope' }), 404)
    eq('mainKey 없음', await rep(dn.id, {}), 400)
    eq('mainKey 빈 값', await rep(dn.id, { mainKey: '' }), 400)
    eq('mainKey에 #', await rep(dn.id, { mainKey: `${MAIN}#x` }), 400)
    eq('로그인 안 함', await rep(dn.id, { mainKey: MAIN }, new Api(T.env, 'anon')), 401)
    const still = await cardById(hash, dn.id)
    check('실패한 교체 뒤 카드 그대로(devnew)', still.kind === 'devnew' && still.instance === null && still.rev === dn.rev, pick(still))
    const ok = await A().call('POST', `/cards/${dn.id}/registered`, { mainKey: MAIN })
    check('성공 = 200 · 같은 id·자리·크기·부모, rev 증가', ok.status === 200 && ok.body.id === dn.id && ok.body.kind === 'devinfo' && ok.body.instance === MAIN && sameRect(ok.body, dn) && ok.body.parentId === dn.parentId && ok.body.rev > dn.rev, { status: ok.status, before: pick(dn), after: pick(ok.body) })
    eq('이미 바뀐 카드를 다시 교체', await rep(dn.id, { mainKey: MAIN }), 400)
    const dn2 = (await openApi(hash, { kind: 'devnew', parentId: rootId })).body
    const both = await Promise.all([rep(dn2.id, { mainKey: MAIN }), rep(dn2.id, { mainKey: MAIN })])
    check('동시에 두 번 교체 = 200 하나 + 400 하나', both.sort().join() === '200,400', both)
  })
  await step('크기·다른 카드 열기', async () => {
    const di = (await openApi(hash, { kind: 'devinfo', instance: MAIN })).body
    check('기본 크기 480x432', di.w === 480 && di.h === 432, pick(di))
    const small = await patchCard(di.id, { w: 10, h: 10 })
    check('최소 크기 368x288', small.w === 368 && small.h === 288, pick(small))
    eq('상세 카드를 부모로 다른 카드 열기', await st({ kind: 'devnew', parentId: di.id }), 400)
    eq('상세 카드 안 이동', (await A().call('POST', `/cards/${di.id}/go`, { path: 'x' })).status, 400)
  })
  await A().call('DELETE', `/boards/${hash}`)
  await B().call('DELETE', `/boards/${bHash}`)
  await A().call('DELETE', `/nodes/${folder}`)
}

async function gPhone() {
  const { hash, rootId } = await newBoard('f8-phone', { x: 0, y: 0, w: 420, h: 480 })
  const p = await open('a', { phone: true })
  const tapTab = async () => {
    await el(p, rootId, '[data-tab="devices"]').tap()
    await el(p, rootId, 'input[aria-label="검색"]').waitFor()
    await waitFor(async () => (await count(rows(p, rootId))) > 0, 5000)
    await sleep(500)
  }
  await step('폰 390px: 기본 크기 카드(전체 맞춤)', async () => {
    await goBoard(p, hash, null)
    await tapTab()
    const over = await overflowOf(p, rootId)
    check('기본 카드(420x480): 카드 안 가로 넘침 없음', over.length === 0, over)
    const doc = await pageOverflow(p)
    check('페이지 가로 넘침 없음', doc.doc <= 390 && doc.body <= 390, doc)
    await shot(p, 'phone-tab-fit')
  })
  await step('폰 390px: 화면 폭 카드(배율 1)', async () => {
    await patchCard(rootId, { x: 16, y: 16, w: 368, h: 640 })
    await goBoard(p, hash, '0,0,1')
    await tapTab()
    const over = await overflowOf(p, rootId)
    check('368px 카드: 카드 안 가로 넘침 없음', over.length === 0, over)
    const ends = await el(p, rootId, '[data-act="dir"]').count()
    check('368px 카드: 줄마다 디렉토리 버튼', ends > 0 && ends === (await rows(p, rootId).count()), { dir: ends, rows: await rows(p, rootId).count() })
    const b = await boxOf(el(p, rootId))
    check('카드가 화면 안(0~390)', b.x >= 0 && b.x + b.w <= 390, b)
    const doc = await pageOverflow(p)
    check('페이지 가로 넘침 없음', doc.doc <= 390 && doc.body <= 390, doc)
    await shot(p, 'phone-tab')
  })
  await step('폰: 줄 탭 -> 상세 카드 · 장비 등록 탭', async () => {
    await search(p, rootId, MAIN)
    await row(p, rootId, MAIN).tap()
    let c
    await waitFor(async () => (c = (await ofKind(hash, 'devinfo'))[0]), 6000)
    check('탭 -> 상세 카드', !!c, '없음')
    await p.waitForSelector(item(c.id), { state: 'attached' })
    await settleCam(p)
    await expect('카메라가 상세 카드로(화면 안)', () => onScreen(p, c.id), (v) => v)
    await sleep(500)
    await shot(p, 'phone-detail')
    await goBoard(p, hash, '0,0,1', [c.id])
    await tapTab()
    await addBtn(p, rootId).tap()
    let n
    await waitFor(async () => (n = (await ofKind(hash, 'devnew'))[0]), 6000)
    check('탭 -> 등록 카드', !!n, '없음')
    await settleCam(p)
    await sleep(500)
    await shot(p, 'phone-register')
  })
  await step('폰: 줄의 디렉토리 버튼 탭', async () => {
    await patchCard(rootId, { x: 16, y: 16, w: 368, h: 640 })
    await goBoard(p, hash, '0,0,1')
    await tapTab()
    await search(p, rootId, MAIN)
    const n0 = (await ofKind(hash, 'devinfo')).length
    await el(p, rootId, `[data-row="d${MAIN}"] + * [data-act="dir"]`).tap()
    let c
    await waitFor(async () => (c = (await ofKind(hash, 'device'))[0]), 6000)
    check('탭 -> 폴더 없는 장비 디렉토리 카드(nodeId null)', !!c && c.nodeId === null && c.instance === T.env.instKey, c ? pick(c) : '없음')
    await settleCam(p)
    await expect('카메라가 그 카드로(화면 안)', () => onScreen(p, c.id), (v) => v)
    await expect('카드 안 목록이 보임', () => el(p, c.id, '[data-dir-cell]').count(), (v) => v > 0)
    check('상세 카드는 안 열림', (await ofKind(hash, 'devinfo')).length === n0)
    await sleep(500)
    await shot(p, 'phone-rowdir')
    allow(new RegExp(`status of 404 .*/api/cards/${c.id}$`)) // 시험이 API로 지운 카드를 열린 화면이 한 번 더 읽음
    await A().must('DELETE', `/cards/${c.id}`)
  })
  await step('좁은 카드(최소 240px)', async () => {
    await patchCard(rootId, { x: 16, y: 16, w: 240, h: 640 })
    await goBoard(p, hash, '0,0,1')
    await tapTab()
    const over = await overflowOf(p, rootId)
    info(`모아 보기 카드 최소 폭 240px의 내 장비 탭 넘침: ${over.length ? JSON.stringify(over) : '없음'}`)
    const top = await topRowOf(p, rootId)
    check('240px 카드: 맨 위 줄(개수·주소 변경·장비 등록) 겹침 없음·카드 안', top.bad.length === 0, top)
    await search(p, rootId, MAIN)
    const end = await rowEndOf(p, rootId, MAIN)
    // 12-15 MD2: 좁으면 묶음이 줄 버튼 아래로 내려감(겹치지 않는 다른 모양)
    check('240px 카드: 줄 끝 묶음이 카드 안·줄 버튼과 안 겹침(옆 또는 아래)', end.inside && (end.apart || end.wrapped) && end.rowW > 40, end)
    await shot(p, 'phone-tab-min240')
  })
}

// ===== 맨 위 줄 묶음·줄 끝 묶음 재기 (px = CSS px: 화면 px를 카드 배율로 나눔) =====
const bundleOf = (move) =>
  move.first().evaluate((m) => {
    const grp = m.parentElement, row = grp.parentElement, board = row.closest('[data-board-item]')
    const s = board.getBoundingClientRect().width / board.offsetWidth || 1
    const r = (e) => e.getBoundingClientRect()
    const px = (v) => Math.round((v / s) * 10) / 10
    const add = grp.querySelector('[data-act="add"]')
    const search = board.querySelector('input[aria-label="검색"]')
    return {
      kids: [...grp.children].map((c) => c.dataset.act ?? c.tagName),
      text: [...grp.children].map((c) => c.textContent.trim()),
      icons: [...grp.children].map((c) => c.querySelectorAll('svg').length),
      sameParent: !!add && add.parentElement === grp,
      gap: add ? px(r(add).left - r(m).right) : null,
      cardWall: px(r(board).right - r(grp).right),
      lastWall: px(r(grp).right - r(grp.lastElementChild).right),
      square: `${getComputedStyle(grp).borderTopRightRadius} ${getComputedStyle(grp).borderBottomRightRadius}`,
      sameLine: [...grp.children].every((c) => Math.abs(r(c).top - r(m).top) < 1 && Math.abs(r(c).height - r(m).height) < 1),
      aboveSearch: !!search && r(row).bottom <= r(search).top + 1,
      left: [...row.children].filter((c) => c !== grp && c.textContent.trim()).map((c) => (c.dataset.deviceCount !== undefined ? 'count' : c.getAttribute('role') || c.textContent.trim().slice(0, 30))),
      buttons: [...row.querySelectorAll('button')].map((b) => b.dataset.act ?? b.dataset.tab ?? b.textContent.trim()),
      inHead: !!m.closest('[data-card-head]'),
      moves: board.querySelectorAll('[data-act="move"]').length,
      headMoves: board.querySelectorAll('[data-card-head] [data-act="move"]').length,
    }
  })
// 꺼진 버튼에도 title이 뜨려면 버튼이 마우스를 받아야 함(가운데 점의 맨 위 요소가 자기 자신)
const hitOf = (loc) =>
  loc.first().evaluate((b) => {
    const r = b.getBoundingClientRect()
    const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return { pointer: getComputedStyle(b).pointerEvents, self: !!e && b.contains(e), disabled: b.disabled, title: b.getAttribute('title') }
  })
// 모아 보기 탭 맨 위 줄: 개수 -> 주소 변경 -> 등록이 겹치지 않고 카드 안
const topRowOf = (page, rootId) =>
  page.locator(item(rootId)).first().evaluate((card) => {
    const c = card.getBoundingClientRect()
    const r = (s) => card.querySelector(s)?.getBoundingClientRect()
    const n = r('[data-device-count]'), m = r('[data-act="move"]'), a = r('[data-act="add"]')
    const bad = []
    if (!n || !m || !a) return { bad: ['요소 없음'] }
    if (n.right > m.left + 0.5) bad.push('개수-주소 변경 겹침')
    if (m.right > a.left + 0.5) bad.push('주소 변경-등록 겹침')
    for (const [k, b] of Object.entries({ count: n, move: m, add: a }))
      if (b.left < c.left - 1 || b.right > c.right + 1) bad.push(`${k} 카드 밖`)
    const s = c.width / card.offsetWidth || 1
    const label = card.querySelector('[data-device-count]')
    return {
      bad,
      count: [Math.round((n.left - c.left) / s), Math.round(n.width / s)], move: [Math.round((m.left - c.left) / s), Math.round(m.width / s)], add: [Math.round((a.left - c.left) / s), Math.round(a.width / s)],
      countCut: label.scrollWidth > label.clientWidth + 1,
    }
  })
// 장비 줄 끝 묶음 `[상태][디렉토리][미등록]` — 줄 버튼의 형제
const rowEndOf = (page, rootId, main) =>
  el(page, rootId, `[data-row="d${main}"]`).first().evaluate((row) => {
    const wrap = row.parentElement, grp = row.nextElementSibling
    const board = row.closest('[data-board-item]'), scroller = row.closest('[data-board-scroll]')
    const s = board.getBoundingClientRect().width / board.offsetWidth || 1
    const dir = grp?.querySelector('[data-act="dir"]')
    const r = (e) => e.getBoundingClientRect()
    const px = (v) => Math.round((v / s) * 10) / 10
    const rightWall = r(scroller).left + scroller.clientWidth * s
    return {
      sibling: !!dir && grp.parentElement === wrap && !row.contains(dir) && wrap.children.length === 2 && wrap.lastElementChild === grp,
      nested: wrap.querySelectorAll('button button').length + (dir?.parentElement.closest('button') ? 1 : 0),
      parts: grp ? [...grp.children].map((c) => c.dataset.act ?? c.textContent.trim()) : [],
      rowText: row.textContent.trim(),
      wall: grp ? px(rightWall - r(grp).right) : null,
      square: grp ? `${getComputedStyle(grp).borderTopRightRadius} ${getComputedStyle(grp).borderBottomRightRadius}` : '',
      inside: !!grp && r(grp).right <= r(board).right + 1 && r(grp).left >= r(board).left - 1 && !!dir && r(dir).right <= rightWall + 1,
      apart: !!grp && r(row).right <= r(grp).left + 0.5,
      wrapped: !!grp && r(grp).top >= r(row).bottom - 0.5,
      rowW: px(r(row).width),
    }
  })
const dirBtn = (page, rootId, main) => el(page, rootId, `[data-row="d${main}"] + * [data-act="dir"]`)
const unregBtn = (page, rootId, main) => el(page, rootId, `[data-row="d${main}"] + * [data-act="unregistered"]`)

// 장비에 worker를 하나 더 붙임(sqlite가 다르면 서브키가 새로 생김). env.stop()이 같이 정리한다
async function extraWorker(ownerApi, mainKey, name) {
  const dir = join(T.env.work, name)
  mkdirSync(dir, { recursive: true })
  const key = (await ownerApi.must('GET', `/devices/${mainKey}/key`)).apiKey
  const envFile = join(dir, 'env')
  writeFileSync(envFile, `WS_SCHEME="ws"\nWS_HOST="127.0.0.1:${SUPERVISOR_PORT}"\nSQLITE="${dir}/worker.db"\nNAME="${mainKey}"\nAPI_KEY="${key}"\n`)
  chmodSync(envFile, 0o600)
  const online = async () => (await ownerApi.must('GET', `/devices/${mainKey}`)).instances.filter((i) => i.online).map((i) => i.instanceKey)
  const before = new Set(await online())
  const log = openSync(join(dir, 'wrk.log'), 'a')
  const proc = spawn(T.env.workerBin, ['-env', envFile], { cwd: dir, env: { ...cleanEnv(), TMPDIR: join(T.env.work, 't'), HOME: join(T.env.work, 'home'), SHELL: '/bin/bash' }, stdio: ['ignore', log, log] })
  T.env.procs.push(proc)
  let instKey
  await waitFor(async () => (instKey = (await online()).find((k) => !before.has(k))), 20000)
  if (!instKey) throw new Error(`${name} worker가 접속 안 함`)
  await sleep(700) // SYNC 처리 여유
  const stop = async () => {
    proc.kill('SIGTERM')
    await waitFor(() => proc.exitCode !== null || proc.signalCode, 6000)
    await waitFor(async () => !(await online()).includes(instKey), 8000)
    sql(`DELETE FROM worker_instances WHERE main_key='${mainKey}' AND sub_key='${instKey.split('#')[1]}'`)
  }
  return { instKey, stop }
}
const fakeOffline = (main, sub) => sql(`INSERT INTO worker_instances (main_key, sub_key, os, label) VALUES ('${main}', '${sub}', 'linux', '') ON CONFLICT DO NOTHING`)
const dropFake = (main, sub) => sql(`DELETE FROM worker_instances WHERE main_key='${main}' AND sub_key='${sub}'`)

// 폴더 없는 카드가 볼 파일(worker와 같은 기계라 경로 그대로)
function fixtures(name) {
  const dir = join(T.env.fx, name)
  for (const d of ['sub', 'to', 'up']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'hello.txt'), 'hello f8\n')
  writeFileSync(join(dir, 'sub', 'inner.txt'), 'inner\n')
  writeFileSync(join(dir, 'pic.png'), png(240, 160))
  writeFileSync(join(dir, 'x.mp4'), Buffer.alloc(64))
  writeFileSync(join(dir, 'run.sh'), '#!/bin/sh\necho F8-RUN\nsleep 2\n')
  chmodSync(join(dir, 'run.sh'), 0o755)
  return dir
}
async function dropTermsOf(hash) {
  for (const c of await ofKind(hash, 'terminal')) {
    if (c.processUid) await A().call('POST', `/processes/kill/${c.processUid}`, { force: true })
    await A().call('DELETE', `/cards/${c.id}?all=1`)
  }
}

// ===== 묶음: 버튼 묶음·자리·글자(①) =====
async function gGroup() {
  const { hash, rootId } = await newBoard('f8-group')
  const p = await open('a')
  const ADMIN = '[data-board-item="list"]'
  const goAdmin = async (path) => {
    await Promise.all(shots)
    focus = p
    await p.goto(`${WEB_URL}${path}?cam=0,0,1`)
    await p.waitForSelector('[data-board-host]', { timeout: 20000 })
    await p.waitForSelector(`${ADMIN} [data-act="move"]`, { timeout: 15000, state: 'attached' })
    await waitFor(async () => (await p.locator(`${ADMIN} [data-row]`).count()) > 0, 8000)
    await settleCam(p)
  }
  const bundle = (where, b, kids, texts) => {
    check(`${where}: 오른쪽 묶음 칸 = [${texts.join('][')}] (같은 부모)`, JSON.stringify(b.kids) === JSON.stringify(kids) && JSON.stringify(b.text) === JSON.stringify(texts), b)
    check(`${where}: 칸마다 아이콘 1개`, b.icons.every((n) => n === 1), b.icons)
    if (kids.length > 1) check(`${where}: 칸 사이 1px · 같은 줄·같은 높이`, b.sameParent && Math.abs(b.gap - 1) <= 0.2 && b.sameLine, { gap: b.gap, sameLine: b.sameLine })
    check(`${where}: 묶음이 카드 오른쪽 벽에 붙음(벽 쪽 끝 곧음)`, b.cardWall >= 0 && b.cardWall <= 2 && Math.abs(b.lastWall) <= 0.2 && b.square === '0px 0px', { cardWall: b.cardWall, lastWall: b.lastWall, square: b.square })
    check(`${where}: 몸통 맨 위 줄(검색 칸 위), 틀 머리에는 없음`, b.aboveSearch && !b.inHead && b.headMoves === 0 && b.moves === 1, { aboveSearch: b.aboveSearch, inHead: b.inHead, headMoves: b.headMoves, moves: b.moves })
  }
  await step('모아 보기 탭', async () => {
    await goBoard(p, hash)
    await devTab(p, rootId)
    const b = await bundleOf(moveBtn(p, rootId))
    bundle('모아 보기 탭', b, ['move', 'add'], ['주소 변경', '장비 등록'])
    check('모아 보기 탭: 맨 위 줄 왼쪽 = 개수만', JSON.stringify(b.left) === '["count"]' && JSON.stringify(b.buttons) === '["move","add"]', { left: b.left, buttons: b.buttons })
    check('모아 보기 탭: aria-label', (await attr(moveBtn(p, rootId), 'aria-label')) === MOVE_LABEL, await attr(moveBtn(p, rootId), 'aria-label'))
    const h = await hitOf(moveBtn(p, rootId))
    check('모아 보기 탭: 꺼짐 = disabled + title(버튼 자신) + 마우스를 받음', h.disabled && h.title === MOVE_OFF && h.pointer === 'auto' && h.self, h)
    const wrapTitle = await moveBtn(p, rootId).evaluate((m) => m.parentElement.getAttribute('title'))
    check('모아 보기 탭: 감싼 요소에는 title 없음', wrapTitle === null, wrapTitle)
    await shot(p, 'group-pc')
  })
  await step('등록 버튼 꺼짐 title', async () => {
    const total = await deviceTotal()
    await setLimit(total)
    await goBoard(p, hash)
    await devTab(p, rootId)
    await expect('상한 = 장비 등록 disabled', () => addBtn(p, rootId).isDisabled(), (v) => v)
    const h = await hitOf(addBtn(p, rootId))
    check('꺼진 장비 등록: title(버튼 자신) = 이유 + 마우스를 받음', h.title === `${total}개까지 등록할 수 있습니다` && h.pointer === 'auto' && h.self, h)
    await setLimit(LIMIT)
  })
  await step('내 장비 페이지 /devices', async () => {
    await goAdmin('/devices')
    const move = p.locator(`${ADMIN} [data-act="move"]`)
    bundle('/devices', await bundleOf(move), ['move', 'add'], ['주소 변경', '장비 등록'])
    check('/devices: aria-label = 열린 장비 supervisor 주소 변경', (await attr(move, 'aria-label')) === MOVE_LABEL, await attr(move, 'aria-label'))
    const h = await hitOf(move)
    check('/devices: 꺼짐 = disabled + title(버튼 자신)', h.disabled && h.title === LIST_OFF && h.self, h)
    await shot(p, 'group-devices')
    // 장비 카드를 열면 켜짐
    await p.locator(`${ADMIN} [data-row="d${MAIN}"]`).click()
    await expect('/devices: 접속 중인 장비 카드를 열면 켜짐 · title = 이름표', async () => ({ on: await move.isEnabled(), t: await attr(move, 'title') }), (v) => v.on && v.t === MOVE_LABEL)
  })
  await step('관리자 /admin', async () => {
    await goAdmin('/admin')
    const list = p.locator(ADMIN)
    const move = list.locator('[data-act="move"]')
    await list.locator('[data-tab="users"]').click()
    await expect('회원 탭: 등록 버튼 없음', () => list.locator('[data-act="add"]').count(), (v) => v === 0)
    await sleep(400)
    const u = await bundleOf(move)
    bundle('/admin 회원 탭', u, ['move'], ['주소 변경'])
    check('/admin 회원 탭: aria-label', (await attr(move, 'aria-label')) === MOVE_LABEL, await attr(move, 'aria-label'))
    const h = await hitOf(move)
    check('/admin 회원 탭: 꺼짐 = disabled + title(버튼 자신)', h.disabled && h.title === LIST_OFF && h.self, h)
    await shot(p, 'group-admin-users')
    await list.locator('[data-tab="devices"]').click()
    await expect('장비 탭: 등록 버튼 있음', () => list.locator('[data-act="add"]').count(), (v) => v === 1)
    await sleep(400)
    bundle('/admin 장비 탭', await bundleOf(move), ['move', 'add'], ['주소 변경', '대신 등록'])
    await shot(p, 'group-admin-devices')
    await list.locator('[data-tab="users"]').click() // 탭은 계정 설정에 남음 -> 처음 값으로
    await sleep(600)
  })
}

// ===== 묶음: 모아 보기 탭의 주소 변경 대상(②) =====
async function gTarget() {
  allow(/status of 404 .*\/api\/cards\/\d+$/) // 시험이 API로 지운 카드를 열린 화면이 한 번 더 읽음
  allow(/status of 409 .*\/f8off\/dir/) // 일부러 연 끊긴 instance의 디렉토리 카드가 목록을 읽음
  const { hash, rootId } = await newBoard('f8-target')
  const folder = await mkNode(A(), 'FOLDER', 'f8-tgfolder', { dev: MAIN })
  const OTHER = 'f8-wrk' // 두 번째 접속 장비
  await addDevice(acc.a.uid, OTHER)
  const w2 = await extraWorker(A(), MAIN, 'wrk-main2')
  const w3 = await extraWorker(A(), OTHER, 'wrk-other')
  fakeOffline(MAIN, 'f8off')
  const [i1, i2, i3, off] = [T.env.instKey, w2.instKey, w3.instKey, `${MAIN}#f8off`]
  info(`장비 ${MAIN}: 접속 2(${i1}, ${i2}) + 끊김 1 · 장비 ${OTHER}: 접속 1`)
  const p = await open('a')
  const moves = []
  p.on('request', (r) => r.method() === 'POST' && /\/devices\/move/.test(r.url()) && moves.push(r.url()))
  const dlg = p.locator('[data-dialog="device-move"]')
  const openCardApi = (body, x, y) => A().must('POST', `/boards/${hash}/cards`, { parentId: rootId, at: { x, y }, ...body })
  const infoCard = (main, y = 16) => openCardApi({ kind: 'devinfo', instance: main }, 480, y)
  const dirCard = (instance, y = 480, nodeId = folder) => openCardApi({ kind: 'device', instance, path: '', ...(nodeId && { nodeId }) }, 1000, y)
  const clear = async () => {
    for (const c of await cards(hash)) if (c.kind !== 'root') await A().must('DELETE', `/cards/${c.id}`)
    await waitFor(async () => (await count(p.locator('[data-board-item]'))) <= 1, 6000)
  }
  const shown = (c) => p.waitForSelector(item(c.id), { state: 'attached' })
  const readTargets = async () => {
    await moveBtn(p, rootId).click()
    await dlg.waitFor()
    await sleep(900)
    const list = await dlg.locator('[data-target]').evaluateAll((els) => els.map((e) => ({ key: e.dataset.target, checked: e.querySelector('input[type=checkbox]').checked, disabled: e.querySelector('input[type=checkbox]').disabled })))
    const text = await textOf(dlg)
    await dlg.locator('[data-dialog-btn="cancel"]').click()
    await waitFor(async () => (await count(dlg)) === 0, 5000)
    return { list, text }
  }
  const keys = (list, f) => list.filter(f).map((t) => t.key).sort()
  const same = (a, b) => JSON.stringify(a) === JSON.stringify([...b].sort())
  const judge = async (name, on, offs) => {
    await expect(`${name}: 버튼 켜짐`, () => moveBtn(p, rootId).isEnabled(), (v) => v)
    let got
    await waitFor(async () => {
      got = await readTargets()
      return got.list.length === on.length + offs.length
    }, 8000)
    check(`${name}: 대상 = 접속 ${on.length}(체크) + 끊김 ${offs.length}(흐림), 겹침 없음`, got.list.length === on.length + offs.length && same(keys(got.list, (t) => t.checked && !t.disabled), on) && same(keys(got.list, (t) => !t.checked && t.disabled), offs), got.list)
    return got
  }
  await step('카드 없음 · 끊긴 장비 상세 카드', async () => {
    await goBoard(p, hash)
    await devTab(p, rootId)
    await sleep(800)
    check('열린 카드 없음 = 꺼짐 + title', (await moveBtn(p, rootId).isDisabled()) && (await attr(moveBtn(p, rootId), 'title')) === MOVE_OFF, await attr(moveBtn(p, rootId), 'title'))
    await shown(await infoCard('f8-d01'))
    await sleep(1500)
    check('접속 중 instance가 없는 장비의 상세 카드만 = 꺼짐', (await moveBtn(p, rootId).isDisabled()) && (await attr(moveBtn(p, rootId), 'title')) === MOVE_OFF)
    await clear()
  })
  await step('장비 상세 카드 = 그 장비의 접속 instance 전부', async () => {
    await shown(await infoCard(MAIN))
    const got = await judge('상세 카드 하나', [i1, i2], [off])
    check('창 안내 글', got.text.includes(MOVE_WHAT), got.text.slice(0, 200))
    await moveBtn(p, rootId).click()
    await dlg.waitFor()
    await sleep(600)
    await shot(p, 'target-dialog')
    await p.keyboard.press('Escape')
    await waitFor(async () => (await count(dlg)) === 0, 5000)
    await clear()
    await expect('상세 카드를 닫으면 꺼짐', () => moveBtn(p, rootId).isDisabled(), (v) => v)
  })
  await step('장비 디렉토리 카드 = 그 instance만', async () => {
    await shown(await dirCard(i1))
    await judge('디렉토리 카드 하나(instance 1)', [i1], [])
    await shown(await dirCard(i2, 920))
    await judge('디렉토리 카드 둘(instance 1·2)', [i1, i2], [])
    await clear()
  })
  await step('폴더 없는 장비 디렉토리 카드도 대상', async () => {
    const c = await dirCard(i2, 480, null)
    check('전제: nodeId null', c.nodeId === null, pick(c))
    await shown(c)
    await judge('폴더 없는 디렉토리 카드', [i2], [])
    await clear()
  })
  await step('상세 + 디렉토리 합침', async () => {
    await shown(await infoCard(MAIN))
    await shown(await dirCard(i1))
    await judge('같은 장비의 상세 + 디렉토리 = 장비 전부(중복 없음)', [i1, i2], [off])
    await clear()
    await shown(await infoCard(OTHER))
    await shown(await dirCard(i2))
    await judge('다른 장비 상세 + 디렉토리 = 두 장비 대상', [i2, i3], [])
    await clear()
    await shown(await infoCard('f8-d01'))
    await shown(await dirCard(off))
    await sleep(1500)
    check('접속 중이 없는 상세 + 끊긴 instance 디렉토리 = 꺼짐', await moveBtn(p, rootId).isDisabled())
    await clear()
  })
  check('주소 변경 요청은 안 보냄', moves.length === 0, moves)
  await closeAll() // 순서 의존: 열어 둔 화면이 지워진 탁자·끊긴 장비를 다시 읽지 않게
  await w2.stop()
  await w3.stop()
  dropFake(MAIN, 'f8off')
  await A().call('DELETE', `/admin/devices/${OTHER}`)
  await A().call('DELETE', `/boards/${hash}`)
  await A().call('DELETE', `/nodes/${folder}`)
}

// ===== 묶음: 줄의 디렉토리 버튼 -> 폴더 없는 카드 · 카드 안 동작(③) =====
async function gRowdir() {
  allow(/status of 404 .*\/api\/cards\/\d+$/) // 시험이 API로 지운 카드를 열린 화면이 한 번 더 읽음
  allow(/net::ERR_ABORTED/)
  const FX = fixtures('rowdir')
  const { hash, rootId } = await newBoard('f8-rowdir')
  const p = await open('a')
  const apiReqs = [] // 이 창이 보낸 장비 API 요청의 folderId
  p.on('request', (r) => {
    const u = new URL(r.url())
    const m = u.pathname.match(/^\/api\/(?:workers\/[^/]+\/(?:(runs)|[^/]+\/(.+))|transfers\/(copies))$/)
    if (!m) return
    const what = m[1] ?? m[2] ?? m[3]
    let body
    try {
      body = r.postDataJSON()
    } catch {}
    if (what === 'copies') apiReqs.push({ what, fid: String(body?.from?.folderId) }, { what, fid: String(body?.to?.folderId) })
    else apiReqs.push({ what, fid: r.method() === 'GET' ? String(u.searchParams.get('folderId')) : String(body?.folderId) })
  })
  const pickDlg = p.locator('[data-instance-pick]')
  const cell = (id, path) => el(p, id, `[data-entry-path="${path}"]`)
  const dirCards = () => ofKind(hash, 'device')
  const rowReady = async () => {
    await devTab(p, rootId)
    await search(p, rootId, MAIN)
  }
  let dc, child, img

  await step('줄 끝 묶음', async () => {
    await goBoard(p, hash)
    await devTab(p, rootId)
    const n = await rows(p, rootId).count()
    const nu = await el(p, rootId, '[data-act="unregistered"]').count()
    check('보이는 줄마다 디렉토리·미등록 버튼 1개씩', n === 10 && (await el(p, rootId, '[data-act="dir"]').count()) === n && nu === n, { rows: n, dir: await el(p, rootId, '[data-act="dir"]').count(), unreg: nu })
    check('카드 안에 버튼 속 버튼 없음', (await el(p, rootId, 'button button').count()) === 0)
    await shot(p, 'rowdir-list')
    await search(p, rootId, 'f8-d01')
    const e1 = await rowEndOf(p, rootId, 'f8-d01')
    check('줄 끝 묶음 = [상태][디렉토리][미등록], 줄 버튼의 형제', e1.sibling && e1.nested === 0 && JSON.stringify(e1.parts) === '["기록 없음","dir","unregistered"]', e1)
    check('420px 카드 = 묶음이 줄 옆(아래로 안 내려감)', !e1.wrapped, e1)
    check('묶음이 목록 오른쪽 벽에 붙음(벽 쪽 끝 곧음)', Math.abs(e1.wall) <= 1 && e1.square === '0px 0px' && e1.apart, e1)
    check('상태 글자는 줄 버튼 안에 없음', !e1.rowText.includes('기록 없음'), e1.rowText)
    const h = await hitOf(dirBtn(p, rootId, 'f8-d01'))
    check('접속 instance 없는 줄 = 버튼 꺼짐 + title', h.disabled && h.title === DIR_OFF && h.pointer === 'auto' && h.self, h)
    const before = (await cards(hash)).length
    await dirBtn(p, rootId, 'f8-d01').click({ force: true })
    await sleep(1000)
    check('꺼진 버튼을 눌러도 아무 카드도 안 열림(상세 포함)', (await cards(hash)).length === before && (await count(pickDlg)) === 0, (await cards(hash)).map(pick))
    fakeOffline('f8-d02', 'gone')
    await goBoard(p, hash)
    await devTab(p, rootId)
    await search(p, rootId, 'f8-d02')
    const e2 = await rowEndOf(p, rootId, 'f8-d02')
    check('끊긴 instance만 있는 줄 = [꺼짐][디렉토리 꺼짐][미등록 꺼짐]', JSON.stringify(e2.parts) === '["꺼짐","dir","unregistered"]' && (await dirBtn(p, rootId, 'f8-d02').isDisabled()) && (await attr(dirBtn(p, rootId, 'f8-d02'), 'title')) === DIR_OFF && (await unregBtn(p, rootId, 'f8-d02').isDisabled()) && (await attr(unregBtn(p, rootId, 'f8-d02'), 'title')) === DIR_OFF, e2)
    dropFake('f8-d02', 'gone')
    await search(p, rootId, MAIN)
    const e3 = await rowEndOf(p, rootId, MAIN)
    check('접속 중인 줄 = [접속 1][디렉토리 켜짐][미등록 켜짐]', JSON.stringify(e3.parts) === '["접속 1","dir","unregistered"]' && (await dirBtn(p, rootId, MAIN).isEnabled()) && (await unregBtn(p, rootId, MAIN).isEnabled()), e3)
  })

  await step('내 장비 페이지·관리자 목록에는 디렉토리 버튼 없음', async () => {
    for (const path of ['/devices', '/admin']) {
      await p.goto(`${WEB_URL}${path}?cam=0,0,1`)
      await p.waitForSelector('[data-board-item="list"] [data-act="move"]', { timeout: 15000 })
      const list = p.locator('[data-board-item="list"]')
      if (path === '/admin') await list.locator('[data-tab="devices"]').click()
      await waitFor(async () => (await list.locator(`[data-row="d${MAIN}"]`).count()) === 1, 8000)
      const row1 = list.locator(`[data-row="d${MAIN}"]`)
      const end = await row1.evaluate((r) => ({ next: !!r.nextElementSibling && r.nextElementSibling.querySelector?.('[data-act]') != null, text: r.textContent }))
      check(`${path}: [data-act="dir"]·[data-act="unregistered"] 없음 · 상태 라벨은 줄 안 그대로`, (await list.locator('[data-act="dir"], [data-act="unregistered"]').count()) === 0 && !end.next && end.text.includes('접속 1'), end)
      if (path === '/admin') {
        await list.locator('[data-tab="users"]').click()
        await sleep(600)
      }
    }
  })

  await step('1개 = 바로 폴더 없는 장비 디렉토리 카드', async () => {
    await goBoard(p, hash)
    await rowReady()
    apiReqs.length = 0
    await dirBtn(p, rootId, MAIN).click()
    await waitFor(async () => (dc = (await dirCards())[0]), 6000)
    check('device 카드 1장(nodeId null · instance · path "" · 부모 = 모아 보기)', !!dc && dc.nodeId === null && dc.instance === T.env.instKey && dc.path === '' && dc.parentId === rootId, dc ? { ...pick(dc), nodeId: dc.nodeId, path: dc.path } : '없음')
    check('고르기 창 없음', (await count(pickDlg)) === 0)
    await sleep(800)
    check('장비 상세 카드는 안 열림', (await ofKind(hash, 'devinfo')).length === 0 && (await ofKind(hash, 'device')).length === 1, (await cards(hash)).map(pick))
    await expect('그 카드가 화면에 보임', () => onScreen(p, dc.id), (v) => v)
    await expect('카드 안 목록이 보임(오류 없음·접속 점 on)', async () => ({ c: await el(p, dc.id, '[data-dir-cell]').count(), e: await el(p, dc.id, '[data-list-error]').count(), o: await el(p, dc.id, '[data-online="1"]').count() }), (v) => v.c > 0 && v.e === 0 && v.o === 1)
  })

  await step('경로 직접 입력 -> 폴더로 들어감·뒤로', async () => {
    await goBoard(p, hash, '0,0,1', [dc.id])
    await el(p, dc.id, '[data-dir-cell]').first().waitFor()
    await el(p, dc.id, '[data-card-head]').click({ position: { x: 150, y: 14 } })
    await p.keyboard.press('Control+l')
    const input = el(p, dc.id, '[data-path-input] input')
    await input.waitFor()
    await input.fill(`${T.env.fx}/rowd`)
    await expect('자동완성 후보(dir/suggest)', () => p.locator('[data-path-cand="rowdir"]').count(), (v) => v === 1)
    await input.fill(FX)
    await input.press('Enter')
    await expect('시험 폴더 목록', () => cell(dc.id, join(FX, 'hello.txt')).count(), (v) => v === 1)
    await cell(dc.id, join(FX, 'sub')).dblclick()
    await expect('폴더 두 번 누름 = 들어감', () => cell(dc.id, join(FX, 'sub/inner.txt')).count(), (v) => v === 1)
    const c = await cardById(hash, dc.id)
    check('들어간 뒤에도 nodeId null', c.nodeId === null && c.path === join(FX, 'sub'), pick(c))
    await el(p, dc.id, '[data-nav=back]').click()
    await expect('뒤로', () => cell(dc.id, join(FX, 'hello.txt')).count(), (v) => v === 1)
  })

  await step('하위 폴더를 새 카드로(끌기)', async () => {
    await patchCard(dc.id, { x: 468, y: 16, w: 480, h: 420 })
    await goBoard(p, hash, '0,0,1', [dc.id])
    await cell(dc.id, join(FX, 'sub')).waitFor()
    await sleep(400)
    await tapSelect(p, dc.id) // TF: 끌기 출발 카드를 먼저 고름
    await dragTo(p, await center(cell(dc.id, join(FX, 'sub'))), { x: 700, y: 640 })
    await waitFor(async () => (await chipTo(p)) === '→ 새 카드로 열기', 3000)
    check('칩 "→ 새 카드로 열기"', (await chipTo(p)) === '→ 새 카드로 열기', await chipTo(p))
    await p.mouse.up()
    await waitFor(async () => (child = (await dirCards()).find((c) => c.id !== dc.id)), 6000)
    check('자식 device 카드: nodeId null · 같은 instance · 하위 경로 · 부모 = 폴더 없는 카드', !!child && child.nodeId === null && child.instance === T.env.instKey && child.path === join(FX, 'sub') && child.parentId === dc.id, child ? pick(child) : '없음')
    await expect('자식 카드 목록(inner.txt)', () => cell(child.id, join(FX, 'sub/inner.txt')).count(), (v) => v === 1)
    child = await patchCard(child.id, { x: 468, y: 464, w: 360, h: 300 })
  })

  await step('이미지 파일 -> 이미지 카드', async () => {
    await goBoard(p, hash, '0,0,1', [dc.id])
    await cell(dc.id, join(FX, 'pic.png')).waitFor()
    await cell(dc.id, join(FX, 'pic.png')).dblclick()
    await waitFor(async () => (img = (await ofKind(hash, 'image'))[0]), 6000)
    check('image 카드: nodeId null · 부모 = 폴더 없는 카드', !!img && img.nodeId === null && img.parentId === dc.id && img.path === join(FX, 'pic.png'), img ? pick(img) : '없음')
    await expect('그림이 보임(240x160)', () => el(p, img.id, '[data-image-box]').evaluate((b) => ({ s: b.dataset.status, w: b.querySelector('img')?.naturalWidth, h: b.querySelector('img')?.naturalHeight })), (v) => v.s === 'ok' && v.w === 240 && v.h === 160)
    img = await patchCard(img.id, { x: 964, y: 16, w: 400, h: 320 })
    await goBoard(p, hash, '0,0,1', [dc.id, child.id, img.id])
    await rowReady()
    await el(p, img.id, '[data-image-box][data-status="ok"]').waitFor()
    await cell(dc.id, join(FX, 'hello.txt')).waitFor()
    await cell(child.id, join(FX, 'sub/inner.txt')).waitFor()
    await sleep(500)
    await shot(p, 'rowdir-pc')
  })

  await step('내려받기·올리기·미등록 창', async () => {
    await goBoard(p, hash, '0,0,1', [dc.id])
    await cell(dc.id, join(FX, 'hello.txt')).waitFor()
    await cell(dc.id, join(FX, 'hello.txt')).locator('[data-row-menu]').click()
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('[role=menu] [data-act=download]').click()])
    const got = readFileSync(await d.path(), 'utf8')
    check('내려받기 = 파일 내용', got === 'hello f8\n', got)
    const upFile = join(T.env.work, 'f8-up.txt')
    writeFileSync(upFile, 'up from f8\n')
    await el(p, dc.id, '[data-upload-input]').setInputFiles(upFile)
    await expect('올리기 -> 목록에 나타남 · 내용 일치', async () => ({ n: await cell(dc.id, join(FX, 'f8-up.txt')).count(), f: existsSync(join(FX, 'f8-up.txt')) && readFileSync(join(FX, 'f8-up.txt'), 'utf8') }), (v) => v.n === 1 && v.f === 'up from f8\n', 10000)
    await el(p, dc.id, '[data-card-head] [data-act=menu]').click()
    await p.locator('[role=menu] [data-act=unregistered]').click()
    const dlg = p.locator('[data-dialog=unregistered]')
    await dlg.locator('[role=dialog]').waitFor()
    await sleep(1000)
    check('미등록 process 창: 목록 읽기 오류 없음', (await dlg.locator('[data-unreg-error]').count()) === 0, await textOf(dlg))
    await dlg.locator('[data-act=close-dialog]').click()
    await waitFor(async () => (await count(dlg)) === 0, 5000)
    check('실패 알림 없음', (await count(p.locator(DLG))) === 0 && (await count(p.locator(NOTICE))) === 0, { dlg: await textOf(p.locator(DLG)), n: await textOf(p.locator(NOTICE)) })
  })

  await step('셸·파일 실행 -> 터미널 카드', async () => {
    await goBoard(p, hash, '0,0,1', [dc.id])
    await cell(dc.id, join(FX, 'run.sh')).waitFor()
    await el(p, dc.id, '[data-tool=shell]').click()
    let t
    await waitFor(async () => (t = (await ofKind(hash, 'terminal'))[0]), 10000)
    check('여기서 셸 -> 터미널 카드(부모 = 폴더 없는 카드)', !!t && t.parentId === dc.id, t ? pick(t) : '없음')
    const proc = t && (await A().must('GET', '/processes')).find((x) => x.uid === t.processUid)
    check('셸 cwd = 보던 폴더', proc?.cwd === FX, proc)
    await expect('터미널 카드가 화면에 뜸', () => count(el(p, t.id)), (v) => v === 1)
    await dropTermsOf(hash)
    await goBoard(p, hash, '0,0,1', [dc.id])
    await cell(dc.id, join(FX, 'run.sh')).locator('[data-act=exec]').click()
    await expect('실행 버튼 -> 터미널 카드', async () => (await ofKind(hash, 'terminal')).length, (v) => v === 1, 10000)
    await dropTermsOf(hash)
    check('실패 알림 없음', (await count(p.locator(DLG))) === 0, await textOf(p.locator(DLG)))
  })

  await step('장비 API folderId = 0', async () => {
    const kinds = [...new Set(apiReqs.map((r) => r.what))].sort()
    const bad = apiReqs.filter((r) => r.fid !== '0')
    check('모든 장비 API 요청의 folderId = 0', apiReqs.length > 0 && bad.length === 0, bad.slice(0, 8))
    check('본 요청 종류: 목록·후보·파일·내려받기·올리기·미등록·실행', ['dir', 'dir/suggest', 'file', 'downloads', 'uploads', 'unregistered', 'exec'].every((k) => kinds.includes(k)), kinds)
    info(`folderId를 본 장비 API 요청 ${apiReqs.length}건: ${kinds.join(', ')}`)
  })

  await step('새로고침 뒤 · 같은 버튼 다시', async () => {
    await goBoard(p, hash, '0,0,1', [dc.id, child.id, img.id])
    await p.reload()
    await p.waitForSelector(item(dc.id), { timeout: 15000, state: 'attached' })
    await settleCam(p)
    await expect('새로고침 뒤에도 폴더 없는 카드가 목록을 보임', async () => ({ c: await el(p, dc.id, '[data-dir-cell]').count(), e: await el(p, dc.id, '[data-list-error]').count() }), (v) => v.c > 0 && v.e === 0)
    const n0 = (await dirCards()).length
    await rowReady()
    await dirBtn(p, rootId, MAIN).click()
    // 12-15 사용자 안 1(늘 새로): 이미 있어도 누를 때마다 새 카드
    await expect(`디렉토리 카드가 이미 있을 때 같은 줄 버튼 다시 = 새 카드(${n0} -> ${n0 + 1})`, async () => (await dirCards()).length, (v) => v === n0 + 1)
    for (const c of await cards(hash)) if (c.kind !== 'root') await A().call('DELETE', `/cards/${c.id}`)
  })

  await step('instance 여럿 = 고르기 창', async () => {
    const w2 = await extraWorker(A(), MAIN, 'wrk-pick')
    fakeOffline(MAIN, 'f8off')
    try {
      await goBoard(p, hash)
      await rowReady()
      await expect('줄 = 접속 2', async () => (await rowEndOf(p, rootId, MAIN)).parts[0], (v) => v === '접속 2')
      await dirBtn(p, rootId, MAIN).click()
      await pickDlg.locator('[data-instance]').first().waitFor()
      const keys = await pickDlg.locator('[data-instance]').evaluateAll((els) => els.map((e) => e.dataset.instance).sort())
      check('고르기 창: 접속 instance 2개', JSON.stringify(keys) === JSON.stringify([T.env.instKey, w2.instKey].sort()), keys)
      const text = await textOf(pickDlg)
      check('고르기 창: 제목·끊긴 instance 흐림 표시', text.includes(`장비 디렉토리 열기: ${MAIN}`) && text.includes('#f8off · 끊김'), text)
      check('고르기 전에는 카드 없음(상세 포함)', (await cards(hash)).length === 1, (await cards(hash)).map(pick))
      await sleep(400)
      await shot(p, 'rowdir-pick')
      await pickDlg.getByRole('button', { name: '취소' }).click()
      await waitFor(async () => (await count(pickDlg.locator('[data-instance]'))) === 0, 5000)
      await sleep(800)
      check('취소 = 카드 없음', (await cards(hash)).length === 1, (await cards(hash)).map(pick))
      await dirBtn(p, rootId, MAIN).click()
      await pickDlg.locator(`[data-instance="${w2.instKey}"]`).click()
      let c
      await waitFor(async () => (c = (await dirCards())[0]), 6000)
      check('고른 instance의 폴더 없는 카드', !!c && c.instance === w2.instKey && c.nodeId === null && c.path === '' && c.parentId === rootId, c ? pick(c) : '없음')
      await expect('그 카드 목록이 보임', () => el(p, c.id, '[data-dir-cell]').count(), (v) => v > 0)
      check('상세 카드는 안 열림', (await ofKind(hash, 'devinfo')).length === 0)
      await A().call('DELETE', `/cards/${c.id}`)
      // 순서 의존: 빠지는 카드는 사라지는 연출용으로 다시 마운트돼 목록을 한 번 더 읽음 -> 그게 끝난 뒤 worker를 끔(먼저 끄면 409)
      await waitFor(async () => (await count(el(p, c.id))) === 0, 5000)
      await sleep(800)
    } finally {
      await w2.stop()
      dropFake(MAIN, 'f8off')
    }
  })

  // 12-15 사용자: 내 장비 탭에서 바로 미등록 process 창(폴더 없음 = folderId 0), instance 여럿 = 고르기 창, 가져온 터미널은 모아 보기 카드 옆
  await step('미등록 process 버튼', async () => {
    const unregDlg = p.locator('[data-dialog="unregistered"]')
    const closeUnreg = async () => {
      await p.keyboard.press('Escape')
      await waitFor(async () => (await count(unregDlg)) === 0, 5000)
    }
    await goBoard(p, hash)
    await rowReady()
    const n0 = (await cards(hash)).length
    const r0 = apiReqs.length
    await unregBtn(p, rootId, MAIN).click()
    await unregDlg.waitFor({ timeout: 8000 })
    await expect('instance 1개 = 고르기 없이 창이 열림, 그 instance 표시', () => textOf(unregDlg), (v) => v.includes(T.env.instKey) && (v.includes('미등록 process가 없습니다') || v.includes('가져오기')))
    check('창에 오류 줄 없음(주인 전용 길 통과)', !(await textOf(unregDlg)).includes('주인만'), await textOf(unregDlg))
    const reqs = apiReqs.slice(r0).filter((q) => q.what === 'unregistered')
    check('목록 요청 = folderId 0', reqs.length > 0 && reqs.every((q) => q.fid === '0'), reqs)
    check('창만 열림(카드 안 생김)', (await cards(hash)).length === n0 && (await count(pickDlg)) === 0, (await cards(hash)).map(pick))
    await shot(p, 'rowdir-unreg')
    await closeUnreg()

    const w2 = await extraWorker(A(), MAIN, 'wrk-unreg')
    fakeOffline(MAIN, 'f8off')
    try {
      await goBoard(p, hash)
      await rowReady()
      await expect('줄 = 접속 2', async () => (await rowEndOf(p, rootId, MAIN)).parts[0], (v) => v === '접속 2')
      await unregBtn(p, rootId, MAIN).click()
      await pickDlg.locator('[data-instance]').first().waitFor()
      const text = await textOf(pickDlg)
      check('instance 여럿 = 고르기 창(제목 "미등록 process: 장비", 끊긴 것 흐림)', text.includes(`미등록 process: ${MAIN}`) && text.includes('#f8off · 끊김') && (await pickDlg.locator('[data-instance]').count()) === 2, text)
      await pickDlg.getByRole('button', { name: '취소' }).click()
      await waitFor(async () => (await count(pickDlg.locator('[data-instance]'))) === 0, 5000)
      await sleep(500)
      check('취소 = 창 안 열림', (await count(unregDlg)) === 0)
      await unregBtn(p, rootId, MAIN).click()
      await pickDlg.locator(`[data-instance="${w2.instKey}"]`).click()
      await unregDlg.waitFor({ timeout: 8000 })
      await expect('고른 instance의 미등록 창', () => textOf(unregDlg), (v) => v.includes(w2.instKey) && !v.includes(T.env.instKey))
      await closeUnreg()
      check('카드 안 생김', (await cards(hash)).length === n0, (await cards(hash)).map(pick))
    } finally {
      await w2.stop()
      dropFake(MAIN, 'f8off')
    }
  })

  await step('좁은 모아 보기 카드(240px) = 줄 끝 묶음이 이름 아래로', async () => {
    await patchCard(rootId, { x: 16, y: 16, w: 240, h: 480 })
    await goBoard(p, hash)
    await rowReady()
    const e = await rowEndOf(p, rootId, MAIN)
    check('240px: 묶음이 줄 버튼 아래 + 오른쪽 벽에 붙음 + 카드 안', e.wrapped && Math.abs(e.wall) <= 1 && e.square === '0px 0px' && e.inside, e)
    // 탭 줄·필터 줄은 좁으면 가로 스크롤이 설계(overflowOf는 368px용) -> 여기선 장비 줄과 줄 끝 버튼만 봄
    const out = await rowsOutOf(p, rootId)
    check('240px: 장비 줄·디렉토리·미등록 버튼이 카드 밖으로 안 나감', out.length === 0, out)
    await shot(p, 'rowdir-narrow')
    await patchCard(rootId, { x: 16, y: 16, w: 420, h: 480 })
  })

  await step('줄 누름은 그대로 상세 카드', async () => {
    await goBoard(p, hash)
    await rowReady()
    await row(p, rootId, MAIN).click()
    await expect('줄 누름 = devinfo만', async () => ({ i: (await ofKind(hash, 'devinfo')).length, d: (await dirCards()).length }), (v) => v.i === 1 && v.d === 0)
  })
  await closeAll() // 순서 의존: 열어 둔 화면이 지워진 탁자를 다시 읽지 않게
  await A().call('DELETE', `/boards/${hash}`)
}

// ===== 묶음: 서버 권한(폴더 없는 주인 전용 길) =====
const PERM = [] // 보고용 표: [줄, 실제 응답]
async function gOwnerApi() {
  allow(/status of (400|403|404|409)/)
  const FX = fixtures('ownerapi')
  const c = acc.c ?? (await account('c'))
  const d = acc.d ?? (await account('d'))
  const wb = await extraWorker(B(), 'f8-bdev', 'wrk-bdev') // B의 장비(주인 = 관리자 아님)
  const folder = await mkNode(A(), 'FOLDER', 'f8-ownfolder', { dev: MAIN })
  const plain = await mkNode(A(), 'FOLDER', 'f8-ownplain')
  const [mainSub, bSub] = [T.env.instKey.split('#')[1], wb.instKey.split('#')[1]]

  const { hash, rootId } = await newBoard('f8-own', { x: -3000, y: -3000, w: 420, h: 480 })
  const h2 = (await A().must('POST', '/boards', { name: 'f8-own2' })).hash
  const bHash = (await B().must('POST', '/boards', { name: 'f8-own-b' })).hash
  const ZR = { x: 16, y: 16, w: 1440, h: 860 }
  const z1 = await A().must('POST', `/boards/${hash}/zones`, { name: 'f8 z1', ...ZR })
  const z2 = await A().must('POST', `/boards/${h2}/zones`, { name: 'f8 z2', ...ZR })
  await A().must('PUT', `/zones/${z1.id}/members`, { members: [{ userId: c.uid, level: 30 }] })
  await A().must('PUT', `/zones/${z2.id}/members`, { members: [{ userId: d.uid, level: 20 }] })
  const put = async (h, body, rect) => {
    const card = await A().must('POST', `/boards/${h}/cards`, { ...body, at: { x: rect.x, y: rect.y } })
    return A().must('PATCH', `/cards/${card.id}`, rect)
  }
  const fc = await put(hash, { kind: 'folder', nodeId: plain }, { x: 32, y: 48, w: 240, h: 176 }) // C가 볼 수 있는 카드
  const shared = await put(h2, { kind: 'device', nodeId: folder, instance: T.env.instKey, path: FX }, { x: 32, y: 48, w: 480, h: 360 }) // D가 폴더 길로 보는 카드

  const pages = {}
  for (const who of ['a', 'b', 'c', 'd']) {
    const page = (pages[who] = await open(who))
    const at = { a: `/b/${hash}?cam=0,0,1`, b: `/b/${bHash}`, c: `/b/${hash}?cam=0,0,1`, d: `/b/${h2}?cam=0,0,1` }[who]
    await page.goto(WEB_URL + at)
    await page.waitForSelector('[data-board-host]', { timeout: 20000 })
    await waitFor(() => page.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)
  }
  await pages.c.waitForSelector(item(fc.id), { timeout: 15000, state: 'attached' })
  await sleep(1500) // 탭 구독
  // 브라우저에서 보냄 = 그 계정의 쿠키 + 접속 중인 탭 id(실행·넘겨받기가 요구)
  const call = (who, method, path, body) =>
    pages[who].evaluate(async ({ method, path, body }) => {
      const r = await fetch('/api' + path, { method, headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId'), ...(body && { 'Content-Type': 'application/json' }) }, body: body ? JSON.stringify(body) : undefined })
      const t = await r.text()
      let b = t
      try {
        b = JSON.parse(t)
      } catch {}
      return { s: r.status, b }
    }, { method, path, body })
  const msg = (r) => (r.b && r.b.message) || ''
  const row = (line, got) => PERM.push([line, got])

  // fid undefined = folderId를 아예 안 보냄
  const apiList = (main, sub, fid) => {
    const W = `/workers/${main}/${sub}`
    const q = (o) => {
      const u = new URLSearchParams(o)
      if (fid !== undefined) u.set('folderId', String(fid))
      return u.size ? `?${u}` : ''
    }
    const bd = (o) => (fid === undefined ? o : { folderId: fid, ...o })
    return [
      ['dir', 'GET', `${W}/dir${q({ path: FX })}`],
      ['dir/suggest', 'GET', `${W}/dir/suggest${q({ dir: FX, prefix: 'h', max: 5 })}`],
      ['dir/exists', 'POST', `${W}/dir/exists`, bd({ path: FX, names: ['hello.txt'] })],
      ['file', 'GET', `${W}/file${q({ path: join(FX, 'pic.png') })}`],
      ['file/probe', 'GET', `${W}/file/probe${q({ path: join(FX, 'hello.txt') })}`],
      ['exec', 'POST', `${W}/exec`, bd({ cmd: join(FX, 'run.sh'), cwd: FX })],
      ['uploads', 'POST', `${W}/uploads`, bd({ path: join(FX, 'up'), name: 'u.txt', size: 3, overwrite: true })],
      ['downloads', 'POST', `${W}/downloads`, bd({ dir: FX, names: ['hello.txt'], path: join(FX, 'hello.txt') })],
      ['copies', 'POST', '/transfers/copies', { from: bd({ mainKey: main, subKey: sub, path: join(FX, 'hello.txt') }), to: bd({ mainKey: main, subKey: sub, dir: join(FX, 'to') }), overwrite: true }],
      ['unregistered', 'GET', `${W}/unregistered${q({})}`],
      ['unregistered/kill', 'POST', `${W}/unregistered/nouid/kill`, bd({})],
      ['unregistered/adopt', 'POST', `${W}/unregistered/nouid/adopt`, bd({})],
      ['addrs', 'GET', `${W}/addrs${q({})}`],
      ['move(저장만, 지금 주소)', 'POST', `${W}/move`, bd({ url: `ws://127.0.0.1:${SUPERVISOR_PORT}`, now: false })],
      ['runs', 'GET', `/workers/${main}/runs${q({})}`],
    ]
  }
  const NOUID = new Set(['unregistered/kill', 'unregistered/adopt']) // 없는 uid: 판정을 지난 주인 = 404 "미등록 process가 아닙니다"
  const apiRun = async (label, who, main, sub, owner) => {
    const lines = new Map()
    for (const fid of [0, undefined]) {
      for (const [name, method, path, body] of apiList(main, sub, fid)) {
        const r = await call(who, method, path, body)
        const ok = owner
          ? NOUID.has(name) ? r.s === 404 && msg(r).startsWith('미등록 process가 아닙니다') : r.s >= 200 && r.s < 300
          : r.s === 404 && msg(r) === NODEV
        const e = lines.get(name) ?? { codes: [], bad: [] }
        e.codes.push(r.s)
        if (!ok) e.bad.push({ folderId: fid ?? '없음', s: r.s, m: msg(r) || String(r.b).slice(0, 80) })
        lines.set(name, e)
      }
    }
    for (const [name, e] of lines) {
      const want = owner ? (NOUID.has(name) ? '404(미등록 아님)' : '2xx') : '404 장비 없음'
      check(`${label}: ${name} = ${want} (folderId 0·없음)`, e.bad.length === 0, e.bad)
      row(`${label} | ${name}`, `0:${e.codes[0]} 없음:${e.codes[1]}`)
    }
  }
  await step('장비 API: 주인 통과', async () => {
    await apiRun('주인 A(관리자, 자기 장비)', 'a', MAIN, mainSub, true)
    await apiRun('주인 B(일반 회원, 자기 장비)', 'b', 'f8-bdev', bSub, true)
  }, 120_000)
  await step('장비 API: 주인 아니면 404', async () => {
    await apiRun('다른 회원 B -> A 장비', 'b', MAIN, mainSub, false)
    await apiRun('관리자 A -> B 장비', 'a', 'f8-bdev', bSub, false)
    await apiRun('방문자 C(편집, 폴더 없는 카드 구역)', 'c', MAIN, mainSub, false)
    await apiRun('방문자 D(조작, 폴더 공유로 보는 장비)', 'd', MAIN, mainSub, false)
  }, 150_000)
  await step('복사 한쪽만 남의 장비 · 폴더 길은 그대로', async () => {
    const side = (main, sub) => ({ mainKey: main, subKey: sub })
    const r1 = await call('a', 'POST', '/transfers/copies', { from: { ...side(MAIN, mainSub), path: join(FX, 'hello.txt') }, to: { ...side('f8-bdev', bSub), dir: join(FX, 'to') } })
    const r2 = await call('a', 'POST', '/transfers/copies', { from: { ...side('f8-bdev', bSub), path: join(FX, 'hello.txt') }, to: { ...side(MAIN, mainSub), dir: join(FX, 'to') } })
    check('복사: 한쪽만 남의 장비 = 404(양쪽 따로 판정)', r1.s === 404 && r2.s === 404 && msg(r1) === NODEV && msg(r2) === NODEV, [r1, r2])
    row('복사: 내 장비 -> 남의 장비 / 남의 -> 내', `${r1.s} / ${r2.s}`)
    const q = (p) => new URLSearchParams({ folderId: String(folder), path: p })
    const o = await call('a', 'GET', `/workers/${MAIN}/${mainSub}/dir?${q(FX)}`)
    const v = await call('d', 'GET', `/workers/${MAIN}/${mainSub}/dir?${q(FX)}`)
    const out = await call('d', 'GET', `/workers/${MAIN}/${mainSub}/dir?${q('/etc')}`)
    const other = await call('b', 'GET', `/workers/${MAIN}/${mainSub}/dir?${q(FX)}`)
    check('folderId != 0: 주인 200 · 방문자 D 200 · 뿌리 밖 404 · 다른 회원 404', o.s === 200 && v.s === 200 && out.s === 404 && other.s === 404, [o.s, v.s, out.s, other.s])
    row('folderId != 0 dir: 주인 / 방문자 D / D 뿌리 밖 / 다른 회원', `${o.s} / ${v.s} / ${out.s} / ${other.s}`)
  })

  const KINDS = [['device', { path: FX }], ['image', { path: join(FX, 'pic.png') }], ['video', { path: join(FX, 'x.mp4') }]]
  const opens = async (label, who, h, instance, want, extra = {}) => {
    const got = []
    for (const [kind, ref] of KINDS) {
      const r = await call(who, 'POST', `/boards/${h}/cards`, { kind, instance, ...ref, ...extra })
      got.push([kind, r.s])
      if (r.s === 201 || r.s === 200) await call(who, 'DELETE', `/cards/${r.b.id}`)
    }
    check(`${label} = ${want.join('/')}`, got.every(([, s]) => want.includes(s)), got)
    row(label, got.map(([k, s]) => `${k}:${s}`).join(' '))
  }
  await step('카드 열기(nodeId 없음)', async () => {
    await opens('주인 A 자기 장비 열기', 'a', hash, T.env.instKey, [201, 200])
    await opens('주인 B(일반 회원) 자기 장비 열기', 'b', bHash, wb.instKey, [201, 200])
    await opens('B가 자기 탁자에서 A 장비 열기', 'b', bHash, T.env.instKey, [404])
    await opens('관리자 A가 자기 탁자에서 B 장비 열기', 'a', hash, wb.instKey, [404])
    await opens('방문자 C(편집) 부모 있음', 'c', hash, T.env.instKey, [403], { parentId: fc.id })
    await opens('방문자 C(편집) 부모 없음', 'c', hash, T.env.instKey, [403])
    await opens('방문자 D(조작) 폴더 장비 카드를 부모로', 'd', h2, T.env.instKey, [403], { parentId: shared.id })
    await opens('방문자 D(조작) 부모 없음', 'd', h2, T.env.instKey, [403])
    check('거절된 열기는 카드를 안 만듦', (await cards(hash)).filter((x) => x.kind !== 'root').length === 1 && (await cards(h2)).filter((x) => x.kind !== 'root').length === 1, [(await cards(hash)).map(pick), (await cards(h2)).map(pick)])
  })

  let fl = []
  const seen = (page) => page.locator('[data-board-item]').evaluateAll((els) => [...new Set(els.map((e) => Number(e.dataset.boardItem)))])
  await step('폴더 없는 카드를 공유 구역 안에 둠 -> 방문자에게 안 보임', async () => {
    const dev = await put(hash, { kind: 'device', instance: T.env.instKey, path: FX }, { x: 288, y: 48, w: 480, h: 360 })
    const im = await put(hash, { kind: 'image', instance: T.env.instKey, path: join(FX, 'pic.png') }, { x: 288, y: 432, w: 320, h: 240 })
    const vi = await put(hash, { kind: 'video', instance: T.env.instKey, path: join(FX, 'x.mp4') }, { x: 624, y: 432, w: 320, h: 240 })
    fl = [dev, im, vi]
    check('전제: 세 카드 zoneId = 공유 구역 · nodeId null', fl.every((x) => x.zoneId === z1.id && x.nodeId === null), fl.map(pick))
    await sleep(1500)
    focus = pages.c
    check('방문자 화면(실시간): 폴더 카드만', JSON.stringify(await seen(pages.c)) === JSON.stringify([fc.id]), await seen(pages.c))
    const bd = await call('c', 'GET', `/boards/${hash}`)
    check('방문자 GET /boards/:hash에 세 카드 없음', bd.s === 200 && bd.b.cards.map((x) => x.id).join() === String(fc.id), bd.b.cards?.map((x) => `${x.id}:${x.kind}`))
    row('방문자 GET /boards/:hash (카드 종류)', `${bd.s} [${bd.b.cards.map((x) => x.kind).join(',')}]`)
    const codes = []
    for (const x of fl) codes.push((await call('c', 'GET', `/cards/${x.id}`)).s)
    check('방문자 GET /cards/:id = 404 셋', codes.join() === '404,404,404', codes)
    row('방문자 GET /cards/:id (device·image·video)', codes.join(' '))
    const w = [(await call('c', 'PATCH', `/cards/${dev.id}`, { x: 320 })).s, (await call('c', 'POST', `/cards/${dev.id}/go`, { path: join(FX, 'sub') })).s, (await call('c', 'DELETE', `/cards/${dev.id}`)).s]
    check('방문자 자리·이동·닫기 = 404', w.join() === '404,404,404', w)
    row('방문자 PATCH / go / DELETE', w.join(' / '))
    await pages.c.reload()
    await pages.c.waitForSelector(item(fc.id), { timeout: 15000, state: 'attached' })
    await sleep(1500)
    check('방문자 화면(새로고침): 폴더 카드만', JSON.stringify(await seen(pages.c)) === JSON.stringify([fc.id]), await seen(pages.c))
    await shot(pages.c, 'ownerapi-visitor')
    focus = pages.a
    await goBoard(pages.a, hash, '0,0,1', [fc.id, dev.id, im.id, vi.id])
    await expect('주인 화면에는 세 카드가 보임', async () => (await seen(pages.a)).length, (v) => v >= 4)
    info(`구역 위 폴더 없는 카드의 주인 화면 "보이지 않는 카드" 띠: ${await el(pages.a, dev.id, '[data-zone-note]').count()}개(device) — 약속에 없음, 관찰`)
    await sleep(800)
    await shot(pages.a, 'ownerapi-owner')
  })

  await step('터미널 카드의 방문자 노출(관찰만)', async () => {
    const dev = fl[0]
    let t
    const openShell = async () => {
      await goBoard(pages.a, hash, '0,0,1', [dev.id])
      await el(pages.a, dev.id, '[data-tool=shell]').click()
      t = undefined
      await waitFor(async () => (t = (await ofKind(hash, 'terminal'))[0]), 10000)
      return t
    }
    if (!(await openShell())) return info('터미널 카드가 안 생김(관찰 못 함)')
    const look = async (label) => {
      await sleep(1500)
      const now = await cardById(hash, t.id)
      const bd = await call('c', 'GET', `/boards/${hash}`)
      const mine = bd.b.cards.find((x) => x.id === t.id)
      const perm = sql(`SELECT process_permission(${c.uid}, '${t.processUid}')`)
      info(`${label}: 터미널 카드 zoneId=${now.zoneId}(구역 ${z1.id}) · 방문자 C 탁자 읽기 = ${mine ? `보임(level ${mine.level})` : '안 보임'} · 방문자 화면 ${(await seen(pages.c)).includes(t.id) ? '보임' : '안 보임'} · process_permission(C)=${perm}`)
      return now
    }
    const first = await look('셸을 연 직후(서버가 놓은 자리)')
    if (first.zoneId !== z1.id) {
      await A().must('PATCH', `/cards/${t.id}`, { x: 960, y: 48, w: 480, h: 360 })
      await look('주인이 구역 안으로 옮긴 뒤')
    }
    await shot(pages.c, 'ownerapi-visitor-terminal')
    const r = (await call('c', 'GET', `/cards/${dev.id}`)).s
    check('터미널 카드가 구역에 있어도 폴더 없는 장비 카드는 방문자에게 404', r === 404, r)
    const dir = await call('c', 'GET', `/workers/${MAIN}/${mainSub}/dir?path=${encodeURIComponent(FX)}`)
    check('터미널 카드가 구역에 있어도 방문자의 장비 목록은 404', dir.s === 404, dir.s)
    await dropTermsOf(hash)
    for (const x of fl.slice(1)) await A().must('DELETE', `/cards/${x.id}`)
    await A().must('PATCH', `/zones/${z1.id}`, { x: 16, y: 16, w: 3200, h: 2000 })
    if (await openShell()) {
      await look('부모 오른쪽이 비고 구역 안일 때 셸을 연 직후(아무것도 안 옮김)')
      await dropTermsOf(hash)
    }
  })

  // 정리: 주인 실행(API)이 만든 터미널
  for (const who of ['a', 'b'])
    for (const pr of (await call(who, 'GET', '/processes')).b) await call(who, 'POST', `/processes/kill/${pr.uid}`, { force: true })
  await closeAll()
  await wb.stop()
  await A().call('DELETE', `/boards/${hash}`)
  await A().call('DELETE', `/boards/${h2}`)
  await B().call('DELETE', `/boards/${bHash}`)
  await A().call('DELETE', `/nodes/${folder}`)
  await A().call('DELETE', `/nodes/${plain}`)
}

// ===== 실행 =====
const GROUPS = [
  ['tab', '내 장비 탭', gTab],
  ['detail', '상세 카드', gDetail],
  ['register', '등록', gRegister],
  ['delete', '삭제', gDelete],
  ['move', '주소 변경 대상', gMove],
  ['visitor', '방문자', gVisitor],
  ['api', 'API 오류', gApi],
  ['group', '버튼 묶음', gGroup],
  ['target', '주소 변경 대상②', gTarget],
  ['rowdir', '줄 디렉토리 버튼', gRowdir],
  ['ownerapi', '서버 권한', gOwnerApi],
  ['phone', '폰 폭', gPhone],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const hard = setTimeout(async () => {
  console.log('시간 초과(15분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 15 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 순서 의존: a가 첫 회원(관리자). 상한을 올린 뒤 로그인해야 화면의 workerLimit이 맞음
  const first = await env.makeUser('f8chk-a')
  await first.must('PATCH', `/admin/users/${first.uid}`, { workerLimit: LIMIT })
  acc.a = { key: 'a', name: 'f8chk-a', api: first, uid: first.uid, state: await loginState('f8chk-a') }
  await account('b')
  env.instKey = await env.startWorker(first)
  console.log(`worker pid ${env.workerPid} 접속: 장비 ${MAIN}`)
  for (let i = 1; i <= 11; i++) await addDevice(first.uid, `f8-d${String(i).padStart(2, '0')}`) // 두 쪽이 되게(12대)
  await addDevice(acc.b.uid, 'f8-bdev')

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
if (PERM.length) console.log('\n권한 표(줄 | 실제 응답)\n' + PERM.map(([k, v]) => `  ${k} | ${v}`).join('\n'))
console.log(`스크린샷: ${OUT}/`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
