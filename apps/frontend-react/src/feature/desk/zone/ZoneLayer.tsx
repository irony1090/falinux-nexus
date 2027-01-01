import { Box, useMediaQuery } from '@mui/material'
import { alpha, useTheme } from '@mui/material/styles'
import { mdiClose, mdiCogOutline, mdiShareVariantOutline } from '@mdi/js'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { edgePush, type BoardHandle } from '@/board'
import { DBL_MS } from '@/board/core/gesture'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore, useStoreSel } from '@/common/util/useStore'
import { camStore } from '../component/CameraTools'
import { authStore } from '@/feature/user/store/auth.store'
import { camModeStore, keyHoldStore } from '../deskMode'
import type { Zone } from '../api/desk.api'
import type { PresenceUser } from '../api/zone.api'
import { GRID, LEVEL } from '../kinds'
import { spotStore } from '../camSpots'
import { commitSpotDraft, draftSpotSplit, spotAreas, spotSlotsOf } from '../spotSnap'
import { boardsStore, deskStore } from '../store/desk.store'
import { presenceStore, presentIn } from './presence.store'
import { SLOT_LABEL, splitOf, ZONE_LABEL_H, ZONE_MAX, ZONE_MIN, type Rect, type Split } from './snap'
import { cancelDraft, commitDraft, commitDraw, draftSplit, draftZone, drawZone, setResizing, setSpotDraft, SNAP_MS, zoneLiveStore, type SnapPreview } from './zone.store'
import { openZoneSettings, setZoneDrawing, zoneUiStore } from './zoneUi.store'
import { getBaseZoom } from '../baseZoom'
import { CAM_PAD_BOTTOM, SNAP_GAP } from '../deskSpace'
import { fitCam, LABEL_HANG, labelSpot, reachEdge, viewBox, type Side } from './zoneCam'

// 공유 구역 층(F5-2(구역 층)): 몸 = 카드 아래(under), 이름표 탭·크기 손잡이 = 카드 위(over). 약속 = vault REF-react-rework-f5.md
// 이름표·손잡이는 data-board-ui라 보드가 누름을 안 가져가고, 여기서 포인터를 잡아 끈다(보드 좌표 = 화면 px / 배율)

const LEVEL_TEXT: Record<number, string> = { [LEVEL.view]: '보기', [LEVEL.operate]: '조작', [LEVEL.edit]: '편집', [LEVEL.owner]: '주인' }
const snap16 = (v: number) => Math.round(v / GRID) * GRID
// 화면에서 늘 같은 크기로(축소해도 읽히게). 아주 멀리 보면(50% 아래) 같이 줄어듦
const KEEP = 'calc(1 / max(var(--board-s, 1), 0.5))'

const rectOf = (z: Zone): Rect => ({ x: z.x, y: z.y, w: z.w, h: z.h })

// ===== 카드 아래: 구역 몸 + 그리는 중인 새 구역 =====
export function ZoneUnder() {
  const { zones } = useStore(deskStore)
  const { draft, draw } = useStore(zoneLiveStore)
  const t = useTheme()
  return (
    <>
      {zones.map((z) => {
        const d = draft?.id === z.id ? draft : null, r = d?.rect ?? z, c = d?.bad ? t.palette.error.main : t.color.share
        return (
          <div
            key={z.id}
            data-zone={z.id}
            data-zone-bad={d?.bad ? '' : undefined}
            style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, boxSizing: 'border-box', borderRadius: 14, border: `1.5px ${d?.bad ? 'dashed' : 'solid'} ${alpha(c, 0.5)}`, background: alpha(c, 0.07) }}
          />
        )
      })}
      {draw && (
        <div
          data-zone-draw={draw.bad ? 'bad' : 'ok'}
          style={{
            position: 'absolute', left: draw.rect.x, top: draw.rect.y, width: draw.rect.w, height: draw.rect.h, boxSizing: 'border-box', borderRadius: 14,
            border: `2px dashed ${draw.bad ? t.palette.error.main : t.color.share}`, background: alpha(draw.bad ? t.palette.error.main : t.color.share, 0.1),
          }}
        />
      )}
    </>
  )
}

