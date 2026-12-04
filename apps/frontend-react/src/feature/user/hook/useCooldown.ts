import { useCallback, useEffect, useRef, useState } from 'react'

// 남은 초 세기("새 번호 (52초)") — 서버의 재발송 간격과 같은 60초
export const RESEND_SEC = 60

export const useCooldown = () => {
  const [left, setLeft] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const until = useRef(0)

  const stop = useCallback(() => {
    clearInterval(timer.current)
    setLeft(0)
  }, [])
  // 화면이 꺼졌다 켜져도 맞게 — 횟수가 아니라 끝나는 시각으로 잰다
  const tick = useCallback(() => {
    const l = Math.max(0, Math.ceil((until.current - Date.now()) / 1000))
    setLeft(l)
    if (!l) stop()
  }, [stop])
  const start = useCallback(
    (sec = RESEND_SEC) => {
      stop()
      until.current = Date.now() + sec * 1000
      tick()
      timer.current = setInterval(tick, 500)
    },
    [stop, tick],
  )
  useEffect(() => stop, [stop])
  return { left, start, stop }
}
