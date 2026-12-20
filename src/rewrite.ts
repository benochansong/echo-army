import { chrono, predictBoss } from './chronos'
import { partitions, fixed, bodyRadius, reviewRelay } from './relay'
import { shutters, forecast } from './sync'
import { covered, overlaps, type Wall } from './walls'
import { config, traceShot } from './sentinel'
import { ARENA_HALF, CORE, CORE_RADIUS, DURATION, HZ, START, onPad, type Recording } from './rules'
import { summarize, type Span, type Track } from './timeline'

// Return an error key so validation and presentation use the same rule.
export function invalid(
  poses: Recording,
  cross = false,
  walls: readonly Wall[] = [],
  boss = false,
) {
  if (poses.length !== DURATION) return 'incomplete'
  const relay = walls === partitions
  const radius = boss ? chrono.soldier : relay ? bodyRadius : cross ? config.soldier : 0.35
  let next = 0
  for (let i = 0; i < DURATION; i++) {
    const p = poses[i],
      prev = poses[i - 1] ?? START
    if (!p) return 'incomplete'
    if (
      (relay && p.fired) ||
      (relay ? fixed : walls).some((w) => overlaps(w, p, radius)) ||
      ![p.x, p.z, p.dx, p.dz].every(Number.isFinite) ||
      typeof p.fired !== 'boolean' ||
      Math.max(Math.abs(p.x), Math.abs(p.z)) > ARENA_HALF - radius + 1e-8 ||
      (boss && p.z < chrono.soldier - 1e-8) ||
      (!boss &&
        !relay &&
        (cross
          ? Math.hypot(p.x, p.z) < config.radius + config.soldier - 1e-8
          : Math.hypot(p.x - CORE.x, p.z - (walls === shutters ? 0 : CORE.z)) <
            CORE_RADIUS + 0.35 - 1e-8)) ||
      Math.abs(Math.hypot(p.dx, p.dz) - 1) > 1e-8 ||
      Math.hypot(p.x - prev.x, p.z - prev.z) > 5 / HZ + 1e-8 ||
      (p.fired && i < next)
    )
      return 'invalid'
    if (p.fired) next = i + 12
  }
  return null
}
export function cooperation(echoes: readonly Recording[]) {
  let ticks = 0
  for (let tick = 0; tick < DURATION; tick++) {
    let a = false,
      b = false
    for (const tape of echoes) {
      const p = tape[tick]
      if (!p) continue
      a ||= onPad(p, 0)
      b ||= onPad(p, 1)
      if (a && b) {
        ticks++
        break
      }
    }
  }
  return ticks
}
function duration(spans: Span[]) {
  return spans.reduce((total, s) => total + s.end - s.start, 0)
}
export function compare(
  echoes: readonly Recording[],
  slot: number,
  candidate: Recording,
  cross = false,
  walls: readonly Wall[] = [],
  boss = false,
) {
  const versions = [echoes[slot - 1], candidate]
  const rows: Track[] = versions.map((poses) => ({
    id: slot,
    poses,
    actions: summarize(poses),
    actual: [],
  }))
  const metrics = rows.map(({ actions, poses }) => ({
    boss: boss ? predictBoss(echoes.map((r, i) => (i === slot - 1 ? poses : r))) : undefined,
    relay:
      walls === partitions
        ? reviewRelay(echoes.map((r, i) => (i === slot - 1 ? poses : r)))
        : undefined,
    sync:
      walls === shutters
        ? forecast(
            echoes.map((r, i) => (i === slot - 1 ? poses : r)),
            slot,
          )
        : undefined,
    a: duration(actions.pads[0]),
    b: duration(actions.pads[1]),
    first: actions.shots[0],
    count: actions.shots.length,
    cover: cross && walls.length ? poses.filter((p) => covered(walls, p)).length : 0,
    blocked:
      cross && walls.length
        ? actions.shots.filter((t) => traceShot(poses[t], walls).wall).length
        : 0,
    contacts: cross
      ? actions.shots.filter((t) => traceShot(poses[t], walls).distance !== null).length
      : 0,
    both:
      boss || cross || walls === partitions || walls === shutters
        ? 0
        : cooperation(echoes.map((tape, i) => (i === slot - 1 ? poses : tape))),
  }))
  return { rows, metrics }
}
