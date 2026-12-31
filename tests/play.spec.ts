import { fillOrder } from '../src/orders.ts'
import { B } from '../src/chain.ts'
import { foods } from '../src/data.ts'
import { test, expect, type Page } from '@playwright/test'
import { Game } from '../src/game.ts'
import { cookQueue } from './cook.ts'
const key = 'cat-alley:restaurant'
const action = (page: Page, id: string) => page.locator('[data-a="' + id + '"]').last()
const tap = async (page: Page, id: string) => action(page, id).tap({ timeout: 6000 })
const state = async (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key)
const errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url() + ' ' + r.status())
  })
})
test.afterEach(() => expect(errors).toEqual([]))
async function open(page: Page, width: number, height: number, served = 0) {
  await page.setViewportSize({ width, height })
  if (served) {
    const game = new Game()
    const s = game.s
    s.coins = 20000
    s.totals.served = served
    s.localServed = served
    s.queue = [1]
    s.menu = foods.filter((f) => f.starter).map((f) => f.id)
    s.day = 1 + Math.floor(served / 12)
    s.patrons.fill(3)
    await page.addInitScript(
      ({ s, key }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(s))
      },
      { s, key },
    )
  }
  await page.goto('/')
  await expect(page.locator('nav')).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
}
for (const [width, height] of [
  [390, 844],
  [844, 390],
  [1366, 768],
  [320, 568],
  [768, 1024],
]) {
  test('Panels and whole restaurant at ' + width, async ({ page }) => {
    await open(page, width, height)
    for (const k of ['menu', 'decorate', 'bag', 'accounts', 'settings', 'road', 'cat']) {
      await tap(page, k)
      await expect(page.locator('.body')).toBeVisible()
      expect(await page.locator('.body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(3)
      await tap(page, 'close')
    }
    await tap(page, 'table:0')
    await expect(page.locator('.trayDish')).toHaveCount(0)
    await expect(action(page, 'start:0')).toBeDisabled()
    await tap(page, 'dish:32')
    await tap(page, 'dish:128')
    await expect(action(page, 'start:0')).toBeDisabled()
    await tap(page, 'dish:256')
    await expect(page.locator('.trayDish')).toHaveCount(3)
    await tap(page, 'start:0')
    await page.locator('.heatAction.sweet').tap({ timeout: 5000 })
    expect((await state(page)).tables[0].phase).toBe(3)
    await tap(page, 'table:0')
    await page.setViewportSize({ width: height, height: width })
    await tap(page, 'speed')
    await tap(page, 'speed')
    await expect(page.locator('.tableTarget').first().locator('.phase5')).toBeVisible({ timeout: 15000 })
    await tap(page, 'table:0')
    await tap(page, 'table:0')
    const s = await state(page)
    expect(s.totals.served).toBe(1)
    expect(s.tables[0].phase).toBe(0)
    await tap(page, 'seat')
    expect((await state(page)).tables[0].guest).toBe(1)
    await tap(page, 'tale:0')
    await tap(page, 'answer:0')
    await expect(page.locator('blockquote')).toBeVisible()
    await page.reload()
    await expect(page.locator('nav')).toBeVisible()
    expect((await state(page)).choices[0]).toBe(0)
  })
}
test('Study new recipes, manage service, harvest and change tables', async ({ page }) => {
  test.setTimeout(140000)
  await open(page, 390, 844, 120)
  await tap(page, 'menu')
  await tap(page, 'learn10')
  await cookQueue(page, [1, 2, 3, 4, 5, 6, 33, 34])
  expect((await state(page)).menu).toHaveLength(28)
  expect((await state(page)).bag[2]).toBe(0)
  await page.locator('#search').fill('牛油')
  await expect(page.locator('.foodcard').first()).toContainText('牛油')
  await tap(page, 'recipe:0')
  await tap(page, 'feature:0')
  await tap(page, 'toMenu')
  await tap(page, 'close')
  await tap(page, 'garden')
  await tap(page, 'plantAll')
  await tap(page, 'water:0')
  await tap(page, 'close')
  expect((await state(page)).plots[0].watered).toBe(true)
  await tap(page, 'crew')
  for (const i of [0, 1, 2, 3]) await tap(page, 'hire:' + i)
  await tap(page, 'train:1')
  await tap(page, 'close')
  await tap(page, 'decorate')
  await tap(page, 'tab:1')
  await tap(page, 'purchase:2')
  await tap(page, 'expand')
  for (let i = 0; i < 3; i++) {
    await tap(page, 'decorate')
    await tap(page, 'expand')
  }
  const s = await state(page)
  expect(s.crew[1].level).toBe(2)
  expect(s.tables).toHaveLength(6)
  expect(s.tables[1].style).toBe(2)
  await tap(page, 'bag')
  await tap(page, 'slot:0')
  await tap(page, 'slot:2')
  await tap(page, 'gift')
  await tap(page, 'close')
  expect((await state(page)).slots[0]).toBe(2)
  await tap(page, 'cat')
  await tap(page, 'explore')
  await tap(page, 'close')
  expect((await state(page)).catUntil).toBeGreaterThan(0)
  await tap(page, 'job')
  await expect(page.locator('.pick')).toHaveCount(4)
  await tap(page, 'close')
  await tap(page, 'seat')
  await tap(page, 'speed')
  await tap(page, 'speed')
  await expect.poll(async () => (await state(page)).totals.served, { timeout: 18000 }).toBeGreaterThan(120)
})
test('Automatically arrange furniture, import saves and reject malformed saves', async ({ page }) => {
  await open(page, 1280, 720, 24)
  await tap(page, 'decorate')
  await tap(page, 'purchase:3')
  await tap(page, 'purchase:5')
  await expect(page.locator('[data-prop]')).toHaveCount(0)
  await tap(page, 'purchase:7')
  expect((await state(page)).props.map((p: { id: number }) => p.id)).toEqual([7, 5])
  await tap(page, 'pairs')
  await tap(page, 'pair:0')
  await tap(page, 'decorate')
  await tap(page, 'close')
  const s = await state(page)
  expect(s.props).toEqual([{ id: 3 }, { id: 5 }])
  await tap(page, 'settings')
  await tap(page, 'tab:2')
  const download = page.waitForEvent('download')
  await tap(page, 'export')
  const path = await (await download).path()
  await page
    .locator('#import')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.locator('#toast')).toContainText('导入失败')
  await page.locator('#import').setInputFiles(path!)
  await tap(page, 'confirm')
  expect((await state(page)).props).toEqual(s.props)
})

test('Build a signature sauce, change one order, refill and collect the recipe', async ({ page }) => {
  await open(page, 390, 844, 36)
  await tap(page, 'counter')
  for (const i of [0, 1, 2]) await tap(page, 'spice:' + i)
  await tap(page, 'saveDip')
  expect((await state(page)).counter.signature).toEqual([0, 1, 2])
  await tap(page, 'table:0')
  await tap(page, 'dish:32')
  await tap(page, 'dish:128')
  await tap(page, 'dish:256')
  await tap(page, 'mixTable:0')
  await tap(page, 'tab:1')
  await tap(page, 'blend:1')
  await tap(page, 'saveDip')
  await expect(page.locator('.dipRow')).toContainText('+16')
  await tap(page, 'start:0')
  await page.locator('.heatAction.sweet').tap({ timeout: 5000 })
  const cooked = await state(page)
  expect(cooked.counter.signature).toEqual([0, 1, 2])
  expect(cooked.tables[0].dip).toEqual([0, 3, 5])
  expect(cooked.counter.stock.slice(0, 4)).toEqual([11, 12, 12, 11])
  await tap(page, 'table:0')
  await tap(page, 'speed')
  await tap(page, 'speed')
  await expect(page.locator('.tableTarget').first().locator('.phase5')).toBeVisible({ timeout: 15000 })
  await tap(page, 'table:0')
  const paid = await state(page)
  expect(paid.counter.found).toEqual([1])
  expect(paid.counter.earnings).toBe(16)
  await tap(page, 'crew')
  await tap(page, 'hire:0')
  await tap(page, 'train:0')
  await tap(page, 'close')
  await tap(page, 'counter')
  await tap(page, 'tab:2')
  await tap(page, 'autoRefill')
  await tap(page, 'refill:0')
  await tap(page, 'close')
  await page.reload()
  await expect(page.locator('nav')).toBeVisible()
  expect((await state(page)).counter.stock[0]).toBe(21)
  expect((await state(page)).counter.auto).toBe(true)
})
test('Set a combo, open the second city, switch themes and recover pending orders', async ({ page }) => {
  await open(page, 390, 844, 72)
  await tap(page, 'menu')
  await tap(page, 'combo')
  await tap(page, 'setCombo:0')
  expect((await state(page)).featured.filter((v: number) => v >= 0)).toHaveLength(3)
  await tap(page, 'decorate')
  await tap(page, 'expand')
  await tap(page, 'decorate')
  await tap(page, 'tab:2')
  await tap(page, 'theme:2')
  await tap(page, 'chain')
  await tap(page, 'tab:2')
  await expect(page.locator('.destination')).toHaveCount(B.cities.length)
  await tap(page, 'tab:0')
  await tap(page, 'openStore')
  let s = await state(page)
  expect(s.here).toBe(1)
  expect(s.remote[0].tables[0].phase).toBe(1)
  const city = s.remote[0].tables[0].order
  expect(s.tables).toHaveLength(2)
  await tap(page, 'decorate')
  await tap(page, 'tab:2')
  await expect(action(page, 'theme:2')).toBeDisabled()
  await tap(page, 'close')
  await tap(page, 'seat')
  await tap(page, 'chain')
  await tap(page, 'tab:1')
  await tap(page, 'visit:0')
  s = await state(page)
  expect(s.theme).toBe(2)
  expect(s.tables[0].order).toEqual(city)
  expect(s.remote[0].tables).toHaveLength(2)
  await page.reload()
  await expect(page.locator('nav')).toBeVisible()
  await tap(page, 'chain')
  await tap(page, 'tab:1')
  await tap(page, 'visit:1')
  expect((await state(page)).tables[0].guest).toBe(1)
})
test('Reach all six tables in Z order on a short phone with a fixed toolbar', async ({ page }) => {
  const g = new Game(),
    s = g.s
  s.coins = 10000
  s.totals.served = 98
  s.localServed = 98
  for (let i = 0; i < 4; i++) g.expand()
  g.seat(1, 1)
  g.seat(2, 3)
  g.seat(3, 4)
  g.seat(4, 6)
  g.seat(5, 7)
  fillOrder(s, s.tables[5])
  s.tables[5].phase = 5
  await page.addInitScript(({ s, key }) => localStorage.setItem(key, JSON.stringify(s)), { s, key })
  await open(page, 320, 568)
  const points = await page
    .locator('.tableTarget')
    .evaluateAll((items) => items.map((el) => el.getBoundingClientRect().toJSON()))
  for (const i of [0, 2, 4]) {
    expect(points[i + 1].x).toBeGreaterThan(points[i].x + 90)
    expect(points[i].width).toBeGreaterThan(108)
    expect(points[i + 1].y - points[i].y).toBeGreaterThan(55)
    expect(points[i + 1].y - points[i].y).toBeLessThan(100)
    if (i) expect(points[i].y - points[i - 1].y).toBeGreaterThan(130)
  }
  await expect(page.locator('.jump.below')).toBeVisible()
  const top = await page.locator('nav').boundingBox()
  expect(
    await page
      .locator('.tableTarget .act')
      .nth(1)
      .evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.act') === el
      }),
  ).toBe(true)
  await page.locator('.jump.below').tap()
  await expect.poll(() => page.locator('#view').evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  await page.locator('#view').evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(page.locator('.jump.below')).toHaveCount(0)
  expect((await page.locator('nav').boundingBox())?.y).toBe(top?.y)
  await tap(page, 'table:5')
  expect((await state(page)).tables[5].phase).toBe(6)
  await page.locator('.jump.above').tap()
  await expect.poll(() => page.locator('#view').evaluate((el) => el.scrollTop)).toBeLessThan(30)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect.poll(() => page.locator('#view').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
  await tap(page, 'table:5')
  expect((await state(page)).tables[5].phase).toBe(0)
})
test('Toggle sound, pause and use the real-time garden without advancing service', async ({ page }) => {
  await open(page, 844, 390, 18)
  await tap(page, 'seat')
  await tap(page, 'pause')
  await tap(page, 'settings')
  await tap(page, 'sound')
  await tap(page, 'music')
  await tap(page, 'pace:2')
  await tap(page, 'close')
  const before = await state(page)
  expect(before.pace).toBe(2)
  expect(before.sound).toBe(false)
  expect(before.music).toBe(false)
  await tap(page, 'garden')
  await tap(page, 'plantAll')
  await tap(page, 'water:1')
  await tap(page, 'close')
  await tap(page, 'pause')
  const after = await state(page)
  expect(after.tables[1].remaining).toBe(before.tables[1].remaining)
  expect(after.plots[1].watered).toBe(true)
})

test('Crop timers retain the panel and controls until the first harvest', async ({ page }) => {
  await open(page, 390, 844, 10)
  await tap(page, 'garden')
  await tap(page, 'plantAll')
  await tap(page, 'water:0')
  await page.waitForTimeout(500)
  const controls = await page.evaluateHandle(() => {
    const state = {
      restarts: 0,
      panel: document.querySelector('.panel'),
      plot: document.querySelector('.plot'),
      button: document.querySelector('.plot button'),
    }
    document.getElementById('modal')!.addEventListener('animationstart', (e) => {
      if ((e.target as HTMLElement).classList.contains('panel')) state.restarts++
    })
    return state
  })
  await expect(action(page, 'harvest:0')).toBeVisible({ timeout: 27000 })
  expect(
    await controls.evaluate((s) => [
      s.panel === document.querySelector('.panel'),
      s.plot === document.querySelector('.plot'),
      s.button === document.querySelector('.plot button'),
      s.restarts,
    ]),
  ).toEqual([true, true, true, 0])
  await tap(page, 'harvest:0')
  expect((await state(page)).harvests).toBe(1)
})

test('A regional story tracks a nine-item order and preserves its ending after reload', async ({ page }) => {
  const { quests } = await import('../src/quests.ts')
  const id = B.cities.length - 1
  const s = new Game().s
  s.totals.served = 1600
  s.localServed = 176
  s.patrons[id] = 5
  s.arcs[id].seen = true
  s.locations[0].cityId = id
  s.tables[0].guest = B.cities[id].guest
  s.menu = foods.map((f) => f.id)
  s.tables[0].wanted = 6
  await page.addInitScript(
    ({ s, key }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(s))
    },
    { s, key },
  )
  await open(page, 320, 568)
  await tap(page, 'chapter:' + id)
  await expect(page.locator('.episode')).toBeVisible()
  await tap(page, 'arcChoice:0')
  await tap(page, 'questGo:' + id)
  await expect(page.locator('.trayDish')).toHaveCount(0)
  const goal = quests[id].steps[0][0].goal
  await tap(page, 'dish:' + goal)
  for (const type of [0, 1, 2, 3]) {
    await tap(page, 'course:' + type)
    const count = type === 1 ? 5 : 1
    for (let j = 0; j < count; j++) await page.locator('.choiceDish:not(.selected)').first().tap()
  }
  await expect(page.locator('.trayDish')).toHaveCount(9)
  expect((await state(page)).tables[0].order).toContain(goal)
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(action(page, 'start:0')).toBeInViewport()
    expect(await page.locator('.body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(3)
  }
  await tap(page, 'start:0')
  await tap(page, 'skipHeat:0')
  await tap(page, 'table:0')
  await tap(page, 'speed')
  await tap(page, 'speed')
  await expect(page.locator('.phase5')).toBeVisible({ timeout: 15000 })
  await tap(page, 'table:0')
  await tap(page, 'chapter:' + id)
  const closing = page.locator('.ending p')
  await expect(closing).toBeVisible()
  const end = await closing.textContent()
  await tap(page, 'finishArc')
  expect((await state(page)).arcs[id].answers).toEqual([0])
  await page.reload()
  await tap(page, 'chapter:' + id)
  await tap(page, 'reviewStep:0')
  await expect(closing).toHaveText(end!)
})
