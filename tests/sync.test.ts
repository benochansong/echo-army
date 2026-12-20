import { summarySync } from '../src/syncUI'
import { copy } from '../src/text'
import { it, expect } from 'vitest'
import { Mission, START, type Input, type Signal } from '../src/simulation'
import {
  Strike,
  directions,
  isOpen,
  opportunity,
  traceSync,
  shutters,
  forecast,
  direction,
} from '../src/sync'
import { inspect } from '../src/timeline'
import { invalid } from '../src/rewrite'
const idle: Input = { x: 0, z: 0, fire: false, aim: { x: 0, z: 0 } }
const start = (signals: Signal[] = []) => {
  const m = new Mission((e) => signals.push(e))
  m.start(0, 'sync')
  return m
}
function input(t: number, side: number, fireAt: number) {
  return {
    ...idle,
    x: t < 96 ? side : 0,
    z: side && t >= 96 && t < 192 ? -1 : 0,
    fire: t >= fireAt,
  }
}
function setup(a = 300, b = 300, signals: Signal[] = []) {
  const m = start(signals)
  let now = 0
  for (const side of [-1, 1]) {
    m.advance((now += 15000), () => input(m.tick, side, side < 0 ? a : b))
    expect(m.phase).toBe('rewind')
    expect(m.recording[191].x).toBeCloseTo(side * 8)
    expect(m.recording[191].z).toBeCloseTo(0)
    expect(invalid(m.recording, false, shutters)).toBeNull()
    m.advance((now += 600), () => idle)
  }
  return m
}
it('opens and closes on the exact scheduled ticks', () => {
  for (const shift of [0, 300]) {
    directions.forEach((d, i) => {
      const a = 300 + 30 * i + shift
      expect([a - 1, a, a + 89, a + 90].map((t) => isOpen(d, t))).toEqual([
        false,
        true,
        true,
        false,
      ])
    })
    expect(
      Array.from({ length: 900 }, (_, t) => t).filter((t) => opportunity(t) === shift / 300),
    ).toEqual(Array.from({ length: 30 }, (_, j) => 360 + shift + j))
  }
  expect(direction({ ...START, z: 9.25 })).toBe('S')
  expect(direction({ ...START, z: 9.251 })).toBeUndefined()
})
it.each([
  [360, 365, 371, 371],
  [360, 365, 372, 0],
  [359, 360, 361, 0],
  [380, 385, 390, 0],
  [389, 660, 661, 0],
  [678, 684, 689, 689],
])('window %i %i %i', (w, e, s, win) => {
  const strike = new Strike()
  for (let tick = 0; tick < 900; tick++)
    strike.collect(
      tick,
      directions.flatMap((dir, actor) => ([w, e, s][actor] === tick ? [{ dir, tick, actor }] : [])),
    )
  expect(strike.winner?.tick ?? 0).toBe(win)
  expect(strike.recent).toHaveLength(0)
  if (s === 372) {
    expect(strike.diagnosis(0).near?.spread).toBe(12)
    expect(strike.diagnosis(0).missing).toEqual(['S'])
  }
})
it('rejects duplicates and chooses tightest then lowest IDs, regardless of collection order', () => {
  const hits = directions.map((dir, actor) => ({ dir, actor: actor + 1, tick: 364 }))
  for (const bad of [
    hits.map((h) => ({ ...h, dir: 'W' as const })),
    hits.map((h) => ({ ...h, actor: 1 })),
  ]) {
    const strike = new Strike()
    strike.collect(364, bad)
    expect(strike.winner).toBeUndefined()
  }
  for (const reverse of [true, false]) {
    const strike = new Strike()
    strike.collect(360, [{ ...hits[0], tick: 360, actor: 0 }])
    const shots = [...hits, { ...hits[0], actor: 5 }]
    strike.collect(364, reverse ? shots.reverse() : shots)
    expect(strike.winner?.hits).toEqual(hits)
  }
})
it.each([
  [300, 300, 360, 360],
  [300, 300, 660, 660],
  [360, 364, 368, 368],
])('three manual recordings %i %i %i', (a, b, c, tick) => {
  const signals: Signal[] = []
  const m = setup(a, b, signals)
  const before = JSON.stringify(m.recordings)
  while (m.active) m.step(input(m.tick, 0, c))
  expect(m.phase).toBe('won')
  expect(m.elapsedTicks).toBe(tick)
  expect(m.archive.rounds.at(-1)?.summary.combo?.tick).toBe(tick)
  expect(m.strike?.winner?.hits.map((h) => h.tick)).toEqual([
    a === 300 ? tick : a,
    b === 300 ? tick : b,
    c,
  ])
  expect(signals.filter((s) => s.type === 'won')).toHaveLength(1)
  expect(
    m.timeline.rows.map((r) => r.actual.filter((o) => o.result === 'contribution').length),
  ).toEqual([1, 1, 1])
  expect(m.recordings.map((r) => r.length)).toEqual([900, 900])
  expect(JSON.stringify(m.recordings)).toBe(before)
})
it('distinguishes blocks, outside, misses, practice and simultaneous hits', () => {
  expect(traceSync(START, 359).wall?.z).toBe(4.5)
  expect(traceSync(START, 360).result).toBe('syncHit')
  expect(traceSync({ ...START, z: 2 }, 0).result).toBe('outside')
  expect(traceSync({ ...START, dx: 1, dz: 0 }, 360).result).toBe('miss')
  expect(traceSync({ ...START, x: -8, z: 0, dx: 1, dz: 0 }, 359).result).toBe('readyHit')
  expect(traceSync(START, 390).result).toBe('readyHit')
  const m = start()
  for (let i = 0; i < 430; i++) m.step({ ...idle, z: -1 })
  for (const t of [299, 360, 429]) expect(m.recording[t].z).toBeCloseTo(4.85)
})
it.each([30, 60, 120])('pause, inspect and abandon practice at %i fps', (fps) => {
  const m = setup(360, 364)
  let now = 31200
  for (let i = 0; i < fps * 6; i++) m.advance((now += 1000 / fps), () => idle)
  m.advance((now += 100), () => idle)
  expect(m.strike?.recent).toHaveLength(2)
  const before = JSON.stringify(m.strike)
  m.pause()
  const session = m.practice(1, now)!
  session.advance((now += 18000), () => idle)
  inspect(m.timeline.rows[1], 660)
  m.advance(now, () => idle)
  expect(JSON.stringify(m.strike)).toEqual(before)
  m.resume(now)
  while (m.active) m.advance((now += 1000 / fps), () => input(m.tick, 0, 368))
  expect(m.elapsedTicks).toBe(368)
})
it('practice forecasts only tapes, undo clears buffer, echoes can win alone', () => {
  const m = setup()
  m.advance(46800, () => idle)
  const other = m.recordings[0]
  m.advance(52850, () => idle)
  m.pause()
  const p = m.practice(3, 52850)!
  p.advance(70850, () => input(p.tick, 0, 360))
  expect(p.phase).toBe('compare')
  expect(p.recording).toHaveLength(900)
  expect(forecast(m.recordings, 3).tick).toBeUndefined()
  expect(forecast([...m.recordings.slice(0, 2), p.recording], 3)).toEqual({
    counts: [3, 3],
    tick: 360,
  })
  expect(m.replace(3, p.recording, 70850)).toBe(true)
  expect(m.strike?.recent).toEqual([])
  m.pause()
  expect(m.undo(70850)).toBe(true)
  expect(m.strike?.winner).toBeUndefined()
  m.pause()
  m.replace(3, p.recording, 70850)
  expect(m.recordings[0]).toBe(other)
  m.advance(77850, () => idle)
  expect(m.phase).toBe('won')
  expect(m.timeline.rows[0].actual).toHaveLength(0)
})
it('ends after six attempts and restarts', () => {
  const m = start()
  m.advance(93600, () => idle)
  expect(m.phase).toBe('lost')
  expect(m.round).toBe(6)
  m.start()
  expect(m.strike?.recent).toEqual([])
  expect(m.round).toBe(1)
  expect(m.drone).toBeUndefined()
})
it('reports earliest best overlap and minimum correction for late South', () => {
  const m = setup(360, 366)
  // Use single shots for this diagnostic. Continuous bursts would synchronize.
  const s = new Strike()
  directions.forEach((dir, actor) => {
    const tick = 360 + actor * 6
    s.collect(tick, [{ tick, dir, actor }])
  })
  m.strike = s
  expect(s.diagnosis(0).tick).toBe(366)
  expect(summarySync(m, copy.ko)).toContain('남쪽 1 틱 앞당기기 또는 서쪽 1 틱 늦추기')
})
