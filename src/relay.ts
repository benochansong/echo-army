import {
  ARENA_HALF,
  DURATION,
  START,
  type Recording,
  type Point,
  type Pose,
  type Signal,
} from './rules'
import { slide, EPS, type Wall } from './walls'
import { extend, type Span } from './timeline'

export const stations = [
  { id: 'A', x: -6, z: 8 },
  { id: 'B', x: 6, z: 0 },
  { id: 'EXIT', x: 0, z: -8 },
] as const
export const stationRadius = 1,
  bodyRadius = 0.4,
  chargeTime = 30
export const gates = [4, -4].map((z, i) => ({
  id: stations[i].id,
  x0: -2,
  x1: 2,
  z0: z - 0.25,
  z1: z + 0.25,
}))
export const fixed: readonly Wall[] = gates.flatMap((g) => [
  { ...g, id: g.id + 'L', x0: -ARENA_HALF, x1: g.x0 },
  { ...g, id: g.id + 'R', x0: g.x1, x1: ARENA_HALF },
])
export const partitions = [...fixed, ...gates]
export const station = (p: Point) =>
  stations.findIndex((s) => Math.hypot(s.x - p.x, s.z - p.z) <= stationRadius + EPS)

export type Frame = { charge: number[]; occupants: number[][] }
export type Block = { id: number; door: number; tick: number; pose: Pose }
const empty = (): Frame => ({ charge: [0, 0, 0], occupants: [[], [], []] })
export function powerStep(previous: Frame, actors: { id: number; p: Point }[], liveId?: number) {
  const frame = empty()
  for (const { id, p } of actors) {
    const i = station(p)
    if (i >= 0) frame.occupants[i].push(id)
  }
  for (let i = 0; i < 3; i++) {
    const valid =
      i === 2
        ? liveId !== undefined && frame.occupants[i].includes(liveId)
        : frame.occupants[i].length > 0
    if (valid && (i === 0 || frame.charge[i - 1] === chargeTime))
      frame.charge[i] = Math.min(chargeTime, previous.charge[i] + 1)
  }
  return frame
}
export class Relay {
  frame = empty()
  history: Frame[] = []
  opened: (number | undefined)[] = [undefined, undefined]
  walls: readonly Wall[] = partitions
  blocks: Record<number, Block> = {}
  ended: Record<number, number> = {}
  powered = [0, 0]
  supply: Span[][] = [[], [], []]
  occupied: Record<number, Span[][]> = {}
  outages: { tick: number; index: number }[] = []
  get won() {
    return this.frame.charge[2] === chargeTime
  }
  // Only doors can change between a recorded path and this replay.
  restore(tape: Recording, id: number, tick: number) {
    if (this.blocks[id]) return
    if (!tape[tick]) {
      if (tick === tape.length) this.ended[id] = tick
      return
    }
    const prev = tape[tick - 1] ?? START
    const p = tape[tick]
    for (const [door, g] of gates.entries()) {
      if (this.opened[door] !== undefined) continue
      const allowed = slide([g], prev, p, bodyRadius)
      if (Math.hypot(allowed.x - p.x, allowed.z - p.z) > EPS) {
        this.blocks[id] = { id, door, tick, pose: prev }
        return
      }
    }
    return p
  }
  update(actors: { id: number; p: Point }[], liveId?: number, emit?: (s: Signal) => void) {
    const tick = this.history.length
    const last = this.frame
    const frame = (this.frame = powerStep(last, actors, liveId))
    this.history.push(frame)
    let lost = false
    for (const [i, n] of frame.charge.entries()) {
      for (const id of frame.occupants[i]) {
        const spans = (this.occupied[id] ??= [[], [], []])
        extend(spans[i], tick)
      }
      if (i === 2) {
        if (n > 0) extend(this.supply[i], tick)
        continue
      }
      if (n === chargeTime) {
        this.powered[i]++
        extend(this.supply[i], tick)
        if (this.opened[i] === undefined) {
          this.opened[i] = tick
          this.walls = this.walls.filter((w) => w !== gates[i])
          emit?.({ type: 'gate' })
        }
        if (last.charge[i] < chargeTime) emit?.({ type: 'power' })
      } else if (last.charge[i] === chargeTime) {
        lost = true
        this.outages.push({ tick, index: i })
      }
    }
    if (lost) emit?.({ type: 'outage' })
  }
}
export function reviewRelay(tapes: readonly Recording[]) {
  const state = new Relay()
  for (let tick = 0; tick < DURATION; tick++) {
    const actors = tapes.flatMap((r, i) => {
      const p = state.restore(r, i + 1, tick)
      return p ? [{ id: i + 1, p }] : []
    })
    state.update(actors)
  }
  return state
}
