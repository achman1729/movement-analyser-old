# Week 3 guide


Week 3 makes the joints steady, follows five angles through the whole set, and checks the knee angle against ones you measure yourself. That finishes Epics 5, 6 and 7 of the [build plan](./build-plan.md).

These steps were followed word for word on your project as it was on 29 December 2026, up to the last commit. Four short clips cut from your own video stood in for the filming, and a local stand-in for GitHub took the pull requests. Three things couldn’t be tried beforehand: Safari itself, GitHub, and Playwright’s browser downloads.

## Before you start

You need the finished project from the [Week 2 guide](./week-2.md), and:

- **Epics 1 to 4 in `release`.** Do Steps 1 and 2 of the [release plan](./release-plan.md#step-1-merge-epics-1-and-2) first.
- **Clean git.** Run `git status`. If it lists changes you want to keep, commit them on a branch of their own first.
- **`pnpm dev` stopped.** Press Ctrl+C, and run every command in the `movement-analyser` folder.
- **Bright tape for Step 8.** Strips on your hip, knee and ankle make it easy to tap the same spots every time.

Each epic gets its own branch and goes into `release` when it’s finished. Steps 1 and 2 finish Epic 5, Steps 3 to 7 build Epic 6, and Steps 8 and 9 are Epic 7. After Step 2, the app won’t run until the end of Step 4, because the new files depend on each other.

Filming takes the longest, so start early. Step 8 needs at least 4 clips, and the build plan aims for 10.

## How it fits together

![Your own measurements correct the knee angle](./drawings/week-3.svg)

The top row happens to every clip you analyse. The bottom row is Steps 8 and 9, where you check the app against your own eye.

## Step 1: Start Epic 5

Two of Epic 5’s three features are done: the browser tests are written, and they pass on GitHub. What’s left is Safari, so create the epic’s branch and one for that feature:

```bash
git fetch origin
git switch -c epic/test-in-real-browsers origin/release
git push -u origin epic/test-in-real-browsers
git switch -c feature/check-app-in-safari
```

Run the browser tests on your laptop too, before you change anything. The first line downloads the Chrome that Playwright controls:

```bash
pnpm exec playwright install chromium
pnpm test:playwright
```

It should end with `3 passed`.

`squat-01.json` is in the project’s main folder, where no test reads it. It was also made with the Heavy model at 60 frames per second, while your fixtures should all use the same settings. Delete it, because Step 8 makes a new one:

```bash
git rm squat-01.json
git commit -m "Remove a recording that no test reads"
```

## Step 2: Make Safari reliable

In Week 2, Safari’s engine sometimes lost you. The app handed each picture to the worker as an `ImageBitmap`. When the worker passed one on to the model, that engine left the picture out, so the model saw an empty or an older one. Now the app hands over plain pixels, and those arrived every time:

| On 3 seconds of your first clip | Week 2’s app | With this step |
| --- | --- | --- |
| Runs | 4 | 16 |
| Frames it found you in | None in one run, all 90 in the others | All 90 in every run |
| Knee at the bottom, 60° in Chrome | 62°, 69° and 69° | 59° or 60° |

This was Safari’s engine on Linux, because Safari itself only runs on Apple’s devices. The engine’s bug list has a [similar bug](https://www2.webkit.org/show_bug.cgi?id=278908) for its Linux versions only, so your Safari may never have had it. The check at the end of this step settles that.

Replace `src/pose/messages.ts` with:

```ts
/**
 * Purpose: The messages the page and the pose worker send each other.
 * How it works: A worker runs apart from the page and shares no variables with it, so everything
 * travels as a message. Both sides use these types, so TypeScript catches any mismatch.
 */
import type { NormalizedPoint } from './mapping'

/** MediaPipe's three model sizes. A bigger one is slower but more accurate. */
export type ModelVariant = 'lite' | 'full' | 'heavy'
/** Where the model runs: on the graphics card or on the processor. */
export type Delegate = 'GPU' | 'CPU'

/**
 * One frame as plain pixels: red, green, blue and opacity for each. An ImageBitmap would be the
 * obvious choice, but some versions of Safari's engine lose the picture when a worker passes one on
 * to the model.
 */
export interface FramePixels {
  width: number
  height: number
  data: ArrayBuffer
}

/** What the page sends to the pose worker. */
export type PoseRequest =
  | { type: 'load'; variant: ModelVariant }
  | { type: 'detect'; pixels: FramePixels; timestampMs: number }

/** What the worker sends back: exactly one reply per request. */
export type PoseReply =
  | { type: 'loaded'; delegate: Delegate }
  | {
      type: 'detected'
      /** MediaPipe's 33 points, or null when it found nobody. */
      landmarks: NormalizedPoint[] | null
      /** The edge of the back, on the same 0–1 scale as the landmarks. */
      back: (NormalizedPoint | null)[] | null
      /** How long it took, in milliseconds. */
      ms: number
    }
  | { type: 'failed'; message: string }
```

Replace `src/video/readFrame.ts` with this. It also makes the pictures a little smaller, which leaves less to pass around:

```ts
/**
 * Purpose: Reads still pictures out of a video, each at an exact time.
 * How it works: It moves the video to a time, waits until the new picture is up, draws it on a
 * hidden canvas and takes the pixels, which can be handed to the pose worker.
 */
import type { FramePixels } from '../pose/messages'

/**
 * Longest side of the frames handed to the model, in pixels. It works on 256 × 256 crops anyway: on
 * a test clip, 960 gave the same knee angle as 1280 to within about 1°, with little more than half
 * the pixels to pass around.
 */
const MAX_SIDE = 960

/** One picture from the video. */
export interface VideoFrameImage {
  pixels: FramePixels
  /** When this frame starts in the video, in seconds, or null if the browser didn't say. */
  start: number | null
}

/** Waits a while, then gives null. */
const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(resolve, ms, null))

/** Returns a function that reads the frame at a given time, shrunk to a size the model can use. */
export function createFrameReader(
  video: HTMLVideoElement,
): (time: number) => Promise<VideoFrameImage> {
  // One small canvas is reused for every frame. A video that is already small keeps its size.
  const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  // The pixels are read back for every frame, so ask for a canvas that is quick at that.
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser could not create a canvas to read the video with.')

  // How many frames in a row the browser showed without announcing them.
  let misses = 0

  return async (time) => {
    // Start listening before moving the video, or a fast browser could finish first.
    const seeked = new Promise((resolve) => {
      video.addEventListener('seeked', resolve, { once: true })
    })
    const shown = new Promise<number>((resolve) => {
      video.requestVideoFrameCallback((_now, frame) => resolve(frame.mediaTime))
    })
    video.currentTime = time
    await seeked
    // "Seeked" can fire before the new picture is up, so wait for the picture as well. Some
    // browsers don't announce it while paused: after three misses, just pause for a moment.
    const start = await Promise.race([shown, wait(misses < 3 ? 250 : 30)])
    misses = start === null ? misses + 1 : 0

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const { width, height, data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { pixels: { width, height, data: data.buffer }, start }
  }
}
```

Replace `src/pose/poseClient.ts` with:

```ts
/**
 * Purpose: Lets the page use the pose worker as if it were an ordinary object.
 * How it works: Each method sends one message and returns a promise, which settles when the reply
 * arrives. Replies carry no number, so only one request can be open at a time.
 */
import type { NormalizedPoint } from './mapping'
import type { Delegate, FramePixels, ModelVariant, PoseReply, PoseRequest } from './messages'

/** The page's side of the conversation with the pose worker. */
export class PoseClient {
  // Vite finds the worker through this exact pattern and gives it a file of its own.
  private readonly worker = new Worker(new URL('./pose.worker.ts', import.meta.url), {
    type: 'module',
  })

  /** Loads a model. Resolves with where it runs: the GPU or the CPU. */
  async load(variant: ModelVariant): Promise<Delegate> {
    const reply = await this.ask({ type: 'load', variant })
    if (reply.type !== 'loaded') throw new Error(`Unexpected reply: ${reply.type}`)
    return reply.delegate
  }

  /** Finds the joints in one frame. Timestamps must rise from frame to frame. */
  async detect(
    pixels: FramePixels,
    timestampMs: number,
  ): Promise<{
    landmarks: NormalizedPoint[] | null
    back: (NormalizedPoint | null)[] | null
    ms: number
  }> {
    // Listing the data hands it over to the worker instead of copying it.
    const reply = await this.ask({ type: 'detect', pixels, timestampMs }, [pixels.data])
    if (reply.type !== 'detected') throw new Error(`Unexpected reply: ${reply.type}`)
    return reply
  }

  /** Stops the worker at once and frees the model's memory. */
  stop(): void {
    this.worker.terminate()
  }

  /** Sends one message and waits for the reply. The transfer list is handed over, not copied. */
  private ask(request: PoseRequest, transfer: Transferable[] = []): Promise<PoseReply> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = ({ data }: MessageEvent<PoseReply>) => {
        if (data.type === 'failed') reject(new Error(data.message))
        else resolve(data)
      }
      // This catches errors the worker can't report itself, such as a file that won't load.
      this.worker.onerror = (event) =>
        reject(new Error(event.message || 'The pose worker could not start.'))
      this.worker.postMessage(request, transfer)
    })
  }
}
```

Replace `src/pose/pose.worker.ts` with:

```ts
/**
 * Purpose: Runs the pose model apart from the page, so scrolling and Cancel keep working.
 * How it works: It waits for a message from poseClient.ts, loads a model or finds the joints in one
 * frame, and sends back exactly one reply. If something goes wrong, the reply says what.
 */
import type { MPMask, PoseLandmarker } from '@mediapipe/tasks-vision'
import { traceBack } from '../engine/back'
import { loadPoseLandmarker } from './landmarker'
import { fromMediaPipe, type NormalizedPoint } from './mapping'
import type { PoseReply, PoseRequest } from './messages'

/** The parts of a worker's global scope used here. TypeScript only knows the page's version. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<PoseRequest>) => void) | null
  postMessage(reply: PoseReply): void
}
const scope = self as unknown as WorkerScope

/** The loaded model. It stays in memory between frames. */
let landmarker: PoseLandmarker | undefined

/** Traces the back in the body mask, which gives the chance that each pixel is the person. */
function findBack(landmarks: NormalizedPoint[], mask: MPMask): (NormalizedPoint | null)[] | null {
  const { width, height } = mask
  // One number per pixel, row by row, from 0 (background) to 1 (person).
  const chances = mask.getAsFloat32Array()
  const back = traceBack(fromMediaPipe(landmarks, width, height), (x, y) => {
    const inside = x >= 0 && x < width && y >= 0 && y < height
    return inside && chances[Math.floor(y) * width + Math.floor(x)] > 0.5
  })
  // Send the line on the same 0–1 scale as the landmarks, so the page can treat both alike.
  return back && back.map((point) => point && { x: point.x / width, y: point.y / height })
}

/** Does what one message asks and returns the reply to it. */
async function answer(request: PoseRequest): Promise<PoseReply> {
  if (request.type === 'load') {
    const loaded = await loadPoseLandmarker(request.variant)
    landmarker = loaded.landmarker
    return { type: 'loaded', delegate: loaded.delegate }
  }

  if (!landmarker) throw new Error('The pose model has not loaded yet.')
  const { pixels, timestampMs } = request
  const image = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height)
  const start = performance.now()
  const result = landmarker.detectForVideo(image, timestampMs)
  // The model returns a list of people. It looks for one, so take the first.
  const landmarks = result.landmarks[0] ?? null
  const mask = result.segmentationMasks?.[0]
  const back = landmarks && mask ? findBack(landmarks, mask) : null
  const ms = performance.now() - start
  // Masks are big, so give their memory back straight away.
  result.close()
  return { type: 'detected', landmarks, back, ms }
}

// Answer every message, and turn any error into a "failed" reply so the page isn't left waiting.
scope.onmessage = (event) => {
  answer(event.data).then(
    (reply) => scope.postMessage(reply),
    (error: unknown) =>
      scope.postMessage({
        type: 'failed',
        message: error instanceof Error ? error.message : String(error),
      }),
  )
}
```

Replace `src/engine/recording.ts`. Every recording now says which lift it is, which Step 3 needs. Files you saved before count as squats:

```ts
/**
 * Purpose: The recording: every frame's joints for one video, and how to save it to a file.
 * How it works: Analysing a clip fills one Recording. Replaying and saving then read that instead of
 * the video. The timing functions match frame numbers to moments in the video, so reading and
 * replaying always agree.
 */
import { JOINT_NAMES, type JointName, type Skeleton } from './types'

/** The lifts the app knows. Each one also needs a profile in profiles.ts. */
export type Exercise = 'squat'

/** Which side of the lifter the camera filmed. */
export type CameraView = 'side' | 'front' | 'back'

/** Everything the app keeps about one analysed video. */
export interface Recording {
  /** File name of the video. */
  clip: string
  exercise: Exercise
  view: CameraView
  /** The pose model that found the joints, such as "mediapipe-full". */
  model: string
  /** Frames read per second of video. */
  fps: number
  /** The video's size in pixels. Joints use the same units. */
  width: number
  height: number
  /** One entry per frame, in order. Null where the model found nobody. */
  frames: (Skeleton | null)[]
}

/** How many frames to read from a video of this length, in seconds. */
export function frameCount(duration: number, fps: number): number {
  return Math.max(1, Math.round(duration * fps))
}

/**
 * When to read a frame, in seconds: a third of the way into its slot. At the very start, rounding
 * could land on the frame before; in the middle, two frames meet if the clip has twice the rate.
 */
export function frameTime(index: number, fps: number): number {
  return (index + 1 / 3) / fps
}

/** Which frame is showing at a moment in the video. */
export function frameIndexAt(time: number, fps: number, count: number): number {
  // Browsers round frame times down a little, so lean towards the later frame.
  const index = Math.floor(time * fps + 0.01)
  return Math.min(count - 1, Math.max(0, index))
}

// In a file, joints and points are plain lists of numbers, which take far less space than objects.
type SavedJoint = [x: number, y: number, visibility: number]
type SavedPoint = [x: number, y: number]

/** A recording as saved to a file. Joints are listed once, then each frame holds them in that order. */
interface RecordingFile extends Omit<Recording, 'frames' | 'exercise'> {
  format: 'movement-analyser-recording'
  version: 1
  /** Older files don't have it. They are all squats. */
  exercise?: Exercise
  joints: JointName[]
  frames: ((SavedJoint | null)[] | null)[]
  /** Each frame's back line. Older files don't have it. */
  backLines?: ((SavedPoint | null)[] | null)[]
}

/** Rounds to a number of decimal places, which keeps the files small. */
const round = (value: number, places: number) => Number(value.toFixed(places))

/** Turns a recording into the text of a JSON file. */
export function recordingToJson(recording: Recording): string {
  const { frames, ...details } = recording
  const header: Omit<RecordingFile, 'frames' | 'backLines'> = {
    format: 'movement-analyser-recording',
    version: 1,
    ...details,
    joints: [...JOINT_NAMES],
  }
  // One frame per line, so editors and git can cope with the file.
  const lines = frames.map((skeleton) =>
    JSON.stringify(
      skeleton &&
        JOINT_NAMES.map((name): SavedJoint | null => {
          const joint = skeleton[name]
          return joint ? [round(joint.x, 1), round(joint.y, 1), round(joint.visibility, 3)] : null
        }),
    ),
  )
  const backLines = frames.map((skeleton) => {
    const back = skeleton?.back?.map((p): SavedPoint | null => p && [round(p.x, 1), round(p.y, 1)])
    return JSON.stringify(back ?? null)
  })
  // Take the closing bracket off the header, add both lists, then close it again.
  const start = JSON.stringify(header).slice(0, -1)
  return `${start},"frames":[\n${lines.join(',\n')}\n],"backLines":[\n${backLines.join(',\n')}\n]}\n`
}

/** Reads a saved recording back. Throws an error if the text is some other JSON file. */
export function recordingFromJson(text: string): Recording {
  const file = JSON.parse(text) as RecordingFile
  if (file.format !== 'movement-analyser-recording' || file.version !== 1) {
    throw new Error('This file is not a movement analyser recording.')
  }
  const { clip, exercise = 'squat', view, model, fps, width, height, joints } = file
  const frames = file.frames.map((saved, index) => {
    if (!saved) return null
    // Give each list of numbers its joint name back.
    const skeleton: Skeleton = {}
    joints.forEach((name, i) => {
      const joint = saved[i]
      if (joint) skeleton[name] = { x: joint[0], y: joint[1], visibility: joint[2] }
    })
    const back = file.backLines?.[index]
    if (back) skeleton.back = back.map((point) => point && { x: point[0], y: point[1] })
    return skeleton
  })
  return { clip, exercise, view, model, fps, width, height, frames }
}
```

Replace `src/video/analyseVideo.ts`. It also shows the model the first picture ten times before it starts, because the model needs a few to settle. Without that, joints in the first frames of a test clip were up to 17 pixels off:

```ts
/**
 * Purpose: Analyses a whole video. This is what the Analyse button starts.
 * How it works: It starts a pose worker, reads each frame, finds the joints and collects them in a
 * Recording, timing each part on the way. The worker always stops at the end, even after an error
 * or Cancel.
 */
import {
  frameCount,
  frameTime,
  type CameraView,
  type Exercise,
  type Recording,
} from '../engine/recording'
import type { Skeleton } from '../engine/types'
import { fromMediaPipe } from '../pose/mapping'
import type { Delegate, ModelVariant } from '../pose/messages'
import { PoseClient } from '../pose/poseClient'
import { processFrames } from './processFrames'
import { createFrameReader } from './readFrame'

/** How often the first frame goes through the model before the real start. It needs a few to settle. */
const WARM_UP = 10

/** What the page chooses before it starts. */
export interface AnalyseOptions {
  /** File name of the video, kept in the recording. */
  clip: string
  exercise: Exercise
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
  { clip, exercise, variant, fps, view, onFrame }: AnalyseOptions,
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
    /** The model wants a time for each frame, in milliseconds. The warm-up comes before frame 0. */
    const timestamp = (index: number) => ((index + WARM_UP) * 1000) / fps

    const first = await readFrame(frameTime(0, fps))
    for (let i = -WARM_UP; i < 0; i++) {
      signal.throwIfAborted()
      // Handing pixels to the worker gives them away, so send a copy each time.
      await pose.detect({ ...first.pixels, data: first.pixels.data.slice(0) }, timestamp(i))
    }

    await processFrames(
      total,
      // Read one frame, and note how long that took.
      async (index) => {
        const readStarted = performance.now()
        const { pixels, start } = await readFrame(frameTime(index, fps))
        readTimes.push(performance.now() - readStarted)
        if (start !== null && start === lastStart) repeats++
        lastStart = start
        return pixels
      },
      // Find its joints, then show them on the page.
      async (pixels, index) => {
        const { landmarks, back, ms } = await pose.detect(pixels, timestamp(index))
        modelTimes.push(ms)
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
      recording: {
        clip,
        exercise,
        view,
        model: `mediapipe-${variant}`,
        fps,
        width,
        height,
        frames,
      },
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
```

Three more files now have to say which lift it is. Add `exercise: 'squat',` on a new line in each of them:

| File | Add it below |
| --- | --- |
| `src/App.tsx` | `clip: clip.name,` |
| `src/engine/back.test.ts` | `clip: 'squat-01.mp4',` |
| `src/engine/recording.test.ts` | `clip: 'squat-01.mov',` |

In `src/engine/recording.test.ts`, also add this test right above `it('refuse other JSON files', () => {`:

```ts
  it('count as squats when they were saved before the exercise was', () => {
    const { exercise, ...older } = JSON.parse(recordingToJson(recording))
    expect(exercise).toBe('squat')
    expect(recordingFromJson(JSON.stringify(older)).exercise).toBe('squat')
  })
```

Replace `playwright/playwright.config.ts` with this, so the browser tests can run in Safari’s engine as well:

```ts
/**
 * Purpose: Settings for the browser tests in this folder. The unit tests don't use them.
 * How it works: Playwright builds the app, serves it, opens it in a browser and runs every *.spec.ts
 * file here. `pnpm test:playwright` uses Chrome, and `pnpm test:safari` uses Safari's engine. The
 * report lands in playwright/report.
 */
import { defineConfig, devices } from '@playwright/test'

const address = 'http://localhost:4180'

// https://playwright.dev/docs/test-configuration
export default defineConfig({
  // Without a graphics card, as on GitHub, even a 3-second clip takes a while.
  timeout: 180_000,
  // One test at a time, because each one keeps the computer busy.
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'report' }]],
  outputDir: 'results',
  use: {
    baseURL: address,
    // When a test fails, keep a step-by-step record of what the page did.
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chrome', use: devices['Desktop Chrome'] },
    // Run this one on a Mac. On Linux, Safari's engine plays video in a different way.
    { name: 'safari', use: devices['Desktop Safari'] },
  ],
  // Test the built app, because that's the version people use.
  webServer: {
    command: 'pnpm build && pnpm preview --port 4180 --strictPort',
    // These commands belong to the project, one folder up.
    cwd: '..',
    url: address,
    timeout: 120_000,
  },
})
```

In `playwright/analyse.spec.ts`, change `knee: 62` to `knee: 65`. That’s halfway between what the two engines measure at the bottom of the drawn squat: 66° in Chrome and 64° in Safari’s engine.

In `package.json`, replace the `test:playwright` line with these two:

```json
    "test:playwright": "playwright test --config playwright --project=chrome",
    "test:safari": "playwright test --config playwright --project=safari"
```

Run the checks:

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test
pnpm test:playwright
```

The first line should report 7 test files and 32 tests passed, and the second `3 passed`.

### Check Safari itself

1. Start `pnpm dev` and open the Local address in Safari.
2. Choose `playwright/drawn-squat-3s.mp4` and press **Analyse**. **Frames read** should say 90, and **Person found in** should say 90 frames.
3. Drag the video to the bottom of the squat, at about 1.5 s. The skeleton should sit on the figure’s joints, with the knee between 62° and 69°.
4. Run a whole set in Safari and in Chrome, with the same settings. The two numbers from step 2 should be the same in both, and the knee at the bottom of a rep should differ by 3° at most.

If all of that is right, Safari is safe to use. If something isn’t, do your recordings in Chrome, and write down those numbers together with Safari’s version.

To check Safari’s engine again after later changes, run the browser tests in it. Playwright advises a Mac for this when an app [plays video](https://playwright.dev/docs/browsers), so GitHub keeps to Chrome:

```bash
pnpm exec playwright install webkit
pnpm test:safari
```

It should end with `3 passed`. This command hasn’t been tried on a Mac yet, so if it fails while Safari itself is fine, trust Safari.

Stop `pnpm dev` with Ctrl+C. Then commit, push, and open a pull request into the epic:

```bash
git add .
git commit -m "Hand the model plain pixels, so Safari works"
git push -u origin feature/check-app-in-safari
gh pr create --base epic/test-in-real-browsers --title "Feature 3: Check the app in Safari" --body ""
```

Merge it once GitHub’s checks pass. This line waits for them, then deletes the feature branch and puts your folder back on the epic:

```bash
gh pr checks --watch && gh pr merge --squash --delete-branch
```

If a check fails, nothing is merged. `gh run view --log-failed` shows only the part that went wrong:

| What it says | What to do |
| --- | --- |
| `no checks reported` | GitHub hasn’t started them yet. Wait a few seconds and run the line again. |
| `Code style issues found` | Run `pnpm format`, then commit and push. |
| `ERR_PNPM_OUTDATED_LOCKFILE` | Run `pnpm install`, then commit `pnpm-lock.yaml` and push. |
| A download failed, under `pnpm models full` or `playwright install` | This usually passes by itself. Run `gh run rerun --failed`. |

### Finish Epic 5

If Safari itself passed the check above, the epic is finished. Open its pull request into `release`, with the release notes:

```bash
gh pr create --base release --head epic/test-in-real-browsers --title "Epic 5: Test in real browsers" --body-file - <<'EOF'
- **Test the app with Playwright:** three browser tests use the whole app in Chrome, on a 3-second clip of a drawn figure.
- **Run the browser tests on GitHub:** they run after every push.
- **Check the app in Safari:** pictures now reach the model as plain pixels, so Safari's engine no longer loses the person.

## Known limits

- The angles still tremble a little from frame to frame.
EOF
```

Then merge it, publish the notes and move `main` up to `release`:

```bash
epic=epic/test-in-real-browsers
version=v0.5.0

title=$(gh pr view $epic --json title --jq .title)
notes=$(gh pr view $epic --json body --jq .body)
gh pr checks $epic --watch &&
  gh pr merge $epic --merge --subject "$title" --body "$notes" &&
  gh release create $version --target release --title "$title" --notes "$notes" &&
  git fetch origin && git push origin origin/release:main
```

## Step 3: Clean the joints and measure every angle

This starts Epic 6. Its four features depend on each other, so they share one feature branch:

```bash
git fetch origin
git switch -c epic/measure-joint-angles origin/release
git push -u origin epic/measure-joint-angles
git switch -c feature/compute-and-chart-angles
```

The model’s joints tremble a little from frame to frame, and now and then one is missing. So they are cleaned before anything is measured:

- **Guesses are left out.** A joint counts only when the model is at least 50% sure it can see it.
- **Short gaps are filled** with a straight line, up to a quarter of a second. Longer ones stay empty.
- **The tremble is smoothed away** by a Butterworth filter, which drops anything that goes back and forth more than 6 times a second. It runs forwards and then backwards, so nothing comes out late. On your first clip, it moved the lowest knee angles by half a degree at most.

What gets measured is written in a profile, so a new lift later needs only a new profile. The squat has five angles, which Step 7 explains.

Your saved recordings keep the model’s raw joints. Better cleaning later also improves the sets you saved before.

Replace `src/engine/geometry.ts` with:

```ts
/**
 * Purpose: The geometry behind every angle in the app.
 * How it works: Plain maths on points. It knows nothing about bodies or video, which makes it easy
 * to test. In video pixels y runs down, so a point is higher up when its y is smaller.
 */
import type { Point } from './types'

/** Turns the radians that JavaScript's maths works in into degrees. */
const toDegrees = (radians: number) => (radians * 180) / Math.PI

/**
 * The angle at b, in degrees, formed by the points a–b–c.
 * Returns NaN when a or c sits exactly on b, because no angle exists there.
 */
export function angleDeg(a: Point, b: Point, c: Point): number {
  // The two arms of the angle: from b to a, and from b to c.
  const v1x = a.x - b.x
  const v1y = a.y - b.y
  const v2x = c.x - b.x
  const v2y = c.y - b.y
  const lengths = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)
  if (lengths === 0) return Number.NaN
  // The dot product of the arms, divided by their lengths, is the cosine of the angle.
  const cos = (v1x * v2x + v1y * v2y) / lengths
  // Rounding can push cos a hair past ±1, which would make acos return NaN.
  return toDegrees(Math.acos(Math.min(1, Math.max(-1, cos))))
}

