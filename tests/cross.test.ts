import { it, expect } from 'vitest'
import { Mission, START, type Input } from '../src/simulation'
import { Sentinel, weak, intersect, laserHits, config } from '../src/sentinel'
import { inspect, stats } from '../src/timeline'
import { compare } from '../src/rewrite'

const idle = { x: 0, z: 0, aim: { x: 0, z: 0 }, fire: false }
const bait = { ...idle, fire: true }
const flank = (t: number, start = 300): Input => ({
  ...idle,
  x: t < 60 ? 1 : t >= 228 && t < 288 ? -1 : 0,
  z: t >= 60 && t < 228 ? -1 : 0,
  fire: t >= start,
})
function game() {
  const m = new Mission()
  m.start(0, true)
  return m
}
it('fixed geometry includes the rear and beam boundaries and excludes misses', () => {
  expect(
    [START, { x: 6, z: 0 }, { x: 0, z: -6 }, { x: Math.sqrt(3), z: -1 }].map((p) => weak(0, p)),
  ).toEqual([false, false, true, true])
  expect(intersect({ ...START, z: -6 })).toBeNull()
  expect(laserHits(0, { x: 0.65, z: 5 })).toBe(true)
  expect(laserHits(0, { x: 0.651, z: 5 })).toBe(false)
  const m = game()
  m.step({ ...bait, aim: { x: 3, z: 8 } })
  expect(m.drone!.threats).toEqual([])
  expect(m.hp).toBe(60)
})
it.each([30, 60, 120])('real movement flanks E1 at %i fps', (fps) => {
  const m = game()
  for (let frame = 1; frame <= fps * 22; frame++)
    m.advance((frame * 1000) / fps, () => (m.round === 1 ? bait : flank(m.tick)))
  expect(m.recordings[0].filter((p) => p.fired)).toHaveLength(40)
  expect(m.recordings[0]).toHaveLength(469)
  expect(m.drone!.health.slice(0, 2)).toEqual([100, 25])
  expect(m.drone!.deaths).toEqual([])
  expect(m.timeline.rows[0].actual.map((s) => s.tick)).toEqual([300, 312, 324, 336, 348, 360])
  expect(m.recording.every((p) => Math.hypot(p.x, p.z) >= 1.9 - 1e-9)).toBe(true)
  expect(m.recording[300].z).toBeCloseTo(-6)
  expect(m.elapsedTicks).toBe(360)
  expect(m.archive.rounds.at(-1)?.lastTick).toBe(360)
  expect(m.drone!.attention[1]).toBe(361)
  expect(m.drone!.history.every((h) => h.target === 1 && h.angle === 0)).toBe(true)
  expect(m.timeline.rows.flatMap((r) => r.actual).filter((o) => o.result === 'kill')).toHaveLength(
    1,
  )
  expect(stats(m.timeline.rows[1]).damage).toBe(0)
  expect(m.damage.player).toBe(60)
})
it('resolves ties independently of order, expires at 90, and limits rotation', () => {
  for (const order of [
    [0, 2, 1],
    [1, 0, 2],
  ]) {
    const d = new Sentinel()
    const actors = order.map((id) => ({ p: START, id, distance: 1 }))
    d.track(0, actors)
    expect(d.target).toBe(1)
    d.state = 'RECOVER'
    d.fireAt = 50
    const next = actors.map((a) => ({
      ...a,
      p: a.id === 2 ? { ...START, z: -8 } : START,
      distance: a.id === 2 ? 1 : null,
    }))
    d.track(89, next)
    expect(d.target).toBe(1)
    d.track(90, next)
    expect(d.target).toBe(2)
    expect(d.angle).toBeCloseTo(config.turn)
  }
})
it('locks at 60, fires once at 105 and can be dodged', () => {
  for (const dodge of [true, false]) {
    const m = game()
    for (let i = 0; i <= 181; i++) m.step({ ...idle, x: dodge && i > 60 && i < 80 ? 1 : 0 })
    const d = m.drone!
    expect(d.history.slice(60, 105).every((h) => h.state === 'LOCK' && h.angle === 0)).toBe(true)
    expect(d.history[105].state).toBe('FIRE')
    expect(d.impacts).toEqual(
      dodge
        ? []
        : [{ tick: 105, attackId: 1, targetId: 0, round: 1, before: 100, after: 75, damage: 25 }],
    )
    expect(d.history.slice(106, 181).every((h) => h.state === 'RECOVER')).toBe(true)
    expect(d.history[181].state).toBe('LOCK')
    expect(d.attackId).toBe(1)
  }
})
it('fixed poses destroy before scheduled fire and cap simultaneous damage', () => {
  const m = game()
  m.advance((505 * 1000) / 60, () => bait)
  for (let i = 0; i <= 105; i++) {
    if (i === 105) {
      m.actors[0] = { ...START, z: -6 }
      m.hp = 10
    }
    m.step(i === 105 ? bait : idle)
  }
  expect(m.phase).toBe('won')
  expect(m.drone!.attackId).toBe(0)
  expect(m.drone!.history[105].state).toBe('DESTROYED')
})
it('practice, cancellation, compare, replacement and undo isolate AI during lock', () => {
  const m = game()
  m.advance((1010 * 1000) / 60, () => bait)
  m.advance((1088 * 1000) / 60, () => idle)
  m.pause()
  const snap = JSON.stringify(m)
  const first = m.recordings[0]
  inspect(m.timeline.rows[1], 700)
  const p = m.practice(2, 0)!
  p.advance(18000, () => flank(p.tick))
  expect(p.recording.length).toBe(900)
  expect(p.hp).toBe(60)
  expect(p.timeline.rows[0].actual.filter((a) => a.result === 'weak').length).toBeGreaterThan(6)
  expect(compare(m.recordings, 2, p.recording, true).metrics[0].contacts).toBe(40)
  expect(JSON.stringify(m)).toBe(snap)
  m.resume(40000)
  m.advance(40500, () => idle)
  expect(m.drone!.impacts.map((h) => h.targetId)).toEqual([0, 1, 2])
  m.pause()
  expect(m.replace(2, p.recording, 43000)).toBe(true)
  expect(m.drone!.threats).toEqual([])
  expect(m.recordings[0]).toBe(first)
  m.pause()
  expect(m.undo(45000)).toBe(true)
  expect(m.drone!.target).toBe(-1)
})
it('last tick, six timeouts and mission resets', () => {
  const m = game()
  m.advance(15600, () => dodge(m.tick, true))
  m.advance(30600, () => flank(m.tick, 839))
  expect([m.phase, m.elapsedTicks]).toEqual(['won', 899])
  m.start()
  m.advance(93000, () => dodge(m.tick, false))
  expect(m.endReason).toBe('TIMEOUT')
  expect([m.phase, m.round]).toEqual(['lost', 6])
  m.start(0, false)
  expect([m.drone, m.hp, m.recordings.length]).toEqual([undefined, 100, 0])
  m.start(0, true)
  expect([m.drone!.angle, m.round, m.hp]).toEqual([0, 1, 60])
})
function dodge(t: number, fire: boolean) {
  const u = t % 121
  return { ...idle, fire, x: u >= 70 && u < 88 ? 1 : u >= 106 ? -1 : u < 3 ? -1 : 0 }
}
