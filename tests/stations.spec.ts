import { expect, test, type Page } from '@playwright/test'
import { foods } from '../src/data.ts'
import { finishStage, recipeStation, sideChoices, trial } from '../src/research.ts'
import { control, open, state, tap } from './seeded.ts'
import w from '../src/stations.json' with { type: 'json' }

async function menu(page: Page) {
  await open(page, (s) => {
    s.localServed = s.totals.served = 540
    s.bag.fill(1234)
    s.coins = 100000
    s.menu = foods.filter((f) => f.starter).map((f) => f.id)
    s.pace = 0
  })
  await tap(page, 'menu')
}
const phase = (page: Page, expected: string) =>
  expect(page.locator('.kitchen')).toHaveAttribute('data-phase', expected)
const ready = (page: Page) => page.locator('.ladle.hot').waitFor({ timeout: 13000 })
async function enter(page: Page, id: number, expectScene = true) {
  await tap(page, 'type:' + foods[id].type)
  await page.locator('#search').fill(foods[id].name)
  await page.locator('.foodcard[data-a="recipe:' + id + '"]').tap()
  await tap(page, 'learn:' + id)
  const station = recipeStation(id)
  await expect(page.locator('.kitchen')).toHaveAttribute('data-station', station)
  await expect(page.locator('.copper')).toHaveAttribute('src', '/art/kitchen/' + station + '.webp')
  if (expectScene) await expect(page.locator('.broth')).toBeVisible()
  for (const i of [trial(id).ingredient, ...sideChoices(id)[0]]) await tap(page, 'raw:' + i)
  await expect(control(page, 'firePot')).toBeEnabled()
}
async function swipe(page: Page, selector: string, up = false) {
  const r = (await page.locator(selector).boundingBox())!
  await page.mouse.move(r.x + r.width / 2, r.y + r.height * (up ? 0.8 : 0.22))
  await page.mouse.down()
  await page.mouse.move(r.x + r.width / 2, r.y + r.height * (up ? 0.22 : 0.8), { steps: 6 })
  await page.mouse.up()
}
async function checkSave(page: Page, id: number) {
  await phase(page, 'tasted')
  expect((await state(page)).notebook).toHaveLength(0)
  await tap(page, 'savePot')
  await phase(page, 'saved')
  const after = await state(page)
  expect(after.notebook).toMatchObject([{ id, station: recipeStation(id), sides: sideChoices(id)[0] }])
  expect(after.menu).toContain(id)
  expect(after.bag[trial(id).ingredient]).toBe(1234 - trial(id).amount)
  await tap(page, 'leavePot')
  await expect(page.locator('.recordedMix')).toBeVisible()
  expect(await state(page)).toEqual(after)
}

test('The cutting board accepts an ordered swipe, tap and keyboard cuts and remembers the method', async ({
  page,
}) => {
  await menu(page)
  await enter(page, 129)
  const before = await state(page)
  await tap(page, 'firePot')
  await phase(page, 'cutting')
  await expect(page.locator('.fireGauge,.ladle')).toHaveCount(0)
  await tap(page, 'method:2')
  await expect(page.locator('.potFeedback')).toHaveText(w.board.wrong)
  await expect(control(page, 'step:0')).toBeDisabled()
  await tap(page, 'method:0')
  await page.locator('[data-mark="2"]').tap()
  await expect(page.locator('.potFeedback')).toHaveText(w.board.late)
  await swipe(page, '.cutHere.now')
  await expect(page.locator('.cutHere.now')).toHaveAttribute('data-mark', '1')
  await page.locator('.cutHere.now').tap()
  await control(page, 'step:2').press('Enter')
  await expect(page.locator('.cutHere.now')).toHaveAttribute('data-mark', '3')
  expect(await state(page)).toEqual(before)
  await tap(page, 'step:3')
  await checkSave(page, 129)
  await expect(page.locator('.recordedMix')).toContainText(w.board.names[0])
})

