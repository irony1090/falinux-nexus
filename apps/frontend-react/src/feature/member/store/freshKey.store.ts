// 방금 등록한 장비의 API 키를 장비 카드로 넘기는 메모리 값(카드가 펼친 채로 열림). 저장하지 않고, 카드가 닫히면 지움
const keys = new Map<string, string>()
const id = (uid: number | undefined, mainKey: string) => `${uid}:${mainKey}` // 계정이 바뀌면 안 보이게

export const setFreshKey = (uid: number | undefined, mainKey: string, apiKey: string) => void keys.set(id(uid, mainKey), apiKey)
export const freshKey = (uid: number | undefined, mainKey: string) => keys.get(id(uid, mainKey))
export const dropFreshKey = (uid: number | undefined, mainKey: string) => void keys.delete(id(uid, mainKey))
