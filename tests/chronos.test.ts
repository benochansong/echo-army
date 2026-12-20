import { Playback } from '../src/replay'
import { Screening } from '../src/replayScene'
import { expect, it } from 'vitest'
import { chrono, Chronos, traceBoss, danger, onBattery, predictBoss } from '../src/chronos'
import { Mission, START, type Pose, type Input } from '../src/simulation'
import { compare } from '../src/rewrite'
const idle = { x: 0, z: 0, fire: false, aim: null }
function play(i: number, t: number): Input {
  const times = i === 1 ? [168, 408] : [120, 360]
  return {
    ...idle,
    x: t < 72 ? i - 1 : 0,
    aim: chrono.parts[i],
    fire: times.some((start) => t >= start && t < start + (i === 1 ? 72 : 48)),
  }
}
function start() {
  const m = new Mission()
  m.start(0, 'chronos')
  return m
}
function setup() {
  const m = start()
  for (const i of [0, 2]) {
    m.advance(i ? 30600 : 15000, () => play(i, m.tick))
    expect(m.boss?.breaks[0].tick).toBe(156)
    if (i) expect(m.boss?.exposures[0]).toEqual({ start: 156, end: 276 })
    expect(m.hp).toBe(120)
    m.advance(i ? 31200 : 15600, () => idle)
  }
  return m
}
it.each([30, 60, 120])('three real loops at %i fps', (fps) => {
  const m = start()
  for (let f = 1; f <= fps * 40 && m.active; f++)
    m.advance((f * 1000) / fps, () => play([0, 2, 1][m.round - 1], m.tick))
  expect(m.phase).toBe('won')
  const b = m.boss!
  expect(b.exposures).toEqual([
    { start: 156, end: 229 },
    { start: 396, end: 469 },
  ])
  expect(b.repairs).toEqual([{ start: 229, end: 349 }])
  expect(b.history[349].hp).toEqual([40, 60, 40])
  expect(b.phaseTick).toBe(228)
  expect(b.winTick).toBe(468)
  const c = new Playback(m.archive.rounds),
    scene = new Screening(c.film)
  expect(c.film.frames).toHaveLength(469)
  expect(c.film.duration).toBe(468)
  c.start()
  for (const tick of [156, 228, 349, 396, 468]) {
    c.advance((tick - c.tick) / 60)
    expect(c.tick).toBe(tick)
    const sample = scene.sample(c)
    c.seek(tick)
    expect(scene.sample(c)).toEqual(sample)
    expect(scene.m.boss?.hp).toEqual(b.history[tick].hp)
    expect(sample.boss?.warnings).toEqual(b.history[tick].warnings)
    if (tick === 228 || tick === 468)
      expect(sample.events.some((e) => e.type === 'slam')).toBe(false)
    c.slow = false
    c.start()
  }
  expect(b.attacks.filter((a) => a.canceled).map((a) => a.tick)).toEqual([228, 408, 432, 468])
  expect(b.impacts.map((h) => h.tick)).toEqual([108, 132])
  expect(b.health[0]).toBe(100)
  expect(m.damage.player).toBe(120)
  expect(m.timeline.rows[0].actual.map((h) => h.tick)).toEqual([
    168, 180, 192, 204, 216, 228, 408, 420, 432, 444, 456, 468,
  ])
  expect(m.recordings.map((r) => r.length)).toEqual([900, 900])
})
const shooter = (part: number, id = part) => ({
  id,
  p: { ...START, ...chrono.parts[part].pad, fired: true },
})
function step(b: Chronos, t: number, parts: number[]) {
  b.begin(t)
  return b.resolve(
    t,
    parts.map((i) => shooter(i)),
  )
}
function arm(t = 156) {
  const b = new Chronos()
  for (let i = 3; i >= 0; i--) step(b, t - 12 * i, [0])
  return b
}
it.each([335, 336])('single arm recovery before opposing shot %i', (t) => {
  const b = arm()
  step(b, 200, [0])
  for (let j = 3; j > 0; j--) step(b, t - 12 * j, [2])
  expect(b.until[0]).toBe(336)
  step(b, t, [2])
  expect(b.open).toBe(t === 335)
  expect(b.hp[0]).toBe(t === 335 ? 0 : 40)
})
it('same-tick core, independent ordering, retained partial damage and exact closing tick', () => {
  for (const order of [
    [1, 2, 0],
    [0, 1, 2],
    [2, 0, 1],
  ]) {
    const b = new Chronos()
    for (const t of [120, 132, 144]) step(b, t, [0, 2])
    step(b, 156, order)
    expect(b.hp[1]).toBe(110)
    step(b, 275, [1])
    step(b, 276, [0, 1])
    expect(b.hp).toEqual([30, 100, 40])
  }
})
it('phase floor, single transition, invulnerability and fixed credit', () => {
  const b = new Chronos()
  for (const t of [120, 132, 144, 156]) step(b, t, [0, 2])
  for (const t of [168, 180, 192, 204, 216]) step(b, t, [1])
  const outcomes = b.resolve(228, [shooter(1, 5), shooter(1, 1), shooter(1, 0)])
  expect(outcomes.map((s) => [s.actor, s.damage])).toEqual([
    [0, 10],
    [1, 0],
    [5, 0],
  ])
  step(b, 348, [0, 2, 1])
  expect(b.hp).toEqual([0, 60, 0])
  step(b, 349, [0, 2])
  expect(b.hp).toEqual([30, 60, 30])
  expect(b.phaseTick).toBe(228)
})
it('channels, limits, miss and nearest target', () => {
  expect(onBattery({ ...START, x: 1.25 })).toBe(1)
  expect(traceBoss({ ...START, x: 2 }).part).toBe(-1)
  const wrong = { ...START, dx: -6 / Math.sqrt(157), dz: -11 / Math.sqrt(157), fired: true }
  const b = new Chronos()
  const s = b.resolve(0, [
    { id: 0, p: wrong },
    { id: 1, p: { ...START, z: 6, fired: true } },
    { id: 2, p: { ...START, dz: 1, fired: true } },
  ])
  expect(s.map((h) => h.result)).toEqual(['shield', 'shield', 'miss'])
  expect(s[0].part).toBe(0)
  expect(s[1].channel).toBe(-1)
  const m = start()
  m.advance(2500, () => ({ ...idle, z: -1 }))
  expect(m.actors[0].z).toBe(0.4)
})
it('warning, evasion, suppression on impact and wave during exposure', () => {
  const b = new Chronos()
  step(b, 60, [0])
  expect(b.history[60].warnings).toContain(0)
  for (const t of [72, 84, 108]) step(b, t, [0])
  expect(b.attacks[0].canceled).toBe(true)
  expect(danger(0, { x: -4.2, z: 8 })).toBe(true)
  for (const t of [120, 132, 144, 156]) step(b, t, [2])
  step(b, 168, [])
  expect(b.history[168].warnings).toContain(1)
  expect(b.health[2]).toBe(75)
  const actors = [0, 1, 3].map((id) => ({ id, p: { ...START, x: id === 3 ? 1.51 : 1.5 } }))
  b.resolve(228, actors)
  b.resolve(228, actors)
  expect(b.health.slice(0, 4)).toEqual([75, 75, 75, 100])
  expect(b.impacts).toHaveLength(3)
})
it('survival forecast and live death stop actions without changing the tape', () => {
  const tape = Object.freeze(
    Array.from({ length: 900 }, (_, t): Pose => Object.freeze({ ...START, fired: t === 840 })),
  )
  const b = predictBoss([tape])
  expect(b.deaths[1]).toBe(828)
  expect(b.shots).toEqual([])
  expect(tape[840].fired).toBe(true)
  const m = start()
  m.advance(14000, () => idle)
  expect(m.recordings[0].length).toBe(829)
  expect(m.recordings[0].endReason).toBe('DEATH')
  m.advance(14417, () => idle)
  m.pause()
  expect(m.replace(1, tape, 14417)).toBe(true)
  m.advance(28600, () => ({ ...idle, x: 1 }))
  expect(m.boss?.deaths[1]).toBe(828)
  expect(m.timeline.rows[1].actual).toHaveLength(0)
  expect(m.recordings[0]).toBe(tape)
})
it('pause, practice full virtual win, cancellation, comparison, apply and undo', () => {
  const m = setup()
  m.advance(46800, () => play(0, m.tick))
  m.advance(49900, () => idle)
  m.pause()
  const before = JSON.stringify(m.boss)
  const p = m.practice(3, 49900)!
  p.advance(67900, () => play(1, p.tick))
  expect(p.boss?.winTick).toBe(468)
  expect(p.boss?.attacks.at(-1)?.tick).toBe(468)
  expect(p.recording.length).toBe(900)
  expect(p.boss?.health.every((h) => h === 100)).toBe(true)
  const diff = compare(m.recordings, 3, p.recording, false, [], true)
  expect(diff.metrics[1].boss?.winTick).toBe(468)
  expect(diff.metrics[0].boss?.phaseTick).toBeUndefined()
  expect(JSON.stringify(m.boss)).toBe(before)
  const untouched = m.recordings[0]
  expect(m.replace(3, p.recording, 67900)).toBe(true)
  expect(m.hp).toBe(120)
  expect(m.boss?.attacks).toEqual([])
  m.pause()
  expect(m.undo(67900)).toBe(true)
  expect(m.recordings[0]).toBe(untouched)
  m.advance(77000, () => play(1, m.tick))
  expect(m.elapsedTicks).toBe(468)
})
it('last tick wins using delayed second burst, failure, restart and switch', () => {
  const m = start()
  for (const i of [0, 2]) {
    m.advance(i ? 31200 : 15600, () => {
      const t = m.tick
      return { ...play(i, t), fire: (t >= 120 && t < 168) || (t >= 792 && t < 840) }
    })
  }
  m.advance(46200, () => ({
    ...play(1, m.tick),
    fire: (m.tick >= 168 && m.tick < 240) || m.tick >= 839,
  }))
  expect(m.elapsedTicks).toBe(899)
  expect(m.phase).toBe('won')
  m.start()
  m.advance(93600, () => idle)
  expect(m.phase).toBe('lost')
  expect(m.round).toBe(6)
  m.start()
  expect(m.boss?.health[0]).toBe(100)
  expect(m.recordings).toHaveLength(0)
  m.start(0, 'relay')
  expect(m.boss).toBeUndefined()
})
