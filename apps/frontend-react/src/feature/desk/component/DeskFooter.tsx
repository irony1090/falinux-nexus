import { Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, Divider, ListSubheader, Menu, MenuItem, TextField, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiAccountOutline, mdiChevronDown, mdiPencilOutline, mdiPlus, mdiTrashCanOutline } from '@mdi/js'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import logoUrl from '@/assets/logo.svg'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore } from '@/common/util/useStore'
import { useAuth } from '@/feature/user/store/useAuth'
import { openAccount, openSettings } from '@/feature/user/store/accountUi.store'
import { adminLinks } from '@/feature/admin/adminLinks'
import { PushBell } from '@/feature/push/PushBell'
import * as api from '../api/desk.api'
import { footRing, useFootLayer } from '../footFocus'
import { boardsStore, deskStore, loadBoards, notify } from '../store/desk.store'

// 아래 줄 알약(시안 가 v3): 왼쪽 모서리 = 탁자 고르기, 오른쪽 모서리 = 계정. 화면 모서리에 닿는 끝은 곧게(찰떡)
// 초대 링크 손님 = 탁자 이름만 + 나가기(탁자 목록·만들기는 회원 전용 API라 403)
export const boardPath = (hash: string) => `/b/${hash}`
// 기본 탁자는 이름이 비어 있음(서버가 만들 때)
export const boardName = (b: { name: string; isDefault: boolean }) => b.name || (b.isDefault ? '기본 탁자' : '이름 없는 탁자')

// 왼쪽 알약의 Nexus 로고(테마와 상관없이 같은 그림)
export const PillLogo = () => <Box component="img" src={logoUrl} alt="" data-logo="" sx={{ width: 20, height: 20, flex: 'none' }} />

// onClick이 없으면 누를 수 없는 라벨. lead = 알약 안 왼쪽의 앞 칸(뒤 칸과 1px 선으로 나눔, 알림 칸)
export function CornerPill({ side, children, onClick, label, lead }: { side: 'l' | 'r'; children: ReactNode; onClick?: (el: HTMLElement) => void; label?: string; lead?: ReactNode }) {
  const body = { gap: 0.75, pl: side === 'l' ? 1.75 : 2, pr: side === 'l' ? 2 : 1.75, fontSize: 12, fontWeight: 500 }
  return (
    <Box
      data-board-ui=""
      data-corner-pill={side}
      sx={(t) => ({
        // 바닥·옆에서 8px 띄움(12-05 사용자 안 나): 위 안쪽만 크게(높이 34 - 아래 10 = 24, 999px면 브라우저가 네 모서리를 함께 줄여 아래 둥글기가 사라짐), 나머지 10px
        display: 'inline-flex', alignItems: 'stretch', height: 34, mb: 1, bgcolor: 'background.paper', border: 1, borderColor: t.palette.divider, overflow: 'hidden',
        ...(side === 'l' ? { ml: 1, borderRadius: '10px 24px 10px 10px' } : { mr: 1, borderRadius: '24px 10px 10px 10px' }),
        ...footRing(t, side),
      })}
    >
      {lead}
      {lead && <Box aria-hidden sx={{ flex: 'none', width: '1px', bgcolor: 'divider' }} />}
      {onClick ? (
        <ButtonBase data-foot-stop="" aria-label={label} onClick={(e) => onClick(e.currentTarget)} sx={{ ...body, '&:hover': { bgcolor: 'action.hover' } }}>
          {children}
        </ButtonBase>
      ) : (
        <Box component="span" sx={{ ...body, display: 'inline-flex', alignItems: 'center' }}>
          {children}
        </Box>
      )}
    </Box>
  )
}

export function BoardPill() {
  const { guest } = useAuth()
  return guest ? <GuestBoardPill /> : <MemberBoardPill />
}

// 손님: 지금 탁자 이름만. `/`(기본 탁자)로 오면 든 탁자로 보내고, 든 곳이 없으면 안내
function GuestBoardPill() {
  const desk = useStore(deskStore)
  const { shared, loaded } = useStore(boardsStore)
  const { hash: param } = useParams()
  const navigate = useNavigate()
  const first = shared[0]?.hash
  useEffect(() => {
    if (!param && loaded && first) navigate(boardPath(first), { replace: true })
  }, [param, loaded, first, navigate])
  const owner = shared.find((s) => s.hash === desk.hash)
  return (
    <>
      <CornerPill side="l">
        <PillLogo />
        {desk.board && (
          <Box component="span" data-guest-board="" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            {boardName(desk.board)}
            {owner && ` (${owner.ownerNickname})`}
          </Box>
        )}
      </CornerPill>
      {!param && loaded && !first && (
        <Typography data-guest-empty="" sx={{ position: 'fixed', top: '50%', left: 16, right: 16, textAlign: 'center', transform: 'translateY(-50%)', wordBreak: 'keep-all' }}>
          볼 수 있는 탁자가 없습니다. 초대 링크로 다시 들어오세요.
        </Typography>
      )}
    </>
  )
}

