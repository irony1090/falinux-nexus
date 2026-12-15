import { Box, ButtonBase, InputAdornment, TextField, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiChevronLeft, mdiChevronRight, mdiConsoleNetworkOutline, mdiFolderNetwork, mdiMagnify, mdiPlus, mdiServerNetwork } from '@mdi/js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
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
import { DEV_LIST_KEY, deviceKey, kindOfKey, mainKeyOf, NEW_KEY, userKey } from '../key'
import { PAGE_TABS, SIZES, type MemberPage, type MemberTab } from '../util/list.util'
import { dayText, deviceState, deviceStateText, pageNumbers } from '../util/member.util'
import { DeviceMoveDialog } from './DeviceMoveDialog'
import { CardBody, Empty, ErrorLine, inputSx, Row, Tag } from './parts'

// 목록 카드(F7-Q4(목록 카드), 옛 Vue MemberList.vue): 탭(관리자만)·검색·필터·줄 수·쪽. 줄을 누르면 그 카드를 연다 — REF-member-ui.md 화-3(목록)·화-4(서버 목록)

const Q_DELAY = 500 // 검색어는 입력이 멈추고 이만큼 뒤에 보냄

// /admin = 회원(LIST_KEY)·장비(DEV_LIST_KEY) 카드 둘(AL(관리자 탁자 목록 셋), 탭 없음), /devices = 내 장비 하나. 접으면 요약 한 줄
export function ListCard({ cardKey, copy, onPick, folded, onFold }: AdminCardProps) {
  const { spec, cards } = useAdminDesk()
  const admin = spec.page === 'admin'
  const auth = useStore(authStore).auth
  const myCount = useMyDevices({ size: 1 }, !admin).data?.total ?? 0 // 내 장비 개수(검색과 무관) — "N / 상한"
  // 주소 일괄 변경 대상 = 열린 장비 카드(이동-Q1(대상), REF-device-move.md)
  const openMains = cards.filter((c) => kindOfKey(c.key) === 'device').map((c) => mainKeyOf(c.key)).sort()
  const openDevices = useMemberDeviceList(openMains, admin)
  const move: MoveTarget = { devices: openDevices, label: '열린 장비 supervisor 주소 변경', offTitle: '열린 장비 카드에 접속 중인 instance가 없습니다' }
  const tab: MemberTab = cardKey === DEV_LIST_KEY ? 'devices' : 'users'
  const userCounts = useAdminUsers({ size: 1 }, admin && tab === 'users').data?.counts // 머리 띠 개수·접힘 요약 = 검색과 무관한 전체
  const devCounts = useAdminDevices({ size: 1 }, admin && tab === 'devices').data?.counts
  if (!admin) {
    const mine = `${myCount} / ${auth?.workerLimit ?? 0}`
    return (
      <AdminFrame cardKey={cardKey} title="내 장비" sub={mine} folded={folded} onFold={onFold} summary={`등록 ${mine}`}>
        <MemberListBody copy={copy} onPick={onPick} move={move} />
      </AdminFrame>
    )
  }
  const c = tab === 'users' ? userCounts : devCounts
  const summary = !c ? '불러오는 중…' : tab === 'users' ? `관리자 ${c.admin ?? 0} · 정지 ${c.suspended ?? 0} · 등록 막힘 ${c.noreg ?? 0}` : `접속 중 ${c.on ?? 0} · 꺼짐 ${c.off ?? 0} · 기록 없음 ${c.none ?? 0}`
  return (
    <AdminFrame cardKey={cardKey} title={tab === 'users' ? '회원' : '장비'} sub={c ? String(c.all ?? 0) : undefined} folded={folded} onFold={onFold} summary={summary} actions={tab === 'devices' && <DeviceHeadActions move={move} copy={copy} />}>
      <MemberListBody copy={copy} onPick={onPick} move={move} tab={tab} />
    </AdminFrame>
  )
}

