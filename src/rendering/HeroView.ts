import { AdditiveBlending, Color, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { ELEMENTS } from '../elements/elements';
import { CrystalMesh, GLSL_NOISE, shared } from './crystal';
import { GlassMesh } from './glass';
import { facetGeometry, gem, loft, type P3 } from './facets';

/** The menu's centrepiece and the game's idea in one image: white light enters a crystal and leaves as three elements. */
export class HeroView extends Group {
  private readonly prism: GlassMesh;
  private readonly chips = new CrystalMesh(facetGeometry(gem([0.5, 0.25, 0.14, -0.2], [0.5, 0.25, 0.14, 0.1], [0.1, 0.05, 0.03, 0.4])), 14);
  private readonly light: Mesh<PlaneGeometry, ShaderMaterial>;
  private t = 0;
  x = 0;
  y = 0;

  constructor() {
    super();
    const tri = (r: number): [number, number][] => {
      // Triangle with cut corners
      const pts: [number, number][] = [];
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
        for (const s of [-0.13, 0.13]) pts.push([Math.cos(a + s) * r, Math.sin(a + s) * r]);
      }
      return pts;
    };
    const flip = (f: P3[][]): P3[][] => f.map((q) => q.map((p) => [p[0], p[1], -p[2]] as const).reverse());
    const half = loft([{ pts: tri(1.55), z: 0 }, { pts: tri(1.55), z: 0.28 }, { pts: tri(0.85), z: 0.72 }, { pts: tri(0.3), z: 0.84 }]);
    this.prism = new GlassMesh([...half, ...flip(half)], 1);
    this.light = new Mesh(new PlaneGeometry(16, 9), new ShaderMaterial({
      uniforms: { uTime: shared.uTime, uGrow: { value: 0 }, uIce: { value: new Color(ELEMENTS.ice.color) }, uFire: { value: new Color(ELEMENTS.fire.color) }, uEnergy: { value: new Color(ELEMENTS.energy.color) } },
      transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: /* glsl */ `
        uniform float uTime,uGrow; uniform vec3 uIce,uFire,uEnergy; varying vec2 vP; ${GLSL_NOISE}
        vec3 ray(vec2 p,float a,vec3 c,float w){ vec2 d=vec2(cos(a),sin(a)); float x=dot(p,d),y=dot(p,vec2(-d.y,d.x)); float s=w*(.6+.10*max(x,0.));
          float dust=.72+.28*vnoise(vec2(x*2.6-uTime*.9,y*5.)); float e=exp(-y*y/(s*s))*.55+exp(-y*y/(s*s*.07))*.8; return c*e*dust*step(0.,x)*smoothstep(uGrow*9.,uGrow*9.-1.4,x)*exp(-x*.13); }
        void main(){ vec2 p=vP; vec3 c=ray(p,3.36,vec3(.9,.94,1.),.10);
          float k=smoothstep(.35,1.,uGrow); c+=(ray(p,.40,uIce,.21)+ray(p,.02,uFire,.21)+ray(p,-.36,uEnergy,.21))*k;
          c+=vec3(.5,.6,1.)*.20*exp(-dot(p,p)*.35)*uGrow;
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.chips.edge = 0.35;
    this.prism.edge = 0.8;
    this.light.position.z = -0.6;
    this.add(this.light, this.prism, this.chips);
  }
  restart(): void {
    this.t = 0;
  }
  update(dt: number, time: number, accent: number): void {
    this.t += dt;
    const g = Math.min(1, this.t / 1.3);
    this.light.material.uniforms.uGrow!.value = 1 - Math.pow(1 - g, 3);
    this.light.position.x = this.x;
    this.light.position.y = this.y;
    const s = 1.12 * (0.9 + 0.1 * (1 - Math.pow(1 - Math.min(1, this.t / 0.7), 3)));
    this.prism.place(0, this.x, this.y + Math.sin(time * 0.8) * 0.06, 0.2, s, s, s, Math.sin(time * 0.31) * 0.12, Math.sin(time * 0.43) * 0.32);
    this.prism.paint(0, 0x4459c8, 0, 0, 0, 0, 0.35, 0, 0.03);
    this.prism.commit(1);
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4 + time * 0.05 * (i % 2 ? 1 : -1);
      const r = 2.6 + (i % 5) * 0.62;
      const k = 0.28 + (i % 3) * 0.14;
      this.chips.place(i, this.x + Math.cos(a) * r, this.y + Math.sin(a) * r * 0.62, -1.4 + (i % 4) * 0.5, k, k, k, a + time * 0.2, time * 0.35 + i);
      this.chips.paint(i, i % 3 ? 0x4b568f : accent, 0, 0, 0, 0, i * 0.17);
    }
    this.chips.commit(14);
  }
}
