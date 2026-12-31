import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, researchCost } from '../src/game.ts'
import { required } from '../src/chain.ts'
import { foods, market } from '../src/data.ts'
import { decode } from '../src/save.ts'
import { signature } from '../src/cloud.ts'
import { insight, shortage, trial, researchPlan } from '../src/research.ts'

const starters = foods.filter((f) => f.starter).map((f) => f.id)
const recipes = foods.filter((f) => !f.starter).map((f) => f.id)

function shop(served = 120) {
  const g = new Game(undefined, () => 0.2)
  const s = g.s
  s.totals.served = s.localServed = served
  s.menu = [...starters]
  s.coins = 20000
  return g
}

test('Research costs follow recipe milestones, dish type and actual main ingredient', () => {
  assert.equal(starters.length, 20)
  const tiers = new Set()
  for (const id of recipes) {
    const n = required(id)
    const tier = [24, 84, 180].filter((at) => n >= at).length
    const f = foods[id]
    tiers.add(tier)
    assert.notEqual(f.ingredient, 2)
    assert.ok(market.includes(f.ingredient))
    assert.deepEqual(trial(id), {
      coins: [48, 38, 32, 26][f.type] + [0, 20, 48, 80][tier],
      insight: tier + 2,
      scrolls: [1, 1, 2, 3][tier],
      ingredient: f.ingredient,
      amount: tier + 2,
    })
    assert.equal(researchCost(id), trial(id).coins)
  }
  assert.equal(tiers.size, 4)
})

test('A new shop can research after three ordinary checkouts and keeps every free lesson', () => {
  const g = new Game(undefined, () => 0.2)
  const s = g.s
  assert.equal(insight(s), 0)
  s.started = true
  for (let i = 1; i <= 6; i++) {
    if (i > 1) assert.ok(g.seat(0, 0))
    assert.ok(g.act(0, true))
    g.heat(0, i === 4 ? 0.5 : 0)
    assert.ok(g.act(0))
    g.tick(8)
    assert.ok(g.act(0))
    const points = insight(s)
    g.checkout(0)
    assert.equal(insight(s), points)
    assert.ok(g.act(0))
    assert.equal(s.totals.served, i)
    assert.deepEqual(
      s.menu.filter((id) => foods[id].starter).sort((a, b) => a - b),
      starters.filter((id) => required(id) <= i),
    )
    if (i < 3) assert.equal(g.research([1]), false)
    if (i === 3) {
      assert.equal(insight(s), 6)
      const { coins, bag } = structuredClone(s)
      assert.ok(g.research([1]))
      assert.equal(insight(s), 4)
      assert.equal(s.coins, coins - 48)
      assert.equal(s.bag[2], bag[2] - 1)
      assert.equal(s.bag[8], bag[8] - 2)
    }
  }
  assert.equal(s.totals.perfect, 1)
  assert.equal(insight(s), 11)
  assert.deepEqual(
    g.events.filter((e) => e.type === 'insight').map((e) => e.value),
    [2, 2, 2, 3, 2, 2],
  )
})

test('Only successful harvests, commissions and banquets pay inspiration, once each', () => {
  const g = shop(18),
    s = g.s
  s.menu = foods.map((f) => f.id)
  const before = insight(s)
  g.plant(0, 0, 1000)
  g.water(0, 1001)
  g.water(0, 1002)
  g.harvest(0, 20999)
  assert.equal(insight(s), before)
  g.harvest(0, 21000)
  g.harvest(0, 21001)
  assert.equal(insight(s), before + 1)
  for (const n of [18, 48]) {
    s.totals.served = n
    const { feast, suggestions } = g.request()
    const current = insight(s)
    assert.equal(feast, n === 48)
    assert.equal(g.deliver([]), false)
    assert.equal(insight(s), current)
    assert.equal(g.deliver(suggestions), true)
    assert.equal(g.deliver(suggestions), false)
    assert.equal(insight(s), current + 3)
  }
  assert.deepEqual(
    g.events.filter((e) => e.type === 'insight').map((e) => e.value),
    [1, 3, 3],
  )
})