/**
 * How steeply the line from one point to another climbs, in degrees: 90 is straight up, 0 is level
 * and below 0 is downhill. Left and right don't matter.
 */
export function slopeDeg(from: Point, to: Point): number {
  return toDegrees(Math.atan2(from.y - to.y, Math.abs(to.x - from.x)))
}

/**
 * How far the line from one point up to another leans away from upright, in degrees. It is above 0
 * when it leans forwards. Forwards is 1 when that is to the right, and -1 when it is to the left.
 */
export function leanDeg(from: Point, to: Point, forwards: 1 | -1): number {
  return toDegrees(Math.atan2(forwards * (to.x - from.x), from.y - to.y))
}
```

Replace `src/engine/angles.ts` with:

```ts
/**
 * Purpose: Measures angles on one frame, for any lift filmed from the side.
 * How it works: An angle is described by a rule that names body parts, such as Hip, Knee and Ankle.
 * This looks those parts up on the side facing the camera and does the geometry. A part that is
 * missing gives null, not a wrong number.
 */
import { angleDeg, leanDeg, slopeDeg } from './geometry'
import type { Joint, JointName, Skeleton } from './types'

export type Side = 'left' | 'right'

/** The way a side-on lifter faces: 1 when that is to the right of the picture, -1 to the left. */
export type Facing = 1 | -1

