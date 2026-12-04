import { Box, ButtonBase, InputAdornment, TextField, Typography } from '@mui/material'
import { mdiChevronLeft, mdiChevronRight, mdiMagnify, mdiPlus, mdiServerNetwork } from '@mdi/js'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { Dot } from '@/feature/folder/component/Dot'
import { PERM_ADMIN, PERM_WORKER_REGISTER } from '@/feature/user/api/user.api'
import { authStore } from '@/feature/user/store/auth.store'
import type { AdminUserResponse, DeviceResponse } from '../api/device.api'
import { useAdminDevices, useAdminUsers, useDeviceSignals, useMemberDeviceList, useMyDevices } from '../api/queries'
import { useListState } from '../hook/useListState'
import { deviceKey, kindOfKey, mainKeyOf, NEW_KEY, userKey } from '../key'
import { PAGE_TABS, SIZES, type MemberPage, type MemberTab } from '../util/list.util'
import { dayText, deviceState, deviceStateText, pageNumbers } from '../util/member.util'
import { DeviceMoveDialog } from './DeviceMoveDialog'
import { CardBody, Empty, ErrorLine, inputSx, Row, Tag } from './parts'

// 목록 카드(F7-Q4(목록 카드), 옛 Vue MemberList.vue): 탭(관리자만)·검색·필터·줄 수·쪽. 줄을 누르면 그 카드를 연다 — REF-member-ui.md 화-3(목록)·화-4(서버 목록)

const Q_DELAY = 500 // 검색어는 입력이 멈추고 이만큼 뒤에 보냄

