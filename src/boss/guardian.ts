import * as THREE from 'three';
import type { BossId, Difficulty, SectId } from '../types';
import { RigidWorld } from '../physics/rigid';
import { VfxSystem } from '../vfx/particles';
import { CultivationTerrain } from '../world/terrain';
import { applyBossTheme, BOSS_ROSTER, buildDharmaWheelMesh, createBossBeamMeshes, createBossOrbMesh, DIFFICULTY_SCALE } from './bossVariants';
import { animateBossKit, buildBossModelKits, type BossModelKits } from './bossModels';
import { buildPioneerMechaRig, type PioneerMechaRig } from './pioneerMesh';
import { feelBus } from '../feel/bus';

interface BossOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  alive: boolean;
}

/**
 * 魔神傀儡 · 先驱零式 (Pioneer-01 Colossal Cyber Mecha Boss):
 * - 雕刻级机甲网格（斜切驾驶舱胸甲、涡轮核心、黄金 V-Fin 冠饰、步进式肩部轨道炮、反曲机械足与五叶空气动力光翼）
 * - 三态招式：猩红星核弹幕（可御剑劈碎）、机甲重踏震波、纯白内芯「翠绿轨道光束」斜向扫射
 */
export class DemonGuardian {
  readonly root: THREE.Group;
  private rig: PioneerMechaRig;
  private kits: BossModelKits;
  private dharmaWheel: THREE.Group;
  private wheelAngle = 0;
  private wheelTargetAngle = 0;

  bossId: BossId = 'pioneer';
  bossName = BOSS_ROSTER.pioneer.name;
  hp = 2000;
  maxHp = 2000;
  posture = 600;
  maxPosture = 600;
  phaseText = BOSS_ROSTER.pioneer.titlePhase;
  postureState: '' | 'hot' | 'broke' = '';
  active = false;
  allyMode = false;
  difficulty: Difficulty = 'normal';
  adaptedSect: SectId | null = null;
  private sectAcc: Record<SectId, number> = { sword: 0, thunder: 0, elements: 0, karma: 0 };
  private baseCoreEmissive = 0.85;
  damageFilter?: (raw: number, hp: number, maxHp: number) => { dmg: number; phaseChanged: boolean; newPhaseIdx: number };
  onDefeated?: (bossId: BossId) => void;

  private headGroup: THREE.Group;
  private armL: THREE.Group;
  private armR: THREE.Group;
  private legL: THREE.Group;
  private legR: THREE.Group;
  private wingL: THREE.Group;
  private wingR: THREE.Group;
  private beamGroup = new THREE.Group();
  private beamCore: THREE.Mesh;
  private beamGlow: THREE.Mesh;
  private beamWarning: THREE.Mesh;
  private beamStart = new THREE.Vector3();
  private beamEnd = new THREE.Vector3();
  private orbs: BossOrb[] = [];

  private state: 'idle' | 'chase' | 'windup' | 'slam' | 'throw' | 'beamPrep' | 'beamFire' | 'stun' = 'idle';
  private timer = 0;
  private atkCooldown = 1.8;
  private shockRing: THREE.Mesh;
  private shockRadius = 0;
  private shockOn = false;
  private beamHitCooldown = 0;

  onImpact?: (pos: THREE.Vector3, colorHex: string, scale: number) => void;
  onCallout?: (text: string, color: string) => void;

  constructor(private scene: THREE.Scene) {
    this.rig = buildPioneerMechaRig();
    this.kits = buildBossModelKits(this.rig);
    this.root = this.rig.root;
    this.headGroup = this.rig.headGroup;
    this.armL = this.rig.armL;
    this.armR = this.rig.armR;
    this.legL = this.rig.legL;
    this.legR = this.rig.legR;
    this.wingL = this.rig.wingL;
    this.wingR = this.rig.wingR;

    this.dharmaWheel = buildDharmaWheelMesh();
    this.root.add(this.dharmaWheel);
    const fx = createBossBeamMeshes();
    this.shockRing = fx.shockRing;
    this.beamGroup = fx.group;
    this.beamCore = fx.core;
    this.beamGlow = fx.glow;
    this.beamWarning = fx.warning;
    scene.add(this.shockRing, this.beamGroup, this.root);
    this.root.visible = false;
  }

  setPreviewPose(heightAt: (x: number, z: number) => number, bossId: BossId = this.bossId): void {
    this.bossId = bossId;
    applyBossTheme(this.rig, this.dharmaWheel, bossId, this.kits);
    this.root.position.set(0, heightAt(0, -26), -26);
    this.root.rotation.y = 0;
    this.root.visible = true;
  }

