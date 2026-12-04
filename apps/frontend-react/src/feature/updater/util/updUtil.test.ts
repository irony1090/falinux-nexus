import { describe, expect, it } from 'vitest'
import type { StepDef, UpdFile, UpdRun } from '../api/updater.api'
import { NAME_PATTERN, offsetOf, pageNumbers } from './updCommon'
import { pickedItems } from './updDrop'
import { runText, runTone } from './updRun'
import { osSetOf, stepsExt, stepsTemplate } from './updSteps'
import { buildTree, filesUnder, parentDir, treeRows } from './updTree'

const file = (path: string): UpdFile => ({ scope: 'main', subKey: '', path, size: 1, sha: 's', text: true, mode: 0o644, updatedAt: 0 })
const run = (p: Partial<UpdRun>): UpdRun => ({ id: 1, mainKey: 'm', subKey: 's', version: 'v', list: 'deploy', stepId: 'a', kind: 'script', result: 'ok', exitCode: 0, startedAt: 100, endedAt: 105, ...p })
const def: StepDef = { id: 'a', kind: 'script', name: 'a.sh', manual: false, interactive: false, timeoutSec: 600 }

describe('폴더 트리', () => {
  const tree = buildTree(['a.sh', 'web/index.html', 'web/assets/x.js', 'conf/app.env'].map(file))
  it('폴더마다 파일 먼저, 접은 폴더는 안을 건너뜀', () => {
    expect(treeRows(tree, new Set()).map((r) => `${r.depth}:${r.path}`)).toEqual(['0:a.sh', '0:web', '1:web/index.html', '1:web/assets', '2:web/assets/x.js', '0:conf', '1:conf/app.env'])
    expect(treeRows(tree, new Set(['web'])).map((r) => r.path)).toEqual(['a.sh', 'web', 'conf', 'conf/app.env'])
  })
  it('폴더 안 파일 전부·개수', () => {
    const web = tree.dirs.find((d) => d.path === 'web')!
    expect(web.count).toBe(2)
    expect(filesUnder(web)).toEqual(['web/index.html', 'web/assets/x.js'])
    expect(parentDir('web/assets/x.js')).toBe('web/assets')
    expect(parentDir('a.sh')).toBe('')
  })
})

describe('steps.json 틀', () => {
  it('windows 설치본만 있으면 ps1, 섞임·없음은 sh', () => {
    expect(stepsExt(osSetOf([{ os: 'windows' }]))).toBe('ps1')
    expect(stepsExt(osSetOf([{ os: 'windows' }, { os: 'linux' }]))).toBe('sh')
    expect(stepsExt(osSetOf(undefined))).toBe('sh')
    expect(JSON.parse(stepsTemplate('ps1')).deploy[0].script).toBe('00-stop.ps1')
  })
})

describe('단계 실행 글', () => {
  it('상태·시간·종료 코드', () => {
    expect(runText(0, undefined, def)).toBe('기록 없음')
    expect(runText(0, undefined, { ...def, manual: true })).toBe('수동 단계')
    expect(runText(0, run({}))).toBe('완료 5s')
    expect(runText(0, run({ result: 'fail', exitCode: 2 }))).toBe('실패 5s · 종료 코드 2')
    expect(runText(110, run({ result: 'running', endedAt: null }), def)).toBe('진행 중 10s / 10:00')
    expect(runText(110, run({ result: 'running', endedAt: null }), { ...def, interactive: true })).toBe('진행 중 10s · 입력 받음')
    expect([runTone(), runTone('ok'), runTone('timeout'), runTone('running'), runTone('skip')]).toEqual(['idle', 'ok', 'bad', 'run', 'idle'])
  })
})

describe('그 밖', () => {
  it('쪽 번호', () => {
    expect(pageNumbers(1, 1, true)).toEqual([1])
    expect(pageNumbers(5, 20, true)).toEqual([1, null, 4, 5, 6, null, 20])
    expect(pageNumbers(5, 20, false)).toEqual([1, null, 5, null, 20])
    expect(pageNumbers(2, 5, false)).toEqual([1, 2, 3, 4, 5])
  })
  it('줄·칸 -> 글자 위치', () => {
    const t = 'ab\ncde\nf'
    expect(offsetOf(t, 2)).toEqual({ start: 3, end: 6, line: 1 })
    expect(offsetOf(t, 2, 3)).toEqual({ start: 5, end: 6, line: 1 })
    expect(offsetOf(t, 99)).toEqual({ start: 7, end: 8, line: 2 })
  })
  it('이름 규칙·고른 파일 경로', () => {
    expect([NAME_PATTERN.test('fa24-PID_1.0'), NAME_PATTERN.test('a b'), NAME_PATTERN.test('a'.repeat(65))]).toEqual([true, false, false])
    const picked = [{ name: 'a.txt', webkitRelativePath: '' }, { name: 'b.txt', webkitRelativePath: 'dir/b.txt' }] as File[]
    expect(pickedItems(picked).map((i) => i.path)).toEqual(['a.txt', 'dir/b.txt'])
  })
})
