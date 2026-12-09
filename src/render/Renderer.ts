import * as THREE from 'three';

/** Arena virtual resolution (CLAUDE.md Adenda 1): height 180, width 320..400 depending on aspect. */
export const ARENA_H = 180;
export const ARENA_W_MIN = 320;
export const ARENA_W_MAX = 400;

const UPSCALE_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
// sharp-bilinear: nearest inside each texel, a one-output-pixel linear seam at texel edges.
const UPSCALE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uScale;
varying vec2 vUv;
void main() {
  vec2 texel = vUv * uSize;
  vec2 tf = floor(texel);
  vec2 s = fract(texel);
  vec2 rr = vec2(0.5 - 0.5 / uScale);
  vec2 cd = s - 0.5;
  vec2 f = (cd - clamp(cd, -rr, rr)) * uScale + 0.5;
  gl_FragColor = texture2D(uTex, (tf + f) / uSize);
}`;

export interface ArenaLayout {
  /** arena width in virtual pixels */
  w: number;
  /** CSS pixel scale of one arena pixel */
  scale: number;
  cssW: number;
  cssH: number;
  left: number;
  top: number;
}

export function computeLayout(viewW: number, viewH: number): ArenaLayout {
  const aspect = viewW / Math.max(1, viewH);
  const w = Math.max(ARENA_W_MIN, Math.min(ARENA_W_MAX, Math.round(ARENA_H * aspect)));
  // integer scale when it fills >= 92% of the available space (tablets), otherwise fractional + sharp-bilinear
  const fit = Math.min(viewW / w, viewH / ARENA_H);
  const intScale = Math.floor(fit);
  const scale = intScale >= 1 && intScale / fit >= 0.92 ? intScale : fit;
  const cssW = w * scale,
    cssH = ARENA_H * scale;
  // top-aligned: spare height (tablets) goes below the arena, where the thumb controls live
  return { w, scale, cssW, cssH, left: Math.round((viewW - cssW) / 2), top: 0 };
}

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** shared uniform: arena size in pixels */
  readonly view = new THREE.Vector2(ARENA_W_MAX, ARENA_H);
  private target: THREE.WebGLRenderTarget;
  private readonly upScene = new THREE.Scene();
  private readonly upMat: THREE.ShaderMaterial;
  layout: ArenaLayout = computeLayout(800, 360);
  maxDpr = 2;
  contextLost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'default' });
    this.gl.autoClear = true;
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.gl.setClearColor(0x0c0810, 1);
    this.target = this.makeTarget(ARENA_W_MAX);
    this.upMat = new THREE.ShaderMaterial({
      vertexShader: UPSCALE_VERT,
      fragmentShader: UPSCALE_FRAG,
      uniforms: {
        uTex: { value: this.target.texture },
        uSize: { value: new THREE.Vector2(ARENA_W_MAX, ARENA_H) },
        uScale: { value: 1 },
      },
      depthTest: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.upMat);
    quad.frustumCulled = false;
    this.upScene.add(quad);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
    });
  }

  private makeTarget(w: number): THREE.WebGLRenderTarget {
    const t = new THREE.WebGLRenderTarget(w, ARENA_H, {
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
    });
    return t;
  }

  resize(viewW: number, viewH: number): ArenaLayout {
    const l = computeLayout(viewW, viewH);
    this.layout = l;
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(Math.round(l.cssW), Math.round(l.cssH), false);
    const c = this.canvas.style;
    c.width = `${l.cssW}px`;
    c.height = `${l.cssH}px`;
    c.left = `${l.left}px`;
    c.top = `${l.top}px`;
    if (this.target.width !== l.w) {
      this.target.dispose();
      this.target = this.makeTarget(l.w);
      this.upMat.uniforms.uTex!.value = this.target.texture;
    }
    this.view.set(l.w, ARENA_H);
    (this.upMat.uniforms.uSize!.value as THREE.Vector2).set(l.w, ARENA_H);
    this.upMat.uniforms.uScale!.value = l.scale * dpr;
    return l;
  }

  render(): void {
    if (this.contextLost) return;
    this.gl.setRenderTarget(this.target);
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(null);
    this.gl.render(this.upScene, this.camera);
  }
}
