import { zone } from './furnish.ts'
import { opensAt } from './condiments.ts'
import { positions as tray, dipPlate, settle, type Plate } from './tabletop.ts'
import { atlas } from '../.generated/atlas.ts'
import { Application, Assets, Rectangle, Container, Graphics, Sprite, Texture } from 'pixi.js'
import { art, clamp, foods } from './data.ts'
import { companion, companionCount, waitingOutfit, wardrobeTile } from './diners.ts'
import type { State, Event, Table } from './game.ts'

type Point = { x: number; y: number }
type Particle = Point & { life: number; vx: number; vy: number; sprite: Sprite }
type Person = { sprite: Sprite; shadow: Graphics }
export class Scene {
  app = new Application()
  sprites = new Map<string, Sprite>()
  people = new Map<string, Person>()
  particles: Particle[] = []
  rug = new Graphics()
  trips: {
    id: number
    outfit: number
    x: number
    y: number
    time: number
    leaving: boolean
    seat: number
  }[] = []
  floor = new Container()
  fx = new Container()
  sky = new Container()
  room = new Sprite()
  planks = new Sprite()
  slices = new Map<string, [Texture, Texture]>()
  phone = false
  count = 2
  viewport = 0
  wall = 0
  first = 0
  step = 0
  offset = 0
  requested = new Set<number>()
  shades = new Map<number, Graphics>()
  rims = new Map<number, Graphics>()
  text: Record<string, Texture> = {}
  w = 0
  h = 0
  u = 1
  portrait = false
  clock = 0
  positions: Point[] = []
  cat = { x: 0, y: 0 }
  steam = new Graphics()
  spark = new Graphics()
  theme = -1
  constructor(public host: HTMLElement) {}
  private packs = new Map<number, Promise<void>>()
  private lastLocations?: State['locations']
  private lastSize = 0
  private nextPortraitLoad = 0
  private loadPortraits() {
    this.nextPortraitLoad = Infinity
    for (const [name, cols, rows] of [
      ['wardrobe', 8, 6],
      ['companions', 6, 4],
    ] as const) {
      if (this.text[name + 0]) continue
      void Assets.load<Texture>(art(name))
        .then((sheet) => {
          this.sliceTiles(sheet, name, cols, rows)
          if (name === 'wardrobe') document.documentElement.classList.add('hasWardrobe')
        })
        .catch(() => (this.nextPortraitLoad = this.clock + 15))
    }
  }
  private async loadGuests(s: State) {
    this.lastLocations = s.locations
    this.lastSize = s.locations.length
    const needed = new Set([0])
    for (const l of s.locations) needed.add(Math.floor(l.cityId / 12))
    s.patrons.forEach((n, i) => {
      if (n > 0) needed.add(Math.floor(i / 12))
    })
    for (const id of [...s.queue, ...s.tables.map((t) => t.guest)])
      if (id >= 0) needed.add(Math.floor(id / 12))
    await Promise.all(
      [...needed].map((pack) => {
        if (!this.packs.has(pack)) {
          const pages = atlas.filter((page) => page.pack === pack)
          this.packs.set(
            pack,
            Promise.all(
              pages.map(async (page) => {
                const texture = await Assets.load<Texture>(page.url)
                for (const [key, [x, y, width, height]] of Object.entries(page.rects)) {
                  this.text[key] = new Texture({
                    source: texture.source,
                    frame: new Rectangle(x, y, width, height),
                  })
                }
              }),
            )
              .then(() => {})
              .catch((error) => {
                this.packs.delete(pack)
                throw error
              }),
          )
        }
        return this.packs.get(pack)
      }),
    )
  }
  async start(s: State) {
    const root = this.app
    await root.init({
      background: 0xd98949,
      autoDensity: true,
      resolution: Math.min(2, devicePixelRatio || 1),
      width: innerWidth,
      height: innerHeight,
      antialias: true,
    })
    this.host.prepend(root.canvas)
    root.stage.addChild(this.room, this.planks, this.rug, this.floor, this.fx, this.sky)
    this.floor.sortableChildren = true
    this.fx.addChild(this.steam)
    this.sky.addChild(this.spark)
    const files = ['room', 'portrait', 'littleTall', 'littleWide', 'icons7', 'icons8', 'icons9', 'spices']
    await Promise.all([
      this.loadGuests(s),
      ...files.map(async (k) => (this.text[k] = await Assets.load(art(k)))),
    ])
    this.sliceTiles(this.text.spices, 'spice', 6, 4)
    this.resize()
  }
  private sliceTiles(tex: Texture, key: string, cols: number, rows: number) {
    const w = tex.width / cols,
      h = tex.height / rows
    for (let i = 0; i < cols * rows; i++) {
      this.text[key + i] = new Texture({
        source: tex.source,
        frame: new Rectangle((i % cols) * w, Math.floor(i / cols) * h, w, h),
      })
    }
  }
  private async foodSheet(index: number, fullSize: boolean) {
    const url = art('food', index)
    if (fullSize) return Assets.load<Texture>(url)
    // Table plates are small. Keep the detailed catalog art out of GPU memory.
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 576
    canvas.height = 288
    const ctx = canvas.getContext('2d')
    if (!ctx) return Assets.load<Texture>(url)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return Texture.from(canvas, true)
  }
  private foodKey(id: number) {
    const food = foods[id],
      atlas = food.atlas,
      key = 'plate' + atlas + ':'
    if (this.text[key + food.tile]) return key + food.tile
    if (this.text['dish' + id]) return 'dish' + id
    if (!this.requested.has(atlas)) {
      this.requested.add(atlas)
      void this.foodSheet(atlas, food.type === 0)
        .then((v) => this.sliceTiles(v, key, 8, 4))
        .catch(() => setTimeout(() => this.requested.delete(atlas), 30000))
    }
    return (
      'dish' +
      (foods.find((f) => f.starter && f.group === food.group) ??
        foods.find((f) => f.starter && f.type === food.type))!.id
    )
  }
  resize() {
    this.w = this.host.clientWidth
    this.viewport = this.host.parentElement!.clientHeight
    const { w, viewport: vh } = this
    this.portrait = w / vh < 1.05
    this.phone = w / vh < 0.78 && (w < 600 || w / vh < 0.63)
    this.u = this.phone
      ? Math.min(w / 605, vh / 955)
      : this.portrait
        ? Math.min(w / 760, vh / 1160)
        : Math.min(w / 1430, vh / 805)
    const unit = this.tableWidth
    const style = getComputedStyle(this.host)
    const top = parseFloat(style.getPropertyValue('--inset-top')) || 0
    const safeBottom = parseFloat(style.getPropertyValue('--inset-bottom')) || 0
    this.wall =
      this.count === 2
        ? vh * (this.portrait ? 0.333 : 0.406)
        : this.phone
          ? Math.max(155, Math.min(vh * 0.23, w * 0.49)) + Math.max(0, top - 12)
          : vh * (this.portrait ? 0.268 : 0.39)
    const bottom = Math.max(76, w * 0.198) + Math.max(14, safeBottom)
    this.first = this.wall + unit * 0.727
    this.offset =
      this.count === 3
        ? Math.max(unit * 0.82, (vh - bottom - this.first - unit * 0.255) * 0.396)
        : unit * 0.707
    this.step = Math.max(
      unit * 2.14,
      vh - bottom - this.first - (this.count === 3 ? 0 : this.offset) - unit * 0.255,
    )
    const rows = Math.floor((this.count - 1) / 2)
    this.h =
      this.phone && this.count > 2
        ? Math.ceil(
            this.first + rows * this.step + (this.count % 2 ? 0 : this.offset) + unit * 0.255 + bottom,
          )
        : vh
    const h = this.h
    this.host.style.height = h + 'px'
    this.app.renderer.resize(w, h)
    const key = this.portrait ? 'portrait' : 'room'
    const textureKey =
      this.count === 2
        ? this.portrait
          ? 'littleTall'
          : 'littleWide'
        : this.text[key + this.theme]
          ? key + this.theme
          : key
    const base = this.text[textureKey]
    if (!this.slices.has(textureKey)) {
      const height = Math.floor(
        base.height * (this.count === 2 ? (this.portrait ? 0.35 : 0.414) : this.portrait ? 0.257 : 0.408),
      )
      const cut = (y: number, h: number) =>
        new Texture({ source: base.source, frame: new Rectangle(0, y, base.width, h) })
      this.slices.set(textureKey, [cut(0, height), cut(height, base.height - height)])
    }
    ;[this.room.texture, this.planks.texture] = this.slices.get(textureKey)!
    this.room.width = w
    this.room.height = this.wall
    this.planks.width = w
    this.planks.height = h - this.wall + 1
    this.planks.y = this.wall - 1
    this.trips = []
  }
  get door() {
    return {
      x: this.w * (this.count === 2 ? 0.884 : this.theme === 0 && !this.portrait ? 0.904 : 0.852),
      y: this.wall,
    }
  }
  accent(id: number) {
    const { w, h, wall, tableWidth: tw, portrait: p, phone } = this
    const [first, second, third] = this.positions
    const small = this.count === 2
    const options = phone
      ? [
          [0.076, wall, 0.13],
          [0.934, wall + tw * 0.495, 0.108],
          [0.217, wall * 0.975, 0.112],
          [0.102, second.y + tw * 0.049, 0.159],
          [0.908, third ? third.y - tw * 0.18 : second.y - tw * 0.94, 0.131],
          [0.492, wall * 0.97, 0.108],
        ]
      : p
        ? [
            [0.078, wall, 0.113],
            [0.93, wall + 0.03 * h, 0.112],
            [0.279, wall, 0.105],
            [0.066, (first.y + (third?.y ?? second.y)) * 0.5, 0.09],
            [0.935, (first.y + (third?.y ?? second.y)) * 0.5, 0.09],
            [0.458, wall, 0.098],
          ]
        : [
            [0.084, wall, 0.081],
            [0.95, wall + h * 0.071, 0.064],
            [0.251, wall * 0.99, 0.08],
            [0.045, small ? h * 0.689 : h * 0.64, 0.071],
            [0.955, small ? h * 0.69 : h * 0.655, 0.072],
            [0.535, wall, 0.062],
          ]
    const slot = zone(id),
      [a, y, b] = options[slot]
    return { x: w * a, y, width: w * b, flip: slot === 1 || slot === 4 }
  }
  get tableWidth() {
    if (this.count === 2)
      return this.portrait
        ? Math.min(this.w * 0.384, this.viewport * 0.225)
        : Math.min(this.w * 0.215, this.viewport * 0.355)
    return this.phone ? this.w * 0.352 : this.u * (this.portrait ? 212 : this.count > 4 ? 204 : 245)
  }
  position(i: number, count: number) {
    const { w, h, portrait: p } = this
    if (count === 2) {
      if (p) return { x: w * (i ? 0.656 : 0.344), y: h * (i ? 0.738 : 0.505) }
      return { x: w * (i ? 0.707 : 0.293), y: h * 0.696 }
    }
    if (this.phone)
      return {
        x: w * (i % 2 ? 0.687 : 0.313),
        y: this.first + Math.floor(i / 2) * this.step + (i % 2) * this.offset,
      }
    const cols = p ? 2 : count > 4 ? 3 : 2
    const row = Math.floor(i / cols),
      col = i % cols
    const ys = p ? (count > 4 ? [0.39, 0.6, 0.81] : [0.43, 0.74]) : [0.55, 0.812]
    const xs = p ? [0.255, 0.745] : cols === 3 ? [0.207, 0.503, 0.795] : [0.303, 0.687]
    return { x: w * xs[col], y: h * ys[row] }
  }
  get station() {
    const { w, wall, portrait: p } = this
    const x =
      this.count === 2
        ? p
          ? 0.66
          : 0.68
        : p
          ? this.theme === 0
            ? 0.648
            : 0.695
          : this.count > 4
            ? 0.634
            : 0.678
    const width = p ? Math.min(w * 0.224, wall * 0.53) : Math.min(w * 0.137, wall * 0.593)
    return { x: w * x, y: wall * 0.992, width }
  }
  private put(key: string, name: string, x: number, y: number, width: number, z: number) {
    let obj = this.sprites.get(key)
    if (!obj) {
      obj = new Sprite()
      obj.anchor.set(0.5, 1)
      this.floor.addChild(obj)
      this.sprites.set(key, obj)
    }
    obj.visible = true
    obj.texture = this.text[name]
    obj.width = width
    obj.height = (width * obj.texture.height) / obj.texture.width
    obj.position.set(x, y)
    obj.zIndex = z
    return obj
  }
  private dinner(t: Table, i: number, x: number, y: number, tw: number) {
    const stage = t.phase
    let shade = this.shades.get(i)
    if (!shade) {
      shade = new Graphics()
      this.floor.addChild(shade)
      this.shades.set(i, shade)
    }
    shade.visible = true
    shade.clear()
    shade.position.set(x, y)
    shade.zIndex = y + 0.1
    const place = (pos: Plate, name: string, z: number, amount = 1) => {
      if (amount <= 0) return
      const a = settle(pos, amount)
      const width = a.w * tw,
        height = a.h * tw
      shade
        .ellipse(a.x * tw, a.y * tw + height * 0.27, width * 0.38, height * 0.18)
        .fill({ color: 0x481504, alpha: 0.37 })
      const obj = this.put(
        'ware' + i + '-' + a.key,
        name,
        x + a.x * tw,
        y + a.y * tw,
        width,
        y + 0.15 + z * 0.04,
      )
      obj.anchor.set(0.5, 0.5)
      obj.height = height
    }
    if (stage <= 2) {
      place(tray.teaLeft, 'ware5', 1)
      place(tray.teaRight, 'ware5', 1)
      place(stage === 1 ? tray.burner : tray.lid, stage === 1 ? 'ware1' : 'ware0', 2)
      return
    }
    const full = stage === 4
    const scale = 1 - (1 - clamp((8 - t.remaining) / 0.4, 0, 1)) ** 3
    const mains = t.order.filter((id) => foods[id].type === 1)
    const drink = t.order.find((id) => foods[id].type === 3),
      snack = t.order.find((id) => foods[id].type === 2)
    if (full) {
      if (snack !== undefined) place(tray.green, this.foodKey(snack), 1, scale)
      if (drink !== undefined) place(tray.drink, this.foodKey(drink), 1, scale)
    }
    place(tray.pot, 'vessel', 2)
    const pot = tray.pot,
      pw = tw * pot.w,
      ph = tw * pot.h
    const cx = x + pot.x * tw - 0.005 * pw,
      cy = y + pot.y * tw - 0.106 * ph
    const broth = this.put('soup' + i, this.foodKey(t.order[0]), cx, cy, pw * 1.34, y + 0.25)
    broth.anchor.set(0.5, 0.51)
    broth.height = ph * 1.41
    let rim = this.rims.get(i)
    if (!rim) {
      rim = new Graphics().ellipse(0, 0, 100, 50).fill(0xffffff)
      this.floor.addChild(rim)
      broth.mask = rim
      this.rims.set(i, rim)
    }
    rim.position.set(cx, cy)
    rim.scale.set((pw * 0.373) / 100, (ph * 0.278) / 50)
    if (!full) return
    const courses = Math.ceil(mains.length / 2)
    const step = Math.max(0, ((8 - t.remaining) / 8) * courses),
      current = Math.min(courses - 1, Math.floor(step))
    const arrive = current ? Math.min(1, (step - current) * 10) : scale
    const leave = current < courses - 1 ? Math.min(1, (current + 1 - step) * 10) : 1
    const portion = Math.min(arrive, leave)
    const left = mains[current * 2],
      right = mains[current * 2 + 1]
    if (left !== undefined) place(tray.main, this.foodKey(left), 3, portion)
    if (right !== undefined) place(tray.snack, this.foodKey(right), 3, portion)
    place(tray.bowlLeft, 'ware4', 4, scale)
    place(tray.bowlRight, 'ware4', 4, scale)
    if (!t.dip?.length) place(tray.sauce, 'ware3', 4, scale)
    else t.dip.forEach((id, j, ids) => place(dipPlate(j, ids.length), 'spice' + id, 5, scale))
  }
  private person(
    key: string,
    id: number,
    x: number,
    y: number,
    height: number,
    dir: number,
    bounce: number,
    z: number,
    outfit = 0,
  ) {
    let a = this.people.get(key)
    const now = this.clock
    if (!a) {
      const sprite = new Sprite()
      sprite.anchor.set(0.5, 1)
      const shadow = new Graphics().ellipse(0, 0, 0.29, 0.058).fill({ color: 0x652813, alpha: 0.24 })
      this.floor.addChild(shadow, sprite)
      a = { sprite, shadow }
      this.people.set(key, a)
    }
    const { sprite, shadow } = a
    if (!this.text['actors' + id]) return
    sprite.visible = shadow.visible = true
    const costume = wardrobeTile(id - 4, outfit)
    sprite.texture = this.text['wardrobe' + costume] ?? this.text['actors' + id]
    const walk = bounce > 2
    const cycle = now * (walk ? 16 : 3) + id * 2
    const size = height / sprite.texture.height
    sprite.scale.set(dir * size, size * (1 + Math.sin(cycle) * 0.012))
    sprite.rotation = (walk ? 0.065 : 0.025 * bounce) * Math.sin(cycle)
    sprite.position.set(x, y - (walk ? 0.055 : 0.014 * bounce) * height * Math.abs(Math.sin(cycle)))
    sprite.zIndex = z
    shadow.position.set(x, y - 2)
    shadow.scale.set(height)
    shadow.zIndex = z - 1
  }
  travel(seat: number, id: number, leaving: boolean, outfit = 0) {
    const { x, y } = this.positions[seat],
      side = seat % 2 ? -1 : 1
    this.trips = this.trips.filter((t) => t.seat !== seat)
    this.trips.push({
      id,
      outfit,
      x: x - side * this.tableWidth * 0.55,
      y: y - this.tableWidth * 0.07,
      time: 0,
      leaving,
      seat,
    })
  }
  celebrate(e: Event) {
    const { x, y } = this.positions[e.at ?? 0] ?? { x: this.w / 2, y: this.h / 2 }
    for (let i = 0; i < 9; i++) {
      const sprite = new Sprite(this.text[i % 3 ? 'icons8' : 'icons9'])
      sprite.anchor.set(0.5)
      sprite.scale.set(this.u * 0.19)
      this.sky.addChild(sprite)
      this.particles.push({
        x,
        y: y - 110 * this.u,
        life: 1 + Math.random() * 0.3,
        vx: (Math.random() - 0.5) * 240,
        vy: -160 - Math.random() * 210,
        sprite,
      })
    }
  }
  async changeTheme(id: number) {
    this.theme = id
    if (id > 0)
      await Promise.all(
        ['room', 'portrait'].map(async (key) => {
          const name = key + id
          this.text[name] ??= await Assets.load(art(name))
        }),
      )
    this.resize()
  }
  render(s: State, dt: number) {
    if ((s.started || s.queue.length) && this.clock >= this.nextPortraitLoad) this.loadPortraits()
    if (this.lastLocations !== s.locations || this.lastSize !== s.locations.length) {
      void this.loadGuests(s).catch(() => setTimeout(() => (this.lastSize = -1), 15000))
    }
    if (this.count !== s.tables.length) {
      this.count = s.tables.length
      this.resize()
    }
    if (s.theme !== this.theme)
      void this.changeTheme(s.theme).catch(() => {
        this.resize()
      })
    this.clock += dt
    const { u, w, h, portrait: p, clock: now, tableWidth: tw } = this
    this.sprites.forEach((a) => (a.visible = false))
    this.shades.forEach((a) => (a.visible = false))
    this.people.forEach((a) => (a.sprite.visible = a.shadow.visible = false))
    const ink = this.steam.clear(),
      glow = this.spark.clear()
    const vapor = (x: number, y: number, size: number) => {
      for (let k = 0; k < 5; k++) {
        const t = (now * 0.62 + k * 0.2) % 1
        ink
          .circle(
            x + (Math.sin(t * 5 + k) * 0.17 + (k - 2) * 0.13) * size,
            y - t * size * 1.5,
            size * (0.07 + 0.17 * t),
          )
          .fill({ color: 0xfff5da, alpha: (1 - t) * 0.62 })
      }
    }
    if (this.count === 2) vapor(w * (p ? 0.265 : 0.38), this.wall * (p ? 0.65 : 0.636), 31 * u)
    else
      for (const x of s.theme ? [0.426, 0.502, 0.576] : p ? [0.4, 0.48] : [0.44, 0.54])
        vapor(w * x, this.wall * (p ? 0.65 : 0.59), 32 * u)
    this.positions = s.tables.map((_, i) => this.position(i, s.tables.length))
    const shade = this.rug.clear()
    for (const prop of s.props) {
      const { x, y, width, flip } = this.accent(prop.id)
      const obj = this.put('f' + prop.id, 'props' + (prop.id - 3), x, y, width, y - 1)
      if (obj.height > width * 1.4)
        obj.scale.set((obj.scale.x * width * 1.4) / obj.height, (obj.scale.y * width * 1.4) / obj.height)
      obj.scale.x = Math.abs(obj.scale.x) * (flip ? -1 : 1)
      shade
        .ellipse(x, y - obj.width * 0.04, obj.width * 0.49, obj.width * 0.088)
        .fill({ color: 0x4c2412, alpha: 0.3 })
    }
    s.tables.forEach((t, i) => {
      const { x, y } = this.positions[i]
      const active = t.phase > 0 && t.phase < 6
      const side = i % 2 ? -1 : 1
      const friend = companion(t, i)
      const arriving = this.trips.some((trip) => trip.seat === i && !trip.leaving)
      for (let l = 0; l < 5; l++)
        shade
          .ellipse(x + tw * 0.022, y - tw * 0.027, tw * (0.44 + l * 0.036), tw * (0.145 + l * 0.023))
          .fill({ color: 0x491c0e, alpha: 0.087 })
      for (const dir of [1, -1]) {
        const lead = dir === side
        const id = lead ? t.guest : friend
        const occupied = active && !arriving && id >= 0 && !!this.text['sit' + id]
        const eating = t.phase === 4 && (now + 0.24 * id) % 3.6 < 2.9
        const outfit = wardrobeTile(id, t.outfit)
        const special = lead
          ? outfit < 0
            ? ''
            : 'wardrobe' + (outfit + (eating ? 32 : 16))
          : 'companions' + (friend + (eating ? companionCount : 0))
        const diner = this.text[special] ? special : (eating ? 'eat' : 'sit') + id
        const xx = x - dir * tw * 0.545,
          yy = y - tw * 0.061
        for (let l = 0; l < 3; l++)
          shade
            .ellipse(xx + tw * 0.02, yy - tw * 0.022, tw * (0.22 + 0.032 * l), tw * (0.073 + l * 0.018))
            .fill({ color: 0x4f2815, alpha: 0.113 })
        const chair = this.put('chair' + i + ':' + dir, occupied ? diner : 'chair', xx, yy, tw * 0.46, y - 2)
        chair.scale.x = Math.abs(chair.scale.x) * dir
        if (occupied) {
          chair.height = tw * (0.745 + 0.009 * Math.sin(now * (eating ? 7 : 2.5) + id))
          chair.width = tw * 0.62
        } else chair.height = tw * 0.5
      }
      const obj = this.put(
        't' + i,
        'tables' + (t.style * 3 + (t.phase >= 5 ? 2 : 0)),
        x,
        y + tw * 0.12,
        tw,
        y,
      )
      if (active && t.phase < 5 && !arriving) this.dinner(t, i, x, y, tw)
      if (t.phase === 4 || t.phase === 3 || t.phase === 2) vapor(x, y - tw * 0.364, tw * 0.196)
      if (!active && t.phase === 0) obj.alpha = 0.96
      else obj.alpha = 1
    })
    if (s.totals.served >= opensAt) {
      const station = this.station
      shade
        .ellipse(station.x, station.y - station.width * 0.043, station.width * 0.503, station.width * 0.059)
        .fill({ color: 0x381403, alpha: 0.38 })
      this.put('station', 'station', station.x, station.y, station.width, station.y)
    }
    const door = this.door
    for (const tr of this.trips) {
      tr.time += dt
      const to = clamp(tr.time / 1.06, 0, 1)
      const q = tr.leaving ? 1 - to : to
      const x = door.x + (tr.x - door.x) * q,
        y = door.y + (tr.y - door.y) * q + Math.sin(q * Math.PI) * h * 0.057
      this.person(
        'walk' + tr.seat,
        4 + tr.id,
        x,
        y,
        tw * 0.66,
        tr.leaving ? 1 : -1,
        4,
        y + tw * 0.26,
        tr.outfit,
      )
    }
    this.trips = this.trips.filter((tr) => tr.time < 1.06)
    const gap = (p ? 53 : 80) * u
    const line = s.queue.length === 3 ? Math.min(door.x, w - gap - (p ? 43 : 54) * u) : door.x
    for (let i = s.queue.length - 1; i >= 0; i--) {
      this.person(
        'wait' + i,
        4 + s.queue[i],
        line + (i ? (i === 1 ? -gap : gap) : 0),
        door.y - (i ? (p ? 43 : 27) : 0) * u,
        (i ? (p ? 92 : 110) : p ? 118 : 132) * u,
        -1,
        1.2,
        door.y - i,
        waitingOutfit(s, s.queue[i], i),
      )
    }
    s.crew.forEach((c, j) => {
      if (!c.level) return
      const home =
        this.count === 2
          ? p
            ? [
                [0.734, (this.wall + tw * 0.417) / h],
                [0.355, this.wall / h],
                [0.733, 0.532],
                [0.135, 0.649],
              ]
            : [
                [0.41, 0.44],
                [0.53, 0.41],
                [0.5, 0.642],
                [0.858, 0.779],
              ]
          : this.phone
            ? [
                [0.712, (this.wall + tw * 0.469) / h],
                [0.352, this.wall / h],
                [0.632, (this.positions[2].y - tw * 0.913) / h],
                this.count === 3
                  ? [0.287, (this.positions[2].y - tw * 0.861) / h]
                  : [0.127, (this.positions[3].y + tw * 0.15) / h],
              ]
            : p
              ? [
                  [0.21, 0.268],
                  [0.43, 0.265],
                  [0.51, 0.476],
                  [0.51, 0.681],
                ]
              : s.tables.length > 4
                ? [
                    [0.354, 0.379],
                    [0.449, 0.365],
                    [0.36, 0.697],
                    [0.65, 0.723],
                  ]
                : [
                    [0.32, 0.389],
                    [0.495, 0.449],
                    [0.483, 0.68],
                    [0.085, 0.78],
                  ]
      let x = w * home[j][0],
        y = h * home[j][1]
      let dir = j === 0 || j === 3 ? -1 : 1
      if (c.target >= 0 && c.wait > 0) {
        const to = this.positions[c.target]
        const t = Math.sin(Math.PI * clamp(c.wait / ((4.4 - 0.6 * c.level) * (j === 2 ? 0.74 : 1)), 0, 1))
        dir = to.x > x ? 1 : -1
        x += (to.x - dir * tw * 0.49 - x) * t
        y += (to.y - y) * t
      }
      this.person(
        'c' + j,
        j,
        x,
        y,
        (this.phone ? 111 : p ? 101 : s.tables.length > 4 ? 110 : 132) * u,
        dir,
        c.lazy ? 0.15 : c.wait ? 3.7 : 1,
        y + 2,
      )
    })
    if (!s.catUntil || s.catUntil < Date.now()) {
      this.cat =
        this.count === 2
          ? p
            ? { x: w * 0.155, y: h * 0.806 }
            : { x: w * 0.5, y: h * 0.813 }
          : this.phone
            ? { x: w * 0.148, y: this.positions[1].y + tw * 0.36 }
            : { x: w * (p ? 0.5 : s.tables.length > 4 ? 0.068 : 0.125), y: h * (p ? 0.873 : 0.861) }
      const cat = this.put(
        'cat',
        'icons7',
        this.cat.x,
        this.cat.y,
        (p ? 98 : s.tables.length > 4 ? 91 : 119) * u,
        this.cat.y + 2,
      )
      cat.scale.y *= 1 + 0.026 * Math.sin(now * 2)
    }
    for (let i = 0; i < 23; i++) {
      const d = (now * 0.045 + i * 0.1437) % 1
      const x = ((i * 0.618 + Math.sin(d * 7 + i) * 0.028 + 1) % 1) * w,
        y = d * h
      glow
        .circle(x, y, (1.7 + Math.sin(i)) * u)
        .fill({ color: 0xfff4b9, alpha: 0.64 * Math.sin(d * Math.PI) })
    }
    for (const a of this.particles) {
      a.life -= dt
      a.x += a.vx * dt * u
      a.y += a.vy * dt * u
      a.vy += 420 * dt
      a.sprite.position.set(a.x, a.y)
      a.sprite.rotation += dt * 4
      a.sprite.alpha = clamp(a.life * 2, 0, 1)
      if (a.life <= 0) a.sprite.destroy()
    }
    this.particles = this.particles.filter((p) => p.life > 0)
  }
}
