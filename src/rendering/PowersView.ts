import {
  BufferAttribute, CanvasTexture, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, ShaderMaterial,
} from 'three';
import { ARENA } from '../config/gameplay';
import { POWER_ICONS } from '../config/icons';
import { POWER, POWERS, POWER_IDS, type PowerId } from '../config/powers';
import type { World } from '../gameplay/World';
import { CrystalMesh } from './crystal';
import { Decal, type Decals } from './Decals';
import { facetGeometry, loft } from './facets';

const GRID = 4;
const CELL = 128;
const MAX = 40;
/** Symbols float above what they label: this undoes the shift the tilted camera gives them */
const LIFT = 0.13;

/** Flat symbols drawn from the same paths as the interface icons, all in one draw call. */
class Glyphs extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private n = 0;
  private readonly box = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private readonly look = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private readonly tint = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  private readonly c = new Color();

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = GRID * CELL;
    const g = canvas.getContext('2d')!;
    g.lineJoin = g.lineCap = 'round';
    POWER_IDS.forEach((id, i) => {
      const d = POWER_ICONS[id];
      const stroked = d.startsWith('~');
      const path = new Path2D(stroked ? d.slice(1) : d);
      g.setTransform(CELL / 32, 0, 0, CELL / 32, (i % GRID) * CELL + CELL / 8, Math.floor(i / GRID) * CELL + CELL / 8);
      // Red channel: the symbol. Alpha: symbol plus a dark rim, so it reads on any brick
      g.strokeStyle = g.fillStyle = '#000';
      g.lineWidth = stroked ? 7 : 5;
      g.stroke(path);
      g.strokeStyle = g.fillStyle = '#fff';
      g.lineWidth = 2.6;
      if (stroked) g.stroke(path);
      else g.fill(path);
    });
    const map = new CanvasTexture(canvas);
    map.minFilter = LinearFilter;
    map.generateMipmaps = false;
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    super(geo, new ShaderMaterial({
      uniforms: { uMap: { value: map } }, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: /* glsl */ `
        attribute vec4 iBox,iLook; attribute vec3 iTint; varying vec2 vUv; varying vec4 vC;
        void main(){ vec2 c=vec2(mod(iLook.x,${GRID}.),floor(iLook.x/${GRID}.));
          vUv=(c+vec2(position.x,-position.y)*.5+.5)/${GRID}.; vUv.y=1.-vUv.y; vC=vec4(iTint,iLook.y);
          float s=sin(iLook.z),k=cos(iLook.z); vec2 p=mat2(k,s,-s,k)*position.xy*iBox.w;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(iBox.xy+p,iBox.z,1.); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec2 vUv; varying vec4 vC;
        void main(){ vec4 t=texture2D(uMap,vUv); if(t.a<.02) discard; float on=t.r/max(t.a,.01);
          gl_FragColor=vec4(mix(vec3(.01,.008,.03),vC.rgb,on),t.a*vC.a*mix(.8,1.,on));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    geo.setAttribute('iBox', this.box);
    geo.setAttribute('iLook', this.look);
    geo.setAttribute('iTint', this.tint);
    this.frustumCulled = false;
    this.renderOrder = 6;
  }
  begin(): void {
    this.n = 0;
  }
  draw(id: PowerId, x: number, y: number, z: number, size: number, color: number, alpha = 1, spin = 0): void {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.c.set(color);
    this.box.setXYZW(i, x, y, z, size);
    this.look.setXYZW(i, POWER_IDS.indexOf(id), alpha, spin, 0);
    this.tint.setXYZ(i, this.c.r, this.c.g, this.c.b);
  }
  end(): void {
    this.geometry.instanceCount = this.n;
    this.visible = this.n > 0;
    this.box.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
  }
}

const hex = (w: number, h: number, c: number): [number, number][] => [[w, 0], [w - c, h], [-w + c, h], [-w, 0], [-w + c, -h], [w - c, -h]];

/** Capsules, the marks on the bricks that carry them, and what the powers look like while they run. */
export class PowersView extends Group {
  readonly glyphs = new Glyphs();
  /** Long hexagonal bar: nothing else in the arena has this outline */
  private readonly shells = new CrystalMesh(facetGeometry(loft([
    { pts: hex(0.5, 0.25, 0.2), z: -0.16 }, { pts: hex(0.5, 0.25, 0.2), z: 0.06 }, { pts: hex(0.38, 0.15, 0.13), z: 0.2 },
  ])), 16);
  private readonly rockets = new CrystalMesh(facetGeometry(loft([
    { pts: [[0.09, -0.24], [0.09, 0.06], [0, 0.3], [-0.09, 0.06], [-0.09, -0.24]], z: 0 },
    { pts: [[0.05, -0.2], [0.05, 0.04], [0, 0.2], [-0.05, 0.04], [-0.05, -0.2]], z: 0.12 },
  ])), 8);
  private readonly voids = new CrystalMesh(facetGeometry(loft([{ pts: hex(1, 0.87, 0.5), z: 0 }, { pts: hex(0.7, 0.6, 0.35), z: 0.3 }])), 1);

  constructor() {
    super();
    this.voids.edge = 0.5;
    this.add(this.shells, this.rockets, this.voids);
  }

  update(w: World | null, d: Decals, t: number, onExhaust: (x: number, y: number) => void): void {
    const g = this.glyphs;
    g.begin();
    let shells = 0;
    let rockets = 0;
    let voids = 0;
    if (w) {
      for (const b of w.bricks) {
        if (!b.alive || !b.capsule) continue;
        const def = POWERS[b.capsule];
        const beat = 0.5 + 0.5 * Math.sin(t * 3.2 + b.x);
        d.draw(Decal.halo, b.x, b.y, 0.5, 0.62, 0.42, def.color, 0.45 + 0.3 * beat);
        g.draw(b.capsule, b.x, b.y - LIFT, 0.5, 0.29 + 0.015 * beat, b.capsule === 'unstable' ? 0xffb0bb : 0xffffff, b.ghost ? 0.4 : 1);
      }
      for (const c of w.powers.capsules) {
        if (shells >= 16) break;
        const def = POWERS[c.id];
        const bad = c.id === 'unstable';
        const x = c.x + (bad ? Math.sin(t * 34) * 0.025 : 0);
        const tilt = Math.sin(t * 2.4 + c.x * 3) * 0.16;
        this.shells.place(shells, x, c.y, 0.35, 1, 1, 1, tilt);
        this.shells.paint(shells++, def.color, 0, 0, bad ? 0.25 + 0.25 * Math.sin(t * 18) : 0, 0, 0.4, 0, 0.7);
        d.draw(Decal.halo, x, c.y, 0.3, 0.95, 0.7, def.color, 0.8);
        g.draw(c.id, x, c.y - LIFT, 0.6, 0.3, 0xffffff, 1, tilt);
      }
      const p = w.powers;
      if (p.laserY !== null) {
        const from = w.paddle.y + 0.25;
        const half = Math.max(0.1, (p.laserY - from) / 2);
        const flicker = 0.9 + 0.1 * Math.sin(t * 60);
        d.draw(Decal.beam, w.paddle.x, from + half, 0.3, 0.42, half, POWERS.laser.color, 1.1 * flicker, 1);
        if (p.laserY < ARENA.top) d.draw(Decal.halo, w.paddle.x, p.laserY, 0.5, 0.75, 0.75, 0xecffd0, 1.2 * flicker);
      }
      for (const m of p.missiles) {
        if (m.delay > 0 || rockets >= 8) continue;
        this.rockets.place(rockets, m.x, m.y, 0.35, 1, 1, 1, -m.angle);
        this.rockets.paint(rockets++, 0xf0ffd8, 0, 0, 0.2, 0, 0.2, 0, 0.5);
        d.draw(Decal.halo, m.x - Math.sin(m.angle) * 0.3, m.y - Math.cos(m.angle) * 0.3, 0.3, 0.4, 0.4, POWERS.missiles.color, 1);
        onExhaust(m.x - Math.sin(m.angle) * 0.25, m.y - Math.cos(m.angle) * 0.25);
      }
      if (p.hole) {
        const k = 1 - p.hole.time / POWER.holeTime;
        const { x, y } = p.hole;
        const grow = Math.min(1, k * 5) * (1 + 0.5 * k);
        this.voids.place(0, x, y, 0.5, 0.5 * grow, 0.5 * grow, 0.5, t * 3);
        this.voids.paint(voids++, 0x04030a);
        d.draw(Decal.portal, x, y, 0.55, 0.95 * grow, 0.95 * grow, 0xffffff, 1.2);
        // Rings fall inwards
        for (let i = 0; i < 3; i++) {
          const f = 1 - ((t * 1.7 + i / 3) % 1);
          d.draw(Decal.ring, x, y, 0.3, POWER.holeRadius * f + 0.3, POWER.holeRadius * f + 0.3, POWERS.hole.color, 0.8 * (1 - f), 0, 14);
        }
      }
    }
    this.shells.commit(shells);
    this.rockets.commit(rockets);
    this.voids.commit(voids);
    g.end();
  }
}
