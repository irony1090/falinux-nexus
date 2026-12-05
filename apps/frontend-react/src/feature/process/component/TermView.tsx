import '@xterm/xterm/css/xterm.css'
import { Box } from '@mui/material'
import { useEffect, useRef } from 'react'
import { useStore } from '@/common/util/useStore'
import { attach, detach, handleOf, syncSize, termFontReady, termStore } from '../store/term.store'
import { bindTouchScroll } from '../util/touchScroll'

// 터미널 상자: 스토어의 xterm DOM을 붙였다 뗀다(지킴-1). 크기 주인 = 이 상자에 맞춰 PTY 크기를 보냄 /
// 아니면 주인의 칸 수로 고정하고 넘치면 상자 안에서 스크롤(새-7(크기 주인)).
// 끄는 동안 보드가 카드를 한 번 더 그린 사본(조상에 data-board-item 없음)은 붙이기만 하고 크기는 건드리지 않는다(새-2)
const FIT_WAIT = 150 // 카드 크기 변경이 몰아서 오므로 멈춘 뒤 한 번(새-5(크기 반영 시점))

export function TermView({ uid }: { uid: string }) {
  const el = useRef<HTMLDivElement>(null)
  const { procs, owners } = useStore(termStore)
  const proc = procs[uid]
  const owner = !!owners[uid]
  const has = !!proc
  const cols = proc?.cols, rows = proc?.rows

  const live = useRef({ owner, cols, rows })
  live.current = { owner, cols, rows }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const copy = useRef(false)

  const layout = () => {
    const h = handleOf(uid), box = el.current
    if (!h || !box || copy.current || h.term.element?.parentElement !== box) return
    const now = live.current
    if (now.owner) {
      const dim = h.fit.proposeDimensions()
      if (!dim || !(dim.cols > 0) || !(dim.rows > 0)) return // 지킴-10(fit): 크기 0(마운트 직후·숨김)이면 NaN
      if (dim.cols !== h.term.cols || dim.rows !== h.term.rows) h.term.resize(dim.cols, dim.rows)
      syncSize(uid, dim.cols, dim.rows)
      return
    }
    if (now.cols && now.rows && now.cols > 0 && now.rows > 0 && (now.cols !== h.term.cols || now.rows !== h.term.rows)) h.term.resize(now.cols, now.rows)
  }
  const schedule = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(layout, FIT_WAIT)
  }

  // 등록(ensure)보다 먼저 마운트될 수 있다 -> process가 생기면 그때 붙인다
  useEffect(() => {
    const box = el.current
    if (!box || !has) return
    copy.current = !box.closest('[data-board-item]')
    attach(uid, box)
    if (copy.current) return () => detach(uid, box)
    const ro = new ResizeObserver(schedule)
    ro.observe(box)
    const unbind = bindTouchScroll(box, () => handleOf(uid)?.term, () => !live.current.owner)
    schedule()
    return () => {
      clearTimeout(timer.current)
      ro.disconnect()
      unbind()
      detach(uid, box)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, has])

  useEffect(schedule, [owner, cols, rows]) // eslint-disable-line react-hooks/exhaustive-deps
  // 글꼴을 다 받으면 칸 크기가 바뀜 -> 주인은 칸 수를 다시 맞춤
  useEffect(() => {
    let on = true
    void termFontReady().then(() => on && schedule())
    return () => void (on = false)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Box
      ref={el}
      data-term-uid={uid}
      data-term-owner={owner ? '1' : '0'}
      sx={{
        width: '100%',
        height: '100%',
        overflow: owner ? 'hidden' : 'auto', // 주인 칸 수로 고정된 화면은 카드보다 클 수 있다
        touchAction: 'pan-x', // 세로 쓸기는 bindTouchScroll이 맡는다
        // 스크롤바 위 터치를 브라우저가 팬으로 가져가면 pointercancel로 드래그가 끊긴다(지킴-9)
        '& .xterm-scrollable-element > .scrollbar': { touchAction: 'none' },
      }}
    />
  )
}
