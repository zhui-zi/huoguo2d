import { foods } from './data.ts'
import { localTaste } from './chain.ts'
import type { State } from './game.ts'

export const mealPageSize = 18
export const recentTableLimit = 4
type Food = (typeof foods)[number]

function rotate(items: Food[], distance: number) {
  const start = distance % (items.length || 1)
  return items.slice(start).concat(items.slice(0, start))
}

function mix(a: Food[], b: Food[]) {
  const result: Food[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) result.push(a[i])
    if (b[i]) result.push(b[i])
  }
  return result
}

export function mealChoices(
  s: State,
  options: Food[],
  taste: number,
  ticket: number,
  batch: number,
  required = -1,
) {
  const recent = new Map<number, number>()
  for (let i = s.recentOrders.length - 1; i >= 0; i--)
    for (const id of s.recentOrders[i]) recent.set(id, recentTableLimit - i)
  const local = localTaste(s)
  const pinned = options.filter((f) => f.id === required || s.featured[f.type] === f.id)
  pinned.sort((a, b) => Number(b.id === required) - Number(a.id === required))

  // Keep one shuffle per table. Rendering, searching and toggling a tray item never roll game randomness.
  let seed = Math.imul(ticket + 1, 2654435761) >>> 0
  const ranked = options
    .map((f) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const score = seed / 4294967296 + 0.65 / (1 + s.sold[f.id]) + Number(f.taste === local) * 0.08
      return { f, score, recent: recent.get(f.id) ?? 0 }
    })
    .filter(({ f }) => !pinned.includes(f))
  ranked.sort((a, b) => a.recent - b.recent || b.score - a.score)

  // Spread similar recipes over successive rows, keeping recently served dishes behind fresh options.
  const seen = new Map<number, number>()
  const spread = ranked.map(({ f, recent }) => {
    const index = seen.get(f.group) ?? 0
    seen.set(f.group, index + 1)
    return { f, index, recent }
  })
  spread.sort((a, b) => a.recent - b.recent || a.index - b.index)
  const liked: Food[] = [],
    other: Food[] = [],
    previous: Food[] = []
  for (const { f, recent } of spread) {
    if (recent && !batch) previous.push(f)
    else if (f.taste === taste) liked.push(f)
    else other.push(f)
  }
  const slots = mealPageSize - pinned.length
  const canRotate = ranked.length > 1
  if (liked.length + other.length <= slots) {
    const step = Math.max(1, Math.floor(ranked.length / 2))
    return { choices: pinned.concat(rotate(mix(liked, other), batch * step), previous), canRotate }
  }
  // Rotate both queues so another batch still offers taste matches and unfamiliar dishes.
  const take = Math.max(slots - other.length, Math.min(Math.ceil(slots / 2), Math.ceil(liked.length / 2)))
  const a = rotate(liked, batch * take),
    b = rotate(other, batch * (slots - take))
  const first = mix(a.slice(0, take), b.slice(0, slots - take))
  return { choices: pinned.concat(first, mix(a.slice(take), b.slice(slots - take)), previous), canRotate }
}
