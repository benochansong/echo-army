import * as T from 'three'
import { glowMap } from './floor'
import { soldier } from './model'

// Holograms keep their surface normals, with scan lines and a bright rim.
export function hologram(strength: number, opacity = 1) {
  return new T.ShaderMaterial({
    uniforms: { strength: { value: strength }, opacity: { value: opacity } },
    transparent: opacity < 1,
    vertexShader: `
      varying vec3 n;
      void main() {
        n = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 n;
      uniform float strength;
      uniform float opacity;
      void main() {
        float rim = pow(1. - abs(n.z), 2.);
        float light = max(dot(n,normalize(vec3(-.4,.85,.3))),0.);
        float scan = .84 + .16 * sin(gl_FragCoord.y * 2.);
        vec3 rgb = vec3(.014,.09,.13) + strength * scan *
          (vec3(.035,.74,.76)*(.13 + .57*light) + rim*vec3(.1,1.,1.));
        gl_FragColor = vec4(rgb,opacity);
      }`,
  })
}

export class Intro {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 50)
  private squad: T.Group[] = []
  constructor() {
    this.camera.position.z = 10
    this.scene.add(new T.HemisphereLight(0xb6ddff, 0x233556, 1.65))
    for (const [color, power, x, y, z] of [
      [0xf1fcff, 3.2, -4, 7, 3],
      [0x12edff, 6, 2, 1, -3],
      [0x66ceff, 1.45, 5, 1, 1],
    ]) {
      const l = new T.DirectionalLight(color, power)
      l.position.set(x, y, z)
      this.scene.add(l)
    }
    const { body, head, torso } = soldier(true)
    body.rotation.y = 2.29
    torso.rotation.z = -0.045
    head.rotation.y = -0.26
    head.rotation.x = -0.11
    const glow = new T.Sprite(
      new T.SpriteMaterial({
        color: 0x00f6ff,
        map: glowMap(),
        opacity: 0.7,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    )
    glow.scale.set(0.55, 0.19, 1)
    glow.position.set(-0.1, 0, -0.32)
    head.add(glow)
    for (let i = 0; i < 3; i++) {
      const unit = i ? body.clone() : body
      if (i) {
        const holo = hologram(i === 1 ? 0.93 : 0.49)
        unit.traverse((m) => {
          if (m instanceof T.Mesh) m.material = holo
        })
        unit.rotation.y -= i * 0.18
      }
      this.scene.add(unit)
      this.squad.push(unit)
    }
  }
  draw(renderer: T.WebGLRenderer, aspect: number) {
    const height = Math.max(1.69, 2.53 / aspect)
    this.camera.left = (-aspect * height) / 2
    this.camera.right = -this.camera.left
    this.camera.top = height / 2
    this.camera.bottom = -height / 2
    this.camera.updateProjectionMatrix()
    this.squad.forEach((unit, i) => {
      const scale = 1 - i * 0.156
      unit.scale.setScalar(scale)
      unit.position.set(
        (0.168 + 0.136 * i) * height * aspect,
        height * (0.37 - i * 0.069) - 2.12 * scale,
        -i * 1.8,
      )
    })
    renderer.render(this.scene, this.camera)
  }
}
