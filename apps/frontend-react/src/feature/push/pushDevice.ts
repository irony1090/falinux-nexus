import { getAuth } from '@/feature/user/store/auth.store'
import { deletePushSubscription, putPushSubscription } from './push.api'
import { b64urlToBytes, isIOS, judgeDevice, sameServerKey, type PushDeviceState } from './push.util'

// 이 브라우저의 푸시 구독 — 구독 수명 = vault REF-web-push-api.md "구독 수명 (N5)"
// 표시 = localStorage `push.on.<userId>`. userPrefs가 아님(로그아웃 때 지워지면 다시 로그인할 때 자동 재등록을 못 함)

const SW_URL = '/sw.js'
const markKey = (uid: number) => `push.on.${uid}`

// 서버 키(config.vapidPublicKey) — push.store가 config를 읽을 때마다 넣음(store를 import하면 순환)
let serverKey = ''
export const setDeviceServerKey = (key: string) => {
  serverKey = key
}

const readMark = (uid: number) => {
  try {
    return localStorage.getItem(markKey(uid)) === '1'
  } catch {
    return false
  }
}
const writeMark = (uid: number, on: boolean) => {
  try {
    if (on) localStorage.setItem(markKey(uid), '1')
    else localStorage.removeItem(markKey(uid))
  } catch {
    // 저장소를 못 쓰는 브라우저(사생활 모드 등) — 이번 세션만 켜짐
  }
}

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const standalone = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true

const iosBrowser = () => isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints) && !standalone()

export const deviceState = (): PushDeviceState => {
  const uid = getAuth()?.id
  return judgeDevice({
    supported: supported(),
    iosBrowser: iosBrowser(),
    serverKey,
    permission: supported() ? Notification.permission : 'default',
    marked: uid != null && readMark(uid),
  })
}

const register = () => navigator.serviceWorker.register(SW_URL, { scope: '/' })

const toBody = (sub: PushSubscription) => {
  const j = sub.toJSON()
  return { endpoint: sub.endpoint, keys: { p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' } }
}

// 남은 구독이 지금 서버 키로 만든 것이면 그대로, 아니면 끊고 새로 구독
const ensureSubscription = async (reg: ServiceWorkerRegistration) => {
  const old = await reg.pushManager.getSubscription()
  if (old && sameServerKey(old.options.applicationServerKey, serverKey)) return old
  if (old) await old.unsubscribe().catch(() => false)
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(serverKey) })
}

/*
 * 사용자 동작(클릭) 안에서 불러야 한다 — 권한 요청을 await 앞에 둔다.
 * Safari·Firefox는 클릭 뒤 다른 await가 먼저 끝나면 "사용자 동작 밖"으로 보고 권한 창을 막는다.
 */
export const enableDevice = async (): Promise<PushDeviceState> => {
  const uid = getAuth()?.id
  if (uid == null) return deviceState()
  const pre = deviceState()
  if (pre === 'unsupported' || pre === 'needs-install' || pre === 'no-server' || pre === 'denied') return pre
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (perm !== 'granted') return deviceState()
  const reg = await register()
  await navigator.serviceWorker.ready
  const sub = await ensureSubscription(reg)
  await putPushSubscription(toBody(sub))
  writeMark(uid, true)
  return deviceState()
}

// 서버 행을 먼저 지우고 브라우저 구독을 끊는다(서버가 실패하면 throw — 표시는 그대로)
export const disableDevice = async (): Promise<void> => {
  const uid = getAuth()?.id
  const reg = supported() ? await navigator.serviceWorker.getRegistration('/') : undefined
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) {
    await deletePushSubscription(sub.endpoint)
    await sub.unsubscribe().catch(() => false)
  }
  if (uid != null) writeMark(uid, false)
}

// 로그인 직후·앱 시작 때 — 켜 둔 브라우저면 조용히 다시 등록. 권한 창은 띄우지 않는다
export const syncDevice = async (): Promise<void> => {
  try {
    const uid = getAuth()?.id
    if (uid == null || !supported() || !serverKey || !readMark(uid)) return
    if (Notification.permission !== 'granted') return
    const reg = await register()
    await navigator.serviceWorker.ready
    const sub = await ensureSubscription(reg)
    await putPushSubscription(toBody(sub))
  } catch (err) {
    console.warn('[PUSH] sync', err)
  }
}
