import { test, expect } from '@playwright/test'
import { open, state, tap, control, start } from './seeded.ts'
import { crops } from '../src/garden.ts'
import { foods, items } from '../src/data.ts'
import a from '../src/orchard.json' with { type: 'json' }

test('The seed book opens new rows, companions share a bonus, and fertilizer survives a reload', async ({
  page,
}) => {
  await open(page)
  await tap(page, 'garden')
  await expect(page.locator('#game')).toHaveAttribute('data-garden', 'ready')
  await tap(page, 'seedPage')
  await tap(page, 'seedPage')
  await expect(page.locator('.seedCheck')).toHaveCount(0)
  await expect(control(page, 'plantAll')).toBeDisabled()
  await tap(page, 'tab:2')
  await expect(page.locator('.seedCard')).toHaveCount(9)
  await expect(page.locator('.seedCard.marked')).toHaveCount(0)
  await expect(control(page, 'crop:5')).toBeDisabled()
  await tap(page, 'crop:0')
  await tap(page, 'plant:0')
  await tap(page, 'seedPage')
  await tap(page, 'crop:3')
  await expect(control(page, 'plant:1').locator('.boost')).toContainText('+4')
  await tap(page, 'plant:1')
  await tap(page, 'soilMode')
  await tap(page, 'fertilize:1')
  await expect(control(page, 'water:1')).toBeDisabled()
  await expect(control(page, 'water:1').locator('.boost')).toContainText('+8')
  await tap(page, 'soilMode')
  await tap(page, 'water:0')
  await expect(control(page, 'water:0').locator('.boost')).toContainText('+2')
  await tap(page, 'tab:4')
  await expect(page.locator('.fieldNote').nth(1)).toContainText('×16')
  await expect(page.locator('.fieldNote').nth(1)).toContainText(a.feed + ' +4')
  await page.clock.setFixedTime(start + 56000)
  await page.reload()
  await tap(page, 'garden')
  const before = await state(page)
  expect(before.orchard.compost).toBe(1)
  await tap(page, 'harvestAll')
  const s = await state(page)
  expect(s.bag[0]).toBe(before.bag[0] + 12)
  expect(s.bag[8]).toBeGreaterThanOrEqual(before.bag[8] + 16)
  expect(s.orchard.compost).toBe(2)
  expect(s.orchard.picked.slice(0, 4)).toEqual([1, 0, 0, 1])
  await expect(control(page, 'plant:0').locator('.lastCrop')).toContainText(crops[0].name)
  await expect(control(page, 'plant:1').locator('.lastCrop.rotate')).toContainText(crops[3].name)
  await expect(control(page, 'plant:1').locator('.boost')).toContainText('+2')
  await tap(page, 'tab:2')
  await expect(control(page, 'crop:4')).toBeEnabled()
  await tap(page, 'crop:4')
  await expect(control(page, 'crop:4')).toHaveAttribute('aria-pressed', 'true')
  await tap(page, 'plant:1')
  await expect(control(page, 'water:1').locator('.lastCrop')).toHaveCount(0)
  expect((await state(page)).plots[1]).toMatchObject({ crop: 4, last: 3 })
})

test('A river trap can supply a research shortage offline, with no crop credit or automatic bait purchase', async ({
  page,
}) => {
  await open(page, (s) => {
    s.bag[0] = 1
    s.bag[6] = 0
    s.bag[9] = 2
    s.coins = 1200
  })
  await tap(page, 'menu')
  await page.locator('#search').fill(foods[65].name)
  await tap(page, 'recipe:65')
  await expect(control(page, 'learn:65')).toBeDisabled()
  await tap(page, 'garden')
  await expect(page.locator('.bookPage3')).toBeVisible()
  await expect(control(page, 'setTrap:0')).toBeDisabled()
  await tap(page, 'setTrap:1')
  await expect(page.locator('.trapTime')).toHaveText('150秒')
  expect((await state(page)).bag[9]).toBe(0)
  await tap(page, 'close')
  await expect(control(page, 'learn:65')).toBeDisabled()
  await page.clock.setFixedTime(start + 151000)
  await page.reload()
  await expect(page.locator('[data-a="garden"] .dot')).toBeVisible()
  await tap(page, 'garden')
  await tap(page, 'collectTrap')
  const after = await state(page)
  expect(after.orchard.trap).toBeNull()
  expect(after.bag[6]).toBe(12)
  expect(after.coins).toBe(1200)
  expect(after.harvests).toBe(0)
  await expect(control(page, 'collectTrap')).toHaveCount(0)
  await tap(page, 'close')
  await tap(page, 'menu')
  await page.locator('#search').fill(foods[65].name)
  await tap(page, 'recipe:65')
  await expect(control(page, 'learn:65')).toBeEnabled()
})

test('Any unlocked seed can be selected for a full bed; the third row and the forecast fit on a small phone', async ({
  page,
}) => {
  await open(page, (s) => {
    s.harvests = 10
    s.day = 3
  })
  await page.setViewportSize({ width: 320, height: 568 })
  await tap(page, 'garden')
  for (const i of [5, 6, 7, 8]) {
    await tap(page, 'tab:2')
    const entry = page.locator('.seedList [data-a="crop:' + i + '"]')
    await expect(entry).toContainText(items[crops[i].item].name)
    await entry.tap()
    await tap(page, 'plant:' + (i - 5))
  }
  expect((await state(page)).plots.map((p) => p.crop)).toEqual([5, 6, 7, 8])
  await expect(page.locator('.gardenWeather')).toContainText(a.weather[2])
  await page.setViewportSize({ width: 568, height: 320 })
  await tap(page, 'tab:4')
  await expect(page.locator('.fieldNote')).toHaveCount(4)
  await tap(page, 'tab:0')
  await page.clock.setFixedTime(start + 166000)
  await tap(page, 'harvestAll')
  expect((await state(page)).orchard.picked.slice(-4)).toEqual([1, 1, 1, 1])
})
