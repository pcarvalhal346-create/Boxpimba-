import * as THREE from 'three';
import { Mesher, paint } from '../core/Mesher';
import type { Colliders } from './Colliders';
import { BOARDWALK, LIGHTHOUSE, RUINS } from './layout';
import type { Terrain } from './Terrain';

/** Hand-placed things: boardwalk, boats, beach tents, watchtower ruins, lighthouse, signposts. */
export class Landmarks {
  readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private readonly gulls: THREE.Group[] = [];

  constructor(private readonly t: Terrain, private readonly col: Colliders) {
    const parts = [this.boardwalk(), this.boats(), this.tents(), this.ruins(), this.lighthouse(), this.signs()];
    for (const g of parts) {
      const mesh = new THREE.Mesh(g, paint);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.beam = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshBasicMaterial({ color: '#ffe9b0' }));
    this.beam.position.set(LIGHTHOUSE.x, t.height(LIGHTHOUSE.x, LIGHTHOUSE.z) + 11.7, LIGHTHOUSE.z);
    this.group.add(this.beam);
    this.birds();
  }

  update(time: number): void {
    (this.beam.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.86, 0.6).multiplyScalar(0.75 + 0.45 * Math.max(0, Math.sin(time * 1.1)));
    this.gulls.forEach((g, i) => {
      const a = time * (0.11 + i * 0.012) + i * 2.1, r = 22 + i * 7;
      g.position.set(-10 + i * 17 + Math.cos(a) * r, 15 + i * 2 + Math.sin(time * 0.4 + i) * 1.6, -32 + Math.sin(a) * r * 0.7);
      g.rotation.set(0, -a, Math.sin(a) * 0.12);
      // glide, then a few wing beats
      const beat = Math.sin(time * 7 + i) * Math.max(0.12, Math.sin(time * 0.7 + i * 1.7)) * 0.55;
      g.children[1]!.rotation.z = beat + 0.12;
      g.children[2]!.rotation.z = -beat - 0.12;
    });
  }

