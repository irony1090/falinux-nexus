// F6 시험 묶음 memo: 작업J(2026-12-07) 키보드 카메라 카드별 기억 — 키보드가 열린 동안 손으로 맞춘 카메라를 카드별로 기억하고, 그 카드로 다시 열면 기억대로
// 2026-12-08: KQ0(화면 크기 조건 없앰) · KQ2(접음·펼침 따로, 저장 키 = 카드id@화면폭) — K 단계. KQ1(기억 없는 큰 화면) = 카메라 그대로
// 기준 = 지시문의 약속표 + vault REF-kb-cam-memo.md. 판정은 앱 상수가 아니라 화면 rect·카메라·localStorage(nexus.user.desk.kbCam)로만 한다
// 손으로 움직이는 방법: 바탕 한 손가락 끌기(J1) + 바탕 두 손가락 오므리기(J1b). 카드가 화면을 채워도 가로·세로 한쪽엔 바탕이 남고(f6-cam checkFit 여백), 시작점은 그 바탕 중 카드에서 가장 먼 곳을 화면에서 찾음
// 헤드리스로 못 보는 것: 실제 가상 키보드가 뜰 때 브라우저가 포커스·visualViewport를 다루는 순서, 손가락 굵기·관성의 실제 느낌
import {
  BAR, KB, PHONE, TABLET, barOf, blur, camOf, check, checkFit, cleanup, closeAll, finger, fitExpect, focusOnly, focusedUid, goBoard, info, item, kbClose, kbOpen, look, mkFolder, must, near, newBoard,
  openPage, patchCard, rectOf, round, runShell, sameCam, sameRect, serverCard, settle, skip, sleep, step as stepRaw, takeOwner, tapTerm, waitFor,
} from './f6-lib.mjs'
import { fitCenter } from './lib.mjs'

// MEMO_STEPS=J3,K4b = 이름이 그 번호로 시작하는 단계만 실행(실패한 단계만 다시 볼 때)
const WANT = (process.env.MEMO_STEPS ?? '').split(',').filter(Boolean)
const step = (name, fn, limit) => (WANT.length && !WANT.some((k) => name.startsWith(`${k}(`)) ? undefined : stepRaw(name, fn, limit))

const KEY = 'nexus.user.desk.kbCam'
const KBMODE = 'nexus.user.term.kbMode'
const CAM = '0,300,0.5'
const VISH = PHONE.h - KB
const PATH_INPUT = '[data-path-input] input'

// ===== storage =====
const rawMemo = (p) => p.evaluate((k) => localStorage.getItem(k), KEY)
const readMemo = (p) =>
  p.evaluate((k) => {
    const v = localStorage.getItem(k)
    if (v === null) return null
    try {
      return JSON.parse(v)
    } catch {
      return { __parseError: v.slice(0, 80) }
    }
  }, KEY)
// 약속: 저장 키 = 카드id@화면폭. vw를 안 주면 그 창의 지금 폭
const keyAt = (id, vw) => `${id}@${vw}`
const entryOf = async (p, id, vw = p.dev.w) => {
  const m = await readMemo(p)
  return m && typeof m === 'object' ? (m[keyAt(id, vw)] ?? null) : null
}
// 그 카드의 모든 키(폭별 + 예전 모양)
const keysFor = async (p, id) => Object.keys((await readMemo(p)) ?? {}).filter((k) => k === String(id) || k.startsWith(`${id}@`)).sort()
// 쓰기가 늦을 수 있어 잠깐 기다린 뒤 "없음"을 읽음(어느 폭에도)
const absent = async (p, id) => {
  await sleep(500)
  return (await keysFor(p, id)).length === 0
}
const seed = (p, obj) => p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(obj)])
// 써 넣을 기억 하나와 그 기억이 적용됐을 때 카드의 화면 rect(host = 보드 영역 왼쪽 위)
const mkMemo = (card, vw, over = {}) => ({ s: 0.5, ox: 20, oy: 80, w: card.w, h: card.h, vw, t: Date.now(), ...over })
const rectFrom = (m, host) => ({ x: host.x + m.ox, y: host.y + m.oy, w: m.w * m.s, h: m.h * m.s })
// 키 순서와 상관없이 같은 내용인지 비교하는 글자
const norm = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))
const shapeOk = (e, card, vw) =>
  !!e && ['s', 'ox', 'oy', 'w', 'h', 'vw', 't'].every((k) => typeof e[k] === 'number' && Number.isFinite(e[k])) && e.s > 0 && near(e.w, card.w, 1) && near(e.h, card.h, 1) && e.vw === vw && Math.abs(Date.now() - e.t) < 120_000

// ===== 손으로 움직이기 =====
// 바탕(카드·단추·키 줄·알약이 아닌 자리) 중 카드에서 가장 먼 점. pinch = 좌우 60 떨어진 두 점도 바탕이어야 함
const bgPoint = (p, visH, { bar = BAR, pinch = false } = {}) =>
  p.evaluate(
    ([visH, bar, pinch]) => {
      const W = innerWidth
      const rects = [...document.querySelectorAll('[data-board-item]')].map((e) => e.getBoundingClientRect())
      const isBg = (x, y) => {
        const el = document.elementFromPoint(x, y)
        return !!el && !!el.closest('[data-board-host]') && !el.closest('[data-board-item],[data-board-ui],[data-term-keybar],button,input,a,[data-cam-pill],[data-sel-pill],[data-desk-foot],[data-desk-tools]')
      }
      const dist = (x, y) => Math.min(1e9, ...rects.map((r) => Math.max(r.left - x, x - r.right, r.top - y, y - r.bottom, 0)))
      let best = null
      const m = pinch ? 70 : 20
      for (let y = 60; y <= visH - bar - 60; y += 10)
        for (let x = m; x <= W - m; x += 10) {
          if (!isBg(x, y) || (pinch && !(isBg(x - 60, y) && isBg(x + 60, y)))) continue
          const d = dist(x, y)
          if (!best || d > best.d) best = { x, y, d }
        }
      return best
    },
    [visH, bar, pinch],
  )
