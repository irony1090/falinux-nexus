// F5 시험 묶음 invite: 초대 페이지(F5-6(초대 페이지)) /invite/:token — 로그인 안 함·회원·주인·손님 · 끊긴 링크 · 가득 찬 구역 · 돌아올 주소. PC + 폰
import { allow } from './f4-lib.mjs'
import { PW } from './f4-env.mjs'
import {
  GONE_404,
  A, WEB_URL, account, anonApi, bodyText, check, count, delBoard, look, mkCard, mkZone, newBoard, open, sleep, step, text, until, waitFor, zoneOf,
} from './f5-lib.mjs'

const pathOf = (page) => {
  const u = new URL(page.url())
  return u.pathname + u.search
}
const state = (page, want) => page.waitForSelector(`[data-page="invite"][data-invite-state="${want}"]`, { timeout: 8000 }).then(() => true, () => false)
const inv = (page, k) => page.locator(`[data-inv="${k}"]`)
const noScrollX = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const urlIs = (page, want, ms = 6000) => waitFor(() => pathOf(page) === want, ms)
const onBoard = (page, hash) => waitFor(() => new URL(page.url()).pathname === `/b/${hash}`, 8000)
const sessionStatus = async (page) => (await page.context().request.get(`${WEB_URL}/api/users/session`)).status()
const login = async (page, name) => {
  await page.locator('input[name=identification]').fill(name)
  await page.locator('input[name=password]').fill(PW)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
}

