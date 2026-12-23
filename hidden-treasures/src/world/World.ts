import * as THREE from 'three';
import { Cabin } from './Cabin';
import { Colliders } from './Colliders';
import { Flora } from './Flora';
import { Landmarks } from './Landmarks';
import { BOARDWALK, BOUNDS, CABIN, START, headland, inland } from './layout';
import { Ocean, swash } from './Ocean';
import { HAZE, SUN, Sky } from './Sky';
import { Terrain } from './Terrain';

export type Surface = 'areia' | 'molhada' | 'relva' | 'madeira' | 'agua';
const STEEP = 1.1;

export class World {
  readonly scene = new THREE.Scene();
  readonly colliders = new Colliders();
  readonly terrain = new Terrain();
  readonly cabin = new Cabin(this.colliders);
  readonly landmarks = new Landmarks(this.terrain, this.colliders);
  readonly flora = new Flora(this.terrain, this.colliders);
  readonly sky = new Sky();
  readonly ocean = new Ocean();
  private readonly sun = new THREE.DirectionalLight('#ffd2a0', 4.3);
  private reach: Uint8Array | null = null;
  private time = 0;

  constructor(shadowSize: number) {
    this.scene.fog = new THREE.Fog(HAZE, 55, 380);
    const hemi = new THREE.HemisphereLight('#c6d6e6', '#d8ab84', 2.15);
    const s = this.sun, c = s.shadow.camera;
    s.castShadow = true;
    s.shadow.mapSize.set(shadowSize, shadowSize);
    c.left = c.bottom = -34;
    c.right = c.top = 34;
    c.near = 1;
    c.far = 170;
    s.shadow.bias = -0.0006;
    s.shadow.normalBias = 0.06;
    s.shadow.radius = 3.5;
    this.scene.add(hemi, s, s.target, this.sky.group, this.terrain.group, this.ocean.mesh, this.landmarks.group, this.flora.group, this.cabin.group);
  }

  update(t: number, eye: THREE.Vector3): void {
    this.time = t;
    this.sky.update(t, eye);
    this.ocean.update(t);
    this.flora.update(t, eye);
    this.landmarks.update(t);
    // the shadow box follows in whole steps, so shadow edges do not shimmer while walking
    const g = 2, x = Math.round(eye.x / g) * g, z = Math.round(eye.z / g) * g;
    this.sun.target.position.set(x, 3, z);
    this.sun.position.copy(SUN).multiplyScalar(80).add(this.sun.target.position);
    const near = Math.hypot(eye.x - CABIN.x, eye.z - CABIN.z);
    this.cabin.lamp.visible = near < 40;
    this.cabin.lamp.intensity = 9 + Math.sin(t * 9) * 0.25 + Math.sin(t * 5.3) * 0.3;
  }

  /** height the player stands at */
  floor(x: number, z: number): number {
    return Cabin.floorAt(x, z) ?? Math.max(this.terrain.height(x, z), -0.75) + (this.onBoards(x, z) ? 0.07 : 0);
  }
  steep(x: number, z: number): number {
    return Cabin.floorAt(x, z) !== null ? 0 : this.terrain.slope(x, z);
  }
  walkable(x: number, z: number, from = 0): boolean {
    if (x < BOUNDS.minX || x > BOUNDS.maxX || z > BOUNDS.maxZ) return false;
    if (Cabin.floorAt(x, z) !== null) return true;
    if (this.terrain.height(x, z) < -0.7) return false;
    // steep ground stops you, but never traps you
    const s = this.terrain.slope(x, z);
    return s < STEEP || s <= from;
  }
  onBoards(x: number, z: number): boolean {
    for (let i = 0; i < BOARDWALK.length - 1; i++) {
      const [ax, az] = BOARDWALK[i]!, [bx, bz] = BOARDWALK[i + 1]!;
      const dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - dx * k, z - az - dz * k) < 0.88) return true;
    }
    return false;
  }

  surface(x: number, z: number): Surface {
    if (Cabin.floorAt(x, z) !== null || this.onBoards(x, z)) return 'madeira';
    const h = this.terrain.height(x, z);
    if (h < swash(this.time)) return 'agua';
    if (h < 0.4) return 'molhada';
    return inland(x, z) > 68 || headland(x, z) > 0.75 ? 'relva' : 'areia';
  }
  soil(x: number, z: number): string {
    return { areia: '#e6cd98', molhada: '#c0a272', relva: '#a9834f', madeira: '#c9a273', agua: '#b09468' }[this.surface(x, z)];
  }
  /** why this spot cannot be dug, or null when it can */
  digProblem(x: number, z: number): string | null {
    if (this.onBoards(x, z) || Math.abs(x - CABIN.x) < CABIN.w / 2 + 0.8 && Math.abs(z - CABIN.z + 1) < CABIN.d / 2 + 2) return 'Aqui há tábuas';
    if (this.terrain.height(x, z) < 0.12) return 'O mar taparia logo o buraco';
    if (this.terrain.slope(x, z) > 0.85) return 'Demasiado inclinado';
    return this.colliders.hits(x, z, 0.25) ? 'Não há espaço para a pá' : null;
  }

  /** can something be buried here, and could the player ever walk up to it? */
  buriable = (x: number, z: number): boolean => {
    if (this.digProblem(x, z) || this.colliders.hits(x, z, 0.7)) return false;
    this.reach ??= this.flood();
    const i = Math.round(x - BOUNDS.minX), j = Math.round(z + 66);
    return this.reach[j * 256 + i] === 1;
  };
  private flood(): Uint8Array {
    const seen = new Uint8Array(256 * 200);
    const queue: number[] = [Math.round(START.z + 66) * 256 + Math.round(START.x - BOUNDS.minX)];
    seen[queue[0]!] = 1;
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q]!, i = k % 256, j = Math.floor(k / 256);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = (j + b) * 256 + i + a, x = i + a + BOUNDS.minX, z = j + b - 66;
        if (i + a < 0 || i + a > 255 || j + b < 0 || j + b > 199 || seen[n]) continue;
        if (!this.walkable(x, z) || this.colliders.hits(x, z, 0.33)) continue;
        seen[n] = 1;
        queue.push(n);
      }
    }
    return seen;
  }

  /** where a view ray meets the ground, within reach */
  aim(eye: THREE.Vector3, dir: THREE.Vector3, max: number, out: THREE.Vector3): boolean {
    let prev = 0;
    for (let d = 0.2; d <= max; d += 0.12) {
      out.copy(eye).addScaledVector(dir, d);
      if (out.y <= this.terrain.height(out.x, out.z)) {
        let a = prev, b = d;
        for (let i = 0; i < 6; i++) {
          const m = (a + b) / 2;
          out.copy(eye).addScaledVector(dir, m);
          if (out.y <= this.terrain.height(out.x, out.z)) b = m;
          else a = m;
        }
        out.y = this.terrain.height(out.x, out.z);
        return true;
      }
      prev = d;
    }
    return false;
  }
}
