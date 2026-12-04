import '@xterm/xterm/css/xterm.css'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useStoreSel } from '@/common/util/useStore'
import { isDeskKey } from '@/feature/process/util/keysOff'
import { bindScaleMouse } from '@/feature/process/util/scaleMouse'
import { bindTouchScroll } from '@/feature/process/util/touchScroll'
import { COLOR } from '@/theme/tokens'
import { getRun, runInput, type TermSize, type UpdRun } from '../api/updater.api'
import { logReloadStore, onUpdOutput } from './useUpdWatch'

// 단계 실행 로그 상자 — Run · Log 카드와 시험 카드 공용(결정-8(코드 공용화), REF-update-trial.md)

// 1초마다 바뀌는 현재 시각(초) — 진행 중 단계의 지난 시간 표시용
export function useUpdNow() {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => clearInterval(t)
  }, [])
  return now
}

type LogOpts = {
  runs: UpdRun[] | undefined // 따라갈 후보(고르지 않았을 때 진행 중 > 최근)
  interactive: (r: UpdRun) => boolean // 진행 중인 이 실행에 키 입력을 보낼지
  copy: boolean // 끄는 사본이면 터미널·요청 없음
}

export function useUpdLog({ runs, interactive, copy }: LogOpts) {
  const [selected, setSelected] = useState<number>()
  const picked = useRef(false) // 사람이 행을 골랐으면 따라가지 않음
  const shown = runs?.find((r) => r.id === selected)
  const live = useRef({ shown, interactive })
  live.current = { shown, interactive }

  useEffect(() => {
    const list = runs?.filter((r) => r.result !== 'wait' && r.result !== 'skip')
    if (!list?.length || picked.current) return
    const next = list.find((r) => r.result === 'running') ?? [...list].sort((a, b) => b.startedAt - a.startedAt || b.id - a.id)[0]
    if (next) setSelected(next.id)
  }, [runs])

  const [box, setBox] = useState<HTMLDivElement | null>(null) // 상자는 조회가 온 뒤에 그려진다 — 생길 때 터미널을 만든다
  const [term, setTerm] = useState<Terminal>()
  useEffect(() => {
    if (!box || copy) return
    bindScaleMouse()
    const t = new Terminal({ convertEol: false, fontSize: 12, scrollback: 5000, theme: { background: COLOR.terminal, foreground: COLOR.onTerminal } })
    const fit = new FitAddon()
    t.loadAddon(fit)
    t.open(box)
    t.attachCustomKeyEventHandler((e) => !isDeskKey(e)) // 탁자 단축키(Ctrl+Alt+화살표)는 로그 상자가 삼키지 않음
    // 입력 받는 단계(interactive)가 진행 중일 때만 보낸다 — 정-6(콘솔)
    t.onData((data) => {
      const r = live.current.shown
      if (r?.result === 'running' && live.current.interactive(r)) void runInput(r.id, data).catch(() => undefined)
    })
    const ro = new ResizeObserver(() => {
      try {
        const dim = fit.proposeDimensions()
        if (dim && dim.cols > 0 && dim.rows > 0) fit.fit()
      } catch {
        /* 숨김 */
      }
    })
    ro.observe(box)
    const unbind = bindTouchScroll(box, () => t, () => false)
    setTerm(t)
    return () => {
      unbind()
      ro.disconnect()
      setTerm(undefined)
      t.dispose()
    }
  }, [box, copy])

  const reload = useStoreSel(logReloadStore, (v) => (selected ? (v[selected] ?? 0) : 0))
  // 조회(logEnd)와 실시간 조각(off)의 이음매 — 이미 쓴 끝(last)보다 앞부분은 버린다.
  // 조회 응답 전에 온 조각은 모아 두었다가 응답 뒤에 이음매 기준으로 붙인다(순서를 바꾸면 로그가 겹치거나 빠짐)
  useEffect(() => {
    if (!selected || !term) return
    let alive = true
    let last = -1 // -1 = 조회 응답 전(조각은 모아 둠)
    const pending: { b: Uint8Array; off: number }[] = []
    const put = (b: Uint8Array, off: number) => {
      const start = off - b.length
      if (off <= last) return
      term.write(start < last ? b.subarray(last - start) : b)
      last = off
    }
    const unsub = onUpdOutput(selected, (b, off) => {
      if (last < 0) pending.push({ b, off })
      else put(b, off)
    })
    getRun(selected).then(
      (r) => {
        if (!alive) return
        term.reset()
        term.write(r.log ?? '')
        last = r.logEnd ?? 0
        pending.forEach((p) => put(p.b, p.off))
      },
      () => {
        if (!alive) return
        term.reset()
        term.write('[로그를 불러오지 못했습니다]\r\n')
      },
    )
    return () => {
      alive = false
      unsub()
    }
  }, [selected, term, reload])

  const pick = (r?: UpdRun) => {
    if (!r || r.result === 'wait' || r.result === 'skip') return
    picked.current = true
    setSelected(r.id)
  }
  // 방금 시작한 실행으로 고정(startStepRun 응답의 runId)
  const follow = useCallback((runId: number) => {
    picked.current = true
    setSelected(runId)
  }, [])
  // 다시 따라가기(되돌리기 시작 등)
  const unpin = useCallback(() => {
    picked.current = false
  }, [])
  // 다른 대상으로 바꿀 때 — 지난 로그를 지우고 다시 따라간다. 대상을 바꾸는 자리에서 바로 부른다(effect에서 부르면 새 기록 고르기를 되돌림)
  const reset = () => {
    picked.current = false
    setSelected(undefined)
    term?.reset()
  }
  // 실행 시작 요청에 실을 터미널 크기
  const size = (): TermSize | undefined => (term ? { cols: term.cols, rows: term.rows } : undefined)

  return { boxRef: setBox, selected, shown, pick, follow, unpin, reset, size }
}
