// F4 시험 묶음 device: 장비 디렉토리 카드(F4-3(장비 카드)) — 칸 f4-device의 run 스크립트를 격리 환경으로 옮김
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { MAIN } from './f4-env.mjs'
import {
  T, allow, api, cardsOf, check, cleanup, countKind, dropTerms, goBoard, info, item, look, mk, must, newBoard, newPage, openCard, parkRoot, patchCard, sleep,
  step, waitFor,
} from './f4-lib.mjs'

export async function gDevice() {
  // 일부러 낸 실패: 없는 폴더·끊김 흉내(409)·못 쓰는 폴더에 올리기·중단한 전송의 남은 조각
  allow(/status of (400|403|404|409|410|502)/)
  allow(/net::ERR_FAILED|net::ERR_ABORTED/)
  const WORK = T.fx.work, UP = T.fx.up
  const hashes = [], nodes = []
  const nodeId = await mk('FOLDER', 'dv-시험', { dev: MAIN })
  nodes.push(nodeId)
  const hash = await newBoard('f4-device')
  hashes.push(hash)
  await parkRoot(hash, -460, 0)
  const cardA = (await openCard(hash, { kind: 'device', nodeId, instance: T.inst, path: WORK }, { x: 0, y: 0, w: 720, h: 512 })).id
  let cardB

  const page = await newPage({ who: 'device' })
  // 머리 띠 (150,16) 누름 등 100% 배치 기준 좌표 -> 처음 맞춤 상한 = 기준 배율(BZ, 기본 50%)을 100으로(이 묶음의 주제는 장비 카드 동작)
  await page.context().addInitScript(() => localStorage.setItem('nexus.user.settings.baseZoomPc', '100'))
  const A = page.locator(item(cardA))
  const B = () => page.locator(item(cardB))
  const cell = (card, path) => card.locator(`[data-entry-path="${path}"]`)
  const w = (name) => join(WORK, name)
  const cur = async (card) => (await card.locator('[data-crumbs] [data-cur]').first().innerText()).trim()
  const app = page.locator('[data-app-dialog]')
  const open = async (pg = page) => {
    await goBoard(pg, hash, '', [cardA])
    await pg.locator(item(cardA)).locator('[data-dir-cell], [data-list-empty], [data-list-error]').first().waitFor()
  }
  const goPath = async (card, path) => {
    await must('POST', `/cards/${card}/go`, { path })
    await sleep(300)
  }
  const download = async (act) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), act()])
    return d
  }

  await step('목록·경로 줄', async () => {
    await open()
    check('F4 장비 카드: data-device-list + 칸', (await A.locator('[data-device-list]').count()) === 1 && (await A.locator('[data-dir-cell]').count()) > 5)
    check('접속 점 on', await waitFor(async () => (await A.locator('[data-online="1"]').count()) === 1))
    check('머리 띠 ⋮ 메뉴(주인)', (await A.locator('[data-card-head] [data-act=menu]').count()) === 1)
    await look(page, 'device-list')
    const box = await A.locator('[data-crumbs]').boundingBox()
    await page.mouse.click(box.x + box.width + 8, box.y + box.height / 2)
    check('경로 줄 빈 곳 누름 = 직접 입력', await waitFor(async () => (await A.locator('[data-path-input]').count()) === 1))
    await A.locator('[data-path-input] input').press('Escape')
    check('Esc = 직접 입력 닫기', await waitFor(async () => (await A.locator('[data-path-input]').count()) === 0))
  })

  await step('직접 입력·제안', async () => {
    await A.locator('[data-card-head]').click({ position: { x: 150, y: 16 } })
    await page.keyboard.press('Control+l')
    const input = A.locator('[data-path-input] input')
    await input.waitFor()
    await input.fill(`${T.fx.root}/wo`)
    check('Ctrl+L 입력칸 + 자동완성 후보', await waitFor(async () => (await page.locator('[data-path-cand="work"]').count()) === 1))
    await input.press('Tab')
    check('Tab 완성 = 구분자까지', await waitFor(async () => (await input.inputValue()) === `${WORK}/`), await input.inputValue())
    await goPath(cardA, w('sub'))
    await input.press('Enter')
    check('직접 입력 Enter로 이동', await waitFor(async () => (await cell(A, w('hello.txt')).count()) === 1 && (await cur(A)) === 'work'), await cur(A).catch(() => ''))
    await A.locator('[data-card-head]').click({ position: { x: 150, y: 16 } })
    await page.keyboard.press('Control+l')
    await A.locator('[data-path-input] input').fill(w('nope'))
    await A.locator('[data-path-input] input').press('Enter')
    await sleep(900)
    check('없는 경로 = 입력칸에 남음', (await A.locator('[data-path-input]').count()) === 1)
    await A.locator('[data-path-input] input').press('Escape')
  })

  await step('칸 종류', async () => {
    const kind = (n) => cell(A, w(n)).getAttribute('data-entry-kind')
    check('종류 속성 dir/file/link', (await kind('sub')) === 'dir' && (await kind('hello.txt')) === 'file' && (await kind('linkdir')) === 'link' && (await kind('broken')) === 'link')
    check('실행 파일 표시 + 실행 버튼', (await cell(A, w('run.sh')).getAttribute('data-exec')) !== null && (await cell(A, w('run.sh')).locator('[data-act=exec]').count()) === 1)
    check('끊긴 링크 라벨', (await cell(A, w('broken')).innerText()).includes('끊김'))
    check('링크 라벨', (await cell(A, w('linkfile')).innerText()).includes('링크'))
  })

  await step('고름·들어가기·뒤로', async () => {
    await cell(A, w('sub')).click()
    await sleep(500)
    check('한 번 누름 = 고름만', (await cell(A, w('sub')).getAttribute('data-focused')) !== null && (await cur(A)) === 'work')
    await cell(A, w('sub')).dblclick()
    await cell(A, w('sub/inner.txt')).waitFor()
    check('두 번 누름 = 들어감', (await cur(A)) === 'sub')
    await A.locator('[data-nav=back]').click()
    await cell(A, w('hello.txt')).waitFor()
    check('뒤로', (await cur(A)) === 'work')
    await A.locator('[data-nav=fwd]').click()
    await cell(A, w('sub/inner.txt')).waitFor()
    check('앞으로', (await cur(A)) === 'sub')
    await A.locator('[data-crumbs] button[title="work"]').click()
    await cell(A, w('hello.txt')).waitFor()
    check('경로 조각 누름', (await cur(A)) === 'work')
    await cell(A, w('linkdir')).dblclick()
    await cell(A, w('linkdir/inner.txt')).waitFor()
    check('링크 폴더 = 링크 경로로 들어감', (await cur(A)) === 'linkdir')
    await A.locator('[data-nav=back]').click()
    await cell(A, w('hello.txt')).waitFor()
  })

  await step('칸 메뉴·선택·내려받기', async () => {
    await cell(A, w('linkfile')).click({ button: 'right' })
    const row = page.locator('[data-row-info]')
    await row.waitFor()
    const text = await row.innerText()
    check('우클릭 메뉴 + 정보 칸(원본)', text.includes('링크 → 파일') && text.includes(w('hello.txt')), text)
    await page.locator('[role=menu] [data-act=goto]').click()
    await sleep(800)
    check('원본 위치로 = 같은 폴더면 그대로', (await cur(A)) === 'work')
    await cell(A, w('sub')).locator('[data-row-menu]').click()
    await page.locator('[role=menu] [data-act=select]').click()
    check('⋮ 선택 -> 선택 묶음 1개', await waitFor(async () => (await A.locator('[data-sel-bar]').innerText()).includes('1개')))
    check('메뉴 누름이 칸 누름으로 새지 않음', (await A.locator('[data-dir-cell][data-focused]').count()) === 0 && (await A.locator('[data-dir-cell][data-checked]').count()) === 1)
    await cell(A, w('hello.txt')).click()
    check('선택 모드 = 누르면 체크', await waitFor(async () => (await A.locator('[data-sel-bar]').innerText()).includes('2개')))
    await look(page, 'device-selection')
    const zip = await download(() => A.locator('[data-tool=download]').click())
    check('여러 개 내려받기 = zip', /\.zip$/.test(zip.suggestedFilename()), zip.suggestedFilename())
    check('내려받은 뒤 선택 해제', await waitFor(async () => (await A.locator('[data-sel-bar]').count()) === 0))
    await cell(A, w('pic.png')).click({ modifiers: ['Control'] })
    check('Ctrl+누름 = 선택', await waitFor(async () => (await A.locator('[data-sel-bar]').count()) === 1))
    await A.locator('[data-tool=clear]').click()
    check('선택 해제 버튼', await waitFor(async () => (await A.locator('[data-sel-bar]').count()) === 0))
    await cell(A, w('hello.txt')).locator('[data-row-menu]').click()
    const one = await download(() => page.locator('[role=menu] [data-act=download]').click())
    check('칸 메뉴로 파일 하나 내려받기', one.suggestedFilename() === 'hello.txt', one.suggestedFilename())
    check('내려받은 내용 일치', readFileSync(await one.path(), 'utf8') === 'hello from f4-device\n')
    check('아래 줄 전송 알약 보임', (await page.locator('[data-transfer-pill]').count()) === 1)
  })

  await step('올리기', async () => {
    check('시작 전엔 up1.txt 없음', (await cell(A, w('up1.txt')).count()) === 0)
    await A.locator('[data-upload-input]').setInputFiles(join(UP, 'up1.txt'))
    check('올리기 -> 목록 다시 읽음', await waitFor(async () => (await cell(A, w('up1.txt')).count()) === 1, 15000))
    await A.locator('[data-upload-input]').setInputFiles(join(UP, 'up1.txt'))
    const dlg = app.locator('[role=dialog]')
    await dlg.waitFor()
    check('겹침 확인 창', (await dlg.innerText()).includes('이미 있는 파일 1개'), await dlg.innerText())
    await page.locator('[data-dialog-btn=overwrite]').click()
    await sleep(2000)
    check('덮어쓰기 뒤 오류 창 없음', (await app.locator('[role=dialog]').count()) === 0, await app.innerText().catch(() => ''))
    check('덮어쓴 파일 내용', readFileSync(w('up1.txt'), 'utf8') === 'upload one\n')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), A.locator('[data-tool=upload]').click()])
    check('올리기 버튼 = 파일 고르기(여러 개)', chooser.isMultiple())
  })

  await step('OS 파일 끌어 놓기', async () => {
    const dt = await page.evaluateHandle(() => {
      const d = new DataTransfer()
      d.items.add(new File(['dropped\n'], 'f4-drop.txt'))
      return d
    })
    const list = A.locator('[data-device-list]')
    await list.dispatchEvent('dragenter', { dataTransfer: dt })
    await list.dispatchEvent('dragover', { dataTransfer: dt })
    check('끌어 올 때 점선 표시', await waitFor(async () => (await A.locator('[data-drop]').count()) === 1, 2000))
    await list.dispatchEvent('drop', { dataTransfer: dt })
    check('OS 파일 놓기 -> 올라감', await waitFor(async () => (await cell(A, w('f4-drop.txt')).count()) === 1 && readFileSync(w('f4-drop.txt'), 'utf8') === 'dropped\n', 15000))
    check('놓은 뒤 점선 없음', await waitFor(async () => (await A.locator('[data-drop]').count()) === 0, 2000))
  })

  await step('전송 줄·중단', async () => {
    rmSync(w('big.bin'), { force: true })
    await page.route('**/api/transfers/*/data*', async (route) => {
      if (route.request().method() === 'PUT') await sleep(600)
      await route.continue().catch(() => {})
    })
    await A.locator('[data-upload-input]').setInputFiles(join(UP, 'big.bin'))
    const row = A.locator('[data-card-transfers] [data-transfer-state=running]')
    await row.waitFor()
    check('카드 아래 진행 줄(올리는 중 n%)', await waitFor(async () => /올리는 중 [1-9]\d*%/.test(await row.innerText()), 8000), await row.innerText().catch(() => ''))
    check('알약 진행 1', (await page.locator('[data-transfer-running="1"]').count()) === 1)
    await look(page, 'device-progress')
    await page.locator('[data-transfer-pill]').click()
    const all = page.locator('[data-transfer-list]')
    await all.waitFor()
    await look(page, 'device-transfer-list')
    await all.locator('[data-act=abort]').first().click()
    check('중단 -> 카드 진행 줄 사라짐', await waitFor(async () => (await A.locator('[data-card-transfers]').count()) === 0))
    check('중단된 것은 전체 목록에 남음', await waitFor(async () => (await all.locator('[data-transfer-state=aborted]').count()) >= 1))
    await page.keyboard.press('Escape')
    await sleep(800)
    await page.unroute('**/api/transfers/*/data*')
    check('중단한 파일은 안 생김', !existsSync(w('big.bin')))
  })

  await step('올리기 실패', async () => {
    await goPath(cardA, w('ro'))
    check('빈 폴더 = "비어 있음"', await waitFor(async () => (await A.locator('[data-list-empty]').count()) === 1))
    await A.locator('[data-upload-input]').setInputFiles(join(UP, 'up1.txt'))
    const row = A.locator('[data-card-transfers] [data-transfer-state=failed]').filter({ hasText: 'up1.txt' })
    check('올리기 실패 = 카드 진행 줄에 실패', await waitFor(async () => (await row.innerText()).includes('실패'), 15000), await A.locator('[data-card-transfers]').innerText().catch(() => ''))
    check('알약 실패 표시', await waitFor(async () => (await page.locator('[data-transfer-failed]').count()) === 1))
    if (await waitFor(async () => (await app.locator('[data-dialog-btn=ok]').count()) === 1, 3000)) await app.locator('[data-dialog-btn=ok]').click()
    await goPath(cardA, WORK)
  })

  // TP1(전송 버튼 겹침): 폭 600 이상 = 계정 알약 안 맨 왼쪽 칸, 미만 = 계정 알약 바로 위 작은 알약. 가장 넓은 모양(진행 1 + 실패 1)으로 잼
  await step('전송 알약 자리(폭별)', async () => {
    rmSync(w('big.bin'), { force: true })
    let release
    const held = new Promise((r) => (release = r))
    await page.route('**/api/transfers/*/data*', async (route) => {
      if (route.request().method() === 'PUT') await held
      await route.continue().catch(() => {})
    })
    await A.locator('[data-upload-input]').setInputFiles(join(UP, 'big.bin'))
    await A.locator('[data-card-transfers] [data-transfer-state=running]').waitFor()
    const boxes = (pg) =>
      pg.evaluate(() => {
        const box = (e) => {
          const r = e?.getBoundingClientRect()
          return r ? { x: Math.round(r.x), y: Math.round(r.y), r: Math.round(r.right), b: Math.round(r.bottom) } : null
        }
        const q = (s) => document.querySelector(s)
        const onTop = (e, s) => {
          const r = e?.getBoundingClientRect()
          return !!r && !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(s)
        }
        const pill = q('[data-transfer-pill]')
        return {
          pill: box(pill), acct: box(q('[data-corner-pill="r"]')), left: box(q('[data-corner-pill="l"]')), mid: box(q('[data-cam-pill]') ?? q('[data-desk-tools] [data-cam-toggle]')?.closest('[data-board-ui]')),
          panel: box(q('[data-spot-panel]')), inAcct: !!pill?.closest('[data-corner-pill="r"]'), onTop: onTop(pill, '[data-transfer-pill]'), toggleTop: onTop(q('[data-desk-tools] [data-cam-toggle]'), '[data-cam-toggle]'),
          W: innerWidth, H: innerHeight,
        }
      })
    const hit = (a, b) => !!a && !!b && a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b
    // 폰 폭의 계정 알약은 전송 칸을 안 품음 -> 가운데 알약과의 겹침은 전송과 무관(360 이동 모드 6px = TP1 전부터)이라 참고로만
    const apart = (name, m) => {
      check(`${name}: 전송 알약이 가운데 알약과 안 겹침`, !!m.mid && !!m.pill && !hit(m.pill, m.mid), m)
      if (m.inAcct) check(`${name}: 전송 칸을 품은 계정 알약이 가운데 알약과 안 겹침`, !hit(m.acct, m.mid), m)
      else if (hit(m.acct, m.mid)) info(`${name}: (전송과 무관) 계정 알약이 가운데 알약과 ${m.mid.r - m.acct.x}px 겹침`)
      check(`${name}: 계정 알약·전송 알약이 왼쪽 알약과 안 겹치고 화면 안`, !hit(m.acct, m.left) && !hit(m.pill, m.left) && m.pill?.x >= 0 && m.pill.r <= m.W && m.pill.b <= m.H && m.acct.r <= m.W, m)
    }
    try {
      for (const [width, height, checked] of [[900, 900, true], [704, 933, true], [412, 900, true], [390, 844, true], [360, 780, true], [600, 900, false]]) {
        const pg = await newPage({ who: `device-pill-${width}`, viewport: { width, height }, touch: true })
        await goBoard(pg, hash, '', [])
        await waitFor(async () => (await pg.locator('[data-transfer-running="1"]').count()) === 1 && (await pg.locator('[data-transfer-failed="1"]').count()) === 1, 8000)
        await sleep(300)
        const m = await boxes(pg)
        await look(pg, `device-pill-${width}`)
        if (!checked) {
          info(`참고 폭 ${width}: 전송·가운데 겹침 ${hit(m.pill, m.mid)}, 계정·가운데 겹침 ${hit(m.acct, m.mid)}, 가운데 오른쪽 끝 ${m.mid?.r} · 계정 왼쪽 끝 ${m.acct?.x}`)
        } else {
          const name = `폭 ${width}`
          check(`${name}: 전송 알약 진행 1 · 실패 1`, (await pg.locator('[data-transfer-pill] [data-transfer-running="1"]').count()) === 1 && (await pg.locator('[data-transfer-pill] [data-transfer-failed="1"]').count()) === 1, await pg.locator('[data-transfer-pill]').innerText().catch(() => ''))
          if (width >= 600) check(`${name}: 계정 알약 안 맨 왼쪽 칸`, m.inAcct && !!m.pill && m.pill.x - m.acct.x <= 2 && m.pill.r < m.acct.r && m.pill.y >= m.acct.y && m.pill.b <= m.acct.b, m)
          else check(`${name}: 계정 알약 바로 위(안에 있지 않음)`, !m.inAcct && !!m.pill && m.pill.b <= m.acct.y && m.acct.y - m.pill.b <= 12 && !hit(m.pill, m.acct), m)
          check(`${name}: 전송 알약 위를 덮는 것 없음`, m.onTop, m)
          apart(name, m)
          await pg.locator('[data-transfer-pill]').tap()
          const list = pg.locator('[data-transfer-list]')
          const opened = await list.waitFor({ timeout: 4000 }).then(() => true, () => false)
          await sleep(400)
          const lb = opened ? await list.boundingBox() : null
          check(`${name}: 누르면 목록이 열림(진행·실패 줄, 화면 안)`, opened && (await list.locator('[data-transfer-state=running]').count()) === 1 && (await list.locator('[data-transfer-state=failed]').count()) >= 1 && lb.x >= 0 && lb.x + lb.width <= width && lb.y >= 0 && lb.y + lb.height <= height, { opened, lb })
          await look(pg, `device-pill-${width}-list`)
          await pg.keyboard.press('Escape')
          await list.waitFor({ state: 'detached', timeout: 4000 }).catch(() => {})
        }
        // 이동 모드의 가운데 알약은 더 넓고 위치 판이 함께 뜸. 폭 900 미만은 이동·선택 모드 동안 전송 알약을 숨김(TP2)
        await pg.locator('[data-desk-tools] [data-cam-toggle]').tap()
        await pg.locator('[data-cam-pill]').waitFor()
        await sleep(400)
        const c = await boxes(pg)
        await look(pg, `device-pill-${width}-cam`)
        if (checked) {
          check(`폭 ${width} 이동 모드: 끝내기 단추 가운데를 덮는 것 없음`, c.toggleTop, c)
          if (width >= 900) {
            apart(`폭 ${width} 이동 모드`, c)
            check(`폭 ${width} 이동 모드: 전송 알약이 위치 판을 안 가림`, !!c.panel && !hit(c.pill, c.panel), c)
          } else check(`폭 ${width} 이동 모드: 전송 알약 숨음(TP2), 위치 판 보임`, !c.pill && !!c.panel, c)
          await pg.locator('[data-desk-tools] [data-cam-toggle]').tap()
          await pg.locator('[data-cam-pill]').waitFor({ state: 'detached' })
          const back = await waitFor(async () => (await pg.locator('[data-transfer-pill] [data-transfer-running="1"]').count()) === 1, 4000)
          check(`폭 ${width} 이동 모드 끝: 전송 알약 다시 보임`, !!back)
          // 선택 모드 = 왼쪽 Ctrl 길게(0.8초)
          await pg.keyboard.down('Control')
          await sleep(1100)
          await pg.keyboard.up('Control')
          await pg.locator('[data-sel-pill]').waitFor()
          await sleep(400)
          const s = await boxes(pg)
          check(`폭 ${width} 선택 모드: 전송 알약 ${width >= 900 ? '그대로' : '숨음(TP2)'}`, !!s.pill === width >= 900, s)
        } else info(`참고 폭 ${width} 이동 모드: 전송·가운데 겹침 ${hit(c.pill, c.mid)}, 계정·가운데 겹침 ${hit(c.acct, c.mid)}(가운데 오른쪽 끝 ${c.mid?.r} · 계정 왼쪽 끝 ${c.acct?.x}), 끝내기 단추를 누를 수 있음 ${c.toggleTop}`)
        await pg.context().close()
      }
    } finally {
      const left = await api('GET', '/transfers')
      for (const t of left.body ?? []) if (t.state === 'running') await api('DELETE', `/transfers/${t.id}`)
      release()
      check('(정리) 붙잡은 올리기 중단', await waitFor(async () => (await A.locator('[data-card-transfers] [data-transfer-state=running]').count()) === 0, 8000))
      await page.unrouteAll({ behavior: 'ignoreErrors' })
    }
  })

  await step('다른 장비 카드로 보내기', async () => {
    cardB = (await openCard(hash, { kind: 'device', nodeId, instance: T.inst, path: w('dest') }, { x: 736, y: 0, w: 448, h: 512 })).id
    await open()
    await B().locator('[data-list-empty]').waitFor()
    await cell(A, w('hello.txt')).click({ modifiers: ['Control'] })
    await cell(A, w('pic.png')).click()
    await A.locator('[data-tool=send]').click()
    const target = page.locator(`[data-send-target="${cardB}"]`)
    await target.waitFor()
    check('보내기 받을 곳 = 다른 장비 카드', (await target.innerText()).includes(w('dest')), await target.innerText())
    check('보내기 메뉴가 경로 입력을 열지 않음', (await A.locator('[data-path-input]').count()) === 0)
    await target.click()
    check('장비 사이 보내기 -> 받는 카드 다시 읽음', await waitFor(async () => (await cell(B(), w('dest/hello.txt')).count()) === 1 && (await cell(B(), w('dest/pic.png')).count()) === 1, 15000))
    check('보낸 뒤 선택 해제 + 경로 입력 안 열림', (await A.locator('[data-sel-bar]').count()) === 0 && (await A.locator('[data-path-input]').count()) === 0)
    await cell(A, w('hello.txt')).click({ modifiers: ['Control'] })
    await A.locator('[data-tool=send]').click()
    await target.waitFor()
    await page.mouse.click(5, 450)
    await sleep(500)
    check('보내기 메뉴 바깥 누름 = 닫기만', (await page.locator('[role=menu]').count()) === 0 && (await A.locator('[data-path-input]').count()) === 0)
    await A.locator('[data-tool=clear]').click()
  })

  await step('이미지 두 번 누름', async () => {
    await cell(A, w('pic.png')).dblclick()
    check('이미지 두 번 누름 -> 이미지 카드', await waitFor(async () => (await countKind(hash, 'image')) === 1))
    await open()
    await cell(A, w('pic.png')).dblclick()
    await sleep(1500)
    check('같은 파일 다시 = 새로 안 엶(F4-Q3(같은 파일 카드))', (await countKind(hash, 'image')) === 1)
    const img = (await cardsOf(hash)).find((c) => c.kind === 'image')
    check('이미지 카드 부모 = 장비 카드', img?.parentId === cardA, img)
    if (img) await api('DELETE', `/cards/${img.id}`)
  })

  await step('실행·편집·셸', async () => {
    const terms = async () => (await cardsOf(hash)).filter((c) => c.kind === 'terminal')
    const waitTerm = () => waitFor(async () => ((await terms()).length ? terms() : false), 15000)
    await open()
    await cell(A, w('bin.dat')).dblclick()
    await app.locator('[role=dialog]').waitFor()
    check('바이너리 = 안내', (await app.innerText()).includes('바이너리 파일입니다'), await app.innerText())
    check('바이너리 = 터미널 안 열림', (await countKind(hash, 'terminal')) === 0)
    await page.locator('[data-dialog-btn=ok]').click()

    await open()
    await cell(A, w('hello.txt')).dblclick()
    let t = await waitTerm()
    check('텍스트 두 번 누름 = 편집기 터미널 카드', t && t.length === 1 && t[0].parentId === cardA, t)
    await dropTerms(hash)
    await open()
    await cell(A, w('run.sh')).locator('[data-act=exec]').click()
    t = await waitTerm()
    check('실행 버튼 -> 터미널 카드', t && t.length === 1, t)
    await dropTerms(hash)
    await open()
    await cell(A, w('run.sh')).dblclick()
    check('실행 파일 두 번 누름 -> 터미널 카드', await waitFor(async () => (await countKind(hash, 'terminal')) === 1, 15000))
    await dropTerms(hash)
    await open()
    await A.locator('[data-tool=shell]').click()
    t = await waitTerm()
    check('여기서 셸 -> 옆에 터미널 카드', t && t.length === 1 && t[0].parentId === cardA, t)
    const p = t && (await must('GET', '/processes')).find((x) => x.uid === t[0].processUid)
    check('셸 cwd = 보던 폴더', p?.cwd === WORK, p)
    await dropTerms(hash)
  })

  await step('새 파일', async () => {
    await open()
    await A.locator('[data-tool=new-file]').click()
    const dlg = page.locator('[data-dialog=new-file]')
    await dlg.locator('input').waitFor()
    await dlg.locator('input').fill('a/b')
    await dlg.locator('input').press('Enter')
    check('새 파일: 경로 든 이름 거름', await waitFor(async () => (await dlg.innerText()).includes('경로를 넣을 수 없습니다'), 3000), await dlg.innerText())
    await dlg.locator('input').fill('f4-new.txt')
    await dlg.locator('input').press('Enter')
    const t = await waitFor(async () => (await cardsOf(hash)).find((c) => c.kind === 'terminal'), 15000)
    check('새 파일 -> 편집기 터미널', !!t)
    const p = t && (await must('GET', '/processes')).find((x) => x.uid === t.processUid)
    check('편집 대상 = 보던 폴더의 새 이름', p?.args?.[0] === w('f4-new.txt'), p)
    await dropTerms(hash)
  })

  await step('머리 메뉴(F4-Q6(장비 카드 메뉴))', async () => {
    await open()
    await A.locator('[data-card-head] [data-act=menu]').click()
    await page.locator('[role=menu]').waitFor()
    const acts = await page.locator('[role=menu] [data-act]').evaluateAll((els) => els.map((e) => e.getAttribute('data-act')))
    check('메뉴 = 미등록 process만(supervisor 주소 변경 없음)', acts.join() === 'unregistered', acts)
    await page.locator('[role=menu] [data-act=unregistered]').click()
    const dlg = page.locator('[data-dialog=unregistered]')
    await dlg.locator('[role=dialog]').waitFor()
    await sleep(1000)
    check('미등록 process 창', (await dlg.innerText()).includes('미등록 process'))
    check('미등록 목록 읽기 오류 없음', (await dlg.locator('[data-unreg-error]').count()) === 0)
    await dlg.locator('[data-act=close-dialog]').click()
    check('창 닫기', await waitFor(async () => (await page.locator('[data-dialog=unregistered]').count()) === 0))
  })

  await step('긴 목록(이어 읽기)', async () => {
    await goPath(cardA, w('many'))
    await open()
    const more = A.locator('[data-list-more]')
    await more.waitFor()
    check('600개 중 500개 · 더 보기', (await more.innerText()).includes('600개 중 500개'), await more.innerText())
    await A.locator('[data-device-list]').evaluate((el) => {
      el.scrollTop = el.scrollHeight
    })
    check('끝 근처 스크롤 -> 다음 페이지(600칸)', await waitFor(async () => (await A.locator('[data-dir-cell]').count()) === 600, 10000), await A.locator('[data-dir-cell]').count())
    await A.locator('[data-nav=back]').click()
    await cell(A, w('hello.txt')).waitFor()
    check('폴더가 바뀌면 맨 위', await waitFor(async () => (await A.locator('[data-device-list]').evaluate((el) => el.scrollTop)) === 0, 3000))
  })

  await step('읽기 실패', async () => {
    const gone = w('gone')
    mkdirSync(gone, { recursive: true })
    await goPath(cardA, gone)
    await goBoard(page, hash, '', [cardA])
    await A.locator('[data-list-empty]').waitFor()
    rmSync(gone, { recursive: true })
    await A.locator('[data-nav=refresh]').click()
    const err = A.locator('[data-list-error]')
    await err.waitFor()
    check('없어진 폴더 = 오류 + 상위로·다시 시도', (await err.locator('[data-act=up]').count()) === 1 && (await err.locator('[data-act=retry]').count()) === 1, await err.innerText())
    check('읽기 실패면 올리기·셸 흐림', (await A.locator('[data-tool=upload]').isDisabled()) && (await A.locator('[data-tool=shell]').isDisabled()))
    await err.locator('[data-act=up]').click()
    check('상위로', await waitFor(async () => (await cell(A, w('hello.txt')).count()) === 1))
    await page.route(/\/dir\?/, (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: '접속 중인 인스턴스가 아닙니다' }) }))
    await A.locator('[data-nav=refresh]').click()
    await err.waitFor()
    check('409 = 접속 끊김 글, 상위로 없음', (await err.innerText()).includes('다시 접속하면 다시 읽습니다') && (await err.locator('[data-act=up]').count()) === 0, await err.innerText())
    await page.unroute(/\/dir\?/)
    await err.locator('[data-act=retry]').click()
    check('다시 시도', await waitFor(async () => (await cell(A, w('hello.txt')).count()) === 1))
  })

  // 끊김 -> 다시 접속: 실제 worker는 안 끄고 명부 응답과 목록 응답을 바꾼 뒤 DEVICE:CHANGE 신호를 넣는다
  await step('다시 접속하면 자동으로 다시 읽음', async () => {
    const rp = await newPage({ who: 'device-reconnect' })
    let offline = true, ws
    await rp.routeWebSocket(/\/api\/subscribe/, (route) => {
      ws = route
      route.connectToServer()
    })
    await rp.route('**/api/workers/instances*', async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      if (offline) body.forEach((i) => (i.online = false))
      await route.fulfill({ response: res, json: body })
    })
    await rp.route(/\/dir\?/, (route) => (offline ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: '접속 중인 인스턴스가 아닙니다' }) }) : route.continue()))
    await open(rp)
    const card = rp.locator(item(cardA))
    await card.locator('[data-list-error="409"]').waitFor()
    check('끊김: 접속 점 off + 셸·올리기 흐림', (await card.locator('[data-online="0"]').count()) === 1 && (await card.locator('[data-tool=shell]').isDisabled()) && (await card.locator('[data-tool=upload]').isDisabled()))
    offline = false
    ws.send(JSON.stringify({ k: 2, id: 0, t: 'DEVICE:CHANGE' }))
    check('다시 접속 -> 누르지 않아도 다시 읽음', await waitFor(async () => (await card.locator(`[data-entry-path="${w('hello.txt')}"]`).count()) === 1 && (await card.locator('[data-online="1"]').count()) === 1, 10000))
    await rp.close()
    await page.bringToFront()
  })

  await step('좁은 카드', async () => {
    await patchCard(cardA, { w: 240, h: 320 })
    await open()
    await cell(A, w('hello.txt')).click({ modifiers: ['Control'] })
    await A.locator('[data-sel-bar]').waitFor()
    await look(page, 'device-narrow')
    const edge = await waitFor(async () => {
      const box = await A.boundingBox(), up = await A.locator('[data-tool=upload]').boundingBox()
      const k = box.width / 240 // 탁자 배율
      return up.x + up.width <= box.x + box.width + 0.5 && box.x + box.width - (up.x + up.width) < 3 * k
    }, 3000)
    check('좁은 카드: 올리기가 카드 오른쪽 벽에 붙어 카드 안', edge, { box: await A.boundingBox(), up: await A.locator('[data-tool=upload]').boundingBox() })
    await A.locator('[data-tool=clear]').click()
    await patchCard(cardA, { w: 720, h: 512 })
  })

  // 단계: 서버 응답의 card.level만 바꿔 화면이 감추고 막는지
  const asLevel = async (level, fn) => {
    await page.route(`**/api/boards/${hash}`, async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      body.cards = body.cards.map((c) => (c.kind === 'device' ? { ...c, level } : c))
      await route.fulfill({ response: res, json: body })
    })
    try {
      await open()
      await cell(A, w('hello.txt')).waitFor()
      await fn()
    } finally {
      await page.unroute(`**/api/boards/${hash}`)
    }
  }
  const disabled = (tool) => A.locator(`[data-tool=${tool}]`).isDisabled()
  const headMenu = () => A.locator('[data-card-head] [data-act=menu]').count()

  await step('단계 10(보기)', () =>
    asLevel(10, async () => {
      check('보기 10: 뒤로 흐림', await A.locator('[data-nav=back]').isDisabled())
      check('보기 10: 셸·새 파일·올리기 흐림', (await disabled('shell')) && (await disabled('new-file')) && (await disabled('upload')))
      check('보기 10: 실행 흐림', await cell(A, w('run.sh')).locator('[data-act=exec]').isDisabled())
      check('보기 10: 머리 ⋮ 메뉴 없음', (await headMenu()) === 0)
      await cell(A, w('sub')).dblclick()
      await sleep(900)
      check('보기 10: 두 번 눌러도 안 들어감', (await cur(A)) === 'work')
      await cell(A, w('pic.png')).locator('[data-row-menu]').click()
      await page.locator('[role=menu]').waitFor()
      const dis = await page.locator('[role=menu] [data-act]').evaluateAll((els) => els.map((e) => `${e.dataset.act}:${e.getAttribute('aria-disabled') === 'true' ? 'off' : 'on'}`))
      check('보기 10 칸 메뉴: 선택만 켜짐', dis.join() === 'select:on,view:off,edit:off,download:off', dis)
      await page.keyboard.press('Escape')
      await page.locator('[role=menu]').waitFor({ state: 'detached' })
      const dt = await page.evaluateHandle(() => {
        const d = new DataTransfer()
        d.items.add(new File(['x\n'], 'f4-nope.txt'))
        return d
      })
      const list = A.locator('[data-device-list]')
      await list.dispatchEvent('dragenter', { dataTransfer: dt })
      await list.dispatchEvent('dragover', { dataTransfer: dt })
      await sleep(300)
      const marked = await A.locator('[data-drop]').count()
      await list.dispatchEvent('drop', { dataTransfer: dt })
      await sleep(1500)
      check('올릴 수 없는 카드에 파일 놓기 = 거부(표시·올리기 없음)', marked === 0 && !existsSync(w('f4-nope.txt')), { marked })
    }),
  )
  await step('단계 20(조작)', () =>
    asLevel(20, async () => {
      check('조작 20: 셸·새 파일 켜짐', !(await disabled('shell')) && !(await disabled('new-file')))
      check('조작 20: 올리기 흐림', await disabled('upload'))
      check('조작 20: 실행 켜짐', !(await cell(A, w('run.sh')).locator('[data-act=exec]').isDisabled()))
      check('조작 20: 머리 ⋮ 메뉴 없음', (await headMenu()) === 0)
      await cell(A, w('pic.png')).locator('[data-row-menu]').click()
      await page.locator('[role=menu]').waitFor()
      const off = await page.locator('[role=menu] [aria-disabled=true]').count()
      check('조작 20 칸 메뉴: 모두 켜짐', off === 0, off)
      await page.keyboard.press('Escape')
      await page.locator('[role=menu]').waitFor({ state: 'detached' })
      await cell(A, w('sub')).dblclick()
      check('조작 20: 두 번 눌러 들어감', await waitFor(async () => (await cur(A)) === 'sub'))
      await goPath(cardA, WORK)
    }),
  )
  await step('단계 30(편집)', () =>
    asLevel(30, async () => {
      check('편집 30: 올리기 켜짐, 머리 ⋮ 메뉴 없음(주인만)', !(await disabled('upload')) && (await headMenu()) === 0)
    }),
  )

  const left = await api('GET', '/transfers')
  for (const t of left.body ?? []) if (t.state === 'running') await api('DELETE', `/transfers/${t.id}`)
  info(`전송 목록 ${(left.body ?? []).length}건(끝난 것은 서버가 5분 보관)`)
  await cleanup(hashes, nodes)
}
