import { Box, CircularProgress } from '@mui/material'
import { mdiFileQuestionOutline, mdiFitToScreenOutline, mdiImageBrokenVariant, mdiLanDisconnect, mdiRefresh } from '@mdi/js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { CardFrame } from '@/feature/desk/component/CardFrame'
import { folderIdOf } from '@/feature/desk/api/desk.api'
import type { CardBodyProps } from '@/feature/desk/cardBody'
import { probeWorkerFile, viewFileUrl } from '@/feature/worker/api/worker.api'
import { viewKindOf } from '@/feature/worker/util/fileKind'
import { useDeviceOnline } from './useDeviceOnline'
import { ViewNotice } from './ViewNotice'
import { actualView, fitView, panBy, readView, wheelFactor, writeView, zoomAt, type Pt, type Size, type View } from './zoom'

// 이미지 카드(F4-4(이미지·영상 카드), vault REF-react-rework-f4.md · REF-file-view.md) — 휠·핀치 확대, 끌어 이동, 두 번 누름 맞춤, 1:1

export function ImageCard({ card, onPick, onClose }: CardBodyProps) {
  const path = card.path ?? ''
  return (
    <CardFrame card={card} onClose={onClose}>
      <Box data-board-ui="" onPointerDownCapture={onPick} sx={{ position: 'absolute', inset: 0, overflow: 'hidden', userSelect: 'none' }}>
        {viewKindOf(path) === 'image' && card.instance ? (
          <ImageView cardId={card.id} instance={card.instance} folderId={folderIdOf(card)} path={path} />
        ) : (
          <ViewNotice icon={mdiFileQuestionOutline} text="이 형식은 아직 볼 수 없습니다" />
        )}
      </Box>
    </CardFrame>
  )
}

type Load = 'loading' | 'ok' | 'error'
const SAVE_WAIT = 300
const DOUBLE_TAP_MS = 300
const TAP_MOVE_PX = 10 // 이보다 움직이면 탭이 아님(화면 px)
const DRAG_PX = 3 // 이보다 움직여야 끌기(누르기만 한 손떨림이 맞춤 상태를 풀지 않게)

// 상자 기준 레이아웃 px. 탁자 배율(카메라)만큼 화면 px와 다르므로 나눠야 커서 기준이 맞음
const localPt = (el: HTMLElement, e: { clientX: number; clientY: number }): Pt => {
  const r = el.getBoundingClientRect()
  const q = r.width / el.offsetWidth || 1
  return { x: (e.clientX - r.left) / q, y: (e.clientY - r.top) / q }
}

