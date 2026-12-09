import * as THREE from 'three';
import { MechaMaiden } from '../player/mechaMaiden';
import type { CultivationTerrain } from '../world/terrain';
import type { RigidWorld } from '../physics/rigid';
import type { VfxSystem } from '../vfx/particles';
import { feelBus } from '../feel/bus';

interface RivalBolt {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  alive: boolean;
}

/**
 * AI 1v1 Duel Mode (Best-of-5 / First to 3 rounds, original MIT code):
 * Pits the player against an agile Cyber-Mecha Rival Maiden ("玄枢剑傀") who strafes,
 * raises hex wards against incoming fire, and unleashes crimson-gold sword bolts.
 */
export class DuelSession {
  active = false;
  playerRounds = 0;
  rivalRounds = 0;
  round = 1;
  rivalHp = 100;
  rivalMaxHp = 100;
  rivalPos = new THREE.Vector3(0, 1.2, -18);

  private rival: MechaMaiden;
  private bolts: RivalBolt[] = [];
  private atkCooldown = 1.3;
  private shieldTimer = 0;
  private strafeDir = 1;
  private strafeTimer = 2.0;
  private roundResetTimer = 0;

  constructor(private scene: THREE.Scene) {
    this.rival = new MechaMaiden(scene, 'rival');
    this.rival.setVisible(false);
  }

  start(heightAt: (x: number, z: number) => number): void {
    this.active = true;
    this.playerRounds = 0;
    this.rivalRounds = 0;
    this.round = 1;
    this.resetRound(heightAt);
    feelBus.emit('boss:say', { text: '「剑道切磋 · 三胜制！接招吧，道友。」', color: '#f97316' });
  }

  stop(): void {
    this.active = false;
    this.rival.setVisible(false);
    this.clearBolts();
  }

  private clearBolts(): void {
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts = [];
  }

  private resetRound(heightAt: (x: number, z: number) => number): void {
    this.rivalHp = this.rivalMaxHp;
    this.rivalPos.set(0, heightAt(0, -18), -18);
    this.rival.setVisible(true);
    this.atkCooldown = 1.2;
    this.shieldTimer = 0;
    this.roundResetTimer = 0;
    this.clearBolts();
  }

  damageRival(pos: THREE.Vector3, amount: number, vfx: VfxSystem): void {
    if (!this.active || this.roundResetTimer > 0) return;
    if (pos.distanceTo(this.rivalPos.clone().add(new THREE.Vector3(0, 1.2, 0))) > 4.2) return;

    const dmg = this.shieldTimer > 0 ? amount * 0.28 : amount * 0.45;
    this.rivalHp = Math.max(0, this.rivalHp - dmg);
    vfx.burst(pos, this.shieldTimer > 0 ? '#93c5fd' : '#f97316', 14, 9, 0.28);
    if (this.shieldTimer > 0) feelBus.emit('deflect', { pos: pos.clone() });

    if (this.rivalHp <= 0) {
      this.playerRounds++;
      this.roundResetTimer = 1.8;
      feelBus.emit('hud:hush', { s: 1.0 });
      feelBus.emit('boss:say', {
        text: this.playerRounds >= 3 ? '「承让……三战全胜，道友剑意非凡！」' : `第 ${this.round} 回合 · 我方胜出！`,
        color: '#34f5a5',
      });
    }
  }

  onPlayerDown(heightAt: (x: number, z: number) => number): { duelFinished: boolean; playerWon: boolean } {
    if (!this.active || this.roundResetTimer > 0) return { duelFinished: false, playerWon: false };
    this.rivalRounds++;
    if (this.rivalRounds >= 3) {
      this.stop();
      return { duelFinished: true, playerWon: false };
    }
    this.round++;
    this.resetRound(heightAt);
    feelBus.emit('boss:say', { text: `第 ${this.round} 回合 · 再战！`, color: '#f97316' });
    return { duelFinished: false, playerWon: false };
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerShielding: boolean,
    terrain: CultivationTerrain,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onDamagePlayer: (dmg: number, knock: THREE.Vector3) => void,
    onDuelEnd: (playerWon: boolean) => void
  ): void {
    if (!this.active) return;

    if (this.roundResetTimer > 0) {
      this.roundResetTimer -= dt;
      if (this.roundResetTimer <= 0) {
        if (this.playerRounds >= 3 || this.rivalRounds >= 3) {
          const won = this.playerRounds >= 3;
          this.stop();
          onDuelEnd(won);
          return;
        }
        this.round++;
        this.resetRound((x, z) => terrain.heightAt(x, z));
        feelBus.emit('boss:say', { text: `第 ${this.round} 回合 · 拔剑！`, color: '#fbbf24' });
      }
      return;
    }

    const toPlayer = new THREE.Vector3(playerPos.x - this.rivalPos.x, 0, playerPos.z - this.rivalPos.z);
    const dist = Math.max(0.1, toPlayer.length());
    const fwd = toPlayer.clone().divideScalar(dist);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const yaw = Math.atan2(fwd.x, fwd.z);

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = 1.4 + Math.random() * 1.4;
      this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    }
    const desiredDist = 14;
    const approach = dist > desiredDist + 3 ? 1 : dist < desiredDist - 3 ? -0.9 : 0;
    const move = new THREE.Vector3().addScaledVector(fwd, approach * 7.5).addScaledVector(right, this.strafeDir * 6.8);
    this.rivalPos.addScaledVector(move, dt);
    this.rivalPos.x = THREE.MathUtils.clamp(this.rivalPos.x, -70, 70);
    this.rivalPos.z = THREE.MathUtils.clamp(this.rivalPos.z, -70, 70);
    this.rivalPos.y = terrain.heightAt(this.rivalPos.x, this.rivalPos.z);

    this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    this.atkCooldown -= dt;
    let casting = false;

    if (this.atkCooldown <= 0) {
      casting = true;
      this.atkCooldown = 1.05 + Math.random() * 0.7;
      if (Math.random() < 0.28) this.shieldTimer = 1.1;
      else this.spawnBolt(playerPos);
      this.rival.triggerCast();
    }

    this.rival.update(
      dt, elapsed, this.rivalPos, yaw, move.length(), true, casting,
      this.shieldTimer > 0, '#fb7185', false, this.strafeDir * 0.14
    );

    for (const b of this.bolts) {
      if (!b.alive) continue;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.z += dt * 8;
      const gy = terrain.heightAt(b.pos.x, b.pos.z);
      if (b.pos.y <= gy + 0.35 || b.pos.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 1.1, 0))) < 1.5) {
        b.alive = false;
        this.scene.remove(b.mesh);
        rigid.blast(b.pos, 3.2, 110, 0.4);
        vfx.burst(b.pos, '#fb7185', 18, 9, 0.28);
        if (b.pos.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 1.1, 0))) < 2.6) {
          const mult = playerShielding ? 0.2 : 1;
          if (playerShielding) feelBus.emit('deflect', { pos: b.pos.clone() });
          onDamagePlayer(14 * mult, b.vel.clone().normalize().multiplyScalar(8 * mult).setY(3.5));
        }
      }
    }
    this.bolts = this.bolts.filter((b) => b.alive);
  }

  private spawnBolt(targetPos: THREE.Vector3): void {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color: 0xfb7185 })
    );
    const start = this.rivalPos.clone().add(new THREE.Vector3(0, 1.45, 0));
    mesh.position.copy(start);
    this.scene.add(mesh);
    const vel = targetPos.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(start).normalize().multiplyScalar(27);
    this.bolts.push({ mesh, pos: start, vel, alive: true });
  }
}
