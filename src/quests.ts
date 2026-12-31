import quests from './quests.json' with { type: 'json' }
import Q from './chronicle.json' with { type: 'json' }
import { D } from './condiments.ts'
import { B, city, required } from './chain.ts'
import { foods, W } from './data.ts'
import { crops, gardenAt } from './garden.ts'
import type { State, Table } from './game.ts'

export { Q, quests }
export type Task = { kind: string; goal: number }
export type TaskEvent =
  | { kind: 'checkout'; table: Table; happy: boolean }
  | { kind: 'crop' | 'prop' | 'cat' | 'delivery'; id: number }
export const freshArc = () => ({ seen: false, answers: [] as number[], choice: -1, done: false })
export const taleState = () => ({ arcs: quests.map(() => freshArc()), pinned: -1 })
export const finished = (s: State, i: number) => s.arcs[i].answers.length === quests[i].steps.length
export const localId = (s: State) => city(s.here, s).id
export const localStoryBonus = (s: State) => (finished(s, localId(s)) ? 12 : 0)
export const branchFor = (s: State, i: number) =>
  localId(s) === i ? s.here : s.locations.findIndex((v) => v.cityId === i)
export function objective(s: State, i: number): Task | undefined {
  const arc = s.arcs[i]
  return arc && arc.choice >= 0 ? quests[i].steps[arc.answers.length]?.[arc.choice] : undefined
}
export function requiredFood(i: number, t: Task) {
  if (t.kind === 'food') return t.goal
  if (t.kind === 'platter' || t.kind === 'local') return B.cities[i].reward
  return -1
}
export function taskLabel(i: number, t: Task) {
  const dish = foods[requiredFood(i, t)]?.name
  const v = t.goal
  const dip = D.ingredients[v]?.name ?? ''
  const prop = W.decor[v]?.name
  const crop = crops[v]?.name
  const name = dish ?? (t.kind === 'crop' ? crop : t.kind === 'prop' ? prop : dip)
  return Q.targets[t.kind as keyof typeof Q.targets]
    .replace('{guest}', W.guests[B.cities[i].guest].name)
    .replace('{item}', name)
    .replace('{dip}', dip)
}
export function chapterAt(s: State, i: number) {
  const stage = s.arcs[i].answers.length
  const unlocks = (quests[i].steps[stage] ?? []).map((t) => {
    if (t.kind === 'food') return required(t.goal)
    if (t.kind === 'delivery') return 18
    if (t.kind === 'prop') return W.decor[t.goal].unlock
    if (t.kind === 'dip' || t.kind === 'platter') return D.ingredients[t.goal].unlock
    if (t.kind === 'crop') return gardenAt
    return 0
  })
  return Math.max(...unlocks, [1, 6, 8, 12, 15, 18, 24, 30][stage] ?? 0)
}
export function canBegin(s: State, i: number) {
  const arc = s.arcs[i]
  return !!arc && arc.seen && !finished(s, i) && branchFor(s, i) >= 0 && s.totals.served >= chapterAt(s, i)
}
export const nextStory = (s: State) => {
  const reward = s.arcs.findIndex((a) => a.done)
  if (reward >= 0) return reward
  if (s.pinned >= 0) return s.pinned
  const i = localId(s)
  return canBegin(s, i) ? i : -1
}
export const rewardFor = (stage: number, choice: number) => ({
  id: choice ? 3 : 2,
  quantity: choice ? 1 + Math.floor(stage / 3) : 3 + stage,
  coins: 30 + stage * 10,
})
export const personal = (t: Task) => !['crop', 'cat', 'delivery', 'prop'].includes(t.kind)
export function guidedOrder(s: State, t: Table) {
  const i = s.pinned
  if (i < 0 || i !== localId(s) || t.guest !== B.cities[i].guest || s.arcs[i].done) return
  const task = objective(s, i)
  if (!task || !personal(task)) return
  const taste = W.guests[t.guest].taste
  const dip = task.kind === 'dip' || task.kind === 'platter' ? task.goal : task.kind === 'friend' ? taste : -1
  return {
    i,
    label: taskLabel(i, task),
    dish: requiredFood(i, task),
    dip,
    hot: task.kind === 'hot',
    friend: task.kind === 'friend',
  }
}
function meets(s: State, i: number, t: Task, event: TaskEvent) {
  if (event.kind !== 'checkout') {
    return (
      t.kind === event.kind &&
      (t.kind !== 'prop' || i === localId(s)) &&
      (t.kind === 'cat' || t.kind === 'delivery' || t.goal === event.id)
    )
  }
  const table = event.table
  if (i !== localId(s) || B.cities[i].guest !== table.guest) return false
  const served = table.order.includes(requiredFood(i, t))
  switch (t.kind) {
    case 'food':
    case 'local':
      return served
    case 'dip':
      return !!table.dip?.includes(t.goal)
    case 'platter':
      return served && table.dip?.includes(t.goal)
    case 'friend':
      return event.happy
    case 'hot':
      return table.perfect
    default:
      return false
  }
}
export function applyProgress(s: State, event: TaskEvent) {
  const i = localId(s)
  if (event.kind === 'checkout' && event.table.guest === B.cities[i].guest) s.arcs[i].seen = true
  const arc = s.arcs[s.pinned],
    task = objective(s, s.pinned)
  if (!task || arc.done || !meets(s, s.pinned, task, event)) return false
  arc.done = true
  return true
}
