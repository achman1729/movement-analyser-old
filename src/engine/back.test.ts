/**
 * Purpose: Unit tests for back.ts.
 * How it works: It traces a simple made-up body, so the answer is known, and checks that the line
 * survives saving and loading. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { traceBack } from './back'
import { recordingFromJson, recordingToJson, type Recording } from './recording'
import type { Skeleton } from './types'

const joint = (x: number, y: number) => ({ x, y, visibility: 1 })

/** Standing side-on and facing right, with the shoulder straight above the hip. */
const standing: Skeleton = {
  leftShoulder: joint(100, 100),
  leftHip: joint(100, 200),
  leftHeel: joint(95, 400),
  leftToe: joint(125, 400),
}

/** A body from x = 71 to x = 119. */
const isBody = (x: number) => x > 70 && x < 120

describe('traceBack', () => {
  it('follows the edge of the body from shoulder height to hip height', () => {
    const back = traceBack(standing, isBody)
    expect(back?.[0]).toEqual({ x: 71, y: 100 })
    expect(back?.at(-1)).toEqual({ x: 71, y: 200 })
  })

  it('looks on the other side when the lifter faces left', () => {
    const back = traceBack({ ...standing, leftToe: joint(65, 400) }, isBody)
    expect(back?.[0]).toEqual({ x: 119, y: 100 })
  })

  it('looks square to the torso when the lifter leans forward', () => {
    // From shoulder to hip is 80 pixels back and 60 down, and the body ends 20 pixels behind that.
    const leaning = { ...standing, leftShoulder: joint(180, 140) }
    const back = traceBack(leaning, (x, y) => (180 - x) * 0.6 + (140 - y) * 0.8 < 20.5)
    expect(back?.[0]?.x).toBeCloseTo(180 - 20 * 0.6)
    expect(back?.[0]?.y).toBeCloseTo(140 - 20 * 0.8)
  })

  it('is not fooled by a gap in the middle of the body', () => {
    const back = traceBack(standing, (x) => isBody(x) && Math.abs(x - 90) > 3)
    expect(back?.[0]).toEqual({ x: 71, y: 100 })
  })

  it('leaves out points where it finds no edge', () => {
    // Everything above y = 150 counts as body, as if someone stood right behind the lifter.
    const back = traceBack(standing, (x, y) => y < 150 || isBody(x))
    expect(back?.[0]).toBeNull()
    expect(back?.at(-1)).toEqual({ x: 71, y: 200 })
  })
})

describe('the back line in a recording file', () => {
  const recording: Recording = {
    clip: 'squat-01.mp4',
    view: 'side',
    model: 'mediapipe-full',
    fps: 30,
    width: 1080,
    height: 1920,
    frames: [{ ...standing, back: [{ x: 71, y: 100 }, null] }, null],
  }

  it('comes back the same after saving', () => {
    expect(recordingFromJson(recordingToJson(recording))).toEqual(recording)
  })

  it('can be missing, as in older files', () => {
    const { backLines, ...older } = JSON.parse(recordingToJson(recording))
    expect(backLines).toHaveLength(2)
    expect(recordingFromJson(JSON.stringify(older)).frames).toEqual([standing, null])
  })
})
