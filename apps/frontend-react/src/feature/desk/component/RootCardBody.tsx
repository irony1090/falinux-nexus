import { Box, ButtonBase, CircularProgress, Typography } from '@mui/material'
import { mdiScriptTextOutline } from '@mdi/js'
import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { EnvTab } from '@/feature/env/EnvTab'
import { UnregisteredDialog } from '@/feature/device/UnregisteredDialog'
import type { DeviceResponse } from '@/feature/member/api/device.api'
import { useMemberDeviceList, useMyDevices } from '@/feature/member/api/queries'
import { MemberListBody, type MoveTarget } from '@/feature/member/component/ListCard'
import { useListChildren } from '@/feature/node/api/node.api'
import { authStore } from '@/feature/user/store/auth.store'
import { openScriptEdit } from '@/feature/folder/store/scriptEdit'
import { levelOf } from '@/feature/folder/util/rules'
import type { Card, CardKind } from '../api/desk.api'
import { openFrom, openOwnDeviceDir, pickOwnInstance } from '../cardActs'
import { KINDS, LEVEL } from '../kinds'
import { MemberHost } from './MemberCards'
import { useCardTitle } from '../useCardTitle'
import { ZoneNote } from './ZoneNote'

// 모아 보기 카드: 탭 넷(모음-2) = 카드 목록(종류별, 모음-3, 누르면 그 카드로 = 모음-4) + 내 루트 목록(폴더 카드를 여는 출발점) + 내 장비(내 장비 페이지 목록, REF-root-devices.md) + 환경 변수(REF-user-env.md)
type Tab = 'cards' | 'root' | 'devices' | 'env'

export function RootCardBody({ card, cards, onPick, onSelect, titleFor, tailFor, copy = false }: { card: Card; cards: readonly Card[]; onPick: (id: number) => void; onSelect?: () => void; titleFor?: (c: Card) => ReactNode | undefined; tailFor?: (c: Card) => ReactNode | undefined; copy?: boolean }) {
  const [tab, setTab] = useState<Tab>('cards')
  return (
    <Box data-board-ui="" onPointerDownCapture={onSelect} sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 탭 넷이 좁은 폭(240px)에 다 안 들어가면 가로 스크롤 */}
      <Box data-board-scroll="" sx={(t) => ({ flex: 'none', height: 28, display: 'flex', alignItems: 'center', overflowX: 'auto', scrollbarWidth: 'none', borderBottom: `1px solid ${t.palette.divider}` })}>
        <CtGroup edge="l" data-root-tabs="" sx={{ height: 28 }}>
          <CtSeg data-tab="cards" tone={tab === 'cards' ? 'accent' : 'plain'} onClick={() => setTab('cards')}>
            카드 목록
          </CtSeg>
          <CtSeg data-tab="root" tone={tab === 'root' ? 'accent' : 'plain'} onClick={() => setTab('root')}>
            내 루트
          </CtSeg>
          <CtSeg data-tab="devices" tone={tab === 'devices' ? 'accent' : 'plain'} onClick={() => setTab('devices')}>
            내 장비
          </CtSeg>
          <CtSeg data-tab="env" tone={tab === 'env' ? 'accent' : 'plain'} onClick={() => setTab('env')}>
            환경 변수
          </CtSeg>
        </CtGroup>
      </Box>
      {card.level >= LEVEL.owner && card.zoneId !== null && <ZoneNote text="구역 사람에게 보이지 않는 카드입니다." />}
      {tab === 'env' ? (
        <Box sx={{ flex: 1, minHeight: 0 }}>
          <EnvTab card={card} />
        </Box>
      ) : tab === 'devices' ? (
        <Box sx={{ flex: 1, minHeight: 0 }}>
          <MemberHost card={card}>
            <DeviceTab card={card} cards={cards} copy={copy} />
          </MemberHost>
        </Box>
      ) : (
        <Box data-board-scroll="" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
          {tab === 'cards' ? <CardList cards={cards} onPick={onPick} titleFor={titleFor} tailFor={tailFor} /> : <RootList card={card} />}
        </Box>
      )}
    </Box>
  )
}

