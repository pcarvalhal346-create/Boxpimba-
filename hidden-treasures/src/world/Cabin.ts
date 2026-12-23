import * as THREE from 'three';
import { Mesher, paint } from '../core/Mesher';
import type { Item } from '../inventory/Inventory';
import { byId } from '../treasures/catalog';
import { buildTreasure } from '../treasures/models';
import type { Colliders } from './Colliders';
import { CABIN } from './layout';

export type Station = 'bancada' | 'armazem' | 'estante' | 'balcao' | 'diario';
export const STATION_LABEL: Record<Station, string> = {
  bancada: 'Bancada de restauro',
  armazem: 'Abrir o armazém',
  estante: 'Estantes de exposição',
  balcao: 'Vender e comprar equipamento',
  diario: 'Ler o diário de descobertas',
};

const { x: CX, z: CZ, w: W, d: D, floor: F } = CABIN;
const X0 = CX - W / 2, X1 = CX + W / 2, Z0 = CZ - D / 2, Z1 = CZ + D / 2;
const H = 2.55, T = 0.14;

/** A striped beach hut, in the manner of the old fishermen's houses on the west coast. */
export class Cabin {
  readonly group = new THREE.Group();
  readonly stations: THREE.Mesh[] = [];
  readonly lamp = new THREE.PointLight('#ffc27a', 9, 9, 1.7);
  private readonly slots: THREE.Vector3[] = [];
  private readonly shelf = new THREE.Group();
  private lantern!: THREE.Mesh;

