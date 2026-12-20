import { it, expect } from 'vitest'
import { Mission, START, type Input } from '../src/simulation'
import { firstWall, slide, covered, barriers, overlaps, origin } from '../src/walls'
import { traceShot, Sentinel, laserHits } from '../src/sentinel'
import { compare, invalid } from '../src/rewrite'
import { stats } from '../src/timeline'
const idle: Input = { x: 0, z: 0, fire: false, aim: origin }
function game() {
  const m = new Mission()
  m.start(0, 'dead')
  return m
}
it('finds closed faces, exact corners, finite endpoints, zero rays and stable ties', () => {
  expect(firstWall(barriers, START, { x: 0, z: -1 })).toEqual({
    id: 'S',
    x: 0,
    z: 4.5,
    distance: 3.5,
  })
  expect(firstWall(barriers, origin, START)).toEqual({ id: 'S', x: 0, z: 3.5, distance: 3.5 })
  expect(firstWall(barriers, origin, START, 3.49)).toBeNull()
  expect(firstWall(barriers, origin, origin)).toBeNull()
  for (const w of barriers) {
    for (const x of [w.x0, w.x1])
      for (const z of [w.z0, w.z1]) {
        const p = { x, z }
        expect(firstWall(barriers, p, origin, 0)?.id).toBe(w.id)
        expect(firstWall([w], { x: x - 6, z }, { x: 1, z: 0 }, 6)?.id).toBe(w.id)
        expect(firstWall([w], { x, z: z - 6 }, { x: 0, z: 1 }, 6)?.id).toBe(w.id)
        const dx = x === w.x0 ? -1 : 1,
          dz = z === w.z0 ? -1 : 1
        const result = slide([w], { x: x + dx, z: z + dz }, { x: x - dx, z: z - dz }, 0.4)
        expect(Math.hypot(result.x - x, result.z - z)).toBeCloseTo(0.4)
        expect(overlaps(w, result, 0.4)).toBe(false)
      }
  }
  expect(firstWall([barriers[0], { ...barriers[0], id: 'A' }], origin, START)?.id).toBe('A')
  expect(covered(barriers, { x: 6, z: 8 })).toBe(false)
  expect(covered(barriers, { x: -6, z: -8 })).toBe(false)
})
it('blocks a full burst without generating threats, locks or damage', () => {
  const m = game()
  m.advance(15000, () => ({ ...idle, fire: true }))
  expect(m.drone!.coverTicks[0]).toBe(900)
  expect(m.drone!.history.every((h) => h.state === 'TRACK' && h.target === -1)).toBe(true)
  expect(m.drone!.threats).toEqual([])
  expect(m.hp).toBe(60)
  expect(m.timeline.rows[0].actual.filter((a) => a.wall?.id === 'S')).toHaveLength(75)
  expect(m.recordings[0].endReason).toBe('TIMEOUT')
})
it('slides, releases immediately and clears the corner with actual movement', () => {
  const m = game()
  const up = { ...idle, z: -1 }
  for (let t = 0; t < 90; t++) m.step(up)
  expect(m.actors[0].z).toBeCloseTo(4.9)
  m.step({ ...idle, z: 1 })
  expect(m.actors[0].z).toBeGreaterThan(4.98)
  for (let i = 0; i < 60; i++) m.step({ ...up, x: 1 })
  expect(m.actors[0].x).toBeGreaterThan(3)
  expect(m.actors[0].z).toBeLessThan(4.4)
  expect(m.recording.every((p) => barriers.every((w) => !overlaps(w, p, 0.4)))).toBe(true)
})
it('fixed laser only damages visible soldiers before the wall and keeps the locked angle', () => {
  const d = new Sentinel(1, false, barriers)
  const front = { id: 1, p: { ...START, z: 2.5 }, distance: null }
  const back = { id: 0, p: START, distance: null }
  const side = { id: 2, p: { ...START, x: 6 }, distance: null }
  expect(traceShot({ ...front.p, fired: true }, barriers).distance).toBe(1)
  d.track(0, [front])
  expect(d.target).toBe(1)
  d.track(1, [back, side])
  expect(d.target).toBe(2)
  d.track(2, [back])
  expect(d.target).toBe(-1)
  d.track(60, [front])
  expect(d.state).toBe('LOCK')
  const angle = d.angle
  for (let t = 61; t <= 105; t++) {
    d.track(t, [back, side])
    expect(d.angle).toBe(angle)
    d.finish(t, 60, [back, front, { ...front, id: 3, p: { ...START, z: 2 } }], () => {})
  }
  expect(d.health.slice(0, 4)).toEqual([100, 75, 100, 75])
  expect(d.attackId).toBe(1)
  expect(laserHits(0, { x: 0, z: 3.5 }, barriers)).toBe(false)
  d.track(181, [back])
  expect(d.state).toBe('TRACK')
  d.track(182, [side])
  expect(d.target).toBe(2)
})
function path(round: number, t: number, s: number) {
  return {
    ...idle,
    x: round === 1 ? (t < 72 ? s : 0) : t >= 120 && t < 192 ? -s : 0,
    z: round === 2 && t >= 192 && t < 384 ? -1 : 0,
    fire: round === 1 ? t >= 72 : t >= 384,
  }
}
for (const side of [-1, 1])
  it.each([30, 60, 120])('real flank ' + side + ' at %i fps', (fps) => {
    const m = game()
    for (let i = 1; i < fps * 20; i++)
      m.advance((1000 * i) / fps, () => path(m.round, m.tick, side))
    expect(m.phase).toBe('won')
    expect(m.elapsedTicks).toBe(444)
    expect(m.archive.rounds.at(-1)?.lastTick).toBe(444)
    expect(m.recordings[0].endReason).toBe('DEATH')
    expect(m.recordings[0].lastActionTick).toBe(591)
    expect(
      m.timeline.rows.flatMap((r) => r.actual).filter((h) => h.result === 'wall'),
    ).toHaveLength(0)
    expect(m.recordings[0][72].x).toBeCloseTo(side * 6)
    expect(m.recording[384].z).toBeCloseTo(-8)
    expect(m.timeline.rows[0].actual.map((o) => o.tick)).toEqual([384, 396, 408, 420, 432, 444])
    expect(stats(m.timeline.rows[1]).damage).toBe(0)
    expect(m.drone!.history.slice(72).every((h) => h.target === 1)).toBe(true)
    expect(m.damage.player).toBe(60)
  })
