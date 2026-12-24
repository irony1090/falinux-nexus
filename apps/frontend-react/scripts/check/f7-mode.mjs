// F7 시험 묶음 mode(AM(관리 탁자 모드)): /admin·/devices·/updater의 이동 모드 · 선택 모드 · 간이 이동 모드. 위치 판은 없음. 사용자 탁자(f10·f14)와 같은 표지
// SHOTS=1이면 out/f7/look-am-*.png
import {
  LIST, LIST_KEYS, account, blankPoint, card, cardAt, camOf, check, expect, go, headBlank, keysOn, layout, look, open, pathOf, rawT, rectOf, round, info, rs, selectedKey, settle, skip, sleep, step, textOf, touchOf, waitFor,
} from './f7-lib.mjs'
import { altKey, altTwice, ctrlTwice } from './lib.mjs'

// 왼쪽 = 회원 목록(펼침), 가운데 = 일반 카드 둘, 오른쪽 = 접은 목록 셋. 832 이후 아래쪽은 빈 바탕. cam 0,0,1에서 카드 좌표 = 화면 좌표
const LAY = [
  LIST,
  ['new', 448, 0, 368, 288, 'list'],
  ['df4-chk', 448, 320, 368, 288, 'list'],
  ['ldev', 848, 0, 416, 640, null, true],
  ['lpage', 848, 96, 416, 640, null, true],
  ['lenv', 848, 192, 416, 640, null, true],
]
const BG = { x: 1060, y: 420 }
const WAIT = ['list', 'new', 'df4-chk', 'ldev', 'lpage', 'lenv']

// ===== 화면 읽기 =====
const UI = () => {
  const q = (s) => document.querySelector(s)
  return {
    cam: !!q('[data-cam-pill]'),
    camFrame: !!q('[data-cam-frame]'),
    sel: !!q('[data-sel-pill]'),
    selFrame: !!q('[data-sel-frame]'),
    qPill: !!q('[data-quick-pill]'),
    qFrame: !!q('[data-cam-quick]'),
    pad: !!q('[data-quick-pad]:not([data-quick-ghost])'),
    toggle: !!q('[data-cam-toggle]'),
    panel: !!q('[data-spot-panel]'),
    gauge: q('[data-hold-gauge]')?.getAttribute('data-hold-gauge') ?? null,
    n: q('[data-sel-count]') ? Number(q('[data-sel-count]').getAttribute('data-sel-count')) : null,
    picked: [...document.querySelectorAll('[data-board-picked]')].map((e) => e.getAttribute('data-board-item')).sort().join(),
    area: q('[data-board-area]') ? q('[data-board-area]').getAttribute('data-board-area') : null,
  }
}
const ui = (p) => p.evaluate(UI)
const brief = (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== false && v !== null && v !== ''))
const normal = (s) => s.toggle && !s.cam && !s.camFrame && !s.sel && !s.selFrame && !s.qPill && !s.qFrame && !s.pad && !s.panel && !s.gauge && !s.picked
const camOn = (s) => s.cam && s.camFrame && !s.sel && !s.selFrame && !s.qPill && !s.pad && !s.qFrame && !s.panel
const selOn = (s) => s.sel && s.selFrame && !s.cam && !s.camFrame && !s.qPill && !s.pad && !s.panel
const quickOn = (s) => s.qPill && s.qFrame && s.pad && !s.cam && !s.sel && !s.selFrame && !s.panel
async function isUi(p, name, pred, ms = 3000) {
  await waitFor(async () => pred(await ui(p)), ms, 80)
  const s = await ui(p)
  return check(name, pred(s), brief(s))
}

