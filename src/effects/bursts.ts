import {
  AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending,
  ShaderMaterial, type BufferGeometry,
} from 'three';
import { shared } from '../rendering/crystal';

/**
 * Fire-and-forget effects animated entirely on the GPU. The CPU writes a few numbers when something is
 * spawned and never touches it again; the oldest entry is recycled when the ring is full.
 */
export abstract class GpuRing extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private next = 0;
  private dirtyFrom = Infinity;
  private dirtyTo = -1;
  private wrapped = false;
  private aliveUntil = 0;
  /** Slots written since the ring was last empty: only these are drawn */
  private used = 0;
  protected readonly attrs: InstancedBufferAttribute[] = [];

  constructor(base: BufferGeometry | null, material: ShaderMaterial, private readonly capacity: number, names: readonly string[]) {
    const g = new InstancedBufferGeometry();
    if (base) for (const n of Object.keys(base.attributes)) g.setAttribute(n, base.getAttribute(n)!);
    else {
      g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
    }
    super(g, material);
    for (const n of names) {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(n, a);
      this.attrs.push(a);
    }
    g.instanceCount = capacity;
    this.frustumCulled = false;
    this.visible = false;
  }
  protected slot(life: number): number {
    const i = this.next;
    this.next = (i + 1) % this.capacity;
    if (this.next === 0) this.wrapped = true;
    this.used = Math.max(this.used, i + 1);
    this.dirtyFrom = Math.min(this.dirtyFrom, i);
    this.dirtyTo = Math.max(this.dirtyTo, i);
    this.aliveUntil = Math.max(this.aliveUntil, shared.uTime.value + life);
    return i;
  }
  /** Uploads only what was spawned since the last frame, and skips drawing when nothing is alive. */
  flush(): void {
    this.visible = shared.uTime.value < this.aliveUntil;
    if (!this.visible) this.next = this.used = 0;
    this.geometry.instanceCount = this.used;
    if (this.dirtyTo < 0) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      if (!this.wrapped) a.addUpdateRange(this.dirtyFrom * 4, (this.dirtyTo - this.dirtyFrom + 1) * 4);
      a.needsUpdate = true;
    }
  }
  /** Ranges are only forgotten once the GPU has them, so a skipped frame never loses an effect */
  override onAfterRender = (): void => {
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
    this.wrapped = false;
  };
}
const TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const color = new Color();

