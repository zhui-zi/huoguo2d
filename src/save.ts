import { quests, taleState } from './quests.ts'
import { validOrder } from './orders.ts'
import { companionCount, outfitCount } from './diners.ts'
import { recentTableLimit } from './mealChoices.ts'
import { arranged } from './furnish.ts'
import { D, freshCounter, validMix } from './condiments.ts'
import { B, C, S, initialChain, newLocation } from './chain.ts'
import { z } from 'zod'
import { W, foods, items } from './data.ts'
import { initial, type State } from './game.ts'
import { bait, crops, freshOrchard, skill } from './garden.ts'
import { insight, validNote } from './research.ts'
export const saveKey = 'cat-alley:restaurant'
const count = z.int().nonnegative().max(1e12)
const index = (max: number) => z.int().min(-1).lt(max)
const time = z.number().min(0).max(1e15)
const flag = z.boolean()
const report = z.object({
  sales: count,
  cost: count,
  wage: count,
  served: count,
  lost: count,
  perfect: count,
})
const menuId = count.lt(foods.length),
  visitor = count.lt(W.guests.length)
const note = z.object({ id: menuId, sides: z.array(count.lt(items.length)).min(1).max(2) })
const recipeNote = z.discriminatedUnion('station', [
  note.extend({ station: z.undefined().optional(), heat: count.max(100) }),
  note.extend({ station: z.enum(['board', 'dimsum']), style: count.max(2) }),
  note.extend({ station: z.literal('griddle'), flip: count.max(100), heat: count.max(100) }),
  note.extend({ station: z.literal('drinks'), fill: count.max(100) }),
])
const dipIds = z.array(count.lt(D.ingredients.length)).max(3)
const storeTables = z
  .array(
    z.object({
      wanted: count.min(1).max(6).default(2),
      retried: flag.default(false),
      dip: dipIds.nullable().default(null),
      phase: count.max(6),
      guest: index(W.guests.length),
      ticket: count.optional(),
      outfit: count.max(2).optional(),
      companion: index(companionCount).optional(),
      order: z.array(menuId).max(9),
      remaining: time,
      patience: z.number().min(-5).max(75),
      perfect: flag,
      style: count.max(2),
      paid: count,
    }),
  )
  .min(2)
  .max(6)
