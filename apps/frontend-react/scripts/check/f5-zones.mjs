// F5(구역·방문자 화면) 프론트 시험: 실제 supervisor + 시험용 worker(장비 f4-chk)에 붙여 headless Chrome으로 PC(1280x800)·폰(390x844 터치)을 확인한다.
// 격리 환경은 f4-env.mjs(임시 DB + supervisor 5051 + vite 5062)라 개발 서버·개발 DB는 안 건드린다. f4-cards·f2-desk·supervisor/*.py와 동시에 돌리지 않음
// 실행: node scripts/check/f5-zones.mjs   환경변수: ONLY=layer,snap,size,swap,settings,visitor,guest,invite,overlap,fling,area SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(out/f5/look-*.png)
// 기준 = 약속 문서(vault REF-react-rework-f5·s3·s4). 값(간격·시간·식)은 앱 상수를 읽지 않고 시험 파일에 직접 적었다
import { chromium } from 'playwright-core'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { dbExists, startEnv } from './f4-env.mjs'
import { ERR, FIVE, unexpectedErrors } from './f4-lib.mjs'
import { OUT5, PC, T, WEB_URL, account, check, closeAll, info, results, setGroup, sleep, waitFor, within } from './f5-lib.mjs'
import { gArea } from './f5-area.mjs'
import { gFling } from './f5-fling.mjs'
import { gGuest } from './f5-guest.mjs'
import { gInvite } from './f5-invite.mjs'
import { gLayer } from './f5-layer.mjs'
import { gOverlap } from './f5-overlap.mjs'
import { gSettings } from './f5-settings.mjs'
import { gSize } from './f5-size.mjs'
import { gSnap } from './f5-snap.mjs'
import { gSwap } from './f5-swap.mjs'
import { gVisitor } from './f5-visitor.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const GROUPS = [
  ['layer', '구역 층', gLayer],
  ['snap', '맞춤', gSnap],
  ['size', '크기 라벨(작업M)', gSize],
  ['swap', '맞춘 카드 맞바꾸기(작업N)', gSwap, 'worker'],
  ['settings', '구역 설정 창', gSettings],
  ['visitor', '방문자 화면', gVisitor, 'worker'],
  ['guest', '손님의 터미널 카드(GT1)', gGuest, 'worker'],
  ['invite', '초대 페이지', gInvite],
  ['overlap', '겹침·제스처', gOverlap, 'worker'],
  ['fling', '던져 맞추기(FL)', gFling],
  ['area', '위치 영역(FL-6)', gArea],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}
const run = GROUPS.filter(([g]) => !ONLY.length || ONLY.includes(g))
// 이번에 돌릴 묶음의 지난 실패 사진은 지움(남아 있으면 이번 것으로 읽힘)
for (const f of readdirSync(OUT5)) if (run.some(([g]) => f.startsWith(`fail-${g}-`))) rmSync(join(OUT5, f))

// 중단 신호(바깥 timeout 포함)가 오면 f4-env가 정리한 뒤 끝냄 -> 여기서 먼저 exit하면 임시 DB가 남음
let signaled = false
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => (signaled = true))
const hard = setTimeout(() => {
  console.log('시간 초과(17분) — 중단하고 정리')
  process.kill(process.pid, 'SIGTERM')
}, 17 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warmCtx = await T.browser.newContext(PC)
  const warm = await warmCtx.newPage()
  await warm.goto(WEB_URL + '/login')
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await sleep(1500)
  await warm.reload()
  await warm.waitForSelector('input[name=identification]', { timeout: 30000 })
  await warmCtx.close()

  const a = await account('a') // 첫 회원(관리자) = 탁자 주인
  if (run.some((g) => g[3] === 'worker')) {
    T.inst = await env.startWorker(a.api)
    console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)
  }

  for (const [key, label, fn] of run) {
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
  if (canceled.length) info(`supervisor 로그에 "context canceled" ${canceled.length}줄(브라우저가 끊은 요청, 실패로 안 셈)`)
  const dep = env.viteLogText().match(/optimized dependencies changed/g)
  if (dep) info(`vite가 시험 중 의존성을 다시 다듬어 새로고침함 ${dep.length}회(흔들림 원인 후보)`)
} catch (e) {
  setGroup('setup')
  check('시험 준비', false, e?.stack ?? String(e))
} finally {
  await closeAll()
  await within(T.browser?.close().catch(() => {}), 15000)
  await T.env?.stop().catch((e) => console.log('정리 실패: ' + e.message))
  if (T.env) {
    setGroup('cleanup')
    console.log('\n=== cleanup (정리) ===')
    await waitFor(() => !(leftKids = T.env.children()).length, 5000)
    check('남은 프로세스 없음(자식·작업 폴더를 쓰는 것)', !leftKids.length && !T.env.leftPids?.length, { children: leftKids, work: T.env.leftPids })
    check('임시 DB 지워짐', await waitFor(() => !dbExists(), 15000))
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
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 500) : ''}`)
for (const r of results.filter((x) => x.status === 'SKIP')) console.log(`  SKIP [${r.group}] ${r.name} -- ${r.note}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT5}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
if (!signaled) process.exit(fails.length ? 1 : 0)
