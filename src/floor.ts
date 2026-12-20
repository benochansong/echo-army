import * as T from 'three'
import { box, cylinder, group } from './model'

export const flat = (color: number) => new T.MeshBasicMaterial({ color })
export const steel = (color: number) =>
  new T.MeshStandardMaterial({ color, metalness: 0.26, roughness: 0.72 })

function surface() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const c = canvas.getContext('2d')!
  c.fillStyle = '#101e31'
  c.fillRect(0, 0, 1536, 1536)
  const line = (color: string, w: number, ...coords: number[]) => {
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    for (let j = 0; j < coords.length; j += 2) c.lineTo(coords[j], coords[j + 1])
    c.stroke()
  }
  for (let x = 0; x < 1536; x += 192)
    for (let y = 0; y < 1536; y += 192) {
      c.fillStyle = (x + y) % 384 ? '#14273c' : '#15293f'
      c.fillRect(x + 2, y + 2, 188, 188)
      for (const i of [10, 182])
        for (const j of [10, 182]) {
          c.fillStyle = '#33465a'
          c.fillRect(x + i - 2, y + j - 2, 4, 4)
        }
    }
  for (let x = 0; x <= 1536; x += 64) {
    line('#304054', 1, x, 0, x, 1536)
    line('#304054', 1, 0, x, 1536, x)
    for (let y = 0; y <= 1536; y += 64) {
      line('#41596d', 2, x - 4, y, x + 4, y)
      line('#41596d', 2, x, y - 4, x, y + 4)
    }
  }
  c.translate(768, 768)
  for (let j = 0; j < 4; j++) {
    c.rotate(Math.PI / 2)
    line('#456079', 3, -630, -710, 630, -710, 710, -630)
    for (let x = -640; x <= 640; x += 16)
      line('#506078', 2, x, -734, x, -734 + (x % 64 === 0 ? 17 : 8))
    for (const side of [-1, 1]) {
      c.save()
      c.scale(side, 1)
      for (let i = 0; i < 6; i++) line('#9b804e', 7, 600 + 12 * i, -745, 590 + 12 * i, -729)
      line('#435a70', 3, 665, -540, 665, -595, 595, -665, 540, -665)
      line('#526980', 6, 644, -549, 644, -585, 585, -644, 549, -644)
      line('#314a61', 3, 516, -480, 590, -480, 610, -460, 610, -384)
      line('#314a61', 3, 512, -466, 578, -466, 598, -446, 598, -390)
      c.restore()
    }
  }
  c.strokeStyle = '#4b6177'
  c.lineWidth = 3
  c.setLineDash([24, 18])
  c.beginPath()
  c.arc(0, -384, 184, 0, Math.PI * 2)
  c.stroke()
  c.setLineDash([])
  for (let y = 0; y < 3; y++)
    line('#64839b', 7, -29, 408 + y * 21, 0, 396 + y * 21, 29, 408 + y * 21)
  for (const s of [-1, 1]) {
    line('#4b657b', 4, 88 * s, 470, 88 * s, 552, 64 * s, 576, 28 * s, 576)
    line('#354f64', 3, 320 * s, 576, 224 * s, 576, 144 * s, 496, 144 * s, 260, 272 * s, 132)
    line('#354f64', 3, 324 * s, 592, 220 * s, 592, 128 * s, 500, 128 * s, 252, 260 * s, 122)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return new T.MeshBasicMaterial({ map: texture })
}

export function glowMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'white')
  g.addColorStop(0.4, 'rgba(255,255,255,.4)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}

export function floor(scene: T.Scene) {
  const foundation = new T.Mesh(new T.PlaneGeometry(24, 24), surface())
  foundation.rotation.x = -Math.PI / 2
  scene.add(foundation)
  const rail = steel(0x26384d),
    panel = steel(0x354c64),
    dark = steel(0x101c2d)
  const bar = flat(0x78daff),
    gold = flat(0xffb54b),
    dim = flat(0x246381)
  const map = glowMap()
  const trim = new T.Group()
  const patch = new T.PlaneGeometry(4, 2.6)
  const bloom = new T.MeshBasicMaterial({
    map,
    color: 0x0f90f9,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.28,
  })
  for (let s = 0; s < 4; s++) {
    const side = group(trim)
    side.rotation.y = (Math.PI * s) / 2
    box(side, dark, 24.6, 0.8, 0.45, 0, -0.28, -12.22)
    box(side, dim, 24, 0.045, 0.062, 0, 0.13, -12)
    for (let k = -2; k <= 2; k++) {
      const x = k * 4.85
      box(side, rail, 4.76, 0.47, 0.82, x, -0.045, -12.58, 0.06)
      box(side, panel, 2.67, 0.52, 0.63, x, -0.025, -12.58, 0.055)
      for (const dir of [-1, 1]) {
        box(side, dark, 0.68, 0.06, 0.48, x + dir * 1.88, 0.2, -12.58)
        box(side, gold, 0.11, 0.04, 0.4, x + dir * 1.56, 0.224, -12.58)
      }
      box(side, bar, 1.88, 0.04, 0.13, x, 0.25, -12.32)
      const glow = new T.Mesh(patch, bloom)
      glow.rotation.x = -Math.PI / 2
      glow.position.set(x, 0.29, -12.23)
      side.add(glow)
    }
    if (s % 2 === 0) continue
    for (const z of [-14.4, -19.4, -24.4]) {
      for (let k = -3; k <= 3; k++) {
        const x = k * 4.6
        box(side, dark, 4.5, 1.35, 4.65, x, -2.02, z, 0.12)
        box(side, rail, 3.93, 0.3, 3.15, x, -1.35, z, 0.1)
        for (let i = -3; i <= 3; i++) box(side, dark, 0.26, 0.25, 2.2, x + i * 0.44, -1.23, z)
        if (k % 2 === 0) {
          for (const sign of [-1, 1]) {
            cylinder(side, dark, 0.79, 1.98, x + sign, -0.67, z, 10)
            cylinder(side, rail, 0.67, 0.22, x + sign, 0.38, z, 10)
            cylinder(side, dim, 0.52, 0.06, x + sign, 0.51, z, 10)
            cylinder(side, dark, 0.45, 0.09, x + sign, 0.54, z, 10)
          }
        }
      }
    }
  }

  // Only the fixed perimeter is batched. Moving gates and cover remain independent.
  trim.updateMatrixWorld(true)
  const groups = new Map<string, T.Mesh[]>()
  trim.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const k = o.geometry.uuid + o.material.uuid
    const batch = groups.get(k) ?? []
    batch.push(o)
    groups.set(k, batch)
  })
  for (const batch of groups.values()) {
    const { geometry, material } = batch[0]
    const mesh = new T.InstancedMesh(geometry, material, batch.length)
    batch.forEach((m, i) => mesh.setMatrixAt(i, m.matrixWorld))
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
}
