import { useMemo, type ReactNode } from 'react'
import { useStore } from '@/common/util/useStore'
import { AdminDeskContext, type AdminDeskApi } from '@/feature/admin/adminDesk'
import type { AdminCard } from '@/feature/admin/adminUrl'
import type { AdminSpec } from '@/feature/admin/spec'
import { DeviceCard as MemberDeviceCard } from '@/feature/member/component/DeviceCard'
import { NewDeviceCard } from '@/feature/member/component/NewDeviceCard'
import { deviceKey, mainKeyOf, NEW_KEY } from '@/feature/member/key'
import { mineSpec } from '@/feature/member/memberSpec'
import { registeredCard, type Card } from '../api/desk.api'
import type { CardBodyProps } from '../cardBody'
import { openFrom, revealCard, runOn } from '../cardActs'
import { KINDS } from '../kinds'
import { ZoneNote } from './ZoneNote'
import { applyCard, closeCard, deskStore } from '../store/desk.store'

// 서버 탁자의 내 장비 카드(장비 상세 `devinfo` · 장비 등록 `devnew`, 주인만 보임): 내 장비 페이지 카드 몸통을 그대로 쓰고,
// 몸통이 부르는 관리 탁자 동작(AdminDeskApi)을 서버 탁자 카드로 바꿔 준다. 키 = 내 장비 페이지 키(d<메인키> · new) — vault REF-root-devices.md

const deskKind = (key: string) => (key === NEW_KEY ? 'devnew' : 'devinfo')
const keyOf = (c: Card) => (c.kind === 'devnew' ? NEW_KEY : c.kind === 'devinfo' && c.instance ? deviceKey(c.instance) : null)

// 틀 아이콘·색·data-card-kind = 서버 탁자 종류 것
const deskSpec: AdminSpec = {
  ...mineSpec,
  kindOf: (k) => {
    const kind = deskKind(k)
    return { ...mineSpec.kindOf(k), icon: KINDS[kind].icon, color: (t) => t.kind[kind] }
  },
  frameKind: deskKind,
}

const findKey = (key: string) => [...deskStore.get().cards.values()].find((c) => keyOf(c) === key)

// self = 이 동작을 부르는 카드(새 카드를 열 곳). 다른 카드를 못 여는 종류면 모아 보기 카드에서 엶
function useMemberHost(self: Card): AdminDeskApi {
  const all = useStore(deskStore).cards
  return useMemo(() => {
    const cards: AdminCard[] = []
    for (const c of all.values()) {
      const key = keyOf(c)
      if (key) cards.push({ key, x: c.x, y: c.y, w: c.w, h: c.h, parent: null })
    }
    const parent = () => (KINDS[self.kind].canParent ? self : [...deskStore.get().cards.values()].find((c) => c.kind === 'root'))
    // 구역 위에 놓여도 구역 사람에게 안 가는 카드(OwnerOnly) — 모아 보기 카드와 같은 띠
    const spec: AdminSpec = self.zoneId === null ? deskSpec : { ...deskSpec, frameNote: () => <ZoneNote text="구역 사람에게 보이지 않는 카드입니다." /> }
    return {
      spec,
      cards,
      has: (key) => cards.some((c) => c.key === key),
      folded: () => false, // 사용자 탁자엔 목록 카드 접기가 없음
      fold: () => {},
      show: () => {},
      open: (key) => {
        const same = findKey(key)
        if (same) return revealCard(same.id)
        const from = parent()
        if (from) void openFrom(from, key === NEW_KEY ? { kind: 'devnew' } : { kind: 'devinfo', instance: mainKeyOf(key) })
      },
      close: (key) => {
        const c = findKey(key)
        if (c) void closeCard(c.id)
      },
      reveal: (key) => {
        const c = findKey(key)
        if (c) revealCard(c.id)
      },
      // 등록 카드 -> 등록한 장비의 상세 카드(서버가 같은 카드 행의 종류·참조만 바꿈)
      replace: (from, to) => {
        if (from !== NEW_KEY || self.kind !== 'devnew') return
        void runOn(self.id, () => registeredCard(self.id, mainKeyOf(to))).then((c) => c && applyCard(c))
      },
    }
  }, [all, self])
}

// 탁자 BODY 표의 한 줄(devinfo·devnew)
export function DeskMemberCard({ card, selected, copy = false, onPick, onClose }: CardBodyProps) {
  const api = useMemberHost(card)
  const key = keyOf(card)
  if (!key) return null
  const Body = card.kind === 'devnew' ? NewDeviceCard : MemberDeviceCard
  return (
    <AdminDeskContext.Provider value={api}>
      <Body cardKey={key} selected={selected} copy={copy} onPick={onPick} onClose={onClose} />
    </AdminDeskContext.Provider>
  )
}

// 모아 보기 카드 `내 장비` 탭: 목록 몸통이 여는 카드는 그 모아 보기 카드 옆에
export function MemberHost({ card, children }: { card: Card; children: ReactNode }) {
  return <AdminDeskContext.Provider value={useMemberHost(card)}>{children}</AdminDeskContext.Provider>
}
