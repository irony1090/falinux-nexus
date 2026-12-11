// 터미널을 WebGL로 그릴지 정하는 순수 함수 — 붙이고 떼는 일은 store/termGl.ts. vault REF-term-webgl.md W-D1·W-D3·W-D4·W-D5
export type GlMode = 'auto' | 'on' | 'off'

export const GL_MAX = 8 // 한 탭의 WebGL 컨텍스트 한도(크롬 약 16)의 절반 — 나머지는 끄는 사본·다른 캔버스 몫
export const GL_AWAY_MS = 10_000 // 화면 밖으로 나가 이만큼 지나면 뗀다
export const GL_RETRY_MS = 30_000 // 컨텍스트를 잃으면 이만큼 뒤 한 번 다시
export const GL_SWAP_MS = 10_000 // 자리가 없을 때: 이만큼 더 오래 조용한 터미널의 자리만 넘겨받는다(자리 바꿈이 되풀이되지 않게)

// 소프트웨어 GL(CPU로 그림) — 쓰면 DOM보다 느리다. failIfMajorPerformanceCaveat로는 안 걸러져 이름으로 가린다
export const isSoftGl = (name: string) => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)

// gl = WebGL2 그리기 장치 이름(null = WebGL2 없음). 터치 기기도 auto = WebGL(12-11 사용자 폰 확인 "깜빡임 없음", W-D1 바꿈)
export const glAllowed = (mode: GlMode, gl: string | null) => (mode === 'off' || gl === null ? false : mode === 'on' ? true : !isSoftGl(gl))

export interface GlItem {
  id: number
  visible: boolean // 화면(뷰포트)에 보임
  awayAt: number // 화면 밖으로 나간 때(보이면 무시)
  focused: boolean
  lastOut: number // 마지막 출력 때
  has: boolean // 지금 WebGL로 그리는 중
  blockedUntil: number // 이때까지는 못 씀(컨텍스트 잃음·실패, Infinity = 계속)
}

// WebGL로 그릴 터미널 id. 규칙: 쓰던 것은 보이는 동안(밖으로 나가도 GL_AWAY_MS까지) 그대로 /
// 보이는데 못 쓰던 것은 포커스 -> 최근 출력 순으로 빈자리에 / 자리가 없으면 화면 밖 것부터, 포커스한 것은 가장 조용한 것의 자리를,
// 그 밖은 GL_SWAP_MS 넘게 더 조용한 것의 자리만 넘겨받는다
export function pickGl(items: readonly GlItem[], now: number, max = GL_MAX): Set<number> {
  const ok = items.filter((i) => now >= i.blockedUntil)
  const rank = (a: GlItem, b: GlItem) => Number(b.focused) - Number(a.focused) || Number(b.visible) - Number(a.visible) || b.lastOut - a.lastOut
  const holders = ok.filter((i) => i.has && (i.visible || now - i.awayAt < GL_AWAY_MS)).sort(rank).slice(0, max)
  const want = ok.filter((i) => i.visible && !i.has).sort(rank)
  for (const w of want) {
    if (holders.length < max) {
      holders.push(w)
      continue
    }
    const rest = holders.filter((h) => !h.focused && h.has) // 이번에 새로 넣은 것은 다시 빼지 않는다
    const away = rest.filter((h) => !h.visible).sort((a, b) => a.awayAt - b.awayAt)[0]
    const quiet = rest.filter((h) => h.visible).sort((a, b) => a.lastOut - b.lastOut)[0]
    const out = away ?? (quiet && (w.focused || w.lastOut - quiet.lastOut > GL_SWAP_MS) ? quiet : undefined)
    if (!out) continue
    holders.splice(holders.indexOf(out), 1, w)
  }
  return new Set(holders.map((h) => h.id))
}
