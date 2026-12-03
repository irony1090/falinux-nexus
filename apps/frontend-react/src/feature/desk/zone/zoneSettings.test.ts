import { describe, expect, it } from 'vitest'
import type { ZoneMember } from '../api/desk.api'
import { endText, inviteUrl, leftText, levelLabel, memberInputs, peopleKey, withAdded, withLevel, without } from './zoneSettings'

const member = (userId: number, level = 10): ZoneMember => ({ userId, nickname: `u${userId}`, level, guest: false })
const guest = (userId: number, inviteId: number): ZoneMember => ({ userId, nickname: `g${userId}`, level: 10, guest: true, inviteId })
const list = [member(1, 20), guest(9, 5), member(2)]

describe('회원 목록 만들기', () => {
  it('손님 행은 보내지 않음', () => {
    expect(memberInputs(list)).toEqual([{ userId: 1, level: 20 }, { userId: 2, level: 10 }])
    expect(withLevel(list, 2, 30)).toEqual([{ userId: 1, level: 20 }, { userId: 2, level: 30 }])
    expect(without(list, 1)).toEqual([{ userId: 2, level: 10 }])
  })

  it('더하기: 기본 보기, 이미 있으면 null', () => {
    expect(withAdded(list, 3)).toEqual([{ userId: 1, level: 20 }, { userId: 2, level: 10 }, { userId: 3, level: 10 }])
    expect(withAdded(list, 1)).toBeNull()
  })
})

it('peopleKey: 사람·손님이 들고 나면 바뀌고 단계·순서에는 그대로', () => {
  expect(peopleKey([member(2), member(1, 30), guest(9, 5)])).toBe(peopleKey(list))
  expect(peopleKey(list.slice(0, 2))).not.toBe(peopleKey(list))
  expect(peopleKey([...list, guest(10, 5)])).not.toBe(peopleKey(list))
})

it('글: 단계·주소·끝나는 때·남은 시간', () => {
  const now = new Date(2026, 11, 3, 15, 0, 0).getTime()
  const at = (sec: number) => now / 1000 + sec
  expect(levelLabel(20)).toBe('조작')
  expect(inviteUrl('http://a.b', 'tk')).toBe('http://a.b/invite/tk')
  expect(endText(at(3600), now)).toBe('오늘 16:00')
  expect(endText(at(86400), now)).toBe('12월 4일 15:00')
  expect(leftText(at(0), now)).toBe('끝남')
  expect(leftText(at(30), now)).toBe('1분 남음')
  expect(leftText(at(3599), now)).toBe('60분 남음')
  expect(leftText(at(86399), now)).toBe('24시간 남음')
  expect(leftText(at(7 * 86400 - 5), now)).toBe('7일 남음')
})
