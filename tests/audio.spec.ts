import { expect, test, type Page } from '@playwright/test'
import { control, open, tap } from './seeded.ts'

type Probe = {
  media: number
  sessions: string[]
  starts: { loop: boolean; offset: number }[]
  contexts: AudioContext[]
}

declare global {
  interface Window {
    gameProbe: Probe
  }
}

async function listen(page: Page, policy: 'ambient' | 'denied' | 'unavailable' = 'ambient') {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('.mp3')) requests.push(r.url().split('/').pop()!)
  })
  await page.addInitScript((policy) => {
    const events: Probe = { media: 0, sessions: [], starts: [], contexts: [] }
    window.gameProbe = events
    const original = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      events.media++
      return original.call(this)
    }
    if (policy === 'unavailable') {
      for (const key of ['AudioContext', 'webkitAudioContext'])
        Object.defineProperty(window, key, { value: undefined, configurable: true })
      return
    }
    if (!window.AudioContext) return
    Object.defineProperty(navigator, 'audioSession', {
      configurable: true,
      value: {
        set type(value: string) {
          events.sessions.push(value)
          if (policy === 'denied') throw Error('Unsupported policy')
        },
      },
    })
    window.AudioContext = class extends AudioContext {
      constructor() {
        super()
        events.contexts.push(this)
        events.sessions.push('opened')
      }
      createBufferSource() {
        const source = super.createBufferSource()
        const start = source.start.bind(source)
        source.start = (when, offset, duration) => {
          events.starts.push({ loop: source.loop, offset: offset ?? 0 })
          start(when, offset, duration)
        }
        return source
      }
    }
  }, policy)
  return requests
}

const events = (page: Page) =>
  page.evaluate(() => {
    const { media, starts, sessions, contexts } = window.gameProbe
    return {
      media,
      starts,
      sessions,
      tracks: starts.filter((s) => s.loop),
      states: contexts.map((c) => c.state),
    }
  })

test('Silent games and browsers without Web Audio never acquire media playback', async ({ page }) => {
  const requests = await listen(page, 'unavailable')
  await open(page)
  await tap(page, 'settings')
  await tap(page, 'music')
  await tap(page, 'sound')
  await tap(page, 'close')
  await tap(page, 'pause')
  expect(requests).toEqual([])
  expect(await events(page)).toMatchObject({ media: 0, states: [], starts: [] })
  await expect(page.locator('.pauseBanner')).toBeVisible()
})

test('Another tab keeps playing through game interactions, pause, resume and mute', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Requires real Web Audio and concurrent MP3 playback')
  const player = await page.context().newPage()
  await player.route('**/audio-check', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<audio src="/music.mp3" loop></audio><button>Play</button>',
    }),
  )
  await player.goto('/audio-check')
  await player.evaluate(() => {
    const audio = document.querySelector('audio')!
    audio.onpause = () => (document.title = 'paused')
    document.querySelector('button')!.onclick = () => audio.play()
  })
  await player.locator('button').tap()
  const position = () => player.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime)
  await expect.poll(position).toBeGreaterThan(0.04)
  const first = await position()
  await page.bringToFront()
  const requests = await listen(page)
  await open(page, (s) => {
    s.sound = s.music = true
  })
  expect(requests).toEqual([])
  expect((await events(page)).states).toEqual([])
  await tap(page, 'settings')
  await expect.poll(async () => (await events(page)).tracks.length).toBe(1)
  await tap(page, 'sound')
  await tap(page, 'close')
  await tap(page, 'speed')
  expect(await events(page)).toMatchObject({
    media: 0,
    sessions: ['ambient', 'opened'],
    states: ['running'],
    tracks: [{ loop: true, offset: 0 }],
  })
  await control(page, 'pause').tap()
  await expect.poll(async () => (await events(page)).states).toEqual(['closed'])
  await page.locator('.pauseBanner').tap()
  await expect.poll(async () => (await events(page)).tracks.length).toBe(2)
  expect((await events(page)).tracks[1].offset).toBeGreaterThan(0)
  await tap(page, 'settings')
  await tap(page, 'music')
  await tap(page, 'close')
  await expect.poll(async () => (await events(page)).states).toEqual(['closed', 'closed'])
  expect((await events(page)).media).toBe(0)
  await expect.poll(position).toBeGreaterThan(first + 0.25)
  expect(await player.title()).not.toBe('paused')
  expect(await player.locator('audio').evaluate((el) => (el as HTMLAudioElement).paused)).toBe(false)
  await player.close()
})

test('Effects release idle output, tolerate a denied policy and wait for a gesture after hiding', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Requires Web Audio')
  const requests = await listen(page, 'denied')
  await open(page)
  await tap(page, 'settings')
  expect(requests).toEqual([])
  expect((await events(page)).states).toEqual([])
  await tap(page, 'sound')
  await tap(page, 'close')
  await expect.poll(async () => (await events(page)).starts.length).toBe(1)
  await expect.poll(async () => (await events(page)).states).toEqual(['suspended'])
  await tap(page, 'speed')
  await expect.poll(async () => (await events(page)).starts.length).toBe(2)
  expect(requests).toEqual(['tap.mp3'])
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(async () => (await events(page)).states).toEqual(['closed'])
  await tap(page, 'settings')
  await expect.poll(async () => (await events(page)).starts.length).toBe(3)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  await expect.poll(async () => (await events(page)).states).toEqual(['closed', 'closed'])
  expect((await events(page)).media).toBe(0)
})

test('Muting while a track is decoding cannot start a late loop', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Requires Web Audio')
  await listen(page)
  await page.addInitScript(() => {
    const decode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = async function (data) {
      const buffer = await decode.call(this, data)
      document.title = 'decoding'
      await new Promise<void>((resolve) =>
        window.addEventListener('finish-decode', () => resolve(), { once: true }),
      )
      document.title = 'decoded'
      return buffer
    }
  })
  await open(page, (s) => {
    s.music = true
  })
  await tap(page, 'settings')
  await expect(page).toHaveTitle('decoding')
  await tap(page, 'music')
  await page.evaluate(() => window.dispatchEvent(new Event('finish-decode')))
  await expect(page).toHaveTitle('decoded')
  expect(await events(page)).toMatchObject({ media: 0, starts: [], states: ['closed'] })
})
