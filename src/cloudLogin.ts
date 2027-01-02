export type Details = { account: string; password: string }
export type Login = { id: string; auto: boolean; revision?: string; hash?: string }
type Sealed = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }
export const loginKey = 'cat-alley:nutstore'
const store = 'logins'

export function storedLogin(): Login | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(loginKey) ?? 'null')
    if (typeof value?.id !== 'string' || !/^[0-9a-f-]{36}$/.test(value.id)) return
    const login: Login = { id: value.id, auto: value.auto === true }
    if ([value.revision, value.hash].every((v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v))) {
      login.revision = value.revision
      login.hash = value.hash
    }
    return login
  } catch {
    return
  }
}

export function currentLogin(previous?: Login) {
  const active = storedLogin()
  return (
    active?.id === previous?.id &&
    active?.revision === previous?.revision &&
    active?.hash === previous?.hash &&
    active?.auto === previous?.auto
  )
}

export function saveLogin(login: Login, previous?: Login) {
  if (!currentLogin(previous)) throw Error()
  localStorage.setItem(loginKey, JSON.stringify(login))
}

function vault<T>(action: (records: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(loginKey, 1)
    let done = false
    let transaction: IDBTransaction | undefined
    const fail = () => {
      done = true
      clearTimeout(timer)
      reject(Error())
    }
    const timer = setTimeout(() => {
      fail()
      try {
        transaction?.abort()
      } catch {}
    }, 3000)
    open.onblocked = open.onerror = fail
    open.onupgradeneeded = () => open.result.createObjectStore(store)
    open.onsuccess = () => {
      const db = open.result
      try {
        if (done) return
        transaction = db.transaction(store, mode)
        transaction.onabort = fail
        const req = action(transaction.objectStore(store))
        transaction.oncomplete = () => {
          clearTimeout(timer)
          resolve(req.result)
        }
      } catch {
        fail()
      } finally {
        db.close()
      }
    }
  })
}

// Revoke the marker synchronously, even if the page closes during deletion.
export async function forgetLogin(login: Login) {
  let removed = true
  try {
    if (storedLogin()?.id === login.id) localStorage.removeItem(loginKey)
  } catch {
    removed = false
  }
  try {
    await vault((records) => records.delete(login.id), 'readwrite')
  } catch {
    return false
  }
  return removed
}

const encoder = new TextEncoder()
export async function fingerprint(data: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(data))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function sealLogin(details: Details) {
  const id = crypto.randomUUID()
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(JSON.stringify(details)),
  )
  await vault((records) => records.put({ key, iv, ciphertext } satisfies Sealed, id), 'readwrite')
  return id
}

export async function readLogin(login: Login): Promise<Details> {
  const { key, iv, ciphertext }: Sealed = await vault((records) => records.get(login.id), 'readonly')
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext)
  const details = JSON.parse(new TextDecoder().decode(bytes))
  if (typeof details.account !== 'string' || typeof details.password !== 'string') throw Error()
  return { account: details.account, password: details.password }
}
