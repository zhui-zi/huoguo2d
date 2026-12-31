import { clamp, foods } from './data.ts'
import { pantry, drinkPantry, zones } from './research.ts'
import { boardLeft, boardWidth, cutX, plates, liquidY, glass } from './stationLayout.ts'
import type { Kitchen } from './kitchen.ts'

export const stationImages = () => ({
  food: new Image(),
  tools: new Image(),
  garnish: new Image(),
  cuts: new Image(),
  meal: new Image(),
})
type Art = ReturnType<typeof stationImages>
export type Layer = keyof Art | 'backdrop'
type Context = CanvasRenderingContext2D
type Frame = { c: Context; pot: Kitchen; art: Art; t: number; elapsed: number; age: (id: number) => number }
const tau = 2 * Math.PI
function sample(pot: Kitchen) {
  if (pot.result >= 0) return pot.result
  if (!pot.free) return pot.target
  if (pot.station === 'griddle' && pot.flip) return pot.choices.find((id) => id >= 0) ?? -1
  return pot.choices[pot.style] ?? -1
}

export function usedImages(pot: Kitchen) {
  const assets = new Map<Layer, string>([
    ['backdrop', 'kitchen/' + pot.station],
    ['food', 'kitchen/food'],
  ])
  if (pot.station === 'stove') return assets
  if (pot.station === 'drinks') assets.set('garnish', 'kitchen/garnish')
  if (pot.station === 'board') assets.set('cuts', 'kitchen/cuts')
  assets.set('tools', 'kitchen/tools')
  const id = sample(pot)
  if (pot.station === 'dimsum' && id >= 0) assets.set('meal', 'food' + foods[id].atlas)
  if (pot.station === 'griddle' && id >= 0) {
    const f = foods[id]
    const sheet = (f.group === 12 ? ['fry', 'sear'] : ['coal', 'roast'])[Math.floor(f.tile / 16)]
    assets.set('meal', 'kitchen/' + sheet)
  }
  return assets
}

const unit = (n: number) => clamp(n, 0, 1)
function oval(c: Context, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, tau)
  c.fill()
}
function sprite(
  c: Context,
  sheet: HTMLImageElement,
  tile: number,
  x: number,
  y: number,
  size: number,
  angle = 0,
  cols = 4,
) {
  if (!sheet.naturalWidth || tile < 0) return
  const cell = sheet.naturalWidth / cols
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.drawImage(
    sheet,
    cell * (tile % cols),
    cell * Math.floor(tile / cols),
    cell,
    cell,
    -size / 2,
    -size / 2,
    size,
    size,
  )
  c.restore()
}
function ingredient({ pot, age, art, c }: Frame, id: number, x: number, y: number, w: number, angle = 0) {
  const u = unit(age(id) * 3.8)
  c.save()
  c.globalAlpha *= unit(u * 3)
  c.shadowColor = '#56190155'
  c.shadowOffsetY = 6 + 22 * (1 - u)
  c.shadowBlur = 9
  const garnish = drinkPantry.indexOf(id) - 3
  const prepared = pot.station === 'drinks' && garnish >= 0
  sprite(
    c,
    prepared ? art.garnish : art.food,
    prepared ? garnish : pantry.indexOf(id),
    x,
    y - 170 * (1 - u) ** 2,
    w,
    angle,
    prepared ? 2 : 4,
  )
  c.restore()
}
function row(frame: Frame, y: number, size: number, gap: number, parts = frame.pot.parts) {
  parts.forEach((id, i) =>
    ingredient(
      frame,
      id,
      762 + gap * (i - (parts.length - 1) / 2),
      y + Math.sin(i * 5) * 23,
      size,
      0.12 * Math.cos(i * 5),
    ),
  )
}

