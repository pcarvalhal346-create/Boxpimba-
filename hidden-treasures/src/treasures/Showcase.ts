import * as THREE from 'three';
import { damp } from '../core/math';
import { Particles } from '../core/Particles';
import { RARITY, byId } from './catalog';
import { buildTreasure } from './models';

/** soft studio used for reflections on metal */
export function studioEnv(r: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 d; void main(){ float y = normalize(d).y; vec3 c = mix(vec3(.32,.22,.15), vec3(.95,.78,.6), smoothstep(-.5,.1,y)); c = mix(c, vec3(.42,.6,.72), smoothstep(.05,.8,y)); gl_FragColor = vec4(c,1.); }',
  })));
  for (const [x, y, z, w, h, k] of [[-5, 5, 5, 4, 3, 9], [6, 3, 3, 1.6, 5, 5], [0, 7, -4, 5, 1.5, 6]] as const) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.92, 0.8).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.03).texture;
  p.dispose();
  return t;
}

/** Turntable for looking at one object, drawn over the dimmed world. Also paints inventory thumbnails. */
export class Showcase {
  active = false;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly holder = new THREE.Group();
  private readonly rays: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly veil: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly sparks = new Particles();
  private readonly thumbs = new Map<string, string>();
  private def = '';
  private step = -1;
  private t = 0;
  private vx = 0;
  private vy = 0;
  private spin = 0;
  private grabbed = false;
  private zoom = 1;
  private celebrate = false;

