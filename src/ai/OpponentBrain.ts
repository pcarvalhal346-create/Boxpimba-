/**
 * Pattern executor on top of the opponent state machine (CLAUDE.md VII.1).
 * Deterministic: choices only through the fight's SeededRandom; never reads the player's future input
 * and reacts to mashing only after reactionFrames.
 */
import type { Fight } from '../combat/Fight';
import type { Pattern, Phase } from '../combat/types';

export class OpponentBrain {
  private pattern: Pattern | null = null;
  private stepIdx = 0;
  private waitLeft = -1;
  private punishAt = -1;
  phaseIdx = 0;

  constructor(private readonly fight: Fight) {}

  reset(): void {
    this.pattern = null;
    this.stepIdx = 0;
    this.waitLeft = -1;
  }

  forcePunish(atFrame: number): void {
    if (this.punishAt < 0) this.punishAt = atFrame;
  }

  get phase(): Phase {
    return this.fight.data.phases[this.phaseIdx]!;
  }

  tellScale(): number {
    // later rounds are slightly faster (CLAUDE.md I.3 phases)
    return this.phase.tellScale * (this.fight.round >= 3 ? 0.9 : 1);
  }

  private updatePhase(): void {
    const f = this.fight;
    const hp = (f.oHealth / f.data.maxHealth) * 100;
    let idx = 0;
    f.data.phases.forEach((p, i) => {
      if (hp <= p.healthBelow && f.round >= p.minRound) idx = i;
    });
    if (idx !== this.phaseIdx) {
      this.phaseIdx = idx;
      this.reset();
      f.events.push('PhaseChange', 1, idx, 0, this.phase.id);
    }
  }

  /** Called every simulation frame while the opponent is idle. */
  think(): void {
    const f = this.fight;
    this.updatePhase();
    if (this.punishAt >= 0 && f.frame >= this.punishAt) {
      this.punishAt = -1;
      this.reset();
      f.beginAttack(f.data.punishAttack);
      return;
    }
    if (!this.pattern) {
      const ps = this.phase.patterns;
      this.pattern = ps[f.rng.weighted(ps.map((p) => p.weight))]!;
      this.stepIdx = 0;
      this.waitLeft = -1;
    }
    const step = this.pattern.steps[this.stepIdx];
    if (!step) {
      this.pattern = null;
      return;
    }
    switch (step.kind) {
      case 'wait':
        if (this.waitLeft < 0) this.waitLeft = f.rng.int(step.min, step.max);
        if (--this.waitLeft <= 0) {
          this.waitLeft = -1;
          this.stepIdx++;
        }
        return;
      case 'attack':
        this.stepIdx++;
        f.beginAttack(step.id);
        return;
      case 'taunt':
        this.stepIdx++;
        f.beginTaunt(step.frames);
        return;
      case 'open':
        this.stepIdx++;
        f.beginOpen(step.frames);
        return;
    }
  }
}
