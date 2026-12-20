import { firstWall, covered, origin, type Wall } from './walls'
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
export type Contact = { tick: number; attackId: number; targetId: number }
export type Impact = Contact & { round: number; before: number; after: number; damage: number }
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
export function traceShot(p: Pose, walls: readonly Wall[]) {
  const distance = intersect(p)
  const wall = walls.length ? firstWall(walls, p, { x: p.dx, z: p.dz }, distance ?? Infinity) : null
  return { distance: wall ? null : distance, wall }
}
export function beamLength(walls: readonly Wall[], f: Point) {
  return firstWall(walls, origin, f, lengthToWall(f))?.distance ?? lengthToWall(f)
}
export function laserHits(angle: number, p: Point, walls: readonly Wall[] = []) {
  const f = forward(angle),
    projection = Math.max(0, Math.min(lengthToWall(f), p.x * f.x + p.z * f.z))
  if (walls.length) {
    const along = p.x * f.x + p.z * f.z
    if (along <= 0 || along >= beamLength(walls, f) - C.epsilon || covered(walls, p)) return false
  }
  return (
    Math.hypot(p.x - f.x * projection, p.z - f.z * projection) <= C.soldier + C.halfBeam + C.epsilon
  )
}
export type Candidate = { id: number; p: Pose; distance: number | null }
export abstract class Vitality {
  abstract history: unknown[]
  impacts: Impact[] = []
  constructor(
    readonly round = 1,
    readonly practice = false,
    private readonly hitDamage = 25,
  ) {}
  readonly health = Array<number>(6).fill(100)
  readonly deaths: (number | undefined)[] = []
  readonly ended: (number | undefined)[] = []
  private readonly delivered = new Set<string>()
  receive(contact: Contact) {
    const { targetId: id, attackId, tick } = contact
    const key = attackId + ':' + id
    const before = this.health[id]
    if (!before || this.ended[id] !== undefined || this.delivered.has(key)) return
    this.delivered.add(key)
    const damage = this.practice ? 0 : Math.min(before, this.hitDamage)
    const after = (this.health[id] = before - damage)
    const event = { ...contact, round: this.round, before, after, damage }
    this.impacts.push(event)
    if (!after) this.deaths[id] = tick
    return event
  }
  healthAt(id: number, tick: number) {
    if (tick >= this.history.length) return undefined
    let hp = 100
    for (const hit of this.impacts) if (hit.targetId === id && hit.tick <= tick) hp = hit.after
    return hp
  }
}
export class Sentinel extends Vitality {
  constructor(
    round = 1,
    practice = false,
    readonly walls: readonly Wall[] = [],
  ) {
    super(round, practice)
  }
  readonly coverTicks = Array<number>(6).fill(0)
  firstWallTick = -1
  angle = 0
  state: State = 'TRACK'
  target = -1
  threats: number[] = []
  fireAt = -Infinity
  lastFire = -1
  attackId = 0
  history: Snapshot[] = []

  attention: number[] = []
  firstBlock = -1
  spans: { start: number; end: number; target: number; state: State }[] = []
  track(t: number, actors: Candidate[]) {
    for (const a of actors) if (a.distance !== null) this.threats[a.id] = t
    if (this.walls.length)
      actors = actors.filter((a) => {
        if (!covered(this.walls, a.p)) return true
        this.coverTicks[a.id]++
        return false
      })
    if (!actors.some((a) => a.id === this.target)) this.target = -1
    if (t <= this.fireAt) {
      this.state = t === this.fireAt ? 'FIRE' : 'LOCK'
      return
    }
    this.state = t <= this.fireAt + C.recover ? 'RECOVER' : 'TRACK'
    if (!actors.length) return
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
    if (this.state === 'TRACK' && this.history.at(-1)?.state !== 'TRACK') emit({ type: 'tracking' })
    if (this.state === 'RECOVER' && this.history.at(-1)?.state !== 'RECOVER')
      emit({ type: 'recover' })
    if (this.state === 'LOCK' && t === this.fireAt - 6) emit({ type: 'warning' })
    if (this.state === 'FIRE') {
      this.lastFire = t
      this.attackId++
      emit({ type: 'laser' })
      const hits: Impact[] = []
      for (const a of actors)
        if (laserHits(this.angle, a.p, this.walls)) {
          const event = this.receive({ tick: t, attackId: this.attackId, targetId: a.id })
          if (event) hits.push(event)
        }
      for (const event of hits) emit({ type: 'impact', event })
      for (const event of hits) if (!event.after) emit({ type: 'death', event })
    }
    if (this.target >= 0) this.attention[this.target] = (this.attention[this.target] ?? 0) + 1
    this.history.push({ angle: this.angle, target: this.target, state: this.state, hp })
    const last = this.spans.at(-1)
    if (last?.target === this.target && last.state === this.state) last.end++
    else this.spans.push({ target: this.target, state: this.state, start: t, end: t + 1 })
  }
}
