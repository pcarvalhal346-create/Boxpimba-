/**
 * Pure, deterministic fight simulation (CLAUDE.md Parte VI). No DOM, no three, no real time.
 * One call to step() = one 60 Hz frame. Same seed + same inputs => same result (see hashState()).
 */
import { Btn, type InputFrame } from '../core/input';
import { SeededRandom } from '../core/SeededRandom';
import { HITSTOP, PLAYER, RULES } from '../data/player';
import { EventQueue, Who } from './events';
import { OpponentBrain } from '../ai/OpponentBrain';
import type { AvoidAction, FighterData, OpponentAttack, PunchKind, Zone } from './types';

export type MatchPhase = 'intro' | 'fight' | 'oppDown' | 'playerDown' | 'roundEnd' | 'between' | 'over';
export type PlayerState =
  | 'idle'
  | 'punch'
  | 'dodgeL'
  | 'dodgeR'
  | 'block'
  | 'duck'
  | 'hurt'
  | 'down'
  | 'gettingUp'
  | 'victory'
  | 'defeat';
export type OppState =
  | 'idle'
  | 'tell'
  | 'attack'
  | 'settle'
  | 'recover'
  | 'stunned'
  | 'taunt'
  | 'hurt'
  | 'block'
  | 'down'
  | 'gettingUp'
  | 'victory'
  | 'defeat';
export type ResultMethod = 'KO' | 'TKO' | 'DEC' | 'DRAW';

const PUNCH_BITS: [number, PunchKind][] = [
  [Btn.JabL, 'jabL'],
  [Btn.JabR, 'jabR'],
  [Btn.BodyL, 'bodyL'],
  [Btn.BodyR, 'bodyR'],
  [Btn.Upper, 'upper'],
];

export interface FightOptions {
  seed: number;
  /** training options (CLAUDE.md X.1) */
  infiniteHealth?: boolean;
  singleRound?: boolean;
}

export interface FightStats {
  thrown: number;
  landed: number;
  counters: number;
  starsGained: number;
  starsUsed: number;
  knockdownsDealt: number;
  knockdownsTaken: number;
  damageTaken: number;
  instantKOs: string[];
}

export class Fight {
  readonly data: FighterData;
  readonly rng: SeededRandom;
  readonly events = new EventQueue();
  readonly brain: OpponentBrain;
  readonly opts: FightOptions;

  frame = 0;
  phase: MatchPhase = 'intro';
  phaseTimer = 0;
  round = 1;
  /** frames elapsed in the current round while fighting */
  clock = 0;
  hitstop = 0;

  // ---- player ----
  pState: PlayerState = 'idle';
  pTimer = 0;
  pHealth: number = PLAYER.maxHealth;
  stamina: number = PLAYER.maxStamina;
  exhausted = false;
  stars = 0;
  punch: PunchKind = 'jabL';
  punchAntic = 0;
  punchActive = 0;
  punchRecovery = 0;
  punchResolved = false;
  lastJabHand: PunchKind | null = null;
  lastJabFrame = -999;
  buffer = 0;
  bufferAge = 0;
  lastBlockPress = -999;
  framesSinceHit = 0;
  upperStars = 0;
  getUpTaps = 0;

  // ---- opponent ----
  oState: OppState = 'idle';
  oTimer = 0;
  oHealth: number;
  attack: OpponentAttack | null = null;
  tellFrames = 0;
  openFrames = 0;
  stunFrames = 0;
  stunHits = 0;
  tauntFrames = 0;
  tauntStarGiven = false;
  windowHits = 0;
  blockedTimes: number[] = [0, 0, 0, 0];
  blockedIdx = 0;

  // ---- match ----
  count = 0;
  countTimer = 0;
  getUpAt = 0;
  kdRound = { player: 0, opp: 0 };
  kdTotal = { player: 0, opp: 0 };
  score = { player: 0, opp: 0 };
  incentiveUsed = false;
  result: { winner: 'player' | 'opponent' | 'draw'; method: ResultMethod } | null = null;
  readonly stats: FightStats = {
    thrown: 0,
    landed: 0,
    counters: 0,
    starsGained: 0,
    starsUsed: 0,
    knockdownsDealt: 0,
    knockdownsTaken: 0,
    damageTaken: 0,
    instantKOs: [],
  };

