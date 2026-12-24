// F2-6 시험: 탁자 화면(F2(탁자·카드 틀))을 실제 supervisor에 붙여 headless Chrome으로 확인한다.
// 임시 DB + supervisor(5051) + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 정리한다(f2-env.mjs). 개발 서버·개발 DB는 안 건드림.
// 실행: node scripts/check/f2-desk.mjs     환경변수: ONLY=open,frame,move,edge,cam,keys,signal,visitor,name,error(골라 실행) SUPERVISOR_BIN(supervisor 빌드 건너뜀) KEEP=1
// 기준 = 약속 문서(vault REF-react-rework-mock·s1·s3). 값(크기·색·간격)은 서버·프론트 상수를 읽지 않고 이 파일에 직접 적었다. 문서에 없는 동작은 "(약속 밖)" 표시
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, altKey, fitCenter, sleep } from './lib.mjs'
import { PW, WEB_URL, mkNode, startEnv } from './f2-env.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()

// ---- 약속 문서의 값 ----
const GRID = 16 // 최소 단위(약속-5)
const HEAD = 32 // 머리 띠 높이
const PRIMARY = 'rgb(24, 103, 192)' // #1867C0
const KIND_RGB = { folder: 'rgb(251, 140, 0)', device: 'rgb(33, 150, 243)', image: 'rgb(76, 175, 80)', video: 'rgb(123, 31, 162)' } // #FB8C00 #2196F3 #4CAF50 #7B1FA2
const EDGE_W = '1.5', EDGE_W_ON = '2.2'
const IMG_MIN = { w: 160, h: 128 } // 이미지 최소 160x120 -> 격자 배수로 올림 128
const MARGIN = 24 // 단축키로 카드를 보이게 할 때 화면 가장자리 여백(화면 px)
const MAIN = 'f2chk-dev'
const INST = MAIN + '#abcd0001'

// ---- 결과 ----
const results = []
const notes = []
let GROUP = '?'
function check(name, ok, note = '', extra = false) {
  results.push({ group: GROUP, name, status: ok ? 'PASS' : 'FAIL', note, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${GROUP}] ${name}${extra ? '  (약속 밖)' : ''}${!ok && note ? '  -- ' + note : ''}`)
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
// 머리 띠 두 번 = HD1(기준 배율 50% 가운데, 12-19 전엔 100%): 아래 32px 뺀 화면에 다 들어가면 50%, 아니면 다 들어가는 배율, 늘 가운데(lib.mjs fitCenter)
const fitCard = async (page, id) => fitCenter(await hostBox(page), await box(page, id), (await camOf(page))?.s)
const fitCardCam = (page, id) => waitFor(async () => { const k = await settleCam(page); return (await fitCard(page, id)).ok ? k : false }, 6000)
const boxFmt = (b) => (b ? `x ${Math.round(b.x)}~${Math.round(b.x + b.width)} y ${Math.round(b.y)}~${Math.round(b.y + b.height)}` : '없음')
const fmt = (o) => JSON.stringify(o)

const camOf = (page) =>
  page.evaluate(() => {
    const w = document.querySelector('[data-board-world]')
    if (!w) return null
    const m = new DOMMatrixReadOnly(getComputedStyle(w).transform)
    return { s: m.a, tx: m.e, ty: m.f }
  })
// 카메라가 멈출 때까지(관성·부드러운 이동) 기다려 마지막 값을 돌려줌
async function settleCam(page, ms = 5000) {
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
const box = (page, id) => page.locator(S(id)).first().boundingBox()
const headBox = (page, id) => page.locator(`${S(id)} [data-card-head]`).first().boundingBox()
const itemIds = (page) => page.$$eval('[data-board-item]', (els) => els.map((e) => e.getAttribute('data-board-item')))
const has = async (page, id) => (await page.locator(S(id)).count()) > 0
const hostBox = (page) => page.locator('[data-board-host]').first().boundingBox()
// 고른 카드: 카드 바깥 둘레 칸(pointer-events none)의 테두리가 primary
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
const edgesOf = (page) =>
  page.$$eval('[data-board-world] svg g[data-k]', (gs) =>
    gs.map((g) => {
      const ps = g.querySelectorAll('path')
      return { k: g.getAttribute('data-k'), on: g.hasAttribute('data-on'), stroke: ps[0]?.getAttribute('stroke') ?? '', width: ps[0]?.getAttribute('stroke-width') ?? '', head: ps[1]?.getAttribute('d') ?? '', dots: g.querySelectorAll('circle').length }
    }),
  )
// 카드 위 한 점(머리 띠 왼쪽 / 몸통 가운데)
async function headPoint(page, id) {
  const b = await headBox(page, id)
  return { x: b.x + 56, y: b.y + b.height / 2 }
}
async function bodyPoint(page, id) {
  const b = await box(page, id)
  return { x: b.x + b.width / 2, y: b.y + b.height * 0.65 }
}
async function dragMouse(page, from, to, { steps = 12, hold = 160, during } = {}) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps })
  await sleep(hold) // 멈춘 채로 놓아 관성을 없앰
  if (during) await during()
  await page.mouse.up()
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}` })
// 크기 조절 중 꺾쇠(data-board-mark)의 화면 크기·선·카드 바깥으로 나온 거리
const markGeom = (page, id) =>
  page.locator(`${S(id)} [data-board-mark]`).first().evaluate((m) => {
    const r = m.getBoundingClientRect(), it = m.closest('[data-board-item]').getBoundingClientRect(), cs = getComputedStyle(m)
    return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, right: Math.round((r.right - it.right) * 10) / 10, bottom: Math.round((r.bottom - it.bottom) * 10) / 10, bw: cs.borderRightWidth, col: cs.borderRightColor }
  })

// ---- API 도우미(주인 A 기준) ----
const readBoard = (api, hash) => api.must('GET', `/boards/${hash}`)
const getCard = (api, id) => api.call('GET', `/cards/${id}`)
const patchCard = (api, id, body) => api.must('PATCH', `/cards/${id}`, body)
const openCard = (api, hash, body) => api.must('POST', `/boards/${hash}/cards`, body)
const newBoard = async (api, name) => (await api.must('POST', '/boards', { name })).hash
let fx // { A, B, C, dev, f: [노드...] }
const KIND_BODY = (kind, extra = {}) => {
  switch (kind) {
    case 'folder': return { kind, nodeId: extra.nodeId ?? fx.f[0] }
    case 'device': return { kind, nodeId: fx.dev, instance: INST, path: extra.path ?? '' }
    case 'image': return { kind, nodeId: fx.dev, instance: INST, path: extra.path ?? '/a.png' }
    case 'video': return { kind, nodeId: fx.dev, instance: INST, path: extra.path ?? '/a.mp4' }
  }
}
// 카드를 열고 자리·크기를 정함(서버 자리 계산에 맡기지 않고 값을 고정)
async function putCard(api, hash, kind, { x, y, w, h, parent, nodeId, path } = {}) {
  const c = await openCard(api, hash, { ...KIND_BODY(kind, { nodeId, path }), ...(parent ? { parentId: parent } : {}), at: { x, y } })
  const body = {}
  if (w) body.w = w
  if (h) body.h = h
  if (x !== c.x) body.x = x
  if (y !== c.y) body.y = y
  return Object.keys(body).length ? await patchCard(api, c.id, body) : c
}
const rootOf = async (api, hash) => (await readBoard(api, hash)).cards.find((c) => c.kind === 'root')
// 모아 보기 카드를 화면 밖으로 치워 시험 카드와 안 겹치게
const parkRoot = async (api, hash, x = 5000, y = 5000) => patchCard(api, (await rootOf(api, hash)).id, { x, y })

