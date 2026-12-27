// F4 시험 묶음 shared: 공용 고침 1~8(vault REF-react-rework-f4-build.md "공용 고침") — 기준 = Claude의 fix·chk 스크립트
// 고침 8(끌기 사본 copy 값)은 drag 묶음의 "끌기 사본" 항목이 봄
import { MAIN } from './f4-env.mjs'
import {
  T, allow, api, camOf, cardsOf, check, cleanup, goBoard, item, kidNames, look, mk, newBoard, newPage, openCard, parkRoot, settleCam, skip, sleep, step,
  touchOf, waitFor, tapSelect,
} from './f4-lib.mjs'

export async function gShared() {
  allow(/status of (400|403|404|409)/)
  allow(/net::ERR_ABORTED|net::ERR_FAILED/)
  const hashes = [], nodes = []
  const F = await mk('FOLDER', 'sh-F', { dev: MAIN })
  nodes.push(F)
  await mk('FOLDER', 'sh-sub', { parent: F })
  const runId = await mk('SCRIPT', 'sh-run.sh', { content: '#!/bin/sh\necho sh; sleep 20\n' })
  nodes.push(runId)
  const MANY = await mk('FOLDER', 'sh-many')
  nodes.push(MANY)
  for (let i = 1; i <= 40; i++) await mk('FOLDER', `m${String(i).padStart(2, '0')}`, { parent: MANY })
  for (let i = 1; i <= 16; i++) nodes.push(await mk('FOLDER', `sh-r${String(i).padStart(2, '0')}`))

  const page = await newPage({ who: 'shared' })
  const cell = (pg, card, name) => pg.locator(`${item(card)} [data-node-id]`).filter({ has: pg.getByText(name, { exact: true }) })

  // ---- 고침 2: 루트 카드 탭 둘 ----
  await step('루트 카드 "카드 목록 / 내 루트"(고침 2)', async () => {
    const hash = await newBoard('f4-shared-root')
    hashes.push(hash)
    const root = (await cardsOf(hash)).find((c) => c.kind === 'root').id
    await api('PATCH', `/cards/${root}`, { x: 24, y: 24 })
    const R = page.locator(item(root))
    const open = () => goBoard(page, hash, '0,0,1', [root])
    const toRoot = async () => {
      await R.locator('[data-tab="root"]').click()
      await R.locator('[data-root-list] [data-node-id]').first().waitFor()
    }
    await open()
    check('탭 넷: 카드 목록·내 루트·내 장비·환경 변수', (await R.locator('[data-root-tabs] [data-tab]').count()) === 4 && (await R.locator('[data-tab="env"]').innerText()).includes('환경 변수') && (await R.locator('[data-tab="cards"]').innerText()).includes('카드 목록') && (await R.locator('[data-tab="root"]').innerText()).includes('내 루트') && (await R.locator('[data-tab="devices"]').innerText()).includes('내 장비'))
    check('처음 = 카드 목록 탭', (await R.locator('[data-root-list]').count()) === 0)
    await toRoot()
    const rows = await R.locator('[data-root-list] [data-node-id]').allInnerTexts()
    check('내 루트 목록 = 루트의 폴더·스크립트', rows.some((r) => r.includes('sh-F')) && rows.some((r) => r.includes('sh-run.sh')), rows)
    check('맨 위 "내 루트 전체를 카드로 열기"', (await R.locator('[data-root-open]').innerText()).includes('내 루트 전체를 카드로 열기'))
    await look(page, 'shared-root-tab')
    await R.locator('[data-root-open]').click()
    const all = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'folder' && c.nodeId === null))
    check('"전체를 카드로" = 루트 목록 폴더 카드(부모 = 모아 보기)', all && all.parentId === root, all)
    await open()
    await toRoot()
    await R.locator(`[data-root-list] [data-node-id="${F}"]`).click()
    const one = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'folder' && c.nodeId === F))
    check('루트 폴더 누름 = 그 폴더 카드', one && one.parentId === root, one)
    // 루트 바로 아래 스크립트는 장비를 가질 수 없음(DB: 장비는 폴더만) -> 흐리게, 누르면 실행 대신 편집 창(시험-F4-3(내 루트의 스크립트))
    await open()
    await toRoot()
    const sRow = R.locator(`[data-root-list] [data-node-id="${runId}"]`)
    check('루트 스크립트 칸 = 흐림', Number(await sRow.evaluate((e) => getComputedStyle(e).opacity)) < 1)
    let asked = false
    const onReq = (r) => { if (r.url().includes(`/api/workers?nodeId=${runId}`)) asked = true }
    page.on('request', onReq)
    await sRow.click()
    const dlg = page.locator('[data-dialog=edit]')
    check('루트 스크립트 누름 = 편집 창(실행 안 함)', await waitFor(async () => (await dlg.count()) === 1, 5000))
    page.off('request', onReq)
    check('실행 요청 없음, 터미널 카드 없음', !asked && (await cardsOf(hash)).every((c) => c.kind !== 'terminal'))
    await dlg.locator('[data-dialog-btn=close]').click()
    check('바꾼 것 없으면 바로 닫힘', await waitFor(async () => (await dlg.count()) === 0, 3000))
    await open()
    await R.locator('[data-tab="cards"]').click()
    check('카드 목록 탭으로 돌아가면 연 카드들이 보임', await waitFor(async () => {
      const t = await R.innerText()
      return t.includes('sh-F') && t.includes('내 루트') && (await R.locator('[data-root-list]').count()) === 0
    }, 5000), await R.innerText())
  })

  // ---- 고침 3: 메뉴 안 누름이 칸·경로 줄로 안 올라감 ----
  await step('칸 메뉴가 누름을 탁자·칸으로 넘기지 않음(고침 3)', async () => {
    const hash = await newBoard('f4-shared-menu')
    hashes.push(hash)
    await parkRoot(hash)
    const fc = (await openCard(hash, { kind: 'folder', nodeId: F }, { x: 24, y: 24, w: 480, h: 400 })).id
    const dc = (await openCard(hash, { kind: 'device', nodeId: F, instance: T.inst, path: T.fx.work }, { x: 528, y: 24, w: 640, h: 480 })).id
    await goBoard(page, hash, '0,0,1', [fc, dc])
    const crumbs = async () => (await page.locator(`${item(fc)} [data-crumbs]`).innerText()).replace(/\s+/g, '')
    const kinds = [
      ['폴더', fc, cell(page, fc, 'sh-sub')],
      ['장비', dc, page.locator(`${item(dc)} [data-entry-path="${T.fx.work}/sub"]`)],
    ]
    for (const [label, card, target] of kinds) {
      const C = page.locator(item(card))
      const clean = async () => (await C.locator('[data-dir-cell][data-focused]').count()) === 0 && (await C.locator('[data-dir-cell][data-checked]').count()) === 0 && (await C.locator('[data-path-input]').count()) === 0
      await target.waitFor()
      const cam0 = await camOf(page)
      await target.locator('[data-row-menu]').click()
      const head = page.locator('[role=menu] [data-row-info]')
      await head.waitFor()
      await head.click()
      await sleep(400)
      check(`${label} ⋮: 메뉴 안(정보 칸) 누름이 칸을 고르지 않음`, await clean())
      await head.dblclick()
      await sleep(600)
      check(`${label} ⋮: 메뉴 안 두 번 누름이 칸을 열지 않음`, (await clean()) && (await target.count()) === 1)
      // 메뉴 안에서 시작한 끌기가 탁자·칸 끌기가 되지 않음
      const hb = await head.boundingBox()
      await page.mouse.move(hb.x + 20, hb.y + 10)
      await page.mouse.down()
      await page.mouse.move(hb.x + 90, hb.y + 70, { steps: 8 })
      await sleep(200)
      const dragging = await page.locator('[data-drag-chip]').count()
      await page.mouse.up()
      const cam1 = await camOf(page)
      check(`${label} ⋮: 메뉴 안 끌기는 카메라·칸 끌기가 아님`, dragging === 0 && Math.abs(cam1.tx - cam0.tx) < 0.5 && Math.abs(cam1.ty - cam0.ty) < 0.5, { dragging, cam0, cam1 })
      if ((await page.locator('[role=menu]').count()) > 0) await page.mouse.click(1300, 700) // 바깥 덮개
      await page.locator('[role=menu]').waitFor({ state: 'detached' })
      await sleep(400)
      check(`${label} ⋮: 바깥 누름 = 닫기만(칸·경로 입력 그대로)`, await clean())
      await target.locator('[data-row-menu]').click()
      await page.locator('[role=menu] [data-act=select]').click()
      await page.locator('[role=menu]').waitFor({ state: 'detached' })
      await sleep(400)
      check(`${label} ⋮: 메뉴 항목 누름이 칸 누름·경로 입력이 안 됨`, (await C.locator('[data-dir-cell][data-focused]').count()) === 0 && (await C.locator('[data-path-input]').count()) === 0 && (await C.locator('[data-dir-cell][data-checked]').count()) === 1)
      await target.click() // 선택 모드 = 체크 해제
    }
    check('폴더 카드는 그 폴더 그대로', (await crumbs()) === '기본/sh-F', await crumbs())
  })

  // ---- 고침 4: 경로 후보 목록이 칸 버튼 위에 ----
  await step('경로 후보가 칸 버튼 위에 그려짐(고침 4)', async () => {
    const hash = await newBoard('f4-shared-cand')
    hashes.push(hash)
    await parkRoot(hash)
    const fc = (await openCard(hash, { kind: 'folder', nodeId: MANY }, { x: 24, y: 24, w: 480, h: 400 })).id
    const dc = (await openCard(hash, { kind: 'device', nodeId: F, instance: T.inst, path: T.fx.work }, { x: 528, y: 24, w: 640, h: 480 })).id
    await goBoard(page, hash, '0,0,1', [fc, dc])
    const covered = (card) =>
      page.locator(`${item(card)} [data-path-cand]`).evaluateAll((els) => {
        const list = els[0]?.parentElement?.getBoundingClientRect()
        return els
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return list && r.top >= list.top - 1 && r.bottom <= Math.min(list.bottom, innerHeight) + 1
          })
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return ![0.05, 0.5, 0.95].every((k) => el.contains(document.elementFromPoint(r.x + Math.min(r.width * k, r.width - 2) + 1, r.y + r.height / 2)))
          })
          .map((el) => el.getAttribute('data-path-cand'))
      })
    for (const [label, card, text] of [['폴더', fc, '기본/sh-many/'], ['장비', dc, `${T.fx.work}/`]]) {
      const C = page.locator(item(card))
      await C.locator('[data-card-head]').click({ position: { x: 150, y: 16 } })
      await page.keyboard.press('Control+l')
      await C.locator('[data-path-input] input').fill(text)
      await C.locator('[data-path-cand]').first().waitFor()
      await sleep(300)
      const bad = await covered(card)
      check(`${label}: 보이는 후보가 칸 버튼에 안 가림`, bad.length === 0, bad)
      await C.locator('[data-path-input] input').press('Escape')
    }
  })

  // ---- 고침 1: 터치 스크롤 ----
  await step('터치로 목록 스크롤(고침 1)', async () => {
    const hash = await newBoard('f4-shared-touch')
    hashes.push(hash)
    const root = (await cardsOf(hash)).find((c) => c.kind === 'root').id
    await api('PATCH', `/cards/${root}`, { x: 24, y: 24, w: 320, h: 320 })
    const fc = (await openCard(hash, { kind: 'folder', nodeId: MANY }, { x: 368, y: 24, w: 480, h: 400 })).id
    const dc = (await openCard(hash, { kind: 'device', nodeId: F, instance: T.inst, path: T.fx.many }, { x: 872, y: 24, w: 480, h: 400 })).id
    const tp = await newPage({ touch: true, who: 'shared-touch' })
    await goBoard(tp, hash, '0,0,1', [fc, dc])
    await tp.locator(`${item(root)} [data-tab="root"]`).tap()
    await tp.locator(`${item(root)} [data-root-list] [data-node-id]`).first().waitFor()
    await tp.locator(`${item(fc)} [data-dir-cell]`).first().waitFor()
    await tp.locator(`${item(dc)} [data-dir-cell]`).first().waitFor()
    const touch = await touchOf(tp)
    for (const [label, card] of [['모아 보기(내 루트)', root], ['폴더 카드', fc], ['장비 카드', dc]]) {
      const sc = tp.locator(`${item(card)} [data-board-scroll]`).last() // 모아 보기 카드는 탭 줄(가로 스크롤)도 data-board-scroll이라 목록 칸 = 마지막
      await tapSelect(tp, card, { touch: true }) // TF: 안 고른 카드의 몸통 쓸기 = 카메라 -> 먼저 고름
      const m = await sc.evaluate((e) => ({ over: e.scrollHeight - e.clientHeight, ta: getComputedStyle(e).touchAction }))
      const b = await sc.boundingBox()
      const cam0 = await camOf(tp)
      const from = { x: b.x + b.width / 2, y: b.y + b.height - 30 }
      await touch.swipe(from, { x: from.x, y: from.y - 200 })
      const top = await waitFor(async () => {
        const t = await sc.evaluate((e) => e.scrollTop)
        return t > 50 ? t : false
      }, 3000)
      const cam1 = await camOf(tp)
      check(`${label}: 터치로 밀면 목록이 스크롤`, m.over > 100 && !!top, { ...m, top })
      check(`${label}: touch-action = 스크롤 허용, 카메라 그대로`, m.ta.includes('pan-y') && Math.abs(cam1.ty - cam0.ty) < 0.5 && Math.abs(cam1.tx - cam0.tx) < 0.5, { ta: m.ta, cam0, cam1 })
      check(`${label}: 스크롤이 칸 끌기·체크가 안 됨`, (await tp.locator('[data-drag-chip]').count()) === 0 && (await tp.locator(`${item(card)} [data-checked]`).count()) === 0)
      await sleep(600)
    }
    await tp.close()
    await page.bringToFront()
  })

  // ---- 고침 5: 흐림·글꼴 ----
  await step('꺼진 버튼 흐림·글꼴 상속(고침 5)', async () => {
    const hash = await newBoard('f4-shared-style')
    hashes.push(hash)
    await parkRoot(hash)
    const fc = (await openCard(hash, { kind: 'folder', nodeId: F }, { x: 24, y: 24, w: 480, h: 400 })).id
    const dc = (await openCard(hash, { kind: 'device', nodeId: F, instance: T.inst, path: T.fx.work }, { x: 528, y: 24, w: 640, h: 480 })).id
    const opacity = (loc) => loc.evaluate((e) => Number(getComputedStyle(e).opacity))
    await goBoard(page, hash, '0,0,1', [fc, dc])
    const upload = page.locator(`${item(dc)} [data-tool=upload]`)
    await page.locator(`${item(dc)} [data-dir-cell]`).first().waitFor()
    const on = await opacity(upload)
    await page.route(`**/api/boards/${hash}`, async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      body.cards = body.cards.map((c) => (c.kind === 'device' ? { ...c, level: 10 } : c))
      await route.fulfill({ response: res, json: body })
    })
    await goBoard(page, hash, '0,0,1', [fc, dc])
    await page.locator(`${item(dc)} [data-dir-cell]`).first().waitFor()
    const off = await waitFor(async () => (await upload.isDisabled()) && (await opacity(upload)), 5000)
    check('꺼진 primary 찰떡 칸(올리기) = 흐림', on === 1 && off > 0 && off < 0.6, { on, off })
    await page.unroute(`**/api/boards/${hash}`)
    await goBoard(page, hash, '0,0,1', [fc, dc])
    await page.locator(`${item(fc)} [data-dir-cell]`).first().waitFor()
    await page.locator(`${item(dc)} [data-dir-cell]`).first().waitFor()
    const odd = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('[data-board-item] button, [data-board-item] input, [role=dialog] button, [role=dialog] input')]
          .filter((e) => getComputedStyle(e).fontFamily !== getComputedStyle(e.parentElement).fontFamily)
          .map((e) => `${e.tagName} ${e.getAttribute('data-act') ?? e.getAttribute('data-tool') ?? e.textContent?.slice(0, 20)}: ${getComputedStyle(e).fontFamily.slice(0, 30)}`)
          .slice(0, 5),
      )
    const n = await page.locator('[data-board-item] button').count()
    let bad = await odd()
    check('카드 안 버튼 글꼴 = 부모 글꼴(브라우저 기본 아님)', n > 10 && bad.length === 0, { n, bad })
    await page.locator(`${item(fc)} [data-card-head]`).click({ position: { x: 150, y: 16 } })
    await page.keyboard.press('Control+l')
    await page.locator(`${item(fc)} [data-path-input] input`).waitFor()
    bad = await odd()
    check('경로 입력칸 글꼴 상속', bad.length === 0, bad)
    await page.keyboard.press('Escape')
    await page.locator(`${item(fc)} [data-tool=new]`).click()
    await page.locator('[role=menu] [data-act=new-folder]').click()
    await page.locator('[data-dialog=name] input').waitFor()
    bad = await odd()
    check('창 안 입력칸·버튼 글꼴 상속', bad.length === 0, bad)
    await page.keyboard.press('Escape')
    skip('DgLbl(누를 수 없음)의 title·data-* 전달(고침 5 일부)', '지금 화면에 title·data-*를 누를 수 없는 DgLbl에 직접 넘기는 곳이 없어 볼 수 없음')
  })

  // ---- 고침 6: 가로 스크롤 묶음 한 벌 ----
  await step('좁은 장비 카드 도구 묶음 가로 스크롤(고침 6)', async () => {
    const hash = await newBoard('f4-shared-hscroll')
    hashes.push(hash)
    await parkRoot(hash)
    const dc = (await openCard(hash, { kind: 'device', nodeId: F, instance: T.inst, path: T.fx.work }, { x: 24, y: 24, w: 240, h: 400 })).id
    await goBoard(page, hash, '0,0,1', [dc])
    const C = page.locator(item(dc))
    await C.locator(`[data-entry-path="${T.fx.work}/hello.txt"]`).click({ modifiers: ['Control'] })
    const hs = C.locator('[data-hscroll]')
    const before = await waitFor(async () => {
      const v = await hs.evaluate((e) => ({ left: e.scrollLeft, over: e.scrollWidth - e.clientWidth }))
      return v.over > 0 ? v : false
    }, 3000)
    const b = await hs.boundingBox()
    const cam0 = await camOf(page)
    // WP: 휠이 카드 안으로 가려면 고른 카드여야 함 — 위의 hello.txt Ctrl 누름이 몸통 누름이라 이미 골라짐
    check('(WP 준비) 장비 카드가 골라져 있음(몸통의 파일 누름)', (await page.locator(`${item(dc)}[data-board-sel]`).count()) === 1)
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.wheel(0, 200)
    const moved = before && (await waitFor(async () => (await hs.evaluate((e) => e.scrollLeft)) > before.left, 3000))
    const cam1 = await camOf(page)
    check('고른 카드: 세로 휠 = 도구 묶음 가로 스크롤(탁자 그대로)', !!moved && cam1.tx === cam0.tx && cam1.ty === cam0.ty && cam1.s === cam0.s, { before, cam0, cam1 })
    // WP: 바탕 탭으로 풀면 같은 자리 휠 = 카메라 이동, 도구 묶음은 안 움직임(HScroll 자체 휠 리스너보다 보드가 먼저)
    const host = await page.locator('[data-board-host]').boundingBox()
    await sleep(400)
    await page.mouse.click(host.x + host.width - 80, host.y + host.height / 2)
    const free = await waitFor(async () => (await page.locator(`${item(dc)}[data-board-sel]`).count()) === 0, 2000)
    const left0 = await hs.evaluate((e) => e.scrollLeft), b1 = await hs.boundingBox()
    await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2)
    await page.mouse.wheel(0, -40)
    await sleep(500)
    const cam2 = await camOf(page), left1 = await hs.evaluate((e) => e.scrollLeft)
    check('(WP) 고르지 않은 카드: 도구 묶음 위 휠 = 카메라 이동(배율 그대로), 가로 스크롤 안 함', !!free && cam2.ty > cam1.ty && cam2.s === cam1.s && left1 === left0, { free, cam1, cam2, left0, left1 })
  })

  // ---- 고침 7: 영상 카드 전송 줄(장비 카드와 같은 CardTransfers) ----
  await step('영상·장비 카드 전송 줄(고침 7)', async () => {
    const hash = await newBoard('f4-shared-transfer')
    hashes.push(hash)
    await parkRoot(hash)
    const vc = (await openCard(hash, { kind: 'video', nodeId: F, instance: T.inst, path: `${T.fx.view}/broken.mp4` }, { x: 24, y: 24, w: 480, h: 360 })).id
    const dc = (await openCard(hash, { kind: 'device', nodeId: F, instance: T.inst, path: T.fx.work }, { x: 528, y: 24, w: 640, h: 480 })).id
    const held = []
    await page.route('**/api/transfers/*/data*', (route) => (route.request().method() === 'GET' ? held.push(route) : route.continue()))
    await goBoard(page, hash, '0,0,1', [vc, dc])
    const V = page.locator(item(vc)), D = page.locator(item(dc))
    const rows = (C) => C.locator('[data-card-transfers] [data-transfer-row]')
    await V.locator('[data-act=download]').click()
    check('영상 카드에서 시작한 내려받기 = 영상 카드 아래 줄', await waitFor(async () => (await rows(V).count()) === 1 && (await rows(V).first().innerText()).includes('broken.mp4'), 8000), await V.innerText())
    check('다른 카드(장비)에는 그 줄 없음', (await rows(D).count()) === 0)
    await look(page, 'shared-video-transfer')
    await rows(V).locator('[data-act=abort]').click()
    check('줄의 중단 = 줄 사라짐', await waitFor(async () => (await V.locator('[data-card-transfers]').count()) === 0, 8000))
    await D.locator(`[data-entry-path="${T.fx.work}/hello.txt"] [data-row-menu]`).click()
    await page.locator('[role=menu] [data-act=download]').click()
    check('장비 카드에서 시작한 내려받기 = 장비 카드 아래 줄', await waitFor(async () => (await rows(D).count()) === 1 && (await rows(D).first().innerText()).includes('hello.txt'), 8000), await D.locator('[data-card-transfers]').innerText().catch(() => ''))
    check('영상 카드에는 그 줄 없음', (await rows(V).count()) === 0)
    await rows(D).locator('[data-act=abort]').click()
    await waitFor(async () => (await D.locator('[data-card-transfers]').count()) === 0, 8000)
    for (const r of held) await r.abort().catch(() => {})
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  await settleCam(page)
  check('시험 폴더 내용 그대로', (await kidNames(F)).join() === 'sh-sub', await kidNames(F))
  await cleanup(hashes, nodes)
}
