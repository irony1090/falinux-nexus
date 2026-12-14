import { createStore, type ReadStore } from '@/common/util/store'
import type { PageDraft } from '../util/page.util'

// 저장 안 한 편집과 오류 글 — 사용자·카드 키별로 모듈에 둠: 끄는 동안 보드가 원본을 숨기고 사본을 그리고, 새 페이지는 만든 뒤
// 카드 키가 바뀌며 다시 그려져서 카드 state로는 둘 다 사라짐. 새로고침하면 사라짐

type ById<T> = Readonly<Record<string, T>>
const drafts = createStore<ById<PageDraft>>({})
const errors = createStore<ById<string>>({})
export const draftStore: ReadStore<ById<PageDraft>> = drafts
export const errorStore: ReadStore<ById<string>> = errors

const put = <T>(cur: ById<T>, id: string, value: T | undefined): ById<T> => {
  const next = { ...cur }
  if (value === undefined) delete next[id]
  else next[id] = value
  return next
}

export const draftId = (uid: number | undefined, cardKey: string) => `${uid ?? ''}:${cardKey}`
export const draftOf = (id: string): PageDraft => drafts.get()[id] ?? {}
export const setDraft = (id: string, draft: PageDraft) => drafts.set(put(drafts.get(), id, Object.keys(draft).length ? draft : undefined))
export function setError(id: string, text?: string) {
  if (errors.get()[id] !== text) errors.set(put(errors.get(), id, text))
}
// 카드를 버릴 때(닫기·삭제·대상 없음)
export function dropDraft(id: string) {
  setDraft(id, {})
  setError(id)
}
