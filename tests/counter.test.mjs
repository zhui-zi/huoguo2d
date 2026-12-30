import { fillOrder } from '../src/orders.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, total } from '../src/game.ts'
import { D, blend, dipBonus, lowStock, opensAt, restock, planDip } from '../src/condiments.ts'
import { decode } from '../src/save.ts'
import { W } from '../src/data.ts'
const start = (n = 8) => {
  const g = new Game(undefined, () => 0.3)
  g.s.totals.served = n
  fillOrder(g.s, g.s.tables[0])
  return g
}
test('All condiment recipes unlock in batches and can be discovered', () => {
  const g = start(7),
    s = g.s
  assert.equal(g.setDip([0]), false)
  assert.equal(g.refillDip([0]), false)
  assert.equal(D.ingredients.length, 24)
  assert.equal(D.blends.length, 12)
  for (const [i, b] of D.blends.entries()) {
    const threshold = Math.max(...b.ids.map((id) => D.ingredients[id].unlock))
    s.totals.served = threshold - 1
    assert.ok(!g.setDip(b.ids))
    s.totals.served = threshold
    assert.ok(g.setDip(b.ids))
    assert.equal(blend(b.ids.toReversed()).id, i)
    assert.equal(blend(b.ids.slice(1)), undefined)
    assert.equal(new Set(b.ids).size, 3)
  }
  assert.ok(opensAt > 0)
})
test('Signature, one-off overrides and inventory are separate until the cook starts', () => {
  const g = start(),
    s = g.s,
    c = s.counter
  const t = s.tables[0],
    bill = total(s, t)
  assert.ok(g.setDip([0, 1, 2]))
  assert.equal(total(s, t), bill + 16)
  assert.ok(!g.setDip([1, 1]))
  assert.ok(!g.setDip([1, 2, 3, 4]))
  assert.ok(g.setDip([], 0))
  assert.equal(total(s, t), bill)
  assert.ok(g.setDip([5, 3, 0], 0))
  assert.equal(total(s, t), bill + 16)
  assert.ok(!g.setDip([2], 1))
  assert.equal(c.stock[0], 12)
  assert.ok(g.act(0))
  assert.ok(!g.act(0))
  assert.equal(c.stock[0], 11)
  g.setDip([2])
  assert.deepEqual(t.dip, [5, 3, 0])
  assert.equal(c.stock[1], 12)
  assert.deepEqual(c.found, [])
  t.phase = 5
  g.checkout(0)
  g.checkout(0)
  assert.equal(c.earnings, 16)
  assert.equal(c.uses, 1)
  assert.deepEqual(c.found, [1])
  assert.equal(s.review.dip, 16)
  assert.deepEqual(s, decode(JSON.stringify(s)))
})
test('Insufficient or disabled replenishment never blocks the main order or spends partial funds', () => {
  const g = start(36),
    s = g.s,
    c = s.counter
  c.stock[0] = 0
  c.stock[1] = 0
  g.setDip([0, 1, 2])
  assert.deepEqual(lowStock(s), [0, 1])
  c.auto = true
  assert.equal(restock(s), false)
  s.crew[0].level = 2
  assert.equal(restock(s), true)
  s.coins = 10
  assert.equal(g.refillDip([0, 1]), false)
  assert.equal(c.stock[0], 0)
  assert.equal(s.coins, 10)
  assert.equal(planDip(s, s.tables[0]).ready, false)
  assert.ok(g.act(0))
  assert.deepEqual(s.tables[0].dip, [])
  assert.equal(c.stock[2], 12)
  assert.equal(s.coins, 10)
  s.coins = 30
  g.seat(1, 1)
  fillOrder(s, s.tables[1])
  assert.ok(g.act(1))
  assert.deepEqual(s.tables[1].dip, [0, 1, 2])
  assert.deepEqual(c.stock.slice(0, 3), [9, 9, 11])
  assert.equal(s.coins, 10)
  assert.equal(s.totals.cost, 20)
  assert.equal(dipBonus(1, [2]), 0)
  assert.equal(dipBonus(1, [1]), 6)
  assert.ok(W.guests.every((v, i) => dipBonus(i, [v.taste]) === 6))
})
test('Old saves gain a counter and malformed condiment orders are rejected', () => {
  const s = start().s
  delete s.counter
  s.tables.forEach((t) => delete t.dip)
  const loaded = decode(JSON.stringify(s))
  assert.equal(loaded.counter.stock.length, D.ingredients.length)
  assert.equal(loaded.tables[0].dip, null)
  for (const ids of [[0, 1, 1], [-1], [0, 2, 4, 6], [23], [25]]) {
    loaded.tables[0].dip = ids
    assert.throws(() => decode(JSON.stringify(loaded)))
  }
})
