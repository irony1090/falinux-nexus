import { Box, Menu, MenuItem as MuiMenuItem, Typography, useTheme } from '@mui/material'
import { mdiCameraOutline, mdiChevronDown, mdiFitToScreenOutline, mdiSelectionMultiple, mdiViewDashboardOutline } from '@mdi/js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Board, bounds, useBoardUrl, type BoardEdge, type BoardHandle, type BoardItem, type ItemPatch, type MenuItem, type TapInfo } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { useStore } from '@/common/util/useStore'
import { useBaseZoom } from '@/feature/desk/baseZoom'
import { DESK_ZOOM } from '@/feature/desk/deskZoom'
import { camActive, CamFrame, camModeStore, camStore, fitArea, fitCardOn, MiniMap, setCamMode, setSelMode, isMoveChord, panKeyHeld, watchModeKeys, ZoomPill, type MapCard } from '@/feature/desk/component/CameraTools'
import { QuickPad } from '@/feature/desk/component/QuickPad'
import { bindDeskFocus } from '@/feature/desk/deskFocus'
import { addPicks, clearPicks, keepPicks, keyHoldStore, quickModeStore, selModeStore, setDeskMode, togglePick } from '@/feature/desk/deskMode'
import { HEAD_ATTR } from '@/feature/desk/component/CardFrame'
import { useFootLayer } from '@/feature/desk/footFocus'
import { AccountPill, CornerPill, PillLogo } from '@/feature/desk/component/DeskFooter'
import { GRID } from '@/feature/desk/kinds'
import { ARROW, nearestInDir, type Dir } from '@/feature/desk/nav'
import { blurOtherCard, keyboardOwnsCam, listOpen, revealCardCam, tapReveal } from '@/feature/desk/tapFocus'
import { authStore } from '@/feature/user/store/auth.store'
import { boardLooks, cardShape } from '@/theme/boardLook'
import { AdminDeskContext, type AdminDeskApi } from './adminDesk'
import { FOLD_H, placeFree, pullBelow, pushBelow, resetLayout, sameLayout, shownOf, withLists } from './adminLayout'
import { adminLinks } from './adminLinks'
import { decodeCards, encodeCards, URL_KEY, type AdminCard } from './adminUrl'
import { LIST_KEY, type AdminSpec } from './spec'

// 관리 탁자(F7-1(관리 탁자 틀), vault REF-react-rework-f7.md): 서버 탁자와 같은 보드·카드 모양, 카드 목록·자리는 주소 ?t=, 카메라는 ?cam=.
// 목록 카드(LIST_KEY)는 늘 있고 닫을 수 없음. 새 카드 자리 = 서버 탁자와 같은 자리 규칙(연 곳 옆 + 이음선)
const URL_WARN = 2000 // 주소 길이 안내 기준(AU-2)
const inHead = (t: Element | null) => !!t?.closest(`[${HEAD_ATTR}]`) && !t.closest('[data-board-ui]')

export function AdminDesk({ spec }: { spec: AdminSpec }) {
  const [params] = useSearchParams()
  const memo = `admin.layout.${spec.page}`
  // AU-1(기억 범위): 배치(?t=)·카메라(?cam=)를 이 브라우저에 페이지마다 기억 -> 빈 주소로 들어오면 그것으로 바꿔 엶
  const saved = params.has(URL_KEY) ? null : readUserPref<string | null>(memo, null)
  useEffect(() => {
    if (!params.has(URL_KEY)) return
    const keep = new URLSearchParams([...params].filter(([k]) => k === URL_KEY || k === 'cam'))
    writeUserPref(memo, '?' + keep.toString())
  }, [params, memo])
  if (saved) return <Navigate replace to={{ search: saved }} />
  const long = window.location.href.length > URL_WARN // AU-2(길이): 안내만, 막지 않음
  return (
    <Box sx={{ position: 'fixed', inset: 0, bgcolor: (t) => t.color.ground }}>
      {long && (
        <Box data-url-warn="" role="status" sx={(t) => ({ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 2, px: 1.5, py: 0.5, borderRadius: 999, fontSize: 12, bgcolor: t.palette.warning.light, color: t.palette.warning.contrastText, pointerEvents: 'none' })}>
          열린 카드가 많습니다. 안 쓰는 카드를 닫아 주세요
        </Box>
      )}
      <DeskBody key={spec.page} spec={spec} />
      <Box data-desk-foot="" sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', pointerEvents: 'none', '& > *': { pointerEvents: 'auto' } }}>
        <PagePill spec={spec} />
        <AccountPill />
      </Box>
    </Box>
  )
}

