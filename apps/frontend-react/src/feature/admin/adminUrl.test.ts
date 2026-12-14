import { describe, expect, it } from 'vitest'
import { decodeCards, encodeCards, type AdminCard } from './adminUrl'

const ok = (k: string) => k !== 'bad'
const min = () => ({ w: 100, h: 80 })
describe('관리 탁자 주소(?t=)', () => {
  it('되읽으면 같음(부모·특수 글자 포함)', () => {
    const cards: AdminCard[] = [
      { key: 'list', x: 0, y: 0, w: 416, h: 640, parent: null },
      { key: 'tbdev~1.0~a%2Fb@c,d', x: -48, y: 32, w: 480, h: 720, parent: 'list' },
      { key: 'ldev', x: 0, y: 656, w: 416, h: 640, parent: null, folded: true },
      { key: 'p3', x: 480, y: 0, w: 864, h: 640, parent: 'ldev', folded: true },
    ]
    expect(decodeCards(encodeCards(cards), ok, min)).toEqual(cards)
  })
  it('잘못된 조각·같은 키·검사에 걸린 키는 버리고 최소 크기로 올림', () => {
    expect(decodeCards('a@0_0_10_10,a@1_1_200_200,bad@0_0_200_200,b@x_0_1_1,c@0_0_200', ok, min)).toEqual([{ key: 'a', x: 0, y: 0, w: 100, h: 80, parent: null }])
    expect(decodeCards(null, ok, min)).toEqual([])
    expect(decodeCards('a@0_0_200_200@bad', ok, min)[0].parent).toBeNull()
  })
})
