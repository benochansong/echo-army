import type { Movie, Event } from './legion'
import type { Film } from './archive'
import { HZ, REWIND } from './rules'
import type { Fact } from './feedback'

export class Playback<F extends Movie = Film> {
  index: number
  all = false
  position = 0
  speed = 1
  auto = true
  slow = true
  playing = false
  stage: 'combat' | 'gap' | 'finale' | 'end' = 'combat'
  extra = 0
  reduced = false
  a = -1
  b = -1
  looping = false
  private initial = true
  constructor(readonly films: readonly F[]) {
    this.index = films.length - 1
  }
  get film() {
    return this.films[this.index]
  }
  get tick() {
    return Math.min(this.film.lastTick, Math.floor(this.position))
  }
  get rate() {
    return this.auto &&
      this.slow &&
      this.speed === 1 &&
      this.stage === 'combat' &&
      this.film.endReason === 'VICTORY' &&
      this.film.missionId !== 'relay' &&
      this.position >= this.film.lastTick - 30 &&
      this.position < this.film.lastTick
      ? 0.5
      : this.speed
  }
  get finale() {
    return this.film.missionId === 'chronos' ? (this.reduced ? 0.38 : 2.2) : 0.47
  }
  select(index: number) {
    this.all = index === -1
    this.index = Math.max(0, index)
    this.a = this.b = -1
    this.looping = false
    this.seek(0)
    this.initial = true
  }
  seek(t: number) {
    this.playing = false
    this.position = Math.max(0, Math.min(this.film.lastTick, Math.floor(t)))
    this.stage = 'combat'
    this.extra = 0
    this.initial = false
  }
  loop() {
    if (this.a < 0 || this.b <= this.a) return false
    this.all = false
    this.looping = !this.looping
    if (this.looping) {
      this.seek(this.a)
      this.initial = true
    }
    return true
  }
  start() {
    if (this.stage === 'end') {
      if (this.all) this.index = 0
      this.seek(0)
      this.initial = true
    }
    if (this.looping && (this.tick < this.a || this.tick > this.b)) {
      this.seek(this.a)
      this.initial = true
    }
    this.playing = true
  }
  skip() {
    this.stage = 'end'
    this.extra = this.finale
    this.playing = false
  }
  advance(
    seconds: number,
    emit: (e: Fact | Event) => void = () => {},
    transition: (kind: 'wrap' | 'gap' | 'pulse' | 'round') => void = () => {},
  ) {
    const dispatch = () => {
      for (const e of this.film.frames[this.tick].events) if (e.type !== 'rewind') emit(e)
    }
    if (!this.playing) return
    if (this.initial) {
      dispatch()
      this.initial = false
    }
    while (this.playing) {
      const rate = this.rate
      if (this.stage === 'gap' || this.stage === 'finale') {
        const gap = this.stage === 'gap',
          limit = gap ? REWIND / HZ : this.finale,
          used = Math.min(seconds * rate, limit - this.extra)
        if (
          !gap &&
          this.film.missionId === 'chronos' &&
          this.extra < 1.1 &&
          this.extra + used >= 1.1
        )
          transition('pulse')
        this.extra += used
        if (this.extra < limit - 1e-9) break
        seconds = Math.max(0, seconds - used / rate)
        if (!gap) {
          this.skip()
          break
        }
        this.index++
        this.stage = 'combat'
        this.position = this.extra = 0
        transition('round')
        dispatch()
        continue
      }
      if (!this.looping && this.position >= this.film.duration) {
        if (this.all && this.index < this.films.length - 1) {
          this.stage = 'gap'
          transition('gap')
        } else if (this.film.endReason === 'VICTORY') this.stage = 'finale'
        else {
          this.stage = 'end'
          this.playing = false
        }
        continue
      }
      const next = Math.floor(this.position) + 1,
        dt = (next - this.position) / (HZ * rate)
      if (seconds + 1e-10 < dt) {
        this.position += seconds * HZ * rate
        break
      }
      seconds = Math.max(0, seconds - dt)
      this.position = next
      if (this.looping && next > this.b) {
        this.position = this.a
        transition('wrap')
      }
      if (this.position <= this.film.lastTick) dispatch()
    }
  }
}