test('Failed trials leave the wallet, stock and learned recipes untouched, including with auto-purchase', () => {
  const id = recipes.find((id) => required(id) === 180)
  const c = trial(id)
  for (const setup of [
    (s) => {
      s.coins = c.coins - 1
    },
    (s) => {
      s.insightSpent = insight(s) - c.insight + 1
    },
    (s) => {
      s.bag[2] = c.scrolls - 1
    },
    (s) => {
      s.bag[c.ingredient] = c.amount - 1
    },
  ]) {
    const g = shop(180),
      s = g.s
    s.autoBuy = true
    setup(s)
    const before = structuredClone(s)
    assert.ok(shortage(s, id))
    assert.equal(g.research([id, id]), false)
    assert.deepEqual(s, before)
  }
  const g = shop(179)
  assert.equal(g.research([id]), false)
  g.s.totals.served = 180
  assert.equal(g.research([id]), true)
  const after = structuredClone(g.s)
  assert.equal(g.research([id, 0, -1, foods.length]), false)
  assert.deepEqual(g.s, after)
})

test('Batch preview accounts for shared stock and skips duplicates, unaffordable, known and locked entries', () => {
  const g = shop(12),
    s = g.s
  s.bag[8] = 2
  s.bag[12] = 10
  s.bag[2] = 3
  s.coins = 144
  const options = [0, 8, 1, 1, 2, 33, -1, 34, 35]
  const before = structuredClone(s)
  const plan = researchPlan(s, options)
  assert.deepEqual(s, before)
  assert.deepEqual(plan.ids, [1, 33, 34])
  assert.equal(plan.cost.insight, 6)
  assert.equal(plan.cost.coins, 144)
  assert.deepEqual(
    plan.cost.stock.map((n, i) => [i, n]).filter(([, n]) => n),
    [
      [2, 3],
      [8, 2],
      [12, 4],
    ],
  )
  assert.ok(g.research(options))
  assert.deepEqual(s.menu, [...before.menu, ...plan.ids])
  assert.equal(s.coins, 0)
  assert.equal(insight(s), 18)
  assert.deepEqual(
    s.bag,
    before.bag.map((n, i) => n - plan.cost.stock[i]),
  )
  s.coins = 999
  s.bag.fill(100)
  s.insightSpent = insight(s) + s.insightSpent - 2
  assert.deepEqual(researchPlan(s, options).ids, [2])
  assert.ok(g.research(options))
  assert.equal(insight(s), 0)
  assert.equal(g.research(options), false)
})

test('All researchable recipes can be completed in batches of at most ten without overcharging', () => {
  const g = shop(5000),
    s = g.s
  s.coins = 1e6
  s.bag.fill(20000)
  const before = structuredClone(s)
  let offset = 0
  while (offset < recipes.length) {
    const group = recipes.slice(offset, offset + 10)
    assert.ok(g.research(recipes))
    assert.deepEqual(s.menu.slice(starters.length + offset), group)
    offset += group.length
  }
  for (const id of recipes) {
    const c = trial(id)
    before.coins -= c.coins
    before.insightSpent += c.insight
    before.bag[2] -= c.scrolls
    before.bag[c.ingredient] -= c.amount
    before.menu.push(id)
  }
  assert.equal(g.research(recipes), false)
  assert.deepEqual(s, before)
  assert.deepEqual(decode(JSON.stringify(s)), s)
})

test('Old saves receive credit for prior play without retroactive costs or repeated credits', () => {
  const legacy = shop(90).s
  legacy.totals.perfect = 12
  legacy.deliveries = 3
  legacy.harvests = 5
  legacy.menu.push(1)
  delete legacy.insightSpent
  for (const version of [1, 2, 3]) {
    const loaded = decode(JSON.stringify({ ...legacy, version }))
    assert.equal(insight(loaded), 206)
    assert.equal(loaded.insightSpent, 0)
    assert.deepEqual(loaded.menu, legacy.menu)
    const g = new Game(loaded)
    assert.ok(g.research([2]))
    const restored = decode(JSON.stringify(g.s))
    assert.equal(insight(restored), 204)
    assert.equal(signature(restored), signature(g.s))
    assert.notEqual(signature(restored), signature({ ...restored, insightSpent: 0 }))
    for (const n of [-1, 1.5, 207])
      assert.throws(() => decode(JSON.stringify({ ...restored, insightSpent: n })))
  }
})
