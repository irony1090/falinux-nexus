import type { Terminal } from '@xterm/xterm'

// 터미널 복사·붙여넣기(vault REF-react-rework-f3.md "복사-1", REF-process-input.md I4(Ctrl+C 복사)·I5(Ctrl+V 붙여넣기))
// 전체 화면 프로그램(Claude Code 등)은 마우스를 직접 받아 선택을 스스로 그리고 OSC 52로 "이 글자를 클립보드에" 요청한다.
// xterm은 OSC 52를 기본으로 버리므로 여기서 받는다.

const decode = (b64: string): string | null => {
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

const write = (text: string) => navigator.clipboard?.writeText(text).catch((err) => console.log('[TERM] copy', err))

export interface ClipOptions {
  allow(): boolean // false = 프로그램의 복사 요청을 버림(복원 출력을 다시 쓰는 중)
  passKey(ev: KeyboardEvent): boolean // true = 이 키를 xterm이 처리하지 않고 탁자로 넘김(카드 사이 이동 단축키)
}

// term을 만들 때 부른다. 돌려주는 opened()는 term.open 뒤에 한 번
export function bindClipboard(term: Terminal, opt: ClipOptions) {
  let asked = '' // 프로그램이 마지막으로 복사 요청한 글자 — 오른쪽 클릭 "복사"용(복사-다)

  // 복사-나(프로그램의 복사 요청): 이 터미널에 포커스가 있는 탭만(같은 터미널을 보는 다른 탭·다른 사람의 클립보드를 안 바꿈). 읽기 요청(?)은 늘 버림
  term.parser.registerOscHandler(52, (data) => {
    const i = data.indexOf(';')
    const body = i < 0 ? '' : data.slice(i + 1)
    if (body === '?' || !opt.allow()) return true
    if (term.textarea !== document.activeElement || !document.hasFocus()) return true
    const text = decode(body)
    if (text === null) return true
    asked = text
    if (text) void write(text)
    return true
  })

  term.attachCustomKeyEventHandler((ev) => {
    if (opt.passKey(ev)) return false
    const ctrlOnly = ev.ctrlKey && !ev.shiftKey && !ev.altKey && !ev.metaKey
    // I5: xterm이 ^V(0x16)로 바꾸며 기본 동작을 막으므로 넘겨서 브라우저 paste -> xterm onData로 가게 한다
    if (ctrlOnly && ev.code === 'KeyV') return false
    // I4: 선택이 있으면 복사하고 0x03을 보내지 않는다. 클립보드를 못 쓰는 환경에서도 막는다(복사하려던 Ctrl+C가 프로세스를 중단시키면 안 됨)
    if (!ctrlOnly || ev.code !== 'KeyC' || !term.hasSelection()) return true
    if (ev.type === 'keydown') {
      void write(term.getSelection())
      term.clearSelection()
    }
    return false
  })
  // Ctrl+휠은 탁자 확대·축소라 xterm이 스크롤하지 않게
  term.attachCustomWheelEventHandler((ev) => !ev.ctrlKey)
  term.onKey(() => { asked = '' })

  const opened = () => {
    const box = term.element
    if (!box) return
    // 재발 방지 — 복사-라(Shift 선택 풀림): 프로그램이 모드 1003(버튼 없이 움직여도 보고)을 켜면 xterm은 움직임 보고를
    // "사용자 입력"으로 쳐서 선택을 지운다(Shift+끌기로 고른 직후 마우스가 한 칸만 움직여도 풀림).
    // xterm 선택이 있는 동안은 버튼 없는 움직임을 xterm에 안 넘긴다. 누르거나 키를 치면 선택이 풀리고 보고가 다시 간다
    box.addEventListener('mousemove', (e) => {
      if (!e.buttons && term.hasSelection()) e.stopPropagation()
    }, true)
    box.addEventListener('mousedown', (e) => {
      if (e.button === 0) asked = ''
      // 마우스 모드에서 오른쪽 누름도 프로그램에 보고되고, 그 보고가 "사용자 입력"이라 선택을 지운다(메뉴가 뜨기 전에 "복사"가 꺼짐).
      // xterm 선택이 있으면 오른쪽 누름을 xterm에 안 넘긴다 — 뒤따르는 contextmenu는 그대로 가서 입력창에 선택 글자가 들어간다
      if (e.button === 2 && term.hasSelection()) e.stopPropagation()
    }, true)
    // 복사-다(오른쪽 클릭): xterm이 먼저 입력창에 자기 선택 글자를 넣는다(같은 요소·먼저 등록). 비어 있으면 프로그램이 요청한 글자를 넣어 브라우저 "복사"를 켠다
    box.addEventListener('contextmenu', () => {
      const ta = term.textarea
      if (!ta || term.hasSelection() || !asked) return
      ta.value = asked
      ta.select()
    })
  }
  return { opened }
}
