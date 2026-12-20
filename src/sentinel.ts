import { ARENA_HALF, type Pose, type Point, type Signal } from './rules'
export const config = {
  radius: 1.5,
  soldier: 0.4,
  halfBeam: 0.25,
  threat: 90,
  turn: Math.PI / 60,
  aim: (8 * Math.PI) / 180,
  observe: 60,
  warning: 45,
  recover: 75,
  epsilon: 1e-9,
  rear: -0.5,
  hp: 60,
}
const C = config
export type State = 'TRACK' | 'LOCK' | 'FIRE' | 'RECOVER' | 'DESTROYED'
export type Snapshot = { angle: number; state: State; target: number; hp: number }
export type Impact = { tick: number; attackId: number; targetId: number }
export const forward = (angle: number) => ({ x: Math.sin(angle), z: Math.cos(angle) })
export const lengthToWall = (f: Point) => ARENA_HALF / Math.max(Math.abs(f.x), Math.abs(f.z))
export const weak = (angle: number, p: Point) => {
  const f = forward(angle)
  return (f.x * p.x + f.z * p.z) / Math.hypot(p.x, p.z) <= C.rear + C.epsilon
}
export function intersect(p: Pose, center: Point = { x: 0, z: 0 }, radius = C.radius) {
  const x = center.x - p.x,
    z = center.z - p.z,
    d = x * p.dx + z * p.dz
  const chord = radius ** 2 - (x * p.dz - z * p.dx) ** 2
  return d < 0 || chord < -C.epsilon ? null : Math.max(0, d - Math.sqrt(Math.max(0, chord)))
}
export function laserHits(angle: number, p: Point) {
  const f = forward(angle),
    projection = Math.max(0, Math.min(lengthToWall(f), p.x * f.x + p.z * f.z))
  return (
    Math.hypot(p.x - f.x * projection, p.z - f.z * projection) <= C.soldier + C.halfBeam + C.epsilon
  )
}
export type Candidate = { id: number; p: Pose; distance: number | null }
export class Sentinel {
  angle = 0
  state: State = 'TRACK'
  target = -1
  threats: number[] = []
  fireAt = -Infinity
  lastFire = -1
  attackId = 0
  history: Snapshot[] = []
  impacts: Impact[] = []
  attention: number[] = []
  firstBlock = -1
  spans: { start: number; end: number; target: number; state: State }[] = []
  track(t: number, actors: Candidate[]) {
    for (const a of actors) if (a.distance !== null) this.threats[a.id] = t
    if (t <= this.fireAt) {
      this.state = t === this.fireAt ? 'FIRE' : 'LOCK'
      return
    }
    this.state = t <= this.fireAt + C.recover ? 'RECOVER' : 'TRACK'
    const valid = (id: number) => t - this.threats[id] < C.threat
    const recent = (id: number) => (valid(id) ? this.threats[id] : -1)
    const dist = (p: Point) => Math.hypot(p.x, p.z)
    const current = actors.find((a) => a.id === this.target && valid(a.id))
    const best =
      current ??
      [...actors].sort(
        (a, b) =>
          recent(b.id) - recent(a.id) || dist(a.p) - dist(b.p) || (a.id || 99) - (b.id || 99),
      )[0]
    this.target = best.id
    const delta = Math.atan2(best.p.x, best.p.z) - this.angle
    let diff = Math.atan2(Math.sin(delta), Math.cos(delta))
    if (Math.abs(Math.abs(diff) - Math.PI) < C.epsilon) diff = Math.PI
    const step = Math.max(-C.turn, Math.min(C.turn, diff))
    this.angle += step
    if (t >= C.observe && this.state === 'TRACK' && Math.abs(diff - step) <= C.aim + C.epsilon) {
      this.fireAt = t + C.warning
      this.state = 'LOCK'
    }
  }
  finish(t: number, hp: number, actors: Candidate[], emit: (s: Signal) => void) {
    if (!hp) this.state = 'DESTROYED'
    if (this.state === 'LOCK' && t === this.fireAt - 6) emit({ type: 'warning' })
    if (this.state === 'FIRE') {
      this.lastFire = t
      this.attackId++
      emit({ type: 'laser' })
      for (const a of actors)
        if (laserHits(this.angle, a.p)) {
          const event = { tick: t, attackId: this.attackId, targetId: a.id }
          this.impacts.push(event)
          emit({ type: 'impact', event })
        }
    }
    this.attention[this.target] = (this.attention[this.target] ?? 0) + 1
    this.history.push({ angle: this.angle, target: this.target, state: this.state, hp })
    const last = this.spans.at(-1)
    if (last?.target === this.target && last.state === this.state) last.end++
    else this.spans.push({ target: this.target, state: this.state, start: t, end: t + 1 })
  }
}
