import * as THREE from 'three';
import { ARTS, type ArtId, type SectId, type SwordForm } from '../types';
import type { FrameInput } from '../input/controller';
import type { HandGestureService } from '../input/hands';
import type { RigidWorld } from '../physics/rigid';
import type { CultivationTerrain } from '../world/terrain';
import type { VfxSystem } from '../vfx/particles';
import type { SwordArrayController } from './swordArray';
import type { ElementalArts } from './elemental';
import type { EclipseArts } from './eclipseArts';
import type { DemonGuardian } from '../boss/guardian';
import type { MechaMaiden } from '../player/mechaMaiden';
import type { PlayerRigState } from '../player/cameraRig';
import type { SoundSynth } from '../audio/synth';
import type { CombatFx } from '../vfx/combatFx';
import type { MagicArraySystem } from '../vfx/magicArrays';
import type { ProductionVfx } from '../vfx/productionVfx';
import type { CombatRankSystem } from '../vfx/combatRank';

export interface CastDeps {
  camera: THREE.PerspectiveCamera;
  rig: PlayerRigState;
  rigid: RigidWorld;
  terrain: CultivationTerrain;
  vfx: VfxSystem;
  swords: SwordArrayController;
  elemental: ElementalArts;
  eclipse: EclipseArts;
  boss: DemonGuardian;
  maiden: MechaMaiden;
  sound: SoundSynth;
  combatFx: CombatFx;
  magicArrays: MagicArraySystem;
  prodVfx: ProductionVfx;
  rank: CombatRankSystem;
  hands: HandGestureService;
}

export class CastingController {
  charge = 0;
  cleaveSlow = false;
  private cleaveAnchor: THREE.Vector3 | null = null;
  private prevGesture: SwordForm = 'LOTUS';
  private beamCooldown = 0;
  private hitBoss: (p: THREE.Vector3, d: number, sect?: SectId) => void;

  constructor(private d: CastDeps) {
    this.hitBoss = (p, dmg, sect = 'sword') => this.d.boss.takeDamage(p, dmg, this.d.vfx, sect);
  }

  clearState(): void {
    this.charge = 0;
    this.cleaveSlow = false;
    this.cleaveAnchor = null;
    this.d.elemental.releaseGaze(this.d.vfx);
    this.d.elemental.releaseGather(this.d.rigid, this.d.terrain, this.d.vfx);
  }

