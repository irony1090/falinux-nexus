import { describe, expect, it } from 'vitest'
import type { TransferInfo } from '@/feature/worker/api/transfer.api'
import { transferCounts, transferDest, transferLabel, transferPercent, transferSize } from './transferText'

const t = (p: Partial<TransferInfo>): TransferInfo => ({ id: 'a', kind: 'upload', instanceKey: 'd#1', dir: '/tmp', name: 'f', size: 100, done: 0, phase: 'upload', state: 'running', startedAt: 0, ...p })

describe('전송 줄 글자', () => {
  it('단계·결과 글자', () => {
    expect(transferLabel(t({}))).toBe('올리는 중')
    expect(transferLabel(t({ phase: 'send' }))).toBe('장비로 보내는 중')
    expect(transferLabel(t({ state: 'done' }))).toBe('완료')
    expect(transferLabel(t({ state: 'aborted' }))).toBe('중단됨')
    expect(transferLabel(t({ state: 'failed', code: 'is_dir' }))).toBe('같은 이름 폴더 있음')
    expect(transferLabel(t({ state: 'failed' }))).toBe('실패')
  })

  it('%: 완료 100, 크기 모름 undefined, 빈 파일 0', () => {
    expect(transferPercent(t({ done: 33 }))).toBe(33)
    expect(transferPercent(t({ state: 'done' }))).toBe(100)
    expect(transferPercent(t({ size: -1, done: 5 }))).toBeUndefined()
    expect(transferPercent(t({ size: 0 }))).toBe(0)
  })

  it('크기·받을 곳', () => {
    expect(transferSize(t({ size: -1, done: 10 }))).toBe('10 B')
    expect(transferDest(t({}))).toBe('d#1 : /tmp')
    expect(transferDest(t({ kind: 'copy', fromKey: 'e#1' }))).toBe('e#1 → d#1 : /tmp')
  })

  it('알약 수', () => {
    expect(transferCounts([t({}), t({ state: 'failed' }), t({ state: 'done' }), t({})])).toEqual({ running: 2, failed: 1 })
  })
})
