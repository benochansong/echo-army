import { intersect, Vitality } from './sentinel'
import { DURATION, type Point, type Pose, type Recording, type Signal } from './rules'
import { extend, type Span, type Outcome } from './timeline'
import { EPS } from './walls'

export const chrono = {
  arm: 40,
  core: 120,
  floor: 60,
  shot: 10,
  down: 180,
  exposure: 120,
  repair: 120,
  soldier: 0.4,
  pad: 1.25,
  impact: 25,
  slam: 1.8,
  wave: 1.5,
  parts: [
    {
      id: 'L',
      x: -6,
      z: -3,
      r: 1.35,
      height: 2.1,
      pad: { x: -6, z: 8 },
      lead: 48,
      times: [108, 408, 708],
    },
    {
      id: 'C',
      x: 0,
      z: -5,
      r: 1.5,
      height: 2.65,
      pad: { x: 0, z: 8 },
      lead: 60,
      times: [228, 468, 648, 828],
    },
    {
      id: 'R',
      x: 6,
      z: -3,
      r: 1.35,
      height: 2.1,
      pad: { x: 6, z: 8 },
      lead: 48,
      times: [132, 432, 732],
    },
  ],
}
const c = chrono
export const arms = [0, 2]
export const schedule = c.parts
  .flatMap((p, i) => p.times.map((tick) => ({ tick, i, start: tick - p.lead })))
  .sort((a, b) => a.tick - b.tick)
export const onBattery = (p: Point) =>
  c.parts.findIndex((a) => Math.hypot(p.x - a.pad.x, p.z - a.pad.z) <= c.pad + EPS)
