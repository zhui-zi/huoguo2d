import {
  Q,
  quests,
  applyProgress,
  branchFor,
  canBegin,
  finished,
  guidedOrder,
  localId,
  localStoryBonus,
  objective,
  rewardFor,
  taleState,
  type TaskEvent,
} from './quests.ts'
import { appetite, dining, fillOrder, isReady, toggleFood } from './orders.ts'
import { arrival, party } from './diners.ts'
import { recentTableLimit } from './mealChoices.ts'
import { arranged, dress, O } from './furnish.ts'
import { H, inZone } from './heat.ts'
import {
  bait,
  bonus,
  crops,
  emptyPlot,
  freshOrchard,
  gardenAt,
  readyTrap,
  skill,
  sow,
  waterBonus,
} from './garden.ts'
import orchardText from './orchard.json' with { type: 'json' }
import { insightRates, shortage, trial, type RecipeNote } from './research.ts'
import { Kitchen } from './kitchen.ts'
import researchText from './research.json' with { type: 'json' }
import {
  D,
  opensAt,
  freshCounter,
  validMix,
  blend,
  matched,
  bonusFor,
  planDip,
  unlocked,
} from './condiments.ts'
import {
  initialChain,
  canStudy,
  openingGift,
  city,
  stars,
  Post,
  newLocation,
  growth,
  visit,
  daily,
  combo,
  extras,
  activePairs,
  localBonus,
  likes,
  C,
  S,
  B,
} from './chain.ts'
import {
  L,
  G,
  W,
  missions,
  foods,
  items,
  guestTaste,
  hireCosts,
  decorCosts,
  decorValue,
  unitCosts,
  market,
} from './data.ts'

export type Table = {
  ticket?: number
  outfit?: number
  companion?: number
  wanted: number
  retried: boolean
  dip: number[] | null
  phase: number
  guest: number
  order: number[]
  remaining: number
  patience: number
  perfect: boolean
  style: number
  paid: number
}
export type Prop = { id: number }
export type Report = {
  sales: number
  cost: number
  wage: number
  served: number
  lost: number
  perfect: number
}
export type Event = { type: string; at?: number; value?: number; msg?: string; outfit?: number }
const report = (): Report => ({ sales: 0, cost: 0, wage: 0, served: 0, lost: 0, perfect: 0 })
export const newTable = (style = 0): Table => ({
  wanted: 2,
  retried: false,
  dip: null,
  phase: 0,
  guest: -1,
  order: [],
  remaining: 0,
  patience: 75,
  perfect: false,
  style,
  paid: 0,
})
const zeros = (n: number) => Array(n).fill(0) as number[]
const initialRecipes = [0, 32, 128, 160, 256, 320, 384, 448, 512, 544]
const lessons = new Map([
  [1, [288, 224, 480]],
  [3, [64, 192, 416, 576]],
  [6, [96, 352, 608]],
])
export const starterCount = initialRecipes.length
export function initial() {
  return {
    ...initialChain(),
    ...taleState(),
    counter: freshCounter(),
    pace: 0,
    deliveries: 0,
    feasts: 0,
    lastJob: -1,
    rerolled: -1,
    rerolls: 0,
    version: 3,
    coins: 180,
    xp: 0,
    day: 1,
    today: report(),
    history: [] as Report[],
    totals: report(),
    started: false,
    patrons: zeros(W.guests.length),
    choices: Array(W.guests.length * 2).fill(-1) as number[],
    tasks: 0,
    harvests: 0,
    orchard: freshOrchard(),
    insightSpent: 0,
    notebook: [] as RecipeNote[],
    menu: [...initialRecipes],
    featured: [-1, -1, -1, -1],
    sold: zeros(foods.length),
    recentOrders: [] as number[][],
    tables: [newTable(), newTable()],
    queue: [] as number[],
    next: 1,
    spawn: 9,
    crew: zeros(4).map(() => ({ level: 0, wait: 0, lazy: 0, jobs: 0, target: -1 })),
    bag: [14, 12, 8, 3, 4, 2, 8, 8, 12, 10, 10, 10, 8, 10],
    slots: Array.from({ length: 18 }, (_, i) => (i < items.length ? i : -1)),
    owned: [0],
    props: [] as Prop[],
    plots: zeros(4).map(emptyPlot),
    catUntil: 0,
    petUntil: 0,
    autoBuy: true,
    speed: 1,
    sound: true,
    music: true,
  }
}
export type State = ReturnType<typeof initial>
export function price(s: State, id: number) {
  return foods[id].base + Math.min(10, Math.floor(s.sold[id] / 5))
}
export const charm = (s: State) => s.owned.reduce((n, id) => n + decorValue[id], 0)
export const level = (s: State) => 1 + Math.floor(s.xp / 100)
export const staffCount = (s: State) => s.crew.filter((c) => c.level).length
export const pending = (s: State) =>
  s.choices.map((v, i) => (v < 0 && s.patrons[i >> 1] >= (i % 2 ? 3 : 1) ? i : -1)).filter((i) => i >= 0)
