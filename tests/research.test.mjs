import { tasting } from './cook.mjs'
import { Kitchen, discover } from '../src/kitchen.ts'
import { pantry, bodyTarget, finishStage, richness, validNote, sideChoices, zones } from '../src/research.ts'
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
    if (i < 3) assert.equal(g.research(tasting(g, 1)), false)
    if (i === 3) {
      assert.equal(insight(s), 6)
      const { coins, bag } = structuredClone(s)
      assert.ok(g.research(tasting(g, 1)))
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
    assert.equal(g.research(tasting(g, id)), false)
    assert.deepEqual(s, before)
  }
  const g = shop(179)
  assert.equal(g.research(tasting(g, id)), false)
  g.s.totals.served = 180
  assert.equal(g.research(tasting(g, id)), true)
  const after = structuredClone(g.s)
  assert.equal(g.research(tasting(g, id)), false)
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
  const pot = new Kitchen(plan.ids)
  const sides = s.bag.map(() => 0)
  for (const id of plan.ids) {
    const mix = tasting(g, id, pot)
    mix.sides.forEach((i) => sides[i]++)
    assert.ok(g.research(mix))
    pot.advance()
  }
  assert.deepEqual(s.menu, [...before.menu, ...plan.ids])
  assert.equal(s.coins, 0)
  assert.equal(insight(s), 18)
  assert.deepEqual(
    s.bag,
    before.bag.map((n, i) => n - plan.cost.stock[i] - sides[i]),
  )
  s.coins = 999
  s.bag.fill(100)
  s.insightSpent = insight(s) + s.insightSpent - 2
  assert.deepEqual(researchPlan(s, options).ids, [2])
  assert.ok(g.research(tasting(g, 2)))
  assert.equal(insight(s), 0)
  assert.deepEqual(researchPlan(s, options).ids, [])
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
    const ids = researchPlan(s, recipes).ids
    assert.deepEqual(ids, group)
    const pot = new Kitchen(ids)
    for (const id of ids) {
      tasting(g, id, pot)
      before.notebook.push(pot.note())
      for (const i of pot.sides) before.bag[i]--
      assert.ok(g.research(pot))
      assert.equal(g.research(pot), false)
      pot.advance()
    }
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
  assert.deepEqual(researchPlan(s, recipes).ids, [])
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
  delete legacy.notebook
  delete legacy.orchard
  for (const version of [1, 2, 3]) {
    const loaded = decode(JSON.stringify({ ...legacy, version }))
    assert.equal(insight(loaded), 206)
    assert.equal(loaded.insightSpent, 0)
    assert.deepEqual(loaded.menu, legacy.menu)
    const g = new Game(loaded)
    assert.ok(g.research(tasting(g, 2)))
    const restored = decode(JSON.stringify(g.s))
    assert.equal(insight(restored), 204)
    assert.equal(signature(restored), signature(g.s))
    assert.notEqual(signature(restored), signature({ ...restored, insightSpent: 0 }))
    for (const n of [-1, 1.5, 207])
      assert.throws(() => decode(JSON.stringify({ ...restored, insightSpent: n })))
  }
})

test('Only a tasted combination can be recorded and a queue cannot unlock the next dish', () => {
  const g = shop(30),
    pot = new Kitchen([1, 2])
  const before = structuredClone(g.s)
  assert.equal(g.research([1, 2]), false)
  assert.equal(g.research(pot), false)
  assert.equal(pot.fire(g.s), false)
  assert.equal(pot.toggle(2), false)
  pot.toggle(0)
  pot.toggle(1)
  assert.equal(pot.fire(g.s), false)
  pot.toggle(0)
  pot.toggle(8)
  assert.equal(pot.fire(g.s), false)
  pot.adjust(true)
  pot.toggle(8)
  pot.toggle(10)
  assert.equal(pot.fire(g.s), false)
  pot.toggle(7)
  assert.equal(pot.toggle(13), false)
  assert.ok(pot.fire(g.s))
  assert.equal(pot.toggle(10), false)
  assert.equal(g.research(pot), false)
  pot.taste()
  assert.equal(pot.phase, 'early')
  assert.ok(pot.fire(g.s))
  pot.tick(10, 0)
  assert.equal(pot.phase, 'late')
  assert.equal(g.research(pot), false)
  assert.ok(pot.fire(g.s))
  pot.tick(5, 0)
  pot.hold()
  pot.tick(30, 0)
  assert.equal(pot.stage, 2)
  assert.equal(g.research(pot), false)
  pot.taste()
  assert.deepEqual(g.s, before)
  g.s.bag[10] = 0
  const short = structuredClone(g.s)
  assert.equal(g.research(pot), false)
  assert.deepEqual(g.s, short)
  g.s.bag[10] = 1
  assert.ok(g.research(pot))
  assert.equal(g.s.bag[10], 0)
  assert.equal(g.s.bag[7], before.bag[7] - 1)
  assert.deepEqual(g.s.notebook[0].sides, [10, 7])
  assert.equal(g.research(pot), false)
  pot.advance()
  assert.equal(pot.target, 2)
  assert.deepEqual(pot.parts, [])
  assert.equal(g.research(pot), false)
  assert.deepEqual(g.s.menu, [...before.menu, 1])
  assert.deepEqual(decode(JSON.stringify(g.s)), g.s)
})