const storeProps = z.array(z.object({ id: count.gte(3).lt(W.decor.length) })).max(W.decor.length)
const theme = count.lt(S.themes.length)
const store = z.object({
  featured: z
    .array(index(foods.length))
    .length(4)
    .default(() => [-1, -1, -1, -1]),
  signature: dipIds.default([]),
  id: count,
  served: count,
  tables: storeTables,
  props: storeProps,
  theme,
  queue: z.array(visitor).max(3),
  next: count,
  spawn: z.number().max(1000),
})
const story = z.object({
  seen: flag,
  answers: z.array(index(2).min(0)).max(256),
  choice: index(2),
  done: flag,
})
const schema = z.object({
  arcs: z.array(story).max(quests.length).default([]),
  pinned: index(quests.length).default(-1),
  counter: z
    .object({
      signature: dipIds,
      stock: z.array(count).max(D.ingredients.length),
      uses: count,
      earnings: count,
      found: z.array(count.lt(D.blends.length)),
      auto: flag,
    })
    .default(freshCounter),
  locations: z
    .array(z.object({ cityId: count.lt(B.cities.length), specials: count, sauces: count }))
    .default([]),
  version: z.literal(3),
  here: count,
  localServed: count,
  remote: z.array(store),
  dividends: count,
  theme,
  themes: z.array(theme),
  hearts: z.array(count.max(3)).max(W.guests.length),
  discovered: z.array(count.lt(C.combos.length)),
  review: z
    .object({
      dip: count.default(0),
      guest: visitor,
      outfit: count.max(2).optional(),
      matched: count.max(9),
      perfect: flag,
      combo: index(C.combos.length),
      local: count,
      pairs: count,
      regular: flag,
      net: count,
      happy: flag,
    })
    .nullable(),
  coins: count,
  xp: count,
  day: count.positive(),
  today: report,
  history: z.array(report).max(30),
  totals: report,
  started: flag,
  pace: count.max(2),
  deliveries: count,
  feasts: count,
  lastJob: index(1e12),
  rerolled: index(1e12),
  rerolls: count,
  patrons: z.array(count).max(W.guests.length),
  choices: z.array(index(2)).max(W.guests.length * 2),
  tasks: count,
  harvests: count,
  orchard: z
    .object({
      picked: z.array(count).length(crops.length),
      compost: count.max(6),
      trap: z.object({ bait: count.lt(bait.length), until: time }).nullable(),
    })
    .default(freshOrchard),
  insightSpent: count.default(0),
  notebook: z.array(recipeNote).max(foods.length).default([]),
  menu: z.array(menuId).min(4).max(foods.length),
  featured: z.array(index(foods.length)).length(4),
  sold: z.array(count).max(foods.length),
  recentOrders: z.array(z.array(menuId).max(9)).max(recentTableLimit).default([]),
  tables: storeTables,
  queue: z.array(visitor).max(3),
  next: count,
  spawn: z.number().max(1000),
  crew: z
    .array(z.object({ level: count.max(5), wait: time, lazy: time, jobs: count, target: index(6) }))
    .length(4),
  bag: z.array(count).max(items.length),
  slots: z.array(index(items.length)).max(items.length + 20),
  owned: z.array(count.lt(W.decor.length)).max(W.decor.length),
  props: storeProps,
  plots: z
    .array(
      z.object({
        crop: index(crops.length),
        until: time,
        watered: flag,
        last: count.lt(crops.length).optional(),
        paired: flag.optional(),
        fed: flag.optional(),
        favored: flag.optional(),
        skill: count.max(3).optional(),
      }),
    )
    .length(4),
  catUntil: time,
  petUntil: time,
  autoBuy: flag,
  speed: count.min(1).max(3),
  sound: flag,
  music: flag,
})
const unique = (ids: number[]) => ids.length === new Set(ids).size
export function decode(raw: string): State {
  if (raw.length > 4e6) throw Error()
  const data = JSON.parse(raw)
  const legacy = data?.version === 1 || data?.version === 2
  const migrated =
    data?.version === 1
      ? { ...data, ...initialChain(), locations: [], localServed: data.totals?.served }
      : data
  const s = schema.parse(legacy ? { ...migrated, version: 3 } : data)
  if (insight(s) < 0) throw Error()
  if (s.review && (s.review.outfit ?? 0) >= outfitCount(s.review.guest)) throw Error()
  const known = new Set(s.menu)
  if (s.recentOrders.some((order) => !unique(order) || order.some((id) => !known.has(id)))) throw Error()
  if (!unique(s.notebook.map((n) => n.id)) || s.notebook.some((n) => !known.has(n.id) || !validNote(n)))
    throw Error()
  if (s.orchard.picked.reduce((sum, n) => sum + n, 0) > s.harvests) throw Error()
  for (const p of s.plots) {
    if (p.crop < 0) {
      if (p.fed || p.paired || p.favored || p.skill) throw Error()
    } else if (
      (p.watered && p.fed) ||
      (p.skill ?? 0) > skill(s.orchard.picked[p.crop]) ||
      crops[p.crop].unlock > s.harvests
    )
      throw Error()
  }
  const stores = [s, ...s.remote]
  const ids = [s.here, ...s.remote.map((v) => v.id)]
  // The launch release assigned twelve cities cyclically.
  if (!s.locations.length) s.locations = ids.map((_, i) => newLocation(i % 12))
  if (
    s.locations.length !== ids.length ||
    !unique(ids) ||
    ids.some((id) => id >= ids.length) ||
    !s.themes.includes(0) ||
    !unique(s.themes) ||
    !unique(s.discovered)
  )
    throw Error()
  for (const v of stores)
    if (
      !s.themes.includes(v.theme) ||
      !unique(v.props.map((p) => p.id)) ||
      v.props.some((p) => !s.owned.includes(p.id))
    )
      throw Error()
  const extra = taleState().arcs
  for (let i = s.arcs.length; i < quests.length; i++) {
    const arc = extra[i]
    arc.seen =
      (s.patrons[i] ?? 0) > 0 &&
      s.locations.some(
        (v, b) =>
          v.cityId === i && (s.here === b ? s.localServed : s.remote.find((r) => r.id === b)!.served) > 0,
      )
    s.arcs.push(arc)
  }
  for (const [i, a] of s.arcs.entries()) {
    const max = quests[i].steps.length
    if (
      a.answers.length > max ||
      (a.answers.length === max && a.choice >= 0) ||
      (a.done && a.choice < 0) ||
      (s.pinned === i && a.choice < 0)
    )
      throw Error()
    if (
      (!a.seen && (a.answers.length || a.choice >= 0)) ||
      (a.seen && !s.locations.some((v) => v.cityId === i))
    )
      throw Error()
  }
  const base = initial()
  const c = s.counter
  c.stock.push(...base.counter.stock.slice(c.stock.length))
  if (
    !validMix(s, c.signature) ||
    !unique(c.found) ||
    stores.some((v) => v.tables.some((t) => t.dip && !validMix(s, t.dip)))
  )
    throw Error()
  if (!unique(s.menu) || !unique(s.owned) || s.crew.some((c) => c.target >= s.tables.length)) throw Error()
  if (s.remote.some((b) => !validMix(s, b.signature))) throw Error()
  for (const v of stores)
    if (
      v.featured.some(
        (id, i) =>
          !s.menu.some((n) => foods[n].type === i) ||
          (id >= 0 && (!s.menu.includes(id) || foods[id].type !== i)),
      )
    )
      throw Error()
  for (const v of stores) {
    if (legacy) v.props = arranged(v.props.map((p) => p.id))
    else if (arranged(v.props.map((p) => p.id)).length !== v.props.length) throw Error()
    for (const t of v.tables) {
      if (legacy && t.phase === 1) t.order = []
      if (legacy && t.phase >= 2) t.wanted = 1
      if (
        !s.owned.includes(t.style) ||
        (t.outfit !== undefined && t.outfit >= outfitCount(t.guest)) ||
        (t.phase > 0 && t.guest < 0) ||
        (t.phase === 0 && (t.guest !== -1 || t.order.length))
      )
        throw Error()
      if (
        !validOrder(t.order, t.wanted, t.phase >= 2 && t.phase <= 5) ||
        t.order.some((id) => !s.menu.includes(id))
      )
        throw Error()
    }
  }
  if (!unique(s.slots.filter((i) => i !== -1))) throw Error()
  // Append-only content IDs let older saves inherit new slots without shifting collections.
  for (const k of ['patrons', 'choices', 'sold', 'bag', 'hearts'] as const)
    s[k].push(...base[k].slice(s[k].length))
  for (const id of base.slots) if (id >= 0 && !s.slots.includes(id)) s.slots.push(id)
  return s
}
export let savedRecovery = false
export type LocalSource = 'saved' | 'fresh' | 'recovery'
export let localSource: LocalSource = 'fresh'
export function load() {
  localSource = 'fresh'
  savedRecovery = false
  let data: string | null = null
  try {
    data = localStorage.getItem(saveKey)
    if (data !== null) {
      const s = decode(data)
      localSource = 'saved'
      return s
    }
  } catch {
    localSource = 'recovery'
    if (data)
      try {
        localStorage.setItem(saveKey + ':recovery', data)
        savedRecovery = true
      } catch {}
  }
  try {
    const b = localStorage.getItem(saveKey + ':backup')
    if (b !== null) localSource = 'recovery'
    return b ? decode(b) : undefined
  } catch {
    return undefined
  }
}
export function save(s: State) {
  try {
    const data = JSON.stringify(s)
    const old = localStorage.getItem(saveKey)
    if (old && old !== data && old !== localStorage.getItem(saveKey + ':recovery'))
      localStorage.setItem(saveKey + ':backup', old)
    localStorage.setItem(saveKey, data)
    return true
  } catch {
    return false
  }
}
export function download(s: State) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(s)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'cat-alley-day-' + s.day + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
export function clearSave() {
  try {
    for (const suffix of [':backup', ':recovery', '']) localStorage.removeItem(saveKey + suffix)
    savedRecovery = false
    return true
  } catch {
    return false
  }
}
