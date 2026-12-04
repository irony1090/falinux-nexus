// 초대 페이지의 글자 규칙(F5-6(초대 페이지))
export const LEVEL_TEXT: Record<number, string> = { 10: '보기', 20: '조작 (카드 옮기기·실행·입력)', 30: '편집' }

export const GUEST_NAME_MAX = 20 // 서버 guestNameMax

// 서버 토큰 = base64url. 다른 글자는 API 주소에 넣지 않음(`..`·`/`로 다른 API를 부르는 링크 방지)
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{1,128}$/

const two = (n: number) => String(n).padStart(2, '0')

// 끝나는 때(unix 초) -> "12월 4일 15:00까지", 해가 다르면 앞에 연도
export function untilText(sec: number, now = new Date()) {
  const d = new Date(sec * 1000)
  const year = d.getFullYear() === now.getFullYear() ? '' : `${d.getFullYear()}년 `
  return `${year}${d.getMonth() + 1}월 ${d.getDate()}일 ${two(d.getHours())}:${two(d.getMinutes())}까지`
}
