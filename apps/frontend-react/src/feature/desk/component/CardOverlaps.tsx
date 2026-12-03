import { alpha, useTheme } from '@mui/material/styles'
import type { CardKind } from '../api/desk.api'

// 겹침-1(가려진 부분 보이기) = 가+나 옅게: 위 카드가 아래 카드를 가린 곳에 아래 카드 테두리(종류 색 점선) + 아주 옅은 면. 약속 vault REF-react-rework-f5.md
// 보드 over 층(카드 위)에 그린다. 위 카드 모서리(6px)로 잘라 그 카드 밖으로는 안 나감
export interface OverlapCard { id: number; kind: CardKind; x: number; y: number; w: number; h: number; z: number }

const hit = (a: OverlapCard, b: OverlapCard) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export function CardOverlaps({ cards }: { cards: readonly OverlapCard[] }) {
  const t = useTheme()
  const list = cards.map((c, i) => ({ c, i })).sort((a, b) => a.c.z - b.c.z || a.i - b.i).map((o) => o.c) // 보드와 같은 쌓는 순서
  const pairs: [OverlapCard, OverlapCard][] = [] // [위, 아래]
  list.forEach((lo, i) => list.slice(i + 1).forEach((up) => hit(up, lo) && pairs.push([up, lo])))
  if (!pairs.length) return null
  const id = (up: OverlapCard, lo: OverlapCard) => `card-ov-${up.id}-${lo.id}`
  return (
    <svg data-card-overlaps={pairs.length} style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'visible', pointerEvents: 'none' }}>
      <defs>
        {pairs.map(([up, lo]) => (
          <clipPath key={id(up, lo)} id={id(up, lo)}>
            <rect x={up.x} y={up.y} width={up.w} height={up.h} rx={6} />
          </clipPath>
        ))}
      </defs>
      {pairs.map(([up, lo]) => (
        <rect
          key={id(up, lo)}
          data-card-covered={`${lo.id}`}
          clipPath={`url(#${id(up, lo)})`}
          x={lo.x + 1}
          y={lo.y + 1}
          width={Math.max(0, lo.w - 2)}
          height={Math.max(0, lo.h - 2)}
          rx={6}
          fill={alpha(t.palette.text.primary, 0.035)}
          stroke={t.kind[lo.kind]}
          strokeOpacity={0.45}
          strokeWidth={1.2}
          strokeDasharray="5 4"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}
