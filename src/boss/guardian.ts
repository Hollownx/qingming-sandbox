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
 * 镇狱炎魔 Boss（借鉴 Hyperion 狂暴机制与斩日反制玩法的纯原创程序化巨像）：
 * - 由黑岩躯干、熔岩裂隙胸核、双臂及烈日首级构成层级骨架；
 * - 随生命值下降加速攻速与步频，70%/35% 血量分别激活狂暴连砸与投掷大日火球（可被剑修“一剑断山”劈碎）。
 */
export class DemonGuardian {
  readonly root = new THREE.Group();
  hp = 1800;
  readonly maxHp = 1800;
  phaseText = '巡航镇守';
  active = false;

  private sunHead: THREE.Mesh;
  private armL: THREE.Group;
  private armR: THREE.Group;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private coreMat: THREE.MeshBasicMaterial;
  private orbs: BossOrb[] = [];

  private state: 'idle' | 'chase' | 'windup' | 'slam' | 'throw' | 'stun' = 'idle';
  private timer = 0;
  private atkCooldown = 2.0;
  private shockRing: THREE.Mesh;
  private shockRadius = 0;
  private shockOn = false;

  constructor(private scene: THREE.Scene) {
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x1b191d });
    this.coreMat = new THREE.MeshBasicMaterial({ color: 0xff621a });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.4, 2.0), rockMat);
    torso.position.y = 6.2;
    torso.castShadow = true;
    this.root.add(torso);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 1), this.coreMat);
    core.position.set(0, 6.4, 0.75);
    this.root.add(core);

    this.sunHead = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.35, 2),
      new THREE.MeshBasicMaterial({ color: 0xffb42a })
    );
    this.sunHead.position.set(0, 9.6, 0);
    this.root.add(this.sunHead);

    const mkArm = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * 2.3, 8.0, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(1.0, 3.8, 1.0), rockMat);
      upper.position.y = -1.7;
      upper.castShadow = true;
      const fist = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), this.coreMat);
      fist.position.y = -3.8;
      g.add(upper, fist);
      this.root.add(g);
      return g;
    };
    this.armL = mkArm(-1);
    this.armR = mkArm(1);

    this.legL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.0, 1.3), rockMat);
    this.legL.position.set(-1.0, 2.0, 0);
    this.legL.castShadow = true;
    this.legR = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.0, 1.3), rockMat);
    this.legR.position.set(1.0, 2.0, 0);
    this.legR.castShadow = true;
    this.root.add(this.legL, this.legR);

    this.shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0xff7a1c, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.shockRing.rotation.x = -Math.PI / 2;
    this.shockRing.visible = false;
    scene.add(this.shockRing);

    this.root.position.set(0, 1.5, -42);
    this.root.visible = false;
    scene.add(this.root);
  }

  spawnOrReset(heightAt: (x: number, z: number) => number): void {
    this.hp = this.maxHp;
    this.active = true;
    this.root.visible = true;
    this.root.position.set(0, heightAt(0, -42), -42);
    this.state = 'chase';
    this.atkCooldown = 2.0;
    this.phaseText = '镇狱初现';
    for (const o of this.orbs) this.scene.remove(o.mesh);
    this.orbs.length = 0;
  }

  takeDamage(pos: THREE.Vector3, amount: number, vfx: VfxSystem): void {
    if (!this.active || this.hp <= 0) return;
    const d = pos.distanceTo(this.root.position.clone().add(new THREE.Vector3(0, 5, 0)));
    if (d > 11.5) return;
    const falloff = Math.max(0.25, 1 - d / 12);
    this.hp = Math.max(0, this.hp - amount * falloff);
    vfx.burst(pos, '#ffb42a', 14, 10, 0.35);
    if (this.hp <= 0) {
      this.active = false;
      this.phaseText = '已伏诛';
      vfx.burst(this.root.position.clone().add(new THREE.Vector3(0, 5, 0)), '#ffe066', 80, 22, 0.6);
      this.root.visible = false;
    }
  }

  /** 剑修“一剑断山”可将 Boss 正在飞行的烈日火球直接劈碎并对其造成硬直 */
  tryCutOrbsNear(center: THREE.Vector3, radius: number, vfx: VfxSystem): boolean {
    let hit = false;
    for (const o of this.orbs) {
      if (o.alive && o.pos.distanceTo(center) < radius) {
        o.alive = false;
        this.scene.remove(o.mesh);
        vfx.burst(o.pos, '#fff1c9', 36, 16, 0.45);
        this.hp = Math.max(0, this.hp - 120);
        this.state = 'stun';
        this.timer = 1.6;
        hit = true;
      }
    }
    return hit;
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
    if (!this.active || this.hp <= 0) {
      this.shockRing.visible = false;
      return;
    }

    const lost = 1 - this.hp / this.maxHp;
    const tempo = 1 + lost * 0.65;
    this.phaseText = this.hp < this.maxHp * 0.3 ? '灭世狂暴' : this.hp < this.maxHp * 0.7 ? '熔岩沸腾' : '镇狱巡航';
    this.coreMat.color.setHSL(0.05 + Math.sin(elapsed * 6) * 0.02, 1, 0.48 + lost * 0.16);
    this.sunHead.rotation.y += dt * (1.2 + lost * 2.5);

    // 面向玩家
    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const dist = Math.hypot(dx, dz) || 1;
    const targetYaw = Math.atan2(dx, dz);
    this.root.rotation.y = targetYaw;

    this.atkCooldown -= dt * tempo;
    this.timer -= dt;

    if (this.state === 'stun') {
      this.armL.rotation.x = 0.4;
      this.armR.rotation.x = 0.4;
      if (this.timer <= 0) this.state = 'chase';
    } else if (this.state === 'chase') {
      const spd = 6.5 * tempo;
      if (dist > 8.5) {
        this.root.position.x += (dx / dist) * spd * dt;
        this.root.position.z += (dz / dist) * spd * dt;
      }
      this.legL.rotation.x = Math.sin(elapsed * 5 * tempo) * 0.45;
      this.legR.rotation.x = -Math.sin(elapsed * 5 * tempo) * 0.45;
      this.armL.rotation.x = -this.legL.rotation.x * 0.6;
      this.armR.rotation.x = -this.legR.rotation.x * 0.6;

      if (this.atkCooldown <= 0) {
        if (dist < 13) {
          this.state = 'windup';
          this.timer = 0.9 / tempo;
        } else {
          this.state = 'throw';
          this.timer = 0.7 / tempo;
        }
      }
    } else if (this.state === 'windup') {
      this.armL.rotation.x = -2.3;
      this.armR.rotation.x = -2.3;
      if (this.timer <= 0) {
        this.state = 'slam';
        this.timer = 0.55;
        this.atkCooldown = 2.6;
        // 震地冲击波
        const slamAt = this.root.position.clone().add(new THREE.Vector3((dx / dist) * 5.2, 0.2, (dz / dist) * 5.2));
        rigid.blast(slamAt, 12, 22, 0.65);
        terrain.ignite(slamAt.x, slamAt.z, 4.5, true);
        vfx.burst(slamAt, '#ff7a1c', 40, 15, 0.45);
        this.shockOn = true;
        this.shockRadius = 1.0;
        this.shockRing.position.copy(slamAt);
        this.shockRing.visible = true;
      }
    } else if (this.state === 'slam') {
      this.armL.rotation.x = 0.6;
      this.armR.rotation.x = 0.6;
      if (this.timer <= 0) this.state = 'chase';
    } else if (this.state === 'throw') {
      this.armR.rotation.x = -1.8;
      if (this.timer <= 0) {
        this.state = 'chase';
        this.atkCooldown = 2.8;
        const orbPos = this.root.position.clone().add(new THREE.Vector3(0, 9.5, 0));
        const vel = playerPos.clone().add(new THREE.Vector3(0, 1.2, 0)).sub(orbPos).normalize().multiplyScalar(28 * tempo);
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(1.1, 14, 12),
          new THREE.MeshBasicMaterial({ color: 0xff922b })
        );
        mesh.position.copy(orbPos);
        this.scene.add(mesh);
        this.orbs.push({ mesh, pos: orbPos, vel, alive: true });
      }
    }

    this.root.position.y = terrain.heightAt(this.root.position.x, this.root.position.z);

    // 冲击波扩张与玩家受击
    if (this.shockOn) {
      this.shockRadius += dt * 34;
      this.shockRing.scale.setScalar(this.shockRadius);
      const dp = Math.hypot(playerPos.x - this.shockRing.position.x, playerPos.z - this.shockRing.position.z);
      if (Math.abs(dp - this.shockRadius) < 1.3 && playerPos.y < this.shockRing.position.y + 2.1) {
        if (!playerShielding) {
          onDamagePlayer(18, new THREE.Vector3(dx / dist * 10, 7, dz / dist * 10));
        }
        this.shockOn = false;
      }
      if (this.shockRadius > 26) {
        this.shockOn = false;
        this.shockRing.visible = false;
      }
    }

    // 大日火球飞行与青莲剑盾弹反
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      if (!o.alive) {
        this.orbs.splice(i, 1);
        continue;
      }
      o.pos.addScaledVector(o.vel, dt);
      o.mesh.position.copy(o.pos);
      const dp = o.pos.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 1.3, 0)));
      if (dp < 4.2 && playerShielding) {
        // 剑盾弹反！
        o.vel.negate().multiplyScalar(1.4);
        vfx.burst(o.pos, '#34f5a5', 22, 12, 0.35);
      } else if (dp < 1.8) {
        onDamagePlayer(22, o.vel.clone().normalize().multiplyScalar(14));
        o.alive = false;
        this.scene.remove(o.mesh);
        vfx.burst(o.pos, '#ff7a1c', 28, 12, 0.4);
      } else if (o.pos.distanceTo(this.root.position.clone().add(new THREE.Vector3(0, 6, 0))) < 4.5 && o.vel.dot(this.root.position.clone().sub(o.pos)) > 0) {
        this.takeDamage(o.pos, 210, vfx);
        o.alive = false;
        this.scene.remove(o.mesh);
      } else if (o.pos.y < terrain.heightAt(o.pos.x, o.pos.z) || o.pos.length() > 140) {
        rigid.blast(o.pos, 7, 15, 0.5);
        terrain.ignite(o.pos.x, o.pos.z, 4, true);
        vfx.burst(o.pos, '#ff7a1c', 24, 12, 0.4);
        o.alive = false;
        this.scene.remove(o.mesh);
      }
    }
  }
}
