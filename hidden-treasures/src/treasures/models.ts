/** Procedural models of every collectable. Each one fits a sphere of radius ~1 and faces +z. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../core/math';
import { METALS, type Metal, type ModelKind, type TreasureDef } from './catalog';

type Part = { geo: THREE.BufferGeometry; mat: 'metal' | 'dark' | 'gem' | 'glass' | 'face' | 'enamel' };
const mats = new Map<string, THREE.MeshStandardMaterial>();
let studio: THREE.Texture | null = null;
/** reflections belong to the finds only; as a scene environment they would wash out the landscape */
export function setReflections(t: THREE.Texture): void {
  studio = t;
}
const geos = new Map<string, Part[]>();

/** tarnish: worn finds are darker, rougher and tinted by their oxide */
function metal(id: Metal, condition: number, dark: boolean): THREE.MeshStandardMaterial {
  const step = Math.round(condition * 10);
  const key = `${id}${step}${dark}`;
  let m = mats.get(key);
  if (!m) {
    const d = METALS[id], k = step / 10;
    const c = new THREE.Color(d.rust).lerp(new THREE.Color(d.color), Math.min(1, 0.22 + k * 0.85));
    if (dark) c.multiplyScalar(0.42);
    m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.45 + 0.5 * k, roughness: Math.min(0.9, d.rough + (1 - k) * 0.42), flatShading: true, envMap: studio });
    mats.set(key, m);
  }
  return m;
}
function plain(kind: 'gem' | 'glass' | 'face' | 'enamel', color: string): THREE.MeshStandardMaterial {
  const key = kind + color;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, envMap: studio, flatShading: true, metalness: 0, roughness: kind === 'gem' ? 0.06 : 0.5 });
    if (kind === 'gem') m.emissive.set(color).multiplyScalar(0.22);
    if (kind === 'glass') Object.assign(m, { transparent: true, opacity: 0.2, roughness: 0.03, depthWrite: false });
    mats.set(key, m);
  }
  return m;
}

const at = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry =>
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
/** disc facing +z */
const disc = (r: number, h: number, n: number, r2 = r): THREE.BufferGeometry => at(new THREE.CylinderGeometry(r2, r, h, n), 0, 0, 0, Math.PI / 2);
const ring = (r: number, t: number, a = 6, n = 28, arc = Math.PI * 2): THREE.BufferGeometry => new THREE.TorusGeometry(r, t, a, n, arc);
const cone = (r: number, h: number, n: number): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, n);
function plate(points: readonly (readonly [number, number])[], depth: number, bevel = 0.02): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return at(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1 }), 0, 0, -depth / 2);
}
const star = (n: number, a: number, b: number): [number, number][] =>
  Array.from({ length: n * 2 }, (_, i) => { const t = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? b : a; return [Math.cos(t) * r, Math.sin(t) * r]; });

type Add = (mat: Part['mat'], g: THREE.BufferGeometry) => void;

