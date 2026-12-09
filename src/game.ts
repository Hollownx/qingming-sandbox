import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ARTS, QUALITY_PROFILES, type ArtId, type CameraMode, type QualityLevel, type SwordForm } from './types';
import { RigidWorld } from './physics/rigid';
import { CultivationTerrain } from './world/terrain';
import { GrassField } from './world/grass';
import { CyberSkyAtmosphere } from './world/sky';
import { buildSectStructures, StructureRenderer } from './world/structures';
import { VfxSystem } from './vfx/particles';
import { ChladniArray } from './vfx/chladniArray';
import { CombatFx } from './vfx/combatFx';
import { SwordArrayController } from './arts/swordArray';
import { TimeKarmaSystem } from './arts/timeKarma';
import { ElementalArts } from './arts/elemental';
import { DemonGuardian } from './boss/guardian';
import { MechaMaiden } from './player/mechaMaiden';
import { stepPlayerRigMotion, updateCameraRig, type PlayerRigState } from './player/cameraRig';
import { InputController } from './input/controller';
import { HandGestureService } from './input/hands';
import { SoundSynth } from './audio/synth';
import { SandboxHud } from './hud';

export class QingmingGame {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;

  private sky: CyberSkyAtmosphere;
  private terrain: CultivationTerrain;
  private grass: GrassField;
  private rigid: RigidWorld;
  private structRenderer: StructureRenderer;
  private vfx: VfxSystem;
  private chladni: ChladniArray;
  private combatFx: CombatFx;
  private leadSwords: THREE.Vector3[] = [];
  private swords: SwordArrayController;
  private timeSys: TimeKarmaSystem;
  private elemental: ElementalArts;
  private boss: DemonGuardian;
  private maiden: MechaMaiden;
  private input: InputController;
  private hands = new HandGestureService();
  private sound = new SoundSynth();
  private hud: SandboxHud;

  private quality: QualityLevel = 'high';
  private cameraMode: CameraMode = 'third';
  private activeArt: ArtId = 'sword_dragon';
  private charge = 0;
  private elapsed = 0;
  private lastT = performance.now();
  private fpsFrames = 0;
  private fpsTime = 0;
  private fpsValue = 60;

  private hp = 100;
  private qi = 100;
  private cleaveSlow = false;
  private cleaveAnchor: THREE.Vector3 | null = null;
  private prevGesture: SwordForm = 'LOTUS';
  private beamCooldown = 0;

  private rig: PlayerRigState = {
    playerPos: new THREE.Vector3(0, 1.2, 22),
    playerVel: new THREE.Vector3(),
    camCurrent: new THREE.Vector3(0, 4.2, 28),
    yaw: 0,
    pitch: -0.14,
    grounded: true,
    airJumps: 1,
    nadirPhase: 'idle',
    nadirTarget: new THREE.Vector3(),
    shake: 0,
  };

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
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.26;
    pmrem.dispose();

