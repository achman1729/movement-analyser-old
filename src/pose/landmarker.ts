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
