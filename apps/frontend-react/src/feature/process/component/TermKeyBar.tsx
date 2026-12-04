import { Box } from '@mui/material'
import { useEffect, useRef, type TouchEvent } from 'react'
import { useStore } from '@/common/util/useStore'
import { LEVEL } from '@/feature/desk/kinds'
import { deskStore } from '@/feature/desk/store/desk.store'
import { KEY_BAR_H, kbStore } from '../store/kb.store'
import { applyMods, cancelMod, keyModsStore, pressMod, releaseMod, resetMods, takeCsiMod, type Mod } from '../store/keyMods'
import { appCursor, sendText, termStore } from '../store/term.store'

// 키보드 바로 위 특수 키 한 줄(F6-2, vault REF-react-rework-f6.md · 옛 Vue TerminalKeyBar).
// 탁자 변환(transform) 밖에 둔다 — 안이면 position: fixed의 기준이 그 요소로 바뀐다(REF-mobile-viewport.md 4절).
// 모든 키는 pointerdown 기본 동작을 막아 터미널 포커스를 지킨다(포커스가 빠지면 키보드가 닫힌다)

type Key = { label: string; send?: string; arrow?: 'A' | 'B' | 'C' | 'D'; page?: 5 | 6; mod?: Mod; apply?: boolean }
const KEYS: Key[] = [
  { label: 'Esc', send: '\x1b' },
  { label: 'Tab', send: '\t' },
  { label: 'Ctrl', mod: 'ctrl' },
  { label: 'Alt', mod: 'alt' },
  { label: '←', arrow: 'D' },
  { label: '↑', arrow: 'A' },
  { label: '↓', arrow: 'B' },
  { label: '→', arrow: 'C' },
  { label: '|', send: '|', apply: true },
  { label: '~', send: '~', apply: true },
  { label: '/', send: '/', apply: true },
  { label: '-', send: '-', apply: true },
  { label: 'PgUp', page: 5 },
  { label: 'PgDn', page: 6 },
]

const SLIDE = 6 // 손가락이 이만큼 움직인 뒤 pointercancel이 오면 키 줄 밀기로 봄(px)

// VK2(표시 조건): 그 터미널이 실행 중이고 이 계정이 조작 이상
export function keyBarOn(uid: string | null) {
  if (!uid || termStore.get().procs[uid]?.status !== 'PROCESS') return false
  for (const c of deskStore.get().cards.values()) if (c.processUid === uid) return c.level >= LEVEL.operate
  return false
}

const seqOf = (uid: string, k: Key) => {
  if (k.arrow) {
    const n = takeCsiMod()
    return n > 1 ? `\x1b[1;${n}${k.arrow}` : appCursor(uid) ? `\x1bO${k.arrow}` : `\x1b[${k.arrow}`
  }
  if (k.page) {
    const n = takeCsiMod()
    return n > 1 ? `\x1b[${k.page};${n}~` : `\x1b[${k.page}~`
  }
  return k.send ? (k.apply ? applyMods(k.send) : k.send) : ''
}

export function TermKeyBar() {
  const kb = useStore(kbStore)
  useStore(termStore) // 상태가 바뀌면(실행 끝) 다시 판정
  useStore(deskStore)
  const mods = useStore(keyModsStore)
  const show = kb.open && keyBarOn(kb.termUid)
  // 마지막으로 누른 Ctrl·Alt — 그 누름이 키 줄 밀기였으면 되돌림. far = 누른 곳에서 가장 멀리 간 거리, canceled = pointercancel이 옴
  const press = useRef<{ mod: Mod; x: number; y: number; far: number; canceled: boolean } | null>(null)
  const undo = () => {
    if (press.current) cancelMod(press.current.mod)
    press.current = null
  }
  // 밀 곳이 없으면(끝·안 넘침) scroll 없이 pointercancel만 온다 -> 손가락이 움직였으면 밀기(시험-F6-3).
  // 누른 채 가상 키보드를 쳐서 오는 pointercancel은 손가락이 제자리라 걸린 채 남는다. 터치 사건은 pointercancel 뒤에도 계속 온다
  const slide = (e: TouchEvent) => {
    const p = press.current, t = e.changedTouches[0]
    if (!p || !t) return
    p.far = Math.max(p.far, Math.hypot(t.clientX - p.x, t.clientY - p.y))
    if (p.canceled && p.far >= SLIDE) undo()
  }
  useEffect(() => {
    if (!show) resetMods()
  }, [show])
  if (!show || !kb.termUid) return null
  const uid = kb.termUid
  return (
    <Box
      data-term-keybar=""
      onScroll={undo}
      onTouchMove={slide}
      onTouchEnd={slide}
      onContextMenu={(e) => e.preventDefault()}
      sx={(t) => ({
        position: 'fixed', left: 0, right: 0, top: kb.bottom - KEY_BAR_H, height: KEY_BAR_H, zIndex: t.zIndex.appBar,
        display: 'flex', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' },
        bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider', touchAction: 'pan-x', userSelect: 'none', WebkitUserSelect: 'none',
      })}
    >
      {KEYS.map((k) => {
        const on = !!k.mod && mods[k.mod]
        return (
          <Box
            key={k.label}
            role="button"
            data-key={k.label}
            data-on={on ? '1' : undefined}
            onPointerDown={(e) => {
              e.preventDefault()
              press.current = k.mod ? { mod: k.mod, x: e.clientX, y: e.clientY, far: 0, canceled: false } : null
              if (k.mod) pressMod(k.mod)
            }}
            onPointerUp={() => {
              if (!k.mod) return
              releaseMod(k.mod)
              press.current = null
            }}
            onPointerCancel={() => {
              if (!k.mod) return
              releaseMod(k.mod)
              const p = press.current
              if (!p) return
              p.canceled = true
              if (p.far >= SLIDE) undo()
            }}
            // 글자 키는 탭(click)에서 보낸다 — pointerdown에서 보내면 키 줄을 가로로 밀 때도 나간다
            onClick={() => !k.mod && sendText(uid, seqOf(uid, k))}
            sx={(t) => ({
              flex: '1 0 auto', minWidth: k.page ? 44 : 34, px: 0.5, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 14, cursor: 'pointer', color: on ? t.palette.primary.contrastText : 'text.primary', bgcolor: on ? 'primary.main' : 'transparent',
              '&:active': on ? undefined : { bgcolor: 'action.selected' },
            })}
          >
            {k.label}
          </Box>
        )
      })}
    </Box>
  )
}
