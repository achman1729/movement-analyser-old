/**
 * Purpose: Turns one frame's joints into the knee and hip angles shown on the page.
 * How it works: From the side, one half of the body hides the other. So it first finds the side the
 * model sees best, then measures the angles there. A joint that is hard to see gives null, not a
 * wrong number.
 */
import { angleDeg } from './geometry'
import type { Joint, Skeleton } from './types'

export type Side = 'left' | 'right'

/** The joints that decide which side faces the camera. */
const SIDE_PARTS = ['Shoulder', 'Hip', 'Knee', 'Ankle'] as const

/** The side facing the camera: the one whose shoulder, hip, knee and ankle the model sees best. */
export function nearSide(skeleton: Skeleton): Side {
  // Add up how clearly the model sees each joint on one side. A missing joint counts as 0.
  const score = (side: Side) =>
    SIDE_PARTS.reduce(
      (sum, part) => sum + (skeleton[`${side}${part}` as const]?.visibility ?? 0),
      0,
    )
  return score('left') >= score('right') ? 'left' : 'right'
}

/** What can be measured from the side. */
export interface SideAngles {
  side: Side
  /** Angle at the knee between hip and ankle, in degrees. About 180 when standing tall. */
  knee: number | null
  /** Angle at the hip between shoulder and knee, in degrees. About 180 when standing tall. */
  hip: number | null
}

/** True when the joint was found and the model is confident enough about it. */
function isVisible(joint: Joint | undefined, minVisibility: number): joint is Joint {
  return joint !== undefined && joint.visibility >= minVisibility
}

/** The angle at b, or null when any of the three joints can't be seen well enough. */
function angleIfVisible(
  a: Joint | undefined,
  b: Joint | undefined,
  c: Joint | undefined,
  minVisibility: number,
): number | null {
  if (
    !isVisible(a, minVisibility) ||
    !isVisible(b, minVisibility) ||
    !isVisible(c, minVisibility)
  ) {
    return null
  }
  const angle = angleDeg(a, b, c)
  // NaN means two joints landed on the same spot, so there is no angle to show.
  return Number.isNaN(angle) ? null : angle
}

/** Knee and hip angles on the side facing the camera; null where a joint isn't visible enough. */
export function sideAngles(skeleton: Skeleton, minVisibility = 0.5): SideAngles {
  const side = nearSide(skeleton)
  const shoulder = skeleton[`${side}Shoulder` as const]
  const hip = skeleton[`${side}Hip` as const]
  const knee = skeleton[`${side}Knee` as const]
  const ankle = skeleton[`${side}Ankle` as const]
  return {
    side,
    knee: angleIfVisible(hip, knee, ankle, minVisibility),
    hip: angleIfVisible(shoulder, hip, knee, minVisibility),
  }
}
