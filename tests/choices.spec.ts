import { expect, test, type Page } from '@playwright/test'
import { foods, guestTaste } from '../src/data.ts'
import { Game } from '../src/game.ts'
import { mealPageSize } from '../src/mealChoices.ts'
import { open, state, control, tap } from './seeded.ts'

const shown = (page: Page) =>
  page
    .locator('.choiceDish')
    .evaluateAll((nodes) => nodes.map((el) => Number(el.getAttribute('data-a')!.split(':')[1])))

async function fullMenu(page: Page) {
  await open(page, (s) => {
    s.menu = foods.map((f) => f.id)
    s.coins = 20000
    s.bag.fill(100)
    s.pace = 0
    s.tables[0].wanted = 6
    s.totals.served = s.localServed = 82
    s.queue = [1]
  })
}

test('The next table sees a different diner and their preferred broth first even on a starter menu', async ({
  page,
}) => {
  await open(page, (s) => {
    s.totals.served = s.localServed = 4
    s.recentOrders = [[32, 128, 256]]
    const game = new Game(s)
    s.tables[0].order = [0, 160, 320]
    s.tables[0].phase = 5
    game.checkout(0)
    game.act(0)
    s.spawn = 0
    s.next = 5
  })
  await tap(page, 'seat')
  const saved = await state(page)
  expect(saved.tables[0].guest).not.toBe(saved.review!.guest)
  await tap(page, 'table:0')
  expect(foods[(await shown(page))[0]].taste).toBe(guestTaste[saved.tables[0].guest])
  await expect(page.locator('.rotateDishes')).toHaveCount(0)
})

test('Rotating a full menu is free, retains the tray and stays local to one table and course', async ({
  page,
}) => {
  await fullMenu(page)
  await tap(page, 'seat')
  await tap(page, 'table:0')
  const soup = await shown(page)
  await tap(page, 'dish:' + soup[0])
  const first = await shown(page)
  expect(first).toHaveLength(mealPageSize)
  await expect(page.locator('.choiceDish.match')).toHaveCount(12)
  expect(first.slice(0, 5).every((id) => foods[id].taste === guestTaste[0])).toBe(true)
  await tap(page, 'dish:' + first[0])
  expect(await shown(page)).toEqual(first)
  const before = await state(page)
  await tap(page, 'rotateDishes:1')
  const second = await shown(page)
  await expect(page.locator('.choiceDish.match')).toHaveCount(12)
  expect(second.slice(0, 5).every((id) => foods[id].taste === guestTaste[0])).toBe(true)
  expect(second.every((id) => !first.includes(id))).toBe(true)
  await expect(page.locator('.trayDish')).toHaveCount(2)
  expect(await state(page)).toEqual(before)
  await tap(page, 'course:0')
  expect(await shown(page)).toEqual(soup)
  for (const type of [2, 3]) {
    await tap(page, 'course:' + type)
    const group = await shown(page)
    await tap(page, 'rotateDishes:' + type)
    expect((await shown(page)).every((id) => !group.includes(id) && foods[id].type === type)).toBe(true)
  }
  await tap(page, 'course:1')
  expect(await shown(page)).toEqual(second)
  await tap(page, 'page:1')
  expect((await shown(page)).every((id) => !second.includes(id))).toBe(true)
  await tap(page, 'page:-1')
  expect(await shown(page)).toEqual(second)
  await tap(page, 'close')
  await tap(page, 'table:1')
  await tap(page, 'course:1')
  expect(await shown(page)).not.toEqual(first)
  await tap(page, 'close')
  await tap(page, 'table:0')
  expect(await shown(page)).toEqual(second)
  await expect(page.locator('.trayDish')).toHaveCount(2)
  await page.locator('.trayDish').last().tap()
  expect((await state(page)).tables[0].order).toEqual([soup[0]])
})

test('A narrow order panel retains search and filters when changing batches', async ({ page }) => {
  await fullMenu(page)
  await page.setViewportSize({ width: 320, height: 568 })
  await tap(page, 'table:0')
  await tap(page, 'course:1')
  const button = control(page, 'rotateDishes:1')
  await expect(button).toBeInViewport({ ratio: 1 })
  expect(await page.locator('.mealFilters').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  const id = (await shown(page))[0],
    f = foods[id]
  await page.locator('#group').selectOption(String(f.group))
  const filtered = await shown(page)
  await tap(page, 'rotateDishes:1')
  expect(await shown(page)).not.toEqual(filtered)
  expect((await shown(page)).every((id) => foods[id].group === f.group)).toBe(true)
  await page.locator('#taste').selectOption(String(f.taste))
  expect((await shown(page)).every((id) => foods[id].taste === f.taste)).toBe(true)
  await page.locator('#search').fill(f.name)
  expect(await shown(page)).toEqual([id])
  await expect(button).toBeDisabled()
  await tap(page, 'dish:' + id)
  await expect(page.locator('.choiceDish.selected')).toHaveCount(1)
  await expect(page.locator('#search')).toHaveValue(f.name)
  await expect(page.locator('#group')).toHaveValue(String(f.group))
  await expect(page.locator('#taste')).toHaveValue(String(f.taste))
})

test('Swapping a delivery dish can show another batch without rerolling the commission', async ({ page }) => {
  await fullMenu(page)
  await tap(page, 'job')
  await tap(page, 'swapJob:1')
  const before = await state(page)
  const first = await shown(page)
  await tap(page, 'rotateDishes:1')
  const second = await shown(page)
  expect(second).not.toEqual(first)
  expect(await state(page)).toEqual(before)
  await tap(page, 'choose:' + second[0])
  await expect(control(page, 'swapJob:1')).toContainText(foods[second[0]].name)
  await tap(page, 'swapJob:1')
  expect(await shown(page)).toEqual(second)
  await expect(page.locator('.choiceDish.selected')).toHaveCount(1)
})
