import { Box, ButtonBase } from '@mui/material'
import { alpha, type Theme } from '@mui/material/styles'
import { mdiChevronDown, mdiChevronLeft, mdiChevronRight, mdiChevronUp, mdiCursorMove } from '@mdi/js'
import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore } from '@/common/util/useStore'
import { quickModeStore, setDeskMode } from '../deskMode'
import { keepFocus } from '../deskFocus'
import { navStore } from '../cardNav'
import type { Dir } from '../nav'
import { PAD_CELL, PAD_NAV, PAD_SIZE, centerOf, clampCenter, pressEnd, pressMove, pressStart, QUICK_HOLD_MS, quickPadStore, savePadAt, setGhost, toAt, type Press, type Pt } from '../quickPad'

// 간이 이동 단추(12-09, vault REF-quick-move.md): 십자키 + [이동] 단추 누름 처리. 좌표 = 탁자 영역(data-desk-tools의 부모) 기준 px
const hostOf = (el: Element) => el.closest('[data-desk-tools]')?.parentElement ?? null
const local = (host: Element, e: { clientX: number; clientY: number }): Pt => {
  const r = host.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}

// 간이로 켠 직후의 click 한 번을 버림: 터치는 뗀 뒤 click을 만드는데, 그 자리에 새로 생긴 [간이 이동 X]에 떨어져 바로 끝났음(QF1, f14 T2).
// 그 click은 새 pointerdown 없이 옴 -> 새로 누르면 창을 닫음(마우스는 click이 안 와서 다음 진짜 click을 삼켰음, QF2)
function eatNextClick() {
  const eat = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    done()
  }
  const done = () => {
    window.removeEventListener('click', eat, true)
    window.removeEventListener('pointerdown', done, true)
    clearTimeout(t)
  }
  window.addEventListener('click', eat, true)
  window.addEventListener('pointerdown', done, true)
  const t = window.setTimeout(done, 500)
}

// [이동] 단추: 짧게 = onTap(이동 모드), 0.4초 = 간이(저장 자리), 16px 넘게 끌면 바로 따라오고 뗀 곳에 놓음. 길게 누른 뒤의 click은 버림
export function useQuickPress(onTap: () => void) {
  const st = useRef<{ p: Press; host: Element; id: number; timer: number } | null>(null)
  const eat = useRef(false)
  const stop = () => {
    const s = st.current
    if (s) clearTimeout(s.timer)
    st.current = null
    setGhost(null)
  }
  const ghostAt = (s: NonNullable<typeof st.current>, c: Pt) => {
    const r = s.host.getBoundingClientRect()
    setGhost(clampCenter(c, r.width, r.height))
  }
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      const host = hostOf(e.currentTarget)
      if (!host) return
      stop()
      eat.current = false
      e.currentTarget.setPointerCapture(e.pointerId)
      const c = local(host, e)
      const s = { p: pressStart(c.x, c.y), host, id: e.pointerId, timer: 0 }
      s.timer = window.setTimeout(() => {
        if (st.current !== s || s.p.drag) return
        s.p = { ...s.p, held: true }
        const r = host.getBoundingClientRect()
        setGhost(centerOf(quickPadStore.get().at, r.width, r.height)) // 준비됨: 안 끌고 떼면 놓일 자리
      }, QUICK_HOLD_MS)
      st.current = s
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = st.current
      if (!s || e.pointerId !== s.id) return
      const c = local(s.host, e)
      s.p = pressMove(s.p, c.x, c.y)
      if (s.p.drag) ghostAt(s, c)
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const s = st.current
      if (!s || e.pointerId !== s.id) return
      const end = pressEnd(s.p)
      if (end !== 'tap') {
        eat.current = true
        if (end === 'place') {
          const r = s.host.getBoundingClientRect()
          savePadAt(toAt(clampCenter(local(s.host, e), r.width, r.height), r.width, r.height))
        }
        eatNextClick()
        setDeskMode('quick')
      }
      stop()
    },
    onPointerCancel: stop,
    onLostPointerCapture: stop,
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(), // 폰 길게 누름 메뉴
    // 키보드(Enter·Space)와 짧은 누름은 click으로 옴
    onClick: () => {
      if (eat.current) eat.current = false
      else onTap()
    },
  }
}

const DIRS: { dir: Dir; key: string; at: string; icon: string; r: string; label: string }[] = [
  { dir: 'up', key: 'u', at: '1 / 2', icon: mdiChevronUp, r: '22px 22px 0 0', label: '위 카드' },
  { dir: 'left', key: 'l', at: '2 / 1', icon: mdiChevronLeft, r: '22px 0 0 22px', label: '왼쪽 카드' },
  { dir: 'right', key: 'r', at: '2 / 3', icon: mdiChevronRight, r: '0 22px 22px 0', label: '오른쪽 카드' },
  { dir: 'down', key: 'd', at: '3 / 2', icon: mdiChevronDown, r: '0 0 22px 22px', label: '아래 카드' },
]

