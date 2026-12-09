import * as THREE from 'three';
import { RigidWorld } from '../physics/rigid';
import { CultivationTerrain } from '../world/terrain';
import { VfxSystem } from '../vfx/particles';
import { feelBus } from '../feel/bus';

interface ShrineZone {
  group: THREE.Group;
  center: THREE.Vector3;
  life: number;
  slashTimer: number;
}

/**
 * 7 additional Eclipse spells rendered with 100% original WebGL geometry & particles:
 * - wind_gust (疾风破阵)
 * - spring_growth (青帝长生)
 * - nova_within (内爆新星)
 * - shrine_cleave (伏魔剑狱)
 * - doom_edict (终焉天劫)
 */
export class ExtraEclipseArts {
  private shrines: ShrineZone[] = [];
  private novaDome: THREE.Mesh;
  private doomColumn: THREE.Mesh;
  private doomTimer = 0;

  constructor(private scene: THREE.Scene) {
    this.novaDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xc084fc, wireframe: true, transparent: true, opacity: 0 })
    );
    this.novaDome.visible = false;
    scene.add(this.novaDome);

    const beamGeo = new THREE.CylinderGeometry(1.4, 2.2, 72, 16, 1, true);
    beamGeo.translate(0, 36, 0);
    this.doomColumn = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe8262a,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.doomColumn.visible = false;
    scene.add(this.doomColumn);
  }

  castWindGust(
    origin: THREE.Vector3,
    aimPoint: THREE.Vector3,
    charge: number,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onHitBoss: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    const dir = aimPoint.clone().sub(origin).normalize();
    const reach = 16 + charge * 18;
    const width = 4.5 + charge * 5;
    for (let i = 1; i <= 5; i++) {
      const p = origin.clone().addScaledVector(dir, (i / 5) * reach);
      p.y = terrain.heightAt(p.x, p.z) + 1.1;
      rigid.blast(p, width, 240 + charge * 220, 0.45);
      terrain.restoreGrowth(p.x, p.z, width * 0.45, false);
      vfx.burst(p, '#dffff0', 12, 16, 0.36);
    }
    const strike = origin.clone().addScaledVector(dir, Math.min(reach * 0.75, origin.distanceTo(aimPoint)));
    onHitBoss(strike, 65 + charge * 75);
  }

  castSpringGrowth(
    aimPoint: THREE.Vector3,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    healPlayer: (amount: number) => void
  ): void {
    terrain.restoreGrowth(aimPoint.x, aimPoint.z, 7.5, true);
    vfx.burst(aimPoint, '#7dff5a', 14, 7, 0.42);
    healPlayer(14);
  }

  chargeNovaPreview(playerPos: THREE.Vector3, charge: number): void {
    if (charge <= 0.05) {
      this.novaDome.visible = false;
      return;
    }
    this.novaDome.visible = true;
    this.novaDome.position.copy(playerPos).setY(playerPos.y + 1.1);
    const s = 0.8 + charge * 0.75;
    this.novaDome.scale.setScalar(s);
    this.novaDome.rotation.y += 0.08;
    (this.novaDome.material as THREE.MeshBasicMaterial).opacity = 0.25 + charge * 0.5;
  }

  castNovaWithin(
    playerPos: THREE.Vector3,
    charge: number,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onImpact: (pos: THREE.Vector3, color: string, scale: number) => void,
    onHitBoss: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    this.novaDome.visible = false;
    const radius = 16 + charge * 18;
    rigid.blast(playerPos, radius, 520 + charge * 420, 0.65);
    terrain.digCrater(playerPos.x, playerPos.z, radius * 0.55, 2.6 + charge * 2.2);
    terrain.ignite(playerPos.x, playerPos.z, radius * 0.72, true);
    vfx.burst(playerPos, '#c084fc', 55, 26, 0.65);
    vfx.burst(playerPos, '#ffe89e', 30, 18, 0.55);
    onImpact(playerPos, '#b45cff', 2.8 + charge * 1.4);
    onHitBoss(playerPos, 240 + charge * 220);
    feelBus.emit('hit', { pos: playerPos.clone(), dmg: 260, heavy: true, color: '#b45cff' });
  }

  castShrineCleave(center: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.set(center.x, center.y, center.z);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(15.2, 16.4, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff3b3b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.35;

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(16, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({
        color: 0xb91c1c,
        wireframe: true,
        transparent: true,
        opacity: 0.38,
      })
    );
    group.add(ring, dome);

    // 4 Crimson Torii Shrine Pillars around perimeter
    const pillarGeo = new THREE.BoxGeometry(0.75, 11, 0.75);
    const pillarMat = new THREE.MeshBasicMaterial({ color: 0xff453a, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(Math.cos(a) * 14.2, 5.5, Math.sin(a) * 14.2);
      group.add(p);
    }

    this.scene.add(group);
    this.shrines.push({ group, center: center.clone(), life: 7.5, slashTimer: 0.2 });
  }

  castDoomEdict(
    aimPoint: THREE.Vector3,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onImpact: (pos: THREE.Vector3, color: string, scale: number) => void,
    onHitBoss: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    this.doomColumn.position.copy(aimPoint);
    this.doomColumn.visible = true;
    this.doomTimer = 2.6;
    rigid.blast(aimPoint, 22, 680, 0.7);
    terrain.digCrater(aimPoint.x, aimPoint.z, 11, 3.2);
    terrain.ignite(aimPoint.x, aimPoint.z, 16, true);
    vfx.burst(aimPoint, '#ff453a', 60, 28, 0.75);
    onImpact(aimPoint, '#e8262a', 3.4);
    onHitBoss(aimPoint, 360);
    feelBus.emit('hit', { pos: aimPoint.clone(), dmg: 360, heavy: true, color: '#e8262a' });
  }

  update(
    dt: number,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onImpact: (pos: THREE.Vector3, color: string, scale: number) => void,
    onHitBoss: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    if (this.doomTimer > 0) {
      this.doomTimer -= dt;
      this.doomColumn.rotation.y += dt * 4.5;
      const s = 0.85 + Math.sin(this.doomTimer * 18) * 0.2;
      this.doomColumn.scale.set(s, 1, s);
      if (this.doomTimer <= 0) this.doomColumn.visible = false;
    }

    for (let i = this.shrines.length - 1; i >= 0; i--) {
      const sh = this.shrines[i];
      sh.life -= dt;
      sh.slashTimer -= dt;
      sh.group.rotation.y += dt * 0.55;
      if (sh.slashTimer <= 0) {
        sh.slashTimer = 0.34;
        const offset = new THREE.Vector3((Math.random() - 0.5) * 20, 1.5 + Math.random() * 6, (Math.random() - 0.5) * 20);
        const hitPos = sh.center.clone().add(offset);
        hitPos.y = Math.max(terrain.heightAt(hitPos.x, hitPos.z) + 0.8, hitPos.y);
        rigid.cleavePlane(hitPos, new THREE.Vector3(Math.random() - 0.5, 0.8, Math.random() - 0.5).normalize(), 16);
        vfx.burst(hitPos, '#ff3b3b', 10, 14, 0.25);
        onImpact(hitPos, '#ff3b3b', 0.9);
        onHitBoss(sh.center, 46);
      }
      if (sh.life <= 0) {
        this.scene.remove(sh.group);
        this.shrines.splice(i, 1);
      }
    }
  }
}
