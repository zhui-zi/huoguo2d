import { tasting } from './cook.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, newTable, total } from '../src/game.ts'
import { foods, W } from '../src/data.ts'
import { B, newLocation, city } from '../src/chain.ts'
import { decode } from '../src/save.ts'
import { quests, Q, taskLabel, localStoryBonus, objective, finished, nextStory } from '../src/quests.ts'
import lines from '../src/storylines.json' with { type: 'json' }

function cityGame(i) {
  const g = new Game(undefined, () => 0.18),
    s = g.s
  s.locations[0] = newLocation(i)
  s.coins = 250000
  s.localServed = 10
  s.totals.served = 500
  s.menu = foods.map((f) => f.id)
  s.bag.fill(500)
  return g
}
function host(g, id) {
  const s = g.s
  s.tables[0] = newTable()
  assert.ok(g.seat(0, id))
  assert.deepEqual(s.tables[0].order, [])
  assert.ok(g.quick(0))
  g.heat(0, 0.5)
  g.act(0)
  s.started = true
  g.tick(8.01)
  assert.equal(s.tables[0].phase, 5)
  assert.ok(g.act(0))
  g.act(0)
}
test('Every city has a complete, unique, playable story with two distinct choices per chapter', () => {
  assert.equal(lines.length, B.cities.length)
  assert.equal(new Set(quests.map((q) => q.title)).size, quests.length)
  assert.equal(new Set(lines.flat().map((q) => q.body)).size, lines.length * 8)
  for (const [i, q] of quests.entries()) {
    assert.equal(q.steps.length, 8)
    for (const [n, pair] of q.steps.entries()) {
      const page = lines[i][n]
      assert.equal(pair.length, 2)
      assert.equal(page.choices.length, 2)
      assert.equal(page.carry.length, 2)
      assert.ok(page.body.length >= 45)
      if (n > 0) assert.ok(page.carry.every((t) => t.length > 0))
      assert.notEqual(pair[0].kind + pair[0].goal, pair[1].kind + pair[1].goal)
      for (const [j, t] of pair.entries()) {
        assert.ok(page.choices[j].end.length >= 20)
        assert.ok(Q.targets[t.kind])
        assert.ok(!/undefined|[{}<>]/.test(taskLabel(i, t)))
      }
    }
    for (const choice of [0, 1]) {
      const g = cityGame(i)
      const guest = B.cities[i].guest
      assert.equal(g.begin(i, 0), false)
      host(g, guest)
      assert.equal(nextStory(g.s), i)
      assert.equal(localStoryBonus(g.s), 0)
      for (let n = 0; n < q.steps.length; n++) {
        assert.equal(g.begin(i, choice), true)
        const t = objective(g.s, i)
        assert.equal(g.finish(i), false)
        const info = [W.guests[i].city, n, t.kind, t.goal, choice].join(' ')
        const a = g.s.arcs[i]
        if (t.kind === 'prop') {
          g.purchase(t.goal)
          g.place(t.goal)
        } else if (t.kind === 'cat') {
          g.cat(10)
          g.cat(90100)
        } else if (t.kind === 'delivery') {
          assert.ok(g.deliver(g.request().suggestions))
        } else if (t.kind === 'crop') {
          g.plant(0, t.goal, 10)
          g.harvest(0, 90100)
        } else host(g, guest)
        assert.equal(a.done, true, info)
        g.s = decode(JSON.stringify(g.s))
        assert.equal(g.begin(i, choice), false)
        assert.ok(g.finish(i))
        assert.ok(!g.finish(i))
        assert.equal(g.s.arcs[i].answers.length, n + 1)
      }
      assert.ok(finished(g.s, i))
      assert.equal(
        g.s.arcs[i].answers.every((v) => v === choice),
        true,
      )
      assert.equal(g.begin(i, 0), false)
      assert.equal(localStoryBonus(g.s), 12)
      assert.deepEqual(decode(JSON.stringify(g.s)), g.s)
    }
  }
})
test('An unrelated diner, wrong location, or unpinned errand cannot satisfy a local request', () => {
  const g = cityGame(0),
    s = g.s
  host(g, 0)
  g.begin(0, 0)
  host(g, 1)
  assert.ok(!s.arcs[0].done)
  s.pinned = -1
  host(g, 0)
  assert.ok(!s.arcs[0].done)
  g.begin(0, 1)
  assert.ok(g.openStore())
  assert.equal(city(s.here, s).id, 1)
  host(g, 0)
  assert.ok(!s.arcs[0].done)
  assert.ok(g.switchStore(0))
  host(g, 0)
  assert.ok(s.arcs[0].done)
  assert.ok(g.finish(0))
  assert.deepEqual(s.arcs[0].answers, [1])
})
test('The opening chapter is available after one table and supports a manual order', () => {
  const g = new Game(),
    s = g.s
  for (let j = 0; j < 2; j++) {
    if (j) {
      assert.ok(g.inviteLocal(0))
      assert.ok(g.welcome())
    }
    for (const id of [32, 128, 256]) assert.ok(g.choose(0, id))
    assert.ok(g.act(0))
    g.heat(0, 0.5)
    g.act(0)
    s.started = true
    g.tick(8)
    assert.equal(s.arcs[0].done, false)
    assert.ok(total(s, s.tables[0]) > 0)
    g.act(0)
    g.act(0)
    if (!j) assert.ok(g.begin(0, 0))
  }
  assert.ok(g.finish(0))
  assert.equal(g.begin(0, 1), false)
  s.totals.served = 6
  assert.equal(g.begin(0, 1), true)
})

