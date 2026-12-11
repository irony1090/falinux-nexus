// F5 시험 묶음 guest(GT1): 공유 구역 초대 링크로 들어온 손님(로그인 안 한 사람)의 터미널 카드 — 내용 보임·실시간 · 입력/크기/종료/실행/치움 안 됨 · 회원 대조 · 끝난 터미널 · 새는 곳
// 터미널 화면 값은 개발 빌드의 window.__term(handleOf(uid).term)으로 읽는다. 시험용 worker(장비 f4-chk)의 셸(PS1 'f4$ ')
import { join } from 'node:path'
import { allow } from './f4-lib.mjs'
import { A, OUT5, T, WEB_URL, account, check, delBoard, deviceNode, getCard, goBoard, info, item, mkZone, newBoard, open, putMembers, setFocus, sleep, step, waitFor } from './f5-lib.mjs'

const lines = (page, uid) =>
  page.evaluate((u) => {
    const t = window.__term?.handleOf(u)?.term
    if (!t) return null
    const b = t.buffer.active, o = []
    for (let i = 0; i < b.length; i++) {
      const s = b.getLine(i)?.translateToString(true) ?? ''
      if (s.trim()) o.push(s.trimEnd())
    }
    return o
  }, uid)
const hasLine = (page, uid, re, ms = 8000) => waitFor(async () => (await lines(page, uid))?.some((l) => re.test(l)), ms)
const type = (page, uid, data) => page.evaluate(([u, d]) => (window.__term?.handleOf(u)?.term ? (window.__term.handleOf(u).term.input(d), true) : false), [uid, data])
const pill = async (page, cid) => {
  const el = page.locator(`${item(cid)} [data-term-pill]`)
  return (await el.count()) ? (await el.first().innerText()).replace(/\s+/g, ' ').trim() : ''
}
const apiOf = (url) => {
  const u = new URL(url)
  return u.pathname.replace('/api', '') + u.search.replace(/=[^&]+/g, '=..')
}
// 화면에서 부르는 REST(그 창의 세션 쿠키·탭 id)
const call = (page, method, path, body) =>
  page.evaluate(
    async ([method, path, body]) => {
      const r = await fetch('/api' + path, { method, headers: { 'X-Tab-Id': sessionStorage.getItem('nexus.tabId') ?? '', ...(body && { 'Content-Type': 'application/json' }) }, body: body ? JSON.stringify(body) : undefined })
      return { status: r.status, body: await r.json().catch(() => null) }
    },
    [method, path, body],
  )
const uidsOf = (b) => (Array.isArray(b) ? b : (b?.processes ?? [])).map((p) => p.uid).sort()

// 터미널 위에서 키보드로 치기 + 페이지 안에서 직접 넣기
async function tryType(page, uid, cid, tag) {
  const scr = page.locator(`${item(cid)} .xterm-screen`).first()
  await scr.click({ position: { x: 60, y: 60 } })
  await page.keyboard.type(`echo ${tag}-KEY\n`, { delay: 15 })
  const direct = await type(page, uid, `echo ${tag}-DIRECT\r`)
  await sleep(1500)
  return direct
}

