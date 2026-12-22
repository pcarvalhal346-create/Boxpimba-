import { BufferAttribute, BufferGeometry } from 'three';
import { Rng } from '../utils/rng';
import { facetGeometry, type P3 } from './facets';

type Faces = readonly (readonly P3[])[];
type V = [number, number, number];
const EPS = 1e-5;
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The part of a closed convex solid where dot(p, n) <= d, with the cut closed by a new face. */
export function clipConvex(faces: Faces, n: P3, d: number): P3[][] {
  const out: P3[][] = [];
  const rim: P3[] = [];
  for (const f of faces) {
    const kept: P3[] = [];
    f.forEach((p, i) => {
      const q = f[(i + 1) % f.length]!;
      const a = dot(p, n) - d;
      const b = dot(q, n) - d;
      if (a <= EPS) kept.push(p);
      if (Math.abs(a) <= EPS) rim.push(p);
      if ((a < -EPS && b > EPS) || (a > EPS && b < -EPS)) {
        const t = a / (a - b);
        const c: P3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        kept.push(c);
        rim.push(c);
      }
    });
    if (kept.length > 2) out.push(kept);
  }
  const unique = rim.filter((p, i) => rim.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-4) === i);
  if (unique.length > 2) {
    // Order the rim counter-clockwise as seen from outside the cut
    const c = [0, 1, 2].map((k) => unique.reduce((s, p) => s + p[k]!, 0) / unique.length) as V;
    const u: V = Math.abs(n[2]) < 0.9 ? [-n[1], n[0], 0] : [1, 0, 0];
    const k = dot(u, n);
    for (let i = 0; i < 3; i++) u[i]! -= k * n[i]!;
    const v: V = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const angle = (p: P3): number => { const r: V = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return Math.atan2(dot(r, v), dot(r, u)); };
    out.push(unique.sort((a, b) => angle(a) - angle(b)));
  }
  return out;
}

/** Voronoi shards of a convex solid: each piece is the region closest to its own seed point. */
export function shatter(solid: Faces, count: number, seed: number): P3[][][] {
  const rng = Rng.stream(seed, 'fracture');
  const pts = solid.flat();
  const min = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k]!)));
  const max = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k]!)));
  // Seeds spread along the length so no piece is a sliver of the whole brick
  const seeds: P3[] = Array.from({ length: count }, (_, i) => [
    min[0]! + ((i + rng.range(0.15, 0.85)) / count) * (max[0]! - min[0]!),
    rng.range(min[1]! * 0.8, max[1]! * 0.8),
    rng.range(min[2]!, min[2]! + (max[2]! - min[2]!) * 0.7),
  ]);
  const pieces: P3[][][] = [];
  seeds.forEach((a, i) => {
    let part: P3[][] = solid.map((f) => [...f]);
    seeds.forEach((b, j) => {
      if (i === j || !part.length) return;
      const n: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = Math.hypot(...n);
      for (let k = 0; k < 3; k++) n[k]! /= len;
      part = clipConvex(part, n, dot(n, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]));
    });
    if (part.length > 3) pieces.push(part);
  });
  return pieces;
}

/** All pieces in one geometry. `aPiece` = the piece's centre and a random number, so the shader can throw each on its own. */
export function fractureGeometry(solid: Faces, count: number, seed: number): BufferGeometry {
  const parts = shatter(solid, count, seed).map((faces, i) => {
    const pts = faces.flat();
    const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k]!, 0) / pts.length);
    return { g: facetGeometry(faces), c, r: ((i + 1) * 0.61803) % 1 };
  });
  const total = parts.reduce((s, p) => s + p.g.getAttribute('position').count, 0);
  const merged = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['aEdge', 4]] as const) {
    const data = new Float32Array(total * size);
    let o = 0;
    for (const { g } of parts) {
      const src = g.getAttribute(name).array;
      data.set(src, o);
      o += src.length;
    }
    merged.setAttribute(name, new BufferAttribute(data, size));
  }
  const piece = new Float32Array(total * 4);
  let o = 0;
  for (const { g, c, r } of parts) {
    for (let i = g.getAttribute('position').count; i > 0; i--, o += 4) piece.set([c[0]!, c[1]!, c[2]!, r], o);
    g.dispose();
  }
  merged.setAttribute('aPiece', new BufferAttribute(piece, 4));
  return merged;
}
