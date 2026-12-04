import { Autocomplete, Box, TextField } from '@mui/material'
import { useMemo, useState, type FormEvent } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtSeg } from '@/components/Chaltteok'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { authStore } from '@/feature/user/store/auth.store'
import { adminCreateDevice, createMyDevice } from '../api/device.api'
import { useAdminUsers, useMyDevices } from '../api/queries'
import { useRun } from '../hook/useRun'
import { deviceKey } from '../key'
import { setFreshKey } from '../store/freshKey.store'
import { API_KEY_PREFIX, MAIN_KEY_PATTERN } from '../util/member.util'
import { CardBody, CardFooter, ErrorLine, Fields, inputSx, Label, monoSx } from './parts'

// 장비 등록 카드(옛 Vue MemberNewTile.vue): 이름·(관리자: 주인)·붙여넣을 키. 등록하면 같은 자리에 장비 카드(키·env 펼침) — 회원-3·회원-Q17(대신 등록)

export function NewDeviceCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const { spec, replace } = useAdminDesk()
  const admin = spec.page === 'admin'
  const auth = useStore(authStore).auth
  const ownerList = useAdminUsers({ size: 0 }, admin).data?.items
  const myCount = useMyDevices({ size: 1 }, !admin).data?.total ?? 0

  const [name, setName] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [owner, setOwner] = useState(auth?.id ?? 0)
  const { busy, message, setMessage, run } = useRun(copy)

  const nameOk = !name || MAIN_KEY_PATTERN.test(name)
  const keyOk = !apiKey.trim() || apiKey.trim().startsWith(API_KEY_PREFIX)
  const ready = !!name && nameOk && keyOk && (!admin || !!owner)
  const note = admin ? '상한·권한과 상관없이 등록합니다' : `내 장비 ${myCount} / ${auth?.workerLimit ?? 0}`

  const ownerItems = useMemo(() => (ownerList ?? []).map((o) => ({ title: o.nickname, value: o.id })), [ownerList])
  const ownerValue = useMemo(() => ownerItems.find((o) => o.value === owner) ?? { title: owner === auth?.id ? auth.nickname : String(owner), value: owner }, [ownerItems, owner, auth?.id, auth?.nickname])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    const k = apiKey.trim()
    run(
      async () => {
        const r = await (admin ? adminCreateDevice(owner, name, k) : createMyDevice(name, k))
        setFreshKey(auth?.id, r.mainKey, r.apiKey) // 카드가 바뀌기 전에 넣어야 장비 카드가 읽음
        return r
      },
      (r) => replace(cardKey, deviceKey(r.mainKey)),
      '등록에 실패했습니다',
    )
  }

  return (
    <AdminFrame cardKey={cardKey} title={admin ? '대신 등록' : '장비 등록'} sub={admin ? '장비' : '내 장비'} onClose={onClose}>
      <CardBody
        onPick={onPick}
        form={submit}
        footer={
          <CardFooter note={note}>
            <CtSeg big tone="primary" type="submit" data-act="create" disabled={!ready || busy}>
              등록
            </CtSeg>
          </CardFooter>
        }
      >
        <Fields wall={false}>
          <Label htmlFor="nf-name">장비 이름</Label>
          <TextField
            id="nf-name"
            size="small"
            value={name}
            disabled={busy}
            autoComplete="off"
            placeholder="예: line3-pc"
            error={!nameOk}
            helperText={nameOk ? '영문·숫자·. _ - 로 64자까지 (worker env의 NAME과 같게)' : '쓸 수 없는 글자가 있습니다. 영문·숫자·. _ - 만 됩니다'}
            onChange={(e) => {
              setName(e.target.value)
              setMessage(undefined)
            }}
            sx={inputSx}
          />
          {admin && (
            <>
              <Label htmlFor="nf-owner">주인</Label>
              <Autocomplete
                id="nf-owner"
                data-owner=""
                size="small"
                fullWidth
                disableClearable
                disabled={busy}
                options={ownerItems}
                value={ownerValue}
                getOptionKey={(o) => o.value}
                getOptionLabel={(o) => o.title}
                isOptionEqualToValue={(a, b) => a.value === b.value}
                onChange={(_, o) => setOwner(o.value)}
                renderInput={(p) => <TextField {...p} />}
                sx={{ ...inputSx, '& .MuiAutocomplete-inputRoot': { py: 0 }, '& .MuiAutocomplete-inputRoot .MuiAutocomplete-input': { py: 0.75 } }}
              />
            </>
          )}
          <Label htmlFor="nf-key">API 키</Label>
          <TextField
            id="nf-key"
            size="small"
            value={apiKey}
            disabled={busy}
            autoComplete="off"
            placeholder="비우면 새로 발급"
            error={!keyOk}
            helperText={keyOk ? `다른 supervisor에서 받은 키(${API_KEY_PREFIX}…)를 그대로 쓰려면 붙여 넣습니다` : `${API_KEY_PREFIX}로 시작하는 키만 됩니다`}
            onChange={(e) => {
              setApiKey(e.target.value)
              setMessage(undefined)
            }}
            sx={monoSx}
          />
        </Fields>
        {message && <ErrorLine sx={{ mx: 2, mb: 1 }}>{message}</ErrorLine>}
        <Box component="ol" sx={{ m: 0, py: 1.5, pr: 2, pl: 4.25, borderTop: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 0.75, fontSize: 12, color: 'text.secondary' }}>
          <li>등록하면 이 자리에 장비 카드가 열리고 API 키와 env 두 줄이 나옵니다</li>
          <li>그 두 줄을 worker의 env에 넣고 실행합니다</li>
          <li>접속하면 인스턴스 목록에 나타나고 라벨을 달 수 있습니다</li>
        </Box>
      </CardBody>
    </AdminFrame>
  )
}
