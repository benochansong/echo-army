// Only observe intervals between displayed frames. The fixed input clock never reads this state.
export class Adaptive {
  level = 0
  private last = -1
  private elapsed = 0
  private frames = 0
  private slow = 0
  private spare = 0
  private cooldown = 0
  private warmup = 500
  get scale() {
    return [1, 1, 0.9, 0.8, 0.7][this.level]
  }
  reset(disable = false) {
    this.last = -1
    this.elapsed = this.frames = this.slow = this.spare = 0
    this.warmup = 500
    if (disable) {
      this.level = 0
      this.cooldown = 0
    }
  }
  sample(now: number, budget: number) {
    const dt = this.last < 0 ? 0 : now - this.last
    this.last = now
    if (dt <= 0) return false
    if (this.warmup > 0) {
      this.warmup -= dt
      return false
    }
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.elapsed += dt
    this.frames++
    if (this.elapsed < 500) return false
    const mean = this.elapsed / this.frames
    this.slow = mean > 1.15 * budget ? this.slow + this.elapsed : 0
    this.spare = mean < 0.82 * budget ? this.spare + this.elapsed : 0
    this.elapsed = this.frames = 0
    if (this.cooldown > 0) return false
    const change =
      this.slow >= 2000 && this.level < 4 ? 1 : this.spare >= 8000 && this.level > 0 ? -1 : 0
    if (!change) return false
    this.level += change
    this.cooldown = 3000
    this.reset()
    return true
  }
}
export const adaptive = new Adaptive()
