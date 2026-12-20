import * as T from 'three'
import type { Film, Sample } from './archive'
import { Mission, START, type Pose } from './simulation'
import { Chronos } from './chronos'
import { Relay, stations } from './relay'
import { Strike } from './sync'
import { Sentinel } from './sentinel'
import { Timeline } from './timeline'
import type { Playback } from './replay'
import { settings } from './feedback'

export function reason(f: Sample, i: number) {
  if (f.deaths?.[i] !== undefined) return 'death'
  if (f.relay?.blocks[i]) return 'blocked'
  if (!f.actors[i]) return 'ended'
}
function blend(a: Pose, b: Pose, w: number) {
  const yaw =
    Math.atan2(a.dx, a.dz) + w * Math.atan2(b.dx * a.dz - b.dz * a.dx, b.dx * a.dx + b.dz * a.dz)
  return {
    ...a,
    x: a.x + w * (b.x - a.x),
    z: a.z + w * (b.z - a.z),
    dx: Math.sin(yaw),
    dz: Math.cos(yaw),
  }
}
function cuts(f: Film) {
  const list = [{ t: 0, type: 'wide' }]
  function add(t: number, type: string) {
    if (t - list.at(-1)!.t >= 60) list.push({ t, type })
  }
  let station = 0
  for (const e of f.markers) {
    if (e.type === 'gate') add(Math.max(60, e.tick - 36), String(station++))
    if (e.type === 'lock' && f.missionId === 'chronos') add(e.tick, 'shoulder')
    if (e.type === 'rearmed') add(e.tick, 'pair')
    if (e.type === 'unlock' && f.missionId === false) add(Math.max(60, e.tick - 20), 'pair')
    if (e.type === 'shot' && (f.missionId === true || f.missionId === 'dead'))
      add(e.tick - 28, 'pair')
    if (e.type === 'chord') add(e.tick - 48, 'pair')
    if (e.type === 'won' && f.missionId === 'relay') add(e.tick - 64, '2')
    if (e.type === 'won' && f.missionId === 'chronos') add(e.tick - 56, 'core')
  }
  return list
}
const bound = T.MathUtils.clamp
export class Screening {
  readonly m = new Mission()
  private ortho = new T.OrthographicCamera()
  private lens = new T.PerspectiveCamera(50, 1, 0.1, 200)
  private cuts
  constructor(readonly film: Film) {
    const m = this.m
    this.cuts = cuts(film)
    m.round = film.roundId
    m.walls = film.walls
    const paths = film.start.map((_, i) => film.frames.map((f) => f.actors[i] ?? START))
    m.timeline = new Timeline(paths[0], paths.slice(1))
    if (film.frames[0].boss) {
      m.boss = new Chronos()
      m.boss.history = film.frames.map((f) => f.boss!)
    }
    if (film.frames[0].drone) {
      m.cross = true
      m.drone = new Sentinel(m.round, false, m.walls)
      m.drone.history = film.frames.map((f) => f.drone!)
    }
    if (film.frames[0].relay) m.relay = new Relay()
    if (film.frames[0].strike) m.strike = new Strike()
  }
  sample(c: Pick<Playback, 'tick' | 'position' | 'extra' | 'stage'>) {
    const m = this.m,
      t = c.tick,
      f = this.film.frames[t],
      next = this.film.frames[t + 1]
    m.tick = t + 1
    m.phase =
      c.stage === 'gap'
        ? 'rewind'
        : c.extra > 0 && this.film.endReason === 'VICTORY'
          ? 'won'
          : 'running'
    m.rewindLeft = 36 - c.extra * 60
    m.endReason = t === this.film.lastTick ? this.film.endReason : undefined
    m.hp = f.hp
    m.pads = f.occupants.map((a) => !!a.length)
    m.actors = f.actors.map((p, i) =>
      next?.actors[i] && !reason(f, i) && !reason(next, i)
        ? blend(p, next.actors[i], c.position - t)
        : p,
    )
    m.timeline.rows.forEach((row, i) => (row.actions.shots = [f.lastShot[i] ?? -100]))
    if (m.vitality)
      Object.assign(m.vitality, {
        health: f.health,
        deaths: f.deaths,
        ended: f.ended,
        impacts: this.film.impacts!.filter((e) => e.tick <= t),
      })
    if (m.boss) {
      const b = f.boss!
      Object.assign(m.boss, {
        hp: b.hp,
        openUntil: b.openUntil,
        repairUntil: b.repairUntil,
        phaseTick: b.phaseTick,
        winTick: b.winTick,
        lockedShot: b.lockedShot,
        attacks: this.film.attacks!.filter((a) => a.tick <= t),
        breaks: this.film.breaks!.filter((a) => a.tick <= t),
        exposures: this.film.exposures.filter((a) => a.start <= t),
      })
    }
    if (m.drone) Object.assign(m.drone, f.drone)
    if (m.strike) Object.assign(m.strike, f.strike)
    if (m.relay) Object.assign(m.relay, f.relay)
    return f
  }
  camera(
    aspect: number,
    mode: number,
    id: number,
    free: Orbit,
    c: Pick<Playback, 'tick' | 'extra' | 'stage'>,
  ) {
    const t = c.tick,
      f = this.film.frames[t],
      m = this.m
    let kind =
      mode === 0
        ? this.cuts.filter((k) => k.t <= t).at(-1)!.type
        : ['', 'map', 'shoulder', 'free'][mode]
    if (mode === 0) id = 0
    if (kind === 'shoulder' && reason(f, id)) kind = 'map'
    if (kind === 'map') {
      const h = Math.max(10.7, 13 / aspect),
        o = this.ortho
      Object.assign(o, { top: h, bottom: -h, left: -h * aspect, right: h * aspect })
      o.position.set(0, 42, 42)
      o.lookAt(0, 0, 0)
      o.updateProjectionMatrix()
      o.updateMatrixWorld()
      return o
    }
    const cam = this.lens,
      portrait = Math.max(1, 1 / aspect)
    cam.aspect = aspect
    const target = new T.Vector3(0, 1, 0)
    if (kind === 'free') {
      const { angle, x, z, height } = free
      const radius = free.radius * portrait
      target.set(x, 1, z)
      cam.position.set(
        x + Math.sin(angle) * radius,
        Math.max(3, height),
        z + Math.cos(angle) * radius,
      )
      if (m.boss && cam.position.z < 0 && Math.abs(cam.position.x) < 9)
        cam.position.y = Math.max(10, cam.position.y)
    } else if (kind === 'shoulder') {
      const p = m.actors[id]
      let dx = p.dx,
        dz = p.dz
      for (let j = 1; j <= 8 && j <= t; j++) {
        const q = this.film.frames[t - j].actors[id]
        if (q) {
          dx += q.dx * (1 - j / 9)
          dz += q.dz * (1 - j / 9)
        }
      }
      const angle = Math.atan2(dx, dz)
      dx = Math.sin(angle)
      dz = Math.cos(angle)
      const r = 4 * portrait
      cam.position.set(p.x - dx * r - dz, m.walls.length ? 5.7 : 3.45, p.z - dz * r + dx)
      target.set(p.x + dx * 5, 1.6, p.z + dz * 5)
    } else if (kind === 'core') {
      target.set(0, 2.6, -5)
      cam.position.set(1.2, 4.7, -5 + 9 * portrait)
    } else if (Number.isInteger(Number(kind))) {
      const s = stations[Number(kind)]
      target.set(s.x, 0.8, s.z)
      cam.position.set(s.x + 3, 12 * portrait, s.z + 10 * portrait)
    } else {
      const scale = kind === 'wide' ? Math.max(1, 1.25 / aspect) : Math.max(0.8, 1 / aspect)
      cam.position.set(0, 22 * scale, 20 * scale)
      if (m.boss) target.z = 1.6
    }
    if (
      settings.shake &&
      !settings.reduced &&
      c.stage === 'finale' &&
      m.boss &&
      c.extra > 1.1 &&
      c.extra < 1.4
    )
      cam.position.x += 0.06 * Math.sin(c.extra * 110)
    cam.lookAt(target)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return cam
  }
}
export class Orbit {
  angle = 0
  radius = 17
  x = 0
  z = 0
  height = 13
  move(keys: Set<string>, dt: number) {
    const axis = (a: string, b: string) =>
      (Number(keys.has('Key' + a)) - Number(keys.has('Key' + b))) * dt * 10
    const u = axis('D', 'A'),
      v = axis('S', 'W'),
      a = Math.sin(this.angle),
      b = Math.cos(this.angle)
    this.x = bound(this.x + b * u + a * v, -12, 12)
    this.z = bound(this.z - a * u + b * v, -12, 12)
    this.height = bound(this.height + axis('E', 'Q'), 3, 36)
  }
}
