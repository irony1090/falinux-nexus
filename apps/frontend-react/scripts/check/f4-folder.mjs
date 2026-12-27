// F4 시험 묶음 folder: 폴더 카드(F4-2(폴더 카드)) — 칸 f4-folder의 scenario·extra 스크립트를 격리 환경으로 옮김
import { MAIN } from './f4-env.mjs'
import {
  T, WEB_URL, allow, api, cardsOf, check, cleanup, goBoard, item, kidNames, kids, look, mk, must, newBoard, newPage, openCard, patchCard, sleep, step,
  touchOf, waitFor, center, tapSelect,
} from './f4-lib.mjs'

const A = 'fd-A', B = 'fd-B'

export async function gFolder() {
  allow(/ 40[0349] .*\/api\/|status of 40[0349]/) // 거절(내 장비 아님·없는 경로·지워진 폴더 읽기)
  const hashes = [], nodes = []
  const page = await newPage({ who: 'folder' })
  const card = (id) => page.locator(item(id))
  const cell = (id, name) => card(id).locator('[data-node-id]').filter({ has: page.getByText(name, { exact: true }) })
  const names = (id) => card(id).locator('[data-node-id]').evaluateAll((els) => els.map((e) => e.querySelector('.dg-box > span[title]')?.textContent))
  const crumbs = (id) => card(id).locator('[data-crumbs]').innerText().then((t) => t.replace(/\s+/g, ''))
  const menuItem = (act) => page.locator(`[role=menu] [data-act="${act}"]`)
  const app = page.locator('[data-app-dialog]')
  const title = (id) => card(id).locator('[data-card-title]').innerText()
  // cam 없이 열기 = 카드 전체가 화면에 들어오게 맞춤
  const fit = async (hash, id) => {
    await goBoard(page, hash, '', [id])
    await card(id).locator('[data-path-bar]').waitFor()
  }
  const nameDialog = async (value) => {
    const input = page.locator('[data-dialog=name] input')
    await input.waitFor()
    await input.fill(value)
    await page.locator('[data-dialog=name] [data-dialog-btn=ok]').click()
    await page.locator('[data-dialog=name]').waitFor({ state: 'detached' })
  }
  const create = async (id, act, name) => {
    await card(id).locator('[data-tool=new]').click()
    await menuItem(act).click()
    await nameDialog(name)
  }
  const dotMenu = async (id, name, act) => {
    await cell(id, name).first().locator('[data-row-menu]').click()
    if (!act) return
    await menuItem(act).click()
    await page.locator('[role=menu]').waitFor({ state: 'detached' }) // 닫히는 덮개가 다음 누름·휠을 가로채지 않게
  }

  const hash = await newBoard('f4-folder')
  hashes.push(hash)
  let c1, rootA, scriptId, c2

  await step('루트 카드·새 폴더·들어가기', async () => {
    c1 = (await openCard(hash, { kind: 'folder' })).id
    await fit(hash, c1)
    check('루트 목록 카드: 목록 상자·제목 "내 루트"', (await card(c1).locator('[data-folder-list]').count()) === 1 && (await title(c1)).includes('내 루트'), await title(c1))
    await card(c1).locator('[data-tool=new]').click()
    await menuItem('new-folder').click()
    await page.locator('[data-dialog=name] [data-dialog-btn=ok]').click()
    check('이름 빈 값 = 안내', await waitFor(async () => (await page.locator('[data-dialog=name]').innerText()).includes('이름 입력이 필수')))
    await nameDialog(A)
    check('새 폴더', await waitFor(async () => (await cell(c1, A).count()) === 1))
    nodes.push((await kids()).find((n) => n.name === A).id)
    await cell(c1, A).dblclick()
    check('F4-Q1(폴더 두 번 누름) = 카드 안에서 들어감', await waitFor(async () => (await crumbs(c1)) === `기본/${A}`), await crumbs(c1))
    check('머리 띠 제목 = 폴더 이름', await waitFor(async () => (await title(c1)).includes(A)), await title(c1))
    check('빈 폴더 = "비어 있음"', await waitFor(async () => (await card(c1).locator('[data-folder-list]').innerText()).includes('비어 있음')))
    check('두 번 눌러도 새 카드는 안 생김', (await cardsOf(hash)).filter((c) => c.kind === 'folder').length === 1)
    await card(c1).locator('[data-nav=back]').click()
    check('뒤로', await waitFor(async () => (await crumbs(c1)) === '기본'), await crumbs(c1))
    await card(c1).locator('[data-nav=fwd]').click()
    check('앞으로', await waitFor(async () => (await crumbs(c1)) === `기본/${A}`), await crumbs(c1))
    await card(c1).locator('[data-crumbs] button').first().click()
    check('경로 조각(기본) 누름 = 루트', await waitFor(async () => (await crumbs(c1)) === '기본'), await crumbs(c1))
    await card(c1).locator('[data-nav=back]').click()
    await waitFor(async () => (await crumbs(c1)) === `기본/${A}`)
  })

  await step('새 스크립트·내용 편집', async () => {
    await create(c1, 'new-folder', B)
    await create(c1, 'new-script', 's.sh')
    const edit = page.locator('[data-dialog=edit]')
    check('새 스크립트 -> 바로 내용 편집 창(결정 I)', await waitFor(async () => (await edit.count()) === 1))
    const area = edit.locator('textarea')
    await waitFor(async () => (await area.getAttribute('readonly')) === null)
    await area.fill('#!/bin/bash\necho hello-fd; sleep 20\n')
    await area.press('Control+End')
    await area.press('Tab')
    check('Tab = 탭 글자', (await area.inputValue()).endsWith('\n\t'), JSON.stringify(await area.inputValue()))
    check('수정됨 표시', (await edit.locator('[data-dirty]').count()) === 1)
    await area.press('Control+s')
    check('Ctrl+S 저장 뒤 수정됨 사라짐', await waitFor(async () => (await edit.locator('[data-dirty]').count()) === 0))
    rootA = nodes[0]
    scriptId = (await kids(rootA)).find((n) => n.name === 's.sh').id
    check('서버에 내용 저장', (await must('GET', `/nodes/${scriptId}`)).content === '#!/bin/bash\necho hello-fd; sleep 20\n\t')
    await area.press('End')
    await area.pressSequentially('#x')
    await area.press('Escape')
    check('고친 채 Esc = 확인 창', await waitFor(async () => (await app.innerText()).includes('저장하지 않은 내용')))
    await app.locator('[data-dialog-btn=keep]').click()
    check('계속 편집', await waitFor(async () => (await app.count()) === 0 && (await edit.count()) === 1))
    await edit.locator('[data-dialog-btn=close]').click()
    await app.locator('[data-dialog-btn=drop]').click()
    check('저장 안 하고 닫기', await waitFor(async () => (await edit.count()) === 0))
  })

  await step('이름 변경·복사·잘라내기', async () => {
    await cell(c1, 's.sh').click({ button: 'right' })
    check('우클릭 메뉴 + 정보 칸', await waitFor(async () => (await page.locator('[role=menu] [data-row-info]').innerText()).includes('스크립트')))
    await menuItem('rename').click()
    check('이름 변경 창 초기값', (await page.locator('[data-dialog=name] input').inputValue()) === 's.sh')
    await nameDialog('s2.sh')
    check('이름 변경', await waitFor(async () => (await cell(c1, 's2.sh').count()) === 1 && (await cell(c1, 's.sh').count()) === 0))
    check('칸 data-node-kind', (await cell(c1, 's2.sh').getAttribute('data-node-kind')) === 'SCRIPT' && (await cell(c1, B).getAttribute('data-node-kind')) === 'FOLDER')

    await dotMenu(c1, 's2.sh', 'copy')
    await card(c1).locator('[data-tool=paste]').click()
    check('복사 -> 같은 폴더에 붙여넣기', await waitFor(async () => (await cell(c1, 's2.sh').count()) === 2), await names(c1))
    check('복사는 클립보드 유지', (await card(c1).locator('[data-tool=paste]').count()) === 1)
    await card(c1).locator('[data-tool=clear-clip]').click()
    check('클립보드 비우기', await waitFor(async () => (await card(c1).locator('[data-tool=paste]').count()) === 0))

    await dotMenu(c1, B, 'cut')
    check('잘라낸 칸 흐리게', await waitFor(async () => (await cell(c1, B).evaluate((e) => getComputedStyle(e).opacity)) === '0.45'))
    const paste = card(c1).locator('[data-tool=paste]')
    check('같은 곳 붙여넣기 막힘(title에 이유)', (await paste.isDisabled()) && (await paste.getAttribute('title')).includes('이미 이 폴더'), await paste.getAttribute('title'))
    await cell(c1, B).dblclick()
    await waitFor(async () => (await crumbs(c1)).endsWith(B))
    check('자기 안으로 붙여넣기 막힘', await waitFor(async () => (await paste.getAttribute('title')).includes('자기 자신')), await paste.getAttribute('title').catch(() => null))
    await card(c1).locator('[data-tool=clear-clip]').click()
    await card(c1).locator('[data-nav=back]').click()
    await waitFor(async () => (await crumbs(c1)) === `기본/${A}`)
    await dotMenu(c1, 's2.sh', 'cut') // 둘 중 첫째
    await cell(c1, B).dblclick()
    await waitFor(async () => (await crumbs(c1)).endsWith(B))
    await waitFor(async () => !(await paste.isDisabled()))
    await paste.click()
    check('잘라내기 -> B에 붙여넣기', await waitFor(async () => (await cell(c1, 's2.sh').count()) === 1))
    check('성공한 잘라내기는 클립보드에서 빠짐', await waitFor(async () => (await paste.count()) === 0))
    await card(c1).locator('[data-nav=back]').click()
    check('원래 폴더에는 하나만 남음', await waitFor(async () => (await crumbs(c1)) === `기본/${A}` && (await cell(c1, 's2.sh').count()) === 1), await names(c1))
  })

  await step('선택·삭제', async () => {
    await create(c1, 'new-folder', 'fd-C')
    await create(c1, 'new-folder', 'fd-D')
    await waitFor(async () => (await cell(c1, 'fd-D').count()) === 1)
    await cell(c1, 'fd-C').click({ modifiers: ['Control'] })
    const bar = card(c1).locator('[data-sel-bar]')
    check('Ctrl+누름 = 선택 모드', await waitFor(async () => (await bar.innerText()).includes('1개')))
    check('1개 = 이름·더보기', (await bar.locator('[data-act=rename]').count()) === 1 && (await bar.locator('[data-act=more]').count()) === 1)
    check('선택 중엔 새로·장비 칩 숨김', (await card(c1).locator('[data-tool=new]').count()) === 0 && (await card(c1).locator('[data-tool=device]').count()) === 0)
    await bar.locator('[data-act=more]').click()
    check('더보기 = 새 카드·장비 지정', await waitFor(async () => (await menuItem('open').count()) === 1 && (await menuItem('device').count()) === 1))
    await page.keyboard.press('Escape')
    check('메뉴 Esc는 선택 유지', await waitFor(async () => (await page.locator('[role=menu]').count()) === 0 && (await bar.count()) === 1))
    await cell(c1, 'fd-D').click() // 선택 모드 = 누르기가 체크
    check('선택 모드에서 누름 = 2개 선택', await waitFor(async () => (await bar.innerText()).includes('2개')))
    await page.keyboard.press('Escape')
    check('Esc = 선택 끝', await waitFor(async () => (await bar.count()) === 0))
    await cell(c1, 'fd-C').click({ modifiers: ['Control'] })
    await cell(c1, 'fd-D').click()
    await bar.locator('[data-act=remove]').click()
    check('삭제 확인 창(이름 나열)', await waitFor(async () => (await app.innerText()).includes('fd-C, fd-D')), await app.innerText().catch(() => ''))
    await page.keyboard.press('Enter')
    await sleep(500)
    check('삭제 확인 창에서 Enter는 삭제가 아님', (await cell(c1, 'fd-C').count()) === 1)
    if ((await app.count()) === 0) await bar.locator('[data-act=remove]').click()
    await app.locator('[data-dialog-btn=ok]').click()
    check('선택 여러 개 삭제 + 선택 끝', await waitFor(async () => (await cell(c1, 'fd-C').count()) === 0 && (await cell(c1, 'fd-D').count()) === 0 && (await bar.count()) === 0))
    await dotMenu(c1, B, 'select')
    check('칸 메뉴 "선택"', await waitFor(async () => (await bar.innerText()).includes('1개')))
    await card(c1).locator('[data-nav=back]').click()
    check('다른 폴더로 가면 선택 끝', await waitFor(async () => (await bar.count()) === 0 && (await crumbs(c1)) !== `기본/${A}`))
    await card(c1).locator('[data-nav=fwd]').click()
    await waitFor(async () => (await crumbs(c1)) === `기본/${A}`)
  })

  await step('칸 버튼 "새 카드"', async () => {
    await cell(c1, B).locator('[data-act=open-card]').click()
    c2 = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'folder' && c.id !== c1))
    check('새 카드 = 옆에 폴더 카드, 부모 = 이 카드', c2 && c2.parentId === c1, c2 && { parentId: c2.parentId, nodeId: c2.nodeId })
    await fit(hash, c1)
    check('새 카드 목록에 그 폴더 내용', await waitFor(async () => (await cell(c2.id, 's2.sh').count()) === 1))
  })

  await step('경로 직접 입력', async () => {
    const input = card(c1).locator('[data-path-input] input')
    const bar = card(c1).locator('[data-path-bar]')
    const box = await card(c1).locator('[data-crumbs]').boundingBox()
    await page.mouse.click(box.x + box.width + 8, box.y + box.height / 2)
    check('경로 줄 빈 곳 = 직접 입력', await waitFor(async () => (await input.count()) === 1))
    check('입력 초기값 = 지금 경로', (await input.inputValue()) === `기본/${A}`, await input.inputValue())
    await input.fill(`기본/${A}/`)
    const cand = card(c1).locator(`[data-path-cand="${B}"]`)
    check('자동완성 후보', await waitFor(async () => (await cand.count()) === 1))
    const onTop = () =>
      cand.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return [0.05, 0.5, 0.95].every((k) => el.contains(document.elementFromPoint(r.x + Math.min(r.width * k, r.width - 2) + 1, r.y + r.height / 2)))
      })
    check('자동완성 목록이 칸 버튼 위에 그려짐', await waitFor(onTop, 3000))
    await input.press('ArrowDown')
    await input.press('Enter')
    check('후보 고름 -> 글자 채움', await waitFor(async () => (await input.inputValue()) === `기본/${A}/${B}/`), await input.inputValue())
    await input.press('Enter')
    check('Enter = 이동', await waitFor(async () => (await crumbs(c1)) === `기본/${A}/${B}`), await crumbs(c1))
    await card(c1).locator('[data-dir-cell]').first().click() // 카드를 고름
    await page.keyboard.press('Control+l')
    check('Ctrl+L = 직접 입력', await waitFor(async () => (await input.count()) === 1))
    await input.fill('기본/fd-없음')
    await sleep(300)
    await input.press('Enter')
    check('잘못된 경로 = 오류 글, 입력 유지', await waitFor(async () => (await bar.innerText()).includes('폴더가 없습니다') && (await input.count()) === 1), await bar.innerText())
    await input.press('Escape')
    check('Esc = 닫기', await waitFor(async () => (await input.count()) === 0))
    const typeGo = async (text) => {
      await page.keyboard.press('Control+l')
      await input.fill(text)
      await sleep(400)
      await input.press('Enter')
    }
    await typeGo(A)
    check('"기본" 없이 이름만 쳐도 이동', await waitFor(async () => (await crumbs(c1)) === `기본/${A}`), await crumbs(c1))
    await typeGo('기본')
    check('"기본" Enter = 루트', await waitFor(async () => (await crumbs(c1)) === '기본'), await crumbs(c1))
    await card(c1).locator('[data-nav=back]').click()
    await waitFor(async () => (await crumbs(c1)) === `기본/${A}`)
  })

  await step('장비 지정', async () => {
    const chip = card(c1).locator('[data-tool=device]')
    check('장비 없음 칩', await waitFor(async () => (await chip.innerText()).includes('장비 없음')), await chip.innerText())
    await chip.click()
    const dev = page.locator('[data-dialog=device]')
    await dev.locator(`[data-device="${MAIN}"]`).waitFor()
    await dev.locator(`[data-device="${MAIN}"] button`).first().click()
    check('명부에서 고르기 + 상태 글', await waitFor(async () => (await dev.locator('input').inputValue()) === MAIN && (await dev.innerText()).includes('접속 중인 인스턴스 1개')), await dev.innerText())
    await dev.locator(`[data-device="${MAIN}"] [aria-label="인스턴스 펼치기"]`).click()
    await look(page, 'folder-device-dialog')
    await dev.locator('input').fill('fd-nodevice')
    await dev.locator('[data-dialog-btn=ok]').click()
    check('내 장비가 아니면 서버 거절 알림', await waitFor(async () => (await app.innerText()).includes('등록한 장비가 아닙니다')), await app.innerText().catch(() => ''))
    await app.locator('[data-dialog-btn=ok]').click()
    check('실패하면 창 유지', (await dev.count()) === 1)
    await dev.locator('[data-dialog-btn=clear]').click()
    check('비우기', await waitFor(async () => (await dev.locator('input').inputValue()) === ''))
    await dev.locator(`[data-device="${MAIN}"] button`).first().click()
    await dev.locator('[data-dialog-btn=ok]').click()
    check('장비 지정 -> 칩(접속 1/1)', await waitFor(async () => (await chip.innerText()).replace(/\s+/g, '').includes(`${MAIN}1/1`)), await chip.innerText())
    check('장비 디렉토리 열기 버튼', await waitFor(async () => (await card(c1).locator('[data-tool=open-dir]').count()) === 1))
    await cell(c1, B).dblclick()
    check('하위 폴더 = 상속 표시', await waitFor(async () => (await chip.innerText()).includes('(상속)')), await chip.innerText())
    await card(c1).locator('[data-nav=back]').click()
    await waitFor(async () => (await crumbs(c1)) === `기본/${A}`)
  })

  await step('스크립트 실행·실행 칩', async () => {
    await fit(hash, c1)
    await cell(c1, 's2.sh').locator('[data-act=exec]').click()
    const term = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'terminal'), 15000)
    check('실행 -> 터미널 카드가 옆에(부모 = 폴더 카드)', term && term.parentId === c1, term && { parentId: term.parentId })
    await fit(hash, c1)
    const badge = cell(c1, 's2.sh').locator('[data-runs]')
    check('실행 칩 숫자 1', await waitFor(async () => (await badge.getAttribute('data-runs')) === '1'), await badge.getAttribute('data-runs').catch(() => null))
    await look(page, 'folder-exec-badge')
    await badge.click()
    const list = page.locator('[data-run-list]')
    check(
      '실행 칩 팝업: 이름·상태·실행한 사람',
      await waitFor(async () => {
        const t = await list.innerText()
        return t.includes('s2.sh') && t.includes('RUN') && t.includes('나')
      }),
      await list.innerText().catch(() => ''),
    )
    await list.locator('[data-run]').first().click()
    check('팝업 줄 누름 = 팝업 닫힘', await waitFor(async () => (await list.count()) === 0))
    await fit(hash, c1)
    await cell(c1, 's2.sh').locator('.dg-box > span[title]').dblclick()
    check('스크립트 두 번 누름 = 실행', await waitFor(async () => (await cardsOf(hash)).filter((c) => c.kind === 'terminal').length === 2, 15000))
    await fit(hash, c1)
    check('실행 칩 숫자 2', await waitFor(async () => (await badge.getAttribute('data-runs')) === '2'), await badge.getAttribute('data-runs').catch(() => null))
    await dotMenu(c1, 's2.sh', 'vi')
    check('칸 메뉴 vi로 편집 = 터미널 카드', await waitFor(async () => (await cardsOf(hash)).filter((c) => c.kind === 'terminal').length === 3, 15000))
    await fit(hash, c1)
  })

  await step('장비 디렉토리 열기·폴더 삭제', async () => {
    await card(c1).locator('[data-tool=open-dir]').click()
    const dcard = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'device'), 15000)
    check('장비 디렉토리 열기 -> 장비 카드(부모 = 폴더 카드)', dcard && dcard.parentId === c1, dcard && { parentId: dcard.parentId, instance: dcard.instance })
    await fit(hash, c1)
    const bId = (await kids(rootA)).find((n) => n.name === B).id
    await must('DELETE', `/nodes/${bId}`)
    check('보던 폴더가 지워지면 그 카드 닫힘', await waitFor(async () => (await card(c2.id).count()) === 0))
    check('목록에서도 빠짐', await waitFor(async () => (await cell(c1, B).count()) === 0))
  })

  await step('다른 탭 클립보드·좁은 카드', async () => {
    const page2 = await newPage({ ctx: page.context(), who: 'folder-2' })
    await goBoard(page2, hash, '', [c1])
    await page2.locator(`${item(c1)} [data-folder-list]`).waitFor()
    await page.bringToFront()
    await fit(hash, c1)
    await dotMenu(c1, 's2.sh', 'copy')
    check('다른 탭에도 붙여넣기 버튼', await waitFor(async () => (await page2.locator(`${item(c1)} [data-tool=paste]`).count()) === 1))
    await page2.close()
    await card(c1).locator('[data-tool=clear-clip]').click()

    await patchCard(c1, { w: 240, h: 300 })
    await fit(hash, c1)
    await dotMenu(c1, 's2.sh', 'copy')
    const hs = card(c1).locator('[data-hscroll]')
    const before = await waitFor(async () => {
      const v = await hs.evaluate((e) => ({ left: e.scrollLeft, over: e.scrollWidth - e.clientWidth, mask: getComputedStyle(e).maskImage }))
      return v.over > 0 ? v : false
    }, 3000)
    check('좁은 줄: 도구 묶음이 넘침', !!before, before)
    const hb = await hs.boundingBox()
    const itemBefore = await card(c1).boundingBox()
    // WP: 휠이 카드 안으로 가려면 고른 카드여야 함 — 위의 ⋮ 메뉴 '복사'가 몸통 누름이라 이미 골라짐
    check('(WP 준비) 좁은 카드가 골라져 있음(몸통의 ⋮ 누름)', (await page.locator(`${item(c1)}[data-board-sel]`).count()) === 1)
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
    await page.mouse.wheel(0, 200)
    const left = await waitFor(async () => (await hs.evaluate((e) => e.scrollLeft)) > (before?.left ?? 0), 3000)
    const itemAfter = await card(c1).boundingBox()
    check('좁은 줄: 세로 휠 = 가로 스크롤(탁자는 안 움직임)', left && itemBefore.width === itemAfter.width && itemBefore.x === itemAfter.x && itemBefore.y === itemAfter.y, { before, scrollLeft: await hs.evaluate((e) => e.scrollLeft), itemBefore, itemAfter })
    check('좁은 줄: 넘친 쪽 흐림', !!before && before.mask !== 'none', before)
    const inCard = async (loc) => {
      const a = await loc.boundingBox(), b = await card(c1).boundingBox()
      return !!a && a.x >= b.x - 1 && a.x + a.width <= b.x + b.width + 1
    }
    check('좁은 줄: 새로 버튼은 늘 카드 안', await inCard(card(c1).locator('[data-tool=new]')))
    await cell(c1, 's2.sh').click({ modifiers: ['Control'] })
    const sb = card(c1).locator('[data-sel-bar]')
    await sb.waitFor()
    await look(page, 'folder-narrow-selection')
    check('좁은 카드 선택 묶음 = 아이콘, 해제까지 카드 안', await waitFor(async () => (await inCard(sb.locator('[data-act=done]'))) && (await inCard(sb.locator('[data-sel-count]'))) && (await sb.innerText()).trim() === '1개', 3000), await sb.innerText())
    await sb.locator('[data-act=done]').click()
    await card(c1).locator('[data-tool=clear-clip]').click()
  })

  // ===== extra: 따로 만든 자료 =====
  const X = (await mk('FOLDER', 'fd-X', { dev: MAIN }))
  nodes.push(X)
  const Y = await mk('FOLDER', 'fd-Y', { parent: X })
  await mk('SCRIPT', 'run.sh', { parent: X, content: '#!/bin/sh\necho x; sleep 25\n' })
  const h1 = await newBoard('f4-folder-x'), h2 = await newBoard('f4-folder-2')
  hashes.push(h1, h2)
  const x1 = (await openCard(h1, { kind: 'folder', nodeId: X })).id
  const x2 = (await openCard(h2, { kind: 'folder', nodeId: X })).id

  await step('다른 탁자의 실행 칩', async () => {
    await fit(h2, x2)
    await cell(x2, 'run.sh').locator('[data-act=exec]').click()
    const term = await waitFor(async () => (await cardsOf(h2)).find((c) => c.kind === 'terminal'), 15000)
    check('탁자 2에서 실행', !!term)
    await fit(h1, x1)
    const badge = cell(x1, 'run.sh').locator('[data-runs]')
    check('탁자 1의 같은 스크립트에도 실행 칩', await waitFor(async () => (await badge.getAttribute('data-runs')) === '1'))
    await badge.click()
    const list = page.locator('[data-run-list]')
    check('팝업에 다른 탁자 이름', await waitFor(async () => (await list.innerText()).includes('f4-folder-2')), await list.innerText().catch(() => ''))
    await list.locator('[data-run]').first().click()
    check('줄 누름 = 그 탁자로 이동', await waitFor(async () => page.url().includes(`/b/${h2}`)), page.url())
    check('그 터미널 카드가 있음', await waitFor(async () => (await card(term.id).count()) === 1))
  })

  await step('장비 라벨·칸 메뉴·누름', async () => {
    await must('PATCH', `/nodes/${Y}`, { name: { valid: false }, parentId: { valid: false }, content: { valid: false }, deviceKey: { valid: true, value: MAIN } })
    await fit(h1, x1)
    const lbl = cell(x1, 'fd-Y').locator(`[data-device-lbl="${MAIN}"]`)
    check('칸 왼쪽 장비 라벨 + 접속 수', await waitFor(async () => (await lbl.innerText()).replace(/\s+/g, '') === `${MAIN}1`), await lbl.innerText().catch(() => ''))
    check('라벨 툴팁 = 접속·끊김 수', ((await lbl.getAttribute('title')) ?? '').includes('접속 1 · 끊김 0'), await lbl.getAttribute('title'))
    await lbl.locator('[data-dg-lbl]').click()
    const dlg = page.locator('[data-dialog=device]')
    check('라벨 누름 = 장비 지정 창', await waitFor(async () => (await dlg.locator('input').inputValue()) === MAIN))
    await dlg.locator('[data-dialog-btn=cancel]').click()
    await sleep(300)
    check('창을 닫아도 폴더 안으로 안 들어감', (await crumbs(x1)) === '기본/fd-X', await crumbs(x1))

    await dotMenu(x1, 'fd-Y', null)
    const row = page.locator('[role=menu] [data-row-info]')
    await row.waitFor()
    const text = await row.innerText()
    check('칸 메뉴 정보 = 종류·장비', text.includes('폴더') && text.includes(`${MAIN} · 접속 1 / 1`), text)
    await page.mouse.click(20, 600) // 메뉴 바깥
    await waitFor(async () => (await page.locator('[role=menu]').count()) === 0)
    await sleep(300)
    check('메뉴 바깥 누름이 칸을 고르지 않음', (await card(x1).locator('[data-dir-cell][data-focused]').count()) === 0)
    await cell(x1, 'fd-Y').locator('.dg-box > span[title]').click()
    check('한 번 누름 = 고름', await waitFor(async () => (await card(x1).locator('[data-dir-cell][data-focused]').count()) === 1))
    const list = await card(x1).locator('[data-folder-list]').boundingBox()
    await page.mouse.click(list.x + 12, list.y + list.height - 12)
    check('빈 곳 누름 = 고름 해제', await waitFor(async () => (await card(x1).locator('[data-dir-cell][data-focused]').count()) === 0))
  })

  await step('터치 길게 누르기 = 선택', async () => {
    const tp = await newPage({ touch: true, who: 'folder-touch' })
    // 처음 화면 = 기준 배율(기본 50%) 상한 맞춤. 이 배율에선 Chrome 터치 보정이 이름 누름을 옆 장비 라벨로 옮김(BZP3) -> 그래도 칸 누름이어야 함
    await goBoard(tp, h1, '', [x1])
    console.log(`NOTE  [folder] 터치 창 처음 배율 ${await tp.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('[data-board-world]')).transform).a)}`)
    const target = tp.locator(`${item(x1)} [data-node-id="${Y}"]`)
    await target.waitFor()
    await tapSelect(tp, x1, { touch: true }) // TF: 안 고른 카드의 길게 누르기는 0.4초에 고르고 0.5초 더 -> 먼저 골라 두고 칸 동작만 봄
    const touch = await touchOf(tp)
    // 이름 자리를 누름 — 칸 가운데는 장비 라벨(누르면 장비 지정 창)이 덮고 있음
    await touch.start(await center(target.locator('.dg-box > span[title]')))
    await sleep(700)
    await touch.end()
    const sel = tp.locator(`${item(x1)} [data-sel-bar]`)
    check('터치 길게 눌렀다 뗌 = 선택 1개(뒤따르는 click은 무시)', await waitFor(async () => (await sel.innerText()).includes('1개'), 3000), await sel.innerText().catch(() => ''))
    await sleep(400)
    check('선택만 되고 폴더로 안 들어감', (await tp.locator(`${item(x1)} [data-crumbs]`).innerText()).replace(/\s+/g, '') === '기본/fd-X')
    check('BZP3 길게 누른 뒤 장비 지정 창 안 열림', (await tp.locator('[role=dialog]').count()) === 0)
    await touch.start(await center(target.locator('.dg-box > span[title]')))
    await sleep(80)
    await touch.end()
    await sleep(400)
    const selText = await sel.innerText().catch(() => '')
    check('BZP3 선택 모드에서 이름 짧게 누름 = 체크 풂(장비 지정 창 안 열림)', (await tp.locator('[role=dialog]').count()) === 0 && !selText.includes('1개'), { dialogs: await tp.locator('[role=dialog]').count(), sel: selText })
    await tp.close()
    await page.bringToFront()
  })

  await step('다른 카드로 붙여넣기·바깥 변경 반영·1개 삭제', async () => {
    const root = (await openCard(h1, { kind: 'folder' })).id
    await fit(h1, root)
    await dotMenu(x1, 'fd-Y', 'cut')
    await card(root).locator('[data-tool=paste]').click()
    check('다른 카드(루트)에 붙여넣기 = 옮김', await waitFor(async () => (await cell(root, 'fd-Y').count()) === 1 && (await cell(x1, 'fd-Y').count()) === 0))
    nodes.push(Y)
    await fit(h1, root)
    await cell(root, 'fd-Y').locator('.dg-box > span[title]').dblclick()
    check('옮긴 폴더의 경로 = 새 자리', await waitFor(async () => (await crumbs(root)) === '기본/fd-Y'), await crumbs(root))
    await must('PATCH', `/nodes/${Y}`, { name: { valid: true, value: 'fd-Y2' }, parentId: { valid: false }, content: { valid: false }, deviceKey: { valid: false } })
    check('다른 곳에서 이름을 바꾸면 경로·제목 갱신', await waitFor(async () => (await crumbs(root)) === '기본/fd-Y2' && (await title(root)).includes('fd-Y2')), await crumbs(root))
    await card(root).locator('[data-nav=back]').click()
    await waitFor(async () => (await crumbs(root)) === '기본')
    await dotMenu(root, 'fd-Y2', 'remove')
    check('1개 삭제 창에 이름', await waitFor(async () => (await app.innerText()).includes("'fd-Y2' 삭제")), await app.innerText().catch(() => ''))
    await app.locator('[data-dialog-btn=ok]').click()
    check('1개 삭제', await waitFor(async () => (await cell(root, 'fd-Y2').count()) === 0))
    await api('DELETE', `/cards/${root}`)
  })

  // 단계: 서버 응답의 card.level만 바꿔 화면이 감추고 막는지(서버 판정은 그대로)
  await step('단계별 감춤', async () => {
    await mk('FOLDER', 'fd-Z', { parent: X })
    await must('POST', `/cards/${x1}/go`, { nodeId: (await kids(X)).find((n) => n.name === 'fd-Z').id })
    await must('POST', `/cards/${x1}/go`, { step: 'back' })
    for (const level of [10, 20]) {
      await page.route(`**/api/boards/${h1}`, async (route) => {
        const res = await route.fetch()
        const body = await res.json()
        body.cards = body.cards.map((c) => (c.kind === 'folder' ? { ...c, level, rootNodeId: X } : c))
        await route.fulfill({ response: res, json: body })
      })
      await fit(h1, x1)
      await cell(x1, 'run.sh').waitFor()
      const view = level === 10
      check(
        `단계 ${level}: "기본" 조각 없음, 새로 없음, 장비 칩 = 라벨`,
        (await crumbs(x1)) === 'fd-X' && (await card(x1).locator('[data-tool=new]').count()) === 0 && (await card(x1).locator('button[data-tool=device]').count()) === 0 && (await card(x1).locator('[data-tool=device]').count()) === 1,
        await crumbs(x1),
      )
      check(`단계 ${level}: 실행·새 카드 ${view ? '비활성' : '가능'}`, (await cell(x1, 'run.sh').locator('[data-act=exec]').isDisabled()) === view && (await cell(x1, 'fd-Z').locator('[data-act=open-card]').isDisabled()) === view)
      check(`단계 ${level}: 앞으로 ${view ? '비활성' : '가능'}`, (await card(x1).locator('[data-nav=fwd]').isDisabled()) === view)
      await card(x1).locator('[data-card-title]').click()
      const list = await card(x1).locator('[data-folder-list]').boundingBox()
      await page.mouse.click(list.x + 12, list.y + list.height - 12) // 카드를 고름
      await page.keyboard.press('Control+l')
      await sleep(300)
      check(`단계 ${level}: 경로 직접 입력 ${view ? '못 함' : '됨'}`, (await card(x1).locator('[data-path-input]').count()) === (view ? 0 : 1))
      if (!view) await card(x1).locator('[data-path-input] input').press('Escape')
      await dotMenu(x1, 'run.sh', null)
      await page.locator('[role=menu]').waitFor()
      const off = await page.locator('[role=menu] [aria-disabled=true]').evaluateAll((els) => els.map((e) => e.getAttribute('data-act')))
      check(`단계 ${level}: 바꾸는 메뉴 비활성${view ? '(+ 프리셋 골라 실행…)' : ''}`, off.join() === (view ? 'execPreset,vi,cut,rename,remove' : 'vi,cut,rename,remove'), off.join())
      await menuItem('edit').click()
      const ed = page.locator('[data-dialog=edit]')
      await waitFor(async () => (await ed.locator('textarea').inputValue()).includes('echo'))
      check(`단계 ${level}: 내용 = 읽기만`, (await ed.locator('textarea').getAttribute('readonly')) !== null && (await ed.locator('[data-dialog-btn=save]').count()) === 0)
      await ed.locator('[data-dialog-btn=close]').click()
      await ed.waitFor({ state: 'detached' })
      await cell(x1, 'fd-Z').locator('.dg-box > span[title]').dblclick()
      await sleep(900)
      const after = await crumbs(x1)
      check(`단계 ${level}: 두 번 눌러 ${view ? '못 들어감' : '들어감'}`, view ? after === 'fd-X' : after.endsWith('fd-X/fd-Z'), after)
      if (!view) await must('POST', `/cards/${x1}/go`, { step: 'back' })
      await page.unroute(`**/api/boards/${h1}`)
    }
  })

  await cleanup(hashes, nodes)
}
