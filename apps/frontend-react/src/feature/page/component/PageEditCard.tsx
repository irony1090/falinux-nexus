import { Box, ButtonBase, InputAdornment, TextField, Typography, type Theme } from '@mui/material'
import { mdiVariable } from '@mdi/js'
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { ask, CardBody, CardFooter, Empty, ErrorLine } from '@/feature/member/component/parts'
import { ENV_LIST_KEY } from '@/feature/globalEnv/globalEnvKey'
import { authStore } from '@/feature/user/store/auth.store'
import { createPage, deletePage, patchPage, type PageDoc } from '../api/page.api'
import { dropPage, invalidatePageList, putPage, usePage } from '../api/queries'
import { PAGE_NEW_KEY, pageIdOf, pageKey } from '../pageKey'
import { draftId, draftOf, draftStore, dropDraft, errorStore, setDraft, setError } from '../store/draft.store'
import {
  bodyError, changedFields, editDraft, EMPTY_FORM, SERVICE_GUIDE_SLUG, pageUrl, settleDraft, slugError, titleError, toPatch, type PageForm,
} from '../util/page.util'
import { PagePreview } from './PagePreview'

// 페이지 편집 카드(PP): 주소·제목·공개 + md 본문 | 미리보기. 고친 칸은 draft.store, 저장은 바뀐 칸만 — REF-public-page.md

// 입력칸 = 오른쪽 벽에 닿음(안쪽 끝 반원, 벽 쪽 곧게·테두리 없음)
const fieldSx = (t: Theme) => ({
  minWidth: 0,
  '& .MuiOutlinedInput-root': { fontSize: 13, height: 32, borderRadius: '999px 0 0 999px', overflow: 'hidden' },
  '& .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline': { borderRightWidth: 0 },
  '& .MuiOutlinedInput-input': { py: 0.5, fontFamily: 'inherit' },
  '& .mono .MuiOutlinedInput-input': { fontFamily: t.mono },
})

