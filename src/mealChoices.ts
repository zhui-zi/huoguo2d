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

// Lead with five matches, then alternate a new flavor with the guest's preference.
const lead = 5
function mix(liked: Food[], other: Food[]) {
  const result = liked.slice(0, lead)
  for (let i = 0; i < Math.max(liked.length - lead, other.length); i++) {
    if (other[i]) result.push(other[i])
    if (liked[i + lead]) result.push(liked[i + lead])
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
    other: Food[] = []
  for (const { f } of spread) (f.taste === taste ? liked : other).push(f)
  const slots = mealPageSize - pinned.length
  const canRotate = liked.length > 1 || other.length > 1
  // Rotate within a short list even when it all fits on the first page.
  const turn = (items: Food[], take = items.length) =>
    rotate(items, batch * (take === items.length ? Math.floor(take / 2) : take))
  if (liked.length + other.length <= slots) {
    return { choices: pinned.concat(mix(turn(liked), turn(other))), canRotate }
  }
  // Save enough matches for the next refresh when a flavor is scarce.
  const quota = Math.min(Math.ceil((2 * slots) / 3), Math.max(lead, Math.floor(liked.length / 2)))
  const take = Math.max(slots - other.length, Math.min(liked.length, quota))
  const a = turn(liked, take),
    b = turn(other, slots - take)
  const first = mix(a.slice(0, take), b.slice(0, slots - take))
  const rest = mix(a.slice(take), b.slice(slots - take))
  if (!batch && recent.size) rest.sort((a, b) => (recent.get(a.id) ?? 0) - (recent.get(b.id) ?? 0))
  return { choices: pinned.concat(first, rest), canRotate }
}
