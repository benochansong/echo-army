import { adaptive } from './adaptive'
import type { Mode, Signal, Shot } from './rules'
import type { Wall } from './walls'

export const quality = () =>
  Math.max(0, settings.quality - (settings.auto ? Math.min(2, adaptive.level) : 0))
export const settings = { auto: false, quality: 1, shake: true, reduced: false }
export const limits = [96, 240, 480]
export type Fact = Signal &
  Readonly<{
    key: string
    attempt: number
    round: number
    tick: number
    sequence: number
    mode: Mode
    practice: number
  }>
let serial = 0
// Geometry was resolved by combat. Freeze a copy before the next tick.
function snapshot(s: Shot, walls: readonly Wall[]) {
  const origin = Object.freeze({ ...s.origin })
  const x = origin.x + origin.dx * s.distance,
    z = origin.z + origin.dz * s.distance
  let nx = -origin.dx,
    nz = -origin.dz
  if (s.hit === 'wall') {
    const w = walls.find((w) => w.id === s.wallId)
    if (w) {
      const horizontal =
        Math.min(Math.abs(z - w.z0), Math.abs(z - w.z1)) <=
        Math.min(Math.abs(x - w.x0), Math.abs(x - w.x1))
      nx = horizontal ? 0 : -Math.sign(origin.dx)
      nz = horizontal ? -Math.sign(origin.dz) : 0
    }
  } else if (s.center) {
    const length = Math.hypot(x - s.center.x, z - s.center.z) || 1
    nx = (x - s.center.x) / length
    nz = (z - s.center.z) / length
  }
  return Object.freeze({
    ...s,
    origin,
    center: s.center && Object.freeze({ ...s.center }),
    point: Object.freeze({ x, z }),
    normal: Object.freeze({ x: nx, z: nz }),
  })
}
export class Journal {
  attempt = 0
  private last = -1
  private sequence = 0
  stamp(
    signal: Signal,
    mode: Mode,
    round: number,
    tick: number,
    practice: number,
    walls: readonly Wall[],
  ): Fact {
    if (signal.type === 'round') {
      this.attempt = ++serial
      this.last = -1
    }
    if (this.last !== tick) {
      this.sequence = 0
      this.last = tick
    }
    const sequence = this.sequence++
    const copy =
      signal.type === 'shot'
        ? {
            ...signal,
            shot: snapshot({ ...signal.shot, personal: signal.shot.actor === practice }, walls),
          }
        : signal.type === 'death' || signal.type === 'impact'
          ? { ...signal, event: Object.freeze({ ...signal.event }) }
          : signal
    return Object.freeze({
      ...copy,
      attempt: this.attempt,
      round,
      tick,
      mode,
      practice,
      sequence,
      key: [this.attempt, round, tick, sequence].join('/'),
    })
  }
}
export class Feed {
  private attempt = -1
  private seen = new Set<string>()
  accept(f: Fact) {
    if (f.attempt < this.attempt) return false
    if (f.attempt !== this.attempt) {
      this.seen.clear()
      this.attempt = f.attempt
    }
    if (this.seen.has(f.key)) return false
    this.seen.add(f.key)
    return true
  }
}
export class Finale {
  elapsed = 0
  paused = false
  running = false
  pulse = false
  private last = 0
  start(now: number) {
    this.last = now
    this.elapsed = 0
    this.running = true
    this.paused = this.pulse = false
  }
  pause(value: boolean, now: number) {
    this.paused = value
    this.last = now
  }
  advance(now: number, reduced: boolean) {
    if (!this.running || this.paused) return
    this.elapsed += Math.max(0, now - this.last) / 1000
    this.last = Math.max(now, this.last)
    if (this.elapsed >= (reduced ? 0.38 : 2.2)) return 'finish'
    if (!reduced && !this.pulse && this.elapsed >= 1.1) {
      this.pulse = true
      return 'pulse'
    }
  }
  finish() {
    if (!this.running) return false
    this.running = this.paused = false
    this.elapsed = 0
    return true
  }
}