/** A body part without its side. Every one of these exists on the left and on the right. */
export type Part =
  'Ear' | 'Shoulder' | 'Elbow' | 'Wrist' | 'Hip' | 'Knee' | 'Ankle' | 'Heel' | 'Toe'

/** The three ways to measure an angle. */
export type AngleRule =
  /** At the middle one of three parts. A straight leg or arm is 180. */
  | { kind: 'corner'; parts: readonly [Part, Part, Part] }
  /** Of the line between two parts against the floor. Straight up is 90, level is 0. */
  | { kind: 'slope'; parts: readonly [Part, Part] }
  /** Of the line between two parts against upright. Above 0 is leaning forwards. */
  | { kind: 'lean'; parts: readonly [Part, Part] }

/** The joints that decide which side faces the camera. */
const SIDE_PARTS = ['Shoulder', 'Hip', 'Knee', 'Ankle'] as const

/** The side facing the camera: the one whose shoulder, hip, knee and ankle the model sees best. */
export function nearSide(skeleton: Skeleton): Side {
  // Add up how clearly the model sees each joint on one side. A missing joint counts as 0.
  const score = (side: Side) =>
    SIDE_PARTS.reduce((sum, part) => sum + (jointOn(skeleton, side, part)?.visibility ?? 0), 0)
  return score('left') >= score('right') ? 'left' : 'right'
}

/** Looks up a body part on one side. */
export function jointOn(skeleton: Skeleton, side: Side, part: Part): Joint | undefined {
  return skeleton[`${side}${part}` satisfies JointName]
}

/** Measures one angle, or gives null when one of its parts is missing. */
export function measure(
  skeleton: Skeleton,
  rule: AngleRule,
  side: Side,
  facing: Facing,
): number | null {
  const [a, b, c] = rule.parts.map((part) => jointOn(skeleton, side, part))
  if (!a || !b) return null
  if (rule.kind === 'slope') return slopeDeg(a, b)
  if (rule.kind === 'lean') return leanDeg(a, b, facing)
  if (!c) return null
  const angle = angleDeg(a, b, c)
  // NaN means two joints landed on the same spot, so there is no angle to show.
  return Number.isNaN(angle) ? null : angle
}
```

Create `src/engine/clean.ts`, which does the cleaning:

```ts
/**
 * Purpose: Turns the model's raw joints into steady ones that are fit to measure.
 * How it works: It follows each joint through the whole set. Moments where the model was guessing
 * are thrown out, short gaps are filled with a straight line, and a filter takes out the jitter.
 * The filter runs forwards and then backwards, so the result is never late. The raw joints stay in
 * the recording, so better cleaning also improves the sets you saved before.
 */
import { jointOn, nearSide, type Facing, type Side } from './angles'
import type { Recording } from './recording'
import { JOINT_NAMES, type BackLine, type Point, type Skeleton } from './types'

/** Below this, the model is only guessing where a joint is. */
const MIN_VISIBILITY = 0.5

/** Gaps up to this many seconds are filled in. Longer ones stay empty. */
const MAX_GAP = 0.25

/** Anything that goes back and forth more often than this per second counts as jitter. */
const CUTOFF_HZ = 6

/** A whole set, ready to measure. */
export interface CleanSet {
  /** The side facing the camera, the same for every frame. */
  side: Side
  facing: Facing
  /** One entry per frame. Joints that couldn't be seen are missing. */
  frames: (Skeleton | null)[]
}

/** One point followed through the set. Null where it wasn't seen. */
type Track = (Point | null)[]

/** Fills gaps of up to `longest` frames with a straight line between both ends. */
function fillGaps(track: Track, longest: number): Track {
  const filled = [...track]
  let previous = -1
  track.forEach((point, i) => {
    if (!point) return
    const gap = i - previous - 1
    const start = track[previous]
    if (start && gap > 0 && gap <= longest) {
      for (let k = 1; k <= gap; k++) {
        const share = k / (gap + 1)
        filled[previous + k] = {
          x: start.x + share * (point.x - start.x),
          y: start.y + share * (point.y - start.y),
        }
      }
    }
    previous = i
  })
  return filled
}

/** One pass of a second-order Butterworth low-pass filter, the usual choice for movement data. */
function lowPass(values: number[], fps: number): number[] {
  const k = Math.tan((Math.PI * CUTOFF_HZ) / fps)
  const scale = 1 / (1 + Math.SQRT2 * k + k * k)
  const b = k * k * scale
  const a1 = 2 * (k * k - 1) * scale
  const a2 = (1 - Math.SQRT2 * k + k * k) * scale
  // Each new value depends on the last two that went in (x) and the last two that came out (y).
  // Start as if the first value had been there all along.
  let [x1, x2, y1, y2] = [values[0], values[0], values[0], values[0]]
  return values.map((x) => {
    const y = b * (x + 2 * x1 + x2) - a1 * y1 - a2 * y2
    ;[x1, x2, y1, y2] = [x, x1, y, y1]
    return y
  })
}

/** Smooths a list of numbers without shifting it in time. */
export function smooth(values: number[], fps: number): number[] {
  const last = values.length - 1
  // Continue the movement a little past both ends, or the filter would bend the first and last frames.
  const extra = Math.min(last, Math.round(fps / 2))
  const before = Array.from({ length: extra }, (_, i) => 2 * values[0] - values[extra - i])
  const after = Array.from({ length: extra }, (_, i) => 2 * values[last] - values[last - 1 - i])
  const forwards = lowPass([...before, ...values, ...after], fps)
  // A filter always lags a little. A second pass from back to front cancels that out.
  const both = lowPass(forwards.reverse(), fps).reverse()
  return both.slice(extra, extra + values.length)
}

/** Fills the short gaps in a track, then smooths every unbroken stretch of it. */
function cleanTrack(track: Track, fps: number): Track {
  const filled = fillGaps(track, Math.round(MAX_GAP * fps))
  let start = 0
  while (start < filled.length) {
    if (!filled[start]) {
      start++
      continue
    }
    let end = start
    while (end < filled.length && filled[end]) end++
    const stretch = filled.slice(start, end) as Point[]
    const x = smooth(
      stretch.map((point) => point.x),
      fps,
    )
    const y = smooth(
      stretch.map((point) => point.y),
      fps,
    )
    for (let i = start; i < end; i++) filled[i] = { x: x[i - start], y: y[i - start] }
    start = end
  }
  return filled
}

/** Cleans every joint and the line of the back, and settles which side and way the lifter faces. */
export function cleanRecording({ frames, fps }: Recording): CleanSet {
  const seen = frames.filter((skeleton) => skeleton !== null)
  // Let every frame vote, so one odd frame can't switch sides halfway through the set.
  const left = seen.filter((skeleton) => nearSide(skeleton) === 'left').length
  const side: Side = left > seen.length / 2 ? 'left' : 'right'
  // Toes point forwards, and every frame votes on that too.
  const votes = seen.reduce((sum, skeleton) => {
    const heel = jointOn(skeleton, side, 'Heel')
    const toe = jointOn(skeleton, side, 'Toe')
    return heel && toe ? sum + Math.sign(toe.x - heel.x) : sum
  }, 0)
  const facing: Facing = votes < 0 ? -1 : 1

  const clean: Skeleton[] = frames.map(() => ({}))
  for (const name of JOINT_NAMES) {
    const track = frames.map((skeleton) => {
      const joint = skeleton?.[name]
      return joint && joint.visibility >= MIN_VISIBILITY ? joint : null
    })
    cleanTrack(track, fps).forEach((point, i) => {
      // A filled-in joint counts as only just visible, so it is drawn in amber.
      if (point) clean[i][name] = { ...point, visibility: track[i]?.visibility ?? MIN_VISIBILITY }
    })
  }

  // The line of the back is a row of points. Each one is cleaned like a joint.
  const points = Math.max(0, ...seen.map((skeleton) => skeleton.back?.length ?? 0))
  const lines: BackLine[] = frames.map(() => Array<Point | null>(points).fill(null))
  for (let p = 0; p < points; p++) {
    const track = frames.map((skeleton) => skeleton?.back?.[p] ?? null)
    cleanTrack(track, fps).forEach((point, i) => {
      lines[i][p] = point
    })
  }
  lines.forEach((line, i) => {
    if (line.some((point) => point !== null)) clean[i].back = line
  })

  return {
    side,
    facing,
    frames: clean.map((skeleton) => (Object.keys(skeleton).length > 0 ? skeleton : null)),
  }
}
```

Create `src/engine/correction.ts`, which works out how far the app is off and takes that error out:

```ts
/**
 * Purpose: Works out how far the app's angles are off, and takes that error out.
 * How it works: Each pair holds the app's angle and yours for the same moment. The best straight line
 * through all pairs says how to turn one into the other.
 */

/** Corrected angle = scale × the app's angle + offset, in degrees. */
export interface Correction {
  scale: number
  offset: number
}

/** Leaves every angle as it is. */
export const NO_CORRECTION: Correction = { scale: 1, offset: 0 }

/** The same moment measured twice, in degrees. */
export interface Pair {
  app: number
  hand: number
}

/** A line needs angles this far apart, in degrees. With less, only a fixed offset can be trusted. */
const MIN_SPREAD = 40

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length)

/** Applies a correction to one angle. */
export function correct(angle: number, { scale, offset }: Correction): number {
  return scale * angle + offset
}

/** Finds the correction that brings the app's angles as close as possible to yours. */
export function fitCorrection(pairs: Pair[]): Correction {
  if (pairs.length === 0) return NO_CORRECTION
  const app = pairs.map((pair) => pair.app)
  const hand = pairs.map((pair) => pair.hand)
  const spread = Math.max(...app) - Math.min(...app)
  let scale = 1
  if (spread >= MIN_SPREAD) {
    // Least squares: the usual way to draw the best straight line through points.
    const middle = average(app)
    const together = pairs.map((pair) => (pair.app - middle) * (pair.hand - average(hand)))
    const apart = app.map((value) => (value - middle) ** 2)
    scale = average(together) / average(apart)
  }
  return { scale, offset: average(hand) - scale * average(app) }
}

/** How many degrees the corrected angles are off, on average. */
export function averageError(pairs: Pair[], correction: Correction): number {
  return average(pairs.map((pair) => Math.abs(correct(pair.app, correction) - pair.hand)))
}
```

Create `src/engine/profiles.ts`, which says what to measure for each lift and camera view:

```ts
/**
 * Purpose: Says what to measure for each lift and camera view. A new lift needs only a new profile.
 * How it works: A profile names its angles by body part. followAngles measures them on every frame
 * of a cleaned set and applies the correction to the main one.
 */
import { measure, type AngleRule, type Part } from './angles'
import type { CleanSet } from './clean'
import { correct, type Correction } from './correction'
import type { CameraView, Exercise } from './recording'

export interface Profile {
  exercise: Exercise
  view: CameraView
  /** The angle that matters most, at the middle one of these parts. You check it by hand. */
  main: { name: string; parts: readonly [Part, Part, Part] }
  /** Takes the model's own error out of the main angle. `pnpm accuracy` works it out for you. */
  correction: Correction
  /** The other angles worth following. */
  others: readonly { name: string; rule: AngleRule }[]
}

const SQUAT_SIDE: Profile = {
  exercise: 'squat',
  view: 'side',
  // About 180 when standing tall, and smaller the deeper you go.
  main: { name: 'Knee', parts: ['Hip', 'Knee', 'Ankle'] },
  correction: { scale: 1, offset: 0 },
  others: [
    // About 180 when standing tall, and smaller the more you fold at the hip.
    { name: 'Hip', rule: { kind: 'corner', parts: ['Shoulder', 'Hip', 'Knee'] } },
    // 90 when standing, 0 when the thigh is level, below 0 when the hip drops under the knee.
    { name: 'Thigh', rule: { kind: 'slope', parts: ['Knee', 'Hip'] } },
    // 0 when upright, and larger the further you lean forwards.
    { name: 'Torso', rule: { kind: 'lean', parts: ['Hip', 'Shoulder'] } },
    // 0 when upright, and larger the further the knee moves over the toes.
    { name: 'Shin', rule: { kind: 'lean', parts: ['Ankle', 'Knee'] } },
  ],
}

