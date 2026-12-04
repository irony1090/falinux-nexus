import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { PERM_ADMIN, PERM_WORKER_REGISTER } from '@/feature/user/api/user.api'
import { authStore } from '@/feature/user/store/auth.store'
import { adminDeleteUser, adminPatchUser, adminSuspendUser, type AdminUserPatch } from '../api/device.api'
import { useAdminDevices, useDeviceSignals, useMemberUser } from '../api/queries'
import { useRun } from '../hook/useRun'
import { deviceKey, userIdOf } from '../key'
import { dayText } from '../util/member.util'
import { AccountEditDialog } from './AccountEditDialog'
import { DeviceRow } from './ListCard'
import { ask, CardBody, CardFooter, Empty, ErrorLine, Fields, Label, Section, Value, WallGroup } from './parts'

// 회원 카드(관리자, 옛 Vue MemberUserTile.vue): 상태·상한·권한 + 그 회원 장비 줄(누르면 장비 카드, 화-8(회원 -> 장비)) + 정지·삭제 — 회원-5(관리자 화면)
export function UserCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const id = userIdOf(cardKey)
  const { open, close, has } = useAdminDesk()
  const me = useStore(authStore).auth?.id === id
  const client = useQueryClient()
  const userQuery = useMemberUser(id)
  const devicesQuery = useAdminDevices({ owner: id, size: 0 })
  useDeviceSignals()
  const u = userQuery.data
  const devices = devicesQuery.data?.items ?? []
  const isAdmin = !!u?.perms.includes(PERM_ADMIN)
  const canReg = !!u?.perms.includes(PERM_WORKER_REGISTER)
  const { busy, message, run } = useRun(copy)
  const [editing, setEditing] = useState(false)

  // 지워진 대상(404) = 카드를 닫음 — 주소-5(없는 대상)
  const gone = (userQuery.error as CatchErrorResponse | null)?.status === 404
  useEffect(() => {
    if (gone && !copy) close(cardKey)
  }, [gone, copy])

  const patch = (p: AdminUserPatch) => run(() => adminPatchUser(id, p))
  const stepLimit = (d: number) => {
    const n = (u?.workerLimit ?? 0) + d
    if (n >= 0 && n <= 1000) patch({ workerLimit: n })
  }

  const suspend = async () => {
    if (!u) return
    const on = !u.suspendedAt
    const lines = on ? ['로그인과 이 회원 장비의 worker 접속을 막습니다. 데이터는 남습니다.', '지금 열린 화면과 붙어 있는 worker 연결도 끊깁니다.'] : ['다시 로그인하고 worker가 접속할 수 있게 합니다.']
    if (await ask(`${u.nickname} ${on ? '정지' : '정지 해제'}`, lines, on ? '정지' : '해제')) run(() => adminSuspendUser(id, on))
  }
  const remove = async () => {
    if (!u) return
    const lines = ['회원과 그 회원의 폴더·스크립트·실행 기록·장비·공유를 모두 지웁니다. 되돌릴 수 없습니다.', '실행 중인 process가 있으면 지울 수 없습니다.']
    if (!(await ask(`${u.nickname} 삭제`, lines, '삭제', 'error'))) return
    run(
      () => adminDeleteUser(id),
      () => {
        client.removeQueries({ queryKey: ['ADMIN', 'USER', id] }) // 닫히기 전에 다시 읽어 404를 내지 않게
        close(cardKey)
      },
    )
  }

  const state = u?.suspendedAt ? { text: '정지', color: 'error.main' } : isAdmin ? { text: '관리자', color: 'primary.main' } : { text: '회원', color: 'text.primary' }
  const note = me ? '자기 자신은 정지·삭제·관리자 해제를 못 합니다' : u?.suspendedAt ? '정지 중: 로그인·worker 접속 막힘' : '정지하면 로그인·worker 접속이 바로 끊깁니다'

  return (
    <AdminFrame cardKey={cardKey} title={u?.nickname ?? `#${id}`} sub="회원" onClose={onClose}>
      <CardBody
        onPick={onPick}
        footer={
          u && (
            <CardFooter note={note}>
              <CtSeg big tone="error" data-act="suspend" disabled={busy || me} onClick={() => void suspend()}>
                {u.suspendedAt ? '정지 해제' : '정지'}
              </CtSeg>
              <CtSeg big tone="danger" data-act="delete" disabled={busy || me} onClick={() => void remove()}>
                삭제
              </CtSeg>
            </CardFooter>
          )
        }
      >
        {!u && userQuery.isError && <Empty>회원을 찾을 수 없습니다(지워졌을 수 있습니다)</Empty>}
        {u && (
          <>
            <Fields>
              <Label>상태</Label>
              <Value sx={{ color: state.color, fontWeight: 600 }}>{state.text}</Value>
              <Label>아이디</Label>
              <Value sx={u.identification ? undefined : { color: 'error.main' }}>{u.identification || '없음 · 로그인 불가'}</Value>
              <Label>가입</Label>
              <Value>{dayText(u.createdAt)}</Value>
              <Label>장비 상한</Label>
              <WallGroup label="장비 상한">
                <CtSeg data-act="limit-down" aria-label="상한 줄이기" disabled={busy || u.workerLimit <= 0} onClick={() => stepLimit(-1)}>
                  −
                </CtSeg>
                <CtSeg tone="txt" data-limit="">{`${u.deviceCount} / ${u.workerLimit}`}</CtSeg>
                <CtSeg data-act="limit-up" aria-label="상한 늘리기" disabled={busy} onClick={() => stepLimit(1)}>
                  +
                </CtSeg>
              </WallGroup>
              <Label>장비 등록</Label>
              <WallGroup label="장비 등록 권한">
                <CtSeg data-act="reg-on" aria-pressed={canReg} tone={canReg ? 'primary' : 'plain'} disabled={busy} onClick={() => !canReg && patch({ canRegister: true })}>
                  허용
                </CtSeg>
                <CtSeg data-act="reg-off" aria-pressed={!canReg} tone={canReg ? 'plain' : 'primary'} disabled={busy} onClick={() => canReg && patch({ canRegister: false })}>
                  막음
                </CtSeg>
              </WallGroup>
              <Label>관리자</Label>
              <WallGroup label="관리자 권한">
                <CtSeg data-act="admin-on" aria-pressed={isAdmin} tone={isAdmin ? 'primary' : 'plain'} disabled={busy || me} onClick={() => !isAdmin && patch({ admin: true })}>
                  예
                </CtSeg>
                <CtSeg data-act="admin-off" aria-pressed={!isAdmin} tone={isAdmin ? 'plain' : 'primary'} disabled={busy || me} onClick={() => isAdmin && patch({ admin: false })}>
                  아니오
                </CtSeg>
              </WallGroup>
              <Label>계정</Label>
              <CtGroup edge="r" sx={{ width: '100%', '& > *': { flex: 1 } }}>
                <CtSeg data-act="account-edit" disabled={busy} onClick={() => setEditing(true)}>
                  아이디·닉네임·비밀번호
                </CtSeg>
              </CtGroup>
            </Fields>
            {message && <ErrorLine sx={{ mx: 2, mb: 1 }}>{message}</ErrorLine>}
            <Section>장비 {devices.length}</Section>
            {devices.map((d) => (
              <DeviceRow key={d.mainKey} d={d} admin owner={false} opened={has(deviceKey(d.mainKey))} onClick={() => open(deviceKey(d.mainKey), cardKey)} />
            ))}
            {devicesQuery.isSuccess && !devices.length && <Empty>등록한 장비가 없습니다</Empty>}
          </>
        )}
      </CardBody>
      {editing && u && !copy && <AccountEditDialog user={u} me={me} onClose={() => setEditing(false)} />}
    </AdminFrame>
  )
}
