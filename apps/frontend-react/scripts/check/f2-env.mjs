// F2 시험 환경: 임시 DB + supervisor(5051) + 두 번째 vite(5062)를 띄우고 끝나면 자기 프로세스만 정리한다. 개발 서버(8021·8022)·8013은 건드리지 않는다.
// 같은 짜임 = scripts/check/supervisor/cards.py(임시 DB·supervisor 띄우기·계정 만들기). 환경변수: SUPERVISOR_BIN(빌드 건너뜀) KEEP=1(작업 폴더·로그 남김)
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const FRONT = join(HERE, '../..')
export const CORE = join(FRONT, '../core')
export const SUPERVISOR_PORT = Number(process.env.SUPERVISOR_PORT) || 5051 // 다른 작업이 5051을 쓰고 있으면 바꿔 돌림
// 5061은 브라우저·fetch가 막는 포트(SIP 예약, ERR_UNSAFE_PORT)라 못 씀 -> 5062
export const WEB_PORT = Number(process.env.WEB_PORT) || 5062
export const SUPERVISOR_URL = `http://127.0.0.1:${SUPERVISOR_PORT}`
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`
const DB = 'nexus_f2desk_tmp'
export const PW = 'pw-1234-check' // 임시 DB의 시험 계정 공용(저장소 cards.py와 같은 값, 출력하지 않음)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE')))

export function psql(sql, db = DB) {
  const r = spawnSync('docker', ['exec', 'postgres15', 'psql', '-U', 'irony', '-d', db, '-v', 'ON_ERROR_STOP=1', '-qAtc', sql], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error('psql 실패: ' + (r.stderr || '').trim())
  return (r.stdout || '').trim()
}

export const portFree = (port) =>
  new Promise((resolve) => {
    const s = net.createServer()
    s.once('error', () => resolve(false))
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)))
  })

export async function waitHttp(url, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(1000) })
      return true
    } catch {
      await sleep(200)
    }
  }
  return false
}

// 쿠키를 직접 들고 다니는 API 호출기(계정 하나 = 하나). 5xx는 모아 둔다
export class Api {
  constructor(env, name) {
    this.env = env
    this.name = name
    this.cookies = new Map()
    this.uid = 0
  }
  async call(method, path, body, tab) {
    const headers = { 'User-Agent': 'f2chk/1.0' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (tab) headers['X-Tab-Id'] = tab
    if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    let res
    try {
      res = await fetch(SUPERVISOR_URL + '/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) })
    } catch (e) {
      return { status: 0, body: String(e) }
    }
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';')
      const i = kv.indexOf('=')
      if (i > 0) this.cookies.set(kv.slice(0, i).trim(), kv.slice(i + 1).trim())
    }
    const text = await res.text()
    if (res.status >= 500) this.env.serverErrors.push(`${method} ${path} ${res.status} ${text.slice(0, 100)}`)
    let parsed = text
    try {
      parsed = text ? JSON.parse(text) : null
    } catch {}
    return { status: res.status, body: parsed }
  }
  // 없어도 되는 값을 빼고 성공(2xx)이 아니면 던짐
  async must(method, path, body, tab) {
    const r = await this.call(method, path, body, tab)
    if (r.status < 200 || r.status >= 300) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body)?.slice(0, 160)}`)
    return r.body
  }
}

export async function startEnv(log = console.log) {
  const env = { serverErrors: [], work: '', stopped: false, procs: [], viteLog: '', supervisorLog: '' }
  const work = (env.work = mkdtempSync('/tmp/f2desk-')) // 보관 프로세스 소켓 경로(107바이트) 제한 때문에 짧은 /tmp 폴더
  for (const d of ['bin', 't', 'view-cache', 'update-store']) mkdirSync(join(work, d))
  env.supervisorLog = join(work, 'supervisor.log')
  env.viteLog = join(work, 'vite.log')

  const stop = async () => {
    if (env.stopped) return
    env.stopped = true
    for (const p of env.procs.reverse()) {
      if (p.exitCode !== null || p.signalCode) continue
      p.kill('SIGTERM')
      for (let i = 0; i < 50 && p.exitCode === null && !p.signalCode; i++) await sleep(100)
      if (p.exitCode === null && !p.signalCode) p.kill('SIGKILL')
    }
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

    // 1. supervisor 빌드(SUPERVISOR_BIN으로 건너뜀)
    let bin = process.env.SUPERVISOR_BIN
    if (!bin) {
      bin = join(work, 'bin/supervisor')
      const b = spawnSync('go', ['build', '-o', bin, './cmd/supervisor'], { cwd: CORE, encoding: 'utf8' })
      if (b.status !== 0) throw new Error('supervisor 빌드 실패: ' + (b.stderr || '').slice(0, 400))
    }

    // 2. 임시 DB + 환경 파일(개발 설정에서 DB·키만 가져오고 메일은 끔)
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
    const supervisor = spawn(bin, ['-env', envFile], { cwd: work, env: { ...cleanEnv(), TMPDIR: join(work, 't') }, stdio: ['ignore', dlog, dlog] })
    env.procs.push(supervisor)
    env.supervisorPid = supervisor.pid
    if (!(await waitHttp(SUPERVISOR_URL + '/', 20000))) throw new Error('supervisor가 안 뜸: ' + readFileSync(env.supervisorLog, 'utf8').split('\n').slice(-6).join(' | '))

    // 4. 두 번째 vite(`PORT=5062 SUPERVISOR_URL=... vite`, 개발 서버 8021과 따로)
    const vbin = join(FRONT, 'node_modules/.bin/vite')
    if (!existsSync(vbin)) throw new Error('vite가 없음: npm install 필요')
    const vlog = openSync(env.viteLog, 'a')
    const vite = spawn(vbin, ['--bypass-lock'], { cwd: FRONT, env: { ...cleanEnv(), PORT: String(WEB_PORT), SUPERVISOR_URL }, stdio: ['ignore', vlog, vlog] })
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
    if (r.body?.signupPending) psql(`UPDATE users SET signup_expires_at = NULL, email_verified_at = NOW() WHERE identification = '${name}'`)
    const s = await c.call('POST', '/users/session', { identification: name, password: PW })
    if (s.status !== 200) throw new Error(`로그인 ${name}: ${s.status} ${JSON.stringify(s.body)}`)
    c.uid = s.body.id
    return c
  }
  // supervisor 로그에서 패닉·5xx 흔적(비밀번호·키는 안 찍힘)
  env.supervisorLogProblems = () => readFileSync(env.supervisorLog, 'utf8').split('\n').filter((l) => /panic|\b5\d\d\b.*(GET|POST|PATCH|PUT|DELETE)|(GET|POST|PATCH|PUT|DELETE).*\b5\d\d\b/i.test(l)).slice(0, 5)
  env.viteLogText = () => readFileSync(env.viteLog, 'utf8')
  return env
}

export const mkNode = async (api, kind, name, { parent, dev, content } = {}) => {
  const body = { kind, name }
  if (parent !== undefined) body.parentId = parent
  if (dev) body.deviceKey = dev
  if (content !== undefined) body.content = content
  return (await api.must('POST', '/nodes', body)).id
}
