import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { createGoldenHourRenderRig } from './renderSetup';
import { QUALITY_PROFILES, type ArtId, type BossId, type CameraMode, type Difficulty, type GameMode, type QualityLevel } from './types';
import { loadSandboxBar, saveSandboxBar } from './arts/spellBank';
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
import { FeelDirector } from './feel/director';
import { SwordArrayController } from './arts/swordArray';
import { TimeKarmaSystem } from './arts/timeKarma';
import { ElementalArts } from './arts/elemental';
import { EclipseArts } from './arts/eclipseArts';
import { ExtraEclipseArts } from './arts/extraEclipseArts';
import { CastingController } from './arts/castingController';
import { DemonGuardian } from './boss/guardian';
import { BOSS_ROSTER } from './boss/bossVariants';
import { BossFightSession, BOSS_LOADOUTS, isMahoragaTamed } from './modes/bossMode';
import { DuelSession } from './modes/duelMode';
import { MechaMaiden } from './player/mechaMaiden';
import { FlightSwordMount } from './player/flightSword';
import { setFlightMode, stepPlayerRigMotion, updateCameraRig, updateTitleCamera, type PlayerRigState } from './player/cameraRig';
import { InputController } from './input/controller';
import { HandGestureService } from './input/hands';
import { SoundSynth } from './audio/synth';
import { LobbyMenu } from './ui/menu';
import { BossUi } from './ui/bossUi';
import { SpellBook } from './ui/spellBook';
import { CombatHud } from './ui/combatHud';
import { raycastAimPoint, resolveSwordForm, stepEntitiesAndCombat, stepVisualsAndHud } from './worldStep';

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
  private rigid: RigidWorld;
  private structRenderer: StructureRenderer;
  private vfx: VfxSystem;
  private chladni: ChladniArray;
  private combatFx: CombatFx;
  private magicArrays: MagicArraySystem;
  private prodVfx: ProductionVfx;
  private rank: CombatRankSystem;
  private feel = new FeelDirector();
  private bossMode = new BossFightSession();
  private duel: DuelSession;

  private leadSwords: THREE.Vector3[] = [];
  private swords: SwordArrayController;
  private timeSys: TimeKarmaSystem;
  private elemental: ElementalArts;
  private eclipse: EclipseArts;
  private extra: ExtraEclipseArts;
  private caster: CastingController;
  private boss: DemonGuardian;
  private maiden: MechaMaiden;
  private flightSword: FlightSwordMount;
  private input: InputController;
  private hands = new HandGestureService();
  private sound = new SoundSynth();

  private lobby: LobbyMenu;
  private bossUi: BossUi;
  private book: SpellBook;
  private combatHud: CombatHud;

  private mode: GameMode = 'title';
  private paused = false;
  private quality: QualityLevel = 'high';
  private cameraMode: CameraMode = 'third';
  private sandboxBar: ArtId[] = loadSandboxBar();
  private activeSlot = 0;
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
    this.extra = new ExtraEclipseArts(this.scene);
    this.boss = new DemonGuardian(this.scene);
    this.duel = new DuelSession(this.scene);
    this.maiden = new MechaMaiden(this.scene);
    this.flightSword = new FlightSwordMount(this.scene);
    this.input = new InputController(this.renderer.domElement);

    const hudRoot = document.getElementById('hud-root')!;
    this.combatHud = new CombatHud(hudRoot, (slot) => this.selectSlot(slot));
    this.book = new SpellBook(
      hudRoot,
      () => this.activeBar(),
      (slot, artId) => {
        this.sandboxBar[slot] = artId;
        saveSandboxBar(this.sandboxBar);
      },
      (artId) => {
        const idx = this.sandboxBar.indexOf(artId);
        if (idx >= 0) this.selectSlot(idx);
      },
      () => this.syncLock()
    );
    this.lobby = new LobbyMenu(hudRoot, {
      getMode: () => this.mode,
      getQuality: () => this.quality,
      getCameraMode: () => this.cameraMode,
      getMuted: () => this.sound.muted,
      onStartSandbox: () => this.enterSandbox(),
      onStartHands: () => { this.enterSandbox(); void this.toggleHands(); },
      onStartDuel: () => this.enterDuel(),
      onResume: () => this.resumeGame(),
      onResetWorld: () => this.resetCurrentMode(),
      onBackToTitle: () => this.backToTitle(),
      onCycleQuality: () => this.cycleQuality(),
      onCycleCamera: () => this.cycleCameraMode(),
      onToggleMute: () => this.sound.toggleMute(),
      onOpenBosses: () => { this.bossUi.renderSelect(); this.lobby.show('bosses'); },
    });
    this.bossUi = new BossUi(
      this.lobby.getWideMount(),
      (bossId, diff) => this.enterBossMode(bossId, diff),
      () => this.lobby.show(this.mode === 'title' ? 'main' : 'pause'),
      (bossId, diff) => this.enterBossMode(bossId, diff)
    );
    this.rank = new CombatRankSystem(hudRoot);

    this.feel.onCry = (text, color) => this.combatHud.showCry(text, color);
    this.elemental.onImpact = this.onImp;
    this.boss.onImpact = this.onImp;
    this.boss.onCallout = (text, color) => this.rank.callout(text, color);
    this.boss.damageFilter = (raw, hp, max) => this.bossMode.filterBossDamage(raw, hp, max);
    this.boss.onDefeated = () => {
      if (this.mode === 'boss') this.completeBossFight(true);
    };

    this.caster = new CastingController({
      camera: this.camera, rig: this.rig, rigid: this.rigid, terrain: this.terrain,
      vfx: this.vfx, swords: this.swords, elemental: this.elemental, eclipse: this.eclipse,
      extra: this.extra, boss: this.boss, maiden: this.maiden, sound: this.sound,
      combatFx: this.combatFx, magicArrays: this.magicArrays, prodVfx: this.prodVfx,
      rank: this.rank, hands: this.hands,
      healPlayer: (amt) => { this.hp = Math.min(100, this.hp + amt); },
      onSummonBoss: (id) => {
        if (this.mode === 'sandbox') {
          this.boss.spawnOrReset((x, z) => this.terrain.heightAt(x, z), id, 'normal', id === 'mahoraga' && isMahoragaTamed());
        }
      },
      canCast: (id) => this.mode !== 'boss' || this.bossMode.canCast(id, this.timeSys.mode !== 'run'),
      onCastCommitted: (id) => { if (this.mode === 'boss') this.bossMode.recordCast(id); },
    });

    this.wireTopbarAndKeys();
    this.bootFromUrl(qParam);
    window.addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    window.addEventListener('keydown', () => this.sound.wake(), { once: true });
    requestAnimationFrame((t) => this.loop(t));
  }

  private wireTopbarAndKeys(): void {
    document.getElementById('bar-menu')?.addEventListener('click', () => this.togglePauseMenu());
    document.getElementById('bar-book')?.addEventListener('click', () => this.toggleBook());
    document.getElementById('bar-flight')?.addEventListener('click', () => this.toggleFlight());
    document.getElementById('bar-hands')?.addEventListener('click', () => void this.toggleHands());
    window.addEventListener('keydown', (e) => {
      if (this.book.handleKey(e.code)) {
        this.input.clearPressed();
        e.preventDefault();
        return;
      }
      if (this.lobby.visible && this.lobby.handleKey(e.code)) {
        this.input.clearPressed();
        e.preventDefault();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.renderer.domElement && this.input.lockable && !this.paused && !this.book.open && this.mode !== 'title') {
        this.paused = true;
        this.lobby.show('pause');
        this.syncLock();
      }
    });
  }

  private bootFromUrl(q: URLSearchParams): void {
    const boss = q.get('boss') as BossId | null;
    if (boss && BOSS_ROSTER[boss]) this.enterBossMode(boss, 'normal');
    else if (q.has('duel')) this.enterDuel();
    else if (q.has('sandbox') || q.has('autostart') || location.pathname.endsWith('play.html')) {
      this.enterSandbox();
      if (q.has('hands')) void this.toggleHands();
    } else {
      this.backToTitle(false);
    }
  }

  private activeBar(): ArtId[] {
    return this.mode === 'boss' ? BOSS_LOADOUTS[this.bossMode.bossId] : this.sandboxBar;
  }

  private currentArt(): ArtId {
    const bar = this.activeBar();
    return bar[Math.max(0, Math.min(8, this.activeSlot))] ?? bar[0];
  }

  private syncLock(): void {
    const modal = this.mode === 'title' || this.paused || this.lobby.visible || this.book.open;
    this.input.lockable = !modal && !this.hands.enabled;
    if (!this.input.lockable && document.pointerLockElement) document.exitPointerLock?.();
  }

  private prepPlayState(nextMode: GameMode, zPos = 20): void {
    this.mode = nextMode;
    this.paused = false;
    this.book.close();
    this.lobby.hide();
    this.duel.stop();
    if (nextMode !== 'boss') this.bossMode.stop();
    this.rig.isFlying = false;
    this.rig.playerPos.set(0, this.terrain.heightAt(0, zPos), zPos);
    this.rig.playerVel.set(0, 0, 0);
    this.resetMeadow();
    this.feel.resetSession();
  }

  private enterSandbox(): void {
    this.prepPlayState('sandbox', 22);
    this.boss.setPreviewPose((x, z) => this.terrain.heightAt(x, z), 'pioneer');
    this.syncLock();
  }

  private enterBossMode(bossId: BossId, diff: Difficulty): void {
    this.prepPlayState('boss', 20);
    this.bossMode.start(bossId, diff);
    this.activeSlot = 0;
    this.boss.spawnOrReset((x, z) => this.terrain.heightAt(x, z), bossId, diff, false);
    this.sound.playThunder();
    this.syncLock();
  }

  private enterDuel(): void {
    this.prepPlayState('duel', 18);
    this.boss.hide();
    this.duel.start((x, z) => this.terrain.heightAt(x, z));
    this.syncLock();
  }

  private completeBossFight(victory: boolean): void {
    const res = this.bossMode.finish(victory);
    this.boss.hide();
    this.paused = true;
    this.bossUi.renderResult(res);
    this.lobby.show('result');
    this.syncLock();
  }

  private backToTitle(cleanUrl = true): void {
    this.mode = 'title'; this.paused = false; this.book.close(); this.bossMode.stop(); this.duel.stop();
    this.boss.setPreviewPose((x, z) => this.terrain.heightAt(x, z), 'pioneer');
    this.lobby.show('main');
    this.syncLock();
    if (cleanUrl && location.search) history.replaceState(null, '', location.pathname);
  }

  private togglePauseMenu(): void {
    if (this.mode === 'title') return;
    if (this.paused) { this.resumeGame(); return; }
    this.paused = true; this.lobby.show('pause'); this.syncLock();
  }

  private resumeGame(): void { this.paused = false; this.lobby.hide(); this.syncLock(); }

  private toggleBook(): void {
    if (this.mode === 'title' || this.lobby.visible) return;
    this.book.toggle(this.mode === 'boss');
    this.syncLock();
  }

  private resetCurrentMode(): void {
    if (this.mode === 'boss') this.enterBossMode(this.bossMode.bossId, this.bossMode.difficulty);
    else if (this.mode === 'duel') this.enterDuel();
    else this.resetMeadow();
  }

  private async toggleHands(): Promise<void> {
    await this.hands.toggle();
    this.syncLock();
  }

  private toggleFlight(): void {
    if (this.mode !== 'sandbox') return;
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

  private selectSlot(slot: number): void {
    this.activeSlot = Math.max(0, Math.min(8, slot));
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

  private loop(now: number): void {
    const realDt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.fpsFrames++;
    this.fpsTime += realDt;
    if (this.fpsTime >= 0.5) { this.fpsValue = Math.round(this.fpsFrames / this.fpsTime); this.fpsFrames = 0; this.fpsTime = 0; }

    const inp = this.input.read();
    const modalOpen = this.mode === 'title' || this.paused || this.lobby.visible || this.book.open;
    if (!this.lobby.visible && !this.book.open) {
      if (inp.pausePressed && this.mode !== 'title') this.togglePauseMenu();
      if (inp.toggleMutePressed) this.sound.toggleMute();
      if (inp.toggleHandsPressed) void this.toggleHands();
      if (inp.toggleViewPressed) this.cycleCameraMode();
      if (inp.toggleBookPressed && this.mode !== 'title') this.toggleBook();
      if (inp.resetPressed && this.mode !== 'title') this.resetCurrentMode();
      if (inp.selectSlot !== null) this.selectSlot(inp.selectSlot);
      if (inp.wheelStep !== 0) this.selectSlot((this.activeSlot + Math.sign(inp.wheelStep) + 9) % 9);
    }

    this.hands.poll(this.elapsed);
    const activeArt = this.currentArt();
    if (!modalOpen && inp.toggleTimePressed && activeArt === 'time_karma') {
      if (this.timeSys.mode === 'stop' || this.mode !== 'boss' || this.bossMode.canCast('time_karma', false)) {
        const wasRun = this.timeSys.mode === 'run';
        this.timeSys.toggleStop();
        if (wasRun && this.mode === 'boss') this.bossMode.recordCast('time_karma');
      }
    }
    if (!modalOpen && activeArt === 'time_karma') this.timeSys.setRewind(inp.castHeld);

    this.feel.step(realDt);
    this.book.step(realDt);
    const basePace = modalOpen ? 0.35 : this.timeSys.mode !== 'run' ? 0 : this.caster.cleaveSlow ? 0.08 : 1.0;
    const worldDt = realDt * this.feel.worldTimeScale(basePace);
    this.elapsed += worldDt;
    this.boss.setTimeStopRim(this.timeSys.mode === 'stop');
    this.bossMode.update(modalOpen ? 0 : realDt, this.timeSys.mode !== 'run');

    if (this.mode !== 'title') {
      stepPlayerRigMotion(
        realDt, inp, this.rig, modalOpen, this.mode === 'sandbox', this.terrain,
        (pos) => { this.sound.playExplosion(true); this.elemental.triggerNadirImpact(pos, this.rigid, this.terrain, this.vfx, (p, d) => this.boss.takeDamage(p, d, this.vfx, 'karma')); },
        (pos) => this.vfx.burst(pos, '#5ef2b6', 10, 5, 0.18),
        () => this.sound.playSwordHum(880)
      );
      updateCameraRig(realDt, inp, this.cameraMode, this.rig, this.camera, this.terrain, this.feel.cameraFovKick, this.feel.cameraShakeKick);
    } else {
      this.rig.playerPos.y = this.terrain.heightAt(this.rig.playerPos.x, this.rig.playerPos.z);
      updateTitleCamera(this.elapsed, this.rig.playerPos, this.camera, this.terrain);
    }

    const aimPoint = raycastAimPoint(this.camera, this.hands, this.rigid, this.terrain);
    const castOrigin = this.rig.playerPos.clone().add(new THREE.Vector3(0.32, 1.38, 0));
    if (!modalOpen) this.caster.step(realDt, worldDt, inp, activeArt, castOrigin, aimPoint);

    const swordForm = resolveSwordForm(this.hands, inp, activeArt);
    const sect = stepEntitiesAndCombat({
      worldDt, elapsed: this.elapsed, mode: this.mode, playerPos: this.rig.playerPos, aimPoint,
      swordForm, activeArt, rigid: this.rigid, terrain: this.terrain, swords: this.swords,
      elemental: this.elemental, eclipse: this.eclipse, extra: this.extra, boss: this.boss,
      duel: this.duel, vfx: this.vfx, onImp: this.onImp,
      playExplosion: (h) => this.sound.playExplosion(h),
      onHurtPlayer: (dmg, knock) => {
        this.hp = Math.max(0, this.hp - dmg);
        if (this.mode === 'boss') this.bossMode.damageTaken += dmg;
        this.rig.playerVel.add(knock);
        this.rig.shake = 0.45;
        if (this.hp <= 0) {
          if (this.mode === 'boss') this.completeBossFight(false);
          else if (this.mode === 'duel') { this.hp = 100; if (this.duel.onPlayerDown((x, z) => this.terrain.heightAt(x, z)).duelFinished) this.backToTitle(); }
          else this.hp = 100;
        }
      },
      onDuelEnd: (won) => {
        this.rank.callout(won ? '🏆 剑道切磋 · 大获全胜！' : '⚔️ 切磋惜败 · 来日再战', won ? '#34f5a5' : '#fb7185');
        this.backToTitle();
      },
    });

    this.swords.getLeadPositions(this.leadSwords, 12);
    stepVisualsAndHud({
      realDt, worldDt, elapsed: this.elapsed, mode: this.mode, modalOpen, cameraMode: this.cameraMode,
      camera: this.camera, rig: this.rig, aimPoint, swordForm, activeArt, activeSlot: this.activeSlot,
      bar: this.activeBar(), hp: this.hp, qi: this.qi, charge: this.caster.charge, fps: this.fpsValue, hushed: this.feel.isHushed(),
      inp, hands: this.hands, rigid: this.rigid, terrain: this.terrain, structRenderer: this.structRenderer,
      grass: this.grass, foliage: this.foliage, timeSys: this.timeSys, combatFx: this.combatFx,
      chladni: this.chladni, magicArrays: this.magicArrays, prodVfx: this.prodVfx, sky: this.sky,
      vfx: this.vfx, maiden: this.maiden, flightSword: this.flightSword, rank: this.rank,
      boss: this.boss, bossMode: this.bossMode, duel: this.duel, hud: this.combatHud,
      leadSwords: this.leadSwords, castSect: sect,
    });
    this.composer.render();
    requestAnimationFrame((t) => this.loop(t));
  }
}
