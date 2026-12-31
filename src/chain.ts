import { foods, W, guestTaste } from './data.ts'
import type { State, Table, Prop } from './game.ts'
import B from './branches.json' with { type: 'json' }
import C from './pairing.json' with { type: 'json' }
import Post from './postcards.json' with { type: 'json' }
import S from './seasons.json' with { type: 'json' }
export { B, C, S, Post }

export type Store = {
  id: number
  tables: Table[]
  queue: number[]
  next: number
  spawn: number
  props: Prop[]
  theme: number
  served: number
  featured: number[]
  signature: number[]
}
export const newLocation = (cityId: number) => ({ cityId, specials: 0, sauces: 0 })
export function nextCity(s: State) {
  const counts = B.cities.map(() => 0)
  for (const v of s.locations) counts[v.cityId]++
  return counts.indexOf(Math.min(...counts))
}
export const city = (id: number, s: State) => B.cities[s.locations[id]?.cityId ?? nextCity(s)]
export const placeName = (id: number, s: State) => {
  const dest = city(id, s)
  const previous = s.locations.slice(0, id).filter((v) => v.cityId === dest.id).length
  return W.guests[dest.guest].city + ' · ' + dest.street + (previous ? ' ' + (previous + 1) + B.round : '')
}
export const goals = (s: State, id: number, served: number) => [
  { title: Post.first, value: served, max: 12 },
  { title: Post.second, value: s.locations[id].specials, max: 6 },
  { title: Post.third, value: s.locations[id].sauces, max: 3 },
]
export const stars = (s: State, id: number, served: number) =>
  goals(s, id, served).filter((v) => v.value >= v.max).length
export const openingGift = (s: State, n: number) => {
  const reward = city(n, s).reward
  return [reward, ...foods.filter((f) => f.group === foods[reward].group).map((f) => f.id)].find(
    (id) => !s.menu.includes(id),
  )
}
export const localTaste = (s: State) => guestTaste[city(s.here, s).guest]
export const localBonus = (s: State, t: Table) =>
  t.order.filter((id) => foods[id].taste === localTaste(s)).length * 3
export const growth = (s: State) => {
  const n = s.remote.length + 1
  const served =
    n === 1
      ? s.totals.served
      : s.here === n - 1
        ? s.localServed
        : (s.remote.find((b) => b.id === n - 1)?.served ?? 0)
  const total = 48 + 36 * (n - 1),
    cost = 1400 + 180 * (n - 1)
  return { n, total, served, cost, ready: s.totals.served >= total && served >= 12 }
}
export const dividend = (store: Store) =>
  25 + Math.min(60, store.served) + 5 * Math.max(0, store.tables.length - 4) + 3 * store.props.length
export const daily = (s: State) =>
  s.remote.reduce((sum, b) => sum + dividend(b) + 15 * stars(s, b.id, b.served), 0)
export function visit(s: State, dest: Store) {
  const old: Store = {
    featured: s.featured,
    signature: s.counter.signature,
    id: s.here,
    served: s.localServed,
    tables: s.tables,
    queue: s.queue,
    next: s.next,
    spawn: s.spawn,
    props: s.props,
    theme: s.theme,
  }
  s.remote = s.remote.filter((b) => b.id !== dest.id)
  s.remote.push(old)
  s.here = dest.id
  s.localServed = dest.served
  s.tables = dest.tables
  s.queue = dest.queue
  s.next = dest.next
  s.spawn = dest.spawn
  s.props = dest.props
  s.theme = dest.theme
  s.featured = dest.featured
  s.counter.signature = dest.signature
  s.crew.forEach((c) => {
    c.target = -1
  })
}
export const required = (id: number) =>
  foods[id].starter
    ? [288, 224, 480].includes(id)
      ? 1
      : [64, 192, 416, 576].includes(id)
        ? 3
        : [96, 352, 608].includes(id)
          ? 6
          : 0
    : [3, 12, 24, 36, 60, 84, 108, 144][Math.floor(foods[id].tile / 4)] +
      (foods[id].group >= 20 ? 12 + Math.floor((foods[id].group - 20) / 4) * 24 : 0)
export const canStudy = (s: State, id: number) => s.totals.served >= required(id)
export function combo(order: number[], s?: State) {
  const groups = new Set(order.map((id) => foods[id].group))
  const matches = C.combos.filter((c) => c.groups.every((g) => groups.has(g)))
  if (!s || matches.length < 2) return matches[0]
  const featured = order.filter((id) => s.featured.includes(id)).map((id) => foods[id].group)
  const preferred = matches.filter((c) => c.groups.every((g) => featured.includes(g)))
  const choices = preferred.length ? preferred : matches
  return choices.find((c) => !s.discovered.includes(c.id)) ?? choices[0]
}
export const activePairs = (s: State) =>
  C.pairs.filter((pair) => {
    const [a, b] = pair.ids.map((id) => s.props.find((p) => p.id === id))
    return a && b
  })
export const likes = (t: Table) => t.order.filter((id) => foods[id].taste === guestTaste[t.guest]).length
export const extras = (s: State, t: Table) =>
  localBonus(s, t) + (combo(t.order) ? 18 : 0) + activePairs(s).length * 3 + (s.hearts[t.guest] >= 3 ? 8 : 0)
export const initialChain = () => ({
  locations: [newLocation(0)],
  here: 0,
  localServed: 0,
  remote: [] as Store[],
  dividends: 0,
  theme: 0,
  themes: [0],
  hearts: W.guests.map(() => 0),
  discovered: [] as number[],
  review: null as null | {
    outfit?: number
    dip: number
    guest: number
    matched: number
    perfect: boolean
    combo: number
    local: number
    pairs: number
    regular: boolean
    net: number
    happy: boolean
  },
})
