import { it, expect } from 'vitest'
import { Mission } from '../src/simulation'
import { Playback } from '../src/replay'
import { Screening } from '../src/replayScene'
const idle = { x: 0, z: 0, aim: null, fire: true }
it('six loops, crossing rewind once, 899 and exact interval dispatch', () => {
  const m = new Mission()
  m.start()
  m.advance(94000, () => idle)
  const films = m.archive.rounds
  expect(films.map((f) => f.frames.length)).toEqual(Array(6).fill(900))
  expect(films[5].frames[899].actors.length).toBe(6)
  const p = new Playback(films)
  p.select(-1)
  p.start()
  let gaps = 0
  p.advance(
    93,
    () => {},
    (k) => {
      if (k === 'gap') gaps++
    },
  )
  expect([p.index, p.tick, p.position, gaps, p.playing]).toEqual([5, 899, 900, 5, false])
  p.a = 396
  p.b = 468
  expect(p.loop()).toBe(true)
  p.start()
  const ticks: number[] = []
  p.advance(73 / 60, (e) => {
    if (e.type === 'shot' && !e.shot.actor) ticks.push(e.tick)
  })
  expect(ticks).toEqual([396, 408, 420, 432, 444, 456, 468, 396])
  expect(p.tick).toBe(396)
  p.seek(468)
  p.start()
  p.advance(1 / 60, (e) => {
    if (e.type === 'shot' && !e.shot.actor) ticks.push(e.tick)
  })
  expect(ticks.length).toBe(9)
  p.a = p.b
  expect(p.loop()).toBe(false)
  m.start()
  expect(m.archive.rounds.length).toBe(0)
})
it('each event once at every speed, frozen world and edit isolation', () => {
  const m = new Mission()
  m.start()
  m.advance(31200, () => idle)
  m.pause()
  m.replace(
    1,
    m.recordings[0].map((p) => ({ ...p, fired: false })),
    31200,
  )
  m.advance(46200, () => idle)
  const films = m.archive.rounds
  expect(films.map((f) => f.frames[0].actors[1]?.fired)).toEqual([undefined, true, false])
  expect(Object.isFrozen(films[0].frames[0].actors[0])).toBe(true)
  for (const fps of [30, 60, 120])
    for (const speed of [0.25, 0.5, 1, 2]) {
      const p = new Playback(films.slice(0, 1))
      p.speed = speed
      p.start()
      const keys: string[] = []
      for (let i = 0; i < (15 * fps) / speed; i++) p.advance(1 / fps, (e) => keys.push(e.key))
      expect(keys).toEqual(p.film.events.filter((e) => e.type !== 'rewind').map((e) => e.key))
      expect(p.tick).toBe(899)
      const scene = new Screening(p.film)
      p.seek(-1)
      scene.sample(p)
      expect(scene.m.actors[0].fired).toBe(true)
    }
})
