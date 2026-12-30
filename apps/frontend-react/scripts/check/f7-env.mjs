// F7 시험 묶음 env(GE(전역 환경 변수)): /admin 환경 변수 카드(lenv) · 페이지 편집 [변수]. 서버 값·변수는 격리 DB에만
// SHOTS=1이면 out/f7/look-env-*.png
import { SUPERVISOR_URL } from './f4-env.mjs'
import {
  A, ADMIN_LISTS, ADMIN_T, APPDLG, account, allowStatus, answer, attr, camOf, card, cardAt, check, dialogText, expect, fit, go, look, open, rawT, rectOf, round, sameCards, settle, sleep, step, textOf, waitFor,
} from './f7-lib.mjs'

const URL_NAME = 'NEXUS_PUSH_URL'
const GUIDE_NAME = 'NEXUS_SERVICE_GUIDE'
const AUTO_URL = `${SUPERVISOR_URL}/api/push/send`
// 환경 변수 카드만 화면 왼쪽 위에 펼쳐 두는 배치(목록 셋은 왼쪽 화면 밖에 접어 둠)
const OPEN = [['list', -448, 0, 416, 640, null, true], ['ldev', -448, 96, 416, 640, null, true], ['lpage', -448, 192, 416, 640, null, true], ['lenv', 0, 0, 560, 640]]

const L = (p) => card(p, 'lenv')
const rowOfVar = (p, name) => L(p).locator(`[data-var="${name}"][data-enabled]`)
const varNames = (p) => L(p).locator('[data-var][data-enabled]').evaluateAll((es) => es.map((e) => e.getAttribute('data-var')))
const server = (p, name) => L(p).locator(`[data-server="${name}"]`)
const form = (p) => L(p).locator('form[data-editing]')
const input = (p, f) => form(p).locator(`input[data-field="${f}"]`)
const act = (p, name) => L(p).locator(`[data-act="${name}"]`)
const formAct = (p, name) => form(p).locator(`[data-act="${name}"]`)
const errorText = (p) => textOf(L(p).locator('[data-error]'))
const value = (loc) => textOf(loc.locator('[data-env-value]'))
const title = async (p) => (await textOf(L(p).locator('[data-card-title]'))).replace(/\s/g, '')

const envApi = () => A().must('GET', '/admin/env')
const srvVar = async (name) => (await envApi()).vars.find((v) => v.name === name)
const srvValue = async (name) => (await envApi()).server.find((s) => s.name === name)?.value
const pages = async () => (await A().must('GET', '/admin/pages?size=50')).items
const dropPage = async (slug) => {
  for (const x of (await pages()).filter((y) => y.slug === slug)) await A().call('DELETE', `/admin/pages/${x.id}`)
}
async function clean() {
  for (const v of (await envApi()).vars) await A().call('DELETE', `/admin/env/${v.id}`)
  for (const n of [URL_NAME, GUIDE_NAME]) await A().call('PUT', `/admin/env/server/${n}`, { value: null })
  await dropPage('guide')
  await dropPage('f7-env-vars')
}
// 새 변수 폼을 열고 채움
async function newVar(p, name, val) {
  await act(p, 'add').click()
  await input(p, 'name').waitFor()
  await input(p, 'name').fill(name)
  if (val !== undefined) await input(p, 'value').fill(val)
}
const closed = (p) => expect('(고치기 줄 닫힘)', () => form(p).count(), (v) => v === 0)
async function openEnv(p) {
  await go(p, '/admin', { t: OPEN, wait: ['lenv'] })
  await server(p, URL_NAME).waitFor()
  await settle(p)
}

