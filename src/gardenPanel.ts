import { L, items } from './data.ts'
import {
  bonus,
  crops,
  gardenAt,
  growth,
  plotAction,
  proposal,
  readyTrap,
  rotated,
  unlockedCrop,
  weather,
  type Plot,
} from './garden.ts'
import { type Bed } from './gardenLayout.ts'
import copy from './garden.json' with { type: 'json' }
import a from './orchard.json' with { type: 'json' }
import { countDown, cropIcon, gardenBook, produce, tool, weatherMark } from './gardenBook.ts'
import { trialProgress } from './researchPanel.ts'
import { trial } from './research.ts'
import type { Panels } from './panels.ts'
import { P, R, btn, icon, svg } from './ui.ts'

export function refreshGarden(ui: Panels, now: number) {
  const trap = ui.s.orchard.trap
  if (trap) {
    const label = ui.modal.querySelector('.trapTime')
    if (label && trap.until <= now) {
      ui.render()
      return
    }
    for (const el of ui.modal.querySelectorAll('.trapTime')) {
      const t = countDown(trap.until, now)
      if (el.textContent !== t) el.textContent = t
    }
  }
  for (const el of ui.modal.querySelectorAll<HTMLButtonElement>('.bedAction:has(.countdown)')) {
    const p = ui.s.plots[Number(el.dataset.a!.split(':')[1])]
    if (p.until <= now) {
      ui.render()
      return
    }
    const counter = el.querySelector('.countdown')!
    const text = countDown(p.until, now)
    if (counter.textContent === text) continue
    counter.textContent = text
    el.querySelector<HTMLElement>('.growthTrack i')!.style.width = 100 * growth(p, now) + '%'
  }
}

function plot(p: Plot, i: number, ui: Panels, closed: boolean, now: number, bed: Bed) {
  const action = plotAction(p, now)
  const empty = action === 'plant'
  const ready = action === 'harvest'
  const watered = action === 'water' && p.watered
  const fed = action === 'water' && p.fed
  const fertilize = action === 'water' && !watered && !fed && ui.fertilizing
  const selected = empty ? ui.crop : p.crop
  const c = crops[selected]
  const preview = empty ? proposal(ui.s, i, selected, now) : p
  const amount = preview ? bonus(preview) : 0
  const label = watered ? copy.wet : fed ? a.fed : fertilize ? a.feed : L[action]
  const time = action === 'water' ? countDown(p.until, now) : ''
  const mark = empty
    ? svg('Sprout')
    : ready
      ? tool('basket')
      : watered
        ? svg('Droplet')
        : fed || fertilize
          ? tool('fertilizer')
          : tool('can')
  const previous = empty && p.last !== undefined ? crops[p.last] : undefined
  const title = [
    copy.plot.replace('{n}', String(i + 1)),
    c.name,
    label,
    a.yield + ' ' + items[c.item].name + ' ×' + (c.amount + amount),
    ...(previous ? [a.previous, previous.name] : []),
  ].join(' ')
  const left = Math.min(bed.left, bed.nearLeft),
    width = Math.max(bed.right, bed.nearRight) - left
  const style = `left:${left}px;top:${bed.top}px;width:${width}px;height:${bed.bottom - bed.top}px`
  const countdown = time
    ? `<span class="countdown" id="timer${i}">${time}</span><i class="growthTrack"><i style="width:${100 * growth(p, now)}%"></i></i>`
    : ''
  const boost = amount ? `<i class="boost">${preview?.paired ? svg('Leaf') : ''}+${amount}</i>` : ''
  const sign = `<span class="bedSign">${mark}${watered || fed ? '' : label}${countdown}${empty ? boost : ''}</span>`
  const history = previous
    ? `<span class="lastCrop${preview && rotated(preview) ? ' rotate' : ''}">${a.previous}${cropIcon(p.last!)}${previous.name}</span>`
    : ''
  return `<div class="plot" style="${style}"><button type="button" class="bedAction ${watered || fed ? 'wet' : fertilize ? 'fertilize' : action}"
    data-a="${fertilize ? 'fertilize' : action}:${i}" aria-label="${title}" ${time ? 'aria-describedby="timer' + i + '"' : ''}
    ${closed || watered || fed || !preview ? 'disabled' : ''}>${sign}${empty ? history : boost}</button></div>`
}

function gardenTip(ui: Panels, now: number) {
  const { s, crop, supplyItem, supplyRecipe } = ui
  if (s.totals.served < gardenAt) return R.gardenTip
  if (ui.fertilizing) return a.soilTip
  if (!unlockedCrop(s, crop))
    return crop % 3 === 0
      ? a.nextSeed.replace('{n}', String(crops[crop].unlock - s.harvests))
      : crops[crop].name + ' · ' + a.unlock.replace('{n}', String(crops[crop].unlock))
  if (supplyRecipe >= 0 && supplyItem === trial(supplyRecipe).ingredient)
    return trialProgress(s, supplyRecipe, 'garden')
  if (supplyItem >= 0 && s.bag[supplyItem] === 0)
    return a.need.replace('{name}', items[supplyItem].name).replace('{n}', '1')
  if (readyTrap(s, now)) return a.fishReady
  if (s.plots.some((p) => plotAction(p, now) === 'harvest')) return copy.harvest
  if (s.plots.some((p) => plotAction(p, now) === 'water' && !p.fed && !p.watered)) return a.waterTip
  if (!s.plots.some((p) => p.crop < 0)) return copy.wait
  if (!s.harvests && !crop) return copy.sow
  return `${crops[crop].name} → ${produce(crops[crop].item)} ${items[crops[crop].item].name} ×${crops[crop].amount} · ${a.friend} ${crops[crop].friends.map((i) => crops[i].name).join(' / ')}`
}

