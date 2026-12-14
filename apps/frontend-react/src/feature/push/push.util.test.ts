import { describe, expect, it } from 'vitest'
import {
  b64urlToBytes, checkSendKeyName, CURL_EXAMPLE, deniedHint, inboxTime, isAppLink, isIOS, judgeDevice, madeText, presetNameFor, sameServerKey, shortKey, STOP_HOOK_EXAMPLE, unreadText, usedText,
  zoneBoardText, zoneLine, type DeviceFacts,
} from './push.util'

// 실제 VAPID 공개키 모양(65바이트 비압축 P-256 점, base64url 패딩 없음)
const VAPID = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'

describe('b64urlToBytes', () => {
  it('패딩 없는 base64url을 바이트로(- _ 처리)', () => {
    expect([...b64urlToBytes('-_8')]).toEqual([0xfb, 0xff])
    expect([...b64urlToBytes('AQID')]).toEqual([1, 2, 3])
    expect([...b64urlToBytes('AQ')]).toEqual([1])
  })
  it('VAPID 공개키 = 65바이트, 첫 바이트 0x04', () => {
    const b = b64urlToBytes(VAPID)
    expect(b.length).toBe(65)
    expect(b[0]).toBe(4)
  })
})

describe('sameServerKey', () => {
  const buf = (s: string) => b64urlToBytes(s).buffer
  it('같은 키 = 참', () => expect(sameServerKey(buf(VAPID), VAPID)).toBe(true))
  it('한 바이트라도 다르면 거짓', () => {
    const b = b64urlToBytes(VAPID)
    b[10] ^= 1
    expect(sameServerKey(b.buffer, VAPID)).toBe(false)
  })
  it('길이가 다르면 거짓', () => expect(sameServerKey(buf('AQID'), VAPID)).toBe(false))
  it('구독 키를 못 읽음·서버 키 빈 값 = 거짓(새로 구독)', () => {
    expect(sameServerKey(null, VAPID)).toBe(false)
    expect(sameServerKey(undefined, VAPID)).toBe(false)
    expect(sameServerKey(buf(VAPID), '')).toBe(false)
  })
  it('서버 키가 base64가 아니면 거짓(throw 안 함)', () => expect(sameServerKey(buf(VAPID), '***')).toBe(false))
})

describe('isAppLink', () => {
  it.each(['/', '/b/abc', '/b/abc?x=1#n'])('앱 안 경로 %s = 참', (l) => expect(isAppLink(l)).toBe(true))
  it.each(['', '//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', 'b/abc'])('%s = 거짓', (l) => expect(isAppLink(l)).toBe(false))
  it('문자열이 아니면 거짓', () => {
    expect(isAppLink(null)).toBe(false)
    expect(isAppLink(3)).toBe(false)
  })
})

describe('judgeDevice', () => {
  const base: DeviceFacts = { supported: true, iosBrowser: false, serverKey: VAPID, permission: 'granted', marked: true }
  const j = (p: Partial<DeviceFacts>) => judgeDevice({ ...base, ...p })
  it('표시 + 권한 허용 = on', () => expect(j({})).toBe('on'))
  it('표시 없음 = off', () => expect(j({ marked: false })).toBe('off'))
  it('표시가 있어도 권한이 아직 안 물음 = off', () => expect(j({ permission: 'default' })).toBe('off'))
  it('권한 거절 = denied(표시보다 먼저)', () => expect(j({ permission: 'denied' })).toBe('denied'))
  it('서버 키 빈 값 = no-server(권한 거절보다 먼저)', () => expect(j({ serverKey: '', permission: 'denied' })).toBe('no-server'))
  it('지원 안 함 = unsupported(서버 키보다 먼저)', () => expect(j({ supported: false, serverKey: '' })).toBe('unsupported'))
  it('아이폰 브라우저 탭 = needs-install(PushManager 없어도)', () => expect(j({ iosBrowser: true, supported: false })).toBe('needs-install'))
})

describe('isIOS', () => {
  it('아이폰 UA', () => expect(isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5)).toBe(true))
  it('데스크톱 모드 아이패드 = MacIntel + 터치', () => expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true))
  it('맥 = 터치 없음', () => expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false))
  it('안드로이드', () => expect(isIOS('Mozilla/5.0 (Linux; Android 15)', 'Linux armv8l', 5)).toBe(false))
})

