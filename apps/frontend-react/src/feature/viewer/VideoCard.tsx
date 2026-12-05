import { Box, CircularProgress } from '@mui/material'
import { mdiDownload, mdiFileQuestionOutline, mdiLanDisconnect, mdiMovieOffOutline, mdiRefresh } from '@mdi/js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { CardFrame } from '@/feature/desk/component/CardFrame'
import { folderIdOf } from '@/feature/desk/api/desk.api'
import type { CardBodyProps } from '@/feature/desk/cardBody'
import { LEVEL } from '@/feature/desk/kinds'
import { getVideoPosition, probeWorkerFile, saveVideoPosition, viewFileUrl } from '@/feature/worker/api/worker.api'
import { CardTransfers } from '@/feature/worker/component/CardTransfers'
import { download } from '@/feature/worker/store/transfers'
import { fileName, viewKindOf } from '@/feature/worker/util/fileKind'
import { parentPathOf } from '@/feature/worker/util/workerDir'
import { useDeviceOnline } from './useDeviceOnline'
import { ViewNotice } from './ViewNotice'

// 영상 카드(F4-4(이미지·영상 카드), vault REF-react-rework-f4.md · REF-video-view.md) — 사본 없이 Range 재생 + S1(이어보기)

export function VideoCard({ card, onPick, onClose, copy }: CardBodyProps) {
  const path = card.path ?? ''
  return (
    <CardFrame card={card} onClose={onClose}>
      <Box data-board-ui="" onPointerDownCapture={onPick} sx={{ position: 'absolute', inset: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <Box sx={{ position: 'relative', flex: 1, minHeight: 0 }}>
          {viewKindOf(path) === 'video' && card.instance ? (
            copy ? (
              <FrameCopy cardId={card.id} />
            ) : (
              <VideoView cardId={card.id} canDownload={card.level >= LEVEL.operate} instance={card.instance} folderId={folderIdOf(card)} path={path} />
            )
          ) : (
            <ViewNotice cover icon={mdiFileQuestionOutline} text="이 형식은 아직 볼 수 없습니다" />
          )}
        </Box>
        {!copy && <CardTransfers cardId={card.id} />}
      </Box>
    </CardFrame>
  )
}

interface ViewProps {
  cardId: number
  canDownload: boolean
  instance: string
  folderId: number
  path: string
}

// 재발 방지: 끄는 동안의 사본(copy)에는 <video>를 만들지 않는다 — 같은 파일을 또 읽고, 사본이 사라질 때 보내는 위치 저장이 진짜 카드의 이어보기 자리를 덮는다
// 사본 = 진짜 카드가 지금 보이는 장면 한 장
function FrameCopy({ cardId }: { cardId: number }) {
  const el = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const from = document.querySelector<HTMLVideoElement>(`[data-board-item="${cardId}"] video`)
    const to = el.current
    if (!to || !from?.videoWidth) return
    to.width = from.videoWidth
    to.height = from.videoHeight
    to.getContext('2d')?.drawImage(from, 0, 0)
  }, [cardId])
  return <Box component="canvas" ref={el} width={0} height={0} sx={(t) => ({ display: 'block', width: '100%', height: '100%', objectFit: 'contain', bgcolor: t.color.terminal })} />
}

type Status = 'loading' | 'ok' | 'offline' | 'unplayable' | 'error'
const SAVE_EVERY_MS = 10_000 // 재생 중 위치 저장 간격
const END_MARGIN = 1 // 끝에서 이만큼(초) 안의 저장 위치는 처음부터

