/**
 * Purpose: Downloads MediaPipe's pose models into public/models. They are too big to keep in git.
 * How it works: Run `pnpm models` for lite, full and heavy, or `pnpm models full` for just one. It
 * skips models you already have.
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const VARIANTS = ['lite', 'full', 'heavy']
const BASE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker'
// Google publishes each model under a "latest" folder and a numbered one; try both.
const urlsFor = (variant) => [
  `${BASE}/pose_landmarker_${variant}/float16/latest/pose_landmarker_${variant}.task`,
  `${BASE}/pose_landmarker_${variant}/float16/1/pose_landmarker_${variant}.task`,
]

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const targetDir = join(root, 'public', 'models')
mkdirSync(targetDir, { recursive: true })

// The names typed after "pnpm models", checked for typing mistakes.
const requested = process.argv.slice(2)
const unknown = requested.filter((name) => !VARIANTS.includes(name))
if (unknown.length > 0) {
  console.error(`Unknown model: ${unknown.join(', ')}. Choose from ${VARIANTS.join(', ')}.`)
  process.exit(1)
}
const variants = requested.length > 0 ? requested : VARIANTS

/** Downloads one model, trying each address until one works. */
async function download(variant) {
  const file = join(targetDir, `pose_landmarker_${variant}.task`)
  if (existsSync(file) && statSync(file).size > 0) {
    console.log(`✓ ${variant}: already downloaded`)
    return
  }
  for (const url of urlsFor(variant)) {
    // No connection counts as "didn't work", so the next address still gets a try.
    const response = await fetch(url).catch(() => null)
    if (!response?.ok) continue
    const bytes = Buffer.from(await response.arrayBuffer())
    writeFileSync(file, bytes)
    console.log(`✓ ${variant}: ${(bytes.length / 1e6).toFixed(1)} MB saved to public/models`)
    return
  }
  console.error(`✗ ${variant}: could not download it from Google's model storage.`)
  console.error('  Check your internet connection, or open one of these in a browser:')
  for (const url of urlsFor(variant)) console.error(`  ${url}`)
  // Carry on with the other models, but let the command end as failed.
  process.exitCode = 1
}

for (const variant of variants) {
  await download(variant)
}
