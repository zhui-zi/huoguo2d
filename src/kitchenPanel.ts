import type { Panels } from './panels.ts'
import type { Kitchen } from './kitchen.ts'
import type { State } from './game.ts'
import { L, foods, items } from './data.ts'
import { gardenAt } from './garden.ts'
import { bodyTarget, finishStage, pantry, drinkPantry, shortage, strength, trial } from './research.ts'
import { btn, coin, dish, img, item, svg } from './ui.ts'
import { methodNames, trialReading } from './researchPanel.ts'
import { startButton, workActions, workGauge, workHint, workRule, workSurface } from './stationPanel.ts'
import words from './stations.json' with { type: 'json' }
import k from './kitchen.json' with { type: 'json' }
import research from './research.json' with { type: 'json' }

export const ingredientIcon = (i: number) =>
  `<i class="ingredientIcon" style="background-position:${((i % 4) * 100) / 3}% ${Math.floor(i / 4) * 50}%"></i>`
function ingredient(pot: Kitchen, i: number) {
  const prepared = drinkPantry.indexOf(i) - 3
  if (pot.station === 'drinks' && prepared >= 0)
    return '<i class="ingredientIcon garnish g' + prepared + '"></i>'
  return ingredientIcon(pantry.indexOf(i))
}
const label = (pot: Kitchen, i: number) =>
  pot.station === 'drinks' ? words.drinkLabels[drinkPantry.indexOf(i)] : k.raw[pantry.indexOf(i)]

function prompt(pot: Kitchen, levels: number[]) {
  const main = pot.parts[0]
  if (pot.phase !== 'mix') return workHint(pot)
  if (!pot.parts.length)
    return pot.free ? k.first : k.startWith.replace('{name}', items[trial(pot.target).ingredient].name)
  if (!pot.free && main !== trial(pot.target).ingredient)
    return k.wrongMain.replace('{name}', items[trial(pot.target).ingredient].name)
  if (!levels.length) return k.tryOther
  if (!pot.body) return k.second
  if (levels.includes(pot.body)) return pot.station === 'stove' ? k.matched : words[pot.station].matched
  if (pot.free) return k.noMatch
  const delta = levels[0] - pot.body
  return (delta > 0 ? k.low : k.high).replace('{n}', String(Math.abs(delta)))
}

function pantryTray(s: State, pot: Kitchen) {
  const options = pot.tray.map((i) => {
    const index = pot.parts.indexOf(i)
    const stock = s.bag[i]
    const wanted = !pot.parts.length && pot.canStart(i)
    const title =
      index >= 0
        ? k.remove.replace('{name}', items[i].name)
        : items[i].name + ' · ' + k.body + ' ' + strength[i] + ' · ' + L.stock + ' ' + stock
    const qty =
      stock >= 10000
        ? stock.toLocaleString('zh-CN', { notation: 'compact', maximumFractionDigits: 0 })
        : stock
    return `<button type="button" data-a="raw:${i}" class="raw${wanted ? ' wanted' : ''}${stock ? '' : ' depleted'}${stock >= 100 ? ' highStock' : ''}" aria-pressed="${index >= 0}" aria-label="${title}">
      <span class="rawStock">×${qty}</span>${ingredient(pot, i)}<b>${label(pot, i)}</b>
      <span class="rawStrength">${svg('Droplet')}${strength[i]}</span>
      ${index >= 0 ? `<em>${index === 0 ? k.main : k.side}</em>` : ''}</button>`
  })
  return `<div class="pantry${options.length === 7 ? ' compactTray' : ''}">${options.join('')}</div>`
}

function target(pot: Kitchen, choices: number[], levels: number[]) {
  if (pot.tasted) {
    const f = foods[pot.result]
    return `<div class="targetDish resultDish">${dish(f.id)}<div><small>${pot.phase === 'saved' ? k.taken : k.perfect} · ${L.tastes[f.taste]}</small><strong>${f.name}</strong></div>${svg('Check')}</div>`
  }
  if (pot.free) {
    const candidates = choices
      .map((id, i) =>
        id < 0 ? '' : `<span>${dish(id, 'mini')}${methodNames(pot.station)[i]} · ${foods[id].name}</span>`,
      )
      .join('')
    return `<div class="freeDish">${candidates || (pot.parts.length && levels.length ? k.freeHints + ' ' + levels.join(' / ') : k.freeStart[pot.type])}</div>`
  }
  const id = pot.target,
    f = foods[id]
  return `<div class="targetDish">${dish(id)}<div><small>${L.tastes[f.taste]} · ${methodNames(pot.station)[finishStage(id)]}</small>
   <strong>${f.name}</strong></div><span>${ingredient(pot, f.ingredient)}${k.main} · ${label(pot, f.ingredient)}</span></div>`
}

