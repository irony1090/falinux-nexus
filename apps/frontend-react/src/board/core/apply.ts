import type { ItemPatch } from './layout'
import type { BoardItem } from './types'

/** patch의 칸만 덮어쓴 새 배열. 바뀐 항목만 새 객체 */
export function applyPatches<T extends BoardItem>(items: readonly T[], patches: readonly ItemPatch[]): T[] {
  const by = new Map(patches.map((p) => [p.id, p]))
  return items.map((it) => {
    const p = by.get(it.id)
    return p ? { ...it, ...p } : it
  })
}
