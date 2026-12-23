import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math';
import type { World } from '../world/World';

const EYE = 1.64, WALK = 3.1, RUN = 5.7, RADIUS = 0.32;

/** Body of the player. Physics runs at a fixed step; `place` interpolates between steps. */
export class Player {
  x = 0;
  z = 0;
  y = 0;
  yaw = 0;
  pitch = -0.2;
  headBob = true;
  /** 0 still, 1 walking, more when running */
  speed = 0;
  /** metres walked, for steps and head bob */
  stride = 0;
  /** eases the camera towards the ground while digging */
  crouch = 0;
  private vx = 0;
  private vz = 0;
  private readonly prev = { x: 0, z: 0, y: 0, stride: 0 };
  private readonly p = { x: 0, z: 0 };
  onStep: () => void = () => {};

  constructor(private readonly world: World) {}

  spawn(x: number, z: number, yaw: number): void {
    this.x = this.prev.x = x;
    this.z = this.prev.z = z;
    this.y = this.prev.y = this.world.floor(x, z);
    this.yaw = yaw;
    this.vx = this.vz = 0;
  }
  turn(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, -1.45, 1.4);
  }

  step(dt: number, mx: number, mz: number, run: boolean): void {
    Object.assign(this.prev, { x: this.x, z: this.z, y: this.y, stride: this.stride });
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const wet = this.world.terrain.height(this.x, this.z) < -0.12 ? 0.6 : 1;
    const top = (run ? RUN : WALK) * wet;
    this.vx = damp(this.vx, (mx * c + mz * s) * top, 9, dt);
    this.vz = damp(this.vz, (-mx * s + mz * c) * top, 9, dt);
    // axis by axis, so steep ground and deep water let the player slide along them
    const x0 = this.x, z0 = this.z;
    const here = this.world.steep(x0, z0);
    const can = (x: number, z: number): boolean => this.world.walkable(x, z, here);
    if (can(this.x + this.vx * dt, this.z)) this.x += this.vx * dt;
    else this.vx = 0;
    if (can(this.x, this.z + this.vz * dt)) this.z += this.vz * dt;
    else this.vz = 0;
    this.p.x = this.x;
    this.p.z = this.z;
    // several passes: leaving one obstacle can push into its neighbour
    for (let i = 0; i < 4; i++) this.world.colliders.resolve(this.p, RADIUS);
    if (can(this.p.x, this.p.z) && !this.world.colliders.hits(this.p.x, this.p.z, RADIUS - 0.02)) [this.x, this.z] = [this.p.x, this.p.z];
    else [this.x, this.z] = [x0, z0];
    this.y = damp(this.y, this.world.floor(this.x, this.z), 14, dt);

    const moved = Math.hypot(this.x - x0, this.z - z0);
    this.speed = damp(this.speed, moved / dt / WALK, 10, dt);
    const before = Math.floor(this.stride / 0.78);
    this.stride += moved * (run ? 0.8 : 1);
    if (Math.floor(this.stride / 0.78) !== before) this.onStep();
  }

  place(cam: THREE.PerspectiveCamera, alpha: number, time: number): void {
    const st = lerp(this.prev.stride, this.stride, alpha), k = this.headBob ? Math.min(1, this.speed) : 0;
    const a = (st / 0.78) * Math.PI;
    const up = Math.abs(Math.sin(a)) * 0.034 * k + (this.headBob ? Math.sin(time * 1.4) * 0.005 : 0);
    const side = Math.sin(a) * 0.016 * k;
    cam.position.set(
      lerp(this.prev.x, this.x, alpha) + Math.cos(this.yaw) * side,
      lerp(this.prev.y, this.y, alpha) + EYE - this.crouch * 0.42 + up,
      lerp(this.prev.z, this.z, alpha) - Math.sin(this.yaw) * side,
    );
    cam.rotation.set(this.pitch, this.yaw, Math.sin(a) * 0.0018 * k, 'YXZ');
  }
}
