// f3-tags.mjs START=1 결과(out/f3-tags/result-start.json)를 표로 요약해 출력한다. 실행: node scripts/check/f3-start-sum.mjs [결과.json]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OUT } from './lib.mjs'

const file = process.argv[2] ?? join(OUT, 'f3-tags', 'result-start.json')
const R = JSON.parse(readFileSync(file, 'utf8'))
const all = R.start
const rows = all.filter((r) => !r.error && !r.skipped && r.summary)
const bad = all.filter((r) => r.error)
const skipped = all.filter((r) => r.skipped)
const VARS = ['V0', 'V0r', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9']
const SC = ['P1', 'P2', 'P3', 'P4'].filter((s) => all.some((r) => r.scen === s))
const find = (dev, board, sc, v) => rows.find((r) => r.dev === dev && r.board === board && r.scen === sc && r.variant === v)
const out = []
const p = (s = '') => out.push(s)
const f1 = (x) => (x === null || x === undefined ? '-' : String(Math.round(x * 10) / 10))
const judgeTxt = (j) => Object.entries(j ?? {}).sort((a, b) => b[1].ms - a[1].ms).map(([k, o]) => `${k} ${o.n}/${f1(o.ms)}`).join(', ')

p(`# 결과 요약 (${R.when}) — 칸 ${all.length}개 중 오류 ${bad.length}개, 건너뜀 ${skipped.length}개`)
for (const b of bad) p(`  오류: ${b.dev}/${b.board}/${b.scen}/${b.variant}: ${b.error}`)
for (const b of skipped) p(`  건너뜀: ${b.dev}/${b.board}/${b.scen}/${b.variant}: ${b.skipped}`)

const table = (dev, board, title, cell) => {
  p(`\n### ${title}`)
  p('| 변형 | ' + SC.join(' | ') + ' |')
  p('|---|' + SC.map(() => '---').join('|') + '|')
  for (const v of VARS) {
    const cells = SC.map((sc) => {
      const r = find(dev, board, sc, v)
      return r ? cell(r) : '-'
    })
    if (cells.some((c) => c !== '-')) p(`| ${v} | ${cells.join(' | ')} |`)
  }
}

for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone']) {
    if (!rows.some((r) => r.dev === dev && r.board === board)) continue
    p(`\n## ${dev} / ${board === 'zone' ? '공유 구역 있음' : '공유 구역 없음'}`)
    table(dev, board, '시작 뒤 가장 무거운 한 프레임: 래스터 개수 / ms @그 프레임 시각(ms, 카메라 시작=0) 몰림(O·X) · 터미널 래스터 개수/ms', (r) => {
      const k = r.summary.start.peak
      return `${k ? k.n : 0} / ${k ? f1(k.ms) : 0} @${k ? Math.round(k.t) : '-'} ${r.summary.start.cluster ? 'O' : 'X'} · 터미널 ${k ? k.tn : 0}/${k ? f1(k.tms) : 0}`
    })
    table(dev, board, '시작 0~300ms 합: 개수/ms · 터미널 개수/ms(터미널 래스터가 있는 프레임 수)', (r) => {
      const s = r.summary.start
      return `${s.n}/${f1(s.ms)} · 터미널 ${s.tn}/${f1(s.tms)}(${s.termFrames}프레임)`
    })
    table(dev, board, '움직이는 중 기준선(시작 효과 지난 뒤 프레임당 개수/ms · 터미널 개수). P3은 짧아 없음', (r) => {
      const b = r.summary.base
      return b ? `${b.nPerFrame}/${b.msPerFrame} · 터미널 ${b.tnPerFrame}` : '-'
    })
    table(dev, board, '놓은 뒤(touchend=0, 0~600ms) 가장 무거운 한 프레임: 개수/ms @시각 몰림(O·X) · 터미널 개수 [0~600 합 개수/ms] — 같은 동작의 끝(앞 "놓는 순간"과 같은 잣대). P3은 눌러서 놓음 = 시작과 같은 구간이라 참고만', (r) => {
      const k = r.summary.release.peak, s = r.summary.release
      return `${k ? k.n : 0}/${k ? f1(k.ms) : 0} @${k ? Math.round(k.t) : '-'} ${s.cluster ? 'O' : 'X'} · 터미널 ${k ? k.tn : 0} [${s.n}/${f1(s.ms)}]`
    })
    table(dev, board, '레이어 생김/사라짐: 시작(-60~300ms) 생김(그림,터미널)/사라짐(그림,터미널) ‖ 놓은 뒤(0~600) 생김/사라짐(터미널)', (r) => {
      const a = r.lay.start, b = r.lay.release
      return `${a.born}(${a.bornDrawn},${a.bornTerm})/${a.died}(${a.diedDrawn},${a.diedTerm}) ‖ ${b.born}/${b.died}(${b.bornTerm}/${b.diedTerm})`
    })
    table(dev, board, '시간(ms): 첫 입력 -> 카메라 시작(앱이 will-change 올림) / 카메라 처음 달라진 프레임(시작 표식 기준) / 동작 길이', (r) => `${f1(r.timing.inputToCam)} / ${f1(r.timing.camMoveAt)} / ${f1(r.timing.gestureMs)}`)
  }