function DeskBody({ spec }: { spec: AdminSpec }) {
  const theme = useTheme()
  const url = useBoardUrl()
  const [params, setParams] = useSearchParams()
  const board = useRef<BoardHandle>(null)
  const baseZoom = useBaseZoom() // BZ: 기기 종류별 기준 배율(설정)
  const lists = spec.lists ?? [LIST_KEY] // 늘 있고 닫을 수 없는 목록 카드들
  const isList = (k: string) => lists.includes(k)
  const ok = (k: string) => isList(k) || spec.keyOk(k)
  const [cards, setCards] = useState<AdminCard[]>(() =>
    withLists(decodeCards(params.get(URL_KEY), ok, (k) => spec.kindOf(k).min).map((c) => (c.folded && !isList(c.key) ? { ...c, folded: undefined } : c)), lists, (k) => spec.kindOf(k).def),
  )
  const [sel, setSel] = useState<string>()
  const cardsRef = useRef(cards)
  cardsRef.current = cards

  // AM(관리 탁자 모드, vault REF-global-env.md "AF·AM"): 사용자 탁자(Table.tsx)와 같은 이동·선택·간이 이동 모드, 위치 판 없음. 떠나면 끔, Esc = 끔(입력칸 밖)
  const camMode = useStore(camModeStore)
  const selMode = useStore(selModeStore)
  const quick = useStore(quickModeStore).on
  const hold = useStore(keyHoldStore)
  const camAlt = hold.key === 'move' && hold.held
  useEffect(() => () => setDeskMode('normal'), [])
  useEffect(() => bindDeskFocus({ dropReveal: () => board.current?.dropFocusReveal(), kbOpen: () => false, keepCam: () => board.current?.keepKeyboardCam(), dropPick: () => setSel(undefined) }), [])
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
  useEffect(() => keepPicks((id) => cards.some((c) => c.key === id)), [cards]) // 닫힌 카드는 고름에서 뺌

  // 배치를 주소에(기록 대상 아님 = replace). 카메라는 useBoardUrl이 따로 쓰므로 지금 주소를 읽어 t만 바꾼다
  useEffect(() => {
    const p = new URLSearchParams(window.location.search), v = encodeCards(cards)
    if (p.get(URL_KEY) === v) return
    p.set(URL_KEY, v)
    setParams(p, { replace: true, preventScrollReset: true, state: window.history.state?.usr })
  }, [cards, setParams])

  // 처음 맞춘 카메라는 onCamChange로 오지 않음 -> 보드가 화면 크기를 잴 때까지 프레임마다 읽어 도구에 알림(최대 1초, Table과 같음)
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

  // 그 카드를 고르고, 화면 밖이면 보이는 만큼만 카메라를 옮김(배율 유지). 연 직후엔 카드가 아직 안 그려져 다음 렌더에서
  const pending = useRef<string | null>(null)
  const [tapRev] = useState(tapReveal) // TF: 탭으로 고른 뒤의 카메라 옮기기 예약(사용자 탁자와 같음, tapFocus.ts)
  useEffect(() => tapRev.watch(), [tapRev])
  const pick = useCallback((key: string) => {
    const found = cardsRef.current.find((x) => x.key === key)
    if (!found) return
    setSel(key)
    tapRev.drop()
    revealCardCam(board.current, key, shownOf(found))
  }, [tapRev])
  useEffect(() => {
    const key = pending.current
    if (!key || !cards.some((c) => c.key === key)) return
    pending.current = null
    pick(key)
  }, [cards, pick])

  // show: 접기·펼치기 직후엔 새 배치가 아직 안 들어와 다음 렌더에서 맞춤(pick과 같음)
  const showing = useRef<readonly string[] | null>(null)
  useEffect(() => {
    const keys = showing.current
    if (!keys) return
    showing.current = null
    const b = bounds(cards.filter((c) => keys.includes(c.key)).map(shownOf))
    if (b) board.current?.show(b) // 상한 = BZ 기준 배율(Board 기본값)
  }, [cards])

  const api = useMemo<AdminDeskApi>(() => {
    const front = (cs: AdminCard[], key: string) => {
      const c = cs.find((x) => x.key === key)
      return !c || cs[cs.length - 1] === c ? cs : [...cs.filter((x) => x !== c), c]
    }
    return {
      spec,
      cards,
      has: (key) => cardsRef.current.some((c) => c.key === key),
      open: (key, from) => {
        if (!ok(key)) return
        setCards((cs) => {
          if (cs.some((c) => c.key === key)) return front(cs, key)
          const shown = cs.map(shownOf), size = spec.kindOf(key).def, par = shown.find((c) => c.key === (from ?? lists[0])) ?? null
          const at = placeFree(size, par, shown, board.current?.viewCenter() ?? null)
          return [...cs, { key, ...at, ...size, parent: par?.key ?? null }]
        })
        pending.current = key
      },
      close: (key) => {
        if (isList(key)) return
        setCards((cs) => {
          const gone = cs.find((c) => c.key === key)
          if (!gone) return cs
          return cs.filter((c) => c !== gone).map((c) => (c.parent === key ? { ...c, parent: gone.parent } : c)) // 자식은 연 곳의 연 곳으로(서버 탁자와 같음)
        })
        setSel((s) => (s === key ? undefined : s))
      },
      reveal: (key) => {
        setCards((cs) => front(cs, key))
        pending.current = key
      },
      folded: (key) => !!cardsRef.current.find((c) => c.key === key)?.folded,
      fold: (key, f) => {
        if (!isList(key)) return
        setCards((cs) => {
          const n = (f ? pullBelow(cs, key) : cs).map((c) => (c.key === key ? { ...c, folded: f || undefined } : c)) // 순서: 당기기는 펼친 높이로 재므로 접기 전에
          return f ? n : pushBelow(n, key)
        })
      },
      show: (keys) => {
        showing.current = keys
        setCards((cs) => [...cs]) // 바뀐 게 없어도 맞춤이 돌게
      },
      replace: (from, to) => {
        if (from === to || !ok(to)) return
        setCards((cs) => (cs.some((c) => c.key === to) ? cs.filter((c) => c.key !== from) : cs.map((c) => ({ ...c, key: c.key === from ? to : c.key, parent: c.parent === from ? to : c.parent }))))
        setSel((s) => (s === from ? to : s))
      },
    }
  }, [spec, cards])

  const items = useMemo<BoardItem[]>(
    // 재발 방지: 쌓임은 z로만. 그리는 순서까지 바꾸면 누른 카드의 DOM이 pointerdown과 click 사이에 옮겨져 마우스 첫 클릭이 사라진다(F7 칸 둘이 찾음)
    () => cards.map((c, i) => { const m = spec.kindOf(c.key).min, s = shownOf(c); return { id: c.key, x: c.x, y: c.y, w: c.w, h: s.h, z: i + 1, limit: { minW: m.w, minH: c.folded ? FOLD_H : m.h, maxW: 4000, maxH: c.folded ? FOLD_H : 4000 } } }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    [cards, spec],
  )
  const edges = useMemo<BoardEdge[]>(() => {
    const keys = new Set(cards.map((c) => c.key))
    return cards.filter((c) => c.parent && keys.has(c.parent)).map((c) => ({ id: `${c.parent}>${c.key}`, from: c.parent!, to: c.key }))
  }, [cards])
  const mapCards = useMemo<MapCard[]>(() => cards.map(shownOf).map((c) => ({ id: c.key, x: c.x, y: c.y, w: c.w, h: c.h, kind: 'admin', color: spec.kindOf(c.key).color(theme) })), [cards, spec, theme])

  const onItemsChange = (ps: ItemPatch[]) =>
    setCards((cs) => {
      let out = cs
      for (const { id, z, ...rect } of ps) {
        if (out.find((c) => c.key === id)?.folded) delete rect.h // 접힌 카드의 h = 펼칠 때 높이 — 보드가 보낸 FOLD_H로 덮지 않음
        if (Object.keys(rect).length) out = out.map((c) => (c.key === id ? { ...c, ...rect } : c))
        else if (z !== undefined) out = [...out.filter((c) => c.key !== id), ...out.filter((c) => c.key === id)]
      }
      return out
    })
  const onSelect = (id?: string) => {
    setSel(id)
    if (id) setCards((cs) => (cs[cs.length - 1]?.key === id ? cs : [...cs.filter((c) => c.key !== id), ...cs.filter((c) => c.key === id)]))
  }
  // TF(탭 포커스): 탭으로 새로 고른 카드 = 다른 카드에 남은 포커스를 풀고(PC 몸통 탭), 잘려 있으면 잠시 뒤 다 보이게(사용자 탁자 onTap과 같음)
  const onTap = (t: TapInfo) => {
    const id = t.id
    if (!id || id === sel) return
    if (!inHead(t.target) && !window.matchMedia('(pointer: coarse)').matches) blurOtherCard(id)
    board.current?.dropFocusReveal()
    tapRev.arm(() => {
      const c = cardsRef.current.find((x) => x.key === id)
      if (c && navRef.current.sel === id && !keyboardOwnsCam() && !listOpen()) revealCardCam(board.current, id, shownOf(c))
    })
  }
  // 머리 띠 두 번 누르기 = 그 카드를 가로 맞춤(서버 탁자 초점-1과 같음)
  const onDoubleTap = (t: TapInfo) => {
    const c = t.id ? cardsRef.current.find((x) => x.key === t.id) : undefined
    if (c && inHead(t.target)) fitCardOn(board.current, shownOf(c))
  }

  // Alt를 누른 채(0.2초 뒤 또는 마우스를 쓴 뒤) 화살표·간이 이동 십자키 = 그 방향 가장 가까운 카드(사용자 탁자 CM4와 같음, vault REF-move-mode.md)
  const navRef = useRef({ sel, cards })
  navRef.current = { sel, cards: cards.map(shownOf) }
  const stepDir = useCallback(
    (dir: Dir) => {
      const { sel: s, cards: list } = navRef.current
      const v = board.current?.view()
      const from = list.find((c) => c.key === s) ?? (v ? { x: v.x + v.w / 2, y: v.y + v.h / 2, w: 0, h: 0 } : undefined)
      const to = from && nearestInDir(from, list.filter((c) => c.key !== s), dir)
      if (to) pick(to.key)
    },
    [pick],
  )
  // 순서 의존: 의존(stepDir)이 바뀌면 키 감시를 다시 등록함 -> stepDir은 navRef로 읽어 안 바뀌게(REF-move-mode.md "순서 의존"). 받는 조건·순서는 keyHold.ts
  useEffect(
    () =>
      watchModeKeys((e) => {
        const dir = isMoveChord(e) ? ARROW[e.code] : undefined
        if (!dir) return false
        if (e.repeat) return true
        stepDir(dir)
        return true
      }),
    [stepDir],
  )

  const Card = spec.Card
  const renderItem = useCallback(
    (it: BoardItem, ctx: { selected: boolean; copy: boolean }) => (
      isList(it.id) ? (
        <Card cardKey={it.id} selected={ctx.selected} copy={ctx.copy} folded={!!api.cards.find((c) => c.key === it.id)?.folded} onFold={(f) => api.fold(it.id, f)} />
      ) : (
        <Card cardKey={it.id} selected={ctx.selected} copy={ctx.copy} onClose={() => api.close(it.id)} />
      )
    ),
    [Card, api],
  )
  const reset = () => resetLayout(cardsRef.current, lists, (k) => spec.kindOf(k).def)
  const menuFor = (id: string | undefined): MenuItem[] =>
    id
      ? []
      : [
          { id: 'fit', label: '전체 보기', icon: <MdiIcon path={mdiFitToScreenOutline} /> },
          { id: 'reset', label: '자리 되돌리기', icon: <MdiIcon path={mdiViewDashboardOutline} />, disabled: sameLayout(cardsRef.current, reset()) },
          { id: 'camera', label: camModeStore.get().on ? '이동 모드 끝내기' : '이동 모드', icon: <MdiIcon path={mdiCameraOutline} /> },
          { id: 'select', label: selModeStore.get().on ? '선택 모드 끝내기' : '선택 모드', icon: <MdiIcon path={mdiSelectionMultiple} /> },
        ]
  const onPick = (_id: string | undefined, item: string) => {
    if (item === 'camera') return setCamMode(!camModeStore.get().on)
    if (item === 'select') return setSelMode(!selModeStore.get().on)
    const cs = item === 'reset' ? reset() : item === 'fit' ? cardsRef.current : undefined
    if (!cs) return
    if (item === 'reset') setCards(cs) // AR(관리 탁자 자리 되돌리기)
    const b = bounds(cs.map(shownOf))
    if (b) board.current?.show(b) // 상한 = BZ 기준 배율(Board 기본값)
  }

  return (
    <AdminDeskContext.Provider value={api}>
      <Board
        ref={board}
        items={items}
        edges={edges}
        zoom={DESK_ZOOM}
        baseZoom={baseZoom}
        focusOver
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
        canGrab={(_id, target) => inHead(target)}
        canResize={() => true} // 보드는 이것이 있어야 크기 손잡이를 만든다(시험-F7-1)
        edgeResize
        resizeMark
        grid={GRID}
        lineStyle="elbow"
        look={boardLooks[theme.palette.mode]}
        shapeOf={cardShape}
        menuFor={menuFor}
        onPick={onPick}
        camMode={camMode.on || camAlt || quick}
        panKey={panKeyHeld}
        areaArmed={camMode.arm}
        onArea={(r) => fitArea(board.current, r)}
        selecting={selMode.on ? selMode.picked : undefined}
        selectGrab
        canSelect={() => true}
        onToggle={togglePick}
        onSelectNone={clearPicks}
        holdSelect
        wheelPan
        onSelectRect={(ids) => {
          setSelMode(true)
          addPicks(ids)
        }}
        pressHint={(id) => (id ? undefined : { tap: selMode.on, dbl: false, hold: '탁자' })}
        style={{ width: '100%', height: '100%' }}
      />
      <CamFrame />
      <MiniMap board={board} cards={mapCards} />
      <Box data-desk-tools="" sx={{ display: 'contents' }}>{/* 십자키가 자리 기준으로 찾는 상자(QuickPad.tsx hostOf) */}
        <Box sx={{ position: 'absolute', left: '50%', bottom: 0, transform: 'translateX(-50%)', width: 'max-content' }}>
          <ZoomPill board={board} cards={mapCards} camera />
        </Box>
        <QuickPad onDir={stepDir} />
      </Box>
    </AdminDeskContext.Provider>
  )
}

function PagePill({ spec }: { spec: AdminSpec }) {
  const navigate = useNavigate()
  const perms = useStore(authStore).auth?.perms ?? []
  const [el, setEl] = useState<HTMLElement | null>(null)
  useFootLayer(!!el, () => setEl(null))
  const go = (path: string) => {
    setEl(null)
    navigate(path)
  }
  return (
    <>
      <CornerPill side="l" label="관리 페이지 고르기" onClick={setEl}>
        <PillLogo />
        <Typography data-admin-page={spec.page} sx={{ fontSize: 12, fontWeight: 600, display: { xs: 'none', sm: 'block' } }}>{/* 좁은 폭 = 로고 + ▾만(AM-B2, 가운데 알약과 겹침) */}
          {spec.title}
        </Typography>
        <MdiIcon path={mdiChevronDown} />
      </CornerPill>
      <Menu data-foot-layer="" anchorEl={el} open={!!el} onClose={() => setEl(null)} anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <MuiMenuItem data-nav="desk" onClick={() => go('/')} sx={{ fontSize: 13 }}>
          탁자로
        </MuiMenuItem>
        {adminLinks(perms).map((l) => (
          <MuiMenuItem key={l.path} data-nav={l.page} selected={l.page === spec.page} onClick={() => go(l.path)} sx={{ fontSize: 13 }}>
            {l.label}
          </MuiMenuItem>
        ))}
      </Menu>
    </>
  )
}