// 한 손가락 끌기: 바탕에서 시작(없으면 null). from을 주면 그 점에서
async function handDrag(p, visH, { dx = 0, dy = 40, bar = BAR, from } = {}) {
  const at = from ?? (await bgPoint(p, visH, { bar }))
  if (!at) return null
  const f = await finger(p)
  await f.swipe({ x: at.x, y: at.y }, dx, dy, { steps: 12, pause: 20 })
  await settle(p, 300)
  return at
}
// 두 손가락 오므리기(배율을 줄임 = 카드가 화면 안에 남음): 첫째 손가락 -> 둘째 손가락 추가(f6-gesture 핀치와 같은 순서)
async function handPinch(p, visH, { from = 60, to = 40, bar = BAR } = {}) {
  const at = await bgPoint(p, visH, { bar, pinch: true })
  if (!at) return null
  const cdp = await p.context().newCDPSession(p)
  const pts = (d) => [{ x: at.x - d, y: at.y, id: 0 }, { x: at.x + d, y: at.y, id: 1 }]
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await send('touchStart', [pts(from)[0]])
  await send('touchStart', pts(from))
  for (let i = 1; i <= 10; i++) {
    await sleep(20)
    await send('touchMove', pts(from + ((to - from) * i) / 10))
  }
  await sleep(80)
  await send('touchEnd', [])
  await settle(p, 700)
  return at
}

// ===== 머리 띠 두 번 누르기 =====
const headBlank = (p, id) =>
  p.evaluate((id) => {
    const head = document.querySelector(`[data-board-item="${id}"] [data-card-head]`)
    const h = head.getBoundingClientRect()
    const t = head.querySelector('[data-card-title]')?.getBoundingClientRect()
    const at = { x: (t ? t.right : h.x + 40) + 16, y: h.y + h.height / 2 }
    return { ...at, onHead: !!document.elementFromPoint(at.x, at.y)?.closest(`[data-board-item="${id}"] [data-card-head]`) }
  }, id)
async function dblTapHead(p, id, label) {
  const at = await headBlank(p, id)
  check(`${label}: (준비) 두 번 누를 자리 = 그 카드 머리 띠 빈 자리`, at.onHead, at)
  await p.touchscreen.tap(at.x, at.y)
  await sleep(90)
  await p.touchscreen.tap(at.x, at.y)
  await settle(p, 700)
  return at
}

// ===== 공용 흐름 =====
const checkRect = async (name, p, run, want, tol = 2) => {
  const r = await rectOf(p, item(run.id))
  return check(name, sameRect(r, want, tol), { got: round(r), want: round(want) })
}
// 손으로 움직인 뒤 포커스가 풀렸으면(기대 밖) 알리고 프로그램으로 다시 줌 -> 뒤 항목이 이어지게
async function keepFocus(p, run, label) {
  const f = await focusedUid(p)
  if (f !== run.uid) {
    info(`${label}: 손으로 움직인 뒤 터미널 포커스가 풀렸음(${f}) -> 프로그램으로 다시 줌`)
    await focusOnly(p, run)
  }
  return f === run.uid
}