// 내 장비 탭: 목록 몸통 + 맨 위 줄 왼쪽 개수 "N / 상한" + 줄 끝의 장비 디렉토리 열기·미등록 process.
// 미등록 process 창 = 이 카드에 고른 instance를 얹어 폴더 없이(주인 전용) 엶 -> 가져온 터미널 카드는 이 카드 옆(12-15 사용자)
// 주소 변경 대상(작업B-Q1(주소 변경 대상)) = 탁자에 열린 장비 상세 카드의 장비(접속 중 instance 전부) + 열린 장비 디렉토리 카드의 instance
function DeviceTab({ card, cards, copy }: { card: Card; cards: readonly Card[]; copy: boolean }) {
  const dirs = useMemo(() => new Set(cards.filter((c) => c.kind === 'device' && c.instance).map((c) => c.instance!)), [cards])
  const infos = useMemo(() => new Set(cards.filter((c) => c.kind === 'devinfo' && c.instance).map((c) => c.instance!)), [cards])
  const mains = useMemo(() => [...new Set([...infos, ...[...dirs].map((k) => k.slice(0, k.lastIndexOf('#')))])].sort(), [dirs, infos])
  const devices = useMemberDeviceList(mains, false).map((d) => (infos.has(d.mainKey) ? d : { ...d, instances: d.instances.filter((i) => dirs.has(i.instanceKey)) }))
  const count = useMyDevices({ size: 1 }, true).data?.total ?? 0
  const limit = useStore(authStore).auth?.workerLimit ?? 0
  const [unreg, setUnreg] = useState<Card>()
  const move: MoveTarget = { devices, label: '열린 장비 supervisor 주소 변경', offTitle: '열린 장비 상세·장비 디렉토리 카드에 접속 중인 instance가 없습니다', what: '열린 장비 상세·장비 디렉토리 카드' }
  const openUnreg = async (d: DeviceResponse) => {
    const key = await pickOwnInstance(d, '미등록 process')
    if (key) setUnreg({ ...card, instance: key, nodeId: null })
  }
  return (
    <>
      <MemberListBody
        copy={copy}
        onPick={() => {}}
        move={move}
        onDir={(d) => void openOwnDeviceDir(card, d)}
        onUnreg={(d) => void openUnreg(d)}
        lead={
          <Typography data-device-count="" noWrap sx={{ flex: '0 1 auto', minWidth: 0, alignSelf: 'center', pl: 1.5, pr: 0.5, fontSize: 12, color: 'text.secondary' }}>
            {count} / {limit}
          </Typography>
        }
      />
      {unreg && <UnregisteredDialog card={unreg} onClose={() => setUnreg(undefined)} />}
    </>
  )
}

const rowSx = (dim = false) => (th: import('@mui/material').Theme) => ({ width: '100%', justifyContent: 'flex-start', gap: 1, height: 36, px: 1.5, borderBottom: 1, borderColor: th.palette.action.hover, opacity: dim ? 0.55 : 1, '&:hover': { bgcolor: 'action.hover' } })