export class Sparks extends GpuRing {
  constructor(capacity: number) {
    super(null, new ShaderMaterial({
      uniforms: { uTime: shared.uTime }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 iPos,iVel,iTint; uniform float uTime; varying vec2 vUv; varying vec4 vTint;
        void main(){ // iPos: xyz,start  iVel: vx,vy,gravity,life  iTint: rgb,size
          float t=uTime-iPos.w, k=t/iVel.w; vUv=position.xy; vTint=vec4(iTint.rgb,0.);
          if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          float drag=(1.-exp(-3.2*t))/3.2; vec2 v=iVel.xy*exp(-3.2*t)+vec2(0.,iVel.z*t);
          vec2 p=iPos.xy+iVel.xy*drag+vec2(0.,.5*iVel.z*t*t);
          float s=length(v); vec2 dir=s>.05?v/s:vec2(0.,1.); float size=iTint.w*(1.-k*k);
          vec2 o=dir*position.y*size*(1.+min(s*.35,3.))+vec2(dir.y,-dir.x)*position.x*size;
          vTint.a=1.-k; gl_Position=projectionMatrix*modelViewMatrix*vec4(p+o,iPos.z,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying vec4 vTint;
        void main(){ float a=max(0.,1.-length(vUv)); gl_FragColor=vec4(vTint.rgb*a*a*vTint.a*2.6,1.);${TAIL} }`,
    }), capacity, ['iPos', 'iVel', 'iTint']);
    this.renderOrder = 6;
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, gravity: number, life: number, size: number, hex: number): void {
    const i = this.slot(life);
    color.set(hex);
    this.attrs[0]!.setXYZW(i, x, y, z, shared.uTime.value);
    this.attrs[1]!.setXYZW(i, vx, vy, gravity, life);
    this.attrs[2]!.setXYZW(i, color.r, color.g, color.b, size);
  }
}

/** Tumbling crystal fragments */
export class Debris extends GpuRing {
  constructor(shape: BufferGeometry, capacity: number) {
    super(shape, new ShaderMaterial({
      uniforms: shared, blending: NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec4 iPos,iVel,iTint,iSpin; uniform float uTime; varying vec3 vN; varying vec3 vC; varying float vK;
        mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.x*a.z-a.y*s, o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s, o*a.x*a.z+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
        void main(){ // iVel: velocity,life  iSpin: axis,rate
          float t=uTime-iPos.w,k=t/iVel.w; vC=iTint.rgb; vK=k;
          if(k<0.||k>=1.){ vN=vec3(0.,0.,1.); gl_Position=vec4(2.,2.,2.,1.); return; }
          mat3 r=rot(iSpin.xyz,iSpin.w*t); vN=r*normal;
          float drag=(1.-exp(-1.4*t))/1.4; vec3 p=iPos.xyz+iVel.xyz*drag+vec3(0.,-3.2*t*t,-2.2*t*t);
          float s=iTint.w*(1.-smoothstep(.55,1.,k));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p+r*position*s,1.); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uView,uEnvHigh,uKey; varying vec3 vN; varying vec3 vC; varying float vK;
        void main(){ vec3 N=normalize(vN),R=reflect(-uView,N); float f=pow(1.-clamp(dot(N,uView),0.,1.),3.);
          vec3 c=vC*(.3+.7*max(0.,dot(N,vec3(-.35,.55,.75))))+uEnvHigh*f*.5+uKey*1.4*smoothstep(.82,.95,dot(R,vec3(-.42,.62,.66)));
          c+=vC*1.6*(1.-smoothstep(0.,.18,vK)); gl_FragColor=vec4(c,1.);${TAIL} }`,
    }), capacity, ['iPos', 'iVel', 'iTint', 'iSpin']);
  }
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, hex: number): void {
    const i = this.slot(life);
    color.set(hex);
    this.attrs[0]!.setXYZW(i, x, y, z, shared.uTime.value);
    this.attrs[1]!.setXYZW(i, vx, vy, vz, life);
    this.attrs[2]!.setXYZW(i, color.r, color.g, color.b, size);
    const a = Math.random() * 6.283;
    const c = Math.random() * 2 - 1;
    const s = Math.sqrt(1 - c * c);
    this.attrs[3]!.setXYZW(i, Math.cos(a) * s, Math.sin(a) * s, c, 4 + Math.random() * 12);
  }
}

/** Shock rings and lightning: a quad stretched between two points, or a circle when both match */
export class Waves extends GpuRing {
  constructor(capacity: number) {
    super(null, new ShaderMaterial({
      uniforms: { uTime: shared.uTime }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 iPos,iTint,iMeta; uniform float uTime; varying vec2 vUv; varying vec4 vTint; varying vec4 vMeta; varying float vLen;
        void main(){ // iPos: a.xy,b.xy  iTint: rgb,start  iMeta: kind,life,size,seed
          float k=(uTime-iTint.w)/iMeta.y; vUv=position.xy; vTint=vec4(iTint.rgb,k); vMeta=iMeta; vLen=0.;
          if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          vec2 p;
          if(iMeta.x<.5) p=iPos.xy+position.xy*iMeta.z;
          else { vec2 d=iPos.zw-iPos.xy; vLen=length(d); vec2 t=d/max(vLen,.001); p=mix(iPos.xy,iPos.zw,position.x*.5+.5)+vec2(-t.y,t.x)*position.y*iMeta.z; }
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,.42,1.); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv; varying vec4 vTint; varying vec4 vMeta; varying float vLen;
        float h(float n){ return fract(sin(n*91.7)*4371.3); }
        float jag(float x,float s){ float i=floor(x),f=fract(x); return mix(h(i+s),h(i+1.+s),f)*2.-1.; }
        void main(){ float k=vTint.a,a,core=-1.;
          if(vMeta.x<.5){ float r=length(vUv),e=1.-pow(1.-k,3.); float w=.16*(1.-k)+.015; a=smoothstep(w,0.,abs(r-e*.96))*(1.-k)*(1.-k)*1.7+max(0.,1.-r/max(e,.01))*pow(1.-k,5.)*.9; }
          else if(vMeta.x>1.5){ // ray of light: shoots out, then thins; vMeta.w = distance already travelled
            float x=(vUv.x*.5+.5)*vLen, front=k*vMeta.y*55.-vMeta.w, w=1.-k*k*.6, e=abs(vUv.y)/w;
            a=(exp(-e*e*22.)*1.5+exp(-e*3.4)*.42)*smoothstep(0.,.5,front-x)*pow(1.-k,1.2);
            a*=.86+.14*sin(x*9.-uTime*30.); core=exp(-e*e*90.)*.9; }
          else { float x=(vUv.x*.5+.5)*vLen, s=vMeta.w+floor(uTime*28.)*3.1; float pin=smoothstep(0.,.3,x)*smoothstep(0.,.3,vLen-x);
            float y=(jag(x*3.2,s)*.55+jag(x*8.,s+9.)*.22)*pin; float d=abs(vUv.y-y); a=(smoothstep(.13,.02,d)*2.4+exp(-d*5.)*.55)*(1.-k); }
          if(a<.004) discard;
          gl_FragColor=vec4(mix(vTint.rgb,vec3(1.),core<0.?vMeta.x*.35:core)*a*1.6,1.);${TAIL} }`,
    }), capacity, ['iPos', 'iTint', 'iMeta']);
    this.renderOrder = 7;
  }
  private put(x1: number, y1: number, x2: number, y2: number, kind: number, life: number, size: number, hex: number, extra = Math.random() * 50): void {
    const i = this.slot(life);
    color.set(hex);
    this.attrs[0]!.setXYZW(i, x1, y1, x2, y2);
    this.attrs[1]!.setXYZW(i, color.r, color.g, color.b, shared.uTime.value);
    this.attrs[2]!.setXYZW(i, kind, life, size, extra);
  }
  /** `delay` is how far the light had gone before this stretch, so a bent ray is drawn as one */
  ray(x1: number, y1: number, x2: number, y2: number, hex: number, delay: number): void {
    this.put(x1, y1, x2, y2, 2, 0.75, 0.3, hex, delay);
  }
  ring(x: number, y: number, radius: number, life: number, hex: number): void {
    this.put(x, y, x, y, 0, life, radius, hex);
  }
  bolt(x1: number, y1: number, x2: number, y2: number, hex: number): void {
    this.put(x1, y1, x2, y2, 1, 0.26, 0.42, hex);
  }
}
