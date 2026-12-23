interface Circle { x: number; z: number; r: number }
interface Box { x0: number; z0: number; x1: number; z1: number }

/** Static 2D collision: circles for plants and rocks, boxes for walls and furniture. */
export class Colliders {
  private readonly grid = new Map<number, Circle[]>();
  private readonly boxes: Box[] = [];
  private key = (x: number, z: number): number => Math.floor(x / 6) * 4096 + Math.floor(z / 6);

  circle(x: number, z: number, r: number): void {
    const k = this.key(x, z);
    const l = this.grid.get(k);
    if (l) l.push({ x, z, r });
    else this.grid.set(k, [{ x, z, r }]);
  }
  /** centre and size */
  box(x: number, z: number, w: number, d: number): void {
    this.boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  }
  /** pushes a disc out of everything it overlaps; edits and returns `p` */
  resolve(p: { x: number; z: number }, r: number): { x: number; z: number } {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const c of this.grid.get(this.key(p.x + i * 6, p.z + j * 6)) ?? []) {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
          if (d < m) {
            const k = d > 1e-5 ? m / d : 0;
            p.x = c.x + (k ? dx * k : m);
            p.z = c.z + dz * k;
          }
        }
    for (const b of this.boxes) {
      const nx = Math.min(Math.max(p.x, b.x0), b.x1), nz = Math.min(Math.max(p.z, b.z0), b.z1);
      const dx = p.x - nx, dz = p.z - nz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-5) {
        p.x = nx + (dx / d) * r;
        p.z = nz + (dz / d) * r;
      } else {
        const out = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z];
        const k = out.indexOf(Math.min(...out));
        if (k === 0) p.x = b.x0 - r;
        else if (k === 1) p.x = b.x1 + r;
        else if (k === 2) p.z = b.z0 - r;
        else p.z = b.z1 + r;
      }
    }
    return p;
  }
  hits(x: number, z: number, r: number): boolean {
    const p = this.resolve({ x, z }, r);
    return Math.abs(p.x - x) + Math.abs(p.z - z) > 1e-4;
  }
}
