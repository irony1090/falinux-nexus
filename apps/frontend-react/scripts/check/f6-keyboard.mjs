// F6 시험: 모바일 키보드(F6)를 실제 supervisor + 시험용 worker(장비 f4-chk)에 붙여 headless Chrome으로 확인한다.
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f5 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f6-keyboard.mjs   환경변수: ONLY=bar,cam,float,input,pc,ios,memo,pinch,samsung SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(눈으로 볼 스크린샷 out/f6/look-*.png)
// 키보드 열림 흉내 = 창 높이를 340 줄임(Android resizes-content). ios 묶음만 가짜 visualViewport. 기준 = vault REF-react-rework-f6.md, 값은 앱 상수를 읽지 않고 시험에 직접 적음
// 헤드리스로 못 보는 것: 실제 가상 키보드 높이·브라우저 막대, 두 손가락(키 줄 누른 채 + 가상 키보드), 한글 조합
import { chromium } from 'playwright-core'
import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, unexpectedErrors, FIVE } from './f4-lib.mjs'
import {
  BAR, OUT6, RAW_PY, T, barOf, blur, camOf, check, checkFit, cleanup, closeAll, finger, focusedUid, goBoard, info, item, loginUI, look, newBoard, openPage, rectOf, results, round, runShell, sameCam, sameRect, serverCard,
  setGroup, settle, sleep, step, takeOwner, tapTerm, typeLine, waitFor,
} from './f6-lib.mjs'
import { gBar } from './f6-bar.mjs'
import { gCam } from './f6-cam.mjs'
import { gFloat } from './f6-float.mjs'
import { gInput, gIos, gPc } from './f6-etc.mjs'
import { gMemo } from './f6-memo.mjs'
import { gPinch } from './f6-pinch.mjs'

// ===== samsung: KB1(키 줄 남음) · KB2(전체 화면 키 줄 가림), 2026-12-31. 창 높이를 바꿔 흉내, 전체 화면·UA는 화면에서 바꿔 끼움 =====
// 약속 값(삼성 인터넷 펼침 실측을 반올림): 933 전체 화면·막대 숨음 · 837 기본 · 798 잠깐 · 614 키보드(기본) · 638 키보드(전체 화면) · 전체 화면에서 남는 주소 줄 24
const FOLD = { w: 704, h: 933, touch: true }
const NARROW = { w: 412, h: 933, touch: true } // 카메라 방식이 카드를 맞추는 폭(600 미만)
const UA_SAMSUNG = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36'
const UA_CHROME = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36'
const fakeBrowser = () => {
  const ua = navigator.userAgent
  window.__fs = false
  window.__ua = ua
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => (window.__fs ? document.documentElement : null) })
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => window.__ua })
}

