// F4 시험 환경: f3-env와 같은 짜임(임시 DB + supervisor 5051 + 두 번째 vite 5062 + 시험용 worker 장비 f4-chk) + 장비 카드가 볼 파일 만들기.
// 끝나면 자기가 띄운 프로세스와 임시 DB·작업 폴더만 정리한다. 개발 서버(8021·8022)·8012·8013·systemd 서비스는 안 건드림.
// 환경변수: SUPERVISOR_BIN·WORKER_BIN(빌드 건너뜀) KEEP=1(작업 폴더·로그 남김) F4_VITE_CACHE(vite 의존성 캐시 폴더)
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { Api, CORE, SUPERVISOR_PORT, SUPERVISOR_URL, FRONT, PW, WEB_PORT, WEB_URL, cleanEnv, mkNode, portFree, psql, waitHttp } from './f2-env.mjs'
import { leftovers } from './f3-env.mjs'

export { Api, SUPERVISOR_URL, PW, WEB_URL, mkNode, leftovers }
export const DB = process.env.F4_DB || 'nexus_f4cards_tmp' // 동시에 돌릴 때 줄마다 다르게(SUPERVISOR_PORT·WEB_PORT와 함께)
export const MAIN = 'f4-chk' // 시험용 장비 이름(개발 worker desk-dev와 다름)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export const dbExists = () => psql(`SELECT 1 FROM pg_database WHERE datname = '${DB}'`, 'workspace') === '1'

