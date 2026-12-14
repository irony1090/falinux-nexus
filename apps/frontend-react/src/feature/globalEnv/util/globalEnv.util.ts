import { checkVarName, nameKey } from '@/feature/env/env.util'
import { FIXED_ENV, type GlobalEnv, type GlobalVarForm, type ServerEnv } from '../api/globalEnv.api'

// GE 화면 순수 함수 — 이름 규칙은 서버를 미리 비춰 볼 뿐, 최종 판정(겹침 409 포함)은 서버

const SERVER_NAMES = ['NEXUS_PUSH_URL', 'NEXUS_SERVICE_GUIDE']

// 관리자 변수 이름: 문제가 없으면 ''
export function checkGlobalName(name: string): string {
  const bad = checkVarName(name)
  if (bad) return bad
  const key = nameKey(name)
  if (SERVER_NAMES.includes(key)) return `서버 값 이름입니다 — 위 '서버 값'에서 고칩니다(${key})`
  const fixed = FIXED_ENV.find((f) => nameKey(f.name) === key)
  return fixed ? `늘 들어가는 값이라 쓸 수 없습니다(${fixed.name})` : ''
}

export const envSummary = (d: GlobalEnv) =>
  `관리자 변수 ${d.vars.length} · 꺼짐 ${d.vars.filter((v) => !v.enabled).length} · 서버 값 직접 ${d.server.filter((s) => s.value !== null).length}`

export type Fields = { name: string; value: string }

// 고친 칸만. null = 보낼 것 없음
export function varPatch(base: Fields, draft: Fields): Partial<GlobalVarForm> | null {
  const out: Partial<GlobalVarForm> = {}
  if (draft.name !== base.name) out.name = draft.name
  if (draft.value !== base.value) out.value = draft.value
  return Object.keys(out).length ? out : null
}

// 서버 값 줄: direct = 직접 값, auto = 자동 값이 들어감, none = 자동으로는 안 들어감
export function serverShown(s: ServerEnv): { mode: 'direct' | 'auto' | 'none'; text: string } {
  if (s.value !== null) return { mode: 'direct', text: s.value }
  return s.auto === null ? { mode: 'none', text: '자동으로는 안 들어감' } : { mode: 'auto', text: s.auto }
}
