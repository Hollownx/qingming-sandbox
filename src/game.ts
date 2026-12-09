import * as THREE from 'three';
import { ARTS, QUALITY_PROFILES, type ArtId, type QualityLevel, type SwordForm } from './types';
import { RigidWorld } from './physics/rigid';
import { CultivationTerrain, WATER_LEVEL } from './world/terrain';
import { GrassField } from './world/grass';
import { buildSectStructures, StructureRenderer } from './world/structures';
import { VfxSystem } from './vfx/particles';
import { SwordArrayController } from './arts/swordArray';
import { TimeKarmaSystem } from './arts/timeKarma';
import { ElementalArts } from './arts/elemental';
import { DemonGuardian } from './boss/guardian';
import { InputController } from './input/controller';
import { HandGestureService } from './input/hands';
import { SoundSynth } from './audio/synth';
import { SandboxHud } from './hud';

export class QingmingGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;

  private terrain: CultivationTerrain;
  private grass: GrassField;
  private rigid: RigidWorld;
  private structRenderer: StructureRenderer;
  private vfx: VfxSystem;
  private swords: SwordArrayController;
  private timeSys: TimeKarmaSystem;
  private elemental: ElementalArts;
  private boss: DemonGuardian;
  private input: InputController;
  private hands = new HandGestureService();
  private sound = new SoundSynth();
  private hud: SandboxHud;

  private quality: QualityLevel = 'high';
  private activeArt: ArtId = 'sword_dragon';
  private charge = 0;
  private elapsed = 0;
  private lastT = performance.now();
  private fpsFrames = 0;
  private fpsTime = 0;
  private fpsValue = 60;

  // 玩家运动状态
  private playerPos = new THREE.Vector3(0, 1.2, 20);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = -0.1;
  private grounded = true;
  private airJumps = 1;
  private hp = 100;
  private qi = 100;
  private shake = 0;

  // 一剑断山 / 星坠破空特殊状态
  private cleaveSlow = false;
  private cleaveAnchor: THREE.Vector3 | null = null;
  private nadirPhase: 'idle' | 'rise' | 'fall' = 'idle';
  private nadirTarget = new THREE.Vector3();

  constructor(container: HTMLElement) {
    const qParam = new URLSearchParams(location.search);
    const reqQ = qParam.get('quality') as QualityLevel | null;
    if (reqQ && QUALITY_PROFILES[reqQ]) this.quality = reqQ;
    const profile = QUALITY_PROFILES[this.quality];

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // 国风青绿山水远景雾效与太阳光照
    this.scene.background = new THREE.Color('#7aa6b8');
    this.scene.fog = new THREE.FogExp2('#8eb8c4', 0.0085);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 280);

    const hemi = new THREE.HemisphereLight(0xbbe6ff, 0x2d4a36, 0.75);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.45);
    this.sunLight.position.set(-40, 58, -45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 180;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    this.terrain = new CultivationTerrain(this.scene);
    this.grass = new GrassField(this.scene, profile.grassCount, (x, z) => this.terrain.heightAt(x, z), this.terrain.stateTex);
    this.rigid = new RigidWorld((x, z) => this.terrain.heightAt(x, z));

    const { blocks, welds } = buildSectStructures((x, z) => this.terrain.heightAt(x, z));
    this.rigid.loadStructure(blocks, welds);
    this.structRenderer = new StructureRenderer(this.scene, this.rigid);

    this.vfx = new VfxSystem(this.scene, Math.floor(900 * profile.particlesScale));
    this.swords = new SwordArrayController(this.scene, profile.swordCount);
    this.timeSys = new TimeKarmaSystem(this.scene);
    this.elemental = new ElementalArts(this.scene);
    this.boss = new DemonGuardian(this.scene);
    this.input = new InputController(this.renderer.domElement);

    this.hud = new SandboxHud(
      (id) => this.selectArt(id),
      () => this.cycleQuality(),
      () => this.spawnBoss(),
      () => this.resetMeadow()
    );

    if (qParam.has('boss')) this.spawnBoss();
    if (qParam.has('hands')) this.hands.toggle();
    const sectParam = qParam.get('sect');
    if (sectParam === 'thunder') this.activeArt = 'thunder_spear';
    else if (sectParam === 'elements') this.activeArt = 'fire_talism';
    else if (sectParam === 'karma') this.activeArt = 'gaze_weight';

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    window.addEventListener('keydown', () => this.sound.wake(), { once: true });

    requestAnimationFrame((t) => this.loop(t));
  }

  private selectArt(id: ArtId): void {
    this.activeArt = id;
    this.charge = 0;
    this.cleaveSlow = false;
    this.cleaveAnchor = null;
    this.elemental.releaseGaze(this.vfx);
    this.elemental.releaseGather(this.rigid, this.terrain, this.vfx);
  }

  private cycleQuality(): void {
    const order: QualityLevel[] = ['high', 'medium', 'low'];
    this.quality = order[(order.indexOf(this.quality) + 1) % order.length];
    const p = QUALITY_PROFILES[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, p.pixelRatio));
    this.grass.setCount(p.grassCount);
    this.swords.setCount(p.swordCount);
  }

  private spawnBoss(): void {
    this.boss.spawnOrReset((x, z) => this.terrain.heightAt(x, z));
    this.sound.playThunder();
  }

  private resetMeadow(): void {
    this.terrain.resetAll();
    const { blocks, welds } = buildSectStructures((x, z) => this.terrain.heightAt(x, z));
    this.rigid.loadStructure(blocks, welds);
    this.structRenderer.dispose(this.scene);
    this.structRenderer = new StructureRenderer(this.scene, this.rigid);
    this.timeSys.clearHistory();
    this.hp = 100;
    this.qi = 100;
    this.sound.playSwordHum(520);
  }

  private aimRay(): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const eye = this.camera.position;

    if (this.hands.enabled) {
      const ndc = new THREE.Vector3(this.hands.aimU * 2 - 1, -(this.hands.aimV * 2 - 1), 0.5).unproject(this.camera);
      dir.copy(ndc).sub(eye).normalize();
    }

    const hitB = this.rigid.raycast(eye, dir, 90);
    // 地形步进求交
    let hitGroundDist = 90;
    const probe = new THREE.Vector3();
    for (let t = 2; t <= 90; t += 1.5) {
      probe.copy(eye).addScaledVector(dir, t);
      if (probe.y <= this.terrain.heightAt(probe.x, probe.z)) {
        hitGroundDist = t;
        break;
      }
    }
    const dist = hitB && hitB.distance < hitGroundDist ? hitB.distance : hitGroundDist;
    return eye.clone().addScaledVector(dir, dist);
  }

  private loop(now: number): void {
    const realDt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;

    this.fpsFrames++;
    this.fpsTime += realDt;
    if (this.fpsTime >= 0.5) {
      this.fpsValue = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }

    const inp = this.input.read();
    if (inp.toggleMutePressed) this.sound.toggleMute();
    if (inp.toggleBossPressed) this.spawnBoss();
    if (inp.toggleHandsPressed) this.hands.toggle();
    if (inp.resetPressed) this.resetMeadow();
    if (inp.toggleBookPressed) {
      const open = this.hud.toggleBook();
      this.input.lockable = !open;
    }
    if (inp.selectIndex !== null && ARTS[inp.selectIndex]) {
      this.selectArt(ARTS[inp.selectIndex].id);
    }
    if (inp.wheelStep !== 0 && !this.hud.isBookOpen()) {
      const curIdx = ARTS.findIndex((a) => a.id === this.activeArt);
      const next = (curIdx + Math.sign(inp.wheelStep) + ARTS.length) % ARTS.length;
      this.selectArt(ARTS[next].id);
    }

    this.hands.poll(this.elapsed);

    // 光阴逆转快捷键
    if (inp.toggleTimePressed && this.activeArt === 'time_karma') {
      this.timeSys.toggleStop();
    }
    if (this.activeArt === 'time_karma') {
      this.timeSys.setRewind(inp.castHeld);
    }

    const pace =
      this.timeSys.mode !== 'run' ? 0 : this.cleaveSlow ? 0.08 : 1.0;
    const worldDt = realDt * pace;
    this.elapsed += worldDt;

    this.updatePlayer(realDt, inp);

    const aimPoint = this.aimRay();
    const eyePos = this.camera.position.clone();
    this.handleCasting(realDt, worldDt, inp, eyePos, aimPoint);

    const swordForm: SwordForm = this.hands.enabled
      ? this.hands.detectedForm
      : inp.shieldHeld || this.activeArt === 'sword_shield'
        ? 'SHIELD'
        : this.activeArt === 'sword_dageng' && inp.castHeld
          ? 'DAGENG'
          : this.activeArt === 'sword_dragon' && inp.castHeld
            ? 'DRAGON'
            : 'LOTUS';

    const onBossHit = (pos: THREE.Vector3, dmg: number) => this.boss.takeDamage(pos, dmg, this.vfx);

    this.swords.update(worldDt, this.elapsed, this.playerPos, aimPoint, swordForm, this.rigid, this.vfx, onBossHit);
    this.elemental.update(worldDt, this.rigid, this.terrain, this.vfx, (heavy) => this.sound.playExplosion(heavy), onBossHit);
    this.rigid.step(worldDt);
    this.terrain.stepFire(worldDt);
    this.boss.update(worldDt, this.elapsed, this.playerPos, swordForm === 'SHIELD', this.terrain, this.rigid, this.vfx, (dmg, knock) => {
      this.hp = Math.max(0, this.hp - dmg);
      this.playerVel.add(knock);
      this.shake = 0.45;
      if (this.hp <= 0) this.hp = 100;
    });

    this.timeSys.record(worldDt, this.rigid, this.terrain);
    this.timeSys.stepRewind(realDt, this.elapsed, this.rigid, this.terrain);

    this.structRenderer.sync(this.rigid);
    this.grass.update(this.elapsed, this.playerPos);
    this.vfx.update(realDt, this.elapsed);

    // 相机同步与震屏
    this.shake = Math.max(0, this.shake - realDt * 1.8);
    const camPos = this.playerPos.clone().add(new THREE.Vector3(0, 1.72, 0));
    if (this.shake > 0) {
      camPos.x += (Math.random() - 0.5) * this.shake * 0.4;
      camPos.y += (Math.random() - 0.5) * this.shake * 0.4;
    }
    this.camera.position.copy(camPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    this.renderer.render(this.scene, this.camera);

    this.hud.update({
      hp: this.hp,
      maxHp: 100,
      qi: this.qi,
      maxQi: 100,
      activeArt: this.activeArt,
      charge: this.charge,
      timeMode: this.timeSys.mode,
      cleaveLines: this.cleaveSlow ? 1 : 0,
      swordForm,
      handsEnabled: this.hands.enabled,
      handsState: this.hands.status,
      fps: this.fpsValue,
      quality: this.quality,
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossName: '镇狱炎魔',
      bossPhase: this.boss.active ? this.boss.phaseText : '未召唤',
    });

    requestAnimationFrame((t) => this.loop(t));
  }

  private updatePlayer(dt: number, inp: ReturnType<InputController['read']>): void {
    if (!this.hud.isBookOpen()) {
      this.yaw -= inp.lookX;
      this.pitch = Math.max(-1.42, Math.min(1.42, this.pitch - inp.lookY));
    }

    if (this.nadirPhase === 'rise') {
      this.playerPos.y += 42 * dt;
      return;
    }
    if (this.nadirPhase === 'fall') {
      this.playerPos.lerp(this.nadirTarget, Math.min(1, dt * 8));
      const gy = this.terrain.heightAt(this.playerPos.x, this.playerPos.z);
      if (this.playerPos.y <= gy + 1.2 || this.playerPos.distanceTo(this.nadirTarget) < 2.2) {
        this.nadirPhase = 'idle';
        this.playerPos.y = gy;
        this.shake = 0.9;
        this.sound.playExplosion(true);
        this.elemental.triggerNadirImpact(this.playerPos, this.rigid, this.terrain, this.vfx, (p, d) =>
          this.boss.takeDamage(p, d, this.vfx)
        );
      }
      return;
    }

    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const moveDir = fwd.multiplyScalar(inp.moveZ).addScaledVector(right, inp.moveX);
    if (moveDir.lengthSq() > 0) moveDir.normalize();

    const spd = inp.sprint ? 16 : 9.5;
    this.playerVel.x = THREE.MathUtils.lerp(this.playerVel.x, moveDir.x * spd, Math.min(1, dt * 10));
    this.playerVel.z = THREE.MathUtils.lerp(this.playerVel.z, moveDir.z * spd, Math.min(1, dt * 10));

    if (inp.dash) {
      const dashDir = moveDir.lengthSq() > 0.1 ? moveDir : new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.playerVel.addScaledVector(dashDir, 18);
      if (!this.grounded) this.playerVel.y += 6;
      this.sound.playSwordHum(880);
    }

    if (inp.jump) {
      if (this.grounded) {
        this.playerVel.y = 9.5;
        this.grounded = false;
      } else if (this.airJumps > 0) {
        this.playerVel.y = 9.0;
        this.airJumps--;
        this.vfx.burst(this.playerPos, '#5ef2b6', 10, 5, 0.18);
      }
    }

    this.playerVel.y -= 22 * dt;
    this.playerPos.addScaledVector(this.playerVel, dt);
    this.playerPos.x = Math.max(-95, Math.min(95, this.playerPos.x));
    this.playerPos.z = Math.max(-95, Math.min(95, this.playerPos.z));

    const terrainY = this.terrain.heightAt(this.playerPos.x, this.playerPos.z);
    const frozen = this.terrain.isFrozenAt(this.playerPos.x, this.playerPos.z);
    const floorY = frozen ? Math.max(terrainY, WATER_LEVEL + 0.05) : Math.max(terrainY, WATER_LEVEL - 0.15);

    if (this.playerPos.y <= floorY) {
      this.playerPos.y = floorY;
      this.playerVel.y = 0;
      this.grounded = true;
      this.airJumps = 1;
    } else {
      this.grounded = false;
    }
  }

  private handleCasting(
    realDt: number,
    worldDt: number,
    inp: ReturnType<InputController['read']>,
    eyePos: THREE.Vector3,
    aimPoint: THREE.Vector3
  ): void {
    if (this.hud.isBookOpen()) return;

    if (this.activeArt === 'cleave_sky') {
      if (inp.castPressed) {
        this.cleaveSlow = true;
        this.cleaveAnchor = aimPoint.clone();
      }
      if (inp.castReleased && this.cleaveAnchor) {
        this.cleaveSlow = false;
        const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        const span = aimPoint.clone().sub(this.cleaveAnchor);
        if (span.length() < 0.8) span.set(1, 0.2, 0).applyQuaternion(this.camera.quaternion);
        const normal = span.clone().cross(camDir).normalize();
        const mid = this.cleaveAnchor.clone().add(aimPoint).multiplyScalar(0.5);
        this.rigid.cleavePlane(mid, normal, 24);
        this.boss.tryCutOrbsNear(mid, 14, this.vfx);
        this.boss.takeDamage(mid, 190, this.vfx);
        this.vfx.flashCleavePlane(mid, normal);
        this.vfx.burst(mid, '#fff3cf', 32, 14, 0.35);
        this.sound.playCleave();
        this.shake = 0.45;
        this.cleaveAnchor = null;
      }
      return;
    }

    if (this.activeArt === 'nadir_drop') {
      if (inp.castPressed && this.nadirPhase === 'idle') {
        this.nadirPhase = 'rise';
        this.sound.playSwordHum(640);
      }
      if (this.nadirPhase === 'rise') {
        this.vfx.showSigil(aimPoint, 8.5, '#9fd6ff', 0.85);
        if (!inp.castHeld || this.playerPos.y > 72) {
          this.nadirPhase = 'fall';
          this.nadirTarget.copy(aimPoint);
          this.vfx.showSigil(aimPoint, 1, '#9fd6ff', 0);
        }
      }
      return;
    }

    if (this.activeArt === 'thunder_chain') {
      if (inp.castPressed) {
        this.elemental.castChainBolt(eyePos.clone().add(new THREE.Vector3(0, -0.4, 0)), aimPoint, this.rigid, this.terrain, this.vfx, (p, d) =>
          this.boss.takeDamage(p, d, this.vfx)
        );
        this.sound.playThunder();
      }
      return;
    }

    if (inp.castHeld) {
      this.charge = Math.min(1, this.charge + realDt * 0.65);
      if (this.activeArt === 'frost_breath') {
        this.elemental.pourFrost(aimPoint, this.terrain, this.vfx, worldDt);
      } else if (this.activeArt === 'gather_seal') {
        this.elemental.holdGather(aimPoint, worldDt, this.rigid);
      } else if (this.activeArt === 'gaze_weight') {
        this.elemental.holdGaze(aimPoint, worldDt, this.rigid, this.vfx);
      }
    } else if (inp.castReleased) {
      const origin = eyePos.clone().add(new THREE.Vector3(0, -0.35, 0));
      if (this.activeArt === 'fire_talism') {
        this.elemental.throwFireball(origin, aimPoint, this.charge);
        this.sound.playSwordHum(420);
      } else if (this.activeArt === 'thunder_spear') {
        this.elemental.throwThunderSpear(origin, aimPoint, this.charge);
        this.sound.playThunder();
      } else if (this.activeArt === 'sword_dageng') {
        this.swords.unleashDagengStrike(aimPoint, this.rigid, this.terrain, this.vfx, (p, d) =>
          this.boss.takeDamage(p, d, this.vfx)
        );
        this.sound.playThunder();
        this.shake = 0.55;
      } else if (this.activeArt === 'gather_seal') {
        this.elemental.releaseGather(this.rigid, this.terrain, this.vfx, (p, d) =>
          this.boss.takeDamage(p, d, this.vfx)
        );
        this.sound.playExplosion(true);
        this.shake = 0.6;
      } else if (this.activeArt === 'gaze_weight') {
        this.elemental.releaseGaze(this.vfx);
      }
      this.charge = 0;
    }
  }
}
