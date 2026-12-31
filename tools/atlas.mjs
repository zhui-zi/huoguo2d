import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

const root = 'public/art/'
const out = '.generated'
const size = 2048,
  gutter = 3
const files = (await readdir(root)).filter((name) =>
  /^(chair|station|vessel|(?:sit|eat|actors|props|tables|ware)\d+)\.webp$/.test(name),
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
const previews = await Promise.all(
  Array.from(sheets, async ([name, width]) => {
    const buffer = await sharp(root + name + '.webp')
      .resize(width)
      .webp({ quality: 44, alphaQuality: 48, effort: 4 })
      .toBuffer()
    return [name, 'data:image/webp;base64,' + buffer.toString('base64')]
  }),
)
await writeFile(
  out + '/kitchen.ts',
  'export const previews:Record<string,string>=' + JSON.stringify(Object.fromEntries(previews)) + '\n',
)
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
  const input = await atlas
    .extract({ left: (f.tile % 8) * tile, top: Math.floor(f.tile / 8) * tile, width: tile, height: tile })
    .png()
    .toBuffer()
  sprites.push({ input, name: 'dish' + f.id, width: tile, height: tile })
}
const pages = []
// Load later city guests only after the corresponding region opens.
function chapter({ name }) {
  const m = /^(actors|eat|sit)(\d+)$/.exec(name)
  const guest = m ? Number(m[2]) - (m[1] === 'actors' ? 4 : 0) : 0
  return Math.max(0, Math.floor(guest / 12))
}
let page, rows
for (const sprite of sprites.sort(
  (a, b) => chapter(a) - chapter(b) || b.height - a.height || b.width - a.width,
)) {
  const pack = chapter(sprite)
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
await Promise.all(
  pages.map(async (p, i) => {
    const name = 'sheet' + i + '.webp'
    const webp = await sharp({
      create: { width: p.right, height: p.bottom, channels: 4, background: '#00000000' },
    })
      .composite(p.layers)
      .webp({ quality: 91, effort: 4, alphaQuality: 100 })
      .toBuffer()
    await writeFile(out + '/' + name, webp)
    code[i] = `import url${i} from './${name}'`
  }),
)
code.push('export const atlas: {url:string, pack:number, rects:Record<string,number[]>}[] = [')
pages.forEach((p, i) => code.push(`{url:url${i},pack:${p.pack},rects:${JSON.stringify(p.rects)}},`))
code.push(']')
await writeFile(out + '/atlas.ts', code.join('\n'))
console.log('Packed %d sprites into %d sheets', sprites.length, pages.length)
