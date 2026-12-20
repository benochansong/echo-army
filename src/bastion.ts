import * as T from 'three'
import {
  rules as R,
  armor,
  letters,
  final,
  commander,
  roster,
  Samples,
  windowAt,
  type Formation,
  type State,
  type BattleFilm,
} from './legion'
import type { Recording, Pose } from './rules'
import type { Orbit } from './replayScene'
import { settings, quality, limits } from './feedback'
const gold = 0xffdb50,
  red = 0xff4650,
  cyan = 0x5efbff,
  ink = 0x102139,
  steel = 0x49627e
const colors = [0x36d8ff, 0x39f4da, 0x98fff6, 0x63cfff, 0x85aaff]
const obj = new T.Object3D(),
  color = new T.Color()
class Batch {
  mesh: T.InstancedMesh
  constructor(scene: T.Scene, geo: T.BufferGeometry, n: number, light = false) {
    const mat = light
      ? new T.MeshBasicMaterial()
      : new T.MeshStandardMaterial({ roughness: 0.56, metalness: 0.22, flatShading: true })
    this.mesh = new T.InstancedMesh(geo, mat, n)
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    scene.add(this.mesh)
  }
  add(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    yaw = 0,
    tilt = 0,
    roll = 0,
  ) {
    obj.position.set(x, y, z)
    obj.rotation.set(tilt, yaw, roll, 'YXZ')
    obj.scale.set(w, h, d)
    obj.updateMatrix()
    const m = this.mesh,
      i = m.count++
    m.setMatrixAt(i, obj.matrix)
    m.setColorAt(i, color.setHex(tint))
  }
  flush() {
    for (const attr of [this.mesh.instanceMatrix, this.mesh.instanceColor]) {
      if (!attr || !this.mesh.count) continue
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, this.mesh.count * attr.itemSize)
      attr.needsUpdate = true
    }
  }
}
function deck() {
  const c = document.createElement('canvas')
  c.width = 1920
  c.height = 1120
  const g = c.getContext('2d')!
  g.scale(40, 40)
  g.translate(24, 14)
  g.fillStyle = '#0e1c2e'
  g.fillRect(-24, -14, 48, 28)
  for (let i = -24; i < 24; i++)
    for (let j = -14; j < 14; j++) {
      g.fillStyle = (i + j) % 2 ? '#132538' : '#15283c'
      g.fillRect(i, j, 0.98, 0.98)
      g.fillStyle = '#365064'
      g.fillRect(i, j, 0.047, 0.047)
    }
  g.fillStyle = '#091524'
  g.fillRect(-24, -14, 48, 10)
  for (const [i, x] of R.centers.entries()) {
    g.fillStyle = '#173550'
    g.fillRect(x - 3, -3, 6, 14)
    g.fillStyle = '#1a4052'
    g.fillRect(x - 0.5, -3, 1, 14)
    for (const s of [-1, 1]) {
      g.fillStyle = '#34778a'
      g.fillRect(x + s * 3, -3, 0.04, 14)
      for (let j = 0; j < 11; j++) {
        g.fillStyle = '#4fa6ae'
        g.fillRect(x + s * 3, j, s * 0.22, 0.035)
      }
    }
    g.fillStyle = '#5599ac'
    g.font = 'bold 1.25px sans-serif'
    g.textAlign = 'center'
    g.fillText(letters[i], x, 5.8)
  }
  g.fillStyle = '#ed933d'
  for (let i = -24; i < 24; i++) g.fillRect(i, -0.1, 0.53, 0.06)
  g.strokeStyle = '#36738a'
  g.lineWidth = 0.08
  g.strokeRect(-23.9, -13.9, 47.8, 27.8)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const plane = new T.Mesh(new T.PlaneGeometry(48, 28), new T.MeshBasicMaterial({ map }))
  plane.rotation.x = -Math.PI / 2
  return plane
}
export class Bastion {
  private scene = new T.Scene()
  private wide = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  private lens = new T.PerspectiveCamera(52, 1, 0.1, 240)
  private boxes = new Batch(this.scene, new T.BoxGeometry(), 1100)
  private lights = new Batch(this.scene, new T.BoxGeometry(), 900, true)
  private drums = new Batch(this.scene, new T.CylinderGeometry(0.5, 0.5, 0.5 * 2, 12), 120)
  private hoops = new Batch(this.scene, new T.TorusGeometry(1, 0.036, 5, 40), 45, true)
  private gems = new Batch(this.scene, new T.OctahedronGeometry(0.5), 10, true)
  private batches = [this.boxes, this.lights, this.drums, this.hoops, this.gems]
  private sun = new T.DirectionalLight(0xe0f2ff, 2.25)
  private ray = new T.Raycaster()
  private ground = new T.Plane(new T.Vector3(0, 1, 0), 0)
  private pointer = new T.Vector2()
  private vec = new T.Vector3()
  private plan?: Formation
  private paths: Recording[] = []
  private current = new Samples([])
  private previous = new Samples([])
  particles = 0
  constructor() {
    this.sun.position.set(-8, 24, 9)
    this.scene.background = new T.Color(0x050d19)
    this.scene.add(deck(), this.sun, new T.HemisphereLight(0xb8e5ff, 0x354565, 1.6))
  }
  map(aspect: number) {
    const h = Math.max(12.6, 25 / aspect),
      o = this.wide
    Object.assign(o, { top: h, bottom: -h, left: -h * aspect, right: h * aspect })
    o.position.set(0, 52, 40)
    o.lookAt(0, 0, 0)
    o.updateProjectionMatrix()
    o.updateMatrixWorld()
    return o
  }
  aim(x: number, y: number, rect: DOMRect, top: number, h: number) {
    this.pointer.set(((x - rect.left) * 2) / rect.width - 1, 1 - ((y - rect.top - top) * 2) / h)
    this.ray.setFromCamera(this.pointer, this.wide)
    return this.ray.ray.intersectPlane(this.ground, this.vec)
  }
  project(x: number, z: number, y = 0) {
    return this.vec.set(x, y, z).project(this.wide)
  }
  setPlan(f?: Formation) {
    if (f !== this.plan) {
      this.plan = f
      this.paths = f ? roster(f) : []
      this.current = new Samples(this.paths)
      this.previous = new Samples(this.paths)
    }
  }
  private unit(
    p: Pose,
    x: number,
    z: number,
    i: number,
    walking: boolean,
    t: number,
    selected = false,
  ) {
    const a = Math.atan2(-p.dx, -p.dz),
      c = Math.cos(a),
      s = Math.sin(a)
    const tint = i < 0 ? 0xf6fbff : selected ? 0xaffff1 : colors[i],
      step = walking ? Math.sin(t * 0.36) * 0.43 : 0
    const part = (
      side: number,
      y: number,
      front: number,
      w: number,
      h: number,
      d: number,
      mat: number,
      rot = 0,
      lit = false,
    ) => {
      ;(lit ? this.lights : this.boxes).add(
        x + c * side - s * front,
        y,
        z - s * side - c * front,
        w,
        h,
        d,
        mat,
        a,
        rot,
      )
    }
    part(0, 0.03, 0, 0.82, 0.035, 0.64, 0x081524)
    for (let k = -1; k <= 1; k += 2) {
      part(0.145 * k, 0.34, k * step * 0.33, 0.21, 0.61, 0.25, steel, step * k)
      part(k * 0.32, 0.94, 0.17, 0.18, 0.23, 0.56, tint)
      part(k * 0.33, 1.07, 0, 0.21, 0.18, 0.27, tint)
    }
    part(0, 0.87, 0, 0.52, 0.59, 0.35, tint)
    part(0, 0.85, -0.22, 0.37, 0.45, 0.19, ink)
    part(0, 0.9, -0.33, 0.27, 0.07, 0.025, i < 0 ? gold : tint, 0, true)
    part(0, 1.37, 0, 0.5, 0.44, 0.46, tint)
    part(0, 1.36, 0.228, 0.48, 0.24, 0.06, ink)
    part(0, 1.37, 0.266, 0.34, 0.072, 0.03, i < 0 ? gold : cyan, 0, true)
    part(-0.33, 1.175, 0, 0.175, 0.025, 0.19, i < 0 ? gold : selected ? 0xffffff : ink, 0, true)
    const recoil = p.fired && !settings.reduced ? 0.14 : 0
    part(0.2, 1.04, 0.61 - recoil, 0.155, 0.18, 0.82, ink)
    part(0.2, 1.14, 0.75 - recoil, 0.07, 0.042, 0.46, i < 0 ? gold : tint, 0, true)
    if (i < 0) {
      this.hoops.add(x, 0.09, z, 0.63, 0.63, 0.63, gold, 0, Math.PI / 2)
      this.gems.add(x, 2.21, z, 0.49, 0.69, 0.4, gold, 0, Math.PI)
    } else if (walking && !settings.reduced && quality())
      this.lights.add(x, 0.12, z + 0.42, 0.19, 0.025, 0.58, tint)
  }
  private tower(x: number, hp: number, max: number, t: number, focus: boolean, drop: number) {
    const z = R.towerZ,
      open = windowAt(t) >= 0,
      ratio = hp / max
    const light = !hp ? 0x2b5462 : focus ? gold : open ? 0xff5e37 : 0x57bbff
    this.drums.add(x, 0.16, z, 6.55, 0.32, 6.55, ink)
    this.hoops.add(x, 0.34, z, 3.14, 3.14, 3.14, light, 0, Math.PI / 2)
    const y = 1.55 - drop
    if (y < -1.4) return
    this.drums.add(x, y, z, 4, 2.64, 4, steel)
    this.drums.add(x, y + 1.33, z, 3.36, 0.17, 3.36, ink)
    this.hoops.add(x, y + 1.45, z, 1.48, 1.48, 1.48, light, 0, Math.PI / 2)
    this.gems.add(x, y + 1.5, z, 1.92, 2.23, 1.92, light, settings.reduced ? 0 : t * 0.025)
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5,
        s = Math.sin(a),
        c = Math.cos(a),
        r = 2.24 + (open ? 0.32 : 0) + (1 - ratio) * 0.44
      const h = y + ((k % 3) - 1) * (1 - ratio) * 0.8
      this.boxes.add(
        x + s * r,
        h,
        z + c * r,
        1.24,
        2.4,
        0.69,
        k % 2 ? 0x38546f : 0x54708b,
        a,
        0.3 * (1 - ratio),
      )
      this.lights.add(x + s * r, h + 1.22, z + c * r, 1.14, 0.048, 0.42, light, a)
      this.lights.add(x + s * (r + 0.36), h + 0.2, z + c * (r + 0.36), 0.11, 1.6, 0.04, light, a)
    }
  }
  render(
    renderer: T.WebGLRenderer,
    cam: T.Camera,
    t: number,
    frames: State[],
    selected = -1,
    drill?: Pose,
    ending = 0,
    follow = 0,
  ) {
    for (const b of this.batches) b.mesh.count = 0
    const f = this.plan,
      a = frames[t],
      max = armor(f?.size ?? 30)
    const open = t >= final && !!a && !a.towers.some(Boolean)
    this.sun.intensity = 2.25 * (1 - ending)
    for (let i = -5; i <= 5; i++) {
      this.boxes.add(4 * i, 0.45, -13.35, 3.85, 0.9, 1.25, steel)
      this.lights.add(4 * i, 0.92, -13.35, 3.2, 0.06, 0.15, cyan)
    }
    const size = (open ? 1 : 0.6) * (1 - ending)
    if (size > 0.02) {
      this.gems.add(
        0,
        1.9,
        -11,
        4 * size,
        4 * size,
        4 * size,
        open ? 0xff4a20 : 0x487597,
        settings.reduced ? 0 : t * 0.045,
      )
      for (let j = 0; j < 3; j++) {
        const r = size * (2.65 + j * 0.3)
        this.hoops.add(
          0,
          2,
          -11,
          r,
          r,
          r,
          open ? 0xff9962 : 0x4480ac,
          settings.reduced ? 0 : t * 0.013 + j,
          Math.PI / 3 + j,
        )
      }
    }
    for (let i = 0; i < 5; i++) {
      let drop = 0
      if (a && !a.towers[i]) {
        if (t >= R.windows[1][0]) {
          let dt = 0
          while (dt < 25 && frames[t - dt]?.towers[i] === 0) dt++
          drop = dt * 0.23
        } else drop = 1.38
      }
      this.tower(R.centers[i], a?.towers[i] ?? max, max, t, i === selected, drop)
    }
    if (drill) {
      for (const x of [-0.5, 0.5]) this.lights.add(x, 0.06, 5, 0.05, 0.06, 10, gold)
      this.lights.add(0, 0.06, 10, 1, 0.05, 0.06, gold)
    }
    this.current.read(t)
    this.previous.read(t - 1)
    if (f)
      for (let i = 0; i < f.size; i++) {
        const s = f.slots[i],
          p = this.current.at(i),
          last = this.previous.at(i)
        this.unit(
          p,
          p.x + s.x,
          p.z + s.z,
          s.g,
          !!last && (last.z !== p.z || last.x !== p.x),
          t,
          selected === s.g || follow === i + 1,
        )
      }
    const p = drill ?? a?.p ?? commander,
      prev = frames[t - 1]?.p
    this.unit(p, p.x, p.z, -1, !!prev && (prev.z !== p.z || prev.x !== p.x), t)
    this.particles = 0
    const q = quality()
    for (let age = 0; age < 5 + 2 * q; age++) {
      const sample = frames[t - age]
      if (!sample) break
      if (sample.laser !== undefined)
        this.lights.add(sample.laser, 1.15, 0, 2.4 * (1 - age / 9), 0.22, 28, 0xff3547)
      for (const e of sample.events) {
        if (e.type !== 'shot') continue
        const h = e.shot,
          o = h.origin,
          point = h.point!,
          c = !h.actor
            ? gold
            : h.actor === follow
              ? 0xffffff
              : f?.slots[h.actor - 1].g === selected
                ? cyan
                : 0x44a3ad
        if (age < (!h.actor || h.actor === follow ? 4 : 2)) {
          this.lights.add(
            (point.x + o.x) / 2,
            1.06,
            (point.z + o.z) / 2,
            h.actor ? 0.033 : 0.105,
            0.04,
            h.distance,
            c,
            Math.atan2(o.dx, o.dz),
          )
          this.lights.add(o.x + o.dx, 1.06, o.z + o.dz, 0.2, 0.17, 0.2, c)
        }
        if (h.damage && !settings.reduced) {
          for (let k = 0; k <= q && this.particles < limits[q]; k++) {
            const theta = h.actor * 2.4 + k * 4
            this.lights.add(
              point.x + Math.sin(theta) * age * 0.14,
              1 + age * 0.28,
              point.z + Math.cos(theta) * age * 0.14,
              0.084,
              0.27,
              0.09,
              k ? 0xff9930 : gold,
              theta,
              age * 0.25,
            )
            this.particles++
          }
        }
      }
    }
    if (a?.warning) {
      const x = a.warning.x
      for (const k of [-1, 1]) this.lights.add(x + k * R.beam, 0.16, 0, 0.1, 0.07, 28, red)
      for (let j = -13; j <= 13; j += 2)
        this.lights.add(x, 0.18, j, 2.36, 0.04, 0.37, 0xfd3b42, 0.36)
      for (const k of [-1, 1])
        this.lights.add(x + k * 0.51, 1.85, 1, 1.34, 0.065, 0.22, 0xffd9cf, k * 0.61)
    }
    for (const b of this.batches) b.flush()
    renderer.render(this.scene, cam)
  }
  replay(
    f: BattleFilm,
    t: number,
    mode: number,
    id: number,
    aspect: number,
    orbit: Orbit,
    ending: number,
  ) {
    this.setPlan(f.plan)
    if (mode === 1) return this.map(aspect)
    const cam = this.lens,
      scale = Math.max(1, 1 / aspect)
    cam.aspect = aspect
    if (mode === 3) {
      cam.position.set(
        orbit.x + Math.sin(orbit.angle) * orbit.radius * scale,
        Math.max(5, orbit.height),
        orbit.z + Math.cos(orbit.angle) * orbit.radius * scale,
      )
      cam.lookAt(orbit.x, 1, orbit.z)
    } else if (mode === 2) {
      const s = f.plan.slots[id - 1],
        p = s ? this.paths[id - 1][t] : f.frames[t].p,
        x = p.x + (s?.x ?? 0),
        z = p.z + (s?.z ?? 0)
      cam.position.set(x - p.dx * 4 * scale - p.dz, 3.9, z - p.dz * 4 * scale + p.dx)
      cam.lookAt(x + p.dx * 6, 1.35, z + p.dz * 6)
    } else if (t >= final && f.frames[t].towers.every((v) => !v)) {
      const p = f.frames[t].p
      cam.position.set(p.x + 2, 6, p.z + 6 * scale)
      cam.lookAt(0, 1, -6)
      if (!settings.reduced && settings.shake)
        cam.position.x += Math.sin(ending * 30) * 0.13 * (1 - ending)
    } else {
      const mark = f.markers.filter((e) => e.type === 'break' && e.tick < 300 === t < 300).at(-1)
      if (mark?.type === 'break' && t >= mark.tick - 56 && t < mark.tick + 42) {
        const x = R.centers[mark.part]
        cam.position.set(x + 4, 14 * scale, 14 * scale)
        cam.lookAt(x, 1, 0)
      } else return this.map(aspect)
    }
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return cam
  }
}
export const bastion = new Bastion()
