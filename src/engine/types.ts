/** A point in video pixels. */
export interface Point {
  x: number
  y: number
}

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

/** Joints the engine reads by name, never by a pose model's point numbers. */
export type JointName = (typeof JOINT_NAMES)[number]

/** A joint in video pixels, with the model's 0–1 confidence that it is visible. */
export interface Joint extends Point {
  visibility: number
}

/** One frame's joints. A joint is missing when the model did not return it. */
export type Skeleton = Partial<Record<JointName, Joint>>
