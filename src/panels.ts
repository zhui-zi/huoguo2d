import { Q, localId, finished } from './quests.ts'
import { preloadBook, chapter, shelf } from './storyPanel.ts'
import { CloudSync, N } from './cloud.ts'
import { cloudPanel } from './cloudPanel.ts'
import { orderPanel, pickJob } from './orderPanel.ts'
import { O, zone } from './furnish.ts'
import { dining } from './orders.ts'
import reset from './reset.json' with { type: 'json' }
import { H, passes } from './heat.ts'
import morphdom from 'morphdom'
import messages from './messages.json' with { type: 'json' }
import { counterPanel } from './counterPanel.ts'
import { gardenPanel } from './gardenPanel.ts'
import { gardenLayout } from './gardenLayout.ts'
import { crops } from './garden.ts'
import { earnings, recordedMix, researchBar, trialDetails, trialProgress } from './researchPanel.ts'
import { missingSides, researchPlan, shortage, trial } from './research.ts'
import { Kitchen } from './kitchen.ts'
import { kitchenPanel } from './kitchenPanel.ts'
import researchText from './research.json' with { type: 'json' }
import { D, opensAt } from './condiments.ts'
import service from './service.json' with { type: 'json' }
import {
  S,
  C,
  B,
  Post,
  stars,
  goals,
  openingGift,
  activePairs,
  canStudy,
  required,
  city,
  growth,
  placeName,
  localTaste,
  daily,
} from './chain.ts'
import {
  L,
  W,
  G,
  missions,
  groups,
  X,
  stories,
  refs,
  items,
  guestTaste,
  foods,
  types,
  hireCosts,
  decorCosts,
  decorValue,
  market,
  unitCosts,
} from './data.ts'
import {
  Game,
  price,
  pending,
  level,
  charm,
  staffCount,
  target,
  progress,
  trainCost,
  expandAt,
  expandCost,
  hireAt,
  type Report,
  type State,
} from './game.ts'
import {
  P,
  R,
  svg,
  img,
  icon,
  item,
  actor,
  portrait,
  dish,
  coin,
  btn,
  row,
  chip,
  hint,
  after,
  bar,
  timer,
} from './ui.ts'
const small = (txt: string) => '<small>' + txt + '</small>'
const grid = (cards: string[], cls = '') => '<div class="grid ' + cls + '">' + cards.join('') + '</div>'
const tabs = (a: string, labels: string[], sel: number) =>
  '<div class="tabs">' + labels.map((t, i) => btn(a + ':' + i, t, sel === i ? 'sel' : '')).join('') + '</div>'
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const badge = (text: string) => '<b class="badge">' + text + '</b>'
export class Panels {
  reviewStep = -1
  rechoose = false
  cloud = new CloudSync()
  key = ''
  painted = ''
  tab = 0
  idx = 0
  filter = 0
  taste = -1
  search = ''
  group = -1
  page = 0
  slot = -1
  crop = 0
  seedPage = 0
  fertilizing = false
  kitchen?: Kitchen
  kitchenHelp = false
  bookmark?: { key: string; idx: number; tab: number; scroll: number }
  gardenLayout = gardenLayout(innerWidth, innerHeight)
  fromGarden = false
  supplyRecipe = -1
  supplyItem = -1
  supplySides: number[] = []
  storyChoice = -1
  jobOrder: number[] = []
  private batches = new WeakMap<object, number[]>()
  get choiceBatches() {
    const order = this.key === 'pick' ? this.jobOrder : this.s.tables[this.idx]
    let current = this.batches.get(order)
    if (!current) this.batches.set(order, (current = [0, 0, 0, 0]))
    return current
  }
  dipIndex = -1
  draft: number[] = []
  selectedTable = -1
  pickIndex = 0
  heatAt = 0
  heatPoint = 0
  heldHeat: number | null = null
  candidate?: State
  modal = document.querySelector<HTMLElement>('#modal')!
  constructor(public game: Game) {}
  get s() {
    return this.game.s
  }
  remember() {
    this.bookmark = {
      key: this.key,
      idx: this.idx,
      tab: this.tab,
      scroll: this.modal.querySelector('.body')?.scrollTop ?? 0,
    }
  }
  goBack() {
    const saved = this.bookmark
    if (!saved) return this.close()
    const { key, idx, tab, scroll } = saved
    this.bookmark = undefined
    this.kitchen = undefined
    this.kitchenHelp = false
    this.key = key
    this.idx = idx
    this.tab = tab
    this.render(false)
    this.modal.querySelector('.body')!.scrollTop = scroll
  }
  openKitchen(ids: number[]) {
    this.remember()
    this.kitchen = new Kitchen(ids, this.tab)
    this.kitchenHelp = false
    this.open('kitchen')
  }
  open(key: string, n = 0) {
    let visitTrap = false
    if (key !== 'garden' && key !== 'bag') {
      this.supplyRecipe = this.supplyItem = -1
      this.supplySides = []
    } else if (this.key === 'recipe' || this.key === 'kitchen') {
      const pot = this.kitchen
      this.supplyRecipe = pot ? (pot.tasted ? pot.result : pot.target) : this.idx
      const c = trial(this.supplyRecipe)
      const main = c?.ingredient ?? pot?.parts[0] ?? -1
      this.supplySides = pot?.sides.length
        ? pot.sides.filter((i) => !this.s.bag[i])
        : missingSides(this.s, this.supplyRecipe)
      const shortMain = this.s.bag[main] < (c?.amount ?? 1)
      this.supplyItem = shortMain ? main : (this.supplySides[0] ?? main)
      visitTrap = this.supplyItem === 6 && (shortMain || !this.s.bag[6])
      const crop = crops.findIndex((v) => v.item === this.supplyItem)
      if (key === 'garden') this.crop = Math.max(crop, 0)
    }
    this.fromGarden = key === 'bag' && (this.key === 'garden' || (this.key === 'bag' && this.fromGarden))
    this.cloud.confirm = undefined
    this.reviewStep = -1
    this.rechoose = false
    if (key === 'chapter') preloadBook(this)
    if (key === 'combo') this.page = 0
    this.key = key
    this.idx = n
    this.tab = 0
    if (key === 'garden') {
      this.seedPage = Math.floor(this.crop / 3)
      this.fertilizing = false
      if (visitTrap) this.tab = 3
    }
    if (key === 'recipe') this.tab = foods[n].type
    this.slot = -1
    this.storyChoice = -1
    if (key === 'chain' || key === 'bag' || key === 'album' || key === 'settings' || key === 'accounts')
      this.tab = n
    if (key === 'order') {
      this.page = 0
      this.taste = -1
      this.group = -1
      this.search = ''
      this.tab = this.s.tables[n].order.some((id) => foods[id].type === 0) ? 1 : 0
    }
    if (key === 'menu') {
      this.filter = 0
      this.search = ''
      this.taste = -1
      this.page = 0
      this.group = -1
      this.tab = n
    }
    if (key === 'counter') {
      this.dipIndex = n - 1
      this.draft = [
        ...(this.dipIndex < 0
          ? this.s.counter.signature
          : (this.s.tables[this.dipIndex].dip ?? this.s.counter.signature)),
      ]
    }
    if (key === 'decorate') this.selectedTable = -1
    if (key === 'job') this.jobOrder = this.game.request().suggestions
    if (key === 'heat') {
      this.heatAt = performance.now()
      this.heatPoint = 0
      this.heldHeat = null
    }
    this.render(false)
  }
  close() {
    this.key = this.painted = ''
    this.supplyRecipe = this.supplyItem = -1
    this.supplySides = []
    this.kitchen = undefined
    this.kitchenHelp = false
    this.bookmark = undefined
    this.fromGarden = false
    document.querySelector<HTMLElement>('#game')!.inert = false
    this.modal.hidden = true
    this.modal.innerHTML = ''
    this.candidate = undefined
  }
  frame(title: string, content: string, cls = '', back = 'close') {
    return `<section class="panel ${cls}" role="dialog" aria-modal="true" aria-label="${title}"><header>${btn(back, svg(back === 'close' ? 'Close' : 'ArrowLeft'), 'back', false, L.back)}<h1>${title}</h1><span class="wallet">${coin(this.s.coins)}</span></header><div class="body">${content}</div></section>`
  }
  render(preserve = true) {
    if (!this.key) return
    const b = this.modal.querySelector('.body'),
      scroll = preserve ? (b?.scrollTop ?? 0) : 0
    const t = this.modal.querySelector('.tabs'),
      x = preserve ? (t?.scrollLeft ?? 0) : 0
    const routes: Record<string, () => string> = {
      shelf: () => shelf(this),
      chapter: () => chapter(this),
      cloud: () => cloudPanel(this),
      counter: () => counterPanel(this),
      pick: () => pickJob(this),
      chain: () => this.chain(),
      combo: () => this.combo(),
      pairs: () => this.pairs(),
      menu: () => this.menu(),
      recipe: () => this.recipe(),
      kitchen: () => kitchenPanel(this),
      crew: () => this.crew(),
      decorate: () => this.decorate(),
      album: () => this.album(),
      tale: () => this.tale(),
      bag: () => this.bag(),
      garden: () => gardenPanel(this),
      cat: () => this.cat(),
      accounts: () => this.accounts(),
      settings: () => this.settings(),
      order: () => orderPanel(this),
      heat: () => this.heat(),
      road: () => this.road(),
      job: () => this.job(),
      importSave: () => this.confirm(),
      clearSave: () => this.confirmClear(),
    }
    const html = routes[this.key]()
    if (this.painted === this.key) {
      const temp = document.createElement('div')
      temp.innerHTML = html
      morphdom(this.modal, temp, {
        childrenOnly: true,
        // The image loader owns the live backdrop, including retries.
        onBeforeElUpdated: (el) => !el.classList.contains('copper'),
      })
    } else {
      this.modal.innerHTML = html
      this.painted = this.key
    }
    document.querySelector<HTMLElement>('#game')!.inert = true
    this.modal.hidden = false
    this.modal.querySelector('.body')!.scrollTop = scroll
    const strip = this.modal.querySelector('.tabs')
    if (strip) {
      strip.scrollLeft = x
      const el = strip.querySelector<HTMLElement>('.sel')
      if (
        el &&
        (el.offsetLeft < strip.scrollLeft ||
          el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth)
      )
        strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2
    }
  }
  chain() {
    const s = this.s,
      g = growth(s),
      cityInfo = city(g.n, s)
    const list = [{ id: s.here, served: s.localServed, theme: s.theme, tables: s.tables }, ...s.remote].sort(
      (a, b) => a.id - b.id,
    )
    let body = tabs('tab', [B.next, B.shops + ' ' + list.length, service.route, Post.name], this.tab)
    body += row(
      chip(placeName(s.here, s)),
      B.fav + ' · ' + L.tastes[localTaste(s)],
      B.income + coin(daily(s)) + '/' + L.day,
    )
    if (this.tab === 0) {
      const gift = openingGift(s, g.n)
      body +=
        img('city', cityInfo.id, 'panorama') +
        `<div class="invite">${actor(cityInfo.guest + 4, 'bust')}<div><h2>${placeName(g.n, s)}</h2>${cityInfo.desc}<p>“${cityInfo.letter}”</p></div></div>`
      body +=
        row(
          B.all + ' ' + Math.min(s.totals.served, g.total) + ' / ' + g.total,
          B.quota + ' ' + Math.min(g.served, 12) + ' / 12',
        ) + bar(s.totals.served, g.total)
      body += row(
        B.reward,
        gift === undefined ? item(2) + items[2].name + ' ×5' : dish(gift, 'thumb') + foods[gift].name,
        btn('openStore', B.newShop + coin(g.cost), 'primary', !g.ready || s.coins < g.cost),
      )
      body += hint(B.plan + B.unlimited) + hint(B.localTip) + btn('shelf', Q.title, 'block')
    } else if (this.tab === 1) {
      body += hint(B.branchTip + B.share) + row(B.earned, coin(s.dividends))
      body += grid(
        list.map((b) =>
          btn(
            'visit:' + b.id,
            img('city', city(b.id, s).id, 'postcard') +
              '<div><b>' +
              placeName(b.id, s) +
              '</b>' +
              small(
                b.served +
                  X.table +
                  ' · ' +
                  b.tables.length +
                  L.table +
                  ' ' +
                  '★'.repeat(stars(s, b.id, b.served)),
              ) +
              '</div>' +
              chip(s.here === b.id ? B.current : B.go),
            'storyrow',
            s.here === b.id,
          ),
        ),
        'two',
      )
    } else if (this.tab === 2) {
      body +=
        hint(B.plan + B.unlimited) +
        grid(
          B.cities.map((v, id) => {
            const visited = s.locations.some((v) => v.cityId === id)
            const status = id === cityInfo.id ? B.next : visited ? svg('Check') : svg('Lock')
            const name = W.guests[v.guest].city
            const caption = id === 0 ? B.home : visited ? B.open : after(48 + 36 * (id - 1))
            return `<article class="card destination">${img('city', v.id)}<h3>${status} ${name}</h3>${small(foods[v.reward].name)}${chip(caption)}</article>`
          }),
          'decos',
        )
    } else {
      const current = city(s.here, s),
        food = foods[current.reward],
        selected = s.featured[food.type] === food.id
      const earned = stars(s, s.here, s.localServed),
        card = Post.cards[current.id]
      body += row(
        Post.rank,
        '<b class="stars">' + '★'.repeat(earned) + '☆'.repeat(3 - earned) + '</b>',
        '+' + coin(earned * 15) + ' / ' + L.day,
      )
      body +=
        hint(Post.hint) +
        btn(
          'chapter:' + current.id,
          Q.title + ' · ' + (finished(s, current.id) ? Q.done : Q.here),
          'green block',
        )
      body += goals(s, s.here, s.localServed)
        .map(
          (v) =>
            '<article class="goal">' +
            row(v.title, Math.min(v.value, v.max) + ' / ' + v.max) +
            bar(v.value, v.max) +
            '</article>',
        )
        .join('')
      body += row(
        dish(food.id, 'thumb') + food.name,
        btn('special', selected ? Post.applied : Post.select, 'primary', selected),
        btn('counter', D.name),
      )
      body += hint(Post.when + ' · ' + Post.menuTip)
      body +=
        earned < 3
          ? row(svg('Lock') + Post.card, Post.cover)
          : img('city', current.id, 'panorama') +
            '<h3>' +
            card.title +
            '</h3><blockquote>' +
            card.text +
            '</blockquote>'
    }
    return this.frame(B.map, body)
  }
  combo() {
    const s = this.s
    const count = 8,
      pages = Math.ceil(C.combos.length / count)
    this.page = Math.max(0, Math.min(this.page, pages - 1))
    const pager = row(
      btn('page:-1', '‹', '', this.page === 0),
      chip(this.page + 1 + ' / ' + pages),
      btn('page:1', '›', '', this.page === pages - 1),
    )
    const cards = C.combos.slice(this.page * count, (this.page + 1) * count).map((c) => {
      const ok = s.discovered.includes(c.id),
        ids = c.groups.map((group) => s.menu.find((id) => foods[id].group === group))
      return `<article class="card menuSet"><b>${c.name} ${ok ? badge(C.known) : ''}</b><div>${ids.map((id, j) => dish(id ?? foods.find((f) => f.group === c.groups[j])!.id, 'thumb')).join('')}</div>${small(c.groups.map((j) => L.groups[j]).join(' + '))}${small(c.desc)}${btn('setCombo:' + c.id, s.totals.served < c.unlock ? after(c.unlock) : C.apply, '', s.totals.served < c.unlock || ids.includes(undefined))}</article>`
    })
    return this.frame(
      C.combo + ' ' + s.discovered.length + '/' + C.combos.length,
      hint(C.comboHint + C.saveCombo) + pager + grid(cards, 'two') + pager,
      'wide',
      'menu',
    )
  }
  pairs() {
    const s = this.s,
      active = activePairs(s)
    return this.frame(
      C.pair,
      hint(O.near) +
        row(
          C.pairBonus,
          coin(active.length * 3),
          btn('tidy', O.tidy, 'primary', !s.owned.some((id) => id >= 3)),
        ) +
        grid(
          C.pairs.map(
            (v) =>
              `<article class="card"><b>${v.name} ${active.includes(v) ? badge(C.pairReach) : ''}</b><div>${v.ids.map((id) => img('props', id - 3, 'avatar')).join(' + ')}</div>${small(v.ids.map((id) => W.decor[id].name).join(' + '))}${chip('+' + coin(3))}${btn('pair:' + v.id, O.match, 'block', active.includes(v) || !v.ids.every((id) => s.owned.includes(id)))}</article>`,
          ),
          'two',
        ),
      'wide',
      'decorate',
    )
  }
  review() {
    const r = this.s.review
    if (!r) return hint(G.empty)
    return (
      row(
        portrait(r.guest, r.outfit),
        '<div><b>' +
          W.guests[r.guest].name +
          ' · ' +
          (r.happy ? C.satisfied : C.missing) +
          '</b>' +
          small(
            C.liked +
              ' ×' +
              r.matched +
              ' · ' +
              (r.combo >= 0 ? C.combos[r.combo].name : C.noCombo) +
              (r.perfect ? ' · ' + L.perfectHeat : ''),
          ) +
          '</div>',
        C.earned + coin(r.net),
      ) +
      row(
        B.bonus + ' +' + r.local,
        D.bowl + ' +' + r.dip,
        C.pairBonus + ' +' + r.pairs,
        C.familiar + ' +' + (r.regular ? 8 : 0),
      )
    )
  }

