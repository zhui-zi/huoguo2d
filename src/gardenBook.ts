import { L, X, items } from './data.ts'
import { bait, bonus, crops, milestones, readyTrap, rotated, skill, unlockedCrop, weather } from './garden.ts'
import copy from './garden.json' with { type: 'json' }
import a from './orchard.json' with { type: 'json' }
import research from './research.json' with { type: 'json' }
import { insightRates } from './research.ts'
import type { Panels } from './panels.ts'
import { btn, icon, img, item, svg } from './ui.ts'

export const cropIcon = (i: number) =>
  `<i class="cropIcon sheet${Math.floor(i / 3)}" style="background-position:100% ${(i % 3) * 50}%"></i>`
export const tool = (kind: string) => `<i class="gardenTool ${kind}"></i>`
export const produce = (id: number) => (id === 12 ? cropIcon(2) : id < 2 ? icon(12 + id) : item(id))
export const countDown = (until: number, now: number) => Math.ceil(Math.max(0, until - now) / 1000) + L.second
export const weatherMark = (i: number) => svg((['Sun', 'CloudRain', 'Wind'] as const)[i])
const weatherLine = (day: number) => [a.sunny, a.rainy, a.windy][weather(day)]

function nursery(ui: Panels) {
  const { s } = ui
  const planted = s.orchard.picked.filter((v) => v > 0).length
  const cards = crops
    .map((c, i) => {
      const qty = s.orchard.picked[i],
        tier = skill(qty)
      const open = unlockedCrop(s, i)
      const selected = open && ui.crop === i
      const next =
        tier === milestones.length ? a.master : a.nextTier.replace('{n}', String(milestones[tier] - qty))
      const mark = weather(s.day) === c.weather
      const description = `<span class="seedPic">${cropIcon(i)}<b>${c.name}</b></span>
      <span class="seedStats">
        <b>${items[c.item].name} ×${c.amount + tier}${mark ? ' +2' : ''} · ${c.seconds}${L.second}</b>
        <span>${weatherMark(c.weather)}${a.weather[c.weather]} · ${a.friend} ${c.friends.map((j) => crops[j].name).join(' / ')}</span>
        <span>${open ? a.grown.replace('{n}', String(qty)) + ' · ' + next : svg('Lock') + a.unlock.replace('{n}', String(c.unlock))}</span>
      </span>${selected ? svg('Check') : open ? svg('ChevronRight') : ''}`
      return btn(
        'crop:' + i,
        description,
        'seedCard' + (mark ? ' favorable' : '') + (selected ? ' marked' : ''),
        !open,
      )
    })
    .join('')
  return `<p>${a.plants} ${planted}/${crops.length} · ${a.grown.replace('{n}', String(s.harvests))}　${weatherLine(s.day)}</p>
    <div class="seedList">${cards}</div><p>${a.shadeHint}。${a.trade}。</p>`
}

function records(ui: Panels) {
  const { s } = ui
  return (
    `<p>${weatherMark(weather(s.day))} ${weatherLine(s.day)}<br>${a.next} · ${weatherLine(s.day + 1)}</p>` +
    s.plots
      .map((p, i) => {
        const name = copy.plot.replace('{n}', String(i + 1))
        const last = p.last === undefined ? '' : ' · ' + a.previous + ' ' + crops[p.last].name
        if (p.crop === -1) return `<p class="fieldNote">${name}　${a.empty}${last}</p>`
        const c = crops[p.crop]
        const details = [
          rotated(p) ? a.rotate + ' +2' : '',
          p.paired ? a.friend + ' +2' : '',
          p.favored ? a.forecast + ' +2' : '',
          p.fed ? a.feed + ' +4' : p.watered ? copy.wet : '',
          p.skill ? a.practiced + ' +' + p.skill : '',
        ]
          .filter(Boolean)
          .join(' · ')
        return `<p class="fieldNote">${cropIcon(p.crop)} <b>${name} · ${c.name}</b>${last}<br>${a.yield}　${produce(c.item)} ${items[c.item].name} ×${c.amount + bonus(p)}${details ? '<br>' + details : ''}</p>`
      })
      .join('') +
    `<p>${a.rotationHint}。${a.weatherHint}。${a.careHint}。</p>`
  )
}

function river(ui: Panels, now: number) {
  const { s } = ui
  const trap = s.orchard.trap
  const ready = readyTrap(s, now)
  const option = bait
    .map((b, i) => {
      if (trap && trap.bait !== i) return ''
      const available = s.bag[b.item] >= b.cost
      const action = trap
        ? ready
          ? btn('collectTrap', a.get, 'primary')
          : `<b>${a.netting} <span class="trapTime">${countDown(trap.until, now)}</span></b>`
        : btn('setTrap:' + i, available ? a.use : a.missing, 'primary', !available)
      return `<div class="baitChoice"><div>${produce(b.item)} ${items[b.item].name} ×${b.cost} → ${item(6)} ${items[6].name} ×${b.amount}</div>
      <div>${trap ? '' : L.stock + ' ' + s.bag[b.item] + ' · ' + b.seconds + L.second} ${action}</div></div>`
    })
    .join('')
  return `<div class="trapPic">${tool(ready ? 'fullTrap' : 'fishTrap')}</div>${option}<p>${a.fishing}。</p>`
}

export function gardenBook(ui: Panels, now: number) {
  if (!ui.tab) return ''
  const title = [L.howToPlay, a.bookTitle, a.river, a.statusTitle][ui.tab - 1]
  const body =
    ui.tab === 2
      ? nursery(ui)
      : ui.tab === 3
        ? river(ui, now)
        : ui.tab === 4
          ? records(ui)
          : `<p>${a.selectHint}。${copy.gesture}${copy.guide}。${a.rowTap}。</p><p>${a.careHint}。</p>
      <p>${a.upgrades}。${a.rotationHint}。${a.weatherHint}。</p><p>${a.shadeHint}。${X.plantHint}。${a.basketHint}。</p>
      <p>${img('insight', '', 'mini')}${research.harvestInspiration.replace('{n}', String(insightRates.harvest))}</p>`
  return `<div class="gardenGuide"><article class="bookPage${ui.tab}">
    <div class="bookHead"><h2>${title}</h2>${btn('tab:0', svg('Close'), 'bookClose', false, L.back)}</div>
    <div class="bookBody">${body}</div>
    <div class="bookFoot">${ui.tab !== 2 ? btn('tab:2', tool('ledger') + a.book) : ''}${ui.tab !== 4 ? btn('tab:4', svg('Leaf') + a.status) : ''}${btn('tab:0', L.ok, 'primary')}</div>
  </article></div>`
}
