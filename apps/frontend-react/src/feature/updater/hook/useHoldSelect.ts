import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

const LONG_PRESS_MS = 500
const PRESS_MOVE_MAX = 10 // px — 넘게 움직이면 스크롤로 보고 취소

export type PickState = 'none' | 'some' | 'all'

// Files 카드 선택 — 행을 길게 누르면(마우스·터치) 선택 모드, 이후 짧게 누르기 = 토글(결정-1(선택 방식)). 선택 = 파일 경로 집합
export function useHoldSelect() {
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set<string>())
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null)
  const skipClick = useRef(false) // 길게 누르기 뒤따르는 click 무시
  const pointer = useRef('mouse')

  const cancelPress = useCallback(() => {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }, [])
  useEffect(() => cancelPress, [cancelPress])

  // onHold = 길게 누른 순간 할 일. 행 안의 버튼에서 누른 것은 무시
  const onPointerDown = (e: PointerEvent, onHold: () => void) => {
    pointer.current = e.pointerType
    skipClick.current = false
    cancelPress()
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        press.current = null
        skipClick.current = true
        onHold()
      }, LONG_PRESS_MS),
    }
  }
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_MOVE_MAX) cancelPress()
  }
  // 터치 길게 누르기의 기본 메뉴만 막는다(마우스 오른쪽 클릭은 그대로)
  const onContextMenu = (e: MouseEvent) => {
    if (pointer.current !== 'mouse') e.preventDefault()
  }
  // click 처리 맨 앞에서 부른다 — true면 길게 누르기의 뒤따르는 click이니 아무것도 하지 않는다
  const consumeClick = () => {
    const s = skipClick.current
    skipClick.current = false
    return s
  }

  const state = (paths: string[]): PickState => {
    const n = paths.filter((p) => picked.has(p)).length
    return n === 0 ? 'none' : n === paths.length ? 'all' : 'some'
  }
  // 전부 체크돼 있으면 전부 해제, 아니면 전부 체크(폴더 = 하위 전체)
  const toggle = (paths: string[]) => {
    const off = state(paths) === 'all'
    setPicked((s) => {
      const next = new Set(s)
      for (const p of paths) off ? next.delete(p) : next.add(p)
      return next
    })
  }
  const start = (paths: string[]) => {
    setSelecting(true)
    setPicked((s) => new Set([...s, ...paths]))
  }
  const clear = useCallback(() => {
    setSelecting(false)
    setPicked(new Set<string>())
  }, [])
  // 목록에서 사라진 경로(지워짐·다른 탭에서 바뀜)를 뺀다
  const keepOnly = useCallback((paths: Iterable<string>) => {
    const have = new Set(paths)
    setPicked((s) => ([...s].every((p) => have.has(p)) ? s : new Set([...s].filter((p) => have.has(p)))))
  }, [])

  return { selecting, picked, onPointerDown, onPointerMove, cancelPress, onContextMenu, consumeClick, state, toggle, start, clear, keepOnly }
}
