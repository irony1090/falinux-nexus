import { Autocomplete, Box, ButtonBase, TextField, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { useEffect, useMemo, useState } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { Dot } from '@/feature/folder/component/Dot'
import { authStore } from '@/feature/user/store/auth.store'
import type { WorkerInstanceResponse } from '@/feature/worker/api/worker.api'
import {
  adminChangeOwner, adminDeleteDevice, adminLabelInstance, adminReissueKey, adminShowKey, deleteMyDevice, deleteWorkerInstance, labelMyInstance, reissueMyDeviceKey, showMyDeviceKey,
} from '../api/device.api'
import { invalidateMember, useAdminUsers, useDeviceSignals, useMemberDevice } from '../api/queries'
import { useRun } from '../hook/useRun'
import { mainKeyOf, userIdOf } from '../key'
import { dropFreshKey, freshKey } from '../store/freshKey.store'
import { API_KEY_PREFIX, copyText, dayText, deviceState, deviceStateText, lastSeenText, workerEnvLines } from '../util/member.util'
import { ask, CardBody, CardFooter, Empty, ErrorLine, Fields, inputSx, Label, monoSx, Section, Value } from './parts'

// 장비 카드(옛 Vue MemberDeviceTile.vue): 상태·주인(관리자)·키·env + 인스턴스 라벨 바로 고치기(화-15(라벨)) + 삭제. 내 장비·관리자 공용 — 회원-3·회원-5

const MINE = { showKey: showMyDeviceKey, reissueKey: reissueMyDeviceKey, remove: deleteMyDevice, label: labelMyInstance }
const ADMIN = { showKey: adminShowKey, reissueKey: adminReissueKey, remove: adminDeleteDevice, label: adminLabelInstance }
const MASK = `${API_KEY_PREFIX}${'•'.repeat(18)}`

export function DeviceCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const mainKey = mainKeyOf(cardKey)
  const { spec, cards, close } = useAdminDesk()
  const admin = spec.page === 'admin'
  const api = admin ? ADMIN : MINE
  const uid = useStore(authStore).auth?.id
  const deviceQuery = useMemberDevice(mainKey, admin)
  const ownerList = useAdminUsers({ size: 0 }, admin).data?.items // 주인 후보 = 회원 전부
  const owners = ownerList ?? []
  useDeviceSignals()
  const d = deviceQuery.data
  const { busy, setBusy, message, setMessage, run } = useRun(copy)

  // 지워진 대상(404) = 카드를 닫음 — 주소-5(없는 대상)
  const gone = (deviceQuery.error as CatchErrorResponse | null)?.status === 404
  useEffect(() => {
    if (gone && !copy) close(cardKey)
  }, [gone, copy])

  // ---- 키 ----
  const [key, setKey] = useState<string | undefined>(() => freshKey(uid, mainKey)) // 방금 등록했으면 펼친 채로
  useEffect(() => () => dropFreshKey(uid, mainKey), [uid, mainKey]) // 값은 이미 state에 있음
  const [copied, setCopied] = useState<'key' | 'env'>()
  const toggleKey = () => {
    if (key) return setKey(undefined)
    setBusy(true)
    setMessage(undefined)
    api
      .showKey(mainKey)
      .then((r) => setKey(r.apiKey))
      .catch((err) => setMessage(err?.message || '키를 불러오지 못했습니다'))
      .finally(() => setBusy(false))
  }
  const copyIt = async (what: 'key' | 'env') => {
    try {
      const k = key ?? (await api.showKey(mainKey)).apiKey
      await copyText(what === 'key' ? k : workerEnvLines(mainKey, k))
      setCopied(what)
      setTimeout(() => setCopied(undefined), 1500)
    } catch (err) {
      setMessage((err as { message?: string })?.message || '복사하지 못했습니다')
    }
  }
  const [changing, setChanging] = useState(false)
  const [pasted, setPasted] = useState('')
  const pastedValid = !pasted.trim() || pasted.trim().startsWith(API_KEY_PREFIX)
  const changeKey = async () => {
    const apiKey = pasted.trim()
    const lines = [apiKey ? '붙여넣은 키로 바꿉니다.' : '새 키를 발급합니다.', '지금 붙어 있는 worker는 그대로지만, 다시 접속할 때는 새 키가 env에 있어야 합니다.']
    if (!(await ask(`${mainKey} 키 바꾸기`, lines, '바꾸기'))) return
    run(
      () => api.reissueKey(mainKey, apiKey),
      (r) => {
        setKey(r.apiKey)
        setChanging(false)
        setPasted('')
      },
    )
  }

  // ---- 주인(관리자) — 칸은 d.ownerId에 묶여 있어 확인 전엔 원래 값 그대로 ----
  // 목록·값 객체를 렌더마다 새로 만들면 Autocomplete가 치던 검색어를 되돌림 -> 메모
  const ownerItems = useMemo(() => {
    const items = (ownerList ?? []).map((o) => ({ title: o.nickname, value: o.id }))
    if (d && !items.some((o) => o.value === d.ownerId)) items.unshift({ title: d.ownerNickname ?? String(d.ownerId), value: d.ownerId })
    return items
  }, [ownerList, d?.ownerId, d?.ownerNickname])
  const ownerValue = useMemo(() => ownerItems.find((o) => o.value === d?.ownerId), [ownerItems, d?.ownerId])
  const changeOwner = async (id: number) => {
    if (!d || id === d.ownerId) return
    const to = owners.find((o) => o.id === id)?.nickname ?? String(id)
    if (await ask(`${mainKey} 주인 바꾸기`, [`주인을 ${to}(으)로 바꿉니다.`, '옛 주인 폴더에 지정된 이 장비는 실행할 수 없게 됩니다.'], '바꾸기')) run(() => adminChangeOwner(mainKey, id))
  }

  // ---- 인스턴스 라벨 — 칸에서 바로 고치고 Enter·포커스 이동 때 저장 ----
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const clearDraft = (sub: string) => setDrafts(({ [sub]: _, ...rest }) => rest)
  const saveLabel = (i: WorkerInstanceResponse) => {
    if (copy || drafts[i.subKey] === undefined) return
    const v = drafts[i.subKey]!.trim()
    if (v === (i.label ?? '')) return clearDraft(i.subKey)
    setMessage(undefined)
    // 다시 읽은 뒤에 초안을 지움(먼저 지우면 옛 라벨이 잠깐 보임). busy로 칸을 끄지 않음 — 다음 라벨 칸의 포커스를 뺏지 않게
    api
      .label(mainKey, i.subKey, v)
      .then(async () => {
        await invalidateMember()
        clearDraft(i.subKey)
      })
      .catch((err) => setMessage(err?.message || '요청에 실패했습니다'))
  }

  const remove = async () => {
    if (!(await ask(`${mainKey} 삭제`, ['장비 이름과 키를 지웁니다. 이 이름의 worker는 더 이상 접속할 수 없습니다.', '접속 중인 인스턴스가 있으면 지울 수 없습니다.'], '삭제', 'error'))) return
    run(
      () => api.remove(mainKey),
      () => close(cardKey),
    )
  }

  // 경로: 회원 카드에서 열었으면 `회원 › 닉네임`
  const parent = cards.find((c) => c.key === cardKey)?.parent
  const parentNick = parent && /^m\d+$/.test(parent) ? (owners.find((o) => o.id === userIdOf(parent))?.nickname ?? `#${userIdOf(parent)}`) : undefined
  const sub = parentNick ? `회원 › ${parentNick}` : admin ? '장비' : '내 장비'
  const state = d ? deviceState(d.instances) : 'none'

  return (
    <AdminFrame cardKey={cardKey} title={mainKey} sub={sub} onClose={onClose}>
      <CardBody
        onPick={onPick}
        footer={
          d && (
            <CardFooter note="키를 바꾸면 옛 키의 worker는 다음 접속부터 거부됩니다">
              <CtSeg big tone="danger" data-act="delete" disabled={busy} onClick={() => void remove()}>
                삭제
              </CtSeg>
            </CardFooter>
          )
        }
      >
        {!d && deviceQuery.isError && <Empty>장비를 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
        {d && (
          <>
            <Fields>
              <Label>상태</Label>
              <Value sx={{ color: state === 'on' ? 'success.main' : state === 'off' ? 'text.primary' : 'text.secondary', fontWeight: 600 }}>
                <Dot on={state === 'on'} />
                <span data-state="">{deviceStateText(d.instances)}</span>
              </Value>
              {admin && (
                <>
                  <Label>주인</Label>
                  <Autocomplete
                    data-owner=""
                    size="small"
                    fullWidth
                    disableClearable
                    disabled={busy}
                    options={ownerItems}
                    value={ownerValue!}
                    getOptionKey={(o) => o.value}
                    getOptionLabel={(o) => o.title}
                    isOptionEqualToValue={(a, b) => a.value === b.value}
                    onChange={(_, o) => void changeOwner(o.value)}
                    renderInput={(p) => <TextField {...p} aria-label="주인" />}
                    sx={{ pr: 1, ...inputSx, '& .MuiAutocomplete-inputRoot': { py: 0 }, '& .MuiAutocomplete-inputRoot .MuiAutocomplete-input': { py: 0.75 } }}
                  />
                </>
              )}
              <Label>등록</Label>
              <Value>{`${dayText(d.createdAt)} · 키 발급 ${dayText(d.keyIssuedAt)}`}</Value>
              <Label>API 키</Label>
              <Box sx={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                {/* 보기 = 고칠 수 없는 입력칸(커서로 끝까지 이동·선택). readOnly는 Chromium에서 커서 이동이 안 돼서 값만 고정 */}
                {key ? (
                  <TextField size="small" value={key} onChange={() => {}} sx={[monoSx, { flex: 1, minWidth: 0 }]} slotProps={{ htmlInput: { 'data-api-key': '', 'aria-label': 'API 키', 'aria-readonly': true, inputMode: 'none', spellCheck: false, autoComplete: 'off' } }} />
                ) : (
                  <TextField size="small" value={MASK} sx={[monoSx, { flex: 1, minWidth: 0, opacity: 0.6 }]} slotProps={{ htmlInput: { 'aria-label': 'API 키(가림)', readOnly: true, tabIndex: -1 } }} />
                )}
                <CtGroup edge="r">
                  <CtSeg data-act="key-show" disabled={busy} onClick={toggleKey}>
                    {key ? '숨기기' : '보기'}
                  </CtSeg>
                  <CtSeg data-act="key-copy" disabled={busy} onClick={() => void copyIt('key')}>
                    {copied === 'key' ? '복사됨' : '복사'}
                  </CtSeg>
                  <CtSeg data-act="key-change" aria-pressed={changing} tone="accent" disabled={busy} onClick={() => setChanging((v) => !v)}>
                    바꾸기
                  </CtSeg>
                </CtGroup>
              </Box>
            </Fields>
            {changing && (
              <Box component="form" onSubmit={(e) => { e.preventDefault(); if (pastedValid && !busy) void changeKey() }} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pl: 2, pb: 1 }}>
                <TextField
                  size="small"
                  value={pasted}
                  error={!pastedValid}
                  disabled={busy}
                  autoComplete="off"
                  placeholder="비우면 새로 발급 · 다른 supervisor 키는 붙여넣기"
                  onChange={(e) => setPasted(e.target.value)}
                  sx={[monoSx, { flex: 1, minWidth: 0 }]}
                  slotProps={{ htmlInput: { 'aria-label': '붙여넣을 키' } }}
                />
                <CtGroup edge="r">
                  <CtSeg tone="primary" type="submit" data-act="key-apply" disabled={busy || !pastedValid}>
                    {pasted.trim() ? '이 키로' : '새로 발급'}
                  </CtSeg>
                </CtGroup>
              </Box>
            )}
            {key && (
              <Box sx={{ position: 'relative', mx: 2, mb: 1, border: 1, borderColor: 'divider', borderRadius: '10px', bgcolor: 'action.hover', overflow: 'hidden' }}>
                <Box component="pre" data-env="" data-board-scroll="" sx={(t) => ({ m: 0, px: 1.75, pt: 3.5, pb: 1.5, fontFamily: t.mono, fontSize: 12, lineHeight: 1.6, overflowX: 'auto', userSelect: 'text' })}>
                  {workerEnvLines(mainKey, key)}
                </Box>
                <ButtonBase
                  data-act="env-copy"
                  onClick={() => void copyIt('env')}
                  sx={(t) => ({ position: 'absolute', top: 0, right: 0, height: 24, pl: 1.75, pr: 1.5, borderRadius: '0 0 0 999px', fontSize: 11, fontWeight: 600, bgcolor: t.palette.primary.main, color: t.palette.primary.contrastText, '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.85) } })}
                >
                  {copied === 'env' ? '복사됨' : 'env 두 줄 복사'}
                </ButtonBase>
              </Box>
            )}
            {message && <ErrorLine sx={{ mx: 2, mb: 1 }}>{message}</ErrorLine>}
            <Section>인스턴스 {d.instances.length}</Section>
            {d.instances.map((i) => {
              const removable = !admin && !i.online
              return (
                <Box key={i.subKey} data-instance={i.subKey} sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, py: 1, borderBottom: 1, borderColor: 'divider' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: 1.5, pr: removable ? 0 : 1.5 }}>
                    <Dot on={i.online} />
                    <TextField
                      size="small"
                      value={drafts[i.subKey] ?? i.label ?? ''}
                      placeholder="라벨 달기 (예: 3번 라인 PC)"
                      autoComplete="off"
                      sx={[inputSx, { flex: 1, minWidth: 0 }]}
                      slotProps={{ htmlInput: { 'aria-label': '라벨', maxLength: 64 } }}
                      onChange={(e) => setDrafts((v) => ({ ...v, [i.subKey]: e.target.value }))}
                      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()}
                      onBlur={() => saveLabel(i)}
                    />
                    {removable && (
                      <CtGroup edge="r">
                        <CtSeg tone="error" data-act="instance-delete" disabled={busy} onClick={() => run(() => deleteWorkerInstance(mainKey, i.subKey))}>
                          지우기
                        </CtSeg>
                      </CtGroup>
                    )}
                  </Box>
                  <Typography sx={{ pl: 3.5, pr: 1.5, fontSize: 12, color: 'text.secondary', overflowWrap: 'anywhere' }}>
                    <Box component="code" sx={(t) => ({ fontFamily: t.mono, fontSize: 11 })}>
                      {i.subKey}
                    </Box>
                    {` · ${i.os} · ${lastSeenText(i.online, i.lastSeen)} · 처음 ${dayText(i.firstSeen)}`}
                  </Typography>
                </Box>
              )
            })}
            {!d.instances.length && (
              <Empty>
                아직 접속한 worker가 없습니다.
                <br />
                API 키의 env 두 줄을 worker에 넣고 실행하면 여기에 나타납니다.
              </Empty>
            )}
          </>
        )}
      </CardBody>
    </AdminFrame>
  )
}
