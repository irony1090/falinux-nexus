import { useState } from 'react'
import { invalidateMember } from '../api/queries'

// 카드 안 변경 요청: 진행 중 표시 + 실패 글 + 성공하면 done 뒤 다시 읽기. copy(끄는 동안의 사본)면 아무것도 안 함
export function useRun(copy: boolean) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()
  const run = <T,>(job: () => Promise<T>, done?: (v: T) => void, fail = '요청에 실패했습니다') => {
    if (copy) return
    setBusy(true)
    setMessage(undefined)
    job()
      .then(async (v) => {
        done?.(v)
        await invalidateMember()
      })
      .catch((err) => setMessage(err?.message || fail))
      .finally(() => setBusy(false))
  }
  return { busy, setBusy, message, setMessage, run }
}