    this.scene.background = new THREE.Color('#0c1c36');
    this.scene.fog = new THREE.FogExp2('#1b3352', 0.0055);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 320);
    this.scene.add(new THREE.HemisphereLight(0x7ca2cc, 0x131e28, 0.44));

    this.sunLight = new THREE.DirectionalLight(0xffe1be, 1.15);
    this.sunLight.position.set(42, 54, -44);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 185;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.42);
    rimLight.position.set(-32, 26, 36);
    this.scene.add(rimLight);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.32, 0.28, 1.05);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.sky = new CyberSkyAtmosphere(this.scene);
    this.terrain = new CultivationTerrain(this.scene);
    this.grass = new GrassField(this.scene, profile.grassCount, (x, z) => this.terrain.heightAt(x, z), this.terrain.stateTex);
    this.rigid = new RigidWorld((x, z) => this.terrain.heightAt(x, z));

    const { blocks, welds } = buildSectStructures((x, z) => this.terrain.heightAt(x, z));
    this.rigid.loadStructure(blocks, welds);
    this.structRenderer = new StructureRenderer(this.scene, this.rigid);

    this.vfx = new VfxSystem(this.scene, Math.floor(900 * profile.particlesScale));
    this.chladni = new ChladniArray(this.scene);
    this.combatFx = new CombatFx(this.scene);
    this.swords = new SwordArrayController(this.scene, profile.swordCount);
    this.timeSys = new TimeKarmaSystem(this.scene);
    this.elemental = new ElementalArts(this.scene);
    this.boss = new DemonGuardian(this.scene);
    const onImp = (p: THREE.Vector3, c: string, s: number) => this.combatFx.spawnImpact(p, c, s);
    this.elemental.onImpact = onImp;
    this.boss.onImpact = onImp;
    this.maiden = new MechaMaiden(this.scene);
    this.input = new InputController(this.renderer.domElement);
    this.hud = new SandboxHud(
      (id) => this.selectArt(id), () => this.cycleQuality(), () => this.spawnBoss(),
      () => this.resetMeadow(), () => void this.toggleHands(), () => this.cycleCameraMode()
    );

    if (qParam.has('boss')) this.spawnBoss();
    if (qParam.has('hands')) void this.toggleHands();
    const sectParam = qParam.get('sect');
    if (sectParam === 'thunder') this.activeArt = 'thunder_spear';
    else if (sectParam === 'elements') this.activeArt = 'fire_talism';
    else if (sectParam === 'karma') this.activeArt = 'gaze_weight';

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.bloomPass.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    window.addEventListener('keydown', () => this.sound.wake(), { once: true });
    requestAnimationFrame((t) => this.loop(t));
  }

  private async toggleHands(): Promise<void> {
    await this.hands.toggle();
    this.input.lockable = !this.hands.enabled && !this.hud.isAnyModalOpen();
    if (this.hands.enabled && document.pointerLockElement) document.exitPointerLock?.();
  }

  private cycleCameraMode(): void {
    const order: CameraMode[] = ['third', 'shoulder', 'first'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.maiden.setVisible(this.cameraMode !== 'first');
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
    this.bloomPass.strength = this.quality === 'low' ? 0.10 : 0.32;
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
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const eye = this.camera.position;

    if (this.hands.enabled) {
      const ndc = new THREE.Vector3(this.hands.aimU * 2 - 1, -(this.hands.aimV * 2 - 1), 0.5).unproject(this.camera);
      dir.copy(ndc).sub(eye).normalize();
    }

    const hitB = this.rigid.raycast(eye, dir, 96);
    let hitGroundDist = 96;
    const probe = new THREE.Vector3();
    for (let t = 3; t <= 96; t += 1.5) {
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
    if (inp.toggleHandsPressed) void this.toggleHands();
    if (inp.toggleViewPressed) this.cycleCameraMode();
    if (inp.toggleGuidePressed) {
      const open = this.hud.toggleGuide();
      this.input.lockable = !open && !this.hands.enabled;
    }
    if (inp.resetPressed) this.resetMeadow();
    if (inp.toggleBookPressed) {
      const open = this.hud.toggleBook();
      this.input.lockable = !open && !this.hands.enabled;
    }
    if (inp.selectIndex !== null && ARTS[inp.selectIndex]) this.selectArt(ARTS[inp.selectIndex].id);
    if (inp.wheelStep !== 0 && !this.hud.isAnyModalOpen()) {
      const curIdx = ARTS.findIndex((a) => a.id === this.activeArt);
      this.selectArt(ARTS[(curIdx + Math.sign(inp.wheelStep) + ARTS.length) % ARTS.length].id);
    }

    this.hands.poll(this.elapsed);
    if (inp.toggleTimePressed && this.activeArt === 'time_karma') this.timeSys.toggleStop();
    if (this.activeArt === 'time_karma') this.timeSys.setRewind(inp.castHeld);

    const pace = this.timeSys.mode !== 'run' ? 0 : this.cleaveSlow ? 0.08 : 1.0;
    const worldDt = realDt * pace;
    this.elapsed += worldDt;

    stepPlayerRigMotion(
      realDt,
      inp,
      this.rig,
      this.hud.isAnyModalOpen(),
      this.terrain,
      (pos) => {
        this.sound.playExplosion(true);
        this.elemental.triggerNadirImpact(pos, this.rigid, this.terrain, this.vfx, this.hitBoss);
      },
      (pos) => this.vfx.burst(pos, '#5ef2b6', 10, 5, 0.18),
      () => this.sound.playSwordHum(880)
    );
    updateCameraRig(realDt, inp, this.cameraMode, this.rig, this.camera, this.terrain);

    const aimPoint = this.aimRay();
    const castOrigin = this.rig.playerPos.clone().add(new THREE.Vector3(0.32, 1.38, 0));
    this.handleCasting(realDt, worldDt, inp, castOrigin, aimPoint);

    const swordForm: SwordForm = this.hands.enabled
      ? this.hands.detectedForm
      : inp.shieldHeld || this.activeArt === 'sword_shield'
        ? 'SHIELD'
        : this.activeArt === 'sword_dageng' && inp.castHeld
          ? 'DAGENG'
          : this.activeArt === 'sword_dragon' && inp.castHeld
            ? 'DRAGON'
            : this.activeArt === 'orbital_beam' && inp.castHeld
              ? 'BEAM'
              : 'LOTUS';

    const arrayForm: SwordForm = swordForm === 'BEAM' || swordForm === 'CLEAVE' ? 'LOTUS' : swordForm;

    this.swords.update(worldDt, this.elapsed, this.rig.playerPos, aimPoint, arrayForm, this.rigid, this.vfx, this.hitBoss);
    this.elemental.update(worldDt, this.rigid, this.terrain, this.vfx, (h) => this.sound.playExplosion(h), this.hitBoss);
    this.rigid.step(worldDt);
    this.terrain.stepFire(worldDt);
    this.boss.update(worldDt, this.elapsed, this.rig.playerPos, swordForm === 'SHIELD', this.terrain, this.rigid, this.vfx, (dmg, knock) => {
      this.hp = Math.max(0, this.hp - dmg);
      this.rig.playerVel.add(knock);
      this.rig.shake = 0.45;
      if (this.hp <= 0) this.hp = 100;
    });

    this.timeSys.record(worldDt, this.rigid, this.terrain);
    this.timeSys.stepRewind(realDt, this.elapsed, this.rigid, this.terrain);
    this.structRenderer.sync(this.rigid);
    this.grass.update(this.elapsed, this.rig.playerPos);
    const accentColor = ARTS.find((a) => a.id === this.activeArt)?.color ?? '#34f5a5';
    this.swords.getLeadPositions(this.leadSwords, 12);
    this.combatFx.update(realDt, this.leadSwords, accentColor);
    const chladniCenter = swordForm === 'DAGENG' || swordForm === 'DRAGON' ? aimPoint : this.rig.playerPos;
    this.chladni.update(realDt, this.elapsed, chladniCenter, swordForm);
    this.sky.update(realDt, this.elapsed, this.rig.playerPos);
    this.vfx.update(realDt, this.elapsed);
    const moveSpd = Math.hypot(this.rig.playerVel.x, this.rig.playerVel.z);
    this.maiden.setVisible(this.cameraMode !== 'first');
    this.maiden.update(
      realDt, this.elapsed, this.rig.playerPos, this.rig.yaw, moveSpd, this.rig.grounded,
      inp.castHeld || (this.hands.enabled && swordForm !== 'LOTUS'), swordForm === 'SHIELD', accentColor
    );

    this.composer.render();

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
      cameraMode: this.cameraMode,
      handsEnabled: this.hands.enabled,
      handsState: this.hands.status,
      fps: this.fpsValue,
      quality: this.quality,
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossName: '先驱零式 · PIONEER-01',
      bossPhase: this.boss.active ? this.boss.phaseText : '未召唤',
    });

    requestAnimationFrame((t) => this.loop(t));
  }

  private executeCleave(mid: THREE.Vector3, span: THREE.Vector3): void {
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const normal = span.clone().cross(camDir).normalize();
    this.rigid.cleavePlane(mid, normal, 24);
    this.boss.tryCutOrbsNear(mid, 15, this.vfx);
    this.boss.takeDamage(mid, 190, this.vfx);
    this.vfx.flashCleavePlane(mid, normal);
    this.vfx.burst(mid, '#fff3cf', 32, 14, 0.35);
    this.combatFx.spawnImpact(mid, '#38bdf8', 1.45);
    this.sound.playCleave();
    this.rig.shake = 0.45;
    this.maiden.triggerCast();
  }

  private hitBoss = (p: THREE.Vector3, d: number): void => this.boss.takeDamage(p, d, this.vfx);

  private fireBeam(origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    if (this.beamCooldown > 0) return;
    this.beamCooldown = 0.14;
    this.elemental.castOrbitalBeam(origin, aimPoint, this.rigid, this.terrain, this.vfx, this.hitBoss);
    this.maiden.triggerCast();
  }

  private handleCasting(
    realDt: number,
    worldDt: number,
    inp: ReturnType<InputController['read']>,
    origin: THREE.Vector3,
    aimPoint: THREE.Vector3
  ): void {
    if (this.hud.isAnyModalOpen()) return;
    this.beamCooldown = Math.max(0, this.beamCooldown - realDt);

    if (this.hands.enabled) {
      const g = this.hands.detectedForm;
      if (g === 'CLEAVE' && this.prevGesture !== 'CLEAVE') {
        this.executeCleave(aimPoint, new THREE.Vector3(0.4, 0.9, 0.1));
      } else if (g === 'DAGENG' && this.prevGesture !== 'DAGENG') {
        this.swords.unleashDagengStrike(aimPoint, this.rigid, this.terrain, this.vfx, this.hitBoss);
        this.sound.playThunder();
        this.maiden.triggerCast();
      } else if (g === 'BEAM') {
        this.fireBeam(origin, aimPoint);
      }
      this.prevGesture = g;
    }

    if (this.activeArt === 'orbital_beam' && inp.castHeld) {
      this.fireBeam(origin, aimPoint);
      return;
    }

    if (this.activeArt === 'cleave_sky') {
      if (inp.castPressed) {
        this.cleaveSlow = true;
        this.cleaveAnchor = aimPoint.clone();
      }
      if (inp.castReleased && this.cleaveAnchor) {
        this.cleaveSlow = false;
        const span = aimPoint.clone().sub(this.cleaveAnchor);
        if (span.length() < 0.8) span.set(1, 0.2, 0).applyQuaternion(this.camera.quaternion);
        this.executeCleave(this.cleaveAnchor.clone().add(aimPoint).multiplyScalar(0.5), span);
        this.cleaveAnchor = null;
      }
      return;
    }

    if (this.activeArt === 'nadir_drop') {
      if (inp.castPressed && this.rig.nadirPhase === 'idle') {
        this.rig.nadirPhase = 'rise';
        this.sound.playSwordHum(640);
      }
      if (this.rig.nadirPhase === 'rise') {
        this.vfx.showSigil(aimPoint, 8.5, '#9fd6ff', 0.85);
        if (!inp.castHeld || this.rig.playerPos.y > 72) {
          this.rig.nadirPhase = 'fall';
          this.rig.nadirTarget.copy(aimPoint);
          this.vfx.showSigil(aimPoint, 1, '#9fd6ff', 0);
        }
      }
      return;
    }

    if (this.activeArt === 'thunder_chain') {
      if (inp.castPressed) {
        this.elemental.castChainBolt(origin, aimPoint, this.rigid, this.terrain, this.vfx, this.hitBoss);
        this.sound.playThunder();
        this.maiden.triggerCast();
      }
      return;
    }

    if (inp.castHeld) {
      this.charge = Math.min(1, this.charge + realDt * 0.65);
      if (this.activeArt === 'frost_breath') this.elemental.pourFrost(aimPoint, this.terrain, this.vfx, worldDt);
      else if (this.activeArt === 'gather_seal') this.elemental.holdGather(aimPoint, worldDt, this.rigid);
      else if (this.activeArt === 'gaze_weight') this.elemental.holdGaze(aimPoint, worldDt, this.rigid, this.vfx);
    } else if (inp.castReleased) {
      if (this.activeArt === 'fire_talism') {
        this.elemental.throwFireball(origin, aimPoint, this.charge);
        this.sound.playSwordHum(420);
      } else if (this.activeArt === 'thunder_spear') {
        this.elemental.throwThunderSpear(origin, aimPoint, this.charge);
        this.sound.playThunder();
      } else if (this.activeArt === 'sword_dageng') {
        this.swords.unleashDagengStrike(aimPoint, this.rigid, this.terrain, this.vfx, this.hitBoss);
        this.sound.playThunder();
        this.rig.shake = 0.55;
      } else if (this.activeArt === 'gather_seal') {
        this.elemental.releaseGather(this.rigid, this.terrain, this.vfx, this.hitBoss);
        this.sound.playExplosion(true);
        this.rig.shake = 0.6;
      } else if (this.activeArt === 'gaze_weight') {
        this.elemental.releaseGaze(this.vfx);
      }
      this.maiden.triggerCast();
      this.charge = 0;
    }
  }
}
