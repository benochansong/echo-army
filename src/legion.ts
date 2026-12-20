import { HZ, DURATION, START, type Pose, type Input, type Recording, type Signal } from './rules'
import { intersect } from './sentinel'
import { freeze, type Film } from './archive'
export const rules = {
  centers: [-16, -8, 0, 8, 16],
  towerZ: -6,
  radius: 3.2,
  core: { x: 0, z: -11 },
  coreRadius: 2.5,
  windows: [
    [120, 300],
    [420, 600],
  ],
  locks: [96, 276, 456, 636, 816],
  lead: 48,
  beam: 1.2,
  armor: 80,
  damage: 10,
  hp: 100,
  impact: 25,
  speed: 5,
  cooldown: 12,
  width: 24,
  depth: 14,
} as const
const R = rules
export const letters = 'ABCDE'
export type Size = 30 | 50
export const indexFor = (size: Size) => (size === 30 ? 6 : 7)
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('')
export const armor = (size: Size) => (size / 5) * R.armor
export const towers = R.centers.map((x) => ({ x, z: R.towerZ }))
export const windowAt = (t: number) => R.windows.findIndex(([a, b]) => t >= a && t < b)
export const final = R.windows[1][1]
export type Source = { id: string; poses: Recording }
export function source(poses: Recording): Source {
  return freeze({ id: uid(), poses: poses.slice() })
}
export function slots(size: Size) {
  const count = size / 5,
    cols = count / 2
  return Array.from({ length: size }, (_, i) => {
    const g = Math.floor(i / count),
      n = i % count
    return {
      id: letters[g] + String(n + 1).padStart(2, '0'),
      g,
      x: R.centers[g] + ((n % cols) - (cols - 1) / 2) * 1.2,
      z: n < cols ? -0.7 : 0.7,
    }
  })
}
type Slot = ReturnType<typeof slots>[number]
export type Formation = {
  version: 1
  size: Size
  sources: Source[]
  defaults: string[]
  overrides: Record<string, string>
  slots: Slot[]
}
export function form(size: Size, s: Source): Formation {
  return freeze({
    version: 1 as const,
    size,
    sources: [s],
    defaults: Array(5).fill(s.id),
    overrides: {},
    slots: slots(size),
  })
}
export const assignment = (f: Formation, s: Slot) => f.overrides[s.id] ?? f.defaults[s.g]
export function assign(f: Formation, target: string, s?: Source): Formation {
  const defaults = f.defaults.slice(),
    overrides = { ...f.overrides },
    sources = f.sources.slice()
  if (s && !sources.some((x) => x.id === s.id)) sources.push(s)
  if (target === '*' && s)
    return freeze({ ...f, sources, defaults: defaults.fill(s.id), overrides: {} })
  if (target.length === 1 && s) defaults[letters.indexOf(target)] = s.id
  else if (s) overrides[target] = s.id
  else delete overrides[target]
  return freeze({ ...f, sources, defaults, overrides })
}
export function roster(f: Formation) {
  const map = new Map(f.sources.map((s) => [s.id, s.poses]))
  return f.slots.map((s) => map.get(assignment(f, s))!)
}
// Resolve source indices once. Sharing never changes the stable per-slot damage order.
export class Samples {
  private indices: number[]
  private sources: Recording[]
  private poses: Pose[] = []
  private last = -1
  constructor(paths: Recording[]) {
    this.sources = [...new Set(paths)]
    this.indices = paths.map((r) => this.sources.indexOf(r))
  }
  read(t: number) {
    if (this.last !== t) {
      for (let i = 0; i < this.sources.length; i++) this.poses[i] = this.sources[i][t]
      this.last = t
    }
    return this
  }
  at(i: number) {
    return this.poses[this.indices[i]]
  }
}
export function deployed(f: Formation) {
  const ids = new Set(f.slots.map((s) => assignment(f, s)))
  return freeze({
    ...f,
    sources: f.sources.filter((s) => ids.has(s.id)),
    defaults: f.defaults.map((id, g) =>
      ids.has(id) ? id : assignment(f, f.slots[(g * f.size) / 5]),
    ),
  })
}
export const commander = { ...START, z: 12 }
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export class Soldier {
  p: Pose
  next = 0
  constructor(readonly drill = false) {
    this.p = drill ? START : commander
  }
  step(t: number, input: Input) {
    const d = R.speed / HZ / (Math.hypot(input.x, input.z) || 1),
      edge = this.drill ? 0.5 : 22
    const x = clamp(this.p.x + d * input.x, -edge, edge),
      z = clamp(this.p.z + d * input.z, 0, this.drill ? 10 : 13)
    const dx = input.aim ? input.aim.x - x : 0,
      dz = input.aim ? input.aim.z - z : 0,
      len = Math.hypot(dx, dz)
    const fired = (this.drill || t >= final) && input.fire && t >= this.next
    if (fired) this.next = t + R.cooldown
    return (this.p = {
      x,
      z,
      dx: len ? dx / len : this.p.dx,
      dz: len ? dz / len : this.p.dz,
      fired,
    })
  }
}
export function position(p: Pose, s: Slot): Pose {
  return { ...p, x: p.x + s.x, z: p.z + s.z }
}
export function trace(p: Pose, reactor = false) {
  let target = -1,
    d = Math.min(
      p.dx ? (Math.sign(p.dx) * R.width - p.x) / p.dx : Infinity,
      p.dz ? (Math.sign(p.dz) * R.depth - p.z) / p.dz : Infinity,
    )
  for (let i = 0; i < (reactor ? 1 : 5); i++) {
    const dist = intersect(p, reactor ? R.core : towers[i], reactor ? R.coreRadius : R.radius)
    if (dist !== null && dist < d) {
      d = dist
      target = reactor ? 5 : i
    }
  }
  return { target, d }
}
export function forecast(f: Formation) {
  const paths = roster(f)
  const totals = R.centers.map(() => [0, 0])
  const hits = f.slots.map((s, i) =>
    R.windows.map(([a, b], j) => {
      let n = 0
      for (let t = a; t < b; t++) {
        const p = paths[i][t]
        if (p.fired && trace(position(p, s)).target === s.g) n++
      }
      totals[s.g][j] += n
      return n
    }),
  )
  return { hits, totals }
}
export type Outcome = 'hit' | 'spent' | 'closed' | 'channel' | 'wall' | 'miss' | 'shield'
export type Event = Signal & { tick: number; key: string; result?: Outcome; target?: number }
export type State = {
  p: Pose
  hp: number
  core: number
  towers: number[]
  warning?: { x: number; at: number }
  laser?: number
  events: Event[]
}
const stats = () => ({ shots: 0, hits: 0, damage: 0 })
export class Sortie {
  readonly id = uid()
  readonly plan: Formation
  readonly paths: Recording[]
  private samples: Samples
  readonly pilot = new Soldier()
  readonly frames: State[] = []
  readonly markers: Event[] = []
  readonly groups = R.centers.map(() => [stats(), stats()])
  readonly breaks = [-1, -1]
  tick = 0
  hp: number = R.hp
  core: number = R.hp
  towers: number[]
  warning?: State['warning']
  selected = -1
  end?: 'VICTORY' | 'DEATH' | 'TIMEOUT' | 'ARMOR'
  constructor(plan: Formation) {
    this.plan = deployed(plan)
    this.paths = roster(this.plan)
    this.samples = new Samples(this.paths)
    this.towers = Array(5).fill(armor(plan.size))
  }
  step(input: Input) {
    if (this.end) return
    const t = this.tick,
      w = windowAt(t),
      events: Event[] = []
    const emit = (s: Signal, marker = false, result?: Outcome, target?: number) => {
      const e = { ...s, tick: t, key: t + '/' + events.length, result, target }
      events.push(e)
      if (marker) this.markers.push(e)
    }
    if (t === R.windows[0][1] || t === final) {
      if (this.towers.some(Boolean)) this.end = 'ARMOR'
      else if (t === final) emit({ type: 'unlock' }, true)
      else {
        this.towers.fill(armor(this.plan.size))
        emit({ type: 'rearmed' }, true)
      }
    }
    const p = this.end ? { ...this.pilot.p, fired: false } : this.pilot.step(t, input)
    let laser: number | undefined
    if (!this.end) {
      if (t < final && input.fire) this.selected = trace(p).target
      if (R.locks.some((n) => t === n)) {
        this.warning = { x: p.x, at: t + R.lead }
        emit({ type: 'warning' })
      }
      const fire = (origin: Pose, actor: number, g: number) => {
        const { target, d } = trace(origin, t >= final)
        let result: Outcome =
          target < 0
            ? origin.dz >= 0 || Math.abs(origin.x + origin.dx * d) >= R.width - 0.00001
              ? 'wall'
              : 'miss'
            : target === 5
              ? actor
                ? 'shield'
                : 'hit'
              : target !== g
                ? 'channel'
                : w < 0
                  ? 'closed'
                  : this.towers[g]
                    ? 'hit'
                    : 'spent'
        const report = actor && w >= 0 ? this.groups[g][w] : undefined
        if (report) {
          report.shots++
          if (target === g) report.hits++
        }
        const damage = result === 'hit' ? Math.min(R.damage, actor ? this.towers[g] : this.core) : 0
        if (damage) {
          if (actor) {
            this.towers[g] -= damage
            report!.damage += damage
          } else this.core -= damage
        }
        emit(
          {
            type: 'shot',
            shot: {
              actor,
              personal: !actor,
              origin,
              distance: d,
              damage,
              point: { x: origin.x + origin.dx * d, z: origin.z + origin.dz * d },
              hit: damage
                ? 'core'
                : result === 'wall'
                  ? 'wall'
                  : result === 'miss'
                    ? 'miss'
                    : 'shield',
            },
          },
          false,
          result,
          target,
        )
        if (actor && damage && !this.towers[g]) {
          emit({ type: 'break', actor, part: g }, true)
          if (!this.towers.some(Boolean)) this.breaks[w] = t
        }
      }
      if (p.fired) fire(p, 0, -1)
      this.samples.read(t)
      for (let i = 0; i < this.paths.length; i++) {
        const raw = this.samples.at(i),
          s = this.plan.slots[i]
        if (raw.fired) fire(position(raw, s), i + 1, s.g)
      }
      if (!this.core) {
        this.end = 'VICTORY'
        this.warning = undefined
      } else if (this.warning?.at === t) {
        laser = this.warning.x
        this.warning = undefined
        emit({ type: 'laser' })
        if (Math.abs(p.x - laser) <= R.beam + 1e-9) {
          const before = this.hp
          this.hp -= R.impact
          emit({
            type: 'impact',
            event: {
              tick: t,
              round: 1,
              attackId: t,
              targetId: 0,
              before,
              after: this.hp,
              damage: R.impact,
            },
          })
          if (!this.hp) this.end = 'DEATH'
        }
      }
      if (!this.end && t === DURATION - 1) this.end = 'TIMEOUT'
    }
    if (this.end) emit({ type: this.end === 'VICTORY' ? 'won' : 'lost' }, true)
    this.frames.push({
      p,
      hp: this.hp,
      core: this.core,
      towers: this.towers.slice(),
      warning: this.warning,
      laser,
      events,
    })
    this.tick++
  }
  film() {
    if (!this.end) throw Error('unfinished')
    return freeze({
      missionId: 'legion' as const,
      schemaVersion: 1,
      attemptId: this.id,
      roundId: 1,
      lastTick: this.tick - 1,
      duration: this.end === 'TIMEOUT' ? DURATION : this.tick - 1,
      endReason: this.end,
      tickRate: HZ,
      frames: this.frames,
      markers: this.markers,
      plan: this.plan,
      groups: this.groups,
      breaks: this.breaks,
    })
  }
}
export type BattleFilm = ReturnType<Sortie['film']>
export type Movie = Film | BattleFilm
export class Clock {
  private fraction = 0
  constructor(private last: number) {}
  resume(now: number) {
    this.last = now
  }
  advance(now: number, step: () => boolean) {
    this.fraction += Math.max(0, now - this.last) * HZ
    this.last = Math.max(now, this.last)
    while (this.fraction >= 1000 - 1e-7) {
      this.fraction -= 1000
      if (!step()) break
    }
  }
}
