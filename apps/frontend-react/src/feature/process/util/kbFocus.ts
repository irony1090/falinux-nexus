// 키보드가 닫힌 채 터치하면 터미널에 남은 포커스를 먼저 푼다(작업F, vault REF-mobile-viewport.md "뒤로 버튼 뒤 키보드 다시 뜸")
// 재발 방지: 안드로이드 뒤로 버튼은 키보드만 내리고 입력칸 포커스는 남긴다. Chromium은 편집칸에 포커스가 있는 채 탭하면 키보드를 다시 띄워서
// 포커스를 지키는 단추(알약 keepFocus·터미널 머리 단추)와 카메라 모드 탭(pointerdown을 막음)마다 닫은 키보드가 다시 떴다.
// 터미널을 다시 누르면 xterm이 mousedown에서 다시 포커스를 줘 키보드가 열린다. 키보드가 열려 있으면 그대로 둔다(단추가 포커스를 지킴)
export const dropsKbFocus = (pointerType: string, kbOpen: boolean, inTerm: boolean) => pointerType === 'touch' && !kbOpen && inTerm