describe('deniedHint', () => {
  it('안드로이드 = 휴대폰 설정부터', () => expect(deniedHint('Mozilla/5.0 (Linux; Android 15) EdgA/131', 'Linux armv8l', 5)).toMatch(/^휴대폰 설정/))
  it('아이폰 = 설정 → 알림', () => expect(deniedHint('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'iPhone', 5)).toMatch(/^설정 → 알림/))
  it('PC = 주소창 자물쇠', () => expect(deniedHint('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/131', 'Win32', 0)).toMatch(/^주소창 자물쇠/))
})

describe('inboxTime', () => {
  const now = new Date(2026, 11, 9, 15, 0, 0).getTime() // 12월 9일 15:00(현지)
  const at = (y: number, mo: number, d: number, h = 0, mi = 0) => Math.floor(new Date(y, mo, d, h, mi).getTime() / 1000)
  it('1분 안 = 방금(미래 시각도)', () => {
    expect(inboxTime(at(2026, 11, 9, 14, 59), now)).toBe('1분 전')
    expect(inboxTime(Math.floor(now / 1000) - 30, now)).toBe('방금')
    expect(inboxTime(Math.floor(now / 1000) + 30, now)).toBe('방금')
  })
  it('분·시간 단위', () => {
    expect(inboxTime(Math.floor(now / 1000) - 5 * 60, now)).toBe('5분 전')
    expect(inboxTime(Math.floor(now / 1000) - 3 * 3600, now)).toBe('3시간 전')
    expect(inboxTime(Math.floor(now / 1000) - 23 * 3600 - 59 * 60, now)).toBe('23시간 전')
  })
  it('24시간 지나고 달력으로 어제 = 어제', () => expect(inboxTime(at(2026, 11, 8, 12, 0), now)).toBe('어제'))
  it('그 전 = M월 D일', () => {
    expect(inboxTime(at(2026, 11, 7, 12, 0), now)).toBe('12월 7일')
    expect(inboxTime(at(2026, 0, 2, 9, 0), now)).toBe('1월 2일')
  })
  it('달·해를 넘는 어제', () => expect(inboxTime(at(2026, 0, 31, 8, 0), new Date(2026, 1, 1, 10, 0).getTime())).toBe('어제'))
})

describe('madeText·usedText', () => {
  const now = new Date(2026, 11, 9, 15, 0, 0).getTime()
  it('만든 날', () => expect(madeText(Math.floor(new Date(2026, 11, 9, 1, 0).getTime() / 1000))).toBe('12월 9일 만듦'))
  it('안 썼으면 안 씀', () => expect(usedText(null, now)).toBe('안 씀'))
  it('분·시간·일', () => {
    expect(usedText(Math.floor(now / 1000) - 10, now)).toBe('마지막 사용 방금')
    expect(usedText(Math.floor(now / 1000) - 7 * 60, now)).toBe('마지막 사용 7분 전')
    expect(usedText(Math.floor(now / 1000) - 5 * 3600, now)).toBe('마지막 사용 5시간 전')
    expect(usedText(Math.floor(now / 1000) - 3 * 86400, now)).toBe('마지막 사용 3일 전')
  })
})

describe('unreadText', () => {
  it('99까지 숫자, 넘으면 99+', () => {
    expect(unreadText(0)).toBe('0')
    expect(unreadText(99)).toBe('99')
    expect(unreadText(100)).toBe('99+')
  })
})

describe('zoneBoardText', () => {
  const z = { board: '작업', boardDefault: false, owner: 'kim', own: false, members: 3 }
  it('내 탁자 = 내 탁자', () => expect(zoneBoardText({ ...z, own: true })).toBe('내 탁자'))
  it('내 기본 탁자 = 기본 탁자', () => expect(zoneBoardText({ ...z, own: true, board: '', boardDefault: true })).toBe('기본 탁자'))
  it('남의 탁자 = <주인>의 <탁자>', () => expect(zoneBoardText(z)).toBe('kim의 작업'))
  it('남의 기본 탁자·이름 없는 탁자', () => {
    expect(zoneBoardText({ ...z, board: '', boardDefault: true })).toBe('kim의 기본 탁자')
    expect(zoneBoardText({ ...z, board: '' })).toBe('kim의 이름 없는 탁자')
  })
  it('줄 = 탁자 · 사람 N명', () => expect(zoneLine(z)).toBe('kim의 작업 · 사람 3명'))
})

describe('shortKey', () => {
  it('앞 8자 + … + 뒤 4자', () => expect(shortKey('nxp_8a2e0123456789abcdef0123456741c0')).toBe('nxp_8a2e…41c0'))
  it('짧으면 그대로', () => expect(shortKey('nxp_abc')).toBe('nxp_abc'))
})

describe('checkSendKeyName', () => {
  it('빈 이름·공백만 = 문제', () => {
    expect(checkSendKeyName('')).not.toBe('')
    expect(checkSendKeyName('   ')).not.toBe('')
  })
  it('1~40자(앞뒤 공백 제외, 글자 수)', () => {
    expect(checkSendKeyName('빌드 서버')).toBe('')
    expect(checkSendKeyName('가'.repeat(40))).toBe('')
    expect(checkSendKeyName(' ' + '가'.repeat(40) + ' ')).toBe('')
    expect(checkSendKeyName('가'.repeat(41))).not.toBe('')
  })
})

describe('presetNameFor', () => {
  it('비었으면 알림', () => expect(presetNameFor([])).toBe('알림'))
  it('겹치면 알림 2, 3…', () => {
    expect(presetNameFor(['알림'])).toBe('알림 2')
    expect(presetNameFor(['알림', '알림 2'])).toBe('알림 3')
    expect(presetNameFor(['알림', '알림 3'])).toBe('알림 2')
  })
  it('대소문자·공백 무시', () => expect(presetNameFor([' 알림 '])).toBe('알림 2'))
})

describe('보내기 예', () => {
  it('curl 예 = 주소·키 변수를 씀', () => {
    expect(CURL_EXAMPLE).toContain('"$NEXUS_PUSH_URL"')
    expect(CURL_EXAMPLE).toContain('Bearer $NEXUS_PUSH_KEY')
  })
  it('Stop 훅 예 = 올바른 JSON, 명령에 같은 변수', () => {
    const j = JSON.parse(STOP_HOOK_EXAMPLE) as { hooks: { Stop: { hooks: { type: string; command: string }[] }[] } }
    const cmd = j.hooks.Stop[0].hooks[0]
    expect(cmd.type).toBe('command')
    expect(cmd.command).toContain('"$NEXUS_PUSH_URL"')
    expect(cmd.command).toContain('Bearer $NEXUS_PUSH_KEY')
    expect(cmd.command).toContain('-d "{\\"title\\":\\"Claude 응답 끝\\",\\"link\\":\\"$NEXUS_PUSH_LINK\\"}"') // 알림 누르면 그 카드로(NJ)
  })
})