test('A pending research task leaves the cook free to serve other orders', () => {
  const g = new Game(),
    s = g.s
  s.totals.served = 180
  s.localServed = 24
  const step = quests[0].steps.findIndex((pair) =>
    pair.every((t) => t.kind === 'food' && !s.menu.includes(t.goal)),
  )
  assert.ok(step >= 0)
  const a = s.arcs[0]
  a.seen = true
  a.answers = Array(step).fill(0)
  assert.ok(g.begin(0, 0))
  const goal = objective(s, 0).goal
  assert.equal(g.quick(0), false)
  assert.equal(g.act(0, true), true)
  assert.equal(s.tables[0].order.includes(goal), false)
  assert.equal(s.tables[0].phase, 2)
  assert.ok(!a.done)
  s.coins = 1000
  assert.ok(g.research(tasting(g, goal)))
  host(g, B.cities[0].guest)
  assert.ok(a.done)
})

test('A twelve-city save retains its repeated locations and active orders when content grows', () => {
  const g = new Game(),
    s = g.s
  s.coins = 300000
  s.totals.served = 1000
  s.localServed = 4
  s.patrons[0] = 1
  for (let n = 1; n < 12; n++) {
    s.localServed = 12
    assert.ok(g.openStore())
  }
  for (let n = 12; n < 15; n++) {
    const b = structuredClone(s.remote[0])
    b.id = n
    s.remote.push(b)
    s.locations.push(newLocation(n % 12))
  }
  const first = s.remote[0].tables[0]
  first.phase = 3
  first.order = [32, 128, 256]
  first.guest = 0
  s.sold.length = 640
  s.sold[128] = 14
  s.patrons.length = 12
  s.hearts.length = 12
  s.choices.length = 24
  delete s.pinned
  delete s.arcs
  const loaded = decode(JSON.stringify(s))
  assert.deepEqual(loaded.locations, s.locations)
  assert.deepEqual(loaded.remote[0].tables[0], first)
  assert.equal(loaded.sold.length, foods.length)
  assert.equal(loaded.sold[128], 14)
  assert.equal(loaded.arcs[0].seen, true)
  assert.equal(loaded.arcs.length, quests.length)
  assert.equal(loaded.pinned, -1)
  const next = new Game(loaded)
  loaded.localServed = 15
  assert.ok(next.openStore())
  assert.equal(loaded.locations.at(-1).cityId, 12)
})
