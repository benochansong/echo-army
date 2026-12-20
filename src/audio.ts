import type { Signal } from './simulation'

export class Sound {
  muted = false
  private ctx?: AudioContext
  private master?: GainNode
  start() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.connect(this.ctx.destination)
      }
      this.master!.gain.value = this.muted ? 0 : 0.35
      void this.ctx.resume().catch(() => {})
    } catch {
      /* Web Audio is optional. */
    }
  }
  toggle() {
    this.muted = !this.muted
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.35
  }
  private tone(a: number, b: number, duration: number, wave: OscillatorType = 'sine', delay = 0) {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime + delay,
      osc = this.ctx.createOscillator(),
      gain = this.ctx.createGain()
    osc.type = wave
    osc.frequency.setValueAtTime(a, t)
    osc.frequency.exponentialRampToValueAtTime(b, t + duration)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.21, t + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain).connect(this.master)
    osc.start(t)
    osc.stop(t + duration)
  }
  play(event: Signal) {
    switch (event.type) {
      case 'alarm':
        if (event.phase === 2) this.tone(860, 1400, 0.32, 'triangle')
        else this.tone(event.wave ? 450 : 320, 650, 0.29)
        break
      case 'slam':
        this.tone(110, 26, 0.38, 'sawtooth')
        break
      case 'gate':
        this.tone(170, 45, 0.24, 'sawtooth')
        break
      case 'power':
        this.tone(420, 1040, 0.28)
        break
      case 'outage':
        this.tone(650, 150, 0.25)
        break
      case 'cue': {
        const f = [523, 659, 784][event.index]
        this.tone(f, f, 0.17)
        break
      }
      case 'chord':
        for (const f of [523, 659, 784]) this.tone(f, f, 0.7, 'triangle')
        break
      case 'warning':
        this.tone(1610, 1880, 0.12)
        break
      case 'laser':
        this.tone(980, 65, 0.34, 'sawtooth')
        break
      case 'impact':
        this.tone(165, 38, 0.29, 'square')
        break
      case 'shot':
        if (event.shot.hit === 'wall') this.tone(145, 32, 0.19, 'triangle', 0.02)
        this.tone(280, 32, 0.115, 'sawtooth')
        if (event.shot.hit === 'shield' || event.shot.hit === 'armor')
          this.tone(1340, 535, 0.2, 'sine', 0.018)
        if (event.shot.hit === 'core' || event.shot.hit === 'weak')
          this.tone(105, 45, 0.18, 'square', 0.015)
        break
      case 'count':
        this.tone(880, 860, 0.2)
        break
      case 'unlock':
        this.tone(377, 1200, 0.33, 'triangle')
        break
      case 'lock':
        this.tone(512, 160, 0.22)
        break
      case 'rewind':
        this.tone(1460, 66, 0.59, 'triangle')
        this.tone(270, 990, 0.47)
        break
      case 'won':
        ;[392, 494, 587, 784, 988].forEach((f, i) => this.tone(f, f, 0.62, 'triangle', i * 0.115))
        break
      case 'lost':
        this.tone(220, 55, 0.85, 'triangle')
        break
    }
  }
}
