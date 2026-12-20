import { chronosModel } from './chronosModel'
import { chrono } from './chronos'
import { relayModel } from './relayModel'
import { strikeModel } from './strikeModel'
import { barricades } from './barricades'
import { droneModel } from './droneModel'
import * as T from 'three'
import { CORE, PADS, type Mission, type Shot, type Point } from './simulation'
import { floor, glowMap, flat, steel } from './floor'
import { box, cylinder, group, soldier } from './model'
import { hologram } from './intro'

const cyan = 0x37fff1,
  amber = 0xffd25a
const ring = (parent: T.Object3D, mat: T.Material, r: number, width: number, y: number) => {
  const mesh = new T.Mesh(new T.RingGeometry(r - width, r, 80), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = y
  parent.add(mesh)
  return mesh
}
const image = glowMap()
function halo(parent: T.Object3D, color: number, size: number, y: number) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({ color, map: image, blending: T.AdditiveBlending, depthWrite: false }),
  )
  sprite.position.y = y
  sprite.scale.setScalar(size)
  parent.add(sprite)
  return sprite
}

function makePad(scene: T.Group, index: number) {
  const { x, z } = PADS[index],
    side = Math.sign(x)
  const pad = group(scene, x, 0, z)
  const power = flat(0x6383a2),
    face = flat(0x142337),
    border = steel(0x576781)
  const path = [
    [x, 0],
    [x, -3],
    [3 * side, -6],
    [0, -6],
  ]
  path.slice(1).forEach(([a, b], i) => {
    const [u, v] = path[i]
    const segment = group(scene, (a + u) / 2, 0, (b + v) / 2)
    segment.rotation.y = Math.atan2(a - u, b - v)
    const len = Math.hypot(a - u, b - v)
    box(segment, flat(0x07101e), 0.36, 0.024, len + 0.14, 0, 0.016, 0)
    for (const s of [-1, 1]) box(segment, power, 0.052, 0.028, len + 0.05, s * 0.088, 0.03, 0)
  })
  cylinder(pad, steel(0x334662), 1.76, 0.12, 0, 0.065, 0, 16)
  cylinder(pad, face, 1.59, 0.12, 0, 0.095, 0, 64)
  ring(pad, power, 1.51, 0.09, 0.164)
  ring(pad, power, 1.28, 0.019, 0.165)
  for (let i = 0; i < 24; i++) {
    const anchor = group(pad)
    anchor.rotation.y = (i * Math.PI) / 12
    box(
      anchor,
      i % 3 === 0 ? power : border,
      i % 3 === 0 ? 0.32 : 0.09,
      0.05,
      0.13,
      0,
      0.137,
      1.638,
    )
  }
  const pulse = ring(
    pad,
    new T.MeshBasicMaterial({ color: amber, transparent: true }),
    1.9,
    0.04,
    0.12,
  )
  const glow = halo(pad, cyan, 5, 0.3)
  return (held: boolean, focus: boolean, t: number) => {
    power.color.setHex(held ? cyan : focus ? amber : 0xb5cee2)
    face.color.setHex(held ? 0x076767 : 0x15283d)
    glow.material.opacity = held ? 0.37 : 0.025
    pulse.visible = focus
    pulse.scale.setScalar(1 + (t % 60) * 0.004)
    pulse.material.opacity = 1 - (t % 60) / 60
  }
}

