import { expect, test } from '@playwright/test'
import { open, state, tap } from './seeded.ts'

for (const offline of [false, true]) {
  test(
    'A returning guest keeps the same order and portrait ' +
      (offline ? 'without extra art' : 'across reloads'),
    async ({ page }) => {
      if (offline) await page.route('**/wardrobe*.webp*', (route) => route.abort())
      await open(page, (s) => {
        s.patrons[0] = 1
        s.queue = [0]
      })
      await tap(page, 'seat')
      const diner = (await state(page)).tables[1]
      expect(diner.outfit).toBe(2)
      expect(diner.companion).toBeGreaterThanOrEqual(0)
      await tap(page, 'table:1')
      const portrait = page.locator('.orderGuest .guestLook')
      if (offline) {
        await expect(portrait.locator('img')).toBeVisible()
        await expect
          .poll(() => portrait.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
          .toBeGreaterThan(0)
      } else {
        await expect(portrait).toHaveCSS('background-image', /wardrobe12(?:-[\w-]+)?\.webp/)
        await expect(portrait).toHaveCSS('background-size', '300% 100%')
        await expect(portrait.locator('img')).toBeHidden()
      }
      await tap(page, 'dish:0')
      await page.reload()
      await tap(page, 'table:1')
      await expect(portrait).toBeVisible()
      expect((await state(page)).tables[1]).toMatchObject({
        outfit: 2,
        companion: diner.companion,
        order: [0],
      })
    },
  )
}