function payment(s: State, pot: Kitchen) {
  const id = pot.result,
    c = trial(id),
    f = foods[id]
  const ingredients = [[c.ingredient, c.amount], ...pot.sides.map((i) => [i, 1])]
  if (pot.phase === 'saved')
    return `<div class="potNote"><b>${svg('BookOpen')} ${k.saved}</b><p>${f.desc}</p>
    ${ingredients.map(([i]) => `<span>${ingredient(pot, i)}${label(pot, i)}</span>`).join(' ＋ ')} · ${trialReading(pot.record())}</div>`
  const short = shortage(s, id, undefined, pot.sides)
  return `<div class="potNote"><b>${k.cost}</b>
    <div class="potCosts"><span>${coin(c.coins)}</span><span>${img('insight', '', 'mini')}${research.insight} ×${c.insight}</span><span>${item(2)}${research.scroll} ×${c.scrolls}</span></div>
    <div class="potCosts">${ingredients.map(([i, n]) => `<span class="${s.bag[i] < n ? 'short' : ''}">${ingredient(pot, i)}${label(pot, i)} ×${n}</span>`).join('')}</div>
    ${short ? `<strong>${short}${L.notEnough}</strong>` : ''}</div>`
}

function controls(s: State, pot: Kitchen, matched: boolean) {
  const supply =
    btn('bag:1', img('icons', 4, 'mini') + k.bag, 'shopLink') +
    (s.totals.served >= gardenAt ? btn('garden', svg('Sprout') + k.garden, 'shopLink') : '')
  const adjust = btn('adjustPot', k.adjust)
  switch (pot.phase) {
    case 'mix':
      return supply + startButton(pot.station, !matched)
    default:
      return workActions(pot)
    case 'tasted': {
      const missing = shortage(s, pot.result, undefined, pot.sides)
      return adjust + (missing ? supply : btn('savePot', svg('BookOpen') + k.success, 'primary'))
    }
    case 'saved':
      return (
        btn('leavePot', k.stop) +
        (pot.next || pot.free
          ? btn('nextPot', (pot.free ? k.another : k.next) + svg('ChevronRight'), 'primary')
          : '')
      )
  }
}

export function kitchenPanel(ui: Panels) {
  const { s } = ui,
    pot = ui.kitchen!
  const path = ui.kitchenAttempt ? '?retry=' + ui.kitchenAttempt : ''
  const mixing = pot.phase === 'mix'
  const { choices, levels } = mixing ? pot.options(s) : { choices: pot.choices, levels: [] }
  const matched = choices.some((i) => i >= 0)
  const station = pot.station
  const title = station === 'stove' ? k.title : words[station].title
  const count = pot.ids.length > 1 ? pot.cursor + 1 + ' / ' + pot.ids.length : ''
  const parts = pot.parts
    .map((i, j) => {
      const inner = ingredient(pot, i) + (j ? k.side : k.main) + ' · ' + label(pot, i)
      return mixing
        ? btn('raw:' + i, inner + svg('Close'), 'inPot', false, k.remove.replace('{name}', items[i].name))
        : `<span class="inPot">${inner}</span>`
    })
    .join('')
  const desired = pot.free ? levels.join('/') : String(bodyTarget(pot.target))
  const info = mixing
    ? `<div class="strengthInfo">
   <b>${svg('Droplet')}${k.body} ${pot.body}</b>
   <span class="drops">${Array.from({ length: 6 }, (_, i) => `<i class="${i < pot.body ? 'active' : ''} ${levels.includes(i + 1) ? 'level' : ''}"></i>`).join('')}</span>
   <strong>${desired ? k.target + ' ' + desired : k.side}</strong>${btn('emptyPot', svg('RotateCcw'), 'emptyPot', !parts, k.empty)}</div>`
    : ''
  const help = ui.kitchenHelp
    ? `<div class="potHelp"><article><h2>${k.helpTitle}</h2><p>${words.commonGuide}</p><p>${station === 'stove' ? k.guide : words[station].guide}</p>${pot.free ? `<p>${k.freeGuide}</p>` : pot.ids.length > 1 ? `<p>${research.batchGuide}</p>` : ''}${btn('potHelp', L.ok, 'primary block')}</article></div>`
    : ''
  return `<section class="panel kitchen" role="dialog" aria-modal="true" aria-label="${title}" data-phase="${pot.phase}" data-station="${station}" style="--stove:url(/art/kitchen/${station}.webp${path});--raw:url(/art/kitchen/food.webp${path});--garnish:url(/art/kitchen/garnish.webp${path})">
    <div class="body" ${help ? 'inert' : ''}>
      <div class="stove">
        <div class="kitchenView">
          <img class="copper" src="/art/kitchen/${station}.webp${path}" alt="" draggable="false">
          <canvas class="broth" width="1152" height="768" aria-hidden="true"></canvas>${workSurface(pot)}
        </div>
        ${btn('retryStove', k.retryStove, 'retryStove')}<div class="potHeader">${btn('leavePot', svg('ArrowLeft'), 'potBack', false, L.back)}<h1>${title}</h1>${count ? `<span>${count}</span>` : ''}${btn('potHelp', svg('CircleHelp'), 'potInfo', false, L.howToPlay)}</div>
        <div class="potParts">${parts || `<span class="potIntro">${station === 'stove' ? k.startCue : words[station].cue}</span>`}</div>
      </div>
      <div class="worktop">
       <div class="potRecipe">${target(pot, choices, levels)}</div>
       ${info}
       <div class="potFeedback" role="status">${prompt(pot, levels)}</div>
       ${mixing ? pantryTray(s, pot) : pot.tasted ? payment(s, pot) : workGauge(pot)}
       <div class="potControls">${controls(s, pot, matched)}</div>
       <div class="potRule">${workRule(pot)}</div>
      </div>
    </div>${help}</section>`
}
