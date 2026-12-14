// PP(공개 페이지) 화면 순수 함수 — 검사 규칙은 서버 sitePage.go와 같게(서버가 최종)

export type PageForm = { slug: string; title: string; body: string; public: boolean }
export type PageDraft = Partial<PageForm> // 저장 안 한 고친 칸만

export const EMPTY_FORM: PageForm = { slug: '', title: '', body: '', public: false }
export const SERVICE_GUIDE_SLUG = 'guide' // SG(서비스 안내)
export const SLUG_PATTERN = /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/
export const TITLE_MAX = 120 // 글자(rune) 수
export const BODY_MAX = 262144 // UTF-8 바이트

export const bodyBytes = (body: string) => new TextEncoder().encode(body).length

// 서버는 주소·제목의 앞뒤 공백을 떼고 검사함
export const slugError = (slug: string): string | null => {
  const s = slug.trim()
  if (!s) return '주소를 넣어 주세요'
  return SLUG_PATTERN.test(s) ? null : '주소는 영문 소문자·숫자·-만 쓰고 -로 시작하거나 끝날 수 없습니다(64자까지)'
}
export const titleError = (title: string): string | null => {
  const n = [...title.trim()].length
  if (!n) return '제목을 넣어 주세요'
  return n > TITLE_MAX ? `제목은 ${TITLE_MAX}자까지입니다` : null
}
export const bodyError = (body: string): string | null => {
  if (body.includes('\0')) return '본문에 쓸 수 없는 문자가 있습니다'
  return bodyBytes(body) > BODY_MAX ? `본문은 ${BODY_MAX / 1024}KB까지입니다` : null
}

// base와 같아진 칸은 초안에서 뺌(되돌려 쓰면 "저장 안 됨"이 사라짐)
export function editDraft<K extends keyof PageForm>(draft: PageDraft, base: PageForm, key: K, value: PageForm[K]): PageDraft {
  const next = { ...draft, [key]: value }
  if (value === base[key]) delete next[key]
  return next
}

export function changedFields(draft: PageDraft, base: PageForm): PageDraft {
  const out: PageDraft = { ...draft }
  for (const k of Object.keys(out) as Array<keyof PageForm>) if (out[k] === base[k]) delete out[k]
  return out
}

// 저장이 끝난 뒤: 보낸 값 그대로인 칸을 뺌(보내는 동안 더 고친 칸은 남음)
export function settleDraft(current: PageDraft, sent: PageDraft): PageDraft {
  const out: PageDraft = { ...current }
  for (const k of Object.keys(sent) as Array<keyof PageForm>) if (out[k] === sent[k]) delete out[k]
  return out
}

// 서버에 보낼 모양(주소·제목 공백 떼기)
export function toPatch(changed: PageDraft): PageDraft {
  const out: PageDraft = { ...changed }
  if (out.slug !== undefined) out.slug = out.slug.trim()
  if (out.title !== undefined) out.title = out.title.trim()
  return out
}

const two = (n: number) => String(n).padStart(2, '0')
// 'MM-DD HH:mm' (이 브라우저 시각)
export const savedText = (sec: number) => {
  const d = new Date(sec * 1000)
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

export const pageUrl = (slug: string) => `/page/${slug}`

// ---- 목록 카드 상태 ----
export const PAGE_FILTERS = [['all', '전체'], ['public', '공개'], ['private', '비공개']] as const
export type PageFilter = (typeof PAGE_FILTERS)[number][0]
export type PageListState = { q: string; filter: PageFilter; page: number; size: number }

export function sanitizePageList(raw: unknown, sizes: readonly number[]): PageListState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<PageListState>
  return {
    q: typeof r.q === 'string' ? r.q : '',
    filter: PAGE_FILTERS.some(([k]) => k === r.filter) ? r.filter! : 'all',
    page: Number.isInteger(r.page) && r.page! > 0 ? r.page! : 1,
    size: sizes.includes(r.size!) ? r.size! : sizes[0]!,
  }
}
