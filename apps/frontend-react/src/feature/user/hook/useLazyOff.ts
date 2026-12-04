import { useEffect, useState } from 'react'

// 켜질 땐 바로, 꺼질 땐 ms 뒤 — 짧은 요청에서 "처리 중" 표시가 깜박이지 않게(옛 LazyListener startLazy: v => !v, 750ms)
export const useLazyOff = (value: boolean, ms = 750): boolean => {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (value) {
      setShown(true)
      return
    }
    const t = setTimeout(() => setShown(false), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return shown
}
