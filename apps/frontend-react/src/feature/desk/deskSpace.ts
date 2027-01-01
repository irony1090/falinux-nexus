// 탁자 여백을 모은 곳(SP 여백 한곳으로, vault REF-desk-space.md). 새 여백이 필요하면 여기 값을 먼저 씀
// 보드(src/board) 안 여백(전체 보기·입력칸 당기기)은 Board.tsx에 있음: 보드는 밖을 import하지 못함

// 화면에 붙이기(화면 px). 옆·위는 늘 0이라 값이 없음
// 카드 맞춤·끝 걸림·탭하면 보이게·위치 등록·구역 이름표·화면 가장자리 맞춤·던지기가 같이 씀 = 서로 같은 자리에 붙음
export const CAM_PAD_BOTTOM = 32 // 배율 알약 띠(알약 38px에 살짝 가려도 됨, 12-07 사용자)

// 칸 사이·벽(탁자 px, 배율을 따라 변함). 구역·위치 영역·화면 가장자리 맞춤의 칸 사이
// 서버 internal/supervisor/board/snap.go SnapGap과 같아야 함: 다르면 이미 맞춘 카드가 칸과 어긋남
export const SNAP_GAP = 8

// 위 값을 안 따르는 것(화면 px). 키보드가 열린 동안의 맞춤·걸림은 네 변 모두 0(아래 = 키 줄 바로 위, Table.tsx kbArea)이라 값이 없음
export const PILL_BAND = 40 // 배율 알약이 실제로 차지하는 높이(알약 30 + 띄움 8 + 여유): 크기 라벨·간이 이동 판이 피하고, AI가 보는 화면에서 뺌
export const FIT_BOTTOM = 12 // 이동 모드의 영역 맞춤 아래(12-18 사용자). 옆·위 0
export const FIT_SIDE = 12 // 이동 모드의 가로 맞춤 옆. 위 0
