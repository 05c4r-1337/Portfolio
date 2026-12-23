// A 5" freestyle quad built from primitives: carbon X frame, stack, LiPo on top,
// action cam in a TPU mount, tri-blade props.
//
// Local axes: +z is forward, +y is up. The prop tips sit at distance 1 from the
// centre, so the scene can scale the model straight to a pixel radius.

import * as THREE from 'three'

const MOTOR = 0.64 // centre to motor; 0.64 + 0.36 prop radius = 1
const PROP = 0.36
const TPU = '#ff6a2b'

/** 2x2 twill, drawn once and tiled over the plates. */
function carbonTexture(): THREE.Texture {
  const n = 8
  const cell = 8
  const c = document.createElement('canvas')
  c.width = c.height = n * cell
  const g = c.getContext('2d')!
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 4 < 2 ? '#3b3c40' : '#1c1d20'
      g.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(9, 9)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Flat plate in the xz plane with chamfered corners. */
function plate(w: number, l: number, h: number): THREE.BufferGeometry {
  const c = Math.min(w, l) * 0.3
  const x = w / 2
  const y = l / 2
  const s = new THREE.Shape()
  s.moveTo(-x + c, -y)
  s.lineTo(x - c, -y)
  s.lineTo(x, -y + c)
  s.lineTo(x, y - c)
  s.lineTo(x - c, y)
  s.lineTo(-x + c, y)
  s.lineTo(-x, y - c)
  s.lineTo(-x, -y + c)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 1 })
  g.rotateX(-Math.PI / 2)
  return g
}

function bladeGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(0.03, -0.018)
  s.bezierCurveTo(0.1, -0.05, 0.24, -0.045, PROP - 0.01, -0.012)
  s.quadraticCurveTo(PROP + 0.004, 0.004, PROP - 0.012, 0.018)
  s.bezierCurveTo(0.24, 0.05, 0.12, 0.045, 0.03, 0.018)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 10 })
  g.rotateX(-Math.PI / 2 + 0.38) // blade pitch
  return g
}

export class Quad {
  readonly root = new THREE.Group()
  private props: { hub: THREE.Group; dir: number }[] = []
  private blur: THREE.MeshBasicMaterial

  constructor() {
    const carbon = new THREE.MeshStandardMaterial({ map: carbonTexture(), roughness: 0.42, metalness: 0.35 })
    const black = new THREE.MeshStandardMaterial({ color: '#141417', roughness: 0.6, metalness: 0.2 })
    const metal = new THREE.MeshStandardMaterial({ color: '#8f9299', roughness: 0.28, metalness: 0.95 })
    const tpu = new THREE.MeshStandardMaterial({ color: TPU, roughness: 0.75 })
    const pcb = new THREE.MeshStandardMaterial({ color: '#1d3a30', roughness: 0.55 })
    const lipo = new THREE.MeshStandardMaterial({ color: '#25262b', roughness: 0.5 })
    const label = new THREE.MeshStandardMaterial({ color: '#e9e4da', roughness: 0.7 })
    const glass = new THREE.MeshStandardMaterial({ color: '#0a0d18', roughness: 0.05, metalness: 0.9 })
    const blade = new THREE.MeshStandardMaterial({
      color: TPU, emissive: TPU, emissiveIntensity: 0.25, roughness: 0.35,
      transparent: true, opacity: 0.8, side: THREE.DoubleSide,
    })
    this.blur = new THREE.MeshBasicMaterial({ color: TPU, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })

    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      parent.add(m)
      return m
    }
    const box = (w: number, h: number, l: number) => new THREE.BoxGeometry(w, h, l)
    const cyl = (r: number, h: number, seg = 24) => new THREE.CylinderGeometry(r, r, h, seg)

    // Frame
    add(this.root, plate(0.18, 0.72, 0.03), carbon, 0, 0, 0)
    add(this.root, plate(0.17, 0.64, 0.02), carbon, 0, 0.2, -0.02)
    for (const z of [-0.28, -0.1, 0.12, 0.25]) for (const x of [-0.065, 0.065]) add(this.root, cyl(0.011, 0.17, 10), tpu, x, 0.115, z)

