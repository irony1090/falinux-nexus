import { useEffect, useRef, useState } from 'react'
import { checkAvailable, type AvailableKind } from '../api/account.api'

// 입력이 멈추고 이만큼 뒤에 확인
const DELAY = 400

export type AvailableState = 'idle' | 'checking' | 'ok' | 'bad'
export type AvailableResult = { state: AvailableState; message: string }

// 아이디·닉네임·이메일 중복 자동 확인 — same(v)가 true면(자기 지금 값 등) 확인하지 않고 idle
export const useAvailable = (kind: AvailableKind, value: string, same: (v: string) => boolean = () => false): AvailableResult => {
  const [result, setResult] = useState<AvailableResult>({ state: 'idle', message: '' })
  const seq = useRef(0) // 늦게 온 옛 응답 버림
  const sameRef = useRef(same)
  sameRef.current = same

  useEffect(() => {
    const v = value.trim()
    const my = ++seq.current
    if (!v || sameRef.current(v)) {
      setResult({ state: 'idle', message: '' })
      return
    }
    setResult({ state: 'checking', message: '' })
    const timer = setTimeout(() => {
      checkAvailable(kind, v)
        .then((r) => {
          if (my === seq.current) setResult({ state: r.available ? 'ok' : 'bad', message: r.message })
        })
        .catch(() => {
          if (my === seq.current) setResult({ state: 'idle', message: '' }) // 확인 실패 = 저장 때 서버가 다시 봄
        })
    }, DELAY)
    return () => clearTimeout(timer)
  }, [kind, value])

  return result
}