function VideoView({ cardId, canDownload, instance, folderId, path }: ViewProps) {
  const [status, setStatusState] = useState<Status>('loading')
  const statusRef = useRef(status)
  // 저장·정지 이벤트가 다시 그리기 전에 오므로 ref를 먼저 바꾼다
  const setStatus = (s: Status) => {
    statusRef.current = s
    setStatusState(s)
  }
  const [errorText, setErrorText] = useState('')
  const [loadKey, setLoadKey] = useState(0) // 바꾸면 <video>를 다시 만들어 다시 요청

  const video = useRef<HTMLVideoElement>(null)
  const setVideo = useCallback((el: HTMLVideoElement | null) => {
    if (el) video.current = el // 떼어낼 때의 null은 무시: 사라지는 순간의 저장이 읽는다
  }, [])
  const resume = useRef<{ t: number; play: boolean }>(null) // 끊기기 직전 자리 — 다시 불러온 뒤 그리로(재생 중이었으면 이어서)
  const saved = useRef<number>(null) // 서버에 저장된 자리
  const savedReady = useRef<Promise<unknown>>(Promise.resolve())
  const restored = useRef(false) // 저장된 자리를 확인해 옮겼나
  const lastPos = useRef(-1)
  const lastAt = useRef(0)

  // 저장 = 정지·탐색·끝·재생 중 10초마다·창 숨김·닫기. 끝까지 봤으면 0(다음엔 처음부터)
  const savePos = useCallback(
    (keepalive = false) => {
      const el = video.current
      if (!el || statusRef.current !== 'ok' || el.readyState === 0) return
      const pos = el.ended ? 0 : el.currentTime
      if (pos === 0 && !el.ended && !restored.current) return // 저장된 자리로 옮기기 전의 0초가 저장본을 덮지 않게
      lastAt.current = Date.now()
      if (Math.abs(pos - lastPos.current) < 0.5) return
      lastPos.current = pos
      void saveVideoPosition(instance, path, pos, keepalive).catch(() => {})
    },
    [instance, path],
  )

  // 처음 불러올 때의 저장 자리. layout 효과 = <video>의 첫 이벤트보다 먼저
  useLayoutEffect(() => {
    savedReady.current = getVideoPosition(instance, path).then(
      (r) => (saved.current = r.pos),
      () => {},
    )
  }, [instance, path])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && savePos(true)
    const onPageHide = () => savePos(true)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [savePos])
  // 사라질 때(닫기·탁자 바꾸기). layout 정리 = <video>가 아직 문서에 있을 때. 닫기면 서버가 버림(P1(위치 지우는 시점))
  useLayoutEffect(() => () => savePos(true), [savePos])

  const keepSpot = () => {
    const el = video.current
    if (!resume.current && el && el.readyState > 0) resume.current = { t: el.currentTime, play: !el.paused }
  }
  const reload = () => {
    keepSpot()
    setStatus('loading')
    setLoadKey((k) => k + 1)
  }

  const { online } = useDeviceOnline(instance, (now, was) => {
    if (!now && was === true) {
      // 순서 의존: 저장(status ok일 때만) -> 자리·재생 여부 기억 -> 정지
      savePos()
      keepSpot()
      video.current?.pause()
      setStatus('offline')
    } else if (now && (statusRef.current === 'offline' || statusRef.current === 'error')) reload() // 첫 명부 도착만으로는 다시 만들지 않음
  })

  const onMeta = async (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget
    setStatus('ok')
    lastAt.current = Date.now()
    const back = resume.current
    if (back) {
      resume.current = null
      restored.current = true
      el.currentTime = back.t
      if (back.play) void el.play().catch(() => {})
      return
    }
    await savedReady.current // 메타데이터보다 늦게 와도 그때 옮김
    if (el !== video.current || !el.isConnected) return // 기다리는 사이 <video>를 다시 만듦 — 새 요소의 onMeta가 옮긴다
    const pos = saved.current
    if (pos !== null && pos < el.duration - END_MARGIN && el.currentTime === 0) el.currentTime = pos
    saved.current = null
    restored.current = true
  }

  // <video>는 HTTP 오류와 코덱 오류를 같은 코드로 알려 probe로 다시 묻는다 — 서버가 받아 주면 브라우저가 못 푸는 것
  const onError = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const el = e.currentTarget
    keepSpot()
    if (!online) return setStatus('offline')
    setStatus('error')
    setErrorText('')
    if (el.error?.code === MediaError.MEDIA_ERR_NETWORK) return setErrorText('불러오는 중 끊겼습니다')
    const stale = () => el !== video.current || statusRef.current !== 'error'
    probeWorkerFile(instance, folderId, path).then(
      () => stale() || setStatus('unplayable'),
      (err: CatchErrorResponse) => stale() || setErrorText(err.message || '불러오지 못했습니다'),
    )
  }

  // 진행·중단은 아래 줄 전송 알약에서
  const onDownload = () =>
    void download({ cardId, instance, folderId, dir: parentPathOf(path) }, [{ name: fileName(path), path, kind: 'file', size: 0, modTime: 0 }])

  return (
    <>
      <Box
        component="video"
        key={loadKey}
        ref={setVideo}
        src={viewFileUrl(instance, folderId, path)}
        controls
        preload="metadata"
        playsInline
        data-video=""
        data-status={status}
        onLoadedMetadata={onMeta}
        onError={onError}
        onPause={() => savePos()}
        onSeeked={() => savePos()}
        onEnded={() => savePos()}
        onTimeUpdate={() => Date.now() - lastAt.current >= SAVE_EVERY_MS && savePos()}
        // 안내가 덮는 동안은 감춤 — 어두운 여백색이 안내 가장자리로 비치지 않게
        sx={(t) => ({ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', bgcolor: t.color.terminal, visibility: status === 'loading' || status === 'ok' ? 'visible' : 'hidden' })}
      />
      {status === 'loading' && (
        <Box sx={(t) => ({ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', color: t.color.onTerminal })}>
          <CircularProgress size={24} color="inherit" />
        </Box>
      )}
      {status === 'offline' && <ViewNotice cover icon={mdiLanDisconnect} text="장비가 접속해 있지 않습니다" sub="다시 접속하면 보던 자리부터 불러옵니다" />}
      {status === 'unplayable' && (
        <ViewNotice cover warn icon={mdiMovieOffOutline} text="이 브라우저에서 재생할 수 없는 영상입니다" sub="코덱(HEVC 등)을 지원하지 않습니다">
          {canDownload && (
            <CtSeg data-act="download" disabled={!online} onClick={onDownload}>
              <MdiIcon path={mdiDownload} size={14} />
              내려받기
            </CtSeg>
          )}
        </ViewNotice>
      )}
      {status === 'error' && (
        <ViewNotice cover warn icon={mdiMovieOffOutline} text={errorText || '불러오지 못했습니다'}>
          <CtSeg data-act="retry" onClick={reload}>
            <MdiIcon path={mdiRefresh} size={14} />
            다시
          </CtSeg>
        </ViewNotice>
      )}
    </>
  )
}
