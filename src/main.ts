import { GameAudio } from './audio.ts'
import { questAction } from './storyPanel.ts'
import { N, signature } from './cloud.ts'
import { loginKey, storedLogin } from './cloudLogin.ts'
import resetText from './reset.json' with { type: 'json' }
import messages from './messages.json' with { type: 'json' }
import researchText from './research.json' with { type: 'json' }
import { D, lowStock, unlocked } from './condiments.ts'
import { C, city } from './chain.ts'
import './style.css'
import './garden.css'
import './research.css'
import './kitchen.css'
import './stations.css'
import { KitchenScene } from './kitchenScene.ts'
import { stationInput } from './stationInput.ts'
import { actionTitle } from './stationPanel.ts'
import { researchPlan } from './research.ts'
import kitchenText from './kitchen.json' with { type: 'json' }
import orchard from './orchard.json' with { type: 'json' }
import { GardenScene } from './gardenScene.ts'
import { gardenLayout } from './gardenLayout.ts'
import { crops, unlockedCrop } from './garden.ts'
import { gardenInput } from './gardenInput.ts'
import { refreshGarden } from './gardenPanel.ts'
import { O } from './furnish.ts'
import { Game, hireAt } from './game.ts'
import { load, save, download, decode, savedRecovery, clearSave, saveKey, localSource } from './save.ts'
import { Scene } from './scene.ts'
import { Panels } from './panels.ts'
import { H, heatPos, heatLimit, inZone } from './heat.ts'
import { W, L, X, foods } from './data.ts'
import { drawHud, P, coin, item, img } from './ui.ts'

const host = document.querySelector<HTMLElement>('#game')!
const view = document.querySelector<HTMLElement>('#view')!
const previous = load()
const game = new Game(previous)
let untouched = previous ? '' : JSON.stringify(game.s)
const scene = new Scene(document.querySelector<HTMLElement>('#world')!),
  ui = new Panels(game),
  shop = scene.app.stage,
  garden = new GardenScene(),
  kitchen = new KitchenScene()
const loading = document.querySelector<HTMLElement>('#loading')!
const toast = document.querySelector<HTMLElement>('#toast')!
const file = document.querySelector<HTMLInputElement>('#import')!
const audio = new GameAudio()
let paused = false,
  hide = 0,
  saveWarn = false,
  stale = false