export async function startEnv(log = console.log) {
  const env = { serverErrors: [], work: '', stopped: false, procs: [], viteLog: '', supervisorLog: '', wrkLog: '' }
  const work = (env.work = mkdtempSync('/tmp/f4cards-')) // 보관 프로세스 소켓 경로(107바이트) 제한 때문에 짧은 /tmp 폴더
  for (const d of ['bin', 't', 'view-cache', 'update-store', 'wrk', 'home', 'fx']) mkdirSync(join(work, d))
  env.supervisorLog = join(work, 'supervisor.log')
  env.viteLog = join(work, 'vite.log')
  env.wrkLog = join(work, 'wrk.log')
  env.fx = join(work, 'fx')
  for (const f of ['.bashrc', '.bash_profile', '.profile']) writeFileSync(join(work, 'home', f), "PS1='f4$ '\nunset HISTFILE\n")

  const stop = async () => {
    if (env.stopped) return
    env.stopped = true
    for (const p of [...env.procs].reverse()) {
      if (p.exitCode !== null || p.signalCode) continue
      p.kill('SIGTERM')
      for (let i = 0; i < 50 && p.exitCode === null && !p.signalCode; i++) await sleep(100)
      if (p.exitCode === null && !p.signalCode) p.kill('SIGKILL')
    }
    // worker가 띄운 셸·스크립트 중 이 작업 폴더 것만(명령줄·환경에 폴더 경로) PID로 마저 정리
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
    // vite 캐시(node_modules/.vite)를 같이 쓰므로 실행 중 재최적화 = 화면이 다시 로드됨 -> 그 실행은 믿지 않음
    try {
      if (/optimized dependencies changed/i.test(readFileSync(env.viteLog, 'utf8'))) log('WARN vite 재최적화(reload) 발생: 이 실행은 다시 돌릴 것')
    } catch {}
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
    env.workerBin = bins.worker

    // 임시 DB + supervisor 환경 파일(개발 설정에서 DB·키만 가져오고 메일은 끔)
    psql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`, 'workspace')
    psql(`CREATE DATABASE ${DB} OWNER irony`, 'workspace')
    const dev = readFileSync(join(CORE, 'cmd/supervisor/dev.env'), 'utf8').split('\n')
    const keep = dev.filter((l) => /^(DB_USER|DB_PASS|DB_HOST|DB_PORT|SESSION_KEY|KEY_SECRET|WORKER_PATH)=/.test(l))
    keep.push(`PORT=${SUPERVISOR_PORT}`, 'IP=127.0.0.1', `DB_NAME=${DB}`, `VIEW_CACHE_DIR="${work}/view-cache"`, `UPDATE_STORE_DIR="${work}/update-store"`, 'BREVO_API_KEY=', `PUBLIC_URL=${SUPERVISOR_URL}`)
    const envFile = join(work, 'supervisor.env')
    writeFileSync(envFile, keep.join('\n') + '\n')
    chmodSync(envFile, 0o600)

    const dlog = openSync(env.supervisorLog, 'a')
    const supervisor = spawn(bins.supervisor, ['-env', envFile], { cwd: work, env: { ...cleanEnv(), TMPDIR: join(work, 't') }, stdio: ['ignore', dlog, dlog] })
    env.procs.push(supervisor)
    env.supervisorPid = supervisor.pid
    if (!(await waitHttp(SUPERVISOR_URL + '/', 20000))) throw new Error('supervisor가 안 뜸: ' + readFileSync(env.supervisorLog, 'utf8').split('\n').slice(-6).join(' | '))

    const vbin = join(FRONT, 'node_modules/.bin/vite')
    if (!existsSync(vbin)) throw new Error('vite가 없음: npm install 필요')
    const vlog = openSync(env.viteLog, 'a')
    // 개발 서버(8021)가 떠 있으면 vite의 command-lock이 두 번째 실행을 막는다 -> --bypass-lock(8021은 안 건드림)
    // F4_VITE_CACHE(폴더) = 의존성 캐시를 따로 씀: 떠 있는 개발 vite와 node_modules/.vite를 같이 쓰면 서로의 화면이 다시 로드될 수 있음
    const vargs = ['--bypass-lock', ...(process.env.F4_VITE_CACHE ? ['--config', join(FRONT, 'scripts/check/vite-cache.config.mjs')] : [])]
    const vite = spawn(vbin, vargs, { cwd: FRONT, env: { ...cleanEnv(), PORT: String(WEB_PORT), SUPERVISOR_URL, TMPDIR: join(work, 't') }, stdio: ['ignore', vlog, vlog] })
    env.procs.push(vite)
    env.vitePid = vite.pid
    if (!(await waitHttp(WEB_URL + '/', 30000))) throw new Error('vite가 안 뜸: ' + readFileSync(env.viteLog, 'utf8').split('\n').slice(-6).join(' | '))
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

  // 시험용 worker: 장비 만들기 -> worker 환경 파일 -> 실행. 접속하면 인스턴스 키(main#sub)를 돌려줌
  env.startWorker = async (A) => {
    const dev = await A.must('POST', '/devices', { mainKey: MAIN })
    const wenv = join(work, 'wrk/env')
    writeFileSync(wenv, `WS_SCHEME="ws"\nWS_HOST="127.0.0.1:${SUPERVISOR_PORT}"\nSQLITE="${work}/wrk/worker.db"\nNAME="${MAIN}"\nAPI_KEY="${dev.apiKey}"\n`)
    chmodSync(wenv, 0o600)
    // 편집기 = 파일을 안 고치고 오래 도는 대체물(터미널 카드가 뜨는지만 봄)
    const editor = join(work, 'wrk/editor.sh')
    writeFileSync(editor, '#!/bin/sh\necho EDITOR "$@"\nwhile true; do sleep 0.2; done\n')
    chmodSync(editor, 0o755)
    const wlog = openSync(env.wrkLog, 'a')
    const worker = spawn(env.workerBin, ['-env', wenv], { cwd: join(work, 'wrk'), env: { ...cleanEnv(), TMPDIR: join(work, 't'), HOME: join(work, 'home'), SHELL: '/bin/bash', VISUAL: editor, EDITOR: editor }, stdio: ['ignore', wlog, wlog] })
    env.procs.push(worker)
    env.workerPid = worker.pid
    const probe = await mkNode(A, 'FOLDER', 'env-probe', { dev: MAIN })
    const end = Date.now() + 20000
    while (Date.now() < end) {
      const r = await A.call('GET', `/workers?nodeId=${probe}`)
      if (r.status === 200 && Array.isArray(r.body) && r.body.length) {
        env.instKey = r.body[0].instanceKey
        await A.must('DELETE', `/nodes/${probe}`)
        await sleep(700) // SYNC 처리 여유
        return env.instKey
      }
      await sleep(200)
    }
    throw new Error('worker가 접속 안 함: ' + readFileSync(env.wrkLog, 'utf8').split('\n').slice(-6).join(' | '))
  }

  // supervisor 로그의 패닉·5xx 줄. "context canceled" = 화면 이동으로 브라우저가 끊은 요청이라 따로 셈(실패 아님, 건수만 알림)
  const logHits = () => readFileSync(env.supervisorLog, 'utf8').split('\n').filter((l) => /panic|\b5\d\d\b.*(GET|POST|PATCH|PUT|DELETE)|(GET|POST|PATCH|PUT|DELETE).*\b5\d\d\b/i.test(l))
  env.supervisorLogProblems = () => logHits().filter((l) => !/context canceled/.test(l)).slice(0, 5)
  env.supervisorLogCanceled = () => logHits().filter((l) => /context canceled/.test(l))
  env.viteLogText = () => readFileSync(env.viteLog, 'utf8')
  // 아직 살아 있는 내 자식 프로세스(headless 브라우저 포함) — 끝날 때 0이어야 함
  env.children = () =>
    readdirSync('/proc').filter((p) => {
      if (!/^\d+$/.test(p)) return false
      try {
        const st = readFileSync(`/proc/${p}/stat`, 'utf8')
        const [state, ppid] = st.slice(st.lastIndexOf(')') + 2).split(' ')
        return state !== 'Z' && Number(ppid) === process.pid
      } catch {
        return false
      }
    })
  return env
}

// ===== 시험 파일 =====

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
export function png(w, h) {
  const rows = Buffer.alloc(h * (1 + w * 3))
  for (let y = 0, i = 0; y < h; y++) {
    rows[i++] = 0
    for (let x = 0; x < w; x++) {
      rows[i++] = x % 256
      rows[i++] = (y * 2) % 256
      rows[i++] = 160
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const len = Buffer.alloc(4), crc = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

export const hasFfmpeg = () => spawnSync('ffmpeg', ['-version'], { env: cleanEnv() }).status === 0
function ffmpeg(out, seconds, codec) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=320x240:rate=25:duration=${seconds}`, ...codec, '-pix_fmt', 'yuv420p', '-g', '25', out], { env: cleanEnv(), encoding: 'utf8', timeout: 120000 })
  return r.status === 0
}

