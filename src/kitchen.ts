import { canStudy } from './chain.ts'
import { foods } from './data.ts'
import type { State } from './game.ts'
import {
  bodyTarget,
  finishStage,
  inBand,
  drinkPantry,
  ingredientsFor,
  stationFor,
  pantry,
  richness,
  shortage,
  trial,
  validNote,
  zones,
  type RecipeNote,
} from './research.ts'

// Ties in free cooking favor a flavor contributed by the chosen sides.
const flavor = [
  [0, 5],
  [3, 0],
  [],
  [],
  [],
  [],
  [0, 2],
  [5, 3],
  [1, 0],
  [3, 5],
  [2, 4],
  [4, 3],
  [0, 3],
  [4, 2],
]
const byMain = new Map(pantry.map((i) => [i, foods.filter((f) => !f.starter && f.ingredient === i)]))
export function discover(s: State, parts: number[], type = 0) {
  const [main, ...sides] = parts
  const choices = [-1, -1, -1]
  const levels = new Set<number>()
  const known = new Set(s.menu)
  const scores = [-1, -1, -1]
  const body = richness(sides)
  for (const f of byMain.get(main) ?? []) {
    if (
      f.type !== type ||
      known.has(f.id) ||
      !canStudy(s, f.id) ||
      !sides.every((i) => ingredientsFor(f.id).includes(i))
    )
      continue
    const target = bodyTarget(f.id)
    levels.add(target)
    if (target !== body) continue
    const stage = finishStage(f.id)
    const affinity = sides.reduce(
      (n, i) => n + (flavor[i][0] === f.taste ? 2 : Number(flavor[i].includes(f.taste))),
      0,
    )
    const score = affinity + (shortage(s, f.id, undefined, sides) ? 0 : 8)
    if (score > scores[stage]) {
      scores[stage] = score
      choices[stage] = f.id
    }
  }
  return { choices, levels: Array.from(levels).sort() }
}

type Phase =
  'cutting' | 'plating' | 'stirring' | 'mix' | 'cooking' | 'held' | 'early' | 'late' | 'tasted' | 'saved'
