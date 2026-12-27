/**
 * Purpose: Finds the edge of the back, which the app draws as a green line in side views.
 * How it works: The pose model has no points on the spine, but it can tell which pixels are the
 * person. From the line between shoulder and hip, this looks backwards for the edge of the body.
 */
import { nearSide } from './angles'
import type { BackLine, Point, Skeleton } from './types'

/** How many points make up the back line. */
const POINTS = 21

/** How far behind the shoulder–hip line to look, as a share of that line's length. */
const REACH = 0.6

/**
 * Traces the edge of the back in a side view. For evenly spaced points between shoulder and hip,
 * it looks straight behind them for the last pixel that belongs to the body.
 */
export function traceBack(
  skeleton: Skeleton,
  isBody: (x: number, y: number) => boolean,
): BackLine | null {
  // Everything is measured on the side facing the camera. Without these four joints it can't work.
  const side = nearSide(skeleton)
  const shoulder = skeleton[`${side}Shoulder` as const]
  const hip = skeleton[`${side}Hip` as const]
  const heel = skeleton[`${side}Heel` as const]
  const toe = skeleton[`${side}Toe` as const]
  if (!shoulder || !hip || !heel || !toe) return null

  // From shoulder to hip, down the torso.
  const downX = hip.x - shoulder.x
  const downY = hip.y - shoulder.y
  const length = Math.hypot(downX, downY)
  // Toes point forwards, so the back is on the other side: 1 when facing right, -1 when facing left.
  const facing = Math.sign(toe.x - heel.x)
  if (length === 0 || facing === 0) return null
  // One step of one pixel, square to the torso and towards the back.
  const backX = (-facing * downY) / length
  const backY = (facing * downX) / length
  const reach = Math.round(REACH * length)

  return Array.from({ length: POINTS }, (_, i): Point | null => {
    // How far down the torso this point sits: 0 at the shoulder, 1 at the hip.
    const share = i / (POINTS - 1)
    // Search from the outside in, so a gap in the middle of the body can't pass for its edge.
    for (let distance = reach; distance > 0; distance--) {
      const x = shoulder.x + share * downX + distance * backX
      const y = shoulder.y + share * downY + distance * backY
      // Already on the body at the first step? Then the edge is further out than we look.
      if (isBody(x, y)) return distance < reach ? { x, y } : null
    }
    return null
  })
}
