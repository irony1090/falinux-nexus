import { useEffect, useRef } from 'react'
import type { Card } from '../../api/desk.api'
import { goIn } from '../../cardActs'
import { LEVEL } from '../../kinds'
import { colsOf, dirKeyOf, dirKeysOn, showCell, stepCell } from './dirKeys'

export interface DirKeysOpts<T, K> {
  on: boolean // 고른 카드이고 끄는 사본이 아님
  card: Card
  root(): HTMLElement | null // 스크롤 상자
  items: readonly T[] // 보이는 순서
  key(t: T): K
  focused: K | null
  setFocused(k: K): void
  open(t: T): void // 두 번 누르기와 같음
  check?(t: T): void // 항목을 체크하는 중이면 Enter = 체크 켜고 끄기(누르기와 같음)
  up?(): void // 없음 = 최상위·공유 뿌리·권한 없음
  more?(): void // 마지막 칸에서 더 내려감 = 다음 쪽
}

// 고른 디렉토리 카드의 키. Ctrl+아래(경로 입력칸)는 입력칸을 가진 PathBar가 받음
export function useDirKeys<T, K>(o: DirKeysOpts<T, K>) {
  const opts = useRef(o)
  opts.current = o
  useEffect(() => {
    if (!o.on) return
    // 버블 단계: 모드 키(keyHold)·위치 판(창 capture)이 가져간 키는 여기까지 안 옴
    const onKey = (e: KeyboardEvent) => {
      const k = dirKeyOf(e)
      if (!k || k.type === 'path' || !dirKeysOn(e)) return
      const { card, root, items, key, focused, setFocused, open, check, up, more } = opts.current
      const at = focused === null ? -1 : items.findIndex((t) => key(t) === focused)
      if (k.type === 'open') {
        if (e.target instanceof Element && e.target.closest('button, a, [role="button"]')) return // 포커스된 단추의 Enter는 그 단추 것
        if (at < 0) return
        e.preventDefault()
        if (!e.repeat) (check ?? open)(items[at]!)
        return
      }
      e.preventDefault()
      // 방금 누른 단추(뒤로 등)에 남은 포커스를 풂 — 안 풀면 이어지는 Enter가 그 단추를 누름
      const a = document.activeElement
      if (a instanceof HTMLElement && a.closest('button')) a.blur()
      if (k.type === 'move') {
        const el = root()
        const next = el ? stepCell(at, items.length, colsOf(el), k.dir) : -1
        if (!el || next < 0) return
        if (next === at && k.dir === 'down') more?.()
        setFocused(key(items[next]!))
        showCell(el, next)
        return
      }
      if (e.repeat) return
      if (k.type === 'up') return up?.()
      if (card.level >= LEVEL.operate && card.state[k.type]?.length) void goIn(card, { step: k.type })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [o.on])
}
