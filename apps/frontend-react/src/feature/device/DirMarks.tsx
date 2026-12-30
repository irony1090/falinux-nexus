import { Box, Dialog, DialogContent, DialogTitle, Divider, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, TextField } from '@mui/material'
import { mdiBookmark, mdiBookmarkOutline, mdiBookmarkPlusOutline, mdiBookmarkRemoveOutline, mdiClose, mdiPencilOutline } from '@mdi/js'
import { useState, type FormEvent, type SyntheticEvent } from 'react'
import { CtActions, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { runOn } from '@/feature/desk/cardActs'
import { splitInstance } from '@/feature/worker/api/worker.api'
import { addDirMark, deleteDirMark, MARK_NAME_MAX, renameDirMark, useDirMarks, type DirMark } from './dirMark.api'
import { lastName, samePath } from './pathText'

// 경로 북마크(vault REF-dir-marks.md): 경로 줄 왼쪽 묶음의 마지막 칸. 누르면 목록, 고르면 이 카드 안에서 그 폴더로

interface Props {
  cardId: number
  instance: string
  folderId: number
  cur: string | null // 지금 보는 폴더. null = 읽기 실패·읽는 중, "" = 드라이브 목록(둘 다 추가 못 함)
  win: boolean
  disabled: boolean // 조작 단계 미만
  onGo(path: string): void
}

// 포털이어도 React 사건은 경로 줄로 올라가 경로 입력이 열림 -> 메뉴·창에서 멈춤
const stop = (e: SyntheticEvent) => e.stopPropagation()
const still = { onClick: stop, onPointerDown: stop, onPointerUp: stop, onMouseDown: stop, onKeyDown: stop }

export function DirMarks({ cardId, instance, folderId, cur, win, disabled, onGo }: Props) {
  const { mainKey } = splitInstance(instance)
  const { data: marks, isError } = useDirMarks(mainKey)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [editing, setEditing] = useState<DirMark | null>(null)
  const here = cur ? marks?.find((m) => samePath(m.path, cur, win)) : undefined
  const close = () => setAnchor(null)
  const remove = (m: DirMark) => void runOn(cardId, () => deleteDirMark(mainKey, m.id))
  const toggleHere = () => {
    close()
    if (here) remove(here)
    else if (cur) void runOn(cardId, () => addDirMark(instance, folderId, cur))
  }
  const small = (act: string, title: string, icon: string, run: () => void) => (
    <IconButton
      size="small"
      data-mark-act={act}
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation() // 줄 누름(= 이동)으로 가지 않게
        run()
      }}
    >
      <MdiIcon path={icon} size={16} />
    </IconButton>
  )
  return (
    <>
      <CtSeg data-nav="marks" data-marked={here ? '1' : '0'} title="경로 북마크" aria-label="경로 북마크" disabled={disabled} onClick={(e) => setAnchor(e.currentTarget)}>
        <MdiIcon path={here ? mdiBookmark : mdiBookmarkOutline} size={15} />
      </CtSeg>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close} {...still} slotProps={{ list: { dense: true, sx: { width: 300, maxWidth: '100%' } } }}>
        <MenuItem data-mark-act={here ? 'remove-here' : 'add-here'} disabled={!cur || !marks} onClick={toggleHere}>
          <ListItemIcon>
            <MdiIcon path={here ? mdiBookmarkRemoveOutline : mdiBookmarkPlusOutline} size={18} />
          </ListItemIcon>
          <ListItemText>{here ? '이 폴더 북마크 빼기' : '이 폴더 북마크'}</ListItemText>
        </MenuItem>
        <Divider />
        {marks?.map((m) => (
          <MenuItem
            key={m.id}
            data-mark={m.path}
            selected={m === here}
            onClick={() => {
              close()
              if (m !== here) onGo(m.path)
            }}
            sx={{ pr: 1 }}
          >
            <ListItemText
              primary={m.name || lastName(m.path, win)}
              secondary={m.path}
              title={m.path}
              slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true, sx: (t) => ({ fontSize: 11, fontFamily: t.mono }) } }}
            />
            <Box component="span" sx={{ flex: 'none', ml: 1 }}>
              {small('rename', '이름 바꾸기', mdiPencilOutline, () => {
                close()
                setEditing(m)
              })}
              {small('remove', '북마크 빼기', mdiClose, () => remove(m))}
            </Box>
          </MenuItem>
        ))}
        {!marks?.length && <MenuItem disabled>{isError ? '북마크를 불러오지 못했습니다' : marks ? '북마크가 없습니다' : '불러오는 중'}</MenuItem>}
      </Menu>
      {editing && (
        <NameDialog
          mark={editing}
          auto={lastName(editing.path, win)}
          onClose={() => setEditing(null)}
          onSubmit={(name) => {
            setEditing(null)
            void runOn(cardId, () => renameDirMark(mainKey, editing.id, name))
          }}
        />
      )}
    </>
  )
}

function NameDialog({ mark, auto, onClose, onSubmit }: { mark: DirMark; auto: string; onClose(): void; onSubmit(name: string): void }) {
  const first = mark.name || [...auto].slice(0, MARK_NAME_MAX).join('') // maxLength는 미리 채운 값을 안 자름
  const [name, setName] = useState(first)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = name.trim()
    onSubmit(v === auto.trim() || (!mark.name && v === first.trim()) ? '' : v) // 폴더 이름 그대로면 자동으로 둠
  }
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-dialog="mark-name" {...still} slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      <DialogTitle sx={{ fontSize: 16 }}>북마크 이름</DialogTitle>
      <Box component="form" noValidate onSubmit={submit}>
        <DialogContent sx={{ pt: 1, pb: 0 }}>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="이름"
            value={name}
            helperText={`비우면 폴더 이름(${auto})`}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.target.select()}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off', maxLength: MARK_NAME_MAX }, formHelperText: { sx: { overflowWrap: 'anywhere' } } }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '999px' } }}
          />
        </DialogContent>
        <CtActions>
          <CtSeg big data-act="cancel" onClick={onClose}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-act="ok">
            확인
          </CtSeg>
        </CtActions>
      </Box>
    </Dialog>
  )
}
