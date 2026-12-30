import { test, expect } from '@playwright/test'
import { Game, type State } from '../src/game.ts'
import { N } from '../src/cloud.ts'

test('Cloud setup, comparison, upload, load, conflict and local reset', async ({ page }) => {
  const key = 'cat-alley:restaurant'
  await page.setViewportSize({ width: 390, height: 844 })
  const action = (id: string) => page.locator('[data-a="' + id + '"]').last()
  const tap = async (id: string) => action(id).tap({ timeout: 6000 })
  let remote: State | null = null,
    serial = 0,
    writes = 0
  const rev = () => (remote ? String(serial).padStart(64, '0') : null)
  const secret = 'browser-test-only'
  await page.route('**/api/nutstore', (route) => {
    const req = route.request()
    const payload = req.postDataJSON()
    expect(payload.password).toBe(secret)
    expect(req.headers()['x-game-sync']).toBe('1')
    if (payload.op === 'read') return route.fulfill({ json: { save: remote, revision: rev() } })
    if (payload.base !== rev()) return route.fulfill({ status: 409, json: {} })
    writes++
    remote = payload.save
    serial++
    return route.fulfill({ json: { revision: rev() } })
  })
  await page.goto('/')
  await tap('settings')
  await tap('tab:2')
  await tap('cloud')
  const connect = async () => {
    await page.fill('#account', 'test@example.invalid')
    await page.fill('#appPassword', secret)
    await tap('cloudConnect')
    await expect(action('cloudUpload')).toBeVisible()
  }
  await connect()
  await expect(page.locator('.syncStatus')).toContainText(N.empty)
  await tap('cloudUpload')
  await tap('cloudCancel')
  expect(writes).toBe(0)
  await tap('cloudUpload')
  await tap('cloudCommit')
  await expect(action('cloudAuto')).toBeVisible()
  await tap('cloudAuto')
  expect(writes).toBe(1)
  expect(JSON.stringify(remote)).not.toContain(secret)
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(secret)
  await tap('settings:2')
  await tap('close')
  await tap('speed')
  await tap('settings')
  await tap('tab:2')
  await tap('cloud')
  await expect(page.locator('.syncStatus')).toContainText(N.scheduled)
  await tap('cloudAuto')
  await expect(page.locator('.syncStatus')).toContainText(N.pending)
  await tap('cloudDisconnect')
  await expect(page.locator('#appPassword')).toHaveValue('')
  remote = new Game().s
  remote.coins = 655
  remote.totals.served = 25
  serial++
  await connect()
  await expect(page.locator('.syncStatus')).toContainText(N.conflict)
  await tap('cloudDownload')
  await tap('cloudCommit')
  await expect(action('cloudAuto')).toBeVisible()
  expect(await page.evaluate((k) => JSON.parse(localStorage[k]).coins, key)).toBe(655)
  serial++
  remote.coins = 1700
  await tap('cloudUpload')
  await tap('cloudCommit')
  await expect(page.locator('.syncStatus')).toContainText(N.changed)
  await expect(action('cloudUpload')).not.toBeVisible()
  expect(writes).toBe(1)
  await tap('cloudRefresh')
  await expect(page.locator('.syncStatus')).toContainText(N.conflict)
  await page.setViewportSize({ width: 844, height: 390 })
  await tap('settings:2')
  await tap('reviewClear')
  await tap('eraseSave')
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull()
  await tap('settings')
  await tap('tab:2')
  await tap('cloud')
  await expect(page.locator('#appPassword')).toHaveValue('')
  expect(writes).toBe(1)
  expect(remote.coins).toBe(1700)
})
