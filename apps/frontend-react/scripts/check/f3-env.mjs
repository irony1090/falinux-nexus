// F3 시험 환경: f2-env와 같은 짜임(임시 DB + supervisor 5051 + 두 번째 vite 5062)에 시험용 worker 하나(장비 f3-chk)를 더한다.
// 끝나면 자기가 띄운 프로세스(supervisor·vite·worker·worker가 띄운 셸·스크립트)와 임시 DB만 정리한다. 개발 서버(8021·8022)·8013·systemd 서비스는 안 건드림.
// 환경변수: SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1(작업 폴더·로그 남김)
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Api, CORE, SUPERVISOR_PORT, SUPERVISOR_URL, FRONT, PW, WEB_PORT, WEB_URL, cleanEnv, mkNode, portFree, psql, waitHttp } from './f2-env.mjs'

export { Api, SUPERVISOR_URL, PW, WEB_URL, mkNode }
const DB = process.env.F3_DB ?? 'nexus_f3term_tmp' // 동시에 돌릴 때 줄마다 다르게
export const MAIN = 'f3-chk' // 시험용 장비 이름(개발 worker desk-dev와 다름)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 시험 스크립트(장비 폴더 아래 SCRIPT 노드)
export const SCRIPTS = {
  loop: '#!/bin/sh\nwhile true; do sleep 0.2; done\n', // 안 끝남(SIGTERM에 143)
  trap: "#!/bin/sh\ntrap '' TERM\nwhile true; do sleep 0.2; done\n", // SIGTERM을 무시 -> 종료 요청 뒤에도 실행 중
  quick: '#!/bin/sh\necho done\nexit 0\n', // 바로 끝남
  slow: '#!/bin/sh\nsleep 1.5\necho slow-done\nexit 0\n', // 잠깐 뒤 끝남(끝나는 순간을 화면이 지켜봄)
  fail: '#!/bin/sh\nexit 3\n', // 실패로 끝남
  slowterm: "#!/bin/sh\ntrap 'sleep 1.5; exit 0' TERM\nwhile true; do sleep 0.2; done\n", // 종료 요청을 받고 1.5초 뒤 끝남(종료 중 칩이 보이는 구간)
}

// /proc 명령줄에 이 작업 폴더가 있는 프로세스(자기 것)만 센다 — 다른 시험·개발 프로세스는 안 건드림
const cmdlineOf = (pid) => {
  try {
    return readFileSync(`/proc/${pid}/cmdline`).toString('utf8').replace(/\0/g, ' ')
  } catch {
    return ''
  }
}
const environOf = (pid) => {
  try {
    return readFileSync(`/proc/${pid}/environ`).toString('utf8')
  } catch {
    return ''
  }
}
// 이 작업 폴더를 쓰는 남은 프로세스: 명령줄 또는 환경(TMPDIR=작업 폴더/t)에 폴더 경로가 있는 것
export function leftovers(work) {
  const out = []
  for (const p of readdirSync('/proc')) {
    if (!/^\d+$/.test(p) || Number(p) === process.pid) continue
    if (cmdlineOf(p).includes(work) || environOf(p).includes(`TMPDIR=${work}/`)) out.push(Number(p))
  }
  return out
}

