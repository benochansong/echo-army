import * as T from 'three'
import { box, group, cylinder } from './model'
import { flat, steel } from './floor'
import { chrono as c, schedule, traceBoss, onBattery } from './chronos'
import type { Mission } from './simulation'
import { ARENA_HALF } from './rules'

export function chronosModel(scene: T.Scene) {
  const root = group(scene)
  const dark = steel(0x13233c),
    steelBlue = steel(0x49647d),
    gold = steel(0xe7ae52),
    ivory = steel(0xdce3ed)
  const amber = flat(0xffbd50),
    red = flat(0xff384c)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  function dial(parent: T.Group, x: number, y: number, z: number) {
    const g = group(parent, x, y, z)
    g.rotation.x = -Math.PI / 4
    return g
  }
  function ring(g: T.Group, r: number, w: number, mat: T.Material, z = 0, arc = Math.PI * 2) {
    const mesh = new T.Mesh(new T.RingGeometry(r - w, r, 80, 1, 0, arc), mat)
    mesh.position.z = z
    g.add(mesh)
    return mesh
  }
  function halo(g: T.Group, r: number, mat: T.Material) {
    const m = ring(g, r, 0.075, mat)
    m.rotation.x = -Math.PI / 2
    m.position.y = 0.08
    return m
  }
  box(root, dark, 24, 0.07, 12, 0, 0, -6)
  for (let i = -11; i <= 11; i++) {
    box(root, steelBlue, 0.025, 0.02, 12, i, 0.04, -6)
    box(root, amber, 0.6, 0.06, 0.08, i, 0.07, 0)
  }
  const clock = dial(root, 0, 3.1, -6.65)
  ring(clock, 3.86, 0.28, dark)
  ring(clock, 3.86, 0.062, amber, 0.04)
  ring(clock, 3.14, 0.13, gold)
  ring(clock, 2.82, 0.048, amber)
  for (let j = 0; j < 60; j++) {
    const n = group(clock)
    n.rotation.z = (j * Math.PI) / 30
    box(n, j % 5 ? gold : amber, j % 5 ? 0.05 : 0.16, j % 5 ? 0.17 : 0.48, 0.11, 0, 3.47, 0.06)
  }
  const torso = group(root, 0, 1.45, -6.5)
  box(torso, dark, 5.9, 2.5, 3.6, 0, 0, 0, 0.5)
  box(torso, gold, 2.15, 1.6, 1.45, 0, 2.15, -0.5, 0.3)
  box(torso, dark, 1.75, 0.74, 0.83, 0, 2.23, 0.07, 0.16)
  box(torso, red, 1.22, 0.15, 0.09, 0, 2.27, 0.51)
  const limbs = [-1, 1].map((s, i) => {
    const panel = group(torso)
    for (let j = 0; j < 3; j++) {
      const plate = box(
        panel,
        j === 0 ? gold : ivory,
        1.04,
        1.32,
        0.86,
        s * (0.66 + j * 0.88),
        1.02,
        1.53,
        0.12,
      )
      plate.rotation.z = s * (0.2 + j * 0.08)
      box(panel, dark, 0.59, 0.18, 0.13, s * (0.66 + j * 0.88), 1.16, 1.96)
    }
    const shoulder = group(torso, s * 2.65, 0.68, -0.62)
    box(shoulder, steelBlue, 4.85, 1.2, 1.25, s * 2, 0, 0, 0.2)
    for (let j = 0; j < 3; j++)
      box(shoulder, j === 2 ? gold : ivory, 1, 1.64, 1.64, s * (0.6 + j * 1.17), 0.16, 0, 0.19)
    const elbow = group(shoulder, s * 4.2, 0, 0)
    cylinder(elbow, dark, 1.08, 1.65, 0, 0.2, 0, 12)
    cylinder(elbow, gold, 0.86, 0.24, 0, 1.05, 0, 12)
    box(elbow, steelBlue, 1.74, 1.42, 4.4, 0, 0, 2, 0.22)
    for (let j = 0; j < 3; j++)
      box(elbow, j === 1 ? gold : ivory, 2.12, 1.66, 0.92, 0, 0, 1.24 + j, 0.18)
    for (let j = -1; j <= 1; j++) box(elbow, dark, 0.54, 1.18, 1.5, j * 0.65, -0.33, 4.66, 0.16)
    return { s, i: i * 2, panel, shoulder, elbow }
  })
  const targets = c.parts.map((a, i) => {
    const p = group(root, a.x, 0, a.z)
    const rim = flat(0xff7246)
    halo(p, a.r, rim)
    box(p, rim, 0.047, a.height, 0.047, 0, a.height / 2, 0)
    const face = dial(p, 0, a.height, 0)
    // Move the joint towards the orthographic camera without shifting its aim proxy.
    if (i !== 1) face.position.z = 1.46
    ring(face, a.r, 0.98 * a.r, dark)
    ring(face, a.r, 0.12, gold, 0.03)
    ring(face, a.r - 0.18, 0.06, rim, 0.05)
    const lock = group(face, 0, 0, 0.07)
    for (let j = 0; j < 8; j++) {
      const band = ring(lock, a.r - 0.32, 0.19, j % 2 ? steelBlue : rim, 0, 0.64)
      band.rotation.z = (j * Math.PI) / 4
    }
    const gem = new T.Mesh(
      new T.OctahedronGeometry(i === 1 ? 0.82 : 0.65),
      new T.MeshStandardMaterial({ color: 0x221e32, emissive: 0xbc2518, flatShading: true }),
    )
    face.add(gem)
    gem.position.z = 0.12
    const extra = ring(face, 1.7, 0.055, amber, 0.06)
    const pad = group(root, a.pad.x, 0, a.pad.z)
    const power = flat(0xa3c9e3)
    halo(pad, c.pad, power)
    for (let k = 0; k <= i; k++) {
      const x = (k - i / 2) * 0.19
      box(p, power, 0.12, 0.04, 0.32, x, 0.11, a.r - 0.14)
      box(pad, power, 0.12, 0.04, 0.32, x, 0.11, -c.pad + 0.18)
    }
    for (let k = 0; k < 16; k++)
      box(
        root,
        steelBlue,
        0.045,
        0.03,
        0.25,
        a.x,
        0.068,
        a.z + 1.6 + (k * (a.pad.z - a.z - 3)) / 16,
      )
    const warning = group(root, a.pad.x, 0.13, i === 1 ? ARENA_HALF / 2 : a.pad.z)
    const fill = new T.MeshBasicMaterial({
      color: 0xff3344,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
    let bar
    if (i === 1) {
      box(warning, fill, c.wave * 2, 0.04, ARENA_HALF, 0, 0, 0)
      for (let j = -5; j <= 5; j++) {
        const stripe = box(warning, red, c.wave * 1.92, 0.025, 0.075, 0, 0.035, j)
        stripe.rotation.y = 0.25
      }
      bar = box(warning, amber, c.wave * 2, 0.045, 0.22, 0, 0.04, 5.81)
    } else {
      cylinder(warning, fill, c.slam, 0.04, 0, 0, 0, 48)
      halo(warning, c.slam, red)
      bar = halo(warning, c.slam, amber)
    }
    return (m: Mission, t: number, progress: number) => {
      const b = m.boss!,
        down = !b.hp[i],
        open = i === 1 && b.open
      const active = onBattery(m.actors[0]) === i
      const blink = b.lockedShot && i !== 1 && !m.actors.some((p) => onBattery(p) === i)
      power.color.setHex(active ? 0xffd54d : blink ? 0x5dfff0 : 0x859bb9)
      rim.color.setHex(
        down ? 0x48566d : open ? 0x61fff2 : b.rebuilding ? 0xffcd58 : i === 1 ? 0x6aafff : 0xff5940,
      )
      gem.material.emissive.copy(rim.color).multiplyScalar(down ? 0.08 : 0.66)
      gem.rotation.y = motion.matches ? 0 : (b.stage === 1 ? 1 : -1) * t * 0.045
      extra.visible = i === 1 && b.stage === 2
      lock.rotation.z = motion.matches ? 0 : t * 0.025 * (i === 2 ? -1 : 1)
      face.position.y = a.height + face.position.z - (down && i !== 1 ? 0.87 : 0)
      if (progress > 0.35) face.visible = i !== 1
      else face.visible = true
      const upcoming = schedule.find((e) => e.i === i && t >= e.start && t < e.tick)
      const shock = b.attacks.some((e) => e.i === i && !e.canceled && t - e.tick < 9)
      warning.visible = b.winTick === undefined && (shock || !!b.history[t]?.warnings.includes(i))
      fill.opacity = shock ? 0.88 : 0.28
      bar.scale.setScalar(upcoming ? (upcoming.tick - t) / a.lead : 1)
    }
  })
  const aim = box(
    root,
    new T.MeshBasicMaterial({ color: 0xffda69, transparent: true, opacity: 0.65 }),
    0.036,
    0.036,
    1,
    0,
    0,
    0,
  )
  return {
    root,
    draw(m: Mission, progress: number) {
      const b = m.boss!,
        t = m.displayTick
      const swing = motion.matches ? 0 : Math.sin(t * 0.046)
      clock.rotation.z = motion.matches
        ? 0
        : (b.stage === 1 ? 1 : -1) * (0.004 * t + progress * 0.13)
      limbs.forEach(({ s, i, panel, shoulder, elbow }) => {
        const down = !b.hp[i]
        shoulder.rotation.z = s * (down ? -0.25 : 0.06 * swing)
        elbow.rotation.y = -s * (down ? 0.6 : 0.19 + swing * 0.055)
        elbow.rotation.x = down ? 0.19 : 0
        panel.position.x =
          s *
          (b.open ? 1.45 : progress ? Math.min(1, progress * 2) * (motion.matches ? 1.5 : 3.1) : 0)
        panel.rotation.z = -s * progress * 0.7
      })
      targets.forEach((draw) => draw(m, t, progress))
      const p = m.actors[0],
        d = Math.min(25, traceBoss(p).distance)
      aim.visible = m.phase !== 'won' && m.endReason !== 'DEATH'
      aim.scale.z = d
      aim.rotation.y = Math.atan2(p.dx, p.dz)
      aim.position.set(p.x + (d * p.dx) / 2, 0.28, p.z + (d * p.dz) / 2)
    },
  }
}
