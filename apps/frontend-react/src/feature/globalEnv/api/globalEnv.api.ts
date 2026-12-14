import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router/globalEnv.go("/admin/env") — vault REF-global-env.md
// 셸에 들어가는 순서(앞이 이김, GE-4): 장비 자신의 환경 > 서버 값 > 회원 프리셋 > 관리자 변수(꺼진 것 빼고). 새로 여는 셸부터

// 서버 값(관리되는 이름: NEXUS_PUSH_URL·NEXUS_SERVICE_GUIDE). value = 직접 값(null = 자동), auto = 지금 계산한 자동 값(null = 자동으로는 안 들어감)
export type ServerEnv = { name: string; value: string | null; auto: string | null }
export type GlobalVar = { id: number; name: string; value: string; enabled: boolean; updatedAt: number } // updatedAt = Unix 초
export type GlobalEnv = { server: ServerEnv[]; vars: GlobalVar[] } // vars = 이름 순(대소문자 무시)
export type GlobalVarForm = { name: string; value: string; enabled?: boolean } // enabled 생략 = 켬

// 늘 들어가지만 관리하지 않는 값(화면 참고용, 서버 응답에 없음)
export const FIXED_ENV: readonly { name: string; note: string }[] = [
  { name: 'TERM', note: 'xterm-256color' },
  { name: 'NEXUS_PUSH_LINK', note: '터미널 카드마다' },
]

const data = <T>(r: AxiosResponse) => r.data as T
const BASE = '/admin/env'

export const getGlobalEnv = () => BaseAxios.get(BASE).then(data<GlobalEnv>).catch(throwCatch)
// 400 = 이름 규칙(영문·숫자·_, 숫자로 시작 못 함, 128자)·TERM·NEXUS_PUSH_LINK·서버 값 이름 · 409 = 같은 이름(대소문자 무시)
export const createGlobalVar = (f: GlobalVarForm) => BaseAxios.post(BASE, f).then(data<GlobalVar>).catch(throwCatch)
export const patchGlobalVar = (id: number, patch: Partial<GlobalVarForm>) => BaseAxios.patch(`${BASE}/${id}`, patch).then(data<GlobalVar>).catch(throwCatch)
export const deleteGlobalVar = (id: number) => BaseAxios.delete(`${BASE}/${id}`).then(data<unknown>).catch(throwCatch)
// value null 또는 '' = 자동으로 되돌림
export const putServerEnv = (name: string, value: string | null) => BaseAxios.put(`${BASE}/server/${name}`, { value }).then(data<ServerEnv>).catch(throwCatch)
