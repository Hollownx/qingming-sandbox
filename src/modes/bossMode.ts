import { feelBus } from '../feel/bus';
import type { ArtId, BossFightResult, BossId, Difficulty, Grade, SlotLimitState } from '../types';
import { BOSS_ROSTER } from '../boss/bossVariants';

const BESTS_KEY = 'qingming.bests.v1';
const TAMED_KEY = 'qingming.tamed.mahoraga';

export const BOSS_LOADOUTS: Record<BossId, ArtId[]> = {
  pioneer: [
    'cleave_sky',
    'orbital_beam',
    'fire_talism',
    'thunder_spear',
    'nadir_drop',
    'shrine_cleave',
    'gaze_weight',
    'sword_dageng',
    'time_karma',
  ],
  mahoraga: [
    'sword_dragon',
    'fire_talism',
    'frost_breath',
    'cleave_sky',
    'singularity',
    'sword_dageng',
    'void_purple',
    'time_karma',
    'shrine_cleave',
  ],
  ashking: [
    'sword_dragon',
    'fire_talism',
    'frost_breath',
    'wind_gust',
    'cleave_sky',
    'wind_tornado',
    'singularity',
    'time_karma',
    'domain_expand',
  ],
};

interface LimitRule {
  cool?: number;
  charges?: number;
  opening?: boolean;
}

export const BOSS_TUNING = {
  limits: {
    pioneer: {
      orbital_beam: { cool: 9 },
      thunder_spear: { cool: 10 },
      nadir_drop: { cool: 22 },
      sword_dageng: { cool: 32 },
      time_karma: { cool: 35 },
      shrine_cleave: { charges: 1, opening: true },
    } as Partial<Record<ArtId, LimitRule>>,
    mahoraga: {
      cleave_sky: { cool: 8 },
      singularity: { cool: 30 },
      time_karma: { cool: 35 },
      sword_dageng: { cool: 32 },
      void_purple: { cool: 42 },
      shrine_cleave: { charges: 1, opening: true },
    } as Partial<Record<ArtId, LimitRule>>,
    ashking: {
      cleave_sky: { cool: 8 },
      wind_tornado: { cool: 25 },
      singularity: { cool: 30 },
      time_karma: { cool: 35 },
      domain_expand: { charges: 1, opening: true },
    } as Partial<Record<ArtId, LimitRule>>,
  },
  openingDuration: 8,
  rail: {
    hitCap: 0.12,
    burstWindow: 3,
    burstCap: 0.18,
    floors: [2 / 3, 1 / 3] as const,
  },
  timePar: { pioneer: 95, mahoraga: 120, ashking: 135 } as Record<BossId, number>,
};

interface BestEntry {
  score: number;
  grade: Grade;
  elapsed: number;
}

