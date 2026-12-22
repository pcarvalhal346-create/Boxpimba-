import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, Group, IcosahedronGeometry, LinearFilter, Mesh, OrthographicCamera,
  PlaneGeometry, Points, RGBAFormat, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three';
import { ARENA, GRID, cellX, cellY } from '../config/gameplay';
import { brickColor, CAMERA_TILT, LOOKS, type BiomeLook } from '../config/visuals';
import type { Brick } from '../entities/brick';
import type { LevelSpec } from '../levels/types';
import { CrystalMesh, GLSL_NOISE, MAX_LIGHTS, shared } from './crystal';
import { facetGeometry, gem, loft, regular, trianglesOf } from './facets';

const OUTPUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/** Light spilled by the bricks onto the glass floor: a tiny texture, one texel per grid cell. */
const GW = GRID.cols + 2;
const GH = GRID.rows + 2;

export class ArenaView extends Group {
  readonly table = new Group();
  private readonly spill = new Uint8Array(GW * GH * 4);
  private readonly spillTex = new DataTexture(this.spill, GW, GH, RGBAFormat);
  private readonly floor: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly rails: CrystalMesh;
  private readonly pillars: CrystalMesh;
  private readonly drift: CrystalMesh;
  private readonly sky: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly bake: WebGLRenderTarget;
  private readonly bakeMat: ShaderMaterial;
  private readonly motes: Points<BufferGeometry, ShaderMaterial>;
  private readonly c = new Color();
  private look: BiomeLook = LOOKS.nexus;
  private pillarFlash: number[] = [];

