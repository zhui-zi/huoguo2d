import { B, city } from './chain.ts'
import { W, L, foods } from './data.ts'
import { crops } from './garden.ts'
import { actor, btn, chip, coin, dish, hint, img, item, row, svg } from './ui.ts'
import {
  Q,
  quests,
  branchFor,
  chapterAt,
  finished,
  canBegin,
  localId,
  objective,
  requiredFood,
  rewardFor,
  taskLabel,
  type Task,
} from './quests.ts'
import { spice } from './counterPanel.ts'
import type { Panels } from './panels.ts'
import type pages from './storylines.json'

let pagesReady: typeof pages | undefined
let loading: Promise<void> | undefined
let error = false
const section = (i: number) => Q.chapter.replace('{n}', String(i + 1))
export function preloadBook(ui: Panels) {
  if (pagesReady || loading) return
  error = false
  loading = import('./storylines.json')
    .then((v) => {
      pagesReady = v.default
    })
    .catch(() => {
      error = true
    })
    .finally(() => {
      loading = undefined
      if (ui.key === 'chapter') ui.render(false)
    })
}
function artwork(i: number, t: Task) {
  const id = requiredFood(i, t)
  if (id >= 0) return dish(id, 'thumb') + (t.kind === 'platter' ? spice(t.goal) : '')
  if (t.kind === 'dip') return spice(t.goal)
  if (t.kind === 'prop') return img('props', t.goal - 3, 'thumb')
  if (t.kind === 'crop') return item(crops[t.goal].item, 'thumb')
  if (t.kind === 'cat') return img('icons', 7, 'thumb')
  return actor(B.cities[i].guest + 4, 'thumb')
}
function reward(stage: number, j: number) {
  const r = rewardFor(stage, j)
  return coin(r.coins) + ' ' + item(r.id) + '×' + r.quantity
}
export function shelf(ui: Panels) {
  const s = ui.s,
    i = localId(s)
  const rank = (id: number) =>
    id === i ? 0 : s.arcs[id].done ? 1 : id === s.pinned ? 2 : branchFor(s, id) >= 0 ? 3 : 4
  const cards = quests
    .map((_, k) => k)
    .sort((a, b) => rank(a) - rank(b))
    .map((k) => {
      const arc = s.arcs[k],
        book = quests[k],
        g = W.guests[B.cities[k].guest]
      const label = k === i ? Q.here : g.city
      const progress = finished(s, k)
        ? Q.done
        : arc.done
          ? Q.waiting
          : arc.choice >= 0
            ? s.pinned === k
              ? Q.pinned
              : Q.active
            : canBegin(s, k)
              ? Q.ready
              : branchFor(s, k) < 0
                ? svg('Lock')
                : arc.seen
                  ? Q.lock.replace('{n}', String(chapterAt(s, k) - s.totals.served))
                  : Q.first.replace('{guest}', g.name).replace('{city}', g.city)
      return btn(
        'chapter:' + k,
        img('city', k, 'postcard') +
          '<div><b>' +
          label +
          ' · ' +
          book.title +
          '</b><small>' +
          g.city +
          ' · ' +
          g.name +
          '　' +
          arc.answers.length +
          '/' +
          book.steps.length +
          '</small></div>' +
          chip(progress.length > 16 && !progress.includes('<svg') ? B.pending : progress),
        'storyrow regionCard' + (k === i ? ' currentCity' : ''),
      )
    })
    .join('')
  return ui.frame(Q.title, hint(Q.tip) + '<div class="grid two">' + cards + '</div>', 'wide', 'album:1')
}
export function chapter(ui: Panels) {
  const { s, idx: i } = ui,
    a = s.arcs[i],
    book = quests[i],
    def = B.cities[i],
    g = W.guests[def.guest],
    shop = branchFor(s, i)
  const back = 'shelf'
  const count = a.answers.length,
    review = ui.reviewStep >= 0 && ui.reviewStep < count
  const k = review ? ui.reviewStep : Math.min(count, book.steps.length - 1)
  let html =
    img('city', i, 'panorama') +
    '<div class="chapterLead">' +
    actor(def.guest + 4) +
    '<div><h2>' +
    book.title +
    '</h2>' +
    chip(g.city + ' · ' + def.street) +
    ' ' +
    chip(g.name) +
    '</div></div>'
  if (count) {
    html +=
      '<div class="chapterStrip">' +
      a.answers.map((_, n) => btn('reviewStep:' + n, section(n), review && n === k ? 'sel' : '')).join('') +
      btn('reviewStep:-1', finished(s, i) ? Q.done : section(count), review ? '' : 'sel') +
      '</div>'
  }
  if (!review && finished(s, i)) {
    html += hint(Q.last) + btn('reviewStep:' + k, Q.read + ' · ' + section(k), 'primary block')
  } else if (!review && shop < 0)
    html += hint(Q.open.replace('{city}', g.city)) + btn('chain', B.map, 'primary block')
  else if (!review && localId(s) !== i)
    html += hint(Q.localShop) + btn('returnCity:' + shop, Q.visit + ' · ' + g.city, 'primary block')
  else if (!review && !a.seen)
    html +=
      hint(Q.first.replace('{city}', g.city).replace('{guest}', g.name)) +
      btn('questGo:' + i, Q.welcome, 'primary block')
  else if (!review && !canBegin(s, i))
    html +=
      hint(Q.lock.replace('{n}', String(Math.max(0, chapterAt(s, i) - s.totals.served)))) +
      btn('close', L.back, 'primary block')
  else if (!pagesReady) html += error ? btn('chapter:' + i, L.retry) : hint(L.loading)
  else {
    const page = pagesReady[i][k],
      carry = k ? page.carry[a.answers[k - 1]] : ''
    html +=
      '<div class="story episode"><h3>' +
      section(k) +
      ' · ' +
      page.title +
      '</h3>' +
      (carry ? '<blockquote>' + carry + '</blockquote>' : '') +
      page.body
        .split('\n')
        .filter(Boolean)
        .map((v) => '<p>' + v + '</p>')
        .join('') +
      '</div>'
    const selected = review ? a.answers[k] : a.choice
    if (review || a.done) {
      const pick = page.choices[selected]
      html += '<div class="ending"><b>' + pick.label + '</b><p>' + pick.end + '</p></div>'
      if (!review) html += row(Q.gift, reward(k, selected), btn('finishArc', Q.respond, 'primary'))
      else
        html += btn(
          'reviewStep:' + (k + 1 < count ? k + 1 : -1),
          k + 1 < count ? Q.next : finished(s, i) ? Q.done : Q.resume,
          'primary block',
        )
    } else if (selected < 0 || ui.rechoose) {
      html +=
        hint(Q.begin) +
        page.choices
          .map((v, j) => {
            const t = book.steps[k][j]
            return btn(
              'arcChoice:' + j,
              artwork(i, t) +
                '<div><b>' +
                v.label +
                '</b><small>' +
                taskLabel(i, t) +
                '</small><small>' +
                reward(k, j) +
                '</small></div>' +
                svg('ChevronRight'),
              'arcChoice block',
            )
          })
          .join('')
    } else {
      const task = objective(s, i)!,
        target = requiredFood(i, task),
        study = target >= 0 && !s.menu.includes(target)
      const label = study ? Q.study : Q.go
      html +=
        '<div class="chapterLead goal">' +
        artwork(i, task) +
        '<div><b>' +
        page.choices[selected].label +
        '</b><small>' +
        taskLabel(i, task) +
        '</small></div></div>'
      html += row(
        btn('arcChange', Q.rechoose),
        btn('arcPin', s.pinned === i ? Q.unpin : Q.pin),
        btn('questGo:' + i, label, 'primary'),
      )
      html += hint(Q.rest) + (target >= 0 || task.kind === 'dip' ? hint(Q.tipCook) : '')
    }
  }
  return ui.frame(Q.title, html, 'reader chronic', back)
}