export const hireAt = W.staff.map((c) => c.hireAt)
export const progress = (s: State) => {
  const metrics: Record<string, number> = {
    served: s.totals.served,
    learned: s.menu.filter((id) => !foods[id].starter).length,
    read: s.choices.filter((i) => i >= 0).length,
    cleaner: s.crew[3].level,
    host: s.crew[0].level,
    chef: s.crew[1].level,
    runner: s.crew[2].level,
    harvested: s.harvests,
    deliveries: s.deliveries,
    trained: s.crew.reduce((a, b) => a + Math.max(0, b.level - 1), 0),
    feasts: s.feasts,
    bought: s.owned.length - 1,
    patrons: s.patrons.filter(Boolean).length,
    menu: s.menu.length,
  }
  return missions.map((m) => metrics[m.metric])
}
export const target = (i: number) => missions[i]?.target ?? Infinity
export { researchCost } from './research.ts'
export const trainCost = (lv: number) => lv * 65
export const expandCost = (s: State) => [160, 360, 620, 920][s.tables.length - 2] ?? Infinity
export const expandAt = (s: State) => [5, 16, 30, 50][s.tables.length - 2] ?? Infinity
export const total = (s: State, t: Table) =>
  t.order.reduce((n, id) => n + price(s, id) + (foods[id].taste === guestTaste[t.guest] ? 5 : 0), 0) +
  (t.perfect ? 15 : 0) +
  Math.floor(charm(s) / 5) +
  (s.pace === 2 ? 8 : 0) +
  extras(s, t) +
  localStoryBonus(s) +
  bonusFor(s, t, t.phase === 1 ? needs(s, t).cost : 0)
export function needs(s: State, t: Table) {
  const list = zeros(items.length)
  for (const id of t.order) list[foods[id].ingredient]++
  list[0]++
  const cost = list.reduce((n, v, i) => n + Math.max(0, v - s.bag[i]) * unitCosts[i], 0)
  return { list, cost }
}
export const availableGuests = (s: State) =>
  W.guests
    .filter(
      (g) =>
        g.id < Math.min(12, 3 + Math.floor(s.totals.served / 3)) ||
        s.locations.some((l) => l.cityId === g.id) ||
        s.patrons[g.id] > 0,
    )
    .map((g) => g.id)
