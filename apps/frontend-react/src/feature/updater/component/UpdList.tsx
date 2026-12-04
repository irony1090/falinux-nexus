import { Box, InputAdornment, TextField, useMediaQuery, useTheme } from '@mui/material'
import { mdiChevronLeft, mdiChevronRight, mdiMagnify, mdiPlus } from '@mdi/js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import { useAdminDesk } from '@/feature/admin/adminDesk'
import type { AdminCardProps } from '@/feature/admin/spec'
import { createBundle, createUpdDevice, useCommons, useUpdDevices, type CommonGroup, type UpdDevice } from '../api/updater.api'
import { useUpdRun } from '../hook/useUpdActions'
import { useUpdWatch } from '../hook/useUpdWatch'
import { freshKeys, listStore, patchList, pickTab, UPD_FILTERS, type UpdTab } from '../store/updUi'
import { NAME_PATTERN, NAME_PATTERN_MSG, pageNumbers } from '../util/updCommon'
import { commonKey, devKey, timeText } from '../util/updKey'
import { CardBox, Dot, Empty, ErrorLine, RowButton, RowText, Scroll, Tag } from './parts'
import { usePrompt } from './UpdPrompt'

// 검색어는 입력이 멈추고 이만큼 뒤에 보낸다
const Q_DELAY = 500
const SIZES = [10, 20, 50]
const NAME_RULE = { pattern: NAME_PATTERN, patternMsg: NAME_PATTERN_MSG }
const devSub = (d: UpdDevice) => [`빌드 ${d.buildCount}`, `인스턴스 ${d.instanceCount}`, d.memo].filter(Boolean).join(' · ')

