import type { Mission } from './simulation'
import type { Fact } from './feedback'
import { HZ, START, onPad } from './rules'
import { directions, isOpen, warning } from './sync'
import { covered } from './walls'
import { stats } from './timeline'

function snapshot(m: Mission, events: Fact[], lastShot: number[], lit: number[]) {
  const { boss: b, drone: d, strike: s, relay: r, vitality: v, displayTick: t } = m
  for (const e of events) {
    if (e.type === 'shot') lastShot[e.shot.actor] = t
    if (e.type === 'pad') lit[e.index] = t + 1
  }
  return {
    events,
    hp: m.hp,
    actors: m.actors,
    lastShot: [...lastShot],
    lit: [...lit],
    occupants: m.pads.map((held, i) =>
      held ? m.actors.flatMap((p, id) => (onPad(p, i) ? [id] : [])) : [],
    ),
    health: v?.health.slice(),
    deaths: v?.deaths.slice(),
    ended: v?.ended.slice(),
    drone: d && {
      ...d.history[t],
      lastFire: d.lastFire,
      fireAt: Number.isFinite(d.fireAt) ? d.fireAt : -9999,
      threats: d.threats.slice(),
      canceled: !m.hp && d.fireAt >= t,
      cover: m.actors.map((p) => covered(m.walls, p)),
    },
    boss: b && {
      ...b.history[t],
      hp: b.hp.slice(),
      until: b.until.slice(),
      phaseTick: b.phaseTick,
      openUntil: b.openUntil,
      repairUntil: b.repairUntil,
      lockedShot: b.lockedShot,
      winTick: b.winTick,
    },
    relay: r && {
      frame: r.frame,
      opened: r.opened.slice(),
      blocks: { ...r.blocks },
      ended: { ...r.ended },
    },
    strike: s && {
      recent: s.recent.slice(),
      winner: s.winner,
      gates: directions.map((dir) => ({ open: isOpen(dir, t), left: warning(dir, t) })),
    },
  }
}
export type Sample = ReturnType<typeof snapshot>
function markers(events: Fact[]) {
  let first = false
  return events.filter((e) => {
    if (e.type === 'shot' && e.shot.damage && !first) {
      first = true
      return true
    }
    return [
      'death',
      'chord',
      'unlock',
      'gate',
      'lock',
      'rearmed',
      'won',
      'outage',
      'break',
    ].includes(e.type)
  })
}
export function freeze<T>(o: T): Readonly<T> {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const value of Object.values(o)) freeze(value)
  }
  return o
}
function seal(m: Mission, frames: Sample[], attemptId: string) {
  const events = frames.flatMap((f) => f.events)
  const { boss: b, drone: d } = m
  return freeze(
    structuredClone({
      schemaVersion: 1,
      missionId: m.mode,
      attemptId,
      roundId: m.round,
      revision: events[0].attempt,
      tickRate: HZ,
      lastTick: m.displayTick,
      endReason: m.endReason!,
      duration: m.elapsedTicks,
      start: m.timeline.rows.map(() => START),
      walls: m.walls,
      frames,
      events,
      markers: markers(events),
      impacts: m.vitality?.impacts,
      attacks: b?.attacks,
      breaks: b?.breaks,
      exposures: b?.exposures ?? m.timeline.exposed,
      summary: {
        damage: m.damage,
        hp: m.hp,
        finalActor: b?.finalActor,
        attention: d?.attention,
        cover: d?.coverTicks,
        outages: m.relay?.outages,
        powered: m.relay?.powered,
        combo: m.strike?.winner,
        soldiers: m.timeline.rows.map((row) => ({
          id: row.id,
          actual: row.actual,
          stats: stats(row),
        })),
      },
    }),
  )
}
export type Film = ReturnType<typeof seal>

export class Archive {
  private completed: Film[] = []
  get rounds(): readonly Film[] {
    return this.completed
  }
  run = ''
  private frames: Sample[] = []
  private events: Fact[] = []
  private lastShot: number[] = []
  private lit: number[] = []
  reset(
    run = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
      n.toString(16).padStart(8, '0'),
    ).join(''),
    rounds: readonly Film[] = [],
  ) {
    this.completed = [...rounds]
    this.run = run
    this.begin()
  }
  begin() {
    this.frames = []
    this.events = []
    this.lastShot = []
    this.lit = []
  }
  emit(e: Fact) {
    this.events.push(e)
  }
  capture(m: Mission) {
    this.frames.push(snapshot(m, this.events, this.lastShot, this.lit))
    this.events = []
    if (m.endReason) {
      this.completed.push(seal(m, this.frames, this.run))
      this.begin()
    }
  }
}
