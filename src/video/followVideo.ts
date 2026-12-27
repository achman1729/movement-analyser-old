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
