import { describe, expect, it } from 'vitest'
import { decodeCards, encodeCards, type AdminCard } from '@/feature/admin/adminUrl'
import { buildKey, commonKey, devKey, durText, filesKey, isUpdKey, runKey, shortSha, sizeText, stepsKey, textKey, trialKey, updKindOf, updTargetOf } from './updKey'

const build = { kind: 'build', owner: 'fa24-PID', version: '261103_a' } as const
const common = { kind: 'common', owner: 'nexus.worker', version: '1' } as const

describe('updater 카드 키', () => {
  it('종류별 키 만들기·판정', () => {
    const keys: [string, string][] = [
      [devKey('fa24-PID'), 'device'],
      [buildKey('fa24-PID', '261103_a'), 'build'],
      [filesKey('fa24-PID', '261103_a'), 'files'],
      [stepsKey('fa24-PID', '261103_a'), 'steps'],
      [commonKey('nexus.worker', '1'), 'common'],
      [textKey(build, 'conf/app.env'), 'text'],
      [runKey(12), 'run'],
      [trialKey('fa24-PID', '261103_a'), 'trial'],
    ]
    for (const [key, kind] of keys) {
      expect(isUpdKey(key), key).toBe(true)
      expect(updKindOf(key), key).toBe(kind)
    }
  })

  it('키 풀기', () => {
    expect(updTargetOf('ufa24-PID')).toEqual({ kind: 'device', mainKey: 'fa24-PID' })
    expect(updTargetOf('r12')).toEqual({ kind: 'run', mainKey: '', deployId: 12 })
    expect(updTargetOf(buildKey('d', 'v'))).toEqual({ kind: 'build', mainKey: 'd', ref: { kind: 'build', owner: 'd', version: 'v' } })
    expect(updTargetOf(filesKey('d', 'v')).kind).toBe('files')
    expect(updTargetOf(commonKey('c', 'v'))).toEqual({ kind: 'common', mainKey: '', ref: { kind: 'common', owner: 'c', version: 'v' } })
  })

  it('텍스트 파일 경로는 ~ * 한글 % 공백까지 그대로 돌아온다', () => {
    for (const path of ['03-start.sh', 'conf/app.env', 'a~b/c*d.txt', '설정 값/100%.txt', "it's (1)!.sh", 'x,y^z.json']) {
      for (const ref of [build, common]) {
        const key = textKey(ref, path)
        expect(isUpdKey(key), key).toBe(true)
        expect(updTargetOf(key)).toEqual({ kind: 'text', mainKey: ref.kind === 'build' ? ref.owner : '', ref, path })
      }
    }
  })

  it('잘못된 키는 거절', () => {
    for (const k of ['', 'list', 'u', 'ua b', 'bfa24', 'c~v', 'tz~v~p', 'tba~v', 'r0', 'rx', 'm12', 'new', 'ua/b']) expect(isUpdKey(k), k).toBe(false)
  })

  it('주소(?t=)에 저장했다 읽어도 키·연 곳이 같다', () => {
    const text = textKey(build, '설정 값/a,b@c.sh')
    const cards: AdminCard[] = [
      { key: 'list', x: 0, y: 0, w: 416, h: 640, parent: null },
      { key: devKey('d'), x: 448, y: 0, w: 480, h: 432, parent: 'list' },
      { key: text, x: 944, y: 0, w: 480, h: 720, parent: devKey('d') },
    ]
    const params = new URLSearchParams()
    params.set('t', encodeCards(cards))
    const read = decodeCards(new URLSearchParams(params.toString()).get('t'), (k) => k === 'list' || isUpdKey(k), () => ({ w: 320, h: 288 }))
    expect(read).toEqual(cards)
    expect(updTargetOf(read[2]!.key).path).toBe('설정 값/a,b@c.sh')
  })

  it('표시 글자', () => {
    expect([sizeText(512), sizeText(2048), sizeText(3 * 1024 * 1024)]).toEqual(['512 B', '2.0 KB', '3.0 MB'])
    expect([shortSha('0123456789ab'), shortSha('')]).toEqual(['01234567', '—'])
    expect([durText(5), durText(65), durText(3700)]).toEqual(['5s', '1:05', '1h 1m'])
  })
})
