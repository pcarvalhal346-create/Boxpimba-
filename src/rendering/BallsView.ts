import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Mesh, OctahedronGeometry, ShaderMaterial,
} from 'three';
import { BALL } from '../config/gameplay';
import { BALL_Z } from '../config/visuals';
import { ELEMENTS, NEUTRAL_COLOR } from '../elements/elements';
import type { Ball } from '../entities/ball';
import { damp } from '../utils/math';
import { CrystalMesh, MAX_LIGHTS, shared } from './crystal';
import { Decal, type Decals } from './Decals';
import { facetGeometry, trianglesOf } from './facets';

const POINTS = 26;
/** Seconds between trail samples: fixed, so the trail has the same length at any frame rate */
const SAMPLE = 1 / 90;
const MAX = BALL.max;

interface Trail { x: Float32Array; y: Float32Array; head: number; count: number; color: Color; seen: boolean; acc: number }

export class BallsView extends Group {
  private readonly cores: InstancedMesh;
  private readonly coreColor = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private readonly orbiters = new CrystalMesh(facetGeometry(trianglesOf(new OctahedronGeometry(1), [0.7, 1.3, 0.7])), MAX * 6);
  private readonly ribbon: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly trails = new Map<number, Trail>();
  private readonly pos = new BufferAttribute(new Float32Array(MAX * POINTS * 2 * 3), 3);
  private readonly tint = new BufferAttribute(new Float32Array(MAX * POINTS * 2 * 4), 4);
  private readonly m = new Matrix4();
  private readonly target = new Color();
  private readonly pulse = new Map<number, number>();