export async function gEnv() {
  const a = await account('a')
  const m = await account('envm')
  await clean()
  let p

  await step('처음 = 접힘 · 펼치면 서버 값 둘 · 고정 줄', async () => {
    p = await open({ state: a.state, who: 'env' })
    await go(p, '/admin')
    check('처음 lenv = 접힘(0,864,560,640)', rawT(p) === ADMIN_T && cardAt(p, 'lenv').folded === true, rawT(p))
    await expect('접힌 요약 = 관리자 변수 0 · 꺼짐 0 · 서버 값 직접 0', () => textOf(L(p).locator('[data-fold-summary]')), (v) => v === '관리자 변수 0 · 꺼짐 0 · 서버 값 직접 0')
    check('머리 띠 = "환경 변수 0" + [+ 변수] 버튼, 닫기 버튼 없음', (await title(p)) === '환경변수0' && (await act(p, 'add').count()) === 1 && (await L(p).locator('[data-card-head] [data-act="close"]').count()) === 0, await title(p))
    await fit(p)
    await act(p, 'unfold').click()
    await waitFor(() => !cardAt(p, 'lenv').folded)
    await settle(p)
    await fit(p)
    check('펼치기 = 높이 640 · @f 없음 · 다른 카드 그대로', !cardAt(p, 'lenv').folded && Math.abs((await rectOf(p, 'lenv')).h - 640 * (await camOf(p)).s) < 2 && cardAt(p, 'lpage').y === 768, rawT(p))
    await expect('안내 띠: 새로 여는 터미널 · 비밀 값 금지', () => textOf(L(p).locator('[data-env-note]')), (v) => v.includes('새로 여는') && v.includes('비밀 값'))
    check('서버 값 줄 둘(URL · GUIDE)', (await L(p).locator('[data-server]').count()) === 2 && (await server(p, URL_NAME).count()) === 1 && (await server(p, GUIDE_NAME).count()) === 1)
    await expect('URL = 자동(PUBLIC_URL + /api/push/send)', async () => ({ m: await attr(server(p, URL_NAME), 'data-mode'), t: await value(server(p, URL_NAME)) }), (v) => v.m === 'auto' && v.t === AUTO_URL)
    await expect('GUIDE = 자동으로는 안 들어감(공개 guide 페이지 없음)', async () => ({ m: await attr(server(p, GUIDE_NAME), 'data-mode'), t: await value(server(p, GUIDE_NAME)) }), (v) => v.m === 'none' && v.t === '자동으로는 안 들어감')
    const fixed = Object.fromEntries(await L(p).locator('[data-fixed]').evaluateAll((es) => es.map((e) => [e.getAttribute('data-fixed'), e.querySelector('[data-env-value]').textContent])))
    check('고정 줄 = 서버 응답 그대로(MCP 주소 · 토큰은 설명만 · 링크 · TERM), 고치기 없음', Object.keys(fixed).join() === 'NEXUS_MCP_URL,NEXUS_AGENT_TOKEN,NEXUS_PUSH_LINK,TERM' && fixed.NEXUS_MCP_URL === `${SUPERVISOR_URL}/api/mcp` && fixed.NEXUS_AGENT_TOKEN.includes('비밀 값') && !fixed.NEXUS_AGENT_TOKEN.includes('nxt_') && fixed.TERM === 'xterm-256color' && (await L(p).locator('[data-fixed] button, [data-fixed] [data-act]').count()) === 0)
    check('변수 없음 안내', (await textOf(L(p))).includes('아직 없습니다') && (await varNames(p)).length === 0)
    await look(p, 'env-empty')
    await act(p, 'fold').click()
    await expect('다시 접기 = @f', async () => !!cardAt(p, 'lenv').folded, (v) => v)
  })

  await step('변수 추가·고치기·켜고 끄기·지우기', async () => {
    await openEnv(p)
    await act(p, 'add').click()
    await input(p, 'name').waitFor()
    check('새 변수 폼: 이름 칸에 포커스 · 저장 꺼짐 · 빈 이름에는 빨간 안내 없음', (await input(p, 'name').evaluate((e) => document.activeElement === e)) && (await formAct(p, 'save').isDisabled()) && (await L(p).locator('[data-error]').count()) === 0)
    await input(p, 'name').fill('GE_ONE')
    await input(p, 'value').fill('hello world')
    await formAct(p, 'save').click()
    await closed(p)
    await expect('저장 = 서버에 켜진 채 · 줄에 값', async () => ({ s: await srvVar('GE_ONE'), r: await attr(rowOfVar(p, 'GE_ONE'), 'data-enabled'), t: await value(rowOfVar(p, 'GE_ONE')) }), (v) => v.s?.value === 'hello world' && v.s.enabled === true && v.r === 'true' && v.t === 'hello world')
    await expect('머리 띠 개수 1', () => title(p), (v) => v === '환경변수1')
    await newVar(p, 'B_two')
    await input(p, 'name').press('Enter')
    await closed(p)
    await expect('Enter = 저장, 빈 값 = "빈 값"', () => value(rowOfVar(p, 'B_two')), (v) => v === '빈 값')
    await expect('줄 순서 = 이름 순', () => varNames(p), (v) => v.join() === 'B_two,GE_ONE')

    await rowOfVar(p, 'GE_ONE').locator('[data-act="edit-var"]').click()
    check('고치기 = 그 줄 자리에 폼, 지금 이름·값', (await input(p, 'name').inputValue()) === 'GE_ONE' && (await input(p, 'value').inputValue()) === 'hello world' && (await rowOfVar(p, 'GE_ONE').count()) === 0)
    await input(p, 'value').fill('changed')
    await formAct(p, 'save').click()
    await closed(p)
    await expect('값 고치기 저장', async () => ({ s: (await srvVar('GE_ONE'))?.value, t: await value(rowOfVar(p, 'GE_ONE')) }), (v) => v.s === 'changed' && v.t === 'changed')
    await rowOfVar(p, 'GE_ONE').locator('[data-act="edit-var"]').click()
    await input(p, 'value').fill('버릴 글')
    await formAct(p, 'cancel').click()
    await closed(p)
    check('취소 = 서버·줄 그대로', (await srvVar('GE_ONE')).value === 'changed' && (await value(rowOfVar(p, 'GE_ONE'))) === 'changed')
    await rowOfVar(p, 'GE_ONE').locator('[data-act="edit-var"]').click()
    await input(p, 'value').press('Escape')
    check('입력칸에서 Esc = 고치기 취소', (await form(p).count()) === 0 && (await srvVar('GE_ONE')).value === 'changed')
    await rowOfVar(p, 'GE_ONE').locator('[data-act="edit-var"]').click()
    await input(p, 'name').fill('GE_RENAMED')
    await input(p, 'name').press('Enter')
    await closed(p)
    await expect('이름 바꾸기', async () => ({ rows: await varNames(p), a: !!(await srvVar('GE_ONE')), b: (await srvVar('GE_RENAMED'))?.value }), (v) => v.rows.join() === 'B_two,GE_RENAMED' && !v.a && v.b === 'changed')

    const sw = rowOfVar(p, 'B_two').locator('[data-act="toggle-var"]')
    await sw.click()
    await expect('끄기 = data-enabled=false · "꺼짐" 표시 · 서버', async () => ({ r: await attr(rowOfVar(p, 'B_two'), 'data-enabled'), off: await rowOfVar(p, 'B_two').locator('[data-env-off]').count(), s: (await srvVar('B_two'))?.enabled, c: await attr(sw, 'aria-checked') }), (v) => v.r === 'false' && v.off === 1 && v.s === false && v.c === 'false')
    check('꺼진 변수도 개수에 남음', (await title(p)) === '환경변수2', await title(p))
    await act(p, 'fold').click()
    await expect('접힌 요약에 꺼짐 1', () => textOf(L(p).locator('[data-fold-summary]')), (v) => v === '관리자 변수 2 · 꺼짐 1 · 서버 값 직접 0')
    await act(p, 'unfold').click()
    await sw.waitFor()
    await sw.click()
    await expect('다시 켜기', async () => ({ r: await attr(rowOfVar(p, 'B_two'), 'data-enabled'), off: await L(p).locator('[data-env-off]').count(), s: (await srvVar('B_two'))?.enabled }), (v) => v.r === 'true' && v.off === 0 && v.s === true)

    await rowOfVar(p, 'GE_RENAMED').locator('[data-act="edit-var"]').click()
    await input(p, 'value').fill('치던 글')
    await act(p, 'fold').click()
    await expect('(전제) 접힘', () => form(p).count(), (v) => v === 0)
    await act(p, 'unfold').click()
    await expect('접었다 펴도 치던 글이 남음', async () => ((await input(p, 'value').count()) ? input(p, 'value').inputValue() : null), (v) => v === '치던 글')

    await formAct(p, 'delete').click()
    const text = await dialogText(p)
    check('삭제 = 확인 창(이름)', text.includes('GE_RENAMED 삭제'), text)
    await answer(p, 'cancel')
    check('취소 = 그대로', !!(await srvVar('GE_RENAMED')))
    await formAct(p, 'delete').click()
    await answer(p, 'ok')
    await expect('삭제 = 줄·서버에서 사라짐, 폼 닫힘', async () => ({ rows: await varNames(p), s: !!(await srvVar('GE_RENAMED')), f: await form(p).count(), d: await p.locator(APPDLG).count() }), (v) => v.rows.join() === 'B_two' && !v.s && v.f === 0 && v.d === 0)
  })

  await step('이름 오류 · 서버 400 · 같은 이름 409 = [data-error]', async () => {
    allowStatus(400, 409)
    await openEnv(p)
    const sent = []
    const count = (r) => r.method() !== 'GET' && r.url().includes('/api/admin/env') && sent.push(r.method())
    p.on('request', count)
    await newVar(p, 'TERM')
    for (const [name, want] of [['TERM', '쓸 수 없습니다'], ['nexus_push_link', '늘 들어가는 값'], ['nexus_push_url', '서버 값 이름'], [GUIDE_NAME, '서버 값 이름'], ['1abc', ''], ['a-b', ''], ['가나', '']]) {
      await input(p, 'name').fill(name)
      const text = await errorText(p)
      check(`못 쓰는 이름 "${name}" = 안내 + 저장 꺼짐`, !!text && text.includes(want) && (await formAct(p, 'save').isDisabled()), text)
    }
    await input(p, 'name').press('Enter')
    await sleep(300)
    check('못 쓰는 이름은 Enter를 쳐도 서버로 안 보냄', sent.length === 0 && (await form(p).count()) === 1, sent)
    p.off('request', count)

    const n = (await envApi()).vars.length
    await input(p, 'name').fill('b_TWO')
    await input(p, 'value').fill('x')
    await formAct(p, 'save').click()
    await expect('대소문자만 다른 같은 이름 = 409 오류 글', () => errorText(p), (v) => v.includes('같은 이름의 변수가 있습니다'))
    check('폼·친 글 그대로, 서버 개수 그대로', (await input(p, 'name').inputValue()) === 'b_TWO' && (await envApi()).vars.length === n)
    await input(p, 'name').fill('GE_BIG')
    check('이름을 고치면 오류 글 사라짐', (await L(p).locator('[data-error]').count()) === 0)
    await input(p, 'value').fill('x'.repeat(4097))
    await formAct(p, 'save').click()
    await expect('값 4096바이트 넘음 = 서버 400 오류 글', () => errorText(p), (v) => v.includes('4096') || v.length > 0)
    check('400 뒤에도 폼 그대로, 안 만들어짐', (await form(p).count()) === 1 && !(await srvVar('GE_BIG')), await errorText(p))
    await formAct(p, 'cancel').click()
    await newVar(p, 'GE_DUP', 'd')
    check('취소 뒤 새 폼에는 앞 오류 없음', (await L(p).locator('[data-error]').count()) === 0)
    await formAct(p, 'save').click()
    await closed(p)
    await rowOfVar(p, 'GE_DUP').locator('[data-act="edit-var"]').click()
    await input(p, 'name').fill('B_two')
    await formAct(p, 'save').click()
    await expect('이름 바꿔 겹침 = 409 오류 글', () => errorText(p), (v) => v.includes('같은 이름의 변수가 있습니다'))
    check('서버 이름 그대로', !!(await srvVar('GE_DUP')))
    await formAct(p, 'cancel').click()
  })

  await step('서버 값: 직접 값 -> [자동으로 되돌리기] -> 자동', async () => {
    await openEnv(p)
    await server(p, URL_NAME).locator('[data-act="edit-server"]').click()
    check('서버 값 폼: 값 칸 비어 있음 · 자동 값 표시 · [자동으로 되돌리기] 없음(직접 값 없음)', (await input(p, 'value').inputValue()) === '' && (await textOf(form(p).locator('[data-env-auto]'))) === AUTO_URL && (await formAct(p, 'reset-auto').count()) === 0)
    await input(p, 'value').fill('http://direct.example/push')
    await formAct(p, 'save').click()
    await closed(p)
    await expect('직접 값 = data-mode=direct + 서버', async () => ({ m: await attr(server(p, URL_NAME), 'data-mode'), t: await value(server(p, URL_NAME)), s: await srvValue(URL_NAME) }), (v) => v.m === 'direct' && v.t === 'http://direct.example/push' && v.s === v.t)
    check('서버 값은 관리자 변수 줄에 안 섞임', !(await varNames(p)).includes(URL_NAME), await varNames(p))
    await server(p, URL_NAME).locator('[data-act="edit-server"]').click()
    await look(p, 'env-server-edit')
    await formAct(p, 'reset-auto').click()
    await closed(p)
    await expect('[자동으로 되돌리기] = auto, 서버 value null', async () => ({ m: await attr(server(p, URL_NAME), 'data-mode'), t: await value(server(p, URL_NAME)), s: await srvValue(URL_NAME) }), (v) => v.m === 'auto' && v.t === AUTO_URL && v.s === null)
    await server(p, URL_NAME).locator('[data-act="edit-server"]').click()
    await input(p, 'value').fill('http://again')
    await input(p, 'value').press('Enter')
    await expect('(전제) 직접 값', () => attr(server(p, URL_NAME), 'data-mode'), (v) => v === 'direct')
    await server(p, URL_NAME).locator('[data-act="edit-server"]').click()
    await input(p, 'value').fill('')
    await formAct(p, 'save').click()
    await closed(p)
    await expect('비우고 저장해도 자동', async () => ({ m: await attr(server(p, URL_NAME), 'data-mode'), s: await srvValue(URL_NAME) }), (v) => v.m === 'auto' && v.s === null)

    await server(p, GUIDE_NAME).locator('[data-act="edit-server"]').click()
    await input(p, 'value').fill('https://docs.example/push')
    await formAct(p, 'save').click()
    await expect('GUIDE 직접 값', () => attr(server(p, GUIDE_NAME), 'data-mode'), (v) => v === 'direct')
    await server(p, GUIDE_NAME).locator('[data-act="edit-server"]').click()
    await formAct(p, 'reset-auto').click()
    await expect('GUIDE 되돌리기 = 자동으로는 안 들어감', () => attr(server(p, GUIDE_NAME), 'data-mode'), (v) => v === 'none')
    const made = await A().must('POST', '/admin/pages', { slug: 'guide', title: 'f7 guide', body: '# guide\n' })
    await A().must('PATCH', `/admin/pages/${made.id}`, { public: true })
    await openEnv(p)
    await expect('공개 guide 페이지가 있으면 GUIDE = 자동(/page/guide)', async () => ({ m: await attr(server(p, GUIDE_NAME), 'data-mode'), t: await value(server(p, GUIDE_NAME)) }), (v) => v.m === 'auto' && v.t === `${SUPERVISOR_URL}/page/guide`)
    await A().call('DELETE', `/admin/pages/${made.id}`)
  })

  await step('새로고침 뒤 값 유지', async () => {
    await A().must('POST', '/admin/env', { name: 'GE_KEEP', value: 'keep', enabled: true })
    await A().must('POST', '/admin/env', { name: 'GE_OFF', value: 'off', enabled: false })
    await A().must('PUT', `/admin/env/server/${URL_NAME}`, { value: 'http://keep-url' })
    await openEnv(p)
    const t = rawT(p)
    await p.reload()
    await server(p, URL_NAME).waitFor()
    await settle(p)
    check('새로고침해도 lenv 펼침 그대로', rawT(p) === t, { before: t, after: rawT(p) })
    await expect('새로고침 뒤 변수·켬끔·서버 직접 값', async () => ({ k: await value(rowOfVar(p, 'GE_KEEP')), on: await attr(rowOfVar(p, 'GE_KEEP'), 'data-enabled'), off: await attr(rowOfVar(p, 'GE_OFF'), 'data-enabled'), m: await attr(server(p, URL_NAME), 'data-mode'), u: await value(server(p, URL_NAME)) }), (v) => v.k === 'keep' && v.on === 'true' && v.off === 'false' && v.m === 'direct' && v.u === 'http://keep-url')
    await look(p, 'env-full')
  })

  await step('페이지 편집 카드 [변수] = 환경 변수 카드 펼침·접힘', async () => {
    const made = await A().must('POST', '/admin/pages', { slug: 'f7-env-vars', title: 'f7 변수 시험', body: '# x\n' })
    const key = `p${made.id}`
    await go(p, '/admin', { t: [...ADMIN_LISTS, [key, 448, 0, 832, 640, 'lpage']], wait: ['lpage', key] })
    const vars = card(p, key).locator('[data-act="vars"]')
    await vars.waitFor()
    check('[변수] = 머리 띠 단추, 처음 aria-pressed=false', (await card(p, key).locator('[data-card-head] [data-act="vars"]').count()) === 1 && (await attr(vars, 'aria-pressed')) === 'false' && cardAt(p, 'lenv').folded)
    const body = card(p, key).locator('textarea[aria-label="본문 md"]')
    await body.fill('# 고치는 중\n$GE_KEEP\n')
    await fit(p)
    await vars.click()
    await expect('[변수] = lenv 펼침 + aria-pressed=true', async () => ({ f: !!cardAt(p, 'lenv').folded, a: await attr(vars, 'aria-pressed') }), (v) => !v.f && v.a === 'true')
    await settle(p, 900)
    const rects = [await rectOf(p, key), await rectOf(p, 'lenv')]
    const vp = p.viewportSize()
    check('카메라 맞춤: 편집 카드와 환경 변수 카드가 다 화면 안 · 배율 1 이하', rects.every((r) => r.x >= -1 && r.y >= -1 && r.x + r.w <= vp.width + 1 && r.y + r.h <= vp.height + 1) && (await camOf(p)).s <= 1.001, { rects: rects.map(round), cam: round(await camOf(p)) })
    check('편집 중인 본문 그대로', (await body.inputValue()) === '# 고치는 중\n$GE_KEEP\n')
    check('펼친 카드에 값이 보임', (await rowOfVar(p, 'GE_KEEP').count()) === 1)
    await look(p, 'env-vars')
    await vars.click()
    await expect('다시 누름 = 접힘 + aria-pressed=false', async () => ({ f: !!cardAt(p, 'lenv').folded, a: await attr(vars, 'aria-pressed') }), (v) => v.f && v.a === 'false')
    check('접은 뒤 목록 카드 자리 = 처음 그대로', sameCards(rawT(p).split(',').filter((s) => !s.startsWith('p')).join(','), ADMIN_T), rawT(p))
    await fit(p)
    await act(p, 'unfold').click()
    await expect('환경 변수 카드의 [펼치기]로 펼쳐도 aria-pressed=true', () => attr(vars, 'aria-pressed'), (v) => v === 'true')
    await go(p, '/admin', { t: [...ADMIN_LISTS, ['pnew', 448, 0, 832, 640, 'lpage']], wait: ['lpage', 'pnew'] })
    check('새 페이지 카드에도 [변수]', (await card(p, 'pnew').locator('[data-act="vars"]').count()) === 1)
    await A().call('DELETE', `/admin/pages/${made.id}`)
  })

  await step('보통 회원 = 403', async () => {
    check('보통 회원의 환경 변수 API = 403(읽기·만들기)', (await m.api.call('GET', '/admin/env')).status === 403 && (await m.api.call('POST', '/admin/env', { name: 'X_M', value: '1' })).status === 403)
  })

  await clean()
  check('(정리) 변수·서버 직접 값 없음', (await envApi()).vars.length === 0 && (await envApi()).server.every((s) => s.value === null))
}
