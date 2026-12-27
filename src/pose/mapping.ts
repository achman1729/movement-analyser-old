/**
 * Purpose: The only file that knows how MediaPipe numbers its points.
 * How it works: It looks up each joint's point number, then turns its position from a share of the
 * frame (0 to 1) into pixels. Another pose model would only need its own version of this file.
 */
import { JOINT_NAMES, type JointName, type Skeleton } from '../engine/types'

/** The point number MediaPipe Pose Landmarker (33 points) uses for each named joint. */
export const MEDIAPIPE_INDEX: Readonly<Record<JointName, number>> = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftToe: 31,
  rightToe: 32,
}

/** A landmark as MediaPipe returns it: x and y run from 0 to 1 across the frame. */
export interface NormalizedPoint {
  x: number
  y: number
  visibility?: number
}

/**
 * Turns MediaPipe landmarks into named joints in video pixels.
 * x and y are scaled by width and height separately: angles measured on the raw
 * 0–1 values would be skewed on any video that isn't square.
 */
export function fromMediaPipe(
  landmarks: readonly NormalizedPoint[],
  width: number,
  height: number,
): Skeleton {
  const skeleton: Skeleton = {}
  for (const name of JOINT_NAMES) {
    const point = landmarks[MEDIAPIPE_INDEX[name]]
    // Leave out a joint the model didn't return, instead of guessing where it is.
    if (point) {
      skeleton[name] = {
        x: point.x * width,
        y: point.y * height,
        visibility: point.visibility ?? 0,
      }
    }
  }
  return skeleton
}