  setTimeStopRim(active: boolean): void {
    if (!this.active) return;
    const p = BOSS_ROSTER[this.bossId];
    this.rig.coreMat.emissive.set(active ? p.rimHex : p.coreHex);
    this.rig.coreMat.emissiveIntensity = active ? 2.4 : this.baseCoreEmissive;
  }

  hide(): void {
    this.active = false;
    this.allyMode = false;
    this.root.visible = false;
    this.beamGroup.visible = false;
    this.shockRing.visible = false;
    feelBus.emit('peril', null);
    for (const o of this.orbs) this.scene.remove(o.mesh);
    this.orbs = [];
  }

  spawnOrReset(heightAt: (x: number, z: number) => number, bossId: BossId = this.bossId, difficulty: Difficulty = 'normal', ally = false): void {
    const profile = BOSS_ROSTER[bossId];
    const scale = bossId === 'pioneer' ? DIFFICULTY_SCALE[difficulty] : DIFFICULTY_SCALE.normal;
    this.bossId = bossId;
    this.difficulty = difficulty;
    this.allyMode = ally;
    this.bossName = ally ? `护法神将 · ${profile.name}` : profile.name;
    this.maxHp = Math.round(profile.maxHp * scale.hp);
    this.hp = this.maxHp;
    this.maxPosture = profile.maxPosture;
    this.posture = profile.maxPosture;
    this.postureState = '';
    this.adaptedSect = null;
    this.sectAcc = { sword: 0, thunder: 0, elements: 0, karma: 0 };
    this.wheelAngle = 0;
    this.wheelTargetAngle = 0;

    applyBossTheme(this.rig, this.dharmaWheel, bossId, this.kits);
    (this.beamGlow.material as THREE.MeshBasicMaterial).color.set(profile.beamHex);
    (this.shockRing.material as THREE.MeshBasicMaterial).color.set(profile.coreHex);

    this.active = true;
    const y = heightAt(0, -26);
    this.root.position.set(0, y, -26);
    this.root.rotation.y = 0;
    this.root.visible = true;
    this.state = 'chase';
    this.atkCooldown = 1.6;
    this.beamGroup.visible = false;
    this.phaseText = ally ? '契约显圣 · 护法降魔' : profile.titlePhase;
    for (const o of this.orbs) this.scene.remove(o.mesh);
    this.orbs = [];

    if (!ally) {
      feelBus.emit('hud:hush', { s: 1.5 });
      feelBus.emit('boss:card', { bossId, name: profile.name, epithet: profile.subtitle, line: profile.introLine });
    }
  }

