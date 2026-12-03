// F4 시험 묶음 edit: 미룬 9(편집 창 자리) — 스크립트 내용 편집 창은 카드를 닫아도 남고, 로그아웃(인증 바뀜)하면 닫힘. 기준 = Claude의 edit 스크립트
// 세션을 끊는 항목이 있어 전용 계정(f4chk-e)을 씀
import { mkNode } from './f4-env.mjs'
import { T, allow, check, goBoard, item, loginUI, look, newPage, sleep, step, waitFor } from './f4-lib.mjs'

export async function gEdit() {
  allow(/status of (401|403|404)/)
  const E = T.E
  const top = await mkNode(E, 'FOLDER', 'ed-top')
  const sc = await mkNode(E, 'SCRIPT', 'e1', { parent: top, content: 'echo one\n' })
  const hash = (await E.must('POST', '/boards', { name: 'f4-edit' })).hash
  const root = (await E.must('GET', `/boards/${hash}`)).cards.find((c) => c.kind === 'root')
  await E.must('PATCH', `/cards/${root.id}`, { x: -2000, y: 0 })
  const open = async () => {
    const c = await E.must('POST', `/boards/${hash}/cards`, { kind: 'folder', nodeId: top })
    await E.must('PATCH', `/cards/${c.id}`, { x: 24, y: 24, w: 480, h: 360 })
    return c.id
  }
  const content = async () => (await E.must('GET', `/nodes/${sc}`)).content

  const page = await newPage({ state: T.stateE, who: 'edit' })
  const dlg = page.locator('[data-dialog=edit]')
  const area = dlg.locator('textarea')
  const app = page.locator('[data-app-dialog]')
  const openEdit = async (card) => {
    await goBoard(page, hash, '0,0,1', [card])
    await page.locator(`${item(card)} [data-node-id="${sc}"] [data-row-menu]`).click()
    await page.locator('[role=menu] [data-act=edit]').click()
    await dlg.waitFor()
    await waitFor(async () => (await area.getAttribute('readonly')) === null)
  }

  await step('카드를 닫아도 편집 창·쓰던 내용이 남음', async () => {
    const c1 = await open()
    await openEdit(c1)
    check('칸 메뉴 "내용 편집" = 편집 창', (await dlg.isVisible()) && (await area.inputValue()) === 'echo one\n', await area.inputValue())
    await area.fill('echo kept\n')
    await E.must('DELETE', `/cards/${c1}`) // 다른 곳에서 카드를 닫음(편집 창은 모달이라 이 화면의 닫기 버튼은 못 누름)
    check('카드가 사라짐', await waitFor(async () => (await page.locator(item(c1)).count()) === 0, 8000))
    await sleep(500)
    check('편집 창과 쓰던 내용은 남음', (await dlg.isVisible()) && (await area.inputValue()) === 'echo kept\n' && (await dlg.locator('[data-dirty]').count()) === 1, await area.inputValue().catch(() => ''))
    await look(page, 'edit-after-card-closed')
    await area.press('Control+s')
    check('카드가 없어도 저장됨', await waitFor(async () => (await content()) === 'echo kept\n', 5000), await content())
  })

  await step('탁자를 바꿔도 남음', async () => {
    await area.fill('echo moved\n')
    const other = (await E.must('GET', '/boards')).find((b) => b.isDefault).hash
    await page.evaluate((h) => {
      history.pushState({}, '', `/b/${h}`)
      dispatchEvent(new PopStateEvent('popstate'))
    }, other)
    await waitFor(async () => page.url().includes(`/b/${other}`), 3000)
    await sleep(800)
    check('다른 탁자로 가도 편집 창·내용 남음', (await dlg.isVisible()) && (await area.inputValue()) === 'echo moved\n', await area.inputValue().catch(() => ''))
    await dlg.locator('[data-dialog-btn=close]').click()
    await app.locator('[data-dialog-btn=drop]').click()
    check('저장 안 하고 닫기 = 창 닫힘, 서버 내용 그대로', await waitFor(async () => (await dlg.count()) === 0, 3000) && (await content()) === 'echo kept\n')
  })

  await step('로그아웃(인증 바뀜)하면 닫힘', async () => {
    const c2 = await open()
    await openEdit(c2)
    await area.fill('echo secret\n')
    // 다른 기기에서 "모든 기기 로그아웃" -> 이 화면은 SESSION:END로 로그아웃됨
    await E.must('DELETE', '/users/sessions')
    check('로그인 화면으로 감', await waitFor(async () => page.url().includes('/login'), 10000), page.url())
    check('편집 창 닫힘', await waitFor(async () => (await dlg.count()) === 0, 3000), await dlg.count())
    check('확인 창 없이 닫힘', (await app.locator('[role=dialog]').count()) === 0)
    await loginUI(page, 'f4chk-e')
    await sleep(800)
    check('다시 로그인해도 편집 창이 되살아나지 않음', (await dlg.count()) === 0)
  })
}
