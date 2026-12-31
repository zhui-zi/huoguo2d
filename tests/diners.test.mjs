import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { Game, availableGuests, newTable } from '../src/game.ts'
import {
  arrival,
  companion,
  companionCount,
  outfitCount,
  waitingOutfit,
  wardrobeTile,
} from '../src/diners.ts'
import { fillOrder } from '../src/orders.ts'
import { decode } from '../src/save.ts'
import { city } from '../src/chain.ts'

test('Ordinary arrivals prefer unoccupied faces and keep the local story slot', () => {
  const g = new Game(),
    s = g.s
  s.started = true
  s.localServed = s.totals.served = 40
  s.tables.push(...Array.from({ length: 4 }, () => newTable()))
  for (let i = 1; i <= 5; i++) g.seat(i, i)
  const local = city(0, s).guest
  const pool = availableGuests(s)
  for (let turn = 1; turn <= 40; turn++) {
    const seen = new Set([...s.tables.map((t) => t.guest), ...s.queue])
    g.tick(18)
    const id = s.queue.at(-1)
    assert.ok(pool.includes(id))
    if (turn % 5 === 4) assert.equal(id, local)
    else assert.ok(!seen.has(id))
    if (s.queue.length === 3) s.queue.shift()
  }
  s.queue = [1, 2]
  assert.notEqual(arrival(s, [0, 1, 2], 0, 1), 2)
})

test('A new restaurant avoids consecutive checkouts by the same guest between local story visits', () => {
  const g = new Game(),
    s = g.s
  s.started = true
  const looks = new Set()
  for (let turn = 0; turn < 60; turn++) {
    if (turn) {
      g.tick(16)
      assert.ok(g.welcome())
    }
    const t = s.tables[0]
    assert.notEqual(t.guest, s.review?.guest)
    if (turn % 5 === 4) assert.equal(t.guest, city(0, s).guest)
    if (turn < 12) looks.add(t.guest + '-' + t.outfit)
    fillOrder(s, t)
    t.phase = 5
    g.checkout(0)
    g.act(0)
  }
  assert.equal(looks.size, 12)
})

test('Outfits rotate through visits and follow the guest through checkout and cleanup', () => {
  const g = new Game(),
    s = g.s
  for (let visit = 0; visit < 6; visit++) {
    if (visit) {
      s.queue.push(0)
      assert.equal(waitingOutfit(s, 0, 0), visit % 3)
      assert.ok(g.welcome())
      assert.equal(g.events.findLast((e) => e.type === 'seat').outfit, visit % 3)
    }
    const t = s.tables[0]
    assert.equal(t.outfit, visit % 3)
    fillOrder(s, t)
    t.phase = 5
    g.checkout(0)
    g.act(0)
    assert.equal(s.patrons[0], visit + 1)
    assert.equal(g.events.findLast((e) => e.type === 'depart').outfit, visit % 3)
    assert.equal(s.review.outfit, visit % 3)
    assert.deepEqual(decode(JSON.stringify(s)).review, s.review)
  }
  assert.equal(outfitCount(4), 2)
  assert.equal(outfitCount(12), 1)
  assert.equal(wardrobeTile(3, 2), 15)
  assert.equal(wardrobeTile(4, 2), -1)
})

test('Concurrent diners use different looks and companions, including across a reload', () => {
  const g = new Game(),
    s = g.s
  s.tables.push(...Array.from({ length: 4 }, () => newTable()))
  s.queue = [0, 0]
  assert.deepEqual(
    s.queue.map((id, i) => waitingOutfit(s, id, i)),
    [1, 2],
  )
  g.welcome()
  g.welcome()
  assert.deepEqual(
    s.tables.slice(0, 3).map((t) => t.outfit),
    [0, 1, 2],
  )
  for (let i = 3; i < 6; i++) g.seat(i, (7 - i) % 3)
  const friends = s.tables.map(companion).filter((id) => id >= 0)
  assert.equal(friends.length, 5)
  assert.equal(new Set(friends).size, 5)
  assert.deepEqual(decode(JSON.stringify(s)).tables, s.tables)
  const legacy = structuredClone(s)
  for (const t of legacy.tables) {
    delete t.ticket
    delete t.outfit
    delete t.companion
  }
  assert.deepEqual(decode(JSON.stringify(legacy)).tables.map(companion), legacy.tables.map(companion))
  s.tables[1].companion = companionCount
  assert.throws(() => decode(JSON.stringify(s)))
  s.tables[1].companion = 0
  s.tables[1].guest = 8
  s.tables[1].outfit = 2
  assert.throws(() => decode(JSON.stringify(s)))
})

test('All standing, seated and eating tiles have visible art and transparent margins', async () => {
  for (const [name, cols, rows] of [
    ['wardrobe', 8, 6],
    ['companions', 6, 4],
  ]) {
    const { data, info } = await sharp('public/art/' + name + '.webp')
      .extractChannel('alpha')
      .raw()
      .toBuffer({ resolveWithObject: true })
    assert.deepEqual([info.width, info.height], [cols * 192, rows * 224])
    const counts = Array(cols * rows).fill(0)
    for (let i = 0; i < data.length; i++) {
      if (data[i] < 160) continue
      const x = i % info.width,
        y = Math.floor(i / info.width)
      assert.ok(x % 192 > 0 && x % 192 < 191 && y % 224 > 0 && y % 224 < 223)
      counts[Math.floor(y / 224) * cols + Math.floor(x / 192)]++
    }
    assert.ok(counts.every((n) => n > 6000))
  }
})
