import { it, expect } from 'vitest'
import { Adaptive } from '../src/adaptive'
import { settings } from '../src/feedback'
import { Clock, Sortie, form, source, Soldier } from '../src/legion'
it('adaptive frame windows, resize exclusion, hysteresis, scale floor and manual restore', () => {
  const a = new Adaptive()
  let now = 0
  const run = (ms: number, interval: number) => {
    for (let i = 0; i < ms; i += interval) a.sample((now += interval), 1000 / 60)
  }
  run(2400, 40)
  expect(a.level).toBe(0)
  a.reset()
  now += 34000
  run(3000, 40)
  expect(a.level).toBe(1)
  run(2100, 40)
  expect(a.level).toBe(1)
  run(20000, 40)
  expect(a.scale).toBe(0.7)
  run(9000, 16)
  expect(a.scale).toBe(0.7)
  run(7000, 10)
  expect(a.scale).toBe(0.7)
  run(2000, 10)
  expect(a.scale).toBe(0.8)
  a.reset(true)
  expect([a.scale, a.level]).toEqual([1, 0])
})
it('quality and irregular frames preserve the same shooters, poses and results', () => {
  const pilot = new Soldier(true)
  const f = form(
    50,
    source(
      Array.from({ length: 900 }, (_, i) =>
        pilot.step(i, {
          x: 0,
          z: 0,
          fire: (i >= 120 && i < 216) || (i >= 420 && i < 516),
          aim: { x: 0, z: -6 },
        }),
      ),
    ),
  )
  const initial = { ...settings }
  let reference
  try {
    for (const quality of [0, 1, 2])
      for (const reduced of [false, true]) {
        Object.assign(settings, { quality, reduced, auto: quality === 1 })
        const b = new Sortie(f),
          clock = new Clock(0)
        let now = 0
        for (let i = 0; !b.end; i++)
          clock.advance((now += [4, 29, 85, 9, 18, 204][i % 6]), () => {
            const t = b.tick
            b.step({ x: +(t >= 648 && t < 672), z: 0, aim: { x: 0, z: -11 }, fire: t >= 600 })
            return !b.end
          })
        expect(b.frames.length).toBe(709)
        const counts = Array(51).fill(0)
        for (const a of b.frames)
          for (const e of a.events) if (e.type === 'shot') counts[e.shot.actor]++
        expect(counts).toEqual([10, ...Array(50).fill(16)])
        const result = JSON.stringify([b.breaks, b.end, b.frames])
        reference ??= result
        expect(result === reference).toBe(true)
      }
  } finally {
    Object.assign(settings, initial)
  }
})
