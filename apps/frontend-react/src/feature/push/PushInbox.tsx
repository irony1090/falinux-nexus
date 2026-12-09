import { Box, ButtonBase, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiClose } from '@mdi/js'
import { useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useNavigate } from 'react-router'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { ask, Empty, ErrorLine } from '@/feature/member/component/parts'
import { useAuth } from '@/feature/user/store/useAuth'
import { cut, errText } from './pushParts'
import { clearInbox, loadMoreInbox, markRead, pushStore, removeInbox, type InboxItem } from './push.store'
import { inboxTime, isAppLink } from './push.util'

// 받은 알림 목록(시안 ①, vault REF-web-push.md "화면 시안"): 행 = 왼쪽 벽 시각 + 제목·본문·보낸 사람 + 오른쪽 벽 지우기

// 머리 줄(PC)·아래 줄(폰)에 놓는 묶음 — 모두 읽음 · 비우기(확인 창)
export function InboxActions({ onError }: { onError(msg: string): void }) {
  const { inbox, unread } = useStore(pushStore)
  const readAll = () => void markRead().catch((e) => onError(errText(e, '읽음으로 바꾸지 못했습니다')))
  const clear = async () => {
    if (!(await ask('알림 비우기', [`받은 알림 ${inbox.length}개를 모두 지웁니다.`, '되돌릴 수 없습니다.'], '비우기', 'error'))) return
    try {
      await clearInbox()
    } catch (e) {
      onError(errText(e, '알림을 비우지 못했습니다'))
    }
  }
  return (
    <CtGroup edge="r" sx={{ height: 'auto' }}>
      <CtSeg data-act="inbox-read-all" disabled={unread === 0} onClick={readAll}>
        모두 읽음
      </CtSeg>
      <CtSeg data-act="inbox-clear" disabled={inbox.length === 0} onClick={() => void clear()}>
        비우기
      </CtSeg>
    </CtGroup>
  )
}

export function PushInbox({ onClose, error, onError }: { onClose(): void; error: string; onError(msg: string): void }) {
  const { inbox, more, loading } = useStore(pushStore)
  const { auth } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set()) // 펼친 행
  const now = Date.now()

  const read = (it: InboxItem) => {
    if (it.readAt == null) void markRead([it.id]).catch((e) => onError(errText(e, '읽음으로 바꾸지 못했습니다')))
  }
  const toggle = (it: InboxItem) => {
    read(it)
    setOpen((s) => {
      const next = new Set(s)
      if (!next.delete(it.id)) next.add(it.id)
      return next
    })
  }
  const go = (it: InboxItem) => {
    read(it)
    if (!isAppLink(it.link)) return
    navigate(it.link)
    onClose()
  }
  const remove = (it: InboxItem) => void removeInbox(it.id).catch((e) => onError(errText(e, '알림을 지우지 못했습니다')))

  return (
    <Box data-push-inbox="">
      {error && <ErrorLine sx={{ m: 1 }}>{error}</ErrorLine>}
      {loading && !inbox.length && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
      {!loading && !inbox.length && <Empty>받은 알림이 없습니다</Empty>}
      {inbox.map((it) => (
        <InboxRow key={it.id} it={it} now={now} me={auth?.nickname} expanded={open.has(it.id)} onToggle={() => toggle(it)} onGo={() => go(it)} onRemove={() => remove(it)} />
      ))}
      <Box sx={{ display: 'flex', alignItems: 'stretch', minHeight: 32 }}>
        <Typography sx={{ flex: 1, minWidth: 0, alignSelf: 'center', px: 1.5, py: 0.75, fontSize: 11, color: 'text.secondary' }}>7일 지난 알림은 자동으로 지워집니다</Typography>
        {more && (
          <CtGroup edge="r" sx={{ height: 'auto' }}>
            <CtSeg data-act="inbox-more" disabled={loading} onClick={() => void loadMoreInbox()}>
              더 보기
            </CtSeg>
          </CtGroup>
        )}
      </Box>
    </Box>
  )
}

const clamp = (lines: number | 'none') =>
  lines === 'none' ? { whiteSpace: 'pre-wrap' } : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, overflow: 'hidden', whiteSpace: 'pre-wrap' }

function InboxRow({ it, now, me, expanded, onToggle, onGo, onRemove }: { it: InboxItem; now: number; me?: string; expanded: boolean; onToggle(): void; onGo(): void; onRemove(): void }) {
  const unread = it.readAt == null
  const sender = me && it.senderName === me ? '나' : it.senderName
  const link = isAppLink(it.link)
  const key = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    onToggle()
  }
  const open = (e: MouseEvent) => {
    e.stopPropagation()
    onGo()
  }
  return (
    <Box
      data-push-item={it.id}
      data-unread={unread ? '' : undefined}
      sx={(t) => ({ display: 'flex', alignItems: 'flex-start', gap: 1, borderBottom: `1px solid ${t.palette.action.hover}`, bgcolor: unread ? alpha(t.palette.primary.main, 0.08) : undefined })}
    >
      <CtGroup edge="l" size="sm" sx={{ mt: 1 }}>
        <CtSeg tone={unread ? 'accent' : 'txt'} data-push-time="" sx={unread ? undefined : { color: 'text.secondary' }}>
          {inboxTime(it.createdAt, now)}
        </CtSeg>
      </CtGroup>
      <Box
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggle}
        onKeyDown={key}
        sx={{ flex: 1, minWidth: 0, py: 1, cursor: 'pointer', textAlign: 'left', '&:focus-visible': { outline: 'none', bgcolor: 'action.hover' } }}
      >
        <Box data-push-title="" sx={{ ...(expanded ? { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } : cut), fontSize: 13, fontWeight: unread ? 700 : 500 }}>
          {it.title}
        </Box>
        {it.body && (
          <Box data-push-text="" sx={{ mt: 0.25, fontSize: 12, lineHeight: 1.5, color: 'text.secondary', overflowWrap: 'anywhere', ...clamp(expanded ? 'none' : 2) }}>
            {it.body}
          </Box>
        )}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25, minWidth: 0, fontSize: 11, color: 'text.secondary' }}>
          <Box component="span" data-push-sender="" sx={{ ...cut, minWidth: 0 }}>
            {sender}
          </Box>
          {link && (
            <>
              <span aria-hidden>·</span>
              <ButtonBase data-act="inbox-open" onClick={open} sx={(t) => ({ flex: 'none', font: 'inherit', color: t.palette.primary.main, textDecoration: 'underline' })}>
                열기
              </ButtonBase>
            </>
          )}
        </Box>
      </Box>
      <CtGroup edge="r" size="sm" sx={{ mt: 1 }}>
        <CtSeg data-act="inbox-del" aria-label="알림 지우기" onClick={onRemove} sx={{ minWidth: 28 }}>
          <MdiIcon path={mdiClose} size={13} />
        </CtSeg>
      </CtGroup>
    </Box>
  )
}
