import { tasting } from './cook.mjs'
import { fillOrder, validOrder, mainLimit } from '../src/orders.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import sharp from 'sharp'
import {
  Game,
  initial,
  level,
  total,
  price,
  needs,
  charm,
  progress,
  target,
  hireAt,
  pending,
} from '../src/game.ts'
import { decode } from '../src/save.ts'
import { foods, W, groups, missions, items, guestTaste, unitCosts } from '../src/data.ts'

const fresh = () => new Game(undefined, () => 0.23)
function run(g, n, dt = 0.25) {
  for (let t = 0; t < n; t += dt) g.tick(dt)
}
test('Content is append-only, complete and unique', async () => {
  assert.deepEqual(
    [0, 1, 2, 3].map((k) => foods.filter((f) => f.type === k).length),
    [320, 1088, 320, 320],
  )
  for (const list of [foods, groups, W.guests, W.decor, W.staff, missions]) {
    assert.ok(list.every((f, i) => f.id === i))
    assert.equal(new Set(list.map((f) => f.name)).size, list.length)
  }
  assert.equal(new Set(foods.map((f) => f.atlas + ':' + f.tile)).size, foods.length)
  assert.equal(new Set(foods.map((f) => f.desc)).size, foods.length)
  for (const f of foods) {
    assert.ok(items[f.ingredient] && unitCosts[f.ingredient] > 0)
    assert.ok(Number.isInteger(f.taste) && f.taste >= 0 && f.taste < 6)
    assert.ok(f.tile < 32 && f.tile >= 0)
  }
  for (const a of new Set(foods.map((f) => f.atlas))) {
    const { data, info } = await sharp('public/art/food' + a + '.webp')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    assert.equal(info.width, info.height * 2)
    const counts = Array(32).fill(0)
    for (let i = 0; i < data.length / 4; i++)
      if (data[i * 4 + 3] > 180)
        counts[
          Math.floor(((i % info.width) * 8) / info.width) +
            Math.floor((i / (info.width * info.height)) * 4) * 8
        ]++
    assert.ok(
      counts.every((c) => c > 1300),
      'Empty atlas slot ' + a,
    )
  }
  for (const [i, g] of W.guests.entries()) {
    assert.equal(g.parts.length, 2)
    assert.ok(g.gift)
    if (i < 12 || g.source) assert.ok(g.source.startsWith('https://'))
    for (const p of g.parts) {
      assert.equal(p.ends.length, 2)
      assert.equal(p.choices.length, 2)
      assert.equal(p.text.length, 3)
    }
    for (const art of ['sit' + i, 'eat' + i, 'actors' + (i + 4), 'gifts' + (i + 4)])
      assert.ok(fs.existsSync('public/art/' + art + '.webp'))
  }
  assert.ok(progress(initial()).every(Number.isFinite))
})
test('Welcome, cook, perfect heat, serve, collect once, clean', () => {
  const g = fresh(),
    s = g.s,
    t = s.tables[0]
  assert.equal(s.tables.length, 2)
  assert.equal(s.tables[1].guest, -1)
  assert.deepEqual(t.order, [])
  assert.ok(!g.act(0))
  assert.ok(!g.quick(0))
  s.queue.push(1)
  assert.equal(g.welcome(), true)
  assert.equal(s.queue.length, 0)
  g.choose(0, 128)
  g.choose(0, 32)
  assert.ok(!g.act(0))
  assert.deepEqual(t.order, [32, 128])
  assert.deepEqual(decode(JSON.stringify(s)).tables[0].order, t.order)
  g.choose(0, 256)
  assert.ok(!g.choose(0, 320))
  const need = needs(s, t)
  const bag = [...s.bag]
  const bill = total(s, t)
  assert.ok(g.act(0))
  assert.ok(!g.act(0))
  for (const [i, n] of need.list.entries()) assert.equal(s.bag[i], bag[i] - n)
  g.heat(0, 0.5)
  assert.equal(total(s, t), bill + 15)
  g.act(0)
  s.started = true
  run(g, 8)
  assert.equal(t.phase, 5)
  const cash = s.coins
  g.act(0)
  g.checkout(0)
  assert.equal(s.coins, cash + bill + 15)
  assert.equal(s.totals.served, 1)
  assert.equal(s.totals.perfect, 1)
  assert.equal(s.sold[t.order[0]], 1)
  assert.deepEqual(pending(s), [0])
  g.act(0)
  assert.equal(s.tables[0].phase, 0)
})
test('The three pacing modes give infinite, 75 and 50 seconds of patience', () => {
  for (const [i, n] of [1800, 75, 50].entries()) {
    const g = fresh()
    g.s.pace = i
    g.s.started = true
    run(g, n - 0.25)
    assert.equal(g.s.tables[0].phase, 1)
    run(g, 0.25)
    assert.equal(g.s.tables[0].phase, i ? 6 : 1)
  }
})
test('No charge for failed cooking, no negative stock or repeated card spending', () => {
  const g = fresh(),
    s = g.s
  fillOrder(s, s.tables[0])
  s.bag.fill(0)
  s.coins = 0
  s.autoBuy = true
  assert.equal(g.act(0), false)
  assert.equal(s.coins, 0)
  s.coins = 200
  s.autoBuy = false
  assert.equal(g.act(0), false)
  s.autoBuy = true
  const { cost } = needs(s, s.tables[0])
  assert.ok(g.act(0))
  assert.equal(s.coins, 200 - cost)
  s.totals.served = 3
  s.bag[2] = 1
  assert.equal(g.research(tasting(g, 1)), false)
  assert.equal(s.bag[2], 1)
  s.bag[foods[1].ingredient] = 2
  s.bag[1] = 1
  assert.ok(g.research(tasting(g, 1, undefined, [1])))
  assert.equal(s.bag[1], 0)
  assert.equal(s.bag[2], 0)
  assert.ok(s.menu.includes(1) && !s.menu.includes(2))
  assert.equal(s.menu.length, 11)
})
test('Employee milestones, training, slacking and supervision', () => {
  for (const [i, n] of hireAt.entries()) {
    const g = fresh(),
      s = g.s
    s.coins = 5000
    s.totals.served = n - 1
    g.hire(i)
    assert.equal(s.crew[i].level, 0)
    s.totals.served++
    g.hire(i)
    assert.equal(s.crew[i].level, 1)
    g.train(i)
    assert.equal(s.crew[i].level, 2)
    assert.equal(s.bag[3], 2)
    s.crew[i].lazy = 12
    g.wake(i)
    assert.equal(s.crew[i].lazy, 0)
  }
})
test('Garden watering, offline harvest, cat timer, story choices and item reuse', () => {
  const g = fresh(),
    s = g.s
  g.plant(0, 0, 0)
  assert.equal(s.plots[0].crop, -1)
  s.totals.served = 6
  g.plant(0, 0, 0)
  g.water(0, 10)
  g.water(0, 12)
  assert.equal(s.plots[0].until, 20000)
  g.harvest(0, 19999)
  assert.equal(s.harvests, 0)
  g.harvest(0, 20000)
  g.harvest(0, 30000)
  assert.equal(s.harvests, 1)
  g.cat(0)
  const bags = s.bag[5]
  g.cat(500)
  assert.equal(s.bag[5], bags)
  g.cat(90000)
  assert.equal(s.bag[5], bags + 2)
  s.patrons[0] = 3
  assert.deepEqual(pending(s), [0, 1])
  const n = s.bag[2]
  g.collectStory(0, 0)
  g.collectStory(0, 0)
  assert.equal(s.bag[2], n + 3)
  assert.deepEqual(pending(s), [1])
})
test('Decor stats persist after stowing, changing tables and reloading', () => {
  const g = fresh(),
    s = g.s
  s.coins = 800
  const old = charm(s)
  g.purchase(5)
  assert.deepEqual(s.props.at(-1), { id: 5 })
  const cash = s.coins
  g.purchase(5)
  assert.equal(s.coins, cash)
  s.props.pop()
  assert.ok(charm(s) > old)
  assert.deepEqual(decode(JSON.stringify(s)), s)
})
test('All commissions have attainable targets with no double claims', () => {
  const g = fresh(),
    s = g.s
  s.menu = foods.map((f) => f.id)
  s.coins = 9999
  for (let n = 18; n < 140; n++) {
    s.totals.served = n
    const r = g.request()
    assert.equal(g.deliver(r.suggestions), true)
    assert.equal(g.deliver(r.suggestions), false)
    if (n < 48) assert.equal(s.feasts, 0)
  }
  assert.ok(s.feasts > 25)
})
test('A historical save keeps collections when content is appended and rejects bad data', () => {
  const s = fresh().s
  s.version = 1
  s.sold.length = 400
  s.patrons.length = 7
  s.choices.length = 14
  s.sold[1] = 30
  s.choices[0] = 1
  s.patrons[0] = 2
  const loaded = decode(JSON.stringify(s))
  assert.equal(loaded.version, 3)
  assert.equal(loaded.sold.length, foods.length)
  assert.equal(loaded.choices.length, W.guests.length * 2)
  assert.equal(loaded.sold[1], 30)
  assert.equal(loaded.patrons[0], 2)
  assert.equal(loaded.choices[0], 1)
  assert.equal(loaded.choices.at(-1), -1)
  for (const patch of [
    { version: 4 },
    { coins: -1 },
    { menu: [2] },
    { tables: [] },
    { crew: [] },
    { slots: [3, 3] },
  ])
    assert.throws(() => decode(JSON.stringify({ ...s, ...patch })))
})
test('120-table progression and a further hour of unmanned service in each mode', () => {
  for (const pace of [0, 1, 2]) {
    const g = fresh(),
      s = g.s
    s.pace = pace
    s.started = true
    const milestones = []
    let clicks = 0,
      seconds = 0
    for (; seconds < 4000 && s.totals.served < 120; seconds++) {
      for (const [j, n] of hireAt.entries())
        if (s.totals.served >= n && !s.crew[j].level) {
          g.hire(j)
          milestones.push([j, s.totals.served, seconds])
        }
      if (s.queue.length && !s.crew[0].level && s.tables.some((t) => !t.phase)) {
        g.welcome()
        clicks++
      }
      for (const [i, t] of s.tables.entries()) {
        if (t.phase === 1 && s.totals.served >= 18) {
          g.quick(i)
          clicks++
          continue
        }
        if (t.phase === 1) fillOrder(s, t)
        if (
          (t.phase === 6 && !s.crew[3].level) ||
          ([3, 5].includes(t.phase) && !s.crew[2].level) ||
          t.phase === 1
        ) {
          g.act(i)
          clicks++
        }
      }
      run(g, 1)
      g.events = []
    }
    assert.ok(s.totals.served >= 120)
    g.hire(1)
    assert.ok(s.crew.every((c) => c.level))
    assert.equal(s.totals.lost, 0)
    const start = s.coins
    run(g, 3600)
    console.log({
      pace,
      clicks,
      seconds,
      milestones,
      unattended: s.totals.served - 120,
      lost: s.totals.lost,
      profit: s.coins - start,
    })
    assert.ok(s.totals.served > 270 && s.coins > start)
    assert.equal(s.day, Math.floor(s.totals.served / 12) + 1)
    assert.ok(s.bag.every((v) => v >= 0))
    assert.deepEqual(decode(JSON.stringify(s)), s)
    assert.ok(g.events.some((e) => e.type === 'lazy'))
  }
})
test('Empty orders stay blank until chosen, even with a signature on the menu', () => {
  const g = fresh(),
    s = g.s
  s.totals.served = 120
  s.menu = foods.map((f) => f.id)
  s.featured = [32, 160, 384, 544]
  for (const n of [0, 5, 16, 36, 72]) {
    s.totals.served = n
    for (let j = 0; j < 12; j++) {
      s.tables[0].phase = 0
      g.seat(0, j)
      const t = s.tables[0]
      assert.equal(t.order.length, 0)
      assert.ok(t.wanted >= 2 && t.wanted <= mainLimit(n))
      g.choose(0, 0)
      g.choose(0, 256)
      fillOrder(s, t)
      assert.equal(t.order[0], 0)
      assert.ok(t.order.includes(256))
      assert.equal(t.order.length, t.wanted + 3)
      assert.ok(validOrder(t.order, t.wanted, true))
      assert.equal(g.act(0), true)
      t.phase = 5
      g.checkout(0)
      assert.ok(t.order.every((id) => s.sold[id] > 0))
      s.totals.served = n
    }
  }
})
test('A legacy order ready for service stays intact, unconfirmed defaults are removed', () => {
  const s = fresh().s
  s.version = 2
  for (const [i, t] of s.tables.entries()) {
    t.order = [32, 128, 384, 512]
    t.phase = i ? 3 : 1
    t.guest = i
    delete t.wanted
  }
  const converted = decode(JSON.stringify(s))
  assert.deepEqual(converted.tables[0].order, [])
  assert.deepEqual(converted.tables[1].order, s.tables[1].order)
  assert.equal(converted.tables[1].wanted, 1)
  assert.deepEqual(decode(JSON.stringify(converted)), converted)
})