test('Hot snacks must be flipped on the iron and finished on the second side', async ({ page }) => {
  await menu(page)
  await enter(page, 385)
  await tap(page, 'firePot')
  await tap(page, 'tastePot')
  await phase(page, 'early')
  await tap(page, 'firePot')
  await ready(page)
  await swipe(page, '.flipHit', true)
  await expect(page.locator('.heatReading')).toContainText(w.secondFace)
  await expect(control(page, 'savePot')).toHaveCount(0)
  await tap(page, 'potHelp')
  await expect(page.locator('.potHelp')).toContainText(w.griddle.guide)
  await page.keyboard.press('Escape')
  await phase(page, 'held')
  await tap(page, 'firePot')
  await ready(page)
  await page.locator('.flipHit').tap()
  await checkSave(page, 385)
  await expect(page.locator('.recordedMix')).toContainText(w.firstFace)
  await expect(page.locator('.recordedMix')).toContainText(w.secondFace)
})

test('The porcelain platter accepts dragged portions only in order and never starts a burner', async ({
  page,
}) => {
  await menu(page)
  await enter(page, 481)
  await tap(page, 'firePot')
  await phase(page, 'plating')
  await expect(page.locator('.fireGauge,.ladle')).toHaveCount(0)
  await tap(page, 'method:' + finishStage(481))
  const portion = page.locator('.plateSample')
  await portion.dragTo(page.locator('[data-mark="1"]'))
  await expect(page.locator('.potFeedback')).toHaveText(w.dimsum.late)
  await expect(page.locator('.plateHere')).toHaveCount(3)
  await portion.dragTo(page.locator('.plateHere.now'))
  await expect(page.locator('.plateHere')).toHaveCount(2)
  await page.locator('.plateHere.now').tap()
  await tap(page, 'step:2')
  await checkSave(page, 481)
  await expect(page.locator('.recordedMix')).toContainText(w.dimsum.names[finishStage(481)])
})

test('Stop pouring in the glass, stir with a circle and finish with the spoon', async ({ page }) => {
  await menu(page)
  await enter(page, 545)
  for (const id of [1, 6, 7]) await expect(control(page, 'raw:' + id)).toHaveCount(0)
  await tap(page, 'firePot')
  await page.locator('.pourHit').tap()
  await phase(page, 'early')
  await tap(page, 'firePot')
  await ready(page)
  await page.locator('.pourHit').tap()
  await phase(page, 'stirring')
  await expect(control(page, 'savePot')).toHaveCount(0)
  const glass = (await page.locator('.stirHit').boundingBox())!
  for (let i = 0; i <= 36; i++) {
    const angle = (i * Math.PI) / 18
    await page.mouse.move(
      glass.x + glass.width * (0.5 + 0.32 * Math.cos(angle)),
      glass.y + glass.height * (0.5 + 0.27 * Math.sin(angle)),
    )
    if (!i) await page.mouse.down()
  }
  await page.mouse.up()
  await expect(page.locator('.stirGauge .done')).toHaveCount(2)
  await page.locator('.stirHit').tap()
  await checkSave(page, 545)
  await expect(page.locator('.recordedMix')).toContainText(w.drinks.metric)
})

test('Free trials follow the active tab and keep selected ingredients when returning from supplies', async ({
  page,
}) => {
  await menu(page)
  for (const [type, main, station] of [
    [1, 1, 'board'],
    [2, 1, 'griddle'],
    [2, 0, 'dimsum'],
    [3, 13, 'drinks'],
  ] as const) {
    await tap(page, 'type:' + type)
    await expect(control(page, 'freePot')).toContainText(w.freeTitles[type])
    await tap(page, 'freePot')
    await tap(page, 'raw:' + main)
    await tap(page, 'raw:8')
    await expect(page.locator('.kitchen')).toHaveAttribute('data-station', station)
    await expect(control(page, 'firePot')).toBeEnabled()
    await tap(page, 'bag:1')
    await tap(page, 'close')
    await expect(page.locator('.inPot')).toHaveCount(2)
    await expect(page.locator('.kitchen')).toHaveAttribute('data-station', station)
    await tap(page, 'leavePot')
    await expect(control(page, 'freePot')).toContainText(w.freeTitles[type])
  }
})

