import { Box, Dialog, DialogTitle, Slide, TextField, useMediaQuery, useTheme } from '@mui/material'
import { mdiAccountPlusOutline, mdiClose } from '@mdi/js'
import { useEffect, useRef, useState } from 'react'
import { confirmDialog } from '@/common/dialog/dialog'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import type { Zone } from '../api/desk.api'
import { deleteZone, patchZone } from '../api/zone.api'
import { deskStore, notify } from '../store/desk.store'
import { peopleKey, ZONE_NAME_MAX } from './zoneSettings'
import { errText, useInvites, useRun, useZoneView } from './zoneSettingsHooks'
import { InviteSection } from './ZoneSettingsInvites'
import { GuestSection, PeopleSection } from './ZoneSettingsPeople'
import { Note, pillField, Section } from './ZoneSettingsUi'
import { closeZoneSettings, zoneUiStore } from './zoneUi.store'

const APPEAR_MS = 5000 // 방금 그린 구역이 다시 읽기로 스토어에 올 때까지 기다리는 한도

// 구역 설정 창(F5-4(구역 설정 창)) — 여는 구역 = zoneUiStore.settings, Table이 한 번 얹음
export function ZoneSettings() {
  const { settings } = useStore(zoneUiStore)
  useEffect(() => () => closeZoneSettings(), []) // 탁자 화면을 떠나면 닫음
  return settings ? <ZoneGate key={settings.id} id={settings.id} fresh={settings.fresh} /> : null
}

// 주인에게만(members가 옴). 재발 방지: 방금 만든 구역은 아직 스토어에 없을 수 있어, "보였다가 없어짐"만 바로 닫는다
function ZoneGate({ id, fresh }: { id: number; fresh: boolean }) {
  const zone = useStore(deskStore).zones.find((z) => z.id === id)
  const usable = !!zone?.members
  const seen = useRef(false)
  useEffect(() => {
    if (usable) return void (seen.current = true)
    if (seen.current) return closeZoneSettings()
    const t = setTimeout(closeZoneSettings, APPEAR_MS)
    return () => clearTimeout(t)
  }, [usable])
  return zone?.members ? <ZoneDialog stored={zone} fresh={fresh} /> : null
}

