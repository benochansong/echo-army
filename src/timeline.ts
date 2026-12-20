import { DURATION, START, onPad, type Recording, type Pose, type Point } from './rules'

export type Span = { start: number; end: number }
export type Outcome = {
  round: number
  tick: number
  actor: number
  part?: number
  channel?: number
  wall?: import('./walls').ContactPoint
  direction?: import('./sync').Direction
  result:
    | 'outside'
    | 'readyHit'
    | 'syncHit'
    | 'contribution'
    | 'wall'
    | 'armor'
    | 'weak'
    | 'miss'
    | 'shield'
    | 'hit'
    | 'kill'
    | 'spent'
  damage: number
}
export type Summary = { moving: Span[]; pads: Span[][]; shots: number[]; bursts: number[] }
export type Track = {
  id: number
  poses: Recording
  actions: Summary
  actual: Outcome[]
}
const cache = new WeakMap<Recording, Summary>()
function blank(): Summary {
  return { moving: [], pads: [[], []], shots: [], bursts: [] }
}
export function extend(spans: Span[], tick: number) {
  const last = spans.at(-1)
  if (last?.end === tick) last.end++
  else spans.push({ start: tick, end: tick + 1 })
}

function append(row: Summary, p: Pose, prev: Point, tick: number) {
  if (p.x !== prev.x || p.z !== prev.z) extend(row.moving, tick)
  row.pads.forEach((list, i) => {
    if (onPad(p, i)) extend(list, tick)
  })
  if (p.fired) {
    if (tick - (row.shots.at(-1) ?? -Infinity) > 12) row.bursts.push(tick)
    row.shots.push(tick)
  }
}
export function summarize(poses: Recording) {
  const found = cache.get(poses)
  if (found) return found
  const summary = blank()
  poses.forEach((p, i) => append(summary, p, poses[i - 1] ?? START, i))
  if (Object.isFrozen(poses)) cache.set(poses, summary)
  return summary
}
export class Timeline {
  readonly rows: Track[]
  readonly exposed: Span[] = []
  private schedule: { tick: number; id: number }[] = []
  constructor(
    current: Recording = [],
    echoes: readonly Recording[] = [],
    ids = echoes.map((_, i) => i + 1),
  ) {
    this.rows = [
      { id: 0, poses: current, actions: blank(), actual: [] },
      ...echoes.map((poses, i) => ({ id: ids[i], poses, actions: summarize(poses), actual: [] })),
    ]
    this.schedule = this.rows
      .slice(1)
      .flatMap((r) => r.actions.bursts.map((tick) => ({ tick, id: r.id })))
      .sort((a, b) => a.tick - b.tick || a.id - b.id)
  }
  record(tick: number, open: boolean) {
    const { poses, actions } = this.rows[0]
    append(actions, poses[tick], poses[tick - 1] ?? START, tick)
    if (open) extend(this.exposed, tick)
  }
  seal(endReason: 'TIMEOUT' | 'DEATH' = 'TIMEOUT') {
    const row = this.rows[0]
    Object.defineProperties(row.poses, {
      endReason: { value: endReason },
      lastActionTick: { value: row.poses.length - 1 },
    })
    cache.set(Object.freeze(row.poses), row.actions)
    return row.poses
  }
  nextBurst(tick: number, deaths: readonly (number | undefined)[] = []) {
    return this.schedule.find((b) => b.tick >= tick && deaths[b.id] === undefined)
  }
}
export function stats(row: Track) {
  const hits = row.actual.filter((o) => o.damage > 0)
  return {
    fired: row.actual.length,
    hits: hits.length,
    damage: hits.reduce((a, b) => a + b.damage, 0),
    first: hits[0]?.tick,
    kill: hits.find((h) => h.result === 'kill')?.tick,
  }
}
export function inspect(row: Track, tick: number) {
  const pose = row.poses[tick]
  if (!pose) return null
  return {
    moving: row.actions.moving.some((range) => range.start <= tick && tick < range.end),
    pose,
    pad: onPad(pose, 0) ? 'A' : onPad(pose, 1) ? 'B' : '—',
    result: pose.fired
      ? (row.actual.find((s) => s.tick === tick)?.result ?? ('pending' as const))
      : null,
  }
}
export function clampTick(tick: number, limit = DURATION - 1) {
  return Math.max(0, Math.min(Math.floor(tick), limit, DURATION - 1))
}
