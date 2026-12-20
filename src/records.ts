import { slots, indexFor, type Movie, type Formation, type Size } from './legion'
import { freeze } from './archive'
import type { Mission, Recording, Mode, Pose } from './simulation'
import type { Lang } from './text'
export const modes: Mode[] = [false, true, 'dead', 'sync', 'relay', 'chronos']
export const names = [
  'TWIN LOCK',
  'CROSS FIRE',
  'DEAD ANGLE',
  'SYNC STRIKE',
  'RELAY',
  'CHRONOS',
  'LEGION 30',
  'LEGION 50',
]
export type Preferences = {
  lang: Lang
  muted: boolean
  volume: number
  auto?: boolean
  quality: number
  reduced: boolean
  shake: boolean
  selected: number
}
type Tape = { slot: number; poses: Recording; end: 'TIMEOUT' | 'DEATH' }
type Entry = { id: string; mode: number; date: number; round: number; refs: number[] }
export type Checkpoint = Entry & { revision: number; tapes: Tape[]; backup?: Tape }
export type Result = Omit<Entry, 'refs'> & { won: boolean; ticks: number; impacts?: number }
export type Listing = Result & { favorite: boolean; refs: number[]; bytes: number; version: number }
export type Catalog = {
  format: number
  rules: number
  token: string
  formations?: Formation[]
  legion?: Size
  settings?: Preferences
  checkpoints: Checkpoint[]
  history: Result[]
  index: Listing[]
}
export type Backup = { app: string; catalog: Catalog; films: Movie[]; include: boolean }
export const limit = 64 * 1024 * 1024
export const blank = (): Catalog => ({
  format: 1,
  rules: 1,
  token: '',
  checkpoints: [],
  history: [],
  index: [],
})
export const key = (id: string, round: number) => id + '/' + round
export const refs = (c: Catalog) =>
  new Set([...c.index, ...c.checkpoints].flatMap((e) => e.refs.map((n) => key(e.id, n))))
