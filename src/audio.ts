import type { Signal } from './simulation'

export class Sound {
  missed = 0
  private analyser?: AnalyserNode
  private samples = new Float32Array(import.meta.env.MODE === 'measure' ? 8192 : 0)
  peak() {
    if (!this.analyser) return 0
    this.analyser.getFloatTimeDomainData(this.samples)
    let v = 0
    for (let i = 0; i < this.samples.length; i++) v = Math.max(v, Math.abs(this.samples[i]))
    return v
  }
  muted = false
  volume = 0.7
  private voices = new Map<OscillatorNode, number>()
  private echoes?: GainNode
  private priority = 0
  private duckUntil = 0
  private started = 0
  private counts = new Uint8Array(5)
  private volley?: readonly Signal[]
  private weight = 1
  // Batch just the voices. All shot events remain in the replay.
  volleySize(events: readonly Signal[], size: number, actor: number) {
    if (this.volley !== events) {
      this.volley = events
      this.counts.fill(0)
      for (const e of events)
        if (e.type === 'shot' && e.shot.actor)
          this.counts[Math.floor(((e.shot.actor - 1) * 5) / size)]++
    }
    return this.counts[Math.floor(((actor - 1) * 5) / size)]
  }
  private grouped = new Set<string>()
  get active() {
    return this.voices.size
  }
  frame() {
    this.grouped.clear()
  }
  clear() {
    for (const osc of this.voices.keys()) {
      osc.disconnect()
      osc.stop()
    }
    this.voices.clear()
    this.volley = undefined
    if (this.echoes && this.ctx) {
      this.duckUntil = 0
      this.echoes.gain.cancelScheduledValues(this.ctx.currentTime)
      this.echoes.gain.value = 1
    }
    this.frame()
  }
  setVolume(value: number) {
    this.volume = value
    if (this.master) this.master.gain.value = this.muted ? 0 : value * 0.5
  }
  private ctx?: AudioContext
  private master?: GainNode
  start() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        this.master = this.ctx.createGain()
        this.master.connect(this.ctx.destination)
        this.echoes = this.ctx.createGain()
        this.echoes.connect(this.master)
        if (import.meta.env.MODE === 'measure') {
          this.analyser = this.ctx.createAnalyser()
          this.analyser.fftSize = 8192
          this.master.connect(this.analyser)
        }
      }
      this.master!.gain.value = this.muted ? 0 : this.volume * 0.5
      void this.ctx.resume().catch(() => {})
    } catch {
      /* Web Audio is optional. */
    }
  }
  toggle() {
    this.clear()
    this.muted = !this.muted
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume * 0.5
  }
  private tone(
    a: number,
    b: number,
    duration: number,
    wave: OscillatorType = 'sine',
    delay = 0,
    level = 0.21,
    pan = 0,
  ) {
    if (!this.ctx || !this.master || this.muted || this.ctx.state !== 'running') return
    if (this.voices.size >= 24) {
      let low = this.priority,
        remove: OscillatorNode | undefined
      for (const [o, v] of this.voices)
        if (v < low) {
          low = v
          remove = o
          if (!v) break
        }
      if (!remove) return
      remove.disconnect()
      remove.stop()
      this.voices.delete(remove)
    }
    const bus = this.priority === 0 && this.echoes ? this.echoes : this.master
    const t = this.ctx.currentTime + delay,
      osc = this.ctx.createOscillator(),
      gain = this.ctx.createGain()
    this.voices.set(osc, this.priority)
    this.started++
    let stereo: StereoPannerNode | undefined
    if (pan && this.ctx.createStereoPanner) {
      stereo = this.ctx.createStereoPanner()
      stereo.pan.value = pan
      gain.connect(stereo).connect(bus)
    } else gain.connect(bus)
    osc.onended = () => {
      this.voices.delete(osc)
      osc.disconnect()
      gain.disconnect()
      stereo?.disconnect()
    }
    osc.type = wave
    osc.frequency.setValueAtTime(a, t)
    osc.frequency.exponentialRampToValueAtTime(b, t + duration)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(level, t + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain)
    osc.start(t)
    osc.stop(t + duration)
  }
  play(event: Signal, screenX?: number, squad?: string, members = 1) {
    try {
      const n = this.started
      this.priority =
        event.type === 'alarm' ||
        event.type === 'warning' ||
        event.type === 'break' ||
        event.type === 'laser'
          ? 2
          : event.type === 'shot' && !event.shot.personal
            ? 0
            : 1
      if (this.priority === 2 && this.echoes && this.ctx) {
        const t = this.ctx.currentTime,
          g = this.echoes.gain
        if (t >= this.duckUntil) {
          g.cancelScheduledValues(t)
          g.setTargetAtTime(0.28, t, 0.006)
          g.setTargetAtTime(1, t + 0.26, 0.105)
          this.duckUntil = t + 0.18
        }
      }
      this.weight = Math.min(1, Math.log2(Math.max(1, members)) / 3.4)
      this.mix(event, screenX, squad)
      if (
        import.meta.env.MODE === 'measure' &&
        (event.type === 'warning' || event.type === 'alarm') &&
        this.started === n
      )
        this.missed++
    } catch {
      /* Optional sound never owns combat state. */
    }
  }
  private mix(event: Signal, screenX?: number, squad?: string) {
    switch (event.type) {
      case 'round':
        this.priority = 0
        this.tone(90, 50, 0.65, 'sine', 0, 0.05)
        break
      case 'break':
        this.tone(
          1850,
          340,
          0.22,
          'triangle',
          0,
          0.13,
          screenX ?? (event.part === 0 ? -0.68 : 0.68),
        )
        break
      case 'detonate':
        this.tone(118, 28, 0.64, 'sine', 0, 0.36)
        this.tone(185, 36, 0.26, 'triangle')
        break
      case 'finish':
        this.tone(1300, 340, 0.16, 'triangle')
        break
      case 'tracking':
        this.tone(420, 480, 0.1, 'sine', 0, 0.07)
        break
      case 'recover':
        this.tone(190, 460, 0.45, 'triangle', 0, 0.09)
        break
      case 'rearmed':
        this.tone(200, 920, 0.32, 'triangle')
        break
      case 'pad':
      case 'ui':
        this.tone(610, 810, 0.075, 'sine', 0, 0.085)
        break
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
      case 'shot': {
        const s = event.shot
        const pan = Math.max(-0.68, Math.min(0.68, screenX ?? s.origin.x / 12))
        const key =
          squad ?? (s.personal ? 'player' : pan < -0.2 ? 'left' : pan > 0.2 ? 'right' : 'center')
        if (!this.grouped.has(key)) {
          this.grouped.add(key)
          this.tone(
            s.personal ? 280 : 355 - 68 * this.weight + pan * 30,
            32,
            0.095,
            'sawtooth',
            0,
            s.personal ? 0.125 : 0.028 + 0.012 * this.weight,
            pan,
          )
        }
        const response = s.pitch === undefined ? s.hit : 'note' + s.pitch
        if (this.grouped.has(response)) return
        this.grouped.add(response)
        if (s.pitch !== undefined) {
          const f = [523, 659, 784][s.pitch]
          this.tone(f, f, 0.16, 'sine', 0, 0.14, pan)
        } else if (s.hit === 'wall') this.tone(145, 32, 0.14, 'triangle', 0, 0.1, pan)
        else if (s.hit === 'shield') this.tone(1340, 535, 0.19, 'sine', 0, 0.095, pan)
        else if (s.hit === 'armor') this.tone(2070, 1150, 0.09, 'triangle', 0, 0.12, pan)
        else if (s.damage) this.tone(125, 48, 0.16, 'square', 0, 0.09, pan)
        break
      }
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
        this.clear()
        this.tone(1460, 66, 0.59, 'triangle', 0, 0.12)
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
