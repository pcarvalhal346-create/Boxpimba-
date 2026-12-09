import type { Fight } from '../combat/Fight';
import type { SimEvent } from '../combat/events';
import { PLAYER } from '../data/player';
import { STR } from '../data/strings.pt-PT';
import { BLOCK, DUST, Effects, HIT, MINI_STAR, SPARKLE, STAR } from '../effects/Effects';
import type { AtlasStore } from './Atlas';
import { drawText } from './BitmapFont';
import { ARENA_H, type Renderer } from './Renderer';
import { SpriteBatch, type DrawOpts } from './SpriteBatch';

const FEET_Y = 169;
/** distance of each fighter's pivot from the arena centre */
const SPREAD = 46;
const HEAD_Y = FEET_Y - 88;
const BODY_Y = FEET_Y - 60;

interface Banner {
  text: string;
  frames: number;
  big: boolean;
  colour: 0 | 1 | 2;
}

/**
 * Draws a fight: stage, fighters, effects and the in-arena HUD (CLAUDE.md VIII.1, X.6).
 * Only reads sim state and reacts to sim events; never mutates the simulation.
 */
export class FightView {
  private readonly stage: SpriteBatch;
  private readonly opp: SpriteBatch;
  private readonly player: SpriteBatch;
  private readonly fx: SpriteBatch;
  private readonly hud: SpriteBatch;
  private readonly font: SpriteBatch;
  readonly effects = new Effects();
  private t = 0;
  private cheer = 0;
  private pFlash = 0;
  private oFlash = 0;
  private oFlashR = 1;
  private oFlashG = 1;
  private oFlashB = 1;
  private oHurtZone: 'head' | 'body' = 'head';
  private oKnock = 0;
  private pKnock = 0;
  private sparkle = 0;
  private readonly banner: Banner = { text: '', frames: 0, big: true, colour: 0 };
  private readonly sub: Banner = { text: '', frames: 0, big: false, colour: 0 };
  private readonly camFlashes: { x: number; y: number; f: number }[] = [];
  private readonly o: DrawOpts = {};
  private oppName = '';
  /** hides HUD in menu/attract mode */
  showHud = true;

  constructor(
    private readonly r: Renderer,
    atlases: AtlasStore,
    oppAtlas: string,
  ) {
    this.stage = new SpriteBatch(atlases.get('stage'), 64, r.view, 0);
    this.opp = new SpriteBatch(atlases.get(oppAtlas), 4, r.view, 1);
    this.player = new SpriteBatch(atlases.get('kiko'), 4, r.view, 2);
    this.fx = new SpriteBatch(atlases.get('fx'), 256, r.view, 3);
    this.hud = new SpriteBatch(atlases.get('fx'), 128, r.view, 4);
    this.font = new SpriteBatch(atlases.get('font'), 256, r.view, 5);
    for (const b of [this.stage, this.opp, this.player, this.fx, this.hud, this.font]) r.scene.add(b.mesh);
    for (let i = 0; i < 6; i++) this.camFlashes.push({ x: 0, y: 0, f: 0 });
  }

  dispose(): void {
    for (const b of [this.stage, this.opp, this.player, this.fx, this.hud, this.font]) {
      this.r.scene.remove(b.mesh);
      b.mesh.geometry.dispose();
    }
  }

  setOpponentName(name: string): void {
    this.oppName = name.toUpperCase();
  }

  private get cx(): number {
    return Math.round(this.r.view.x / 2);
  }
  pX(): number {
    return this.cx - SPREAD;
  }
  oX(): number {
    return this.cx + SPREAD;
  }

  showBanner(text: string, frames: number, big = true, colour: 0 | 1 | 2 = 0): void {
    this.banner.text = text;
    this.banner.frames = frames;
    this.banner.big = big;
    this.banner.colour = colour;
  }

