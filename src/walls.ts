import type { Point } from './rules'
export type Wall = Readonly<{ id: string; x0: number; x1: number; z0: number; z1: number }>
export const barriers: readonly Wall[] = [
  { id: 'S', x0: -2, x1: 2, z0: 3.5, z1: 4.5 },
  { id: 'N', x0: -2, x1: 2, z0: -4.5, z1: -3.5 },
  { id: 'W', x0: -4.5, x1: -3.5, z0: -1.5, z1: 1.5 },
  { id: 'E', x0: 3.5, x1: 4.5, z0: -1.5, z1: 1.5 },
]
export const origin = { x: 0, z: 0 }
export const EPS = 1e-9
export type ContactPoint = Point & { distance: number; id: string }

// Inclusive slab intersection. A zero direction queries just the origin.
export function firstWall(walls: readonly Wall[], p: Point, d: Point, max = Infinity) {
  const length = Math.hypot(d.x, d.z)
  const dx = length ? d.x / length : 0,
    dz = length ? d.z / length : 0
  let best: ContactPoint | null = null
  for (const w of walls) {
    let lo = 0,
      hi = max
    function axis(v: number, u: number, a: number, b: number) {
      if (Math.abs(u) < EPS) return v >= a - EPS && v <= b + EPS
      const near = (a - v) / u,
        far = (b - v) / u
      lo = Math.max(lo, Math.min(near, far))
      hi = Math.min(hi, Math.max(near, far))
      return lo <= hi + EPS
    }
    if (!axis(p.x, dx, w.x0, w.x1) || !axis(p.z, dz, w.z0, w.z1)) continue
    if (
      !best ||
      lo < best.distance - EPS ||
      (Math.abs(lo - best.distance) <= EPS && w.id < best.id)
    )
      best = { id: w.id, distance: lo, x: p.x + dx * lo, z: p.z + dz * lo }
  }
  return best
}
export function covered(walls: readonly Wall[], p: Point) {
  return !!firstWall(walls, origin, p, Math.hypot(p.x, p.z))
}
export function overlaps(w: Wall, p: Point, r: number) {
  return (
    Math.hypot(Math.max(w.x0 - p.x, 0, p.x - w.x1), Math.max(w.z0 - p.z, 0, p.z - w.z1)) < r - EPS
  )
}

// Sweep against offset faces and round corner arcs, then project the
// remaining displacement onto the tangent of the first contact.
export function slide(walls: readonly Wall[], p: Point, to: Point, r: number): Point {
  let { x, z } = p,
    dx = to.x - x,
    dz = to.z - z
  for (let pass = 0; pass < 4; pass++) {
    const a = dx * dx + dz * dz
    if (a < EPS * EPS) break
    let fraction = 1,
      nx = 0,
      nz = 0
    function contact(t: number, u: number, v: number) {
      if (t >= -EPS && t < fraction && dx * u + dz * v < -EPS) {
        fraction = Math.max(0, t)
        nx = u
        nz = v
      }
    }
    for (const w of walls) {
      for (const s of [-1, 1]) {
        const cx = s < 0 ? w.x0 : w.x1,
          cz = s < 0 ? w.z0 : w.z1
        if (dx) {
          const t = (cx + s * r - x) / dx,
            h = z + dz * t
          if (h >= w.z0 - EPS && h <= w.z1 + EPS) contact(t, s, 0)
        }
        if (dz) {
          const t = (cz + s * r - z) / dz,
            h = x + dx * t
          if (h >= w.x0 - EPS && h <= w.x1 + EPS) contact(t, 0, s)
        }
        for (const k of [-1, 1]) {
          const u = x - cx,
            v = z - (k < 0 ? w.z0 : w.z1)
          const b = u * dx + v * dz,
            disc = b * b - a * (u * u + v * v - r * r)
          if (disc <= 0) continue
          const t = (-b - Math.sqrt(disc)) / a,
            rx = u + dx * t,
            rz = v + dz * t
          if (rx * s >= -EPS && rz * k >= -EPS) contact(t, rx / r, rz / r)
        }
      }
    }
    x += dx * fraction
    z += dz * fraction
    if (fraction === 1) break
    const dot = dx * nx + dz * nz
    dx = (dx - dot * nx) * (1 - fraction)
    dz = (dz - dot * nz) * (1 - fraction)
  }
  return { x, z }
}
