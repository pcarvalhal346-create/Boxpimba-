import * as THREE from 'three';
import { Mesher, paint } from '../core/Mesher';
import { clamp, damp, lerp } from '../core/math';

export interface ScreenInfo {
  strength: number;
  depth: number | null;
  id: number | null;
  label: string;
  pinpoint: boolean;
}
export interface Rig {
  eye: THREE.Vector3;
  yaw: number;
  pitch: number;
  dt: number;
  time: number;
  /** 0..1 */
  walk: number;
  /** sideways room on screen: 1 on wide views, less on tall ones */
  spread: number;
  ground: (x: number, z: number) => number;
}
const FORWARD = 2.0;
/** how far the control box leans back towards the player */
const TILT = 0.85;

/** Detector seen in first person. The coil is a real point in the world: what it passes over is what beeps. */
export class Detector {
  readonly group = new THREE.Group();
  readonly coil = new THREE.Vector3();
  private readonly head = new THREE.Group();
  private readonly lower: THREE.Mesh;
  private readonly leds: THREE.Mesh[] = [];
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private swing = 0;
  private amp = 0.8;
  private lift = 1;
  private lastDraw = '';
  private readonly hand = new THREE.Vector3();

  constructor() {
    const body = new Mesher();
    // -z points at the coil. Cuff, padded grip, control box and the fixed half of the shaft
    body.cyl(0.013, 0.013, 1.15, 8, '#5e6d72', { p: [0, 0, -0.32], r: [Math.PI / 2, 0, 0], vary: 0.02 });
    body.cyl(0.0175, 0.0175, 0.06, 8, '#e0a54f', { p: [0, 0, -0.86], r: [Math.PI / 2, 0, 0] });
    body.cyl(0.0175, 0.0175, 0.05, 8, '#33444b', { p: [0, 0, -0.44], r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 7; i++) body.cyl(0.0205 - (i % 2) * 0.002, 0.0205 - (i % 2) * 0.002, 0.018, 8, '#8b5c40', { p: [0, 0.045 + i * 0.0175 - 0.165, 0.012 - i * 0.003], r: [-0.16, 0, 0] });
    body.box(0.03, 0.02, 0.06, '#33444b', { p: [0, -0.005, 0.005] });
    body.box(0.148, 0.04, 0.142, '#e9dfc9', { p: [0, 0.095, -0.13], r: [TILT, 0, 0], vary: 0.01 }).box(0.158, 0.012, 0.152, '#3f7f8c', { p: [0, 0.08, -0.143], r: [TILT, 0, 0] }).cyl(0.012, 0.012, 0.09, 6, '#33444b', { p: [0, 0.04, -0.14] });
    body.cyl(0.008, 0.009, 0.012, 8, '#cf6a4a', { p: [0.081, 0.08, -0.1], r: [0, 0, 1.57] }).cyl(0.008, 0.009, 0.012, 8, '#33444b', { p: [-0.081, 0.08, -0.1], r: [0, 0, 1.57] });
    body.add(new THREE.TorusGeometry(0.03, 0.005, 5, 12, Math.PI), '#33444b', { p: [0, 0.012, 0.25], r: [0, 0, Math.PI], s: [1, 1, 3.6] });
    // coiled cable
    for (let i = 0; i < 16; i++) body.add(new THREE.TorusGeometry(0.0185, 0.0032, 4, 8), '#2f3d44', { p: [0, 0, -0.2 - i * 0.037], r: [0, 0.35, 0] });
    const bodyMesh = new THREE.Mesh(body.build(), paint);

    this.lower = new THREE.Mesh(new Mesher().cyl(0.0095, 0.0095, 1, 8, '#d8d3c4', { p: [0, 0, -0.5], r: [Math.PI / 2, 0, 0], vary: 0.02 }).build(), paint);
    this.lower.position.z = -0.85;

    const c = document.createElement('canvas');
    c.width = 288;
    c.height = 240;
    this.ctx = c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.132, 0.11), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false, fog: false }));
    screen.position.set(0, 0.095 + Math.cos(TILT) * 0.021 + Math.sin(TILT) * 0.008, -0.13 + Math.sin(TILT) * 0.021 - Math.cos(TILT) * 0.008);
    screen.rotation.x = -Math.PI / 2 + TILT;

    const coil = new Mesher();
    coil.add(new THREE.TorusGeometry(0.165, 0.018, 7, 28), '#33444b', { r: [Math.PI / 2, 0, 0], vary: 0.02 });
    coil.add(new THREE.TorusGeometry(0.095, 0.01, 5, 22), '#3f7f8c', { r: [Math.PI / 2, 0, 0] });
    coil.box(0.3, 0.012, 0.035, '#33444b').box(0.035, 0.012, 0.3, '#33444b').cyl(0.03, 0.035, 0.03, 8, '#33444b', { p: [0, 0.012, 0] });
    for (const s of [-1, 1]) coil.box(0.01, 0.055, 0.035, '#5e6d72', { p: [s * 0.018, 0.035, 0] });
    coil.cyl(0.009, 0.009, 0.05, 6, '#e0a54f', { p: [0, 0.05, 0], r: [0, 0, Math.PI / 2] });
    this.head.add(new THREE.Mesh(coil.build(), paint));
    for (let i = 0; i < 8; i++) {
      const led = new THREE.Mesh(new THREE.IcosahedronGeometry(0.0065, 0), new THREE.MeshBasicMaterial({ color: '#22343a' }));
      const a = (i / 8) * 6.2832;
      led.position.set(Math.cos(a) * 0.165, 0.018, Math.sin(a) * 0.165);
      this.leds.push(led);
      this.head.add(led);
    }
    this.group.add(bodyMesh, this.lower, screen);
    this.group.traverse((o) => (o.castShadow = o !== screen));
    this.head.traverse((o) => (o.castShadow = true));
  }

  addTo(scene: THREE.Object3D): void {
    scene.add(this.group, this.head);
  }

  update(r: Rig, on: boolean, pin: boolean): void {
    this.lift = damp(this.lift, on ? 0 : 1, 9, r.dt);
    this.group.visible = this.head.visible = this.lift < 0.96;
    this.amp = damp(this.amp, pin ? 0 : 0.66 + 0.16 * r.walk, 5, r.dt);
    this.swing += r.dt * (1.9 + 0.5 * r.walk);
    // ease at the ends of each sweep like a real arm
    const s = Math.sin(this.swing), side = Math.sign(s) * Math.abs(s) ** 0.85 * this.amp * (0.5 + 0.5 * r.spread);
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw), rx = -fz, rz = fx;
    // looking down draws the coil in; looking up reaches a little further
    const tilt = r.pitch + 0.3;
    const reach = FORWARD + (tilt < 0 ? Math.max(tilt, -0.75) * 0.75 : Math.min(tilt * 2.6, 0.85)) - Math.abs(side) * 0.18;
    this.coil.set(r.eye.x + fx * reach + rx * (side + 0.05), 0, r.eye.z + fz * reach + rz * (side + 0.05));
    this.coil.y = r.ground(this.coil.x, this.coil.z) + 0.07 + 0.012 * Math.sin(r.time * 2.3) + this.lift * 0.3;

    const p = r.pitch * 0.72, cp = Math.cos(p), sp = Math.sin(p);
    const bob = Math.sin(r.time * 1.7) * 0.003 + Math.abs(Math.sin(this.swing)) * 0.006;
    const off = (side: number, up: number, fwd: number, out: THREE.Vector3): THREE.Vector3 => {
      const y = up * cp + fwd * sp, f = fwd * cp - up * sp;
      return out.set(r.eye.x + rx * side + fx * f, r.eye.y + y, r.eye.z + rz * side + fz * f);
    };
    off((0.2 + side * 0.08) * r.spread, -0.29 - this.lift * 0.4 + bob, 0.56, this.hand);
    this.group.position.copy(this.hand);
    this.group.up.set(0, 1, 0);
    // Object3D.lookAt aims +z; the model points down -z
    this.group.lookAt(2 * this.hand.x - this.coil.x, 2 * this.hand.y - (this.coil.y + 0.05), 2 * this.hand.z - this.coil.z);
    const dist = Math.hypot(this.hand.x - this.coil.x, this.hand.y - this.coil.y - 0.05, this.hand.z - this.coil.z);
    this.lower.scale.z = Math.max(0.05, dist - 0.85);
    this.head.position.copy(this.coil);
    const e = 0.2;
    this.head.rotation.set(0, r.yaw - side * 0.25, 0);
    this.head.rotateX(Math.atan2(r.ground(this.coil.x + fx * e, this.coil.z + fz * e) - r.ground(this.coil.x - fx * e, this.coil.z - fz * e), 2 * e));
  }

  /** `flash` lights the coil in step with each beep */
  draw(i: ScreenInfo, flash: number): void {
    const lit = Math.round(i.strength * 8);
    this.leds.forEach((l, k) => (l.material as THREE.MeshBasicMaterial).color.set(k < lit ? (i.strength > 0.8 ? '#ffb35a' : '#a8f0d0') : '#22343a').multiplyScalar(k < lit ? 0.75 + 0.6 * flash : 1));
    const bars = Math.round(i.strength * 14), key = `${bars}|${i.depth}|${i.id}|${i.label}|${i.pinpoint}|${flash > 0.4}`;
    if (key === this.lastDraw) return;
    this.lastDraw = key;
    const g = this.ctx, W = 288, H = 240, ink = '#16353a', soft = 'rgba(22,53,58,.17)';
    g.fillStyle = flash > 0.4 ? '#d9f2cf' : '#c6e0bf';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(22,53,58,.06)';
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
    // signal arc
    g.lineWidth = 21;
    for (let k = 0; k < 14; k++) {
      const a = Math.PI * (1.04 + (k / 14) * 0.92);
      g.strokeStyle = k < bars ? (k > 10 ? '#b5482f' : ink) : soft;
      g.beginPath();
      g.arc(W / 2, 134, 106, a + 0.022, a + (Math.PI * 0.92) / 14 - 0.022);
      g.stroke();
    }
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.font = '700 62px ui-monospace, Menlo, Consolas, monospace';
    g.fillText(i.id === null ? (bars ? '··' : '––') : String(i.id), W / 2, 122);
    g.font = '600 22px ui-sans-serif, system-ui, sans-serif';
    g.fillText(i.label, W / 2, 152);
    g.fillRect(16, 168, W - 32, 2);
    g.textAlign = 'left';
    g.font = '600 18px ui-sans-serif, system-ui, sans-serif';
    g.fillText('PROF.', 18, 195);
    g.font = '700 30px ui-monospace, Menlo, Consolas, monospace';
    g.fillText(i.depth === null ? '-- cm' : `~${i.depth} cm`, 18, 226);
    // depth ladder
    for (let k = 0; k < 10; k++) {
      g.fillStyle = i.depth !== null && k < lerp(1, 10, clamp(i.depth / 105, 0, 1)) ? ink : soft;
      g.fillRect(152 + k * 12, 205, 8, 21);
    }
    if (i.pinpoint) {
      g.fillStyle = ink;
      g.textAlign = 'right';
      g.font = '600 18px ui-sans-serif, system-ui, sans-serif';
      g.fillText('FIXO', W - 18, 195);
    }
    this.tex.needsUpdate = true;
  }
}
