import { expect, test } from '@playwright/test'
import { foods } from '../src/data.ts'
import { control, open, state, tap } from './seeded.ts'

const opening = /\/opening(?:-[\w-]+)?\.webp/
const portrait = /\/(?:assets|\.generated)\/littleTall(?:-[\w-]+)?\.webp/

test('A new shop downloads one compact room and keeps full dish sheets out of the order grid', async ({
  page,
}) => {
  const files: string[] = []
  page.on('request', (request) => files.push(new URL(request.url()).pathname))
  const sheet = page.waitForResponse(opening)
  const room = page.waitForResponse(portrait)
  await open(page, (s) => {
    s.totals.served = s.localServed = 0
    s.pace = 0
    s.spawn = 90
    s.queue = []
  })
  expect((await (await sheet).body()).length).toBeLessThan(210_000)
  expect((await (await room).body()).length).toBeLessThan(100_000)
  await tap(page, 'table:0')
  await expect(page.locator('.choiceDish').first()).toBeVisible()
  await expect.poll(() => files.some((file) => /\/meals\d+/.test(file))).toBe(true)
  expect(files.filter((file) => opening.test(file))).toHaveLength(1)
  expect(files.some((file) => /kitchen-previews|\/\.generated\/kitchen\.ts/.test(file))).toBe(false)
  expect(
    files.filter((file) =>
      /\/(?:littleWide|room|portrait|sheet\d|garden|wardrobe|companions|spices|food\d)/.test(file),
    ),
  ).toEqual([])
  const wide = page.waitForResponse(/\/(?:assets|\.generated)\/littleWide(?:-[\w-]+)?\.webp/)
  await page.setViewportSize({ width: 1280, height: 800 })
  expect((await wide).ok()).toBe(true)
  await expect(page.locator('.choiceDish').first()).toBeVisible()
})

test('A transient opening sheet failure recovers without reloading the page', async ({ page }) => {
  let requests = 0
  await page.route(opening, (route) => (++requests === 1 ? route.abort() : route.continue()))
  await open(page)
  expect(requests).toBe(2)
  await expect(control(page, 'table:0')).toBeVisible()
})

test('A missing room preview falls back to the original and the menu stays usable', async ({ page }) => {
  let failed = false
  await page.route(portrait, (route) => {
    failed = true
    return route.abort()
  })
  const full = page.waitForResponse('**/art/littleTall.webp')
  await open(page)
  expect(failed).toBe(true)
  expect((await full).ok()).toBe(true)
  await tap(page, 'table:0')
  await expect(page.locator('.choiceDish').first()).toBeVisible()
})

test('A stalled guest outfit cannot block service or discard a selection when it arrives', async ({
  page,
}) => {
  await open(page, (s) => {
    s.pace = 0
    s.tables[0].guest = 0
    s.tables[0].outfit = 1
    s.menu = foods.map((f) => f.id)
    s.bag.fill(100)
  })
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const look = /\/wardrobe0(?:-[\w-]+)?\.webp/
  let requests = 0
  let broth: number
  await page.route(look, async (route) => {
    requests++
    await held
    await route.continue()
  })
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(control(page, 'table:0')).toBeVisible({ timeout: 10000 })
    expect(requests).toBe(1)
    await tap(page, 'table:0')
    await expect(page.locator('.orderGuest .guestLook img')).toBeVisible()
    const match = page.locator('.choiceDish.match').first()
    broth = Number((await match.getAttribute('data-a'))!.split(':')[1])
    await match.tap()
    expect((await state(page)).tables[0].order).toEqual([broth])
  } finally {
    release()
  }
  await expect(page.locator('.orderGuest .guestLook')).toHaveCSS('background-image', look)
  await expect(page.locator('.orderGuest .guestLook img')).toBeHidden()
  expect((await state(page)).tables[0].order).toEqual([broth])
})
