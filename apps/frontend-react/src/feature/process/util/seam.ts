// 출력 이음매(지킴-2(이음매), vault REF-process-snapshot.md S1(이음매 처리)): 출력 묶음마다 off = 그 묶음 끝까지의 누적 바이트.
// 스냅샷(off까지 그려짐) 뒤에 이어 쓸 때 이미 그려진 부분은 버리고, 걸친 묶음은 뒷부분만 쓴다

export interface Chunk {
  bytes: Uint8Array
  off?: number
}

export interface SeamResult {
  parts: Uint8Array[] // 쓸 바이트(순서대로)
  gap: boolean // from 뒤 첫 묶음이 from보다 뒤에서 시작함(사이 출력이 버려짐) -> 안내 줄
  end?: number // 마지막으로 쓴 off
}

// from = 이미 그려진 누적 바이트(없으면 전부 씀)
export function afterOff(chunks: readonly Chunk[], from?: number): SeamResult {
  const parts: Uint8Array[] = []
  let gap = false, first = true
  for (const { bytes, off } of chunks) {
    if (from === undefined || off === undefined) {
      parts.push(bytes)
      continue
    }
    if (off <= from) continue
    const start = off - bytes.length
    if (first && start > from) gap = true
    first = false
    parts.push(start < from ? bytes.subarray(from - start) : bytes)
  }
  // 끝 = 보관분의 마지막 off와 from 중 큰 값. 보관분이 전부 스냅샷 안쪽이어도 from 아래로 내려가면 안 된다 —
  // 스냅샷보다 먼저 만들어졌는데 늦게 도착한 묶음이 한 번 더 그려진다(옛 Vue 코드는 마지막 off를 그대로 썼음)
  const last = chunks.length ? chunks[chunks.length - 1].off : undefined
  const end = last === undefined ? from : from === undefined ? last : Math.max(last, from)
  return { parts, gap, end }
}

// 실시간 묶음 하나: last = 이 xterm에 쓴 마지막 off. 같은 출력이 다시 오면(재접속 뒤 보관 프로세스 스냅샷) 겹친 앞부분을 버린다
export function liveCut(bytes: Uint8Array, off: number | undefined, last: number | undefined): { bytes?: Uint8Array; gap: boolean; last?: number } {
  if (off === undefined) return { bytes, gap: false, last }
  if (last !== undefined && off <= last) return { gap: false, last }
  if (last === undefined) return { bytes, gap: false, last: off }
  const start = off - bytes.length
  return { bytes: start < last ? bytes.subarray(last - start) : bytes, gap: start > last, last: off }
}

// 보관한 묶음이 처음(off 0)부터 빠짐없이 있는가 — 스냅샷을 못 받았을 때 "앞 출력 없음" 안내를 낼지 정함
export function fromStart(chunks: readonly Chunk[], overflow: boolean): boolean {
  const c = chunks[0]
  return !overflow && !!c && c.off !== undefined && c.off - c.bytes.length === 0
}
