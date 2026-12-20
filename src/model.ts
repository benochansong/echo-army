import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

type Parent = T.Object3D
type Mat = T.Material
const shapes = new Map<string, T.BufferGeometry>()

function part(
  parent: Parent,
  geometry: T.BufferGeometry,
  material: Mat,
  x: number,
  y: number,
  z: number,
) {
  const mesh = new T.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

export function box(
  parent: Parent,
  material: Mat,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  bevel = 0,
) {
  const id = [w, h, d, bevel].join()
  if (!shapes.has(id))
    shapes.set(id, bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d))
  return part(parent, shapes.get(id)!, material, x, y, z)
}

export function cylinder(
  parent: Parent,
  material: Mat,
  r: number,
  h: number,
  x: number,
  y: number,
  z: number,
  n = 32,
) {
  const id = 'c' + [r, h, n].join()
  if (!shapes.has(id)) shapes.set(id, new T.CylinderGeometry(r, r, h, n))
  return part(parent, shapes.get(id)!, material, x, y, z)
}

export function group(parent: Parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

// Stack octagonal sections to form hard-surface armor with angular cheek and brow planes.
function shell(parent: Parent, material: Mat, rows: [number, number, number, number][]) {
  const vertices: number[] = [],
    indices: number[] = []
  rows.forEach(([y, w, d, z], row) => {
    const base = row * 8
    for (const [u, v] of [
      [-0.64, -1],
      [0.64, -1],
      [1, -0.51],
      [1, 0.56],
      [0.62, 1],
      [-0.62, 1],
      [-1, 0.56],
      [-1, -0.51],
    ]) {
      vertices.push(w * u, y, z + d * v)
    }
    for (let i = 0; i < 8 && row > 0; i++) {
      const a = base + i,
        b = base + ((i + 1) % 8)
      indices.push(a - 8, a, b, b, b - 8, a - 8)
    }
    for (let i = 1; i < 7; i++) {
      if (row === 0) indices.push(0, i, i + 1)
      if (row === rows.length - 1) indices.push(base, base + i + 1, base + i)
    }
  })
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setIndex(indices)
  const faceted = geo.toNonIndexed()
  faceted.computeVertexNormals()
  return part(parent, faceted, material, 0, 0, 0)
}

function link(parent: Parent, mat: Mat, w: number, d: number, a: number[], b: number[]) {
  const start = new T.Vector3(...a),
    end = new T.Vector3(...b)
  const mid = start.clone().lerp(end, 0.5)
  const mesh = box(parent, mat, w, d, start.distanceTo(end), mid.x, mid.y, mid.z, 0.035)
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), end.sub(start).normalize())
  return mesh
}