  // ---------------------------------------------------------------- events ----
  onEvent(e: SimEvent, f: Fight): void {
    const fx = this.effects;
    const ox = this.oX(),
      px = this.pX();
    switch (e.type) {
      case 'PunchLanded': {
        const body = e.s === 'bodyL' || e.s === 'bodyR';
        this.oHurtZone = body ? 'body' : 'head';
        const y = body ? BODY_Y + 4 : HEAD_Y;
        fx.spawn(HIT, 3, ox - 22, y);
        if (e.s === 'upper') {
          fx.shake(3, 10);
          fx.flash(2);
          for (let i = 0; i < 3; i++) fx.spawn(STAR, 1, ox - 10, y - 6, 0.6 + i * 0.5, -1.6 + i * 0.4, 0.08, 34);
        } else if (e.b) {
          fx.shake(2, 6);
          this.flashOpp(3, 1, 1, 1);
        } else {
          fx.shake(1, body ? 5 : 4);
          this.flashOpp(2, 1, 1, 1);
        }
        fx.sweat(ox - 8, y - 6, e.b ? 4 : 2, 1);
        this.oKnock = body ? 3 : 5;
        this.cheer = Math.max(this.cheer, e.b ? 50 : 20);
        break;
      }
      case 'PunchBlocked':
        fx.spawn(BLOCK, 3, ox - 24, e.s === 'bodyL' || e.s === 'bodyR' ? BODY_Y : HEAD_Y + 4);
        break;
      case 'StarGained':
        fx.spawn(STAR, 1, ox - 16, HEAD_Y - 10, -1.2, -1.4, 0.03, 40);
        break;
      case 'StarWindow':
        this.sparkle = 18;
        break;
      case 'OppTell':
        if (f.attack?.tell.flash) this.flashOpp(e.a, 1, 0.25, 0.2);
        break;
      case 'PlayerHit':
        fx.spawn(HIT, 3, px + 20, HEAD_Y + 6, 0, 0, 0, 0, true);
        fx.shake(2, 6);
        this.pFlash = 3;
        this.pKnock = 6;
        fx.sweat(px + 8, HEAD_Y, 3, -1);
        break;
      case 'PlayerBlocked':
        fx.spawn(BLOCK, 3, px + 22, HEAD_Y + 6);
        break;
      case 'Dodged':
        this.cheer = Math.max(this.cheer, 12);
        break;
      case 'Knockdown': {
        const x = e.who === 1 ? ox : px;
        fx.shake(4, 16);
        fx.flash(4);
        fx.spawn(DUST, 6, x - 22, FEET_Y);
        fx.spawn(DUST, 6, x + 22, FEET_Y, 0, 0, 0, 0, true);
        this.cheer = 140;
        this.showBanner(STR.arena.down, 70, true, e.who === 1 ? 0 : 2);
        break;
      }
      case 'CountTick':
        this.showBanner(String(e.a), 40, true, 1);
        break;
      case 'GetUp':
        this.showBanner('', 0);
        break;
      case 'RoundStart':
        this.showBanner(STR.arena.fight, 50, true, 0);
        break;
      case 'RoundEnd':
        this.showBanner(STR.arena.timeUp, 110, true, 1);
        break;
      case 'KO':
        this.showBanner(STR.arena.ko, 600, true, 0);
        this.cheer = 400;
        break;
      case 'TKO':
        this.showBanner(STR.arena.tko, 600, true, 0);
        this.cheer = 400;
        break;
      case 'Decision':
        this.showBanner(e.s === 'draw' ? STR.arena.draw : STR.arena.decision, 600, true, 1);
        break;
      default:
        break;
    }
  }

  private flashOpp(frames: number, r: number, g: number, b: number): void {
    this.oFlash = frames;
    this.oFlashR = r;
    this.oFlashG = g;
    this.oFlashB = b;
  }

