import type { Sound } from '../audio/Sound';
import type { GameLoop } from '../core/GameLoop';
import { ARENA } from '../config/gameplay';
import { POWER, POWERS } from '../config/powers';
import { brickColor } from '../config/visuals';
import { ELEMENTS, type Element } from '../elements/elements';
import type { Brick } from '../entities/brick';
import type { DamageCause, GameEvent } from '../gameplay/events';
import type { World } from '../gameplay/World';
import type { GameView } from '../rendering/GameView';
import type { Renderer } from '../rendering/Renderer';
import { damp } from '../utils/math';

const HIT_Z = 0.3;
const WHITE = 0xe9efff;
const tint = (e: Element | null): number => (e ? ELEMENTS[e].color : WHITE);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** Real seconds: the burst, and when the camera and time let go */
const FINALE = { burst: 1.25, hold: 1.9 } as const;
/** Cuts used for pieces of a boss: chunky ones, and enough of them that no ring overflows */
const WRECK_SOLIDS = ['bastion', 'monolith', 'shard', 'prism'] as const;

/** Turns simulation events into light, sound, camera and touch feedback. Never touches the simulation. */
export class Director {
  shakeOn = true;
  hapticsOn = true;
  particles = 1;
  private trauma = 0;
  private seed = 0;
  /** The end of a boss, in real seconds: light breaks out, then the body bursts */
  private finale: { t: number; x: number; y: number; burst: boolean } | null = null;
  private zoom = 0;
  private readonly blast = { x: 0, y: 0, at: -1 };

  constructor(private readonly view: GameView, private readonly renderer: Renderer, private readonly sound: Sound, private readonly loop: GameLoop) {
    view.boss.onShed = (x, y, dx, dy, hex) => {
      view.shatter.spawn('bastion', x, y, dx, dy, 1.3, hex, false);
      this.shards(x, y, 6, 4.5, hex, 0.5, 0.07);
      this.play('shatter', 0.7, 0.7);
    };
  }

