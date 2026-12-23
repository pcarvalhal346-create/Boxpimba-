import * as THREE from 'three';
import { SUN } from './Sky';
import { rawHeight } from './layout';

/** the water breathes in and out over the sand */
export const swash = (t: number): number => 0.02 + 0.085 * Math.sin(t * 0.55) + 0.035 * Math.sin(t * 0.83 + 1.3);

export class Ocean {
  readonly mesh: THREE.Mesh;
  private readonly u = { uTime: { value: 0 }, uLevel: { value: 0 }, uSun: { value: SUN } };

  constructor() {
    const xs: number[] = [], zs: number[] = [];
    for (let x = 0, s = 2.4; x < 760; x += s, s *= x > 115 ? 1.28 : 1) xs.push(x);
    const ax = [...xs.slice(1).reverse().map((v) => -v), ...xs];
    for (let z = 30, s = 1.9; z > -780; z -= s, s *= z < -85 ? 1.22 : 1) zs.push(z);
    const pos: number[] = [], bed: number[] = [], idx: number[] = [];
    for (const z of zs) for (const x of ax) {
      pos.push(x, 0, z);
      bed.push(-rawHeight(x, z));
    }
    const W = ax.length;
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
        // skip water that would sit well under dry land
        if (Math.max(bed[a]!, bed[b]!, bed[c]!, bed[d]!) < -0.6) continue;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aBed', new THREE.Float32BufferAttribute(bed, 1));
    g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.u },
      vertexShader: `
        attribute float aBed; uniform float uTime, uLevel; varying float vDepth; varying vec3 vW;
        #include <fog_pars_vertex>
        void main(){
          vec3 p = position; float k = smoothstep(.1, 4., aBed); float t = uTime;
          p.y = uLevel + k*(.16*sin(p.x*.11 + t*.7) + .2*sin(p.z*.16 + t*.95 + p.x*.03) + .09*sin(p.x*.41 - p.z*.33 + t*1.4) + .05*sin(p.z*.9 + p.x*.6 + t*1.9));
          vDepth = aBed + p.y; vW = p;
          vec4 mvPosition = modelViewMatrix * vec4(p,1.); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uSun; varying float vDepth; varying vec3 vW;
        #include <common>
        #include <fog_pars_fragment>
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.98,78.23)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          if (vDepth < -.02) discard;
          vec3 nrm = normalize(cross(dFdx(vW), dFdy(vW))); if (nrm.y < 0.) nrm = -nrm;
          vec3 v = normalize(cameraPosition - vW);
          vec3 c = mix(vec3(.45,.72,.66), vec3(.14,.45,.50), smoothstep(.1,2.2,vDepth));
          c = mix(c, vec3(.055,.24,.35), smoothstep(1.6,6.5,vDepth));
          float fres = pow(1. - max(dot(nrm,v),0.), 4.);
          c = mix(c, vec3(.88,.70,.52), fres*.62);
          vec2 q = vW.xz*vec2(.9,1.5); vec3 rn = normalize(nrm + .34*vec3(n(q+uTime*.7)-.5, 0., n(q*1.3-uTime*.6)-.5));
          float sp = max(dot(reflect(-uSun, rn), v), 0.);
          c += vec3(1.,.72,.42) * (pow(sp, 90.)*1.1 + pow(sp, 9.)*.12);
          // breakers rolling in, and the lace at the very edge
          float wob = n(vW.xz*.22)*1.4 + n(vW.xz*.9 + uTime*.15)*.5;
          float roll = sin(vDepth*4.6 + uTime*.85 + wob*2.2);
          float foam = smoothstep(.80,.97,roll) * smoothstep(1.75,.35,vDepth) * smoothstep(.25,.6,n(vW.xz*1.5+uTime*.25)+.15);
          foam = max(foam, smoothstep(.15,.02, vDepth - .07*n(vW.xz*2.+uTime*.3)));
          foam = max(foam, smoothstep(.965,1.,sin(vW.z*.16+uTime*.95+vW.x*.03)*n(vW.xz*.12+9.)*1.25) * .5 * smoothstep(2.,4.,vDepth));
          c = mix(c, vec3(1.,.965,.90), foam*.92);
          float a = max(smoothstep(-.02,1.3,vDepth)*.55 + .4, foam) * smoothstep(-.02,.05,vDepth);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    // uniforms must stay shared by reference
    Object.assign(mat.uniforms, this.u);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
  }
  update(t: number): void {
    this.u.uTime.value = t;
    this.u.uLevel.value = swash(t);
  }
}