/** Every profile the app has. */
export const PROFILES: readonly Profile[] = [SQUAT_SIDE]

/** The profile for a lift and view, or null when there isn't one yet. */
export function profileFor(exercise: Exercise, view: CameraView): Profile | null {
  return PROFILES.find((one) => one.exercise === exercise && one.view === view) ?? null
}

/** One angle followed through the set. Null where it couldn't be measured. */
export interface AngleTrack {
  name: string
  values: (number | null)[]
}

/** Measures every angle of a profile on every frame, the main one first. */
export function followAngles(
  set: CleanSet,
  { main, others }: Profile,
  correction: Correction,
): AngleTrack[] {
  const follow = (rule: AngleRule) =>
    set.frames.map((skeleton) => skeleton && measure(skeleton, rule, set.side, set.facing))
  return [
    {
      name: main.name,
      values: follow({ kind: 'corner', parts: main.parts }).map((angle) =>
        angle === null ? null : correct(angle, correction),
      ),
    },
    ...others.map(({ name, rule }) => ({ name, values: follow(rule) })),
  ]
}
```

Create `src/engine/labels.ts`, which holds your own judgement of a clip:

```ts
/**
 * Purpose: Your own judgement of a clip: how many reps, which were deep enough, and angles you
 * measured by hand. It is the truth the app is checked against.
 * How it works: The page saves one small file per clip, which goes in the labels folder. pairAngles
 * puts your angles next to the app's, for the same moments.
 */
import { cleanRecording } from './clean'
import { NO_CORRECTION, type Pair } from './correction'
import { followAngles, type Profile } from './profiles'
import { frameIndexAt, type Exercise, type Recording } from './recording'

/** One angle measured by hand, in degrees, and the moment in the video, in seconds. */
export interface HandAngle {
  time: number
  angle: number
}

export interface Labels {
  /** File name of the video. */
  clip: string
  exercise: Exercise
  /** How many reps you count, or null if you haven't yet. */
  reps: number | null
  /** The reps you judge deep enough, counting from 1. */
  deep: number[]
  /** The profile's main angle, measured by hand. */
  angles: HandAngle[]
}

/** Labels for a clip you haven't judged yet. */
export function emptyLabels(clip: string, exercise: Exercise): Labels {
  return { clip, exercise, reps: null, deep: [], angles: [] }
}

/** Turns labels into the text of a JSON file. */
export function labelsToJson(labels: Labels): string {
  return `${JSON.stringify({ format: 'movement-analyser-labels', version: 1, ...labels }, null, 2)}\n`
}

/** Reads saved labels back. Throws an error if the text is some other JSON file. */
export function labelsFromJson(text: string): Labels {
  const file = JSON.parse(text) as Labels & { format?: string; version?: number }
  if (file.format !== 'movement-analyser-labels' || file.version !== 1) {
    throw new Error('This file does not hold movement analyser labels.')
  }
  const { clip, exercise, reps, deep, angles } = file
  return { clip, exercise, reps, deep, angles }
}

/** Your angles next to the app's own, before any correction. Moments it couldn't measure are left out. */
export function pairAngles(recording: Recording, labels: Labels, profile: Profile): Pair[] {
  const [main] = followAngles(cleanRecording(recording), profile, NO_CORRECTION)
  const { fps, frames } = recording
  return labels.angles.flatMap(({ time, angle }) => {
    // A label past the end means the two files don't belong together. Say so, instead of guessing.
    if (time > frames.length / fps) {
      throw new Error(
        `${labels.clip}: you measured at ${time} s, but its recording ends before that.`,
      )
    }
    const app = main.values[frameIndexAt(time, fps, frames.length)]
    return app === null ? [] : [{ app, hand: angle }]
  })
}
```

## Step 4: Build the new page

The chart comes from MUI X Charts, by the makers of Material UI and free under the MIT licence:

```bash
pnpm add @mui/x-charts
```

Replace `src/ui/theme.ts`. It now also holds a colour for each line in the chart:

```ts
/**
 * Purpose: The look of the app. Material UI's components take their colours and fonts from here, so
 * the project needs no CSS file.
 * How it works: Material UI starts from its own design, and this changes only what's listed. The app
 * is light or dark, whichever the phone or laptop is set to.
 */
import { createTheme } from '@mui/material/styles'

export const theme = createTheme({
  colorSchemes: { dark: true },
  typography: {
    // The device's own font, so there is nothing to download.
    fontFamily: 'system-ui, sans-serif',
    // Material UI writes button labels in capitals unless told otherwise.
    button: { textTransform: 'none' },
  },
})

/**
 * One colour for each angle, in the order of the profile. Neighbours stay easy to tell apart, also
 * for people who are colour-blind.
 */
export const LINE_COLORS = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'],
}

/** Fills the box around it completely, on top of whatever is there already. */
export const LAYER = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const
```

Replace `src/video/followVideo.ts`, so the page stays calm while you drag:

```ts
/**
 * Purpose: Tells the page which moment of the video is showing, so the skeleton can keep up.
 * How it works: The browser can call back when it shows a picture, but only once per request, so
 * this asks again each time. It also listens for seeking, because some browsers stay silent while
 * the video is paused.
 */

/**
 * Calls `onTime` with the time of each frame the video shows: while it plays, and after you
 * pause or scrub. Returns a function that stops it.
 */
export function followVideo(video: HTMLVideoElement, onTime: (time: number) => void): () => void {
  let request = video.requestVideoFrameCallback(function onFrame(_now, frame) {
    // While you drag, pictures arrive late. The "seeked" below reports where it ends up.
    if (!video.seeking) onTime(frame.mediaTime)
    request = video.requestVideoFrameCallback(onFrame)
  })

  const onSeeked = () => onTime(video.currentTime)
  video.addEventListener('seeked', onSeeked)
  // Report the current moment straight away, before anything moves.
  onTime(video.currentTime)

  return () => {
    video.cancelVideoFrameCallback(request)
    video.removeEventListener('seeked', onSeeked)
  }
}
```

Create `src/ui/AngleChart.tsx`, the chart with its marker and slider:

```tsx
/**
 * Purpose: Draws the angles over the whole set, with a marker at the frame on screen and a slider
 * that moves the video.
 * How it works: Material UI's line chart draws the lines once. The marker is a thin box on top. Only
 * that and the slider move, so the chart keeps up with the video even on a phone.
 */
import { Box, Slider } from '@mui/material'
import { LineChart } from '@mui/x-charts/LineChart'
import { memo, useMemo } from 'react'
import type { AngleTrack } from '../engine/profiles'

/** One angle to draw, in its own colour. */
export interface AngleLine extends AngleTrack {
  color: string
}

/** Room left and right of the lines, in pixels. The marker and the slider need to match it. */
const PLOT = { left: 44, right: 12 }

// The chart only redraws when it gets new objects, so make these once instead of on every render.
const MARGIN = { left: 0, right: PLOT.right, top: 12, bottom: 0 }
const GRID = { horizontal: true }
const NO_HIGHLIGHT = { x: 'none', y: 'none' } as const
const DEGREES = [{ width: PLOT.left, valueFormatter: (angle: number) => `${angle}°` }]

interface LinesProps {
  /** At least one, because the first one also sets how long the chart is. */
  lines: AngleLine[]
  /** Frames per second, to turn frame numbers into seconds. */
  fps: number
}

/** The lines and axes. `memo` skips the work while only the marker moves. */
const Lines = memo(function Lines({ lines, fps }: LinesProps) {
  const series = useMemo(
    () =>
      lines.map(({ name, values, color }) => ({
        data: values,
        label: name,
        color,
        showMark: false,
        curve: 'linear' as const,
      })),
    [lines],
  )
  const seconds = useMemo(() => {
    const data = lines[0].values.map((_, frame) => frame / fps)
    return [
      {
        data,
        scaleType: 'linear' as const,
        min: 0,
        max: data.at(-1),
        valueFormatter: (time: number) => `${time} s`,
      },
    ]
  }, [lines, fps])

  return (
    <LineChart
      height={240}
      series={series}
      xAxis={seconds}
      yAxis={DEGREES}
      margin={MARGIN}
      grid={GRID}
      axisHighlight={NO_HIGHLIGHT}
      disableLineItemHighlight
      hideLegend
      skipAnimation
      // The names and values above the chart do this job, for the frame on screen.
      slotProps={{ tooltip: { trigger: 'none' } }}
    />
  )
})

interface AngleChartProps extends LinesProps {
  /** How many frames the set has. */
  frames: number
  /** The frame on screen, which gets the marker. */
  frameIndex: number
  /** Called when you move the slider, to take the video to that frame. */
  onSeek: (frameIndex: number) => void
}

export function AngleChart({ lines, fps, frames, frameIndex, onSeek }: AngleChartProps) {
  const last = Math.max(1, frames - 1)
  const sides = PLOT.left + PLOT.right
  return (
    <>
      <Box sx={{ position: 'relative' }}>
        <Lines lines={lines} fps={fps} />
        <Box
          aria-hidden="true"
          // `style` and not `sx`, because this changes with every frame.
          style={{ left: `calc(${PLOT.left}px + (100% - ${sides}px) * ${frameIndex / last})` }}
          sx={{
            position: 'absolute',
            top: 8,
            bottom: 26,
            width: 2,
            ml: '-1px',
            bgcolor: 'text.primary',
            pointerEvents: 'none',
          }}
        />
      </Box>
      <Slider
        aria-label="Frame"
        size="small"
        min={0}
        max={last}
        value={frameIndex}
        onChange={(_event, value) => onSeek(value)}
        sx={{ display: 'block', ml: `${PLOT.left}px`, width: `calc(100% - ${sides}px)` }}
      />
    </>
  )
}
```

Create `src/ui/AnglesPanel.tsx`, the buttons with the values above the chart:

```tsx
/**
 * Purpose: Shows every angle for the frame on screen, and how it changes through the set.
 * How it works: Each angle has a button with its value, which also shows or hides its line in the
 * chart (AngleChart.tsx).
 */
import { Box, Chip, Paper, Stack, Typography, useTheme } from '@mui/material'
import { useMemo, useState } from 'react'
import type { AngleTrack } from '../engine/profiles'
import { frameTime } from '../engine/recording'
import { AngleChart } from './AngleChart'
import { LINE_COLORS } from './theme'

interface AnglesPanelProps {
  /** The angles of the profile, the main one first. */
  tracks: AngleTrack[]
  fps: number
  frameIndex: number
  /** Called when you move the slider, to take the video to that frame. */
  onSeek: (frameIndex: number) => void
}

export function AnglesPanel({ tracks, fps, frameIndex, onSeek }: AnglesPanelProps) {
  const colors = LINE_COLORS[useTheme().palette.mode]
  // Start with the main angle alone. Five lines at once are hard to read.
  const [shown, setShown] = useState([tracks[0].name])
  const lines = useMemo(
    () =>
      tracks
        // Give out the colours before leaving lines out, so an angle always keeps its colour.
        .map((track, i) => ({ ...track, color: colors[i % colors.length] }))
        .filter((track) => shown.includes(track.name)),
    [tracks, colors, shown],
  )
  const frames = tracks[0].values.length

  /** Shows or hides one line. The last one stays, so the chart is never empty. */
  function toggle(name: string) {
    const next = shown.includes(name) ? shown.filter((other) => other !== name) : [...shown, name]
    if (next.length > 0) setShown(next)
  }

  return (
    <Paper component="section" variant="outlined" sx={{ p: 2 }}>
      <Typography variant="h6" component="h2" gutterBottom>
        Angles
      </Typography>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {tracks.map(({ name, values }, i) => {
          const angle = values[frameIndex] ?? null
          return (
            <Chip
              key={name}
              label={`${name} ${angle === null ? '–' : `${Math.round(angle)}°`}`}
              icon={
                <Box
                  sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: colors[i] }}
                  // The colour comes from the line, not from the button.
                  style={{ color: colors[i], marginLeft: 10 }}
                />
              }
              variant={shown.includes(name) ? 'filled' : 'outlined'}
              aria-pressed={shown.includes(name)}
              onClick={() => toggle(name)}
              // Digits of equal width, so the buttons don't jump about while the video plays.
              sx={{ fontVariantNumeric: 'tabular-nums', minWidth: 92 }}
            />
          )
        })}
      </Stack>
      <AngleChart lines={lines} fps={fps} frames={frames} frameIndex={frameIndex} onSeek={onSeek} />
      <Typography variant="body2" color="textSecondary">
        Frame {frameIndex + 1} of {frames} · {frameTime(frameIndex, fps).toFixed(2)} s
      </Typography>
    </Paper>
  )
}
```

Create `src/ui/MeasureLayer.tsx`, which lets you tap points on the video:

```tsx
/**
 * Purpose: Lets you measure an angle by hand, by tapping three points on the video.
 * How it works: A see-through drawing lies over the picture. It catches each tap, turns it into
 * video pixels and draws the points so far. A label at the top says what to tap next.
 */
import { Box, Chip } from '@mui/material'
import type { PointerEvent } from 'react'
import type { Point } from '../engine/types'
import { LAYER } from './theme'

interface MeasureLayerProps {
  /** The video's size in pixels. The points use the same units. */
  width: number
  height: number
  /** The body parts to tap, in order. */
  parts: readonly string[]
  /** What has been tapped so far. */
  points: Point[]
  onTap: (point: Point) => void
}

