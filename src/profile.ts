import type * as T from 'three'
import type { Mission } from './simulation'
import type { Legion } from './legionUI'
import type { Player } from './player'
import type { Sound } from './audio'
import type { Arena } from './arena'
import type { Finale } from './feedback'
import { chrono } from './chronos'
import { Soldier, source, form, assign, Sortie } from './legion'
import { bastion } from './bastion'
const idle = { x: 0, z: 0, fire: false, aim: { x: 0, z: -11 } }
function boss(part: number, t: number) {
  const first = part === 1 ? 168 : 120,
    dt = t >= 360 ? t - 240 : t
  return {
    ...idle,
    x: t < 72 ? part - 1 : 0,
    aim: chrono.parts[part],
    fire: dt >= first && dt < first + (part === 1 ? 72 : 48),
  }
}
export const drive = (t: number) => ({ ...idle, x: t >= 648 && t < 672 ? 1 : 0, fire: t >= 600 })
export const bossInput = (t: number) => boss(1, t)
function testPlan(size: 30 | 50, independent: boolean) {
  const tape = () => {
    const s = new Soldier(true)
    return source(
      Array.from({ length: 900 }, (_, t) =>
        s.step(t, { ...idle, fire: (t >= 120 && t < 216) || (t >= 420 && t < 516) }),
      ),
    )
  }
  let f = form(size, tape())
  if (independent) for (const slot of f.slots.slice(1)) f = assign(f, slot.id, tape())
  return f
}
export const meter = { cpu: 0 }
export function install(
  r: T.WebGLRenderer,
  m: Mission,
  lg: Legion,
  player: Player,
  audio: Sound,
  arena: Arena,
  fx: Finale,
  refresh: () => void,
) {
  const gl = r.getContext(),
    ext = gl.getExtension('WEBGL_debug_renderer_info')
  const info = {
    gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    css: [innerWidth, innerHeight],
    dpr: devicePixelRatio,
    load: performance.now(),
  }
  let submit = 0,
    draws = 0,
    start = 0,
    last = 0,
    scene = '',
    changes = 0,
    active = false,
    stage = '',
    begin = 0
  let rows: number[][] = [],
    done: (a: unknown) => void
  const render = r.render.bind(r)
  r.render = (...args) => {
    const t = performance.now()
    render(...args)
    submit += performance.now() - t
    draws += r.info.render.calls
  }
  const choose = (id: string, value: number) => {
    const el = document.getElementById(id) as HTMLSelectElement
    el.value = String(value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const click = (id: string) => document.getElementById(id)!.click()
  Object.assign(window, {
    measure: (kind: string) =>
      new Promise((resolve) => {
        done = resolve
        scene = kind
        stage = kind
        changes = 0
        audio.start()
        if (player.active) click('leaveFilm')
        if (kind === 'A') {
          m.start(0, 'chronos')
          m.advance(31200, () => boss(m.round === 1 ? 0 : 2, m.tick))
          m.pause()
          refresh()
          m.resume(performance.now())
        } else if (kind === 'D') {
          const b = new Sortie(testPlan(50, true))
          while (!b.end) b.step(drive(b.tick))
          player.open([b.film()])
          choose('shotView', 1)
          click('playFilm')
        } else {
          lg.open(kind === 'B' ? 30 : 50, false)
          lg.plan = testPlan(lg.size, false)
          lg.layout()
          click('lgLaunch')
        }
        start = performance.now()
        last = start
        rows = []
        active = true
      }),
  })
  return {
    before() {
      if (!active) return
      submit = draws = meter.cpu = 0
      begin = performance.now()
      if (scene === 'D') {
        const time = begin - start
        if (!changes && time > 1600) {
          choose('squadFollow', 4)
          choose('subject', 50)
          changes++
        }
        if (changes === 1 && time > 3000) {
          choose('format', 1)
          changes++
        }
        if ((changes === 2 && time > 4600) || (changes === 3 && time > 6000)) {
          choose('events', changes === 2 ? 204 : 504)
          click('playFilm')
          changes++
        }
      }
    },
    after() {
      if (!active || !draws) return
      const t =
        scene === 'A'
          ? m.displayTick
          : scene === 'D'
            ? +(document.getElementById('filmTime') as HTMLInputElement).value
            : lg.battle!.tick - 1
      const end = performance.now()
      rows.push([
        begin - last,
        t,
        meter.cpu,
        submit,
        draws,
        scene === 'A' ? arena.diagnostics().particles : bastion.particles,
        audio.active,
        stage === 'fx' ? 1 : 0,
        end - begin,
        r.domElement.width,
        audio.peak(),
      ])
      last = begin
      if (scene === 'A' && fx.running) stage = 'fx'
      if (
        (scene === 'A'
          ? stage === 'fx' && !fx.running
          : scene === 'D'
            ? end - start >= 8000
            : lg.phase === 'result') ||
        end - start > 20000
      ) {
        active = false
        done({
          info,
          rows,
          t,
          win: scene === 'A' ? m.phase : scene === 'D' ? changes : lg.battle?.end,
          missed: audio.missed,
        })
      }
    },
  }
}
