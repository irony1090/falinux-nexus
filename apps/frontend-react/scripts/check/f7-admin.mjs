// F7 시험: 관리 탁자(/devices·/admin·/updater)·업데이트·계정 창을 실제 supervisor + 시험용 worker(장비 f4-chk)에 붙여 headless Chrome으로 확인한다.
// 임시 DB(nexus_f4cards_tmp) + supervisor(5051) + worker + 두 번째 vite(5062)를 스크립트가 띄우고 끝나면 자기 것만 정리한다(f4-env.mjs). f2~f6 시험과 동시에 돌리지 않음.
// 실행: node scripts/check/f7-admin.mjs   환경변수: ONLY=frame,mine,admin,pages,env,mode,account,settings,updater,phone SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1 SHOTS=1(눈으로 볼 스크린샷 out/f7/look-*.png) SHOT_DIR=폴더(settings 묶음 스크린샷)
// 기준 = vault REF-react-rework-f7.md. 헤드리스로 못 보는 것: 실기기 터치·가상 키보드, 접속한 updater(배포·되돌리기·단계 실행은 확인 창까지만), 실제 메일 발송
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { dbExists, startEnv } from './f4-env.mjs'
import { ERR, FIVE, unexpectedErrors } from './f4-lib.mjs'
import { OUT7, T, WEB_URL, account, accounts, check, closeAll, info, results, setGroup, sleep, waitFor } from './f7-lib.mjs'
import { gFrame } from './f7-frame.mjs'
import { gAdmin, gMine } from './f7-member.mjs'
import { gPages } from './f7-pages.mjs'
import { gEnv } from './f7-env.mjs'
import { gMode } from './f7-mode.mjs'
import { gAccount } from './f7-account.mjs'
import { gSettings } from './f7-settings.mjs'
import { gUpdater } from './f7-updater.mjs'
import { gPhone } from './f7-phone.mjs'

const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const T0 = Date.now()
const GROUPS = [
  ['frame', '관리 탁자 틀', gFrame],
  ['mine', '내 장비', gMine],
  ['admin', '관리자', gAdmin],
  ['pages', '목록 카드 넷·접으면 따라옴·공개 페이지·주소 기억', gPages],
  ['env', '환경 변수 카드(GE)', gEnv],
  ['mode', '관리 탁자 이동·선택 모드(AM)', gMode],
  ['account', '계정 창', gAccount],
  ['settings', '설정·계정 창 보강', gSettings],
  ['updater', '업데이트', gUpdater],
  ['phone', '폰', gPhone],
]
const unknown = ONLY.filter((k) => !GROUPS.some(([g]) => g === k))
if (unknown.length) {
  console.log(`모르는 묶음: ${unknown.join(', ')} (있는 것: ${GROUPS.map(([g]) => g).join(', ')})`)
  process.exit(2)
}

const hard = setTimeout(async () => {
  console.log('시간 초과(25분) — 중단하고 정리')
  await T.browser?.close().catch(() => {})
  await T.env?.stop().catch(() => {})
  process.exit(2)
}, 25 * 60_000)
hard.unref()

let leftKids = []
try {
  const env = (T.env = await startEnv())
  console.log(`환경: supervisor pid ${env.supervisorPid} (5051) · vite pid ${env.vitePid} (5062) · 준비 ${Math.round((Date.now() - T0) / 100) / 10}초`)

  const exe = [join(homedir(), '.cache/ms-playwright/chromium-1234/chrome-linux64/chrome'), '/usr/bin/google-chrome'].find(existsSync)
  if (!exe) throw new Error('chrome 실행 파일을 찾지 못함')
  T.browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] })

  const a = await account('a') // 순서 의존: 첫 회원 = 관리자
  T.A = a.api
  T.inst = await env.startWorker(a.api)
  console.log(`worker pid ${env.workerPid} 접속: 장비 f4-chk`)

  // 새 vite가 처음 의존성을 다듬으며 새로고침하는 것을 시험 밖에서 끝냄
  const warm = await T.browser.newContext({ viewport: { width: 1280, height: 800 }, storageState: a.state })
  const wp = await warm.newPage()
  for (const path of ['/', '/devices', '/admin', '/updater']) {
    await wp.goto(WEB_URL + path)
    await wp.waitForSelector('[data-board-host]', { timeout: 30000 })
    await sleep(1200)
  }
  await warm.close()

  for (const [key, label, fn] of GROUPS) {
    if (ONLY.length && !ONLY.includes(key)) continue
    setGroup(key)
    const t = Date.now()
    console.log(`\n=== ${key} (${label}) ===`)
    try {
      await fn()
    } catch (e) {
      check('묶음 실행 중 예외 없음', false, (e?.stack ?? String(e)).split('\n').slice(0, 5).join(' / '))
    }
    await closeAll()
    console.log(`--- ${key} ${Math.round((Date.now() - t) / 100) / 10}초`)
  }

  setGroup('error')
  console.log('\n=== error (오류) ===')
  const bad = unexpectedErrors()
  check('콘솔 오류 없음(전 묶음, 일부러 낸 실패 응답·로그인 전 401 제외)', bad.length === 0, bad.slice(0, 10).map((e) => `\n    [${e.group}/${e.who}] ${e.text.slice(0, 200)} ${e.url}`).join(''))
  const filtered = new Map()
  for (const e of ERR.filter((x) => !bad.includes(x))) {
    const k = `[${e.group}] ${e.text.replace(/^Failed to load resource: the server responded with a status of /, '').slice(0, 60)} ${e.url.replace(/\d+/g, 'N').replace(/\?.*$/, '')}`
    filtered.set(k, (filtered.get(k) ?? 0) + 1)
  }
  info(`거른 콘솔 오류 ${ERR.length - bad.length}건${[...filtered].map(([k, n]) => `\n    ${n}x ${k}`).join('')}`)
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
  for (const k of Object.keys(accounts)) delete accounts[k]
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
for (const r of fails) console.log(`  FAIL [${r.group}] ${r.name}${r.note ? ' -- ' + r.note.slice(0, 500) : ''}`)
for (const r of results.filter((x) => x.status === 'SKIP')) console.log(`  SKIP [${r.group}] ${r.name} -- ${r.note}`)
if (fails.length) console.log(`실패 스크린샷: ${OUT7}/fail-<묶음>-n.png`)
console.log(fails.length ? 'FAILED' : 'OK')
process.exit(fails.length ? 1 : 0)
