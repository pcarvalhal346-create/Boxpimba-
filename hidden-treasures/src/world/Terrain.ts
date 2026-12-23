import * as THREE from 'three';
import { clamp, noise, smoothstep } from '../core/math';
import { CABIN, headland, inland, rawHeight, trailDistance } from './layout';

const X0 = -112, X1 = 112, Z0 = -66, Z1 = 100;
const NX = X1 - X0 + 1, NZ = Z1 - Z0 + 1;
const CHUNK = 32;
export const MAX_HOLES = 8;

/** 1 m cells where people walk, stretching quickly towards the horizon */
function axis(a: number, b: number, lo: number, hi: number): number[] {
  const mid: number[] = [];
  for (let v = a; v <= b; v++) mid.push(v);
  const grow = (from: number, to: number): number[] => {
    const out: number[] = [];
    const dir = Math.sign(to - from);
    for (let v = from, s = 2.5; (to - v) * dir > 0; s *= 1.4) out.push((v += s * dir));
    return out;
  };
  return [...grow(a, lo).reverse(), ...mid, ...grow(b, hi)];
}

export class Terrain {
  readonly group = new THREE.Group();
  /** x, z, radius of open holes: fragments inside are discarded so the bowl below shows */
  readonly holes = { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector3(0, 0, 0)) };
  private readonly h = new Float32Array(NX * NZ);

  constructor() {
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.h[j * NX + i] = rawHeight(X0 + i, Z0 + j);
    const xs = axis(X0, X1, -340, 340),
      zs = axis(Z0, Z1, -170, 340);
    const n = xs.length * zs.length;
    const pos = new Float32Array(n * 3),
      col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let j = 0, k = 0; j < zs.length; j++)
      for (let i = 0; i < xs.length; i++, k++) {
        const x = xs[i]!, z = zs[j]!, y = rawHeight(x, z);
        pos.set([x, y, z], k * 3);
        this.colour(c, x, z, y).toArray(col, k * 3);
      }
    const pa = new THREE.BufferAttribute(pos, 3),
      ca = new THREE.BufferAttribute(col, 3),
      // lighting uses face normals, but the shadow offset still reads this attribute
      na = new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3);
    const mat = this.material();
    for (let cj = 0; cj < zs.length - 1; cj += CHUNK)
      for (let ci = 0; ci < xs.length - 1; ci += CHUNK) {
        const idx: number[] = [];
        const box = new THREE.Box3();
        const v = new THREE.Vector3();
        for (let j = cj; j < Math.min(cj + CHUNK, zs.length - 1); j++)
          for (let i = ci; i < Math.min(ci + CHUNK, xs.length - 1); i++) {
            const a = j * xs.length + i, b = a + 1, d = a + xs.length;
            idx.push(a, d, b, b, d, d + 1);
            box.expandByPoint(v.fromArray(pos, a * 3)).expandByPoint(v.fromArray(pos, (d + 1) * 3));
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', pa);
        g.setAttribute('color', ca);
        g.setAttribute('normal', na);
        g.setIndex(idx);
        box.expandByScalar(4);
        g.boundingBox = box;
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(g, mat);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
  }

  private material(): THREE.Material {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uHoles = this.holes;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvXZ = position.xz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vXZ;\nuniform vec3 uHoles[${MAX_HOLES}];`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          for (int i = 0; i < ${MAX_HOLES}; i++) if (uHoles[i].z > 0.0 && distance(vXZ, uHoles[i].xy) < uHoles[i].z) discard;`);
    };
    return mat;
  }

  private colour(c: THREE.Color, x: number, z: number, y: number): THREE.Color {
    const mix = (hex: string, k: number): void => void c.lerp(tmp.set(hex), clamp(k, 0, 1));
    const d = inland(x, z);
    const n = noise(x * 0.09, z * 0.09), fine = noise(x * 0.7, z * 0.7);
    c.set('#f5e2bf');
    mix('#fbeed3', n * 0.8);
    mix('#c9ae7c', 1 - smoothstep(0.1, 0.75, y));
    mix('#7f9a86', 1 - smoothstep(-2.5, -0.3, y));
    mix('#c8c78c', smoothstep(30, 50, d) * (0.35 + 0.55 * n));
    mix('#a9b96f', smoothstep(62, 76, d + n * 5));
    mix('#8fa75e', smoothstep(66, 84, d) * (0.3 + n * 0.8));
    mix('#b89a63', smoothstep(66, 80, d) * smoothstep(-30, -42, x) * (0.75 + n * 0.3));
    const hl = headland(x, z);
    mix('#b3b975', smoothstep(0.55, 0.95, hl) * 0.85);
    mix('#93a564', smoothstep(0.8, 1, hl) * n);
    const slope = Math.hypot(rawHeight(x + 0.8, z) - rawHeight(x - 0.8, z), rawHeight(x, z + 0.8) - rawHeight(x, z - 0.8)) / 1.6;
    // ochre strata on the cliffs
    const rock = smoothstep(0.75, 1.3, slope) * smoothstep(46, 58, x);
    mix(Math.sin(y * 2.1 + n * 2) > 0 ? '#d99a63' : '#c98151', rock);
    mix('#8c6a52', rock * (1 - smoothstep(-0.5, 1.6, y)) * 0.7);
    mix('#ead3a2', 1 - smoothstep(0.7, 1.9, trailDistance(x, z) + fine * 0.4));
    mix('#dcc393', 1 - smoothstep(5, 8, Math.hypot(x - CABIN.x, z - CABIN.z) + fine));
    return c.multiplyScalar(1 + fine * 0.045);
  }

  /** exact height of the visible triangles */
  height(x: number, z: number): number {
    const u = clamp(x - X0, 0, NX - 1.001), v = clamp(z - Z0, 0, NZ - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    const k = j * NX + i, h = this.h;
    const b = h[k + 1]!, c = h[k + NX]!;
    if (fu + fv < 1) return h[k]! + fu * (b - h[k]!) + fv * (c - h[k]!);
    const d = h[k + NX + 1]!;
    return d + (1 - fu) * (c - d) + (1 - fv) * (b - d);
  }
  slope(x: number, z: number): number {
    const r = 0.45;
    return Math.hypot(this.height(x + r, z) - this.height(x - r, z), this.height(x, z + r) - this.height(x, z - r)) / (2 * r);
  }
}
const tmp = new THREE.Color();
