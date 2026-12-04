import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// G3(이식 범위): board는 바깥 프로젝트 코드(탁자·DB·API)를 import하지 않는다. 허용 = 상대 경로(board 안) + 아래 패키지
const ALLOWED = [/^react$/, /^react-dom$/, /^react-router$/, /^@mui\/material(\/.*)?$/, /^vitest$/, /^node:/]
const dir = new URL('.', import.meta.url).pathname

function files(d: string): string[] {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : []
  })
}

it('board는 board 밖을 import하지 않는다', () => {
  const bad: string[] = []
  for (const f of files(dir)) {
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:^|\n)\s*(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1]
      if (spec.startsWith('.')) {
        if (!join(f, '..', spec).startsWith(dir.replace(/\/$/, ''))) bad.push(`${f}: ${spec}`)
      } else if (!ALLOWED.some((r) => r.test(spec))) bad.push(`${f}: ${spec}`)
    }
  }
  expect(bad).toEqual([])
})