export function ListCard({ cardKey, copy, onPick }: AdminCardProps) {
  const { spec, cards, has, open } = useAdminDesk()
  const page = spec.page as MemberPage
  const admin = page === 'admin'
  const auth = useStore(authStore).auth
  const [s, patch] = useListState(page)
  const usersTab = admin && s.tab === 'users'
  useDeviceSignals()

  const params = { q: s.q, f: s.filter, page: s.page, size: s.size }
  const users = useAdminUsers(usersTab ? params : { size: 1 }, admin)
  const adminDevs = useAdminDevices(usersTab ? { size: 1 } : params, admin)
  const myDevs = useMyDevices(params, !admin)
  const myAll = useMyDevices({ size: 1 }, !admin) // 내 장비 개수(검색과 무관) — "N / 상한"
  const devs = admin ? adminDevs : myDevs
  const cur = usersTab ? users : devs
  const items = cur.data?.items ?? []
  const total = cur.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / s.size))

  // 서버가 범위 안으로 당긴 쪽을 따름(지우고 나서 끝 쪽이 사라진 경우). 앞 결과를 보여주는 동안의 값은 안 봄
  useEffect(() => {
    if (!copy && cur.data && !cur.isPlaceholderData && cur.data.page !== s.page) patch({ page: cur.data.page })
  }, [cur.data?.page, cur.isPlaceholderData])

  // 검색 입력 — 칸은 바로, 서버 요청은 멈춘 뒤
  const [text, setText] = useState(s.q)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onSearch = (v: string) => {
    setText(v)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => v.trim() !== s.q && patch({ q: v.trim(), page: 1 }), Q_DELAY)
  }
  const pickTab = (tab: MemberTab) => {
    if (tab === s.tab) return
    clearTimeout(timer.current)
    setText('')
    patch({ tab, q: '', filter: 'all', page: 1 })
  }

  const myCount = myAll.data?.total ?? 0
  const myLimit = auth?.workerLimit ?? 0
  const canRegister = !!auth?.perms.includes(PERM_WORKER_REGISTER)
  const addOff = !admin && (!canRegister || myCount >= myLimit)
  const addTitle = admin ? '상한·권한과 상관없이 등록' : !canRegister ? '장비 등록 권한이 없습니다' : myCount >= myLimit ? `${myLimit}개까지 등록할 수 있습니다` : '장비 이름 등록'

  const tabs: Array<[MemberTab, string, number]> = [
    ['users', '회원', (usersTab ? users.data?.counts.all : users.data?.total) ?? 0],
    ['devices', '장비', (usersTab ? adminDevs.data?.total : adminDevs.data?.counts.all) ?? 0],
  ]
  const range = total ? `${(s.page - 1) * s.size + 1}–${Math.min(s.page * s.size, total)} / ${total}` : '0건'
  const goPage = (p: number) => patch({ page: Math.max(1, Math.min(pages, p)) })

  // 주소 일괄 변경 대상 = 열린 장비 카드(이동-Q1(대상), REF-device-move.md)
  const openMains = cards.filter((c) => kindOfKey(c.key) === 'device').map((c) => mainKeyOf(c.key)).sort()
  const openDevices = useMemberDeviceList(openMains, admin)
  const anyOnline = openDevices.some((d) => d.instances.some((i) => i.online))
  const [moving, setMoving] = useState(false)

  const moveButton = (
    <Box component="span" title={anyOnline ? '열린 장비 supervisor 주소 변경' : '열린 장비 카드에 접속 중인 instance가 없습니다'} sx={{ display: 'flex' }}>
      <ButtonBase
        data-act="move"
        aria-label="열린 장비 supervisor 주소 변경"
        disabled={!anyOnline}
        onClick={() => setMoving(true)}
        sx={{ minWidth: 36, pl: 1.25, pr: 0.75, color: 'text.secondary', '&:hover': { bgcolor: 'action.selected' }, '&.Mui-disabled': { opacity: 0.4 } }}
      >
        <MdiIcon path={mdiServerNetwork} />
      </ButtonBase>
    </Box>
  )

  return (
    <AdminFrame cardKey={cardKey} title={admin ? '목록' : '내 장비'} sub={admin ? undefined : `${myCount} / ${myLimit}`} actions={moveButton}>
      <CardBody
        onPick={onPick}
        top={
          <Box sx={{ flex: 'none', borderBottom: 1, borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', alignItems: 'stretch', height: 36, borderBottom: 1, borderColor: 'divider' }}>
              {admin && (
                <CtGroup edge="l" role="group" aria-label="목록 종류" sx={{ height: 'auto' }}>
                  {tabs.map(([key, label, n]) => (
                    <CtSeg key={key} data-tab={key} aria-pressed={s.tab === key} tone={s.tab === key ? 'primary' : 'plain'} onClick={() => pickTab(key)}>
                      {label} <Box component="span" sx={{ opacity: 0.8 }}>{n}</Box>
                    </CtSeg>
                  ))}
                </CtGroup>
              )}
              <Box sx={{ flex: 1 }} />
              {!usersTab && (
                <Box component="span" title={addTitle} sx={{ display: 'flex' }}>
                  <CtGroup edge="r" sx={{ height: 'auto' }}>
                    <CtSeg tone="primary" data-act="add" disabled={addOff} onClick={() => open(NEW_KEY)}>
                      <MdiIcon path={mdiPlus} />
                      {admin ? '대신 등록' : '장비 등록'}
                    </CtSeg>
                  </CtGroup>
                </Box>
              )}
            </Box>
            <Box sx={{ px: 1.25, pt: 1.25 }}>
              <TextField
                type="search"
                size="small"
                fullWidth
                autoComplete="off"
                value={text}
                placeholder={usersTab ? '아이디·닉네임 검색' : admin ? '이름·주인·라벨 검색' : '이름·라벨 검색'}
                onChange={(e) => onSearch(e.target.value)}
                sx={inputSx}
                slotProps={{ htmlInput: { 'aria-label': '검색' }, input: { startAdornment: <InputAdornment position="start"><MdiIcon path={mdiMagnify} /></InputAdornment> } }}
              />
            </Box>
            <Box data-board-scroll="" sx={{ display: 'flex', mt: 1, overflowX: 'auto', scrollbarWidth: 'none' }}>
              <CtGroup edge="l" role="group" aria-label="필터">
                {PAGE_TABS[page][s.tab]!.map(([key, label]) => (
                  <CtSeg key={key} data-act="filter" data-filter={key} aria-pressed={s.filter === key} tone={s.filter === key ? 'primary' : 'plain'} onClick={() => patch({ filter: key, page: 1 })}>
                    {label} <Box component="span" sx={{ opacity: 0.8 }}>{cur.data?.counts[key] ?? 0}</Box>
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
          <Box component="nav" aria-label="페이지" sx={{ flex: 'none', display: 'flex', justifyContent: 'flex-end', height: 37, borderTop: 1, borderColor: 'divider' }}>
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
        }
      >
        {cur.isError && !cur.data && <ErrorLine sx={{ m: 1.5 }}>{(cur.error as { message?: string }).message || '목록을 불러오지 못했습니다'}</ErrorLine>}
        {usersTab
          ? (items as AdminUserResponse[]).map((u) => (
              <Row
                key={u.id}
                rowKey={userKey(u.id)}
                opened={has(userKey(u.id))}
                onClick={() => open(userKey(u.id))}
                main={u.nickname}
                sub={`${u.identification || '아이디 없음'} · 장비 ${u.deviceCount} / ${u.workerLimit} · 가입 ${dayText(u.createdAt)}`}
                tags={
                  <>
                    {u.id === auth?.id && <Tag>나</Tag>}
                    {u.perms.includes(PERM_ADMIN) && <Tag tone="primary">관리자</Tag>}
                    {!!u.suspendedAt && <Tag tone="error">정지</Tag>}
                    {!u.perms.includes(PERM_WORKER_REGISTER) && <Tag tone="dim">등록 막힘</Tag>}
                  </>
                }
              />
            ))
          : (items as DeviceResponse[]).map((d) => <DeviceRow key={d.mainKey} d={d} admin={admin} opened={has(deviceKey(d.mainKey))} onClick={() => open(deviceKey(d.mainKey))} />)}
        {!cur.isPending && !cur.isError && !items.length && (
          <Empty>{s.q || s.filter !== 'all' ? '조건에 맞는 항목이 없습니다' : usersTab ? '회원이 없습니다' : '등록된 장비가 없습니다'}</Empty>
        )}
        {cur.isPending && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
      </CardBody>
      {moving && !copy && <DeviceMoveDialog admin={admin} devices={openDevices} onClose={() => setMoving(false)} />}
    </AdminFrame>
  )
}

// 장비 줄 — 목록 카드와 회원 카드가 같이 씀
export function DeviceRow({ d, admin, owner = admin, opened, onClick }: { d: DeviceResponse; admin: boolean; owner?: boolean; opened?: boolean; onClick(): void }) {
  const labels = d.instances.map((i) => i.label).filter(Boolean)
  const sub = [owner && `주인 ${d.ownerNickname ?? d.ownerId}`, labels.length ? labels.join(', ') : `인스턴스 ${d.instances.length}`].filter(Boolean).join(' · ')
  const state = deviceState(d.instances)
  return (
    <Row
      rowKey={deviceKey(d.mainKey)}
      opened={opened}
      onClick={onClick}
      dot={<Dot on={state === 'on'} />}
      main={d.mainKey}
      sub={sub}
      tags={<Tag tone={state === 'on' ? 'success' : state === 'off' ? 'plain' : 'dim'}>{deviceStateText(d.instances)}</Tag>}
    />
  )
}
