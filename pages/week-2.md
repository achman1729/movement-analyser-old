# Week 2 guide

This guide covers [Epic 3](./build-plan.md#epic-3-analyse-the-whole-video), [Epic 4](./build-plan.md#epic-4-replay-and-save-the-set) and the first two features of [Epic 5](./build-plan.md#epic-5-test-in-real-browsers).


Week 2 takes the app from one paused frame to the whole video: pick a clip, press Analyse, and replay it with the skeleton on every frame.

These steps were followed word for word on a finished Week 1 project. In Chrome, a 30-second squat clip came through with all 900 frames read. Safari needs one more step: its engine lost the person in some runs, and Step 2 of the [Week 3 guide](./week-3.md#step-2-make-safari-reliable) fixes that.

## Before you start

You need the finished Week 1 project and one clip:

- **A working Week 1.** Open any video with a person in it, pause, and check the skeleton lines up. Week 2 builds on that code.
- **A clip of about 30 seconds, filmed side-on.** Bodyweight squats at home are fine. Your 10 real sets aren’t needed until Week 3.
- **Clean git.** Run `git status`. If it lists changes, commit them first, so you can always get back to Week 1.

Stop `pnpm dev` with Ctrl+C, and run every command in the `movement-analyser` folder. The app won’t run between Steps 1 and 5, because the new files depend on each other.

The steps also replace the files from Week 1, because every file starts with a short description of its purpose and how it works. `package.json` and `.prettierrc.json` are the exceptions, because those two can’t hold comments.

If you’ve already done some of these steps, start again at Step 1 and paste every file over your own. Steps 5 and 12 say which old files to delete.

## How it fits together

The page steps through the video and hands each picture to a worker, which runs the pose model and sends the joints back.

![The page reads frames while the worker finds joints](./drawings/week-2.svg)

The page reads the next frame while the worker is still busy with the last one, so the slower of the two sets the pace.

Your video never leaves the device. MediaPipe itself does send Google statistics about how it’s used and how fast it runs, as [its privacy notice](https://developers.google.com/edge/mediapipe/solutions/privacy) explains.

## Step 1: Prepare the project

A worker needs a different build of MediaPipe’s runtime from the one Week 1 copied. Replace `scripts/copy-wasm.mjs` with:

```js
/**
 * Purpose: Puts MediaPipe's runtime into public/wasm, so the app serves it itself instead of
 * loading it from another website.
 * How it works: It copies the files the pose worker needs out of node_modules. pnpm runs it by itself
 * after every install.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const target = join(root, 'public', 'wasm')

// On the very first install the package may not be there yet. pnpm runs this again later.
if (!existsSync(source)) {
  console.warn('[copy-wasm] @mediapipe/tasks-vision is not installed yet, skipping.')
  process.exit(0)
}

// The pose model runs in a module worker, which needs the "module" build of the runtime.
// The package also ships other runtimes (about 50 MB) that this app doesn't use.
const files = readdirSync(source).filter((name) => name.startsWith('vision_wasm_module_internal.'))
if (files.length === 0) {
  console.error('[copy-wasm] No vision_wasm_module_internal files in @mediapipe/tasks-vision.')
  process.exit(1)
}

// Start with an empty folder, so files from an older version can't stay behind.
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const name of files) copyFileSync(join(source, name), join(target, name))
console.log(`[copy-wasm] Copied ${files.join(', ')} to public/wasm`)
```

Run it once by hand:

```bash
pnpm run postinstall
```

It should print `[copy-wasm] Copied vision_wasm_module_internal.js, vision_wasm_module_internal.wasm to public/wasm`.

Replace `scripts/download-models.mjs` with this. It works as before, and you don’t need to run it again:

```js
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
```

Put this at the top of `.gitignore`:

```text
# Purpose: What stays out of git: generated files, downloads and your videos.
# How it works: One name or pattern per line. Git skips everything that matches.
```

Add these lines to the end of `.gitignore`, so your videos stay out of git:

```text
# Your videos: too big for git, and private
clips
```

Keep your clips in a `clips` folder inside the project, named `squat-01`, `squat-02` and so on. The app gives the joints it saves the same name as the clip.

Replace `.prettierignore` with this, so Prettier leaves the `fixtures` folder alone. That’s where the saved joints will live:

```text
# Purpose: What Prettier leaves alone: generated files, downloads and your saved joints.
# How it works: One name or pattern per line, as in .gitignore.
dist
coverage
public/wasm
public/models/*.task
fixtures
pnpm-lock.yaml
```

Replace `vite.config.ts` with:

```ts
/**
 * Purpose: Settings for Vite, which runs and builds the app, and for Vitest, which runs the unit
 * tests.
 * How it works: `pnpm dev`, `pnpm build` and `pnpm test` all read this file. The browser tests have
 * their own settings, in the playwright folder.
 */
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Also listen on your local network, so you can open the dev server on your phone.
  server: { host: true },
  preview: { host: true },
  // Only the pose worker loads MediaPipe. Without this, Vite would discover it halfway through your
  // first analysis and reload the page.
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  // Unit tests sit next to the code they test. They run in Node, without a browser.
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
```

Put this at the top of `tsconfig.app.json`:

```json
/*
 * Purpose: TypeScript settings for everything in src: the app and its unit tests.
 * How it works: Vite builds the app, so TypeScript only checks the code and writes no files.
 */
```

Put this at the top of `tsconfig.node.json`:

```json
/*
 * Purpose: TypeScript settings for vite.config.ts.
 * How it works: That file runs in Node, not in the browser, so it gets Node's types.
 */
```

## Step 2: Extend the engine

The `src/engine` folder holds everything that works without a browser. Two new files join it here. `recording.ts` holds every frame’s joints for one video, so from Week 3 on, the analysis needs neither the model nor the video. `back.ts` finds the edge of your back, which Step 11 explains.

Replace `src/engine/types.ts` with:

```ts
/**
 * Purpose: The shapes of data the whole app shares: points, joints and skeletons.
 * How it works: It holds only types and the list of joint names. The rest of the app uses names
 * such as "leftKnee", never a pose model's own point numbers, so the model can be swapped without
 * touching the analysis.
 */

/** A point in video pixels. x runs to the right and y runs down. */
export interface Point {
  x: number
  y: number
}

/** Every joint the app follows, in the order they are saved to a file. */
export const JOINT_NAMES = [
  'nose',
  'leftEar',
  'rightEar',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
  'leftHip',
  'rightHip',
  'leftKnee',
  'rightKnee',
  'leftAnkle',
  'rightAnkle',
  'leftHeel',
  'rightHeel',
  'leftToe',
  'rightToe',
] as const

/** One of the names above. */
export type JointName = (typeof JOINT_NAMES)[number]

/** A joint in video pixels, with the model's 0–1 confidence that it is visible. */
export interface Joint extends Point {
  visibility: number
}

/** The edge of the back, from shoulder height to hip height. Null where it wasn't found. */
export type BackLine = (Point | null)[]

/** One frame's joints. A joint is missing when the model did not return it. */
export type Skeleton = Partial<Record<JointName, Joint>> & { back?: BackLine }
```

Replace `src/engine/geometry.ts` with:

```ts
/**
 * Purpose: The geometry behind every angle in the app.
 * How it works: Plain maths on three points. It knows nothing about bodies or video, which makes it
 * easy to test.
 */
import type { Point } from './types'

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
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}
```

Replace `src/engine/angles.ts` with:

```ts
/**
 * Purpose: Turns one frame's joints into the knee and hip angles shown on the page.
 * How it works: From the side, one half of the body hides the other. So it first finds the side the
 * model sees best, then measures the angles there. A joint that is hard to see gives null, not a
 * wrong number.
 */
import { angleDeg } from './geometry'
import type { Joint, Skeleton } from './types'

export type Side = 'left' | 'right'

/** The joints that decide which side faces the camera. */
const SIDE_PARTS = ['Shoulder', 'Hip', 'Knee', 'Ankle'] as const

/** The side facing the camera: the one whose shoulder, hip, knee and ankle the model sees best. */
export function nearSide(skeleton: Skeleton): Side {
  // Add up how clearly the model sees each joint on one side. A missing joint counts as 0.
  const score = (side: Side) =>
    SIDE_PARTS.reduce(
      (sum, part) => sum + (skeleton[`${side}${part}` as const]?.visibility ?? 0),
      0,
    )
  return score('left') >= score('right') ? 'left' : 'right'
}

/** What can be measured from the side. */
export interface SideAngles {
  side: Side
  /** Angle at the knee between hip and ankle, in degrees. About 180 when standing tall. */
  knee: number | null
  /** Angle at the hip between shoulder and knee, in degrees. About 180 when standing tall. */
  hip: number | null
}

/** True when the joint was found and the model is confident enough about it. */
function isVisible(joint: Joint | undefined, minVisibility: number): joint is Joint {
  return joint !== undefined && joint.visibility >= minVisibility
}

/** The angle at b, or null when any of the three joints can't be seen well enough. */
function angleIfVisible(
  a: Joint | undefined,
  b: Joint | undefined,
  c: Joint | undefined,
  minVisibility: number,
): number | null {
  if (
    !isVisible(a, minVisibility) ||
    !isVisible(b, minVisibility) ||
    !isVisible(c, minVisibility)
  ) {
    return null
  }
  const angle = angleDeg(a, b, c)
  // NaN means two joints landed on the same spot, so there is no angle to show.
  return Number.isNaN(angle) ? null : angle
}

/** Knee and hip angles on the side facing the camera; null where a joint isn't visible enough. */
export function sideAngles(skeleton: Skeleton, minVisibility = 0.5): SideAngles {
  const side = nearSide(skeleton)
  const shoulder = skeleton[`${side}Shoulder` as const]
  const hip = skeleton[`${side}Hip` as const]
  const knee = skeleton[`${side}Knee` as const]
  const ankle = skeleton[`${side}Ankle` as const]
  return {
    side,
    knee: angleIfVisible(hip, knee, ankle, minVisibility),
    hip: angleIfVisible(shoulder, hip, knee, minVisibility),
  }
}
```

Create `src/engine/back.ts`:

```ts
/**
 * Purpose: Finds the edge of the back, which the app draws as a green line in side views.
 * How it works: The pose model has no points on the spine, but it can tell which pixels are the
 * person. From the line between shoulder and hip, this looks backwards for the edge of the body.
 */
import { nearSide } from './angles'
import type { BackLine, Point, Skeleton } from './types'

/** How many points make up the back line. */
const POINTS = 21

/** How far behind the shoulder–hip line to look, as a share of that line's length. */
const REACH = 0.6

/**
 * Traces the edge of the back in a side view. For evenly spaced points between shoulder and hip,
 * it looks straight behind them for the last pixel that belongs to the body.
 */
export function traceBack(
  skeleton: Skeleton,
  isBody: (x: number, y: number) => boolean,
): BackLine | null {
  // Everything is measured on the side facing the camera. Without these four joints it can't work.
  const side = nearSide(skeleton)
  const shoulder = skeleton[`${side}Shoulder` as const]
  const hip = skeleton[`${side}Hip` as const]
  const heel = skeleton[`${side}Heel` as const]
  const toe = skeleton[`${side}Toe` as const]
  if (!shoulder || !hip || !heel || !toe) return null

  // From shoulder to hip, down the torso.
  const downX = hip.x - shoulder.x
  const downY = hip.y - shoulder.y
  const length = Math.hypot(downX, downY)
  // Toes point forwards, so the back is on the other side: 1 when facing right, -1 when facing left.
  const facing = Math.sign(toe.x - heel.x)
  if (length === 0 || facing === 0) return null
  // One step of one pixel, square to the torso and towards the back.
  const backX = (-facing * downY) / length
  const backY = (facing * downX) / length
  const reach = Math.round(REACH * length)

  return Array.from({ length: POINTS }, (_, i): Point | null => {
    // How far down the torso this point sits: 0 at the shoulder, 1 at the hip.
    const share = i / (POINTS - 1)
    // Search from the outside in, so a gap in the middle of the body can't pass for its edge.
    for (let distance = reach; distance > 0; distance--) {
      const x = shoulder.x + share * downX + distance * backX
      const y = shoulder.y + share * downY + distance * backY
      // Already on the body at the first step? Then the edge is further out than we look.
      if (isBody(x, y)) return distance < reach ? { x, y } : null
    }
    return null
  })
}
```

Create `src/engine/recording.ts`:

```ts
/**
 * Purpose: The recording: every frame's joints for one video, and how to save it to a file.
 * How it works: Analysing a clip fills one Recording. Replaying and saving then read that instead of
 * the video. The timing functions match frame numbers to moments in the video, so reading and
 * replaying always agree.
 */
import { JOINT_NAMES, type JointName, type Skeleton } from './types'

/** Which side of the lifter the camera filmed. */
export type CameraView = 'side' | 'front' | 'back'

/** Everything the app keeps about one analysed video. */
export interface Recording {
  /** File name of the video. */
  clip: string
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
interface RecordingFile extends Omit<Recording, 'frames'> {
  format: 'movement-analyser-recording'
  version: 1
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
  const { clip, view, model, fps, width, height, joints } = file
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
  return { clip, view, model, fps, width, height, frames }
}
```

## Step 3: Run the pose model in a Web Worker

Replace `src/pose/mapping.ts` with:

```ts
/**
 * Purpose: The only file that knows how MediaPipe numbers its points.
 * How it works: It looks up each joint's point number, then turns its position from a share of the
 * frame (0 to 1) into pixels. Another pose model would only need its own version of this file.
 */
import { JOINT_NAMES, type JointName, type Skeleton } from '../engine/types'

/** The point number MediaPipe Pose Landmarker (33 points) uses for each named joint. */
export const MEDIAPIPE_INDEX: Readonly<Record<JointName, number>> = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftToe: 31,
  rightToe: 32,
}

/** A landmark as MediaPipe returns it: x and y run from 0 to 1 across the frame. */
export interface NormalizedPoint {
  x: number
  y: number
  visibility?: number
}

/**
 * Turns MediaPipe landmarks into named joints in video pixels.
 * x and y are scaled by width and height separately: angles measured on the raw
 * 0–1 values would be skewed on any video that isn't square.
 */
export function fromMediaPipe(
  landmarks: readonly NormalizedPoint[],
  width: number,
  height: number,
): Skeleton {
  const skeleton: Skeleton = {}
  for (const name of JOINT_NAMES) {
    const point = landmarks[MEDIAPIPE_INDEX[name]]
    // Leave out a joint the model didn't return, instead of guessing where it is.
    if (point) {
      skeleton[name] = {
        x: point.x * width,
        y: point.y * height,
        visibility: point.visibility ?? 0,
      }
    }
  }
  return skeleton
}
```

Create `src/pose/messages.ts`, the messages the page and the worker send each other:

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

/** What the page sends to the pose worker. */
export type PoseRequest =
  | { type: 'load'; variant: ModelVariant }
  | { type: 'detect'; bitmap: ImageBitmap; timestampMs: number }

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

Replace `src/pose/landmarker.ts`. It now loads the model for whole videos instead of single pictures, with the runtime from Step 1. It also asks which pixels are you, to trace your back with:

```ts
/**
 * Purpose: Loads MediaPipe's Pose Landmarker, the model that finds the joints.
 * How it works: It checks that the browser and the model file are ready, then starts the model on
 * the graphics card. If that fails, it tries again on the processor, which is slower. This runs
 * inside the pose worker.
 */
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Delegate, ModelVariant } from './messages'

/** The app's full address. Vite's dev server refuses to load the runtime from a path like "/wasm". */
const base = new URL(import.meta.env.BASE_URL, self.location.origin).href

/** Fails early with a clear message if `pnpm models` hasn't been run yet. */
async function assertModelExists(url: string): Promise<void> {
  const response = await fetch(url, { method: 'HEAD' })
  // For a missing file, Vite answers with the app's own web page, so check what came back too.
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || type.includes('text/html')) {
    throw new Error(
      `Model file not found at ${url}. Run "pnpm models" to download it, then reload the page.`,
    )
  }
}

/** MediaPipe reads frames through WebGL, even when the model itself runs on the CPU. */
function assertWebGl(): void {
  if (!new OffscreenCanvas(1, 1).getContext('webgl2')) {
    throw new Error(
      'MediaPipe needs WebGL, which is off in this browser. Turn on hardware acceleration in its settings, or update it.',
    )
  }
}

/**
 * Creates a Pose Landmarker for whole videos (VIDEO mode), on the GPU when the
 * browser allows it and on the CPU otherwise.
 */
export async function loadPoseLandmarker(
  variant: ModelVariant,
): Promise<{ landmarker: PoseLandmarker; delegate: Delegate }> {
  assertWebGl()
  const modelAssetPath = `${base}models/pose_landmarker_${variant}.task`
  await assertModelExists(modelAssetPath)
  // "true" picks the module build of the runtime, the only one a module worker can load.
  const wasm = await FilesetResolver.forVisionTasks(`${base}wasm`, true)

  /** Starts the model on the GPU or the CPU. */
  const create = (delegate: Delegate) =>
    PoseLandmarker.createFromOptions(
      // The runtime has to run afresh for each attempt, and a module only runs once per address.
      { ...wasm, wasmLoaderPath: `${wasm.wasmLoaderPath}?${delegate}` },
      {
        baseOptions: { modelAssetPath, delegate },
        // Follow one person from frame to frame, instead of searching each picture from scratch.
        runningMode: 'VIDEO',
        numPoses: 1,
        // Also mark which pixels are the person, to trace the back with.
        outputSegmentationMasks: true,
      },
    )
  try {
    return { landmarker: await create('GPU'), delegate: 'GPU' }
  } catch (gpuError) {
    console.warn('GPU delegate unavailable, falling back to CPU.', gpuError)
    return { landmarker: await create('CPU'), delegate: 'CPU' }
  }
}
```

Create `src/pose/pose.worker.ts`, the code that runs inside the worker:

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
  const { bitmap, timestampMs } = request
  const start = performance.now()
  const result = landmarker.detectForVideo(bitmap, timestampMs)
  // The model returns a list of people. It looks for one, so take the first.
  const landmarks = result.landmarks[0] ?? null
  const mask = result.segmentationMasks?.[0]
  const back = landmarks && mask ? findBack(landmarks, mask) : null
  const ms = performance.now() - start
  // Masks are big, so give their memory back straight away.
  result.close()
  bitmap.close()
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

Create `src/pose/poseClient.ts`, the page’s side of the conversation:

```ts
/**
 * Purpose: Lets the page use the pose worker as if it were an ordinary object.
 * How it works: Each method sends one message and returns a promise, which settles when the reply
 * arrives. Replies carry no number, so only one request can be open at a time.
 */
import type { NormalizedPoint } from './mapping'
import type { Delegate, ModelVariant, PoseReply, PoseRequest } from './messages'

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
    bitmap: ImageBitmap,
    timestampMs: number,
  ): Promise<{
    landmarks: NormalizedPoint[] | null
    back: (NormalizedPoint | null)[] | null
    ms: number
  }> {
    // Listing the bitmap hands it over to the worker instead of copying it.
    const reply = await this.ask({ type: 'detect', bitmap, timestampMs }, [bitmap])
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

## Step 4: Read every frame of the video

Create `src/video/readFrame.ts`. It moves the video to a given time, waits for the picture, and hands back a smaller copy:

```ts
/**
 * Purpose: Reads still pictures out of a video, each at an exact time.
 * How it works: It moves the video to a time, waits until the new picture is up, draws it on a
 * hidden canvas and copies that into a bitmap, which can be handed to the pose worker.
 */
/** Longest side of the frames handed to the model, in pixels. It works on 256 × 256 crops anyway. */
const MAX_SIDE = 1280

/** One picture from the video. */
export interface VideoFrameImage {
  bitmap: ImageBitmap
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
  const ctx = canvas.getContext('2d')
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
    return { bitmap: await createImageBitmap(canvas), start }
  }
}
```

Create `src/video/processFrames.ts`, the loop that makes sure no frame is skipped:

```ts
/**
 * Purpose: The loop that takes every frame of a video through the pose model.
 * How it works: It is given one function that reads a frame and one that handles it, and knows
 * nothing else about video or models. That's why the unit tests can run it without a browser.
 */

/**
 * Runs every frame through `detect`, once each and in order. The next frame is read while the
 * current one is being detected, so the slower of the two sets the pace.
 */
export async function processFrames<Frame>(
  total: number,
  read: (index: number) => Promise<Frame>,
  detect: (frame: Frame, index: number) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  // The frame being detected right now. At the start there is none, so nothing to wait for.
  let detecting = Promise.resolve()
  for (let index = 0; index < total; index++) {
    signal.throwIfAborted()
    // Read this frame while the previous one is still being detected, and wait for both.
    const [frame] = await Promise.all([read(index), detecting])
    detecting = detect(frame, index)
  }
  // The loop ends once the last frame is read, so wait for its detection too.
  await detecting
}
```

Create `src/video/analyseVideo.ts`, which joins the reader, the worker and the loop, and times them:

```ts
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
```

Create `src/video/followVideo.ts`, which keeps the replay in step with the video:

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
    onTime(frame.mediaTime)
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

## Step 5: Build the page with Material UI

The page is made from Material UI, a library of ready-made buttons, fields and tables that fit both a phone and a laptop. That way there’s no CSS file to write. Install it with the two `@emotion` packages it uses for styling, and delete the old CSS file:

```bash
pnpm add @mui/material @emotion/react @emotion/styled
rm src/index.css
```

Create `src/ui/theme.ts`, the app’s colours and fonts:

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
```

Create `src/ui/ChoiceField.tsx`, the drop-down list used for each setting:

```tsx
/**
 * Purpose: A labelled drop-down list. The page uses one for each setting.
 * How it works: It wraps Material UI's TextField. With `native`, tapping it opens the phone's own
 * list, which is easier to use than one drawn by the page.
 */
import { TextField } from '@mui/material'

interface ChoiceFieldProps<Value extends string | number> {
  label: string
  value: Value
  /** Each choice: the value the app uses, then the text people see. */
  choices: readonly (readonly [value: Value, text: string])[]
  disabled: boolean
  onChange: (value: Value) => void
}

export function ChoiceField<Value extends string | number>({
  label,
  value,
  choices,
  disabled,
  onChange,
}: ChoiceFieldProps<Value>) {
  /** The browser hands back plain text, so look up which choice it belongs to. */
  function handleChange(text: string) {
    const chosen = choices.find(([choice]) => String(choice) === text)
    if (chosen) onChange(chosen[0])
  }

  return (
    <TextField
      select
      fullWidth
      label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => handleChange(event.target.value)}
      slotProps={{ select: { native: true } }}
    >
      {choices.map(([choice, text]) => (
        <option key={choice} value={choice}>
          {text}
        </option>
      ))}
    </TextField>
  )
}
```

Create `src/ui/TimingPanel.tsx`, the numbers you compare in Step 9:

```tsx
/**
 * Purpose: Shows how many frames were read and how long each part took, so models can be compared.
 * How it works: It only displays the numbers that analyseVideo.ts collected, in a Material UI table.
 */
import { Paper, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material'
import type { Analysis } from '../video/analyseVideo'

export function TimingPanel({ analysis }: { analysis: Analysis }) {
  const { frames, fps } = analysis.recording
  const { delegate, modelMs, readMs, totalSeconds, repeats } = analysis.timing
  const found = frames.filter((skeleton) => skeleton !== null).length

  /** One line of the table each: what it is, then its value. */
  const rows = [
    ['Frames read', `${frames.length}`],
    ['Person found in', `${found} frames`],
    ['Finding joints', `${modelMs.toFixed(0)} ms per frame on the ${delegate}`],
    ['Reading the video', `${readMs.toFixed(0)} ms per frame`],
    ['Total', `${totalSeconds.toFixed(1)} s for ${(frames.length / fps).toFixed(1)} s of video`],
  ]

  return (
    <Paper component="section" variant="outlined" sx={{ p: 2 }}>
      <Typography variant="h6" component="h2">
        Timing
      </Typography>
      <Table size="small">
        <TableBody>
          {rows.map(([label, value]) => (
            <TableRow key={label}>
              <TableCell component="th" scope="row" sx={{ pl: 0 }}>
                {label}
              </TableCell>
              <TableCell>{value}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {/* Many repeated frames mean the clip was filmed at a lower rate than was chosen. */}
      {repeats > frames.length / 4 && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
          This clip has fewer than {fps} frames per second, so many were read twice.
          {fps > 30 && ' Choose 30 for it next time.'}
        </Typography>
      )}
    </Paper>
  )
}
```

Create `src/ui/download.ts`, which saves the joints as a file:

```ts
/**
 * Purpose: Saves text as a file on your phone or laptop.
 * How it works: Browsers download through links, so it makes a hidden link to the text, clicks it
 * and cleans up afterwards.
 */

/** Saves text as a file in the browser's downloads. */
export function downloadText(fileName: string, text: string): void {
  // A temporary address for the text, which only exists inside this browser tab.
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Some browsers start the download a moment after the click, so keep the address alive for them.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
```

Replace `src/ui/drawSkeleton.ts`. It now draws the line of your back too:

```ts
/**
 * Purpose: Draws what the model found on the canvas that lies over the video.
 * How it works: It clears the last drawing, then draws the bones, the line of the back and the
 * joints. The joints come last, so they end up on top.
 */
import type { JointName, Skeleton } from '../engine/types'

/** Pairs of joints joined by a line when the skeleton is drawn. */
export const BONES: ReadonlyArray<readonly [JointName, JointName]> = [
  ['leftShoulder', 'rightShoulder'],
  ['leftHip', 'rightHip'],
  ['leftShoulder', 'leftHip'],
  ['rightShoulder', 'rightHip'],
  ['leftShoulder', 'leftElbow'],
  ['leftElbow', 'leftWrist'],
  ['rightShoulder', 'rightElbow'],
  ['rightElbow', 'rightWrist'],
  ['leftHip', 'leftKnee'],
  ['leftKnee', 'leftAnkle'],
  ['rightHip', 'rightKnee'],
  ['rightKnee', 'rightAnkle'],
  ['leftAnkle', 'leftHeel'],
  ['leftHeel', 'leftToe'],
  ['leftAnkle', 'leftToe'],
  ['rightAnkle', 'rightHeel'],
  ['rightHeel', 'rightToe'],
  ['rightAnkle', 'rightToe'],
]

/** Green when the model is confident a joint is visible, amber when unsure, red when it's guessing. */
export function visibilityColor(visibility: number): string {
  if (visibility >= 0.75) return '#22c55e'
  if (visibility >= 0.5) return '#f59e0b'
  return '#ef4444'
}

/**
 * Draws one frame. The canvas must have the video's own size in pixels, because that is what the
 * joint positions are measured in. Bones only appear between joints the model sees well.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  skeleton: Skeleton,
  minVisibility = 0.5,
): void {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  // Lines and dots grow with the video, so they look equally thick on a small and a large one.
  const scale = Math.max(width, height) / 1000
  const lineWidth = Math.max(2, 4 * scale)

  ctx.lineCap = 'round'
  // Bones: drawn twice, because a dark line underneath keeps them readable on bright backgrounds.
  for (const [color, widthFactor] of [
    ['rgba(0, 0, 0, 0.55)', 2],
    ['rgba(255, 255, 255, 0.95)', 1],
  ] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = lineWidth * widthFactor
    for (const [from, to] of BONES) {
      const a = skeleton[from]
      const b = skeleton[to]
      if (!a || !b || a.visibility < minVisibility || b.visibility < minVisibility) continue
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }

  // The line of the back: also a dark line with a coloured one on top.
  const { back, ...joints } = skeleton
  if (back) {
    ctx.beginPath()
    back.forEach((point, i) => {
      if (!point) return
      // Leave a gap in the line wherever a point is missing.
      if (back[i - 1]) ctx.lineTo(point.x, point.y)
      else ctx.moveTo(point.x, point.y)
    })
    ctx.lineJoin = 'round'
    for (const [color, widthFactor] of [
      ['rgba(0, 0, 0, 0.55)', 2.2],
      ['#a3e635', 1.4],
    ] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = lineWidth * widthFactor
      ctx.stroke()
    }
  }

  // Joints: a dot with a thin dark edge, coloured by how well the model sees it.
  const radius = Math.max(3, 7 * scale)
  for (const joint of Object.values(joints)) {
    if (!joint) continue
    ctx.beginPath()
    ctx.arc(joint.x, joint.y, radius, 0, Math.PI * 2)
    ctx.fillStyle = visibilityColor(joint.visibility)
    ctx.fill()
    ctx.lineWidth = Math.max(1, scale)
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.stroke()
  }
}
```

Replace `src/App.tsx` with this. Pausing no longer runs the model: you press Analyse once, and every frame has its skeleton.

```tsx
/**
 * Purpose: The whole page: choose a clip, analyse it, then replay it with the skeleton on top.
 * How it works: `status` says what the app is doing, and the page shows whatever fits that. Analyse
 * takes every frame through the model (video/analyseVideo.ts). After that, the skeleton follows the
 * video (video/followVideo.ts) and the joints can be saved. Material UI's components do the styling,
 * with the theme in ui/theme.ts.
 */
import {
  Alert,
  Box,
  Button,
  Container,
  LinearProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { sideAngles } from './engine/angles'
import { frameIndexAt, frameTime, recordingToJson, type CameraView } from './engine/recording'
import type { Skeleton } from './engine/types'
import type { ModelVariant } from './pose/messages'
import { ChoiceField } from './ui/ChoiceField'
import { downloadText } from './ui/download'
import { drawSkeleton } from './ui/drawSkeleton'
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

/** What the app is doing with the chosen video. Each step carries only the details it needs. */
type Status =
  | { step: 'idle' }
  | { step: 'loading' }
  | { step: 'running'; done: number; total: number }
  | { step: 'done'; analysis: Analysis }
  | { step: 'failed'; message: string }

/** The video and the drawing fill the same box, one on top of the other. */
const LAYER = { position: 'absolute', inset: 0, width: '100%', height: '100%' } as const

/** Draws a skeleton on the canvas, or wipes the canvas when there is none. */
function draw(canvas: HTMLCanvasElement, skeleton: Skeleton | null) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (skeleton) drawSkeleton(ctx, skeleton)
  else ctx.clearRect(0, 0, canvas.width, canvas.height)
}

/** An angle as people read it, such as "92°". */
function formatAngle(angle: number | null): string {
  return angle === null ? 'not visible' : `${Math.round(angle)}°`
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

  const busy = status.step === 'loading' || status.step === 'running'
  const analysis = status.step === 'done' ? status.analysis : null

  // Release the previous video file when a new one is chosen.
  useEffect(() => {
    if (!clip) return
    return () => URL.revokeObjectURL(clip.url)
  }, [clip])

  // Once a set is analysed, keep the skeleton in step with the video.
  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!analysis || !video || !canvas) return
    const { recording } = analysis
    return followVideo(video, (time) => {
      const index = frameIndexAt(time, recording.fps, recording.frames.length)
      draw(canvas, recording.frames[index] ?? null)
      setFrameIndex(index)
    })
  }, [analysis])

  /** A clip was chosen: show it, and forget everything about the previous one. */
  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (canvasRef.current) draw(canvasRef.current, null)
    setClip({ name: file.name, url: URL.createObjectURL(file) })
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
    setStatus({ step: 'loading' })
    draw(canvas, null)
    try {
      const result = await analyseVideo(
        video,
        {
          clip: clip.name,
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

  /** The Save button: the file takes the clip's name, with .json at the end. */
  function handleSave() {
    if (!analysis) return
    const { recording } = analysis
    downloadText(`${recording.clip.replace(/\.[^.]+$/, '')}.json`, recordingToJson(recording))
  }

  // The frame on screen, once there is something to show.
  const skeleton = analysis?.recording.frames[frameIndex]
  const angles = skeleton ? sideAngles(skeleton) : null
  // Until the video's shape is known, keep a wide space free for it.
  const shape = aspect ?? 16 / 9

  return (
    <Container component="main" maxWidth="md" sx={{ py: 2 }}>
      <Stack spacing={2}>
        <Box component="header">
          <Typography variant="h5" component="h1">
            Movement analyser
          </Typography>
          <Typography color="textSecondary">
            Week 2 · Analyse a whole set, then replay it with the skeleton on every frame.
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
          // As wide as the page, but never taller than three quarters of the screen.
          <Box
            sx={{
              position: 'relative',
              width: `min(100%, calc(75vh * ${shape}))`,
              aspectRatio: shape,
              alignSelf: 'center',
              overflow: 'hidden',
              borderRadius: 1,
              bgcolor: 'black',
            }}
          >
            <Box
              component="video"
              ref={videoRef}
              src={clip.url}
              controls={!busy}
              muted
              playsInline
              preload="auto"
              onLoadedMetadata={handleLoadedMetadata}
              onError={handleUnplayable}
              sx={LAYER}
            />
            {/* Clicks go through the drawing, so the video's own controls still work. */}
            <Box
              component="canvas"
              ref={canvasRef}
              aria-hidden="true"
              sx={{ ...LAYER, pointerEvents: 'none' }}
            />
          </Box>
        ) : (
          <Typography color="textSecondary">Choose a side-view video of a set to start.</Typography>
        )}

        {/* The results: the frame on screen, how long it all took, and the file to keep. */}
        {analysis && (
          <>
            <Paper component="section" variant="outlined" sx={{ p: 2 }}>
              <Typography>
                Frame {frameIndex + 1} of {analysis.recording.frames.length} ·{' '}
                {frameTime(frameIndex, analysis.recording.fps).toFixed(2)} s
              </Typography>
              <Typography>
                {angles
                  ? `Near side: ${angles.side} · knee ${formatAngle(angles.knee)} · hip ${formatAngle(angles.hip)}`
                  : 'No person found in this frame.'}
              </Typography>
            </Paper>
            <TimingPanel analysis={analysis} />
            <Button variant="outlined" onClick={handleSave} sx={{ alignSelf: 'flex-start' }}>
              Save joints as JSON
            </Button>
          </>
        )}
      </Stack>
    </Container>
  )
}
```

Replace `src/main.tsx` with this, which puts Material UI’s theme around the app:

```tsx
/**
 * Purpose: Starts the app. This is the first code that index.html loads.
 * How it works: It puts <App /> into the empty "root" element, inside Material UI's theme.
 * CssBaseline removes the small style differences between browsers.
 */
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { theme } from './ui/theme'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline enableColorScheme />
      <App />
    </ThemeProvider>
  </StrictMode>,
)
```

In `index.html`, put this right below the first line:

```html
<!--
  Purpose: The page the browser opens. It is almost empty on purpose.
  How it works: It loads src/main.tsx, which builds the whole app inside the "root" element.
-->
```

## Step 6: Add the tests

These are the unit tests. Each one checks a single file without opening a browser, and sits next to that file with a name that ends in `.test.ts`. The 12 from Week 1 stay, and four new files add 19 more, covering frame timing, the saved file, the back line, your fixtures and the frame loop.

Create `src/engine/recording.test.ts`:

```ts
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
```

Create `src/engine/back.test.ts`:

```ts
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
```

Create `src/engine/fixtures.test.ts`. It checks every file in the `fixtures` folder, and passes while that folder is still missing:

```ts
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
```

Create `src/video/processFrames.test.ts`:

```ts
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
```

The three test files from Week 1 only need a description. Put this at the top of `src/engine/geometry.test.ts`:

```ts
/**
 * Purpose: Unit tests for geometry.ts.
 * How it works: It measures angles whose answers are known, such as a right angle. Runs with
 * `pnpm test`, without a browser.
 */
```

Put this at the top of `src/engine/angles.test.ts`:

```ts
/**
 * Purpose: Unit tests for angles.ts.
 * How it works: It measures a made-up skeleton at the bottom of a squat, where the answers are
 * known. Runs with `pnpm test`, without a browser.
 */
```

Put this at the top of `src/pose/mapping.test.ts`:

```ts
/**
 * Purpose: Unit tests for mapping.ts.
 * How it works: It places a few of MediaPipe's points by hand and checks where the joints end up.
 * Runs with `pnpm test`, without a browser.
 */
```

## Step 7: Run the checks

```bash
pnpm format
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

| Command | Passes when |
| --- | --- |
| `pnpm format` | It lists the files. Any it had to change were pasted slightly differently, which is fine. |
| `pnpm lint` | It prints no errors. |
| `pnpm typecheck` | It prints no errors. |
| `pnpm test` | It reports 7 test files and 31 tests passed. |
| `pnpm build` | It lists a `pose.worker` file and ends with `✓ built in` and a time. |

## Step 8: Process a whole set

Start the app with `pnpm dev`, open the Local address, then:

1. Choose your 30-second clip. Set **Frames per second** to 30, or to 60 if you filmed at 60, and **Camera view** to Side.
2. Press **Analyse**. The model loads, then the video steps through with the skeleton on it while the bar fills. Try **Cancel** too: it stops at once, and you can start again.
3. When it finishes, play the video and drag through it. The skeleton should sit on your joints all the way, even in the fastest part of a rep. The green line is the edge of your back, which Step 11 explains.
4. Read the Timing panel. **Frames read** should be the clip’s length in seconds times the frame rate, so 900 for 30 seconds at 30. **Person found in** should be close to that.

Then do the same on your phone, at the Network address, as in Step 11 of the [setup guide](./week-1.md#step-11-run-it-on-your-laptop-and-phone). Keep the screen on while it runs, because a locked phone pauses the page. On an iPhone, set **Settings › Display & Brightness › Auto-Lock** to 5 minutes first.

Keep to Chrome on your laptop for now. Step 2 of the [Week 3 guide](./week-3.md#step-2-make-safari-reliable) makes Safari reliable too, and shows how to check it.

Week 2 is done when a 30-second set comes through on both devices with every frame read and the skeleton in step.

## Step 9: Time each model

Run the same 30-second clip through all three models on both devices, and copy the numbers from the Timing panel:

| Device and model | Finding joints (ms per frame) | Reading the video (ms per frame) | Total (s) |
| --- | --- | --- | --- |
| Laptop, Lite |  |  |  |
| Laptop, Full |  |  |  |
| Laptop, Heavy |  |  |  |
| Phone, Lite |  |  |  |
| Phone, Full |  |  |  |
| Phone, Heavy |  |  |  |

The target for v1 is a total under 60 seconds on your phone with the Full model. If yours is over, the larger of the two times per frame is the one to fix:

- **Finding joints is larger:** Lite is faster, but its angles differ. On the test clip, it read the knee about 9° wider than Full near the bottom of the squat. If your phone needs Lite, use Lite for your fixtures too.
- **Reading the video is larger:** a smaller model won’t help. The fix is the faster decoding (WebCodecs) that your [build plan](./build-plan.md) keeps in reserve. Until then, choosing 30 for a 60 fps clip roughly halves the time.

## Step 10: Save your first fixture and push

A fixture is one clip’s joints saved as JSON, so tests can run on real movement without the model or the video. It holds your joints and the line of your back, no pictures, and takes about 600 KB for 30 seconds at 30 fps.

1. Analyse a clip with the Full model. Use the same model and browser for every fixture, because both change the angles.
2. Press **Save joints as JSON**. The file takes the clip’s name, such as `squat-01.json`.
3. Move it from your downloads into a `fixtures` folder in the project.
4. Run `pnpm test`, which now checks that file too.

Then commit and push:

```bash
git add .
git commit -m "Week 2: whole-video processing in a worker"
git push
```

Film your 10 real squat sets while you work through this week, and save a fixture for each. Week 3 measures knee angles on them.

If you saved any before the app drew the green line, save them again, because they don’t have it.

## Step 11: Check your back line

MediaPipe has no points on the spine, but it can mark which pixels are you. In a side view, the app uses that to trace the edge of your back, from shoulder height to hip height, and draws it as a green line on every frame.

The line shows whatever covers your back, so read it with that in mind:

- **Clothes:** folds in a loose shirt show up as bumps. Wear something fitted, or no shirt.
- **Weight plates:** a full-size plate hides your upper back from the side, and the line follows the plate’s edge instead. Trust only the lower half.
- **Elbows:** if they stick out behind you, the line goes around them.

It’s there to look at, not to score: the form checks in Epic 9 don’t use it.

Analyse your clip with **Camera view** set to Side, then play it back. The green line should stay on the edge of your back all the way down and up. In testing, it added about 10% to the time per frame and moved no joints.

## Step 12: Test the app in a real browser with Playwright

The unit tests never open a browser, so they can’t tell whether the model loads, the video is read or the skeleton is drawn. Three Playwright tests check that on a 3-second clip, in about a minute.

They have a folder of their own, so the two kinds of test can’t get mixed up:

|  | Unit tests | Playwright tests |
| --- | --- | --- |
| Where they are | In `src`, next to the code they check | In the `playwright` folder |
| Their file names end in | `.test.ts` | `.spec.ts` |
| Run them with | `pnpm test` | `pnpm test:playwright` |
| What they check | One file at a time, without a browser | The whole app in Chrome, with a short clip |
| How long they take | About a second | About a minute |

Add Playwright and the Chrome it controls:

```bash
pnpm add -D @playwright/test
pnpm exec playwright install chromium
mkdir -p playwright
```

If your project already has an `e2e` folder, it holds an older version of these tests. Delete it:

```bash
rm -rf e2e playwright.config.ts tsconfig.e2e.json playwright-report test-results
```

The tests need a 3-second clip of one squat. Yours is a drawn figure, so the project can stay public. Get it from the repository:

```bash
curl -L -o playwright/drawn-squat-3s.mp4 https://github.com/achman1729/movement-analyser/raw/main/playwright/drawn-squat-3s.mp4
```

Create `playwright/playwright.config.ts`, the settings for these tests:

```ts
/**
 * Purpose: Settings for the browser tests in this folder. The unit tests don't use them.
 * How it works: Playwright builds the app, serves it, opens it in Chrome and runs every *.spec.ts
 * file here. The report lands in playwright/report.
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
  projects: [{ name: 'chrome', use: devices['Desktop Chrome'] }],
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

Create `playwright/tsconfig.json`, so TypeScript checks these tests too:

```json
/*
 * Purpose: TypeScript settings for the browser tests.
 * How it works: The same rules as the app, plus the types of Node, because the tests read files.
 */
{
  "extends": "../tsconfig.app.json",
  "compilerOptions": {
    "tsBuildInfoFile": "../node_modules/.tmp/tsconfig.playwright.tsbuildinfo",
    "types": ["node"]
  },
  "include": ["."],
  "exclude": ["report", "results"]
}
```

Replace the `tsconfig.json` in the project’s main folder with:

```json
/*
 * Purpose: The list of TypeScript projects that `pnpm typecheck` goes through.
 * How it works: The app, the tool settings and the browser tests each have their own settings,
 * because they run in different places.
 */
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" },
    { "path": "./playwright" }
  ]
}
```

Create `playwright/analyse.spec.ts`. The numbers at the top belong to the drawn clip, so change them if you use another one:

```ts
/**
 * Purpose: Browser tests for the parts the unit tests can't reach: loading the model, reading the
 * video and drawing the skeleton.
 * How it works: Playwright uses the app like a person would, with a 3-second clip of one squat.
 * The clip shows a drawn figure, not a real person, so it can safely be in a public project.
 * Runs with `pnpm test:playwright`.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { sideAngles } from '../src/engine/angles'
import { recordingFromJson } from '../src/engine/recording'

/** One squat: 3 seconds at 30 frames per second, with the bottom at 1.5 seconds. */
const CLIP = join(import.meta.dirname, 'drawn-squat-3s.mp4')
const FRAMES = 90
const BOTTOM = { time: 1.51, frame: 46, knee: 62 }