  constructor(data: FighterData, opts: FightOptions) {
    this.data = data;
    this.opts = opts;
    this.rng = new SeededRandom(opts.seed);
    this.oHealth = data.maxHealth;
    this.brain = new OpponentBrain(this);
  }

  get roundFrames(): number {
    return (RULES.roundClockSeconds / RULES.clockSpeed) * 60;
  }
  get totalRounds(): number {
    return this.opts.singleRound ? 1 : RULES.rounds;
  }
  /** displayed clock seconds (counts up 0:00 -> 3:00 at clockSpeed) */
  get clockSeconds(): number {
    return Math.min(RULES.roundClockSeconds, Math.floor((this.clock * RULES.clockSpeed) / 60));
  }

  // =====================================================================================
  step(input: InputFrame): void {
    this.events.reset();
    this.frame++;
    switch (this.phase) {
      case 'intro':
        if (++this.phaseTimer >= RULES.introFrames) this.startRound();
        break;
      case 'fight':
        this.stepFight(input);
        break;
      case 'oppDown':
        this.stepOppDown();
        break;
      case 'playerDown':
        this.stepPlayerDown(input);
        break;
      case 'roundEnd':
        if (++this.phaseTimer >= RULES.roundEndFrames) this.afterRound();
        break;
      case 'between':
        this.stepBetween(input);
        break;
      case 'over':
        this.phaseTimer++;
        break;
    }
  }

  private startRound(): void {
    this.phase = 'fight';
    this.phaseTimer = 0;
    this.clock = 0;
    this.kdRound.player = 0;
    this.kdRound.opp = 0;
    this.stamina = PLAYER.maxStamina;
    this.exhausted = false;
    this.setP('idle');
    this.setO('idle');
    this.brain.reset();
    this.events.push('RoundStart', Who.Player, this.round);
    this.events.push('Bell', Who.Player, 1);
  }

  private stepFight(input: InputFrame): void {
    // input is sampled even during hitstop so presses are buffered, never lost
    this.collectInput(input);
    if (this.hitstop > 0) {
      this.hitstop--;
      return;
    }
    this.clock++;
    this.framesSinceHit++;
    if (this.framesSinceHit % PLAYER.staminaRegenFrames === 0) this.gainStamina(1);
    this.updatePlayer(input);
    this.updateOpponent();
    if (this.phase === 'fight' && this.clock >= this.roundFrames) {
      this.phase = 'roundEnd';
      this.phaseTimer = 0;
      this.setP('idle');
      this.setO('idle');
      this.events.push('RoundEnd', Who.Player, this.round);
      this.events.push('Bell', Who.Player, 3);
    }
  }

  // ------------------------------------------------------------------ player input ----
  private collectInput(input: InputFrame): void {
    let p = input.pressed;
    if (p & Btn.Block) {
      if (this.frame - this.lastBlockPress <= PLAYER.duckDoubleTapFrames) {
        // double tap => duck command (encoded as both block bits handled below)
        this.buffer = Btn.Block | Btn.Skip; // Skip bit reused internally as "duck" marker
        this.bufferAge = 0;
        this.lastBlockPress = -999;
        p &= ~Btn.Block;
      } else this.lastBlockPress = this.frame;
    }
    // defence has priority over attack in the same frame
    const defence = p & (Btn.DodgeL | Btn.DodgeR | Btn.Block);
    const attack = p & (Btn.JabL | Btn.JabR | Btn.BodyL | Btn.BodyR | Btn.Upper);
    if (defence) {
      this.buffer = defence & Btn.DodgeL ? Btn.DodgeL : defence & Btn.DodgeR ? Btn.DodgeR : Btn.Block;
      this.bufferAge = 0;
    } else if (attack) {
      for (const [bit] of PUNCH_BITS)
        if (attack & bit) {
          this.buffer = bit;
          break;
        }
      this.bufferAge = 0;
    } else if (this.buffer) {
      if (++this.bufferAge > PLAYER.inputBufferFrames) this.buffer = 0;
    }
  }

  private canAct(): boolean {
    return this.pState === 'idle' || (this.pState === 'block' && this.pTimer >= PLAYER.block.antic);
  }

