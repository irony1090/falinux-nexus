// 진단: 폰 핀치 중 이름표(NameTags)·디렉토리 카드·공유 구역이 깜빡이는 원인(CDP LayerTree + 래스터 추적) + 변형 비교(src는 안 고침, 페이지에 CSS·JS 주입).
// 환경 = f3-env(임시 DB + desk 5051 + 시험용 worker + vite 5062). f3-layers.mjs를 바탕으로 한 자체 완결 스크립트(f3-layers는 import하면 바로 실행돼서 공용 함수를 복사함)
// 실행: node scripts/check/f3-tags.mjs   결과: scripts/check/out/f3-tags/(run.log·result.json·shot-*.png)
// 환경변수: DEV=phone,pc RANGE=R1,R2,R3 VAR=T0,T1,... (골라 실행) PROBE=1(구성만 보고 끝) SHOTS=0(스크린샷 끔) TAG=결과 꼬리표 FLAGS="크롬 인자" DESK_BIN·WORKER_BIN KEEP=1
// 주의: headless(소프트웨어 래스터)는 흰 칸(타일 지연) 자체를 재현하지 않는다. 여기서 재는 것은 레이어 구성과 래스터 작업량
import { chromium } from 'playwright-core'
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { OUT, sleep } from './lib.mjs'
import { PW, WEB_URL, mkNode, startEnv } from './f3-env.mjs'

const DIR = join(OUT, 'f3-tags')
mkdirSync(DIR, { recursive: true })
const TAG = process.env.TAG ? '-' + process.env.TAG : ''
const LOG = join(DIR, `run${TAG}.log`)
const JSON_OUT = join(DIR, `result${TAG}.json`)
writeFileSync(LOG, '')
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
// body[data-mv] = 카메라가 움직이는 동안(world에 인라인 will-change가 있는 동안, 아래 WATCH가 붙임). 이름표 = WATCH가 data-diag="nametag"를 붙임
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
async function buildBoard(A, name) {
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
  run.zone = (await A.must('POST', `/boards/${hash}/zones`, { name: '공유 구역', x: 320, y: 544, w: 640, h: 464 })).id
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
    const mv = /will-change/.test(world.getAttribute('style') || '')
    if (mv && !fz.on) fz.s = new DOMMatrixReadOnly(getComputedStyle(world).transform).a
    fz.on = mv
    if (document.body.hasAttribute('data-mv') !== mv) document.body.toggleAttribute('data-mv', mv)
    let css = ''
    if (mv && fz.tags) css += `[data-diag="nametag"] { transform: scale(${1 / fz.s}) !important }\n`
    if (mv && fz.zone) css += `[data-board-over] { --board-s: ${fz.s} !important }\n`
    if (st.textContent !== css) st.textContent = css
  }
  if (world) new MutationObserver(apply).observe(world, { attributes: true, attributeFilter: ['style'] })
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
    await page.waitForSelector(`[data-zone="${run.zone}"]`, { timeout: 15000, state: 'attached' })
  }
  await open('0,0,1')
  const host = await page.evaluate(() => { const r = document.querySelector('[data-board-host]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })
  const s0 = RANGES[range].s0
  const cam = `${Math.round(host.w / 2 - FOCAL.x * s0)},${Math.round(host.h / 2 - FOCAL.y * s0)},${s0}`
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
  const view = { dev, range, page, cdp, run, host, cam, L: { latest: null, all: new Map(), win: null } }
  cdp.on('LayerTree.layerTreeDidChange', ({ layers }) => {
    if (!layers) return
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
  return { label: label(el), chain: chain.join(' < ') }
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
      if (w.style.willChange === 'transform') m.inline++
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
      ` | 프레임 ${t.frames} 배율 ${t.watch.smin.toFixed(2)}~${t.watch.smax.toFixed(2)} 경계(0.5) 넘음 ${t.watch.cross}번 world will-change ${t.watch.inline}/${t.watch.n}` +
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

const hard = setTimeout(async () => {
  log('시간 초과(40분) — 중단하고 정리')
  await env?.stop().catch(() => {})
  process.exit(2)
}, 40 * 60_000)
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

  for (const dev of devKeys) {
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
log('\n== 변형 뜻 ==')
for (const [k, v] of Object.entries(VARIANTS)) log(`${k}: ${v.desc}`)
writeFileSync(JSON_OUT, JSON.stringify(result, null, 1))
if (result.errors.length) log('페이지 오류: ' + [...new Set(result.errors)].slice(0, 5).join(' / '))
if (env?.leftPids?.length) log('남은 프로세스: ' + env.leftPids.join(','))
log(`결과: ${JSON_OUT}\n로그: ${LOG}`)
process.exit(failed ? 1 : 0)
