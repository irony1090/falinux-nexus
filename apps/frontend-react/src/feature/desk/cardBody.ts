import type { Card } from './api/desk.api'

// 종류 카드 컴포넌트가 받는 것(F4-1(공용 바탕)). 종류 카드는 스스로 CardFrame을 그림(TermCard와 같음) — Table의 BODY 표에 한 줄
export interface CardBodyProps {
  card: Card
  selected: boolean // 탁자에서 고른 카드(Ctrl+L 경로 입력 등 카드 단축키는 고른 카드만)
  onPick(): void // 몸통을 누르면 고름(몸통은 data-board-ui라 보드가 누름을 안 봄)
  onClose?: () => void // 없으면 닫기 버튼 없음(단계가 모자람)
  copy?: boolean // 끄는 동안 보드가 한 번 더 그린 사본: 파일을 다시 읽거나 상태를 저장하지 말 것
}