export async function startEnv(log = console.log) {
  const env = { serverErrors: [], work: '', stopped: false, procs: [], viteLog: '', supervisorLog: '', wrkLog: '' }
  const work = (env.work = mkdtempSync('/tmp/f3term-')) // 보관 프로세스 소켓 경로(107바이트) 제한 때문에 짧은 /tmp 폴더
  for (const d of ['bin', 't', 'view-cache', 'update-store', 'wrk', 'home']) mkdirSync(join(work, d))
  env.supervisorLog = join(work, 'supervisor.log')
  env.viteLog = join(work, 'vite.log')
  env.wrkLog = join(work, 'wrk.log')
  env.cwd = join(work, 'wrk') // 셸을 여는 폴더
  // 셸의 HOME = 빈 폴더 + 짧은 프롬프트(개발자 개인 설정에 시험이 흔들리지 않게)
  for (const f of ['.bashrc', '.bash_profile', '.profile']) writeFileSync(join(work, 'home', f), "PS1='f3$ '\nunset HISTFILE\n")

  const stop = async () => {
    if (env.stopped) return
    env.stopped = true
    for (const p of [...env.procs].reverse()) {
      if (p.exitCode !== null || p.signalCode) continue
      p.kill('SIGTERM')
      for (let i = 0; i < 50 && p.exitCode === null && !p.signalCode; i++) await sleep(100)
      if (p.exitCode === null && !p.signalCode) p.kill('SIGKILL')
    }
    // worker가 띄운 셸·스크립트 중 이 작업 폴더 것만(명령줄·환경에 폴더 경로) 마저 정리
    for (let round = 0; round < 3; round++) {
      const left = leftovers(work)
      if (!left.length) break
      for (const pid of left) {
        try {
          process.kill(pid, round ? 'SIGKILL' : 'SIGTERM')
        } catch {}
      }
      await sleep(300)
    }
    env.leftPids = leftovers(work)
    try {
      psql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`, 'workspace')
    } catch (e) {
      log('임시 DB 삭제 실패: ' + e.message)
    }
    if (process.env.KEEP) log('작업 폴더 남김: ' + work)
    else rmSync(work, { recursive: true, force: true })
  }
  env.stop = stop
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => void stop().then(() => process.exit(130)))

  try {
    for (const port of [SUPERVISOR_PORT, WEB_PORT]) if (!(await portFree(port))) throw new Error(`포트 ${port} 사용 중 — 다른 시험이 돌고 있나? 끄지 않고 중단`)
    if (spawnSync('docker', ['exec', 'postgres15', 'true']).status !== 0) throw new Error('postgres15 컨테이너가 없음')

    // 1. supervisor·worker 빌드(SUPERVISOR_BIN·WORKER_BIN으로 건너뜀)
    const bins = {}
    for (const name of ['supervisor', 'worker']) {
      const given = process.env[name.toUpperCase() + '_BIN']
      if (given) {
        bins[name] = given
        continue
      }
      bins[name] = join(work, 'bin', name)
      const b = spawnSync('go', ['build', '-o', bins[name], `./cmd/${name}`], { cwd: CORE, encoding: 'utf8', env: cleanEnv() })
      if (b.status !== 0) throw new Error(`${name} 빌드 실패: ` + (b.stderr || '').slice(0, 400))
    }

    // 2. 임시 DB + supervisor 환경 파일(개발 설정에서 DB·키만 가져오고 메일은 끔)
    psql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`, 'workspace')
    psql(`CREATE DATABASE ${DB} OWNER irony`, 'workspace')
    const dev = readFileSync(join(CORE, 'cmd/supervisor/dev.env'), 'utf8').split('\n')
    const keep = dev.filter((l) => /^(DB_USER|DB_PASS|DB_HOST|DB_PORT|SESSION_KEY|KEY_SECRET|WORKER_PATH)=/.test(l))
    keep.push(`PORT=${SUPERVISOR_PORT}`, 'IP=127.0.0.1', `DB_NAME=${DB}`, `VIEW_CACHE_DIR="${work}/view-cache"`, `UPDATE_STORE_DIR="${work}/update-store"`, 'BREVO_API_KEY=', `PUBLIC_URL=${SUPERVISOR_URL}`)
    const envFile = join(work, 'supervisor.env')
    writeFileSync(envFile, keep.join('\n') + '\n')
    chmodSync(envFile, 0o600)

    // 3. supervisor
    const dlog = openSync(env.supervisorLog, 'a')
    const supervisor = spawn(bins.supervisor, ['-env', envFile], { cwd: work, env: { ...cleanEnv(), TMPDIR: join(work, 't') }, stdio: ['ignore', dlog, dlog] })
    env.procs.push(supervisor)
    env.supervisorPid = supervisor.pid
    if (!(await waitHttp(SUPERVISOR_URL + '/', 20000))) throw new Error('supervisor가 안 뜸: ' + readFileSync(env.supervisorLog, 'utf8').split('\n').slice(-6).join(' | '))

    // 4. 두 번째 vite(`PORT=5062 SUPERVISOR_URL=... vite`, 개발 서버 8021과 따로)
    const vbin = join(FRONT, 'node_modules/.bin/vite')
    if (!existsSync(vbin)) throw new Error('vite가 없음: npm install 필요')
    const vlog = openSync(env.viteLog, 'a')
    // 개발 서버(8021)가 떠 있으면 vite의 command-lock이 두 번째 실행을 막는다 -> --bypass-lock(8021은 안 건드림)
    const vite = spawn(vbin, ['--bypass-lock'], { cwd: FRONT, env: { ...cleanEnv(), PORT: String(WEB_PORT), SUPERVISOR_URL }, stdio: ['ignore', vlog, vlog] })
    env.procs.push(vite)
    env.vitePid = vite.pid
    if (!(await waitHttp(WEB_URL + '/', 30000))) throw new Error('vite가 안 뜸: ' + readFileSync(env.viteLog, 'utf8').split('\n').slice(-6).join(' | '))

    env.workerBin = bins.worker
  } catch (e) {
    await stop()
    throw e
  }

  // 계정: 첫 회원 = 관리자, 뒤로는 이메일 인증 대기 -> DB에서 인증 처리
  env.makeUser = async (name) => {
    const c = new Api(env, name)
    const r = await c.call('POST', '/users', { identification: name, nickname: name, password: PW, email: `${name}@check.test` })
    if (r.status !== 200) throw new Error(`가입 ${name}: ${r.status} ${JSON.stringify(r.body)}`)
    if (r.body?.signupPending) psql(`UPDATE users SET signup_expires_at = NULL, email_verified_at = NOW() WHERE identification = '${name}'`, DB)
    const s = await c.call('POST', '/users/session', { identification: name, password: PW })
    if (s.status !== 200) throw new Error(`로그인 ${name}: ${s.status} ${JSON.stringify(s.body)}`)
    c.uid = s.body.id
    return c
  }

  // 시험용 worker: 장비 만들기(POST /devices) -> worker 환경 파일 -> 바이너리 실행. 장비 폴더·스크립트 노드도 같이 만든다
  env.startWorker = async (A) => {
    const dev = await A.must('POST', '/devices', { mainKey: MAIN })
    const wenv = join(work, 'wrk/env')
    writeFileSync(wenv, `WS_SCHEME="ws"\nWS_HOST="127.0.0.1:${SUPERVISOR_PORT}"\nSQLITE="${work}/wrk/worker.db"\nNAME="${MAIN}"\nAPI_KEY="${dev.apiKey}"\n`)
    chmodSync(wenv, 0o600)
    const editor = join(work, 'wrk/editor.sh')
    writeFileSync(editor, SCRIPTS.loop)
    chmodSync(editor, 0o755)
    env.devFolder = await mkNode(A, 'FOLDER', 'dev', { dev: MAIN })
    env.scripts = {}
    for (const [k, content] of Object.entries(SCRIPTS)) env.scripts[k] = await mkNode(A, 'SCRIPT', `${k}.sh`, { parent: env.devFolder, content })
    const wlog = openSync(env.wrkLog, 'a')
    // HOME을 작업 폴더로 -> 셸이 개인 설정(.bashrc)을 안 읽고 위의 짧은 프롬프트를 씀
    const worker = spawn(env.workerBin, ['-env', wenv], { cwd: join(work, 'wrk'), env: { ...cleanEnv(), TMPDIR: join(work, 't'), HOME: join(work, 'home'), SHELL: '/bin/bash', VISUAL: editor, EDITOR: editor }, stdio: ['ignore', wlog, wlog] })
    env.procs.push(worker)
    env.workerPid = worker.pid
    const end = Date.now() + 20000
    while (Date.now() < end) {
      const r = await A.call('GET', `/workers?nodeId=${env.devFolder}`)
      if (r.status === 200 && Array.isArray(r.body) && r.body.length) {
        env.instKey = r.body[0].instanceKey // main#sub
        await sleep(700) // SYNC 처리 여유
        return env.instKey
      }
      await sleep(200)
    }
    throw new Error('worker가 접속 안 함: ' + readFileSync(env.wrkLog, 'utf8').split('\n').slice(-6).join(' | '))
  }

  // supervisor 로그에서 패닉·5xx 흔적(비밀번호·키는 안 찍힘)
  env.supervisorLogProblems = () => readFileSync(env.supervisorLog, 'utf8').split('\n').filter((l) => /panic|\b5\d\d\b.*(GET|POST|PATCH|PUT|DELETE)|(GET|POST|PATCH|PUT|DELETE).*\b5\d\d\b/i.test(l)).slice(0, 5)
  env.viteLogText = () => readFileSync(env.viteLog, 'utf8')
  return env
}
