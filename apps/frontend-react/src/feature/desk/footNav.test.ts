import { describe, expect, it } from 'vitest'
import { stepBox } from './footNav'

const b = (id: string, left: number, top: number, w: number, h: number) => ({ id, box: { left, top, right: left + w, bottom: top + h } })
// 알림 패널(폭 400): 탭 줄, 그 아래 알림 두 줄(줄 몸통 + 줄 안 [열기] + 오른쪽 지우기)
const all = [
  b('tab1', 0, 0, 80, 36), b('tab2', 81, 0, 50, 36), b('clear', 340, 0, 60, 36),
  b('row1', 60, 37, 300, 70), b('open1', 120, 85, 24, 14), b('del1', 368, 45, 32, 24),
  b('row2', 60, 108, 300, 70), b('del2', 368, 116, 32, 24),
]
const go = (from: string, dir: 'left' | 'right' | 'up' | 'down') => stepBox(all.find((x) => x.id === from)!.box, all, dir)?.id

describe('알림 패널 화살표(보이는 방향)', () => {
  it('좌우 = 같은 줄에서만', () => {
    expect([go('tab1', 'right'), go('tab2', 'right'), go('clear', 'left'), go('tab1', 'left'), go('row1', 'right'), go('del1', 'left'), go('del1', 'right')]).toEqual(['tab2', 'clear', 'tab2', undefined, 'del1', 'row1', undefined])
  })
  it('위아래 = 가까운 줄, 줄 안 단추는 아래로 들어가고 위로 나옴', () => {
    expect([go('tab1', 'down'), go('row1', 'down'), go('open1', 'down'), go('open1', 'up'), go('row2', 'up'), go('row1', 'up')]).toEqual(['row1', 'open1', 'row2', 'row1', 'row1', 'tab2'])
  })
  it('지우기 단추끼리 이어 감, 맨 아래 = 없음(닫기)', () => {
    expect([go('clear', 'down'), go('del1', 'down'), go('del2', 'up'), go('row2', 'down'), go('del2', 'down')]).toEqual(['row1', 'del2', 'del1', undefined, undefined])
  })
})
