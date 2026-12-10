import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { applyQualityProfile, createGoldenHourRenderRig } from './renderSetup';
import { gradeFromFrameMs, loadGrade, resolveQuality, saveGrade, type ResolvedQuality } from './quality';
import { loadSettings, nextCamera, saveSettings } from './settings';
import type { Difficulty, GameMode, HudState, Settings, SpellKey } from './types';
import {
  BOSS_BOOK,
  SANDBOX_BOOK,
  SPELL_MAP,
  loadBossBar,
  loadSandboxBar,
  saveBossBar,
  saveSandboxBar,
} from './spells/registry';
import { createSpells } from './spells';
import type { CastInput, Spell, SpellContext } from './spells/spell';
import { RigidWorld } from './physics/rigid';
import { CultivationTerrain } from './world/terrain';
import { GrassField } from './world/grass';
import { FoliageWorld } from './world/foliage';
import { CyberSkyAtmosphere } from './world/sky';
import { buildSectStructures, StructureRenderer } from './world/structures';
import { VfxSystem } from './vfx/particles';
import { CombatFx } from './vfx/combatFx';
import { MagicArraySystem } from './vfx/magicArrays';
import { ProductionVfx } from './vfx/productionVfx';
import { Hyperion } from './boss/hyperion';
import { BossFightSession } from './modes/bossMode';
import { DuelSession, type DuelStep } from './modes/duelMode';
import { MechaMaiden } from './player/mechaMaiden';
import {
  stepPlayerRigMotion,
  updateCameraRig,
  updateTitleCamera,
  type MoveConfig,
  type PlayerRigState,
} from './player/cameraRig';
import { InputController, type FrameInput } from './input/controller';
import { HandGestureService, type GestureForm } from './input/hands';
import { SoundSynth } from './audio/synth';
import { LobbyMenu } from './ui/menu';
import { BossUi } from './ui/bossUi';
import { SpellBook } from './ui/spellBook';
import { CombatHud } from './ui/combatHud';
import { Callouts } from './ui/callout';
import { showFatal } from './ui/fatal';
import { raycastAimPoint, stepVisuals, stepWorld } from './worldStep';

const BOSS_NAME = 'Hyperion';
const BOSS_KICKER = 'The Sun That Walks · 蚀日行者';
const STAFF_OFFSET = new THREE.Vector3(0.32, 1.38, 0);
/** Where shots and pillars aim on Hyperion: his chest, not his feet. */
const BOSS_CHEST = new THREE.Vector3(0, 6, 0);
/** Set once this machine has shown it cannot draw multisampled frames. */
const NO_MSAA_KEY = 'qingming.render.nomsaa';
/** Points of the canvas the black-frame check looks at. */
const FRAME_SAMPLES: [number, number][] = [
  [0.5, 0.5], [0.2, 0.8], [0.8, 0.2], [0.5, 0.92], [0.5, 0.08],
];

/** How the wizard moves in each mode. Boss dashes are the six the page describes. */
const MOVE: Record<Exclude<GameMode, 'title'>, MoveConfig> = {
  sandbox: {
    walk: 9.5, sprint: 16, jump: 9.5, airJump: 9, gravity: 22,
    dashFar: 7.5, dashUp: 5.4, dashCharges: 1, dashEvery: 1.8, dashFill: 1.8,
    airDashUp: false, canSprint: true,
  },
  boss: {
    walk: 9.5, sprint: 16, jump: 9.5, airJump: 9, gravity: 22,
    dashFar: 7.5, dashUp: 4.8, dashCharges: 6, dashEvery: 0.6, dashFill: 2.2,
    airDashUp: true, canSprint: true,
  },
  duel: {
    walk: 9.5, sprint: 9.5, jump: 6.4, airJump: 6, gravity: 17,
    dashFar: 7.5, dashUp: 5.4, dashCharges: 1, dashEvery: 1.8, dashFill: 1.8,
    airDashUp: false, canSprint: false,
  },
};

