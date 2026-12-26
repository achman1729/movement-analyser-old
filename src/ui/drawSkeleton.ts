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
