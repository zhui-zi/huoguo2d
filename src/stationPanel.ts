import type { Kitchen } from './kitchen.ts'
import { foods } from './data.ts'
import { zones, type Station } from './research.ts'
import { cutX, plates } from './stationLayout.ts'
import { methodNames } from './researchPanel.ts'
import { btn, detailedDish as dish, svg } from './ui.ts'
import k from './kitchen.json' with { type: 'json' }
import w from './stations.json' with { type: 'json' }

const symbols = {
  stove: 'Flame',
  board: 'Slice',
  griddle: 'CookingPot',
  dimsum: 'HandPlatter',
  drinks: 'GlassWater',
} as const
export const startButton = (station: Station, disabled: boolean) =>
  btn(
    'firePot',
    svg(symbols[station]) + (station === 'stove' ? k.fire : w[station].start),
    'primary',
    disabled,
  )

export function workHint(pot: Kitchen) {
  const st = pot.station
  if (pot.tasted) return st === 'stove' ? k.tastes[foods[pot.result].taste] : w[st].success
  if (st === 'board' || st === 'dimsum') {
    const words = w[st]
    if (pot.style < 0) return pot.free ? w.foundMethod : words.choose
    if (!pot.methodReady) return words.wrong
    return pot.outOfOrder ? words.late : words.doing
  }
  if (pot.phase === 'early') return st === 'stove' ? k.early : w[st].wrong
  if (pot.phase === 'late') return st === 'stove' ? k.late : w[st].late
  if (pot.phase === 'held') return st === 'stove' ? k.pauseTip : w[st].held
  if (st === 'stove') return k.cooking
  return pot.flip || pot.phase === 'stirring' ? w[st].doing : w[st].choose
}

export function workRule(pot: Kitchen) {
  if (pot.phase === 'saved') return k.savedHint
  if (pot.phase === 'mix') return pot.station === 'drinks' ? w.drinkRule : k.sideOnly
  if (pot.tasted || pot.phase === 'early' || pot.phase === 'late') return k.freeRetry
  if (pot.phase === 'stirring') return w.stirRule
  if (pot.shaping) {
    if (pot.style < 0) return pot.station === 'board' ? w.cutTip : w.plateTip
    return pot.station === 'board' ? w.board.rule : w.dimsum.rule
  }
  if (pot.station === 'griddle') return w.flipRule
  if (pot.station === 'drinks') return w.drinks.rule
  return k.touchPot
}

function methodPicker(pot: Kitchen, st: 'board' | 'dimsum') {
  const choices = w[st].names
    .map((name, i) => {
      const active = pot.style === i,
        ok = pot.choices[i] >= 0
      const count = st === 'board' ? 4 - i : 3
      const marks = Array.from({ length: count }, () => '<i></i>').join('')
      return `<button data-a="method:${i}" class="method${ok ? ' suggested' : ''}" aria-pressed="${active}">
    <span class="diagram shape${i}">${marks}</span>${name}${ok ? svg('Check') : ''}</button>`
    })
    .join('')
  const sample =
    st === 'dimsum' && pot.methodReady
      ? `<button class="plateSample" type="button" aria-label="${w.plateSample}">${dish(pot.choices[pot.style], 'mini')}${w.plateSample}</button>`
      : ''
  return `<div class="methodBox"><div class="methods">${choices}</div>
    <div class="methodProgress">${sample || w[st].metric} ${pot.style >= 0 ? ' · ' + w[st].names[pot.style] + '　' + pot.steps + ' / ' + pot.stepCount : ''}</div></div>`
}
function pourGauge(pot: Kitchen) {
  return `<div class="pourGauge"><div>${svg('GlassWater')} ${w.drinks.metric} <output id="potHeat">${Math.round(pot.heat)}%</output></div>
    <div class="pourBands">${zones.map(({ start, end }, i) => `<span class="${pot.choices[i] >= 0 ? 'on' : ''}">${w.drinks.names[i]}<b>${start}–${end}%</b></span>`).join('')}</div></div>`
}
export function workGauge(pot: Kitchen) {
  const st = pot.station
  if (st === 'board' || st === 'dimsum') return methodPicker(pot, st)
  if (pot.phase === 'stirring')
    return `<div class="stirGauge">${w.mixMeter} ${pot.steps} / 3<div>${[0, 1, 2].map((i) => `<i class="${i < pot.steps ? 'done' : ''}">${svg(i < pot.steps ? 'Check' : 'Repeat2')}</i>`).join('')}</div></div>`
  if (st === 'drinks') return pourGauge(pot)
  const caption = st === 'stove' ? k.heat : (pot.flip ? w.secondFace : w.firstFace) + ' · ' + w.griddle.metric
  const flame =
    st === 'stove' && (pot.moving || pot.phase === 'held')
      ? btn('flame', svg('Flame') + (pot.slow ? w.highFire : w.lowFire), 'flameButton')
      : ''
  return `<div class="fireGauge">
  <div class="heatNames">${methodNames(st)
    .map((label, i) => `<span class="${pot.choices[i] >= 0 ? 'on' : ''}">${label}</span>`)
    .join('')}</div>
  <div class="fireTrack">${zones.map(({ start, end }, i) => (pot.choices[i] < 0 ? '' : `<i style="left:${start}%;width:${end - start}%"></i>`)).join('')}
    <b id="potNeedle" style="left:${pot.heat}%">${svg('Flame')}</b>
  </div>
  <div class="heatReading">${caption} <output id="potHeat">${Math.round(pot.heat)}%</output>${flame}</div></div>`
}

