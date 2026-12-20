import * as T from 'three'
import { box, group } from './model'
import { flat, steel } from './floor'
import { ARENA_HALF } from './rules'
import { traceShot } from './sentinel'
import type { Mission } from './simulation'
import type { Wall } from './walls'

function panel(parent: T.Group, w: Wall) {
  const vertical = w.x1 - w.x0 < w.z1 - w.z0
  const width = vertical ? w.z1 - w.z0 : w.x1 - w.x0
  const root = group(parent, (w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2)
  if (vertical) root.rotation.y = Math.PI / 2
  const shell = steel(0x667993),
    dark = steel(0x283749),
    trim = steel(0xa9b5bf),
    yellow = flat(0xffb635)
  box(root, dark, width + 0.18, 0.18, 1.15, 0, 0.12, 0, 0.045)
  box(root, shell, width, 1.95, 1, 0, 1.1, 0, 0.085)
  box(root, dark, width - 0.12, 0.12, 0.87, 0, 2.08, 0, 0.025)
  for (const s of [-1, 1]) {
    box(root, trim, 0.14, 2.12, 1.03, s * (width / 2 - 0.12), 1.12, 0, 0.04)
    box(root, dark, width / 2 - 0.55, 1.14, 0.065, s * width * 0.22, 1.13, 0.496, 0.02)
    box(root, shell, width / 2 - 0.68, 0.92, 0.07, s * width * 0.22, 1.13, 0.52, 0.025)
    for (let j = 0; j < 3; j++) {
      box(root, yellow, 0.105, 0.04, 0.57, s * (width / 2 - 0.39 - j * 0.22), 2.16, 0).rotation.y =
        0.35
      box(root, dark, 0.13, 0.52, 0.02, s * (width / 2 - 0.53 - j * 0.17), 1.14, 0.56)
    }
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const c = canvas.getContext('2d')!
  c.fillStyle = '#101b2a'
  c.fillRect(0, 0, 96, 96)
  c.fillStyle = '#fcf2d5'
  c.font = 'bold 80px sans-serif'
  c.textAlign = 'center'
  c.fillText(w.id, 48, 77)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const label = new T.Mesh(new T.PlaneGeometry(0.78, 0.85), new T.MeshBasicMaterial({ map }))
  label.rotation.x = -Math.PI / 2
  label.rotation.z = vertical ? -Math.PI / 2 : 0
  label.position.y = 2.18
  root.add(label)
  const materials = [shell, dark, trim, yellow, label.material]
  let faded = false
  return (m: Mission) => {
    const obscure = m.actors.some(
      (p) => p.x >= w.x0 - 0.5 && p.x <= w.x1 + 0.5 && p.z >= w.z0 - 2.3 && p.z < w.z0,
    )
    if (faded === obscure) return
    faded = obscure
    for (const mat of materials) {
      mat.transparent = faded
      mat.opacity = faded ? 0.24 : 1
      mat.depthWrite = !faded
      mat.needsUpdate = true
    }
  }
}

export function barricades(scene: T.Scene, walls: readonly Wall[]) {
  const root = group(scene)
  const panels = walls.map((w) => panel(root, w))
  const lines = Array.from({ length: 6 }, (_, i) => {
    const mat = flat(i ? 0x42efe3 : 0xffe089)
    mat.transparent = true
    mat.opacity = i ? 0.55 : 0.74
    mat.depthWrite = false
    return box(root, mat, 0.034, 0.035, 1, 0, 0, 0)
  })
  return {
    root,
    draw(m: Mission, replay = false) {
      panels.forEach((draw) => draw(m))
      lines.forEach((line, i) => {
        const p = m.actors[i]
        line.visible =
          !replay &&
          !!p &&
          (i === 0 || m.tick - (m.drone!.threats[m.timeline.rows[i].id] ?? -99) <= 13)
        if (!line.visible) return
        const { distance, wall } = traceShot(p, walls)
        const length =
          wall?.distance ??
          distance ??
          Math.min(
            p.dx ? (Math.sign(p.dx) * ARENA_HALF - p.x) / p.dx : Infinity,
            p.dz ? (Math.sign(p.dz) * ARENA_HALF - p.z) / p.dz : Infinity,
          )
        line.scale.z = length
        line.rotation.y = Math.atan2(p.dx, p.dz)
        line.position.set(p.x + (p.dx * length) / 2, 1.4, p.z + (p.dz * length) / 2)
      })
    },
  }
}
