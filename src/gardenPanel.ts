import { L, X, items } from './data.ts'
import { crops, gardenAt, growth, plotAction, type Plot } from './garden.ts'
import { type Bed } from './gardenLayout.ts'
import copy from './garden.json' with { type: 'json' }
import research from './research.json' with { type: 'json' }
import { insightRates } from './research.ts'
import { trialProgress } from './researchPanel.ts'
import type { Panels } from './panels.ts'
import { P, R, btn, icon, img, svg } from './ui.ts'

const cropIcon = (i: number) => `<i class="cropIcon" style="background-position:100% ${i * 50}%"></i>`
const tool = (kind: string) => `<i class="gardenTool ${kind}"></i>`
const produce = (id: number) => (id === 12 ? cropIcon(2) : icon(12 + id))
const remaining = (p: Plot, now: number) => Math.ceil((p.until - now) / 1000) + L.second

export function refreshGarden(ui: Panels, now: number) {
  for (const el of ui.modal.querySelectorAll<HTMLButtonElement>('.bedAction[data-a^="water:"]')) {
    const p = ui.s.plots[Number(el.dataset.a!.split(':')[1])]
    if (p.until <= now) {
      ui.render()
      return
    }
    const counter = el.querySelector('.countdown')!
    const text = remaining(p, now)
    if (counter.textContent === text) continue
    counter.textContent = text
    el.querySelector<HTMLElement>('.growthTrack i')!.style.width = 100 * growth(p, now) + '%'
  }
}

function plot(p: Plot, i: number, selected: number, closed: boolean, now: number, bed: Bed) {
  const action = plotAction(p, now)
  const empty = action === 'plant'
  const ready = action === 'harvest'
  const wet = action === 'water' && p.watered
  const name = crops[empty ? selected : p.crop].name
  const label = wet ? copy.wet : L[action]
  const time = action === 'water' ? remaining(p, now) : ''
  const mark = empty ? svg('Sprout') : ready ? tool('basket') : wet ? svg('Droplet') : tool('can')
  const title = [copy.plot.replace('{n}', String(i + 1)), name, label].join(' ')
  const left = Math.min(bed.left, bed.nearLeft),
    width = Math.max(bed.right, bed.nearRight) - left
  const style = `left:${left}px;top:${bed.top}px;width:${width}px;height:${bed.bottom - bed.top}px`
  const countdown = time
    ? `<span class="countdown" id="timer${i}">${time}</span><i class="growthTrack"><i style="width:${100 * growth(p, now)}%"></i></i>`
    : ''
  const sign = `<span class="bedSign">${mark}${wet ? '' : label}${countdown}</span>`
  return `<div class="plot" style="${style}"><button type="button" class="bedAction ${wet ? 'wet' : action}"
    data-a="${action}:${i}" aria-label="${title}" ${time ? 'aria-describedby="timer' + i + '"' : ''}
    ${closed || wet ? 'disabled' : ''}>${sign}</button></div>`
}

export function gardenPanel(ui: Panels) {
  const { s, crop, gardenLayout: layout } = ui
  const now = Date.now()
  const closed = s.totals.served < gardenAt
  const empty = s.plots.some((p) => p.crop < 0)
  const ripe = s.plots.some((p) => plotAction(p, now) === 'harvest')
  const dry = s.plots.some((p) => !p.watered && plotAction(p, now) === 'water')
  const tip = closed
    ? R.gardenTip
    : ui.supplyRecipe >= 0
      ? trialProgress(s, ui.supplyRecipe, 'garden')
      : ripe
        ? copy.harvest
        : dry
          ? copy.water
          : !empty
            ? copy.wait
            : crop === 1
              ? X.barter
              : s.harvests
                ? copy.dragSeed
                : copy.sow
  const plots = s.plots.map((p, i) => plot(p, i, crop, closed, now, layout.beds[i])).join('')
  const seeds = crops
    .map((c, i) => {
      const title = `${c.name} · ${c.seconds}${L.second} · ${copy.reward} ${items[c.item].name} ×${c.amount}`
      return `<button type="button" class="seed" data-a="crop:${i}" aria-pressed="${i === crop}" aria-label="${title}">
      ${cropIcon(i)}<span><b>${c.name}</b><span class="seedTime">${svg('Clock3')}${c.seconds}${L.second}</span></span>
      ${i === crop ? '<i class="seedCheck">' + svg('Check') + '</i>' : ''}</button>`
    })
    .join('')
  const stock = crops
    .map((c) => {
      const n = s.bag[c.item]
      return `<span>${produce(c.item)}${n < 10000 ? n : n.toLocaleString('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })}</span>`
    })
    .join('')
  const guide = ui.tab
    ? `<div class="gardenGuide">
      <article><h2>${L.howToPlay}</h2>
        <p>${copy.sow}。${copy.dragSeed}。</p>
        <p>${copy.gesture}${copy.guide}</p>
        <p>${X.barter}。${X.plantHint}。</p>
        <div>${crops.map((c, i) => `<span>${cropIcon(i)}${c.name} → ${produce(c.item)} ×${c.amount}</span>`).join('')}</div>
        <div>${img('insight', '', 'mini')}${research.harvestInspiration.replace('{n}', String(insightRates.harvest))}</div>
        ${btn('tab:0', L.ok, 'primary')}
      </article>
    </div>`
    : ''
  return `<section class="panel garden ${layout.key}" role="dialog" aria-label="${P.garden}" aria-modal="true">
    <div class="body" ${ui.tab ? 'inert' : ''}>
      <div class="gardenTop">
        <div class="gardenTitle">${btn('close', svg('ArrowLeft'), 'gardenBack', false, ui.supplyRecipe < 0 ? P.resume : L.back)}<h1>${P.garden}</h1></div>
        <div class="gardenLinks">${btn('bag', stock + icon(4, 'bagIcon'), 'gardenStock', false, L.stock)}
          ${btn('tab:1', svg('CircleHelp'), 'gardenHelp', false, L.howToPlay)}</div>
      </div>
      <div class="beds">${plots}</div>
      <div class="gardenDock">
        <div class="gardenTip">${tip}</div>
        <div class="gardenBar">
          <div class="seeds" role="group" aria-label="${L.seed}">${seeds}</div>
          <div class="gardenBulk">
            ${btn('plantAll', tool('seedsBag') + L.plantAll, 'plantAll', closed || !empty)}
            ${btn('harvestAll', tool('basket') + L.harvestAll, 'harvestAll', closed || !ripe)}
          </div>
        </div>
      </div>
      <div class="gardenLoading"><span>${L.loading}</span><b>${L.loadFailed}</b>${btn('gardenRetry', L.retry)}</div>
    </div>
    ${guide}
  </section>`
}