// ===== 포인터로 끌기(보드 좌표 차이) =====
interface DragState<T> { t: T; x: number; y: number; s: number; id: number }
function useWorldDrag<T>(board: RefObject<BoardHandle | null>, on: { start(e: ReactPointerEvent<HTMLElement>): T | null; move(t: T, dx: number, dy: number): void; end(t: T): void; cancel?(): void }) {
  const st = useRef<DragState<T> | null>(null)
  const fin = (e: ReactPointerEvent<HTMLElement>) => {
    const c = st.current
    if (!c || e.pointerId !== c.id) return
    st.current = null
    on.end(c.t)
  }
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      const s = board.current?.cam()?.s
      if (e.button !== 0 || st.current || !s) return
      const t = on.start(e)
      if (t === null) return
      e.currentTarget.setPointerCapture(e.pointerId)
      st.current = { t, x: e.clientX, y: e.clientY, s, id: e.pointerId }
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const c = st.current
      if (c && e.pointerId === c.id) on.move(c.t, (e.clientX - c.x) / c.s, (e.clientY - c.y) / c.s)
    },
    onPointerUp: fin,
    onPointerCancel: fin,
    // 두 손가락이 되어 보드가 이 손가락을 가져감(제스처-1) = 끌던 것을 버림. 보통 뗄 때는 fin이 먼저 st를 비움
    onLostPointerCapture: (e: ReactPointerEvent<HTMLElement>) => {
      if (st.current?.id !== e.pointerId) return
      st.current = null
      ;(on.cancel ?? cancelDraft)()
    },
  }
}

// ===== 카드 위: 이름표 탭 + 크기 손잡이 =====
export function ZoneOver({ board }: { board: RefObject<BoardHandle | null> }) {
  const { zones, owner, cards, hash } = useStore(deskStore)
  const { draft, draw, snap, out, spotDraft } = useStore(zoneLiveStore)
  const t = useTheme()
  useStore(spotStore) // 위치 영역(자리·비율)이 바뀌면 띠를 다시 그림
  const { users } = useStore(presenceStore)
  const me = useStore(authStore).auth?.id
  const ownerName = useStore(boardsStore).shared.find((b) => b.hash === hash)?.ownerNickname
  // CM10(이동 모드 크기 조절): 이동 모드·Alt 누른 채(간이)에선 구역 크기 손잡이·경계선·이름표 끌기 없음
  const hold = useStore(keyHoldStore)
  const moving = useStore(camModeStore).on || (hold.key === 'move' && hold.held)
  return (
    <>
      {zones.map((z) => {
        const d = draft?.id === z.id ? draft : null, r = d?.rect ?? rectOf(z)
        // 경계선: 맞춘 카드가 있는 구역에서 조작 이상(분할-7(맞춘 채 축 조절)·분할-3(누가 쓸 수 있나))
        const slots = z.level >= LEVEL.operate ? new Set([...cards.values()].filter((c) => c.snap && c.zoneId === z.id).map((c) => c.snap!.slot)) : null
        return (
          <div key={z.id}>
            <ZoneLabel board={board} zone={z} rect={r} owner={owner} movable={owner && !moving} ownerName={ownerName} present={presentIn(users, z.id, me)} />
            {owner && !moving && HANDLES.map((h) => <ZoneHandle key={h} board={board} zone={z} rect={r} at={h} />)}
            {!moving && slots && slots.size > 0 && <ZoneSplits board={board} host={{ mark: (axis) => ({ 'data-zone-split': `${z.id}-${axis}` }), w: z.w, h: z.h, start: () => splitOf(z), draft: (sp) => draftSplit(z, sp), commit: () => void commitDraft(), cancel: cancelDraft }} rect={r} split={d?.split ?? splitOf(z)} slots={slots} />}
          </div>
        )
      })}
      {/* FL-6d(경계선 끌기): 위치 영역의 칸에 놓인 카드가 있으면 구역과 같은 띠(주인만) */}
      {owner && !moving && spotAreas().map((a) => {
        const slots = spotSlotsOf(a)
        return slots.size > 0 && <ZoneSplits key={a.id} board={board} host={{ mark: (axis) => ({ 'data-spot-split': `${a.letter}-${axis}` }), w: a.rect.w, h: a.rect.h, start: () => a.split, draft: (sp) => draftSpotSplit(a, sp), commit: commitSpotDraft, cancel: () => setSpotDraft(null) }} rect={a.rect} split={spotDraft?.key === a.id ? spotDraft.split : a.split} slots={slots} />
      })}
      {snap && <SnapMark snap={snap} />}
      {draw && <DrawSize rect={draw.rect} bad={draw.bad} why={draw.why} />}
      {out && <div data-card-out="" style={{ position: 'absolute', left: out.x - 2, top: out.y - 2, width: out.w + 4, height: out.h + 4, boxSizing: 'border-box', borderRadius: 14, border: `2px dashed ${t.palette.error.main}`, pointerEvents: 'none' }} />}
    </>
  )
}

