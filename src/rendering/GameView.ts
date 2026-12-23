import { Group, OctahedronGeometry, Scene, type Object3D } from 'three';
import { ARENA, PADDLE } from '../config/gameplay';
import { LOOKS, type BiomeLook, type QualityLevel } from '../config/visuals';
import { ELEMENTS, NEUTRAL_COLOR } from '../elements/elements';
import { makeBall } from '../entities/ball';
import { Debris, Sparks, Waves } from '../effects/bursts';
import { Shatter } from '../effects/Shatter';
import type { World } from '../gameplay/World';
import type { BiomeId } from '../levels/types';
import { Build } from '../upgrades/Build';
import { ballById } from '../upgrades/loadout';
import { ArenaView } from './ArenaView';
import { BallsView } from './BallsView';
import { BossView } from './BossView';
import { BricksView } from './BricksView';
import { CrystalMesh, applyLook, shared } from './crystal';
import { Decal, Decals } from './Decals';
import { facetGeometry, trianglesOf } from './facets';
import { GLYPH, PaddleView } from './PaddleView';
import { inFront, useGlass } from './glass';
import { HeroView } from './HeroView';
import { PowersView } from './PowersView';
import { elementsOf } from '../upgrades/stats';
import { POWERS } from '../config/powers';
import type { Renderer } from './Renderer';

const HAZARD = { ember: 0xff6a24, orb: 0xffb347, icicle: 0xaeeaff } as const;

/** Draws a World. Reads state, never changes it. */
export class GameView {
  readonly scene = new Scene();
  readonly arena = new ArenaView();
  readonly bricks = new BricksView();
  readonly balls = new BallsView();
  readonly paddle = new PaddleView();
  readonly boss = new BossView();
  readonly hero = new HeroView();
  readonly decals = new Decals();
  readonly powers = new PowersView();
  readonly sparks = new Sparks(900);
  readonly debris = new Debris(facetGeometry(trianglesOf(new OctahedronGeometry(1), [0.8, 1.2, 0.5])), 420);
  readonly waves = new Waves(48);
  readonly shatter = new Shatter();
  /** Everything that stands on the floor and is therefore mirrored in it */
  private readonly standing = new Group();
  look: BiomeLook = LOOKS.nexus;
  time = 0;
  private readonly game = new Group();
  private readonly bits = new CrystalMesh(facetGeometry(trianglesOf(new OctahedronGeometry(1), [0.55, 1.5, 0.55])), 72);
  private biome: BiomeId | null = null;
  private ballColor = NEUTRAL_COLOR;
  private showcase: { build: Build; kind: 'paddle' | 'ball' } | null = null;
  private readonly model = makeBall(-1, 0.17, 1);
  private showTime = 0;
  /** Setting: draw where split light would go */
  aimOn = true;
  /** The player is being shown a shot they can still change */
  aiming = false;
  private aimFade = 0;
  private glass = false;

  constructor(private readonly renderer: () => Renderer) {
    this.game.add(this.bricks, this.boss, this.bits, this.powers);
    this.standing.add(this.game, this.paddle, this.balls, this.debris, this.shatter, this.sparks, this.waves);
    this.scene.add(this.arena, this.hero, this.standing, this.decals, this.powers.glyphs);
    inFront(this.debris, this.powers.glyphs);
    this.model.vx = 0;
  }

  setBiome(id: BiomeId): void {
    if (this.biome === id) return;
    this.biome = id;
    this.look = LOOKS[id];
    applyLook(this.look);
    this.arena.setBiome(this.renderer().gl, this.look);
  }
  setQuality(q: QualityLevel, pixelRatio: number): void {
    this.arena.setQuality(q.ambient, pixelRatio);
  }
  /** Real glass or plain crystal */
  setGlass(on: boolean): void {
    this.glass = on;
    useGlass(on);
    this.shatter.setGlass(on);
    this.arena.setClear(on);
  }
  /** What the renderer needs to mirror, or null on screens without a floor */
  get reflection(): { subject: Object3D; hidden: readonly Object3D[] } | null {
    return this.arena.table.visible ? { subject: this.standing, hidden: [this.arena, this.decals, this.powers.glyphs] } : null;
  }
  startLevel(w: World): void {
    this.setBiome(w.level.biome);
    this.bricks.reset();
    this.balls.reset();
    this.boss.show(w.boss);
    this.arena.pulse();
    this.ballColor = ballById(w.build.ballId).color;
  }
  /** Shows a piece of equipment in the middle of the screen instead of the arena */
  present(item: { paddle: string; ball: string; kind: 'paddle' | 'ball' } | null): void {
    this.showcase = item ? { build: new Build(item.paddle, item.ball), kind: item.kind } : null;
    this.showTime = 0;
    this.hero.visible = false;
    this.arena.table.visible = this.game.visible = !item;
    this.balls.reset();
    if (item) this.ballColor = ballById(item.ball).color;
  }