function cutting(frame: Frame) {
  const { c, pot, art, age, elapsed } = frame
  const main = pot.parts[0],
    tile = [1, 6, 0, 12, 7, 9].indexOf(main)
  const image = art.cuts
  if (tile < 0 || !image.naturalWidth) return row(frame, 485, 247, 300)
  const mixing = pot.phase === 'mix'
  const height = (boardWidth * image.height) / 3 / (image.width / 2)
  const y =
    (mixing && pot.sides.length ? 555 : 497) -
    height / 2 -
    130 * (1 - unit(age(main) * 4)) ** 2 -
    (tile < 2 ? 34 : 0)
  const cols = pot.stepCount + 1
  const step = pot.steps
  const stroke = unit(elapsed / 0.42)
  const slide = unit((stroke - 0.22) / 0.64)
  const sx = ((tile % 2) * image.width) / 2,
    sy = (Math.floor(tile / 2) * image.height) / 3
  for (let i = 0; i <= step; i++) {
    const start = i / cols,
      end = i < step ? (i + 1) / cols : 1
    const gap = i < step ? 27 * (step - i - 1 + slide) : 0
    const width = (end - start) * boardWidth
    c.save()
    c.translate(boardLeft + start * boardWidth - gap, y + (i < step ? 9 * Math.sin(i * 4) * slide : 0))
    c.shadowColor = '#64270582'
    c.shadowOffsetY = 10
    c.shadowBlur = 10
    const draw = () =>
      c.drawImage(
        image,
        sx + (start * image.width) / 2,
        sy,
        ((end - start) * image.width) / 2,
        image.height / 3,
        0,
        0,
        width,
        height,
      )
    draw()
    c.shadowColor = 'transparent'
    if (i < step) {
      c.save()
      c.beginPath()
      c.rect(width - 9, 0, 10, height)
      c.clip()
      c.filter = 'brightness(1.18)'
      draw()
      c.restore()
    }
    c.restore()
  }
  if (mixing) row(frame, 323, 151, 259, pot.sides)
  else if (step > 0 && stroke < 1) {
    const x = cutX(step - 1, pot.stepCount)
    const lift = 210 * Math.abs(stroke - 0.34) ** 1.1
    c.save()
    c.globalAlpha = unit((1 - stroke) * 4)
    c.shadowColor = '#2a190577'
    c.shadowBlur = 14
    c.shadowOffsetY = 18
    sprite(c, art.tools, 0, x - 117, 395 - lift, 492, -Math.PI / 2 + 0.05)
    c.restore()
  }
}

function platter(frame: Frame) {
  const { c, pot, art, elapsed } = frame
  if (pot.phase === 'mix') return row(frame, 514, 268, 302)
  const id = sample(pot)
  if (id < 0 || !art.meal.naturalWidth) return
  if (!pot.methodReady) {
    sprite(c, art.meal, foods[id].tile, 755, 512, 430, 0, 8)
    return
  }
  const points = plates[pot.style]
  for (const [i, [x, y]] of points.entries()) {
    const placed = i < pot.steps
    const u = placed && i === pot.steps - 1 ? unit(elapsed / 0.35) : 1
    c.save()
    c.globalAlpha = placed ? 1 : 0.16
    c.shadowColor = '#79270370'
    c.shadowBlur = 15
    c.shadowOffsetY = 8
    sprite(
      c,
      art.meal,
      foods[id].tile,
      x,
      y - 90 * (1 - u) ** 2,
      (pot.style === 1 ? 289 : 310) * (1 + 0.08 * Math.sin(u * Math.PI)),
      0,
      8,
    )
    c.restore()
  }
  if (pot.tasted) {
    const sweet = [15, 53, 57].includes(foods[id].group)
    sprite(c, art.tools, sweet ? 7 : 6, 400, 614, 98, -0.42)
    sprite(c, art.tools, sweet ? 7 : 6, 1100, 406, 95, 0.93)
  }
}

export function drawStation(frame: Frame) {
  switch (frame.pot.station) {
    case 'board':
      return cutting(frame)
    case 'griddle':
      return sear(frame)
    case 'dimsum':
      return platter(frame)
    case 'drinks':
      return glassware(frame)
  }
}

