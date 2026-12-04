import { expect, it } from 'vitest'
import type { WorkerDevice } from '@/feature/worker/api/worker.api'
import { agoText, deviceTitle, runsText } from './text'

it('agoText', () => {
  const now = 1_000_000_000
  const at = (d: number) => agoText(now / 1000 - d, now)
  expect([at(5), at(120), at(7200), at(200_000)]).toEqual(['방금', '2분 전', '2시간 전', '2일 전'])
})

it('runsText: 실행 중·끝남·치움', () => {
  expect(runsText([{ status: 'PROCESS' }, { status: 'PENDING', hidden: true }, { status: 'FAILED' }])).toBe('실행 중 2 · 끝남 1 · 치움 1')
  expect(runsText([{ status: 'COMPLETED' }])).toBe('끝남 1')
})

it('deviceTitle: 없음·접속한 적 없음·인스턴스 목록', () => {
  const dev: WorkerDevice = { mainKey: 'k', online: 1, instances: [{ mainKey: 'k', subKey: '1', instanceKey: 'k#1', os: 'linux', online: true, firstSeen: 0, lastSeen: 0 }] }
  const map = new Map([['k', dev]])
  expect(deviceTitle(map, null)).toBe('지정된 장비 없음')
  expect(deviceTitle(map, 'z', '위')).toBe("z — 상위 폴더 '위'에서 상속\n접속한 적 없음")
  expect(deviceTitle(map, 'k')).toBe('k\n접속 1 · 끊김 0\n● #1 (Linux)  접속 중')
})
