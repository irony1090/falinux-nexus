// Nexus 서비스 워커 — 웹 푸시만. 약속 = vault REF-web-push-api.md "푸시 본문"
// fetch 핸들러를 두지 않는다(앱 파일 캐시 금지 — 옛 화면이 남는 일을 막음)

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// 받은 푸시 본문 {id, title, body, link, sender} — JSON이 아니어도 알림은 꼭 띄운다(userVisibleOnly 약속)
const readPush = (data) => {
  if (!data) return {}
  try {
    const v = data.json()
    return v && typeof v === 'object' ? v : {}
  } catch {
    try {
      return { body: data.text() }
    } catch {
      return {}
    }
  }
}

// 앱 안 경로만(`/`로 시작, `//` 아님) — 바깥 주소로 여는 알림을 막음
const safeLink = (link) => (typeof link === 'string' && link.startsWith('/') && !link.startsWith('//') ? link : '')

self.addEventListener('push', (event) => {
  const p = readPush(event.data)
  const title = typeof p.title === 'string' && p.title ? p.title : 'Nexus'
  const opts = {
    body: typeof p.body === 'string' ? p.body : '',
    icon: '/icon-192.png',
    data: { id: p.id ?? null, link: safeLink(p.link) },
  }
  if (p.id != null) opts.tag = 'nx-' + p.id
  event.waitUntil(self.registration.showNotification(title, opts))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { id = null, link = '' } = event.notification.data || {}
  event.waitUntil(
    (async () => {
      // 읽음 처리는 여기서(창이 없어 새로 여는 경우에도 되게) — 실패는 무시, 열린 탭은 PUSH:CHANGE로 맞춰짐
      if (id != null) {
        fetch('/api/push/inbox/read', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [id] }),
        }).catch(() => {})
      }
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = wins.find((w) => 'focus' in w)
      if (win) {
        await win.focus()
        win.postMessage({ type: 'push:open', id, link })
        return
      }
      await self.clients.openWindow(link || '/')
    })(),
  )
})

// 푸시 서비스가 구독을 바꿈 — 새로 구독해 서버에 다시 등록(실패는 무시, 다음 로그인 때 syncDevice가 다시 맞춤)
const b64urlToBytes = (s) => {
  const b64 = (s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const resubscribe = async (event) => {
  let sub = event.newSubscription
  if (!sub) {
    let key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey
    if (!key) {
      const res = await fetch('/api/push/config', { credentials: 'include' })
      if (!res.ok) return
      const cfg = await res.json()
      if (!cfg.vapidPublicKey) return
      key = b64urlToBytes(cfg.vapidPublicKey)
    }
    sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  }
  const j = sub.toJSON()
  await fetch('/api/push/subscription', {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } }),
  })
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(resubscribe(event).catch(() => {}))
})
