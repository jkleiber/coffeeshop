// Service worker: shows the "your order is ready" notification the server
// pushes, and opens the site when it's tapped. It caches nothing.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data?.text() }
  }
  event.waitUntil(self.registration.showNotification(data.title || 'Your order is ready', {
    body: data.body || 'Pick it up at the counter.',
    tag: data.tag, // one notification per order, even if it arrives twice
    renotify: true,
    requireInteraction: true, // stays until they see it
    data: { url: data.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const open = tabs.find((tab) => new URL(tab.url).origin === self.location.origin)
    if (open) {
      await open.focus()
      if (open.url !== url && 'navigate' in open) await open.navigate(url)
    } else {
      await self.clients.openWindow(url)
    }
  })())
})