  /** one 60 Hz cosmetic tick (called once per sim step, so hitstop freezes nothing cosmetic but fighters) */
  tick(f: Fight | null): void {
    this.t++;
    this.effects.tick();
    if (this.cheer > 0) this.cheer--;
    if (this.pFlash > 0) this.pFlash--;
    if (this.oFlash > 0) this.oFlash--;
    if (this.sparkle > 0) this.sparkle--;
    if (this.banner.frames > 0) this.banner.frames--;
    if (this.oKnock > 0 && this.t % 2 === 0) this.oKnock--;
    if (this.pKnock > 0 && this.t % 2 === 0) this.pKnock--;
    // camera flashes in the crowd: more when the crowd is excited
    const rate = this.cheer > 0 ? 0.12 : 0.015;
    for (const c of this.camFlashes) {
      if (c.f > 0) c.f--;
      else if (this.effects.rand() < rate / this.camFlashes.length) {
        c.x = Math.floor(this.effects.rand() * this.r.view.x);
        c.y = 18 + Math.floor(this.effects.rand() * 44);
        c.f = 6;
      }
    }
    if (f && f.oState === 'stunned' && this.t % 40 === 0) this.effects.sweat(this.oX() - 6, HEAD_Y - 8, 1, 1);
    if (f && f.exhausted && this.t % 50 === 0) this.effects.sweat(this.pX() + 4, HEAD_Y, 1, -1);
  }

  // ---------------------------------------------------------------- frame selection ----
  private playerFrame(f: Fight): [string, number] {
    const t = f.pTimer;
    switch (f.pState) {
      case 'punch': {
        const active = t >= f.punchAntic;
        const follow = t < f.punchAntic + f.punchActive + 7;
        if (f.punch === 'upper') {
          if (!active) return ['uppercut_0', -2];
          return follow || t < f.punchAntic + 12 ? ['uppercut_1', 8] : ['stance', 2];
        }
        if (!active) return ['stance', 0];
        if (!follow) return ['stance', 2];
        const name = f.punch === 'jabL' ? 'jab_l' : f.punch === 'jabR' ? 'jab_r' : f.punch === 'bodyL' ? 'body_l' : 'body_r';
        return [name, 8];
      }
      case 'dodgeL':
        return ['dodge_l', t < PLAYER.dodge.antic + PLAYER.dodge.active ? -12 : -6];
      case 'dodgeR':
        return ['dodge_r', t < PLAYER.dodge.antic + PLAYER.dodge.active ? -6 : -3];
      case 'block':
        return ['block', -2];
      case 'duck':
        return ['duck', -2];
      case 'hurt':
        return ['hurt', -this.pKnock];
      case 'down':
        return ['down', -14];
      case 'gettingUp':
        return ['duck', -6];
      case 'victory':
        return ['victory', 0];
      case 'defeat':
        return ['tired', -4];
      default:
        if (f.exhausted) return ['tired', 0];
        return [this.loop('kiko', 'idle'), 0];
    }
  }

  private oppFrame(f: Fight): [string, number] {
    const atk = f.attack;
    switch (f.oState) {
      case 'tell':
        if (!atk) return ['idle_0', 0];
        // jab wind-up gets an extra key pose in its first half so the tell reads at a glance
        if (atk.tellAnim === 'tell_jab' && f.oTimer < f.tellFrames * 0.45) return ['jab_wind', 4];
        return [atk.tellAnim, 4];
      case 'attack':
        return [atk ? atk.anim : 'jab', -12];
      case 'settle':
        return f.oTimer < 6 && atk ? [atk.anim, -8] : ['guard_lean', 0];
      case 'recover':
        return ['recover', 4];
      case 'stunned':
        return ['stunned', 6];
      case 'taunt':
        return ['taunt', 0];
      case 'hurt':
        return [this.oHurtZone === 'body' ? 'hurt_body' : 'hurt_head', this.oKnock + 2];
      case 'block':
        return ['block', 2];
      case 'down':
        return ['down', 6];
      case 'gettingUp':
        return ['getup', 6];
      case 'victory':
        return ['victory', 0];
      case 'defeat':
        return ['stunned', 6];
      default:
        return [this.loop('opp', 'idle'), 0];
    }
  }

