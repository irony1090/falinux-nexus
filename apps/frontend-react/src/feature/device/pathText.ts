// 장비 경로 글자 규칙(Vue DeviceTileBody.vue를 옮김, REF-path-input.md). Windows에서만 `\`가 구분자(Linux에선 이름 글자)

// Windows = 드라이브 경로이거나 드라이브 목록(cur === "")
export const isWinPath = (cur: string | null, here: string) => cur === '' || /^[A-Za-z]:[\\/]/.test(here)

export const sepEnd = (p: string, win: boolean) => ((win ? /[\\/]$/ : /\/$/).test(p) ? p : p + (win ? '\\' : '/'))

// 입력 글자 -> 후보를 물을 폴더 + 이름 앞부분
export const splitPath = (t: string, win: boolean) => {
  const i = win ? Math.max(t.lastIndexOf('/'), t.lastIndexOf('\\')) : t.lastIndexOf('/')
  return i < 0 ? { dir: '', prefix: t } : { dir: t.slice(0, i + 1), prefix: t.slice(i + 1) }
}

// 루트(`/`·`C:\`) 뒤에는 구분자를 안 붙임(이름이 이미 구분자로 끝남)
export const sepAfter = (name: string) => !/[\\/]$/.test(name)

const trimSep = (p: string, win: boolean) => p.replace(win ? /[\\/]+$/ : /\/+$/, '')
// 경로의 마지막 이름. 루트(`/`·`C:\`)는 경로 그대로
export const lastName = (p: string, win: boolean) => {
  const t = trimSep(p, win)
  return (!t || (win && /^[A-Za-z]:$/.test(t)) ? '' : t.split(win ? /[\\/]/ : '/').pop()) || p
}
// 같은 폴더인지: 끝 구분자 무시, Windows는 대소문자·구분자 종류도 무시
export const samePath = (a: string, b: string, win: boolean) => {
  const n = (p: string) => (win ? trimSep(p, win).replace(/\//g, '\\').toLowerCase() : trimSep(p, win))
  return n(a) === n(b)
}

// 새 파일 이름에 경로를 넣을 수 없음
export const badFileName = (name: string, win: boolean) => name === '.' || name === '..' || (win ? /[\\/]/ : /\//).test(name)

// Enter: worker가 폴더인지 보고 정리한 경로로. 옛 worker(DIR_SUGGEST 모름 = 502)면 확인 없이 이동. 돌려준 글자 = 입력칸에 남을 오류
export async function submitPath(text: string, win: boolean, check: (dir: string) => Promise<string>, go: (path: string) => void) {
  const target = text.trim() || (win ? '' : '/')
  try {
    go(await check(target))
  } catch (e) {
    const err = e as { status?: number; message?: string }
    if (err.status !== 502) return err.message || '이동할 수 없습니다'
    go(target)
  }
  return undefined
}