export async function gInvite() {
  allow(GONE_404)
  allow(/status of (401|404|409)/)
  const hashes = []
  const a = await account('a'), d = await account('d')
  const hash = await newBoard('f5-invite')
  hashes.push(hash)
  const zone = await mkZone(hash, { x: 32, y: 112, w: 640, h: 480 }, '생산 라인')
  const card = await mkCard(hash, 64, 144)
  const mkLink = (zid, body) => A().must('POST', `/zones/${zid}/invites`, body)
  const members = await mkLink(zone.id, { level: 20, expiresIn: 3600, allowGuest: false })
  const guests = await mkLink(zone.id, { level: 30, expiresIn: 86400, allowGuest: true })
  const dead = await mkLink(zone.id, { level: 10, expiresIn: 3600, allowGuest: true })
  await A().must('DELETE', `/invites/${dead.id}`)
  const url = (t) => `${WEB_URL}/invite/${t}`
  const back = (t) => `redirect=${encodeURIComponent('/invite/' + t)}`
  const memberRow = async () => (await zoneOf(hash, zone.id)).members.find((m) => m.userId === d.uid)

  for (const dev of ['pc', 'phone']) {
    const phone = dev === 'phone'
    const tag = phone ? '폰' : 'PC'
    // 시험마다 새 회원 상태: d를 구역에서 뺌
    await A().must('PUT', `/zones/${zone.id}/members`, { members: [] })

    await step(`${tag} 로그인 안 함`, async () => {
      const p = await open({ phone, who: `invite-anon-${dev}` })
      await p.goto(url(dead.token))
      check(`${tag} 끊긴 링크 = gone`, (await state(p, 'gone')) && (await bodyText(p)).includes('링크가 끝났거나 없습니다'), (await bodyText(p)).slice(0, 100))
      check(`${tag} gone(로그인 안 함) 버튼 = "로그인 화면으로"`, (await text(p, '[data-inv="login"]')) === '로그인 화면으로' && (await inv(p, 'home').count()) === 0)
      await p.goto(url('nope_token_123'))
      check(`${tag} 없는 링크 = gone`, await state(p, 'gone'))
      await p.goto(url(members.token))
      check(`${tag} 회원 전용 링크 = none`, await state(p, 'none'))
      const t = await bodyText(p)
      check(`${tag} none: 주인·구역·단계·기간`, t.includes(`${a.name} 님이 공유 구역에 초대했습니다`) && t.includes('생산 라인') && t.includes('조작') && /\d+월 \d+일 \d\d:\d\d까지/.test(t), t.replace(/\s+/g, ' ').slice(0, 200))
      check(`${tag} none: 로그인·가입만(손님 칸 없음)`, (await inv(p, 'login').count()) === 1 && (await inv(p, 'signup').count()) === 1 && (await inv(p, 'guest-name').count()) === 0)
      check(`${tag} 가로 넘침 없음`, await noScrollX(p))
      await look(p, `invite-${dev}-none-members`)

      await p.goto(url(guests.token))
      await state(p, 'none')
      check(`${tag} 손님 허용 링크: 이름 칸 + "보기 전용" 버튼(비면 꺼짐)`, (await inv(p, 'guest-name').count()) === 1 && (await inv(p, 'guest-enter').isDisabled()) && (await text(p, '[data-inv="guest-enter"]')).includes('보기 전용'))
      await inv(p, 'guest-name').fill('   ')
      check(`${tag} 공백만 = 꺼짐`, await inv(p, 'guest-enter').isDisabled())
      await inv(p, 'guest-name').fill('가'.repeat(25))
      check(`${tag} 이름은 20자까지`, (await inv(p, 'guest-name').inputValue()).length === 20, await inv(p, 'guest-name').inputValue())
      const field = await inv(p, 'guest-name').locator('xpath=..').boundingBox(), btn = await inv(p, 'guest-enter').boundingBox()
      check(`${tag} 이름 칸·버튼 한 줄에 붙음`, Math.abs(field.y - btn.y) < 2 && Math.abs(field.x + field.width - btn.x) < 2 && (await noScrollX(p)), { field, btn })
      await look(p, `invite-${dev}-none-guest`)
    })

    await step(`${tag} 돌아올 주소(redirect) 유지`, async () => {
      const p = await open({ phone, who: `invite-redirect-${dev}` })
      await p.goto(url(members.token))
      await state(p, 'none')
      await inv(p, 'signup').click()
      check(`${tag} 가입 버튼 -> /signup?redirect`, await urlIs(p, `/signup?${back(members.token)}`), pathOf(p).replace(members.token, '<t>'))
      await p.goto(url(members.token))
      await state(p, 'none')
      await inv(p, 'login').click()
      check(`${tag} 로그인 버튼 -> /login?redirect`, await urlIs(p, `/login?${back(members.token)}`), pathOf(p).replace(members.token, '<t>'))
      await p.getByRole('button', { name: '회원가입' }).click()
      check(`${tag} 로그인 -> 회원가입: 유지`, await urlIs(p, `/signup?${back(members.token)}`), pathOf(p).replace(members.token, '<t>'))
      await p.getByRole('button', { name: '‹ 로그인' }).click()
      check(`${tag} 가입 -> 로그인: 유지`, await urlIs(p, `/login?${back(members.token)}`), pathOf(p).replace(members.token, '<t>'))
      await p.getByRole('button', { name: '아이디·비밀번호 찾기' }).click()
      check(`${tag} 로그인 -> 찾기: 유지`, await urlIs(p, `/find?${back(members.token)}`), pathOf(p).replace(members.token, '<t>'))
      await p.getByRole('button', { name: '‹ 로그인' }).click()
      check(`${tag} 찾기 -> 로그인: 유지(찾음-F5-5)`, await urlIs(p, `/login?${back(members.token)}`), pathOf(p).replace(members.token, '<t>'))
      await login(p, d.name)
      check(`${tag} 로그인하면 초대 페이지로(member)`, (await state(p, 'member')) && pathOf(p) === `/invite/${members.token}`, pathOf(p).replace(members.token, '<t>'))
    })

    await step(`${tag} 회원`, async () => {
      const p = await open({ phone, state: d.state, who: `invite-member-${dev}` })
      await p.goto(url(members.token))
      check(`${tag} 회원 = member`, await state(p, 'member'))
      check(`${tag} member: "나" 줄에 닉네임(아이디)`, (await bodyText(p)).includes(`(${d.name})`))
      check(`${tag} member: 들어가기 하나`, (await text(p, '[data-inv="enter"]')) === '들어가기' && (await inv(p, 'login').count()) === 0)
      check(`${tag} 들어가기 전에는 사람 목록에 없음`, !(await memberRow()))
      await look(p, `invite-${dev}-member`)
      await inv(p, 'enter').click()
      check(`${tag} 들어가기 -> 그 탁자`, await onBoard(p, hash), pathOf(p))
      const got = await until(memberRow, (m) => m?.level === 20 && !m.guest)
      check(`${tag} 서버: 링크 단계(조작)의 회원으로 더해짐`, got.ok, got.v)
      check(`${tag} 구역이 보임`, await waitFor(async () => (await count(p, `[data-zone="${zone.id}"]`)) === 1, 8000))
      await p.goto(url(dead.token))
      check(`${tag} gone(회원) 버튼 = "내 탁자로"`, (await state(p, 'gone')) && (await text(p, '[data-inv="home"]')) === '내 탁자로', await text(p, '[data-inv="home"]'))
      await inv(p, 'home').click()
      check(`${tag} 내 탁자로 -> 탁자`, await waitFor(() => !pathOf(p).startsWith('/invite'), 6000), pathOf(p))
    })

    await step(`${tag} 주인`, async () => {
      const p = await open({ phone, state: a.state, who: `invite-owner-${dev}` })
      await p.goto(url(guests.token))
      check(`${tag} 주인 = owner`, await state(p, 'owner'))
      check(`${tag} owner: "내 탁자의 구역입니다" + "탁자로"`, (await bodyText(p)).includes('내 탁자의 구역입니다') && (await text(p, '[data-inv="enter"]')) === '탁자로')
      await inv(p, 'enter').click()
      check(`${tag} 탁자로 -> 그 탁자`, await onBoard(p, hash), pathOf(p))
      check(`${tag} 주인은 사람 목록에 안 들어감`, !(await zoneOf(hash, zone.id)).members.some((m) => m.userId === a.uid))
    })

    await step(`${tag} 손님`, async () => {
      const p = await open({ phone, who: `invite-guest-${dev}` })
      await p.goto(url(guests.token))
      await state(p, 'none')
      await inv(p, 'guest-name').fill(`손님${dev}`)
      await inv(p, 'guest-name').press('Enter')
      check(`${tag} 손님으로 들어가면 그 탁자`, await onBoard(p, hash), pathOf(p))
      const got = await until(() => zoneOf(hash, zone.id), (z) => z.members.some((m) => m.guest && m.nickname.startsWith(`손님${dev} #`)))
      const g = got.v?.members.find((m) => m.guest && m.nickname.startsWith(`손님${dev} #`))
      check(`${tag} 서버: 손님 행(링크가 편집이어도 보기 10)`, got.ok && g.level === 10, g)
      check(`${tag} 손님 화면: 구역·카드`, await waitFor(async () => (await count(p, `[data-zone="${zone.id}"]`)) === 1 && (await count(p, `[data-board-item="${card.id}"]`)) === 1, 8000))
      check(`${tag} 손님 표시·탁자 목록 버튼 없음`, (await count(p, '[data-guest-tag]')) === 1 && (await p.getByRole('button', { name: '탁자 고르기' }).count()) === 0)
      await sleep(800)
      await look(p, `invite-${dev}-guest-desk`)
      await p.goto(url(guests.token))
      check(`${tag} 손님이 다시 열면 guest`, await state(p, 'guest'))
      check(`${tag} guest: "손님" 나 줄·보기 안내·들어가기`, (await bodyText(p)).includes('· 손님') && (await bodyText(p)).includes('보기만') && (await text(p, '[data-inv="enter"]')) === '들어가기')
      await look(p, `invite-${dev}-guest-again`)
      await inv(p, 'enter').click()
      check(`${tag} guest 들어가기 -> 탁자`, await onBoard(p, hash), pathOf(p))
      await p.goto(url(dead.token))
      check(`${tag} gone(손님) 버튼 = "보던 탁자로"`, (await state(p, 'gone')) && (await text(p, '[data-inv="home"]')) === '보던 탁자로', await text(p, '[data-inv="home"]'))
      await p.goto(url(members.token))
      await state(p, 'guest')
      check(`${tag} 손님 + 회원 전용 링크 = "손님 나가고 로그인"(들어가기 없음)`, (await text(p, '[data-inv="login"]')) === '손님 나가고 로그인' && (await inv(p, 'enter').count()) === 0, await bodyText(p))
      await look(p, `invite-${dev}-guest-blocked`)
      await inv(p, 'login').click()
      check(`${tag} 누르면 /login?redirect, 손님 세션 끝`, (await urlIs(p, `/login?${back(members.token)}`)) && (await sessionStatus(p)) === 401, pathOf(p).replace(members.token, '<t>'))
    })

    await step(`${tag} 열어 둔 사이 끊긴 링크`, async () => {
      const link = await mkLink(zone.id, { level: 10, expiresIn: 3600, allowGuest: true })
      const p = await open({ phone, who: `invite-cut-${dev}` })
      await p.goto(url(link.token))
      await state(p, 'none')
      await A().must('DELETE', `/invites/${link.id}`)
      await inv(p, 'guest-name').fill('늦은손님')
      await inv(p, 'guest-enter').click()
      check(`${tag} 들어가기를 누르면 gone, 세션 안 생김`, (await state(p, 'gone')) && (await sessionStatus(p)) === 401, await bodyText(p))
    })
  }

  await step('가득 찬 구역(409) — 손님 세션이 남지 않음(찾음-F5-1)', async () => {
    const hf = await newBoard('f5-invite-full')
    hashes.push(hf)
    const z = await mkZone(hf, { x: 32, y: 112, w: 480, h: 320 }, '가득')
    const link = await mkLink(z.id, { level: 10, expiresIn: 3600, allowGuest: true })
    let filled = 0, last = 200
    while (filled < 40) {
      last = (await anonApi().call('POST', `/invites/${link.token}/accept`, { guestName: `채움${filled}` })).status
      if (last !== 200) break
      filled++
    }
    check('전제: 손님 30명까지 들어가고 31번째는 409', filled === 30 && last === 409, { filled, last })
    for (const dev of ['pc', 'phone']) {
      const tag = dev === 'phone' ? '폰' : 'PC'
      const p = await open({ phone: dev === 'phone', who: `invite-full-${dev}` })
      await p.goto(url(link.token))
      await state(p, 'none')
      await inv(p, 'guest-name').fill('넘침')
      await inv(p, 'guest-enter').click()
      check(`${tag} 가득 참 = 창 안 안내, 초대 페이지에 남음`, (await waitFor(async () => (await bodyText(p)).includes('가득 찼습니다'), 6000)) && pathOf(p) === `/invite/${link.token}`, (await bodyText(p)).slice(-120))
      await look(p, `invite-${dev}-full`)
      check(`${tag} 못 들어간 손님에게 세션 없음(401)`, (await sessionStatus(p)) === 401, await sessionStatus(p))
      const me = await (await p.context().request.get(`${WEB_URL}/api/invites/${link.token}`)).json()
      check(`${tag} 링크 확인도 me = none`, me.me === 'none', me.me)
      await p.reload()
      check(`${tag} 새로 읽어도 none(손님 칸 그대로)`, (await state(p, 'none')) && (await inv(p, 'guest-name').count()) === 1)
      await p.goto(`${WEB_URL}/`)
      check(`${tag} 탁자로 가면 로그인 화면`, await waitFor(() => new URL(p.url()).pathname === '/login', 6000), pathOf(p))
    }
    check('서버: 손님 30명 그대로', (await zoneOf(hf, z.id)).members.filter((m) => m.guest).length === 30)
  })

  for (const h of hashes) await delBoard(h)
}
