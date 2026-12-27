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