const put = (path, data) => writeFileSync(path, data)
const dir = (path) => (mkdirSync(path, { recursive: true }), path)
const num = (i) => String(i).padStart(3, '0')

// 반환 = 폴더 좌표. videos = 만들어진 영상(ffmpeg 없으면 빈 객체 -> 영상 묶음은 건너뜀)
export function makeFixtures(env) {
  const root = env.fx
  const work = dir(join(root, 'work'))
  put(join(work, 'hello.txt'), 'hello from f4-device\n')
  put(join(dir(join(work, 'sub')), 'inner.txt'), 'inner\n')
  put(join(work, 'bin.dat'), Buffer.from('ab\0cd\0'))
  put(join(work, 'run.sh'), '#!/bin/sh\necho F4-RUN-OK in $(pwd)\nsleep 3\n')
  chmodSync(join(work, 'run.sh'), 0o755)
  symlinkSync('sub', join(work, 'linkdir'))
  symlinkSync('hello.txt', join(work, 'linkfile'))
  symlinkSync('nowhere', join(work, 'broken'))
  const many = dir(join(work, 'many'))
  for (let i = 1; i <= 600; i++) put(join(many, `f${num(i)}.txt`), '')
  dir(join(work, 'ro'))
  chmodSync(join(work, 'ro'), 0o555) // 올리기 실패용
  dir(join(work, 'dest'))
  put(join(work, 'pic.png'), png(240, 160))

  const up = dir(join(root, 'up'))
  put(join(up, 'up1.txt'), 'upload one\n')
  put(join(up, 'big.bin'), Buffer.alloc(12_000_000, 7))

  const view = dir(join(root, 'view'))
  put(join(view, 'big.png'), png(1600, 1200))
  put(join(view, 'small.png'), png(200, 120))
  put(join(view, 'nosize.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200" fill="#357"/></svg>\n')
  put(join(view, 'note.txt'), 'not an image\n')
  put(join(view, 'bad.png'), 'this is not a png\n')
  put(join(view, 'broken.mp4'), 'this is not a video\n') // 서버는 받아 주고 브라우저는 못 푸는 것
  const videos = {}
  if (hasFfmpeg()) {
    if (ffmpeg(join(view, 'x.mp4'), 30, ['-c:v', 'libx264', '-preset', 'ultrafast', '-movflags', '+faststart'])) videos.mp4 = join(view, 'x.mp4')
    if (ffmpeg(join(view, 'x.webm'), 20, ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '300k'])) videos.webm = join(view, 'x.webm')
    if (ffmpeg(join(view, 'hevc.mp4'), 3, ['-c:v', 'libx265', '-preset', 'ultrafast', '-tag:v', 'hvc1', '-x265-params', 'log-level=error'])) videos.hevc = join(view, 'hevc.mp4')
  }

  const drag = dir(join(root, 'drag'))
  const a = dir(join(drag, 'a')), b = dir(join(drag, 'b'))
  put(join(a, 'hello.txt'), 'drag me\n')
  dir(join(a, 'sub'))
  put(join(a, 'pic.png'), png(240, 160))

  return { root, work, up, view, videos, dragA: a, dragB: b, many }
}

// 시험이 만든 파일이 남지 않았는지 볼 때
export const listDir = (p) => (existsSync(p) ? readdirSync(p).sort() : [])
