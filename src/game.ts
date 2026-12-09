import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createGoldenHourRenderRig } from './renderSetup';
import { ARTS, QUALITY_PROFILES, type ArtId, type BossId, type CameraMode, type QualityLevel, type SectId, type SwordForm } from './types';
import { RigidWorld } from './physics/rigid';
import { CultivationTerrain } from './world/terrain';
import { GrassField } from './world/grass';
import { FoliageWorld } from './world/foliage';
import { CyberSkyAtmosphere } from './world/sky';
import { buildSectStructures, StructureRenderer } from './world/structures';
import { VfxSystem } from './vfx/particles';
import { ChladniArray } from './vfx/chladniArray';
import { CombatFx } from './vfx/combatFx';
import { MagicArraySystem } from './vfx/magicArrays';
import { ProductionVfx } from './vfx/productionVfx';
import { CombatRankSystem } from './vfx/combatRank';
import { SwordArrayController } from './arts/swordArray';
import { TimeKarmaSystem } from './arts/timeKarma';
import { ElementalArts } from './arts/elemental';
import { EclipseArts } from './arts/eclipseArts';
import { CastingController } from './arts/castingController';
import { DemonGuardian } from './boss/guardian';
import { BOSS_ROSTER } from './boss/bossVariants';
import { MechaMaiden } from './player/mechaMaiden';
import { FlightSwordMount } from './player/flightSword';
import { setFlightMode, stepPlayerRigMotion, updateCameraRig, updateTitleCamera, type PlayerRigState } from './player/cameraRig';
import { InputController } from './input/controller';
import { HandGestureService } from './input/hands';
import { SoundSynth } from './audio/synth';
import { SandboxHud, type StartMode } from './hud';

export class QingmingGame {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;

  private sky: CyberSkyAtmosphere;
  private terrain: CultivationTerrain;
  private grass: GrassField;
  private foliage: FoliageWorld;
  private titleMode = false;
  private rigid: RigidWorld;
  private structRenderer: StructureRenderer;
  private vfx: VfxSystem;
  private chladni: ChladniArray;
  private combatFx: CombatFx;
  private magicArrays: MagicArraySystem;
  private prodVfx: ProductionVfx;
  private rank: CombatRankSystem;
  private leadSwords: THREE.Vector3[] = [];
  private swords: SwordArrayController;
  private timeSys: TimeKarmaSystem;
  private elemental: ElementalArts;
  private eclipse: EclipseArts;
  private caster: CastingController;
  private boss: DemonGuardian;
  private maiden: MechaMaiden;
  private flightSword: FlightSwordMount;
  private input: InputController;
  private hands = new HandGestureService();
  private sound = new SoundSynth();
  private hud: SandboxHud;

  private quality: QualityLevel = 'high';
  private cameraMode: CameraMode = 'third';
  private activeArt: ArtId = 'sword_dragon';
  private activeBossId: BossId = 'pioneer';
  private elapsed = 0;
  private lastT = performance.now();
  private fpsFrames = 0;
  private fpsTime = 0;
  private fpsValue = 60;
  private hp = 100;
  private qi = 100;

  private rig: PlayerRigState = {
    playerPos: new THREE.Vector3(0, 1.2, 22),
    playerVel: new THREE.Vector3(),
    camCurrent: new THREE.Vector3(0, 4.2, 28),
    yaw: 0,
    pitch: -0.14,
    grounded: true,
    airJumps: 1,
    isFlying: false,
    flightBank: 0,
    lastSpaceTime: 0,
    nadirPhase: 'idle',
    nadirTarget: new THREE.Vector3(),
    shake: 0,
  };

    private onImp = (p: THREE.Vector3, c: string, s: number): void => {
    this.combatFx.spawnImpact(p, c, s);
    this.magicArrays.spawnBurst(p, 3.8 + s * 2.2, c, 1.35);
  };

