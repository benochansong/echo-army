import { expect, it } from 'vitest'
import { CORE, Mission, START, type Input, type Pose, type Recording } from '../src/simulation'
import { compare, cooperation, invalid } from '../src/rewrite'
import { inspect, stats } from '../src/timeline'

const idle = { x: 0, z: 0, aim: CORE, fire: false }
function pad(t: number, side: number, fire = false): Input {
  return {
    ...idle,
    x: t < 72 ? side : 0,
    z: t >= 72 && t < 168 ? -1 : 0,
    fire: fire && t >= 240 && t < 480,
  }
}
function third() {
  const m = new Mission()
  m.start()
  m.advance(31200, () => pad(m.tick, -1, m.round === 1))
  m.pause()
  return m
}
function record(m: Mission, slot: number, side = 1, fire = false) {
  const p = m.practice(slot, 0)!
  p.advance(3000, () => idle)
  expect([p.tick, p.phase, p.recording.length]).toEqual([0, 'running', 0])
  p.advance(18000, () => (side === 0 ? idle : pad(p.tick, side, fire)))
  expect(p.phase).toBe('compare')
  return p
}

it('replaces only E2 and turns the original blocked E1 burst into a win', () => {
  const m = third()
  const [first, old] = m.recordings
  const snapshot = JSON.stringify(first)
  const originalSummary = m.timeline.rows[1].actions
  const candidate = record(m, 2)
  expect(candidate.timeline.rows.map((r) => r.id)).toEqual([0, 1])
  expect(candidate.hp).toBe(100)
  expect(candidate.tick).toBe(900)
  expect(candidate.timeline.exposed).toHaveLength(1)
  const diff = compare(m.recordings, 2, candidate.recording)
  expect(diff.metrics[0].both).toBe(0)
  expect(diff.metrics[1].both).toBeGreaterThan(0)
  expect(diff.metrics[1].first).toBeUndefined()
  expect(diff.metrics[1].count).toBe(0)
  expect(m.replace(2, candidate.recording, 1000)).toBe(true)
  expect(m.replace(2, candidate.recording, 1000)).toBe(false)
  expect([m.round, m.tick, m.hp, m.unlocked, m.recording.length]).toEqual([3, 0, 100, false, 0])
  expect(m.recordings[0]).toBe(first)
  expect(m.recordings[1]).not.toBe(old)
  expect(m.timeline.rows[1].actions).toBe(originalSummary)
  expect(m.timeline.rows[2].actions).toBe(diff.rows[1].actions)
  expect(m.timeline.nextBurst(0)).toEqual({ tick: 240, id: 1 })
  m.advance(16000, () => idle)
  expect(m.phase).toBe('won')
  expect(stats(m.timeline.rows[1])).toEqual({
    first: 240,
    kill: 348,
    fired: 10,
    hits: 10,
    damage: 100,
  })
  expect(stats(m.timeline.rows[2]).damage + m.damage.player).toBe(0)
  expect(JSON.stringify(m.recordings[0])).toBe(snapshot)
  expect(first.filter((p) => p.fired)).toHaveLength(20)
  expect(m.undoId).toBeUndefined()
})
it('counts overlap once including 899, excludes YOU', () => {
  const still = (x: number) =>
    Array.from({ length: 900 }, (_, t) => (t < 120 ? START : { ...START, x, z: 0 }))
  const a = still(-6),
    b = still(6)
  expect(cooperation([a, a])).toBe(0)
  expect(cooperation([a, a, b, b])).toBe(780)
  const c = compare([a, a], 2, b)
  expect(c.metrics[1].both / 60).toBe(13)
  expect(c.metrics[1].b).toBe(780)
})
it('preserves the paused world after inspecting tick 700 and cancelling before or after comparison', () => {
  const m = third(),
    ref = third()
  for (const g of [m, ref]) {
    g.resume(0)
    g.advance(5300, () => ({ ...pad(g.tick, -1), fire: g.tick === 317 }))
    g.pause()
    expect(g.tick).toBe(318)
  }
  const before = JSON.stringify(m)
  for (let i = 0; i < 10; i++) {
    inspect(m.timeline.rows[2], 700)
    const p = m.practice(2, 0)!
    p.advance(i % 2 ? 18000 : 5000, () => pad(p.tick, 1, true))
    expect(JSON.stringify(m)).toBe(before)
  }
  for (const g of [m, ref]) {
    g.resume(20000)
    g.advance(20017, () => ({ ...idle, fire: true }))
    expect(g.tick).toBe(319)
    expect(g.recording[318].fired).toBe(false)
    g.advance(30000, () => idle)
  }
  expect(m.timeline).toEqual(ref.timeline)
  expect(m.recordings).toEqual(ref.recordings)
})
it('pauses prep and practice, validates completeness and rejects corrupt samples', () => {
  const m = third(),
    p = m.practice(1, 0)!
  expect(p.timeline.rows[1].id).toBe(2)
  p.advance(1000, () => idle)
  p.pause()
  p.advance(30000, () => idle)
  expect(p.prepLeft).toBe(120)
  p.resume(30000)
  p.advance(32100, () => idle)
  p.pause()
  p.advance(41000, () => idle)
  expect(p.tick).toBe(6)
  expect(m.replace(1, p.recording, 0)).toBe(false)
  p.resume(42000)
  p.advance(56900, () => idle)
  expect(invalid(p.recording)).toBeNull()
  for (const bad of [
    undefined,
    { ...START, x: NaN },
    { ...START, z: 100 },
    { ...START, dx: 1 },
    { ...START, fired: 0 },
  ]) {
    const tape = [...p.recording]
    tape[800] = bad as Pose
    expect(m.replace(1, tape, 0)).toBe(false)
  }
  expect(m.replace(0, p.recording, 0)).toBe(false)
  expect(m.replace(3, p.recording, 0)).toBe(false)
  expect(m.replace(2, p.recording, 0)).toBe(true)
})
it('undo restores only the last slot and keeps prior edits through the next round', () => {
  const m = third()
  const first = m.recordings[0],
    candidate = record(m, 2, 0).recording
  m.replace(2, candidate, 0)
  m.pause()
  m.replace(1, record(m, 1, 0).recording, 0)
  expect(m.timeline.nextBurst(0)).toBeUndefined()
  m.pause()
  record(m, 2, 0)
  expect(m.undoId).toBe(1)
  expect(m.undo(0)).toBe(true)
  expect(m.recordings[0]).toBe(first)
  expect(m.recordings[1]).toBe(candidate)
  expect(m.timeline.nextBurst(0)).toEqual({ tick: 240, id: 1 })
  expect(m.undoId).toBeUndefined()
  m.pause()
  m.replace(2, candidate, 0)
  m.advance(15600, () => idle)
  expect(m.round).toBe(4)
  expect(m.undoId).toBeUndefined()
  expect(m.timeline.rows.map((r) => r.id)).toEqual([0, 1, 2, 3])
  expect(m.recordings[1]).toBe(candidate)
  expect(m.recordings[2]).toHaveLength(900)
})
it('prevents editing during rewind, on loop 1 and after result, never creates E6', () => {
  const m = new Mission()
  m.start()
  m.pause()
  expect(m.practice(1, 0)).toBeNull()
  m.resume(0)
  m.advance(15000, () => idle)
  m.pause()
  expect(m.practice(1, 0)).toBeNull()
  m.resume(15000)
  m.advance(78000, () => idle)
  m.pause()
  m.replace(5, record(m, 5, 0).recording, 0)
  m.advance(15000, () => idle)
  expect([m.phase, m.round, m.recordings.length, m.undoId]).toEqual(['lost', 6, 5, undefined])
  expect(m.practice(5, 0)).toBeNull()
  m.start()
  expect([m.undoId, m.round, m.timeline.rows.length]).toEqual([undefined, 1, 1])
})
it('records and replays the same ticks at 30/60/120 fps', () => {
  let base: Recording | undefined
  for (const fps of [30, 60, 120]) {
    const m = third(),
      p = m.practice(2, 0)!
    for (let i = 1; i <= 18 * fps; i++) p.advance((i * 1000) / fps, () => pad(p.tick, 1))
    base ??= p.recording
    expect(p.recording).toEqual(base)
    m.replace(2, p.recording, 0)
    for (let i = 1; i <= 6 * fps; i++) m.advance((i * 1000) / fps, () => idle)
    expect(stats(m.timeline.rows[1]).kill).toBe(348)
  }
})
