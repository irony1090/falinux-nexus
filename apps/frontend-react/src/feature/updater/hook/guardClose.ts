import { confirmUpd } from './useUpdActions'

// 저장하지 않은 편집 카드의 닫기 = 확인 뒤(옛 guardClose). onClose가 없으면 그대로 없음
export function guardClose(dirty: boolean, title: string, content: string, onClose?: () => void) {
  if (!onClose) return undefined
  return () => {
    if (!dirty) return onClose()
    void confirmUpd(title, content, '저장하지 않고 닫기', 'error').then((ok) => ok && onClose())
  }
}
