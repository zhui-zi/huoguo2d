import { decode, type LocalSource } from './save.ts'
import {
  currentLogin,
  fingerprint,
  forgetLogin,
  readLogin,
  saveLogin,
  sealLogin,
  storedLogin,
  type Details,
  type Login,
} from './cloudLogin.ts'
import type { State } from './game.ts'
import N from './nutstore.json' with { type: 'json' }

export { N }
export const interval = 120_000
const code: Record<number, string> = {
  400: N.missing,
  401: N.auth,
  403: N.denied,
  409: N.changed,
  412: N.changed,
  413: N.invalid,
  422: N.invalid,
  423: N.changed,
  429: N.rate,
  504: N.network,
  507: N.quota,
}
type Remote = { revision: string | null; save?: unknown }
type Operation = 'read' | 'write' | 'download'
type Restore = (candidate: State) => boolean
type Result = { revision: string | null; save?: State }
export const signature = (s: State) => JSON.stringify(decode(JSON.stringify(s)))
const checkRevision = (r: unknown) => typeof r === 'string' && /^[0-9a-f]{64}$/.test(r)

function failure(error: unknown, startup: boolean, write: boolean, aborted: boolean) {
  if (error === 'login') return N.rememberLost
  if (error === 'storage') return N.saveFailed
  if (error === 'local') return N.localChanged
  if (startup && (error === 401 || error === 403)) return N.authRetry
  if (typeof error === 'number' && code[error]) return code[error]
  if (write) return N.retry
  if (startup) return N.offline
  return aborted ? N.network : N.failed
}

export class CloudSync {
  #details?: Details
  #login = storedLogin()
  #controller?: AbortController
  #pendingRemember = false
  #base?: string | null
  #baseline = ''
  remote?: State
  message = ''
  last = 0
  confirm?: 'download' | 'write'
  auto = false
  due = 0

