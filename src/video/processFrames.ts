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
