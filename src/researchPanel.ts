import { canStudy, required, B, C, S } from './chain.ts'
import { gardenAt } from './garden.ts'
import type { State } from './game.ts'
import { L, items, G, foods } from './data.ts'
import {
  bodyTarget,
  finishStage,
  recipeStation,
  stations,
  type Station,
  type RecipeNote,
  insight,
  insightRates,
  shortage,
  researchPlan,
  sideChoices,
  trial,
} from './research.ts'
import text from './research.json' with { type: 'json' }
import words from './stations.json' with { type: 'json' }
import k from './kitchen.json' with { type: 'json' }
import { after, btn, chip, dish, hint, icon, img, item, row, svg } from './ui.ts'

const spark = () => img('insight', '', 'mini')
const labeled = (name: string, image: string, value: number) =>
  `<span>${image}${name} <b>${value.toLocaleString('zh-CN')}</b></span>`
export const earnings = [
  text.earnTable.replace('{n}', String(insightRates.table)),
  text.earnPerfect.replace('{n}', String(insightRates.perfect)),
  text.earnHarvest.replace('{n}', String(insightRates.harvest)),
  text.earnJob.replace('{n}', String(insightRates.delivery)),
]

export function trialProgress(s: State, id: number, place: 'garden' | 'market', sides: number[] = []) {
  const c = trial(id)
  const meter = (name: string, image: string, have: number, need: number) => {
    const count = Math.min(have, need) + '/' + need
    return `<span aria-label="${name} ${count}">${image}${count}${have >= need ? svg('Check') : ''}</span>`
  }
  const market = place === 'market'
  const ingredient = meter(items[c.ingredient].name, item(c.ingredient), s.bag[c.ingredient], c.amount)
  const side = sides.map((i) => meter(items[i].name, item(i), s.bag[i], 1)).join('')
  const extra = market
    ? meter(items[2].name, item(2), s.bag[2], c.scrolls)
    : meter(text.insight, spark(), insight(s), c.insight)
  return `<div class="trialProgress" role="status">${foods[id].name}${ingredient}${extra}${side}</div>`
}

export const methodNames = (station: Station) => (station === 'stove' ? k.fireNames : words[station].names)
export function trialReading(note: RecipeNote) {
  const { id, station } = note
  const method = methodNames(recipeStation(id))[finishStage(id)]
  if (station === undefined) return (foods[id].type === 0 ? method : words.legacy) + ' ' + note.heat + '%'
  if (station === 'griddle')
    return (
      method + ' · ' + words.firstFace + ' ' + note.flip + '% / ' + words.secondFace + ' ' + note.heat + '%'
    )
  if (station === 'drinks') return words.drinks.metric + ' ' + note.fill + '%'
  return words[station].metric + ' · ' + method
}

export function researchBar(s: State, plan: ReturnType<typeof researchPlan>, type: number) {
  const { cost, ids, missing } = plan
  const funds = `<div class="researchFunds">
    ${btn('combo', C.combo)}${s.totals.served >= 3 ? btn('freePot', svg((['Flame', 'Slice', 'HandPlatter', 'GlassWater'] as const)[type]) + words.freeTitles[type], 'green') : ''}${chip(L.collect + ' ' + s.menu.length + ' / ' + foods.length)}
    ${labeled(text.scroll, item(2), s.bag[2])}${labeled(text.insight, spark(), insight(s))}
  </div>`
  if (s.totals.served < 3) return funds + hint(after(3) + ' · ' + G.menu)
  if (!ids.length) return funds + hint(missing ? text.noBatch : S.research)
  const stock = cost.stock.map((n, i) => (n ? labeled(items[i].name, item(i), n) : '')).join('')
  const choices = ids.map((id) => btn('recipe:' + id, dish(id, 'mini') + foods[id].name)).join('')
  return (
    funds +
    `<div class="researchBatch">
    <div class="batchCosts"><b><span class="batchMark">${svg('Check')}</span>${text.previewHeading}</b>
      ${labeled(L.coin, icon(8), cost.coins)}${labeled(text.insight, spark(), cost.insight)}${stock}<span>${k.extra}</span>
    </div>
    ${btn('learn10', words.queueTitles[type] + ' ×' + ids.length, 'primary')}
  </div>
  <details class="batchChoices">
    <summary>${text.preview}</summary>
    ${hint(text.batchGuide)}
    <div>${choices}</div>
  </details>`
  )
}

export function recordedMix(s: State, id: number) {
  const note = s.notebook.find((entry) => entry.id === id)
  if (!note) return ''
  return `<div class="recordedMix"><b>${svg('BookOpen')} ${k.saved} · ${trialReading(note)}</b>
    <div>${[trial(id).ingredient, ...note.sides].map((i) => item(i) + items[i].name).join(' ＋ ')}</div></div>`
}

export function trialDetails(s: State, id: number) {
  if (foods[id].starter && !canStudy(s, id)) return hint(after(required(id)))
  const c = trial(id)
  const points = insight(s)
  const costRow = (name: string, image: string, have: number, amount: number) =>
    `<tr class="${have < amount ? 'lacking' : ''}"><th scope="row">${image}${name}</th>
     <td>${have.toLocaleString('zh-CN')}</td><td>${amount}</td>
     <td>${have < amount ? amount - have : svg('Check')}</td></tr>`
  const resources = `<table class="trial"><thead><tr><th>${text.needed}</th><th>${text.available}</th>
    <th>${text.payment}</th><th>${text.lack}</th></tr></thead><tbody>
    ${costRow(L.coin, icon(8), s.coins, c.coins)}
    ${costRow(text.insight, spark(), points, c.insight)}
    ${costRow(items[2].name, item(2), s.bag[2], c.scrolls)}
    ${costRow(items[c.ingredient].name, item(c.ingredient), s.bag[c.ingredient], c.amount)}
  </tbody></table>`
  const info = `<div class="earnings"><b>${spark()}${text.insight}</b>
    <div>${earnings.map((line) => '<span>' + line + '</span>').join('')}</div></div>`
  if (!canStudy(s, id))
    return (
      resources + info + btn('learn:' + id, B.nextRecipe.replace('{n}', String(required(id))), 'block', true)
    )
  const out = s.bag[c.ingredient] < c.amount
  const sides = !sideChoices(id).some((mix) => mix.every((i) => s.bag[i] > 0))
  const buy = out || sides || s.bag[2] < c.scrolls
  const grow = out || sides
  const farm = s.totals.served >= gardenAt && (grow || points < c.insight)
  const link =
    buy || farm
      ? row(buy ? btn('bag:1', text.refill) : '', farm ? btn('garden', grow ? text.grow : text.gather) : '')
      : ''
  const help =
    points < c.insight ? hint(text.insightHelp) : sides ? hint(k.sideShort) : buy ? hint(text.stock) : ''
  const formula = `<div class="recordedMix"><b>${k.body} ${bodyTarget(id)} · ${methodNames(recipeStation(id))[finishStage(id)]}</b>　${k.sideRule}</div>`
  return (
    resources +
    formula +
    info +
    help +
    link +
    btn('learn:' + id, words.entry[stations.indexOf(recipeStation(id))], 'primary block', !!shortage(s, id))
  )
}
