import * as T from 'three'
import { letters, type Movie } from './legion'
import { bastion } from './bastion'
import type { Arena } from './arena'
import type { Sound } from './audio'
import type { Text } from './text'
import { settings } from './feedback'
import { Playback } from './replay'
import { Screening, Orbit, reason } from './replayScene'
import './player.css'
const time = (t: number) => (t / 60).toFixed(2) + 's'
const options = (items: string[]) =>
  items.map((s, i) => '<option value="' + i + '">' + s + '</option>').join('')
export class Player {
  private root = document.createElement('section')
  private view = document.createElement('div')
  private bar = document.createElement('div')
  private ui = document.createElement('div')
  private c?: Playback<Movie>
  private scene?: Screening
  private last = 0
  private mode = 0
  private actor = 0
  private ratio = 0
  private orbit = new Orbit()
  private clean = false
  keys = new Set<string>()
  get active() {
    return !!this.c
  }
  constructor(
    private renderer: T.WebGLRenderer,
    private arena: Arena,
    private audio: Sound,
    private text: () => Text,
    private exit: () => void,
  ) {
    this.root.id = 'replay'
    this.root.hidden = true
    this.view.id = 'screen'
    this.view.tabIndex = 0
    this.bar.id = 'transport'
    this.ui.id = 'director'
    this.root.append(this.ui, this.view, this.bar)
    document.body.append(this.root)
    this.view.onpointerdown = (e) => {
      this.view.focus()
      this.view.setPointerCapture(e.pointerId)
    }
    this.view.onpointermove = (e) => {
      if (this.mode === 3 && this.view.hasPointerCapture(e.pointerId)) {
        this.orbit.angle -= e.movementX * 0.008
        this.orbit.height = T.MathUtils.clamp(this.orbit.height + e.movementY * 0.055, 3, 36)
        this.draw()
      }
    }
    this.view.onwheel = (e) => {
      if (this.mode === 3) {
        e.preventDefault()
        this.orbit.radius = T.MathUtils.clamp(this.orbit.radius + e.deltaY * 0.02, 2, 48)
        this.draw()
      }
    }
    this.root.onclick = (e) => {
      const button = (e.target as Element).closest('button')
      if (!button) return
      this.action(button.id)
    }
    this.root.onchange = (e) => {
      const el = e.target as HTMLSelectElement,
        n = Number(el.value),
        c = this.c!
      switch (el.id) {
        case 'loops':
          this.pause()
          c.select(n)
          this.actor = 0
          this.restore()
          break
        case 'shotView':
          this.mode = n
          break
        case 'squadFollow':
          if (c.film.missionId === 'legion') {
            this.actor = n < 0 ? 0 : (n * c.film.plan.size) / 5 + 1
            this.mode = 2
          }
          break
        case 'subject':
          this.mode = 2
          this.actor = n
          break
        case 'format':
          this.ratio = n
          break
        case 'rate':
          c.speed = n
          c.slow = false
          break
        case 'events':
          if (n >= 0) this.seek(n)
          break
        default:
          return
      }
      this.refresh()
      this.view.focus()
    }
  }
  open(films: readonly Movie[]) {
    if (!films.length) return
    this.c = new Playback(films)
    this.mode = this.actor = this.ratio = 0
    this.orbit = new Orbit()
    this.root.hidden = false
    document.body.classList.add('screening')
    this.audio.start()
    this.audio.clear()
    this.restore()
    this.refresh()
    this.view.focus()
  }
  private close() {
    this.pause()
    this.arena.reset()
    this.root.hidden = true
    if (this.c?.film.missionId === 'legion') bastion.setPlan()
    this.c = this.scene = undefined
    document.body.classList.remove('screening')
    this.ui.replaceChildren()
    this.bar.replaceChildren()
    this.view.replaceChildren()
    this.exit()
  }
  pause() {
    if (this.c) this.c.playing = false
    this.audio.clear()
    this.keys.clear()
    this.last = 0
    this.draw()
  }
  private restore() {
    const c = this.c!
    this.arena.reset()
    if (c.film.missionId === 'legion') return
    for (let i = Math.max(0, c.tick - 16); i <= c.tick; i++)
      for (const e of c.film.frames[i].events) if (e.type === 'shot') this.arena.fire(e.shot, i + 1)
  }
  private seek(t: number) {
    this.pause()
    this.c!.seek(t)
    this.restore()
    this.draw()
  }
  private action(id: string) {
    const c = this.c!
    if (id === 'leaveFilm' && !this.clean) return this.close()
    if (id === 'hideFilm' || id === 'leaveFilm') {
      this.clean = !this.clean
      document.body.classList.toggle('clean', this.clean)
    } else if (id === 'playFilm') {
      if (c.playing) this.pause()
      else {
        this.audio.start()
        c.start()
        this.restore()
        this.last = performance.now()
      }
    } else if (id === 'slowFilm') c.slow = !c.slow
    else if (id === 'skipFilm') {
      this.pause()
      c.skip()
    } else if (id === 'inFilm' || id === 'outFilm') {
      c.looping = false
      if (id === 'inFilm') c.a = c.tick
      else c.b = c.tick
    } else if (id === 'repeatFilm') {
      if (!c.loop()) {
        this.node('message').textContent = this.text().cin.invalid
        return
      }
      this.audio.clear()
      this.restore()
    }
    this.refresh()
    this.view.focus()
  }
  key(e: KeyboardEvent) {
    const k = e.code,
      c = this.c!
    if (k === 'Tab') {
      if (document.activeElement !== this.view || e.shiftKey) return
      this.actor =
        (this.actor + 1) %
        (c.film.missionId === 'legion' ? c.film.plan.size + 1 : c.film.start.length)
      this.mode = 2
    } else if (e.target instanceof HTMLSelectElement && k !== 'Escape') return
    else if (k === 'ArrowRight' || k === 'ArrowLeft')
      this.seek(c.tick + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 60 : 1))
    else if (k === 'Home' || k === 'End') this.seek(k === 'Home' ? 0 : c.film.lastTick)
    else if (e.repeat) return
    else if (/^Digit[1-4]$/.test(k)) this.mode = +k.slice(-1) - 1
    else if (/^Key[QEWASD]$/.test(k)) this.keys.add(k)
    else if (k === 'KeyR') this.orbit = new Orbit()
    else {
      const id = (
        {
          Space: 'playFilm',
          KeyI: 'inFilm',
          KeyO: 'outFilm',
          KeyH: 'hideFilm',
          Escape: 'leaveFilm',
        } as Record<string, string>
      )[k]
      if (!id) return
      e.preventDefault()
      this.action(id)
      return
    }
    e.preventDefault()
    if (!k.startsWith('Arrow') && k !== 'End' && k !== 'Home') this.refresh()
  }
  private node(id: string) {
    return this.root.querySelector<HTMLElement>('#' + id)!
  }
  refresh() {
    const c = this.c!,
      f = c.film,
      t = this.text(),
      l = t.cin
    c.auto = this.mode === 0
    const army = f.missionId === 'legion' ? f.plan : undefined
    const group = army && this.actor ? army.slots[this.actor - 1].g : -1
    this.ui.innerHTML = `<button id="leaveFilm">‹ ${t.back}</button><strong>ECHO REPLAY</strong>
 <select id="loops"><option value="-1">${l.all}</option>${options(c.films.map((r) => t.loop + ' ' + r.roundId))}</select>
 <select id="shotView">${options(l.cams.map((s, i) => i + 1 + ' · ' + s))}</select>
 ${army ? '<select id="squadFollow"><option value="-1">' + t.you + '</option>' + options([...letters]) + '</select>' : ''}
 <select id="subject">${f.missionId === 'legion' ? '<option value="0">' + t.you + '</option>' + f.plan.slots.map((s, i) => (s.g === group ? '<option value="' + (i + 1) + '">' + s.id + '</option>' : '')).join('') : options(f.start.map((_, i) => (i ? 'E' + i : t.you)))}</select>
 <label>${l.frame} <select id="format">${options(['16:9', '9:16', '1:1'])}</select></label>`
    if (army) {
      this.node('loops').hidden = true
      ;(this.node('squadFollow') as HTMLSelectElement).value = String(group)
    }
    this.view.innerHTML = '<b id="readout"></b><strong id="gap"></strong>'
    this.bar.innerHTML = `<div><output id="stamp"></output><span id="message"></span><button id="hideFilm">${l.hint}</button></div>
 <input aria-label="${t.replay}" id="filmTime" type="range" min="0" max="${f.lastTick}" step="1">
 <div><button id="playFilm"></button><select id="rate">${[0.25, 0.5, 1, 2].map((v) => '<option value="' + v + '">' + v + '×</option>').join('')}</select>
 <button id="slowFilm" aria-pressed="${c.slow}">${l.slow}</button>
 <button id="inFilm">I · ${c.a < 0 ? '—' : time(c.a)}</button><button id="outFilm">O · ${c.b < 0 ? '—' : time(c.b)}</button>
 <button id="repeatFilm" aria-pressed="${c.looping}">↻ ${l.repeat}</button>
 <select id="events"><option value="-1">${l.events} · ${f.markers.length}</option>${f.markers.map((e) => '<option value="' + e.tick + '">' + time(e.tick) + ' · ' + (army && e.type === 'break' ? '◆' : e.type === 'lost' ? t.lost : e.type === 'warning' ? '⚠' : l[e.type as keyof typeof l]) + (e.type === 'break' ? (army ? ' ' + letters[e.part] : e.part ? ' R' : ' L') : '') + '</option>').join('')}</select>
 <button id="skipFilm">${t.skip}</button></div>`
    for (const [k, v] of Object.entries({
      loops: c.all ? -1 : c.index,
      shotView: this.mode,
      subject: this.actor,
      format: this.ratio,
      rate: c.speed,
    }))
      (this.node(k) as HTMLSelectElement).value = String(v)
    this.node('filmTime').oninput = (e) => this.seek(+(e.target as HTMLInputElement).value)
    this.node('message').textContent =
      c.b >= 0 && c.a >= c.b ? l.invalid : this.mode === 3 ? l.free : ''
    this.draw()
  }
  frame(now: number) {
    const c = this.c!,
      dt = this.last ? Math.max(0, (now - this.last) / 1000) : 0
    this.last = now
    if (!c.playing && !(this.keys.size && this.mode === 3)) return
    if (this.mode === 3) this.orbit.move(this.keys, Math.min(dt, 0.1))
    this.audio.frame()
    c.reduced = settings.reduced
    const before = c.index
    c.advance(
      dt,
      (e) => {
        if (e.type === 'shot' && c.film.missionId !== 'legion') this.arena.fire(e.shot, e.tick + 1)
        const p =
          e.type === 'shot'
            ? e.shot.origin
            : e.type === 'break'
              ? { x: e.part ? 6 : -6, z: -3 }
              : undefined
        const pan =
          p && this.camera
            ? T.MathUtils.clamp(this.stereo.set(p.x, 1, p.z).project(this.camera).x, -1, 1)
            : undefined
        this.audio.play(
          e.type === 'won' && c.film.missionId === 'chronos' ? { type: 'finish' } : e,
          pan,
          c.film.missionId === 'legion' && e.type === 'shot' && e.shot.actor
            ? e.tick + 'g' + c.film.plan.slots[e.shot.actor - 1].g
            : undefined,
          c.film.missionId === 'legion' && e.type === 'shot' && e.shot.actor
            ? this.audio.volleySize(c.film.frames[e.tick].events, c.film.plan.size, e.shot.actor)
            : 1,
        )
      },
      (kind) => {
        if (kind === 'pulse') this.audio.play({ type: 'detonate' })
        else {
          this.audio.clear()
          this.arena.reset()
          if (kind === 'gap') this.audio.play({ type: 'rewind' })
        }
      },
    )
    if (before !== c.index) {
      this.actor = 0
      this.refresh()
    } else this.draw()
  }
  private stereo = new T.Vector3()
  private camera?: T.Camera
  private draw() {
    const c = this.c
    if (!c) return
    const f = c.film,
      t = this.text(),
      r = this.renderer
    const ratio = [16 / 9, 9 / 16, 1][this.ratio],
      height = Math.min(innerHeight - (this.clean ? 0 : 198), innerWidth / ratio),
      width = height * ratio
    const x = (innerWidth - width) / 2,
      y = (innerHeight - height) / 2 + (this.clean ? 0 : 39)
    Object.assign(this.view.style, {
      left: x + 'px',
      bottom: y + 'px',
      width: width + 'px',
      height: height + 'px',
    })
    if (f.missionId === 'legion') {
      const end = c.stage === 'finale' || c.stage === 'end' ? Math.min(1, c.extra / c.finale) : 0
      this.camera = bastion.replay(f, c.tick, this.mode, this.actor, ratio, this.orbit, end)
      r.clear()
      r.setViewport(x, y, width, height)
      r.setScissor(x, y, width, height)
      r.setScissorTest(true)
      try {
        bastion.render(r, this.camera, c.tick, f.frames, -1, undefined, end, this.actor)
      } finally {
        r.setScissorTest(false)
        r.setViewport(0, 0, innerWidth, innerHeight)
      }
      const a = f.frames[c.tick]
      this.node('readout').textContent =
        (this.actor ? f.plan.slots[this.actor - 1].id : t.you) +
        ' · HP ' +
        a.hp +
        ' · ◈ ' +
        a.core +
        ' · ' +
        a.towers.join('/')
    } else {
      if (this.scene?.film !== f) this.scene = new Screening(f)
      const s = this.scene,
        a = s.sample(c),
        m = s.m
      this.camera = s.camera(ratio, this.mode, this.actor, this.orbit, c)
      r.clear()
      r.setViewport(x, y, width, height)
      r.setScissor(x, y, width, height)
      r.setScissorTest(true)
      try {
        const cinema = m.phase === 'won' ? c.extra : 0
        this.arena.draw(r, m, Math.min(1, cinema / 0.47), cinema, this.camera, a)
      } finally {
        r.setScissorTest(false)
        r.setViewport(0, 0, innerWidth, innerHeight)
      }
      const id = this.actor,
        why = reason(a, id)
      const end = a.deaths?.[id] ?? a.ended?.[id] ?? a.relay?.blocks[id]?.tick
      const p = a.relay?.blocks[id]?.pose ?? f.frames[end ?? c.tick]?.actors[id]
      this.node('readout').textContent =
        (id ? 'E' + id : t.you) +
        ' · ' +
        (why
          ? t.cin[why] + (p ? ' @ ' + p.x.toFixed(1) + ', ' + p.z.toFixed(1) : '')
          : a.health
            ? 'HP ' + a.health[id]
            : '') +
        '   ' +
        (a.boss
          ? a.boss.hp.join(' / ')
          : a.relay
            ? a.relay.frame.charge.join(' / ')
            : a.strike
              ? ''
              : '◈ ' + a.hp)
    }
    this.node('stamp').textContent =
      (f.missionId === 'legion' ? 'LEGION ' + f.plan.size : t.loop + ' ' + f.roundId) +
      '   ' +
      time(c.position) +
      ' / ' +
      time(f.duration) +
      '    ' +
      c.rate +
      '×'
    this.node('gap').textContent = c.stage === 'gap' ? t.rewind : ''
    const play = this.node('playFilm'),
      label = c.playing ? 'Ⅱ ' + t.pause : '▶ ' + t.cin.play
    if (play.textContent !== label) play.textContent = label
    this.node('skipFilm').hidden = c.stage !== 'finale'
    ;(this.node('filmTime') as HTMLInputElement).value = String(c.tick)
  }
}