export function danger(i: number, p: Point) {
  const { pad } = c.parts[i]
  return i === 1
    ? Math.abs(p.x) <= c.wave + EPS && p.z >= -EPS
    : Math.hypot(p.x - pad.x, p.z - pad.z) <= c.slam + EPS
}
export function traceBoss(p: Pose) {
  let part = -1,
    distance = Infinity
  c.parts.forEach((a, i) => {
    const d = intersect(p, a, a.r)
    if (d !== null && d < distance) {
      part = i
      distance = d
    }
  })
  return { part, channel: onBattery(p), distance: part < 0 ? 36 : distance }
}
type Actor = { id: number; p: Pose }
type Frame = { hp: number[]; stage: number; open: boolean; rebuilding: boolean; warnings: number[] }
export class Chronos extends Vitality {
  hp = [c.arm, c.core, c.arm]
  until = [0, 0, 0]
  openUntil = 0
  repairUntil = 0
  phaseTick?: number
  winTick?: number
  finalActor?: number
  history: Frame[] = []
  attacks: { tick: number; i: number; canceled: boolean; attackId: number }[] = []
  breaks: { actor: number; tick: number; part: number }[] = []
  exposures: Span[] = []
  repairs: Span[] = []
  disabled: Span[][] = [[], [], []]
  shots: Outcome[] = []
  lockedShot = false
  constructor(round = 1, practice = false) {
    super(round, practice, c.impact)
  }
  get stage() {
    return this.phaseTick === undefined ? 1 : 2
  }
  get open() {
    return this.openUntil > 0
  }
  get rebuilding() {
    return this.repairUntil > 0
  }
  begin(t: number) {
    if (this.winTick !== undefined) return
    if ((this.open && t >= this.openUntil) || (this.rebuilding && t >= this.repairUntil)) {
      this.openUntil = this.repairUntil = 0
      for (const i of arms) this.hp[i] = c.arm
    }
    for (const i of arms)
      if (this.until[i] && t >= this.until[i]) {
        this.until[i] = 0
        this.hp[i] = c.arm
      }
  }
  private canAttack(i: number, t: number) {
    if (this.winTick !== undefined || this.phaseTick === t || this.repairUntil > t) return false
    return i === 1 || Math.max(this.openUntil, this.until[i]) <= t
  }
  resolve(t: number, actors: Actor[], emit: (s: Signal) => void = () => {}) {
    if (this.history[t]) return []
    const active = actors
      .filter((a) => this.health[a.id] && this.ended[a.id] === undefined)
      .sort((a, b) => a.id - b.id)
    const bullets = active.filter((a) => a.p.fired).map(({ id, p }) => ({ id, p, ...traceBoss(p) }))
    const outcomes: Outcome[] = []
    const record = (b: (typeof bullets)[number], damage: number) => {
      const { id, part, channel, distance, p } = b
      const result =
        part < 0 ? 'miss' : !damage ? 'shield' : part === 1 && !this.hp[1] ? 'kill' : 'hit'
      outcomes.push({ round: this.round, tick: t, actor: id, damage, result, part, channel })
      emit({
        type: 'shot',
        shot: {
          actor: id,
          part,
          damage,
          center: c.parts[part],
          personal: false,
          origin: p,
          distance,
          hit: damage ? 'core' : part < 0 ? 'miss' : 'shield',
        },
      })
    }
    for (const b of bullets) {
      const i = b.part
      if (i === 1) continue
      let amount = 0
      if (
        i >= 0 &&
        b.channel === i &&
        !this.rebuilding &&
        !this.open &&
        this.winTick === undefined
      ) {
        amount = Math.min(this.hp[i], c.shot)
        this.hp[i] -= amount
        if (amount && !this.hp[i]) {
          this.until[i] = t + c.down
          emit({ type: 'break', part: i, actor: b.id })
          this.breaks.push({ tick: t, part: i, actor: b.id })
        }
      }
      record(b, amount)
    }
    if (
      !this.open &&
      !this.rebuilding &&
      this.winTick === undefined &&
      arms.every((i) => !this.hp[i])
    ) {
      this.until.fill(0)
      this.openUntil = t + c.exposure
      emit({ type: 'unlock' })
    }
    const exposed = this.open
    for (const b of bullets) {
      if (b.part !== 1) continue
      const damage =
        b.channel === 1 && exposed
          ? Math.min(c.shot, this.hp[1] - (this.stage === 1 ? c.floor : 0))
          : 0
      this.hp[1] -= damage
      if (!b.id && !exposed) this.lockedShot = true
      if (damage && !this.hp[1]) this.finalActor = b.id
      record(b, damage)
    }
    outcomes.sort((a, b) => a.actor - b.actor)
    this.shots.push(...outcomes)
    if (exposed) {
      extend(this.exposures, t)
      if (this.hp[1] === c.floor && this.stage === 1) {
        this.phaseTick = t
        this.repairUntil = t + 1 + c.repair
        this.openUntil = 0
        emit({ type: 'lock' })
      } else if (!this.hp[1]) {
        this.winTick = t
        this.openUntil = 0
      }
    }
    const rebuilding = this.rebuilding && this.phaseTick !== t
    if (rebuilding) extend(this.repairs, t)
    if ((!rebuilding && this.winTick === undefined) || this.winTick === t)
      for (const i of arms) if (!this.hp[i]) extend(this.disabled[i], t)
    const warnings: number[] = []
    for (const { start, tick, i } of schedule) {
      if (t >= start && t < tick && this.canAttack(i, tick)) {
        warnings.push(i)
        if (t === start) emit({ type: 'alarm', wave: i === 1, phase: this.stage })
      }
      if (t !== tick || (this.winTick !== undefined && this.winTick < t)) continue
      const attackId = (this.round * 3 + i) * DURATION + t
      const canceled = !this.canAttack(i, t)
      this.attacks.push({ i, tick: t, attackId, canceled })
      if (canceled) continue
      emit({ type: 'slam' })
      for (const { id, p } of active) {
        if (!danger(i, p)) continue
        const event = this.receive({ targetId: id, tick: t, attackId })
        if (!event) continue
        emit({ type: 'impact', event })
        if (!event.after) emit({ type: 'death', event })
      }
    }
    this.history[t] = { hp: [...this.hp], stage: this.stage, open: exposed, rebuilding, warnings }
    return outcomes
  }
}
export function predictBoss(tapes: readonly Recording[]) {
  const boss = new Chronos()
  for (let t = 0; t < DURATION && boss.winTick === undefined; t++) {
    boss.begin(t)
    boss.resolve(
      t,
      tapes.flatMap((r, i) => (r[t] ? [{ id: i + 1, p: r[t] }] : [])),
    )
  }
  return boss
}
