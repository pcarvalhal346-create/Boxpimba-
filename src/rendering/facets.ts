import { BufferGeometry, Float32BufferAttribute, Vector3, type BufferGeometry as Geo } from 'three';

export type P3 = readonly [number, number, number];
const FAR = 9;

/**
 * Flat-shaded geometry from convex polygons. Every vertex also carries `aEdge`: its exact distance to
 * each side of its face, so the shader can draw crisp glowing edges at any scale without extra lines.
 */
export function facetGeometry(faces: readonly (readonly P3[])[]): Geo {
  const pos: number[] = [];
  const nor: number[] = [];
  const edge: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const n = new Vector3();
  const dist = (p: P3, s: P3, e: P3): number => {
    a.set(e[0] - s[0], e[1] - s[1], e[2] - s[2]);
    const len = a.length();
    if (len < 1e-6) return FAR;
    b.set(p[0] - s[0], p[1] - s[1], p[2] - s[2]);
    return b.cross(a).length() / len;
  };
  for (const f of faces) {
    // Newell's method: robust for quads that are not perfectly flat
    n.set(0, 0, 0);
    f.forEach((p, i) => {
      const q = f[(i + 1) % f.length]!;
      n.x += (p[1] - q[1]) * (p[2] + q[2]);
      n.y += (p[2] - q[2]) * (p[0] + q[0]);
      n.z += (p[0] - q[0]) * (p[1] + q[1]);
    });
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    const push = (p: P3, e: readonly number[]): void => {
      pos.push(...p);
      nor.push(n.x, n.y, n.z);
      edge.push(e[0] ?? FAR, e[1] ?? FAR, e[2] ?? FAR, e[3] ?? FAR);
    };
    if (f.length <= 4) {
      const sides = f.map((s, i) => [s, f[(i + 1) % f.length]!] as const);
      const d = f.map((p) => sides.map(([s, e]) => dist(p, s, e)));
      for (let i = 1; i < f.length - 1; i++) for (const k of [0, i, i + 1]) push(f[k]!, d[k]!);
    } else {
      const c: P3 = [0, 1, 2].map((k) => f.reduce((s, p) => s + p[k]!, 0) / f.length) as unknown as P3;
      f.forEach((s, i) => {
        const e = f[(i + 1) % f.length]!;
        push(c, [dist(c, s, e)]);
        push(s, [0]);
        push(e, [0]);
      });
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('aEdge', new Float32BufferAttribute(edge, 4));
  return g;
}

export interface Ring { pts: readonly (readonly [number, number])[]; z: number }

/** Skins a stack of outlines (same vertex count, counter-clockwise) and caps the top. */
export function loft(rings: readonly Ring[]): P3[][] {
  const faces: P3[][] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const lo = rings[k]!;
    const hi = rings[k + 1]!;
    const n = lo.pts.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push([[...lo.pts[i]!, lo.z], [...lo.pts[j]!, lo.z], [...hi.pts[j]!, hi.z], [...hi.pts[i]!, hi.z]] as P3[]);
    }
  }
  const top = rings[rings.length - 1]!;
  faces.push(top.pts.map((p) => [...p, top.z] as unknown as P3));
  return faces;
}

/** Rectangle with cut corners */
export function octagon(hw: number, hh: number, cut: number): [number, number][] {
  const c = Math.min(cut, hw * 0.98, hh * 0.98);
  return [[hw, -hh + c], [hw, hh - c], [hw - c, hh], [-hw + c, hh], [-hw, hh - c], [-hw, -hh + c], [-hw + c, -hh], [hw - c, -hh]];
}
export const gem = (...layers: readonly (readonly [hw: number, hh: number, cut: number, z: number])[]): P3[][] =>
  loft(layers.map(([hw, hh, cut, z]) => ({ pts: octagon(hw, hh, cut), z })));

export function regular(sides: number, r: number, turn = 0): [number, number][] {
  return Array.from({ length: sides }, (_, i) => {
    const a = turn + (i / sides) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}

/** Triangle faces of any indexed or non-indexed three.js geometry */
export function trianglesOf(source: Geo, scale: P3 = [1, 1, 1]): P3[][] {
  const g = source.index ? source.toNonIndexed() : source;
  const p = g.getAttribute('position');
  const faces: P3[][] = [];
  for (let i = 0; i < p.count; i += 3) {
    faces.push([0, 1, 2].map((k) => [p.getX(i + k) * scale[0], p.getY(i + k) * scale[1], p.getZ(i + k) * scale[2]] as const));
  }
  source.dispose();
  return faces;
}
