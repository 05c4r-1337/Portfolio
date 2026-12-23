// The backdrop: an abandoned concrete building ("bando") at dusk, seen through a
// wide FPV camera. Endless, because everything wraps around in z as we fly forward.

import * as THREE from 'three'

const HAZE = new THREE.Color('#4a2413')
const ROW = 8 // distance between pillar rows
const ROWS = 14
const COLUMNS = [-17, -10.5, -4.6, 4.6, 10.5, 17]
const DEPTH = ROW * ROWS
const FLOOR = -2
const CEILING = 2.6

type Loose = { x: number; z: number; s: number; r: number }

export class Bando {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(78, 1, 0.1, DEPTH)
  private frame = new THREE.Group()
  private rubble: THREE.InstancedMesh
  private rubbleAt: Loose[] = []
  private dust: THREE.Points
  private dustBase: Float32Array
  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()

  constructor() {
    this.scene.background = HAZE
    this.scene.fog = new THREE.Fog(HAZE, 2, DEPTH * 0.62)

    const concrete = new THREE.MeshLambertMaterial({ color: '#2a2523' })
    // Low sun ahead of us, so everything is mostly silhouette with a lit edge.
    this.scene.add(new THREE.AmbientLight('#6d5a55', 0.7))
    const sun = new THREE.DirectionalLight('#ff9a5c', 1.6)
    sun.position.set(-6, 3, -5)
    this.scene.add(sun)

    const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, CEILING - FLOOR, 0.95), concrete, ROWS * COLUMNS.length)
    const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(44, 0.55, 0.7), concrete, ROWS)
    let i = 0
    for (let r = 0; r < ROWS; r++) {
      for (const x of COLUMNS) pillars.setMatrixAt(i++, this.m.makeTranslation(x, (CEILING + FLOOR) / 2, -r * ROW))
      beams.setMatrixAt(r, this.m.makeTranslation(0, CEILING - 0.27, -r * ROW))
    }
    const slab = new THREE.BoxGeometry(60, 0.2, DEPTH + ROW * 2)
    const floor = new THREE.Mesh(slab, concrete)
    floor.position.set(0, FLOOR - 0.1, -DEPTH / 2)
    const ceiling = new THREE.Mesh(slab, concrete)
    ceiling.position.set(0, CEILING + 0.1, -DEPTH / 2)
    this.frame.add(pillars, beams)
    for (const m of [pillars, beams]) m.frustumCulled = false
    this.scene.add(this.frame, floor, ceiling)

    const rubbleCount = 70
    this.rubble = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.6, 0.8), concrete, rubbleCount)
    this.rubble.frustumCulled = false
    for (let n = 0; n < rubbleCount; n++) {
      const side = Math.random() < 0.5 ? -1 : 1 // keep the flight line clear
      this.rubbleAt.push({ x: side * (3 + Math.random() * 14), z: Math.random() * DEPTH, s: 0.15 + Math.random() ** 2 * 0.9, r: Math.random() * 3 })
    }
    this.scene.add(this.rubble)

    const dustCount = 260
    this.dustBase = new Float32Array(dustCount * 3)
    for (let n = 0; n < dustCount; n++) {
      this.dustBase[n * 3] = (Math.random() - 0.5) * 14
      this.dustBase[n * 3 + 1] = FLOOR + Math.random() * (CEILING - FLOOR)
      this.dustBase[n * 3 + 2] = Math.random() * 40
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.dustBase.slice(), 3))
    this.dust = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: '#ffb48a', size: 0.022, transparent: true, opacity: 0.5, depthWrite: false }),
    )
    this.dust.frustumCulled = false
    this.scene.add(this.dust)
  }

  resize(aspect: number) {
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
  }

  /** @param travel metres flown forward @param roll,pitch camera attitude in radians */
  update(travel: number, roll: number, pitch: number) {
    this.frame.position.z = travel % ROW
    this.camera.rotation.set(pitch, 0, roll)

    this.rubbleAt.forEach((b, n) => {
      this.q.setFromEuler(this.e.set(0, b.r, b.r * 0.1))
      this.m.compose(new THREE.Vector3(b.x, FLOOR + b.s * 0.25, ((b.z + travel) % DEPTH) - DEPTH), this.q, new THREE.Vector3(b.s, b.s, b.s))
      this.rubble.setMatrixAt(n, this.m)
    })
    this.rubble.instanceMatrix.needsUpdate = true

    const pos = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let n = 0; n < pos.count; n++) pos.setZ(n, ((this.dustBase[n * 3 + 2] + travel) % 40) - 42)
    pos.needsUpdate = true
  }
}
