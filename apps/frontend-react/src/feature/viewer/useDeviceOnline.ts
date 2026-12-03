import { useEffect, useRef } from 'react'
import { instanceOnline, useWorkerRoster } from '@/feature/worker/store/roster'

// 인스턴스 접속 여부. 명부가 오기 전(loaded=false)의 online=false는 "모름"이라 onChange로 알리지 않는다 —
// 처음 명부 도착은 was=undefined라 "다시 접속"(was=false)과 구별됨
export function useDeviceOnline(instance: string, onChange: (online: boolean, was: boolean | undefined) => void) {
  const { devices, loaded } = useWorkerRoster()
  const online = instanceOnline(devices, instance)
  const prev = useRef<boolean>(undefined)
  const cb = useRef(onChange)
  cb.current = onChange
  useEffect(() => {
    if (!loaded || prev.current === online) return
    const was = prev.current
    prev.current = online
    cb.current(online, was)
  }, [loaded, online])
  return { online, loaded }
}
