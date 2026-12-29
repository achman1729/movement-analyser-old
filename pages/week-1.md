# Week 1 guide

This guide covers [Epic 1](./build-plan.md#epic-1-setup-app) and [Epic 2](./build-plan.md#epic-2-draw-skeleton-on-a-canvas-over-the-video) of the build plan.


Twelve steps take you from nothing to Movement analyser running on your laptop and phone, with tests and CI on GitHub. Followed word for word in a clean folder with pnpm 12.31 and Node 22, these steps pass every check in Step 10.

## Before you start

You need three things installed:

- **Node 22 or newer.** Check with `node -v`, and get it from [nodejs.org](https://nodejs.org) if it’s missing or older.
- **Git.** Check with `git --version`.
- **A code editor**, such as VS Code.

This guide uses **pnpm** rather than Yarn. pnpm keeps one shared copy of each package on your computer instead of one per project, installs quickly, and stops your code from using packages you haven’t added. Vite, the tool this project is built on, uses pnpm itself.

Run every command in a terminal. Once Step 2 has created the project, run them inside the `movement-analyser` folder. When a step says to create a file, create it at the path shown; your editor makes any missing folders.

The [Week 2 guide](./week-2.md) replaces most of these files with versions that have descriptions and comments, and swaps the CSS file for Material UI.

## Step 1: Install pnpm

Install pnpm with npm, which comes with Node, then check that it worked:

```bash
npm install -g pnpm
pnpm -v
```

`pnpm -v` should print 12.31.0 or newer. If `npm install -g` fails with a permissions error, use another method from [pnpm’s installation page](https://pnpm.io/installation). If the terminal then says it can’t find `pnpm`, open a new terminal window.

## Step 2: Create the project

In the folder where you keep your code, run:

```bash
pnpm create vite@latest movement-analyser --template react-ts --eslint --no-interactive --no-immediate
cd movement-analyser
pnpm install
```

This makes a React and TypeScript project that uses Vite and ESLint:

- `--template react-ts` picks React with TypeScript.
- `--eslint` picks ESLint, which this guide uses, over the template’s default linter, Oxlint.
- `--no-interactive` skips the questions, and `--no-immediate` stops it installing and starting the app by itself.

Open the `movement-analyser` folder in your editor (`code .` opens it in VS Code). The template’s `src/main.tsx`, `eslint.config.js` and three `tsconfig` files stay as they are for the whole guide.

pnpm may say a newer `typescript` is available. Keep the template’s TypeScript 6.0: typescript-eslint, which lets ESLint read TypeScript, doesn’t support TypeScript 7 yet.

## Step 3: Add packages and remove template files

Add MediaPipe, which finds the joints, then Vitest and Prettier for testing and formatting:

```bash
pnpm add @mediapipe/tasks-vision
pnpm add -D vitest prettier
```

Delete the template’s demo files: `src/App.css`, the `src/assets` folder and `public/icons.svg`. Keep `public/favicon.svg`.

On macOS or Linux:

```bash
rm -r src/App.css src/assets public/icons.svg
```

On Windows, in PowerShell:

```powershell
Remove-Item -Recurse src/App.css, src/assets, public/icons.svg
```

In `index.html`, change the `<title>` line to the app’s name. The whole file should now read:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Movement analyser</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Your editor will show errors in `src/App.tsx` until Step 8 replaces it, because it still uses the deleted files. That’s expected.

## Step 4: Update the config files

In `package.json`, replace the `"scripts"` block with this one. Leave the rest of the file as pnpm wrote it.

```json
  "scripts": {
    "postinstall": "node scripts/copy-wasm.mjs",
    "models": "node scripts/download-models.mjs",
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "typecheck": "tsc -b",
    "lint": "eslint .",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "test:watch": "vitest"
  },
```

| Script | What it does |
| --- | --- |
| `postinstall` | Copies MediaPipe’s runtime into `public/wasm`. pnpm runs it after every fresh install. |
| `models` | Downloads the pose models into `public/models`. |
| `dev` | Starts the app on your computer, reloading as you save. |
| `build` | Checks the types, then builds the finished site into `dist`. |
| `preview` | Serves the built site from `dist`. |
| `typecheck`, `lint`, `test` | The checks you run in Step 10. |
| `format`, `format:check` | Fixes the formatting, or only checks it. |
| `test:watch` | Re-runs the tests every time you save. |

Replace `vite.config.ts` with this. `host: true` lets your phone open the app over Wi-Fi, and `test` tells Vitest where the tests are.

```ts
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Also listen on your local network, so you can open the dev server on your phone.
  server: { host: true },
  preview: { host: true },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
```

Create `.prettierrc.json`:

```json
{
  "semi": false,
  "singleQuote": true,
  "printWidth": 100
}
```

Create `.prettierignore`:

```text
dist
coverage
public/wasm
public/models/*.task
pnpm-lock.yaml
```

Add these lines to the end of `.gitignore`:

```text
# Copied from node_modules by pnpm install (scripts/copy-wasm.mjs)
public/wasm

# Downloaded by pnpm models
public/models/*.task
```

Create `.nvmrc`, which tells nvm and GitHub’s CI which Node version to use. It holds one line:

```text
22
```

## Step 5: Add the helper scripts and download the models

Two small Node scripts put MediaPipe’s files where the app can serve them itself: its WebAssembly runtime and the pose models. The app never loads either from a CDN.

Create `scripts/copy-wasm.mjs`:

```js
// Copies MediaPipe's WebAssembly runtime for vision tasks into public/wasm, so the
// app serves it itself instead of loading it from a CDN. Runs after pnpm install.
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const target = join(root, 'public', 'wasm')

if (!existsSync(source)) {
  console.warn('[copy-wasm] @mediapipe/tasks-vision is not installed yet, skipping.')
  process.exit(0)
}

// FilesetResolver.forVisionTasks() loads vision_wasm_internal.js and .wasm.
// The package also ships other runtimes (about 50 MB) that this app doesn't use.
const files = readdirSync(source).filter((name) => name.startsWith('vision_wasm_internal.'))
if (files.length === 0) {
  console.error('[copy-wasm] No vision_wasm_internal files found in @mediapipe/tasks-vision.')
  process.exit(1)
}

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const name of files) copyFileSync(join(source, name), join(target, name))
console.log(`[copy-wasm] Copied ${files.join(', ')} to public/wasm`)
```

Create `scripts/download-models.mjs`:

```js
// Downloads the MediaPipe Pose Landmarker models into public/models.
// Usage: pnpm models         (lite, full and heavy)
//        pnpm models full    (just one)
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

const requested = process.argv.slice(2)
const unknown = requested.filter((name) => !VARIANTS.includes(name))
if (unknown.length > 0) {
  console.error(`Unknown model: ${unknown.join(', ')}. Choose from ${VARIANTS.join(', ')}.`)
  process.exit(1)
}
const variants = requested.length > 0 ? requested : VARIANTS

async function download(variant) {
  const file = join(targetDir, `pose_landmarker_${variant}.task`)
  if (existsSync(file) && statSync(file).size > 0) {
    console.log(`✓ ${variant}: already downloaded`)
    return
  }
  for (const url of urlsFor(variant)) {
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
  process.exitCode = 1
}

for (const variant of variants) {
  await download(variant)
}
```

Run the copy script once by hand. From now on pnpm runs it by itself after every fresh install, such as when you or the CI clone the project.

```bash
pnpm run postinstall
```

It should print `[copy-wasm] Copied vision_wasm_internal.js, vision_wasm_internal.wasm to public/wasm`.

Then download the three models (lite, full and heavy) into `public/models`:

```bash
pnpm models
```

Each model prints a line starting with ✓. To download just one, run `pnpm models full`. If a download fails, the script prints two links: open either one in your browser and save the file into `public/models` under the same name, such as `pose_landmarker_full.task`.

## Step 6: Add the analysis engine

The engine is plain TypeScript with no React or MediaPipe in it, so it’s quick to test. It works with named joints in video pixels, never with a model’s point numbers.

Create `src/engine/types.ts`, the shapes the other files share:

```ts
/** A point in video pixels. */
export interface Point {
  x: number
  y: number
}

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

/** Joints the engine reads by name, never by a pose model's point numbers. */
export type JointName = (typeof JOINT_NAMES)[number]

/** A joint in video pixels, with the model's 0–1 confidence that it is visible. */
export interface Joint extends Point {
  visibility: number
}

/** One frame's joints. A joint is missing when the model did not return it. */
export type Skeleton = Partial<Record<JointName, Joint>>
```

Create `src/engine/geometry.ts`, which measures the angle at a joint:

```ts
import type { Point } from './types'

/**
 * The angle at b, in degrees, formed by the points a–b–c.
 * Returns NaN when a or c sits exactly on b, because no angle exists there.
 */
export function angleDeg(a: Point, b: Point, c: Point): number {
  const v1x = a.x - b.x
  const v1y = a.y - b.y
  const v2x = c.x - b.x
  const v2y = c.y - b.y
  const lengths = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)
  if (lengths === 0) return Number.NaN
  const cos = (v1x * v2x + v1y * v2y) / lengths
  // Rounding can push cos a hair past ±1, which would make acos return NaN.
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}
```

Create `src/engine/angles.ts`, which picks the side facing the camera and measures its knee and hip:

```ts
import { angleDeg } from './geometry'
import type { Joint, Skeleton } from './types'

export type Side = 'left' | 'right'

const SIDE_PARTS = ['Shoulder', 'Hip', 'Knee', 'Ankle'] as const

/** The side facing the camera: the one whose shoulder, hip, knee and ankle the model sees best. */
export function nearSide(skeleton: Skeleton): Side {
  const score = (side: Side) =>
    SIDE_PARTS.reduce(
      (sum, part) => sum + (skeleton[`${side}${part}` as const]?.visibility ?? 0),
      0,
    )
  return score('left') >= score('right') ? 'left' : 'right'
}

export interface SideAngles {
  side: Side
  /** Angle at the knee between hip and ankle, in degrees. About 180 when standing tall. */
  knee: number | null
  /** Angle at the hip between shoulder and knee, in degrees. About 180 when standing tall. */
  hip: number | null
}

function isVisible(joint: Joint | undefined, minVisibility: number): joint is Joint {
  return joint !== undefined && joint.visibility >= minVisibility
}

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

## Step 7: Add the pose model and drawing code

Create `src/pose/mapping.ts`. It’s the only file that knows MediaPipe’s point numbers, and it turns MediaPipe’s 0–1 positions into pixels:

```ts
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

Create `src/pose/landmarker.ts`, which loads a model from the app’s own server and uses the GPU when the browser allows it:

```ts
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'

export type ModelVariant = 'lite' | 'full' | 'heavy'
export type Delegate = 'GPU' | 'CPU'

export interface LoadedLandmarker {
  landmarker: PoseLandmarker
  delegate: Delegate
  variant: ModelVariant
}

const base = import.meta.env.BASE_URL
let fileset: ReturnType<typeof FilesetResolver.forVisionTasks> | undefined

/** Loads MediaPipe's WebAssembly runtime once, from public/wasm. */
function loadFileset() {
  fileset ??= FilesetResolver.forVisionTasks(`${base}wasm`)
  return fileset
}

export function modelUrl(variant: ModelVariant): string {
  return `${base}models/pose_landmarker_${variant}.task`
}

/** Fails early with a clear message if `pnpm models` hasn't been run yet. */
async function assertModelExists(url: string): Promise<void> {
  const response = await fetch(url, { method: 'HEAD' })
  const type = response.headers.get('content-type') ?? ''
  if (!response.ok || type.includes('text/html')) {
    throw new Error(
      `Model file not found at ${url}. Run "pnpm models" to download it, then reload the page.`,
    )
  }
}

/**
 * Creates a Pose Landmarker for single frames (IMAGE mode), on the GPU when the
 * browser allows it and on the CPU otherwise.
 */
export async function loadPoseLandmarker(variant: ModelVariant): Promise<LoadedLandmarker> {
  const modelAssetPath = modelUrl(variant)
  await assertModelExists(modelAssetPath)
  const wasm = await loadFileset()

  try {
    const landmarker = await PoseLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath, delegate: 'GPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
    })
    return { landmarker, delegate: 'GPU', variant }
  } catch (gpuError) {
    console.warn('GPU delegate unavailable, falling back to CPU.', gpuError)
    const landmarker = await PoseLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
    })
    return { landmarker, delegate: 'CPU', variant }
  }
}
```

Create `src/ui/drawSkeleton.ts`, which draws the bones and colours each joint by how sure the model is that it can see it:

```ts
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
 * Draws bones between joints the model sees well, then every joint coloured by
 * how visible it is. The canvas should be sized to the video's own pixels.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  skeleton: Skeleton,
  minVisibility = 0.5,
): void {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  const scale = Math.max(width, height) / 1000
  const lineWidth = Math.max(2, 4 * scale)

  ctx.lineCap = 'round'
  // A dark outline under each bone keeps it readable on bright backgrounds.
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

  const radius = Math.max(3, 7 * scale)
  for (const joint of Object.values(skeleton)) {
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

## Step 8: Replace the page

Replace `src/App.tsx` with this. It loads the chosen model, runs it whenever the video is paused, and shows the near side’s knee and hip angles under the video.

```tsx
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react'
import { sideAngles, type SideAngles } from './engine/angles'
import { loadPoseLandmarker, type Delegate, type ModelVariant } from './pose/landmarker'
import { fromMediaPipe } from './pose/mapping'
import { drawSkeleton } from './ui/drawSkeleton'

/** The last model that finished loading, or failed to, and which variant it was. */
type ModelState =
  | { status: 'ready'; variant: ModelVariant; delegate: Delegate }
  | { status: 'error'; variant: ModelVariant; message: string }

interface FrameResult {
  /** Video time of the analysed frame, in seconds. */
  time: number
  /** How long the model took on this frame, in milliseconds. */
  ms: number
  /** Null when no person was found in the frame. */
  angles: SideAngles | null
}

const MODEL_LABELS: Record<ModelVariant, string> = {
  lite: 'Lite (fastest)',
  full: 'Full',
  heavy: 'Heavy (most accurate)',
}

function formatAngle(angle: number | null): string {
  return angle === null ? 'not visible' : `${Math.round(angle)}°`
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const landmarkerRef = useRef<PoseLandmarker | null>(null)

  const [variant, setVariant] = useState<ModelVariant>('full')
  const [model, setModel] = useState<ModelState | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [aspect, setAspect] = useState(16 / 9)
  const [result, setResult] = useState<FrameResult | null>(null)

  // Null while the chosen variant is still loading.
  const currentModel = model?.variant === variant ? model : null

  const clearOverlay = useCallback(() => {
    const canvas = canvasRef.current
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
  }, [])

  /** Runs the model on the paused frame and draws the skeleton over it. */
  const analyzeFrame = useCallback(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const landmarker = landmarkerRef.current
    if (!video || !canvas || !landmarker || !video.paused || video.readyState < 2) return

    const width = video.videoWidth
    const height = video.videoHeight
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height

    const start = performance.now()
    const detection = landmarker.detect(video)
    const ms = performance.now() - start

    const ctx = canvas.getContext('2d')
    const landmarks = detection.landmarks[0]
    if (!landmarks) {
      ctx?.clearRect(0, 0, width, height)
      setResult({ time: video.currentTime, ms, angles: null })
      return
    }

    const skeleton = fromMediaPipe(landmarks, width, height)
    if (ctx) drawSkeleton(ctx, skeleton)
    setResult({ time: video.currentTime, ms, angles: sideAngles(skeleton) })
  }, [])

  // Load the chosen model. Switching models reloads it and re-analyses the paused frame.
  useEffect(() => {
    let cancelled = false
    loadPoseLandmarker(variant).then(
      (loaded) => {
        if (cancelled) {
          loaded.landmarker.close()
          return
        }
        landmarkerRef.current?.close()
        landmarkerRef.current = loaded.landmarker
        setModel({ status: 'ready', variant, delegate: loaded.delegate })
        analyzeFrame()
      },
      (error: unknown) => {
        if (cancelled) return
        setModel({
          status: 'error',
          variant,
          message: error instanceof Error ? error.message : String(error),
        })
      },
    )
    return () => {
      cancelled = true
    }
  }, [variant, analyzeFrame])

  // Free the model's memory when the page goes away.
  useEffect(() => {
    return () => {
      landmarkerRef.current?.close()
      landmarkerRef.current = null
    }
  }, [])

  // Release the previous video file when a new one is chosen.
  useEffect(() => {
    if (!videoUrl) return
    return () => URL.revokeObjectURL(videoUrl)
  }, [videoUrl])

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setResult(null)
    setVideoUrl(URL.createObjectURL(file))
  }

  function handleLoadedMetadata() {
    const video = videoRef.current
    if (video && video.videoWidth > 0 && video.videoHeight > 0) {
      setAspect(video.videoWidth / video.videoHeight)
    }
  }

  return (
    <main className="app">
      <header>
        <h1>Movement analyser</h1>
        <p className="subtitle">
          Week 1 · Pause the video anywhere and the app marks your joints on that frame.
        </p>
      </header>

      <section className="controls">
        <label>
          <span>Video</span>
          <input type="file" accept="video/*" onChange={handleFile} />
        </label>
        <label>
          <span>Model</span>
          <select
            value={variant}
            onChange={(event) => setVariant(event.target.value as ModelVariant)}
          >
            {(Object.keys(MODEL_LABELS) as ModelVariant[]).map((key) => (
              <option key={key} value={key}>
                {MODEL_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <p className={`status ${currentModel?.status ?? 'loading'}`} role="status">
          {currentModel === null && 'Loading model…'}
          {currentModel?.status === 'ready' && `Model ready (${currentModel.delegate})`}
          {currentModel?.status === 'error' && currentModel.message}
        </p>
      </section>

      {videoUrl ? (
        <div
          className="stage"
          style={{ aspectRatio: aspect, width: `min(100%, calc(75vh * ${aspect}))` }}
        >
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={handleLoadedMetadata}
            onLoadedData={analyzeFrame}
            onSeeked={analyzeFrame}
            onPause={analyzeFrame}
            onPlay={clearOverlay}
          />
          <canvas ref={canvasRef} aria-hidden="true" />
        </div>
      ) : (
        <p className="empty">Choose a side-view video of a lift to start.</p>
      )}

      {result && (
        <section className="result" aria-live="polite">
          <p>
            Frame at {result.time.toFixed(2)} s · model took {Math.round(result.ms)} ms
            {currentModel?.status === 'ready' ? ` on the ${currentModel.delegate}` : ''}
          </p>
          {result.angles ? (
            <p>
              Near side: {result.angles.side} · knee {formatAngle(result.angles.knee)} · hip{' '}
              {formatAngle(result.angles.hip)}
            </p>
          ) : (
            <p>No person found in this frame.</p>
          )}
          <p className="hint">
            One frame, no smoothing yet. The first frame after a model loads is always slower.
          </p>
        </section>
      )}
    </main>
  )
}
```

Replace `src/index.css` with:

```css
:root {
  font-family:
    system-ui,
    -apple-system,
    'Segoe UI',
    Roboto,
    sans-serif;
  line-height: 1.5;
  color: #111827;
  background: #f8fafc;
  color-scheme: light dark;
}

body {
  margin: 0;
}

.app {
  max-width: 960px;
  margin: 0 auto;
  padding: 16px;
}

h1 {
  margin: 0 0 4px;
  font-size: 1.5rem;
}

.subtitle {
  margin: 0 0 16px;
  color: #4b5563;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px 24px;
  margin-bottom: 16px;
}

.controls label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.875rem;
  color: #374151;
}

.status {
  margin: 0;
  font-size: 0.875rem;
  color: #4b5563;
}

.status.error {
  color: #b91c1c;
}

.stage {
  position: relative;
  margin: 0 auto;
  overflow: hidden;
  border-radius: 8px;
  background: #000;
}

.stage video,
.stage canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.stage video {
  object-fit: contain;
}

/* Let taps and clicks reach the video controls underneath the drawing. */
.stage canvas {
  pointer-events: none;
}

.empty {
  color: #6b7280;
}

.result {
  margin-top: 12px;
  padding: 12px 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
}

.result p {
  margin: 0 0 4px;
}

.result .hint {
  margin: 8px 0 0;
  font-size: 0.8125rem;
  color: #6b7280;
}

@media (prefers-color-scheme: dark) {
  :root {
    color: #f3f4f6;
    background: #0f172a;
  }

  .subtitle,
  .status,
  .controls label {
    color: #cbd5e1;
  }

  .status.error {
    color: #fca5a5;
  }

  .result {
    border-color: #334155;
    background: #1e293b;
  }

  .empty,
  .result .hint {
    color: #94a3b8;
  }
}
```

Leave `src/main.tsx` as the template made it.

## Step 9: Add the tests

These 12 tests check the angle maths, the side picking and the pixel conversion, with no browser or model needed.

Create `src/engine/geometry.test.ts`:

```ts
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
    const a = { x: 3, y: 7 }
    const b = { x: 1, y: 2 }
    const c = { x: 8, y: 1 }
    expect(angleDeg(a, b, c)).toBeCloseTo(angleDeg(c, b, a))
  })

  it('returns NaN when an outer point sits on the joint', () => {
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNaN()
  })
})
```

Create `src/engine/angles.test.ts`:

```ts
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
```

Create `src/pose/mapping.test.ts`:

```ts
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
```

## Step 10: Check everything works

First let Prettier format every file to the project’s settings. This tidies two template files, `README.md` and `tsconfig.json`, and anything your editor changed when you pasted.

```bash
pnpm format
```

Then run the same checks the CI runs on GitHub:

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
```

