// 폴더 카드 경로 직접 입력의 순수 함수(Vue FolderTileBody.vue의 suggestPath·submitPath·resolveBase·splitNames를 옮김, REF-path-input.md)
// 이름 속 `/`·`\`는 `\/`·`\\`로 적는다(Q44(이름 속 /)). 시작 = 기본 목록(앞의 `기본/`은 있어도 없어도)

export const ROOT_NAME = '기본'
export const SUGGEST_MAX = 50

export const escName = (n: string) => n.replace(/\\/g, '\\\\').replace(/\//g, '\\/')

// 지금 경로의 글자
export const pathTextOf = (path: ReadonlyArray<{ name: string }>) => [ROOT_NAME, ...path.map((p) => escName(p.name))].join('/')

// 고른 단계 = 그 글자(끝 `/` 없이) -> 폴더 id. 입력칸을 열 때 지금 경로의 단계를 담는다(그 앞을 고치면 글자가 안 맞아 저절로 안 쓰임)
export const picksOf = (path: ReadonlyArray<{ id: number; name: string }>) =>
  new Map(path.map((p, i) => [pathTextOf(path.slice(0, i + 1)), p.id] as const))

// 글자 -> 단계(`\x` = 글자 x). 마지막 칸 = 아직 끝나지 않은 앞글자, head = 그 앞까지의 글자 길이
export const splitNames = (t: string) => {
  const names = ['']
  let head = 0
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!
    if (ch === '\\' && i + 1 < t.length) names[names.length - 1] += t[++i]
    else if (ch === '/') {
      names.push('')
      head = i + 1
    } else names[names.length - 1] += ch
  }
  return { names, head }
}

// 가장 긴 고른 단계에서 출발(exact = 그 단계 글자 그대로도). 없으면 기본 목록(baseId 0)에서(맨 앞 빈 칸·`기본` 칸은 뺀다)
export const resolveBase = (picks: ReadonlyMap<string, number>, t: string, exact: boolean) => {
  let key = ''
  let baseId = 0
  for (const [k, id] of picks) {
    if (k.length > key.length && ((exact && t === k) || t.startsWith(k + '/'))) {
      key = k
      baseId = id
    }
  }
  if (baseId) return { baseId, names: t === key ? [] : splitNames(t.slice(key.length + 1)).names }
  const { names } = splitNames(t)
  if (names[0] === '' && names.length > 1) names.shift()
  if (names[0] === ROOT_NAME && names.length > 1) names.shift()
  return { baseId, names }
}

export type SuggestCand = { key: string; id: number; label: string; fill: string; hint?: string }

// 서버 후보 -> 입력칸 후보. 같은 이름이 여럿이면 몇 번째인지 표시
export const suggestCands = (text: string, items: ReadonlyArray<{ id: number; name: string }>): SuggestCand[] => {
  const head = text.slice(0, splitNames(text).head)
  const seen = new Map<string, number>()
  return items.map((i) => {
    const k = (seen.get(i.name) ?? 0) + 1
    seen.set(i.name, k)
    return { key: String(i.id), id: i.id, label: i.name, fill: head + escName(i.name) + '/', hint: k > 1 ? `같은 이름 ${k}번째` : undefined }
  })
}

export type SubmitTarget = { root: true } | { baseId: number; names: string[] }

// Enter: 끝 `/`는 뺌. 기본 목록 = root, 그 밖 = 서버에 names 끝 폴더를 찾게 함
export const submitTarget = (picks: ReadonlyMap<string, number>, text: string): SubmitTarget => {
  const { baseId, names } = resolveBase(picks, text.trim(), true)
  if (names[names.length - 1] === '') names.pop()
  if (!baseId && (!names.length || (names.length === 1 && names[0] === ROOT_NAME))) return { root: true }
  return { baseId, names }
}
