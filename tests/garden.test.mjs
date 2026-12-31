import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { Game } from '../src/game.ts'
import { crops, growth, plotAction } from '../src/garden.ts'
import { gardenLayout } from '../src/gardenLayout.ts'
import { decode } from '../src/save.ts'

test('Garden backgrounds match their cameras and every plant and tool tile has visible art', async () => {
  for (const [key, w, h] of [
    ['wide', 1672, 941],
    ['tall', 941, 1672],
    ['square', 1254, 1254],
  ]) {
    const meta = await sharp('public/art/garden/' + key + '.webp').metadata()
    assert.deepEqual([meta.width, meta.height], [w, h])
  }
  for (const [key, n] of [
    ['garden/crops', 3],
    ['garden/tools', 2],
    ['insight', 1],
  ]) {
    const { data, info } = await sharp('public/art/' + key + '.webp')
      .extractChannel('alpha')
      .raw()
      .toBuffer({ resolveWithObject: true })
    const counts = new Array(n * n).fill(0)
    for (let i = 0; i < data.length; i++)
      if (data[i] > 150) {
        const column = Math.floor(((i % info.width) * n) / info.width)
        const row = Math.floor((Math.floor(i / info.width) * n) / info.height)
        counts[row * n + column]++
      }
    const area = (info.width * info.height) / (n * n)
    assert.ok(
      counts.every((count) => count > area * 0.1 && count < area * 0.94),
      key,
    )
  }
})

test('All save versions keep the same crops, deadlines, watering and ingredient yields', () => {
  const planted = 1700000000000
  const game = new Game()
  for (const crop of [0, 1, 2]) game.plant(crop, crop, planted)
  assert.ok(game.s.plots.every((p) => p.crop === -1))
  game.s.totals.served = 6
  for (const crop of [0, 1, 2]) game.plant(crop, crop, planted)
  game.water(0, planted)
  game.water(0, planted + 500)
  game.water(2, planted + 10000)
  assert.deepEqual(
    game.s.plots.map((p) => p.until),
    [planted + 20000, planted + 60000, planted + 70000, 0],
  )
  for (const version of [1, 2, 3]) {
    const state = decode(JSON.stringify({ ...game.s, version }))
    assert.deepEqual(state.plots, game.s.plots)
    const g = new Game(state, () => 0)
    assert.deepEqual(
      state.plots.map((p) => plotAction(p, planted + 60000)),
      ['harvest', 'harvest', 'water', 'plant'],
    )
    const before = [...state.bag]
    for (const i of [0, 1, 2]) {
      const deadline = state.plots[i].until
      assert.ok(growth(state.plots[i], deadline - 1) < 1)
      g.harvest(i, deadline - 1)
      assert.equal(state.plots[i].crop, i)
      g.plant(i, 0, deadline)
      assert.equal(growth(state.plots[i], deadline), 1)
      g.harvest(i, deadline)
      g.harvest(i, deadline + 1)
      assert.equal(growth(state.plots[i], deadline + 1), 0)
    }
    assert.equal(state.harvests, 3)
    assert.deepEqual(
      [0, 1, 12, 6].map((id) => state.bag[id] - before[id]),
      [10, 7, 9, 12],
    )
    assert.equal(state.coins, game.s.coins)
    assert.deepEqual(decode(JSON.stringify(state)).plots, state.plots)
  }
})

test('Garden cameras keep every plant rooted inside its own bed', () => {
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1366, 768],
    [768, 1024],
    [1024, 768],
    [1920, 810],
  ]) {
    const { beds } = gardenLayout(w, h)
    assert.equal(beds.length, 4)
    assert.ok(beds[0].bottom < beds[2].top)
    assert.ok(beds[2].nearRight < beds[3].nearLeft)
    for (const bed of beds) {
      assert.ok(bed.top > 0 && bed.bottom < h && bed.nearLeft > 0 && bed.nearRight < w)
      for (const [id, sites] of bed.sites.entries()) {
        assert.equal(sites.length, crops[id].amount)
        for (const { x, y, size } of sites) {
          const v = (y - bed.top) / (bed.bottom - bed.top)
          assert.ok(v > 0 && v < 1 && size > 0)
          assert.ok(x > bed.left * (1 - v) + bed.nearLeft * v)
          assert.ok(x < bed.right * (1 - v) + bed.nearRight * v)
        }
      }
    }
  }
})
