import { Box, ButtonBase, Fade, useTheme } from '@mui/material'
import type { Theme } from '@mui/material/styles'
import { mdiChevronUp } from '@mdi/js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import type { BoardHandle, Rect } from '@/board'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore, useStoreSel } from '@/common/util/useStore'
import { kbStore } from '@/feature/process/store/kb.store'
import type { Card } from '../api/desk.api'
import { spotStore } from '../camSpots'
import { LABEL_H, navStore, placeLabels, type LabelOut } from '../cardNav'
import { keepFocus } from '../deskFocus'
import { camModeStore, keyHoldStore, quickModeStore } from '../deskMode'
import { KINDS } from '../kinds'
import { quickPadStore } from '../quickPad'
import { useCardTitle } from '../useCardTitle'
import { camStore, FAR, TAG_H } from './CameraTools'

// 부모·자식 라벨(KL1·2·6·7·12, vault REF-card-nav.md): 포커스 카드의 부모·자식이 화면 밖이면 가장자리에 방향 라벨.
// 보이는 때 = 포커스 직후·포커스 카드 머리 띠 누름(navStore.peek) 1.5초 / 이동 모드·이동 모드 키를 누르는 동안·간이 이동 = 늘. 카메라 움직임으로는 안 띄움
const PEEK_MS = 1500, FADE_MS = 200
const LIST_W = 220

