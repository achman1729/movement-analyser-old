import { angleDeg } from './geometry'
import type { Joint, Skeleton } from './types'

export type Side = 'left' | 'right'

const SIDE_PARTS = ['Shoulder', 'Hip', 'Knee', 'Ankle'] as const

/** The side facing the camera: the one whose shoulder, hip, knee and ankle the model sees best. */
export function nearSide(skeleton: Skeleton): Side {
  const score = (side: Side) =>
    SIDE_PARTS.reduce(
      (sum, part) => sum + (skeleton[`${side}${part}` as const]?.visibility ?? 0),
      0,
    )
  return score('left') >= score('right') ? 'left' : 'right'
}

export interface SideAngles {
  side: Side
  /** Angle at the knee between hip and ankle, in degrees. About 180 when standing tall. */
  knee: number | null
  /** Angle at the hip between shoulder and knee, in degrees. About 180 when standing tall. */
  hip: number | null
}

function isVisible(joint: Joint | undefined, minVisibility: number): joint is Joint {
  return joint !== undefined && joint.visibility >= minVisibility
}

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
