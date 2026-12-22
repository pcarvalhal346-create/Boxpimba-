import { clamp } from '../utils/math';

/**
 * Continuous collision for a moving circle. Each function finds the exact fraction `t` (0..1) of the
 * displacement (dx,dy) at which contact happens and the surface normal there, so nothing can be
 * tunnelled through at any speed. Contacts the circle is already leaving are ignored.
 */
export interface Hit {
  t: number;
  nx: number;
  ny: number;
  /** Overlap to resolve when the shapes already intersect at t = 0 */
  depth: number;
}
export const newHit = (): Hit => ({ t: 1, nx: 0, ny: 0, depth: 0 });

export function sweepCircle(
  px: number, py: number, dx: number, dy: number, r: number,
  cx: number, cy: number, cr: number, out: Hit,
): boolean {
  const fx = px - cx;
  const fy = py - cy;
  const R = r + cr;
  const b = fx * dx + fy * dy;
  if (b >= 0) return false; // moving away or not moving
  const c = fx * fx + fy * fy - R * R;
  let t = 0;
  if (c > 0) {
    const a = dx * dx + dy * dy;
    const disc = b * b - a * c;
    if (disc < 0) return false;
    t = (-b - Math.sqrt(disc)) / a;
    if (t > 1) return false;
  }
  const nx = fx + dx * t;
  const ny = fy + dy * t;
  const len = Math.hypot(nx, ny) || 1;
  out.t = t;
  out.nx = nx / len;
  out.ny = len === 1 && nx === 0 && ny === 0 ? 1 : ny / len;
  out.depth = c < 0 ? R - Math.hypot(fx, fy) : 0;
  return true;
}

export function sweepBox(
  px: number, py: number, dx: number, dy: number, r: number,
  bx: number, by: number, hw: number, hh: number, out: Hit,
): boolean {
  const rx = px - bx;
  const ry = py - by;
  const ox = rx - clamp(rx, -hw, hw);
  const oy = ry - clamp(ry, -hh, hh);
  const d2 = ox * ox + oy * oy;

  if (d2 < r * r) {
    // Already touching (a moving brick or paddle came to us)
    if (d2 > 1e-12) {
      const d = Math.sqrt(d2);
      out.nx = ox / d;
      out.ny = oy / d;
      out.depth = r - d;
    } else {
      const penX = hw - Math.abs(rx);
      const penY = hh - Math.abs(ry);
      const xAxis = penX < penY;
      out.nx = xAxis ? (rx < 0 ? -1 : 1) : 0;
      out.ny = xAxis ? 0 : ry < 0 ? -1 : 1;
      out.depth = (xAxis ? penX : penY) + r;
    }
    out.t = 0;
    return dx * out.nx + dy * out.ny < 0;
  }

  // Ray against the box grown by r, then refine the rounded corners
  const ex = hw + r;
  const ey = hh + r;
  let tx0 = -Infinity;
  let tx1 = Infinity;
  let ty0 = -Infinity;
  let ty1 = Infinity;
  if (dx !== 0) {
    const a = (-ex - rx) / dx;
    const b = (ex - rx) / dx;
    tx0 = Math.min(a, b);
    tx1 = Math.max(a, b);
  } else if (Math.abs(rx) >= ex) return false;
  if (dy !== 0) {
    const a = (-ey - ry) / dy;
    const b = (ey - ry) / dy;
    ty0 = Math.min(a, b);
    ty1 = Math.max(a, b);
  } else if (Math.abs(ry) >= ey) return false;

  const enter = Math.max(tx0, ty0);
  const exit = Math.min(tx1, ty1);
  if (enter > exit || enter > 1 || exit < 0) return false;
  const d = Math.sqrt(d2);
  if (d - r < 1e-7) {
    // Resting exactly on the surface: slab times are meaningless here, the closest point is not
    out.t = 0;
    out.depth = 0;
    out.nx = ox / d;
    out.ny = oy / d;
    return dx * out.nx + dy * out.ny < 0;
  }
  const t = Math.max(enter, 0);
  const hx = rx + dx * t;
  const hy = ry + dy * t;
  if (Math.abs(hx) > hw && Math.abs(hy) > hh) {
    return sweepCircle(px, py, dx, dy, r, bx + Math.sign(hx) * hw, by + Math.sign(hy) * hh, 0, out);
  }
  out.t = t;
  out.depth = 0;
  if (tx0 > ty0) {
    out.nx = dx > 0 ? -1 : 1;
    out.ny = 0;
  } else {
    out.nx = 0;
    out.ny = dy > 0 ? -1 : 1;
  }
  return true;
}
