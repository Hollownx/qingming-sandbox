import * as THREE from 'three';
import type { Difficulty } from '../types';
import type { CultivationTerrain } from '../world/terrain';
import type { RigidWorld } from '../physics/rigid';
import type { VfxSystem } from '../vfx/particles';
import { BOSS_DIFFICULTY } from '../modes/bossMode';

/**
 * 蚀日行者 · Hyperion — the giant of Small Magic's boss mode.
 *
 * A colossus of cracked black rock with a sun for a head, built entirely from
 * three.js primitives. He walks the meadow after the wizard and every attack
 * telegraphs on the ground before it lands, so each one can be answered:
 *
 * | attack      | telegraph                          | answers                                   |
 * |-------------|------------------------------------|-------------------------------------------|
 * | shot        | aim line + a mote growing in hand  | sidestep, Cleave cuts the motes, shield   |
 * | great       | 150° arc in front of him           | dash out of the arc, jump, Time, shield   |
 * | pillar      | disc that follows, then locks      | keep moving, Cleave cuts it in flight     |
 * | vermilion   | eleven red lights gather           | outrun them, Cleave cuts them, Time       |
 * | cleave      | a line across the ground           | step off the line, jump it, Zenith        |
 * | shrine      | red disc that locks, then cuts     | leave the ring, Zenith, Time, shield      |
 * | blast       | disc at his feet, then a shock ring| jump the ring, dash out, Time, shield     |
 * | sun (nova)  | the head swells, huge disc         | get out of range, Zenith, cut the orbs    |
 * | gaze        | a thin beam from the head          | dash sideways, leave his reach, Time      |
 * | spear       | line + landing disc                | sidestep, Cleave cuts it, shield          |
 */
export const HYPERION_TUNING = {
  /** His life. */
  health: 1000,
  /** Damage of one quick-shot mote. */
  shot: 2,
  /** Damage of the great sweeping blow. */
  great: 45,
  /** Damage where a thrown pillar of rock lands. */
  pillar: 12,
  /** Damage of one chasing vermilion light. */
  vermilion: 4,
  /** Damage along the cleave line. */
  cleave: 20,
  /** Damage of one shrine cut. */
  shrine: 20,
  /** Blast: damage at the core, damage at the rim, radius. */
  blast: [90, 30, 16],
  /** Nova: damage, sun orbs thrown, how hard it throws the world (rigid blast power). */
  sun: [70, 14, 220],
  /** Gaze: damage per beat, reach. */
  gaze: [10, 20],
  /** Gaze: the wizard's pace while the beam holds them. */
  gazeSlows: 0.55,
  /** While his head is in nova the corona shields him: damage he takes is multiplied by this. */
  inNova: 0.5,
  /** Spear: graze damage, speed. */
  spear: [10, 40],
  /** Spear: burst radius and damage where it plants. */
  spearIn: [5, 25],
} as const;

type AttackId =
  | 'shot'
  | 'great'
  | 'pillar'
  | 'vermilion'
  | 'cleave'
  | 'shrine'
  | 'blast'
  | 'sun'
  | 'gaze'
  | 'spear';

type Phase = 'walk' | 'windup' | 'strike' | 'recover' | 'stagger';

type ProjectileKind = 'mote' | 'vermilion' | 'sunOrb' | 'pillar' | 'spear';

interface AttackDef {
  zh: string;
  en: string;
  /** Seconds of telegraph before the attack lands. */
  windup: number;
  /** Seconds the attack itself lasts. */
  strike: number;
  recover: number;
  /** Distance band (metres) in which he likes to use it. */
  near: number;
  far: number;
}

const ATTACKS: Record<AttackId, AttackDef> = {
  shot: { zh: '日屑连射', en: 'Quick Shot', windup: 0.55, strike: 0.75, recover: 0.5, near: 6, far: 80 },
  great: { zh: '巨臂横扫', en: 'Great Blow', windup: 1.05, strike: 0.35, recover: 0.9, near: 0, far: 15 },
  pillar: { zh: '掷岩追身', en: 'Rock Pillar', windup: 0.8, strike: 0.4, recover: 0.7, near: 10, far: 60 },
  vermilion: { zh: '朱砂追魂', en: 'Vermilion', windup: 0.85, strike: 2.6, recover: 0.6, near: 6, far: 45 },
  cleave: { zh: '裂地一线', en: 'Cleave', windup: 1.15, strike: 0.3, recover: 0.9, near: 5, far: 60 },
  shrine: { zh: '神龛连斩', en: 'Shrine Cut', windup: 1.25, strike: 1.5, recover: 0.9, near: 0, far: 40 },
  blast: { zh: '崩山震波', en: 'Blast', windup: 1.35, strike: 0.75, recover: 1.0, near: 0, far: 16 },
  sun: { zh: '日首新星', en: 'Nova', windup: 2.3, strike: 0.6, recover: 1.2, near: 0, far: 22 },
  gaze: { zh: '千钧凝视', en: 'Gaze', windup: 1.0, strike: 3.0, recover: 0.8, near: 0, far: 22 },
  spear: { zh: '掷日之枪', en: 'Spear', windup: 1.05, strike: 0.5, recover: 0.8, near: 10, far: 70 },
};

const PHASE_LINES = ['蚀日行者 · 缓步逼近', '蚀日行者 · 熔心渐炽', '蚀日行者 · 日首将崩'];

const PHASE_ATTACKS: AttackId[][] = [
  ['shot', 'great', 'pillar', 'vermilion', 'cleave'],
  ['shot', 'great', 'pillar', 'vermilion', 'cleave', 'shrine', 'blast', 'spear'],
  ['shot', 'great', 'pillar', 'vermilion', 'cleave', 'shrine', 'blast', 'spear', 'sun', 'gaze'],
];

/** A hit point this close to his axis (or to his chest) counts as hitting him. */
const HIT_REACH = 12;
const CHEST_HEIGHT = 10.2;
const HEAD_HEIGHT = 14.9;
const HIP_HEIGHT = 6.9;
const SPAWN_Z = -26;
const WORLD_LIMIT = 95;

const WALK_SPEED = 3.4;
const STOP_DISTANCE = 9;
const MAX_PACE = 1.9;
/** Seconds between attacks at full life; he gets quicker as he loses it. */
const REST = 1.7;
const SHIELD_FACTOR = 0.25;
const PLAYER_RADIUS = 1.0;
/** Damage one cut orb does to him. */
const CUT_DAMAGE = 12;

const SHOT_COUNT = 5;
const SHOT_GAP = 0.13;
const SHOT_SPEED = 30;

const GREAT_RADIUS = 14;
const GREAT_ARC = (150 * Math.PI) / 180;
/** A jump clears the sweep; a walk does not. */
const GREAT_LIFT = 2.2;

const PILLAR_RADIUS = 4.2;
const PILLAR_FLIGHT = 1.15;
const PILLAR_LIFT = 3;

const VERMILION_COUNT = 11;
const VERMILION_GAP = 0.22;
const VERMILION_SPEED = 13;
const VERMILION_TURN = 2.6;

const CLEAVE_HALF = 35;
const CLEAVE_WIDTH = 3.4;
const CLEAVE_LIFT = 1.0;

const SHRINE_RADIUS = 7.5;
const SHRINE_CUTS = 3;
const SHRINE_GAP = 0.45;
const SHRINE_LIFT = 2.2;

const BLAST_RADIUS = HYPERION_TUNING.blast[2];
const BLAST_CORE = BLAST_RADIUS * 0.45;
/** The shock front's speed; the bundle's third number is the radius it reaches. */
const BLAST_SPEED = 26;
const BLAST_LIFT = 0.9;

const NOVA_RADIUS = 18;
const NOVA_LIFT = 14;
const ORB_SPEED = 12;
const ORB_TURN = 1.5;

