import { ARENA, BALL, GRID, LIGHT, PADDLE, RULES } from '../config/gameplay';
import { zoneAt, type Element } from '../elements/elements';
import { BRICKS, SPECIAL, makeBrick, type Brick } from '../entities/brick';
import { makeBall, type Ball } from '../entities/ball';
import { newHit, sweepBox, sweepCircle, type Hit } from '../physics/sweep';
import type { LevelSpec } from '../levels/types';
import { createBoss } from '../bosses';
import type { Boss, BossPart } from '../bosses/Boss';
import type { Build } from '../upgrades/Build';
import type { Stats } from '../upgrades/stats';
import { clamp } from '../utils/math';
import { Rng } from '../utils/rng';
import type { DamageCause, GameEvent, LightAim, LightRay } from './events';
import { PowerUps } from './PowerUps';
import { POWER } from '../config/powers';

export type Phase = 'intro' | 'serve' | 'playing' | 'cleared' | 'over';

export interface SimInput {
  /** Desired paddle centre; null keeps it where it is */
  targetX: number | null;
  /** One-shot: launch / release / skip */
  action: boolean;
}

export interface Shard { alive: boolean; x: number; y: number; vx: number; vy: number; element: Element | null; life: number;
  /** Fired by the Guns power: leaves the effect of its element on what it hits */
  charged: boolean }
export type HazardKind = 'ember' | 'orb' | 'icicle';
export interface Hazard { alive: boolean; kind: HazardKind; x: number; y: number; vx: number; vy: number; r: number }
export interface Telegraph { x: number; width: number; time: number; duration: number; kind: 'beam' | 'icicle' }
export interface Beam { x: number; width: number; time: number }

interface Blast { t: number; x: number; y: number; r: number; dmg: number; gen: number }
interface Chain { x: number; y: number; t: number; jumps: number; step: number; visited: Set<object> }
export type Target = Brick | BossPart;
const isBrick = (t: Target): t is Brick => 'type' in t;

export interface WorldStats {
  bricks: number; perfects: number; paddleHits: number; bestCombo: number; livesLost: number;
  shatters: number; explosions: number; chains: number; thermals: number; bosses: number;
}

const MAX_CONTACTS = 8;
const SHARD_SPEED = 13;

type Touch = (target: Target, element: Element | null) => void;

/**
 * Complete, deterministic game state for a run. Knows nothing about rendering, the DOM, audio or
 * wall-clock time: input goes in through `step`, results come out as state and `events`.
 */
export class World {
  readonly paddle = { x: 0, y: PADDLE.y as number, width: PADDLE.width as number, height: PADDLE.height as number, vx: 0, disabled: [0, 0, 0] };
  readonly balls: Ball[] = [];
  bricks: Brick[] = [];
  readonly shards: Shard[] = [];
  readonly hazards: Hazard[] = [];
  readonly telegraphs: Telegraph[] = [];
  readonly beams: Beam[] = [];
  boss: Boss | null = null;
  level!: LevelSpec;
  phase: Phase = 'serve';
  phaseTime = 0;
  time = 0;
  score = 0;
  lives: number = RULES.lives;
  combo = 0;
  barriers = 0;
  /** Currency earned this run */
  loot = 0;
  requiredLeft = 0;
  requiredTotal = 0;
  readonly totals: WorldStats = {
    bricks: 0, perfects: 0, paddleHits: 0, bestCombo: 0, livesLost: 0, shatters: 0, explosions: 0, chains: 0, thermals: 0, bosses: 0,
  };
  /** Once-per-run flags for upgrades */
  readonly runMemory = new Set<string>();
  readonly events: GameEvent[] = [];
  /** Practice mode: no lives lost, destroyed bricks grow back, the level never ends */
  practice = false;
  readonly powers: PowerUps;
  /** Element of the last paddle zone that touched a ball */
  lastZone: Element | null = null;

  private rng: Rng;
  private nextId = 1;
  private readonly blasts: Blast[] = [];
  private readonly chains: Chain[] = [];
  private readonly counters = new Map<string, number>();
  private readonly timers = new Map<string, number>();
  private readonly hit: Hit = newHit();
  private readonly best: Hit = newHit();
  private lastDamage = 0;
  private boost = 1;
  /** Direction the ball had before the bounce being resolved */
  private inX = 0;
  private inY = 1;
  private respawns: { t: number; brick: Brick }[] = [];

  constructor(readonly build: Build, private readonly seed: number, level: LevelSpec) {
    this.rng = Rng.stream(seed, 'world');
    this.powers = new PowerUps(this, seed);
    this.loadLevel(level);
  }

  get stats(): Stats {
    return this.build.stats;
  }

  loadLevel(level: LevelSpec): void {
    this.level = level;
    this.rng = Rng.stream(this.seed, `world:${level.stage}`);
    this.bricks = level.bricks.map((b) => makeBrick(this.nextId++, b.type, b.col, b.row, b.bonusHp, b.key));
    this.requiredTotal = this.requiredLeft = this.bricks.filter((b) => BRICKS[b.type].required).length;
    this.shards.length = this.hazards.length = this.telegraphs.length = this.beams.length = 0;
    this.blasts.length = this.chains.length = 0;
    this.respawns.length = 0;
    this.boost = 1;
    this.lastDamage = this.time;
    this.combo = 0;
    this.paddle.disabled = this.stats.zones.length ? this.stats.zones.map(() => 0) : [0];
    this.lastZone = null;
    this.powers.startLevel(level.boss ? 0 : level.capsules, this.bricks, level.stage);
    this.barriers = this.stats.barriers;
    this.boss = level.boss ? createBoss(level.boss) : null;
    this.serve();
    this.emit({ type: 'levelStarted', name: level.name });
    if (this.boss) {
      this.boss.pose();
      this.setPhase('intro');
      this.emit({ type: 'bossIntro', name: this.boss.info.name, title: this.boss.info.title });
    }
    this.build.each('onLevelStart', (fn, n) => fn(this, n));
  }