function notify(text: string) {
  clearTimeout(hide)
  toast.innerHTML = text
  toast.classList.add('visible')
  hide = window.setTimeout(() => toast.classList.remove('visible'), 2250)
}
function persist() {
  if (!loading.hidden || stale) return
  if (untouched && untouched === JSON.stringify(game.s)) return
  untouched = ''
  if (!save(game.s) && !saveWarn) {
    saveWarn = true
    notify(L.saveFail)
  }
}
function flush() {
  const notes: string[] = []
  const harvested = new Map<number, number>()
  let earned = 0
  for (const e of game.events.splice(0)) {
    const i = e.at!,
      v = e.value!
    if (e.msg) notes.push(e.msg)
    if (e.type === 'seat' || e.type === 'depart') scene.travel(i, v, e.type === 'depart', e.outfit)
    if (e.type === 'cash') {
      audio.effect('cash')
      scene.celebrate(e)
      notes.push('+' + coin(v))
      if (hireAt.includes(game.s.totals.served)) notes.push(P.hireReady)
    }
    if (e.type === 'delivery') {
      audio.effect('cash')
      notes.push('+' + coin(v))
    }
    if (e.type === 'insight') earned += v
    if (e.type === 'item' && ui.key === 'garden') harvested.set(i, (harvested.get(i) ?? 0) + v)
    else if (e.type === 'drop' || e.type === 'item')
      notes.push(item(e.type === 'drop' ? v : i) + ' ×' + (e.type === 'drop' ? 1 : v))
    if (e.type === 'boil') audio.effect('soup')
    if (e.type === 'level') notes.push(L.levelUp + ' Lv.' + v)
    if (e.type === 'day') notes.push(X.week + v + L.day)
    if (e.type === 'learn' && ui.key !== 'kitchen') notes.push(L.learnedNew + ' ×' + v)
    if (e.type === 'hire') notes.push(W.staff[i].name + ' · ' + L.staffOn)
    if (e.type === 'train') notes.push(W.staff[i].name + ' Lv.' + game.s.crew[i].level)
  }
  if (harvested.size)
    notes.push(Array.from(harvested, ([id, n]) => '<span>' + item(id) + ' ×' + n + '</span>').join(' '))
  const visible = notes.slice(-4)
  if (earned)
    visible.push('<span>' + img('insight', '', 'mini') + researchText.insight + ' +' + earned + '</span>')
  if (visible.length) notify(visible.join('　'))
}
let gardenKey = ''
function update() {
  if (ui.key === 'menu' && game.s.totals.served >= 3) kitchen.art.prepare()
  if (ui.key === 'kitchen') {
    kitchen.show(ui.modal, ui.kitchen!)
    kitchen.paint(0)
  } else kitchen.clear()
  if (ui.key === 'garden') {
    const layout = ui.gardenLayout
    scene.app.stage = garden.stage
    if (gardenKey !== layout.key) {
      gardenKey = layout.key
      host.dataset.garden = 'loading'
      void garden
        .prepare(layout.key)
        .then(() => {
          if (gardenKey !== layout.key) return
          host.dataset.garden = 'ready'
          garden.draw(game.s, ui.gardenLayout, view.scrollTop, 0, scene.text.icons7)
          scene.app.render()
        })
        .catch(() => {
          if (gardenKey === layout.key) host.dataset.garden = 'failed'
        })
    }
    return
  }
  if (gardenKey) {
    gardenKey = ''
    delete host.dataset.garden
    garden.clear()
    scene.app.stage = shop
  }
  scene.render(game.s, 0)
  drawHud(game, scene, paused)
}
function leave() {
  if (ui.key === 'kitchen' && ui.kitchenHelp) {
    ui.kitchenHelp = false
    ui.render()
  } else if (ui.key === 'kitchen' || (ui.key === 'counter' && ui.dipIndex >= 0)) ui.goBack()
  else if (ui.key === 'garden' && ui.tab) {
    ui.tab = 0
    ui.render()
  } else if (ui.key === 'bag' && ui.fromGarden) ui.open('garden')
  else if (ui.kitchen) ui.open('kitchen')
  else if (ui.supplyRecipe >= 0) ui.open('recipe', ui.supplyRecipe)
  else ui.close()
  update()
}
function slots(a: number, b: number) {
  const slots = game.s.slots
  ;[slots[a], slots[b]] = [slots[b], slots[a]]
  ui.slot = -1
}
function disconnect() {
  void ui.cloud.disconnect().then((removed) => {
    if (!removed) notify(N.forgetFailed)
  })
}
function restart() {
  disconnect()
  game.s = new Game().s
  untouched = JSON.stringify(game.s)
  game.events.length = 0
  scene.trips = []
  ui.selectedTable = -1
  view.scrollTop = 0
  paused = false
  audio.release(true)
  ui.close()
  update()
  notify(resetText.done)
}
function restoreCloud(candidate: typeof game.s) {
  if (!save(candidate)) return false
  game.s = candidate
  untouched = ''
  game.events.length = 0
  scene.trips = []
  view.scrollTop = 0
  ui.selectedTable = -1
  audio.release(true)
  return true
}
function syncCloud(op: 'connect' | 'read' | 'download' | 'write') {
  const cloud = ui.cloud
  if (cloud.busy) return
  const s = game.s
  const restore = (candidate: typeof s) => ui.key === 'cloud' && s === game.s && restoreCloud(candidate)
  const job =
    op === 'connect'
      ? cloud.connect(
          ui.modal.querySelector<HTMLInputElement>('#account')!.value,
          ui.modal.querySelector<HTMLInputElement>('#appPassword')!.value,
          s,
          ui.modal.querySelector<HTMLInputElement>('#rememberLogin')!.checked,
        )
      : cloud.sync(op, s, restore)
  if (ui.key === 'cloud') ui.render()
  void job.then((ok) => {
    if (ui.key === 'cloud') ui.render(false)
    else if (!ok && cloud.message) notify(cloud.message)
    update()
  })
}
function action(cmd: string) {
  const [k, param] = cmd.split(':'),
    i = Number(param ?? 0),
    s = game.s
  let reset = false
  if (
    [
      'chapter',
      'shelf',
      'cloud',
      'counter',
      'chain',
      'combo',
      'pairs',
      'menu',
      'crew',
      'album',
      'bag',
      'garden',
      'accounts',
      'settings',
      'road',
      'order',
      'job',
      'cat',
      'tale',
      'decorate',
    ].includes(k)
  ) {
    ui.open(k, i)
    return
  }
  switch (k) {
    case 'returnCity':
      if (game.switchStore(i)) {
        scene.trips = []
        view.scrollTop = 0
        ui.selectedTable = -1
        ui.open('chapter', s.locations[i].cityId)
      }
      return
    case 'reviewStep':
      ui.reviewStep = i
      ui.rechoose = false
      reset = true
      break
    case 'arcChange':
      ui.rechoose = true
      break
    case 'arcPin':
      s.pinned = s.pinned === ui.idx ? -1 : ui.idx
      break
    case 'arcChoice':
      if (game.begin(ui.idx, i)) ui.rechoose = false
      break
    case 'questGo':
      questAction(ui, i, leave)
      return
    case 'finishArc': {
      const n = s.arcs[ui.idx].answers.length
      if (game.finish(ui.idx)) {
        ui.reviewStep = n
        reset = true
      }
      break
    }
    case 'jump': {
      const pos = i < 0 ? 0 : scene.positions[i].y - scene.viewport * 0.56
      view.scrollTo({
        top: pos,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
      return
    }
    case 'special': {
      const id = city(s.here, s).reward
      if (s.menu.includes(id)) s.featured[foods[id].type] = id
      break
    }
    case 'bookDip':
      ui.open('counter')
      ui.tab = 1
      ui.render(false)
      return
    case 'mixTable':
      ui.remember()
      ui.open('counter', i + 1)
      return
    case 'spice': {
      const ids = ui.draft
      if (ids.includes(i)) ui.draft = ids.filter((v) => v !== i)
      else if (ids.length >= 3) {
        notify(D.max)
        return
      } else if (unlocked(s, i)) ids.push(i)
      break
    }
    case 'clearDip':
      ui.draft = []
      break
    case 'saveDip':
      if (game.setDip(ui.draft, ui.dipIndex)) {
        if (ui.dipIndex < 0) {
          notify(D.saved)
          leave()
        } else ui.goBack()
        return
      }
      break
    case 'followDip':
      s.tables[ui.dipIndex].dip = null
      ui.goBack()
      return
    case 'backOrder':
      ui.goBack()
      return
    case 'refill':
      game.refillDip([i])
      break
    case 'refillAll':
      game.refillDip(lowStock(s))
      break
    case 'autoRefill':
      if (s.crew[0].level >= 2) s.counter.auto = !s.counter.auto
      break
    case 'blend':
      ui.draft = [...D.blends[i].ids]
      ui.tab = 0
      reset = true
      break
    case 'openStore':
    case 'visit':
      if (k === 'openStore' ? game.openStore() : game.switchStore(i)) {
        scene.trips = []
        view.scrollTop = 0
        ui.selectedTable = -1
        leave()
        return
      }
      break
    case 'theme':
      if (game.theme(i)) {
        leave()
        return
      }
      break
    case 'setCombo':
      if (game.setCombo(i)) {
        notify(C.apply + ' · ' + C.combos[i].name)
        leave()
        return
      }
      break
    case 'invite':
      if (game.invite(i)) {
        notify(C.invited)
        leave()
        return
      }
      break
    case 'sell':
      game.sell(i)
      break
    case 'close':
    case 'finish':
      leave()
      return
    case 'pause':
      paused = !paused
      break
    case 'speed':
      s.speed = (s.speed % 3) + 1
      break
    case 'pace':
      s.pace = i
      break
    case 'music':
      s.music = !s.music
      break
    case 'sound':
      s.sound = !s.sound
      break
    case 'autoBuy':
      s.autoBuy = !s.autoBuy
      break
    case 'cloudConnect':
      syncCloud('connect')
      return
    case 'cloudRefresh':
      syncCloud('read')
      return
    case 'cloudUpload':
      ui.cloud.confirm = 'write'
      break
    case 'cloudDownload':
      ui.cloud.confirm = 'download'
      break
    case 'cloudCancel':
      ui.cloud.confirm = undefined
      break
    case 'cloudCommit':
      if (ui.cloud.confirm) syncCloud(ui.cloud.confirm)
      return
    case 'cloudDisconnect':
      disconnect()
      notify(N.stop)
      break
    case 'cloudAuto':
      ui.cloud.enable(!ui.cloud.auto)
      break
    case 'save':
      untouched = ''
      notify(save(s) ? L.gameSaved : L.saveFail)
      break
    case 'reviewClear':
      ui.open('clearSave')
      return
    case 'eraseSave':
      if (clearSave()) restart()
      else notify(resetText.error)
      return
    case 'export':
      download(s)
      break
    case 'import':
      file.value = ''
      file.click()
      break
    case 'confirm':
      if (ui.candidate) {
        disconnect()
        game.s = ui.candidate
        scene.trips = []
        view.scrollTop = 0
        ui.selectedTable = -1
        leave()
        audio.release(true)
        notify(L.importOk)
      }
      return
    case 'seat':
      s.started = true
      game.welcome()
      break
    case 'table': {
      const t = s.tables[i]
      if (!t.phase && !s.queue.length) {
        ui.open('decorate')
        ui.tab = 1
        ui.selectedTable = i
        ui.render()
        return
      }
      if (t.phase === 1) {
        ui.open('order', i)
        return
      }
      if (t.phase === 2) {
        ui.open('heat', i)
        return
      }
      if (t.phase === 4) {
        notify(W.guests[t.guest].eat)
        return
      }
      s.started = true
      game.act(i)
      break
    }
    case 'swapJob':
      ui.pickIndex = i
      ui.key = 'pick'
      ui.search = ''
      ui.group = -1
      ui.page = 0
      ui.taste = -1
      reset = true
      break
    case 'choose':
    case 'backPick':
      if (k === 'choose' && s.menu.includes(i) && foods[i].type === foods[ui.jobOrder[ui.pickIndex]].type)
        ui.jobOrder[ui.pickIndex] = i
      ui.key = 'job'
      reset = true
      break
    case 'rotateDishes':
      if ((ui.key === 'order' || ui.key === 'pick') && i >= 0 && i < 4) {
        ui.choiceBatches[i]++
        ui.page = 0
      }
      break
    case 'course':
      ui.tab = i
      ui.page = 0
      ui.group = -1
      ui.taste = -1
      ui.search = ''
      reset = true
      break
    case 'dish': {
      const t = s.tables[ui.idx]
      if (
        game.choose(ui.idx, i) &&
        foods[i].type === 0 &&
        t.order.includes(i) &&
        ui.tab === 0 &&
        t.order.length === 1
      ) {
        ui.tab = 1
        ui.page = 0
        ui.group = -1
        ui.taste = -1
        ui.search = ''
        reset = true
      }
      break
    }
    case 'clearOrder':
      s.tables[ui.idx].order = []
      ui.tab = 0
      ui.page = 0
      ui.group = -1
      ui.taste = -1
      ui.search = ''
      reset = true
      break
    case 'quick':
      s.started = true
      game.quick(i)
      break
    case 'start':
      if (game.act(i)) {
        s.started = true
        ui.open('heat', i)
        return
      }
      break
    case 'heatNow': {
      if (game.tryHeat(i, ui.heldHeat ?? ui.heatPoint)) leave()
      else ui.open('heat', i)
      return
    }
    case 'skipHeat':
      game.heat(i, 0)
      leave()
      return
    case 'tab':
      if (ui.key === 'garden') toast.classList.remove('visible')
      ui.tab = i
      reset = true
      break
    case 'type':
      ui.tab = i
      ui.group = -1
      ui.page = 0
      reset = true
      break
    case 'page':
      ui.page += i
      reset = true
      break
    case 'recipe':
      ui.key = 'recipe'
      ui.idx = i
      reset = true
      break
    case 'toMenu':
      ui.key = 'menu'
      reset = true
      break
    case 'feature':
      s.featured[foods[i].type] = s.featured[foods[i].type] === i ? -1 : i
      break
    case 'learn':
      if (ui.key === 'recipe' && ui.idx === i && researchPlan(s, [i]).ids.length) ui.openKitchen([i])
      return
    case 'learn10':
      if (ui.key === 'menu') {
        const { ids } = researchPlan(
          s,
          ui.filtered().map((f) => f.id),
        )
        if (ids.length) ui.openKitchen(ids)
      }
      return
    case 'freePot':
      if (ui.key === 'menu' && s.totals.served >= 3) ui.openKitchen([])
      return
    case 'potHelp':
      ui.kitchenHelp = !ui.kitchenHelp
      if (ui.kitchenHelp) ui.kitchen?.hold()
      break
    case 'leavePot':
      leave()
      return
    case 'raw':
      if (!ui.kitchen?.toggle(i)) notify(kitchenText.full)
      else if (ui.kitchen.station === 'stove' && ui.kitchen.parts.includes(i)) audio.effect('soup')
      break
    case 'emptyPot':
    case 'adjustPot':
      ui.kitchen?.adjust(k === 'emptyPot')
      break
    case 'firePot':
      if (ui.kitchen?.fire(s) && ui.kitchen.station === 'stove') audio.effect('soup')
      break
    case 'method':
      ui.kitchen?.selectStyle(i)
      break
    case 'step':
      ui.kitchen?.step(i)
      break
    case 'stir':
      ui.kitchen?.stir()
      break
    case 'flame':
      if (ui.kitchen?.station === 'stove') ui.kitchen.slow = !ui.kitchen.slow
      break
    case 'retryStove':
      kitchen.art.retry()
      break
    case 'holdPot':
      ui.kitchen?.hold()
      break
    case 'tastePot':
      ui.kitchen?.taste()
      break
    case 'savePot':
      if (ui.kitchen && game.research(ui.kitchen)) audio.effect('cash')
      break
    case 'nextPot':
      ui.kitchen?.advance()
      break
    case 'hire':
      game.hire(i)
      break
    case 'train':
      game.train(i)
      break
    case 'wake':
      game.wake(i)
      break
    case 'answer':
      ui.storyChoice = i
      game.collectStory(ui.idx, i)
      break
    case 'claim':
      game.claim()
      reset = true
      break
    case 'tableSel':
      ui.selectedTable = i - 1
      break
    case 'purchase':
      if (game.purchase(i)) {
        if (i >= 3) {
          notify(O.arranged)
          break
        }
        s.tables.forEach((t, j) => {
          if (ui.selectedTable === -1 || ui.selectedTable === j) t.style = i
        })
      }
      break
    case 'style':
      s.tables.forEach((t, j) => {
        if (ui.selectedTable === -1 || ui.selectedTable === j) t.style = i
      })
      leave()
      return
    case 'expand':
      if (game.expand()) {
        view.scrollTop = 0
        leave()
        return
      }
      break
    case 'place':
      if (game.place(i)) notify(O.arranged)
      break
    case 'tidy':
      game.tidy()
      notify(O.arranged)
      break
    case 'pair':
      if (game.pair(i)) notify(O.arranged)
      break
    case 'stow':
      s.props = s.props.filter((p) => p.id !== i)
      break
    case 'buy':
    case 'bulk':
      game.buy(i, k === 'buy' ? 1 : 10)
      break
    case 'slot':
      if (ui.slot >= 0) slots(ui.slot, i)
      else if (s.slots[i] >= 0) ui.slot = i
      break
    case 'sort':
      s.slots.sort((a, b) => (a < 0 ? 100 : a) - (b < 0 ? 100 : b))
      ui.slot = -1
      break
    case 'gift':
      game.gift()
      break
    case 'gardenRetry':
      gardenKey = ''
      break
    case 'crop':
      if (!unlockedCrop(s, i)) {
        notify(orchard.unlock.replace('{n}', String(crops[i].unlock)))
        return
      }
      ui.crop = i
      ui.seedPage = Math.floor(i / 3)
      ui.tab = 0
      break
    case 'seedPage':
      ui.seedPage = (ui.seedPage + 1) % (crops.length / 3)
      ui.crop = ui.seedPage * 3
      break
    case 'soilMode':
      if (!s.orchard.compost && !ui.fertilizing) return notify(orchard.noMore)
      ui.fertilizing = !ui.fertilizing
      break
    case 'setTrap':
      if (game.setTrap(i)) ui.tab = 0
      break
    case 'collectTrap':
      if (game.collectTrap()) ui.tab = 0
      break
    case 'plant':
    case 'plantAll':
    case 'harvest':
    case 'harvestAll':
    case 'fertilize':
    case 'water': {
      const now = Date.now()
      const bag = k.startsWith('harvest')
        ? ui.modal.querySelector('.bagIcon')?.getBoundingClientRect()
        : undefined
      s.plots.forEach((p, j) => {
        if (!k.endsWith('All') && i !== j) return
        const crop = p.crop
        if (k === 'fertilize') {
          if (game.fertilize(j, now)) garden.effect('fertilize', j, crop)
        } else if (k === 'water') {
          if (p.watered) return
          game.water(j, now)
          if (p.watered) garden.effect('water', j, crop)
        } else if (k.startsWith('plant')) {
          game.plant(j, ui.crop, now)
          if (crop !== s.plots[j].crop) garden.effect('plant', j, s.plots[j].crop)
        } else {
          game.harvest(j, now)
          if (crop !== s.plots[j].crop) garden.effect('harvest', j, crop, bag)
        }
      })
      if (!s.orchard.compost) ui.fertilizing = false
      break
    }
    case 'pet':
      game.pet()
      break
    case 'explore':
      game.cat()
      break
    case 'reroll':
      game.reroll()
      ui.jobOrder = game.request().suggestions
      break
    case 'jobRecipe': {
      const r = game.request(),
        type =
          r.types.find(
            (k) =>
              !s.menu.some((id) => foods[id].type === k && foods[id].taste === r.taste) &&
              foods.some((f) => f.type === k && f.taste === r.taste),
          ) ?? r.types[0]
      ui.open('menu', type)
      ui.taste = r.taste
      ui.render()
      return
    }
    case 'deliver':
      game.deliver(ui.jobOrder)
      break
  }
  if (ui.key) ui.render(!reset)
}
function trigger(cmd: string) {
  if (!loading.hidden) return
  if (paused && ['seat', 'table', 'quick'].includes(cmd.split(':')[0])) return
  const before = game.s
  action(cmd)
  if (before === game.s) audio.interact(game.s, paused, !['pause', 'music', 'sound'].includes(cmd))
  flush()
  update()
  persist()
}
gardenInput(ui.modal, trigger)
stationInput(ui.modal, trigger)
window.addEventListener('online', () => kitchen.art.retry())
document.addEventListener('click', (e) => {
  const node = e.target as HTMLElement
  if (node === ui.modal) {
    if (ui.key === 'pick') trigger('backPick')
    else if (ui.key === 'counter' && ui.dipIndex >= 0) trigger('backOrder')
    else leave()
    return
  }
  const cmd = node.closest<HTMLElement>('[data-a]')?.dataset.a
  if (cmd) trigger(cmd)
})
file.onchange = async () => {
  try {
    const f = file.files?.[0]
    if (!f) return
    if (f.size > 4e6) throw Error()
    ui.candidate = decode(await f.text())
    ui.open('importSave')
  } catch {
    notify(L.importFail)
  }
}
document.addEventListener('keydown', (e) => {
  if (!loading.hidden) return
  if (e.key === 'Escape') leave()
  if (e.code === 'Space' && !ui.key && e.target === document.body) {
    e.preventDefault()
    trigger('pause')
  }
})
ui.modal.addEventListener('change', (e) => {
  const el = e.target as HTMLSelectElement | HTMLInputElement
  if (el.id === 'rememberLogin' && el instanceof HTMLInputElement && ui.cloud.connected) {
    const enabled = el.checked
    el.disabled = true
    void ui.cloud.remember(enabled).then((message) => {
      if (ui.key === 'cloud' || ui.key === 'settings') ui.render()
      if (message) notify(message)
    })
    return
  }
  if (el.id === 'group' || el.id === 'filter' || el.id === 'taste') {
    ui[el.id] = Number(el.value)
    ui.page = 0
    ui.render(false)
  }
})
function changeSearch() {
  const el = document.querySelector<HTMLInputElement>('#search')
  if (!el) return
  const cursor = el.selectionStart ?? el.value.length
  ui.search = el.value
  ui.page = 0
  ui.render(false)
  el.setSelectionRange(cursor, cursor)
}
ui.modal.addEventListener('input', (e) => {
  if ((e.target as HTMLElement).id === 'search' && !(e as InputEvent).isComposing) changeSearch()
})
ui.modal.addEventListener('compositionend', changeSearch)

let tasting = false,
  dragging = -1,
  origin = { x: 0, y: 0 },
  moved = false
ui.modal.addEventListener('pointerdown', (e) => {
  if (e.isPrimary && e.button === 0)
    tasting = ui.key === 'kitchen' && !!(e.target as Element).closest('[data-a="tastePot"]')
  if (
    e.isPrimary &&
    e.button === 0 &&
    ui.key === 'heat' &&
    (e.target as HTMLElement).closest('[data-a^="heatNow:"]')
  ) {
    ui.heldHeat = ui.heatPoint
  }
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]')
  if (!el) return
  origin = { x: e.clientX, y: e.clientY }
  dragging = Number(el.dataset.slot)
  moved = false
})
ui.modal.addEventListener('pointermove', (e) => {
  if (dragging < 0) return
  if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 7) moved = true
  if (moved) {
    const el = ui.modal.querySelector<HTMLElement>('[data-slot="' + dragging + '"]')
    if (el) {
      el.style.transform = 'translate(' + (e.clientX - origin.x) + 'px,' + (e.clientY - origin.y) + 'px)'
      el.classList.add('drag')
    }
  }
})
document.addEventListener('pointerup', (e) => {
  if (e.isPrimary) tasting = false
  if (ui.heldHeat !== null)
    window.setTimeout(() => {
      if (ui.key === 'heat' && !ui.modal.querySelector(':active')) ui.heldHeat = null
    }, 350)
  if (dragging < 0) return
  if (moved) {
    const dest = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-slot]')
    if (dest) slots(dragging, Number(dest.dataset.slot))
    ui.render()
    persist()
  }
  dragging = -1
})
document.addEventListener('pointercancel', () => {
  tasting = false
  ui.heldHeat = null
  if (dragging >= 0) {
    dragging = -1
    ui.render()
  }
})
window.addEventListener('blur', () => {
  tasting = false
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ui.key === 'kitchen' && ui.kitchen?.moving) {
    ui.kitchen.hold()
    ui.render()
  }
  if (document.hidden) audio.release()
  persist()
})
window.addEventListener('pagehide', (e) => {
  audio.release()
  persist()
  if (e.persisted && ui.cloud.remembered) stale = true
  ui.cloud.release()
  if (ui.key === 'cloud') leave()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted && (stale || storedLogin())) {
    stale = true
    location.reload()
  }
})
window.addEventListener('storage', (e) => {
  if (e.key === loginKey && ui.cloud.remembered) {
    ui.cloud.refreshLogin()
    if (loading.hidden && (ui.key === 'settings' || ui.key === 'cloud')) ui.render()
    return
  }
  if (e.key !== saveKey && e.key !== null) return
  if (e.newValue === null) {
    if (loading.hidden) return restart()
    return location.reload()
  }
  if (!ui.cloud.remembered && !storedLogin()) return
  // Newly created and decoded saves can have different property order.
  try {
    if (signature(game.s) === signature(decode(e.newValue))) {
      untouched = JSON.stringify(game.s)
      return
    }
  } catch {}
  stale = true
  ui.cloud.release()
  loading.hidden = false
  loading.innerHTML = '<p>' + N.activeTab + '</p><button>' + L.retry + '</button>'
  loading.querySelector('button')!.onclick = () => location.reload()
})
async function resumeCloud() {
  const cloud = ui.cloud
  if (!cloud.remembered) return
  const label = loading.querySelector('span')!
  const initial = label.textContent
  label.textContent = N.startupCheck
  const skip = document.createElement('button')
  skip.textContent = N.playLocal
  loading.append(skip)
  await Promise.race([
    cloud.resume(game.s, localSource, restoreCloud),
    new Promise<void>((resolve) => {
      skip.onclick = () => {
        cloud.cancel()
        resolve()
      }
    }),
  ])
  skip.remove()
  label.textContent = initial
}
async function start() {
  await Promise.all([scene.start(game.s), resumeCloud()])
  if (stale) return
  const resize = () => {
    scene.resize()
    ui.gardenLayout = gardenLayout(scene.w, scene.viewport)
    if (ui.key === 'garden') ui.render()
    document.documentElement.style.setProperty('--u', String(scene.u))
    host.classList.toggle('tall', scene.portrait)
    host.classList.toggle('phone', scene.phone)
    update()
  }
  new ResizeObserver(resize).observe(host)
  resize()
  loading.hidden = true
  if (ui.cloud.checked && !ui.cloud.synchronized) ui.open('cloud')
  if (savedRecovery) notify(messages.old)
  else if (!ui.key && ui.cloud.message) notify(ui.cloud.message)
  let last = 0,
    lastSec = 0,
    lastSave = 0
  scene.app.ticker.maxFPS = 60
  scene.app.ticker.add((t) => {
    if (document.hidden || stale) return
    const dt = Math.min(t.deltaMS, 100) / 1000,
      now = performance.now()
    if (!paused && !ui.key) game.tick(dt * game.s.speed)
    if (!paused && !ui.key) scene.render(game.s, dt)
    if (ui.key === 'garden') garden.draw(game.s, ui.gardenLayout, view.scrollTop, dt, scene.text.icons7)
    if (ui.key === 'kitchen' && ui.kitchen) {
      const pot = ui.kitchen
      // A long press should taste the broth at contact, not after release.
      if (pot.moving && !tasting) {
        pot.tick(dt, game.s.pace)
        if (!pot.moving) ui.render()
        const needle = ui.modal.querySelector<HTMLElement>('#potNeedle')
        if (needle) needle.style.left = pot.heat + '%'
        const output = ui.modal.querySelector<HTMLElement>('#potHeat')!
        const reading = Math.round(pot.heat) + '%'
        if (output.textContent !== reading) output.textContent = reading
        const ladle = ui.modal.querySelector('.ladle')
        const hot = pot.stage >= 0
        if (ladle && ladle.classList.contains('hot') !== hot) {
          ladle.classList.toggle('hot', hot)
          ladle.querySelector('span')!.textContent = actionTitle(pot)
        }
      }
      kitchen.paint(dt)
    }
    if (game.events.length) {
      flush()
      last = 0
    }
    if (!ui.key && now - last >= 140) {
      last = now
      drawHud(game, scene, paused)
    }
    if (now - lastSec > (ui.key === 'garden' ? 100 : 1000)) {
      lastSec = now
      if (ui.key === 'garden') refreshGarden(ui, Date.now())
      if (ui.key === 'cat') ui.render()
    }
    if (now - lastSave > 4000) {
      lastSave = now
      persist()
      if (!ui.key && ui.cloud.shouldUpload(game.s)) syncCloud('write')
    }
    if (ui.key === 'heat' && !document.hidden) {
      const needle = document.querySelector<HTMLElement>('#needle')!,
        button = document.querySelector<HTMLElement>('.heatAction')!
      const elapsed = now - ui.heatAt,
        pace = game.s.pace
      ui.heatPoint = ui.heldHeat ?? heatPos(elapsed, pace)
      const sweet = inZone(ui.heatPoint, pace)
      needle.style.left = ui.heatPoint * 100 + '%'
      if (sweet !== button.classList.contains('sweet')) {
        button.classList.toggle('sweet', sweet)
        needle.parentElement!.classList.toggle('sweet', sweet)
        button.textContent = sweet ? H.ready : X.fire
      }
      if (elapsed >= heatLimit(pace) && ui.heldHeat === null) {
        game.heat(ui.idx, 0)
        leave()
        flush()
        persist()
      }
    }
  })
}
start().catch((e) => {
  console.error(e)
  loading.innerHTML = '<p>' + L.loadFailed + '</p><button>' + L.retry + '</button>'
  loading.onclick = () => location.reload()
})