/** Opens the app, chooses the clip and presses Analyse. */
async function startAnalysis(page: Page) {
  await page.goto('/')
  await page.getByLabel('Video').setInputFiles(CLIP)
  await page.getByRole('button', { name: 'Analyse' }).click()
}

test('analyses a clip, replays it and saves the joints', async ({ page }) => {
  await startAnalysis(page)
  // Wait for the result or an error. An error fails the next line, which prints the app's message.
  const problem = page.getByRole('alert')
  const result = page.getByRole('heading', { name: 'Timing' })
  await expect(result.or(problem)).toBeVisible({ timeout: 150_000 })
  expect(await problem.allTextContents()).toEqual([])

  // Jump to the bottom of the squat. The skeleton should follow the video there.
  await page.locator('video').evaluate((video: HTMLVideoElement, time) => {
    video.currentTime = time
  }, BOTTOM.time)
  await expect(page.getByText(`Frame ${BOTTOM.frame} of ${FRAMES}`)).toBeVisible()

  // An empty canvas holds only zeros, so any other number means something was drawn.
  const isDrawn = await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height)
    return pixels?.data.some((value) => value > 0)
  })
  expect(isDrawn, 'skeleton drawn over the video').toBe(true)

  // Save the joints and open the file the way the app would.
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save joints as JSON' }).click()
  const file = await (await download).path()
  const { frames } = recordingFromJson(await readFile(file, 'utf8'))

  // Every frame should have a person in it, with a knee the model can see.
  const knees = frames.flatMap((skeleton) => (skeleton && sideAngles(skeleton).knee) ?? [])
  expect(knees).toHaveLength(FRAMES)
  expect(Math.abs(Math.min(...knees) - BOTTOM.knee)).toBeLessThan(5)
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

