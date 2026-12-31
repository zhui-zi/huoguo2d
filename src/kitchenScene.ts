import { clamp } from './data.ts'
import { pantry } from './research.ts'
import type { Kitchen } from './kitchen.ts'

const colors = [
  '#c8b033',
  '#c95c29',
  '#eae3b9',
  '#efa737',
  '#d62c10',
  '#e7b244',
  '#f69526',
  '#ffefd6',
  '#a76227',
  '#9aaf40',
]
const tau = Math.PI * 2
// Liquid bounds on the original 1536 x 1024 copper pot painting.
const cx = 746,
  cy = 417,
  rx = 498,
  ry = 138
function oval(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, tau)
}

export class KitchenScene {
  private atlas = new Image()
  private clock = 0
  private drops = new Map<number, number>()
  private tastingAt = -10
  private lastPhase: Kitchen['phase'] = 'mix'
  private reduce = matchMedia('(prefers-reduced-motion: reduce)')
  private current?: Kitchen
  private canvas: HTMLCanvasElement | null = null
  private lastPaint = -1
  show(root: HTMLElement, pot: Kitchen, attempt: number) {
    if (this.current !== pot) {
      this.drops.clear()
      this.tastingAt = -10
      this.lastPhase = 'mix'
      this.current = pot
    }
    if (pot.phase !== this.lastPhase && (pot.phase === 'early' || pot.phase === 'tasted'))
      this.tastingAt = this.clock
    if (pot.phase === 'mix' || pot.phase === 'cooking') this.tastingAt = -10
    this.lastPhase = pot.phase
    this.canvas = root.querySelector('.broth')
    const art = root.querySelector<HTMLImageElement>('.copper')!
    const check = () => {
      if (!art.isConnected) return
      const error = (art.complete && !art.naturalWidth) || (this.atlas.complete && !this.atlas.naturalWidth)
      if (error || (art.naturalWidth && this.atlas.naturalWidth))
        root.toggleAttribute('data-stove-error', error)
    }
    art.onload = art.onerror = this.atlas.onload = this.atlas.onerror = check
    const src = '/art/kitchen/food.webp' + (attempt ? '?retry=' + attempt : '')
    if (this.atlas.getAttribute('src') !== src) this.atlas.src = src
    check()
    for (const i of this.drops.keys()) if (!pot.parts.includes(i)) this.drops.delete(i)
    for (const i of pot.parts) if (!this.drops.has(i)) this.drops.set(i, this.clock)
    this.lastPaint = -1
  }
  clear() {
    if (this.current) {
      this.atlas.onload = this.atlas.onerror = null
      document.querySelector('#modal')?.removeAttribute('data-stove-error')
    }
    this.current = undefined
    this.canvas = null
  }
  paint(dt: number) {
    const pot = this.current
    if (!this.canvas || !pot) return
    const still = this.reduce.matches
    this.clock += dt
    if (this.clock - this.lastPaint < (still && !pot.moving ? 0.33 : 0.03)) return
    this.lastPaint = this.clock
    const c = this.canvas.getContext('2d')
    if (!c) return
    const t = still ? 0 : this.clock
    const hot = pot.heat / 100
    c.setTransform(0.75, 0, 0, 0.75, 0, 0)
    c.clearRect(0, 0, 1536, 1024)
    c.save()
    oval(c, cx, cy, rx, ry)
    c.clip()
    for (const [i, part] of pot.parts.entries()) {
      const color = colors[pantry.indexOf(part)]
      const age = still ? 1 : clamp((t - this.drops.get(part)! - 0.12) * 2, 0, 1)
      c.globalAlpha = age * (i === 0 ? 0.62 : 0.33) * (0.8 + hot * 0.2)
      c.fillStyle = color
      c.fillRect(200, 255, 1080, 325)
    }
    c.globalAlpha = 1
    const sheen = c.createLinearGradient(0, cy - ry, 0, cy + ry)
    sheen.addColorStop(0, '#59210a52')
    sheen.addColorStop(0.2, '#ffeb9304')
    sheen.addColorStop(0.69, '#fff4c323')
    sheen.addColorStop(1, '#ffd86f00')
    c.fillStyle = sheen
    c.fillRect(200, 255, 1080, 325)
    if (pot.parts.length) {
      const chili = pot.parts.includes(8)
      for (let i = 0; i < 108; i++) {
        const angle = i * 2.4 + t * 0.14
        const r = 0.96 * Math.sqrt((i * 0.73205) % 1)
        const x = cx + rx * r * Math.cos(angle),
          y = cy + ry * r * Math.sin(angle)
        const w = 4 + (1 + Math.sin(i * 8 + t * 1.6)) * 11
        c.fillStyle = chili ? '#a11c0469' : '#bb4c1238'
        oval(c, x, y, w, 0.39 * w)
        c.fill()
        c.fillStyle = chili ? '#ec480e9c' : '#ffbb2a99'
        oval(c, x + 1, y - 1, w * 0.83, 0.32 * w)
        c.fill()
        c.fillStyle = '#ffefb5ca'
        oval(c, x - w * 0.38, y - w * 0.17, w * 0.29, 1.5)
        c.fill()
      }
    }
    for (let i = 0; i < 38; i++) {
      const angle = i * 2.39 + t * 0.12
      const r = 0.79 + Math.cos(i * 36.8) * 0.18
      const x = cx + rx * r * Math.cos(angle),
        y = cy + ry * r * Math.sin(angle)
      const w = 3 + (1 + Math.sin(i * 8 + t * 1.6)) * 7
      c.fillStyle = i % 4 === 0 ? '#fff3b88a' : '#fda83188'
      oval(c, x, y, w, 0.34 * w)
      c.fill()
      c.fillStyle = '#fff8c4ac'
      oval(c, x - w * 0.24, y - 1.2, w * 0.42, 1.1)
      c.fill()
    }
    const n = pot.parts.length
    const cell = this.atlas.naturalWidth / 4
    for (let i = 0; i < n; i++) {
      const id = pot.parts[i],
        tile = pantry.indexOf(id)
      const age = still ? 4 : t - this.drops.get(id)!
      const f = clamp(age * 3, 0, 1)
      const speed = 0.76 + hot * 0.33
      const x = cx + (i - (n - 1) * 0.5) * (n === 2 ? 335 : 250) + 17 * Math.sin(t * speed + i * 3)
      const y = cy + 6 * Math.sin(t * 2 + i * 3.5) + (i === 1 && n === 3 ? 10 : -4)
      const w = (n === 1 ? 268 : 224) * (1 - 0.15 * hot)
      const swirl = hot * 14
      for (let piece = 0; piece < 3; piece++) {
        const theta = piece * Math.PI * 0.8 + i + t * 0.16
        const size = piece ? w * (0.4 + piece * 0.064) : w
        const px = piece ? x + Math.cos(theta) * (w * 0.52 + swirl) : x
        const py = (piece ? y + Math.sin(theta) * 58 : y) - 200 * (1 - f) ** 2
        if (!cell) continue
        c.save()
        c.translate(px, py)
        c.rotate(piece ? 0.75 * Math.sin(theta) : 0.1 * Math.sin(t * speed + i) + 0.06 * i)
        c.globalAlpha = piece ? 0.62 : 0.96
        c.drawImage(
          this.atlas,
          (tile % 4) * cell,
          Math.floor(tile / 4) * cell,
          cell,
          cell,
          -size * 0.5,
          -size * 0.47,
          size,
          size * 0.83,
        )
        c.restore()
      }
      c.save()
      c.translate(x, y)
      const immersion = c.createLinearGradient(0, -w * 0.1, 0, w * 0.42)
      immersion.addColorStop(0, '#ffda6200')
      immersion.addColorStop(0.65, pot.parts.includes(8) ? '#b7380e99' : '#e89328a8')
      immersion.addColorStop(1, '#ffce4e00')
      c.fillStyle = immersion
      oval(c, 0, w * 0.21, w * 0.63, w * 0.28)
      c.fill()
      for (let ring = 0; ring < 2; ring++) {
        const u = (t * 0.65 + ring / 2 + i * 0.21) % 1
        c.strokeStyle = 'rgba(255,245,185,' + 0.64 * (1 - u) + ')'
        c.lineWidth = 3
        c.beginPath()
        c.ellipse(0, w * 0.14, w * (0.42 + u * 0.24), 12 + 17 * u, 0, 0.16, Math.PI - 0.27)
        c.stroke()
      }
      if (age < 0.72) {
        const u = clamp((age - 0.18) / 0.54, 0, 1)
        c.fillStyle = '#fff0ab'
        for (let j = 0; j < 11; j++) {
          const q = j * 2.4
          const r = 48 + 110 * u
          oval(c, Math.cos(q) * r, Math.sin(q) * r * 0.3 - 243 * u * (1 - u), 4 * (1 - u), 8 * (1 - u))
          c.fill()
        }
      }
      c.restore()
    }
    for (let i = 0; i < 12 + hot * 78; i++) {
      const r = 0.53 + 0.41 * Math.sin(i * 9.8)
      const x = cx + rx * r * Math.cos(i * 47.1),
        y = cy + ry * r * Math.sin(i * 47.1)
      const u = (t * (0.46 + (i % 5) * 0.08) + i * 0.618) % 1
      const width = (6 + hot * 10) * Math.sin(Math.PI * u)
      c.lineWidth = 2
      c.strokeStyle = '#fff7c8bd'
      c.fillStyle = '#ffef9c59'
      oval(c, x, y - u * 9, width, width * 0.7)
      c.fill()
      c.stroke()
      c.fillStyle = '#fff8da'
      oval(c, x - width * 0.25, y - u * 9 - width * 0.23, width * 0.28, width * 0.16)
      c.fill()
    }
    c.restore()
    const sample = (t - this.tastingAt) / 1.18
    if (!still && cell && sample >= 0 && sample < 1) {
      const enter = clamp(sample / 0.36, 0, 1)
      const leave = clamp((sample - 0.62) / 0.38, 0, 1)
      const u = enter * enter * (3 - 2 * enter) - leave * leave * (3 - 2 * leave)
      const x = 1590 - 762 * u
      const y = 598 - 162 * u - 164 * Math.sin(Math.PI * clamp((sample - 0.35) / 0.6, 0, 1))
      c.save()
      c.translate(x, y)
      c.rotate(0.42 - (1 - u) * 0.6)
      c.drawImage(this.atlas, 2 * cell, 2 * cell, cell, cell, -98, -280, 388, 388)
      c.restore()
      if (sample > 0.46 && sample < 0.8) {
        const fall = (sample - 0.46) / 0.34
        c.fillStyle = '#ffe697'
        oval(c, x - 48, Math.min(447, y + 76 + 126 * fall * fall), 6, 10)
        c.fill()
      }
    }
    for (let i = 0; i < 6; i++) {
      const f = (t * (0.32 + i * 0.012) + i * 0.25) % 1
      c.lineWidth = 16 + f * 24
      c.lineCap = 'round'
      c.strokeStyle = 'rgba(255,254,228,' + (0.09 + hot * 0.26) * Math.sin(Math.PI * f) + ')'
      const x = cx - 328 + i * 138 + f * 48,
        y = cy - 60 - 218 * f
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(x + 50, y - 55, x - 65, y - 56, x + 15, y - 127)
      c.stroke()
    }
    const fire = c.createRadialGradient(738, 858, 16, 738, 851, 208)
    fire.addColorStop(0, 'rgba(255,215,73,' + (0.2 + hot * 0.6 + 0.075 * Math.sin(t * 8)) + ')')
    fire.addColorStop(1, '#fd5f0f00')
    c.globalCompositeOperation = 'screen'
    c.fillStyle = fire
    c.fillRect(510, 638, 463, 385)
    c.globalCompositeOperation = 'source-over'
  }
}