  private executeCleave(mid: THREE.Vector3, span: THREE.Vector3): void {
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.d.camera.quaternion);
    const normal = span.clone().cross(camDir).normalize();
    this.d.rigid.cleavePlane(mid, normal, 24);
    this.d.boss.tryCutOrbsNear(mid, 15, this.d.vfx);
    this.d.boss.takeDamage(mid, 190, this.d.vfx, 'sword');
    this.d.vfx.flashCleavePlane(mid, normal);
    this.d.vfx.burst(mid, '#fff3cf', 32, 14, 0.35);
    this.d.combatFx.spawnImpact(mid, '#38bdf8', 1.45);
    this.d.magicArrays.spawnBurst(mid, 6.8, '#38bdf8', 1.4);
    this.d.prodVfx.spawnForwardWave(this.d.rig.playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)), mid, '#38bdf8');
    this.d.sound.playCleave();
    this.d.rig.shake = 0.45;
    this.d.rank.addScore(42);
    this.d.maiden.triggerCast();
  }

  private fireBeam(origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    if (this.beamCooldown > 0) return;
    this.beamCooldown = 0.14;
    this.d.elemental.castOrbitalBeam(origin, aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, dmg) =>
      this.hitBoss(p, dmg, 'sword')
    );
    this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#34f5a5');
    this.d.rank.addScore(12);
    this.d.maiden.triggerCast();
  }

  step(realDt: number, worldDt: number, inp: FrameInput, activeArt: ArtId, origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    this.beamCooldown = Math.max(0, this.beamCooldown - realDt);
    const sect = ARTS.find((a) => a.id === activeArt)?.sect ?? 'sword';

    if (this.d.hands.enabled) {
      const g = this.d.hands.detectedForm;
      if (g === 'CLEAVE' && this.prevGesture !== 'CLEAVE') this.executeCleave(aimPoint, new THREE.Vector3(0.4, 0.9, 0.1));
      else if (g === 'DAGENG' && this.prevGesture !== 'DAGENG') {
        this.d.swords.unleashDagengStrike(aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, 'sword'));
        this.d.magicArrays.spawnBurst(aimPoint, 9.5, '#fde047', 1.8);
        this.d.sound.playThunder();
        this.d.rank.addScore(55);
        this.d.maiden.triggerCast();
      } else if (g === 'BEAM') this.fireBeam(origin, aimPoint);
      this.prevGesture = g;
    }

    if (activeArt === 'orbital_beam' && inp.castHeld) {
      this.fireBeam(origin, aimPoint);
      return;
    }

    // Eclipse Ultimate Spells (Void Purple / Singularity / Domain Expansion / Tornado)
    if (activeArt === 'void_purple' && inp.castPressed) {
      this.d.eclipse.castVoidPurple(origin, aimPoint);
      this.d.rank.addScore(80);
      this.d.rank.callout('🔮 虚式 · 太虚紫极！', '#c084fc');
      this.d.sound.playThunder();
      this.d.maiden.triggerCast();
      return;
    }
    if (activeArt === 'singularity' && inp.castPressed) {
      this.d.eclipse.castSingularity(aimPoint);
      this.d.magicArrays.spawnBurst(aimPoint, 8.5, '#fb923c', 2.2);
      this.d.rank.addScore(75);
      this.d.rank.callout('🕳️ 太初奇点 · 黑洞吸积！', '#fb923c');
      this.d.sound.playExplosion(true);
      this.d.maiden.triggerCast();
      return;
    }
    if (activeArt === 'domain_expand' && inp.castPressed) {
      const active = this.d.eclipse.toggleDomain(this.d.rig.playerPos);
      if (active) {
        this.d.magicArrays.spawnBurst(this.d.rig.playerPos, 14, '#818cf8', 2.5);
        this.d.rank.addScore(95);
        this.d.rank.callout('🌌 领域展开 · 青冥剑域！', '#818cf8');
        this.d.sound.playThunder();
      }
      this.d.maiden.triggerCast();
      return;
    }
    if (activeArt === 'wind_tornado' && inp.castPressed) {
      this.d.eclipse.castTornado(this.d.rig.playerPos, aimPoint);
      this.d.rank.addScore(60);
      this.d.rank.callout('🌪️ 扶摇龙卷 · 席卷八荒！', '#67e8f9');
      this.d.sound.playSwordHum(620);
      this.d.maiden.triggerCast();
      return;
    }

    if (activeArt === 'cleave_sky') {
      if (inp.castPressed) { this.cleaveSlow = true; this.cleaveAnchor = aimPoint.clone(); }
      if (inp.castReleased && this.cleaveAnchor) {
        this.cleaveSlow = false;
        const span = aimPoint.clone().sub(this.cleaveAnchor);
        if (span.length() < 0.8) span.set(1, 0.2, 0).applyQuaternion(this.d.camera.quaternion);
        this.executeCleave(this.cleaveAnchor.clone().add(aimPoint).multiplyScalar(0.5), span);
        this.cleaveAnchor = null;
      }
      return;
    }

    if (activeArt === 'nadir_drop') {
      if (inp.castPressed && this.d.rig.nadirPhase === 'idle') { this.d.rig.nadirPhase = 'rise'; this.d.sound.playSwordHum(640); }
      if (this.d.rig.nadirPhase === 'rise') {
        this.d.vfx.showSigil(aimPoint, 8.5, '#9fd6ff', 0.85);
        if (!inp.castHeld || this.d.rig.playerPos.y > 72) {
          this.d.rig.nadirPhase = 'fall'; this.d.rig.nadirTarget.copy(aimPoint);
          this.d.vfx.showSigil(aimPoint, 1, '#9fd6ff', 0);
        }
      }
      return;
    }

    if (activeArt === 'thunder_chain') {
      if (inp.castPressed) {
        this.d.elemental.castChainBolt(origin, aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, 'thunder'));
        this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#4eb3ff');
        this.d.sound.playThunder();
        this.d.rank.addScore(28);
        this.d.maiden.triggerCast();
      }
      return;
    }

    if (inp.castHeld) {
      this.charge = Math.min(1, this.charge + realDt * 0.65);
      if (activeArt === 'frost_breath') {
        this.d.elemental.pourFrost(aimPoint, this.d.terrain, this.d.vfx, worldDt);
        // Thermal Shock combo when hitting Boss after Ash King / burning state
        if (this.d.boss.bossId === 'ashking' && this.d.boss.active && Math.random() < realDt * 1.4 && aimPoint.distanceTo(this.d.boss.root.position) < 10) {
          this.hitBoss(aimPoint, 140, 'elements');
          this.d.rank.callout('❄️🔥 热冲击 · 骤冷碎甲！', '#67e8f9');
          this.d.rank.addScore(45);
        }
      } else if (activeArt === 'gather_seal') this.d.elemental.holdGather(aimPoint, worldDt, this.d.rigid);
      else if (activeArt === 'gaze_weight') this.d.elemental.holdGaze(aimPoint, worldDt, this.d.rigid, this.d.vfx);
    } else if (inp.castReleased) {
      if (activeArt === 'fire_talism') {
        this.d.elemental.throwFireball(origin, aimPoint, this.charge);
        if (this.d.terrain.isFrozenAt(aimPoint.x, aimPoint.z)) {
          this.d.rank.callout('🔥❄️ 热冲击 · 冰火相激！', '#fb923c');
          this.d.rank.addScore(55);
        }
        this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#ff7a1c');
        this.d.sound.playSwordHum(420);
      } else if (activeArt === 'thunder_spear') {
        this.d.elemental.throwThunderSpear(origin, aimPoint, this.charge);
        this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#4eb3ff');
        this.d.sound.playThunder();
      } else if (activeArt === 'sword_dageng') {
        this.d.swords.unleashDagengStrike(aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, 'sword'));
        this.d.magicArrays.spawnBurst(aimPoint, 9.5, '#fde047', 1.8);
        this.d.sound.playThunder();
        this.d.rig.shake = 0.55;
      } else if (activeArt === 'gather_seal') {
        this.d.elemental.releaseGather(this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, sect));
        this.d.sound.playExplosion(true);
        this.d.rig.shake = 0.6;
      } else if (activeArt === 'gaze_weight') this.d.elemental.releaseGaze(this.d.vfx);
      this.d.rank.addScore(35);
      this.d.maiden.triggerCast();
      this.charge = 0;
    }
  }
}