/** low reliefs reused by coins, buttons and medals; z is the surface they sit on */
function emblem(add: Add, which: number, z: number, s: number): void {
  const m = (g: THREE.BufferGeometry): void => add('metal', g.scale(s, s, 1).translate(0, 0, z));
  if (which === 0) { // boat over waves
    m(plate([[-0.5, 0], [0.5, 0], [0.32, -0.24], [-0.34, -0.24]], 0.05, 0.01));
    m(plate([[0.03, 0.08], [0.03, 0.62], [0.42, 0.1]], 0.045, 0.01));
    m(plate([[-0.04, 0.08], [-0.04, 0.5], [-0.32, 0.1]], 0.04, 0.01));
    for (let i = -1; i <= 1; i++) m(at(ring(0.15, 0.022, 4, 8, Math.PI), i * 0.31, -0.46, 0));
  } else if (which === 1) { // anchor
    m(box(0.07, 0.95, 0.06).translate(0, -0.03, 0));
    m(box(0.44, 0.07, 0.06).translate(0, 0.26, 0));
    m(at(ring(0.12, 0.035, 5, 14), 0, 0.55, 0));
    m(at(ring(0.42, 0.04, 5, 14, Math.PI), 0, -0.1, 0, 0, 0, Math.PI));
    for (const k of [-1, 1]) m(at(cone(0.1, 0.18, 4), k * 0.42, -0.06, 0));
  } else if (which === 2) { // mermaid tail
    m(plate([[-0.1, -0.55], [0.12, -0.55], [0.24, -0.1], [0.1, 0.2], [0.48, 0.58], [0.12, 0.47], [0, 0.36], [-0.12, 0.47], [-0.48, 0.58], [-0.1, 0.2], [-0.24, -0.1]], 0.06, 0.015));
    for (let i = 0; i < 4; i++) m(at(ring(0.1, 0.014, 4, 6, Math.PI), 0, -0.4 + i * 0.13, 0.045, 0, 0, Math.PI));
  } else if (which === 3) { // queen in profile
    m(plate([[-0.3, -0.55], [0.22, -0.55], [0.1, -0.3], [0.22, -0.24], [0.2, -0.12], [0.33, -0.05], [0.22, 0.12], [0.18, 0.3], [-0.12, 0.36], [-0.3, 0.16], [-0.26, -0.15]], 0.06, 0.02));
    m(plate([[-0.24, 0.36], [0.22, 0.32], [0.3, 0.6], [0.12, 0.47], [0.02, 0.66], [-0.1, 0.48], [-0.3, 0.6]], 0.07, 0.01));
    m(at(disc(0.13, 0.08, 8), -0.36, 0.02, 0));
  } else if (which === 4) { // lyre
    for (const k of [-1, 1]) m(at(ring(0.3, 0.04, 5, 10, Math.PI * 0.9), k * 0.16, 0.05, 0, 0, 0, k > 0 ? -Math.PI * 0.45 : Math.PI * 0.55));
    m(box(0.5, 0.06, 0.06).translate(0, 0.35, 0));
    m(box(0.4, 0.09, 0.06).translate(0, -0.34, 0));
    for (let i = -1; i <= 1; i++) m(box(0.018, 0.68, 0.04).translate(i * 0.09, 0, 0));
  } else { // sun of eight points
    m(plate(star(8, 0.62, 0.3), 0.05, 0.015));
    m(at(disc(0.2, 0.12, 10, 0.12), 0, 0, 0.03));
  }
}
const beads = (add: Add, n: number, r: number, z: number, s: number): void => {
  for (let i = 0; i < n; i++) add('metal', new THREE.IcosahedronGeometry(s, 0).translate(Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r, z));
};

