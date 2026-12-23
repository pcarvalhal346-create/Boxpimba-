import * as THREE from 'three';
import { Mesher, paint } from '../core/Mesher';
import { Rng, noise } from '../core/math';
import { BOUNDS, CABIN, LIGHTHOUSE, RUINS, headland, inland, trailDistance } from './layout';
import { MAX_HOLES, type Terrain } from './Terrain';
import type { Colliders } from './Colliders';

const CELL = 34;
interface Spot { x: number; y: number; z: number; s: number; r: number; tilt?: number }

/** Plants, rocks and shells: instanced per map cell, so whole cells are culled by view and distance. */
export class Flora {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly cells: { mesh: THREE.InstancedMesh; x: number; z: number; far: number }[] = [];
  private readonly rng = new Rng(2024);

  constructor(private readonly terrain: Terrain, colliders: Colliders) {
    const swayGrass = this.swaying(0.16, true), swayTree = this.swaying(0.012, false), swayBush = this.swaying(0.03, false);

    // marram grass on the dunes, softer grass inland
    const tufts = this.scatter(7000, (x, z) => {
      const d = inland(x, z);
      return d > 26 && d < 76 && noise(x * 0.09 + 5, z * 0.09) > (d < 34 ? 0.35 : -0.12) ? 1 : 0;
    }, 0.75, 1.5);
    this.place(this.tuft('#a9b06a', '#e0d59a', 0.62, 9, 0.2), swayGrass, tufts, 70, false);
    const meadow = this.scatter(8200, (x, z) => (inland(x, z) > 66 || headland(x, z) > 0.8 ? (noise(x * 0.12, z * 0.12) > -0.25 ? 1 : 0.15) : 0), 0.7, 1.35);
    this.place(this.tuft('#7f9a4e', '#c3c878', 0.4, 8, 0.24), swayGrass, meadow, 62, false);

    // sea thrift, chamomile and poppies
    for (const [petal, eye, count, f] of [
      ['#e79ab0', '#d97f9b', 420, (x: number, z: number) => headland(x, z) > 0.7 || (inland(x, z) > 40 && inland(x, z) < 66)],
      ['#fff4df', '#efbe4c', 520, (x: number, z: number) => inland(x, z) > 70],
      ['#e4694c', '#7a3a34', 240, (x: number, z: number) => inland(x, z) > 72 && x > -30],
    ] as const) this.place(this.flower(petal, eye), swayGrass, this.scatter(count, (x, z) => (f(x, z) && noise(x * 0.16 + count, z * 0.16) > 0.05 ? 1 : 0), 0.8, 1.3), 58, false);

    const gorse = this.scatter(230, (x, z) => (inland(x, z) > 60 || headland(x, z) > 0.75 ? (noise(x * 0.07 + 40, z * 0.07) > 0.1 ? 1 : 0.1) : 0), 0.7, 1.35, 2.6);
    this.place(this.gorse(), swayBush, gorse, 170, true);
    for (const p of gorse) colliders.circle(p.x, p.z, 0.5 * p.s);

    const agaves = this.scatter(34, (x, z) => (headland(x, z) > 0.8 || (inland(x, z) > 48 && inland(x, z) < 72 && x > 10) ? 1 : 0), 0.8, 1.3, 2.4);
    this.place(this.agave(), paint, agaves, 150, true);
    for (const p of agaves) colliders.circle(p.x, p.z, 0.45 * p.s);

    // umbrella pines: a wood to the west, a few loners elsewhere
    const pines = this.scatter(120, (x, z) => (inland(x, z) < 72 ? 0 : x < -36 ? 1 : 0.07), 0.8, 1.35, 3.4);
    const old: Spot[] = [[-25.5, 41], [-3.5, 45], [6, 36], [-22, 25.5]].map(([x, z], i) => ({ x: x!, z: z!, y: this.terrain.height(x!, z!), s: 1.05 + i * 0.1, r: i * 2 }));
    pines.push(...old);
    for (let v = 0; v < 2; v++) this.place(this.pine(v), swayTree, pines.filter((_, i) => i % 2 === v), 420, true);
    for (const p of pines) colliders.circle(p.x, p.z, 0.27 * p.s);
    this.place(this.cone(), paint, this.scatter(160, (x, z) => (inland(x, z) > 72 && x < -36 ? 1 : 0), 0.8, 1.3), 40, false);

    // rocks: ochre boulders under the headland, grey ones on the beach and in the shallows
    const big = this.scatter(74, (x, z) => {
      const y = this.terrain.height(x, z), d = inland(x, z);
      return y > -2.2 && y < 1.5 && (x > 42 || x < -78 || noise(x * 0.06, z * 0.06) > 0.55) && d < 26 ? 1 : 0;
    }, 0.7, 2.3, 2.5, -65, -3);
    const inlandRocks = this.scatter(60, (x, z) => (inland(x, z) > 40 ? 0.6 : 0), 0.35, 1.05, 2.2);
    const stones = [...big, ...inlandRocks];
    for (let v = 0; v < 3; v++) this.place(this.rock(v), paint, stones.filter((_, i) => i % 3 === v).map((p) => ({ ...p, y: p.y - 0.12 * p.s, tilt: 0.3 })), 300, true);
    for (const p of stones) colliders.circle(p.x, p.z, 0.82 * p.s);

    const small = (n: number, a: number, b: number): Spot[] => this.scatter(n, (x, z) => { const d = inland(x, z); return d > a && d < b ? 1 : 0; }, 0.6, 1.5);
    this.place(new Mesher(this.rng).ico(0.09, 0, '#b9a78d', { s: [1.3, 0.5, 1], rough: 0.02 }).ico(0.05, 0, '#8f8a80', { p: [0.17, 0, 0.1], s: [1, 0.5, 1.2] }).build(), paint, small(420, 2, 34), 38, false);
    this.place(this.shell(), paint, small(260, 2, 20), 32, false);
    this.place(new Mesher(this.rng).add(new THREE.TorusGeometry(0.3, 0.035, 3, 7, 4), '#5f6b3c', { r: [Math.PI / 2, 0, 0], s: [1.5, 1, 0.5], rough: 0.03 }).ico(0.08, 0, '#77793f', { p: [0.35, 0, 0.1], s: [1.6, 0.4, 1] }).build(), paint, small(110, 3, 11), 60, false);
  }