export class Kitchen {
  ids: number[]
  cursor = 0
  parts: number[] = []
  phase: Phase = 'mix'
  heat = 0
  choices: number[] = []
  result = -1
  private freeType: number
  style = -1
  steps = 0
  outOfOrder = false
  slow = false
  flip = 0
  constructor(ids: number[] = [], type = 0) {
    this.ids = ids
    this.freeType = type
  }
  get type() {
    return this.free ? this.freeType : foods[this.target].type
  }
  get station() {
    return stationFor(this.type, this.free ? this.parts[0] : trial(this.target).ingredient)
  }
  get tray() {
    return this.free ? (this.type === 3 ? drinkPantry : pantry) : ingredientsFor(this.target)
  }
  canStart(i: number) {
    return this.free ? byMain.get(i)?.some((f) => f.type === this.type) : i === trial(this.target).ingredient
  }
  get shaping() {
    return this.phase === 'cutting' || this.phase === 'plating'
  }
  get stepCount() {
    return this.station === 'board' ? 4 - this.style : 3
  }
  get methodReady() {
    return this.style >= 0 && this.choices[this.style] >= 0
  }
  get target() {
    return this.ids[this.cursor] ?? -1
  }
  get free() {
    return !this.ids.length
  }
  get sides() {
    return this.parts.slice(1)
  }
  get body() {
    return richness(this.sides)
  }
  get moving() {
    return this.phase === 'cooking'
  }
  get tasted() {
    return this.phase === 'tasted' || this.phase === 'saved'
  }
  get next() {
    return this.cursor + 1 < this.ids.length
  }
  get stage() {
    return this.choices.findIndex((id, i) => id >= 0 && inBand(i, Math.round(this.heat)))
  }
  options(s: State) {
    if (this.free) return discover(s, this.parts, this.type)
    const id = this.target
    const choices = [-1, -1, -1]
    if (this.parts[0] === trial(id).ingredient && this.body === bodyTarget(id)) choices[finishStage(id)] = id
    return { choices, levels: [bodyTarget(id)] }
  }
  toggle(i: number) {
    if (this.phase !== 'mix' || !this.tray.includes(i)) return false
    if (this.parts.includes(i)) this.parts.splice(this.parts.indexOf(i), 1)
    else if (this.parts.length < 3) this.parts.push(i)
    else return false
    return true
  }
  adjust(clear = false) {
    if (this.phase === 'saved') return
    if (clear) this.parts = []
    this.phase = 'mix'
    this.heat = 0
    this.choices = []
    this.result = -1
    this.style = -1
    this.steps = this.flip = 0
    this.outOfOrder = this.slow = false
  }
  selectStyle(index: number) {
    if (!this.shaping || !Number.isInteger(index) || index < 0 || index > 2 || this.style === index) return
    this.style = index
    this.steps = 0
    this.outOfOrder = false
  }
  step(index: number) {
    if (!this.shaping || !this.methodReady) return
    this.outOfOrder = index !== this.steps
    if (this.outOfOrder) return
    if (++this.steps === this.stepCount) this.complete(this.style)
  }
  stir() {
    if (this.phase === 'stirring' && ++this.steps === this.stepCount) this.complete(this.stage)
  }
  private complete(stage: number) {
    this.result = this.choices[stage]
    this.phase = 'tasted'
  }
  fire(s: State) {
    if (this.phase === 'mix') {
      this.choices = this.options(s).choices
      if (!this.choices.some((id) => id >= 0)) return false
      if (this.station === 'board' || this.station === 'dimsum') {
        this.phase = this.station === 'board' ? 'cutting' : 'plating'
        return true
      }
    } else if (this.phase === 'late') {
      this.heat = this.flip = 0
      this.choices = this.options(s).choices
    } else if (this.phase !== 'held' && this.phase !== 'early') return false
    this.phase = 'cooking'
    return true
  }
  tick(seconds: number, pace: number) {
    if (!this.moving) return
    const thermalMass = 1 + (this.body - 2) * 0.07 + (this.parts.length - 2) * 0.08
    let speed = 1
    if (this.station === 'stove' && this.slow) speed = 0.46
    if (this.station === 'drinks') speed = 0.86
    if (this.station === 'griddle') speed = this.flip ? 0.96 : 0.86
    this.heat = Math.min(100, this.heat + (seconds * [18, 22, 26][pace] * speed) / thermalMass)
    if (this.heat === 100) this.phase = 'late'
  }
  hold() {
    if (this.moving) this.phase = 'held'
  }
  taste() {
    if (!this.moving && this.phase !== 'held') return
    const stage = this.stage
    if (stage < 0) {
      this.phase = this.choices.some((id, i) => id >= 0 && this.heat < zones[i].start) ? 'early' : 'late'
      return
    }
    if (this.station === 'griddle' && !this.flip) {
      this.flip = Math.round(this.heat)
      this.heat = 0
      this.choices = this.choices.map((id, i) => (i === stage ? id : -1))
      this.phase = 'cooking'
    } else if (this.station === 'drinks') {
      this.choices = this.choices.map((id, i) => (i === stage ? id : -1))
      this.phase = 'stirring'
    } else this.complete(stage)
  }
  note(): RecipeNote | undefined {
    if (this.phase !== 'tasted' || this.result < 0 || this.parts[0] !== trial(this.result)?.ingredient) return
    if (this.free ? foods[this.result].type !== this.type : this.result !== this.target) return
    if (
      (this.station === 'board' || this.station === 'dimsum' || this.station === 'drinks') &&
      this.steps !== this.stepCount
    )
      return
    const note = this.record()
    if (validNote(note)) return note
  }
  record(): RecipeNote {
    const base = { id: this.result, sides: this.sides }
    const station = this.station
    const heat = Math.round(this.heat)
    switch (station) {
      case 'stove':
        return { ...base, heat }
      case 'board':
      case 'dimsum':
        return { ...base, station, style: this.style }
      case 'griddle':
        return { ...base, station, heat, flip: this.flip }
      case 'drinks':
        return { ...base, station, fill: heat }
    }
  }
  advance() {
    if (this.phase !== 'saved' || !(this.next || this.free)) return
    if (this.next) this.cursor++
    this.phase = 'mix'
    this.adjust(true)
  }
}