export function MeasureLayer({ width, height, parts, points, onTap }: MeasureLayerProps) {
  const next = `Tap your ${parts[points.length]?.toLowerCase()}`
  // Sizes in video pixels, so they look the same on every clip.
  const unit = Math.max(width, height) / 1000

  /** Turns the place on the page into a place in the video. */
  function handleTap(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    onTap({
      x: ((event.clientX - box.left) / box.width) * width,
      y: ((event.clientY - box.top) / box.height) * height,
    })
  }

  return (
    <>
      <Box
        component="svg"
        role="img"
        aria-label={next}
        viewBox={`0 0 ${width} ${height}`}
        onPointerDown={handleTap}
        sx={{ ...LAYER, cursor: 'crosshair', touchAction: 'none' }}
      >
        <polyline
          points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
          fill="none"
          stroke="white"
          strokeWidth={3 * unit}
        />
        {points.map(({ x, y }, i) => (
          <circle key={i} cx={x} cy={y} r={6 * unit} fill="#00e5ff" stroke="black" />
        ))}
      </Box>
      <Chip
        color="primary"
        label={next}
        sx={{ position: 'absolute', top: 8, left: 8, pointerEvents: 'none' }}
      />
    </>
  )
}
```

Create `src/ui/LabelsPanel.tsx`, where you count the reps and see your angles next to the app’s:

```tsx
/**
 * Purpose: Collects your own judgement of a clip: the reps, which were deep enough, and angles you
 * measured by hand.
 * How it works: It only shows and changes the labels it is given. The tapping happens on the video
 * (MeasureLayer.tsx), and App.tsx keeps everything together and saves the file.
 */
import {
  Button,
  Chip,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material'
import type { Labels } from '../engine/labels'

interface LabelsPanelProps {
  labels: Labels
  onChange: (labels: Labels) => void
  /** The name of the angle you measure, such as "Knee". */
  angleName: string
  /** The app's own angle at a moment in the video, to put next to yours. */
  appAngle: (time: number) => number | null
  measuring: boolean
  onMeasure: () => void
  onSave: () => void
}

/** Most reps you can fill in. Enough for any set, and it catches a typing slip. */
const MAX_REPS = 50

export function LabelsPanel({
  labels,
  onChange,
  angleName,
  appAngle,
  measuring,
  onMeasure,
  onSave,
}: LabelsPanelProps) {
  const { reps, deep, angles } = labels

  /** A new number of reps. Forget the depth of reps that no longer exist. */
  function handleReps(text: string) {
    const count = text === '' ? null : Math.min(MAX_REPS, Math.max(0, Math.round(Number(text))))
    onChange({ ...labels, reps: count, deep: deep.filter((rep) => rep <= (count ?? 0)) })
  }

  /** Marks a rep as deep enough, or takes that back. */
  function toggleDeep(rep: number) {
    const next = deep.includes(rep) ? deep.filter((other) => other !== rep) : [...deep, rep]
    onChange({ ...labels, deep: next.sort((a, b) => a - b) })
  }

  return (
    <Paper component="section" variant="outlined" sx={{ p: 2 }}>
      <Typography variant="h6" component="h2" gutterBottom>
        Your labels
      </Typography>
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <TextField
          type="number"
          size="small"
          label="Reps"
          value={reps ?? ''}
          onChange={(event) => handleReps(event.target.value)}
          slotProps={{ htmlInput: { min: 0, max: MAX_REPS }, inputLabel: { shrink: true } }}
        />
        {reps !== null && reps > 0 && (
          <div>
            <Typography gutterBottom>Which ones were deep enough?</Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              {Array.from({ length: reps }, (_, i) => i + 1).map((rep) => (
                <Chip
                  key={rep}
                  label={rep}
                  aria-label={`Rep ${rep} was deep enough`}
                  aria-pressed={deep.includes(rep)}
                  color={deep.includes(rep) ? 'primary' : 'default'}
                  onClick={() => toggleDeep(rep)}
                />
              ))}
            </Stack>
          </div>
        )}

        <div>
          <Typography gutterBottom>
            {angleName} angle by hand: move the video to a frame, then tap your joints.
          </Typography>
          <Button variant="outlined" onClick={onMeasure}>
            {measuring ? 'Stop measuring' : 'Measure this frame'}
          </Button>
        </div>
        {angles.length > 0 && (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ pl: 0 }}>Time</TableCell>
                <TableCell align="right">You</TableCell>
                <TableCell align="right">App</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  Off by
                </TableCell>
                <TableCell sx={{ pr: 0 }} />
              </TableRow>
            </TableHead>
            <TableBody>
              {angles.map(({ time, angle }) => {
                const app = appAngle(time)
                return (
                  <TableRow key={time}>
                    <TableCell sx={{ pl: 0, whiteSpace: 'nowrap' }}>{time.toFixed(2)} s</TableCell>
                    <TableCell align="right">{Math.round(angle)}°</TableCell>
                    <TableCell align="right">
                      {app === null ? '–' : `${Math.round(app)}°`}
                    </TableCell>
                    <TableCell align="right">
                      {app === null ? '–' : `${Math.round(app - angle)}°`}
                    </TableCell>
                    <TableCell align="right" sx={{ pr: 0 }}>
                      <Button
                        size="small"
                        aria-label={`Remove the angle at ${time.toFixed(2)} seconds`}
                        onClick={() =>
                          onChange({ ...labels, angles: angles.filter((one) => one.time !== time) })
                        }
                      >
                        Remove
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        <Button
          variant="contained"
          onClick={onSave}
          disabled={reps === null && angles.length === 0}
        >
          Save labels
        </Button>
      </Stack>
    </Paper>
  )
}
```

Replace `src/App.tsx`. On a laptop, the results now stand next to the video, so you can see both at once:

```tsx
/**
 * Purpose: The whole page: choose a clip, analyse it, then replay it with the skeleton and angles.
 * How it works: `status` says what the app is doing, and the page shows whatever fits that. Analyse
 * takes every frame through the model (video/analyseVideo.ts). The joints are then cleaned and
 * measured (engine/clean.ts and engine/profiles.ts), and everything on the page follows the video
 * (video/followVideo.ts). Material UI's components do the styling, with the theme in ui/theme.ts.
 */
import {
  Alert,
  Box,
  Button,
  Container,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { cleanRecording } from './engine/clean'
import { angleDeg } from './engine/geometry'
import { emptyLabels, labelsToJson, type Labels } from './engine/labels'
import { followAngles, profileFor } from './engine/profiles'
import {
  frameIndexAt,
  frameTime,
  recordingToJson,
  type CameraView,
  type Exercise,
} from './engine/recording'
import type { Point, Skeleton } from './engine/types'
import type { ModelVariant } from './pose/messages'
import { AnglesPanel } from './ui/AnglesPanel'
import { ChoiceField } from './ui/ChoiceField'
import { downloadText } from './ui/download'
import { drawSkeleton } from './ui/drawSkeleton'
import { LabelsPanel } from './ui/LabelsPanel'
import { MeasureLayer } from './ui/MeasureLayer'
import { LAYER } from './ui/theme'
import { TimingPanel } from './ui/TimingPanel'
import { analyseVideo, type Analysis } from './video/analyseVideo'
import { followVideo } from './video/followVideo'

// The choices in the drop-down lists: the value the app uses, then the text people see.
const MODELS: [ModelVariant, string][] = [
  ['lite', 'Lite (fastest)'],
  ['full', 'Full'],
  ['heavy', 'Heavy (most accurate)'],
]
const FRAME_RATES: [number, string][] = [
  [30, '30'],
  [60, '60'],
]
const VIEWS: [CameraView, string][] = [
  ['side', 'Side'],
  ['front', 'Front'],
  ['back', 'Back'],
]

/** The only lift so far. Once there are more, this becomes a setting like the others. */
const EXERCISE: Exercise = 'squat'

/** What the app is doing with the chosen video. Each step carries only the details it needs. */
type Status =
  | { step: 'idle' }
  | { step: 'loading' }
  | { step: 'running'; done: number; total: number }
  | { step: 'done'; analysis: Analysis }
  | { step: 'failed'; message: string }

/** Draws a skeleton on the canvas, or wipes the canvas when there is none. */
function draw(canvas: HTMLCanvasElement, skeleton: Skeleton | null) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (skeleton) drawSkeleton(ctx, skeleton)
  else ctx.clearRect(0, 0, canvas.width, canvas.height)
}

/** The clip's name with another ending, so "squat-01.mp4" becomes "squat-01.json". */
function fileName(clip: string, ending: string): string {
  return `${clip.replace(/\.[^.]+$/, '')}${ending}`
}

export default function App() {
  // The video and canvas on the page, and the switch that cancels a running analysis.
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  // What you chose.
  const [clip, setClip] = useState<{ name: string; url: string } | null>(null)
  const [variant, setVariant] = useState<ModelVariant>('full')
  const [fps, setFps] = useState(30)
  const [view, setView] = useState<CameraView>('side')

  // What the app knows so far. `aspect` is the video's width divided by its height, once it's loaded.
  const [aspect, setAspect] = useState<number | null>(null)
  const [status, setStatus] = useState<Status>({ step: 'idle' })
  const [frameIndex, setFrameIndex] = useState(0)

  // Your own judgement of the clip, and the points tapped so far while you measure an angle.
  const [labels, setLabels] = useState<Labels>(emptyLabels('', EXERCISE))
  const [points, setPoints] = useState<Point[] | null>(null)

  const busy = status.step === 'loading' || status.step === 'running'
  const analysis = status.step === 'done' ? status.analysis : null

  // Clean and measure the set once. After that the page only looks things up.
  const results = useMemo(() => {
    if (!analysis) return null
    const { recording } = analysis
    const set = cleanRecording(recording)
    const profile = profileFor(recording.exercise, recording.view)
    return {
      recording,
      set,
      profile,
      tracks: profile && followAngles(set, profile, profile.correction),
    }
  }, [analysis])

  // Release the previous video file when a new one is chosen.
  useEffect(() => {
    if (!clip) return
    return () => URL.revokeObjectURL(clip.url)
  }, [clip])

  // Once a set is analysed, keep the skeleton and the angles in step with the video.
  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!results || !video || !canvas) return
    const { recording, set } = results
    return followVideo(video, (time) => {
      const index = frameIndexAt(time, recording.fps, recording.frames.length)
      draw(canvas, set.frames[index])
      setFrameIndex(index)
    })
  }, [results])

  /** A clip was chosen: show it, and forget everything about the previous one. */
  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (canvasRef.current) draw(canvasRef.current, null)
    setClip({ name: file.name, url: URL.createObjectURL(file) })
    setLabels(emptyLabels(file.name, EXERCISE))
    setPoints(null)
    setAspect(null)
    setStatus({ step: 'idle' })
  }

  /** The browser has opened the video and knows its size, so the canvas can take the same size. */
  function handleLoadedMetadata() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return
    // Some browsers open a video they can't show, with a width of 0.
    if (!video.videoWidth) {
      handleUnplayable()
      return
    }
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    setAspect(video.videoWidth / video.videoHeight)
  }

  /** The browser can't show this file at all. */
  function handleUnplayable() {
    const message = "This browser can't play this video. It may be HEVC: film in H.264 instead."
    setStatus({ step: 'failed', message })
  }

  /** The Analyse button: takes the whole video through the model and shows the progress. */
  async function handleAnalyse() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!clip || !video || !canvas) return
    const controller = new AbortController()
    abortRef.current = controller
    setPoints(null)
    setStatus({ step: 'loading' })
    draw(canvas, null)
    try {
      const result = await analyseVideo(
        video,
        {
          clip: clip.name,
          exercise: EXERCISE,
          variant,
          fps,
          view,
          onFrame: (done, total, skeleton) => {
            draw(canvas, skeleton)
            setStatus({ step: 'running', done, total })
          },
        },
        controller.signal,
      )
      setStatus({ step: 'done', analysis: result })
    } catch (error) {
      draw(canvas, null)
      // Pressing Cancel ends up here too, but that isn't a problem to report.
      if (controller.signal.aborted) setStatus({ step: 'idle' })
      else {
        const message = error instanceof Error ? error.message : String(error)
        setStatus({ step: 'failed', message })
      }
    }
  }

  /** The slider: takes the video to one frame. */
  function handleSeek(index: number) {
    const video = videoRef.current
    if (!video || !results) return
    video.pause()
    video.currentTime = frameTime(index, results.recording.fps)
    // Move the marker right away. The skeleton follows as soon as the picture is there.
    setFrameIndex(index)
    // Points on another picture mean nothing, so start over.
    if (points) setPoints([])
  }

  /** The Measure button: starts with no points, or stops. */
  function handleMeasure() {
    videoRef.current?.pause()
    setPoints(points ? null : [])
  }

  /** A tap on the video while measuring. The third one completes the angle. */
  function handleTap(point: Point) {
    if (!points || !results) return
    // A double click lands twice on the same spot. Ignore the second one.
    const last = points.at(-1)
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 5) return
    const [a, b] = points
    if (!a || !b) {
      setPoints([...points, point])
      return
    }
    const time = Number(frameTime(frameIndex, results.recording.fps).toFixed(3))
    const angle = Number(angleDeg(a, b, point).toFixed(1))
    // Measuring a frame again replaces what was there.
    const others = labels.angles.filter((one) => one.time !== time)
    const angles = [...others, { time, angle }].sort((one, two) => one.time - two.time)
    setLabels({ ...labels, angles })
    setPoints(null)
  }

  /** The app's own angle at a moment in the video, to compare with yours. */
  function appAngle(time: number): number | null {
    if (!results?.tracks) return null
    const { values } = results.tracks[0]
    return values[frameIndexAt(time, results.recording.fps, values.length)]
  }

  // Until the video's shape is known, keep a wide space free for it.
  const shape = aspect ?? 16 / 9

  return (
    <Container component="main" maxWidth="lg" sx={{ py: 2 }}>
      <Stack spacing={2}>
        <Box component="header">
          <Typography variant="h5" component="h1">
            Movement analyser
          </Typography>
          <Typography color="textSecondary">
            Week 3 · Follow every angle through the set, and check them against your own eye.
          </Typography>
        </Box>

        <TextField
          type="file"
          fullWidth
          label="Video"
          disabled={busy}
          onChange={handleFile}
          // A file field always shows some text, so keep its label above that.
          slotProps={{ htmlInput: { accept: 'video/*' }, inputLabel: { shrink: true } }}
        />

        {/* The settings: below each other on a phone, side by side on a laptop. */}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <ChoiceField
            label="Model"
            value={variant}
            choices={MODELS}
            disabled={busy}
            onChange={setVariant}
          />
          <ChoiceField
            label="Frames per second"
            value={fps}
            choices={FRAME_RATES}
            disabled={busy}
            onChange={setFps}
          />
          <ChoiceField
            label="Camera view"
            value={view}
            choices={VIEWS}
            disabled={busy}
            onChange={setView}
          />
        </Stack>

        {/* Start or cancel, and how far along it is. */}
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
          {busy ? (
            <Button variant="outlined" onClick={() => abortRef.current?.abort()}>
              Cancel
            </Button>
          ) : (
            <Button variant="contained" onClick={handleAnalyse} disabled={!aspect}>
              Analyse
            </Button>
          )}
          {status.step === 'loading' && <Typography role="status">Loading the model…</Typography>}
          {status.step === 'running' && (
            <>
              <LinearProgress
                variant="determinate"
                value={(100 * status.done) / status.total}
                aria-label="Frames analysed"
                sx={{ flexGrow: 1 }}
              />
              <Typography>
                {status.done} of {status.total} frames
              </Typography>
            </>
          )}
        </Stack>
        {status.step === 'failed' && <Alert severity="error">{status.message}</Alert>}

        {clip ? (
          // On a laptop the results stand next to the video, so you can see both at once.
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              alignItems: 'start',
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                md: `repeat(${results ? 2 : 1}, minmax(0, 1fr))`,
              },
            }}
          >
            {/* As wide as there's room for, but never taller than most of the screen. */}
            <Box
              sx={{
                position: { xs: 'relative', md: 'sticky' },
                top: { md: 16 },
                justifySelf: 'center',
                width: {
                  xs: `min(100%, calc(60vh * ${shape}))`,
                  md: `min(100%, calc(85vh * ${shape}))`,
                },
                aspectRatio: shape,
                overflow: 'hidden',
                borderRadius: 1,
                bgcolor: 'black',
              }}
            >
              <Box
                component="video"
                ref={videoRef}
                src={clip.url}
                controls={!busy && !points}
                muted
                playsInline
                preload="auto"
                onLoadedMetadata={handleLoadedMetadata}
                onError={handleUnplayable}
                sx={LAYER}
              />
              {/*
                Clicks go through the drawing, so the video's own controls still work. It hides while
                you measure, so the model's joints can't steer you.
              */}
              <Box
                component="canvas"
                ref={canvasRef}
                aria-hidden="true"
                sx={{ ...LAYER, pointerEvents: 'none', visibility: points ? 'hidden' : 'visible' }}
              />
              {points && results?.profile && (
                <MeasureLayer
                  width={results.recording.width}
                  height={results.recording.height}
                  parts={results.profile.main.parts}
                  points={points}
                  onTap={handleTap}
                />
              )}
            </Box>

            {analysis && results && (
              <Stack spacing={2}>
                {results.profile && results.tracks ? (
                  <>
                    <AnglesPanel
                      tracks={results.tracks}
                      fps={results.recording.fps}
                      frameIndex={frameIndex}
                      onSeek={handleSeek}
                    />
                    <LabelsPanel
                      labels={labels}
                      onChange={setLabels}
                      angleName={results.profile.main.name}
                      appAngle={appAngle}
                      measuring={points !== null}
                      onMeasure={handleMeasure}
                      onSave={() =>
                        downloadText(fileName(labels.clip, '.labels.json'), labelsToJson(labels))
                      }
                    />
                  </>
                ) : (
                  <Alert severity="info">
                    There are no angles for this camera view yet. For a squat, film from the side.
                  </Alert>
                )}
                <TimingPanel analysis={analysis} />
                <Button
                  variant="outlined"
                  sx={{ alignSelf: 'flex-start' }}
                  onClick={() =>
                    downloadText(
                      fileName(results.recording.clip, '.json'),
                      recordingToJson(results.recording),
                    )
                  }
                >
                  Save joints as JSON
                </Button>
              </Stack>
            )}
          </Box>
        ) : (
          <Typography color="textSecondary">Choose a side-view video of a set to start.</Typography>
        )}
      </Stack>
    </Container>
  )
}
```

## Step 5: Add the tests

Three unit test files change with the code they check, and five are new.

Replace `src/engine/geometry.test.ts` with:

```ts
/**
 * Purpose: Unit tests for geometry.ts.
 * How it works: It measures angles whose answers are known, such as a right angle. Runs with
 * `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { angleDeg, leanDeg, slopeDeg } from './geometry'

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
    const a = { x: 3, y: 7 }
    const b = { x: 1, y: 2 }
    const c = { x: 8, y: 1 }
    expect(angleDeg(a, b, c)).toBeCloseTo(angleDeg(c, b, a))
  })

  it('returns NaN when an outer point sits on the joint', () => {
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNaN()
  })
})

// In a picture y runs down, so { x: 0, y: -10 } lies straight above the origin.
const origin = { x: 0, y: 0 }

describe('slopeDeg', () => {
  it('is 90 for straight up, 0 for level and below 0 for downhill', () => {
    expect(slopeDeg(origin, { x: 0, y: -10 })).toBeCloseTo(90)
    expect(slopeDeg(origin, { x: 10, y: 0 })).toBeCloseTo(0)
    expect(slopeDeg(origin, { x: 10, y: 10 })).toBeCloseTo(-45)
  })

  it('is the same to the left and to the right', () => {
    expect(slopeDeg(origin, { x: -7, y: -3 })).toBeCloseTo(slopeDeg(origin, { x: 7, y: -3 }))
  })
})

describe('leanDeg', () => {
  it('is 0 when upright and above 0 when leaning forwards', () => {
    expect(leanDeg(origin, { x: 0, y: -10 }, 1)).toBeCloseTo(0)
    expect(leanDeg(origin, { x: 10, y: -10 }, 1)).toBeCloseTo(45)
    expect(leanDeg(origin, { x: -10, y: -10 }, 1)).toBeCloseTo(-45)
  })

  it('turns around when forwards is to the left', () => {
    expect(leanDeg(origin, { x: -10, y: -10 }, -1)).toBeCloseTo(45)
  })
})
```

Replace `src/engine/angles.test.ts` with:

```ts
/**
 * Purpose: Unit tests for angles.ts.
 * How it works: It measures a made-up skeleton at the bottom of a squat, where the answers are
 * known. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { measure, nearSide } from './angles'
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

describe('measure', () => {
  it('measures the angle at a joint', () => {
    const knee = { kind: 'corner', parts: ['Hip', 'Knee', 'Ankle'] } as const
    const hip = { kind: 'corner', parts: ['Shoulder', 'Hip', 'Knee'] } as const
    expect(measure(squatBottom, knee, 'left', 1)).toBeCloseTo(84.29, 1)
    expect(measure(squatBottom, hip, 'left', 1)).toBeCloseTo(63.43, 1)
  })

  it('measures a line against the floor and against upright', () => {
    const thigh = { kind: 'slope', parts: ['Knee', 'Hip'] } as const
    const torso = { kind: 'lean', parts: ['Hip', 'Shoulder'] } as const
    expect(measure(squatBottom, thigh, 'left', 1)).toBeCloseTo(0)
    expect(measure(squatBottom, torso, 'left', 1)).toBeCloseTo(26.57, 1)
  })

  it('uses the side it is told to', () => {
    const shin = { kind: 'lean', parts: ['Ankle', 'Knee'] } as const
    const rightLeg: Skeleton = { ...squatBottom, rightKnee: joint(590, 405) }
    expect(measure(rightLeg, shin, 'right', 1)).toBeCloseTo(45)
  })

  it('works for other lifts too, such as the elbow in a curl', () => {
    const elbow = { kind: 'corner', parts: ['Shoulder', 'Elbow', 'Wrist'] } as const
    const arm: Skeleton = {
      leftShoulder: joint(0, 0),
      leftElbow: joint(0, 100),
      leftWrist: joint(100, 100),
    }
    expect(measure(arm, elbow, 'left', 1)).toBeCloseTo(90)
  })

  it('gives null when a joint is missing', () => {
    const knee = { kind: 'corner', parts: ['Hip', 'Knee', 'Ankle'] } as const
    expect(measure({ leftHip: joint(0, 0), leftKnee: joint(0, 100) }, knee, 'left', 1)).toBeNull()
    expect(measure({}, knee, 'left', 1)).toBeNull()
  })
})
```

Replace `src/engine/fixtures.test.ts`. It now also checks that every fixture has knee angles:

```ts
/**
 * Purpose: Checks that every recording you saved in the fixtures folder can still be used.
 * How it works: Vite loads all the files as text, and each one is opened, cleaned and measured like
 * the app would. With no files yet, it simply passes. Runs with `pnpm test`, without a browser.
 */
