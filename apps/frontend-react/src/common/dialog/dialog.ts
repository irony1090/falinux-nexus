import { createStore, type ReadStore } from '../util/store'

// 앱 공용 알림·확인 창(Vue appDialog 대신). 글자는 그대로 그림(HTML 아님 -> 이름을 escape하지 않아도 됨). 창 = components/AppDialog.tsx
// 한 번에 하나: 떠 있는 동안 새로 부르면 앞 창은 null(취소)로 끝난다

export type DialogTone = 'info' | 'warning' | 'error'
export type DialogButton = { key: string; text: string; tone?: 'plain' | 'primary' | 'danger'; enter?: boolean } // enter = Enter 키로 누름

export interface DialogReq {
  tone: DialogTone
  title?: string
  lines: string[]
  buttons: DialogButton[]
}

type Open = DialogReq & { resolve(key: string | null): void }
const store = createStore<Open | null>(null)
export const dialogStore: ReadStore<Open | null> = store

// 버튼 key를 돌려줌, Esc·바깥 누름 = null
export function openDialog(req: DialogReq): Promise<string | null> {
  store.get()?.resolve(null)
  return new Promise((resolve) => store.set({ ...req, resolve }))
}

export function answerDialog(key: string | null) {
  const cur = store.get()
  if (!cur) return
  store.set(null)
  cur.resolve(key)
}

const toLines = (c: string | string[]) => (Array.isArray(c) ? c : [c])

// 알림 하나(확인 버튼만)
export const alertDialog = (content: string | string[], o: { title?: string; tone?: DialogTone } = {}) =>
  openDialog({ tone: o.tone ?? 'error', title: o.title, lines: toLines(content), buttons: [{ key: 'ok', text: '확인', tone: 'primary', enter: true }] }).then(() => undefined)

// 확인 = true. danger면 Enter를 묶지 않음(지우기 같은 되돌릴 수 없는 동작은 손으로 누르게)
export const confirmDialog = (content: string | string[], o: { title?: string; ok?: string; danger?: boolean; tone?: DialogTone } = {}) =>
  openDialog({
    tone: o.tone ?? 'warning',
    title: o.title,
    lines: toLines(content),
    buttons: [
      { key: 'cancel', text: '취소' },
      { key: 'ok', text: o.ok ?? '확인', tone: o.danger ? 'danger' : 'primary', enter: !o.danger },
    ],
  }).then((k) => k === 'ok')