export function NavLabels({ board, cards, sel, onGo }: { board: RefObject<BoardHandle | null>; cards: readonly Card[]; sel?: string; onGo(id: number): void }) {
  const cam = useStoreSel(camModeStore, (m) => m.on)
  const quick = useStoreSel(quickModeStore, (m) => m.on)
  const held = useStoreSel(keyHoldStore, (h) => h.key === 'move' && (h.gauge || h.used))
  const kbOpen = useStoreSel(kbStore, (k) => k.open)
  const nav = useStore(navStore)
  const id = sel ?? (cam ? nav.last : undefined) // 이동 모드는 포커스를 풀므로 마지막 포커스 카드 기준
  const anchor = id === undefined ? undefined : cards.find((c) => String(c.id) === id)
  const [peek, setPeek] = useState(false)
  const [over, setOver] = useState(false)
  const [list, setList] = useState<LabelOut | null>(null)
  useEffect(() => {
    if (!nav.peek) return
    setOver(false)
    setList(null)
    setPeek(true)
    const t = window.setTimeout(() => setPeek(false), PEEK_MS)
    return () => clearTimeout(t)
  }, [nav.peek])
  const on = !!anchor && !kbOpen && (cam || quick || held || peek || over || !!list)
  // 글자를 치면 바로 숨김(이동 모드의 글자는 위치 판 키라 상관없음). 한글 조합은 keydown이 안 올 수 있어 input·compositionstart도 봄
  useEffect(() => {
    if (!on) return
    const hide = () => {
      setPeek(false)
      setOver(false)
      setList(null)
    }
    const key = (e: KeyboardEvent) => void ((e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey && hide())
    window.addEventListener('keydown', key, true)
    window.addEventListener('compositionstart', hide, true)
    window.addEventListener('input', hide, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('compositionstart', hide, true)
      window.removeEventListener('input', hide, true)
    }
  }, [on])
  const near = useMemo(() => (anchor ? cards.filter((c) => c.id === anchor.parentId || c.parentId === anchor.id) : []), [anchor, cards])
  return (
    <Fade in={on && near.length > 0} timeout={FADE_MS} unmountOnExit>
      <Box data-nav-labels={anchor?.id} sx={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {anchor && <Labels board={board} near={near} parentId={anchor.parentId} focus={sel === undefined ? undefined : anchor} onGo={onGo} onOver={setOver} list={list} setList={setList} />}
      </Box>
    </Fade>
  )
}

type LabelsProps = { board: RefObject<BoardHandle | null>; near: readonly Card[]; parentId: number | null; focus?: Card; onGo(id: number): void; onOver(v: boolean): void; list: LabelOut | null; setList(l: LabelOut | null): void }
// 카메라(camStore)를 구독하는 것은 여기뿐: 라벨이 떠 있는 동안만 카메라를 따라 다시 그림
function Labels({ board, near, parentId, focus, onGo, onOver, list, setList }: LabelsProps) {
  const cam = useStore(camStore), headH = useTheme().card.head
  const root = useRef<HTMLDivElement>(null)
  const [w, setW] = useState<Readonly<Record<string, number>>>({}) // 라벨마다 재어 둔 폭
  const v = cam ? board.current?.view() : undefined
  const W = v && cam ? v.w * cam.s : 0, H = v && cam ? v.h * cam.s : 0
  const blocks = useBlocks(root, W, H)
  const key = near.map((c) => c.id).join(',')
  useLayoutEffect(() => {
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[data-nav-measure]') ?? [])]
    const read = () => setW(Object.fromEntries(els.map((el) => [el.dataset.navMeasure!, el.offsetWidth])))
    read()
    const ro = new ResizeObserver(read)
    for (const el of els) ro.observe(el)
    return () => ro.disconnect()
  }, [key])
  // 카메라가 움직이면 목록을 닫음(라벨 자리가 바뀜)
  const cam0 = useRef(cam)
  useEffect(() => {
    if (cam0.current === cam) return
    cam0.current = cam
    setList(null)
  }, [cam, setList])
  useEffect(() => {
    if (!list) return
    const off = (e: PointerEvent) => void (e.target instanceof Element && e.target.closest('[data-nav-list], [data-nav-group]') ? undefined : setList(null))
    window.addEventListener('pointerdown', off, true)
    return () => window.removeEventListener('pointerdown', off, true)
  }, [list, setList])
  const byId = new Map(near.map((c) => [String(c.id), c]))
  // 포커스 카드의 머리 띠(작게 볼 때는 보이는 부분 위쪽의 이름표까지): 라벨이 덮으면 탭 뒤 1.5초 동안 머리 띠를 못 끎(EB)
  const fy = focus && cam ? focus.y * cam.s + cam.ty : 0
  const head = focus && cam ? (cam.s < FAR ? { y: Math.max(0, fy), h: TAG_H } : { y: fy, h: headH * cam.s }) : undefined
  const out = cam && W ? placeLabels(near.map((c) => ({ id: String(c.id), parent: c.id === parentId, r: { x: c.x * cam.s + cam.tx, y: c.y * cam.s + cam.ty, w: c.w * cam.s, h: c.h * cam.s }, w: w[c.id] ?? 120 })), W, H, blocks, head && focus && cam ? { x: focus.x * cam.s + cam.tx, w: focus.w * cam.s, ...head } : undefined) : []
  const hover = { onPointerEnter: (e: { pointerType: string }) => e.pointerType === 'mouse' && onOver(true), onPointerLeave: () => onOver(false) }
  return (
    <Box ref={root} sx={{ position: 'absolute', inset: 0 }}>
      {near.map((c) => (
        <Box key={c.id} data-nav-measure={c.id} aria-hidden sx={(t) => ({ ...labelSx(t, c.id === parentId), visibility: 'hidden', left: 0, top: 0 })}>
          <LabelBody card={c} parent={c.id === parentId} />
        </Box>
      ))}
      {out.map((l) => {
        const c = byId.get(l.ids[0]!), group = l.ids.length > 1
        if (!c) return null
        const place: CSSProperties = { top: Math.round(l.y), ...(l.wall === 'r' ? { right: 0 } : { left: l.wall === 'l' ? 0 : Math.round(l.x) }) }
        return (
          <ButtonBase
            key={group ? `g${l.ids.join()}` : l.ids[0]}
            data-board-ui=""
            data-nav-label={group ? undefined : c.id}
            data-nav-group={group ? l.ids.join(',') : undefined}
            data-nav-parent={l.parent ? '' : undefined}
            data-nav-wall={l.wall}
            aria-label={group ? `화면 밖 자식 카드 ${l.ids.length}개` : undefined}
            aria-expanded={group ? !!list : undefined}
            title={group ? '자식 카드 목록' : l.parent ? '부모 카드로 이동' : '자식 카드로 이동'}
            onMouseDown={keepFocus}
            onClick={() => (group ? setList(list ? null : l) : onGo(c.id))}
            {...hover}
            style={place}
            sx={(t) => ({ ...labelSx(t, l.parent), pointerEvents: 'auto', ...WALL[l.wall], '&::before': { content: '""', position: 'absolute', inset: '-6px' } })}
          >
            <Box component="span" style={{ transform: `rotate(${Math.round(l.angle)}deg)` }} sx={{ display: 'flex', flex: 'none', order: l.wall === 'r' ? 9 : 0 }}>
              <MdiIcon path={mdiChevronUp} size={18} />
            </Box>
            {group ? <span>자식 <b>{l.ids.length}</b></span> : <LabelBody card={c} parent={l.parent} arrow={false} />}
          </ButtonBase>
        )
      })}
      {list && (
        <Box
          data-board-ui=""
          data-nav-list=""
          {...hover}
          style={listPlace(list, W, H)}
          sx={{ position: 'absolute', width: LIST_W, zIndex: 4, maxHeight: 'calc(100% - 64px)', overflowY: 'auto', py: 0.5, borderRadius: '8px', bgcolor: 'background.paper', boxShadow: '0 6px 18px rgba(0,0,0,.25)', pointerEvents: 'auto' }}
        >
          {list.ids.map((id) => {
            const c = byId.get(id)
            return (
              c && (
                <ButtonBase key={id} data-nav-item={id} onMouseDown={keepFocus} onClick={() => onGo(c.id)} sx={{ display: 'flex', width: '100%', justifyContent: 'flex-start', gap: 1, height: ROW_H, px: 1.75, fontSize: 14, '&:hover': { bgcolor: 'action.hover' } }}>
                  <LabelBody card={c} parent={false} arrow={false} />
                </ButtonBase>
              )
            )
          })}
        </Box>
      )}
    </Box>
  )
}

const ROW_H = 40
function listPlace(l: LabelOut, W: number, H: number): CSSProperties {
  const h = Math.min(H - 64, l.ids.length * ROW_H + 8), lim = (v: number, hi: number) => Math.max(8, Math.min(hi, v))
  const x = l.wall === 'r' ? W - l.w - LIST_W - 8 : l.wall === 'l' ? l.w + 8 : l.x
  const y = l.wall === 't' ? l.y + LABEL_H + 8 : l.wall === 'b' ? l.y - h - 8 : l.y - h / 2 + LABEL_H / 2
  return { left: lim(x, W - LIST_W - 8), top: lim(y, H - h - 48) }
}

// 벽에 닿는 끝은 곧게, 안쪽 끝은 반원(찰떡 규칙 REF-design-chaltteok.md)
const WALL = {
  l: { borderRadius: '0 999px 999px 0', pl: 0.75, pr: 1.5 },
  r: { borderRadius: '999px 0 0 999px', pl: 1.5, pr: 0.75 },
  t: { borderRadius: 999, pl: 1, pr: 1.5 },
  b: { borderRadius: 999, pl: 1, pr: 1.5 },
} as const
const labelSx = (t: Theme, parent: boolean) =>
  ({
    position: 'absolute', height: LABEL_H, maxWidth: 190, display: 'inline-flex', alignItems: 'center', gap: 0.75, pl: 1, pr: 1.5, borderRadius: 999, fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', boxShadow: t.card.shadow,
    ...(parent
      ? { bgcolor: t.palette.mode === 'dark' ? '#d5dde7' : '#37424f', color: t.palette.mode === 'dark' ? '#1b2027' : '#fff', '&:hover': { filter: 'brightness(1.12)' } }
      : { bgcolor: 'background.paper', color: 'text.primary', '&:hover': { color: 'primary.main' } }),
  }) as const

function LabelBody({ card, parent, arrow = true }: { card: Card; parent: boolean; arrow?: boolean }) {
  return (
    <>
      {arrow && <MdiIcon path={mdiChevronUp} size={18} />}
      <MdiIcon path={KINDS[card.kind].icon} size={18} sx={(t: Theme) => ({ flex: 'none', color: parent ? 'inherit' : t.kind[card.kind] })} />
      {parent && <Box component="small" sx={{ flex: 'none', fontSize: 12, opacity: 0.8 }}>부모</Box>}
      <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{useCardTitle(card).main}</Box>
    </>
  )
}

// 라벨이 피할 화면 조각: 위치 판(이동 모드)·십자키(간이 이동)
function useBlocks(root: RefObject<HTMLElement | null>, W: number, H: number): readonly Rect[] {
  const spot = useStore(spotStore), pad = useStoreSel(quickPadStore, (p) => p.at), quick = useStoreSel(quickModeStore, (m) => m.on)
  const [blocks, setBlocks] = useState<readonly Rect[]>([])
  useLayoutEffect(() => {
    const o = root.current?.getBoundingClientRect()
    if (!o) return
    const els = [...document.querySelectorAll('[data-spot-panel], [data-quick-pad]:not([data-quick-ghost])')]
    // KLF1: 십자키 아래 [이전|앞으로] 줄은 십자키 상자 밖에 붙어 있음 -> 한 조각으로 합침(따로 두면 줄 위로 올린 라벨이 다시 십자 칸과 겹침)
    const read = () =>
      setBlocks(els.map((el) => {
        const rs = [el, ...el.querySelectorAll('[data-quick-nav]')].map((e) => e.getBoundingClientRect())
        const x = Math.min(...rs.map((r) => r.left)), y = Math.min(...rs.map((r) => r.top))
        return { x: x - o.left, y: y - o.top, w: Math.max(...rs.map((r) => r.right)) - x, h: Math.max(...rs.map((r) => r.bottom)) - y }
      }))
    read()
    const ro = new ResizeObserver(read)
    for (const el of els) ro.observe(el)
    return () => ro.disconnect()
  }, [root, spot.open, spot.pick, pad, quick, W, H])
  return blocks
}