  constructor(private readonly col: Colliders) {
    const m = new Mesher();
    this.shell(m);
    this.interior(m);
    this.outside(m);
    const mesh = new THREE.Mesh(m.build(), paint);
    mesh.castShadow = mesh.receiveShadow = true;
    this.lantern = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: '#ffe2a8' }));
    this.lantern.position.set(CX, F + 1.98, CZ);
    this.lamp.position.set(CX, F + 1.85, CZ);
    this.group.add(mesh, this.lantern, this.lamp, this.shelf);
  }

  static inside(x: number, z: number): boolean {
    return x > X0 && x < X1 && z > Z0 - 0.2 && z < Z1;
  }
  /** walkable surface of the hut, or null outside it */
  static floorAt(x: number, z: number): number | null {
    if (x < X0 || x > X1 || z > Z1) return null;
    if (z > Z0 - 2) return F;
    return z > Z0 - 2.5 && Math.abs(x - CX) < 1.1 ? F - 0.18 : null;
  }

  private wallX(m: Mesher, z: number, a: number, b: number, y0: number, y1: number, face: number): void {
    // vertical boards, alternating white and faded blue outside; bare pine inside
    const n = Math.max(1, Math.round((b - a) / 0.4)), w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const x = a + (i + 0.5) * w, stripe = Math.round((x - X0) / 0.4) % 2 === 0;
      m.box(w - 0.012, y1 - y0, T * 0.5, stripe ? '#6f9fb8' : '#f7efe0', { p: [x, (y0 + y1) / 2, z + face * T * 0.25], vary: 0.025 });
      m.box(w, y1 - y0, T * 0.45, '#d9b88a', { p: [x, (y0 + y1) / 2, z - face * T * 0.24], vary: 0.09 });
    }
  }
  private wallZ(m: Mesher, x: number, a: number, b: number, y0: number, y1: number, face: number): void {
    const n = Math.max(1, Math.round((b - a) / 0.4)), w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const z = a + (i + 0.5) * w, stripe = Math.round((z - Z0) / 0.4) % 2 === 0;
      m.box(T * 0.5, y1 - y0, w - 0.012, stripe ? '#6f9fb8' : '#f7efe0', { p: [x + face * T * 0.25, (y0 + y1) / 2, z], vary: 0.025 });
      m.box(T * 0.45, y1 - y0, w, '#d9b88a', { p: [x - face * T * 0.24, (y0 + y1) / 2, z], vary: 0.09 });
    }
  }
  private window(m: Mesher, x: number, z: number, w: number, y0: number, y1: number, alongX: boolean): void {
    const white = '#fffaf0', h = y1 - y0, y = (y0 + y1) / 2, b = (l: number, t: number, off: number, yy: number): void =>
      void (alongX ? m.box(l, t, T + 0.08, white, { p: [x + off, yy, z] }) : m.box(T + 0.08, t, l, white, { p: [x, yy, z + off] }));
    b(w + 0.16, 0.08, 0, y0);
    b(w + 0.16, 0.08, 0, y1);
    b(0.08, h, -w / 2, y);
    b(0.08, h, w / 2, y);
    b(0.04, h, 0, y);
    b(w, 0.04, 0, y);
  }

  private shell(m: Mesher): void {
    const y0 = F, y1 = F + H, wy0 = F + 0.95, wy1 = F + 1.95;
    // stone footing and boards
    m.box(W + 0.1, 1, D + 0.1, '#b9a892', { p: [CX, F - 0.6, CZ], rough: 0.02 });
    for (let i = 0; i < 20; i++) m.box(W / 20 - 0.012, 0.1, D + 2, '#c9a273', { p: [X0 + (i + 0.5) * (W / 20), F - 0.05, CZ - 1], vary: 0.08 });
    for (const px of [X0 + 0.15, CX - 1.3, CX + 1.3, X1 - 0.15]) m.box(0.16, 0.9, 0.16, '#8c6b4c', { p: [px, F - 0.5, Z0 - 1.85] });
    m.box(2.2, 0.1, 0.5, '#bd9568', { p: [CX, F - 0.23, Z0 - 2.25] }).box(2.2, 0.4, 0.42, '#a98d6d', { p: [CX, F - 0.45, Z0 - 2.25] });

    // front: door in the middle and two windows
    const door = 0.66, wl = X0 + 1.55, wr = X1 - 1.55, ww = 1.2;
    const front = (a: number, b: number, c = y0, d = y1): void => this.wallX(m, Z0, a, b, c, d, -1);
    front(X0, wl - ww / 2);
    front(wl + ww / 2, CX - door);
    front(CX + door, wr - ww / 2);
    front(wr + ww / 2, X1);
    front(CX - door, CX + door, F + 2.1, y1);
    for (const c of [wl, wr]) {
      front(c - ww / 2, c + ww / 2, y0, wy0);
      front(c - ww / 2, c + ww / 2, wy1, y1);
      this.window(m, c, Z0, ww, wy0, wy1, true);
      m.box(ww + 0.1, 0.2, 0.22, '#a9714e', { p: [c, wy0 - 0.16, Z0 - 0.2] });
      for (let i = 0; i < 7; i++) m.ico(0.1, 0, ['#d9543f', '#e8788a', '#6d8c4a'][i % 3]!, { p: [c - 0.5 + i * 0.165, wy0 + 0.02 + (i % 2) * 0.05, Z0 - 0.2], rough: 0.02 });
    }
    this.wallX(m, Z1, X0, X1, y0, y1, 1);
    const sw = CZ - 1.6; // side windows
    for (const [x, f] of [[X0, -1], [X1, 1]] as const) {
      this.wallZ(m, x, Z0, sw - 0.6, y0, y1, f);
      this.wallZ(m, x, sw - 0.6, sw + 0.6, y0, wy0, f);
      this.wallZ(m, x, sw - 0.6, sw + 0.6, wy1, y1, f);
      this.wallZ(m, x, sw + 0.6, Z1, y0, y1, f);
      this.window(m, x, sw, 1.2, wy0, wy1, false);
      for (const z of [Z0, Z1]) m.box(0.2, H, 0.2, '#fffaf0', { p: [x, F + H / 2, z] });
    }
    // door frame and the door itself, propped open
    for (const s of [-1, 1]) m.box(0.09, 2.14, T + 0.1, '#fffaf0', { p: [CX + s * door, F + 1.07, Z0] });
    m.box(door * 2 + 0.1, 0.09, T + 0.1, '#fffaf0', { p: [CX, F + 2.12, Z0] });
    m.box(0.06, 2, 1.18, '#cf6a4a', { p: [CX - door - 0.02, F + 1.03, Z0 + 0.66], vary: 0.03 }).ico(0.045, 0, '#e2bd63', { p: [CX - door + 0.05, F + 1, Z0 + 1.12] });
    m.box(0.03, 0.55, 0.8, '#dd8262', { p: [CX - door + 0.02, F + 1.5, Z0 + 0.66] }).box(0.03, 0.55, 0.8, '#dd8262', { p: [CX - door + 0.02, F + 0.55, Z0 + 0.66] });

    // roof with ridge along x and gables on the sides
    const rise = 1.75, over = 0.45, half = D / 2 + over, ang = Math.atan2(rise, D / 2), len = half / Math.cos(ang);
    for (const s of [-1, 1])
      for (let r = 0; r < 9; r++) {
        const k = (r + 0.5) / 9;
        for (let i = 0; i < 13; i++)
          m.box((W + 0.9) / 13 - 0.01, 0.07, len / 9 + 0.05, r % 2 === i % 2 ? '#c9714c' : '#d2805a', {
            p: [X0 - 0.45 + (i + 0.5) * ((W + 0.9) / 13), y1 + rise - k * len * Math.sin(ang) + 0.05, CZ + s * k * len * Math.cos(ang)], r: [s * (ang - 0.045), 0, 0], vary: 0.07 });
      }
    for (const s of [-1, 1]) m.box(W + 0.7, 0.05, len, '#c39a6b', { p: [CX, y1 + rise - 0.5 * len * Math.sin(ang), CZ + s * 0.5 * len * Math.cos(ang)], r: [s * ang, 0, 0] });
    m.box(W + 1, 0.12, 0.26, '#b9623f', { p: [CX, y1 + rise + 0.07, CZ] });
    for (const x of [X0, X1]) {
      const n = 16;
      for (let i = 0; i < n; i++) {
        const z = Z0 + ((i + 0.5) * D) / n, h = rise * (1 - Math.abs(z - CZ) / (D / 2));
        m.box(T, h, D / n - 0.01, i % 2 ? '#f7efe0' : '#6f9fb8', { p: [x, y1 + h / 2, z], vary: 0.02 });
      }
    }
    for (const x of [X0 + 2, X1 - 2]) m.box(0.12, 0.14, D, '#a97f54', { p: [x, y1 - 0.02, CZ] });
    // porch awning and posts
    for (let i = 0; i < 16; i++) m.box(W / 16 - 0.01, 0.05, 2.1, i % 2 ? '#fff4e2' : '#d98062', { p: [X0 + (i + 0.5) * (W / 16), F + 2.42, Z0 - 1], r: [-0.16, 0, 0] });
    for (const x of [X0 + 0.12, X1 - 0.12]) m.box(0.11, 2.3, 0.11, '#fffaf0', { p: [x, F + 1.12, Z0 - 1.85] });
    m.box(W, 0.1, 0.1, '#fffaf0', { p: [CX, F + 2.24, Z0 - 1.85] });
    for (const s of [-1, 1]) {
      m.box(W / 2 - 1.2, 0.07, 0.07, '#fffaf0', { p: [CX + s * (W / 4 + 0.6), F + 0.85, Z0 - 1.85] });
      for (let i = 0; i < 9; i++) m.box(0.045, 0.8, 0.045, '#fffaf0', { p: [CX + s * (1.35 + i * 0.32), F + 0.43, Z0 - 1.85] });
    }
    m.box(0.6, 1.3, 0.6, '#efe3cd', { p: [X1 - 1.4, y1 + rise - 0.1, CZ + 1.2] }).box(0.74, 0.12, 0.74, '#c9714c', { p: [X1 - 1.4, y1 + rise + 0.58, CZ + 1.2] });

    // collisions: walls, porch rail
    const c = this.col, side = (W / 2 - door) ;
    for (const s of [-1, 1]) {
      c.box(CX + s * (door + side / 2), Z0, side, T);
      c.box(CX + s * (W / 2), CZ, T, D);
      c.box(CX + s * (W / 4 + 0.62), Z0 - 1.85, W / 2 - 1.25, 0.1);
      c.box(CX + s * (W / 2), Z0 - 1, 0.1, 1.9);
    }
    c.box(CX, Z1, W, T);
    c.box(CX - door - 0.02, Z0 + 0.66, 0.08, 1.18);
  }

  private station(id: Station, x: number, y: number, z: number, w: number, h: number, d: number, solid = true): void {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(x, y, z);
    hit.userData.station = id;
    this.stations.push(hit);
    this.group.add(hit);
    if (solid) this.col.box(x, z, w, d);
  }

  private interior(m: Mesher): void {
    const wood = '#a87850', dark = '#7f5a3e';
    // rug
    for (const [i, c] of ['#d98062', '#f3e3c4', '#6f9fb8', '#f3e3c4', '#d98062'].entries()) m.box(2.6 - i * 0.44, 0.012 + i * 0.004, 1.9 - i * 0.34, c, { p: [CX, F + 0.008, CZ - 0.4], vary: 0.02 });

    // restoration bench, under the west window
    const bx = X0 + 0.5, bz = CZ - 1.5;
    m.box(0.78, 0.07, 1.9, wood, { p: [bx, F + 0.88, bz] }).box(0.7, 0.05, 1.8, dark, { p: [bx, F + 0.3, bz] });
    for (const [a, b] of [[-0.32, -0.85], [0.32, -0.85], [-0.32, 0.85], [0.32, 0.85]] as const) m.box(0.08, 0.86, 0.08, dark, { p: [bx + a, F + 0.43, bz + b] });
    m.box(0.46, 0.02, 0.6, '#efe3cd', { p: [bx + 0.05, F + 0.925, bz] });
    m.cyl(0.05, 0.05, 0.16, 8, '#5f9c94', { p: [bx - 0.2, F + 1, bz - 0.6] }).cyl(0.04, 0.05, 0.12, 8, '#d9714e', { p: [bx - 0.07, F + 0.97, bz - 0.68] });
    for (let i = 0; i < 4; i++) m.cyl(0.009, 0.009, 0.2, 5, '#e2c08c', { p: [bx - 0.2 + i * 0.012, F + 1.1, bz - 0.6 + i * 0.01], r: [0.15 * i - 0.2, 0, 0.2] });
    m.cyl(0.13, 0.15, 0.03, 8, '#5b5f63', { p: [bx - 0.18, F + 0.93, bz + 0.62] }).cyl(0.015, 0.015, 0.42, 5, '#5b5f63', { p: [bx - 0.18, F + 1.14, bz + 0.62] });
    m.cyl(0.05, 0.12, 0.12, 8, '#d9b256', { p: [bx - 0.02, F + 1.36, bz + 0.5], r: [0.5, 0, 0.6] }).cyl(0.012, 0.012, 0.24, 5, '#5b5f63', { p: [bx - 0.1, F + 1.37, bz + 0.57], r: [0.5, 0, 1.2] });
    this.station('bancada', bx, F + 0.72, bz, 0.84, 1.44, 1.95);

    // storage chest, north-west corner
    const cx = X0 + 0.75, cz = Z1 - 0.6;
    m.box(1.1, 0.5, 0.68, '#9a6b46', { p: [cx, F + 0.27, cz], vary: 0.07 });
    m.add(new THREE.CylinderGeometry(0.34, 0.34, 1.1, 10, 1, false, 0, Math.PI), '#b07d53', { p: [cx, F + 0.52, cz], r: [0, 0, Math.PI / 2], s: [0.75, 1, 1] });
    for (const o of [-0.42, 0.42]) m.box(0.07, 0.54, 0.71, '#d9b256', { p: [cx + o, F + 0.27, cz] });
    m.box(0.13, 0.15, 0.04, '#d9b256', { p: [cx, F + 0.5, cz - 0.35] });
    this.station('armazem', cx, F + 0.45, cz, 1.15, 0.9, 0.75);

    // display shelves on the back wall
    const sx = CX + 0.1, sz = Z1 - 0.29, sw = 2.7;
    m.box(sw + 0.1, 2.05, 0.04, '#c39a6b', { p: [sx, F + 1.03, Z1 - 0.1] });
    for (const s of [-1, 1]) m.box(0.07, 2.1, 0.42, dark, { p: [sx + (s * sw) / 2, F + 1.05, sz] });
    for (let r = 0; r < 4; r++) m.box(sw, 0.05, 0.42, wood, { p: [sx, F + 0.42 + r * 0.55, sz] });
    m.box(sw, 0.4, 0.38, '#b98a5e', { p: [sx, F + 0.2, sz] });
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++) {
        const p = new THREE.Vector3(sx + (c - 1.5) * 0.64, F + 0.475 + (2 - r) * 0.55, sz - 0.02);
        m.cyl(0.13, 0.15, 0.03, 8, '#f3e3c4', { p: [p.x, p.y - 0.012, p.z], vary: 0.01 });
        this.slots.push(p);
      }
    this.station('estante', sx, F + 1.05, sz, sw + 0.1, 2.1, 0.46);

    // trading counter, east side
    const tx = X1 - 0.55, tz = CZ - 1.35;
    m.box(0.7, 0.92, 2, '#5f93a8', { p: [tx, F + 0.46, tz], vary: 0.02 }).box(0.86, 0.06, 2.14, wood, { p: [tx, F + 0.95, tz] });
    for (let i = 0; i < 5; i++) m.box(0.02, 0.7, 0.3, '#f7efe0', { p: [tx - 0.36, F + 0.47, tz - 0.78 + i * 0.39] });
    // scales, cash tin, a coil waiting for a buyer
    m.cyl(0.015, 0.015, 0.34, 6, '#d9b256', { p: [tx, F + 1.15, tz - 0.5] }).box(0.02, 0.02, 0.46, '#d9b256', { p: [tx, F + 1.31, tz - 0.5] }).cyl(0.07, 0.09, 0.03, 8, '#b98f3e', { p: [tx, F + 0.99, tz - 0.5] });
    for (const s of [-1, 1]) m.cyl(0.09, 0.05, 0.03, 8, '#e2c46f', { p: [tx, F + 1.12, tz - 0.5 + s * 0.21] }).box(0.006, 0.18, 0.006, '#d9b256', { p: [tx, F + 1.22, tz - 0.5 + s * 0.21] });
    m.box(0.26, 0.13, 0.36, '#cf6a4a', { p: [tx, F + 1.05, tz + 0.1] }).box(0.1, 0.02, 0.04, '#e2c46f', { p: [tx, F + 1.125, tz + 0.1] });
    m.add(new THREE.TorusGeometry(0.17, 0.025, 6, 16), '#3f4d55', { p: [tx + 0.05, F + 1.12, tz + 0.62], r: [0, Math.PI / 2, 0.2] });
    this.station('balcao', tx, F + 0.7, tz, 0.86, 1.4, 2.14);

    // writing desk with the journal, north-east corner
    const dx = X1 - 0.8, dz = Z1 - 0.5;
    m.box(1.2, 0.06, 0.7, wood, { p: [dx, F + 0.78, dz] });
    for (const [a, b] of [[-0.54, -0.28], [0.54, -0.28], [-0.54, 0.28], [0.54, 0.28]] as const) m.box(0.06, 0.76, 0.06, dark, { p: [dx + a, F + 0.38, dz + b] });
    m.box(0.27, 0.03, 0.36, '#fff8e8', { p: [dx - 0.145, F + 0.83, dz - 0.06], r: [0, 0, 0.06] }).box(0.27, 0.03, 0.36, '#fff3da', { p: [dx + 0.125, F + 0.83, dz - 0.06], r: [0, 0, -0.06] }).box(0.58, 0.015, 0.4, '#8c4a3a', { p: [dx, F + 0.815, dz - 0.06] });
    for (let i = 0; i < 6; i++) for (const s of [-0.145, 0.125]) m.box(0.18, 0.003, 0.008, '#8f8778', { p: [dx + s, F + 0.848, dz + 0.06 - i * 0.045] });
    m.cyl(0.035, 0.045, 0.07, 7, '#2f4f5c', { p: [dx + 0.42, F + 0.845, dz + 0.1] }).add(new THREE.ConeGeometry(0.02, 0.26, 4), '#fff8ea', { p: [dx + 0.45, F + 0.97, dz + 0.1], r: [0.1, 0, -0.35] });
    m.box(0.9, 0.6, 0.03, '#a97f54', { p: [dx, F + 1.65, Z1 - 0.11] }).box(0.82, 0.52, 0.03, '#efe0bd', { p: [dx, F + 1.65, Z1 - 0.125] });
    m.tri([-0.35, -0.2, 0, 0.35, -0.2, 0, 0.32, 0.02, 0, -0.35, -0.2, 0, 0.32, 0.02, 0, -0.36, 0.07, 0].map((v, i) => (i % 3 === 0 ? -v : v)), '#8fb9bd', { p: [dx, F + 1.65, Z1 - 0.145] });
    m.box(0.03, 0.05, 0.01, '#cf4f3a', { p: [dx + 0.1, F + 1.72, Z1 - 0.146], r: [0, 0, 0.78] });
    this.station('diario', dx, F + 0.65, dz, 1.25, 1.3, 0.75);

    // lantern, nets and small comforts
    m.cyl(0.01, 0.01, 0.6, 4, '#3f4447', { p: [CX, F + 2.45, CZ] }).cyl(0.04, 0.13, 0.1, 6, '#3f5d66', { p: [CX, F + 2.12, CZ] }).cyl(0.1, 0.1, 0.03, 6, '#3f5d66', { p: [CX, F + 1.88, CZ] });
    for (let i = 0; i < 4; i++) m.box(0.012, 0.22, 0.012, '#3f5d66', { p: [CX + Math.cos(i * 1.57) * 0.09, F + 1.99, CZ + Math.sin(i * 1.57) * 0.09] });
    m.add(new THREE.TorusGeometry(0.26, 0.065, 6, 14), '#fff6e6', { p: [CX + 2.05, F + 1.75, Z1 - 0.15] });
  }

  private outside(m: Mesher): void {
    // bench, crab pots and buoys on the porch
    const bx = X0 + 1.55, bz = Z0 - 0.45;
    m.box(1.3, 0.06, 0.4, '#a9835b', { p: [bx, F + 0.45, bz] });
    for (const s of [-0.55, 0.55]) m.box(0.07, 0.44, 0.36, '#8c6b4c', { p: [bx + s, F + 0.22, bz] });
    this.col.box(bx, bz, 1.3, 0.4);
    const px = X1 - 1, pz = Z0 - 0.5;
    m.box(0.7, 0.38, 0.5, '#b89468', { p: [px, F + 0.2, pz], vary: 0.15 }).ico(0.16, 1, '#e8794f', { p: [px - 0.1, F + 0.52, pz] }).ico(0.13, 1, '#f3e3c4', { p: [px + 0.2, F + 0.5, pz + 0.05] });
    this.col.box(px, pz, 0.7, 0.5);
  }

  /** puts the real objects on the shelves */
  display(items: readonly Item[]): void {
    this.shelf.clear();
    items.slice(0, this.slots.length).forEach((it, i) => {
      const g = buildTreasure(byId(it.def), it.condition);
      g.scale.setScalar(0.15);
      g.position.copy(this.slots[i]!).y += 0.17;
      g.rotation.set(0.12, Math.PI, 0);
      this.shelf.add(g);
    });
  }
}
