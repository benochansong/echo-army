import * as T from 'three'
import { group, box, cylinder } from './model'
import { steel, flat, glowMap } from './floor'
import { config, forward, beamLength, type Sentinel } from './sentinel'
export function droneModel(scene: T.Scene) {
  const root = group(scene),
    pivot = group(root),
    ship = group(pivot, 0, 1.2)
  const plate = steel(0x586477),
    black = steel(0x161c28),
    rim = steel(0x99a7b6),
    orange = flat(0xff912e),
    red = flat(0xff1434),
    blue = flat(0x518699)
  const wings: T.Group[] = []
  cylinder(ship, black, 1.12, 0.95, 0, 0, 0, 8)
  cylinder(ship, plate, 0.88, 0.2, 0, 0.52, 0, 8)
  cylinder(ship, black, 0.56, 0.22, 0, 0.55, 0, 8)
  for (const s of [-1, 1]) {
    const wing = group(ship, s * 0.84, 0, 0.18)
    wings.push(wing)
    box(wing, plate, 1.03, 1, 1.46, 0, 0.11, 0.14, 0.14).rotation.y = s * 0.48
    box(wing, rim, 0.15, 0.08, 0.86, s * 0.03, 0.62, 0.18).rotation.y = s * 0.48
    box(wing, black, 0.52, 0.43, 1.82, 0.61 * s, 0.2, -0.32, 0.09).rotation.z = s * 0.28
    box(wing, red, 0.12, 0.08, 1.2, 0.72 * s, 0.49, -0.48)
    box(wing, plate, 0.22, 0.79, 0.94, 0.81 * s, 0.42, -0.87, 0.05).rotation.x = -0.33
    for (let i = 0; i < 12; i++) {
      const z = 7 - i * 1.15
      for (const dir of [-1, 1])
        box(root, blue, 0.07, 0.035, 0.49, s * 5 + dir * 0.17, 0.04, z).rotation.y = dir * 0.81
    }
  }
  box(ship, black, 1.4, 0.8, 0.62, 0, 0.12, 1.04, 0.12)
  box(ship, red, 1, 0.23, 0.08, 0, 0.24, 1.36)
  box(ship, black, 1.62, 0.89, 0.68, 0, 0.1, -1.05, 0.09)
  for (let j = -3; j <= 3; j++) box(ship, orange, 0.13, 0.93, 0.63, j * 0.209, 0.17, -1.16, 0.025)
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: glowMap(),
      color: 0xff3333,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  glow.scale.set(2.5, 1.16, 1)
  glow.position.set(0, 0.24, 1.45)
  ship.add(glow)
  const arc = Math.acos(-config.rear)
  for (const [inner, outer, opacity] of [
    [1.7, 4, 0.18],
    [3.92, 4, 0.94],
    [2.04, 2.1, 0.65],
  ]) {
    const sector = new T.Mesh(
      new T.RingGeometry(inner, outer, 48, 1, Math.PI / 2 - arc, arc * 2),
      new T.MeshBasicMaterial({ color: 0xff951c, transparent: true, opacity }),
    )
    sector.rotation.x = -Math.PI / 2
    sector.position.y = 0.06
    pivot.add(sector)
  }
  for (const s of [-1, 1]) {
    box(
      pivot,
      orange,
      0.06,
      0.04,
      2.3,
      2.85 * Math.sin(arc) * s,
      0.08,
      -2.85 * Math.cos(arc),
    ).rotation.y = -arc * s
    box(pivot, red, 0.17, 0.06, 0.91, s * 0.31, 0.08, 2.51).rotation.y = -s * 0.85
  }
  const target = new T.Mesh(new T.RingGeometry(0.94, 1.02, 32), orange)
  target.position.set(0, 0.04, -6)
  target.rotation.x = -Math.PI / 2
  root.add(target)
  const recharge = new T.Mesh(new T.RingGeometry(1.64, 1.72, 60), blue)
  recharge.rotation.x = -Math.PI / 2
  recharge.position.y = 0.09
  root.add(recharge)
  const beam = box(root, flat(0xff2446), 1, 0.06, 1, 0, 0.12, 0)
  const dots = Array.from({ length: 22 }, (_, i) =>
    box(pivot, red, 0.1, 0.04, 0.44, 0, 0.12, 0.4 + i * 0.8),
  )
  return {
    root,
    draw(d: Sentinel, t: number, progress: number) {
      target.visible = !d.walls.length
      recharge.visible = d.state === 'RECOVER'
      recharge.geometry.setDrawRange(
        0,
        6 * Math.floor(60 * Math.min(1, Math.max(0, (t - d.lastFire) / config.recover))),
      )
      pivot.rotation.y = d.angle
      ship.position.y = 1.26 + 0.1 * Math.sin(t * 0.062) - progress * 0.68
      wings.forEach((w, i) => {
        w.position.x = (i ? 1 : -1) * (0.84 + progress * 1.8)
        w.rotation.z = (i ? 1 : -1) * progress * 1.4
      })
      red.color.setHex(
        d.state === 'DESTROYED'
          ? 0x292d39
          : d.state === 'RECOVER'
            ? 0x68adff
            : d.state === 'TRACK'
              ? 0xffad46
              : 0xff1434,
      )
      glow.visible = d.state !== 'DESTROYED'
      const last = d.lastFire
      const angle = last >= 0 ? d.history[last].angle : d.angle
      const firing = last >= 0 && t - last <= 7
      const f = forward(firing ? angle : d.angle),
        length = beamLength(d.walls, f)
      const warning = d.state === 'LOCK'
      beam.visible = firing || (warning && d.fireAt - t < 15)
      beam.position.set((f.x * length) / 2, 0.13, (f.z * length) / 2)
      beam.rotation.y = firing ? angle : d.angle
      beam.scale.set(firing ? 0.5 : 0.15, 1, length)
      dots.forEach((dot) => {
        dot.visible = warning && dot.position.z + 0.22 <= length
        dot.rotation.y = 0.55
        dot.scale.x = 4
      })
    },
  }
}