  filtered() {
    const s = this.s
    const known = new Set(s.menu)
    return foods.filter(
      (f) =>
        f.type === this.tab &&
        (this.taste < 0 || f.taste === this.taste) &&
        (this.group < 0 || this.group === f.group) &&
        (!this.filter ||
          (this.filter === 3 && canStudy(s, f.id) && !known.has(f.id) && !shortage(s, f.id)) ||
          (this.filter < 3 && known.has(f.id) === (this.filter === 1))) &&
        f.name.includes(this.search.trim()),
    )
  }
  menu() {
    const s = this.s,
      list = this.filtered(),
      count = 24
    const pages = Math.max(1, Math.ceil(list.length / count))
    this.page = Math.min(this.page, pages - 1)
    const type = types.map(
      (n, i) =>
        n +
        ' ' +
        s.menu.filter((id) => foods[id].type === i).length +
        '/' +
        foods.filter((f) => f.type === i).length,
    )
    const plan = researchPlan(
      s,
      list.map((f) => f.id),
    )
    const opts = (a: string[], v: number) =>
      a
        .map((name, i) => (name ? `<option value="${i}" ${v === i ? 'selected' : ''}>${name}</option>` : ''))
        .join('')
    const filters = `<div class="filters"><input id="search" type="search" placeholder="${L.search}" value="${esc(this.search)}" maxlength="20"><select id="group"><option value="-1">${L.all}</option>${opts(
      L.groups.map((name, i) => (groups[i].type === this.tab ? name : '')),
      this.group,
    )}</select><select id="taste"><option value="-1">${L.taste}</option>${opts(L.tastes, this.taste)}</select><select id="filter">${opts([L.all, L.learned, L.locked, service.available], this.filter)}</select></div>`
    const cards = list.slice(this.page * count, this.page * count + count).map((f) => {
      const known = s.menu.includes(f.id)
      const unlocked = canStudy(s, f.id)
      const status = known
        ? coin(price(s, f.id))
        : !unlocked
          ? required(f.id) + X.table
          : shortage(s, f.id)
            ? researchText.short
            : researchText.ready
      const mark =
        s.featured[this.tab] === f.id
          ? badge(L.featured)
          : plan.ids.includes(f.id)
            ? '<span class="batchMark">' + svg('Check') + '</span>'
            : !known && !unlocked
              ? svg('Lock')
              : ''
      return btn(
        'recipe:' + f.id,
        dish(f.id) + `<b>${f.name}</b>${small(L.tastes[f.taste] + ' · ' + status)}${mark}`,
        'card foodcard' + (known ? '' : ' unknown'),
      )
    })
    return this.frame(
      L.menu,
      tabs('type', type, this.tab) +
        filters +
        researchBar(s, plan, this.tab) +
        (cards.length ? grid(cards, 'recipes') : hint(this.filter === 3 ? messages.none : L.noResult)) +
        row(
          btn('page:-1', '‹', '', !this.page),
          chip(this.page + 1 + ' / ' + pages),
          btn('page:1', '›', '', this.page + 1 >= pages),
        ),
      'wide',
    )
  }
  recipe() {
    const s = this.s,
      id = this.idx,
      f = foods[id],
      known = s.menu.includes(id)
    return this.frame(
      X.detail,
      `<div class="center">${dish(id, 'giant')}<h2>${f.name}</h2>${chip(L.groups[f.group])} ${chip(L.tastes[f.taste])}<p>${f.desc}</p></div>` +
        row(
          L.price + coin(price(s, id)),
          L.ingredients + item(f.ingredient) + items[f.ingredient].name,
          X.sold + ' × ' + s.sold[id],
        ) +
        (known
          ? recordedMix(s, id) +
            hint(G.price) +
            hint(G.menu) +
            btn('feature:' + id, (s.featured[f.type] === id ? L.cancel : '') + L.featured, 'primary block')
          : trialDetails(s, id)),
      known ? 'compact' : 'compact trialPanel',
      'toMenu',
    )
  }
  crew() {
    const s = this.s
    return this.frame(
      L.crew,
      row(
        chip(L.team + ' ' + staffCount(s) + ' / 4'),
        L.wage + ' ' + coin(staffCount(s) * 3) + ' / ' + X.table,
        icon(15) + s.bag[3],
      ) +
        hint(G.staff + S.trainingTip) +
        grid(
          [3, 0, 2, 1].map((i) => {
            const c = s.crew[i],
              a = W.staff[i],
              locked = s.totals.served < hireAt[i]
            const title = `<h3>${a.name} ${chip(a.job)} ${c.level ? 'Lv.' + c.level : ''}</h3>`
            const op = c.level
              ? row(
                  btn(
                    'train:' + i,
                    c.level === 5
                      ? L.fullLevel
                      : L.train + ' ' + coin(trainCost(c.level)) + ' ' + icon(15) + '1',
                    'primary',
                    c.level === 5,
                  ),
                  c.lazy ? btn('wake:' + i, L.supervise) : small(L.work + ' ×' + c.jobs),
                )
              : btn(
                  'hire:' + i,
                  locked ? after(hireAt[i]) : L.hire + ' ' + coin(hireCosts[i]),
                  'primary block',
                  locked,
                )
            return `<article class="card worker"><div>${actor(i, 'bust')}<div>${title}<p>${a.trait}</p>${small(c.level ? (c.lazy ? a.lazy : a.working) : L.efficiency + ' · ' + (3.8).toFixed(1) + L.second)}</div></div>${c.level ? bar(c.level, 5) : bar(s.totals.served, hireAt[i])}${op}</article>`
          }),
          'two',
        ),
      'wide',
    )
  }
  decorate() {
    const s = this.s,
      t = this.selectedTable
    const table = t < 0 ? L.applyAll : t + 1 + X.table
    let body =
      tabs('tab', [L.furniture, L.tables, S.theme], this.tab) +
      row(
        chip(L.charm + ' ' + charm(s)),
        L.tips + ' +' + Math.floor(charm(s) / 5),
        btn('pairs', C.pair),
        btn('tidy', O.tidy, 'primary', !s.owned.some((id) => id >= 3)),
      ) +
      hint(O.keep)
    const lockedSize = s.localServed < expandAt(s)
    body += row(
      chip(O.front + ' ' + s.tables.length + ' / 6'),
      s.tables.length < 6
        ? btn(
            'expand',
            lockedSize ? O.local.replace('{n}', String(expandAt(s))) : O.next + coin(expandCost(s)),
            'primary',
            lockedSize || s.coins < expandCost(s),
          )
        : '',
    )
    if (this.tab === 2) {
      return this.frame(
        L.decorateShop,
        body +
          hint(s.tables.length < 3 ? O.onlyLater : S.later) +
          grid(
            S.themes.map((v, id) => {
              const owned = s.themes.includes(id),
                locked = s.totals.served < v.unlock
              return (
                '<article class="card theme">' +
                img('room', id || '') +
                '<b>' +
                v.name +
                '</b>' +
                small(v.desc) +
                btn(
                  'theme:' + id,
                  s.tables.length >= 3 && s.theme === id
                    ? S.inUse
                    : owned
                      ? S.apply
                      : locked
                        ? after(v.unlock)
                        : coin(v.cost),
                  'primary',
                  s.tables.length < 3 || s.theme === id || (!owned && locked),
                ) +
                '</article>'
              )
            }),
            'themes',
          ),
        'wide',
      )
    }
    if (this.tab)
      body +=
        tabs('tableSel', [L.applyAll, ...s.tables.map((_, i) => String(i + 1) + X.table)], t + 1) +
        hint(X.tableTip)
    body += grid(
      W.decor.map((v, i) => {
        const own = s.owned.includes(i),
          placed = s.props.some((p) => p.id === i)
        if (i < 3 !== !!this.tab) return ''
        const look = i < 3 ? img('tables', i * 3) : img('props', i - 3)
        return `<article class="card furniture">${look}<b>${v.name}</b>${small(i < 3 ? v.desc : O.furnitureSlots[zone(i)] + ' · ' + v.desc)}${chip(L.charm + ' +' + decorValue[i])}${own ? btn(i < 3 ? 'style:' + i : (placed ? 'stow:' : 'place:') + i, i < 3 ? table : placed ? L.stow : O.set, placed ? 'green block' : 'block') : btn('purchase:' + i, s.totals.served < v.unlock ? after(v.unlock) : L.buy + ' ' + coin(decorCosts[i]), 'primary block', s.totals.served < v.unlock)}</article>`
      }),
      'decos',
    )
    return this.frame(L.decorateShop, body, 'wide')
  }

