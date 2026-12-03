// worker OS 표시 — 백엔드는 빈 값을 linux로 정규화해 보냄(WW5(OS 표시))
const OS_NAMES: Record<string, string> = { linux: 'Linux', windows: 'Windows', darwin: 'macOS' }
export const osName = (os: string) => OS_NAMES[os] ?? os
