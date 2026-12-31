import { expect, type Page } from '@playwright/test'
import { Game, type State } from '../src/game.ts'
import { saveKey } from '../src/save.ts'

export const start = 1700000000000
export const control = (page: Page, action: string) => page.locator(`[data-a="${action}"]`).last()
export const tap = (page: Page, action: string) => control(page, action).tap({ timeout: 6000 })
export const state = (page: Page): Promise<State> =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), saveKey)

export async function open(page: Page, setup?: (s: State) => void) {
  const s = new Game().s
  s.localServed = s.totals.served = 30
  s.sound = s.music = false
  s.started = true
  setup?.(s)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.setFixedTime(start)
  await page.addInitScript(
    ({ key, s }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(s))
    },
    { key: saveKey, s },
  )
  await page.goto('/')
  await expect(page.locator('nav')).toBeVisible()
}