  album() {
    const s = this.s,
      seen = s.patrons.filter(Boolean).length
    const intro = tabs(
      'tab',
      [
        L.guests + ' ' + seen + '/' + W.guests.length,
        L.story + ' ' + s.choices.filter((x) => x >= 0).length + '/' + s.choices.length,
        L.souvenir + ' ' + seen + '/' + W.guests.length,
        L.menu + ' ' + s.menu.length,
      ],
      this.tab,
    )
    let body = ''
    if (this.tab === 0)
      body =
        hint(C.rule + C.regularTip) +
        grid(
          W.guests.map(
            (g, i) =>
              `<article class="card guest ${s.patrons[i] ? '' : 'unknown'}">${actor(i + 4)}<b>${g.city} · ${g.name}</b>${small(g.bio)}${chip(L.tastes[guestTaste[i]] + ' · ' + s.patrons[i] + L.times)}${s.hearts[i] === 3 ? btn('invite:' + i, C.familiar + ' · ' + C.invite, 'primary') : small(C.heart + ' ' + s.hearts[i] + '/3')}</article>`,
          ),
          'decos',
        )
    else if (this.tab === 1)
      body =
        row(btn('shelf', Q.title, 'primary'), btn('chapter:' + localId(s), Q.here + ' · ' + Q.resume)) +
        hint(Q.tip) +
        hint(G.story + service.tales) +
        grid(
          s.choices.map((v, id) => {
            const i = id >> 1,
              p = stories[i].parts[id % 2],
              have = s.patrons[i] >= (id % 2 ? 3 : 1)
            return btn(
              'tale:' + id,
              actor(i + 4, 'thumb') +
                '<div><b>' +
                p.title +
                '</b>' +
                small(W.guests[i].city + ' · ' + (id % 2 ? X.again : X.first)) +
                '</div>' +
                (have ? (v < 0 ? badge(X.unread) : svg('Check')) : svg('Lock')),
              'storyrow',
              !have,
            )
          }),
          'two',
        )
    else if (this.tab === 2)
      body =
        hint(G.story) +
        grid(
          stories.map(
            (v, i) =>
              `<article class="card guest ${s.patrons[i] ? '' : 'unknown'}">${img('gifts', 4 + i, 'avatar')}<b>${s.patrons[i] ? v.gift : '???'}</b>${small(W.guests[i].name)}${chip(s.patrons[i] ? X.collected : L.locked)}</article>`,
          ),
          'decos',
        )
    else
      body = grid(
        types.map((type, i) => {
          const n = s.menu.filter((id) => foods[id].type === i).length,
            max = foods.filter((f) => f.type === i).length
          return btn(
            'menu:' + i,
            dish([0, 128, 384, 512][i], 'avatar') + '<b>' + type + ' ' + n + '/' + max + '</b>' + bar(n, max),
            'card',
          )
        }),
        'two',
      )
    if (s.totals.served >= opensAt && this.tab === 3)
      body += btn('bookDip', D.formula + ' ' + s.counter.found.length + '/' + D.blends.length, 'block')
    return this.frame(X.book, intro + body, 'wide')
  }
  tale() {
    const id = this.idx,
      i = id >> 1,
      s = this.s,
      t = stories[i].parts[id % 2],
      g = W.guests[i]
    const choice = this.storyChoice < 0 ? s.choices[id] : this.storyChoice
    const more = pending(s).filter((k) => k !== id)
    return this.frame(
      X.storybook,
      `<div class="story"><div class="storyScape">${img('city', B.cities.find((c) => c.guest === i)?.id ?? 0, 'panorama')}</div><div class="center">${actor(i + 4)}<h2>${t.title}</h2>${chip(g.city + ' · ' + g.name)} ${chip(id % 2 ? X.again : X.first)}</div>${t.text.map((v) => '<p>' + v + '</p>').join('')}<div class="choices">${t.choices.map((v, j) => btn('answer:' + j, v + (s.choices[id] < 0 ? ' ' + item(j ? 3 : 2) + '×' + (j ? 2 : 3) : ''), choice === j ? 'primary' : '')).join('')}</div>
 ${choice < 0 ? '' : `<blockquote>${t.ends[choice]}</blockquote>`}
 ${row(refs[i] ? '<a target="_blank" rel="noreferrer" href="' + refs[i] + '">' + L.source + ' ↗</a>' : '', img('gifts', i + 4, 'thumb') + stories[i].gift, choice < 0 ? btn('close', L.later) : more.length ? btn('tale:' + more[0], L.next, 'primary') : btn('close', P.resume, 'primary'))}${s.locations.some((v) => v.cityId === i) ? btn('chapter:' + i, Q.title + ' · ' + g.city, 'block') : ''}</div>`,
      'reader',
      'album:1',
    )
  }
  bag() {
    const s = this.s,
      sel = s.slots[this.slot]
    const intro = tabs('tab', [L.bag, L.market], this.tab)
    const supplies = [
      ...new Set([
        this.supplyItem,
        ...this.supplySides,
        ...(this.supplyRecipe >= 0 ? [trial(this.supplyRecipe).ingredient, 2] : []),
      ]),
    ].filter((i) => i >= 0)
    const goods = supplies.concat(market.filter((id) => !supplies.includes(id)))
    if (this.tab)
      return this.frame(
        X.shop,
        intro +
          (this.supplyRecipe >= 0
            ? trialProgress(s, this.supplyRecipe, 'market', this.supplySides) + hint(researchText.stock)
            : row(
                G.auto,
                btn('autoBuy', L.autoBuy + ' ' + (s.autoBuy ? L.on : L.off), s.autoBuy ? 'green' : ''),
              )) +
          grid(
            goods.map(
              (i) =>
                `<article class="card goods">${item(i, 'avatar')}<b>${items[i].name}</b>${small(L.stock + ' ×' + s.bag[i])}${row(btn('buy:' + i, coin(unitCosts[i])), btn('bulk:' + i, '×10 ' + coin(unitCosts[i] * 10), 'primary'))}</article>`,
            ),
            'decos',
          ),
        'wide',
      )
    const slots = s.slots
      .map(
        (id, k) =>
          `<button class="slot ${this.slot === k ? 'active' : ''}" data-a="slot:${k}" data-slot="${k}" aria-label="${id < 0 ? X.none : items[id].name}">${id < 0 ? '' : item(id, 'pocket') + '<b>' + s.bag[id] + '</b>'}</button>`,
      )
      .join('')
    const use = ['bag:1', 'bag:1', 'menu', 'crew', 'cat', 'gift'][sel] ?? 'bag:1'
    return this.frame(
      L.bag,
      intro +
        hint(G.bag + S.sellHelp) +
        '<div class="slots">' +
        slots +
        '</div>' +
        row(
          btn('sort', L.sort),
          sel >= 0 ? '<div><b>' + items[sel].name + '</b>' + small(items[sel].desc) + '</div>' : G.earn,
          sel >= 0 && market.includes(sel)
            ? btn('sell:' + sel, L.sell + coin(Math.floor(unitCosts[sel] / 2)), '', !s.bag[sel])
            : '',
          sel >= 0
            ? btn(use, sel === 5 ? L.openGift : L.use, 'primary', sel === 5 && !s.bag[5])
            : btn('gift', L.openGift + ' ×' + s.bag[5], 'primary', !s.bag[5]),
        ),
    )
  }
  cat() {
    const s = this.s,
      now = Date.now()
    return this.frame(
      L.cat,
      `<div class="center">${icon(7, 'giant')}<h2>${W.cat}</h2><p>${G.cat}</p>${chip(item(4) + items[4].name + ' ×' + s.bag[4])}</div>` +
        row(
          btn(
            'pet',
            L.pet + (s.petUntil > now ? ' ' + timer(s.petUntil) : ''),
            '',
            s.petUntil > now || s.catUntil > 0,
          ),
          btn(
            'explore',
            s.catUntil
              ? s.catUntil > now
                ? L.away + ' ' + timer(s.catUntil)
                : X.take
              : L.feed + ' · ' + L.explore,
            'primary',
            s.catUntil > now,
          ),
          btn('bag:1', L.market),
        ),
      'compact',
    )
  }
  accounts() {
    const s = this.s,
      r: Report = [s.today, s.history[0], s.totals][this.tab]
    const fields = ['served', 'sales', 'cost', 'wage', 'perfect', 'lost'] as const
    return this.frame(
      L.accounts,
      tabs('tab', [L.today, L.yesterday, L.allTime], this.tab) +
        (r
          ? `<div class="ledger">${fields.map((k) => row(L[k], '<b>' + r[k].toLocaleString() + '</b>')).join('')}${row(L.profit, coin(r.sales - r.cost - r.wage))}</div>`
          : hint(G.empty)) +
        hint(G.report + service.tillTip) +
        '<h3>' +
        C.bill +
        '</h3>' +
        this.review() +
        row(L.menu + ' ×' + s.menu.length, L.charm + ' +' + charm(s), L.level + ' ' + level(s)),
      'compact',
    )
  }
  settings() {
    const s = this.s
    let text = tabs('tab', [L.settings, L.howToPlay, L.save], this.tab)
    if (this.tab === 0)
      text +=
        row(
          btn('sound', svg('Volume2') + L.sound + ' ' + (s.sound ? L.on : L.off)),
          btn('music', L.music + ' ' + (s.music ? L.on : L.off)),
          btn('speed', L.speed + ' ' + s.speed + '×'),
        ) +
        '<h3>' +
        P.pace +
        '</h3>' +
        [P.easy, P.normal, P.busy]
          .map((n, i) =>
            btn(
              'pace:' + i,
              '<b>' + n + '</b><small>' + [P.easyDesc, P.normalDesc, P.busyDesc][i] + '</small>',
              'option ' + (s.pace === i ? 'sel' : ''),
            ),
          )
          .join('') +
        hint(G.away)
    else if (this.tab === 1)
      text += [
        dining.instructions,
        messages.tap,
        service.mobile,
        service.seats,
        O.schedule,
        service.guide,
        service.visitTip,
        reset.sauce,
        D.intro,
        D.rule,
        D.workerTip,
        C.rule,
        C.comboHint,
        O.near,
        B.plan,
        B.share,
        dining.manual,
        service.orderTip,
        dining.top,
        H.hint,
        H.slow,
        R.quickTip,
        G.staff,
        service.crewTip,
        G.menu,
        S.research,
        researchText.insight + ' · ' + earnings.join(' · '),
        researchText.batchGuide,
        messages.coins,
        G.bag,
        G.garden,
        G.cat,
        G.story,
        G.decor,
        O.keep,
        O.from,
        G.report,
        G.save,
        service.clockTip,
      ]
        .map((v, i) => '<p class="manual"><b>' + (i + 1) + '</b>' + v + '</p>')
        .join('')
    else
      text +=
        hint(G.save + G.importTip) +
        row(btn('save', L.save), btn('export', L.exportSave, 'primary'), btn('import', L.importSave)) +
        btn(
          'cloud',
          N.title + (this.cloud.remembered ? ' · ' + N.syncLabel : this.cloud.auto ? ' · ' + N.auto : ''),
          'green block',
        ) +
        btn('reviewClear', reset.clear, 'dangerLink block')
    return this.frame(L.settings, text)
  }
  confirmClear() {
    const s = this.s
    return this.frame(
      reset.title,
      '<h3>' +
        reset.summary +
        '</h3>' +
        row(
          chip(X.week + s.day + L.day),
          L.menu + ' ×' + s.menu.length,
          messages.town + ' ' + s.remote.length,
        ) +
        '<p class="warning">' +
        reset.warn +
        '</p>' +
        hint(reset.tip + N.clearnote) +
        row(btn('export', L.exportSave), btn('settings:2', L.cancel, 'green')) +
        btn('eraseSave', reset.confirm, 'danger block'),
      'compact',
      'settings:2',
    )
  }
  confirm() {
    const s = this.candidate!
    return this.frame(
      L.importSave,
      '<h3>' +
        messages.importSummary +
        '</h3>' +
        row(
          chip(X.week + s.day + L.day),
          L.menu + ' ×' + s.menu.length,
          messages.town + ' ' + s.remote.length,
        ) +
        hint(G.importTip + (this.cloud.remembered ? N.importNote : '')) +
        row(btn('settings:2', L.cancel), btn('confirm', L.confirmImport, 'primary')),
      'compact',
    )
  }