export function actionTitle(pot: Kitchen) {
  if (pot.station === 'drinks') return w.drinks.act
  if (pot.station === 'griddle') return pot.flip ? w.griddle.ready : w.griddle.act
  return pot.stage >= 0 ? k.readyNow : k.taste
}

export function workActions(pot: Kitchen) {
  const st = pot.station
  let html = btn('adjustPot', k.adjust)
  if (st === 'board' || st === 'dimsum') {
    return html + btn('step:' + pot.steps, svg(symbols[st]) + w[st].ready, 'primary', !pot.methodReady)
  }
  if (pot.phase === 'stirring') return html + btn('stir', svg('Repeat2') + w.drinks.ready, 'primary')
  const resume = st === 'stove' ? k.resume : w[st].resume
  if (pot.phase === 'early' || pot.phase === 'late') {
    const retry = st === 'stove' ? k.again : w[st].again
    return html + btn('firePot', svg(symbols[st]) + (pot.phase === 'late' ? retry : resume), 'primary')
  }
  html += btn(pot.moving ? 'holdPot' : 'firePot', pot.moving ? (st === 'stove' ? k.hold : w.pause) : resume)
  const tool =
    st === 'stove'
      ? '<i class="ingredientIcon spoonIcon"></i>'
      : st === 'griddle'
        ? svg(pot.flip ? 'HandPlatter' : 'Repeat2')
        : svg('GlassWater')
  return (
    html +
    btn(
      'tastePot',
      tool + '<span>' + actionTitle(pot) + '</span>',
      'primary ladle' + (pot.stage >= 0 ? ' hot' : ''),
    )
  )
}

function mark(i: number, x: number, y: number, name: string, active: boolean, kind: string) {
  return `<button type="button" aria-label="${name} ${i + 1}" data-a="step:${i}" data-mark="${i}" class="stationMark ${kind} ${active ? 'now' : ''}" style="left:${x / 15.36}%;top:${y / 10.24}%"><span>${i + 1}</span></button>`
}

export function workSurface(pot: Kitchen) {
  if (pot.shaping && pot.methodReady) {
    const board = pot.station === 'board'
    return Array.from({ length: pot.stepCount }, (_, i) => {
      if (i < pot.steps) return ''
      if (board) return mark(i, cutX(i, pot.stepCount), 500, w.board.ready, i === pot.steps, 'cutHere')
      const [x, y] = plates[pot.style][i]
      return mark(i, x, y, w.dimsum.ready, i === pot.steps, 'plateHere')
    }).join('')
  }
  if (pot.phase === 'stirring') return btn('stir', '', 'stationHit stirHit', false, w.drinks.ready)
  if (!pot.moving && pot.phase !== 'held') return ''
  if (pot.station === 'stove')
    return (
      btn('tastePot', '', 'spoonHit', false, k.taste) + btn('tastePot', '', 'tasteSurface', false, k.taste)
    )
  return btn(
    'tastePot',
    '',
    'stationHit ' + (pot.station === 'drinks' ? 'pourHit' : 'flipHit'),
    false,
    actionTitle(pot),
  )
}