const BUILD: Record<ModelKind, (add: Add, v: number) => void> = {
  coin(add, v) {
    const n = [16, 26, 30, 32][v]!;
    add('metal', disc(0.94, 0.11, n));
    for (const s of [-1, 1]) {
      add('metal', at(ring(0.88, 0.05, 5, n), 0, 0, s * 0.055));
      add('dark', at(disc(0.8, 0.012, n), 0, 0, s * 0.058));
    }
    emblem(add, [0, 5, 2, 3][v]!, 0.08, 0.82);
    emblem(add, [5, 0, 0, 5][v]!, -0.08, 0.82);
    if (v > 0) for (const s of [-1, 1]) beads(add, 28, 0.76, s * 0.066, 0.027);
  },
  button(add, v) {
    add('metal', at(new THREE.SphereGeometry(1.1, 20, 5, 0, Math.PI * 2, 0, 0.82), 0, 0, -0.62, Math.PI / 2));
    add('metal', at(ring(0.82, 0.06, 6, 24), 0, 0, 0.12));
    add('dark', at(disc(0.8, 0.05, 24), 0, 0, 0.06));
    emblem(add, v ? 4 : 1, 0.47, 0.66);
    add('metal', at(ring(0.16, 0.045, 5, 12), 0, 0, -0.1, 0, Math.PI / 2));
  },
  medal(add, v) {
    if (v === 0) add('metal', at(disc(0.72, 0.1, 28), 0, -0.22, 0));
    else add('metal', plate(star(8, 0.84, 0.6), 0.1, 0.03).translate(0, -0.18, 0));
    const y = v ? -0.18 : -0.22;
    add('dark', at(disc(0.56, 0.02, 24), 0, y, 0.07));
    add('metal', at(ring(0.57, 0.045, 5, 26), 0, y, 0.07));
    const g: Part[] = [];
    emblem((m, x) => g.push({ mat: m, geo: x }), v ? 5 : 0, 0.1, 0.62);
    for (const p of g) add(p.mat, p.geo.translate(0, y, 0));
    add('metal', at(ring(0.1, 0.03, 5, 12), 0, 0.58, 0));
    add('metal', box(0.72, 0.1, 0.08).translate(0, 0.96, 0));
    for (let i = 0; i < 5; i++) add(i % 2 ? 'face' : 'enamel', box(0.12, 0.34, 0.03).translate(-0.24 + i * 0.12, 0.78, 0));
  },
  key(add, v) {
    if (v === 0) add('metal', at(ring(0.27, 0.075, 6, 16), 0, 0.68, 0));
    else for (let i = 0; i < 3; i++) add('metal', at(ring(0.17, 0.055, 6, 14), Math.cos(i * 2.094 + 1.571) * 0.2, 0.68 + Math.sin(i * 2.094 + 1.571) * 0.2, 0));
    add('metal', at(new THREE.CylinderGeometry(0.07, 0.07, 1.35, 8), 0, -0.24, 0));
    for (const y of [0.38, 0.26, -0.5]) add('metal', at(new THREE.CylinderGeometry(0.115, 0.115, 0.055, 8), 0, y, 0));
    for (const [y, w] of (v ? [[-0.6, 0.36], [-0.74, 0.22], [-0.86, 0.4]] : [[-0.62, 0.3], [-0.82, 0.34]]) as [number, number][]) add('metal', box(w, 0.1, 0.07).translate(w / 2 + 0.04, y, 0));
    if (v) add('metal', box(0.07, 0.36, 0.07).translate(0.16, -0.73, 0));
  },
  horseshoe(add) {
    const pts: [number, number][] = [];
    const arc = (r: number, a: number, b: number): void => { for (let i = 0; i <= 14; i++) { const t = a + ((b - a) * i) / 14; pts.push([Math.cos(t) * r * 0.86, Math.sin(t) * r]); } };
    arc(0.98, -1.12, Math.PI + 1.12);
    arc(0.64, Math.PI + 1.02, -1.02);
    add('metal', plate(pts, 0.13, 0.025));
    for (const t of [-0.5, 0.05, 0.6, 2.54, 3.09, 3.64]) add('dark', at(box(0.075, 0.12, 0.19), Math.cos(t) * 0.7, Math.sin(t) * 0.81, 0.01, 0, 0, t));
    for (const s of [-1, 1]) add('metal', box(0.24, 0.12, 0.24).translate(s * 0.38, -0.78, -0.03));
  },
  ring(add, v) {
    add('metal', at(ring(0.62, v ? 0.085 : 0.12, 8, 36), 0, v ? -0.22 : 0, 0).scale(1, 1, v ? 1.2 : 1.7));
    if (!v) {
      for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832; add('dark', at(box(0.02, 0.13, 0.15), Math.cos(a) * 0.735, Math.sin(a) * 0.735, 0, 0, 0, a + 0.5)); }
      return;
    }
    add('metal', at(new THREE.CylinderGeometry(0.33, 0.15, 0.24, 8), 0, 0.46, 0));
    add('gem', at(new THREE.CylinderGeometry(0.2, 0.34, 0.15, 8), 0, 0.72, 0));
    add('gem', at(new THREE.CylinderGeometry(0.34, 0.06, 0.2, 8), 0, 0.55, 0));
    for (let i = 0; i < 8; i++) add('metal', at(new THREE.CylinderGeometry(0.022, 0.03, 0.26, 5), Math.cos(i * 0.785) * 0.34, 0.6, Math.sin(i * 0.785) * 0.34));
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) add('gem', new THREE.OctahedronGeometry(0.06 - k * 0.012).translate(s * (0.42 + k * 0.1), 0.27 - k * 0.13, 0.08));
  },
  bracelet(add, v) {
    if (!v) {
      for (let i = 0; i < 19; i++) {
        const a = (i / 19) * 6.2832;
        add('metal', at(new THREE.BoxGeometry(0.19, 0.19, 0.19), Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0, a, a * 2, 0.78));
      }
      add('dark', ring(0.8, 0.035, 4, 38));
      return;
    }
    add('metal', at(new THREE.CylinderGeometry(0.86, 0.86, 0.5, 36, 1, true), 0, 0, 0, Math.PI / 2));
    add('metal', at(new THREE.CylinderGeometry(0.8, 0.8, 0.5, 36, 1, true), 0, 0, 0, Math.PI / 2).scale(1, 1, 1));
    for (const s of [-1, 1]) add('metal', at(ring(0.84, 0.06, 6, 36), 0, 0, s * 0.25));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.2832;
      add(i % 2 ? 'gem' : 'metal', at(new THREE.OctahedronGeometry(i % 2 ? 0.12 : 0.09), Math.cos(a) * 0.89, Math.sin(a) * 0.89, 0, 0, 0, a));
      for (const s of [-1, 1]) add('metal', at(ring(0.05, 0.018, 4, 8), Math.cos(a + 0.26) * 0.88, Math.sin(a + 0.26) * 0.88, s * 0.12, 0, Math.PI / 2 , 0));
    }
  },
  watch(add, v) {
    add('metal', at(disc(0.8, 0.22, 32), 0, -0.14, 0));
    add('metal', at(ring(0.77, 0.075, 6, 32), 0, -0.14, 0.12));
    add('face', at(disc(0.7, 0.02, 32), 0, -0.14, 0.12));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.2832;
      add('dark', at(box(0.03, i % 3 ? 0.08 : 0.15, 0.015), Math.cos(a) * 0.57, -0.14 + Math.sin(a) * 0.57, 0.135, 0, 0, a - Math.PI / 2));
    }
    const hand = (a: number, l: number, w: number, m: Part['mat']): void => add(m, at(box(w, l, 0.02).translate(0, l / 2, 0), 0, -0.14, 0.155, 0, 0, a));
    hand(-2.97, 0.34, 0.055, 'dark');
    hand(-4.19, 0.5, 0.035, 'dark');
    if (v) {
      hand(-0.9, 0.46, 0.05, 'gem');
      for (let i = 0; i < 3; i++) add('gem', at(ring(0.09, 0.015, 4, 8, Math.PI), -0.18 + i * 0.18, -0.42, 0.14));
      beads(add, 0, 0, 0, 0);
      for (let i = 0; i < 24; i++) add('metal', new THREE.IcosahedronGeometry(0.035, 0).translate(Math.cos(i * 0.2618) * 0.86, -0.14 + Math.sin(i * 0.2618) * 0.86, 0.06));
    }
    add('dark', at(disc(0.05, 0.05, 8), 0, -0.14, 0.16));
    add('glass', at(new THREE.SphereGeometry(1.25, 20, 3, 0, 6.2832, 0, 0.6), 0, -0.14, -0.9, Math.PI / 2));
    add('metal', at(new THREE.CylinderGeometry(0.09, 0.11, 0.18, 8), 0, 0.73, 0));
    add('metal', at(ring(0.16, 0.035, 6, 16), 0, 0.88, 0));
  },
  amulet(add) {
    add('metal', at(ring(0.66, 0.08, 8, 36), 0, -0.12, 0));
    // an eye made of two waves around a sea-green stone
    for (const s of [-1, 1]) add('metal', at(ring(0.62, 0.05, 6, 18, 1.75), 0, -0.12 - s * 0.38, 0.02, 0, 0, s > 0 ? 0.695 : Math.PI + 0.695));
    add('gem', at(new THREE.IcosahedronGeometry(0.29, 1), 0, -0.12, 0.02));
    add('metal', at(ring(0.3, 0.035, 6, 20), 0, -0.12, 0.03));
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; add('metal', at(cone(0.05, i % 2 ? 0.14 : 0.24, 4), Math.cos(a) * 0.79, -0.12 + Math.sin(a) * 0.79, 0, 0, 0, a - Math.PI / 2)); }
    add('metal', at(ring(0.12, 0.035, 6, 14), 0, 0.88, 0, 0, Math.PI / 2));
  },
  cap(add) {
    add('metal', at(disc(0.72, 0.24, 21, 0.62), 0, 0, 0));
    for (let i = 0; i < 21; i++) { const a = (i / 21) * 6.2832; add('metal', at(cone(0.09, 0.28, 4), Math.cos(a) * 0.75, Math.sin(a) * 0.75, -0.06, Math.PI / 2, 0, 0)); }
    add('enamel', at(disc(0.56, 0.02, 21), 0, 0, 0.125));
    for (let i = 0; i < 3; i++) add('face', at(ring(0.13, 0.03, 4, 8, Math.PI), -0.27 + i * 0.27, -0.06 + (i % 2) * 0.03, 0.135));
    add('face', at(disc(0.1, 0.02, 10), 0.16, 0.24, 0.135));
  },
  spoon(add) {
    const bowl = new THREE.SphereGeometry(0.3, 14, 6, 0, 6.2832, Math.PI / 2, Math.PI / 2);
    add('metal', at(bowl, 0, 0, 0, Math.PI / 2).scale(0.85, 1.25, 0.55).translate(0, 0.62, 0));
    add('metal', at(ring(0.3, 0.025, 5, 20), 0, 0, 0).scale(0.85, 1.25, 1).translate(0, 0.62, 0));
    for (let i = 0; i < 8; i++) add('metal', at(box(0.09 + (i > 5 ? 0.05 : 0), 0.17, 0.05), Math.sin(i * 0.3) * 0.05, 0.2 - i * 0.16, Math.sin(i * 0.55) * 0.07, Math.cos(i * 0.55) * -0.2));
    add('metal', at(disc(0.09, 0.05, 10), 0.03, -1.02, -0.02));
  },
  buckle(add) {
    add('metal', at(ring(0.68, 0.1, 4, 4), 0, 0, 0, 0, 0, Math.PI / 4).scale(1.15, 0.95, 1));
    add('metal', at(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 6), 0, 0, 0));
    add('metal', at(new THREE.CylinderGeometry(0.035, 0.055, 0.72, 6), 0.33, 0, 0.07, 0, -0.1, Math.PI / 2));
    // pilgrim's shell on each corner
    for (const [x, y] of [[-0.6, 0.48], [0.6, 0.48], [-0.6, -0.48], [0.6, -0.48]] as const) {
      add('metal', at(disc(0.14, 0.12, 8, 0.1), x, y, 0.06));
      for (let i = -1; i <= 1; i++) add('dark', at(box(0.018, 0.17, 0.02), x + i * 0.05, y, 0.125, 0, 0, i * -0.3));
    }
  },
  bell(add) {
    add('metal', at(new THREE.LatheGeometry([[0.62, -0.62], [0.68, -0.62], [0.6, -0.3], [0.5, 0.2], [0.34, 0.5], [0, 0.56]].map(([x, y]) => new THREE.Vector2(x, y)), 12), 0, 0, 0));
    add('dark', at(new THREE.LatheGeometry([[0, 0.46], [0.28, 0.42], [0.45, 0.15], [0.6, -0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 12), 0, 0, 0));
    add('metal', at(ring(0.6, 0.035, 5, 24), 0, -0.36, 0, Math.PI / 2));
    add('metal', at(ring(0.55, 0.025, 5, 24), 0, -0.12, 0, Math.PI / 2));
    add('metal', at(ring(0.2, 0.06, 6, 14, Math.PI), 0, 0.54, 0));
    add('dark', at(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 5), 0, -0.2, 0));
    add('metal', new THREE.IcosahedronGeometry(0.13, 1).translate(0, -0.62, 0));
  },
  compass(add) {
    add('metal', at(disc(0.76, 0.24, 28), 0, -0.1, 0));
    add('metal', at(ring(0.73, 0.06, 6, 28), 0, -0.1, 0.13));
    add('face', at(disc(0.67, 0.02, 28), 0, -0.1, 0.13));
    add('enamel', plate(star(4, 0.56, 0.12), 0.01, 0).translate(0, -0.1, 0.145));
    add('dark', at(plate(star(4, 0.36, 0.1), 0.01, 0), 0, -0.1, 0.143, 0, 0, Math.PI / 4));
    add('metal', at(plate([[0, 0.5], [0.06, 0], [-0.06, 0]], 0.02, 0), 0, -0.1, 0.18, 0, 0, -0.9));
    add('dark', at(plate([[0, -0.5], [0.06, 0], [-0.06, 0]], 0.02, 0), 0, -0.1, 0.18, 0, 0, -0.9));
    add('glass', at(disc(0.68, 0.01, 28), 0, -0.1, 0.22));
    // open lid, hinged at the top
    add('metal', at(disc(0.74, 0.06, 28), 0, 0.74, -0.36, 1.05));
    add('metal', at(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), 0, 0.68, 0, 0, 0, Math.PI / 2));
  },
  fish(add) {
    add('metal', new THREE.IcosahedronGeometry(0.5, 2).scale(1.55, 0.58, 0.32));
    add('metal', plate([[-0.62, 0], [-1, 0.32], [-0.9, 0], [-1, -0.32]], 0.07, 0.015));
    add('metal', plate([[-0.18, 0.24], [0.2, 0.26], [-0.12, 0.44]], 0.05, 0.01));
    for (const s of [-1, 1]) {
      add('dark', at(disc(0.045, 0.05, 8), 0.56, 0.06, s * 0.1));
      for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) add('dark', at(ring(0.085, 0.014, 4, 7, Math.PI), 0.24 - r * 0.19, 0.07 - k * 0.14, s * (0.15 - r * 0.012), 0, 0, -Math.PI / 2));
    }
    add('metal', at(ring(0.1, 0.028, 5, 12), 0.05, 0.48, 0));
  },
  astrolabe(add) {
    add('metal', at(ring(0.74, 0.085, 4, 40), 0, -0.14, 0));
    add('metal', box(1.46, 0.1, 0.08).translate(0, -0.14, 0));
    add('metal', box(0.1, 1.46, 0.08).translate(0, -0.14, 0));
    for (let i = 0; i < 36; i++) { const a = (i / 36) * 6.2832; add('dark', at(box(0.014, i % 3 ? 0.06 : 0.11, 0.02), Math.cos(a) * 0.74, -0.14 + Math.sin(a) * 0.74, 0.066, 0, 0, a - Math.PI / 2)); }
    // sighting rule
    add('metal', at(plate([[-0.74, 0], [-0.1, 0.09], [0.1, 0.09], [0.74, 0], [0.1, -0.09], [-0.1, -0.09]], 0.05, 0.01), 0, -0.14, 0.11, 0, 0, 0.62));
    for (const s of [-1, 1]) add('metal', at(box(0.04, 0.16, 0.14), s * 0.46, -0.14 + s * 0.33, 0.18, 0, 0, 0.62));
    add('metal', at(disc(0.1, 0.18, 10, 0.07), 0, -0.14, 0.12));
    for (const s of [-1, 1]) add('metal', at(ring(0.2, 0.03, 5, 12, Math.PI), s * 0.34, -0.14, 0, 0, 0, 0));
    add('metal', at(ring(0.13, 0.035, 6, 14), 0, 0.82, 0));
  },
  crown(add) {
    add('metal', at(new THREE.CylinderGeometry(0.78, 0.72, 0.34, 36, 1, true), 0, -0.42, 0));
    add('dark', at(new THREE.CylinderGeometry(0.74, 0.68, 0.34, 36, 1, true).scale(-1, 1, 1), 0, -0.42, 0));
    for (const [y, r] of [[-0.6, 0.73], [-0.25, 0.79]] as const) add('metal', at(ring(r, 0.045, 6, 36), 0, y, 0, Math.PI / 2));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.2832, x = Math.cos(a), z = Math.sin(a), tall = i % 3 === 0 ? 1 : 0.68;
      // breaking waves instead of points
      add('metal', at(cone(0.13, 0.6 * tall, 5), x * 0.8, -0.22 + 0.3 * tall, z * 0.8));
      add('metal', at(ring(0.13, 0.04, 5, 10, 4.2), x * 0.82, 0.08 + 0.42 * tall, z * 0.82, 0, -a + Math.PI / 2, 0.4));
      add('gem', at(new THREE.IcosahedronGeometry(i % 3 ? 0.07 : 0.11, 0), x * 0.82, -0.42, z * 0.82));
      add('face', new THREE.IcosahedronGeometry(0.055, 1).translate(x * 0.82, 0.08 + 0.42 * tall, z * 0.82));
    }
  },
  swallow(add) {
    add('metal', new THREE.IcosahedronGeometry(0.32, 1).scale(0.62, 1.35, 0.6).translate(0, -0.02, 0.05));
    add('metal', new THREE.IcosahedronGeometry(0.18, 1).translate(0, 0.47, 0.09));
    add('metal', at(cone(0.05, 0.16, 5), 0, 0.68, 0.11));
    for (const s of [-1, 1]) {
      const f = (p: [number, number][]): [number, number][] => { const o = p.map(([x, y]): [number, number] => [x * s, y]); return s > 0 ? o : o.reverse(); };
      add('metal', at(plate(f([[0.05, 0.3], [0.5, 0.42], [1.02, -0.18], [0.55, 0.06], [0.1, -0.12]]), 0.05, 0.015), 0, 0, 0, 0, s * -0.16));
      add('dark', at(plate(f([[0.28, 0.27], [0.5, 0.31], [0.82, -0.02], [0.52, 0.14], [0.3, 0.05]]), 0.05, 0), 0, 0, 0.035, 0, s * -0.16));
      add('metal', plate(f([[0, -0.32], [0.13, -0.36], [0.36, -1], [0.02, -0.52]]), 0.045, 0.01));
      add('dark', new THREE.IcosahedronGeometry(0.03, 0).translate(s * 0.1, 0.52, 0.22));
    }
    add('metal', at(ring(0.09, 0.025, 5, 12), 0, 0.36, -0.2, 0, Math.PI / 2));
  },
};
const ENAMEL: Partial<Record<string, string>> = { 'medalha-regata': '#2f6690', 'medalha-bruma': '#7d8fb0', carica: '#d9543f', bussola: '#c4553f' };

