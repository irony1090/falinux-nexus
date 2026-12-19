import { useStore } from '@/common/util/useStore'
import { getSettings, settingsStore, type Settings } from '@/feature/settings/settings.store'

// BZ(기준 배율, vault REF-base-zoom.md): 기기 종류(PC / 터치)마다 설정 하나 = DZ 걸림 · 맞춤 상한 · 배율 알약 두 번 · HD1. deskZoom.ts와 나눈 건 settings.util과 순환 import를 피하려고
export const isTouchDevice = () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
export const baseZoomOf = (v: Settings) => (isTouchDevice() ? v.baseZoomTouch : v.baseZoomPc) / 100
export const getBaseZoom = () => baseZoomOf(getSettings())
export const useBaseZoom = () => baseZoomOf(useStore(settingsStore).value)
