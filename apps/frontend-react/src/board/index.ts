// 보드 유틸 공개 API. 설계 = vault REF-util-board.md
export type { BoardEdge, BoardItem, BoardMode, Cam, EdgeEnd, LineStyle, Pt, Rect } from './core/types'
export type { ExpandInset, Viewport, Zoom } from './core/camera'
export { bounds, nextZ, snapTo, type ItemPatch, type SizeLimit } from './core/layout'
export { Board, DEFAULT_TUNE, type BoardExpand, type BoardHandle, type BoardProps, type Corners, type SizeTagSpec, type DragInfo, type GestureTune, type ItemContext, type KeyboardView, type TapInfo } from './view/Board'
export { PRESS_OFF, type MenuItem, type PressSpot } from './view/Press'
export { DEFAULT_DROP, inRect, type DropTargetOptions } from './core/drop'
export { edgePush, PUSH_EDGE, PUSH_SPEED } from './core/edgePush'
export { useBoardUrl } from './view/useBoardUrl'
export { DEFAULT_CAMERA, DEFAULT_INERTIA, DEFAULT_MAGNET, type CameraOptions, type Inertia, type MagnetOptions } from './core/motion'
export { defaultLook, type BoardLook, type LookOverride } from './view/look'

/** 사용처 상태에 patch를 반영한 새 배열(H4: 상태는 사용처가 가진다) */
export { applyPatches } from './core/apply'

// GT1 탁자 위 창(over 층에 얹음, 확대·축소 따라감)
export { BoardWindow, useWinClosing, useWinHead, type BoardWindowProps, type WinRect } from './view/BoardWindow'
export { WIN_ANIM } from './view/winAnim'
export { depthOf, useWindows, withKids, type Win, type WinParent, type Windows } from './view/useWindows'
export { clampInto, insetCss, placeBeside, placeImage, revealShift, winStartInset, type Inset } from './core/place'
