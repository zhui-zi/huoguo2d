import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game.ts'
import { decode } from '../src/save.ts'
import { signature } from '../src/cloud.ts'
import { pantry } from '../src/research.ts'
import { bait, bonus, crops, freshOrchard, proposal, skill, unlockedCrop, weather } from '../src/garden.ts'

const start = 1700000000000
function grower(n = 6) {
  const g = new Game(undefined, () => 0.01)
  g.s.localServed = g.s.totals.served = n
  return g
}

test('All ten cooking ingredients are renewable and the old crop IDs and deadlines stay intact', () => {
  assert.deepEqual(
    [...crops.map((c) => c.item), 6].sort((a, b) => a - b),
    pantry,
  )
  assert.deepEqual(
    crops.slice(0, 3).map((c) => [c.item, c.seconds, c.amount]),
    [
      [0, 35, 10],
      [1, 60, 7],
      [12, 85, 9],
    ],
  )
  const g = grower(5)
  for (let i = 0; i < crops.length; i++) {
    assert.equal(unlockedCrop(g.s, i), false)
    g.plant(0, i, start)
    assert.equal(g.s.plots[0].crop, -1)
  }
  assert.equal(g.setTrap(0, start), false)
  for (const [i, c] of crops.entries()) {
    const g = grower()
    assert.equal(c.friends.length, 2)
    for (const id of c.friends) assert.ok(crops[id].friends.includes(i))
    if (c.unlock) {
      g.s.harvests = c.unlock - 1
      g.plant(0, i, start)
      assert.equal(g.s.plots[0].crop, -1)
    }
    g.s.harvests = c.unlock
    assert.ok(unlockedCrop(g.s, i))
    g.plant(0, i, start)
    const p = g.s.plots[0]
    assert.equal(p.crop, i)
    assert.equal(p.until, start + c.seconds * 1000)
    const before = g.s.bag[c.item]
    const saved = decode(JSON.stringify(g.s))
    assert.deepEqual(saved.plots[0], p)
    g.harvest(0, p.until)
    assert.equal(g.s.bag[c.item] - before, c.amount + bonus(p))
    assert.equal(g.s.orchard.picked[i], 1)
  }
})

test('Only growing orthogonal companions pair, both bonuses persist without stacking or harvest order bias', () => {
  for (const first of [0, 1]) {
    const g = grower(),
      s = g.s
    g.plant(0, 0, start)
    g.plant(3, 3, start)
    assert.equal(bonus(s.plots[0]), 0)
    assert.equal(bonus(s.plots[3]), 2)
    const prev = structuredClone(s)
    const preview = proposal(s, 1, 3, start + 1)
    assert.deepEqual(s, prev)
    g.plant(1, 3, start + 1)
    assert.deepEqual(s.plots[1], preview)
    assert.equal(bonus(s.plots[0]), 2)
    assert.equal(bonus(s.plots[1]), 4)
    g.plant(2, 3, start + 2)
    assert.equal(bonus(s.plots[0]), 2)
    assert.equal(bonus(s.plots[2]), 4)
    s.day = 2
    g.harvest(first, start + 100000)
    g.harvest(1 - first, start + 100000)
    assert.equal(s.bag[0] - prev.bag[0], 12)
    assert.equal(s.bag[8] - prev.bag[8], 12)
    assert.equal(s.plots[0].last, 0)
    assert.equal(s.plots[1].last, 3)
    g.plant(0, 3, start + 110000)
    g.plant(1, 3, start + 110000)
    assert.equal(bonus(s.plots[0]), 2)
    assert.equal(bonus(s.plots[1]), 0)
  }
  const g = grower()
  g.plant(0, 0, start)
  g.plant(1, 3, start + 35000)
  assert.equal(g.s.plots[0].paired, false)
  assert.equal(g.s.plots[1].paired, false)
})

