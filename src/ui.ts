import { nextStory, Q } from './quests.ts'
import { wardrobeTile } from './diners.ts'
import { mealIcons } from '../.generated/meals.ts'
import { thumbnails } from '../.generated/thumbnails.ts'
import { gardenAt, readyTrap } from './garden.ts'
import { D, opensAt, restock } from './condiments.ts'
import service from './service.json' with { type: 'json' }
import { B, city, growth } from './chain.ts'
import morphdom from 'morphdom'
import {
  createElement,
  Settings,
  Pause,
  Play,
  X as Close,
  ChevronRight,
  Check,
  Lock,
  ClipboardList,
  Flame,
  Volume2,
  RotateCcw,
  ArrowLeft,
  CircleHelp,
  Sprout,
  Clock3,
  Droplet,
  Mail,
  Sparkles,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Sun,
  CloudRain,
  Wind,
  Leaf,
  Fish,
  Slice,
  CookingPot,
  GlassWater,
  Utensils,
  HandPlatter,
  Repeat2,
} from 'lucide'
import { art, W, missions, X, L, foods, clamp } from './data.ts'
import { level, pending, progress, target, hireAt, expandAt, type Game } from './game.ts'
import type { Scene } from './scene.ts'
import P from './path.json' with { type: 'json' }
import road from './road.json' with { type: 'json' }
const R = { ...road, tasks: missions.map((m) => m.name) }
export { P, R }
const symbols = {
  Settings,
  Pause,
  Play,
  Close,
  ChevronRight,
  Check,
  Lock,
  ClipboardList,
  Flame,
  Volume2,
  RotateCcw,
  ArrowLeft,
  CircleHelp,
  Sprout,
  Clock3,
  Droplet,
  Mail,
  Sparkles,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Sun,
  CloudRain,
  Wind,
  Leaf,
  Fish,
  Slice,
  CookingPot,
  GlassWater,
  Utensils,
  HandPlatter,
  Repeat2,
}
const marks: Partial<Record<keyof typeof symbols, string>> = {}
export function svg(k: keyof typeof symbols) {
  return (marks[k] ??= createElement(symbols[k]).outerHTML)
}
export function img(n: string, i: number | string = '', c = '') {
  const small = c !== 'giant' && c !== 'bust' && thumbnails[n + i]
  return `<img class="${c}" src="${small || art(n, i)}" alt="" draggable="false">`
}
export const icon = (i: number, c = 'mini') => img('icons', i, c)
export const actor = (i: number, c = 'avatar') => img('actors', i, c)
export function portrait(guest: number, outfit?: number) {
  const tile = wardrobeTile(guest, outfit)
  if (tile < 0) return actor(guest + 4)
  return `<span class="avatar guestLook" style="background-image:var(--wardrobe${tile},none);--base:var(--wardrobe${tile}-base,visible)">${actor(guest + 4, '')}</span>`
}
export const detailedDish = (id: number, c = 'plate') =>
  `<span class="food ${c}" style="background-image:var(--food${foods[id].atlas},url(/art/food${foods[id].atlas}.webp));background-position:${((foods[id].tile % 8) / 7) * 100}% ${(Math.floor(foods[id].tile / 8) / 3) * 100}%"></span>`
export function dish(id: number, size = 'plate') {
  if (size === 'giant') return detailedDish(id, size)
  const { atlas, tile } = foods[id]
  const url = mealIcons[atlas * 8 + Math.floor(tile / 4)]
  return `<span class="food ${size}" style="background-image:url(${url});background-size:400% 100%;background-position:${((tile % 4) / 3) * 100}% 0"></span>`
}
export const item = (id: number, c = 'mini') =>
  id < 6 ? icon([12, 13, 14, 15, 16, 10][id], c) : dish([192, 320, 0, 352, 544, 576, 288, 512][id - 6], c)
export const coin = (n: number) =>
  icon(8) +
  n.toLocaleString('zh-CN', n >= 100000 ? { notation: 'compact', maximumFractionDigits: 1 } : undefined)
export const btn = (a: string, txt: string, c = '', disabled = false, title = '') =>
  `<button type="button" data-a="${a}" class="${c}" ${disabled ? 'disabled' : ''} ${title ? 'aria-label="' + title + '"' : ''}>${txt}</button>`
export const row = (...args: string[]) =>
  '<div class="row">' +
  args
    .filter(Boolean)
    .map((t) => (/^<(button|div|small|h[1-6]|b|a)\b/.test(t) ? t : '<span class="unit">' + t + '</span>'))
    .join('') +
  '</div>'
