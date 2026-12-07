// f3-tags.mjs RELEASE=1 결과(out/f3-tags/result-release.json)를 표로 요약해 출력한다. 실행: node scripts/check/f3-release-sum.mjs [결과.json]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OUT } from './lib.mjs'

const file = process.argv[2] ?? join(OUT, 'f3-tags', 'result-release.json')
const R = JSON.parse(readFileSync(file, 'utf8'))
const rows = R.release.filter((r) => !r.error && r.summary)
const bad = R.release.filter((r) => r.error)
const VARS = ['U0', 'U0r', 'U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8', 'U9', 'U10']
const SC = ['S1', 'S2', 'S3', 'S4'].filter((s) => R.release.some((r) => r.scen === s))
const find = (dev, board, sc, v) => rows.find((r) => r.dev === dev && r.board === board && r.scen === sc && r.variant === v)
const out = []
const p = (s = '') => out.push(s)
const f1 = (x) => (x === null || x === undefined ? '-' : String(Math.round(x * 10) / 10))
const judgeTxt = (j) => Object.entries(j ?? {}).sort((a, b) => b[1].ms - a[1].ms).map(([k, o]) => `${k} ${o.n}/${f1(o.ms)}`).join(', ')

p(`# 결과 요약 (${R.when}) — 칸 ${R.release.length}개 중 오류 ${bad.length}개`)
for (const b of bad) p(`  오류: ${b.dev}/${b.board}/${b.scen}/${b.variant}: ${b.error}`)

for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone']) {
    if (!rows.some((r) => r.dev === dev && r.board === board)) continue
    p(`\n## ${dev} / ${board === 'zone' ? '공유 구역 있음' : '공유 구역 없음'}`)
    p('### 놓은 뒤 가장 무거운 한 프레임: 래스터 개수 / ms @그 프레임 시각(ms) 몰림(O·X) [놓은 뒤 0~600ms 합 개수/ms]')
    p('| 변형 | ' + SC.join(' | ') + ' |')
    p('|---|' + SC.map(() => '---').join('|') + '|')
    for (const v of VARS) {
      const cells = SC.map((sc) => {
        const r = find(dev, board, sc, v)
        if (!r) return '-'
        const k = r.summary.post.peak
        return `${k ? k.n : 0} / ${k ? f1(k.ms) : 0} @${k ? Math.round(k.t) : '-'} ${r.summary.cluster ? 'O' : 'X'} [${r.summary.post.n}/${f1(r.summary.post.ms)}]`
      })
      if (cells.some((c) => c !== '-')) p(`| ${v} | ${cells.join(' | ')} |`)
    }
    p('\n### 핀치 중 기준선(프레임당 래스터 개수 / ms) · 최대 프레임이 건드린 레이어 수·화면 몇 장 분')
    p('| 변형 | ' + SC.join(' | ') + ' |')
    p('|---|' + SC.map(() => '---').join('|') + '|')
    for (const v of VARS) {
      const cells = SC.map((sc) => {
        const r = find(dev, board, sc, v)
        if (!r) return '-'
        const k = r.summary.post.peak
        return `${r.summary.pinch.nPerFrame}/${r.summary.pinch.msPerFrame} · ${k ? k.layers : 0}장 ${k ? k.screens : 0}화면`
      })
      if (cells.some((c) => c !== '-')) p(`| ${v} | ${cells.join(' | ')} |`)
    }
  }

p('\n## 몰림 프레임(최대 프레임)에서 다시 그려진 것 — U0·U0r 판정별 "래스터 개수/ms" (①점 복귀=dots, ②·③ 위 층=overTag·overZone·overMix·over, ④·층 합침=merged(구역 몸·바탕·화면 전체 크기 층), 카드=card, term, other)')
p('| 기기/판/시나리오/변형 | 최대 프레임 판정 | 150~450ms 구간 판정 |')
p('|---|---|---|')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone'])
    for (const sc of SC)
      for (const v of ['U0', 'U0r']) {
        const r = find(dev, board, sc, v)
        if (r) p(`| ${dev}/${board}/${sc}/${v} | ${judgeTxt(r.summary.post.peak?.j)} | ${judgeTxt(r.summary.near250.j)} |`)
      }

