/**
 * Purpose: Checks that every recording you saved in the fixtures folder can still be used.
 * How it works: Vite loads all the files as text, and each one is opened like the app would. With no
 * files yet, it simply passes. Runs with `pnpm test`, without a browser.
 */
import { expect, it } from 'vitest'
import { recordingFromJson } from './recording'

/** Every recording saved in the fixtures folder, as text. */
const fixtures = import.meta.glob<string>('/fixtures/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
})

it('every fixture is a usable recording', () => {
  for (const [path, text] of Object.entries(fixtures)) {
    const { fps, width, height, frames } = recordingFromJson(text)
    expect(Math.min(fps, width, height), `${path}: frame rate and size`).toBeGreaterThan(0)
    const found = frames.filter((skeleton) => skeleton !== null).length
    expect(found, `${path}: frames with a person in`).toBeGreaterThan(frames.length / 2)
  }
})
