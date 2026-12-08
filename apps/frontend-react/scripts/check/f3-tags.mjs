// 진단: 폰 핀치 중 이름표(NameTags)·디렉토리 카드·공유 구역이 깜빡이는 원인(CDP LayerTree + 래스터 추적) + 변형 비교(src는 안 고침, 페이지에 CSS·JS 주입).
// 환경 = f3-env(임시 DB + desk 5051 + 시험용 worker + vite 5062). f3-layers.mjs를 바탕으로 한 자체 완결 스크립트(f3-layers는 import하면 바로 실행돼서 공용 함수를 복사함)
// 실행: node scripts/check/f3-tags.mjs   결과: scripts/check/out/f3-tags/(run.log·result.json·shot-*.png)
// 환경변수: DEV=phone,pc RANGE=R1,R2,R3 VAR=T0,T1,... (골라 실행) PROBE=1(구성만 보고 끝) SHOTS=0(스크린샷 끔) TAG=결과 꼬리표 FLAGS="크롬 인자" DESK_BIN·WORKER_BIN KEEP=1
// 주의: headless(소프트웨어 래스터)는 흰 칸(타일 지연) 자체를 재현하지 않는다. 여기서 재는 것은 레이어 구성과 래스터 작업량
//
// [작업I 2차, 12-07] RELEASE=1 = "핀치를 놓는 순간" 묶음(기존 동작은 그대로, 결과 꼬리표 기본 release -> run-release.log·result-release.json·shot-release-*.png)
//   시나리오 SCEN=S1,S2,S3 (S1 0.6->1.2 / S2 0.7->0.35 / S3 0.35->0.45) × 변형 VAR=U0..U8 × 판 BOARD=zone|nozone|both(기본 both) × 기기 DEV
//   측정: 손가락을 뗀 순간(touchend, PC는 마지막 Ctrl+휠)을 0으로 -1000~+700ms 프레임(DrawFrame)별 래스터 작업 수·ms, 레이어 나무 변화, 카메라·점·이름표 시계열
//   Q8=0이면 "핀치 중 이름표 보이는지"(phone, 스크린샷 + getBoundingClientRect) 건너뜀
//
// [작업I 3차, 12-07] START=1 = "카메라 이동을 시작하는 순간" 묶음(터미널 카드 깜빡임). 결과 꼬리표 기본 start -> run-start.log·result-start.json·shot-start-*.png
//   시나리오 SCEN=P1,P2,P3,P4 (P1 한 손가락 끌기 / P2 핀치 1.0->1.5 + 멈춘 뒤 터미널 선명도 / P3 배율 칸 + 한 번 / P4 두 번 탭 끌기) × 변형 VAR=V0..V9 × 기기 DEV(phone 주, pc 대조)
//   측정: 첫 이동(첫 touchmove, PC는 첫 pointermove·휠, P3은 pointerup)을 0으로 -60~+320ms 프레임별 래스터(터미널 레이어 따로) + 레이어 생김·사라짐(터미널 따로), 같은 한 번 동작의 놓는 순간(0~600ms)도 같이 요약
import { chromium } from 'playwright-core'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, sleep } from './lib.mjs'
import { PW, WEB_URL, mkNode, startEnv } from './f3-env.mjs'

const DIR = join(OUT, 'f3-tags')
mkdirSync(DIR, { recursive: true })
const RELEASE = process.env.RELEASE === '1' // 작업I 2차: 놓는 순간 묶음(아래 "RELEASE=1" 절)
const START = process.env.START === '1' // 작업I 3차: 이동을 시작하는 순간 묶음(아래 "START=1" 절)
const TAG = process.env.TAG ? '-' + process.env.TAG : RELEASE ? '-release' : START ? '-start' : ''
const LOG = join(DIR, `run${TAG}.log`)
const JSON_OUT = join(DIR, `result${TAG}.json`)
const APPEND = process.env.APPEND === '1' // RELEASE를 여러 번에 나눠 돌릴 때: 로그·결과 JSON을 지우지 않고 이어 씀
if (!APPEND) writeFileSync(LOG, '')
const log = (...a) => {
  const s = a.join(' ')
  console.log(s)
  appendFileSync(LOG, s + '\n')
}
const pick = (name, all) => {
  const v = (process.env[name] ?? '').split(',').filter(Boolean)
  return v.length ? all.filter((x) => v.includes(x)) : all
}

// ---- 변형(원인 가르기용 주입, 그대로 쓸 고칠 안이 아님) ----
// body[data-mv] = 카메라가 움직이는 동안(world에 data-board-moving 속성이 있는 동안, 아래 WATCH가 붙임. 1차까지는 인라인 will-change로 판정했으나 2차(12-07)부터 will-change는 움직임과 무관, 12-08부터 터치 기기는 배율 0.75 미만에서 auto). 이름표 = WATCH가 data-diag="nametag"를 붙임
const MV = 'body[data-mv]'
const ZONE_PARTS = `${MV} [data-board-over] [data-zone-label], ${MV} [data-board-over] [data-zone-handle], ${MV} [data-board-over] [data-zone-split]`
const TAGS_ALWAYS_OFF = '[data-diag="nametag"] { display: none !important }'
const TAGS_OFF = `${MV} [data-diag="nametag"] { display: none !important }`
const ZONE_OFF = `${ZONE_PARTS} { display: none !important }`
const VARIANTS = {
  T0: { desc: '그대로' },
  T1: { css: TAGS_OFF, desc: '이름표 숨김(움직이는 동안만)' },
  T2: { fz: { tags: true }, desc: '이름표 transform 묶음(움직이는 동안 scale을 시작 배율 값으로)' },
  T3: { css: TAGS_ALWAYS_OFF, desc: '이름표 계속 없음(FAR 경계 없앰 흉내 1, DOM 생성·삭제는 남음). "계속 있음"은 R3 범위로 대조' },
  T4: { css: ZONE_OFF, desc: '구역 이름표·손잡이·경계선 숨김(움직이는 동안만)' },
  T5: { css: `${MV} [data-board-under] [data-zone] { display: none !important }`, desc: '구역 몸(ZoneUnder) 숨김(움직이는 동안만)' },
  T6: { css: TAGS_ALWAYS_OFF + '\n' + ZONE_OFF, fz: { tags: true }, desc: 'T2+T3+T4 함께' },
  T7: { fz: { zone: true }, desc: '[추가] 구역 이름표·손잡이 크기 묶음(--board-s를 시작 배율로, 움직이는 동안)' },
  T8: { fz: { tags: true, zone: true }, desc: '[추가] T2+T7(이름표·구역 표 크기를 모두 시작 배율로 묶음)' },
  T9: { css: `${MV} [data-board-over], ${MV} [data-board-under] { will-change: transform !important }`, desc: '[추가] 아래·위 층(under·over)에 will-change: transform(움직이는 동안만)' },
  T11: { css: `${MV} [data-board-host] > div > div[style*="radial-gradient"] { display: none !important }`, desc: '[추가] 배경 점 숨김(움직이는 동안만; 점 층은 배율마다 background-size·반지름이 바뀌어 전체가 다시 칠해짐)' },
  T12: { css: `${MV} [data-board-over], ${MV} [data-board-under] { will-change: transform !important }\n${MV} [data-board-host] > div > div[style*="radial-gradient"] { display: none !important }`, fz: { tags: true, zone: true }, desc: '[추가] T10+T11(층 올리기 + 크기 묶음 + 배경 점 숨김)' },
  T0r: { desc: '그대로(범위 끝에 한 번 더: 쌓임에 따른 흔들림 확인)' },
  T10: { css: `${MV} [data-board-over], ${MV} [data-board-under] { will-change: transform !important }`, fz: { tags: true, zone: true }, desc: '[추가] T8+T9' },
}
const ORDER = [...Object.keys(VARIANTS).filter((k) => k !== 'T0r' && k !== 'T11' && k !== 'T12'), 'T0r']
// 배율 범위(R3은 지시 밖 추가 대조: FAR 0.5를 안 넘어 이름표가 계속 보이는 채 배율만 바뀜)
const RANGES = {
  R1: { s0: 0.6, ratio: 2, desc: '0.6<->1.2 (이름표 안 보임)', vars: ORDER },
  R2: { s0: 0.35, ratio: 2, desc: '0.35<->0.7 (FAR 0.5 경계를 넘나듦)', vars: ORDER },
  R3: { s0: 0.3, ratio: 1.6, desc: '0.3<->0.48 (이름표 계속 보임)', vars: ['T0', 'T1', 'T2', 'T4', 'T7', 'T8', 'T9'] },
}
const DEVICES = {
  phone: { ctx: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  pc: { ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
}
const FOCAL = { x: 600, y: 700 } // 핀치 가운데에 오는 판 좌표(구역·폴더 카드 사이)
const HALF = 24 // 한 왕복 = 24걸음 확대 + 24걸음 축소(끝 = 처음 카메라)
const devKeys = pick('DEV', Object.keys(DEVICES))
const rangeKeys = pick('RANGE', Object.keys(RANGES))
const varFilter = (process.env.VAR ?? '').split(',').filter(Boolean)
const PROBE = process.env.PROBE === '1'
const SHOTS = process.env.SHOTS !== '0'

const result = { when: new Date().toISOString(), flags: process.env.FLAGS ?? '', gpu: {}, variants: Object.fromEntries(Object.entries(VARIANTS).map(([k, v]) => [k, v.desc])), ranges: RANGES, sigs: {}, comp: [], rows: [], shots: [], errors: [] }
let browser, env, runner, inst
const CTXS = []

async function waitFor(fn, ms = 5000, step = 100) {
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
const item = (id) => `[data-board-item="${id}"]`
const termSel = (uid) => `[data-term-uid="${uid}"]`
const camOf = (page) =>
  page.evaluate(() => {
    const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform)
    return { s: +m.a.toFixed(4), tx: Math.round(m.e), ty: Math.round(m.f) }
  })

// ---- 장면 ----
async function loginUI(page, name) {
  await page.goto(WEB_URL + '/login')
  await page.waitForSelector('input[name=identification]', { timeout: 30000 })
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await page.waitForSelector('[data-board-host]', { timeout: 15000 })
  await sleep(400)
}
// 판 하나: 터미널 1개(48,48 720x448) + 폴더(디렉토리) 카드 6개(3x2) + 공유 구역 1개(카드 4개를 덮음). 모아 보기 카드는 멀리 치움
// withZone = false면 공유 구역 없는 판(RELEASE 대조)
async function buildBoard(A, name, withZone = true) {
  const hash = (await A.must('POST', '/boards', { name })).hash
  const root = (await A.must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await A.must('PATCH', `/cards/${root.id}`, { x: -4000, y: -4000 })
  const i = inst.lastIndexOf('#')
  const path = `/workers/${encodeURIComponent(inst.slice(0, i))}/${encodeURIComponent(inst.slice(i + 1))}/exec`
  const body = { folderId: env.devFolder, cmd: '{WORKER_SHELL}', cwd: env.cwd, place: { hash, at: { x: 48, y: 48 } } }
  const r = await runner.evaluate(
    async ([path, body]) => {
      const r = await fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '' }, body: JSON.stringify(body) })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [path, body],
  )
  if (r.status !== 200) throw new Error(`셸 실행 실패 ${r.status}`)
  const run = { hash, uid: r.body.process.uid, id: r.body.card.id, dirs: [], zone: '' }
  await A.must('PATCH', `/cards/${run.id}`, { x: 48, y: 48, w: 720, h: 448 })
  const share = await mkNode(A, 'FOLDER', `tag-share-${name}`)
  for (const n of ['가', '나', '다']) await mkNode(A, 'FOLDER', n, { parent: share })
  for (const [x, y] of [[48, 560], [336, 560], [624, 560], [48, 768], [336, 768], [624, 768]]) {
    const c = await A.must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: share, at: { x, y } })
    await A.must('PATCH', `/cards/${c.id}`, { x, y, w: 256, h: 176 })
    run.dirs.push(c.id)
  }
  if (withZone) run.zone = (await A.must('POST', `/boards/${hash}/zones`, { name: '공유 구역', x: 320, y: 544, w: 640, h: 464 })).id
  return run
}
const termInfo = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    const box = document.querySelector(`[data-term-uid="${u}"]`)
    if (!t || !box) return null
    const b = t.buffer.active
    return { cols: t.cols, rows: t.rows, baseY: b.baseY, owner: box.dataset.termOwner }
  }, uid)

// 페이지 안에서 도는 감시(한 번 설치): 이름표 표식·생성/삭제 수·클래스 바뀜·새 스타일 규칙 수·리액트 커밋 수 + 움직이는 동안 표시(body[data-mv]) + 묶음(fz) 흉내
function watchInstall() {
  if (window.__tg) return
  const tg = (window.__tg = {
    added: 0, removed: 0, cls: 0, sty: 0, sample: [],
    reset() { this.added = this.removed = this.cls = this.sty = 0; this.sample = []; window.__commits = 0 },
    read() { return { added: this.added, removed: this.removed, cls: this.cls, sty: this.sty, sample: this.sample, commits: window.__commits || 0, tagsNow: document.querySelectorAll('[data-diag="nametag"]').length } },
  })
  const isTag = (el) => {
    if (el.nodeType !== 1) return false
    const cs = getComputedStyle(el)
    return cs.borderTopRightRadius === '999px' && cs.borderTopLeftRadius === '0px' && el.parentElement?.hasAttribute('data-board-over')
  }
  const over = document.querySelector('[data-board-over]')
  const world = document.querySelector('[data-board-world]')
  for (const c of over?.children ?? []) if (isTag(c)) c.setAttribute('data-diag', 'nametag')
  if (over) {
    new MutationObserver((recs) => {
      for (const r of recs) {
        for (const n of r.addedNodes) if (isTag(n)) (n.setAttribute('data-diag', 'nametag'), tg.added++)
        for (const n of r.removedNodes) if (n.nodeType === 1 && n.hasAttribute('data-diag')) tg.removed++
      }
    }).observe(over, { childList: true })
    new MutationObserver((recs) => {
      for (const r of recs) if (r.attributeName === 'class' && r.target.hasAttribute?.('data-diag')) tg.cls++
    }).observe(over, { attributes: true, subtree: true, attributeFilter: ['class'] })
  }
  new MutationObserver((recs) => {
    for (const r of recs) {
      tg.sty += r.addedNodes.length
      for (const n of r.addedNodes) if (tg.sample.length < 400) tg.sample.push((n.textContent || '').replace(/\d+(\.\d+)?/g, '#').slice(0, 110)) // 숫자를 #로 바꿔 같은 꼴끼리 묶음
    }
  }).observe(document.head, { childList: true })
  // 움직이는 동안 표시 + 묶음 흉내
  const st = document.createElement('style')
  st.id = '__fz'
  document.head.appendChild(st)
  const fz = (window.__fz = { tags: false, zone: false, on: false, s: 1 })
  const apply = () => {
    const mv = world.hasAttribute('data-board-moving')
    if (mv && !fz.on) fz.s = new DOMMatrixReadOnly(getComputedStyle(world).transform).a
    fz.on = mv
    if (document.body.hasAttribute('data-mv') !== mv) document.body.toggleAttribute('data-mv', mv)
    let css = ''
    if (mv && fz.tags) css += `[data-diag="nametag"] { transform: scale(${1 / fz.s}) !important }\n`
    if (mv && fz.zone) css += `[data-board-over] { --board-s: ${fz.s} !important }\n`
    if (st.textContent !== css) st.textContent = css
  }
  if (world) new MutationObserver(apply).observe(world, { attributes: true, attributeFilter: ['style', 'data-board-moving'] })
}

