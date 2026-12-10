import type { Difficulty, SpellKey } from '../types';

/**
 * Boss mode's rules, as the public page describes Hyperion's fight: nine spells
 * on keys 1 to 9, six dashes that come back, and a best time per difficulty.
 * There is no score and no grade — the page keeps a time, not points.
 */

/** `his` multiplies the damage he deals, `yours` the damage he takes. */
export const BOSS_DIFFICULTY: Record<Difficulty, { his: number; yours: number }> = {
  easy: { his: 0.3, yours: 2.5 },
  normal: { his: 0.6, yours: 1.5 },
  hard: { his: 1, yours: 1 },
};

/** `air` is the refill while the wizard is off the ground; `rest` is the pause after a dash. */
export const BOSS_DASHES = {
  most: 6,
  fill: 2.2,
  air: 4.8,
  rest: 0.6,
} as const;

export const BOSS_HEALTH = 1000;

const LEVEL_KEY = 'qingming.boss.level';
const BESTS_KEY = 'qingming.boss.best';
const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

export type BossBests = Partial<Record<Difficulty, number>>;

export interface BossFightResult {
  difficulty: Difficulty;
  victory: boolean;
  /** Fight length in seconds. */
  elapsed: number;
  /** Best seconds for this difficulty after this fight; `null` when there is no record yet. */
  bestTime: number | null;
  isNewBest: boolean;
  damageTaken: number;
}

export function loadDifficulty(): Difficulty {
  try {
    const raw = localStorage.getItem(LEVEL_KEY);
    return raw === 'easy' || raw === 'normal' || raw === 'hard' ? raw : 'normal';
  } catch {
    return 'normal';
  }
}

export function saveDifficulty(difficulty: Difficulty): void {
  try {
    localStorage.setItem(LEVEL_KEY, difficulty);
  } catch {
    // storage can be full or blocked; the choice still holds for this session
  }
}

export function loadBests(): BossBests {
  try {
    const raw = localStorage.getItem(BESTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const bests: BossBests = {};
    for (const d of DIFFICULTIES) {
      const v = parsed[d];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) bests[d] = v;
    }
    return bests;
  } catch {
    return {};
  }
}

function saveBests(bests: BossBests): void {
  try {
    localStorage.setItem(BESTS_KEY, JSON.stringify(bests));
  } catch {
    // ignore storage errors
  }
}

export function bestTime(difficulty: Difficulty): number | null {
  return loadBests()[difficulty] ?? null;
}

export class BossFightSession {
  active = false;
  difficulty: Difficulty = loadDifficulty();
  /** Seconds the fight has run, in real time. */
  elapsed = 0;
  damageTaken = 0;

  /** Dash charges left; the game copies this onto the rig and the HUD draws it. */
  dashes: number = BOSS_DASHES.most;
  readonly maxDashes: number = BOSS_DASHES.most;
  /** 0..1 of the charge that is coming back. */
  dashFill = 0;

  private restLeft = 0;
  private grounded = true;

  start(difficulty: Difficulty): void {
    this.active = true;
    this.difficulty = difficulty;
    saveDifficulty(difficulty);
    this.elapsed = 0;
    this.damageTaken = 0;
    this.dashes = this.maxDashes;
    this.dashFill = 0;
    this.restLeft = 0;
    this.grounded = true;
  }

  stop(): void {
    this.active = false;
  }

  update(realDt: number, timeStopped: boolean): void {
    if (!this.active) return;
    this.elapsed += realDt;
    // Time Stop freezes the world, and the dashes he gives you with it.
    if (timeStopped) return;

    if (this.dashes >= this.maxDashes) {
      this.dashFill = 0;
      return;
    }
    if (this.restLeft > 0) {
      this.restLeft = Math.max(0, this.restLeft - realDt);
      return;
    }
    const perCharge = this.grounded ? BOSS_DASHES.fill : BOSS_DASHES.air;
    this.dashFill += realDt / perCharge;
    while (this.dashFill >= 1 && this.dashes < this.maxDashes) {
      this.dashes++;
      this.dashFill -= 1;
    }
    if (this.dashes >= this.maxDashes) this.dashFill = 0;
  }

  /** The game calls this before a dash; `false` means there is no charge to spend. */
  spendDash(): boolean {
    if (!this.active) return true;
    if (this.dashes <= 0) return false;
    this.dashes--;
    this.restLeft = BOSS_DASHES.rest;
    return true;
  }

  /** Dash charges come back slower in the air. */
  setGrounded(grounded: boolean): void {
    this.grounded = grounded;
  }

  /** The fight has no spell limits: every one of the nine is always castable. */
  canCast(_key: SpellKey, _timeStopped: boolean): boolean {
    return true;
  }

  /** Kept for API compatibility; nothing is limited, so nothing is recorded. */
  recordCast(_key: SpellKey): void {
    // no cooldown table in this fight
  }

  /** Best time for a difficulty, or `null` when there is no record yet. */
  bestTime(difficulty: Difficulty): number | null {
    return bestTime(difficulty);
  }

  /** Called by the game with the damage that actually got through to the wizard. */
  recordHurt(dmg: number): void {
    if (!this.active || dmg <= 0) return;
    this.damageTaken += dmg;
  }

  /** The damage that lands on Hyperion: never more than the life he has left. */
  filterBossDamage(raw: number, hp: number, _max: number): number {
    if (!this.active || raw <= 0) return 0;
    return Math.min(raw, Math.max(0, hp));
  }

  slotCooldowns(bar: SpellKey[]): (number | null)[] {
    const out: (number | null)[] = [];
    for (let i = 0; i < bar.length; i++) out.push(null);
    return out;
  }

  slotBlocked(bar: SpellKey[]): boolean[] {
    const out: boolean[] = [];
    for (let i = 0; i < bar.length; i++) out.push(false);
    return out;
  }

  finish(victory: boolean): BossFightResult {
    this.active = false;
    const bests = loadBests();
    const previous = bests[this.difficulty];
    const isNewBest = victory && (previous === undefined || this.elapsed < previous);
    if (isNewBest) {
      bests[this.difficulty] = Math.round(this.elapsed * 10) / 10;
      saveBests(bests);
    }
    return {
      difficulty: this.difficulty,
      victory,
      elapsed: this.elapsed,
      bestTime: bests[this.difficulty] ?? null,
      isNewBest,
      damageTaken: Math.round(this.damageTaken),
    };
  }
}
