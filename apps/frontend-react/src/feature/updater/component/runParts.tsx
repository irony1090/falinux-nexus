import { Box } from '@mui/material'
import type { ReactNode } from 'react'
import { CtSeg } from '@/components/Chaltteok'
import type { RunResult, StepList } from '../api/updater.api'
import { RUN_ICON, runTone } from '../util/updRun'
import { WallSet } from './parts'

// Run · Log 카드와 시험 카드가 같이 쓰는 조각(결정-8(코드 공용화))

export function RunIcon({ result }: { result?: RunResult }) {
  const tone = runTone(result)
  return (
    <Box
      component="span"
      data-run-result={result ?? 'none'}
      sx={{ flex: 'none', width: 18, textAlign: 'center', fontWeight: 500, color: tone === 'ok' ? 'success.main' : tone === 'bad' ? 'error.main' : tone === 'run' ? 'primary.main' : 'text.disabled' }}
    >
      {RUN_ICON[result ?? 'none']}
    </Box>
  )
}

// deploy | rollback = 오른쪽 벽 묶음
export function ListSwitch({ value, onChange, rollbackExtra }: { value: StepList; onChange(v: StepList): void; rollbackExtra?: ReactNode }) {
  return (
    <WallSet sx={(t) => ({ py: 0.75, borderTop: `1px solid ${t.palette.divider}`, borderBottom: `1px solid ${t.palette.divider}` })}>
      {(['deploy', 'rollback'] as const).map((k) => (
        <CtSeg key={k} data-tab={k} tone={value === k ? 'primary' : 'accent'} aria-pressed={value === k} onClick={() => onChange(k)}>
          {k}
          {k === 'rollback' && rollbackExtra}
        </CtSeg>
      ))}
    </WallSet>
  )
}

// 로그 상자(xterm). 세로 쓸기는 bindTouchScroll이 맡음(터미널 카드와 같음)
export function LogBox({ boxRef }: { boxRef: (el: HTMLDivElement | null) => void }) {
  return (
    <Box
      data-upd-log=""
      sx={(t) => ({ height: 240, mb: 1, py: 0.75, pl: 1, bgcolor: t.color.terminal, overflow: 'hidden', '& .xterm-scrollable-element > .scrollbar': { touchAction: 'none' } })}
    >
      <Box ref={boxRef} sx={{ width: '100%', height: '100%', touchAction: 'pan-x' }} />
    </Box>
  )
}