p('\n## V0·V0r 시작 최대 프레임에서 다시 그려진 것 — 판정별 "래스터 개수/ms" (term=터미널이 든 레이어, merged=구역 몸·바탕·전체 크기 층, dots=배경 점, over*=위 층, card=그 밖의 카드)')
p('| 기기/판/시나리오/변형 | 시작 최대 프레임 판정 | 시작 0~300 판정 |')
p('|---|---|---|')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone'])
    for (const sc of SC)
      for (const v of ['V0', 'V0r']) {
        const r = find(dev, board, sc, v)
        if (r) p(`| ${dev}/${board}/${sc}/${v} | ${judgeTxt(r.summary.start.peak?.j)} | ${judgeTxt(r.summary.start.j)} |`)
      }

p('\n## 시작 최대 프레임에서 래스터가 돈 레이어 상세(V0, 비용 순)')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone', 'nozone'])
    for (const sc of SC) {
      const r = find(dev, board, sc, 'V0')
      if (r) p(`- ${dev}/${board}/${sc}: ${r.topStart.join(' || ')}`)
    }

p('\n## 시작에 생기고 사라진 레이어(V0, 앞 14개씩)')
for (const dev of ['phone', 'pc'])
  for (const board of ['zone'])
    for (const sc of SC) {
      const r = find(dev, board, sc, 'V0')
      if (!r) continue
      p(`- ${dev}/${board}/${sc} 생김: ${r.lay.start.bornList.join(' || ') || '(없음)'}`)
      p(`- ${dev}/${board}/${sc} 사라짐: ${r.lay.start.diedList.join(' || ') || '(없음)'}`)
    }

p('\n## 메인 스레드 긴 일(V0, 시작 -60~320ms 길이순)')
for (const dev of ['phone', 'pc'])
  for (const sc of SC) {
    const r = find(dev, 'zone', sc, 'V0')
    if (r) p(`- ${dev}/zone/${sc}: ${r.mainTop.join(' | ') || '(3ms 넘는 일 없음)'}`)
  }

p('\n## 대가 확인: 1.0 -> 1.5 핀치로 멈춘 뒤 글자 선명도(가장자리 에너지, 클수록 선명) — phone P2')
p('| 변형 | 터미널 | 터미널 칸 크기 | 화면 전체 | 스크린샷 |')
p('|---|---|---|---|---|')
for (const v of VARS) {
  const r = find('phone', 'zone', 'P2', v)
  if (r && r.edge !== undefined) p(`| ${v} | ${r.edge} | ${r.edgeClip} | ${r.edgeAll} | ${r.shot} |`)
}

p('\n## 잡음 확인: V0 vs V0r 시작 최대 프레임 ms (같은 조건 반복)')
for (const dev of ['phone', 'pc'])
  for (const sc of SC) {
    const a = find(dev, 'zone', sc, 'V0'), b = find(dev, 'zone', sc, 'V0r')
    if (a && b) p(`- ${dev}/zone/${sc}: V0 ${a.summary.start.peak?.n}개 ${f1(a.summary.start.peak?.ms)}ms / V0r ${b.summary.start.peak?.n}개 ${f1(b.summary.start.peak?.ms)}ms`)
  }
console.log(out.join('\n'))