    // Arms, motors, props
    const bladeGeo = bladeGeometry()
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group()
      arm.rotation.y = Math.PI / 4 + (i * Math.PI) / 2
      this.root.add(arm)
      const beam = add(arm, plate(0.085, MOTOR + 0.05, 0.04), carbon, 0, -0.015, MOTOR / 2)
      beam.name = 'arm'
      add(arm, cyl(0.072, 0.02), black, 0, 0.04, MOTOR)
      add(arm, cyl(0.068, 0.07), metal, 0, 0.09, MOTOR)
      add(arm, cyl(0.069, 0.012), tpu, 0, 0.112, MOTOR)
      add(arm, cyl(0.016, 0.06, 6), metal, 0, 0.16, MOTOR)
      add(arm, box(0.03, 0.012, 0.34), black, 0, 0.036, MOTOR * 0.48) // motor wires

      const hub = new THREE.Group()
      hub.position.set(0, 0.155, MOTOR)
      arm.add(hub)
      const dir = i % 2 ? 1 : -1
      add(hub, cyl(0.036, 0.028), tpu)
      for (let b = 0; b < 3; b++) {
        const m = add(hub, bladeGeo, blade)
        m.rotation.y = (b * Math.PI * 2) / 3
        m.scale.z = dir
      }
      hub.rotation.y = i * 0.7
      const disc = add(arm, new THREE.CircleGeometry(PROP, 48), this.blur, 0, 0.158, MOTOR)
      disc.rotation.x = -Math.PI / 2
      this.props.push({ hub, dir })
    }

    // Stack
    add(this.root, box(0.12, 0.012, 0.13), pcb, 0, 0.07, -0.02)
    add(this.root, box(0.12, 0.012, 0.13), pcb, 0, 0.12, -0.02)
    add(this.root, box(0.05, 0.02, 0.05), black, 0, 0.136, -0.02)

    // FPV camera, tilted up between the front plates
    const cam = new THREE.Group()
    cam.position.set(0, 0.115, 0.31)
    cam.rotation.x = -0.5
    this.root.add(cam)
    add(cam, box(0.1, 0.1, 0.08), black)
    add(cam, cyl(0.036, 0.05), black, 0, 0, 0.06).rotation.x = Math.PI / 2
    add(cam, new THREE.SphereGeometry(0.03, 20, 12), glass, 0, 0, 0.078)

    // LiPo with strap
    add(this.root, box(0.17, 0.15, 0.42), lipo, 0, 0.3, -0.12)
    add(this.root, box(0.173, 0.07, 0.2), label, 0, 0.3, -0.17)
    add(this.root, box(0.182, 0.162, 0.055), tpu, 0, 0.3, -0.02)

    // Action cam
    const gopro = new THREE.Group()
    gopro.position.set(0, 0.3, 0.22)
    gopro.rotation.x = -0.4
    this.root.add(gopro)
    add(gopro, box(0.19, 0.05, 0.13), tpu, 0, -0.06, 0)
    add(gopro, box(0.18, 0.13, 0.09), black, 0, 0.02, 0)
    add(gopro, box(0.075, 0.075, 0.02), black, 0.042, 0.035, 0.052)
    add(gopro, cyl(0.027, 0.012), glass, 0.042, 0.035, 0.064).rotation.x = Math.PI / 2

    // Video antenna and the two receiver whiskers
    const vtx = new THREE.Group()
    vtx.position.set(0, 0.2, -0.33)
    vtx.rotation.x = -0.55
    this.root.add(vtx)
    add(vtx, box(0.1, 0.05, 0.05), tpu)
    add(vtx, cyl(0.009, 0.2, 8), black, 0, 0.1, 0)
    add(vtx, cyl(0.032, 0.05), tpu, 0, 0.22, 0)
    for (const s of [-1, 1]) {
      const w = add(this.root, cyl(0.006, 0.26, 6), black, s * 0.1, 0.12, -0.4)
      w.rotation.set(-1.15, 0, -s * 0.75)
    }
  }

  /** @param throttle 0..1 @param dt seconds */
  spin(throttle: number, dt: number) {
    // Real props are far too fast to see; this is the slow strobe a camera shutter gives you.
    for (const p of this.props) p.hub.rotation.y += p.dir * (14 + throttle * 26) * dt
    this.blur.opacity = 0.1 + throttle * 0.16
  }
}
