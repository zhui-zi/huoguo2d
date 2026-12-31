import { X, items, clamp } from './data.ts'
import type { State } from './game.ts'

export const gardenAt = 6
export const waterBonus = 15
export const crops = [
  { name: X.radish, seconds: 35, item: 0, amount: 10 },
  { name: X.bean, seconds: 60, item: 1, amount: 7 },
  { name: items[12].name, seconds: 85, item: 12, amount: 9 },
]
export type Plot = State['plots'][number]

// The saved deadline already includes watering and time spent away.
export function growth(p: Plot, now: number) {
  if (p.crop < 0) return 0
  return clamp(1 - (p.until - now) / (crops[p.crop].seconds * 1000), 0, 1)
}
export function plotAction(p: Plot, now: number) {
  return p.crop < 0 ? 'plant' : p.until <= now ? 'harvest' : 'water'
}
