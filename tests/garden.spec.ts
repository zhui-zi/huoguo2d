import { test, expect, type Page } from '@playwright/test'
import { newTable } from '../src/game.ts'
import { open, control, state, tap, start } from './seeded.ts'

test('Garden art can be retried without losing active crops or leaving the shop inaccessible', async ({
  page,
}) => {
  let blocked = true
  await page.route(/\/garden[/-]tall(?:-[\w-]+)?\.webp/, (route) =>
    blocked ? route.abort() : route.continue(),
  )
  await open(page, (s) => {
    s.plots[0] = { crop: 1, until: start + 60000, watered: false }
  })
  const before = await state(page)
  await tap(page, 'garden')
  await expect(page.locator('#game')).toHaveAttribute('data-garden', 'failed')
  await tap(page, 'close')
  await expect(page.locator('#hud')).toBeVisible()
  await tap(page, 'garden')
  await expect(control(page, 'gardenRetry')).toBeVisible()
  blocked = false
  await tap(page, 'gardenRetry')
  await expect(page.locator('#game')).toHaveAttribute('data-garden', 'ready')
  await expect(control(page, 'water:0')).toBeEnabled()
  expect((await state(page)).plots).toEqual(before.plots)
})

test('A failed crop thumbnail sheet also recovers the seed bar from the original', async ({ page }) => {
  await page.route(/\/garden-crops(?:-[\w-]+)?\.webp/, (route) => route.abort())
  await open(page)
  await tap(page, 'garden')
  await expect(page.locator('#game')).toHaveAttribute('data-garden', 'ready')
  await expect(control(page, 'crop:1').locator('.cropIcon')).toHaveCSS(
    'background-image',
    /\/art\/garden\/crops\.webp/,
  )
  await tap(page, 'crop:1')
  await tap(page, 'plant:0')
  expect((await state(page)).plots[0].crop).toBe(1)
})

