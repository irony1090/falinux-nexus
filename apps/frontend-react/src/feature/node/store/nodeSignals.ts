import type { SocketContext } from '@/common/socket/socket'
import { queryClient } from '@/common/api/queryClient'
import { invalidateNode, invalidateRuns, NODE_KEY } from '../api/node.api'

// 노드·실행 목록을 소켓 신호로 다시 읽음(앱 시작 때 한 번). 서버는 그 노드를 볼 수 있는 접속 계정에만 보냄(REF-node-list-sync.md)
const RUNS_BURST_MS = 300 // 실행·종료가 몰려 오면 한 번만

type NodeChange = { id: number; parentId: number | null }

export function bindNodes(s: SocketContext) {
  for (const t of ['NODE:CREATE', 'NODE:UPDATE', 'NODE:DELETE']) s.on<NodeChange>(t, (d) => d && invalidateNode(d))
  let timer: ReturnType<typeof setTimeout> | undefined
  const runs = () => {
    clearTimeout(timer)
    timer = setTimeout(invalidateRuns, RUNS_BURST_MS)
  }
  // 실행 목록 표식: 상태가 바뀌거나 터미널 카드가 생기고 사라질 때
  for (const t of ['STATUS', 'PROCESS:UPDATE', 'CARDS:CHANGE']) s.on(t, runs)
  // 끊긴 동안 놓친 변경(NS6(재접속))
  s.onResync(() => void queryClient.invalidateQueries({ queryKey: NODE_KEY.all }))
}
