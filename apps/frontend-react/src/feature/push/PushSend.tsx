import { Box, Dialog, DialogContent, DialogTitle, ListItemIcon, ListItemText, Menu, MenuItem, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiDotsVertical, mdiPencilOutline, mdiPlus, mdiTrashCanOutline } from '@mdi/js'
import { useEffect, useState } from 'react'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useFootLayer } from '@/feature/desk/footFocus'
import { EnvTextDialog } from '@/feature/env/EnvTextDialog'
import { ask, ErrorLine } from '@/feature/member/component/parts'
import { createSendKey, deleteSendKey, listPushTargets, listSendKeys, renameSendKey, type NewSendKey, type PushTarget, type SendKey } from './push.api'
import { checkSendKeyName, CURL_EXAMPLE, madeText, SEND_KEY_MAX, shortKey, STOP_HOOK_EXAMPLE, usedText } from './push.util'
import { PushAddEnv } from './PushAddEnv'
import { cut, errText, LineSub, LineTitle, PushLine, PushSec, useCopied } from './pushParts'

// 보내기 탭(회원만, 시안 ③): 송신 키(만들 때 한 번만 보임) · 보낼 수 있는 사람 · 보내기 예

type Dlg = { type: 'new' } | { type: 'rename'; k: SendKey } | { type: 'hook' } | { type: 'env'; key: string } | null

const pre = (t: { mono: string; palette: { text: { primary: string } } }) => ({
  m: 0, px: 1.5, py: 1, borderRadius: '10px', fontFamily: t.mono, fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre', overflowX: 'auto', bgcolor: alpha(t.palette.text.primary, 0.06),
} as const)