async function center(page: Page, action: string) {
  const box = (await control(page, action).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function drag(page: Page, ...actions: string[]) {
  const [from, ...targets] = await Promise.all(actions.map((a) => center(page, a)))
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (const p of targets) await page.mouse.move(p.x, p.y, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('.heldTool')).toHaveCount(0)
}

test('Seed drags and bed strokes apply exactly one action per eligible plot', async ({ page }) => {
  await open(page)
  await tap(page, 'garden')
  await expect(page.locator('#game')).toHaveAttribute('data-garden', 'ready')
  const before = await state(page)
  await drag(page, 'crop:1', 'plant:2', 'plant:3')
  expect((await state(page)).plots.map((p) => p.crop)).toEqual([-1, -1, 1, 1])
  await expect(control(page, 'crop:1')).toHaveAttribute('aria-pressed', 'true')
  await tap(page, 'crop:2')
  await drag(page, 'plant:0', 'plant:1', 'water:3', 'plant:0')
  expect((await state(page)).plots.map((p) => p.crop)).toEqual([2, 2, 1, 1])
  expect((await state(page)).plots.every((p) => !p.watered)).toBe(true)
  await drag(page, 'water:2', 'water:3', 'water:2')
  expect((await state(page)).plots.map((p) => p.until - start)).toEqual([85000, 85000, 45000, 45000])
  await expect(control(page, 'water:2')).toBeDisabled()
  await expect(control(page, 'plantAll')).toBeDisabled()
  await page.clock.setFixedTime(start + 45000)
  await expect(control(page, 'harvest:2')).toBeEnabled()
  await drag(page, 'harvest:2', 'harvest:3', 'water:1')
  const after = await state(page)
  expect(after.plots.map((p) => p.crop)).toEqual([2, 2, -1, -1])
  expect(after.plots[1].watered).toBe(false)
  expect(after.bag[1] - before.bag[1]).toBe(14)
  expect(after.harvests).toBe(2)
  expect(after.spawn).toBe(before.spawn)
  await expect(control(page, 'harvestAll')).toBeDisabled()
  await tap(page, 'bag')
  await expect(page.locator('.slots')).toBeVisible()
  await tap(page, 'close')
  await expect(control(page, 'crop:2')).toHaveAttribute('aria-pressed', 'true')
  await tap(page, 'close')
  await expect(page.locator('#hud')).toBeVisible()
})

test('Garden stays aligned while rotating a scrolled restaurant and returning from offline growth', async ({
  page,
}) => {
  await open(page, (s) => {
    s.tables.push(newTable(), newTable(), newTable(), newTable())
    s.plots[0] = { crop: 0, until: start + 5000, watered: false }
    s.plots[1] = { crop: 2, until: start + 80000, watered: true }
    s.plots[2] = { crop: 1, until: start - 1000, watered: false }
  })
  await page.locator('#view').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const scroll = await page.locator('#view').evaluate((el) => el.scrollTop)
  expect(scroll).toBeGreaterThan(0)
  await tap(page, 'garden')
  await tap(page, 'water:0')
  await expect(control(page, 'harvest:0')).toBeEnabled()
  await page.keyboard.press('Escape')
  expect(await page.locator('#view').evaluate((el) => el.scrollTop)).toBe(scroll)
  await tap(page, 'garden')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [768, 1024],
    [1366, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('canvas')).toHaveCSS('width', width + 'px')
    await expect(page.locator('#game')).toHaveAttribute('data-garden', 'ready')
    const world = (await page.locator('canvas').boundingBox())!
    expect(world.y).toBeLessThanOrEqual(0)
    expect(world.y + world.height).toBeGreaterThanOrEqual(height)
    const obscured = await page.locator('.garden button:visible').evaluateAll((buttons) =>
      buttons
        .filter((b) => {
          const r = b.getBoundingClientRect()
          return (
            r.left < 0 ||
            r.right > innerWidth ||
            r.top < 0 ||
            r.bottom > innerHeight ||
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== b
          )
        })
        .map((b) => b.getAttribute('data-a')),
    )
    expect(obscured).toEqual([])
    await expect(page.locator('.bedAction')).toHaveCount(4)
  }
  await tap(page, 'harvestAll')
  const saved = await state(page)
  expect(saved.harvests).toBe(2)
  expect(saved.plots[1].watered).toBe(true)
  await page.clock.setFixedTime(start + 90000)
  await page.reload()
  await expect(page.locator('[data-a="garden"] .dot')).toBeVisible()
  await tap(page, 'garden')
  await tap(page, 'harvest:1')
  expect((await state(page)).harvests).toBe(3)
  await tap(page, 'tab:1')
  await expect(page.locator('.gardenGuide')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.gardenGuide')).toHaveCount(0)
  await expect(control(page, 'plant:1')).toBeEnabled()
})

test('A crop quest selects its seed and counts a keyboard harvest after watering', async ({ page }) => {
  await open(page, (s) => {
    s.arcs[0] = { seen: true, answers: [0], choice: 1, done: false }
    s.pinned = 0
  })
  await tap(page, 'chapter:0')
  await tap(page, 'questGo:0')
  await expect(control(page, 'crop:1')).toHaveAttribute('aria-pressed', 'true')
  await control(page, 'plant:0').press('Enter')
  await control(page, 'water:0').press('Space')
  await page.clock.setFixedTime(start + 45000)
  await expect(control(page, 'harvest:0')).toBeEnabled()
  await control(page, 'harvest:0').press('Enter')
  const s = await state(page)
  expect(s.harvests).toBe(1)
  expect(s.arcs[0].done).toBe(true)
})

test('A fast touch swipe across the row plants, waters and harvests once per bed', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Touch event injection requires Chromium.')
  await open(page)
  await tap(page, 'garden')
  await expect(page.locator('#game')).toHaveAttribute('data-garden', 'ready')
  const session = await page.context().newCDPSession(page)
  const swipe = async (a: string, b: string) => {
    const from = await center(page, a),
      to = await center(page, b)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('.heldTool')).toHaveCount(0)
  }
  await swipe('plant:0', 'plant:1')
  expect((await state(page)).plots.map((p) => p.crop)).toEqual([0, 0, -1, -1])
  await swipe('water:1', 'water:0')
  expect((await state(page)).plots.map((p) => p.watered)).toEqual([true, true, false, false])
  await page.clock.setFixedTime(start + 20000)
  await expect(control(page, 'harvest:1')).toBeEnabled()
  await swipe('harvest:0', 'harvest:1')
  const s = await state(page)
  expect(s.harvests).toBe(2)
  expect(s.plots.map((p) => p.crop)).toEqual([-1, -1, -1, -1])
  await tap(page, 'plant:0')
  expect((await state(page)).plots[0].crop).toBe(0)
})
