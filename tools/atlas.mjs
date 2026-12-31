import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

const root = 'public/art/'
const out = '.generated'
const size = 2048,
  gutter = 3
const files = (await readdir(root)).filter((name) =>
  /^(chair|station|vessel|icons[789]|tables[023568]|(?:sit|eat|actors|props|ware)\d+)\.webp$/.test(name),
)
const sprites = await Promise.all(
  files.sort().map(async (name) => {
    const input = root + name
    const { width, height } = await sharp(input).metadata()
    if (Math.max(width, height) > size - gutter * 2) throw new Error('Sprite too large: ' + name)
    return { input, name: name.slice(0, -5), width, height }
  }),
)
await mkdir(out, { recursive: true })
const foods = JSON.parse(await readFile('src/catalog.json', 'utf8'))
const groups = JSON.parse(await readFile('src/groups.json', 'utf8'))
async function images(name, keys, prefix = '') {
  await writeFile(
    out + '/' + name + '.ts',
    [
      ...keys.map((key) => `import ${key} from './${prefix}${key}.webp?no-inline'`),
      'export const ' + name + ': Record<string,string> = {' + keys.join(',') + '}',
    ].join('\n'),
  )
}

const rooms = ['littleTall', 'littleWide', 'room', 'portrait', 'room1', 'portrait1', 'room2', 'portrait2']
await Promise.all(
  rooms.map((name) =>
    sharp(root + name + '.webp')
      .resize(960, 960, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(out + '/' + name + '.webp'),
  ),
)
await images('rooms', rooms)
const garden = {
  tall: 960,
  wide: 960,
  square: 864,
  field: 432,
  orchard: 432,
  crops: 432,
  tools: 288,
  basket: 288,
}
await Promise.all(
  Object.entries(garden).map(([name, size]) =>
    sharp(root + 'garden/' + name + '.webp')
      .resize(size, size, { fit: 'inside' })
      .webp({ quality: 78, alphaQuality: 85 })
      .toFile(out + '/garden-' + name + '.webp'),
  ),
)
await images('garden', Object.keys(garden), 'garden-')

const small = (await readdir(root)).filter((name) => /^(actors|icons)\d+\.webp$/.test(name))
await Promise.all(
  small.map((name) => {
    const size = name.startsWith('icons') ? 96 : 128
    return sharp(root + name)
      .resize(size, size, { fit: 'inside' })
      .webp({ quality: 82 })
      .toFile(out + '/small-' + name)
  }),
)
await images(
  'thumbnails',
  small.map((name) => name.slice(0, -5)),
  'small-',
)

// Repack each visitor's poses together, keeping the original cell resolution.
const looks = []
for (const [name, cols, count, poses] of [
  ['wardrobe', 8, 16, 3],
  ['companions', 6, 12, 2],
]) {
  const sheet = sharp(root + name + '.webp')
  const { width, height } = await sheet.metadata()
  const w = width / cols,
    h = height / ((poses * count) / cols)
  for (let id = 0; id < count; id++) {
    const key = name + id
    looks.push(key)
    const layers = await Promise.all(
      Array.from({ length: poses }, async (_, pose) => {
        const i = pose * count + id
        const input = await sheet
          .clone()
          .extract({ left: (i % cols) * w, top: Math.floor(i / cols) * h, width: w, height: h })
          .png()
          .toBuffer()
        return { input, top: 0, left: pose * w }
      }),
    )
    await sharp({ create: { width: w * poses, height: h, channels: 4, background: '#00000000' } })
      .composite(layers)
      .webp({ quality: 86, alphaQuality: 95 })
      .toFile(out + '/' + key + '.webp')
  }
}
await images('looks', looks)

// Ship small, grid-aligned stand-ins so a trial can start before the large sheets arrive.
const previewWidths = {
  board: 336,
  stove: 336,
  drinks: 336,
  dimsum: 336,
  griddle: 336,
  food: 288,
  tools: 240,
  cuts: 312,
  garnish: 192,
  fry: 176,
  sear: 176,
  coal: 176,
  roast: 176,
}
const sheets = new Map(Object.entries(previewWidths).map(([name, width]) => ['kitchen/' + name, width]))
for (const f of foods) {
  const group = groups[f.group]
  if (group.type === 2 && group.ingredient !== 1) sheets.set('food' + f.atlas, 192)
}
// Keep a smaller fallback in the app even if the menu preview bundle is offline.
async function previewBundle(file, scale, quality) {
  const previews = await Promise.all(
    Array.from(sheets, async ([name, width]) => {
      const buffer = await sharp(root + name + '.webp')
        .resize(width * scale)
        .webp({ quality, alphaQuality: 48, effort: 4 })
        .toBuffer()
      return [name, 'data:image/webp;base64,' + buffer.toString('base64')]
    }),
  )
  await writeFile(
    out + '/' + file + '.ts',
    'export const previews:Record<string,string>=' + JSON.stringify(Object.fromEntries(previews)) + '\n',
  )
}
await previewBundle('kitchen', 1, 44)
await previewBundle('fallback', 0.5, 32)
// Mixed recommendations use four-icon strips instead of downloading up to eighteen full sheets.
const strips = new Set(foods.map((f) => f.atlas * 8 + Math.floor(f.tile / 4)))
const iconImports = []
for (const atlas of new Set(foods.map((f) => f.atlas))) {
  const pixels = await sharp(root + 'food' + atlas + '.webp')
    .resize(576)
    .ensureAlpha()
    .raw()
    .toBuffer()
  await Promise.all(
    Array.from({ length: 8 }, async (_, cell) => {
      const id = atlas * 8 + cell
      if (!strips.has(id)) return
      await sharp(pixels, { raw: { width: 576, height: 288, channels: 4 } })
        .extract({ left: (cell % 2) * 288, top: Math.floor(cell / 2) * 72, width: 288, height: 72 })
        .webp({ quality: 78, alphaQuality: 88 })
        .toFile(out + '/meals' + id + '.webp')
    }),
  )
}
for (const id of strips) iconImports.push(`import m${id} from './meals${id}.webp?no-inline'`)
iconImports.push(
  'export const mealIcons: Record<number,string> = {' +
    [...strips].map((id) => id + ':m' + id).join(',') +
    '}',
)
await writeFile(out + '/meals.ts', iconImports.join('\n'))
for (const f of foods.filter((f) => f.starter)) {
  const atlas = sharp(root + 'food' + f.atlas + '.webp')
  const { width } = await atlas.metadata()
  const tile = width / 8
  const pixels = groups[f.group].type === 0 ? tile : 80
  const input = await atlas
    .extract({ left: (f.tile % 8) * tile, top: Math.floor(f.tile / 8) * tile, width: tile, height: tile })
    .resize(pixels)
    .png()
    .toBuffer()
  sprites.push({ input, name: 'dish' + f.id, width: pixels, height: pixels })
}
const spices = await sharp(root + 'spices.webp')
  .resize(288, 192)
  .png()
  .toBuffer()
sprites.push({ input: spices, name: 'spices', width: 288, height: 192 })
const pages = []
// Keep the opening room independent of unlocked furniture, staff and later guests.
function group({ name }) {
  if (name === 'station' || name === 'spices') return 'station'
  const [, kind, n] = /^(\D+)(\d+)$/.exec(name) ?? []
  const id = Number(n)
  if (kind === 'dish' || name === 'vessel' || name === 'tables2' || name === 'ware0') return 'service'
  if (kind === 'props') return 'decor' + Math.floor(id / 4)
  if (kind === 'tables' && id >= 3) return 'tables' + Math.floor(id / 3)
  if (kind === 'actors' && id < 4) return 'staff'
  if (kind === 'actors' || kind === 'eat' || kind === 'sit') {
    const guest = kind === 'actors' ? id - 4 : id
    if (guest > 0) return 'guest' + guest
  }
  return 'opening'
}
let page, rows
for (const sprite of sprites.sort(
  (a, b) => group(a).localeCompare(group(b)) || b.height - a.height || b.width - a.width,
)) {
  const pack = group(sprite)
  if (page && pack !== page.pack) {
    page = undefined
    rows = []
  }
  const { width, height, name, input } = sprite
  let row = rows?.find((r) => r.next + width + gutter <= size && r.height >= height)
  if (!row) {
    if (!page || page.bottom + height + gutter > size) {
      page = { pack, rects: {}, layers: [], bottom: gutter, right: gutter }
      pages.push(page)
      rows = []
    }
    row = { top: page.bottom, next: gutter, height }
    rows.push(row)
    page.bottom += height + gutter
  }
  const left = row.next,
    top = row.top
  page.layers.push({ input, left, top })
  page.rects[name] = [left, top, width, height]
  row.next += width + gutter
  page.right = Math.max(page.right, row.next)
}
const code = []
if (pages.filter((p) => p.pack === 'opening').length !== 1)
  throw new Error('Opening sprites must fit one sheet')
await Promise.all(
  pages.map(async (p, i) => {
    const name = p.pack === 'opening' ? 'opening.webp' : 'sheet' + i + '.webp'
    const webp = await sharp({
      create: { width: p.right, height: p.bottom, channels: 4, background: '#00000000' },
    })
      .composite(p.layers)
      .webp({ quality: 84, effort: 4, alphaQuality: 94 })
      .toBuffer()
    await writeFile(out + '/' + name, webp)
    code[i] = `import url${i} from './${name}'`
  }),
)
code.push('export const atlas: {url:string, rects:Record<string,number[]>}[] = [')
pages.forEach((p, i) => code.push(`{url:url${i},rects:${JSON.stringify(p.rects)}},`))
code.push(']')
await writeFile(out + '/atlas.ts', code.join('\n'))
console.log('Packed %d sprites into %d sheets', sprites.length, pages.length)