  constructor() {
    super();
    this.spillTex.magFilter = this.spillTex.minFilter = LinearFilter;

    const w = ARENA.right - ARENA.left;
    const h = ARENA.top - ARENA.bottom;
    this.floor = new Mesh(new PlaneGeometry(w, h), new ShaderMaterial({
      uniforms: { ...shared, uFloor: { value: new Color() }, uLine: { value: new Color() }, uSpill: { value: this.spillTex }, uPulse: { value: 0 }, uMirror: { value: null }, uMirrorOn: { value: 0 }, uRes: { value: new Vector2(1, 1) }, uClear: { value: 0 } },
      vertexShader: `varying vec3 vP; void main(){ vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime,uPulse,uClear; uniform vec3 uFloor,uLine; uniform sampler2D uSpill,uMirror; uniform float uMirrorOn; uniform vec2 uRes; uniform vec4 uLightPos[${MAX_LIGHTS}]; uniform vec3 uLightColor[${MAX_LIGHTS}]; varying vec3 vP;
        ${GLSL_NOISE}
        float g(float x){ float f=abs(fract(x-.5)-.5)/fwidth(x); return 1.-min(f*.8,1.); }
        void main(){
          vec2 p=vP.xy; float edge=smoothstep(0.,1.6,min(4.5-abs(p.x),7.4-p.y));
          vec3 c=uFloor*(.75+.5*smoothstep(-8.,8.,p.y));
          // Etched triangular lattice, faint, brighter near light
          vec2 t=vec2(p.x,p.y*1.1547)*.5; float l=max(g(t.y),max(g(t.x-t.y*.5),g(t.x+t.y*.5)));
          float lit=.10+.10*vnoise(p*.35+uTime*.05)+uPulse*.5*exp(-abs(p.y+5.9-(1.-uPulse)*13.)*1.2);
          vec2 uv=(vec2((p.x-(${cellX(0).toFixed(3)}))/${GRID.cellW.toFixed(3)},(${cellY(0).toFixed(3)}-p.y)/${GRID.cellH.toFixed(3)})+1.5)/vec2(${GW}.,${GH}.);
          vec4 s=texture2D(uSpill,clamp(uv,0.,1.)); c*=1.-.55*s.a; c+=s.rgb*s.rgb*.24;
          for(int i=0;i<${MAX_LIGHTS};i++){ vec2 d=p-uLightPos[i].xy; float r2=dot(d,d); float a=uLightPos[i].w; vec3 lc=uLightColor[i];
            c+=lc*a*(.17*exp(-r2*1.3)+.022*exp(-r2*.14)); lit+=a*.8*exp(-r2*.55); }
          if(uMirrorOn>.5){ // each etched tile is set at a slightly different angle, like cut glass
            vec2 cell=floor(vec2(t.x-t.y*.5,t.y)), fc=fract(vec2(t.x-t.y*.5,t.y)); float up=step(1.,fc.x+fc.y);
            vec2 tilt=(hash2(cell+up*31.7)-.5)*.010; vec2 suv=gl_FragCoord.xy/uRes+tilt;
            float rough=.6+1.7*vnoise(p*1.7+3.);
            vec3 m=textureLod(uMirror,suv,rough).rgb*.62+textureLod(uMirror,suv,rough+2.6).rgb*.5;
            c+=min(m,vec3(3.))*(.62+.25*hash1(cell+up*9.1)); }
          c+=uLine*l*lit*(.4+.6*edge);
          c+=uLine*.10*(1.-edge);
          float fall=smoothstep(-6.2,-7.6,p.y); c+=vec3(.42,.03,.07)*fall*fall*.07;
          c+=uLine*l*.16*uClear;
          gl_FragColor=vec4(c,mix(.80+.16*s.a,.34,uClear));${OUTPUT} }`,
      transparent: true, depthWrite: false,
    }));
    this.floor.renderOrder = -5;
    this.floor.position.set(0, (ARENA.top + ARENA.bottom) / 2, -0.02);

    // Rails: bevelled beams just outside the play area, in one mesh
    const beam = (x0: number, y0: number, x1: number, y1: number) => gem([(x1 - x0) / 2, (y1 - y0) / 2, 0.06, -0.3], [(x1 - x0) / 2, (y1 - y0) / 2, 0.06, 0.32], [(x1 - x0) / 2 - 0.07, (y1 - y0) / 2 - 0.07, 0.03, 0.44])
      .map((f) => f.map((p) => [p[0] + (x0 + x1) / 2, p[1] + (y0 + y1) / 2, p[2]] as const));
    const { left, right, top, bottom } = ARENA;
    const T = 0.24;
    const faces = [...beam(left - T, top, right + T, top + T)];
    const joints = [bottom, -3.6, 0.2, 4, top];
    for (let i = 0; i < joints.length - 1; i++) {
      faces.push(...beam(left - T, joints[i]! + 0.03, left, joints[i + 1]! - 0.03), ...beam(right, joints[i]! + 0.03, right + T, joints[i + 1]! - 0.03));
    }
    this.rails = new CrystalMesh(facetGeometry(faces), 1);

    this.pillars = new CrystalMesh(facetGeometry(loft([
      { pts: regular(6, 1), z: 0 }, { pts: regular(6, 1), z: 1.1 }, { pts: regular(6, 0.62, 0.3), z: 1.7 }, { pts: regular(6, 0.2, 0.6), z: 2.1 },
    ])), 4);
    this.drift = new CrystalMesh(facetGeometry(trianglesOf(new IcosahedronGeometry(1, 0), [0.55, 1.5, 0.6])), 12);
    this.rails.edge = this.drift.edge = 0.3;
    this.pillars.edge = 0.5;
    this.table.add(this.floor, this.rails, this.pillars);

    // Background painted once per biome into a texture, then only panned
    this.bake = new WebGLRenderTarget(640, 1280, { depthBuffer: false });
    this.bakeMat = new ShaderMaterial({
      uniforms: { uBiome: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
      fragmentShader: /* glsl */ `
        uniform float uBiome; varying vec2 vUv; ${GLSL_NOISE}
        float stars(vec2 p,float s,float th){ vec2 g=p*s,i=floor(g),f=fract(g)-.5; vec2 o=(hash2(i)-.5)*.7; float h=hash1(i+7.); return step(th,h)*smoothstep(.16,.0,length(f-o))*(.4+.6*hash1(i+3.)); }
        void main(){
          vec2 p=(vUv-.5)*vec2(1.,2.); vec3 c; float n=fbm(p*2.6+3.), m=fbm(p*5.+n*2.2);
          float st=stars(p,34.,.86)+.7*stars(p+3.,60.,.9);
          if(uBiome<.5){ // rift: a torn seam that splits light into its colours
            c=mix(vec3(.008,.009,.030),vec3(.026,.020,.082),smoothstep(-.9,1.,p.y+n*.5));
            float x=p.x+.18*(fbm(vec2(p.y*1.7,2.))-.5)*2.+.03*(vnoise(vec2(p.y*13.,5.))-.5); float w=.035+.05*vnoise(vec2(p.y*2.4,9.));
            for(int i=0;i<3;i++){ float k=float(i)-1.; float d=abs(x-k*.035)/w; vec3 t=i==0?vec3(.9,.18,.5):i==1?vec3(.55,.6,1.):vec3(.1,.7,.75); c+=t*(.20*exp(-d*1.5)+.055*exp(-d*.28))*(.5+m); }
            c+=vec3(.05,.045,.15)*pow(m,2.2)*.8; c+=vec3(.8,.85,1.)*st*.7;
          } else if(uBiome<1.5){ // abyss: shafts of light falling into black water
            c=mix(vec3(.003,.012,.022),vec3(.015,.10,.13),smoothstep(-1.,1.1,p.y));
            float a=atan(p.x+.25,1.7-p.y); float ray=pow(vnoise(vec2(a*13.,1.)),2.)*.8+pow(vnoise(vec2(a*31.,4.)),3.)*.5;
            c+=vec3(.12,.50,.56)*ray*smoothstep(-1.1,1.,p.y)*.55; c+=vec3(.02,.14,.17)*pow(m,1.6)*.6;
            float ridge=smoothstep(.02,-.02,p.y+1.-.36*fbm(vec2(p.x*3.,1.))-.25*abs(p.x)); c*=1.-.75*ridge; c+=vec3(.6,.9,1.)*st*.14;
          } else { // ruins: an eclipse over a dust horizon
            c=mix(vec3(.010,.007,.026),vec3(.034,.022,.078),smoothstep(-1.1,.7,p.y+n*.3)); c+=vec3(.06,.03,.10)*pow(m,2.2)*.8;
            vec2 q=p-vec2(.12,.52); float r=length(q),a=atan(q.y,q.x); float cor=pow(fbm(vec2(a*2.2,r*2.)),1.4);
            c+=vec3(1.,.70,.36)*(.24*exp(-max(r-.30,0.)*7.)*(.3+1.4*cor)+.85*exp(-abs(r-.305)*75.)); c*=mix(.06,1.,smoothstep(.29,.305,r));
            float dune=smoothstep(.015,-.015,p.y+.72-.12*sin(p.x*3.+1.)-.10*fbm(vec2(p.x*4.,8.))); c=mix(c,vec3(.012,.009,.024),dune);
            c+=vec3(1.,.8,.6)*st*.25*(1.-dune)*step(.31,r);
          }
          gl_FragColor=vec4(sqrt(max(c,0.)),1.); }`,
    });
    this.sky = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uMap: { value: this.bake.texture }, uAspect: { value: 1 }, uShift: { value: 0 } },
      depthWrite: false, depthTest: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy*2.,.999,1.); }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uTime,uAspect,uShift; varying vec2 vUv;
        void main(){ vec2 p=vUv-.5; float a=uAspect/.5; p*=a<1.?vec2(a,1.):vec2(1.,1./a); p=p*.94+vec2(uShift+sin(uTime*.05)*.012,cos(uTime*.04)*.012)+.5;
          vec3 c=texture2D(uMap,p).rgb; c*=c*.62; float v=length(vUv-.5); c*=1.-.55*v*v; gl_FragColor=vec4(c,1.);${OUTPUT} }`,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;

    const N = 90;
    const seed = new Float32Array(N * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const mg = new BufferGeometry();
    mg.setAttribute('position', new BufferAttribute(seed, 3));
    this.motes = new Points(mg, new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uColor: { value: new Color() }, uDrift: { value: 0 }, uPx: { value: 1 } },
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `uniform float uTime,uDrift,uPx; varying float vA; void main(){ vec3 s=position; float y=fract(s.y+uTime*uDrift*(.4+s.z)*.06);
        vec3 p=vec3((s.x-.5)*13.+sin(uTime*(.2+s.z*.4)+s.x*40.)*.35,(y-.5)*24.,-1.+s.z*4.); vA=(.25+.75*s.z)*smoothstep(0.,.1,y)*smoothstep(1.,.9,y)*(.6+.4*sin(uTime*2.+s.x*60.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); gl_PointSize=(1.5+s.z*3.)*uPx; }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ float a=max(0.,1.-length(gl_PointCoord-.5)*2.); gl_FragColor=vec4(uColor*a*a*vA*.55,1.);${OUTPUT} }`,
    }));
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 8;
    this.add(this.sky, this.drift, this.table, this.motes);
  }

  setBiome(gl: WebGLRenderer, look: BiomeLook): void {
    this.look = look;
    this.floor.material.uniforms.uFloor!.value.set(look.floor);
    this.floor.material.uniforms.uLine!.value.set(look.line);
    this.motes.material.uniforms.uColor!.value.set(look.ambient);
    this.motes.material.uniforms.uDrift!.value = look.ambientDrift;
    this.bakeSky(gl);
  }
  /** Also called after a lost WebGL context, since render targets don't survive it */
  bakeSky(gl: WebGLRenderer): void {
    this.bakeMat.uniforms.uBiome!.value = this.look.index;
    const scene = new Scene();
    const quad = new Mesh(new PlaneGeometry(2, 2), this.bakeMat);
    quad.frustumCulled = false;
    scene.add(quad);
    const before = gl.getRenderTarget();
    gl.setRenderTarget(this.bake);
    gl.render(scene, new OrthographicCamera());
    gl.setRenderTarget(before);
    quad.geometry.dispose();
  }
  setQuality(motes: number, px: number): void {
    this.motes.visible = motes > 0;
    this.motes.geometry.setDrawRange(0, motes);
    this.motes.material.uniforms.uPx!.value = px;
  }
  setMirror(texture: Texture | null, width: number, height: number): void {
    const u = this.floor.material.uniforms;
    u.uMirror!.value = texture;
    u.uMirrorOn!.value = texture ? 1 : 0;
    u.uRes!.value.set(width, height);
  }
  /** Clearer floor with brighter etching: gives the glass bricks something to bend */
  setClear(on: boolean): void {
    this.floor.material.uniforms.uClear!.value = on ? 1 : 0;
  }
  resize(aspect: number): void {
    this.sky.material.uniforms.uAspect!.value = aspect;
  }
  hitPillar(i: number): void {
    this.pillarFlash[i] = 1;
  }
  pulse(): void {
    this.floor.material.uniforms.uPulse!.value = 1;
  }

  update(level: LevelSpec | null, bricks: readonly Brick[], paddleX: number, dt: number, time: number): void {
    const u = this.floor.material.uniforms.uPulse!;
    u.value = Math.max(0, u.value - dt * 1.4);
    this.sky.material.uniforms.uShift!.value += (paddleX * 0.004 - this.sky.material.uniforms.uShift!.value) * Math.min(1, dt * 3);

    this.rails.place(0, 0, 0, 0);
    this.rails.paint(0, this.look.rail, 0, 0, 0, 0, 0.3);
    this.rails.commit(1);

    this.spill.fill(0);
    for (const b of bricks) {
      if (!b.alive || b.ghost) continue;
      const col = Math.round(b.x / GRID.cellW + (GRID.cols - 1) / 2);
      const k = ((b.row + 1) * GW + col + 1) * 4;
      if (k < 0 || k + 3 >= this.spill.length) continue;
      this.c.set(b.frozen > 0 ? 0x9fdcff : brickColor(this.look, b));
      this.spill[k] = Math.sqrt(this.c.r) * 255;
      this.spill[k + 1] = Math.sqrt(this.c.g) * 255;
      this.spill[k + 2] = Math.sqrt(this.c.b) * 255;
      this.spill[k + 3] = 255;
    }
    this.spillTex.needsUpdate = true;

    const pillars = level?.pillars ?? [];
    pillars.forEach((p, i) => {
      const f = (this.pillarFlash[i] = (this.pillarFlash[i] ?? 0) * (1 - Math.min(1, dt * 9)));
      this.pillars.place(i, p.x, p.y, -0.02, p.r * (1 + f * 0.08), p.r * (1 + f * 0.08), p.r, 0.3 + i);
      this.pillars.paint(i, this.look.rail, 0, 0, f * 0.7, 0, i * 0.4, 0, 0.15);
    });
    this.pillars.commit(pillars.length);

    const lift = Math.cos(CAMERA_TILT);
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1;
      const s = 0.25 + ((i * 7) % 5) * 0.1;
      this.drift.place(i, side * (5.3 + ((i * 13) % 7) * 0.55), ((i * 5.3) % 19) - 9.5 + Math.sin(time * 0.3 + i) * 0.3, -4 * lift, s, s, s, time * 0.12 * side + i, i + time * 0.1);
      this.drift.paint(i, this.look.rail, 0, 0, 0, 0, i * 0.21, 0, 0, 0.35);
    }
    this.drift.commit(12);
  }
}
