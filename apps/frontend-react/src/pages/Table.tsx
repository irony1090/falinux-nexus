import { Box, Button, CircularProgress, Snackbar, Typography, useMediaQuery, useTheme } from '@mui/material'
import { alpha, type Theme } from '@mui/material/styles'
import { mdiCameraOutline, mdiCogOutline, mdiFitToScreenOutline, mdiSelectionMultiple, mdiShapeSquarePlus } from '@mdi/js'
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Board, bounds, useBoardUrl, type SizeTagSpec, type BoardEdge, type BoardExpand, type BoardHandle, type BoardItem, type Cam, type DragInfo, type ItemPatch, type KeyboardView, type MenuItem, type Pt, type TapInfo } from '../board'
import { useStore, useStoreSel } from '../common/util/useStore'
import { heldSize, type Card, type CardKind } from '../feature/desk/api/desk.api'
import type { CardBodyProps } from '../feature/desk/cardBody'
import { revealStore } from '../feature/desk/cardActs'
import { InstancePick } from '../feature/desk/component/InstancePick'
import { PresetPick } from '../feature/env/PresetPick'
import { DragChip } from '../feature/desk/drag/DragChip'
import { setDeskBoard } from '../feature/desk/drag/cellDrag'
import { camActive, CamFrame, camModeStore, camStore, centerOn, fitAllOn, fitArea, fitCardOn, MiniMap, NameTags, setCamMode, setSelMode, isMoveChord, navChord, panKeyHeld, watchModeKeys, ZoomPill } from '../feature/desk/component/CameraTools'
import { SpotPanel } from '../feature/desk/component/SpotPanel'
import { NavLabels } from '../feature/desk/component/NavLabels'
import { cardCam, navAt, navStore, offScreen, peekLabels, recordNav, resetNav, visitNav } from '../feature/desk/cardNav'
import type { NavKey } from '../feature/desk/modeKeys'
import { bindDeskFocus } from '../feature/desk/deskFocus'
import { addPicks, clearPicks, deskMode, keepPicks, keyHoldStore, quickModeStore, selModeStore, setDeskMode, togglePick } from '../feature/desk/deskMode'
import { QuickPad } from '../feature/desk/component/QuickPad'
import { CardFrame, CardPlaceholder, HEAD_ATTR, TITLE_ATTR } from '../feature/desk/component/CardFrame'
import { DeviceCard } from '../feature/device/DeviceCard'
import { TransferPill } from '../feature/device/TransferPill'
import { FolderCard } from '../feature/folder/FolderCard'
import { ImageCard } from '../feature/viewer/ImageCard'
import { VideoCard } from '../feature/viewer/VideoCard'
import { AccountPill, BoardPill } from '../feature/desk/component/DeskFooter'
import { DeskMemberCard } from '../feature/desk/component/MemberCards'
import { listNumbers, RootCardBody } from '../feature/desk/component/RootCardBody'
import { ARROW, nearestInDir, type Dir } from '../feature/desk/nav'
import { arriveCardCam, blurOtherCard, dropInputOnHead, keyboardOwnsCam, listOpen, revealCardCam, tapReveal } from '../feature/desk/tapFocus'
import { GRID, KINDS, LEVEL, sizeLimit } from '../feature/desk/kinds'
import { boardsStore, closeCard, deskStore, frontCard, loadBoards, moveCard, moveCards, notify, showCard, startNaming, view } from '../feature/desk/store/desk.store'
import { TermCard, TermListPill, TermListTitle, TermSeat } from '../feature/process/component/TermCard'
import { keyBarOn, TermKeyBar } from '../feature/process/component/TermKeyBar'
import { KEY_BAR_H, kbModeStore, kbStore, setKbOpen, SMALL_W, watchKb } from '../feature/process/store/kb.store'
import { containCam } from '../feature/process/util/kbFit'
import { dropKbCam, kbCamOf, saveKbCam } from '../feature/desk/kbCamMemo'
import { bindSpotDesk } from '../feature/desk/camSpots'
import { useBaseZoom } from '../feature/desk/baseZoom'
import { DESK_ZOOM } from '../feature/desk/deskZoom'
import { ensure, focusTerm, prune, termStore } from '../feature/process/store/term.store'
import { boardLooks, cardShape } from '../theme/boardLook'
import { EDGE_STILL_MS } from '../feature/desk/zone/edgeSnap'
import { closeEdge, dropEdge, edgeLiveStore, moveEdge, openEdge } from '../feature/desk/zone/edgeSnap.store'
import { EdgeMarks } from '../feature/desk/zone/EdgeMarks'
import { ZoneSettings } from '../feature/desk/zone/ZoneSettings'
import { ZoneDraw, ZoneOver, ZoneUnder } from '../feature/desk/zone/ZoneLayer'
import { clearSnap, dropSnap, hoverSnap, setLifted, setOut, SNAP_KEEP, unsnapCard, zoneLiveStore } from '../feature/desk/zone/zone.store'
import { CAM_PAD_BOTTOM, PILL_BAND } from '../feature/desk/deskSpace'
import { fitCam } from '../feature/desk/zone/zoneCam'
import { watchDeskView } from '../feature/desk/viewReport'
import { flingIntoZone } from '../feature/desk/zone/flingZone'
import { flingIntoSpot, spotAreas } from '../feature/desk/spotSnap'
import { SpotAreas } from '../feature/desk/component/SpotAreas'
import { flingHit, isFling, type FlingArea } from '../feature/desk/fling'
import { SHARE_AT, shareIn, type Rect } from '../feature/desk/zone/snap'
import { openZoneSettings, setZoneDrawing } from '../feature/desk/zone/zoneUi.store'
import { MdiIcon } from '../components/MdiIcon'
import { CardOverlaps, type OverlapCard } from '../feature/desk/component/CardOverlaps'
import { authStore, isGuest } from '../feature/user/store/auth.store'

