import { mdiConsoleLine, mdiContentCopy, mdiPlayBoxMultipleOutline, mdiContentCut, mdiCheckboxBlankOutline, mdiCheckboxMarkedOutline, mdiDockWindow, mdiFileDocumentEditOutline, mdiFolderNetwork, mdiLanConnect, mdiPencilOutline, mdiTrashCanOutline } from '@mdi/js'
import type { RowMenuItem } from '@/feature/desk/component/dir/RowMenu'
import { LEVEL } from '@/feature/desk/kinds'
import type { NodeKind, NodeResponse } from '@/feature/node/api/node.api'

// 폴더 카드의 순수 판정(Vue nodeOps.nodeActItems · nodePaste.pasteBlock을 옮김). 서버 규칙을 미리 비춰 볼 뿐, 최종 판정은 서버

// 단계 = 카드에서 내 단계(방문자)와 그 노드의 단계 중 낮은 것
export const levelOf = (cardLevel: number, nodePermission: number | undefined) => Math.min(cardLevel, nodePermission ?? 0)

// ===== 클립보드 =====

export type ClipMode = 'copy' | 'cut'
// parentId = 같은 폴더로 옮기기 판정. name·kind는 표시용, 붙여넣기는 id로 서버가 판정
export type ClipNode = { id: number; parentId: number | null; name: string; kind: NodeKind; ownerUserId: number; permission: number }

export const toClip = (n: NodeResponse): ClipNode => ({ id: n.id, parentId: n.parentId, name: n.name, kind: n.kind, ownerUserId: n.ownerUserId, permission: n.permission ?? 0 })

// 목적지: id(null = 루트), node(루트면 없음), path = 루트부터 목적지까지
export type PasteDest = { id: number | null; node?: NodeResponse; path: ReadonlyArray<{ id: number }> }

// CP3(붙여넣기 제약): 막는 이유(없으면 '')
export const pasteBlock = (mode: ClipMode, nodes: ReadonlyArray<ClipNode>, to: PasteDest): string => {
  const dest = to.node
  if (to.id !== null && !dest) return '폴더 정보를 불러오는 중입니다'
  if (dest && (dest.permission ?? 0) < LEVEL.edit) return '이 폴더에 넣을 권한이 없습니다'
  if (mode === 'copy') return ''
  if (nodes.every((n) => n.parentId === to.id)) return '이미 이 폴더에 있습니다'
  if (nodes.some((n) => to.path.some((p) => p.id === n.id))) return '잘라낸 폴더를 자기 자신이나 그 아래로 옮길 수 없습니다'
  if (!dest) return nodes.some((n) => n.permission < LEVEL.owner) ? '내 노드만 기본으로 옮길 수 있습니다' : ''
  return nodes.some((n) => n.ownerUserId !== dest.ownerUserId) ? '소유자가 다른 폴더로는 옮길 수 없습니다(복사는 가능)' : ''
}

// ===== 칸 메뉴(⋮·우클릭) =====

// open = 새 카드(F4-Q1(폴더 두 번 누름)), exec = 실행(선택 1개의 더보기에만), execPreset = 프리셋 골라 실행(REF-user-env.md E7(메뉴 위치))
export type NodeAct = 'select' | 'open' | 'exec' | 'execPreset' | 'edit' | 'vi' | 'copy' | 'cut' | 'rename' | 'device' | 'openDir' | 'remove'

export interface NodeActOpts {
  level: number // levelOf
  ready: boolean // 탭 id를 받았나(실행·vi는 그 전에 비활성)
  selected: boolean
  openDir?: { online: boolean } // 있으면 "장비 디렉토리 열기"(내 폴더 + 적용 장비)
  canExec?: boolean // 스크립트 ▸ 실행이 켜지는 조건(프리셋 골라 실행도 같음)
}

export const nodeActItems = (node: Pick<NodeResponse, 'kind'>, o: NodeActOpts): RowMenuItem<NodeAct>[] => {
  const ro = o.level < LEVEL.edit
  const script = node.kind === 'SCRIPT'
  const list: Array<RowMenuItem<NodeAct> | false> = [
    { act: 'select', icon: o.selected ? mdiCheckboxBlankOutline : mdiCheckboxMarkedOutline, title: o.selected ? '선택 해제' : '선택' },
    script && { act: 'execPreset', icon: mdiPlayBoxMultipleOutline, title: '프리셋 골라 실행…', disabled: !o.canExec },
    !script && { act: 'open', icon: mdiDockWindow, title: '새 카드', disabled: o.level < LEVEL.operate },
    script && { act: 'edit', icon: mdiFileDocumentEditOutline, title: ro ? '내용 보기' : '내용 편집' },
    script && { act: 'vi', icon: mdiConsoleLine, title: 'vi로 편집', disabled: ro || !o.ready },
    { act: 'copy', icon: mdiContentCopy, title: '복사' },
    { act: 'cut', icon: mdiContentCut, title: '잘라내기', disabled: ro },
    { act: 'rename', icon: mdiPencilOutline, title: '이름 변경', disabled: ro },
    !script && { act: 'device', icon: mdiLanConnect, title: '장비 지정', disabled: ro },
    !script && !!o.openDir && { act: 'openDir', icon: mdiFolderNetwork, title: '장비 디렉토리 열기', disabled: !o.openDir.online },
    { act: 'remove', icon: mdiTrashCanOutline, title: '삭제', disabled: ro, danger: true },
  ]
  return list.filter((v): v is RowMenuItem<NodeAct> => !!v)
}
