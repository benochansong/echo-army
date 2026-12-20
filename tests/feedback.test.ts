import { expect, it } from 'vitest'
import { Feed, settings, Finale, type Fact } from '../src/feedback'
import { Mission } from '../src/simulation'
import { chrono } from '../src/chronos'
function campaign(fps: number, quality: number) {
  const events: Fact[] = [],
    feed = new Feed()
  settings.quality = Math.max(0, quality)
  settings.reduced = quality < 0
  const m = new Mission((f) => {
    if (quality >= 0 && feed.accept(f)) events.push(f)
  })
  m.start(0, 'chronos')
  let elapsed = 0
  for (let f = 1; elapsed < 40000 && m.active; f++) {
    elapsed = fps ? (f * 1000) / fps : elapsed + [9, 32, 7, 300, 80][f % 5]
    m.advance(elapsed, () => {
      const i = [0, 2, 1][m.round - 1]
      return {
        x: m.tick < 72 ? i - 1 : 0,
        z: 0,
        aim: chrono.parts[i],
        fire: (i === 1 ? [168, 408] : [120, 360]).some(
          (t) => m.tick >= t && m.tick < t + (i === 1 ? 72 : 48),
        ),
      }
    })
  }
  return {
    events,
    state: JSON.stringify({
      tapes: m.recordings,
      live: m.recording,
      outcomes: m.timeline.rows.map((r) => r.actual),
      boss: m.boss,
      tick: m.elapsedTicks,
    }),
  }
}
it('quality and elapsed frame size do not change any sample or combat outcome', () => {
  const ref = campaign(60, -1).state
  for (const fps of [30, 60, 120, 0])
    for (const level of [-1, 0, 1, 2]) expect(campaign(fps, level).state).toBe(ref)
  settings.quality = 1
  settings.reduced = false
})
it('two breaks, one opening, immutable contacts, no impact signal for canceled waves', () => {
  const { events } = campaign(30, 1)
  const final = events.filter((e) => e.round === 3)
  for (const tick of [156, 396]) {
    const burst = final.filter((e) => e.tick === tick)
    expect(burst.filter((e) => e.type === 'break')).toHaveLength(2)
    expect(burst.filter((e) => e.type === 'unlock')).toHaveLength(1)
    expect(new Set(burst.map((e) => e.key)).size).toBe(burst.length)
  }
  expect(final.filter((e) => e.type === 'slam').map((e) => e.tick)).toEqual([108, 132])
  expect(final.filter((e) => e.type === 'won').map((e) => e.tick)).toEqual([468])
  const hit = final.find((e) => e.type === 'shot' && e.tick === 468)
  if (hit?.type !== 'shot') throw Error('no final shot')
  expect(hit.shot.point).toEqual({ x: 0, z: -3.5 })
  expect(Object.isFrozen(hit.shot.point)).toBe(true)
  expect(hit.shot.damage).toBe(10)
})
it('duplicate suppression includes retries and first wall stops a tracer', () => {
  const feed = new Feed(),
    events: Fact[] = []
  const m = new Mission((f) => {
    if (feed.accept(f)) events.push(f)
    expect(feed.accept(f)).toBe(false)
  })
  for (let i = 0; i < 2; i++) {
    m.start(0, 'dead')
    m.step({ x: 0, z: 0, aim: { x: 0, z: 0 }, fire: true })
  }
  const shots = events.filter((e) => e.type === 'shot')
  expect(shots).toHaveLength(2)
  expect(shots[0].key).not.toBe(shots[1].key)
  expect(shots[0].shot.point?.z).toBe(4.5)
  expect(shots[0].shot.normal?.z).toBe(1)
  expect(shots[0].shot.damage).toBe(0)
})
it('the finale clock excludes pauses and completes once', () => {
  const movie = new Finale()
  movie.start(0)
  movie.advance(500, false)
  movie.pause(true, 500)
  movie.advance(50000, false)
  movie.pause(false, 51000)
  expect(movie.elapsed).toBe(0.5)
  expect(movie.advance(51610, false)).toBe('pulse')
  expect(movie.advance(51630, false)).toBeUndefined()
  expect(movie.advance(53000, false)).toBe('finish')
  expect(movie.finish()).toBe(true)
  expect(movie.finish()).toBe(false)
  movie.start(0)
  expect(movie.advance(390, true)).toBe('finish')
})
