import { Matrix4, ShaderMaterial, Vector4, type IUniform, type Object3D, type Texture } from 'three';
import { CRYSTAL_VERTEX, CrystalMesh, GLSL_NOISE, MAX_LIGHTS, crystalMaterial, shared } from './crystal';
import { facetGeometry, type P3 } from './facets';

const MAX_PLANES = 48;

/** What glass sees through itself: the frame without the crystals, and how to find a world point in it */
export const behind = {
  uBehind: { value: null as Texture | null },
  uVP: { value: new Matrix4() },
  /** Internal reflections followed; the floor's blurred mirror image makes do with one */
  uBounces: { value: 4 },
};

function normalOf(f: readonly P3[]): P3 | null {
  let x = 0;
  let y = 0;
  let z = 0;
  f.forEach((p, i) => {
    const q = f[(i + 1) % f.length]!;
    x += (p[1] - q[1]) * (p[2] + q[2]);
    y += (p[2] - q[2]) * (p[0] + q[0]);
    z += (p[0] - q[0]) * (p[1] + q[1]);
  });
  const l = Math.hypot(x, y, z);
  return l < 1e-6 ? null : [x / l, y / l, z / l];
}
const closedBelow = (faces: readonly (readonly P3[])[]): boolean => faces.some((f) => (normalOf(f)?.[2] ?? 0) < -0.1);

/**
 * Bounding planes of a solid, outward normal in xyz and distance in w. Faces that something sticks out of are
 * dropped. A solid open underneath gets a pointed back the player never sees: without one a gem can't return light.
 */
export function gemPlanes(faces: readonly (readonly P3[])[]): Vector4[] {
  const points = faces.flat();
  const out: Vector4[] = [];
  const add = (x: number, y: number, z: number, d: number): void => {
    if (out.length < MAX_PLANES && !out.some((o) => o.x * x + o.y * y + o.z * z > 0.9995 && Math.abs(o.w - d) < 0.004)) out.push(new Vector4(x, y, z, d));
  };
  const span = (k: 0 | 1 | 2): [mid: number, half: number, low: number] => {
    const v = points.map((p) => p[k]);
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    return [(lo + hi) / 2, (hi - lo) / 2, lo];
  };
  const [cx, hw] = span(0);
  const [cy, hh] = span(1);
  const base = span(2)[2];
  const size = Math.min(hw, hh) / 0.25;
  // Two tiers of facets all the way round, turned against each other, that meet in a keel
  const reach = (a: number): number => Math.abs(Math.cos(a)) * hw * 0.92 + Math.abs(Math.sin(a)) * hh * 0.92;
  const tier = (n: number, turn: number, slope: number, inset: number, z: number): void => {
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2;
      // Uneven slopes, like a hand-cut stone: no two facets show the same part of the room
      const t = slope + 0.05 * Math.sin(i * 2.4 + n);
      const sin = Math.sin(t);
      const nx = Math.cos(a) * sin;
      const ny = Math.sin(a) * sin;
      add(nx, ny, -Math.cos(t), nx * cx + ny * cy + sin * reach(a) * inset - Math.cos(t) * (base + z * size));
    }
  };
  if (!closedBelow(faces)) {
    tier(12, 0.13, 0.86, 1, 0.02);
    tier(8, 0.3, 0.6, 0.62, -0.12);
  }
  for (const f of faces) {
    const n = normalOf(f);
    if (!n) continue;
    const [x, y, z] = n;
    const d = x * f[0]![0] + y * f[0]![1] + z * f[0]![2];
    if (points.every((p) => x * p[0] + y * p[1] + z * p[2] <= d + 1e-3)) add(x, y, z, d);
  }
  return out;
}

