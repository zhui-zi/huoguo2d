import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.ts'
import { CloudSync, N, interval } from '../src/cloud.ts'

function remote(t) {
  let rev = 0,
    save = null
  const fn = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/nutstore')
    assert.equal(options.method, 'POST')
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.redirect, 'error')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.credentials, 'omit')
    const payload = JSON.parse(options.body)
    assert.ok(payload.password)
    const before = save ? String(rev).padStart(64, '0') : null
    if (payload.op === 'read') return Response.json({ revision: before, save })
    if (payload.base !== before) return Response.json({}, { status: 409 })
    save = structuredClone(payload.save)
    rev++
    return Response.json({ revision: String(rev).padStart(64, '0') })
  })
  return {
    fn,
    replace(v) {
      save = v
      rev++
    },
    get save() {
      return save
    },
  }
}

test('Cloud uploads are opt-in, require a checked revision and pause on conflict', async (t) => {
  const store = remote(t),
    a = new CloudSync(),
    b = new CloudSync(),
    s = new Game().s
  assert.ok(!(await a.sync('write', s)))
  assert.ok(!(await a.connect('', '', s)))
  assert.ok(await a.connect('one', 'fixture-only', s))
  assert.equal(a.message, N.empty)
  assert.ok(!a.synchronized)
  a.enable(true, 0)
  assert.ok(!a.auto)
  assert.ok(await a.sync('write', s))
  assert.ok(!JSON.stringify(store.save).includes('fixture-only'))
  assert.ok(!JSON.stringify(a).includes('fixture-only'))
  a.enable(true, 0)
  assert.ok(!a.shouldUpload(s, interval))
  const other = structuredClone(s)
  other.coins++
  assert.ok(await b.connect('one', 'fixture-only', other))
  assert.equal(b.message, N.conflict)
  assert.ok(await b.sync('write', other))
  s.coins += 25
  assert.ok(!a.shouldUpload(s, interval + 1))
  assert.ok(a.shouldUpload(s, interval * 2))
  assert.ok(!(await a.sync('write', s)))
  assert.equal(a.message, N.changed)
  assert.ok(!a.auto)
  assert.equal(store.save.coins, other.coins)
  assert.ok(await a.sync('read', s))
  let received
  assert.ok(
    await a.sync('download', s, (v) => {
      received = v
      return true
    }),
  )
  assert.deepEqual(received, other)
  assert.ok(a.synchronized)
  assert.ok(!a.auto)
  a.disconnect()
  assert.ok(!a.connected)
  assert.equal(a.remote, undefined)
})

test('Cloud validation, failed writes, stale download previews and disconnects never overwrite local play', async (t) => {
  const store = remote(t),
    c = new CloudSync(),
    s = new Game().s,
    copy = structuredClone(s)
  store.replace({ version: 999 })
  assert.equal(await c.connect('tester', 'example', s), false)
  assert.equal(c.message, N.invalid)
  store.replace(s)
  assert.ok(await c.sync('read', s))
  store.replace({ ...s, coins: 42 })
  let count = 0
  assert.equal(
    await c.sync('download', s, () => {
      count++
      return true
    }),
    false,
  )
  assert.equal(count, 0)
  assert.equal(c.message, N.changed)
  assert.ok(await c.sync('read', s))
  assert.ok(!(await c.sync('download', s, () => false)))
  assert.equal(c.message, N.saveFailed)
  assert.deepEqual(s, copy)
  store.fn.mock.mockImplementationOnce(async () => Response.json({}, { status: 401 }))
  assert.ok(!(await c.sync('read', s)))
  assert.equal(c.message, N.auth)
  assert.equal(c.connected, false)
  const job = c.connect('tester', 'example', s)
  c.disconnect()
  assert.equal(await job, false)
  assert.equal(c.connected, false)
})