// ---- 브라우저 ----
let browser
const ERR = [] // 콘솔 오류
const FIVE = [] // 브라우저가 받은 5xx
async function newCtx() {
  return browser.newContext({ viewport: { width: 1280, height: 800 } })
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
// 탁자를 열고 카드가 그려질 때까지 기다림(처음 나타나는 연출 220ms 포함)
async function gotoBoard(page, hash, cam = '0,0,1', minItems = 1) {
  await page.goto(`${WEB_URL}/b/${hash}${cam ? '?cam=' + cam : ''}`)
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(async () => (await page.locator('[data-board-item]').count()) >= minItems, 8000)
  await sleep(500)
  return settleCam(page)
}

// =============== 묶음 ===============

// 1. 탁자 열기
async function gOpen() {
  const A = fx.A
  const boards = await A.must('GET', '/boards')
  const def = boards.find((b) => b.isDefault)
  const defRoot = await rootOf(A, def.hash)
  // 카드가 멀리 흩어진 탁자(맞춤 카메라 확인 + 처음 화면 스크린샷): 폴더 -> 장비 -> 이미지·영상
  const spread = await newBoard(A, '열기-흩어짐')
  await parkRoot(A, spread, -1600, 1500)
  const F = await putCard(A, spread, 'folder', { x: 2400, y: 0, w: 480, h: 420 })
  const D = await putCard(A, spread, 'device', { x: -300, y: 900, parent: F.id })
  const I = await putCard(A, spread, 'image', { x: 2400, y: 1400, parent: D.id })
  const V = await putCard(A, spread, 'video', { x: 1000, y: 2000, parent: D.id })
  const spreadRead = await readBoard(A, spread)
  const ctx = await newCtx()
  const page = await newPage(ctx, 'open-A')

  await loginUI(page, 'f2chk-a')
  check('로그인하면 `/`', new URL(page.url()).pathname === '/', page.url())
  await waitFor(async () => (await page.locator('[data-board-item]').count()) >= 1)
  await sleep(500)
  const ids = await itemIds(page)
  check('`/` = 기본 탁자: 모아 보기 카드 1장뿐', ids.length === 1 && ids[0] === String(defRoot.id), `ids=${ids} root=${defRoot.id}`)
  check('그 카드 머리 띠 = "모아 보기"', (await page.locator(`${S(defRoot.id)} [data-card-head]`).innerText()).includes('모아 보기'))
  const pill = page.getByRole('button', { name: '탁자 고르기' })
  check('왼쪽 아래 알약에 "기본 탁자"', (await pill.innerText()).includes('기본 탁자'), await pill.innerText())
  const pillBox = await pill.boundingBox()
  check('알약이 화면 왼쪽 아래에서 8px 띄워짐', near(pillBox.x, 8, 2) && near(800 - (pillBox.y + pillBox.height), 8, 2), fmt(pillBox))

  // 새 탁자
  const before = (await A.must('GET', '/boards')).map((b) => b.hash)
  await pill.click()
  await page.getByRole('menuitem', { name: '새 탁자' }).click()
  const moved = await waitFor(() => /^\/b\/[^/]+$/.test(new URL(page.url()).pathname))
  const newHash = new URL(page.url()).pathname.split('/')[2]
  const after = await A.must('GET', '/boards')
  const made = after.find((b) => !before.includes(b.hash))
  check('메뉴 "새 탁자" -> 주소가 /b/새해시 로', moved && !!made && made.hash === newHash && !made.isDefault, `url=${page.url()} made=${made?.hash}`)
  await waitFor(async () => (await page.locator('[data-board-item]').count()) === 1)
  check('새 탁자 = 모아 보기 카드 1장', (await page.locator('[data-board-item]').count()) === 1)
  check('알약에 새 탁자 이름', !!made && (await pill.innerText()).includes(made.name), `${await pill.innerText()} / ${made?.name}`)

  // /b/:hash 로 다른 탁자
  const k = await gotoBoard(page, spread, null, 5)
  const ids2 = (await itemIds(page)).sort()
  const want = spreadRead.cards.map((c) => String(c.id)).sort()
  check('/b/:hash 로 다른 탁자(카드 5장)', fmt(ids2) === fmt(want), `${ids2} / ${want}`)

  // 처음 카메라: 주소에 cam 없음 -> 카드 전체가 보임
  const host = await hostBox(page)
  const boxes = await Promise.all(spreadRead.cards.map((c) => box(page, c.id)))
  const inside = boxes.every((b) => b && b.x >= host.x - 1 && b.y >= host.y - 1 && b.x + b.width <= host.x + host.width + 1 && b.y + b.height <= host.y + host.height + 1)
  check('주소에 cam 없으면 카드 전체가 보임', inside && k.s < 1, `s=${k?.s} boxes=${fmt(boxes.map((b) => b && [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]))}`)
  const ux = Math.min(...boxes.map((b) => b.x)), uy = Math.min(...boxes.map((b) => b.y)), ur = Math.max(...boxes.map((b) => b.x + b.width)), ub = Math.max(...boxes.map((b) => b.y + b.height))
  check('맞춤이 너무 작지 않음(합친 상자가 화면 가로나 세로의 50% 이상)', ur - ux >= host.width * 0.5 || ub - uy >= host.height * 0.5, `union=${Math.round(ur - ux)}x${Math.round(ub - uy)}`, true)
  await shot(page, 'f2-open.png')

  // 처음 카메라: 주소 cam 이 있으면 그 값
  const k2 = await gotoBoard(page, spread, '-120,-60,0.75', 5)
  check('주소 ?cam= 이 있으면 그 값으로 시작', near(k2.tx, -120, 0.6) && near(k2.ty, -60, 0.6) && near(k2.s, 0.75, 0.002), fmt(k2))

  // 기본 탁자 `/` 로 돌아가기 + 없는 hash
  await page.goto(WEB_URL + '/b/zzzzzzzzzzzz')
  const msg = await waitFor(async () => (await page.getByText('탁자를 찾을 수 없습니다').count()) > 0, 8000)
  check('없는 hash = "탁자를 찾을 수 없습니다"', msg)
  const btn = page.getByRole('button', { name: '내 기본 탁자로' })
  check('안내 옆에 "내 기본 탁자로" 버튼', (await btn.count()) === 1)
  check('없는 hash 일 때 카드는 안 그려짐', (await page.locator('[data-board-item]').count()) === 0)
  await btn.click()
  const back = await waitFor(async () => new URL(page.url()).pathname === '/' && (await page.locator('[data-board-item]').count()) === 1, 8000)
  check('버튼을 누르면 `/` 기본 탁자', back, page.url())
  await ctx.close()
}

// 2. 카드 틀
async function gFrame() {
  const A = fx.A
  const hash = await newBoard(A, '틀')
  await parkRoot(A, hash, -1500, 900)
  const root = await rootOf(A, hash)
  const F = await putCard(A, hash, 'folder', { x: 100, y: 100 })
  const D = await putCard(A, hash, 'device', { x: 900, y: 100, parent: F.id })
  const I = await putCard(A, hash, 'image', { x: 1700, y: 100, parent: D.id })
  const V = await putCard(A, hash, 'video', { x: 900, y: 700, parent: D.id })
  const ctx = await newCtx()
  const page = await newPage(ctx, 'frame-A')
  await loginUI(page, 'f2chk-a')
  await gotoBoard(page, hash, null, 5)
  const host = await hostBox(page)

  const cards = { folder: F, device: D, image: I, video: V }
  for (const [kind, c] of Object.entries(cards)) {
    const b = await box(page, c.id)
    check(`${kind} 카드가 화면에 뜸(data-board-item = 카드 id)`, !!b && b.x < host.width && b.y < host.height && b.x + b.width > 0 && b.y + b.height > 0, fmt(b))
    const headH = await page.locator(`${S(c.id)} [data-card-head]`).evaluate((e) => getComputedStyle(e).height)
    check(`${kind} 머리 띠 높이 ${HEAD}px`, headH === `${HEAD}px`, headH)
    const col = await page.locator(`${S(c.id)} [data-card-head] svg`).first().evaluate((e) => getComputedStyle(e).color)
    check(`${kind} 종류 아이콘 색`, col === KIND_RGB[kind], `${col} (기대 ${KIND_RGB[kind]})`)
    check(`${kind} 카드에 닫기 버튼`, (await page.locator(`${S(c.id)} button[aria-label="닫기"]`).count()) === 1)
  }
  check('모아 보기 카드는 닫기 버튼 없음', (await page.locator(`${S(root.id)} button[aria-label="닫기"]`).count()) === 0)
  const radius = await page.locator(`${S(F.id)} [data-card-head]`).evaluate((h) => getComputedStyle(h.parentElement).borderTopLeftRadius)
  check('카드 모서리 6px', radius === '6px', radius)

  // 50% 아래에서는 이름표(오른쪽 위, NL3)가 머리 띠의 닫기를 덮음 -> 머리 띠 단추는 50%(이름표 없음)에서 누름
  const k0 = await settleCam(page)
  const onTop = await page.locator(`${S(V.id)} button[aria-label="닫기"]`).evaluate((b) => {
    const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return e?.closest('[data-name-tag]') ? `이름표 ${e.closest('[data-name-tag]').getAttribute('data-name-tag')}` : b.contains(e) ? '단추 자신' : e?.tagName
  })
  info(`처음 카메라 s=${k0.s.toFixed(3)} · 영상 카드(${V.id}) 머리 띠 닫기 가운데의 맨 위 = ${onTop}`)
  await gotoBoard(page, hash, '0,0,0.5', 5)

  // 닫기: 잎(영상)
  await page.locator(`${S(V.id)} button[aria-label="닫기"]`).click()
  check('닫기 = 화면에서 사라짐(영상)', await waitFor(async () => !(await has(page, V.id)), 4000))
  check('닫기 = 서버에서 사라짐(영상)', (await getCard(A, V.id)).status === 404)
  // 닫기: 부모 · 자식 있는 카드(장비) -> 이미지의 부모가 폴더로 올라가고 이음선이 다시 그려짐
  const eb = (await edgesOf(page)).map((e) => e.k)
  check('닫기 전 이음선: 폴더-장비·장비-이미지', eb.includes(`${F.id}-${D.id}`) && eb.includes(`${D.id}-${I.id}`), eb.join(' '))
  await page.locator(`${S(D.id)} button[aria-label="닫기"]`).click()
  check('닫기 = 화면에서 사라짐(장비)', await waitFor(async () => !(await has(page, D.id)), 4000))
  const iNow = (await getCard(A, I.id)).body
  check('자식(이미지)의 부모가 폴더로 올라감(서버)', iNow?.parentId === F.id, `parentId=${iNow?.parentId} (기대 ${F.id})`)
  const ea = await waitFor(async () => {
    const e = (await edgesOf(page)).map((x) => x.k)
    return e.includes(`${F.id}-${I.id}`) && !e.includes(`${F.id}-${D.id}`) && !e.includes(`${D.id}-${I.id}`) ? e : false
  }, 4000)
  check('이음선이 폴더-이미지로 다시 그려짐(옛 선은 사라짐)', !!ea, fmt((await edgesOf(page)).map((x) => x.k)))
  await ctx.close()
}

// 3. 이동·크기
async function gMove() {
  const A = fx.A
  const hash = await newBoard(A, '이동')
  await parkRoot(A, hash, 2500, 2500)
  const M = await putCard(A, hash, 'folder', { x: 96, y: 96, w: 320, h: 240 })
  const Im = await putCard(A, hash, 'image', { x: 768, y: 96, w: 480, h: 360 })
  const P = await putCard(A, hash, 'folder', { x: 800, y: 560, w: 320, h: 192 })
  const Q = await putCard(A, hash, 'folder', { x: 880, y: 600, w: 320, h: 160 }) // P 위에 겹침(나중에 열었으니 앞)
  const ctx = await newCtx()
  const page = await newPage(ctx, 'move-A')
  await loginUI(page, 'f2chk-a')
  await gotoBoard(page, hash, '0,0,1', 5)
  const cur = async (id) => (await getCard(A, id)).body
  const g16 = (v) => v % GRID === 0

  // 평소엔 손잡이가 안 보임(자리는 있되 투명)
  const zones = await page.$$eval(`[data-board-resize="${M.id}"]`, (els) =>
    els.map((e) => ({ c: e.getAttribute('data-board-corner'), bg: getComputedStyle(e).backgroundColor, bw: getComputedStyle(e).borderTopWidth })),
  )
  check('손잡이 자리 = 꼭짓점 4 + 변 4', fmt(zones.map((z) => z.c).sort()) === fmt(['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w']), zones.map((z) => z.c).join(','))
  check('평소엔 손잡이가 안 보임(투명·테두리 없음, 꺾쇠 없음)', zones.every((z) => z.bg === 'rgba(0, 0, 0, 0)' && z.bw === '0px') && (await page.locator('[data-board-mark]').count()) === 0)

  // 머리 띠 끌기 = 이동(16 배수)
  let hp = await headPoint(page, M.id)
  let landingOk = false
  await dragMouse(page, hp, { x: hp.x + 101, y: hp.y + 53 }, {
    during: async () => {
      const l = await page.locator('[data-board-landing]').first().boundingBox().catch(() => null)
      landingOk = !!l && g16(Math.round(l.x)) && g16(Math.round(l.y))
    },
  })
  const moved = await waitFor(async () => { const c = await cur(M.id); return c.x !== 96 || c.y !== 96 ? c : false }, 4000)
  check('머리 띠 끌기 = 카드 이동(서버 값이 16 배수)', !!moved && g16(moved.x) && g16(moved.y) && near(moved.x, 96 + 101, GRID) && near(moved.y, 96 + 53, GRID), fmt(moved && [moved.x, moved.y]))
  check('끄는 동안 놓일 자리(점선)가 16 단위 자리에 보임', landingOk)
  check('이동만 했으니 크기는 그대로', moved?.w === 320 && moved?.h === 240, fmt(moved && [moved.w, moved.h]))
  const mb = await box(page, M.id)
  check('화면 위치 = 서버 값', near(mb.x, moved.x, 2) && near(mb.y, moved.y, 2), `${Math.round(mb.x)},${Math.round(mb.y)} / ${moved.x},${moved.y}`)

  // 몸통 끌기 = 탁자가 안 가져감(F4부터 폴더 카드 몸통 = data-board-ui, 칸 끌기 자리), 카드 자리 그대로
  const k0 = await camOf(page)
  const bp = await bodyPoint(page, M.id)
  const before = await cur(M.id)
  await dragMouse(page, bp, { x: bp.x + 120, y: bp.y + 80 })
  const k1 = await settleCam(page)
  const after = await cur(M.id)
  check('몸통 끌기 = 카메라 그대로(몸통은 카드 것)', k1.tx === k0.tx && k1.ty === k0.ty, `tx +${Math.round(k1.tx - k0.tx)} ty +${Math.round(k1.ty - k0.ty)}`)
  check('몸통 끌기 = 카드 자리 그대로(서버)', after.x === before.x && after.y === before.y, `${before.x},${before.y} -> ${after.x},${after.y}`)

  // 꼭짓점 바깥 끌기 = 두 축 (se)
  await gotoBoard(page, hash, '0,0,1', 5)
  let b = await box(page, M.id)
  const m0 = await cur(M.id)
  let label = '', labelInItem = null, markN = 0, mark1 = null
  await dragMouse(page, { x: b.x + b.width + 5, y: b.y + b.height + 5 }, { x: b.x + b.width + 5 + 50, y: b.y + b.height + 5 + 37 }, {
    during: async () => {
      markN = await page.locator(`${S(M.id)} [data-board-mark]`).count()
      mark1 = await markGeom(page, M.id)
      // 작업M: 크기 라벨은 카드 요소 밖 보드 맨 위 층(`[data-board-size-tag]`)에 있음
      label = await page.locator('[data-board-size-tag]').first().evaluate((t) => (/^\d+ × \d+$/.test(t.textContent ?? '') ? t.textContent : ''), null, { timeout: 500 }).catch(() => '')
      labelInItem = await page.locator('[data-board-size-tag]').first().evaluate((t) => !!t.closest('[data-board-item]'), null, { timeout: 500 }).catch(() => null)
      await shot(page, 'f2-resize.png')
    },
  })
  const m1 = await waitFor(async () => { const c = await cur(M.id); return c.w !== m0.w || c.h !== m0.h ? c : false }, 4000)
  check('꼭짓점 바깥 끌기 = 두 축이 바뀜(16 배수)', !!m1 && m1.w !== m0.w && m1.h !== m0.h && g16(m1.w) && g16(m1.h), fmt([m0.w, m0.h, '->', m1?.w, m1?.h]))
  check('꼭짓점(남동)을 끌면 왼쪽 위 자리는 그대로', !!m1 && m1.x === m0.x && m1.y === m0.y)
  check('크기 조절 중에 꺾쇠(data-board-mark)가 보임', markN >= 1, `markN=${markN}`)
  check('크기 조절 중에 `w × h` 글자가 보이고 최종 크기와 같음', !!m1 && label === `${m1.w} × ${m1.h}`, `label="${label}" 서버=${m1?.w}x${m1?.h}`)
  check('크기 라벨은 카드 요소 밖(보드 맨 위 층, 작업M)', labelInItem === false, `inItem=${labelInItem}`)
  check('꺾쇠 모양(배율 100%): 팔 13px · 선 3px · primary · 카드에서 7px 바깥', !!mark1 && near(mark1.w, 13, 1.5) && near(mark1.h, 13, 1.5) && mark1.bw === '3px' && mark1.col === PRIMARY && near(mark1.right, 7, 1.5) && near(mark1.bottom, 7, 1.5), fmt(mark1))
  check('놓으면 꺾쇠·크기 글자가 사라짐', await waitFor(async () => (await page.locator('[data-board-mark]').count()) === 0 && (await page.locator('[data-board-size-tag]').count()) === 0, 2000))

  // 변 바깥 끌기 = 한 축만
  async function sideDrag(name, pointOf, delta, changed, same) {
    const bb = await box(page, M.id)
    const p = pointOf(bb), c0 = await cur(M.id)
    await dragMouse(page, p, { x: p.x + delta.x, y: p.y + delta.y })
    const c1 = await waitFor(async () => { const c = await cur(M.id); return changed.some((k) => c[k] !== c0[k]) ? c : false }, 4000)
    await sleep(300)
    const c2 = await cur(M.id)
    check(`변 ${name} 바깥 끌기 = 한 축만 바뀜`, !!c1 && changed.every((k) => c2[k] !== c0[k]) && same.every((k) => c2[k] === c0[k]) && g16(c2.w) && g16(c2.h), fmt({ before: [c0.x, c0.y, c0.w, c0.h], after: [c2.x, c2.y, c2.w, c2.h] }))
  }
  await sideDrag('오른쪽(e)', (bb) => ({ x: bb.x + bb.width + 6, y: bb.y + bb.height / 2 }), { x: 53, y: 60 }, ['w'], ['h', 'x', 'y'])
  await sideDrag('아래(s)', (bb) => ({ x: bb.x + bb.width / 2, y: bb.y + bb.height + 6 }), { x: 70, y: 45 }, ['h'], ['w', 'x', 'y'])
  await sideDrag('왼쪽(w)', (bb) => ({ x: bb.x - 6, y: bb.y + bb.height / 2 }), { x: -35, y: 50 }, ['w', 'x'], ['h', 'y'])
  await sideDrag('위(n)', (bb) => ({ x: bb.x + bb.width / 2, y: bb.y - 6 }), { x: 60, y: -33 }, ['h', 'y'], ['w', 'x'])

  // 종류 최소 크기(이미지 160x128)
  let ib = await box(page, Im.id)
  await dragMouse(page, { x: ib.x + ib.width + 5, y: ib.y + ib.height + 5 }, { x: ib.x + 70, y: ib.y + 70 })
  const im1 = await waitFor(async () => { const c = await cur(Im.id); return c.w !== 480 || c.h !== 360 ? c : false }, 4000)
  check('이미지 카드는 160x128 아래로 안 줄어듦(서버)', !!im1 && im1.w === IMG_MIN.w && im1.h === IMG_MIN.h, fmt(im1 && [im1.w, im1.h]))
  ib = await box(page, Im.id)
  check('이미지 카드 화면 크기도 최소(배율 1)', near(ib.width, IMG_MIN.w, 1.5) && near(ib.height, IMG_MIN.h, 1.5), `${ib.width}x${ib.height}`)

  // 폴더 카드 최소 크기(240x160)
  let fb = await box(page, M.id)
  await dragMouse(page, { x: fb.x + fb.width + 5, y: fb.y + fb.height + 5 }, { x: fb.x + 20, y: fb.y + 20 })
  const fm = await waitFor(async () => { const c = await cur(M.id); return c.w === 240 && c.h === 160 ? c : false }, 4000)
  check('폴더 카드는 240x160 아래로 안 줄어듦(서버)', !!fm, fmt((await cur(M.id)) && [(await cur(M.id)).w, (await cur(M.id)).h]))

  // 축소(50%)해도 꺾쇠 팔이 화면 13px 을 유지(배율을 거꾸로 곱함)
  await gotoBoard(page, hash, '0,0,0.5', 5)
  fb = await box(page, M.id)
  let mark2 = null
  await dragMouse(page, { x: fb.x + fb.width + 5, y: fb.y + fb.height + 5 }, { x: fb.x + fb.width + 25, y: fb.y + fb.height + 25 }, { during: async () => (mark2 = await markGeom(page, M.id).catch(() => null)) })
  check('배율 50%에서도 꺾쇠 팔 13px(화면 크기 유지)', !!mark2 && near(mark2.w, 13, 1.5) && near(mark2.h, 13, 1.5), fmt(mark2))
  await gotoBoard(page, hash, '0,0,1', 5)

  // 누르면 맨 앞(z = 탁자 최대)
  const zBefore = { P: (await cur(P.id)).z, Q: (await cur(Q.id)).z }
  const pb = await box(page, P.id)
  await page.mouse.click(pb.x + 30, pb.y + 120) // Q에 안 가린 P의 왼쪽 아래
  const zTop = await waitFor(async () => {
    const all = (await readBoard(A, hash)).cards
    const p = all.find((c) => c.id === P.id)
    return p.z === Math.max(...all.map((c) => c.z)) && p.z > Q.z ? p : false
  }, 4000)
  check('카드를 누르면 z 가 탁자 최대(서버)', !!zTop && zBefore.P < zBefore.Q, fmt({ before: zBefore, afterP: zTop && zTop.z }))
  const zs = await page.evaluate(([p, q]) => [getComputedStyle(document.querySelector(`[data-board-item="${p}"]`)).zIndex, getComputedStyle(document.querySelector(`[data-board-item="${q}"]`)).zIndex].map(Number), [P.id, Q.id])
  check('화면에서도 P가 Q 위(z-index)', zs[0] > zs[1], fmt(zs))
  check('고른 카드 = primary 2px 둘레', fmt(await selectedIds(page)) === fmt([String(P.id)]), fmt(await selectedIds(page)))
  await ctx.close()
}

// 4. 이음선
async function gEdge() {
  const A = fx.A
  const hash = await newBoard(A, '이음선')
  await parkRoot(A, hash, 2500, 2500)
  const F = await putCard(A, hash, 'folder', { x: 64, y: 64, w: 320, h: 208 })
  const D = await putCard(A, hash, 'device', { x: 560, y: 64, w: 320, h: 208, parent: F.id })
  const I = await putCard(A, hash, 'image', { x: 560, y: 400, w: 240, h: 160, parent: D.id })
  const V = await putCard(A, hash, 'video', { x: 960, y: 400, w: 240, h: 160, parent: D.id })
  const F2 = await putCard(A, hash, 'folder', { x: 64, y: 400, w: 320, h: 208 })
  const I2 = await putCard(A, hash, 'image', { x: 64, y: 700, w: 240, h: 160, parent: F2.id })
  const ctx = await newCtx()
  const page = await newPage(ctx, 'edge-A')
  await loginUI(page, 'f2chk-a')
  await gotoBoard(page, hash, '0,0,0.75', 7)
  const want = [`${F.id}-${D.id}`, `${D.id}-${I.id}`, `${D.id}-${V.id}`, `${F2.id}-${I2.id}`].sort()
  let es = await edgesOf(page)
  check('부모-자식마다 선 하나(4쌍)', fmt(es.map((e) => e.k).sort()) === fmt(want), fmt(es.map((e) => e.k)))
  const isArrowless = (d) => { const n = d.match(/-?\d+(\.\d+)?/g) ?? []; const xs = new Set(n.filter((_, i) => i % 2 === 0)), ys = new Set(n.filter((_, i) => i % 2)); return xs.size <= 1 && ys.size <= 1 }
  check('화살표 없음(머리 도형이 한 점으로 접힘)', es.every((e) => e.head.length > 0 && isArrowless(e.head)), fmt(es.map((e) => e.head)))
  check('평소 선 = 1.5px · 어두운 30%', es.every((e) => e.width === EDGE_W && e.stroke.replace(/\s/g, '') === 'rgba(0,0,0,0.3)'), fmt(es.map((e) => [e.width, e.stroke])))
  info(`선 하나의 점(circle) 수 = ${[...new Set(es.map((e) => e.dots))].join(',')} (문서 "꺾은선 + 양끝 점")`)
  check('고른 카드가 없으면 primary 선 없음', es.every((e) => !e.on))

  // 마우스를 올리기만 해도 그 카드에 닿은 선이 켜짐(문서 "고른 카드에 닿은 선만"에는 없는 동작)
  let bp = await bodyPoint(page, D.id)
  await page.mouse.move(bp.x, bp.y)
  await sleep(300)
  es = await edgesOf(page)
  check('마우스를 올리기만 해도 닿은 선이 켜짐(고르지 않았는데도)', fmt(es.filter((e) => e.on).map((e) => e.k).sort()) === fmt([`${F.id}-${D.id}`, `${D.id}-${I.id}`, `${D.id}-${V.id}`].sort()), fmt(es.filter((e) => e.on).map((e) => e.k)), true)
  await page.mouse.move(1000, 700)
  await sleep(300)
  // 장비 카드를 고름 -> 닿은 선 셋만 primary
  await page.mouse.click(bp.x, bp.y)
  await waitFor(async () => (await selectedIds(page)).length === 1)
  await sleep(300)
  es = await edgesOf(page)
  const touch = [`${F.id}-${D.id}`, `${D.id}-${I.id}`, `${D.id}-${V.id}`]
  const onSet = es.filter((e) => e.on).map((e) => e.k).sort()
  check('장비 카드를 고르면 닿은 선 셋만 켜짐', fmt(onSet) === fmt(touch.sort()), fmt(onSet))
  check('켜진 선 = primary #1867C0 · 2.2px', es.filter((e) => e.on).every((e) => e.stroke.toLowerCase() === '#1867c0' && e.width === EDGE_W_ON), fmt(es.filter((e) => e.on).map((e) => [e.stroke, e.width])))
  const off = es.filter((e) => !e.on)
  check('안 닿은 선은 primary 아님 · 1.5px', off.length === 1 && off.every((e) => e.stroke.toLowerCase() !== '#1867c0' && e.width === EDGE_W), fmt(off.map((e) => [e.k, e.stroke, e.width])))
  await shot(page, 'f2-select.png')

  // 잎(이미지)을 고름 -> 그 선 하나만
  bp = await bodyPoint(page, I.id)
  await page.mouse.click(bp.x, bp.y)
  await waitFor(async () => fmt(await selectedIds(page)) === fmt([String(I.id)]))
  await sleep(300)
  es = await edgesOf(page)
  check('잎 카드(이미지)를 고르면 그 선 하나만 켜짐', fmt(es.filter((e) => e.on).map((e) => e.k)) === fmt([`${D.id}-${I.id}`]), fmt(es.filter((e) => e.on).map((e) => e.k)))

  // 빈 곳을 누름 -> 선택 해제 -> 모두 평소 색
  await page.mouse.click(1000, 700)
  await waitFor(async () => (await selectedIds(page)).length === 0)
  await sleep(300)
  es = await edgesOf(page)
  check('빈 곳을 누르면 고름이 풀리고 선이 모두 평소 색', es.every((e) => !e.on && e.stroke.replace(/\s/g, '') === 'rgba(0,0,0,0.3)'), fmt(es.map((e) => [e.on, e.stroke])))

  // 카드를 옮기면 선이 따라감(선 개수 그대로)
  const hp = await headPoint(page, V.id)
  await dragMouse(page, hp, { x: hp.x + 64, y: hp.y + 32 })
  await sleep(700)
  es = await edgesOf(page)
  check('카드를 옮겨도 선 4개 그대로', es.length === 4)
  await ctx.close()
}

// 5. 카메라 도구
async function gCam() {
  const A = fx.A
  const hash = await newBoard(A, '카메라')
  await parkRoot(A, hash, -1400, 700)
  const C1 = await putCard(A, hash, 'folder', { x: 0, y: 0, w: 480, h: 336 })
  const C2 = await putCard(A, hash, 'folder', { x: 1500, y: 304, w: 480, h: 336 })
  const C3 = await putCard(A, hash, 'device', { x: 700, y: 1200, w: 480, h: 336 })
  const all = (await readBoard(A, hash)).cards
  const ctx = await newCtx()
  const page = await newPage(ctx, 'cam-A')
  await loginUI(page, 'f2chk-a')
  await gotoBoard(page, hash, '0,0,1', 4)
  const seg = page.locator('[data-zoom-seg]') // 배율 칸(12-05): 왼쪽·오른쪽 반 누름 = 아래·위 고정 단계, 두 번 누름 = 기준 배율(50%)
  const pct = () => seg.innerText()
  const zoomTap = async (up) => {
    await sleep(500) // 두 번 누름으로 안 읽히게
    const b = await seg.boundingBox()
    await seg.click({ position: { x: b.width * (up ? 0.8 : 0.2), y: b.height / 2 } })
  }
  const sOf = async () => (await settleCam(page)).s
  const centerWorld = (k) => ({ x: (640 - k.tx) / k.s, y: (400 - k.ty) / k.s })

  check('배율 알약: 배율 칸 · [이동](12-09) — [전체]·[위치] 단추 없음', (await seg.count()) === 1 && (await page.locator('[data-cam-toggle]').count()) === 1 && (await page.getByRole('button', { name: '전체', exact: true }).count()) === 0 && (await page.locator('[data-spot-btn]').count()) === 0)
  check('처음 `100%`', (await pct()).trim() === '100%', await pct())
  let k = await camOf(page)
  const c0 = centerWorld(k)
  await zoomTap(true)
  const s1 = await sOf()
  k = await camOf(page)
  check('+ 한 번 = 110%(화면 가운데를 기준으로)', near(s1, 1.1, 0.005) && (await waitFor(async () => (await pct()).trim() === '110%', 1500)) && near(centerWorld(k).x, c0.x, 1.5) && near(centerWorld(k).y, c0.y, 1.5), `s=${s1} 가운데=${fmt(centerWorld(k))}`)
  await zoomTap(false)
  await sOf()
  await zoomTap(false)
  const s2 = await sOf()
  check('- 두 번 = 90%', near(s2, 0.9, 0.005) && (await waitFor(async () => (await pct()).trim() === '90%', 1500)), `s=${s2} ${await pct()}`)
  await sleep(500)
  await seg.dblclick()
  const s3 = await sOf()
  check('배율 칸 두 번 누르면 기준 배율 50%로(BZ)', near(s3, 0.5, 0.003) && (await waitFor(async () => (await pct()).trim() === '50%', 1500)), `s=${s3}`)
  await gotoBoard(page, hash, '0,0,1', 4) // 아래 ZM1은 100%에서 시작
  // ZM1(최대 배율 125%): 속성 · 단추 · 칸 끌기
  const range = [await seg.getAttribute('aria-valuemin'), await seg.getAttribute('aria-valuemax')]
  check('ZM1 배율 칸 aria-valuemin 20 · aria-valuemax 125', range.join() === '20,125', fmt(range))
  await zoomTap(true)
  await sOf()
  await zoomTap(true)
  const z2 = await sOf()
  check('ZM1 100%에서 + 두 번 = 125%', near(z2, 1.25, 0.003) && (await waitFor(async () => (await pct()).trim() === '125%', 1500)), `s=${z2} ${await pct()}`)
  const kTop = await settleCam(page)
  await zoomTap(true)
  const kMore = await settleCam(page)
  check('ZM1 125%에서 +를 더 눌러도 125% · 카메라 그대로', near(kMore.s, 1.25, 0.003) && near(kMore.tx, kTop.tx, 0.6) && near(kMore.ty, kTop.ty, 0.6) && (await pct()).trim() === '125%', `${fmt(kTop)} -> ${fmt(kMore)} ${await pct()}`)
  const segDragBy = async (dx) => {
    await sleep(500)
    const b = await seg.boundingBox()
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    await page.mouse.move(p.x, p.y)
    await page.mouse.down()
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(p.x + (dx * i) / 8, p.y)
      await sleep(20)
    }
    await page.mouse.up()
    await sleep(300)
    return sOf()
  }
  const d1 = await segDragBy(150)
  check('ZM1 125%에서 배율 칸을 오른쪽으로 150px 끌어도 125%', near(d1, 1.25, 0.003), `s=${d1}`)
  const d2 = await segDragBy(-30)
  check('ZM1 이어서 왼쪽으로 30px 끌기 = 바로 줄어듦(1.25 x e^-0.2)', near(d2, 1.25 * Math.exp(-0.2), 0.02), `s=${d2}`)
  await sleep(500)
  await seg.dblclick()
  await sOf()
  await page.locator('[data-cam-toggle]').click() // 이동 모드 -> 위치 판의 [전체]
  await page.locator('[data-spot-fit]').click()
  const k4 = await settleCam(page)
  const host = await hostBox(page)
  const boxes = await Promise.all(all.map((c) => box(page, c.id)))
  check('위치 판 [전체] = 모든 카드가 화면 안에', boxes.every((b) => b && b.x >= -1 && b.y >= -1 && b.x + b.width <= host.width + 1 && b.y + b.height <= host.height + 1) && k4.s < 1, `s=${k4.s}`)
  await page.locator('[data-spot-close]').click()

  // 이름표: 50% 아래에서만
  const tagsAt = async (cam) => {
    await gotoBoard(page, hash, cam, 4)
    return page.locator('[data-board-over] > *').count()
  }
  const n49 = await tagsAt('0,0,0.49')
  check('49%에서 이름표가 뜸(카드마다 하나)', n49 === all.length, `tags=${n49} cards=${all.length}`)
  const txt = await page.locator('[data-board-over]').innerText()
  check('이름표에 종류·이름이 적힘(모아 보기 등)', txt.includes('모아 보기'), txt.replace(/\n/g, ' | ').slice(0, 80))
  await tagsAt('0,0,0.35')
  await shot(page, 'f2-tags.png')
  info(`정확히 50%에서 이름표 수 = ${await tagsAt('0,0,0.5')} (문서 "50% 아래")`)
  const n51 = await tagsAt('0,0,0.51')
  check('51%에서는 이름표가 없음', n51 === 0, `tags=${n51}`)
  check('100%에서도 이름표 없음', (await tagsAt('0,0,1')) === 0)

  // ZM1: 125%보다 높은 주소 = 화면 가운데를 지키며 125%로 열림(0,0,2의 가운데 탁자 점 = (320,200))
  const kz = await gotoBoard(page, hash, '0,0,2', 4)
  check('ZM1 ?cam=0,0,2 = 125%로 열림 + 화면 가운데 그대로(tx 240, ty 150) · 배율 칸 `125%`', near(kz.s, 1.25, 0.002) && near(kz.tx, 240, 1) && near(kz.ty, 150, 1) && (await pct()).trim() === '125%', `${fmt(kz)} ${await pct()}`)
  await page.mouse.move(100, 400)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(100 + i * 10, 400)
    await sleep(20)
  }
  await sleep(200)
  await page.mouse.up()
  const kz2 = await settleCam(page)
  check('ZM1 그 상태에서 바탕 끌기 100px = 튀지 않고 그만큼 이동(125% 그대로)', near(kz2.s, 1.25, 0.002) && near(kz2.tx - kz.tx, 100, 3) && near(kz2.ty, kz.ty, 1), `${fmt(kz)} -> ${fmt(kz2)}`)
  const urlS = await waitFor(async () => Number(new URL(page.url()).searchParams.get('cam')?.split(',')[2]) === 1.25, 3000)
  check('ZM1 끈 뒤 주소의 배율 = 1.25', !!urlS, new URL(page.url()).search)

  // 축소 지도: 누르면 그곳이 화면 가운데로
  await gotoBoard(page, hash, '0,0,1', 4)
  const mini = page.locator('[title="탁자 전체 — 눌러서 이동"]')
  // PC 미니맵(작업Q) = 카메라가 움직일 때만 -> 바탕에서 휠 한 칸 이동·되돌림으로 띄우고 올려 둠(올려 둔 동안 유지)
  await page.mouse.move(900, 600)
  await page.mouse.wheel(0, -100) // WP: 그냥 휠 = 이동, 반대 한 칸 = 정확히 제자리
  await sleep(60)
  await page.mouse.wheel(0, 100)
  await mini.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
  await mini.hover().catch(() => {})
  await settleCam(page)
  check('축소 지도가 오른쪽 아래에 보임', (await mini.count()) === 1 && (await mini.boundingBox()).x + (await mini.boundingBox()).width > 1200)
  const mb = await mini.boundingBox()
  const vb = await mini.locator(':scope > div').last().boundingBox() // 마지막 칸 = 지금 보이는 영역(1280x800 보드 좌표 0,0 ~ 1280,800)
  const kmini = vb.width / 1280
  const target = { x: C2.x + C2.w / 2, y: C2.y + C2.h / 2 }
  const click = { x: vb.x + target.x * kmini, y: vb.y + target.y * kmini }
  check('눌러 볼 점이 지도 안에 있음', click.x > mb.x && click.x < mb.x + mb.width && click.y > mb.y && click.y < mb.y + mb.height, fmt({ click, mb }))
  await page.mouse.click(click.x, click.y)
  const k5 = await settleCam(page)
  const scr = { x: k5.tx + target.x * k5.s, y: k5.ty + target.y * k5.s }
  const tol = Math.max(15, 2 / kmini)
  check('지도를 누르면 그곳이 화면 가운데로(배율 그대로)', near(scr.x, 640, tol) && near(scr.y, 400, tol) && near(k5.s, 1, 0.003), `화면 ${Math.round(scr.x)},${Math.round(scr.y)} s=${k5.s} (허용 ±${Math.round(tol)})`)

  // 머리 띠 두 번 누르기 = HD1. 제목 글자 오른쪽 빈 자리(글자 위 = 주인 이름 고치기)
  const headTwice = async (id) => {
    const t = page.locator(`${S(id)} [data-card-title]`).first()
    await t.waitFor({ state: 'visible', timeout: 8000 })
    const hb = await page.locator(`${S(id)} [data-card-head]`).first().boundingBox({ timeout: 8000 }), tb = await t.boundingBox({ timeout: 8000 })
    const at = { x: tb.x + tb.width + 12, y: hb.y + hb.height / 2 }
    await page.mouse.click(at.x, at.y)
    await sleep(80)
    await page.mouse.click(at.x, at.y)
  }
  await gotoBoard(page, hash, '0,0,0.6', 4)
  await headTwice(C2.id)
  const k6 = await fitCardCam(page, C2.id)
  const cb = await box(page, C2.id)
  check('머리 띠 두 번 = 50% + 화면 가운데(다 들어가는 480x336 카드, HD1)', !!k6 && near(k6.s, 0.5, 0.003), `s=${(await camOf(page))?.s} 카드 ${boxFmt(cb)} ${fmt(await fitCard(page, C2.id))}`)

  // HD1 큰 카드·작은 카드: 안 들어가면 전체가 들어가는 배율, 작은 카드는 확대하지 않고 기준 배율 50%
  const h2 = await newBoard(A, '카메라-HD1')
  await parkRoot(A, h2, -3000, -3000)
  const WIDE = await putCard(A, h2, 'folder', { x: 0, y: 2400, w: 3200, h: 480 })
  const TALL = await putCard(A, h2, 'folder', { x: 2400, y: 0, w: 480, h: 1600 })
  const SMALL = await putCard(A, h2, 'folder', { x: 3200, y: 0, w: 240, h: 160 })
  for (const [label, c, from, want] of [
    ['가로가 안 들어가는 카드(3200x480)', WIDE, 0.6, 1280 / 3200],
    ['세로가 안 들어가는 카드(480x1600)', TALL, 0.6, (800 - 32) / 1600],
    ['작은 카드(240x160, 125%로 보던 중)', SMALL, 1.25, 0.5],
    ['작은 카드(240x160, 60%로 보던 중)', SMALL, 0.6, 0.5],
  ]) { // 시작 배율은 50% 넘게(아래면 이름표가 뜸)
    await gotoBoard(page, h2, `${Math.round(100 - c.x * from)},${Math.round(100 - c.y * from)},${from}`, 1) // 카드 왼쪽 위 = 화면 (100,100)
    await headTwice(c.id)
    const k = await fitCardCam(page, c.id)
    const b = await box(page, c.id)
    check(`HD1 ${label}: 배율 ${want.toFixed(3)} + 아래 32px 뺀 화면 가운데`, !!k && near(k.s, want, 0.005), `s=${(await camOf(page))?.s} 카드 ${boxFmt(b)} ${fmt(await fitCard(page, c.id))}`)
    check(`HD1 ${label}: 카드 전체가 화면 안(위·옆 여백 0까지, 아래 32px 위)`, !!b && b.x >= -1 && b.x + b.width <= 1281 && b.y >= -1 && b.y + b.height <= 800 - 32 + 1, boxFmt(b))
  }
  await ctx.close()
}

