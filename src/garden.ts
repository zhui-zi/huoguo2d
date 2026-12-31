import { X, items, clamp } from './data.ts'
import type { State } from './game.ts'
import orchard from './orchard.json' with { type: 'json' }

export const gardenAt = 6
export const waterBonus = 15
export const crops = [
  { name: X.radish, seconds: 35, item: 0, amount: 10, unlock: 0, weather: 1, friends: [3, 7] },
  { name: X.bean, seconds: 60, item: 1, amount: 7, unlock: 0, weather: 2, friends: [4, 5] },
  { name: items[12].name, seconds: 85, item: 12, amount: 9, unlock: 0, weather: 1, friends: [6, 8] },
  { name: orchard.names[0], seconds: 55, item: 8, amount: 8, unlock: 0, weather: 0, friends: [0, 7] },
  { name: orchard.names[1], seconds: 80, item: 9, amount: 10, unlock: 2, weather: 0, friends: [1, 8] },
  { name: orchard.names[2], seconds: 105, item: 10, amount: 9, unlock: 4, weather: 0, friends: [1, 6] },
  { name: orchard.names[3], seconds: 135, item: 13, amount: 12, unlock: 6, weather: 1, friends: [2, 5] },
  { name: orchard.names[4], seconds: 95, item: 7, amount: 10, unlock: 8, weather: 2, friends: [0, 3] },
  { name: orchard.names[5], seconds: 160, item: 11, amount: 12, unlock: 10, weather: 2, friends: [2, 4] },
]
export const bait = [
  { item: 0, cost: 2, seconds: 60, amount: 4 },
  { item: 9, cost: 2, seconds: 150, amount: 12 },
]
export const milestones = [3, 8, 16]
export const skill = (count: number) => milestones.filter((n) => count >= n).length
export const weather = (day: number) => (day - 1) % 3
export const unlockedCrop = (s: State, crop: number) =>
  s.totals.served >= gardenAt && s.harvests >= crops[crop]?.unlock
export const freshOrchard = () => ({
  picked: crops.map(() => 0),
  compost: 2,
  trap: null as null | { bait: number; until: number },
})
export type Plot = {
  crop: number
  until: number
  watered: boolean
  last?: number
  fed?: boolean
  paired?: boolean
  favored?: boolean
  skill?: number
}
export const emptyPlot = (): Plot => ({ crop: -1, watered: false, until: 0 })
export const readyTrap = (s: State, now: number) => !!s.orchard.trap && s.orchard.trap.until <= now
export const rotated = (p: Plot) => p.last !== undefined && p.crop >= 0 && p.last !== p.crop
export const bonus = (p: Plot) =>
  (p.skill ?? 0) + Number(!!p.fed) * 4 + 2 * (Number(rotated(p)) + Number(!!p.paired) + Number(!!p.favored))
export function neighbors(s: State, i: number, crop: number, now: number) {
  return [i ^ 1, i ^ 2].filter((j) => {
    const p = s.plots[j]
    return p.until > now && crops[crop].friends.includes(p.crop)
  })
}
// Lock bonuses at planting so a new day or harvest order cannot change a promised yield.
export function proposal(s: State, i: number, crop: number, now: number) {
  const old = s.plots[i]
  if (!old || old.crop !== -1 || !unlockedCrop(s, crop)) return
  const p: Plot = {
    ...old,
    crop,
    watered: false,
    until: now + crops[crop].seconds * 1000,
    favored: weather(s.day) === crops[crop].weather,
    skill: skill(s.orchard.picked[crop]),
  }
  p.paired = neighbors(s, i, crop, now).length > 0
  return p
}
export function sow(s: State, i: number, crop: number, now: number) {
  const p = proposal(s, i, crop, now)
  if (p?.paired) for (const j of neighbors(s, i, crop, now)) s.plots[j].paired = true
  return p
}

// The saved deadline already includes watering and time spent away.
export function growth(p: Plot, now: number) {
  if (p.crop < 0) return 0
  return clamp(1 - (p.until - now) / (crops[p.crop].seconds * 1000), 0, 1)
}
export function plotAction(p: Plot, now: number) {
  return p.crop < 0 ? 'plant' : p.until <= now ? 'harvest' : 'water'
}
