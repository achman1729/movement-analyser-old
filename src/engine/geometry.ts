/**
 * Purpose: The geometry behind every angle in the app.
 * How it works: Plain maths on three points. It knows nothing about bodies or video, which makes it
 * easy to test.
 */
import type { Point } from './types'

/**
 * The angle at b, in degrees, formed by the points a–b–c.
 * Returns NaN when a or c sits exactly on b, because no angle exists there.
 */
export function angleDeg(a: Point, b: Point, c: Point): number {
  // The two arms of the angle: from b to a, and from b to c.
  const v1x = a.x - b.x
  const v1y = a.y - b.y
  const v2x = c.x - b.x
  const v2y = c.y - b.y
  const lengths = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)
  if (lengths === 0) return Number.NaN
  // The dot product of the arms, divided by their lengths, is the cosine of the angle.
  const cos = (v1x * v2x + v1y * v2y) / lengths
  // Rounding can push cos a hair past ±1, which would make acos return NaN.
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}
