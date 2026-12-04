import { Box, ButtonBase, InputBase } from '@mui/material'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useBarAt } from './barAt'

// 경로 직접 입력 + 자동완성(Vue PathInput.vue, REF-path-input.md 경로-3·경로-4). 폴더·장비 카드가 같이 씀
// ↑↓ = 후보 고르기 · Tab = 하나면 그것, 여럿이면 공통 앞부분(셸과 같음) · Enter = 고른 후보 또는 이동 · Esc·바깥 = 닫기
export type PathCand = {
  key: string
  label: string
  fill: string // 고르면 입력칸에 들어갈 전체 글자(구분자로 끝남 = 바로 다음 단계 후보)
  hint?: string
}

interface Props {
  value: string
  suggest(text: string): Promise<{ items: PathCand[]; more?: boolean }> // 실패·옛 worker면 빈 목록
  submit(text: string): Promise<string | undefined> // 오류 글을 돌려주면 입력칸에 남고, 없으면 닫음(이동은 부른 쪽이)
  onPick?(c: PathCand): void
  onClose(): void
}

const SUGGEST_WAIT_MS = 120
const LIST_MAX = 240
const LIST_MIN = 56 // 이보다 좁으면 넘쳐도 이만큼은 보임
const LIST_GAP = 6 // 입력칸과 띄운 2px + 카드 끝 여유

