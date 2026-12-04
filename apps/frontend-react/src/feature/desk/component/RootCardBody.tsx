import { Box, ButtonBase, CircularProgress, Typography } from '@mui/material'
import { mdiScriptTextOutline } from '@mdi/js'
import { useState, type ReactNode } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useListChildren } from '@/feature/node/api/node.api'
import { openScriptEdit } from '@/feature/folder/store/scriptEdit'
import { levelOf } from '@/feature/folder/util/rules'
import type { Card, CardKind } from '../api/desk.api'
import { openFrom } from '../cardActs'
import { KINDS, LEVEL } from '../kinds'
import { useCardTitle } from '../useCardTitle'
import { ZoneNote } from './ZoneNote'

// 모아 보기 카드: 탭 둘(모음-2) = 카드 목록(종류별, 모음-3, 누르면 그 카드로 = 모음-4) + 내 루트 목록(폴더 카드를 여는 출발점)
type Tab = 'cards' | 'root'

export function RootCardBody({ card, cards, onPick, titleFor }: { card: Card; cards: readonly Card[]; onPick: (id: number) => void; titleFor?: (c: Card) => ReactNode | undefined }) {
  const [tab, setTab] = useState<Tab>('cards')
  return (
    <Box data-board-ui="" sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Box sx={(t) => ({ flex: 'none', height: 28, display: 'flex', alignItems: 'center', borderBottom: `1px solid ${t.palette.divider}` })}>
        <CtGroup edge="l" data-root-tabs="" sx={{ height: 28 }}>
          <CtSeg data-tab="cards" tone={tab === 'cards' ? 'accent' : 'plain'} onClick={() => setTab('cards')}>
            카드 목록
          </CtSeg>
          <CtSeg data-tab="root" tone={tab === 'root' ? 'accent' : 'plain'} onClick={() => setTab('root')}>
            내 루트
          </CtSeg>
        </CtGroup>
      </Box>
      {card.level >= LEVEL.owner && card.zoneId !== null && <ZoneNote text="구역 사람에게 보이지 않는 카드입니다." />}
      <Box data-board-scroll="" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {tab === 'cards' ? <CardList cards={cards} onPick={onPick} titleFor={titleFor} /> : <RootList card={card} />}
      </Box>
    </Box>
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
const ORDER: CardKind[] = ['terminal', 'folder', 'device', 'image', 'video']
const byKind = (cards: readonly Card[]) => ORDER.map((k) => ({ kind: k, list: cards.filter((c) => c.kind === k).sort((a, b) => a.id - b.id) })).filter((g) => g.list.length)

// 목록 번호(Ctrl+Alt+숫자, 결정-E): 목록 순서대로 탁자에 보이는 카드만 1~9(내가 치운 터미널 카드는 번호 없음)
export function listNumbers(cards: readonly Card[]): Card[] {
  return byKind(cards).flatMap((g) => g.list).filter((c) => !c.hidden).slice(0, 9)
}

// titleFor = 종류가 스스로 제목을 그릴 때(터미널 = 실행한 것의 이름). 없거나 undefined면 기본 제목
function CardList({ cards, onPick, titleFor }: { cards: readonly Card[]; onPick: (id: number) => void; titleFor?: (c: Card) => ReactNode | undefined }) {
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
