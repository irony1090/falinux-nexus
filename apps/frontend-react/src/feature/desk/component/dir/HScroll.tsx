import { Box } from '@mui/material'
import { useEffect, useRef, useState, type ReactNode } from 'react'

// 가로로 넘치는 버튼 줄(Vue HScroll.vue): 막대 숨김, 넘친 쪽 가장자리 흐림, 세로 휠 = 가로 스크롤
const FADE = '18px'
const mask = (l: boolean, r: boolean) =>
  l || r ? `linear-gradient(to right, ${l ? 'transparent' : 'black'}, black ${FADE}, black calc(100% - ${FADE}), ${r ? 'transparent' : 'black'})` : undefined

export function HScroll({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ l: false, r: false })
  const update = () => {
    const el = outer.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    const l = max > 1 && el.scrollLeft > 1
    const r = max > 1 && el.scrollLeft < max - 1
    setFade((f) => (f.l === l && f.r === r ? f : { l, r }))
  }
  useEffect(() => {
    const el = outer.current
    if (!el || !inner.current) return
    // 카드 틀이 휠을 카드에서 멈추므로 React onWheel(뿌리에서 처리)은 오지 않음 -> 요소에 직접
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
      el.scrollLeft += e.deltaY
      e.preventDefault()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    // 바깥 폭(카드 크기)과 안쪽 폭(버튼이 늘고 줆) 둘 다 봄
    const ro = new ResizeObserver(update)
    ro.observe(el)
    ro.observe(inner.current)
    return () => {
      el.removeEventListener('wheel', onWheel)
      ro.disconnect()
    }
  }, [])
  return (
    <Box
      ref={outer}
      data-hscroll=""
      onScroll={update}
      sx={{
        flex: '0 1 auto', minWidth: 0, display: 'flex', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' }, maskImage: mask(fade.l, fade.r),
      }}
    >
      <Box ref={inner} sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}>
        {children}
      </Box>
    </Box>
  )
}