  constructor() {
    super();
    const g = new IcosahedronGeometry(1, 3);
    g.setAttribute('iColor', this.coreColor);
    this.coreColor.setUsage(DynamicDrawUsage);
    this.cores = new InstancedMesh(g, new ShaderMaterial({
      uniforms: { uView: shared.uView },
      vertexShader: `attribute vec3 iColor; varying vec3 vN,vC; void main(){ vN=normal; vC=iColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 uView; varying vec3 vN,vC; void main(){ float f=clamp(dot(normalize(vN),uView),0.,1.); vec3 c=mix(vC*1.9,vec3(1.8)+vC*.5,smoothstep(.35,.95,f)); gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }), MAX);
    this.cores.frustumCulled = false;

    const rg = new BufferGeometry();
    rg.setAttribute('position', this.pos.setUsage(DynamicDrawUsage));
    rg.setAttribute('aTint', this.tint.setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let b = 0; b < MAX; b++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const k = (b * POINTS + i) * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    rg.setIndex(index);
    this.ribbon = new Mesh(rg, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: `attribute vec4 aTint; varying vec4 vT; varying float vS; void main(){ vT=aTint; vS=mod(float(gl_VertexID),2.)*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec4 vT; varying float vS; void main(){ float e=1.-abs(vS); gl_FragColor=vec4((vT.rgb*(e*1.1)+vec3(.8)*pow(e,6.)*vT.a)*vT.a*vT.a,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 4;
    this.add(this.ribbon, this.cores, this.orbiters);
  }

  reset(): void {
    this.trails.clear();
    this.pulse.clear();
  }
  /** Cuts the trail when a ball jumps (portal), so it doesn't streak across the arena */
  cut(x: number, y: number): void {
    for (const t of this.trails.values()) {
      if (Math.hypot(t.x[t.head]! - x, t.y[t.head]! - y) > 1.2) t.count = 0;
    }
  }
  kick(id: number): void {
    this.pulse.set(id, 1);
  }

  update(balls: readonly Ball[], decals: Decals, dt: number, ahead: number, time: number, neutral = NEUTRAL_COLOR, scale = 1): void {
    for (const t of this.trails.values()) t.seen = false;
    let orb = 0;
    const lights = shared.uLightPos.value;
    for (const l of lights) l.w = 0;
    balls.forEach((b, i) => {
      if (i >= MAX) return;
      const x = b.x + (b.held ? 0 : b.vx * ahead);
      const y = b.y + (b.held ? 0 : b.vy * ahead);
      let t = this.trails.get(b.id);
      if (!t) {
        t = { x: new Float32Array(POINTS), y: new Float32Array(POINTS), head: 0, count: 0, color: new Color(neutral), seen: true, acc: 0 };
        this.trails.set(b.id, t);
      }
      t.seen = true;
      const hex = b.spectrum ? 0xffffff : b.element ? ELEMENTS[b.element].color : neutral;
      this.target.set(hex);
      if (b.spectrum) this.target.setHSL((time * 0.9) % 1, 0.85, 0.6);
      t.color.lerp(this.target, damp(24, dt));
      t.acc += dt;
      if (t.count === 0 || t.acc >= SAMPLE) {
        t.acc = 0;
        t.head = (t.head + 1) % POINTS;
        t.x[t.head] = x;
        t.y[t.head] = y;
        t.count = Math.min(POINTS, t.count + 1);
      }
      this.writeTrail(i, t, x, y, b, time);

      const p = (this.pulse.get(b.id) ?? 0) * (1 - damp(10, dt));
      this.pulse.set(b.id, p);
      const fade = b.ttl < 1.2 ? 0.55 + 0.45 * Math.sin(time * 30) : 1;
      const r = b.radius * scale * (1 + p * 0.35);
      // Stretch along the direction of travel right after a hit
      const a = Math.atan2(b.vy, b.vx);
      const st = b.held ? 1 : 1 + p * 0.25;
      const c = Math.cos(a);
      const s = Math.sin(a);
      this.m.set(c * r * st, -s * r / st, 0, x, s * r * st, c * r / st, 0, y, 0, 0, r, BALL_Z * scale, 0, 0, 0, 1);
      this.cores.setMatrixAt(i, this.m);
      this.coreColor.setXYZ(i, t.color.r * fade, t.color.g * fade, t.color.b * fade);
      const halo = t.color.getHex();
      decals.draw(Decal.halo, x, y, 0.3, r * 5.2, r * 5.2, halo, (0.3 + p * 0.45) * fade);

      const charges = Math.min(6, b.charges);
      for (let k = 0; k < charges; k++) {
        const o = time * 5.5 + (k / charges) * Math.PI * 2;
        this.orbiters.place(orb, x + Math.cos(o) * r * 2.1, y + Math.sin(o) * r * 2.1, BALL_Z * scale + 0.05, 0.045 * scale, 0.045 * scale, 0.045 * scale, o);
        this.orbiters.paint(orb++, hex, 0, 0, 0.15, 0, k * 0.3, 0, 1);
      }
      if (i < MAX_LIGHTS) {
        lights[i]!.set(x, y, BALL_Z + 0.25, (b.element || b.spectrum ? 0.8 : 0.32) + p * 0.9);
        shared.uLightColor.value[i]!.copy(t.color);
      }
    });
    for (const [id, t] of this.trails) if (!t.seen) { this.trails.delete(id); this.pulse.delete(id); }
    const n = Math.min(MAX, balls.length);
    this.cores.count = n;
    this.cores.instanceMatrix.needsUpdate = true;
    this.coreColor.needsUpdate = true;
    this.orbiters.commit(orb);
    this.ribbon.geometry.setDrawRange(0, n * (POINTS - 1) * 6);
    this.pos.needsUpdate = this.tint.needsUpdate = true;
  }

  private writeTrail(slot: number, t: Trail, hx: number, hy: number, b: Ball, time: number): void {
    let nx = 0;
    let ny = 1;
    let px = hx;
    let py = hy;
    const width = b.radius * (b.element === 'fire' ? 1.25 : 0.95);
    for (let i = 0; i < POINTS; i++) {
      const alive = i < t.count;
      const k = (t.head - i + POINTS) % POINTS;
      const x = i === 0 || !alive ? px : t.x[k]!;
      const y = i === 0 || !alive ? py : t.y[k]!;
      const dx = px - x;
      const dy = py - y;
      const len = Math.hypot(dx, dy);
      if (len > 1e-4) { nx = -dy / len; ny = dx / len; }
      px = x;
      py = y;
      const u = i / (POINTS - 1);
      let w = alive ? width * (1 - u) : 0;
      let wob = 0;
      if (b.element === 'energy') wob = Math.sin(i * 2.3 + time * 60) * 0.07 * u;
      else if (b.element === 'fire') w *= 1 + 0.35 * Math.sin(i * 1.1 - time * 26) * u;
      const v = (slot * POINTS + i) * 2;
      this.pos.setXYZ(v, x + nx * (w + wob), y + ny * (w + wob), BALL_Z);
      this.pos.setXYZ(v + 1, x - nx * (w - wob), y - ny * (w - wob), BALL_Z);
      const a = alive ? 1 - u : 0;
      this.tint.setXYZW(v, t.color.r, t.color.g, t.color.b, a);
      this.tint.setXYZW(v + 1, t.color.r, t.color.g, t.color.b, a);
    }
  }
}
