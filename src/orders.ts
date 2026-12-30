import { foods, guestTaste } from './data.ts'
import type { State, Table } from './game.ts'
import dining from './dining.json' with { type: 'json' }
export { dining }

export const dishCount = (ids: number[]) => ids.filter((id) => foods[id].type === 1).length
export const mainLimit = (served: number) =>
  served < 5 ? 2 : served < 16 ? 3 : served < 36 ? 4 : served < 72 ? 5 : 6
export function appetite(s: State, guest: number) {
  const max = Math.min(mainLimit(s.totals.served), dishCount(s.menu))
  if (max <= 2) return max
  const min = max === 6 ? 3 : 2
  return min + ((s.totals.served + guest + s.next) % (max - min + 1))
}
export function validOrder(order: number[], wanted: number, ready: boolean) {
  const counts = [0, 0, 0, 0]
  if (new Set(order).size !== order.length) return false
  let prev = -1
  for (const id of order) {
    const type = foods[id]?.type
    if (type === undefined || type < prev || ++counts[type] > (type === 1 ? wanted : 1)) return false
    prev = type
  }
  return !ready || (counts[0] === 1 && counts[1] === wanted)
}
export const isReady = (t: Table) => validOrder(t.order, t.wanted, true)
export function toggleFood(t: Table, id: number) {
  const kind = foods[id].type
  if (t.order.includes(id)) {
    t.order = t.order.filter((n) => n !== id)
    return true
  }
  if (kind === 1 && dishCount(t.order) >= t.wanted) return false
  if (kind !== 1) t.order = t.order.filter((n) => foods[n].type !== kind)
  t.order.push(id)
  t.order.sort((a, b) => foods[a].type - foods[b].type)
  return true
}
export function fillOrder(s: State, t: Table, suggested: number[] = []) {
  const known = new Set(s.menu)
  const favor = guestTaste[t.guest]
  const priority = (id: number) =>
    suggested.includes(id) ? 4 : s.featured.includes(id) ? 3 : foods[id].taste === favor ? 2 : 1
  for (const kind of [0, 1, 2, 3]) {
    const missing = (kind === 1 ? t.wanted : 1) - t.order.filter((id) => foods[id].type === kind).length
    if (missing <= 0) continue
    const pool = Array.from(known).filter((id) => foods[id].type === kind && !t.order.includes(id))
    const cursor = (s.totals.served + t.guest) % Math.max(1, pool.length)
    const sorted = pool
      .slice(cursor)
      .concat(pool.slice(0, cursor))
      .sort((a, b) => priority(b) - priority(a))
    const used = new Set(t.order.map((id) => foods[id].group))
    for (let i = 0; i < missing; i++) {
      const pos = sorted.findIndex((id) => !used.has(foods[id].group) || priority(id) >= 3)
      const id = sorted.splice(Math.max(pos, 0), 1)[0]
      if (id === undefined) break
      toggleFood(t, id)
      used.add(foods[id].group)
    }
  }
}
