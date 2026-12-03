import { Box, Dialog, DialogTitle, LinearProgress, useMediaQuery, useTheme } from '@mui/material'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { alertDialog, openDialog } from '@/common/dialog/dialog'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { getNode, invalidateNode, patchNode, type NodeResponse } from '@/feature/node/api/node.api'

const errText = (e: unknown, fallback: string) => (e as CatchErrorResponse)?.message || fallback

// 스크립트 내용 브라우저 편집(Vue ScriptEditDialog). CodeMirror는 아직 없어 고정폭 textarea
// 저장 버튼·Ctrl+S 모두 저장하고 계속 편집. 닫기(Esc·바깥·버튼)는 고친 내용이 있으면 확인
export function ScriptDialog({ node, readOnly, onClose }: { node: NodeResponse; readOnly?: boolean; onClose(): void }) {
  const theme = useTheme()
  const narrow = useMediaQuery(theme.breakpoints.down('sm'))
  const [original, setOriginal] = useState('')
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const dirty = text !== original
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  // 열 때마다 최신 내용을 새로 읽음(목록 캐시는 최대 1분 묵은 값)
  useEffect(() => {
    let live = true
    getNode(node.id).then(
      (res) => {
        if (!live) return
        setOriginal(res.content ?? '')
        setText(res.content ?? '')
        setLoading(false)
      },
      (e) => {
        if (!live) return
        closeRef.current()
        void alertDialog(errText(e, '내용을 불러오지 못했습니다'))
      },
    )
    return () => {
      live = false
    }
  }, [node.id])
  // 불러오는 동안은 편집 불가라 포커스가 안 들어간다 — 다 불러온 뒤 넣는다
  useEffect(() => {
    if (loading) return
    const el = area.current
    if (!el) return
    el.focus()
    el.setSelectionRange(0, 0)
  }, [loading])

  const save = async () => {
    if (readOnly || loading || saving || !dirty) return
    const content = text
    setSaving(true)
    try {
      await patchNode(node.id, { content: content === '' ? null : content })
      setOriginal(content)
      invalidateNode(node)
    } catch (e) {
      void alertDialog(errText(e, '저장하지 못했습니다'))
    } finally {
      setSaving(false)
    }
  }

  const close = async () => {
    if (saving) return
    if (!dirty) return onClose()
    const key = await openDialog({
      tone: 'warning',
      title: '저장하지 않은 내용',
      lines: ['저장하지 않고 닫으면 고친 내용이 사라집니다.'],
      buttons: [
        { key: 'keep', text: '계속 편집' },
        { key: 'drop', text: '저장하지 않고 닫기', tone: 'danger' },
      ],
    })
    if (key === 'drop') closeRef.current()
  }

  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation() // 탁자 단축키로 새지 않게
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
      e.preventDefault()
      void save()
    }
  }
  // Tab = 탭 글자(포커스를 옮기지 않음). execCommand = 브라우저 되돌리기(Ctrl+Z)에 남음
  const onAreaKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || readOnly) return
    e.preventDefault()
    document.execCommand('insertText', false, '\t')
  }

  return (
    <Dialog
      open
      onClose={() => void close()}
      onKeyDown={onKey}
      fullScreen={narrow}
      fullWidth
      maxWidth="md"
      data-dialog="edit"
      slotProps={{ paper: { sx: { overflow: 'hidden', height: narrow ? undefined : 640 } } }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, fontSize: 16, pb: 1 }}>
        <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {node.name}
        </Box>
        {readOnly && <Box component="span" sx={{ flex: 'none', fontSize: 13, color: 'text.secondary' }}>읽기만</Box>}
        {dirty && <Box component="span" data-dirty="" sx={{ flex: 'none', fontSize: 13, color: 'warning.main' }}>수정됨</Box>}
      </DialogTitle>
      <Box sx={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', mx: 2 }}>
        <Box
          component="textarea"
          ref={area}
          value={text}
          aria-label="스크립트 내용"
          placeholder={loading ? '' : '#!/bin/bash'}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          readOnly={readOnly || loading}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
          onKeyDown={onAreaKey}
          sx={(t) => ({
            flex: 1, minWidth: 0, resize: 'none', p: 1.25, fontFamily: t.mono, fontSize: 13, lineHeight: 1.55, tabSize: 4, whiteSpace: 'pre',
            color: t.palette.text.primary, bgcolor: t.palette.background.paper, border: `1px solid ${t.palette.divider}`, borderRadius: '16px', outline: 'none',
            '&:focus': { borderColor: t.palette.primary.main },
          })}
        />
        {(loading || saving) && <LinearProgress sx={{ position: 'absolute', left: 16, right: 16, top: 0, height: 2 }} />}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 1, mt: 1 }}>
        <Box component="span" sx={{ alignSelf: 'center', pl: 2, fontSize: 12, color: 'text.secondary' }}>
          {readOnly ? '' : 'Ctrl+S 저장'}
        </Box>
        <CtGroup edge="r" size="lg">
          <CtSeg big data-dialog-btn="close" disabled={saving} onClick={() => void close()}>
            닫기
          </CtSeg>
          {!readOnly && (
            <CtSeg big tone="primary" data-dialog-btn="save" disabled={loading || saving || !dirty} onClick={() => void save()}>
              저장
            </CtSeg>
          )}
        </CtGroup>
      </Box>
    </Dialog>
  )
}
