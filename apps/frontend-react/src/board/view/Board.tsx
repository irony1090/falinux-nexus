import { useTheme } from '@mui/material/styles'
import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { clampToContent, DEFAULT_ZOOM, expandCam, fit, lerpCam, reveal, toScreen, toWorld, zoomAt, type ExpandInset, type Viewport, type Zoom } from '../core/camera'
import { DEFAULT_DROP, dropTargetAt, type DropTargetOptions } from '../core/drop'
import { edgePush } from '../core/edgePush'
import type { FlingMotion } from '../core/fling'
import { RESIZE_ZONE } from '../core/place'
import { attachGestures, DBL_MS, HOLD_MS, WHEEL_GAIN, type GestureHandlers } from '../core/gesture'
import { towardMenu } from '../core/menu'
import { closestIn, foreign, gripTarget, screenScale } from '../core/scale'
import { detentPoints, detentStep } from '../core/detent'
import { ED_PASS, edgeLines, edgePress, edgeStays, edgeStep, newEdge } from '../core/edgeDetent'
import { KB_SETTLE, kbJudge, kbSettle, kbStripNow, newKbJudge } from '../core/keyboard'
import { dirOf, NO_INSET, tagAt, type Inset } from '../core/sizeTag'
import { bounds, bringToFront, CORNERS, DEFAULT_SIZE, SIDES, inflate, nextZ, resizedFrom, snapResize, snapTo, type Corner, type ItemPatch, type SizeLimit } from '../core/layout'
import {
  axisUnlocked, DEFAULT_INERTIA, DEFAULT_MAGNET, flingStart, flingStep, keepCamera, magnetExit, magnetFit, magnetRange, magnetUnits, magnetZone, nearestInDirection, rubber, unitOf,
  type CameraOptions, type Inertia, type MagnetOptions, type MagnetRange,
} from '../core/motion'
import type { BoardEdge, BoardItem, BoardMode, Cam, LineStyle, Pt, Rect } from '../core/types'
import { Edges } from './Edges'
import { useGlide } from './glide'
import { defaultLook, mergeLook, type BoardLook, type LookOverride } from './look'
import { Press, PRESS_OFF, PRESS_Z, PressRelayCtx, RING_TUNE, type MenuItem, type PressApi, type PressRelay, type PressSpot, type PressTune } from './Press'

// 보드 화면(BD3). 배치·보기 상태는 사용처가 갖고(H4), 보드는 끌기·크기 조절 중간값·화면 크기·움직임만 가진다.
// 서버에서는 빈 틀만 그린다: 화면 크기를 알아야 카메라를 정할 수 있다. 설계 = REF-util-board.md 8·9·11절, 구현 = REF-util-board-impl.md

export interface ItemContext { selected: boolean; mode: BoardMode; dragging: boolean; copy: boolean } // copy = 끄는 동안 한 번 더 그린 사본(Ghost) // 배율은 없음: 확대·축소마다 카드를 다시 그리지 않게(PF2)

export interface TapInfo { id?: string; target: Element | null; at: Pt; client?: Pt } // at = 보드 좌표, client = 브라우저 화면 좌표

/** 제스처 시간·거리(GP10 조절 패널). holdMs = 드래그 유지 N, resultMs = 고른 메뉴 줄이 남는 시간, dblMs = 두 번 탭 판정, gauge = 다음 겹 게이지 다 차는 거리(0 = 줄 끝까지) + PD5 고리 값(RingTune) */
export type GestureTune = PressTune
export const DEFAULT_TUNE: GestureTune = { holdMs: HOLD_MS, resultMs: 600, dblMs: DBL_MS, gauge: 0, ...RING_TUNE }

/** 끄는 중·놓을 때 알림(A4-6a). client·rect = 브라우저 화면 좌표(보드 밖 다른 영역과 비교용) */
export interface DragInfo { id: string; client: Pt; rect: Rect; target?: string; armed: boolean; group: readonly string[]; motion?: FlingMotion; sizing?: boolean } // group = 같이 끌리는 고른 항목(GP9, 끄는 항목 제외) · motion = 놓기 직전 움직임(onDrop에만)

// 사용처가 카메라를 직접 움직일 때(ref). 카메라 조작 객체(B1의 (B) 안)의 첫 부분
export interface BoardHandle {
  goTo(id: string, o?: Partial<CameraOptions>): void
  viewCenter(): Pt | undefined // 지금 화면 가운데의 보드 좌표(새 항목을 화면 가운데에 놓을 때)
  clientToWorld(p: Pt): Pt | undefined // 브라우저 화면 좌표 -> 보드 좌표(다른 보드에서 끌어온 카드를 놓을 때)
  showLanding(r: Rect | readonly Rect[] | undefined): void // 다른 보드에서 끌어온 카드(여러 장 = 배열, C4)가 놓일 자리 그림자(보드 좌표, 사용처가 grid에 맞춰 줌)
  show(r: Rect, maxS?: number): void // 보드 좌표 영역이 화면에 다 보이게 카메라 이동(자석 아닐 때도). 배율 상한 기본 1
  cam(): Cam | undefined // 지금 카메라(움직이는 중 포함). 처음 맞춘 카메라는 onCamChange로 오지 않으므로 여기서 읽음
  restoreCam(k: Cam): void // cam()으로 받아 둔 카메라로 부드럽게 되돌림(여백 맞춤 없음)
  dropFocusReveal(): void // 입력칸 포커스로 걸어 둔 '그 칸을 화면 안으로'(250ms 뒤)를 취소 — 사용처가 카메라를 다른 데로 옮긴 직후(Nexus NJ-B1)
  keepKeyboardCam(): void // 이번 키보드가 닫혀도 열기 전 카메라로 안 돌아감(N7, Nexus 작업K: 모드에 들어가며 포커스를 풀 때)
  refitKeyboard(): boolean // 키보드가 열려 있으면 포커스 입력칸에 다시 맞춤(열기 전 카메라는 그대로 둠). 맞췄으면 true(Nexus 작업J: 기억을 지운 뒤)
  panBy(dx: number, dy: number): void // 화면 px만큼 카메라를 부드럽게 옮김(보드 밖 화면 층을 화면 안으로 들일 때)
  nudge(dx: number, dy: number): void // 화면 px만큼 바로 옮김(애니메이션 없음) — 카드 안 칸을 끌다 가장자리에서 매 프레임
  view(): Rect | undefined // 지금 보이는 영역(보드 좌표). 탁자 위 창을 열 자리 고를 때(GT1)
  jump(k: Cam): void // 그 카메라로 바로(애니메이션 없음) — 배율 칸을 끄는 동안 매 움직임
  still(): boolean // 카메라가 어디로 가는 중(애니메이션)이 아님 — 지금 카메라를 기억해도 되는지(Nexus KL5)
  fly(id: string): void // onDrop 안에서: 놓은 항목의 다음 자리 바뀜을 바로 대신 부드럽게(던지기 FL-3)
}

/** N7: 키보드 위 보이는 영역(보드 화면 px). 세로 = top ~ h */
export interface KeyboardView { w: number; h: number; top: number }

/** C2-1 펼친 항목: w·h(보드 좌표) 크기로 맨 위 층, 집기·크기 조절 안 됨. id가 생기면 카메라를 저장하고 배율 1로 그 항목에(expandCam), 없어지면 저장한 카메라로. h만 바뀌면 카메라는 그대로, top이 바뀌면 다시 맞춤 */
export interface BoardExpand extends ExpandInset { id: string; w: number; h: number }

export interface BoardProps {
  ref?: Ref<BoardHandle>
  items: readonly BoardItem[]
  edges?: readonly BoardEdge[]
  focusOver?: boolean // 고른 항목(selected)에 닿는 선 = 항목 위 층, 양 끝 항목 안쪽 구간은 가림(가려져 안 보이던 선을 드러냄)
  renderItem(item: BoardItem, ctx: ItemContext): ReactNode // PF2: 같은 함수·같은 항목·같은 ctx면 다시 부르지 않음 -> 함수가 읽는 값이 바뀌면 함수도 새로 만들 것
  mode: BoardMode
  bounded?: boolean // 보기 모드 카메라를 내용 범위 안으로 묶음(H3). 기본 true, 탁자 손님 화면은 false(2026-11-14 사용자)
  cam?: Cam // 없으면 처음에 맞춤(initialCam > 자석 = 지금 카드 > focusId 항목 > 전체). 값이 바뀔 때만 따라감(PF1: onCamChange마다 돌려줄 필요 없음)
  initialCam?(vp: Viewport): Cam // 처음 카메라를 사용처가 정함(예: 보드 (0,0) = 화면 가운데)
  baseZoom?: number // BZ(기준 배율, REF-base-zoom.md): DZ 걸림 지점 · 맞춤(처음·focusId·show) 배율 상한. 기본 1, 바뀌면 바로 따름
  fitStop?(vp: Viewport, kbView?: KeyboardView): { rect: Rect; cam: Cam } | undefined // KL9(카드 맞춤 걸림, REF-card-nav.md): rect(보드 좌표) 안에서 확대·축소하면 cam의 배율에도 걸리고 cam 자리로 감(터치는 손을 뗄 때). 없으면 baseZoom에만 걸림. kbView = 키보드가 열린 동안의 보이는 영역(KE)
  edgeStop?(kbView?: KeyboardView): { rect: Rect; bottom: number } | undefined // ED(카드 끝 걸림, REF-edge-detent.md): 화면을 옮길 때 rect(보드 좌표)의 변이 화면 끝에 닿으면 걸림(아래만 bottom px 위). 키보드가 열렸으면 화면 = kbView(KE). 없으면 안 걸림
  resizeAnchor?: 'center' | 'topLeft' // 보드 화면 크기가 바뀔 때 고정할 곳(배율은 그대로). 기본 center
  onCamChange?(k: Cam): void
  selected?: string // 자석 모드에선 지금 카드(M4)
  onSelect?(id: string | undefined): void
  onItemsChange?(patches: ItemPatch[]): void // 편집 모드: 놓기·크기 조절·맨 앞으로가 끝났을 때
  canDrag?(id: string): boolean // false = 편집 모드여도 그 항목은 집기·크기 조절 안 됨(카메라 이동은 그대로)
  panFromControls?: boolean // 버튼 등 컨트롤 위에서(글자 입력칸 제외) 시작한 끌기도 카메라 이동(탭은 그 컨트롤). 자석 모드는 늘 켜짐
  onTap?(t: TapInfo): void
  onTapNow?(t: TapInfo): void // 탭을 뗀 즉시(tapWait를 기다리지 않음, onTap보다 먼저). 물결처럼 바로 보일 표시용
  onDoubleTap?(t: TapInfo): void // DE2: 두 번 탭(두 번째를 끌지 않고 뗌). 첫 탭은 이미 onTap으로 감, 선택 모드엔 안 옴
  // GP1~GP4 제스처(vault REF-util-board-gesture-plan.md 3절). 메뉴·지시자를 안 주면 지금처럼 탭·끌기만(로그인 자석 보드)
  pressHint?(id: string | undefined, target: Element | null): PressSpot | undefined // PD5 누름 고리: 자리별 탭·두 번 탭·누르고 있기 켜짐. 없거나 undefined = 기본 고리(GR1 카드 = 탭 켜짐, 바탕 = 꺼짐)
  menuFor?(id: string | undefined, at: Pt, target: Element | null): MenuItem[] // 드래그 유지 메뉴(at = 보드 좌표). 빈 배열 = 아무 일 없음(떼면 탭)
  onPick?(id: string | undefined, item: string, at: Pt): void // 메뉴에서 고르고 뗌(at = 누른 보드 좌표)
  tapWait?(id: string | undefined, target: Element | null): boolean // true = 두 번 탭 판정 시간만큼 기다렸다 탭(들어가는 자리, DQ1)
  expanded?: BoardExpand // C2-1 제자리 펼침
  selecting?: ReadonlySet<string> // GP9 선택 모드(있으면 켜짐): 탭 = onToggle, 고를 수 있는 항목을 누르고 움직이면 고른 것 전부 같이 끌기, 드래그 유지 메뉴 없음
  canSelect?(id: string): boolean // 선택 모드에서 고를 수 있는 항목(없으면 전부)
  onToggle?(id: string): void // 고르기·풀기. 안 고른 항목을 끌기 시작해도 부름(같이 옮김, C4 Q1)
  // 탁자 방식 선택 모드(selecting과 같이 씀, vault REF-select-mode.md): 카드 안 누름을 전부 보드가 가져감(몸통 data-board-ui도) · canGrab 자리를 끌어야 옮김(고른 항목이면 고른 것 전부, 아니면 그 항목만) · 그 밖 끌기 = 고르기 사각형 · 바탕 탭 = onSelectNone · 바탕 드래그 유지 메뉴는 그대로 · 체크 표시 대신 look.select 고리
  selectGrab?: boolean
  holdSelect?: boolean // 선택 모드가 아닐 때도 누르고 있기 뒤 끌면 고르기 사각형(onSelectRect, 사용처가 선택 모드를 켬). 메뉴가 뜬 자리는 메뉴 쪽이 아닌 방향만(HP, REF-hold-pick.md)
  panKey?(e: { altKey: boolean }): boolean // 화면 이동 키(끌기·휠)를 누르는 중인가. 없으면 Alt
  // TF(탭 포커스, vault REF-tap-focus.md): 고르지 않은 항목의 몸통(data-board-ui·입력칸·컨트롤) 누름도 보드가 받음 — 끌기 = 화면 이동, 탭 = onSelect(그 요소의 click은 그대로). 고른 항목(selected)은 그대로 브라우저에
  tapFocus?: boolean
  wheelPan?: boolean // WP(REF-wheel-pan.md): Ctrl 없는 휠 = 카메라 이동. 고른 카드(selected)·창 안 휠만 그 안으로
  onSelectRect?(ids: string[]): void // 고르기 사각형을 뗌: 걸친 항목 중 canSelect인 것(없으면 빈 배열)
  onSelectNone?(): void // 선택 모드 바탕 탭
  arranging?: string // GP4 이동·크기 상태 항목: 누르고 움직이면 바로 끌기 + 크기 손잡이
  onArrangeEnd?(next?: string, tapped?: string): void // 이동·크기 상태 끝(바깥 탭·Esc, 그 탭의 결과는 실행 안 함 QC2). next = 다른 항목을 탭·끌어 그 항목으로 넘김(C4 Q8), tapped = 탭한 항목(넘겨받지 못해도)
  arrangeOf?(id: string, target: Element | null): string | undefined // C4 Q8: 이동·크기 상태에서 이 자리를 누르면 넘겨받을 항목(없으면 = 넘기지 않음, 탭 = 상태 끝)
  settle?(ps: ItemPatch[]): ItemPatch[] // 놓일 자리 그림자 = 놓으면 실제로 갈 자리(사용처 규칙, 예: 겹침 밀어내기). 없으면 grid 자리 그대로
  canResize?(id: string): boolean // CH1: true = 꼭짓점 바깥 zone(화면 px 고정, 그 항목이 보이는 층)을 끌면 상태 없이 크기 조절
  edgeResize?: boolean // canResize zone을 변 넷에도(변 바깥 띠, 한 축만 바뀜). Nexus 탁자(12-01 사용자 "꼭지점 + 변")
  resizeMark?: boolean // 크기를 바꾸는 동안 잡은 꼭짓점·변에 꺾쇠 + 크기 값(손가락을 따라가는 잡기 꺾쇠 대신). 평소엔 안 보임(12-01 사용자)
  sizeTag?: SizeTagSpec // 사용처가 띄우는 크기 라벨(Nexus 구역 크기 조절). 카드 크기 조절 중이면 그쪽이 먼저
  tagInset?: Partial<Inset> // 크기 라벨이 피할 화면 가장자리(px, 예: 아래 배율 알약 띠)
  canGrab?(id: string, target: Element | null): boolean // CH2: true = 이 자리(예: 카드 띠)를 누르고 움직이면 상태 없이 바로 끌기
  grabSlop?(id: string): number | undefined // 그 항목은 이만큼(화면 px) 끌어야 집힘(예: 자리에 맞춰 둔 카드). 없으면 기본 8px
  onLift?(id: string): { w: number; h: number } | void // 집는 순간. 크기를 돌려주면 = 끄는 동안 그 크기(사용처가 items도 그 크기로 바꿈) -> 잡은 점의 가로 비율을 유지
  carryOf?(id: string): readonly string[] // UM10: 이 항목을 끌면 같이 움직이는 항목(예: 아래 가지). 선택 모드에선 고른 것이 우선
  tune?: Partial<GestureTune>
  dropTarget?: boolean | Partial<DropTargetOptions> // 끄는 중 겹침 대상 판정. 없으면 target 없음
  canTarget?(dragId: string, targetId: string, client: Pt): boolean // false = 그 항목은 대상에서 뺌
  onDragOver?(d: DragInfo): void // 집기·움직임·armed 바뀜마다
  edgeHold?(): boolean // true = 지금 손으로 온 자리에서는 가장자리 밀기 안 함(구역 맞춤 후보). onDragOver 뒤에 물음
  onDrop?(d: DragInfo): boolean // true = 사용처가 처리함(보드는 자리 patch를 보내지 않음)
  grid?: number // 위치·크기 최소 단위(보드 좌표). 끄는 사본은 자유, 놓일 자리 그림자만 이 단위로
  // 잡는 자리를 누른 채(끌기 전·끄는 중) 8px 안에 ms 동안 머묾 = ready, 그 누름이 끝나면 end(onDrop 뒤, 둘째 손가락 크기 조절이면 앞). ready 뒤엔 가장자리 밀기 안 함. 밀고 있는 동안은 시간을 안 잼
  still?: { ms: number; can(id: string): boolean; ready(id: string, at: Pt, dragging: boolean): void; end(): void } // at = 보드 기준 화면 px
  canLandAt?(client: Pt): boolean // false = 거기 놓으면 자리 저장이 아님(그림자 숨김). 보드 밖은 묻지 않고 숨김
  focusId?: string // U3: 링크로 열 때 처음 카메라를 이 항목에
  magnet?: boolean | Partial<MagnetOptions> // R6 자석 모드(N1~N6 옵션)
  camera?: Partial<CameraOptions> // B1 자석 카메라 규칙(follow)
  inertia?: Inertia // R2. tau 0 = 끔
  lineStyle?: LineStyle
  size?: SizeLimit
  zoom?: Zoom
  look?: LookOverride // R8 겉모양
  shapeOf?(item: BoardItem): Corners // 항목 모서리 둥글기 [좌상, 우상, 우하, 좌하](보드 px). 선택 고리·놓일 자리가 따름. 없으면 theme.shape
  ringOf?(item: BoardItem): string | undefined // 항목별 선택 고리 색. 없으면 look.ring.color
  markOf?(item: BoardItem): string | undefined // 항목별 유지 표시 색(CM-D19 도착 윤곽선). 선택 고리 바깥, 화면 px 고정
  backdrop?: boolean // 바탕 점 격자 + (0,0) 기준 축. 기본 켜짐
  under?(s: number): ReactNode // 보드 좌표 층(카드·점 격자 아래, 카메라를 따라감). s = 장식 크기용 배율(움직이는 동안 시작 배율로 묶임). 누르기는 지나감
  over?(s: number): ReactNode // 보드 좌표 층(카드 위). 누를 요소는 pointer-events auto + data-board-ui(보드가 안 가져감). s·CSS 변수 --board-s = 장식 크기용 배율(움직이는 동안 묶임, 멈추면 지금 배율). --board-vl·vt·vr = 지금 보이는 영역의 왼쪽·위·오른쪽(보드 좌표 px, 늘 지금 값)
  onKeyboard?(open: boolean): void // 모바일 키보드 열림·닫힘(N7 판정, 어느 입력칸이든)
  keyboardFit?(el: Element, view: KeyboardView): Cam | null | undefined // N7 맞춤을 사용처가 정함: Cam = 그 카메라로, null = 안 움직임, undefined = 기본(입력칸 가운데). Nexus 터미널 카드(F6)
  onKeyboardCam?(el: Element, cam: Cam, view: KeyboardView): void // N7: 키보드가 열린 동안 손으로 카메라를 움직였으면, 닫힐 때·다른 입력칸으로 옮길 때 그 카메라를 알림(el = 맞췄던 입력칸, view = 열린 동안의 보이는 영역). Nexus 작업J
  camMode?: boolean // 카메라 모드: 카드 위도 카메라 조작, 휠 = 확대, 누르고 있기 뒤 메뉴 쪽이 아닌 방향으로 끌기 = 영역(REF-camera-mode.md, HP)
  areaArmed?: boolean // 카메라 모드 [영역]: 다음 한 번 끌기 = 영역 그리기
  onArea?(r: Rect | null): void // 영역 그리기를 뗌(보드 좌표). null = 취소·너무 작음
  style?: CSSProperties
}

