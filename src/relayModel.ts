import * as T from 'three'
import { box, group, cylinder } from './model'
import { flat, steel } from './floor'
import { fixed, gates, stations, stationRadius, chargeTime, type Relay } from './relay'

export function relayModel(scene: T.Scene) {
  const root = group(scene)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const dark = steel(0x132439),
    trim = steel(0x5f7386),
    cyan = 0x43ffe4,
    gold = 0xffd45c
  for (const w of fixed) {
    const body = group(root, (w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2)
    const width = w.x1 - w.x0
    box(body, dark, width, 1.23, w.z1 - w.z0, 0, 0.62, 0, 0.04)
    box(body, trim, width, 0.08, 0.48, 0, 1.25, 0)
    for (let j = 0; j < width; j++) {
      const x = j - width / 2 + 0.5
      box(body, steel(j % 2 ? 0x33475b : 0x293e58), 0.93, 0.87, 0.07, x, 0.65, 0.25, 0.03)
      box(body, dark, 0.68, 0.05, 0.28, x, 1.3, 0)
    }
  }
  const doors = gates.map((g, i) => {
    const z = (g.z0 + g.z1) / 2
    const lamp = flat(0xff8052),
      cable = flat(0x516780)
    const gate = group(root, 0, 0, z)
    box(gate, dark, g.x1 - g.x0, 1.55, g.z1 - g.z0, 0, 0.78, 0)
    for (let j = -5; j <= 5; j++) {
      box(gate, trim, 0.26, 1.26, 0.08, j * 0.35, 0.76, 0.25)
      box(gate, lamp, 0.19, 0.05, 0.4, j * 0.35, 1.58, 0)
    }
    for (const x of [g.x0 - 0.2, g.x1 + 0.2]) {
      box(root, trim, 0.4, 1.88, 0.57, x, 0.94, z, 0.05)
      box(root, lamp, 0.24, 1.43, 0.09, x, 1, z + 0.32)
    }
    const a = stations[i],
      b = stations[i + 1]
    const points = [
      [a.x, a.z],
      [a.x, z + 1],
      [0, z + 1],
      [0, z - 1],
      [b.x, z - 1],
      [b.x, b.z],
    ]
    points.slice(1).forEach(([x, v], j) => {
      const [px, pz] = points[j],
        len = Math.hypot(px - x, pz - v)
      if (!len) return
      const segment = group(root, (x + px) / 2, 0.04, (v + pz) / 2)
      segment.rotation.y = Math.atan2(x - px, v - pz)
      box(segment, dark, 0.41, 0.03, len + 0.12, 0, 0, 0)
      for (const side of [-1, 1])
        box(segment, cable, 0.061, 0.025, len + 0.1, 0.092 * side, 0.025, 0)
    })
    return (r: Relay) => {
      const open = r.opened[i] !== undefined
      gate.visible = !open
      lamp.color.setHex(open ? cyan : 0xff8957)
      cable.color.setHex(r.frame.charge[i] === chargeTime ? cyan : 0x485f76)
    }
  })
  const pads = stations.map(({ x, z }, i) => {
    const pad = group(root, x, 0, z)
    const rim = flat(0x7791ab),
      meter = flat(gold)
    cylinder(pad, trim, stationRadius + 0.14, 0.11, 0, 0.07, 0, 16)
    cylinder(pad, rim, stationRadius, 0.12, 0, 0.097, 0, 48)
    cylinder(pad, dark, stationRadius - 0.12, 0.13, 0, 0.104, 0, 48)
    const gauge = new T.Mesh(new T.RingGeometry(1.21, 1.42, chargeTime, 1, 0, Math.PI), meter)
    gauge.rotation.x = -Math.PI / 2
    gauge.position.y = 0.19
    pad.add(gauge)
    const active = new T.Mesh(new T.RingGeometry(1.49, 1.54, 64), rim)
    active.rotation.x = -Math.PI / 2
    active.position.y = 0.1
    pad.add(active)
    return (r: Relay, tick: number) => {
      const n = r.frame.charge[i]
      const focus =
        i === (r.frame.charge[0] < chargeTime ? 0 : r.frame.charge[1] < chargeTime ? 1 : 2)
      rim.color.setHex(n === chargeTime ? cyan : focus ? gold : 0x7091a9)
      meter.color.setHex(n === chargeTime ? cyan : gold)
      gauge.geometry.setDrawRange(0, n * 6)
      active.visible = focus || r.won
      active.scale.setScalar(reduced.matches ? 1 : 1 + 0.05 * Math.sin(tick * 0.12))
    }
  })
  return {
    root,
    draw(r: Relay, tick: number) {
      doors.forEach((fn) => fn(r))
      pads.forEach((fn) => fn(r, tick))
    },
  }
}
