import { it, expect } from 'vitest'
import {
  Soldier,
  Sortie,
  Clock,
  assign,
  form,
  source,
  trace,
  forecast,
  windowAt,
  commander,
  type Size,
} from '../src/legion'
import {
  blank,
  decode,
  encode,
  merge,
  validateFormation,
  progress,
  type Backup,
} from '../src/records'
import { START } from '../src/rules'
const idle = { x: 0, z: 0, aim: { x: 0, z: -11 }, fire: false }
const train = () => {
  const s = new Soldier(true)
  return source(
    Array.from({ length: 900 }, (_, t) =>
      s.step(t, { ...idle, fire: (t >= 120 && t < 216) || (t >= 420 && t < 516) }),
    ),
  )
}
const quiet = source(Array(900).fill(START))
const fight = (t: number, dodge = true, start = 600) => ({
  ...idle,
  x: dodge && t >= 648 && t < 672 ? 1 : 0,
  fire: t >= start,
})
for (const size of [30, 50] as Size[]) {
  const plan = form(size, train())
  it.each([30, 60, 120, 0])('real ' + size + ' at %i fps', (fps) => {
    const b = new Sortie(plan),
      clock = new Clock(0)
    for (let i = 0, now = 0; !b.end; i++)
      clock.advance((now += fps ? 1000 / fps : [11, 92, 25, 277][i % 4]), () => {
        b.step(fight(b.tick))
        return !b.end
      })
    expect(b.breaks).toEqual([204, 504])
    expect(b.frames[504].hp).toBe(25)
    expect(b.frames[672].p.x).toBeCloseTo(2)
    expect(b.frames[684].hp).toBe(25)
    expect(
      b.frames.flatMap((a) => a.events).filter((e) => e.type === 'shot' && e.shot.actor),
    ).toHaveLength(size * 16)
    expect([b.end, b.film().lastTick]).toEqual(['VICTORY', 708])
    expect(b.film().plan.sources).toHaveLength(1)
  })
  it('one silent slot ' + size, () => {
    const target = size === 30 ? 'A01' : 'E10',
      g = size === 30 ? 0 : 4
    const altered = assign(plan, target, quiet)
    const b = new Sortie(altered)
    while (!b.end) b.step(idle)
    expect(b.towers).toEqual([0, 0, 0, 0, 0].map((_, i) => (g === i ? 80 : 0)))
    expect(b.film().lastTick).toBe(300)
    expect(forecast(assign(altered, target)).totals).toEqual(forecast(plan).totals)
    expect(plan.sources).toHaveLength(1)
    const squad = assign(altered, 'B', quiet)
    expect(forecast(squad).totals[1]).toEqual([0, 0])
    expect(forecast(altered).totals[1][0]).toBe((size * 8) / 5)
  })
  it('death and last shot ' + size, () => {
    for (const [start, expected] of [
      [600, 684],
      [791, 899],
      [756, 864],
    ]) {
      const b = new Sortie(plan)
      while (!b.end)
        b.step({
          ...fight(b.tick, start !== 600, start),
          x:
            start === 600
              ? 0
              : (b.tick >= 648 && b.tick < 672) || (start === 791 && b.tick >= 820 && b.tick < 844)
                ? 1
                : 0,
        })
      expect(b.film().lastTick).toBe(expected)
      expect(b.end).toBe(start === 600 ? 'DEATH' : 'VICTORY')
      if (expected === 864) expect(b.frames[864].laser).toBeUndefined()
    }
  })
}
it('boundary, wrong channel, miss and overkill', () => {
  expect([119, 120, 299, 300, 419, 420, 599, 600].map(windowAt)).toEqual([
    -1, 0, 0, -1, -1, 1, 1, -1,
  ])
  expect(trace({ ...commander, x: 8 }).target).toBe(3)
  expect(trace({ ...commander, x: 4 }).target).toBe(-1)
  const test = (a: number, b: number) => {
    const s = new Soldier(true)
    const p = form(
      30,
      source(
        Array.from({ length: 900 }, (_, t) =>
          s.step(t, { ...idle, fire: (t >= a && t < 300) || (t >= b && t < 600) }),
        ),
      ),
    )
    const run = new Sortie(p)
    while (!run.end) run.step(fight(run.tick))
    return run
  }
  expect(test(215, 515).breaks).toEqual([299, 599])
  expect(test(216, 515).tick).toBe(301)
  expect(test(215, 516).tick).toBe(601)
  expect(test(120, 420).groups[0][0].damage).toBe(480)
})
it('50 independent tapes, isolated archive, score tie break and backup validation', async () => {
  let f = form(50, train())
  for (const slot of f.slots.slice(1)) f = assign(f, slot.id, train())
  validateFormation(f)
  const b = new Sortie(f)
  while (!b.end) b.step(fight(b.tick))
  const film = b.film()
  expect(film.plan.sources.length).toBe(50)
  f = assign(f, 'E10', quiet)
  expect(film.plan.overrides.E10).not.toBe(f.overrides.E10)
  const catalog = blank()
  catalog.formations = [f]
  catalog.legion = 50
  const score = { id: b.id, mode: 7, round: 1, date: 1, won: true, ticks: 708, impacts: 3 }
  catalog.history = [score, { ...score, id: 'a'.repeat(32), impacts: 2 }]
  catalog.index = [{ ...score, favorite: true, version: 1, bytes: 1, refs: [1] }]
  const data: Backup = { app: 'ECHO_ARMY', catalog, films: [film], include: true }
  const restored = decode(await encode(data).text())
  const other = blank()
  other.history.push({ ...score, id: 'b'.repeat(32), mode: 0, round: 2, ticks: 348 })
  merge(other, restored, true, true)
  merge(other, restored, true, true)
  expect(other.formations).toHaveLength(1)
  expect(other.history).toHaveLength(3)
  expect(other.index).toHaveLength(1)
  expect(progress(other, 0).best?.ticks).toBe(348)
  expect(progress(other, 7).best?.impacts).toBe(2)
  expect(other.formations![0].slots[49].id).toBe('E10')
  expect(restored.films[0].lastTick).toBe(708)
  other.formations![0].size = 30
  expect(() => validateFormation(other.formations![0])).toThrow()
}, 15000)