  private birds(): void {
    const body = new Mesher().ico(0.2, 1, '#fffaf2', { s: [0.55, 0.5, 1.7] }).ico(0.1, 0, '#fffaf2', { p: [0, 0.05, 0.33] }).add(new THREE.ConeGeometry(0.035, 0.12, 4), '#eda945', { p: [0, 0.04, 0.45], r: [Math.PI / 2, 0, 0] }).build();
    const wing = (s: number): THREE.BufferGeometry => {
      const tri = (...v: number[]): number[] => (s > 0 ? v : [...v.slice(0, 3), ...v.slice(6, 9), ...v.slice(3, 6)]).map((n, i) => (i % 3 === 0 ? n * s : n));
      return new Mesher().tri(tri(0, 0, 0.16, 0.6, 0.06, 0.14, 0, 0, -0.14), '#f4efe6').tri(tri(0.6, 0.06, 0.14, 0.6, 0.06, -0.08, 0, 0, -0.14), '#e6e1da').tri(tri(0.6, 0.06, 0.14, 1.15, 0, -0.16, 0.6, 0.06, -0.08), '#8b9098').build();
    };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#5a4a40' });
    const l = wing(1), r = wing(-1);
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(body, mat), new THREE.Mesh(l, mat), new THREE.Mesh(r, mat));
      this.gulls.push(g);
      this.group.add(g);
    }
  }

  private boardwalk(): THREE.BufferGeometry {
    const m = new Mesher();
    for (let i = 0; i < BOARDWALK.length - 1; i++) {
      const [ax, az] = BOARDWALK[i]!, [bx, bz] = BOARDWALK[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), n = Math.floor(len / 0.34);
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
        const y = this.t.height(x, z), pitch = Math.atan2(this.t.height(x - Math.sin(yaw) * 0.5, z - Math.cos(yaw) * 0.5) - this.t.height(x + Math.sin(yaw) * 0.5, z + Math.cos(yaw) * 0.5), 1);
        m.box(1.7, 0.06, 0.29, k % 5 ? '#c7ab82' : '#b59870', { p: [x, y + 0.05, z], r: [pitch, yaw, Math.sin(k * 7) * 0.012], vary: 0.06 });
        if (k % 9 === 4)
          for (const s of [-1, 1]) {
            const px = x + Math.cos(yaw) * s * 0.98, pz = z - Math.sin(yaw) * s * 0.98;
            m.box(0.1, 1, 0.1, '#a98c66', { p: [px, this.t.height(px, pz) + 0.38, pz], r: [0, yaw, 0] });
            m.box(0.12, 0.05, 0.12, '#f7efe0', { p: [px, this.t.height(px, pz) + 0.9, pz], r: [0, yaw, 0] });
          }
      }
    }
    return m.build();
  }

  private boats(): THREE.BufferGeometry {
    const m = new Mesher();
    const boat = (x: number, z: number, yaw: number, a: string, b: string): void => {
      const y = this.t.height(x, z), L = 4.4, N = 10, hull = new Mesher();
      // sections along the keel: raised, pointed bow and stern
      const sec = (k: number): number[][] => {
        const u = k / N, w = 0.78 * Math.sin(Math.PI * Math.min(1, u * 0.93 + 0.05)) ** 0.7, lift = 0.75 * Math.abs(u - 0.5) ** 2 * 4 * 0.5, zz = (u - 0.5) * L;
        return [[-w, 0.62 + lift, zz], [-w * 0.86, 0.36 + lift * 0.8, zz], [0, 0.03 + lift * 0.62, zz * 0.92], [w * 0.86, 0.36 + lift * 0.8, zz], [w, 0.62 + lift, zz]];
      };
      const quad = (p: number[], q: number[], r: number[], s: number[], c: string): void => void hull.tri([...p, ...q, ...r, ...p, ...r, ...s], c, { vary: 0.03 }).tri([...p, ...r, ...q, ...p, ...s, ...r], '#d8b98c', { vary: 0.05 });
      for (let k = 0; k < N; k++) {
        const p = sec(k), q = sec(k + 1);
        for (let i = 0; i < 4; i++) quad(p[i]!, p[i + 1]!, q[i + 1]!, q[i]!, i === 0 || i === 3 ? a : b);
        for (const i of [0, 4]) {
          const u = p[i]!, v = q[i]!, l = Math.hypot(v[0]! - u[0]!, v[1]! - u[1]!, v[2]! - u[2]!);
          const pitch = Math.atan2(v[1]! - u[1]!, v[2]! - u[2]!), ya = Math.atan2(v[0]! - u[0]!, v[2]! - u[2]!);
          hull.box(0.09, 0.06, l + 0.03, '#f6d06b', { p: [(u[0]! + v[0]!) / 2, (u[1]! + v[1]!) / 2 + 0.02, (u[2]! + v[2]!) / 2], r: [-pitch, ya, 0] });
        }
      }
      for (const z0 of [-0.9, 0.1, 1.05]) hull.box(1.42, 0.05, 0.28, '#cfa873', { p: [0, 0.5, z0] });
      for (const s of [-1, 1]) hull.cyl(0.025, 0.025, 3, 5, '#e6cfa2', { p: [s * 0.3, 0.6, 0], r: [Math.PI / 2, 0, 0.05 * s] }).box(0.13, 0.02, 0.5, '#e6cfa2', { p: [s * 0.3, 0.6, 1.55] });
      // the painted eye that watches the sea
      for (const s of [-1, 1]) hull.cyl(0.09, 0.09, 0.02, 8, '#fffaf0', { p: [s * 0.52, 0.78, 1.62], r: [0, 0, Math.PI / 2] }).cyl(0.045, 0.045, 0.03, 8, '#2b3b45', { p: [s * 0.53, 0.78, 1.62], r: [0, 0, Math.PI / 2] });
      m.embed(hull.build(), new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationZ(0.1)).setPosition(x, y - 0.04, z));
      for (const k of [-1.3, 0, 1.3]) this.col.circle(x + Math.sin(yaw) * k, z + Math.cos(yaw) * k, 0.8);
    };
    boat(-24, -13, 0.5, '#3f7f9c', '#cf5a45');
    boat(-30, -9, 0.15, '#5f9c74', '#f2e4c8');
    boat(22, -20, -0.6, '#d9714e', '#2f6690');
    // nets drying and a pile of buoys beside the boats
    for (let i = 0; i < 4; i++) {
      const x = -20.5 + i * 1.7, z = -6.4 + i * 0.3, y = this.t.height(x, z);
      m.box(0.09, 1.7, 0.09, '#a98c66', { p: [x, y + 0.75, z] });
      this.col.circle(x, z, 0.1);
      if (i < 3) for (let k = 0; k < 7; k++) m.box(1.75, 0.014, 0.014, '#5f9c94', { p: [x + 0.85, y + 1.5 - k * 0.17 - (k ? 0.05 : 0), z + 0.15] }).box(0.014, 1.05, 0.014, '#5f9c94', { p: [x + 0.12 + k * 0.25, y + 0.95, z + 0.15 + k * 0.02] });
    }
    return m.build();
  }

  private tents(): THREE.BufferGeometry {
    const m = new Mesher();
    const cols = ['#d9714e', '#3f7f9c', '#e0b04f', '#5f9c84', '#cf6a7c'];
    for (let i = 0; i < 6; i++) {
      const x = 6 + i * 2.9, z = -9 - Math.sin(i) * 0.3, y = this.t.height(x, z), c = cols[i % 5]!;
      const w = 1.7, d = 1.6, h = 1.75;
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) m.box(0.05, h, 0.05, '#e6cfa2', { p: [x + (a * w) / 2, y + h / 2 - 0.05, z + (b * d) / 2] });
      for (let k = 0; k < 6; k++) {
        const s = k % 2 ? '#fff6e6' : c, u = -w / 2 + ((k + 0.5) * w) / 6;
        for (const f of [-1, 1]) m.box(w / 6, 0.025, d / 2 + 0.14, s, { p: [x + u, y + h + 0.2, z + (f * d) / 4], r: [f * 0.52, 0, 0], vary: 0.02 });
        m.box(w / 6, h, 0.025, s, { p: [x + u, y + h / 2, z + d / 2], vary: 0.02 });
        const v = -d / 2 + ((k + 0.5) * d) / 6;
        if (i % 2 === 0) m.box(0.025, h * 0.96, d / 6, s, { p: [x + w / 2, y + h / 2, z + v], vary: 0.02 });
      }
      if (i % 2) m.box(0.62, 0.04, 1.15, c, { p: [x, y + 0.32, z - 0.1], r: [0.24, 0, 0] }).box(0.5, 0.3, 0.05, '#e6cfa2', { p: [x, y + 0.13, z + 0.3] });
      this.col.box(x, z + d / 2, w, 0.12);
      for (const s of [-1, 1]) this.col.circle(x + (s * w) / 2, z - d / 2, 0.06);
    }
    return m.build();
  }

  private ruins(): THREE.BufferGeometry {
    const m = new Mesher();
    const { x, z } = RUINS, y = this.t.height(x, z), R = 5.2;
    // the round watchtower, broken open towards the path
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const gap = Math.abs(Math.atan2(Math.sin(a - 1.9), Math.cos(a - 1.9)));
      if (gap < 0.42) continue;
      const courses = Math.round(2 + 7 * Math.min(1, (gap - 0.3) / 2) ** 1.3 + Math.sin(i * 5.1) * 0.8);
      for (let k = 0; k < courses; k++)
        m.box(1.52, 0.5, 0.75, ['#c9b08c', '#bda27e', '#d6c19b'][(i + k) % 3]!, { p: [x + Math.cos(a) * R, y + 0.18 + k * 0.49, z + Math.sin(a) * R], r: [0, -a + Math.PI / 2 + (k % 2) * 0.05, 0], rough: 0.05, vary: 0.05 });
      this.col.circle(x + Math.cos(a) * R, z + Math.sin(a) * R, 0.72);
    }
    for (const [a, r, s] of [[2.2, 7.4, 0.5], [1.4, 8, 0.42], [2.9, 7.9, 0.6], [0.6, 7.2, 0.45], [1.8, 3, 0.3]] as const) {
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      m.box(s * 2, s * 1.2, s * 1.3, '#c4ab86', { p: [px, this.t.height(px, pz) + s * 0.4, pz], r: [0.2, a * 3, 0.15], rough: 0.06 });
      this.col.circle(px, pz, s);
    }
    // standing arch
    const ax = x - 9.6, az = z + 5.4, ay = this.t.height(ax, az);
    for (const s of [-1, 1]) {
      for (let k = 0; k < 5; k++) m.box(0.6, 0.5, 0.65, k % 2 ? '#c9b08c' : '#d6c19b', { p: [ax + s * 1.15, ay + 0.2 + k * 0.49, az], rough: 0.035 });
      this.col.circle(ax + s * 1.15, az, 0.42);
    }
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI;
      m.box(0.5, 0.62, 0.62, i % 2 ? '#c9b08c' : '#d9c6a1', { p: [ax + Math.cos(a) * 1.15, ay + 2.5 + Math.sin(a) * 1.05, az], r: [0, 0, a], rough: 0.03 });
    }
    return m.build();
  }

  private lighthouse(): THREE.BufferGeometry {
    const m = new Mesher();
    const { x, z } = LIGHTHOUSE, y = this.t.height(x, z);
    m.cyl(2.5, 2.7, 0.8, 12, '#d6c6a8', { p: [x, y + 0.2, z] });
    const n = 6, H = 9.6;
    for (let i = 0; i < n; i++) {
      const r = (k: number): number => 1.75 - 0.62 * k;
      m.cyl(r((i + 1) / n), r(i / n), H / n, 14, i % 2 ? '#d25f48' : '#fbf3e4', { p: [x, y + 0.6 + (i + 0.5) * (H / n), z], vary: 0.015 });
    }
    m.cyl(1.55, 1.35, 0.25, 14, '#5b6b70', { p: [x, y + 10.3, z] });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      m.box(0.04, 0.7, 0.04, '#5b6b70', { p: [x + Math.cos(a) * 1.45, y + 10.75, z + Math.sin(a) * 1.45] });
    }
    m.add(new THREE.TorusGeometry(1.45, 0.03, 4, 16), '#5b6b70', { p: [x, y + 11.1, z], r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      m.box(0.07, 1.5, 0.07, '#e9e0cf', { p: [x + Math.cos(a) * 0.86, y + 11.2, z + Math.sin(a) * 0.86] });
    }
    m.cyl(0.05, 1.15, 0.95, 12, '#d25f48', { p: [x, y + 12.4, z] }).ico(0.12, 0, '#5b6b70', { p: [x, y + 12.95, z] });
    m.box(0.95, 1.8, 0.16, '#3f7f9c', { p: [x - 1.42, y + 1.4, z + 0.95], r: [0, -0.98, 0] });
    for (const h of [3.6, 6.2]) m.box(0.42, 0.62, 0.14, '#4d6670', { p: [x - 1.02, y + h, z + 0.95], r: [0, -0.8, 0] });
    this.col.circle(x, z, 2.7);
    return m.build();
  }

  private signs(): THREE.BufferGeometry {
    const m = new Mesher();
    const sign = (x: number, z: number, yaw: number, c: string, dir: number): void => {
      const y = this.t.height(x, z);
      m.box(0.11, 1.75, 0.11, '#a98c66', { p: [x, y + 0.8, z], rough: 0.01 });
      m.box(0.95, 0.24, 0.05, c, { p: [x + Math.cos(yaw) * dir * 0.3, y + 1.45, z - Math.sin(yaw) * dir * 0.3], r: [0, yaw, 0.02] });
      m.box(0.75, 0.2, 0.05, '#f7efe0', { p: [x - Math.cos(yaw) * dir * 0.22, y + 1.16, z + Math.sin(yaw) * dir * 0.22], r: [0, yaw, -0.03] });
      this.col.circle(x, z, 0.1);
    };
    sign(-14.2, 18.6, 0.2, '#3f7f9c', 1);
    sign(41, 21.3, 0.5, '#d9714e', 1);
    sign(-33, 33.3, -0.3, '#5f9c74', -1);
    // rope fence along the headland path
    for (let i = 0; i < 9; i++) {
      const x = 63 + i * 2.05, z = 1.8 - i * 2.4, y = this.t.height(x + 2.2, z);
      m.box(0.09, 1, 0.09, '#b59870', { p: [x + 2.2, y + 0.4, z] });
      this.col.circle(x + 2.2, z, 0.08);
      if (i < 8) {
        const nx = x + 2.05, nz = z - 2.4, ny = this.t.height(nx + 2.2, nz), l = Math.hypot(2.05, 2.4, ny - y);
        m.box(0.025, 0.025, l, '#e6cfa2', { p: [(x + nx) / 2 + 2.2, (y + ny) / 2 + 0.78, (z + nz) / 2], r: [Math.asin((ny - y) / l) , Math.atan2(2.05, -2.4) + Math.PI, 0] });
      }
    }
    return m.build();
  }
}
