import { settings } from './feedback'
import * as T from 'three'
import { box, group, cylinder } from './model'
import { flat, steel } from './floor'
import { circles, directions, isOpen, warning } from './sync'

import { type Mission } from './simulation'

export function strikeModel(scene: T.Scene) {
  const root = group(scene)
  const metal = steel(0x445c75),
    dark = steel(0x11233a)
  cylinder(root, dark, 1.52, 0.32, 0, 0.16, 0, 12)
  const jewel = new T.Mesh(
    new T.OctahedronGeometry(1.08),
    new T.MeshStandardMaterial({ color: 0xff375c, emissive: 0xbd123b, flatShading: true }),
  )
  jewel.position.y = 1.24
  root.add(jewel)
  jewel.add(
    new T.LineSegments(
      new T.EdgesGeometry(jewel.geometry),
      new T.LineBasicMaterial({ color: 0xffccd2 }),
    ),
  )
  const lanes = directions.map((dir, i) => {
    const { x, z } = circles[dir]
    const lane = group(root)
    lane.rotation.y = Math.atan2(x, z)
    const power = flat(0x507fa1),
      light = flat(0x9ddaff)
    cylinder(lane, metal, 1.42, 0.09, 0, 0.05, 8, 32)
    cylinder(lane, power, 1.25, 0.11, 0, 0.072, 8, 48)
    cylinder(lane, dark, 1.13, 0.12, 0, 0.08, 8, 48)
    for (const side of [-1, 1]) {
      box(lane, power, 0.045, 0.04, 4.9, side * 0.12, 0.05, 4.3)
      for (let j = 0; j < 4; j++)
        box(lane, light, 0.09, 0.06, 0.17, side * 1.31, 0.1, 7.65 + j * 0.23)
    }
    box(lane, dark, 4, 0.52, 1, 0, 0.26, 4, 0.07)
    box(lane, metal, 4, 0.16, 1, 0, 0.49, 4)
    const panel = group(lane, 0, 0.56, 4)
    box(panel, metal, 3.98, 1.42, 0.88, 0, 0.71, 0, 0.06)
    for (let j = -4; j <= 4; j++) {
      const strip = box(panel, power, 0.25, 0.045, 0.76, j * 0.4, 1.43, 0)
      strip.rotation.y = 0.24
      for (const side of [-1, 1]) box(panel, power, 0.24, 0.87, 0.04, j * 0.4, 0.71, side * 0.45)
    }
    const timer = box(lane, light, 3.94, 0.06, 0.12, 0, 2.04, 4)
    const segment = group(lane)
    function arc(r: number, width: number) {
      const mesh = new T.Mesh(
        new T.RingGeometry(r - width, r, 32, 1, -Math.PI * 0.71, Math.PI * 0.42),
        light,
      )
      mesh.rotation.x = -Math.PI / 2
      mesh.position.y = 0.76
      segment.add(mesh)
      return mesh
    }
    arc(1.97, 0.055)
    arc(1.53, 0.055)
    const fill = arc(1.92, 0.4)
    for (const s of [-1, 1]) {
      const cap = group(segment)
      cap.rotation.y = s * Math.PI * 0.21
      box(cap, light, 0.05, 0.05, 0.48, 0, 0.76, 1.73)
    }
    const beam = box(
      root,
      new T.MeshBasicMaterial({ color: [0x73ffff, 0x97ffcb, 0xffe870][i], transparent: true }),
      0.17,
      0.17,
      1,
      0,
      0,
      0,
    )
    return (m: Mission, progress: number, gates?: { open: boolean; left: number }[]) => {
      const tick = m.displayTick,
        open = gates?.[i].open ?? isOpen(dir, tick),
        left = gates?.[i].left ?? warning(dir, tick)
      power.color.setHex(open ? 0x3ef9dd : left ? 0xffbf4b : 0x7a91b3)
      light.color.setHex(open ? 0x7bfff0 : left ? 0xffdd74 : 0x556881)
      timer.visible = !open
      timer.scale.x = left ? left / 60 : 1
      panel.scale.y = open ? 0.01 : 1
      fill.visible = m.strike!.recent.some((h) => h.dir === dir)
      segment.position.z = progress * (settings.reduced ? 0.25 : 1.2)
      const hit = m.strike!.winner?.hits[i]
      beam.visible = !!hit && !gates && m.phase === 'won'
      if (hit && beam.visible) {
        const p = m.timeline.rows.find((r) => r.id === hit.actor)!.poses[hit.tick]
        const d = hit.distance!
        beam.scale.z = d
        beam.rotation.y = Math.atan2(p.dx, p.dz)
        beam.position.set(p.x + (p.dx * d) / 2, 1.4, p.z + (p.dz * d) / 2)
        beam.material.opacity = 1 - progress * 0.7
      }
    }
  })
  return {
    root,
    draw(m: Mission, progress: number, gates?: { open: boolean; left: number }[]) {
      jewel.rotation.y = settings.reduced ? 0 : m.displayTick * 0.02
      jewel.material.emissive.setHex(progress ? 0x11bba8 : 0xbd123b)
      lanes.forEach((draw) => draw(m, progress, gates))
    },
  }
}