async function openView(dev, state, run, range) {
  const ctx = await browser.newContext({ ...DEVICES[dev].ctx, storageState: state, locale: 'ko-KR' })
  CTXS.push(ctx)
  await ctx.addInitScript(() => {
    // 리액트 커밋 수만 세는 최소 devtools 훅(렌더러가 훅을 보면 커밋마다 부름)
    const renderers = new Map()
    window.__commits = 0
    Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', {
      configurable: true,
      value: { supportsFiber: true, isDisabled: false, renderers, inject(r) { renderers.set(renderers.size + 1, r); return renderers.size }, onCommitFiberRoot() { window.__commits++ }, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {} },
    })
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => result.errors.push(`${dev}: ${e.message}`))
  const open = async (cam) => {
    await page.goto(`${WEB_URL}/b/${run.hash}?cam=${cam}`)
    await page.waitForSelector(`${item(run.id)} ${termSel(run.uid)} .xterm`, { timeout: 20000, state: 'attached' })
    await page.waitForSelector(item(run.dirs[0]), { timeout: 15000, state: 'attached' })
    if (run.zone) await page.waitForSelector(`[data-zone="${run.zone}"]`, { timeout: 15000, state: 'attached' })
  }
  await open('0,0,1')
  const host = await page.evaluate(() => { const r = document.querySelector('[data-board-host]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const s0 = (RANGES[range] ?? SCEN[range] ?? PSC[range]).s0 // RANGES = 기존 R1~R3, SCEN = RELEASE의 S1~S3, PSC = START의 P1~P4
  const foc = PSC[range]?.focal ?? FOCAL // START의 P2는 터미널이 화면에 크게 보이게 초점을 터미널 쪽으로
  const cam = `${Math.round(host.w / 2 - foc.x * s0)},${Math.round(host.h / 2 - foc.y * s0)},${s0}`
  await open(cam)
  const prompt = await waitFor(
    () => page.evaluate((u) => { const b = window.__term.handleOf(u).term.buffer.active; for (let i = 0; i < b.length; i++) if (/f3\$/.test(b.getLine(i)?.translateToString(true) ?? '')) return true; return false }, run.uid),
    10000,
  )
  if (!prompt) throw new Error('셸 프롬프트가 안 보임')
  await sleep(600)
  if ((await termInfo(page, run.uid))?.owner !== '1') {
    const take = `${item(run.id)} [data-act="take-size"]`
    if (await page.waitForSelector(take, { state: 'attached', timeout: 4000 }).catch(() => null)) await page.evaluate((s) => document.querySelector(s).click(), take)
    await waitFor(async () => (await termInfo(page, run.uid))?.owner === '1', 4000)
  }
  await page.evaluate(() => window.__term.handleOf(document.querySelector('[data-term-uid]').dataset.termUid).term.input('seq 1 300\r'))
  await sleep(1500)
  await page.evaluate(watchInstall)
  const cdp = await ctx.newCDPSession(page)
  const view = { dev, range, page, cdp, run, host, cam, L: { latest: null, all: new Map(), win: null, rec: null } }
  cdp.on('LayerTree.layerTreeDidChange', ({ layers }) => {
    if (!layers) return
    view.L.rec?.push({ tn: performance.now(), layers }) // RELEASE: 알림 도착 시각(노드 시계)과 함께 모음
    view.L.latest = layers
    for (const l of layers) {
      view.L.all.set(l.layerId, l)
      view.L.win?.set(l.layerId, l)
    }
  })
  return view
}
// 모든 칸을 같은 상태에서 잰다: 터미널 포커스 없음 + 스크롤 막대 숨음
async function calm(v) {
  if (v.dev === 'pc') await v.page.mouse.move(4, 4)
  await v.page.evaluate((u) => {
    document.activeElement?.blur()
    document.querySelector(`[data-term-uid="${u}"] .xterm-scrollable-element`)?.dispatchEvent(new MouseEvent('mouseleave'))
  }, v.run.uid)
  await sleep(1900)
}

// ---- 칠하는 색으로 레이어에 든 것 알아보기 ----
// 같은 레이어에 합쳐졌는지는 소유 요소로는 못 가르므로, 레이어의 그리기 명령에 이 요소 색이 있는지로 본다(색은 화면 요소에서 읽음)
function readSigs(dirId) {
  const parse = (css) => {
    let m = css.match(/rgba?\(([^)]+)\)/)
    if (m) {
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
      return [p[0], p[1], p[2], p.length > 3 ? p[3] * 255 : 255]
    }
    m = css.match(/color\(srgb ([^)]+)\)/)
    if (m) {
      const p = m[1].split(/[ /]+/).map(Number)
      return [p[0] * 255, p[1] * 255, p[2] * 255, (p.length > 3 ? p[3] : 1) * 255]
    }
    return null
  }
  const bg = (el) => (el ? parse(getComputedStyle(el).backgroundColor) : null)
  const solid = (c) => c && c[3] > 8
  const out = {}
  const dir = document.querySelector(`[data-board-item="${dirId}"]`)
  const head = dir?.querySelector('[data-card-head]')
  out.dirHead = bg(head)
  // 폴더 카드 안에서 불투명하게 칠하는 요소들의 색(머리 띠·몸통 등)
  const cols = []
  if (dir) for (const e of [dir, ...dir.querySelectorAll('*')].slice(0, 80)) { const c = bg(e); if (solid(c) && c[3] > 200) cols.push(c.map(Math.round).join(',')) }
  out.dirSolids = [...new Set(cols)]
  // 이름표: 카드 종류마다 색이 다름 -> 보이는 이름표 색 전부(원문도 같이 적음)
  const tagEls = [...document.querySelectorAll('[data-diag="nametag"]')]
  out.tagCss = [...new Set(tagEls.map((e) => getComputedStyle(e).backgroundColor))]
  out.tags = out.tagCss.map(parse).filter(Boolean)
  out.zoneBody = bg(document.querySelector('[data-board-under] [data-zone]'))
  out.zoneLabel = bg(document.querySelector('[data-zone-label] [data-zone-name]'))
  const firstSolid = (el) => {
    if (!el) return null
    for (const e of [el, ...el.querySelectorAll('*')]) { const c = bg(e); if (c && c[3] > 20) return c }
    return null
  }
  out.zoneHandle = firstSolid(document.querySelector('[data-zone-handle]'))
  // 폴더 카드의 "자기 색"(흰·회색이 아닌 불투명한 색)
  out.dirColor = (cols.map((x) => x.split(',').map(Number)).find((c) => Math.max(...c.slice(0, 3)) - Math.min(...c.slice(0, 3)) > 40)) ?? null
  return out
}
const TERM_BG = [0x10, 0x16, 0x1e, 255]
let SIGS = []
function buildSigs(raw) {
  const s = []
  const add = (name, c, ta = 3) => c && s.push({ name, c: c.map(Math.round), ta })
  add('term', TERM_BG, 1)
  add('dir', raw.dirColor, 1)
  for (const c of raw.tags ?? []) if (c[3] > 250) add('tag', c, 1)
  add('zb', raw.zoneBody, 2)
  add('zl', raw.zoneLabel, 2)
  add('zh', raw.zoneHandle, 2)
  // 다른 이름인데 같은 색이면 알아볼 수 없음 -> 알림
  const dup = []
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) if (s[i].name !== s[j].name && s[i].c.every((x, k) => Math.abs(x - s[j].c[k]) <= 2)) dup.push(`${s[i].name}=${s[j].name}`)
  return { sigs: s, dup }
}
const parseArgb = (hex) => [parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), parseInt(hex.slice(7, 9), 16), parseInt(hex.slice(1, 3), 16)]
const flagsOf = (colors) => [...new Set(SIGS.filter((s) => colors.some((c) => c.slice(0, 3).every((x, k) => Math.abs(x - s.c[k]) <= 2) && Math.abs(c[3] - s.c[3]) <= s.ta)).map((s) => s.name))]