  /** Menu and result screens: no arena, just the prism */
  presentHero(): void {
    this.present(null);
    this.hero.visible = true;
    this.hero.restart();
    this.arena.table.visible = this.game.visible = false;
    this.boss.show(null);
  }

  update(w: World | null, dt: number, ahead: number): void {
    this.time += dt;
    shared.uTime.value = this.time;
    const d = this.decals;
    d.begin();
    this.paddle.visible = this.balls.visible = !this.hero.visible;
    this.powers.update(this.showcase || this.hero.visible ? null : w, d, this.time, this.exhaust);
    if (this.showcase) this.drawShowcase(dt);
    else if (this.hero.visible) {
      this.arena.update(null, [], 0, dt, this.time);
      this.hero.update(dt, this.time, this.look.bricks.shard!);
    }
    else if (w) this.drawWorld(w, dt, ahead);
    d.end();
    this.sparks.flush();
    this.debris.flush();
    this.shatter.flush();
    this.waves.flush();
  }

  private readonly exhaust = (x: number, y: number): void => {
    this.sparks.spawn(x, y, 0.3, (Math.random() - 0.5) * 0.8, -0.6, 0, 0.32, 0.075, POWERS.missiles.color);
  };

  private drawShowcase(dt: number): void {
    const { build, kind } = this.showcase!;
    this.showTime += dt;
    const t = this.showTime;
    const grow = Math.min(1, t / 0.45);
    const ease = 1 - Math.pow(1 - grow, 3);
    const s = build.stats;
    this.arena.update(null, [], 0, dt, this.time);
    const big = kind === 'paddle';
    this.paddle.update(
      { x: 0, y: big ? 3.1 : -30, width: s.paddleWidth, zones: s.zones, disabled: [],
        // A plain bar shows, one after another, what it can become
        carried: s.zones.length ? null : [null, ...elementsOf(s)][Math.floor(t / 1.3) % 4]! }, this.decals, dt, this.time,
      (0.75 + 0.25 * ease) * 2.5, Math.sin(t * 0.8) * 0.09 + (1 - ease) * 0.5,
    );
    const b = this.model;
    b.radius = s.ballRadius;
    b.held = true;
    b.x = 0;
    b.y = 3.1 + Math.sin(t * 1.4) * 0.12;
    const all = elementsOf(s);
    const cycle = all[Math.floor(t / 1.6) % all.length]!;
    b.element = cycle;
    b.charges = s.charges[cycle];
    this.balls.update(big ? [] : [b], this.decals, dt, 0, this.time, this.ballColor, 5 * ease);
    if (!big) this.decals.draw(Decal.ring, b.x, b.y, 0, 2.1 * ease, 2.1 * ease, ELEMENTS[cycle].color, 0.4, 0, 18);
  }