export function progress(c: Catalog, mode: number) {
  const entries = c.history.filter((e) => e.mode === mode),
    wins = entries.filter((e) => e.won)
  let best: Result | undefined
  for (const e of wins)
    if (
      !best ||
      (mode >= 6
        ? e.ticks < best.ticks || (e.ticks === best.ticks && e.impacts! < best.impacts!)
        : e.round < best.round || (e.round === best.round && e.ticks < best.ticks))
    )
      best = e
  return {
    best,
    wins: wins.length,
    losses: entries.length - wins.length,
    recent: Math.max(
      0,
      ...entries.map((e) => e.date),
      ...c.checkpoints.filter((e) => e.mode === mode).map((e) => e.date),
    ),
  }
}
export function checkpoint(m: Mission): Checkpoint {
  const tape = (poses: Recording, slot: number): Tape => ({
    slot,
    poses,
    end: poses.endReason ?? 'TIMEOUT',
  })
  return {
    id: m.archive.run,
    mode: modes.indexOf(m.mode),
    revision: 1,
    round: m.recordings.length + 1,
    date: Date.now(),
    refs: [],
    tapes: m.recordings.map((r, i) => tape(r, i + 1)),
    backup: m.undoTape && tape(m.undoTape.poses, m.undoTape.slot),
  }
}
export function resumeData(cp: Checkpoint, rounds: readonly Movie[]) {
  function restore(t: Tape): Recording {
    const poses = t.poses.slice()
    Object.defineProperties(poses, {
      endReason: { value: t.end },
      lastActionTick: { value: poses.length - 1 },
    })
    return freeze(poses)
  }
  if (rounds.some((r) => r.missionId === 'legion')) throw Error('corrupt')
  return {
    run: cp.id,
    rounds: rounds.filter((r) => r.missionId !== 'legion'),
    tapes: cp.tapes.map(restore),
    backup: cp.backup && { slot: cp.backup.slot, poses: restore(cp.backup) },
  }
}
export function check(ok: unknown, code = 'corrupt'): asserts ok {
  if (!ok) throw new Error(code)
}
const int = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
const unique = (items: unknown[]) => new Set(items).size === items.length
function pose(p: Pose) {
  check(
    p &&
      [p.x, p.z, p.dx, p.dz].every(Number.isFinite) &&
      Math.max(Math.abs(p.x), Math.abs(p.z)) <= 12 &&
      Math.abs(Math.hypot(p.dx, p.dz) - 1) < 1e-6 &&
      typeof p.fired === 'boolean',
  )
}
function base(e: Entry | Result) {
  check(
    typeof e.id === 'string' &&
      /^[0-9a-f]{32}$/.test(e.id) &&
      int(e.mode, 0, 7) &&
      int(e.round, 1, 6) &&
      int(e.date, 0, 8640000000000000),
  )
}
export function validateCheckpoint(cp: Checkpoint) {
  base(cp)
  check(cp.mode < 6)
  check(
    int(cp.revision, 1, Number.MAX_SAFE_INTEGER) &&
      Array.isArray(cp.tapes) &&
      cp.tapes.length === cp.round - 1,
  )
  check(
    Array.isArray(cp.refs) &&
      unique(cp.refs) &&
      Array.from(cp.refs).every((n, i) => int(n, 1, cp.round - 1) && (!i || n > cp.refs[i - 1])),
  )
  function tape(t: Tape) {
    check(
      int(t.slot, 1, cp.round - 1) &&
        Array.isArray(t.poses) &&
        int(t.poses.length, 1, 900) &&
        (t.end === 'DEATH' || (t.end === 'TIMEOUT' && t.poses.length === 900)),
    )
    let shot = -12
    for (let i = 0; i < t.poses.length; i++) {
      const p = t.poses[i],
        prev = t.poses[i - 1] ?? { x: 0, z: 8 }
      pose(p)
      check(Math.hypot(p.x - prev.x, p.z - prev.z) < 0.08334)
      if (p.fired) {
        check(i - shot >= 12 && cp.mode !== 4)
        shot = i
      }
    }
  }
  check(Array.from(cp.tapes).every(Boolean))
  cp.tapes.forEach((t, i) => {
    check(t.slot === i + 1)
    tape(t)
  })
  if (cp.backup) tape(cp.backup)
}
// Recover valid entries for read-only access without rewriting the damaged catalog.
export function recover(c: Catalog) {
  const clean = blank()
  function accept(candidate: Catalog) {
    try {
      validateCatalog(candidate)
      Object.assign(clean, candidate)
    } catch {
      /* skip this entry */
    }
  }
  accept({ ...clean, settings: c.settings })
  for (const field of ['history', 'index', 'checkpoints'] as const) {
    if (Array.isArray(c[field]))
      for (const item of c[field]) accept({ ...clean, [field]: [...clean[field], item] })
  }
  return clean
}
export function validateFormation(f: Formation) {
  check(
    f.version === 1 &&
      [30, 50].includes(f.size) &&
      Array.isArray(f.sources) &&
      f.sources.length > 0 &&
      Array.isArray(f.defaults) &&
      f.defaults.length === 5 &&
      Array.isArray(f.slots) &&
      f.slots.length === f.size,
  )
  const ids = new Set<string>()
  for (const s of f.sources) {
    check(
      typeof s.id === 'string' &&
        /^[a-f0-9]{32}$/.test(s.id) &&
        !ids.has(s.id) &&
        Array.isArray(s.poses) &&
        s.poses.length === 900,
    )
    ids.add(s.id)
    let prev = { x: 0, z: 8 },
      last = -12
    for (const [i, p] of s.poses.entries()) {
      pose(p)
      check(
        Math.abs(p.x) <= 0.5 &&
          p.z >= 0 &&
          p.z <= 10 &&
          Math.hypot(prev.x - p.x, prev.z - p.z) <= 5 / 60 + 1e-8,
      )
      if (p.fired) {
        check(i - last >= 12)
        last = i
      }
      prev = p
    }
  }
  for (const id of f.defaults) check(ids.has(id))
  for (const [i, s] of slots(f.size).entries()) {
    const a = f.slots[i]
    check(a.id === s.id && a.g === s.g && a.x === s.x && a.z === s.z)
  }
  check(f.overrides && typeof f.overrides === 'object' && !Array.isArray(f.overrides))
  for (const [k, v] of Object.entries(f.overrides))
    check(f.slots.some((s) => s.id === k) && ids.has(v))
}
export function validateCatalog(c: Catalog) {
  check(c.format === 1 && c.rules === 1, 'version')
  check(typeof c.token === 'string')
  if (c.legion !== undefined) check([30, 50].includes(c.legion))
  if (c.formations !== undefined) {
    check(Array.isArray(c.formations) && unique(c.formations.map((f) => f.size)))
    for (const f of c.formations) validateFormation(f)
  }
  const s = c.settings
  if (s)
    check(
      ['ko', 'en'].includes(s.lang) &&
        (s.auto === undefined || typeof s.auto === 'boolean') &&
        [s.shake, s.reduced, s.muted].every((v) => typeof v === 'boolean') &&
        Number.isFinite(s.volume) &&
        s.volume >= 0 &&
        s.volume <= 1 &&
        int(s.quality, 0, 2) &&
        int(s.selected, 0, 5),
    )
  check(
    [c.history, c.index, c.checkpoints].every(Array.isArray) &&
      unique(c.checkpoints.map((e) => e.mode)) &&
      unique([...c.history, ...c.checkpoints].map((e) => e.id)) &&
      unique(c.index.map((e) => e.id)),
  )
  c.checkpoints.forEach(validateCheckpoint)
  const history = new Map(c.history.map((e) => [e.id, e]))
  for (const e of c.history) {
    base(e)
    check(
      typeof e.won === 'boolean' &&
        (e.mode >= 6 ? e.round === 1 && int(e.impacts!, 0, 4) : e.won || e.round === 6) &&
        int(e.ticks, 0, e.won ? 899 : 900),
    )
  }
  for (const e of c.index) {
    base(e)
    const h = history.get(e.id)
    check(
      h &&
        e.mode === h.mode &&
        e.round === h.round &&
        e.ticks === h.ticks &&
        e.won === h.won &&
        typeof e.favorite === 'boolean' &&
        e.version === 1 &&
        int(e.bytes, 0, Number.MAX_SAFE_INTEGER) &&
        Array.isArray(e.refs) &&
        unique(e.refs) &&
        Array.from(e.refs).every((n, i) => int(n, 1, e.round) && (!i || n > e.refs[i - 1])),
    )
  }
}
export function validateFilm(f: Movie, id: string, round: number, mode: number) {
  if (f.missionId === 'legion') {
    validateFormation(f.plan)
    check(
      round === 1 &&
        f.roundId === 1 &&
        f.attemptId === id &&
        indexFor(f.plan.size) === mode &&
        f.schemaVersion === 1 &&
        f.tickRate === 60 &&
        int(f.lastTick, 0, 899) &&
        f.duration === (f.endReason === 'TIMEOUT' ? 900 : f.lastTick) &&
        ['ARMOR', 'TIMEOUT', 'VICTORY', 'DEATH'].includes(f.endReason),
    )
    check(
      Array.isArray(f.frames) &&
        f.frames.length === f.lastTick + 1 &&
        Array.isArray(f.markers) &&
        f.breaks.length === 2,
    )
    for (const [t, a] of f.frames.entries()) {
      const p = a.p
      check(
        [p.x, p.z, p.dx, p.dz].every(Number.isFinite) &&
          Math.abs(p.x) <= 22 &&
          p.z >= 0 &&
          p.z <= 13 &&
          typeof p.fired === 'boolean' &&
          Math.abs(Math.hypot(p.dx, p.dz) - 1) < 1e-6,
      )
      check(
        int(a.hp, 0, 100) &&
          int(a.core, 0, 100) &&
          Array.isArray(a.towers) &&
          a.towers.length === 5 &&
          Array.from(a.towers).every((n) => int(n, 0, f.plan.size * 16)) &&
          Array.isArray(a.events),
      )
      if (a.warning) check(Number.isFinite(a.warning.x) && int(a.warning.at, t, 899))
      const shots = new Set<number>()
      for (const [i, e] of a.events.entries()) {
        check(e.tick === t && e.key === t + '/' + i && typeof e.type === 'string')
        if (e.type === 'shot') {
          const h = e.shot
          check(
            int(h.actor, 0, f.plan.size) &&
              !shots.has(h.actor) &&
              [h.origin.x, h.origin.z, h.point?.x, h.point?.z, h.distance].every(Number.isFinite),
          )
          shots.add(h.actor)
        }
      }
    }
    for (const e of f.markers)
      check(
        int(e.tick, 0, f.lastTick) &&
          f.frames[e.tick].events.some((a) => a.type === e.type && a.key === e.key),
      )
    return
  }
  check(mode < 6)
  check(
    f &&
      f.schemaVersion === 1 &&
      f.tickRate === 60 &&
      f.attemptId === id &&
      f.roundId === round &&
      f.missionId === modes[mode],
  )
  check(
    int(f.lastTick, 0, 899) &&
      ['DEATH', 'TIMEOUT', 'VICTORY'].includes(f.endReason) &&
      f.duration === (f.endReason === 'TIMEOUT' ? 900 : f.lastTick) &&
      (f.duration !== 900 || f.lastTick === 899),
  )
  check(
    Array.isArray(f.start) &&
      f.start.length === round &&
      Array.isArray(f.frames) &&
      f.frames.length === f.lastTick + 1 &&
      Array.isArray(f.walls) &&
      Array.isArray(f.markers) &&
      Array.isArray(f.events),
  )
  for (const p of f.start) pose(p)
  for (const w of f.walls) check([w.x0, w.x1, w.z0, w.z1].every(Number.isFinite))
  check(Array.isArray(f.summary.soldiers) && f.summary.soldiers.length === round)
  for (const [i, s] of f.summary.soldiers.entries()) {
    check(s.id === i && Array.isArray(s.actual))
    let last = -12
    for (const shot of s.actual) {
      check(
        shot.actor === i &&
          int(shot.tick, 0, f.lastTick) &&
          shot.tick - last >= 12 &&
          f.frames[shot.tick].actors[i]?.fired,
      )
      last = shot.tick
    }
  }
  let cursor = 0
  for (const [tick, a] of f.frames.entries()) {
    check(
      Array.isArray(a.actors) &&
        a.actors.length === round &&
        a.actors[0] &&
        Array.isArray(a.events) &&
        Array.isArray(a.lastShot) &&
        Array.isArray(a.lit) &&
        Array.isArray(a.occupants) &&
        a.occupants.length === 2,
    )
    a.actors.forEach(pose)
    check(
      !!a.boss === (mode === 5) &&
        !!a.strike === (mode === 3) &&
        !!a.relay === (mode === 4) &&
        !!a.drone === (mode === 1 || mode === 2),
    )
    check(
      int(a.hp, 0, 120) &&
        a.occupants.every((o) => Array.isArray(o) && o.every((id) => int(id, 0, round - 1))),
    )
    if (a.boss || a.drone)
      check(
        a.health?.length === 6 &&
          Array.isArray(a.deaths) &&
          Array.isArray(a.ended) &&
          Array.isArray(f.impacts),
      )
    if (a.relay)
      for (const v of Object.values(a.relay.blocks)) {
        pose(v.pose)
        check(int(v.id, 1, round - 1) && int(v.tick, 0, tick))
      }
    if (a.drone) check(int(a.drone.lastFire, -1, tick) && Number.isFinite(a.drone.fireAt))
    if (a.boss)
      check(Array.isArray(f.attacks) && Array.isArray(f.breaks) && Array.isArray(f.exposures))
    if (a.strike)
      check(
        Array.from(a.strike.gates).every((g) => typeof g.open === 'boolean' && int(g.left, 0, 900)),
      )
    if (mode === 5)
      check(
        a.boss &&
          a.boss.hp.length === 3 &&
          Array.isArray(a.boss.warnings) &&
          f.attacks &&
          f.breaks &&
          f.impacts,
      )
    if (mode === 1 || mode === 2)
      check(
        a.drone &&
          Number.isFinite(a.drone.angle) &&
          int(a.drone.target, -1, 5) &&
          Array.isArray(a.drone.threats) &&
          f.impacts,
      )
    if (mode === 4)
      check(
        a.relay &&
          a.relay.frame.charge.length === 3 &&
          a.relay.opened.length === 2 &&
          a.relay.blocks,
      )
    if (mode === 3) check(a.strike && a.strike.gates.length === 3 && Array.isArray(a.strike.recent))
    for (const [i, e] of a.events.entries()) {
      const copy = f.events[cursor++]
      check(
        typeof e.type === 'string' &&
          typeof e.key === 'string' &&
          e.tick === tick &&
          e.sequence === i &&
          e.round === round &&
          e.mode === f.missionId &&
          copy.tick === tick &&
          copy.sequence === i &&
          copy.type === e.type &&
          copy.key === e.key &&
          JSON.stringify(copy) === JSON.stringify(e),
      )
      if (e.type === 'shot') {
        pose(e.shot.origin)
        check(
          [e.shot.normal?.x, e.shot.normal?.z, e.shot.point?.x, e.shot.point?.z].every(
            Number.isFinite,
          ),
        )
        check(
          int(e.shot.actor, 0, round - 1) &&
            Number.isFinite(e.shot.distance) &&
            a.actors[e.shot.actor]?.fired,
        )
      }
    }
  }
  check(
    cursor === f.events.length &&
      Array.from(f.markers).every(
        (e) =>
          int(e.tick, 0, f.lastTick) &&
          typeof e.type === 'string' &&
          f.frames[e.tick].events.some((a) => a.key === e.key && a.type === e.type),
      ),
  )
}
export function encode(data: Backup) {
  // Sparse actor slots and optional array elements must not turn into active null actors.
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
  check(blob.size <= limit, 'size')
  return blob
}
export function decode(source: string) {
  check(new Blob([source]).size <= limit, 'size')
  const b: Backup = JSON.parse(source, (k, v) => {
    check(
      !['__proto__', 'constructor', 'prototype'].includes(k) &&
        !(typeof v === 'number' && !Number.isFinite(v)),
    )
    return v === null ? undefined : v
  })
  check(b.app === 'ECHO_ARMY' && Array.isArray(b.films) && typeof b.include === 'boolean')
  validateCatalog(b.catalog)
  const owners = new Map([...b.catalog.index, ...b.catalog.checkpoints].map((e) => [e.id, e]))
  const pending = refs(b.catalog)
  for (const f of b.films) {
    const entry = owners.get(f.attemptId)
    check(entry && pending.delete(key(entry.id, f.roundId)))
    validateFilm(f, entry.id, f.roundId, entry.mode)
    if ('won' in entry && entry.round === f.roundId)
      check(entry.ticks === f.duration && entry.won === (f.endReason === 'VICTORY'))
    else check(f.endReason !== 'VICTORY')
  }
  check(!pending.size)
  return b
}
export function merge(c: Catalog, b: Backup, settings: boolean, replace: boolean) {
  for (const f of b.catalog.formations ?? []) {
    const list = (c.formations ??= [])
    if (replace || !list.some((o) => o.size === f.size))
      c.formations = [...list.filter((o) => o.size !== f.size), f]
  }
  if (settings) c.legion = b.catalog.legion
  if (settings && b.catalog.settings) c.settings = b.catalog.settings
  for (const e of b.catalog.history) if (!c.history.some((h) => h.id === e.id)) c.history.push(e)
  const done = new Set(c.history.map((h) => h.id))
  c.checkpoints = c.checkpoints.filter((e) => !done.has(e.id))
  for (const e of b.catalog.index) if (!c.index.some((h) => h.id === e.id)) c.index.push(e)
  for (const e of b.catalog.checkpoints) {
    if (done.has(e.id)) continue
    const old = c.checkpoints.find((h) => h.mode === e.mode)
    if (old && !replace) continue
    c.checkpoints = c.checkpoints.filter((h) => h !== old)
    c.checkpoints.push({ ...e, revision: Math.max(e.revision, old?.revision ?? 0) + 1 })
  }
  validateCatalog(c)
}
