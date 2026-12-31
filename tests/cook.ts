import { expect, type Page } from '@playwright/test'
import { sideChoices, trial } from '../src/research.ts'
import { foods } from '../src/data.ts'
import { tap } from './seeded.ts'

export async function cookPot(page: Page, id: number) {
  const main = trial(id).ingredient
  await tap(page, 'raw:' + main)
  for (const side of sideChoices(id)[0]) await tap(page, 'raw:' + side)
  await tap(page, 'firePot')
  await page.locator('.ladle.hot').waitFor({ timeout: 12000 })
  await tap(page, 'tastePot')
  await expect(page.locator('.resultDish')).toContainText(foods[id].name)
  await tap(page, 'savePot')
  await expect(page.locator('.kitchen')).toHaveAttribute('data-phase', 'saved')
}

export async function cookQueue(page: Page, ids: number[]) {
  for (const [index, id] of ids.entries()) {
    if (index) await tap(page, 'nextPot')
    await cookPot(page, id)
  }
  await tap(page, 'leavePot')
}
