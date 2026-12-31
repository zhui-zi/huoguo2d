import { expect, test, type Page } from '@playwright/test'
import { foods, items, unitCosts } from '../src/data.ts'
import { control, open, start, state, tap } from './seeded.ts'
import copy from '../src/kitchen.json' with { type: 'json' }
import { D } from '../src/condiments.ts'

async function enter(page: Page) {
  await open(page, (s) => {
    s.localServed = s.totals.served = 120
    s.coins = 9999
    s.menu = foods.filter((f) => f.starter).map((f) => f.id)
  })
  await tap(page, 'menu')
  await tap(page, 'learn10')
}
async function move(page: Page, id: number, into = true) {
  const loc = page.locator('.raw[data-a="raw:' + id + '"]')
  const from = (await loc.boundingBox())!,
    to = (await page.locator('.broth').boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width * (into ? 0.5 : 0.1), to.y + to.height * (into ? 0.4 : 0.12), {
    steps: 12,
  })
  await page.mouse.up()
  await expect(page.locator('.heldIngredient')).toHaveCount(0)
}

test('Dragging into the broth, adjusting and exiting a queue do not pay or unlock anything', async ({
  page,
}) => {
  await enter(page)
  const before = await state(page)
  await move(page, 8, false)
  await expect(page.locator('.inPot')).toHaveCount(0)
  await move(page, 8)
  await expect(page.locator('.inPot')).toHaveCount(1)
  await tap(page, 'raw:0')
  await expect(control(page, 'firePot')).toBeDisabled()
  await tap(page, 'raw:7')
  await expect(control(page, 'firePot')).toBeEnabled()
  await tap(page, 'raw:10')
  await expect(page.locator('#toast')).toContainText(copy.full)
  await page.locator('.inPot').last().tap()
  await tap(page, 'raw:6')
  await expect(page.locator('.inPot')).toHaveCount(3)
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [1366, 768],
    [768, 1024],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const missing = await page.locator('.kitchen button:visible').evaluateAll((nodes) =>
      nodes
        .filter((node) => {
          const r = node.getBoundingClientRect()
          return (
            r.x < 0 ||
            r.y < 0 ||
            r.right > innerWidth + 1 ||
            r.bottom > innerHeight + 1 ||
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== node
          )
        })
        .map((node) => node.getAttribute('data-a')),
    )
    expect(missing, width + 'x' + height).toEqual([])
    expect(await page.locator('.worktop').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  }
  await tap(page, 'firePot')
  await tap(page, 'tastePot')
  await expect(page.locator('.kitchen')).toHaveAttribute('data-phase', 'early')
  await tap(page, 'firePot')
  await tap(page, 'potHelp')
  await expect(page.locator('.potHelp')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.kitchen')).toHaveAttribute('data-phase', 'held')
  const frozen = await page.locator('#potHeat').textContent()
  await page.waitForTimeout(350)
  await expect(page.locator('#potHeat')).toHaveText(frozen!)
  await tap(page, 'adjustPot')
  await tap(page, 'garden')
  await tap(page, 'bag')
  await tap(page, 'close')
  await tap(page, 'close')
  await expect(page.locator('.inPot')).toHaveCount(3)
  await tap(page, 'emptyPot')
  await expect(control(page, 'firePot')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('.researchBatch')).toBeVisible()
  expect(await state(page)).toEqual(before)
})

test('A missed window allows reheating, and a tasted dish is still free until confirmed', async ({
  page,
}) => {
  await enter(page)
  const before = await state(page)
  await tap(page, 'raw:8')
  await tap(page, 'raw:1')
  await tap(page, 'firePot')
  await expect(page.locator('.kitchen')).toHaveAttribute('data-phase', 'late', { timeout: 15000 })
  await tap(page, 'firePot')
  await page.locator('.ladle.hot').waitFor({ timeout: 12000 })
  const surface = (await page.locator('.tasteSurface').boundingBox())!
  await page.mouse.move(surface.x + surface.width / 2, surface.y + surface.height / 2)
  await page.mouse.down()
  const reading = await page.locator('#potHeat').textContent()
  await page.waitForTimeout(450)
  await expect(page.locator('#potHeat')).toHaveText(reading!)
  await page.mouse.up()
  await expect(page.locator('.resultDish')).toContainText(foods[1].name)
  expect(await state(page)).toEqual(before)
  await tap(page, 'adjustPot')
  await tap(page, 'leavePot')
  expect((await state(page)).notebook).toEqual([])
})

test('Discovery can use the first heat band, return from the market with the same tasting and pay once', async ({
  page,
}) => {
  await open(page, (s) => {
    s.totals.served = s.localServed = 3
    s.coins = 1000
    s.bag[1] = 0
  })
  await tap(page, 'menu')
  await tap(page, 'freePot')
  await tap(page, 'raw:8')
  await tap(page, 'raw:1')
  await expect(page.locator('.freeDish')).toContainText(foods[99].name)
  const before = await state(page)
  await tap(page, 'firePot')
  await page.locator('.ladle.hot').waitFor()
  await tap(page, 'holdPot')
  await expect(page.locator('.ladle')).toHaveText(copy.readyNow)
  await tap(page, 'tastePot')
  await expect(page.locator('.resultDish')).toContainText(foods[99].name)
  await expect(control(page, 'savePot')).toHaveCount(0)
  await tap(page, 'bag:1')
  await expect(page.locator('.goods b').first()).toHaveText(items[1].name)
  await tap(page, 'buy:1')
  await tap(page, 'close')
  await expect(page.locator('.resultDish')).toContainText(foods[99].name)
  await tap(page, 'savePot')
  await expect(control(page, 'savePot')).toHaveCount(0)
  const after = await state(page)
  expect(after.coins).toBe(before.coins - unitCosts[1] - 48)
  expect(after.bag[1]).toBe(0)
  expect(after.notebook).toMatchObject([{ id: 99, sides: [1] }])
  await tap(page, 'nextPot')
  await expect(control(page, 'firePot')).toBeDisabled()
  await page.reload()
  await tap(page, 'menu')
  await page.locator('#search').fill(foods[99].name)
  await tap(page, 'recipe:99')
  await expect(page.locator('.recordedMix')).toContainText(items[1].name)
  expect((await state(page)).notebook).toEqual(after.notebook)
})

test('Players can reload the stove art without dropping the trial or its ingredients', async ({ page }) => {
  let fail = true
  await page.route('**/art/kitchen/stove.webp*', (route) => (fail ? route.abort() : route.continue()))
  await enter(page)
  await expect(control(page, 'retryStove')).toBeVisible()
  await tap(page, 'raw:8')
  await expect(page.locator('.inPot')).toHaveCount(1)
  fail = false
  await tap(page, 'retryStove')
  await expect(control(page, 'retryStove')).toBeHidden()
  await expect
    .poll(() => page.locator('.copper').evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(1536)
  await expect(page.locator('.inPot')).toHaveCount(1)
  await tap(page, 'leavePot')
  await expect(page.locator('.researchBatch')).toBeVisible()
})

test('The dipping bowl stays beside the cook action when scrolled, restores the order after mixing and warns about shortages', async ({
  page,
}) => {
  await open(page, (s) => {
    s.menu = foods.filter((f) => f.starter || f.type === 1).map((f) => f.id)
    s.tables[0].wanted = 6
    s.counter.stock[0] = 0
  })
  await tap(page, 'table:0')
  await tap(page, 'dish:32')
  await page.locator('#taste').selectOption('0')
  await page.locator('.order .body').evaluate((el) => {
    el.scrollTop = 420
  })
  const scroll = await page.locator('.order .body').evaluate((el) => el.scrollTop)
  expect(scroll).toBeGreaterThan(0)
  const dip = page.locator('.billLine .dipRow')
  await expect(dip).toBeInViewport({ ratio: 1 })
  await expect(dip).toContainText(copy.dipEmpty)
  await tap(page, 'mixTable:0')
  await tap(page, 'spice:0')
  await tap(page, 'saveDip')
  await expect(page.locator('#taste')).toHaveValue('0')
  expect(await page.locator('.order .body').evaluate((el) => el.scrollTop)).toBe(scroll)
  await expect(dip).toContainText(copy.dipShort)
  await tap(page, 'mixTable:0')
  await tap(page, 'tab:2')
  await tap(page, 'refill:0')
  await page.keyboard.press('Escape')
  await expect(dip).toContainText(copy.dipTable)
  await expect(dip).toHaveAccessibleName(new RegExp(D.ingredients[0].name))
  await expect(page.locator('#taste')).toHaveValue('0')
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [844, 390],
    [1366, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(dip).toBeInViewport({ ratio: 1 })
    await expect(control(page, 'start:0')).toBeInViewport({ ratio: 1 })
    const over = await page.locator('.billLine').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(over).toBeLessThan(2)
  }
  await tap(page, 'mixTable:0')
  await tap(page, 'followDip')
  await expect(dip).toContainText(copy.dipEmpty)
  expect((await state(page)).tables[0].order).toEqual([32])
})

test('The dip shortcut stays hidden until eight tables', async ({ page }) => {
  await open(page, (s) => {
    s.totals.served = s.localServed = 7
  })
  await tap(page, 'table:0')
  await expect(page.locator('.dipRow')).toHaveCount(0)
})

test('At eight tables players can start cooking without mixing a dipping bowl', async ({ page }) => {
  await open(page, (s) => {
    s.totals.served = s.localServed = 8
  })
  await tap(page, 'table:0')
  await expect(page.locator('.billLine .dipRow')).toBeInViewport({ ratio: 1 })
  for (const id of [32, 128, 256]) await tap(page, 'dish:' + id)
  await expect(page.locator('.dipRow.empty + .primary')).toBeEnabled()
  await tap(page, 'start:0')
  await tap(page, 'skipHeat:0')
  expect((await state(page)).tables[0].dip).toEqual([])
})

test('A touch drag into the pot adds each ingredient exactly once', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Touch event injection requires Chromium.')
  await enter(page)
  const session = await page.context().newCDPSession(page)
  const bowl = (await page.locator('.broth').boundingBox())!
  const to = { x: bowl.x + bowl.width * 0.5, y: bowl.y + bowl.height * 0.4 }
  for (const i of [8, 1, 1]) {
    const box = (await page.locator('.raw[data-a="raw:' + i + '"]').boundingBox())!
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.locator('.heldIngredient')).toHaveCount(0)
  }
  await expect(page.locator('.inPot')).toHaveCount(2)
  await expect(control(page, 'firePot')).toBeEnabled()
})