// ===== 조작 =====
async function hold(p, key, ms = 1050) {
  await p.keyboard.down(key)
  await sleep(ms)
  await p.keyboard.up(key)
  await sleep(200)
}
// 누른 채 끌고 멈춘 뒤 뗌(관성 없음)
async function drag(p, from, dx, dy) {
  await p.mouse.move(from.x, from.y)
  await p.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await p.mouse.move(from.x + (dx * i) / 10, from.y + (dy * i) / 10)
    await sleep(16)
  }
  await sleep(200)
  await p.mouse.up()
  await settle(p, 400)
}
async function tap(p, at) {
  await p.mouse.click(at.x, at.y, { delay: 60 })
  await sleep(250)
}
const headOf = async (p, key) => {
  const b = await card(p, key).locator('[data-card-head]').first().boundingBox()
  return { x: b.x + Math.min(50, b.width * 0.3), y: b.y + b.height / 2 }
}
const centerOf = async (loc) => {
  const b = await loc.first().boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
// 빈 바탕 메뉴(카드 목록 줄의 data-row는 값이 있음 -> 메뉴 줄만 data-row="")
const MENU = '[data-row=""]'
async function menuOpen(p) {
  const at = await blankPoint(p)
  if (!at) throw new Error('빈 바탕이 없음')
  await p.mouse.click(at.x, at.y, { button: 'right' })
  await p.locator(MENU).first().waitFor({ state: 'visible', timeout: 5000 })
  await sleep(300)
  return p.locator(MENU).evaluateAll((es) => es.map((e) => e.textContent.trim()))
}
async function menuClose(p) {
  if (await p.locator(MENU).count()) await p.keyboard.press('Escape')
  await p.locator(MENU).first().waitFor({ state: 'detached', timeout: 5000 })
}
async function menuPick(p, label) {
  const labels = await menuOpen(p)
  if (!labels.includes(label)) {
    await menuClose(p)
    check(`메뉴에 "${label}" 줄`, false, labels)
    return labels
  }
  const b = await p.locator(MENU).filter({ hasText: label }).boundingBox()
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 })
  await sleep(100)
  await p.mouse.down()
  await p.mouse.up()
  await p.locator(MENU).first().waitFor({ state: 'detached', timeout: 5000 })
  await sleep(250)
  return labels
}
const padAt = async (p) => ({ pad: await p.locator('[data-quick-pad]:not([data-quick-ghost])').boundingBox(), pill: await p.locator('[data-quick-pill]').boundingBox() })
// 어떤 모드든 끄고 기본으로
async function reset(p) {
  await p.evaluate(() => document.activeElement?.blur())
  const s = await ui(p)
  if (s.sel) await p.locator('[data-sel-toggle]').click()
  else if (s.cam) await p.locator('[data-cam-pill] [data-cam-toggle]').click()
  else if (s.qPill) await p.locator('[data-quick-end]').click()
  await waitFor(async () => normal(await ui(p)), 3000, 80)
  await sleep(150)
}
const toggleBtn = (p) => p.locator('[data-cam-toggle]')
async function camByButton(p) {
  await toggleBtn(p).click()
  await waitFor(async () => (await ui(p)).cam, 2500, 80)
  await sleep(200)
}
async function longPressToggle(p) {
  const at = await centerOf(toggleBtn(p))
  await p.mouse.move(at.x, at.y)
  await p.mouse.down()
  await sleep(700)
  await p.mouse.up()
  await waitFor(async () => (await ui(p)).pad, 2500, 80)
  await sleep(600)
}
const bar = (p) =>
  p.evaluate(() => [...document.querySelector('[data-zoom-seg]').parentElement.children].map((e) => (e.hasAttribute('data-fullscreen') ? 'full' : e.hasAttribute('data-zoom-seg') ? 'zoom' : e.hasAttribute('data-cam-toggle') ? 'move' : e.outerHTML.slice(0, 80))).join())
const goMenu = async (p, name) => {
  await p.locator('[aria-label="관리 페이지 고르기"]').click()
  await p.locator(`[role="menu"] [data-nav="${name}"]`).click()
  await p.waitForSelector('[role="menu"]', { state: 'detached' }).catch(() => {})
  await p.waitForSelector('[data-board-host]')
  await settle(p, 600)
}
const openLay = (p) => go(p, '/admin', { t: LAY, wait: WAIT })
const posOf = (p) => Object.fromEntries(layout(p).map((c) => [c.key, { x: c.x, y: c.y, w: c.w, h: c.h, folded: !!c.folded }]))
// a -> b에서 keys는 (dx,dy)만큼, 나머지는 그대로(크기·접힘은 모두 그대로)
const movedOnly = (a, b, keys, dx, dy) =>
  Object.keys(a).every((k) => {
    const m = keys.includes(k)
    return !!b[k] && b[k].x === a[k].x + (m ? dx : 0) && b[k].y === a[k].y + (m ? dy : 0) && b[k].w === a[k].w && b[k].h === a[k].h && b[k].folded === a[k].folded
  })
const same = (a, b) => !!a && !!b && Math.abs(a.s - b.s) < 0.002 && Math.abs(a.tx - b.tx) < 1 && Math.abs(a.ty - b.ty) < 1