  step(dt: number, input: SimInput): void {
    this.time += dt;
    this.phaseTime += dt;
    this.movePaddle(dt, input.targetX);
    for (const b of this.balls) if (b.held) this.restOnPaddle(b);

    switch (this.phase) {
      case 'intro':
        if (this.phaseTime > 2.6 || (input.action && this.phaseTime > 0.5)) this.setPhase('serve');
        return;
      case 'over':
        return;
      case 'serve':
        if (input.action) this.launch();
        break;
      case 'cleared':
        if (this.phaseTime >= (this.boss ? 2.4 : RULES.clearDelay)) {
          this.setPhase('over');
          this.emit({ type: 'levelDone' });
          return;
        }
        break;
      case 'playing':
        if (input.action) for (const b of this.balls) if (b.held) this.release(b);
        break;
    }

    // Slow time holds back everything except the paddle, capsules and shots
    const world = dt * this.powers.timeScale;
    if (this.phase !== 'cleared') {
      this.updateBricks(world);
      if (this.phase === 'playing') {
        this.boss?.step(world, this);
        this.powers.step(dt);
      }
      this.updateThreats(world);
      this.build.each('onStep', (fn, n) => fn(this, dt, n));
    }
    this.updateBlasts(dt);
    this.updateChains(dt);
    this.updateShards(dt);
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b) this.updateBall(b, world);
    }
    this.checkEnd();
  }

  // ───────────────────────── services used by upgrades, bosses and tests

  emit(e: GameEvent): void {
    this.events.push(e);
  }
  count(id: string): number {
    const n = (this.counters.get(id) ?? 0) + 1;
    this.counters.set(id, n);
    return n;
  }
  resetCount(id: string): void {
    this.counters.set(id, 0);
  }
  /** True once per `period` seconds */
  every(id: string, dt: number, period: number): boolean {
    const t = (this.timers.get(id) ?? 0) + dt;
    this.timers.set(id, t >= period ? 0 : t);
    return t >= period;
  }
  gainLife(): void {
    if (this.lives >= RULES.maxLives) return;
    this.lives++;
    this.emit({ type: 'lifeGained', lives: this.lives });
  }
  addBarrier(n: number): void {
    this.barriers = Math.min(4, this.barriers + n);
  }
  /** Doubles the radius of the next explosion caused by the ball */
  empowerExplosion(): void {
    this.boost = 2;
  }

  /** Width comes from the build, times whatever power is running */
  fitPaddle(): void {
    const p = this.paddle;
    p.width = this.stats.paddleWidth * this.powers.widthScale;
    p.x = clamp(p.x, ARENA.left + p.width / 2, ARENA.right - p.width / 2);
  }
  /** Loads every ball at once, with one element or, for null, with all three */
  charge(element: Element | null): void {
    for (const b of this.balls) {
      b.element = b.lastElement = element ?? b.element ?? 'fire';
      b.spectrum = element === null;
      b.charges = Math.max(b.charges, this.stats.charges[b.element]);
    }
  }
  /** One ball becomes three */
  splitBall(): void {
    const from = this.balls.find((b) => !b.held && b.ttl === Infinity) ?? this.balls[0];
    if (!from) return;
    const base = from.held ? 0 : Math.atan2(from.vx, Math.abs(from.vy));
    for (const side of [-1, 1]) {
      const b = this.addBall(from.x, from.y, clamp(base + side * 0.5, -1.1, 1.1), Infinity, from.element);
      if (!b) return;
      b.charges = from.charges;
      b.spectrum = from.spectrum;
    }
  }
  /** Damages everything around a point without counting as an explosion */
  crush(x: number, y: number, r: number, amount: number): void {
    for (const b of this.bricks) if (b.alive && Math.hypot(b.x - x, b.y - y) <= r) this.damageBrick(b, amount, 'explosion', null, 4);
    this.damageParts((p) => Math.hypot(p.x - x, p.y - y) <= r + p.r, amount, null);
  }
  lowestAbove(x: number, halfWidth: number, y: number): Target | null {
    let best: Target | null = null;
    for (const b of this.bricks) {
      if (b.alive && !b.ghost && b.y > y && Math.abs(b.x - x) < halfWidth + GRID.brickW / 2 - 0.1 && (!best || b.y < best.y)) best = b;
    }
    if (this.boss && this.phase === 'playing') {
      for (const p of this.boss.parts) if (p.active && p.y > y && Math.abs(p.x - x) < halfWidth + p.r - 0.1 && (!best || p.y < best.y)) best = p;
    }
    return best;
  }

  fireShard(x: number, y: number, angle: number, element: Element | null, charged = false): void {
    let s = this.shards.find((k) => !k.alive);
    if (!s) {
      if (this.shards.length >= 48) return;
      s = { alive: false, x: 0, y: 0, vx: 0, vy: 0, element: null, life: 0, charged: false };
      this.shards.push(s);
    }
    Object.assign(s, { alive: true, x, y, vx: Math.sin(angle) * SHARD_SPEED, vy: Math.cos(angle) * SHARD_SPEED, element, life: 1.4, charged });
    this.emit({ type: 'shardFired', x, y });
  }

  spawnHazard(kind: HazardKind, x: number, y: number, vx: number, vy: number): void {
    let h = this.hazards.find((k) => !k.alive);
    if (!h) {
      if (this.hazards.length >= 24) return;
      h = { alive: false, kind, x, y, vx, vy, r: 0.2 };
      this.hazards.push(h);
    }
    Object.assign(h, { alive: true, kind, x, y, vx, vy, r: kind === 'orb' ? 0.24 : 0.2 });
  }
  telegraph(kind: Telegraph['kind'], x: number, width: number, duration: number): void {
    this.telegraphs.push({ kind, x: clamp(x, ARENA.left + 0.4, ARENA.right - 0.4), width, time: duration, duration });
    this.emit({ type: 'telegraph', x, duration });
  }
  spawnBrick(type: Brick['type'], col: number, row: number): void {
    const b = makeBrick(this.nextId++, type, col, row);
    if (this.bricks.some((o) => o.alive && Math.abs(o.x - b.x) < 0.9 && Math.abs(o.y - b.y) < 0.5)) return;
    if (this.balls.some((o) => Math.abs(o.x - b.x) < 0.8 && Math.abs(o.y - b.y) < 0.55)) return;
    const slot = this.bricks.findIndex((o) => !o.alive);
    if (slot >= 0) this.bricks[slot] = b;
    else this.bricks.push(b);
    if (BRICKS[type].required) this.requiredLeft++;
    this.emit({ type: 'brickSpawned', brick: b });
  }

  spawnFragment(x: number, y: number, ttl: number): void {
    const angle = this.rng.range(-0.7, 0.7);
    this.addBall(x, y, angle, ttl, null);
  }
  spawnEcho(from: Ball, ttl: number): void {
    const b = this.addBall(from.x, from.y, Math.atan2(-from.vx, Math.abs(from.vy)), ttl, from.element);
    if (b) b.charges = from.charges;
  }
  private addBall(x: number, y: number, angle: number, ttl: number, element: Element | null): Ball | null {
    if (this.balls.length >= BALL.max) return null;
    const b = makeBall(this.nextId++, this.stats.ballRadius * (ttl < Infinity ? 0.8 : 1), this.serveSpeed());
    b.x = clamp(x, ARENA.left + b.radius, ARENA.right - b.radius);
    b.y = y;
    b.ttl = ttl;
    b.element = b.lastElement = element;
    b.vx = Math.sin(angle) * b.speed;
    b.vy = Math.cos(angle) * b.speed;
    this.balls.push(b);
    this.emit({ type: 'ballSpawn', x: b.x, y });
    return b;
  }

  private ballOver(b: Brick): boolean {
    return this.balls.some((o) => Math.abs(o.x - b.x) < 0.75 && Math.abs(o.y - b.y) < 0.5);
  }
  freeze(b: Brick): void {
    if (!b.alive || b.key) return;
    if (b.ghost) {
      // Ice makes phase bricks solid. Freezing one mid-phase would leave it untouchable.
      if (this.ballOver(b)) return;
      b.ghost = false;
    }
    const fresh = b.frozen <= 0;
    b.frozen = this.stats.ice.permanent ? Infinity : this.stats.ice.duration * (this.level.biome === 'solar' ? 0.75 : 1);
    b.burn = 0;
    if (fresh) this.emit({ type: 'freeze', brick: b });
  }
  /** reach 1 = direct neighbours, 2 = diagonals too, 3 = two cells away */
  freezeAround(x: number, y: number, reach: number): void {
    for (const b of this.bricks) {
      if (!b.alive) continue;
      const dx = Math.abs(b.x - x) / GRID.cellW;
      const dy = Math.abs(b.y - y) / GRID.cellH;
      const near = reach === 1 ? dx + dy < 1.3 : reach === 2 ? Math.max(dx, dy) < 1.3 : Math.max(dx, dy) < 2.3;
      if (near) this.freeze(b);
    }
  }
  freezeRandom(count: number): void {
    const list = this.rng.shuffle(this.bricks.filter((b) => b.alive && b.frozen <= 0));
    for (const b of list.slice(0, count)) this.freeze(b);
  }
  burnAround(x: number, y: number, r: number, ticks: number): void {
    for (const b of this.bricks) {
      if (b.alive && b.frozen <= 0 && !BRICKS[b.type].armored && Math.hypot(b.x - x, b.y - y) <= r) {
        b.burn = Math.max(b.burn, ticks);
        b.burnTimer = 1;
      }
    }
  }
  damageColumn(x: number, halfWidth: number, amount: number, exceptY: number): void {
    for (const b of this.bricks) {
      if (b.alive && Math.abs(b.x - x) < halfWidth && b.y !== exceptY) this.damageBrick(b, amount, 'explosion', 'fire', 5);
    }
    this.damageParts((p) => Math.abs(p.x - x) < halfWidth + p.r, amount, 'fire');
  }
  queueExplosion(x: number, y: number, r: number, dmg: number, gen: number, delay: number): void {
    this.blasts.push({ x, y, r, dmg, gen, t: delay });
  }
  strongestTarget(skip?: ReadonlySet<object>): Target | null {
    const weak = this.boss?.parts.find((p) => p.active && p.role === 'weak' && !skip?.has(p));
    if (weak && this.phase === 'playing') return weak;
    let best: Brick | null = null;
    for (const b of this.bricks) {
      // In a boss fight prisms are tools: nothing automatic should waste them
      if (!this.vulnerable(b) || skip?.has(b) || (this.boss && b.type === 'prism')) continue;
      if (!best || b.hp > best.hp || (b.hp === best.hp && b.y > best.y)) best = b;
    }
    if (!best && this.phase === 'playing') return this.boss?.parts.find((p) => p.active && p.role !== 'armor' && !skip?.has(p)) ?? null;
    return best;
  }
  lightningStrike(dmg: number): void {
    const t = this.strongestTarget();
    if (!t) return;
    this.emit({ type: 'chain', x1: t.x, y1: ARENA.top, x2: t.x, y2: t.y });
    this.damageTarget(t, dmg, 'chain', 'energy', 8);
  }
  zapNearest(x: number, y: number, range: number): void {
    const t = this.nearestTarget(x, y, range, null);
    if (!t) return;
    this.emit({ type: 'chain', x1: x, y1: y, x2: t.x, y2: t.y });
    this.damageTarget(t, 1, 'chain', 'energy', 1);
  }

  /** Bricks grouped by what can hurt them right now */
  private vulnerable(b: Brick): boolean {
    return b.alive && !b.ghost && (!BRICKS[b.type].armored || b.frozen > 0);
  }

  damageBrick(b: Brick, amount: number, cause: DamageCause, element: Element | null, gen = 0): boolean {
    if (!b.alive || b.ghost) return false;
    const def = BRICKS[b.type];
    const shattered = b.frozen > 0;
    if (def.armored && !shattered) {
      this.emit({ type: 'brickBlocked', brick: b, x: b.x, y: b.y });
      return false;
    }
    if (b.type === 'living') {
      b.timer = SPECIAL.livingRegen;
      if (element === 'fire') amount *= 2;
    }
    this.lastDamage = this.time;
    b.hp = shattered ? 0 : b.hp - amount;
    if (b.hp > 0) {
      this.emit({ type: 'brickHit', brick: b, cause, element });
      return false;
    }
    this.breakBrick(b, cause, element, shattered, gen);
    return true;
  }
  private breakBrick(b: Brick, cause: DamageCause, element: Element | null, shattered: boolean, gen: number): void {
    const def = BRICKS[b.type];
    b.hp = 0;
    b.alive = false;
    if (def.required) this.requiredLeft--;
    const points = Math.round(def.score * (1 + this.combo * RULES.comboStep));
    this.combo++;
    this.score += points;
    this.totals.bricks++;
    this.totals.bestCombo = Math.max(this.totals.bestCombo, this.combo);
    if (shattered) this.totals.shatters++;
    if (def.special || def.armored) this.loot += 1;
    this.emit({ type: 'brickDestroyed', brick: b, cause, element, shattered, points });
    if (b.capsule) {
      this.powers.drop(b.capsule, b.x, b.y);
      b.capsule = null;
    }
    if (this.practice) this.respawns.push({ t: 1.6, brick: b });
    if (b.type === 'volatile') this.queueExplosion(b.x, b.y, SPECIAL.volatileRadius, 1, Math.max(gen, 4), 0.1);
    if (b.type === 'ember' && !shattered) this.spawnHazard('ember', b.x, b.y, 0, -SPECIAL.emberFall);
    this.build.each('onBrickDestroyed', (fn, n) => fn(this, b, { cause, shattered, gen }, n));
  }

  damageTarget(t: Target, amount: number, cause: DamageCause, element: Element | null, gen = 0): void {
    if (isBrick(t)) this.damageBrick(t, amount, cause, element, gen);
    else if (this.phase === 'playing' && t.active) this.boss?.hit(this, t, amount, cause, element);
  }
  private damageParts(test: (p: BossPart) => boolean, amount: number, element: Element | null): void {
    if (!this.boss || this.phase !== 'playing') return;
    for (const p of this.boss.parts) if (p.active && test(p)) this.boss.hit(this, p, amount, 'explosion', element);
  }

  // ───────────────────────── phases

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseTime = 0;
  }
  private serveSpeed(): number {
    return Math.min(BALL.maxSpeed, this.level.speed * this.stats.speedMul);
  }
  private serve(): void {
    this.setPhase('serve');
    this.balls.length = 0;
    const count = Math.min(BALL.max, 1 + this.stats.extraBalls);
    for (let i = 0; i < count; i++) {
      const b = makeBall(this.nextId++, this.stats.ballRadius, this.serveSpeed());
      b.held = true;
      b.offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * 0.9;
      b.pierce = this.stats.pierce;
      this.restOnPaddle(b);
      this.balls.push(b);
    }
  }
  private launchAngle(i: number): number {
    if (this.balls.length === 1) return BALL.launchAngle * (this.paddle.x > 0 ? -1 : 1);
    return (i / (this.balls.length - 1) - 0.5) * 1.1;
  }
  private launch(): void {
    this.setPhase('playing');
    this.lastDamage = this.time;
    this.balls.forEach((b, i) => {
      const angle = this.launchAngle(i);
      b.held = false;
      b.vx = Math.sin(angle) * b.speed;
      b.vy = Math.cos(angle) * b.speed;
    });
    const b = this.balls[0]!;
    this.emit({ type: 'launch', x: b.x, y: b.y });
  }
  private release(b: Ball): void {
    b.held = false;
    b.holdTimer = Infinity;
    const angle = b.offset * BALL.maxBounceAngle;
    b.vx = Math.sin(angle) * b.speed;
    b.vy = Math.cos(angle) * b.speed;
    this.emit({ type: 'launch', x: b.x, y: b.y });
  }
  private restOnPaddle(b: Ball): void {
    b.x = clamp(this.paddle.x + b.offset * (this.paddle.width / 2), ARENA.left + b.radius, ARENA.right - b.radius);
    b.y = this.paddle.y + this.paddle.height / 2 + b.radius;
  }

  private checkEnd(): void {
    if (this.phase !== 'playing' || this.practice) return;
    const won = this.boss ? this.boss.hp <= 0 : this.requiredLeft <= 0;
    if (!won) return;
    this.setPhase('cleared');
    this.powers.clear();
    this.hazards.length = this.telegraphs.length = this.beams.length = 0;
    this.chains.length = this.blasts.length = 0;
    this.loot += 6 + this.level.stage;
    if (this.boss) {
      this.loot += 30;
      this.score += 2000 * (1 + this.level.stage / 4);
      this.totals.bosses++;
      this.emit({ type: 'bossDefeated', id: this.boss.info.id, x: this.boss.x, y: this.boss.y });
    }
    this.emit({ type: 'levelCleared' });
  }

  private loseBall(b: Ball): void {
    const last = this.balls.length === 1;
    this.balls.splice(this.balls.indexOf(b), 1);
    this.emit({ type: 'ballLost', x: b.x, last });
    if (!last) return;
    this.combo = 0;
    this.hazards.length = this.telegraphs.length = this.beams.length = 0;
    this.paddle.disabled.fill(0);
    this.powers.clear();
    this.lastZone = null;
    if (!this.practice) {
      this.lives--;
      this.totals.livesLost++;
      this.emit({ type: 'lifeLost', lives: this.lives });
      this.build.each('onBallLost', (fn, n) => fn(this, n));
      if (this.lives <= 0) {
        let saved = false;
        this.build.each('onLastLife', (fn, n) => { saved = saved || fn(this, n); });
        if (!saved) {
          this.setPhase('over');
          this.emit({ type: 'runOver' });
          return;
        }
        this.lives = 1;
        this.emit({ type: 'revive' });
      }
    }
    this.serve();
  }

  // ───────────────────────── paddle

  private movePaddle(dt: number, targetX: number | null): void {
    const p = this.paddle;
    for (let i = 0; i < p.disabled.length; i++) if (p.disabled[i]! > 0) p.disabled[i]! -= dt;
    const before = p.x;
    if (targetX !== null) {
      const half = p.width / 2;
      const goal = clamp(targetX, ARENA.left + half, ARENA.right - half);
      const max = PADDLE.maxSpeed * dt;
      p.x += clamp(goal - p.x, -max, max);
    }
    p.vx = (p.x - before) / dt;
  }

  private bouncePaddle(b: Ball): void {
    const p = this.paddle;
    const s = this.stats;
    const offset = clamp((b.x - p.x) / (p.width / 2), -1, 1);
    const plain = s.zones.length === 0;
    const index = plain ? 0 : zoneAt(offset, s.zones.length).index;
    // A plain bar has one sweet spot, as wide as the middle zone of a three-zone paddle
    const centre = plain ? Math.abs(offset) * 3 : zoneAt(offset, s.zones.length).centre;
    const active = p.disabled[index]! <= 0;
    const all = active && this.powers.on('overload');
    const element = !active ? null : (plain ? this.powers.element : s.zones[index]!) ?? (all ? 'fire' : null);
    if (element) this.lastZone = element;
    const perfect = active && centre <= s.perfectWindow;

    b.speed = Math.min(BALL.maxSpeed, b.speed + BALL.speedPerPaddleHit);
    const angle = offset * BALL.maxBounceAngle;
    b.vx = Math.sin(angle) * b.speed;
    b.vy = Math.cos(angle) * b.speed;
    b.y = p.y + p.height / 2 + b.radius;
    b.element = element;
    if (element) b.lastElement = element;
    b.charges = element ? s.charges[element] + (perfect ? s.perfectCharges : 0) : 0;
    b.power = perfect ? RULES.perfectPower : 0;
    b.spectrum = all;
    b.pierce = s.pierce;
    b.idleBounces = 0;
    b.neutralTime = 0;
    this.combo = 0;
    this.totals.paddleHits++;
    if (perfect) {
      this.totals.perfects++;
      this.score += 5;
      if (this.totals.perfects % 5 === 0) this.loot++;
    }
    this.emit({ type: 'paddleHit', x: b.x, y: p.y + p.height / 2, element, perfect, zone: index });
    this.build.each('onPaddleHit', (fn, n) => fn(this, b, { element, perfect, offset }, n));
    if (s.magnet || this.powers.on('magnet')) {
      b.held = true;
      b.offset = offset;
      b.holdTimer = s.magnet ? 0.9 : 1.5;
    }
  }

  // ───────────────────────── ball

  private updateBall(b: Ball, dt: number): void {
    b.radius = this.powers.on('giant') ? Math.max(b.baseRadius, Math.min(POWER.giantMax, b.baseRadius * POWER.giantScale)) : b.baseRadius;
    if (b.held) {
      b.holdTimer -= dt;
      if (b.holdTimer <= 0) this.release(b);
      return;
    }
    if (this.phase !== 'playing' && this.phase !== 'cleared') return;
    b.ttl -= dt;
    if (b.ttl <= 0 && this.balls.length > 1) {
      this.balls.splice(this.balls.indexOf(b), 1);
      this.emit({ type: 'elementSpent', x: b.x, y: b.y });
      return;
    }
    if (b.portalCooldown > 0) b.portalCooldown -= dt;
    b.neutralTime = b.element ? 0 : b.neutralTime + dt;
    this.steer(b, dt);

    let left = dt;
    if (b.vy < 0 && b.y < -1.5) left *= 1 - this.stats.slowZone;

    let sumX = 0;
    let sumY = 0;
    for (let i = 0; left > 1e-9; i++) {
      if (i === MAX_CONTACTS) {
        // Wedged between surfaces: leave along the average of their normals
        const a = Math.hypot(sumX, sumY) > 0.2 ? Math.atan2(sumX, sumY) : Math.atan2(-b.vx, -b.vy);
        b.vx = Math.sin(a) * b.speed;
        b.vy = Math.cos(a) * b.speed;
        this.normalise(b);
        break;
      }
      const dx = b.vx * left;
      const dy = b.vy * left;
      const target = this.firstContact(b, dx, dy);
      const t = this.best.t;
      b.x += dx * t;
      b.y += dy * t;
      if (target === null) break;
      left *= 1 - t;
      const { nx, ny, depth } = this.best;
      b.x += nx * depth;
      b.y += ny * depth;
      sumX += nx;
      sumY += ny;
      this.resolve(b, target, nx, ny);
      if (b.held || !this.balls.includes(b)) return;
    }
    // Overlap push-out next to a wall must never leave the arena
    b.x = clamp(b.x, ARENA.left + b.radius, ARENA.right - b.radius);
    b.y = Math.min(b.y, ARENA.top - b.radius);

    this.usePortals(b);
    if (b.vy < 0 && b.y < ARENA.bottom + b.radius && !this.catchBall(b) && b.y < ARENA.bottom - b.radius * 2) this.loseBall(b);
  }

  /** Forces that bend the path. They can never flip vy, so a ball can't be trapped in an orbit. */
  private steer(b: Ball, dt: number, now = this.time): void {
    const L = this.level;
    if (L.current && this.phase === 'playing') b.vx += Math.sin(now * 0.55) * L.current * dt;
    if (L.well) {
      const dx = L.well.x - b.x;
      const dy = L.well.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < L.well.r && d > 0.01) {
        b.vx += (dx / d) * 16 * dt;
        b.vy += (dy / d) * 5 * dt * (Math.sign(dy) === Math.sign(b.vy) ? 1 : 0);
        if (d < L.well.r * 0.5 && !b.element) {
          b.element = b.lastElement = 'fire';
          b.charges = 1;
        }
      }
    }
    const assist = !this.boss && this.requiredLeft <= RULES.assistTargets && this.time - this.lastDamage > RULES.assistDelay;
    const turn = this.stats.homing + (assist ? RULES.assistTurn : 0);
    if (turn > 0 && b.vy > 0 && this.phase === 'playing') {
      const t = this.nearestTarget(b.x, b.y + 1.5, 9, null, true);
      if (t && t.y > b.y) {
        const want = Math.atan2(t.x - b.x, t.y - b.y);
        const course = Math.atan2(b.vx, b.vy);
        const a = course + clamp(want - course, -turn * dt, turn * dt);
        b.vx = Math.sin(a) * b.speed;
        b.vy = Math.cos(a) * b.speed;
      }
    }
    this.normalise(b);
  }

  /** Constant speed, and never flatter than `minVertical` */
  private normalise(b: Ball): void {
    const k = b.speed / (Math.hypot(b.vx, b.vy) || 1);
    b.vx *= k;
    b.vy *= k;
    const min = b.speed * BALL.minVertical;
    if (Math.abs(b.vy) < min) {
      b.vy = b.vy < 0 ? -min : min;
      b.vx = Math.sign(b.vx || 1) * Math.sqrt(b.speed * b.speed - min * min);
    }
  }

  private firstContact(b: Ball, dx: number, dy: number): Brick | BossPart | 'wall' | 'paddle' | number | null {
    const h = this.hit;
    const best = this.best;
    best.t = 1;
    best.nx = best.ny = best.depth = 0;
    let found: Brick | BossPart | 'wall' | 'paddle' | number | null = null;
    let tie = Infinity;
    const take = (what: NonNullable<typeof found>, dist: number): void => {
      // Equal times happen across brick seams: prefer the brick whose centre is closest
      if (h.t < best.t - 1e-9 || (found === null && h.t <= best.t) || (h.t <= best.t + 1e-9 && dist < tie)) {
        best.t = h.t;
        best.nx = h.nx;
        best.ny = h.ny;
        best.depth = h.depth;
        found = what;
        tie = dist;
      }
    };
    const r = b.radius;

    if (dx < 0 && b.x + dx < ARENA.left + r) { this.plane((ARENA.left + r - b.x) / dx, 1, 0); take('wall', 0); }
    if (dx > 0 && b.x + dx > ARENA.right - r) { this.plane((ARENA.right - r - b.x) / dx, -1, 0); take('wall', 0); }
    if (dy > 0 && b.y + dy > ARENA.top - r) { this.plane((ARENA.top - r - b.y) / dy, 0, -1); take('wall', 0); }

    const p = this.paddle;
    if (dy < 0 && b.y > p.y && b.y + dy < p.y + p.height / 2 + r) {
      if (sweepBox(b.x, b.y, dx, dy, r, p.x, p.y, p.width / 2, p.height / 2, h)) take('paddle', 0);
    }

    const reach = r + Math.abs(dy) + GRID.brickH;
    const reachX = r + Math.abs(dx) + GRID.brickW;
    for (const k of this.bricks) {
      if (!k.alive || k.ghost || Math.abs(k.y - b.y) > reach || Math.abs(k.x - b.x) > reachX) continue;
      if (sweepBox(b.x, b.y, dx, dy, r, k.x, k.y, GRID.brickW / 2, GRID.brickH / 2, h)) {
        take(k, Math.hypot(k.x - b.x, k.y - b.y));
      }
    }
    this.level.pillars.forEach((c, i) => {
      if (sweepCircle(b.x, b.y, dx, dy, r, c.x, c.y, c.r, h)) take(i, 0);
    });
    if (this.boss && this.phase === 'playing') {
      for (const part of this.boss.parts) {
        if (part.active && sweepCircle(b.x, b.y, dx, dy, r, part.x, part.y, part.r, h)) take(part, 0);
      }
    }
    return found;
  }
  private plane(t: number, nx: number, ny: number): void {
    this.hit.t = Math.max(0, t);
    this.hit.nx = nx;
    this.hit.ny = ny;
    this.hit.depth = 0;
  }

  private resolve(b: Ball, what: Brick | BossPart | 'wall' | 'paddle' | number, nx: number, ny: number): void {
    if (what === 'paddle') return this.bouncePaddle(b);
    this.inX = b.vx;
    this.inY = b.vy;
    if (what === 'wall' || typeof what === 'number') {
      this.reflect(b, nx, ny);
      if (what === 'wall') this.emit({ type: 'wallHit', x: b.x - nx * b.radius, y: b.y - ny * b.radius, nx, ny });
      else this.emit({ type: 'obstacleHit', x: b.x - nx * b.radius, y: b.y - ny * b.radius, index: what });
      if (what === 'wall') this.build.each('onWallHit', (fn, n) => fn(this, b, n));
      return;
    }
    const id = isBrick(what) ? what.id : -10 - what.key;
    const repeat = b.lastHitId === id && this.time - b.lastHitTime < 0.04;
    b.lastHitId = id;
    b.lastHitTime = this.time;

    if (isBrick(what)) {
      // A corner that faces a live neighbour belongs to a flat wall: reflect as if it were flat
      if (nx !== 0 && ny !== 0) {
        const flatX = this.solidAt(what.x, what.y + Math.sign(ny) * GRID.cellH);
        const flatY = this.solidAt(what.x + Math.sign(nx) * GRID.cellW, what.y);
        if (flatX !== flatY) {
          // Only if that flat bounce really separates the two; in a concave corner it would not
          const vx = flatX ? -b.vx : b.vx;
          const vy = flatY ? -b.vy : b.vy;
          if (vx * nx + vy * ny > 0) {
            if (flatX) { nx = Math.sign(nx); ny = 0; } else { nx = 0; ny = Math.sign(ny); }
          }
        }
      }
      const dmg = this.stats.damage + b.power;
      const breaks = this.vulnerable(what) && (what.frozen > 0 || what.hp <= dmg);
      if (breaks && this.powers.on('giant')) { /* ploughs on */ }
      else if (b.pierce > 0 && breaks) b.pierce--;
      else this.reflect(b, nx, ny);
    } else this.reflect(b, nx, ny);

    if (repeat || this.phase !== 'playing') return;
    this.strike(b, what);
  }

  private solidAt(x: number, y: number): boolean {
    for (const k of this.bricks) {
      if (k.alive && !k.ghost && Math.abs(k.x - x) < 0.16 && Math.abs(k.y - y) < 0.1) return true;
    }
    return false;
  }

  private reflect(b: Ball, nx: number, ny: number): void {
    const dot = b.vx * nx + b.vy * ny;
    if (dot < 0) {
      b.vx -= 2 * dot * nx;
      b.vy -= 2 * dot * ny;
    }
    this.normalise(b);
    // Flattening protection may have pointed vy back into the surface
    if (b.vx * nx + b.vy * ny < 0) b.vy = -b.vy;
    if (++b.idleBounces >= BALL.stallBounces) {
      b.idleBounces = 0;
      const a = Math.atan2(b.vx, b.vy) + (this.rng.chance(0.5) ? 1 : -1) * BALL.stallNudge;
      const vx = Math.sin(a) * b.speed;
      const vy = Math.cos(a) * b.speed;
      if (vx * nx + vy * ny > 0) {
        b.vx = vx;
        b.vy = vy;
        this.normalise(b);
      }
    }
  }

  /** Direct hit: damage, elemental effect, then one charge is spent. */
  private strike(b: Ball, target: Target): void {
    const element = b.element;
    const frozen = isBrick(target) && target.frozen > 0;
    const blocked = isBrick(target) ? !this.vulnerable(target) : target.role === 'armor';
    this.damageTarget(target, this.stats.damage + b.power, 'ball', element);
    b.power = 0;
    if (!blocked) b.idleBounces = 0;
    if (this.level.light && isBrick(target) && target.type === 'prism') {
      this.splitLight(target, Math.atan2(this.inX, this.inY));
      this.build.each('onLightSplit', (fn, n) => fn(this, b, n));
    }
    if (!element) return;

    const all = b.spectrum;
    const { x, y } = target;
    // Fire resolves before ice so a spectrum hit can't thaw its own freeze
    if (element === 'fire' || all) this.explode(x, y, target, frozen);
    if (element === 'energy' || all) this.startChain(x, y, target);
    if (element === 'ice' || all) {
      if (this.stats.ice.wholeRow && isBrick(target)) {
        for (const k of this.bricks) if (k.alive && Math.abs(k.y - y) < 0.1) this.freeze(k);
      }
      this.freezeAround(x, y, this.stats.ice.reach);
      if (isBrick(target)) this.freeze(target);
      if (this.boss) this.boss.chilled = Math.max(this.boss.chilled, 2.5);
    }
    if (--b.charges <= 0) {
      b.element = null;
      b.charges = 0;
      b.spectrum = false;
      this.emit({ type: 'elementSpent', x: b.x, y: b.y });
      this.build.each('onElementSpent', (fn, n) => fn(this, b, element, n));
    }
  }

  /**
   * The next split, if the current course leads to a prism: first for the shot still to be played (a ball on its
   * way down to the paddle, or resting on it), then for one already going up. Read-only, like all of its helpers.
   */
  previewLight(): LightAim | null {
    if (!this.level.light || (this.phase !== 'playing' && this.phase !== 'serve')) return null;
    if (!this.bricks.some((b) => b.alive && !b.ghost && b.type === 'prism')) return null;
    let next: Ball | null = null;
    let rising: Ball | null = null;
    for (const b of this.balls) {
      if (b.held || b.vy < 0) { if (!next || b.y < next.y) next = b; }
      else if (!rising || b.y > rising.y) rising = b;
    }
    return (next && this.follow(next)) ?? (rising && this.follow(rising));
  }

  /** Plays a copy of the ball forward until it meets something that isn't a wall */
  private follow(from: Ball): LightAim | null {
    const b: Ball = { ...from };
    const p = this.paddle;
    let bounced = from.held;
    if (from.held) {
      const angle = this.phase === 'serve' ? this.launchAngle(this.balls.indexOf(from)) : b.offset * BALL.maxBounceAngle;
      b.vx = Math.sin(angle) * b.speed;
      b.vy = Math.cos(angle) * b.speed;
    }
    let path: [number, number][] = [[b.x, b.y]];
    const bends = !!(this.level.current || this.level.well || this.stats.homing);
    for (let n = 1; n <= LIGHT.aimSteps; n++) {
      const dt = LIGHT.aimStep;
      if (b.portalCooldown > 0) b.portalCooldown -= dt;
      this.steer(b, dt, this.time + n * dt);
      let left = dt;
      for (let i = 0; i < MAX_CONTACTS && left > 1e-9; i++) {
        const dx = b.vx * left;
        const dy = b.vy * left;
        const what = this.firstContact(b, dx, dy);
        const { t, nx, ny, depth } = this.best;
        b.x += dx * t + (what === null ? 0 : nx * depth);
        b.y += dy * t + (what === null ? 0 : ny * depth);
        if (what === null) break;
        left *= 1 - t;
        if (what === 'paddle') {
          if (bounced) return null;
          bounced = true;
          b.speed = Math.min(BALL.maxSpeed, b.speed + BALL.speedPerPaddleHit);
          const angle = clamp((b.x - p.x) / (p.width / 2), -1, 1) * BALL.maxBounceAngle;
          b.vx = Math.sin(angle) * b.speed;
          b.vy = Math.cos(angle) * b.speed;
          b.y = p.y + p.height / 2 + b.radius;
          path = [[b.x, b.y]];
          continue;
        }
        path.push([b.x, b.y]);
        if (what !== 'wall' && typeof what !== 'number') {
          if (!isBrick(what) || what.type !== 'prism') return null;
          const opens: Brick[] = [];
          // Each ray finds the field as the ones before it leave it
          const gone = new Set<Target>();
          const iced = new Set<Target>();
          const rays = this.fan(what, Math.atan2(b.vx, b.vy), (o, e) => {
            if (!isBrick(o)) return;
            if (o.key) {
              if (e && e !== o.key) return;
              opens.push(o);
              gone.add(o);
            } else if (e === 'ice') iced.add(o);
            else if (o.frozen > 0 || iced.has(o) || (this.vulnerable(o) && o.hp <= 1)) gone.add(o);
          }, gone);
          return { path, rays, opens, pending: bounced };
        }
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
        }
        this.normalise(b);
      }
      if (b.y < ARENA.bottom || this.portalAhead(b)) return null;
      if (bends && n % 8 === 0) path.push([b.x, b.y]);
    }
    return null;
  }
  /** What comes out of a portal is anyone's guess, so the preview ends there */
  private portalAhead(b: Ball): boolean {
    return !!this.level.portals && b.portalCooldown <= 0 && this.level.portals.some((p) => Math.hypot(b.x - p.x, b.y - p.y) <= 0.42);
  }

  /** White light goes in, the elements come out on the far side. Each ray touches the first brick in its way. */
  private splitLight(from: Brick, angle: number): void {
    const rays = this.fan(from, angle, (t, e) => { if (isBrick(t)) this.lightTouch(t, e); else this.lightBoss(t, e); });
    this.emit({ type: 'lightSplit', x: from.x, y: from.y, rays });
  }
  private fan(from: Brick, angle: number, touch: Touch, gone?: ReadonlySet<Target>): LightRay[] {
    const { fourth } = this.stats.light;
    const fan: readonly (Element | null)[] = fourth ? ['fire', 'ice', null, 'energy'] : ['fire', 'ice', 'energy'];
    return fan.map((element, i) => this.castRay(from, element, angle, i - (fan.length - 1) / 2, touch, gone));
  }

  /** Follows one ray through prisms (bends), mirrors (bounces) and whatever upgrades let it cross */
  private castRay(from: Brick, element: Element | null, angle: number, side: number, touch: Touch, gone?: ReadonlySet<Target>): LightRay {
    const ray: LightRay = { element, points: [[from.x, from.y]], mirrored: false };
    const h = this.hit;
    const crossed = new Set<Target>([from]);
    let last: Target | null = null;
    let a = angle + side * LIGHT.spread;
    let prisms: number = LIGHT.maxCrossings;
    let mirrors: number = LIGHT.maxMirrors;
    let { pass, walls } = this.stats.light;
    for (;;) {
      const [x, y] = ray.points[ray.points.length - 1]!;
      const ux = Math.sin(a);
      const uy = Math.cos(a);
      const toSide = ux > 0 ? (ARENA.right - x) / ux : ux < 0 ? (ARENA.left - x) / ux : Infinity;
      const toEnd = uy > 0 ? (ARENA.top - y) / uy : uy < 0 ? (ARENA.bottom - y) / uy : Infinity;
      const far = Math.min(toSide, toEnd);
      let t = 1;
      let hit: Target | null = null;
      let pillar = false;
      let flat = false;
      for (const p of this.level.pillars) {
        if (sweepCircle(x, y, ux * far, uy * far, 0.03, p.x, p.y, p.r, h) && h.t < t) { t = h.t; pillar = true; }
      }
      for (const b of this.bricks) {
        if (!b.alive || b.ghost || b === last || crossed.has(b) || gone?.has(b)) continue;
        // A near miss with the right colour counts: aiming light is hard enough
        const r = b.key && (!element || element === b.key) ? LIGHT.sealReach : 0.03;
        if (sweepBox(x, y, ux * far, uy * far, r, b.x, b.y, GRID.brickW / 2, GRID.brickH / 2, h) && h.t < t) {
          t = h.t;
          hit = b;
          flat = Math.abs(h.ny) > Math.abs(h.nx);
        }
      }
      if (this.boss && this.phase === 'playing') {
        for (const p of this.boss.parts) {
          if (p.active && !crossed.has(p) && sweepCircle(x, y, ux * far, uy * far, 0.03, p.x, p.y, p.r, h) && h.t < t) { t = h.t; hit = p; }
        }
      }
      last = hit;
      if (hit && !isBrick(hit)) {
        ray.points.push([x + ux * far * t, y + uy * far * t]);
        const armor = hit.role === 'armor';
        touch(hit, element);
        if (pass-- <= 0 || armor) return ray;
        crossed.add(hit);
        continue;
      }
      if (hit?.type === 'prism' && prisms > 0) {
        prisms--;
        crossed.add(hit);
        ray.points.push([hit.x, hit.y]);
        a += side * LIGHT.bend;
        touch(hit, element);
        continue;
      }
      ray.points.push([x + ux * far * t, y + uy * far * t]);
      if (hit?.type === 'mirror') {
        // A frozen mirror is as fragile as anything else: light breaks it
        if (hit.frozen > 0) touch(hit, element);
        else ray.mirrored = true;
        if (mirrors-- <= 0) return ray;
        a = flat ? Math.PI - a : -a;
      } else if (hit) {
        touch(hit, element);
        if (pass-- <= 0 || BRICKS[hit.type].armored) return ray;
        crossed.add(hit);
      } else {
        // Never off the bottom: that is where the light, like the ball, gets lost
        if (pillar || walls-- <= 0 || (toEnd < toSide && uy < 0)) return ray;
        a = toEnd < toSide ? Math.PI - a : -a;
      }
    }
  }

  private lightTouch(b: Brick, element: Element | null): void {
    const { full } = this.stats.light;
    const { x, y } = b;
    if (b.key) {
      if (!element || element === b.key) this.openSeal(b, element ?? b.key);
      else this.emit({ type: 'brickBlocked', brick: b, x, y });
    } else if (element === 'ice') this.freeze(b);
    else this.damageBrick(b, 1, element === 'energy' ? 'chain' : 'explosion', element, 5);
    if (full) this.lightBurst(b, element);
  }
  /** Each boss answers to elements in its own way; white light is whatever the part asks for */
  private lightBoss(p: BossPart, element: Element | null): void {
    if (element === 'ice') this.boss!.chilled = Math.max(this.boss!.chilled, 2.5);
    this.damageTarget(p, 1, 'light', element ?? p.lock, 5);
    if (this.stats.light.full) this.lightBurst(p, element);
  }
  private lightBurst(from: Target, element: Element | null): void {
    const { x, y } = from;
    if (!element) return;
    if (element === 'ice') this.freezeAround(x, y, 1);
    else if (element === 'fire') this.queueExplosion(x, y, 0.95, 1, 4, 0.08);
    else this.chains.push({ x, y, t: 0.05, jumps: 2, step: 0, visited: new Set<object>([from]) });
  }

  private openSeal(b: Brick, element: Element): void {
    b.key = null;
    this.loot += LIGHT.sealLoot;
    this.emit({ type: 'sealOpened', x: b.x, y: b.y, element });
    this.powers.reward(b.x, b.y);
    this.breakBrick(b, 'chain', element, false, 5);
  }

  private usePortals(b: Ball): void {
    const ps = this.level.portals;
    if (!ps || b.portalCooldown > 0) return;
    for (let i = 0; i < 2; i++) {
      const from = ps[i]!;
      if (Math.hypot(b.x - from.x, b.y - from.y) > 0.42) continue;
      const to = ps[1 - i]!;
      this.emit({ type: 'portal', x1: from.x, y1: from.y, x2: to.x, y2: to.y });
      b.x = to.x;
      b.y = to.y;
      b.portalCooldown = 0.6;
      return;
    }
  }

  private catchBall(b: Ball): boolean {
    if (this.phase === 'cleared') {
      b.vy = Math.abs(b.vy);
      return true;
    }
    if (this.barriers <= 0) return false;
    this.barriers--;
    b.vy = Math.abs(b.vy);
    b.y = ARENA.bottom + b.radius;
    this.emit({ type: 'barrier', x: b.x });
    this.build.each('onBarrier', (fn, n) => fn(this, b, n));
    return true;
  }

  // ───────────────────────── effects over time

  private explode(x: number, y: number, origin: Target | null, thermal: boolean): void {
    const f = this.stats.fire;
    const r = (thermal ? f.thermalRadius : f.radius) * this.boost;
    this.boost = 1;
    this.blast(x, y, r, thermal ? f.thermalDamage : f.damage, 0, thermal, origin, f.cross);
  }

  private blast(x: number, y: number, r: number, dmg: number, gen: number, thermal: boolean, origin: Target | null, cross: boolean): void {
    this.totals.explosions++;
    if (thermal) this.totals.thermals++;
    this.emit({ type: 'explosion', x, y, radius: r, thermal, cross });
    for (const k of this.bricks) {
      if (!k.alive || k === origin) continue;
      const inCircle = Math.hypot(k.x - x, k.y - y) <= r;
      const inCross = cross && ((Math.abs(k.x - x) < 0.6 && Math.abs(k.y - y) < r * 3) || (Math.abs(k.y - y) < 0.2 && Math.abs(k.x - x) < r * 3));
      if (cross ? inCross : inCircle) this.damageBrick(k, dmg, 'explosion', 'fire', gen);
    }
    this.damageParts((p) => p !== origin && Math.hypot(p.x - x, p.y - y) <= r + p.r, dmg, 'fire');
    this.build.each('onExplosion', (fn, n) => fn(this, x, y, { thermal, gen }, n));
  }

  private updateBlasts(dt: number): void {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]!;
      b.t -= dt;
      if (b.t > 0) continue;
      this.blasts.splice(i, 1);
      this.blast(b.x, b.y, b.r, b.dmg, b.gen, false, null, false);
    }
  }

  private startChain(x: number, y: number, origin: Target): void {
    const e = this.stats.energy;
    const visited = new Set<object>([origin]);
    const jumps = e.jumps + (this.level.biome === 'nexus' ? 1 : 0);
    this.totals.chains++;
    for (let i = 0; i < e.forks; i++) this.chains.push({ x, y, t: 0.05 + i * 0.02, jumps, step: 0, visited });
  }

  private updateChains(dt: number): void {
    const e = this.stats.energy;
    for (let i = this.chains.length - 1; i >= 0; i--) {
      const c = this.chains[i]!;
      c.t -= dt;
      if (c.t > 0) continue;
      const next = c.jumps > 0 ? this.nearestTarget(c.x, c.y, e.range, c.visited) : null;
      if (!next) {
        this.chains.splice(i, 1);
        if (c.step > 0) this.build.each('onChainEnd', (fn, n) => fn(this, c.x, c.y, n));
        continue;
      }
      this.emit({ type: 'chain', x1: c.x, y1: c.y, x2: next.x, y2: next.y });
      c.visited.add(next);
      c.x = next.x;
      c.y = next.y;
      c.t = 0.065;
      const free = e.freeThroughIce && isBrick(next) && next.frozen > 0;
      if (!free) c.jumps--;
      this.damageTarget(next, e.damage + (e.surge ? c.step : 0), 'chain', 'energy', 1);
      c.step++;
    }
  }

  private nearestTarget(x: number, y: number, range: number, skip: Set<object> | null, requiredOnly = false): Target | null {
    let best: Target | null = null;
    let d = range;
    for (const b of this.bricks) {
      if (!this.vulnerable(b) || skip?.has(b) || (requiredOnly && !BRICKS[b.type].required)) continue;
      const k = Math.hypot(b.x - x, b.y - y);
      if (k < d) { d = k; best = b; }
    }
    if (this.boss && this.phase === 'playing') {
      for (const p of this.boss.parts) {
        if (!p.active || p.role === 'armor' || skip?.has(p)) continue;
        const k = Math.hypot(p.x - x, p.y - y) - p.r;
        if (k < d) { d = k; best = p; }
      }
    }
    return best;
  }

  private updateShards(dt: number): void {
    for (const s of this.shards) {
      if (!s.alive) continue;
      s.life -= dt;
      const dx = s.vx * dt;
      const dy = s.vy * dt;
      let target: Target | null = null;
      let t = 1;
      for (const k of this.bricks) {
        if (k.alive && !k.ghost && sweepBox(s.x, s.y, dx, dy, 0.08, k.x, k.y, GRID.brickW / 2, GRID.brickH / 2, this.hit) && this.hit.t <= t) {
          t = this.hit.t;
          target = k;
        }
      }
      if (this.boss && this.phase === 'playing') {
        for (const p of this.boss.parts) {
          if (p.active && sweepCircle(s.x, s.y, dx, dy, 0.08, p.x, p.y, p.r, this.hit) && this.hit.t <= t) {
            t = this.hit.t;
            target = p;
          }
        }
      }
      s.x += dx * t;
      s.y += dy * t;
      if (target) {
        s.alive = false;
        this.damageTarget(target, s.charged && !isBrick(target) ? 0.5 : 1, 'projectile', s.element, 1);
        if (s.charged) {
          if (s.element === 'energy') this.zapNearest(target.x, target.y, 1.6);
          else if (s.element && isBrick(target) && target.alive) {
            if (s.element === 'ice') this.freeze(target);
            else this.burnAround(target.x, target.y, 0.1, 2);
          }
        }
      } else if (s.life <= 0 || s.y > ARENA.top || s.y < ARENA.bottom || Math.abs(s.x) > ARENA.right) s.alive = false;
    }
  }

  private updateBricks(dt: number): void {
    for (const b of this.bricks) {
      if (!b.alive) continue;
      if (b.frozen > 0) {
        b.frozen = Math.max(0, b.frozen - dt);
        continue; // frozen bricks don't move, blink, burn or heal
      }
      if (b.burn > 0 && (b.burnTimer -= dt) <= 0) {
        b.burn--;
        b.burnTimer = 1;
        this.damageBrick(b, 1, 'burn', 'fire', 6);
        if (!b.alive) continue;
      }
      if (b.type === 'living' && b.hp < b.maxHp && (b.timer -= dt) <= 0) {
        b.hp++;
        b.timer = SPECIAL.livingRegen;
      } else if (b.type === 'phase' && (b.timer -= dt) <= 0) {
        // Never solidify on top of a ball
        if (!b.ghost || !this.ballOver(b)) {
          b.ghost = !b.ghost;
          b.timer = b.ghost ? SPECIAL.phaseGhost : SPECIAL.phaseSolid;
        }
      } else if (b.type === 'drifter') {
        const nx = b.x + b.vx * dt;
        const half = GRID.brickW / 2;
        const wall = nx < ARENA.left + half + 0.05 || nx > ARENA.right - half - 0.05;
        const other = this.bricks.some((o) => o !== b && o.alive && Math.abs(o.y - b.y) < 0.3 && Math.abs(o.x - nx) < GRID.brickW + 0.02 && Math.sign(o.x - b.x) === Math.sign(b.vx));
        if (wall || other) b.vx = -b.vx;
        else b.x = nx;
      }
    }
    for (let i = this.respawns.length - 1; i >= 0; i--) {
      const r = this.respawns[i]!;
      if ((r.t -= dt) > 0 || this.balls.some((o) => Math.abs(o.x - r.brick.x) < 0.8 && Math.abs(o.y - r.brick.y) < 0.6)) continue;
      Object.assign(r.brick, { alive: true, hp: r.brick.maxHp, frozen: 0, burn: 0 });
      if (BRICKS[r.brick.type].required) this.requiredLeft++;
      this.respawns.splice(i, 1);
    }
  }

  private updateThreats(dt: number): void {
    const p = this.paddle;
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i]!;
      if ((t.time -= dt) > 0) continue;
      this.telegraphs.splice(i, 1);
      if (t.kind === 'beam') {
        this.beams.push({ x: t.x, width: t.width, time: 0.55 });
        this.emit({ type: 'beam', x: t.x, width: t.width });
      } else this.spawnHazard('icicle', t.x, ARENA.top - 0.3, 0, -11);
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]!;
      const n = p.disabled.length;
      const w = p.width / n;
      for (let z = 0; z < n; z++) {
        const zx = p.x - p.width / 2 + (z + 0.5) * w;
        if (Math.abs(zx - b.x) < (w + b.width) / 2 - 0.12) this.disableZone(z);
      }
      if ((b.time -= dt) <= 0) this.beams.splice(i, 1);
    }
    for (const h of this.hazards) {
      if (!h.alive) continue;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      if (Math.abs(h.x) > ARENA.right - h.r) h.vx = -h.vx;
      const dx = h.x - p.x;
      if (Math.abs(dx) < p.width / 2 + h.r * 0.7 && Math.abs(h.y - p.y) < p.height / 2 + h.r) {
        h.alive = false;
        this.disableZone(zoneAt(clamp(dx / (p.width / 2), -1, 1), p.disabled.length).index);
        this.emit({ type: 'hazardGone', x: h.x, y: h.y });
      } else if (h.y < ARENA.bottom) {
        h.alive = false;
        this.emit({ type: 'hazardGone', x: h.x, y: h.y });
      }
    }
  }

  /** A struck zone goes dark for a while: bounces there are safe but give no element. */
  private disableZone(z: number): void {
    const fresh = this.paddle.disabled[z]! <= 0;
    this.paddle.disabled[z] = PADDLE.zoneDisable;
    if (fresh) this.emit({ type: 'zoneDisabled', zone: z, x: this.paddle.x });
  }
}
