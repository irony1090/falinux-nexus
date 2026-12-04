import { Box, TextField } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import type { Zone, ZoneMember } from '../api/desk.api'
import { kickGuest, lookupUser, putZoneMembers, type Invite, type ZoneMemberInput } from '../api/zone.api'
import { endText, levelLabel, LEVELS, withAdded, withLevel, without } from './zoneSettings'
import { useRun } from './zoneSettingsHooks'
import { Avatar, Note, pillField, Row, Section } from './ZoneSettingsUi'

type Apply = (patch: Partial<Zone>) => void

// 사람(회원): 단계·빼기·아이디로 더하기. 목록을 통째로 바꾸므로 한 요청이 도는 동안 이 구획의 버튼은 모두 잠금
export function PeopleSection({ zoneId, members, apply }: { zoneId: number; members: readonly ZoneMember[]; apply: Apply }) {
  const people = members.filter((m) => !m.guest)
  const [ident, setIdent] = useState('')
  const { busy, error, setError, run } = useRun()

  const save = async (next: ZoneMemberInput[]) => apply({ members: (await putZoneMembers(zoneId, next)).members })

  const add = (e: FormEvent) => {
    e.preventDefault()
    const id = ident.trim()
    if (!id) return setError('아이디를 입력하세요')
    void run(async () => {
      const user = await lookupUser(id)
      const next = withAdded(members, user.id)
      if (!next) return setError('이미 들어 있습니다')
      await save(next)
      setIdent('')
    })
  }

  return (
    <Section title="사람 (회원)" aside={`${people.length}명`}>
      {!people.length && <Note>아직 아무도 없습니다. 아이디로 더하거나 아래 링크를 보내세요.</Note>}
      {people.map((m) => (
        <Row key={m.userId} data-zs-member={m.userId} lead={<Avatar name={m.nickname} />} main={m.nickname}>
          <CtGroup edge="r">
            {LEVELS.map((l) => (
              <CtSeg
                key={l.value}
                tone={m.level === l.value ? 'primary' : 'plain'}
                aria-pressed={m.level === l.value}
                data-zs={`level-${m.userId}-${l.value}`}
                disabled={busy}
                onClick={() => m.level !== l.value && void run(() => save(withLevel(members, m.userId, l.value)))}
              >
                {l.label}
              </CtSeg>
            ))}
            <CtSeg tone="error" data-zs={`remove-${m.userId}`} disabled={busy} onClick={() => void run(() => save(without(members, m.userId)))}>
              빼기
            </CtSeg>
          </CtGroup>
        </Row>
      ))}
      <Box component="form" onSubmit={add} noValidate sx={{ display: 'flex', alignItems: 'center', gap: '1px', mt: 1 }}>
        <TextField
          size="small"
          placeholder="아이디로 더하기"
          autoComplete="off"
          value={ident}
          onChange={(e) => {
            setIdent(e.target.value)
            setError('')
          }}
          sx={[pillField, { flex: 1, minWidth: 0, '& .MuiOutlinedInput-root': { borderRadius: '999px 0 0 999px' } }]}
          slotProps={{ htmlInput: { 'data-zs': 'add-id', 'aria-label': '더할 사람의 아이디', autoCapitalize: 'none', spellCheck: false } }}
        />
        <CtGroup edge="l" size="lg">
          <CtSeg tone="primary" type="submit" data-zs="add-btn" disabled={busy}>
            더하기
          </CtSeg>
        </CtGroup>
      </Box>
      {error && (
        <Note error data-zs-error="people">
          {error}
        </Note>
      )}
    </Section>
  )
}

// 손님(초대 링크로 들어온, 늘 보기). 없으면 구획을 숨김
export function GuestSection({ zoneId, members, invites, now, apply }: { zoneId: number; members: readonly ZoneMember[]; invites: readonly Invite[] | null; now: number; apply: Apply }) {
  const guests = members.filter((m) => m.guest)
  const { busy, error, run } = useRun()
  if (!guests.length) return null

  const kick = (userId: number) =>
    void run(async () => {
      await kickGuest(zoneId, userId)
      apply({ members: members.filter((m) => m.userId !== userId) })
    })
  const via = (inviteId?: number) => {
    const l = invites?.find((i) => i.id === inviteId)
    return l ? `${levelLabel(l.level)} 링크(${endText(l.expiresAt, now)}까지)로 들어옴 · 보기` : '링크로 들어옴 · 보기'
  }

  return (
    <Section title="손님" aside={`${guests.length}명`}>
      {guests.map((g) => (
        <Row key={g.userId} data-zs-guest={g.userId} lead={<Avatar name={g.nickname} guest />} main={g.nickname} sub={via(g.inviteId)}>
          <CtGroup edge="r">
            <CtSeg tone="error" data-zs={`kick-${g.userId}`} disabled={busy} onClick={() => kick(g.userId)}>
              내보내기
            </CtSeg>
          </CtGroup>
        </Row>
      ))}
      {error && <Note error>{error}</Note>}
    </Section>
  )
}
