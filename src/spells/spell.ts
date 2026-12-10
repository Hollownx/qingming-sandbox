import type * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { RigidWorld } from '../physics/rigid';
import type { CultivationTerrain } from '../world/terrain';
import type { VfxSystem } from '../vfx/particles';
import type { MagicArraySystem } from '../vfx/magicArrays';
import type { ProductionVfx } from '../vfx/productionVfx';
import type { CombatFx } from '../vfx/combatFx';
import type { SoundSynth } from '../audio/synth';
import type { PlayerRigState } from '../player/cameraRig';

/** Everything the wizard's hands tell a spell this frame. */
export interface CastInput {
  /** Primary cast button (left mouse / right trigger). */
  held: boolean;
  pressed: boolean;
  released: boolean;
  /** Secondary button (right mouse / left trigger): puts Cleave away, fires the great shot. */
  secondaryHeld: boolean;
  secondaryPressed: boolean;
  /** Digit 1 or 2 pressed while the cast button is held (the Shrine's slow/fast choice). */
  pick: 1 | 2 | null;
  /** Staff tip. */
  origin: THREE.Vector3;
  /** Where the wizard is looking, in the world. */
  aim: THREE.Vector3;
  /** Unit camera forward. */
  aimDir: THREE.Vector3;
}

/** The world a spell may touch. */
export interface SpellContext {
  camera: THREE.PerspectiveCamera;
  rig: PlayerRigState;
  rigid: RigidWorld;
  terrain: CultivationTerrain;
  vfx: VfxSystem;
  magicArrays: MagicArraySystem;
  prodVfx: ProductionVfx;
  combatFx: CombatFx;
  sound: SoundSynth;
  /** Damage whatever the current mode is fighting. */
  hitBoss: (p: THREE.Vector3, dmg: number) => void;
  /** Cleave only: cut the orbs the boss has near this point; returns how many were cut. */
  cutOrbs?: (p: THREE.Vector3, radius: number) => number;
  hurtPlayer: (dmg: number, knock: THREE.Vector3) => void;
  healPlayer: (amount: number) => void;
  callout: (text: string, colour?: string) => void;
}

/**
 * One spell. `step` runs only while the spell is selected; `update` runs every
 * frame for every spell so persistent effects keep simulating.
 */
export interface Spell {
  readonly key: SpellKey;
  /** 0..1, shown under the crosshair while gathering. */
  charge: number;
  /** World pace the spell asks for while it is doing something (Cleave: 0.08). */
  worldPace: number;
  /** Time's own state; the game reads it to decide whether the world advances. */
  timeMode: TimeMode;
  /** Ward only: how much of an incoming hit gets through it. */
  mitigate?(dmg: number): number;
  /** Constellation, Vermilion and Earth: what their shots and pillars chase. */
  setTarget?(provider: (() => THREE.Vector3 | null) | null): void;
  step(ctx: SpellContext, realDt: number, worldDt: number, inp: CastInput): void;
  update(ctx: SpellContext, worldDt: number, realDt: number): void;
  /** Called when the spell is deselected and when the world is reset. */
  reset(): void;
}