  constructor(container: HTMLElement) {
    const qParam = new URLSearchParams(location.search);
    const reqQ = qParam.get('quality') as QualityLevel | null;
    if (reqQ && QUALITY_PROFILES[reqQ]) this.quality = reqQ;
    const profile = QUALITY_PROFILES[this.quality];
    const rRig = createGoldenHourRenderRig(container, this.scene, profile);
    this.renderer = rRig.renderer;
    this.composer = rRig.composer;
    this.bloomPass = rRig.bloomPass;
    this.camera = rRig.camera;

    this.sky = new CyberSkyAtmosphere(this.scene);
    this.terrain = new CultivationTerrain(this.scene);
    this.grass = new GrassField(this.scene, profile.grassCount, (x, z) => this.terrain.heightAt(x, z), this.terrain.stateTex);
    this.foliage = new FoliageWorld(this.scene, (x, z) => this.terrain.heightAt(x, z));
    this.rigid = new RigidWorld((x, z) => this.terrain.heightAt(x, z));

    const { blocks, welds } = buildSectStructures((x, z) => this.terrain.heightAt(x, z));
    this.rigid.loadStructure(blocks, welds);
    this.structRenderer = new StructureRenderer(this.scene, this.rigid);

    this.vfx = new VfxSystem(this.scene, Math.floor(900 * profile.particlesScale));
    this.chladni = new ChladniArray(this.scene);
    this.combatFx = new CombatFx(this.scene);
    this.magicArrays = new MagicArraySystem(this.scene);
    this.prodVfx = new ProductionVfx(this.scene);
    this.swords = new SwordArrayController(this.scene, profile.swordCount);
    this.timeSys = new TimeKarmaSystem(this.scene);
    this.elemental = new ElementalArts(this.scene);
    this.eclipse = new EclipseArts(this.scene);
    this.boss = new DemonGuardian(this.scene);
    this.maiden = new MechaMaiden(this.scene);
    this.flightSword = new FlightSwordMount(this.scene);
    this.input = new InputController(this.renderer.domElement);

    this.titleMode =
      !qParam.has('autostart') && !qParam.has('boss') && !qParam.has('hands') &&
      !qParam.has('sect') && !location.pathname.endsWith('play.html');
    this.input.lockable = !this.titleMode;

    this.hud = new SandboxHud(
      this.titleMode, (id) => this.selectArt(id), () => this.cycleQuality(),
      () => this.cycleAndSpawnBoss(), () => this.resetMeadow(), () => void this.toggleHands(),
      () => this.cycleCameraMode(), () => this.toggleFlight(), (mode) => this.startGame(mode)
    );
    this.rank = new CombatRankSystem(this.hud.root);

    this.elemental.onImpact = this.onImp;
    this.boss.onImpact = this.onImp;
    this.boss.onCallout = (text, color) => this.rank.callout(text, color);

    this.caster = new CastingController({
      camera: this.camera, rig: this.rig, rigid: this.rigid, terrain: this.terrain,
      vfx: this.vfx, swords: this.swords, elemental: this.elemental, eclipse: this.eclipse,
      boss: this.boss, maiden: this.maiden, sound: this.sound, combatFx: this.combatFx,
      magicArrays: this.magicArrays, prodVfx: this.prodVfx, rank: this.rank, hands: this.hands,
    });

    if (this.titleMode) {
      this.boss.setPreviewPose((x, z) => this.terrain.heightAt(x, z), 'pioneer');
    }
    const bossParam = qParam.get('boss') as BossId | null;
    if (bossParam && BOSS_ROSTER[bossParam]) this.spawnBoss(bossParam);
    else if (qParam.has('boss')) this.spawnBoss('pioneer');
    if (qParam.has('hands')) void this.toggleHands();
    const sectParam = qParam.get('sect');
    if (sectParam === 'thunder') this.activeArt = 'thunder_spear';
    else if (sectParam === 'elements') this.activeArt = 'fire_talism';
    else if (sectParam === 'karma') this.activeArt = 'gaze_weight';

    window.addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    window.addEventListener('keydown', () => this.sound.wake(), { once: true });
    requestAnimationFrame((t) => this.loop(t));
  }

  private startGame(mode: StartMode): void {
    this.titleMode = false;
    this.hud.setTitleVisible(false);
    this.rig.camCurrent.copy(this.camera.position);
    this.sound.wake();
    if (mode === 'pioneer' || mode === 'mahoraga' || mode === 'ashking') {
      this.spawnBoss(mode);
    } else if (mode === 'hands') {
      this.spawnBoss('pioneer');
      void this.toggleHands();
    } else {
      this.boss.root.visible = false;
    }
    this.input.lockable = !this.hands.enabled && !this.hud.isAnyModalOpen();
  }

  private async toggleHands(): Promise<void> {
    await this.hands.toggle();
    this.input.lockable = !this.titleMode && !this.hands.enabled && !this.hud.isAnyModalOpen();
    if (this.hands.enabled && document.pointerLockElement) document.exitPointerLock?.();
  }

