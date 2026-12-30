import { fillOrder } from '../src/orders.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, total, charm } from '../src/game.ts'
import {
  C,
  S,
  B,
  Post,
  nextCity,
  activePairs,
  combo,
  growth,
  daily,
  canStudy,
  placeName,
  localBonus,
} from '../src/chain.ts'
import { decode } from '../src/save.ts'
import { foods, W } from '../src/data.ts'
test('A chain can grow beyond the first round of cities without replacing existing restaurants', () => {
  const g = new Game(),
    s = g.s
  s.coins = 900000
  s.totals.served = 47
  assert.equal(g.openStore(), false)
  const old = structuredClone(s.tables)
  s.totals.served = 48
  assert.ok(g.openStore())
  assert.equal(s.here, 1)
  assert.ok(s.menu.includes(B.cities[1].reward))
  assert.equal(s.tables.length, 2)
  assert.equal(s.remote.length, 1)
  assert.equal(g.openStore(), false)
  s.localServed = 5
  g.expand()
  g.purchase(3)
  assert.ok(g.theme(1))
  assert.equal(s.theme, 1)
  s.totals.served = 84
  s.localServed = 11
  assert.equal(g.openStore(), false)
  assert.ok(g.switchStore(0))
  assert.equal(s.tables.length, 2)
  assert.equal(s.theme, 0)
  assert.deepEqual(s.tables, old)
  assert.equal(g.openStore(), false)
  assert.ok(g.switchStore(1))
  assert.equal(s.tables.length, 3)
  assert.equal(s.theme, 1)
  assert.equal(s.props[0].id, 3)
  for (let n = 2; n < B.cities.length + 12; n++) {
    s.totals.served = growth(s).total
    s.localServed = 12
    assert.ok(g.openStore())
    assert.equal(s.here, n)
    assert.equal(s.remote.length, n)
  }
  const all = [...s.remote.map((b) => b.id), s.here]
  assert.equal(new Set(all.map((id) => placeName(id, s))).size, B.cities.length + 12)
  assert.deepEqual(decode(JSON.stringify(s)), s)
  s.remote[0].id = s.here
  assert.throws(() => decode(JSON.stringify(s)))
})
test('Daily dividends apply once, irrespective of shop switches', () => {
  const g = new Game(),
    s = g.s
  s.coins = 5000
  s.totals.served = 48
  s.localServed = 48
  g.openStore()
  const income = daily(s)
  assert.ok(income > 0)
  s.today.served = 11
  g.welcome()
  s.tables[0].phase = 5
  g.checkout(0)
  assert.equal(s.dividends, income)
  assert.equal(s.day, 2)
  g.switchStore(0)
  g.switchStore(1)
  assert.equal(s.dividends, income)
})
test('Guests accrue loyalty, unlock invitations, and reveal menu sets only at payment', () => {
  const g = new Game(),
    s = g.s
  g.setCombo(0)
  s.tables[0].phase = 0
  for (let t = 0; t < 3; t++) {
    g.seat(0, 1)
    const table = s.tables[0]
    assert.deepEqual(table.order, [])
    fillOrder(s, table)
    assert.equal(combo(table.order).id, 0)
    assert.ok(total(s, table) > 0)
    table.phase = 5
    g.checkout(0)
    g.act(0)
    assert.equal(s.hearts[1], t + 1)
  }
  assert.deepEqual(s.discovered, [0])
  s.queue = []
  assert.ok(g.invite(1))
  assert.equal(g.invite(1), false)
  assert.equal(s.queue[0], 1)
})
test('Pair tips require both installed decorations and the ownership bonus is permanent', () => {
  const g = new Game(),
    s = g.s
  s.coins = 1000
  g.purchase(3)
  g.purchase(5)
  s.props.pop()
  const before = total(s, s.tables[0]),
    base = charm(s)
  assert.equal(activePairs(s).length, 0)
  g.pair(0)
  assert.equal(activePairs(s).length, 1)
  assert.equal(total(s, s.tables[0]), before + 3)
  s.props.pop()
  assert.equal(charm(s), base)
  assert.equal(total(s, s.tables[0]), before)
})
test('Research, decor, scene and food pack references are reachable', () => {
  const g = new Game(),
    s = g.s
  assert.equal(canStudy(s, 31), false)
  assert.equal(g.purchase(23), false)
  assert.equal(g.theme(1), false)
  s.totals.served = 400
  s.coins = 999999
  s.localServed = 5
  g.expand()
  assert.ok(foods.every((f) => canStudy(s, f.id)))
  assert.ok(g.theme(2))
  assert.ok(g.purchase(23))
  for (const c of C.combos) assert.equal(new Set(c.groups.map((id) => foods[id * 32].type)).size, 3)
  assert.equal(C.combos.length, 48)
  assert.equal(C.pairs.length, 8)
  for (const p of C.pairs) assert.ok(p.ids.every((id) => W.decor[id]))
  assert.equal(S.themes.length, 3)
  assert.ok(B.cities.every((c) => foods[c.reward] && W.guests[c.guest]))
  assert.ok(localBonus(s, s.tables[0]) >= 0)
})

