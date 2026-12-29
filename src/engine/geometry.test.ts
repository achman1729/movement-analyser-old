/**
 * Purpose: Unit tests for geometry.ts.
 * How it works: It measures angles whose answers are known, such as a right angle. Runs with
 * `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { angleDeg } from './geometry'

describe('angleDeg', () => {
  it('measures a right angle', () => {
    expect(angleDeg({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90)
  })

  it('measures a straight line as 180°', () => {
    expect(angleDeg({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180)
  })

  it('measures 45°', () => {
    expect(angleDeg({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeCloseTo(45)
  })

  it('gives the same answer whichever way round the outer points go', () => {
    const hip = { x: 3, y: 7 }
    const knee = { x: 1, y: 2 }
    const ankle = { x: 8, y: 1 }
    expect(angleDeg(hip, knee, ankle)).toBeCloseTo(angleDeg(ankle, knee, hip))
  })

  it('returns NaN when an outer point sits on the joint', () => {
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNaN()
  })
})
