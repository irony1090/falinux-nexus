import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import type { Cam } from '../core/types'
import { DEFAULT_KEYS, formatCam, readUrl, writeUrl, type UrlKeys } from '../core/url'

// 보드 보기 상태 <-> URL (U1~U3, REF-util-board.md 6절).
// open = 기록 남김(뒤로 가기로 닫힘) / sel·cam = 주소만 바꿈 / cam은 움직임이 멈춘 뒤에 쓴다.
// PF1: 움직이는 동안 cam은 ref에만 두고 state·주소는 멈춘 뒤에 바꾼다(프레임마다 사용처 화면 전체가 다시 그려지지 않게).
// Board는 cam prop 값이 바뀔 때만 따라가므로 늦게 온 같은 값은 아무 일도 안 한다.

const CAM_WRITE_MS = 300
const OPENED = 'boardOpened' // 우리가 push한 기록 표시(닫기 = 뒤로 가기)

// 타이머에서 부르면 렌더 때의 params가 낡았을 수 있어 지금 주소에서 읽는다
const current = () => new URLSearchParams(window.location.search)

export function useBoardUrl(keys: UrlKeys = DEFAULT_KEYS) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const url = readUrl(params, keys)
  const [cam, setCamState] = useState<Cam | undefined>(url.cam)
  const written = useRef(url.cam ? formatCam(url.cam) : '')
  const timer = useRef(0)
  // U3: 처음 주소에 open만 있고 cam이 없으면 그 항목에 카메라를 맞춘다
  const [focusId] = useState(url.cam ? undefined : url.open)

  // 뒤로 가기(카드 닫기)로 주소의 cam이 옛 값이 돼도 카메라는 그대로 두고 주소를 지금 값으로 고친다(U2: cam은 기록 대상 아님)
  const urlCam = params.get(keys.cam) ?? ''
  const live = useRef(cam) // 지금 카메라(움직이는 중 포함)
  useEffect(() => {
    if (urlCam === written.current) return
    if (live.current) setCam(live.current)
    else setCamState((live.current = readUrl(params, keys).cam))
  }, [urlCam])

  useEffect(() => () => clearTimeout(timer.current), [])

  const setCam = (k: Cam) => {
    live.current = k
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setCamState(k)
      written.current = formatCam(k)
      setParams(writeUrl(current(), { cam: k }, keys), { replace: true, preventScrollReset: true, state: window.history.state?.usr })
    }, CAM_WRITE_MS)
  }
  const setSel = (id: string | undefined) => {
    if (id === url.sel) return
    setParams(writeUrl(current(), { sel: id }, keys), { replace: true, preventScrollReset: true, state: window.history.state?.usr })
  }
  const open = (id: string) => {
    if (id === url.open) return
    setParams(writeUrl(current(), { open: id }, keys), { preventScrollReset: true, state: { [OPENED]: true } })
  }
  const close = () => {
    if (!url.open) return
    if ((location.state as Record<string, unknown> | null)?.[OPENED]) navigate(-1)
    else setParams(writeUrl(current(), { open: undefined }, keys), { replace: true, preventScrollReset: true })
  }

  return { cam, setCam, sel: url.sel, setSel, open: url.open, openItem: open, closeItem: close, focusId }
}
