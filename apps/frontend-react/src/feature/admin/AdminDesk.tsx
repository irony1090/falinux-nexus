import { Box, Menu, MenuItem as MuiMenuItem, Typography, useTheme } from '@mui/material'
import { mdiChevronDown, mdiFitToScreenOutline } from '@mdi/js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Board, bounds, useBoardUrl, type BoardEdge, type BoardHandle, type BoardItem, type ItemPatch, type MenuItem, type TapInfo } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore } from '@/common/util/useStore'
import { camStore, fitWidthOn, MiniMap, ZoomPill, type MapCard } from '@/feature/desk/component/CameraTools'
import { HEAD_ATTR } from '@/feature/desk/component/CardFrame'
import { AccountPill, CornerPill, PillLogo } from '@/feature/desk/component/DeskFooter'
import { GRID } from '@/feature/desk/kinds'
import { ARROW, nearestInDir, revealCam, revealShift } from '@/feature/desk/nav'
import { place } from '@/feature/desk/place'
import { deskKeysOffAt } from '@/feature/process/util/keysOff'
import { authStore } from '@/feature/user/store/auth.store'
import { boardLooks, cardShape } from '@/theme/boardLook'
import { AdminDeskContext, type AdminDeskApi } from './adminDesk'
import { adminLinks } from './adminLinks'
import { decodeCards, encodeCards, URL_KEY, type AdminCard } from './adminUrl'
import { LIST_KEY, type AdminSpec } from './spec'

// 관리 탁자(F7-1(관리 탁자 틀), vault REF-react-rework-f7.md): 서버 탁자와 같은 보드·카드 모양, 카드 목록·자리는 주소 ?t=, 카메라는 ?cam=.
// 목록 카드(LIST_KEY)는 늘 있고 닫을 수 없음. 새 카드 자리 = 서버 탁자와 같은 자리 규칙(연 곳 옆 + 이음선)
const REVEAL_MARGIN = 24 // 화면 가장자리에서 띄울 거리(화면 px)
const inHead = (t: Element | null) => !!t?.closest(`[${HEAD_ATTR}]`) && !t.closest('[data-board-ui]')

