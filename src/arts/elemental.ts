import * as THREE from 'three';
import { RigidWorld } from '../physics/rigid';
import { CultivationTerrain } from '../world/terrain';
import { VfxSystem } from '../vfx/particles';

interface Projectile {
  kind: 'fire' | 'spear';
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  charge: number;
  age: number;
  planted: boolean;
  fuse: number;
}

/**
 * 雷修 / 五行符阵 / 体修 / 空间斩 核心法术执行器
 */
export class ElementalArts {
  private scene: THREE.Scene;
  private projectiles: Projectile[] = [];
  private lightningLines: THREE.LineSegments;
  private boltTimer = 0;

  // 聚灵镇岳球状态
  private gatherOrbMesh: THREE.Mesh;
  private gatherActive = false;
  private gatherCenter = new THREE.Vector3();
  private gatherCharge = 0;
  private capturedIds: number[] = [];

  // 千钧天眼 Mesh
  private gazeEyeMesh: THREE.Mesh;
  private gazePos = new THREE.Vector3();
  private gazeActive = false;
  private gazePower = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
    this.lightningLines = new THREE.LineSegments(
      lGeo,
      new THREE.LineBasicMaterial({ color: 0x80d8ff, transparent: true, opacity: 0.95 })
    );
    this.lightningLines.visible = false;
    scene.add(this.lightningLines);