  constructor(private readonly r: THREE.WebGLRenderer) {
    const key = new THREE.DirectionalLight('#ffe2bd', 2.6), rim = new THREE.DirectionalLight('#9fd0e0', 1.6);
    key.position.set(-3, 4, 5);
    rim.position.set(4, 1, -3);
    this.scene.add(key, rim, new THREE.AmbientLight('#fff0dd', 0.5), this.holder, this.sparks.mesh);
    const screen = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy*2., .999, 1.); }';
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { k: { value: 0 } }, vertexShader: screen,
      fragmentShader: 'varying vec2 vUv; uniform float k; void main(){ float d = distance(vUv, vec2(.4,.5)); gl_FragColor = vec4(mix(vec3(.13,.20,.21), vec3(.05,.09,.10), smoothstep(.1,.8,d)), k*(.80+.12*smoothstep(.2,.7,d))); }',
    }));
    this.veil.frustumCulled = false;
    this.veil.renderOrder = -10;
    this.rays = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 }, c: { value: new THREE.Color() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; uniform float k, t; uniform vec3 c; void main(){ float r = length(vUv), a = atan(vUv.y, vUv.x);
        float b = .5+.5*sin(a*7.+t*.35); b *= .6+.4*sin(a*11.-t*.5); float g = pow(max(0.,1.-r/ max(.001,k)), 1.8);
        gl_FragColor = vec4(c*(.35*g + .75*smoothstep(.25,.9,b)*g)*k, 1.); }`,
    }));
    this.rays.position.z = -1.6;
    this.rays.renderOrder = -5;
    this.scene.add(this.veil, this.rays);
  }

  show(def: string, condition: number, celebrate: boolean): void {
    this.active = true;
    this.celebrate = celebrate;
    this.def = def;
    this.step = -1;
    this.t = celebrate ? 0 : 0.6;
    this.zoom = 1;
    this.vx = this.vy = 0;
    this.spin = celebrate ? 9 : 1.5;
    this.holder.rotation.set(0.18, celebrate ? -2.4 : -0.5, 0);
    this.rays.material.uniforms.c!.value.set(RARITY[byId(def).rarity].color);
    this.setCondition(condition);
  }
  /** swaps the finish as an object is cleaned */
  setCondition(c: number): void {
    const s = Math.round(c * 10);
    if (s === this.step) return;
    this.step = s;
    this.holder.clear();
    this.holder.add(buildTreasure(byId(this.def), c));
  }
  hide(): void {
    this.active = false;
  }
  grab(on: boolean): void {
    this.grabbed = on;
  }
  drag(dx: number, dy: number): void {
    this.vx = dx * 0.55;
    this.vy = dy * 0.55;
    this.rotate(dx * 0.0095, dy * 0.0095);
  }
  wheel(d: number): void {
    this.zoom = Math.min(1.7, Math.max(0.75, this.zoom * Math.exp(-d * 0.0011)));
  }
  shine(n = 16): void {
    this.sparks.burst({ x: 0, y: 0, z: 0.4 }, n, '#fff0c0', 1.6, 1.4, 0.045, 1, 0.6);
  }
  private rotate(x: number, y: number): void {
    // about the screen axes, so dragging always feels the same
    this.holder.quaternion.premultiply(q.setFromAxisAngle(Y, x)).premultiply(q.setFromAxisAngle(X, y));
  }

  render(dt: number): void {
    const before = this.t;
    this.t += dt;
    const grow = Math.min(1, this.t / 0.65), back = 1 + 2.2 * (grow - 1) ** 3 + 1.2 * (grow - 1) ** 2;
    this.holder.scale.setScalar(Math.max(0.001, back) * this.zoom);
    if (!this.grabbed) {
      this.spin = damp(this.spin, 0.35, 2.4, dt);
      this.vx = damp(this.vx, 0, 3, dt);
      this.vy = damp(this.vy, 0, 3, dt);
      this.rotate(this.spin * dt + this.vx * dt * 0.6, this.vy * dt * 0.6);
    }
    this.holder.position.y = Math.sin(this.t * 1.3) * 0.03;
    if (this.celebrate) {
      if (before < 0.12 && this.t >= 0.12) this.sparks.burst({ x: 0, y: 0, z: 0.2 }, 34, '#b58c58', 3, 2.4, 0.075, 0.9, 7);
      if (before < 0.42 && this.t >= 0.42) this.shine(46);
      if (Math.random() < dt * 5) this.sparks.burst({ x: (Math.random() - 0.5) * 1.8, y: -0.8, z: 0.3 }, 1, '#ffe9b5', 0.2, 0.9, 0.028, 1.5, -0.1);
    }
    this.sparks.update(dt);
    this.veil.material.uniforms.k!.value = Math.min(1, this.t / 0.35);
    this.rays.material.uniforms.k!.value = damp(this.rays.material.uniforms.k!.value, this.celebrate ? 0.8 : 0.42, 4, dt);
    this.rays.material.uniforms.t!.value = this.t;

    const size = this.r.getSize(v2), wide = size.x / size.y > 1.05;
    this.cam.aspect = size.x / size.y;
    this.cam.position.set(0, 0, wide ? 6.4 : 7.6);
    // leave room for the card: right side on wide screens, below on tall ones
    this.cam.setViewOffset(size.x, size.y, wide ? size.x * 0.16 : 0, wide ? 0 : size.y * 0.2, size.x, size.y);
    this.cam.updateProjectionMatrix();
    this.r.clearDepth();
    this.r.render(this.scene, this.cam);
  }

  /** data URL of the object, rendered once per kind and finish */
  thumb(def: string, condition: number): string {
    const step = Math.round(condition * 5) / 5, key = def + step;
    const hit = this.thumbs.get(key);
    if (hit) return hit;
    const S = 144, rt = new THREE.WebGLRenderTarget(S, S, { samples: 4 }), g = buildTreasure(byId(def), step);
    g.rotation.set(0.22, -0.42, 0);
    const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    cam.position.z = 4.75;
    const vis = [this.veil, this.rays, this.holder, this.sparks.mesh] as THREE.Object3D[];
    vis.forEach((o) => (o.visible = false));
    this.scene.add(g);
    const old = this.r.getClearAlpha();
    this.r.setRenderTarget(rt);
    this.r.setClearAlpha(0);
    this.r.clear();
    this.r.render(this.scene, cam);
    const px = new Uint8Array(S * S * 4);
    this.r.readRenderTargetPixels(rt, 0, 0, S, S, px);
    this.r.setRenderTarget(null);
    this.r.setClearAlpha(old);
    this.scene.remove(g);
    vis.forEach((o) => (o.visible = true));
    rt.dispose();
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const x = cv.getContext('2d')!, im = x.createImageData(S, S);
    for (let row = 0; row < S; row++)
      for (let i = 0; i < S * 4; i++) {
        const v = px[(S - 1 - row) * S * 4 + i]!;
        // render targets hold linear light; the page expects sRGB
        im.data[row * S * 4 + i] = i % 4 === 3 ? v : 255 * (v / 255) ** (1 / 2.2);
      }
    x.putImageData(im, 0, 0);
    const url = cv.toDataURL();
    this.thumbs.set(key, url);
    return url;
  }
}
const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), v2 = new THREE.Vector2();
