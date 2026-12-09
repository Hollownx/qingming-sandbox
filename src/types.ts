import * as THREE from 'three';

export type SectId = 'sword' | 'thunder' | 'elements' | 'karma';

export type SwordForm = 'LOTUS' | 'DRAGON' | 'SHIELD' | 'DAGENG' | 'CLEAVE' | 'BEAM';

export type CameraMode = 'third' | 'shoulder' | 'first';

export type BossId = 'pioneer' | 'mahoraga' | 'ashking';

export type GameMode = 'title' | 'sandbox' | 'boss' | 'duel';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

export type ArtId =
  | 'sword_dragon'
  | 'fire_talism'
  | 'frost_breath'
  | 'wind_gust'
  | 'spring_growth'
  | 'sword_dageng'
  | 'singularity'
  | 'wind_tornado'
  | 'time_karma'
  | 'cleave_sky'
  | 'void_purple'
  | 'nova_within'
  | 'summon_mahoraga'
  | 'domain_expand'
  | 'shrine_cleave'
  | 'summon_ashking'
  | 'gather_seal'
  | 'nadir_drop'
  | 'doom_edict'
  | 'gaze_weight'
  | 'thunder_spear'
  | 'sword_shield'
  | 'orbital_beam'
  | 'thunder_chain';

export interface ArtSpec {
  id: ArtId;
  sect: SectId;
  name: string;
  enName: string;
  color: string;
  sides: number;
  castHint: string;
  desc: string;
  note: string;
  mode: 'hold' | 'tap' | 'toggle' | 'drag';
  great?: boolean;
}

export const SECTS: Record<SectId, { name: string; title: string; color: string; summary: string }> = {
  sword: {
    name: '青冥剑修',
    title: '青竹蜂云 · 太虚断界',
    color: '#34f5a5',
    summary: '御三百口青竹蜂云剑结游龙、青莲与大庚剑阵，更能斩开空间并展开无量剑域与伏魔剑狱。',
  },
  thunder: {
    name: '神霄雷修',
    title: '九霄雷枪 · 轨道神罚',
    color: '#4eb3ff',
    summary: '凝炼九霄雷枪贯地引爆天雷柱，激发辟邪连锁电弧与翠绿机甲腕炮轨道光束。',
  },
  elements: {
    name: '青城符阵',
    title: '五行生克 · 聚岳焚天',
    color: '#ff822e',
    summary: '离火借风成势、玄冥冻土生热震、乙木春生回春，召唤飓风龙卷与聚岳陨石重压天地。',
  },
  karma: {
    name: '太初因果',
    title: '光阴静止 · 蚀日禁咒',
    color: '#ffd670',
    summary: '时停万物、逆转因果、睁开千钧天眼、化星坠地，或召摩合罗迦与灰烬王座降临人间。',
  },
};

export interface SlotLimitState {
  id: ArtId;
  cool: number;
  maxCool: number;
  charges: number | null;
  needsOpening: boolean;
  blocked: boolean;
}

export interface BossFightResult {
  bossId: BossId;
  bossName: string;
  difficulty: Difficulty;
  victory: boolean;
  score: number;
  grade: Grade;
  bestScore: number;
  isNewBest: boolean;
  elapsed: number;
  damageTaken: number;
  breaks: number;
  thermal: number;
  sunCuts: number;
  verdictBroken: number;
  jams: number;
}

export interface CombatHudState {
  mode: GameMode;
  hp: number;
  maxHp: number;
  qi: number;
  maxQi: number;
  bar: ArtId[];
  activeSlot: number;
  activeArt: ArtId;
  charge: number;
  timeMode: 'run' | 'stop' | 'rewind';
  swordForm: SwordForm;
  cameraMode: CameraMode;
  isFlying: boolean;
  altitude: number;
  openingTimer: number;
  handsEnabled: boolean;
  handsState: string;
  fps: number;
  bossActive: boolean;
  bossId: BossId;
  bossName: string;
  bossEpithet: string;
  bossHp: number;
  bossMaxHp: number;
  bossPosture: number;
  bossMaxPosture: number;
  bossPostureState: '' | 'hot' | 'broke';
  slotLimits: SlotLimitState[];
  duelPlayerRounds: number;
  duelRivalRounds: number;
  duelRivalHp: number;
  duelRivalMaxHp: number;
  duelRound: number;
}

export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityProfile {
  name: QualityLevel;
  pixelRatio: number;
  grassCount: number;
  shadowSize: number;
  swordCount: number;
  particlesScale: number;
}

export const QUALITY_PROFILES: Record<QualityLevel, QualityProfile> = {
  high: { name: 'high', pixelRatio: 1.5, grassCount: 45000, shadowSize: 2048, swordCount: 300, particlesScale: 1 },
  medium: { name: 'medium', pixelRatio: 1.0, grassCount: 24000, shadowSize: 1024, swordCount: 200, particlesScale: 0.7 },
  low: { name: 'low', pixelRatio: 0.85, grassCount: 12000, shadowSize: 512, swordCount: 120, particlesScale: 0.45 },
};

export interface BlockSpec {
  pos: [number, number, number];
  half: [number, number, number];
  rot?: [number, number, number, number];
  color: string;
  kind: 'stone' | 'wood' | 'tile' | 'gold' | 'jade';
  fixed?: boolean;
  label?: string;
}

export interface WeldSpec {
  a: number;
  b: number;
  strength: number;
}

export interface SnapshotEntry {
  t: number;
  movedIdx: Uint16Array;
  pos: Float32Array;
  vel: Float32Array;
  rot: Float32Array;
  brokenWelds: number;
  burnt: Uint8Array;
  frozen: Uint8Array;
  heat: Float32Array;
  craterCount: number;
}

export interface RayHit {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  distance: number;
  type: 'ground' | 'block' | 'boss';
  blockIndex?: number;
}