test('All three local goals pay dividends and keep their menu when a branch opens', () => {
  const g = new Game(undefined, () => 0.1),
    s = g.s
  s.coins = 35000
  s.totals.served = 60
  s.featured[3] = 512
  g.setDip([0, 1, 2])
  for (let i = 0; i < 12; i++) {
    s.tables[0].phase = 0
    g.seat(0, 0)
    g.quick(0)
    s.tables[0].phase = 5
    g.checkout(0)
  }
  assert.equal(s.locations[0].specials, 12)
  assert.equal(s.locations[0].sauces, 12)
  assert.equal(g.events.filter((e) => e.msg === Post.newCard).length, 1)
  const payout = 25 + 12 + 3 * s.props.length + 3 * 15
  g.openStore()
  assert.equal(daily(s), payout)
  assert.deepEqual(s.locations[1], { cityId: 1, specials: 0, sauces: 0 })
  s.featured[3] = 544
  g.setDip([0, 3, 5])
  g.switchStore(0)
  assert.equal(s.featured[3], 512)
  assert.deepEqual(s.counter.signature, [0, 1, 2])
  g.switchStore(1)
  assert.equal(s.featured[3], 544)
  assert.deepEqual(s.counter.signature, [0, 3, 5])
  assert.deepEqual(decode(JSON.stringify(s)), s)
  const legacy = structuredClone(s)
  delete legacy.locations
  delete legacy.remote[0].featured
  delete legacy.remote[0].signature
  const migrated = decode(JSON.stringify(legacy))
  assert.equal(migrated.locations[1].cityId, 1)
  assert.deepEqual(migrated.remote[0].signature, [])
  assert.equal(migrated.remote[0].tables.length, 2)
})
test('Adding a new city never moves a saved restaurant', () => {
  const g = new Game(),
    s = g.s
  s.coins = 300000
  s.totals.served = 3000
  for (let i = 0; i < B.cities.length + 2; i++) {
    s.localServed = 12
    g.openStore()
  }
  const names = s.locations.map((_, id) => placeName(id, s))
  const original = B.cities.length
  try {
    B.cities.push({ ...B.cities[0], id: original })
    assert.equal(nextCity(s), original)
    assert.deepEqual(
      s.locations.map((_, id) => placeName(id, s)),
      names,
    )
  } finally {
    B.cities.pop()
  }
  assert.ok(Post.cards.every((card, i) => card.text.includes(foods[B.cities[i].reward].name)))
})
test('All signature sets are reachable with a full menu, even when several sets match', () => {
  const groups = new Set()
  for (const c of C.combos) {
    const g = new Game(),
      s = g.s,
      t = s.tables[0]
    s.menu = foods.map((f) => f.id)
    s.totals.served = 500
    t.wanted = 6
    assert.ok(g.setCombo(c.id))
    assert.deepEqual(t.order, [])
    fillOrder(s, t)
    assert.equal(combo(t.order, s)?.id, c.id, c.name)
    t.phase = 5
    g.checkout(0)
    assert.deepEqual(s.discovered, [c.id])
    c.groups.forEach((id) => groups.add(id))
  }
  assert.equal(groups.size, new Set(foods.map((f) => f.group)).size)
})