function MemberBoardPill() {
  const desk = useStore(deskStore)
  const { mine, shared } = useStore(boardsStore)
  const navigate = useNavigate()
  const [el, setEl] = useState<HTMLElement | null>(null)
  useFootLayer(!!el, () => setEl(null))
  const go = (hash: string) => {
    setEl(null)
    navigate(boardPath(hash))
  }
  const create = async () => {
    setEl(null)
    try {
      const b = await api.createBoard(`탁자 ${mine.length + 1}`)
      await loadBoards()
      navigate(boardPath(b.hash))
    } catch (e) {
      notify((e as { message?: string })?.message ?? '탁자를 만들지 못했습니다')
    }
  }
  const owner = shared.find((s) => s.hash === desk.hash)
  // 탁자 이름 바꾸기·지우기(12-08): 지금 보는 내 탁자만, 기본 탁자는 둘 다 없음(RQ1·DQ1)
  const cur = mine.find((b) => b.hash === desk.hash && !b.isDefault)
  const named = mine.find((b) => b.hash === desk.hash) ?? owner ?? desk.board // 이름은 목록 것(바꾸면 목록만 다시 읽음)
  const [dlg, setDlg] = useState<'rename' | 'delete' | null>(null)
  const open = (d: 'rename' | 'delete') => {
    setEl(null)
    setDlg(d)
  }
  return (
    <>
      <CornerPill side="l" label="탁자 고르기" onClick={setEl}>
        <PillLogo />
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
          {named ? boardName(named) : '탁자'}
          {owner && ` (${owner.ownerNickname})`}
        </Box>
        <MdiIcon path={mdiChevronDown} />
      </CornerPill>
      <Menu data-foot-layer="" anchorEl={el} open={!!el} onClose={() => setEl(null)} anchorOrigin={{ vertical: 'top', horizontal: 'left' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}>
        <ListSubheader sx={{ lineHeight: '32px' }}>내 탁자</ListSubheader>
        {mine.map((b) => (
          <MenuItem key={b.hash} selected={b.hash === desk.hash} onClick={() => go(b.hash)} sx={{ fontSize: 13 }}>
            {boardName(b)}
          </MenuItem>
        ))}
        <MenuItem onClick={() => void create()} sx={{ fontSize: 13, gap: 1 }}>
          <MdiIcon path={mdiPlus} /> 새 탁자
        </MenuItem>
        {shared.length > 0 && <Divider />}
        {shared.length > 0 && <ListSubheader sx={{ lineHeight: '32px' }}>나를 넣은 탁자</ListSubheader>}
        {shared.map((b) => (
          <MenuItem key={b.hash} selected={b.hash === desk.hash} onClick={() => go(b.hash)} sx={{ fontSize: 13 }}>
            {boardName(b)}
            <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
              {b.ownerNickname}
            </Typography>
          </MenuItem>
        ))}
        {cur && <Divider />}
        {cur && (
          <MenuItem data-board-rename="" onClick={() => open('rename')} sx={{ fontSize: 13, gap: 1 }}>
            <MdiIcon path={mdiPencilOutline} /> 이 탁자 이름 바꾸기
          </MenuItem>
        )}
        {cur && (
          <MenuItem data-board-delete="" onClick={() => open('delete')} sx={{ fontSize: 13, gap: 1, color: 'error.main' }}>
            <MdiIcon path={mdiTrashCanOutline} /> 이 탁자 지우기
          </MenuItem>
        )}
      </Menu>
      {cur && dlg === 'rename' && <RenameBoard board={cur} onClose={() => setDlg(null)} />}
      {cur && dlg === 'delete' && <DeleteBoard board={cur} cards={[...desk.cards.values()]} zones={desk.zones.length} onClose={() => setDlg(null)} />}
    </>
  )
}

const stopKeys = (e: { stopPropagation(): void }) => e.stopPropagation() // 창 안 키가 탁자 단축키로 새지 않게

// RQ2(빈 이름): 비워도 저장 = "이름 없는 탁자"로 보임. 상한 64자 = 서버 boardNameRequest
function RenameBoard({ board, onClose }: { board: api.Board; onClose(): void }) {
  const [name, setName] = useState(board.name)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (busy) return
    if (name.trim() === board.name) return onClose()
    setBusy(true)
    try {
      await api.renameBoard(board.hash, name.trim())
      await loadBoards()
      onClose()
    } catch (e) {
      notify((e as { message?: string })?.message ?? '이름을 바꾸지 못했습니다')
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-board-rename-dialog="" onKeyDown={stopKeys}>
      <DialogTitle sx={{ fontSize: 16 }}>탁자 이름 바꾸기</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus fullWidth size="small" value={name} placeholder="이름 없는 탁자" slotProps={{ htmlInput: { maxLength: 64 } }}
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
            e.preventDefault() // 창이 닫혀 포커스가 알약 단추로 돌아간 뒤 같은 Enter가 메뉴를 열지 않게(BT2)
            void save()
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>취소</Button>
        <Button data-board-rename-ok="" variant="contained" disabled={busy} onClick={() => void save()}>저장</Button>
      </DialogActions>
    </Dialog>
  )
}

// DQ2(확인 방법): 확인 창. 서버가 카드·구역을 같이 지우고 실행 중인 터미널 카드는 기본 탁자로 옮김 -> 지운 뒤 기본 탁자로
function DeleteBoard({ board, cards, zones, onClose }: { board: api.Board; cards: readonly api.Card[]; zones: number; onClose(): void }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const del = async () => {
    setBusy(true)
    try {
      await api.deleteBoard(board.hash)
      onClose()
      navigate('/', { replace: true })
      await loadBoards()
    } catch (e) {
      notify((e as { message?: string })?.message ?? '탁자를 지우지 못했습니다')
      setBusy(false)
    }
  }
  // BT3·D1: 모아 보기(root)는 늘 있어 빼고, 터미널은 실행 중이면 옮겨지므로 따로 셈(같은 카드를 지움·옮김으로 두 번 말하지 않게)
  const terms = cards.filter((c) => c.kind === 'terminal').length, n = cards.filter((c) => c.kind !== 'root' && c.kind !== 'terminal').length
  const lost = [n && `카드 ${n}장`, zones && `구역 ${zones}개`].filter(Boolean).join(', ')
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-board-delete-dialog="" onKeyDown={stopKeys}>
      <DialogTitle sx={{ fontSize: 16 }}>{boardName(board)} 지우기</DialogTitle>
      <DialogContent sx={{ fontSize: 14, wordBreak: 'keep-all' }}>
        {lost ? `${lost}${zones ? '가' : '이'} 같이 지워집니다. ` : terms ? '' : '빈 탁자입니다. '}
        {terms > 0 && `터미널 카드 ${terms}장은 실행 중이면 기본 탁자로 옮기고, 끝났으면 지웁니다. `}되돌릴 수 없습니다.
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={onClose}>취소</Button>
        <Button data-board-delete-ok="" variant="contained" color="error" disabled={busy} onClick={() => void del()}>지우기</Button>
      </DialogActions>
    </Dialog>
  )
}