// /admin 장비 목록 카드 머리 띠: [주소 변경][대신 등록](AL-2(주소 변경) — 탭이 있던 몸통 맨 위 줄에서 옮김)
function DeviceHeadActions({ move, copy }: { move: MoveTarget; copy: boolean }) {
  const { open } = useAdminDesk()
  const [moving, setMoving] = useState(false)
  const moveOn = move.devices.some((d) => d.instances.some((i) => i.online))
  const btn = { gap: 0.5, px: 1.25, fontSize: 12, whiteSpace: 'nowrap', '&:hover': { bgcolor: 'action.selected' }, ...offTitleSx } as const
  return (
    <>
      <ButtonBase data-act="move" aria-label={move.label} title={moveOn ? move.label : move.offTitle} disabled={!moveOn} onClick={() => setMoving(true)} sx={{ ...btn, pl: 1.5, color: moveOn ? 'text.primary' : 'text.disabled' }}>
        <MdiIcon path={mdiServerNetwork} size={14} />
        주소 변경
      </ButtonBase>
      <ButtonBase data-act="add" title="상한·권한과 상관없이 등록" onClick={() => open(NEW_KEY, DEV_LIST_KEY)} sx={(t) => ({ ...btn, fontWeight: 600, bgcolor: t.palette.primary.main, color: t.palette.primary.contrastText, '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.85) } })}>
        <MdiIcon path={mdiPlus} size={14} />
        대신 등록
      </ButtonBase>
      {moving && !copy && <DeviceMoveDialog admin devices={move.devices} onClose={() => setMoving(false)} />}
    </>
  )
}

// 주소 일괄 변경: devices = 바꿀 대상(접속 중 instance가 하나도 없으면 꺼짐), what = 창 안내 글의 대상 이름
export type MoveTarget = { devices: DeviceResponse[]; label: string; offTitle: string; what?: string }

// 꺼진 칸에도 안내(title)가 뜨게 — MUI가 꺼진 버튼의 pointer-events를 없앰
const offTitleSx = { '&.Mui-disabled': { pointerEvents: 'auto', cursor: 'default' } } as const

// 목록 몸통(탭·검색·필터·줄 수·쪽 + 줄). 관리 탁자 목록 카드와 모아 보기 카드 `내 장비` 탭이 같이 씀.
// lead = 맨 위 줄 왼쪽(탭 대신 넣을 것), onDir·onUnreg = 장비 줄 끝의 장비 디렉토리 열기·미등록 process(탁자에서만)
// tab = 탭이 정해진 카드(/admin 회원·장비): 탭·맨 위 줄 없음(버튼은 카드 머리 띠)
export function MemberListBody({ copy, onPick, lead, move, onDir, onUnreg, tab }: { copy: boolean; onPick(): void; lead?: ReactNode; move: MoveTarget; onDir?(d: DeviceResponse): void; onUnreg?(d: DeviceResponse): void; tab?: MemberTab }) {
  const { spec, has, open } = useAdminDesk()
  const page = spec.page as MemberPage
  const admin = page === 'admin'
  const auth = useStore(authStore).auth
  const [s, patch] = useListState(page, tab)
  const usersTab = admin && s.tab === 'users'
  useDeviceSignals()

  const params = { q: s.q, f: s.filter, page: s.page, size: s.size }
  const users = useAdminUsers(usersTab ? params : { size: 1 }, admin)
  const adminDevs = useAdminDevices(usersTab ? { size: 1 } : params, admin)
  const myDevs = useMyDevices(params, !admin)
  const myAll = useMyDevices({ size: 1 }, !admin) // 등록 상한 판단(검색과 무관)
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

  const moveOn = move.devices.some((d) => d.instances.some((i) => i.online))
  const [moving, setMoving] = useState(false)

  const tabs: Array<[MemberTab, string, number]> = [
    ['users', '회원', (usersTab ? users.data?.counts.all : users.data?.total) ?? 0],
    ['devices', '장비', (usersTab ? adminDevs.data?.total : adminDevs.data?.counts.all) ?? 0],
  ]
  const range = total ? `${(s.page - 1) * s.size + 1}–${Math.min(s.page * s.size, total)} / ${total}` : '0건'
  const goPage = (p: number) => patch({ page: Math.max(1, Math.min(pages, p)) })

  return (
    <CardBody
        onPick={onPick}
        top={
          <Box sx={{ flex: 'none', borderBottom: 1, borderColor: 'divider' }}>
            {!tab && <Box sx={{ display: 'flex', alignItems: 'stretch', height: 36, borderBottom: 1, borderColor: 'divider' }}>
              {lead}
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
              <CtGroup edge="r" sx={{ height: 'auto' }}>
                <CtSeg data-act="move" aria-label={move.label} title={moveOn ? move.label : move.offTitle} disabled={!moveOn} onClick={() => setMoving(true)} sx={offTitleSx}>
                  <MdiIcon path={mdiServerNetwork} />
                  주소 변경
                </CtSeg>
                {!usersTab && (
                  <CtSeg tone="primary" data-act="add" title={addTitle} disabled={addOff} onClick={() => open(NEW_KEY)} sx={offTitleSx}>
                    <MdiIcon path={mdiPlus} />
                    {admin ? '대신 등록' : '장비 등록'}
                  </CtSeg>
                )}
              </CtGroup>
              {moving && !copy && <DeviceMoveDialog admin={admin} devices={move.devices} what={move.what} onClose={() => setMoving(false)} />}
            </Box>}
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
          : (items as DeviceResponse[]).map((d) => <DeviceRow key={d.mainKey} d={d} admin={admin} opened={has(deviceKey(d.mainKey))} onClick={() => open(deviceKey(d.mainKey), tab === 'devices' ? DEV_LIST_KEY : undefined)} onDir={onDir && (() => onDir(d))} onUnreg={onUnreg && (() => onUnreg(d))} />)}
        {!cur.isPending && !cur.isError && !items.length && (
          <Empty>{s.q || s.filter !== 'all' ? '조건에 맞는 항목이 없습니다' : usersTab ? '회원이 없습니다' : '등록된 장비가 없습니다'}</Empty>
        )}
        {cur.isPending && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
    </CardBody>
  )
}

// 장비 줄 — 목록 카드와 회원 카드가 같이 씀. onDir가 있으면 줄 끝 = 상태 + 장비 디렉토리 열기 + 미등록 process 한 묶음(찰떡: 줄 끝 묶음은 쪼개지 않음)
export function DeviceRow({ d, admin, owner = admin, opened, onClick, onDir, onUnreg }: { d: DeviceResponse; admin: boolean; owner?: boolean; opened?: boolean; onClick(): void; onDir?(): void; onUnreg?(): void }) {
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
      tags={!onDir && <Tag tone={state === 'on' ? 'success' : state === 'off' ? 'plain' : 'dim'}>{deviceStateText(d.instances)}</Tag>}
      end={
        onDir && (
          <CtGroup edge="r" size="sm" sx={{ alignSelf: 'center' }}>
            <CtSeg tone={state === 'on' ? 'success' : 'txt'} sx={state === 'none' ? { color: 'text.secondary' } : undefined}>
              {deviceStateText(d.instances)}
            </CtSeg>
            <CtSeg data-act="dir" aria-label="장비 디렉토리 열기" title={state === 'on' ? '장비 디렉토리 열기' : '접속 중인 instance가 없습니다'} disabled={state !== 'on'} onClick={onDir} sx={offTitleSx}>
              <MdiIcon path={mdiFolderNetwork} size={16} />
            </CtSeg>
            {onUnreg && (
              <CtSeg data-act="unregistered" aria-label="미등록 process" title={state === 'on' ? '미등록 process' : '접속 중인 instance가 없습니다'} disabled={state !== 'on'} onClick={onUnreg} sx={offTitleSx}>
                <MdiIcon path={mdiConsoleNetworkOutline} size={16} />
              </CtSeg>
            )}
          </CtGroup>
        )
      }
    />
  )
}
