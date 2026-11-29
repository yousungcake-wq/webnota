/* Reminder pushes (M10-03), imported by the generated service worker (vite.config.ts).
 * The push carries nothing: the device's own reminder list (kept here by the app in
 * IndexedDB "tarte-push") says what is due, so no reminder text ever leaves the device. */
const PUSH_DB = 'tarte-push'

function pushDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(PUSH_DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}
function kv(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode)
    const req = fn(tx.objectStore('kv'))
    tx.oncomplete = () => resolve(req && req.result)
    tx.onerror = () => reject(tx.error)
  })
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      const db = await pushDb()
      const list = (await kv(db, 'readonly', (s) => s.get('reminders'))) || []
      const fired = new Set((await kv(db, 'readonly', (s) => s.get('fired'))) || [])
      const labels = (await kv(db, 'readonly', (s) => s.get('labels'))) || {}
      const now = Date.now()
      const due = list.filter((r) => r.at <= now + 60000 && r.at > now - 86400000 && !fired.has(r.key))
      const icon = self.registration.scope + 'icons/icon-192.png'
      if (!due.length) {
        // a push must show something; the inbox has the details
        await self.registration.showNotification('tarte.eat', {
          body: labels.generic || '',
          tag: 'tarte-generic',
          icon,
        })
        return
      }
      for (const r of due)
        await self.registration.showNotification(r.title, {
          body: r.body || '',
          tag: r.key,
          icon,
          data: { url: r.url },
        })
      await kv(db, 'readwrite', (s) => s.put([...fired, ...due.map((r) => r.key)].slice(-500), 'fired'))
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || self.registration.scope
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const w of windows)
        if ('focus' in w) {
          if ('navigate' in w) w.navigate(url)
          return w.focus()
        }
      return self.clients.openWindow(url)
    }),
  )
})