const Name = ({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) => (
  <Typography component={htmlFor ? 'label' : 'span'} {...(htmlFor && { htmlFor })} sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary' }}>
    {children}
  </Typography>
)

// [변수](GE-1(참조 방식)): 환경 변수 목록 카드를 그 자리에서 펼치고 이 카드와 같이 보이게, 다시 누르면 접음
function VarsButton({ cardKey }: { cardKey: string }) {
  const { has, folded, fold, show } = useAdminDesk()
  if (!has(ENV_LIST_KEY)) return null
  const on = !folded(ENV_LIST_KEY)
  const toggle = () => {
    fold(ENV_LIST_KEY, on)
    if (!on) show([cardKey, ENV_LIST_KEY])
  }
  return (
    <ButtonBase
      data-act="vars"
      aria-pressed={on}
      title={on ? '환경 변수 카드 접기' : '환경 변수 카드를 펼쳐 옆에 보기'}
      onClick={toggle}
      sx={(t) => ({ gap: 0.5, pl: 1.5, pr: 1.25, fontSize: 12, whiteSpace: 'nowrap', fontWeight: on ? 600 : 400, color: on ? t.palette.secondary.main : 'text.primary', bgcolor: on ? 'action.selected' : undefined, '&:hover': { bgcolor: 'action.selected' } })}
    >
      <MdiIcon path={mdiVariable} size={14} />
      변수
    </ButtonBase>
  )
}

const colHead = { flex: 'none', height: 28, display: 'flex', alignItems: 'center', px: 1.5, fontSize: 12, color: 'text.secondary', bgcolor: 'action.hover', borderBottom: 1, borderColor: 'divider' } as const

export function PageEditCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const isNew = cardKey === PAGE_NEW_KEY
  const id = isNew ? 0 : pageIdOf(cardKey)
  const { close, replace } = useAdminDesk()
  const uid = useStore(authStore).auth?.id
  const pageQuery = usePage(id, !isNew)
  const doc = isNew ? undefined : pageQuery.data
  const dkey = draftId(uid, cardKey)
  const draft = useStore(draftStore)[dkey] ?? {}
  const base: PageForm = doc ? { slug: doc.slug, title: doc.title, body: doc.body, public: doc.public } : EMPTY_FORM
  const form: PageForm = { ...base, ...draft }
  const changed = changedFields(draft, base)
  const dirty = Object.keys(changed).length > 0
  const ready = isNew || !!doc

  const [busy, setBusy] = useState(false)
  const message = useStore(errorStore)[dkey]
  const inputId = useId()

  // 지워진 대상(404) = 카드를 닫음 — 주소-5(없는 대상)
  const gone = !isNew && (pageQuery.error as CatchErrorResponse | null)?.status === 404
  useEffect(() => {
    if (!gone || copy) return
    dropDraft(dkey)
    close(cardKey)
  }, [gone, copy])

  const set = <K extends keyof PageForm>(k: K, v: PageForm[K]) => {
    setError(dkey)
    setDraft(dkey, editDraft(draftOf(dkey), base, k, v))
  }

  const slugBad = slugError(form.slug)
  const titleBad = titleError(form.title)
  const invalid = slugBad ?? titleBad ?? bodyError(form.body)
  const canSave = !copy && !busy && ready && !invalid && (isNew || dirty)

  const create = async () => {
    const sent = draftOf(dkey)
    const { public: open, ...fields } = { ...EMPTY_FORM, ...toPatch(sent) }
    let made: PageDoc = await createPage(fields)
    let failed: string | undefined
    if (open) {
      try {
        made = await patchPage(made.id, { public: true })
      } catch (err) {
        failed = (err as { message?: string }).message || '요청에 실패했습니다'
      }
    }
    await putPage(made)
    const rest = settleDraft(draftOf(dkey), sent)
    if (failed !== undefined) rest.public = true // 만들어졌지만 비공개 — 저장 안 됨으로 남겨 다시 저장하게
    const nextKey = pageKey(made.id)
    dropDraft(dkey)
    setDraft(draftId(uid, nextKey), rest)
    setError(draftId(uid, nextKey), failed && `페이지는 만들었지만 공개로 바꾸지 못했습니다: ${failed}`)
    void invalidatePageList()
    replace(PAGE_NEW_KEY, nextKey)
  }

  const update = async () => {
    const sent = draftOf(dkey)
    const saved = await patchPage(id, toPatch(changedFields(sent, base)))
    await putPage(saved)
    setDraft(dkey, settleDraft(draftOf(dkey), sent))
    void invalidatePageList()
  }

  const run = (job: () => Promise<void>) => {
    setBusy(true)
    setError(dkey)
    job()
      .catch((err) => setError(dkey, (err as { message?: string })?.message || '요청에 실패했습니다'))
      .finally(() => setBusy(false))
  }

  const save = () => {
    if (canSave) run(isNew ? create : update)
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    save()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.code !== 'KeyS') return
    e.preventDefault()
    save()
  }

  const remove = async () => {
    if (copy || !doc) return
    const lines = ['페이지를 지웁니다. 되돌릴 수 없습니다.', `${pageUrl(doc.slug)} 주소는 바로 열리지 않게 됩니다.`]
    if (!(await ask(`${doc.title} 삭제`, lines, '삭제', 'error'))) return
    run(async () => {
      await deletePage(id)
      dropDraft(dkey)
      dropPage(id) // 닫히기 전에 다시 읽어 404를 내지 않게
      void invalidatePageList()
      close(cardKey)
    })
  }

  // 닫기 = 고친 내용을 버림(확인 뒤)
  const requestClose =
    onClose &&
    (async () => {
      if (dirty && !(await ask('저장하지 않고 닫기', ['저장하지 않은 고친 내용을 버립니다.'], '버리고 닫기'))) return
      dropDraft(dkey)
      onClose()
    })

  // 새 페이지의 빈 칸은 빨갛게 하지 않음
  const slugShown = !!form.slug && !!slugBad
  const titleShown = !!form.title && !!titleBad
  const emptyNew = isNew && (!form.slug.trim() || !form.title.trim())
  const note = slugShown ? slugBad : titleShown ? titleBad : emptyNew ? '주소와 제목을 넣으면 저장할 수 있습니다' : (invalid ?? '저장하면 바로 바뀝니다(이전 내용은 남지 않음)')

  return (
    <AdminFrame cardKey={cardKey} title={isNew ? '새 페이지' : (doc?.slug ?? `#${id}`)} sub="페이지" actions={<VarsButton cardKey={cardKey} />} onClose={requestClose}>
      <Box onKeyDown={onKeyDown} sx={{ height: '100%' }}>
        <CardBody
          onPick={onPick}
          form={onSubmit}
          top={
            ready && (
              <Box sx={{ flex: 'none', borderBottom: 1, borderColor: 'divider' }}>
                {form.slug.trim() === SERVICE_GUIDE_SLUG && (
                  <Box data-guide-note="" sx={{ px: 1.5, py: 0.75, fontSize: 12, color: 'primary.main', bgcolor: 'action.selected', borderBottom: 1, borderColor: 'divider' }}>
                    서비스 안내 주소입니다 — 공개면 새로 여는 터미널에 <Box component="span" sx={(t) => ({ fontFamily: t.mono })}>NEXUS_SERVICE_GUIDE</Box>로 이 주소가 들어갑니다. 기능별 안내 페이지는 여기에 링크해 두세요
                  </Box>
                )}
                <Box sx={{ display: 'grid', gridTemplateColumns: '52px minmax(0, 1fr)', alignItems: 'center', columnGap: 1, rowGap: 1, pl: 1.5, py: 1.25 }}>
                  <Name htmlFor={`${inputId}slug`}>주소</Name>
                  <TextField
                    id={`${inputId}slug`}
                    size="small"
                    fullWidth
                    autoComplete="off"
                    value={form.slug}
                    error={slugShown}
                    onChange={(e) => set('slug', e.target.value)}
                    sx={fieldSx}
                    slotProps={{
                      htmlInput: { maxLength: 64, spellCheck: false, autoCapitalize: 'none' },
                      input: {
                        className: 'mono',
                        sx: { pl: 0 },
                        startAdornment: (
                          <InputAdornment position="start" sx={(t) => ({ alignSelf: 'stretch', height: 'auto', maxHeight: 'none', pl: 1.75, pr: 1.25, mr: 1.25, bgcolor: t.palette.action.hover, '& p': { fontFamily: t.mono, fontSize: 13 } })}>
                            <Typography>/page/</Typography>
                          </InputAdornment>
                        ),
                      },
                    }}
                  />
                  <Name htmlFor={`${inputId}title`}>제목</Name>
                  <TextField id={`${inputId}title`} size="small" fullWidth autoComplete="off" value={form.title} error={titleShown} onChange={(e) => set('title', e.target.value)} sx={fieldSx} />
                  <Name>공개</Name>
                  <CtGroup edge="r" role="group" aria-label="공개 여부" sx={{ justifySelf: 'end', height: 30, '& > *': { width: 96 } }}>
                    <CtSeg data-act="public-on" aria-pressed={form.public} tone={form.public ? 'primary' : 'plain'} onClick={() => set('public', true)}>
                      공개
                    </CtSeg>
                    <CtSeg data-act="public-off" aria-pressed={!form.public} tone={form.public ? 'plain' : 'primary'} onClick={() => set('public', false)}>
                      비공개
                    </CtSeg>
                  </CtGroup>
                </Box>
                {message && <ErrorLine sx={{ mx: 1.5, mb: 1 }}>{message}</ErrorLine>}
              </Box>
            )
          }
          footer={
            ready && (
              <CardFooter
                note={
                  <>
                    <Box component="span" sx={slugShown || titleShown ? { color: 'error.main' } : undefined}>
                      {note}
                    </Box>
                    {dirty && (
                      <Box component="span" data-dirty="" sx={{ ml: 1, fontWeight: 600, color: 'warning.main', whiteSpace: 'nowrap' }}>
                        저장 안 됨
                      </Box>
                    )}
                  </>
                }
              >
                {doc ? (
                  // onClick이 있어야 CtSeg가 누를 수 있는 칸(a)으로 그림
                  <CtSeg big data-act="view" {...{ component: 'a', href: pageUrl(doc.slug), target: '_blank', rel: 'noopener' }} onClick={() => {}} sx={{ textDecoration: 'none' }}>
                    보기
                  </CtSeg>
                ) : (
                  <CtSeg big data-act="view" disabled onClick={() => {}}>
                    보기
                  </CtSeg>
                )}
                <CtSeg big tone="error" data-act="delete" disabled={busy || !doc} onClick={() => void remove()}>
                  삭제
                </CtSeg>
                <CtSeg big tone="primary" type="submit" data-act="save" disabled={!canSave}>
                  저장
                </CtSeg>
              </CardFooter>
            )
          }
        >
          {!ready && pageQuery.isError && <Empty>{(pageQuery.error as { message?: string }).message || '페이지를 불러오지 못했습니다'}</Empty>}
          {!ready && pageQuery.isPending && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
          {ready && (
            <Box sx={{ height: '100%', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: 'minmax(0, 1fr)', overflow: 'hidden' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, borderRight: 1, borderColor: 'divider' }}>
                <Box sx={colHead}>md</Box>
                <Box
                  component="textarea"
                  aria-label="본문 md"
                  data-board-scroll=""
                  spellCheck={false}
                  value={form.body}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('body', e.target.value)}
                  sx={(t) => ({ flex: 1, minHeight: 0, width: '100%', boxSizing: 'border-box', m: 0, px: 1.5, py: 1.25, border: 0, outline: 0, resize: 'none', bgcolor: 'transparent', color: 'text.primary', fontFamily: t.mono, fontSize: 12, lineHeight: 1.6 })}
                />
              </Box>
              <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
                <Box sx={colHead}>미리보기</Box>
                <PagePreview body={form.body} copy={copy} />
              </Box>
            </Box>
          )}
        </CardBody>
      </Box>
    </AdminFrame>
  )
}