  private updatePlayer(input: InputFrame): void {
    this.pTimer++;
    // consume buffered command when free
    if (this.buffer && this.canAct()) {
      const cmd = this.buffer;
      this.buffer = 0;
      this.startCommand(cmd);
    }
    switch (this.pState) {
      case 'punch': {
        const t = this.pTimer;
        if (!this.punchResolved && t >= this.punchAntic) {
          this.punchResolved = true;
          this.resolvePunch();
        }
        if (t >= this.punchAntic + this.punchActive + this.punchRecovery) this.setP('idle');
        break;
      }
      case 'dodgeL':
      case 'dodgeR':
        if (this.pTimer >= PLAYER.dodge.antic + PLAYER.dodge.active + PLAYER.dodge.recovery) this.setP('idle');
        break;
      case 'duck':
        if (this.pTimer >= PLAYER.duck.antic + PLAYER.duck.active + PLAYER.duck.recovery) this.setP('idle');
        break;
      case 'block':
        if (!(input.held & Btn.Block) && this.pTimer >= PLAYER.block.antic) this.setP('idle');
        break;
      case 'hurt':
        if (this.pTimer >= PLAYER.hurtFrames) this.setP('idle');
        break;
      default:
        break;
    }
  }

  private startCommand(cmd: number): void {
    if (cmd === (Btn.Block | Btn.Skip)) return this.setP('duck');
    if (cmd === Btn.DodgeL) return this.setP('dodgeL');
    if (cmd === Btn.DodgeR) return this.setP('dodgeR');
    if (cmd === Btn.Block) return this.setP('block');
    if (this.exhausted) return; // exhausted: cannot attack, only defend
    let kind: PunchKind | null = null;
    for (const [bit, k] of PUNCH_BITS) if (cmd === bit) kind = k;
    if (!kind) return;
    if (kind === 'upper' && this.stars <= 0) return;
    this.punch = kind;
    this.punchResolved = false;
    if (kind === 'upper') {
      this.punchAntic = PLAYER.upper.antic;
      this.punchActive = PLAYER.upper.active;
      this.punchRecovery = PLAYER.upper.recovery;
      this.upperStars = this.stars;
      this.stats.starsUsed += this.stars;
      this.stars = 0;
    } else if (kind === 'jabL' || kind === 'jabR') {
      // alternating hands is faster than repeating the same hand: rewards rhythm, not spam
      const alt = this.lastJabHand && this.lastJabHand !== kind && this.frame - this.lastJabFrame < 40;
      this.punchAntic = PLAYER.jab.antic - (alt ? PLAYER.jab.alternateBonus : 0);
      this.punchActive = PLAYER.jab.active;
      this.punchRecovery = PLAYER.jab.recovery;
      this.lastJabHand = kind;
      this.lastJabFrame = this.frame;
    } else {
      this.punchAntic = PLAYER.body.antic;
      this.punchActive = PLAYER.body.active;
      this.punchRecovery = PLAYER.body.recovery;
    }
    this.stats.thrown++;
    this.setP('punch');
    this.events.push('PunchThrown', Who.Player, 0, 0, kind);
  }

  // ------------------------------------------------------------------ punch resolution ----
  private resolvePunch(): void {
    const kind = this.punch;
    const zone: Zone = kind === 'bodyL' || kind === 'bodyR' ? 'body' : 'head';
    const o = this.oState;
    const isUpper = kind === 'upper';
    const baseDamage = isUpper
      ? PLAYER.upper.damage[Math.min(3, this.upperStars)]!
      : zone === 'body'
        ? PLAYER.body.damage
        : PLAYER.jab.damage;

    if (o === 'down' || o === 'gettingUp' || o === 'victory' || o === 'defeat') return;

    if (o === 'stunned') {
      if (this.stunHits < this.data.flurry.maxHits || isUpper) {
        this.stunHits++;
        return this.landHit(kind, zone, baseDamage, false);
      }
      return this.blocked(kind);
    }
    if (o === 'taunt') {
      // secret instant knockdown (data-driven)
      const ko = this.data.instantKnockdowns.find((k) => k.when === 'taunting' && (k.punch === kind || (k.punch === 'upper' && isUpper)));
      if (ko && isUpper) {
        if (!this.stats.instantKOs.includes(ko.id)) this.stats.instantKOs.push(ko.id);
        this.landHit(kind, zone, baseDamage, true, true);
        return;
      }
      if (!this.tauntStarGiven) {
        this.tauntStarGiven = true;
        this.gainStar();
      }
      return this.landHit(kind, zone, baseDamage, false);
    }
    if (o === 'recover' || o === 'hurt') {
      if (this.windowHits < 3 || isUpper) {
        this.windowHits++;
        return this.landHit(kind, zone, baseDamage, false);
      }
      return this.blocked(kind);
    }
    if (o === 'tell' && this.attack) {
      const cw = this.attack.counterWindow;
      const scale = this.tellFrames / this.attack.tell.frames;
      if (cw && this.oTimer >= Math.floor(cw.from * scale) && this.oTimer <= Math.ceil(cw.to * scale) && cw.zones.includes(zone)) {
        // COUNTER: interrupts the attack, x1.5 damage, opens a flurry
        this.stats.counters++;
        this.score.player += PLAYER.score.counter;
        if (cw.starReward) this.gainStar();
        this.events.push('Counter', Who.Player, 0, 0, kind);
        const dmg = Math.round(baseDamage * PLAYER.counterMultiplier);
        this.landHit(kind, zone, dmg, true, !!cw.instantKnockdown);
        if (this.phase === 'fight' && this.oState !== 'down') {
          this.setO('stunned');
          this.stunFrames = this.data.flurry.stunFrames;
          this.stunHits = 0;
        }
        return;
      }
    }
    // idle / guard / attack / settle / block / tell outside window => blocked
    this.blocked(kind);
  }