    this.gatherOrbMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.2, 2),
      new THREE.MeshBasicMaterial({ color: 0x221833, wireframe: true })
    );
    this.gatherOrbMesh.visible = false;
    scene.add(this.gatherOrbMesh);

    this.gazeEyeMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 3.6, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff3b3b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      })
    );
    this.gazeEyeMesh.visible = false;
    scene.add(this.gazeEyeMesh);
  }

  throwFireball(origin: THREE.Vector3, target: THREE.Vector3, charge: number): void {
    const dir = target.clone().sub(origin);
    const dist = Math.max(2, dir.length());
    dir.normalize();
    const speed = 34 - 8 * charge;
    const vel = dir.multiplyScalar(speed);
    vel.y += (dist / speed) * 2.5;

    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.26 + 0.35 * charge, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff7a1c })
    );
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'fire',
      mesh,
      pos: origin.clone(),
      vel,
      charge,
      age: 0,
      planted: false,
      fuse: 0,
    });
  }

  throwThunderSpear(origin: THREE.Vector3, target: THREE.Vector3, charge: number): void {
    const dir = target.clone().sub(origin).normalize();
    const vel = dir.multiplyScalar(48);
    const geo = new THREE.CylinderGeometry(0.08, 0.14, 3.4 + charge * 2.5, 8);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x58c4ff }));
    mesh.position.copy(origin);
    mesh.lookAt(target);
    this.scene.add(mesh);

    this.projectiles.push({
      kind: 'spear',
      mesh,
      pos: origin.clone(),
      vel,
      charge,
      age: 0,
      planted: false,
      fuse: 0.55,
    });
  }

  castChainBolt(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    const attr = this.lightningLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const p0 = origin.clone().lerp(target, t0);
      const p1 = origin.clone().lerp(target, t1);
      if (i > 0) { p0.x += (Math.random() - 0.5) * 0.9; p0.y += (Math.random() - 0.5) * 0.9; }
      if (i < segs - 1) { p1.x += (Math.random() - 0.5) * 0.9; p1.y += (Math.random() - 0.5) * 0.9; }
      arr[i * 6] = p0.x; arr[i * 6 + 1] = p0.y; arr[i * 6 + 2] = p0.z;
      arr[i * 6 + 3] = p1.x; arr[i * 6 + 4] = p1.y; arr[i * 6 + 5] = p1.z;
    }
    attr.needsUpdate = true;
    this.lightningLines.visible = true;
    this.boltTimer = 0.14;

    rigid.blast(target, 4.2, 11, 0.45);
    terrain.ignite(target.x, target.z, 2.2, false);
    vfx.burst(target, '#7fd8ff', 18, 12, 0.25);
    onBossHit?.(target, 45);
  }

  pourFrost(target: THREE.Vector3, terrain: CultivationTerrain, vfx: VfxSystem, dt: number): void {
    terrain.freeze(target.x, target.z, 4.8);
    vfx.showSigil(target, 4.8, '#9fe6ff', 0.65);
    if (Math.random() < dt * 28) {
      vfx.spawn(
        target.x + (Math.random() - 0.5) * 4,
        target.y + 0.5,
        target.z + (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 2,
        1.4 + Math.random(),
        (Math.random() - 0.5) * 2,
        '#c2f0ff',
        0.65,
        0.28,
        0.04,
        -0.5
      );
    }
  }

  // 聚灵镇岳印：持续吸入砖块
  holdGather(target: THREE.Vector3, dt: number, rigid: RigidWorld): void {
    if (!this.gatherActive) {
      this.gatherActive = true;
      this.gatherCharge = 0;
      this.capturedIds.length = 0;
      this.gatherCenter.copy(target).add(new THREE.Vector3(0, 16, 0));
    }
    this.gatherCharge = Math.min(1, this.gatherCharge + dt * 0.35);
    this.gatherOrbMesh.visible = true;
    this.gatherOrbMesh.position.copy(this.gatherCenter);
    this.gatherOrbMesh.scale.setScalar(1 + this.gatherCharge * 2.5);
    this.gatherOrbMesh.rotation.y += dt * 2.2;

    const pullRadius = 24 + this.gatherCharge * 22;
    for (let i = 0; i < rigid.bodies.length; i++) {
      const b = rigid.bodies[i];
      if (b.fixed) continue;
      if (!b.captured && b.pos.distanceTo(target) < pullRadius && this.capturedIds.length < 48) {
        if (Math.random() < dt * 4.5) {
          b.captured = true;
          b.asleep = false;
          this.capturedIds.push(i);
          for (const w of rigid.welds) {
            if (w.a === i || w.b === i) w.broken = true;
          }
        }
      }
      if (b.captured) {
        const orbitA = i * 0.9 + this.gatherCharge * 6;
        const r = 1.6 + (i % 5) * 0.45;
        const goal = new THREE.Vector3(
          this.gatherCenter.x + Math.cos(orbitA) * r,
          this.gatherCenter.y + Math.sin(orbitA * 0.7) * 1.4,
          this.gatherCenter.z + Math.sin(orbitA) * r
        );
        b.pos.lerp(goal, Math.min(1, dt * 4));
        b.vel.set(0, 0, 0);
      }
    }
  }

  releaseGather(
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    if (!this.gatherActive) return;
    this.gatherActive = false;
    this.gatherOrbMesh.visible = false;

    const impact = new THREE.Vector3(
      this.gatherCenter.x,
      terrain.heightAt(this.gatherCenter.x, this.gatherCenter.z),
      this.gatherCenter.z
    );
    const power = 14 + this.gatherCharge * 22;
    for (const id of this.capturedIds) {
      const b = rigid.bodies[id];
      b.captured = false;
      b.pos.copy(impact).add(new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 4, (Math.random() - 0.5) * 4));
      b.vel.set((Math.random() - 0.5) * 18, 8 + Math.random() * 12, (Math.random() - 0.5) * 18);
    }
    this.capturedIds.length = 0;
    terrain.digCrater(impact.x, impact.z, 5 + this.gatherCharge * 4.5, 1.4 + this.gatherCharge * 1.8);
    rigid.blast(impact, 12 + this.gatherCharge * 10, power, 0.65);
    vfx.burst(impact, '#f1d698', 50, 16, 0.5);
    onBossHit?.(impact, 180 + this.gatherCharge * 160);
  }

  // 千钧天眼
  holdGaze(target: THREE.Vector3, dt: number, rigid: RigidWorld, vfx: VfxSystem): void {
    this.gazeActive = true;
    this.gazePos.copy(target);
    this.gazePower = Math.min(1, this.gazePower + dt * 0.45);
    this.gazeEyeMesh.visible = true;
    this.gazeEyeMesh.position.set(target.x, target.y + 15, target.z);
    this.gazeEyeMesh.lookAt(target.x, target.y, target.z);
    this.gazeEyeMesh.scale.setScalar(1 + this.gazePower * 1.4);

    const radius = 8 + this.gazePower * 10;
    vfx.showSigil(target, radius, '#ff3b3b', 0.85);
    rigid.crushRegion(target, radius, 1 + this.gazePower * 2.5, dt);
  }

  releaseGaze(vfx: VfxSystem): void {
    if (!this.gazeActive) return;
    this.gazeActive = false;
    this.gazePower = 0;
    this.gazeEyeMesh.visible = false;
    vfx.showSigil(this.gazePos, 1, '#ff3b3b', 0);
  }

  // 👍 翠绿轨道光束轰击（玩家高能激光）
  onImpact?: (pos: THREE.Vector3, colorHex: string, scale: number) => void;
  private playerBeamTimer = 0;
  private playerBeamGroup: THREE.Group | null = null;
  private playerBeamCore: THREE.Mesh | null = null;
  private playerBeamGlow: THREE.Mesh | null = null;

  castOrbitalBeam(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    if (!this.playerBeamGroup) {
      this.playerBeamGroup = new THREE.Group();
      const cyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
      cyl.translate(0, 0.5, 0);
      cyl.rotateX(Math.PI / 2);
      this.playerBeamCore = new THREE.Mesh(
        cyl,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98 })
      );
      this.playerBeamGlow = new THREE.Mesh(
        cyl,
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.playerBeamGroup.add(this.playerBeamGlow, this.playerBeamCore);
      this.scene.add(this.playerBeamGroup);
    }

    const start = origin.clone().add(new THREE.Vector3(0, 0.3, 0));
    const len = Math.max(2, start.distanceTo(target));
    this.playerBeamGroup.position.copy(start);
    this.playerBeamGroup.lookAt(target);
    this.playerBeamGroup.visible = true;
    this.playerBeamCore?.scale.set(0.24, 0.24, len);
    this.playerBeamGlow?.scale.set(0.95, 0.95, len);
    this.playerBeamTimer = 0.26;

    terrain.digCrater(target.x, target.z, 2.4, 0.4);
    rigid.blast(target, 5.2, 190, 0.55);
    vfx.burst(target, '#34f5a5', 14, 10, 0.25);
    this.onImpact?.(target, '#34f5a5', 0.95);
    onBossHit?.(target, 58);
  }

  // 星坠破空落地
  triggerNadirImpact(
    pos: THREE.Vector3,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    terrain.digCrater(pos.x, pos.z, 8.5, 2.2);
    rigid.blast(pos, 18, 32, 0.8);
    vfx.burst(pos, '#9fd6ff', 70, 22, 0.55);
    this.onImpact?.(pos, '#38bdf8', 2.4);
    onBossHit?.(pos, 260);
  }

  update(
    dt: number,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onExplosionSound: (heavy: boolean) => void,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    if (this.playerBeamTimer > 0) {
      this.playerBeamTimer -= dt;
      if (this.playerBeamTimer <= 0 && this.playerBeamGroup) {
        this.playerBeamGroup.visible = false;
      }
    }
    if (this.boltTimer > 0) {
      this.boltTimer -= dt;
      if (this.boltTimer <= 0) this.lightningLines.visible = false;
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      if (pr.age > 8) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!pr.planted) {
        if (pr.kind === 'fire') pr.vel.y -= 9.5 * dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);

        const gy = terrain.heightAt(pr.pos.x, pr.pos.z);
        const hitBlock = rigid.raycast(pr.pos, pr.vel.clone().normalize(), 1.2);
        if (pr.pos.y <= gy + 0.25 || hitBlock) {
          if (pr.kind === 'fire') {
            const r = 4.5 + pr.charge * 5.5;
            rigid.blast(pr.pos, r, 10 + pr.charge * 16, 0.55);
            terrain.ignite(pr.pos.x, pr.pos.z, r * 0.85, true);
            vfx.burst(pr.pos, '#ff7a1c', 36, 13, 0.42);
            this.onImpact?.(pr.pos, '#ff7a1c', 1.2 + pr.charge);
            onExplosionSound(pr.charge > 0.5);
            onBossHit?.(pr.pos, 60 + pr.charge * 110);
            this.scene.remove(pr.mesh);
            this.projectiles.splice(i, 1);
          } else {
            pr.planted = true;
            pr.pos.y = Math.max(gy + 0.8, pr.pos.y);
            pr.mesh.position.copy(pr.pos);
            vfx.burst(pr.pos, '#58c4ff', 14, 8, 0.22);
          }
        }
      } else {
        pr.fuse -= dt;
        if (pr.fuse <= 0) {
          // 九霄天雷柱引爆
          const pillar = new THREE.Mesh(
            new THREE.CylinderGeometry(1.4 + pr.charge * 1.4, 2.0 + pr.charge * 1.5, 45, 12),
            new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.9 })
          );
          pillar.position.set(pr.pos.x, pr.pos.y + 22, pr.pos.z);
          this.scene.add(pillar);
          setTimeout(() => this.scene.remove(pillar), 190);

          const r = 9 + pr.charge * 8;
          terrain.digCrater(pr.pos.x, pr.pos.z, 3.8 + pr.charge * 3.2, 0.9 + pr.charge);
          rigid.blast(pr.pos, r, 18 + pr.charge * 18, 0.75);
          vfx.burst(pr.pos, '#4eb3ff', 52, 18, 0.45);
          this.onImpact?.(pr.pos, '#38bdf8', 1.7 + pr.charge);
          onExplosionSound(true);
          onBossHit?.(pr.pos, 150 + pr.charge * 150);
          this.scene.remove(pr.mesh);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }
}
