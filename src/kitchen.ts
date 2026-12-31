import { canStudy } from './chain.ts'
import { foods } from './data.ts'
import type { State } from './game.ts'
import {
  bodyTarget,
  finishStage,
  inBand,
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
export function discover(s: State, parts: number[]) {
  const [main, ...sides] = parts
  const choices = [-1, -1, -1]
  const levels = new Set<number>()
  const known = new Set(s.menu)
  const scores = [-1, -1, -1]
  const body = richness(sides)
  for (const f of byMain.get(main) ?? []) {
    if (known.has(f.id) || !canStudy(s, f.id)) continue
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

type Phase = 'mix' | 'cooking' | 'held' | 'early' | 'late' | 'tasted' | 'saved'
export class Kitchen {
  ids: number[]
  cursor = 0
  parts: number[] = []
  phase: Phase = 'mix'
  heat = 0
  choices: number[] = []
  result = -1
  constructor(ids: number[] = []) {
    this.ids = ids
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
    if (this.free) return discover(s, this.parts)
    const id = this.target
    const choices = [-1, -1, -1]
    if (this.parts[0] === trial(id).ingredient && this.body === bodyTarget(id)) choices[finishStage(id)] = id
    return { choices, levels: [bodyTarget(id)] }
  }
  toggle(i: number) {
    if (this.phase !== 'mix' || !pantry.includes(i)) return false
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
  }
  fire(s: State) {
    if (this.phase === 'mix') {
      this.choices = this.options(s).choices
      if (!this.choices.some((id) => id >= 0)) return false
    } else if (this.phase === 'late') this.heat = 0
    else if (this.phase !== 'held' && this.phase !== 'early') return false
    this.phase = 'cooking'
    return true
  }
  tick(seconds: number, pace: number) {
    if (!this.moving) return
    const thermalMass = 1 + (this.body - 2) * 0.07 + (this.parts.length - 2) * 0.08
    this.heat = Math.min(100, this.heat + (seconds * [18, 22, 26][pace]) / thermalMass)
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
    this.result = this.choices[stage]
    this.phase = 'tasted'
  }
  note(): RecipeNote | undefined {
    if (this.phase !== 'tasted' || this.result < 0 || this.parts[0] !== trial(this.result)?.ingredient) return
    const note = { id: this.result, sides: this.sides, heat: Math.round(this.heat) }
    if (validNote(note) && (this.free || note.id === this.target)) return note
  }
  advance() {
    if (this.phase !== 'saved' || !(this.next || this.free)) return
    if (this.next) this.cursor++
    this.phase = 'mix'
    this.adjust(true)
  }
}