function makeCore(scene: T.Group) {
  const pedestal = group(scene, CORE.x, 0, CORE.z)
  const metal = steel(0x465974),
    dark = steel(0x142337),
    red = flat(0xff294a)
  cylinder(pedestal, dark, 1.87, 0.18, 0, 0.1, 0, 12)
  cylinder(pedestal, metal, 1.58, 0.21, 0, 0.21, 0, 16)
  cylinder(pedestal, dark, 1.36, 0.22, 0, 0.23, 0)
  ring(pedestal, red, 1.26, 0.08, 0.35)
  const center = group(pedestal, 0, 1.33, 0)
  const crystal = new T.Mesh(
    new T.OctahedronGeometry(0.91),
    new T.MeshStandardMaterial({
      color: 0xff1645,
      emissive: 0xc30531,
      flatShading: true,
      roughness: 0.28,
    }),
  )
  crystal.scale.y = 1.33
  center.add(crystal)
  const edges = new T.LineSegments(
    new T.EdgesGeometry(crystal.geometry),
    new T.LineBasicMaterial({ color: 0xffb0a0 }),
  )
  crystal.add(edges)
  const orbit = group(center)
  for (const s of [-1, 1]) {
    const band = group(orbit)
    band.rotation.x = 1.04 * s
    for (let j = 0; j < 3; j++) {
      const arc = new T.Mesh(new T.TorusGeometry(1.28, 0.08, 6, 22, 1.85), j === 0 ? metal : red)
      arc.rotation.z = 2.094 * j
      band.add(arc)
    }
  }
  halo(center, 0xff1535, 4.2, 0).material.opacity = 0.57
  const shield = new T.Mesh(
    new T.SphereGeometry(1.83, 48, 32),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 n;void main(){
      float value=pow(1.-abs(n.z),2.)+.048+.03*sin(gl_FragCoord.y*1.6);
      gl_FragColor=vec4(.11,.54,1.,value);
    }`,
    }),
  )
  center.add(shield)
  const shieldLine = ring(pedestal, flat(0x51acff), 1.8, 0.05, 0.205)
  return (open: boolean, t: number) => {
    crystal.rotation.y = t * 0.026
    orbit.rotation.y = -t * 0.018
    shield.visible = shieldLine.visible = !open
    center.position.y = 1.33 + Math.sin(t * 0.042) * 0.064
  }
}

function actor(scene: T.Scene, index: number) {
  const model = soldier()
  const mat = hologram(1.5, 0.58)
  if (index) {
    model.body.traverse((m) => {
      if (m instanceof T.Mesh) m.material = mat
    })
  }
  scene.add(model.body)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.85, 1.85),
    new T.MeshBasicMaterial({
      color: 0x000308,
      transparent: true,
      map: image,
      opacity: 0.83,
      depthWrite: false,
    }),
  )
  shadow.rotation.x = -Math.PI / 2
  scene.add(shadow)
  const trail = index
    ? Array.from({ length: 5 }, () => {
        const dot = halo(scene, cyan, 0.89, 0)
        dot.material.opacity = 0.16
        return dot
      })
    : []
  const particles = Array.from({ length: 10 }, () =>
    box(scene, flat(0xff9258), 0.12, 0.16, 0.11, 0, 0, 0),
  )
  const outline = ring(
    scene,
    new T.MeshBasicMaterial({ color: cyan, transparent: true }),
    0.72,
    0.055,
    0.2,
  )
  return { ...model, trail, shadow, mat, particles, outline }
}

function makeEffect(scene: T.Scene) {
  const mat = new T.MeshBasicMaterial({ transparent: true, depthWrite: false })
  const line = box(scene, mat, 0.054, 0.054, 1, 0, 0, 0)
  const splash = new T.Mesh(new T.TorusGeometry(1, 0.05, 6, 24), mat)
  const sparks = Array.from({ length: 7 }, () => box(scene, mat, 0.088, 0.17, 0.09, 0, 0, 0))
  const flash = halo(scene, 0xffffff, 1.76, 0)
  scene.add(splash)
  let shot: Shot | undefined,
    start = 0
  function draw(tick: number) {
    const age = (tick - start) / 13
    const alive = !!shot && age >= 0 && age < 1
    line.visible = flash.visible = alive && age < 0.54
    splash.visible = alive && shot?.hit === 'shield'
    for (const spark of sparks)
      spark.visible =
        alive &&
        (shot?.hit === 'wall' ||
          shot?.hit === 'core' ||
          shot?.hit === 'armor' ||
          shot?.hit === 'weak')
    if (!shot || !alive) return
    const { origin: p, distance: d } = shot
    mat.opacity = 1 - age
    const x = p.x + p.dx * d,
      z = p.z + p.dz * d
    splash.position.set(x, 1.4, z)
    splash.scale.setScalar(0.25 + age * 0.98)
    splash.rotation.x = -0.76
    sparks.forEach((spark, i) => {
      const angle = i * 2.4
      spark.position.set(
        x + Math.cos(angle) * age * (shot?.hit === 'wall' ? 0.54 : 1.6),
        1.4 + age * (i % 3) - age * age,
        z + Math.sin(angle) * age * (shot?.hit === 'wall' ? 0.54 : 1.6),
      )
      spark.rotation.z = angle + age * 4
    })
  }
  return {
    draw,
    reset() {
      shot = undefined
      draw(0)
    },
    fire(s: Shot, t: number) {
      shot = s
      start = t
      const { origin: p, distance: d } = s
      mat.color.setHex(
        s.hit === 'wall'
          ? 0xffffff
          : s.hit === 'shield' || s.hit === 'armor'
            ? 0x51bdff
            : s.hit === 'core' || s.hit === 'weak'
              ? 0xff8536
              : s.actor
                ? cyan
                : amber,
      )
      flash.material.color.copy(mat.color)
      const from = Math.min(1.26, d * 0.7)
      line.scale.z = d - from
      line.rotation.y = Math.atan2(p.dx, p.dz)
      line.position.set(p.x + (p.dx * (d + from)) / 2, 1.4, p.z + (p.dz * (d + from)) / 2)
      flash.position.set(p.x + p.dx * from, 1.4, p.z + p.dz * from)
    },
  }
}

export class Arena {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 160)
  private ray = new T.Raycaster()
  private ground = new T.Plane(new T.Vector3(0, 1, 0))
  private twin = group(this.scene)
  private pads?: ReturnType<typeof makePad>[]
  private core?: ReturnType<typeof makeCore>
  private walls?: ReturnType<typeof barricades>
  private boss?: ReturnType<typeof chronosModel>
  private relay?: ReturnType<typeof relayModel>
  private sync?: ReturnType<typeof strikeModel>
  private drone?: ReturnType<typeof droneModel>
  private units = Array.from({ length: 6 }, (_, i) => actor(this.scene, i))
  private effects = Array.from({ length: 12 }, () => makeEffect(this.scene))
  private practiceEffects = Array.from({ length: 12 }, () => makeEffect(this.scene))
  private cursor = 0
  private width = 0
  private height = 0
  private top = 0
  private bottom = 0

  constructor(private canvas: HTMLCanvasElement) {
    floor(this.scene)
    this.scene.background = new T.Color(0x050d17)
    const key = new T.DirectionalLight(0xddf7ff, 2.52)
    key.position.set(-4, 9, 3)
    const fill = new T.DirectionalLight(0x42b6ff, 1.4)
    fill.position.set(3, 4, -6)
    this.scene.add(key, fill, new T.HemisphereLight(0xc5dcff, 0x5978ac, 1.74))
    this.camera.position.set(0, 42, 42)
    this.camera.lookAt(0, 0, 0)
    this.camera.updateMatrixWorld()
  }

  resize(top: number, bottom: number) {
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (this.width === w && this.height === h && this.top === top && this.bottom === bottom) return
    this.width = w
    this.height = h
    this.top = top
    this.bottom = bottom
    // Leave space above the north edge for helmets and marker labels.
    const size = Math.max(20.3 / Math.max(h - top - bottom, 120), 26.5 / w)
    const center = (h + top - bottom) / 2 + 0.87 / size
    Object.assign(this.camera, {
      left: (-w * size) / 2,
      right: (w * size) / 2,
      top: center * size,
      bottom: (center - h) * size,
    })
    this.camera.updateProjectionMatrix()
  }

  aim(x: number, y: number, boss?: Mission['boss']): Point | null {
    const r = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(
      new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2),
      this.camera,
    )
    const p = this.ray.ray.intersectPlane(this.ground, new T.Vector3())
    // Projection of each camera-facing target back onto the ground plane.
    if (p && boss)
      for (const [i, a] of chrono.parts.entries()) {
        const height = a.height - (i !== 1 && !boss.hp[i] ? 0.87 : 0)
        const dz = p.z - (a.z - height)
        if (Math.hypot(p.x - a.x, dz / Math.SQRT2) <= a.r)
          return { x: p.x, z: a.z + dz / Math.SQRT2 }
      }
    return p
  }

  place(el: HTMLElement, p: Point, height: number) {
    const v = new T.Vector3(p.x, height, p.z).project(this.camera)
    el.style.left = ((v.x + 1) * this.width) / 2 + 'px'
    el.style.top = ((1 - v.y) * this.height) / 2 + 'px'
  }
  fire(s: Shot, tick: number, practice = false) {
    const effects = practice ? this.practiceEffects : this.effects
    effects[this.cursor++ % effects.length].fire(s, tick)
  }
  clearPractice() {
    this.practiceEffects.forEach((e) => e.reset())
  }
  reset() {
    this.effects.forEach((e) => e.reset())
  }

  draw(renderer: T.WebGLRenderer, m: Mission, progress = 0) {
    const tick = m.tick
    if (m.walls.length && !m.strike && !m.relay) {
      this.walls ??= barricades(this.scene, m.walls)
      this.walls.draw(m)
    }
    if (this.walls) this.walls.root.visible = !!m.walls.length && !m.strike && !m.relay
    if (m.boss) {
      this.boss ??= chronosModel(this.scene)
      this.boss.draw(m, progress)
    }
    if (this.boss) this.boss.root.visible = !!m.boss
    this.twin.visible = !m.boss && !m.drone && !m.strike && !m.relay
    if (m.relay) {
      this.relay ??= relayModel(this.scene)
      this.relay.draw(m.relay, tick)
    }
    if (this.relay) this.relay.root.visible = !!m.relay
    if (m.strike) {
      this.sync ??= strikeModel(this.scene)
      this.sync.draw(m, progress)
    }
    if (this.sync) this.sync.root.visible = !!m.strike
    if (this.drone) this.drone.root.visible = !!m.drone
    if (m.drone) {
      this.drone ??= droneModel(this.scene)
      this.drone.draw(m.drone, tick, progress)
    } else if (!m.boss && !m.strike && !m.relay) {
      this.pads ??= PADS.map((_, i) => makePad(this.twin, i))
      this.core ??= makeCore(this.twin)
      this.pads.forEach((update, i) => update(m.pads[i], m.round > 1 && !m.pads[i], tick))
      this.core(m.unlocked, tick)
    }
    this.units.forEach(({ body, torso, legs, shadow, trail, mat, particles, outline }, i) => {
      const ghost = i ? m.relay?.blocks[m.timeline.rows[i]?.id] : undefined
      const p = m.actors[i] ?? ghost?.pose,
        tape = i ? m.recordings[i - 1] : m.recording
      const id = m.timeline.rows[i]?.id || m.practiceSlot
      const death = m.vitality?.deaths[id],
        ended = m.vitality?.ended[id]
      const end = death ?? ended
      const point = end === undefined ? undefined : tape?.[end]
      const age =
        end === undefined
          ? 1
          : (tick - 1 - end + (m.phase === 'rewind' ? 36 - m.rewindLeft : 0)) / 22
      outline.visible = !!point && ended !== undefined && age < 1
      if (point && outline.visible) {
        outline.position.set(point.x, 0.23, point.z)
        outline.material.opacity = 1 - age
        outline.scale.setScalar(1 + age)
      }
      particles.forEach((part, k) => {
        part.visible = !!point && death !== undefined && age < 1
        if (!point || !part.visible) return
        part.position.set(
          point.x + Math.sin(k * 2.4) * age * 1.6,
          1 + age * (k % 4) - 2 * age * age,
          point.z + Math.cos(k * 2.4) * age * 1.6,
        )
        part.scale.setScalar(1 - age)
      })
      mat.uniforms.strength.value = ghost
        ? 0.36
        : m.vitality?.impacts.some((h) => h.targetId === id && tick - h.tick < 9)
          ? 4
          : 1.5
      body.visible = shadow.visible = !!p && death === undefined
      trail.forEach((dot, j) => {
        const old = tape?.[tick - 3 - j * 2]
        dot.visible = !ghost && !!old && !!p && Math.hypot(old.x - p.x, old.z - p.z) > 0.1
        if (dot.visible) dot.position.set(old.x, 0.63, old.z)
      })
      if (!p) return
      if (i && Math.hypot(p.x - m.actors[0].x, p.z - m.actors[0].z) < 0.35) body.visible = false
      const prev = tape[tick - 2]
      const walk = !ghost && prev && (prev.x !== p.x || prev.z !== p.z) ? Math.sin(tick * 0.37) : 0
      body.position.set(p.x, 0.128, p.z)
      body.rotation.y = Math.atan2(-p.dx, -p.dz)
      shadow.position.set(p.x, 0.19, p.z)
      legs[0].rotation.x = walk * 0.63
      legs[1].rotation.x = -walk * 0.63
      torso.position.y = 1.02 + Math.abs(walk) * 0.05
    })
    this.effects.forEach((e) => e.draw(m.practiceSlot ? -1 : tick))
    this.practiceEffects.forEach((e) => e.draw(m.practiceSlot ? tick : -1))
    renderer.render(this.scene, this.camera)
  }
}