const FRAGMENT = /* glsl */ `
uniform float uTime; uniform vec3 uView,uEnvHigh,uEnvLow,uKey;
uniform vec4 uLightPos[${MAX_LIGHTS}]; uniform vec3 uLightColor[${MAX_LIGHTS}];
uniform sampler2D uBehind; uniform mat4 uVP; uniform vec4 uPlanes[${MAX_PLANES}]; uniform int uPlaneCount,uBounces; uniform float uDense,uSilver;
#ifndef PIECE
varying vec3 vAx,vAy,vAz;
#endif
varying vec4 vEdge; varying vec3 vN; varying vec3 vLocal; varying vec3 vWorld; varying vec4 vColor; varying vec4 vState; varying vec4 vExtra;
${GLSL_NOISE}
const float IOR=1.56;
// Dispersion is about four times that of diamond: at this size the real one would not be visible
const vec3 IORS=vec3(1.48,1.56,1.66);
float lod;
/** Light arriving from direction r at point p: soft boxes overhead and the balls themselves */
vec3 room(vec3 r,vec3 p){
  // Close lights: each brick sees them from a slightly different angle, so a row never glints in unison
  r=normalize(r+vec3(p.xy*vec2(.075,.055),0.));
  vec3 c=mix(uEnvLow*.5,uEnvHigh*.42,smoothstep(-.7,.95,r.y+.3*r.z));
  c+=uKey*4.2*smoothstep(.93,.97,dot(r,normalize(vec3(-.42+.12*sin(uTime*.31),.62,.66))));
  c+=uKey*2.4*smoothstep(.965,.985,dot(r,normalize(vec3(.74,.10+.12*cos(uTime*.27),.62))));
  // Rows of tall windows: alternating bright and dark is what makes a cut stone look cut
  float az=atan(r.x,r.y)+.10*sin(uTime*.17), win=smoothstep(.45,.62,sin(az*7.))*smoothstep(-.55,.1,r.z)*smoothstep(.97,.72,r.z);
  c+=uEnvHigh*win*(.75+.65*sin(az*2.+1.));
  c*=.35+.65*smoothstep(-.35,.25,sin(az*3.+r.z*5.)+.35);
  return c;
}
vec3 balls(vec3 r,vec3 p){
  vec3 c=vec3(0.);
  for(int i=0;i<${MAX_LIGHTS};i++){ if(uLightPos[i].w<=0.) continue;
    vec3 L=uLightPos[i].xyz-p; float a=max(dot(L,r),0.), d2=max(dot(L,L)-a*a,0.);
    c+=uLightColor[i]*uLightPos[i].w*(exp(-d2*9.)*3.2+exp(-d2*1.6)*.45)/(1.+a*a*.12); }
  return c;
}
vec3 scene(vec3 r,vec3 p){
  vec3 c=balls(r,p);
  float down=smoothstep(.0,-.16,r.z);
  if(down>0.){
    vec3 q=p+r*min((p.z+1.)/max(-r.z,.16),3.2);
    vec4 s=uVP*vec4(q,1.); c+=textureLod(uBehind,clamp(s.xy*.5+.5,.002,.998),lod).rgb*1.35*down;
  }
  return down<1.?c+room(r,p)*(1.-down):c;
}
vec3 leave(vec3 D,vec3 n,vec3 p){
  vec3 c; vec3 r=refract(D,-n,IORS.r); c.r=scene(dot(r,r)<.5?reflect(D,n):r,p).r;
  r=refract(D,-n,IORS.g); c.g=scene(dot(r,r)<.5?reflect(D,n):r,p).g;
  r=refract(D,-n,IORS.b); c.b=scene(dot(r,r)<.5?reflect(D,n):r,p).b;
  return c;
}
void main(){
  float d=max(0.,min(min(vEdge.x,vEdge.y),min(vEdge.z,vEdge.w)));
  float px=fwidth(d)+1e-5;
  float line=1.-smoothstep(.004,.004+px*1.3,d);
  float seed=vExtra.x;
  if(vState.w>.01){ float keep=max(line,step(vState.w,hash1(floor(gl_FragCoord.xy*.5)+seed))); if(keep<.5) discard; }
  vec3 base=vColor.rgb, N=normalize(vN), V=uView;
  float nv=clamp(dot(N,V),0.,1.), fres=.045+.955*pow(1.-nv,5.);
  float frostN=vnoise(vLocal.xy*9.+seed*7.);
  float frost=smoothstep(.0,.45,vState.y*1.45-frostN*.6-min(d*1.6,.45));
  lod=frost*2.5;
  // A frosted surface scatters: the way in is no longer one clean direction
  vec3 rough=(vec3(vnoise(vLocal.xy*31.+seed),vnoise(vLocal.yx*37.+seed),.5)-.5)*frost*.3;

  vec3 tint=base/max(max(base.r,base.g),max(base.b,.001));
  vec3 absorb=(1.03-tint)*2.1;
  vec3 D=refract(-V,normalize(N+rough),1./IOR), light=vec3(0.);
#ifdef PIECE
  vec3 e=exp(-absorb*.45);
  light=leave(D,normalize(vec3(-D.xy*.5+N.yx*.35,-1.)),vWorld)*e*(1.-fres);
  float len=.45;
#else
  // Traced in the solid's own space, where its planes are fixed; distances along the ray are the same in both
  vec3 ax=vAx/dot(vAx,vAx), ay=vAy/dot(vAy,vAy), az=vAz/dot(vAz,vAz);
  vec3 p=vLocal, at=vWorld; float w=1.-fres, len=0.;
  for(int b=0;b<4;b++){ if(b>=uBounces) break;
    vec3 E=vec3(dot(ax,D),dot(ay,D),dot(az,D));
    float t=1e3; vec3 n=vec3(0.,0.,-1.);
    for(int i=0;i<${MAX_PLANES};i++){ if(i>=uPlaneCount) break;
      vec4 P=uPlanes[i]; float den=dot(P.xyz,E);
      if(den>1e-3){ float k=(P.w-dot(P.xyz,p))/den; if(k>1e-3&&k<t){ t=k; n=P.xyz; } } }
    if(t>900.) break;
    p+=E*t; at+=D*t; len+=t*length(E)*uDense;
    n=normalize(ax*n.x+ay*n.y+az*n.z);
    float c=dot(D,n), s2=(1.-c*c)*IOR*IOR;
    if(s2<1.){
      float F=.045+.955*pow(1.-sqrt(1.-s2),5.);
      light+=w*(1.-F)*exp(-absorb*len)*leave(D,n,at);
      w*=F;
    }
    if(w<.06) break;
    D=reflect(D,n);
  }
  light+=w*exp(-absorb*len)*room(D,vWorld)*.7;
#endif
  // Coloured stones keep some light inside; it also keeps them readable against a dark sky
  float diff=.5+.5*dot(N,normalize(vec3(-.35,.55,.75)));
#ifdef PIECE
  // Dozens can fly at once: they must not add up to a white cloud
  light=min(light,vec3(.55));
#endif
  light=light*(1.+light*1.1); // deepens the difference between lit and unlit facets
  vec3 col=light*(1.25+1.15*tint)+base*(.03+.10*diff*diff)*(1.+.7*len);
  // The top is very slightly domed, so its reflection slides across instead of filling it
  vec3 dome=normalize(N+vec3(vLocal.xy*vec2(.35,.6),0.));
  col+=room(reflect(-V,dome),vWorld)*(fres+.045);
  col+=(base*.42+.07)*line*vColor.a*(.35+.65*smoothstep(-.2,.7,N.y+N.z*.4));
  if(frost>.01){ // rime: feathered needles growing in from the rim over a stone that is still clear underneath
    vec2 f=vLocal.xy*vec2(1.,1.)+seed*3.; float n1=1.-abs(2.*vnoise(vec2(dot(f,vec2(.8,.6))*26.,dot(f,vec2(-.6,.8))*6.))-1.), n2=1.-abs(2.*vnoise(vec2(dot(f,vec2(.7,-.7))*24.,dot(f,vec2(.7,.7))*7.))-1.);
    float rime=pow(max(n1,n2),5.)*.8+exp(-d*13.)*.9+.16;
    col=mix(col,light*.8+vec3(.10,.28,.46)*(.5+diff),frost*.75)+vec3(.55,.80,1.)*rime*(.25+.75*diff)*frost*.85; }

#ifdef PIECE
  const float NEAR=.25;
#else
  const float NEAR=.55;
#endif
  for(int i=0;i<${MAX_LIGHTS};i++){
    vec3 L=uLightPos[i].xyz-vWorld; float r2=dot(L,L);
    col+=uLightColor[i]*(base*.9+.05)*uLightPos[i].w/(1.+r2*1.9)*NEAR;
  }
  if(uSilver>.5){ // a mirror: nothing passes, everything comes back
    vec3 R=reflect(-V,normalize(N+vec3(vLocal.xy*vec2(.9,1.5),0.)));
    vec3 m=vec3(.025,.03,.055)+room(R,vWorld)*.8+balls(R,vWorld)*.8;
    m+=vec3(.75,.82,1.)*smoothstep(.07,.03,abs(fract(vLocal.x*.7+vLocal.y*.5-uTime*.12)-.5)); // slow sheen
    col=mix(m,col,frost*.8)+(base*.8)*line; }
  if(vState.x>.01){
    vec2 cp=vLocal.xy*vec2(4.2,5.)+seed*9.; vec2 ip=floor(cp),fp=fract(cp); float a=9.,b=9.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); float k=length(g+hash2(ip+g)-fp); if(k<a){b=a;a=k;}else if(k<b)b=k; }
    float crack=(1.-smoothstep(.0,.06,b-a))*step(vnoise(cp*.55+seed),vState.x*.95);
    col=mix(col,mix(base,vec3(1.),.5)*1.5+light,crack*.8);
  }
  if(vExtra.y>.01){ float h=fbm(vLocal.xy*6.+vec2(0.,-uTime*1.3)+seed); col+=vec3(1.7,.42,.06)*smoothstep(.42,.72,h)*vExtra.y; }
  col+=base*vExtra.z;
  col=mix(col,vec3(dot(base,vec3(.3,.6,.1))*.10+.02)+line*.05,vExtra.w);
  col=mix(col,vec3(1.9),clamp(vState.z,0.,1.));
  if(vState.w>.01) col=mix(col,base*.55,vState.w*.7);
  gl_FragColor=vec4(min(col,vec3(5.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** All solids share one program; only the list of planes differs */
function glassMaterial(faces: readonly (readonly P3[])[], silver: boolean): ShaderMaterial {
  const planes = gemPlanes(faces);
  const count = planes.length;
  while (planes.length < MAX_PLANES) planes.push(new Vector4(0, 0, 1, 99));
  const extent = (k: 0 | 1): number => { const v = faces.flat().map((p) => p[k]); return Math.max(...v) - Math.min(...v); };
  const uniforms: Record<string, IUniform> = {
    ...shared, ...behind, uPlanes: { value: planes }, uPlaneCount: { value: count },
    // Colour depth relative to a brick, so that a boss is not black and a spire not colourless
    uSilver: { value: silver ? 1 : 0 },
    uDense: { value: 0.5 / Math.min(extent(0), extent(1)) },
  };
  return new ShaderMaterial({ uniforms, vertexShader: `#define GLASS\n${CRYSTAL_VERTEX}`, fragmentShader: FRAGMENT });
}
/** Broken pieces have no fixed shape to trace, so they bend light once */
export const glassPieceMaterial = (vertexShader: string): ShaderMaterial =>
  new ShaderMaterial({ uniforms: { ...shared, ...behind, uPlanes: { value: [new Vector4()] }, uPlaneCount: { value: 0 }, uDense: { value: 1 }, uSilver: { value: 0 } }, vertexShader, fragmentShader: `#define PIECE\n${FRAGMENT}` });

/** Camera layer of whatever glass must not see through itself: the glass, and what floats in front of it */
export const FRONT_LAYER = 1;
export const inFront = (...objects: Object3D[]): void => { for (const o of objects) o.layers.set(FRONT_LAYER); };

const live = new Set<GlassMesh>();
let enabled = false;
/** Switches every glass mesh between traced glass and the plain crystal */
export function useGlass(on: boolean): void {
  enabled = on;
  for (const m of live) m.refresh();
}

/** Crystal that becomes real glass when the device can afford it. `inside` replaces the solid light travels in; `silver` makes a mirror of it. */
export class GlassMesh extends CrystalMesh {
  private pane: ShaderMaterial | null = null;
  constructor(faces: readonly (readonly P3[])[], capacity: number, private readonly inside = faces, private readonly silver = false) {
    super(facetGeometry(faces), capacity);
    inFront(this);
    live.add(this);
    this.refresh();
  }
  refresh(): void {
    this.material = enabled ? (this.pane ??= glassMaterial(this.inside, this.silver)) : crystalMaterial();
  }
  override release(): void {
    live.delete(this);
    this.pane?.dispose();
    super.release();
  }
}
