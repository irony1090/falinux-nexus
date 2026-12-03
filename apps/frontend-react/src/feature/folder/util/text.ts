import type { RunResponse } from '@/feature/node/api/node.api'
import type { WorkerDevice } from '@/feature/worker/api/worker.api'
import { osName } from '@/feature/worker/util/workerOs'

// 폴더 카드의 글(Vue presenceView.agoText · FolderTileBody의 deviceTitle·runsText)

export const agoText = (sec: number, now = Date.now()) => {
  const d = Math.max(0, Math.floor(now / 1000) - sec)
  if (d < 60) return '방금'
  if (d < 3600) return `${Math.floor(d / 60)}분 전`
  if (d < 86400) return `${Math.floor(d / 3600)}시간 전`
  return `${Math.floor(d / 86400)}일 전`
}

// 장비 칩·라벨 툴팁: 접속 수 + 인스턴스 목록(RS5(표시 위치) ③). from = 상속해 준 상위 폴더 이름
export const deviceTitle = (devices: ReadonlyMap<string, WorkerDevice>, key: string | null | undefined, from?: string) => {
  if (!key) return '지정된 장비 없음'
  const d = devices.get(key)
  const head = [key, from && `상위 폴더 '${from}'에서 상속`].filter(Boolean).join(' — ')
  if (!d) return `${head}\n접속한 적 없음`
  const lines = d.instances.map((i) => `${i.online ? '●' : '○'} ${i.label ? `${i.label} ` : ''}#${i.subKey} (${osName(i.os)})  ${i.online ? '접속 중' : agoText(i.lastSeen)}`)
  return [`${head}\n접속 ${d.online} · 끊김 ${d.instances.length - d.online}`, ...lines].join('\n')
}

// 아직 끝나지 않은 process(term.store의 isRunning과 같음 — 이 파일은 시험하려고 xterm을 끌어오지 않음)
export const isLive = (status: string) => status === 'PROCESS' || status === 'PENDING'

// 스크립트의 터미널 요약: 실행 중 n · 끝남 n · 치움 n
export const runsText = (runs: ReadonlyArray<Pick<RunResponse, 'status' | 'hidden'>>) => {
  const live = runs.filter((r) => isLive(r.status)).length
  const hidden = runs.filter((r) => r.hidden).length
  return [live && `실행 중 ${live}`, runs.length > live && `끝남 ${runs.length - live}`, hidden && `치움 ${hidden}`].filter(Boolean).join(' · ')
}
