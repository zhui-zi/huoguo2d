import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { N } from '../src/cloud.ts'
import { loginKey } from '../src/cloudLogin.ts'
import { Game, type State } from '../src/game.ts'
import { saveKey } from '../src/save.ts'
import { control, tap, state } from './seeded.ts'

const account = 'player@example.invalid'
const password = 'test-app-password'
const marker = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), loginKey)
const ready = (page: Page) => expect(page.locator('#loading')).toBeHidden({ timeout: 15000 })
const checkbox = (page: Page) => page.locator('#rememberLogin')
const status = (page: Page) => page.locator('.syncStatus')

async function openCloud(page: Page) {
  await tap(page, 'settings')
  await tap(page, 'tab:2')
  await tap(page, 'cloud')
}
async function login(page: Page, remember = true) {
  await expect(checkbox(page)).not.toBeChecked()
  await page.fill('#account', account)
  await page.fill('#appPassword', password)
  if (remember) await checkbox(page).check()
  await tap(page, 'cloudConnect')
}
async function confirm(page: Page, action: string) {
  await tap(page, action)
  await tap(page, 'cloudCommit')
  await expect(control(page, 'cloudAuto')).toBeVisible()
}
async function reload(page: Page) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await ready(page)
}
async function setup(page: Page, initial: State | null = null) {
  const cloud = {
    save: initial,
    reads: 0,
    writes: 0,
    serial: 1,
    error: 0,
    beforeWrite: undefined as (() => void) | undefined,
    hold: undefined as Promise<void> | undefined,
    change(coins: number) {
      this.save = { ...(this.save ?? new Game().s), coins }
      this.serial++
    },
  }
  const rev = () => (cloud.save ? String(cloud.serial).padStart(64, '0') : null)
  await page.context().route('**/api/nutstore', async (route) => {
    const payload = route.request().postDataJSON()
    expect(payload.account).toBe(account)
    expect(payload.password).toBe(password)
    if (payload.op === 'read') {
      cloud.reads++
      if (cloud.hold) await cloud.hold
      if (cloud.error === -1) return route.abort()
      if (cloud.error) return route.fulfill({ status: cloud.error, json: {} })
      return route.fulfill({ json: { revision: rev(), save: cloud.save } })
    }
    cloud.beforeWrite?.()
    if (payload.base !== rev()) return route.fulfill({ status: 409, json: {} })
    cloud.writes++
    cloud.save = payload.save
    cloud.serial++
    return route.fulfill({ json: { revision: rev() } })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await tap(page, 'settings')
  await tap(page, 'tab:2')
  await tap(page, 'save')
  await tap(page, 'cloud')
  return cloud
}

async function records(page: Page) {
  return page.evaluate(
    (key) =>
      new Promise<{ keys: string[]; extractable: boolean; algo: string; iv: number; encrypted: boolean }[]>(
        (resolve, reject) => {
          const request = indexedDB.open(key)
          request.onerror = () => reject(Error())
          request.onsuccess = () => {
            const db = request.result
            const rows = db.transaction('logins').objectStore('logins').getAll()
            rows.onsuccess = () =>
              resolve(
                rows.result.map((r) => ({
                  keys: Object.keys(r).sort(),
                  extractable: r.key.extractable,
                  algo: r.key.algorithm.name,
                  iv: r.iv.length,
                  encrypted: r.ciphertext instanceof ArrayBuffer,
                })),
              )
            db.close()
          }
        },
      ),
    loginKey,
  )
}

test('An opted-in login restores after closing the tab and reconciles either side before play', async ({
  page,
  context,
}) => {
  const cloud = await setup(page)
  await login(page)
  await expect(status(page)).toHaveText(N.empty)
  await expect(checkbox(page)).toBeChecked()
  expect(cloud.writes).toBe(0)
  await confirm(page, 'cloudUpload')
  await tap(page, 'cloudAuto')
  expect((await marker(page)).auto).toBe(true)
  expect(await records(page)).toEqual([
    { keys: ['ciphertext', 'iv', 'key'], extractable: false, algo: 'AES-GCM', iv: 12, encrypted: true },
  ])
  const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  for (const secret of [account, password]) {
    expect(storage).not.toContain(secret)
    expect(JSON.stringify(cloud.save)).not.toContain(secret)
  }
  const download = page.waitForEvent('download')
  await tap(page, 'export')
  const exported = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(exported).toEqual(await state(page))
  await page.close()
  cloud.change(938)
  const next = await context.newPage()
  await next.setViewportSize({ width: 844, height: 390 })
  await next.goto('/')
  await ready(next)
  expect((await state(next)).coins).toBe(938)
  expect(await next.evaluate((k) => JSON.parse(localStorage[k + ':backup']).coins, saveKey)).toBe(180)
  expect(cloud.writes).toBe(1)
  expect(cloud.reads).toBe(2)
  await openCloud(next)
  await expect(checkbox(next)).toBeChecked()
  await expect(control(next, 'cloudAuto')).toHaveClass(/green/)
  await tap(next, 'cloudAuto')
  await tap(next, 'settings:2')
  await tap(next, 'close')
  await tap(next, 'speed')
  const speed = (await state(next)).speed
  expect(speed).not.toBe(cloud.save!.speed)
  await reload(next)
  expect(cloud.save!.speed).toBe(speed)
  expect(cloud.writes).toBe(2)
  await reload(next)
  expect(cloud.writes).toBe(2)
  expect(cloud.reads).toBe(4)
  await openCloud(next)
  await expect(control(next, 'cloudAuto')).not.toHaveClass(/green/)
  await tap(next, 'cloudDisconnect')
  await expect(next.locator('#appPassword')).toHaveValue('')
  expect(await marker(next)).toBeNull()
  await expect.poll(() => records(next)).toEqual([])
  await reload(next)
  expect(cloud.reads).toBe(4)
})

test('Divergent saves require a choice and a concurrent cloud edit stops startup upload', async ({
  page,
}) => {
  const cloud = await setup(page)
  await login(page)
  await confirm(page, 'cloudUpload')
  await tap(page, 'settings:2')
  await tap(page, 'close')
  await tap(page, 'speed')
  const local = await state(page)
  cloud.change(815)
  await reload(page)
  await expect(status(page)).toHaveText(N.both)
  expect(await state(page)).toEqual(local)
  expect(cloud.writes).toBe(1)
  await confirm(page, 'cloudDownload')
  expect((await state(page)).coins).toBe(815)
  await tap(page, 'settings:2')
  await tap(page, 'close')
  await tap(page, 'speed')
  cloud.beforeWrite = () => cloud.change(977)
  await reload(page)
  expect(cloud.save!.coins).toBe(977)
  expect(cloud.writes).toBe(1)
  expect((await state(page)).coins).toBe(815)
  await openCloud(page)
  await expect(status(page)).toHaveText(N.changed)
  await expect(control(page, 'cloudUpload')).toHaveCount(0)
})

test('Remember is optional, can be enabled in-session, and never chooses a first save', async ({ page }) => {
  const cloud = await setup(page, { ...new Game().s, coins: 957 })
  await login(page, false)
  await expect(status(page)).toHaveText(N.conflict)
  expect(await marker(page)).toBeNull()
  await reload(page)
  expect(cloud.reads).toBe(1)
  await openCloud(page)
  await login(page, false)
  await expect(status(page)).toHaveText(N.conflict)
  await checkbox(page).check()
  await expect.poll(() => marker(page)).toBeTruthy()
  await reload(page)
  await expect(status(page)).toHaveText(N.conflict)
  expect(cloud.writes).toBe(0)
  expect((await state(page)).coins).toBe(180)
  await checkbox(page).uncheck()
  await expect.poll(() => records(page)).toEqual([])
  await expect(control(page, 'cloudDownload')).toBeVisible()
  expect(await marker(page)).toBeNull()
  await reload(page)
  expect(cloud.reads).toBe(3)
})

test('Network trouble and skipped reads retain the login while revoked access forgets it', async ({
  page,
}) => {
  const cloud = await setup(page)
  await login(page)
  await confirm(page, 'cloudUpload')
  cloud.change(771)
  cloud.error = -1
  await reload(page)
  expect((await state(page)).coins).toBe(180)
  expect(await marker(page)).toBeTruthy()
  cloud.error = 0
  let release!: () => void
  cloud.hold = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect.poll(() => cloud.reads).toBe(3)
  await page.getByRole('button', { name: N.playLocal }).tap()
  await ready(page)
  release()
  await openCloud(page)
  await expect(status(page)).toHaveText(N.skip)
  expect((await state(page)).coins).toBe(180)
  await reload(page)
  expect((await state(page)).coins).toBe(771)
  cloud.error = 401
  await reload(page)
  await openCloud(page)
  await expect(page.locator('[role="alert"]')).toHaveText(N.authRetry)
  await expect(page.locator('#appPassword')).toHaveValue('')
  await expect.poll(() => records(page)).toEqual([])
  expect(await marker(page)).toBeNull()
  await login(page)
  await expect(page.locator('[role="alert"]')).toHaveText(N.auth)
  expect(await marker(page)).toBeNull()
  expect(cloud.writes).toBe(1)
})

test('Refused browser storage keeps the manual session without a plaintext fallback', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined })
  })
  const cloud = await setup(page)
  await login(page)
  await expect(status(page)).toHaveText(N.rememberFailed)
  await expect(checkbox(page)).not.toBeChecked()
  expect(await marker(page)).toBeNull()
  await confirm(page, 'cloudUpload')
  await reload(page)
  expect(cloud.reads).toBe(1)
  expect(cloud.writes).toBe(1)
})