// updater 목록 카드 — [장비 | 공용 묶음] · 검색 · 필터 · 쪽. 줄을 누르면 카드(vault REF-update-deploy.md "화면" 순서 1)
export function UpdList({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  useUpdWatch(!copy) // 늘 떠 있는 카드라 여기서 구독
  const desk = useAdminDesk()
  const theme = useTheme()
  const wide = useMediaQuery(theme.breakpoints.up('sm'))
  const { tab, q, filter, page, size } = useStore(listStore)
  const commons = tab === 'commons'
  const params = { q, f: filter, page, size }
  // 안 보는 탭은 개수만(size 1)
  const devQuery = useUpdDevices(commons ? { size: 1 } : params)
  const comQuery = useCommons(commons ? params : { size: 1 })
  const query = commons ? comQuery : devQuery
  const current = query.data
  const items = current?.items ?? []
  const total = current?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / size))
  // 서버가 쪽을 줄였으면 따라감(지난 응답을 보여 주는 동안은 제외)
  useEffect(() => {
    if (!copy && !query.isPlaceholderData && current && current.page !== listStore.get().page) patchList({ page: current.page })
  }, [copy, current, query.isPlaceholderData])

  const counts = (key: UpdTab) => {
    const d = key === 'devices' ? devQuery.data : comQuery.data
    return (key === tab ? d?.counts.all : d?.total) ?? 0
  }

  const [qInput, setQInput] = useState(q)
  const typed = useRef(false)
  useEffect(() => {
    if (copy || !typed.current) return
    const t = setTimeout(() => {
      if (qInput.trim() !== listStore.get().q) patchList({ q: qInput.trim(), page: 1 })
    }, Q_DELAY)
    return () => clearTimeout(t)
  }, [qInput, copy])
  // 탭을 바꾸면 검색어도 비워짐
  useEffect(() => {
    if (q !== qInput.trim()) setQInput(q)
    typed.current = false
  }, [q, tab]) // eslint-disable-line react-hooks/exhaustive-deps

  const [promptNode, prompt] = usePrompt()
  const { busy, message, run } = useUpdRun()
  // P1(보관·화면)은 updater가 없어 장비 루트를 손으로 만든다
  const addDevice = async () => {
    const v = await prompt({
      title: '장비 추가', ok: '추가', note: '만들면 updater 접속 키가 발급됩니다. 키를 updater.json에 넣고 실행하면 인스턴스가 붙습니다',
      fields: [{ key: 'mainKey', label: '메인키', placeholder: '예: fa24-PID', ...NAME_RULE }, { key: 'memo', label: '메모', placeholder: '선택', optional: true }],
    })
    if (!v) return
    await run(() => createUpdDevice(v.mainKey!, v.memo), (r) => {
      freshKeys.set(r.mainKey, r.apiKey)
      desk.open(devKey(r.mainKey))
    })
  }
  const addCommon = async () => {
    const v = await prompt({
      title: '공용 묶음 만들기', ok: '만들기', note: '여러 빌드가 steps.json의 uses로 함께 쓰는 파일 묶음입니다',
      fields: [{ key: 'name', label: '이름', placeholder: '예: nexus-worker', ...NAME_RULE }, { key: 'version', label: '버전', placeholder: '예: 261103_a', ...NAME_RULE }],
    })
    if (!v) return
    await run(() => createBundle('common', v.name!, v.version!), () => desk.open(commonKey(v.name!, v.version!)))
  }

  const isOpen = (key: string) => desk.cards.some((c) => c.key === key)
  const range = total ? `${(page - 1) * size + 1}–${Math.min(page * size, total)} / ${total}` : '0건'
  const goPage = (p: number) => patchList({ page: Math.max(1, Math.min(pages, p)) })

  return (
    <AdminFrame cardKey={cardKey} title="목록" onClose={onClose}>
      <CardBox onPick={onPick} data-upd-list="">
        {/* 탭 = 왼쪽 벽 묶음, 추가 = 오른쪽 벽 묶음 */}
        <Box sx={(t) => ({ flex: 'none', display: 'flex', justifyContent: 'space-between', gap: 1, height: 37, borderBottom: `1px solid ${t.palette.divider}` })}>
          <CtGroup edge="l" size="lg" role="group" aria-label="목록 종류" sx={{ height: 36, fontSize: 13 }}>
            {(['devices', 'commons'] as const).map((k) => (
              <CtSeg key={k} data-tab={k} tone={tab === k ? 'primary' : 'plain'} aria-pressed={tab === k} onClick={() => pickTab(k)} sx={{ px: 1.5 }}>
                {k === 'devices' ? '장비' : '공용 묶음'} <Box component="span" sx={{ fontSize: 11, opacity: 0.8 }}>{counts(k)}</Box>
              </CtSeg>
            ))}
          </CtGroup>
          <CtGroup edge="r" size="lg" sx={{ height: 36, fontSize: 12 }}>
            <CtSeg data-act={commons ? 'add-common' : 'add-device'} tone="primary" disabled={busy} onClick={() => void (commons ? addCommon() : addDevice())}>
              <MdiIcon path={mdiPlus} />
              {commons ? '공용 묶음' : '장비'}
            </CtSeg>
          </CtGroup>
        </Box>
        <Box sx={(t) => ({ flex: 'none', display: 'flex', flexDirection: 'column', gap: 1, py: 1.25, borderBottom: `1px solid ${t.palette.divider}` })}>
          <TextField
            type="search"
            size="small"
            fullWidth
            value={qInput}
            placeholder={commons ? '묶음 이름 검색' : '메인키·메모 검색'}
            onChange={(e) => {
              typed.current = true
              setQInput(e.target.value)
            }}
            onKeyDown={(e) => e.stopPropagation()}
            slotProps={{
              input: { startAdornment: <InputAdornment position="start"><MdiIcon path={mdiMagnify} /></InputAdornment>, sx: { borderRadius: '999px', fontSize: 13 } },
              htmlInput: { 'aria-label': '검색', 'data-upd-search': '' },
            }}
            sx={{ px: 1.25 }}
          />
          <Box sx={{ display: 'flex' }}>
            <CtGroup edge="l" role="group" aria-label="필터">
              {UPD_FILTERS[tab].map(([key, label]) => (
                <CtSeg key={key} data-filter={key} tone={filter === key ? 'primary' : 'plain'} aria-pressed={filter === key} onClick={() => patchList({ filter: key, page: 1 })}>
                  {label} <Box component="span" sx={{ opacity: 0.8 }}>{current?.counts[key] ?? 0}</Box>
                </CtSeg>
              ))}
            </CtGroup>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 12, color: 'text.secondary' }}>
            <Box component="span" data-upd-range="" sx={{ flex: 1, minWidth: 0, pl: 1.5 }}>
              {range}
            </Box>
            <span>한 페이지</span>
            <CtGroup edge="r" size="sm" role="group" aria-label="한 페이지 줄 수">
              {SIZES.map((n) => (
                <CtSeg key={n} data-size={n} tone={size === n ? 'primary' : 'plain'} aria-pressed={size === n} onClick={() => patchList({ size: n, page: 1 })} sx={{ minWidth: 34 }}>
                  {n}
                </CtSeg>
              ))}
            </CtGroup>
          </Box>
          {message && <ErrorLine sx={{ mx: 1.25 }}>{message}</ErrorLine>}
        </Box>

        <Scroll>
          {commons
            ? (items as CommonGroup[]).map((g) => (
                <Box key={g.name}>
                  <GroupHead name={g.name}>버전 {g.versions.length}</GroupHead>
                  {g.versions.map((b) => {
                    const key = commonKey(g.name, b.version)
                    return (
                      <RowButton key={b.version} data-row={key} open={isOpen(key)} onClick={() => desk.open(key)}>
                        <RowText mono main={b.version} sub={[`${b.fileCount}개 파일`, b.usedBy ? `사용 중 ${b.usedBy}` : '안 쓰임', timeText(b.updatedAt)].join(' · ')} />
                        <Tag wall tone={b.locked ? 'primary' : 'dim'}>{b.locked ? '잠김' : '수정 가능'}</Tag>
                      </RowButton>
                    )
                  })}
                </Box>
              ))
            : (items as UpdDevice[]).map((d) => {
                const key = devKey(d.mainKey)
                return (
                  <RowButton key={d.mainKey} data-row={key} open={isOpen(key)} onClick={() => desk.open(key)}>
                    <Dot on={d.instanceCount ? false : undefined} />
                    <RowText main={d.mainKey} sub={devSub(d)} />
                    <Tag wall tone="dim">{d.lastBuildAt ? timeText(d.lastBuildAt) : '빌드 없음'}</Tag>
                  </RowButton>
                )
              })}
          {query.isError && !current && <Empty>목록을 불러오지 못했습니다</Empty>}
          {current && !items.length && (
            <Empty>{q || filter !== 'all' ? '조건에 맞는 항목이 없습니다' : commons ? '공용 묶음이 없습니다' : '장비가 없습니다. 오른쪽 위 + 장비로 메인키를 추가합니다'}</Empty>
          )}
        </Scroll>

        <Box component="nav" aria-label="페이지" sx={(t) => ({ flex: 'none', display: 'flex', justifyContent: 'flex-end', height: 37, borderTop: `1px solid ${t.palette.divider}` })}>
          <CtGroup edge="r" size="lg" sx={{ height: 36, fontSize: 12 }}>
            <CtSeg data-page="prev" aria-label="이전 페이지" disabled={page <= 1} onClick={() => goPage(page - 1)} sx={{ minWidth: 36 }}>
              <MdiIcon path={mdiChevronLeft} size={18} />
            </CtSeg>
            {pageNumbers(page, pages, wide).map((p, i) =>
              p === null ? (
                <CtSeg key={`gap${i}`} sx={{ minWidth: 20, px: 0.5, opacity: 0.6 }}>
                  …
                </CtSeg>
              ) : (
                <CtSeg key={p} data-page={p} tone={p === page ? 'primary' : 'plain'} aria-current={p === page ? 'page' : undefined} onClick={() => goPage(p)} sx={{ minWidth: 32, px: 0.75 }}>
                  {p}
                </CtSeg>
              ),
            )}
            <CtSeg data-page="next" aria-label="다음 페이지" disabled={page >= pages} onClick={() => goPage(page + 1)} sx={{ minWidth: 36 }}>
              <MdiIcon path={mdiChevronRight} size={18} />
            </CtSeg>
          </CtGroup>
        </Box>
      </CardBox>
      {promptNode}
    </AdminFrame>
  )
}

function GroupHead({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Box sx={(t) => ({ display: 'flex', alignItems: 'baseline', gap: 1, px: 1.5, py: 0.75, borderBottom: `1px solid ${t.palette.divider}`, fontSize: 12, fontWeight: 700 })}>
      <Box component="span" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</Box>
      <Box component="span" sx={{ flex: 'none', fontWeight: 500, color: 'text.secondary' }}>{children}</Box>
    </Box>
  )
}
