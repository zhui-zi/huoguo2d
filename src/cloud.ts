import { decode } from './save.ts'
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
type Details = { account: string; password: string }
type Remote = { revision: string | null; save?: unknown }
type Operation = 'read' | 'write' | 'download'
export const signature = (s: State) => JSON.stringify(decode(JSON.stringify(s)))
const checkRevision = (r: unknown) => typeof r === 'string' && /^[0-9a-f]{64}$/.test(r)

export class CloudSync {
  #details?: Details
  #controller?: AbortController
  #base?: string | null
  #baseline = ''
  #busy = false
  remote?: State
  message = ''
  last = 0
  confirm?: 'download' | 'write'
  auto = false
  due = 0

  get connected() {
    return !!this.#details
  }
  get checked() {
    return this.#base !== undefined
  }
  get busy() {
    return this.#busy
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
  }
  shouldUpload(s: State, now = Date.now()) {
    if (!this.auto || !this.synchronized || this.busy || now < this.due) return false
    this.due = now + interval
    return signature(s) !== this.#baseline
  }
  disconnect() {
    this.#controller?.abort()
    this.#controller = undefined
    this.#details = undefined
    this.#busy = false
    this.#base = undefined
    this.#baseline = ''
    this.last = 0
    this.remote = undefined
    this.confirm = undefined
    this.auto = false
    this.message = ''
  }
  async connect(account: string, password: string, s: State) {
    this.disconnect()
    account = account.trim()
    password = password.trim()
    if (!account || !password) {
      this.message = N.missing
      return false
    }
    this.#details = { account, password }
    return this.sync('read', s)
  }
  async sync(op: Operation, s: State, restore?: (candidate: State) => boolean) {
    if (!this.#details || this.busy || (op !== 'read' && !this.checked)) return false
    if (op === 'download' && (!this.remote || !restore)) return false
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 42000)
    this.#controller = controller
    this.#busy = true
    this.confirm = undefined
    this.message = N.working
    try {
      const write = op === 'write'
      const snap = write ? decode(JSON.stringify(s)) : undefined
      const payload = write ? { op: 'write', base: this.#base, save: snap } : { op: 'read' }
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
      if (this.#controller !== controller) return false
      if (result.revision !== null && !checkRevision(result.revision)) throw 422
      if (write) {
        if (!result.revision || !snap) throw 422
        this.remote = snap
        this.#baseline = signature(snap)
      } else {
        if (op === 'download' && this.#base !== result.revision) throw 409
        if ((result.revision === null) !== (result.save === null)) throw 422
        let candidate: State | undefined
        if (result.save !== null) {
          try {
            candidate = decode(JSON.stringify(result.save))
          } catch {
            throw 422
          }
        }
        if (op === 'download') {
          if (!candidate || !restore!(structuredClone(candidate))) throw 452
          this.#baseline = signature(candidate)
        } else {
          this.#baseline = candidate && signature(s) === signature(candidate) ? signature(candidate) : ''
          if (!this.#baseline) this.auto = false
        }
        this.remote = candidate
      }
      this.#base = result.revision
      this.message = this.synchronized ? N.ok : this.remote ? N.conflict : N.empty
      if (this.synchronized) this.last = Date.now()
      this.due = Date.now() + interval
      return true
    } catch (e) {
      if (this.#controller !== controller) return false
      this.auto = false
      this.#base = undefined
      this.#baseline = ''
      this.remote = undefined
      if (e === 401 || e === 403) this.disconnect()
      this.message =
        e === 452
          ? N.saveFailed
          : typeof e === 'number' && code[e]
            ? code[e]
            : op === 'write'
              ? N.retry
              : controller.signal.aborted
                ? N.network
                : N.failed
      return false
    } finally {
      clearTimeout(timer)
      if (this.#controller === controller) {
        this.#controller = undefined
        this.#busy = false
      }
    }
  }
}
