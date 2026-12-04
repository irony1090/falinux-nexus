import { createStore, type ReadStore } from '@/common/util/store'

// 계정 창(F7-4(계정 창), F7-Q5 = 창) 열린 탭. 아래 계정 알약 메뉴가 연다(F7-Q9(여는 곳) = "설정"·"계정" 줄), 창은 RootLayout에 하나
export type AccountTab = 'settings' | 'account'
const open = createStore<AccountTab | null>(null)
export const accountOpenStore: ReadStore<AccountTab | null> = open
export const openAccount = (tab: AccountTab = 'account') => open.set(tab)
export const openSettings = () => open.set('settings')
export const closeAccount = () => open.set(null)