export function PushSend() {
  const [keys, setKeys] = useState<SendKey[] | null>(null)
  const [targets, setTargets] = useState<PushTarget[] | null>(null)
  const [fresh, setFresh] = useState<NewSendKey | null>(null) // 만든 직후 한 번만 보이는 키
  const [dlg, setDlg] = useState<Dlg>(null)
  const [menu, setMenu] = useState<{ el: HTMLElement; k: SendKey } | null>(null)
  useFootLayer(!!menu, () => setMenu(null))
  const [err, setErr] = useState('')
  const { done, copy } = useCopied(setErr)

  useEffect(() => {
    let alive = true
    listSendKeys()
      .then((k) => alive && setKeys(k))
      .catch((e) => alive && setErr(errText(e, '송신 키를 불러오지 못했습니다')))
    listPushTargets()
      .then((t) => alive && setTargets(t))
      .catch((e) => alive && setErr(errText(e, '보낼 수 있는 사람을 불러오지 못했습니다')))
    return () => {
      alive = false
    }
  }, [])

  const list = keys ?? []
  const full = list.length >= SEND_KEY_MAX

  const create = async (name: string) => {
    try {
      const k = await createSendKey(name.trim())
      setKeys((ks) => [...(ks ?? []), { id: k.id, name: k.name, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt }])
      setFresh(k)
      setErr('')
    } catch (e) {
      setErr(errText(e, '송신 키를 만들지 못했습니다'))
    }
    setDlg(null)
  }
  const rename = async (k: SendKey, name: string) => {
    try {
      const r = await renameSendKey(k.id, name.trim())
      setKeys((ks) => (ks ?? []).map((x) => (x.id === r.id ? r : x)))
      setFresh((f) => (f && f.id === r.id ? { ...f, name: r.name } : f))
      setErr('')
    } catch (e) {
      setErr(errText(e, '이름을 바꾸지 못했습니다'))
    }
    setDlg(null)
  }
  const remove = async (k: SendKey) => {
    if (!(await ask('송신 키 지우기', [`"${k.name}" 키를 지웁니다.`, '이 키로 보내던 곳은 더 이상 못 보냅니다.'], '지우기', 'error'))) return
    try {
      await deleteSendKey(k.id)
      setKeys((ks) => (ks ?? []).filter((x) => x.id !== k.id))
      setFresh((f) => (f && f.id === k.id ? null : f))
      setErr('')
    } catch (e) {
      setErr(errText(e, '송신 키를 지우지 못했습니다'))
    }
  }
  const act = (fn: () => void) => () => {
    setMenu(null)
    fn()
  }

  return (
    <Box data-push-send="">
      {err && <ErrorLine sx={{ m: 1 }}>{err}</ErrorLine>}

      <PushSec
        data-push-sendkey-count={list.length}
        right={
          <CtGroup edge="r" sx={{ height: 'auto' }}>
            <CtSeg tone="primary" data-act="sendkey-add" disabled={full || !keys} title={full ? `송신 키는 ${SEND_KEY_MAX}개까지입니다` : undefined} onClick={() => setDlg({ type: 'new' })} sx={{ '&.Mui-disabled': { pointerEvents: 'auto', cursor: 'default' } }}>
              <MdiIcon path={mdiPlus} size={14} />
              송신 키
            </CtSeg>
          </CtGroup>
        }
      >
        송신 키 {list.length} / {SEND_KEY_MAX}
      </PushSec>

      {fresh && (
        <Box
          data-push-newkey={fresh.id}
          sx={(t) => ({ ml: 1.5, my: 1, border: `1px solid ${t.palette.warning.main}`, borderRight: 0, borderRadius: '10px 0 0 10px', overflow: 'hidden' })}
        >
          <Typography sx={(t) => ({ px: 1.25, pt: 1, fontSize: 12, fontWeight: 600, color: t.palette.warning.main })}>이 키는 지금만 보입니다 — 닫으면 다시 볼 수 없습니다</Typography>
          <Box data-push-newkey-value={fresh.key} sx={(t) => ({ mx: 1.25, my: 0.75, fontFamily: t.mono, fontSize: 12, overflowWrap: 'anywhere', userSelect: 'all' })}>
            {fresh.key}
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <CtGroup edge="r">
              <CtSeg data-act="newkey-copy" onClick={() => copy('newkey', fresh.key)}>
                {done === 'newkey' ? '복사됨' : '복사'}
              </CtSeg>
              <CtSeg tone="primary" data-act="newkey-env" onClick={() => setDlg({ type: 'env', key: fresh.key })}>
                환경 변수에 넣기…
              </CtSeg>
              <CtSeg
                data-act="newkey-close"
                onClick={(e) => {
                  // 누른 단추가 사라지면 포커스가 body로 빠져 패널이 Esc를 못 받음(FocusTrap은 50ms 뒤에야 되돌림) -> 먼저 패널 안으로
                  e.currentTarget.closest('[data-push-send]')?.querySelector<HTMLElement>('[data-act=sendkey-add]')?.focus()
                  setFresh(null)
                }}
              >
                닫기
              </CtSeg>
            </CtGroup>
          </Box>
        </Box>
      )}

      {keys && !list.length && !fresh && <Typography sx={{ px: 1.5, py: 1.5, fontSize: 12, color: 'text.secondary' }}>송신 키가 없습니다 — ＋ 송신 키로 만듭니다</Typography>}
      {list.map((k) => (
        <PushLine
          key={k.id}
          data-push-sendkey={k.id}
          end={
            <CtGroup edge="r" sx={{ height: 26 }}>
              <CtSeg data-act="sendkey-menu" aria-label="송신 키 메뉴" onClick={(e) => setMenu({ el: e.currentTarget, k })} sx={{ minWidth: 28, ...(menu?.k.id === k.id && { bgcolor: 'action.selected' }) }}>
                <MdiIcon path={mdiDotsVertical} size={14} />
              </CtSeg>
            </CtGroup>
          }
        >
          <LineTitle>{k.name}</LineTitle>
          <LineSub sx={cut}>
            {madeText(k.createdAt)} · {usedText(k.lastUsedAt)}
          </LineSub>
        </PushLine>
      ))}
      <Menu
        data-foot-layer=""
        open={!!menu}
        anchorEl={menu?.el}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ list: { dense: true, sx: { minWidth: 140 } } }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <MenuItem data-act="sendkey-rename" onClick={act(() => menu && setDlg({ type: 'rename', k: menu.k }))}>
          <ListItemIcon>
            <MdiIcon path={mdiPencilOutline} />
          </ListItemIcon>
          <ListItemText>이름 변경</ListItemText>
        </MenuItem>
        <MenuItem data-act="sendkey-delete" onClick={act(() => menu && void remove(menu.k))} sx={{ color: 'error.main' }}>
          <ListItemIcon sx={{ color: 'inherit' }}>
            <MdiIcon path={mdiTrashCanOutline} />
          </ListItemIcon>
          <ListItemText>지우기</ListItemText>
        </MenuItem>
      </Menu>

      <PushSec>보낼 수 있는 사람{targets ? ` ${targets.length}` : ''}</PushSec>
      {targets && !targets.length && <Typography sx={{ px: 1.5, py: 1.5, fontSize: 12, color: 'text.secondary' }}>보낼 수 있는 사람이 없습니다</Typography>}
      {(targets ?? []).map((p) => (
        <PushLine
          key={p.pushKey}
          data-push-target={p.pushKey}
          end={
            <CtGroup edge="r" sx={{ height: 26 }}>
              <CtSeg data-act="target-copy" onClick={() => copy(`t:${p.pushKey}`, p.pushKey)}>
                {done === `t:${p.pushKey}` ? '복사됨' : '키 복사'}
              </CtSeg>
            </CtGroup>
          }
        >
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, minWidth: 0 }}>
            <LineTitle sx={{ flex: '0 1 auto', minWidth: 0 }}>{p.self ? '나' : p.nickname}</LineTitle>
            {p.zones.length > 0 && (
              <Box component="span" data-push-target-zones="" sx={(t) => ({ ...cut, flex: '1 1 0', minWidth: 0, fontSize: 11, color: t.color.share })}>
                {p.zones.join(' · ')}
              </Box>
            )}
          </Box>
          <LineSub sx={(t) => ({ fontFamily: t.mono })}>{shortKey(p.pushKey)}</LineSub>
        </PushLine>
      ))}

      <PushSec>보내기 예</PushSec>
      <Box sx={{ pl: 1.5, pb: 1 }}>
        <Box component="pre" data-push-example="" sx={(t) => ({ ...pre(t), borderRadius: '10px 0 0 10px' })}>
          {CURL_EXAMPLE}
        </Box>
        <LineSub sx={{ pt: 0.75, pr: 1.5 }}>NEXUS_PUSH_URL은 shell에 자동으로 들어감 · NEXUS_PUSH_KEY = 환경 변수 프리셋</LineSub>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', pt: 0.75 }}>
          <CtGroup edge="r">
            <CtSeg data-act="example-copy" onClick={() => copy('example', CURL_EXAMPLE)}>
              {done === 'example' ? '복사됨' : '예 복사'}
            </CtSeg>
            <CtSeg data-act="example-hook" onClick={() => setDlg({ type: 'hook' })}>
              Claude Stop 훅 예
            </CtSeg>
          </CtGroup>
        </Box>
      </Box>

      {dlg?.type === 'new' && <EnvTextDialog title="새 송신 키" label="이름" check={checkSendKeyName} onSubmit={create} onClose={() => setDlg(null)} />}
      {dlg?.type === 'rename' && <EnvTextDialog title="송신 키 이름 변경" label="이름" initial={dlg.k.name} check={checkSendKeyName} onSubmit={(n) => rename(dlg.k, n)} onClose={() => setDlg(null)} />}
      {dlg?.type === 'env' && <PushAddEnv value={dlg.key} onClose={() => setDlg(null)} />}
      {dlg?.type === 'hook' && <HookDialog onClose={() => setDlg(null)} />}
    </Box>
  )
}