  takeDamage(pos: THREE.Vector3, amount: number, vfx: VfxSystem, sect: SectId = 'sword'): void {
    if (!this.active || this.allyMode) return;
    const center = this.root.position.clone().add(new THREE.Vector3(0, 6, 0));
    if (pos.distanceTo(center) > 8.5) return;

    let dmg = amount;
    if (this.bossId === 'mahoraga') {
      if (this.adaptedSect === sect && this.state !== 'stun') {
        dmg *= 0.38;
      } else {
        this.sectAcc[sect] += amount;
        if (this.sectAcc[sect] >= 320 && this.adaptedSect !== sect) {
          this.adaptedSect = sect;
          this.sectAcc[sect] = 0;
          this.wheelTargetAngle += Math.PI * 0.25;
          this.hp = Math.min(this.maxHp, this.hp + 75);
          this.phaseText = `法轮旋转 · 已适应[${sect}]！`;
          this.onCallout?.('☸️ 法轮旋转 · 已适应当前流派！请切换神通', '#fde047');
        }
      }
    }

    if (this.state === 'beamPrep' && dmg >= 140) {
      feelBus.emit('verdictBroken', { pos: center.clone() });
      feelBus.emit('opening', { duration: 8, reason: '打断终极吟唱' });
      this.state = 'stun';
      this.timer = 3.6;
      this.beamGroup.visible = false;
      feelBus.emit('peril', null);
      this.phaseText = '咏唱击破 · 核心门户大开！';
    }

    if (this.state === 'stun') dmg *= 1.45;
    if (this.damageFilter) {
      const res = this.damageFilter(dmg, this.hp, this.maxHp);
      dmg = res.dmg;
      if (res.phaseChanged) {
        const prof = BOSS_ROSTER[this.bossId];
        this.phaseText = prof.epithets[Math.min(2, res.newPhaseIdx)];
        const line = prof.phaseLines[Math.min(1, res.newPhaseIdx - 1)];
        feelBus.emit('boss:say', { text: line, color: prof.coreHex });
      }
    }

    this.hp = Math.max(0, this.hp - dmg);
    this.posture = Math.max(0, this.posture - dmg * 0.48);
    this.postureState = this.posture < this.maxPosture * 0.28 ? 'hot' : '';
    feelBus.emit('hit', { pos: pos.clone(), dmg, heavy: dmg >= 120, color: BOSS_ROSTER[this.bossId].coreHex });
    vfx.burst(pos, '#38bdf8', 14, 7);

    if (this.posture <= 0 && this.state !== 'stun' && this.hp > 0) {
      this.state = 'stun';
      this.timer = 3.6;
      this.beamGroup.visible = false;
      feelBus.emit('peril', null);
      if (this.bossId === 'mahoraga' && this.adaptedSect) {
        feelBus.emit('wheelJam', { pos: center.clone() });
      }
      this.adaptedSect = null;
      this.posture = this.maxPosture;
      this.postureState = 'broke';
      this.hp = Math.max(0, this.hp - Math.min(180, this.hp * 0.08));
      this.phaseText = '架势崩解 · 核心裸露！';
      feelBus.emit('posture:break', { bossId: this.bossId, pos: center.clone() });
      this.onCallout?.('⚡ 架势崩解！绝技窗口已开启', '#f59e0b');
      this.onImpact?.(center, '#f59e0b', 2.2);
    }

    if (this.hp <= 0) {
      this.active = false;
      this.beamGroup.visible = false;
      feelBus.emit('peril', null);
      const prof = BOSS_ROSTER[this.bossId];
      this.phaseText = '神躯 核心崩解';
      feelBus.emit('boss:fallen', { text: prof.fallenText, victory: true });
      this.onCallout?.(`🏆 斩灭 ${this.bossName}！`, '#34f5a5');
      vfx.burst(center, '#34f5a5', 70, 19);
      this.onImpact?.(center, '#ff4d6d', 2.6);
      this.root.visible = false;
      this.onDefeated?.(this.bossId);
    }
  }

  tryCutOrbsNear(center: THREE.Vector3, radius: number, vfx: VfxSystem): number {
    let cuts = 0;
    for (const o of this.orbs) {
      if (!o.alive) continue;
      if (o.pos.distanceTo(center) < radius + 1.5) {
        o.alive = false;
        this.scene.remove(o.mesh);
        vfx.burst(o.pos, '#38bdf8', 26, 11);
        this.onImpact?.(o.pos, '#38bdf8', 1.2);
        this.hp = Math.max(0, this.hp - 120);
        this.phaseText = '斩落星核 · 机甲硬直！';
        this.state = 'stun';
        this.timer = 1.8;
        cuts++;
      }
    }
    return cuts;
  }