  private landHit(kind: PunchKind, zone: Zone, base: number, counter: boolean, instantKO = false): void {
    const isUpper = kind === 'upper';
    const dmg = Math.max(1, Math.round(base * this.data.vulnerability[zone]));
    this.oHealth = Math.max(0, this.oHealth - dmg);
    this.stats.landed++;
    this.score.player += isUpper ? PLAYER.score.upperPerStar * this.upperStars : PLAYER.score.hit;
    this.events.push('PunchLanded', Who.Player, dmg, counter ? 1 : 0, kind);
    if (isUpper) this.events.push('StarUppercut', Who.Player, this.upperStars);
    const hs = isUpper ? HITSTOP.upper : counter ? HITSTOP.counter : zone === 'body' ? HITSTOP.body : HITSTOP.jab;
    this.addHitstop(hs);
    if (this.oHealth <= 0 || instantKO) return this.knockdownOpponent();
    if (this.oState !== 'stunned') {
      if (this.oState === 'recover' || this.oState === 'hurt' || this.oState === 'taunt') {
        // keep the remaining punish window running while flinching
        this.setO('hurt');
      } else this.setO('hurt');
    }
  }

  private blocked(kind: PunchKind): void {
    this.punchRecovery += PLAYER.blockedPunchExtraRecovery;
    this.loseStamina(PLAYER.stamina.punchBlocked);
    this.events.push('PunchBlocked', Who.Player, 0, 0, kind);
    this.addHitstop(HITSTOP.block);
    if (this.oState === 'idle' || this.oState === 'block' || this.oState === 'settle') this.setO('block');
    // anti-mashing: N blocked punches inside the window => guaranteed punish attack
    this.blockedTimes[this.blockedIdx++ % this.blockedTimes.length] = this.frame;
    let recent = 0;
    for (const t of this.blockedTimes) if (t > 0 && this.frame - t <= PLAYER.mash.window) recent++;
    if (recent >= PLAYER.mash.count) {
      this.blockedTimes.fill(0);
      this.brain.forcePunish(this.frame + this.data.reactionFrames);
      this.events.push('MashPunish', Who.Opponent);
    }
  }

  // ------------------------------------------------------------------ opponent ----
  private updateOpponent(): void {
    this.oTimer++;
    switch (this.oState) {
      case 'idle':
        this.brain.think();
        break;
      case 'block':
        if (this.oTimer >= 12) this.setO('idle');
        break;
      case 'tell': {
        if (this.attack?.counterWindow?.starReward) {
          const scale = this.tellFrames / this.attack.tell.frames;
          if (this.oTimer === Math.floor(this.attack.counterWindow.from * scale))
            this.events.push('StarWindow', Who.Opponent, 0, 0, this.attack.id);
        }
        if (this.oTimer >= this.tellFrames) {
          this.setO('attack');
          this.events.push('OppAttack', Who.Opponent, 0, 0, this.attack!.id);
          this.resolveAttack();
        }
        break;
      }
      case 'attack':
        if (this.oTimer >= this.attack!.active) {
          this.setO('settle');
        }
        break;
      case 'settle':
        if (this.oTimer >= this.attack!.recovery) this.setO('idle');
        break;
      case 'recover':
        if (--this.openFrames <= 0) this.setO('idle');
        break;
      case 'hurt':
        this.openFrames--;
        if (this.oTimer >= 14) {
          if (this.openFrames > 0) this.setO('recover');
          else this.setO('idle');
        }
        break;
      case 'stunned':
        if (--this.stunFrames <= 0 || this.stunHits >= this.data.flurry.maxHits) this.setO('block');
        break;
      case 'taunt':
        if (this.oTimer >= this.tauntFrames) this.setO('idle');
        break;
      default:
        break;
    }
  }

