import * as THREE from 'three';
import { Mesher } from '../core/Mesher';
import { Rng } from '../core/math';

export const SUN = new THREE.Vector3(-0.52, 0.36, -0.77).normalize();
export const HAZE = '#f2dcc2';

/** Late-afternoon dome with high cirrus in the shader, plus low-poly clouds that drift by. */
export class Sky {
  readonly group = new THREE.Group();
  readonly dome: THREE.Mesh;
  private readonly time = { value: 0 };
  private readonly clouds: THREE.InstancedMesh;

  constructor() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: this.time, uSun: { value: SUN }, uHaze: { value: new THREE.Color(HAZE) } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `
        varying vec3 vDir; uniform float uTime; uniform vec3 uSun, uHaze;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fb(vec2 p){ return .5*n(p)+.25*n(p*2.1+3.)+.125*n(p*4.3)+.0625*n(p*8.7); }
        void main(){
          vec3 d = normalize(vDir); float y = max(d.y, 0.);
          vec3 c = mix(uHaze, vec3(.62,.77,.80), smoothstep(.02,.30,y));
          c = mix(c, vec3(.24,.47,.63), smoothstep(.22,.95,y));
          float s = max(dot(d, uSun), 0.);
          c += vec3(1.,.62,.32) * (pow(s, 6.)*.22 + pow(s, 48.)*.38);
          c = mix(c, vec3(1.35,1.18,.92), smoothstep(.9988,.9993,s));
          vec2 p = d.xz / (d.y + .16);
          float w = fb(vec2(p.x*.8 + uTime*.006, p.y*2.6));
          c = mix(c, vec3(1.,.93,.84), smoothstep(.46,.72,w) * smoothstep(.05,.3,y) * .6);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.IcosahedronGeometry(700, 4), mat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    const rng = new Rng(77);
    const puff = new Mesher(rng);
    for (const [x, y, z, r] of [[0, 0, 0, 1], [1.15, -0.12, 0.1, 0.78], [-1.1, -0.15, -0.1, 0.72], [0.45, 0.42, 0.1, 0.7], [-0.5, 0.25, 0.3, 0.66], [2, -0.3, 0, 0.45], [-1.85, -0.32, 0, 0.42]] as const)
      puff.ico(r, 1, '#fff6ea', { p: [x, y, z], s: [1.25, 0.62, 0.9], rough: 0.05, vary: 0.01 });
    this.clouds = new THREE.InstancedMesh(puff.build(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#e9c6ae', emissiveIntensity: 0.3, fog: false }), 22);
    const o = new THREE.Object3D();
    for (let i = 0; i < 22; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(260, 520), s = rng.range(14, 36);
      o.position.set(Math.cos(a) * r, rng.range(75, 150), Math.sin(a) * r);
      o.rotation.y = -a + Math.PI / 2 + rng.range(-0.4, 0.4);
      o.scale.set(s, s * rng.range(0.6, 0.9), s);
      o.updateMatrix();
      this.clouds.setMatrixAt(i, o.matrix);
    }
    this.clouds.frustumCulled = false;
    this.group.add(this.dome, this.clouds);
  }
  update(t: number, eye: THREE.Vector3): void {
    this.time.value = t;
    this.group.position.set(eye.x, 0, eye.z);
    this.clouds.rotation.y = t * 0.0011;
  }
}