// lead = 종 왼쪽에 더 넣을 칸(탁자의 전송, TP1). 뒤 칸과의 선은 그 칸이 그림
export function AccountPill({ lead }: { lead?: ReactNode }) {
  const { auth, guest, logout, loading } = useAuth()
  const [el, setEl] = useState<HTMLElement | null>(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useFootLayer(!!el, () => setEl(null))
  return (
    <>
      <CornerPill side="r" label="계정" onClick={setEl} lead={<>{lead}<PushBell /></>}>
        <MdiIcon path={mdiAccountOutline} />
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
          {auth?.nickname}
        </Box>
        {guest && (
          <Box component="span" data-guest-tag="" sx={(t) => ({ px: 1, borderRadius: '999px', lineHeight: '20px', fontSize: 11, color: t.color.share, bgcolor: alpha(t.color.share, 0.14) })}>
            손님
          </Box>
        )}
      </CornerPill>
      <Menu data-foot-layer="" anchorEl={el} open={!!el} onClose={() => setEl(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        {guest && <ListSubheader sx={{ lineHeight: '32px' }}>{auth?.nickname} · 손님</ListSubheader>}
        {!guest && [
          <MenuItem key="settings" data-act="settings" onClick={() => { setEl(null); openSettings() }} sx={{ fontSize: 13 }}>
            설정
          </MenuItem>,
          <MenuItem key="account" data-act="account" onClick={() => { setEl(null); openAccount() }} sx={{ fontSize: 13 }}>
            계정
          </MenuItem>,
          // 관리 페이지(F7, 관리 탁자)로 가기 — 권한 있는 것만
          ...adminLinks(auth?.perms ?? []).map((l) => (
            <MenuItem key={l.path} data-nav={l.page} selected={pathname === l.path} onClick={() => { setEl(null); navigate(l.path) }} sx={{ fontSize: 13 }}>
              {l.label}
            </MenuItem>
          )),
          ...(pathname !== '/' && !pathname.startsWith('/b/') ? [<MenuItem key="desk" data-nav="desk" onClick={() => { setEl(null); navigate('/') }} sx={{ fontSize: 13 }}>탁자로</MenuItem>] : []),
          <Divider key="div" />,
        ]}
        {/* 손님의 나가기도 같은 요청(DELETE /users/session) — 서버가 손님 계정까지 지움 */}
        <MenuItem disabled={loading} data-guest-leave={guest ? '' : undefined} onClick={() => void logout()} sx={{ fontSize: 13 }}>
          {guest ? '나가기' : '로그아웃'}
        </MenuItem>
      </Menu>
    </>
  )
}