async function gSamsung() {
  const hash = await newBoard('f6-samsung')
  const t = await runShell(hash, { x: 48, y: 48, w: 720, h: 448 })
  const CAM = '0,100,0.5'
  let page = await openPage(FOLD, { who: 'samsung-fold', init: fakeBrowser })

  const vh = async (h) => {
    await page.setViewportSize({ width: page.dev.w, height: h })
    await settle(page)
  }
  const setEnv = (ua, fs) => page.evaluate(([ua, fs]) => ((window.__ua = ua), (window.__fs = fs)), [ua, fs])
  const clearMemo = () => page.evaluate(() => ['nexus.user.desk.kbCam', 'nexus.user.term.kbMode'].forEach((k) => localStorage.removeItem(k)))
  const barAt = async (name, bottom) => {
    const b = await barOf(page)
    return check(`${name}: 키 줄 있음, 아래 끝 = ${bottom}`, !!b && Math.abs(b.bottom - bottom) <= 1 && Math.abs(b.h - BAR) <= 0.5, b ? round(b) : '키 줄 없음')
  }
  const noBar = async (name) => check(`${name}: 키 줄 없음`, (await barOf(page)) === null, round(await barOf(page)))
  const foot = () => page.evaluate(() => getComputedStyle(document.querySelector('[data-desk-foot]')).display)
  // 새로 연 뒤 기준 높이를 h로 굳힘(닫힌 채 1초)
  const fresh = async (h, cam = CAM) => {
    await page.setViewportSize({ width: page.dev.w, height: h })
    await goBoard(page, hash, cam, [t])
    await sleep(1300)
  }
  const focusTerm = async () => {
    check('(준비) 터미널을 눌러 포커스', await tapTerm(page, t), await focusedUid(page))
    await sleep(400)
  }
  const cursor = () =>
    page.evaluate(([id, uid]) => {
      const term = window.__term.handleOf(uid).term
      const r = document.querySelector(`[data-board-item="${id}"] [data-term-uid="${uid}"] .xterm-screen`).getBoundingClientRect()
      const cell = r.height / term.rows, y = term.buffer.active.cursorY
      return { top: r.y + y * cell, bottom: r.y + (y + 1) * cell, x: r.x + 4, cell, row: y, rows: term.rows }
    }, [t.id, t.uid])
  const bottomLine = async () => {
    const before = await cursor()
    await typeLine(page, 'clear; seq 80')
    await waitFor(async () => {
      const c = await cursor()
      return c.row === c.rows - 1
    }, 5000)
    await sleep(300)
    return before
  }

  await step('KB1: 933에서 시작 -> 키보드 614 -> 798', async () => {
    await fresh(933)
    await focusTerm()
    await noBar('933, 터미널 포커스만')
    const k0 = await camOf(page)
    await vh(614)
    await barAt('933 -> 614', 614)
    check('614: 아래 알약 띠 숨김', (await foot()) === 'none', await foot())
    // 닫힐 때 "열기 전 카메라로 돌아감"이 보이도록 열린 동안 바탕을 밀어 카메라를 옮김
    await (await finger(page)).swipe({ x: 600, y: 200 }, -100, 60)
    await settle(page)
    const k1 = await camOf(page)
    check('(준비) 키보드 열린 채 카메라를 옮김 + 터미널 포커스 유지', !sameCam(k1, k0) && (await focusedUid(page)) === t.uid, { k0: round(k0), k1: round(k1), focus: await focusedUid(page) })
    await vh(798)
    await noBar('614 -> 798(기준 933에 135 모자람) = 닫힘')
    check('798: 카메라 = 키보드 열기 전', sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
    check('798: 아래 알약 띠 다시 보임 · 터미널 포커스는 남음', (await foot()) === 'flex' && (await focusedUid(page)) === t.uid, { foot: await foot(), focus: await focusedUid(page) })
    await vh(837)
    await noBar('798 -> 837')
    await vh(614)
    await barAt('837 -> 614 다시', 614)
    await look(page, 'samsung-kb1-reopen')
    await vh(933)
    await noBar('614 -> 933')
    await clearMemo() // 위에서 민 것이 키보드 카메라 기억으로 남음
    await blur(page)
  })

  await step('KB1: 여러 단계로 올라오는 키보드', async () => {
    await fresh(837)
    await focusTerm()
    for (const h of [700, 542, 614]) {
      await vh(h)
      await barAt(`837에서 여러 단계 -> ${h}`, h)
    }
    await vh(837)
    await noBar('여러 단계 뒤 837')
    await blur(page)
  })

  await step('KB1: 전체 화면을 끈 직후의 높이 줄임', async () => {
    // 대조: 전체 화면 전환 없이 같은 933 -> 798이면 키보드로 봄(아래 검사가 헛돌지 않는지)
    await fresh(933)
    await focusTerm()
    await vh(798)
    await barAt('(대조) 전체 화면 전환 없는 933 -> 798 = 키보드', 798)
    await vh(933)
    await blur(page)

    await fresh(837)
    await setEnv(await page.evaluate(() => window.__ua), true)
    await vh(933)
    await sleep(1300) // 켠 뒤 1초를 넘김
    await focusTerm()
    await noBar('전체 화면 933, 터미널 포커스')
    await page.evaluate(() => (window.__fs = false))
    await vh(798)
    await noBar('전체 화면 끈 직후 933 -> 798')
    check('끈 직후: 터미널 포커스 남음 · 아래 알약 띠 그대로', (await focusedUid(page)) === t.uid && (await foot()) === 'flex', { focus: await focusedUid(page), foot: await foot() })
    await sleep(1500)
    await noBar('끈 뒤 1.5초 더 둠')
    await vh(542)
    await barAt('그 뒤 진짜 키보드(798 -> 542)', 542)
    await vh(798)
    await noBar('542 -> 798')
    await blur(page)
  })

  await step('KB2: 키 줄 아래 끝(UA · 전체 화면)', async () => {
    for (const [name, ua, fs, want] of [['삼성 + 전체 화면', UA_SAMSUNG, true, 614], ['크롬 + 전체 화면', UA_CHROME, true, 638], ['삼성 + 전체 화면 아님', UA_SAMSUNG, false, 638]]) {
      await fresh(933)
      await setEnv(ua, fs)
      await vh(932) // 전체 화면 여부를 판정에 먼저 알림
      await sleep(1100)
      await focusTerm()
      const k0 = await camOf(page)
      await vh(638)
      await barAt(`${name}, 933 -> 638`, want)
      check(`${name}: 폭 704 카메라 방식 = 카메라 그대로`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
      await look(page, `samsung-kb2-${ua === UA_CHROME ? 'chrome' : 'samsung'}-${fs ? 'fs' : 'nofs'}`)
      await vh(933)
      await noBar(`${name}: 638 -> 933`)
      check(`${name}: 닫힌 뒤 카메라 = 열기 전`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
      await blur(page)
    }
  })

  await step('KB2: 폭 704 카메라 방식의 커서 줄', async () => {
    for (const [name, cam, inside] of [['카드가 위쪽', CAM, true], ['카드가 아래쪽', '0,420,0.5', false]]) {
      await fresh(933, cam)
      await setEnv(UA_SAMSUNG, true)
      await vh(932)
      await sleep(1100)
      await takeOwner(page, t)
      await focusTerm()
      await bottomLine()
      await vh(638)
      const c = await cursor(), bar = await barOf(page)
      if (inside) check(`${name}: 커서 줄이 키 줄 위`, !!bar && c.bottom <= bar.y + 1, { cursor: round(c), barTop: bar?.y })
      else info(`${name}(카메라 안 움직임 = F6-Q1): 커서 줄 아래 끝 ${Math.round(c.bottom)} · 키 줄 위 끝 ${bar && Math.round(bar.y)} -> ${bar && c.bottom > bar.y ? '가려짐' : '보임'}`)
      await vh(933)
      await blur(page)
    }
  })

  await step('KB2: 띄우기 방식의 커서 줄', async () => {
    for (const [name, ua, fs, bottom] of [['삼성 + 전체 화면', UA_SAMSUNG, true, 614], ['크롬 + 전체 화면', UA_CHROME, true, 638], ['삼성 + 전체 화면 아님', UA_SAMSUNG, false, 638]]) {
      await page.evaluate(() => localStorage.setItem('nexus.user.term.kbMode', '"float"'))
      await fresh(933)
      await setEnv(ua, fs)
      await vh(932)
      await sleep(1100)
      await takeOwner(page, t)
      await focusTerm()
      await bottomLine()
      const r0 = await rectOf(page, item(t.id)), k0 = await camOf(page)
      await vh(638)
      await barAt(`띄우기 ${name}`, bottom)
      const r = await rectOf(page, item(t.id))
      check(`띄우기 ${name}: 카드 = (0, 0) ${FOLD.w}x${bottom - BAR}`, sameRect(r, { x: 0, y: 0, w: FOLD.w, h: bottom - BAR }, 1.5), round(r))
      await waitFor(async () => {
        const c = await cursor()
        return c.bottom <= bottom - BAR + 1
      }, 4000)
      const c = await cursor(), bar = await barOf(page)
      check(`띄우기 ${name}: 커서가 마지막 줄이고 키 줄 위에 보임`, c.row === c.rows - 1 && !!bar && c.bottom <= bar.y + 1 && c.bottom > bar.y - 3 * c.cell, { cursor: round(c), barTop: bar?.y })
      check(`띄우기 ${name}: 커서 자리를 덮는 것 없음`, await page.evaluate(([x, y, uid]) => document.elementFromPoint(x, y)?.closest('[data-term-uid]')?.getAttribute('data-term-uid') === uid, [c.x, c.top + c.cell / 2, t.uid]))
      await look(page, `samsung-float-${ua === UA_CHROME ? 'chrome' : 'samsung'}-${fs ? 'fs' : 'nofs'}`)
      await vh(933)
      check(`띄우기 ${name}: 닫힘 = 카드·카메라 복귀`, sameRect(await rectOf(page, item(t.id)), r0) && sameCam(await camOf(page), k0), { r0: round(r0), now: round(await rectOf(page, item(t.id))), k0: round(k0), k: round(await camOf(page)) })
      await blur(page)
    }
    await clearMemo()
  })
  await page.context().close()

  await step('KB4: 접은 폭(412)은 24를 빼지 않음', async () => {
    page = await openPage(NARROW, { who: 'samsung-narrow', init: fakeBrowser })
    for (const [name, ua, fs, bottom] of [['삼성 + 전체 화면', UA_SAMSUNG, true, 638], ['크롬 + 전체 화면', UA_CHROME, true, 638], ['삼성 + 전체 화면 아님', UA_SAMSUNG, false, 638]]) {
      await fresh(933)
      await setEnv(ua, fs)
      await vh(932)
      await sleep(1100)
      await takeOwner(page, t)
      await focusTerm()
      await bottomLine()
      const k0 = await camOf(page), card = await serverCard(hash, t.id)
      await vh(638)
      await barAt(`폭 412 ${name}`, bottom)
      await checkFit(`폭 412 ${name}: 카드 전체가 [0, ${bottom} - 키 줄] 가운데`, page, t, card, bottom)
      const c = await cursor(), bar = await barOf(page)
      check(`폭 412 ${name}: 커서 줄이 키 줄 위`, !!bar && c.bottom <= bar.y + 1, { cursor: round(c), barTop: bar?.y })
      await vh(933)
      check(`폭 412 ${name}: 닫힘 = 열기 전 카메라`, sameCam(await camOf(page), k0), { k0: round(k0), now: round(await camOf(page)) })
      await blur(page)
    }
  })

  await closeAll()
  await cleanup([hash], [])
}

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const GROUPS = [
  ['bar', '키 줄', gBar],
  ['cam', '카메라 방식', gCam],
  ['float', '띄우기', gFloat],
  ['input', '일반 입력칸', gInput],
  ['pc', 'PC(터치 없음)', gPc],
  ['ios', 'iOS 경로(가짜 visualViewport)', gIos],
  ['memo', '키보드 카메라 기억', gMemo],
  ['pinch', '고른 터미널 두 손가락·가로 쓸기', gPinch],
  ['samsung', '삼성 인터넷 키보드 판정(KB1·KB2)', gSamsung],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}

const hard = setTimeout(async () => {
  console.log('시간 초과(20분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 20 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  T.A = await env.makeUser('f6chk-a') // 첫 회원(관리자) = 탁자 주인
  T.V = await env.makeUser('f6chk-v') // 보기 방문자
  T.O = await env.makeUser('f6chk-o') // 조작 방문자
  T.inst = await env.startWorker(T.A)
  console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)
  T.devFolder = await mkNode(T.A, 'FOLDER', 'f6-dev', { dev: 'f4-chk' })
  T.cwd = join(env.work, 'wrk')
  writeFileSync(join(T.cwd, 'raw.py'), RAW_PY)
  await sleep(700)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄 + 계정별 로그인 쿠키
  for (const [key, name] of [['state', 'f6chk-a'], ['stateV', 'f6chk-v'], ['stateO', 'f6chk-o']]) {
    const ctx = await T.browser.newContext({ viewport: { width: 1280, height: 800 } })
    const warm = await ctx.newPage()
    await warm.goto(`${WEB_URL}/login`)
    await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
    if (key === 'state') {
      await sleep(1500)
      await warm.reload()
    }
    await loginUI(warm, name)
    await sleep(300)
    T[key] = await ctx.storageState()
    await ctx.close()
  }
  // 실행 탭: 계정 A, 기본 탁자만 봄(f3-term과 같음)
  const rctx = await T.browser.newContext({ viewport: { width: 800, height: 600 }, storageState: T.state })
  T.runner = await rctx.newPage()
  T.runner.on('console', (m) => m.type() === 'error' && ERR.push({ group: 'runner', who: 'runner', text: m.text(), url: m.location().url }))
  await T.runner.goto(`${WEB_URL}/`)
  await T.runner.waitForSelector('[data-board-host]', { timeout: 15000 })
  await waitFor(() => T.runner.evaluate(() => !!sessionStorage.getItem('nexus.tabId')), 8000)

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 4).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(전 묶음, 로그인 전 401 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(흔들림 원인 후보)`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup (정리) ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', !dbExists())
  }
}

// ---- 요약 ----
const groups = [...new Set(results.map((r) => r.group))]
const count = (list, s) => list.filter((r) => r.status === s).length
console.log('\n묶음 | 항목 | 통과 | 실패 | 건너뜀')
for (const g of groups) {
  const r = results.filter((x) => x.group === g)
  console.log(`${g} | ${r.length} | ${count(r, 'PASS')} | ${count(r, 'FAIL')} | ${count(r, 'SKIP')}`)
}
const fails = results.filter((r) => r.status === 'FAIL')
console.log(`합계 ${results.length}항목 · 통과 ${count(results, 'PASS')} · 실패 ${fails.length} · 건너뜀 ${count(results, 'SKIP')} · ${Math.round((Date.now() - T0) / 1000)}초`)
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 400) : ''}`)
for (const r of results.filter((x) => x.status === 'SKIP')) console.log(`  SKIP [${r.group}] ${r.name} -- ${r.note}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT6}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
