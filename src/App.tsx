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
