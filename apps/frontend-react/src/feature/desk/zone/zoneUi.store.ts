import { createStore, type ReadStore } from '@/common/util/store'

// 구역 화면 상태(React 밖): 구역 설정 창·그리기 모드 — F5(구역·방문자 화면), vault REF-react-rework-f5.md
export interface ZoneUi {
  settings: { id: number; fresh: boolean } | null // 구역 설정 창이 보는 구역. fresh = 방금 그린 구역(이름 칸에 포커스)
  drawing: boolean // 구역 그리기 모드(탁자를 끌어 사각형)
}

const store = createStore<ZoneUi>({ settings: null, drawing: false })
export const zoneUiStore: ReadStore<ZoneUi> = store

export const openZoneSettings = (id: number, fresh = false) => store.set({ ...store.get(), settings: { id, fresh } })
export const closeZoneSettings = () => store.set({ ...store.get(), settings: null })
export const setZoneDrawing = (drawing: boolean) => store.set({ ...store.get(), drawing })

// 개발 확인용: 콘솔·headless에서 window.__zone.openSettings(id)
if (import.meta.env.DEV) Object.assign(window, { __zone: { openSettings: openZoneSettings, closeSettings: closeZoneSettings, setDrawing: setZoneDrawing } })
