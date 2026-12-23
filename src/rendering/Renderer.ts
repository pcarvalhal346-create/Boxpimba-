import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, type Pass } from 'postprocessing';
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NeutralToneMapping, NoToneMapping, OrthographicCamera, Uniform, Vector2, Vector4, WebGLRenderTarget, WebGLRenderer, type Object3D, type Scene } from 'three';
import { ARENA } from '../config/gameplay';
import { FRONT_LAYER, behind } from './glass';
import { CAMERA_TILT, REFLECTION_DEPTH, type QualityLevel } from '../config/visuals';
import { clamp } from '../utils/math';

const SHOCKS = 3;

/** Screen-space ripples from explosions. Three slots; the oldest is reused. */
class RippleEffect extends Effect {
  private slot = 0;
  constructor() {
    super('Ripple', /* glsl */ `
      uniform vec4 uShock[${SHOCKS}]; uniform vec2 uRatio;
      void mainUv(inout vec2 uv){
        for(int i=0;i<${SHOCKS};i++){ vec4 s=uShock[i]; if(s.w<=0.||s.z>=1.) continue;
          vec2 d=(uv-s.xy)*uRatio; float r=length(d), front=s.w*s.z, w=.035;
          float k=(1.-smoothstep(0.,w,abs(r-front)))*(1.-s.z); uv-=(d/max(r,.0001))*k*.011/uRatio; }
      }`, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([
        ['uShock', new Uniform(Array.from({ length: SHOCKS }, () => new Vector4(0, 0, 1, 0)))],
        ['uRatio', new Uniform(new Vector2(1, 1))],
      ]),
    });
  }
  private get shocks(): Vector4[] {
    return this.uniforms.get('uShock')!.value as Vector4[];
  }
  fire(u: number, v: number, radius: number): void {
    this.shocks[this.slot]!.set(u, v, 0, radius);
    this.slot = (this.slot + 1) % SHOCKS;
  }
  advance(dt: number, aspect: number): void {
    (this.uniforms.get('uRatio')!.value as Vector2).set(aspect, 1);
    for (const s of this.shocks) if (s.z < 1) s.z = Math.min(1, s.z + dt / 0.5);
  }
}

export interface Insets { top: number; bottom: number }

/** Owns the WebGL context, the fixed camera, screen mapping and post-processing. */
export class Renderer {
  readonly gl: WebGLRenderer;
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  unitsPerPixel = 0.02;
  /** Blurred mirror image of the scene, sampled by the glass floor. Null in low quality. */
  mirror: WebGLRenderTarget | null = null;
  /** The frame without its crystals, for them to bend. Exists only while glass is on. */
  private back: WebGLRenderTarget | null = null;
  private bounces = 0;
  private composer: EffectComposer | null = null;
  private ripple: RippleEffect | null = null;
  private quality: QualityLevel | null = null;
  private width = 1;
  private height = 1;
  private focus = { x: 0, y: 0, amount: 0 };
  private base = { l: -1, r: 1, t: 1, b: -1 };

  constructor(canvas: HTMLCanvasElement, private readonly scene: Scene) {
    this.gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
    this.gl.setClearColor(0x05040d);
    this.gl.info.autoReset = false;
    this.camera.position.set(0, -Math.sin(CAMERA_TILT) * 40, Math.cos(CAMERA_TILT) * 40);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(0, 0, 0);
    this.camera.layers.enable(FRONT_LAYER);
  }

