// F4-6(시험): 폴더·장비·이미지·영상 카드(F4)를 실제 supervisor + 시험용 worker(장비 f4-chk)에 붙여 headless Chrome으로 확인한다.
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). 개발 서버·개발 DB·개발 worker는 안 건드림.
// 실행: node scripts/check/f4-cards.mjs     환경변수: ONLY=folder,device,viewer,shared,drag,edit,barat(골라 실행) SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(눈으로 볼 스크린샷) SHOT_DIR=폴더(barat 묶음 스크린샷)
// 기준 = 약속 문서(vault REF-react-rework-f4·f4-build). 값(가장자리·시간)은 프론트 상수를 읽지 않고 시험 파일에 직접 적었다
// 영상 항목은 ffmpeg로 만든 파일이 있어야 함(없으면 건너뜀으로 셈)
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { gBarat } from './f4-barat.mjs'
import { dbExists, makeFixtures, startEnv } from './f4-env.mjs'
import { ERR, FIVE, OUT, T, check, closeAll, info, loginUI, results, setGroup, sleep, unexpectedErrors, waitFor } from './f4-lib.mjs'
import { gDevice } from './f4-device.mjs'
import { gDrag } from './f4-drag.mjs'
import { gEdit } from './f4-edit.mjs'
import { gFolder } from './f4-folder.mjs'
import { gShared } from './f4-shared.mjs'
import { gViewer } from './f4-viewer.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const GROUPS = [
  ['folder', '폴더 카드', gFolder],
  ['device', '장비 카드', gDevice],
  ['viewer', '이미지·영상 카드', gViewer],
  ['shared', '공용 고침 1~8', gShared],
  ['drag', '끌기', gDrag],
  ['edit', '편집 창 자리', gEdit],
  ['barat', '경로 줄 위치', gBarat],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}

const hard = setTimeout(async () => {
  console.log('시간 초과(10분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 10 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)
  T.A = await env.makeUser('f4chk-a') // 첫 회원(관리자)
  T.E = await env.makeUser('f4chk-e') // 편집 창 묶음(세션을 끊음)
  T.inst = await env.startWorker(T.A)
  console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)
  T.fx = makeFixtures(env)
  if (Object.keys(T.fx.videos).length < 3) console.log(`영상 파일 일부 없음(ffmpeg): ${Object.keys(T.fx.videos).join(',') || '없음'}`)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄 + 계정별 로그인 쿠키를 받아 둠
  for (const [key, name] of [['state', 'f4chk-a'], ['stateE', 'f4chk-e']]) {
    const ctx = await T.browser.newContext({ viewport: { width: 1500, height: 900 } })
    const warm = await ctx.newPage()
    await warm.goto('http://127.0.0.1:5062/login')
    await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
    if (key === 'state') {
      await sleep(1500)
      await warm.reload()
    }
    await loginUI(warm, name)
    await sleep(500)
    T[key] = await ctx.storageState()
    await ctx.close()
  }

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
  check('콘솔 오류 없음(전 묶음, 일부러 낸 실패 제외)', bad.length === 0, bad.slice(0, 8).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 160)} ${e.url}`).join(''))
  info(`거른 콘솔 오류(일부러 낸 실패) ${ERR.length - bad.length}건`)
  const five = [...FIVE.map((e) => `[${e.group}] ${e.text}`), ...env.serverErrors]
  check('서버 5xx 없음(브라우저·시험 API 호출 모두)', five.length === 0, five.slice(0, 5).join(' | '))
  const logp = env.supervisorLogProblems()
  check('supervisor 로그에 패닉·5xx 흔적 없음', logp.length === 0, logp.join(' | ').slice(0, 300))
  const canceled = env.supervisorLogCanceled()
  if (canceled.length) info(`supervisor 로그에 "context canceled" 패닉 ${canceled.length}줄(브라우저가 끊은 요청, 실패로 안 셈): ${canceled[0].slice(0, 200)}`)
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
if (fails.length) console.log(`실패 스크린샷: ${OUT}/f4-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
