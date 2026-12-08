import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bindModeFocus, setDeskMode } from './deskMode'

// node 환경: 포커스만 흉내(activeElement·focus·blur·isConnected)
class FakeEl {
  isConnected = true
  focus() {
    doc.activeElement = this
  }
  blur() {
    if (doc.activeElement === this) doc.activeElement = doc.body
  }
}
const doc: { body: object; activeElement: object | null } = { body: {}, activeElement: null }

describe('작업K·MF1(모드 포커스): 들어가면 포커스·고른 카드 해제, 폰 키보드가 열려 있었을 때만 나올 때 되돌림', () => {
  let pick: string | undefined, kb: boolean, kept: number, unbind: () => void
  beforeEach(() => {
    Object.assign(globalThis, { HTMLElement: FakeEl, document: doc })
    doc.activeElement = doc.body
    pick = undefined
    kb = false
    kept = 0
    unbind = bindModeFocus({ kbOpen: () => kb, keepCam: () => void kept++, pick: () => pick, setPick: (id) => void (pick = id) })
  })
  afterEach(() => {
    setDeskMode('normal')
    unbind()
  })

  it('PC: 들어가면 둘 다 풀리고, 나와도 안 되돌림(카메라가 터미널로 안 감)', () => {
    const term = new FakeEl()
    term.focus()
    pick = '7'
    setDeskMode('cam')
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
    setDeskMode('normal')
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
  })

  it('폰 키보드 열린 채: 들어가면 둘 다 풀리고(카메라 먼저 붙잡음), 나오면 둘 다 되돌림(KQ2b)', () => {
    const term = new FakeEl()
    term.focus()
    pick = '7'
    kb = true
    setDeskMode('sel')
    expect(kept).toBe(1)
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
    kb = false
    setDeskMode('normal')
    expect(doc.activeElement).toBe(term)
    expect(pick).toBe('7')
  })

  it('포커스 없이 고른 카드만 있으면: 해제만, 나와도 안 되돌림', () => {
    pick = '3'
    setDeskMode('cam')
    expect(pick).toBeUndefined()
    setDeskMode('normal')
    expect(pick).toBeUndefined()
  })

  it('폰: 모드 안에서 다른 카드를 골랐거나 다른 칸에 포커스를 줬으면 그대로', () => {
    const term = new FakeEl(), other = new FakeEl()
    term.focus()
    pick = '7'
    kb = true
    setDeskMode('cam')
    other.focus()
    setDeskMode('normal')
    expect(doc.activeElement).toBe(other)
    expect(pick).toBeUndefined()
  })

  it('카메라 -> 선택으로 바로 바꾸면 기억은 처음 것 그대로(기본으로 올 때 한 번만 되돌림)', () => {
    const term = new FakeEl()
    term.focus()
    pick = '7'
    kb = true
    setDeskMode('cam')
    setDeskMode('sel')
    setDeskMode('normal')
    expect(doc.activeElement).toBe(term)
    expect(pick).toBe('7')
  })
})
