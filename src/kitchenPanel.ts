import type { Panels } from './panels.ts'
import type { Kitchen } from './kitchen.ts'
import type { State } from './game.ts'
import { L, foods, items } from './data.ts'
import { gardenAt } from './garden.ts'
import { bodyTarget, finishStage, pantry, shortage, strength, trial, zones } from './research.ts'
import { btn, coin, dish, img, item, svg } from './ui.ts'
import k from './kitchen.json' with { type: 'json' }
import research from './research.json' with { type: 'json' }

export const ingredientIcon = (i: number) =>
  `<i class="ingredientIcon" style="background-position:${((i % 4) * 100) / 3}% ${Math.floor(i / 4) * 50}%"></i>`
const ingredient = (i: number) => ingredientIcon(pantry.indexOf(i))
const label = (i: number) => k.raw[pantry.indexOf(i)]

function prompt(pot: Kitchen, levels: number[]) {
  const main = pot.parts[0]
  if (pot.phase === 'early') return k.early
  if (pot.phase === 'late') return k.late
  if (pot.phase === 'held') return k.pauseTip
  if (pot.moving) return k.cooking
  if (pot.tasted) return k.tastes[foods[pot.result].taste]
  if (!pot.parts.length)
    return pot.free ? k.first : k.startWith.replace('{name}', items[trial(pot.target).ingredient].name)
  if (!pot.free && main !== trial(pot.target).ingredient)
    return k.wrongMain.replace('{name}', items[trial(pot.target).ingredient].name)
  if (!levels.length) return k.tryOther
  if (!pot.body) return k.second
  if (levels.includes(pot.body)) return k.matched
  if (pot.free) return k.noMatch
  const delta = levels[0] - pot.body
  return (delta > 0 ? k.low : k.high).replace('{n}', String(Math.abs(delta)))
}

function pantryTray(s: State, pot: Kitchen) {
  const options = pantry.map((i) => {
    const index = pot.parts.indexOf(i)
    const stock = s.bag[i]
    const wanted = !pot.parts.length && !pot.free && i === trial(pot.target).ingredient
    const title =
      index >= 0
        ? k.remove.replace('{name}', items[i].name)
        : items[i].name + ' · ' + k.body + ' ' + strength[i] + ' · ' + L.stock + ' ' + stock
    const qty =
      stock >= 10000
        ? stock.toLocaleString('zh-CN', { notation: 'compact', maximumFractionDigits: 0 })
        : stock
    return `<button type="button" data-a="raw:${i}" class="raw${wanted ? ' wanted' : ''}${stock ? '' : ' depleted'}${stock >= 100 ? ' highStock' : ''}" aria-pressed="${index >= 0}" aria-label="${title}">
      <span class="rawStock">×${qty}</span>${ingredient(i)}<b>${label(i)}</b>
      <span class="rawStrength">${svg('Droplet')}${strength[i]}</span>
      ${index >= 0 ? `<em>${index === 0 ? k.main : k.side}</em>` : ''}</button>`
  })
  return `<div class="pantry">${options.join('')}</div>`
}

function target(pot: Kitchen, choices: number[], levels: number[]) {
  if (pot.tasted) {
    const f = foods[pot.result]
    return `<div class="targetDish resultDish">${dish(f.id)}<div><small>${pot.phase === 'saved' ? k.taken : k.perfect} · ${L.tastes[f.taste]}</small><strong>${f.name}</strong></div>${svg('Check')}</div>`
  }
  if (pot.free) {
    const candidates = choices
      .map((id, i) => (id < 0 ? '' : `<span>${dish(id, 'mini')}${k.fireNames[i]} · ${foods[id].name}</span>`))
      .join('')
    return `<div class="freeDish">${candidates || (pot.parts.length && levels.length ? k.freeHints + ' ' + levels.join(' / ') : k.freeStart)}</div>`
  }
  const id = pot.target,
    f = foods[id]
  return `<div class="targetDish">${dish(id)}<div><small>${L.tastes[f.taste]} · ${k.fireNames[finishStage(id)]}</small>
   <strong>${f.name}</strong></div><span>${ingredient(f.ingredient)}${k.main} · ${label(f.ingredient)}</span></div>`
}

function heatGauge(pot: Kitchen) {
  return `<div class="fireGauge">
  <div class="heatNames">${k.fireNames.map((label, i) => `<span class="${pot.choices[i] >= 0 ? 'on' : ''}">${label}</span>`).join('')}</div>
  <div class="fireTrack">${zones.map(({ start, end }, i) => (pot.choices[i] < 0 ? '' : `<i style="left:${start}%;width:${end - start}%"></i>`)).join('')}
    <b id="potNeedle" style="left:${pot.heat}%">${svg('Flame')}</b>
  </div>
  <div class="heatReading">${k.heat} <output id="potHeat">${Math.round(pot.heat)}%</output></div></div>`
}

