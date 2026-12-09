import * as THREE from 'three';
import type { ArtId, SectId, SwordForm } from '../types';
import { ARTS_MAP } from './spellBank';
import type { FrameInput } from '../input/controller';
import type { HandGestureService } from '../input/hands';
import type { RigidWorld } from '../physics/rigid';
import type { CultivationTerrain } from '../world/terrain';
import type { VfxSystem } from '../vfx/particles';
import type { SwordArrayController } from './swordArray';
import type { ElementalArts } from './elemental';
import type { EclipseArts } from './eclipseArts';
import type { ExtraEclipseArts } from './extraEclipseArts';
import type { DemonGuardian } from '../boss/guardian';
import type { MechaMaiden } from '../player/mechaMaiden';
import type { PlayerRigState } from '../player/cameraRig';
import type { SoundSynth } from '../audio/synth';
import type { CombatFx } from '../vfx/combatFx';
import type { MagicArraySystem } from '../vfx/magicArrays';
import type { ProductionVfx } from '../vfx/productionVfx';
import type { CombatRankSystem } from '../vfx/combatRank';
import { feelBus } from '../feel/bus';

export interface CastDeps {
  camera: THREE.PerspectiveCamera;
  rig: PlayerRigState;
  rigid: RigidWorld;
  terrain: CultivationTerrain;
  vfx: VfxSystem;
  swords: SwordArrayController;
  elemental: ElementalArts;
  eclipse: EclipseArts;
  extra: ExtraEclipseArts;
  boss: DemonGuardian;
  maiden: MechaMaiden;
  sound: SoundSynth;
  combatFx: CombatFx;
  magicArrays: MagicArraySystem;
  prodVfx: ProductionVfx;
  rank: CombatRankSystem;
  hands: HandGestureService;
  healPlayer: (amount: number) => void;
  onSummonBoss: (bossId: 'mahoraga' | 'ashking') => void;
  canCast?: (id: ArtId) => boolean;
  onCastCommitted?: (id: ArtId) => void;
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
    this.d.extra.chargeNovaPreview(this.d.rig.playerPos, 0);
    this.d.elemental.releaseGaze(this.d.vfx);
    this.d.elemental.releaseGather(this.d.rigid, this.d.terrain, this.d.vfx);
  }

  private allowed(id: ArtId): boolean {
    return this.d.canCast ? this.d.canCast(id) : true;
  }

  private commit(id: ArtId): void {
    this.d.onCastCommitted?.(id);
    const spec = ARTS_MAP[id];
    if (spec?.great) {
      feelBus.emit('cry', { id, text: `${spec.name} · ${spec.enName.toUpperCase()}`, color: spec.color });
    }
  }

  private executeCleave(mid: THREE.Vector3, span: THREE.Vector3): void {
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.d.camera.quaternion);
    const normal = span.clone().cross(camDir).normalize();
    this.d.rigid.cleavePlane(mid, normal, 24);
    const cuts = this.d.boss.tryCutOrbsNear(mid, 15, this.d.vfx);
    if (cuts > 0) {
      feelBus.emit('sunCut', { pos: mid.clone(), count: cuts });
      this.d.rank.callout('✂️ 一剑斩断星核日轮！', '#fde047');
    }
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
    this.commit('cleave_sky');
  }

  private fireBeam(origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    if (this.beamCooldown > 0) return;
    this.beamCooldown = 0.14;
    this.d.elemental.castOrbitalBeam(origin, aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, dmg) =>
      this.hitBoss(p, dmg, 'thunder')
    );
    this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#34f5a5');
    this.d.rank.addScore(12);
    this.d.maiden.triggerCast();
  }

  step(realDt: number, worldDt: number, inp: FrameInput, activeArt: ArtId, origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    this.beamCooldown = Math.max(0, this.beamCooldown - realDt);
    const sect = ARTS_MAP[activeArt]?.sect ?? 'sword';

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
      if (!this.allowed('orbital_beam')) return;
      this.fireBeam(origin, aimPoint);
      return;
    }

    if (inp.castPressed && !this.allowed(activeArt)) {
      this.d.rank.callout('⏳ 术式调息或需等待破防窗口', '#94a3b8');
      return;
    }

    if (activeArt === 'void_purple' && inp.castPressed) {
      this.d.eclipse.castVoidPurple(origin, aimPoint);
      this.d.rank.addScore(80);
      this.d.rank.callout('🔮 虚式 · 太虚紫极！', '#c084fc');
      this.d.sound.playThunder();
      this.d.maiden.triggerCast();
      this.commit('void_purple');
      return;
    }
    if (activeArt === 'singularity' && inp.castPressed) {
      this.d.eclipse.castSingularity(aimPoint);
      this.d.magicArrays.spawnBurst(aimPoint, 8.5, '#fb923c', 2.2);
      this.d.rank.addScore(75);
      this.d.rank.callout('🕳️ 太初奇点 · 黑洞吸积！', '#fb923c');
      this.d.sound.playExplosion(true);
      this.d.maiden.triggerCast();
      this.commit('singularity');
      return;
    }
    if (activeArt === 'domain_expand' && inp.castPressed) {
      const active = this.d.eclipse.toggleDomain(this.d.rig.playerPos);
      if (active) {
        this.d.magicArrays.spawnBurst(this.d.rig.playerPos, 14, '#818cf8', 2.5);
        this.d.rank.addScore(95);
        this.d.rank.callout('🌌 领域展开 · 无量空处！', '#818cf8');
        this.d.sound.playThunder();
        this.commit('domain_expand');
      }
      this.d.maiden.triggerCast();
      return;
    }
    if (activeArt === 'shrine_cleave' && inp.castPressed) {
      this.d.extra.castShrineCleave(aimPoint);
      this.d.magicArrays.spawnBurst(aimPoint, 14, '#ff3b3b', 2.4);
      this.d.rank.addScore(95);
      this.d.rank.callout('⛩️ 伏魔剑狱 · 万斩降临！', '#ff3b3b');
      this.d.sound.playCleave();
      this.d.maiden.triggerCast();
      this.commit('shrine_cleave');
      return;
    }
    if (activeArt === 'doom_edict' && inp.castPressed) {
      this.d.extra.castDoomEdict(
        aimPoint, this.d.rigid, this.d.terrain, this.d.vfx,
        (p, c, s) => this.d.combatFx.spawnImpact(p, c, s),
        (p, dmg) => this.hitBoss(p, dmg, 'karma')
      );
      this.d.rank.addScore(110);
      this.d.rank.callout('☄️ 终焉天劫 · 苍穹倾覆！', '#e8262a');
      this.d.sound.playExplosion(true);
      this.d.rig.shake = 0.7;
      this.d.maiden.triggerCast();
      this.commit('doom_edict');
      return;
    }
    if (activeArt === 'wind_tornado' && inp.castPressed) {
      this.d.eclipse.castTornado(this.d.rig.playerPos, aimPoint);
      this.d.rank.addScore(60);
      this.d.rank.callout('🌪️ 扶摇龙卷 · 席卷八荒！', '#67e8f9');
      this.d.sound.playSwordHum(620);
      this.d.maiden.triggerCast();
      this.commit('wind_tornado');
      return;
    }
    if (activeArt === 'summon_mahoraga' && inp.castPressed) {
      this.d.onSummonBoss('mahoraga');
      this.commit('summon_mahoraga');
      return;
    }
    if (activeArt === 'summon_ashking' && inp.castPressed) {
      this.d.onSummonBoss('ashking');
      this.commit('summon_ashking');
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
      if (inp.castPressed && this.d.rig.nadirPhase === 'idle') {
        this.d.rig.nadirPhase = 'rise';
        this.d.sound.playSwordHum(640);
        this.commit('nadir_drop');
      }
      if (this.d.rig.nadirPhase === 'rise') {
        this.d.vfx.showSigil(aimPoint, 8.5, '#9fd6ff', 0.85);
        if (!inp.castHeld || this.d.rig.playerPos.y > 72) {
          this.d.rig.nadirPhase = 'fall';
          this.d.rig.nadirTarget.copy(aimPoint);
          this.d.vfx.showSigil(aimPoint, 1, '#9fd6ff', 0);
        }
      }
      return;
    }

    if (activeArt === 'thunder_chain' && inp.castPressed) {
      this.d.elemental.castChainBolt(origin, aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, 'thunder'));
      this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#4eb3ff');
      this.d.sound.playThunder();
      this.d.rank.addScore(28);
      this.d.maiden.triggerCast();
      this.commit('thunder_chain');
      return;
    }

    if (inp.castHeld) {
      this.charge = Math.min(1, this.charge + realDt * 0.65);
      if (activeArt === 'frost_breath') {
        this.d.elemental.pourFrost(aimPoint, this.d.terrain, this.d.vfx, worldDt);
        if (this.d.boss.bossId === 'ashking' && this.d.boss.active && Math.random() < realDt * 1.4 && aimPoint.distanceTo(this.d.boss.root.position) < 10) {
          this.hitBoss(aimPoint, 140, 'elements');
          feelBus.emit('thermal', { pos: aimPoint.clone() });
          this.d.rank.callout('❄️🔥 热冲击 · 骤冷碎甲！', '#67e8f9');
          this.d.rank.addScore(45);
        }
      } else if (activeArt === 'spring_growth') {
        if (Math.random() < realDt * 4) this.d.extra.castSpringGrowth(aimPoint, this.d.terrain, this.d.vfx, this.d.healPlayer);
      } else if (activeArt === 'nova_within') {
        this.d.extra.chargeNovaPreview(this.d.rig.playerPos, this.charge);
      } else if (activeArt === 'gather_seal') this.d.elemental.holdGather(aimPoint, worldDt, this.d.rigid);
      else if (activeArt === 'gaze_weight') this.d.elemental.holdGaze(aimPoint, worldDt, this.d.rigid, this.d.vfx);
    } else if (inp.castReleased) {
      if (activeArt === 'fire_talism') {
        this.d.elemental.throwFireball(origin, aimPoint, this.charge);
        if (this.d.terrain.isFrozenAt(aimPoint.x, aimPoint.z)) {
          feelBus.emit('thermal', { pos: aimPoint.clone() });
          this.d.rank.callout('🔥❄️ 热冲击 · 冰火相激！', '#fb923c');
          this.d.rank.addScore(55);
        }
        this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#ff7a1c');
        this.d.sound.playSwordHum(420);
        this.commit('fire_talism');
      } else if (activeArt === 'wind_gust') {
        this.d.extra.castWindGust(origin, aimPoint, this.charge, this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, 'elements'));
        this.d.sound.playSwordHum(560);
        this.commit('wind_gust');
      } else if (activeArt === 'nova_within') {
        this.d.extra.castNovaWithin(
          this.d.rig.playerPos, this.charge, this.d.rigid, this.d.terrain, this.d.vfx,
          (p, c, s) => this.d.combatFx.spawnImpact(p, c, s),
          (p, d) => this.hitBoss(p, d, 'karma')
        );
        this.d.sound.playExplosion(true);
        this.d.rig.shake = 0.72;
        this.commit('nova_within');
      } else if (activeArt === 'thunder_spear') {
        this.d.elemental.throwThunderSpear(origin, aimPoint, this.charge);
        this.d.prodVfx.spawnForwardWave(origin, aimPoint, '#4eb3ff');
        this.d.sound.playThunder();
        this.commit('thunder_spear');
      } else if (activeArt === 'sword_dageng') {
        this.d.swords.unleashDagengStrike(aimPoint, this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, 'sword'));
        this.d.magicArrays.spawnBurst(aimPoint, 9.5, '#fde047', 1.8);
        this.d.sound.playThunder();
        this.d.rig.shake = 0.55;
        this.commit('sword_dageng');
      } else if (activeArt === 'gather_seal') {
        this.d.elemental.releaseGather(this.d.rigid, this.d.terrain, this.d.vfx, (p, d) => this.hitBoss(p, d, sect));
        this.d.sound.playExplosion(true);
        this.d.rig.shake = 0.6;
        this.commit('gather_seal');
      } else if (activeArt === 'gaze_weight') {
        this.d.elemental.releaseGaze(this.d.vfx);
        this.commit('gaze_weight');
      }
      this.d.rank.addScore(35);
      this.d.maiden.triggerCast();
      this.charge = 0;
    }
  }
}
