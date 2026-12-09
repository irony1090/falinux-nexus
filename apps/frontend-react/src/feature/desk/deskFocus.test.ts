import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bindSpotDesk, closeSpotPanel, spotStore } from './camSpots'
import { bindDeskFocus } from './deskFocus'
import { deskMode, quickModeStore, setDeskMode } from './deskMode'

// node 환경: 포커스만 흉내(activeElement·focus·blur), 창 이벤트는 등록만 받음
class FakeEl {
  focus() {
    doc.activeElement = this
  }
  blur() {
    log.push('blur')
    if (doc.activeElement === this) doc.activeElement = doc.body
  }
}
const noop = () => {}
const doc = { body: {}, activeElement: null as object | null, addEventListener: noop, removeEventListener: noop }
let log: string[] = []

describe('MF2(탁자 포커스 규칙): 모드·위치 판에 들어가면 포커스·고른 카드 해제, 나올 때 안 되돌림', () => {
  let pick: string | undefined, kb: boolean, unbind: () => void, unspot: () => void
  beforeEach(() => {
    Object.assign(globalThis, { HTMLElement: FakeEl, document: doc, window: { addEventListener: noop, removeEventListener: noop } })
    doc.activeElement = doc.body
    log = []
    pick = undefined
    kb = false
    unbind = bindDeskFocus({ kbOpen: () => kb, keepCam: () => void log.push('keepCam'), dropPick: () => void (pick = undefined) })
    unspot = bindSpotDesk('h1', { board: () => null, notify: noop })
  })
  afterEach(() => {
    setDeskMode('normal')
    unspot()
    unbind()
  })

  it('카메라 모드: 들어가면 둘 다 풀리고, 나와도 안 되돌림(카메라가 터미널로 안 감)', () => {
    new FakeEl().focus()
    pick = '7'
    setDeskMode('cam')
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
    setDeskMode('normal')
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
  })

  it('간이 이동 모드(QM-A): 들어가도 포커스·고른 카드 유지, 판 안 열림 · 간이 -> 이동 모드 = 그때 풂', () => {
    new FakeEl().focus()
    const el = doc.activeElement
    pick = '7'
    setDeskMode('quick')
    expect(deskMode()).toBe('quick')
    expect(doc.activeElement).toBe(el)
    expect(pick).toBe('7')
    expect(spotStore.get().open).toBe(false)
    setDeskMode('cam')
    expect(deskMode()).toBe('cam')
    expect(quickModeStore.get().on).toBe(false)
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
  })

  it('간이 이동 모드: 선택 모드로 바꾸면 간이 끝 + 풂, 기본으로 끄면 그대로', () => {
    pick = '3'
    setDeskMode('quick')
    setDeskMode('normal')
    expect(quickModeStore.get().on).toBe(false)
    expect(pick).toBe('3')
    setDeskMode('quick')
    setDeskMode('sel')
    expect(quickModeStore.get().on).toBe(false)
    expect(pick).toBeUndefined()
  })

  it('이동 모드(CM1): 켜면 위치 판도 열리고 포커스·고른 카드 해제, 판을 닫으면 모드도 끝·안 되돌림', () => {
    new FakeEl().focus()
    pick = '7'
    setDeskMode('cam')
    expect(spotStore.get().open).toBe(true)
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
    closeSpotPanel()
    expect(deskMode()).toBe('normal')
    expect(spotStore.get().open).toBe(false)
    expect(doc.activeElement).toBe(doc.body)
    expect(pick).toBeUndefined()
  })

  it('이동 모드를 끄면 판도 닫힘, 선택 모드로 바꿔도 닫힘', () => {
    setDeskMode('cam')
    setDeskMode('normal')
    expect(spotStore.get().open).toBe(false)
    setDeskMode('cam')
    setDeskMode('sel')
    expect(spotStore.get().open).toBe(false)
  })

  it('탁자가 없으면(hash 없음) 이동 모드여도 판 없음(관리 탁자)', () => {
    unspot()
    unspot = bindSpotDesk(null, { board: () => null, notify: noop })
    setDeskMode('cam')
    expect(spotStore.get().open).toBe(false)
  })

  it('폰 키보드 열린 채: keepCam이 blur보다 먼저(순서 의존), 나와도 키보드 안 다시 열림', () => {
    new FakeEl().focus()
    kb = true
    setDeskMode('sel')
    expect(log).toEqual(['keepCam', 'blur'])
    setDeskMode('normal')
    expect(doc.activeElement).toBe(doc.body)
  })

  it('포커스 없이 고른 카드만: 해제만, keepCam·blur 없음', () => {
    pick = '3'
    kb = true
    setDeskMode('cam')
    expect(pick).toBeUndefined()
    expect(log).toEqual([])
  })

  it('카메라 -> 선택으로 바로 바꾸면 해제는 기본에서 들어갈 때 한 번만', () => {
    new FakeEl().focus()
    setDeskMode('cam')
    pick = '5' // 모드 안에서 고른 것
    setDeskMode('sel')
    expect(pick).toBe('5')
    expect(log).toEqual(['blur'])
  })
})
