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
