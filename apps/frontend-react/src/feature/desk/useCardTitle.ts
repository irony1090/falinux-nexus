import { useGetNode } from '@/feature/node/api/node.api'
import { instanceLabel, useWorkerRoster } from '@/feature/worker/store/roster'
import type { Card } from './api/desk.api'
import { cardTitle, withName, type CardTitle } from './kinds'

// 종류의 자동 제목(F4-1(공용 바탕)): 폴더 = 노드 이름(루트 목록 = "내 루트"), 장비 = 경로 끝 이름(최상위면 장비 키) + 인스턴스,
// 이미지·영상 = 파일 이름 + 인스턴스. 인스턴스는 라벨이 있으면 라벨. 카드 틀·모아 보기 목록·이름표가 같이 씀
const lastSeg = (p: string | null) => p?.split(/[\\/]/).filter(Boolean).pop()

export function useAutoTitle(c: Card): CardTitle {
  const folderId = c.kind === 'folder' ? c.nodeId : null
  const node = useGetNode(folderId)
  const { devices } = useWorkerRoster()
  const inst = c.instance ? (instanceLabel(devices, c.instance) ?? c.instance) : undefined
  switch (c.kind) {
    case 'folder':
      if (c.nodeId === null) return { main: '내 루트' }
      return { main: node.data?.name ?? (node.isError ? '볼 수 없는 폴더' : `폴더 ${c.nodeId}`) }
    case 'device':
      return { main: lastSeg(c.path) ?? c.instance?.slice(0, c.instance.lastIndexOf('#')) ?? '장비', sub: inst }
    case 'image':
    case 'video':
      return { main: lastSeg(c.path) ?? '', sub: inst }
    default:
      return cardTitle({ ...c, name: null })
  }
}

// 주인이 붙인 이름이 있으면 그것(이름-Q2(어느 카드))
export const useCardTitle = (c: Card): CardTitle => withName(c, useAutoTitle(c))
