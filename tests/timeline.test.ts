import { expect, it } from 'vitest'
import { CORE, Mission, START, type Input } from '../src/simulation'
import { clampTick, inspect, stats, summarize, Timeline } from '../src/timeline'

const idle = { x: 0, z: 0, aim: CORE, fire: false }
function route(tick: number, side: number): Input {
  return {
    x: tick < 72 ? side : 0,
    z: tick >= 72 && tick < 168 ? -1 : 0,
    aim: CORE,
    fire: side === -1 && tick >= 240 && tick < 480,
  }
}
function recorded() {
  const m = new Mission()
  m.start()
  m.advance(15000, () => route(m.tick, -1))
  const first = m.timeline.rows[0]
  expect(first.actual).toHaveLength(20)
  expect(first.actual.every((o) => o.result === 'shield')).toBe(true)
  m.advance(15600, () => idle)
  expect(m.timeline.rows[1].actions).toBe(first.actions)
  expect(m.timeline.rows[1].actions.shots).toEqual(
    Array.from({ length: 20 }, (_, i) => 240 + 12 * i),
  )
  expect(m.timeline.rows[1].actual).toHaveLength(0)
  return m
}
it('uses half-open ranges, the start pose and the last valid sample', () => {
  expect(summarize([]).shots).toEqual([])
  const poses = Array.from({ length: 900 }, (_, i) => ({
    ...START,
    dx: 1,
    dz: 0,
    fired: i === 0 || i === 899,
  }))
  poses[899] = { ...poses[899], x: -4.5, z: 0 }
  const s = summarize(poses)
  expect(s.pads[0]).toEqual([{ start: 899, end: 900 }])
  expect(s.moving).toEqual([{ start: 899, end: 900 }])
  expect(s.shots).toEqual([0, 899])
  expect(summarize([poses[899], poses[899]]).moving).toEqual([{ start: 0, end: 1 }])
  expect(clampTick(900)).toBe(899)
  expect(inspect(new Timeline().rows[0], 0)).toBeNull()
})
it('distinguishes a 20-shot plan from ten actual hits and from twenty blocked shots', () => {
  const win = recorded(),
    blocked = recorded()
  expect(win.timeline.nextBurst(180)).toEqual({ tick: 240, id: 1 })
  expect(win.timeline.nextBurst(241)).toBeUndefined()
  win.advance(25600, () => route(win.tick, 1))
  blocked.advance(25600, () => idle)
  expect(win.recordings[0]).toEqual(blocked.recordings[0])
  expect(stats(win.timeline.rows[1])).toEqual({
    fired: 10,
    hits: 10,
    damage: 100,
    first: 240,
    kill: 348,
  })
  expect(stats(win.timeline.rows[0]).damage).toBe(0)
  expect(stats(blocked.timeline.rows[1])).toMatchObject({ fired: 20, hits: 0, damage: 0 })
  expect(win.timeline.rows[1].actions.shots).toHaveLength(20)
  expect(win.timeline.exposed[0].end).toBe(349)
  expect(blocked.timeline.exposed).toEqual([])
})
it('inspects independently of the paused clock, state and cooldown', () => {
  const a = recorded(),
    b = recorded()
  for (const m of [a, b]) m.advance(18600, () => ({ ...route(m.tick, 1), fire: m.tick === 179 }))
  a.pause()
  const snapshot = JSON.stringify(a)
  for (let i = 0; i < 10; i++) {
    expect(inspect(a.timeline.rows[1], 240)).toMatchObject({ result: 'pending', pad: 'A' })
    expect(inspect(a.timeline.rows[0], 240)).toBeNull()
    inspect(a.timeline.rows[1], 0)
    a.advance(50000, () => idle)
  }
  expect(JSON.stringify(a)).toBe(snapshot)
  a.resume(50000)
  a.advance(55000, () => ({ ...idle, fire: true }))
  b.advance(23600, () => ({ ...idle, fire: true }))
  expect(a.timeline).toEqual(b.timeline)
})
it('preserves event ticks at 30, 60 and 120 fps', () => {
  const actual = [30, 60, 120].map((fps) => {
    const m = new Mission()
    m.start()
    for (let i = 0; i < 22 * fps; i++)
      m.advance((1000 * i) / fps, () => route(m.tick, m.round === 1 ? -1 : 1))
    return m.timeline.rows[1].actual
  })
  expect(actual[0]).toEqual(actual[1])
  expect(actual[0]).toEqual(actual[2])
})
it('limits rows to the current soldier plus five echoes and resets', () => {
  const m = new Mission()
  m.start()
  m.advance(78000, () => idle)
  expect(m.timeline.rows.map((r) => r.id)).toEqual([0, 1, 2, 3, 4, 5])
  m.start()
  expect(m.timeline.rows).toHaveLength(1)
  expect(m.timeline.exposed).toHaveLength(0)
})

it('orders simultaneous echo bursts and credits only one killing blow without excess damage', () => {
  const m = new Mission()
  m.start()
  m.advance(31200, () => route(m.tick, -1))
  expect(m.round).toBe(3)
  expect(m.timeline.nextBurst(100)).toEqual({ tick: 240, id: 1 })
  m.advance(41200, () => ({ ...route(m.tick, 1), fire: m.tick >= 240 }))
  expect(m.phase).toBe('won')
  const events = m.timeline.rows.flatMap((r) => r.actual)
  expect(events).toHaveLength(12)
  expect(events.filter((e) => e.result === 'kill')).toHaveLength(1)
  expect(events.filter((e) => e.result === 'spent')).toHaveLength(2)
  expect(events.reduce((sum, e) => sum + e.damage, 0)).toBe(100)
  expect(m.damage).toEqual({ player: 40, echoes: 60 })
  expect(m.timeline.rows.reduce((sum, r) => sum + stats(r).hits, 0)).toBe(10)
})
