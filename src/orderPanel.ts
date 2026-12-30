import { guidedOrder, Q } from './quests.ts'
import { O } from './furnish.ts'
import { foods, guestTaste, L, types, W, X, groups } from './data.ts'
import { combo, localTaste, S } from './chain.ts'
import { price, needs, total } from './game.ts'
import { dining as A, dishCount, isReady } from './orders.ts'
import { actor, btn, chip, coin, dish, item, P, row, svg, hint } from './ui.ts'
import type { Panels } from './panels.ts'
import { dipRow } from './counterPanel.ts'

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const opts = (a: string[], v: number) =>
  a.map((n, i) => (n ? `<option value="${i}" ${i === v ? 'selected' : ''}>${n}</option>` : '')).join('')

function selection(ui: Panels, type: number, taste: number, job: boolean) {
  const { s, idx, pickIndex } = ui
  const order = job ? ui.jobOrder : s.tables[idx].order
  const active = (id: number) => (job ? order[pickIndex] === id : order.includes(id))
  const task = job ? undefined : guidedOrder(s, s.tables[idx])
  const score = (id: number) =>
    Number(id === task?.dish) * 400 +
    Number(s.featured.includes(id)) * 200 +
    Number(foods[id].taste === taste) * 100 +
    price(s, id) +
    Number(foods[id].taste === localTaste(s)) * 3
  const all = s.menu.map((id) => foods[id]).filter((f) => f.type === type)
  const options = all.filter(
    (f) =>
      f.name.includes(ui.search.trim()) &&
      (ui.taste < 0 || f.taste === ui.taste) &&
      (ui.group < 0 || f.group === ui.group),
  )
  options.sort((a, b) => score(b.id) - score(a.id))
  const count = 18,
    pages = Math.max(1, Math.ceil(options.length / count))
  ui.page = Math.max(0, Math.min(ui.page, pages - 1))
  let search = ''
  if (all.length > 8) {
    const available = new Set(all.map((f) => f.group))
    search = `<div class="mealFilters"><input id="search" type="search" placeholder="${L.search}" aria-label="${L.search}" maxlength="20" value="${esc(ui.search)}"><select id="group" aria-label="${A.type}"><option value="-1">${A.type}</option>${opts(
      groups.map((g) => (available.has(g.id) ? g.name : '')),
      ui.group,
    )}</select><select id="taste" aria-label="${L.taste}"><option value="-1">${A.all}</option>${opts(L.tastes, ui.taste)}</select></div>`
  }
  const cards = options
    .slice(ui.page * count, (ui.page + 1) * count)
    .map((f) => {
      const chosen = active(f.id),
        match = f.taste === taste,
        featured = s.featured[type] === f.id
      const label = chosen ? svg('Check') : task?.dish === f.id ? Q.focus : featured ? S.special : ''
      return btn(
        (job ? 'choose:' : 'dish:') + f.id,
        dish(f.id) +
          `<b>${f.name}</b><small>${L.tastes[f.taste]}${match ? ' +5' : ''} ${coin(price(s, f.id))}</small>` +
          (label ? '<span class="tick">' + label + '</span>' : ''),
        'card choiceDish' + (match ? ' match' : '') + (chosen ? ' selected' : ''),
        false,
        f.name + (chosen ? ' ' + A.chosen : ''),
      )
    })
    .join('')
  const page =
    pages > 1
      ? row(
          btn('page:-1', '‹', '', ui.page === 0),
          chip(ui.page + 1 + ' / ' + pages),
          btn('page:1', '›', '', ui.page + 1 >= pages),
        )
      : ''
  return search + (cards ? '<div class="grid mealCards">' + cards + '</div>' : hint(L.noResult)) + page
}

export function pickJob(ui: Panels) {
  const type = foods[ui.jobOrder[ui.pickIndex]].type,
    taste = ui.game.request().taste
  return ui.frame(
    P.pick + ' · ' + types[type],
    row(chip(L.preference + ' · ' + L.tastes[taste])) + selection(ui, type, taste, true),
    'wide',
    'backPick',
  )
}

export function orderPanel(ui: Panels) {
  const { s, idx } = ui,
    t = s.tables[idx],
    g = W.guests[t.guest],
    taste = guestTaste[t.guest]
  const { cost, list } = needs(s, t),
    ready = isReady(t),
    hasSoup = t.order.some((id) => foods[id].type === 0)
  const chosen = dishCount(t.order),
    match = combo(t.order, s)
  const tabs = types
    .map((label, type) => {
      const picked = t.order.some((id) => foods[id].type === type)
      const count =
        type === 1 ? chosen + '/' + t.wanted : picked ? svg('Check') : type === 0 ? '0/1' : O.maybe
      return btn('course:' + type, label + '<small>' + count + '</small>', type === ui.tab ? 'sel' : '')
    })
    .join('')
  const intro = `<div class="orderGuest">${actor(t.guest + 4)}<div><b>${g.name} · ${g.city}</b><p>${A.chat[taste].replace('{n}', String(t.wanted))}</p></div>${chip(L.tastes[taste] + ' +5')}</div>`
  const tray = t.order
    .map((id) =>
      btn(
        'dish:' + id,
        dish(id, 'thumb') + '<span>×</span>',
        'trayDish',
        false,
        A.clear + ' ' + foods[id].name,
      ),
    )
    .join('')
  const empty = Array.from({ length: t.wanted - chosen }, () =>
    btn('course:1', '＋', 'trayEmpty', false, L.dishes),
  ).join('')
  const missing = !hasSoup ? btn('course:0', L.soups, 'trayEmpty') : ''
  const label = ready ? L.startCook : !hasSoup ? A.start : A.more.replace('{n}', String(t.wanted - chosen))
  const bill = `<div class="bill"><div class="trayLine">${missing + tray + empty}${t.order.length ? btn('clearOrder', svg('RotateCcw'), 'clearTray', false, A.again) : ''}</div><div class="billLine"><div>${L.sales} ${coin(t.order.length ? total(s, t) : 0)}${cost ? ' · ' + L.autoBuy + coin(cost) : ''}${match ? '<small>' + match.name + ' +18</small>' : ''}</div>${btn('start:' + idx, (ready ? svg('Flame') : '') + label, 'primary', !ready || (cost > 0 && (!s.autoBuy || s.coins < cost)))}</div></div>`
  const info = `<div class="ingredients">${list.map((n, i) => (n && t.order.length ? item(i) + ' ×' + n : '')).join(' ')}${cost ? btn('bag:1', L.market) : ''}</div>`
  const quest = guidedOrder(s, t)
  const dip = dipRow(s, t, idx, cost),
    prioritizeDip = quest && quest.dip >= 0
  const content =
    intro +
    (quest ? btn('chapter:' + quest.i, svg('BookOpen') + quest.label, 'questHint block') : '') +
    (prioritizeDip ? dip : '') +
    '<div class="tabs courseTabs">' +
    tabs +
    '</div>' +
    selection(ui, ui.tab, taste, false) +
    (prioritizeDip ? '' : dip) +
    info
  return ui
    .frame(idx + 1 + X.table + ' · ' + L.cook, content, 'wide order')
    .replace('</section>', bill + '</section>')
}
