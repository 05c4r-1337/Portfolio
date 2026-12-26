// three.js background: a freestyle quad in front of a flight through a bando.
// The quad is positioned in screen pixels so the text layout can treat it as a circle.

import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Bando } from './bando'
import { Quad } from './quad'

export type Attitude = { pitch: number; yaw: number; roll: number }

export type FrameState = {
  dt: number // seconds since the last frame
  x: number // quad centre in viewport px
  y: number
  r: number // prop-tip radius in px
  lean: { x: number; z: number } // tilt from flying around, in view space
  trick: Attitude // extra rotation around the quad's own axes
  throttle: number // 0..1
  travel: number // how far we have flown through the building
  veil: number // 0..1, how much the building is dimmed behind the quad
  camera: { roll: number; pitch: number }
}

export class FlightScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)
  private bando = new Bando()
  private quad = new Quad()
  private lean = new THREE.Group()
  private view = new THREE.Group()
  private veilScene = new THREE.Scene()
  private veilCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private veil = new THREE.MeshBasicMaterial({ color: '#0b0a09', transparent: true, depthTest: false, depthWrite: false }) // --bg
  private width = 1
  private height = 1

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.autoClear = false
    this.camera.position.set(0, 0, 10)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.55
    pmrem.dispose()
    const key = new THREE.DirectionalLight('#ffd9bd', 2.6)
    key.position.set(-3, 5, 5)
    const rim = new THREE.DirectionalLight('#ff7a3a', 2.4)
    rim.position.set(4, 2, -4)
    this.scene.add(key, rim)

    // Three-quarter view from the front and above. Lean is applied outside it (what the
    // viewer sees), tricks inside it (around the quad's own axes).
    this.view.rotation.set(0.78, 0.5, 0)
    this.view.add(this.quad.root)
    this.lean.add(this.view)
    this.scene.add(this.lean)
    this.veilScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.veil))
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.bando.resize(w / h)
    this.renderer.setSize(w, h, false)
  }

  /** World units per CSS pixel on the z=0 plane. */
  private unitsPerPx() {
    const visible = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z
    return visible / this.height
  }

  frame(s: FrameState) {
    const u = this.unitsPerPx()
    this.lean.position.set((s.x - this.width / 2) * u, -(s.y - this.height / 2) * u, 0)
    this.lean.scale.setScalar(s.r * u)
    this.lean.rotation.set(s.lean.x, 0, s.lean.z)
    this.quad.root.rotation.set(s.trick.pitch, s.trick.yaw, s.trick.roll)
    this.quad.spin(s.throttle, s.dt)
    this.bando.update(s.travel, s.camera.roll, s.camera.pitch)

    this.renderer.clear()
    this.renderer.render(this.bando.scene, this.bando.camera)
    this.veil.opacity = s.veil
    if (s.veil > 0) this.renderer.render(this.veilScene, this.veilCamera)
    this.renderer.clearDepth()
    if (s.y > -s.r * 2 && s.y < this.height + s.r * 2) this.renderer.render(this.scene, this.camera)
  }
}
