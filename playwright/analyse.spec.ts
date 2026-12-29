/**
 * Purpose: Browser tests for the parts the unit tests can't reach: loading the model, reading the
 * video and drawing the skeleton.
 * How it works: Playwright uses the app like a person would, with a 3-second clip of one squat.
 * The clip shows a drawn figure, not a real person, so it can safely be in a public project.
 * Runs with `pnpm test:playwright`.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { sideAngles } from '../src/engine/angles'
import { recordingFromJson } from '../src/engine/recording'

/** One squat: 3 seconds at 30 frames per second, with the bottom at 1.5 seconds. */
const CLIP = join(import.meta.dirname, 'drawn-squat-3s.mp4')
const FRAMES = 90
const BOTTOM = { time: 1.51, frame: 46, knee: 62 }

/** Opens the app, chooses the clip and presses Analyse. */
async function startAnalysis(page: Page) {
  await page.goto('/')
  await page.getByLabel('Video').setInputFiles(CLIP)
  await page.getByRole('button', { name: 'Analyse' }).click()
}

test('analyses a clip, replays it and saves the joints', async ({ page }) => {
  await startAnalysis(page)
  // Wait for the result or an error. An error fails the next line, which prints the app's message.
  const problem = page.getByRole('alert')
  const result = page.getByRole('heading', { name: 'Timing' })
  await expect(result.or(problem)).toBeVisible({ timeout: 150_000 })
  expect(await problem.allTextContents()).toEqual([])

  // Jump to the bottom of the squat. The skeleton should follow the video there.
  await page.locator('video').evaluate((video: HTMLVideoElement, time) => {
    video.currentTime = time
  }, BOTTOM.time)
  await expect(page.getByText(`Frame ${BOTTOM.frame} of ${FRAMES}`)).toBeVisible()

  // An empty canvas holds only zeros, so any other number means something was drawn.
  const isDrawn = await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height)
    return pixels?.data.some((value) => value > 0)
  })
  expect(isDrawn, 'skeleton drawn over the video').toBe(true)

  // Save the joints and open the file the way the app would.
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save joints as JSON' }).click()
  const file = await (await download).path()
  const { frames } = recordingFromJson(await readFile(file, 'utf8'))

  // Every frame should have a person in it, with a knee the model can see.
  const knees = frames.flatMap((skeleton) => (skeleton && sideAngles(skeleton).knee) ?? [])
  expect(knees).toHaveLength(FRAMES)
  expect(Math.abs(Math.min(...knees) - BOTTOM.knee)).toBeLessThan(5)
})

test('can be cancelled and started again', async ({ page }) => {
  const progress = page.getByRole('progressbar')
  await startAnalysis(page)
  await expect(progress).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(progress).toBeHidden()

  // A second run has to start with a fresh worker, so check that it gets going again.
  await page.getByRole('button', { name: 'Analyse' }).click()
  await expect(progress).toBeVisible({ timeout: 60_000 })
})

test('says so when it cannot play a file', async ({ page }) => {
  await page.goto('/')
  // Plain text with a video's name, which no browser can play.
  await page.getByLabel('Video').setInputFiles({
    name: 'broken.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('This is not a video.'),
  })
  await expect(page.getByRole('alert')).toContainText("This browser can't play this video")
  await expect(page.getByRole('button', { name: 'Analyse' })).toBeDisabled()
})