function parts(def: TreasureDef): Part[] {
  const key = `${def.model}${def.variant}`;
  let p = geos.get(key);
  if (!p) {
    const bag = new Map<Part['mat'], THREE.BufferGeometry[]>();
    BUILD[def.model]((mat, g) => {
      const n = g.index ? g.toNonIndexed() : g;
      n.deleteAttribute('uv');
      const l = bag.get(mat);
      if (l) l.push(n);
      else bag.set(mat, [n]);
    }, def.variant);
    p = [...bag].map(([mat, l]) => ({ mat, geo: mergeGeometries(l)! }));
    geos.set(key, p);
  }
  return p;
}

export function buildTreasure(def: TreasureDef, condition: number): THREE.Group {
  const g = new THREE.Group();
  for (const p of parts(def)) {
    const mat = p.mat === 'metal' || p.mat === 'dark' ? metal(def.metal, condition, p.mat === 'dark')
      : p.mat === 'gem' ? plain('gem', def.gem ?? '#3f8fb5')
      : p.mat === 'glass' ? plain('glass', '#ffffff')
      : p.mat === 'face' ? plain('face', '#f6eedb')
      : plain('enamel', ENAMEL[def.id] ?? '#2f6690');
    const mesh = new THREE.Mesh(p.geo, mat);
    if (p.mat === 'glass') mesh.renderOrder = 2;
    g.add(mesh);
  }
  return g;
}

/** bits of earth stuck to an object that has just been dug up */
export function addDirt(g: THREE.Group): void {
  const rng = new Rng(5), m = new THREE.MeshLambertMaterial({ color: '#a9824f' });
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.range(0.1, 0.2), 0), m);
    b.position.set(rng.range(-0.6, 0.6), rng.range(-0.6, 0.6), rng.range(0, 0.15));
    g.add(b);
  }
}
