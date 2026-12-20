import { Archive } from './archive'
import { Journal, type Fact } from './feedback'
import { Chronos, chrono } from './chronos'
import { Relay, partitions, bodyRadius } from './relay'
import { directions, warning, Strike, shutters, traceSync, type Hit } from './sync'
import type { Mode } from './rules'
import { barriers, slide, type Wall } from './walls'
export * from './rules'
import {
  CORE,
  CORE_RADIUS,
  ARENA_HALF,
  DURATION,
  REWIND,
  HZ,
  MAX_ROUNDS,
  START,
  PADS,
  onPad,
  type Phase,
  type Recording,
  type Input,
  type Pose,
  type Signal,
} from './rules'
import { invalid } from './rewrite'
import { Timeline } from './timeline'

import { Sentinel, config, intersect, weak, traceShot } from './sentinel'
export function rayDistance(p: Pose) {
  return intersect(p, CORE, CORE_RADIUS)
}
function move(
  last: Pose,
  input: Input,
  fired: boolean,
  cross: boolean,
  walls: readonly Wall[],
  relay = false,
  boss = false,
): Pose {
  const center = cross || walls === shutters ? { x: 0, z: 0 } : CORE
  const radius = boss ? chrono.soldier : relay ? bodyRadius : cross ? config.soldier : 0.35
  const stride = 5 / HZ / (Math.hypot(input.x, input.z) || 1)
  const edge = ARENA_HALF - radius
  const bound = (v: number) => Math.max(-edge, Math.min(edge, v))
  let x = bound(last.x + input.x * stride)
  let z = bound(last.z + input.z * stride)
  if (boss) z = Math.max(chrono.soldier, z)
  const d = Math.hypot(x - center.x, z - center.z)
  const clearance = (cross ? config.radius : CORE_RADIUS) + radius
  if (!boss && !relay && d < clearance) {
    x = center.x + ((x - center.x) * clearance) / d
    z = center.z + ((z - center.z) * clearance) / d
  }
  if (walls.length) ({ x, z } = slide(walls, last, { x, z }, radius))
  const ax = input.aim ? input.aim.x - x : 0
  const az = input.aim ? input.aim.z - z : 0
  const len = Math.hypot(ax, az)
  return Object.freeze({
    x,
    z,
    dx: len > 1e-9 ? ax / len : last.dx,
    dz: len > 1e-9 ? az / len : last.dz,
    fired,
  })
}

export class Mission {
  readonly archive = new Archive()
  endReason?: 'DEATH' | 'TIMEOUT' | 'VICTORY'
  walls: readonly Wall[] = []
  boss?: Chronos
  get vitality() {
    return this.boss ?? this.drone
  }
  relay?: Relay
  strike?: Strike
  get displayTick() {
    return Math.max(0, this.tick - 1)
  }
  cross = false
  drone?: Sentinel
  phase: Phase = 'ready'
  paused = false
  round = 1
  tick = 0 // Number of completed gameplay ticks in this round
  rewindLeft = 0
  hp = 100
  damage = { player: 0, echoes: 0 }
  pads = [false, false]
  actors = [START]
  firstPad: number | null = null
  private tapes: Recording[] = []
  private current: Pose[] = []
  timeline = new Timeline()
  private backup?: { slot: number; poses: Recording }
  private slot = 0
  prepLeft = 0

  get practiceSlot() {
    return this.slot
  }
  get undoId() {
    return this.backup?.slot
  }
  canEdit(slot: number) {
    return (
      !this.slot &&
      this.paused &&
      this.phase === 'running' &&
      Number.isInteger(slot) &&
      slot >= 1 &&
      slot <= this.tapes.length
    )
  }
  practice(slot: number, now: number, emit?: (signal: Fact) => void) {
    if (!this.canEdit(slot)) return null
    const session = new Mission(emit)
    session.slot = slot
    if (this.boss) session.boss = new Chronos()
    if (this.relay) session.relay = new Relay()
    if (this.strike) session.strike = new Strike()
    session.cross = this.cross
    session.walls = this.walls
    session.tapes = this.tapes.filter((_, i) => i !== slot - 1)
    session.previousTime = now
    session.beginRound()
    session.phase = 'preparing'
    session.prepLeft = 3 * HZ
    return session
  }

  private replaceAndRestart(slot: number, poses: Recording, now: number) {
    this.tapes = this.tapes.map((tape, i) => (i === slot - 1 ? poses : tape))
    this.paused = false
    this.previousTime = now
    this.fraction = 0
    this.beginRound()
    this.save?.(this)
  }

