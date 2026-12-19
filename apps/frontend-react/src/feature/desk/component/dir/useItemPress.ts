import { useCallback, useEffect, useRef, useState } from 'react'
import { pressTarget } from './pressTarget'

// 목록 칸 누르기(Vue itemPress.hook.ts를 옮김, REF-dir-grid.md "누르기 규칙"):
// 한 번 = 고름(focused) · 두 번 = open · Ctrl(⌘)+누름·터치 길게 누르기 = check. 칸 안의 버튼은 평소엔 각자 처리.
// 두 번 탭은 click 간격으로 직접 잼 — 폰 브라우저 dblclick은 확대와 겹침(칸에 touch-action: manipulation)
const LONG_PRESS_MS = 500
const PRESS_MOVE_MAX = 10 // px — 넘게 움직이면 스크롤로 보고 취소
const DOUBLE_MS = 300

export interface ItemPressOpts<T, K> {
  key(t: T): K
  selecting(): boolean // 선택 모드 중이면 누르기 = 체크
  check(t: T): void
  open(t: T): void
  hold?: boolean // false = 길게 누르기 체크를 쓰는 쪽이 함(칸 끌기, F4-5)
}

export function useItemPress<T, K>(o: ItemPressOpts<T, K>) {
  const [focused, setFocused] = useState<K | null>(null)
  const [dragOk, setDragOk] = useState(false) // 마우스로 누를 때만 draggable(SD3(터치 드래그 제외))
  const opts = useRef(o)
  opts.current = o
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  const skipClick = useRef(false) // 길게 누르기 뒤따르는 click 무시
  const pointer = useRef('mouse')
  const last = useRef<{ key: K; at: number } | null>(null)

  const cancelPress = useCallback(() => {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }, [])
  useEffect(() => cancelPress, [cancelPress])

  const onPointerDown = useCallback(
    (e: React.PointerEvent, t: T) => {
      pointer.current = e.pointerType
      setDragOk(e.pointerType === 'mouse')
      skipClick.current = false
      cancelPress()
      if (e.pointerType === 'mouse' || opts.current.hold === false) return
      press.current = {
        x: e.clientX,
        y: e.clientY,
        timer: setTimeout(() => {
          press.current = null
          skipClick.current = true
          last.current = null
          opts.current.check(t)
        }, LONG_PRESS_MS),
      }
    },
    [cancelPress],
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const p = press.current
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_MOVE_MAX) cancelPress()
    },
    [cancelPress],
  )

  const onClick = useCallback((e: React.MouseEvent, t: T) => {
    if (skipClick.current) {
      skipClick.current = false
      return
    }
    const o = opts.current
    // 선택 모드 = 칸 안 어디든 체크(위쪽 버튼은 숨김). Ctrl은 상태 라벨 위여도 체크
    const el = pressTarget(e) // BZP3: 터치 보정으로 옮겨진 누름 = 손가락 자리 요소
    const onBtn = !!el.closest('button')
    if (o.selecting() || ((!onBtn || !!el.closest('[data-dg-lbl]')) && (e.ctrlKey || e.metaKey))) {
      last.current = null
      o.check(t)
      return
    }
    if (onBtn) return
    const k = o.key(t),
      now = e.timeStamp
    setFocused(k)
    const l = last.current
    if (l && l.key === k && now - l.at < DOUBLE_MS) {
      last.current = null
      o.open(t)
      return
    }
    last.current = { key: k, at: now }
  }, [])

  return { focused, setFocused, dragOk, onPointerDown, onPointerMove, cancelPress, onClick, lastPointer: () => pointer.current }
}
