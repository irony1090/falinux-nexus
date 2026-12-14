import { Box, ButtonBase, InputAdornment, TextField, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiChevronLeft, mdiChevronRight, mdiMagnify, mdiPlus } from '@mdi/js'
import { useEffect, useRef, useState } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { CardBody, Empty, ErrorLine, inputSx, Row, Tag } from '@/feature/member/component/parts'
import { SIZES } from '@/feature/member/util/list.util'
import { pageNumbers } from '@/feature/member/util/member.util'
import { usePageList } from '../api/queries'
import { usePageListState } from '../hook/usePageListState'
import { PAGE_LIST_KEY, PAGE_NEW_KEY, pageKey } from '../pageKey'
import { PAGE_FILTERS, SERVICE_GUIDE_SLUG, pageUrl, savedText } from '../util/page.util'

const Q_DELAY = 500 // 검색어는 입력이 멈추고 이만큼 뒤에 보냄

// 페이지 목록 카드(PP, AL(관리자 탁자 목록 셋)): 검색·필터·줄 수·쪽. 줄을 누르면 편집 카드 — REF-public-page.md
export function PageListCard({ cardKey, copy, onPick, folded, onFold }: AdminCardProps) {
  const { open } = useAdminDesk()
  // 머리 띠 개수·접힘 요약 = 검색과 무관한 전체
  const counts = usePageList({ size: 1 }).data?.counts

  return (
    <AdminFrame
      cardKey={cardKey}
      title="페이지"
      sub={counts ? String(counts.all ?? 0) : undefined}
      folded={folded}
      onFold={onFold}
      summary={counts ? `공개 ${counts.public ?? 0} · 비공개 ${counts.private ?? 0}` : '불러오는 중…'}
      actions={
        <ButtonBase
          data-act="add"
          aria-label="새 페이지"
          title="새 페이지"
          onClick={() => open(PAGE_NEW_KEY, PAGE_LIST_KEY)}
          sx={(t) => ({ gap: 0.5, pl: 1.5, pr: 1.25, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', bgcolor: t.palette.primary.main, color: t.palette.primary.contrastText, '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.85) } })}
        >
          <MdiIcon path={mdiPlus} size={14} />
          페이지
        </ButtonBase>
      }
    >
      <PageListBody copy={copy} onPick={onPick} />
    </AdminFrame>
  )
}

