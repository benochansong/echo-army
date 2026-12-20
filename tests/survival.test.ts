import { it, expect } from 'vitest'
import { Mission, type Signal, START } from '../src/simulation'
import { Sentinel } from '../src/sentinel'
const fire = { x: 0, z: 0, fire: true, aim: { x: 0, z: 0 } }
const idle = { ...fire, fire: false }
const at = (tick: number) => (tick * 1000) / 60
function game(events: Signal[] = []) {
  const m = new Mission((e) => events.push(e))
  m.start(0, true)
  return m
}
it.each([30, 60, 120])('retains the fatal shot, one death, one rewind at %i fps', (fps) => {
  const events: Signal[] = []
  const m = game(events)
  for (let i = 1; i <= fps * 8; i++) m.advance((i * 1000) / fps, () => fire)
  expect(m.drone!.impacts.map((h) => [h.tick, h.after])).toEqual([
    [105, 75],
    [226, 50],
    [347, 25],
    [468, 0],
  ])
  expect(events.filter((e) => e.type === 'death')).toHaveLength(1)
  expect(m.phase).toBe('rewind')
  const tape = m.recordings[0]
  expect(tape.lastActionTick).toBe(468)
  expect(m.archive.rounds.at(-1)?.lastTick).toBe(468)
  expect(tape.endReason).toBe('DEATH')
  expect(tape.length).toBe(469)
  expect(tape[468].fired).toBe(true)
  m.advance(at(505), () => idle)
  expect([m.round, m.tick, m.recordings.length, m.drone!.health[1]]).toEqual([2, 0, 1, 100])
  m.advance(at(974), () => ({ ...idle, x: 1 }))
  expect(m.actors[1]).toBe(tape[468])
  expect(m.drone!.deaths[1]).toBe(468)
  expect(m.drone!.ended[1]).toBeUndefined()
  m.step(idle)
  expect(m.actors[1]).toBeUndefined()
  expect(m.drone!.target).toBe(0)
})
it('a surviving echo expires without a synthetic death, even inside LOCK', () => {
  const m = game()
  m.advance(at(505), () => fire)
  // Fixed AI fixture delays the fourth attack past the end of E1.
  m.advance(at(505 + 460), () => idle)
  const d = m.drone!
  d.fireAt = 480
  m.advance(at(505 + 480), () => idle)
  expect(d.target).toBe(-1)
  expect(d.ended[1]).toBe(468)
  expect(d.health[1]).toBe(25)
  expect(d.deaths[1]).toBeUndefined()
  m.step(idle)
  expect(d.impacts.filter((h) => h.tick === 480).map((h) => h.targetId)).toEqual([0])
  expect(m.phase).toBe('rewind')
})
it('deduplicates per attack and target and resets across rounds and practice', () => {
  for (const d of [new Sentinel(1), new Sentinel(2), new Sentinel(2, true)]) {
    for (const targetId of [0, 1, 0, 1]) d.receive({ tick: 105, attackId: 1, targetId })
    expect(d.impacts.length).toBe(2)
    expect(d.health.slice(0, 2)).toEqual(d.practice ? [100, 100] : [75, 75])
  }
})
it('preserves 25 HP, trains to 900 and restores original short metadata', () => {
  const m = game()
  m.advance(at(505 + 348), () => fire)
  m.pause()
  const short = m.recordings[0]
  const snapshot = JSON.stringify(m)
  const practice = m.practice(1, 0)!
  practice.advance(18000, () => fire)
  expect(practice.drone!.impacts.length).toBeGreaterThanOrEqual(4)
  expect(practice.drone!.health[1]).toBe(100)
  expect(practice.recording.length).toBe(900)
  expect(JSON.stringify(m)).toBe(snapshot)
  expect(m.drone!.health[0]).toBe(25)
  expect(m.replace(1, practice.recording, 0)).toBe(true)
  expect(m.drone!.health[0]).toBe(100)
  m.pause()
  expect(m.undo(0)).toBe(true)
  expect(m.recordings[0]).toBe(short)
  expect(m.recordings[0].endReason).toBe('DEATH')
})
it('early elimination cuts only live playback and next round reuses the complete source', () => {
  const m = game()
  m.advance(at(505), () => fire)
  m.pause()
  const p = m.practice(1, 0)!
  p.advance(18000, () => fire)
  m.replace(1, p.recording, 0)
  m.advance(at(500), () => ({ ...idle, x: 1 }))
  expect(m.actors[1]).toBeUndefined()
  expect(m.timeline.rows[1].actual.at(-1)?.tick).toBe(468)
  expect(m.drone!.target).toBe(0)
  m.advance(at(936), () => ({ ...idle, x: 1 }))
  expect(m.recordings[0]).toHaveLength(900)
  expect(m.actors[1]).toEqual(START)
  expect(m.drone!.health[1]).toBe(100)
})
it('death at 899 takes priority and sixth death never creates E6', () => {
  const m = game()
  // Fixed final-tick attack, separate from movement and timing tests.
  m.advance(at(468), () => idle)
  m.drone!.fireAt = 899
  m.advance(at(900), () => idle)
  expect(m.recordings).toHaveLength(1)
  expect(m.recordings[0].endReason).toBe('DEATH')
  expect(m.recordings[0].lastActionTick).toBe(899)
  m.start()
  m.advance(at(505 * 5 + 469), () => idle)
  expect([m.round, m.phase, m.recordings.length, m.endReason]).toEqual([6, 'lost', 5, 'DEATH'])
  m.start(0, false)
  expect(m.drone).toBeUndefined()
  m.start(0, true)
  expect(m.drone!.impacts).toEqual([])
  expect(m.drone!.health[0]).toBe(100)
})
