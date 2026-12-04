import { useCallback, useEffect, useRef, useState } from 'react'
import { readText, type Ref } from '../api/updater.api'
import { errText } from './useUpdActions'

// 끄는 동안의 사본이 보여 줄 지금 글(사본은 요청을 하지 않음) — 카드 키별
const mirror = new Map<string, { original?: string; text: string }>()

// 열린 편집 카드(steps.json · Script) 내용 맞추기 — 서버 파일 sha가 바뀌면 고치던 것이 없을 때 다시 읽고, 있으면 stale만 켠다(덮지 않음)
// sha = 빌드 상세의 그 파일 sha(같은 탭에서 바꾸면 invalidate로 바로, 다른 곳은 다음 조회 때)
export function useLiveText({ cardKey, copy }: { cardKey: string; copy: boolean }, bundle: Ref, path: string, sha: string | undefined, onError: (msg: string) => void, onLoad?: () => void) {
  const [original, setOriginal] = useState(() => (copy ? mirror.get(cardKey)?.original : undefined))
  const [text, setText] = useState(() => (copy ? (mirror.get(cardKey)?.text ?? '') : ''))
  useEffect(() => {
    if (copy) return
    mirror.set(cardKey, { original, text })
    return () => void mirror.delete(cardKey)
  }, [cardKey, copy, original, text])
  const [stale, setStale] = useState(false)
  const loadedSha = useRef<string>(undefined)
  const dirty = original !== undefined && text !== original
  const live = useRef({ bundle, path, dirty, onError, onLoad })
  live.current = { bundle, path, dirty, onError, onLoad }

  const load = useCallback(async (s: string | undefined) => {
    const now = live.current
    try {
      const t = await readText(now.bundle, now.path)
      setOriginal(t)
      setText(t)
      loadedSha.current = s
      setStale(false)
      now.onLoad?.()
    } catch (e) {
      now.onError(errText(e, '불러오지 못했습니다'))
    }
  }, [])
  // 처음 = 파일이 없을 때의 내용(steps.json 틀) — 고친 것으로 치지 않는다
  const init = useCallback((t: string) => {
    setOriginal(t)
    setText(t)
  }, [])
  // 저장 뒤 = 보낸 글(content)이 서버 내용, s = 저장 응답의 sha(안 맞추면 invalidate 뒤 한 번 더 읽음). 저장 중에 친 글은 '수정됨'으로 남음
  const saved = useCallback((content: string, s?: string) => {
    setOriginal(content)
    loadedSha.current = s
    setStale(false)
  }, [])

  const loaded = original !== undefined
  useEffect(() => {
    if (copy || sha === undefined || !loaded || sha === loadedSha.current) return // 사본은 loadedSha가 없어 늘 '바뀜'으로 보임
    if (live.current.dirty) setStale(true)
    else void load(sha)
  }, [copy, sha, loaded, load])
  return { original, text, setText, dirty, stale, load, init, saved }
}