// Claude Stop 훅 예 창 — 설정 파일에 붙여 넣는 JSON
function HookDialog({ onClose }: { onClose(): void }) {
  const [err, setErr] = useState('')
  const { done, copy } = useCopied(setErr)
  return (
    <Dialog open onClose={onClose} onKeyDown={(e) => e.stopPropagation()} maxWidth="sm" fullWidth data-dialog="push-hook" slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      <DialogTitle sx={{ fontSize: 16, pb: 1 }}>Claude Stop 훅 예</DialogTitle>
      <DialogContent sx={{ pb: 0 }}>
        <Typography sx={{ mb: 1.25, fontSize: 12, color: 'text.secondary' }}>Claude Code 설정 파일(~/.claude/settings.json)의 hooks에 넣으면 응답이 끝날 때마다 알림</Typography>
        <Box component="pre" data-push-hook="" sx={(t) => pre(t)}>
          {STOP_HOOK_EXAMPLE}
        </Box>
        {err && <ErrorLine sx={{ mt: 1 }}>{err}</ErrorLine>}
      </DialogContent>
      <CtActions>
        <CtSeg big data-dialog-btn="copy" onClick={() => copy('hook', STOP_HOOK_EXAMPLE)}>
          {done === 'hook' ? '복사됨' : '복사'}
        </CtSeg>
        <CtSeg big tone="primary" data-dialog-btn="close" onClick={onClose}>
          닫기
        </CtSeg>
      </CtActions>
    </Dialog>
  )
}