  update(t: number, eye: THREE.Vector3): void {
    this.time.value = t;
    for (const c of this.cells) c.mesh.visible = Math.hypot(c.x - eye.x, c.z - eye.z) < c.far + CELL * 0.7;
  }

  private scatter(n: number, chance: (x: number, z: number) => number, s0: number, s1: number, gap = 0, z0 = -60, z1: number = BOUNDS.maxZ + 8): Spot[] {
    const out: Spot[] = [];
    for (let g = 0; out.length < n && g < n * 45; g++) {
      const x = this.rng.range(BOUNDS.minX - 14, BOUNDS.maxX + 6), z = this.rng.range(z0, z1);
      if (this.rng.next() > chance(x, z)) continue;
      const solid = gap > 0;
      if (trailDistance(x, z) < (solid ? 2.4 : 1.15)) continue;
      if (Math.abs(x - CABIN.x) < (solid ? 8 : 4.7) && Math.abs(z - CABIN.z) < (solid ? 9 : 5.8)) continue;
      if (Math.hypot(x - RUINS.x, z - RUINS.z) < (solid ? 9 : 0) || Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 4.5) continue;
      if (this.terrain.slope(x, z) > (solid ? 0.8 : 0.7)) continue;
      if (solid && out.some((o) => Math.hypot(o.x - x, o.z - z) < gap)) continue;
      out.push({ x, z, y: this.terrain.height(x, z), s: this.rng.range(s0, s1), r: this.rng.range(0, 6.28) });
    }
    return out;
  }