// 십자키(P1(십자키 모양)): 팔 4개(바깥 끝만 반원 — 찰떡 규칙) + 가운데 손잡이(끌면 옮김, D3). 간이 모드 = 진하게, 누르는 중 = 흐린 미리보기
// nav = 아래에 이전·앞으로 줄(KL7, 사용자 탁자만)
export interface PadNav { can(k: 'back' | 'fwd'): boolean; go(k: 'back' | 'fwd'): void }
export function QuickPad({ onDir, nav }: { onDir: (d: Dir) => void; nav?: PadNav }) {
  const on = useStore(quickModeStore).on
  const { ghost, at } = useStore(quickPadStore)
  useStore(navStore) // 기록이 바뀌면 이전·앞으로 흐림을 다시 판정
  const foot = nav ? PAD_NAV : 0
  const anchor = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [moving, setMoving] = useState<Pt | null>(null)
  const grip = useRef<{ dx: number; dy: number; host: Element } | null>(null)
  useLayoutEffect(() => {
    const host = anchor.current && hostOf(anchor.current)
    if (!host) return
    const read = () => setSize({ w: host.clientWidth, h: host.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(host)
    return () => ro.disconnect()
  }, [])
  const show = on || !!ghost
  const c = moving ?? (on ? centerOf(at, size.w, size.h, foot) : ghost && clampCenter(ghost, size.w, size.h, foot))
  const paper = (t: Theme) => ({ bgcolor: 'background.paper', color: 'text.primary', '&:active': { bgcolor: t.palette.action.selected } })
  return (
    <>
      <Box ref={anchor} sx={{ display: 'none' }} />
      {show && c && size.w > 0 && (
        <Box
          data-board-ui=""
          data-quick-pad=""
          data-quick-ghost={on ? undefined : ''}
          onMouseDown={keepFocus}
          onContextMenu={(e) => e.preventDefault()}
          sx={{
            position: 'absolute', left: c.x - PAD_SIZE / 2, top: c.y - PAD_SIZE / 2, zIndex: 3,
            display: 'grid', gridTemplateColumns: `repeat(3, ${PAD_CELL}px)`, gridTemplateRows: `repeat(3, ${PAD_CELL}px)`, gap: '1px',
            filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.28))', opacity: on ? 1 : 0.7, pointerEvents: on ? 'auto' : 'none', touchAction: 'none', userSelect: 'none',
          }}
        >
          {DIRS.map((d) => (
            <ButtonBase key={d.key} data-quick-dir={d.key} aria-label={d.label} onClick={() => onDir(d.dir)} sx={(t) => ({ ...paper(t), gridArea: d.at, borderRadius: d.r })}>
              <MdiIcon path={d.icon} />
            </ButtonBase>
          ))}
          <ButtonBase
            data-quick-grip=""
            aria-label="십자키 옮기기"
            sx={(t) => ({ gridArea: '2 / 2', bgcolor: 'primary.main', color: 'primary.contrastText', cursor: moving ? 'grabbing' : 'grab', '&:active': { bgcolor: alpha(t.palette.primary.main, 0.85) } })}
            onPointerDown={(e) => {
              const host = hostOf(e.currentTarget)
              if (!host || !c || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              const p = local(host, e)
              grip.current = { dx: p.x - c.x, dy: p.y - c.y, host }
            }}
            onPointerMove={(e) => {
              const g = grip.current
              if (!g) return
              const p = local(g.host, e)
              setMoving(clampCenter({ x: p.x - g.dx, y: p.y - g.dy }, size.w, size.h, foot))
            }}
            onPointerUp={() => {
              if (grip.current && moving) savePadAt(toAt(moving, size.w, size.h))
              grip.current = null
              setMoving(null)
            }}
            onLostPointerCapture={() => {
              grip.current = null
              setMoving(null)
            }}
          >
            <MdiIcon path={mdiCursorMove} />
          </ButtonBase>
          {nav && (
            <Box sx={{ position: 'absolute', top: PAD_SIZE + PAD_NAV - PAD_CELL, left: 0, right: 0, height: PAD_CELL, display: 'flex', gap: '1px' }}>
              {(['back', 'fwd'] as const).map((k) => (
                <ButtonBase
                  key={k} data-quick-nav={k} disabled={!nav.can(k)} title={k === 'back' ? '이전에 포커스한 카드' : '앞으로'} onClick={() => nav.go(k)}
                  sx={(t) => ({ ...paper(t), flex: 1, gap: 0.25, fontSize: 13, fontWeight: 500, borderRadius: k === 'back' ? '999px 0 0 999px' : '0 999px 999px 0', '&.Mui-disabled': { color: 'text.disabled' } })}
                >
                  {k === 'back' && <MdiIcon path={mdiChevronLeft} />}
                  {k === 'back' ? '이전' : '앞으로'}
                  {k === 'fwd' && <MdiIcon path={mdiChevronRight} />}
                </ButtonBase>
              ))}
            </Box>
          )}
        </Box>
      )}
    </>
  )
}

export const endQuick = () => quickModeStore.get().on && setDeskMode('normal')