// ===== 경계선: 끌면 양쪽 맞춘 카드가 같이 바뀐다. 맞춘 카드의 이웃 쪽 변도 이 띠 안이라 카드 변을 끄는 것과 같다(F5-Q10) =====
// 좌우로 나눈 구역(col): x·yl·yr, xyl·xyr = 세로·가로 경계선이 만나는 곳(둘을 같이) / 위아래로 나눈 구역(row, FL-1(칸 구조 확장)): y·xt·xb, yxt·yxb
type SplitAxis = 'x' | 'yl' | 'yr' | 'xyl' | 'xyr' | 'y' | 'xt' | 'xb' | 'yxt' | 'yxb'
type SplitKey = 'x' | 'yl' | 'yr' | 'y' | 'xt' | 'xb'
// 띠가 붙는 곳(구역 또는 위치 영역): 크기·지금 나눔·끄는 동안과 놓을 때 할 일
interface SplitHost { mark(axis: SplitAxis): Record<string, string>; w: number; h: number; start(): Split; draft(sp: Split): void; commit(): void; cancel(): void }
// 그 띠를 끌 때 dx·dy가 바꾸는 비율. vert = 세로 띠(좌우로 끎)
const AXES: Record<SplitAxis, { dx?: SplitKey; dy?: SplitKey; vert?: boolean }> = {
  x: { dx: 'x', vert: true }, yl: { dy: 'yl' }, yr: { dy: 'yr' }, xyl: { dx: 'x', dy: 'yl' }, xyr: { dx: 'x', dy: 'yr' },
  y: { dy: 'y' }, xt: { dx: 'xt', vert: true }, xb: { dx: 'xb', vert: true }, yxt: { dx: 'xt', dy: 'y' }, yxb: { dx: 'xb', dy: 'y' },
}
const HIT = 14 // 잡히는 폭(화면 px)

function ZoneSplits({ board, host, rect, split, slots }: { board: RefObject<BoardHandle | null>; host: SplitHost; rect: Rect; split: Split; slots: ReadonlySet<string> }) {
  const g = SNAP_GAP, halves = [...slots].some((k) => k !== 'full')
  if (split.dir === 'row') {
    const sy = rect.y + Math.round(rect.h * split.y), xt = rect.x + Math.round(rect.w * split.xt), xb = rect.x + Math.round(rect.w * split.xb)
    const top = slots.has('tl') || slots.has('tr'), bot = slots.has('bl') || slots.has('br')
    return (
      <>
        {halves && <SplitBar board={board} host={host} axis="y" x={rect.x + g} y={sy} len={rect.w - 2 * g} />}
        {top && <SplitBar board={board} host={host} axis="xt" x={xt} y={rect.y + g} len={sy - g / 2 - rect.y - g} />}
        {bot && <SplitBar board={board} host={host} axis="xb" x={xb} y={sy + g / 2} len={rect.y + rect.h - g - sy - g / 2} />}
        {top && <SplitBar board={board} host={host} axis="yxt" x={xt} y={sy} len={0} />}
        {bot && <SplitBar board={board} host={host} axis="yxb" x={xb} y={sy} len={0} />}
      </>
    )
  }
  const sx = rect.x + Math.round(rect.w * split.x), yl = rect.y + Math.round(rect.h * split.yl), yr = rect.y + Math.round(rect.h * split.yr)
  const left = slots.has('tl') || slots.has('bl'), right = slots.has('tr') || slots.has('br')
  const cols = halves
  return (
    <>
      {cols && <SplitBar board={board} host={host} axis="x" x={sx} y={rect.y + g} len={rect.h - 2 * g} />}
      {left && <SplitBar board={board} host={host} axis="yl" x={rect.x + g} y={yl} len={sx - g / 2 - rect.x - g} />}
      {right && <SplitBar board={board} host={host} axis="yr" x={sx + g / 2} y={yr} len={rect.x + rect.w - g - sx - g / 2} />}
      {left && <SplitBar board={board} host={host} axis="xyl" x={sx} y={yl} len={0} />}
      {right && <SplitBar board={board} host={host} axis="xyr" x={sx} y={yr} len={0} />}
    </>
  )
}