  heat() {
    const t = this.s.tables[this.idx],
      pace = this.s.pace
    return this.frame(
      L.heat,
      `<div class="center heatGame">
 <div class="soupTitle">${dish(t.order[0], 'giant')}<h2>${foods[t.order[0]].name}</h2></div>
 <p>${H.hint}</p>
 <button class="meter" id="meter" data-a="heatNow:${this.idx}" style="--edge:${passes[pace].edge * 100}%" aria-label="${X.fire}"><i>${H.glow}</i><span id="needle">${svg('Flame')}</span></button>
 <div class="heatActions">${btn('skipHeat:' + this.idx, H.skip)}${btn('heatNow:' + this.idx, X.fire, 'primary heatAction')}</div>
 ${pace === 0 && !t.retried ? small(H.slow) : ''}</div>`,
      'compact',
    )
  }
  road() {
    const s = this.s,
      counts = progress(s)
    const ready = counts[s.tasks] >= target(s.tasks)
    const route = missions.map((m) => m.action)
    const next = R.tasks
      .slice(s.tasks, s.tasks + 4)
      .map((v, i) => {
        const k = s.tasks + i,
          n = Math.min(counts[k], target(k))
        return `<article class="goal">${row('<b>' + v + '</b>', n + ' / ' + target(k), i ? '' : ready ? btn('claim', L.claim, 'primary') : btn(route[k] ?? 'close', L.go))}${bar(n, target(k))}</article>`
      })
      .join('')
    return this.frame(
      P.progress,
      hint((s.totals.served ? P.unlockHint : O.humble) + O.schedule) +
        row(
          btn('counter', D.name + (s.totals.served < opensAt ? ' · ' + after(opensAt) : '')),
          btn('chain', B.map),
          btn('shelf', Q.title),
        ) +
        (next || hint(service.complete)) +
        row(L.reward, coin(80), icon(10) + '×1', icon(14) + '×2') +
        hint(O.from) +
        hint(R.quickTip) +
        row(btn('settings:1', L.help), btn('accounts', L.accounts), btn('close', P.resume, 'green')),
      'compact',
    )
  }
  job() {
    const s = this.s,
      r = this.game.request(),
      g = W.guests[r.guest],
      order = this.jobOrder
    const match = order.filter((id) => foods[id].taste === r.taste).length
    const taken = s.lastJob === s.totals.served
    return this.frame(
      r.feast ? P.banquet : P.jobs,
      row(
        actor(r.guest + 4),
        '<div><b>' + g.name + ' · ' + g.city + '</b><p>' + P.letters[r.guest] + '</p></div>',
      ) +
        (taken
          ? hint(P.gather) + btn('close', P.resume, 'primary block')
          : hint(r.feast ? P.banquetTip : P.orderTip) +
            row(
              chip(L.tastes[r.taste] + ' ×' + r.goal),
              L.match + ' ' + match + '/' + r.goal,
              P.reward + ' ' + coin(r.bonus) + ' ' + icon(14) + '×' + (r.feast ? 10 : 4),
            ) +
            grid(
              order.map((id, j) =>
                btn(
                  'swapJob:' + j,
                  dish(id, 'avatar') +
                    '<b>' +
                    foods[id].name +
                    '</b>' +
                    chip(L.tastes[foods[id].taste]) +
                    svg('RotateCcw'),
                  'card pick' + (foods[id].taste === r.taste ? ' match' : ''),
                ),
              ),
              'ordergrid',
            ) +
            row(
              btn('reroll', P.refresh, '', s.rerolled === s.totals.served),
              btn('jobRecipe', L.develop),
              btn('deliver', P.take, 'primary', match < r.goal),
            ) +
            hint(P.reroll + P.later)),
      'wide',
    )
  }
}
