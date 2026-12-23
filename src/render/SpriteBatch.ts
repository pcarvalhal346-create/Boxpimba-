import * as THREE from 'three';
import type { Atlas, AtlasFrame } from './Atlas';

/**
 * One draw call per batch (CLAUDE.md XI). Coordinates are arena pixels, y pointing down.
 * Every quad carries a tint (multiply) and a flash colour (mix towards a flat colour, used for
 * the 8-bit "palette flash" on hits/tells). Buffers are preallocated: no allocation per frame.
 */
const VERT = /* glsl */ `
attribute vec2 aPos;
attribute vec2 aUv;
attribute vec4 aTint;
attribute vec4 aFlash;
uniform vec2 uView;
varying vec2 vUv;
varying vec4 vTint;
varying vec4 vFlash;
void main() {
  vUv = aUv; vTint = aTint; vFlash = aFlash;
  gl_Position = vec4(aPos.x / uView.x * 2.0 - 1.0, 1.0 - aPos.y / uView.y * 2.0, 0.0, 1.0);
}`;
const FRAG = /* glsl */ `
precision mediump float;
uniform sampler2D uTex;
varying vec2 vUv;
varying vec4 vTint;
varying vec4 vFlash;
void main() {
  vec4 c = texture2D(uTex, vUv);
  if (c.a < 0.5) discard;
  vec3 col = mix(c.rgb * vTint.rgb, vFlash.rgb, vFlash.a);
  gl_FragColor = vec4(col, vTint.a);
}`;

export interface DrawOpts {
  flipX?: boolean;
  /** tint rgb 0..1 and alpha (alpha < 1 only for UI fades) */
  tr?: number;
  tg?: number;
  tb?: number;
  ta?: number;
  /** flash colour and amount 0..1 */
  fr?: number;
  fg?: number;
  fb?: number;
  fa?: number;
}

const NO_OPTS: DrawOpts = {};

export class SpriteBatch {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly tint: Float32Array;
  private readonly flash: Float32Array;
  private readonly aPos: THREE.BufferAttribute;
  private readonly aUv: THREE.BufferAttribute;
  private readonly aTint: THREE.BufferAttribute;
  private readonly aFlash: THREE.BufferAttribute;
  private count = 0;

  constructor(
    readonly atlas: Atlas,
    private readonly capacity: number,
    view: THREE.Vector2,
    order: number,
  ) {
    this.pos = new Float32Array(capacity * 4 * 2);
    this.uv = new Float32Array(capacity * 4 * 2);
    this.tint = new Float32Array(capacity * 4 * 4);
    this.flash = new Float32Array(capacity * 4 * 4);
    const idx = new Uint16Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 2).setUsage(THREE.DynamicDrawUsage);
    this.aUv = new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage);
    this.aTint = new THREE.BufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage);
    this.aFlash = new THREE.BufferAttribute(this.flash, 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aPos', this.aPos);
    this.geo.setAttribute('aUv', this.aUv);
    this.geo.setAttribute('aTint', this.aTint);
    this.geo.setAttribute('aFlash', this.aFlash);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    // a dummy 'position' keeps three's bounding computations quiet
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTex: { value: atlas.texture }, uView: { value: view } },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  begin(): void {
    this.count = 0;
  }

  frame(name: string): AtlasFrame {
    const f = this.atlas.frames[name];
    if (!f) throw new Error(`frame ${name} missing in atlas ${this.atlas.id}`);
    return f;
  }

  /** draw a frame with its pivot at (x, y) */
  draw(name: string, x: number, y: number, o: DrawOpts = NO_OPTS): void {
    const f = this.frame(name);
    const left = o.flipX ? x + f.pvx - f.ox - f.w : x - f.pvx + f.ox;
    const top = y - f.pvy + f.oy;
    this.quad(f, Math.round(left), Math.round(top), f.w, f.h, o);
  }

  /** draw a frame stretched to w×h with its top-left at (x, y) (bars, flashes) */
  drawRect(name: string, x: number, y: number, w: number, h: number, o: DrawOpts = NO_OPTS): void {
    this.quad(this.frame(name), Math.round(x), Math.round(y), w, h, o);
  }

  private quad(f: AtlasFrame, l: number, t: number, w: number, h: number, o: DrawOpts): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    const r = l + w,
      b = t + h;
    const p = this.pos,
      pi = i * 8;
    p[pi] = l;
    p[pi + 1] = t;
    p[pi + 2] = r;
    p[pi + 3] = t;
    p[pi + 4] = l;
    p[pi + 5] = b;
    p[pi + 6] = r;
    p[pi + 7] = b;
    // half-texel inset avoids sampling neighbours at fractional output scales
    const aw = this.atlas.width,
      ah = this.atlas.height;
    let u0 = (f.x + 0.01) / aw,
      u1 = (f.x + f.w - 0.01) / aw;
    const v0 = (f.y + 0.01) / ah,
      v1 = (f.y + f.h - 0.01) / ah;
    if (o.flipX) {
      const s = u0;
      u0 = u1;
      u1 = s;
    }
    const u = this.uv;
    u[pi] = u0;
    u[pi + 1] = v0;
    u[pi + 2] = u1;
    u[pi + 3] = v0;
    u[pi + 4] = u0;
    u[pi + 5] = v1;
    u[pi + 6] = u1;
    u[pi + 7] = v1;
    const tr = o.tr ?? 1,
      tg = o.tg ?? 1,
      tb = o.tb ?? 1,
      ta = o.ta ?? 1;
    const fr = o.fr ?? 1,
      fg = o.fg ?? 1,
      fb = o.fb ?? 1,
      fa = o.fa ?? 0;
    const ti = i * 16;
    for (let k = 0; k < 4; k++) {
      const q = ti + k * 4;
      this.tint[q] = tr;
      this.tint[q + 1] = tg;
      this.tint[q + 2] = tb;
      this.tint[q + 3] = ta;
      this.flash[q] = fr;
      this.flash[q + 1] = fg;
      this.flash[q + 2] = fb;
      this.flash[q + 3] = fa;
    }
  }

  end(): void {
    this.geo.setDrawRange(0, this.count * 6);
    const n = this.count * 4;
    this.aPos.clearUpdateRanges();
    this.aPos.addUpdateRange(0, n * 2);
    this.aPos.needsUpdate = true;
    this.aUv.clearUpdateRanges();
    this.aUv.addUpdateRange(0, n * 2);
    this.aUv.needsUpdate = true;
    this.aTint.clearUpdateRanges();
    this.aTint.addUpdateRange(0, n * 4);
    this.aTint.needsUpdate = true;
    this.aFlash.clearUpdateRanges();
    this.aFlash.addUpdateRange(0, n * 4);
    this.aFlash.needsUpdate = true;
  }
}
