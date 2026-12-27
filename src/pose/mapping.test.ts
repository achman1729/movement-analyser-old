/**
 * Purpose: Unit tests for mapping.ts.
 * How it works: It places a few of MediaPipe's points by hand and checks where the joints end up.
 * Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { angleDeg } from '../engine/geometry'
import { fromMediaPipe, MEDIAPIPE_INDEX, type NormalizedPoint } from './mapping'

/** 33 MediaPipe-style landmarks, with chosen points set and the rest at the origin. */
function landmarks(points: Partial<Record<number, NormalizedPoint>>): NormalizedPoint[] {
  return Array.from({ length: 33 }, (_, i) => ({ x: 0, y: 0, visibility: 0.9, ...points[i] }))
}

describe('fromMediaPipe', () => {
  it('maps MediaPipe point numbers to named joints in pixels', () => {
    const skeleton = fromMediaPipe(
      landmarks({ [MEDIAPIPE_INDEX.leftKnee]: { x: 0.5, y: 0.25, visibility: 0.8 } }),
      1920,
      1080,
    )
    expect(skeleton.leftKnee).toEqual({ x: 960, y: 270, visibility: 0.8 })
  })

  it("keeps angles true on video that isn't square", () => {
    const hip = { x: 0.6, y: 0.4 }
    const knee = { x: 0.5, y: 0.5 }
    const ankle = { x: 0.6, y: 0.6 }
    // On the raw 0–1 values this looks like a right angle...
    expect(angleDeg(hip, knee, ankle)).toBeCloseTo(90)

    const skeleton = fromMediaPipe(
      landmarks({
        [MEDIAPIPE_INDEX.leftHip]: hip,
        [MEDIAPIPE_INDEX.leftKnee]: knee,
        [MEDIAPIPE_INDEX.leftAnkle]: ankle,
      }),
      1920,
      1080,
    )
    const { leftHip, leftKnee, leftAnkle } = skeleton
    if (!leftHip || !leftKnee || !leftAnkle) throw new Error('joints missing')
    // ...but on a 1920×1080 frame the real angle is much smaller.
    expect(angleDeg(leftHip, leftKnee, leftAnkle)).toBeCloseTo(58.72, 1)
  })

  it('skips joints the model did not return', () => {
    const skeleton = fromMediaPipe(landmarks({}).slice(0, 12), 100, 100)
    expect(skeleton.leftShoulder).toBeDefined()
    expect(skeleton.leftKnee).toBeUndefined()
  })
})
