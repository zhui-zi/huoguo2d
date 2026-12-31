import { canStudy, required, B, C, S } from './chain.ts'
import { crops, gardenAt } from './garden.ts'
import type { State } from './game.ts'
import { L, items, G, foods } from './data.ts'
import { insight, insightRates, shortage, researchPlan, trial } from './research.ts'
import text from './research.json' with { type: 'json' }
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

export function trialProgress(s: State, id: number, place: 'garden' | 'market') {
  const c = trial(id)
  const meter = (name: string, image: string, have: number, need: number) => {
    const count = Math.min(have, need) + '/' + need
    return `<span aria-label="${name} ${count}">${image}${count}${have >= need ? svg('Check') : ''}</span>`
  }
  const market = place === 'market'
  const ingredient =
    market || crops.some((crop) => crop.item === c.ingredient)
      ? meter(items[c.ingredient].name, item(c.ingredient), s.bag[c.ingredient], c.amount)
      : ''
  const extra = market
    ? meter(items[2].name, item(2), s.bag[2], c.scrolls)
    : meter(text.insight, spark(), insight(s), c.insight)
  return `<div class="trialProgress" role="status">${foods[id].name}${ingredient}${extra}</div>`
}

export function researchBar(s: State, plan: ReturnType<typeof researchPlan>) {
  const { cost, ids, missing } = plan
  const funds = `<div class="researchFunds">
    ${btn('combo', C.combo)}${chip(L.collect + ' ' + s.menu.length + ' / ' + foods.length)}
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
      ${labeled(L.coin, icon(8), cost.coins)}${labeled(text.insight, spark(), cost.insight)}${stock}
    </div>
    ${btn('learn10', L.develop + ' ×' + ids.length, 'primary')}
  </div>
  <details class="batchChoices">
    <summary>${text.preview}</summary>
    ${hint(text.batchGuide)}
    <div>${choices}</div>
  </details>`
  )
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
  const buy = out || s.bag[2] < c.scrolls
  const grow = out && crops.some((crop) => crop.item === c.ingredient)
  const farm = s.totals.served >= gardenAt && (grow || points < c.insight)
  const link =
    buy || farm
      ? row(buy ? btn('bag:1', text.refill) : '', farm ? btn('garden', grow ? text.grow : text.gather) : '')
      : ''
  const help = points < c.insight ? hint(text.insightHelp) : buy ? hint(text.stock) : ''
  return (
    resources + info + help + link + btn('learn:' + id, text.researching, 'primary block', !!shortage(s, id))
  )
}
