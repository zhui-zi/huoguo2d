import type { State, Table } from './game.ts'

export const companionCount = 12
export const outfitCount = (guest: number) => (guest < 0 ? 0 : guest < 4 ? 3 : guest < 12 ? 2 : 1)
export const wardrobeTile = (guest: number, outfit = 0) =>
  outfit > 0 && outfit < outfitCount(guest) ? guest + (outfit - 1) * 12 : -1

const dining = (t: Table) => t.phase > 0 && t.phase < 6

// Reserve every fifth arrival for the local guest. Favor new faces between story visits.
export function arrival(s: State, pool: number[], local: number, turn: number) {
  if (turn % 5 === 4) return local
  const start = (turn - Math.floor(turn / 5)) % pool.length
  const present = [...s.queue, ...s.tables.filter(dining).map((t) => t.guest)]
  let best = pool[start]
  let lowest = Infinity
  for (let i = 0; i < pool.length; i++) {
    const id = pool[(start + i) % pool.length]
    const score =
      8 * present.filter((g) => g === id).length +
      4 * Number(s.queue.at(-1) === id || s.review?.guest === id) +
      2 * Number(id === local) +
      Number(s.patrons[id] > 0)
    if (score < lowest) {
      best = id
      lowest = score
      if (!score) break
    }
  }
  return best
}

export function waitingOutfit(s: State, guest: number, index: number) {
  const count = outfitCount(guest)
  if (count < 2) return 0
  const busy = new Set<number>()
  let turn = s.patrons[guest]
  for (const t of s.tables) {
    if (!dining(t) || t.guest !== guest) continue
    busy.add(t.outfit ?? 0)
    turn++
  }
  for (let i = 0; i <= index; i++) {
    if (i < index && s.queue[i] !== guest) continue
    while (busy.size < count && busy.has(turn % count)) turn++
    if (i < index) busy.add(turn++ % count)
  }
  return turn % count
}

export function companion(t: Table, seat: number) {
  // Existing saves did not record the second chair.
  return t.companion ?? (seat === 1 || seat === 2 || t.guest % 3 === 1 ? (5 * seat + 2) % companionCount : -1)
}

export function party(s: State, guest: number, seat: number) {
  const ticket = s.localServed + s.totals.lost + s.tables.filter(dining).length
  const outfit = waitingOutfit(s, guest, 0)
  const paired = seat === 1 || seat === 2 || (guest + ticket) % 3 === 1
  if (!paired) return { ticket, outfit, companion: -1 }
  const used = new Set(s.tables.map((t, i) => (dining(t) ? companion(t, i) : -1)))
  let partner = (5 * ticket + Math.floor(ticket / companionCount) + 7 * s.here) % companionCount
  while (used.has(partner)) partner = (partner + 1) % companionCount
  return { ticket, outfit, companion: partner }
}