function sear(frame: Frame) {
  const { c, pot, art, t, elapsed } = frame
  const id = sample(pot)
  const heat = pot.heat / 100
  const browning = pot.flip ? pot.flip / 100 + heat * 0.52 : heat
  const cooking = pot.phase !== 'mix'
  const turn = pot.flip ? unit(elapsed / 0.66) : 0
  const bounce = Math.sin(turn * Math.PI)
  const progress = pot.moving ? t : 0
  const coals = c.createRadialGradient(746, 922, 2, 746, 922, 228)
  coals.addColorStop(0, 'rgba(255,193,63,' + (0.3 + heat * 0.38 + 0.07 * Math.cos(t * 8)) + ')')
  coals.addColorStop(1, '#ff6a1500')
  c.fillStyle = coals
  c.fillRect(517, 690, 460, 334)
  if (!cooking) return row(frame, 455, 263, 300)
  for (let i = 0; i < 82; i++) {
    const theta = i * 2.39,
      r = Math.sqrt((i * 0.618) % 1)
    const x = 750 + Math.sin(theta) * 462 * r,
      y = 446 + Math.cos(theta) * 184 * r
    const size = 2 + 6 * (1 + Math.sin(5 * progress + i))
    oval(c, x, y, size, size / 2, '#ed9a2938')
    oval(c, x - 1, y - 2, size * 0.46, 1.3, '#fff4b09c')
  }
  if (id < 0) row(frame, 455, 248, 280)
  else {
    for (let i = -1; i <= 1; i++) {
      const x = 755 + i * (296 + 22 * bounce),
        y = 460 - (i ? 38 : 0) - bounce * (158 + i * 18)
      oval(c, x, 516 - (i ? 32 : 0), 130 + 12 * bounce, 49, '#14080489')
      c.save()
      c.translate(x, y)
      c.rotate(i * 0.21 + 0.28 * bounce)
      c.scale(turn > 0.5 ? -1 : 1, Math.max(0.06, Math.abs(Math.cos(turn * Math.PI))))
      c.filter = `brightness(${1.18 - browning * 0.34}) saturate(${0.76 + browning * 0.65})${pot.phase === 'late' ? ' sepia(0.6) brightness(0.48)' : ''}`
      sprite(c, art.meal, foods[id].tile % 16, 0, 0, 349)
      c.restore()
    }
  }
  if (bounce > 0.02) {
    c.save()
    c.globalAlpha = unit(2 * bounce)
    sprite(c, art.tools, 1, 1210 - 251 * bounce, 377 - 68 * bounce, 552, 0.24 - 0.28 * bounce)
    c.restore()
  }
  if (!pot.moving) return
  for (let i = 0; i < 30; i++) {
    const u = (t * (1.12 + (i % 3) * 0.33) + i * 0.484) % 1
    const x = 359 + ((i * 133) % 802) + Math.sin(i) * u * 30
    const y = 522 + Math.sin(i * 7) * 62 - (56 + heat * 136) * u * (1 - u) * 4
    oval(c, x, y, (1 - u) * 6, (1 - u) * 9, '#ffde73c9')
  }
  for (let i = 0; i < 6; i++) {
    const u = (t * 0.44 + i * 0.361) % 1,
      x = 428 + i * 139,
      y = 408 - u * 232
    c.strokeStyle = 'rgba(255,251,228,' + (0.1 + 0.18 * heat) * Math.sin(u * Math.PI) + ')'
    c.lineWidth = 9 + 32 * u
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(x, y)
    c.bezierCurveTo(x + 42, y - 48, x - 59, y - 80, x + 12, y - 149)
    c.stroke()
  }
}