function ImageView({ cardId, instance, folderId, path }: { cardId: number; instance: string; folderId: number; path: string }) {
  const [status, setStatus] = useState<Load>('loading')
  const [errorText, setErrorText] = useState('')
  const [reloadAt, setReloadAt] = useState(0) // 0 = 처음. 바꾸면 <img>를 다시 만들어 다시 요청
  const [box, setBox] = useState<Size>({ w: 0, h: 0 })
  const [nat, setNat] = useState<Size>({ w: 0, h: 0 })
  const [view, setViewState] = useState<View | null>(() => readView(cardId))

  const boxEl = useRef<HTMLDivElement>(null)
  // 다시 그리기 전에 휠·포인터가 또 오므로 셈은 ref의 값으로
  const viewRef = useRef(view)
  const natRef = useRef(nat)
  const boxRef = useRef(box)
  const statusRef = useRef(status)
  statusRef.current = status

  const cur = () => viewRef.current ?? fitView(natRef.current, boxRef.current)

  const dirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const flush = useCallback(() => {
    clearTimeout(timer.current)
    if (!dirty.current) return // 바꾼 적 없는 카드(끄는 동안의 사본 포함)는 안 씀
    dirty.current = false
    writeView(cardId, viewRef.current)
  }, [cardId])
  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  const setView = (v: View | null) => {
    viewRef.current = v
    setViewState(v)
    dirty.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, SAVE_WAIT)
  }
  const toFit = () => setView(null)
  const toActual = () => setView(actualView(natRef.current, boxRef.current))

  const measure = useCallback(() => {
    const el = boxEl.current
    if (!el) return
    const next = { w: el.clientWidth, h: el.clientHeight }
    boxRef.current = next
    setBox((p) => (p.w === next.w && p.h === next.h ? p : next))
  }, [])
  useLayoutEffect(() => {
    const el = boxEl.current
    if (!el) return
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measure])

  // 휠은 요소에 직접(React onWheel은 passive라 preventDefault 불가)
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    if (e.ctrlKey) return // Ctrl+휠 = 탁자 확대(CardFrame·보드로 그대로 넘김)
    e.preventDefault()
    e.stopPropagation()
    if (statusRef.current === 'ok' && boxEl.current) setView(zoomAt(cur(), localPt(boxEl.current, e), wheelFactor(e.deltaY)))
  }
  useEffect(() => {
    const el = boxEl.current
    if (!el) return
    const on = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', on, { passive: false })
    return () => el.removeEventListener('wheel', on)
  }, [])

  // 장비가 끊겨도 요청 — 서버가 마지막 사본을 줌(없으면 409 = 끊김 안내)
  const seq = useRef(0) // 다시 불러온 뒤에 온 옛 probe 답을 버림
  const reload = () => {
    seq.current = Date.now()
    setStatus('loading')
    setReloadAt(seq.current)
  }
  const { online, loaded } = useDeviceOnline(instance, (now, was) => {
    if (now && was === false) reload() // 다시 접속(처음 명부 도착은 was 모름)
  })
  const offline = loaded && !online

  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget
    measure()
    // 크기 없는 SVG는 natural 크기가 0 — 상자 크기로
    const n = { w: img.naturalWidth || boxRef.current.w, h: img.naturalHeight || boxRef.current.h }
    natRef.current = n
    setNat(n)
    setStatus('ok')
  }
  // <img>는 실패 원인을 알려 주지 않아 probe로 다시 물어 서버 메시지(파일 없음·권한 등)를 보임. 끊김이면 사본이 없는 것
  const onError = () => {
    setStatus('error')
    setErrorText('')
    if (offline) return
    const my = seq.current
    probeWorkerFile(instance, folderId, path).then(
      () => my === seq.current && setErrorText('표시할 수 없는 이미지입니다'),
      (e: CatchErrorResponse) => my === seq.current && setErrorText(e.message || '불러오지 못했습니다'),
    )
  }

  // 포인터 1개 = 끌어 이동. 두 손가락은 탁자 확대·이동(제스처-1, F5-Q8 = 이미지 자체 핀치 없앰, 이미지 확대 = 휠·버튼)
  const pts = useRef(new Map<number, Pt>())
  const tap = useRef({ at: 0, x: 0, y: 0, moved: false, dragging: false })
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (status !== 'ok' || pts.current.size || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pts.current.set(e.pointerId, localPt(e.currentTarget, e))
    tap.current = { ...tap.current, x: e.clientX, y: e.clientY, moved: false, dragging: false }
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pts.current.get(e.pointerId)
    if (!prev) return
    const t = tap.current
    const far = Math.hypot(e.clientX - t.x, e.clientY - t.y)
    if (far > TAP_MOVE_PX) t.moved = true
    if (!t.dragging && far <= DRAG_PX) return // 자리를 안 바꿔 두면 첫 끌기가 그동안 움직인 것까지 옮김
    t.dragging = true
    const next = localPt(e.currentTarget, e)
    pts.current.set(e.pointerId, next)
    setView(panBy(cur(), next.x - prev.x, next.y - prev.y))
  }
  // 터치 두 번 탭 = 맞춤(마우스는 dblclick)
  const onUp = (e: React.PointerEvent) => {
    if (!pts.current.delete(e.pointerId) || pts.current.size || e.pointerType !== 'touch' || tap.current.moved) return
    const now = Date.now()
    if (now - tap.current.at < DOUBLE_TAP_MS) {
      toFit()
      tap.current.at = 0
    } else tap.current.at = now
  }
  const onCancel = (e: React.PointerEvent) => void pts.current.delete(e.pointerId)

  const v = view ?? fitView(nat, box)
  const shown = status === 'error' && offline ? 'offline' : status
  const overImage = { position: 'absolute', bgcolor: 'background.paper', boxShadow: 1 } as const

  return (
    <>
      <Box
        ref={boxEl}
        data-image-box=""
        data-status={shown}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onLostPointerCapture={onCancel} // 두 손가락이 되어 탁자가 가져감
        onDoubleClick={toFit}
        sx={{ position: 'absolute', inset: 0, overflow: 'hidden', touchAction: 'none', cursor: status === 'ok' ? 'grab' : 'default', '&:active': { cursor: status === 'ok' ? 'grabbing' : 'default' } }}
      >
        <img
          key={reloadAt}
          // 재발 방지: Chrome은 같은 주소의 새 <img>에 메모리의 옛 그림을 다시 씀(서버에 안 물음) -> 다시 불러올 땐 주소를 바꿈
          src={viewFileUrl(instance, folderId, path) + (reloadAt ? `&r=${reloadAt}` : '')}
          alt=""
          draggable={false}
          onLoad={onLoad}
          onError={onError}
          style={{
            position: 'absolute', left: 0, top: 0, width: nat.w, height: nat.h, maxWidth: 'none', transformOrigin: '0 0',
            transform: `translate(${v.x}px, ${v.y}px) scale(${v.s})`,
            visibility: status === 'ok' ? 'visible' : 'hidden', // 크기를 알기 전(맞춤 계산 전) 깜빡임 방지
          }}
        />
      </Box>
      {shown === 'loading' && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
          <CircularProgress size={24} />
        </Box>
      )}
      {shown === 'offline' && <ViewNotice icon={mdiLanDisconnect} text="장비가 접속해 있지 않습니다" sub="다시 접속하면 불러옵니다" />}
      {shown === 'error' && (
        <ViewNotice warn icon={mdiImageBrokenVariant} text={errorText || '불러오지 못했습니다'}>
          <CtSeg data-act="retry" onClick={reload}>
            <MdiIcon path={mdiRefresh} size={14} />
            다시
          </CtSeg>
        </ViewNotice>
      )}
      {status === 'ok' && offline && (
        // 찰떡: 카드 왼쪽 벽에 붙는 라벨(벽 쪽 끝 곧게)
        <CtGroup data-stale="" edge="l" size="sm" sx={{ ...overImage, left: 0, top: 8, pointerEvents: 'none' }}>
          <CtSeg tone="warning">
            <MdiIcon path={mdiLanDisconnect} size={13} />
            오프라인 · 마지막 사본
          </CtSeg>
        </CtGroup>
      )}
      {status === 'ok' && (
        <CtGroup data-zoom="" edge="r" size="sm" sx={{ ...overImage, right: 0, bottom: 8 }}>
          <CtSeg tone="txt">{Math.round(v.s * 100)}%</CtSeg>
          <CtSeg data-act="fit" title="맞춤(두 번 누름)" aria-label="맞춤" onClick={toFit}>
            <MdiIcon path={mdiFitToScreenOutline} size={14} />
          </CtSeg>
          <CtSeg data-act="actual" title="실제 크기" aria-label="실제 크기" onClick={toActual}>
            1:1
          </CtSeg>
        </CtGroup>
      )}
    </>
  )
}