function payment(s: State, pot: Kitchen) {
  const id = pot.result,
    c = trial(id),
    f = foods[id]
  const ingredients = [[c.ingredient, c.amount], ...pot.sides.map((i) => [i, 1])]
  if (pot.phase === 'saved')
    return `<div class="potNote"><b>${svg('BookOpen')} ${k.saved}</b><p>${f.desc}</p>
    ${ingredients.map(([i]) => `<span>${ingredient(i)}${label(i)}</span>`).join(' ＋ ')} · ${k.fireNames[finishStage(id)]} ${Math.round(pot.heat)}%</div>`
  const short = shortage(s, id, undefined, pot.sides)
  return `<div class="potNote"><b>${k.cost}</b>
    <div class="potCosts"><span>${coin(c.coins)}</span><span>${img('insight', '', 'mini')}${research.insight} ×${c.insight}</span><span>${item(2)}${research.scroll} ×${c.scrolls}</span></div>
    <div class="potCosts">${ingredients.map(([i, n]) => `<span class="${s.bag[i] < n ? 'short' : ''}">${ingredient(i)}${label(i)} ×${n}</span>`).join('')}</div>
    ${short ? `<strong>${short}${L.notEnough}</strong>` : ''}</div>`
}

function controls(s: State, pot: Kitchen, matched: boolean) {
  const supply =
    btn('bag:1', img('icons', 4, 'mini') + k.bag, 'shopLink') +
    (s.totals.served >= gardenAt ? btn('garden', svg('Sprout') + k.garden, 'shopLink') : '')
  const adjust = btn('adjustPot', k.adjust)
  switch (pot.phase) {
    case 'mix':
      return supply + btn('firePot', svg('Flame') + k.fire, 'primary', !matched)
    case 'cooking':
    case 'held': {
      const hot = pot.stage >= 0
      return (
        adjust +
        btn(pot.moving ? 'holdPot' : 'firePot', pot.moving ? k.hold : k.resume) +
        btn(
          'tastePot',
          ingredientIcon(10) + '<span>' + (hot ? k.readyNow : k.taste) + '</span>',
          'primary ladle' + (hot ? ' hot' : ''),
        )
      )
    }
    case 'early':
    case 'late':
      return adjust + btn('firePot', svg('Flame') + (pot.phase === 'late' ? k.again : k.resume), 'primary')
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
  const title = pot.free ? k.free : pot.ids.length > 1 ? k.queueTitle : k.title
  const count = pot.ids.length > 1 ? pot.cursor + 1 + ' / ' + pot.ids.length : ''
  const parts = pot.parts
    .map((i, j) => {
      const inner = ingredient(i) + (j ? k.side : k.main) + ' · ' + label(i)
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
    ? `<div class="potHelp"><article><h2>${k.helpTitle}</h2><p>${k.guide}</p><p>${k.help}。${k.sideRule}</p><p>${k.freeGuide}</p><p>${research.batchGuide}</p>${btn('potHelp', L.ok, 'primary block')}</article></div>`
    : ''
  const spoon =
    pot.moving || pot.phase === 'held'
      ? btn('tastePot', '', 'spoonHit', false, k.taste) + btn('tastePot', '', 'tasteSurface', false, k.taste)
      : ''
  return `<section class="panel kitchen" role="dialog" aria-modal="true" aria-label="${title}" data-phase="${pot.phase}" style="--stove:url(/art/kitchen/stove.webp${path});--raw:url(/art/kitchen/food.webp${path})">
    <div class="body" ${help ? 'inert' : ''}>
      <div class="stove">
        <div class="kitchenView">
          <img class="copper" src="/art/kitchen/stove.webp${path}" alt="" draggable="false">
          <canvas class="broth" width="1152" height="768" aria-hidden="true"></canvas>${spoon}
        </div>
        ${btn('retryStove', k.retryStove, 'retryStove')}<div class="potHeader">${btn('leavePot', svg('ArrowLeft'), 'potBack', false, L.back)}<h1>${title}</h1>${count ? `<span>${count}</span>` : ''}${btn('potHelp', svg('CircleHelp'), 'potInfo', false, L.howToPlay)}</div>
        <div class="potParts">${parts || `<span class="potIntro">${k.startCue}</span>`}</div>
      </div>
      <div class="worktop">
       <div class="potRecipe">${target(pot, choices, levels)}</div>
       ${info}
       <div class="potFeedback" role="status">${prompt(pot, levels)}</div>
       ${mixing ? pantryTray(s, pot) : pot.tasted ? payment(s, pot) : heatGauge(pot)}
       <div class="potControls">${controls(s, pot, matched)}</div>
       <div class="potRule">${mixing ? k.sideOnly : pot.phase === 'saved' ? k.savedHint : pot.moving ? k.touchPot : k.freeRetry}</div>
      </div>
    </div>${help}</section>`
}