test('Compost and water exclude each other, persist offline and respect the capacity', () => {
  const g = grower(),
    s = g.s
  g.plant(0, 0, start)
  g.plant(1, 0, start)
  g.plant(2, 0, start)
  g.plant(3, 0, start)
  assert.equal(g.fertilize(0, start), true)
  g.water(0, start)
  assert.equal(s.plots[0].watered, false)
  assert.equal(s.plots[0].until, start + 35000)
  assert.equal(g.fertilize(0, start), false)
  g.water(1, start)
  assert.equal(g.fertilize(1, start), false)
  assert.equal(g.fertilize(2, start + 35000), false)
  assert.equal(g.fertilize(2, start), true)
  assert.equal(s.orchard.compost, 0)
  assert.equal(g.fertilize(3, start), false)
  const h = new Game(decode(JSON.stringify(s)), () => 0)
  const before = h.s.bag[0]
  for (const i of [0, 1, 2, 3]) h.harvest(i, start + 35000)
  assert.equal(h.s.bag[0] - before, 48)
  assert.equal(h.s.orchard.compost, 2)
  for (let i = 0; i < 14; i++) {
    h.plant(0, 0, start)
    assert.equal(bonus(h.s.plots[0]), skill(i + 4))
    h.harvest(0, start + 35000)
  }
  assert.equal(h.s.orchard.compost, 6)
  assert.equal(skill(18), 3)
  assert.equal(skill(3), 1)
  assert.equal(skill(8), 2)
  assert.deepEqual([1, 2, 3, 4].map(weather), [0, 1, 2, 0])
  assert.deepEqual(decode(JSON.stringify(h.s)), h.s)
})

test('The river basket pays once, costs bait only on placement, survives reloads and never counts as a crop', () => {
  for (const [i, b] of bait.entries()) {
    const g = grower()
    g.s.autoBuy = true
    g.s.bag[b.item] = b.cost - 1
    const wallet = g.s.coins
    assert.equal(g.setTrap(i, start), false)
    g.s.bag[b.item]++
    assert.ok(g.setTrap(i, start))
    assert.equal(g.s.bag[b.item], 0)
    assert.equal(g.s.coins, wallet)
    assert.equal(g.setTrap(1 - i, start), false)
    const h = new Game(decode(JSON.stringify(g.s)))
    assert.equal(signature(g.s), signature(h.s))
    const before = h.s.bag[6],
      until = start + b.seconds * 1000
    assert.equal(h.collectTrap(until - 1), false)
    assert.ok(h.collectTrap(until))
    assert.equal(h.collectTrap(until + 1), false)
    assert.equal(h.s.bag[6], before + b.amount)
    assert.equal(h.s.harvests, 0)
    assert.equal(h.s.orchard.trap, null)
    assert.notEqual(signature(g.s), signature(h.s))
  }
})

test('Legacy profiles inherit the seed unlocks without fabricated variety counts; invalid plots fail import', () => {
  const s = grower(36).s
  s.harvests = 10
  s.plots[2] = { crop: 2, watered: true, until: start + 5000 }
  delete s.orchard
  delete s.notebook
  for (const version of [1, 2, 3]) {
    const loaded = decode(JSON.stringify({ ...s, version }))
    assert.deepEqual(loaded.orchard, freshOrchard())
    assert.deepEqual(loaded.notebook, [])
    assert.ok(unlockedCrop(loaded, 8))
    assert.deepEqual(loaded.plots, s.plots)
  }
  for (const patch of [{ fed: true }, { skill: 3 }, { last: 12 }, { crop: 9 }]) {
    const changed = structuredClone(s)
    Object.assign(changed.plots[2], patch)
    assert.throws(() => decode(JSON.stringify(changed)))
  }
  for (const field of [
    { compost: 7 },
    { picked: [11, 0, 0, 0, 0, 0, 0, 0, 0] },
    { trap: { bait: 2, until: start } },
  ]) {
    assert.throws(() => decode(JSON.stringify({ ...s, orchard: { ...freshOrchard(), ...field } })))
  }
})