  replace(slot: number, candidate: Recording, now: number) {
    if (!this.canEdit(slot) || invalid(candidate, this.cross, this.walls, !!this.boss)) return false
    const frozen =
      Object.isFrozen(candidate) && candidate.every((p) => Object.isFrozen(p))
        ? candidate
        : Object.freeze(candidate.map((p) => Object.freeze({ ...p })))
    this.backup = { slot, poses: this.tapes[slot - 1] }
    this.replaceAndRestart(slot, frozen, now)
    return true
  }

  undo(now: number) {
    if (!this.backup || !this.canEdit(this.backup.slot)) return false
    const { slot, poses } = this.backup
    this.backup = undefined
    this.replaceAndRestart(slot, poses, now)
    return true
  }
  private nextShot = 0
  private previousTime = 0
  private fraction = 0

  private journal = new Journal()
  constructor(
    private readonly deliver: (signal: Fact) => void = () => {},
    private readonly save?: (m: Mission) => void,
  ) {}
  get undoTape() {
    return this.backup
  }
  get mode(): Mode {
    return this.boss
      ? 'chronos'
      : this.relay
        ? 'relay'
        : this.strike
          ? 'sync'
          : this.walls.length
            ? 'dead'
            : this.cross
  }
  private emit = (s: Signal) => {
    const after = ['won', 'rewind', 'lost', 'complete', 'count'].includes(s.type)
    const fact = this.journal.stamp(
      s,
      this.mode,
      this.round,
      after ? this.tick - 1 : this.tick,
      this.slot,
      this.walls,
    )
    if (!this.slot) this.archive.emit(fact)
    this.deliver(fact)
  }

  // A win stops at the instant of the shot. Timeouts reach the 15 s boundary.
  get elapsedTicks() {
    return this.phase === 'won' || this.endReason === 'DEATH' ? this.tick - 1 : this.tick
  }
  get unlocked() {
    return this.pads[0] && this.pads[1]
  }
  get active() {
    return (
      !this.paused &&
      (this.phase === 'running' || this.phase === 'rewind' || this.phase === 'preparing')
    )
  }
  get recordings(): readonly Recording[] {
    return this.tapes
  }
  get recording(): Recording {
    return this.current
  }

  start(
    now = 0,
    mode: Mode = this.boss
      ? 'chronos'
      : this.relay
        ? 'relay'
        : this.strike
          ? 'sync'
          : this.walls.length
            ? 'dead'
            : this.cross,
    resume?: {
      run: string
      rounds: readonly import('./archive').Film[]
      tapes: Recording[]
      backup?: { slot: number; poses: Recording }
    },
  ) {
    this.archive.reset(resume?.run, resume?.rounds)
    this.boss = mode === 'chronos' ? new Chronos() : undefined
    this.strike = mode === 'sync' ? new Strike() : undefined
    this.relay = mode === 'relay' ? new Relay() : undefined
    this.cross = mode === true || mode === 'dead'
    this.walls = this.relay
      ? partitions
      : mode === 'dead'
        ? barriers
        : mode === 'sync'
          ? shutters
          : []
    this.slot = this.prepLeft = 0
    this.backup = resume?.backup
    this.tapes = resume?.tapes ?? []
    this.paused = false
    this.fraction = 0
    this.previousTime = now
    this.beginRound()
  }

  private beginRound() {
    this.phase = 'running'
    this.round = this.tapes.length + (this.slot ? 2 : 1)
    this.tick = this.rewindLeft = this.nextShot = 0
    if (this.relay) this.relay = new Relay()
    if (this.strike) this.strike = new Strike()
    this.endReason = undefined
    this.drone = this.cross ? new Sentinel(this.round, !!this.slot, this.walls) : undefined
    if (this.boss) this.boss = new Chronos(this.round, !!this.slot)
    this.hp = this.boss ? chrono.core : this.cross ? config.hp : 100
    this.damage = { player: 0, echoes: 0 }
    this.pads = [false, false]
    this.actors = [START, ...this.tapes.map(() => START)]
    this.current = []
    const ids = this.tapes.map((_, i) => i + 1 + (this.slot && i + 1 >= this.slot ? 1 : 0))
    this.timeline = new Timeline(this.current, this.tapes, ids)
    this.archive.begin()
    this.firstPad = null
    this.emit({ type: 'round' })
  }

  pause() {
    if (this.active) this.paused = true
  }

  resume(now: number) {
    if (!this.paused) return
    this.previousTime = now
    this.paused = false
  }