const beverageColors: Record<number, string> = {
  0: '#92c760',
  8: '#e59930',
  9: '#9d5636',
  10: '#ff8926',
  11: '#fff3d3',
  12: '#ffdf9c',
  13: '#bf7d22',
}
function glassware(frame: Frame) {
  const { c, art, pot, t, elapsed } = frame
  const { x, top, bottom } = glass
  if (!pot.parts.length) return
  const mixing = pot.phase === 'mix'
  const prepared = pot.phase === 'stirring' || pot.tasted
  const spin = pot.steps && prepared ? Math.sin(unit(elapsed / 0.55) * Math.PI) : 0
  const level = mixing
    ? 13 + pot.parts.length * 8
    : prepared
      ? pot.heat + (96 - pot.heat) * (pot.steps ? 1 : unit(elapsed * 2.8))
      : pot.heat
  const y = liquidY(level)
  const width = 152 + level * 0.23
  const main = beverageColors[pot.parts[0]]
  const side = beverageColors[pot.parts[1]] ?? main
  const recipe = pot.free ? pot.choices[pot.stage] : pot.target
  const finished = foods[recipe]?.color ?? main
  const surface = pot.tasted ? finished : prepared ? side : main
  const ripples = pot.moving || spin > 0
  // Match the inside of the tapered glass, keeping the rim and foot uncovered.
  c.save()
  c.beginPath()
  c.moveTo(x - 177, top - 24)
  c.lineTo(x - 151, bottom)
  c.bezierCurveTo(x - 148, bottom + 38, x + 148, bottom + 38, x + 151, bottom)
  c.lineTo(x + 177, top - 24)
  c.closePath()
  c.clip()
  if (level > 0) {
    const fill = c.createLinearGradient(x, y, x, bottom + 34)
    const edge = unit((liquidY(pot.heat) - y) / (bottom - y + 34))
    const blend = pot.steps / 3
    fill.addColorStop(0, surface)
    fill.addColorStop(unit(edge - 0.02 - blend * 0.4), surface)
    fill.addColorStop(unit(edge + 0.06 + blend * 0.68), main)
    fill.addColorStop(1, main)
    c.globalAlpha = 0.9
    c.fillStyle = fill
    c.fillRect(x - width, y, width * 2, 843 - y)
    c.globalAlpha = 1
    oval(c, x, y, width, 21, surface)
    oval(c, x, y, width, 21, '#fff9db5e')
    if (prepared) {
      c.globalAlpha = blend * 0.94
      c.fillStyle = finished
      c.fillRect(x - width, y, width * 2, 824 - y)
      c.globalAlpha = 1
    }
    const sheen = c.createLinearGradient(x - width, 0, x + width, 0)
    for (const [at, color] of [
      [0, '#62310d83'],
      [0.1, '#fffeba36'],
      [0.27, '#ffdb7600'],
      [0.77, '#ffe57709'],
      [1, '#62310d86'],
    ] as const)
      sheen.addColorStop(at, color)
    c.fillStyle = sheen
    c.fillRect(x - width, y, width * 2, 840 - y)
    const contents = pot.parts.filter((i) => i !== 11 && i !== 13)
    if (mixing && !contents.length) contents.push(pot.parts[0])
    for (const [i, id] of contents.entries()) {
      const cy = bottom - 44 - i * 92
      if (!mixing && cy < y + 42) continue
      c.globalAlpha = id === 9 || id === 12 ? 1 : 1 - 0.76 * blend
      ingredient(
        frame,
        id,
        x + (i % 2 ? 51 : -47) + 68 * spin * (i % 2 ? 1 : -1),
        cy - (mixing ? 0 : spin * 68),
        129,
        0.25 + spin * 2.4,
      )
    }
    c.globalAlpha = 1
    if (pot.parts.includes(10) && (prepared || mixing)) {
      for (let i = 0; i < 3; i++) {
        const a = 2.1 * i + spin * 2.4 + t * 0.15
        sprite(c, art.tools, 4, x + 93 * Math.cos(a), y + 25 + Math.sin(a) * 20, 104, a * 0.45)
      }
    }
    for (let i = 0; i < 37; i++) {
      const h = (i * 0.58 + t * (0.06 + (i % 3) * 0.02)) % 1
      const py = y + 18 + (bottom - y - 20) * h
      const px = x + 142 * Math.sin(i * 42 + 0.014 * py + spin * 2.3)
      oval(c, px, py, 1.3 + (i % 5), 1.3 + (i % 5), '#fffee796')
    }
    if (ripples) {
      c.lineWidth = 4
      for (let i = 0; i < 3; i++) {
        const a = (t * 1.76 + i / 3) % 1
        c.strokeStyle = 'rgba(255,248,196,' + (1 - a) * 0.8 + ')'
        c.beginPath()
        c.ellipse(x, y, 133 * a, 18 * a + 2, 0, 0, tau)
        c.stroke()
      }
    }
    for (const dx of [-137, -113, 129]) {
      c.lineCap = 'round'
      c.lineWidth = dx === -113 ? 18 : 6
      c.strokeStyle = '#fffdf97a'
      c.beginPath()
      c.moveTo(x + dx * (1 + level * 0.001), y + 13)
      c.lineTo(x + dx, bottom - 14)
      c.stroke()
    }
  }
  c.restore()
  if (pot.moving) {
    c.save()
    c.lineCap = 'round'
    c.lineWidth = 28
    c.strokeStyle = main
    c.beginPath()
    c.moveTo(809, 104)
    c.bezierCurveTo(778, 112, 762, 145, 766 + 5 * Math.sin(7 * t), y)
    c.stroke()
    c.lineWidth = 7
    c.strokeStyle = '#fffde484'
    c.stroke()
    sprite(c, art.tools, 2, 932, 28, 342)
    c.restore()
  }
  if (!mixing && !prepared) {
    for (const [i, zone] of zones.entries()) {
      if (pot.choices[i] < 0) continue
      const a = liquidY(zone.end),
        b = liquidY(zone.start)
      c.fillStyle = pot.stage === i ? '#ffed7c86' : '#ffdf4839'
      c.fillRect(x - 181, a, 362, b - a)
      for (const y of [a, b]) {
        c.strokeStyle = '#815818'
        c.lineWidth = 10
        c.beginPath()
        c.moveTo(x - 187, y)
        c.lineTo(x + 187, y)
        c.stroke()
        c.strokeStyle = '#ffec65'
        c.lineWidth = 6
        c.stroke()
      }
      for (const dx of [-1, 1]) {
        c.save()
        c.translate(x + dx * 187, (a + b) * 0.5)
        c.scale(dx, 1)
        c.fillStyle = '#ffda2c'
        c.strokeStyle = '#89410b'
        c.lineWidth = 5
        c.beginPath()
        c.moveTo(0, 0)
        c.lineTo(51, -31)
        c.lineTo(51, 31)
        c.closePath()
        c.fill()
        c.stroke()
        c.restore()
      }
    }
  }
  if (pot.phase === 'stirring') {
    const turn = unit(elapsed / 0.53) * tau
    sprite(c, art.tools, 3, x + 43 + 41 * Math.sin(turn), 257, 500, 0.3 + 0.22 * Math.sin(turn))
  }
  if (pot.tasted) {
    if (pot.parts.includes(10)) sprite(c, art.tools, 5, 920, 193, 181, 0.21)
    sprite(c, art.tools, 6, 676, 183, 140, -0.58)
  }
}