  /** called by the brain */
  beginAttack(id: string): void {
    const atk = this.data.attacks[id];
    if (!atk) throw new Error(`unknown attack ${id}`);
    this.attack = atk;
    this.tellFrames = Math.max(6, Math.round(atk.tell.frames * this.brain.tellScale()));
    this.setO('tell');
    this.events.push('OppTell', Who.Opponent, this.tellFrames, 0, id);
  }
  beginTaunt(frames: number): void {
    this.tauntFrames = frames;
    this.tauntStarGiven = false;
    this.setO('taunt');
    this.events.push('OppTaunt', Who.Opponent, frames);
  }
  beginOpen(frames: number): void {
    this.openFrames = frames;
    this.windowHits = 0;
    this.setO('recover');
  }

  private playerAvoids(atk: OpponentAttack): AvoidAction | null {
    const t = this.pTimer;
    const s = this.pState;
    const dodgeActive = t >= PLAYER.dodge.antic && t < PLAYER.dodge.antic + PLAYER.dodge.active;
    if (s === 'dodgeL' && dodgeActive && atk.avoid.includes('dodgeLeft')) return 'dodgeLeft';
    if (s === 'dodgeR' && dodgeActive && atk.avoid.includes('dodgeRight')) return 'dodgeRight';
    if (s === 'duck' && t >= PLAYER.duck.antic && t < PLAYER.duck.antic + PLAYER.duck.active && atk.avoid.includes('duck'))
      return 'duck';
    if (s === 'block' && t >= PLAYER.block.antic && atk.avoid.includes('block') && !atk.guardBreak) return 'block';
    return null;
  }

  private resolveAttack(): void {
    const atk = this.attack!;
    const how = this.playerAvoids(atk);
    if (how === 'block') {
      const chip = atk.chipOnBlock;
      this.damagePlayer(chip);
      this.loseStamina(PLAYER.stamina.blockedHit);
      this.events.push('PlayerBlocked', Who.Player, chip, 0, atk.id);
      this.addHitstop(HITSTOP.block);
      // a block opens a shorter punish window than a dodge: dodging is the better read
      this.beginOpen(Math.round(atk.punishWindow * 0.5));
      return;
    }
    if (how) {
      this.events.push('Dodged', Who.Player, 0, 0, how);
      this.gainStamina(1);
      this.beginOpen(atk.punishWindow);
      return;
    }
    // hit
    if (this.opts.infiniteHealth) this.pHealth = PLAYER.maxHealth;
    this.damagePlayer(atk.damage);
    this.score.opp += 20;
    this.framesSinceHit = 0;
    this.loseStamina(PLAYER.stamina.hitTaken);
    if (this.stars > 0) {
      this.stars--;
      this.events.push('StarLost', Who.Player, this.stars);
    }
    this.events.push('PlayerHit', Who.Player, atk.damage, 0, atk.id);
    this.addHitstop(HITSTOP.playerHit);
    this.buffer = 0;
    if (this.pHealth <= 0 || atk.knockdownOnHit) this.knockdownPlayer();
    else this.setP('hurt');
  }

  private damagePlayer(d: number): void {
    if (this.opts.infiniteHealth) return;
    this.pHealth = Math.max(0, this.pHealth - d);
    this.stats.damageTaken += d;
  }

