import { clamp } from './data.ts'
import { crops } from './garden.ts'

// Each row describes the top and bottom soil edges of the left bed in artwork pixels.
const views = {
  wide: {
    width: 1672,
    height: 941,
    rows: [
      [333, 364, 797, 465, 282, 791],
      [518, 249, 791, 710, 145, 776],
    ],
    pot: [274, 219],
    river: [902, 194],
    cat: [282, 335],
  },
  square: {
    width: 1254,
    height: 1254,
    rows: [
      [354, 266, 591, 486, 196, 585],
      [543, 149, 587, 748, 56, 570],
    ],
    pot: [222, 209],
    river: [699, 206],
    cat: [200, 328],
  },
  tall: {
    width: 941,
    height: 1672,
    rows: [
      [490, 151, 437, 715, 73, 430],
      [797, 89, 431, 1086, 24, 420],
    ],
    pot: [145, 332],
    river: [517, 311],
    cat: [168, 446],
  },
}

export function gardenLayout(w: number, h: number) {
  const aspect = w / h
  const key = aspect < 0.7 ? 'tall' : aspect < 1.35 ? 'square' : 'wide'
  const view = views[key]
  const width = w * (key === 'wide' ? clamp(1.65 / aspect, 1, 1.1) : 1)
  const height =
    h *
    (key === 'wide'
      ? clamp(aspect / 1.88, 1, 1.19)
      : key === 'square'
        ? 1.09
        : clamp((h - 200) / (h * 0.66), 1, 1.08))
  const x = (w - width) / 2
  const y = key === 'wide' ? h - height : 0
  const px = (n: number) => x + (n * width) / view.width
  const py = (n: number) => y + (n * height) / view.height
  const point = ([a, b]: number[]) => ({ x: px(a), y: py(b) })
  const beds = view.rows.flatMap(([top, a, b, bottom, c, d]) =>
    [false, true].map((mirror) => {
      const left = px(mirror ? view.width - b : a)
      const right = px(mirror ? view.width - a : b)
      const nearLeft = px(mirror ? view.width - d : c)
      const nearRight = px(mirror ? view.width - c : d)
      const bed = { top: py(top), bottom: py(bottom), left, right, nearLeft, nearRight }
      return { ...bed, sites: crops.map((crop) => plantingSites(bed, crop.amount)) }
    }),
  )
  return {
    key,
    x,
    y,
    width,
    height,
    beds,
    pot: point(view.pot),
    river: point(view.river),
    cat: point(view.cat),
  }
}
export type GardenLayout = ReturnType<typeof gardenLayout>
export type Bed = GardenLayout['beds'][number]

type Soil = { top: number; bottom: number; left: number; right: number; nearLeft: number; nearRight: number }
export function bedPoint(bed: Soil, u: number, v: number) {
  const x1 = bed.left + (bed.nearLeft - bed.left) * v
  const x2 = bed.right + (bed.nearRight - bed.right) * v
  return { x: x1 + (x2 - x1) * u, y: bed.top + (bed.bottom - bed.top) * v }
}

// Reflow the same harvest into furrows that fit the camera angle.
function plantingSites(bed: Soil, count: number) {
  const width = bed.right - bed.left,
    height = bed.bottom - bed.top
  const rows = width / height < 1.7 ? 3 : 2
  const sites: { x: number; y: number; size: number }[] = []
  for (let row = 0; row < rows; row++) {
    const cols = Math.round(((row + 1) * count) / rows) - sites.length
    const v = ((row + 0.76) / rows) * 0.91
    for (let col = 0; col < cols; col++) {
      const n = sites.length + bed.left / (bed.right - bed.left)
      const u = (col + (row % 2 ? 0.44 : 0.56) + 0.068 * Math.sin(n * 11)) / cols
      const pos = bedPoint(bed, u, v + Math.cos(n * 8) * 0.033)
      const size = Math.min(width / cols, (height * 1.53) / rows) * (0.93 + v * 0.2 + 0.075 * Math.cos(n * 4))
      sites.push({ ...pos, size })
    }
  }
  return sites
}
