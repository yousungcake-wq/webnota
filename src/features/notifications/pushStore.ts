/**
 * The device's reminder list for the service worker (M10-03): IndexedDB "tarte-push" —
 * what to show when an (empty) push arrives, and which reminders were already shown.
 * Same layout as public/push-sw.js.
 */
export interface PushItem {
  key: string
  at: number
  title: string
  body: string
  url: string
}

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('tarte-push', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

async function kv<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T | undefined> {
  const d = await db()
  return new Promise((resolve, reject) => {
    const tx = d.transaction('kv', mode)
    const req = fn(tx.objectStore('kv'))
    tx.oncomplete = () => resolve(req ? (req.result as T) : undefined)
    tx.onerror = () => reject(tx.error)
  })
}

export const writePushItems = (items: PushItem[], labels: Record<string, string>) =>
  kv('readwrite', (s) => {
    s.put(items, 'reminders')
    s.put(labels, 'labels')
  })

export const pushFired = async () => new Set((await kv<string[]>('readonly', (s) => s.get('fired'))) ?? [])

export async function addPushFired(keys: string[]) {
  const done = await pushFired()
  await kv('readwrite', (s) => s.put([...done, ...keys].slice(-500), 'fired'))
}
