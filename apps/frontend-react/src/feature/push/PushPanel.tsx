import { Box, Drawer, Popover, useMediaQuery, type Theme } from '@mui/material'
import { useEffect, useState } from 'react'
import { useStoreSel } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { useAuth } from '@/feature/user/store/useAuth'
import { InboxActions, PushInbox } from './PushInbox'
import { PushSend } from './PushSend'
import { PushSettings } from './PushSettings'
import { loadInbox, pushStore } from './push.store'

// 알림 패널(시안 ①): PC = 알림 칸 위에 붙는 400px 팝업, 폰 = 아래에서 올라오는 시트. 탭 = 받은 알림 · 설정 · 보내기(회원만)

type Tab = 'inbox' | 'settings' | 'send'
const stop = (e: { stopPropagation(): void }) => e.stopPropagation() // 패널 안 키가 탁자 단축키로 새지 않게(창 capture 길게 누르기는 종이의 role=dialog로 막음 — CameraTools skipKey)

// anchor = 팝업이 붙을 알약(없으면 닫힘)
export function PushPanel({ anchor, onClose }: { anchor: HTMLElement | null; onClose(): void }) {
  const phone = useMediaQuery((t: Theme) => t.breakpoints.down('sm'))
  const open = !!anchor
  if (phone) {
    return (
      <Drawer
        data-foot-layer=""
        anchor="bottom"
        open={open}
        onClose={onClose}
        onKeyDown={stop}
        slotProps={{ paper: { role: 'dialog', 'aria-label': '알림', sx: { display: 'flex', flexDirection: 'column', maxHeight: '75%', borderRadius: '14px 14px 0 0', overflow: 'hidden', pb: 'env(safe-area-inset-bottom)' } } }}
      >
        <PanelBody phone onClose={onClose} />
      </Drawer>
    )
  }
  // 높이 고정: Popover는 열 때 한 번만 위치를 정해서, 내용이 뒤에 늘면 아래로 자라 화면 밖으로 나감(12-09 headless)
  return (
    <Popover
      data-foot-layer=""
      open={open}
      anchorEl={anchor}
      onClose={onClose}
      onKeyDown={stop}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
      transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      slotProps={{ paper: { role: 'dialog', 'aria-label': '알림', sx: { display: 'flex', flexDirection: 'column', width: 'min(400px, calc(100vw - 16px))', height: 'min(560px, 70vh)', overflow: 'hidden', mt: -0.5 } } }}
    >
      <PanelBody onClose={onClose} />
    </Popover>
  )
}

function PanelBody({ phone, onClose }: { phone?: boolean; onClose(): void }) {
  const { guest } = useAuth()
  const unread = useStoreSel(pushStore, (s) => s.unread)
  const [tab, setTab] = useState<Tab>('inbox')
  const [seen, setSeen] = useState<ReadonlySet<Tab>>(new Set<Tab>(['inbox'])) // 한 번 연 탭은 계속 둠(방금 만든 송신 키가 탭을 옮겨도 남게)
  const [inboxErr, setInboxErr] = useState('')
  const go = (t: Tab) => {
    setTab(t)
    setSeen((s) => (s.has(t) ? s : new Set(s).add(t)))
  }
  useEffect(() => void loadInbox(), [])

  const tabs: [Tab, string][] = [
    ['inbox', unread > 0 ? `받은 알림 ${unread}` : '받은 알림'],
    ['settings', '설정'],
    ...(guest ? [] : [['send', '보내기'] as [Tab, string]]),
  ]
  const show = (t: Tab) => ({ display: tab === t ? 'block' : 'none' })

  return (
    <Box
      data-push-panel=""
      sx={{
        display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0,
        // 키보드 포커스: 파란 탭·스위치 위에서도 보이게 진한 선 + 안쪽 흰 선(묶음이 바깥을 잘라 안쪽에 그림)
        '&& :focus-visible': { outline: '2px solid', outlineColor: 'text.primary', outlineOffset: '-2px', boxShadow: (t) => `inset 0 0 0 3px ${t.palette.background.paper}` },
        '&& [role="switch"]:focus-visible': { outlineOffset: '2px', boxShadow: 'none' },
      }}
    >
      <Box sx={{ flex: 'none', display: 'flex', alignItems: 'stretch', height: 36, borderBottom: 1, borderColor: 'divider' }}>
        <CtGroup edge="l" role="tablist" aria-label="알림 탭" sx={{ height: 'auto', minWidth: 0 }}>
          {tabs.map(([key, text]) => (
            <CtSeg key={key} role="tab" data-push-tab={key} aria-selected={tab === key} tone={tab === key ? 'primary' : 'plain'} onClick={() => go(key)}>
              {text}
            </CtSeg>
          ))}
        </CtGroup>
        <Box sx={{ flex: 1 }} />
        {phone ? (
          <CtGroup edge="r" sx={{ height: 'auto' }}>
            <CtSeg data-act="push-close" onClick={onClose}>
              닫기
            </CtSeg>
          </CtGroup>
        ) : (
          tab === 'inbox' && <InboxActions onError={setInboxErr} />
        )}
      </Box>
      {phone && tab === 'inbox' && (
        <Box sx={{ flex: 'none', display: 'flex', justifyContent: 'flex-end', height: 28, borderBottom: 1, borderColor: 'divider' }}>
          <InboxActions onError={setInboxErr} />
        </Box>
      )}
      <Box data-push-body="" sx={{ flex: 1, minHeight: 200, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain' }}>
        <Box sx={show('inbox')}>
          <PushInbox onClose={onClose} error={inboxErr} onError={setInboxErr} />
        </Box>
        {seen.has('settings') && (
          <Box sx={show('settings')}>
            <PushSettings />
          </Box>
        )}
        {!guest && seen.has('send') && (
          <Box sx={show('send')}>
            <PushSend />
          </Box>
        )}
      </Box>
    </Box>
  )
}
