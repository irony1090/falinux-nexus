// F6 시험: 모바일 키보드(F6)를 실제 supervisor + 시험용 worker(장비 f4-chk)에 붙여 headless Chrome으로 확인한다.
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f5 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f6-keyboard.mjs   환경변수: ONLY=bar,cam,float,input,pc,ios,memo,pinch SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(눈으로 볼 스크린샷 out/f6/look-*.png)
// 키보드 열림 흉내 = 창 높이를 340 줄임(Android resizes-content). ios 묶음만 가짜 visualViewport. 기준 = vault REF-react-rework-f6.md, 값은 앱 상수를 읽지 않고 시험에 직접 적음
// 헤드리스로 못 보는 것: 실제 가상 키보드 높이·브라우저 막대, 두 손가락(키 줄 누른 채 + 가상 키보드), 한글 조합
import { chromium } from 'playwright-core'
import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { WEB_URL, dbExists, mkNode, startEnv } from './f4-env.mjs'
import { ERR, unexpectedErrors, FIVE } from './f4-lib.mjs'
import { OUT6, RAW_PY, T, check, closeAll, info, loginUI, results, setGroup, sleep, waitFor } from './f6-lib.mjs'
import { gBar } from './f6-bar.mjs'
import { gCam } from './f6-cam.mjs'
import { gFloat } from './f6-float.mjs'
import { gInput, gIos, gPc } from './f6-etc.mjs'
import { gMemo } from './f6-memo.mjs'
import { gPinch } from './f6-pinch.mjs'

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
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}

const hard = setTimeout(async () => {
  console.log('시간 초과(15분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 15 * 60_000)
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
