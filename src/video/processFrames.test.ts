/**
 * Purpose: Unit tests for processFrames.ts.
 * How it works: It runs the loop on pretend frames that take different times, then cancels it and
 * makes it fail. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { processFrames } from './processFrames'

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

describe('processFrames', () => {
  it('handles every frame once, in order, and one at a time', async () => {
    const seen: number[] = []
    let running = 0
    await processFrames(
      50,
      async (index) => {
        await pause(index % 3)
        return `frame ${index}`
      },
      async (frame, index) => {
        expect(++running).toBe(1)
        expect(frame).toBe(`frame ${index}`)
        await pause(index % 4)
        seen.push(index)
        running--
      },
      new AbortController().signal,
    )
    expect(seen).toEqual(Array.from({ length: 50 }, (_, i) => i))
  })

  it('stops when cancelled', async () => {
    const controller = new AbortController()
    const seen: number[] = []
    const run = processFrames(
      50,
      async (index) => index,
      async (index) => {
        seen.push(index)
        if (index === 9) controller.abort()
      },
      controller.signal,
    )
    await expect(run).rejects.toThrow()
    expect(seen.length).toBeLessThan(12)
  })

  it('passes on an error from the model', async () => {
    const run = processFrames(
      5,
      async (index) => index,
      async (index) => {
        if (index === 2) throw new Error('model failed')
      },
      new AbortController().signal,
    )
    await expect(run).rejects.toThrow('model failed')
  })
})
