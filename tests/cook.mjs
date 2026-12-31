import assert from 'node:assert/strict'
import { Kitchen } from '../src/kitchen.ts'
import { finishStage, sideChoices, trial, zones } from '../src/research.ts'

export function tasting(g, id, pot = new Kitchen([id]), sides = sideChoices(id)[0]) {
  assert.ok(pot.toggle(trial(id).ingredient))
  for (const i of sides) assert.ok(pot.toggle(i))
  assert.ok(pot.fire(g.s))
  if (pot.shaping) {
    pot.selectStyle(finishStage(id))
    for (let i = 0; i < pot.stepCount; i++) pot.step(i)
  } else {
    const band = zones[finishStage(id)]
    for (let face = 0; face < (pot.station === 'griddle' ? 2 : 1); face++) {
      for (let i = 0; i < 1000 && pot.heat < (band.start + band.end) / 2; i++) pot.tick(0.01, 0)
      pot.taste()
    }
    if (pot.station === 'drinks') for (let i = 0; i < 3; i++) pot.stir()
  }
  assert.equal(pot.phase, 'tasted')
  return pot
}