function SplitBar({ board, host, axis, x, y, len }: { board: RefObject<BoardHandle | null>; host: SplitHost; axis: SplitAxis; x: number; y: number; len: number }) {
  const t = useTheme(), a = AXES[axis]
  const drag = useWorldDrag<Split>(board, {
    start: () => host.start(),
    move: (s, dx, dy) => host.draft({ ...s, ...(a.dx && { [a.dx]: s[a.dx] + dx / host.w }), ...(a.dy && { [a.dy]: s[a.dy] + dy / host.h }) }),
    end: () => host.commit(),
    cancel: () => host.cancel(),
  })
  const knot = !!a.dx && !!a.dy, vert = !!a.vert, c = t.color.share
  // 띠 = 보드 좌표 길이 x 화면 px 폭. 만나는 곳은 화면 px 정사각형
  const box = knot
    ? { width: HIT + 4, height: HIT + 4, transform: `translate(-50%, -50%) scale(${KEEP})`, cursor: 'move' }
    : vert
      ? { width: HIT, height: len, transform: `translateX(-50%) scaleX(${KEEP})`, cursor: 'ew-resize' }
      : { width: len, height: HIT, transform: `translateY(-50%) scaleY(${KEEP})`, cursor: 'ns-resize' }
  return (
    <Box
      data-board-ui=""
      {...host.mark(axis)}
      {...drag}
      style={{ left: x, top: y }}
      sx={{
        position: 'absolute', pointerEvents: 'auto', touchAction: 'none', zIndex: knot ? 1 : 0, ...box,
        // 가는 선(끄는 동안·마우스를 올리면 보임) + 가운데 알약
        '&::before': knot ? undefined : { content: '""', position: 'absolute', bgcolor: c, opacity: 0, transition: 'opacity .12s', ...(vert ? { left: '50%', top: 0, bottom: 0, width: 2, ml: '-1px' } : { top: '50%', left: 0, right: 0, height: 2, mt: '-1px' }) },
        '&::after': {
          content: '""', position: 'absolute', left: '50%', top: '50%', borderRadius: 999, bgcolor: c, opacity: 0.5, transition: 'opacity .12s',
          ...(knot ? { width: 8, height: 8, transform: 'translate(-50%, -50%)' } : vert ? { width: 5, height: 44, transform: `translate(-50%, -50%) scaleY(${KEEP})` } : { width: 44, height: 5, transform: `translate(-50%, -50%) scaleX(${KEEP})` }),
        },
        '&:hover::before, &:active::before': { opacity: 0.7 }, '&:hover::after, &:active::after': { opacity: 1 },
      }}
    />
  )
}