export class QingmingGame {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;

  private sky: CyberSkyAtmosphere;
  private terrain: CultivationTerrain;
  private grass: GrassField;
  private foliage: FoliageWorld;
  private rigid: RigidWorld;
  private structRenderer: StructureRenderer;

  private vfx: VfxSystem;
  private combatFx: CombatFx;
  private magicArrays: MagicArraySystem;
  private prodVfx: ProductionVfx;

  private spells: Record<SpellKey, Spell>;
  private ctx: SpellContext;

  private boss: Hyperion;
  private bossMode = new BossFightSession();
  private duel: DuelSession;
  private maiden: MechaMaiden;
  private input: InputController;
  private hands = new HandGestureService();
  private prevForm: GestureForm = 'LOTUS';
  private prevCast = false;
  private prevSecondary = false;
  private sound = new SoundSynth();

  private lobby: LobbyMenu;
  private bossUi: BossUi;
  private book: SpellBook;
  private hud: CombatHud;
  private callouts: Callouts;

  private settings: Settings = loadSettings();
  private quality: ResolvedQuality;
  private urlQuality: string | null;
  private mode: GameMode = 'title';
  private paused = false;
  private sandboxBar: SpellKey[] = loadSandboxBar();
  private bossBar: SpellKey[] = loadBossBar();
  private activeSlot = 0;
  private hp = 100;
  private elapsed = 0;
  private lastT = performance.now();
  private fps = 60;
  private fpsFrames = 0;
  private fpsTime = 0;
  private bossAim = new THREE.Vector3();
  private slowFactor = 1;
  private slowLeft = 0;
  private blackChecks = 0;
  private blackRetried = false;
  private noMsaa = false;
  private gradeSkip = 30;
  private gradeFrames = 0;
  private gradeMs = 0;
  private graded = false;

  private rig: PlayerRigState = {
    playerPos: new THREE.Vector3(0, 1.2, 22),
    playerVel: new THREE.Vector3(),
    camCurrent: new THREE.Vector3(0, 4.2, 28),
    yaw: 0,
    pitch: -0.14,
    grounded: true,
    airJumps: 1,
    shake: 0,
    dashes: 1,
    dashFill: 0,
  };

