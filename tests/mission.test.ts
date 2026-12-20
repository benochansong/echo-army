import { describe, expect, it } from 'vitest'
import { CORE, Mission, rayDistance, type Input, type Signal } from '../src/simulation'

const idle: Input = { x: 0, z: 0, aim: CORE, fire: false }
function route(t: number, side: number, start = Infinity, end = 900): Input {
  return {
    x: t < 72 ? side : 0,
    z: t >= 72 && t < 168 ? -1 : 0,
    aim: CORE,
    fire: t >= start && t < end,
  }
}
function first(signals: Signal[] = [], start = 240, end = 480) {
  const m = new Mission((s) => signals.push(s))
  m.start()
  m.advance(15000, () => route(m.tick, -1, start, end))
  expect(m.phase).toBe('rewind')
  expect(m.hp).toBe(100)
  expect(m.pads).toEqual([true, false])
  m.advance(15600, () => idle)
  return m
}

describe('Twin Lock', () => {
  it('blocks an entire burst even with multiple allies on A', () => {
    const events: Signal[] = []
    const m = first(events)
    expect(events.filter((e) => e.type === 'shot' && e.shot.hit === 'shield')).toHaveLength(20)
    expect(Object.isFrozen(m.recordings[0]) && Object.isFrozen(m.recordings[0][0])).toBe(true)
    m.advance(25600, () => route(m.tick, -1, 240))
    expect(m.hp).toBe(100)
    expect(m.unlocked).toBe(false)
    expect(m.actors[0].x).toEqual(m.actors[1].x)
  })

  it('recomputes E1 shots for a silent player on B', () => {
    const events: Signal[] = []
    const m = first(events)
    const hits: number[] = []
    while (m.active) {
      m.step(route(m.tick, 1))
      if (m.actors[1].fired) hits.push(m.tick - 1)
    }
    expect(hits).toEqual(Array.from({ length: 10 }, (_, i) => 240 + 12 * i))
    expect(m.phase).toBe('won')
    expect(m.tick - 1).toBe(348)
    expect(m.archive.rounds.at(-1)?.lastTick).toBe(348)
    expect(m.damage).toEqual({ player: 0, echoes: 100 })
    m.step(idle)
    expect(m.tick).toBe(349)
  })

  it('relocks, preserves damage, then resets at the next round', () => {
    const m = first([], 240, 330)
    while (m.tick <= 240) m.step(route(m.tick, 1))
    expect(m.hp).toBe(90)
    while (m.tick < 264) m.step({ ...idle, x: 1 })
    expect(m.unlocked).toBe(false)
    expect(m.hp).toBe(80)
    m.step(idle)
    expect(m.hp).toBe(80)
    while (m.tick < 276) m.step({ ...idle, x: -1 })
    expect(m.unlocked).toBe(true)
    m.step(idle)
    expect(m.hp).toBe(70)
    while (m.tick < 900) m.step(idle)
    m.advance(16200, () => idle)
    expect([m.hp, m.tick, m.round, m.damage.echoes]).toEqual([100, 0, 3, 0])
    expect(m.pads).toEqual([false, false])
  })

  it.each([30, 60, 120])('keeps all shots at %i fps with a pause during each phase', (fps) => {
    const m = new Mission()
    m.start()
    let offset = 0
    for (let frame = 1; frame <= 22 * fps; frame++) {
      const now = (frame * 1000) / fps + offset
      m.advance(now, () => (m.round === 1 ? route(m.tick, -1, 240, 480) : route(m.tick, 1)))
      if (frame === 5 * fps || frame === 15 * fps + 3) {
        const snapshot = JSON.stringify([m.tick, m.recording, m.rewindLeft])
        m.pause()
        offset += 70000
        m.advance(now + 70000, () => idle)
        expect(JSON.stringify([m.tick, m.recording, m.rewindLeft])).toBe(snapshot)
        m.resume(now + 70000)
      }
    }
    expect(m.recordings[0].filter((p) => p.fired)).toHaveLength(20)
    expect([m.phase, m.tick - 1, m.damage.echoes]).toEqual(['won', 348, 100])
  })

  it('gives tick 899 priority over timeout', () => {
    const m = first([], 791, 900)
    m.advance(30600, () => route(m.tick, 1))
    expect([m.phase, m.tick, m.hp]).toEqual(['won', 900, 0])
  })

  it('limits to five echoes, loses after six loops, restarts cleanly', () => {
    const m = new Mission()
    m.start()
    m.advance(93000, () => idle)
    expect([m.phase, m.round, m.actors.length, m.tick]).toEqual(['lost', 6, 6, 900])
    m.start(120000)
    expect([m.round, m.recordings.length, m.tick, m.hp]).toEqual([1, 0, 0, 100])
    m.step({ ...idle, fire: true })
    expect(m.actors[0].fired).toBe(true)
  })

  it('normalizes movement, retains heading at zero aim and respects boundaries', () => {
    const m = new Mission()
    m.start()
    m.step({ ...idle, aim: { x: 0, z: 8 } })
    expect(m.actors[0].dz).toBe(-1)
    m.step({ ...idle, x: -1, z: -1 })
    expect(Math.hypot(m.actors[0].x, m.actors[0].z - 8)).toBeCloseTo(5 / 60)
    for (let i = 0; i < 300; i++) m.step({ ...idle, x: 1 })
    expect(m.actors[0].x).toBeLessThan(12)
    m.start()
    for (let i = 0; i < 300; i++) m.step({ ...idle, z: -1 })
    expect(m.actors[0].z).toBeGreaterThan(-4.6)
    const p = { ...m.actors[0], x: 1.4, z: 0, dx: 0, dz: -1 }
    expect(rayDistance(p)).toBeCloseTo(6)
    expect(rayDistance({ ...p, dz: 1 })).toBeNull()
    expect(rayDistance({ ...p, x: 1.401 })).toBeNull()
  })
})
