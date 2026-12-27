/**
 * Purpose: Unit tests for recording.ts.
 * How it works: It checks the frame timing over a whole set, then saves a small recording and reads
 * it back. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import {
  frameCount,
  frameIndexAt,
  frameTime,
  recordingFromJson,
  recordingToJson,
  type Recording,
} from './recording'

describe('frame timing', () => {
  it('reads every frame of a 30-second set', () => {
    expect(frameCount(30, 30)).toBe(900)
    expect(frameCount(30, 60)).toBe(1800)
  })

  it('copes with lengths that are not a whole number of frames', () => {
    // 541 frames at 29 per second, as a phone might report it.
    expect(frameCount(18.655172, 29)).toBe(541)
  })

  it('gives rising times that all fall inside the video', () => {
    const times = Array.from({ length: frameCount(10.02, 30) }, (_, i) => frameTime(i, 30))
    expect(times.every((time, i) => i === 0 || time > times[i - 1])).toBe(true)
    expect(times[0]).toBeGreaterThan(0)
    expect(times.at(-1)).toBeLessThan(10.02)
  })

  it('takes evenly spaced frames from a clip filmed at twice the rate', () => {
    for (let i = 0; i < 900; i++) {
      // Frame 2i of a 60 fps clip, well away from where it starts and ends.
      const position = frameTime(i, 30) * 60 - 2 * i
      expect(position).toBeGreaterThan(0.3)
      expect(position).toBeLessThan(0.7)
    }
  })

  it('finds the frame that is showing at any moment', () => {
    for (let i = 0; i < 900; i++) {
      expect(frameIndexAt(frameTime(i, 30), 30, 900)).toBe(i)
      // Browsers report when a frame starts, rounded down to a microsecond.
      expect(frameIndexAt(Math.floor((i / 30) * 1e6) / 1e6, 30, 900)).toBe(i)
    }
  })

  it('stays inside the recording at the very start and end', () => {
    expect(frameIndexAt(-0.1, 30, 900)).toBe(0)
    expect(frameIndexAt(30, 30, 900)).toBe(899)
  })
})

describe('recording files', () => {
  const recording: Recording = {
    clip: 'squat-01.mov',
    view: 'side',
    model: 'mediapipe-full',
    fps: 30,
    width: 1080,
    height: 1920,
    frames: [
      {
        leftHip: { x: 512.34, y: 900.06, visibility: 0.98765 },
        leftKnee: { x: 600, y: 1200, visibility: 1 },
      },
      null,
    ],
  }

  it('come back the same after saving, rounded to a tenth of a pixel', () => {
    expect(recordingFromJson(recordingToJson(recording))).toEqual({
      ...recording,
      frames: [
        {
          leftHip: { x: 512.3, y: 900.1, visibility: 0.988 },
          leftKnee: { x: 600, y: 1200, visibility: 1 },
        },
        null,
      ],
    })
  })

  it('refuse other JSON files', () => {
    expect(() => recordingFromJson('{"hello":"world"}')).toThrow(
      'not a movement analyser recording',
    )
  })
})