const GAZE_BEAT = 0.5;
const GAZE_HOLD = 1.8;
const GAZE_TRACK = 9;

const SUN_CORE = '#fff3c4';
const SUN_HOT = '#ffb42a';
const VERMILION_HEX = '#ff3b2f';
const WARD_HEX = '#8fe8ff';

interface Projectile {
  kind: ProjectileKind;
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  start: THREE.Vector3;
  target: THREE.Vector3;
  speed: number;
  age: number;
  life: number;
  dmg: number;
  radius: number;
  homing: number;
  cuttable: boolean;
  launched: boolean;
  landed: boolean;
  hitDone: boolean;
  /** Pillar and spear: seconds until it comes down. */
  eta: number;
  flight: number;
  alive: boolean;
}

interface Marker {
  group: THREE.Group;
  fill: THREE.MeshBasicMaterial;
  ring: THREE.MeshBasicMaterial;
}

interface Pose {
  armL: number;
  armR: number;
  lean: number;
}

/** Glowing fissures on black rock. */
function makeCrackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000000';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#ff7a1c';
  g.lineCap = 'round';
  let seed = 90210;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 16; i++) {
    let x = rnd() * 256;
    let y = rnd() * 256;
    g.lineWidth = 1.5 + rnd() * 2.5;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rnd() - 0.5) * 70;
      y += (rnd() - 0.5) * 70;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeRockMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x1b1714,
    roughness: 0.94,
    metalness: 0.06,
    flatShading: true,
    emissive: 0xff5a1e,
    emissiveIntensity: 0.55,
    emissiveMap: makeCrackTexture(),
  });
}

function makeMarker(): Marker {
  const group = new THREE.Group();
  const fill = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
  const fillGeo = new THREE.CircleGeometry(1, 48);
  fillGeo.rotateX(-Math.PI / 2);
  const ringGeo = new THREE.RingGeometry(0.94, 1, 64);
  ringGeo.rotateX(-Math.PI / 2);
  const fillMesh = new THREE.Mesh(fillGeo, fill);
  const ringMesh = new THREE.Mesh(ringGeo, ring);
  fillMesh.renderOrder = 6;
  ringMesh.renderOrder = 7;
  group.add(fillMesh, ringMesh);
  group.visible = false;
  return { group, fill, ring };
}

function distanceToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export class Hyperion {
  readonly root = new THREE.Group();

  active = false;
  hp: number = HYPERION_TUNING.health;
  maxHp: number = HYPERION_TUNING.health;
  difficulty: Difficulty = 'normal';

  /** Called on every impact he makes, for the game's own camera shake / flash. */
  onImpact?: (pos: THREE.Vector3, colour: string, scale: number) => void;
  /** Called with a short line the HUD can shout. */
  onCallout?: (text: string, colour: string) => void;
  onDefeated?: () => void;
  /** The session's damage rail; returns the damage that actually lands. */
  damageFilter?: (raw: number, hp: number, max: number) => number;
  /** Called every frame the Gaze holds the wizard: `factor` is the pace they are left with. */
  onSlow?: (factor: number, seconds: number) => void;

  private readonly fx = new THREE.Group();
  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly sunCore: THREE.Mesh;
  private readonly corona: THREE.Mesh;
  private readonly rays = new THREE.Group();
  private readonly sunLight: THREE.PointLight;

  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly foreL = new THREE.Group();
  private readonly foreR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly shinL = new THREE.Group();
  private readonly shinR = new THREE.Group();

  private readonly markers: Marker[] = [];
  private readonly aimLines: THREE.Mesh[] = [];
  private readonly arc: THREE.Mesh;
  private readonly arcMat: THREE.MeshBasicMaterial;
  private readonly shock: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly beam: THREE.Mesh;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly shrineColumn: THREE.Mesh;
  private readonly shrineMat: THREE.MeshBasicMaterial;
  private readonly novaShell: THREE.Mesh;
  private readonly novaMat: THREE.MeshBasicMaterial;
  private readonly charge: THREE.Mesh;
  private readonly chargeMat: THREE.MeshBasicMaterial;

  private readonly moteGeo = new THREE.IcosahedronGeometry(0.5, 1);
  private readonly orbGeo = new THREE.IcosahedronGeometry(0.95, 1);
  private readonly moteMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  private readonly vermilionMat = new THREE.MeshBasicMaterial({ color: 0xff3b2f });
  private readonly orbMat = new THREE.MeshBasicMaterial({ color: 0xffb42a });
  private readonly spearMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly spearGeo: THREE.CylinderGeometry;

  private projectiles: Projectile[] = [];
  private heldPillar: Projectile | null = null;
  private heldSpear: Projectile | null = null;

  private say = PHASE_LINES[0];
  private phase = 0;
  private state: Phase = 'walk';
  private attack: AttackId = 'shot';
  private lastAttack: AttackId | null = null;
  private phaseT = 0;
  private phaseDur = 0;
  private rest = 2;
  private walkT = 0;
  private fired = 0;
  private beats = 0;
  private struck = false;
  private hitDone = false;
  private ringR = 0;
  private his = 1;
  private yours = 1;

  private readonly aim = new THREE.Vector3();
  private readonly dir = new THREE.Vector3(0, 0, 1);
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly pose: Pose = { armL: 0.1, armR: 0.1, lean: 0 };
  private readonly poseTarget: Pose = { armL: 0.1, armR: 0.1, lean: 0 };

  constructor(scene: THREE.Scene) {
    this.rockMat = makeRockMaterial();
    this.pillarGeo = new THREE.CylinderGeometry(0.95, 1.3, 7, 7);
    this.spearGeo = new THREE.CylinderGeometry(0.12, 0.45, 9, 8);
    this.spearGeo.rotateX(Math.PI / 2);

    this.buildBody();

    const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
    this.sunCore = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 2), sunMat);
    this.corona = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.95, 2),
      new THREE.MeshBasicMaterial({
        color: 0xff9a2e,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sunLight = new THREE.PointLight(0xffb347, 140, 48, 2);
    this.head.add(this.sunCore, this.corona, this.rays, this.sunLight);
    const rayGeo = new THREE.ConeGeometry(0.34, 2.4, 5);
    const rayMat = new THREE.MeshBasicMaterial({ color: 0xffc24a });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, rayMat);
      ray.position.set(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 0);
      ray.rotation.z = a - Math.PI / 2;
      this.rays.add(ray);
    }

    for (let i = 0; i < 2; i++) {
      const m = makeMarker();
      this.markers.push(m);
      this.fx.add(m.group);
    }

    const lineGeo = new THREE.PlaneGeometry(1, 1);
    lineGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const line = new THREE.Mesh(
        lineGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.5,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide,
        }),
      );
      line.renderOrder = 6;
      line.visible = false;
      this.aimLines.push(line);
      this.fx.add(line);
    }

    const arcGeo = new THREE.RingGeometry(0.2, 1, 48, 1, -GREAT_ARC / 2, GREAT_ARC);
    arcGeo.rotateX(-Math.PI / 2);
    this.arcMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.arc = new THREE.Mesh(arcGeo, this.arcMat);
    this.arc.renderOrder = 6;
    this.arc.visible = false;
    this.fx.add(this.arc);

    const shockGeo = new THREE.RingGeometry(0.9, 1, 64);
    shockGeo.rotateX(-Math.PI / 2);
    this.shockMat = new THREE.MeshBasicMaterial({
      color: 0xffb42a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
    this.shock = new THREE.Mesh(shockGeo, this.shockMat);
    this.shock.renderOrder = 7;
    this.shock.visible = false;
    this.fx.add(this.shock);

    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
    beamGeo.rotateX(Math.PI / 2);
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(beamGeo, this.beamMat);
    this.beam.visible = false;
    this.fx.add(this.beam);

    const columnGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
    this.shrineMat = new THREE.MeshBasicMaterial({
      color: 0xff3b2f,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.shrineColumn = new THREE.Mesh(columnGeo, this.shrineMat);
    this.shrineColumn.visible = false;
    this.fx.add(this.shrineColumn);

    this.novaMat = new THREE.MeshBasicMaterial({
      color: 0xffc24a,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.novaShell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.novaMat);
    this.novaShell.visible = false;
    this.fx.add(this.novaShell);

    this.chargeMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
    this.charge = new THREE.Mesh(this.moteGeo, this.chargeMat);
    this.charge.visible = false;
    this.fx.add(this.charge);

    scene.add(this.root, this.fx);
    this.root.visible = false;
    this.fx.visible = false;
  }

  /** The line the HUD shows under his name. */
  get phaseText(): string {
    return this.say;
  }

  setPreviewPose(heightAt: (x: number, z: number) => number): void {
    this.active = false;
    this.clearProjectiles();
    this.clearTelegraphs();
    this.fx.visible = false;
    this.root.position.set(0, heightAt(0, SPAWN_Z), SPAWN_Z);
    this.root.rotation.y = 0;
    this.root.visible = true;
    this.say = PHASE_LINES[0];
    this.setPose(0.1, 0.1, 0);
  }

  hide(): void {
    this.active = false;
    this.clearProjectiles();
    this.clearTelegraphs();
    this.root.visible = false;
    this.fx.visible = false;
  }

  spawnOrReset(heightAt: (x: number, z: number) => number, difficulty: Difficulty): void {
    const level = BOSS_DIFFICULTY[difficulty];
    this.difficulty = difficulty;
    this.his = level.his;
    this.yours = level.yours;
    this.maxHp = HYPERION_TUNING.health;
    this.hp = this.maxHp;

    this.clearProjectiles();
    this.clearTelegraphs();
    this.root.position.set(0, heightAt(0, SPAWN_Z), SPAWN_Z);
    this.root.rotation.y = 0;
    this.root.visible = true;
    this.fx.visible = true;
    this.active = true;

    this.phase = 0;
    this.state = 'walk';
    this.attack = 'shot';
    this.lastAttack = null;
    this.phaseT = 0;
    this.phaseDur = 0;
    this.rest = 2;
    this.walkT = 0;
    this.say = PHASE_LINES[0];
    this.setPose(0.1, 0.1, 0);
  }

  takeDamage(p: THREE.Vector3, dmg: number, vfx: VfxSystem): void {
    if (!this.active || this.hp <= 0 || dmg <= 0) return;
    const dx = p.x - this.root.position.x;
    const dz = p.z - this.root.position.z;
    const nearAxis = Math.hypot(dx, dz) <= HIT_REACH;
    if (!nearAxis && p.distanceTo(this.chestPoint(this.tmpA)) > HIT_REACH + 3) return;
    this.applyDamage(p, dmg, vfx);
  }

  /**
   * Cleave's answer: everything he has in the air near `p` is cut apart.
   * Each cut orb hurts him, and a volley of three or more breaks his wind-up.
   */
  tryCutOrbsNear(p: THREE.Vector3, radius: number, vfx: VfxSystem): number {
    if (!this.active) return 0;
    let cuts = 0;
    for (const pr of this.projectiles) {
      if (!pr.alive || !pr.cuttable || !pr.launched || pr.landed) continue;
      if (pr.pos.distanceTo(p) > radius + pr.radius) continue;
      this.kill(pr, vfx, '#fff1c9', 18);
      cuts++;
    }
    if (cuts === 0) return 0;
    this.onCallout?.(`斩落 ${cuts} 枚日火`, '#fff1c9');
    this.applyDamage(p, CUT_DAMAGE * cuts, vfx);
    if (cuts >= 3) this.stagger(1.1);
    return cuts;
  }

  update(
    worldDt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    shielded: boolean,
    terrain: CultivationTerrain,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onHurtPlayer: (dmg: number, knock: THREE.Vector3) => void,
  ): void {
    if (!this.active) return;
    const dt = Math.max(0, worldDt);

    const hpFrac = this.maxHp > 0 ? Math.max(0, this.hp / this.maxHp) : 0;
    /** He gets faster the less life he has. */
    const pace = 1 + (1 - hpFrac) * (MAX_PACE - 1);

    const phase = hpFrac > 2 / 3 ? 0 : hpFrac > 1 / 3 ? 1 : 2;
    if (phase > this.phase) {
      this.phase = phase;
      this.say = PHASE_LINES[phase];
      this.onCallout?.(phase === 1 ? '熔心渐炽 · 他更快了' : '日首将崩 · 他更快了', SUN_HOT);
      this.onImpact?.(this.chestPoint(this.tmpA), SUN_HOT, 2.4);
    }

    const toPlayer = this.tmpA.set(
      playerPos.x - this.root.position.x,
      0,
      playerPos.z - this.root.position.z,
    );
    const dist = toPlayer.length();

    if ((this.state === 'walk' || this.state === 'windup') && dist > 0.5) {
      const locked = this.state === 'windup' && this.phaseT > this.phaseDur - 0.3;
      if (!locked) {
        let turn = Math.atan2(toPlayer.x, toPlayer.z) - this.root.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        this.root.rotation.y += Math.sign(turn) * Math.min(Math.abs(turn), dt * 2.2 * pace);
      }
    }

    let walking = false;
    if (this.state === 'walk' && dist > STOP_DISTANCE) {
      const step = WALK_SPEED * pace * dt;
      const dx = toPlayer.x / dist;
      const dz = toPlayer.z / dist;
      const nx = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, this.root.position.x + dx * step));
      const nz = Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, this.root.position.z + dz * step));
      if (!terrain.isWaterAt(nx, nz)) {
        this.root.position.x = nx;
        this.root.position.z = nz;
        walking = true;
      } else if (!terrain.isWaterAt(nx, this.root.position.z)) {
        this.root.position.x = nx;
        walking = true;
      } else if (!terrain.isWaterAt(this.root.position.x, nz)) {
        this.root.position.z = nz;
        walking = true;
      }
    }
    this.root.position.y = terrain.heightAt(this.root.position.x, this.root.position.z);

    this.phaseT += dt;
    this.rest -= dt * pace;

    if (this.state === 'walk' && this.rest <= 0) {
      this.beginAttack(this.pickAttack(dist), playerPos, pace);
    } else if (this.state === 'windup' && this.phaseT >= this.phaseDur) {
      this.state = 'strike';
      this.phaseT = 0;
      this.phaseDur = ATTACKS[this.attack].strike / Math.min(pace, 1.3);
      this.fired = 0;
      this.beats = 0;
      this.struck = false;
      this.hitDone = false;
    } else if (this.state === 'strike' && this.phaseT >= this.phaseDur) {
      this.state = 'recover';
      this.phaseT = 0;
      this.phaseDur = ATTACKS[this.attack].recover;
      this.clearTelegraphs();
    } else if (this.state === 'recover' && this.phaseT >= this.phaseDur) {
      this.state = 'walk';
      this.phaseT = 0;
      this.rest = REST;
      this.say = PHASE_LINES[this.phase];
    } else if (this.state === 'stagger' && this.phaseT >= this.phaseDur) {
      this.state = 'walk';
      this.phaseT = 0;
      this.rest = 0.5;
      this.say = PHASE_LINES[this.phase];
    }

    if (this.state === 'windup' || this.state === 'strike') {
      this.runAttack(dt, playerPos, shielded, terrain, rigid, vfx, onHurtPlayer);
    }

    this.stepProjectiles(dt, playerPos, shielded, terrain, rigid, vfx, onHurtPlayer);
    this.animate(dt, elapsed, walking, hpFrac);
  }

  // ---------------------------------------------------------------- body

  private buildBody(): void {
    const rock = this.rockMat;
    const add = (parent: THREE.Object3D, mesh: THREE.Mesh): THREE.Mesh => {
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    this.hips.position.y = HIP_HEIGHT;
    this.root.add(this.hips);

    const pelvis = add(this.hips, new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 0), rock));
    pelvis.scale.set(1.25, 0.8, 0.95);

    const mkLeg = (leg: THREE.Group, shin: THREE.Group, side: number): void => {
      leg.position.set(side * 1.9, 0, 0);
      const thigh = add(leg, new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.3, 1.8), rock));
      thigh.position.y = -1.65;
      shin.position.y = -3.3;
      const calf = add(shin, new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.0, 1.6), rock));
      calf.position.y = -1.5;
      const foot = add(shin, new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.9, 3.2), rock));
      foot.position.set(0, -3.15, 0.6);
      leg.add(shin);
      this.hips.add(leg);
    };
    mkLeg(this.legL, this.shinL, -1);
    mkLeg(this.legR, this.shinR, 1);

    this.torso.position.y = 0.4;
    this.hips.add(this.torso);

    const chest = add(this.torso, new THREE.Mesh(new THREE.DodecahedronGeometry(3.3, 0), rock));
    chest.position.y = 3.3;
    chest.scale.set(1.18, 1.25, 0.88);
    const slab = add(this.torso, new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.6, 2.6), rock));
    slab.position.set(0, 4.4, 0.2);
    const neck = add(this.torso, new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 1.4, 6), rock));
    neck.position.y = 6.2;

    const mkArm = (arm: THREE.Group, fore: THREE.Group, side: number): void => {
      arm.position.set(side * 4.3, 4.8, 0);
      const pauldron = add(arm, new THREE.Mesh(new THREE.DodecahedronGeometry(1.95, 0), rock));
      pauldron.position.y = 0.3;
      const upper = add(arm, new THREE.Mesh(new THREE.BoxGeometry(1.5, 3.4, 1.5), rock));
      upper.position.y = -1.9;
      fore.position.y = -3.6;
      const lower = add(fore, new THREE.Mesh(new THREE.BoxGeometry(1.3, 3.2, 1.3), rock));
      lower.position.y = -1.7;
      const fist = add(fore, new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 0), rock));
      fist.position.y = -3.9;
      arm.add(fore);
      this.torso.add(arm);
    };
    mkArm(this.armL, this.foreL, -1);
    mkArm(this.armR, this.foreR, 1);

    this.head.position.y = 8.0;
    this.torso.add(this.head);
  }

  private animate(dt: number, elapsed: number, walking: boolean, hpFrac: number): void {
    if (walking) this.walkT += dt * 3.4;
    const swing = walking ? Math.sin(this.walkT) : 0;
    const ease = Math.min(1, dt * 9);
    this.pose.armL += (this.poseTarget.armL - this.pose.armL) * ease;
    this.pose.armR += (this.poseTarget.armR - this.pose.armR) * ease;
    this.pose.lean += (this.poseTarget.lean - this.pose.lean) * ease;

    this.legL.rotation.x = swing * 0.42;
    this.legR.rotation.x = -swing * 0.42;
    this.shinL.rotation.x = Math.max(0, -swing) * 0.5;
    this.shinR.rotation.x = Math.max(0, swing) * 0.5;
    this.armL.rotation.x = this.pose.armL - swing * 0.22;
    this.armR.rotation.x = this.pose.armR + swing * 0.22;
    this.foreL.rotation.x = -0.25 - Math.max(0, this.pose.armL) * 0.4;
    this.foreR.rotation.x = -0.25 - Math.max(0, this.pose.armR) * 0.4;
    this.torso.rotation.x = this.pose.lean;
    this.torso.position.y = 0.4 + Math.abs(swing) * 0.22;

    const nova = this.attack === 'sun' && (this.state === 'windup' || this.state === 'strike');
    const swell = nova && this.state === 'windup' ? 1 + 0.55 * Math.min(1, this.phaseT / Math.max(0.01, this.phaseDur)) : 1;
    const pulse = 1 + Math.sin(elapsed * 3.1) * 0.04;
    this.head.scale.setScalar(swell * pulse);
    this.rays.rotation.z = elapsed * 0.6;
    this.head.rotation.y = Math.sin(elapsed * 0.9) * 0.12;
    const coronaMat = this.corona.material as THREE.MeshBasicMaterial;
    coronaMat.opacity = 0.28 + (1 - hpFrac) * 0.3 + (nova ? 0.25 : 0);
    this.rockMat.emissiveIntensity = 0.5 + (1 - hpFrac) * 1.1;
  }

  private setPose(armL: number, armR: number, lean: number): void {
    this.poseTarget.armL = armL;
    this.poseTarget.armR = armR;
    this.poseTarget.lean = lean;
  }

  private chestPoint(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.root.position.x, this.root.position.y + CHEST_HEIGHT, this.root.position.z);
  }

  private headPoint(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.root.position.x, this.root.position.y + HEAD_HEIGHT, this.root.position.z);
  }

  /** A point in his own frame (`side` right, `forward` the way he faces) turned into the world. */
  private bodyPoint(out: THREE.Vector3, side: number, height: number, forward: number): THREE.Vector3 {
    const yaw = this.root.rotation.y;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    return out.set(
      this.root.position.x + side * c + forward * s,
      this.root.position.y + height,
      this.root.position.z - side * s + forward * c,
    );
  }

  // ------------------------------------------------------------- attacks

  private pickAttack(dist: number): AttackId {
    const pool = PHASE_ATTACKS[this.phase].filter((id) => {
      const def = ATTACKS[id];
      return dist >= def.near - 4 && dist <= def.far + 6;
    });
    const usable = pool.length > 0 ? pool : PHASE_ATTACKS[this.phase];
    const fresh = usable.filter((id) => id !== this.lastAttack);
    const list = fresh.length > 0 ? fresh : usable;
    return list[Math.floor(Math.random() * list.length)];
  }

  private beginAttack(id: AttackId, playerPos: THREE.Vector3, pace: number): void {
    const def = ATTACKS[id];
    this.attack = id;
    this.lastAttack = id;
    this.state = 'windup';
    this.phaseT = 0;
    this.phaseDur = def.windup / Math.min(pace, 1.45);
    this.fired = 0;
    this.beats = 0;
    this.struck = false;
    this.hitDone = false;
    this.ringR = 0;
    this.aim.copy(playerPos);
    this.say = `${def.zh} · ${def.en}`;

    const dx = playerPos.x - this.root.position.x;
    const dz = playerPos.z - this.root.position.z;
    const len = Math.hypot(dx, dz) || 1;
    this.dir.set(dx / len, 0, dz / len);

    switch (id) {
      case 'shot':
        this.setPose(0.1, -1.9, 0.05);
        break;
      case 'great':
        this.setPose(-0.5, -2.7, -0.16);
        break;
      case 'pillar':
        this.setPose(0.9, 0.2, 0.34);
        this.spawnPillar(playerPos);
        break;
      case 'vermilion':
        this.setPose(-2.4, -2.4, -0.1);
        break;
      case 'cleave':
        this.setPose(0.2, -2.8, -0.08);
        break;
      case 'shrine':
        this.setPose(0.2, -2.2, 0.1);
        break;
      case 'blast':
        this.setPose(-2.7, -2.7, -0.2);
        break;
      case 'sun':
        this.setPose(-2.9, -2.9, -0.26);
        this.onCallout?.('日首新星 · 快离开他身边', SUN_HOT);
        break;
      case 'gaze':
        this.setPose(0.2, 0.2, -0.2);
        break;
      case 'spear':
        this.setPose(0.1, -2.4, -0.05);
        this.spawnSpear();
        break;
    }
  }

  private runAttack(
    dt: number,
    playerPos: THREE.Vector3,
    shielded: boolean,
    terrain: CultivationTerrain,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onHurtPlayer: (dmg: number, knock: THREE.Vector3) => void,
  ): void {
    const k = this.phaseDur > 0 ? Math.min(1, this.phaseT / this.phaseDur) : 1;
    const windup = this.state === 'windup';
    const here = this.root.position;

    switch (this.attack) {
      case 'shot': {
        if (windup) {
          this.aim.lerp(playerPos, Math.min(1, dt * 8));
          this.aimLine(0, here.x, here.z, this.aim.x, this.aim.z, 0.7, SUN_HOT, 0.3 + 0.5 * k, terrain);
          this.charge.visible = true;
          this.chargeMat.color.set(0xffe9a8);
          this.charge.position.copy(this.bodyPoint(this.tmpB, 4.3, 12.6, 2.2));
          this.charge.scale.setScalar(0.5 + 1.2 * k);
          return;
        }
        this.charge.visible = false;
        const due = Math.min(SHOT_COUNT, Math.floor(this.phaseT / SHOT_GAP) + 1);
        while (this.fired < due) {
          this.fireMote(playerPos, vfx);
          this.fired++;
        }
        this.aimLine(0, here.x, here.z, this.aim.x, this.aim.z, 0.7, SUN_HOT, 0.35 * (1 - k), terrain);
        return;
      }

      case 'great': {
        if (windup) {
          this.arcMarker(here.x, here.z, GREAT_RADIUS, this.root.rotation.y, SUN_HOT, 0.25 + 0.55 * k, terrain);
          return;
        }
        if (this.struck) return;
        this.struck = true;
        this.setPose(-0.5, 0.7, 0.3);
        const front = this.bodyPoint(this.tmpB, 0, 0, GREAT_RADIUS * 0.62);
        front.y = terrain.heightAt(front.x, front.z) + 0.3;
        terrain.digCrater(front.x, front.z, 4.2, 1.2);
        rigid.blast(front, 10, 420, 0.6);
        vfx.burst(front, SUN_HOT, 40, 15);
        this.onImpact?.(front, SUN_HOT, 2.0);

        const dx = playerPos.x - here.x;
        const dz = playerPos.z - here.z;
        const d = Math.hypot(dx, dz);
        const yaw = this.root.rotation.y;
        const facing = Math.atan2(dx, dz);
        const off = Math.abs(Math.atan2(Math.sin(facing - yaw), Math.cos(facing - yaw)));
        const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
        if (d <= GREAT_RADIUS && off <= GREAT_ARC / 2 && lift < GREAT_LIFT) {
          const knock = new THREE.Vector3(dx / (d || 1), 0, dz / (d || 1)).multiplyScalar(16).setY(7);
          this.hurt(HYPERION_TUNING.great, knock, shielded, onHurtPlayer, playerPos);
        }
        return;
      }

      case 'pillar': {
        const pillar = this.heldPillar;
        if (windup) {
          this.aim.lerp(playerPos, Math.min(1, dt * 7));
          this.marker(0, this.aim.x, this.aim.z, PILLAR_RADIUS, SUN_HOT, 0.3 + 0.5 * k, terrain);
          if (pillar) {
            pillar.pos.copy(this.bodyPoint(this.tmpB, -4.3, 5.2, 2.6));
            pillar.mesh.position.copy(pillar.pos);
            pillar.mesh.scale.setScalar(0.35 + 0.65 * k);
          }
          return;
        }
        if (this.struck) return;
        this.struck = true;
        this.setPose(-1.2, 0.2, 0.1);
        if (!pillar) return;
        pillar.start.copy(pillar.pos);
        pillar.target.copy(this.aim);
        pillar.flight = PILLAR_FLIGHT;
        pillar.eta = PILLAR_FLIGHT;
        pillar.launched = true;
        pillar.cuttable = true;
        pillar.mesh.scale.setScalar(1);
        this.heldPillar = null;
        return;
      }

      case 'vermilion': {
        if (windup) {
          this.charge.visible = true;
          this.chargeMat.color.set(0xff3b2f);
          this.charge.position.copy(this.headPoint(this.tmpB));
          this.charge.scale.setScalar(1.2 + 2.4 * k);
          return;
        }
        this.charge.visible = false;
        const due = Math.min(VERMILION_COUNT, Math.floor(this.phaseT / VERMILION_GAP) + 1);
        while (this.fired < due) {
          this.releaseVermilion(vfx);
          this.fired++;
        }
        return;
      }

      case 'cleave': {
        if (windup) {
          if (k < 0.6) this.aim.lerp(playerPos, Math.min(1, dt * 6));
          const px = -this.dir.z;
          const pz = this.dir.x;
          this.aimLine(
            0,
            this.aim.x - px * CLEAVE_HALF,
            this.aim.z - pz * CLEAVE_HALF,
            this.aim.x + px * CLEAVE_HALF,
            this.aim.z + pz * CLEAVE_HALF,
            CLEAVE_WIDTH,
            SUN_HOT,
            0.25 + 0.6 * k,
            terrain,
          );
          return;
        }
        if (this.struck) return;
        this.struck = true;
        this.setPose(0.2, 0.9, 0.32);
        const px = -this.dir.z;
        const pz = this.dir.x;
        const ax = this.aim.x - px * CLEAVE_HALF;
        const az = this.aim.z - pz * CLEAVE_HALF;
        const bx = this.aim.x + px * CLEAVE_HALF;
        const bz = this.aim.z + pz * CLEAVE_HALF;
        terrain.digRavine(ax, az, bx, bz, CLEAVE_WIDTH, 2.4);
        const centre = new THREE.Vector3(this.aim.x, terrain.heightAt(this.aim.x, this.aim.z) + 1, this.aim.z);
        const normal = new THREE.Vector3(-pz, 0, px);
        rigid.cleavePlane(centre, normal, 40);
        vfx.flashCleavePlane(centre, normal);
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          vfx.burst(
            this.tmpB.set(ax + (bx - ax) * t, terrain.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) + 0.4, az + (bz - az) * t),
            SUN_HOT,
            8,
            10,
          );
        }
        this.onImpact?.(centre, SUN_HOT, 1.8);
        const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
        if (distanceToSegment(playerPos.x, playerPos.z, ax, az, bx, bz) < CLEAVE_WIDTH / 2 + 0.7 && lift < CLEAVE_LIFT) {
          const knock = new THREE.Vector3(px, 0, pz).multiplyScalar(9).setY(8);
          this.hurt(HYPERION_TUNING.cleave, knock, shielded, onHurtPlayer, playerPos);
        }
        return;
      }

      case 'shrine': {
        const centre = this.tmpB.set(this.aim.x, 0, this.aim.z);
        if (windup) {
          if (k < 0.6) this.aim.lerp(playerPos, Math.min(1, dt * 6));
          centre.set(this.aim.x, 0, this.aim.z);
          this.marker(0, this.aim.x, this.aim.z, SHRINE_RADIUS, VERMILION_HEX, 0.3 + 0.5 * k, terrain);
          this.shrineColumn.visible = true;
          this.shrineColumn.position.set(centre.x, terrain.heightAt(centre.x, centre.z) + 5, centre.z);
          this.shrineColumn.scale.set(SHRINE_RADIUS, 10, SHRINE_RADIUS);
          this.shrineMat.opacity = 0.12 + 0.2 * k;
          return;
        }
        this.shrineMat.opacity = 0.3 * (1 - k);
        const due = Math.min(SHRINE_CUTS, Math.floor((this.phaseT - 0.1) / SHRINE_GAP) + 1);
        while (this.beats < due) {
          this.beats++;
          const a = Math.random() * Math.PI * 2;
          const normal = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
          const cutAt = new THREE.Vector3(centre.x, terrain.heightAt(centre.x, centre.z) + 1, centre.z);
          rigid.cleavePlane(cutAt, normal, SHRINE_RADIUS + 4);
          vfx.flashCleavePlane(cutAt, normal);
          vfx.burst(cutAt, VERMILION_HEX, 22, 12);
          this.onImpact?.(cutAt, VERMILION_HEX, 1.2);
          const d = Math.hypot(playerPos.x - centre.x, playerPos.z - centre.z);
          const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
          if (d <= SHRINE_RADIUS && lift < SHRINE_LIFT) {
            const knock = new THREE.Vector3(playerPos.x - centre.x, 0, playerPos.z - centre.z)
              .normalize()
              .multiplyScalar(6)
              .setY(7);
            this.hurt(HYPERION_TUNING.shrine, knock, shielded, onHurtPlayer, playerPos);
          }
        }
        return;
      }

      case 'blast': {
        if (windup) {
          this.marker(0, here.x, here.z, BLAST_RADIUS, SUN_HOT, 0.25 + 0.6 * k, terrain);
          return;
        }
        if (!this.struck) {
          this.struck = true;
          this.ringR = 0;
          this.setPose(0.7, 0.7, 0.46);
          const ground = new THREE.Vector3(here.x, here.y + 0.4, here.z);
          terrain.digCrater(here.x, here.z, 6.5, 1.8);
          rigid.blast(ground, BLAST_RADIUS, 300, 0.6);
          vfx.burst(ground, SUN_HOT, 60, 20);
          this.onImpact?.(ground, SUN_HOT, 2.6);
        }
        this.ringR = Math.min(BLAST_RADIUS, this.ringR + BLAST_SPEED * dt);
        this.shock.visible = true;
        this.shock.position.set(here.x, here.y + 0.5, here.z);
        this.shock.scale.set(this.ringR, 1, this.ringR);
        this.shockMat.opacity = 0.9 * (1 - 0.6 * k);
        this.marker(0, here.x, here.z, BLAST_RADIUS, SUN_HOT, 0.3 * (1 - k), terrain);
        if (!this.hitDone) {
          const d = Math.hypot(playerPos.x - here.x, playerPos.z - here.z);
          if (d <= this.ringR + 0.8 && d >= this.ringR - 3.2) {
            this.hitDone = true;
            const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
            if (lift < BLAST_LIFT) {
              const raw = d <= BLAST_CORE ? HYPERION_TUNING.blast[0] : HYPERION_TUNING.blast[1];
              const knock = new THREE.Vector3(playerPos.x - here.x, 0, playerPos.z - here.z)
                .normalize()
                .multiplyScalar(18)
                .setY(9);
              this.hurt(raw, knock, shielded, onHurtPlayer, playerPos);
            }
          }
        }
        return;
      }

      case 'sun': {
        if (windup) {
          this.marker(0, here.x, here.z, NOVA_RADIUS, '#ff7a1c', 0.22 + 0.6 * k, terrain);
          return;
        }
        const headPos = this.headPoint(new THREE.Vector3());
        if (!this.struck) {
          this.struck = true;
          this.novaShell.visible = true;
          this.novaShell.position.copy(headPos);
          this.setPose(0.3, 0.3, 0.1);
          const d = Math.hypot(playerPos.x - here.x, playerPos.z - here.z);
          const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
          if (d <= NOVA_RADIUS && lift < NOVA_LIFT) {
            const knock = new THREE.Vector3(playerPos.x - here.x, 0, playerPos.z - here.z)
              .normalize()
              .multiplyScalar(20)
              .setY(10);
            this.hurt(HYPERION_TUNING.sun[0], knock, shielded, onHurtPlayer, playerPos);
          }
          rigid.blast(headPos, NOVA_RADIUS, HYPERION_TUNING.sun[2], 0.7);
          terrain.ignite(here.x, here.z, 9, true);
          vfx.burst(headPos, SUN_CORE, 90, 26, 0.6);
          this.onImpact?.(headPos, SUN_CORE, 3.2);
          for (let i = 0; i < HYPERION_TUNING.sun[1]; i++) {
            const a = (i / HYPERION_TUNING.sun[1]) * Math.PI * 2;
            const vel = new THREE.Vector3(Math.cos(a), 0.35, Math.sin(a)).normalize().multiplyScalar(ORB_SPEED);
            this.addProjectile('sunOrb', headPos, vel, {
              speed: ORB_SPEED,
              life: 6,
              dmg: HYPERION_TUNING.shot,
              radius: 0.9,
              homing: ORB_TURN,
              cuttable: true,
            });
          }
        }
        const r = 2 + (NOVA_RADIUS - 2) * k;
        this.novaShell.scale.setScalar(r);
        this.novaMat.opacity = 0.5 * (1 - k);
        this.marker(0, here.x, here.z, NOVA_RADIUS, '#ff7a1c', 0.5 * (1 - k), terrain);
        return;
      }

      case 'gaze': {
        const headPos = this.headPoint(this.tmpA);
        if (windup) {
          this.aim.lerp(playerPos, Math.min(1, dt * 6));
          this.setBeam(headPos, this.aim, 0.14, 0.3 + 0.4 * k, terrain);
          return;
        }
        const to = this.tmpB.copy(playerPos).sub(this.aim);
        to.y = 0;
        const gap = to.length();
        if (gap > 1e-3) this.aim.addScaledVector(to, Math.min(1, (GAZE_TRACK * dt) / gap));
        this.setBeam(headPos, this.aim, 0.6, 0.85, terrain);

        const held = gap < GAZE_HOLD && headPos.distanceTo(playerPos) <= HYPERION_TUNING.gaze[1];
        if (held) {
          this.onSlow?.(HYPERION_TUNING.gazeSlows, 0.25);
          rigid.crushRegion(playerPos, 3.5, 40, dt);
          if (Math.random() < dt * 14) vfx.burst(playerPos, SUN_HOT, 3, 5);
        }
        const due = Math.floor(this.phaseT / GAZE_BEAT) + 1;
        while (this.beats < due) {
          this.beats++;
          if (!held) continue;
          terrain.digCrater(playerPos.x, playerPos.z, 1.5, 0.45);
          this.hurt(HYPERION_TUNING.gaze[0], new THREE.Vector3(0, -6, 0), shielded, onHurtPlayer, playerPos);
        }
        return;
      }

      case 'spear': {
        const spear = this.heldSpear;
        if (windup) {
          this.aim.lerp(playerPos, Math.min(1, dt * 6));
          const lx = this.aim.x + this.dir.x * 6;
          const lz = this.aim.z + this.dir.z * 6;
          this.aimLine(0, here.x, here.z, lx, lz, 1.2, SUN_CORE, 0.25 + 0.5 * k, terrain);
          this.marker(0, lx, lz, HYPERION_TUNING.spearIn[0], SUN_CORE, 0.3 + 0.5 * k, terrain);
          if (spear) {
            spear.pos.copy(this.bodyPoint(this.tmpB, 4.3, 13.2, 1.2));
            spear.mesh.position.copy(spear.pos);
            spear.mesh.scale.setScalar(0.4 + 0.6 * k);
          }
          return;
        }
        if (this.struck) return;
        this.struck = true;
        this.setPose(0.1, 0.5, 0.2);
        if (!spear) return;
        const land = new THREE.Vector3(
          this.aim.x + this.dir.x * 6,
          terrain.heightAt(this.aim.x + this.dir.x * 6, this.aim.z + this.dir.z * 6) + 0.6,
          this.aim.z + this.dir.z * 6,
        );
        const vel = land.clone().sub(spear.pos);
        const dist = vel.length();
        spear.vel.copy(vel).multiplyScalar(HYPERION_TUNING.spear[1] / (dist || 1));
        spear.speed = HYPERION_TUNING.spear[1];
        spear.life = dist / HYPERION_TUNING.spear[1];
        spear.target.copy(land);
        spear.launched = true;
        spear.cuttable = true;
        spear.mesh.scale.setScalar(1);
        this.heldSpear = null;
        return;
      }
    }
  }

  private fireMote(playerPos: THREE.Vector3, vfx: VfxSystem): void {
    const from = this.bodyPoint(new THREE.Vector3(), 4.3, 12.6, 2.2);
    const to = playerPos.clone();
    to.y += 0.9;
    to.x += (Math.random() - 0.5) * 2.4;
    to.z += (Math.random() - 0.5) * 2.4;
    const vel = to.sub(from).normalize().multiplyScalar(SHOT_SPEED);
    this.addProjectile('mote', from, vel, {
      speed: SHOT_SPEED,
      life: 3,
      dmg: HYPERION_TUNING.shot,
      radius: 0.6,
      homing: 0.6,
      cuttable: true,
    });
    vfx.burst(from, SUN_HOT, 6, 5);
  }

  private releaseVermilion(vfx: VfxSystem): void {
    const a = Math.random() * Math.PI * 2;
    const from = this.headPoint(new THREE.Vector3());
    from.x += Math.cos(a) * 3.2;
    from.z += Math.sin(a) * 3.2;
    from.y += 1.4;
    const vel = new THREE.Vector3(Math.cos(a), 0.5, Math.sin(a)).normalize().multiplyScalar(VERMILION_SPEED);
    this.addProjectile('vermilion', from, vel, {
      speed: VERMILION_SPEED,
      life: 7,
      dmg: HYPERION_TUNING.vermilion,
      radius: 0.55,
      homing: VERMILION_TURN,
      cuttable: true,
    });
    vfx.burst(from, VERMILION_HEX, 5, 4);
  }

  private spawnPillar(playerPos: THREE.Vector3): void {
    const pos = this.bodyPoint(new THREE.Vector3(), -4.3, 5.2, 2.6);
    const p = this.addProjectile('pillar', pos, new THREE.Vector3(), {
      speed: 0,
      life: 12,
      dmg: HYPERION_TUNING.pillar,
      radius: 1.4,
      homing: 0,
      cuttable: false,
    });
    p.target.copy(playerPos);
    p.mesh.scale.setScalar(0.35);
    this.heldPillar = p;
  }

  private spawnSpear(): void {
    const pos = this.bodyPoint(new THREE.Vector3(), 4.3, 13.2, 1.2);
    const p = this.addProjectile('spear', pos, new THREE.Vector3(), {
      speed: 0,
      life: 0,
      dmg: HYPERION_TUNING.spear[0],
      radius: 1.6,
      homing: 0,
      cuttable: false,
    });
    p.mesh.scale.setScalar(0.4);
    this.heldSpear = p;
  }

  private addProjectile(
    kind: ProjectileKind,
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    opts: { speed: number; life: number; dmg: number; radius: number; homing: number; cuttable: boolean },
  ): Projectile {
    let mesh: THREE.Mesh;
    switch (kind) {
      case 'mote':
        mesh = new THREE.Mesh(this.moteGeo, this.moteMat);
        break;
      case 'vermilion':
        mesh = new THREE.Mesh(this.moteGeo, this.vermilionMat);
        break;
      case 'sunOrb':
        mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
        break;
      case 'pillar':
        mesh = new THREE.Mesh(this.pillarGeo, this.rockMat);
        mesh.castShadow = true;
        break;
      case 'spear':
        mesh = new THREE.Mesh(this.spearGeo, this.spearMat);
        break;
    }
    mesh.position.copy(pos);
    this.fx.add(mesh);
    const p: Projectile = {
      kind,
      mesh,
      pos: pos.clone(),
      vel: vel.clone(),
      start: pos.clone(),
      target: pos.clone(),
      speed: opts.speed,
      age: 0,
      life: opts.life,
      dmg: opts.dmg,
      radius: opts.radius,
      homing: opts.homing,
      cuttable: opts.cuttable,
      launched: opts.speed > 0,
      landed: false,
      hitDone: false,
      eta: 0,
      flight: 0,
      alive: true,
    };
    this.projectiles.push(p);
    return p;
  }

  private kill(p: Projectile, vfx: VfxSystem, colour: string, count = 12): void {
    if (!p.alive) return;
    p.alive = false;
    this.fx.remove(p.mesh);
    vfx.burst(p.pos, colour, count, 8);
  }

  private stepProjectiles(
    dt: number,
    playerPos: THREE.Vector3,
    shielded: boolean,
    terrain: CultivationTerrain,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onHurtPlayer: (dmg: number, knock: THREE.Vector3) => void,
  ): void {
    for (const p of this.projectiles) {
      if (!p.alive) continue;

      if (p.kind === 'pillar') {
        this.stepPillar(p, dt, playerPos, shielded, terrain, rigid, vfx, onHurtPlayer);
        continue;
      }
      if (!p.launched) continue;
      p.age += dt;

      if (p.homing > 0) {
        const want = this.tmpA.copy(playerPos).sub(p.pos);
        want.y += 0.9;
        if (want.lengthSq() > 0.01) {
          want.normalize();
          const cur = this.tmpB.copy(p.vel).normalize();
          const ang = cur.angleTo(want);
          if (ang > 1e-4) {
            cur.lerp(want, Math.min(1, (p.homing * dt) / ang)).normalize();
            p.vel.copy(cur).multiplyScalar(p.speed);
          }
        }
      }

      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      if (p.kind === 'spear') {
        p.mesh.lookAt(this.tmpA.copy(p.pos).add(p.vel));
        if (!p.hitDone && p.pos.distanceTo(playerPos) < p.radius + PLAYER_RADIUS) {
          p.hitDone = true;
          const knock = p.vel.clone().normalize().multiplyScalar(8).setY(4);
          this.hurt(p.dmg, knock, shielded, onHurtPlayer, playerPos);
        }
        if (p.age >= p.life) {
          p.landed = true;
          const land = p.target;
          terrain.digCrater(land.x, land.z, 3.5, 1.0);
          rigid.blast(land, 7, 320, 0.55);
          vfx.burst(land, SUN_CORE, 36, 14);
          this.onImpact?.(land, SUN_CORE, 1.5);
          const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
          if (playerPos.distanceTo(land) < HYPERION_TUNING.spearIn[0] + PLAYER_RADIUS && lift < 3) {
            const knock = new THREE.Vector3(playerPos.x - land.x, 0, playerPos.z - land.z)
              .normalize()
              .multiplyScalar(10)
              .setY(7);
            this.hurt(HYPERION_TUNING.spearIn[1], knock, shielded, onHurtPlayer, playerPos);
          }
          this.kill(p, vfx, SUN_CORE, 0);
        }
        continue;
      }

      p.mesh.rotation.y += dt * 6;
      if (!p.hitDone && p.pos.distanceTo(playerPos) < p.radius + PLAYER_RADIUS) {
        p.hitDone = true;
        const knock = p.vel.clone().normalize().multiplyScalar(6).setY(3);
        this.hurt(p.dmg, knock, shielded, onHurtPlayer, playerPos);
        this.kill(p, vfx, p.kind === 'vermilion' ? VERMILION_HEX : SUN_HOT);
        continue;
      }
      if (p.age >= p.life || p.pos.y <= terrain.heightAt(p.pos.x, p.pos.z) + 0.25) {
        this.kill(p, vfx, p.kind === 'vermilion' ? VERMILION_HEX : SUN_HOT, 6);
      }
    }
    const flying = this.projectiles.some((p) => p.kind === 'pillar' && p.alive && p.launched && !p.landed);
    if (!flying) this.markers[1].group.visible = false;
    if (this.projectiles.some((p) => !p.alive)) this.projectiles = this.projectiles.filter((p) => p.alive);
  }

  private stepPillar(
    p: Projectile,
    dt: number,
    playerPos: THREE.Vector3,
    shielded: boolean,
    terrain: CultivationTerrain,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onHurtPlayer: (dmg: number, knock: THREE.Vector3) => void,
  ): void {
    if (!p.launched) return;
    p.age += dt;
    if (!p.landed) {
      p.eta -= dt;
      if (p.eta > p.flight * 0.45) p.target.lerp(playerPos, Math.min(1, dt * 2.2));
      const t = 1 - Math.max(0, p.eta) / p.flight;
      const ground = terrain.heightAt(p.target.x, p.target.z);
      p.pos.set(
        p.start.x + (p.target.x - p.start.x) * t,
        p.start.y + (ground - p.start.y) * t + 9 * 4 * t * (1 - t),
        p.start.z + (p.target.z - p.start.z) * t,
      );
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.z += dt * 3;
      this.marker(1, p.target.x, p.target.z, PILLAR_RADIUS, SUN_HOT, 0.55 + 0.4 * t, terrain);
      if (p.eta > 0) return;

      p.landed = true;
      p.pos.set(p.target.x, ground + 3.5, p.target.z);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.set(0, p.mesh.rotation.y, 0);
      terrain.digCrater(p.target.x, p.target.z, 3.4, 0.9);
      rigid.blast(p.pos, 7, 300, 0.5);
      vfx.burst(p.pos, SUN_HOT, 30, 12);
      this.onImpact?.(p.pos, SUN_HOT, 1.4);
      const lift = playerPos.y - terrain.heightAt(playerPos.x, playerPos.z);
      if (Math.hypot(playerPos.x - p.target.x, playerPos.z - p.target.z) < PILLAR_RADIUS && lift < PILLAR_LIFT) {
        const knock = new THREE.Vector3(playerPos.x - p.target.x, 0, playerPos.z - p.target.z)
          .normalize()
          .multiplyScalar(9)
          .setY(7);
        this.hurt(p.dmg, knock, shielded, onHurtPlayer, playerPos);
      }
      return;
    }
    if (p.age > 5) {
      p.pos.y -= dt * 2.5;
      p.mesh.position.copy(p.pos);
      if (p.age > 8) this.kill(p, vfx, SUN_HOT, 0);
    }
  }

  // ------------------------------------------------------------- helpers

  private hurt(
    raw: number,
    knock: THREE.Vector3,
    shielded: boolean,
    onHurtPlayer: (dmg: number, knock: THREE.Vector3) => void,
    pos: THREE.Vector3,
  ): void {
    let dmg = raw * this.his;
    if (shielded) {
      dmg *= SHIELD_FACTOR;
      this.onCallout?.('护体 · 挡下大半', WARD_HEX);
    }
    this.onImpact?.(pos, shielded ? WARD_HEX : SUN_HOT, shielded ? 0.8 : 1.1);
    onHurtPlayer(dmg, knock);
  }

  private applyDamage(p: THREE.Vector3, raw: number, vfx: VfxSystem): void {
    let dmg = raw * this.yours;
    const inNova = this.attack === 'sun' && (this.state === 'windup' || this.state === 'strike');
    if (inNova) dmg *= HYPERION_TUNING.inNova;
    if (this.damageFilter) dmg = this.damageFilter(dmg, this.hp, this.maxHp);
    if (dmg <= 0) return;

    this.hp = Math.max(0, this.hp - dmg);
    vfx.burst(p, SUN_HOT, 14, 8);
    this.onImpact?.(p, SUN_CORE, dmg >= 60 ? 1.6 : 0.9);

    if (this.hp > 0) return;
    this.active = false;
    this.say = '蚀日行者 · 崩解';
    this.clearProjectiles();
    this.clearTelegraphs();
    const chest = this.chestPoint(new THREE.Vector3());
    vfx.burst(chest, SUN_CORE, 120, 24, 0.6);
    this.onImpact?.(chest, SUN_CORE, 3.4);
    this.onCallout?.('斩灭 Hyperion · 蚀日行者', '#34f5a5');
    this.root.visible = false;
    this.fx.visible = false;
    this.onDefeated?.();
  }

  private stagger(seconds: number): void {
    if (this.state !== 'windup' && this.state !== 'walk') return;
    this.clearTelegraphs();
    if (this.heldPillar) {
      this.heldPillar.alive = false;
      this.fx.remove(this.heldPillar.mesh);
      this.heldPillar = null;
    }
    if (this.heldSpear) {
      this.heldSpear.alive = false;
      this.fx.remove(this.heldSpear.mesh);
      this.heldSpear = null;
    }
    this.state = 'stagger';
    this.phaseT = 0;
    this.phaseDur = seconds;
    this.say = '破绽 · 蓄势被打断';
    this.setPose(0.5, 0.5, 0.3);
    this.onCallout?.('破绽！蓄势被打断', '#fff1c9');
  }

  private marker(
    i: number,
    x: number,
    z: number,
    radius: number,
    colour: string,
    alpha: number,
    terrain: CultivationTerrain,
  ): void {
    const m = this.markers[i];
    if (alpha <= 0.01) {
      m.group.visible = false;
      return;
    }
    m.group.visible = true;
    m.group.position.set(x, terrain.heightAt(x, z) + 0.35, z);
    m.group.scale.set(radius, 1, radius);
    m.fill.color.set(colour);
    m.fill.opacity = alpha * 0.22;
    m.ring.color.set(colour);
    m.ring.opacity = alpha;
  }

  private aimLine(
    i: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    width: number,
    colour: string,
    alpha: number,
    terrain: CultivationTerrain,
  ): void {
    const line = this.aimLines[i];
    const len = Math.hypot(bx - ax, bz - az);
    const mat = line.material as THREE.MeshBasicMaterial;
    if (alpha <= 0.01 || len < 0.05) {
      line.visible = false;
      return;
    }
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    line.visible = true;
    line.position.set(
      mx,
      Math.max(terrain.heightAt(ax, az), terrain.heightAt(bx, bz), terrain.heightAt(mx, mz)) + 0.4,
      mz,
    );
    line.rotation.y = Math.atan2(bx - ax, bz - az);
    line.scale.set(width, 1, len);
    mat.color.set(colour);
    mat.opacity = alpha;
  }

  private arcMarker(
    x: number,
    z: number,
    radius: number,
    yaw: number,
    colour: string,
    alpha: number,
    terrain: CultivationTerrain,
  ): void {
    if (alpha <= 0.01) {
      this.arc.visible = false;
      return;
    }
    this.arc.visible = true;
    this.arc.position.set(x, terrain.heightAt(x, z) + 0.4, z);
    this.arc.rotation.y = yaw - Math.PI / 2;
    this.arc.scale.set(radius, 1, radius);
    this.arcMat.color.set(colour);
    this.arcMat.opacity = alpha;
  }

  private setBeam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    radius: number,
    alpha: number,
    terrain: CultivationTerrain,
  ): void {
    const end = this.tmpB.set(to.x, terrain.heightAt(to.x, to.z) + 0.2, to.z);
    const len = from.distanceTo(end);
    if (len < 0.5) {
      this.beam.visible = false;
      return;
    }
    this.beam.visible = true;
    this.beam.position.copy(from).add(end).multiplyScalar(0.5);
    this.beam.lookAt(end);
    this.beam.scale.set(radius, radius, len);
    this.beamMat.opacity = alpha;
  }

  private clearTelegraphs(): void {
    for (const m of this.markers) m.group.visible = false;
    for (const line of this.aimLines) line.visible = false;
    this.arc.visible = false;
    this.shock.visible = false;
    this.beam.visible = false;
    this.shrineColumn.visible = false;
    this.novaShell.visible = false;
    this.charge.visible = false;
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      if (p.alive) this.fx.remove(p.mesh);
      p.alive = false;
    }
    this.projectiles = [];
    this.heldPillar = null;
    this.heldSpear = null;
  }
}