  private loop(which: 'kiko' | 'opp', anim: string): string {
    const batch = which === 'kiko' ? this.player : this.opp;
    const a = batch.atlas.anims[anim];
    if (!a) return 'idle_0';
    let total = 0;
    for (const [, d] of a.frames) total += d;
    let k = this.t % total;
    for (const [name, d] of a.frames) {
      if (k < d) return name;
      k -= d;
    }
    return a.frames[0]![0];
  }

  // ---------------------------------------------------------------- draw ----
  draw(f: Fight | null): void {
    const W = this.r.view.x;
    const ex = this.effects;
    const sx = ex.shakeX,
      sy = ex.shakeY;
    const flashing = ex.flashFrames > 0;
    const o = this.o;
    o.flipX = false;
    o.tr = o.tg = o.tb = o.ta = 1;
    o.fr = ex.flashR;
    o.fg = ex.flashG;
    o.fb = ex.flashB;
    o.fa = flashing ? 0.85 : 0;
    const off = Math.round((W - 400) / 2); // 400-wide stage art, cropped on narrow screens

    // ---- stage (parallax: crowd moves 1px less than the ring on shake)
    const st = this.stage;
    st.begin();
    st.draw('backdrop', off + Math.round(sx / 2), Math.round(sy / 2), o);
    const crowdFrame = this.cheer > 0 ? (this.t >> 3) & 1 : (this.t >> 5) & 1;
    st.draw(crowdFrame ? 'crowd_1' : 'crowd_0', off + Math.round(sx / 2), 14 + Math.round(sy / 2), o);
    for (const c of this.camFlashes) if (c.f > 0) st.draw(c.f > 3 ? 'flash_0' : 'flash_1', c.x, c.y, o);
    st.draw('ring', off + sx, sy, o);
    st.draw('shadow', this.pX() + sx, FEET_Y + sy, o);
    st.draw('shadow', this.oX() + sx, FEET_Y + sy, o);
    st.end();

    // ---- fighters
    const ob = this.opp,
      pb = this.player;
    ob.begin();
    pb.begin();
    if (f) {
      const [oName, oDx] = this.oppFrame(f);
      const angry = f.brain.phase.tint === 'angry';
      o.flipX = true;
      o.tr = 1;
      o.tg = angry ? 0.82 : 1;
      o.tb = angry ? 0.8 : 1;
      if (!flashing && this.oFlash > 0 && (this.oFlash & 2) === 0) {
        o.fr = this.oFlashR;
        o.fg = this.oFlashG;
        o.fb = this.oFlashB;
        o.fa = 0.7;
      }
      ob.draw(oName, this.oX() + oDx + sx, FEET_Y + sy, o);
      o.flipX = false;
      o.tr = o.tg = o.tb = 1;
      o.fr = ex.flashR;
      o.fg = ex.flashG;
      o.fb = ex.flashB;
      o.fa = flashing ? 0.85 : 0;

      const [pName, pDx] = this.playerFrame(f);
      if (f.exhausted) {
        o.tr = 0.75;
        o.tg = 0.8;
        o.tb = 1;
      }
      if (!flashing && this.pFlash > 0) {
        o.fr = 0.95;
        o.fg = 0.15;
        o.fb = 0.15;
        o.fa = 0.65;
      }
      pb.draw(pName, this.pX() + pDx + sx, FEET_Y + sy, o);
      o.tr = o.tg = o.tb = 1;
      o.fa = flashing ? 0.85 : 0;
      o.fr = ex.flashR;
      o.fg = ex.flashG;
      o.fb = ex.flashB;
    } else {
      o.flipX = true;
      ob.draw(this.loop('opp', 'idle'), this.oX() + sx, FEET_Y + sy, o);
      o.flipX = false;
      pb.draw(this.loop('kiko', 'idle'), this.pX() + sx, FEET_Y + sy, o);
    }
    ob.end();
    pb.end();

    // ---- effects
    const b = this.fx;
    b.begin();
    if (f) {
      if (this.sparkle > 0) b.draw(SPARKLE[(18 - this.sparkle) >> 2]!, this.oX() - 14 + sx, HEAD_Y - 14 + sy);
      if (f.oState === 'stunned' || f.oState === 'defeat') {
        const cx = this.oX() + 4 + sx,
          cy = HEAD_Y - 22 + sy;
        for (let i = 0; i < 3; i++) {
          const a = this.t / 9 + (i * Math.PI * 2) / 3;
          b.draw(MINI_STAR[0], cx + Math.round(Math.cos(a) * 12), cy + Math.round(Math.sin(a) * 4));
        }
      }
    }
    ex.draw(b, sx, sy);
    b.end();

    // ---- HUD
    const h = this.hud,
      t = this.font;
    h.begin();
    t.begin();
    if (f && this.showHud) this.drawHud(f, W);
    if (f) this.drawBanners(f, W);
    h.end();
    t.end();
  }

