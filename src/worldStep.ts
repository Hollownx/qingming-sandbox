import * as THREE from 'three';
import type { ArtId, CameraMode, GameMode, SectId, SwordForm } from './types';
import { ARTS_MAP } from './arts/spellBank';
import type { FrameInput } from './input/controller';
import type { HandGestureService } from './input/hands';
import type { RigidWorld } from './physics/rigid';
import type { CultivationTerrain } from './world/terrain';
import type { GrassField } from './world/grass';
import type { FoliageWorld } from './world/foliage';
import type { CyberSkyAtmosphere } from './world/sky';
import type { StructureRenderer } from './world/structures';
import type { VfxSystem } from './vfx/particles';
import type { ChladniArray } from './vfx/chladniArray';
import type { CombatFx } from './vfx/combatFx';
import type { MagicArraySystem } from './vfx/magicArrays';
import type { ProductionVfx } from './vfx/productionVfx';
import type { CombatRankSystem } from './vfx/combatRank';
import type { TimeKarmaSystem } from './arts/timeKarma';
import type { MechaMaiden } from './player/mechaMaiden';
import type { FlightSwordMount } from './player/flightSword';
import type { PlayerRigState } from './player/cameraRig';
import type { DemonGuardian } from './boss/guardian';
import type { BossFightSession } from './modes/bossMode';
import type { DuelSession } from './modes/duelMode';
import type { ElementalArts } from './arts/elemental';
import type { EclipseArts } from './arts/eclipseArts';
import type { ExtraEclipseArts } from './arts/extraEclipseArts';
import type { SwordArrayController } from './arts/swordArray';
import type { CombatHud } from './ui/combatHud';

export interface SimStepCtx {
  worldDt: number;
  elapsed: number;
  mode: GameMode;
  playerPos: THREE.Vector3;
  aimPoint: THREE.Vector3;
  swordForm: SwordForm;
  activeArt: ArtId;
  rigid: RigidWorld;
  terrain: CultivationTerrain;
  swords: SwordArrayController;
  elemental: ElementalArts;
  eclipse: EclipseArts;
  extra: ExtraEclipseArts;
  boss: DemonGuardian;
  duel: DuelSession;
  vfx: VfxSystem;
  onImp: (p: THREE.Vector3, c: string, s: number) => void;
  playExplosion: (heavy: boolean) => void;
  onHurtPlayer: (dmg: number, knock: THREE.Vector3) => void;
  onDuelEnd: (won: boolean) => void;
}

export function stepEntitiesAndCombat(c: SimStepCtx): SectId {
  const sect = ARTS_MAP[c.activeArt]?.sect ?? 'sword';
  const hitTarget = (p: THREE.Vector3, d: number, s: SectId = sect) => {
    c.boss.takeDamage(p, d, c.vfx, s);
    if (c.mode === 'duel') c.duel.damageRival(p, d, c.vfx);
  };
  const arrayForm: SwordForm = c.swordForm === 'BEAM' || c.swordForm === 'CLEAVE' ? 'LOTUS' : c.swordForm;
  c.swords.update(c.worldDt, c.elapsed, c.playerPos, c.aimPoint, arrayForm, c.rigid, c.vfx, (p, d) => hitTarget(p, d, 'sword'));
  c.elemental.update(c.worldDt, c.rigid, c.terrain, c.vfx, c.playExplosion, (p, d) => hitTarget(p, d, sect));
  c.eclipse.update(c.worldDt, c.elapsed, c.rigid, c.terrain, c.vfx, c.onImp, hitTarget, c.boss.active ? c.boss.root.position : null);
  c.extra.update(c.worldDt, c.rigid, c.terrain, c.vfx, c.onImp, hitTarget);
  c.rigid.step(c.worldDt);
  c.terrain.stepFire(c.worldDt);
  c.boss.update(c.worldDt, c.elapsed, c.playerPos, c.swordForm === 'SHIELD', c.terrain, c.rigid, c.vfx, c.onHurtPlayer);
  c.duel.update(c.worldDt, c.elapsed, c.playerPos, c.swordForm === 'SHIELD', c.terrain, c.rigid, c.vfx, c.onHurtPlayer, c.onDuelEnd);
  return sect;
}

