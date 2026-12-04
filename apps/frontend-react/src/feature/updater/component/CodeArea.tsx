import { Box } from '@mui/material'
import { forwardRef, useImperativeHandle, useRef, type ChangeEvent, type KeyboardEvent } from 'react'
import { offsetOf } from '../util/updCommon'

export type CodeAreaHandle = { goto(line: number, col?: number): void }

// 글 편집 칸 — 폴더 카드 ScriptDialog와 같은 고정폭 textarea(React 쪽엔 CodeMirror가 없음). Tab = 탭 글자
export const CodeArea = forwardRef<CodeAreaHandle, { value: string; onChange(v: string): void; readOnly?: boolean; label: string }>(function CodeArea({ value, onChange, readOnly, label }, ref) {
  const area = useRef<HTMLTextAreaElement>(null)
  // 오류 목록에서 줄을 누르면 그 줄을 고르고 화면 가운데로
  useImperativeHandle(ref, () => ({
    goto: (line, col) => {
      const el = area.current
      if (!el) return
      const at = offsetOf(el.value, line, col)
      el.focus({ preventScroll: true })
      el.setSelectionRange(at.start, at.end)
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 20
      el.scrollTop = Math.max(0, at.line * lh - el.clientHeight / 2)
    },
  }), [])
  // execCommand = 브라우저 되돌리기(Ctrl+Z)에 남음
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || readOnly) return
    e.preventDefault()
    document.execCommand('insertText', false, '\t')
  }
  return (
    <Box
      component="textarea"
      ref={area}
      data-upd-code=""
      data-board-scroll=""
      value={value}
      aria-label={label}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      wrap="off"
      readOnly={readOnly}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
      onKeyDown={onKey}
      sx={(t) => ({
        flex: 1, minHeight: 120, minWidth: 0, mx: 1.25, resize: 'none', p: 1.25, fontFamily: t.mono, fontSize: 13, lineHeight: 1.55, tabSize: 4, whiteSpace: 'pre',
        color: t.palette.text.primary, bgcolor: t.palette.background.paper, border: `1px solid ${t.palette.divider}`, borderRadius: '16px', outline: 'none', overscrollBehavior: 'contain',
        '&:focus': { borderColor: t.palette.primary.main },
      })}
    />
  )
})
