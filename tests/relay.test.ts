import { expect, it } from 'vitest'
import { Mission, START, type Input, type Signal } from '../src/simulation'
import { Relay, stations, station, partitions, reviewRelay } from '../src/relay'
import { compare, invalid } from '../src/rewrite'
const keys = (x = 0, z = 0): Input => ({ x, z, fire: true, aim: { x: 4, z: -3 } })
const left = (t: number, delay = 0) => keys(t >= delay && t < delay + 72 ? -1 : 0)
const right = (t: number) => keys(+(t >= 216 && t < 288), -(t >= 120 && t < 216))
const exit = (t: number, delay = 330) => keys(0, -(t >= delay && t < delay + 192))
function create(signals: Signal[] = []) {
  const m = new Mission((s) => signals.push(s))
  m.start(0, 'relay')
  return m
}
function setup() {
  const m = create()
  m.advance(15600, () => left(m.tick))
  m.advance(31200, () => right(m.tick))
  return m
}
it.each([30, 60, 120])('three full input paths at %i fps', (fps) => {
  const signals: Signal[] = []
  const m = create(signals)
  for (let i = 1; i <= fps * 41 && m.active; i++)
    m.advance((i * 1000) / fps, () =>
      m.round === 1 ? left(m.tick) : m.round === 2 ? right(m.tick) : exit(m.tick),
    )
  expect(m.phase).toBe('won')
  expect(m.elapsedTicks).toBe(538)
  expect(m.archive.rounds.at(-1)?.lastTick).toBe(538)
  expect(m.relay?.opened).toEqual([88, 304])
  expect(m.relay?.frame.occupants).toEqual([[1], [2], [0]])
  expect(m.relay?.powered[1]).toBe(235)
  expect(m.relay?.occupied[1][0][0].start).toBe(59)
  expect(m.relay?.occupied[2][1][0].start).toBe(275)
  expect(m.relay?.occupied[0][2][0].start).toBe(509)
  expect(m.recording.some((p) => p.fired)).toBe(false)
  expect(m.recording[0].dx).toBeGreaterThan(0)
  expect(signals.filter((s) => s.type === 'shot')).toHaveLength(0)
  expect(signals.filter((s) => s.type === 'gate')).toHaveLength(5)
})
it('stops at both gates until their next movement tick', () => {
  const m = setup()
  m.advance(39500, () => keys(0, -1))
  for (const [t, z] of [
    [88, 4.65],
    [304, -3.35],
  ]) {
    expect(m.recording[t].z).toBeCloseTo(z)
    expect(m.recording[t + 1].z).toBeCloseTo(z - 5 / 60)
  }
})
it.each([-1, 1])('no bypass at arena edge or frame %i', (side) => {
  const m = create()
  for (let i = 0; i < 350; i++) m.step(keys(side, -1))
  expect(m.actors[0].z).toBeCloseTo(4.65)
  expect(Math.abs(m.actors[0].x)).toBeCloseTo(11.6)
  const b = setup()
  for (let i = 0; i < 300; i++) b.step(i < 27 ? keys(side) : keys(0, -1))
  expect(b.actors[0].z).toBeGreaterThan(4.25)
  for (let i = 0; i < 20; i++) b.step(keys(-side, -1))
  expect(b.actors[0].z).toBeLessThan(4.25)
})
it('requires consecutive power, hands off seamlessly, resets downstream only', () => {
  const r = new Relay()
  const a = { id: 1, p: stations[0] },
    b = { id: 2, p: stations[1] },
    x = { id: 0, p: stations[2] },
    other = { ...a, id: 3 }
  const run = (actors: Parameters<Relay['update']>[0], n = 1) => {
    for (let i = 0; i < n; i++) r.update(actors, 0)
  }
  run([a, other, b, x], 29)
  expect(r.frame.charge).toEqual([29, 0, 0])
  run([b, x])
  expect(r.frame.charge).toEqual([0, 0, 0])
  run([a, b, x], 29)
  run([other, b, x])
  expect(r.frame.charge).toEqual([30, 1, 0])
  run([a, b, x], 57)
  expect(r.frame.charge).toEqual([30, 30, 29])
  expect(r.won).toBe(false)
  run([a, b, { ...x, id: 4 }], 50)
  expect(r.frame.charge).toEqual([30, 30, 0])
  run([a, x])
  expect(r.frame.charge).toEqual([30, 0, 0])
  run([a, b, x], 30)
  run([b, x])
  expect(r.frame.charge).toEqual([0, 0, 0])
  expect(r.walls).toHaveLength(4)
  run([a, b, x], 30)
  expect(r.frame.charge).toEqual([30, 1, 0])
  run([a, b, x], 58)
  expect(r.won).toBe(true)
})
it('contact and tangential movement are valid; short tape ends normally', () => {
  const r = new Relay()
  const tape = [
    { ...START, z: 4.65 },
    { ...START, z: 4.65, x: 0.05 },
  ]
  expect(r.restore(tape, 1, 0)).toBeTruthy()
  expect(r.restore(tape, 1, 1)).toBeTruthy()
  expect(r.restore(tape, 1, 2)).toBeUndefined()
  expect(r.ended[1]).toBe(2)
  expect(r.blocks).toEqual({})
  expect(station({ x: -5, z: 8 })).toBe(0)
})
it('preview, cancellation, delayed A, permanent E2 block and undo', () => {
  const m = setup()
  const original = m.recordings[1]
  m.advance(36000, () => keys())
  m.pause()
  const before = JSON.stringify(m.relay)
  const practice = m.practice(1, 36000)!
  practice.advance(54000, () => left(practice.tick, 240))
  expect(practice.phase).toBe('compare')
  expect(invalid(practice.recording, false, partitions)).toBeNull()
  expect(practice.relay?.blocks[2].tick).toBe(160)
  const diff = compare(m.recordings, 1, practice.recording, false, partitions)
  expect(diff.metrics[0].relay?.opened).toEqual([88, 304])
  expect(diff.metrics[1].relay?.opened).toEqual([328, undefined])
  expect(diff.metrics[1].relay?.blocks[2].tick).toBe(160)
  expect(JSON.stringify(m.relay)).toBe(before)
  expect(m.replace(1, practice.recording, 54000)).toBe(true)
  expect(m.relay?.opened).toEqual([undefined, undefined])
  m.advance(65000, () => keys())
  expect(m.relay?.blocks[2].tick).toBe(160)
  expect(m.relay?.powered[1]).toBe(0)
  expect(m.actors[2]).toBeUndefined()
  expect(m.recordings[1]).toBe(original)
  m.pause()
  expect(m.undo(65000)).toBe(true)
  expect(m.relay?.blocks).toEqual({})
  m.advance(75000, () => exit(m.tick))
  expect(m.elapsedTicks).toBe(538)
})
it('living player only, swapped roles and no practice win', () => {
  const m = setup()
  m.advance(46800, () => keys())
  m.pause()
  const p = m.practice(3, 46800)!
  p.advance(64800, () => exit(p.tick))
  expect(p.phase).toBe('compare')
  expect(p.recording).toHaveLength(900)
  expect(reviewRelay([m.recordings[0], m.recordings[1], p.recording]).won).toBe(false)
  const originalA = m.recordings[0]
  m.replace(1, m.recordings[1], 64800)
  m.pause()
  m.replace(2, originalA, 64800)
  m.advance(74800, () => exit(m.tick))
  expect(m.relay?.frame.occupants).toEqual([[2], [1], [0]])
  expect(m.elapsedTicks).toBe(538)
})
it('wins on tick 899, times out after six, restarts and switches cleanly', () => {
  const m = setup()
  m.advance(46200, () => exit(m.tick, 691))
  expect(m.phase).toBe('won')
  expect(m.elapsedTicks).toBe(899)
  m.start()
  m.advance(93000, () => keys())
  expect(m.phase).toBe('lost')
  m.start()
  expect(m.recordings.length).toBe(0)
  expect(m.relay?.frame.charge).toEqual([0, 0, 0])
  m.start(0, 'sync')
  expect(m.relay).toBeUndefined()
  m.start(0, 'relay')
  expect(m.strike).toBeUndefined()
})
