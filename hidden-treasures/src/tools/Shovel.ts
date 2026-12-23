import * as THREE from 'three';
import { Mesher, paint } from '../core/Mesher';
import { damp, lerp, smoothstep } from '../core/math';
import type { Rig } from './Detector';

/** Shovel with a three-part stroke: plunge, lever, throw. */
export class Shovel {
  readonly group = new THREE.Group();
  readonly tip = new THREE.Vector3();
  private readonly load: THREE.Mesh;
  private lift = 1;

  constructor() {
    const m = new Mesher();
    // the blade tip is the origin; the handle runs up +y
    m.cyl(0.018, 0.021, 0.82, 8, '#bd8d5c', { p: [0, 0.74, 0], vary: 0.05 }).cyl(0.027, 0.02, 0.16, 8, '#53626a', { p: [0, 0.4, 0] });
    m.box(0.15, 0.03, 0.032, '#a8744a', { p: [0, 1.23, 0] });
    for (const s of [-1, 1]) m.cyl(0.011, 0.013, 0.13, 6, '#53626a', { p: [s * 0.045, 1.175, 0], r: [0, 0, -s * 0.62] });
    const ys = [0, 0.1, 0.22, 0.34], ws = [0.012, 0.085, 0.108, 0.1];
    for (let i = 0; i < 3; i++)
      for (const s of [-1, 1]) {
        const a = [s * ws[i]!, ys[i]!, 0.025], b = [0, ys[i]!, -0.012], c = [0, ys[i + 1]!, -0.012], d = [s * ws[i + 1]!, ys[i + 1]!, 0.025];
        const f = s > 0 ? [...b, ...a, ...d, ...b, ...d, ...c] : [...b, ...d, ...a, ...b, ...c, ...d];
        const back = f.map((_, k) => f[(5 - Math.floor(k / 3)) * 3 + (k % 3)]!);
        m.tri(f, i ? '#8b9aa0' : '#c3cdd0', { vary: 0.03 }).tri(back.map((v, k) => (k % 3 === 2 ? v - 0.006 : v)), '#74838a', { vary: 0.03 });
      }
    m.box(0.21, 0.016, 0.03, '#74838a', { p: [0, 0.342, 0.01] }).cyl(0.0225, 0.0225, 0.05, 8, '#cf6a4a', { p: [0, 0.98, 0] });
    this.load = new THREE.Mesh(new THREE.IcosahedronGeometry(0.085, 1), new THREE.MeshLambertMaterial({ color: '#c79f68', flatShading: true }));
    this.load.position.set(0, 0.17, 0.05);
    this.load.scale.set(1, 1.2, 0.6);
    this.group.add(new THREE.Mesh(m.build(), paint), this.load);
    this.group.traverse((o) => (o.castShadow = true));
  }

  /** `stroke` 0..1 while digging, or null at rest; `spot` is where the blade goes in */
  update(r: Rig, on: boolean, stroke: number | null, spot: THREE.Vector3 | null, soil: string): void {
    this.lift = damp(this.lift, on ? 0 : 1, 9, r.dt);
    this.group.visible = this.lift < 0.96;
    if (!this.group.visible) return;
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw), rx = -fz, rz = fx;
    const p = r.pitch * 0.6;
    const sway = Math.sin(r.time * 1.6) * 0.006 + Math.sin(r.time * 9) * 0.008 * r.walk;
    // rest: held across the body, blade forward and low
    const rest = v1.set(r.eye.x + rx * 0.22 + fx * 1.15, r.eye.y - 0.6 + p * 0.8 - this.lift * 0.6 + sway, r.eye.z + rz * 0.22 + fz * 1.15);
    const qRest = q1.setFromEuler(e1.set(1.0, r.yaw + 0.55, -0.25, 'YXZ'));
    this.load.visible = false;
    if (stroke === null || !spot) {
      this.group.position.lerp(rest, this.lift > 0.5 ? 1 : 1 - Math.exp(-14 * r.dt));
      if (this.group.position.distanceTo(rest) > 0.6) this.group.position.copy(rest);
      this.group.quaternion.slerp(qRest, 1 - Math.exp(-14 * r.dt));
      return;
    }
    const inn = smoothstep(0, 0.3, stroke), lever = smoothstep(0.32, 0.56, stroke), up = smoothstep(0.54, 0.78, stroke), back = smoothstep(0.84, 1, stroke);
    const raise = 0.4 * (1 - inn) - 0.16 * inn * (1 - up) + 0.55 * up;
    this.tip.set(spot.x + rx * 0.62 * up - fx * 0.08, spot.y + raise, spot.z + rz * 0.62 * up - fz * 0.08);
    const q = q2.setFromEuler(e1.set(lerp(0.16, 0.78, lever) + 0.12 * up, r.yaw, -0.5 * smoothstep(0.7, 0.84, stroke), 'YXZ'));
    this.load.visible = stroke > 0.42 && stroke < 0.78;
    (this.load.material as THREE.MeshLambertMaterial).color.set(soil);
    this.group.position.copy(this.tip).lerp(rest, back);
    this.group.quaternion.copy(q).slerp(qRest, back);
  }
}
const v1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