  private place(geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], far: number, shadow: boolean): void {
    const cells = new Map<string, Spot[]>();
    for (const p of spots) {
      const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`;
      const list = cells.get(k);
      if (list) list.push(p);
      else cells.set(k, [p]);
    }
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (const [k, list] of cells) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => {
        o.position.set(p.x, p.y, p.z);
        o.rotation.set((p.tilt ?? 0) * Math.sin(p.r * 3), p.r, (p.tilt ?? 0) * Math.cos(p.r * 5));
        o.scale.setScalar(p.s);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        const w = this.rng.range(-0.07, 0.07);
        mesh.setColorAt(i, c.setRGB(1 + w, 1 + w * 0.6, 1 - w * 0.4));
      });
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      const [i, j] = k.split(',').map(Number) as [number, number];
      this.cells.push({ mesh, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, far });
      this.group.add(mesh);
    }
  }

  private swaying(amount: number, soft: boolean): THREE.Material {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: soft ? THREE.DoubleSide : THREE.FrontSide });
    mat.customProgramCacheKey = () => `sway${amount}${soft}`;
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = this.time;
      s.uniforms.uHoles = this.terrain.holes;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform vec3 uHoles[${MAX_HOLES}];`).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec2 root = instanceMatrix[3].xz;
         float gust = sin(uTime*1.3 + root.x*.22 + root.y*.17) + .5*sin(uTime*2.9 + root.x*.7);
         transformed.xz += vec2(.8,.45) * gust * ${amount.toFixed(3)} * position.y * position.y;
         ${soft ? `for (int i = 0; i < ${MAX_HOLES}; i++) if (uHoles[i].z > 0. && distance(root, uHoles[i].xy) < uHoles[i].z * 1.75) transformed *= 0.;` : ''}`,
      );
      // blades light like the ground they grow from, on both sides
      if (soft) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    return mat;
  }

  private tuft(low: string, high: string, h: number, blades: number, spread: number): THREE.BufferGeometry {
    const pos: number[] = [], col: number[] = [], a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
    for (let i = 0; i < blades; i++) {
      const t = (i / blades) * 6.28 + this.rng.range(-0.3, 0.3), r = this.rng.range(0, spread * 0.5), H = h * this.rng.range(0.65, 1.15), w = 0.022;
      const x = Math.cos(t) * r, z = Math.sin(t) * r, lx = Math.cos(t) * spread, lz = Math.sin(t) * spread, px = -Math.sin(t) * w, pz = Math.cos(t) * w;
      const mid = [x + lx * 0.4, H * 0.6, z + lz * 0.4], tip = [x + lx * 1.2, H, z + lz * 1.2];
      const tri = (v: number[][], k: number[]): void => v.forEach((p, j) => { pos.push(...p); c.copy(a).lerp(b, k[j]!); col.push(c.r, c.g, c.b); });
      const [m0, m1, m2] = mid as [number, number, number];
      tri([[x - px, -0.05, z - pz], [x + px, -0.05, z + pz], [m0 + px, m1, m2 + pz]], [0, 0, 0.6]);
      tri([[x - px, -0.05, z - pz], [m0 + px, m1, m2 + pz], [m0 - px, m1, m2 - pz]], [0, 0.6, 0.6]);
      tri([[m0 - px, m1, m2 - pz], [m0 + px, m1, m2 + pz], tip], [0.6, 0.6, 1]);
    }
    return this.upLit(pos, col);
  }
  private upLit(pos: number[], col: number[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    return g;
  }
  private flower(petal: string, eye: string): THREE.BufferGeometry {
    const me = new Mesher(this.rng);
    for (const [x, z, h] of [[0, 0, 0.36], [0.12, 0.07, 0.28], [-0.1, 0.1, 0.31]] as const) {
      me.box(0.012, h, 0.012, '#7f9450', { p: [x, h / 2, z] });
      me.cyl(0.055, 0.02, 0.03, 6, petal, { p: [x, h, z] }).ico(0.02, 0, eye, { p: [x, h + 0.018, z] });
    }
    const g = me.build();
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    return g;
  }
  private gorse(): THREE.BufferGeometry {
    const me = new Mesher(this.rng);
    const blobs = [[0, 0.42, 0, 0.62], [0.5, 0.3, 0.15, 0.42], [-0.42, 0.32, -0.2, 0.46], [0.05, 0.3, -0.5, 0.4]] as const;
    for (const [x, y, z, r] of blobs) me.ico(r, 1, '#6f8a48', { p: [x, y, z], s: [1, 0.82, 1], rough: 0.09, vary: 0.12 });
    for (let i = 0; i < 46; i++) {
      const [x, y, z, r] = this.rng.pick(blobs), a = this.rng.range(0, 6.28), e = this.rng.range(0.1, 1.4);
      me.ico(this.rng.range(0.035, 0.065), 0, this.rng.next() > 0.3 ? '#f0c542' : '#f7da72', { p: [x + Math.cos(a) * Math.cos(e) * r, y + Math.sin(e) * r * 0.86, z + Math.sin(a) * Math.cos(e) * r] });
    }
    return me.build();
  }
  private agave(): THREE.BufferGeometry {
    const me = new Mesher(this.rng);
    for (let i = 0; i < 17; i++) {
      const a = i * 2.4, up = 0.35 + (i / 17) * 1.0;
      const leaf = new Mesher(this.rng).add(new THREE.ConeGeometry(0.085, 1, 4).translate(0, 0.5, 0), i % 3 ? '#8fae9a' : '#a5bfa4', { s: [1.2, 0.95 - i * 0.018, 0.45], r: [Math.PI / 2 - up, 0, 0], p: [0, 0.04, 0] });
      me.embed(leaf.build(), new THREE.Matrix4().makeRotationY(a));
    }
    return me.build();
  }
  private pine(v: number): THREE.BufferGeometry {
    const me = new Mesher(this.rng);
    const H = v ? 5.4 : 4.6, lean = v ? 0.32 : -0.22;
    me.cyl(0.17, 0.27, H * 0.5, 6, '#9c6f50', { p: [lean * 0.25, H * 0.25 - 0.1, 0], r: [0, 0, -lean * 0.1], rough: 0.02, vary: 0.1 });
    me.cyl(0.13, 0.17, H * 0.45, 6, '#a87a58', { p: [lean * 0.8, H * 0.68, 0], r: [0, 0, -lean * 0.24], rough: 0.02, vary: 0.1 });
    for (const [a, l] of [[0.4, 1.5], [2.5, 1.3], [4.4, 1.45]] as const)
      me.cyl(0.05, 0.09, l, 5, '#a87a58', { p: [lean + Math.cos(a) * l * 0.38, H * 0.9, Math.sin(a) * l * 0.38], r: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9] });
    const tops = v ? [[0, 0, 0, 1.55], [1.25, -0.16, 0.4, 1.05], [-1.1, -0.1, 0.55, 1.1], [0.1, -0.12, -1.15, 1.1]] : [[0, 0, 0, 1.35], [1.05, -0.1, -0.4, 1.05], [-1, -0.16, -0.3, 0.98], [0.1, -0.1, 1, 0.95]];
    for (const [x, y, z, r] of tops as [number, number, number, number][]) {
      me.ico(r, 1, '#769a5c', { p: [lean + x, H + y, z], s: [1.12, 0.46, 1.12], rough: 0.13, vary: 0.1 });
      me.ico(r * 0.78, 1, '#96b56c', { p: [lean + x, H + y + r * 0.24, z], s: [1.1, 0.36, 1.1], rough: 0.1, vary: 0.08 });
    }
    return me.build();
  }
  private cone(): THREE.BufferGeometry {
    return new Mesher(this.rng).cyl(0.02, 0.055, 0.1, 6, '#85603f', { p: [0, 0.03, 0], r: [1.2, 0, 0] }).cyl(0.045, 0.045, 0.02, 6, '#a27a52', { p: [0, 0.03, -0.03], r: [1.2, 0, 0] }).build();
  }
  private rock(v: number): THREE.BufferGeometry {
    const col = ['#b98f6c', '#a89a88', '#c79f74'][v]!;
    return new Mesher(this.rng).ico(1, 1, col, { s: [1.1, 0.72, 0.92], rough: 0.17, vary: 0.07, p: [0, 0.25, 0] }).ico(0.5, 0, col, { p: [0.72, 0.1, 0.5], s: [1, 0.75, 1], rough: 0.08, vary: 0.07 }).build();
  }
  private shell(): THREE.BufferGeometry {
    const me = new Mesher(this.rng);
    for (let i = 0; i < 5; i++) {
      const a = -0.7 + i * 0.35;
      me.tri([0, 0.012, 0, Math.sin(a - 0.17) * 0.09, 0.02, Math.cos(a - 0.17) * 0.09, Math.sin(a + 0.17) * 0.09, 0.02, Math.cos(a + 0.17) * 0.09], i % 2 ? '#f3c9b4' : '#fff0df');
    }
    return me.build();
  }
}