  constructor(container: HTMLElement) {
    const query = new URLSearchParams(location.search);
    this.urlQuality = query.get('q');
    this.quality = resolveQuality(this.urlQuality, this.settings.quality, loadGrade());

    try {
      this.noMsaa = localStorage.getItem(NO_MSAA_KEY) === '1';
    } catch {
      /* storage unavailable: the black-frame check still catches it */
    }
    const rig = createGoldenHourRenderRig(container, this.scene, this.quality.profile, {
      multisampling: this.noMsaa ? false : undefined,
    });
    this.renderer = rig.renderer;
    this.composer = rig.composer;
    this.camera = rig.camera;

    const heightAt = (x: number, z: number): number => this.terrain.heightAt(x, z);
    this.sky = new CyberSkyAtmosphere(this.scene);
    this.terrain = new CultivationTerrain(this.scene);
    this.grass = new GrassField(this.scene, this.quality.profile, heightAt, this.terrain.stateTex);
    this.foliage = new FoliageWorld(this.scene, this.quality.profile, heightAt);
    this.rigid = new RigidWorld(heightAt);
    this.structRenderer = new StructureRenderer(this.scene, this.rigid);
    this.loadStructures();

    this.vfx = new VfxSystem(this.scene, 900);
    this.combatFx = new CombatFx(this.scene);
    this.magicArrays = new MagicArraySystem(this.scene);
    this.prodVfx = new ProductionVfx(this.scene);

    this.spells = createSpells(this.scene);
    this.ctx = {
      camera: this.camera,
      rig: this.rig,
      rigid: this.rigid,
      terrain: this.terrain,
      vfx: this.vfx,
      magicArrays: this.magicArrays,
      prodVfx: this.prodVfx,
      combatFx: this.combatFx,
      sound: this.sound,
      hitBoss: this.hitBoss,
      cutOrbs: (p, radius) => (this.mode === 'boss' ? this.boss.tryCutOrbsNear(p, radius, this.vfx) : 0),
      hurtPlayer: this.hurtPlayer,
      healPlayer: this.healPlayer,
      callout: (text, colour) => this.callouts.show(text, colour),
    };

    for (const key of ['constellation', 'vermilion', 'earth'] as SpellKey[]) {
      this.spells[key].setTarget?.(() => {
        if (this.mode !== 'boss' || !this.boss.active) return null;
        return this.bossAim.copy(this.boss.root.position).add(BOSS_CHEST);
      });
    }

    this.duel = new DuelSession(this.scene);
    this.boss = new Hyperion(this.scene);
    this.boss.onImpact = (p, c, s) => this.combatFx.spawnImpact(p, c, s);
    this.boss.onCallout = (text, colour) => this.hud.say(text, colour);
    this.boss.onDefeated = () => {
      if (this.mode === 'boss') this.completeBossFight(true);
    };
    this.boss.damageFilter = (raw, hp, max) => this.bossMode.filterBossDamage(raw, hp, max);
    this.boss.onSlow = (factor, seconds) => {
      this.slowFactor = factor;
      this.slowLeft = seconds;
    };
    this.maiden = new MechaMaiden(this.scene);
    this.input = new InputController(this.renderer.domElement, () => this.settings.mouse);

    const hudRoot = document.getElementById('hud-root')!;
    this.callouts = new Callouts(hudRoot);
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callouts.show('GPU 上下文丢失，正在等待恢复 · GPU context lost', '#fb7185');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.applyQuality();
      this.callouts.show('GPU 上下文已恢复 · GPU context restored', '#34f5a5');
    });
    this.hud = new CombatHud(hudRoot, (slot) => this.selectSlot(slot));
    this.book = new SpellBook(hudRoot, {
      getBook: () => (this.mode === 'boss' ? BOSS_BOOK : SANDBOX_BOOK),
      getBar: () => this.activeBar(),
      getActiveSlot: () => this.activeSlot,
      onAssign: (slot, key) => this.assignSlot(slot, key),
      onTake: (key) => this.takeSpell(key),
    });
    this.lobby = new LobbyMenu(hudRoot, {
      onStartSandbox: () => this.enterSandbox(),
      onStartDuel: () => this.enterDuel(),
      onOpenBosses: () => {
        this.bossUi.renderSelect(this.bossMode.difficulty, this.bests());
        this.lobby.show('bosses');
      },
      onResume: () => this.resumeGame(),
      onResetWorld: () => this.resetCurrentMode(),
      onBackToTitle: () => this.backToTitle(),
      getSettings: () => this.settings,
      onSettingsChanged: (s) => {
        this.settings = s;
        this.applySettings();
        this.applyQuality();
      },
    });
    this.bossUi = new BossUi(
      this.lobby.getWideMount(),
      (difficulty) => this.enterBossMode(difficulty),
      () => this.lobby.show(this.mode === 'title' ? 'main' : 'pause'),
      (difficulty) => this.enterBossMode(difficulty),
    );

    this.applySettings();
    this.wireKeys();
    this.boot(query);
    requestAnimationFrame(this.loop);
  }

  private loadStructures(): void {
    const { blocks, welds } = buildSectStructures((x, z) => this.terrain.heightAt(x, z));
    this.rigid.loadStructure(blocks, welds);
  }

  private bests(): Record<Difficulty, number | null> {
    return {
      easy: this.bossMode.bestTime('easy'),
      normal: this.bossMode.bestTime('normal'),
      hard: this.bossMode.bestTime('hard'),
    };
  }

  private wireKeys(): void {
    document.getElementById('bar-menu')?.addEventListener('click', () => this.togglePauseMenu());
    document.getElementById('bar-book')?.addEventListener('click', () => this.toggleBook());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyH' && !e.repeat) {
        void this.toggleHands();
        return;
      }
      if (this.book.handleKey(e.code) || (this.lobby.visible && this.lobby.handleKey(e.code))) {
        this.input.clearPressed();
        e.preventDefault();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      const lost = document.pointerLockElement !== this.renderer.domElement;
      if (lost && this.input.lockable && !this.paused && !this.book.open && this.mode !== 'title') {
        this.paused = true;
        this.lobby.show('pause');
        this.syncLock();
      }
    });
    window.addEventListener('pointerdown', () => this.sound.wake(), { once: true });
    window.addEventListener('keydown', () => this.sound.wake(), { once: true });
  }

  private boot(query: URLSearchParams): void {
    if (query.has('boss')) this.enterBossMode(this.bossMode.difficulty);
    else if (query.has('duel')) this.enterDuel();
    else if (query.has('sandbox') || location.pathname.endsWith('play.html')) this.enterSandbox();
    else this.backToTitle(false);
  }

  private applySettings(): void {
    this.sound.setVolume(this.settings.volume);
    this.sound.setMuted(this.settings.muted);
    this.maiden.setVisible(this.settings.camera !== 'first');
    saveSettings(this.settings);
  }

  private applyQuality(): void {
    this.quality = resolveQuality(this.urlQuality, this.settings.quality, loadGrade());
    applyQualityProfile(
      this.quality.profile,
      {
        renderer: this.renderer,
        composer: this.composer,
        grass: this.grass,
        foliage: this.foliage,
        structures: this.structRenderer,
        scene: this.scene,
      },
      { multisampling: this.noMsaa ? false : undefined },
    );
    this.graded = !this.quality.auto;
  }

  private activeBar(): SpellKey[] {
    if (this.mode === 'boss') return this.bossBar;
    if (this.mode === 'duel') return [];
    return this.sandboxBar;
  }

  private currentSpell(): SpellKey {
    const bar = this.activeBar();
    return bar[Math.max(0, Math.min(8, this.activeSlot))] ?? this.sandboxBar[0] ?? 'fire';
  }

  private async toggleHands(): Promise<void> {
    await this.hands.toggle();
    this.prevForm = 'LOTUS';
    this.prevCast = false;
    this.prevSecondary = false;
    this.callouts.show(this.hands.status, this.hands.enabled ? '#34f5a5' : '#94a3b8');
    this.syncLock();
  }

  /**
   * The six hand signs are an input layer: sword sign holds the cast button, fist
   * holds the secondary button, open palm idles, rock and pinch step through the
   * bar, thumb up dashes. The fingertip aims.
   */
  private gestureInput(inp: FrameInput): FrameInput {
    if (!this.hands.enabled) return inp;
    const form = this.hands.detectedForm;
    const entered = form !== this.prevForm;
    this.prevForm = form;

    const castHeld = inp.castHeld || form === 'DRAGON';
    const secondaryHeld = inp.secondaryHeld || form === 'SHIELD';
    const out: FrameInput = {
      ...inp,
      castHeld,
      castPressed: inp.castPressed || (castHeld && !this.prevCast),
      castReleased: inp.castReleased || (!castHeld && this.prevCast),
      secondaryHeld,
      secondaryPressed: inp.secondaryPressed || (secondaryHeld && !this.prevSecondary),
    };
    this.prevCast = castHeld;
    this.prevSecondary = secondaryHeld;
    if (entered && form === 'DAGENG') out.wheelStep = 1;
    else if (entered && form === 'CLEAVE') out.wheelStep = -1;
    else if (entered && form === 'BEAM') out.dashPressed = true;
    return out;
  }

  private syncLock(): void {
    const modal = this.mode === 'title' || this.paused || this.lobby.visible || this.book.open;
    this.input.lockable = !modal && !this.hands.enabled;
    if (this.input.lockable === false && document.pointerLockElement) document.exitPointerLock?.();
  }

  private resetWorld(): void {
    this.terrain.resetAll();
    this.loadStructures();
    this.structRenderer.dispose(this.scene);
    this.structRenderer = new StructureRenderer(this.scene, this.rigid);
    for (const key of Object.keys(this.spells) as SpellKey[]) this.spells[key].reset();
    this.hp = 100;
    this.applyQuality();
  }

  private enterMode(mode: Exclude<GameMode, 'title'>, z: number): void {
    this.mode = mode;
    this.paused = false;
    this.book.close();
    this.lobby.hide();
    this.duel.stop();
    this.bossMode.stop();
    this.boss.hide();
    this.rig.playerPos.set(0, this.terrain.heightAt(0, z), z);
    this.rig.playerVel.set(0, 0, 0);
    this.rig.dashes = MOVE[mode].dashCharges;
    this.rig.dashFill = 0;
    this.resetWorld();
    this.syncLock();
  }

  private enterSandbox(): void {
    this.enterMode('sandbox', 22);
  }

  private enterBossMode(difficulty: Difficulty): void {
    this.enterMode('boss', 20);
    this.bossMode.start(difficulty);
    this.activeSlot = 0;
    this.boss.spawnOrReset((x, z) => this.terrain.heightAt(x, z), difficulty);
    this.hud.showBossCard(BOSS_NAME, BOSS_KICKER, '');
    this.sound.playThunder();
  }

  private enterDuel(): void {
    this.enterMode('duel', 18);
    this.duel.start((x, z) => this.terrain.heightAt(x, z));
    this.rig.yaw = this.duel.youYaw;
  }

  private completeBossFight(victory: boolean): void {
    const result = this.bossMode.finish(victory);
    this.boss.hide();
    this.paused = true;
    this.bossUi.renderResult(result);
    this.lobby.show('result');
    this.syncLock();
  }

  private backToTitle(cleanUrl = true): void {
    this.mode = 'title';
    this.paused = false;
    this.book.close();
    this.bossMode.stop();
    this.duel.stop();
    this.boss.hide();
    this.boss.setPreviewPose((x, z) => this.terrain.heightAt(x, z));
    this.lobby.show('main');
    this.syncLock();
    if (cleanUrl && location.search) history.replaceState(null, '', location.pathname);
  }

  private togglePauseMenu(): void {
    if (this.mode === 'title') return;
    if (this.paused) {
      this.resumeGame();
      return;
    }
    this.paused = true;
    this.lobby.show('pause');
    this.syncLock();
  }

  private resumeGame(): void {
    this.paused = false;
    this.lobby.hide();
    this.syncLock();
  }

  private toggleBook(): void {
    if (this.mode === 'title' || this.mode === 'duel' || this.lobby.visible) return;
    this.book.toggle();
    this.syncLock();
  }

  private resetCurrentMode(): void {
    if (this.mode === 'boss') this.enterBossMode(this.bossMode.difficulty);
    else if (this.mode === 'duel') this.enterDuel();
    else if (this.mode === 'sandbox') this.resetWorld();
  }

  private cycleCamera(): void {
    this.settings.camera = nextCamera(this.settings.camera);
    this.applySettings();
  }

  private toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    this.applySettings();
  }

  private selectSlot(slot: number): void {
    // Changing spell never cancels anything: a tornado left behind keeps roaming, a
    // stopped clock stays stopped, a thrown sun keeps falling. Only a world reset ends them.
    this.activeSlot = Math.max(0, Math.min(8, slot));
  }

  private assignSlot(slot: number, key: SpellKey): void {
    if (this.mode === 'boss') {
      this.bossBar[slot] = key;
      saveBossBar(this.bossBar);
    } else {
      this.sandboxBar[slot] = key;
      saveSandboxBar(this.sandboxBar);
    }
  }

  private takeSpell(key: SpellKey): void {
    const bar = this.activeBar();
    let slot = bar.indexOf(key);
    if (slot < 0) {
      this.assignSlot(this.activeSlot, key);
      slot = this.activeSlot;
    }
    this.selectSlot(slot);
  }

  private hitBoss = (p: THREE.Vector3, dmg: number): void => {
    if (this.mode === 'boss') this.boss.takeDamage(p, dmg, this.vfx);
  };

  private healPlayer = (amount: number): void => {
    this.hp = Math.min(100, this.hp + amount);
  };

  private hurtPlayer = (dmg: number, knock: THREE.Vector3): void => {
    if (this.mode === 'title') return;
    const through = this.mode === 'duel' ? dmg : (this.spells.ward.mitigate?.(dmg) ?? dmg);
    this.hp = Math.max(0, this.hp - through);
    if (this.mode === 'boss') this.bossMode.recordHurt(through);
    this.rig.playerVel.add(knock);
    this.rig.shake = Math.max(this.rig.shake, 0.45);
    if (this.hp > 0) return;
    if (this.mode === 'boss') this.completeBossFight(false);
    else if (this.mode === 'sandbox') this.hp = 100;
  };

  private duelStep(inp: FrameInput, realDt: number, worldDt: number): DuelStep {
    return {
      worldDt,
      realDt,
      elapsed: this.elapsed,
      inp,
      camera: this.camera,
      playerPos: this.rig.playerPos,
      playerHp: this.hp,
      setPlayerHp: (hp) => {
        this.hp = hp;
      },
      terrain: this.terrain,
      rigid: this.rigid,
      vfx: this.vfx,
      sound: this.sound,
      hurtPlayer: this.hurtPlayer,
      onRoundEnd: (won) => {
        this.callouts.show(won ? '本局胜 · 一剑' : '本局负', won ? '#34f5a5' : '#fb7185');
        this.rig.yaw = this.duel.youYaw;
      },
      onDuelEnd: (won) => {
        this.callouts.show(won ? '切磋获胜 · 三局两胜' : '切磋落败', won ? '#34f5a5' : '#fb7185');
        this.backToTitle();
      },
    };
  }

  private hudState(spell: SpellKey, cfg: MoveConfig): HudState {
    const bar = this.activeBar();
    const bossMode = this.mode === 'boss';
    return {
      mode: this.mode,
      hp: this.hp,
      maxHp: 100,
      bar,
      activeSlot: this.activeSlot,
      activeSpell: spell,
      charge: this.mode === 'duel' ? this.duel.charge : this.spells[spell].charge,
      timeMode: this.spells.time.timeMode,
      cameraMode: this.settings.camera,
      fps: this.fps,
      showFps: this.settings.fps,
      dashes: this.mode === 'duel' ? (this.duel.waits.dash > 0 ? 0 : 1) : bossMode ? this.bossMode.dashes : this.rig.dashes,
      maxDashes: this.mode === 'duel' ? 1 : bossMode ? this.bossMode.maxDashes : cfg.dashCharges,
      dashFill: this.mode === 'duel' ? 1 : bossMode ? this.bossMode.dashFill : cfg.dashFill > 0 ? Math.min(1, this.rig.dashFill / cfg.dashFill) : 1,
      bossActive: bossMode && this.boss.active,
      bossName: BOSS_NAME,
      bossKicker: BOSS_KICKER,
      bossHp: this.boss.hp,
      bossMaxHp: this.boss.maxHp,
      bossLine: this.boss.phaseText,
      slotCooldowns: bossMode ? this.bossMode.slotCooldowns(bar) : bar.map(() => null),
      slotBlocked: bossMode ? this.bossMode.slotBlocked(bar) : bar.map(() => false),
      duelRound: this.duel.round,
      duelYou: this.duel.you,
      duelFoe: this.duel.foe,
      duelFoeHp: this.duel.foeHp,
      duelFoeMaxHp: this.duel.foeMaxHp,
      duelWaits: this.duel.waits,
    };
  }

  /**
   * Right after a frame is drawn, look at what actually reached the canvas. A
   * framebuffer the driver cannot fill draws black with no error at all, so the
   * only way to know is to read it back.
   */
  private checkFrame(): void {
    if (this.blackChecks > 40) return;
    this.blackChecks++;
    const gl = this.renderer.getContext();
    if (gl.isContextLost()) return;
    this.renderer.setRenderTarget(null);
    const px = new Uint8Array(4);
    let lit = 0;
    for (const [fx, fy] of FRAME_SAMPLES) {
      gl.readPixels(Math.floor(fx * gl.drawingBufferWidth), Math.floor(fy * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (px[0] + px[1] + px[2] > 12) lit++;
    }
    if (lit > 0) {
      if (this.blackRetried && !this.noMsaa) this.rememberNoMsaa();
      this.blackChecks = 99;
      return;
    }
    if (this.blackChecks < 8) return;

    if (!this.blackRetried) {
      this.blackRetried = true;
      this.blackChecks = 0;
      applyQualityProfile(
        { ...this.quality.profile, samples: 0 },
        {
          renderer: this.renderer,
          composer: this.composer,
          grass: this.grass,
          foliage: this.foliage,
          structures: this.structRenderer,
          scene: this.scene,
        },
        { multisampling: false },
      );
      this.callouts.show('检测到黑帧：已关闭多重采样 · Black frames: multisampling off', '#fbbf24');
      return;
    }

    this.blackChecks = 99;
    showFatal(
      document.getElementById('hud-root')!,
      '画面渲染为全黑：显卡驱动无法填充这个渲染目标。请更新显卡驱动，或在浏览器里打开硬件加速后重试。' +
        ' Every frame came back black: this GPU driver cannot fill the render target. Update the driver or turn hardware acceleration on.',
      `context lost: ${gl.isContextLost()} · samples: ${this.quality.profile.samples} · buffer: ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
    );
  }

  /** Multisampling did not draw on this machine; start every later load without it. */
  private rememberNoMsaa(): void {
    this.noMsaa = true;
    try {
      localStorage.setItem(NO_MSAA_KEY, '1');
    } catch {
      /* storage unavailable: it is re-detected on the next load */
    }
  }

  private measure(realDt: number): void {
    this.fpsFrames++;
    this.fpsTime += realDt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    // Auto quality: measure the first second of real frames, then settle.
    if (this.graded) return;
    if (this.gradeSkip > 0) {
      this.gradeSkip--;
      return;
    }
    this.gradeFrames++;
    this.gradeMs += realDt * 1000;
    if (this.gradeFrames < 90) return;
    const grade = gradeFromFrameMs(this.gradeMs / this.gradeFrames);
    saveGrade(grade);
    this.graded = true;
    if (grade !== this.quality.profile.name) this.applyQuality();
  }

  private loop = (now: number): void => {
    const realDt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.measure(realDt);

    this.hands.poll(now / 1000);
    const inp = this.gestureInput(this.input.read());
    this.book.step(realDt);
    const title = this.mode === 'title';
    const paused = this.paused || this.lobby.visible || this.book.open;

    if (!this.lobby.visible && !this.book.open) {
      if (inp.pausePressed && !title) this.togglePauseMenu();
      if (inp.mutePressed) this.toggleMute();
      if (inp.viewPressed) this.cycleCamera();
      if (inp.bookPressed && !title) this.toggleBook();
      if (inp.resetPressed && !title) this.resetCurrentMode();
      if (this.mode !== 'duel') {
        if (inp.selectSlot !== null) this.selectSlot(inp.selectSlot);
        if (inp.wheelStep !== 0) this.selectSlot((this.activeSlot + Math.sign(inp.wheelStep) + 9) % 9);
      }
    }

    const spell = this.currentSpell();
    const timeMode = this.spells.time.timeMode;
    const basePace = title ? 1 : paused ? 0 : timeMode !== 'run' ? 0 : this.mode === 'duel' ? 1 : this.spells[spell].worldPace;
    const worldDt = realDt * basePace;
    this.elapsed += worldDt;

    const base = MOVE[this.mode === 'title' ? 'sandbox' : this.mode];
    const cfg = this.slowLeft > 0 ? { ...base, walk: base.walk * this.slowFactor, sprint: base.sprint * this.slowFactor } : base;
    this.slowLeft = Math.max(0, this.slowLeft - realDt);
    if (this.mode === 'boss') {
      this.bossMode.setGrounded(this.rig.grounded);
      if (inp.dashPressed && !this.bossMode.spendDash()) inp.dashPressed = false;
      this.rig.dashes = this.bossMode.dashes;
    }
    if (title) {
      this.rig.playerPos.y = this.terrain.heightAt(this.rig.playerPos.x, this.rig.playerPos.z);
      updateTitleCamera(this.elapsed, this.rig.playerPos, this.camera, this.terrain);
    } else {
      // The duel moves the wizard itself (its own walk, jump, dash and wall collision).
      if (this.mode !== 'duel') {
        stepPlayerRigMotion(paused ? 0 : realDt, inp, this.rig, cfg, this.terrain, {
          onDash: () => this.sound.playSwordHum(880),
        });
      }
      updateCameraRig(paused ? 0 : realDt, inp, this.settings.camera, this.rig, this.camera, this.terrain, 0, this.rig.shake);
    }

    const aim = raycastAimPoint(this.camera, this.rigid, this.terrain, this.hands.enabled ? this.hands : null);
    const casting = !title && !paused && this.mode !== 'duel';
    if (casting) {
      if (this.mode === 'boss' && !this.bossMode.canCast(spell, timeMode !== 'run')) {
        this.callouts.show('此式此刻不可用', '#94a3b8');
      } else {
        const cast: CastInput = {
          held: inp.castHeld,
          pressed: inp.castPressed,
          released: inp.castReleased,
          secondaryHeld: inp.secondaryHeld,
          secondaryPressed: inp.secondaryPressed,
          pick: inp.pick,
          origin: this.rig.playerPos.clone().add(STAFF_OFFSET),
          aim,
          aimDir: new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion),
        };
        this.spells[spell].step(this.ctx, realDt, worldDt, cast);
      }
    }

    stepWorld({
      worldDt,
      realDt,
      elapsed: this.elapsed,
      spells: this.spells,
      ctx: this.ctx,
      rigid: this.rigid,
      terrain: this.terrain,
      boss: this.boss,
      bossActive: this.mode === 'boss' && this.boss.active,
      playerPos: this.rig.playerPos,
      shielded: false,
      vfx: this.vfx,
      hurtPlayer: this.hurtPlayer,
      runDuel: this.mode === 'duel' && !paused ? () => this.duel.update(this.duelStep(inp, realDt, worldDt)) : null,
    });

    stepVisuals({
      realDt,
      elapsed: this.elapsed,
      isCasting: casting && inp.castHeld,
      isShielding: false,
      accentColour: SPELL_MAP[spell].colour,
      camera: this.camera,
      playerPos: this.rig.playerPos,
      yaw: this.rig.yaw,
      moveSpeed: Math.hypot(this.rig.playerVel.x, this.rig.playerVel.z),
      grounded: this.rig.grounded,
      aimPoint: aim,
      bossPos: this.boss.root.visible ? this.boss.root.position : null,
      rigid: this.rigid,
      structRenderer: this.structRenderer,
      grass: this.grass,
      foliage: this.foliage,
      sky: this.sky,
      vfx: this.vfx,
      combatFx: this.combatFx,
      magicArrays: this.magicArrays,
      prodVfx: this.prodVfx,
      maiden: this.maiden,
      callouts: this.callouts,
      hud: this.hud,
      hudState: this.hudState(spell, cfg),
    });

    this.composer.render();
    this.checkFrame();
    requestAnimationFrame(this.loop);
  };
}