  // ------------------------------------------------------------------ resources ----
  private gainStar(): void {
    if (this.stars >= PLAYER.maxStars) return;
    this.stars++;
    this.stats.starsGained++;
    this.score.player += PLAYER.score.star;
    this.events.push('StarGained', Who.Player, this.stars);
  }
  private loseStamina(n: number): void {
    if (this.exhausted) return;
    this.stamina = Math.max(0, this.stamina - n);
    if (this.stamina === 0) {
      this.exhausted = true;
      this.events.push('Exhausted', Who.Player);
    }
  }
  private gainStamina(n: number): void {
    this.stamina = Math.min(PLAYER.maxStamina, this.stamina + n);
    if (this.exhausted && this.stamina >= PLAYER.exhaustedRecoverTo) {
      this.exhausted = false;
      this.events.push('Recovered', Who.Player);
    }
  }
  private addHitstop(n: number): void {
    this.hitstop = Math.max(this.hitstop, n);
    this.events.push('HitStop', Who.Player, n);
  }

  // ------------------------------------------------------------------ knockdowns ----
  private knockdownOpponent(): void {
    this.kdRound.opp++;
    this.kdTotal.opp++;
    this.stats.knockdownsDealt++;
    this.score.player += PLAYER.score.knockdown;
    this.setO('down');
    this.setP('idle');
    this.buffer = 0;
    this.phase = 'oppDown';
    this.phaseTimer = 0;
    this.count = 0;
    this.countTimer = 0;
    this.addHitstop(HITSTOP.knockdown);
    this.events.push('Knockdown', Who.Opponent, this.kdTotal.opp);
    const idx = Math.min(this.kdTotal.opp - 1, this.data.getUpCount.length - 1);
    const base = this.data.getUpCount[idx]!;
    this.getUpAt = base >= 11 ? 11 : Math.max(2, Math.min(9, base + this.rng.int(-1, 1)));
  }

  private stepOppDown(): void {
    this.phaseTimer++;
    if (this.hitstop > 0) {
      this.hitstop--;
      return;
    }
    if (this.oState === 'gettingUp') {
      if (++this.oTimer >= 40) {
        this.phase = 'fight';
        this.setO('idle');
        this.brain.reset();
      }
      return;
    }
    if (this.kdRound.opp >= RULES.tkoKnockdownsPerRound) {
      if (this.phaseTimer >= RULES.knockdownFreezeFrames) this.finish('player', 'TKO');
      return;
    }
    if (this.phaseTimer < RULES.knockdownFreezeFrames) return;
    if (++this.countTimer >= RULES.countIntervalFrames) {
      this.countTimer = 0;
      this.count++;
      this.events.push('CountTick', Who.Opponent, this.count);
      if (this.count >= this.getUpAt && this.getUpAt <= 9) {
        const idx = Math.min(this.kdTotal.opp - 1, this.data.getUpHealth.length - 1);
        this.oHealth = Math.max(1, Math.round(this.data.maxHealth * this.data.getUpHealth[idx]!));
        this.setO('gettingUp');
        this.events.push('GetUp', Who.Opponent, this.count);
      } else if (this.count >= 10) this.finish('player', 'KO');
    }
  }

  private knockdownPlayer(): void {
    this.kdRound.player++;
    this.kdTotal.player++;
    this.stats.knockdownsTaken++;
    this.score.player += PLAYER.score.knockedDown;
    this.score.opp += 100;
    this.setP('down');
    this.setO('taunt');
    this.tauntFrames = 99999;
    this.phase = 'playerDown';
    this.phaseTimer = 0;
    this.count = 0;
    this.countTimer = 0;
    this.getUpTaps = 0;
    this.buffer = 0;
    this.addHitstop(HITSTOP.knockdown);
    this.events.push('Knockdown', Who.Player, this.kdTotal.player);
  }

  get getUpTapsNeeded(): number {
    return PLAYER.getUpTaps[Math.min(this.kdTotal.player - 1, PLAYER.getUpTaps.length - 1)]!;
  }