export function PathInput({ value, suggest, submit, onPick, onClose }: Props) {
  const [text, setText] = useState(value)
  const [items, setItems] = useState<PathCand[]>([])
  const [more, setMore] = useState(false)
  const [hi, setHi] = useState(-1) // -1 = 없음 -> Enter는 이동
  const [err, setErr] = useState('')
  const busy = useRef(false)
  const seq = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const fns = useRef({ suggest, submit })
  fns.current = { suggest, submit }

  const load = async (t: string) => {
    const my = ++seq.current
    try {
      const r = await fns.current.suggest(t)
      if (my !== seq.current) return // 그사이 더 쳤음
      setItems(r.items)
      setMore(!!r.more)
    } catch {
      if (my !== seq.current) return
      setItems([])
      setMore(false)
    }
    setHi(-1)
  }
  const loadSoon = (t: string) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void load(t), SUGGEST_WAIT_MS)
  }
  useEffect(() => {
    input.current?.focus()
    input.current?.select()
    return () => {
      clearTimeout(timer.current)
      seq.current++
    }
  }, [])

  // 글자가 바뀌면 옛 목록·강조를 바로 버림 — 새 후보가 오기 전 Enter가 옛 후보를 다시 고르지 않게
  const change = (t: string) => {
    setText(t)
    setErr('')
    setItems([])
    setMore(false)
    setHi(-1)
    loadSoon(t)
  }
  const choose = (c: PathCand) => {
    setText(c.fill)
    setErr('')
    setItems([])
    setHi(-1)
    onPick?.(c)
    clearTimeout(timer.current)
    void load(c.fill)
    requestAnimationFrame(() => {
      const el = input.current
      if (el) el.selectionStart = el.selectionEnd = el.value.length
    })
  }
  const complete = () => {
    if (!items.length) return
    if (items.length === 1) return choose(items[0]!)
    let common = items[0]!.fill
    for (const c of items) {
      let i = 0
      while (i < common.length && i < c.fill.length && common[i] === c.fill[i]) i++
      common = common.slice(0, i)
    }
    if (common.length > text.length) change(common)
  }
  const doSubmit = async () => {
    if (busy.current) return
    busy.current = true
    try {
      const e = await fns.current.submit(text)
      if (e) setErr(e)
      else onClose()
    } finally {
      busy.current = false
    }
  }
  const move = (d: number) => {
    const n = items.length
    if (!n) return
    const next = hi < 0 ? (d > 0 ? 0 : n - 1) : (hi + d + n) % n
    setHi(next)
    // 목록 안에서만 스크롤 — scrollIntoView는 카드 속까지 밀어 입력칸이 가려짐(시험-F7-7-2)
    requestAnimationFrame(() => {
      const box = list.current
      const el = box?.children[next] as HTMLElement | undefined
      if (!box || !el) return
      if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop
      else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight
    })
  }
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // 탁자 단축키로 새지 않게
    if (e.nativeEvent.isComposing) return
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(1); break
      case 'ArrowUp': e.preventDefault(); move(-1); break
      case 'Tab': e.preventDefault(); complete(); break
      case 'Escape': e.preventDefault(); onClose(); break
      case 'Enter': {
        e.preventDefault()
        const c = items[hi]
        if (c) choose(c)
        else void doSubmit()
        break
      }
    }
  }

  const up = useBarAt() === 'bottom' // 경로 줄이 카드 아래면 후보는 위로
  // 후보 목록 높이 = 카드 몸통 안 남은 자리(최대 LIST_MAX). 보드 배율이 걸려 있어 화면 px를 카드 px로 바꿈(시험-F7-7-2)
  const wrap = useRef<HTMLDivElement>(null)
  const [maxH, setMaxH] = useState(LIST_MAX)
  const shown = !!err || items.length > 0
  useLayoutEffect(() => {
    const me = wrap.current
    const room = me?.closest('[data-board-ui]')
    if (!shown || !me || !(room instanceof HTMLElement)) return
    const r = room.getBoundingClientRect()
    const m = me.getBoundingClientRect()
    const k = room.offsetHeight ? r.height / room.offsetHeight : 1
    const px = (up ? m.top - r.top : r.bottom - m.bottom) / k - LIST_GAP
    setMaxH(Math.max(LIST_MIN, Math.min(LIST_MAX, Math.floor(px))))
  }, [shown, up])
  return (
    <Box ref={wrap} data-path-input="" sx={{ position: 'relative', flex: '1 1 200px', minWidth: 0, display: 'flex' }}>
      <InputBase
        inputRef={input}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={onKey}
        onBlur={onClose}
        inputProps={{ spellCheck: false, autoComplete: 'off', 'aria-label': '경로' }}
        sx={(t) => ({
          flex: 1, minWidth: 0, height: 24, px: 0.75, fontSize: 12, fontFamily: t.mono, bgcolor: 'background.paper',
          border: `1px solid ${err ? t.palette.error.main : t.palette.primary.main}`, borderRadius: '999px',
        })}
      />
      {shown && (
        // mousedown 막기: 고르는 동안 입력칸이 blur(= 닫힘)되지 않게
        <Box
          onMouseDown={(e) => e.preventDefault()}
          sx={(t) => ({
            position: 'absolute', [up ? 'bottom' : 'top']: 'calc(100% + 2px)', left: 0, right: 0, zIndex: 5, display: 'flex', flexDirection: 'column', maxHeight: maxH,
            bgcolor: 'background.paper', border: `1px solid ${t.palette.divider}`, borderRadius: '8px', boxShadow: 3, overflow: 'hidden',
          })}
        >
          {err && <Box sx={{ px: 1, py: 0.5, fontSize: 12, color: 'error.main' }}>{err}</Box>}
          <Box ref={list} sx={{ position: 'relative', display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
            {items.map((c, i) => (
              <ButtonBase
                key={c.key}
                tabIndex={-1}
                data-path-cand={c.label}
                onClick={() => choose(c)}
                sx={(t) => ({ justifyContent: 'flex-start', gap: 1, px: 1, py: 0.5, fontSize: 12, fontFamily: t.mono, bgcolor: i === hi ? 'action.selected' : undefined, '&:hover': { bgcolor: 'action.hover' } })}
              >
                <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {c.label}
                </Box>
                {c.hint && (
                  <Box component="span" sx={{ ml: 'auto', opacity: 0.6, fontSize: 11 }}>
                    {c.hint}
                  </Box>
                )}
              </ButtonBase>
            ))}
          </Box>
          {more && <Box sx={{ px: 1, py: 0.5, opacity: 0.6, fontSize: 11 }}>더 있음 — 더 쳐서 좁히기</Box>}
        </Box>
      )}
    </Box>
  )
}
