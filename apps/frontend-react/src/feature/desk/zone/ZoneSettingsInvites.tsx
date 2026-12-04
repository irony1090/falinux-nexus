import { Box, TextField } from '@mui/material'
import { mdiContentCopy, mdiLinkVariant } from '@mdi/js'
import { useEffect, useState, type ReactNode } from 'react'
import { confirmDialog } from '@/common/dialog/dialog'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { createInvite, revokeInvite, type Invite } from '../api/zone.api'
import { endText, inviteUrl, leftText, levelLabel, LEVELS, PERIODS } from './zoneSettings'
import { useRun, type Invites } from './zoneSettingsHooks'
import { Note, Row, Section } from './ZoneSettingsUi'

// 초대 링크: 살아 있는 목록(복사·끊기) + 새로 만들기
export function InviteSection({ zoneId, invites }: { zoneId: number; invites: Invites }) {
  const { list, load, now } = invites
  const [level, setLevel] = useState(20)
  const [period, setPeriod] = useState<number>(86400)
  const [allowGuest, setAllowGuest] = useState(false)
  const [made, setMade] = useState(false)
  const [copied, setCopied] = useState<number | null>(null)
  const [manual, setManual] = useState('') // 클립보드를 못 쓸 때 직접 복사할 주소
  const create = useRun()
  const revoke = useRun()

  useEffect(() => {
    if (copied === null) return
    const t = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const copy = async (l: Invite) => {
    const url = inviteUrl(location.origin, l.token)
    setManual('')
    try {
      await navigator.clipboard.writeText(url) // https·localhost가 아니면 clipboard 자체가 없음 -> catch
      setCopied(l.id)
    } catch {
      setManual(url)
    }
  }

  const make = () =>
    void create.run(async () => {
      setMade(false)
      await createInvite(zoneId, { level, expiresIn: period, allowGuest })
      setAllowGuest(false) // 손님 허용은 링크마다 일부러 켬(S4-Q1(회원 전용 링크))
      setMade(true)
      await load()
    })

  const cut = (l: Invite) =>
    void revoke.run(async () => {
      const ok = await confirmDialog(
        [`${levelLabel(l.level)} 링크(${endText(l.expiresAt)}까지)를 끊을까요?`, l.guests ? `이 링크로 들어온 손님 ${l.guests}명도 나갑니다. 회원은 남습니다.` : '이 링크로 들어온 회원은 남습니다.'],
        { title: '링크 끊기', ok: '끊기', danger: true },
      )
      if (!ok) return
      setMade(false)
      setManual('')
      await revokeInvite(l.id)
      await load()
    })

  const error = create.error || revoke.error || invites.error
  return (
    <Section title="초대 링크" aside={list ? `살아 있는 링크 ${list.length}개` : '불러오는 중'}>
      {list?.map((l) => (
        <Row
          key={l.id}
          data-zs-invite={l.id}
          lead={<MdiIcon path={mdiLinkVariant} />}
          main={`${levelLabel(l.level)} · ${endText(l.expiresAt, now)}까지 (${leftText(l.expiresAt, now)})`}
          sub={l.allowGuest ? `로그인 없이 보기 허용 · 손님 ${l.guests}명` : `회원만${l.guests ? ` · 손님 ${l.guests}명` : ''}`}
        >
          <CtGroup edge="r">
            {l.token ? (
              <CtSeg data-zs={`invite-copy-${l.id}`} onClick={() => void copy(l)}>
                <MdiIcon path={mdiContentCopy} size={14} />
                {copied === l.id ? '복사됨' : '복사'}
              </CtSeg>
            ) : (
              <CtSeg tone="txt" title="주소를 다시 볼 수 없습니다. 끊고 새 링크를 만드세요">
                다시 만들어야 함
              </CtSeg>
            )}
            <CtSeg tone="error" data-zs={`invite-revoke-${l.id}`} disabled={revoke.busy} onClick={() => cut(l)}>
              끊기
            </CtSeg>
          </CtGroup>
        </Row>
      ))}
      {manual && (
        <Box sx={{ mt: 0.75 }}>
          <Note>복사하지 못했습니다. 아래 주소를 직접 복사하세요.</Note>
          <TextField
            size="small"
            fullWidth
            value={manual}
            onFocus={(e) => e.target.select()}
            slotProps={{ htmlInput: { readOnly: true, 'data-zs': 'invite-url', 'aria-label': '초대 링크 주소' } }}
          />
        </Box>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.5, rowGap: 1, mt: 1.25 }}>
        <Pair label="단계">
          <CtGroup>
            {LEVELS.map((l) => (
              <CtSeg key={l.value} tone={level === l.value ? 'primary' : 'plain'} aria-pressed={level === l.value} data-zs={`invite-level-${l.value}`} onClick={() => setLevel(l.value)}>
                {l.label}
              </CtSeg>
            ))}
          </CtGroup>
        </Pair>
        <Pair label="기간">
          <CtGroup data-zs="invite-period">
            {PERIODS.map((p) => (
              <CtSeg key={p.seconds} tone={period === p.seconds ? 'primary' : 'plain'} aria-pressed={period === p.seconds} data-period={p.seconds} onClick={() => setPeriod(p.seconds)}>
                {p.label}
              </CtSeg>
            ))}
          </CtGroup>
        </Pair>
        <CtGroup>
          <CtSeg tone={allowGuest ? 'primary' : 'plain'} aria-pressed={allowGuest} data-zs="invite-guest" onClick={() => setAllowGuest((v) => !v)}>
            {`로그인 없이 보기 · ${allowGuest ? '켜짐' : '꺼짐'}`}
          </CtSeg>
        </CtGroup>
        <CtGroup>
          <CtSeg tone="primary" data-zs="invite-create" disabled={create.busy} onClick={make}>
            <MdiIcon path={mdiLinkVariant} size={14} />
            링크 만들기
          </CtSeg>
        </CtGroup>
      </Box>
      {allowGuest && (
        <Box sx={{ mt: 0.75, fontSize: 12, color: 'warning.main', fontWeight: 500 }} data-zs-warn="guest">
          손님에게 터미널 화면도 보입니다.
        </Box>
      )}
      {made && !error && <Note data-zs-info="made">링크를 만들었습니다. 복사해서 보내세요.</Note>}
      {error && (
        <Note error data-zs-error="invite">
          {error}
        </Note>
      )}
      <Note>링크로 들어온 회원은 위 사람 목록에 더해집니다. 손님(로그인 없음)은 링크 단계와 관계없이 보기만 합니다.</Note>
    </Section>
  )
}

// 이름표 + 묶음은 줄이 바뀌어도 같이
function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, fontSize: 12, color: 'text.secondary' }}>
      {label}
      {children}
    </Box>
  )
}
