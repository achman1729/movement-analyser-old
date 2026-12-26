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
