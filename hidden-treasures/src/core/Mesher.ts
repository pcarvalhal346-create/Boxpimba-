import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from './math';

export interface Put {
  p?: readonly [number, number, number];
  r?: readonly [number, number, number];
  s?: readonly [number, number, number] | number;
  /** random displacement of the corners, for hand-made edges */
  rough?: number;
  /** brightness variation between faces */
  vary?: number;
}
const m = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  e = new THREE.Euler(),
  c = new THREE.Color();

/** Collects coloured primitives and merges them into one flat-shaded geometry (one draw call). */
export class Mesher {
  private parts: THREE.BufferGeometry[] = [];
  constructor(private readonly rng = new Rng(11)) {}

  add(src: THREE.BufferGeometry, color: string, o: Put = {}): this {
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    if (o.rough) {
      const seen = new Map<string, [number, number, number]>();
      for (let i = 0; i < pos.count; i++) {
        const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
        let d = seen.get(k);
        if (!d) seen.set(k, (d = [this.rng.range(-1, 1) * o.rough, this.rng.range(-1, 1) * o.rough, this.rng.range(-1, 1) * o.rough]));
        pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
      }
    }
    const s = typeof o.s === 'number' ? ([o.s, o.s, o.s] as const) : (o.s ?? ([1, 1, 1] as const));
    q.setFromEuler(e.set(...(o.r ?? [0, 0, 0])));
    m.compose(new THREE.Vector3(...(o.p ?? [0, 0, 0])), q, new THREE.Vector3(...s));
    g.applyMatrix4(m);
    const col = new Float32Array(pos.count * 3);
    const vary = o.vary ?? 0.05;
    for (let i = 0; i < pos.count; i += 3) {
      c.set(color).multiplyScalar(1 + this.rng.range(-vary, vary));
      for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    this.parts.push(g);
    return this;
  }
  /** folds an already coloured mesh into this one */
  embed(g: THREE.BufferGeometry, matrix: THREE.Matrix4): this {
    this.parts.push(g.applyMatrix4(matrix));
    return this;
  }
  box(w: number, h: number, d: number, color: string, o?: Put): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, o);
  }
  cyl(r0: number, r1: number, h: number, n: number, color: string, o?: Put): this {
    return this.add(new THREE.CylinderGeometry(r0, r1, h, n), color, o);
  }
  ico(r: number, detail: number, color: string, o?: Put): this {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, o);
  }
  tri(points: readonly number[], color: string, o?: Put): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
    return this.add(g, color, o);
  }
  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)!;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return g;
  }
}
/** the one material shared by all vertex-coloured scenery */
export const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