  private play(id: Parameters<Sound['play']>[0], rate = 1, gain = 1): void {
    this.sound.play(id, rate, gain);
  }
  private buzz(ms: number | number[]): void {
    if (this.hapticsOn) navigator.vibrate?.(ms);
  }
  private shake(amount: number): void {
    if (this.shakeOn) this.trauma = Math.min(1, this.trauma + amount);
  }
  private stop(seconds: number): void {
    this.loop.hitStop(seconds);
  }
  private sparks(x: number, y: number, n: number, speed: number, color: number, o: { gravity?: number; life?: number; size?: number; dir?: number; arc?: number } = {}): void {
    const { gravity = -2, life = 0.5, size = 0.07, dir = 0, arc = Math.PI } = o;
    const count = Math.ceil(n * this.particles);
    for (let i = 0; i < count; i++) {
      const a = dir + rnd(-arc, arc);
      const v = speed * rnd(0.35, 1);
      this.view.sparks.spawn(x, y, HIT_Z, Math.sin(a) * v, Math.cos(a) * v, gravity, life * rnd(0.6, 1.2), size * rnd(0.6, 1.3), color);
    }
  }
  private shards(x: number, y: number, n: number, speed: number, color: number, spread: number, size = 0.085): void {
    const count = Math.ceil(n * this.particles);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * rnd(0.3, 1);
      this.view.debris.spawn(
        x + rnd(-spread, spread), y + rnd(-0.18, 0.18), rnd(0.1, 0.4), Math.cos(a) * v, Math.sin(a) * v + 0.8, rnd(1, 4.5), rnd(0.5, 1.05), size * rnd(0.5, 1.5), color,
      );
    }
  }

  /** Per-frame camera work. Returns nothing: writes to the renderer and the loop. */
  update(dt: number, playing: boolean): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.seed += dt * 34;
    const k = this.trauma * this.trauma * 0.3;
    this.renderer.setShake(k * Math.sin(this.seed * 1.7 + 1), k * Math.sin(this.seed * 2.3 + 4));
    const goal = playing && this.finale ? this.playFinale(this.finale, dt) : 1;
    this.loop.timeScale += (goal - this.loop.timeScale) * damp(goal < 1 ? 30 : 5, dt);
  }
  reset(): void {
    this.trauma = 0;
    this.finale = null;
    this.zoom = 0;
    this.renderer.setFocus(0, 0, 0);
    this.renderer.setShake(0, 0);
    this.loop.timeScale = 1;
  }

  /** Advances the last seconds of a boss. Returns how fast time should run. */
  private playFinale(f: NonNullable<Director['finale']>, dt: number): number {
    f.t += dt;
    // Players who turned shaking off get no camera moves either
    const close = this.shakeOn && f.t < FINALE.hold;
    this.zoom += ((close ? 1 : 0) - this.zoom) * damp(close ? 3.2 : 2.6, dt);
    this.renderer.setFocus(f.x, f.y, this.zoom);
    if (!f.burst) {
      this.view.boss.charge = Math.min(1, f.t / FINALE.burst);
      if (f.t >= FINALE.burst) {
        f.burst = true;
        this.burstBoss(f.x, f.y);
      }
    }
    return f.t < FINALE.burst ? 0.12 : f.t < FINALE.hold ? 0.3 : 1;
  }
  private burstBoss(x: number, y: number): void {
    const v = this.view;
    this.play('bossDown');
    let n = 0;
    for (const p of v.boss.explode()) {
      const count = Math.ceil((p.heart ? 14 : 2) * Math.min(1, this.particles + 0.3));
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = p.r * Math.sqrt(Math.random());
        const px = p.x + Math.cos(a) * r;
        const py = p.y + Math.sin(a) * r;
        const len = Math.hypot(px - x, py - y) || 1;
        v.shatter.spawn(WRECK_SOLIDS[n++ % WRECK_SOLIDS.length]!, px, py, (px - x) / len, (py - y) / len, rnd(1.3, 2.2), p.hex, false);
      }
      this.shards(p.x, p.y, p.heart ? 60 : 9, 8, p.hex, p.r, 0.12);
    }
    // Dim on purpose: a white flash would hide the pieces and hurt the eyes
    v.waves.ring(x, y, 3.4, 0.4, 0x7c7894);
    v.waves.ring(x, y, 6.5, 0.7, 0x2c2a44);
    this.renderer.ripples(x, y, 6);
    for (const e of ['fire', 'ice', 'energy'] as const) this.sparks(x, y, 34, 12, ELEMENTS[e].color, { life: 1, size: 0.12, gravity: -1 });
    this.shake(1);
    this.buzz([40, 60, 90]);
  }

  handle(e: GameEvent, w: World): void {
    const v = this.view;
    switch (e.type) {
      case 'launch':
        this.play('launch');
        v.waves.ring(e.x, e.y, 0.8, 0.35, WHITE);
        break;
      case 'wallHit':
        this.play('wall', rnd(0.94, 1.06), 0.7);
        this.sparks(e.x, e.y, 3, 2.4, v.look.ambient, { dir: Math.atan2(e.nx, e.ny), arc: 0.9, life: 0.28, size: 0.05 });
        break;
      case 'obstacleHit':
        this.play('clank', 0.8, 0.6);
        v.arena.hitPillar(e.index);
        this.sparks(e.x, e.y, 5, 3, v.look.ambient, { life: 0.3 });
        break;
      case 'portal':
        this.play('portal');
        v.balls.cut(e.x2, e.y2);
        v.waves.ring(e.x1, e.y1, 1.1, 0.4, 0x66e0ff);
        v.waves.ring(e.x2, e.y2, 1.1, 0.4, 0xff6fb4);
        break;
      case 'paddleHit': {
        const c = tint(e.element);
        this.play(e.element ?? 'neutral', rnd(0.98, 1.02));
        v.paddle.hit(e.zone, e.perfect);
        this.kickNear(w, e.x, e.y);
        this.elementSparks(e.element, e.x, e.y, e.perfect ? 12 : 6);
        if (e.perfect) {
          this.play('perfect', 1 + Math.min(12, w.combo) * 0.02);
          v.waves.ring(e.x, e.y, 1.35, 0.42, c);
          this.buzz(14);
        } else this.buzz(6);
        break;
      }
      case 'brickHit':
        v.bricks.hit(e.brick, e.cause === 'burn' ? 0.25 : 0.75);
        if (e.cause !== 'burn') {
          this.play('hit', rnd(0.92, 1.08), 0.8);
          this.sparks(e.brick.x, e.brick.y, 4, 3, tint(e.element), { life: 0.3 });
          if (e.cause === 'ball') this.kickNear(w, e.brick.x, e.brick.y);
        }
        break;
      case 'brickBlocked':
        this.play('clank', rnd(0.95, 1.05), 0.7);
        v.bricks.hit(e.brick, 0.3);
        this.sparks(e.x, e.y, 4, 2.6, 0xaab4d8, { life: 0.25 });
        break;
      case 'brickDestroyed': {
        const b = e.brick;
        const hex = b.frozen > 0 || e.shattered ? 0xbfeaff : brickColor(v.look, b);
        if (e.shattered) {
          this.play('shatter', rnd(0.95, 1.08));
          this.shards(b.x, b.y, 7, 4.6, 0xbfeaff, 0.42, 0.055);
          v.waves.ring(b.x, b.y, 0.95, 0.32, 0x9fe4ff);
        } else {
          // Rising scale: a combo is something you can hear
          this.play('smash', Math.pow(2, Math.min(14, w.combo) / 24) * rnd(0.985, 1.015));
          this.shards(b.x, b.y, 4, 3.4, hex, 0.42, 0.055);
        }
        this.breakBrick(w, b, e.cause, e.shattered || b.frozen > 0, brickColor(v.look, b));
        this.sparks(b.x, b.y, 7, 4, e.element ? tint(e.element) : hex, { life: 0.42 });
        if (e.cause === 'ball') {
          this.shake(0.12);
          this.stop(0.012);
          this.kickNear(w, b.x, b.y);
        }
        break;
      }
      case 'freeze':
        this.play('freeze', rnd(0.95, 1.1), 0.8);
        this.sparks(e.brick.x, e.brick.y, 4, 1.4, 0xbfeaff, { gravity: 0.6, life: 0.6, size: 0.05 });
        break;
      case 'explosion':
        Object.assign(this.blast, { x: e.x, y: e.y, at: w.time });
        this.play(e.thermal ? 'thermal' : 'explosion', rnd(0.94, 1.06));
        this.sparks(e.x, e.y, e.thermal ? 34 : 22, e.radius * 4.4, 0xff7a1f, { life: 0.55, size: 0.1 });
        this.sparks(e.x, e.y, 8, e.radius * 2.4, 0xffd9a0, { life: 0.35, size: 0.13 });
        if (e.thermal) this.sparks(e.x, e.y, 16, e.radius * 5, 0x8fe0ff, { life: 0.6 });
        v.waves.ring(e.x, e.y, e.radius * 1.15, 0.42, e.thermal ? 0xffe0c0 : 0xff8a3a);
        if (e.cross) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) this.sparks(e.x, e.y, 6, 12, 0xffa040, { dir: Math.atan2(dx, dy), arc: 0.12, gravity: 0, life: 0.4, size: 0.1 });
        this.renderer.ripples(e.x, e.y, e.radius);
        this.shake(e.thermal ? 0.45 : 0.28);
        this.stop(e.thermal ? 0.045 : 0.025);
        this.buzz(e.thermal ? 30 : 16);
        break;
      case 'chain':
        this.play('chain', rnd(0.92, 1.12));
        v.waves.bolt(e.x1, e.y1, e.x2, e.y2, 0xa06bff);
        this.sparks(e.x2, e.y2, 6, 4.5, 0xb48aff, { gravity: 0, life: 0.25 });
        break;
      case 'elementSpent':
        this.sparks(e.x, e.y, 4, 1.6, WHITE, { life: 0.3, size: 0.05 });
        break;
      case 'ballSpawn':
        v.waves.ring(e.x, e.y, 0.6, 0.3, WHITE);
        break;
      case 'ballLost':
        this.sparks(e.x, ARENA.bottom, e.last ? 26 : 8, 6, 0xff5468, { dir: 0, arc: 0.8, life: 0.7 });
        break;
      case 'barrier':
        this.play('barrier');
        v.waves.ring(e.x, ARENA.bottom + 0.1, 1.6, 0.45, 0x9fe8ff);
        this.shake(0.15);
        break;
      case 'lifeLost':
        this.play('lose');
        this.shake(0.5);
        this.buzz([30, 40, 50]);
        break;
      case 'lifeGained':
        this.play('life');
        break;
      case 'revive':
        this.play('unlock');
        v.waves.ring(w.paddle.x, w.paddle.y, 4, 0.8, 0xff9a40);
        this.sparks(w.paddle.x, w.paddle.y, 40, 8, 0xffa040, { dir: 0, arc: 1.2, life: 0.9, size: 0.1 });
        this.shake(0.4);
        break;
      case 'shardFired':
        this.play('tap', 1.5, 0.5);
        if (Math.abs(e.y - w.paddle.y) < 0.6) v.paddle.fire();
        break;
      case 'upgradeProc':
        v.waves.ring(e.x, e.y, 0.7, 0.3, 0xfff0c0);
        break;
      case 'capsuleDropped':
        this.play('capsule');
        v.waves.ring(e.x, e.y, 0.9, 0.35, POWERS[e.id].color);
        break;
      case 'powerUp': {
        const c = POWERS[e.id].color;
        const bad = e.id === 'unstable';
        this.play(bad ? 'dark' : 'power');
        v.waves.ring(e.x, e.y, 1.9, 0.5, c);
        this.sparks(e.x, e.y + 0.2, 22, 6, c, { dir: 0, arc: 1.3, life: 0.6, size: 0.09 });
        this.shake(bad ? 0.35 : 0.1);
        this.buzz(bad ? 35 : 18);
        break;
      }
      case 'powerEnded':
        this.play('tap', 0.7, 0.8);
        break;
      case 'laserCut':
        this.play('laser', rnd(0.96, 1.05), 0.6);
        this.sparks(e.x, e.y - 0.2, 5, 4, 0xe0ffa0, { dir: Math.PI, arc: 0.9, life: 0.3 });
        break;
      case 'missileFired':
        this.play('launch', 1.3, 0.8);
        this.sparks(e.x, e.y, 8, 4, POWERS.missiles.color, { dir: Math.PI, arc: 0.5, life: 0.35 });
        break;
      case 'holeOpened':
        this.play('hole');
        this.renderer.ripples(e.x, e.y, POWER.holeRadius);
        break;
      case 'holeBurst':
        this.play('explosion', 0.8);
        v.waves.ring(e.x, e.y, POWER.holeRadius * 1.4, 0.55, WHITE);
        this.renderer.ripples(e.x, e.y, POWER.holeRadius * 1.5);
        this.sparks(e.x, e.y, 34, 10, POWERS.hole.color, { gravity: 0, life: 0.6, size: 0.1 });
        this.shake(0.5);
        this.stop(0.05);
        this.buzz(35);
        break;
      case 'lightSplit':
        this.play('prism', rnd(0.97, 1.03));
        v.waves.ring(e.x, e.y, 0.9, 0.3, WHITE);
        for (const r of e.rays) {
          let gone = 0;
          for (let i = 1; i < r.points.length; i++) {
            const [x1, y1] = r.points[i - 1]!;
            const [x2, y2] = r.points[i]!;
            v.waves.ray(x1, y1, x2, y2, tint(r.element), gone);
            gone += Math.hypot(x2 - x1, y2 - y1);
            this.sparks(x2, y2, 6, 3.2, tint(r.element), { gravity: 0, life: 0.35 });
          }
        }
        this.shake(0.08);
        break;
      case 'brickSpawned': {
        const hex = brickColor(v.look, e.brick);
        v.waves.ring(e.brick.x, e.brick.y, 1.1, 0.45, hex);
        this.sparks(e.brick.x, e.brick.y, 8, 2.6, hex, { gravity: 0, life: 0.45 });
        if (e.brick.type === 'prism') this.play('prism', 0.75, 0.5);
        break;
      }
      case 'sealOpened': {
        const hex = tint(e.element);
        this.play('unlock', 1.15);
        v.waves.ring(e.x, e.y, 1.7, 0.5, hex);
        v.waves.ring(e.x, e.y, 1, 0.35, WHITE);
        this.shards(e.x, e.y, 12, 5.5, hex, 0.6, 0.08);
        this.sparks(e.x, e.y, 22, 6, hex, { life: 0.7 });
        this.shake(0.22);
        this.buzz(25);
        break;
      }
      case 'telegraph':
        this.play('warn');
        break;
      case 'beam':
        this.play('beam');
        this.shake(0.3);
        this.sparks(e.x, w.paddle.y - 0.2, 14, 6, 0xff7a90, { dir: 0, arc: 0.7, life: 0.4 });
        break;
      case 'zoneDisabled':
        this.play('dark');
        this.sparks(e.x, w.paddle.y, 10, 3, 0x7078a0, { life: 0.5 });
        this.shake(0.3);
        this.buzz(35);
        break;
      case 'hazardGone':
        this.sparks(e.x, e.y, 6, 2.6, v.look.ambient, { life: 0.3 });
        break;
      case 'bossHit':
        v.boss.hitAt(e.x, e.y);
        if (e.weak) {
          this.play('bossHit', rnd(0.95, 1.05));
          this.shards(e.x, e.y, 7, 4.2, v.look.key, 0.3, 0.07);
          this.sparks(e.x, e.y, 12, 5, tint(e.element), { life: 0.4 });
          this.shake(0.22);
          this.stop(0.03);
          this.buzz(14);
        } else {
          this.play(e.amount > 0 ? 'hit' : 'clank', 0.8);
          this.sparks(e.x, e.y, 5, 3, tint(e.element), { life: 0.25 });
        }
        break;
      case 'bossPartBroken':
        this.play('shatter', 0.8);
        this.shards(e.x, e.y, 18, 5, v.look.rail, 0.4, 0.11);
        v.waves.ring(e.x, e.y, 1.3, 0.4, v.look.ambient);
        this.shake(0.25);
        break;
      case 'bossIntro':
        this.play('bossIn');
        this.shake(0.35);
        break;
      case 'bossPhase':
        this.play('bossPhase');
        v.waves.ring(e.x, e.y, 5, 0.9, 0xff5a7a);
        this.renderer.ripples(e.x, e.y, 5);
        this.shards(e.x, e.y, 22, 6, v.look.rail, 0.6, 0.1);
        this.shake(0.6);
        this.stop(0.08);
        break;
      case 'bossDefeated':
        this.finale = { t: 0, x: e.x, y: e.y, burst: false };
        this.play('bossPhase', 0.6);
        v.waves.ring(e.x, e.y, 2.4, 0.3, WHITE);
        this.shake(0.4);
        this.stop(0.1);
        this.buzz(30);
        break;
      case 'levelStarted':
        v.startLevel(w);
        break;
      case 'levelCleared':
        if (!w.boss) this.play('clear');
        v.arena.pulse();
        break;
      default:
        break;
    }
  }

  /** Throws the pieces the way the blow was going: along the ball's path, or away from the explosion */
  private breakBrick(w: World, b: Brick, cause: DamageCause, frozen: boolean, hex: number): void {
    let dx = 0;
    let dy = 0;
    let power = frozen ? 1.25 : 1;
    if (cause === 'explosion' && w.time - this.blast.at < 0.2) {
      const d = Math.hypot(b.x - this.blast.x, b.y - this.blast.y) || 1;
      dx = (b.x - this.blast.x) / d;
      dy = (b.y - this.blast.y) / d;
      power = 1.7;
    } else if (cause === 'ball') {
      let best = 1.2;
      for (const o of w.balls) {
        const d = Math.hypot(o.x - b.x, o.y - b.y);
        // The ball has already bounced: from the ball towards the brick is still the way it was hit
        if (d < best && d > 0) { best = d; dx = (b.x - o.x) / d; dy = (b.y - o.y) / d; }
      }
    }
    this.view.shatter.spawn(b.type, b.x, b.y, dx, dy, power, hex, frozen);
  }

  private kickNear(w: World, x: number, y: number): void {
    let id = -1;
    let best = 1.5;
    for (const b of w.balls) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < best) { best = d; id = b.id; }
    }
    if (id >= 0) this.view.balls.kick(id);
  }
  private elementSparks(e: Element | null, x: number, y: number, n: number): void {
    if (e === 'ice') this.sparks(x, y, n, 2.2, 0x9fe4ff, { gravity: -1, life: 0.7, size: 0.055, arc: 1.4 });
    else if (e === 'fire') this.sparks(x, y, n, 2.6, 0xff8a30, { gravity: 4, life: 0.6, size: 0.085, arc: 1.2 });
    else if (e === 'energy') {
      this.sparks(x, y, n, 6.5, 0xb080ff, { gravity: 0, life: 0.22, size: 0.06, arc: 1.4 });
      this.view.waves.bolt(x - rnd(0.3, 0.7), y - 0.1, x + rnd(0.3, 0.7), y + rnd(0, 0.2), 0x9b5cff);
    } else this.sparks(x, y, n, 2, WHITE, { life: 0.3, arc: 1.3 });
  }
}
