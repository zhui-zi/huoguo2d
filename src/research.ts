import { canStudy, required } from './chain.ts'
import { foods, items, L } from './data.ts'
import type { State } from './game.ts'
import text from './research.json' with { type: 'json' }
import kitchen from './kitchen.json' with { type: 'json' }

export const insightRates = { table: 2, perfect: 1, harvest: 1, delivery: 3 }

// Lifetime totals credit old saves without charging for previously learned or gifted recipes.
export function insight(s: Pick<State, 'totals' | 'harvests' | 'deliveries' | 'insightSpent'>) {
  return (
    s.totals.served * insightRates.table +
    s.totals.perfect * insightRates.perfect +
    s.harvests * insightRates.harvest +
    s.deliveries * insightRates.delivery -
    s.insightSpent
  )
}

const trials = foods.map((f) => {
  const tables = required(f.id)
  const tier = tables < 24 ? 0 : tables < 84 ? 1 : tables < 180 ? 2 : 3
  return {
    coins: [48, 38, 32, 26][f.type] + [0, 20, 48, 80][tier],
    insight: 2 + tier,
    scrolls: [1, 1, 2, 3][tier],
    ingredient: f.ingredient,
    amount: 2 + tier,
  }
})

export const trial = (id: number) => trials[id]
export const researchCost = (id: number) => trials[id].coins
export const pantry = [0, 1, 6, 7, 8, 9, 10, 11, 12, 13]
export const drinkPantry = [10, 13, 11, 0, 8, 9, 12]
export const stations = ['stove', 'board', 'griddle', 'dimsum', 'drinks'] as const
export type Station = (typeof stations)[number]
export function stationFor(type: number, main?: number): Station {
  if (type === 1) return 'board'
  if (type === 2) return main === undefined || main === 1 ? 'griddle' : 'dimsum'
  if (type === 3) return 'drinks'
  return 'stove'
}
export function recipeStation(id: number) {
  const { type, ingredient } = foods[id]
  return stationFor(type, ingredient)
}
export function ingredientsFor(id: number) {
  const f = foods[id]
  return f.type === 3 || f.group === 15 || f.group === 57 ? drinkPantry : pantry
}
export const strength = [1, 3, 0, 0, 0, 0, 2, 2, 2, 2, 1, 3, 3, 1]
export const richness = (sides: number[]) => sides.reduce((sum, i) => sum + strength[i], 0)
export const bodyTarget = (id: number) => {
  const { amount } = trial(id)
  const rich = [1, 3].includes(foods[id].taste)
  const concentrated = foods[id].tile % 3 === 0 ? !rich : rich
  return 2 + Number(concentrated) + Number(amount > 2) + Number(amount === 5)
}

const mixes = pantry.flatMap((a, i) => [[a], ...pantry.slice(i + 1).map((b) => [a, b])])
const pairs = trials.map((t, id) =>
  mixes
    .filter(
      (ids) =>
        !ids.includes(t.ingredient) &&
        richness(ids) === bodyTarget(id) &&
        ids.every((i) => ingredientsFor(id).includes(i)),
    )
    .sort((a, b) => a.length - b.length),
)
export const sideChoices = (id: number) => pairs[id]
export function missingSides(s: State, id: number) {
  const options = pairs[id]
  if (!options) return []
  let missing = options[0].filter((i) => !s.bag[i])
  for (const mix of options) {
    if (!missing.length) break
    const need = mix.filter((i) => !s.bag[i])
    if (need.length < missing.length) missing = need
  }
  return missing
}
export function finishStage(id: number) {
  const f = foods[id]
  const base = [1, 2, 0, 2, 0, 1][f.taste]
  return f.tile % 3 === 2 ? (base === 1 ? 2 : 1) : base
}
export const zones = [
  { start: 16, end: 39 },
  { start: 41, end: 65 },
  { start: 67, end: 92 },
]
export const inBand = (stage: number, heat: number) => heat >= zones[stage].start && heat <= zones[stage].end

export type RecipeNote = { id: number; sides: number[] } & (
  | { station?: undefined; heat: number }
  | { station: 'board' | 'dimsum'; style: number }
  | { station: 'griddle'; flip: number; heat: number }
  | { station: 'drinks'; fill: number }
)
export function validNote(note: RecipeNote) {
  const { id, sides } = note
  if (
    !foods[id] ||
    foods[id].starter ||
    !Array.isArray(sides) ||
    sides.length < 1 ||
    sides.length > 2 ||
    new Set(sides).size !== sides.length ||
    !sides.every((i) => pantry.includes(i) && i !== trial(id).ingredient) ||
    richness(sides) !== bodyTarget(id)
  )
    return false
  const stage = finishStage(id)
  const hit = (n: number) => Number.isInteger(n) && inBand(stage, n)
  // Pre-station notebooks recorded a single heat reading for every category.
  if (note.station === undefined) return hit(note.heat)
  if (note.station !== recipeStation(id) || !sides.every((i) => ingredientsFor(id).includes(i))) return false
  if (note.station === 'griddle') return hit(note.flip) && hit(note.heat)
  if (note.station === 'drinks') return hit(note.fill)
  return note.style === stage
}

type Resources = { coins: number; insight: number; stock: number[] }
export function shortage(s: State, id: number, reserved?: Resources, sides?: number[]) {
  const c = trial(id)
  const stock = (i: number) => s.bag[i] - (reserved?.stock[i] ?? 0)
  if (s.coins < c.coins + (reserved?.coins ?? 0)) return L.coin
  if (insight(s) < c.insight + (reserved?.insight ?? 0)) return text.insight
  if (stock(2) < c.scrolls) return items[2].name
  if (stock(c.ingredient) < c.amount) return items[c.ingredient].name
  if (sides) {
    const missing = sides.find((i) => stock(i) < 1)
    return missing === undefined ? '' : items[missing].name
  }
  return pairs[id].some((mix) => mix.every((i) => stock(i) > 0)) ? '' : kitchen.side
}

// Reserve one viable side combination per queue slot. Only fixed costs are quoted before cooking.
export function researchPlan(s: State, candidates: number[]) {
  const known = new Set(s.menu)
  const ids: number[] = []
  const cost: Resources = { coins: 0, insight: 0, stock: items.map(() => 0) }
  const stock = [...cost.stock]
  let missing = ''
  for (const id of candidates) {
    if (!foods[id] || foods[id].starter || known.has(id) || !canStudy(s, id)) continue
    const need = shortage(s, id, { ...cost, stock })
    if (need) {
      if (!missing) missing = need
      continue
    }
    const c = trial(id)
    ids.push(id)
    known.add(id)
    cost.coins += c.coins
    cost.insight += c.insight
    cost.stock[2] += c.scrolls
    cost.stock[c.ingredient] += c.amount
    stock[2] += c.scrolls
    stock[c.ingredient] += c.amount
    const mix = pairs[id].find((mix) => mix.every((i) => s.bag[i] > stock[i]))!
    for (const i of mix) stock[i]++
    if (ids.length === 10) break
  }
  return { ids, cost, missing }
}