function PageListBody({ copy, onPick }: { copy: boolean; onPick(): void }) {
  const { has, open } = useAdminDesk()
  const [s, patch] = usePageListState()
  const list = usePageList({ q: s.q, f: s.filter, page: s.page, size: s.size })
  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / s.size))

  // 서버가 범위 안으로 당긴 쪽을 따름(지우고 나서 끝 쪽이 사라진 경우). 앞 결과를 보여주는 동안의 값은 안 봄
  useEffect(() => {
    if (!copy && list.data && !list.isPlaceholderData && list.data.page !== s.page) patch({ page: list.data.page })
  }, [list.data?.page, list.isPlaceholderData])

  // 검색 입력 — 칸은 바로, 서버 요청은 멈춘 뒤
  const [text, setText] = useState(s.q)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onSearch = (v: string) => {
    setText(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => v.trim() !== s.q && patch({ q: v.trim(), page: 1 }), Q_DELAY)
  }

  const range = total ? `${(s.page - 1) * s.size + 1}–${Math.min(s.page * s.size, total)} / ${total}` : '0건'
  const goPage = (p: number) => patch({ page: Math.max(1, Math.min(pages, p)) })

  return (
    <CardBody
      onPick={onPick}
      top={
        <Box sx={{ flex: 'none', borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ px: 1.25, pt: 1.25 }}>
            <TextField
              type="search"
              size="small"
              fullWidth
              autoComplete="off"
              value={text}
              placeholder="주소·제목 검색"
              onChange={(e) => onSearch(e.target.value)}
              sx={inputSx}
              slotProps={{ htmlInput: { 'aria-label': '검색' }, input: { startAdornment: <InputAdornment position="start"><MdiIcon path={mdiMagnify} /></InputAdornment> } }}
            />
          </Box>
          <Box data-board-scroll="" sx={{ display: 'flex', mt: 1, overflowX: 'auto', scrollbarWidth: 'none' }}>
            <CtGroup edge="l" role="group" aria-label="필터">
              {PAGE_FILTERS.map(([key, label]) => (
                <CtSeg key={key} data-act="filter" data-filter={key} aria-pressed={s.filter === key} tone={s.filter === key ? 'primary' : 'plain'} onClick={() => patch({ filter: key, page: 1 })}>
                  {label} <Box component="span" sx={{ opacity: 0.8 }}>{list.data?.counts[key] ?? 0}</Box>
                </CtSeg>
              ))}
            </CtGroup>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, my: 1, fontSize: 12, color: 'text.secondary' }}>
            <Box component="span" data-range="" sx={{ flex: 1, minWidth: 0, pl: 1.5 }}>
              {range}
            </Box>
            <span>한 페이지</span>
            <CtGroup edge="r" size="sm" role="group" aria-label="한 페이지 줄 수">
              {SIZES.map((n) => (
                <CtSeg key={n} data-act="size" data-size={n} aria-pressed={s.size === n} tone={s.size === n ? 'primary' : 'plain'} onClick={() => patch({ size: n, page: 1 })}>
                  {n}
                </CtSeg>
              ))}
            </CtGroup>
          </Box>
        </Box>
      }
      footer={
        <Box sx={{ flex: 'none', borderTop: 1, borderColor: 'divider' }}>
          <Typography sx={{ px: 1.5, py: 0.75, fontSize: 11, color: 'text.secondary' }}>공개 = 로그인 없이 누구나 · 비공개 = 관리자만(초안)</Typography>
          <Box component="nav" aria-label="페이지" sx={{ display: 'flex', justifyContent: 'flex-end', height: 37, borderTop: 1, borderColor: 'divider' }}>
            <CtGroup edge="r" sx={{ height: 36, '& > *': { minWidth: 32 } }}>
              <CtSeg data-act="prev" aria-label="이전 페이지" disabled={s.page <= 1} onClick={() => goPage(s.page - 1)}>
                <MdiIcon path={mdiChevronLeft} size={18} />
              </CtSeg>
              {pageNumbers(s.page, pages).map((p, i) =>
                p === null ? (
                  <CtSeg key={`gap${i}`} aria-hidden="true">
                    …
                  </CtSeg>
                ) : (
                  <CtSeg key={p} data-act="page" data-page={p} aria-current={p === s.page ? 'page' : undefined} tone={p === s.page ? 'primary' : 'plain'} onClick={() => goPage(p)}>
                    {p}
                  </CtSeg>
                ),
              )}
              <CtSeg data-act="next" aria-label="다음 페이지" disabled={s.page >= pages} onClick={() => goPage(s.page + 1)}>
                <MdiIcon path={mdiChevronRight} size={18} />
              </CtSeg>
            </CtGroup>
          </Box>
        </Box>
      }
    >
      {list.isError && !list.data && <ErrorLine sx={{ m: 1.5 }}>{(list.error as { message?: string }).message || '목록을 불러오지 못했습니다'}</ErrorLine>}
      {items.map((p) => (
        <Row
          key={p.id}
          rowKey={pageKey(p.id)}
          opened={has(pageKey(p.id))}
          onClick={() => open(pageKey(p.id), PAGE_LIST_KEY)}
          main={p.title}
          sub={
            <>
              <Box component="span" sx={(t) => ({ fontFamily: t.mono })}>
                {pageUrl(p.slug)}
              </Box>
              {` · ${savedText(p.updatedAt)} 저장`}
            </>
          }
          tags={
            <>
              {p.slug === SERVICE_GUIDE_SLUG && <Tag tone="primary">서비스 안내</Tag>}
              {!p.public && <Tag tone="dim">비공개</Tag>}
            </>
          }
        />
      ))}
      {!list.isPending && !list.isError && !items.length && <Empty>{s.q || s.filter !== 'all' ? '조건에 맞는 항목이 없습니다' : '아직 만든 페이지가 없습니다'}</Empty>}
      {list.isPending && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
    </CardBody>
  )
}