export function potInput(root: HTMLElement, trigger: (a: string) => void) {
  let drag: { id: number; source: HTMLElement; x: number; y: number; cursor?: HTMLElement } | undefined
  let suppress = false
  function cancel() {
    drag?.cursor?.remove()
    drag = undefined
  }
  root.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return
    cancel()
    suppress = false
    const source = (e.target as Element).closest<HTMLElement>('.raw')
    if (!source) return
    drag = { id: e.pointerId, source, x: e.clientX, y: e.clientY }
    source.setPointerCapture(e.pointerId)
  })
  root.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    if (!drag.cursor && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
      const cursor = drag.source.querySelector<HTMLElement>('.ingredientIcon')!.cloneNode() as HTMLElement
      cursor.classList.add('heldIngredient')
      document.body.append(cursor)
      drag.cursor = cursor
      suppress = true
    }
    if (drag.cursor) drag.cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`
  })
  root.addEventListener('pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const r = root.querySelector('.broth')?.getBoundingClientRect()
    const source = drag.source
    const dropped =
      drag.cursor &&
      r &&
      Math.hypot(
        (((e.clientX - r.left) * 1536) / r.width - cx) / 565,
        (((e.clientY - r.top) * 1024) / r.height - cy) / 265,
      ) <= 1
    const tap = !drag.cursor && e.pointerType === 'touch'
    cancel()
    if (tap || (dropped && source.getAttribute('aria-pressed') !== 'true')) {
      suppress = true
      trigger(source.dataset.a!)
    }
  })
  for (const name of ['pointercancel', 'lostpointercapture']) root.addEventListener(name, cancel)
  for (const name of ['resize', 'blur']) window.addEventListener(name, cancel)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel()
  })
  root.addEventListener(
    'click',
    (e) => {
      if (suppress && e.detail) {
        e.stopPropagation()
        suppress = false
      }
    },
    true,
  )
}
