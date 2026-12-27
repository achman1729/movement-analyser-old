/**
 * Purpose: Settings for the browser tests in this folder. The unit tests don't use them.
 * How it works: Playwright builds the app, serves it, opens it in Chrome and runs every *.spec.ts
 * file here. The report lands in playwright/report.
 */
import { defineConfig, devices } from '@playwright/test'

const address = 'http://localhost:4180'

// https://playwright.dev/docs/test-configuration
export default defineConfig({
  // Without a graphics card, as on GitHub, even a 3-second clip takes a while.
  timeout: 180_000,
  // One test at a time, because each one keeps the computer busy.
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  outputDir: 'results',
  use: {
    baseURL: address,
    // When a test fails, keep a step-by-step record of what the page did.
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chrome', use: devices['Desktop Chrome'] }],
  // Test the built app, because that's the version people use.
  webServer: {
    command: 'pnpm build && pnpm preview --port 4180 --strictPort',
    // These commands belong to the project, one folder up.
    cwd: '..',
    url: address,
    timeout: 120_000,
  },
})