export async function gMode() {
  const a = await account('a')
  let p

  await step('평소 알약 · 바탕 메뉴(세 페이지)', async () => {
    p = await open({ state: a.state, who: 'mode' })
    for (const path of ['/admin', '/devices', '/updater']) {
      await go(p, path)
      await isUi(p, `${path}: 처음 = 기본 모드(모드 알약·테두리·위치 판 없음) + [이동] 단추`, normal)
      check(`${path}: PC 폭에서는 왼쪽 알약에 페이지 이름 글자 보임`, await p.locator('[data-admin-page]').isVisible())
      const b = await bar(p)
      check(`${path}: 아래 알약 = [전체 화면][- % +][이동] ([전체] 단추 없음)`, /^(full,)?zoom,move$/.test(b) && (await p.locator('button[title="모든 카드가 보이게"]').count()) === 0, b)
      const labels = await menuOpen(p)
      await menuClose(p)
      check(`${path}: 바탕 메뉴 = 전체 보기 · 자리 되돌리기 · 이동 모드 · 선택 모드(구역 줄 없음)`, labels.join('|') === '전체 보기|자리 되돌리기|이동 모드|선택 모드', labels)
    }
  })

  await step('이동 모드: 단추·알약·메뉴 · 위치 판 없음', async () => {
    await openLay(p)
    const handles = await p.locator('[data-board-resize]').count()
    await camByButton(p)
    await isUi(p, '[이동] 짧게 = 이동 모드(파란 알약·테두리), 간이(십자키) 아님 · 위치 판 없음', camOn)
    check('이동 알약 = [이전](꺼짐)·[영역]·[끝내기]', (await p.locator('[data-cam-pill] [data-cam-back]').isDisabled()) && (await p.locator('[data-cam-pill] [data-cam-area]').count()) === 1 && (await p.locator('[data-cam-pill] [data-cam-toggle]').count()) === 1)
    check('켤 때 안내 = "이동 모드 · …"', (await textOf(p.locator('[data-cam-hint]'))).startsWith('이동 모드 ·'), await textOf(p.locator('[data-cam-hint]')))
    check('(전제) 평소에는 크기 손잡이 있음 -> 이동 모드에서는 없음', handles > 0 && (await p.locator('[data-board-resize]').count()) === 0, { handles, now: await p.locator('[data-board-resize]').count() })
    await look(p, 'am-move')
    await p.locator('[data-cam-pill] [data-cam-toggle]').click()
    await isUi(p, '알약 [끝내기] = 기본 모드', normal)

    await menuPick(p, '이동 모드')
    await isUi(p, '메뉴 "이동 모드" = 켜짐', camOn)
    const labels = await menuPick(p, '이동 모드 끝내기')
    await isUi(p, '메뉴 "이동 모드 끝내기" = 꺼짐', normal)
    check('켜진 동안 메뉴 줄 = "이동 모드 끝내기" · "선택 모드"', labels.includes('이동 모드 끝내기') && labels.includes('선택 모드') && !labels.includes('이동 모드'), labels)
  })

  await step('이동 모드: 카드 위를 끌어도 탁자만 움직임 · 카드 단추 안 눌림', async () => {
    await openLay(p)
    await camByButton(p)
    for (const [label, from] of [['카드 몸통(new)', { x: 630, y: 160 }], ['목록 카드 몸통', { x: 200, y: 320 }], ['카드 머리 띠(df4-chk)', await headOf(p, 'df4-chk')], ['빈 바탕', BG]]) {
      const k0 = await camOf(p), t0 = rawT(p)
      await drag(p, from, -48, -32)
      const k1 = await camOf(p)
      check(`${label} 끌기 = 카메라 (-48,-32) · 카드 자리(?t=) 그대로`, Math.abs(k1.tx - k0.tx + 48) < 3 && Math.abs(k1.ty - k0.ty + 32) < 3 && Math.abs(k1.s - k0.s) < 0.002 && rawT(p) === t0, { k0: round(k0), k1: round(k1), t: rawT(p) === t0 })
    }
    const n = keysOn(p).length
    await tap(p, await centerOf(card(p, 'list').locator('[data-row]')))
    check('목록 줄을 눌러도 카드가 안 열림', keysOn(p).length === n, keysOn(p))
    await tap(p, await centerOf(card(p, 'new').locator('[data-card-head] [data-act="close"]')))
    check('카드 [닫기]를 눌러도 안 닫힘', keysOn(p).includes('new'), keysOn(p))
    await tap(p, await centerOf(card(p, 'list').locator('[data-act="fold"]')))
    check('목록 [접기]를 눌러도 안 접힘', !cardAt(p, 'list').folded, rawT(p))
    await reset(p)
  })

  await step('선택 모드: 고르기 · 목록 카드도 · 카드 단추 안 눌림', async () => {
    await openLay(p)
    await menuPick(p, '선택 모드')
    await isUi(p, '메뉴 "선택 모드" = 초록 알약(0장)·테두리, 위치 판 없음', (s) => selOn(s) && s.n === 0)
    const n = keysOn(p).length
    await tap(p, await centerOf(card(p, 'list').locator('[data-row]')))
    await isUi(p, '목록 카드 몸통(줄) 누름 = 그 카드 고름 1장', (s) => s.n === 1 && s.picked === 'list')
    check('줄을 눌러도 새 카드 안 열림', keysOn(p).length === n, keysOn(p))
    await tap(p, { x: 630, y: 160 })
    await isUi(p, '일반 카드 누름 = 2장', (s) => s.n === 2 && s.picked === 'list,new')
    await tap(p, { x: 630, y: 160 })
    await isUi(p, '다시 누름 = 빼기(1장)', (s) => s.n === 1 && s.picked === 'list')
    for (const k of ['ldev', 'lpage', 'lenv']) await tap(p, await headOf(p, k))
    await isUi(p, '접힌 목록 카드 셋도 고를 수 있음(목록 넷 = 4장)', (s) => s.n === 4 && s.picked === 'ldev,lenv,list,lpage')
    const clear = p.locator('[data-sel-clear]')
    await clear.click()
    await isUi(p, '[모두 풀기] = 0장, 선택 모드 그대로, 단추 흐림', (s) => selOn(s) && s.n === 0 && !s.picked)
    check('0장이면 [모두 풀기] 꺼짐', await clear.isDisabled())
    await tap(p, await centerOf(card(p, 'new').locator('[data-card-head] [data-act="close"]')))
    await isUi(p, '카드 [닫기] 누름 = 안 닫히고 고름', (s) => s.picked === 'new' && s.n === 1)
    check('카드 그대로', keysOn(p).includes('new'))
    await tap(p, await centerOf(card(p, 'list').locator('[data-act="fold"]')))
    await isUi(p, '목록 [접기] 누름 = 안 접히고 고름', (s) => s.picked === 'list,new')
    check('안 접힘', !cardAt(p, 'list').folded, rawT(p))
    await look(p, 'am-select')
    await tap(p, BG)
    await isUi(p, '빈 바탕 누름 = 다 풂(0장, 선택 모드 그대로)', (s) => selOn(s) && s.n === 0 && !s.picked)
    await tap(p, { x: 630, y: 160 })
    await p.locator('[data-sel-toggle]').click()
    await isUi(p, '알약 [선택 모드 X] = 기본 모드', normal)
    await menuPick(p, '선택 모드')
    await isUi(p, '다시 켜면 0장', (s) => selOn(s) && s.n === 0 && !s.picked)
    const labels = await menuPick(p, '선택 모드 끝내기')
    await isUi(p, '메뉴 "선택 모드 끝내기" = 꺼짐', normal)
    check('켜진 동안 메뉴 = "선택 모드 끝내기" · "이동 모드"', labels.includes('선택 모드 끝내기') && labels.includes('이동 모드'), labels)
  })

  await step('선택 모드: 고른 카드 하나의 머리 띠 = 모두 같이 옮김', async () => {
    await openLay(p)
    await menuPick(p, '선택 모드')
    await tap(p, { x: 630, y: 160 })
    await tap(p, await headOf(p, 'ldev'))
    await tap(p, await headOf(p, 'lpage'))
    await isUi(p, '(전제) 일반 1 + 접힌 목록 2 고름', (s) => s.n === 3 && s.picked === 'ldev,lpage,new')
    const before = posOf(p), k0 = await camOf(p)
    await drag(p, await headOf(p, 'new'), 96, 352)
    check('고른 셋 모두 (96,352) 이동 · 나머지 그대로 · 접힌 카드의 저장 높이 640·접힘 유지', movedOnly(before, posOf(p), ['new', 'ldev', 'lpage'], 96, 352), { before, after: posOf(p) })
    check('카메라 그대로', same(await camOf(p), k0), { k0: round(k0), now: round(await camOf(p)) })
    await isUi(p, '옮긴 뒤에도 선택 모드·고름 3장', (s) => selOn(s) && s.n === 3)
    check('화면 자리 = ?t= 자리', Math.abs((await rectOf(p, 'new')).x - cardAt(p, 'new').x * k0.s - k0.tx) < 2 && Math.abs((await rectOf(p, 'ldev')).h - 64) < 2, { r: round(await rectOf(p, 'new')), t: rs(cardAt(p, 'new')) })

    const mid = posOf(p)
    await drag(p, await headOf(p, 'df4-chk'), 64, 16)
    check('안 고른 카드의 머리 띠를 끌면 그 카드만', movedOnly(mid, posOf(p), ['df4-chk'], 64, 16), { before: mid, after: posOf(p) })
    await isUi(p, '고름 3장 그대로', (s) => s.n === 3 && s.picked === 'ldev,lpage,new')

    const mid2 = posOf(p)
    await drag(p, await headOf(p, 'ldev'), 0, 48)
    check('접힌 고른 카드를 잡아 끌어도 셋이 같이 · 저장 높이 그대로', movedOnly(mid2, posOf(p), ['new', 'ldev', 'lpage'], 0, 48), { before: mid2, after: posOf(p) })
    const t = rawT(p)
    await p.reload()
    await card(p, 'lpage').waitFor()
    await settle(p, 600)
    check('새로고침해도 옮긴 자리 · 모드는 꺼짐', rawT(p) === t && normal(await ui(p)), { t: rawT(p) === t, ui: brief(await ui(p)) })
  })

  await step('빈 바탕 0.5초 누른 뒤 메뉴 쪽이 아닌 방향으로 끌기 = 사각형으로 고르며 선택 모드(HP 12-18, 예전 두 번 탭 뒤 끌기)', async () => {
    await openLay(p)
    const from = { x: 832, y: 660 }, t0 = rawT(p), k0 = await camOf(p)
    await p.mouse.move(from.x, from.y)
    await p.mouse.down()
    await sleep(520) // 0.4초 지나면 메뉴가 뜸(위쪽 = 메뉴 쪽), 왼쪽으로 24px = 사각형으로 고정
    for (let i = 1; i <= 3; i++) await p.mouse.move(from.x - 8 * i, from.y)
    for (let i = 1; i <= 10; i++) {
      await p.mouse.move(808 - (108 * i) / 10, from.y - (460 * i) / 10)
      await sleep(16)
    }
    await sleep(150)
    const during = await ui(p)
    await p.mouse.up()
    await sleep(300)
    check('끄는 동안 고르기 사각형(pick)', during.area === 'pick', brief(during))
    await isUi(p, '떼면 선택 모드 + 걸친 두 장(df4-chk, new)', (s) => selOn(s) && s.n === 2 && s.picked === 'df4-chk,new')
    check('카드·카메라 그대로', rawT(p) === t0 && same(await camOf(p), k0), { t: rawT(p) === t0, k: round(await camOf(p)) })
    await reset(p)
  })

  await step('키: Alt 길게·두 번 = 이동 · Ctrl 길게·두 번 = 선택 · Esc = 끔', async () => {
    await openLay(p)
    await p.keyboard.down('Alt')
    await sleep(450)
    const g = await ui(p)
    await sleep(600)
    await p.keyboard.up('Alt')
    check('Alt 0.45초 = 게이지(alt)', g.gauge === 'move', brief(g))
    await isUi(p, 'Alt 길게 = 이동 모드', camOn)
    await hold(p, 'Alt')
    await isUi(p, '다시 Alt 길게 = 꺼짐', normal)
    await hold(p, 'Control')
    await isUi(p, 'Ctrl 길게(뗄 때) = 선택 모드', selOn)
    await hold(p, 'Control')
    await isUi(p, '다시 Ctrl 길게 = 꺼짐', normal)
    await sleep(500)
    await altTwice(p)
    await isUi(p, 'Alt 두 번 = 이동 모드', camOn)
    await sleep(500)
    await altTwice(p)
    await isUi(p, '다시 Alt 두 번 = 꺼짐', normal)
    await sleep(500)
    await ctrlTwice(p)
    await isUi(p, 'Ctrl 두 번 = 선택 모드', selOn)
    await sleep(500)
    await ctrlTwice(p)
    await isUi(p, '다시 Ctrl 두 번 = 꺼짐', normal)
    await sleep(500)
    await hold(p, 'Alt', 450)
    await sleep(600)
    check('Alt 0.45초에 떼면 아무 모드도 아님', normal(await ui(p)), brief(await ui(p)))

    await hold(p, 'Alt')
    await hold(p, 'Control')
    await isUi(p, '이동 모드 중 Ctrl 길게 = 선택 모드로 바뀜(하나만)', selOn)
    await hold(p, 'Alt')
    await isUi(p, '선택 모드 중 Alt 길게 = 이동 모드로 바뀜(하나만)', camOn)
    await p.keyboard.press('Escape')
    await isUi(p, 'Esc = 이동 모드 끔', normal)
    await sleep(500)
    await hold(p, 'Control')
    await tap(p, { x: 630, y: 160 })
    await p.keyboard.press('Escape')
    await isUi(p, 'Esc = 선택 모드 끔(고름도 풂)', normal)

    const search = card(p, 'list').locator('input[aria-label="검색"]')
    for (const [name, on] of [['이동 모드', camOn], ['선택 모드', selOn]]) {
      await menuPick(p, name)
      await search.evaluate((e) => e.focus({ preventScroll: true }))
      await p.keyboard.press('Escape')
      await sleep(300)
      check(`${name}: 입력칸 안 Esc는 모드를 안 끔`, (await search.evaluate((e) => document.activeElement === e)) && on(await ui(p)), brief(await ui(p)))
      await search.evaluate((e) => e.blur())
      await p.keyboard.press('Escape')
      await isUi(p, `${name}: 입력칸 밖 Esc = 끔`, normal)
    }
  })

  await step('Alt 누른 채 화살표 = 그 방향 가장 가까운 카드(모드 안 켜짐)', async () => {
    await openLay(p)
    const at = await headBlank(p, 'new')
    await p.mouse.click(at.x, at.y)
    await settle(p)
    check('(전제) new 카드를 고름', (await selectedKey(p)) === 'new', await selectedKey(p))
    for (const [key, want] of [['ArrowDown', 'df4-chk'], ['ArrowUp', 'new'], ['ArrowLeft', 'list']]) {
      await altKey(p, key)
      await settle(p, 500)
      check(`Alt+${key} -> ${want}`, (await selectedKey(p)) === want, await selectedKey(p))
    }
    await isUi(p, '화살표를 쓴 Alt를 떼면 기본 모드 그대로', (s) => s.toggle && !s.cam && !s.camFrame && !s.sel && !s.pad && !s.gauge)
  })

  await step('간이 이동 모드: [이동] 길게 = 십자키 · 끝내기 · Esc', async () => {
    await openLay(p)
    const at = await headBlank(p, 'new')
    await p.mouse.click(at.x, at.y)
    await settle(p)
    await longPressToggle(p)
    if (!(await isUi(p, '[이동] 길게 = 파란 알약(끝내기)·테두리(data-cam-quick)·십자키, 위치 판·이동 알약 없음', quickOn))) {
      info(`간이 이동 실패 진단: [data-desk-tools] ${await p.locator('[data-desk-tools]').count()}개(간이 이동 단추·십자키가 이 표지의 부모를 좌표 기준으로 씀)`)
      return void (await reset(p))
    }
    check('십자키 화살표 넷 · [data-quick-end]', (await p.locator('[data-quick-pad] [data-quick-dir]').count()) === 4 && (await p.locator('[data-quick-end]').count()) === 1)
    await look(p, 'am-quick')
    const spot = await padAt(p)
    check('십자키가 화면 안 · 파란 알약 위(안 겹침)', spot.pad.x >= 0 && spot.pad.y >= 0 && spot.pad.x + spot.pad.width <= 1280 && spot.pad.y + spot.pad.height <= spot.pill.y + 0.5, spot)
    await p.locator('[data-quick-pad] [data-quick-dir="d"]').click()
    await settle(p, 500)
    check('십자키 아래 = 아래 카드(df4-chk) 고름', (await selectedKey(p)) === 'df4-chk', await selectedKey(p))
    const k0 = await camOf(p), t0 = rawT(p)
    await drag(p, { x: 200, y: 320 }, -48, -32)
    check('간이 중 카드 위 끌기 = 탁자만 움직임', Math.abs((await camOf(p)).tx - k0.tx + 48) < 3 && rawT(p) === t0, { k0: round(k0), now: round(await camOf(p)) })
    const g0 = await centerOf(p.locator('[data-quick-grip]')), k1 = await camOf(p)
    await drag(p, g0, -200, -160)
    const g1 = await centerOf(p.locator('[data-quick-grip]'))
    check('십자키 손잡이 끌기 = 십자키가 (-200,-160) 옮겨짐 · 카메라 그대로', Math.abs(g1.x - g0.x + 200) < 4 && Math.abs(g1.y - g0.y + 160) < 4 && same(await camOf(p), k1), { g0: round(g0), g1: round(g1) })
    await p.locator('[data-quick-end]').click()
    await isUi(p, '[끝내기] = 기본 모드', normal)
    await longPressToggle(p)
    await p.keyboard.press('Escape')
    await isUi(p, '간이 이동에서 Esc = 끔', normal)

    // [이동]을 누른 채 끌어 놓기 = 간이가 켜지고 십자키가 뗀 곳에(좌표 기준 = [data-desk-tools]의 부모, AM-B1)
    const to = { x: 420, y: 300 }, from = await centerOf(toggleBtn(p))
    await drag(p, from, to.x - from.x, to.y - from.y)
    if (await isUi(p, '[이동] 끌어 놓기 = 간이 이동 모드', quickOn)) {
      const c = await centerOf(p.locator('[data-quick-grip]'))
      check('십자키가 뗀 곳(±4px)', Math.abs(c.x - to.x) < 4 && Math.abs(c.y - to.y) < 4, { c: round(c), to })
    }
    await reset(p)
  })

  // MB1(메뉴 클릭이 샘): 메뉴 줄은 누름을 안 받음 -> 고른 뒤 따라오는 click이 밑에 있던 단추를 누르면 안 됨
  await step('MB1(메뉴 클릭이 샘): 단추 위에 뜬 바탕 메뉴 줄 "전체 보기"를 골라도 밑 단추가 안 눌림', async () => {
    await go(p, '/admin', { cam: '0,-300,1', wait: LIST_KEYS })
    const add = card(p, 'ldev').locator('[data-act="add"]')
    const ab = await add.boundingBox()
    const target = { x: ab.x + ab.width / 2, y: ab.y + ab.height / 2 }
    const row = p.locator(MENU).filter({ hasText: '전체 보기' })
    const openAt = async (at) => {
      await p.mouse.click(at.x, at.y, { button: 'right' })
      await row.waitFor({ state: 'visible', timeout: 5000 })
      await sleep(300)
      return row.boundingBox()
    }
    // 한 번 열어 누른 점과 줄 가운데의 차를 잰 뒤, 줄이 [대신 등록] 위에 오게 다시 엶
    const first = { x: 600, y: 300 }
    const b0 = await openAt(first)
    await menuClose(p)
    await sleep(600)
    await openAt({ x: target.x - (b0.x + b0.width / 2 - first.x), y: target.y - (b0.y + b0.height / 2 - first.y) })
    const b = await row.boundingBox()
    const mid = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    const over = mid.x > ab.x && mid.x < ab.x + ab.width && mid.y > ab.y && mid.y < ab.y + ab.height
    if (!check('(전제) "전체 보기" 줄 가운데가 [대신 등록] 단추 위', over, { row: round(mid), add: ab })) return void (await menuClose(p))
    const keys = keysOn(p).sort().join(), k0 = await camOf(p)
    await p.mouse.move(mid.x, mid.y, { steps: 4 })
    await sleep(100)
    await p.mouse.down()
    await p.mouse.up()
    await p.locator(MENU).first().waitFor({ state: 'detached', timeout: 5000 })
    await settle(p, 900)
    check('고른 뒤 새 카드가 안 열림(?t= 카드 그대로)', keysOn(p).sort().join() === keys, { before: keys, after: keysOn(p) })
    check('메뉴 "전체 보기"는 동작함(카메라 바뀜)', !same(await camOf(p), k0), { k0: round(k0), now: round(await camOf(p)) })
    const n = keysOn(p).length
    await add.click()
    await expect('(대조) 그 뒤 [대신 등록]을 바로 누르면 카드가 열림(다음 click을 삼키지 않음)', () => keysOn(p).length, (v) => v === n + 1, 3000)
  })

  await step('페이지를 떠나면 모드 꺼짐', async () => {
    await openLay(p)
    for (const [name, enter, on] of [
      ['이동 모드', () => camByButton(p), camOn],
      ['선택 모드', async () => (await menuPick(p, '선택 모드'), await tap(p, { x: 630, y: 160 })), selOn],
      ['간이 이동 모드', () => longPressToggle(p), quickOn],
    ]) {
      await enter()
      if (!on(await ui(p))) {
        skip(`${name}: 페이지를 떠나면 꺼짐`, `(전제) ${name}가 안 켜짐 — ${JSON.stringify(brief(await ui(p)))}`)
        await reset(p)
        continue
      }
      await goMenu(p, 'mine')
      check(`${name}: /admin -> /devices = 꺼짐`, pathOf(p) === '/devices' && normal(await ui(p)), { path: pathOf(p), ...brief(await ui(p)) })
      await goMenu(p, 'admin')
      check(`${name}: 다시 /admin = 꺼진 채`, pathOf(p) === '/admin' && normal(await ui(p)), { path: pathOf(p), ...brief(await ui(p)) })
    }
    await camByButton(p)
    await goMenu(p, 'desk')
    check('/admin 이동 모드 -> 탁자(/)에는 모드가 안 따라감', pathOf(p) !== '/admin' && normal(await ui(p)), { path: pathOf(p), ...brief(await ui(p)) })
    await camByButton(p)
    await p.locator('[aria-label="계정"]').click()
    await p.locator('[role="menu"] [data-nav="admin"]').click()
    await expect('(전제) 탁자에서 /admin으로', () => pathOf(p), (v) => v === '/admin')
    await settle(p, 600)
    await isUi(p, '탁자(/) 이동 모드 -> /admin에는 안 따라옴', normal)
  })

  await step('/devices·/updater: 이동·선택 모드 켜고 끄기', async () => {
    for (const path of ['/devices', '/updater']) {
      await go(p, path)
      await camByButton(p)
      await isUi(p, `${path}: [이동] = 이동 모드(위치 판 없음)`, camOn)
      const k0 = await camOf(p), t0 = rawT(p)
      await drag(p, { x: 200, y: 320 }, 64, 48)
      check(`${path}: 목록 카드 위 끌기 = 탁자만 움직임`, Math.abs((await camOf(p)).tx - k0.tx - 64) < 3 && rawT(p) === t0, { k0: round(k0), now: round(await camOf(p)) })
      await p.locator('[data-cam-pill] [data-cam-toggle]').click()
      await isUi(p, `${path}: 이동 모드 끔`, normal)
      await hold(p, 'Control')
      await isUi(p, `${path}: Ctrl 길게 = 선택 모드`, selOn)
      await tap(p, await headOf(p, 'list'))
      await isUi(p, `${path}: 목록 카드 누름 = 1장`, (s) => s.n === 1 && s.picked === 'list')
      await p.locator('[data-sel-toggle]').click()
      await isUi(p, `${path}: 선택 모드 끔`, normal)
    }
  })

  await step('폰 390: 알약이 화면 안 · 왼쪽·오른쪽 알약과 안 겹침', async () => {
    const q = await open({ phone: true, state: a.state, who: 'mode-phone' })
    const touch = await touchOf(q)
    const boxes = () =>
      q.evaluate(() => {
        const r = (e) => {
          const b = e.getBoundingClientRect()
          return { x: b.x, y: b.y, w: b.width, h: b.height }
        }
        const mid = document.querySelector('[data-sel-pill], [data-cam-pill], [data-quick-pill]') ?? document.querySelector('[data-zoom-seg]')?.parentElement
        return { mid: mid && r(mid), side: [...document.querySelectorAll('[data-desk-foot] > *')].map(r), W: innerWidth, H: innerHeight }
      })
    const fits = async (label) => {
      await sleep(250)
      const b = await boxes()
      const hit = (x, y) => x.x < y.x + y.w - 0.5 && y.x < x.x + x.w - 0.5 && x.y < y.y + y.h && y.y < x.y + x.h
      check(`${label}: 가운데 알약이 화면 안 · 양옆 알약과 안 겹침`, !!b.mid && b.mid.x >= -0.5 && b.mid.x + b.mid.w <= b.W + 0.5 && b.mid.y + b.mid.h <= b.H + 0.5 && b.side.length === 2 && b.side.every((s) => !hit(b.mid, s)), { mid: round(b.mid), side: b.side.map(round), W: b.W })
    }
    const tapOn = async (loc) => {
      const at = await centerOf(loc)
      await q.touchscreen.tap(at.x, at.y)
      await sleep(350)
    }
    for (const path of ['/admin', '/devices', '/updater']) {
      await go(q, path, { cam: null })
      await isUi(q, `폰 ${path}: 기본 모드 + [이동]`, normal)
      if (path === '/admin') await look(q, 'am-phone-normal')
      check(`폰 ${path}: 왼쪽 알약의 페이지 이름 글자 숨김(AM-B2)`, (await q.locator('[data-admin-page]').count()) === 1 && !(await q.locator('[data-admin-page]').isVisible()))
      await fits(`폰 ${path} 평소`)
      await tapOn(toggleBtn(q))
      await isUi(q, `폰 ${path}: [이동] 탭 = 이동 모드`, camOn)
      await fits(`폰 ${path} 이동 모드`)
      if (path === '/admin') {
        await look(q, 'am-phone-move')
        const k0 = await camOf(q), t0 = rawT(q)
        const from = await centerOf(card(q, 'list'))
        await touch.swipe(from, { x: from.x + 40, y: from.y + 60 }, { steps: 10, pause: 20 })
        await settle(q, 900)
        const k1 = await camOf(q)
        check('폰 이동 모드: 카드 위 끌기 = 탁자만 움직임', k1.tx - k0.tx > 20 && k1.ty - k0.ty > 30 && rawT(q) === t0, { k0: round(k0), k1: round(k1), t: rawT(q) === t0 })
      }
      await tapOn(q.locator('[data-cam-pill] [data-cam-toggle]'))
      await isUi(q, `폰 ${path}: [끝내기] 탭 = 기본`, normal)

      await go(q, path, { cam: null })
      await menuPick(q, '선택 모드')
      await isUi(q, `폰 ${path}: 선택 모드`, selOn)
      const hint = q.locator('[data-sel-hint]')
      const hb = (await hint.count()) ? await hint.boundingBox() : null
      check(`폰 ${path}: 선택 모드 안내 글이 화면 안`, !!hb && hb.x >= -0.5 && hb.x + hb.width <= 390.5, hb ?? '안내 없음')
      await fits(`폰 ${path} 선택 모드(0장)`)
      const keys = path === '/admin' ? ['ldev', 'lpage'] : ['list']
      for (const k of keys) {
        // 배율이 작아 머리 띠 자리를 재서 누름
        const at = await headOf(q, k)
        await q.touchscreen.tap(at.x, at.y)
        await sleep(300)
      }
      await isUi(q, `폰 ${path}: 머리 띠 탭 = 고름(${keys.length}장)`, (s) => s.n === keys.length && s.picked === [...keys].sort().join())
      await fits(`폰 ${path} 선택 모드(${keys.length}장)`)
      if (path === '/admin') {
        await look(q, 'am-phone-select')
        const before = posOf(q), k = await camOf(q)
        const from = await headOf(q, 'ldev')
        const dx = Math.round(128 * k.s), dy = Math.round(160 * k.s)
        await touch.swipe(from, { x: from.x + dx, y: from.y + dy }, { steps: 12, pause: 20 })
        await settle(q, 700)
        const after = posOf(q), mx = after.ldev.x - before.ldev.x, my = after.ldev.y - before.ldev.y
        check('폰 선택 모드: 고른 둘이 같이 이동(약 128,160) · 나머지·높이 그대로', Math.abs(mx - 128) <= 16 && Math.abs(my - 160) <= 16 && movedOnly(before, after, ['ldev', 'lpage'], mx, my), { before, after })
      }
      await tapOn(q.locator('[data-sel-toggle]'))
      await isUi(q, `폰 ${path}: 선택 모드 끝내기 = 기본`, normal)

      await go(q, path, { cam: null })
      const at = await centerOf(toggleBtn(q))
      await touch.start(at)
      await sleep(700)
      await touch.end()
      if (!(await isUi(q, `폰 ${path}: [이동] 길게 = 간이 이동 모드`, quickOn))) continue
      await sleep(500)
      await fits(`폰 ${path} 간이 이동`)
      const { pad, pill } = await padAt(q)
      check(`폰 ${path}: 십자키가 화면 안 · 아래 알약 위(안 겹침)`, !!pad && pad.x >= 0 && pad.x + pad.width <= 390 && pad.y >= 0 && pad.y + pad.height <= pill.y + 0.5, { pad, pill })
      if (path === '/admin') await look(q, 'am-phone-quick')
      await tapOn(q.locator('[data-quick-end]'))
      await isUi(q, `폰 ${path}: 간이 끝내기 = 기본`, normal)
    }
  })
}
