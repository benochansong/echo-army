export const HZ = 60
export const DURATION = 15 * HZ
export const REWIND = 36
export const MAX_ROUNDS = 6
export const PAD_RADIUS = 1.5
export const CORE_RADIUS = 1.4
export const ARENA_HALF = 12
export const PADS = [
  { x: -6, z: 0 },
  { x: 6, z: 0 },
] as const
export const CORE = { x: 0, z: -6 } as const

export type Point = Readonly<{ x: number; z: number }>
export type Pose = Readonly<Point & { dx: number; dz: number; fired: boolean }>
export type Input = { x: number; z: number; aim: Point | null; fire: boolean }
export type Phase = 'preparing' | 'compare' | 'ready' | 'running' | 'rewind' | 'won' | 'lost'
export type Shot = {
  damage?: number
  part?: number
  center?: Point
  normal?: Point
  point?: Point
  wallId?: string
  pitch?: number
  personal?: boolean
  actor: number
  origin: Pose
  distance: number
  hit: 'wall' | 'miss' | 'shield' | 'core' | 'armor' | 'weak'
}
export type Mode = boolean | 'dead' | 'sync' | 'relay' | 'chronos'
export type Signal =
  | { type: 'break'; part: number; actor: number }
  | { type: 'pad' | 'ended'; index: number }
  | { type: 'tracking' | 'recover' | 'rearmed' | 'detonate' | 'finish' | 'ui' }
  | { type: 'alarm'; phase: number; wave: boolean }
  | { type: 'slam' }
  | { type: 'gate' | 'power' | 'outage' }
  | { type: 'cue'; index: number }
  | { type: 'chord' }
  | { type: 'warning' | 'laser' }
  | { type: 'death'; event: import('./sentinel').Impact }
  | { type: 'impact'; event: import('./sentinel').Impact }
  | { type: 'shot'; shot: Shot }
  | {
      type:
        | 'record'
        | 'complete'
        | 'unlock'
        | 'lock'
        | 'count'
        | 'rewind'
        | 'round'
        | 'won'
        | 'lost'
    }
// Legacy 900-sample arrays have no metadata and represent a timeout.
export type Recording = readonly Pose[] & {
  readonly endReason?: 'TIMEOUT' | 'DEATH'
  readonly lastActionTick?: number
}
export const START: Pose = Object.freeze({ x: 0, z: 8, dx: 0, dz: -1, fired: false })

export function onPad(p: Point, index: number) {
  return Math.hypot(p.x - PADS[index].x, p.z - PADS[index].z) <= PAD_RADIUS
}