export async function gMemo() {
  const hash = await newBoard('f6-memo')
  const t = await runShell(hash, { x: 48, y: 48, w: 720, h: 240 })
  const t2 = await runShell(hash, { x: 3000, y: 3000, w: 720, h: 240 }) // 둘째 터미널: 필요한 항목에서만 가까이 가져옴
  const extraHashes = [] // 입력칸 단계가 만든 탁자(끝에 같이 지움)
  const t2At = (near_) => patchCard(t2.id, near_ ? { x: 48, y: 304, w: 720, h: 240 } : { x: 3000, y: 3000, w: 720, h: 240 })

  const open = async (dev, who) => {
    const p = await openPage(dev, { who })
    p.base = dev
    return p
  }
  const page = await open(PHONE, 'memo-phone')

  // 새로 읽고 이 탭을 크기 주인으로
  const load = async (p, cam = CAM, runs = [t], hashX = hash) => {
    await goBoard(p, hashX, cam, runs)
    const owned = hashX === hash ? await takeOwner(p, t) : true
    await settle(p, 200)
    return owned
  }
  // 항목 시작 준비: 화면 크기·카드 크기 되돌림 + storage 비움(앱이 옛 기억을 쥐고 있지 않게 새로 읽음)
  async function prep(p, { size = { w: 720, h: 240 }, cam = CAM, runs = [t] } = {}) {
    p.dev = p.base
    await p.setViewportSize({ width: p.base.w, height: p.base.h })
    await patchCard(t.id, { x: 48, y: 48, ...size })
    await goBoard(p, hash, cam, runs)
    if ((await rawMemo(p)) !== null) {
      await p.evaluate((k) => localStorage.removeItem(k), KEY)
      await goBoard(p, hash, cam, runs)
    }
    const owned = await takeOwner(p, t)
    await settle(p, 200)
    return { card: await serverCard(hash, t.id), owned }
  }
  // 터미널 포커스 + 열기 전 카메라 기록 + 키보드 열림
  async function openKb(p, run, label, { tap = true } = {}) {
    await blur(p)
    const ok = tap ? await tapTerm(p, run) : await focusOnly(p, run)
    check(`${label}: (준비) 터미널 포커스`, ok, await focusedUid(p))
    await sleep(300)
    const k0 = await camOf(p)
    await kbOpen(p)
    return k0
  }
  // 열기 -> 손으로 움직임 -> 닫기 -> 저장 확인. 기억을 만들어 두는 공용 흐름
  async function memorize(p, label, { how = 'drag', run = t, dy = 40 } = {}) {
    const k0 = await openKb(p, run, label)
    const fit = await rectOf(p, item(run.id))
    const visH = p.dev.h - KB
    const at = how === 'pinch' ? await handPinch(p, visH) : await handDrag(p, visH, { dy })
    check(`${label}: (준비) 바탕에서 손으로 움직임(${how})`, !!at, at)
    await keepFocus(p, run, label)
    const r1 = await rectOf(p, item(run.id)), k1 = await camOf(p)
    check(`${label}: (준비) 손으로 카드가 움직임`, !sameRect(r1, fit, 4), { fit: round(fit), r1: round(r1) })
    await kbClose(p)
    const entry = (await waitFor(() => entryOf(p, run.id), 3000)) || null
    check(`${label}: (준비) 닫으면 기억이 저장됨`, !!entry, await readMemo(p))
    return { k0, k1, fit, r1, entry }
  }
  // 카드를 API로 바꾸고 열린 화면에 보일 때까지 기다림(안 보이면 새로 읽음)
  async function changeCard(p, run, body, moved) {
    await patchCard(run.id, body)
    const live = await waitFor(async () => moved(await rectOf(p, item(run.id))), 3000)
    if (!live) {
      info(`카드 변경 ${JSON.stringify(body)}이 열린 화면에 3초 안에 안 보여 새로 읽음`)
      await load(p)
    }
    await settle(p, 300)
    return !!live
  }

  // ===== J1(기억) =====
  await step('J1(기억): 끌기 -> 닫기 -> 다시 열기', async () => {
    const b = await prep(page)
    check('J1(기억): (준비) 이 탭이 크기 주인', b.owned)
    const k0 = await openKb(page, t, 'J1(기억)')
    await checkFit('J1(기억): 처음 열림 = 자동 맞춤(기억 없음)', page, t, b.card, VISH)
    const fit = await rectOf(page, item(t.id))
    const at = await handDrag(page, VISH)
    check('J1(기억): (준비) 바탕 점을 찾아 한 손가락으로 끌기', !!at, at)
    await keepFocus(page, t, 'J1(기억)')
    const r1 = await rectOf(page, item(t.id)), k1 = await camOf(page), host = await rectOf(page, '[data-board-host]')
    check('J1(기억): (준비) 손으로 카드가 움직임', !sameRect(r1, fit, 4), { fit: round(fit), r1: round(r1) })
    info(`J1(기억): 열린 동안(닫기 전) storage = ${JSON.stringify(await readMemo(page))}`)
    await look(page, 'memo-j1-moved')
    await kbClose(page)
    check('J1(기억): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    const e = (await waitFor(() => entryOf(page, t.id), 3000)) || null
    check('J1(기억): storage에 그 카드 항목 생김(s·ox·oy·w·h·vw·t 숫자, w·h = 카드 크기, vw = 390, t = 방금)', shapeOk(e, b.card, PHONE.w), e)
    check('J1(기억): 항목 값 = 닫기 직전 화면(s = 카메라 배율, ox·oy = 카드 왼쪽 위 화면 자리 - 보드 영역 왼쪽 위)', !!e && near(e.s, k1.s, 0.01) && near(e.ox, r1.x - host.x, 2) && near(e.oy, r1.y - host.y, 2), { e, k1: round(k1), r1: round(r1), host: round(host) })
    check('J1(기억): 항목은 이 카드·이 폭 하나뿐(키 = 카드id@390)', Object.keys((await readMemo(page)) ?? {}).join() === keyAt(t.id, PHONE.w), await readMemo(page))
    const k0b = await openKb(page, t, 'J1(기억) 다시')
    await checkRect('J1(기억): 다시 열면 카드 화면 자리·크기 = 닫기 직전(r1)', page, t, r1)
    check('J1(기억): (확인) 자동 맞춤이 아님(기억이 적용됨)', !sameRect(await rectOf(page, item(t.id)), fitExpect(b.card, PHONE.w, VISH).rect, 3))
    await look(page, 'memo-j1-reopen')
    await kbClose(page)
    check('J1(기억): 다시 닫힘 = 열기 전 카메라(기억이 있어도)', sameCam(await camOf(page), k0b), { k0: round(k0b), now: round(await camOf(page)) })
    check('J1(기억): 움직이지 않았으니 항목 변경 없음(t까지 그대로)', norm(await entryOf(page, t.id)) === norm(e), { before: e, now: await entryOf(page, t.id) })
  })

  // ===== J1b(핀치 기억) =====
  await step('J1b(핀치 기억): 두 손가락으로 오므림 -> 닫기 -> 다시 열기', async () => {
    const b = await prep(page)
    const m = await memorize(page, 'J1b(핀치 기억)', { how: 'pinch' })
    const fitS = fitExpect(b.card, PHONE.w, VISH).s
    check('J1b(핀치 기억): 항목 배율이 자동 맞춤보다 작음(오므렸으니)', !!m.entry && m.entry.s < fitS - 0.03, { entryS: m.entry?.s, fitS })
    check('J1b(핀치 기억): 항목 값 = 닫기 직전 카메라 배율', !!m.entry && near(m.entry.s, m.k1.s, 0.01), { e: m.entry, k1: round(m.k1) })
    await openKb(page, t, 'J1b(핀치 기억) 다시')
    await checkRect('J1b(핀치 기억): 다시 열면 카드 화면 자리·크기 = 닫기 직전(r1)', page, t, m.r1)
    await kbClose(page)
  })

  // ===== J2(안 움직임) =====
  await step('J2(안 움직임): 열고 닫기만', async () => {
    const b = await prep(page)
    const k0 = await openKb(page, t, 'J2(안 움직임)')
    await checkFit('J2(안 움직임): 열림 = 자동 맞춤', page, t, b.card, VISH)
    await kbClose(page)
    check('J2(안 움직임): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('J2(안 움직임): 손대지 않았으니 storage에 그 카드 항목 없음', await absent(page, t.id), await readMemo(page))
    const k0b = await openKb(page, t, 'J2(안 움직임) 다시')
    await checkFit('J2(안 움직임): 다시 열어도 자동 맞춤', page, t, b.card, VISH)
    await kbClose(page)
    check('J2(안 움직임): 다시 닫힘 = 열기 전 카메라 · 항목 없음', sameCam(await camOf(page), k0b) && (await absent(page, t.id)), { now: round(await camOf(page)), memo: await readMemo(page) })
  })

  // ===== J3(카드 옮김) =====
  await step('J3(카드 옮김): 기억이 있는 카드를 API로 옮김(크기 같음)', async () => {
    const b = await prep(page)
    const m = await memorize(page, 'J3(카드 옮김)')
    const rc0 = await rectOf(page, item(t.id))
    const live = await changeCard(page, t, { x: 108, y: 138, w: b.card.w, h: b.card.h }, (r) => Math.abs(r.x - rc0.x) > 2 || Math.abs(r.y - rc0.y) > 2)
    info(`J3(카드 옮김): 열린 화면에 ${live ? '실시간으로 반영됨' : '반영 안 돼 새로 읽음'}`)
    const c = await serverCard(hash, t.id)
    check('J3(카드 옮김): (준비) 서버 카드 = 새 자리, 크기 같음', c.x === 108 && c.y === 138 && c.w === b.card.w && c.h === b.card.h, c)
    check('J3(카드 옮김): (준비) 닫힌 화면에서 카드 자리가 달라짐', !sameRect(await rectOf(page, item(t.id)), rc0, 2), { before: round(rc0), now: round(await rectOf(page, item(t.id))) })
    const k0 = await openKb(page, t, 'J3(카드 옮김) 다시')
    await checkRect('J3(카드 옮김): 다시 열면 카드 화면 자리·크기 = 닫기 직전(r1) = 기억이 카드를 따라감', page, t, m.r1)
    check('J3(카드 옮김): 기억 항목이 남아 있음(지우지 않음)', !!(await entryOf(page, t.id)))
    await kbClose(page)
    check('J3(카드 옮김): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
  })

  // ===== J4(크기 바뀜) =====
  await step('J4(크기 바뀜): 기억이 있는 카드 크기를 API로 바꿈', async () => {
    await prep(page)
    const m = await memorize(page, 'J4(크기 바뀜)')
    // 다른 폭의 기억도 하나 더 둠 -> 크기가 바뀌면 모든 폭이 지워져야 함
    await seed(page, { ...(await readMemo(page)), [keyAt(t.id, 820)]: mkMemo(m.entry, 820) })
    const rc0 = await rectOf(page, item(t.id))
    const live = await changeCard(page, t, { x: 48, y: 48, w: 640, h: 304 }, (r) => Math.abs(r.w - rc0.w) > 2 || Math.abs(r.h - rc0.h) > 2)
    info(`J4(크기 바뀜): 열린 화면에 ${live ? '실시간으로 반영됨' : '반영 안 돼 새로 읽음'}`)
    const c = await serverCard(hash, t.id)
    check('J4(크기 바뀜): (준비) 서버 카드 크기 640x304', c.w === 640 && c.h === 304, c)
    check('J4(크기 바뀜): (준비) 기억 항목은 아직 있음(바뀐 크기를 아직 모름)', !!(await entryOf(page, t.id)) && norm(await entryOf(page, t.id)) === norm(m.entry), await readMemo(page))
    const k0 = await openKb(page, t, 'J4(크기 바뀜) 다시')
    await checkFit('J4(크기 바뀜): 다시 열면 기억 대신 자동 맞춤(새 크기 기준)', page, t, c, VISH)
    check('J4(크기 바뀜): 다시 열면 그 카드의 모든 폭 항목이 지워짐', !!(await waitFor(async () => (await keysFor(page, t.id)).length === 0, 3000)), await readMemo(page))
    await kbClose(page)
    check('J4(크기 바뀜): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('J4(크기 바뀜): 닫은 뒤에도 항목 없음(손대지 않았으니 다시 생기지 않음)', await absent(page, t.id), await readMemo(page))
  })

  // ===== J5(머리 띠 두 번) · J5b(닫힌 채 머리 띠) · J5c(다른 카드 머리 띠) =====
  await step('J5(머리 띠 두 번): 키보드 열린 채 + 포커스가 그 카드 = 기억 지움 + 자동 맞춤', async () => {
    const b = await prep(page)
    const m = await memorize(page, 'J5(머리 띠 두 번)')
    const k0 = await openKb(page, t, 'J5(머리 띠 두 번) 다시')
    await checkRect('J5(머리 띠 두 번): (준비) 기억이 적용됨(r1)', page, t, m.r1)
    // 3단계(JQ5 안 A): 머리 띠를 한 번만 눌러도 포커스·키 줄 유지, 카메라·기억은 그대로
    const one = await headBlank(page, t.id)
    check('J5(머리 띠 두 번): (준비) 한 번 누를 자리 = 그 카드 머리 띠 빈 자리', one.onHead, one)
    await page.touchscreen.tap(one.x, one.y)
    await sleep(700)
    check('J5(머리 띠 두 번): 머리 띠를 한 번만 눌러도 포커스·키 줄 유지', (await focusedUid(page)) === t.uid && !!(await barOf(page)), { focus: await focusedUid(page), bar: await barOf(page) })
    check('J5(머리 띠 두 번): 한 번 누름 = 카드 화면 자리·기억 그대로', sameRect(await rectOf(page, item(t.id)), m.r1, 2) && norm(await entryOf(page, t.id)) === norm(m.entry), { rect: round(await rectOf(page, item(t.id))), r1: round(m.r1), memo: await readMemo(page) })
    await dblTapHead(page, t.id, 'J5(머리 띠 두 번)')
    check('J5(머리 띠 두 번): 포커스가 터미널에 남음(남지 않으면 실패)', (await focusedUid(page)) === t.uid, await focusedUid(page))
    check('J5(머리 띠 두 번): 키보드 유지(키 줄이 그대로 있음)', !!(await barOf(page)), await barOf(page))
    check('J5(머리 띠 두 번): storage 항목이 지워짐', !!(await waitFor(async () => (await entryOf(page, t.id)) === null, 3000)), await readMemo(page))
    await checkFit('J5(머리 띠 두 번): 자동 맞춤으로 돌아감', page, t, b.card, VISH)
    await look(page, 'memo-j5-fit')
    await kbClose(page)
    check('J5(머리 띠 두 번): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('J5(머리 띠 두 번): 닫은 뒤에도 항목 없음(맞춤은 손으로 움직인 게 아님)', await absent(page, t.id), await readMemo(page))
  })

  await step('J5b(닫힌 채 머리 띠): 키보드 닫힌 채 머리 띠 두 번 = 카드 맞춤(HD1), 기억 그대로', async () => {
    await prep(page)
    const m = await memorize(page, 'J5b(닫힌 채 머리 띠)')
    await blur(page)
    const before = norm(await entryOf(page, t.id)), r0 = await rectOf(page, item(t.id))
    await dblTapHead(page, t.id, 'J5b(닫힌 채 머리 띠)')
    const r = await rectOf(page, item(t.id))
    const f = fitCenter(await rectOf(page, '[data-board-host]'), r, (await camOf(page)).s)
    check('J5b(닫힌 채 머리 띠): 720폭 카드가 기준 배율 50%(360px)로 아래 32px 뺀 화면 가운데(HD1)', f.ok && near(r.x, (PHONE.w - 360) / 2, 2) && near(r.w, 360, 3), { got: round(r), before: round(r0), want: f.want, off: f.off && round(f.off) })
    check('J5b(닫힌 채 머리 띠): storage 항목 그대로(t까지)', norm(await entryOf(page, t.id)) === before, { before: m.entry, now: await entryOf(page, t.id) })
    await openKb(page, t, 'J5b(닫힌 채 머리 띠) 이어서')
    await checkRect('J5b(닫힌 채 머리 띠): (확인) 이어서 열면 여전히 기억 적용(r1)', page, t, m.r1)
    await kbClose(page)
  })

  await step('J5c(다른 카드 머리 띠): 키보드 열린 채 다른 카드 머리 띠 두 번 = 그 카드 맞춤(HD1), 기억 그대로', async () => {
    await t2At(true)
    await prep(page, { runs: [t, t2] })
    const m = await memorize(page, 'J5c(다른 카드 머리 띠)')
    const before = norm(m.entry)
    await openKb(page, t, 'J5c(다른 카드 머리 띠) 다시')
    await checkRect('J5c(다른 카드 머리 띠): (준비) 기억이 적용됨(r1)', page, t, m.r1)
    await dblTapHead(page, t2.id, 'J5c(다른 카드 머리 띠)')
    const r2 = await rectOf(page, item(t2.id))
    // 세로 자리는 키보드·키 줄 때문에 안 봄(720x240이라 어느 높이든 50%로 들어감)
    check('J5c(다른 카드 머리 띠): 둘째 카드 맞춤(720폭이 기준 배율 50% = 360px, 가로 가운데)', near(r2.x, (PHONE.w - 360) / 2, 2) && near(r2.w, 360, 3), round(r2))
    check('J5c(다른 카드 머리 띠): 첫째 카드 항목 그대로(t까지)', norm(await entryOf(page, t.id)) === before, { before: m.entry, now: await entryOf(page, t.id) })
    check('J5c(다른 카드 머리 띠): 둘째 카드 항목은 안 생김', (await keysFor(page, t2.id)).length === 0, await readMemo(page))
    info(`J5c(다른 카드 머리 띠): 포커스 = ${(await focusedUid(page)) === t.uid ? '첫째 터미널 그대로' : (await focusedUid(page)) === t2.uid ? '둘째 터미널로 옮겨감' : '없음'}, 키 줄 ${(await barOf(page)) ? '있음' : '없음'}`)
    await kbClose(page)
    check('J5c(다른 카드 머리 띠): 닫은 뒤에도 첫째 항목 그대로 · 둘째 항목 없음', norm(await entryOf(page, t.id)) === before && (await keysFor(page, t2.id)).length === 0, await readMemo(page))
    await t2At(false)
  })

  // ===== J12(머리 띠 끌기) — 3단계(JQ5 안 A) =====
  await step('J12(머리 띠 끌기): 키보드 열린 채 포커스 카드의 머리 띠를 끌면 카드가 옮겨짐(포커스는 기록만)', async () => {
    const b = await prep(page)
    const k0 = await openKb(page, t, 'J12(머리 띠 끌기)')
    await checkFit('J12(머리 띠 끌기): 열림 = 자동 맞춤', page, t, b.card, VISH)
    const fit = await rectOf(page, item(t.id)), kOpen = await camOf(page)
    const at = await headBlank(page, t.id)
    check('J12(머리 띠 끌기): (준비) 끌기 시작 자리 = 그 카드 머리 띠', at.onHead, at)
    // swipe를 풀어 쓴 것 = 포커스가 어느 순간 풀리는지(누름 직후 / 끄는 중 / 뗀 뒤) 남김(원인 추정용)
    const f = await finger(page)
    const foc = async () => ((await focusedUid(page)) === t.uid ? '터미널' : '풀림')
    await f.down({ x: at.x, y: at.y })
    await sleep(120)
    const fDown = await foc()
    for (let i = 1; i <= 12; i++) {
      await f.move({ x: at.x, y: at.y + (40 * i) / 12 })
      await sleep(20)
    }
    const fMove = await foc()
    await sleep(80)
    await f.up()
    await sleep(300)
    info(`J12(머리 띠 끌기): 포커스 = 누른 직후 ${fDown} · 끄는 중 ${fMove} · 뗀 뒤 ${await foc()}`)
    await settle(page, 400)
    const moved = await waitFor(async () => Math.abs((await serverCard(hash, t.id)).y - b.card.y) >= 16, 3000)
    const c = await serverCard(hash, t.id), r = await rectOf(page, item(t.id))
    check('J12(머리 띠 끌기): 카드가 옮겨짐(서버 카드 y가 바뀜)', !!moved, { before: b.card, now: c })
    check('J12(머리 띠 끌기): 화면에서도 손가락만큼 아래로(40px, 격자 맞춤 오차 14)', near(r.y - fit.y, 40, 14) && near(r.x, fit.x, 14), { fit: round(fit), now: round(r) })
    info(`J12(머리 띠 끌기): 끈 뒤 포커스 ${(await focusedUid(page)) === t.uid ? '유지' : '풀림'} · 키 줄 ${(await barOf(page)) ? '있음' : '없음'}(작업J 전부터 끌면 풀림 — JQ5 안 A는 누르기만 지킴, 12-07)`)
    info(`J12(머리 띠 끌기): 끈 뒤 카메라 ${sameCam(await camOf(page), kOpen) ? '그대로' : '바뀜 ' + JSON.stringify([round(kOpen), round(await camOf(page))])}`)
    await look(page, 'memo-j12-dragged')
    await kbClose(page)
    check('J12(머리 띠 끌기): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    info(`J12(머리 띠 끌기): 닫은 뒤 storage 항목 ${(await entryOf(page, t.id)) ? '있음(카드 끌기도 손으로 움직인 것으로 셈)' : '없음'}`)
  })

  // ===== J6(화면 폭) =====
  await step('J6(화면 폭): 390에서 기억 -> 430은 자동 맞춤(기억 남김) -> 390은 기억', async () => {
    const b = await prep(page)
    const m = await memorize(page, 'J6(화면 폭)')
    const before = norm(m.entry)
    page.dev = { ...PHONE, w: 430 }
    await page.setViewportSize({ width: 430, height: PHONE.h })
    await load(page)
    await openKb(page, t, 'J6(화면 폭) 폭 430')
    await checkFit('J6(화면 폭): 폭 430 = 기억을 안 쓰고 자동 맞춤', page, t, b.card, VISH)
    await kbClose(page)
    check('J6(화면 폭): 폭 430에서 열고 닫아도 390 항목 그대로(지우지 않음), 430 항목 없음', norm(await entryOf(page, t.id, PHONE.w)) === before && (await entryOf(page, t.id, 430)) === null, { before: m.entry, now: await readMemo(page) })
    page.dev = PHONE
    await page.setViewportSize({ width: PHONE.w, height: PHONE.h })
    await load(page)
    await openKb(page, t, 'J6(화면 폭) 폭 390')
    await checkRect('J6(화면 폭): 390으로 돌아와 열면 기억 적용(r1)', page, t, m.r1)
    await kbClose(page)
  })

  // ===== J7(새로고침) =====
  await step('J7(새로고침): 새로고침 뒤에도 기억 적용', async () => {
    await prep(page)
    const m = await memorize(page, 'J7(새로고침)')
    await load(page)
    check('J7(새로고침): 새로고침 뒤 storage 항목 그대로', norm(await entryOf(page, t.id)) === norm(m.entry), { before: m.entry, now: await entryOf(page, t.id) })
    await openKb(page, t, 'J7(새로고침) 새로고침 뒤')
    await checkRect('J7(새로고침): 새로고침 뒤 열면 카드 화면 자리·크기 = 닫기 직전(r1)', page, t, m.r1)
    await kbClose(page)
  })

  // ===== J8(터미널 아닌 입력칸) · K6(태블릿 입력칸) =====
  async function inputFlow(page, L) {
    const vw = page.base.w, visH = page.base.h - KB
    const hashF = await newBoard('f6-memo-input')
    extraHashes.push(hashF)
    const folder = await must('POST', `/boards/${hashF}/cards`, { kind: 'folder', nodeId: await mkFolder(), at: { x: 48, y: 48 } })
    await patchCard(folder.id, { x: 48, y: 48, w: 320, h: 304 })
    const FCAM = '0,200,0.75'
    const isFocused = (sel) => page.evaluate((sel) => document.activeElement === document.querySelector(sel), sel)
    // 경로 줄 빈 곳을 누름 -> 직접 입력(f6-etc와 같음)
    const tapPathBar = async () => {
      const p = await page.evaluate((id) => {
        const c = document.querySelector(`[data-board-item="${id}"] [data-crumbs]`).getBoundingClientRect()
        return { x: c.right + 6, y: c.y + c.height / 2 }
      }, folder.id)
      await page.touchscreen.tap(p.x, p.y)
      await sleep(300)
      return isFocused(PATH_INPUT)
    }
    const toBoard = async () => {
      page.dev = page.base
      await page.setViewportSize({ width: page.base.w, height: page.base.h })
      await goBoard(page, hashF, FCAM, [])
      await page.waitForSelector(`${item(folder.id)} [data-crumbs]`, { timeout: 10000 })
      await sleep(500)
    }
    await toBoard()
    if ((await rawMemo(page)) !== null) {
      await page.evaluate((k) => localStorage.removeItem(k), KEY)
      await toBoard()
    }
    check(`${L}: (준비) 경로 입력 포커스`, await tapPathBar())
    await settle(page, 200)
    const k0 = await camOf(page)
    await kbOpen(page)
    check(`${L}: (준비) 열림 = 보드 기본 맞춤으로 카메라가 움직임`, !sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    const fit = await rectOf(page, item(folder.id))
    const at = await handDrag(page, visH, { dy: -40, bar: 0 })
    check(`${L}: (준비) 바탕 점을 찾아 끌기`, !!at, at)
    if (!(await isFocused(PATH_INPUT))) {
      info(`${L}: 손으로 움직인 뒤 입력칸 포커스가 풀렸음 -> 프로그램으로 다시 줌`)
      await page.locator(PATH_INPUT).focus()
    }
    const r1 = await rectOf(page, item(folder.id))
    check(`${L}: (준비) 손으로 카드가 움직임`, !sameRect(r1, fit, 4), { fit: round(fit), r1: round(r1) })
    await look(page, `memo-input-${vw}`)
    await kbClose(page)
    check(`${L}: 닫힘 = 열기 전 카메라`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    await page.keyboard.press('Escape')
    await blur(page)
    await sleep(300)
    const e = (await waitFor(() => entryOf(page, folder.id), 3000)) || null
    check(`${L}: storage에 폴더 카드 항목 생김(키 = 카드id@${vw})`, shapeOk(e, { w: 320, h: 304 }, vw), await readMemo(page))
    check(`${L}: 경로 입력 포커스 다시`, await tapPathBar())
    await settle(page, 200)
    await kbOpen(page)
    await checkRect(`${L}: 다시 열면 카드 화면 자리·크기 = 닫기 직전(r1)`, page, { id: folder.id }, r1)
    await kbClose(page)
    await page.keyboard.press('Escape')
    await blur(page)
  }
  await step('J8(입력칸): 폴더 카드 경로 입력 — 열고 움직이고 닫음 -> 다시 열면 카드 화면 자리 같음', () => inputFlow(page, 'J8(입력칸)'))
  await step('K6(태블릿 입력칸): 820의 폴더 카드 경로 입력도 기억', async () => {
    const tp = await open(TABLET, 'memo-tablet-input')
    await inputFlow(tp, 'K6(태블릿 입력칸)')
    await tp.context().close()
  })

  // ===== J9b(띄우기). J9a(태블릿 저장 안 됨)는 KQ0로 뒤집혀 K1이 대신 =====
  await step('J9b(띄우기): 띄우기 방식은 저장도 적용도 안 함', async () => {
    const fp = await open(PHONE, 'memo-float')
    await prep(fp)
    await fp.evaluate((k) => localStorage.setItem(k, '"float"'), KBMODE)
    await load(fp)
    check('J9b(띄우기): (준비) 방식 float', (await fp.locator(`${item(t.id)} [data-act="kb-mode"]`).getAttribute('data-kb-mode')) === 'float')
    const want = { x: 0, y: 0, w: PHONE.w, h: VISH - BAR }
    await openKb(fp, t, 'J9b(띄우기)')
    await checkRect('J9b(띄우기): (준비) 띄운 카드 = (0, 0) 390 x (보이는 높이 - 키 줄)', fp, t, want, 1.5)
    // 카드가 화면을 채워 바탕이 없음 -> 카드 위 끌기와 두 손가락 오므리기를 해 봄
    const f = await finger(fp)
    await f.swipe({ x: 195, y: 250 }, 0, -40)
    const cdp = await fp.context().newCDPSession(fp)
    const pts = (d) => [{ x: 195 - d, y: 250, id: 0 }, { x: 195 + d, y: 250, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts(60)[0]] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(60) })
    for (let i = 1; i <= 8; i++) {
      await sleep(25)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(60 - i * 2.5) })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await settle(fp, 600)
    info(`J9b(띄우기): 카드 위 끌기·핀치 뒤 카드 ${JSON.stringify(round(await rectOf(fp, item(t.id))))}, 배율 ${(await camOf(fp)).s.toFixed(3)}`)
    await kbClose(fp)
    check('J9b(띄우기): 움직여 봐도 닫은 뒤 storage 항목 없음', await absent(fp, t.id), await readMemo(fp))
    await blur(fp)
    const planted = { [keyAt(t.id, PHONE.w)]: { s: 0.5, ox: 20, oy: 120, w: 720, h: 240, vw: PHONE.w, t: Date.now() } }
    await seed(fp, planted)
    await load(fp)
    await openKb(fp, t, 'J9b(띄우기) 기억이 있어도')
    await checkRect('J9b(띄우기): 기억이 있어도 띄운 카드 그대로(적용 안 함)', fp, t, want, 1.5)
    await kbClose(fp)
    check('J9b(띄우기): 기억 항목은 지우지도 바꾸지도 않음', norm(await readMemo(fp)) === norm(planted), { now: await readMemo(fp) })
    await fp.context().close()
  })

  // ===== J10(포커스 이동) =====
  await step('J10(포커스 이동): 열린 채 A에서 움직인 뒤 B 터미널로 포커스 = A 저장, B 자동 맞춤', async () => {
    await t2At(true)
    const b = await prep(page, { runs: [t, t2] })
    const cB = await serverCard(hash, t2.id)
    const k0 = await openKb(page, t, 'J10(포커스 이동)')
    await checkFit('J10(포커스 이동): A 열림 = 자동 맞춤', page, t, b.card, VISH)
    const fit = await rectOf(page, item(t.id))
    const at = await handDrag(page, VISH)
    check('J10(포커스 이동): (준비) A에서 손으로 끌기', !!at, at)
    await keepFocus(page, t, 'J10(포커스 이동)')
    const rA = await rectOf(page, item(t.id))
    check('J10(포커스 이동): (준비) A가 손으로 움직임', !sameRect(rA, fit, 4), { fit: round(fit), rA: round(rA) })
    check('J10(포커스 이동): (준비) 열린 채 B 터미널을 누름', await tapTerm(page, t2), await focusedUid(page))
    await settle(page)
    check('J10(포커스 이동): A 기억이 저장됨(포커스가 B로 옮겨간 순간)', !!(await waitFor(() => entryOf(page, t.id), 3000)), await readMemo(page))
    await checkFit('J10(포커스 이동): B = 자동 맞춤', page, t2, cB, VISH)
    check('J10(포커스 이동): B 항목은 아직 없음', (await keysFor(page, t2.id)).length === 0, await readMemo(page))
    await kbClose(page)
    check('J10(포커스 이동): 닫힘 = 처음 열기 전 카메라(옮겨 다닌 자리 아님)', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('J10(포커스 이동): 닫은 뒤에도 B 항목 없음(B는 손으로 안 움직임)', await absent(page, t2.id), await readMemo(page))
    await openKb(page, t, 'J10(포커스 이동) A 다시')
    await checkRect('J10(포커스 이동): A를 다시 열면 기억(rA)', page, t, rA)
    await kbClose(page)
    await t2At(false)
  })

  // ===== J11a(영역 밖 기억) · J11b(영역 밖 닫기) =====
  await step('J11a(영역 밖 기억): storage에 oy 3000을 써 넣으면 자동 맞춤, 항목 그대로', async () => {
    const b = await prep(page)
    const planted = { [keyAt(t.id, PHONE.w)]: { s: 0.5, ox: 20, oy: 3000, w: b.card.w, h: b.card.h, vw: PHONE.w, t: Date.now() } }
    await seed(page, planted)
    await load(page)
    check('J11a(영역 밖 기억): (준비) 새로 읽은 뒤에도 써 넣은 항목 그대로', norm(await readMemo(page)) === norm(planted), await readMemo(page))
    const k0 = await openKb(page, t, 'J11a(영역 밖 기억)')
    await checkFit('J11a(영역 밖 기억): 기억한 자리가 보이는 영역 밖 = 자동 맞춤', page, t, b.card, VISH)
    await kbClose(page)
    check('J11a(영역 밖 기억): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('J11a(영역 밖 기억): 항목 그대로(지우지 않음)', norm(await readMemo(page)) === norm(planted), await readMemo(page))
  })

  await step('J11b(영역 밖 닫기): 카드를 화면 밖으로 밀어 낸 채 닫으면 저장 안 함', async () => {
    const b = await prep(page)
    const k0 = await openKb(page, t, 'J11b(영역 밖 닫기)')
    await checkFit('J11b(영역 밖 닫기): 열림 = 자동 맞춤', page, t, b.card, VISH)
    // 카드 아래 바탕에서 시작해 위로 크게 끌기 -> 카드가 보이는 영역 위로 나감
    const at = await handDrag(page, VISH, { from: { x: 195, y: VISH - BAR - 50 }, dy: -380 })
    await handDrag(page, VISH, { from: { x: 195, y: VISH - BAR - 50 }, dy: -380 }) // KE: 위 끝에서 한 번 걸리므로(160px) 한 번 더
    check('J11b(영역 밖 닫기): (준비) 끌기', !!at, at)
    await keepFocus(page, t, 'J11b(영역 밖 닫기)')
    const r = await rectOf(page, item(t.id))
    check('J11b(영역 밖 닫기): (준비) 카드가 보이는 영역(키 줄 위) 밖으로 나감', r.y + r.h < 0 || r.y > VISH - BAR, round(r))
    await kbClose(page)
    check('J11b(영역 밖 닫기): 닫힘 = 열기 전 카메라', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('J11b(영역 밖 닫기): 저장 안 함(항목 없음)', await absent(page, t.id), await readMemo(page))
  })

  // ===== K: 큰 화면 · 접음·펼침(KQ0~KQ2) =====
  // 창 폭만 바꿈(Fold를 펴고 접는 것처럼 새로 읽지 않음)
  const toWidth = async (p, w) => {
    p.dev = { ...p.base, w }
    await p.setViewportSize({ width: w, height: p.base.h })
    await settle(p, 300)
  }
  const hostRect = (p) => rectOf(p, '[data-board-host]')

  await step('K1(태블릿 기억): 820에서 끌고 닫고 다시 열면 기억대로', async () => {
    const tp = await open(TABLET, 'memo-tablet')
    const b = await prep(tp, { size: { w: 720, h: 448 }, cam: '0,300,1' })
    const m = await memorize(tp, 'K1(태블릿 기억)')
    check('K1(태블릿 기억): 닫힘 = 열기 전 카메라', sameCam(await camOf(tp), m.k0), { k0: round(m.k0), now: round(await camOf(tp)) })
    check('K1(태블릿 기억): 키 = 카드id@820 하나, 값 모양(vw = 820)', Object.keys((await readMemo(tp)) ?? {}).join() === keyAt(t.id, TABLET.w) && shapeOk(m.entry, b.card, TABLET.w), await readMemo(tp))
    const k0 = await openKb(tp, t, 'K1(태블릿 기억) 다시')
    await checkRect('K1(태블릿 기억): 다시 열면 카드 화면 자리·크기 = 닫기 직전(r1)', tp, t, m.r1)
    await look(tp, 'memo-k1-reopen')
    await kbClose(tp)
    check('K1(태블릿 기억): 다시 닫힘 = 열기 전 카메라', sameCam(await camOf(tp), k0), { k0: round(k0), now: round(await camOf(tp)) })
    await tp.context().close()
  })

  await step('K2(태블릿 기억 없음): 820 + 기억 없음 = 카메라 그대로', async () => {
    const tp = await open(TABLET, 'memo-tablet-none')
    await prep(tp, { size: { w: 720, h: 448 }, cam: '0,300,1' })
    const k0 = await openKb(tp, t, 'K2(태블릿 기억 없음)')
    check('K2(태블릿 기억 없음): 열려도 카메라 그대로(자동 맞춤 없음)', sameCam(await camOf(tp), k0), { k0: round(k0), now: round(await camOf(tp)) })
    await kbClose(tp)
    check('K2(태블릿 기억 없음): 닫혀도 그대로', sameCam(await camOf(tp), k0), { k0: round(k0), now: round(await camOf(tp)) })
    check('K2(태블릿 기억 없음): 손대지 않았으니 항목 없음', await absent(tp, t.id), await readMemo(tp))
    await tp.context().close()
  })

  await step('K3(접음·펼침): 390 기억 A, 820 기억 B가 따로', async () => {
    const fp = await open(PHONE, 'memo-fold')
    await prep(fp)
    const a = await memorize(fp, 'K3(접음·펼침) 접은 390')
    await toWidth(fp, 820)
    const k0 = await openKb(fp, t, 'K3(접음·펼침) 펼친 820 처음')
    check('K3(접음·펼침): 펼친 화면 처음 = 390 기억을 안 쓰고 카메라 그대로', sameCam(await camOf(fp), k0), { k0: round(k0), now: round(await camOf(fp)) })
    await kbClose(fp)
    const w = await memorize(fp, 'K3(접음·펼침) 펼친 820', { dy: -60 })
    check('K3(접음·펼침): 키 둘(카드id@390 · @820), 390 것은 그대로', (await keysFor(fp, t.id)).join() === [keyAt(t.id, 390), keyAt(t.id, 820)].join() && norm(await entryOf(fp, t.id, 390)) === norm(a.entry), await readMemo(fp))
    await toWidth(fp, 390)
    await openKb(fp, t, 'K3(접음·펼침) 다시 390')
    await checkRect('K3(접음·펼침): 다시 접으면 A', fp, t, a.r1)
    await kbClose(fp)
    await toWidth(fp, 820)
    await openKb(fp, t, 'K3(접음·펼침) 다시 820')
    await checkRect('K3(접음·펼침): 다시 펴면 B', fp, t, w.r1)
    await kbClose(fp)
    await fp.context().close()
  }, 180_000)

  await step('K4(예전 키): 카드 id만 쓴 예전 기억을 읽고, 다시 저장하면 새 키로', async () => {
    const b = await prep(page)
    const old = mkMemo(b.card, PHONE.w)
    await seed(page, { [t.id]: old })
    await load(page)
    const want = rectFrom(old, await hostRect(page))
    await openKb(page, t, 'K4(예전 키)')
    await checkRect('K4(예전 키): 예전 모양 키(vw 390)가 390에서 적용됨', page, t, want)
    await kbClose(page)
    check('K4(예전 키): 손대지 않고 닫으면 storage 그대로', norm(await readMemo(page)) === norm({ [t.id]: old }), await readMemo(page))
    const m = await memorize(page, 'K4(예전 키) 다시')
    check('K4(예전 키): 움직이고 닫으면 키가 카드id@390으로 바뀌고 예전 키는 지워짐', (await keysFor(page, t.id)).join() === keyAt(t.id, PHONE.w), await readMemo(page))
    await openKb(page, t, 'K4(예전 키) 새 키')
    await checkRect('K4(예전 키): 새 키의 기억이 적용됨(r1)', page, t, m.r1)
    await kbClose(page)
  })

  await step('K4b(예전 키·다른 폭): 820에서 저장·지우기를 해도 vw 390인 예전 기억은 남음', async () => {
    const b = await prep(page)
    const old = mkMemo(b.card, PHONE.w)
    await seed(page, { [t.id]: old })
    await load(page)
    await toWidth(page, 820)
    const m = await memorize(page, 'K4b(예전 키·다른 폭) 820')
    check('K4b(예전 키·다른 폭): 820에서 저장해도 예전 키(vw 390)는 남음 + 카드id@820 생김', norm((await readMemo(page))?.[t.id] ?? null) === norm(old) && !!(await entryOf(page, t.id, 820)), await readMemo(page))
    // 지우기: 상태를 다시 써 넣고 820에서 머리 띠 두 번
    await seed(page, { [t.id]: old, [keyAt(t.id, 820)]: m.entry })
    await openKb(page, t, 'K4b(예전 키·다른 폭) 지우기')
    await dblTapHead(page, t.id, 'K4b(예전 키·다른 폭)')
    await sleep(300)
    check('K4b(예전 키·다른 폭): 820에서 머리 띠 두 번 = @820만 지워지고 예전 키(vw 390)는 남음', (await entryOf(page, t.id, 820)) === null && norm((await readMemo(page))?.[t.id] ?? null) === norm(old), await readMemo(page))
    await kbClose(page)
    await toWidth(page, PHONE.w)
  })

  await step('K5(폭별 지우기): 390에서 머리 띠 두 번 = 390만 지워짐', async () => {
    const b = await prep(page)
    const a = mkMemo(b.card, 390), w = mkMemo(b.card, 820, { s: 0.6, ox: 200, oy: 60 })
    await seed(page, { [keyAt(t.id, 390)]: a, [keyAt(t.id, 820)]: w })
    await load(page)
    const wantA = rectFrom(a, await hostRect(page))
    await openKb(page, t, 'K5(폭별 지우기)')
    await checkRect('K5(폭별 지우기): (준비) 390 기억이 적용됨', page, t, wantA)
    await dblTapHead(page, t.id, 'K5(폭별 지우기)')
    check('K5(폭별 지우기): 390 항목이 지워짐', !!(await waitFor(async () => (await entryOf(page, t.id, 390)) === null, 3000)), await readMemo(page))
    check('K5(폭별 지우기): 820 항목은 그대로(t까지)', norm(await entryOf(page, t.id, 820)) === norm(w), await readMemo(page))
    await checkFit('K5(폭별 지우기): 390은 자동 맞춤으로', page, t, b.card, VISH)
    await kbClose(page)
    await toWidth(page, 820)
    const wantB = rectFrom(w, await hostRect(page))
    await openKb(page, t, 'K5(폭별 지우기) 820')
    await checkRect('K5(폭별 지우기): 820 기억은 여전히 적용됨', page, t, wantB)
    await kbClose(page)
    await toWidth(page, PHONE.w)
  })

  skip('기억은 최근 100장까지', '단위 시험(kbCamMemo.test.ts)으로 확인하는 약속(지시문) — 화면 시험에선 생략')

  await closeAll()
  await cleanup([hash, ...extraHashes], [])
}