export function questAction(ui: Panels, i: number, leave: () => void) {
  const { s, game } = ui
  if (i !== localId(s)) return
  const guest = city(s.here, s).guest,
    task = objective(s, i)
  if (task) s.pinned = i
  if (task?.kind === 'crop') {
    ui.crop = task.goal
    ui.open('garden')
    return
  }
  if (task?.kind === 'delivery') {
    ui.open('job')
    return
  }
  if (task?.kind === 'cat') {
    ui.open('cat')
    return
  }
  if (task?.kind === 'prop') {
    if (s.owned.includes(task.goal)) {
      game.place(task.goal)
      ui.render()
      return
    }
    ui.open('decorate')
    ui.modal.querySelector('[data-a="purchase:' + task.goal + '"]')?.scrollIntoView({ block: 'center' })
    return
  }
  const food = task ? requiredFood(i, task) : -1
  if (food >= 0 && !s.menu.includes(food)) {
    ui.open('menu', foods[food].type)
    ui.search = foods[food].name
    ui.key = 'recipe'
    ui.idx = food
    ui.render(false)
    return
  }
  if (task && (task.kind === 'dip' || task.kind === 'platter') && s.counter.stock[task.goal] === 0) {
    ui.open('counter')
    ui.tab = 2
    ui.render(false)
    ui.modal.querySelector('[data-a="refill:' + task.goal + '"]')?.scrollIntoView({ block: 'center' })
    return
  }
  const index = s.tables.findIndex((t) => t.guest === guest && t.phase > 0 && t.phase < 6)
  if (index >= 0) {
    const t = s.tables[index]
    if (t.phase === 1) {
      ui.open('order', index)
      if (food >= 0) {
        ui.tab = foods[food].type
        ui.render(false)
      }
      return
    }
    if (t.phase === 2) {
      ui.open('heat', index)
      return
    }
    leave()
    document.querySelectorAll('.tableTarget')[index]?.scrollIntoView({ block: 'center' })
    return
  }
  if (game.inviteLocal(i)) {
    leave()
    document.querySelector('#view')?.scrollTo(0, 0)
  } else leave()
}