export function loadBests(): Partial<Record<string, BestEntry>> {
  try {
    const raw = localStorage.getItem(BESTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function clearBests(): void {
  try {
    localStorage.removeItem(BESTS_KEY);
    localStorage.removeItem(TAMED_KEY);
  } catch {
    // ignore storage errors
  }
}

export function isMahoragaTamed(): boolean {
  try {
    return localStorage.getItem(TAMED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMahoragaTamed(): void {
  try {
    localStorage.setItem(TAMED_KEY, '1');
  } catch {
    // ignore
  }
}

export function gradeForScore(score: number): Grade {
  if (score >= 860) return 'S';
  if (score >= 720) return 'A';
  if (score >= 560) return 'B';
  if (score >= 400) return 'C';
  return 'D';
}

export class BossFightSession {
  active = false;
  bossId: BossId = 'pioneer';
  difficulty: Difficulty = 'normal';
  elapsed = 0;
  openingTimer = 0;
  damageTaken = 0;
  phaseFloorIndex = 0;

  tallies = {
    breaks: 0,
    thermal: 0,
    deflects: 0,
    sunCuts: 0,
    verdictBroken: 0,
    jams: 0,
  };

  private cooldowns = new Map<ArtId, number>();
  private charges = new Map<ArtId, number>();
  private burstLog: { t: number; dmg: number }[] = [];
  private unsubs: (() => void)[] = [];

  constructor() {
    this.unsubs.push(
      feelBus.on('posture:break', () => {
        if (!this.active) return;
        this.tallies.breaks++;
        this.openingTimer = BOSS_TUNING.openingDuration;
      }),
      feelBus.on('opening', (e) => {
        if (this.active) this.openingTimer = Math.max(this.openingTimer, e.duration);
      }),
      feelBus.on('thermal', () => {
        if (this.active) this.tallies.thermal++;
      }),
      feelBus.on('deflect', () => {
        if (this.active) this.tallies.deflects++;
      }),
      feelBus.on('sunCut', () => {
        if (this.active) this.tallies.sunCuts++;
      }),
      feelBus.on('verdictBroken', () => {
        if (this.active) this.tallies.verdictBroken++;
      }),
      feelBus.on('wheelJam', () => {
        if (this.active) this.tallies.jams++;
      })
    );
  }

  start(bossId: BossId, difficulty: Difficulty): void {
    this.active = true;
    this.bossId = bossId;
    this.difficulty = difficulty;
    this.elapsed = 0;
    this.openingTimer = 0;
    this.damageTaken = 0;
    this.phaseFloorIndex = 0;
    this.tallies = { breaks: 0, thermal: 0, deflects: 0, sunCuts: 0, verdictBroken: 0, jams: 0 };
    this.cooldowns.clear();
    this.charges.clear();
    this.burstLog = [];

    const rules = BOSS_TUNING.limits[bossId];
    for (const artId of BOSS_LOADOUTS[bossId]) {
      const rule = rules[artId];
      if (rule?.charges != null) this.charges.set(artId, rule.charges);
    }
  }

  stop(): void {
    this.active = false;
  }

  update(realDt: number, timeStopped: boolean): void {
    if (!this.active) return;
    this.elapsed += realDt;
    // Eclipse Boss Mode rule: cooldowns & opening window freeze during Time Stop
    if (timeStopped) return;

    if (this.openingTimer > 0) this.openingTimer = Math.max(0, this.openingTimer - realDt);
    for (const [id, cd] of this.cooldowns) {
      if (cd > 0) this.cooldowns.set(id, Math.max(0, cd - realDt));
    }
  }

  canCast(id: ArtId, timeStopped: boolean): boolean {
    if (!this.active) return true;
    if (id === 'time_karma' && timeStopped) return true;
    const rule = BOSS_TUNING.limits[this.bossId][id];
    if (!rule) return true;
    if (rule.opening && this.openingTimer <= 0) return false;
    if ((this.cooldowns.get(id) ?? 0) > 0) return false;
    if (rule.charges != null && (this.charges.get(id) ?? 0) <= 0) return false;
    return true;
  }

  recordCast(id: ArtId): void {
    if (!this.active) return;
    const rule = BOSS_TUNING.limits[this.bossId][id];
    if (!rule) return;
    if (rule.cool) this.cooldowns.set(id, rule.cool);
    if (rule.charges != null) this.charges.set(id, Math.max(0, (this.charges.get(id) ?? 1) - 1));
  }

  getSlotLimits(bar: ArtId[]): SlotLimitState[] {
    const rules = this.active ? BOSS_TUNING.limits[this.bossId] : {};
    return bar.map((id) => {
      const rule = rules[id];
      const cool = this.cooldowns.get(id) ?? 0;
      const charges = rule?.charges != null ? (this.charges.get(id) ?? 0) : null;
      const needsOpening = !!rule?.opening && this.openingTimer <= 0;
      return {
        id,
        cool,
        maxCool: rule?.cool ?? 0,
        charges,
        needsOpening,
        blocked: this.active && (cool > 0 || needsOpening || (charges !== null && charges <= 0)),
      };
    });
  }

  filterBossDamage(rawDmg: number, currentHp: number, maxHp: number): { dmg: number; phaseChanged: boolean; newPhaseIdx: number } {
    if (!this.active || rawDmg <= 0) return { dmg: rawDmg, phaseChanged: false, newPhaseIdx: this.phaseFloorIndex };

    const singleCap = maxHp * BOSS_TUNING.rail.hitCap;
    let dmg = Math.min(rawDmg, singleCap);

    const win = BOSS_TUNING.rail.burstWindow;
    this.burstLog = this.burstLog.filter((b) => this.elapsed - b.t <= win);
    const used = this.burstLog.reduce((s, b) => s + b.dmg, 0);
    const burstAvail = Math.max(8, maxHp * BOSS_TUNING.rail.burstCap - used);
    dmg = Math.min(dmg, burstAvail);
    this.burstLog.push({ t: this.elapsed, dmg });

    let phaseChanged = false;
    const floors = BOSS_TUNING.rail.floors;
    if (this.phaseFloorIndex < floors.length) {
      const floorHp = maxHp * floors[this.phaseFloorIndex];
      if (currentHp - dmg <= floorHp && currentHp > floorHp) {
        dmg = Math.max(1, currentHp - floorHp);
        this.phaseFloorIndex++;
        phaseChanged = true;
      }
    }
    return { dmg, phaseChanged, newPhaseIdx: this.phaseFloorIndex };
  }

  finish(victory: boolean): BossFightResult {
    this.active = false;
    const profile = BOSS_ROSTER[this.bossId];
    if (victory && this.bossId === 'mahoraga') setMahoragaTamed();

    const par = BOSS_TUNING.timePar[this.bossId];
    const timePts = victory ? Math.max(0, Math.min(360, 360 * (1 - (this.elapsed - par * 0.45) / (par * 1.15)))) : 0;
    const cleanPts = victory ? Math.max(0, 300 - this.damageTaken * 1.4) : Math.max(0, 120 - this.damageTaken * 0.8);
    const stylePts = Math.min(
      340,
      this.tallies.breaks * 70 +
        this.tallies.thermal * 45 +
        this.tallies.sunCuts * 65 +
        this.tallies.verdictBroken * 85 +
        this.tallies.jams * 70 +
        this.tallies.deflects * 30
    );
    const score = Math.round(Math.max(0, Math.min(1000, timePts + cleanPts + stylePts)));
    const grade = victory ? gradeForScore(score) : 'D';

    const bestKey = `${this.bossId}:${this.difficulty}`;
    const bests = loadBests();
    const prev = bests[bestKey]?.score ?? 0;
    const isNewBest = victory && score > prev;
    if (isNewBest) {
      bests[bestKey] = { score, grade, elapsed: Math.round(this.elapsed) };
      try {
        localStorage.setItem(BESTS_KEY, JSON.stringify(bests));
      } catch {
        // ignore
      }
    }

    return {
      bossId: this.bossId,
      bossName: profile.name,
      difficulty: this.difficulty,
      victory,
      score,
      grade,
      bestScore: Math.max(prev, score),
      isNewBest,
      elapsed: this.elapsed,
      damageTaken: Math.round(this.damageTaken),
      breaks: this.tallies.breaks,
      thermal: this.tallies.thermal,
      sunCuts: this.tallies.sunCuts,
      verdictBroken: this.tallies.verdictBroken,
      jams: this.tallies.jams,
    };
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }
}
