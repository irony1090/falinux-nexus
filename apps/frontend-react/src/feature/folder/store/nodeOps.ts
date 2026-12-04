import type { CatchErrorResponse } from '@/common/api/api.util'
import { alertDialog, confirmDialog } from '@/common/dialog/dialog'
import { copyNode, deleteNode, invalidateNode, invalidateNodeLists, patchNode, type NodeResponse } from '@/feature/node/api/node.api'
import type { ClipMode, ClipNode } from '../util/rules'

// 여러 노드에 걸친 요청(Vue nodePaste.hook.ts · nodeOps.remove). 일괄 API가 없어 차례로 보내고, 성공한 것은 두고 실패만 알림

const errText = (e: unknown) => (e as CatchErrorResponse)?.message || '요청에 실패했습니다'
const alertFails = (total: number, fails: string[]) => {
  if (fails.length) void alertDialog(fails, { title: `${total}개 중 ${fails.length}개 실패`, tone: 'warning' })
}

// 붙여넣기(클립보드)·끌어 놓기(F4-5(끌기))가 같이 씀. 반환 = 성공한 id. destId null = 내 루트
export async function pasteNodes(mode: ClipMode, nodes: ReadonlyArray<Pick<ClipNode, 'id' | 'name'>>, destId: number | null): Promise<number[]> {
  const done: number[] = []
  const fails: string[] = []
  for (const n of nodes) {
    try {
      if (mode === 'copy') await copyNode(n.id, destId)
      else await patchNode(n.id, { parentId: destId })
      done.push(n.id)
    } catch (e) {
      fails.push(`${n.name}: ${errText(e)}`)
    }
  }
  // 순서 의존: 옮긴 노드의 DETAIL을 먼저 버려야 경로 다시 읽기(fetchQuery)가 옛 parentId를 안 씀
  if (mode === 'cut') done.forEach((id) => invalidateNode({ id, parentId: destId }))
  invalidateNodeLists()
  alertFails(nodes.length, fails)
  return done
}

// 삭제 확인 창 — Enter를 삭제에 묶지 않음(danger)
export const confirmRemove = (nodes: readonly NodeResponse[]) => {
  const one = nodes.length === 1 ? nodes[0]! : null
  const lines = nodes.some((n) => n.kind === 'FOLDER')
    ? ['폴더와 그 안의 모든 항목이 삭제됩니다.', '이 폴더나 하위 폴더를 보고 있는 카드는 닫힙니다.']
    : ['스크립트가 삭제됩니다.']
  if (!one) lines.unshift(nodes.map((n) => n.name).join(', '))
  return confirmDialog(lines, { title: one ? `'${one.name}' 삭제` : `${nodes.length}개 삭제`, ok: '삭제', danger: true })
}

// 앞서 지운 폴더 안에 있던 것은 404 — 이미 지워졌으므로 실패로 치지 않는다
export async function removeNodes(nodes: readonly NodeResponse[]) {
  const fails: { name: string; text: string }[] = []
  for (const n of nodes) {
    try {
      await deleteNode(n.id)
    } catch (e) {
      if ((e as CatchErrorResponse)?.status !== 404) fails.push({ name: n.name, text: errText(e) })
    }
  }
  nodes.forEach((n) => invalidateNode(n))
  if (nodes.length === 1 && fails.length) void alertDialog(fails[0]!.text)
  else alertFails(nodes.length, fails.map((f) => `${f.name}: ${f.text}`))
}