  setQuality(q: QualityLevel): void {
    if (this.quality?.id === q.id) return;
    this.quality = q;
    this.composer?.dispose();
    this.composer = null;
    this.ripple = null;
    this.mirror?.dispose();
    this.mirror = q.reflection
      ? new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })
      : null;
    if (q.post) {
      this.gl.toneMapping = NoToneMapping;
      const composer = new EffectComposer(this.gl, { frameBufferType: HalfFloatType, multisampling: q.msaa, stencilBuffer: false });
      composer.addPass(new RenderPass(this.scene, this.camera));
      // Selective by energy: only surfaces brighter than white bloom, so plain facets stay crisp
      const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.92, luminanceSmoothing: 0.25, intensity: 0.75, radius: 0.62, levels: 5 });
      const effects: Effect[] = [bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL })];
      if (q.distortion) effects.unshift((this.ripple = new RippleEffect()));
      composer.addPass(new EffectPass(this.camera, ...effects) as Pass);
      this.composer = composer;
    } else {
      this.gl.toneMapping = NeutralToneMapping;
      this.gl.setRenderTarget(null);
    }
    this.applySize();
  }

  /** Glass needs linear HDR input, so it is only possible with post-processing. Returns whether it is on. */
  setGlass(bounces: number): boolean {
    const ok = bounces > 0 && this.composer !== null;
    this.bounces = bounces;
    if (ok && !this.back) {
      this.back = new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
      this.applySize();
    } else if (!ok) {
      this.back?.dispose();
      this.back = null;
    }
    behind.uBehind.value = this.back?.texture ?? null;
    return ok;
  }

  /** Compiles every shader now, for the target they will really draw to, so the first explosion doesn't stutter */
  warmUp(): void {
    this.gl.setRenderTarget(this.composer?.inputBuffer ?? null);
    this.gl.compile(this.scene, this.camera);
    this.gl.setRenderTarget(null);
  }

  /** Fits the arena between the HUD and the bottom edge, leaving spare height under the paddle for the finger. */
  resize(width: number, height: number, insets: Insets): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const cos = Math.cos(CAMERA_TILT);
    const sin = Math.sin(CAMERA_TILT);
    const top = (ARENA.top + 0.24) * cos + 0.44 * sin;
    const bottom = ARENA.bottom * cos;
    const free = Math.max(120, this.height - insets.top - insets.bottom);
    const upp = Math.max((ARENA.right - ARENA.left + 0.8) / this.width, (top - bottom) / free);
    this.unitsPerPixel = upp;
    const spare = free * upp - (top - bottom);
    const t = top + (insets.top * upp) + spare * 0.22;
    const halfW = (this.width * upp) / 2;
    this.base = { l: -halfW, r: halfW, t, b: t - this.height * upp };
    this.setShake(0, 0);
    this.applySize();
  }
  private applySize(): void {
    if (!this.quality) return;
    this.gl.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, this.quality.dpr));
    if (this.composer) this.composer.setSize(this.width, this.height, false);
    this.gl.setSize(this.width, this.height, false);
    const k = this.gl.getPixelRatio() * this.quality.reflection;
    const h = this.gl.getPixelRatio() * 0.6;
    this.back?.setSize(Math.max(4, Math.round(this.width * h)), Math.max(4, Math.round(this.height * h)));
    this.mirror?.setSize(Math.max(4, Math.round(this.width * k)), Math.max(4, Math.round(this.height * k)));
  }
  get pixelRatio(): number {
    return this.gl.getPixelRatio();
  }
  get aspect(): number {
    return this.width / this.height;
  }

  /** Moves the camera in on an arena point. `amount` 0 = the whole arena. Input mapping is not affected. */
  setFocus(x: number, y: number, amount: number): void {
    this.focus = { x, y: y * Math.cos(CAMERA_TILT), amount };
  }
  setShake(x: number, y: number): void {
    const c = this.camera;
    const { l, r, t, b } = this.base;
    const f = this.focus;
    const s = 1 / (1 + 0.75 * f.amount);
    const hw = ((r - l) / 2) * s;
    const hh = ((t - b) / 2) * s;
    const mx = (l + r) / 2;
    const my = (t + b) / 2;
    // The close-up never shows anything outside the normal frame
    const cx = clamp(mx + (f.x - mx) * f.amount, l + hw, r - hw);
    const cy = clamp(my + (f.y - my) * f.amount, b + hh, t - hh);
    c.left = cx - hw + x;
    c.right = cx + hw + x;
    c.top = cy + hh + y;
    c.bottom = cy - hh + y;
    c.updateProjectionMatrix();
  }
  /** Client x in CSS pixels -> arena x */
  toArenaX(clientX: number): number {
    return this.base.l + clientX * this.unitsPerPixel;
  }
  /** Client y -> height on the plane z = 0 */
  toArenaY(clientY: number): number {
    return (this.base.t - clientY * this.unitsPerPixel) / Math.cos(CAMERA_TILT);
  }
  /** Arena point -> CSS pixels */
  toScreen(x: number, y: number, z = 0): { x: number; y: number } {
    const sy = y * Math.cos(CAMERA_TILT) + z * Math.sin(CAMERA_TILT);
    return { x: (x - this.base.l) / this.unitsPerPixel, y: (this.base.t - sy) / this.unitsPerPixel };
  }
  ripples(x: number, y: number, radius: number): void {
    if (!this.ripple) return;
    const c = this.camera;
    const h = c.top - c.bottom;
    this.ripple.fire((x - c.left) / (c.right - c.left), (y * Math.cos(CAMERA_TILT) - c.bottom) / h, (radius / h) * 1.5);
  }

  /** Draws `subject` flipped under the floor. `hidden` is left out: background, floor and glows that would double up. */
  private renderMirror(target: WebGLRenderTarget, subject: Object3D, hidden: readonly Object3D[]): void {
    const were = hidden.map((o) => o.visible);
    for (const o of hidden) o.visible = false;
    subject.scale.z = -REFLECTION_DEPTH;
    this.gl.setClearColor(0x000000);
    this.gl.setRenderTarget(target);
    this.gl.clear(); // the composer turns autoClear off
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(null);
    this.gl.setClearColor(0x05040d);
    subject.scale.z = 1;
    hidden.forEach((o, i) => { o.visible = were[i]!; });
  }

  private renderBack(target: WebGLRenderTarget): void {
    behind.uVP.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.camera.layers.disable(FRONT_LAYER);
    this.gl.setRenderTarget(target);
    this.gl.clear();
    this.gl.render(this.scene, this.camera);
    this.gl.setRenderTarget(null);
    this.camera.layers.enable(FRONT_LAYER);
  }

  render(dt: number, reflect?: { subject: Object3D; hidden: readonly Object3D[] } | null): void {
    this.gl.info.reset();
    if (this.mirror && reflect) {
      behind.uBounces.value = 1;
      this.renderMirror(this.mirror, reflect.subject, reflect.hidden);
    }
    behind.uBounces.value = this.bounces;
    if (this.back) this.renderBack(this.back);
    if (this.composer) {
      this.ripple?.advance(dt, this.aspect);
      this.composer.render(dt);
    } else this.gl.render(this.scene, this.camera);
  }
}