  get connected() {
    return !!this.#details || this.remembered
  }
  get remembered() {
    return !!this.#login
  }
  get checked() {
    return this.#base !== undefined
  }
  get busy() {
    return !!this.#controller
  }
  get synchronized() {
    return this.checked && !!this.#baseline
  }
  matches(s: State) {
    return this.remote !== undefined && signature(s) === signature(this.remote)
  }
  enable(enabled: boolean, now = Date.now()) {
    this.auto = enabled && this.synchronized
    this.due = now + interval
    if (this.#login) this.#saveMarker({ ...this.#login, auto: this.auto })
  }
  shouldUpload(s: State, now = Date.now()) {
    if (!this.auto || !this.synchronized || this.busy || now < this.due) return false
    this.due = now + interval
    return signature(s) !== this.#baseline
  }
  #clearPreview() {
    this.#base = undefined
    this.#baseline = ''
    this.remote = undefined
    this.confirm = undefined
    this.auto = false
  }
  cancel() {
    this.#controller?.abort()
    this.#controller = undefined
    this.#clearPreview()
    this.message = N.skip
  }
  release() {
    this.cancel()
    this.#pendingRemember = false
    this.#details = undefined
    this.#login = undefined
    this.last = 0
    this.message = ''
  }
  refreshLogin() {
    const login = storedLogin()
    if (!this.#login || !login || login.id !== this.#login.id) return this.release()
    if (login.revision !== this.#login.revision || login.hash !== this.#login.hash) {
      this.cancel()
      this.message = N.localChanged
    }
    this.#login = login
    this.auto = login.auto && this.synchronized
    this.due = Date.now() + interval
  }
  disconnect() {
    const login = this.#login
    this.release()
    return login ? forgetLogin(login) : Promise.resolve(true)
  }
  #saveMarker(login: Login) {
    try {
      saveLogin(login, this.#login)
      this.#login = login
      return true
    } catch {
      this.message = N.rememberFailed
      return false
    }
  }
  async #store(controller: AbortController) {
    try {
      const login: Login = { auto: this.auto, id: this.#login?.id ?? '' }
      if (this.#base && this.#baseline) {
        login.revision = this.#base
        login.hash = await fingerprint(this.#baseline)
        if (controller !== this.#controller) return
      }
      if (!login.id) login.id = await sealLogin(this.#details!)
      if (controller === this.#controller && this.#saveMarker(login)) return true
      if (!this.#login || this.#login.id !== login.id) await forgetLogin(login)
    } catch {
      if (controller === this.#controller) this.message = N.rememberFailed
    }
  }
  async remember(enabled: boolean) {
    if (this.busy || enabled === this.remembered || (enabled && !this.checked)) return
    const controller = (this.#controller = new AbortController())
    const login = this.#login
    if (!enabled) this.#login = undefined
    const ok = enabled ? await this.#store(controller) : await forgetLogin(login!)
    if (controller !== this.#controller) return
    this.#controller = undefined
    if (!ok) {
      this.message = enabled ? N.rememberFailed : N.forgetFailed
      return this.message
    }
    if (this.message === N.rememberFailed || this.message === N.forgetFailed)
      this.message = this.synchronized ? N.ok : this.remote ? N.conflict : N.empty
    return enabled ? N.remembered : N.forgotten
  }
  async connect(account: string, password: string, s: State, remember = false) {
    this.release()
    account = account.trim()
    password = password.trim()
    if (!account || !password) {
      this.message = N.missing
      return false
    }
    this.#pendingRemember = remember
    this.#details = { account, password }
    return this.#run('read', s)
  }
  sync(op: Operation, s: State, restore?: Restore) {
    return this.#run(op, s, restore)
  }
  resume(s: State, source: LocalSource, restore: Restore) {
    // A recovered backup must stay unconfirmed after it becomes the next primary save.
    if (source === 'recovery' && this.#login?.revision) {
      const { id, auto } = this.#login
      if (!this.#saveMarker({ id, auto })) {
        void this.disconnect()
        this.message = N.rememberLost
        return Promise.resolve(false)
      }
    }
    return this.#run('read', s, restore, source)
  }
  async #exchange(controller: AbortController, snap?: State): Promise<Result> {
    if (this.#login && !currentLogin(this.#login)) throw 'local'
    const payload = snap ? { op: 'write', base: this.#base, save: snap } : { op: 'read' }
    const res = await fetch('/api/nutstore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Game-Sync': '1' },
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'same-origin',
      body: JSON.stringify({ ...this.#details, ...payload }),
      signal: controller.signal,
    })
    if (!res.ok) throw res.status
    const result: Remote = await res.json()
    controller.signal.throwIfAborted()
    if (result.revision !== null && !checkRevision(result.revision)) throw 422
    if (snap) {
      if (!result.revision) throw 422
      return { revision: result.revision, save: snap }
    }
    if ((result.revision === null) !== (result.save === null)) throw 422
    try {
      const save = result.save === null ? undefined : decode(JSON.stringify(result.save))
      return { revision: result.revision, save }
    } catch {
      throw 422
    }
  }
  async #direction(source: LocalSource, local: string, result: Result) {
    const login = this.#login
    if (!login?.revision || !result.save || local === signature(result.save)) return 'read'
    if (source === 'fresh') return 'download'
    // Only a known common version can establish which side advanced.
    if (login.hash === (await fingerprint(local))) return 'download'
    return login.revision === result.revision ? 'write' : 'both'
  }
  #accept(result: Result, synchronized: boolean) {
    this.remote = result.save
    this.#base = result.revision
    this.#baseline = this.remote && synchronized ? signature(this.remote) : ''
    if (this.synchronized) {
      this.last = Date.now()
      if (this.#login) this.auto = this.#login.auto
    } else this.auto = false
    this.due = Date.now() + interval
    this.message = this.synchronized ? N.ok : this.remote ? N.conflict : N.empty
  }
  async #run(op: Operation, s: State, restore?: Restore, source?: LocalSource) {
    if (!this.connected || this.busy || (op !== 'read' && !this.checked)) return false
    if (op === 'download' && (!this.remote || !restore)) return false
    const controller = (this.#controller = new AbortController())
    const signal = controller.signal
    const timer = setTimeout(() => controller.abort(), source ? 12000 : 42000)
    this.confirm = undefined
    this.message = N.working
    let action: Operation | 'both' = op
    try {
      const login = this.#login
      if (!this.#details && login) {
        const details = await readLogin(login).catch(() => {
          throw 'login'
        })
        signal.throwIfAborted()
        this.#details = details
      }
      const local = signature(s)
      let result = await this.#exchange(controller, op === 'write' ? JSON.parse(local) : undefined)
      signal.throwIfAborted()
      if (op === 'download' && this.#base !== result.revision) throw 409
      if (source) {
        action = await this.#direction(source, local, result)
        signal.throwIfAborted()
        if (local !== signature(s) || !currentLogin(login)) throw 'local'
        if (action === 'write') {
          this.#base = result.revision
          result = await this.#exchange(controller, JSON.parse(local))
          signal.throwIfAborted()
        }
      }
      if (action === 'download' && (!result.save || !restore?.(structuredClone(result.save)))) throw 'storage'
      const equal = !!result.save && signature(s) === signature(result.save)
      this.#accept(result, action === 'download' || action === 'write' || equal)
      if (action === 'both') this.message = N.both
      if (source && this.synchronized) {
        this.message = action === 'download' ? N.updated : action === 'write' ? N.pushed : N.same
      }
      if (this.#pendingRemember || (login && this.synchronized)) {
        this.#pendingRemember = false
        await this.#store(controller)
      }
      return controller === this.#controller
    } catch (e) {
      if (this.#controller !== controller) return false
      this.#clearPreview()
      if (e === 401 || e === 403 || e === 'login') void this.disconnect()
      this.message = failure(e, !!source, action === 'write', signal.aborted)
      return false
    } finally {
      clearTimeout(timer)
      if (this.#controller === controller) this.#controller = undefined
    }
  }
}