  private drawWorld(w: World, dt: number, ahead: number): void {
    const d = this.decals;
    const L = w.level;
    const t = this.time;
    this.arena.update(L, w.bricks, w.paddle.x, dt, t);
    const over = w.phase === 'cleared' || w.phase === 'over';
    this.bricks.update(w.bricks, this.look, dt, over && w.boss ? 1 : 0, w.powers.hole);
    this.paddle.update(
      { x: w.paddle.x + w.paddle.vx * ahead * 0.5, y: w.paddle.y, width: w.paddle.width, zones: w.stats.zones, disabled: w.paddle.disabled, stacks: w.build.stacks, carried: w.powers.element }, d, dt, t,
    );
    this.balls.update(w.balls, d, dt, w.phase === 'playing' || w.phase === 'cleared' ? ahead : 0, t, this.ballColor);
    this.drawAim(w, dt);
    this.boss.update(d, dt, t, w.phase === 'intro' ? Math.min(1, 1 - Math.pow(1 - Math.min(1, w.phaseTime / 1.7), 3)) : 1);

    for (const b of w.bricks) {
      if (!b.alive || !b.key) continue;
      const hex = ELEMENTS[b.key].color;
      const beat = 0.5 + 0.5 * Math.sin(t * 2.4 + b.id);
      d.draw(Decal.halo, b.x, b.y, 0.02, 0.95, 0.75, hex, 0.35 + 0.3 * beat);
      d.draw(GLYPH[b.key], b.x, b.y - 0.07, 0.5, 0.2, 0.2, 0xffffff, 1.1 + 0.3 * beat);
    }
    if (L.portals) L.portals.forEach((p, i) => d.draw(Decal.portal, p.x, p.y, 0.1, 0.62, 0.62, i ? 0xff6fb4 : 0x66e0ff, 0.95, 0, 0));
    if (L.well) d.draw(Decal.sun, L.well.x, L.well.y, 0.05, L.well.r, L.well.r, 0xf2cf7a, 0.6);
    if (L.current) {
      const flow = Math.sin(w.time * 0.55);
      for (let i = 0; i < 6; i++) {
        const x = (((i * 1.63 + t * flow * 0.6) % 9) + 9) % 9 - 4.5;
        d.draw(Decal.net, x, -3.6 + i * 1.1, 0.02, 1.1, 0.12, 0x69d9e6, 0.10 + 0.22 * Math.abs(flow));
      }
    }
    const mid = (ARENA.top + ARENA.bottom) / 2;
    const half = (ARENA.top - ARENA.bottom) / 2;
    for (const g of w.telegraphs) {
      const k = 1 - g.time / g.duration;
      if (g.kind === 'beam') d.draw(Decal.warning, g.x, mid, 0.04, g.width / 2 + 0.3, half, 0xff4d6a, 0.85, k);
      else {
        d.draw(Decal.warning, g.x, mid, 0.04, 0.32, half, 0x8fe6ff, 0.5, k);
        d.draw(Decal.ring, g.x, PADDLE.y, 0.05, 0.75 - k * 0.35, 0.75 - k * 0.35, 0xbff2ff, 0.9, 0, 8);
      }
    }
    for (const b of w.beams) d.draw(Decal.beam, b.x, mid, 0.3, b.width / 2 + 0.35, half, 0xff5a7a, 1.3, Math.min(1, b.time / 0.25));
    for (let i = 0; i < w.barriers; i++) d.draw(Decal.net, 0, ARENA.bottom + 0.05 + i * 0.13, 0.1, 4.5, 0.22, 0x9fe8ff, 0.75);

    let n = 0;
    for (const s of w.shards) {
      if (!s.alive) continue;
      const hex = s.element ? ELEMENTS[s.element].color : 0xdfe8ff;
      this.bits.place(n, s.x, s.y, 0.3, 0.09, 0.14, 0.09, Math.atan2(s.vy, s.vx) - Math.PI / 2);
      this.bits.paint(n++, hex, 0, 0, 0, 0, 0, 0, 1.3);
    }
    for (const h of w.hazards) {
      if (!h.alive) continue;
      const hex = HAZARD[h.kind];
      const spin = h.kind === 'icicle' ? Math.PI : t * 5;
      this.bits.place(n, h.x, h.y, 0.35, h.r, h.r * (h.kind === 'icicle' ? 1.5 : 0.9), h.r, spin);
      this.bits.paint(n++, hex, 0, 0, 0, 0, 0.3, h.kind === 'ember' ? 0.8 : 0, 0.6);
      d.draw(Decal.halo, h.x, h.y, 0.4, 0.75, 0.75, hex, 0.8);
      d.draw(Decal.ring, h.x, PADDLE.y - 0.1, 0.03, 0.42, 0.2, hex, 0.5, 0, 6);
    }
    this.bits.commit(n);
    if (this.glass) this.drawCaustics(w);
  }

  private drawAim(w: World, dt: number): void {
    const aim = this.aimOn ? w.previewLight() : null;
    this.aiming = !!aim?.pending && w.phase === 'playing';
    this.aimFade = aim ? Math.min(1, this.aimFade + dt * 7) : 0;
    if (!aim) return;
    const d = this.decals;
    const k = this.aimFade;
    const trace = (points: readonly (readonly [number, number])[], hex: number, half: number, alpha: number): void => {
      let gone = 0;
      for (let i = 1; i < points.length; i++) {
        const [x1, y1] = points[i - 1]!;
        const [x2, y2] = points[i]!;
        gone += d.line(Decal.trace, x1, y1 - 0.07, x2, y2 - 0.07, 0.5, half, hex, alpha, gone);
      }
    };
    if (aim.pending) trace(aim.path, 0xdfe6ff, 0.035, 0.32 * k);
    for (const r of aim.rays) trace(r.points, r.element ? ELEMENTS[r.element].color : 0xffffff, 0.055, 0.95 * k);
    for (const b of aim.opens) d.draw(Decal.ring, b.x, b.y - 0.07, 0.5, 0.78, 0.62, 0xffffff, 1.2 * k, 0, 10);
  }

  /** Bricks near a ball throw its light away from it, across the floor */
  private drawCaustics(w: World): void {
    for (const k of w.balls) {
      const hex = k.element ? ELEMENTS[k.element].color : 0xffffff;
      for (const b of w.bricks) {
        if (!b.alive || b.ghost) continue;
        const dx = b.x - k.x;
        const dy = b.y - k.y;
        const r = Math.hypot(dx, dy);
        if (r > 2.6) continue;
        const u = dx / (r || 1);
        const v = dy / (r || 1);
        const s = 1.15;
        this.decals.draw(Decal.caustic, b.x + u * s * 0.9, b.y + v * s * 0.9, 0.02, s, s, hex, 0.55 * Math.pow(1 - r / 2.6, 1.3), b.id % 7, Math.atan2(v, u));
      }
    }
  }
}