export function raycastAimPoint(
  camera: THREE.PerspectiveCamera,
  hands: HandGestureService,
  rigid: RigidWorld,
  terrain: CultivationTerrain
): THREE.Vector3 {
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const eye = camera.position;
  if (hands.enabled) {
    const ndc = new THREE.Vector3(hands.aimU * 2 - 1, -(hands.aimV * 2 - 1), 0.5).unproject(camera);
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

export function resolveSwordForm(hands: HandGestureService, inp: FrameInput, activeArt: ArtId): SwordForm {
  if (hands.enabled) return hands.detectedForm;
  if (inp.shieldHeld || (activeArt === 'sword_shield' && inp.castHeld)) return 'SHIELD';
  if (activeArt === 'sword_dageng' && inp.castHeld) return 'DAGENG';
  if (activeArt === 'sword_dragon' && inp.castHeld) return 'DRAGON';
  if (activeArt === 'orbital_beam' && inp.castHeld) return 'BEAM';
  return 'LOTUS';
}

export interface VisualStepCtx {
  realDt: number;
  worldDt: number;
  elapsed: number;
  mode: GameMode;
  modalOpen: boolean;
  cameraMode: CameraMode;
  camera: THREE.PerspectiveCamera;
  rig: PlayerRigState;
  aimPoint: THREE.Vector3;
  swordForm: SwordForm;
  activeArt: ArtId;
  activeSlot: number;
  bar: ArtId[];
  hp: number;
  qi: number;
  charge: number;
  fps: number;
  hushed: boolean;
  inp: FrameInput;
  hands: HandGestureService;
  rigid: RigidWorld;
  terrain: CultivationTerrain;
  structRenderer: StructureRenderer;
  grass: GrassField;
  foliage: FoliageWorld;
  timeSys: TimeKarmaSystem;
  combatFx: CombatFx;
  chladni: ChladniArray;
  magicArrays: MagicArraySystem;
  prodVfx: ProductionVfx;
  sky: CyberSkyAtmosphere;
  vfx: VfxSystem;
  maiden: MechaMaiden;
  flightSword: FlightSwordMount;
  rank: CombatRankSystem;
  boss: DemonGuardian;
  bossMode: BossFightSession;
  duel: DuelSession;
  hud: CombatHud;
  leadSwords: THREE.Vector3[];
  castSect: SectId;
}

export function stepVisualsAndHud(c: VisualStepCtx): void {
  c.timeSys.record(c.worldDt, c.rigid, c.terrain);
  c.timeSys.stepRewind(c.realDt, c.elapsed, c.rigid, c.terrain);
  c.structRenderer.sync(c.rigid);
  c.grass.update(c.elapsed, c.rig.playerPos);
  c.foliage.update(c.elapsed);

  const accentColor = ARTS_MAP[c.activeArt]?.color ?? '#34f5a5';
  const isCasting = !c.modalOpen && (c.inp.castHeld || (c.hands.enabled && c.swordForm !== 'LOTUS') || c.swordForm === 'SHIELD');
  c.combatFx.update(c.realDt, c.leadSwords, accentColor, c.swordForm === 'DRAGON' || c.swordForm === 'DAGENG' || c.swordForm === 'SHIELD');
  const chladniCenter = c.swordForm === 'DAGENG' || c.swordForm === 'DRAGON' ? c.aimPoint : c.rig.playerPos;
  c.chladni.update(c.realDt, c.elapsed, chladniCenter, c.swordForm);
  const bossPos = c.boss.root.visible ? c.boss.root.position : null;
  c.magicArrays.update(c.realDt, c.elapsed, c.rig.playerPos, c.aimPoint, isCasting, accentColor, bossPos);
  c.prodVfx.update(c.realDt, c.elapsed, c.camera, c.rig.playerPos, c.aimPoint, isCasting, c.swordForm === 'SHIELD', accentColor, bossPos);
  c.sky.update(c.realDt, c.elapsed, c.rig.playerPos);
  c.vfx.update(c.realDt, c.elapsed);

  const moveSpd = Math.hypot(c.rig.playerVel.x, c.rig.playerVel.z);
  const flyVis = c.mode === 'sandbox' && c.rig.isFlying;
  c.maiden.setVisible(c.cameraMode !== 'first');
  c.maiden.update(c.realDt, c.elapsed, c.rig.playerPos, c.rig.yaw, moveSpd, c.rig.grounded, isCasting, c.swordForm === 'SHIELD', accentColor, flyVis, c.rig.flightBank);
  c.flightSword.update(c.realDt, c.elapsed, c.rig.playerPos, c.rig.yaw, c.rig.playerVel, flyVis, c.rig.flightBank, accentColor);
  c.rank.update(c.realDt, c.mode === 'title' || c.hushed);

  const groundH = c.terrain.heightAt(c.rig.playerPos.x, c.rig.playerPos.z);
  c.hud.update(
    c.realDt,
    {
      mode: c.mode, hp: c.hp, maxHp: 100, qi: c.qi, maxQi: 100,
      bar: c.bar, activeSlot: c.activeSlot, activeArt: c.activeArt, charge: c.charge,
      timeMode: c.timeSys.mode, swordForm: c.swordForm, cameraMode: c.cameraMode,
      isFlying: flyVis, altitude: Math.max(0, c.rig.playerPos.y - groundH),
      openingTimer: c.bossMode.openingTimer, handsEnabled: c.hands.enabled,
      handsState: c.hands.status, fps: c.fps,
      bossActive: c.boss.active, bossId: c.boss.bossId, bossName: c.boss.bossName,
      bossEpithet: c.boss.phaseText, bossHp: c.boss.hp, bossMaxHp: c.boss.maxHp,
      bossPosture: c.boss.posture, bossMaxPosture: c.boss.maxPosture,
      bossPostureState: c.boss.postureState, slotLimits: c.bossMode.getSlotLimits(c.bar),
      duelPlayerRounds: c.duel.playerRounds, duelRivalRounds: c.duel.rivalRounds,
      duelRivalHp: c.duel.rivalHp, duelRivalMaxHp: c.duel.rivalMaxHp, duelRound: c.duel.round,
    },
    c.hushed,
    c.camera
  );
}