// 6. 카드 고르기 키(결정-E -> 12-09: 간이 Alt+화살표, 이동 모드 숫자 = vault REF-move-mode.md)
async function gKeys() {
  const A = fx.A
  const hash = await newBoard(A, '단축키')
  await parkRoot(A, hash, 3000, 3000)
  const M = await putCard(A, hash, 'folder', { x: 416, y: 240, w: 480, h: 304, nodeId: fx.f[0] })
  const N = await putCard(A, hash, 'folder', { x: 944, y: 400, w: 288, h: 240, nodeId: fx.f[1] })
  const R = await putCard(A, hash, 'folder', { x: 1600, y: 400, w: 288, h: 240, nodeId: fx.f[2] })
  const L = await putCard(A, hash, 'device', { x: -700, y: 240, w: 480, h: 304 })
  const U = await putCard(A, hash, 'image', { x: 416, y: -700, w: 480, h: 304 })
  const Dn = await putCard(A, hash, 'video', { x: 416, y: 1000, w: 480, h: 304 })
  const ctx = await newCtx()
  const page = await newPage(ctx, 'keys-A')
  await loginUI(page, 'f2chk-a')
  await gotoBoard(page, hash, '0,0,1', 7)
  const sel = async () => fmt(await selectedIds(page))
  const key = async (k) => { await page.keyboard.press(k); await sleep(250); return settleCam(page) }
  const alt = async (k) => { await altKey(page, k); await sleep(250); return settleCam(page) } // Alt를 0.2초 넘게 누른 뒤
  const same = (a, b) => near(a.s, b.s, 0.001) && near(a.tx, b.tx, 0.6) && near(a.ty, b.ty, 0.6)
  const host = await hostBox(page)
  const rootId = (await rootOf(A, hash)).id
  // 단계마다 카메라를 처음 값으로 되돌리고(새로 열기) 시작 카드를 고름 -> 한 단계가 틀려도 뒤 단계가 그 영향을 안 받음
  const fresh = async (startId) => {
    const k = await gotoBoard(page, hash, '0,0,1', 7)
    if (startId) {
      const p = await bodyPoint(page, startId)
      await page.mouse.click(p.x, p.y)
      await waitFor(async () => (await sel()) === fmt([String(startId)]))
    }
    return k
  }

  // 목록의 번호 표시(모아 보기 카드): 폴더 3 -> 장비 -> 이미지 -> 영상 = 1~6
  const nums = await page.$$eval(`${S(rootId)} button:not([data-tab])`, (bs) => bs.map((b) => b.querySelector('span')?.textContent ?? ''))
  check('모아 보기 목록에 번호 1~6이 순서대로 표시됨', fmt(nums) === fmt(['1', '2', '3', '4', '5', '6']), fmt(nums))

  // 화면 안 -> 카메라 그대로
  let k0 = await fresh(M.id)
  check('카드를 누르면 고른 카드', (await sel()) === fmt([String(M.id)]), await sel())
  check('고른 것만으로는 카메라가 안 움직임', same(await camOf(page), k0))
  let k = await alt('ArrowRight')
  check('Alt+→ = 오른쪽 가장 가까운 카드(화면 안의 N)', (await sel()) === fmt([String(N.id)]), await sel())
  check('고를 카드가 화면 안이면 카메라 그대로', same(k, k0), fmt([k0, k]))

  // 화면 밖 -> 보이는 만큼만
  k0 = await fresh(N.id)
  k = await alt('ArrowRight')
  let b = await box(page, R.id)
  check('Alt+→ = 화면 밖의 R 카드를 고름', (await sel()) === fmt([String(R.id)]), await sel())
  check('화면 밖 카드는 보이는 만큼만 이동(오른쪽 끝이 여백 24px 안, 배율·세로 그대로)', near(k.s, 1, 0.001) && near(k.ty, k0.ty, 0.6) && !!b && near(b.x + b.width, host.width - MARGIN, 3) && b.x >= 0, `s=${k.s} ty=${k.ty} 카드 오른쪽 끝=${b && Math.round(b.x + b.width)} (기대 ${host.width - MARGIN}) tx ${k0.tx} -> ${k.tx}`)

  k0 = await fresh(M.id)
  k = await alt('ArrowLeft')
  b = await box(page, L.id)
  check('Alt+← = 왼쪽(화면 밖) L 카드를 고름', (await sel()) === fmt([String(L.id)]), await sel())
  check('왼쪽 끝이 여백 24px 에 오게 이동(배율 그대로)', near(k.s, 1, 0.001) && !!b && near(b.x, MARGIN, 3), `카드 왼쪽 끝=${b && Math.round(b.x)} tx ${k0.tx} -> ${k.tx}`)

  k0 = await fresh(M.id)
  k = await alt('ArrowUp')
  b = await box(page, U.id)
  check('Alt+↑ = 위(화면 밖) U 카드를 고름', (await sel()) === fmt([String(U.id)]), await sel())
  check('위 끝이 화면 맨 위 0 에 오게 이동(작업H: 위 여백 0, 배율 그대로)', near(k.s, 1, 0.001) && !!b && near(b.y, 0, 3), `카드 위 끝=${b && Math.round(b.y)} ty ${k0.ty} -> ${k.ty}`)

  k0 = await fresh(M.id)
  k = await alt('ArrowDown')
  b = await box(page, Dn.id)
  check('Alt+↓ = 아래(화면 밖) 카드를 고름', (await sel()) === fmt([String(Dn.id)]), await sel())
  check('아래 끝이 여백 24px 에 오게 이동(배율 그대로)', near(k.s, 1, 0.001) && !!b && near(b.y + b.height, 800 - MARGIN, 3), `카드 아래 끝=${b && Math.round(b.y + b.height)} ty ${k0.ty} -> ${k.ty}`)

  // 옛 Ctrl+Alt+화살표·숫자, Alt+숫자, 빠른 Alt+화살표 = 탁자는 아무것도 안 함
  k0 = await fresh(M.id)
  for (const x of ['Control+Alt+ArrowRight', 'Control+Alt+ArrowDown', 'Control+Alt+Digit2', 'Alt+Digit2', 'Alt+ArrowRight', 'Alt+ArrowLeft']) {
    k = await key(x)
    check(`${x}(바로) = 고른 카드·카메라 그대로`, (await sel()) === fmt([String(M.id)]) && same(k, k0), await sel())
  }

  // 이동 모드의 숫자 = 모아 보기 목록 n번째 카드를 화면 가운데로(배율 그대로, 안 고름)
  const digits = [[1, M, '폴더 M'], [2, N, '폴더 N'], [3, R, '폴더 R'], [4, L, '장비 카드'], [5, U, '이미지'], [6, Dn, '영상']]
  const moveOn = async () => (await page.locator('[data-cam-pill]').count()) === 1 && (await page.locator('[data-spot-panel]').count()) === 1
  k0 = await fresh()
  await page.locator('[data-cam-toggle]').click()
  check('(준비) [이동] = 이동 모드(알약 + 위치 판)', !!(await waitFor(moveOn)))
  for (const [n, c, label] of digits) {
    k = await key(`Digit${n}`)
    b = await box(page, c.id)
    check(`이동 모드 ${n} = 목록 ${n}번째(${label})가 화면 가운데 + 배율 그대로 + 안 고름`, !!b && near(b.x + b.width / 2, host.width / 2, 3) && near(b.y + b.height / 2, host.height / 2, 3) && near(k.s, k0.s, 0.001) && (await selectedIds(page)).length === 0, `s=${k.s} 카드 ${boxFmt(b)} 고름 ${await sel()}`)
  }
  const k9 = await settleCam(page)
  k = await key('Digit9')
  check('목록보다 큰 번호(9)는 아무 일도 없음(이동 모드 유지)', same(k, k9) && (await moveOn()), fmt([k9, k]), true)
  await page.keyboard.press('Escape')

  // 고른 카드를 닫으면 아무것도 안 고름
  await fresh(N.id)
  check('(준비) 폴더 N 을 고름', (await sel()) === fmt([String(N.id)]), await sel())
  await page.locator(`${S(N.id)} button[aria-label="닫기"]`).click()
  await waitFor(async () => !(await has(page, N.id)))
  await sleep(300)
  check('고른 카드를 닫으면 아무 카드도 안 고름', (await selectedIds(page)).length === 0, await sel())
  const left = (await itemIds(page)).filter((x) => x !== String(rootId))
  check('닫은 카드는 모아 보기 목록 번호에서도 빠짐(남은 5장, 번호 1~5)', left.length === 5 && fmt(await page.$$eval(`${S(rootId)} button:not([data-tab])`, (bs) => bs.map((x) => x.querySelector('span')?.textContent ?? ''))) === fmt(['1', '2', '3', '4', '5']), fmt(left))
  // 고른 카드가 없을 때의 화살표(약속 밖: 화면 가운데에서 출발)
  await alt('ArrowRight')
  const afterNone = await selectedIds(page)
  check('고른 카드가 없을 때 Alt+→ = 화면 가운데에서 오른쪽 카드를 고름', afterNone.length === 1, fmt(afterNone), true)
  await ctx.close()
}