  // Accumulate in milliseconds × Hz. Preserve sub-tick time across pauses.
  advance(now: number, sample: () => Input) {
    if (!this.active || now < this.previousTime) return
    this.fraction += (now - this.previousTime) * HZ
    this.previousTime = now
    while (this.fraction >= 1000 - 1e-7 && this.active) {
      this.fraction -= 1000
      if (this.phase === 'preparing') {
        if (--this.prepLeft === 0) {
          this.phase = 'running'
          this.emit({ type: 'record' })
        }
      } else if (this.phase === 'rewind') {
        if (--this.rewindLeft === 0) this.beginRound()
      } else {
        this.step(sample())
      }
    }
  }

  private crossCombat(d: Sentinel) {
    const actors = this.actors.flatMap((p, i) => ({
      i,
      p,
      id: i ? this.timeline.rows[i].id : this.slot,
      ...(p.fired ? traceShot(p, this.walls) : { distance: null, wall: null }),
    }))
    d.track(this.tick, actors)
    this.timeline.record(this.tick, false)
    // Fixed attribution order matches Twin Lock: controlled soldier first, then ascending echo ID.
    actors.forEach(({ p, id, distance, i, wall }) => {
      if (!p.fired) return
      if (wall && i === 0 && d.firstWallTick < 0) d.firstWallTick = this.tick
      const hit = wall ? 'wall' : distance === null ? 'miss' : weak(d.angle, p) ? 'weak' : 'armor'
      if (hit === 'armor' && d.firstBlock < 0) d.firstBlock = this.tick
      const damage = !this.slot && hit === 'weak' ? Math.min(this.hp, 10) : 0
      this.hp -= damage
      this.damage[i === 0 ? 'player' : 'echoes'] += damage
      const result =
        hit !== 'weak' || this.slot ? hit : !damage ? 'spent' : this.hp ? 'weak' : 'kill'
      this.timeline.rows[i].actual.push({
        round: this.round,
        actor: id,
        wall: wall ?? undefined,
        tick: this.tick,
        result,
        damage,
      })
      this.emit({
        type: 'shot',
        shot: {
          actor: id,
          personal: !i,
          damage,
          wallId: wall?.id,
          center: { x: 0, z: 0 },
          origin: p,
          distance: wall?.distance ?? distance ?? 36,
          hit,
        },
      })
    })
    d.finish(this.tick, this.hp, actors, this.emit)
    for (const { id, i } of actors) {
      if (
        i &&
        d.health[id] > 0 &&
        this.tick + 1 === this.tapes[i - 1].length &&
        this.tick + 1 < DURATION
      )
        d.ended[id] = this.tick
      if (!d.health[id] || d.ended[id] !== undefined) delete d.threats[id]
    }
  }
  private volley(strike: Strike) {
    const tick = this.tick
    this.timeline.record(tick, false)
    const hits: Hit[] = []
    this.actors.forEach((p, i) => {
      if (!p.fired) return
      const row = this.timeline.rows[i]
      const actor = i ? row.id : this.slot
      const { dir, result, wall, distance } = traceSync(p, tick)
      if (dir && result === 'syncHit') hits.push({ dir, tick, actor, distance })
      row.actual.push({ actor, tick, direction: dir, round: this.round, result, wall, damage: 0 })
      this.emit({
        type: 'shot',
        shot: {
          actor,
          personal: !i,
          wallId: wall?.id,
          center: { x: 0, z: 0 },
          pitch: dir && result === 'syncHit' ? directions.indexOf(dir) : undefined,
          origin: p,
          distance,
          hit: wall ? 'wall' : result === 'miss' ? 'miss' : 'core',
        },
      })
    })
    strike.collect(tick, hits)
    if (strike.winner?.tick === tick) {
      for (const h of strike.winner.hits) {
        const row = this.timeline.rows.find((r) => (r.id || this.slot) === h.actor)!
        row.actual.find((o) => o.tick === h.tick)!.result = 'contribution'
      }
      this.emit({ type: 'chord' })
    }
  }
  step(input: Input) {
    if (this.paused || this.phase !== 'running') return

    const repairing = this.boss?.rebuilding
    this.boss?.begin(this.tick)
    if (repairing && !this.boss?.rebuilding) this.emit({ type: 'rearmed' })
    if (this.strike)
      directions.forEach((dir, index) => {
        if (warning(dir, this.tick) === HZ) this.emit({ type: 'cue', index })
      })
    const fired = !this.relay && input.fire && this.tick >= this.nextShot
    if (fired) this.nextShot = this.tick + 12
    const player = move(
      this.actors[0],
      input,
      fired,
      this.cross,
      this.relay?.walls ?? this.walls,
      !!this.relay,
      !!this.boss,
    )
    this.current.push(player)
    // Keep slot indices stable. Array iteration skips inactive slots.
    this.actors = new Array<Pose>(this.tapes.length + 1)
    this.actors[0] = player
    this.tapes.forEach((tape, i) => {
      const id = this.timeline.rows[i + 1].id
      if (this.relay) {
        const p = this.relay.restore(tape, id, this.tick)
        if (p) this.actors[i + 1] = p
      } else if (this.tick < tape.length && this.vitality?.health[id] !== 0)
        this.actors[i + 1] = tape[this.tick]
    })

    if (this.boss) {
      const boss = this.boss
      this.timeline.record(this.tick, false)
      const shots = boss.resolve(
        this.tick,
        this.actors.flatMap((p, i) => ({ p, id: i ? this.timeline.rows[i].id : this.slot })),
        this.emit,
      )
      for (const shot of shots) {
        const row = this.timeline.rows.find((r) => (r.id || this.slot) === shot.actor)!
        row.actual.push(shot)
        if (shot.part === 1) this.damage[row.id ? 'echoes' : 'player'] += shot.damage
      }
      this.hp = boss.hp[1]
      this.tapes.forEach((r, i) => {
        const id = this.timeline.rows[i + 1].id
        if (r.length < DURATION && r.length === this.tick + 1 && boss.health[id])
          boss.ended[id] = this.tick
      })
    } else if (this.relay) {
      this.timeline.record(this.tick, false)
      this.relay.update(
        this.actors.flatMap((p, i) => ({ p, id: i ? this.timeline.rows[i].id : this.slot })),
        this.slot,
        this.emit,
      )
    } else if (this.strike) this.volley(this.strike)
    else if (this.drone) this.crossCombat(this.drone)
    else {
      const wasOpen = this.unlocked
      const previous = this.pads
      this.pads = PADS.map((_, i) => this.actors.some((pose) => onPad(pose, i)))
      this.pads.forEach((v, index) => {
        if (v && !previous[index]) this.emit({ type: 'pad', index })
      })
      if (this.firstPad === null) {
        const held = this.pads.indexOf(true)
        if (held >= 0) this.firstPad = held
      }
      this.timeline.record(this.tick, this.unlocked)
      if (this.unlocked !== wasOpen) this.emit({ type: this.unlocked ? 'unlock' : 'lock' })

      this.actors.forEach((origin, actor) => {
        if (!origin.fired) return
        const distance = rayDistance(origin)
        const hit = distance === null ? 'miss' : this.unlocked ? 'core' : 'shield'
        const amount = !this.slot && hit === 'core' ? Math.min(this.hp, 10) : 0
        if (amount) {
          this.hp -= amount
          this.damage[actor === 0 ? 'player' : 'echoes'] += amount
        }
        if (!this.slot) {
          const result = hit !== 'core' ? hit : !amount ? 'spent' : this.hp ? 'hit' : 'kill'
          this.timeline.rows[actor].actual.push({
            round: this.round,
            tick: this.tick,
            actor,
            result,
            damage: amount,
          })
        }
        this.emit({
          type: 'shot',
          shot: {
            actor,
            personal: !actor,
            damage: amount,
            center: CORE,
            origin,
            distance: distance ?? 36,
            hit,
          },
        })
      })
    }
    this.vitality?.ended.forEach((at, index) => {
      if (at === this.tick) this.emit({ type: 'ended', index })
    })
    this.tick++
    if ((!this.slot && this.hp === 0) || ((this.strike?.winner || this.relay?.won) && !this.slot)) {
      this.backup = undefined
      this.endReason = 'VICTORY'
      this.phase = 'won'
      this.emit({ type: 'won' })
    } else if (this.vitality?.health[0] === 0 || this.tick === DURATION) {
      this.endReason = this.vitality?.health[0] === 0 ? 'DEATH' : 'TIMEOUT'
      this.backup = undefined
      if (this.slot) {
        this.timeline.seal()
        this.phase = 'compare'
        this.emit({ type: 'complete' })
      } else if (this.round === MAX_ROUNDS) {
        this.timeline.seal(this.endReason)
        this.phase = 'lost'
        this.emit({ type: 'lost' })
      } else {
        this.tapes.push(this.timeline.seal(this.endReason))
        this.phase = 'rewind'
        this.rewindLeft = REWIND
        this.emit({ type: 'rewind' })
      }
    } else if (this.tick >= DURATION - 3 * HZ && this.tick % HZ === 0) {
      this.emit({ type: 'count' })
    }
    if (!this.slot) {
      this.archive.capture(this)
      if (this.endReason) this.save?.(this)
    }
  }
}
