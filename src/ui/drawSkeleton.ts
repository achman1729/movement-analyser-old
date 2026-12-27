/**
 * Purpose: Draws what the model found on the canvas that lies over the video.
 * How it works: It clears the last drawing, then draws the bones, the line of the back and the
 * joints. The joints come last, so they end up on top.
 */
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
 * Draws one frame. The canvas must have the video's own size in pixels, because that is what the
 * joint positions are measured in. Bones only appear between joints the model sees well.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  skeleton: Skeleton,
  minVisibility = 0.5,
): void {
  const { width, height } = ctx.canvas
  ctx.clearRect(0, 0, width, height)
  // Lines and dots grow with the video, so they look equally thick on a small and a large one.
  const scale = Math.max(width, height) / 1000
  const lineWidth = Math.max(2, 4 * scale)

  ctx.lineCap = 'round'
  // Bones: drawn twice, because a dark line underneath keeps them readable on bright backgrounds.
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

  // The line of the back: also a dark line with a coloured one on top.
  const { back, ...joints } = skeleton
  if (back) {
    ctx.beginPath()
    back.forEach((point, i) => {
      if (!point) return
      // Leave a gap in the line wherever a point is missing.
      if (back[i - 1]) ctx.lineTo(point.x, point.y)
      else ctx.moveTo(point.x, point.y)
    })
    ctx.lineJoin = 'round'
    for (const [color, widthFactor] of [
      ['rgba(0, 0, 0, 0.55)', 2.2],
      ['#a3e635', 1.4],
    ] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = lineWidth * widthFactor
      ctx.stroke()
    }
  }

  // Joints: a dot with a thin dark edge, coloured by how well the model sees it.
  const radius = Math.max(3, 7 * scale)
  for (const joint of Object.values(joints)) {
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