const STILL_PX = 8 // still: 이 안에서 움직인 것은 머문 것으로 봄(손 떨림)
const AREA_MIN = 16 // 영역 그리기: 가로·세로 중 큰 쪽이 이만큼(화면 px) 안 되면 취소(Q4(작은 끌기))
const LANDED_MS = 600 // 놓기·크기 조절이 끝난 항목은 이 동안 미끄러짐·사라짐 없이 바로(사용처가 늦게 반영해도 튀지 않게)
const MOVING_IDLE_MS = 250 // 카메라가 이만큼 멈추면 묶은 장식 배율을 풀고 배경 점을 다시 보임
const GHOST_Z = PRESS_Z - 1 // 끄는 카드(document.body 위): 다른 보드·패널 위에서도 보이게, 고리 층(PRESS_Z)보다는 아래
const FIT_PAD = 24, FOCUS_PAD = 12, REVEAL_MARGIN = 24 // 입력칸 포커스: 화면 가장자리에서 띄울 거리(px, 2026-11-14 사용자)
const MAGNET_SNAP_MS = 400 // 자석: 휠 확대가 멈추고 이만큼 지나면 지금 카드로 돌아감
const FIT_KEEP = 24 // KL9: 카드 맞춤에 걸린 뒤 확대 없이 이만큼(화면 px) 옮기면 손을 떼도 가운데로 안 당김
const WHEEL_NAV_GAP = 450 // 자석: 휠 한 묶음 = 카드 한 장
const WHEEL_NAV_MIN = 4
const KEY_SCROLL = 0.8 // 자석: 넘치는 카드에서 방향키 = 화면의 이만큼 이동
const KB_WAIT = 1000 // N7: 포커스 뒤 이 안에 키보드가 안 열리면 저장 버림(열림 판정은 core/keyboard.ts)
const FOCUS_INPUT = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
const KEY_DIR: Record<string, Pt> = { ArrowRight: { x: 1, y: 0 }, ArrowLeft: { x: -1, y: 0 }, ArrowDown: { x: 0, y: 1 }, ArrowUp: { x: 0, y: -1 } }

// at = 보드 기준 포인터, origin = 집을 때 보드의 화면 위치, land = 놓일 자리 그림자를 보일지(보드 안·armed 아님·canLandAt)
// q = 집을 때 화면 px / 레이아웃 px(탁자 위 창 안 보드, GT1). at·카메라는 레이아웃 px라 화면 좌표로 바꿀 때 곱함
interface Drag { id: string; off: Pt; x: number; y: number; at: Pt; origin: Pt; land: boolean; group: string[]; q: number }
const carriedBy = (d: Drag | null | undefined, it: BoardItem) => !!d && (it.follow === d.id || d.group.includes(it.id)) // 끄는 항목을 따라 움직이는 항목
interface Rsz { id: string; corner: Corner; r0: Rect; r: Rect } // r0 = 시작 사각형, r = 끄는 중(격자 전)

export type Corners = readonly [number, number, number, number]
export interface SizeTagSpec { rect: Rect; at: string; text: string; color?: string; ink?: string } // rect = 보드 좌표, at = 잡은 꼭짓점·변(n·s·e·w 또는 t·b·l·r)
// 고리는 콘텐츠 바깥 width만큼 -> 둥근 모서리는 r + width(같은 중심), 각진 모서리(0)는 그대로 각지게
const radiusCss = (c: Corners, width = 0) => c.map((r) => `${r > 0 ? r + width : 0}px`).join(' ')
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const sameCam = (a: Cam, b?: Cam) => !!b && a.s === b.s && a.tx === b.tx && a.ty === b.ty

