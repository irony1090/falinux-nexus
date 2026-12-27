// F4 시험 묶음 viewer: 이미지·영상 카드(F4-4(이미지·영상 카드)) — 칸 f4-viewer의 setup·main·offline 스크립트를 격리 환경으로 옮김
// 영상 파일은 f4-env의 makeFixtures가 ffmpeg로 만든다. 없으면 영상 항목만 건너뜀
import { join } from 'node:path'
import { MAIN } from './f4-env.mjs'
import {
  T, WEB_URL, allow, api, camOf, cardsOf, check, cleanup, countKind, goBoard, info, item, look, mk, newBoard, newPage, openCard, parkRoot, patchCard, posOf,
  settleCam, skip, sleep, step, touchOf, waitFor,
} from './f4-lib.mjs'

const CAM = '20,20,0.7'
const VIEWS = 'nexus.user.viewer.views' // 이미지 확대 상태(이 브라우저)

export async function gViewer() {
  // 일부러 낸 실패: 없는 파일(404)·끊김 흉내(409)·풀 수 없는 파일
  allow(/status of (400|404|409|415|416|502)/)
  allow(/net::ERR_ABORTED|net::ERR_FAILED/)
  const V = T.fx.view
  const f = (name) => join(V, name)
  const has = { mp4: !!T.fx.videos.mp4, webm: !!T.fx.videos.webm, hevc: !!T.fx.videos.hevc }
  const hashes = [], nodes = []
  const nodeId = await mk('FOLDER', 'vw-시험', { dev: MAIN })
  nodes.push(nodeId)
  const hash = await newBoard('f4-viewer')
  hashes.push(hash)
  await parkRoot(hash, -1600, 0)

  const LAYOUT = [
    ['big', 'image', 'big.png', 0, 0, 480, 368],
    ['small', 'image', 'small.png', 512, 0, 480, 368],
    ['nosize', 'image', 'nosize.svg', 1024, 0, 480, 368],
    ['note', 'image', 'note.txt', 1536, 0, 480, 368],
    ['video', 'video', 'x.mp4', 0, 400, 640, 400, has.mp4],
    ['hevc', 'video', 'hevc.mp4', 672, 400, 640, 400, has.hevc],
    ['webm', 'video', 'x.webm', 1344, 400, 640, 400, has.webm],
    ['noimg', 'image', 'missing.png', 0, 832, 480, 368],
    ['novid', 'video', 'missing.mp4', 512, 832, 480, 368],
    ['bad', 'image', 'bad.png', 1024, 832, 480, 368],
    ['tiny', 'image', 'missing2.png', 1536, 832, 160, 128],
  ]
  const cards = {}
  for (const [key, kind, file, x, y, w, h, on = true] of LAYOUT) {
    if (!on) continue
    cards[key] = (await openCard(hash, { kind, nodeId, instance: T.inst, path: f(file) }, { x, y, w, h })).id
  }

  const page = await newPage({ who: 'viewer' })
  const fileReqs = []
  page.on('request', (r) => {
    const u = r.url()
    if (/\/file\?/.test(u)) fileReqs.push(decodeURIComponent(u.split('path=')[1] ?? '').split('/').pop().split('&')[0])
  })
  const reqs = (name) => fileReqs.filter((x) => x === name).length
  const el = (k, pg = page) => pg.locator(item(cards[k]))
  const box = (k, pg = page) => el(k, pg).locator('[data-image-box]')
  const img = (k) => box(k).locator('img')
  const vid = (k, pg = page) => el(k, pg).locator('video[data-video]')
  const pct = async (k, pg = page) => (await el(k, pg).locator('[data-zoom]').innerText()).match(/\d+%/)?.[0]
  const status = (loc) => loc.getAttribute('data-status')
  const waitStatus = (loc, s, ms = 15000) => waitFor(async () => (await loc.getAttribute('data-status', { timeout: 500 })) === s, ms)
  const rect = (loc) =>
    loc.evaluate((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    })
  const scale = async (pg = page) => (await camOf(pg)).s
  const views = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}'), VIEWS)
  const noteOf = async (k, pg = page) => (await el(k, pg).locator('[data-view-notice]').innerText().catch(() => '')).replace(/\n+/g, ' | ')
  const vstate = (k, pg = page) => vid(k, pg).evaluate((e) => ({ t: e.currentTime, paused: e.paused, dur: e.duration, ended: e.ended }))
  const open = async () => {
    await goBoard(page, hash, CAM, [cards.big])
    await waitStatus(box('big'), 'ok')
  }
  let fitBig, storedFit

  await step('이미지 상태', async () => {
    await open()
    await look(page, 'viewer-all')
    check('이미지 카드 big = ok', await waitStatus(box('big'), 'ok'), await status(box('big')))
    check('이미지 카드 small = ok', await waitStatus(box('small'), 'ok'))
    check('크기 없는 svg = ok', await waitStatus(box('nosize'), 'ok'))
    const body = await box('big').evaluate((e) => ({ w: e.clientWidth, h: e.clientHeight }))
    fitBig = Math.round(Math.min(1, body.w / 1600, body.h / 1200) * 100) + '%'
    check('큰 이미지 = 카드에 맞춤', await waitFor(async () => (await pct('big')) === fitBig, 3000), `${await pct('big')} / ${fitBig}`)
    check('작은 이미지는 키우지 않음 = 100%', (await pct('small')) === '100%', await pct('small'))
    const nr = await rect(img('nosize')), nb = await rect(box('nosize'))
    check('크기 없는 svg가 보이고 상자 안', nr.w > 50 && nr.h > 20 && nr.w <= nb.w + 1 && nr.h <= nb.h + 1, { img: nr, box: nb })
    check('이미지 아닌 파일 = 안내', (await el('note').innerText()).includes('이 형식은 아직 볼 수 없습니다'))
    check('없는 이미지 = error', await waitStatus(box('noimg'), 'error'), await status(box('noimg')))
    check('없는 이미지 = 서버 메시지', await waitFor(async () => (await noteOf('noimg')).includes('다시') && !(await noteOf('noimg')).includes('불러오지 못했습니다'), 5000), await noteOf('noimg'))
    check('깨진 png = 표시할 수 없음', await waitFor(async () => (await noteOf('bad')).includes('표시할 수 없는 이미지입니다'), 5000), await noteOf('bad'))
    const before = reqs('missing.png')
    await el('noimg').locator('[data-act=retry]').click()
    check('"다시" = 다시 요청', await waitFor(async () => reqs('missing.png') > before && (await status(box('noimg'))) === 'error', 5000))
  })

  await step('이미지 확대·이동', async () => {
    let bb = await rect(box('big'))
    await page.mouse.click(bb.x + bb.w / 2, bb.y + bb.h / 2)
    await sleep(600)
    await settleCam(page)
    bb = await rect(box('big')) // TF: 새로 고른 카드가 가장자리 24px 안이면 탭 뒤 카메라가 맞춰짐(여기선 4px) -> 다시 잼
    check('누르기만 = 맞춤 유지(저장 안 함)', !(`c${cards.big}` in (await views())), await views())

    await patchCard(cards.big, { w: 400, h: 304 })
    const fits = async () => {
      const b = await box('big').evaluate((e) => ({ w: e.clientWidth, h: e.clientHeight }))
      return b.w < 410 && (await pct('big')) === Math.round(Math.min(1, b.w / 1600, b.h / 1200) * 100) + '%'
    }
    check('맞춤 상태는 카드 크기를 따라감', await waitFor(fits, 5000), await pct('big'))
    await patchCard(cards.big, { w: 480, h: 368 })
    await waitFor(async () => (await pct('big')) === fitBig, 5000)

    const s0 = await scale()
    // WP: 휠이 이미지로 가려면 고른 카드여야 함 — 위의 '누르기만'이 몸통 가운데 누름이라 이미 골라짐
    check('(WP 준비) 큰 이미지 카드가 골라져 있음(몸통 가운데 누름)', (await el('big').and(page.locator('[data-board-sel]')).count()) === 1)
    const card0 = await rect(el('big'))
    const r0 = await rect(img('big'))
    const m = { x: bb.x + bb.w * 0.3, y: bb.y + bb.h * 0.35 }
    const frac = (r) => ({ fx: (m.x - r.x) / r.w, fy: (m.y - r.y) / r.h })
    await page.mouse.move(m.x, m.y)
    const p0 = parseInt(await pct('big'))
    await page.mouse.wheel(0, -600)
    await waitFor(async () => parseInt(await pct('big')) > p0 * 2, 3000)
    const r1 = await rect(img('big'))
    const p1 = parseInt(await pct('big'))
    const a = frac(r0), b = frac(r1)
    check('휠 = 확대', p1 > p0 * 2, `${p0}% -> ${p1}%`)
    check('휠 확대는 커서 밑 지점을 지킴', Math.abs(a.fx - b.fx) < 0.005 && Math.abs(a.fy - b.fy) < 0.005, { a, b })
    const card1 = await rect(el('big'))
    check('휠은 탁자를 확대·이동하지 않음', (await scale()) === s0 && card1.x === card0.x && card1.y === card0.y, { s: [s0, await scale()], card0, card1 })
    await page.mouse.wheel(0, 100000)
    check('축소 바닥 5%', await waitFor(async () => (await pct('big')) === '5%', 3000), await pct('big'))
    await page.mouse.wheel(0, -100000)
    check('확대 천장 2000%', await waitFor(async () => (await pct('big')) === '2000%', 3000), await pct('big'))
    await page.mouse.dblclick(m.x, m.y)
    check('두 번 누름 = 맞춤', await waitFor(async () => (await pct('big')) === fitBig, 3000), await pct('big'))
    check('맞춤 = 저장 항목 지움', await waitFor(async () => !(`c${cards.big}` in (await views())), 3000), await views())
    await el('big').locator('[data-act=actual]').click()
    check('1:1 = 100%', await waitFor(async () => (await pct('big')) === '100%', 3000))
    const ra = await rect(img('big'))
    check('1:1은 가운데·실제 크기(x 탁자 배율)', Math.abs(ra.w - 1600 * s0) < 2 && Math.abs(ra.x + ra.w / 2 - (bb.x + bb.w / 2)) < 2, ra)

    const itemBefore = await rect(el('big'))
    await page.mouse.move(m.x, m.y)
    await page.mouse.down()
    await page.mouse.move(m.x + 63, m.y + 42, { steps: 8 })
    await page.mouse.up()
    await sleep(500)
    const rd = await rect(img('big'))
    check('끌면 그만큼 이미지가 이동', Math.abs(rd.x - ra.x - 63) < 1.5 && Math.abs(rd.y - ra.y - 42) < 1.5, { dx: rd.x - ra.x, dy: rd.y - ra.y })
    const itemAfter = await rect(el('big'))
    check('이미지 끌기는 카드·카메라를 안 움직임', Math.abs(itemAfter.x - itemBefore.x) < 0.5 && Math.abs(itemAfter.y - itemBefore.y) < 0.5)

    await page.mouse.move(m.x, m.y)
    const sb = await scale(), pb = await pct('big')
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -60)
    await page.keyboard.up('Control')
    check('Ctrl+휠 = 탁자 확대', await waitFor(async () => (await scale()) > sb, 3000), `${sb} -> ${await scale()}`)
    await settleCam(page)
    check('Ctrl+휠은 이미지 %를 안 바꿈', (await pct('big')) === pb, `${pb} -> ${await pct('big')}`)

    storedFit = (await views())[`c${cards.big}`]
    await open()
    await sleep(500)
    check('새로 고침 뒤 확대 상태 유지', (await pct('big')) === '100%' && JSON.stringify((await views())[`c${cards.big}`]) === JSON.stringify(storedFit), { storedFit, pct: await pct('big') })
    // 새로 고침은 카메라를 주소의 cam으로 되돌림(TF의 탭 뒤 이동이 사라짐) -> 카드 안에서의 자리로 비교
    const rr = await rect(img('big')), cardRr = await rect(el('big'))
    const inCard = (i, c) => ({ x: i.x - c.x, y: i.y - c.y })
    const pr = inCard(rr, cardRr), pd = inCard(rd, itemAfter)
    check('새로 고침 뒤 위치 유지', Math.abs(pr.x - pd.x) < 1.5 && Math.abs(pr.y - pd.y) < 1.5, { pr, pd })
    await el('big').locator('[data-act=fit]').click()
    check('맞춤 버튼', await waitFor(async () => (await pct('big')) === fitBig, 3000))
    await waitFor(async () => !(`c${cards.big}` in (await views())), 3000) // 저장 지움은 조금 늦게(다음 항목의 기준값)
  })

  await step('이미지 카드 끌기 = 확대 상태 그대로', async () => {
    const before = JSON.stringify(await views())
    const h = await rect(el('small').locator('[data-card-head]'))
    await page.mouse.move(h.x + h.w / 2, h.y + h.h / 2)
    await page.mouse.down()
    await page.mouse.move(h.x + h.w / 2 + 70, h.y + h.h / 2 + 20, { steps: 8 })
    await sleep(500)
    await page.mouse.move(h.x + h.w / 2, h.y + h.h / 2, { steps: 4 })
    await page.mouse.up()
    await sleep(800)
    check('이미지 카드를 끌어도 저장한 확대 상태 그대로', JSON.stringify(await views()) === before, { before, after: await views() })
  })

  await step('영상 재생·위치 저장', async () => {
    if (!has.mp4) return skip('영상 재생·위치 저장', 'ffmpeg로 mp4를 못 만듦')
    await open()
    check('영상 mp4 = ok', await waitStatus(vid('video'), 'ok'), await status(vid('video')))
    const vr = await rect(vid('video'))
    await page.mouse.click(vr.x + vr.w / 2, vr.y + vr.h / 2)
    check('몸통 누름이 브라우저 영상 조작에 닿음(재생)', await waitFor(async () => {
      const s = await vstate('video')
      return !s.paused && s.t > 0.3
    }, 5000), await vstate('video'))
    const vs = await scale(), vb0 = await rect(vid('video'))
    check('(WP 준비) 영상 카드가 골라져 있음(몸통 누름)', (await el('video').and(page.locator('[data-board-sel]')).count()) === 1)
    await page.mouse.wheel(0, -400)
    await sleep(500)
    const vb1 = await rect(vid('video'))
    check('고른 영상 위 휠은 탁자에 아무 일 없음(배율·자리 그대로)', (await scale()) === vs && vb1.x === vb0.x && vb1.y === vb0.y, { vb0, vb1 })
    await vid('video').evaluate((e) => e.pause())
    check('정지 = 위치 저장', await waitFor(async () => Math.abs((await posOf(f('x.mp4'))) - (await vstate('video')).t) < 0.6, 3000), await posOf(f('x.mp4')))
    await vid('video').evaluate((e) => (e.currentTime = 12))
    check('탐색 = 위치 저장', await waitFor(async () => Math.abs((await posOf(f('x.mp4'))) - 12) < 0.2, 3000), await posOf(f('x.mp4')))
    await open()
    await waitStatus(vid('video'), 'ok')
    check('새로 고침 뒤 이어보기', await waitFor(async () => Math.abs((await vstate('video')).t - 12) < 0.3, 5000), await vstate('video'))

    await vid('video').evaluate((e) => {
      e.muted = true
      e.currentTime = 2
    })
    await sleep(500)
    await vid('video').evaluate((e) => e.play())
    check('재생 중 10초마다 저장', await waitFor(async () => (await posOf(f('x.mp4'))) > 8, 16000, 500), `saved ${await posOf(f('x.mp4'))}, at ${(await vstate('video')).t}`)
    await vid('video').evaluate((e) => e.pause())

    await vid('video').evaluate((e) => (e.currentTime = 15))
    await waitFor(async () => Math.abs((await posOf(f('x.mp4'))) - 15) < 0.3, 3000)
    const reqBefore = reqs('x.mp4')
    const videosBefore = await page.locator('video').count()
    const head = await rect(el('video').locator('[data-card-head]'))
    const itemV = await rect(el('video'))
    await page.mouse.move(head.x + head.w / 2, head.y + head.h / 2)
    await page.mouse.down()
    await page.mouse.move(head.x + head.w / 2 + 90, head.y + head.h / 2 + 30, { steps: 10 })
    await sleep(900)
    const videos = await page.locator('video').count()
    const copyCanvas = await page.locator('canvas[width="320"]').count()
    await page.mouse.move(head.x + head.w / 2, head.y + head.h / 2, { steps: 6 })
    await page.mouse.up()
    await sleep(1200)
    check('카드 끄는 사본은 <video>를 더 안 만듦', videos === videosBefore, `${videosBefore} -> ${videos}`)
    check('카드 끄는 사본 = 지금 장면 canvas', copyCanvas >= 1, copyCanvas)
    check('카드 끄는 동안 파일을 다시 안 읽음', reqs('x.mp4') === reqBefore, `${reqBefore} -> ${reqs('x.mp4')}`)
    check('카드를 끌어도 보던 자리 그대로', Math.abs((await posOf(f('x.mp4'))) - 15) < 0.3 && Math.abs((await vstate('video')).t - 15) < 0.3, `saved ${await posOf(f('x.mp4'))}`)
    const itemV2 = await rect(el('video'))
    check('카드 제자리', Math.abs(itemV2.x - itemV.x) < 12 && Math.abs(itemV2.y - itemV.y) < 12, { itemV, itemV2 })

    await vid('video').evaluate((e) => (e.currentTime = e.duration - 0.6))
    await sleep(500)
    await vid('video').evaluate((e) => e.play())
    check('끝까지 보면 0 저장', await waitFor(async () => (await vstate('video')).ended && (await posOf(f('x.mp4'))) === 0, 6000), `${await posOf(f('x.mp4'))}`)
  })

  await step('창 닫기 직전 저장(webm)', async () => {
    if (!has.webm) return skip('새로 고침 때 위치 저장(webm)', 'ffmpeg로 webm을 못 만듦')
    await open()
    check('영상 webm = ok', await waitStatus(vid('webm'), 'ok'), await status(vid('webm')))
    await vid('webm').evaluate((e) => {
      e.muted = true
      return e.play()
    })
    await sleep(3000)
    const live = (await vstate('webm')).t
    await open()
    await waitStatus(vid('webm'), 'ok')
    check('재생 중 새로 고침해도 위치 유지(pagehide 저장)', await waitFor(async () => Math.abs((await vstate('webm')).t - live) < 1, 5000), `${live} -> ${(await vstate('webm')).t}`)
  })

  await step('재생 불가·없는 영상·닫기', async () => {
    await open()
    if (has.hevc) {
      check('못 푸는 코덱(hevc) = 재생 불가', await waitStatus(vid('hevc'), 'unplayable'), await status(vid('hevc')))
      info('hevc 안내: ' + (await noteOf('hevc')))
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), el('hevc').locator('[data-act=download]').click()])
      check('재생 불가 안내의 내려받기', d.suggestedFilename() === 'hevc.mp4', d.suggestedFilename())
    } else skip('못 푸는 코덱 = 재생 불가·내려받기', 'ffmpeg로 hevc를 못 만듦')
    check('없는 영상 = error', await waitStatus(vid('novid'), 'error'), await status(vid('novid')))
    check('없는 영상 = 서버 메시지', await waitFor(async () => !(await noteOf('novid')).includes('불러오지 못했습니다') && (await noteOf('novid')).includes('다시'), 5000), await noteOf('novid'))
    await look(page, 'viewer-states')
    await el('tiny').locator('[data-act=close]').click()
    check('닫기 버튼 = 카드 사라짐', await waitFor(async () => (await el('tiny').count()) === 0, 5000))
  })

  // 끊김·재접속: 실제 worker는 안 끄고 명부 응답의 online을 바꾼 뒤 DEVICE:CHANGE를 넣는다
  await step('장비가 끊겼을 때', async () => {
    if (!has.mp4 || !has.webm) return skip('장비가 끊겼을 때', '영상 파일 없음')
    const op = await newPage({ who: 'viewer-offline' })
    let offline = false, ws
    const opReqs = []
    await op.routeWebSocket(/\/api\/subscribe/, (route) => {
      ws = route
      route.connectToServer()
    })
    await op.route('**/api/workers/instances*', async (route) => {
      const res = await route.fetch()
      const json = await res.json()
      if (offline) json.forEach((i) => (i.online = false))
      await route.fulfill({ response: res, json })
    })
    // 끊김일 때: 영상과 nosize.svg(= 서버에 사본이 없는 이미지 흉내)는 서버처럼 409
    await op.route(/\/file\?/, async (route) => {
      const u = decodeURIComponent(route.request().url())
      opReqs.push(u.split('path=')[1].split('&')[0].split('/').pop())
      if (offline && /\.(mp4|webm)|nosize\.svg/.test(u)) return route.fulfill({ status: 409, json: { message: '접속 중인 인스턴스가 아닙니다' } })
      await route.continue()
    })
    const signal = () => ws.send(JSON.stringify({ k: 2, id: 0, t: 'DEVICE:CHANGE' }))
    const openOff = async () => {
      await goBoard(op, hash, CAM, [cards.big])
      await waitStatus(box('big', op), 'ok')
    }

    await openOff()
    await waitStatus(vid('video', op), 'ok')
    await sleep(1500)
    check('접속 중: "사본" 표시 없음', (await el('big', op).locator('[data-stale]').count()) === 0)
    await vid('video', op).evaluate((e) => {
      e.muted = true
      e.currentTime = 9
    })
    await sleep(700)
    await vid('video', op).evaluate((e) => e.play())
    await sleep(2000)

    const atCut = (await vstate('video', op)).t
    offline = true
    signal()
    check('보는 중 끊김: 영상 = offline', await waitStatus(vid('video', op), 'offline', 5000), await status(vid('video', op)))
    await sleep(800)
    const cut = await vstate('video', op)
    check('보는 중 끊김: 영상 정지', cut.paused, cut)
    check('보는 중 끊김: 위치 저장', await waitFor(async () => Math.abs((await posOf(f('x.mp4'))) - cut.t) < 1.2, 3000), `${await posOf(f('x.mp4'))} vs ${cut.t} (before ${atCut})`)
    check('보는 중 끊김: 영상 안내', (await noteOf('video', op)).includes('다시 접속하면 보던 자리부터'), await noteOf('video', op))
    check('보는 중 끊김: 이미지는 사본 표시', (await el('big', op).locator('[data-stale]').count()) === 1 && (await status(box('big', op))) === 'ok')
    await look(op, 'viewer-offline')

    const bigReq = opReqs.filter((x) => x === 'big.png').length
    const pctBefore = await el('big', op).locator('[data-zoom]').innerText()
    offline = false
    signal()
    check('다시 접속: 영상 = ok', await waitStatus(vid('video', op), 'ok', 8000), await status(vid('video', op)))
    check('다시 접속: 보던 자리부터 이어서 재생', await waitFor(async () => {
      const s = await vstate('video', op)
      return !s.paused && s.t >= cut.t - 0.1 && s.t < cut.t + 6
    }, 5000), { cut: cut.t, now: await vstate('video', op) })
    check('다시 접속: 이미지 다시 요청', await waitFor(() => opReqs.filter((x) => x === 'big.png').length > bigReq, 5000))
    await waitStatus(box('big', op), 'ok')
    check('다시 접속: 사본 표시 없어지고 확대 그대로', await waitFor(async () => (await el('big', op).locator('[data-stale]').count()) === 0 && (await el('big', op).locator('[data-zoom]').innerText()) === pctBefore, 5000))
    await vid('video', op).evaluate((e) => e.pause())
    await vid('video', op).evaluate((e) => (e.currentTime = 7))
    await waitFor(async () => Math.abs((await posOf(f('x.mp4'))) - 7) < 0.3, 3000)

    offline = true
    await openOff()
    check('끊긴 채 열기: 사본 있는 이미지 = ok + 사본 표시', await waitFor(async () => (await status(box('big', op))) === 'ok' && (await el('big', op).locator('[data-stale]').count()) === 1, 5000))
    check('끊긴 채 열기: 사본 없는 이미지 = offline', await waitFor(async () => (await status(box('nosize', op))) === 'offline' && (await noteOf('nosize', op)).includes('다시 접속하면 불러옵니다'), 8000), `${await status(box('nosize', op))} ${await noteOf('nosize', op)}`)
    check('끊긴 채 열기: 영상 = offline', await waitStatus(vid('video', op), 'offline', 8000), `${await status(vid('video', op))} ${await noteOf('video', op)}`)
    offline = false
    signal()
    check('다시 접속: 사본 없던 이미지도 불러옴', await waitStatus(box('nosize', op), 'ok', 8000), await status(box('nosize', op)))
    check('다시 접속: 영상 불러옴', await waitStatus(vid('video', op), 'ok', 8000), await status(vid('video', op)))
    check('다시 접속: 저장한 자리', await waitFor(async () => Math.abs((await vstate('video', op)).t - 7) < 0.3, 5000), await vstate('video', op))

    const vr = await vid('video', op).boundingBox()
    const s0 = await scale(op)
    await op.mouse.move(vr.x + vr.width / 2, vr.y + vr.height / 3)
    await op.keyboard.down('Control')
    await op.mouse.wheel(0, -30)
    await op.keyboard.up('Control')
    check('영상 위 Ctrl+휠 = 탁자 확대', await waitFor(async () => (await scale(op)) > s0, 3000), `${s0} -> ${await scale(op)}`)

    // 탁자 바꾸기: 사라질 때 저장
    await openOff()
    await waitStatus(vid('webm', op), 'ok')
    await sleep(800)
    await vid('webm', op).evaluate((e) => {
      e.muted = true
      e.currentTime = 5
    })
    await sleep(700)
    await vid('webm', op).evaluate((e) => e.play())
    await sleep(2000)
    const leaving = (await vstate('webm', op)).t
    const other = (await api('GET', '/boards')).body.find((b) => b.isDefault).hash
    await op.evaluate((h) => {
      history.pushState({}, '', `/b/${h}`)
      dispatchEvent(new PopStateEvent('popstate'))
    }, other)
    check('탁자를 바꾸면 카드가 내려가며 위치 저장', await waitFor(async () => (await el('webm', op).count()) === 0 && Math.abs((await posOf(f('x.webm'))) - leaving) < 1, 5000), `${await posOf(f('x.webm'))} vs ${leaving}`)
    await op.close()
    await page.bringToFront()
  })

  await step('터치: 핀치·끌기·두 번 탭', async () => {
    const tp = await newPage({ touch: true, who: 'viewer-touch' })
    await goBoard(tp, hash, CAM, [cards.big])
    await waitStatus(box('big', tp), 'ok')
    await sleep(500)
    const touch = await touchOf(tp)
    const tbox = box('big', tp)
    const tpct = async () => parseInt(await pct('big', tp))
    const trect = () => rect(tbox.locator('img'))
    const tcam = () => tp.locator('[data-board-world]').evaluate((e) => e.style.transform)
    await el('big', tp).locator('[data-act=fit]').tap()
    await sleep(500)
    const b = await tbox.boundingBox()
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2
    const cam0 = await tcam()
    const p0 = await tpct(), r0 = await trect()
    await touch.start({ x: cx - 30, y: cy })
    await touch.start({ x: cx - 30, y: cy }, { x: cx + 30, y: cy })
    for (let i = 1; i <= 6; i++) await touch.move({ x: cx - 30 - i * 10, y: cy }, { x: cx + 30 + i * 10, y: cy })
    await touch.end()
    await sleep(500)
    const p1 = await tpct(), r1 = await trect()
    check('터치 핀치 = 손가락 거리 비율로 확대(약 3배)', p1 / p0 > 2.5 && p1 / p0 < 3.5, `${p0}% -> ${p1}%`)
    check('핀치는 가운데 지점을 지킴', Math.abs((cx - r0.x) / r0.w - (cx - r1.x) / r1.w) < 0.05, [(cx - r0.x) / r0.w, (cx - r1.x) / r1.w])
    check('핀치는 탁자를 안 움직임', (await tcam()) === cam0)
    await touch.start({ x: cx, y: cy })
    for (let i = 1; i <= 5; i++) await touch.move({ x: cx + i * 10, y: cy + i * 6 })
    await touch.end()
    await sleep(500)
    const r2 = await trect()
    check('터치 끌기 = 이미지 이동', Math.abs(r2.x - r1.x - 50) < 3 && Math.abs(r2.y - r1.y - 30) < 3, { dx: r2.x - r1.x, dy: r2.y - r1.y })
    check('터치 끌기는 탁자를 안 움직임', (await tcam()) === cam0)
    for (let i = 0; i < 2; i++) {
      await touch.start({ x: cx, y: cy })
      await touch.end()
      await sleep(90)
    }
    check('두 번 탭 = 맞춤', await waitFor(async () => (await tpct()) === p0, 3000), `${await tpct()} / ${p0}`)
    await tp.close()
    await page.bringToFront()
  })

  // F4-Q3(같은 파일 카드): 같은 탁자에 있으면 그 카드로, 다른 탁자는 따로
  await step('F4-Q3(같은 파일 카드)', async () => {
    const h1 = await newBoard('f4-viewer-q3'), h2 = await newBoard('f4-viewer-q3b')
    hashes.push(h1, h2)
    const dirCard = async (h) => {
      await parkRoot(h, -1600, 0)
      return (await openCard(h, { kind: 'device', nodeId, instance: T.inst, path: V }, { x: 16, y: 16, w: 640, h: 512 })).id
    }
    const d1 = await dirCard(h1), d2 = await dirCard(h2)
    const entry = (d, name) => page.locator(`${item(d)} [data-entry-path="${f(name)}"]`)
    const kinds = [['image', 'small.png', true], ['video', 'x.mp4', has.mp4]]
    for (const [kind, file, on] of kinds) {
      const label = kind === 'image' ? '이미지' : '영상'
      if (!on) {
        skip(`F4-Q3 ${label}`, '영상 파일 없음')
        continue
      }
      await goBoard(page, h1, '0,0,1', [d1])
      await entry(d1, file).dblclick()
      const first = await waitFor(async () => (await cardsOf(h1)).find((c) => c.kind === kind), 8000)
      check(`${label} 두 번 누름 = 새 카드`, !!first)
      await patchCard(first.id, { x: 4000, y: 3000 }) // 화면 밖으로
      await goBoard(page, h1, '0,0,1', [d1, first.id])
      const cam0 = await camOf(page)
      await entry(d1, file).dblclick()
      const seen = await waitFor(async () => {
        const r = await page.locator(item(first.id)).boundingBox()
        const k = await camOf(page)
        return Math.abs(k.tx - cam0.tx) > 100 && r && r.x < 1500 && r.y < 900 && r.x + r.width > 0 && r.y + r.height > 0
      }, 6000)
      await sleep(800)
      check(`같은 ${label} 다시 = 새로 안 열고 그 카드로 카메라 이동`, (await countKind(h1, kind)) === 1 && seen, { count: await countKind(h1, kind), cam0, cam: await camOf(page) })
      await goBoard(page, h2, '0,0,1', [d2])
      await entry(d2, file).dblclick()
      check(`다른 탁자는 같은 ${label}도 따로 새 카드`, await waitFor(async () => (await countKind(h2, kind)) === 1 && (await cardsOf(h2)).find((c) => c.kind === kind).id !== first.id, 8000))
      await api('DELETE', `/cards/${(await cardsOf(h2)).find((c) => c.kind === kind)?.id}`)
      await api('DELETE', `/cards/${first.id}`)
    }
  })

  info('vite 주소 ' + WEB_URL)
  await cleanup(hashes, nodes)
}