export async function gGuest() {
  allow(/status of (401|403|404)/) // 로그인 확인 401 · 일부러 부른 403
  const a = await account('a'), b = await account('b'), c = await account('c')
  const hash = await newBoard('f5-guestterm'), other = await newBoard('f5-guestterm-other')
  const z = await mkZone(hash, { x: 32, y: 96, w: 1216, h: 640 }, '손님 터미널')
  await putMembers(z.id, [{ userId: b.uid, level: 20 }, { userId: c.uid, level: 10 }])
  const folderId = await deviceNode()
  const i = T.inst.lastIndexOf('#')
  const execPath = `/workers/${encodeURIComponent(T.inst.slice(0, i))}/${encodeURIComponent(T.inst.slice(i + 1))}/exec`
  let owner, inTerm, outTerm, otherTerm, endGuest

  const shell = async (h, at) => {
    const r = await call(owner, 'POST', execPath, { folderId, cmd: '{WORKER_SHELL}', cwd: join(T.env.work, 'wrk'), place: { hash: h, at } })
    if (r.status !== 200) throw new Error(`셸 실행 ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`)
    return { uid: r.body.process.uid, cid: r.body.card.id }
  }

  await step('준비: 구역 위 · 구역 밖 · 다른 탁자의 터미널', async () => {
    owner = await open({ state: a.state, who: 'guest-owner' })
    await goBoard(owner, hash, '0,0,1')
    inTerm = await shell(hash, { x: 96, y: 160 })
    outTerm = await shell(hash, { x: 96, y: 800 })
    otherTerm = await shell(other, { x: 96, y: 160 })
    await A().must('PATCH', `/cards/${inTerm.cid}`, { x: 96, y: 160, w: 720, h: 448 })
    const inCard = await getCard(inTerm.cid), outCard = await getCard(outTerm.cid)
    check('(준비) 터미널 카드 하나는 구역 위 · 하나는 구역 밖', inCard.zoneId === z.id && outCard.zoneId === null, { in: inCard.zoneId, out: outCard.zoneId, zone: z.id })
    await goBoard(owner, hash, '0,0,1', [inTerm.cid])
    await owner.waitForSelector(`${item(inTerm.cid)} .xterm`, { timeout: 20000, state: 'attached' })
    await hasLine(owner, inTerm.uid, /f4\$/, 10000)
    await type(owner, inTerm.uid, 'echo GT1-HELLO\r')
    check('(준비) 주인 화면에 터미널 내용', await hasLine(owner, inTerm.uid, /^GT1-HELLO$/), await lines(owner, inTerm.uid))
  })

  // 주인이 이어서 친 줄이 온전히 실행됨 = 앞에서 남이 친 글자가 프롬프트에 안 남았음
  const ownerClean = async (tag) => {
    await type(owner, inTerm.uid, `echo ${tag}\r`)
    return hasLine(owner, inTerm.uid, new RegExp(`^${tag}$`))
  }
  const ownerHas = async (re) => (await lines(owner, inTerm.uid))?.some((l) => re.test(l))

  for (const [who, level, acc] of [['회원 보기(10)', 10, c], ['회원 조작(20)', 20, b]]) {
    await step(`대조: ${who}`, async () => {
      const p = await open({ state: acc.state, who: `guest-member-${level}` })
      await goBoard(p, hash, '0,0,1', [inTerm.cid])
      check(`대조 ${who}: 터미널 내용이 보임`, await hasLine(p, inTerm.uid, /^GT1-HELLO$/, 12000), await lines(p, inTerm.uid))
      await sleep(500)
      if (level === 10) {
        await tryType(p, inTerm.uid, inTerm.cid, 'GT1-VIEWER')
        check(`대조 ${who}: 친 글자가 터미널에 안 들어감`, !(await ownerHas(/GT1-VIEWER/)) && (await ownerClean('GT1-AFTER-VIEWER')), (await lines(owner, inTerm.uid))?.slice(-4))
      } else {
        await tryType(p, inTerm.uid, inTerm.cid, 'GT1-MEMBER')
        check(`대조 ${who}: 키보드·직접 입력 둘 다 터미널에 들어감`, (await hasLine(owner, inTerm.uid, /^GT1-MEMBER-KEY$/)) && (await hasLine(owner, inTerm.uid, /^GT1-MEMBER-DIRECT$/)), (await lines(owner, inTerm.uid))?.slice(-6))
      }
      await p.close()
      setFocus(owner)
    })
  }

  // 손님 창: 링크 -> 이름 -> 탁자. rec = 들어온 뒤의 API 응답
  const join_ = async (level, name) => {
    const link = await A().must('POST', `/zones/${z.id}/invites`, { level, expiresIn: 3600, allowGuest: true })
    const g = await open({ who: `guest-${name}` })
    const rec = []
    g.on('response', (r) => r.url().includes('/api/') && rec.push({ status: r.status(), method: r.request().method(), path: apiOf(r.url()) }))
    await g.goto(`${WEB_URL}/invite/${link.token}`)
    await g.locator('[data-inv="guest-name"]').fill(name)
    await g.locator('[data-inv="guest-enter"]').click()
    await g.waitForURL(`**/b/${hash}*`)
    await goBoard(g, hash, '0,0,1', [inTerm.cid])
    return { g, rec }
  }
  const bad4 = (rec) => [...new Set(rec.filter((r) => r.status >= 400).map((r) => `${r.status} ${r.method} ${r.path}`))]

  for (const level of [10, 20]) {
    await step(`손님(링크 단계 ${level})`, async () => {
      const name = `손님${level}`, tag = `손님 ${level}`
      const { g, rec } = await join_(level, name)
      const shown = await hasLine(g, inTerm.uid, /^GT1-HELLO$/, 12000)
      check(`${tag}: 터미널 안에 주인이 친 내용이 보임`, shown, await lines(g, inTerm.uid))
      await type(owner, inTerm.uid, `echo GT1-LIVE-${level}\r`)
      check(`${tag}: 주인이 더 친 내용이 실시간으로 옴`, await hasLine(g, inTerm.uid, new RegExp(`^GT1-LIVE-${level}$`)), (await lines(g, inTerm.uid))?.slice(-4))
      const member = (await A().must('GET', `/boards/${hash}`)).zones.find((x) => x.id === z.id).members.find((m) => m.guest && m.nickname.startsWith(name))
      check(`${tag}: 서버의 손님 단계 = 10(보기)`, member?.level === 10, member)
      await sleep(500)
      const direct = await tryType(g, inTerm.uid, inTerm.cid, `GT1-GUEST${level}`)
      const leaked = await ownerHas(new RegExp(`GT1-GUEST${level}`))
      check(`${tag}: 터미널을 누르고 친 키 · 페이지 안 직접 입력 둘 다 터미널에 안 들어감`, !leaked && (await ownerClean(`GT1-AFTER-${level}`)), { direct, tail: (await lines(owner, inTerm.uid))?.slice(-4) })
      check(`${tag}: 손님 창의 4xx·5xx = 로그인 확인 401뿐`, bad4(rec).every((x) => x === '401 GET /users/session'), bad4(rec))
      info(`${tag}: /processes 요청 = ${[...new Set(rec.filter((r) => r.path.startsWith('/processes')).map((r) => `${r.status} ${r.method} ${r.path}`))].join(', ')}`)

      await g.reload()
      await g.waitForSelector(item(inTerm.cid), { timeout: 15000 })
      check(`${tag}: 새로 고침 뒤에도 내용이 다시 보임`, (await hasLine(g, inTerm.uid, /^GT1-HELLO$/, 12000)) && (await hasLine(g, inTerm.uid, new RegExp(`^GT1-LIVE-${level}$`))), (await lines(g, inTerm.uid))?.slice(-4))

      // 새는 곳: 구역 밖·다른 탁자
      const all = [inTerm.uid, outTerm.uid, otherTerm.uid]
      const q = '/processes/lookup?' + all.map((u) => `uids=${encodeURIComponent(u)}`).join('&')
      const list = await call(g, 'GET', '/processes'), look = await call(g, 'GET', q)
      const ownList = await call(owner, 'GET', '/processes'), ownLook = await call(owner, 'GET', q)
      check(`${tag}: (대조) 주인의 목록·조회에는 셋 다 있음`, all.every((u) => uidsOf(ownList.body).includes(u)) && uidsOf(ownLook.body).length === 3, { list: uidsOf(ownList.body).length, look: uidsOf(ownLook.body).length })
      check(`${tag}: [새는 곳] 손님의 GET /processes = 구역 위 터미널 하나`, list.status === 200 && uidsOf(list.body).join() === inTerm.uid, { status: list.status, got: uidsOf(list.body), in: inTerm.uid })
      check(`${tag}: [새는 곳] 손님의 lookup(셋을 다 물음) = 구역 위 터미널 하나`, look.status === 200 && uidsOf(look.body).join() === inTerm.uid, { status: look.status, got: uidsOf(look.body), out: outTerm.uid, other: otherTerm.uid })

      // 손님이 직접 부르는 바꾸기 API = 403, 아무것도 안 바뀜
      const before = await getCard(inTerm.cid)
      const got = {}
      for (const [label, method, path, body] of [
        ['종료', 'POST', `/processes/kill/${inTerm.uid}`, { force: false }],
        ['크기 바꾸기', 'POST', `/processes/resize/${inTerm.uid}`, { rows: 10, cols: 40 }],
        ['크기 가져오기', 'POST', `/processes/size-owner/${inTerm.uid}`, {}],
        ['실행', 'POST', execPath, { folderId, cmd: '{WORKER_SHELL}', cwd: join(T.env.work, 'wrk'), place: { hash, at: { x: 96, y: 160 } } }],
        ['카드 치움', 'DELETE', `/cards/${inTerm.cid}`],
      ])
        got[label] = (await call(g, method, path, body)).status
      check(`${tag}: 손님의 종료·크기 바꾸기·크기 가져오기·실행·카드 치움 = 모두 403`, Object.values(got).every((s) => s === 403), got)
      const after = await getCard(inTerm.cid)
      check(`${tag}: 그 뒤에도 카드·터미널 그대로(실행 중)`, after.w === before.w && after.h === before.h && (await pill(owner, inTerm.cid)) === 'RUN', { before: [before.w, before.h], after: [after.w, after.h], pill: await pill(owner, inTerm.cid) })

      // B-3 관찰(판정 없음): 손님 화면 머리 띠에 보이는 것 · 누르면 일어나는 일
      const buttons = () =>
        g.locator(`${item(inTerm.cid)} button`).evaluateAll((es) => es.filter((e) => e.getBoundingClientRect().width > 0).map((e) => `${e.getAttribute('data-act') ?? ''}|${e.getAttribute('aria-label') ?? ''}|${e.getAttribute('title') ?? ''}|${e.textContent.trim()}${e.disabled ? '|disabled' : ''}`))
      const headText = async () => (await g.locator(`${item(inTerm.cid)} [data-card-head]`).innerText()).replace(/\s+/g, ' ')
      info(`${tag} 관찰: 머리 띠 글 = "${await headText()}" · 보이는 단추 = ${JSON.stringify(await buttons())}`)
      await g.screenshot({ path: join(OUT5, `gt1-guest-${level}.png`) })
      const press = async (label, sel) => {
        const el = g.locator(sel).first()
        if (!(await el.count()) || !(await el.isVisible())) return info(`${tag} 관찰: [${label}] 없음`)
        const n = rec.length, b0 = JSON.stringify(await buttons())
        await el.click()
        await sleep(1200)
        const after = (await g.locator(item(inTerm.cid)).count()) ? await buttons() : null
        info(`${tag} 관찰: [${label}] 누름 -> 요청 ${JSON.stringify(rec.slice(n).map((r) => `${r.status} ${r.method} ${r.path}`))} · 카드 ${after ? '있음' : '없어짐'} · 단추 ${JSON.stringify(after) === b0 ? '그대로' : JSON.stringify(after)} · 알림 ${JSON.stringify(await g.locator('.MuiSnackbarContent-message').allInnerTexts())}`)
      }
      check(`${tag}: 손님 화면의 터미널 카드에 X 없음(머리 띠·이름표, Q-GT1a)`, (await g.locator(`${item(inTerm.cid)} [data-act="close"]`).count()) === 0 && (await g.locator('[data-act="tag-close"]').count()) === 0)
      await press('단축키 끄기(keys)', `${item(inTerm.cid)} [data-act="keys"]`)
      await press('키보드 방식(kb-mode)', `${item(inTerm.cid)} [data-act="kb-mode"]`)
      await press('X(닫기)', `${item(inTerm.cid)} [data-act="close"]`)
      await g.screenshot({ path: join(OUT5, `gt1-guest-${level}-x.png`) })
      for (const act of ['ask-close', 'ask-ok']) {
        if (!(await g.locator(`${item(inTerm.cid)} [data-act="${act}"]`).count())) await press('X(닫기) 다시', `${item(inTerm.cid)} [data-act="close"]`)
        await press(act, `${item(inTerm.cid)} [data-act="${act}"]`)
      }
      await sleep(500)
      const server = await getCard(inTerm.cid)
      check(`${tag}: 손님이 X·그 안의 단추를 눌러도 서버의 카드·터미널은 그대로(실행 중)`, server.w === before.w && server.zoneId === z.id && !server.hidden && (await pill(owner, inTerm.cid)) === 'RUN', { server: { w: server.w, zoneId: server.zoneId, hidden: server.hidden }, pill: await pill(owner, inTerm.cid) })
      await g.reload()
      check(`${tag}: 그 뒤 새로 고침 = 카드와 내용이 다시 보임`, (await g.waitForSelector(item(inTerm.cid), { timeout: 15000 }).then(() => true, () => false)) && (await hasLine(g, inTerm.uid, /^GT1-HELLO$/, 12000)))
      await g.close()
      setFocus(owner)
    }, 240_000)
  }

  await step('끝난 터미널(셸에 exit) = 손님에게도 끝난 상태', async () => {
    endGuest = await join_(10, '손님끝')
    const { g, rec } = endGuest
    await hasLine(g, inTerm.uid, /^GT1-HELLO$/, 12000)
    check('끝남: (준비) 손님 화면 상태 = RUN', await waitFor(async () => (await pill(g, inTerm.cid)) === 'RUN', 8000), await pill(g, inTerm.cid))
    await type(owner, inTerm.uid, 'exit\r')
    const done = await waitFor(async () => {
      const t = await pill(owner, inTerm.cid)
      return t && t !== 'RUN' ? t : false
    }, 10000)
    check('끝남: 주인 화면 상태 칩이 끝난 상태로', !!done, await pill(owner, inTerm.cid))
    check('끝남: 보고 있던 손님 화면도 같은 상태(실시간)', await waitFor(async () => (await pill(g, inTerm.cid)) === done, 8000), { owner: done, guest: await pill(g, inTerm.cid) })
    await g.reload()
    await g.waitForSelector(item(inTerm.cid), { timeout: 15000 })
    check('끝남: 손님이 새로 고쳐도 끝난 상태', await waitFor(async () => (await pill(g, inTerm.cid)) === done, 10000), { owner: done, guest: await pill(g, inTerm.cid) })
    await sleep(2000)
    info(`끝남: 새로 고친 손님 화면의 터미널 줄 = ${JSON.stringify((await lines(g, inTerm.uid))?.slice(-3) ?? null)}`)
    check('끝남: 손님 창의 4xx·5xx = 로그인 확인 401뿐', bad4(rec).every((x) => x === '401 GET /users/session'), bad4(rec))
    await g.close()
    setFocus(owner)
  })

  await delBoard(hash)
  await delBoard(other)
}