for (const action of ['erase', 'import'])
  test(action + ' removes remembered access and leaves cloud data intact', async ({ page }) => {
    const cloud = await setup(page)
    await login(page)
    await confirm(page, 'cloudUpload')
    await tap(page, 'settings:2')
    if (action === 'erase') {
      await tap(page, 'reviewClear')
      await tap(page, 'eraseSave')
    } else {
      const s = { ...new Game().s, coins: 422 }
      await page.locator('#import').setInputFiles({
        name: 'save.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(s)),
      })
      await expect(page.locator('.panel')).toContainText(N.importNote)
      await tap(page, 'confirm')
    }
    expect(await marker(page)).toBeNull()
    await expect.poll(() => records(page)).toEqual([])
    await reload(page)
    expect(cloud.writes).toBe(1)
    expect(cloud.reads).toBe(1)
    expect(cloud.save!.coins).toBe(180)
    const local = await state(page)
    if (action === 'erase') expect(local).toBeNull()
    else expect(local.coins).toBe(422)
  })

test('A recovered backup cannot overwrite a confirmed cloud save on the next launch', async ({ page }) => {
  const cloud = await setup(page)
  await login(page)
  await confirm(page, 'cloudUpload')
  const other = await page.context().newPage()
  await page.close()
  // Install a damaged primary record before any client script runs.
  await other.addInitScript((key) => {
    if (localStorage.getItem(key + ':recovery')) return
    const old = JSON.parse(localStorage[key])
    localStorage[key + ':backup'] = JSON.stringify({ ...old, coins: 51 })
    localStorage[key] = 'corrupt-test-data'
  }, saveKey)
  await other.goto('/')
  await ready(other)
  await expect(status(other)).toHaveText(N.conflict)
  expect(cloud.writes).toBe(1)
  await tap(other, 'settings:2')
  await tap(other, 'save')
  await reload(other)
  expect(cloud.writes).toBe(1)
  expect(cloud.save!.coins).toBe(180)
  expect((await state(other)).coins).toBe(51)
  await expect(status(other)).toHaveText(N.conflict)
  await confirm(other, 'cloudDownload')
  expect((await state(other)).coins).toBe(180)
})

