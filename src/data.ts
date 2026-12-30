import world from './world.json' with { type: 'json' }
import labels from './labels.json' with { type: 'json' }
import guide from './guide.json' with { type: 'json' }
import extra from './extra.json' with { type: 'json' }
import groups from './groups.json' with { type: 'json' }
import catalog from './catalog.json' with { type: 'json' }
import missions from './missions.json' with { type: 'json' }

export { world as W, guide as G, extra as X, missions, groups }
export const L = { ...labels, groups: groups.map((g) => g.name) }
export const stories = world.guests
export const refs = world.guests.map((g) => g.source)
export const types = [labels.soups, labels.dishes, labels.snacks, labels.drinks]
export const items = [...world.items, ...extra.materials]
export const market = [0, 1, 6, 7, 8, 9, 10, 11, 12, 13, 2, 3, 4]
export const unitCosts = [2, 4, 32, 45, 18, 0, 5, 3, 2, 2, 3, 4, 4, 3]
export const foods = catalog.map((f) => ({
  ...f,
  type: groups[f.group].type,
  ingredient: groups[f.group].ingredient,
}))
export const guestTaste = world.guests.map((g) => g.taste)
export const hireCosts = world.staff.map((c) => c.cost)
export const decorCosts = world.decor.map((d) => d.cost)
export const decorValue = world.decor.map((d) => d.charm)
export const phases = ['idle', 'cook', 'cooking', 'serve', 'eating', 'pay', 'clean'] as const
export const art = (name: string, n: number | string = '') => '/art/' + name + n + '.webp'
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b))
