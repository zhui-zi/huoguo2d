import { defineConfig } from '@playwright/test'
const baseURL = process.env.GAME_URL || 'http://127.0.0.1:5282'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 60000,
  workers: 2,
  use: {
    baseURL,
    hasTouch: true,
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
  },
  webServer: process.env.GAME_URL
    ? undefined
    : {
        command: 'npm run build && npx vite preview --host 127.0.0.1 --port 5282 --strictPort',
        url: baseURL,
        reuseExistingServer: true,
      },
})
