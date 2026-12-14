// 웹 푸시 순수 함수(브라우저 API 없음) — 약속 = vault REF-web-push-api.md

export type PushDeviceState = 'unsupported' | 'needs-install' | 'no-server' | 'denied' | 'off' | 'on'

// base64url(패딩 없어도 됨) -> 바이트. applicationServerKey용
export const b64urlToBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// 구독에 박힌 서버 키(options.applicationServerKey)가 지금 VAPID 공개키와 같은지. 키를 못 읽으면 다르다고 봄(새로 구독)
export const sameServerKey = (subKey: ArrayBuffer | null | undefined, vapidPublicKey: string): boolean => {
  if (!subKey || !vapidPublicKey) return false
  const a = new Uint8Array(subKey)
  let b: Uint8Array
  try {
    b = b64urlToBytes(vapidPublicKey)
  } catch {
    return false
  }
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

// 앱 안 경로만(`/`로 시작, `//`·`/\` 아님) — 바깥 주소로 가는 알림 링크를 막음
export const isAppLink = (link: unknown): link is string =>
  typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') && !link.startsWith('/\\')

export type DeviceFacts = {
  supported: boolean // serviceWorker·PushManager·Notification 모두 있음
  iosBrowser: boolean // 아이폰·아이패드인데 홈 화면 앱이 아님
  serverKey: string // config.vapidPublicKey("" = 서버 푸시 끔)
  permission: NotificationPermission
  marked: boolean // 이 브라우저 표시(push.on.<userId>) — 실제 구독과 어긋나면 syncDevice가 맞춤
}

// 판정 순서 = 홈 화면 앱 필요 -> 브라우저가 못 함 -> 서버가 끔 -> 권한 거절 -> 켬/끔
export const judgeDevice = (f: DeviceFacts): PushDeviceState => {
  if (f.iosBrowser) return 'needs-install' // 아이폰 사파리 탭은 PushManager가 없어도 "설치하면 됨"을 먼저 알림
  if (!f.supported) return 'unsupported'
  if (!f.serverKey) return 'no-server'
  if (f.permission === 'denied') return 'denied'
  return f.marked && f.permission === 'granted' ? 'on' : 'off'
}

// 아이폰·아이패드(데스크톱 모드 아이패드 = MacIntel + 터치) 판정
export const isIOS = (ua: string, platform: string, maxTouchPoints: number) =>
  /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)

// 차단됨 푸는 법(W1): 웹은 어느 단계에서 막혔는지 모름 — 폰은 OS 앱 알림이 꺼진 경우가 많아 그쪽부터
export const deniedHint = (ua: string, platform: string, maxTouchPoints: number) =>
  isIOS(ua, platform, maxTouchPoints)
    ? '설정 → 알림 → 이 앱에서 알림 허용을 켠 뒤 앱을 다시 엽니다'
    : /Android/i.test(ua)
      ? '휴대폰 설정 → 애플리케이션 → 쓰는 브라우저 → 알림 허용. 그래도 차단됨이면 브라우저 메뉴 → 설정 → 사이트 권한 → 알림에서 허용합니다'
      : '주소창 자물쇠 → 사이트 권한 → 알림을 허용으로 바꾼 뒤 새로 고침합니다'

// ===== 화면 문구(WP5) =====

const ago = (d: number) => (d < 60 ? '방금' : d < 3600 ? `${Math.floor(d / 60)}분 전` : d < 86400 ? `${Math.floor(d / 3600)}시간 전` : '')
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
const dayText = (sec: number) => {
  const t = new Date(sec * 1000)
  return `${t.getMonth() + 1}월 ${t.getDate()}일`
}

// 받은 알림 시각: 방금 · N분 전 · N시간 전(24시간 안) · 어제(달력) · M월 D일
export const inboxTime = (sec: number, now = Date.now()): string => {
  const d = Math.max(0, Math.floor(now / 1000) - sec)
  const a = ago(d)
  if (a) return a
  const n = new Date(now)
  return sameDay(new Date(sec * 1000), new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)) ? '어제' : dayText(sec)
}

export const madeText = (sec: number) => `${dayText(sec)} 만듦`
export const usedText = (sec: number | null, now = Date.now()) => {
  if (sec == null) return '안 씀'
  const d = Math.max(0, Math.floor(now / 1000) - sec)
  return `마지막 사용 ${ago(d) || `${Math.floor(d / 86400)}일 전`}`
}

export const unreadText = (n: number) => (n > 99 ? '99+' : String(n))

// 구역 줄의 탁자 이름: 내 탁자 = '내 탁자'(기본 탁자면 '기본 탁자') · 남의 것 = '<주인>의 <탁자>'
export const zoneBoardText = (z: { board: string; boardDefault: boolean; owner: string; own: boolean }) => {
  if (z.own) return z.boardDefault ? '기본 탁자' : '내 탁자'
  return `${z.owner}의 ${z.board || (z.boardDefault ? '기본 탁자' : '이름 없는 탁자')}`
}
export const zoneLine = (z: { board: string; boardDefault: boolean; owner: string; own: boolean; members: number }) => `${zoneBoardText(z)} · 사람 ${z.members}명`

// nxp_8a2e…41c0 — 앞 8자 + 뒤 4자
export const shortKey = (key: string) => (key.length <= 13 ? key : `${key.slice(0, 8)}…${key.slice(-4)}`)

export const SEND_KEY_MAX = 16 // 사람마다(서버와 같음)
export const SEND_KEY_NAME_MAX = 40
// 송신 키 이름: 앞뒤 공백을 뺀 1~40자. 문제가 없으면 ''
export const checkSendKeyName = (name: string): string => {
  const n = [...name.trim()].length
  if (n === 0) return '이름을 입력하세요'
  if (n > SEND_KEY_NAME_MAX) return `이름은 ${SEND_KEY_NAME_MAX}자까지입니다`
  return ''
}

// 새 프리셋 이름: base가 비었으면 base, 아니면 "base 2", "base 3"… (대소문자 무시)
export const presetNameFor = (taken: readonly string[], base = '알림'): string => {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  for (let i = 2; ; i++) if (!used.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`
}

// 보내기 예(화면에 그대로) — NEXUS_PUSH_URL·NEXUS_PUSH_LINK는 shell에 자동, NEXUS_PUSH_KEY는 환경 변수 프리셋
export const CURL_EXAMPLE = String.raw`curl -s -X POST "$NEXUS_PUSH_URL" \
  -H "Authorization: Bearer $NEXUS_PUSH_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"title":"빌드 끝","body":"ok"}'`

export const STOP_HOOK_EXAMPLE = String.raw`{
  "hooks": {
    "Stop": [
      { "hooks": [ { "type": "command", "command": "curl -s -X POST \"$NEXUS_PUSH_URL\" -H \"Authorization: Bearer $NEXUS_PUSH_KEY\" -H 'Content-Type: application/json' -d \"{\\\"title\\\":\\\"Claude 응답 끝\\\",\\\"link\\\":\\\"$NEXUS_PUSH_LINK\\\"}\" >/dev/null" } ] }
    ]
  }
}`