export const staffPhases = [[], [1], [3, 5], [6]]
export class Game {
  s: State
  events: Event[] = []
  random: () => number
  constructor(save?: State, random = Math.random) {
    this.s = save ?? initial()
    this.random = random
    if (!save) {
      this.seat(0, 0)
      this.events = []
    }
  }
  roll(n: number) {
    return Math.floor(this.random() * n)
  }
  emit(type: string, at?: number, value?: number, msg?: string) {
    const outfit = type === 'seat' || type === 'depart' ? this.s.tables[at!].outfit : undefined
    this.events.push({ type, at, value, msg, outfit })
  }
  fail(msg = L.notEnough) {
    this.emit('notice', undefined, undefined, msg)
    return false
  }
  spend(n: number) {
    if (this.s.coins < n) return this.fail(L.coin + L.notEnough)
    this.s.coins -= n
    return true
  }
  record(key: keyof Report, n = 1) {
    this.s.today[key] += n
    this.s.totals[key] += n
  }
  give(id: number, n = 1) {
    this.s.bag[id] += n
    this.emit('item', id, n)
  }
  seat(i: number, guest?: number) {
    const s = this.s,
      t = s.tables[i]
    if (!t || t.phase !== 0) return false
    const g = guest ?? s.queue.shift()
    if (g === undefined) return false
    Object.assign(t, newTable(t.style), party(s, g, i), { guest: g, phase: 1, wanted: appetite(s, g) })
    this.emit('seat', i, g)
    return true
  }
  welcome() {
    const i = this.s.tables.findIndex((t) => !t.phase)
    return i < 0 ? this.fail(L.fullShop) : this.seat(i)
  }
  setDip(ids: number[], index = -1) {
    const s = this.s
    if (s.totals.served < opensAt || !validMix(s, ids)) return false
    if (index < 0) s.counter.signature = [...ids]
    else if (s.tables[index]?.phase === 1) s.tables[index].dip = [...ids]
    else return false
    return true
  }
  refillDip(ids: number[]) {
    const s = this.s
    if (!ids.length || new Set(ids).size !== ids.length || ids.some((i) => !unlocked(s, i))) return false
    const cost = 10 * ids.length
    if (!this.spend(cost)) return false
    this.record('cost', cost)
    ids.forEach((id) => (s.counter.stock[id] += 10))
    return true
  }
  prepareDip(t: Table, auto: boolean) {
    const s = this.s,
      p = planDip(s, t)
    t.dip = []
    if (!p.ids.length) return
    if (!p.ready) {
      if (!auto) this.emit('notice', undefined, undefined, D.missing)
      return
    }
    if (p.refill.length) this.refillDip(p.refill)
    t.dip = [...p.ids]
    for (const id of t.dip) s.counter.stock[id]--
  }
  choose(i: number, id: number) {
    const s = this.s,
      t = s.tables[i]
    if (t?.phase !== 1 || !s.menu.includes(id)) return false
    return toggleFood(t, id) || this.fail(dining.full)
  }
  guide(t: Table) {
    const s = this.s,
      goal = guidedOrder(s, t)
    if (goal?.dish !== undefined && goal.dish >= 0 && !s.menu.includes(goal.dish)) return false
    fillOrder(s, t, goal ? [goal.dish] : [])
    if (goal && goal.dip >= 0 && t.dip === null && s.totals.served >= opensAt) {
      if (goal.friend)
        t.dip = D.blends.find((b) => b.ids.includes(goal.dip) && validMix(s, b.ids))?.ids.slice() ?? [
          goal.dip,
        ]
      else t.dip = [goal.dip]
    }
    return true
  }
  quick(i: number) {
    if (this.s.totals.served < 18 || this.s.tables[i]?.phase !== 1) return false
    if (!this.guide(this.s.tables[i])) return this.fail(Q.study)
    return this.act(i)
  }
  act(i: number, auto = false) {
    const s = this.s,
      t = s.tables[i]
    if (!t) return false
    switch (t.phase) {
      case 0:
        return this.seat(i)
      case 1: {
        if (auto && !this.guide(t)) fillOrder(s, t)
        if (!isReady(t)) return auto ? false : this.fail(dining.start)
        const { list, cost } = needs(s, t)
        if (cost && (!s.autoBuy || s.coins < cost))
          return auto ? false : this.fail(s.autoBuy ? L.coin + L.notEnough : L.insufficientGoods)
        s.coins -= cost
        this.record('cost', cost)
        list.forEach((n, j) => (s.bag[j] = Math.max(0, s.bag[j] - n)))
        this.prepareDip(t, auto)
        t.phase = 2
        t.remaining = auto ? Math.max(2, 6 - s.crew[1].level * 0.55) : 5
        t.perfect = auto && this.random() < s.crew[1].level * 0.12
        this.emit('boil', i)
        break
      }
      case 2:
        return false
      case 3:
        t.phase = 4
        t.remaining = 8
        this.emit('serve', i)
        break
      case 4:
        return false
      case 5:
        this.checkout(i)
        break
      case 6:
        s.tables[i] = newTable(t.style)
        this.emit('clean', i)
        break
    }
    return true
  }
  tryHeat(i: number, position: number) {
    const t = this.s.tables[i]
    if (t?.phase !== 2) return false
    if (!t.retried && this.s.pace === 0 && !inZone(position, 0)) {
      t.retried = true
      this.emit('notice', i, undefined, H.again)
      return false
    }
    this.heat(i, position)
    return true
  }
  heat(i: number, position: number) {
    const t = this.s.tables[i]
    if (t.phase !== 2) return
    t.perfect = t.perfect || inZone(position, this.s.pace)
    t.remaining = 0
    t.phase = 3
    this.emit('heat', i, Number(t.perfect), t.perfect ? G.perfect : H.ordinary)
  }
  checkout(i: number) {
    const s = this.s,
      t = s.tables[i]
    if (t.phase !== 5) return
    const bill = total(s, t),
      wage = staffCount(s) * 3,
      old = level(s)
    s.coins += bill - wage
    this.record('sales', bill)
    this.record('wage', wage)
    this.record('served')
    if (t.perfect) this.record('perfect')
    s.xp += t.perfect ? 30 : 22
    t.phase = 6
    t.paid = bill - wage
    t.order.forEach((id) => s.sold[id]++)
    s.recentOrders.unshift([...t.order])
    if (s.recentOrders.length > recentTableLimit) s.recentOrders.pop()
    const visits = ++s.patrons[t.guest]
    const location = s.locations[s.here],
      dest = city(s.here, s),
      previous = stars(s, s.here, s.localServed)
    s.localServed++
    const added = lessons.get(s.totals.served)?.filter((id) => !s.menu.includes(id))
    if (added?.length) {
      s.menu.push(...added)
      this.emit('notice', i, undefined, dining.gift + ' ×' + added.length)
    }
    if (s.localServed === expandAt(s)) this.emit('notice', i, undefined, O.newSize)
    if (t.order.includes(dest.reward)) location.specials++
    if (t.dip && matched(dest.guest, t.dip)) location.sauces++
    const match = combo(t.order, s)
    const dip = bonusFor(s, t)
    const recipe = blend(t.dip ?? [])
    if (t.dip?.length) {
      s.counter.uses++
      s.counter.earnings += dip
      if (recipe && !s.counter.found.includes(recipe.id)) {
        s.counter.found.push(recipe.id)
        this.give(2, 2)
        this.emit('notice', undefined, undefined, D.discover + ' · ' + recipe.name)
      }
    }
    const happy = !!match || likes(t) >= 2 || t.perfect || (!!recipe && matched(t.guest, t.dip ?? []))
    this.advance({ kind: 'checkout', table: t, happy })
    s.review = {
      dip,
      guest: t.guest,
      outfit: t.outfit,
      matched: likes(t),
      perfect: t.perfect,
      combo: match?.id ?? -1,
      local: localBonus(s, t),
      pairs: activePairs(s).length * 3,
      regular: s.hearts[t.guest] >= 3,
      net: t.paid,
      happy,
    }
    if (happy && s.hearts[t.guest] < 3) {
      s.hearts[t.guest]++
      if (s.hearts[t.guest] === 3)
        this.emit('notice', undefined, undefined, W.guests[t.guest].name + ' · ' + C.familiar)
    }
    if (match && !s.discovered.includes(match.id)) {
      s.discovered.push(match.id)
      this.give(2, 2)
      this.emit('notice', undefined, undefined, C.first + ' · ' + match.name)
    }
    this.emit('depart', i, t.guest)
    this.emit('cash', i, t.paid)
    this.emit('insight', undefined, insightRates.table + (t.perfect ? insightRates.perfect : 0))
    if (visits === 1 || visits === 3) this.emit('story', t.guest * 2 + Number(visits === 3))
    const drop = [2, 4, 2, 5, 3, 2][this.roll(6)]
    s.bag[drop]++
    this.emit('drop', i, drop)
    if (old < level(s)) {
      s.coins += 80
      s.bag[2] += 3
      s.bag[3]++
      s.bag[5]++
      this.emit('level', undefined, level(s))
    }
    const rank = stars(s, s.here, s.localServed)
    if (previous < rank)
      this.emit('notice', undefined, undefined, rank === 3 ? Post.newCard : Post.promote + ' ★' + rank)
    if (D.ingredients.some((i) => i.unlock === s.totals.served))
      this.emit('notice', undefined, undefined, s.totals.served === opensAt ? D.open : D.new)
    if (s.today.served === 12) {
      s.history.unshift({ ...s.today })
      s.history.length = Math.min(30, s.history.length)
      const revenue = daily(s)
      s.coins += revenue
      s.dividends += revenue
      s.day++
      s.today = report()
      s.bag[2] += 4
      s.bag[5]++
      this.emit('day', undefined, s.day)
    }
  }
  tick(dt: number) {
    const s = this.s
    if (!s.started) return
    s.spawn = Math.max(0, s.spawn - dt)
    if (s.spawn <= 0 && s.queue.length < 3) {
      const next = s.next++
      const pool = availableGuests(s)
      s.queue.push(arrival(s, pool, city(s.here, s).guest, next))
      s.spawn = Math.max(4.2, [14, 10, 7][s.pace] - Math.max(0, s.tables.length - 4) * 1.4 - charm(s) / 50)
      this.emit('arrive')
    }
    for (const [i, t] of s.tables.entries()) {
      if (t.phase === 2 || t.phase === 4) {
        t.remaining = Math.max(0, t.remaining - dt)
        if (!t.remaining) {
          t.phase++
          this.emit(t.phase === 3 ? 'ready' : 'bill', i)
        }
      } else if (t.phase === 1 || t.phase === 3) {
        t.patience -= dt * [0, 1, 1.5][s.pace]
        if (t.patience <= 0) {
          this.record('lost')
          t.phase = 6
          this.emit('depart', i, t.guest)
          this.emit('left', i, undefined, G.wait)
        }
      }
    }
    for (const [j, c] of s.crew.entries()) {
      if (!c.level) continue
      c.wait = Math.max(0, c.wait - dt)
      c.lazy = Math.max(0, c.lazy - dt)
      if (c.wait > 0 || c.lazy > 0) continue
      c.target = -1
      const i =
        j === 0
          ? s.queue.length
            ? s.tables.findIndex((t) => !t.phase)
            : -1
          : (staffPhases[j]
              .map((p) =>
                s.tables.reduce(
                  (best, t, k) =>
                    t.phase === p && (best < 0 || s.tables[best].patience > t.patience) ? k : best,
                  -1,
                ),
              )
              .find((x) => x >= 0) ?? -1)
      if (i < 0) continue
      if (!this.act(i, true)) {
        c.wait = 1
        continue
      }
      c.jobs++
      c.wait = (4.4 - 0.6 * c.level) * (j === 2 ? 0.74 : 1)
      c.target = i
      if (c.jobs % (6 + c.level) === 0) {
        c.lazy = 14 - 1.5 * c.level
        c.target = -1
        this.emit('lazy', j)
      }
    }
  }
  hire(j: number) {
    const c = this.s.crew[j]
    if (this.s.totals.served >= hireAt[j] && !c.level && this.spend(hireCosts[j])) {
      c.level = 1
      this.emit('hire', j)
    }
  }
  train(j: number) {
    const s = this.s,
      c = s.crew[j]
    if (!c.level || c.level >= 5) return
    if (!s.bag[3]) return this.fail(items[3].name + L.notEnough)
    if (!this.spend(trainCost(c.level))) return
    s.bag[3]--
    c.level++
    c.lazy = 0
    this.emit('train', j)
  }
  wake(j: number) {
    const c = this.s.crew[j]
    if (c.lazy > 0) {
      c.lazy = 0
      c.wait = 0
      this.emit('wake', j)
    }
  }
  research(pot: Kitchen) {
    const s = this.s
    if (!(pot instanceof Kitchen)) return false
    const note = pot.note()
    if (!note || !canStudy(s, note.id) || s.menu.includes(note.id)) return this.fail(researchText.cancelled)
    const { id, sides } = note
    const missing = shortage(s, id, undefined, sides)
    if (missing) return this.fail(missing + L.notEnough)
    const cost = trial(id)
    s.coins -= cost.coins
    s.insightSpent += cost.insight
    s.bag[2] -= cost.scrolls
    s.bag[cost.ingredient] -= cost.amount
    for (const i of sides) s.bag[i]--
    s.notebook.push(note)
    s.menu.push(id)
    pot.phase = 'saved'
    this.emit('learn', id, 1)
    return true
  }
  buy(id: number, n: number) {
    const cost = n * unitCosts[id]
    if (!market.includes(id) || n <= 0 || !this.spend(cost)) return
    if (id < 2 || id >= 6) this.record('cost', cost)
    this.give(id, n)
  }
  gift() {
    const s = this.s
    if (!s.bag[5]) return this.fail()
    s.bag[5]--
    this.give([2, 2, 3, 4][this.roll(4)], 2 + this.roll(3))
    this.give(6 + this.roll(8), 3)
  }
  advance(event: TaskEvent) {
    if (applyProgress(this.s, event)) this.emit('notice', undefined, undefined, Q.new)
  }
  begin(i: number, choice: number) {
    const s = this.s,
      arc = s.arcs[i]
    if (!canBegin(s, i) || arc.done || localId(s) !== i || ![0, 1].includes(choice)) return false
    arc.choice = choice
    s.pinned = i
    const task = objective(s, i)
    if (task?.kind === 'prop' && s.props.some((p) => p.id === task.goal))
      this.advance({ kind: 'prop', id: task.goal })
    return true
  }
  finish(i: number) {
    const s = this.s,
      arc = s.arcs[i]
    if (!arc || !arc.done || arc.choice < 0 || finished(s, i)) return false
    const r = rewardFor(arc.answers.length, arc.choice)
    arc.answers.push(arc.choice)
    arc.choice = -1
    arc.done = false
    if (s.pinned === i) s.pinned = -1
    this.give(r.id, r.quantity)
    s.coins += r.coins
    this.emit('delivery', undefined, r.coins)
    if (finished(s, i)) this.emit('notice', undefined, undefined, quests[i].title + ' · ' + Q.finished)
    return true
  }
  inviteLocal(i: number) {
    const s = this.s
    if (branchFor(s, i) !== s.here) return false
    const id = B.cities[i].guest
    if (s.tables.some((t) => t.guest === id && t.phase > 0 && t.phase < 6)) return this.fail(Q.atTable)
    if (!s.queue.includes(id) && s.queue.length >= 3) return this.fail(Q.arrange)
    s.queue = s.queue.filter((v) => v !== id)
    s.queue.unshift(id)
    this.emit('notice', undefined, undefined, Q.invited)
    s.started = true
    return true
  }
  collectStory(id: number, choice: number) {
    const s = this.s
    if (!pending(s).includes(id) || ![0, 1].includes(choice)) return
    s.choices[id] = choice
    this.give(choice === 0 ? 2 : 3, choice === 0 ? 3 : 2)
  }
  claim() {
    const s = this.s
    if (progress(s)[s.tasks] >= target(s.tasks)) {
      s.tasks++
      s.coins += 80
      this.give(5)
      this.give(2, 2)
    }
  }
  expand() {
    const s = this.s
    if (s.localServed < expandAt(s) || s.tables.length >= 6 || !this.spend(expandCost(s))) return false
    s.tables.push(newTable())
    this.emit('notice', undefined, undefined, O.expand)
    return true
  }
  purchase(id: number) {
    const s = this.s
    if (s.owned.includes(id)) return true
    if (!W.decor[id] || s.totals.served < W.decor[id].unlock) return false
    if (!this.spend(decorCosts[id])) return false
    s.owned.push(id)
    if (id >= 3) this.place(id)
    return true
  }
  place(id: number) {
    const s = this.s
    if (id < 3 || !s.owned.includes(id)) return false
    s.props = arranged([...s.props.map((p) => p.id), id])
    this.advance({ kind: 'prop', id })
    return true
  }
  pair(i: number) {
    const pair = C.pairs[i]
    if (!pair || !pair.ids.every((id) => this.s.owned.includes(id))) return false
    pair.ids.forEach((id) => this.place(id))
    return true
  }
  tidy() {
    this.s.props = dress(this.s)
    this.s.props.forEach((p) => this.advance({ kind: 'prop', id: p.id }))
  }
  switchStore(id: number) {
    const next = this.s.remote.find((b) => b.id === id)
    if (!next) return false
    visit(this.s, next)
    return true
  }
  openStore() {
    const s = this.s,
      { n, ready, cost } = growth(s)
    if (!ready || !this.spend(cost)) return false
    const branch = city(n, s),
      free = openingGift(s, n)
    if (free !== undefined) s.menu.push(free)
    else s.bag[2] += 5
    s.locations.push(newLocation(branch.id))
    visit(s, {
      id: n,
      featured: [...s.featured],
      signature: [...s.counter.signature],
      theme: s.themes[n % s.themes.length],
      tables: [newTable(), newTable()],
      queue: [branch.guest],
      spawn: 4,
      next: n + 1,
      served: 0,
      props: [],
    })
    s.started = true
    this.emit(
      'notice',
      undefined,
      undefined,
      B.arrived + ' ' + (free !== undefined ? foods[free].name : items[2].name + ' ×5'),
    )
    return true
  }
  theme(id: number) {
    const s = this.s,
      t = S.themes[id]
    if (!t || s.tables.length < 3 || s.totals.served < t.unlock) return false
    if (!s.themes.includes(id)) {
      if (!this.spend(t.cost)) return false
      s.themes.push(id)
    }
    s.theme = id
    return true
  }
  invite(i: number) {
    const s = this.s
    if (s.hearts[i] < 3) return false
    if (s.queue.length >= 3 || s.queue.includes(i) || s.tables.some((t) => t.guest === i && t.phase < 6))
      return this.fail(C.busy)
    s.queue.unshift(i)
    return true
  }
  setCombo(i: number) {
    if (this.s.totals.served < C.combos[i].unlock) return false
    const ids = C.combos[i].groups.map((g) => this.s.menu.find((id) => foods[id].group === g))
    if (ids.includes(undefined)) return false
    for (const id of ids as number[]) this.s.featured[foods[id].type] = id
    return true
  }
  sell(i: number) {
    if (!market.includes(i) || !this.s.bag[i]) return false
    this.s.bag[i]--
    const paid = Math.floor(unitCosts[i] / 2)
    this.s.coins += paid
    this.emit('delivery', undefined, paid)
    return true
  }
  plant(i: number, crop: number, now = Date.now()) {
    const p = sow(this.s, i, crop, now)
    if (!p) return
    this.s.plots[i] = p
    if (p.paired) this.emit('notice', i, undefined, crops[crop].name + ' · ' + orchardText.friend + ' +2')
  }
  water(i: number, now = Date.now()) {
    const p = this.s.plots[i]
    if (p && p.crop >= 0 && !p.watered && !p.fed && p.until > now) {
      p.watered = true
      p.until -= waterBonus * 1000
    }
  }
  fertilize(i: number, now = Date.now()) {
    const { orchard, plots } = this.s,
      p = plots[i]
    if (!p || p.crop < 0 || p.watered || p.fed || p.until <= now || !orchard.compost) return false
    p.fed = true
    orchard.compost--
    return true
  }
  setTrap(id: number, now = Date.now()) {
    const s = this.s,
      b = bait[id]
    if (s.totals.served < gardenAt || !b || s.orchard.trap || s.bag[b.item] < b.cost) return false
    s.bag[b.item] -= b.cost
    s.orchard.trap = { bait: id, until: now + b.seconds * 1000 }
    this.emit('notice', undefined, undefined, orchardText.put)
    return true
  }
  collectTrap(now = Date.now()) {
    const s = this.s,
      trap = s.orchard.trap
    if (!trap || !readyTrap(s, now)) return false
    this.give(6, bait[trap.bait].amount)
    s.orchard.trap = null
    return true
  }
  harvest(i: number, now = Date.now()) {
    const s = this.s,
      p = s.plots[i]
    if (!p || p.crop < 0 || p.until > now) return
    const crop = crops[p.crop]
    this.give(crop.item, crop.amount + bonus(p))
    this.give(6 + this.roll(8), 4)
    this.advance({ kind: 'crop', id: p.crop })
    s.harvests++
    const count = ++s.orchard.picked[p.crop]
    if (s.harvests % 2 === 0) s.orchard.compost = Math.min(6, s.orchard.compost + 1)
    if (skill(count) > skill(count - 1))
      this.emit(
        'notice',
        i,
        undefined,
        orchardText.upToast.replace('{name}', crop.name).replace('{n}', String(skill(count))),
      )
    const seed = crops.find((v) => v.unlock === s.harvests)
    if (seed) this.emit('notice', i, undefined, orchardText.unlockToast.replace('{name}', seed.name))
    this.emit('insight', undefined, insightRates.harvest)
    s.plots[i] = { ...emptyPlot(), last: p.crop }
  }
  pet(now = Date.now()) {
    const s = this.s
    if (s.catUntil || s.petUntil > now) return
    s.petUntil = now + 60000
    this.give([2, 3, 4, 5][this.roll(4)])
  }
  request() {
    const s = this.s,
      n = s.deliveries + s.rerolls
    const feast = s.totals.served >= 48 && (s.feasts === 0 || s.deliveries % 3 === 0)
    const pool = availableGuests(s),
      guest = pool[(n * 5 + 1) % pool.length]
    const taste = guestTaste[guest]
    const kind = (n * 3 + Math.floor(n / 4)) % 4
    const valid = [0, 1, 2, 3].filter((k) => foods.some((f) => f.type === k && f.taste === taste))
    const type = valid.includes(kind) ? kind : valid[0]
    const types = feast ? [0, 1, 2, 3] : [type]
    const goal = feast ? Math.min(valid.length, 2 + Number(s.feasts >= 3)) : 1
    const suggestions = types.map(
      (k) =>
        s.menu.find((id) => foods[id].type === k && foods[id].taste === taste) ??
        s.menu.find((id) => foods[id].type === k)!,
    )
    return { guest, feast, taste, types, goal, suggestions, bonus: feast ? 185 : 65 }
  }
  reroll() {
    const s = this.s
    if (s.rerolled !== s.totals.served) {
      s.rerolled = s.totals.served
      s.rerolls++
    }
  }
  deliver(ids: number[]) {
    const s = this.s,
      r = this.request()
    if (
      s.totals.served < 18 ||
      s.lastJob === s.totals.served ||
      ids.length !== r.types.length ||
      ids.some((id, j) => !s.menu.includes(id) || foods[id].type !== r.types[j]) ||
      ids.filter((id) => foods[id].taste === r.taste).length < r.goal
    )
      return false
    const { list, cost } = needs(s, { ...newTable(), order: ids })
    if (cost && (!s.autoBuy || s.coins < cost)) return this.fail(L.insufficientGoods)
    s.coins -= cost
    this.record('cost', cost)
    list.forEach((n, i) => (s.bag[i] = Math.max(0, s.bag[i] - n)))
    const amount = ids.reduce((sum, id) => sum + price(s, id), r.bonus)
    ids.forEach((id) => s.sold[id]++)
    s.coins += amount
    this.record('sales', amount)
    s.lastJob = s.totals.served
    s.deliveries++
    this.emit('insight', undefined, insightRates.delivery)
    this.advance({ kind: 'delivery', id: 0 })
    if (r.feast) {
      s.feasts++
      this.give(3, 2)
    }
    this.give(2, r.feast ? 10 : 4)
    this.emit('delivery', undefined, amount)
    return true
  }
  cat(now = Date.now()) {
    const s = this.s
    if (s.catUntil > now) return
    if (s.catUntil) {
      s.catUntil = 0
      this.give(5, 2)
      this.give(2, 4)
      this.advance({ kind: 'cat', id: 0 })
    } else if (s.bag[4]) {
      s.bag[4]--
      s.catUntil = now + 90000
    } else this.fail(items[4].name + L.notEnough)
  }
}
