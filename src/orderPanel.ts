import { guidedOrder, Q } from './quests.ts'
import { O } from './furnish.ts'
import { foods, guestTaste, L, types, W, X, groups } from './data.ts'
import { combo, S } from './chain.ts'
import { mealChoices, mealPageSize } from './mealChoices.ts'
import { mealIcons } from '../.generated/meals.ts'
import { price, needs, total } from './game.ts'
import { dining as A, dishCount, isReady } from './orders.ts'
import { portrait, btn, chip, coin, item, P, row, svg, hint } from './ui.ts'
import type { Panels } from './panels.ts'
import { dipRow } from './counterPanel.ts'

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const opts = (a: string[], v: number) =>
  a.map((n, i) => (n ? `<option value="${i}" ${i === v ? 'selected' : ''}>${n}</option>` : '')).join('')

function mealIcon(id: number, size = 'plate') {
  const { atlas, tile } = foods[id]
  const url = mealIcons[atlas * 8 + Math.floor(tile / 4)]
  return `<span class="food ${size}" style="background-image:url(${url});background-size:400% 100%;background-position:${((tile % 4) / 3) * 100}% 0"></span>`
}

function selection(ui: Panels, type: number, taste: number, job: boolean) {
  const { s, idx, pickIndex } = ui
  const order = job ? ui.jobOrder : s.tables[idx].order
  const active = (id: number) => (job ? order[pickIndex] === id : order.includes(id))
  const task = job ? undefined : guidedOrder(s, s.tables[idx])
  const ticket = job ? s.deliveries + s.rerolls : (s.tables[idx].ticket ?? s.localServed + idx)
  const seed = 97 * ticket + 13 * s.here + type + (job ? 41 : 7 * s.tables[idx].guest)
  const all = s.menu.map((id) => foods[id]).filter((f) => f.type === type)
  const filtered = all.filter(
    (f) =>
      f.name.includes(ui.search.trim()) &&
      (ui.taste < 0 || f.taste === ui.taste) &&
      (ui.group < 0 || f.group === ui.group),
  )
  const { choices: options, canRotate } = mealChoices(
    s,
    filtered,
    taste,
    seed,
    ui.choiceBatches[type],
    task?.dish,
  )
  const count = mealPageSize,
    pages = Math.max(1, Math.ceil(options.length / count))
  ui.page = Math.max(0, Math.min(ui.page, pages - 1))
  let search = ''
  if (all.length > 8) {
    const available = new Set(all.map((f) => f.group))
    search = `<div class="mealFilters"><input id="search" type="search" placeholder="${L.search}" aria-label="${L.search}" maxlength="20" value="${esc(ui.search)}"><select id="group" aria-label="${A.type}"><option value="-1">${A.type}</option>${opts(
      groups.map((g) => (available.has(g.id) ? g.name : '')),
      ui.group,
    )}</select><select id="taste" aria-label="${L.taste}"><option value="-1">${A.all}</option>${opts(L.tastes, ui.taste)}</select>${btn('rotateDishes:' + type, svg('Repeat2') + A.anotherBatch, 'rotateDishes', !canRotate, A.batchHint)}</div>`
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
        mealIcon(f.id) +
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
  const intro = `<div class="orderGuest">${portrait(t.guest, t.outfit)}<div><b>${g.name} · ${g.city}</b><p>${A.chat[taste].replace('{n}', String(t.wanted))}</p></div>${chip(L.tastes[taste] + ' +5')}</div>`
  const tray = t.order
    .map((id) =>
      btn(
        'dish:' + id,
        mealIcon(id, 'thumb') + '<span>×</span>',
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
  const quest = guidedOrder(s, t)
  const dip = dipRow(s, t, idx, cost, quest && !quest.friend ? quest.dip : -1)
  const bill = `<div class="bill"><div class="trayLine">${missing + tray + empty}${t.order.length ? btn('clearOrder', svg('RotateCcw'), 'clearTray', false, A.again) : ''}</div><div class="billLine"><div>${L.sales} ${coin(t.order.length ? total(s, t) : 0)}${cost ? ' · ' + L.autoBuy + coin(cost) : ''}${match ? '<small>' + match.name + ' +18</small>' : ''}</div>${dip}${btn('start:' + idx, (ready ? svg('Flame') : '') + label, 'primary', !ready || (cost > 0 && (!s.autoBuy || s.coins < cost)))}</div></div>`
  const info = `<div class="ingredients">${list.map((n, i) => (n && t.order.length ? item(i) + ' ×' + n : '')).join(' ')}${cost ? btn('bag:1', L.market) : ''}</div>`
  const content =
    intro +
    (quest ? btn('chapter:' + quest.i, svg('BookOpen') + quest.label, 'questHint block') : '') +
    '<div class="tabs courseTabs">' +
    tabs +
    '</div>' +
    selection(ui, ui.tab, taste, false) +
    info
  return ui
    .frame(idx + 1 + X.table + ' · ' + L.cook, content, 'wide order')
    .replace('</section>', bill + '</section>')
}