  private toggleFlight(): void {
    if (this.titleMode) this.startGame('sandbox');
    setFlightMode(
      this.rig, !this.rig.isFlying,
      (pos) => this.vfx.burst(pos, '#5ef2b6', 14, 7, 0.25),
      () => this.sound.playSwordHum(740)
    );
    if (this.rig.isFlying) this.rank.callout('🗡️ 御剑乘风 · 凌空破云！', '#34f5a5');
  }

  private cycleCameraMode(): void {
    const order: CameraMode[] = ['third', 'shoulder', 'first'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.maiden.setVisible(this.cameraMode !== 'first');
  }

  private selectArt(id: ArtId): void {
    this.activeArt = id;
    this.caster.clearState();
  }

  private cycleQuality(): void {
    const order: QualityLevel[] = ['high', 'medium', 'low'];
    this.quality = order[(order.indexOf(this.quality) + 1) % order.length];
    const p = QUALITY_PROFILES[this.quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, p.pixelRatio));
    this.grass.setCount(p.grassCount);
    this.swords.setCount(p.swordCount);
    this.bloomPass.strength = this.quality === 'low' ? 0.10 : 0.26;
  }

  private spawnBoss(bossId: BossId = this.activeBossId): void {
    this.activeBossId = bossId;
    this.boss.spawnOrReset((x, z) => this.terrain.heightAt(x, z), bossId);
    this.rank.callout(`⚠️ 降临 · ${BOSS_ROSTER[bossId].name}`, BOSS_ROSTER[bossId].coreHex);
    this.sound.playThunder();
  }

