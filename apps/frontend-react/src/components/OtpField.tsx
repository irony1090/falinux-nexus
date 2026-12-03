import { TextField } from '@mui/material'
import { useImperativeHandle, useRef, type Ref } from 'react'

// 인증번호 6자리 — MUI TextField 하나. 숫자만 받으므로 공백 섞인 붙여넣기도 됨. 6자리가 차면 onFinish
export interface OtpFieldHandle {
  focus(): void
}
interface Props {
  value: string
  onChange(value: string): void
  onFinish?(code: string): void
  error?: boolean
  disabled?: boolean
  autoFocus?: boolean
  ref?: Ref<OtpFieldHandle>
}

export function OtpField({ value, onChange, onFinish, error, disabled, autoFocus, ref }: Props) {
  const input = useRef<HTMLInputElement>(null)
  useImperativeHandle(ref, () => ({ focus: () => void setTimeout(() => input.current?.focus()) }), []) // disabled가 풀린 뒤에 포커스

  const change = (raw: string) => {
    const v = raw.replace(/\D/g, '').slice(0, 6)
    onChange(v)
    if (v.length === 6 && v !== value) onFinish?.(v)
  }

  return (
    <TextField
      label="인증번호 6자리"
      value={value}
      onChange={(e) => change(e.target.value)}
      error={error}
      disabled={disabled}
      autoFocus={autoFocus}
      fullWidth
      size="small"
      inputRef={input}
      slotProps={{
        htmlInput: {
          inputMode: 'numeric',
          pattern: '[0-9]*',
          maxLength: 12, // 공백 섞인 붙여넣기가 잘리지 않게(숫자 6자리로 다시 자른다)
          autoComplete: 'one-time-code',
          sx: { typography: 'h6', letterSpacing: '0.5em', textAlign: 'center' },
        },
      }}
    />
  )
}