import { expect, it } from 'vitest'
import { cleanRecording } from './clean'
import { followAngles, profileFor } from './profiles'
import { recordingFromJson } from './recording'

/** Every recording saved in the fixtures folder, as text. */
const fixtures = import.meta.glob<string>('/fixtures/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
})

it('every fixture is a usable recording', () => {
  for (const [path, text] of Object.entries(fixtures)) {
    const recording = recordingFromJson(text)
    const { exercise, view, fps, width, height, frames } = recording
    expect(Math.min(fps, width, height), `${path}: frame rate and size`).toBeGreaterThan(0)
    const found = frames.filter((skeleton) => skeleton !== null).length
    expect(found, `${path}: frames with a person in`).toBeGreaterThan(frames.length / 2)

    const profile = profileFor(exercise, view)
    if (!profile) continue
    const [main] = followAngles(cleanRecording(recording), profile, profile.correction)
    const measured = main.values.filter((angle) => angle !== null).length
    expect(measured, `${path}: frames with a ${main.name} angle`).toBeGreaterThan(frames.length / 2)
  }
})
```

Create `src/engine/clean.test.ts`:

```ts
/**
 * Purpose: Unit tests for clean.ts.
 * How it works: It makes up a 4-second set in which the hip goes down and up once, spoils it with
 * jitter, gaps and bad guesses, and checks what comes out. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { cleanRecording, smooth } from './clean'
import type { Recording } from './recording'
import type { Joint, Skeleton } from './types'

const FPS = 30
const FRAMES = 120
const joint = (x: number, y: number, visibility = 0.9): Joint => ({ x, y, visibility })

/** Hip height in pixels: 500 when standing, 800 at the bottom, halfway through the set. */
const hipHeight = (i: number) => 650 - 150 * Math.cos((2 * Math.PI * i) / FRAMES)

/** A lifter seen from the right side, facing right. */
function skeletonAt(i: number): Skeleton {
  return {
    rightShoulder: joint(300, hipHeight(i) - 400),
    rightHip: joint(300, hipHeight(i)),
    rightKnee: joint(350, 900),
    rightAnkle: joint(300, 1200),
    rightHeel: joint(280, 1240),
    rightToe: joint(400, 1240),
  }
}

/** The set as a recording, after `spoil` has had a go at each frame. */
function setOf(spoil: (skeleton: Skeleton, i: number) => Skeleton | null): Recording {
  return {
    clip: 'made-up.mp4',
    exercise: 'squat',
    view: 'side',
    model: 'made-up',
    fps: FPS,
    width: 1080,
    height: 1920,
    frames: Array.from({ length: FRAMES }, (_, i) => spoil(skeletonAt(i), i)),
  }
}

/** The height of the hip in each cleaned frame, or undefined where it's missing. */
const hips = (recording: Recording) =>
  cleanRecording(recording).frames.map((skeleton) => skeleton?.rightHip?.y)

describe('smooth', () => {
  it('leaves a steady value alone, right up to both ends', () => {
    for (const value of smooth(Array(40).fill(7), FPS)) expect(value).toBeCloseTo(7)
  })

  it('leaves a steady movement alone, right up to both ends', () => {
    const line = Array.from({ length: 40 }, (_, i) => 3 * i)
    smooth(line, FPS).forEach((value, i) => expect(value).toBeCloseTo(line[i], 1))
  })

  it('copes with very short lists', () => {
    expect(smooth([5], FPS)).toEqual([5])
    expect(smooth([5, 5], FPS)).toHaveLength(2)
  })
})

