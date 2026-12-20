import { CORE_RADIUS, HZ, type Point, type Pose, type Recording } from './rules'
import { intersect } from './sentinel'
import { firstWall, origin } from './walls'
import type { Outcome } from './timeline'

export const directions = ['W', 'E', 'S'] as const
export type Direction = (typeof directions)[number]
export const circles = { W: { x: -8, z: 0 }, E: { x: 8, z: 0 }, S: { x: 0, z: 8 } }
export const shutters = [
  { id: 'W', x0: -4.5, x1: -3.5, z0: -2, z1: 2 },
  { id: 'E', x0: 3.5, x1: 4.5, z0: -2, z1: 2 },
  { id: 'S', x0: -2, x1: 2, z0: 3.5, z1: 4.5 },
] as const
export const windows = [5, 10].map((seconds) => {
  const gates = directions.map((dir, i) => {
    const start = seconds * HZ + (i * HZ) / 2
    return { dir, start, end: start + 1.5 * HZ }
  })
  return {
    gates,
    start: Math.max(...gates.map((g) => g.start)),
    end: Math.min(...gates.map((g) => g.end)),
  }
})
const contains = (s: { start: number; end: number }, tick: number) =>
  tick >= s.start && tick < s.end
export const opportunity = (tick: number) => windows.findIndex((w) => contains(w, tick))
export const isOpen = (dir: Direction, tick: number) =>
  windows.some((w) => w.gates.some((g) => g.dir === dir && contains(g, tick)))
export function warning(dir: Direction, tick: number) {
  for (const w of windows) {
    const left = w.gates.find((g) => g.dir === dir)!.start - tick
    if (left > 0 && left <= HZ) return left
  }
  return 0
}
export function direction(p: Point) {
  return directions.find((d) => Math.hypot(p.x - circles[d].x, p.z - circles[d].z) <= 1.25)
}
export function traceSync(p: Pose, tick: number) {
  const distance = intersect(p, origin, CORE_RADIUS)
  const wall = firstWall(
    shutters.filter((w) => !isOpen(w.id, tick)),
    p,
    { x: p.dx, z: p.dz },
    distance ?? Infinity,
  )
  const dir = direction(p)
  const result: Outcome['result'] = wall
    ? 'wall'
    : distance === null
      ? 'miss'
      : !dir
        ? 'outside'
        : !isOpen(dir, tick)
          ? 'wall'
          : opportunity(tick) < 0
            ? 'readyHit'
            : 'syncHit'
  return { dir, result, wall: wall ?? undefined, distance: wall?.distance ?? distance ?? 36 }
}
export type Hit = { distance?: number; dir: Direction; tick: number; actor: number }
type Combo = { hits: Hit[]; spread: number; tick: number; chance: number }
function better(a: Combo, b: Combo) {
  if (a.spread !== b.spread) return a.spread < b.spread
  if (a.tick !== b.tick) return a.tick > b.tick
  for (const [i, h] of a.hits.entries())
    if (h.actor !== b.hits[i].actor) return h.actor < b.hits[i].actor
  return false
}
// Enumerate in compass order, independent of the order of incoming shots.
function closest(pool: Hit[], chance: number) {
  let best: Combo | undefined
  const [west, east, south] = directions.map((d) => pool.filter((h) => h.dir === d))
  for (const w of west)
    for (const e of east)
      for (const s of south) {
        if (w.actor === e.actor || s.actor === w.actor || e.actor === s.actor) continue
        const tick = Math.max(w.tick, e.tick, s.tick)
        const combo = {
          hits: [w, e, s],
          tick,
          spread: tick - Math.min(w.tick, e.tick, s.tick),
          chance,
        }
        if (!best || better(combo, best)) best = combo
      }
  return best
}
export class Strike {
  recent: Hit[] = []
  winner?: Combo
  reports = windows.map((w) => ({
    tick: w.start,
    missing: [...directions] as Direction[],
    hits: [] as Hit[],
  }))
  collect(tick: number, incoming: Hit[]) {
    const i = opportunity(tick)
    if (i < 0) {
      this.recent = []
      return
    }
    const report = this.reports[i]
    const hits = incoming.filter((h) => h.tick === tick)
    report.hits.push(...hits)
    this.recent = this.recent
      .filter((h) => h.tick >= Math.max(windows[i].start, tick - 11))
      .concat(hits)
    const missing = directions.filter((d) => !this.recent.some((h) => h.dir === d))
    if (missing.length < report.missing.length) {
      report.tick = tick
      report.missing = missing
    }
    if (!missing.length && !this.winner) this.winner = closest(this.recent, i + 1)
  }
  diagnosis(index: number) {
    const report = this.reports[index]
    const near = closest(report.hits, index + 1)
    return { ...report, near }
  }
}
export function forecast(tapes: readonly Recording[], slot: number) {
  const strike = new Strike()
  const counts = windows.map(() => 0)
  windows.forEach(({ start, end }, i) => {
    for (let tick = start; tick < end; tick++) {
      const hits: Hit[] = []
      tapes.forEach((tape, index) => {
        const p = tape[tick]
        if (!p?.fired) return
        const { dir, result } = traceSync(p, tick)
        if (dir && result === 'syncHit') {
          if (index + 1 === slot) counts[i]++
          hits.push({ dir, tick, actor: index + 1 })
        }
      })
      strike.collect(tick, hits)
    }
  })
  return { counts, tick: strike.winner?.tick }
}