it('isolates practice, compare, undo, mission switches and last-tick fire', () => {
  const m = game()
  m.advance(15600, () => idle)
  m.advance(17500, () => ({ ...idle, x: 1 }))
  m.pause()
  const before = JSON.stringify(m)
  const practice = m.practice(1, 0)!
  practice.advance(18000, () => ({ ...idle, fire: true, z: -1 }))
  expect(practice.recording).toHaveLength(900)
  expect(invalid(practice.recording, true, barriers)).toBeNull()
  const diff = compare(m.recordings, 1, practice.recording, true, barriers)
  expect(diff.metrics[1]).toMatchObject({ cover: 900, blocked: 75, contacts: 0 })
  expect(JSON.stringify(m)).toBe(before)
  const old = m.recordings[0]
  expect(m.replace(1, practice.recording, 0)).toBe(true)
  m.pause()
  expect(m.undo(0)).toBe(true)
  expect(m.recordings[0]).toBe(old)
  m.advance(15000, () => ({ ...idle, fire: m.tick === 899 }))
  expect(m.timeline.rows[0].actual[0]).toMatchObject({ tick: 899, result: 'wall' })
  m.start()
  expect(m.walls).toHaveLength(4)
  m.start(0, true)
  expect(m.walls).toHaveLength(0)
  m.start(0, false)
  expect(m.drone).toBeUndefined()
})
it.each([30, 60, 120])('repeats identical wall contacts under %i fps', (fps) => {
  const m = game()
  for (let i = 1; i <= 15 * fps; i++)
    m.advance((i * 1000) / fps, () => ({ ...idle, z: -1, fire: true }))
  expect(m.actors[0].z).toBeCloseTo(4.9)
  expect(m.timeline.rows[0].actual.filter((o) => o.result === 'wall')).toHaveLength(75)
  expect(m.drone!.coverTicks[0]).toBe(900)
})