test('Free cooking responds to the main ingredient, sides and heat, and skips known and locked dishes', () => {
  const g = shop(3)
  const s = g.s
  assert.deepEqual(discover(s, [8, 1]).choices, [99, 2, 97])
  assert.deepEqual(discover(s, [8, 0, 6]).choices, [99, 2, 1])
  assert.equal(discover(s, [8, 6]).choices[2], 3)
  assert.ok(discover(s, [8, 10]).choices.every((id) => id === -1))
  const pot = new Kitchen()
  pot.toggle(8)
  pot.toggle(1)
  pot.fire(s)
  pot.tick(3, 0)
  pot.taste()
  assert.equal(pot.result, 2)
  assert.ok(g.research(pot))
  assert.deepEqual(discover(s, [8, 1]).choices, [99, -1, 97])
  pot.advance()
  pot.toggle(8)
  pot.toggle(1)
  pot.fire(s)
  pot.tick(4.6, 0)
  pot.taste()
  assert.equal(pot.result, 97)
  assert.ok(g.research(pot))
  assert.deepEqual(discover(s, [8, 1]).choices, [99, -1, 1])
  assert.equal(g.s.insightSpent, 4)
})

test('All recipes support multiple independent mixtures and reject malformed notebook entries', () => {
  const g = shop(120)
  for (const id of recipes) {
    assert.ok(sideChoices(id).length >= 2)
    for (const sides of sideChoices(id)) {
      assert.equal(richness(sides), bodyTarget(id))
      assert.ok(sides.every((i) => pantry.includes(i) && i !== trial(id).ingredient))
      assert.ok(validNote({ id, sides, heat: zones[finishStage(id)].start }))
    }
  }
  const note = tasting(g, 1).note()
  for (const notebook of [
    [note],
    [{ ...note, sides: [8, 10] }],
    [{ ...note, heat: 110 }],
    [{ ...note, sides: [10, 10, 10] }],
    [{ ...note, id: 0 }],
    [note, note],
  ]) {
    assert.throws(() => decode(JSON.stringify({ ...g.s, notebook })))
  }
  g.s.menu.push(1)
  assert.throws(() => decode(JSON.stringify({ ...g.s, notebook: [note, note] })))
  assert.throws(() => decode(JSON.stringify({ ...g.s, notebook: [{ ...note, heat: 0 }] })))
  g.s.bag.fill(0)
  g.s.bag[8] = 10
  g.s.bag[2] = 10
  assert.ok(shortage(g.s, 2))
  assert.deepEqual(researchPlan(g.s, [2]).ids, [])
})

test('Free trials stay in the selected category and require an appropriate main and sides', () => {
  const { s } = shop(555)
  for (const [type, parts, station] of [
    [0, [6, 0, 8], 'stove'],
    [1, [1, 8], 'board'],
    [2, [1, 8], 'griddle'],
    [2, [0, 8], 'dimsum'],
    [3, [13, 8], 'drinks'],
  ]) {
    const pot = new Kitchen([], type)
    for (const i of parts) assert.ok(pot.toggle(i))
    assert.equal(pot.station, station)
    assert.ok(pot.fire(s))
    const ids = pot.choices.filter((i) => i >= 0)
    assert.ok(ids.length)
    assert.ok(ids.every((id) => foods[id].type === type))
  }
  const tea = new Kitchen([], 3)
  assert.ok(tea.toggle(13))
  for (const i of [1, 6, 7]) assert.equal(tea.toggle(i), false)
  assert.equal(tea.fire(s), false)
  assert.ok(discover(s, [1, 8], 3).choices.every((id) => id < 0))
  assert.ok(discover(s, [13, 1], 3).choices.every((id) => id < 0))
})