| Command | Passes when |
| --- | --- |
| `pnpm lint` | It prints no errors. |
| `pnpm format:check` | It prints `All matched files use Prettier code style!` |
| `pnpm typecheck` | It prints no errors. |
| `pnpm test` | It reports 3 test files and 12 tests passed. |
| `pnpm build` | It ends with `✓ built in` and a time. The finished site is in `dist`. |

If one fails, the error names the file and line. Compare that file with this guide: a missing line or a stray character from pasting is the usual cause.

## Step 11: Run it on your laptop and phone

Start the app:

```bash
pnpm dev
```

Vite prints a **Local** address for this computer, `http://localhost:5173/`, and a **Network** address for other devices on your Wi-Fi, such as `http://192.168.1.20:5173/`.

Open the Local address in Chrome, Edge, Safari or Firefox, then:

1. Wait for the status to say `Model ready (GPU)` or `Model ready (CPU)`.
2. Choose a side-view video of a squat. The recording guide in your [build plan](./build-plan.md#recording-guide) says how to film one.
3. Pause anywhere. The skeleton appears on that frame, and the near side’s knee and hip angles show under the video.
4. Switch the model between Lite, Full and Heavy, and check the skeleton still lines up.

On your phone, join the same Wi-Fi and open the Network address. If it won’t load, let Node through your computer’s firewall: on Windows choose **Allow** for private networks when asked, and on macOS allow incoming connections for `node` if asked.

If a phone video won’t play in the browser, it’s probably HEVC. On iPhone, go to **Settings › Camera › Formats** and choose **Most Compatible**. On Android, turn off HEVC or space-saving video in the camera’s settings. Then record the clip again.

Week 1 is done when the skeleton follows your joints on your own clip, on both your laptop and your phone. Press Ctrl+C in the terminal to stop the server.

## Step 12: Put it on GitHub with CI

Create `.github/workflows/ci.yml`. On every push, GitHub installs the project with pnpm and runs the checks from Step 10.

```yaml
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
```

Commit everything:

```bash
git init
git add .
git commit -m "Week 1: pose overlay on paused frames"
```

On GitHub, create an empty repository called `movement-analyser`, without a README, licence or `.gitignore`. Then push to it, with your GitHub username in the address:

```bash
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/movement-analyser.git
git push -u origin main
```

If `git push` asks for a password, use a personal access token: GitHub doesn’t accept account passwords there.

Or skip the browser and the token with the [GitHub CLI](https://cli.github.com). Install it first (`brew install gh` on a Mac with Homebrew) and sign in once with `gh auth login`. Then, instead of creating the repository on github.com, run `gh repo create movement-analyser --private --source . --push`: it creates the repository and pushes in one command.

After the push, the repository’s **Actions** tab shows the CI run, which should pass in a minute or two.

`public/wasm` and the models stay out of git. On another computer, `pnpm install` copies the runtime again and `pnpm models` downloads the models.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `Model file not found…` in the status line | Run `pnpm models`, then reload the page. |
| `pnpm models` fails | Your network may block Google’s model storage, as some work networks do. Open the links it prints in a browser and save the files into `public/models`. |
| The status shows an error or stays on `Loading model…` | Check that `public/wasm` exists. If it doesn’t, run `pnpm run postinstall`, then reload. |
| Errors in `src/App.tsx` during Steps 3 to 7 | Expected: Step 8 replaces the file. |
| `pnpm format:check` fails | Run `pnpm format`, then check again. |
| Your phone can’t open the Network address | Check both are on the same Wi-Fi and the firewall lets Node through. Guest and office Wi-Fi often stop devices seeing each other. |
| The status says CPU, not GPU | The browser couldn’t use the graphics chip. It still works, just more slowly; try Chrome or Edge with hardware acceleration turned on. |
| `No person found in this frame.` | Film side-on, with your whole body in the frame and good light. |
| The terminal can’t find `pnpm` | Open a new terminal, or install pnpm again (Step 1). |
