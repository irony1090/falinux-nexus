// User-Agent 원문에서 "브라우저 · OS · 모바일 여부"만(옛 Vue presenceView.parseUserAgent). 계정 창의 로그인한 기기 줄.
// 순서가 중요: Edge·Opera는 Chrome 문구도 포함하고, Chrome은 Safari 문구도 포함한다
export const parseUserAgent = (ua: string): string => {
  if (!ua) return '알 수 없는 브라우저'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '브라우저'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''
  const mobile = /Mobi|Android|iPhone|iPod/.test(ua)
  return [browser, os, mobile ? '모바일' : ''].filter(Boolean).join(' · ')
}