// 7. 신호
async function gSignal() {
  const A = fx.A
  const hash = await newBoard(A, '신호')
  await parkRoot(A, hash, 3000, 3000)
  const X = await putCard(A, hash, 'folder', { x: 96, y: 96, w: 320, h: 208 })
  const Y = await putCard(A, hash, 'folder', { x: 496, y: 96, w: 320, h: 208 })
  const ctx = await newCtx()
  const p1 = await newPage(ctx, 'sig-1')
  const p2 = await newPage(ctx, 'sig-2')
  // p1 소켓을 중계하며 끊을 수 있게 함(서버 연결은 그대로 실제 supervisor)
  const ctl = { block: false, live: [] }
  await p1.routeWebSocket(/\/api\/subscribe/, (ws) => {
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
  await loginUI(p1, 'f2chk-a')
  await gotoBoard(p1, hash, '0,0,1', 3)
  await gotoBoard(p2, hash, '0,0,1', 3)
  const tab = (p) => p.evaluate(() => sessionStorage.getItem('nexus.tabId'))
  const [t1, t2] = [await tab(p1), await tab(p2)]
  check('두 탭의 탭 id 가 서로 다름', !!t1 && !!t2 && t1 !== t2, `${t1} / ${t2}`)
  const atWorld = (p, id, x, y) => waitFor(async () => { const b = await box(p, id); return !!b && near(b.x, x, 2) && near(b.y, y, 2) }, 5000)

  // 다른 탭에서 옮기기
  const hp = await headPoint(p2, X.id)
  await dragMouse(p2, hp, { x: hp.x + 64, y: hp.y + 48 })
  const moved = await waitFor(async () => { const c = (await getCard(A, X.id)).body; return c.x !== 96 || c.y !== 96 ? c : false }, 4000)
  check('다른 탭에서 옮기면 서버에 저장', !!moved, fmt(moved && [moved.x, moved.y]))
  check('같은 계정 첫 탭에 반영(옮기기)', !!moved && (await atWorld(p1, X.id, moved.x, moved.y)), `${fmt(await box(p1, X.id))} / ${moved?.x},${moved?.y}`)
  // 크기 조절도
  const b2 = await box(p2, Y.id)
  await dragMouse(p2, { x: b2.x + b2.width + 5, y: b2.y + b2.height + 5 }, { x: b2.x + b2.width + 5 + 64, y: b2.y + b2.height + 5 + 32 })
  const resized = await waitFor(async () => { const c = (await getCard(A, Y.id)).body; return c.w !== 320 || c.h !== 208 ? c : false }, 4000)
  check('같은 계정 첫 탭에 반영(크기 조절)', !!resized && (await waitFor(async () => { const b = await box(p1, Y.id); return !!b && near(b.width, resized.w, 2) && near(b.height, resized.h, 2) }, 5000)), fmt(resized && [resized.w, resized.h]))

  // 열기(UI에 여는 길이 아직 없어 API) — 다른 탭 없이 API로 연 카드가 양쪽에 뜸
  const Z = await openCard(A, hash, { ...KIND_BODY('folder', { nodeId: fx.f[1] }), at: { x: 900, y: 96 } })
  check('API로 연 카드가 두 탭 모두에 뜸', await waitFor(async () => (await has(p1, Z.id)) && (await has(p2, Z.id)), 5000))
  // 두 번째 탭이 자기 탭 id 를 달고 연 카드(UI에 여는 길이 아직 없어 그 탭에서 직접 요청): 첫 탭은 보고, 보낸 탭은 응답으로 받으니 신호를 건너뜀
  const opened = await p2.evaluate(async ([h, body]) => {
    const r = await fetch(`/api/boards/${h}/cards`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
    return r.json()
  }, [hash, { ...KIND_BODY('folder', { nodeId: fx.f[2] }), at: { x: 900, y: 600 } }])
  check('두 번째 탭이 연 카드가 첫 탭에 뜸(탭 id 를 단 요청)', !!opened?.id && (await waitFor(async () => await has(p1, opened.id), 5000)), fmt(opened && opened.id))
  check('그 카드는 보낸 탭(응답이 없던 탭)에는 신호로 안 옴 — 보낸 탭은 응답으로 받는 것이 약속(S1 "내 탭이면 건너뜀")', !(await has(p2, opened.id)), '', true)
  await A.must('DELETE', `/cards/${opened.id}`)
  // 다른 탭에서 닫기
  await p2.locator(`${S(Y.id)} button[aria-label="닫기"]`).click()
  check('다른 탭에서 닫으면 첫 탭에서도 사라짐', await waitFor(async () => !(await has(p1, Y.id)), 5000))
  // API로 옮기기·닫기
  await patchCard(A, Z.id, { x: 900, y: 400 })
  check('API로 옮기면 두 탭에 반영', await atWorld(p1, Z.id, 900, 400) && (await atWorld(p2, Z.id, 900, 400)))
  await A.must('DELETE', `/cards/${Z.id}`)
  check('API로 닫으면 두 탭에서 사라짐', await waitFor(async () => !(await has(p1, Z.id)) && !(await has(p2, Z.id)), 5000))

  // 소켓을 끊은 사이 바뀐 것이 다시 붙은 뒤 반영
  ctl.block = true
  await cut()
  const W = await openCard(A, hash, { ...KIND_BODY('folder', { nodeId: fx.f[2] }), at: { x: 900, y: 96 } })
  await patchCard(A, X.id, { x: 480, y: 480 })
  const closedAt = Date.now()
  check('(통제) 끊기지 않은 탭 2 에는 바로 뜸', await waitFor(async () => await has(p2, W.id), 5000))
  await sleep(1200)
  check('소켓이 끊긴 탭 1 에는 아직 안 보임(끊긴 상태가 맞음)', !(await has(p1, W.id)))
  ctl.block = false
  const reflected = await waitFor(async () => (await has(p1, W.id)) && (await atWorld(p1, X.id, 480, 480)), 25000, 250)
  check('다시 붙으면 끊긴 사이 바뀐 것(열기·옮기기)이 반영', !!reflected, `경과 ${Math.round((Date.now() - closedAt) / 100) / 10}초`)
  info(`끊은 뒤 반영까지 ${Math.round((Date.now() - closedAt) / 100) / 10}초(재연결 대기 포함)`)

  // 브라우저 오프라인 전환(탭 둘 모두): 그 사이 API로 바꾸고 온라인으로 돌리면 둘 다 반영
  await ctx.setOffline(true)
  await sleep(300)
  const Wb = await openCard(A, hash, { ...KIND_BODY('folder', { nodeId: fx.f[0] }), at: { x: 900, y: 600 } })
  await patchCard(A, X.id, { x: 640, y: 480 })
  await sleep(1500)
  const during = [await has(p1, Wb.id), await has(p2, Wb.id)]
  await ctx.setOffline(false)
  const onlineAt = Date.now()
  const back = await waitFor(async () => (await has(p1, Wb.id)) && (await has(p2, Wb.id)) && (await atWorld(p1, X.id, 640, 480)) && (await atWorld(p2, X.id, 640, 480)), 25000, 250)
  check('오프라인 전환 뒤 온라인으로 돌아오면 그 사이 바뀐 것이 두 탭에 반영', !!back, `오프라인 동안 새 카드가 보였나 = ${fmt(during)}`)
  info(`오프라인 에뮬레이션 동안 새 카드 보임 = ${fmt(during)}(true면 에뮬레이션이 열린 소켓을 못 끊음), 온라인 복귀 뒤 ${Math.round((Date.now() - onlineAt) / 100) / 10}초`)
  await ctx.close()
}

// 8. 방문자(두 계정)
async function gVisitor() {
  const A = fx.A, B = fx.B, C = fx.C
  const hash = await newBoard(A, '방문')
  await parkRoot(A, hash, 5000, 5000)
  const z = await A.must('POST', `/boards/${hash}/zones`, { name: '공유', x: 0, y: 0, w: 1400, h: 900 })
  const K1 = await putCard(A, hash, 'folder', { x: 64, y: 64, w: 400, h: 304, nodeId: fx.f[0] })
  const K2 = await putCard(A, hash, 'folder', { x: 608, y: 64, w: 400, h: 304, nodeId: fx.f[1] })
  const K3 = await putCard(A, hash, 'folder', { x: 1808, y: 64, w: 400, h: 304, nodeId: fx.f[2] })
  const zread = (await readBoard(A, hash)).cards
  check('(준비) 구역 안 카드 2장 = 구역에 속함, 밖 카드 = 속하지 않음', zread.find((c) => c.id === K1.id).zoneId === z.id && zread.find((c) => c.id === K2.id).zoneId === z.id && zread.find((c) => c.id === K3.id).zoneId === null)

  const cB = await newCtx(), cC = await newCtx()
  const pB = await newPage(cB, 'vis-B'), pC = await newPage(cC, 'vis-C')
  await Promise.all([loginUI(pB, 'f2chk-b'), loginUI(pC, 'f2chk-c')])
  const sharedHeader = (p) => p.getByText('나를 넣은 탁자')
  const openMenu = async (p) => { await p.getByRole('button', { name: '탁자 고르기' }).click(); await sleep(250) }
  const closeMenu = async (p) => { await p.keyboard.press('Escape'); await sleep(250) }
  await openMenu(pB)
  check('(처음) 나를 넣은 탁자가 없으면 메뉴에 그 절이 없음', (await sharedHeader(pB).count()) === 0)
  await closeMenu(pB)

  // 주인이 B(조작 20)·C(보기 10)를 구역에 넣음 -> 두 사람 화면 메뉴에 "나를 넣은 탁자"
  await A.must('PUT', `/zones/${z.id}/members`, { members: [{ userId: B.uid, level: 20 }, { userId: C.uid, level: 10 }] })
  async function sharedItem(p, who) {
    await openMenu(p)
    let ok = await waitFor(async () => (await sharedHeader(p).count()) > 0, 6000)
    let viaReload = false
    if (!ok) {
      await closeMenu(p)
      await p.reload()
      await p.waitForSelector('[data-board-host]')
      await openMenu(p)
      ok = await waitFor(async () => (await sharedHeader(p).count()) > 0, 4000)
      viaReload = ok
    }
    check(`${who} 화면 메뉴 "나를 넣은 탁자"에 보임(새로고침 없이)`, ok && !viaReload, viaReload ? '새로고침해야만 보임(신호로는 안 옴)' : '')
    const item = p.getByRole('menuitem', { name: /방문/ })
    check(`${who} 메뉴 항목에 탁자 이름과 주인 닉네임`, (await item.count()) === 1 && (await item.innerText()).includes('f2chk-a'), (await item.allInnerTexts()).join('|'))
    return item
  }
  const itemB = await sharedItem(pB, 'B(조작)')
  await itemB.click()
  const itemC = await sharedItem(pC, 'C(보기)')
  await itemC.click()
  await Promise.all([pB, pC].map((p) => waitFor(async () => new URL(p.url()).pathname === `/b/${hash}` && (await p.locator('[data-board-item]').count()) > 0, 8000)))
  await sleep(600)
  const want = fmt([String(K1.id), String(K2.id)].sort())
  const idsB = fmt((await itemIds(pB)).sort()), idsC = fmt((await itemIds(pC)).sort())
  check('B가 열면 자기 구역의 카드(2장)만 보임', idsB === want, idsB)
  check('C가 열면 자기 구역의 카드(2장)만 보임(모아 보기·구역 밖 카드 없음)', idsC === want, idsC)
  check('방문한 탁자 알약에 주인 닉네임', (await pB.getByRole('button', { name: '탁자 고르기' }).innerText()).includes('f2chk-a'))

  await shot(pC, 'f2-visitor.png')
  // C(보기): 못 옮기고, 크기 손잡이 없고, 닫기 없음
  const c0 = (await getCard(A, K1.id)).body
  const hpC = await headPoint(pC, K1.id)
  const kC0 = await camOf(pC)
  await dragMouse(pC, hpC, { x: hpC.x + 80, y: hpC.y + 64 })
  await sleep(900)
  const kC1 = await settleCam(pC)
  info(`C(보기)가 머리 띠를 끌면 카드 대신 카메라가 움직임(tx ${Math.round(kC1.tx - kC0.tx)}, ty ${Math.round(kC1.ty - kC0.ty)})`)
  const c1 = (await getCard(A, K1.id)).body
  check('C(보기)는 머리 띠로 못 옮김(서버 값 그대로)', c1.x === c0.x && c1.y === c0.y, `${c0.x},${c0.y} -> ${c1.x},${c1.y}`)
  const bC = await box(pC, K1.id)
  check('C(보기)는 크기 손잡이 자리가 아예 없음', (await pC.locator('[data-board-resize]').count()) === 0)
  await dragMouse(pC, { x: bC.x + bC.width + 5, y: bC.y + bC.height + 5 }, { x: bC.x + bC.width + 65, y: bC.y + bC.height + 45 })
  await sleep(700)
  const c2 = (await getCard(A, K1.id)).body
  check('C(보기)가 모서리를 끌어도 크기 그대로', c2.w === c0.w && c2.h === c0.h, `${c0.w}x${c0.h} -> ${c2.w}x${c2.h}`)
  check('C(보기)는 닫기 버튼 없음', (await pC.locator('button[aria-label="닫기"]').count()) === 0)

  // B(조작): 옮김·크기 가능, 닫기 버튼 있음
  check('B(조작)는 크기 손잡이가 있음', (await pB.locator('[data-board-resize]').count()) === 16)
  check('B(조작)는 닫기 버튼이 있음', (await pB.locator('button[aria-label="닫기"]').count()) === 2)
  const k2 = (await getCard(A, K2.id)).body
  const hpB = await headPoint(pB, K2.id)
  await dragMouse(pB, hpB, { x: hpB.x + 48, y: hpB.y + 32 })
  const movedB = await waitFor(async () => { const c = (await getCard(A, K2.id)).body; return c.x !== k2.x || c.y !== k2.y ? c : false }, 5000)
  check('B(조작)는 머리 띠로 옮김(서버에 저장, 16 배수)', !!movedB && movedB.x % GRID === 0 && movedB.y % GRID === 0, fmt(movedB && [movedB.x, movedB.y]))
  check('B가 옮긴 것이 C 화면에 반영', !!movedB && (await waitFor(async () => { const b = await box(pC, K2.id); const k = await camOf(pC); return !!b && near(b.x, movedB.x * k.s + k.tx, 2) }, 5000)))
  check('B가 옮긴 카드는 구역 안에 그대로(구역 id 유지)', !!movedB && movedB.zoneId === z.id)

  // 주인이 카드를 구역 밖으로 -> B·C 화면에서 사라짐
  await patchCard(A, K1.id, { x: 1900, y: 64 })
  check('A가 카드를 구역 밖으로 옮기면 B 화면에서 사라짐', await waitFor(async () => !(await has(pB, K1.id)), 6000))
  check('같은 카드가 C 화면에서도 사라짐', await waitFor(async () => !(await has(pC, K1.id)), 6000))
  check('구역 안에 남은 카드는 그대로', (await has(pB, K2.id)) && (await has(pC, K2.id)))

  // 주인이 B를 뺌 -> B 화면 "찾을 수 없음", C는 그대로
  await A.must('PUT', `/zones/${z.id}/members`, { members: [{ userId: C.uid, level: 10 }] })
  check('A가 B를 빼면 B 화면이 "탁자를 찾을 수 없습니다"', await waitFor(async () => (await pB.getByText('탁자를 찾을 수 없습니다').count()) > 0, 8000))
  check('B 화면에 카드가 남지 않음', (await pB.locator('[data-board-item]').count()) === 0)
  check('C는 영향 없음(카드 그대로)', (await has(pC, K2.id)))
  await pB.getByRole('button', { name: '내 기본 탁자로' }).click()
  await waitFor(async () => new URL(pB.url()).pathname === '/')
  await openMenu(pB)
  check('B 메뉴에서 "나를 넣은 탁자"가 사라짐', await waitFor(async () => (await sharedHeader(pB).count()) === 0, 5000))
  await closeMenu(pB)
  await Promise.all([cB.close(), cC.close()])
}

// 8b. 카드 이름(이름-Q1(누가)~이름-Q5(어떻게): 주인이 머리 띠 제목을 두 번 누르면 입력칸, 방문자는 못 고침)
async function gName() {
  const A = fx.A, B = fx.B, C = fx.C
  const hash = await newBoard(A, '이름')
  const root = await rootOf(A, hash)
  await patchCard(A, root.id, { x: 608, y: 432, w: 480, h: 320 })
  const z = await A.must('POST', `/boards/${hash}/zones`, { name: '공유', x: 0, y: 0, w: 1200, h: 400 })
  const C1 = await putCard(A, hash, 'folder', { x: 64, y: 64, w: 480, h: 304, nodeId: fx.f[0] })
  const C2 = await putCard(A, hash, 'folder', { x: 608, y: 64, w: 480, h: 304, nodeId: fx.f[1] })
  const C3 = await putCard(A, hash, 'device', { x: 64, y: 432, w: 480, h: 304 })
  await A.must('PUT', `/zones/${z.id}/members`, { members: [{ userId: B.uid, level: 20 }, { userId: C.uid, level: 10 }] })
  const auto1 = 'f2-folder-1', auto2 = 'f2-folder-2' // F4부터 폴더 카드 자동 제목 = 폴더 이름

  const title = (p, id) => p.locator(`${S(id)} [data-card-title]`).first()
  const titleText = (p, id) => title(p, id).locator('b').innerText({ timeout: 1500 }).catch(() => null)
  const titleIs = (p, id, text, ms = 4000) => waitFor(async () => (await titleText(p, id)) === text, ms)
  const tip = (p, id) => title(p, id).getAttribute('title', { timeout: 1500 }).catch(() => null)
  const input = (p, id) => p.locator(`${S(id)} [data-card-name] input`)
  const inputCount = (p, id) => input(p, id).count()
  const dbl = async (p, pt) => { await p.mouse.click(pt.x, pt.y); await sleep(80); await p.mouse.click(pt.x, pt.y) }
  const center = async (loc) => { const b = await loc.boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 } }
  const dblTitle = async (p, id) => { await dbl(p, await center(title(p, id))); return waitFor(async () => (await inputCount(p, id)) === 1, 3000) }
  const nameOf = async (id) => (await getCard(A, id)).body?.name
  const nameIs = (id, v, ms = 4000) => waitFor(async () => (await nameOf(id)) === v, ms)
  const sel = async (p) => fmt(await selectedIds(p))
  const sameCam = (a, b) => near(a.s, b.s, 0.001) && near(a.tx, b.tx, 0.6) && near(a.ty, b.ty, 0.6)
  const puts = []

  const ctxA = await newCtx()
  const pA = await newPage(ctxA, 'name-A')
  pA.on('request', (r) => { if (r.method() === 'PUT' && /\/api\/cards\/\d+\/name$/.test(r.url())) puts.push(r.postData()) })
  await loginUI(pA, 'f2chk-a')
  await gotoBoard(pA, hash, '0,0,1', 4)

  // ---- 처음 모습 ----
  check('이름 없는 폴더 카드 제목 = 자동 제목', (await titleText(pA, C1.id)) === auto1, await titleText(pA, C1.id))
  check('이름 없는 장비 카드 제목 = 자동 제목(장비 이름 글자가 들어 있음)', ((await titleText(pA, C3.id)) ?? '').includes(MAIN), await titleText(pA, C3.id))
  const t0 = (await tip(pA, C1.id)) ?? ''
  check('주인 화면 제목 툴팁에 "두 번 눌러 이름 바꾸기"', t0.includes('두 번 눌러 이름 바꾸기'), t0)
  check('이름이 없으면 툴팁에 "자동 제목:"이 없음', !t0.includes('자동 제목:'), t0, true)
  check('제목은 글자 폭만 차지(머리 띠보다 훨씬 좁음 = 빈 자리가 있음)', (await title(pA, C1.id).boundingBox()).width < (await headBox(pA, C1.id)).width * 0.5, fmt([await title(pA, C1.id).boundingBox(), await headBox(pA, C1.id)].map((b) => Math.round(b.width))))

  // ---- 두 번 눌러 이름 붙이기(Enter로 저장) ----
  check('제목을 두 번 누르면 이름 입력칸이 뜸', await dblTitle(pA, C1.id), `입력칸 ${await inputCount(pA, C1.id)}개`)
  const inp = input(pA, C1.id)
  check('입력칸에 바로 포커스가 있음', await inp.evaluate((e) => e === document.activeElement), '')
  check('이름 없는 카드의 입력칸은 비어 있고, 안내 글자(placeholder) = 자동 제목', (await inp.inputValue()) === '' && (await inp.getAttribute('placeholder')) === auto1, `${await inp.inputValue()} / ${await inp.getAttribute('placeholder')}`)
  await shot(pA, 'f2-name.png')
  await pA.keyboard.type('서류 Doc1')
  check('입력칸에 친 글자가 들어감(한글·영문·숫자)', (await inp.inputValue()) === '서류 Doc1', await inp.inputValue())
  const p0 = puts.length
  await pA.keyboard.press('Enter')
  check('Enter = 입력칸이 닫히고 제목이 새 이름으로 바뀜', (await waitFor(async () => (await inputCount(pA, C1.id)) === 0, 3000)) && (await titleIs(pA, C1.id, '서류 Doc1')), `${await inputCount(pA, C1.id)} / ${await titleText(pA, C1.id)}`)
  check('Enter = 서버에 이름이 저장됨(PUT 한 번)', (await nameIs(C1.id, '서류 Doc1')) && puts.length === p0 + 1, `서버 ${await nameOf(C1.id)} · PUT ${puts.length - p0}번`)
  const t1 = (await tip(pA, C1.id)) ?? ''
  check('이름이 있으면 툴팁에 "자동 제목: 폴더 …"', t1.includes(`자동 제목: ${auto1}`), t1)
  check('이름 옆 작은 글자(sub)는 그대로 — 폴더 카드는 원래 없음', (await title(pA, C1.id).locator('span').count()) === 0, '', true)
  check('다른 카드(C2)의 제목은 그대로', (await titleText(pA, C2.id)) === auto2, await titleText(pA, C2.id))
  await gotoBoard(pA, hash, '0,0,1', 4)
  check('새로고침 뒤에도 이름이 남음', (await titleText(pA, C1.id)) === '서류 Doc1', await titleText(pA, C1.id))
  // 장비 카드도 같은 방식(종류가 달라도 이름이 제목으로)
  check('장비 카드도 제목을 두 번 누르면 입력칸', await dblTitle(pA, C3.id), '')
  await pA.keyboard.type('장비 이름')
  await pA.keyboard.press('Enter')
  check('장비 카드 이름이 제목으로 · 서버에 저장 · 자동 제목은 툴팁으로', (await titleIs(pA, C3.id, '장비 이름')) && (await nameIs(C3.id, '장비 이름')) && ((await tip(pA, C3.id)) ?? '').includes('자동 제목:'), `${await titleText(pA, C3.id)} / ${await tip(pA, C3.id)}`)
  check('장비 카드 이름 옆의 작은 글자(경로)는 그대로 남음', ((await title(pA, C3.id).locator('span').innerText({ timeout: 1500 }).catch(() => '')) ?? '').length > 0, '')

  // ---- 고치기: 처음에 글자 전체가 선택됨 · Esc = 취소 ----
  await dblTitle(pA, C1.id)
  const sSel = await inp.evaluate((e) => [e.selectionStart, e.selectionEnd, e.value.length])
  check('이름이 있는 카드의 입력칸은 처음에 글자 전체가 선택됨', sSel[0] === 0 && sSel[1] === sSel[2] && sSel[2] === '서류 Doc1'.length, fmt(sSel))
  const pEsc = puts.length
  await pA.keyboard.type('취소될 글자')
  await pA.keyboard.press('Escape')
  check('Esc = 입력칸이 닫히고 제목은 그대로', (await waitFor(async () => (await inputCount(pA, C1.id)) === 0, 3000)) && (await titleText(pA, C1.id)) === '서류 Doc1', `${await inputCount(pA, C1.id)} / ${await titleText(pA, C1.id)}`)
  await sleep(500)
  check('Esc = 서버에 아무것도 안 보냄(PUT 없음) · 이름 그대로', puts.length === pEsc && (await nameOf(C1.id)) === '서류 Doc1', `PUT ${puts.length - pEsc}번 / ${await nameOf(C1.id)}`)

  // ---- 입력 중 키가 탁자 단축키로 새지 않음 ----
  await dblTitle(pA, C1.id)
  const selBefore = await sel(pA), camBefore = await camOf(pA)
  const leaks = []
  for (const k of ['Control+Alt+ArrowRight', 'Control+Alt+ArrowDown', 'Control+Alt+ArrowLeft', 'Control+Alt+ArrowUp', 'Control+Alt+Digit2', 'Control+Alt+Digit3', 'Control+Alt+Digit1', 'Alt+ArrowRight', 'Alt+ArrowDown']) {
    await pA.keyboard.press(k)
    await sleep(250)
    const s = await sel(pA)
    const kc = await settleCam(pA)
    if (s !== selBefore || !sameCam(kc, camBefore)) leaks.push(`${k}: 고른 카드 ${selBefore} -> ${s}, 카메라 ${fmt(camBefore)} -> ${fmt(kc)}`)
  }
  check('입력칸에서 빠른 Alt+화살표·Ctrl+Alt+화살표·숫자를 눌러도 고른 카드·카메라가 안 바뀜(탁자 키로 안 샘)', leaks.length === 0, leaks.slice(0, 2).join(' | '))
  check('그 키들을 누른 뒤에도 입력칸이 열려 있고 글자가 그대로', (await inputCount(pA, C1.id)) === 1 && (await inp.inputValue()) === '서류 Doc1', `${await inputCount(pA, C1.id)} / ${await inp.inputValue()}`)
  // 터미널이 아닌 입력칸 안의 Alt(0.25초)+→(간이 카드 고르기 모양) = 탁자가 안 받음(12-09)
  await altKey(pA, 'ArrowRight')
  await sleep(300)
  const kAlt = await settleCam(pA)
  check('이름 입력칸에서 Alt(0.25초)+→ = 탁자가 안 받음(고른 카드·카메라 그대로)', (await sel(pA)) === selBefore && sameCam(kAlt, camBefore), `고른 카드 ${selBefore} -> ${await sel(pA)}, 카메라 ${fmt(camBefore)} -> ${fmt(kAlt)}`)
  check('Alt(0.25초)+→ 뒤에도 입력칸이 열려 있고 글자가 그대로', (await inputCount(pA, C1.id)) === 1 && (await inp.inputValue()) === '서류 Doc1', `${await inputCount(pA, C1.id)}개`)
  if ((await inputCount(pA, C1.id)) !== 1) await dblTitle(pA, C1.id)
  await pA.keyboard.press('Control+a')
  await pA.keyboard.type('a1b2 c3')
  check('입력칸에서는 숫자·공백·글자가 그냥 글자로 들어감(단축키가 아님)', (await inp.inputValue()) === 'a1b2 c3', await inp.inputValue())
  await pA.keyboard.press('Escape')
  await waitFor(async () => (await inputCount(pA, C1.id)) === 0, 3000)
  check('(대조) 입력이 끝난 뒤에는 Alt(0.25초)+→ 가 다시 탁자 키로 돌아옴(카드를 고름)', await (async () => { const p = await bodyPoint(pA, C1.id); await pA.mouse.click(p.x, p.y); await waitFor(async () => (await sel(pA)) === fmt([String(C1.id)])); await altKey(pA, 'ArrowRight'); await sleep(300); return (await sel(pA)) === fmt([String(C2.id)]) })(), await sel(pA))

  // ---- 바깥 누름 = 저장 · 같은 값 = 보내지 않음 · 64자 제한 ----
  await dblTitle(pA, C1.id)
  await pA.keyboard.type('바깥 누름')
  await pA.mouse.click(1240, 780) // 카드 없는 빈 바닥
  check('바깥을 누르면 입력칸이 닫히고 저장됨', (await waitFor(async () => (await inputCount(pA, C1.id)) === 0, 3000)) && (await titleIs(pA, C1.id, '바깥 누름')) && (await nameIs(C1.id, '바깥 누름')), `${await titleText(pA, C1.id)} / ${await nameOf(C1.id)}`)
  await dblTitle(pA, C1.id)
  const pSame = puts.length
  await pA.keyboard.press('Enter')
  await waitFor(async () => (await inputCount(pA, C1.id)) === 0, 3000)
  await sleep(400)
  check('고치지 않고 Enter = 닫히기만 하고 서버에 안 보냄', puts.length === pSame && (await titleText(pA, C1.id)) === '바깥 누름', `PUT ${puts.length - pSame}번`, true)
  await dblTitle(pA, C1.id)
  await pA.keyboard.press('Control+a')
  await pA.keyboard.type('가'.repeat(70))
  check('입력칸은 64자까지만 받음(70자를 쳐도 64자)', (await inp.inputValue()).length === 64, String((await inp.inputValue()).length), true)
  await pA.keyboard.press('Escape')
  await waitFor(async () => (await inputCount(pA, C1.id)) === 0, 3000)

  // ---- 비우고 Enter = 자동 제목으로 ----
  await dblTitle(pA, C1.id)
  await pA.keyboard.press('Backspace') // 처음에 전체가 선택돼 있으니 한 번에 비워짐
  check('전체가 선택돼 있어 Backspace 한 번에 입력칸이 빔', (await inp.inputValue()) === '', await inp.inputValue())
  await pA.keyboard.press('Enter')
  check('비우고 Enter = 제목이 자동 제목으로 돌아옴', await titleIs(pA, C1.id, auto1), await titleText(pA, C1.id))
  check('비우고 Enter = 서버 이름이 null', await nameIs(C1.id, null), String(await nameOf(C1.id)))
  check('자동 제목으로 돌아오면 툴팁에서 "자동 제목:"이 사라짐', !(((await tip(pA, C1.id)) ?? '')).includes('자동 제목:'), await tip(pA, C1.id), true)

  // ---- 머리 띠 빈 자리 두 번 누르기 = 카메라가 그 카드로(HD1) ----
  await gotoBoard(pA, hash, '0,0,0.6', 4)
  const tb = await title(pA, C2.id).boundingBox(), xb = await pA.locator(`${S(C2.id)} [data-act="close"]`).boundingBox(), hb = await headBox(pA, C2.id)
  const gap = { x: (tb.x + tb.width + xb.x) / 2, y: hb.y + hb.height / 2 }
  check('(준비) 제목 끝과 닫기 버튼 사이에 빈 자리가 있음', xb.x - (tb.x + tb.width) >= 16, `빈 폭 ${Math.round(xb.x - (tb.x + tb.width))}px`)
  await dbl(pA, gap)
  const kBlank = await fitCardCam(pA, C2.id)
  const cbl = await box(pA, C2.id)
  check('머리 띠 빈 자리 두 번 누름 = 그 카드를 50%(안 들어가면 줄여서) 화면 가운데(HD1)', !!kBlank, `s=${(await camOf(pA))?.s} 카드 ${boxFmt(cbl)} ${fmt(await fitCard(pA, C2.id))}`)
  check('빈 자리 두 번 누름은 이름 입력칸을 안 띄움', (await inputCount(pA, C2.id)) === 0, `${await inputCount(pA, C2.id)}개`)
  // 같은 배율 0.6에서 제목 글자를 두 번 누르면 이름 고치기 — 카메라는 그대로
  await gotoBoard(pA, hash, '0,0,0.6', 4)
  const kT0 = await camOf(pA)
  const opened = await dblTitle(pA, C2.id)
  const kT1 = await settleCam(pA)
  check('제목 글자 두 번 누름 = 입력칸(카드 가운데로 가지 않음 = 카메라 그대로)', opened && sameCam(kT0, kT1), `${opened} ${fmt(kT0)} -> ${fmt(kT1)}`)
  await pA.keyboard.press('Escape')
  await waitFor(async () => (await inputCount(pA, C2.id)) === 0, 3000)

  // ---- 같은 계정 다른 탭: 신호로 바로 바뀜 ----
  await gotoBoard(pA, hash, '0,0,1', 4)
  const pA2 = await newPage(ctxA, 'name-A2')
  await gotoBoard(pA2, hash, '0,0,1', 4)
  await dblTitle(pA, C2.id)
  await pA.keyboard.type('탭1이 붙임')
  await pA.keyboard.press('Enter')
  check('이 탭에서 이름을 붙이면 다른 탭 제목이 새로고침 없이 바뀜', await titleIs(pA2, C2.id, '탭1이 붙임', 6000), await titleText(pA2, C2.id))
  const patchedRev = (await getCard(A, C2.id)).body.rev
  await A.must('PUT', `/cards/${C2.id}/name`, { name: 'API로 바꿈' })
  check('API로 이름을 바꾸면 두 탭 모두 바뀜', (await titleIs(pA, C2.id, 'API로 바꿈', 6000)) && (await titleIs(pA2, C2.id, 'API로 바꿈', 6000)), `${await titleText(pA, C2.id)} / ${await titleText(pA2, C2.id)}`)
  check('(대조) 서버 rev가 이름을 바꿀 때마다 오름', (await getCard(A, C2.id)).body.rev > patchedRev, '', true)
  await A.must('PUT', `/cards/${C2.id}/name`, { name: '' })
  check('API로 이름을 지우면 두 탭 모두 자동 제목으로', (await titleIs(pA, C2.id, auto2, 6000)) && (await titleIs(pA2, C2.id, auto2, 6000)), `${await titleText(pA, C2.id)} / ${await titleText(pA2, C2.id)}`)
  await dblTitle(pA2, C2.id)
  await pA2.keyboard.type('탭2가 붙임')
  await pA2.keyboard.press('Enter')
  check('반대로 다른 탭에서 붙인 이름도 이 탭에 바로 바뀜', await titleIs(pA, C2.id, '탭2가 붙임', 6000), await titleText(pA, C2.id))
  await pA2.close()

  // ---- 멀리 볼 때 이름표 · 모아 보기 목록 줄 ----
  await A.must('PUT', `/cards/${C1.id}/name`, { name: '이름표 확인' })
  await A.must('PUT', `/cards/${C2.id}/name`, { name: '' })
  await gotoBoard(pA, hash, '0,0,0.4', 4)
  const tagsTxt = (await pA.locator('[data-board-over] > *').allInnerTexts()).map((t) => t.trim())
  check('멀리 볼 때(40%) 이름표에 이름이 보임', tagsTxt.includes('이름표 확인'), fmt(tagsTxt))
  check('이름이 있는 카드의 이름표에는 자동 제목이 안 보이고, 이름 없는 카드는 자동 제목', !tagsTxt.includes(auto1) && tagsTxt.includes(auto2), fmt(tagsTxt))
  await shot(pA, 'f2-name-far.png')
  await gotoBoard(pA, hash, '0,0,1', 4)
  const lines = (await pA.locator(`${S(root.id)} button:not([data-tab])`).allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  check('모아 보기 목록 줄에 이름이 보임', lines.some((l) => l.endsWith('이름표 확인')), fmt(lines))
  check('이름이 있는 카드는 목록에 자동 제목이 안 나오고, 이름 없는 카드는 자동 제목', !lines.some((l) => l.endsWith(auto1)) && lines.some((l) => l.endsWith(auto2)), fmt(lines))
  check('장비 카드 이름도 목록 줄에', lines.some((l) => /(^|\s)장비 이름/.test(l)), fmt(lines))
  await A.must('PUT', `/cards/${root.id}/name`, { name: '내 모음' })
  check('모아 보기 카드도 이름이 제목(머리 띠)이 되고 툴팁에 자동 제목', (await titleIs(pA, root.id, '내 모음', 6000)) && ((await tip(pA, root.id)) ?? '').includes('자동 제목: 모아 보기'), `${await titleText(pA, root.id)} / ${await tip(pA, root.id)}`)
  await A.must('PUT', `/cards/${root.id}/name`, { name: '' })

  // ---- 방문자: 이름은 보이고 고칠 수는 없음 ----
  await A.must('PUT', `/cards/${C1.id}/name`, { name: '방문자에게도' })
  const cB = await newCtx(), cC = await newCtx()
  const pB = await newPage(cB, 'name-B'), pC = await newPage(cC, 'name-C')
  await Promise.all([loginUI(pB, 'f2chk-b'), loginUI(pC, 'f2chk-c')])
  for (const [who, p] of [['B(조작)', pB], ['C(보기)', pC]]) {
    await gotoBoard(p, hash, '0,0,0.6', 2)
    check(`${who}: 구역 안 카드 제목에 주인이 붙인 이름이 보임`, await titleIs(p, C1.id, '방문자에게도'), await titleText(p, C1.id))
    check(`${who}: 이름 없는 카드는 자동 제목`, (await titleText(p, C2.id)) === auto2, await titleText(p, C2.id))
    const tv = (await tip(p, C1.id)) ?? ''
    check(`${who}: 툴팁에 자동 제목은 있고 "두 번 눌러 이름 바꾸기"는 없음`, tv.includes(`자동 제목: ${auto1}`) && !tv.includes('두 번 눌러 이름 바꾸기'), tv)
    const k0 = await camOf(p)
    await dbl(p, await center(title(p, C1.id)))
    const kv = await fitCardCam(p, C1.id)
    const cv = await box(p, C1.id)
    check(`${who}: 제목을 두 번 눌러도 입력칸이 안 뜸`, (await inputCount(p, C1.id)) === 0 && (await p.locator('[data-card-name]').count()) === 0, `${await inputCount(p, C1.id)}개`)
    check(`${who}: 제목 두 번 누름 = 빈 자리처럼 카드 맞춤(HD1)`, !!kv, `s=${(await camOf(p))?.s} 시작 ${fmt(k0)} 카드 ${boxFmt(cv)} ${fmt(await fitCard(p, C1.id))}`)
  }
  await A.must('PUT', `/cards/${C1.id}/name`, { name: '신호로 바뀜' })
  check('주인이 이름을 바꾸면 방문자 B·C 화면 제목이 바로 바뀜', (await titleIs(pB, C1.id, '신호로 바뀜', 6000)) && (await titleIs(pC, C1.id, '신호로 바뀜', 6000)), `${await titleText(pB, C1.id)} / ${await titleText(pC, C1.id)}`)
  await A.must('PUT', `/cards/${C1.id}/name`, { name: '' })
  check('주인이 이름을 지우면 방문자 화면도 자동 제목으로', (await titleIs(pB, C1.id, auto1, 6000)) && (await titleIs(pC, C1.id, auto1, 6000)), `${await titleText(pB, C1.id)} / ${await titleText(pC, C1.id)}`)
  const vput = (await B.call('PUT', `/cards/${C1.id}/name`, { name: '침입' })).status // 브라우저가 아닌 API 호출(콘솔 오류를 안 남김)
  check('(대조) 방문자 B가 직접 PUT해도 403 · 이름 그대로', vput === 403 && (await nameOf(C1.id)) === null, `${vput} / ${await nameOf(C1.id)}`, true)
  await Promise.all([ctxA.close(), cB.close(), cC.close()])
}

// 9. 오류(모든 묶음이 끝난 뒤, 모은 콘솔 오류·5xx)
function gError(env) {
  const OKERR = [
    ['로그인 전 세션 401', (e) => e.url.endsWith('/api/users/session') && /\b401\b/.test(e.text)],
    ['404·403 카드 다시 읽기', (e) => /\/api\/cards\/\d+$/.test(e.url) && /\b(404|403)\b/.test(e.text)],
    ['404·403 탁자 읽기(없는 탁자·빠진 방문자)', (e) => /\/api\/boards\/[^/]+$/.test(e.url) && /\b(404|403)\b/.test(e.text)],
    ['방문자 카드가 구역 밖으로 나간 순간의 실행 목록 404', (e) => e.who?.startsWith('vis-') && /\/api\/nodes\/\d+\/runs$/.test(e.url) && /\b404\b/.test(e.text)],
    ['worker 없는 시험 장비 409(F4 장비·이미지 카드가 부름)', (e) => /\/api\/workers\//.test(e.url) && /\b409\b/.test(e.text)],
    ['시험이 일부러 끊은 소켓', (e) => e.who === 'sig-1' && /WebSocket/i.test(e.text)],
  ]
  const unexpected = [], skipped = {}
  for (const e of ERR) {
    const hit = OKERR.find(([, f]) => f(e))
    if (hit) skipped[hit[0]] = (skipped[hit[0]] ?? 0) + 1
    else unexpected.push(e)
  }
  check('콘솔 오류 없음', unexpected.length === 0, unexpected.slice(0, 5).map((e) => `[${e.group}/${e.who}] ${e.text.slice(0, 140)} ${e.url}`).join('\n    '))
  info('거른 콘솔 오류: ' + (Object.entries(skipped).map(([k, n]) => `${k} ${n}건`).join(', ') || '없음'))
  const five = [...FIVE, ...env.serverErrors]
  check('서버 5xx 없음(브라우저·시험 API 호출 모두)', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
}

// =============== 실행 ===============
const GROUPS = [
  ['open', '탁자 열기', gOpen],
  ['frame', '카드 틀', gFrame],
  ['move', '이동·크기', gMove],
  ['edge', '이음선', gEdge],
  ['cam', '카메라 도구', gCam],
  ['keys', '단축키', gKeys],
  ['signal', '신호', gSignal],
  ['visitor', '방문자', gVisitor],
  ['name', '카드 이름', gName],
]
const wanted = (k) => ONLY.length === 0 || ONLY.includes(k)

let env
const hard = setTimeout(async () => {
  console.log('시간 초과(6분) — 중단하고 정리')
  await env?.stop().catch(() => {})
  process.exit(2)
}, 6 * 60_000)
hard.unref()

try {
  env = await startEnv()
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (${WEB_URL}) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  const A = await env.makeUser('f2chk-a') // 첫 회원(관리자)
  // 이동 모드 키의 새 기본값 = 왼쪽 Shift(12-24). 이 시험은 왼쪽 Alt를 이동 모드 키로 씀
  await A.must('PUT', '/settings/moveKey', { value: 'AltLeft' })
  const B = await env.makeUser('f2chk-b')
  const C = await env.makeUser('f2chk-c')
  await A.must('POST', '/devices', { mainKey: MAIN })
  const dev = await mkNode(A, 'FOLDER', 'dev', { dev: MAIN })
  const f = []
  for (let i = 0; i < 3; i++) f.push(await mkNode(A, 'FOLDER', `f2-folder-${i + 1}`))
  fx = { A, B, C, dev, f }

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite 가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warmCtx = await newCtx()
  const warm = await warmCtx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await warm.waitForSelector('input[name=identification]')
  await sleep(500)
  await warmCtx.close()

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
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }
  GROUP = 'error'
  console.log('\n=== error (오류) ===')
  gError(env)
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite 가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(시험 흔들림 원인 후보)`)
} catch (e) {
  GROUP = 'setup'
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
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
console.log(`스크린샷: ${OUT}/f2-*.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
