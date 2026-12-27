/**
 * Purpose: The shapes of data the whole app shares: points, joints and skeletons.
 * How it works: It holds only types and the list of joint names. The rest of the app uses names
 * such as "leftKnee", never a pose model's own point numbers, so the model can be swapped without
 * touching the analysis.
 */

/** A point in video pixels. x runs to the right and y runs down. */
export interface Point {
  x: number
  y: number
}

/** Every joint the app follows, in the order they are saved to a file. */
export const JOINT_NAMES = [
  'nose',
  'leftEar',
  'rightEar',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
  'leftHip',
  'rightHip',
  'leftKnee',
  'rightKnee',
  'leftAnkle',
  'rightAnkle',
  'leftHeel',
  'rightHeel',
  'leftToe',
  'rightToe',
] as const

/** One of the names above. */
export type JointName = (typeof JOINT_NAMES)[number]

/** A joint in video pixels, with the model's 0–1 confidence that it is visible. */
export interface Joint extends Point {
  visibility: number
}

/** The edge of the back, from shoulder height to hip height. Null where it wasn't found. */
export type BackLine = (Point | null)[]

/** One frame's joints. A joint is missing when the model did not return it. */
export type Skeleton = Partial<Record<JointName, Joint>> & { back?: BackLine }
