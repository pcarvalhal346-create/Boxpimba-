import { Color, Group, ShaderMaterial } from 'three';
import type { BrickType } from '../entities/brick';
import { CRYSTAL_FRAGMENT, CRYSTAL_VARYINGS, shared } from '../rendering/crystal';
import { SOLIDS } from '../rendering/BricksView';
import { fractureGeometry } from '../rendering/fracture';
import { glassPieceMaterial, inFront } from '../rendering/glass';
import { GpuRing } from './bursts';

const PIECES = 7;
const CAPACITY = 20;
const LIFE = 1.25;
const tint = new Color();

const VERTEX = /* glsl */ `
    attribute vec4 aEdge,aPiece,iPos,iPush,iTint; uniform float uTime; ${CRYSTAL_VARYINGS}
    mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.x*a.z-a.y*s, o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s, o*a.x*a.z+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
    void main(){ // aPiece: centre,random  iPos: xy,start,life  iPush: direction,power,seed  iTint: rgb,frost
      float t=uTime-iPos.z, k=t/iPos.w, r=aPiece.w, r2=fract(r*7.13+iPush.w), r3=fract(r*3.71+iPush.w*1.9);
      vEdge=aEdge; vLocal=position; vColor=vec4(iTint.rgb,1.); vN=vec3(0.,0.,1.); vWorld=vec3(0.);
      vState=vec4(0.,iTint.a,.9*(1.-smoothstep(0.,.10,t)),0.); vExtra=vec4(iPush.w,0.,.35*(1.-smoothstep(0.,.4,k)),0.);
      if(k<0.||k>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
      // Pieces fly away from the brick's centre and along the hit; the ones nearest the impact go fastest
      vec2 away=aPiece.xy*vec2(2.6,5.)+iPush.xy*(1.2+1.6*r2);
      vec2 vel=away*iPush.z*(.65+.7*r3);
      float drag=(1.-exp(-2.3*t))/2.3;
      vec3 c=aPiece.xyz; c.xy+=vel*drag+vec2(0.,-1.5*t*t);
      // Two bounces on the glass, each lower than the last
      float up=2.2+2.6*r2, g=15., t1=(up+sqrt(up*up+2.*g*max(c.z,.05)))/g, v2=(g*t1-up)*.42, t2=2.*v2/g, v3=v2*.4, t3=2.*v3/g, u=t-t1;
      float rest=.09;
      if(t<t1) c.z=c.z+up*t-.5*g*t*t; else if(u<t2) c.z=v2*u-.5*g*u*u; else if(u<t2+t3) c.z=v3*(u-t2)-.5*g*(u-t2)*(u-t2); else c.z=0.;
      c.z=max(c.z,0.)+rest;
      vec3 axis=normalize(vec3(r-.5,r2-.5,r3-.5)+.001);
      mat3 m=rot(axis,(3.+9.*r3)*iPush.z*(1.-exp(-1.7*t))/1.7);
      float s=1.-smoothstep(.68,1.,k);
      vec4 w=modelMatrix*vec4(vec3(iPos.xy,0.)+c+m*(position-aPiece.xyz)*s,1.);
      vN=mat3(modelMatrix)*(m*normal); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
    }`;
const material = new ShaderMaterial({
  uniforms: shared,
  fragmentShader: CRYSTAL_FRAGMENT,
  vertexShader: VERTEX,
});

class Ring extends GpuRing {
  constructor(type: BrickType, seed: number) {
    super(fractureGeometry(SOLIDS[type](), PIECES, seed), material, CAPACITY, ['iPos', 'iPush', 'iTint']);
  }
  spawn(x: number, y: number, dx: number, dy: number, power: number, hex: number, frost: number): void {
    const i = this.slot(LIFE);
    tint.set(hex);
    this.attrs[0]!.setXYZW(i, x, y, shared.uTime.value, LIFE * (0.85 + Math.random() * 0.3));
    this.attrs[1]!.setXYZW(i, dx, dy, power, Math.random());
    this.attrs[2]!.setXYZW(i, tint.r, tint.g, tint.b, frost);
  }
}

/** Bricks break into the pieces of their own cut. One draw call per brick type, and only while something is falling. */
export class Shatter extends Group {
  private readonly rings = new Map<BrickType, Ring>();
  constructor() {
    super();
    (Object.keys(SOLIDS) as BrickType[]).forEach((type, i) => {
      const ring = new Ring(type, 11 + i);
      this.rings.set(type, ring);
      inFront(ring);
      this.add(ring);
    });
  }
  private glass: ShaderMaterial | null = null;
  setGlass(on: boolean): void {
    if (on) this.glass ??= glassPieceMaterial(VERTEX);
    for (const r of this.rings.values()) r.material = on ? this.glass! : material;
  }
  /** `dx, dy` is the direction of the blow, unit length or shorter */
  spawn(type: BrickType, x: number, y: number, dx: number, dy: number, power: number, hex: number, frozen: boolean): void {
    this.rings.get(type)!.spawn(x, y, dx, dy, power, hex, frozen ? 1 : 0);
  }
  flush(): void {
    for (const r of this.rings.values()) r.flush();
  }
}