export const chip = (txt: string) => '<span class="chip">' + txt + '</span>'
export const hint = (txt: string) => '<p class="hint">' + txt + '</p>'
export const after = (n: number) => P.after.replace('{n}', String(n))
export const bar = (n: number, m: number) =>
  `<div class="bar"><i style="width:${clamp((n / m) * 100, 0, 100)}%"></i></div>`
export const timer = (until: number) => Math.ceil(Math.max(0, until - Date.now()) / 1000) + L.second
export const navs = ['menu', 'crew', 'decorate', 'album', 'bag', 'garden', 'accounts'] as const
const contents = new WeakMap<HTMLElement, string>()
const set = (el: HTMLElement, html: string) => {
  if (contents.get(el) === html) return
  const target = document.createElement('div')
  target.innerHTML = html
  morphdom(el, target, { childrenOnly: true })
  contents.set(el, html)
}
const pos = (x: number, y: number) => `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px`
export function drawHud(game: Game, scene: Scene, paused: boolean) {
  const s = game.s,
    root = document.querySelector<HTMLElement>('#hud')!,
    hits = document.querySelector<HTMLElement>('#hits')!
  const { u, phone, portrait: p, tableWidth: tw } = scene,
    n = s.totals.served
  const unread = pending(s).length
  const story = nextStory(s)
  const task = s.tasks,
    goal = target(task),
    done = progress(s)[task] ?? 0,
    complete = done >= goal
  const lazy = s.crew.some((c) => c.lazy > 0),
    available = s.crew.some((c, i) => !c.level && n >= hireAt[i])
  const toolbar = navs
    .map((k, i) => {
      if (n < [0, 12, 0, 1, 0, gardenAt, 0][i]) return ''
      const badge = [
        false,
        lazy || available,
        s.localServed >= expandAt(s),
        unread > 0,
        false,
        readyTrap(s, Date.now()) || s.plots.some((v) => v.crop !== -1 && v.until <= Date.now()),
        false,
      ][i]
      return btn(
        k,
        icon(i, 'navicon') +
          '<b>' +
          (i === 3 ? X.book : L[k]) +
          '</b>' +
          (badge ? '<i class="dot"></i>' : ''),
        'nav',
      )
    })
    .join('')
  const nextShop = growth(s),
    jobName = n >= 18 && game.request().feast ? P.banquet : P.jobs
  const labels = [L.idle, L.cook, L.cooking, L.serve, L.eating, L.pay, L.clean]
  let jump = ''
  if (phone && scene.h > scene.viewport + 28) {
    const start = scene.host.parentElement!.scrollTop
    const bottom = start + scene.viewport
    const focus = (i: number) => [1, 3, 5, 6].includes(s.tables[i].phase)
    const above = scene.positions.findIndex((point, i) => focus(i) && point.y - start < 118)
    const margin = Math.max(85, scene.w * 0.22)
    const below = scene.positions.findIndex((point, i) => focus(i) && point.y > bottom - margin)
    const near = scene.positions.findIndex(
      (point, i) => focus(i) && Math.abs(point.y - (bottom - margin - 13)) < 40,
    )
    const onRight = near >= 0 ? near % 2 === 0 : (below >= 0 ? below : s.tables.length - 1) % 2 === 1
    const desc = (i: number) => i + 1 + X.table + ' · ' + labels[s.tables[i].phase]
    if (start > 42)
      jump += btn(
        'jump:' + (above >= 0 ? above : -1),
        svg('ArrowUp') + (above >= 0 ? desc(above) : service.up),
        'jump above',
      )
    if (scene.h - bottom > 24)
      jump += btn(
        'jump:' + (below >= 0 ? below : s.tables.length - 1),
        svg('ArrowDown') + (below >= 0 ? desc(below) : service.down),
        'jump below' + (onRight ? ' end' : ''),
      )
  }
  const hud = `<div class="status">
 ${btn('chain', actor(0, 'owner') + '<div class="rank"><b>' + W.title + '</b><div class="rankline">' + W.guests[city(s.here, s).guest].city + ' · ' + B.chain + svg('ChevronRight') + '</div></div>' + (nextShop.ready && s.coins >= nextShop.cost ? '<i class="dot"></i>' : ''), 'profile', false, B.map)}
 <div class="date">${X.week + s.day + L.day} · Lv.${level(s)}${bar(s.xp % 100, 100)}</div>
 </div>
 <div class="controls">${btn('bag:1', coin(s.coins), 'money')}${btn('speed', s.speed + '×', 'circle', false, L.speed)}${btn('pause', svg(paused ? 'Play' : 'Pause'), 'circle', false, paused ? L.resume : L.pause)}${btn('settings', svg('Settings'), 'circle', false, L.settings)}</div>
 <div class="missions">${btn('road', icon(10, 'reward') + '<div><small>' + (complete ? L.claim : R.tasks[task] ? Math.min(done, goal) + ' / ' + goal : '✓') + '</small><b>' + (R.tasks[task] ?? P.completed) + '</b></div>' + svg('ChevronRight'), 'mission' + (complete ? ' ready' : ''))}</div>
 <div class="side">${story >= 0 ? btn('chapter:' + story, svg('BookOpen') + '<b>' + Q.short + '</b>' + (s.arcs[story].done ? '<i class="dot"></i>' : ''), 'sidebtn storyIcon', false, Q.title) : ''}
 ${unread ? btn('tale:' + pending(s)[0], svg('Mail') + '<b>' + L.newStory + '</b><i class="dot"></i>', 'sidebtn', false, L.newStory) : ''}
 ${n >= 18 ? btn('job', svg('ClipboardList') + '<b>' + jobName + '</b>', 'sidebtn', false, jobName) : ''}</div>
 ${jump}<nav>${toolbar}</nav>
 ${paused ? btn('pause', svg('Play') + X.begin, 'pauseBanner') : ''}`
  set(root, hud)
  let html = ''
  const st = scene.station
  const open = s.totals.served >= opensAt,
    low = s.counter.signature.some((i) => s.counter.stock[i] < 2) && !restock(s)
  if (open)
    html += `<button data-a="counter" class="station" style="${pos(st.x, st.y)};width:${st.width}px;height:${st.width * 0.854}px"><span>${open ? '' : svg('Lock')}${D.name}${low ? '<i class="dot"></i>' : ''}</span></button>`
  const q = scene.door
  if (s.queue.length)
    html += `<div class="touch" style="${pos(q.x, q.y + 8 * u)}">${btn('seat', actor(s.queue[0] + 4, 'invisible') + '<span>' + L.seat + (s.queue.length > 1 ? ' ×' + s.queue.length : '') + '</span>', 'door')}</div>`
  const talking = s.tables
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.phase === 4 || (t.phase === 1 && t.patience < 23) || t.phase === 5)
  const speaker = talking[Math.floor(scene.clock / 7) % talking.length]?.i
  s.tables.forEach((t, i) => {
    const { x, y } = scene.positions[i],
      g = W.guests[t.guest]
    const phase = t.phase
    const action = phase === 2 ? X.fire : labels[phase]
    const hasRoom =
      s.tables.length === 2 ||
      (phone
        ? i === 1 || i === 2
        : i < (p ? 2 : s.tables.length > 4 ? 3 : 2) && (!s.crew[1].level || i !== 1))
    const speech =
      g && hasRoom && i === speaker && scene.clock % 7 < 3.3
        ? phase === 4
          ? g.eat
          : phase === 1
            ? g.hungry
            : g.pay
        : ''
    const mark =
      phase === 1
        ? icon(0)
        : phase === 3
          ? icon(11)
          : phase === 5
            ? icon(8)
            : phase === 6
              ? svg('Sparkles')
              : phase === 2
                ? svg('Flame')
                : ''
    const quick = n >= 18 && phase === 1
    html += `<div class="tableTarget ${s.tables.length === 2 ? 'smallRoom' : ''} ${i % 2 ? 'rightTable' : 'leftTable'}" style="${pos(x, y)};width:${tw}px;height:${tw * 0.84}px">
 ${btn('table:' + i, '', 'surface', false, i + 1 + X.table + ' ' + labels[phase])}
 ${speech ? '<div class="speech" style="' + (!phone && open && i === 1 && s.tables.length > 2 ? 'left:12%' : '') + '">' + speech + '</div>' : ''}
 ${phase === 4 ? '<div class="eatBar">' + bar(Math.ceil(t.remaining * 10), 80) + '</div>' : phase ? '<div class="bubble phase' + phase + '">' + btn('table:' + i, mark + action + (phase === 2 ? ' ' + Math.ceil(t.remaining) : ''), 'act') + (quick ? btn('quick:' + i, R.quick, 'quick') : '') + '</div>' : ''}
 ${(phase === 1 && s.pace) || (phase === 3 && s.pace) ? '<div class="patience">' + bar(Math.ceil(t.patience), 75) + '</div>' : ''}
 </div>`
  })
  if (!s.catUntil || s.catUntil <= Date.now())
    html += `<button class="cat" data-a="cat" style="${pos(scene.cat.x, scene.cat.y)}" aria-label="${L.cat}">${s.catUntil ? icon(10) : '<span>♥</span>'}</button>`
  s.crew.forEach((c, i) => {
    if (c.lazy > 0) {
      const a = scene.people.get('c' + i)?.sprite
      if (a)
        html += `<button class="sleep" data-a="wake:${i}" style="${pos(Math.round(a.x), Math.round(a.y - 82 * u))}">${W.staff[i].lazy}  zZ</button>`
    }
  })
  set(hits, html)
}