  private positionBeam(start: THREE.Vector3, end: THREE.Vector3, radius: number, isWarning: boolean): void {
    const dir = end.clone().sub(start);
    const len = Math.max(0.5, dir.length());
    this.beamGroup.position.copy(start);
    this.beamGroup.lookAt(end);
    this.beamWarning.visible = isWarning;
    this.beamCore.visible = !isWarning;
    this.beamGlow.visible = !isWarning;
    if (isWarning) {
      this.beamWarning.scale.set(0.14, 0.14, len);
    } else {
      this.beamCore.scale.set(radius * 0.36, radius * 0.36, len);
      this.beamGlow.scale.set(radius, radius, len);
    }
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerShielding: boolean,
    terrain: CultivationTerrain,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onDamagePlayer: (dmg: number, knock: THREE.Vector3) => void
  ): void {
    if (!this.active) return;

    const hpFrac = this.hp / this.maxHp;
    const diffScale = this.bossId === 'pioneer' ? DIFFICULTY_SCALE[this.difficulty] : DIFFICULTY_SCALE.normal;
    const baseSpd = BOSS_ROSTER[this.bossId].speedMult * diffScale.spd;
    const speedMult = (hpFrac < 0.35 ? 1.55 : hpFrac < 0.7 ? 1.25 : 1.0) * baseSpd;

    if (this.dharmaWheel.visible) {
      this.wheelAngle = THREE.MathUtils.lerp(this.wheelAngle, this.wheelTargetAngle, Math.min(1, dt * 7));
      this.dharmaWheel.rotation.z = this.wheelAngle + Math.sin(elapsed * 1.2) * 0.04;
    }
    animateBossKit(this.kits, this.bossId, elapsed);

    const toPlayer = new THREE.Vector3(playerPos.x - this.root.position.x, 0, playerPos.z - this.root.position.z);
    const dist = toPlayer.length();
    const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
    if (this.state !== 'beamFire') {
      this.root.rotation.y += (targetYaw - this.root.rotation.y) * Math.min(1, dt * 4.5);
    }

    const groundY = terrain.heightAt(this.root.position.x, this.root.position.z);
    this.root.position.y = groundY;
    this.headGroup.rotation.y = Math.sin(elapsed * 2.1) * 0.08;
    this.wingL.rotation.y = 0.16 + Math.sin(elapsed * 3.5) * 0.08;
    this.wingR.rotation.y = -0.16 - Math.sin(elapsed * 3.5) * 0.08;

    this.timer -= dt;
    this.atkCooldown -= dt * speedMult;
    this.beamHitCooldown = Math.max(0, this.beamHitCooldown - dt);

    if (this.state === 'beamPrep') {
      feelBus.emit('peril', { pos: this.root.position.clone().add(new THREE.Vector3(0, 7.6, 0)), eta: Math.max(0, this.timer) });
    } else if (this.state !== 'windup') {
      feelBus.emit('peril', null);
    }

    if (this.state === 'stun') {
      this.beamGroup.visible = false;
      this.armL.rotation.x = 0.45;
      this.armR.rotation.x = 0.45;
      if (this.timer <= 0) {
        this.state = 'chase';
        this.postureState = '';
        this.phaseText = BOSS_ROSTER[this.bossId].titlePhase;
      }
    } else if (this.state === 'chase') {
      this.beamGroup.visible = false;
      if (dist > 11) {
        const dir = toPlayer.normalize();
        const step = 7.4 * speedMult * dt;
        this.root.position.x += dir.x * step;
        this.root.position.z += dir.z * step;
        this.legL.rotation.x = Math.sin(elapsed * 7) * 0.38;
        this.legR.rotation.x = -Math.sin(elapsed * 7) * 0.38;
        this.armL.rotation.x = -Math.sin(elapsed * 7) * 0.28;
        this.armR.rotation.x = Math.sin(elapsed * 7) * 0.28;
      }

      if (this.atkCooldown <= 0 && !this.allyMode) {
        const roll = Math.random();
        if (dist < 14 && roll < 0.38) {
          this.state = 'windup';
          this.timer = 0.85 / speedMult;
          this.phaseText = '机甲蓄力 · 重力震踏！';
        } else if (roll < 0.72) {
          this.state = 'beamPrep';
          this.timer = 0.9;
          this.beamStart.copy(this.root.position).add(new THREE.Vector3(0, 7.6, 0));
          this.beamEnd.copy(playerPos).add(new THREE.Vector3(0, 0.8, 0));
          this.beamGroup.visible = true;
          this.positionBeam(this.beamStart, this.beamEnd, 1.0, true);
          this.phaseText = '警告 · 翠绿轨道光束锁定！';
        } else {
          this.state = 'throw';
          this.timer = 0.6;
          this.spawnOrb(playerPos);
          this.phaseText = '肩炮齐射 · 御剑可劈碎！';
        }
      }
    } else if (this.state === 'windup') {
      this.armL.rotation.x = -2.35;
      this.armR.rotation.x = -2.35;
      if (this.timer <= 0) {
        this.state = 'slam';
        this.timer = 0.45;
        const slamPos = this.root.position.clone().add(new THREE.Vector3(0, 0.3, 0).addScaledVector(toPlayer.normalize(), 3));
        terrain.digCrater(slamPos.x, slamPos.z, 5.4, 1.4);
        rigid.blast(slamPos, 9, 420, 0.55);
        vfx.burst(slamPos, '#34f5a5', 42, 14);
        this.onImpact?.(slamPos, '#ff4d6d', 1.8);
        this.shockOn = true;
        this.shockRadius = 1.0;
        this.shockRing.position.set(slamPos.x, terrain.heightAt(slamPos.x, slamPos.z) + 0.15, slamPos.z);
        this.shockRing.visible = true;
        if (playerPos.distanceTo(slamPos) < 9.5) {
          const mult = playerShielding ? 0.25 : 1;
          if (playerShielding) feelBus.emit('deflect', { pos: slamPos.clone() });
          onDamagePlayer(22 * diffScale.dmg * mult, toPlayer.normalize().multiplyScalar(14 * mult).setY(6));
        }
        this.atkCooldown = 1.8;
      }
    } else if (this.state === 'slam') {
      this.armL.rotation.x = 0.55;
      this.armR.rotation.x = 0.55;
      if (this.timer <= 0) this.state = 'chase';
    } else if (this.state === 'beamPrep') {
      this.armL.rotation.x = -1.2;
      this.armR.rotation.x = -1.2;
      this.beamStart.copy(this.root.position).add(new THREE.Vector3(0, 7.6, 0));
      this.positionBeam(this.beamStart, this.beamEnd, 1.1, true);
      if (this.timer <= 0) {
        this.state = 'beamFire';
        this.timer = 1.35;
        this.phaseText = '高能释放 · 翠绿轨道光束！';
      }
    } else if (this.state === 'beamFire') {
      this.beamStart.copy(this.root.position).add(new THREE.Vector3(0, 7.6, 0));
      const sweep = new THREE.Vector3(Math.sin(elapsed * 2.4) * 5.2, 0, Math.cos(elapsed * 1.9) * 3.5);
      const impact = this.beamEnd.clone().addScaledVector(sweep, 0.25);
      impact.y = terrain.heightAt(impact.x, impact.z) + 0.2;
      this.positionBeam(this.beamStart, impact, 1.15 + Math.sin(elapsed * 24) * 0.15, false);

      if (Math.random() < 0.65) vfx.burst(impact, '#34f5a5', 5, 8);
      if (this.beamHitCooldown <= 0) {
        this.beamHitCooldown = 0.16;
        terrain.digCrater(impact.x, impact.z, 2.2, 0.35);
        rigid.blast(impact, 4.5, 160, 0.45);
        this.onImpact?.(impact, '#34f5a5', 0.9);
        const closest = new THREE.Line3(this.beamStart, impact).closestPointToPoint(playerPos, true, new THREE.Vector3());
        if (closest.distanceTo(playerPos) < 2.2) {
          const mult = playerShielding ? 0.22 : 1;
          if (playerShielding) feelBus.emit('deflect', { pos: impact.clone() });
          onDamagePlayer(11 * diffScale.dmg * mult, toPlayer.normalize().multiplyScalar(9 * mult).setY(4));
        }
      }

      if (this.timer <= 0) {
        this.beamGroup.visible = false;
        this.state = 'chase';
        this.atkCooldown = 2.0;
        this.phaseText = '先驱零式 · 冷却充能';
      }
    } else if (this.state === 'throw') {
      this.armR.rotation.x = -1.6;
      if (this.timer <= 0) {
        this.state = 'chase';
        this.atkCooldown = 1.6;
      }
    }

    if (this.shockOn) {
      this.shockRadius += dt * 28;
      this.shockRing.scale.setScalar(this.shockRadius);
      (this.shockRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - this.shockRadius / 18);
      if (this.shockRadius > 18) {
        this.shockOn = false;
        this.shockRing.visible = false;
      }
    }

    for (const o of this.orbs) {
      if (!o.alive) continue;
      o.pos.addScaledVector(o.vel, dt);
      o.mesh.position.copy(o.pos);
      o.mesh.rotation.y += dt * 4;
      const gy = terrain.heightAt(o.pos.x, o.pos.z);
      if (o.pos.y <= gy + 0.6 || o.pos.distanceTo(playerPos) < 1.9) {
        o.alive = false;
        this.scene.remove(o.mesh);
        const mult = playerShielding ? 0.2 : 1;
        terrain.digCrater(o.pos.x, o.pos.z, 3.6, 1.0);
        rigid.blast(o.pos, 7.5, 340, 0.55);
        vfx.burst(o.pos, '#ff3366', 36, 12);
        this.onImpact?.(o.pos, '#ff4d6d', 1.45);
        if (o.pos.distanceTo(playerPos) < 4.8) {
          if (playerShielding) feelBus.emit('deflect', { pos: o.pos.clone() });
          onDamagePlayer(18 * diffScale.dmg * mult, o.vel.clone().normalize().multiplyScalar(11 * mult).setY(5));
        }
      }
    }
    this.orbs = this.orbs.filter((o) => o.alive);
  }

  private spawnOrb(playerPos: THREE.Vector3): void {
    const orb = createBossOrbMesh();
    const start = this.root.position.clone().add(new THREE.Vector3(0, 8.6, 0));
    orb.position.copy(start);
    this.scene.add(orb);
    const vel = playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(start).normalize().multiplyScalar(23);
    this.orbs.push({ mesh: orb as unknown as THREE.Mesh, pos: start, vel, alive: true });
  }
}
