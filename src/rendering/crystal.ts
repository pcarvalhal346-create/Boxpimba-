import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3, Vector4, type BufferGeometry } from 'three';
import { CAMERA_TILT, type BiomeLook } from '../config/visuals';

export const MAX_LIGHTS = 4;

/** Uniforms shared by every crystal, the floor and the background: one update per frame for all. */
export const shared = {
  uTime: { value: 0 },
  uView: { value: new Vector3(0, -Math.sin(CAMERA_TILT), Math.cos(CAMERA_TILT)) },
  uEnvHigh: { value: new Color() },
  uEnvLow: { value: new Color() },
  uKey: { value: new Color() },
  /** xyz + intensity: the balls are real light sources */
  uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4()) },
  uLightColor: { value: Array.from({ length: MAX_LIGHTS }, () => new Color()) },
};
export function applyLook(look: BiomeLook): void {
  shared.uEnvHigh.value.set(look.envHigh);
  shared.uEnvLow.value.set(look.envLow);
  shared.uKey.value.set(look.key);
}

export const GLSL_NOISE = /* glsl */ `
float hash1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash1(p),hash1(p+17.17)); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash1(i),hash1(i+vec2(1,0)),f.x),mix(hash1(i+vec2(0,1)),hash1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+11.3; a*=.5; } return s; }`;

export const CRYSTAL_VARYINGS = 'varying vec4 vEdge; varying vec3 vN; varying vec3 vLocal; varying vec3 vWorld; varying vec4 vColor; varying vec4 vState; varying vec4 vExtra;';

export const CRYSTAL_VERTEX = /* glsl */ `
attribute vec4 aEdge;
attribute vec4 iColor; // rgb, edge strength
attribute vec4 iState; // damage, frost, flash, ghost
attribute vec4 iExtra; // seed, burn, emissive, dimmed
varying vec4 vEdge; varying vec3 vN; varying vec3 vLocal; varying vec3 vWorld; varying vec4 vColor; varying vec4 vState; varying vec4 vExtra;
#ifdef GLASS
varying vec3 vAx,vAy,vAz; // axes of the solid in the world
#endif
void main(){
  vEdge=aEdge; vLocal=position; vColor=iColor; vState=iState; vExtra=iExtra;
  mat4 m=modelMatrix*instanceMatrix;
  vec4 w=m*vec4(position,1.);
  mat3 r=mat3(m);
#ifdef GLASS
  vAx=r[0]; vAy=r[1]; vAz=r[2];
#endif
  vN=r*(normal/vec3(dot(r[0],r[0]),dot(r[1],r[1]),dot(r[2],r[2])));
  vWorld=w.xyz;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export const CRYSTAL_FRAGMENT = /* glsl */ `