export function soldier(detailed = false) {
  const body = new T.Group()
  const armor = (color: number, metalness = 0.28) =>
    new T.MeshStandardMaterial({ color, metalness, roughness: 0.58 })
  const white = armor(0xe1ebef),
    gray = armor(0x778b9b),
    black = armor(0x121c2c),
    dark = armor(0x273548)
  const rubber = armor(0x080e16, 0.08),
    gold = armor(0xffbb24, 0.12)
  const glass = armor(0x092c47, 0.65)
  const light = new T.MeshBasicMaterial({ color: 0x34f6ff })
  const bright = new T.MeshBasicMaterial({ color: 0xcfffff })
  const torso = group(body, 0, 1.02, 0)
  box(torso, black, 0.53, 0.61, 0.37, 0, 0.27, 0, 0.08)
  box(torso, dark, 0.48, 0.49, 0.27, 0, 0.39, 0.235, 0.05)
  box(torso, white, 0.48, 0.45, 0.18, 0, 0.428, 0.303, 0.04)
  shell(torso, white, [
    [0.28, 0.21, 0.2, -0.04],
    [0.45, 0.34, 0.24, -0.04],
    [0.56, 0.33, 0.225, -0.04],
    [0.64, 0.215, 0.16, -0.02],
  ])
  box(torso, rubber, 0.4, 0.115, 0.09, 0, 0.444, -0.26, 0.02)
  box(torso, light, 0.16, 0.019, 0.01, 0, 0.463, -0.309)
  cylinder(torso, rubber, 0.2, 0.13, 0, 0.64, 0, 12)
  cylinder(torso, gray, 0.216, 0.055, 0, 0.642, 0, 12)
  for (let j = 0; j < 3; j++)
    box(torso, dark, 0.43, 0.083, 0.14, 0, 0.085 + j * 0.085, -0.166, 0.023)
  box(body, black, 0.57, 0.23, 0.38, 0, 0.963, 0, 0.05)
  box(body, gray, 0.21, 0.124, 0.06, 0, 1, -0.204, 0.015)

  const head = group(torso, 0, 0.854, -0.068)
  shell(head, black, [
    [-0.208, 0.123, 0.154, -0.042],
    [-0.065, 0.224, 0.242, 0],
    [0.11, 0.217, 0.224, 0],
    [0.193, 0.15, 0.159, 0],
  ])
  shell(head, glass, [
    [-0.073, 0.191, 0.251, -0.012],
    [0.075, 0.222, 0.26, -0.01],
    [0.117, 0.214, 0.22, 0],
  ])
  shell(head, white, [
    [0.055, 0.235, 0.268, -0.011],
    [0.098, 0.235, 0.268, -0.011],
    [0.21, 0.178, 0.18, 0.006],
    [0.246, 0.123, 0.122, 0.012],
  ])
  shell(head, white, [
    [-0.229, 0.109, 0.123, -0.097],
    [-0.182, 0.177, 0.17, -0.058],
    [-0.086, 0.209, 0.181, -0.056],
    [-0.055, 0.204, 0.162, -0.045],
  ])
  shell(head, dark, [
    [-0.22, 0.073, 0.058, -0.204],
    [-0.1, 0.116, 0.061, -0.218],
    [-0.061, 0.087, 0.044, -0.22],
  ])
  box(head, light, 0.289, 0.038, 0.016, 0, -0.003, -0.274, 0.006)
  box(head, bright, 0.252, 0.013, 0.018, 0, -0.001, -0.275)
  for (const s of [-1, 1]) {
    box(head, light, 0.146, 0.033, 0.014, 0.182 * s, -0.002, -0.204).rotation.y = -1.05 * s
    box(head, rubber, 0.063, 0.233, 0.153, 0.212 * s, -0.021, 0.011, 0.028)
    cylinder(head, gray, 0.093, 0.067, 0.223 * s, -0.006, 0.011, 8).rotation.z = Math.PI / 2
    cylinder(head, dark, 0.072, 0.07, 0.227 * s, -0.006, 0.011, 8).rotation.z = Math.PI / 2
    box(head, white, 0.056, 0.146, 0.23, 0.171 * s, -0.118, -0.119, 0.024).rotation.x = 0.36
    if (detailed) {
      box(head, black, 0.018, 0.045, 0.082, 0.265 * s, -0.006, 0.011, 0.004)
      box(head, light, 0.02, 0.009, 0.054, 0.266 * s, -0.006, 0.011)
      box(head, black, 0.046, 0.04, 0.194, 0.088 * s, 0.169, -0.197).rotation.x = -0.85
      box(head, gray, 0.052, 0.012, 0.224, 0.086 * s, 0.244, 0.016)
      for (let j = 0; j < 3; j++)
        box(head, black, 0.014, 0.055, 0.013, 0.205 * s, -0.114, -0.144 + 0.025 * j).rotation.x =
          0.36
      box(head, gold, 0.012, 0.03, 0.108, 0.239 * s, 0.081, -0.07)
    }
  }
  if (detailed) {
    for (let j = 0; j < 4; j++)
      box(head, rubber, 0.126 - j * 0.008, 0.013, 0.016, 0, -0.115 - j * 0.024, -0.28 + j * 0.004)
    box(head, rubber, 0.155, 0.037, 0.018, 0, 0.088, -0.288, 0.005)
    box(head, gray, 0.098, 0.013, 0.018, 0, 0.087, -0.292)
    box(torso, black, 0.056, 0.52, 0.056, -0.201, 0.71, 0.33, 0.01)
    cylinder(torso, black, 0.013, 0.28, -0.201, 1.072, 0.33, 8)
    for (let j = 0; j < 4; j++) box(torso, black, 0.4, 0.031, 0.01, 0, 0.33 + j * 0.053, 0.397)
  }
  const legs: T.Group[] = []
  for (const s of [-1, 1]) {
    const leg = group(body, 0.158 * s, 0.94, 0)
    legs.push(leg)
    box(leg, black, 0.216, 0.85, 0.231, 0, -0.4, 0, 0.044)
    box(leg, white, 0.232, 0.32, 0.253, 0, -0.226, 0, 0.04)
    box(leg, gray, 0.235, 0.175, 0.149, 0, -0.455, -0.074, 0.03)
    box(leg, white, 0.214, 0.27, 0.225, 0, -0.657, 0, 0.03)
    box(leg, black, 0.238, 0.159, 0.355, 0, -0.86, -0.059, 0.032)
    box(body, dark, 0.14, 0.21, 0.214, s * 0.293, 0.944, -0.03, 0.02)
    const shoulder = group(torso, s * 0.36, 0.488, 0)
    shoulder.rotation.z = s * 0.19
    box(shoulder, black, 0.25, 0.37, 0.28, 0, -0.075, 0, 0.064)
    shell(shoulder, white, [
      [-0.102, 0.15, 0.185, 0],
      [0.081, 0.163, 0.191, 0],
      [0.164, 0.12, 0.154, 0],
      [0.19, 0.078, 0.096, 0],
    ])
    box(shoulder, gold, 0.304, 0.04, 0.275, 0, -0.083, 0)
    if (detailed) {
      for (let j = 0; j < 3; j++)
        box(shoulder, black, 0.014, 0.09, 0.036, 0.159 * s, 0.019, -0.064 + 0.058 * j).rotation.x =
          -0.37
      for (let j = 0; j < 3; j++)
        box(shoulder, gray, 0.28, 0.036, 0.25, 0, -0.152 - 0.042 * j, 0, 0.009)
      box(torso, dark, 0.068, 0.225, 0.107, s * 0.219, 0.467, -0.223, 0.01).rotation.z = s * 0.22
    }
  }

  // Both hands and the weapon share the same pitch so the grip stays aligned.
  const gun = group(torso, 0.128, 0.37, -0.28)
  const pitch = detailed ? -0.32 : 0
  gun.rotation.x = pitch
  const grip = (z: number) => [
    0.128,
    0.37 - 0.09 * Math.cos(pitch) - z * Math.sin(pitch),
    -0.28 - 0.09 * Math.sin(pitch) + z * Math.cos(pitch),
  ]
  for (const s of [-1, 1]) {
    const elbow = [s * 0.366, 0.133, s < 0 ? -0.279 : -0.01]
    const hand = grip(s < 0 ? -0.64 : -0.18)
    link(torso, black, 0.202, 0.193, [s * 0.36, 0.454, 0], elbow)
    link(torso, black, 0.172, 0.175, elbow, hand)
    const arm = link(
      torso,
      white,
      0.206,
      0.217,
      elbow,
      elbow.map((n, i) => n + (hand[i] - n) * 0.67),
    )
    if (detailed) {
      const cuff = 0.335 * Math.hypot(...elbow.map((n, i) => hand[i] - n)) - 0.045
      box(arm, gray, 0.208, 0.22, 0.023, 0, 0, cuff, 0.006)
      box(arm, black, 0.212, 0.105, 0.105, 0, 0, cuff - 0.106, 0.01)
      box(arm, light, 0.215, 0.015, 0.066, 0, 0, cuff - 0.106)
    }
    box(torso, rubber, 0.163, 0.18, 0.194, ...(hand as [number, number, number]), 0.035)
    if (detailed)
      for (let j = 0; j < 4; j++)
        box(
          torso,
          dark,
          0.171,
          0.084,
          0.036,
          hand[0],
          hand[1] + 0.024,
          hand[2] + 0.067 - j * 0.045,
          0.009,
        )
  }
  box(gun, rubber, 0.139, 0.173, 1.034, 0, 0, -0.39, 0.018)
  box(gun, dark, 0.161, 0.21, 0.484, 0, 0.009, -0.262, 0.019)
  box(gun, white, 0.166, 0.122, 0.393, 0, 0.029, -0.69, 0.016)
  box(gun, gray, 0.173, 0.058, 0.472, 0, 0.085, -0.257, 0.007)
  box(gun, black, 0.12, 0.254, 0.146, 0, -0.165, -0.376, 0.015).rotation.x = 0.2
  cylinder(gun, black, 0.064, 0.295, 0, 0.002, -1.002, 12).rotation.x = Math.PI / 2
  cylinder(gun, dark, 0.086, 0.129, 0, 0.002, -1.13, 8).rotation.x = Math.PI / 2
  cylinder(gun, rubber, 0.063, 0.13, 0, 0.002, -1.133, 12).rotation.x = Math.PI / 2
  box(gun, light, 0.178, 0.026, 0.156, 0, 0.013, -0.22)
  if (detailed) {
    box(gun, rubber, 0.109, 0.056, 0.258, 0, 0.146, -0.276, 0.01)
    cylinder(gun, dark, 0.084, 0.232, 0, 0.21, -0.279, 8).rotation.x = Math.PI / 2
    cylinder(gun, glass, 0.061, 0.236, 0, 0.21, -0.279, 8).rotation.x = Math.PI / 2
    for (let j = 0; j < 13; j++) box(gun, dark, 0.146, 0.029, 0.019, 0, 0.114, -0.874 + j * 0.03)
    for (let j = 0; j < 6; j++)
      box(gun, black, 0.171, 0.055, 0.024, 0, 0.032, -0.862 + j * 0.042, 0.004).rotation.x = 0.28
    box(gun, gold, 0.167, 0.024, 0.193, 0, -0.049, -0.62)
    for (let j = 0; j < 4; j++)
      box(gun, gray, 0.129, 0.026, 0.149, 0, -0.161 - j * 0.032, -0.381 - j * 0.006)
  }
  return { body, torso, head, legs, gun }
}
