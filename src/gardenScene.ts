import { Assets, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import { art, clamp } from './data.ts'
import type { State } from './game.ts'
import { growth } from './garden.ts'
import { bedPoint, type Bed, type GardenLayout } from './gardenLayout.ts'

type Action = 'plant' | 'water' | 'harvest'
type Effect = { action: Action; bed: number; crop: number; start: number; bag?: DOMRect }
const roots = [0.86, 0.87, 0.98, 0.91, 0.96, 0.95, 0.82, 0.9, 0.91]

function tiles(sheet: Texture, n: number) {
  const size = sheet.width / n
  return Array.from(
    { length: n * n },
    (_, i) =>
      new Texture({
        source: sheet.source,
        frame: new Rectangle((i % n) * size, Math.floor(i / n) * size, size, size),
      }),
  )
}

// Keep drawing order stable when a growing bed needs more sprites mid-animation.
class SpriteLayer extends Container<Sprite> {
  private used = 0

  put(texture: Texture, x: number, y: number, width: number, angle = 0, alpha = 1, anchorY = 0.5) {
    const sprite = this.children[this.used++] ?? this.addChild(new Sprite())
    sprite.visible = true
    sprite.texture = texture
    sprite.anchor.set(0.5, anchorY)
    sprite.position.set(x, y)
    sprite.scale.set(width / texture.width)
    sprite.rotation = angle
    sprite.alpha = alpha
    return sprite
  }

  finish() {
    for (let i = this.used; i < this.children.length; i++) this.children[i].visible = false
    this.used = 0
  }
}

export class GardenScene {
  stage = new Container()
  private ground = new Sprite()
  private soil = new Graphics()
  private plants = new SpriteLayer()
  private air = new Graphics()
  private tools = new SpriteLayer()
  private clock = 0
  private motion = matchMedia('(prefers-reduced-motion: reduce)')
  private crops: Texture[] = []
  private props: Texture[] = []
  private effects: Effect[] = []
  private backgrounds = new Map<string, Texture>()
  private loading = new Map<string, Promise<void>>()

  constructor() {
    this.stage.addChild(this.ground, this.soil, this.plants, this.air, this.tools)
  }

  prepare(key: GardenLayout['key']) {
    if (!this.loading.has(key)) {
      const load = (name: string) => Assets.load<Texture>(art('garden/' + name))
      const job = Promise.all([load(key), load('crops'), load('tools')])
        .then(([background, crops, tools]) => {
          for (const sheet of [crops, tools, background]) sheet.source.autoGenerateMipmaps = true
          this.backgrounds.set(key, background)
          if (!this.crops.length) {
            this.crops = tiles(crops, 3)
            this.props = tiles(tools, 2)
          }
        })
        .catch((error) => {
          this.loading.delete(key)
          throw error
        })
      this.loading.set(key, job)
    }
    return this.loading.get(key)!
  }

  effect(action: Action, bed: number, crop: number, bag?: DOMRect) {
    if (this.motion.matches) return
    this.effects = this.effects.filter((e) => e.bed !== bed)
    this.effects.push({ action, bed, crop, start: this.clock, bag })
  }
  clear() {
    this.effects = []
  }

  draw(s: State, layout: GardenLayout, scroll: number, dt: number, cat: Texture) {
    const bg = this.backgrounds.get(layout.key)
    if (!bg) return
    const now = Date.now()
    if (this.motion.matches) this.clear()
    else this.clock += dt
    this.stage.y = scroll
    this.ground.texture = bg
    this.ground.position.set(layout.x, layout.y)
    this.ground.width = layout.width
    this.ground.height = layout.height
    this.air.clear()
    this.soil.clear()
    this.effects = this.effects.filter((e) => this.clock - e.start < (e.bag ? 1.24 : 1))
    for (const [i, p] of s.plots.entries()) {
      const bed = layout.beds[i]
      const effect = this.effects.find((e) => e.bed === i)
      const time = effect ? this.clock - effect.start : 1
      if (p.crop >= 0) {
        if (p.watered) this.moisture(bed, effect?.action === 'water' ? time : 1)
        this.grow(bed, p.crop, growth(p, now), i, effect?.action === 'plant' ? time : 1)
      }
    }
    this.ambient(layout, !s.catUntil || s.catUntil <= now ? cat : undefined)
    for (const e of this.effects) this.animate(layout.beds[e.bed], e, this.clock - e.start)
    this.plants.finish()
    this.tools.finish()
  }

  private moisture(bed: Bed, time: number) {
    const wet = clamp((time - 0.12) * 1.35, 0, 1)
    if (!wet) return
    const { top, bottom, left, right, nearLeft, nearRight } = bed
    for (let i = 0; i < 4; i++) {
      const d = i * 0.016
      const lip = (bottom - top) * d
      this.soil
        .poly([
          left + lip,
          top + lip,
          left + (right - left) * wet - lip,
          top + lip,
          nearLeft + (nearRight - nearLeft) * wet - lip,
          bottom - lip,
          nearLeft + lip,
          bottom - lip,
        ])
        .fill({ color: 0x2c1421, alpha: 0.145 })
    }
    for (let i = 0; i < 20; i++) {
      const u = 0.06 + ((i * 0.618) % 0.88)
      if (u > wet) continue
      const { x, y } = bedPoint(bed, u, 0.11 + (i % 4) * 0.25)
      const size = (right - left) * 0.014
      this.soil.ellipse(x, y, size, size * 0.22).fill({ color: 0xffdfbc, alpha: 0.25 * wet })
    }
  }

  private grow(bed: Bed, crop: number, progress: number, index: number, time: number) {
    for (const [n, { x, y, size }] of bed.sites[crop].entries()) {
      const seed = index * 13 + n * 7
      const stage = progress >= 1 ? 2 : progress >= 0.32 + 0.06 * Math.sin(seed) ? 1 : 0
      const tile = crop * 3 + stage
      const emerge = clamp((time - 0.21 - n * 0.029) * 5, 0, 1)
      const scale = stage === 0 ? 0.48 + progress * 0.52 : stage === 1 ? 0.56 + progress * 0.37 : 1
      const width = size * scale * emerge
      if (!width) continue
      this.soil
        .ellipse(x + width * 0.07, y, width * 0.51, width * 0.13)
        .fill({ color: 0x341105, alpha: 0.15 })
        .ellipse(x + width * 0.04, y, width * 0.4, width * 0.096)
        .fill({ color: 0x311005, alpha: 0.24 })
        .ellipse(x, y, width * 0.25, width * 0.065)
        .fill({ color: 0x2f0f05, alpha: 0.42 })
      const sway = Math.sin(this.clock * 2.4 + seed) * (crop === 2 ? 0.009 : 0.036)
      if (crop === 0 && stage === 2) {
        const leaves = this.plants.put(this.crops[1], x, y, width * 1.06, sway, 1, 0.78)
        leaves.scale.y *= 0.5
      }
      const sprite = this.plants.put(
        this.crops[tile],
        x,
        y,
        width,
        sway + Math.cos(seed) * 0.14,
        1,
        roots[tile],
      )
      if (n % 2) sprite.scale.x *= -1
      if (stage === 2 && n % 3 === 0) {
        const glint = Math.max(0, Math.sin(this.clock * 3 + seed)) ** 5
        this.star(x + width * 0.21, y - width * 0.66, width * 0.13 * glint)
      }
    }
  }

  private star(x: number, y: number, r: number) {
    if (r < 0.3) return
    this.air.star(x, y, 4, r, r * 0.28).fill(0xfff4a9)
    this.air.circle(x, y, r * 0.26).fill(0xffffff)
  }

  private animate(bed: Bed, e: Effect, t: number) {
    const w = bed.right - bed.left,
      h = bed.bottom - bed.top
    const size = Math.min(w * 0.4, h * 0.95)
    if (e.action === 'harvest') {
      const end = bedPoint(bed, 0.5, 0.1)
      const tile = e.crop * 3 + 2
      if (t < 0.75)
        for (const [i, { x, y, size }] of bed.sites[e.crop].entries()) {
          const u = clamp((t - i * 0.025) / 0.51, 0, 1)
          this.tools.put(
            this.crops[tile],
            x + (end.x - x) * u,
            y - (y - end.y) * u - size * 0.6 * Math.sin(u * Math.PI),
            size * (1 - u),
            (i % 2 ? -1 : 1) * u,
            1 - u ** 3,
            roots[tile],
          )
          this.star(x, y - size * t, size * 0.11 * Math.sin((t / 0.75) * Math.PI))
        }
      if (e.bag) {
        const u = clamp((t - 0.7 - e.bed * 0.035) / 0.43, 0, 1)
        const arc = Math.sin(Math.PI * u)
        const x = end.x + (e.bag.x + e.bag.width / 2 - end.x) * u * u
        const y = end.y + (e.bag.y + e.bag.height / 2 - end.y) * u - size * 0.6 * arc
        const scale = clamp(t * 4.5, 0, 1) * (0.77 - 0.49 * u)
        this.tools.put(this.props[2], x, y, size * scale, -arc * 0.3, 1 - u ** 6)
      }
      return
    }
    const water = e.action === 'water'
    const hand = bedPoint(bed, 0.33 + t * 0.64, 0.18)
    const alpha = Math.min(1, t * 9, (1 - t) * 5)
    this.tools.put(
      this.props[water ? 0 : 1],
      hand.x,
      hand.y - size * 0.52,
      size,
      -(water ? 0.84 : 2.3) * alpha,
      alpha,
    )
    for (let i = 0; i < 34; i++) {
      const start = i * 0.018
      const u = (t - start) / 0.36
      if (u <= 0 || u >= 1) continue
      const target = bedPoint(bed, 0.11 + i * 0.023, 0.19 + (i % 5) * 0.14)
      const x = target.x + (hand.x - size * 0.28 - target.x) * (1 - u)
      const y = hand.y - size * 0.24 + (target.y - hand.y + size * 0.24) * u * u
      const r = size * (water ? 0.021 : 0.031)
      this.air
        .ellipse(x, y, r, r * 1.46)
        .fill(water ? 0x74deff : 0xf3b43e)
        .circle(x - r * 0.23, y - r * 0.4, r * 0.48)
        .fill(0xfffee6)
      if (u > 0.88)
        this.air.ellipse(target.x, target.y, r * 3, r).stroke({ color: 0xfff4cf, width: 1, alpha: 0.7 })
    }
  }

  private ambient(layout: GardenLayout, cat?: Texture) {
    const t = this.clock
    const unit = Math.min(layout.width, layout.height) / 850
    const { pot, river } = layout
    for (let i = 0; i < 6; i++) {
      const u = (i / 6 + t * 0.54) % 1
      this.air
        .circle(pot.x + Math.sin(u * 7 + i) * 7 * unit, pot.y - 51 * u * unit, (5 + 8 * u) * unit)
        .fill({ color: 0xfff9ec, alpha: (1 - u) * 0.31 })
    }
    for (let i = 0; i < 12; i++) {
      this.star(
        river.x + Math.sin(i * 46) * 93 * unit,
        river.y + Math.cos(i * 9) * 13 * unit,
        Math.sin(t * 2.8 + i * 6.65) ** 8 * 3.5 * unit,
      )
    }
    if (cat) {
      const { x, y } = layout.cat
      const width = 93 * unit
      this.soil.ellipse(x, y, width * 0.52, width * 0.096).fill({ color: 0x653419, alpha: 0.3 })
      this.plants.put(cat, x, y, width, 0, 1, 1).scale.y *= 1 + Math.sin(t * 2) * 0.027
    }
    const x = layout.width * (0.51 + Math.sin(t * 0.38) * 0.34) + layout.x
    const y = layout.beds[0].top - (35 + Math.sin(t * 1.9) * 17 + Math.cos(t * 0.91) * 23) * unit
    const fly = this.tools.put(this.props[3], x, y, 32 * unit, 0.92 * Math.cos(t * 0.38))
    fly.scale.x *= 0.32 + 0.68 * Math.abs(Math.cos(t * 12))
  }
}