function ZoneDialog({ stored, fresh }: { stored: Zone; fresh: boolean }) {
  const [zone, apply] = useZoneView(stored)
  const members = zone.members ?? []
  const phone = useMediaQuery(useTheme().breakpoints.down('sm'), { noSsr: true })
  const invites = useInvites(zone.id, peopleKey(members))
  const name = useZoneName(zone, apply)
  const remove = useRun()

  const close = () => {
    name.commit()
    closeZoneSettings()
  }
  const destroy = () =>
    void remove.run(async () => {
      const ok = await confirmDialog([`구역 "${zone.name || '이름 없음'}"을(를) 지울까요?`, '카드는 남고 공유만 풀립니다. 사람 목록과 초대 링크는 없어집니다.'], {
        title: '구역 지우기',
        ok: '지우기',
        danger: true,
      })
      if (!ok) return
      await deleteZone(zone.id)
      closeZoneSettings()
    })

  return (
    <Dialog
      open
      onClose={close}
      onKeyDown={(e) => e.stopPropagation()} // 탁자 단축키로 새지 않게
      data-dialog="zone-settings"
      maxWidth={false}
      slots={phone ? { transition: Slide } : undefined}
      slotProps={{
        transition: phone ? ({ direction: 'up' } as object) : undefined,
        paper: {
          sx: phone
            ? { m: 0, width: '100%', maxWidth: '100%', maxHeight: '85%', borderRadius: '16px 16px 0 0', overflow: 'hidden' }
            : { width: 480, maxWidth: 'calc(100% - 32px)', m: 2, maxHeight: 'calc(100% - 32px)', overflow: 'hidden' },
        },
      }}
      sx={phone ? { '& .MuiDialog-container': { alignItems: 'flex-end' } } : undefined}
    >
      <DialogTitle component="div" sx={{ flex: 'none', display: 'flex', alignItems: 'center', height: 44, p: 0, borderBottom: 1, borderColor: 'divider', fontSize: 14, fontWeight: 700 }}>
        <Box component="span" sx={(t) => ({ flex: 1, display: 'flex', alignItems: 'center', gap: 1, pl: 2, color: t.color.share })}>
          <MdiIcon path={mdiAccountPlusOutline} size={18} />
          구역 설정
        </Box>
        <CtGroup edge="r" sx={{ height: '100%' }}>
          <CtSeg aria-label="닫기" title="닫기" data-dialog-btn="close" onClick={close} sx={{ minWidth: 44 }}>
            <MdiIcon path={mdiClose} size={18} />
          </CtSeg>
        </CtGroup>
      </DialogTitle>

      <Box sx={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain' }}>
        <Section title="이름">
          <TextField
            size="small"
            fullWidth
            autoFocus={fresh}
            autoComplete="off"
            value={name.value}
            onFocus={fresh ? (e) => e.target.select() : undefined}
            onChange={(e) => name.edit(e.target.value)}
            onBlur={name.commit}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              name.commit()
            }}
            sx={pillField}
            slotProps={{ htmlInput: { 'data-zs': 'name', 'aria-label': '구역 이름', maxLength: ZONE_NAME_MAX } }}
          />
          {name.error && (
            <Note error data-zs-error="name">
              {name.error}
            </Note>
          )}
        </Section>
        <PeopleSection zoneId={zone.id} members={members} apply={apply} />
        <InviteSection zoneId={zone.id} invites={invites} />
        <GuestSection zoneId={zone.id} members={members} invites={invites.list} now={invites.now} apply={apply} />
        {remove.error && (
          <Box sx={{ px: 2, pb: 1 }}>
            <Note error>{remove.error}</Note>
          </Box>
        )}
      </Box>

      <Box sx={{ flex: 'none', display: 'flex', alignItems: 'flex-end', gap: 1, pl: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0, minHeight: 40, display: 'flex', alignItems: 'center', fontSize: 12, color: 'text.secondary', wordBreak: 'keep-all' }}>카드는 남고 공유만 풀립니다 →</Box>
        <CtGroup edge="r" size="lg" sx={{ mt: 1 }}>
          <CtSeg big tone="error" data-zs="delete" disabled={remove.busy} onClick={destroy}>
            구역 지우기
          </CtSeg>
          <CtSeg big tone="primary" data-dialog-btn="ok" onClick={close}>
            닫기
          </CtSeg>
        </CtGroup>
      </Box>
    </Dialog>
  )
}

// 이름 칸: draft = null이면 서버 값을 그대로 보임. 바깥 누름·Enter·창 닫기 = 저장, 빈 값 = 되돌림, 같은 값 = 안 보냄
function useZoneName(zone: Zone, apply: (patch: Partial<Zone>) => void) {
  const [draft, setDraft] = useState<string | null>(null)
  const sending = useRef<string | null>(null) // 누름(blur)과 닫기가 겹쳐 두 번 보내지 않게
  const [error, setError] = useState('')
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])

  const commit = () => {
    if (draft === null) return
    const next = draft.trim()
    if (!next || next === (sending.current ?? zone.name)) {
      if (sending.current === null) setDraft(null)
      return
    }
    sending.current = next
    setError('')
    patchZone(zone.id, { name: next })
      .then((z) => {
        apply({ name: z.name })
        setDraft((d) => (d?.trim() === next ? null : d))
      })
      .catch((e: unknown) => (alive.current ? setError(errText(e)) : notify(errText(e)))) // 창을 닫으며 저장한 것의 실패 = 탁자 알림
      .finally(() => {
        if (sending.current === next) sending.current = null
      })
  }
  return {
    value: draft ?? zone.name,
    edit: (v: string) => {
      setDraft(v)
      setError('')
    },
    commit,
    error,
  }
}