describe('cleanRecording', () => {
  it('takes out jitter without moving the bottom of the rep', () => {
    // Shake the hip 6 pixels up and down, every frame.
    const shaken = setOf((skeleton, i) => {
      skeleton.rightHip = joint(300, hipHeight(i) + (i % 2 ? 6 : -6))
      return skeleton
    })
    const cleaned = hips(shaken) as number[]
    const errors = cleaned.map((y, i) => Math.abs(y - hipHeight(i)))
    // The first and last frames have nothing on one side to average with, so leave those out.
    expect(Math.max(...errors.slice(5, -5))).toBeLessThan(1)
    // The lowest point is still halfway, so nothing came out late.
    expect(cleaned.indexOf(Math.max(...cleaned))).toBeCloseTo(FRAMES / 2, -0.5)
  })

  it('fills a short gap', () => {
    const cleaned = hips(setOf((skeleton, i) => (i >= 50 && i < 56 ? null : skeleton)))
    for (let i = 50; i < 56; i++) expect(Math.abs((cleaned[i] ?? 0) - hipHeight(i))).toBeLessThan(5)
  })

  it('leaves a long gap empty', () => {
    const cleaned = hips(setOf((skeleton, i) => (i >= 50 && i < 65 ? null : skeleton)))
    expect(cleaned[49]).toBeDefined()
    expect(cleaned.slice(50, 65)).toEqual(Array(15).fill(undefined))
    expect(cleaned[65]).toBeDefined()
  })

  it('ignores a joint while the model is only guessing', () => {
    // For three frames the hip jumps far away, and the model isn't sure of it.
    const cleaned = hips(
      setOf((skeleton, i) => {
        if (i >= 60 && i < 63) skeleton.rightHip = joint(900, 100, 0.2)
        return skeleton
      }),
    )
    expect(Math.abs((cleaned[61] ?? 0) - hipHeight(61))).toBeLessThan(5)
  })

  it('settles on one side and one direction for the whole set', () => {
    const { side, facing } = cleanRecording(
      setOf((skeleton, i) => {
        // In one frame out of ten the far side looks clearer, and the foot points the other way.
        if (i % 10 !== 0) return skeleton
        return {
          ...skeleton,
          rightToe: joint(200, 1240),
          leftShoulder: joint(310, 100, 1),
          leftHip: joint(310, 500, 1),
          leftKnee: joint(360, 900, 1),
          leftAnkle: joint(310, 1200, 1),
        }
      }),
    )
    expect(side).toBe('right')
    expect(facing).toBe(1)
  })

  it('smooths the line of the back too, and keeps its gaps', () => {
    const { frames } = cleanRecording(
      setOf((skeleton, i) => ({
        ...skeleton,
        back: [{ x: 250 + (i % 2 ? 4 : -4), y: 300 }, null],
      })),
    )
    for (const skeleton of frames.slice(5, -5)) {
      expect(Math.abs((skeleton?.back?.[0]?.x ?? 0) - 250)).toBeLessThan(1)
      expect(skeleton?.back?.[1]).toBeNull()
    }
  })
})
```

Create `src/engine/correction.test.ts`:

```ts
/**
 * Purpose: Unit tests for correction.ts.
 * How it works: It makes up pairs with a known error and checks that the correction finds it. Runs
 * with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { averageError, correct, fitCorrection, NO_CORRECTION, type Pair } from './correction'

/** What the app would read if it were off in a fixed way: too high at the bottom, right at the top. */
const pairAt = (hand: number): Pair => ({ hand, app: 0.95 * hand + 9 })

describe('fitCorrection', () => {
  it('finds an error that changes with the angle', () => {
    const correction = fitCorrection([55, 60, 110, 120, 175, 180].map(pairAt))
    expect(correct(pairAt(90).app, correction)).toBeCloseTo(90)
    expect(correct(pairAt(180).app, correction)).toBeCloseTo(180)
  })

  it('only shifts the angles when they are all close together', () => {
    const pairs = [
      { hand: 55, app: 59 },
      { hand: 60, app: 66 },
      { hand: 58, app: 63 },
    ]
    expect(fitCorrection(pairs)).toEqual({ scale: 1, offset: expect.closeTo(-5) })
  })

  it('changes nothing without any pairs', () => {
    expect(fitCorrection([])).toEqual(NO_CORRECTION)
  })
})

describe('averageError', () => {
  it('counts too high and too low alike', () => {
    const pairs = [
      { hand: 60, app: 64 },
      { hand: 60, app: 58 },
    ]
    expect(averageError(pairs, NO_CORRECTION)).toBeCloseTo(3)
  })
})
```

Create `src/engine/profiles.test.ts`:

```ts
/**
 * Purpose: Unit tests for profiles.ts.
 * How it works: It measures two made-up frames, standing and at the bottom, where the answers are
 * known. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import type { CleanSet } from './clean'
import { NO_CORRECTION } from './correction'
import { followAngles, profileFor, type Profile } from './profiles'
import type { Joint } from './types'

const joint = (x: number, y: number): Joint => ({ x, y, visibility: 1 })

/** Facing left: upright at first, then with the thigh level and the shin and torso at 45 degrees. */
const set: CleanSet = {
  side: 'left',
  facing: -1,
  frames: [
    {
      leftShoulder: joint(500, 100),
      leftHip: joint(500, 500),
      leftKnee: joint(500, 900),
      leftAnkle: joint(500, 1300),
    },
    {
      leftShoulder: joint(400, 600),
      leftHip: joint(700, 900),
      leftKnee: joint(300, 900),
      leftAnkle: joint(600, 1200),
    },
    null,
  ],
}

const squat = profileFor('squat', 'side') as Profile

describe('profileFor', () => {
  it('knows the squat from the side, and says so when it has no profile', () => {
    expect(squat.main.name).toBe('Knee')
    expect(profileFor('squat', 'back')).toBeNull()
  })
})

describe('followAngles', () => {
  it('measures every angle on every frame', () => {
    const tracks = followAngles(set, squat, NO_CORRECTION)
    const expected = [
      ['Knee', 180, 45],
      ['Hip', 180, 45],
      ['Thigh', 90, 0],
      ['Torso', 0, 45],
      ['Shin', 0, 45],
    ] as const
    expect(tracks.map(({ name }) => name)).toEqual(expected.map(([name]) => name))
    expected.forEach(([, standing, bottom], i) => {
      expect(tracks[i].values[0]).toBeCloseTo(standing)
      expect(tracks[i].values[1]).toBeCloseTo(bottom)
      expect(tracks[i].values[2]).toBeNull()
    })
  })

  it('corrects the main angle and leaves the others alone', () => {
    const [knee, hip] = followAngles(set, squat, { scale: 1, offset: -5 })
    expect(knee.values[1]).toBeCloseTo(40)
    expect(hip.values[1]).toBeCloseTo(45)
  })
})
```

Create `src/engine/labels.test.ts`:

```ts
/**
 * Purpose: Unit tests for labels.ts.
 * How it works: It saves made-up labels and reads them back, then matches them with a made-up
 * recording. Runs with `pnpm test`, without a browser.
 */
import { describe, expect, it } from 'vitest'
import { labelsFromJson, labelsToJson, pairAngles, type Labels } from './labels'
import { profileFor, type Profile } from './profiles'
import type { Recording } from './recording'
import type { Skeleton } from './types'

const labels: Labels = {
  clip: 'squat-01.mp4',
  exercise: 'squat',
  reps: 3,
  deep: [1, 3],
  angles: [
    { time: 0.511, angle: 175 },
    { time: 2.511, angle: 82 },
  ],
}

describe('labels files', () => {
  it('come back the same after saving', () => {
    expect(labelsFromJson(labelsToJson(labels))).toEqual(labels)
  })

  it('refuse other JSON files', () => {
    expect(() => labelsFromJson('{"format":"movement-analyser-recording"}')).toThrow(
      'does not hold movement analyser labels',
    )
  })
})

describe('pairAngles', () => {
  const joint = (x: number, y: number) => ({ x, y, visibility: 1 })
  const standing: Skeleton = {
    rightHip: joint(500, 500),
    rightKnee: joint(500, 900),
    rightAnkle: joint(500, 1300),
  }
  // The knee bent to a right angle.
  const low: Skeleton = { ...standing, rightHip: joint(100, 900) }
  const squat = profileFor('squat', 'side') as Profile
  const recording: Recording = {
    clip: 'squat-01.mp4',
    exercise: 'squat',
    view: 'side',
    model: 'made-up',
    fps: 30,
    width: 1080,
    height: 1920,
    // Two seconds up, then two seconds down.
    frames: [...Array<Skeleton>(60).fill(standing), ...Array<Skeleton>(60).fill(low)],
  }

  it('puts your angle next to the app’s for the same moment', () => {
    expect(pairAngles(recording, labels, squat)).toEqual([
      { app: expect.closeTo(180, 0), hand: 175 },
      { app: expect.closeTo(90, 0), hand: 82 },
    ])
  })

  it('refuses labels that go on after the recording has ended', () => {
    const cut = { ...recording, frames: recording.frames.slice(0, 60) }
    expect(() => pairAngles(cut, labels, squat)).toThrow('ends before that')
  })
})
```

Create `src/engine/accuracy.test.ts`. It compares the app’s knee angle with yours, and skips itself until Step 8 gives it something to compare:

```ts
/**
 * Purpose: Checks the app's main angle against the angles you measured by hand. `pnpm accuracy` runs
 * only this file.
 * How it works: Every file in the labels folder is matched with the recording of the same clip in the
 * fixtures folder. Every second clip is kept aside: the others work out the correction, and the ones
 * kept aside check it. A correction always looks good on the clips it was made from.
 */
import { expect, it } from 'vitest'
import { averageError, fitCorrection } from './correction'
import { labelsFromJson, pairAngles } from './labels'
import { PROFILES } from './profiles'
import { recordingFromJson } from './recording'

const recordings = import.meta.glob<string>('/fixtures/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const labelFiles = import.meta.glob<string>('/labels/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** With fewer clips than this, too few are left to check with. */
const MIN_CLIPS = 4

/** The target from the build plan, in degrees. */
const TARGET = 5

/** Every labelled clip together with its recording, in order of name. */
function loadClips() {
  return Object.values(labelFiles).map((text) => {
    const labels = labelsFromJson(text)
    const name = labels.clip.replace(/\.[^.]+$/, '')
    const file = recordings[`/fixtures/${name}.json`]
    if (!file)
      throw new Error(`${name} has labels but no recording: save it as fixtures/${name}.json.`)
    return { name, labels, recording: recordingFromJson(file) }
  })
}

const degrees = (value: number) => `${value.toFixed(1)}°`

it.for(PROFILES)(
  `$exercise, $view view: the main angle is within ${TARGET}° of yours`,
  (profile, { skip }) => {
    const clips = loadClips()
      .filter(
        ({ recording: { exercise, view } }) =>
          exercise === profile.exercise && view === profile.view,
      )
      .map(({ name, labels, recording }) => ({
        name,
        pairs: pairAngles(recording, labels, profile),
      }))
      .filter(({ pairs }) => pairs.length > 0)
    if (clips.length === 0) skip('no clip has angles measured by hand yet')

    const best = fitCorrection(clips.filter((_, i) => i % 2 === 0).flatMap(({ pairs }) => pairs))
    const aside = clips.filter((_, i) => i % 2 === 1).flatMap(({ pairs }) => pairs)
    const lines = clips.map(({ name, pairs }, i) => {
      const role = i % 2 === 0 ? 'makes the correction' : 'checks it'
      return `  ${name}: ${pairs.length} angles, off by ${degrees(averageError(pairs, profile.correction))} (${role})`
    })
    console.log(
      [
        `${profile.main.name} angle against yours, with the correction now in profiles.ts:`,
        ...lines,
        'Best correction from the clips that make it:',
        `  correction: { scale: ${best.scale.toFixed(3)}, offset: ${best.offset.toFixed(1)} },`,
        ...(aside.length > 0
          ? [`With that, the clips that check it are off by ${degrees(averageError(aside, best))}.`]
          : []),
      ].join('\n'),
    )

    if (clips.length < MIN_CLIPS) skip(`only ${clips.length} of the ${MIN_CLIPS} clips it needs`)
    expect(averageError(aside, profile.correction)).toBeLessThanOrEqual(TARGET)
  },
)
```

Replace `playwright/analyse.spec.ts`. The browser tests now also move the slider, measure the knee by hand and save both files:

```ts
/**
 * Purpose: Browser tests for the parts the unit tests can't reach: loading the model, reading the
 * video, drawing on it, and everything you do with the mouse.
 * How it works: Playwright uses the app like a person would, with a 3-second clip of one squat.
 * The clip shows a drawn figure, not a real person, so it can safely be in a public project.
 * Runs with `pnpm test:playwright`, or with `pnpm test:safari` for Safari's engine.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { cleanRecording } from '../src/engine/clean'
import { NO_CORRECTION } from '../src/engine/correction'
import { labelsFromJson } from '../src/engine/labels'
import { followAngles, profileFor } from '../src/engine/profiles'
import { recordingFromJson } from '../src/engine/recording'

/** One squat: 3 seconds at 30 frames per second, with the bottom at 1.5 seconds. */
const CLIP = join(import.meta.dirname, 'drawn-squat-3s.mp4')
const FRAMES = 90
const BOTTOM = { frame: 46, time: 1.51, knee: 65 }

/** The joints in that frame, as shares of the picture's width and height, and the angle they make. */
const BY_HAND = { hip: [0.3, 0.675], knee: [0.62, 0.677], ankle: [0.485, 0.828], angle: 64 }

/** Opens the app, chooses the clip and presses Analyse. */
async function startAnalysis(page: Page) {
  await page.goto('/')
  await page.getByLabel('Video').setInputFiles(CLIP)
  await page.getByRole('button', { name: 'Analyse' }).click()
}

/** Presses a button that saves a file, and gives back the text in it. */
async function savedText(page: Page, button: string): Promise<string> {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: button }).click()
  return readFile(await (await download).path(), 'utf8')
}

