/**
 * Purpose: Unit tests for angles.ts.
 * How it works: It measures a made-up skeleton at the bottom of a squat, where the answers are
 * known. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { nearSide, sideAngles } from './angles'
import type { Joint, Skeleton } from './types'

const joint = (x: number, y: number, visibility = 0.9): Joint => ({ x, y, visibility })

// The bottom of a squat filmed from the left: thigh level, shin and torso leaning forward.
// The right side is behind the body, so the model sees it poorly.
const squatBottom: Skeleton = {
  leftShoulder: joint(300, 200),
  leftHip: joint(200, 400),
  leftKnee: joint(400, 400),
  leftAnkle: joint(380, 600),
  rightShoulder: joint(310, 205, 0.3),
  rightHip: joint(210, 405, 0.3),
  rightKnee: joint(410, 405, 0.3),
  rightAnkle: joint(390, 605, 0.3),
}

describe('nearSide', () => {
  it('picks the side the model sees best', () => {
    expect(nearSide(squatBottom)).toBe('left')
  })

  it('picks the right side when that one is clearer', () => {
    const mirrored: Skeleton = {
      leftHip: joint(0, 0, 0.2),
      leftKnee: joint(0, 0, 0.2),
      rightHip: joint(0, 0, 0.9),
      rightKnee: joint(0, 0, 0.9),
    }
    expect(nearSide(mirrored)).toBe('right')
  })
})

describe('sideAngles', () => {
  it('measures knee and hip angles on the near side', () => {
    const angles = sideAngles(squatBottom)
    expect(angles.side).toBe('left')
    expect(angles.knee).toBeCloseTo(84.29, 1)
    expect(angles.hip).toBeCloseTo(63.43, 1)
  })

  it('returns null for angles that use a poorly seen joint', () => {
    const hiddenKnee: Skeleton = { ...squatBottom, leftKnee: joint(400, 400, 0.2) }
    const angles = sideAngles(hiddenKnee)
    expect(angles.side).toBe('left')
    expect(angles.knee).toBeNull()
    expect(angles.hip).toBeNull()
  })
})