// 탁자 화면(F2(탁자·카드 틀)): 서버 카드 -> 보드 항목. 끌면 카메라, 머리 띠를 끌면 카드 이동, 꼭짓점·변 바깥을 끌면 크기(16px 단위).
// 주소 = /b/:hash(없으면 기본 탁자) + ?cam=. 카드 내용은 F3·F4에서 붙음
const canOperate = (c: Card) => c.level >= LEVEL.operate
// 새 단축키는 이 검사를 맨 앞에(MEMORY "앱 단축키"). 단축키-1(카드별 단축키 끄기) = 입력 중인 터미널이 껐으면 탁자가 안 가져감
// TODO(F7(관리·업데이트·계정 화면)): 설정 '앱 단축키 끄기'(appShortcutsOff)도 여기에 연결
// 주인 자리 표시: 내가 치웠는데 다른 사람이 아직 보는 터미널 카드(탁자에 옅은 테두리로 남김)
const isSeat = (c: Card) => !!c.hidden && (c.watchers ?? 0) > 0
// 머리 띠에 닫기 단추가 있는 카드(renderItem과 같은 규칙, 터미널 카드는 늘 있음·자리 카드는 머리 띠가 다름) = 이름표 닫기(NL3)
const tagClose = (c: Card) => (c.kind === 'terminal' ? !isSeat(c) : KINDS[c.kind].closable && (canOperate(c) || KINDS[c.kind].holdsProc))
const noClose = () => false // 이동·선택 모드: 보드가 카드 안 누름만 가로채 이름표 X(카드 밖)는 눌리므로 숨김(T-NL3a) · 손님도 X 없음(GT1)
const listTitle = (c: Card) => (c.kind === 'terminal' ? <TermListTitle card={c} /> : undefined)
const listTail = (c: Card) => (c.kind === 'terminal' ? <TermListPill card={c} /> : undefined)
// 종류 카드(스스로 CardFrame을 그림). 새 종류 = 한 줄 — F4(폴더·장비·이미지·영상 카드)
const BODY: Partial<Record<CardKind, ComponentType<CardBodyProps>>> = { folder: FolderCard, device: DeviceCard, image: ImageCard, video: VideoCard, devinfo: DeskMemberCard, devnew: DeskMemberCard }
// 고른 카드가 없을 때 화살표의 출발점 = 화면 가운데(크기 0)
const viewCenter = (h: BoardHandle | null) => {
  const v = h?.view()
  return v ? { x: v.x + v.w / 2, y: v.y + v.h / 2, w: 0, h: 0 } : undefined
}
const inHead = (t: Element | null) => !!t?.closest(`[${HEAD_ATTR}]`) && !t.closest('[data-board-ui]')

export function Table() {
  const { hash: param } = useParams()
  const navigate = useNavigate()
  const desk = useStore(deskStore)
  const { mine, loaded } = useStore(boardsStore)
  const hash = param ?? mine.find((b) => b.isDefault)?.hash ?? null
  const guest = !!useStore(authStore).auth?.guest

  useEffect(() => void loadBoards(), [])
  useEffect(watchKb, [])
  // 터미널에 입력 중(키보드 열림)이면 아래 알약 띠를 숨김 — 키보드 위로 따라 올라와 키 줄 자리를 덮는다(F6-2)
  const termKb = useStoreSel(kbStore, (k) => k.open && !!k.termUid)
  const phone = useMediaQuery((t: Theme) => t.breakpoints.down('sm'), { noSsr: true })
  // TP2: 이동·선택 모드는 가운데 알약이 넓어지고 위치 판이 떠 좁은 화면에서 전송 칸과 겹침 -> 그동안 숨김(전송은 계속됨)
  const narrow = useMediaQuery((t: Theme) => t.breakpoints.down('md'), { noSsr: true })
  const inMode = [useStoreSel(camModeStore, (m) => m.on), useStoreSel(selModeStore, (m) => m.on)].some(Boolean)
  const pill = !(narrow && inMode)
  useEffect(() => view(hash), [hash])
  useEffect(() => () => view(null), [])

  const ready = desk.status === 'ready' && desk.hash === hash
  return (
    <Box sx={(t) => ({ position: 'fixed', inset: 0, bgcolor: t.color.ground, [`& [data-board-picked] [${HEAD_ATTR}]`]: { backgroundImage: `linear-gradient(${alpha(t.color.select, 0.1)}, ${alpha(t.color.select, 0.1)})` } })}>
      {/* 위 규칙 = 선택 모드에서 고른 카드의 머리 띠를 옅은 초록으로(고리는 보드 look.select) */}
      {ready && <Desk key={hash} />}
      {(desk.status === 'loading' || (!loaded && !param)) && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <CircularProgress size={28} />
        </Box>
      )}
      {desk.status === 'missing' && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          <Box>
            <Typography sx={{ mb: 1.5 }}>탁자를 찾을 수 없습니다. 지워졌거나 더 이상 볼 수 없습니다.</Typography>
            {/* 손님은 내 탁자가 없음: 목록을 다시 읽고 `/`로 가면 든 탁자로 보내거나 안내(GuestBoardPill) */}
            <Button variant="contained" onClick={() => void (guest ? loadBoards() : Promise.resolve()).then(() => navigate('/'))}>
              {guest ? '볼 수 있는 탁자로' : '내 기본 탁자로'}
            </Button>
          </Box>
        </Box>
      )}
      <Box data-desk-foot="" sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, display: termKb ? 'none' : 'flex', justifyContent: 'space-between', alignItems: 'flex-end', pointerEvents: 'none', '& > *': { pointerEvents: 'auto' } }}>
        <BoardPill />
        <Box style={{ pointerEvents: 'none' }} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', '& > *': { pointerEvents: 'auto' } }}>
          {pill && phone && <TransferPill float />}
          <AccountPill lead={pill && !phone && <TransferPill />} />
        </Box>
      </Box>
      <TermKeyBar />
      <InstancePick />
      <PresetPick />
      <ZoneSettings />
      <DragChip />
      <Snackbar open={!!desk.notice} message={desk.notice} autoHideDuration={4000} onClose={() => notify(null)} anchorOrigin={{ vertical: 'top', horizontal: 'center' }} />
    </Box>
  )
}