  private drawHud(f: Fight, W: number): void {
    const h = this.hud,
      t = this.font;
    // HUD band (top 26 px, CLAUDE.md Adenda 1)
    h.drawRect('solid_n', 0, 0, W, 25);
    h.drawRect('solid_k', 0, 25, W, 1);
    // player (left)
    drawText(t, STR.arena.player, 5, 2);
    bar(h, 5, 15, f.pHealth, PLAYER.maxHealth, 'bar_p', false);
    h.draw('glove', 40, 7);
    drawText(t, String(f.stamina).padStart(2, '0'), 46, 2, false, 0, f.exhausted && (this.t & 16) ? RED : undefined);
    for (let i = 0; i < PLAYER.maxStars; i++) h.draw(i < f.stars ? 'star' : 'star_empty', 69 + i * 10, 7);
    // opponent (right)
    drawText(t, this.oppName, W - 5, 2, false, 1);
    bar(h, W - 5, 15, f.oHealth, f.data.maxHealth, 'bar_o', true);
    // centre: round + clock, score below
    const secs = f.clockSeconds;
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    drawText(t, `R${f.round} ${clock}`, W / 2, 2, false, 0.5);
    drawText(t, String(Math.max(0, f.score.player)).padStart(5, '0'), W / 2, 13, false, 0.5, GOLD);
    if (f.exhausted && f.phase === 'fight' && this.t & 16)
      drawText(t, STR.arena.exhausted, this.pX(), HEAD_Y - 44, false, 0.5, RED);
  }

  private drawBanners(f: Fight, W: number): void {
    const t = this.font;
    const cy = 30;
    if (f.phase === 'intro') {
      drawText(t, STR.arena.round(f.round), W / 2, cy, true, 0.5);
    }
    if (this.banner.frames > 0 && this.banner.text) {
      const blink = this.banner.colour === 2 && (this.t & 8) !== 0;
      drawText(t, this.banner.text, W / 2, cy, true, 0.5, blink ? RED : undefined);
    }
    if (f.phase === 'playerDown' && f.pState === 'down') {
      drawText(t, STR.arena.getUp, W / 2, cy + 26, false, 0.5);
      drawText(t, STR.arena.tap, W / 2, cy + 38, false, 0.5, (this.t & 8) !== 0 ? GOLD : undefined);
      const need = f.getUpTapsNeeded;
      bar(this.hud, W / 2 - 50, cy + 52, f.getUpTaps, need, 'bar_p', false, 25);
    }
    void ARENA_H;
  }
}

const RED: DrawOpts = { tr: 1, tg: 0.35, tb: 0.3 };
const GOLD: DrawOpts = { tr: 1, tg: 0.85, tb: 0.3 };

/** segmented bar: 4 px per segment (3 lit + 1 gap) */
function bar(b: SpriteBatch, x: number, y: number, v: number, max: number, lit: string, rightAlign: boolean, segs = 25): void {
  const filled = Math.ceil((Math.max(0, v) / max) * segs);
  for (let i = 0; i < segs; i++) {
    const sx = rightAlign ? x - (i + 1) * 4 + 1 : x + i * 4;
    b.draw(i < filled ? lit : 'bar_e', sx, y);
  }
}