function useCoarse() {
  const [c, setC] = useState(false)
  useEffect(() => {
    const m = window.matchMedia('(pointer: coarse)')
    const on = () => setC(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return c
}

export function Board(p: BoardProps) {
  const theme = useTheme()
  const shapeFor = (it?: BoardItem): Corners => {
    const r = Number(theme.shape.borderRadius)
    return (it && p.shapeOf?.(it)) || [r, r, r, r]
  }
  const look = useMemo(() => mergeLook(defaultLook(theme), p.look), [theme, p.look])
  const coarse = useCoarse()
  const host = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const [vp, setVp] = useState<Viewport>()
  const [camI, setCamI] = useState<Cam | undefined>(p.cam)
  const [curI, setCurI] = useState<string>() // 자석 지금 카드(사용처가 selected를 안 받을 때)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [rsz, setRsz] = useState<Rsz | null>(null)
  const [extLanding, setExtLanding] = useState<readonly Rect[]>([]) // 다른 보드에서 끌어온 카드의 놓일 자리(showLanding)
  const [area, setArea] = useState<{ a: Pt; b: Pt; pick: boolean } | null>(null) // 카메라 모드 영역·고르기 사각형(보드 기준 화면 px)
  const [hover, setHover] = useState<string>()
  const anim = useRef({ raf: 0, on: false })
  const fling = useRef({ raf: 0, on: false })
  const press = useRef<PressApi>(null)
  // IC2: 창 몸의 두 번 탭 유지 = 이 보드 고리(창엔 그 자리 두 번 탭 동작이 없어 꺼짐 모양)
  const relay = useMemo<PressRelay>(() => {
    const local = (c: Pt) => {
      const el = host.current, b = el?.getBoundingClientRect(), q = el ? screenScale(el) : 1
      return b ? { x: (c.x - b.left) / q, y: (c.y - b.top) / q } : c
    }
    return {
      second: (c) => press.current?.second(local(c), PRESS_OFF),
      zoom: () => press.current?.zoom(),
      zoomMove: (f) => press.current?.zoomMove(f),
      end: (moved) => (moved ? press.current?.release() : press.current?.cancel()),
      start: (c) => press.current?.start(local(c), { tap: true, dbl: false }),
      tap: () => press.current?.tap(),
      cancel: () => press.current?.cancel(),
      grab: (c, kind) => press.current?.grab(local(c), kind),
      grabMove: (c) => press.current?.grabMove(local(c)),
      grabEnd: () => press.current?.grabEnd(),
    }
  }, [])
  const rszAt = useRef<Pt>({ x: 0, y: 0 }) // GR2 크기 조절을 누른 곳(host px)
  const sizeRect = useRef<{ id: string; r: Rect } | null>(null) // TR1(끌기 중 둘째 손가락 크기 조절) 동안 그 항목의 사각형(놓은 자리·바꾼 크기가 items에 오기 전에도 이어서 쓰게). 손가락을 다 떼거나 다시 들면 비움
  const rszFlip = useRef(1) // TR2: 오른쪽 고정(sw)일 때 -1 — gesture의 "커진 양"을 왼쪽 변 이동으로 바꿈
  const rszW = useRef<Pt>({ x: 0, y: 0 }) // 그 곳의 보드 좌표(가장자리 밀기로 카메라가 움직여도 크기는 보드 좌표로 잼)
  const pressing = useRef<{ on: boolean; zoom?: boolean; hold?: { id?: string; at: Pt } }>({ on: false }) // 이번 누름에 지시자를 띄웠는지 · 두 번 탭 유지 중 · 열린 메뉴의 자리
  const pendingTap = useRef<{ timer: number; run(): void } | undefined>(undefined) // 들어가는 탭(300ms 대기)
  const over = useRef({ target: undefined as string | undefined, armed: false, timer: 0 }) // 끄는 중 겹침 대상
  const boardCur = useRef<string | undefined>(undefined) // BU1: 보드가 마지막으로 맞춘 자석 카드(사용처가 바꾼 selected와 구별)
  const born = useRef<Map<string, number> | null>(null) // BU2: 항목 id -> 나타나기 시작한 시각(처음 그린 항목은 0)
  // N7 키보드 맞춤: newKbJudge = 열림 판정(core/keyboard.ts), settle = 기준 다시 잡기 타이머, saved = 키보드 열리기 직전 카메라, restoring = 닫혀서 돌아가는 중
  // fit = 마지막으로 맞춘 입력칸과 그때 보이는 높이(열린 동안 높이가 더 바뀌면 다시 맞춤, 사용자가 움직이면 지움), from = 열리기 직전 화면 높이
  const kb = useRef({ ...newKbJudge(), settle: 0, saved: undefined as Cam | undefined, wait: 0, restoring: false, fit: undefined as { el: Element; h: number } | undefined, from: 0, target: undefined as Element | undefined, moved: false, view: undefined as KeyboardView | undefined }) // target·moved·view = 이번 키보드의 입력칸·손으로 움직임·보이는 영역(onKeyboardCam)
  const prevVp = useRef<Viewport>(undefined) // 화면 크기 변화의 기준(지난 크기)
  const zoom = p.zoom ?? DEFAULT_ZOOM // 제스처 처리기는 처음 값을 씀 -> 사용처는 상수로 넘길 것
  const base = clamp(p.baseZoom ?? 1, zoom.min, zoom.max) // BZ: 렌더 때 값, 제스처 처리기는 baseNow()
  const tune = { ...DEFAULT_TUNE, ...p.tune }
  // PF1: 카메라는 보드 안 값이 기준. 사용처의 cam은 값이 바뀐 때만 따라간다(뒤로 가기 등), 늦게 돌려준 같은 값은 무시
  // PF9: 지금 카메라 = live. 배율이 그대로인 이동은 state를 안 바꾸고 DOM transform만 씀(applyCam) -> 그리는 값은 늘 live에서 읽는다
  const live = useRef(camI)
  const [camProp, setCamProp] = useState(p.cam)
  if (p.cam !== camProp) {
    setCamProp(p.cam)
    if (p.cam && !sameCam(p.cam, live.current)) {
      live.current = p.cam
      setCamI(p.cam)
    }
  }
  const cam0 = live.current
  const cam = cam0 && vp && cam0.s > zoom.max ? zoomAt(cam0, zoom.max / cam0.s, { x: vp.w / 2, y: vp.h / 2 }, zoom) : cam0 // 주소 등에서 온 배율이 상한보다 크면 화면 가운데 기준으로 낮춤
  const rendered = useRef(cam) // 지금 화면(DOM)에 그려진 카메라: DOM 측정을 보드 좌표로 바꿀 때
  rendered.current = cam
  const magnet = p.magnet ? { ...DEFAULT_MAGNET, ...(p.magnet === true ? {} : p.magnet) } : undefined
  const groupsKey = JSON.stringify(magnet?.groups ?? [])
  const units = useMemo(() => magnetUnits(p.items, magnet?.groups), [p.items, groupsKey])
  const current = magnet ? (p.selected ?? curI ?? p.focusId ?? p.items[0]?.id) : undefined

  const content = useMemo(() => inflate(bounds(p.items) ?? { x: 0, y: 0, w: 1, h: 1 }, FIT_PAD), [p.items])
  const minS = vp ? fit(content, vp, base, zoom).s : zoom.min

  // 최신 값을 제스처 핸들러(한 번만 붙임)에서 읽기 위한 거울.
  // 재발 방지(F3 핀치 버그): setCam이 cam을 여기에 바로 써서, 한 움직임 안의 zoom 다음 pan이 렌더 전 옛 카메라에서 계산되지 않게 한다.
  const S = useRef({
    p, cam, vp, drag, rsz, minS, content, magnet, units, current, coarse, look, tune,
    pressed: false, zoomed: false, panStart: undefined as Cam | undefined, raw: { tx: 0, ty: 0 }, moved: { x: 0, y: 0 }, axis: undefined as 'x' | 'y' | 'free' | undefined,
  })
  Object.assign(S.current, { p, cam, vp, drag, rsz, minS, content, magnet, units, current, coarse, look, tune })
  const animMs = useRef(look.move.ms)
  animMs.current = look.move.ms
  const landed = useRef(new Map<string, number>()) // 항목 id -> 이 시각까지 미끄러짐·사라짐 없음
  const land = (ids: string[]) => ids.forEach((id) => landed.current.set(id, performance.now() + LANDED_MS))

  // notify = false: 사용처에 알리지 않음(처음 맞춘 카메라가 주소에 붙지 않게)
  // 작업I 2차(12-07): 카드·아래·위 층은 레이어(will-change)를 움직임에 맞춰 켜고 끄지 않음(12-09부터 터치 기기는 아예 안 올림, 아래 layered). 움직일 때만 올리고 풀면 시작·멈춤 순간 레이어가 생기고 합쳐지며
  // 터미널 등을 통째로 다시 래스터해 폰에서 깜빡였음(옛 PF6 = 움직이는 동안만 고정, 늘 걸면 확대 뒤 흐림 걱정 — 폰 확인 대상, vault REF-pinch-flicker.md)
  const moving = useRef(0)
  // 움직이는 동안 화면 px 고정 장식(고름 테두리·크기 조절 띠·손잡이 = 값/배율)은 시작 때 배율로 묶고 멈추면 한 번 맞춤.
  // 배율 걸음마다 바꾸면 그 카드 내용(터미널)까지 다시 래스터해 폰에서 흰 칸이 보였음(12-05, vault REF-term-zoom-flicker.md)
  // 작업I(12-06): --board-s·over(s)도 묶은 배율, 배율이 바뀌면 배경 점은 숨김(층 레이어와 같이 해야 래스터가 줄어듦, vault REF-pinch-flicker.md)
  const uiS = useRef<number | null>(null)
  const [, setUiTick] = useState(0)
  const dots = () => backdrop.current?.children[0] as HTMLElement | undefined
  const markMoving = (zoom: boolean) => {
    const w = world.current
    if (!w) return
    if (!moving.current) {
      w.dataset.boardMoving = '' // 칠하기와 무관한 표시(시험이 움직이는 중을 읽음)
      uiS.current = S.current.cam?.s ?? null
    }
    // 점 숨김 = opacity(visibility는 레이어가 사라져 돌아올 때 새로 생김). React style에 없는 속성이라 다시 그려도 안 덮임
    const d = zoom ? dots() : undefined
    if (d) {
      d.style.setProperty('transition', 'none')
      d.style.setProperty('opacity', '0')
    }
    clearTimeout(moving.current)
    const done = () => {
      // BZP2(12-19): 핀치·두 번 탭 끌기로 확대 중 손가락을 댄 채 멈춤(걸림 등) = 아직 움직임 — 놓은 뒤 MOVING_IDLE_MS에 풂(Q9 핀치 중 이름표 안 켬)
      if (S.current.pressed && S.current.zoomed) return void (moving.current = window.setTimeout(done, MOVING_IDLE_MS))
      moving.current = 0
      delete w.dataset.boardMoving
      const d = dots()
      if (d?.style.opacity === '0') {
        d.style.setProperty('transition', 'opacity 0.15s')
        d.style.removeProperty('opacity')
      }
      if (uiS.current !== null) {
        uiS.current = null
        setUiTick((n) => n + 1)
      }
    }
    moving.current = window.setTimeout(done, MOVING_IDLE_MS)
  }
  useEffect(() => () => clearTimeout(moving.current), [])
  const backdrop = useRef<HTMLDivElement>(null)
  const underEl = useRef<HTMLDivElement>(null), overEl = useRef<HTMLDivElement>(null)
  const applyCam = (k: Cam) => {
    rendered.current = k
    if (world.current) world.current.style.transform = worldTransform(k)
    for (const l of [underEl.current, overEl.current]) if (l) l.style.transform = worldTransform(k)
    overEl.current?.style.setProperty('--board-s', String(uiS.current ?? k.s)) // 움직이는 동안 묶음(markMoving)
    const o = overEl.current, v = S.current.vp
    if (o && v) for (const [n, x] of Object.entries(viewVars(k, v))) o.style.setProperty(n, x)
    const b = backdrop.current
    if (b) {
      const t = backdropTransforms(k, S.current.look.backdrop)
      ;[t.dots, t.x, t.y].forEach((v, i) => ((b.children[i] as HTMLElement).style.transform = v))
    }
  }
  // 재발 방지(PF9): React는 지난 렌더 값과만 비교하므로, DOM을 직접 바꾼 뒤 같은 값으로 다시 그리면 DOM이 옛 자리에 남는다 -> 그릴 때마다 live로 다시 맞춤
  useLayoutEffect(() => {
    if (rendered.current) applyCam(rendered.current)
  })
  const setCam = (k: Cam, notify = true): Cam => {
    const s = S.current, b = kb.current
    // 키보드가 열린 동안·돌아가는 동안은 범위 제한 없음(입력칸 맞춤은 내용 밖으로 나갈 수 있음)
    const next = s.p.mode === 'view' && s.p.bounded !== false && !s.magnet && s.vp && !b.open && !b.restoring ? clampToContent(k, s.content, s.vp, s.minS, zoom) : k
    if (s.cam) markMoving(s.cam.s !== next.s)
    const prev = live.current
    s.cam = next
    live.current = next
    if (prev && prev.s === next.s && next.s <= zoom.max && world.current) applyCam(next)
    else setCamI(next)
    if (notify) s.p.onCamChange?.(next)
    return next
  }
  const stopMotion = () => {
    cancelAnimationFrame(anim.current.raf)
    anim.current.on = false
    cancelAnimationFrame(fling.current.raf)
    fling.current.on = false
    kb.current.restoring = false
  }
  const animateTo = (to: Cam, done?: () => void) => {
    stopMotion()
    kb.current.moved = false // 프로그램이 옮긴 카메라는 손으로 맞춘 것이 아님(onKeyboardCam)
    edgeStop.current = { x: newEdge(), y: newEdge() } // ED-Q2: 이미 그 자리여서 카메라가 안 바뀌어도 맞춤·도착 뒤에는 바로 움직이게
    const from = S.current.cam
    if (!from) {
      setCam(to)
      return done?.()
    }
    const t0 = performance.now()
    anim.current.on = true
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - t0) / animMs.current)) // 첫 프레임 시각이 t0보다 앞설 수 있음 -> 음수면 배율이 음수가 돼 탭이 멈춤(시험-F5-4)
      setCam(lerpCam(from, to, 1 - (1 - t) ** 3))
      if (t < 1) anim.current.raf = requestAnimationFrame(step)
      else {
        anim.current.on = false
        done?.()
      }
    }
    anim.current.raf = requestAnimationFrame(step)
  }
  const sized = (it: BoardItem): Rect => {
    const e = S.current.p.expanded
    return e?.id === it.id ? { x: it.x, y: it.y, w: e.w, h: e.h } : it
  }
  const baseNow = () => clamp(S.current.p.baseZoom ?? 1, zoom.min, zoom.max) // BZ: 제스처·handle에서 읽는 지금 기준 배율
  const itemCam = (id: string | undefined, pad: number, maxS: number) => {
    const s = S.current, it = id ? s.p.items.find((x) => x.id === id) : undefined
    return it && s.vp ? fit(inflate(it, pad), s.vp, maxS, zoom) : undefined
  }

  // ---- 자석(R6 + 2차 N1~N6) ----
  // GP9: 선택 모드에서 고를 수 있는 항목
  const picking = (id: string) => {
    const s = S.current
    return !!s.p.selecting && s.p.canSelect?.(id) !== false && s.p.items.some((x) => x.id === id)
  }
  const grabSelNow = () => !!S.current.p.selecting && !!S.current.p.selectGrab // 탁자 방식 선택 모드(핸들러용, 지금 값)
  // 고르기 사각형(보드 좌표)에 걸친 항목 중 고를 수 있는 것
  const hitBy = (a: Pt, b: Pt) => {
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), s = S.current
    return s.p.items.filter((it) => it.x < x1 && it.x + it.w > x0 && it.y < y1 && it.y + it.h > y0 && s.p.canSelect?.(it.id) !== false).map((it) => it.id)
  }
  // C4 Q8: 이동·크기 상태에서 다른 항목을 누름 = 넘겨받을 항목(지금 항목·그 묶음이면 없음)
  const arrNext = (id: string | undefined, target: Element | null) => {
    const s = S.current, a = s.p.arranging
    if (!a || !id || s.p.mode !== 'edit' || id === a || s.p.items.find((x) => x.id === id)?.follow === a) return undefined
    const n = s.p.arrangeOf?.(id, target)
    return n && n !== a && s.p.canDrag?.(n) !== false ? n : undefined
  }
  const otherArr = (id: string) => {
    const s = S.current, a = s.p.arranging
    return !!a && id !== a && s.p.items.find((x) => x.id === id)?.follow !== a
  }
  const curUnit = () => {
    const s = S.current
    return unitOf(s.units, s.current) ?? s.units[0]
  }
  const ifHidden = () => S.current.p.camera?.follow === 'ifHidden'
  // 이동 범위. ifHidden = 단위가 다 보이는 위치 전체(그대로 둔 카메라도 범위 안이어야 끌 때 튀지 않음)
  const curRange = (scale: number): MagnetRange | undefined => {
    const s = S.current, u = curUnit()
    return u && s.vp && s.magnet ? (ifHidden() ? magnetZone : magnetRange)(u, s.vp, scale, s.magnet.margin) : undefined
  }
  const inRange = (k: Cam): Cam => {
    const r = curRange(k.s)
    return r ? { ...k, tx: clamp(k.tx, r.x[0], r.x[1]), ty: clamp(k.ty, r.y[0], r.y[1]) } : k
  }
  // 그 카드(가 든 묶음)로 이동해 맞춤. 넘치는 카드는 왼쪽 위부터, 왼쪽·위로 넘어왔으면 오른쪽·아래끝부터
  const goTo = (id: string | undefined, dir?: Pt, follow = S.current.p.camera?.follow) => {
    const s = S.current, u = unitOf(s.units, id)
    if (!u || !s.vp || !s.magnet || !id) return
    boardCur.current = id
    if (id !== s.current) {
      s.current = id
      setCurI(id)
      if (id !== s.p.selected) s.p.onSelect?.(id)
    }
    const card = s.p.items.find((x) => x.id === id)
    if (follow === 'ifHidden' && s.cam && card && keepCamera(s.cam, u, card, s.vp, s.magnet, zoom)) return
    const k = magnetFit(u, s.vp, s.magnet, zoom, { x: dir && dir.x < 0 ? 'end' : 'start', y: dir && dir.y < 0 ? 'end' : 'start' })
    // 묶음 안 카드를 고르면(옆에서 넘어온 게 아니면) 그 카드의 왼쪽 위가 보이게, 묶음 범위 안에서
    const it = !dir && u.ids.length > 1 ? s.p.items.find((x) => x.id === id) : undefined
    if (it) {
      const r = magnetRange(u, s.vp, k.s, s.magnet.margin), m = s.magnet.margin
      k.tx = clamp(m - it.x * k.s, r.x[0], r.x[1])
      k.ty = clamp(m - it.y * k.s, r.y[0], r.y[1])
    }
    animateTo(k)
  }
  // 지금 단위에 다시 맞춤. 화면 가운데에 있던 지점을 유지한 채 범위 안으로(핀치 뒤·화면 크기·마진 변경·끝 너머에서 놓음). ifHidden = 다 보이고 배율이 맞으면 그대로
  const settle = () => {
    const s = S.current, u = curUnit(), vp = s.vp
    if (!u || !vp || !s.magnet || kb.current.open) return
    const k = magnetFit(u, vp, s.magnet, zoom), c = s.cam
    if (!c) return animateTo(k)
    if (ifHidden() && keepCamera(c, u, u, vp, s.magnet, zoom)) return
    animateTo(inRange({ s: k.s, tx: vp.w / 2 - ((vp.w / 2 - c.tx) / c.s) * k.s, ty: vp.h / 2 - ((vp.h / 2 - c.ty) / c.s) * k.s }))
  }
  const goDir = (dir: Pt) => {
    const s = S.current, u = curUnit()
    if (!u) return
    const next = nearestInDirection(s.units, u.id, dir, s.magnet?.cone)
    if (next) goTo(next.id, dir)
    else settle()
  }
  // 넘치는 카드 안 이동(휠·방향키). 움직였으면 true, 이미 끝이면 false
  const scrollBy = (d: Pt, smooth: boolean) => {
    const s = S.current, k = s.cam, u = curUnit()
    if (!k || !u || !s.vp || !s.magnet) return false
    // 재발 방지: 넘치는 축만 이동. ifHidden의 zone은 안 넘치는 카드도 범위가 있어서, 막지 않으면 방향키·휠이 다음 카드 대신 화면을 민다
    const r = magnetRange(u, s.vp, k.s, s.magnet.margin)
    const to = inRange({ ...k, tx: k.tx + (r.x[0] < r.x[1] ? d.x : 0), ty: k.ty + (r.y[0] < r.y[1] ? d.y : 0) })
    if (Math.abs(to.tx - k.tx) < 0.5 && Math.abs(to.ty - k.ty) < 0.5) return false
    if (smooth) animateTo(to)
    else setCam(to)
    return true
  }

  // KE: 걸림이 볼 키보드 위 보이는 영역. undefined = 키보드 닫힘(화면 전체), null = 열렸는데 아직 모름(안 걸림)
  const kbStopView = (): KeyboardView | undefined | null => (kb.current.open ? kb.current.view ?? null : undefined)

  // ED(카드 끝 걸림): 손·휠·관성으로 k에서 dx·dy 옮긴 카메라. v(관성 속도, px/s)를 주면 빠른 축은 지나감. hit = 이번에 멈춘 축
  const edgePan = (k: Cam, dx: number, dy: number, v?: Pt) => {
    const s = S.current, kv = kbStopView(), vp = kv ?? s.vp, stop = vp && !s.magnet && kv !== null && !s.p.expanded ? s.p.edgeStop?.(kv) : undefined
    const l = stop && vp ? edgeLines(k, stop.rect, vp, stop.bottom) : {}, now = performance.now()
    const x = edgeStep(edgeStop.current.x, k.tx, dx, l.x, now, !!v && Math.abs(v.x) >= ED_PASS), y = edgeStep(edgeStop.current.y, k.ty, dy, l.y, now, !!v && Math.abs(v.y) >= ED_PASS)
    if ((x.hit || y.hit) && s.coarse) navigator.vibrate?.(10)
    return { ...k, tx: k.tx + x.d, ty: k.ty + y.d }
  }

  // KL9 자리로: 손으로 확대해 걸린 것이라 animateTo가 지운 moved(키보드 카메라 기억)를 되살림
  const arriveFit = (to: Cam) => {
    const moved = kb.current.moved
    animateTo(to)
    kb.current.moved = moved
  }

  // R2 관성. limit = 매 걸음 카메라를 범위 안으로(자석 긴 카드). 막힌 축은 바로 멈춤
  const startFling = (v0: Pt, limit?: (k: Cam) => Cam) => {
    const o = S.current.p.inertia ?? DEFAULT_INERTIA
    let v = flingStart(v0, o)
    if (!v) return
    let t0 = performance.now()
    fling.current.on = true
    const step = (now: number) => {
      const k = S.current.cam
      if (!k || !v) return void (fling.current.on = false)
      const r = flingStep(v, (now - t0) / 1000, o)
      t0 = now
      const want = { ...k, tx: k.tx + r.d.x, ty: k.ty + r.d.y }
      const got = setCam(limit ? limit(want) : edgePan(k, r.d.x, r.d.y, v))
      v = r.v && { x: edgeStop.current.x.held || Math.abs(got.tx - want.tx) > 0.5 ? 0 : r.v.x, y: edgeStop.current.y.held || Math.abs(got.ty - want.ty) > 0.5 ? 0 : r.v.y }
      if (v && Math.hypot(v.x, v.y) > 0) fling.current.raf = requestAnimationFrame(step)
      else fling.current.on = false
    }
    fling.current.raf = requestAnimationFrame(step)
  }

  // ---- N7 키보드 맞춤(터치 기기만) ----
  // 배율 = 1 미만이면 1까지, 1 이상이면 지금 배율 유지. 입력칸이 화면 가로 - 마진 x 2보다 넓어지면 그만큼만. 입력칸 가운데 = 키보드 위 보이는 영역 가운데
  const fitInput = (el: Element, view: KeyboardView): boolean => {
    const k = rendered.current, hb = host.current?.getBoundingClientRect()
    if (!k || !hb) return false
    const own = S.current.p.keyboardFit?.(el, view)
    if (own === null) return (kb.current.fit = undefined), false
    if (own) {
      kb.current.fit = { el, h: view.h }
      animateTo(own)
      return true
    }
    const r = el.getBoundingClientRect(), q = screenScale(host.current!)
    const a = toWorld(k, { x: (r.left - hb.left) / q, y: (r.top - hb.top) / q }), b = toWorld(k, { x: (r.right - hb.left) / q, y: (r.bottom - hb.top) / q })
    const margin = S.current.magnet?.margin ?? DEFAULT_MAGNET.margin
    const s = clamp(Math.min((view.w - margin * 2) / Math.max(1, b.x - a.x), Math.max(1, k.s)), zoom.min, zoom.max)
    kb.current.fit = { el, h: view.h }
    animateTo({ s, tx: view.w / 2 - ((a.x + b.x) / 2) * s, ty: (view.top + view.h) / 2 - ((a.y + b.y) / 2) * s })
    return true
  }
  // 순서 의존: 카메라를 옮기기(animateTo = moved를 지움) 전에 불러야 손으로 맞춘 카메라가 전해진다
  const tellKbCam = () => {
    const b = kb.current, k = S.current.cam
    if (b.moved && b.target && b.view && k) S.current.p.onKeyboardCam?.(b.target, k, b.view)
    b.moved = false
  }
  const kbView = (): KeyboardView | undefined => {
    const vv = window.visualViewport, el = host.current, vp = S.current.vp
    return vv && el && vp ? { w: vp.w, h: vp.h, top: Math.max(0, (vv.offsetTop - el.getBoundingClientRect().top) / screenScale(el)) } : undefined
  }
  // 누른 칸의 보드 좌표: 글 편집 칸은 커서 줄, 나머지는 칸 전체
  const focusRect = (el: Element): Rect | undefined => {
    const k = rendered.current, hb = host.current?.getBoundingClientRect()
    if (!k || !hb) return
    const sel = el.matches('[contenteditable]') ? window.getSelection() : null
    const cr = sel?.rangeCount && el.contains(sel.anchorNode) ? sel.getRangeAt(0).getClientRects()[0] : undefined
    const r = cr && cr.height > 0 ? cr : el.getBoundingClientRect(), q = screenScale(host.current!)
    const a = toWorld(k, { x: (r.left - hb.left) / q, y: (r.top - hb.top) / q }), b = toWorld(k, { x: (r.right - hb.left) / q, y: (r.bottom - hb.top) / q })
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
  }
  const boardInput = (el: Element | null) => (el && el.matches(FOCUS_INPUT) && el.closest('[data-board-host]') === host.current && el.closest('[data-board-item]') ? el : null) // 안쪽 창 보드의 입력칸은 그 보드가
  // viewOf는 판정 뒤에 부른다(열림이면 가려지는 주소 줄을 뺀 높이, KB2)
  const watchKeyboard = (vv: VisualViewport, viewOf: () => KeyboardView) => {
    const b = kb.current, full = vv.height * vv.scale
    const turn = kbJudge(b, full, vv.width * vv.scale, !!document.fullscreenElement, S.current.coarse, performance.now()), view = viewOf()
    clearTimeout(b.settle)
    if (!b.open) b.settle = window.setTimeout(() => kbSettle(b, full), KB_SETTLE)
    if (turn === 'open') {
      b.from = S.current.vp?.h ?? 0
      clearTimeout(b.wait)
      S.current.p.onKeyboard?.(true)
      const el = S.current.coarse ? boardInput(document.activeElement) : null
      b.target = el ?? undefined
      b.moved = false
      b.view = view
      if (!el) return
      b.saved ??= S.current.cam // 포커스 때 못 저장했으면(이미 포커스된 입력칸을 다시 눌러 열림) 지금 카메라 = 열리기 직전
      fitInput(el, view)
    } else if (turn === 'close') {
      b.fit = undefined
      tellKbCam()
      b.target = b.view = undefined
      S.current.p.onKeyboard?.(false)
      const to = b.saved
      b.saved = undefined
      if (!to) {
        // 재발 방지(시험-F6-5): 열린 동안 건너뛴 "가운데 고정"이 닫힐 때만 적용되면 키보드 높이의 절반만큼 밀린다
        // -> 돌아갈 카메라가 없으면 기준 높이를 열리기 직전으로 되돌려, 닫힌 뒤 높이를 그것과 비교하게 한다
        if (prevVp.current && b.from) prevVp.current = { ...prevVp.current, h: b.from }
        return
      }
      animateTo(to, () => (kb.current.restoring = false))
      b.restoring = true // animateTo 안의 stopMotion이 지우므로 그 뒤에 켠다
    } else if (b.open) {
      b.view = view
      if (b.fit && Math.abs(view.h - b.fit.h) > 1 && document.activeElement === b.fit.el) fitInput(b.fit.el, view) // 키보드가 여러 단계로 올라옴(Edge 자동 채우기 줄·아래 막대 변화) -> 문턱을 넘은 순간의 높이로만 맞추면 어긋남
    }
  }

  const timers = useRef({ snap: 0, wheelNav: 0, wheelScroll: 0 })
  const dz = useRef({ acc: 0, t: 0 }) // DZ 걸림 상태(core/detent.ts)
  const edgeStop = useRef({ x: newEdge(), y: newEdge() }) // ED 걸림 상태(core/edgeDetent.ts)
  const fitHit = useRef<{ cam: Cam; pan: number } | null>(null) // KL9: 누른 채 카드 맞춤에 걸림 -> 손을 떼면 이 카메라로. pan = 그 뒤 확대 없이 옮긴 거리

  // 화면 크기: 모바일 키보드가 열리면 보이는 높이(visualViewport)로 줄여 잡는다(REF-mobile-viewport.md)
  useEffect(() => {
    const el = host.current!
    const nested = !!el.closest('[data-board-window]')
    const measure = () => {
      const r = el.getBoundingClientRect(), q = screenScale(el) // GT1: 화면 크기는 레이아웃 px(바깥 탁자 확대·축소로 바뀌지 않음)
      const W = q === 1 ? r.width : el.offsetWidth, H = q === 1 ? r.height : el.offsetHeight
      const vv = window.visualViewport
      // 탁자 위 창 안 보드는 화면 아래로 나가 있어도 줄이지 않음(창은 바깥 탁자를 따라 움직이고, 이 측정은 크기가 바뀔 때만 다시 함)
      const heightNow = () => (vv && !nested ? Math.min(H, (vv.offsetTop + vv.height - kbStripNow(kb.current.open) - r.top) / q) : H)
      if (vv) watchKeyboard(vv, () => ({ w: W, h: heightNow(), top: Math.max(0, (vv.offsetTop - r.top) / q) }))
      const h = heightNow()
      setVp((o) => (o && o.w === W && o.h === h ? o : { w: W, h }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.visualViewport?.removeEventListener('resize', measure)
      clearTimeout(kb.current.wait)
      clearTimeout(kb.current.settle)
    }
  }, [])

  // 처음 카메라: 주어진 cam > initialCam > 자석 지금 카드 > focusId 항목(U3) > 전체 맞춤. 사용자가 움직이기 전엔 onCamChange를 부르지 않는다
  useEffect(() => {
    if (!vp || cam) return
    const u = magnet && unitOf(units, current)
    const k = p.initialCam?.(vp) || (magnet && u && magnetFit(u, vp, magnet, zoom)) || (p.focusId && itemCam(p.focusId, FIT_PAD, base)) || fit(content, vp, base, zoom)
    setCam(k, false)
  }, [vp, cam])

  // 화면 크기가 바뀌면: 자석 = 지금 카드 다시 맞춤, 그 밖 = resizeAnchor 지점 고정(+ 보기 모드는 범위 다시 맞춤). 키보드로 바뀐 건 N7이 맡는다
  useEffect(() => {
    const prev = prevVp.current
    prevVp.current = vp
    if (!vp || !cam || kb.current.open || kb.current.restoring) return
    if (magnet) return settle()
    const shift = prev && (p.resizeAnchor ?? 'center') === 'center' ? { x: (vp.w - prev.w) / 2, y: (vp.h - prev.h) / 2 } : { x: 0, y: 0 }
    // 사용처가 cam을 쥐고 있을 때만 알린다(안 쥔 보드는 내부 값으로 충분, 처음 연 cam이 주소에 붙지 않게)
    if (shift.x || shift.y || (p.mode === 'view' && p.bounded !== false)) setCam({ ...cam, tx: cam.tx + shift.x, ty: cam.ty + shift.y }, p.cam !== undefined)
  }, [vp?.w, vp?.h, p.mode, p.bounded, !!magnet])

  // N4·N6: 마진·맞춤 방식·묶음이 바뀌면 지금 단위 다시 맞춤
  const fitKey = magnet ? JSON.stringify([magnet.margin, magnet.maxWidth, magnet.scale, groupsKey]) : ''
  const fitKey0 = useRef(fitKey)
  useEffect(() => {
    if (fitKey0.current === fitKey) return
    fitKey0.current = fitKey
    if (magnet && vp && cam) settle()
  }, [fitKey])

  // 자석: 항목이 생기거나 없어져 단위가 바뀌면 지금 단위 다시 맞춤
  const unitsKey = units.map((u) => `${u.id}:${u.x},${u.y},${u.w},${u.h}`).join('|')
  const unitsKey0 = useRef(unitsKey)
  useEffect(() => {
    if (unitsKey0.current === unitsKey) return
    unitsKey0.current = unitsKey
    if (magnet && vp && cam && !kb.current.open) settle()
  }, [unitsKey])

  const focusDrop = useRef(() => {}) // 포커스 당기기 타이머 취소(focusin 효과가 채움)
  useImperativeHandle(p.ref, () => ({
    goTo: (id, o) => goTo(id, undefined, o?.follow ?? S.current.p.camera?.follow),
    viewCenter: () => {
      const s = S.current
      return s.cam && s.vp ? toWorld(s.cam, { x: s.vp.w / 2, y: s.vp.h / 2 }) : undefined
    },
    clientToWorld: (pt) => {
      const k = S.current.cam, hb = host.current?.getBoundingClientRect(), q = host.current ? screenScale(host.current) : 1
      return k && hb ? toWorld(k, { x: (pt.x - hb.left) / q, y: (pt.y - hb.top) / q }) : undefined
    },
    view: () => {
      const s = S.current
      if (!s.cam || !s.vp) return undefined
      const a = toWorld(s.cam, { x: 0, y: 0 })
      return { x: a.x, y: a.y, w: s.vp.w / s.cam.s, h: s.vp.h / s.cam.s }
    },
    show: (r, maxS = baseNow()) => {
      const vp = S.current.vp
      if (!vp) return
      // 재발 방지: 사용처가 옮긴 카메라를 N7이 되돌리지 않게(입력칸 blur -> 키보드 닫힘 -> 열기 전 카메라로 복귀하던 문제, 2026-11-12 폰 찾기)
      kb.current.saved = undefined
      kb.current.fit = undefined
      animateTo(fit(inflate(r, FOCUS_PAD), vp, maxS, zoom))
    },
    cam: () => S.current.cam,
    restoreCam: (k) => {
      kb.current.saved = undefined // show와 같은 재발 방지(N7이 다시 되돌리지 않게)
      kb.current.fit = undefined
      animateTo(k)
    },
    dropFocusReveal: () => focusDrop.current(),
    keepKeyboardCam: () => {
      kb.current.saved = undefined
      kb.current.fit = undefined
    },
    refitKeyboard: () => {
      const b = kb.current, el = b.open && S.current.coarse ? boardInput(document.activeElement) : null, view = el ? kbView() : undefined
      return !!el && !!view && fitInput(el, view)
    },
    panBy: (dx, dy) => {
      const k = S.current.cam
      if (k && (dx || dy)) animateTo({ ...k, tx: k.tx + dx, ty: k.ty + dy })
    },
    nudge: (dx, dy) => {
      const k = S.current.cam
      if (!k || (!dx && !dy)) return
      stopMotion()
      setCam({ ...k, tx: k.tx + dx, ty: k.ty + dy })
    },
    jump: (k) => {
      stopMotion()
      setCam(k)
    },
    still: () => !anim.current.on,
    fly: (id) => void landed.current.delete(id),
    showLanding: (r) => {
      const n = !r ? [] : 'x' in r ? [r] : r
      setExtLanding((o) => (o.length === n.length && o.every((a, i) => a.x === n[i].x && a.y === n[i].y && a.w === n[i].w && a.h === n[i].h) ? o : n))
    },
  }))

  // ---- 끄는 중 알림(A4-6a) ----
  const dragInfo = (d: Drag): DragInfo => {
    const k = S.current.cam ?? { s: 1, tx: 0, ty: 0 }, it = S.current.p.items.find((x) => x.id === d.id), o = over.current
    const q = d.q, rect = { x: d.origin.x + (k.tx + d.x * k.s) * q, y: d.origin.y + (k.ty + d.y * k.s) * q, w: (it?.w ?? 0) * k.s * q, h: (it?.h ?? 0) * k.s * q }
    return { id: d.id, client: { x: d.origin.x + d.at.x * q, y: d.origin.y + d.at.y * q }, rect, target: o.target, armed: o.armed, group: d.group }
  }
  // 놓일 자리 그림자: 포인터가 이 보드 안이고, 겹침 대상이 armed가 아니고(묶기·넣기 미리보기가 대신 보임), 사용처가 막지 않을 때
  const landOk = (d: Drag, armed: boolean) => {
    const s = S.current, hb = host.current?.getBoundingClientRect(), c = { x: d.origin.x + d.at.x * d.q, y: d.origin.y + d.at.y * d.q }
    return !!s.p.grid && !armed && !!hb && c.x >= hb.left && c.x <= hb.right && c.y >= hb.top && c.y <= hb.bottom && (s.p.canLandAt?.(c) ?? true)
  }
  const putDrag = (d: Drag) => {
    S.current.drag = d // 렌더 전에 오는 다음 움직임이 옛 값을 읽지 않게
    setDrag(d)
  }
  // 대상이 바뀌면 머문 시간을 새로 잰다. 움직이지 않고 머물러도 armed가 되도록 타이머로
  const trackOver = (d0: Drag) => {
    let d = d0
    const s = S.current, o = over.current, it = s.p.items.find((x) => x.id === d.id)
    const opt = s.p.dropTarget ? { ...DEFAULT_DROP, ...(s.p.dropTarget === true ? {} : s.p.dropTarget) } : undefined
    let target = opt && it ? dropTargetAt(s.p.items.filter((x) => !carriedBy(d, x) && x.id !== s.p.expanded?.id), d.id, { x: d.x, y: d.y, w: it.w, h: it.h }, opt.inset) : undefined
    if (target && s.p.canTarget && !s.p.canTarget(d.id, target, dragInfo(d).client)) target = undefined
    if (target !== o.target) {
      clearTimeout(o.timer)
      o.target = target
      o.armed = false
      if (target && opt)
        o.timer = window.setTimeout(() => {
          o.armed = true
          const cur = S.current.drag
          if (!cur) return
          putDrag({ ...cur, land: landOk(cur, true) })
          S.current.p.onDragOver?.(dragInfo(cur))
        }, opt.dwellMs)
    }
    d = { ...d, land: landOk(d, o.armed) }
    putDrag(d)
    s.p.onDragOver?.(dragInfo(d))
  }
  const endOver = () => {
    clearTimeout(over.current.timer)
    over.current = { target: undefined, armed: false, timer: 0 }
  }

  // BU1: 사용처가 selected를 바꾸면(버튼으로 카드 열기 등) 그 카드(묶음)로 이동. 보드가 직접 고른 것은 boardCur와 같아 건너뜀
  useEffect(() => {
    if (!magnet || !vp || !cam || !p.selected || p.selected === boardCur.current) return
    goTo(p.selected)
  }, [p.selected, unitsKey, !!vp, !!cam])

  // BU2: 새로 생긴 항목 기록(없어진 항목은 지워 다시 생기면 또 나타나게)
  useEffect(() => {
    const m = born.current
    if (!m) return
    const ids = new Set(p.items.map((it) => it.id))
    for (const id of m.keys()) if (!ids.has(id)) m.delete(id)
  }, [p.items])

  // C2-1: 펼치기 전 카메라를 기억했다가 접으면 돌아감(DQ10). 펼친 채 다른 항목으로 바꿔 펼쳐도 처음 기억한 카메라
  const expSaved = useRef<Cam>(undefined)
  const expId = p.expanded?.id, expTop = p.expanded?.top
  useEffect(() => {
    const s = S.current, e = s.p.expanded
    if (!s.vp || !s.cam) return
    if (!e) {
      const to = expSaved.current
      expSaved.current = undefined
      if (!to) return
      // 키보드가 열린 채 접힘(F6: 띄우기 -> 카메라 방식으로 바꿈) = 열기 전 카메라를 N7에 돌려주고 입력칸에 다시 맞춤
      const b = kb.current, el = b.open && s.coarse ? boardInput(document.activeElement) : null, view = el ? kbView() : undefined
      if (el && view) {
        b.saved = to
        if (fitInput(el, view)) return
      }
      animateTo(to)
      return
    }
    const it = s.p.items.find((x) => x.id === e.id)
    if (!it) return
    expSaved.current ??= kb.current.saved ?? s.cam // N7이 이미 맞춘 뒤 펼침 = 돌아갈 곳은 키보드 열기 전 카메라
    kb.current.saved = undefined
    kb.current.fit = undefined
    animateTo(expandCam(sized(it), s.vp, e, zoom))
  }, [expId, expTop, !!vp, !!cam])

  // M5: 방향키로 다음 카드(입력칸에서는 무시). 넘치는 카드는 그 방향으로 먼저 이동
  useEffect(() => {
    if (!magnet) return
    const on = (e: KeyboardEvent) => {
      const d = KEY_DIR[e.key]
      if (!d || (e.target instanceof Element && e.target.closest(FOCUS_INPUT))) return
      e.preventDefault()
      const v = S.current.vp
      if (v && scrollBy({ x: -d.x * v.w * KEY_SCROLL, y: -d.y * v.h * KEY_SCROLL }, true)) return
      goDir(d)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [!!magnet])

  // GP4: 이동·크기 상태는 Esc로도 끝
  useEffect(() => {
    if (!p.arranging) return
    const on = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && S.current.p.onArrangeEnd?.() // 사용처가 먼저 받은 Esc(preventDefault)는 건너뜀
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [p.arranging])

  useEffect(() => {
    const el = host.current!
    const t = timers.current
    // 자석 동작을 쓰는지: 키보드가 열린 동안은 사용자가 자유롭게 움직인다(N7)
    const snapping = () => !!S.current.magnet && !kb.current.open
    // 가장자리 카메라 밀기(카드 끌기·크기 조절·영역 그리기, vault REF-camera-mode.md): 마지막 점을 두고 매 프레임 — 포인터가 멈춰도 계속.
    // 밀면 그 점의 보드 좌표가 바뀌므로 again()으로 같은 화면 점을 다시 넣어 놓일 자리·구역 맞춤을 다시 잼.
    // edgeRaf는 tick 도중에도 0이 아님 -> again() 안의 edgeAt이 루프를 하나 더 만들지 않음.
    // edgeArmed = 이번 끌기에서 한 번이라도 가장자리 밖(안쪽)에 있었음: 가장자리에서 시작한 끌기(폰에서 화면을 채운 카드 머리)가 바로 밀지 않게
    // edgeHeld = 포인터를 옮겨 온 자리가 edgeHold(구역 벽 맞춤 후보, 12-05 시험 f5 snap). 밀기가 쓸고 지나가며 생긴 후보(edgeSweep 중)는 무시 — 막으면 밀다가 구역마다 멈춤
    let edge: { at: Pt; again(): void } | null = null, edgeRaf = 0, edgeArmed = false, edgeHeld = false, edgeSweep = false, areaW: Pt | null = null
    const edgeBox = () => ({ left: 0, top: 0, right: el.offsetWidth, bottom: el.offsetHeight })
    // still(Nexus ES, REF-edge-snap.md): 누름 하나에 하나. on = 이미 켜짐
    let still: { id: string; at: Pt; now: Pt; t: number; on: boolean } | null = null
    const stillArm = () => {
      const s = still, o = S.current.p.still
      if (!s || s.on || !o) return
      clearTimeout(s.t)
      s.t = window.setTimeout(() => {
        if (still !== s) return
        s.on = true
        S.current.p.still?.ready(s.id, s.now, !!S.current.drag)
      }, o.ms)
    }
    const stillMove = (at: Pt) => {
      if (!still) return
      still.now = at
      if (Math.hypot(at.x - still.at.x, at.y - still.at.y) <= STILL_PX) return
      still.at = at
      stillArm()
    }
    const stillOff = () => {
      const s = still
      still = null
      if (!s) return
      clearTimeout(s.t)
      if (s.on) S.current.p.still?.end()
    }
    const edgeTick = () => {
      const e = edge, k = S.current.cam
      if (!e || !k) return void (edgeRaf = 0)
      const d = edgeArmed && !edgeHeld && !still?.on ? edgePush(e.at, edgeBox()) : { x: 0, y: 0 }
      if (d.x || d.y) {
        stopMotion()
        stillArm() // 미는 동안은 머문 것이 아님
        setCam({ ...k, tx: k.tx + d.x, ty: k.ty + d.y })
        edgeSweep = true
        e.again()
        edgeSweep = false
      }
      edgeRaf = requestAnimationFrame(edgeTick)
    }
    const edgeAt = (at: Pt, again: () => void, held = false) => {
      edge = { at, again }
      if (!edgeSweep) edgeHeld = held
      if (!edgeArmed) {
        const d = edgePush(at, edgeBox())
        edgeArmed = !d.x && !d.y
      }
      if (!edgeRaf) edgeRaf = requestAnimationFrame(edgeTick)
    }
    const edgeOff = () => {
      edge = null
      edgeArmed = edgeHeld = false
      cancelAnimationFrame(edgeRaf)
      edgeRaf = 0
    }
    const H: GestureHandlers = {
      down: (dbl) => {
        const s = S.current
        // 들어가는 탭을 기다리는 중: 이어 누름(두 번 탭 후보) = 버림, 다른 곳 누름 = 바로 실행
        const w = pendingTap.current
        if (w) {
          clearTimeout(w.timer)
          pendingTap.current = undefined
          if (!dbl) w.run()
        }
        stopMotion()
        clearTimeout(t.snap)
        s.pressed = true
        s.zoomed = false
        fitHit.current = null
        edgeStop.current = { x: edgePress(edgeStop.current.x), y: edgePress(edgeStop.current.y) }
        s.axis = undefined
        s.moved = { x: 0, y: 0 }
        s.panStart = s.cam
        if (s.cam) s.raw = { tx: s.cam.tx, ty: s.cam.ty }
      },
      grabAt: (id, at, first) => {
        if (!first) return stillMove(at)
        stillOff()
        if (!S.current.p.still?.can(id)) return
        still = { id, at, now: at, t: 0, on: false }
        stillArm()
      },
      grabLost: stillOff,
      release: () => {
        const s = S.current
        s.pressed = false
        stillOff()
        sizeRect.current = null
        // 자석: 이동·관성이 시작되지 않았으면(핀치·두 번 탭 끌기·짧은 끌기 뒤) 지금 카드에 다시 맞춤
        if (snapping() && !anim.current.on && !fling.current.on) settle()
        const hit = fitHit.current
        fitHit.current = null
        if (hit && s.cam?.s === hit.cam.s) arriveFit(hit.cam) // 순서 의존: panEnd(관성 시작) 뒤에 불려 관성을 멈추고 가운데로
        if (pressing.current.zoom) (press.current?.release(), (pressing.current = { on: false }))
      },
      pressStart: (id, target, at, _touch, dbl, rect) => {
        const s = S.current, p = s.p, h = p.pressHint?.(id, target) ?? { tap: !!id, dbl: false } // GR1(2026-11-27 사용자): 고리는 기본으로 어디서나(버튼·입력칸 제외 = gesture ctl)
        // 보드가 실제로 부르는 것만 켜짐: 누르고 있기 = 메뉴가 있는 보드, 두 번 탭 = onDoubleTap을 부르는 때(선택 모드·자석 제외)
        const spot = h && { ...h, hold: p.menuFor && (!p.selecting || p.selectGrab) ? h.hold : undefined, dbl: h.dbl && !!p.onDoubleTap && !p.selecting && !s.magnet, rect }
        if (dbl) {
          pressing.current = { on: true } // 두 번째 누름 = 두 번 탭 유지는 어디서나(자리와 상관없이)
          press.current?.second(at, spot)
          return
        }
        pressing.current = { on: !!spot }
        if (spot) press.current?.start(at, spot)
      },
      pressEnd: (zoom) => {
        if (pressing.current.on) zoom ? press.current?.zoom() : press.current?.cancel()
        pressing.current = { on: !!zoom && pressing.current.on, zoom }
      },
      hold: (id, target, at) => {
        const s = S.current
        if (!s.cam) return false
        const w = toWorld(s.cam, at), items = s.p.menuFor?.(id, w, target) ?? []
        if (!items.length) return false
        pressing.current = { on: true, hold: { id, at: w } }
        if (!press.current) return false
        press.current.hold(items)
        return true
      },
      holdAim: (a, b) => {
        const d = press.current?.menuDir()
        if (!d) return undefined
        return towardMenu(a, b, d.side, d.dir) ? 'menu' : 'rect'
      },
      holdMove: (at) => press.current?.move(at),
      pick: (id) => { const s = S.current; if (s.p.tapFocus && !s.p.selecting && id !== s.p.selected) s.p.onSelect?.(id) },
      holdEnd: (_at, cancel, how) => {
        const h = pressing.current.hold
        pressing.current = { on: false }
        if (how === 'stay' && h && press.current) return pinMenu(h.id, h.at) // HP: 방향을 정하기 전에 뗌 = 메뉴를 남겨 탭으로 고름
        const item = press.current?.end(cancel, how === 'rect')
        if (h && item) S.current.p.onPick?.(h.id, item, h.at)
      },
      lift: (pressed, at, target) => {
        const s = S.current, next = arrNext(pressed, target), lead = s.p.items.find((x) => x.id === pressed)?.follow, id = next ?? lead ?? pressed, it = s.p.items.find((x) => x.id === id)
        if (next) s.p.onArrangeEnd?.(next) // Q8: 다른 항목을 바로 끌면 그 항목으로 넘기며 끎
        else if (otherArr(id)) s.p.onArrangeEnd?.() // CH2: 다른 항목을 띠로 바로 끎 = 지금 상태는 끝
        if (!it || !s.cam || s.p.mode !== 'edit' || s.p.canDrag?.(id) === false || id === s.p.expanded?.id) return
        sizeRect.current = null
        const w = toWorld(s.cam, at)
        const front = bringToFront(s.p.items, id)
        if (front) s.p.onItemsChange?.([front])
        const size = s.p.onLift?.(id)
        const off = size ? { x: (w.x - it.x) * (size.w / (it.w || 1)), y: Math.min(w.y - it.y, size.h - 1) } : { x: w.x - it.x, y: w.y - it.y }
        const hb = el.getBoundingClientRect()
        // GP9: 고른 것 전부 같이(안 고른 항목을 집으면 고르면서 같이). 탁자 방식(selectGrab)은 안 고른 항목을 집으면 그 항목만(REF-select-mode Q2(고르지 않은 카드 헤더))
        const all = picking(id) && !(s.p.selectGrab && !s.p.selecting!.has(id)) ? s.p.selecting! : undefined
        if (all && !all.has(id)) s.p.onToggle?.(id)
        const group = (all ? [...all] : s.p.carryOf?.(id) ?? []).filter((x) => x !== id && s.p.items.some((i) => i.id === x))
        trackOver({ id, off, x: w.x - off.x, y: w.y - off.y, at, origin: { x: hb.left, y: hb.top }, land: false, group, q: screenScale(el) })
        press.current?.grab(at, 'move') // GR2 옮기는 중 = 꺾쇠 4개가 손가락을 따라감
      },
      dragMove: (at) => {
        const s = S.current
        if (!s.drag || !s.cam) return
        if (!edgeSweep) stillMove(at)
        const w = toWorld(s.cam, at)
        trackOver({ ...s.drag, at, x: w.x - s.drag.off.x, y: w.y - s.drag.off.y }) // 사본은 자유, 저장할 때 grid에 맞춤
        press.current?.grabMove(at)
        edgeAt(at, () => H.dragMove(at), !!s.p.edgeHold?.())
      },
      drop: (motion) => {
        edgeOff()
        press.current?.grabEnd()
        const s = S.current, d = s.drag
        s.drag = null
        setDrag(null)
        if (!d) return endOver()
        queueMicrotask(stillOff) // onDrop이 켜진 상태를 본 뒤(다른 손가락이 남으면 release가 늦게 옴)
        const info = { ...dragInfo(d), motion }
        endOver()
        land([d.id, ...s.p.items.filter((x) => carriedBy(d, x)).map((x) => x.id)])
        if (s.p.onDrop?.(info)) return
        const nx = snapTo(d.x, s.p.grid), ny = snapTo(d.y, s.p.grid), lead = s.p.items.find((x) => x.id === d.id)
        const moved = lead ? d.group.flatMap((id) => s.p.items.filter((x) => x.id === id).map((x) => ({ id, x: x.x + nx - lead.x, y: x.y + ny - lead.y }))) : [] // 같은 차이 = 격자 위 그대로
        s.p.onItemsChange?.([{ id: d.id, x: nx, y: ny }, ...moved])
        if (!s.p.selecting && d.id !== s.p.selected) s.p.onSelect?.(d.id)
      },
      dblTap: (id, target, at, client) => {
        const s = S.current
        if (s.cam && !s.p.selecting && !s.magnet) s.p.onDoubleTap?.({ id, target, at: toWorld(s.cam, at), client })
      },
      tap: (id, target, at, client) => {
        const s = S.current
        if (!s.cam) return
        if (pressing.current.on) press.current?.tap()
        pressing.current = { on: false }
        // GP9 선택 모드: 고를 수 있는 항목 탭 = 고르기·풀기, 그 밖(바탕·창 등) = 아무 일 없음
        if (s.p.selecting) return void (id ? picking(id) && s.p.onToggle?.(id) : s.p.selectGrab && s.p.onSelectNone?.())
        // QC2: 이동·크기 상태 밖을 탭 = 상태만 끝(그 탭의 선택·들어가기는 없음). C4 Q8: 넘겨받을 항목이면 그 항목으로 넘김
        if (s.p.arranging && id !== s.p.arranging && !(id && s.p.items.find((x) => x.id === id)?.follow === s.p.arranging)) return void s.p.onArrangeEnd?.(arrNext(id, target), id)
        const w = toWorld(s.cam, at)
        s.p.onTapNow?.({ id, target, at: w, client })
        const run = () => {
          if (s.magnet) {
            // 지금 단위 안의 카드면 선택만(긴 카드를 읽다가 탭해도 위로 튀지 않게), 다른 단위면 이동
            if (id && snapping()) {
              if (curUnit()?.ids.includes(id)) {
                boardCur.current = id
                if (id !== s.current) {
                  s.current = id
                  setCurI(id)
                  s.p.onSelect?.(id)
                }
              } else goTo(id)
            }
          } else s.p.onSelect?.(id)
          S.current.p.onTap?.({ id, target, at: w, client })
        }
        if (!s.p.tapWait?.(id, target)) return run()
        pendingTap.current = { timer: window.setTimeout(() => ((pendingTap.current = undefined), run()), s.tune.dblMs), run }
      },
      pan: (dx, dy) => {
        const s = S.current, k = s.cam
        if (!k) return
        kb.current.fit = undefined // 사용자가 움직이면 키보드 다시 맞춤 안 함(N7)
        kb.current.moved = true
        if (fitHit.current && (fitHit.current.pan += Math.hypot(dx, dy)) > FIT_KEEP) fitHit.current = null
        if (!s.pressed) stopMotion() // Z3: 누르지 않은 이동 = 휠(WP) -> 관성·이동 애니메이션을 멈춤
        if (!snapping() || s.zoomed) return void setCam(edgePan(k, dx, dy))
        // 자석: 처음 움직인 방향으로 축 고정, 끈 방향이 unlock도 넘게 벗어나면 그때부터 대각선(막혀 있던 양은 버림 -> 튀지 않음).
        // 카드 범위 안 = 손가락 그대로, 끝 너머 = 저항(N2·N3)
        const m = s.magnet!
        s.moved.x += dx
        s.moved.y += dy
        s.axis ??= Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'
        if (s.axis !== 'free' && axisUnlocked(s.moved, s.axis, m.unlock)) s.axis = 'free'
        if (s.axis !== 'y') s.raw.tx += dx
        if (s.axis !== 'x') s.raw.ty += dy
        const r = curRange(k.s)
        setCam(r ? { ...k, tx: rubber(s.raw.tx, r.x, m.resist), ty: rubber(s.raw.ty, r.y, m.resist) } : { ...k, tx: s.raw.tx, ty: s.raw.ty })
      },
      panEnd: (v) => {
        const s = S.current
        if (!snapping()) return startFling({ x: edgeStays(edgeStop.current.x, v.x) ? 0 : v.x, y: edgeStays(edgeStop.current.y, v.y) ? 0 : v.y })
        if (s.zoomed || !s.vp || !s.cam || !s.magnet) return // 핀치 뒤 = release에서 맞춤
        const r = curRange(s.cam.s)
        if (!r) return settle()
        const ax = s.axis, cur = { x: s.cam.tx, y: s.cam.ty }
        const vel = { x: ax === 'y' ? 0 : v.x, y: ax === 'x' ? 0 : v.y } // 고정된 축만
        const dir = magnetExit({ x: s.raw.tx, y: s.raw.ty }, cur, r, vel, s.vp, s.magnet)
        if (dir) return goDir(dir)
        const ok = inRange(s.cam)
        if (Math.abs(ok.tx - cur.x) > 0.5 || Math.abs(ok.ty - cur.y) > 0.5) return settle() // 끝 너머 = 되돌아감
        startFling(vel, inRange)
      },
      zoom: (f, at, px) => {
        const s = S.current, k = s.cam
        if (!k || f === 1) return
        if (fitHit.current) fitHit.current.pan = 0 // 두 손가락이 같이 밀리는 것은 옮긴 것으로 안 침
        const b = baseNow(), kv = kbStopView(), stop = snapping() || !s.vp || kv === null || s.p.expanded ? undefined : s.p.fitStop?.(s.vp, kv), w = toWorld(k, at), r = stop?.rect // baseNow는 zoom 범위 안으로 자름
        const own = stop && r && w.x >= r.x && w.x <= r.x + r.w && w.y >= r.y && w.y <= r.y + r.h && stop.cam.s >= zoom.min && stop.cam.s <= zoom.max ? stop.cam : undefined
        const points = detentPoints(b, own?.s)
        let hit: number | undefined
        if (!snapping()) {
          const d = detentStep(dz.current, k.s, f, points, performance.now(), px)
          f = d.f
          hit = d.hit
          if (hit !== undefined && s.coarse) navigator.vibrate?.(10) // DZ3 폰 진동
        }
        if (f === 1) return
        stopMotion()
        kb.current.fit = undefined
        kb.current.moved = true
        if (s.pressed) s.zoomed = true
        if (pressing.current.zoom) press.current?.zoomMove(f)
        const nk = zoomAt(k, f, at, zoom), on = points.find((p) => Math.abs(nk.s - p) < 1e-9)
        // BZP1(12-19): 걸림 곱 s0 x (b/s0)가 0.49999…로 떨어져 이름표 경계(0.5) 아래로 판정됨 -> 지점에 닿았으면 정확히 그 값으로
        setCam(on !== undefined ? { ...nk, s: on } : nk)
        fitHit.current = own && hit === own.s && s.pressed ? { cam: own, pan: 0 } : null
        if (own && hit === own.s && !s.pressed) arriveFit(own) // 휠은 떼는 순간이 없어 바로. 걸린 동안의 휠은 f = 1이라 이 이동을 안 끊음
        // 자석: 휠 확대는 손을 떼는 순간이 없으니 멈춘 뒤 돌아감(터치는 release에서)
        if (snapping() && !s.pressed) {
          clearTimeout(t.snap)
          t.snap = window.setTimeout(settle, MAGNET_SNAP_MS)
        }
      },
      // M5: 자석 모드 휠 = 다음 카드(ctrl+휠 = 트랙패드 핀치는 확대). 넘치는 카드는 안에서 이동 먼저, 끝에 닿은 휠 묶음은 넘어가지 않음
      wheel: (d, ctrl, at) => {
        if (!snapping() && !ctrl && zoom.wheel !== undefined && zoom.wheel !== 1) return H.zoom(Math.exp(-d.y * WHEEL_GAIN * zoom.wheel), at), true
        if (!snapping() || ctrl) return false
        const now = performance.now()
        const along = Math.abs(d.y) >= Math.abs(d.x) ? { x: 0, y: -d.y } : { x: -d.x, y: 0 }
        if (scrollBy(along, false) || now - t.wheelScroll < WHEEL_NAV_GAP) {
          t.wheelScroll = now
          return true
        }
        if (now - t.wheelNav < WHEEL_NAV_GAP || Math.max(Math.abs(d.x), Math.abs(d.y)) < WHEEL_NAV_MIN) return true
        t.wheelNav = now
        goDir(Math.abs(d.y) >= Math.abs(d.x) ? { x: 0, y: Math.sign(d.y) } : { x: Math.sign(d.x), y: 0 })
        return true
      },
      resizeStart: (id, corner, at) => {
        const s = S.current, it = s.p.items.find((x) => x.id === id)
        const c = [...CORNERS, ...SIDES].find((x) => x === corner) ?? 'se'
        if (it && s.p.mode === 'edit' && s.p.canDrag?.(id) !== false && id !== s.p.expanded?.id) {
          if (otherArr(id)) s.p.onArrangeEnd?.() // CH1: 다른 항목 zone = 지금 상태는 끝
          const r0 = { x: it.x, y: it.y, w: it.w, h: it.h }
          setRsz({ id, corner: c, r0, r: r0 })
          rszAt.current = at
          rszFlip.current = 1
          if (s.cam) rszW.current = toWorld(s.cam, at)
          if (!s.p.resizeMark) press.current?.grab(at, c) // GR2 크기 바꾸는 중 = 그 꼭짓점 축 대각선 꺾쇠
        }
      },
      resizeMove: (dx, dy) => {
        const s = S.current
        const lim = s.rsz && s.p.items.find((x) => x.id === s.rsz!.id)?.limit
        const at = { x: rszAt.current.x + dx * rszFlip.current, y: rszAt.current.y + dy }
        if (s.rsz) press.current?.grabMove(at)
        if (!s.rsz || !s.cam) return
        const w = toWorld(s.cam, at), w0 = rszW.current
        setRsz({ ...s.rsz, r: resizedFrom(s.rsz.r0, s.rsz.corner, w.x - w0.x, w.y - w0.y, lim ?? s.p.size ?? DEFAULT_SIZE) })
        if (!sizeRect.current) edgeAt(at, () => H.resizeMove(dx, dy)) // TR1은 손가락이 꼭짓점에 없음 -> 가장자리 밀기 없음
      },
      // 시작점은 보드 좌표로 둠: 가장자리 밀기로 카메라가 움직여도 그린 곳에 남음
      rectMove: (a, b, pick) => {
        const k = S.current.cam
        if (!k) return
        areaW ??= toWorld(k, a)
        setArea({ a: toScreen(k, areaW), b, pick })
        edgeAt(b, () => H.rectMove?.(a, b, pick))
      },
      rectEnd: (a, b, cancel, pick) => {
        edgeOff()
        setArea(null)
        const k = S.current.cam, w0 = areaW
        areaW = null
        if (!k) return
        const p0 = w0 ?? toWorld(k, a), s0 = toScreen(k, p0)
        const small = cancel || Math.max(Math.abs(b.x - s0.x), Math.abs(b.y - s0.y)) < AREA_MIN
        if (pick) return void (small || S.current.p.onSelectRect?.(hitBy(p0, toWorld(k, b)))) // 너무 작은 사각형 = 아무 일 없음(모드도 안 켬)
        if (small) return void S.current.p.onArea?.(null)
        const p1 = toWorld(k, b)
        S.current.p.onArea?.({ x: Math.min(p0.x, p1.x), y: Math.min(p0.y, p1.y), w: Math.abs(p1.x - p0.x), h: Math.abs(p1.y - p0.y) })
      },
      resizeEnd: () => {
        edgeOff()
        press.current?.grabEnd()
        const z = S.current.rsz, g = S.current.p.grid
        setRsz(null)
        if (!z) return
        land([z.id])
        const n = snapResize(z.r0, z.r, z.corner, g, S.current.p.items.find((x) => x.id === z.id)?.limit ?? S.current.p.size ?? DEFAULT_SIZE), o = z.r0
        if (sizeRect.current?.id === z.id) sizeRect.current = { id: z.id, r: n }
        if (n.x !== o.x || n.y !== o.y || n.w !== o.w || n.h !== o.h) S.current.p.onItemsChange?.([{ id: z.id, ...n }])
      },
      // TR1(REF-card-touch.md): 끌던 항목을 그 자리에 놓고(던지기·맞춤 없음 = DragInfo.sizing) 아래 꼭짓점 크기 조절로 넘어감.
      // TR2: 첫 손가락(at)이 카드 가로 가운데보다 오른쪽이면 오른쪽 위 고정(sw), 아니면 왼쪽 위 고정(se). 세로는 늘 위 고정.
      // NL4: 대신 잡는 표(이름표)가 고정할 쪽을 정했으면(anchor) 그쪽 — 화면 끝에 붙은 이름표가 손가락 밑에 남게
      // 놓기·크기 조절·다시 들기 = 각각 이미 있는 동작을 이어 붙인 것(자리 저장 -> 크기 저장). 고른 것 여럿·선택 모드·canResize 아닌 항목은 안 함
      sizeStart: (pressed, at, anchor) => {
        const s = S.current, d = s.drag, id = d?.id ?? pressed, it = s.p.items.find((x) => x.id === id)
        if (!id || !it || !s.cam || s.p.mode !== 'edit' || s.p.selecting || s.p.camMode || d?.group.length) return undefined
        if (s.p.canDrag?.(id) === false || !s.p.canResize?.(id) || id === s.p.expanded?.id) return undefined
        stillOff()
        let r0 = sizeRect.current?.id === id ? sizeRect.current.r : { x: it.x, y: it.y, w: it.w, h: it.h }
        if (d) {
          edgeOff()
          press.current?.grabEnd()
          s.drag = null
          setDrag(null)
          const info = { ...dragInfo(d), sizing: true }
          endOver()
          land([id])
          if (s.p.onDrop?.(info)) return 'end' // 사용처가 놓기를 가져감(제자리로 돌려보냄 등)
          r0 = { x: snapTo(d.x, s.p.grid), y: snapTo(d.y, s.p.grid), w: it.w, h: it.h }
          s.p.onItemsChange?.([{ id, x: r0.x, y: r0.y }])
          if (id !== s.p.selected) s.p.onSelect?.(id)
        }
        sizeRect.current = { id, r: r0 }
        const right = anchor === 'right' || (anchor !== 'left' && toWorld(s.cam, at).x > r0.x + r0.w / 2)
        rszFlip.current = right ? -1 : 1
        const z: Rsz = { id, corner: right ? 'sw' : 'se', r0, r: r0 }
        s.rsz = z // 렌더 전에 오는 첫 resizeMove가 옛 값을 읽지 않게
        setRsz(z)
        rszAt.current = { x: 0, y: 0 } // 화면 px 변화만 씀(기준점은 아무 데나)
        rszW.current = toWorld(s.cam, rszAt.current)
        return 'size'
      },
    }
    // carry = 이동·크기 상태 항목(묶음을 따라 움직이는 항목이면 그 앞 항목)만 바로 끌기(GP4)
    const carry = (id: string, target: Element | null) => {
      const s = S.current, a = s.p.arranging
      if (grabSelNow()) return s.p.mode === 'edit' && s.p.canDrag?.(id) !== false && !!s.p.canGrab?.(id, target) // 고르지 못하는 항목도 잡는 자리로는 옮김
      if (picking(id)) return s.p.mode === 'edit' && s.p.canDrag?.(id) !== false
      if (s.p.mode === 'edit' && !s.p.selecting && s.p.canDrag?.(id) !== false && s.p.canGrab?.(id, target)) return true
      return !!a && s.p.mode === 'edit' && (id === a || s.p.items.find((x) => x.id === id)?.follow === a || !!arrNext(id, target))
    }
    const detach = attachGestures(el, H, {
      panFromControls: () => !!S.current.magnet || !!S.current.p.panFromControls, isolateScroll: () => !S.current.magnet, inertia: () => S.current.p.inertia ?? DEFAULT_INERTIA,
      canHold: () => !!S.current.p.menuFor && (!S.current.p.selecting || !!S.current.p.selectGrab), carry, holdMs: () => S.current.tune.holdMs, dblMs: () => S.current.tune.dblMs,
      liftSlop: (id) => S.current.p.grabSlop?.(id) ?? 0,
      camera: () => !!S.current.p.camMode, rectArmed: () => !!S.current.p.areaArmed,
      select: grabSelNow, holdRect: () => !!S.current.p.holdSelect && !S.current.p.selecting,
      wheelPan: () => !!S.current.p.wheelPan,
      guard: (id) => { const s = S.current; return !!s.p.tapFocus && !s.magnet && !s.p.selecting && !s.p.camMode && id !== s.p.selected && id !== s.p.expanded?.id },
      panKey: (e) => S.current.p.panKey?.(e) ?? e.altKey,
      wheelInto: (t) => !!closestIn(el, t, '[data-board-window]') || (!S.current.p.selecting && !!S.current.p.selected && closestIn(el, t, '[data-board-item]')?.getAttribute('data-board-item') === S.current.p.selected),
    })
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return
      const id = foreign(el, e.target) ? undefined : (closestIn(el, gripTarget(el, e.target), '[data-board-item]')?.getAttribute('data-board-item') ?? undefined)
      setHover((h) => (h === id ? h : id))
    }
    const leave = () => setHover(undefined)
    // 입력칸 포커스. 터치 = N7(열리기 직전 카메라 저장, 맞춤은 키보드가 열린 뒤) / 마우스 = 자석은 그 카드로, 아니면 H5(잘린 카드만 화면 안쪽으로, 배율 그대로)
    let focusTimer = 0
    focusDrop.current = () => clearTimeout(focusTimer)
    const onFocus = (e: FocusEvent) => {
      const tg = boardInput(e.target instanceof Element ? e.target : null)
      const id = tg?.closest('[data-board-item]')?.getAttribute('data-board-item')
      if (!tg || !id) return
      clearTimeout(focusTimer)
      const s = S.current, b = kb.current
      if (s.coarse) {
        if (b.open) {
          // 열린 채 다른 입력칸으로: 저장한 카메라는 그대로, 새 입력칸에 맞춤(그 전에 손으로 맞춘 카메라를 알림)
          tellKbCam()
          b.target = tg
          focusTimer = window.setTimeout(() => {
            const view = kbView()
            if (view) fitInput(tg, view)
          }, 50)
          return
        }
        b.saved ??= s.cam
        clearTimeout(b.wait)
        b.wait = window.setTimeout(() => !kb.current.open && (kb.current.saved = undefined), KB_WAIT)
        return
      }
      if (s.magnet) {
        if (!curUnit()?.ids.includes(id)) goTo(id)
        return
      }
      focusTimer = window.setTimeout(() => {
        const s = S.current, it = s.p.items.find((x) => x.id === id), k = s.cam
        if (!it || !k || !s.vp) return
        if (tg?.closest('[role="combobox"][aria-expanded="true"]')) return // 펼침 목록이 열림 = 목록은 화면에 고정이라 카메라를 옮기면 칸과 어긋남(TF X1)
        const n = reveal(k, sized(it), s.vp, REVEAL_MARGIN, focusRect(tg))
        if (Math.abs(n.tx - k.tx) > 0.5 || Math.abs(n.ty - k.ty) > 0.5) animateTo(n)
      }, 250)
    }
    // 마우스 오른쪽 클릭 = 드래그 유지 메뉴를 눌러서 고르는 방식으로 연다: 마우스를 옮기면 줄 강조, 누르면 고름, Esc·오른쪽 클릭 = 닫힘
    let ctxOff: (() => void) | undefined
    // 메뉴를 고른 누름의 click 하나를 삼킴: 뗀 뒤 잠깐(click은 pointerup 바로 뒤에 옴) 또는 다음 누름까지
    const eatClick = () => {
      let t = 0
      const eat = (ev: MouseEvent) => (ev.preventDefault(), ev.stopPropagation(), off())
      const up = () => void (t = window.setTimeout(off, 300))
      const off = () => {
        clearTimeout(t)
        window.removeEventListener('click', eat, true)
        window.removeEventListener('pointerup', up, true)
        window.removeEventListener('pointerdown', off, true)
      }
      window.addEventListener('click', eat, true)
      window.addEventListener('pointerup', up, true)
      window.setTimeout(() => window.addEventListener('pointerdown', off, true)) // 지금 누름이 끝난 뒤부터
    }
    const hostAt = (c: { clientX: number; clientY: number }): Pt => {
      const b = el.getBoundingClientRect(), q = screenScale(el)
      return { x: (c.clientX - b.left) / q, y: (c.clientY - b.top) / q }
    }
    // 열린 메뉴를 남겨 눌러서 고르게 함(오른쪽 클릭 메뉴 · HP 누르고 있다가 움직이지 않고 뗀 메뉴): 포인터를 옮기면 줄 강조, 누르면 그 줄을 고르거나(줄 밖 = 닫힘), Esc = 닫힘
    const pinMenu = (id: string | undefined, w: Pt) => {
      ctxOff?.()
      const close = (cancel: boolean) => {
        ctxOff?.()
        const item = press.current?.end(cancel)
        if (item) S.current.p.onPick?.(id, item, w)
      }
      const move = (ev: PointerEvent) => press.current?.move(hostAt(ev))
      const down = (ev: PointerEvent) => {
        ev.preventDefault()
        ev.stopPropagation() // 이 누름은 메뉴 고르기(보드 누름으로 안 넘김)
        eatClick() // 재발 방지(MB1): pointerdown만 막으면 뒤따르는 click이 메뉴 밑 단추를 누름
        const p = hostAt(ev)
        press.current?.move(p)
        close(ev.button !== 0 || !press.current?.inMenu(p)) // Y1: 줄은 높이로만 정해지므로 목록 상자 밖 누름은 닫기
      }
      const key = (ev: KeyboardEvent) => ev.key === 'Escape' && close(true)
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerdown', down, true)
      window.addEventListener('keydown', key)
      ctxOff = () => {
        ctxOff = undefined
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerdown', down, true)
        window.removeEventListener('keydown', key)
      }
    }
    const ctxMenu = (e: MouseEvent) => {
      const s = S.current, type = (e as PointerEvent).pointerType
      if (ctxOff || !s.cam || !s.p.menuFor || (s.p.selecting && !s.p.selectGrab) || !press.current || foreign(el, e.target) || (type && type !== 'mouse')) return
      const g = gripTarget(el, e.target), tg = g instanceof Element ? g : null
      if (tg?.closest('[data-board-ui], input, textarea, select, button, a[href]')) return
      const id = closestIn(el, tg, '[data-board-item]')?.getAttribute('data-board-item') ?? undefined
      const w = toWorld(s.cam, hostAt(e)), items = s.p.menuFor(id, w, tg)
      if (!items.length) return
      e.preventDefault()
      press.current.start(hostAt(e), { tap: false, dbl: false, hold: s.p.pressHint?.(id, tg)?.hold ?? '' })
      press.current.hold(items)
      pinMenu(id, w)
    }
    el.addEventListener('contextmenu', ctxMenu)
    el.addEventListener('pointerover', over)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('focusin', onFocus)
    return () => {
      el.removeEventListener('contextmenu', ctxMenu)
      ctxOff?.()
      detach()
      stillOff()
      edgeOff()
      clearTimeout(focusTimer)
      clearTimeout(pendingTap.current?.timer)
      for (const id of Object.values(t)) clearTimeout(id)
      el.removeEventListener('pointerover', over)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('focusin', onFocus)
      endOver()
      stopMotion()
    }
  }, [])

  // 끌기·크기 조절 중간값을 반영한 사각형
  const rects = useMemo(() => {
    const m = new Map<string, Rect>()
    for (const it of p.items) {
      let r: Rect = it
      if (drag?.id === it.id) r = { ...r, x: drag.x, y: drag.y }
      else if (drag && carriedBy(drag, it)) {
        const lead = p.items.find((x) => x.id === drag.id)
        if (lead) r = { ...r, x: it.x + drag.x - lead.x, y: it.y + drag.y - lead.y }
      }
      if (rsz?.id === it.id) r = { ...r, ...rsz.r }
      if (p.expanded?.id === it.id) r = { x: r.x, y: r.y, w: p.expanded.w, h: p.expanded.h }
      m.set(it.id, r)
    }
    return m
  }, [p.items, drag, rsz, p.expanded?.id, p.expanded?.w, p.expanded?.h])
  const now0 = typeof performance === 'undefined' ? 0 : performance.now()
  const isLanded = (id: string) => (landed.current.get(id) ?? 0) > now0
  const shownRects = useGlide(rects, look.move.ms, (id) => { const it = p.items.find((x) => x.id === id); return !!it?.instant || drag?.id === id || (!!it && carriedBy(drag, it)) || rsz?.id === id || isLanded(id) })

  // 빠진 항목 = 마지막으로 그린 모습을 move.ms 동안 옅게 하며 남김(손으로 옮겨 다른 곳에 놓은 항목은 바로 사라짐)
  type Gone = { it: BoardItem; r: Rect; node: ReactNode; until?: number }
  const lastNode = useRef(new Map<string, Gone>())
  const [gone, setGone] = useState<Gone[]>([])
  useLayoutEffect(() => {
    const ids = new Set(p.items.map((x) => x.id))
    const out = [...lastNode.current.values()].filter((g) => !ids.has(g.it.id))
    for (const g of out) lastNode.current.delete(g.it.id)
    const until = performance.now() + look.move.ms
    const leave = out.filter((g) => !isLanded(g.it.id) && look.move.ms > 0).map((g) => ({ ...g, until }))
    setGone((o) => {
      const keep = o.filter((g) => !ids.has(g.it.id))
      return leave.length || keep.length !== o.length ? [...keep, ...leave] : o
    })
  }, [p.items])
  // 타이머는 gone 기준(항목 배열이 다시 만들어질 때마다 도는 위 effect에 묶으면 취소돼 남아 버림)
  useEffect(() => {
    if (!gone.length) return
    const t = window.setTimeout(() => setGone((o) => o.filter((g) => (g.until ?? 0) > performance.now())), Math.max(0, Math.min(...gone.map((g) => g.until ?? 0)) - performance.now()) + 16)
    return () => clearTimeout(t)
  }, [gone])

  const topZ = Math.max(0, ...p.items.map((it) => it.z)) + 1
  // 보이는 층: 펼친 항목·탭으로 고른 항목(여러 장 고르기 아님) = 화면에서만 맨 위(저장 z는 그대로), 고름이 풀리면 원래 층
  const zOf = (it: BoardItem) => (it.id === p.expanded?.id || (!p.selecting && it.id === p.selected) ? topZ : it.z)
  // 그림자를 사용처 settle에 통과시켜 밀린 자리로(놓을 때 onItemsChange -> 같은 settle이 같은 답을 냄). size = 크기 조절(w·h도 보냄)
  const settled = (ls: (Rect & { z: number; shape: BoardItem })[], size: boolean) => {
    if (!p.settle) return ls
    const out = new Map(p.settle(ls.map((l) => ({ id: l.shape.id, x: l.x, y: l.y, ...(size && { w: l.w, h: l.h }) }))).map((x) => [x.id, x]))
    return ls.map((l) => { const o = out.get(l.shape.id); return o ? { ...l, x: o.x ?? l.x, y: o.y ?? l.y } : l })
  }
  // 놓일 자리 그림자(보드 좌표): 끄는 중 = grid에 맞춘 위치, 크기 조절 중 = grid에 맞춘 크기, 다른 보드에서 끌어옴 = showLanding
  // z = 그 카드와 같게 + DOM에서 먼저 그려 카드 바로 아래(다른 카드보다는 위)
  // GP9: 같이 끄는 고른 항목도 같은 차이로 그림자
  const landings = useMemo((): (Rect & { z: number; shape?: BoardItem })[] => {
    const g = p.grid
    if (!g) return []
    const it = (id?: string) => p.items.find((x) => x.id === id)
    const di = it(drag?.id), ri = it(rsz?.id)
    if (drag && di) {
      if (!drag.land) return []
      const dx = snapTo(drag.x, g) - di.x, dy = snapTo(drag.y, g) - di.y
      return settled([di, ...drag.group.map(it).filter((x): x is BoardItem => !!x)].map((x) => ({ x: x.x + dx, y: x.y + dy, w: x.w, h: x.h, z: zOf(x), shape: x })), false)
    }
    if (rsz && ri) return settled([{ ...snapResize(rsz.r0, rsz.r, rsz.corner, g, ri.limit ?? p.size ?? DEFAULT_SIZE), z: zOf(ri), shape: ri }], true)
    return drag || rsz ? [] : extLanding.map((r) => ({ ...r, z: nextZ(p.items) }))
  }, [p.grid, p.items, drag, rsz, extLanding, p.selected, p.selecting, p.expanded, p.settle])

  const focus = useMemo(() => new Set([p.selected, hover].filter((x): x is string => !!x)), [p.selected, hover])
  // 탁자 방식 선택 모드: 그리는 고르기 사각형에 걸린 항목(뗄 때 고를 것)을 미리 고리로 보임
  const grabSel = !!p.selecting && !!p.selectGrab
  const areaHit = useMemo(() => {
    if (!area?.pick || !cam || Math.max(Math.abs(area.b.x - area.a.x), Math.abs(area.b.y - area.a.y)) < AREA_MIN) return undefined // 너무 작으면 떼도 안 고름
    const a = toWorld(cam, area.a), b = toWorld(cam, area.b), x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y)
    return new Set(p.items.filter((it) => it.x < x1 && it.x + it.w > x0 && it.y < y1 && it.y + it.h > y0 && p.canSelect?.(it.id) !== false).map((it) => it.id))
  }, [area, cam, p.items, p.canSelect])
  const landLook = grabSel ? { ...look.landing, fill: look.select.fill, border: look.select.color } : look.landing
  // BU2: 처음 그릴 때 있던 항목은 0(애니메이션 없음), 그 뒤 생긴 항목은 생긴 시각
  const now = typeof performance === 'undefined' ? 0 : performance.now()
  if (vp && cam) {
    if (!born.current) born.current = new Map(p.items.map((it) => [it.id, 0]))
    for (const it of p.items) if (!born.current.has(it.id)) born.current.set(it.id, now)
  }
  const appearing = (id: string) => {
    const t = born.current?.get(id)
    return !!t && now - t < look.appear.ms
  }
  const remember = (it: BoardItem, r: Rect, node: ReactNode) => (lastNode.current.set(it.id, { it, r, node }), node)
  const [edgesUnder, edgesOver, edgesLift] = useMemo(() => {
    const lift = (e: BoardEdge) => !e.over && !!p.focusOver && !!p.selected && (e.from === p.selected || e.to === p.selected)
    const all = p.edges ?? []
    return [all.filter((e) => !e.over && !lift(e)), all.filter((e) => e.over), all.filter(lift)]
  }, [p.edges, p.focusOver, p.selected])
  const scaleNow = useRef(() => rendered.current?.s ?? 1).current
  const us = uiS.current ?? cam?.s ?? 1 // 장식 크기용 배율(움직이는 동안 묶임, markMoving)
  // 재발 방지(12-08 폰 정지 깜빡임 · 12-09 FD1 폴드 펼침 이동 깜빡임, vault REF-rest-flicker.md): Chromium은 will-change: transform 레이어를
  // 100% 해상도 아래로 래스터하지 않아 축소할수록 타일 메모리가 1/배율^2로 늘고, 화면 픽셀이 많은 터치 기기(펼친 폴드)는 75% 위에서도 타일이 못 따라와 깜빡인다.
  // 그래서 세 층 레이어는 기기로만 정함: 터치 기기 = 늘 안 올림(화면 해상도로 그림), PC = 늘 올림. 움직임·배율로 켜고 끄지 않음(켜고 끄면 시작·멈춤 깜빡, REF-pinch-flicker)
  const layered = coarse ? 'auto' : 'transform'

  return (
    <div ref={host} data-board-host="" data-board-cam={p.camMode || grabSel ? '' : undefined} style={{ position: 'relative', overflow: 'clip', touchAction: 'none', userSelect: 'none', background: look.background, ...p.style }}>
      {/* 스크롤 칸은 브라우저가 터치를 가져가 끌기가 끊김(touch-action은 가장 가까운 스크롤 칸까지만 봄) -> 보드가 panBy로 스크롤 */}
      <style>{'[data-board-host] [data-board-scroll]{touch-action:none}'}</style>
      {/* 재발 방지: data-board-ui 안(또는 같은 요소)의 스크롤 칸은 보드가 누름을 무시함 -> touch-action:none이면 아무도 스크롤 못 함(F4 장비 카드 실기 확인) */}
      <style>{'[data-board-host] [data-board-ui] [data-board-scroll],[data-board-host] [data-board-ui][data-board-scroll]{touch-action:pan-x pan-y}'}</style>
      {/* 카메라·선택 모드: 카드 안 스크롤 칸이 터치를 가져가 끌기가 pointercancel로 끊김(시험 ②) */}
      {(p.camMode || grabSel) && <style>{'[data-board-cam] [data-board-item],[data-board-cam] [data-board-item] *{touch-action:none!important}'}</style>}
      <style>{`@keyframes board-appear{from{opacity:0;transform:scale(${look.appear.scale})}to{opacity:1;transform:none}}@keyframes board-leave{to{opacity:0;transform:scale(${look.appear.scale})}}`}</style>
      {vp && cam && p.under && <div ref={underEl} data-board-under="" style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: layered, transform: worldTransform(cam), pointerEvents: 'none' }}>{p.under(us)}</div>}
      {vp && cam && p.backdrop !== false && <Backdrop ref={backdrop} cam={cam} look={look.backdrop} />}
      {vp && cam && (
        <div ref={world} data-board-world="" style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: layered, transform: worldTransform(cam) }}>
          {landings.map((landing, i) => (
            <div
              key={i} data-board-landing=""
              style={{
                position: 'absolute', left: landing.x, top: landing.y, width: landing.w, height: landing.h, zIndex: landing.z, pointerEvents: 'none', boxSizing: 'border-box',
                background: landLook.fill, border: `${landLook.width / cam.s}px ${landLook.dash} ${landLook.border}`, borderRadius: radiusCss(shapeFor(landing.shape)),
              }}
            />
          ))}
          {/* 선택 모드: 끄는 동안 원래 자리를 점선으로 남김 */}
          {grabSel && drag && p.items.filter((it) => it.id === drag.id || carriedBy(drag, it)).map((it) => (
            <div key={it.id} data-board-origin="" style={{ position: 'absolute', left: it.x, top: it.y, width: it.w, height: it.h, zIndex: it.z, pointerEvents: 'none', boxSizing: 'border-box', border: `${look.select.width / cam.s}px dashed ${look.select.color}`, opacity: 0.55, borderRadius: radiusCss(shapeFor(it)) }} />
          ))}
          {edgesUnder.length > 0 && <Edges edges={edgesUnder} rects={shownRects} world={world} scale={scaleNow} style={p.lineStyle ?? 'elbow'} focus={focus} look={look.edge} bg={look.background} moveMs={look.move.ms} />}
          {edgesOver.length > 0 && <Edges edges={edgesOver} rects={shownRects} world={world} scale={scaleNow} style={p.lineStyle ?? 'elbow'} focus={focus} look={look.edge} bg={look.background} moveMs={look.move.ms} z={topZ + 1} />}
          {edgesLift.length > 0 && <Edges edges={edgesLift} rects={shownRects} world={world} scale={scaleNow} style={p.lineStyle ?? 'elbow'} focus={focus} look={look.edge} bg={look.background} moveMs={look.move.ms} z={topZ + 1} clipEnds />}
          {/* CH1: 꼭짓점 zone = 그 항목이 보이는 층(z 같음 + DOM에서 먼저 = 자기 항목 아래·더 낮은 항목 위, 2026-11-25 OV) */}
          {p.mode === 'edit' && !p.selecting && !p.camMode && p.canResize && p.items.flatMap((it) => { /* CM10: 이동 모드(간이 포함)에선 크기 조절 없음 */
            if (it.id === p.expanded?.id || drag?.id === it.id || carriedBy(drag, it) || p.canDrag?.(it.id) === false || !p.canResize!(it.id)) return []
            const r = shownRects.get(it.id)!, z = RESIZE_ZONE / us
            const corners = CORNERS.map((c) => (
              <div
                key={`${it.id}:${c}`} data-board-resize={it.id} data-board-corner={c} data-board-zone=""
                style={{ position: 'absolute', left: (c[1] === 'w' ? r.x : r.x + r.w) - z, top: (c[0] === 'n' ? r.y : r.y + r.h) - z, width: 2 * z, height: 2 * z, zIndex: zOf(it), cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize' }}
              />
            ))
            if (!p.edgeResize) return corners
            // 변 띠: 바깥 z + 안쪽 z/4(머리 띠·내용을 덜 가리게), 양끝은 꼭짓점 zone에 맡김
            const zi = z / 4, len = { w: Math.max(0, r.w - 2 * z), h: Math.max(0, r.h - 2 * z) }
            const side: Record<string, CSSProperties> = {
              n: { left: r.x + z, top: r.y - z, width: len.w, height: z + zi, cursor: 'ns-resize' },
              s: { left: r.x + z, top: r.y + r.h - zi, width: len.w, height: z + zi, cursor: 'ns-resize' },
              w: { left: r.x - z, top: r.y + z, width: z + zi, height: len.h, cursor: 'ew-resize' },
              e: { left: r.x + r.w - zi, top: r.y + z, width: z + zi, height: len.h, cursor: 'ew-resize' },
            }
            return [...corners, ...SIDES.map((c) => (
              <div key={`${it.id}:${c}`} data-board-resize={it.id} data-board-corner={c} data-board-zone="" style={{ position: 'absolute', zIndex: zOf(it), ...side[c] }} />
            ))]
          })}
          {[...p.items.map((it) => {
            const r = shownRects.get(it.id)!
            const picked = !!p.selecting?.has(it.id) || !!areaHit?.has(it.id), sel = p.selecting ? picked : p.selected === it.id, dragging = drag?.id === it.id, carried = carriedBy(drag, it), exp = p.expanded?.id === it.id
            const ring = look.ring.width / us // 화면 px 고정
            const mark = p.markOf?.(it), mw = (look.ring.width + 1) / us
            const hs = (coarse ? look.handle.coarseSize : look.handle.size) / us
            const hh = (coarse ? look.handle.coarseHit : look.handle.hit) / us
            return (
              <div
                key={it.id}
                data-board-item={it.id}
                data-board-picked={picked && (grabSel || !p.selecting) ? '' : undefined}
                data-board-sel={sel && !p.selecting ? '' : undefined}
                style={{
                  // 끄는 동안은 document.body 위 사본이 보인다(자리는 남겨 연결선 기준점이 유지되게)
                  position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, zIndex: zOf(it), visibility: dragging || carried ? 'hidden' : undefined,
                  animation: appearing(it.id) ? `board-appear ${look.appear.ms}ms ease-out both` : undefined,
                }}
              >
                {remember(it, r, <ItemBody render={p.renderItem} it={it} selected={sel && !grabSel} mode={p.mode} dragging={dragging} />)}
                {/* R7: 상태 테두리는 콘텐츠 바깥, 기본도 같은 두께 투명 -> 상태가 바뀌어도 흔들림 없음 */}
                <div
                  style={{
                    position: 'absolute', inset: -ring, pointerEvents: 'none', borderStyle: 'solid', borderWidth: ring,
                    borderColor: picked && (grabSel || !p.selecting) ? look.select.color : sel ? (p.ringOf?.(it) ?? look.ring.color) : 'transparent', borderRadius: radiusCss(shapeFor(it), ring),
                  }}
                />
                {mark && <div data-board-mark="" style={{ position: 'absolute', inset: -(ring + mw), pointerEvents: 'none', borderStyle: 'solid', borderWidth: mw, borderColor: mark, borderRadius: radiusCss(shapeFor(it), ring + mw) }} />}
                {picked && p.selecting && !p.selectGrab && <Picked look={look.pick} radius={radiusCss(shapeFor(it))} s={us} />}
                {p.resizeMark && rsz?.id === it.id && <ResizeMark corner={rsz.corner} s={cam.s} color={look.handle.color} />}
                {p.mode === 'edit' && !p.camMode && p.arranging === it.id && !exp && p.canDrag?.(it.id) !== false &&
                  CORNERS.map((c) => (
                    <div
                      key={c} data-board-resize={it.id} data-board-corner={c}
                      style={{
                        position: 'absolute', [c[1] === 'w' ? 'left' : 'right']: -hh / 2, [c[0] === 'n' ? 'top' : 'bottom']: -hh / 2, width: hh, height: hh,
                        cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize', display: 'grid', placeItems: 'center',
                      }}
                    >
                      <div style={{ width: hs, height: hs, borderRadius: '50%', background: look.handle.color, border: `${2 / us}px solid ${look.handle.border}`, boxSizing: 'border-box', pointerEvents: 'none' }} />
                    </div>
                  ))}
              </div>
            )
          }),
          // 같은 배열·같은 key라 사라지는 동안 컴포넌트 상태가 유지됨
          ...gone.filter((g) => !rects.has(g.it.id)).map((g) => ( // 다시 들어온 항목은 사본을 빼야 key가 겹치지 않음
            <div key={g.it.id} style={{ position: 'absolute', left: g.r.x, top: g.r.y, width: g.r.w, height: g.r.h, zIndex: g.it.z, pointerEvents: 'none', animation: `board-leave ${look.move.ms}ms ease-in both` }}>
              {g.node}
            </div>
          ))]}
        </div>
      )}
      {vp && cam && p.over && <div ref={overEl} data-board-over="" style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', willChange: layered, transform: worldTransform(cam), pointerEvents: 'none', ['--board-s' as string]: us, ...viewVars(cam, vp) }}><PressRelayCtx.Provider value={relay}>{p.over(us)}</PressRelayCtx.Provider></div>}
      {vp && cam && (() => {
        // 크기 라벨은 모든 카드·over 층 위(작업M: 카드 안에 그리면 위에 놓인 카드에 가려졌음), 화면 px로 그려 화면 밖이면 안쪽으로
        const sz = rsz && p.resizeMark ? snapResize(rsz.r0, rsz.r, rsz.corner, p.grid, p.items.find((x) => x.id === rsz.id)?.limit ?? p.size ?? DEFAULT_SIZE) : undefined
        const t: SizeTagSpec | undefined = rsz && sz ? { rect: rsz.r, at: rsz.corner, text: `${sz.w} × ${sz.h}` } : p.sizeTag
        return t && <SizeTag spec={t} cam={cam} vp={vp} inset={{ ...NO_INSET, ...p.tagInset }} color={t.color ?? look.handle.color} ink={t.ink ?? look.handle.ink} font={look.press.font} />
      })()}
      {drag && cam && <Ghost drag={drag} cam={cam} item={p.items.find((x) => x.id === drag.id)} followers={p.items.filter((x) => carriedBy(drag, x)).sort((a, b) => a.z - b.z)} shadow={look.lifted.shadow} render={(it) => <ItemBody render={p.renderItem} it={it} selected={p.selected === it.id && !grabSel} mode={p.mode} dragging copy />} picked={p.selecting && ((it) => p.selecting!.has(it.id) && (p.selectGrab
        ? <div style={{ position: 'absolute', inset: -look.ring.width / cam.s, pointerEvents: 'none', border: `${look.ring.width / cam.s}px solid ${look.select.color}`, borderRadius: radiusCss(shapeFor(it), look.ring.width / cam.s) }} />
        : <Picked look={look.pick} radius={radiusCss(shapeFor(it))} s={cam.s} />))} />}
      {area && (
        <div
          data-board-area={area.pick ? 'pick' : ''}
          style={{
            position: 'absolute', left: Math.min(area.a.x, area.b.x), top: Math.min(area.a.y, area.b.y), width: Math.abs(area.b.x - area.a.x), height: Math.abs(area.b.y - area.a.y),
            boxSizing: 'border-box', borderRadius: 4, pointerEvents: 'none',
            ...(area.pick ? { border: `${look.select.width}px dashed ${look.select.color}`, background: look.select.fill } : { border: `${look.landing.width}px ${look.landing.dash} ${look.landing.border}`, background: look.landing.fill }),
          }}
        />
      )}
      <Press ref={press} look={look.press} tune={tune} />
    </div>
  )
}

// PF2: 카드 내용. 카메라·끌기 위치가 바뀌어도 다시 그리지 않는다(renderItem이 바뀌면 = 사용처가 다시 그려지면 다시 그림)
// 크기를 바꾸는 동안의 꺾쇠(시안 가 v3: 팔 13px·선 3px·굽은 곳 9px·카드에서 7px 바깥, 변 = 34x4 막대 8px 바깥) + 크기 값.
// 크기 = 화면 px, 축소할 때는 최대 2.4배까지 덜 줄어듦(보드 좌표 값 = 화면 px * k / s)
function ResizeMark({ corner, s, color }: { corner: Corner; s: number; color: string }) {
  const k = Math.min(2.4, Math.max(1, 1 / s)), u = (px: number) => px * k
  let mark: CSSProperties
  if (corner.length === 2) {
    const west = corner[1] === 'w', north = corner[0] === 'n', bw = u(3), r = u(9)
    mark = {
      width: u(13), height: u(13), [west ? 'left' : 'right']: -u(7), [north ? 'top' : 'bottom']: -u(7),
      borderStyle: 'solid', borderColor: color, borderWidth: `${north ? bw : 0}px ${west ? 0 : bw}px ${north ? 0 : bw}px ${west ? bw : 0}px`,
      [`border${north ? 'Top' : 'Bottom'}${west ? 'Left' : 'Right'}Radius`]: r,
    }
  } else {
    const across = corner === 'n' || corner === 's'
    mark = across
      ? { left: '50%', width: u(34), marginLeft: -u(17), height: u(4), [corner === 'n' ? 'top' : 'bottom']: -u(8), background: color, borderRadius: 999 }
      : { top: '50%', height: u(34), marginTop: -u(17), width: u(4), [corner === 'w' ? 'left' : 'right']: -u(8), background: color, borderRadius: 999 }
  }
  return <div data-board-mark="" style={{ position: 'absolute', boxSizing: 'border-box', pointerEvents: 'none', ...mark }} />
}

function SizeTag({ spec, cam, vp, inset, color, ink, font }: { spec: SizeTagSpec; cam: Cam; vp: Viewport; inset: Inset; color: string; ink: string; font: string }) {
  const el = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(80) // 글자 폭은 그려 본 뒤에 앎(처음 한 프레임은 어림값)
  useLayoutEffect(() => {
    const n = el.current?.offsetWidth
    if (n && n !== w) setW(n)
  })
  const a = toScreen(cam, { x: spec.rect.x, y: spec.rect.y })
  const at = tagAt({ x: a.x, y: a.y, w: spec.rect.w * cam.s, h: spec.rect.h * cam.s }, dirOf(spec.at), { w, h: 20 }, vp, inset)
  return (
    <div
      ref={el}
      data-board-size-tag={spec.at}
      style={{ position: 'absolute', left: at.x, top: at.y, height: 20, padding: '0 9px', borderRadius: 999, background: color, color: ink, font: `11px/20px ${font}`, whiteSpace: 'nowrap', pointerEvents: 'none' }}
    >
      {spec.text}
    </div>
  )
}

interface BodyProps { render: BoardProps['renderItem']; it: BoardItem; selected: boolean; mode: BoardMode; dragging: boolean; copy?: boolean }
const sameLimit = (a: BoardItem['limit'], b: BoardItem['limit']) => a === b || (!!a && !!b && a.minW === b.minW && a.minH === b.minH && a.maxW === b.maxW && a.maxH === b.maxH)
const sameItem = (a: BoardItem, b: BoardItem) =>
  a === b || (a.id === b.id && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.z === b.z && a.follow === b.follow && sameLimit(a.limit, b.limit))
const ItemBody = memo(
  function ItemBody({ render, it, selected, mode, dragging, copy = false }: BodyProps) {
    return <>{render(it, { selected, mode, dragging, copy })}</>
  },
  (a, b) => a.render === b.render && a.selected === b.selected && a.mode === b.mode && a.dragging === b.dragging && a.copy === b.copy && sameItem(a.it, b.it),
)

// 바탕(화면 좌표 층): 점은 보드 좌표 step 배수 자리, 화면 간격이 minGap보다 좁으면 step을 2배씩. 축 = 보드 (0,0)을 지나는 직선
const worldTransform = (k: Cam) => `translate(${k.tx}px, ${k.ty}px) scale(${k.s})`
// NL4: over 층에 내주는 "지금 보이는 영역"(보드 좌표). 화면 끝에 붙는 장식(잘린 카드의 이름표)이 CSS min()·max()로 씀.
// 이동은 React 렌더 없이 applyCam이 DOM만 바꾸므로 여기서 같이 바꿔야 어긋나지 않음. 자리 값만 — 크기는 --board-s(묶인 배율)로(REF-pinch-flicker.md)
const viewVars = (k: Cam, v: Viewport): Record<string, string> => ({
  '--board-vl': `${(-k.tx / k.s).toFixed(2)}px`, '--board-vt': `${(((v.top ?? 0) - k.ty) / k.s).toFixed(2)}px`, '--board-vr': `${((v.w - k.tx) / k.s).toFixed(2)}px`,
})
function backdropGrid(k: Cam, look: BoardLook['backdrop']) {
  let step = look.step
  if (k.s > 0) while (step * k.s < look.minGap) step *= 2 // 배율이 0 이하면 끝나지 않음(시험-F5-4)
  return { g: step * k.s, r: Math.max(look.dotR * k.s, 0.75) }
}
// PF7: 점 층은 화면보다 한 칸 크게 + 간격으로 나눈 나머지만큼 transform -> 끄는 동안 다시 칠하지 않음(칠하는 건 배율이 바뀔 때만). PF9: applyCam도 이 값을 씀
function backdropTransforms(k: Cam, look: BoardLook['backdrop']) {
  const { g } = backdropGrid(k, look)
  const off = (v: number) => (((v - g / 2) % g) + g) % g - g
  return { dots: `translate(${off(k.tx)}px, ${off(k.ty)}px)`, x: `translateX(${k.tx - look.axisWidth / 2}px)`, y: `translateY(${k.ty - look.axisWidth / 2}px)` }
}
function Backdrop({ ref, cam, look }: { ref: Ref<HTMLDivElement>; cam: Cam; look: BoardLook['backdrop'] }) {
  const { g, r } = backdropGrid(cam, look), t = backdropTransforms(cam, look)
  const fill = { position: 'absolute', inset: 0, pointerEvents: 'none' } as const
  const line = { position: 'absolute', left: 0, top: 0, pointerEvents: 'none', willChange: 'transform', background: look.axis } as const
  // 자식 순서(점·세로축·가로축) = applyCam이 children[i]로 씀
  return (
    <div ref={ref} style={{ ...fill, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute', left: 0, top: 0, width: `calc(100% + ${g}px)`, height: `calc(100% + ${g}px)`, pointerEvents: 'none', willChange: 'transform',
          backgroundImage: `radial-gradient(${look.dot} ${r}px, transparent ${r}px)`, backgroundSize: `${g}px ${g}px`, transform: t.dots,
        }}
      />
      <div style={{ ...line, width: look.axisWidth, height: '100%', transform: t.x }} />
      <div style={{ ...line, height: look.axisWidth, width: '100%', transform: t.y }} />
    </div>
  )
}

// GP9 고른 항목 표시: 면 물들임 + 왼쪽 위 체크 동그라미(화면 px 고정)
const CHECK = 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'
function Picked({ look, radius, s }: { look: BoardLook['pick']; radius: string; s: number }) {
  const d = look.size / s, off = -d * 0.4
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, borderRadius: radius, background: look.tint, pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: off, top: off, width: d, height: d, borderRadius: '50%', boxSizing: 'border-box', background: look.fill, border: `${2 / s}px solid ${look.border}`, display: 'grid', placeItems: 'center', pointerEvents: 'none', boxShadow: '0 1px 3px rgba(0,0,0,.25)' }}>
        <svg viewBox="0 0 24 24" style={{ width: '64%', height: '64%', fill: look.ink }} aria-hidden><path d={CHECK} /></svg>
      </div>
    </>
  )
}

// 끄는 카드 사본. 보드 밖(다른 보드·패널 위)으로 끌어도 보이도록 document.body에 그린다
function Ghost({ drag, cam, item, followers, shadow, render, picked }: { drag: Drag; cam: Cam; item?: BoardItem; followers: BoardItem[]; shadow: string; render(it: BoardItem): ReactNode; picked?: (it: BoardItem) => ReactNode }) {
  if (!item || typeof document === 'undefined') return null
  return createPortal(
    <div
      style={{
        position: 'fixed', left: drag.origin.x + (cam.tx + drag.x * cam.s) * drag.q, top: drag.origin.y + (cam.ty + drag.y * cam.s) * drag.q, width: item.w, height: item.h,
        transform: `scale(${cam.s * drag.q})`, transformOrigin: '0 0', zIndex: GHOST_Z, pointerEvents: 'none', filter: shadow,
      }}
    >
      {render(item)}
      {picked?.(item)}
      {followers.map((f) => (
        <div key={f.id} style={{ position: 'absolute', left: f.x - item.x, top: f.y - item.y, width: f.w, height: f.h }}>
          {render(f)}
          {picked?.(f)}
        </div>
      ))}
    </div>,
    document.body,
  )
}
