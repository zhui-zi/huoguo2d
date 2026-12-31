import { test, expect, type Page } from '@playwright/test'
import { foods, items, unitCosts } from '../src/data.ts'
import { insight } from '../src/research.ts'
import type { State } from '../src/game.ts'
import { open, control, state, tap, start } from './seeded.ts'
import { cookPot, cookQueue } from './cook.ts'

async function menu(page: Page, setup?: (s: State) => void) {
  await open(page, (s) => {
    s.coins = 20000
    s.menu = foods.filter((f) => f.starter).map((f) => f.id)
    s.localServed = s.totals.served = 120
    s.autoBuy = true
    setup?.(s)
  })
  await tap(page, 'menu')
}

async function choose(page: Page, id: number) {
  await page.locator('#search').fill(foods[id].name)
  await page.locator('.foodcard[data-a="recipe:' + id + '"]').tap()
}

test('Preview lists the filtered queue across pages and charges base totals plus each chosen side', async ({
  page,
}) => {
  test.setTimeout(140000)
  await menu(page)
  const before = await state(page)
  const preview = page.locator('.researchBatch')
  await expect(control(page, 'learn10')).toContainText('×8')
  await expect(preview.locator('.batchCosts span b')).toHaveText(['384', '16', '8', '12', '4'])
  await expect(preview).toContainText(items[8].name)
  await expect(preview).toContainText(items[12].name)
  const ids = [1, 2, 3, 4, 5, 6, 33, 34]
  await page.locator('.batchChoices summary').tap()
  await expect(page.locator('.batchChoices button')).toHaveText(ids.map((id) => foods[id].name))
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1366, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const overflow = await page.locator('.panel .body').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow).toBeLessThan(3)
  }
  await page.locator('.batchChoices [data-a="recipe:33"]').tap()
  await expect(page.locator('.trialPanel h2')).toHaveText(foods[33].name)
  await tap(page, 'toMenu')
  await tap(page, 'learn10')
  expect((await state(page)).menu).toEqual(before.menu)
  await cookQueue(page, ids)
  const saved = await state(page)
  expect(saved.menu).toEqual([...before.menu, ...ids])
  expect(saved.coins).toBe(before.coins - 384)
  expect(saved.bag[2]).toBe(0)
  expect(saved.bag[8]).toBe(before.bag[8] - 12)
  expect(saved.bag[12]).toBe(before.bag[12] - 4)
  expect(saved.notebook.map((n) => n.id)).toEqual(ids)
  expect(saved.bag[1]).toBe(before.bag[1] - 4)
  expect(saved.bag[6]).toBe(before.bag[6] - 4)
  expect(insight(saved)).toBe(insight(before) - 16)
  await expect(control(page, 'learn10')).toHaveCount(0)
  await page.reload()
  await tap(page, 'menu')
  await expect(page.locator('.researchFunds')).toContainText('224')
  expect((await state(page)).menu).toEqual(saved.menu)
})

test('Market detour preserves the recipe, shows shortages and never buys missing stock implicitly', async ({
  page,
}) => {
  await menu(page, (s) => {
    s.bag[8] = 1
    s.bag[2] = 0
  })
  await page.setViewportSize({ width: 320, height: 568 })
  await choose(page, 1)
  const before = await state(page)
  await expect(control(page, 'learn:1')).toBeDisabled()
  await expect(page.locator('.trial .lacking td:last-child')).toHaveText(['1', '1'])
  await tap(page, 'bag:1')
  await expect(page.locator('.trialProgress > span')).toHaveText(['1/2', '0/1'])
  await expect(page.locator('.goods b').first()).toHaveText(items[8].name)
  await expect(page.locator('.goods b').nth(1)).toHaveText(items[2].name)
  expect((await state(page)).coins).toBe(before.coins)
  await tap(page, 'buy:8')
  await tap(page, 'buy:2')
  await expect(page.locator('.trialProgress > span')).toHaveText(['2/2', '1/1'])
  await tap(page, 'close')
  await expect(control(page, 'learn:1')).toBeEnabled()
  await expect(page.locator('.trial .lacking')).toHaveCount(0)
  await tap(page, 'learn:1')
  await cookPot(page, 1)
  await tap(page, 'leavePot')
  await expect(page.locator('.recordedMix')).toContainText(items[1].name)
  const after = await state(page)
  expect(after.menu).toEqual([...before.menu, 1])
  expect(after.bag[8]).toBe(0)
  expect(after.bag[2]).toBe(0)
  expect(after.coins).toBe(before.coins - 48 - unitCosts[2] - unitCosts[8])
  expect(after.insightSpent).toBe(2)
  await tap(page, 'toMenu')
  await expect(page.locator('#search')).toHaveValue(foods[1].name)
  await expect(page.locator('.foodcard')).toHaveCount(1)
  await expect(page.locator('.foodcard.unknown')).toHaveCount(0)
})

