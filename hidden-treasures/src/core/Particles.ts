import * as THREE from 'three';

const MAX = 260;
interface P { life: number; max: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; g: number; floor: number }

/** Pooled chips of soil and glints; one instanced draw call and nothing allocated while playing. */
export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private readonly pool: P[] = Array.from({ length: MAX }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, g: 0, floor: -99 }));
  private next = 0;
  private readonly o = new THREE.Object3D();
  private readonly c = new THREE.Color();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ emissive: '#554433', emissiveIntensity: 0.35 }), MAX);
    this.mesh.frustumCulled = false;
    this.o.scale.setScalar(0);
    this.o.updateMatrix();
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, this.o.matrix);
      this.mesh.setColorAt(i, this.c.set('#ffffff'));
    }
  }
  burst(at: { x: number; y: number; z: number }, n: number, color: string, speed: number, up: number, size: number, life: number, gravity = 7, dx = 0, dz = 0): void {
    for (let k = 0; k < n; k++) {
      const i = this.next, p = this.pool[i]!;
      this.next = (this.next + 1) % MAX;
      const a = Math.random() * 6.2832, r = Math.random() * speed;
      p.max = p.life = life * (0.6 + Math.random() * 0.6);
      p.x = at.x + Math.cos(a) * 0.12;
      p.y = at.y;
      p.z = at.z + Math.sin(a) * 0.12;
      p.vx = Math.cos(a) * r + dx;
      p.vz = Math.sin(a) * r + dz;
      p.vy = up * (0.5 + Math.random() * 0.7);
      p.s = size * (0.5 + Math.random());
      p.g = gravity;
      p.floor = gravity > 0 ? at.y - 0.05 : -99;
      this.mesh.setColorAt(i, this.c.set(color).multiplyScalar(0.8 + Math.random() * 0.35));
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }
  update(dt: number): void {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const p = this.pool[i]!;
      if (p.life <= 0) continue;
      any = true;
      p.life -= dt;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor && p.vy < 0) {
        p.y = p.floor;
        p.vx = p.vy = p.vz = 0;
      }
      this.o.position.set(p.x, p.y, p.z);
      this.o.rotation.set(p.life * 7 + i, p.life * 5, i);
      this.o.scale.setScalar(p.life <= 0 ? 0 : p.s * Math.min(1, (p.life / p.max) * 2.5));
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