// 탁자 하나(탁자를 바꾸면 새로 마운트 -> 처음 카메라를 다시 맞춤: 주소 cam > 카드 전체)
function Desk() {
  const desk = useStore(deskStore)
  const theme = useTheme()
  const look = boardLooks[theme.palette.mode]
  const url = useBoardUrl()
  const board = useRef<BoardHandle>(null)
  useEffect(() => (desk.hash ? watchDeskView(desk.hash, () => board.current) : undefined), [desk.hash])
  const baseZoom = useBaseZoom() // BZ: 기기 종류별 기준 배율(설정)
  // 칸 끌기가 빈 곳 좌표·가장자리 카메라에 씀(F4-5a(끌기 바탕))
  useEffect(() => {
    setDeskBoard(() => board.current)
    return () => setDeskBoard(() => null)
  }, [])
  const [sel, setSel] = useState<string>()
  const cardsRef = useRef(desk.cards)
  cardsRef.current = desk.cards
  // KL(포커스 기록 · 카드별 카메라, vault REF-card-nav.md): 고른 카드는 여기로만 바꿈. 떠나는 카드의 카메라를 저장하고 새 카드를 기록(at = 기록의 그 자리로, null = 루트처럼 안 남김)
  // 순서 의존: 카메라를 옮기기 전에 불러야 떠나는 카드의 카메라가 남음
  const selRef = useRef<string>(undefined)
  const focusCard = useCallback((id: string | undefined, at?: number | null) => {
    const old = selRef.current, h = board.current, k = h?.cam(), v = h?.view()
    if (old === id) return
    const c = old === undefined ? undefined : cardsRef.current.get(Number(old))
    // 키보드가 열린 동안(kbCamMemo가 맡음)과 카메라가 어디로 가는 중에는 사람이 맞춘 카메라가 아니라 저장 안 함
    if (c && h && k && v && h.still() && !kbStore.get().open) cardCam.save({ id: String(c.id), x: c.x, y: c.y, w: c.w, h: c.h }, k, { w: v.w * k.s, top: 0, bottom: v.h * k.s })
    selRef.current = id
    setSel(id)
    if (id === undefined) return
    if (at === undefined) recordNav(id)
    else visitNav(id, at ?? undefined)
  }, [])
  useEffect(() => resetNav, [])
  // 카메라·선택 모드(12-05·12-06): 탁자를 떠나면 끔. Esc = 끔(들어갈 때 포커스를 풂(작업K) — 모드 안에서 다시 누른 입력칸의 Esc는 그 칸에)
  const camMode = useStore(camModeStore)
  const selMode = useStore(selModeStore)
  const quick = useStore(quickModeStore).on
  const hold = useStore(keyHoldStore)
  const camAlt = hold.key === 'move' && hold.held // Alt 누르는 동안(REF-camera-mode, G2(누르는 동안 마우스))
  useEffect(() => () => setDeskMode('normal'), [])
  // MF2(탁자 포커스 규칙, deskFocus.ts): 모드·위치 판에 들어가면 포커스·고른 카드 해제, 나올 때 안 되돌림
  useEffect(() => bindDeskFocus({ dropReveal: () => board.current?.dropFocusReveal(), kbOpen: () => kbStore.get().open, keepCam: () => board.current?.keepKeyboardCam(), dropPick: () => focusCard(undefined) }), [focusCard])
  useEffect(() => {
    if (!camMode.on && !selMode.on && !quick) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null
      if (e.key !== 'Escape' || e.defaultPrevented || t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      setDeskMode('normal')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [camMode.on, selMode.on, quick])

  // 내가 치운 터미널 카드는 탁자에서 빼고 모아 보기 카드 목록에만(흐리게). 남이 아직 보면 자리 표시로 남김
  const all = useMemo(() => [...desk.cards.values()], [desk.cards])
  const shown = useMemo(() => all.filter((c) => !c.hidden || isSeat(c)), [all])
  // 이 탁자의 터미널 카드 -> 터미널 스토어에 등록(스냅샷), 카드가 사라진 끝난 터미널은 정리
  const procUids = useMemo(() => all.map((c) => c.processUid).filter((u): u is string => !!u).sort().join(','), [all])
  useEffect(() => {
    if (!desk.hash) return
    const uids = procUids ? procUids.split(',') : []
    void ensure(desk.hash, uids)
    prune(desk.hash, new Set(uids))
  }, [desk.hash, procUids])
  // 구역을 끄는 동안(옮기기·크기·경계선)은 그 위 카드가 갈 자리를 덮어씀(zone.store draft) — 놓으면 서버 값으로
  const live = useStore(zoneLiveStore)
  const items = useMemo<BoardItem[]>(
    () =>
      shown.map((c) => {
        const to = live.draft?.cards.get(c.id) ?? live.spotDraft?.cards.get(c.id)
        // 맞춤(구역·위치 영역의 칸)에서 끌어낸 카드는 끄는 동안 맞추기 전 크기(분할-2(빼면 원래 크기))
        const held = live.lifted === c.id ? heldSize(c) : undefined
        const pre = held ? { w: held.preW, h: held.preH } : undefined
        return { id: String(c.id), x: c.x, y: c.y, w: c.w, h: c.h, z: c.z, limit: sizeLimit(c.kind), ...(to && { ...to, instant: true }), ...pre }
      }),
    [shown, live.draft, live.spotDraft, live.lifted],
  )
  // 작업M: 구역 손잡이를 끄는 동안 크기 라벨(카드 크기 조절과 같은 보드 라벨, 구역 색)
  const zr = live.resizing && live.draft?.id === live.resizing.id ? live.draft.rect : undefined
  const zoneTag: SizeTagSpec | undefined = zr && live.resizing ? { rect: zr, at: live.resizing.at, text: `${zr.w} × ${zr.h}`, color: theme.color.share, ink: theme.palette.getContrastText(theme.color.share) } : undefined
  // 가려진 부분 표시(겹침-1): 끄는 카드는 자리가 보드 안에만 있어 빼고, 놓으면 다시
  const [dragging, setDragging] = useState<string | null>(null)
  const overlaps = useMemo<OverlapCard[]>(
    () => items.flatMap((it) => { const c = desk.cards.get(Number(it.id)); return c && it.id !== dragging && !isSeat(c) ? [{ id: c.id, kind: c.kind, x: it.x, y: it.y, w: it.w, h: it.h, z: it.z ?? 0 }] : [] }),
    [items, desk.cards, dragging],
  )
  const edges = useMemo<BoardEdge[]>(() => {
    const ids = new Set(shown.map((c) => c.id))
    return shown.filter((c) => c.parentId !== null && ids.has(c.parentId)).map((c) => ({ id: `${c.parentId}-${c.id}`, from: String(c.parentId), to: String(c.id) }))
  }, [shown])
  const topZ = useMemo(() => Math.max(0, ...shown.map((c) => c.z)), [shown])

  // NJ(알림 눌러 카드로, vault REF-push-jump.md): ?proc=<uid> = 그 터미널 카드로 카메라만(NJ-3, HD1 맞춤).
  // 재발 방지(사용자 주의): proc는 읽자마자 주소에서 지움(replace) — 남기면 새로고침·뒤로 가기마다 그 카드로 다시 튐
  const [params, setParams] = useSearchParams()
  const proc = params.get('proc')
  const [jump, setJump] = useState<{ uid: string } | null>(null)
  useEffect(() => {
    if (!proc) return
    setJump({ uid: proc }) // 새 객체 = 같은 알림을 다시 눌러도 다시 감
    const p = new URLSearchParams(window.location.search)
    p.delete('proc')
    setParams(p, { replace: true, preventScrollReset: true, state: window.history.state?.usr })
  }, [proc, setParams])
  useEffect(() => {
    if (!jump) return
    const c = shown.find((x) => x.processUid === jump.uid)
    if (!c) return void setJump(null) // 닫힌 카드 = 탁자만(조용히)
    let raf = 0, n = 0
    const go = () => { // 보드가 화면 크기를 재고 처음 카메라를 맞춘 뒤에
      if (board.current?.cam()) {
        // 재발 방지(NJ-B1): 알림 누름은 창 포커스가 먼저 와 입력 중이던 다른 터미널이 250ms 뒤 카메라를 도로 당김 -> 그 포커스를 풀고 당기기 취소
        const a = document.activeElement
        if (a instanceof HTMLElement && a.closest('[data-board-item]')?.getAttribute('data-board-item') !== String(c.id) && a.closest('[data-board-item]')) a.blur()
        board.current.dropFocusReveal()
        fitCardOn(board.current, items.find((x) => x.id === String(c.id)) ?? c)
        setJump(null)
      } else if (n++ < 60) raf = requestAnimationFrame(go)
    }
    raf = requestAnimationFrame(go)
    return () => cancelAnimationFrame(raf)
  }, [jump]) // eslint-disable-line react-hooks/exhaustive-deps -- 요청마다 한 번(그때의 카드 자리)

  useEffect(() => {
    if (sel && !desk.cards.has(Number(sel))) focusCard(undefined)
    // 닫히거나 치웠거나 옮길 권한이 없어진 카드는 고름에서 뺌(Q4(고를 수 있는 카드))
    keepPicks((id) => { const c = desk.cards.get(Number(id)); return !!c && canOperate(c) && (!c.hidden || isSeat(c)) })
  }, [desk.cards, sel, focusCard])
  // 처음 맞춘 카메라는 onCamChange로 오지 않음 -> 보드가 화면 크기를 잴 때까지 프레임마다 읽어 도구에 알림(최대 1초)
  useEffect(() => {
    let raf = 0, n = 0
    const seed = () => {
      const k = board.current?.cam()
      if (k) camStore.set(k)
      else if (n++ < 60) raf = requestAnimationFrame(seed)
    }
    raf = requestAnimationFrame(seed)
    return () => cancelAnimationFrame(raf)
  }, [])

  // 그 카드를 고르고, 잘려 있으면 다 보일 만큼만 카메라를 옮김(배율 유지, 결정-E · 화면보다 긴 카드 = tapFocus.ts)
  const [tapRev] = useState(tapReveal) // TF: 탭으로 고른 뒤의 카메라 옮기기 예약
  useEffect(() => tapRev.watch(), [tapRev])
  const pick = useCallback((id: number) => {
    const c = cardsRef.current.get(id)
    if (!c) return
    if (c.hidden) return void showCard(id) // 내가 치운 터미널 카드 = 다시 보기(모음-5)
    focusCard(String(id))
    tapRev.drop()
    revealCardCam(board.current, String(id), c)
  }, [tapRev, focusCard])

  // 카드 몸통이 연 카드·이미 있던 카드로 가기(cardActs.revealCard). 카드가 아직 안 왔으면 올 때까지 기다림
  const reveal = useStore(revealStore)
  const revealed = useRef(0) // 처리한 요청 번호(카드 목록이 바뀔 때마다 다시 고르지 않게)
  useEffect(() => {
    if (!reveal || reveal.seq === revealed.current || !desk.cards.has(reveal.id)) return
    revealed.current = reveal.seq
    pick(reveal.id)
  }, [reveal, desk.cards, pick])

  // Alt+화살표로 고른 카드로 키보드 입력도 옮김(PC만, 터치 기기는 가상 키보드와 엮여 그대로): 터미널이면 그 터미널, 아니면 카드 안 입력을 풂.
  // 안 옮기면 글자는 옛 터미널로 가고, 다른 탭에서 돌아올 때 브라우저가 옛 터미널에 포커스를 되돌려 보드 focusin이 카메라를 그리로 옮김(12-09 신고)
  const moveInput = useCallback((id: number) => {
    if (window.matchMedia('(pointer: coarse)').matches) return
    const uid = cardsRef.current.get(id)?.processUid
    if (uid && focusTerm(uid)) return
    blurOtherCard(String(id))
  }, [])

  const navRef = useRef({ sel, shown, all })
  navRef.current = { sel, shown, all }
  // KL5: 화살표·라벨·이전/앞으로·루트·최근으로 그 카드에 감 = 그 카드의 카메라 복원(없으면 기준 배율 + 최소 이동). at = focusCard와 같음. 이동 모드 안에서는 안 고르고 카메라만(KL4)
  const go = useCallback((id: number, at?: number | null) => {
    const c = cardsRef.current.get(id), h = board.current, key = String(id)
    if (!c) return
    if (c.hidden) return void showCard(id)
    // KLF2: 고른 채 보고 있는 카드로 Home·End = 옮겨 가는 것이 아니라 손으로 맞춘 화면 그대로(화면 밖으로 밀어 뒀으면 돌아옴)
    if (at !== undefined && selRef.current === key && deskMode() !== 'cam') {
      const m = h?.cam(), w = h?.view()
      if (m && w && !offScreen({ x: c.x * m.s + m.tx, y: c.y * m.s + m.ty, w: c.w * m.s, h: c.h * m.s }, w.w * m.s, w.h * m.s)) return
    }
    tapRev.drop()
    if (deskMode() === 'cam') at === undefined ? recordNav(key) : visitNav(key, at ?? undefined)
    else {
      focusCard(key, at)
      moveInput(id) // 순서 의존: 포커스 먼저 -> 긴 터미널은 커서 쪽으로 한 번만 옮김(tapFocus.ts)
    }
    const k = h?.cam(), v = h?.view()
    arriveCardCam(h, key, c, k && v && cardCam.of({ id: key, x: c.x, y: c.y, w: c.w, h: c.h }, { w: v.w * k.s, top: 0, bottom: v.h * k.s }))
  }, [tapRev, focusCard, moveInput])
  const navIndex = useCallback((k: 'back' | 'fwd' | 'last') => {
    const n = navStore.get()
    return navAt(n, k, deskMode() === 'cam' ? n.last : selRef.current, (id) => { const c = cardsRef.current.get(Number(id)); return !!c && !c.hidden })
  }, [])
  // KL4: PgUp·PgDn·Home·End. 의존이 안 바뀌게(아래 두 effect가 키 감시를 다시 등록하면 순서가 뒤바뀜)
  const navTo = useCallback((k: NavKey) => {
    if (k === 'root') {
      const root = navRef.current.shown.find((c) => c.kind === 'root')
      return root && go(root.id, null)
    }
    const i = navIndex(k)
    if (i >= 0) go(Number(navStore.get().hist[i]), i)
    else notify(k === 'fwd' ? '앞으로 갈 카드가 없습니다' : '이전 카드가 없습니다')
  }, [go, navIndex])
  // 작업O·작업Q(화면 위치 등록): 이 탁자의 등록 글자·위치 판. card = 이동 모드의 숫자(CM5): 모아 보기 목록 n번째 카드로 카메라만(안 고름, 배율 그대로)
  useEffect(() => {
    const card = (n: number) => {
      const c = listNumbers(navRef.current.all.filter((x) => x.kind !== 'root'))[n - 1]
      if (c) centerOn(board.current, c.x + c.w / 2, c.y + c.h / 2)
    }
    return bindSpotDesk(desk.hash, { board: () => board.current, notify, card, nav: navTo })
  }, [desk.hash, navTo])

  // 그 방향 가장 가까운 카드를 고름(없으면 화면 가운데에서): Alt+화살표(CM4)와 십자키 화살표(QM3)가 같이 씀
  const stepDir = useCallback(
    (dir: Dir) => {
      const { sel: s, shown: list } = navRef.current
      const from = (s ? list.find((c) => c.id === Number(s)) : undefined) ?? viewCenter(board.current)
      const to = from && nearestInDir(from, list.filter((c) => String(c.id) !== s), dir)?.id
      if (to !== undefined) go(to)
    },
    [go],
  )
  // 간이 이동 모드(CM4, vault REF-move-mode.md): Alt를 누른 채(0.2초 뒤 또는 마우스를 쓴 뒤) 화살표 = stepDir. 받는 조건·순서는 keyHold.ts — 의존(stepDir)은 안 바뀜(바뀌면 위치 판보다 뒤에 등록됨)
  useEffect(
    () =>
      watchModeKeys((e) => {
        const dir = isMoveChord(e) ? ARROW[e.code] : undefined, nav = navChord(e)
        if (!dir && !nav) return false
        // 이동 모드 키가 Ctrl일 때: 고른 디렉토리 카드의 Ctrl+화살표(뒤로·상위 등)가 먼저
        if (e.ctrlKey && deskMode() === 'normal') {
          const c = cardsRef.current.get(Number(navRef.current.sel))
          if (c?.kind === 'folder' || c?.kind === 'device') return false
        }
        if (e.repeat) return true // 누르고 있는 동안의 자동 반복은 가져가기만(터미널로 안 샘)
        if (dir) stepDir(dir)
        else if (nav) navTo(nav)
        return true
      }),
    [stepDir, navTo],
  )

  // ---- 모바일 키보드(F6, vault REF-react-rework-f6.md): 포커스 터미널을 카메라 맞춤 또는 띄우기 ----
  const kb = useStore(kbStore)
  const kbMode = useStore(kbModeStore)
  // 열림 판정은 보드(터치 기기에서 높이가 120 넘게 줄어듦). 여기서도 터치 기기일 때만 받는다
  const onKeyboard = useCallback((open: boolean) => setKbOpen(open && window.matchMedia('(pointer: coarse)').matches), [])
  useEffect(() => () => setKbOpen(false), [])
  const kbCard = kb.open && kb.termUid ? shown.find((c) => c.processUid === kb.termUid && !isSeat(c)) : undefined
  // 띄우기 = 보드의 제자리 펼침: 그 카드만 화면 가로 x (보이는 높이 - 키 줄)로 맨 위에, 배율 1. 서버 크기는 그대로(이 탭이 크기 주인이면 PTY 크기는 따라감)
  const barOn = useStoreSel(termStore, () => keyBarOn(kb.termUid)) // 실행이 끝나 키 줄이 사라지면 상자를 다시 잡음
  const floatH = kb.bottom - kb.top - (barOn ? KEY_BAR_H : 0)
  const floatBox: BoardExpand | undefined = kbCard && kbMode === 'float' && kb.w > 0 && floatH > 80 ? { id: String(kbCard.id), w: kb.w, h: floatH, top: kb.top } : undefined
  // 카메라 방식(기억 없을 때): 작은 화면 터미널만 카드 전체가 키보드 위에 보이게. 큰 화면·띄우기 = 카메라 그대로(null). 터미널이 아닌 입력칸 = 보드 기본(undefined)
  const itemsRef = useRef(items)
  itemsRef.current = items
  // 작업J(키보드 카메라 카드별 기억): 키보드가 뜬 기기면 화면 크기와 상관없이 손으로 맞춘 카메라가 먼저(KQ0, 카드 x 화면 폭마다 따로 KQ2). 띄우기 터미널은 기억 없음
  const kbArea = (v: KeyboardView, uid?: string | null) => ({ w: v.w, top: v.top, bottom: v.h - (uid && keyBarOn(uid) ? KEY_BAR_H : 0) }) // 키보드와 키 줄 위의 보이는 칸. 맞춤·걸림·기억이 같이 씀
  const kbTarget = (el: Element, v: KeyboardView) => {
    const uid = el.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? undefined
    const id = el.closest('[data-board-item]')?.getAttribute('data-board-item')
    const it = itemsRef.current.find((x) => x.id === id)
    const memo = !!it && !(uid && kbModeStore.get() === 'float')
    return { uid, it, memo, area: kbArea(v, uid) }
  }
  const keyboardFit = useCallback((el: Element, v: KeyboardView) => {
    const t = kbTarget(el, v)
    const memo = t.it && t.memo ? kbCamOf(t.it, t.area) : undefined
    if (memo) return memo
    if (!t.uid) return undefined
    return t.it && t.memo && v.w < SMALL_W ? containCam(t.it, t.area, DESK_ZOOM.min, DESK_ZOOM.max) : null // KQ1(기억 없는 큰 화면) = 카메라 그대로
  }, [])
  const onKeyboardCam = useCallback((el: Element, k: Cam, v: KeyboardView) => {
    const t = kbTarget(el, v)
    if (t.it && t.memo) saveKbCam(t.it, k, t.area)
  }, [])

  const renderItem = useCallback(
    (it: BoardItem, ctx: { selected: boolean; copy: boolean }) => {
      const c = desk.cards.get(Number(it.id))
      if (!c) return null
      if (c.kind === 'terminal') return isSeat(c) ? <TermSeat card={c} onShow={() => void showCard(c.id)} /> : <TermCard card={c} selected={ctx.selected} />
      const closable = KINDS[c.kind].closable && (canOperate(c) || KINDS[c.kind].holdsProc)
      const Body = BODY[c.kind]
      if (Body) return <Body card={c} selected={ctx.selected} copy={ctx.copy} onClose={closable ? () => void closeCard(c.id) : undefined} />
      return (
        <CardFrame card={c} onClose={closable ? () => void closeCard(c.id) : undefined}>
          {c.kind === 'root' ? <RootCardBody card={c} cards={all.filter((x) => x.id !== c.id)} onPick={pick} titleFor={listTitle} tailFor={listTail} copy={ctx.copy} /> : <CardPlaceholder card={c} />}
        </CardFrame>
      )
    },
    [desk.cards, all, pick],
  )

  const card = (id: string) => desk.cards.get(Number(id))
  const held = (id: string) => { const c = card(id); return c && heldSize(c) } // 구역·위치 영역의 칸에 놓인 카드
  const onItemsChange = (ps: ItemPatch[]) => {
    // 고른 카드 여러 장을 같이 옮김 = 한 요청(맞춤 없음 S3(같이 옮길 때 맞춤), 전부 되거나 전부 안 됨 Q5(같이 옮기기 실패))
    const moves = ps.flatMap((p) => (p.x !== undefined && p.y !== undefined && p.w === undefined && p.h === undefined ? [{ id: Number(p.id), x: p.x, y: p.y }] : []))
    if (moves.length > 1) {
      void moveCards(moves)
      return setLifted(null)
    }
    for (const p of ps) {
      const { id, z, ...rect } = p
      const c = card(id)
      // 맞춘 카드를 끌어내 놓음 = 맞춤이 풀리고 맞추기 전 크기로. 변을 끌어 크기를 바꾼 것(w·h 있음)은 준 크기 그대로(FL-C3)
      if (c && heldSize(c) && rect.x !== undefined && rect.y !== undefined && rect.w === undefined && rect.h === undefined) void unsnapCard(c.id, rect.x, rect.y)
      else if (Object.keys(rect).length) void moveCard(Number(id), rect)
      else if (z !== undefined) void frontCard(Number(id)) // z는 서버가 매김(맨 앞으로)
    }
  }
  const onSelect = (id?: string) => {
    focusCard(id)
    const c = id ? card(id) : undefined
    if (c && c.z < topZ && canOperate(c)) void frontCard(c.id)
  }
  // TF(탭 포커스, vault REF-tap-focus.md): 탭으로 새로 고른 카드. 몸통 탭이면 PC는 키보드 입력도 그 카드로(보드가 pointerdown을 막아 브라우저가 포커스를 안 옮김),
  // 잘려 있으면 잠시 뒤 다 보이게(긴 축은 그대로). 폰 키보드가 열려 있거나 입력칸에 포커스가 가면 키보드 맞춤(N7)에 맡김
  const onTap = (t: TapInfo) => {
    const id = t.id
    if (id && id === sel && inHead(t.target)) peekLabels() // KL12: 포커스 카드 머리 띠 누름 = 라벨을 잠깐
    if (id && inHead(t.target)) dropInputOnHead(id, kbStore.get().open)
    if (!id || id === sel) return
    if (!inHead(t.target)) moveInput(Number(id))
    board.current?.dropFocusReveal()
    if (kbStore.get().open) return
    tapRev.arm(() => {
      const c = cardsRef.current.get(Number(id))
      if (c && navRef.current.sel === id && !keyboardOwnsCam() && !listOpen()) revealCardCam(board.current, id, c)
    })
  }
  // 머리 띠 두 번 누르기 = 그 카드를 가로 맞춤(초점-1). 단 탁자 주인이 제목 글자를 두 번 누르면 이름 고치기(이름-Q5(어떻게))
  const onDoubleTap = (t: TapInfo) => {
    const c = t.id ? card(t.id) : undefined
    if (!c || !inHead(t.target)) return
    if (c.level >= LEVEL.owner && t.target?.closest(`[${TITLE_ATTR}]`)) return startNaming(c.id)
    const it = items.find((x) => x.id === t.id) // 끄는 중·맞춤에서 뺀 크기 반영
    // 작업J: 키보드가 열린 채 포커스 카드의 머리 띠 = 기억을 지우고 키보드 자동 맞춤으로(닫히면 열기 전 카메라로 돌아가는 것은 그대로)
    if (kbStore.get().open && document.activeElement?.closest('[data-board-item]')?.getAttribute('data-board-item') === t.id) {
      dropKbCam(String(c.id), kbStore.get().w)
      if (board.current?.refitKeyboard() || floatBox?.id === t.id) return // 띄운 카드는 이미 화면을 채움(가로 맞춤 카메라로 옮기면 띄운 자리가 어긋남)
    }
    fitCardOn(board.current, it ?? c)
  }

  // 맞춤(F5-3): 카드를 끌어 구역 가장자리에 머물면 미리보기, 놓으면 그 칸에 맞춤. 맞춘 카드는 SNAP_KEEP 넘게 끌어야 풀림
  const onDragOver = (d: DragInfo) => {
    const h = board.current, k = h?.cam(), c = card(d.id)
    if (c && k && canOperate(c) && !d.group.length) hoverSnap(c.id, h?.clientToWorld(d.client), k.s) // 같이 옮길 때는 구역 맞춤 없음(S3)
    setOut(zoneLiveStore.get().snap ? null : outOfZone(d))
    const e = edgeView(), w = h?.clientToWorld(d.client)
    if (e && w && k) moveEdge(Number(d.id), { x: w.x * k.s + k.tx, y: w.y * k.s + k.ty }, e) // 순서 의존: hoverSnap 뒤(구역·위치 영역이 먼저)
  }
  // ES(화면 가장자리 맞춤, vault REF-edge-snap.md): 머리 띠를 누른 채 0.6초 가만히 = 가장자리 칸이 켜짐
  const edgeView = () => {
    const h = board.current, k = h?.cam(), v = h?.view()
    return k && v && { w: v.w * k.s, h: v.h * k.s, k }
  }
  const edgeStill = {
    ms: EDGE_STILL_MS,
    can: (id: string) => desk.owner && !!card(id) && canOperate(card(id)!) && !selMode.on && !camMode.on && !quick, // 서버가 탁자 주인만 허용(cards/area)
    ready: (id: string, at: Pt, dragging: boolean) => {
      const v = edgeView()
      if (!v) return
      openEdge(Number(id), at, v, dragging)
      if (window.matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(15)
    },
    end: closeEdge,
  }
  const onDrop = (d: DragInfo) => {
    setDragging(null)
    if (d.sizing) {
      // TR1(끌기 중 둘째 손가락 크기 조절): 그 자리에 그냥 놓음 = 맞춤 미리보기·던지기 없음. 방문자의 구역 밖 규칙만 그대로
      const out = !!zoneLiveStore.get().out, wasHeld = !!held(d.id)
      clearSnap() // 맞춤 미리보기·머묾 시계·끌어낸 표시를 지움
      setOut(null)
      if (out) notify('구역 밖으로는 주인만 꺼낼 수 있습니다')
      else if (wasHeld) setLifted(Number(d.id)) // 풀린 카드는 unsnapCard가 지움(그 전에 지우면 한 프레임 칸 크기로 튐)
      return out // true = 자리 저장 안 함(제자리로) -> 크기 조절도 없음
    }
    const k = board.current?.cam()
    const edged = !dropSnap(Number(d.id)) ? !!k && !d.group.length && dropEdge(Number(d.id), k) : undefined // undefined = 구역·위치 영역의 칸에 맞춤
    if (edged && d.id !== sel) focusCard(d.id) // 맨 앞으로는 저장 요청이 같이 함
    const done = edged !== false
    if (!done && flingDrop(d)) return setOut(null), true
    if (!done && zoneLiveStore.get().out) {
      setOut(null)
      setLifted(null)
      notify('구역 밖으로는 주인만 꺼낼 수 있습니다')
      return true // 자리 저장 안 함 = 제자리로
    }
    if (!done && !held(d.id)) setLifted(null) // 풀린 카드는 unsnapCard가 지움(그 전에 지우면 한 프레임 칸 크기로 튐)
    return done
  }
  // FL-3(던지기, vault REF-fling.md): 빠르게 놓으면 길에 먼저 닿는 구역·위치 영역 칸, 없으면 카메라 끝. 처리했으면 true(못 하면 그냥 놓기로)
  const flingDrop = (d: DragInfo): boolean => {
    const h = board.current, k = h?.cam(), view = h?.view(), c = card(d.id)
    if (!isFling(d.motion) || d.group.length || !c || !canOperate(c) || !h || !k || !view) return false
    const p = h.clientToWorld({ x: d.rect.x, y: d.rect.y }), q = h.clientToWorld({ x: d.rect.x + d.rect.w, y: d.rect.y + d.rect.h })
    if (!p || !q) return false
    const at = { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y }
    const zones = desk.zones.filter((z) => z.level >= 20 && (desk.owner || z.id === c.zoneId)) // hoverSnap과 같은 조건
    const spots = desk.owner ? spotAreas() : []
    const areas: FlingArea[] = [...zones.map((z) => ({ id: String(z.id), kind: 'zone' as const, rect: z })), ...spots.map((x) => ({ id: x.id, kind: 'spot' as const, rect: x.rect }))]
    // 아래 끝 = 카드 맞춤과 같은 여백
    const hit = flingHit({ card: at, dir: d.motion.dir, view: { ...view, h: view.h - CAM_PAD_BOTTOM / k.s }, s: k.s, areas, grid: GRID })
    if (hit.kind === 'area') {
      const spot = spots.find((x) => x.id === hit.id)
      const ok = hit.areaKind === 'zone' ? flingIntoZone(c.id, Number(hit.id), hit.side, hit.tilt) : !!spot && flingIntoSpot(c.id, spot, hit.side, hit.tilt)
      if (ok) h.fly(d.id)
      return ok
    }
    if (!desk.owner) {
      const z = desk.zones.find((z) => z.id === c.zoneId) // 구역-10: 도착 자리도 제 구역에 절반 남아야
      if (!z || shareIn({ ...at, x: hit.x, y: hit.y }, z) < SHARE_AT) return false
    }
    h.fly(d.id) // 놓은 자리 -> 끝까지 날아가 보이게(보드 move.ms 미끄러짐)
    onItemsChange([{ id: d.id, x: hit.x, y: hit.y }]) // 맞춘 카드 = unsnapCard, 아니면 moveCard(그냥 놓기와 같은 길)
    if (!heldSize(c)) setLifted(null)
    if (!selMode.on && d.id !== sel) onSelect(d.id)
    return true
  }
  // 방문자는 카드를 구역 밖으로 못 꺼냄(구역-10(방문자는 구역 안에서만)): 끄는 카드(같이 끌리는 카드 포함)가 제 구역에 절반 못 남으면 그 자리(보드 좌표)
  const outOfZone = (d: DragInfo): Rect | null => {
    const h = board.current, k = h?.cam(), c = card(d.id), p = h?.clientToWorld({ x: d.rect.x, y: d.rect.y })
    if (desk.owner || !c || !k || !p) return null
    const at = { x: p.x, y: p.y, w: d.rect.w / k.s, h: d.rect.h / k.s } // 그리는 자리 = 끄는 자리 그대로
    const r = { ...at, x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID } // 판정 = 놓으면 저장될 자리(격자)
    const out = (x: Card, rect: Rect) => {
      const z = desk.zones.find((z) => z.id === x.zoneId)
      return !z || shareIn(rect, z) < SHARE_AT
    }
    const dx = r.x - c.x, dy = r.y - c.y
    return out(c, r) || d.group.some((id) => { const g = card(id); return g && out(g, { x: g.x + dx, y: g.y + dy, w: g.w, h: g.h }) }) ? at : null
  }
  const onLift = (id: string) => {
    setOut(null)
    setDragging(id)
    const c = card(id)
    const pre = c && heldSize(c)
    if (!c || !pre) return
    setLifted(c.id)
    return { w: pre.preW, h: pre.preH }
  }

  // 탁자 바탕을 길게 누르면(마우스는 오른쪽 클릭도) 메뉴: 누른 채 밀어서 고름(그리기-1(바탕 길게 누름 메뉴))
  const zoneAt = (at: Pt) => desk.zones.find((z) => at.x >= z.x && at.x <= z.x + z.w && at.y >= z.y && at.y <= z.y + z.h)
  const menuFor = (id: string | undefined, at: Pt): MenuItem[] => {
    if (id) return []
    const z = desk.owner ? zoneAt(at) : undefined
    return [
      ...(desk.owner ? [{ id: 'zone-draw', label: '공유 구역 그리기', icon: <MdiIcon path={mdiShapeSquarePlus} /> }] : []),
      ...(z ? [{ id: 'zone-settings', label: `구역 설정 · ${z.name || '이름 없는 구역'}`, icon: <MdiIcon path={mdiCogOutline} /> }] : []),
      { id: 'fit', label: '전체 보기', icon: <MdiIcon path={mdiFitToScreenOutline} /> },
      { id: 'camera', label: camModeStore.get().on ? '이동 모드 끝내기' : '이동 모드', icon: <MdiIcon path={mdiCameraOutline} /> },
      { id: 'select', label: selModeStore.get().on ? '선택 모드 끝내기' : '선택 모드', icon: <MdiIcon path={mdiSelectionMultiple} /> },
    ]
  }
  const onPick = (_id: string | undefined, item: string, at: Pt) => {
    if (item === 'zone-draw') setZoneDrawing(true)
    else if (item === 'zone-settings') {
      const z = zoneAt(at)
      if (z) openZoneSettings(z.id)
    } else if (item === 'camera') setCamMode(!camModeStore.get().on)
    else if (item === 'select') setSelMode(!selModeStore.get().on)
    else if (item === 'fit') {
      const b = bounds([...shown, ...desk.zones])
      if (b) board.current?.show(b) // 상한 = BZ 기준 배율(Board 기본값)
    }
  }

  return (
    <>
      <Board
        ref={board}
        items={items}
        edges={edges}
        zoom={DESK_ZOOM}
        baseZoom={baseZoom}
        focusOver
        fitStop={(vp, kv) => {
          const it = sel ? items.find((x) => x.id === sel) : undefined
          return it && { rect: it, cam: kv ? containCam(it, kbArea(kv, kbStore.get().termUid), 0, Infinity) : fitCam(it, vp.w, vp.h, 0, Infinity) } // KL9: 머리 띠 두 번(키보드가 열렸으면 KE 키보드 맞춤)과 같은 칸, 상한은 보드가 봄
        }}
        edgeStop={(kv) => {
          const it = sel ? items.find((x) => x.id === sel) : undefined
          return it && { rect: it, bottom: kv ? kv.h - kbArea(kv, kbStore.get().termUid).bottom : CAM_PAD_BOTTOM } // ED: 카드 맞춤(fitCam)과 같은 여백. KE: 키보드가 열렸으면 키 줄 바로 위
        }}
        expanded={floatBox}
        onKeyboard={onKeyboard}
        keyboardFit={keyboardFit}
        onKeyboardCam={onKeyboardCam}
        renderItem={renderItem}
        mode="edit"
        bounded={false}
        cam={url.cam}
        onCamChange={(k) => {
          url.setCam(k)
          camStore.set(k)
        }}
        selected={sel}
        onSelect={onSelect}
        tapFocus
        onTap={onTap}
        onItemsChange={onItemsChange}
        onDoubleTap={onDoubleTap}
        canDrag={(id) => !!card(id) && canOperate(card(id)!)}
        canResize={(id) => !!card(id) && canOperate(card(id)!) && !card(id)!.snap} // 맞춘 카드의 크기 = 경계선 끌기(F5-Q10)
        grabSlop={(id) => (held(id) && !edgeLiveStore.get() ? SNAP_KEEP : undefined)} // ES가 켜졌으면 이미 일부러 누른 것 = 바로 끌림
        onLift={onLift}
        onDragOver={onDragOver}
        still={edgeStill}
        edgeHold={() => !!zoneLiveStore.get().snap}
        onDrop={onDrop}
        canLandAt={() => !zoneLiveStore.get().snap && !edgeLiveStore.get()?.hit && !zoneLiveStore.get().out} // 맞춤 미리보기가 그림자를 대신함 / 구역 밖이면 놓아도 제자리
        canGrab={(id, target) => inHead(target) && !!card(id) && canOperate(card(id)!)}
        edgeResize
        resizeMark
        sizeTag={zoneTag}
        tagInset={{ bottom: PILL_BAND }}
        grid={GRID}
        lineStyle="elbow"
        look={look}
        shapeOf={cardShape}
        menuFor={menuFor}
        onPick={onPick}
        camMode={camMode.on || camAlt || quick}
        panKey={panKeyHeld}
        areaArmed={camMode.arm}
        onArea={(r) => fitArea(board.current, r)}
        selecting={selMode.on ? selMode.picked : undefined}
        selectGrab
        canSelect={(id) => !!card(id) && canOperate(card(id)!)} // Q4(고를 수 있는 카드): 옮길 권한이 있는 카드만
        onToggle={togglePick}
        onSelectNone={clearPicks}
        wheelPan
        holdSelect // M1(들어가는 법, HP 12-18): 누르고 있기 뒤 메뉴 쪽이 아닌 방향으로 끌면 사각형으로 고르며 선택 모드
        onSelectRect={(ids) => {
          setSelMode(true)
          addPicks(ids)
        }}
        pressHint={(id) => (id ? undefined : { tap: selMode.on, dbl: false, hold: '탁자' })}
        under={() => (
          <>
            <SpotAreas />
            <ZoneUnder />
          </>
        )}
        over={(s) => floatBox ? null : ( // 띄운 터미널 위로 구역 손잡이·이름표가 올라오지 않게
          <>
            <CardOverlaps cards={overlaps} />
            <NameTags cards={shown} s={s} canClose={isGuest() || camMode.on || camAlt || quick || selMode.on ? noClose : tagClose} />
            <ZoneOver board={board} />
          </>
        )}
        style={{ width: '100%', height: '100%' }}
      />
      <ZoneDraw board={board} />
      <CamFrame />
      <EdgeMarks />
      <Box data-desk-tools="" sx={{ display: kb.open && kb.termUid ? 'none' : 'contents' }}>
        <MiniMap board={board} cards={shown} peek />
        <NavLabels board={board} cards={shown} sel={sel} onGo={go} />
        <SpotPanel board={board} cards={shown} onFitAll={() => fitAllOn(board.current, shown)} />
        <Box sx={{ position: 'absolute', left: '50%', bottom: 0, transform: 'translateX(-50%)', width: 'max-content' }}>
          <ZoomPill board={board} cards={shown} camera />
        </Box>
        <QuickPad onDir={stepDir} nav={{ can: (k) => navIndex(k) >= 0, go: navTo }} />
      </Box>
    </>
  )
}
