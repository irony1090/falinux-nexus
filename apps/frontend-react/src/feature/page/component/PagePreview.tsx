import { Box, Typography, type Theme } from '@mui/material'
import { useEffect, useState, type MouseEvent } from 'react'
import { ErrorLine } from '@/feature/member/component/parts'
import { usePagePreview } from '../api/queries'
import { bodyError } from '../util/page.util'

const DELAY = 400 // 입력이 멈추고 이만큼 뒤에 서버 렌더 요청

// 읽는 화면(sitePage.go 템플릿)을 카드 크기로 줄인 모양
const mdSx = (t: Theme) => ({
  px: 2, py: 0.75, fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere', userSelect: 'text',
  '& h1': { fontSize: 19, lineHeight: 1.3, m: '6px 0' },
  '& h2': { fontSize: 15, m: '12px 0 6px', pb: '3px', borderBottom: `1px solid ${t.palette.divider}` },
  '& h3, & h4, & h5, & h6': { fontSize: 14, m: '10px 0 4px' },
  '& p, & ul, & ol, & table, & pre, & blockquote': { m: '0 0 8px' },
  '& ul, & ol': { pl: '20px' },
  '& a': { color: t.palette.primary.main },
  '& code': { fontFamily: t.mono, fontSize: 12, bgcolor: t.palette.action.hover, p: '1px 4px', borderRadius: '4px' },
  '& pre': { bgcolor: t.palette.action.hover, border: `1px solid ${t.palette.divider}`, borderRadius: '6px', p: '8px 10px', fontSize: 11, lineHeight: 1.5, overflowX: 'auto' },
  '& pre code': { bgcolor: 'transparent', p: 0, fontSize: 'inherit' },
  '& table': { borderCollapse: 'collapse', fontSize: 12, display: 'block', overflowX: 'auto' },
  '& th, & td': { border: `1px solid ${t.palette.divider}`, p: '3px 8px', textAlign: 'left' },
  '& th': { bgcolor: t.palette.action.hover },
  '& blockquote': { p: '0 12px', color: t.palette.text.secondary, borderLeft: `3px solid ${t.palette.divider}` },
  '& img': { maxWidth: '100%' },
  '& hr': { border: 0, borderTop: `1px solid ${t.palette.divider}`, m: '12px 0' },
})

// 미리보기 안 링크는 새 창으로만(같은 창이면 관리 탁자를 벗어남). '#...'·상대 주소는 무시
const openOutside = (e: MouseEvent) => {
  const a = e.target instanceof Element ? e.target.closest('a[href]') : null
  if (!a) return
  e.preventDefault()
  const href = a.getAttribute('href') ?? ''
  if (/^(https?:|mailto:|\/)/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer')
}

const Note = ({ children }: { children: string }) => <Typography sx={{ px: 2, py: 1.5, fontSize: 12, color: 'text.secondary' }}>{children}</Typography>

export function PagePreview({ body, copy }: { body: string; copy: boolean }) {
  const [late, setLate] = useState(body)
  useEffect(() => {
    const h = setTimeout(() => setLate(body), DELAY)
    return () => clearTimeout(h)
  }, [body])
  const over = bodyError(late)
  const preview = usePagePreview(late, !copy && !!late && !over)
  // html = 서버가 안전 모드로 그림(원시 HTML·javascript: 링크 빠짐)
  const html = preview.data?.html
  return (
    <Box data-board-scroll="" data-preview="" sx={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }}>
      {over ? (
        <Note>{over}</Note>
      ) : !late ? (
        <Note>본문을 쓰면 여기에 보입니다</Note>
      ) : (
        <>
          {preview.isError && <ErrorLine sx={{ m: 1 }}>{(preview.error as { message?: string }).message || '미리보기를 만들지 못했습니다'}</ErrorLine>}
          {html !== undefined && <Box onClick={openOutside} sx={mdSx} dangerouslySetInnerHTML={{ __html: html }} />}
        </>
      )}
    </Box>
  )
}
