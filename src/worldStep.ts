import * as THREE from 'three';
import type { HudState, SpellKey } from './types';
import type { Spell, SpellContext } from './spells/spell';
import type { RigidWorld } from './physics/rigid';
import type { CultivationTerrain } from './world/terrain';
import type { GrassField } from './world/grass';
import type { FoliageWorld } from './world/foliage';
import type { CyberSkyAtmosphere } from './world/sky';
import type { StructureRenderer } from './world/structures';
import type { VfxSystem } from './vfx/particles';
import type { CombatFx } from './vfx/combatFx';
import type { MagicArraySystem } from './vfx/magicArrays';
import type { ProductionVfx } from './vfx/productionVfx';
import type { MechaMaiden } from './player/mechaMaiden';
import type { Hyperion } from './boss/hyperion';
import type { Callouts } from './ui/callout';
import type { CombatHud } from './ui/combatHud';

/** Where the wizard is looking: the nearest of a block hit and the ground. */
export function raycastAimPoint(
  camera: THREE.PerspectiveCamera,
  rigid: RigidWorld,
  terrain: CultivationTerrain,
  /** The hand's fingertip in 0..1 screen space when gestures are on. */
  handAim?: { aimU: number; aimV: number } | null,
): THREE.Vector3 {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const eye = camera.position;
  if (handAim) {
    const ndc = new THREE.Vector3(handAim.aimU * 2 - 1, -(handAim.aimV * 2 - 1), 0.5).unproject(camera);
    dir.copy(ndc).sub(eye).normalize();
  }
  const hitB = rigid.raycast(eye, dir, 96);
  let hitGroundDist = 96;
  const probe = new THREE.Vector3();
  for (let t = 3; t <= 96; t += 1.5) {
    probe.copy(eye).addScaledVector(dir, t);
    if (probe.y <= terrain.heightAt(probe.x, probe.z)) {
      hitGroundDist = t;
      break;
    }
  }
  const dist = hitB && hitB.distance < hitGroundDist ? hitB.distance : hitGroundDist;
  return eye.clone().addScaledVector(dir, dist);
}

export interface WorldStep {
  worldDt: number;
  realDt: number;
  elapsed: number;
  spells: Record<SpellKey, Spell>;
  ctx: SpellContext;
  rigid: RigidWorld;
  terrain: CultivationTerrain;
  boss: Hyperion;
  bossActive: boolean;
  playerPos: THREE.Vector3;
  shielded: boolean;
  vfx: VfxSystem;
  hurtPlayer: (dmg: number, knock: THREE.Vector3) => void;
  /** Runs the duel for this frame, or null outside the duel. */
  runDuel: (() => void) | null;
}

/** Everything that simulates: every spell's persistent state, then physics, fire, the boss, the duel. */
export function stepWorld(s: WorldStep): void {
  for (const key of Object.keys(s.spells) as SpellKey[]) {
    s.spells[key].update(s.ctx, s.worldDt, s.realDt);
  }
  s.rigid.step(s.worldDt);
  s.terrain.stepFire(s.worldDt);
  if (s.bossActive) {
    s.boss.update(s.worldDt, s.elapsed, s.playerPos, s.shielded, s.terrain, s.rigid, s.vfx, s.hurtPlayer);
  }
  s.runDuel?.();
}

export interface VisualStep {
  realDt: number;
  elapsed: number;
  isCasting: boolean;
  isShielding: boolean;
  accentColour: string;
  camera: THREE.PerspectiveCamera;
  playerPos: THREE.Vector3;
  yaw: number;
  moveSpeed: number;
  grounded: boolean;
  aimPoint: THREE.Vector3;
  bossPos: THREE.Vector3 | null;
  rigid: RigidWorld;
  structRenderer: StructureRenderer;
  grass: GrassField;
  foliage: FoliageWorld;
  sky: CyberSkyAtmosphere;
  vfx: VfxSystem;
  combatFx: CombatFx;
  magicArrays: MagicArraySystem;
  prodVfx: ProductionVfx;
  maiden: MechaMaiden;
  callouts: Callouts;
  hud: CombatHud;
  hudState: HudState;
}

/** Everything that only draws: structures, grass, foliage, effects, the wizard, the HUD. */
export function stepVisuals(v: VisualStep): void {
  v.structRenderer.sync(v.rigid);
  v.grass.update(v.elapsed, v.playerPos);
  v.foliage.update(v.elapsed);
  v.magicArrays.update(v.realDt, v.elapsed, v.playerPos, v.aimPoint, v.isCasting, v.accentColour, v.bossPos);
  v.prodVfx.update(v.realDt, v.elapsed, v.camera, v.playerPos, v.aimPoint, v.isCasting, v.isShielding, v.accentColour, v.bossPos);
  v.sky.update(v.realDt, v.elapsed, v.playerPos);
  v.vfx.update(v.realDt, v.elapsed);
  v.combatFx.update(v.realDt);
  v.maiden.update(v.realDt, v.elapsed, v.playerPos, v.yaw, v.moveSpeed, v.grounded, v.isCasting, v.isShielding, v.accentColour);
  v.callouts.update(v.realDt);
  v.hud.update(v.realDt, v.hudState);
}