test('Mushroom harvest supplies the missing ingredient and inspiration before returning to the trial', async ({
  page,
}) => {
  await menu(page, (s) => {
    s.bag[12] = 0
    s.insightSpent = insight(s) - 1
  })
  await choose(page, 33)
  await expect(control(page, 'learn:33')).toBeDisabled()
  await expect(page.locator('.trial .lacking td:last-child')).toHaveText(['1', '2'])
  await tap(page, 'garden')
  await expect(page.locator('.trialProgress > span')).toHaveText(['0/2', '1/2'])
  await expect(control(page, 'crop:2')).toHaveAttribute('aria-pressed', 'true')
  await tap(page, 'plant:1')
  await tap(page, 'water:1')
  await tap(page, 'bag')
  await tap(page, 'close')
  await expect(control(page, 'water:1')).toBeDisabled()
  await page.clock.setFixedTime(start + 70000)
  await expect(control(page, 'harvest:1')).toBeEnabled()
  await tap(page, 'harvest:1')
  const crop = await state(page)
  await expect(page.locator('.trialProgress > span')).toHaveText(['2/2', '2/2'])
  expect(crop.bag[12]).toBeGreaterThanOrEqual(9)
  expect(insight(crop)).toBe(2)
  await tap(page, 'close')
  await expect(control(page, 'learn:33')).toBeEnabled()
  await tap(page, 'learn:33')
  await cookPot(page, 33)
  await tap(page, 'leavePot')
  const learned = await state(page)
  expect(learned.bag[12]).toBe(crop.bag[12] - 2)
  expect(learned.menu.at(-1)).toBe(33)
  expect(insight(learned)).toBe(0)
  await tap(page, 'toMenu')
  await expect(page.locator('#search')).toHaveValue(foods[33].name)
  await page.locator('#search').clear()
  await page.locator('#filter').selectOption('3')
  await expect(page.locator('.foodcard')).toHaveCount(0)
  await expect(control(page, 'learn10')).toHaveCount(0)
})

test('The available filter and batch skip a missing ingredient without losing the selected category', async ({
  page,
}) => {
  await menu(page, (s) => {
    s.bag[8] = 0
    s.bag[12] = 5
    s.bag[2] = 3
  })
  await page.locator('#filter').selectOption('3')
  await expect(page.locator('.foodcard').first()).toHaveAttribute('data-a', 'recipe:33')
  await expect(page.locator('.foodcard[data-a="recipe:1"]')).toHaveCount(0)
  await page.locator('#group').selectOption('1')
  await expect(control(page, 'learn10')).toContainText('×2')
  await tap(page, 'learn10')
  await cookQueue(page, [33, 34])
  const saved = await state(page)
  expect(saved.menu.slice(-2)).toEqual([33, 34])
  expect(saved.bag[2]).toBe(1)
  expect(saved.bag[12]).toBe(1)
  expect(saved.bag[8]).toBe(0)
  await expect(page.locator('#group')).toHaveValue('1')
  await expect(page.locator('.foodcard')).toHaveCount(0)
})
