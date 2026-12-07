import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router (group "/env-presets"·"/env-vars") — 본인 것만(남의 id = 404). 결정 = vault REF-user-env.md

export type EnvVar = { id: number; name: string; value: string; enabled: boolean }
export type EnvPreset = { id: number; name: string; isDefault: boolean; vars: EnvVar[] } // vars = 만든 순서
export type EnvDevice = { instance: string; os: string; names: string[] | null } // names null = 옛 worker(확인 불가)

const data = <T>(r: AxiosResponse<T>): T => r.data

// 목록 순서 = 위쪽이 이김
export const listEnvPresets = () => BaseAxios.get<EnvPreset[]>('/env-presets').then(data).catch(throwCatch)
export const createEnvPreset = (name: string) => BaseAxios.post<EnvPreset>('/env-presets', { name }).then(data).catch(throwCatch)
export const patchEnvPreset = (id: number, body: { name?: string; isDefault?: boolean }) => BaseAxios.patch<EnvPreset>(`/env-presets/${id}`, body).then(data).catch(throwCatch)
export const deleteEnvPreset = (id: number) => BaseAxios.delete(`/env-presets/${id}`).then(() => undefined).catch(throwCatch)
// 원본 바로 아래에 "<원본> 복사"
export const copyEnvPreset = (id: number) => BaseAxios.post<EnvPreset>(`/env-presets/${id}/copy`).then(data).catch(throwCatch)
// ids = 내 프리셋 전부, 새 순서
export const orderEnvPresets = (ids: number[]) => BaseAxios.put<EnvPreset[]>('/env-presets/order', { ids }).then(data).catch(throwCatch)

export const addEnvVar = (presetId: number, body: { name: string; value: string; enabled?: boolean }) =>
  BaseAxios.post<EnvVar>(`/env-presets/${presetId}/vars`, body).then(data).catch(throwCatch)
export const patchEnvVar = (id: number, body: { name?: string; value?: string; enabled?: boolean }) => BaseAxios.patch<EnvVar>(`/env-vars/${id}`, body).then(data).catch(throwCatch)
export const deleteEnvVar = (id: number) => BaseAxios.delete(`/env-vars/${id}`).then(() => undefined).catch(throwCatch)

// 지금 접속한 내 장비 instance의 env 이름 목록(값 없음)
export const listEnvDevices = () => BaseAxios.get<EnvDevice[]>('/env-presets/devices').then(data).catch(throwCatch)