test('Narrow screens keep the selected tray, stock and controls in view for every station', async ({
  page,
}) => {
  test.setTimeout(100000)
  await menu(page)
  for (const id of [129, 385, 481, 545]) {
    await enter(page, id)
    if (sideChoices(id)[0].length === 1) {
      await tap(page, 'raw:' + sideChoices(id)[0][0])
      for (const i of sideChoices(id).find((pair) => pair.length === 2)!) await tap(page, 'raw:' + i)
    }
    await expect(page.locator('.inPot')).toHaveCount(3)
    for (const [width, height] of [
      [480, 320],
      [844, 390],
      [768, 1024],
      [320, 568],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      const issues = await page.locator('.kitchen button:visible,.potParts,.worktop').evaluateAll((nodes) =>
        nodes
          .filter((el) => {
            const r = el.getBoundingClientRect()
            if (
              el.scrollWidth > el.clientWidth + 1 ||
              r.bottom > innerHeight + 1 ||
              r.right > innerWidth + 1 ||
              r.left < -1 ||
              r.top < -1
            )
              return true
            if (
              el.matches('button') &&
              document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) !== el
            )
              return true
            const tag = el.querySelector('em')?.getBoundingClientRect(),
              stock = el.querySelector('.rawStock')?.getBoundingClientRect()
            return tag && stock && tag.width > 0 && tag.left < stock.right && tag.bottom > stock.top
          })
          .map((el) => el.getAttribute('data-a') ?? el.className),
      )
      expect(issues, id + ' ' + width + 'x' + height).toEqual([])
    }
    await tap(page, 'leavePot')
    await tap(page, 'toMenu')
  }
})

test('A failed ingredient sheet can be retried without losing the mix or loading other scenes', async ({
  page,
}) => {
  let fail = true
  const art = new Set<string>()
  const retried: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/art/kitchen/')) art.add(new URL(r.url()).pathname.split('/').pop()!)
    if (r.url().includes('?retry=')) retried.push(new URL(r.url()).pathname)
  })
  await page.route('**/art/kitchen/cuts.webp*', (r) => (fail ? r.abort() : r.continue()))
  await menu(page)
  await enter(page, 129, false)
  await expect(control(page, 'retryStove')).toBeVisible()
  await expect(page.locator('.broth')).toBeVisible()
  await expect(page.locator('#modal')).toHaveAttribute('data-stove-ready', '')
  await expect.poll(() => visibleFood(page)).toBeGreaterThan(1500)
  expect(retried).toEqual(['/art/kitchen/cuts.webp'])
  fail = false
  await tap(page, 'retryStove')
  await expect.poll(() => retried).toEqual(['/art/kitchen/cuts.webp', '/art/kitchen/cuts.webp'])
  await expect(control(page, 'retryStove')).toBeHidden()
  await expect(page.locator('.broth')).toBeVisible()
  await expect(page.locator('.inPot')).toHaveCount(2)
  expect(art.has('cuts.webp')).toBe(true)
  expect(art.has('drinks.webp') || art.has('dimsum.webp') || art.has('griddle.webp')).toBe(false)
})

async function visibleFood(page: Page) {
  return page.locator('.broth').evaluate((el) => {
    const ctx = (el as HTMLCanvasElement).getContext('2d')!
    const pixels = ctx.getImageData(282, 238, 575, 300).data
    let count = 0
    for (let a = 3; a < pixels.length; a += 32) if (pixels[a] > 120) count++
    return count
  })
}

test('Every station keeps its backdrop and ingredients when full-size images cannot load', async ({
  page,
}) => {
  await page.route('**/art/kitchen/*', (r) => r.abort())
  await page.route('**/art/food15.webp*', (r) => r.abort())
  await menu(page)
  const seen = new Set<string>()
  for (const id of [129, 385, 481, 545, 1]) {
    await enter(page, id, false)
    await expect(control(page, 'retryStove')).toBeVisible()
    await expect(page.locator('.broth')).toBeVisible()
    const preview = await page.locator('.kitchenView').evaluate(async (el) => {
      const image = new Image()
      image.src = getComputedStyle(el).backgroundImage.slice(5, -2)
      await image.decode()
      return [image.naturalWidth, image.naturalHeight, image.src.slice(-72)] as const
    })
    expect(preview.slice(0, 2)).toEqual([336, 224])
    seen.add(preview[2])
    await expect(page.locator('.raw .ingredientIcon').first()).toHaveCSS('background-image', /data:image/)
    await expect.poll(() => visibleFood(page)).toBeGreaterThan(500)
    if (id === 481 || id === 129) {
      await tap(page, 'firePot')
      await tap(page, 'method:' + finishStage(id))
      await tap(page, 'step:0')
      await expect.poll(() => visibleFood(page)).toBeGreaterThan(100)
    }
    await tap(page, 'leavePot')
    await expect(page.locator('#modal')).not.toHaveAttribute('data-stove-error', '')
    await tap(page, 'toMenu')
  }
  expect(seen.size).toBe(5)
  expect((await state(page)).notebook).toHaveLength(0)
})

