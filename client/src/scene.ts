// three.js background: a molten, noise-displaced orb plus a drifting star field.
// The orb is positioned in screen pixels so the text layout can treat it as a circle.

import * as THREE from 'three'

// Ashima / Stefan Gustavson 3D simplex noise (MIT).
const SIMPLEX = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`

const ORB_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uDistort;
varying vec3 vNormal;
varying vec3 vView;
varying float vNoise;
${SIMPLEX}
float field(vec3 p){ return snoise(p*1.05+vec3(uTime*0.2)) + 0.22*snoise(p*2.3-vec3(uTime*0.33)); }
vec3 displace(vec3 p){ return p*(1.0+field(p)*uDistort); }
void main(){
  vec3 n=normalize(position);
  vec3 t=normalize(cross(n, abs(n.y)<0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0)));
  vec3 b=cross(n,t);
  vec3 p0=displace(n);
  vec3 p1=displace(normalize(n+t*0.01));
  vec3 p2=displace(normalize(n+b*0.01));
  vec3 dn=normalize(cross(p1-p0,p2-p0));
  if(dot(dn,n)<0.0) dn=-dn;
  vNoise=field(n);
  vec4 mv=modelViewMatrix*vec4(p0,1.0);
  vView=normalize(-mv.xyz);
  vNormal=normalize(normalMatrix*dn);
  gl_Position=projectionMatrix*mv;
}`

const ORB_FRAGMENT = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uHot;
uniform vec3 uRim;
varying vec3 vNormal;
varying vec3 vView;
varying float vNoise;
void main(){
  vec3 n=normalize(vNormal); vec3 v=normalize(vView);
  vec3 light=normalize(vec3(-0.55,0.75,0.65));
  float diff=max(dot(n,light),0.0);
  float fres=pow(1.0-max(dot(n,v),0.0),2.4);
  vec3 base=mix(uDeep,uHot,smoothstep(-0.55,0.9,vNoise));
  vec3 col=base*(0.18+0.82*diff)+uRim*fres*1.15;
  col+=pow(max(dot(reflect(-light,n),v),0.0),28.0)*0.35;
  gl_FragColor=vec4(col,1.0);
}`

const GLOW_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vUv;
void main(){
  float d=length(vUv-0.5)*2.0;
  float a=smoothstep(1.0,0.25,d)*uStrength;
  gl_FragColor=vec4(uColor*a,a);
}`

export class OrbScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
  private orb: THREE.Mesh
  private glow: THREE.Mesh
  private stars: THREE.Points
  private orbUniforms
  private width = 1
  private height = 1
  /** Outer extent of the displaced surface relative to the base radius. */
  readonly bulge = 1.1

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x000000, 0)
    this.camera.position.set(0, 0, 8)

    this.orbUniforms = {
      uTime: { value: 0 },
      uDistort: { value: 0.08 },
      uDeep: { value: new THREE.Color('#24145c') },
      uHot: { value: new THREE.Color('#ff6a2b') },
      uRim: { value: new THREE.Color('#ffc59e') },
    }
    this.orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 48),
      new THREE.ShaderMaterial({ uniforms: this.orbUniforms, vertexShader: ORB_VERTEX, fragmentShader: ORB_FRAGMENT }),
    )

    this.glow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color('#ff5a1f') }, uStrength: { value: 0.32 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: GLOW_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )

    const count = 1600
    const pos = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26
      pos[i * 3 + 1] = (Math.random() - 0.5) * 40
      pos[i * 3 + 2] = -Math.random() * 14
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.stars = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: '#b9b2ff', size: 0.035, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false }),
    )

    this.scene.add(this.stars, this.glow, this.orb)
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
  }

  /** World units per CSS pixel on the z=0 plane. */
  private unitsPerPx() {
    const visible = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z
    return visible / this.height
  }

  /**
   * @param x,y orb centre in viewport px
   * @param r   base radius in px (the surface bulges up to r * bulge)
   */
  frame(time: number, x: number, y: number, r: number, distort: number, scrollY: number, tilt: { x: number; y: number }) {
    const u = this.unitsPerPx()
    const wx = (x - this.width / 2) * u
    const wy = -(y - this.height / 2) * u
    this.orb.position.set(wx, wy, 0)
    this.orb.scale.setScalar(r * u)
    this.orb.rotation.y = time * 0.12 + tilt.x * 0.6
    this.orb.rotation.x = tilt.y * 0.4
    this.glow.position.set(wx, wy, -1)
    this.glow.scale.setScalar(r * u * 5.2)
    this.orbUniforms.uTime.value = time
    this.orbUniforms.uDistort.value = distort

    this.stars.position.y = scrollY * u * 0.25
    this.stars.rotation.y = time * 0.01

    this.renderer.render(this.scene, this.camera)
  }
}
