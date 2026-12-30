import type { Prop, State } from './game.ts'
import { C } from './chain.ts'
import O from './opening.json' with { type: 'json' }
export { O }

// Each accent has a fixed home in every room. A matching pair uses two different homes.
const slots = [0, 3, 1, 4, 0, 2, 3, 1, 4, 5, 2, 5, 4, 1, 4, 0, 1, 2, 0, 5, 1]
export const zone = (id: number) => slots[id - 3]
export const arranged = (ids: number[]) => {
  const result = new Map<number, Prop>()
  for (const id of ids) if (id >= 3) result.set(zone(id), { id })
  return Array.from(result.values())
}
export function dress(s: State) {
  const ids: number[] = []
  const free = (id: number) => !ids.some((n) => zone(n) === zone(id))
  const pairs = C.pairs.filter((p) => p.ids.every((id) => s.owned.includes(id)))
  const current = (pair: (typeof pairs)[number]) =>
    pair.ids.reduce((n, id) => n + Number(s.props.some((v) => v.id === id)), 0)
  pairs.sort((a, b) => current(b) - current(a))
  for (const p of pairs) if (p.ids.every(free)) ids.push(...p.ids)
  for (const id of [...s.props.map((p) => p.id), ...s.owned.slice().reverse()])
    if (id >= 3 && free(id)) ids.push(id)
  return arranged(ids)
}
