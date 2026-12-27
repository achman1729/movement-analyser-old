/**
 * Purpose: Analyses a whole video. This is what the Analyse button starts.
 * How it works: It starts a pose worker, reads each frame, finds the joints and collects them in a
 * Recording, timing each part on the way. The worker always stops at the end, even after an error
 * or Cancel.
 */
import { frameCount, frameTime, type CameraView, type Recording } from '../engine/recording'
import type { Skeleton } from '../engine/types'
import { fromMediaPipe } from '../pose/mapping'
import type { Delegate, ModelVariant } from '../pose/messages'
import { PoseClient } from '../pose/poseClient'
import { processFrames } from './processFrames'
import { createFrameReader } from './readFrame'

/** What the page chooses before it starts. */
export interface AnalyseOptions {
  /** File name of the video, kept in the recording. */
  clip: string
  variant: ModelVariant
  /** How many frames to read from each second of video. */
  fps: number
  view: CameraView
  /** Called after every frame, to move the progress bar and draw the latest skeleton. */
  onFrame: (done: number, total: number, skeleton: Skeleton | null) => void
}

/** How long everything took, for the Timing panel. */
export interface Timing {
  /** Where the model ran. */
  delegate: Delegate
  /** Average time to find the joints in one frame, in milliseconds. */
  modelMs: number
  /** Average time to read one frame from the video, in milliseconds. */
  readMs: number
  /** From start to finish, including loading the model, in seconds. */
  totalSeconds: number
  /** Frames that were the same as the one before, as far as the browser can tell. */
  repeats: number
}

/** The result: the joints, and how long it took to find them. */
export interface Analysis {
  recording: Recording
  timing: Timing
}

/** The average of a list, or 0 for an empty one. */
const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)

/** Finds the joints in every frame of a loaded video. Aborting the signal stops it straight away. */
export async function analyseVideo(
  video: HTMLVideoElement,
  { clip, variant, fps, view, onFrame }: AnalyseOptions,
  signal: AbortSignal,
): Promise<Analysis> {
  const { videoWidth: width, videoHeight: height, duration } = video
  if (!width || !height || !Number.isFinite(duration)) {
    throw new Error('This video has no size or length the browser can read. Try another clip.')
  }

  // What gets collected along the way.
  const started = performance.now()
  const total = frameCount(duration, fps)
  const frames: (Skeleton | null)[] = []
  const modelTimes: number[] = []
  const readTimes: number[] = []
  let repeats = 0
  /** When the previous frame started, to notice when the same one is read twice. */
  let lastStart: number | null = null

  const pose = new PoseClient()
  // A promise that only ever fails, as soon as Cancel is pressed.
  const cancelled = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })

  /** Loads the model, then takes every frame through it. */
  async function run(): Promise<Delegate> {
    video.pause()
    const delegate = await pose.load(variant)
    const readFrame = createFrameReader(video)

    await processFrames(
      total,
      // Read one frame, and note how long that took.
      async (index) => {
        const readStarted = performance.now()
        const { bitmap, start } = await readFrame(frameTime(index, fps))
        readTimes.push(performance.now() - readStarted)
        if (start !== null && start === lastStart) repeats++
        lastStart = start
        return bitmap
      },
      // Find its joints, then show them on the page.
      async (bitmap, index) => {
        const { landmarks, back, ms } = await pose.detect(bitmap, (index * 1000) / fps)
        // The first frame also warms the model up, so leave it out of the average.
        if (index > 0) modelTimes.push(ms)
        const skeleton = landmarks && fromMediaPipe(landmarks, width, height)
        // Only a side view shows the edge of the back.
        if (skeleton && back && view === 'side') {
          skeleton.back = back.map((point) => point && { x: point.x * width, y: point.y * height })
        }
        frames.push(skeleton)
        onFrame(frames.length, total, skeleton)
      },
      signal,
    )
    return delegate
  }

  try {
    // Whichever comes first: the finished analysis, or Cancel.
    const delegate = await Promise.race([run(), cancelled])
    return {
      recording: { clip, view, model: `mediapipe-${variant}`, fps, width, height, frames },
      timing: {
        delegate,
        modelMs: average(modelTimes),
        readMs: average(readTimes),
        totalSeconds: (performance.now() - started) / 1000,
        repeats,
      },
    }
  } finally {
    // Free the model's memory and go back to the start of the video, whatever happened.
    pose.stop()
    video.currentTime = 0
  }
}
