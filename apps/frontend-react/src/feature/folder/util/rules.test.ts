import { describe, expect, it } from 'vitest'
import type { NodeResponse } from '@/feature/node/api/node.api'
import { levelOf, nodeActItems, pasteBlock, toClip, type ClipNode } from './rules'

const folder = (id: number, over: Partial<NodeResponse> = {}): NodeResponse => ({
  id, parentId: null, ownerUserId: 1, kind: 'FOLDER', name: `f${id}`, ord: 0, deviceKey: null, content: null, createdAt: 0, updatedAt: null, permission: 40, ...over,
})
const clip = (id: number, over: Partial<ClipNode> = {}): ClipNode => ({ ...toClip(folder(id)), ...over })
const dest = (node: NodeResponse, path: NodeResponse[] = [node]) => ({ id: node.id, node, path })

describe('pasteBlock', () => {
  it('목적지 정보를 아직 못 받았으면 막음', () => {
    expect(pasteBlock('copy', [clip(1)], { id: 9, path: [] })).toBe('폴더 정보를 불러오는 중입니다')
  })
  it('편집 단계 미만 폴더에는 못 넣음', () => {
    expect(pasteBlock('copy', [clip(1)], dest(folder(9, { permission: 20 })))).toBe('이 폴더에 넣을 권한이 없습니다')
  })
  it('복사는 어디든', () => {
    expect(pasteBlock('copy', [clip(1, { parentId: 9 })], dest(folder(9)))).toBe('')
  })
  it('잘라내기: 같은 곳·자기 안·다른 소유자', () => {
    expect(pasteBlock('cut', [clip(1, { parentId: 9 })], dest(folder(9)))).toBe('이미 이 폴더에 있습니다')
    expect(pasteBlock('cut', [clip(1, { parentId: 5 })], dest(folder(2), [folder(1), folder(2)]))).toMatch('자기 자신')
    expect(pasteBlock('cut', [clip(1, { parentId: 5, ownerUserId: 3 })], dest(folder(9)))).toMatch('소유자가 다른')
  })
  it('루트로는 내 노드만', () => {
    expect(pasteBlock('cut', [clip(1, { parentId: 5, permission: 30 })], { id: null, path: [] })).toBe('내 노드만 기본으로 옮길 수 있습니다')
    expect(pasteBlock('cut', [clip(1, { parentId: 5 })], { id: null, path: [] })).toBe('')
  })
})

describe('nodeActItems', () => {
  const acts = (n: Pick<NodeResponse, 'kind'>, o: Parameters<typeof nodeActItems>[1]) => nodeActItems(n, o)
  it('폴더: 장비 지정, 열 수 있을 때만 장비 디렉토리', () => {
    expect(acts(folder(1), { level: 40, ready: true, selected: false }).map((i) => i.act)).toEqual(['select', 'open', 'copy', 'cut', 'rename', 'device', 'remove'])
    expect(acts(folder(1), { level: 40, ready: true, selected: false, openDir: { online: false } }).find((i) => i.act === 'openDir')?.disabled).toBe(true)
  })
  it('스크립트: 내용 편집·vi, 장비 지정 없음', () => {
    expect(acts({ kind: 'SCRIPT' }, { level: 40, ready: true, selected: false }).map((i) => i.act)).toEqual(['select', 'execPreset', 'edit', 'vi', 'copy', 'cut', 'rename', 'remove'])
  })
  it('스크립트: 프리셋 골라 실행 = 실행할 수 있을 때만', () => {
    expect(acts({ kind: 'SCRIPT' }, { level: 40, ready: true, selected: false }).find((i) => i.act === 'execPreset')?.disabled).toBe(true)
    expect(acts({ kind: 'SCRIPT' }, { level: 40, ready: true, selected: false, canExec: true }).find((i) => i.act === 'execPreset')?.disabled).toBe(false)
  })
  it('편집 미만 = 바꾸는 동작 비활성, 복사·선택은 됨', () => {
    const list = acts({ kind: 'SCRIPT' }, { level: 20, ready: true, selected: false })
    expect(list.filter((i) => i.disabled).map((i) => i.act)).toEqual(['execPreset', 'vi', 'cut', 'rename', 'remove'])
    expect(list.find((i) => i.act === 'edit')?.title).toBe('내용 보기')
  })
  it('보기 단계 폴더 = 새 카드 비활성', () => {
    expect(acts(folder(1), { level: 10, ready: true, selected: false }).find((i) => i.act === 'open')?.disabled).toBe(true)
  })
  it('탭 id 전 = vi 비활성', () => {
    expect(acts({ kind: 'SCRIPT' }, { level: 40, ready: false, selected: false }).find((i) => i.act === 'vi')?.disabled).toBe(true)
  })
})

it('levelOf = 카드 단계와 노드 단계 중 낮은 쪽', () => {
  expect(levelOf(20, 40)).toBe(20)
  expect(levelOf(40, 10)).toBe(10)
  expect(levelOf(40, undefined)).toBe(0)
})