  private stepPlayerDown(input: InputFrame): void {
    this.phaseTimer++;
    if (this.hitstop > 0) {
      this.hitstop--;
      return;
    }
    if (this.pState === 'gettingUp') {
      if (++this.pTimer >= 30) {
        this.phase = 'fight';
        this.setP('idle');
        this.setO('idle');
        this.brain.reset();
      }
      return;
    }
    if (this.kdRound.player >= RULES.tkoKnockdownsPerRound) {
      if (this.phaseTimer >= RULES.knockdownFreezeFrames) this.finish('opponent', 'TKO');
      return;
    }
    if (this.phaseTimer < RULES.knockdownFreezeFrames) return;
    // every pressed button is a "tap" towards getting up
    let p = input.pressed & ~(Btn.Skip | Btn.Incentive);
    while (p) {
      if (p & 1) {
        this.getUpTaps++;
        this.events.push('GetUpTap', Who.Player, this.getUpTaps, this.getUpTapsNeeded);
      }
      p >>>= 1;
    }
    if (this.getUpTaps >= this.getUpTapsNeeded) {
      // faster get-up => more health
      this.pHealth = Math.min(PLAYER.maxHealth, Math.max(this.pHealth, 20 + (9 - this.count) * 6));
      this.setP('gettingUp');
      this.events.push('GetUp', Who.Player, this.count);
      return;
    }
    if (++this.countTimer >= RULES.countIntervalFrames) {
      this.countTimer = 0;
      this.count++;
      this.events.push('CountTick', Who.Player, this.count);
      if (this.count >= 10) this.finish('opponent', 'KO');
    }
  }

  // ------------------------------------------------------------------ rounds / result ----
  private afterRound(): void {
    if (this.round >= this.totalRounds) return this.decision();
    this.phase = 'between';
    this.phaseTimer = 0;
    this.pHealth = Math.min(
      PLAYER.maxHealth,
      Math.round(this.pHealth + (PLAYER.maxHealth - this.pHealth) * RULES.playerRegenBetweenRounds),
    );
    this.oHealth = Math.min(
      this.data.maxHealth,
      Math.round(this.oHealth + (this.data.maxHealth - this.oHealth) * this.data.healthRegenBetweenRounds),
    );
  }

  private stepBetween(input: InputFrame): void {
    this.phaseTimer++;
    if (input.pressed & Btn.Incentive && !this.incentiveUsed) {
      this.incentiveUsed = true;
      this.pHealth = Math.min(PLAYER.maxHealth, this.pHealth + RULES.incentiveHealth);
      this.events.push('Incentive', Who.Player, this.pHealth);
    }
    const skip = input.pressed & Btn.Skip && this.phaseTimer >= RULES.betweenRoundsMinFrames;
    if (skip || this.phaseTimer >= RULES.betweenRoundsFrames) {
      this.round++;
      this.startRound();
    }
  }

  private decision(): void {
    const p = this.score.player,
      o = this.score.opp;
    let winner: 'player' | 'opponent' | 'draw' = p > o ? 'player' : o > p ? 'opponent' : 'draw';
    if (winner === 'player' && !this.data.canWinByDecision) winner = 'opponent';
    this.events.push('Decision', Who.Player, p, o, winner);
    this.finish(winner, winner === 'draw' ? 'DRAW' : 'DEC');
  }

  private finish(winner: 'player' | 'opponent' | 'draw', method: ResultMethod): void {
    this.result = { winner, method };
    this.phase = 'over';
    this.phaseTimer = 0;
    if (winner === 'player') {
      this.setP('victory');
      if (this.oState !== 'down') this.setO('defeat');
    } else if (winner === 'opponent') {
      if (this.pState !== 'down') this.setP('defeat');
      this.setO('victory');
    }
    if (method === 'KO') this.events.push('KO', winner === 'player' ? Who.Opponent : Who.Player);
    if (method === 'TKO') this.events.push('TKO', winner === 'player' ? Who.Opponent : Who.Player);
    this.events.push('Bell', Who.Player, 5);
    this.events.push('FightOver', Who.Player, 0, 0, `${winner}:${method}`);
  }

  // ------------------------------------------------------------------ helpers ----
  private setP(s: PlayerState): void {
    this.pState = s;
    this.pTimer = 0;
  }
  setO(s: OppState): void {
    this.oState = s;
    this.oTimer = 0;
    if (s === 'recover') this.windowHits = Math.min(this.windowHits, 3);
  }

  /** FNV-1a hash over the full mutable state (determinism tests / replays). */
  hashState(): number {
    const parts = [
      this.frame,
      this.phase,
      this.round,
      this.clock,
      this.pState,
      this.pTimer,
      this.pHealth,
      this.stamina,
      this.stars,
      this.oState,
      this.oTimer,
      this.oHealth,
      this.score.player,
      this.score.opp,
      this.rng.state,
      this.count,
      this.hitstop,
    ].join('|');
    let h = 0x811c9dc5;
    for (let i = 0; i < parts.length; i++) {
      h ^= parts.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }
}
