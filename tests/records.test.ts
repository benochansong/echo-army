import { it, expect } from 'vitest'
import { Mission } from '../src/simulation'
import {
  blank,
  checkpoint,
  decode,
  encode,
  merge,
  modes,
  progress,
  resumeData,
  validateFilm,
  type Backup,
} from '../src/records'
const fire = { fire: true, x: 0, z: 0, aim: { x: 0, z: 0 } }
const idle = { ...fire, fire: false }
function backup(m: Mission): Backup {
  const catalog = blank(),
    cp = checkpoint(m)
  cp.refs = m.archive.rounds.map((r) => r.roundId)
  catalog.checkpoints.push(cp)
  return { app: 'ECHO_ARMY', include: false, catalog, films: [...m.archive.rounds] }
}
it('short fatal tape, inactive slot and undo survive checkpoint encoding', async () => {
  const m = new Mission()
  m.start(0, true)
  m.advance(8500, () => fire)
  const data = decode(await encode(backup(m)).text()),
    cp = data.catalog.checkpoints[0]
  expect(cp.tapes[0].poses).toHaveLength(469)
  const n = new Mission()
  n.start(0, true, resumeData(cp, data.films))
  expect(n.recordings[0].endReason).toBe('DEATH')
  n.advance(7850, () => ({ ...idle, x: 1 }))
  expect(n.actors[1]).toBeUndefined()
  n.pause()
  expect(
    n.replace(
      1,
      Array.from({ length: 900 }, () => ({ x: 0, z: 8, dx: 0, dz: -1, fired: false })),
      8000,
    ),
  ).toBe(true)
  const other = decode(await encode(backup(n)).text())
  n.start(0, true, resumeData(other.catalog.checkpoints[0], other.films))
  n.pause()
  expect(n.recordings[0]).toHaveLength(900)
  expect(n.undo(8100)).toBe(true)
  expect(n.recordings[0]).toHaveLength(469)
  expect(n.archive.rounds[0].frames[468].actors[0].fired).toBe(true)
})
it('all missions preserve first round and mission ids', () => {
  for (const mode of modes) {
    const m = new Mission()
    m.start(0, mode)
    m.advance(15500, () => idle)
    const f = m.archive.rounds[0]
    validateFilm(f, m.archive.run, 1, modes.indexOf(mode))
    const data = decode(JSON.stringify(backup(m)))
    expect(data.films[0].missionId).toBe(mode)
  }
})
it('unique history ranks loops before ticks and keeps earliest tie', () => {
  const c = blank(),
    other = blank()
  other.history = [
    [3, 468],
    [2, 480],
    [2, 480],
    [6, 900],
  ].map(([round, ticks], i) => ({
    round,
    ticks,
    mode: 2,
    won: i < 3,
    id: String(i).padStart(32, '0'),
    date: 100 + i,
  }))
  const b: Backup = { app: 'ECHO_ARMY', catalog: other, films: [], include: false }
  merge(c, b, false, false)
  merge(c, b, false, false)
  expect(progress(c, 2)).toMatchObject({ wins: 3, losses: 1, best: other.history[1] })
  expect(progress(c, 3).wins).toBe(0)
})
it('rejects truncated, incompatible, out of range and dangling records', () => {
  const m = new Mission()
  m.start()
  m.advance(15000, () => fire)
  const raw = JSON.stringify(backup(m))
  expect(() => decode(raw.slice(0, -1))).toThrow()
  for (const mutate of [
    (b: Backup) => b.catalog.format++,
    (b: Backup) => b.films.pop(),
    (b: Backup) => b.catalog.checkpoints[0].tapes[0].slot++,
    (b: Backup) =>
      Object.assign((b.films[0] as import('../src/archive').Film).frames[1].actors[0], { x: 13 }),
    (b: Backup) => (b.films[0] as import('../src/archive').Film).events.reverse(),
  ]) {
    const b = JSON.parse(raw)
    mutate(b)
    expect(() => decode(JSON.stringify(b))).toThrow()
  }
})

it('v1 manual preferences survive without auto and reject future formats', () => {
  const m = new Mission()
  m.start(0, false)
  const data = backup(m)
  data.catalog.settings = {
    quality: 2, muted: true, lang: 'ko', shake: false, reduced: true, selected: 0, volume: 0.3,
  }
  const destination = blank()
  merge(destination, decode(JSON.stringify(data)), true, true)
  expect(destination.settings).toEqual(data.catalog.settings)
  const saved = JSON.stringify(destination)
  data.catalog.format++
  expect(() => merge(destination, decode(JSON.stringify(data)), true, true)).toThrow()
  expect(JSON.stringify(destination)).toBe(saved)
})
