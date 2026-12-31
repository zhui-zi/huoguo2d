import { canStudy, required } from './chain.ts'
import { foods, items, L } from './data.ts'
import type { State } from './game.ts'
import text from './research.json' with { type: 'json' }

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

type Resources = { coins: number; insight: number; stock: number[] }

export function shortage(s: State, id: number, reserved?: Resources) {
  const c = trial(id)
  if (s.coins < c.coins + (reserved?.coins ?? 0)) return L.coin
  if (insight(s) < c.insight + (reserved?.insight ?? 0)) return text.insight
  if (s.bag[2] < c.scrolls + (reserved?.stock[2] ?? 0)) return items[2].name
  if (s.bag[c.ingredient] < c.amount + (reserved?.stock[c.ingredient] ?? 0)) return items[c.ingredient].name
  return ''
}

// Preview and payment use the same ordered selection, including shared ingredients.
export function researchPlan(s: State, candidates: number[]) {
  const known = new Set(s.menu)
  const ids: number[] = []
  const cost: Resources = { coins: 0, insight: 0, stock: items.map(() => 0) }
  let missing = ''
  for (const id of candidates) {
    if (!foods[id] || known.has(id) || !canStudy(s, id)) continue
    const need = shortage(s, id, cost)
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
    if (ids.length === 10) break
  }
  return { ids, cost, missing }
}
