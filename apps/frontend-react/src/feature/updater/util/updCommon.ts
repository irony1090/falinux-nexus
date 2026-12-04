// 옛 Vue member.util.ts에서 updater가 쓰던 것만(f7-member 폴더와 같이 쓰지 않으려고 따로 둠)

// 장비·버전 이름 규칙 — 서버 updstore.NamePattern과 같게
export const NAME_PATTERN = /^[A-Za-z0-9._-]{1,64}$/
export const NAME_PATTERN_MSG = '영문·숫자·. _ - 로 64자까지'

// http(보안 문맥 아님)에서는 navigator.clipboard가 없어 숨긴 textarea로 복사한다
export const copyText = async (text: string): Promise<void> => {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text)
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand('copy')
  ta.remove()
  if (!ok) throw new Error('복사하지 못했습니다')
}

// 페이지 번호 — 처음·끝 + 지금 앞뒤(넓으면 1칸씩), 사이는 …(null)
export const pageNumbers = (page: number, pages: number, wide: boolean): Array<number | null> => {
  const keep = new Set([1, pages])
  const r = wide ? 1 : 0
  for (let p = page - r; p <= page + r; p++) if (p >= 1 && p <= pages) keep.add(p)
  if (pages <= (wide ? 7 : 5)) for (let p = 1; p <= pages; p++) keep.add(p)
  const out: Array<number | null> = []
  let last = 0
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - last > 1) out.push(null)
    out.push(p)
    last = p
  }
  return out
}

// textarea에서 (line, col) 줄·칸(1부터)의 글자 위치. 범위를 넘으면 끝으로
export const offsetOf = (text: string, line: number, col = 1) => {
  const lines = text.split('\n')
  const at = Math.min(Math.max(1, line), lines.length) - 1
  const start = lines.slice(0, at).reduce((n, l) => n + l.length + 1, 0)
  return { start: Math.min(start + Math.max(0, col - 1), start + lines[at]!.length), end: start + lines[at]!.length, line: at }
}
