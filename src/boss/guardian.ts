import * as THREE from 'three';
import { RigidWorld } from '../physics/rigid';
import { VfxSystem } from '../vfx/particles';
import { CultivationTerrain } from '../world/terrain';

interface BossOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  alive: boolean;
}

/**
 * 魔神傀儡 · 先驱零式 (Pioneer-01 Cyber Mecha Boss):
 * - 白银装甲 + 钛黑骨架 + 镀金 V-Fin 冠饰 + 猩红复眼 + 浮游机翼喷口
 * - 三种招式循环：猩红等离火球（可御剑劈碎）、大地机甲震踏、斜向「翠绿轨道光束」扫射
 */
export class DemonGuardian {
  readonly root = new THREE.Group();
  hp = 2000;
  readonly maxHp = 2000;
  phaseText = '高天巡航 · PIONEER-01';
  active = false;

  private headGroup = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();
  private visorMat: THREE.MeshStandardMaterial;
  private coreMat: THREE.MeshStandardMaterial;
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

  constructor(private scene: THREE.Scene) {
    const whitePlate = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.78,
      roughness: 0.20,
    });
    const darkFrame = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.90,
      roughness: 0.26,
    });
    const goldTrim = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.92,
      roughness: 0.16,
    });
    this.visorMat = new THREE.MeshStandardMaterial({
      color: 0xff2a4b,
      emissive: 0xff1e42,
      emissiveIntensity: 2.2,
    });
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0x34f5a5,
      emissive: 0x10b981,
      emissiveIntensity: 1.8,
    });

    // Armored torso + chest emerald orbital emitter
    const torso = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.0, 2.2), whitePlate);
    torso.position.y = 6.4;
    torso.castShadow = true;
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.8, 2.45), darkFrame);
    chestPlate.position.y = 7.0;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), this.coreMat);
    core.position.set(0, 6.8, 1.2);
    const goldCollar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.45, 2.5), goldTrim);
    goldCollar.position.y = 8.15;
    this.root.add(torso, chestPlate, core, goldCollar);

    // Mecha head + V-Fin + piercing red eyes
    this.headGroup.position.set(0, 9.25, 0);
    const helm = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.45, 1.65), whitePlate);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.28, 0.16), this.visorMat);
    visor.position.set(0, 0.05, 0.82);
    const finL = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 0.12), goldTrim);
    finL.position.set(-0.75, 0.85, 0.72);
    finL.rotation.z = -0.45;
    const finR = finL.clone();
    finR.position.x = 0.75;
    finR.rotation.z = 0.45;
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.9, 4), goldTrim);
    crest.position.set(0, 1.05, 0.4);
    this.headGroup.add(helm, visor, finL, finR, crest);
    this.root.add(this.headGroup);

    // Shoulder cannon pods + heavy arms
    this.buildArm(this.armL, -2.55, whitePlate, darkFrame, goldTrim);
    this.buildArm(this.armR, 2.55, whitePlate, darkFrame, goldTrim);
    this.root.add(this.armL, this.armR);

    // Mechanical legs
    this.buildLeg(this.legL, -1.15, whitePlate, darkFrame);
    this.buildLeg(this.legR, 1.15, whitePlate, darkFrame);
    this.root.add(this.legL, this.legR);

    // High-mobility white/emerald wing thrusters
    this.buildWing(this.wingL, -1, whitePlate, goldTrim);
    this.buildWing(this.wingR, 1, whitePlate, goldTrim);
    this.root.add(this.wingL, this.wingR);

    // Ground slam shock ring
    const ringGeo = new THREE.RingGeometry(0.8, 1.4, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.shockRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x34f5a5, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.shockRing.visible = false;
    scene.add(this.shockRing);

    // Diagonal Emerald Orbital Beam (global scene coordinates)
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    unitCyl.translate(0, 0.5, 0);
    unitCyl.rotateX(Math.PI / 2);
    this.beamCore = new THREE.Mesh(
      unitCyl,
      new THREE.MeshBasicMaterial({ color: 0xecfdf5, transparent: true, opacity: 0.96 })
    );
    this.beamGlow = new THREE.Mesh(
      unitCyl,
      new THREE.MeshBasicMaterial({
        color: 0x34f5a5,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.beamWarning = new THREE.Mesh(
      unitCyl,
      new THREE.MeshBasicMaterial({
        color: 0xff2a4b,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    this.beamGroup.add(this.beamGlow, this.beamCore, this.beamWarning);
    this.beamGroup.visible = false;
    scene.add(this.beamGroup);

    this.root.visible = false;
    scene.add(this.root);
  }

  private buildArm(
    group: THREE.Group,
    x: number,
    whiteMat: THREE.Material,
    darkMat: THREE.Material,
    goldMat: THREE.Material
  ): void {
    group.position.set(x, 7.6, 0);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 2.0), whiteMat);
    pauldron.castShadow = true;
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 2.4, 10), darkMat);
    cannon.rotation.x = Math.PI * 0.5;
    cannon.position.set(0, 0.95, 0.5);
    const emitter = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 6, 16), this.coreMat);
    emitter.position.set(0, 0.95, 1.7);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.3, 1.0), darkMat);
    upper.position.y = -1.6;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.5, 1.35), whiteMat);
    forearm.position.y = -3.7;
    forearm.castShadow = true;
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.35, 1.42), goldMat);
    trim.position.y = -4.6;
    group.add(pauldron, cannon, emitter, upper, forearm, trim);
  }

  private buildLeg(group: THREE.Group, x: number, whiteMat: THREE.Material, darkMat: THREE.Material): void {
    group.position.set(x, 4.4, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 1.25), darkMat);
    thigh.position.y = -1.0;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 1.65), whiteMat);
    shin.position.y = -3.1;
    shin.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 2.4), darkMat);
    foot.position.set(0, -4.1, 0.35);
    group.add(thigh, shin, foot);
  }

  private buildWing(group: THREE.Group, side: -1 | 1, whiteMat: THREE.Material, goldMat: THREE.Material): void {
    group.position.set(side * 1.4, 7.2, -1.1);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(4.4 - i * 0.65, 0.55, 0.22), whiteMat);
      blade.position.set(side * (2.5 + i * 0.15), 1.4 - i * 0.95, -0.35 * i);
      blade.rotation.z = side * (0.42 - i * 0.22);
      blade.rotation.y = side * 0.28;
      blade.castShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(4.0 - i * 0.6, 0.12, 0.26), i === 0 ? goldMat : this.coreMat);
      trim.position.copy(blade.position);
      trim.position.y -= 0.25;
      trim.rotation.copy(blade.rotation);
      group.add(blade, trim);
    }
  }

  spawnOrReset(heightAt: (x: number, z: number) => number): void {
    this.hp = this.maxHp;
    this.active = true;
    const z = -26;
    const x = 0;
    const y = heightAt(x, z);
    this.root.position.set(x, y, z);
    this.root.rotation.y = 0;
    this.root.visible = true;
    this.state = 'chase';
    this.atkCooldown = 1.6;
    this.beamGroup.visible = false;
    this.phaseText = '高天巡航 · PIONEER-01';
    for (const o of this.orbs) this.scene.remove(o.mesh);
    this.orbs = [];
  }

  takeDamage(pos: THREE.Vector3, amount: number, vfx: VfxSystem): void {
    if (!this.active) return;
    const d = pos.distanceTo(this.root.position.clone().add(new THREE.Vector3(0, 6, 0)));
    if (d > 8.5) return;
    this.hp = Math.max(0, this.hp - amount);
    vfx.burst(pos, '#34f5a5', 14, 7);
    if (this.hp <= 0) {
      this.active = false;
      this.beamGroup.visible = false;
      this.phaseText = '机甲 核心崩解';
      vfx.burst(this.root.position.clone().add(new THREE.Vector3(0, 6, 0)), '#34f5a5', 70, 19);
      this.root.visible = false;
    }
  }

  tryCutOrbsNear(center: THREE.Vector3, radius: number, vfx: VfxSystem): boolean {
    let hit = false;
    for (const o of this.orbs) {
      if (!o.alive) continue;
      if (o.pos.distanceTo(center) < radius + 1.5) {
        o.alive = false;
        this.scene.remove(o.mesh);
        vfx.burst(o.pos, '#38bdf8', 26, 11);
        this.hp = Math.max(0, this.hp - 120);
        this.phaseText = '斩落星核 · 机甲硬直！';
        this.state = 'stun';
        this.timer = 1.8;
        hit = true;
      }
    }
    return hit;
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
      this.beamCore.scale.set(radius * 0.42, radius * 0.42, len);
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
    const speedMult = hpFrac < 0.35 ? 1.65 : hpFrac < 0.7 ? 1.3 : 1.0;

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

    if (this.state === 'stun') {
      this.beamGroup.visible = false;
      this.armL.rotation.x = 0.45;
      this.armR.rotation.x = 0.45;
      if (this.timer <= 0) {
        this.state = 'chase';
        this.phaseText = '先驱零式 · 全功率索敌';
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

      if (this.atkCooldown <= 0) {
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
        this.shockOn = true;
        this.shockRadius = 1.0;
        this.shockRing.position.set(slamPos.x, terrain.heightAt(slamPos.x, slamPos.z) + 0.15, slamPos.z);
        this.shockRing.visible = true;
        if (playerPos.distanceTo(slamPos) < 9.5) {
          const mult = playerShielding ? 0.25 : 1;
          onDamagePlayer(22 * mult, toPlayer.normalize().multiplyScalar(14 * mult).setY(6));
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
      // Sweep the ground impact point smoothly across the battlefield
      const sweep = new THREE.Vector3(Math.sin(elapsed * 2.4) * 5.2, 0, Math.cos(elapsed * 1.9) * 3.5);
      const impact = this.beamEnd.clone().addScaledVector(sweep, 0.25);
      impact.y = terrain.heightAt(impact.x, impact.z) + 0.2;
      this.positionBeam(this.beamStart, impact, 1.15 + Math.sin(elapsed * 24) * 0.15, false);

      if (Math.random() < 0.65) {
        vfx.burst(impact, '#34f5a5', 5, 8);
      }
      if (this.beamHitCooldown <= 0) {
        this.beamHitCooldown = 0.16;
        terrain.digCrater(impact.x, impact.z, 2.2, 0.35);
        rigid.blast(impact, 4.5, 160, 0.45);
        // Check distance from player to beam segment
        const closest = new THREE.Line3(this.beamStart, impact).closestPointToPoint(playerPos, true, new THREE.Vector3());
        if (closest.distanceTo(playerPos) < 2.2) {
          const mult = playerShielding ? 0.22 : 1;
          onDamagePlayer(11 * mult, toPlayer.normalize().multiplyScalar(9 * mult).setY(4));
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
        if (o.pos.distanceTo(playerPos) < 4.8) {
          onDamagePlayer(18 * mult, o.vel.clone().normalize().multiplyScalar(11 * mult).setY(5));
        }
      }
    }
    this.orbs = this.orbs.filter((o) => o.alive);
  }

  private spawnOrb(playerPos: THREE.Vector3): void {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.05, 1),
      new THREE.MeshBasicMaterial({ color: 0xff2a4b })
    );
    const start = this.root.position.clone().add(new THREE.Vector3(0, 8.6, 0));
    mesh.position.copy(start);
    this.scene.add(mesh);
    const vel = playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(start).normalize().multiplyScalar(23);
    this.orbs.push({ mesh, pos: start, vel, alive: true });
  }
}