// 내 루트 목록: 맨 위 = 루트 목록 자체를 폴더 카드로, 아래 = 루트의 폴더(누르면 그 폴더 카드)·스크립트(흐림, 누르면 편집 창)
function RootList({ card }: { card: Card }) {
  const { data, isLoading, error } = useListChildren(null)
  return (
    <Box data-root-list="">
      <ButtonBase data-root-open="" onClick={() => void openFrom(card, { kind: 'folder' })} sx={rowSx()}>
        <MdiIcon path={KINDS.folder.icon} sx={(th) => ({ color: th.kind.folder })} />
        <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 13, textAlign: 'left', fontWeight: 500 }}>
          내 루트 전체를 카드로 열기
        </Typography>
      </ButtonBase>
      {isLoading && (
        <Box sx={{ py: 2, display: 'grid', placeItems: 'center' }}>
          <CircularProgress size={18} />
        </Box>
      )}
      {!!error && (
        <Typography variant="caption" color="error" component="div" sx={{ px: 1.5, py: 1 }}>
          목록을 읽지 못했습니다
        </Typography>
      )}
      {data?.map((n) => {
        const folder = n.kind === 'FOLDER'
        return (
          <ButtonBase
            key={n.id}
            data-node-id={n.id}
            data-node-kind={n.kind}
            // 루트 바로 아래 스크립트는 장비 폴더 밖이라 실행될 수 없음 -> 흐리게, 누르면 편집 창(시험-F4-3(내 루트의 스크립트), 사용자 12-02)
            title={folder ? '새 폴더 카드로 열기' : '장비가 지정된 폴더 밖이라 실행할 수 없습니다 — 누르면 내용 편집'}
            onClick={() => (folder ? void openFrom(card, { kind: 'folder', nodeId: n.id }) : openScriptEdit(n, levelOf(card.level, n.permission) < LEVEL.edit))}
            sx={rowSx(!folder)}
          >
            <Box component="span" sx={{ width: 14, flex: 'none' }} />
            <MdiIcon path={folder ? KINDS.folder.icon : mdiScriptTextOutline} sx={(th) => ({ color: folder ? th.kind.folder : th.palette.text.secondary })} />
            <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 13, textAlign: 'left' }}>
              {n.name}
            </Typography>
          </ButtonBase>
        )
      })}
      {data && !data.length && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 1.5, py: 1 }}>
          루트에 폴더가 없습니다
        </Typography>
      )}
    </Box>
  )
}
const ORDER: CardKind[] = ['terminal', 'folder', 'device', 'image', 'video', 'devinfo', 'devnew']
const byKind = (cards: readonly Card[]) => ORDER.map((k) => ({ kind: k, list: cards.filter((c) => c.kind === k).sort((a, b) => a.id - b.id) })).filter((g) => g.list.length)

// 목록 번호(이동 모드의 숫자 = 그 카드로 카메라, CM5): 목록 순서대로 탁자에 보이는 카드만 1~9(내가 치운 터미널 카드는 번호 없음)
export function listNumbers(cards: readonly Card[]): Card[] {
  return byKind(cards).flatMap((g) => g.list).filter((c) => !c.hidden).slice(0, 9)
}

// titleFor = 종류가 스스로 제목을 그릴 때(터미널 = 실행한 것의 이름). 없거나 undefined면 기본 제목 · tailFor = 줄 끝(터미널 = 상태 칩)
function CardList({ cards, onPick, titleFor, tailFor }: { cards: readonly Card[]; onPick: (id: number) => void; titleFor?: (c: Card) => ReactNode | undefined; tailFor?: (c: Card) => ReactNode | undefined }) {
  const groups = byKind(cards)
  const num = new Map(listNumbers(cards).map((c, i) => [c.id, i + 1]))
  if (!groups.length)
    return (
      <Box sx={{ height: '100%', display: 'grid', placeItems: 'center' }}>
        <Typography variant="caption" color="text.secondary">
          탁자에 놓인 카드가 없습니다
        </Typography>
      </Box>
    )
  return (
    <Box>
      {groups.map((g) => (
        <Box key={g.kind}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ px: 1.5, pt: 1, pb: 0.25 }}>
            {KINDS[g.kind].label} {g.list.length}
          </Typography>
          {g.list.map((c) => {
            const own = c.name ? undefined : titleFor?.(c) // 주인이 붙인 이름이 먼저
            return (
              <ButtonBase
                key={c.id}
                onClick={() => onPick(c.id)}
                sx={rowSx(c.hidden)}
              >
                <Box component="span" sx={(th) => ({ width: 14, flex: 'none', fontFamily: th.mono, fontSize: 11, color: 'text.secondary', textAlign: 'right' })}>
                  {num.get(c.id) ?? ''}
                </Box>
                <MdiIcon path={KINDS[c.kind].icon} sx={(th) => ({ color: th.kind[c.kind] })} />
                <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 13, textAlign: 'left' }}>
                  {own ?? <TitleText card={c} />}
                </Typography>
                {tailFor?.(c)}
              </ButtonBase>
            )
          })}
        </Box>
      ))}
    </Box>
  )
}

// 목록 줄 제목(종류의 자동 제목 — 폴더 이름 등은 읽어 와야 해서 줄마다 훅)
function TitleText({ card }: { card: Card }) {
  const t = useCardTitle(card)
  return (
    <>
      {t.main}
      {t.sub && (
        <Box component="span" sx={{ ml: 1, color: 'text.secondary' }}>
          {t.sub}
        </Box>
      )}
    </>
  )
}
