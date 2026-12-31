import { D, blend, unlocked, opensAt, lowStock, restock, dipBonus, matched, planDip } from './condiments.ts'
import { L, X, guestTaste } from './data.ts'
import { after, btn, chip, coin, hint, row, svg } from './ui.ts'
import type { Panels } from './panels.ts'
import type { State, Table } from './game.ts'
import k from './kitchen.json' with { type: 'json' }
export const spice = (i: number) =>
  `<span class="spice" style="background-position:${(i % 6) * 20}% ${(Math.floor(i / 6) / 3) * 100}%"></span>`
const tray = (ids: number[]) => '<div class="saucers">' + ids.map(spice).join('') + '</div>'
const mixTitle = (ids: number[]) =>
  blend(ids)?.name ?? (ids.length ? ids.map((i) => D.ingredients[i].name).join(' · ') : D.disable)

export function dipRow(s: State, t: Table, i: number, cost: number, goal: number) {
  if (s.totals.served < opensAt) return ''
  const plan = planDip(s, t, cost)
  const ready = plan.ready && plan.ids.length > 0
  const quest = goal >= 0 && (!ready || !plan.ids.includes(goal))
  const tag = !plan.ready
    ? k.dipShort
    : quest
      ? k.dipNeeded
      : !ready
        ? t.dip === null
          ? k.dipEmpty
          : D.disable
        : t.dip === null
          ? k.dipHouse
          : k.dipTable
  const bonus = ready ? ' +' + dipBonus(t.guest, plan.ids) : ''
  const refill = plan.ready && plan.cost ? k.dipRefill.replace('{n}', String(plan.cost)) : ''
  const name = ready ? D.bowl : D.mix
  const detail = [tag, mixTitle(plan.ids), bonus, refill].filter(Boolean).join(' · ')
  const style = !plan.ready || quest ? 'warn' : ready ? 'filled' : 'empty'
  const art = plan.ids.length
    ? `<i class="dipStack">${plan.ids.map(spice).join('')}</i>`
    : '<i class="sauceIcon"></i>'
  return btn(
    'mixTable:' + i,
    `${art}<span>${name}${bonus}<small>${refill || tag}</small></span>`,
    'dipRow ' + style,
    false,
    D.mix + ' · ' + detail,
  )
}

export function counterPanel(p: Panels) {
  const s = p.s,
    c = s.counter,
    locked = s.totals.served < opensAt
  const order = p.dipIndex >= 0,
    ids = p.draft
  const guest = order ? s.tables[p.dipIndex].guest : -1
  const forTable = order ? p.dipIndex + 1 + X.table + ' · ' + L.tastes[guestTaste[guest]] : D.house
  const tabs = [D.mix, D.formula + ' ' + c.found.length + '/' + D.blends.length, D.supply]
  let html =
    '<div class="tabs">' +
    tabs.map((title, i) => btn('tab:' + i, title, i === p.tab ? 'sel' : '')).join('') +
    '</div>'
  const ingredients = D.ingredients
    .map((v) => {
      const n = c.stock[v.id],
        have = unlocked(s, v.id),
        active = ids.includes(v.id)
      const tag = !have
        ? svg('Lock') + after(v.unlock)
        : p.tab === 2
          ? D.refill + coin(10)
          : L.tastes[v.taste] + ' · ' + n
      const info =
        spice(v.id) +
        '<b>' +
        v.name +
        '</b>' +
        (p.tab === 2 ? '<small>' + D.stock + ' ×' + n + '</small>' : '') +
        '<small>' +
        tag +
        '</small>'
      const match = guest >= 0 && v.taste === guestTaste[guest]
      return btn(
        (p.tab === 2 ? 'refill:' : 'spice:') + v.id,
        info,
        'card bowl' + (active && p.tab === 0 ? ' chosen' : '') + (match ? ' favorite' : ''),
        !have,
        v.name + ' ' + v.desc,
      )
    })
    .join('')
  if (p.tab === 0) {
    const count = ids.length
    const selected = Array.from({ length: 3 }, (_, i) =>
      i < count
        ? btn('spice:' + ids[i], spice(ids[i]), 'dropSpice', false, D.ingredients[ids[i]].name)
        : '<span class="emptySaucer">+</span>',
    )
    const label = count ? (blend(ids)?.name ?? D.bowl + ' ' + count + '/3') : D.disable
    const action = order
      ? btn('followDip', D.useHouse) + btn('saveDip', D.single, 'primary', locked)
      : btn('saveDip', D.commit, 'primary', locked)
    html += `<div class="dipTop"><div class="dipSummary"><div class="saucers">${selected.join('')}</div><div>${forTable}<small>${label} ${order ? '+' + dipBonus(guest, ids) : ''}</small></div></div>
 <div class="dipButtons">${btn('clearDip', D.clear, '', !count)}${action}</div></div>`
    if (locked) html += hint(D.wait)
    else if (ids.some((i) => !c.stock[i]) && !restock(s)) html += hint(D.missing)
    else if (count)
      html += hint(
        (order && matched(guest, ids) ? D.matched + ' · ' : '') + D.ingredients[ids[count - 1]].desc,
      )
    else html += hint(D.intro)
    html += '<div class="grid condiments">' + ingredients + '</div>' + hint(D.rule)
  } else if (p.tab === 1) {
    html +=
      row(chip(D.count + ' ' + c.uses), D.income + coin(c.earnings)) +
      hint(D.rule) +
      '<div class="grid two">' +
      D.blends
        .map((recipe) => {
          const ready = recipe.ids.every((id) => unlocked(s, id))
          const label = c.found.includes(recipe.id) ? svg('Check') + X.collected : D.preview
          return `<article class="card blend">${chip(label)}<h3>${recipe.name}</h3>${tray(recipe.ids)}<small>${recipe.ids.map((i) => D.ingredients[i].name).join(' + ')}</small><small>${recipe.desc}</small>${btn('blend:' + recipe.id, ready ? D.use : after(Math.max(...recipe.ids.map((i) => D.ingredients[i].unlock))), 'block', !ready)}</article>`
        })
        .join('') +
      '</div>'
  } else {
    const low = lowStock(s)
    html +=
      hint(D.purchase + D.workerTip) +
      row(
        btn('refillAll', D.refillAll + coin(low.length * 10), 'primary', !low.length),
        btn(
          'autoRefill',
          D.worker + ' ' + (restock(s) ? L.on : L.off),
          restock(s) ? 'green' : '',
          s.crew[0].level < 2,
        ),
      )
    html += '<div class="grid condiments supplies">' + ingredients + '</div>'
  }
  return p.frame(D.name, html, 'wide counter', order ? 'backOrder' : 'close')
}
