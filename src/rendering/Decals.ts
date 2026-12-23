import { AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { GLSL_NOISE, shared } from './crystal';

export const Decal = {
  halo: 0, portal: 1, sun: 2, warning: 3, beam: 4, net: 5, ice: 6, fire: 7, energy: 8, ring: 9, caustic: 10,
  /** Both run along x and turn by `detail`: dashes that start `progress` units along, and a beam that widens and fades */
  trace: 11, shaft: 12,
} as const;

const CAPACITY = 160;

/** Every glowing flat shape that is redrawn each frame, in a single draw call. */
export class Decals extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private n = 0;
  private readonly box = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly tint = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly kind = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly c = new Color();

  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    super(g, new ShaderMaterial({
      uniforms: { uTime: shared.uTime },
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 iBox,iTint,iKind; varying vec2 vUv; varying vec4 vTint; varying vec4 vKind; varying vec2 vSize;
        void main(){ vUv=position.xy; vTint=iTint; vKind=iKind; vSize=iBox.zw;
          vec2 q=position.xy*iBox.zw; if(iKind.x>10.5){ float c=cos(iKind.w),s=sin(iKind.w); q=vec2(q.x*c-q.y*s,q.x*s+q.y*c); }
          gl_Position=projectionMatrix*modelViewMatrix*vec4(iBox.xy+q,iKind.y,1.); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv; varying vec4 vTint; varying vec4 vKind; varying vec2 vSize;
        ${GLSL_NOISE}
        float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
        void main(){
          vec2 p=vUv; float r=length(p), k=vKind.x, a=0., ang=atan(p.y,p.x), prog=vKind.z; vec3 c=vTint.rgb;
          if(k<.5){ a=pow(max(0.,1.-r),2.6); }
          else if(k<1.5){ // portal
            float w=.72+.05*sin(ang*5.+uTime*3.); a=smoothstep(.16,.0,abs(r-w))+.35*smoothstep(w,.0,r)*(.5+.5*sin(ang*3.-uTime*4.+r*9.)); a*=step(r,1.); }
          else if(k<2.5){ // small sun: disc, corona
            float n=fbm(p/max(r,.001)*1.9+vec2(r*2.-uTime*.35,uTime*.1)); float core=.24; a=smoothstep(core+.02,core-.02,r)*1.6+smoothstep(1.,core,r)*pow(n,1.6)*1.5; a*=smoothstep(1.,.7,r); }
          else if(k<3.5){ // incoming beam: edges close in, nothing covers the play area
            float e=abs(p.x); float close=1.-prog*.75; a=smoothstep(.10,.0,abs(e-close))*.9+.10*step(e,close); a*=.55+.45*sin(uTime*22.); }
          else if(k<4.5){ float e=abs(p.x); a=exp(-e*e*5.)*1.6+smoothstep(.25,.0,e)*2.; a*=prog*(.85+.15*sin(p.y*60.-uTime*50.)); }
          else if(k<5.5){ // light net
            float y=abs(p.y); a=exp(-y*6.)*.5+smoothstep(.14,.0,y)*(.7+.3*sin(p.x*70.+uTime*3.)); a*=smoothstep(1.,.94,abs(p.x)); }
          else if(k<6.5){ // snowflake
            float s=mod(ang+.5236,1.0472)-.5236; vec2 q=r*vec2(cos(s),abs(sin(s)));
            float d=min(seg(q,vec2(0.),vec2(.9,0.)),seg(q,vec2(.52,0.),vec2(.74,.2))); a=smoothstep(.13,.05,d); }
          else if(k<7.5){ // flame
            vec2 q=p; q.x+=.16*sin(q.y*3.2+.6); float w=.62*sqrt(max(0.,1.-q.y*q.y))*(.62-.42*q.y); float d=abs(q.x)-w; a=smoothstep(.09,-.02,d)-.8*smoothstep(.05,-.05,abs(q.x)-w*.45)*step(q.y,-.05); a*=step(abs(q.y),1.); }
          else if(k<8.5){ // bolt
            float d=min(seg(p,vec2(.26,.9),vec2(-.32,-.02)),min(seg(p,vec2(-.32,.02),vec2(.32,.02)),seg(p,vec2(.32,.04),vec2(-.26,-.9)))); a=smoothstep(.17,.07,d); }
          else if(k>11.5){ float l=p.x*.5+.5, w=.10+.75*l; a=pow(max(0.,1.-abs(p.y)/w),1.5)*pow(1.-l,1.2)*(.85+.15*sin(uTime*23.+vKind.w*9.)); }
          else if(k>10.5){ float f=fract(((p.x+1.)*vSize.x+vKind.z)*2.4-uTime*1.5); a=smoothstep(1.,.3,abs(p.y))*smoothstep(0.,.12,f)*smoothstep(.62,.5,f); }
          else if(k>9.5){ // light focused by a crystal onto the floor, fanned into colours. vKind.w = direction
            vec2 u=vec2(cos(vKind.w),sin(vKind.w)); float x=dot(p,u), y=dot(p,vec2(-u.y,u.x)), l=x*.5+.5;
            float spread=.10+.42*l, wob=.05*sin(l*9.+vKind.z*7.+uTime*.8);
            vec3 q=vec3(y+wob-.16*l,y+wob,y+wob+.16*l)/spread; vec3 f=exp(-q*q*2.4)+.8*exp(-pow(abs(q)-.75,vec3(2.))*60.);
            a=smoothstep(0.,.16,l)*pow(max(0.,1.-l),1.3)*step(r,1.); c=(f*(.35+c)); }
          else { a=smoothstep(.10,.0,abs(r-.86))*step(abs(fract(ang/6.2832*vKind.w+uTime*.08)-.5),.36); }
          if(a*vTint.a<.004) discard;
          gl_FragColor=vec4(c*a*vTint.a,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    for (const [name, a] of [['iBox', this.box], ['iTint', this.tint], ['iKind', this.kind]] as const) {
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    this.frustumCulled = false;
    this.renderOrder = 5;
  }
  begin(): void {
    this.n = 0;
  }
  draw(kind: number, x: number, y: number, z: number, hw: number, hh: number, color: number, alpha: number, progress = 0, detail = 0): void {
    if (this.n >= CAPACITY || alpha <= 0) return;
    const i = this.n++;
    this.c.set(color);
    this.box.setXYZW(i, x, y, hw, hh);
    this.tint.setXYZW(i, this.c.r, this.c.g, this.c.b, alpha);
    this.kind.setXYZW(i, kind, z, progress, detail);
  }
  /** A strip from one point to another. Returns its length. */
  line(kind: number, x1: number, y1: number, x2: number, y2: number, z: number, half: number, color: number, alpha: number, progress = 0): number {
    const len = Math.hypot(x2 - x1, y2 - y1);
    this.draw(kind, (x1 + x2) / 2, (y1 + y2) / 2, z, len / 2, half, color, alpha, progress, Math.atan2(y2 - y1, x2 - x1));
    return len;
  }
  end(): void {
    this.geometry.instanceCount = this.n;
    this.visible = this.n > 0;
    this.box.needsUpdate = this.tint.needsUpdate = this.kind.needsUpdate = true;
  }
}