In `package.json`, replace the `test:watch` line with these two. If there’s an `e2e` line below it, delete that one:

```json
    "test:watch": "vitest",
    "test:playwright": "playwright test --config playwright"
```

Replace `eslint.config.js` with:

```js
/**
 * Purpose: The rules for `pnpm lint`, which points out likely mistakes in the code.
 * How it works: It combines the recommended rules for JavaScript, TypeScript and React.
 */
import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // Folders full of generated files.
  globalIgnores(['dist', 'playwright/report', 'playwright/results']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
])
```

Add these lines to the end of `.gitignore`. If `playwright-report` and `test-results` are already there, delete those two:

```text
# Reports from the browser tests
playwright/report
playwright/results
```

Run the usual checks, then the Playwright tests:

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test
pnpm test:playwright
```

It should end with `3 passed`. To watch the tests in a browser window, use `pnpm test:playwright --headed`. After a failure, `pnpm exec playwright show-report playwright/report` opens a report with every step.

To run them on GitHub after each push, replace `.github/workflows/ci.yml` with:

```yaml
# Purpose: Checks the project on GitHub after every push and pull request.
# How it works: Two jobs run side by side, each on a fresh computer. "check" does the quick checks
# and the unit tests. "playwright" tests the app in a real browser.
name: CI