// ---- 레이어 ----
const DESCRIBE = `function () {
  const el = this.nodeType === 1 ? this : this.nodeType === 9 ? this.documentElement : this.parentElement
  if (!el) return { label: '(?)', chain: '' }
  const label = (e) => {
    const cls = (typeof e.className === 'string' ? e.className : '').split(/\\s+/).filter((c) => c && !/^(css-|Mui)/.test(c))
    const data = [...e.attributes].map((a) => a.name).filter((n) => n.startsWith('data-')).slice(0, 2)
    return (this && this.nodeType === 9 ? '#document ' : '') + e.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : '') + (data.length ? '[' + data.join(',') + ']' : '') + (e.id ? '#' + e.id : '')
  }
  const chain = []
  for (let e = el, i = 0; e && i < 3; e = e.parentElement, i++) chain.push(label(e))
  const hold = !!(el.closest && el.closest('[data-term-uid]')) || (!!el.querySelector && !!el.querySelector('[data-term-uid]') && !el.matches('html,body,#root,[data-board-world],[data-board-host],[data-board-under],[data-board-over]') && !el.contains(document.querySelector('[data-board-world]')))
  return { label: label(el), chain: chain.join(' < '), term: hold }
}`
async function describe(v, backendNodeId, cache) {
  if (!backendNodeId) return { label: '(노드 없음)', chain: '(노드 없음)' }
  if (cache.has(backendNodeId)) return cache.get(backendNodeId)
  let d
  try {
    const { object } = await v.cdp.send('DOM.resolveNode', { backendNodeId })
    const { result: r } = await v.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: DESCRIBE, returnByValue: true })
    d = r.value ?? { label: '(?)', chain: '(?)' }
    await v.cdp.send('Runtime.releaseObject', { objectId: object.objectId }).catch(() => {})
  } catch {
    d = { label: '(사라진 노드)', chain: '(사라진 노드)' }
  }
  cache.set(backendNodeId, d)
  return d
}
// 새 레이어 나무를 받는다(레이어가 되는 1px짜리를 넣었다 빼서 레이어 나무를 두 번 바꿈)
async function freshTree(v) {
  v.L.latest = null
  await v.cdp.send('LayerTree.enable')
  await v.page.evaluate(
    () =>
      new Promise((done) => {
        const d = document.createElement('div')
        d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;will-change:transform;z-index:99999'
        document.body.appendChild(d)
        const next = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn))
        next(() => (d.remove(), next(done)))
      }),
  )
  if (!(await waitFor(() => v.L.latest, 4000, 30))) throw new Error('LayerTree 알림이 안 옴')
  await sleep(150)
  return v.L.latest
}
let IMG = '' // 비어 있지 않으면 그리는 레이어마다 PNG로 저장(PROBE에서 무엇이 든 레이어인지 눈으로 볼 때)
async function painted(v, layerId) {
  let snapshotId
  try {
    ;({ snapshotId } = await v.cdp.send('LayerTree.makeSnapshot', { layerId }))
    if (IMG) {
      const { dataURL } = await v.cdp.send('LayerTree.replaySnapshot', { snapshotId })
      writeFileSync(join(DIR, `${IMG}-L${layerId}.png`), Buffer.from(dataURL.split(',')[1], 'base64'))
    }
    const { commandLog } = await v.cdp.send('LayerTree.snapshotCommandLog', { snapshotId })
    const hex = new Set(JSON.stringify(commandLog).match(/#[0-9A-Fa-f]{8}/g) ?? [])
    const colors = [...hex].map(parseArgb)
    return { cmds: commandLog.length, flags: flagsOf(colors) }
  } catch (e) {
    return { error: String(e.message).slice(0, 80), flags: [] }
  } finally {
    if (snapshotId) await v.cdp.send('LayerTree.releaseSnapshot', { snapshotId }).catch(() => {})
  }
}
const keyOf = (d, w, h) => `${d.chain || d.label} | ${w}x${h}`
async function snapshot(v, layers, withPaint) {
  const cache = new Map(), out = []
  for (const l of layers) {
    const d = await describe(v, l.backendNodeId, cache)
    let reasons = []
    try {
      const r = await v.cdp.send('LayerTree.compositingReasons', { layerId: l.layerId })
      reasons = r.compositingReasonIds?.length ? r.compositingReasonIds : (r.compositingReasons ?? [])
    } catch {
      reasons = ['(조회 전에 사라짐)']
    }
    const row = { layerId: l.layerId, key: keyOf(d, l.width, l.height), chain: d.chain || d.label, reasons, w: l.width, h: l.height, draws: l.drawsContent, flags: [] }
    if (withPaint && l.drawsContent) Object.assign(row, await painted(v, l.layerId))
    out.push(row)
  }
  return out
}
const compLine = (l) => `L${l.layerId} ${l.chain} ${l.w}x${l.h} [${l.reasons.join(',')}]${l.draws ? ' 그림' : ''}${l.flags.length ? ' 든것=' + l.flags.join('+') : ''}${l.cmds ? ' 명령 ' + l.cmds : ''}`

// ---- 배율 움직이기: 폰 = 두 손가락 핀치(CDP touch), PC = Ctrl+휠. 가운데 = 보드 가운데(= FOCAL 판 좌표) ----
function driver(v, ratio) {
  const c = { x: Math.round(v.host.x + v.host.w / 2), y: Math.round(v.host.y + v.host.h / 2) }
  const phase = (i) => {
    const k = i % (2 * HALF)
    return (k <= HALF ? k : 2 * HALF - k) / HALF
  }
  if (v.dev === 'phone') {
    const pts = (i) => {
      const d = 100 * ratio ** phase(i)
      return [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }]
    }
    return {
      begin: () => v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) }),
      step: (i) => v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(i) }),
      end: () => v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    }
  }
  const dy = Math.log(ratio) / HALF / 0.01 // 터치패드 핀치 크기의 Ctrl+휠: 1px = log 0.01
  return {
    begin: () => v.page.mouse.move(c.x, c.y),
    step: (i) => v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: (i - 1) % (2 * HALF) < HALF ? -dy : dy, modifiers: 2 }),
    end: async () => {},
  }
}
const watchStart = (v) =>
  v.page.evaluate(() => {
    const m = (window.__mv = { n: 0, inline: 0, smin: 1e9, smax: 0, cross: 0, last: null, on: true })
    const f = () => {
      const w = document.querySelector('[data-board-world]')
      const s = new DOMMatrixReadOnly(getComputedStyle(w).transform).a
      m.n++
      if (w.hasAttribute('data-board-moving')) m.inline++ // 이름은 옛 것(inline) 그대로 = data-board-moving 프레임 수
      m.smin = Math.min(m.smin, s)
      m.smax = Math.max(m.smax, s)
      if (m.last !== null && m.last < 0.5 !== s < 0.5) m.cross++
      m.last = s
      if (m.on) requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  })
const watchStop = (v) => v.page.evaluate(() => ((window.__mv.on = false), { ...window.__mv, on: undefined }))
// 계속 배율을 바꾸면서 fn 실행, 끝나면 왕복을 마저 돌려 처음 카메라로
async function whileZooming(v, ratio, fn) {
  const drv = driver(v, ratio)
  let stop = false, i = 0
  await drv.begin()
  const loop = (async () => {
    while (!stop || i % (2 * HALF)) {
      await drv.step(++i)
      await sleep(16)
    }
    await drv.end()
  })()
  try {
    await sleep(500)
    return await fn()
  } finally {
    stop = true
    await loop
  }
}

// ---- 래스터 추적(배율을 바꾸는 동안 2.4초) ----
async function traceMoving(v, ratio, comp) {
  const chainFlags = new Map() // 소유 요소 사슬만으로 본 합집합(크기가 배율 따라 달라 키가 안 맞을 때의 대체)
  for (const [k, set] of comp) {
    const c = k.split(' | ').slice(0, -1).join(' | ')
    const u = chainFlags.get(c) ?? new Set()
    set.forEach((f) => u.add(f))
    chainFlags.set(c, u)
  }
  return whileZooming(v, ratio, async () => {
    const idFlags = new Map() // 레이어 id -> 든 것(추적 시작·끝에 본 레이어)
    const grab = async () => {
      for (const l of await snapshot(v, await freshTree(v), true)) idFlags.set(String(l.layerId), l.flags)
    }
    await grab()
    const seen = (v.L.win = new Map(v.L.latest.map((l) => [l.layerId, l])))
    await v.page.evaluate(() => window.__tg.reset())
    await watchStart(v)
    await browser.startTracing(v.page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame'] })
    await sleep(2400)
    const buf = await browser.stopTracing()
    v.L.win = null
    const dom = await v.page.evaluate(() => window.__tg.read())
    const watch = await watchStop(v)
    await grab()
    const events = JSON.parse(buf.toString()).traceEvents
    const open = new Map(), tasks = []
    let frames = 0
    for (const e of events) {
      if (e.name === 'DrawFrame') frames++
      if (e.name !== 'RasterTask') continue
      const key = e.pid + ':' + e.tid
      if (e.ph === 'X') tasks.push({ layerId: String(e.args?.tileData?.layerId), dur: e.dur ?? 0 })
      else if (e.ph === 'B') open.set(key, { layerId: String(e.args?.tileData?.layerId), ts: e.ts })
      else if (e.ph === 'E' && open.has(key)) {
        const s = open.get(key)
        open.delete(key)
        tasks.push({ layerId: s.layerId, dur: e.ts - s.ts })
      }
    }
    const cache = new Map(), by = { total: { n: 0, ms: 0 }, unk: { n: 0, ms: 0 } }, byKey = new Map(), tier = { id: 0, key: 0, chain: 0, none: 0 }
    const groups = Object.fromEntries(GROUPS.map((g) => [g, { n: 0, ms: 0 }]))
    for (const name of ['dir', 'tag', 'zb', 'zl', 'zh', 'term']) by[name] = { n: 0, ms: 0 }
    for (const t of tasks) {
      const l = seen.get(t.layerId) ?? v.L.all.get(t.layerId)
      const d = l ? await describe(v, l.backendNodeId, cache) : null
      const key = d ? keyOf(d, l.width, l.height) : '(모르는 레이어)'
      let flags = idFlags.get(t.layerId), how = 'id'
      if (!flags && comp.has(key)) (flags = comp.get(key)), (how = 'key')
      if (!flags && d && chainFlags.has(d.chain || d.label)) (flags = chainFlags.get(d.chain || d.label)), (how = 'chain')
      const ms = t.dur / 1000
      const gp = groups[d ? groupOf(d.chain || d.label) : 'other']
      gp.n++, (gp.ms += ms)
      by.total.n++, (by.total.ms += ms)
      if (!flags) (how = 'none'), by.unk.n++, (by.unk.ms += ms)
      else for (const f of flags) by[f] && (by[f].n++, (by[f].ms += ms))
      tier[how]++
      const k2 = `${key} [${how}]`
      const o = byKey.get(k2) ?? { n: 0, ms: 0, flags: flags ? [...flags] : null }
      o.n++, (o.ms += ms)
      byKey.set(k2, o)
    }
    for (const o of [...Object.values(by), ...Object.values(groups)]) o.ms = +o.ms.toFixed(1)
    return { frames, dom, watch, by, groups, tier, byKey: [...byKey].sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(([k, o]) => `${k} ${o.n}개 ${o.ms.toFixed(1)}ms 든것=${o.flags ? o.flags.join('+') || '-' : '?'}`) }
  })
}
const GROUPS = ['back', 'under', 'over', 'tools', 'card', 'term', 'other']
function groupOf(chain) {
  if (/div < div < div\[data-board-host\]/.test(chain)) return 'back' // 배경 점
  if (chain.includes('body[data-mv]') || chain.startsWith('div < div#root') || chain.includes('data-board-under')) return 'under' // 구역 몸 + 바탕(under 층이 합쳐지는 레이어)
  if (chain.includes('data-board-over') || chain.includes('data-diag')) return 'over' // 이름표·구역 이름표·손잡이
  if (chain.includes('data-desk-tools')) return 'tools'
  if (chain.includes('data-term-uid')) return 'term'
  if (chain.includes('data-board-item') || chain.includes('data-board-scroll') || chain.includes('data-board-resize')) return 'card' // 카드(디렉토리·터미널)
  return 'other'
}
const per = (n, frames) => (n === null || n === undefined || !frames ? '?' : (n / frames).toFixed(1))

// ---- 한 칸 재기 ----
async function measure(v, vkey, first) {
  const V = VARIANTS[vkey]
  const { page } = v
  await page.bringToFront()
  const style = V.css ? await page.addStyleTag({ content: V.css }) : null
  await page.evaluate((f) => ((window.__fz.tags = !!f.tags), (window.__fz.zone = !!f.zone)), V.fz ?? {})
  await calm(v)
  const row = { dev: v.dev, range: v.range, variant: vkey }
  try {
    row.cam = await camOf(page)
    row.counts = await page.evaluate((d) => ({ tags: document.querySelectorAll('[data-diag="nametag"]').length, zoneLabel: document.querySelectorAll('[data-zone-label]').length, zoneHandle: document.querySelectorAll('[data-zone-handle]').length, dirCards: d.length }), v.run.dirs)
    // 가만히 있을 때 구성(T0만)
    if (vkey === 'T0') {
      const rest = await snapshot(v, await freshTree(v), true)
      result.comp.push({ dev: v.dev, range: v.range, state: 'rest', layers: rest.filter((l) => l.draws).map(compLine) })
    }
    // 움직이는 동안 구성: 두 번(0.33초 간격) 보고 합침. 키(소유 요소+크기) -> 든 것
    const comp = new Map()
    let shown = null
    await whileZooming(v, RANGES[v.range].ratio, async () => {
      await freshTree(v)
      for (let k = 0; k < 2; k++) {
        IMG = PROBE && k === 0 ? `probe-${v.dev}-${v.range}` : ''
        const now = await snapshot(v, v.L.latest, true)
        IMG = ''
        for (const l of now) {
          const set = comp.get(l.key) ?? new Set()
          l.flags.forEach((f) => set.add(f))
          comp.set(l.key, set)
        }
        const tags = await page.evaluate(() => document.querySelectorAll('[data-diag="nametag"]').length)
        const score = now.reduce((a, l) => a + l.flags.length, 0) + (tags ? 100 : 0)
        if (!shown || score > shown.score) shown = { score, tags, now }
        await freshTree(v)
        await sleep(330)
      }
    })
    row.moveLayers = shown.now.filter((l) => l.draws).map(compLine)
    row.moveLayersTags = shown.tags
    if (vkey === 'T0') result.comp.push({ dev: v.dev, range: v.range, state: `move(이름표 ${shown.tags}개 보일 때 포함)`, layers: row.moveLayers })
    row.trace = await traceMoving(v, RANGES[v.range].ratio, comp)
    await sleep(500)
    row.camAfter = await camOf(page)
  } finally {
    await style?.evaluate((el) => el.remove())
    await page.evaluate(() => ((window.__fz.tags = false), (window.__fz.zone = false), (document.getElementById('__fz').textContent = ''), document.body.removeAttribute('data-mv')))
  }
  result.rows.push(row)
  const t = row.trace, b = t.by
  log(
    `[${v.dev}/${v.range}/${vkey}] 래스터 프레임당 전체 ${per(b.total.n, t.frames)}(${per(b.total.ms, t.frames)}ms) 디렉토리 ${per(b.dir.n, t.frames)} 이름표 ${per(b.tag.n, t.frames)} 구역몸 ${per(b.zb.n, t.frames)} 구역이름표 ${per(b.zl.n, t.frames)} 구역손잡이 ${per(b.zh.n, t.frames)} 터미널 ${per(b.term.n, t.frames)} 모름 ${per(b.unk.n, t.frames)}` +
      ` | 프레임 ${t.frames} 배율 ${t.watch.smin.toFixed(2)}~${t.watch.smax.toFixed(2)} 경계(0.5) 넘음 ${t.watch.cross}번 world data-board-moving ${t.watch.inline}/${t.watch.n}` +
      ` | 이름표 생성 ${t.dom.added}·삭제 ${t.dom.removed}·클래스 바뀜 ${t.dom.cls}·새 스타일 ${t.dom.sty}·리액트 커밋 ${t.dom.commits}(프레임당 ${per(t.dom.commits, t.frames)})`,
  )
  if (t.dom.sample?.length) {
    const m = new Map()
    for (const x of t.dom.sample) m.set(x, (m.get(x) ?? 0) + 1)
    log(`    새 스타일 규칙 표본(꼴별, 앞 400개 중): ${[...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${n}x ${k}`).join(' || ')}`)
  }
  if (first) {
    log(`    든 것 표식: ${SIGS.map((s) => `${s.name}=${s.c.join(',')}`).join(' ')}`)
    for (const k of t.byKey.slice(0, 5)) log(`    ${k}`)
  }
}

// 핀치 도중 스크린샷(R2 경계 근처): 배율이 대역에 들어올 때마다 한 장씩(대역마다 최대 2장)
async function shotPass(v) {
  const bands = [[0.37, 0.44, 'lt'], [0.46, 0.54, 'edge'], [0.56, 0.68, 'gt']]
  const cnt = {}
  let total = 0
  await v.page.bringToFront()
  await calm(v)
  await whileZooming(v, RANGES[v.range].ratio, async () => {
    const end = Date.now() + 12000
    while (Date.now() < end && total < 6) {
      const s = (await camOf(v.page)).s
      for (const [lo, hi, name] of bands) {
        if (s < lo || s > hi || (cnt[name] ?? 0) >= 2) continue
        cnt[name] = (cnt[name] ?? 0) + 1
        const f = `shot-${v.dev}-${v.range}-${name}-${cnt[name]}-s${s.toFixed(2)}.png`
        await v.page.screenshot({ path: join(DIR, f) })
        result.shots.push(f)
        total++
        await sleep(250)
      }
      await sleep(30)
    }
  })
  log(`    스크린샷 ${total}장: ${result.shots.filter((f) => f.startsWith(`shot-${v.dev}-${v.range}`)).join(' ')}`)
}

// =====================================================================================================
// RELEASE=1: 핀치를 놓는 순간(touchend 0 기준 -1000~+700ms) 측정 + 변형 U0~U8 + Q8(핀치 중 이름표)
// =====================================================================================================
if (RELEASE) result.release = []
if (RELEASE && APPEND && existsSync(JSON_OUT)) {
  const old = JSON.parse(readFileSync(JSON_OUT, 'utf8'))
  result.release = old.release ?? []
  if (old.q8) result.q8 = old.q8
  result.errors = old.errors ?? []
}
const SCEN = {
  S1: { s0: 0.6, ratio: 2, desc: '0.6 -> 1.2 (이름표 안 보임 구간)' },
  S2: { s0: 0.7, ratio: 0.5, desc: '0.7 -> 0.35 (50% 경계를 넘어 내려감 = 놓을 때 이름표가 생김)' },
  S3: { s0: 0.35, ratio: 1.2857, desc: '0.35 -> 0.45 (이름표 계속 보이는 구간)' },
  S4: { s0: 0.6, ratio: 1, pan: true, desc: '[추가] 0.6 한 손가락 끌기(배율 그대로) = 해제 때 배율이 안 바뀌면 무엇이 남나' },
}
const DOTS_SEL = '[data-board-host] > div > div[style*="radial-gradient"]' // 배경 점 층(Backdrop 첫 자식). 인라인 visibility:hidden이어도 style 문자열에 radial-gradient가 남아 계속 잡힘
const CSS_DOTS_KEEP = `${DOTS_SEL} { visibility: visible !important }`
const CSS_TAG_FADE = '@keyframes __tagfade { from { opacity: 0 } to { opacity: 1 } }\n[data-diag="nametag"] { animation: __tagfade .15s linear }'
const CSS_UNDER_KEEP = '[data-board-under] { will-change: transform !important }'
const CSS_ALL_KEEP = '[data-board-world], [data-board-under], [data-board-over] { will-change: transform !important }'
const CSS_U5 = [
  `body[data-u5="0"] ${DOTS_SEL} { visibility: hidden !important }`,
  'body[data-u5="0"] [data-diag="nametag"], body[data-u5="1"] [data-diag="nametag"] { visibility: hidden !important }',
  'body[data-u5] [data-board-world], body[data-u5] [data-board-under], body[data-u5] [data-board-over] { will-change: transform !important }',
].join('\n')
// 페이지 안에서 도는 주입(함수 본문만 직렬화되므로 바깥 변수를 쓰지 않는다)
function injDotsFade() {
  const d = document.querySelector('[data-board-host] > div > div[style*="radial-gradient"]')
  if (!d || window.__u1) return
  window.__u1 = true
  let was = d.style.visibility === 'hidden'
  new MutationObserver(() => {
    const hid = d.style.visibility === 'hidden'
    if (was && !hid) {
      // 앱이 점 숨김을 푼 같은 마이크로태스크에서 opacity 0으로 가린 뒤(첫 프레임 전), 두 프레임 뒤 0.15초 서서히
      d.style.transition = 'none'
      d.style.opacity = '0'
      void d.offsetWidth
      requestAnimationFrame(() => requestAnimationFrame(() => { d.style.transition = 'opacity .15s linear'; d.style.opacity = '1' }))
    }
    was = hid
  }).observe(d, { attributes: true, attributeFilter: ['style'] })
}
function injStagger() {
  if (window.__u5) return
  window.__u5 = true
  const world = document.querySelector('[data-board-world]')
  const moving = () => world.hasAttribute('data-board-moving')
  let was = moving()
  const raf = () => new Promise((r) => requestAnimationFrame(r))
  new MutationObserver(async () => {
    const mv = moving()
    if (was && !mv) {
      // 앱이 풀어 버린 순간 같은 마이크로태스크에서 전부 붙잡고(0), 한 프레임씩 점(1) -> 이름표(2) -> 층(해제)
      document.body.setAttribute('data-u5', '0')
      await raf()
      document.body.setAttribute('data-u5', '1')
      await raf()
      document.body.setAttribute('data-u5', '2')
      await raf()
      document.body.removeAttribute('data-u5')
    }
    was = mv
  }).observe(world, { attributes: true, attributeFilter: ['data-board-moving'] })
}
const INJ = { dotsFade: injDotsFade, stagger: injStagger }
const UVARS = {
  U0: { desc: '그대로(옛 결과 = 1차 고친 상태, 12-07 = 2차: 세 층 늘 will-change + 점 opacity, 12-08부터 phone은 0.75 미만에서 will-change auto)' },
  U1: { js: ['dotsFade'], desc: '점 서서히: 점이 다시 보일 때 opacity 0 -> 1을 0.15초(점 층 인라인 visibility 해제를 감시해 opacity 전환으로 바꿈)' },
  U2: { css: CSS_DOTS_KEEP, desc: '점 안 숨김: 움직이는 동안 점 숨김 무력화(visibility: visible !important)' },
  U3: { css: CSS_TAG_FADE, desc: '이름표 서서히: 이름표가 생길 때 opacity 0 -> 1을 0.15초' },
  U4: { css: CSS_UNDER_KEEP, desc: '아래 층 늘 레이어: [data-board-under] will-change: transform을 안 풂' },
  U5: { css: CSS_U5, js: ['stagger'], desc: '해제 나눔(흉내): 앱이 풀면 점·이름표·세 층 will-change를 잡아 두고 한 프레임씩 점 -> 이름표 -> 층 순으로 풂. 앱의 React 재그림(크기 복귀)은 못 나눔' },
  U6: { css: `${CSS_TAG_FADE}\n${CSS_UNDER_KEEP}`, js: ['dotsFade'], desc: '조합 U1+U3+U4' },
  U7: { css: `${CSS_DOTS_KEEP}\n${CSS_UNDER_KEEP}`, desc: '[추가] U2+U4: 점 안 숨김 + 아래 층 늘 레이어' },
  U9: { css: CSS_ALL_KEEP, js: ['dotsFade'], desc: '[추가] U8+U1: 세 층 늘 레이어 + 점 서서히(층 파괴·생성 없이, 새로 태어나는 점 층만 부드럽게)' },
  U10: { css: `${CSS_ALL_KEEP}\n${CSS_TAG_FADE}`, js: ['dotsFade'], desc: '[추가] U8+U1+U3: 세 층 늘 레이어 + 점 서서히 + 이름표 서서히' },
  U0r: { desc: 'U0 한 번 더(같은 조건 반복 = 측정 잡음 확인)' },
  U8: { css: CSS_ALL_KEEP, desc: '[추가] 세 층(world·under·over) 모두 늘 레이어 = 층 합침(해제)이 아예 없을 때의 하한(대가: 확대 뒤 카드 글자 흐림 가능성이 큼)' },
}
// 기본 계획: phone 주, pc 대조. 판(zone = 공유 구역 있음 / nozone = 없음)마다 돌릴 변형
const REL_PLAN = {
  phone: { zone: ['U0', 'U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8', 'U0r', 'U9', 'U10'], nozone: ['U0', 'U1', 'U2', 'U3'] },
  pc: { zone: ['U0', 'U2', 'U4', 'U6', 'U0r'], nozone: ['U0', 'U2'] },
}
const SETTLED_SHOT = new Set(['U0', 'U4', 'U6', 'U8']) // 가라앉은 뒤 스크린샷(대가 = 확대 뒤 흐림 확인): S1·S3 phone zone

// 페이지 안 시계열: 프레임마다 카메라·세 층 인라인 will-change·점 visibility/opacity·이름표 수·--board-s + 놓는 표식(touchend, PC는 휠마다)
function relInstall() {
  if (window.__rel) return
  const R = (window.__rel = { frames: [], on: false, tEnd: null })
  const q = (s) => document.querySelector(s)
  const f = () => {
    if (!R.on) return
    const world = q('[data-board-world]'), under = q('[data-board-under]'), ov = q('[data-board-over]')
    const dots = q('[data-board-host] > div > div[style*="radial-gradient"]')
    const m = new DOMMatrixReadOnly(getComputedStyle(world).transform)
    R.frames.push({
      t: performance.now(), s: m.a, e: m.e, f: m.f,
      wc: world.style.willChange, wcU: under ? under.style.willChange : null, wcO: ov ? ov.style.willChange : null,
      mv: world.hasAttribute('data-board-moving'), // 2차: 움직이는 중 표시(will-change는 늘 transform)
      dots: dots ? dots.style.visibility : null, dotsOp: dots ? dots.style.opacity : null, dotsCs: dots ? parseFloat(getComputedStyle(dots).opacity) : null, // 점: 인라인 값 + 계산된 opacity(2차 앱은 opacity로 숨김)
      tags: ov ? ov.querySelectorAll('[data-diag="nametag"]').length : 0, bs: ov ? ov.style.getPropertyValue('--board-s') : null, u5: document.body.getAttribute('data-u5'),
    })
    requestAnimationFrame(f)
  }
  window.__relStart = () => { R.frames = []; R.tEnd = null; R.on = true; requestAnimationFrame(f) }
  window.__relStop = () => { R.on = false; return { frames: R.frames, tEnd: R.tEnd, tStart: R.tStart, tCam: R.tCam, tInput: R.tInput } }
  for (const type of ['touchend', 'wheel']) window.addEventListener(type, () => { console.timeStamp('REL'); R.tEnd = performance.now() }, { capture: true, passive: true })
  // START: __relArm(종류) 뒤 world에 data-board-moving 속성이 처음 붙는 순간 = 앱이 카메라를 움직이기 시작한 순간(markMoving) -> 'STA' 표식(= START의 0).
  // (2차 앱은 will-change를 늘 걸어 두므로 옛 판정 = 인라인 will-change가 'transform'이 됨은 쓰지 못함)
  // 입력 표식 tInput(종류 = touchmove·pointermove(폰·PC 끌기, buttons)·wheel·seg(배율 칸 pointerup) 중 처음)은 참고용(입력 -> 카메라 지연 = tStart - tInput)
  R.armKind = null; R.tStart = null; R.tCam = null; R.tInput = null
  const w0 = q('[data-board-world]')
  window.__relArm = (k) => { R.armKind = k; R.tStart = null; R.tCam = null; R.tInput = null }
  const inMark = () => { if (R.tInput === null) R.tInput = performance.now() }
  const cap = { capture: true, passive: true }
  window.addEventListener('touchmove', () => { if (R.armKind === 'touchmove') inMark() }, cap)
  window.addEventListener('pointermove', (e) => { if ((R.armKind === 'pointermove' || R.armKind === 'touchmove') && e.buttons) inMark() }, cap)
  window.addEventListener('wheel', () => { if (R.armKind === 'wheel') inMark() }, cap)
  window.addEventListener('pointerup', (e) => { if (R.armKind === 'seg' && e.target?.closest?.('[data-zoom-seg]')) inMark() }, cap)
  if (w0) new MutationObserver(() => { if (R.armKind && R.tStart === null && w0.hasAttribute('data-board-moving')) { console.timeStamp('STA'); R.tStart = R.tCam = performance.now() } }).observe(w0, { attributes: true, attributeFilter: ['data-board-moving'] })
}

// 두 손가락 핀치(phone, 36걸음) / Ctrl+휠(pc, 24걸음) 한 방향. 놓은 직후(노드 시계 ms)를 돌려줌
async function pinchOnce(v, scen) {
  const { ratio } = SCEN[scen]
  const c = { x: Math.round(v.host.x + v.host.w / 2), y: Math.round(v.host.y + v.host.h / 2) }
  if (SCEN[scen].pan) {
    // 한 손가락 끌기: 카드 없는 아래쪽 빈 곳에서 시작, 마지막 몇 걸음은 줄여 관성(fling)이 안 붙게 감속
    let x = c.x, y = Math.round(v.host.y + v.host.h * 0.86)
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
    const steps = [...Array(30).fill([-3, -4]), [-1.5, -2], [-0.8, -1], [-0.4, -0.5], [-0.2, -0.25], [0, 0], [0, 0]]
    for (const [dx, dy] of steps) {
      x += dx
      y += dy
      await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] })
      await sleep(16)
    }
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else if (v.dev === 'phone') {
    const [d0, d1] = ratio >= 1 ? [100, 100 * ratio] : [100 / ratio, 100]
    const N = 36
    const pts = (d) => [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }]
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) })
    for (let i = 1; i <= N; i++) {
      await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + ((d1 - d0) * i) / N) })
      await sleep(16)
    }
    await v.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    const N = HALF, dy = Math.log(ratio) / N / 0.01
    await v.page.mouse.move(c.x, c.y)
    for (let i = 1; i <= N; i++) {
      await v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -dy, modifiers: 2 })
      await sleep(16)
    }
  }
  return performance.now()
}

const r1 = (x) => Math.round(x * 10) / 10
const GROUP_NAMES = { back: '배경 점', under: '구역 몸/바탕', over: '위 층', tools: '도구', term: '터미널', card: '카드', other: '기타' }
// 레이어 목록(행에 chain·w·h·draws)을 그룹별 개수·최대 크기로 줄임 + 화면 전체 크기(≥90%) 레이어 수
function groupStats(rows, host) {
  const g = {}
  let drawn = 0, full = 0
  for (const l of rows) {
    if (!l.draws) continue
    drawn++
    const grp = groupOf(l.chain)
    const isFull = l.w >= host.w * 0.9 && l.h >= host.h * 0.9
    if (isFull) full++
    const o = (g[grp] ??= { n: 0, max: '0x0', full: 0 })
    o.n++
    if (l.w * l.h > parseInt(o.max) * parseInt(o.max.split('x')[1])) o.max = `${Math.round(l.w)}x${Math.round(l.h)}`
    if (isFull) o.full++
  }
  return { drawn, full, groups: g }
}
const fmtGroups = (s) => `그림 ${s.drawn} 전체크기 ${s.full} | ` + Object.entries(s.groups).map(([k, o]) => `${GROUP_NAMES[k] ?? k} ${o.n}(${o.max}${o.full ? ' 전체' + o.full : ''})`).join(' ')

// 한 칸 분석: trace + 시계열 + 레이어 알림 -> 프레임별 래스터, 몰림 판정, 레이어 변화, 카메라·점·이름표 시각
async function analyzeRelease(v, buf, pg, T0node, comp, idFlags) {
  const events = JSON.parse(buf.toString()).traceEvents
  const relEv = events.filter((e) => e.name === 'TimeStamp' && e.args?.data?.message === 'REL')
  if (!relEv.length) return { error: 'REL 표식(console.timeStamp)이 trace에 없음' }
  const T0 = Math.max(...relEv.map((e) => e.ts))
  const rel = (ts) => (ts - T0) / 1000
  const cache = new Map()
  // 래스터 작업(시작 시각·길이·레이어)
  const open = new Map(), tasks = []
  for (const e of events) {
    if (e.name !== 'RasterTask') continue
    const key = e.pid + ':' + e.tid
    const layerId = String(e.args?.tileData?.layerId)
    if (e.ph === 'X') tasks.push({ ts: e.ts, dur: e.dur ?? 0, layerId })
    else if (e.ph === 'B') open.set(key, { layerId, ts: e.ts })
    else if (e.ph === 'E' && open.has(key)) {
      const s = open.get(key)
      open.delete(key)
      tasks.push({ ts: s.ts, dur: e.ts - s.ts, layerId: s.layerId })
    }
  }
  // 프레임 경계 = DrawFrame(1ms 안 중복 제거). 작업은 "그 작업이 끝나길 기다리는 다음 DrawFrame"에 넣음
  const draws = []
  for (const t of events.filter((e) => e.name === 'DrawFrame').map((e) => e.ts).sort((a, b) => a - b)) if (!draws.length || t - draws[draws.length - 1] > 1000) draws.push(t)
  const win = draws.filter((t) => rel(t) >= -1100 && rel(t) <= 800)
  const chainFlags = new Map()
  for (const [k, set] of comp) {
    const c = k.split(' | ').slice(0, -1).join(' | ')
    const u = chainFlags.get(c) ?? new Set()
    set.forEach((f) => u.add(f))
    chainFlags.set(c, u)
  }
  const tinfo = new Map()
  const infoOf = async (layerId) => {
    if (tinfo.has(layerId)) return tinfo.get(layerId)
    const l = v.L.all.get(layerId)
    let o
    if (!l) o = { chain: '(모르는 레이어)', group: 'other', w: 0, h: 0, full: false, flags: [], how: 'none' }
    else {
      const d = await describe(v, l.backendNodeId, cache)
      const chain = d.chain || d.label
      const key = keyOf(d, l.width, l.height)
      let flags = idFlags.get(layerId), how = 'id'
      if (!flags && comp.has(key)) (flags = comp.get(key)), (how = 'key')
      if (!flags && chainFlags.has(chain)) (flags = chainFlags.get(chain)), (how = 'chain')
      if (!flags) (flags = []), (how = 'none')
      o = { chain, group: groupOf(chain), w: Math.round(l.width), h: Math.round(l.height), full: l.width >= v.host.w * 0.9 && l.height >= v.host.h * 0.9, flags: [...flags], how }
    }
    tinfo.set(layerId, o)
    return o
  }
  // ①~④ 판정 이름: 점 복귀 / 이름표(위 층에 이름표만) / 위 층 구역 표(이름표 포함 섞임은 over혼합) / 층 합침(구역 몸·바탕·화면 전체 크기 층) / 카드 / 터미널
  const judgeOf = (o) => {
    if (o.group === 'back') return 'dots'
    if (o.group === 'over') {
      const t = o.flags.includes('tag'), z = o.flags.includes('zl') || o.flags.includes('zh')
      return t && z ? 'overMix' : t ? 'overTag' : z ? 'overZone' : 'over'
    }
    if (o.group === 'under' || o.full) return 'merged'
    return o.group === 'term' ? 'term' : o.group === 'card' ? 'card' : 'other'
  }
  const frames = win.map((t) => ({ ts: t, t: r1(rel(t)), n: 0, ms: 0, j: {}, ids: new Map() }))
  const tail = { ts: Infinity, t: null, n: 0, ms: 0, j: {}, ids: new Map() } // 마지막 DrawFrame 뒤에 시작한 작업(창 끝 근처)
  const byKey = new Map() // 몰림 구간 상세용: (프레임 t, 레이어 chain|크기) -> 작업 수
  for (const tk of tasks) {
    if (rel(tk.ts) < -1100 || rel(tk.ts) > 800) continue
    let fi = frames.findIndex((f) => f.ts >= tk.ts)
    const fr = fi < 0 ? tail : frames[fi]
    const o = await infoOf(tk.layerId)
    const ms = tk.dur / 1000
    fr.n++
    fr.ms += ms
    fr.ids.set(tk.layerId, o.w * o.h)
    const j = judgeOf(o)
    const jj = (fr.j[j] ??= { n: 0, ms: 0 })
    jj.n++
    jj.ms += ms
    const k2 = `${fr.t ?? 'tail'}|${o.chain} ${o.w}x${o.h} [${o.flags.join('+') || '-'}/${o.how}]`
    const b = byKey.get(k2) ?? { n: 0, ms: 0 }
    b.n++
    b.ms += ms
    byKey.set(k2, b)
  }
  if (tail.n) frames.push({ ...tail, t: frames.length ? r1(frames[frames.length - 1].t + 16.7) : 0, tail: true })
  for (const f of frames) {
    f.ms = r1(f.ms)
    for (const o of Object.values(f.j)) o.ms = r1(o.ms)
    f.layers = f.ids.size // 그 프레임에서 래스터가 돈 서로 다른 레이어 수
    f.screens = r1([...f.ids.values()].reduce((a, x) => a + x, 0) / (v.host.w * v.host.h)) // 그 레이어들 넓이 합 = 화면 몇 장 분
    delete f.ids
    delete f.ts
  }
  // 요약: 핀치 중 기준선 / 놓은 뒤 / 몰림
  const pinchF = frames.filter((f) => f.t >= -800 && f.t < -50)
  const postF = frames.filter((f) => f.t >= 0 && f.t <= 600)
  const sum = (a, k) => a.reduce((x, f) => x + f[k], 0)
  const sorted = [...postF].sort((a, b) => b.ms - a.ms)
  const peak = sorted[0] ?? null, second = sorted[1] ?? null
  const postMs = sum(postF, 'ms'), postN = sum(postF, 'n')
  const near250 = postF.filter((f) => f.t >= 150 && f.t <= 450)
  const jAgg = (arr) => {
    const o = {}
    for (const f of arr) for (const [k, x] of Object.entries(f.j)) (o[k] ??= { n: 0, ms: 0 }), (o[k].n += x.n), (o[k].ms = r1(o[k].ms + x.ms))
    return o
  }
  const summary = {
    pinch: { frames: pinchF.length, nPerFrame: pinchF.length ? r1(sum(pinchF, 'n') / pinchF.length) : null, msPerFrame: pinchF.length ? r1(sum(pinchF, 'ms') / pinchF.length) : null, maxMs: pinchF.length ? Math.max(...pinchF.map((f) => f.ms)) : null },
    post: { frames: postF.length, n: postN, ms: r1(postMs), peak: peak && { t: peak.t, n: peak.n, ms: peak.ms, j: peak.j, layers: peak.layers, screens: peak.screens }, second: second && { t: second.t, n: second.n, ms: second.ms } },
    near250: { n: sum(near250, 'n'), ms: r1(sum(near250, 'ms')), j: jAgg(near250) },
    postByJudge: jAgg(postF),
  }
  summary.cluster = !!peak && peak.t >= 150 && peak.t <= 450 && peak.ms >= 2 * Math.max(second?.ms ?? 0, 0.5) // 몰림: 150~450ms 안 한 프레임이 둘째의 2배 이상(둘째가 작을 땐 0.5ms 바닥)
  summary.share = peak && postMs ? r1((peak.ms / postMs) * 100) : null // 놓은 뒤 래스터 ms 중 최대 프레임 몫(%)
  // 몰림 프레임에서 다시 그려진 레이어 상세(최대 프레임 + 150~450 구간 합산 상위)
  const topLayers = [...byKey].filter(([k]) => peak && k.startsWith(peak.t + '|')).sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([k, o]) => `${k.split('|').slice(1).join('|')} ${o.n}개 ${r1(o.ms)}ms`)
  // 시계열(카메라·점·이름표)
  const F = pg.frames.map((f) => ({ ...f, t: f.t - pg.tEnd }))
  const at0 = [...F].reverse().find((f) => f.t <= 0) ?? F[0]
  const post = F.filter((f) => f.t > 0 && f.t <= 600)
  const firstPost = (pred) => { const f = post.find(pred); return f ? r1(f.t) : null }
  const dotsHidden = (f) => f.dots === 'hidden' || (f.dotsCs != null && f.dotsCs < 0.01) // 옛 앱 = visibility hidden, 2차 앱 = opacity 0
  const maxD = (k) => (post.length && at0 ? r1(Math.max(...post.map((f) => Math.abs(f[k] - at0[k])))) : null)
  const cam = {
    s0: at0 && +at0.s.toFixed(4), sEnd: post.length ? +post[post.length - 1].s.toFixed(4) : null,
    maxDs: post.length && at0 ? +Math.max(...post.map((f) => Math.abs(f.s - at0.s))).toFixed(5) : null, maxDtx: maxD('e'), maxDty: maxD('f'),
    moveFramesAfter: post.filter((f, i) => i && (Math.abs(f.s - post[i - 1].s) > 1e-5 || Math.abs(f.e - post[i - 1].e) > 0.05 || Math.abs(f.f - post[i - 1].f) > 0.05)).length,
  }
  const timing = {
    releaseAt: firstPost((f) => (f.mv === undefined ? f.wc === '' : !f.mv)), // 앱이 "움직이는 중"을 푼 시각(2차 = data-board-moving 속성 지움, 옛 결과 = world will-change 풂)
    dotsShownAt: firstPost((f) => !dotsHidden(f)), // 점이 다시 보이기 시작(계산된 opacity > 0 또는 visibility hidden 풂)
    dotsOpacityFull: firstPost((f) => !dotsHidden(f) && (f.dotsCs != null ? f.dotsCs >= 0.999 : f.dotsOp === '' || f.dotsOp === '1')),
    tagsAppearAt: at0 && at0.tags === 0 ? firstPost((f) => f.tags > 0) : null,
    tagsBefore: at0?.tags ?? null, tagsAfter: post.length ? post[post.length - 1].tags : null,
    boardSBefore: at0?.bs ?? null, boardSAfter: post.length ? post[post.length - 1].bs : null,
    dotsHiddenBefore: !!at0 && dotsHidden(at0),
  }
  // 레이어 나무 변화(알림 도착 시각; 노드 시계 보정 오차 수 ms): 바뀐 시점만
  const timeline = []
  let prevIds = null, sigPrev = ''
  for (const rec of v.L.rec ?? []) {
    const t = rec.tn - T0node
    const rows = []
    for (const l of rec.layers) {
      const d = await describe(v, l.backendNodeId, cache)
      rows.push({ chain: d.chain || d.label, w: l.width, h: l.height, draws: l.drawsContent })
    }
    const st = groupStats(rows, v.host)
    const ids = new Set(rec.layers.map((l) => l.layerId))
    const born = prevIds ? [...ids].filter((x) => !prevIds.has(x)).length : 0
    const died = prevIds ? [...prevIds].filter((x) => !ids.has(x)).length : 0
    prevIds = ids
    const sig = JSON.stringify([rec.layers.length, st, born, died])
    if (sig !== sigPrev && t >= -1100 && t <= 800) timeline.push({ t: Math.round(t), total: rec.layers.length, born, died, ...st })
    sigPrev = sig
  }
  // 마지막 레이어 알림 중 놓기 전 마지막 / 놓은 뒤 마지막 = 구성 비교용으로 따로 뽑음
  const before = [...timeline].reverse().find((x) => x.t <= 0) ?? null
  const afterAll = timeline.length ? timeline[timeline.length - 1] : null
  const turnover = timeline.filter((x) => x.t > 0 && x.t <= 600).reduce((a, x) => ({ born: a.born + x.born, died: a.died + x.died }), { born: 0, died: 0 })
  return { T0us: T0, tasks: tasks.length, drawFrames: win.length, frames, summary, topLayers, cam, timing, timeline, layersBefore: before, layersLast: afterAll, turnover }
}

// 한 칸: 새 화면 -> 변형 주입 -> (A) 구성 알아보기 핀치(왕복) -> (B) 재는 핀치(한 방향, 놓은 뒤 0.9초) -> 가라앉은 레이어 -> 분석
async function releaseCell(v, vkey, scen, kind) {
  const U = UVARS[vkey]
  const { page, cdp } = v
  await page.bringToFront()
  const style = U.css ? await page.addStyleTag({ content: U.css }) : null
  for (const j of U.js ?? []) await page.evaluate(INJ[j])
  await page.evaluate(relInstall)
  await calm(v)
  const row = { dev: v.dev, board: kind, scen, variant: vkey }
  try {
    row.cam0 = await camOf(page)
    // (A) 움직이는 동안 레이어 든 것(색 표식) 알아보기: 왕복 핀치 한 번 + 한 번 스냅샷
    const comp = new Map()
    if (!SCEN[scen].pan) {
      await whileZooming(v, SCEN[scen].ratio, async () => {
        await freshTree(v)
        for (const l of await snapshot(v, v.L.latest, true)) {
          const set = comp.get(l.key) ?? new Set()
          l.flags.forEach((f) => set.add(f))
          comp.set(l.key, set)
        }
      })
    }
    await sleep(1000) // 놓은 뒤 풀림·가라앉음
    row.camAfterA = await camOf(page)
    if (Math.abs(row.camAfterA.s - row.cam0.s) > 0.02 * row.cam0.s) log(`    ! 왕복 뒤 배율이 어긋남 ${row.cam0.s} -> ${row.camAfterA.s}(재는 핀치의 시작 배율이 달라짐)`)
    // (B) 재는 핀치
    const restRows = await snapshot(v, await freshTree(v), false)
    row.rest = groupStats(restRows.map((l) => ({ chain: l.chain, w: l.w, h: l.h, draws: l.draws })), v.host)
    await sleep(400)
    v.L.rec = []
    await page.evaluate(() => window.__relStart())
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame'] })
    await sleep(150)
    const sBefore = (await camOf(page)).s
    const T0node = await pinchOnce(v, scen)
    await sleep(900)
    const pg = await page.evaluate(() => window.__relStop())
    const rec = v.L.rec
    v.L.rec = null // 가라앉은 레이어를 뜨는 freshTree가 알림을 섞지 않게
    const buf = await browser.stopTracing()
    // 가라앉은 레이어의 든 것(색 표식) + 구성. 표식은 지금 화면에서 다시 읽음(S2는 시작 때 이름표가 없어 tag 표식이 빠져 있음)
    SIGS = buildSigs(await page.evaluate(readSigs, v.run.dirs[0])).sigs
    const settledRows = await snapshot(v, await freshTree(v), true)
    v.L.rec = null
    const idFlags = new Map(settledRows.map((l) => [String(l.layerId), l.flags]))
    row.settled = groupStats(settledRows.map((l) => ({ chain: l.chain, w: l.w, h: l.h, draws: l.draws })), v.host)
    row.camSettled = await camOf(page)
    row.sBefore = sBefore
    row.layerLines = settledRows.filter((l) => l.draws).map(compLine)
    v.L.rec = rec
    Object.assign(row, await analyzeRelease(v, buf, pg, T0node, comp, idFlags))
    v.L.rec = null
    if (SETTLED_SHOT.has(vkey) && v.dev === 'phone' && kind === 'zone' && scen !== 'S2') {
      const f = `shot-release-${v.dev}-${kind}-${scen}-${vkey}-settled.png`
      const png = await page.screenshot({ path: join(DIR, f) })
      row.shot = f
      row.edge = await runner.evaluate(async (b64) => {
        const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
        const c = new OffscreenCanvas(bmp.width, bmp.height)
        const g = c.getContext('2d', { willReadFrequently: true })
        g.drawImage(bmp, 0, 0)
        const { data, width, height } = g.getImageData(0, 0, bmp.width, bmp.height)
        const lum = (k) => data[k] * 0.3 + data[k + 1] * 0.6 + data[k + 2] * 0.1
        let e = 0, n = 0
        for (let y = 1; y < height; y += 2)
          for (let x = 1; x < width; x += 2) {
            const i = (y * width + x) * 4
            e += Math.abs(lum(i) - lum(i - 4)) + Math.abs(lum(i) - lum(i - width * 4))
            n++
          }
        return +(e / n).toFixed(3)
      }, png.toString('base64'))
    }
  } finally {
    await style?.evaluate((el) => el.remove()).catch(() => {})
    try { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) } catch {}
  }
  result.release.push(row)
  if (row.error) return log(`[${v.dev}/${kind}/${scen}/${vkey}] 분석 실패: ${row.error}`)
  const s = row.summary, p = s.post.peak
  const jTxt = (j) => Object.entries(j ?? {}).map(([k, o]) => `${k}:${o.n}/${o.ms}ms`).join(' ')
  log(
    `[${v.dev}/${kind}/${scen}/${vkey}] 배율 ${row.sBefore.toFixed(2)}->${row.camSettled.s.toFixed(2)} | 놓은 뒤 최대 프레임 t=${p ? p.t : '-'}ms 래스터 ${p ? p.n : 0}개 ${p ? p.ms : 0}ms(레이어 ${p ? p.layers : 0}장·화면 ${p ? p.screens : 0}장 분, 몫 ${s.share ?? '-'}%, 둘째 ${s.post.second ? s.post.second.ms : '-'}ms) 몰림=${s.cluster ? '예' : '아니오'}` +
      ` | 놓은 뒤 0~600 합 ${s.post.n}개 ${s.post.ms}ms(프레임 ${s.post.frames}) | 핀치 중 프레임당 ${s.pinch.nPerFrame}개 ${s.pinch.msPerFrame}ms(최대 ${s.pinch.maxMs}ms)` +
      ` | 해제 ${row.timing.releaseAt}ms 점복귀 ${row.timing.dotsShownAt}ms 이름표 ${row.timing.tagsBefore}->${row.timing.tagsAfter}${row.timing.tagsAppearAt != null ? '(생김 ' + row.timing.tagsAppearAt + 'ms)' : ''} | 카메라 놓은 뒤 움직인 프레임 ${row.cam.moveFramesAfter} 최대 Δs ${row.cam.maxDs}`,
  )
  log(`    최대 프레임 판정: ${jTxt(p?.j)} | 150~450 구간: ${row.summary.near250.n}개 ${row.summary.near250.ms}ms ${jTxt(row.summary.near250.j)}`)
  if (row.topLayers.length) log(`    최대 프레임 레이어: ${row.topLayers.join(' || ')}`)
  log(`    레이어 놓기 전 [${row.layersBefore ? fmtGroups(row.layersBefore) : '?'}] -> 마지막 [${row.layersLast ? fmtGroups(row.layersLast) : '?'}] | 놓은 뒤 레이어 생김 ${row.turnover.born}·사라짐 ${row.turnover.died} | 가라앉은 뒤 [${fmtGroups(row.settled)}]`)
  if (row.edge !== undefined) log(`    가라앉은 뒤 화면 선명도(가장자리 에너지, 클수록 선명) ${row.edge} ${row.shot}`)
}

// Q8: 핀치 시작 직전·도중·놓은 뒤 400ms에 이름표 DOM이 있고 보이는지(스크린샷 + getBoundingClientRect)
const tagInfo = () =>
  v8page.evaluate(() => {
    const world = document.querySelector('[data-board-world]'), ov = document.querySelector('[data-board-over]')
    const tags = [...document.querySelectorAll('[data-diag="nametag"]')]
    const rows = tags.map((e) => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), disp: cs.display, vis: cs.visibility, op: cs.opacity, sc: +new DOMMatrixReadOnly(cs.transform).a.toFixed(3), inView: r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight }
    })
    return { s: +new DOMMatrixReadOnly(getComputedStyle(world).transform).a.toFixed(4), bs: ov ? ov.style.getPropertyValue('--board-s') : null, wc: world.style.willChange, mv: world.hasAttribute('data-board-moving'), n: tags.length, seen: rows.filter((r) => r.inView && r.vis !== 'hidden' && r.disp !== 'none' && +r.op > 0).length, sample: rows.slice(0, 3) }
  })
let v8page
async function q8Pass(v, scen) {
  v8page = v.page
  const { page, cdp } = v
  await page.bringToFront()
  await calm(v)
  const dir = `${v.dev}-${scen}`
  const out = { dev: v.dev, scen }
  out.pre = await tagInfo()
  await page.screenshot({ path: join(DIR, `shot-release-q8-${dir}-1pre.png`) })
  const { ratio } = SCEN[scen]
  const [d0, d1] = ratio >= 1 ? [100, 100 * ratio] : [100 / ratio, 100]
  const c = { x: Math.round(v.host.x + v.host.w / 2), y: Math.round(v.host.y + v.host.h / 2) }
  const pts = (d) => [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }]
  const mv = (d) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) })
  const N = 40
  let shot = null, shotDone = false
  for (let i = 1; i <= N; i++) {
    await mv(d0 + ((d1 - d0) * i) / N)
    if (i === 22) {
      out.mid = await tagInfo()
      shot = page.screenshot({ path: join(DIR, `shot-release-q8-${dir}-2mid.png`) }).then(() => (shotDone = true))
    }
    await sleep(16)
  }
  // 스크린샷이 끝날 때까지 손가락을 댄 채 아주 조금씩 흔들어 "움직이는 중" 상태를 유지
  for (let k = 0; shot && !shotDone && k < 200; k++) {
    await mv(d1 + (k % 2 ? 0.5 : -0.5))
    await sleep(16)
  }
  await shot
  out.end = await tagInfo()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await sleep(400)
  out.post400 = await tagInfo()
  await page.screenshot({ path: join(DIR, `shot-release-q8-${dir}-3post400.png`) })
  result.q8 = result.q8 ?? []
  result.q8.push(out)
  const f = (o) => `s=${o.s} board-s=${o.bs} 이름표 DOM ${o.n}개(보임 ${o.seen}) will-change='${o.wc}' moving=${o.mv}`
  log(`[Q8 ${v.dev}/${scen} ${SCEN[scen].desc}] 시작 직전: ${f(out.pre)} | 핀치 도중: ${f(out.mid)} | 핀치 끝(손가락 댄 채): ${f(out.end)} | 놓고 400ms: ${f(out.post400)}`)
  log(`    이름표 표본(도중): ${JSON.stringify(out.mid.sample)}`)
}

async function runRelease(A, state) {
  const sel = process.env.BOARD ?? 'both'
  const kinds = sel === 'both' ? ['zone', 'nozone'] : [sel]
  const scens = pick('SCEN', Object.keys(SCEN))
  for (const dev of devKeys) {
    log(`\n=== RELEASE ${dev} ${JSON.stringify(DEVICES[dev].ctx)} ===`)
    const boards = {}
    for (const k of kinds) {
      boards[k] = await buildBoard(A, `rel-${dev}-${k}`, k === 'zone')
      log(`판 ${boards[k].hash} (${k === 'zone' ? '터미널 1 + 폴더 카드 6 + 공유 구역 1' : '터미널 1 + 폴더 카드 6, 공유 구역 없음'})`)
    }
    if (dev === 'phone' && process.env.Q8 !== '0' && boards.zone) {
      log('\n-- Q8: 핀치 도중 이름표가 보이는지(U0 그대로)')
      for (const sc of scens) {
        try {
          const v = await openView(dev, state, boards.zone, sc)
          await q8Pass(v, sc)
        } catch (e) {
          log(`  Q8 ${dev}/${sc} 실패: ${e.message}`)
          result.errors.push(`q8 ${dev}/${sc}: ${e.message}`)
        }
        for (const c of CTXS.splice(0)) await c.close().catch(() => {})
        writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
      }
    }
    for (const kind of process.env.CELLS === '0' ? [] : kinds) {
      for (const sc of scens) {
        const vkeys = (varFilter.length ? varFilter : REL_PLAN[dev][kind]).filter((k) => UVARS[k])
        log(`\n-- ${dev}/${kind} ${sc} ${SCEN[sc].desc}: ${vkeys.join(',')}`)
        for (const vk of vkeys) {
          try {
            const v = await openView(dev, state, boards[kind], sc)
            const raw = await v.page.evaluate(readSigs, boards[kind].dirs[0])
            SIGS = buildSigs(raw).sigs
            await releaseCell(v, vk, sc, kind)
          } catch (e) {
            log(`[${dev}/${kind}/${sc}/${vk}] 실패: ${e.stack ?? e.message}`)
            result.errors.push(`${dev}/${kind}/${sc}/${vk}: ${e.message}`)
            result.release.push({ dev, board: kind, scen: sc, variant: vk, error: e.message })
          }
          for (const c of CTXS.splice(0)) await c.close().catch(() => {})
          writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
        }
      }
    }
  }
  // 요약표: 놓은 뒤 최대 프레임(래스터 개수/ms @ 그 프레임 시각, 몰림 O/X) · 놓은 뒤 0~600 합 ms
  for (const dev of devKeys)
    for (const kind of kinds) {
      const rows = result.release.filter((r) => r.dev === dev && r.board === kind && !r.error && r.summary)
      if (!rows.length) continue
      log(`\n== ${dev}/${kind}: 놓은 뒤 가장 무거운 한 프레임 "개수/ms @t ms 몰림" · [0~600ms 합 ms] ==`)
      log(['변형', ...scens].join(' | '))
      for (const vk of Object.keys(UVARS)) {
        const cells = scens.map((sc) => {
          const r = rows.find((x) => x.variant === vk && x.scen === sc)
          if (!r) return '-'
          const p = r.summary.post.peak
          return `${p ? p.n : 0}/${p ? p.ms : 0} @${p ? p.t : '-'} ${r.summary.cluster ? 'O' : 'X'} [${r.summary.post.ms}]`
        })
        if (cells.some((c) => c !== '-')) log([vk, ...cells].join(' | '))
      }
    }
  log('\n== 변형 뜻 ==')
  for (const [k, u] of Object.entries(UVARS)) log(`${k}: ${u.desc}`)
}

// =====================================================================================================
// START=1: 카메라 이동을 "시작하는 순간"(첫 이동 표식 0 기준 -60~+320ms) 측정 + 변형 V0~V9 (작업I 3차, 12-07, 터미널 카드 깜빡임)
// =====================================================================================================
if (START) result.start = []
if (START && APPEND && existsSync(JSON_OUT)) {
  const old = JSON.parse(readFileSync(JSON_OUT, 'utf8'))
  result.start = old.start ?? []
  result.errors = old.errors ?? []
}
const PSC = {
  P1: { s0: 0.6, kind: 'pan', ratio: 1.3, desc: '0.6 한 손가락 끌기 시작(배율 그대로; PC는 마우스 끌기)' },
  P2: { s0: 1.0, kind: 'pinch', ratio: 1.5, blur: true, focal: { x: 420, y: 330 }, desc: '1.0 -> 1.5 두 손가락 핀치 시작(PC는 Ctrl+휠) + 멈춘 뒤 터미널 선명도' },
  P3: { s0: 0.6, kind: 'seg', ratio: 1.3, desc: '0.6 배율 칸 [+] 한 번 누름(단계 확대 애니메이션)' },
  P4: { s0: 0.6, kind: 'dt', ratio: 1.3, desc: '0.6 두 번 탭 끌기 확대(두 번째 누름을 아래로 끌기)' },
}
const CSS_WORLD_KEEP = '[data-board-world] { will-change: transform !important }'
const CSS_UO_KEEP = '[data-board-under], [data-board-over] { will-change: transform !important }'
const CSS_UO_OFF = '[data-board-under], [data-board-over] { will-change: auto !important }'
const CSS_ALL_OFF = '[data-board-world], [data-board-under], [data-board-over] { will-change: auto !important }'
const VVARS = {
  V0: { desc: '그대로(옛 결과 = 1차 고친 상태, 12-07 = 2차: 세 층 늘 will-change + 점 opacity, 12-08부터 phone은 0.75 미만에서 will-change auto)' },
  V1: { css: CSS_ALL_KEEP, desc: '늘 레이어 셋: world·under·over 셋 다 늘 will-change: transform !important(시작·끝에 레이어 구성이 안 바뀜) = 앞 "놓는 순간"의 U8과 같은 조건' },
  V2: { css: CSS_WORLD_KEEP, desc: 'world만 늘: world만 늘 will-change, under·over는 앱대로(시작 때 올리고 끝에 풂)' },
  V3: { css: CSS_UO_OFF, desc: 'under·over 안 올림: 두 층 will-change를 auto !important로 무력화, world는 앱대로' },
  V4: { cssFn: (v) => `${item(v.run.id)} { will-change: transform !important }`, desc: '터미널만 늘 레이어: 터미널 카드(data-board-item)에 늘 will-change: transform' },
  V5: { cssFn: (v) => `${termSel(v.run.uid)} { will-change: transform !important }`, desc: '[추가] 터미널 몸(xterm 화면, data-term-uid)에 늘 will-change: transform' },
  V6: { css: CSS_DOTS_KEEP, desc: '[추가] 점 안 숨김: 움직이는 동안 점 숨김 무력화(후보 C 확인)' },
  V7: { css: CSS_UO_KEEP, desc: '[추가] under·over만 늘 레이어, world는 앱대로 = 시작 때 층 올리기(A)만 없앰, world 승격(B)은 그대로' },
  V8: { css: CSS_ALL_OFF, desc: '[추가] 셋 다 안 올림: world·under·over will-change를 auto !important로 무력화(시작 때 레이어 승격이 전혀 없는 때)' },
  V9: { cssFn: (v) => `${CSS_WORLD_KEEP}\n${item(v.run.id)} { will-change: transform !important }`, desc: '[추가] V2+V4: world 늘 레이어 + 터미널 카드 늘 레이어(under·over는 앱대로)' },
  V0r: { desc: 'V0 한 번 더(같은 조건 반복 = 측정 잡음 확인)' },
}
const START_PLAN = {
  phone: { zone: ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V0r'], nozone: ['V0', 'V1'] },
  pc: { zone: ['V0', 'V1', 'V3', 'V4', 'V0r'], nozone: ['V0'] },
}
const edgeOf = (png) =>
  runner.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const c = new OffscreenCanvas(bmp.width, bmp.height)
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(bmp, 0, 0)
    const { data, width, height } = g.getImageData(0, 0, bmp.width, bmp.height)
    const lum = (k) => data[k] * 0.3 + data[k + 1] * 0.6 + data[k + 2] * 0.1
    let e = 0, n = 0
    for (let y = 1; y < height; y += 1)
      for (let x = 1; x < width; x += 1) {
        const i = (y * width + x) * 4
        e += Math.abs(lum(i) - lum(i - 4)) + Math.abs(lum(i) - lum(i - width * 4))
        n++
      }
    return +(e / n).toFixed(3)
  }, png.toString('base64'))

// 시작 전 확인: 이 시나리오를 이 기기에서 할 수 있는지(없으면 이유)
async function startPrecheck(v, scen) {
  const S = PSC[scen]
  if (S.kind === 'dt' && v.dev !== 'phone') return 'PC는 두 번 탭 끌기를 안 함'
  if (S.kind === 'seg') {
    const r = await v.page.evaluate(() => {
      const e = document.querySelector('[data-zoom-seg]')
      if (!e) return '배율 칸이 없음'
      const b = e.getBoundingClientRect()
      return b.width > 0 && b.height > 0 && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight ? '' : `배율 칸이 화면 밖(${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)})`
    })
    return r
  }
  return ''
}
// 한 번 동작(시작 -> 놓기). 첫 이동 표식 직전에 __relArm. 돌려줌: 첫 이동·놓기를 보낸 노드 시계 시각
async function startGesture(v, scen) {
  const S = PSC[scen]
  const arm = (k) => v.page.evaluate((x) => window.__relArm(x), k)
  const touch = (type, pts) => v.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const c = { x: Math.round(v.host.x + v.host.w / 2), y: Math.round(v.host.y + v.host.h / 2) }
  const out = { tFirstNode: 0, tEndNode: 0 }
  if (S.kind === 'pan') {
    // 카드 없는 아래쪽 빈 곳, 마지막 몇 걸음은 줄여 관성(fling)이 안 붙게 감속(S4와 같음)
    let x = c.x, y = Math.round(v.host.y + v.host.h * 0.86)
    const steps = [...Array(30).fill([-3, -4]), [-1.5, -2], [-0.8, -1], [-0.4, -0.5], [-0.2, -0.25], [0, 0], [0, 0]]
    if (v.dev === 'phone') {
      await arm('touchmove')
      await touch('touchStart', [{ x, y, id: 1 }])
      for (const [i, [dx, dy]] of steps.entries()) {
        x += dx
        y += dy
        if (!i) out.tFirstNode = performance.now()
        await touch('touchMove', [{ x, y, id: 1 }])
        await sleep(16)
      }
      await touch('touchEnd', [])
    } else {
      await v.page.mouse.move(x, y)
      await arm('pointermove')
      await v.page.mouse.down()
      for (const [i, [dx, dy]] of steps.entries()) {
        x += dx
        y += dy
        if (!i) out.tFirstNode = performance.now()
        await v.page.mouse.move(x, y)
        await sleep(16)
      }
      await v.page.mouse.up()
    }
  } else if (S.kind === 'pinch') {
    const { ratio } = S
    if (v.dev === 'phone') {
      const [d0, d1] = ratio >= 1 ? [100, 100 * ratio] : [100 / ratio, 100]
      const N = 36
      const pts = (d) => [{ x: c.x - d / 2, y: c.y, id: 1 }, { x: c.x + d / 2, y: c.y, id: 2 }]
      await arm('touchmove')
      await touch('touchStart', pts(d0))
      for (let i = 1; i <= N; i++) {
        if (i === 1) out.tFirstNode = performance.now()
        await touch('touchMove', pts(d0 + ((d1 - d0) * i) / N))
        await sleep(16)
      }
      await touch('touchEnd', [])
    } else {
      const N = HALF, dy = Math.log(ratio) / N / 0.01
      await v.page.mouse.move(c.x, c.y)
      await arm('wheel')
      for (let i = 1; i <= N; i++) {
        if (i === 1) out.tFirstNode = performance.now()
        await v.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: 0, deltaY: -dy, modifiers: 2 })
        await sleep(16)
      }
    }
  } else if (S.kind === 'seg') {
    const r = await v.page.evaluate(() => { const b = document.querySelector('[data-zoom-seg]').getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height } })
    const x = Math.round(r.x + r.w * 0.8), y = Math.round(r.y + r.h / 2)
    await arm('seg')
    if (v.dev === 'phone') {
      await touch('touchStart', [{ x, y, id: 1 }])
      await sleep(40)
      out.tFirstNode = performance.now()
      await touch('touchEnd', [])
    } else {
      out.tFirstNode = performance.now()
      await v.page.mouse.click(x, y)
    }
  } else if (S.kind === 'dt') {
    // 첫 탭(빈 곳) -> 60ms 뒤 같은 자리를 다시 눌러 아래로 끌기(30걸음 x 2px, 1px당 log 0.01 = 배율 약 x1.8)
    const x = c.x, y = Math.round(v.host.y + v.host.h * 0.78)
    await touch('touchStart', [{ x, y, id: 1 }])
    await sleep(30)
    await touch('touchEnd', [])
    await sleep(60)
    await arm('touchmove')
    await touch('touchStart', [{ x, y, id: 1 }])
    for (let i = 1; i <= 30; i++) {
      if (i === 1) out.tFirstNode = performance.now()
      await touch('touchMove', [{ x, y: y + 2 * i, id: 1 }])
      await sleep(16)
    }
    await touch('touchEnd', [])
  }
  out.tEndNode = performance.now()
  return out
}

// 한 칸 분석: 첫 이동 표식(STA)·놓는 표식(REL, 마지막)을 0으로 프레임별 래스터(터미널 레이어 따로) + 레이어 생김·사라짐(터미널 따로)
async function analyzeStart(v, buf, pg, g, rec, comp, idFlags) {
  const events = JSON.parse(buf.toString()).traceEvents
  const sta = events.filter((e) => e.name === 'TimeStamp' && e.args?.data?.message === 'STA').map((e) => e.ts)
  const relt = events.filter((e) => e.name === 'TimeStamp' && e.args?.data?.message === 'REL').map((e) => e.ts)
  if (!sta.length) return { error: 'STA 표식(첫 이동)이 trace에 없음' }
  const Ts = Math.min(...sta)
  const Te = relt.length ? Math.max(...relt) : Ts
  const cache = new Map()
  const open = new Map(), tasks = []
  for (const e of events) {
    if (e.name !== 'RasterTask') continue
    const key = e.pid + ':' + e.tid
    const layerId = String(e.args?.tileData?.layerId)
    if (e.ph === 'X') tasks.push({ ts: e.ts, dur: e.dur ?? 0, layerId, pid: e.pid })
    else if (e.ph === 'B') open.set(key, { layerId, ts: e.ts })
    else if (e.ph === 'E' && open.has(key)) {
      const s = open.get(key)
      open.delete(key)
      tasks.push({ ts: s.ts, dur: e.ts - s.ts, layerId: s.layerId })
    }
  }
  const draws = []
  for (const t of events.filter((e) => e.name === 'DrawFrame').map((e) => e.ts).sort((a, b) => a - b)) if (!draws.length || t - draws[draws.length - 1] > 1000) draws.push(t)
  const chainFlags = new Map()
  for (const [k, set] of comp) {
    const c = k.split(' | ').slice(0, -1).join(' | ')
    const u = chainFlags.get(c) ?? new Set()
    set.forEach((f) => u.add(f))
    chainFlags.set(c, u)
  }
  const tinfo = new Map()
  const infoOf = async (layerId) => {
    if (tinfo.has(layerId)) return tinfo.get(layerId)
    const l = v.L.all.get(layerId)
    let o
    if (!l) o = { chain: '(모르는 레이어)', group: 'other', w: 0, h: 0, full: false, flags: [], how: 'none', isTerm: false }
    else {
      const d = await describe(v, l.backendNodeId, cache)
      const chain = d.chain || d.label
      const key = keyOf(d, l.width, l.height)
      let flags = idFlags.get(layerId), how = 'id'
      if (!flags && comp.has(key)) (flags = comp.get(key)), (how = 'key')
      if (!flags && chainFlags.has(chain)) (flags = chainFlags.get(chain)), (how = 'chain')
      if (!flags) (flags = []), (how = 'none')
      const full = l.width >= v.host.w * 0.9 && l.height >= v.host.h * 0.9
      o = { chain, group: groupOf(chain), w: Math.round(l.width), h: Math.round(l.height), full, flags: [...flags], how, isTerm: !!d.term || [...flags].includes('term') }
    }
    tinfo.set(layerId, o)
    return o
  }
  // 판정: dots(점) / overTag·overZone·overMix·over(위 층) / merged(구역 몸·바탕·전체 크기 층) / term(터미널이 든 레이어) / card / other
  const judgeOf = (o) => {
    if (o.group === 'back') return 'dots'
    if (o.group === 'over') {
      const t = o.flags.includes('tag'), z = o.flags.includes('zl') || o.flags.includes('zh')
      return t && z ? 'overMix' : t ? 'overTag' : z ? 'overZone' : 'over'
    }
    if (o.group === 'under' || o.full) return 'merged'
    if (o.isTerm) return 'term'
    return o.group === 'card' ? 'card' : 'other'
  }
  for (const id of new Set(tasks.map((t) => t.layerId))) await infoOf(id)
  const build = (T0, lo, hi) => {
    const rel = (ts) => (ts - T0) / 1000
    const frames = draws.filter((t) => rel(t) >= lo - 20 && rel(t) <= hi + 20).map((t) => ({ ts: t, t: r1(rel(t)), n: 0, ms: 0, j: {}, tn: 0, tms: 0, ids: new Map() }))
    const tail = { ts: Infinity, t: null, n: 0, ms: 0, j: {}, tn: 0, tms: 0, ids: new Map() }
    const byKey = new Map()
    for (const tk of tasks) {
      const r = rel(tk.ts)
      if (r < lo - 20 || r > hi + 20) continue
      const fi = frames.findIndex((f) => f.ts >= tk.ts)
      const fr = fi < 0 ? tail : frames[fi]
      const o = tinfo.get(tk.layerId)
      const ms = tk.dur / 1000
      fr.n++
      fr.ms += ms
      fr.ids.set(tk.layerId, o.w * o.h)
      if (o.isTerm) (fr.tn++, (fr.tms += ms))
      const j = judgeOf(o)
      const jj = (fr.j[j] ??= { n: 0, ms: 0 })
      jj.n++
      jj.ms += ms
      const k2 = `${fr.t ?? 'tail'}|${o.chain} ${o.w}x${o.h}${o.isTerm ? ' [터미널]' : ''} [${o.flags.join('+') || '-'}/${o.how}]`
      const b = byKey.get(k2) ?? { n: 0, ms: 0 }
      b.n++
      b.ms += ms
      byKey.set(k2, b)
    }
    if (tail.n) frames.push({ ...tail, t: frames.length ? r1(frames[frames.length - 1].t + 16.7) : 0, tail: true })
    for (const f of frames) {
      f.ms = r1(f.ms)
      f.tms = r1(f.tms)
      for (const o of Object.values(f.j)) o.ms = r1(o.ms)
      f.layers = f.ids.size
      f.screens = r1([...f.ids.values()].reduce((a, x) => a + x, 0) / (v.host.w * v.host.h))
      delete f.ids
      delete f.ts
    }
    return { frames, byKey }
  }
  const jAgg = (arr) => {
    const o = {}
    for (const f of arr) for (const [k, x] of Object.entries(f.j)) (o[k] ??= { n: 0, ms: 0 }), (o[k].n += x.n), (o[k].ms = r1(o[k].ms + x.ms))
    return o
  }
  const sumOf = (frames, lo, hi) => {
    const a = frames.filter((f) => f.t >= lo && f.t <= hi)
    const sorted = [...a].sort((x, y) => y.ms - x.ms)
    const peak = sorted[0] ?? null, second = sorted[1] ?? null
    return {
      frames: a.length, n: a.reduce((x, f) => x + f.n, 0), ms: r1(a.reduce((x, f) => x + f.ms, 0)), tn: a.reduce((x, f) => x + f.tn, 0), tms: r1(a.reduce((x, f) => x + f.tms, 0)), termFrames: a.filter((f) => f.tn > 0).length,
      firstTermAt: (a.find((f) => f.tn > 0) ?? {}).t ?? null,
      peak: peak && { t: peak.t, n: peak.n, ms: peak.ms, j: peak.j, layers: peak.layers, screens: peak.screens, tn: peak.tn, tms: peak.tms },
      second: second && { t: second.t, n: second.n, ms: second.ms }, j: jAgg(a),
    }
  }
  const S = build(Ts, -60, 700)
  const R = build(Te, -20, 620)
  const span = (Te - Ts) / 1000 // 첫 이동 ~ 놓기(ms)
  const start = sumOf(S.frames, 0, 300)
  const base = span - 60 > 380 ? sumOf(S.frames, 350, span - 60) : null // 움직이는 동안 기준선(시작 효과가 지난 뒤)
  const baseF = base && base.frames ? { nPerFrame: r1(base.n / base.frames), msPerFrame: r1(base.ms / base.frames), tnPerFrame: r1(base.tn / base.frames) } : null
  start.cluster = !!start.peak && start.peak.t <= 120 && start.peak.ms >= 2 * Math.max(start.second?.ms ?? 0, baseF?.msPerFrame ?? 0, 0.5) // 시작 몰림: 120ms 안 최대 프레임이 둘째·기준선의 2배 이상
  const release = sumOf(R.frames, 0, 600)
  release.cluster = !!release.peak && release.peak.t >= 150 && release.peak.t <= 450 && release.peak.ms >= 2 * Math.max(release.second?.ms ?? 0, 0.5)
  const near250 = sumOf(R.frames, 150, 450)
  const topOf = (T, peak) => [...T.byKey].filter(([k]) => peak && k.startsWith(peak.t + '|')).sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([k, o]) => `${k.split('|').slice(1).join('|')} ${o.n}개 ${r1(o.ms)}ms`)
  // 레이어 나무 변화(알림 도착 시각, 노드 시계): 시작 -60~300 / 놓은 뒤 0~600 의 생김·사라짐(터미널 따로)
  const lay = { start: { born: 0, died: 0, bornTerm: 0, diedTerm: 0, bornDrawn: 0, diedDrawn: 0, bornList: [], diedList: [] }, release: { born: 0, died: 0, bornTerm: 0, diedTerm: 0, bornDrawn: 0, diedDrawn: 0 }, sizes: {} }
  let prev = null
  const termOfLayer = new Map()
  for (const r of rec ?? []) {
    const cur = new Map()
    for (const l of r.layers) {
      const d = await describe(v, l.backendNodeId, cache)
      cur.set(l.layerId, { chain: d.chain || d.label, w: Math.round(l.width), h: Math.round(l.height), draws: l.drawsContent, term: !!d.term })
    }
    if (prev) {
      const tS = r.tn - g.tFirstNode, tE = r.tn - g.tEndNode
      const born = [...cur].filter(([id]) => !prev.has(id)).map(([, x]) => x)
      const died = [...prev].filter(([id]) => !cur.has(id)).map(([, x]) => x)
      if (tS >= -60 && tS <= 300) {
        const L = lay.start
        L.born += born.length
        L.died += died.length
        L.bornTerm += born.filter((x) => x.term).length
        L.diedTerm += died.filter((x) => x.term).length
        L.bornDrawn += born.filter((x) => x.draws).length
        L.diedDrawn += died.filter((x) => x.draws).length
        const fmt = (x, t) => `${Math.round(t)}ms ${x.chain} ${x.w}x${x.h}${x.draws ? ' 그림' : ''}${x.term ? ' 터미널' : ''}`
        for (const x of born) L.bornList.push(fmt(x, tS))
        for (const x of died) L.diedList.push(fmt(x, tS))
      }
      if (tE >= 0 && tE <= 600) {
        const L = lay.release
        L.born += born.length
        L.died += died.length
        L.bornTerm += born.filter((x) => x.term).length
        L.diedTerm += died.filter((x) => x.term).length
        L.bornDrawn += born.filter((x) => x.draws).length
        L.diedDrawn += died.filter((x) => x.draws).length
      }
    }
    prev = cur
    const tS = r.tn - g.tFirstNode
    if (tS >= -60 && tS <= 300) lay.sizes[Math.round(tS)] = { total: r.layers.length, drawn: r.layers.filter((l) => l.drawsContent).length, term: [...cur.values()].filter((x) => x.term).length }
  }
  lay.start.bornList = lay.start.bornList.slice(0, 14)
  lay.start.diedList = lay.start.diedList.slice(0, 14)
  // 시계열(카메라·점·will-change)
  const F = pg.frames.map((f) => ({ ...f, t: f.t - pg.tStart }))
  const sAt = (t) => { const f = [...F].reverse().find((x) => x.t <= t); return f ? +f.s.toFixed(4) : null }
  const wcAt = F.find((f) => f.t >= -30 && (f.mv === undefined ? f.wc === 'transform' : f.mv)) // 앱이 "움직이는 중"을 켠 프레임(2차 = data-board-moving)
  const dotsHide = F.find((f) => f.t >= -30 && (f.dots === 'hidden' || (f.dotsCs != null && f.dotsCs < 0.01)))
  const timing = {
    inputToCam: pg.tInput !== null && pg.tStart !== null ? r1(pg.tStart - pg.tInput) : null, // 첫 입력 이벤트 -> 앱이 카메라를 움직이기 시작(will-change 올림)
    camMoveAt: (() => { const i = F.findIndex((f, k) => k && f.t >= -30 && (Math.abs(f.s - F[k - 1].s) > 1e-5 || Math.abs(f.e - F[k - 1].e) > 0.05 || Math.abs(f.f - F[k - 1].f) > 0.05)); return i < 0 ? null : r1(F[i].t) })(), // 화면에 처음 카메라가 달라진 프레임
    wcWorldAt: wcAt ? r1(wcAt.t) : null, wcUnderAt: F.find((f) => f.t >= -30 && f.wcU === 'transform' && f.mv === undefined)?.t ?? null, // 2차 앱은 늘 transform이라 의미 없음 -> null dotsHideAt: dotsHide ? r1(dotsHide.t) : null,
    sStart: sAt(-1), s300: sAt(300), sEnd: F.length ? +F[F.length - 1].s.toFixed(4) : null, gestureMs: r1(span),
    firstFrameT: F.length ? r1(F[0].t) : null,
  }
  // 메인 스레드(렌더러) 긴 일: 시작 -60~320ms 안에서 길이순(레이아웃·페인트·레이어화·이벤트 처리)
  const rp = new Map()
  for (const t of tasks) rp.set(t.pid, (rp.get(t.pid) ?? 0) + 1)
  const rpid = [...rp].sort((a, b) => b[1] - a[1])[0]?.[0]
  const mainTids = new Set(events.filter((e) => e.name === 'thread_name' && e.pid === rpid && e.args?.name === 'CrRendererMain').map((e) => e.tid))
  const MAIN_NAMES = new Set(['Layout', 'UpdateLayoutTree', 'Paint', 'PrePaint', 'Layerize', 'Commit', 'FunctionCall', 'EventDispatch', 'RunTask', 'HitTest', 'IntersectionObserverController::computeIntersections'])
  const mainTop = events
    .filter((e) => e.ph === 'X' && e.pid === rpid && mainTids.has(e.tid) && MAIN_NAMES.has(e.name) && (e.dur ?? 0) >= 3000 && (e.ts - Ts) / 1000 >= -60 && (e.ts - Ts) / 1000 <= 320)
    .sort((a, b) => b.dur - a.dur)
    .slice(0, 8)
    .map((e) => `${e.name}${e.args?.data?.type ? ':' + e.args.data.type : ''}@${r1((e.ts - Ts) / 1000)}ms ${r1(e.dur / 1000)}ms`)
  return { mainTop, T0us: Ts, TeUs: Te, tasks: tasks.length, drawFrames: draws.length, framesStart: S.frames.filter((f) => f.t >= -60 && f.t <= 320), summary: { start, base: baseF, release, near250: { n: near250.n, ms: near250.ms, j: near250.j } }, topStart: topOf(S, start.peak), topRelease: topOf(R, release.peak), lay, timing }
}

// 한 칸: 새 화면 -> 변형 주입 -> (A) 구성 알아보기(핀치 왕복) -> (B) 재는 한 번 동작(시작 ... 놓기) -> 가라앉은 레이어 -> 분석
async function startCell(v, vkey, scen, kind) {
  const V = VVARS[vkey], S = PSC[scen]
  const { page, cdp } = v
  await page.bringToFront()
  const row = { dev: v.dev, board: kind, scen, variant: vkey }
  const skip = await startPrecheck(v, scen)
  if (skip) {
    row.skipped = skip
    result.start.push(row)
    return log(`[${v.dev}/${kind}/${scen}/${vkey}] 건너뜀: ${skip}`)
  }
  const css = V.cssFn ? V.cssFn(v) : V.css
  const style = css ? await page.addStyleTag({ content: css }) : null
  await page.evaluate(relInstall)
  await calm(v)
  try {
    row.cam0 = await camOf(page)
    const comp = new Map()
    await whileZooming(v, S.ratio, async () => {
      await freshTree(v)
      for (const l of await snapshot(v, v.L.latest, true)) {
        const set = comp.get(l.key) ?? new Set()
        l.flags.forEach((f) => set.add(f))
        comp.set(l.key, set)
      }
    })
    await sleep(1000)
    row.camAfterA = await camOf(page)
    if (Math.abs(row.camAfterA.s - row.cam0.s) > 0.02 * row.cam0.s) log(`    ! 왕복 뒤 배율이 어긋남 ${row.cam0.s} -> ${row.camAfterA.s}(재는 동작의 시작 배율이 달라짐)`)
    const restRows = await snapshot(v, await freshTree(v), false)
    row.rest = groupStats(restRows.map((l) => ({ chain: l.chain, w: l.w, h: l.h, draws: l.draws })), v.host)
    await sleep(400)
    v.L.rec = []
    await page.evaluate(() => window.__relStart())
    await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame'] })
    await sleep(150)
    row.sBefore = (await camOf(page)).s
    const g = await startGesture(v, scen)
    await sleep(900)
    const pg = await page.evaluate(() => window.__relStop())
    const rec = v.L.rec
    v.L.rec = null
    const buf = await browser.stopTracing()
    SIGS = buildSigs(await page.evaluate(readSigs, v.run.dirs[0])).sigs
    const settledRows = await snapshot(v, await freshTree(v), true)
    v.L.rec = null
    const idFlags = new Map(settledRows.map((l) => [String(l.layerId), l.flags]))
    row.settled = groupStats(settledRows.map((l) => ({ chain: l.chain, w: l.w, h: l.h, draws: l.draws })), v.host)
    row.camSettled = await camOf(page)
    Object.assign(row, await analyzeStart(v, buf, pg, g, rec, comp, idFlags))
    if (S.blur && v.dev === 'phone') {
      const clip = await page.evaluate(() => {
        const b = document.querySelector('[data-term-uid]').getBoundingClientRect()
        const x = Math.max(0, b.x), y = Math.max(0, b.y), r = Math.min(innerWidth, b.right), btm = Math.min(innerHeight, b.bottom)
        return { x, y, width: r - x, height: btm - y }
      })
      if (clip.width > 20 && clip.height > 20) {
        const f = `shot-start-${v.dev}-${kind}-${scen}-${vkey}-settled.png`
        const png = await page.screenshot({ path: join(DIR, f), clip })
        row.shot = f
        row.edge = await edgeOf(png)
        row.edgeClip = `${Math.round(clip.width)}x${Math.round(clip.height)}`
        const fp = await page.screenshot(['V0', 'V1', 'V2', 'V4'].includes(vkey) ? { path: join(DIR, `shot-start-${v.dev}-${kind}-${scen}-${vkey}-full.png`) } : {})
        row.edgeAll = await edgeOf(fp)
      }
    }
  } finally {
    await style?.evaluate((el) => el.remove()).catch(() => {})
    try { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) } catch {}
  }
  result.start.push(row)
  if (row.error) return log(`[${v.dev}/${kind}/${scen}/${vkey}] 분석 실패: ${row.error}`)
  const s = row.summary, p = s.start.peak, rp = s.release.peak
  const jTxt = (j) => Object.entries(j ?? {}).map(([k, o]) => `${k}:${o.n}/${o.ms}ms`).join(' ')
  log(
    `[${v.dev}/${kind}/${scen}/${vkey}] 배율 ${row.sBefore.toFixed(2)}->${row.camSettled.s.toFixed(2)} | 시작 뒤 최대 프레임 t=${p ? p.t : '-'}ms 래스터 ${p ? p.n : 0}개 ${p ? p.ms : 0}ms(레이어 ${p ? p.layers : 0}장·화면 ${p ? p.screens : 0}장 분, 터미널 ${p ? p.tn : 0}개 ${p ? p.tms : 0}ms, 둘째 ${s.start.second ? s.start.second.ms : '-'}ms) 몰림=${s.start.cluster ? '예' : '아니오'}` +
      ` | 시작 0~300 합 ${s.start.n}개 ${s.start.ms}ms 터미널 ${s.start.tn}개 ${s.start.tms}ms(프레임 ${s.start.termFrames}, 첫 ${s.start.firstTermAt}ms) | 움직이는 중 프레임당 ${s.base ? `${s.base.nPerFrame}개 ${s.base.msPerFrame}ms 터미널 ${s.base.tnPerFrame}` : '-'}` +
      ` | 놓은 뒤 최대 t=${rp ? rp.t : '-'}ms ${rp ? rp.n : 0}개 ${rp ? rp.ms : 0}ms 터미널 ${rp ? rp.tn : 0}개 몰림=${s.release.cluster ? '예' : '아니오'}(0~600 합 ${s.release.n}개 ${s.release.ms}ms 터미널 ${s.release.tn}개)` +
      ` | 첫 입력 -> 카메라 시작 ${row.timing.inputToCam}ms · 카메라 처음 달라진 프레임 +${row.timing.camMoveAt}ms · 점 숨김 +${row.timing.dotsHideAt}ms`,
  )
  log(`    시작 최대 프레임 판정: ${jTxt(p?.j)} | 시작 0~300 판정: ${jTxt(s.start.j)}`)
  if (row.mainTop.length) log(`    메인 스레드 긴 일(시작 -60~320): ${row.mainTop.join(' | ')}`)
  if (row.topStart.length) log(`    시작 최대 프레임 레이어: ${row.topStart.join(' || ')}`)
  log(`    레이어 시작(-60~300) 생김 ${row.lay.start.born}(그림 ${row.lay.start.bornDrawn}, 터미널 ${row.lay.start.bornTerm})·사라짐 ${row.lay.start.died}(그림 ${row.lay.start.diedDrawn}, 터미널 ${row.lay.start.diedTerm}) | 놓은 뒤(0~600) 생김 ${row.lay.release.born}(터미널 ${row.lay.release.bornTerm})·사라짐 ${row.lay.release.died}(터미널 ${row.lay.release.diedTerm}) | 가만히 [${fmtGroups(row.rest)}] -> 가라앉은 뒤 [${fmtGroups(row.settled)}]`)
  if (row.lay.start.bornList.length) log(`    시작에 생긴 레이어: ${row.lay.start.bornList.join(' || ')}`)
  if (row.lay.start.diedList.length) log(`    시작에 사라진 레이어: ${row.lay.start.diedList.join(' || ')}`)
  if (row.edge !== undefined) log(`    가라앉은 뒤 선명도(가장자리 에너지, 클수록 선명) 터미널 ${row.edge} (${row.edgeClip}) 화면 전체 ${row.edgeAll} ${row.shot}`)
}

async function runStart(A, state) {
  const sel = process.env.BOARD ?? 'zone'
  const kinds = sel === 'both' ? ['zone', 'nozone'] : [sel]
  for (const dev of devKeys) {
    log(`\n=== START ${dev} ${JSON.stringify(DEVICES[dev].ctx)} ===`)
    const scens = process.env.SCEN ? pick('SCEN', Object.keys(PSC)) : dev === 'phone' ? Object.keys(PSC) : ['P1', 'P2', 'P3']
    const boards = {}
    for (const k of kinds) {
      boards[k] = await buildBoard(A, `start-${dev}-${k}`, k === 'zone')
      log(`판 ${boards[k].hash} (${k === 'zone' ? '터미널 1(글자 가득) + 폴더 카드 6 + 공유 구역 1' : '터미널 1 + 폴더 카드 6, 공유 구역 없음'})`)
    }
    for (const kind of kinds) {
      for (const sc of scens) {
        const vkeys = (varFilter.length ? varFilter : START_PLAN[dev][kind]).filter((k) => VVARS[k])
        log(`\n-- ${dev}/${kind} ${sc} ${PSC[sc].desc}: ${vkeys.join(',')}`)
        for (const vk of vkeys) {
          try {
            const v = await openView(dev, state, boards[kind], sc)
            const raw = await v.page.evaluate(readSigs, boards[kind].dirs[0])
            SIGS = buildSigs(raw).sigs
            await startCell(v, vk, sc, kind)
          } catch (e) {
            log(`[${dev}/${kind}/${sc}/${vk}] 실패: ${e.stack ?? e.message}`)
            result.errors.push(`${dev}/${kind}/${sc}/${vk}: ${e.message}`)
            result.start.push({ dev, board: kind, scen: sc, variant: vk, error: e.message })
          }
          for (const c of CTXS.splice(0)) await c.close().catch(() => {})
          writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
        }
      }
    }
  }
  log('\n== 변형 뜻 ==')
  for (const [k, u] of Object.entries(VVARS)) log(`${k}: ${u.desc}`)
  log('\n== 시나리오 뜻 ==')
  for (const [k, u] of Object.entries(PSC)) log(`${k}: ${u.desc}`)
}

const hard = setTimeout(async () => {
  log(`시간 초과(${RELEASE || START ? 70 : 40}분) — 중단하고 정리`)
  await env?.stop().catch(() => {})
  process.exit(2)
}, (RELEASE || START ? 70 : 40) * 60_000)
hard.unref()

let failed = false
try {
  env = await startEnv(log)
  const A = await env.makeUser('f3tag-a')
  inst = await env.startWorker(A)
  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  const flags = (process.env.FLAGS ?? '').split(' ').filter(Boolean)
  browser = await chromium.launch({ executablePath: process.env.CHROME ?? exe, headless: true, args: ['--no-sandbox', ...flags] })
  const bs = await browser.newBrowserCDPSession()
  const sys = await bs.send('SystemInfo.getInfo').catch(() => null)
  result.gpu = sys ? { gpu_compositing: sys.gpu.featureStatus?.gpu_compositing, rasterization: sys.gpu.featureStatus?.rasterization } : {}
  log(`chrome ${browser.version()} ${JSON.stringify(result.gpu)} flags=${flags.join(' ') || '(없음)'}`)

  const wctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const warm = await wctx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await loginUI(warm, 'f3tag-a')
  const state = await wctx.storageState()
  await wctx.close()
  const rctx = await browser.newContext({ viewport: { width: 800, height: 600 }, storageState: state })
  runner = await rctx.newPage()
  await runner.goto(WEB_URL + '/')
  await runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)

  if (RELEASE) await runRelease(A, state)
  if (START) await runStart(A, state)
  for (const dev of RELEASE || START ? [] : devKeys) {
    log(`\n=== ${dev} ${JSON.stringify(DEVICES[dev].ctx)} ===`)
    const board = await buildBoard(A, `tags-${dev}`)
    log(`판 ${board.hash}: 터미널 1 + 폴더 카드 ${board.dirs.length} + 구역 1`)
    for (const range of rangeKeys) {
      const vkeys = (varFilter.length ? varFilter : RANGES[range].vars).filter((k) => VARIANTS[k])
      log(`\n-- ${dev} ${range} ${RANGES[range].desc}: ${vkeys.join(',')}`)
      let first = true, vShot = null
      for (const vkey of vkeys) {
        // 변형마다 새 화면: 한 화면에서 이어 돌리면 핀치마다 쌓이는 스타일 규칙 때문에 뒤 칸일수록 프레임이 줄어 비교가 흔들림
        const v = await openView(dev, state, board, range)
        const raw = await v.page.evaluate(readSigs, board.dirs[0])
        const built = buildSigs(raw)
        SIGS = built.sigs
        if (first) {
          log(`   카메라 시작 ${v.cam} (보드 칸 ${Math.round(v.host.w)}x${Math.round(v.host.h)})`)
          result.sigs[`${dev}.${range}`] = { raw, used: built.sigs, dup: built.dup }
          log(`   색 표식: ${built.sigs.map((s) => `${s.name}=${s.c.join(',')}`).join(' ')}${built.dup.length ? ' | 같은 색(구별 못 함): ' + built.dup.join(', ') : ''} | 이름표 배경 원문 ${(raw.tagCss ?? []).join(' / ') || '(이름표 없음)'}`)
        }
        if (PROBE) {
          await measure(v, 'T0', true)
          for (const c of result.comp) for (const l of c.layers) log(`   [${c.dev}/${c.range}/${c.state}] ${l}`)
          writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
          throw new Error('PROBE 끝')
        }
        await measure(v, vkey, first)
        first = false
        writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
        if (SHOTS && range === 'R2' && vkey === 'T0') await shotPass(v)
        for (const c of CTXS.splice(0)) await c.close().catch(() => {})
      }
    }
    for (const c of result.comp.filter((c) => c.dev === dev)) {
      log(`\n구성 [${c.dev}/${c.range}/${c.state}]`)
      for (const l of c.layers) log('  ' + l)
    }
  }
} catch (e) {
  failed = !String(e?.message).includes('PROBE 끝')
  log((failed ? '실패: ' : '') + (e?.stack ?? String(e)))
} finally {
  for (const c of CTXS.splice(0)) await c.close().catch(() => {})
  await browser?.close().catch(() => {})
  await env?.stop().catch((e) => log('정리 실패: ' + e.message))
}

// ---- 요약: 프레임당 래스터 작업 수 ----
const cols = [['전체', 'total'], ['디렉토리', 'dir'], ['이름표', 'tag'], ['구역몸', 'zb'], ['구역이름표', 'zl'], ['구역손잡이', 'zh'], ['터미널', 'term'], ['모름', 'unk']]
for (const dev of devKeys)
  for (const range of rangeKeys) {
    const rows = result.rows.filter((r) => r.dev === dev && r.range === range)
    if (!rows.length) continue
    log(`\n== ${dev} ${range} ${RANGES[range].desc}: 프레임당 래스터 작업 수(레이어에 든 것별. 한 레이어에 합쳐진 것은 각각에 셈) ==`)
    log(['변형', ...cols.map((c) => c[0]), 'ms/프레임', '커밋/프레임', '이름표 생성/삭제', '클래스', '새 스타일'].join(' | '))
    for (const r of rows) {
      const t = r.trace
      log([r.variant, ...cols.map(([, k]) => per(t.by[k].n, t.frames)), per(t.by.total.ms, t.frames), per(t.dom.commits, t.frames), `${t.dom.added}/${t.dom.removed}`, t.dom.cls, t.dom.sty].join(' | '))
    }
  }
if (!RELEASE && !START) {
  log('\n== 변형 뜻 ==')
  for (const [k, v] of Object.entries(VARIANTS)) log(`${k}: ${v.desc}`)
}
writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
if (result.errors.length) log('페이지 오류: ' + [...new Set(result.errors)].slice(0, 5).join(' / '))
if (env?.leftPids?.length) log('남은 프로세스: ' + env.leftPids.join(','))
log(`결과: ${JSON_OUT}\n로그: ${LOG}`)
process.exit(failed ? 1 : 0)