// ===== 맞춤 미리보기: 머무는 동안 아래 막대가 차고(SNAP_MS), 다 차면 놓을 때 맞춤 =====
function SnapMark({ snap }: { snap: SnapPreview }) {
  const t = useTheme(), c = snap.bad ? t.palette.error.main : t.color.share, r = snap.rect, o = snap.swap?.rect
  // 작업N: 맞바꾸기 = 끄는 카드가 갈 칸(채움) + 그 칸 카드가 갈 칸(점선). 못 바꾸면 빨강, 채움 막대 없음
  const label = snap.swap ? (snap.bad ? '좁아서 못 바꿈' : '바꾸기') : SLOT_LABEL[snap.slot] + (snap.next ? ' · 더 머물면 꽉' : '') // FL-Q12: 위 1/2에서 더 머물면 꽉
  return (
    <>
      {o && <Box data-zone-swap-to="" style={{ left: o.x, top: o.y, width: o.w, height: o.h }} sx={{ position: 'absolute', boxSizing: 'border-box', borderRadius: 2, border: `2px dashed ${c}`, bgcolor: alpha(c, 0.06) }} />}
      <Box
        data-zone-snap={snap.armed ? 'armed' : snap.bad ? 'bad' : 'wait'}
        data-zone-snap-slot={snap.slot}
        data-zone-swap={snap.swap ? snap.swap.withId : undefined}
        style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
        sx={{
          position: 'absolute', boxSizing: 'border-box', borderRadius: 2, overflow: 'hidden', border: `2px ${snap.armed ? 'solid' : 'dashed'} ${c}`, bgcolor: alpha(c, snap.armed ? 0.16 : 0.06),
          '@keyframes zone-snap-fill': { from: { width: 0 }, to: { width: '100%' } },
        }}
      >
        {!snap.bad && (snap.hover ?? snap.slot) === snap.slot && <Box key={`${snap.zoneId}-${snap.slot}-${snap.swap?.withId ?? ''}-${snap.next ?? ''}`} sx={{ position: 'absolute', left: 0, bottom: 0, height: 4, bgcolor: c, animation: `zone-snap-fill ${SNAP_MS}ms linear both` }} />}
        <Box sx={{ position: 'absolute', left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${KEEP})`, px: 1.5, height: 22, borderRadius: 999, bgcolor: c, color: t.palette.getContrastText(c), font: `600 13px/22px ${t.mono}`, whiteSpace: 'nowrap' }}>
          {label}
        </Box>
      </Box>
    </>
  )
}

// 지금 와 있는 사람 얼굴(겹쳐 놓음). 손님 = 점선
function Faces({ users }: { users: readonly PresenceUser[] }) {
  return users.map((u) => (
    <Box
      key={u.userId}
      component="span"
      title={u.owner ? `${u.nickname} (주인)` : u.guest ? `${u.nickname} (손님)` : u.nickname}
      sx={(t) => ({
        width: 20, height: 20, borderRadius: '50%', display: 'inline-grid', placeItems: 'center', boxSizing: 'border-box', fontSize: 10.5, fontWeight: 700, '& + &': { ml: '-6px' },
        ...(u.guest ? { border: `1.5px dashed ${t.color.share}`, color: t.color.share, bgcolor: 'background.paper' } : { border: `1.5px solid ${t.palette.background.paper}`, bgcolor: u.owner ? 'secondary.main' : 'primary.main', color: 'primary.contrastText' }),
      })}
    >
      {[...u.nickname][0]}
    </Box>
  ))
}

function ZoneLabel({ board, zone, rect, owner, movable, ownerName, present }: { board: RefObject<BoardHandle | null>; zone: Zone; rect: Rect; owner: boolean; movable: boolean; ownerName?: string; present: readonly PresenceUser[] }) {
  const t = useTheme()
  const phone = useMediaQuery(t.breakpoints.down('sm'))
  // 이름표를 끌면 구역이 옮겨지고 그 위 카드도 같이 간다(F5-Q3(구역을 옮길 때 카드)). 주인만
  const drag = useWorldDrag<Rect>(board, {
    start: (e) => (movable && !(e.target as Element).closest('button') ? rectOf(zone) : null),
    move: (s, dx, dy) => void draftZone(zone, { ...s, x: s.x + snap16(dx), y: s.y + snap16(dy) }),
    end: () => void commitDraft(),
  })
  // HD2(구역 맞춤): 이름표 빈 곳 두 번 누르기(움직임 없이) = 이름표까지 화면에 맞춤. 단추 위는 아님
  const tap = useRef({ x: 0, y: 0, last: -Infinity })
  const down = (e: ReactPointerEvent<HTMLElement>) => {
    tap.current = { ...tap.current, x: e.clientX, y: e.clientY }
    drag.onPointerDown(e)
  }
  const up = (e: ReactPointerEvent<HTMLElement>) => {
    drag.onPointerUp(e)
    if (e.button !== 0 || (e.target as Element).closest('button') || Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > TAP_SLOP) return
    const now = performance.now(), dbl = now - tap.current.last < DBL_MS
    tap.current.last = dbl ? -Infinity : now
    if (dbl) focusZone(board, rect)
  }
  // ZL1(이름표 따라오기)·ZL2(바깥 우선): 카메라가 움직일 때 자리 계산 — 자리가 바뀔 때만 다시 그림. 바깥 자리가 없으면(none) 숨김
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 }) // 이름표 크기(배율 전 CSS px)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const spot = useStoreSel(camStore, (k) => {
    const v = k && board.current?.view()
    if (!k || !v || !size.w) return `${rect.x + LABEL_INSET},${rect.y},home`
    const keep = 1 / Math.max(k.s, 0.5) // 보드 좌표에서 이름표 크기 = 화면 px x keep(KEEP와 같은 식)
    const p = labelSpot(rect, { ...v, h: v.h - CAM_PAD_BOTTOM / k.s }, size.w * keep, size.h * keep, LABEL_INSET, LABEL_PAD / k.s)
    return `${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10},${p.at}`
  })
  const [lx, ly, at] = spot.split(',')
  const tint = (c: string, a = 0.13) => ({ color: c, bgcolor: alpha(c, a), '&:is(button):hover': { bgcolor: alpha(c, 0.24) } })
  const people = zone.members?.length ?? 0
  // zIndex 1: 위 변 손잡이 누름 범위가 이름표 버튼을 덮지 않게(시험-F5-5)
  return (
    <Box
      ref={box}
      data-board-ui=""
      data-zone-label={zone.id}
      data-zone-label-at={at}
      {...drag}
      onPointerDown={down}
      onPointerUp={up}
      style={{ left: Number(lx), top: Number(ly), visibility: at === 'none' ? 'hidden' : undefined }}
      sx={{ position: 'absolute', zIndex: 1, pointerEvents: 'auto', touchAction: 'none', cursor: movable ? 'grab' : 'default', transformOrigin: '0 100%', transform: `translateY(-100%) scale(${KEEP})`, '&:active': { cursor: movable ? 'grabbing' : 'default' } }}
    >
      <CtGroup sx={{ height: ZONE_LABEL_H - 8, borderRadius: LABEL_HANG.has(at) ? '0 0 12px 12px' : '12px 12px 0 0', bgcolor: 'background.paper', fontSize: 12.5 }}>
        <CtSeg data-zone-name="" sx={{ ...tint(t.color.share), fontWeight: 700, maxWidth: 220, '& > span': { overflow: 'hidden', textOverflow: 'ellipsis' } }}>
          <MdiIcon path={mdiShareVariantOutline} size={15} />
          <span>{zone.name || '이름 없는 구역'}</span>
        </CtSeg>
        {!phone && (owner ? <CtSeg sx={tint(t.color.share)} title="구역에 든 사람(손님 포함)">사람 {people}</CtSeg> : <CtSeg sx={tint(t.palette.primary.main)} data-zone-level={zone.level}>내 단계 · {LEVEL_TEXT[zone.level] ?? zone.level}</CtSeg>)}
        {!phone && !owner && ownerName && <CtSeg data-zone-owner="">주인 {ownerName}</CtSeg>}
        {/* 누가 와 있나(초대-7): 폰은 사람 수만, 있을 때만 */}
        {(!phone || present.length > 0) && (
          <CtSeg data-zone-present={present.length} title="지금 와 있는 사람" sx={{ gap: 0 }}>
            {!phone && <Faces users={present} />}
            {present.length ? <span style={{ marginLeft: phone ? 0 : 4 }}>{present.length}명</span> : '아무도 없음'}
          </CtSeg>
        )}
        {owner && (
          <CtSeg data-zone-settings="" aria-label="구역 설정" title="구역 설정" onClick={() => openZoneSettings(zone.id)}>
            <MdiIcon path={mdiCogOutline} size={15} />
          </CtSeg>
        )}
      </CtGroup>
    </Box>
  )
}

// 손잡이 여덟(꼭짓점 넷 + 변 넷). 이름 = 움직이는 변: t·r·b·l
const HANDLES = ['tl', 'tr', 'br', 'bl', 't', 'r', 'b', 'l'] as const
type Handle = (typeof HANDLES)[number]
const CURSOR: Record<Handle, string> = { tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize', t: 'ns-resize', b: 'ns-resize', l: 'ew-resize', r: 'ew-resize' }

// 손잡이를 (dx, dy)만큼 끈 구역. 한 변은 ZONE_MIN ~ ZONE_MAX
function resized(s: Rect, h: Handle, dx: number, dy: number): Rect {
  const len = (v: number) => Math.min(ZONE_MAX, Math.max(ZONE_MIN, v))
  let { x, y, w, h: hh } = s
  if (h.includes('l')) (w = len(s.w - dx)), (x = s.x + s.w - w)
  if (h.includes('r')) w = len(s.w + dx)
  if (h.includes('t')) (hh = len(s.h - dy)), (y = s.y + s.h - hh)
  if (h.includes('b')) hh = len(s.h + dy)
  return { x, y, w, h: hh }
}

const LABEL_INSET = 14, LABEL_PAD = 8 // 이름표: 구역 변에서 가로로 띄움(보드 좌표) / 옮겨 붙을 때 화면 끝에서 가로로 띄움(화면 px)
const TAP_SLOP = 6
// HD2(구역 맞춤): 구역 + 위 이름표가 화면에 다 들어가게(BZ 기준 배율 상한), 가운데
function focusZone(board: RefObject<BoardHandle | null>, r: Rect) {
  const h = board.current, k = h?.cam(), v = h?.view()
  if (h && k && v) h.restoreCam(fitCam(r, v.w * k.s, v.h * k.s, ZONE_LABEL_H, getBaseZoom()))
}

// 카메라-2: 지금 카메라는 그대로, 구역 변만 화면 끝(여백 뺀 곳)까지. 다른 구역 앞·못 가는 크기에서 멈춤
function extendToView(board: RefObject<BoardHandle | null>, zone: Zone, at: Handle) {
  const h = board.current, k = h?.cam(), v = h?.view()
  if (!k || !v) return
  const box = viewBox(v, k.s)
  const ok = (r: Rect) => draftZone(zone, r) && !zoneLiveStore.get().draft?.bad
  let r = rectOf(zone)
  for (const side of at.split('') as Side[]) r = reachEdge(r, side, box, ok)
  if (r.x === zone.x && r.y === zone.y && r.w === zone.w && r.h === zone.h) return cancelDraft()
  draftZone(zone, r)
  void commitDraft()
}

function ZoneHandle({ board, zone, rect, at }: { board: RefObject<BoardHandle | null>; zone: Zone; rect: Rect; at: Handle }) {
  const t = useTheme()
  // 크기: 맞춘 카드는 칸을 다시 채우고 나머지는 밀려 들어온다. 못 가는 크기(맞춘 카드 최소·안 들어가는 카드)면
  // 마지막으로 된 값에서 목표 쪽으로 격자 한 칸씩 가며 갈 수 있는 데까지 따라간다(축마다 따로) — 빨리 끌어도 한계에 딱 붙게
  const lastTap = useRef(0)
  const drag = useWorldDrag<{ s: Rect; dx: number; dy: number }>(board, {
    start: () => (setResizing({ id: zone.id, at }), { s: rectOf(zone), dx: 0, dy: 0 }),
    move: (st, mx, my) => {
      const reach = (from: number, to: number, ok: (v: number) => boolean) => {
        for (let v = to; v !== from; v += from > v ? GRID : -GRID) if (ok(v)) return v
        return from
      }
      st.dx = reach(st.dx, snap16(mx), (v) => draftZone(zone, resized(st.s, at, v, st.dy)))
      st.dy = reach(st.dy, snap16(my), (v) => draftZone(zone, resized(st.s, at, st.dx, v)))
    },
    end: (st) => {
      setResizing(null)
      if (st.dx || st.dy) return void commitDraft()
      // 안 움직이고 두 번 누름 = 그 변(꼭짓점은 두 변)을 화면 끝까지(카메라-2(변 두 번 누르기))
      const now = performance.now(), dbl = now - lastTap.current < DBL_MS
      lastTap.current = dbl ? 0 : now
      if (dbl) extendToView(board, zone, at)
      else cancelDraft()
    },
  })
  const corner = at.length === 2
  const cx = at.includes('l') ? rect.x : at.includes('r') ? rect.x + rect.w : rect.x + rect.w / 2
  const cy = at.includes('t') ? rect.y : at.includes('b') ? rect.y + rect.h : rect.y + rect.h / 2
  const c = t.color.share
  const mark = corner
    ? {
        width: 16, height: 16, borderStyle: 'solid', borderColor: c, borderWidth: 0,
        [`border${at[0] === 't' ? 'Top' : 'Bottom'}Width`]: 3, [`border${at[1] === 'l' ? 'Left' : 'Right'}Width`]: 3,
        [`border${at[0] === 't' ? 'Top' : 'Bottom'}${at[1] === 'l' ? 'Left' : 'Right'}Radius`]: 11,
      }
    : { width: at === 't' || at === 'b' ? 44 : 4, height: at === 't' || at === 'b' ? 4 : 44, borderRadius: 999, bgcolor: c }
  // 변 손잡이는 변에서 7px 바깥(화면 px). 위 변만 안쪽 = 바깥은 이름표 자리(시험-F5-6(위 변 손잡이가 이름표에 가려짐))
  const out = corner ? '' : at === 't' ? ' translateY(7px)' : at === 'b' ? ' translateY(7px)' : at === 'l' ? ' translateX(-7px)' : ' translateX(7px)'
  return (
    <Box
      data-board-ui=""
      data-zone-handle={`${zone.id}-${at}`}
      {...drag}
      style={{ left: cx, top: cy }}
      sx={{
        position: 'absolute', pointerEvents: 'auto', touchAction: 'none', cursor: CURSOR[at], boxSizing: 'border-box', opacity: 0.4,
        transform: `translate(-50%, -50%) scale(${KEEP})${out}`, transition: 'opacity .12s',
        '&:hover, &:active': { opacity: 1 }, '&::after': { content: '""', position: 'absolute', inset: at === 't' ? '-4px -9px' : -9 }, ...mark,
      }}
    />
  )
}

function DrawSize({ rect, bad, why }: { rect: Rect; bad: boolean; why: string }) {
  const t = useTheme()
  return (
    <Box
      style={{ left: rect.x + 8, top: rect.y + 6 }}
      sx={{ position: 'absolute', transformOrigin: '0 0', transform: `scale(${KEEP})`, px: 1, height: 20, borderRadius: 999, font: `600 11px/20px ${t.mono}`, whiteSpace: 'nowrap', color: t.palette.getContrastText(bad ? t.palette.error.main : t.color.share), bgcolor: bad ? 'error.main' : t.color.share }}
    >
      {rect.w} × {rect.h}
      {why && ` · ${why}`}
    </Box>
  )
}

// ===== 그리기 모드: 탁자를 끌어 사각형 =====
// 보드보다 먼저(capture) 누름을 받아 보드의 화면 이동을 막는다. 휠 확대는 그대로 보드가 받는다
export function ZoneDraw({ board }: { board: RefObject<BoardHandle | null> }) {
  const { drawing } = useStore(zoneUiStore)
  useEffect(() => {
    if (!drawing) return
    let st: { id: number; from: { x: number; y: number } } | null = null
    const world = (e: { clientX: number; clientY: number }) => board.current?.clientToWorld({ x: e.clientX, y: e.clientY })
    // 가장자리 카메라 밀기(보드 카드 끌기와 같은 값, vault REF-camera-mode.md): 마지막 점을 두고 매 프레임. armed = 한 번 안쪽에 있었음
    let last: { clientX: number; clientY: number } | null = null, raf = 0, armed = false
    const hostBox = () => document.querySelector<HTMLElement>('[data-board-host]')?.getBoundingClientRect()
    const pushOf = (c: { clientX: number; clientY: number }) => {
      const r = hostBox()
      return r ? edgePush({ x: c.clientX, y: c.clientY }, r) : { x: 0, y: 0 }
    }
    const draw = (c: { clientX: number; clientY: number }) => {
      const w = st ? world(c) : undefined
      if (!st || !w) return
      const x = snap16(Math.min(st.from.x, w.x)), y = snap16(Math.min(st.from.y, w.y))
      drawZone({ x, y, w: snap16(Math.max(st.from.x, w.x)) - x, h: snap16(Math.max(st.from.y, w.y)) - y })
    }
    const tick = () => {
      if (!st || !last) return void (raf = 0)
      const d = armed ? pushOf(last) : { x: 0, y: 0 }
      if (d.x || d.y) {
        board.current?.nudge(d.x, d.y)
        draw(last)
      }
      raf = requestAnimationFrame(tick)
    }
    const stopPush = () => {
      cancelAnimationFrame(raf)
      raf = 0
      last = null
      armed = false
    }
    const down = (e: PointerEvent) => {
      const tg = e.target instanceof Element ? e.target : null
      // 카드 위에서 시작해도 그린다(카드 몸통은 data-board-ui). 보드 위 도구(이름표·손잡이·안내 알약)는 그대로 누름
      if (e.button !== 0 || !tg?.closest('[data-board-host]') || (!tg.closest('[data-board-item]') && tg.closest('[data-board-ui]'))) return
      e.preventDefault()
      e.stopPropagation()
      if (st) return void ((st = null), stopPush(), drawZone(null)) // 두 번째 손가락 = 그리던 것 취소
      const w = world(e)
      if (w) st = { id: e.pointerId, from: w }
    }
    const move = (e: PointerEvent) => {
      if (!st || e.pointerId !== st.id) return
      last = { clientX: e.clientX, clientY: e.clientY }
      if (!armed) {
        const d = pushOf(last)
        armed = !d.x && !d.y
      }
      draw(last)
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const up = (e: PointerEvent) => {
      if (!st || e.pointerId !== st.id) return
      st = null
      stopPush()
      void commitDraw()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      st = null
      stopPush()
      drawZone(null)
      setZoneDrawing(false)
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', key)
      stopPush()
      drawZone(null)
    }
  }, [drawing, board])
  if (!drawing) return null
  return (
    <>
      <style>{'[data-board-host], [data-board-host] *{cursor:crosshair !important}'}</style>
      <Box data-board-ui="" data-zone-draw-hint="" sx={{ position: 'absolute', left: '50%', top: 12, transform: 'translateX(-50%)', boxShadow: 2, borderRadius: 999, bgcolor: 'background.paper' }}>
        <CtGroup size="md">
          <CtSeg tone="txt">끌어서 공유 구역을 그리세요</CtSeg>
          <CtSeg aria-label="그리기 취소" title="그리기 취소(Esc)" onClick={() => setZoneDrawing(false)}>
            <MdiIcon path={mdiClose} size={15} />
          </CtSeg>
        </CtGroup>
      </Box>
    </>
  )
}