on:
  push:
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: pnpm/action-setup@v4
        with:
          version: 12
      - uses: actions/setup-node@v5
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm format:check
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build

  playwright:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v6
      - uses: pnpm/action-setup@v4
        with:
          version: 12
      - uses: actions/setup-node@v5
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      # The models aren't in git, so download the one the tests use.
      - run: pnpm models full
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm test:playwright
      # Keep the report, also when a test fails.
      - uses: actions/upload-artifact@v5
        if: ${{ !cancelled() }}
        with:
          name: playwright-report
          path: playwright/report
          retention-days: 7
```

Then commit and push:

```bash
git add .
git commit -m "Browser tests with Playwright"
git push
```

On GitHub, the Actions tab then shows two jobs, `check` and `playwright`. If `playwright` fails, its report is attached to the run.

These tests run in Chrome only, and they don’t tell you whether the angles are right. Keep checking new versions on your phone, and leave accuracy to Week 3.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `Model file not found…` | Run `pnpm models`, then reload the page. |
| `Failed to fetch dynamically imported module…` | The new runtime isn’t in `public/wasm`. Run `pnpm run postinstall`, restart `pnpm dev`, then reload. |
| `MediaPipe needs WebGL…` | Turn on hardware acceleration in the browser’s settings, or update the browser. iPhones need iOS 17 or newer. |
| `This browser can't play this video…` | The clip is probably HEVC. Try Safari, or film in H.264: on an iPhone, choose **Most Compatible** under **Settings › Camera › Formats**. |
| A note that many frames were read twice | The clip has fewer frames per second than you chose. Choose 30. |
| It stops partway on your phone | The screen locked, or you switched apps. Keep the app open and the screen on. |
| The skeleton trails behind you on one device | That browser shows pictures late. In `src/video/readFrame.ts`, raise 250 to 500 and 30 to 100, then run it again. |
| It’s very slow on your laptop | Check the Timing panel says GPU. If it says CPU, turn on hardware acceleration in the browser’s settings. |
| The green line is missing, or runs down your front | Set Camera view to Side, and keep your feet in the picture. The app uses your toes to tell which way you face. |
| `Executable doesn't exist…` in a browser test | Run `pnpm exec playwright install chromium`. You need it again after each Playwright update. |
| `http://localhost:4180 is already used…` | Another test run is still going. Stop it with Ctrl+C, or close its terminal. |
| Requests to `odml.pa.googleapis.com` in the network tab | MediaPipe’s usage statistics. They don’t contain your video. |
