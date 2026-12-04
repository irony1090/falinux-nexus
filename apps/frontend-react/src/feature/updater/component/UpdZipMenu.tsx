import { Box, ButtonBase, Popover, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { useState, type ReactNode } from 'react'
import { CtSeg } from '@/components/Chaltteok'
import { openDownload, zipUrl, type BundleDetail, type Ref } from '../api/updater.api'

// 전체 받기 — 빌드 = 범위별 그대로 / 합친 결과(updater가 받는 최종 모양) 고르기, 공용 묶음 = 바로 받기. 서버가 만들면서 보낸다
// CtSeg를 직접 돌려줌(아래 줄 CtGroup의 칸)
export function UpdZipMenu({ bundle, detail }: { bundle: Ref; detail?: BundleDetail }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  if (bundle.kind === 'common')
    return (
      <CtSeg data-act="zip" onClick={() => openDownload(zipUrl(bundle, false))}>
        전체 받기
      </CtSeg>
    )

  const d = detail
  const groups = d
    ? [
        ...d.uses.map((u) => ({ name: `common/${u.name}@${u.version}/`, n: u.files.length })),
        { name: 'main/', n: d.files.filter((f) => f.scope === 'main').length },
        { name: 'sub/', n: d.files.filter((f) => f.scope === 'sub').length },
      ]
    : []
  const merged = d ? new Set([...d.uses.flatMap((u) => u.files.map((f) => f.path)), ...d.files.filter((f) => f.scope === 'main').map((f) => f.path)]).size : 0
  const get = (m: boolean) => {
    setAnchor(null)
    openDownload(zipUrl(bundle, m))
  }
  return (
    <>
      <CtSeg data-act="zip" onClick={(e: React.MouseEvent<HTMLElement>) => setAnchor(e.currentTarget)}>
        전체 받기
      </CtSeg>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        onKeyDown={(e) => e.stopPropagation()}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{ paper: { sx: { width: 300, p: 0.75, display: 'flex', flexDirection: 'column', gap: 0.5 }, 'data-upd-zip': '' } as object }}
      >
        <Typography sx={{ mx: 1, my: 0.5, fontSize: 12, color: 'text.secondary' }}>
          {bundle.owner} / {bundle.version} — zip 하나로 받습니다
        </Typography>
        <Option act="zip-split" title="범위별로 그대로" onClick={() => get(false)}>
          {groups.map((g) => (
            <Box key={g.name} component="span" sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, fontSize: 12 }}>
              <Box component="code" sx={(t) => ({ fontFamily: t.mono, fontSize: 11 })}>{g.name}</Box>
              <span>{g.n ? `${g.n}개` : '비어 있음'}</span>
            </Box>
          ))}
          <Desc>공용·메인키·서브키가 나뉜 채로 남습니다</Desc>
        </Option>
        <Option act="zip-merged" title={`합친 결과 ${merged}개`} onClick={() => get(true)}>
          <Desc>공용을 먼저 깔고 메인키로 덮어쓴 최종 모양입니다. 같은 이름은 뒤의 것이 이깁니다</Desc>
        </Option>
      </Popover>
    </>
  )
}

function Option({ act, title, onClick, children }: { act: string; title: string; onClick(): void; children: ReactNode }) {
  return (
    <ButtonBase
      data-act={act}
      onClick={onClick}
      sx={(t) => ({ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 0.375, px: 1.5, py: 1.25, borderRadius: '10px', textAlign: 'left', bgcolor: alpha(t.palette.text.primary, 0.04), '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.1) } })}
    >
      <Box component="span" sx={{ fontSize: 13, fontWeight: 700 }}>{title}</Box>
      {children}
    </ButtonBase>
  )
}
const Desc = ({ children }: { children: ReactNode }) => (
  <Box component="span" sx={{ fontSize: 12, color: 'text.secondary' }}>{children}</Box>
)
