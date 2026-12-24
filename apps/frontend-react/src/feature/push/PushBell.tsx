import { Box, ButtonBase } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiBellOutline } from '@mdi/js'
import { useState } from 'react'
import { useStoreSel } from '@/common/util/useStore'
import { MdiIcon } from '@/components/MdiIcon'
import { useFootLayer } from '@/feature/desk/footFocus'
import { PushPanel } from './PushPanel'
import { pushStore } from './push.store'
import { unreadText } from './push.util'

// 아래 줄 오른쪽 알약 안 왼쪽 칸(시안 ①): 종 + 안 읽은 수(0이면 종만). 안 읽은 게 있으면 accent 바탕. 누르면 알림 패널
// 칸 모양은 부모 알약(`CornerPill`, overflow hidden)이 자른다 — 여기선 직각
export function PushBell() {
  const unread = useStoreSel(pushStore, (s) => s.unread)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  useFootLayer(!!anchor, () => setAnchor(null))
  const on = unread > 0
  return (
    <>
      <ButtonBase
        data-foot-stop=""
        data-push-bell=""
        data-push-unread={unread}
        aria-label={on ? `알림 ${unread}개 안 읽음` : '알림'}
        onClick={(e) => setAnchor(e.currentTarget.closest<HTMLElement>('[data-corner-pill]') ?? e.currentTarget)}
        sx={(t) => ({
          gap: 0.5, pl: 1.5, pr: on ? 1.5 : 1.25, fontSize: 12, fontWeight: 600,
          ...(on ? { color: t.palette.primary.main, bgcolor: alpha(t.palette.primary.main, 0.13), '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.2) } } : { '&:hover': { bgcolor: 'action.hover' } }),
        })}
      >
        <MdiIcon path={mdiBellOutline} />
        {on && (
          <Box component="span" data-push-count="">
            {unreadText(unread)}
          </Box>
        )}
      </ButtonBase>
      <PushPanel anchor={anchor} onClose={() => setAnchor(null)} />
    </>
  )
}