p('\n## 최대 프레임에서 래스터가 돈 레이어 상세(U0, 비용 순)')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone'])
    for (const sc of SC) {
      const r = find(dev, board, sc, 'U0')
      if (!r) continue
      p(`- ${dev}/${board}/${sc}: ${r.topLayers.join(' || ')}`)
    }

p('\n## 레이어 구성 변화(U0): 놓기 전 -> 놓은 뒤 마지막 -> 가라앉은 뒤 / 놓은 뒤 0~600ms 레이어 생김·사라짐')
const gs = (s) => (s ? `그림 ${s.drawn}·전체크기 ${s.full} | ` + Object.entries(s.groups).map(([k, o]) => `${{ back: '배경 점', under: '구역 몸/바탕', over: '위 층', tools: '도구', term: '터미널', card: '카드', other: '기타' }[k] ?? k} ${o.n}(${o.max})`).join(' ') : '?')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone'])
    for (const sc of SC) {
      const r = find(dev, board, sc, 'U0')
      if (!r) continue
      p(`- ${dev}/${board}/${sc}: 가만히(핀치 전) [${gs(r.rest)}] -> 놓기 직전 [${gs(r.layersBefore)}] -> 놓은 뒤 [${gs(r.layersLast)}] | 생김 ${r.turnover.born}·사라짐 ${r.turnover.died}`)
    }

p('\n## 시각(touchend=0, PC는 마지막 휠=0, ms): 앱이 will-change 풂 / 점 다시 보임 / 점 opacity 완전 / 이름표 생김 · 놓은 뒤 카메라 움직임')
p('| 기기/판/시나리오/변형 | 풂 | 점 보임 | 점 완전 | 이름표 생김 | 이름표 전->후 | 카메라 움직인 프레임 | 최대 Δs |')
p('|---|---|---|---|---|---|---|---|')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone']) for (const sc of SC) for (const v of ['U0', 'U1', 'U5']) {
    const r = find(dev, board, sc, v)
    if (r) p(`| ${dev}/${board}/${sc}/${v} | ${f1(r.timing.releaseAt)} | ${f1(r.timing.dotsShownAt)} | ${f1(r.timing.dotsOpacityFull)} | ${f1(r.timing.tagsAppearAt)} | ${r.timing.tagsBefore}->${r.timing.tagsAfter} | ${r.cam.moveFramesAfter} | ${r.cam.maxDs} |`)
  }
const moved = rows.filter((r) => r.cam.moveFramesAfter > 0)
p(`\n놓은 뒤 카메라가 더 움직인 칸: ${moved.length}개 / ${rows.length}개${moved.length ? ' — ' + moved.slice(0, 5).map((r) => `${r.dev}/${r.board}/${r.scen}/${r.variant}(프레임 ${r.cam.moveFramesAfter}, Δs ${r.cam.maxDs}, Δtx ${r.cam.maxDtx}, Δty ${r.cam.maxDty})`).join(' ; ') : ''}`)

p('\n## 대가 확인: 가라앉은 뒤 화면 선명도(가장자리 에너지, 클수록 선명) — phone/zone')
p('| 시나리오 | ' + ['U0', 'U4', 'U6', 'U8'].join(' | ') + ' |')
p('|---|---|---|---|---|')
for (const sc of ['S1', 'S3']) p(`| ${sc} | ${['U0', 'U4', 'U6', 'U8'].map((v) => find('phone', 'zone', sc, v)?.edge ?? '-').join(' | ')} |`)

p('\n## 잡음 확인: U0 vs U0r 최대 프레임 ms (같은 조건 반복)')
for (const dev of ['phone', 'pc'])
  for (const sc of SC) {
    const a = find(dev, 'zone', sc, 'U0'), b = find(dev, 'zone', sc, 'U0r')
    if (a && b) p(`- ${dev}/zone/${sc}: U0 ${a.summary.post.peak?.n}개 ${f1(a.summary.post.peak?.ms)}ms / U0r ${b.summary.post.peak?.n}개 ${f1(b.summary.post.peak?.ms)}ms`)
  }
console.log(out.join('\n'))