test('An empty cloud still requires consent after reopening and unreadable saved credentials are retired', async ({
  page,
}) => {
  const cloud = await setup(page)
  await login(page)
  await expect(status(page)).toHaveText(N.empty)
  await reload(page)
  await expect(status(page)).toHaveText(N.empty)
  expect(cloud.writes).toBe(0)
  await page.evaluate(
    (key) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.deleteDatabase(key)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(Error())
      }),
    loginKey,
  )
  await reload(page)
  await openCloud(page)
  await expect(page.locator('[role="alert"]')).toHaveText(N.rememberLost)
  await expect(checkbox(page)).not.toBeChecked()
  expect(cloud.reads).toBe(2)
  expect(await marker(page)).toBeNull()
})

test('A second tab changing the save during startup prevents a stale restore', async ({ page, context }) => {
  const cloud = await setup(page)
  await login(page)
  await confirm(page, 'cloudUpload')
  cloud.change(400)
  let release!: () => void
  cloud.hold = new Promise<void>((resolve) => {
    release = resolve
  })
  const other = await context.newPage()
  await other.goto('/', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => cloud.reads).toBe(2)
  try {
    await tap(page, 'settings:2')
    await tap(page, 'close')
    await tap(page, 'speed')
    await expect(other.locator('#loading')).toContainText(N.activeTab)
  } finally {
    release()
  }
  const current = await state(page)
  expect(current.coins).toBe(180)
  await other.close()
  expect(await state(page)).toEqual(current)
  expect(cloud.writes).toBe(1)
})

test('Other tabs respect upload preference changes and disconnect without reusing the login', async ({
  page,
  context,
}) => {
  const cloud = await setup(page)
  await login(page)
  await confirm(page, 'cloudUpload')
  const other = await context.newPage()
  await other.goto('/')
  await ready(other)
  await openCloud(other)
  await expect(control(other, 'cloudAuto')).not.toHaveClass(/green/)
  await tap(page, 'cloudAuto')
  await expect(control(other, 'cloudAuto')).toHaveClass(/green/)
  await tap(other, 'cloudRefresh')
  await expect(status(other)).toHaveText(N.ok)
  await tap(page, 'cloudDisconnect')
  await expect(other.locator('#appPassword')).toHaveValue('')
  await reload(other)
  expect(cloud.reads).toBe(3)
  expect(cloud.writes).toBe(1)
})