test('follows a squat, measures by hand and saves both files', async ({ page }) => {
  await test.step('analyse the clip', async () => {
    await startAnalysis(page)
    // Wait for the result or an error. An error fails the next line, which prints the app's message.
    const problem = page.getByRole('alert')
    const result = page.getByRole('heading', { name: 'Timing' })
    await expect(result.or(problem)).toBeVisible({ timeout: 150_000 })
    expect(await problem.allTextContents()).toEqual([])
  })

  await test.step('move to the bottom of the squat', async () => {
    await page.getByRole('slider', { name: 'Frame' }).fill(`${BOTTOM.frame - 1}`)
    await expect(page.getByText(`Frame ${BOTTOM.frame} of ${FRAMES}`)).toBeVisible()
    // The video has to follow the slider.
    const video = page.locator('video')
    const time = () => video.evaluate((element: HTMLVideoElement) => element.currentTime)
    await expect.poll(time).toBeCloseTo(BOTTOM.time, 1)
    // An empty canvas holds only zeros, so any other number means something was drawn.
    const isDrawn = () =>
      page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height)
        return pixels?.data.some((value) => value > 0)
      })
    await expect.poll(isDrawn, 'skeleton drawn over the video').toBe(true)
  })

  await test.step('show and hide lines in the chart', async () => {
    const lines = page.locator('.MuiLineChart-line')
    await expect(lines).toHaveCount(1)
    const torso = page.getByRole('button', { name: /^Torso/ })
    await torso.click()
    await expect(lines).toHaveCount(2)
    await torso.click()
    await expect(lines).toHaveCount(1)
    // The last line stays, so the chart is never empty.
    await page.getByRole('button', { name: /^Knee/ }).click()
    await expect(lines).toHaveCount(1)
  })

  await test.step('measure the knee by hand', async () => {
    await page.getByRole('button', { name: 'Measure this frame' }).click()
    for (const part of ['hip', 'knee', 'ankle'] as const) {
      const layer = page.getByRole('img', { name: `Tap your ${part}` })
      const box = await layer.boundingBox()
      if (!box) throw new Error('The layer to tap on is missing.')
      const [x, y] = BY_HAND[part]
      await layer.click({ position: { x: x * box.width, y: y * box.height } })
    }
    const row = page.getByRole('row', { name: `${BOTTOM.time} s` })
    await expect(row).toContainText(`${BY_HAND.angle}°`)
  })

  await test.step('save the labels', async () => {
    await page.getByLabel('Reps', { exact: true }).fill('1')
    await page.getByRole('button', { name: 'Rep 1 was deep enough' }).click()
    const labels = labelsFromJson(await savedText(page, 'Save labels'))
    expect(labels).toMatchObject({
      clip: 'drawn-squat-3s.mp4',
      exercise: 'squat',
      reps: 1,
      deep: [1],
    })
    expect(labels.angles).toHaveLength(1)
  })

  await test.step('save the joints', async () => {
    const recording = recordingFromJson(await savedText(page, 'Save joints as JSON'))
    const profile = profileFor(recording.exercise, recording.view)
    if (!profile) throw new Error('There is no profile for this recording.')
    // Every frame should have a knee angle. Leave the correction out, so changing it is safe.
    const [knee] = followAngles(cleanRecording(recording), profile, NO_CORRECTION)
    const angles = knee.values.filter((angle) => angle !== null)
    expect(angles).toHaveLength(FRAMES)
    expect(Math.abs(Math.min(...angles) - BOTTOM.knee)).toBeLessThan(5)
  })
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
```

In `package.json`, replace the `test:safari` line with these two:

```json
    "test:safari": "playwright test --config playwright --project=safari",
    "accuracy": "vitest run src/engine/accuracy.test.ts"
```

Replace `.prettierignore` with this, so Prettier leaves your labels alone too:

```text
# Purpose: What Prettier leaves alone: generated files, downloads, and your saved joints and labels.
# How it works: One name or pattern per line, as in .gitignore.
dist
coverage
public/wasm
public/models/*.task
fixtures
labels
pnpm-lock.yaml
```

## Step 6: Run the checks

```bash
pnpm format
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:playwright
```

| Command | Passes when |
| --- | --- |
| `pnpm format` | It lists the files. Any it had to change were pasted slightly differently, which is fine. |
| `pnpm lint` | It prints no errors. |
| `pnpm typecheck` | It prints no errors. |
| `pnpm test` | It reports 12 test files and 59 tests passed, with 1 skipped. That one waits for your labels. |
| `pnpm build` | It ends with `✓ built in` and a time. A warning that some chunks are larger than 500 kB is fine: that’s the chart library. |
| `pnpm test:playwright` | It ends with `3 passed`. |

## Step 7: Try it

Start `pnpm dev`, open the Local address, and analyse your first clip with **Full**, **30** and **Side**. The knee line should dip once for every rep.

The buttons above the chart show all five angles for the frame on screen. Press one to show or hide its line. One line always stays:

| Angle | What it measures | Standing | At the bottom |
| --- | --- | --- | --- |
| Knee | Hip, knee and ankle | About 180° | Smaller the deeper you go |
| Hip | Shoulder, hip and knee | About 180° | Smaller the more you fold forwards |
| Thigh | Knee to hip, against the floor | About 90° | 0° when level, below 0° when the hip drops under the knee |
| Torso | Hip to shoulder, against upright | About 0° | Larger the further you lean forwards |
| Shin | Ankle to knee, against upright | About 0° | Larger the further the knee moves over the toes |

Drag the slider under the chart to move through the set. The video, the skeleton and the numbers follow. To go frame by frame, click the slider once and use the arrow keys.

Then open the Network address on your phone and analyse a short clip there too.

When it all works, commit, push, and open the pull request into the epic:

```bash
git add .
git commit -m "Clean the joints and follow five angles"
git push -u origin feature/compute-and-chart-angles
gh pr create --base epic/measure-joint-angles --title "Features 1 to 4: Clean the joints, compute and chart the angles, save the exercise" --body ""
```

Merge it once the checks pass:

```bash
gh pr checks --watch && gh pr merge --squash --delete-branch
```

### Finish Epic 6

The epic is finished when the knee line dips once per rep, in step with the video. Open its pull request:

```bash
gh pr create --base release --head epic/measure-joint-angles --title "Epic 6: Measure the joint angles" --body-file - <<'EOF'
- **Clean the joints:** guesses are left out, short gaps are filled and the tremble is smoothed away.
- **Compute the angles:** knee, hip, thigh, torso and shin, for every frame.
- **Chart the angles:** a chart follows them through the whole set, and a slider moves the video.
- **Save the exercise:** every recording says which lift it is. Older files without one count as squats.

You can also count your reps, mark the deep ones and measure the knee by hand on the video. Epic 7 uses that.

## Known limits

- The knee angle hasn't been checked against angles measured by hand yet.
- Only the side view has angles.
EOF
```

Then merge it and publish the notes:

```bash
epic=epic/measure-joint-angles
version=v0.6.0

title=$(gh pr view $epic --json title --jq .title)
notes=$(gh pr view $epic --json body --jq .body)
gh pr checks $epic --watch &&
  gh pr merge $epic --merge --subject "$title" --body "$notes" &&
  gh release create $version --target release --title "$title" --notes "$notes" &&
  git fetch origin && git push origin origin/release:main
```

## Step 8: Film and label your clips

This starts Epic 7. Steps 8 and 9 share one feature branch, because the correction is tested on your labels:

```bash
git fetch origin
git switch -c epic/check-knee-angle origin/release
git push -u origin epic/check-knee-angle
git switch -c feature/correct-knee-angle
```

The app’s knee angle gets checked against yours, so yours has to be good. The hip is the hard part, because shorts hide it. On your first clip, a tap 20 pixels beside the hip changed the angle by about 4°. Bright tape shows you where it is.

### Film

Follow the recording guide in the [build plan](./build-plan.md#recording-guide). Before you start, put a small strip of tape on three places, on the side that faces the camera:

| Place | How to find it |
| --- | --- |
| Hip | The bony bump on the outside, at the top of your thigh. Put your hand there and turn your foot in and out: it’s the bump that moves. Wear tight shorts and stick the tape on them. |
| Knee | The bony bump on the outside, just above the joint. |
| Ankle | The bump on the outside. |

A [study of runners](https://pmc.ncbi.nlm.nih.gov/articles/PMC4387722) measured the knee at these three places. When one person measured the same video twice, the two angles were nearly always within 3° of each other.

Film 10 sets if you can, and at least 4. Name them `squat-01`, `squat-02` and so on, and keep them in the `clips` folder.

### Label

Make a folder for the joints and one for your labels:

```bash
mkdir -p fixtures labels
```

Then do this for every clip, on your laptop and in Chrome:

1. Choose the clip, set **Full**, **30** and **Side**, and press **Analyse**. Use the same settings and browser every time, because each of them changes the angles a little.
2. Press **Save joints as JSON** and move the file to `fixtures`.
3. Fill in **Reps**, then press the number of every rep that was deep enough. In competition, that means the crease of your hip drops below the top of your knee. You can set your own standard, as long as it’s the same for every clip.
4. Move the slider to the bottom of a rep. Press **Measure this frame**, then tap the tape on your hip, knee and ankle. The skeleton hides while you do this, so it can’t steer you.
5. Measure two more frames: one about halfway up, and one standing tall. Together they show whether the app’s error changes with the angle.
6. Press **Save labels** and move the file to `labels`.

The table under the button shows your angle next to the app’s. If they differ, leave yours as it is: the difference is what you want to know.

The app can’t open saved labels again, so finish one clip before you choose the next.

## Step 9: Check the accuracy, and correct it

Once at least 4 clips have labels, run:

```bash
pnpm accuracy
```

It compares your angles with the app’s. Every second clip is kept aside: the others work out a correction, and the ones kept aside check it. That matters, because a correction always looks good on the clips it was made from.

This is what it prints. The numbers come from a trial on four parts of your first clip, measured by eye and without tape:

```text
Knee angle against yours, with the correction now in profiles.ts:
  part-1: 2 angles, off by 3.1° (makes the correction)
  part-2: 2 angles, off by 2.7° (checks it)
  part-3: 2 angles, off by 1.8° (makes the correction)
  part-4: 2 angles, off by 3.6° (checks it)
Best correction from the clips that make it:
  correction: { scale: 1.032, offset: -6.1 },
With that, the clips that check it are off by 1.6°.
```

1. In `src/engine/profiles.ts`, replace the `correction` line in the squat profile with the one it printed for you.
2. Run `pnpm accuracy` again. The clips that check it should now be off by about as much as the last line said.
3. Run `pnpm test`, then commit, push, and open the pull request into the epic:

```bash
git add .
git commit -m "Correct the knee angle with my own measurements"
git push -u origin feature/correct-knee-angle
gh pr create --base epic/check-knee-angle --title "Features 1 to 3: Film and label the first clips, correct the knee angle" --body ""
```

Merge it once the checks pass:

```bash
gh pr checks --watch && gh pr merge --squash --delete-branch
```

### Finish Epic 7

The epic is finished when `pnpm accuracy` passes with the correction in place. The app’s knee angle is then within 5° of yours on average, on clips that had no part in the correction. From then on, a plain `pnpm test` checks it too, on your laptop and on GitHub.

If it’s still more than 5° off, look at the clip that’s off the most. The tape may have shifted, or the camera may not have been straight to your side. More clips help too. The build plan accepts 7° if needed, and keeps another model, RTMPose, in reserve.

Once it passes, open the epic’s pull request. First replace both `__`, with your number of clips and with the number from `pnpm accuracy`:

```bash
gh pr create --base release --head epic/check-knee-angle --title "Epic 7: Check the knee angle by hand" --body-file - <<'EOF'
- **Film your first 10 sets:** __ side-on sets so far. The repository holds their joints, not the videos.
- **Label the clips:** every clip has a rep count, its deep reps and knee angles measured by hand.
- **Correct the knee angle:** `pnpm accuracy` compares the app's angle with mine, and a correction takes the error out.

## Known limits

- The knee angle is off by __ degrees on average, on clips that had no part in the correction.
EOF
```

Then merge it and publish the notes:

```bash
epic=epic/check-knee-angle
version=v0.7.0

title=$(gh pr view $epic --json title --jq .title)
notes=$(gh pr view $epic --json body --jq .body)
gh pr checks $epic --watch &&
  gh pr merge $epic --merge --subject "$title" --body "$notes" &&
  gh release create $version --target release --title "$title" --notes "$notes" &&
  git fetch origin && git push origin origin/release:main
```

## If something goes wrong

| What you see | What to do |
| --- | --- |
| Errors or a blank page during Steps 3 and 4 | The new files depend on each other. Finish Step 4 first. |
| `Failed to resolve import "@mui/x-charts/LineChart"` | Run `pnpm add @mui/x-charts`, then start `pnpm dev` again. |
| `There are no angles for this camera view yet` | Set **Camera view** to Side and analyse the clip again. |
| A gap in a line, or – instead of an angle | The model wasn’t sure of a joint for longer than a quarter of a second. Look for something that hides it, such as a plate, your arm or the rack. |
| `squat-02 has labels but no recording…` | Save that clip’s joints and move the file to `fixtures`. |
| `you measured at 41.2 s, but its recording ends before that` | The labels and the joints come from two videos with the same name. Rename one, then save both files again. |
| `pnpm accuracy` ends with `1 skipped` | It needs at least 4 clips with angles you measured. It already prints how the ones you have compare. |
| `Executable doesn't exist…` | Run `pnpm exec playwright install chromium`, or `webkit` for `pnpm test:safari`. |

For problems with the model, the video or your phone, see the table at the end of the [Week 2 guide](./week-2.md#if-something-goes-wrong).
