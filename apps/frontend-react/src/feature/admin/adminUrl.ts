// 관리 탁자 배치 = 주소 ?t= (F7-Q2(배치 저장)). 카드 하나 = `키@x_y_w_h` 또는 `키@x_y_w_h@부모키`, 접힌 목록 카드는 끝에 `@f`(부모 없으면 `키@x_y_w_h@@f`), 쉼표로 이음. 순서 = 쌓인 순서(뒤가 위)
// 키는 encodeURIComponent로 감싼다(업데이트 Script 키에 % 등이 들어감) — `,` `@`가 키 안에서 인코딩되므로 구분자와 섞이지 않는다
export type AdminCard = { key: string; x: number; y: number; w: number; h: number; parent: string | null; folded?: boolean } // h = 펼친 높이(접혀도 남김)
export const URL_KEY = 't'

export const encodeCards = (cards: readonly AdminCard[]) =>
  cards.map((c) => `${encodeURIComponent(c.key)}@${[c.x, c.y, c.w, c.h].map(Math.round).join('_')}${c.parent || c.folded ? `@${c.parent ? encodeURIComponent(c.parent) : ''}` : ''}${c.folded ? '@f' : ''}`).join(',')

// 잘못된 조각·같은 키·검사에 걸린 키는 버린다. 크기는 min 아래면 min으로
export function decodeCards(s: string | null, ok: (key: string) => boolean, min: (key: string) => { w: number; h: number }): AdminCard[] {
  const out: AdminCard[] = []
  for (const part of (s ?? '').split(',')) {
    const [k, rect, p, f] = part.split('@')
    let key: string, parent: string | null
    try {
      key = decodeURIComponent(k ?? '')
      parent = p ? decodeURIComponent(p) : null
    } catch {
      continue
    }
    const n = (rect ?? '').split('_').map(Number)
    if (!key || !ok(key) || out.some((c) => c.key === key) || n.length !== 4 || n.some((v) => !Number.isFinite(v))) continue
    const m = min(key)
    const c: AdminCard = { key, x: n[0], y: n[1], w: Math.max(m.w, n[2]), h: Math.max(m.h, n[3]), parent: parent && ok(parent) ? parent : null }
    if (f === 'f') c.folded = true
    out.push(c)
  }
  return out
}