  private cycleAndSpawnBoss(): void {
    const order: BossId[] = ['pioneer', 'mahoraga', 'ashking'];
    const next = this.boss.active
      ? order[(order.indexOf(this.activeBossId) + 1) % order.length]
      : this.activeBossId;
    this.spawnBoss(next);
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
    if (inp.toggleBossPressed) this.cycleAndSpawnBoss();
    if (inp.toggleHandsPressed) void this.toggleHands();
    if (inp.toggleViewPressed) this.cycleCameraMode();
    if (inp.toggleGuidePressed) this.input.lockable = !this.hud.toggleGuide() && !this.hands.enabled;
    if (inp.resetPressed) this.resetMeadow();
    if (inp.toggleBookPressed) this.input.lockable = !this.hud.toggleBook() && !this.hands.enabled;
    if (inp.selectIndex !== null && ARTS[inp.selectIndex]) this.selectArt(ARTS[inp.selectIndex].id);
    if (inp.wheelStep !== 0 && !this.hud.isAnyModalOpen()) {
      const curIdx = ARTS.findIndex((a) => a.id === this.activeArt);
      this.selectArt(ARTS[(curIdx + Math.sign(inp.wheelStep) + ARTS.length) % ARTS.length].id);
    }

    this.hands.poll(this.elapsed);
    if (inp.toggleTimePressed && this.activeArt === 'time_karma') this.timeSys.toggleStop();
    if (this.activeArt === 'time_karma') this.timeSys.setRewind(inp.castHeld);

    const pace = this.timeSys.mode !== 'run' ? 0 : this.caster.cleaveSlow ? 0.08 : 1.0;
    const worldDt = realDt * pace;
    this.elapsed += worldDt;

    if (!this.titleMode) {
      stepPlayerRigMotion(
        realDt, inp, this.rig, this.hud.isAnyModalOpen(), this.terrain,
        (pos) => {
          this.sound.playExplosion(true);
          this.elemental.triggerNadirImpact(pos, this.rigid, this.terrain, this.vfx, (p, d) =>
            this.boss.takeDamage(p, d, this.vfx, 'karma')
          );
        },
        (pos) => this.vfx.burst(pos, '#5ef2b6', 10, 5, 0.18),
        () => this.sound.playSwordHum(880)
      );
      updateCameraRig(realDt, inp, this.cameraMode, this.rig, this.camera, this.terrain);
    } else {
      this.rig.playerPos.y = this.terrain.heightAt(this.rig.playerPos.x, this.rig.playerPos.z);
      updateTitleCamera(this.elapsed, this.rig.playerPos, this.camera, this.terrain);
    }

    const aimPoint = this.aimRay();
    const castOrigin = this.rig.playerPos.clone().add(new THREE.Vector3(0.32, 1.38, 0));
    if (!this.titleMode && !this.hud.isAnyModalOpen()) {
      this.caster.step(realDt, worldDt, inp, this.activeArt, castOrigin, aimPoint);
    }

    // Shield only activates when holding right-click/Q, fist gesture, or holding left click with Lotus Ward active
    const swordForm: SwordForm = this.hands.enabled
      ? this.hands.detectedForm
      : inp.shieldHeld || (this.activeArt === 'sword_shield' && inp.castHeld)
        ? 'SHIELD'
        : this.activeArt === 'sword_dageng' && inp.castHeld
          ? 'DAGENG'
          : this.activeArt === 'sword_dragon' && inp.castHeld
            ? 'DRAGON'
            : this.activeArt === 'orbital_beam' && inp.castHeld
              ? 'BEAM'
              : 'LOTUS';

    const sect = (ARTS.find((a) => a.id === this.activeArt)?.sect ?? 'sword') as SectId;
    const arrayForm: SwordForm = swordForm === 'BEAM' || swordForm === 'CLEAVE' ? 'LOTUS' : swordForm;
    const hitBoss = (p: THREE.Vector3, d: number, s: SectId = sect) => this.boss.takeDamage(p, d, this.vfx, s);

    this.swords.update(worldDt, this.elapsed, this.rig.playerPos, aimPoint, arrayForm, this.rigid, this.vfx, (p, d) => hitBoss(p, d, 'sword'));
    this.elemental.update(worldDt, this.rigid, this.terrain, this.vfx, (h) => this.sound.playExplosion(h), (p, d) => hitBoss(p, d, sect));
    this.eclipse.update(worldDt, this.elapsed, this.rigid, this.terrain, this.vfx, this.onImp, hitBoss, this.boss.active ? this.boss.root.position : null);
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
    this.foliage.update(this.elapsed);

    const accentColor = ARTS.find((a) => a.id === this.activeArt)?.color ?? '#34f5a5';
    const isCasting = !this.titleMode && (inp.castHeld || (this.hands.enabled && swordForm !== 'LOTUS') || swordForm === 'SHIELD');
    this.swords.getLeadPositions(this.leadSwords, 12);
    this.combatFx.update(realDt, this.leadSwords, accentColor);
    const chladniCenter = swordForm === 'DAGENG' || swordForm === 'DRAGON' ? aimPoint : this.rig.playerPos;
    this.chladni.update(realDt, this.elapsed, chladniCenter, swordForm);
    this.magicArrays.update(
      realDt, this.elapsed, this.rig.playerPos, aimPoint, isCasting, accentColor,
      this.boss.root.visible ? this.boss.root.position : null
    );
    this.prodVfx.update(
      realDt, this.elapsed, this.camera, this.rig.playerPos, aimPoint, isCasting,
      swordForm === 'SHIELD', accentColor, this.boss.root.visible ? this.boss.root.position : null
    );
    this.sky.update(realDt, this.elapsed, this.rig.playerPos);
    this.vfx.update(realDt, this.elapsed);

    const moveSpd = Math.hypot(this.rig.playerVel.x, this.rig.playerVel.z);
    const flyVis = !this.titleMode && this.rig.isFlying;
    this.maiden.setVisible(this.cameraMode !== 'first');
    this.maiden.update(
      realDt, this.elapsed, this.rig.playerPos, this.rig.yaw, moveSpd, this.rig.grounded,
      isCasting, swordForm === 'SHIELD', accentColor, flyVis, this.rig.flightBank
    );
    this.flightSword.update(
      realDt, this.elapsed, this.rig.playerPos, this.rig.yaw, this.rig.playerVel,
      flyVis, this.rig.flightBank, accentColor
    );

    this.rank.update(realDt, this.titleMode);
    this.composer.render();

    const groundH = this.terrain.heightAt(this.rig.playerPos.x, this.rig.playerPos.z);
    this.hud.update({
      hp: this.hp, maxHp: 100, qi: this.qi, maxQi: 100,
      activeArt: this.activeArt, charge: this.caster.charge, timeMode: this.timeSys.mode,
      cleaveLines: this.caster.cleaveSlow ? 1 : 0, swordForm, cameraMode: this.cameraMode,
      isFlying: flyVis, altitude: Math.max(0, this.rig.playerPos.y - groundH),
      handsEnabled: this.hands.enabled, handsState: this.hands.status,
      fps: this.fpsValue, quality: this.quality,
      bossHp: this.boss.hp, bossMaxHp: this.boss.maxHp,
      bossId: this.boss.bossId, bossPosture: this.boss.posture, bossMaxPosture: this.boss.maxPosture,
      bossName: this.boss.bossName, bossPhase: this.boss.active ? this.boss.phaseText : '未召唤',
    });

    requestAnimationFrame((t) => this.loop(t));
  }
}
