import { Rectangle, Texture } from 'pixi.js'
import { atlas } from '../.generated/atlas.ts'
import { looks } from '../.generated/looks.ts'
import { mealIcons } from '../.generated/meals.ts'
import { rooms } from '../.generated/rooms.ts'
import { art, foods } from './data.ts'
import { companion, waitingOutfit, wardrobeTile } from './diners.ts'
import type { State } from './game.ts'

const pages = new Map<string, (typeof atlas)[number]>()
for (const page of atlas) for (const key in page.rects) pages.set(key, page)
const starters = foods.filter((f) => f.starter)
const optionalWait = 3000

async function texture(url: string, priority: HTMLImageElement['fetchPriority'] = 'auto') {
  const image = new Image()
  image.fetchPriority = priority
  image.src = url
  const timeout = window.setTimeout(() => image.removeAttribute('src'), 15000)
  try {
    await image.decode()
  } finally {
    clearTimeout(timeout)
  }
  return Texture.from(image, true)
}

export function roomKey(portrait: boolean, count: number, theme: number) {
  if (count === 2) return portrait ? 'littleTall' : 'littleWide'
  return (portrait ? 'portrait' : 'room') + (theme || '')
}

export class SceneArt {
  readonly text: Record<string, Texture> = {}
  private loading = new Map<string, { job: Promise<void>; started: number }>()
  private retryAt = new Map<string, number>()

  private request(
    url: string,
    accept: (image: Texture) => void,
    priority: HTMLImageElement['fetchPriority'] = 'auto',
  ) {
    const pending = this.loading.get(url)
    if (pending) return pending.job
    const job = texture(url, priority)
      .then((tex) => {
        accept(tex)
        this.retryAt.delete(url)
      })
      .catch((error) => {
        this.retryAt.set(url, performance.now() + 15000)
        throw error
      })
      .finally(() => this.loading.delete(url))
    this.loading.set(url, { job, started: performance.now() })
    return job
  }

  private available(url: string) {
    return !this.loading.has(url) && (this.retryAt.get(url) ?? 0) <= performance.now()
  }

  private tiles(tex: Texture, key: string, cols: number, rows: number) {
    const w = tex.width / cols,
      h = tex.height / rows
    for (let i = 0; i < cols * rows; i++) {
      this.text[key + i] = new Texture({
        source: tex.source,
        frame: new Rectangle(tex.frame.x + (i % cols) * w, tex.frame.y + Math.floor(i / cols) * h, w, h),
      })
    }
  }

  private sheet(page: (typeof atlas)[number]) {
    return this.request(
      page.url,
      (tex) => {
        for (const [key, [x, y, width, height]] of Object.entries(page.rects)) {
          this.text[key] = new Texture({ source: tex.source, frame: new Rectangle(x, y, width, height) })
        }
        if (page.rects.spices) this.tiles(this.text.spices, 'spice', 6, 4)
      },
      'high',
    )
  }

  async opening(s: State) {
    const base = pages.get('chair')!
    const essentials = this.sheet(base).catch(() => this.sheet(base))
    const visible = new Set<string>()
    s.tables.forEach((t, i) => {
      if (t.phase >= 2) visible.add('vessel')
      if (t.phase < 1 || t.phase >= 6) return
      const outfit = wardrobeTile(t.guest, t.outfit)
      visible.add(outfit < 0 ? 'sit' + t.guest : 'wardrobe' + outfit)
      const friend = companion(t, i)
      if (friend >= 0) visible.add('companions' + friend)
    })
    s.queue.forEach((id, i) => {
      const outfit = wardrobeTile(id, waitingOutfit(s, id, i))
      visible.add(outfit < 0 ? 'actors' + (id + 4) : 'wardrobe' + outfit)
    })
    const jobs: Promise<void>[] = []
    for (const key of visible) {
      const page = pages.get(key)
      if (page === base) continue
      const request = page ? this.sheet(page) : this.look(key)
      jobs.push(request.catch(() => {}))
    }
    await essentials
    if (!jobs.length) return
    // A stalled outfit or table setting must not hold up the entire restaurant.
    let timer: number | undefined
    const limit = new Promise<void>((resolve) => {
      timer = window.setTimeout(resolve, optionalWait)
    })
    await Promise.race([Promise.all(jobs), limit])
    clearTimeout(timer)
  }

  sprite(key: string) {
    if (this.text[key]) return this.text[key]
    const page = pages.get(key)
    if (page && this.available(page.url)) void this.sheet(page).catch(() => {})
    return undefined
  }

  private look(key: string) {
    const outfit = key.startsWith('wardrobe')
    const url = looks[key]
    return this.request(url, (tex) => {
      this.tiles(tex, key + ':', outfit ? 3 : 2, 1)
      if (outfit) {
        const style = document.documentElement.style
        style.setProperty('--' + key, 'url(' + url + ')')
        style.setProperty('--' + key + '-base', 'hidden')
      }
    })
  }

  diner(fallback: string, look: string, pose: number) {
    if (look) {
      const key = look + ':' + pose
      if (this.text[key]) return key
      const url = looks[look]
      if (this.available(url)) void this.look(look).catch(() => {})
      const request = this.loading.get(url)
      if (!this.text[fallback] && request && performance.now() - request.started < optionalWait) return
    }
    if (this.sprite(fallback)) return fallback
  }

  plate(id: number) {
    const food = foods[id]
    if (food.starter) return 'dish' + id
    const index = food.atlas * 8 + Math.floor(food.tile / 4)
    const key = 'plate' + index + ':'
    if (this.text[key + (food.tile % 4)]) return key + (food.tile % 4)
    const url = mealIcons[index]
    if (this.available(url)) void this.request(url, (tex) => this.tiles(tex, key, 4, 1)).catch(() => {})
    return (
      'dish' +
      (starters.find((f) => f.group === food.group) ?? starters.find((f) => f.type === food.type))!.id
    )
  }

  async background(key: string) {
    if (this.text[key]) return
    const set = (image: Texture) => {
      this.text[key] = image
    }
    await this.request(rooms[key], set, 'high').catch(() => this.request(art(key), set, 'high'))
  }

  sharpen(key: string, update: () => void) {
    const url = art(key)
    if (Math.max(this.text[key].width, this.text[key].height) > 960 || !this.available(url)) return
    void this.request(
      url,
      (tex) => {
        this.text[key] = tex
        update()
      },
      'low',
    ).catch(() => {})
  }
}
