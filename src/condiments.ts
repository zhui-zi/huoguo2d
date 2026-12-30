import D from './condiments.json' with { type: 'json' }
import { guestTaste } from './data.ts'
import type { State, Table } from './game.ts'
export { D }
export const opensAt = Math.min(...D.ingredients.map((i) => i.unlock))
export const freshCounter = () => ({
  stock: D.ingredients.map(() => 12),
  signature: [] as number[],
  auto: false,
  found: [] as number[],
  uses: 0,
  earnings: 0,
})
export const unlocked = (s: State, id: number) => D.ingredients[id]?.unlock <= s.totals.served
export const blend = (ids: number[]) =>
  D.blends.find((b) => b.ids.length === ids.length && b.ids.every((id) => ids.includes(id)))
export const validMix = (s: State, ids: number[]) =>
  ids.length <= 3 && new Set(ids).size === ids.length && ids.every((id) => unlocked(s, id))
export const lowStock = (s: State) =>
  D.ingredients.filter((v) => unlocked(s, v.id) && s.counter.stock[v.id] < 5).map((v) => v.id)
export const restock = (s: State) => s.crew[0].level >= 2 && s.counter.auto
export const matched = (guest: number, ids: number[]) =>
  ids.some((id) => D.ingredients[id].taste === guestTaste[guest])
export const dipBonus = (guest: number, ids: number[]) =>
  (blend(ids) ? 10 : 0) + (matched(guest, ids) ? 6 : 0)
export function planDip(s: State, t: Table, foodCost = 0) {
  const ids = t.dip ?? s.counter.signature
  const refill = ids.filter((id) => s.counter.stock[id] < 1)
  const cost = refill.length * 10
  const ready = !cost || (restock(s) && s.coins >= cost + foodCost)
  return { ids, refill, cost, ready }
}
export function bonusFor(s: State, t: Table, foodCost = 0) {
  if (t.phase === 1) {
    const p = planDip(s, t, foodCost)
    return p.ready ? dipBonus(t.guest, p.ids) : 0
  }
  return dipBonus(t.guest, t.dip ?? [])
}
