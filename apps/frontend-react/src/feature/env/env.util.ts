import type { EnvDevice, EnvPreset, EnvVar } from './env.api'

// 환경 변수 프리셋의 순수 판정 — 서버 규칙을 미리 비춰 볼 뿐, 최종 판정은 서버(vault REF-user-env.md)

// ===== 검사(서버와 같은 규칙) =====

export const NAME_MAX = 128
export const VALUE_MAX_BYTES = 4096
export const PRESET_NAME_MAX = 40
export const PRESET_MAX = 32
export const VAR_MAX = 64
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
export const RESERVED_TEXT = 'NEXUS_로 시작하는 이름과 TERM은 쓸 수 없습니다'

const chars = (s: string) => [...s].length // 서버는 글자(rune) 수

// 변수 이름: 문제가 없으면 ''
export function checkVarName(name: string): string {
  if (!name) return '이름을 입력하세요'
  if (chars(name) > NAME_MAX) return `이름은 ${NAME_MAX}자까지입니다`
  if (!NAME_RE.test(name)) return '이름은 영문·숫자·_만 쓰고 숫자로 시작할 수 없습니다'
  const up = name.toUpperCase()
  if (up.startsWith('NEXUS_') || up === 'TERM') return RESERVED_TEXT
  return ''
}

export function checkVarValue(value: string): string {
  if (value.includes('\0')) return '값에 NUL 문자를 넣을 수 없습니다'
  if (new TextEncoder().encode(value).length > VALUE_MAX_BYTES) return `값은 ${VALUE_MAX_BYTES}바이트까지입니다`
  return ''
}

// 프리셋 이름: 앞뒤 공백을 뺀 뒤 1~40자
export function checkPresetName(name: string): string {
  const v = name.trim()
  if (!v) return '이름을 입력하세요'
  if (chars(v) > PRESET_NAME_MAX) return `이름은 ${PRESET_NAME_MAX}자까지입니다`
  return ''
}

// 이름 비교 = 대소문자 무시(프리셋 안 겹침·장비 env 비교 모두)
export const nameKey = (name: string) => name.toUpperCase()

// 프리셋에 새로 넣을 변수 이름 — 형식 + 같은 프리셋 안 겹침
export function checkNewVarName(preset: EnvPreset, name: string): string {
  const bad = checkVarName(name)
  if (bad) return bad
  return preset.vars.some((v) => nameKey(v.name) === nameKey(name)) ? '이 프리셋에 같은 이름이 있습니다' : ''
}

// ===== 장비 env 이름 =====

// 장비 이름(표시용): main 키가 목록에서 하나뿐이면 main 키만, 아니면 instance 전체
export function deviceName(instance: string, all: readonly EnvDevice[]): string {
  const main = instance.slice(0, instance.lastIndexOf('#'))
  if (!main) return instance
  return all.filter((d) => d.instance.startsWith(main + '#')).length > 1 ? instance : main
}

// 이 이름이 env에 이미 있는 장비들(instance). names null(옛 worker)은 빠짐
export function devicesHaving(name: string, devices: readonly EnvDevice[]): string[] {
  const k = nameKey(name)
  return devices.filter((d) => d.names?.some((n) => nameKey(n) === k)).map((d) => d.instance)
}

// ===== 합치기 =====

// in = 들어감 · off = 꺼진 변수 · shadow = 위 프리셋의 같은 이름이 이김 · device = 들어가지만 일부 장비 env에 이미 있어 그 장비에선 건너뜀
export type RowState = 'in' | 'off' | 'shadow' | 'device'

export interface EnvRow {
  presetId: number
  v: EnvVar
  state: RowState
  winner?: string // shadow일 때 이긴 프리셋 이름
  devices: string[] // 이 이름이 env에 이미 있는 장비(instance)
}

export interface EnvMerge {
  rows: EnvRow[] // 켠 프리셋만, 목록 순서 · 변수 순서
  win: number // 들어가는 변수 수(in + device)
  shadow: number
  device: number
  unknown: string[] // 확인 불가 장비(names null)
}

// presets = 목록 순서(위쪽이 이김), on = 켠 프리셋 id, devices = 비교할 장비 env 이름 목록
export function mergeEnv(presets: readonly EnvPreset[], on: ReadonlySet<number>, devices: readonly EnvDevice[]): EnvMerge {
  const won = new Map<string, string>() // 이름 키 -> 이긴 프리셋 이름
  const out: EnvMerge = { rows: [], win: 0, shadow: 0, device: 0, unknown: devices.filter((d) => d.names === null).map((d) => d.instance) }
  for (const p of presets) {
    if (!on.has(p.id)) continue
    for (const v of p.vars) {
      const devs = devicesHaving(v.name, devices)
      if (!v.enabled) {
        out.rows.push({ presetId: p.id, v, state: 'off', devices: devs })
        continue
      }
      const k = nameKey(v.name)
      const winner = won.get(k)
      if (winner !== undefined) {
        out.rows.push({ presetId: p.id, v, state: 'shadow', winner, devices: devs })
        out.shadow++
        continue
      }
      won.set(k, p.name)
      out.win++
      if (devs.length) out.device++
      out.rows.push({ presetId: p.id, v, state: devs.length ? 'device' : 'in', devices: devs })
    }
  }
  return out
}

export const defaultIds = (presets: readonly EnvPreset[]) => new Set(presets.filter((p) => p.isDefault).map((p) => p.id))
export const allIds = (presets: readonly EnvPreset[]) => new Set(presets.map((p) => p.id))

// 끌어서 놓은 자리: ids에서 from을 빼고 to 앞(to = null이면 맨 끝)에 넣은 새 순서
export function moveId(ids: readonly number[], from: number, before: number | null): number[] {
  const rest = ids.filter((id) => id !== from)
  const i = before === null ? -1 : rest.indexOf(before)
  if (i < 0) return [...rest, from]
  return [...rest.slice(0, i), from, ...rest.slice(i)]
}