uniform float uTime; uniform vec3 uView,uEnvHigh,uEnvLow,uKey;
uniform vec4 uLightPos[${MAX_LIGHTS}]; uniform vec3 uLightColor[${MAX_LIGHTS}];
varying vec4 vEdge; varying vec3 vN; varying vec3 vLocal; varying vec3 vWorld; varying vec4 vColor; varying vec4 vState; varying vec4 vExtra;
${GLSL_NOISE}
vec3 studio(vec3 r){
  vec3 c=mix(uEnvLow,uEnvHigh,smoothstep(-.5,.95,r.y))*.55;
  c+=uKey*1.5*smoothstep(.86,.95,dot(r,vec3(-.42,.62,.66)));
  c+=uKey*.55*smoothstep(.93,.97,dot(r,vec3(.78,.18,.6)));
  return c;
}
float tri(float x){ return abs(fract(x)-.5)*2.; }
void main(){
  // MSAA extrapolates varyings outside the triangle: a negative distance would explode in exp()
  float d=max(0.,min(min(vEdge.x,vEdge.y),min(vEdge.z,vEdge.w)));
  float px=fwidth(d)+1e-5;
  float line=1.-smoothstep(.006,.006+px*1.4,d);
  float glow=exp(-d*26.);
  float seed=vExtra.x;
  if(vState.w>.01){ // phase bricks fade to a wireframe
    float keep=max(line,step(vState.w,hash1(floor(gl_FragCoord.xy*.5)+seed)));
    if(keep<.5) discard;
  }
  vec3 N=normalize(vN), V=uView;
  float nv=clamp(dot(N,V),0.,1.);
  float fres=.06+.94*pow(1.-nv,4.);

  // Internal cleavage planes, offset along the view ray so they appear to sit inside the stone
  vec3 q=vLocal*1.35-V*.32+N*.1;
  float s1=tri(dot(q,vec3(.9,1.6,.7))+seed), s2=tri(dot(q,vec3(-1.3,1.1,1.2))+seed*1.7), s3=tri(dot(q,vec3(1.9,-.4,.9))+seed*.6);
  float inner=pow(s1*s2,1.4)+.5*pow(s3*s1,2.4);

  vec3 base=vColor.rgb;
  float lum=dot(base,vec3(.3,.6,.1));
  // Frost creeps in from the edges
  float frostN=vnoise(vLocal.xy*9.+seed*7.);
  float frost=smoothstep(.0,.45,vState.y*1.45-frostN*.6-min(d*1.6,.45));
  base=mix(base,vec3(.24,.55,.82),frost*.88);

  float diff=.5+.5*dot(N,normalize(vec3(-.35,.55,.75)));
  vec3 col=base*(.13+.80*diff*diff*diff);
  col+=base*inner*(.26+.30*nv);
  col+=studio(reflect(-V,N))*(fres+.20+.12*frost)*mix(vec3(1.),base+.2,.5);
  col+=(base*(line*1.05+glow*.20)+line*.04)*vColor.a;

  for(int i=0;i<${MAX_LIGHTS};i++){
    vec3 L=uLightPos[i].xyz-vWorld; float r2=dot(L,L);
    float at=uLightPos[i].w/(1.+r2*1.5);
    col+=uLightColor[i]*(base*.8+.12)*at*(.25+max(dot(N,L/sqrt(r2+1e-4)),0.));
  }

  // Cracks spread as the brick loses hp
  if(vState.x>.01){
    vec2 p=vLocal.xy*vec2(4.2,5.)+seed*9.; vec2 ip=floor(p),fp=fract(p);
    float a=9.,b=9.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); float k=length(g+hash2(ip+g)-fp); if(k<a){b=a;a=k;}else if(k<b)b=k; }
    float crack=(1.-smoothstep(.0,.07,b-a))*step(vnoise(p*.55+seed),vState.x*.95);
    col=mix(col,mix(base,vec3(1.),.35)*1.7,crack);
  }
  if(vExtra.y>.01){
    float h=fbm(vLocal.xy*6.+vec2(0.,-uTime*1.3)+seed);
    col+=vec3(1.7,.42,.06)*smoothstep(.42,.72,h)*vExtra.y;
  }
  col+=base*vExtra.z;
  col=mix(col,vec3(lum*.10+.02)+line*.05,vExtra.w);
  col=mix(col,vec3(1.9),clamp(vState.z,0.,1.));
  if(vState.w>.01) col=mix(col,base*.55,vState.w*.7);
  gl_FragColor=vec4(min(col,vec3(5.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let material: ShaderMaterial | null = null;
/** One program for every solid crystal in the game */
export function crystalMaterial(): ShaderMaterial {
  return (material ??= new ShaderMaterial({ uniforms: shared, vertexShader: CRYSTAL_VERTEX, fragmentShader: CRYSTAL_FRAGMENT }));
}

const M = new Matrix4();
const Q = new Quaternion();
const P = new Vector3();
const S = new Vector3();
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const QX = new Quaternion();
const C = new Color();

/** Instanced crystals with per-instance colour and surface state. */
export class CrystalMesh extends InstancedMesh<BufferGeometry, ShaderMaterial> {
  private readonly color: InstancedBufferAttribute;
  private readonly state: InstancedBufferAttribute;
  private readonly extra: InstancedBufferAttribute;
  /** 1 = jewel-like luminous edges; lower for structural parts */
  edge = 1;

  constructor(geometry: BufferGeometry, capacity: number) {
    super(geometry, crystalMaterial(), capacity);
    const attr = (name: string, size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.instanceMatrix.setUsage(DynamicDrawUsage);
    this.color = attr('iColor', 4);
    this.state = attr('iState', 4);
    this.extra = attr('iExtra', 4);
    this.frustumCulled = false;
    this.count = 0;
  }
  place(i: number, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, spin = 0, pitch = 0): void {
    Q.setFromAxisAngle(AXIS_Z, spin);
    if (pitch) Q.multiply(QX.setFromAxisAngle(AXIS_X, pitch));
    this.setMatrixAt(i, M.compose(P.set(x, y, z), Q, S.set(sx, sy, sz)));
  }
  paint(i: number, color: number, damage = 0, frost = 0, flash = 0, ghost = 0, seed = 0, burn = 0, emissive = 0, dim = 0): void {
    C.set(color);
    this.color.setXYZW(i, C.r, C.g, C.b, this.edge);
    this.state.setXYZW(i, damage, frost, flash, ghost);
    this.extra.setXYZW(i, seed, burn, emissive, dim);
  }
  commit(count: number): void {
    this.count = count;
    this.visible = count > 0;
    if (!count) return;
    this.instanceMatrix.needsUpdate = this.color.needsUpdate = this.state.needsUpdate = this.extra.needsUpdate = true;
  }
  release(): void {
    this.removeFromParent();
    this.geometry.dispose();
    this.dispose();
  }
}