test('A trial works from embedded art if both preview and full-size downloads fail', async ({ page }) => {
  let failed = false
  await page.route(/\/(?:assets\/kitchen-previews-[\w-]+\.js|\.generated\/kitchen\.ts)/, (route) => {
    failed = true
    return route.abort()
  })
  await page.route('**/art/kitchen/*', (route) => route.abort())
  await menu(page)
  await enter(page, 129, false)
  await expect(control(page, 'retryStove')).toBeVisible()
  expect(failed).toBe(true)
  const size = await page.locator('.kitchenView').evaluate(async (el) => {
    const image = new Image()
    image.src = getComputedStyle(el).backgroundImage.slice(5, -2)
    await image.decode()
    return [image.naturalWidth, image.naturalHeight]
  })
  expect(size).toEqual([168, 112])
  await expect.poll(() => visibleFood(page)).toBeGreaterThan(500)
  await tap(page, 'firePot')
  await tap(page, 'method:' + finishStage(129))
  await tap(page, 'step:0')
  await expect.poll(() => visibleFood(page)).toBeGreaterThan(100)
  await tap(page, 'leavePot')
  expect((await state(page)).notebook).toHaveLength(0)
})

test('Delayed art and a transient error recover in place without restarting on each tap', async ({
  page,
}) => {
  const requests: string[] = []
  let unblock!: () => void
  const release = new Promise<void>((resolve) => (unblock = resolve))
  await page.route('**/art/kitchen/board.webp*', async (route) => {
    requests.push('board')
    await release
    await route.continue()
  })
  await page.route('**/art/kitchen/cuts.webp*', (route) => {
    const first = !requests.includes('cuts')
    requests.push('cuts')
    return first ? route.abort() : route.continue()
  })
  await menu(page)
  await enter(page, 129)
  await expect.poll(() => visibleFood(page)).toBeGreaterThan(1500)
  await expect.poll(() => requests.filter((v) => v === 'cuts').length).toBe(2)
  await expect(page.locator('.copper')).toHaveCSS('opacity', '0')
  await tap(page, 'firePot')
  await tap(page, 'method:0')
  await tap(page, 'step:0')
  unblock()
  await expect(page.locator('.copper')).toHaveCSS('opacity', '1')
  await expect(page.locator('.cutHere.now')).toHaveAttribute('data-mark', '1')
  await expect(control(page, 'retryStove')).toBeHidden()
  expect(requests.filter((v) => v === 'board')).toHaveLength(1)
})

test('The first tap after a touch gesture confirms once and a slide never confirms', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Touch event injection requires Chromium.')
  const session = await page.context().newCDPSession(page)
  const point = async (selector: string, offset = 0.5) => {
    const r = (await page.locator(selector).boundingBox())!
    return { x: r.x + r.width / 2, y: r.y + r.height * offset }
  }
  async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await menu(page)
  for (const [index, id] of [129, 481, 130].entries()) {
    await enter(page, id)
    await tap(page, 'firePot')
    await tap(page, 'method:' + finishStage(id))
    if (id === 481) {
      for (let i = 0; i < 3; i++) await drag(await point('.plateSample'), await point('.plateHere.now'))
    } else {
      for (let i = 0; i < 4 - finishStage(id); i++)
        await drag(await point('.cutHere.now', 0.18), await point('.cutHere.now', 0.86))
    }
    await phase(page, 'tasted')
    if (id === 130) {
      const save = await point('[data-a="savePot"]')
      await drag(save, { x: save.x, y: save.y - 95 })
      await phase(page, 'tasted')
      expect((await state(page)).notebook).toHaveLength(index)
    }
    await tap(page, 'savePot')
    await phase(page, 'saved')
    expect((await state(page)).notebook.map((n) => n.id)).toEqual([129, 481, 130].slice(0, index + 1))
    await tap(page, 'leavePot')
    await tap(page, 'toMenu')
  }
})