export function AdminDesk({ spec }: { spec: AdminSpec }) {
  return (
    <Box sx={{ position: 'fixed', inset: 0, bgcolor: (t) => t.color.ground }}>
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
  const listCard = (): AdminCard => ({ key: LIST_KEY, x: 0, y: 0, ...spec.kindOf(LIST_KEY).def, parent: null })
  const ok = (k: string) => k === LIST_KEY || spec.keyOk(k)
  const [cards, setCards] = useState<AdminCard[]>(() => {
    const cs = decodeCards(params.get(URL_KEY), ok, (k) => spec.kindOf(k).min)
    return cs.some((c) => c.key === LIST_KEY) ? cs : [listCard(), ...cs]
  })
  const [sel, setSel] = useState<string>()
  const cardsRef = useRef(cards)
  cardsRef.current = cards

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
  const pick = useCallback((key: string) => {
    const c = cardsRef.current.find((x) => x.key === key), h = board.current, k = h?.cam(), v = h?.view()
    if (!c) return
    setSel(key)
    if (!h || !k || !v) return
    const d = revealShift(c, v, REVEAL_MARGIN / k.s, 0)
    if (d.dx || d.dy) h.restoreCam(revealCam(k, d))
  }, [])
  useEffect(() => {
    const key = pending.current
    if (!key || !cards.some((c) => c.key === key)) return
    pending.current = null
    pick(key)
  }, [cards, pick])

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
          const size = spec.kindOf(key).def, par = cs.find((c) => c.key === (from ?? LIST_KEY)) ?? null
          const at = place(size, par, null, cs, board.current?.viewCenter() ?? null)
          return [...cs, { key, ...at, ...size, parent: par?.key ?? null }]
        })
        pending.current = key
      },
      close: (key) => {
        if (key === LIST_KEY) return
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
      replace: (from, to) => {
        if (from === to || !ok(to)) return
        setCards((cs) => (cs.some((c) => c.key === to) ? cs.filter((c) => c.key !== from) : cs.map((c) => ({ ...c, key: c.key === from ? to : c.key, parent: c.parent === from ? to : c.parent }))))
        setSel((s) => (s === from ? to : s))
      },
    }
  }, [spec, cards])

  const items = useMemo<BoardItem[]>(
    // 재발 방지: 쌓임은 z로만. 그리는 순서까지 바꾸면 누른 카드의 DOM이 pointerdown과 click 사이에 옮겨져 마우스 첫 클릭이 사라진다(F7 칸 둘이 찾음)
    () => cards.map((c, i) => { const m = spec.kindOf(c.key).min; return { id: c.key, x: c.x, y: c.y, w: c.w, h: c.h, z: i + 1, limit: { minW: m.w, minH: m.h, maxW: 4000, maxH: 4000 } } }).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    [cards, spec],
  )
  const edges = useMemo<BoardEdge[]>(() => {
    const keys = new Set(cards.map((c) => c.key))
    return cards.filter((c) => c.parent && keys.has(c.parent)).map((c) => ({ id: `${c.parent}>${c.key}`, from: c.parent!, to: c.key }))
  }, [cards])
  const mapCards = useMemo<MapCard[]>(() => cards.map((c) => ({ id: c.key, x: c.x, y: c.y, w: c.w, h: c.h, kind: 'admin', color: spec.kindOf(c.key).color(theme) })), [cards, spec, theme])

  const onItemsChange = (ps: ItemPatch[]) =>
    setCards((cs) => {
      let out = cs
      for (const { id, z, ...rect } of ps) {
        if (Object.keys(rect).length) out = out.map((c) => (c.key === id ? { ...c, ...rect } : c))
        else if (z !== undefined) out = [...out.filter((c) => c.key !== id), ...out.filter((c) => c.key === id)]
      }
      return out
    })
  const onSelect = (id?: string) => {
    setSel(id)
    if (id) setCards((cs) => (cs[cs.length - 1]?.key === id ? cs : [...cs.filter((c) => c.key !== id), ...cs.filter((c) => c.key === id)]))
  }
  const selectRef = useRef(onSelect)
  selectRef.current = (id) => id !== sel && onSelect(id) // 몸통은 data-board-ui라 보드가 누름을 안 봄 -> 카드가 onPick으로 알림
  // 머리 띠 두 번 누르기 = 그 카드를 가로 맞춤(서버 탁자 초점-1과 같음)
  const onDoubleTap = (t: TapInfo) => {
    const c = t.id ? cardsRef.current.find((x) => x.key === t.id) : undefined
    if (c && inHead(t.target)) fitWidthOn(board.current, c)
  }

  // Ctrl+Alt+화살표 = 그 방향 가장 가까운 카드(서버 탁자 결정-E와 같음). 앱 단축키 검사를 맨 앞에(MEMORY "앱 단축키")
  const navRef = useRef({ sel, cards })
  navRef.current = { sel, cards }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey || deskKeysOffAt(e.target)) return
      const dir = ARROW[e.code]
      if (!dir) return
      e.preventDefault()
      const { sel: s, cards: list } = navRef.current
      const v = board.current?.view()
      const from = list.find((c) => c.key === s) ?? (v ? { x: v.x + v.w / 2, y: v.y + v.h / 2, w: 0, h: 0 } : undefined)
      const to = from && nearestInDir(from, list.filter((c) => c.key !== s), dir)
      if (to) pick(to.key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pick])

  const Card = spec.Card
  const renderItem = useCallback(
    (it: BoardItem, ctx: { selected: boolean; copy: boolean }) => (
      <Card cardKey={it.id} selected={ctx.selected} copy={ctx.copy} onPick={() => selectRef.current(it.id)} onClose={it.id === LIST_KEY ? undefined : () => api.close(it.id)} />
    ),
    [Card, api],
  )
  const menuFor = (id: string | undefined): MenuItem[] => (id ? [] : [{ id: 'fit', label: '전체 보기', icon: <MdiIcon path={mdiFitToScreenOutline} /> }])
  const onPick = (_id: string | undefined, item: string) => {
    const b = item === 'fit' ? bounds(cardsRef.current) : undefined
    if (b) board.current?.show(b, 1)
  }

  return (
    <AdminDeskContext.Provider value={api}>
      <Board
        ref={board}
        items={items}
        edges={edges}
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
        pressHint={(id) => (id ? undefined : { tap: false, dbl: false, hold: '탁자' })}
        style={{ width: '100%', height: '100%' }}
      />
      <MiniMap board={board} cards={mapCards} />
      <Box sx={{ position: 'absolute', left: '50%', bottom: 0, transform: 'translateX(-50%)', width: 'max-content' }}>
        <ZoomPill board={board} cards={mapCards} />
      </Box>
    </AdminDeskContext.Provider>
  )
}

function PagePill({ spec }: { spec: AdminSpec }) {
  const navigate = useNavigate()
  const perms = useStore(authStore).auth?.perms ?? []
  const [el, setEl] = useState<HTMLElement | null>(null)
  const go = (path: string) => {
    setEl(null)
    navigate(path)
  }
  return (
    <>
      <CornerPill side="l" label="관리 페이지 고르기" onClick={setEl}>
        <PillLogo />
        <Typography data-admin-page={spec.page} sx={{ fontSize: 12, fontWeight: 600 }}>
          {spec.title}
        </Typography>
        <MdiIcon path={mdiChevronDown} />
      </CornerPill>
      <Menu anchorEl={el} open={!!el} onClose={() => setEl(null)} anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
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
