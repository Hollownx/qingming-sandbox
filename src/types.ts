import type * as THREE from 'three';

/**
 * Canonical spell keys, recovered from the shipped Small Magic bundle
 * (v2.10.4, `index-8C6ohzHo.js`): the game keeps one registry of
 * `{key,name,colour,pour,sides,says,cast}` records and every mode indexes into it.
 * The 15 sandbox spells are the ones the public page lists; the remaining four are
 * the boss/duel spells (Constellation, Vermilion, Earth, Ward).
 */
export type SpellKey =
  | 'fire'
  | 'frost'
  | 'wind'
  | 'growth'
  | 'explosion'
  | 'singularity'
  | 'tornado'
  | 'time'
  | 'cleave'
  | 'gather'
  | 'zenith'
  | 'doom'
  | 'domain'
  | 'gaze'
  | 'smite'
  | 'constellation'
  | 'vermilion'
  | 'earth'
  | 'ward';

export type GameMode = 'title' | 'sandbox' | 'boss' | 'duel';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type CameraMode = 'third' | 'shoulder' | 'first';

/** `lowest` exists in the bundle but is only ever picked by auto, never offered. */
export type QualityName = 'high' | 'medium' | 'low' | 'lowest';

export type QualitySetting = 'auto' | 'high' | 'medium' | 'low';

/** Field-for-field the preset table shipped in the bundle (`Sd`). */
export interface QualityProfile {
  name: QualityName;
  ratio: number;
  scale: number;
  samples: number;
  leaves: number;
  leafSize: number;
  leafShadow: number;
  shadow: number;
  shadowEvery: number;
  grass: number;
  grassWide: number;
  buildings: number;
}

export interface SpellSpec {
  key: SpellKey;
  /** Canonical English name. */
  name: string;
  /** 中文名 shown in the UI. */
  zh: string;
  colour: string;
  /** Poured while held (frost, growth) rather than charged and thrown. */
  pour: boolean;
  /** Polygon sides of the medallion. */
  sides: number;
  /** Listed in the sandbox book of spells. */
  sandbox: boolean;
  says: string;
  saysZh: string;
  cast: string | { keys: string; pad: string };
  castZh: string | { keys: string; pad: string };
  /** Shouted on cast. */
  great?: boolean;
}

/** One persisted settings object, mirroring `small-magic.settings`. */
export interface Settings {
  volume: number;
  mouse: number;
  quality: QualitySetting;
  fps: boolean;
  camera: CameraMode;
  muted: boolean;
}

export type TimeMode = 'run' | 'stop' | 'rewind';

export interface HudState {
  mode: GameMode;
  hp: number;
  maxHp: number;
  bar: SpellKey[];
  activeSlot: number;
  activeSpell: SpellKey;
  charge: number;
  timeMode: TimeMode;
  cameraMode: CameraMode;
  fps: number;
  showFps: boolean;
  dashes: number;
  maxDashes: number;
  dashFill: number;
  bossActive: boolean;
  bossName: string;
  bossKicker: string;
  bossHp: number;
  bossMaxHp: number;
  bossLine: string;
  /** Seconds left on each slot's cooldown, `null` when ready. */
  slotCooldowns: (number | null)[];
  slotBlocked: boolean[];
  duelRound: number;
  duelYou: number;
  duelFoe: number;
  duelFoeHp: number;
  duelFoeMaxHp: number;
  /** Seconds left on each duel ability, keyed `bolt|blast|dash|ward|frost|wall`. */
  duelWaits: Record<string, number>;
}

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
