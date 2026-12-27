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