export function gardenPanel(ui: Panels) {
  const { s, crop, gardenLayout: layout } = ui
  const now = Date.now()
  const closed = s.totals.served < gardenAt
  const empty = s.plots.some((p) => p.crop < 0)
  const ripe = s.plots.some((p) => plotAction(p, now) === 'harvest')
  const plots = s.plots.map((p, i) => plot(p, i, ui, closed, now, layout.beds[i])).join('')
  const start = ui.seedPage * 3
  const seeds = crops
    .slice(start, start + 3)
    .map((c, j) => {
      const i = j + start
      const open = unlockedCrop(s, i)
      const title = `${c.name} · ${c.seconds}${L.second} · ${copy.reward} ${items[c.item].name} ×${c.amount}`
      const time = open ? svg('Clock3') + c.seconds + L.second : svg('Lock') + s.harvests + '/' + c.unlock
      const selected = open && i === crop
      return `<button type="button" class="seed${open ? '' : ' locked'}" data-a="crop:${i}" aria-pressed="${selected}" aria-label="${open ? title : c.name + ' ' + a.unlock.replace('{n}', String(c.unlock))}">
      ${cropIcon(i)}<span><b>${c.name}</b><span class="seedTime">${time}</span></span>
      ${selected ? '<i class="seedCheck">' + svg('Check') + '</i>' : ''}</button>`
    })
    .join('')
  const stock = crops
    .slice(start, start + 3)
    .map((c) => {
      const n = s.bag[c.item]
      return `<span>${produce(c.item)}${n < 10000 ? n : n.toLocaleString('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })}</span>`
    })
    .join('')
  const day = weather(s.day)
  const ready = readyTrap(s, now)
  const trap = s.orchard.trap
  const spot = `<button class="fishSpot${ready ? ' catch' : ''}" type="button" data-a="${ready ? 'collectTrap' : 'tab:3'}" aria-label="${ready ? a.get : a.pond}" style="left:${layout.river.x}px;top:${layout.river.y}px" ${closed ? 'disabled' : ''}>
  ${tool(ready ? 'fullTrap' : 'fishTrap')}<span>${ready ? a.get : trap ? `<span class="trapTime">${countDown(trap.until, now)}</span>` : a.set}</span></button>`
  return `<section class="panel garden ${layout.key}" role="dialog" aria-label="${P.garden}" aria-modal="true">
    <div class="body" ${ui.tab ? 'inert' : ''}>
      <div class="gardenTop">
        <div class="gardenTitle">${btn('close', svg('ArrowLeft'), 'gardenBack', false, ui.supplyRecipe < 0 && !ui.kitchen ? P.resume : L.back)}<h1>${P.garden}</h1></div>
        ${btn('tab:4', weatherMark(day) + a.weather[day] + ' ' + svg('ChevronRight'), 'gardenWeather', false, a.statusTitle + ' · ' + a.weather[day])}
        <div class="gardenLinks">${btn('bag', stock + icon(4, 'bagIcon'), 'gardenStock', false, L.stock)}
          ${btn('tab:1', svg('CircleHelp'), 'gardenHelp', false, L.howToPlay)}</div>
      </div>
      ${spot}
      <div class="beds">${plots}</div>
      <div class="gardenDock">
        <div class="gardenTip">${gardenTip(ui, now)}</div>
        <div class="gardenBar">
          <div class="seeds" role="group" aria-label="${L.seed}">${seeds}${btn('seedPage', svg('ChevronRight') + '<span>' + (ui.seedPage + 1) + '/3</span>', 'seedNext', false, a.seeds)}</div>
          <div class="gardenBulk">
            ${btn('tab:2', tool('ledger') + a.book, 'bookOpen')}
            <button type="button" aria-pressed="${ui.fertilizing}" class="soilMode" data-a="soilMode">${tool('fertilizer')}${a.feed} ${s.orchard.compost}</button>
            ${btn('plantAll', tool('seedsBag') + L.plantAll, 'plantAll', closed || !empty || !unlockedCrop(s, crop))}
            ${btn('harvestAll', tool('basket') + L.harvestAll, 'harvestAll', closed || !ripe)}
          </div>
        </div>
      </div>
      <div class="gardenLoading"><span>${L.loading}</span><b>${L.loadFailed}</b>${btn('gardenRetry', L.retry)}</div>
    </div>
    ${gardenBook(ui, now)}
  </section>`
}
