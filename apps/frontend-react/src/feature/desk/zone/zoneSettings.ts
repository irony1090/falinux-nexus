import type { ZoneMember } from '../api/desk.api'
import type { ZoneMemberInput } from '../api/zone.api'

// 구역 설정 창의 계산(React·API 없이 시험)

export const ZONE_NAME_MAX = 64

export const LEVELS = [
  { value: 10, label: '보기' },
  { value: 20, label: '조작' },
  { value: 30, label: '편집' },
] as const
export const levelLabel = (level: number) => LEVELS.find((l) => l.value === level)?.label ?? String(level)

export const PERIODS = [
  { seconds: 3600, label: '1시간' },
  { seconds: 86400, label: '1일' },
  { seconds: 7 * 86400, label: '7일' },
  { seconds: 30 * 86400, label: '30일' },
] as const

// PUT에 보낼 회원 목록: 손님 행은 넣지 않음(서버가 400)
export const memberInputs = (members: readonly ZoneMember[]): ZoneMemberInput[] => members.filter((m) => !m.guest).map((m) => ({ userId: m.userId, level: m.level }))

export const withLevel = (members: readonly ZoneMember[], userId: number, level: number) => memberInputs(members).map((m) => (m.userId === userId ? { ...m, level } : m))
export const without = (members: readonly ZoneMember[], userId: number) => memberInputs(members).filter((m) => m.userId !== userId)
// 이미 든 사람이면 null
export const withAdded = (members: readonly ZoneMember[], userId: number, level = 10): ZoneMemberInput[] | null => {
  const cur = memberInputs(members)
  return cur.some((m) => m.userId === userId) ? null : [...cur, { userId, level }]
}

// 사람이 들고 나면 바뀌는 글(단계만 바뀌면 그대로) — 초대 링크의 손님 수를 다시 읽는 때
export const peopleKey = (members: readonly ZoneMember[]) =>
  members
    .map((m) => `${m.userId}:${m.guest ? (m.inviteId ?? 0) : ''}`)
    .sort()
    .join(',')

export const inviteUrl = (origin: string, token: string) => `${origin}/invite/${token}`

const pad = (n: number) => String(n).padStart(2, '0')

// 끝나는 때: 오늘이면 "오늘 16:20", 아니면 "12월 4일 15:20"
export const endText = (expiresAt: number, now = Date.now()) => {
  const d = new Date(expiresAt * 1000)
  const today = d.toDateString() === new Date(now).toDateString()
  return `${today ? '오늘' : `${d.getMonth() + 1}월 ${d.getDate()}일`} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const leftText = (expiresAt: number, now = Date.now()) => {
  const sec = expiresAt - now / 1000
  if (sec <= 0) return '끝남'
  if (sec < 3600) return `${Math.ceil(sec / 60)}분 남음`
  if (sec < 48 * 3600) return `${Math.round(sec / 3600)}시간 남음`
  return `${Math.round(sec / 86400)}일 남음`
}