test('A missing fish side can be caught without losing the trial or reopening the trap on each return', async ({
  page,
}) => {
  await open(page, (s) => {
    s.bag[6] = 0
  })
  await tap(page, 'menu')
  await tap(page, 'freePot')
  await tap(page, 'raw:8')
  await tap(page, 'raw:6')
  await tap(page, 'garden')
  await expect(page.locator('.bookPage3')).toBeVisible()
  await tap(page, 'setTrap:0')
  await tap(page, 'bag')
  await tap(page, 'close')
  await expect(page.locator('.bookPage3')).toHaveCount(0)
  await page.clock.setFixedTime(start + 61000)
  await tap(page, 'collectTrap')
  await tap(page, 'close')
  await expect(page.locator('.inPot')).toHaveCount(2)
  await expect(page.locator('.raw[data-a="raw:6"] .rawStock')).toHaveText('×4')
  await expect(control(page, 'firePot')).toBeEnabled()
})

test('Long free cooking suggestions and four-digit stock leave the pot and tray usable on narrow screens', async ({
  page,
}) => {
  await open(page, (s) => {
    s.totals.served = s.localServed = 555
    s.menu = foods.filter((f) => f.starter).map((f) => f.id)
    s.bag.fill(1001)
  })
  await tap(page, 'menu')
  await tap(page, 'freePot')
  for (const id of [6, 0, 8]) await tap(page, 'raw:' + id)
  await expect(page.locator('.freeDish > span')).toHaveCount(3)
  for (const [width, height] of [
    [480, 320],
    [568, 320],
    [640, 520],
    [800, 646],
    [320, 568],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const wide = await page
      .locator('.potParts,.worktop')
      .evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth + 1))
    expect(wide, width + 'x' + height).toBe(false)
    await expect(control(page, 'firePot')).toBeInViewport({ ratio: 1 })
    const crowded = await page.locator('.raw').evaluateAll((els) =>
      els.some((el) => {
        const stock = el.querySelector('.rawStock')!.getBoundingClientRect()
        return Array.from(el.querySelectorAll('em,.rawStrength')).some((other) => {
          const r = other.getBoundingClientRect()
          return stock.right > r.left && stock.left < r.right && stock.bottom > r.top && stock.top < r.bottom
        })
      }),
    )
    expect(crowded, width + 'x' + height).toBe(false)
  }
  await tap(page, 'firePot')
  await tap(page, 'holdPot')
  await expect(page.locator('.spoonHit')).toBeInViewport({ ratio: 1 })
  await page.locator('.spoonHit').tap()
  await expect(page.locator('.kitchen')).toHaveAttribute('data-phase', 'early')
})
