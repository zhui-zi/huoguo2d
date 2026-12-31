import test from 'node:test'
import assert from 'node:assert/strict'
import { foods } from '../src/data.ts'
import { Game } from '../src/game.ts'
import { mealChoices, mealPageSize, recentTableLimit } from '../src/mealChoices.ts'
import { fillOrder } from '../src/orders.ts'
import { decode } from '../src/save.ts'

const mains = foods.filter((f) => f.type === 1)
const ids = (rows) => rows.map((f) => f.id)
const page = ({ choices }) => choices.slice(0, mealPageSize)

test('Every unlocked category rotates without losing a recipe or rerolling on selection', () => {
  const { s } = new Game()
  s.menu = ids(foods)
  for (const type of [0, 1, 2, 3]) {
    const pool = foods.filter((f) => f.type === type)
    for (let taste = 0; taste < 6; taste++) {
      const first = mealChoices(s, pool, taste, 82, 0)
      const next = mealChoices(s, pool, taste, 82, 1)
      assert.equal(first.canRotate, true)
      for (const batch of [first, next]) {
        assert.ok(batch.choices.slice(0, 5).every((f) => f.taste === taste))
        assert.notEqual(batch.choices[5].taste, taste)
        if (type === 1) assert.equal(page(batch).filter((f) => f.taste === taste).length, 12)
      }
      assert.ok(page(first).every((f) => !page(next).includes(f)))
      assert.deepEqual(new Set(first.choices), new Set(pool))
      assert.equal(next.choices.length, pool.length)
      assert.deepEqual(new Set(next.choices), new Set(pool))
      assert.ok(new Set(first.choices.slice(0, 6).map((f) => f.group)).size >= 3)
      assert.notDeepEqual(page(first), page(mealChoices(s, pool, taste, 83, 0)))
      s.tables[0].order = ids(page(first).slice(0, 2))
      assert.deepEqual(mealChoices(s, pool, taste, 82, 0), first)
    }
  }
})

test('Scarce matches remain at the front and change order on refresh', () => {
  const { s } = new Game()
  const few = mains.filter((f) => f.taste === 0).slice(0, 3)
  const pool = mains.filter((f) => f.taste !== 0).concat(few)
  const first = page(mealChoices(s, pool, 0, 10, 0))
  const next = page(mealChoices(s, pool, 0, 10, 1))
  for (const batch of [first, next]) assert.deepEqual(new Set(batch.slice(0, 3)), new Set(few))
  assert.notEqual(first[0], next[0])
  assert.ok(next.slice(3).every((f) => !first.includes(f)))
})

test('Required and featured dishes stay first when present, even on small filtered menus', () => {
  const { s } = new Game()
  const goal = mains.at(-1),
    special = mains.at(-2)
  s.featured[1] = special.id
  s.recentOrders = [[goal.id, special.id]]
  for (let batch = 0; batch < 3; batch++) {
    const listed = mealChoices(s, mains, 0, 0, batch, goal.id)
    assert.deepEqual(listed.choices.slice(0, 2), [goal, special])
    assert.equal(new Set(listed.choices).size, mains.length)
    assert.equal(mealChoices(s, [special], 0, 0, batch, special.id).canRotate, false)
    assert.deepEqual(mealChoices(s, [], 0, 0, batch, goal.id).choices, [])
    const filtered = mains.slice(0, 14)
    const small = mealChoices(s, filtered, 0, 0, batch, goal.id)
    assert.deepEqual(new Set(small.choices), new Set(filtered))
    assert.notEqual(small.choices[0], mealChoices(s, filtered, 0, 0, batch + 1).choices[0])
  }
})

test('Recent dishes move down even with a single taste filter, and less sold dishes get more exposure', () => {
  const { s } = new Game()
  const sameTaste = mains.filter((f) => f.taste === 0)
  const served = sameTaste.slice(0, 24)
  s.recentOrders = [0, 6, 12, 18].map((i) => ids(served.slice(i, i + 6)))
  for (const pool of [mains, sameTaste, sameTaste.slice(0, 28)]) {
    const { choices } = mealChoices(s, pool, 0, 3, 0)
    assert.deepEqual(new Set(choices.slice(-24)), new Set(served))
  }
  // Taste takes priority over recency. Break a tie with the older order.
  s.recentOrders = [[0], [32], [0]]
  assert.deepEqual(ids(mealChoices(s, [foods[0], foods[32]], 1, 7, 0).choices), [0, 32])
  assert.deepEqual(ids(mealChoices(s, [foods[0], foods[32]], 2, 7, 0).choices), [32, 0])
  s.recentOrders = []
  const group = mains.filter((f) => f.group === mains[0].group)
  for (const f of group.slice(0, 16)) s.sold[f.id] = 200
  let underused = 0
  for (let seed = 0; seed < 40; seed++) {
    const first = mealChoices(s, group, -1, seed, 0).choices.slice(0, 6)
    underused += first.filter((f) => !s.sold[f.id]).length
  }
  assert.ok(underused > 180)
})

test('Only paid tables enter the four-order history and old saves start empty', () => {
  const g = new Game(),
    s = g.s
  const old = structuredClone(s)
  delete old.recentOrders
  assert.deepEqual(decode(JSON.stringify(old)).recentOrders, [])
  const expected = []
  for (let i = 0; i < 8; i++) {
    if (i) g.seat(0, i % 3)
    const t = s.tables[0]
    fillOrder(s, t)
    g.checkout(0)
    assert.deepEqual(s.recentOrders, expected)
    t.phase = 5
    g.checkout(0)
    g.act(0)
    expected.unshift([...t.order])
    expected.splice(recentTableLimit)
    assert.deepEqual(decode(JSON.stringify(s)).recentOrders, expected)
  }
  s.recentOrders.push([0])
  assert.throws(() => decode(JSON.stringify(s)))
  s.recentOrders = [[0, 0]]
  assert.throws(() => decode(JSON.stringify(s)))
  s.recentOrders = [[foods.length - 1]]
  assert.throws(() => decode(JSON.stringify(s)))
})
