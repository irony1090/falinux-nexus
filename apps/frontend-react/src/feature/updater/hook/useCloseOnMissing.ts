import { useEffect, useRef } from 'react'
import { useAdminDesk } from '@/feature/admin/adminDesk'

// 주소-5(없는 대상): 지워진 장비·빌드·배포의 카드는 닫는다. desk는 카드가 바뀔 때마다 새 값이라 effect 의존에 넣지 않음
export function useCloseOnMissing(cardKey: string, error: unknown, copy: boolean) {
  const api = useAdminDesk()
  const desk = useRef(api)
  desk.current = api
  const missing = (error as { status?: number } | null)?.status === 404
  useEffect(() => {
    if (missing && !copy) desk.current.close(cardKey)
  }, [missing, copy, cardKey])
}