test('Cuts and placements require the chosen pattern, every step and an explicit save', () => {
  const g = shop(555)
  const ids = [129, 130, 135, 417, 481]
  const queue = new Kitchen(ids)
  for (const id of ids) {
    const before = structuredClone(g.s)
    const method = finishStage(id)
    for (const i of [trial(id).ingredient, ...sideChoices(id)[0]]) assert.ok(queue.toggle(i))
    assert.ok(queue.fire(g.s))
    assert.ok(queue.shaping)
    queue.tick(90, 2)
    queue.taste()
    queue.stir()
    queue.step(0)
    assert.equal(queue.steps, 0)
    queue.selectStyle((method + 1) % 3)
    queue.step(0)
    assert.equal(queue.steps, 0)
    queue.selectStyle(method)
    queue.step(1)
    assert.ok(queue.outOfOrder)
    assert.equal(queue.steps, 0)
    queue.step(0)
    assert.equal(queue.steps, 1)
    queue.selectStyle((method + 1) % 3)
    queue.selectStyle(method)
    assert.equal(queue.steps, 0)
    const steps = foods[id].type === 1 ? 4 - method : 3
    for (let i = 0; i < steps; i++) {
      assert.equal(g.research(queue), false)
      queue.step(i)
    }
    assert.deepEqual(g.s, before)
    assert.deepEqual(queue.note(), { station: queue.station, style: method, id, sides: sideChoices(id)[0] })
    assert.ok(g.research(queue))
    assert.equal(g.research(queue), false)
    queue.advance()
  }
})

test('The griddle locks the first side and starts both sides over after burning', () => {
  const g = shop(555)
  const p = new Kitchen([], 2)
  p.toggle(1)
  p.toggle(8)
  const before = structuredClone(g.s)
  assert.ok(p.fire(g.s))
  assert.equal(p.choices.filter((id) => id >= 0).length, 2)
  const first = p.choices[1]
  p.tick(3, 0)
  p.taste()
  assert.ok(p.flip > 0)
  assert.equal(p.heat, 0)
  assert.equal(g.research(p), false)
  assert.deepEqual(p.choices, [-1, first, -1])
  p.taste()
  assert.equal(p.phase, 'early')
  p.fire(g.s)
  p.tick(5, 0)
  p.taste()
  assert.equal(p.phase, 'late')
  assert.equal(g.research(p), false)
  assert.ok(p.fire(g.s))
  assert.equal(p.flip, 0)
  assert.equal(p.choices.filter((id) => id >= 0).length, 2)
  for (let i = 0; i < 2; i++) {
    p.tick(3, 0)
    p.hold()
    p.taste()
  }
  assert.equal(p.note().id, first)
  assert.deepEqual(g.s, before)
  assert.ok(g.research(p))
})

test('Pouring needs a valid fill and three stirs, and low heat only affects soup', () => {
  const g = shop(555)
  const p = new Kitchen([545])
  p.toggle(10)
  p.toggle(8)
  assert.ok(p.fire(g.s))
  p.tick(10, 0)
  assert.equal(p.phase, 'late')
  assert.equal(g.research(p), false)
  p.fire(g.s)
  p.tick(3, 0)
  p.taste()
  assert.equal(p.phase, 'stirring')
  const fill = Math.round(p.heat)
  for (let i = 0; i < 3; i++) {
    p.tick(20, 2)
    p.taste()
    assert.equal(p.fire(g.s), false)
    assert.equal(g.research(p), false)
    p.stir()
  }
  assert.deepEqual(p.note(), { id: 545, station: 'drinks', fill, sides: [8] })
  p.adjust()
  assert.equal(p.steps, 0)
  assert.equal(g.research(p), false)
  const soup = new Kitchen([1])
  soup.toggle(8)
  soup.toggle(1)
  soup.fire(g.s)
  soup.tick(1, 1)
  const first = soup.heat
  soup.slow = true
  soup.tick(1, 1)
  assert.ok(soup.heat > first && soup.heat < first * 1.6)
})

test('Legacy heat records survive category changes, and new notes validate each station', () => {
  const g = shop(555)
  const ids = [129, 385, 417, 545, 513]
  for (const id of ids) assert.ok(g.research(tasting(g, id)))
  const legacy = ids.map((id) => ({ id, sides: sideChoices(id)[0], heat: zones[finishStage(id)].start }))
  legacy[4].sides = [6]
  assert.deepEqual(decode(JSON.stringify({ ...g.s, notebook: legacy })).notebook, legacy)
  assert.deepEqual(decode(JSON.stringify(g.s)), g.s)
  const [board, iron, plate, tea] = g.s.notebook
  for (const note of [
    { ...board, style: 1 },
    { ...board, station: 'dimsum' },
    { ...iron, flip: 0 },
    { ...iron, heat: 100 },
    { ...plate, style: -1 },
    { ...tea, fill: 0 },
    { ...tea, sides: [6] },
    { ...tea, station: 'invalid' },
  ])
    assert.throws(() => decode(JSON.stringify({ ...g.s, notebook: [note] })))
})
