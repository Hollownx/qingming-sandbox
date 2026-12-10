import * as THREE from 'three';
import type { FrameInput } from '../input/controller';
import type { CultivationTerrain } from '../world/terrain';
import type { RigidWorld } from '../physics/rigid';
import type { VfxSystem } from '../vfx/particles';
import type { SoundSynth } from '../audio/synth';

/**
 * 斗法 · Duel — one wizard against one, best of three rounds, in the meadow.
 *
 * The wizard fights with a fixed kit rather than the sandbox bar:
 *
 * | ability   | input                          | what it does                                        |
 * | --------- | ------------------------------ | --------------------------------------------------- |
 * | Lightning | tap cast                       | strikes at once, breaks whatever the rival gathers   |
 * | Fire      | hold cast, let go              | grows while held, thrown on release, bursts on landing |
 * | Ward      | secondary button               | stops what is thrown at you; last-instant = it goes back |
 * | Wall      | `KeyF`                         | stone raised from the ground: cover, or a step up    |
 * | Explosion | `KeyQ`                         | set on the ground, gathers, then goes off            |
 * | Frost     | hold `KeyE`                    | poured: bites and slows whoever stands in it         |
 * | Dash      | `Shift` (with jump held = up)  | along the ground, or straight up                     |
 *
 * The duel owns the wizard's movement as well as the round logic: it writes
 * `playerPos`, reads `playerHp`, damages the wizard through `hurtPlayer` and
 * resets the wizard's life through `setPlayerHp` at the start of each round.
 * `youYaw` carries the yaw (in the game's convention, forward = `(-sin, -cos)`)
 * the wizard should face when a round starts; the game may copy it into its rig.
 *
 * The numbers are the shipped defaults (`Vx` in the bundle); the six rule sets
 * (`Hx`) override parts of them and the set in force is remembered under
 * `qingming.duel.rules`.
 */

/* ───────────────────────────── rules ───────────────────────────── */

export interface DuelRules {
  health: number;
  /** Rounds in a match; best of three, so the first to `ceil(rounds / 2)` wins. */
  rounds: number;
  body: { r: number; low: number; high: number };
  fire: {
    /** A tap shorter than this is a lightning strike (when lightning is on) and costs no charge. */
    free: number;
    /** Seconds of holding past `free` for a full ball. */
    full: number;
    /** Throw speed: uncharged, fully charged. */
    speed: [number, number];
    /** Burst radius: uncharged, fully charged. */
    wide: [number, number];
    /** Burst damage: uncharged, fully charged. */
    damage: [number, number];
    /** Damage left at the rim of the burst. */
    edge: number;
    /** Damage multiplier on whoever threw it. */
    self: number;
    /** Cooldown between throws. */
    every: number;
    /** Cooldown put on the fire button when a ball is broken mid-gather. */
    broken: number;
    r: number;
    /** Gravity on the thrown ball. */
    fall: number;
    /** Seconds before a ball fizzles out. */
    lasts: number;
    /** Seconds of over-holding before a ball starts to fade (rule set `fade`). */
    peak: number;
    /** Seconds over which an over-held ball fades to nothing. */
    fade: number;
  };
  spark: { on: boolean; damage: number; every: number; reach: number; r: number };
  blast: {
    gather: number;
    radius: number;
    damage: number;
    edge: number;
    self: number;
    every: number;
    /** Cooldown put on the blast when it is broken while gathering. */
    broken: number;
    /** Cooldown when it is dropped (dashing away). */
    dropped: number;
    reach: number;
    /** Walking pace while it gathers. */
    slow: number;
    /** Knock-back at the centre. */
    throw: number;
    /** How much height counts against the blast radius. */
    tall: number;
    /** Whether fire may be charged while the blast gathers. */
    free: boolean;
  };
  dash: { far: number; up: number; takes: number; every: number; charges: number; hop: number; carry: number };
  move: { jump: number; airJump: number; airJumps: number; gravity: number; fall: number; early: number };
  frost: {
    reach: number;
    wide: number;
    /** Longest pour. */
    lasts: number;
    /** Cooldown for a full pour; a short pour costs proportionally less. */
    every: number;
    /** Damage per second. */
    damage: number;
    /** Pace multiplier while chilled. */
    slow: number;
    /** Seconds the chill lasts. */
    chill: number;
    /** How fast the poured patch follows the staff. */
    sweep: number;
    /** Pace multiplier while pouring. */
    pouring: number;
    /** How far off the ground a wizard can be and still be bitten. */
    high: number;
  };
  ward: { lasts: number; sharp: number; every: number; slow: number };
  wall: {
    reach: number;
    near: number;
    wide: number;
    tall: number;
    thick: number;
    rise: number;
    lasts: number;
    every: number;
    hp: number;
    /** Damage a lightning strike does to it. */
    spark: number;
  };
  arena: { r: number; shown: boolean };
}

/** One rule set: the shipped defaults with these fields laid over them. */
export interface DuelRuleSet {
  /** Canonical English name. */
  name: string;
  /** 中文名. */
  zh: string;
  arena?: Partial<DuelRules['arena']>;
  spark?: Partial<DuelRules['spark']>;
  fire?: Partial<DuelRules['fire']>;
  blast?: Partial<DuelRules['blast']>;
}

export const DUEL_RULES: DuelRules = {
  health: 100,
  rounds: 3,
  body: { r: 0.42, low: 0.25, high: 1.6 },
  fire: {
    free: 0.25, full: 1.1, speed: [36, 24], wide: [1.6, 3.8], damage: [16, 36],
    edge: 0.4, self: 0.5, every: 0.8, broken: 0.4, r: 0.2, fall: 3.2, lasts: 4,
    peak: 0, fade: 0,
  },
  spark: { on: false, damage: 8, every: 1.1, reach: 45, r: 0.1 },
  blast: {
    gather: 1.25, radius: 4.6, damage: 46, edge: 18, self: 0.5, every: 6, broken: 2.5,
    dropped: 1, reach: 30, slow: 0.45, throw: 9, tall: 1.4, free: false,
  },
  dash: { far: 7.5, up: 5.4, takes: 0.5, every: 1.8, charges: 1, hop: 0.32, carry: 6 },
  move: { jump: 6.4, airJump: 6, airJumps: 1, gravity: 17, fall: 24, early: 0.12 },
  frost: {
    reach: 13, wide: 2.6, lasts: 2.2, every: 5, damage: 9, slow: 0.5, chill: 1.5,
    sweep: 9, pouring: 0.7, high: 1.2,
  },
  ward: { lasts: 0.75, sharp: 0.22, every: 1.3, slow: 0.35 },
  wall: {
    reach: 5, near: 2.4, wide: 4.4, tall: 2.35, thick: 0.8, rise: 0.16, lasts: 7,
    every: 10, hp: 60, spark: 8,
  },
  arena: { r: 26, shown: false },
};

export const DUEL_RULE_SETS = {
  now: { name: 'As now', zh: '原样' },
  duel: { name: 'Ring + lightning', zh: '小圈 + 落雷', arena: { r: 15, shown: true }, spark: { on: true } },
  ring: { name: 'Small ring', zh: '小圈', arena: { r: 15, shown: true } },
  fade: { name: 'Fading fire', zh: '火势渐熄', fire: { peak: 0.45, fade: 0.8 } },
  spark: { name: 'Lightning', zh: '落雷', spark: { on: true } },
  blast: {
    name: 'Big blast', zh: '巨爆',
    blast: { gather: 1, radius: 5.5, slow: 1, free: true },
  },
} satisfies Record<string, DuelRuleSet>;

export type DuelRuleSetKey = keyof typeof DUEL_RULE_SETS;

const RULES_KEY = 'qingming.duel.rules';

function loadRuleSet(): DuelRuleSetKey {
  try {
    const raw = localStorage.getItem(RULES_KEY);
    if (raw && raw in DUEL_RULE_SETS) return raw as DuelRuleSetKey;
  } catch {
    /* storage unavailable: fall back to the shipped default */
  }
  return 'duel';
}

function saveRuleSet(key: DuelRuleSetKey): void {
  try {
    localStorage.setItem(RULES_KEY, key);
  } catch {
    /* storage unavailable: the choice simply is not remembered */
  }
}

function mergeRules(base: DuelRules, set: DuelRuleSet): DuelRules {
  const r: DuelRules = {
    health: base.health,
    rounds: base.rounds,
    body: { ...base.body },
    fire: {
      ...base.fire,
      speed: [base.fire.speed[0], base.fire.speed[1]],
      wide: [base.fire.wide[0], base.fire.wide[1]],
      damage: [base.fire.damage[0], base.fire.damage[1]],
    },
    spark: { ...base.spark },
    blast: { ...base.blast },
    dash: { ...base.dash },
    move: { ...base.move },
    frost: { ...base.frost },
    ward: { ...base.ward },
    wall: { ...base.wall },
    arena: { ...base.arena },
  };
  if (set.arena) Object.assign(r.arena, set.arena);
  if (set.spark) Object.assign(r.spark, set.spark);
  if (set.fire) Object.assign(r.fire, set.fire);
  if (set.blast) Object.assign(r.blast, set.blast);
  return r;
}

/* ───────────────────────────── helpers ───────────────────────────── */

const WATER_Y = -0.35;
/** Walking pace of the duel (the shipped walker, sprint off). */
const WALK_SPEED = 4.2;
const READY_TIME = 1.4;
const OVER_TIME = 2.8;
const MAX_DT = 0.05;
const WALL_COUNT = 4;
const RING_COUNT = 6;
const WAIT_KEYS = ['bolt', 'blast', 'dash', 'ward', 'frost', 'wall'] as const;

const GLOW = { you: '#ff8a2c', foe: '#ff5cc8' } as const;
const WARD_COLOUR = { you: '#7fd8ff', foe: '#ff9ae0' } as const;
const SPARK_COLOUR = { you: '#9fc6ff', foe: '#ff9aea' } as const;
const DASH_COLOUR = { you: '#bff2ff', foe: '#ffb3f2' } as const;
const RING_RGB = {
  blast: { you: [2.2, 0.6, 0.16], foe: [2.2, 0.35, 1.3] },
  fire: { you: [1.9, 0.75, 0.2], foe: [1.9, 0.4, 1.2] },
  frost: { you: [0.5, 1.4, 2.4], foe: [1.3, 0.8, 2.4] },
  arena: [0.5, 0.36, 1],
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rnd(span: number): number {
  return (Math.random() * 2 - 1) * span;
}

const ZERO = new THREE.Vector3();

/**
 * Closest distance between segment `a1→a2` and segment `b1→b2`; writes the
 * closest point on the first segment to `outA` when given.
 */
function segSeg(
  a1: THREE.Vector3,
  a2: THREE.Vector3,
  b1: THREE.Vector3,
  b2: THREE.Vector3,
  outA?: THREE.Vector3
): number {
  const d1x = a2.x - a1.x, d1y = a2.y - a1.y, d1z = a2.z - a1.z;
  const d2x = b2.x - b1.x, d2y = b2.y - b1.y, d2z = b2.z - b1.z;
  const rx = a1.x - b1.x, ry = a1.y - b1.y, rz = a1.z - b1.z;
  const i = d1x * d1x + d1y * d1y + d1z * d1z || 1e-9;
  const a = d2x * d2x + d2y * d2y + d2z * d2z || 1e-9;
  const o = d2x * rx + d2y * ry + d2z * rz;
  const s = d1x * rx + d1y * ry + d1z * rz;
  const c = d1x * d2x + d1y * d2y + d1z * d2z;
  const l = i * a - c * c;
  let u = l > 1e-9 ? clamp((c * o - s * a) / l, 0, 1) : 0;
  const d = clamp((c * u + o) / a, 0, 1);
  u = clamp((c * d - s) / i, 0, 1);
  if (outA) outA.set(a1.x + d1x * u, a1.y + d1y * u, a1.z + d1z * u);
  return Math.hypot(a1.x + d1x * u - (b1.x + d2x * d), a1.y + d1y * u - (b1.y + d2y * d), a1.z + d1z * u - (b1.z + d2z * d));
}

/* ───────────────────────────── visuals ───────────────────────────── */

/** A ring drawn on the ground that follows the terrain. */
class GroundRing {
  private static readonly SEG = 48;
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private lastX = NaN;
  private lastZ = NaN;
  private lastR = NaN;

  constructor(scene: THREE.Scene) {
    const n = GroundRing.SEG;
    const verts = 2 * (n + 1) + (n + 2);
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 4);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      const c = 2 * (n + 1) + 1 + i;
      idx.push(2 * (n + 1), c, c + 1);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  hide(): void {
    this.mesh.visible = false;
  }

  place(
    x: number,
    z: number,
    radius: number,
    rgb: readonly number[],
    alpha: number,
    ground: (x: number, z: number) => number,
    fill = 0.12
  ): void {
    this.mesh.visible = alpha > 0.01;
    if (!this.mesh.visible) return;
    const n = GroundRing.SEG;
    const band = 2 * (n + 1);
    if (x !== this.lastX || z !== this.lastZ || radius !== this.lastR) {
      this.lastX = x;
      this.lastZ = z;
      this.lastR = radius;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const cs = Math.cos(a), sn = Math.sin(a);
        const ox = x + cs * radius, oz = z + sn * radius;
        const ix = x + cs * radius * 0.9, iz = z + sn * radius * 0.9;
        const iy = ground(ix, iz) + 0.14;
        const o = i * 6;
        this.pos[o] = ox;
        this.pos[o + 1] = ground(ox, oz) + 0.14;
        this.pos[o + 2] = oz;
        this.pos[o + 3] = ix;
        this.pos[o + 4] = iy;
        this.pos[o + 5] = iz;
        const f = (band + 1 + i) * 3;
        this.pos[f] = ix;
        this.pos[f + 1] = iy;
        this.pos[f + 2] = iz;
      }
      const c = band * 3;
      this.pos[c] = x;
      this.pos[c + 1] = ground(x, z) + 0.14;
      this.pos[c + 2] = z;
      this.geo.attributes.position.needsUpdate = true;
    }
    for (let i = 0; i <= n; i++) {
      const o = i * 8;
      for (let k = 0; k < 2; k++) {
        this.col[o + k * 4] = rgb[0];
        this.col[o + k * 4 + 1] = rgb[1];
        this.col[o + k * 4 + 2] = rgb[2];
        this.col[o + k * 4 + 3] = alpha;
      }
      const f = (band + 1 + i) * 4;
      this.col[f] = rgb[0];
      this.col[f + 1] = rgb[1];
      this.col[f + 2] = rgb[2];
      this.col[f + 3] = alpha * fill;
    }
    const c = band * 4;
    this.col[c] = rgb[0];
    this.col[c + 1] = rgb[1];
    this.col[c + 2] = rgb[2];
    this.col[c + 3] = alpha * fill * 1.8;
    this.geo.attributes.color.needsUpdate = true;
  }
}

interface FigurePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  kick: number;
  /** 0..1: what the staff is holding. */
  charge: number;
  pouring: boolean;
  dead: boolean;
  colour: string;
  power: number;
  dt: number;
  time: number;
}

/** The rival: a second wizard, built here so the duel owns its look. */
class RivalFigure {
  readonly root = new THREE.Group();
  private readonly orb: THREE.Mesh;
  private readonly orbMat: THREE.MeshBasicMaterial;
  private readonly arm = new THREE.Group();
  private fall = 0;

  constructor(scene: THREE.Scene) {
    const cloth = new THREE.MeshStandardMaterial({ color: 0x3a2450, roughness: 0.86, metalness: 0.04 });
    const trim = new THREE.MeshStandardMaterial({
      color: 0xff5cc8, roughness: 0.55, metalness: 0.1, emissive: 0x3a0a2a,
    });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf0d2b4, roughness: 0.8 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.9 });

    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.5, 1.3, 14, 1), cloth);
    robe.position.y = 0.65;
    const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.31, 0.12, 14), trim);
    sash.position.y = 0.98;
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), cloth);
    shoulders.position.y = 1.25;
    shoulders.scale.set(1, 0.6, 0.8);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), skin);
    head.position.y = 1.55;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.035, 16), cloth);
    brim.position.y = 1.68;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 14), cloth);
    hat.position.y = 1.93;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.06, 14), trim);
    band.position.y = 1.73;

    this.arm.position.set(0.22, 1.28, 0.1);
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.55, 8), cloth);
    limb.position.set(0, -0.05, 0.25);
    limb.rotation.x = Math.PI / 2.6;
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.9, 8), wood);
    staff.position.set(0.05, -0.2, 0.55);
    staff.rotation.x = 0.12;
    this.orbMat = new THREE.MeshBasicMaterial({ color: 0xff5cc8 });
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), this.orbMat);
    this.orb.position.set(0.05, 0.75, 0.66);
    this.arm.add(limb, staff, this.orb);

    this.root.add(robe, sash, shoulders, head, brim, hat, band, this.arm);
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    this.root.visible = false;
    scene.add(this.root);
  }

  setVisible(on: boolean): void {
    this.root.visible = on;
  }

  reset(): void {
    this.fall = 0;
    this.root.rotation.set(0, 0, 0);
  }

  drive(p: FigurePose): void {
    this.fall = p.dead ? Math.min(1, this.fall + p.dt * 3.2) : 0;
    const bob = p.dead ? 0 : Math.sin(p.time * 2.6) * 0.018;
    this.root.position.set(p.x, p.y + bob - this.fall * 0.25, p.z);
    const fwd = Math.sin(p.yaw), back = Math.cos(p.yaw);
    const along = (p.vx * fwd + p.vz * back) / WALK_SPEED;
    const across = (p.vx * back - p.vz * fwd) / WALK_SPEED;
    this.root.rotation.set(
      clamp(along * 0.12 - p.kick * 0.16, -0.5, 0.5) - this.fall * 1.4,
      p.yaw,
      clamp(-across * 0.14, -0.35, 0.35)
    );
    this.arm.rotation.x = -p.kick * 0.5 - (p.pouring ? 0.25 : 0);
    this.orb.scale.setScalar(1 + p.charge * 2.2 + (p.pouring ? 0.6 : 0));
    this.orbMat.color.set(p.colour).multiplyScalar(p.power);
  }

  tip(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.orb.getWorldPosition(out);
  }
}

/* ───────────────────────────── session ───────────────────────────── */

type Side = 'you' | 'foe';
export type DuelPhase = 'ready' | 'fight' | 'over' | 'done';

interface Wants {
  bolt: boolean;
  ward: boolean;
  blast: boolean;
  frost: boolean;
  wall: boolean;
  dash: boolean;
  up: boolean;
  /** Where the wizard is looking, in the world. */
  at: THREE.Vector3;
  /** The ground under the crosshair. */
  on: THREE.Vector3;
  /** Move direction on the ground plane. */
  way: [number, number];
}

interface Wizard {
  who: Side;
  hp: number;
  feet: THREE.Vector3;
  vel: THREE.Vector3;
  /** Facing, forward = `(sin yaw, cos yaw)`. */
  yaw: number;
  grounded: boolean;
  vy: number;
  airJumps: number;
  asked: number;
  hang: boolean;
  tip: THREE.Vector3;
  chest: THREE.Vector3;
  wait: Record<string, number>;
  /** `-1`, or 0..1 while an explosion gathers. */
  gather: number;
  circle: THREE.Vector3;
  /** `-1`, or seconds since the ward went up. */
  ward: number;
  dash: number;
  dashWay: [number, number];
  dashUp: number;
  dashFar: number;
  dashes: number;
  kick: number;
  sparked: number;
  dead: boolean;
  /** `-1`, or seconds the fire button has been held. */
  hold: number;
  /** `-1`, or seconds frost has been poured. */
  frost: number;
  cold: THREE.Vector3;
  chilled: number;
  sealed: number;
  mark: number;
  wants: Wants;
}

interface Bolt {
  p: THREE.Vector3;
  v: THREE.Vector3;
  by: Wizard;
  life: number;
  /** Turned back by a last-instant ward: 1.5× damage. */
  back: boolean;
  big: number;
  to: THREE.Vector3;
  wide: number;
  mesh: THREE.Mesh;
}

interface Wall {
  on: boolean;
  solid: boolean;
  x: number;
  z: number;
  yaw: number;
  cos: number;
  sin: number;
  base: number;
  top: number;
  t: number;
  hp: number;
  state: 'up' | 'falling' | 'breaking';
  ft: number;
  from: number;
  group: THREE.Group;
  slabs: { mesh: THREE.Mesh; x: number; h: number; delay: number }[];
}

interface WallHit {
  t: number;
  wall: Wall;
  point: THREE.Vector3;
  side: number;
}

interface Mind {
  side: number;
  sideFor: number;
  holdFor: number;
  wall: number;
  frost: number;
  frostFor: number;
  bolt: number;
  blast: number;
  wardFor: number;
  plans: Map<Bolt, 'dash' | 'ward' | 'take'>;
  met: Wall | null;
  metFor: number;
}

export interface DuelStep {
  worldDt: number;
  realDt: number;
  elapsed: number;
  inp: FrameInput;
  camera: THREE.PerspectiveCamera;
  /** The wizard's feet; the duel moves the wizard through it. */
  playerPos: THREE.Vector3;
  /** The wizard's life, read by the duel. */
  playerHp: number;
  /** The duel writes the wizard's life through this (round reset). */
  setPlayerHp: (hp: number) => void;
  terrain: CultivationTerrain;
  rigid: RigidWorld;
  vfx: VfxSystem;
  sound: SoundSynth;
  hurtPlayer: (dmg: number, knock: THREE.Vector3) => void;
  onRoundEnd: (youWon: boolean) => void;
  onDuelEnd: (won: boolean) => void;
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const D = new THREE.Vector3();
const E = new THREE.Vector3();
const F = new THREE.Vector3();
const LOW = new THREE.Vector3();
const HIGH = new THREE.Vector3();
const Q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class DuelSession {
  active = false;
  round = 1;
  you = 0;
  foe = 0;
  foeHp = DUEL_RULES.health;
  foeMaxHp = DUEL_RULES.health;
  /** Seconds left on `bolt|blast|dash|ward|frost|wall`; `0` when ready. */
  waits: Record<string, number> = { bolt: 0, blast: 0, dash: 0, ward: 0, frost: 0, wall: 0 };
  /** 0..1 charge of the fire ball in hand. */
  charge = 0;
  phase: DuelPhase = 'ready';
  ruleSet: DuelRuleSetKey;
  rules: DuelRules;
  /** The rival's feet. */
  readonly foePos = new THREE.Vector3();
  /** Yaw the wizard should face at the start of a round (game convention). */
  youYaw = 0;
  /** 0..1: how well the rival reads the fight. */
  skill = 0.5;

  private readonly scene: THREE.Scene;
  private readonly me: Wizard;
  private readonly rival: Wizard;
  private readonly mind: Mind;
  private readonly bolts: Bolt[] = [];
  private readonly walls: Wall[] = [];
  private readonly rings: GroundRing[] = [];
  private readonly arenaRing: GroundRing;
  private readonly figure: RivalFigure;
  private readonly shields: Record<Side, THREE.Mesh>;
  private readonly chargeBalls: Record<Side, THREE.Mesh>;
  private readonly boltGeo = new THREE.SphereGeometry(0.2, 12, 10);
  private readonly boltMats: Record<Side, THREE.MeshBasicMaterial>;
  private readonly shieldPower: Record<Side, number> = { you: 0, foe: 0 };

  private heightAt: (x: number, z: number) => number = () => 0;
  private terrain: CultivationTerrain | null = null;
  private rigid: RigidWorld | null = null;
  private vfx: VfxSystem | null = null;
  private sound: SoundSynth | null = null;
  private step: DuelStep | null = null;

  private phaseT = 0;
  private needHpReset = false;
  private prevJump = false;
  private readonly aimDir = new THREE.Vector3(0, 0, -1);
  private readonly fwd = new THREE.Vector3(0, 0, -1);
  private readonly right = new THREE.Vector3(1, 0, 0);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.ruleSet = loadRuleSet();
    this.rules = mergeRules(DUEL_RULES, DUEL_RULE_SETS[this.ruleSet]);

    this.me = makeWizard('you');
    this.me.wait = this.waits;
    this.rival = makeWizard('foe');
    this.mind = {
      side: 1, sideFor: 0, holdFor: -1, wall: 6, frost: 4, frostFor: 0, bolt: 1.4, blast: 6,
      wardFor: 0, plans: new Map<Bolt, 'dash' | 'ward' | 'take'>(), met: null, metFor: 0,
    };

    for (let i = 0; i < WALL_COUNT; i++) this.walls.push(makeWall(scene, i));
    for (let i = 0; i < RING_COUNT; i++) this.rings.push(new GroundRing(scene));
    this.arenaRing = new GroundRing(scene);
    this.figure = new RivalFigure(scene);
    this.shields = { you: makeShield(scene, WARD_COLOUR.you), foe: makeShield(scene, WARD_COLOUR.foe) };
    this.chargeBalls = { you: makeChargeBall(scene), foe: makeChargeBall(scene) };
    this.boltMats = {
      you: new THREE.MeshBasicMaterial({ color: 0xff8a2c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      foe: new THREE.MeshBasicMaterial({ color: 0xff5cc8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
  }

  /** First to `ceil(rounds / 2)` rounds: best of three. */
  private get winsNeeded(): number {
    return Math.ceil(this.rules.rounds / 2);
  }

  start(heightAt: (x: number, z: number) => number, ruleSet?: DuelRuleSetKey): void {
    this.heightAt = heightAt;
    this.step = null;
    if (ruleSet) this.setRules(ruleSet);
    this.active = true;
    this.you = 0;
    this.foe = 0;
    this.round = 1;
    this.phase = 'ready';
    this.phaseT = 0;
    this.resetRound();
  }

  stop(): void {
    this.active = false;
    this.clearField();
    this.figure.setVisible(false);
    for (const r of this.rings) r.hide();
    this.arenaRing.hide();
    this.shields.you.visible = false;
    this.shields.foe.visible = false;
    this.chargeBalls.you.visible = false;
    this.chargeBalls.foe.visible = false;
  }

  setRules(key: DuelRuleSetKey): void {
    this.ruleSet = key;
    this.rules = mergeRules(DUEL_RULES, DUEL_RULE_SETS[key]);
    saveRuleSet(key);
    if (this.active) {
      this.foeMaxHp = this.rules.health;
      this.foeHp = Math.min(this.foeHp, this.foeMaxHp);
    }
  }

  /* ─────────────────────────── frame ─────────────────────────── */

  update(s: DuelStep): void {
    if (!this.active) return;
    const dt = clamp(s.realDt, 0, MAX_DT);
    this.step = s;
    this.terrain = s.terrain;
    this.rigid = s.rigid;
    this.vfx = s.vfx;
    this.sound = s.sound;
    this.heightAt = (x, z) => s.terrain.heightAt(x, z);
    if (this.needHpReset) {
      this.needHpReset = false;
      s.playerPos.copy(this.me.feet);
      s.setPlayerHp(this.rules.health);
    }

    this.phaseT += dt;
    if (this.phase === 'ready' && this.phaseT > READY_TIME) {
      this.phase = 'fight';
      this.phaseT = 0;
    } else if (this.phase === 'over' && this.phaseT > OVER_TIME) {
      if (Math.max(this.you, this.foe) >= this.winsNeeded) {
        this.phase = 'done';
        this.phaseT = 0;
        s.onDuelEnd(this.you > this.foe);
      } else {
        this.round++;
        this.resetRound();
        this.phase = 'ready';
        this.phaseT = 0;
      }
    }
    if (this.phase === 'done') {
      this.charge = 0;
      return;
    }
    if (this.phase === 'fight' && s.playerHp <= 0) this.fall(this.me);

    const fight = this.phase === 'fight';
    this.readCamera(s);
    this.readPlayerWants(s, fight);
    this.movePlayer(s, dt, fight);
    this.moveRival(dt, this.think(dt));

    for (const w of [this.me, this.rival]) {
      const before = w.dash;
      w.dash = Math.max(0, w.dash - dt);
      if (before > 0 && w.dash <= 0) {
        w.vel.x += w.dashWay[0] * this.rules.dash.carry;
        w.vel.z += w.dashWay[1] * this.rules.dash.carry;
        if (w.dashUp > 0) w.vy = 2;
        w.hang = false;
      }
      w.chest.set(w.feet.x, w.feet.y + 1.2, w.feet.z);
      if (w === this.me) {
        // Staff tip: chest height, a little ahead of the wizard.
        w.tip.set(w.feet.x + this.fwd.x * 0.55, w.feet.y + 1.45, w.feet.z + this.fwd.z * 0.55);
      } else {
        this.figure.drive(this.figurePose(w, dt, s.elapsed));
        this.figure.tip(w.tip);
      }
      this.stepWizard(w, dt, fight && !w.dead);
    }
    this.stepBolts(dt);
    this.stepWalls(dt);
    this.drawGround(dt);
    this.drawWizards(dt);

    this.charge = this.me.hold >= 0 ? this.chargeOf(this.me.hold) : 0;
    this.foeHp = this.rival.hp;
    this.foePos.copy(this.rival.feet);
    this.prevJump = s.inp.jumpHeld;
  }

  /* ─────────────────────────── rounds ─────────────────────────── */

  private resetRound(): void {
    this.clearField();
    const r = this.rules;
    const spots: [Wizard, number, number, number][] = [
      [this.me, 0, 9, Math.PI],
      [this.rival, 0, -9, 0],
    ];
    for (const [w, x, z, yaw] of spots) {
      w.hp = r.health;
      w.dead = false;
      w.gather = -1;
      w.ward = -1;
      w.dash = 0;
      w.dashUp = 0;
      w.kick = 0;
      w.sparked = 0;
      w.hold = -1;
      w.frost = -1;
      w.chilled = 0;
      w.sealed = 0;
      w.mark = 0;
      w.dashes = r.dash.charges;
      w.vy = 0;
      w.asked = 0;
      w.hang = false;
      w.grounded = true;
      w.vel.set(0, 0, 0);
      for (const k of WAIT_KEYS) w.wait[k] = 0;
      w.wants.bolt = w.wants.ward = w.wants.blast = w.wants.frost = w.wants.wall = w.wants.dash = w.wants.up = false;
      w.wants.way[0] = 0;
      w.wants.way[1] = 0;
      w.yaw = yaw;
      w.feet.set(x, this.ground(x, z), z);
      w.chest.set(x, w.feet.y + 1.2, z);
      w.tip.set(x, w.feet.y + 1.45, z);
    }
    this.youYaw = 0;
    this.figure.reset();
    this.figure.setVisible(true);
    this.shieldPower.you = 0;
    this.shieldPower.foe = 0;
    const m = this.mind;
    m.bolt = 1.2;
    m.holdFor = -1;
    m.wall = 5 + 5 * Math.random();
    m.blast = 4 + 3 * Math.random();
    m.frost = 3 + 3 * Math.random();
    m.wardFor = 0;
    m.met = null;
    m.metFor = 0;
    m.plans.clear();
    this.foeMaxHp = r.health;
    this.foeHp = r.health;
    this.charge = 0;
    this.needHpReset = true;
    if (this.step) {
      this.step.playerPos.copy(this.me.feet);
      this.step.setPlayerHp(r.health);
      this.needHpReset = false;
    }
  }

  private clearField(): void {
    for (const b of this.bolts) this.scene.remove(b.mesh);
    this.bolts.length = 0;
    for (const w of this.walls) {
      w.on = false;
      w.solid = false;
      w.group.visible = false;
    }
    this.mind.plans.clear();
  }

  private fall(w: Wizard): void {
    w.dead = true;
    w.ward = -1;
    w.gather = -1;
    w.hold = -1;
    w.frost = -1;
    w.dash = 0;
    w.hang = false;
    if (w === this.me) this.foe++;
    else this.you++;
    this.phase = 'over';
    this.phaseT = 0;
    if (this.step) this.step.onRoundEnd(w !== this.me);
  }

  /* ─────────────────────────── input ─────────────────────────── */

  private readCamera(s: DuelStep): void {
    s.camera.getWorldDirection(this.aimDir);
    const len = Math.hypot(this.aimDir.x, this.aimDir.z);
    if (len > 1e-4) {
      this.fwd.set(this.aimDir.x / len, 0, this.aimDir.z / len);
      this.right.set(-this.fwd.z, 0, this.fwd.x);
    }
  }

  private readPlayerWants(s: DuelStep, fight: boolean): void {
    const me = this.me;
    const inp = s.inp;
    const cam = s.camera.position;
    const dir = this.aimDir;
    const body = this.rules.body;

    let dist = this.aimPoint(cam, dir, 90, A);
    B.copy(cam).addScaledVector(dir, 90);
    if (!this.rival.dead) {
      LOW.set(this.rival.feet.x, this.rival.feet.y + body.low, this.rival.feet.z);
      HIGH.set(this.rival.feet.x, this.rival.feet.y + body.high, this.rival.feet.z);
      if (segSeg(cam, B, LOW, HIGH, C) < body.r) dist = Math.min(dist, C.distanceTo(cam));
    }
    const hit = this.wallCross(cam, B);
    if (hit) dist = Math.min(dist, hit.t * 90);

    me.wants.at.copy(cam).addScaledVector(dir, dist);
    me.wants.on.copy(A);
    me.yaw = Math.atan2(dir.x, dir.z);
    me.wants.bolt = inp.castHeld || inp.castPressed;
    me.wants.ward = inp.secondaryHeld || inp.secondaryPressed;
    me.wants.frost = inp.frostHeld;
    me.wants.up = fight && inp.jumpHeld;
    if (inp.blastPressed) me.wants.blast = true;
    if (inp.wallPressed) me.wants.wall = true;
    if (inp.dashPressed) me.wants.dash = true;
    me.wants.way[0] = this.fwd.x * inp.moveZ + this.right.x * inp.moveX;
    me.wants.way[1] = this.fwd.z * inp.moveZ + this.right.z * inp.moveX;
  }

  /* ─────────────────────────── kit ─────────────────────────── */

  private chargeOf(hold: number): number {
    const f = this.rules.fire;
    const n = clamp((hold - f.free) / f.full, 0, 1);
    if (!f.fade) return n;
    const peak = f.free + f.full + f.peak;
    return n * (1 - clamp((hold - peak) / f.fade, 0, 1));
  }

  private slowOf(w: Wizard): number {
    const r = this.rules;
    const own = w.gather >= 0 ? r.blast.slow : w.ward >= 0 ? r.ward.slow : w.frost >= 0 ? r.frost.pouring : 1;
    return own * (w.chilled > 0 ? r.frost.slow : 1);
  }

  private stepWizard(w: Wizard, dt: number, fight: boolean): void {
    const r = this.rules;
    const wants = w.wants;
    w.kick = Math.max(0, w.kick - dt * 5);
    for (const k of WAIT_KEYS) w.wait[k] = Math.max(0, w.wait[k] - dt);
    w.chilled = Math.max(0, w.chilled - dt);
    w.sparked = Math.max(0, w.sparked - dt);
    w.mark = Math.max(0, w.mark - dt);
    if (w.dashes < r.dash.charges && w.wait.dash <= 0) {
      w.dashes++;
      if (w.dashes < r.dash.charges) w.wait.dash = r.dash.every;
    }

    if (w.ward >= 0) {
      w.ward += dt;
      if (!wants.ward || w.ward > r.ward.lasts || !fight) {
        w.ward = -1;
        w.wait.ward = r.ward.every;
      }
    } else if (fight && wants.ward && w.wait.ward <= 0 && w.gather < 0) {
      w.ward = 0;
      this.sound?.playSwordHum(980);
    }

    if (fight && wants.wall && w.wait.wall <= 0 && w.ward < 0 && w.gather < 0 && w.frost < 0 && w.hold < 0 && w.dash <= 0) {
      this.raiseWall(w);
    }

    if (w.gather >= 0) {
      if (!fight || w.dash > 0) {
        w.gather = -1;
        w.wait.blast = r.blast.dropped;
      } else {
        w.gather += dt / r.blast.gather;
        if (w.gather >= 1) this.detonate(w);
      }
    } else if (fight && wants.blast && w.wait.blast <= 0 && w.ward < 0 && w.frost < 0) {
      w.gather = 0;
      w.circle.copy(wants.on);
      const dx = w.circle.x - w.feet.x;
      const dz = w.circle.z - w.feet.z;
      const d = Math.hypot(dx, dz);
      if (d > r.blast.reach) {
        w.circle.x = w.feet.x + (dx / d) * r.blast.reach;
        w.circle.z = w.feet.z + (dz / d) * r.blast.reach;
      }
      w.circle.y = this.ground(w.circle.x, w.circle.z);
    }

    if (w.hold >= 0) {
      if (!fight || w.ward >= 0 || (w.gather >= 0 && !r.blast.free)) {
        w.hold = -1;
      } else if (wants.bolt) {
        w.hold += dt;
        this.gatherFireFx(w, dt);
      } else if (r.spark.on && w.hold < r.fire.free) {
        this.strike(w);
      } else {
        this.throwFire(w);
      }
    } else if (fight && wants.bolt && w.wait.bolt <= 0 && (w.gather < 0 || r.blast.free) && w.ward < 0 && w.frost < 0) {
      w.hold = 0;
    }

    if (w.frost >= 0) {
      if (!fight || !wants.frost || w.frost > r.frost.lasts || w.ward >= 0 || w.gather >= 0 || w.dash > 0) {
        w.wait.frost = r.frost.every * Math.max(0.35, w.frost / r.frost.lasts);
        w.frost = -1;
      } else {
        w.frost += dt;
        this.coldTarget(w, wants.on, r.frost.reach, A);
        const dist = A.sub(w.cold).setY(0).length();
        const step = r.frost.sweep * dt;
        w.cold.addScaledVector(A, dist > step ? step / dist : 1);
        w.cold.y = this.ground(w.cold.x, w.cold.z);
        this.pourFrost(w, dt);
      }
    } else if (fight && wants.frost && w.wait.frost <= 0 && w.ward < 0 && w.gather < 0 && w.hold < 0 && w.dash <= 0) {
      w.frost = 0;
      this.coldTarget(w, wants.on, r.frost.reach, w.cold);
      this.sound?.playSwordHum(1600);
    }

    if (fight && wants.dash && w.dashes > 0 && w.dash <= 0) {
      const [wx, wz] = wants.way;
      const len = Math.hypot(wx, wz);
      if (wants.up) {
        w.dashUp = len > 0.1 ? 0.87 : 1;
        w.dashWay = len > 0.1 ? [(wx / len) * 0.5, (wz / len) * 0.5] : [0, 0];
        w.dashFar = r.dash.up;
      } else {
        w.dashUp = 0;
        w.dashWay = len > 0.1 ? [wx / len, wz / len] : [Math.sin(w.yaw), Math.cos(w.yaw)];
        w.dashFar = r.dash.far;
      }
      w.dash = r.dash.takes;
      w.dashes--;
      if (w.wait.dash <= 0) w.wait.dash = r.dash.every;
      this.dashFx(w);
    }

    wants.dash = false;
    wants.blast = false;
    wants.wall = false;
  }

  private throwFire(w: Wizard): void {
    const f = this.rules.fire;
    const big = this.chargeOf(w.hold);
    const speed = lerp(f.speed[0], f.speed[1], big);
    const v = A.subVectors(w.wants.at, w.tip);
    const len = v.length();
    v.normalize().multiplyScalar(speed);
    v.y += (len / speed) * f.fall * 0.5;
    const mesh = new THREE.Mesh(this.boltGeo, this.boltMats[w.who]);
    mesh.position.copy(w.tip);
    this.scene.add(mesh);
    this.bolts.push({
      p: w.tip.clone(),
      v: v.clone(),
      by: w,
      life: 0,
      back: false,
      big,
      to: w.wants.at.clone(),
      wide: lerp(f.wide[0], f.wide[1], big),
      mesh,
    });
    w.hold = -1;
    w.wait.bolt = f.every;
    w.kick = 0.6 + 0.9 * big;
    this.vfx?.burst(w.tip, GLOW[w.who], 8, 3, 0.16);
    this.sound?.playSwordHum(520 + 260 * big);
  }

  /** The fire ball bursting where it landed. `direct` is who it struck. */
  private burstFire(b: Bolt, direct: Wizard | null): void {
    const f = this.rules.fire;
    const radius = lerp(f.wide[0], f.wide[1], b.big);
    const dmg = lerp(f.damage[0], f.damage[1], b.big) * (b.back ? 1.5 : 1);
    this.fireFx(b.p, b.big, GLOW[b.by.who]);
    this.terrain?.ignite(b.p.x, b.p.z, radius * 0.8, false);
    this.rigid?.blast(b.p, radius, 40 + 60 * b.big, 0.4);
    this.sound?.playExplosion(b.big > 0.45);

    for (const w of [this.me, this.rival]) {
      if (w.dead) continue;
      const d = w === direct ? 0 : Math.hypot(w.feet.x - b.p.x, w.chest.y - 0.4 - b.p.y, w.feet.z - b.p.z);
      if (d > radius) continue;
      if (w !== direct && this.wallCross(b.p, w.chest)) continue;
      if (w.ward >= 0) {
        this.vfx?.burst(w.chest, '#bfe3ff', 18, 4, 0.2);
        this.sound?.playSwordHum(1320);
        continue;
      }
      const knock = C.subVectors(w.chest, b.p).setY(0);
      if (knock.lengthSq() > 1e-6) knock.normalize().multiplyScalar(2 + 4 * b.big);
      this.hurt(w, dmg * lerp(1, f.edge, d / radius) * (w === b.by ? f.self : 1), false, knock);
    }
  }

  private strike(w: Wizard): void {
    const s = this.rules.spark;
    const body = this.rules.body;
    const other = w === this.me ? this.rival : this.me;
    w.hold = -1;
    w.wait.bolt = s.every;
    w.kick = 0.9;

    const dir = A.subVectors(w.wants.at, w.tip).normalize();
    const end = B.copy(w.tip).addScaledVector(dir, this.aimPoint(w.tip, dir, s.reach, C));
    const wallHit = this.wallCross(w.tip, end);
    if (wallHit) end.copy(wallHit.point);

    LOW.set(other.feet.x, other.feet.y + body.low, other.feet.z);
    HIGH.set(other.feet.x, other.feet.y + body.high, other.feet.z);
    const on = !other.dead && this.phase === 'fight' && segSeg(w.tip, end, LOW, HIGH, D) < body.r + s.r;
    if (on) end.copy(D);

    this.boltFx(w, end, on);
    if (wallHit && !on) this.struckWall(wallHit.wall, end, this.rules.wall.spark, wallHit.side);
    if (on) this.sparkHit(other, w);
  }

  private sparkHit(target: Wizard, by: Wizard): void {
    if (target.ward >= 0) {
      this.vfx?.burst(target.chest, '#bfe3ff', 18, 4, 0.2);
      this.sound?.playSwordHum(1320);
      return;
    }
    const knock = C.subVectors(target.chest, by.chest).setY(0);
    if (knock.lengthSq() > 1e-6) knock.normalize().multiplyScalar(2.5);
    this.hurt(target, this.rules.spark.damage, false, knock);
    target.sparked = 0.7;
  }

  private detonate(w: Wizard): void {
    const b = this.rules.blast;
    const c = w.circle;
    for (const t of [this.me, this.rival]) {
      if (t.dead) continue;
      const d = Math.hypot(t.feet.x - c.x, t.feet.z - c.z, Math.max(0, t.feet.y - c.y) * b.tall);
      if (d > b.radius) continue;
      const k = (b.throw * (1 - (0.5 * d) / b.radius)) / (d || 1);
      const knock = C.set((t.feet.x - c.x) * k, 2.2, (t.feet.z - c.z) * k);
      this.hurt(t, lerp(b.damage, b.edge, d / b.radius) * (t === w ? b.self : 1), false, knock);
    }
    for (const wall of this.walls) {
      if (!wall.on || wall.state !== 'up') continue;
      if (Math.hypot(wall.x - c.x, wall.z - c.z) > b.radius + this.rules.wall.wide * 0.35) continue;
      const side = (c.x - wall.x) * wall.sin + (c.z - wall.z) * wall.cos < 0 ? -1 : 1;
      this.struckWall(wall, E.set(wall.x, wall.base + 1, wall.z), 999, side);
    }
    D.set(c.x, c.y + 0.2, c.z);
    this.fireFx(D, 1.7, GLOW[w.who]);
    this.terrain?.ignite(c.x, c.z, b.radius * 0.9, true);
    this.rigid?.blast(D, b.radius * 1.1, 160, 0.6);
    this.sound?.playExplosion(true);
    w.gather = -1;
    w.wait.blast = b.every;
    w.kick = 1.6;
  }

  private pourFrost(w: Wizard, dt: number): void {
    const f = this.rules.frost;
    const vfx = this.vfx;
    E.set(w.cold.x, w.cold.y + 0.3, w.cold.z);
    const blocked = this.wallCross(w.tip, E);
    if (blocked) E.copy(blocked.point);
    else {
      for (const n of [this.me, this.rival]) {
        if (n === w || n.dead || n.ward >= 0) continue;
        if (Math.hypot(n.feet.x - w.cold.x, n.feet.z - w.cold.z) >= f.wide) continue;
        if (n.feet.y - this.ground(n.feet.x, n.feet.z) >= f.high) continue;
        n.chilled = f.chill;
        this.hurt(n, f.damage * dt, true, null);
      }
      if (w.mark <= 0) {
        w.mark = 0.15;
        this.terrain?.freeze(w.cold.x, w.cold.z, f.wide);
      }
    }
    if (!vfx) return;

    F.subVectors(E, w.tip);
    const len = F.length();
    if (len < 1e-3) return;
    F.divideScalar(len);
    const count = Math.round(200 * dt);
    for (let i = 0; i < count; i++) {
      const speed = 16 + 6 * Math.random();
      const life = Math.min(1.1, len / speed);
      const j = 0.055 * speed;
      vfx.spawn(
        w.tip.x, w.tip.y, w.tip.z,
        F.x * speed + rnd(j), F.y * speed + rnd(j), F.z * speed + rnd(j),
        Math.random() < 0.5 ? '#4db8ff' : '#bff2ff',
        life, 0.06, 0.2, 0
      );
    }
    const mist = Math.round(26 * dt);
    for (let i = 0; i < mist; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = f.wide * Math.sqrt(Math.random());
      vfx.spawn(
        w.cold.x + Math.cos(a) * rad, w.cold.y + 0.3, w.cold.z + Math.sin(a) * rad,
        Math.cos(a) * 1.2, 0.3 + 0.4 * Math.random(), Math.sin(a) * 1.2,
        '#d1edff', 0.9 + 0.6 * Math.random(), 0.5, 1.7, 0
      );
    }
  }

  private gatherFireFx(w: Wizard, dt: number): void {
    const vfx = this.vfx;
    if (!vfx) return;
    const big = this.chargeOf(w.hold);
    const n = Math.round((24 + 50 * big) * dt);
    for (let i = 0; i < n; i++) {
      vfx.spawn(
        w.tip.x + rnd(0.05), w.tip.y - 0.03, w.tip.z + rnd(0.05),
        rnd(0.12), 0.2 + 0.3 * Math.random(), rnd(0.12),
        GLOW[w.who], 0.2 + 0.18 * Math.random(), 0.05 + 0.1 * big, 0.09 + 0.14 * big, 0
      );
    }
  }

  /* ─────────────────────────── damage ─────────────────────────── */

  private hurt(w: Wizard, amount: number, quiet: boolean, knock: THREE.Vector3 | null): void {
    if (w.dead || this.phase !== 'fight') return;
    if (w === this.me) {
      this.step?.hurtPlayer(amount, knock ?? ZERO);
      w.hp = Math.max(0, (this.step?.playerHp ?? w.hp) - amount);
    } else {
      w.hp = Math.max(0, w.hp - amount);
    }
    if (w.hp <= 0) quiet = false;
    if (!quiet) {
      if (w.gather >= 0) {
        w.gather = -1;
        w.wait.blast = this.rules.blast.broken;
        this.vfx?.burst(w.circle, '#ff8033', 30, 4, 0.22);
      }
      if (w.hold >= 0) {
        w.hold = -1;
        w.wait.bolt = this.rules.fire.broken;
      }
    }
    if (knock) {
      w.vel.x += knock.x;
      w.vel.z += knock.z;
      if (knock.y > 0) {
        w.vy = Math.max(w.vy, knock.y);
        w.grounded = false;
      }
    }
    if (w !== this.me && w.hp <= 0) this.fall(w);
  }

  /* ─────────────────────────── movement ─────────────────────────── */

  private ground(x: number, z: number): number {
    return Math.max(this.heightAt(x, z), WATER_Y);
  }

  private dashSpeed(w: Wizard): number {
    const takes = this.rules.dash.takes;
    const p = w.dash / takes;
    return (w.dashFar / takes) * 3 * p * p;
  }

  private movePlayer(s: DuelStep, dt: number, fight: boolean): void {
    const me = this.me;
    const m = this.rules.move;
    const inp = s.inp;
    const slow = fight && !me.dead ? this.slowOf(me) : 0;
    const wantX = this.fwd.x * inp.moveZ + this.right.x * inp.moveX;
    const wantZ = this.fwd.z * inp.moveZ + this.right.z * inp.moveX;
    const k = 1 - Math.exp(-dt * (me.grounded ? 11 : 2.5));
    me.vel.x += (wantX * slow * WALK_SPEED - me.vel.x) * k;
    me.vel.z += (wantZ * slow * WALK_SPEED - me.vel.z) * k;
    me.feet.x += me.vel.x * dt;
    me.feet.z += me.vel.z * dt;

    if (me.dash > 0) {
      const e = this.dashSpeed(me);
      me.feet.x += me.dashWay[0] * e * dt;
      me.feet.z += me.dashWay[1] * e * dt;
      me.feet.y += me.dashUp * e * dt;
      me.hang = true;
      me.vy = 0;
      if (me.dashUp > 0) me.grounded = false;
    }

    const floor = this.settle(me);
    const jump = fight && !me.dead && inp.jumpHeld && !this.prevJump && slow === 1;
    me.asked = jump ? m.early : Math.max(0, me.asked - dt);
    if (me.grounded) me.airJumps = m.airJumps;
    if (me.asked > 0 && me.grounded && !me.hang) {
      me.vy = m.jump;
      me.grounded = false;
      me.asked = 0;
    } else if (jump && !me.grounded && me.airJumps > 0 && !me.hang) {
      me.vy = m.airJump;
      me.airJumps--;
      me.asked = 0;
    }
    if (me.grounded && me.feet.y - floor > 0.8) {
      me.grounded = false;
      me.vy = 0;
    }
    if (me.grounded) {
      me.feet.y = floor;
    } else {
      if (me.hang) me.vy = 0;
      else me.vy -= (me.vy > 0 ? (inp.jumpHeld ? m.gravity : m.gravity * 2.4) : m.fall) * dt;
      me.feet.y += me.vy * dt;
      if (me.feet.y <= floor && me.vy <= 0) {
        me.feet.y = floor;
        me.vy = 0;
        me.grounded = true;
      }
    }
    s.playerPos.copy(me.feet);
  }

  private moveRival(dt: number, dir: [number, number]): void {
    const r = this.rival;
    const m = this.rules.move;
    const len = Math.hypot(dir[0], dir[1]) || 1;
    const pace = (this.phase === 'fight' && !r.dead ? WALK_SPEED : 0) * this.slowOf(r);
    const k = 1 - Math.exp(-dt * 11);
    r.vel.x += ((dir[0] / len) * pace - r.vel.x) * k;
    r.vel.z += ((dir[1] / len) * pace - r.vel.z) * k;
    r.feet.x += r.vel.x * dt;
    r.feet.z += r.vel.z * dt;

    if (r.dash > 0) {
      const e = this.dashSpeed(r);
      r.feet.x += r.dashWay[0] * e * dt;
      r.feet.z += r.dashWay[1] * e * dt;
      r.feet.y += r.dashUp * e * dt;
      r.vy = 0;
      if (r.dashUp > 0) r.grounded = false;
    }

    const floor = this.settle(r);
    if (r.dash <= 0) {
      if (r.grounded && r.feet.y - floor > 0.8) r.grounded = false;
      if (r.grounded) {
        r.feet.y = floor;
      } else {
        r.vy -= (r.vy > 0 ? m.gravity : m.fall) * dt;
        r.feet.y += r.vy * dt;
        if (r.feet.y <= floor && r.vy <= 0) {
          r.feet.y = floor;
          r.vy = 0;
          r.grounded = true;
        }
      }
    }
    if (this.mind.metFor <= 0) {
      this.mind.met = null;
    }
  }

  /** Push a wizard out of walls and masonry, keep it in the ring, return its floor. */
  private settle(w: Wizard): number {
    let floor = this.ground(w.feet.x, w.feet.z);
    floor = this.collideBodies(w.feet, floor);
    const met = this.wallPush(w.feet);
    if (met && w === this.rival) {
      this.mind.met = met;
      this.mind.metFor = 0.5;
    }
    floor = this.wallFloor(w.feet.x, w.feet.z, w.feet.y, floor);
    const dx = w.feet.x;
    const dz = w.feet.z;
    const d = Math.hypot(dx, dz);
    const lim = this.rules.arena.r;
    if (d > lim) {
      w.feet.x = (dx / d) * lim;
      w.feet.z = (dz / d) * lim;
    }
    return floor;
  }

  private collideBodies(p: THREE.Vector3, floor: number): number {
    const rigid = this.rigid;
    if (!rigid) return floor;
    const pad = 0.32;
    for (const b of rigid.bodies) {
      if (b.captured) continue;
      const dx = p.x - b.pos.x;
      const dz = p.z - b.pos.z;
      const reach = b.radius + pad;
      if (dx * dx + dz * dz > reach * reach) continue;
      const dy = p.y - b.pos.y;
      Q.copy(b.rot).invert();
      A.set(dx, dy, dz).applyQuaternion(Q);
      const ox = b.half.x + pad - Math.abs(A.x);
      const oz = b.half.z + pad - Math.abs(A.z);
      if (ox <= 0 || oz <= 0) continue;
      B.copy(UP).applyQuaternion(b.rot);
      const top = b.pos.y + Math.abs(B.x) * b.half.x + Math.abs(B.y) * b.half.y + Math.abs(B.z) * b.half.z;
      if (p.y >= top - 0.35) {
        if (top > floor) floor = top;
        continue;
      }
      if (A.y < -b.half.y - 0.3) continue;
      if (oz < ox) A.z = (A.z < 0 ? -1 : 1) * (b.half.z + pad);
      else A.x = (A.x < 0 ? -1 : 1) * (b.half.x + pad);
      A.y = dy;
      A.applyQuaternion(b.rot);
      p.x = b.pos.x + A.x;
      p.z = b.pos.z + A.z;
    }
    return floor;
  }

  /* ─────────────────────────── walls ─────────────────────────── */

  private raiseWall(w: Wizard): void {
    const r = this.rules.wall;
    let dx = w.wants.on.x - w.feet.x;
    let dz = w.wants.on.z - w.feet.z;
    let dist = Math.hypot(dx, dz);
    if (dist < 0.01) {
      dx = Math.sin(w.yaw);
      dz = Math.cos(w.yaw);
      dist = 1;
    }
    const d = clamp(dist, r.near, r.reach);
    w.wait.wall = r.every;
    w.kick = 1.5;
    this.spawnWall(w.feet.x + (dx / dist) * d, w.feet.z + (dz / dist) * d, Math.atan2(dx, dz));
  }

  private spawnWall(x: number, z: number, yaw: number): void {
    const r = this.rules.wall;
    const wall = this.walls.find((c) => !c.on) ?? this.walls.reduce((a, b) => (a.t > b.t ? a : b));
    wall.on = true;
    wall.solid = false;
    wall.x = x;
    wall.z = z;
    wall.yaw = yaw;
    wall.cos = Math.cos(yaw);
    wall.sin = Math.sin(yaw);
    wall.t = 0;
    wall.ft = 0;
    wall.hp = r.hp;
    wall.state = 'up';
    wall.base = this.ground(x, z);
    wall.top = wall.base + r.tall;
    wall.group.position.set(x, 0, z);
    wall.group.rotation.set(0, yaw, 0);
    wall.group.visible = true;
    const n = wall.slabs.length;
    for (let i = 0; i < n; i++) {
      const s = wall.slabs[i];
      s.delay = Math.abs((i / (n - 1)) * 2 - 1) * 0.13;
      s.h = r.tall * (1.08 - 0.2 * Math.pow((i / (n - 1)) * 2 - 1, 2));
      s.mesh.scale.set(1, s.h, 1);
      s.mesh.position.set(s.x, wall.base - 1 - s.h / 2, 0);
      s.mesh.rotation.set(0, 0, 0);
      (s.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x8a8378);
    }
    this.vfx?.burst(E.set(x, wall.base + 0.2, z), '#8f8676', 22, 5, 0.3);
    this.sound?.playSwordHum(240);
  }

  private wallCross(a: THREE.Vector3, b: THREE.Vector3): WallHit | null {
    const r = this.rules.wall;
    let best: Wall | null = null;
    let bestT = 2;
    for (const w of this.walls) {
      if (!w.solid) continue;
      const ax = (a.x - w.x) * w.cos - (a.z - w.z) * w.sin;
      const az = (a.x - w.x) * w.sin + (a.z - w.z) * w.cos;
      const bx = (b.x - w.x) * w.cos - (b.z - w.z) * w.sin;
      const bz = (b.x - w.x) * w.sin + (b.z - w.z) * w.cos;
      let t0 = 0;
      let t1 = 1;
      let ok = true;
      const slabs: [number, number, number, number][] = [
        [ax, bx - ax, -r.wide / 2, r.wide / 2],
        [az, bz - az, -r.thick / 2, r.thick / 2],
        [a.y, b.y - a.y, w.base - 2, w.top],
      ];
      for (const [p, d, lo, hi] of slabs) {
        if (Math.abs(d) < 1e-9) {
          if (p < lo || p > hi) {
            ok = false;
            break;
          }
          continue;
        }
        let e0 = (lo - p) / d;
        let e1 = (hi - p) / d;
        if (e0 > e1) {
          const t = e0;
          e0 = e1;
          e1 = t;
        }
        if (e0 > t0) t0 = e0;
        if (e1 < t1) t1 = e1;
        if (t0 > t1) {
          ok = false;
          break;
        }
      }
      if (ok && t0 < bestT) {
        bestT = t0;
        best = w;
      }
    }
    if (!best) return null;
    return {
      t: bestT,
      wall: best,
      point: new THREE.Vector3().lerpVectors(a, b, bestT),
      side: Math.sign((a.x - best.x) * best.sin + (a.z - best.z) * best.cos) || 1,
    };
  }

  private wallPush(p: THREE.Vector3): Wall | null {
    const r = this.rules.wall;
    const pad = 0.32;
    let met: Wall | null = null;
    for (const w of this.walls) {
      if (!w.solid || p.y > w.top - 0.35) continue;
      let lx = (p.x - w.x) * w.cos - (p.z - w.z) * w.sin;
      let lz = (p.x - w.x) * w.sin + (p.z - w.z) * w.cos;
      const ox = r.wide / 2 + pad - Math.abs(lx);
      const oz = r.thick / 2 + pad - Math.abs(lz);
      if (ox <= 0 || oz <= 0) continue;
      if (oz < ox) lz = (lz < 0 ? -1 : 1) * (r.thick / 2 + pad);
      else lx = (lx < 0 ? -1 : 1) * (r.wide / 2 + pad);
      p.x = w.x + lx * w.cos + lz * w.sin;
      p.z = w.z - lx * w.sin + lz * w.cos;
      met = w;
    }
    return met;
  }

  private wallFloor(x: number, z: number, y: number, floor: number): number {
    const r = this.rules.wall;
    for (const w of this.walls) {
      if (!w.solid || y < w.top - 0.35) continue;
      const lx = (x - w.x) * w.cos - (z - w.z) * w.sin;
      const lz = (x - w.x) * w.sin + (z - w.z) * w.cos;
      if (Math.abs(lx) < r.wide / 2 + 0.12 && Math.abs(lz) < r.thick / 2 + 0.16 && w.top > floor) floor = w.top;
    }
    return floor;
  }

  private struckWall(wall: Wall, at: THREE.Vector3, amount: number, side: number): void {
    this.vfx?.burst(at, '#8f8676', 14, 6, 0.26);
    if (amount > 500) {
      this.sound?.playExplosion(false);
    } else {
      this.sound?.playSwordHum(180);
    }
    wall.hp = Math.max(0, wall.hp - amount);
    if (wall.hp <= 0) {
      // Broken: it topples away from the side the blow came from.
      wall.state = 'breaking';
      wall.ft = 0;
      wall.solid = false;
      wall.from = side;
    }
  }

  private stepWalls(dt: number): void {
    const r = this.rules.wall;
    for (const w of this.walls) {
      if (!w.on) continue;
      w.t += dt;
      if (w.state === 'up') {
        w.solid = w.t >= r.rise;
        if (w.t > r.lasts) {
          w.state = 'falling';
          w.ft = 0;
          w.solid = false;
          w.from = 1;
        }
      } else {
        w.ft += dt;
      }
      const sunk = w.state === 'up' ? 0 : clamp(w.ft / 0.7, 0, 1);
      const shade = clamp(w.hp / r.hp, 0, 1);
      for (const s of w.slabs) {
        const up = w.state === 'up' ? clamp((w.t - s.delay) / 0.2, 0, 1) : 1;
        const eased = 1 - Math.pow(1 - up, 3);
        s.mesh.position.y = w.base - 0.3 + s.h / 2 - (s.h + 0.7) * (1 - eased) - sunk * sunk * (s.h + 0.9);
        s.mesh.rotation.x = w.state === 'breaking' ? -w.from * 0.5 * sunk : 0;
        const mat = s.mesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0x8a8378).multiplyScalar(0.55 + 0.45 * shade);
      }
      if (w.state !== 'up' && w.ft > 0.9) {
        w.on = false;
        w.solid = false;
        w.group.visible = false;
      }
    }
  }

  /* ─────────────────────────── fire balls ─────────────────────────── */

  private stepBolts(dt: number): void {
    const f = this.rules.fire;
    const body = this.rules.body;
    const vfx = this.vfx;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const from = C.copy(b.p);
      b.v.y -= f.fall * dt;
      b.p.addScaledVector(b.v, dt);
      b.life += dt;
      b.mesh.position.copy(b.p);
      b.mesh.scale.setScalar(0.6 + 0.9 * b.big);

      const wallHit = this.wallCross(from, b.p);
      if (wallHit) {
        b.p.copy(wallHit.point).addScaledVector(b.v, -0.3 / Math.max(1e-3, b.v.length()));
        this.struckWall(wallHit.wall, b.p, lerp(f.damage[0], f.damage[1], b.big), wallHit.side);
        this.burstFire(b, null);
        this.dropBolt(i);
        continue;
      }

      let done = false;
      for (const w of [this.me, this.rival]) {
        if (done || w === b.by || w.dead) continue;
        LOW.set(w.feet.x, w.feet.y + body.low, w.feet.z);
        HIGH.set(w.feet.x, w.feet.y + body.high, w.feet.z);
        if (segSeg(from, b.p, LOW, HIGH, D) > body.r + f.r + 0.15 * b.big) continue;
        if (w.ward >= 0 && w.ward <= this.rules.ward.sharp) {
          // Raised at the last instant: it goes back, harder than it came.
          b.to.copy(b.by.feet);
          b.v.subVectors(b.by.chest, b.p);
          const dist = b.v.length();
          const speed = f.speed[0] * 1.2;
          b.v.normalize().multiplyScalar(speed);
          b.v.y += (dist / speed) * f.fall * 0.5;
          b.by = w;
          b.life = 0;
          b.back = true;
          b.mesh.material = this.boltMats[w.who];
          this.vfx?.burst(b.p, '#bfe3ff', 26, 7, 0.22);
          this.sound?.playSwordHum(1480);
        } else {
          b.p.copy(D);
          this.burstFire(b, w);
          done = true;
        }
      }
      if (!done) {
        const gy = this.ground(b.p.x, b.p.z);
        if (b.p.y <= gy + 0.1 || b.life > f.lasts) {
          if (b.p.y < gy) b.p.y = gy;
          this.burstFire(b, null);
          done = true;
        }
      }
      if (done) {
        this.dropBolt(i);
        continue;
      }
      if (vfx) {
        const colour = GLOW[b.by.who];
        const trail = Math.round((60 + 70 * b.big) * dt);
        for (let k = 0; k < trail; k++) {
          vfx.spawn(
            b.p.x + rnd(0.1 + 0.2 * b.big), b.p.y + rnd(0.1 + 0.2 * b.big), b.p.z + rnd(0.1 + 0.2 * b.big),
            b.v.x * 0.12 + rnd(0.6), b.v.y * 0.12 + 0.8, b.v.z * 0.12 + rnd(0.6),
            colour, 0.22 + 0.25 * Math.random(), 0.13 + 0.2 * b.big, 0.24 + 0.34 * b.big, 0
          );
        }
        vfx.spawn(b.p.x, b.p.y, b.p.z, b.v.x, b.v.y, b.v.z, '#ffd9a0', 0.06, 0.3 + 0.3 * b.big, 0.2, 0);
      }
    }
  }

  private dropBolt(i: number): void {
    this.scene.remove(this.bolts[i].mesh);
    this.bolts.splice(i, 1);
  }

  /* ─────────────────────────── effects ─────────────────────────── */

  private fireFx(p: THREE.Vector3, big: number, colour: string): void {
    const vfx = this.vfx;
    if (!vfx) return;
    const flames = Math.round(26 + 46 * big);
    for (let i = 0; i < flames; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const o = (2 + 7 * Math.random()) * (1 + big);
      vfx.spawn(
        p.x + rnd(0.3), p.y + 0.2, p.z + rnd(0.3),
        Math.cos(a) * o * (1 - up * 0.6), 1 + up * o * 0.8, Math.sin(a) * o * (1 - up * 0.6),
        colour, 0.35 + 0.55 * Math.random(), 0.5 + 0.6 * big, 1 + 1.3 * big, -2
      );
    }
    const embers = Math.round(14 + 30 * big);
    for (let i = 0; i < embers; i++) {
      const a = Math.random() * Math.PI * 2;
      const o = 4 + 12 * Math.random();
      vfx.spawn(
        p.x, p.y + 0.3, p.z,
        Math.cos(a) * o, 3 + 9 * Math.random(), Math.sin(a) * o,
        '#ff9a26', 0.8 + 1.2 * Math.random(), 0.09, 0.02, -9
      );
    }
    const smoke = Math.round(4 + 5 * Math.min(big, 1.4));
    for (let i = 0; i < smoke; i++) {
      vfx.spawn(
        p.x + rnd(big * 0.5), p.y + 0.6 + Math.random(), p.z + rnd(big * 0.5),
        rnd(1.2), 2.2 + 1.8 * Math.random(), rnd(1.2),
        '#26262e', 1.6 + 1.2 * Math.random(), 0.9 + big, 2.6 + 2 * big, 0.3
      );
    }
    vfx.burst(p, colour, 16, 8 + 4 * big, 0.3);
  }

  private boltFx(w: Wizard, to: THREE.Vector3, on: boolean): void {
    const vfx = this.vfx;
    if (!vfx) return;
    const colour = SPARK_COLOUR[w.who];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = (i + Math.random()) / n;
      vfx.spawn(
        lerp(w.tip.x, to.x, t) + rnd(0.08), lerp(w.tip.y, to.y, t) + rnd(0.08), lerp(w.tip.z, to.z, t) + rnd(0.08),
        rnd(1.5), rnd(1.5), rnd(1.5), colour, 0.14 + 0.2 * Math.random(), 0.26, 0.03, 0
      );
    }
    vfx.burst(to, on ? '#e4edff' : '#b8ccff', on ? 26 : 12, on ? 7 : 4.5, 0.2);
    w.sparked = 0.7;
    this.sound?.playThunder();
    if (!on) {
      const gy = this.ground(to.x, to.z);
      if (to.y - gy < 0.5) {
        this.terrain?.ignite(to.x, to.z, 0.55, true);
        this.rigid?.blast(to, 1.6, 30, 0.3);
      }
    }
  }

  private dashFx(w: Wizard): void {
    const vfx = this.vfx;
    if (!vfx) return;
    const colour = DASH_COLOUR[w.who];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      vfx.spawn(
        w.feet.x + Math.cos(a) * 0.7, w.feet.y + 0.25, w.feet.z + Math.sin(a) * 0.7,
        Math.cos(a) * 1.5, 0.8, Math.sin(a) * 1.5, colour, 0.5, 0.2, 0.3, 0
      );
    }
    vfx.burst(w.feet, colour, 10, 4, 0.14);
    this.sound?.playSwordHum(820);
  }

  private drawGround(dt: number): void {
    const r = this.rules;
    const g = (x: number, z: number): number => this.heightAt(x, z);
    let used = 0;
    const ring = (x: number, z: number, radius: number, rgb: readonly number[], alpha: number, fill: number): void => {
      if (used >= this.rings.length || alpha <= 0.01) return;
      this.rings[used++].place(x, z, radius, rgb, alpha, g, fill);
    };

    for (const w of [this.me, this.rival]) {
      const gathering = w.gather >= 0;
      w.sealed = gathering ? 0.9 + 1.3 * w.gather : Math.max(0, w.sealed - dt * 4);
      if (w.sealed > 0.01) ring(w.circle.x, w.circle.z, r.blast.radius, RING_RGB.blast[w.who], w.sealed, 0.1);
    }
    for (const w of [this.me, this.rival]) {
      if (w.frost >= 0) ring(w.cold.x, w.cold.z, r.frost.wide, RING_RGB.frost[w.who], 1.3, 0.3);
    }
    for (const b of this.bolts) {
      ring(b.to.x, b.to.z, b.wide, RING_RGB.fire[b.by.who], 1.2, 0.06);
    }
    const me = this.me;
    if (this.phase === 'fight' && !me.dead && me.gather < 0 && me.ward < 0 && me.frost < 0 && (me.hold >= 0 || me.wait.bolt <= 0)) {
      const big = me.hold >= 0 ? this.chargeOf(me.hold) : 0;
      ring(me.wants.at.x, me.wants.at.z, lerp(r.fire.wide[0], r.fire.wide[1], big), RING_RGB.fire.you, me.hold >= 0 ? 0.9 + 0.8 * big : 0.45, 0.04);
    }
    for (let i = used; i < this.rings.length; i++) this.rings[i].hide();

    if (r.arena.shown) this.arenaRing.place(0, 0, r.arena.r, RING_RGB.arena, 0.9, g, 0.015);
    else this.arenaRing.hide();
  }

  private drawWizards(dt: number): void {
    for (const w of [this.me, this.rival]) {
      const side = w.who;
      const charge = w.hold >= 0 ? this.chargeOf(w.hold) : 0;

      // Ward: a hexagonal pane held in front of the chest.
      const shield = this.shields[side];
      const up = w.ward >= 0;
      const target = up ? (w.ward <= this.rules.ward.sharp ? 2.6 : 1.1) : 0;
      this.shieldPower[side] += (target - this.shieldPower[side]) * Math.min(1, dt * 22);
      const power = this.shieldPower[side];
      shield.visible = power > 0.02;
      if (shield.visible) {
        const dx = side === 'you' ? this.fwd.x : Math.sin(w.yaw);
        const dz = side === 'you' ? this.fwd.z : Math.cos(w.yaw);
        const len = Math.hypot(dx, dz) || 1;
        shield.position.set(w.feet.x + (dx / len) * 0.95, w.feet.y + 1.15, w.feet.z + (dz / len) * 0.95);
        shield.lookAt(w.feet.x + (dx / len) * 3, w.feet.y + 1.15, w.feet.z + (dz / len) * 3);
        const mat = shield.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.min(0.75, power * 0.32);
        mat.color.set(WARD_COLOUR[side]);
      }

      // Fire ball in hand.
      const ball = this.chargeBalls[side];
      ball.visible = w.hold >= 0 && charge > 0.02;
      if (ball.visible) {
        ball.position.copy(w.tip);
        ball.scale.setScalar(0.5 + 1.5 * charge);
        (ball.material as THREE.MeshBasicMaterial).color.set(GLOW[side]);
      }

      if (w.chilled > 0 && Math.random() < 30 * dt) {
        this.vfx?.spawn(
          w.feet.x + rnd(0.45), w.feet.y + 0.2 + 1.5 * Math.random(), w.feet.z + rnd(0.45),
          0, -0.3, 0, '#ccf2ff', 0.7, 0.1, 0.03, 0
        );
      }
    }
  }

  /** How the rival stands this frame: pose, staff glow, and the dash hop. */
  private figurePose(w: Wizard, dt: number, elapsed: number): FigurePose {
    const dashing = w.dash > 0;
    const p = dashing ? 1 - w.dash / this.rules.dash.takes : 0;
    const hop = dashing && w.dashUp === 0 && w.grounded ? this.rules.dash.hop * Math.sin(Math.PI * p) : 0;
    const charge = w.hold >= 0 ? this.chargeOf(w.hold) : 0;
    return {
      x: w.feet.x,
      y: w.feet.y + hop,
      z: w.feet.z,
      yaw: w.yaw,
      vx: w.vel.x + (dashing ? w.dashWay[0] * 8 : 0),
      vz: w.vel.z + (dashing ? w.dashWay[1] * 8 : 0),
      kick: w.kick,
      charge: Math.max(charge, w.gather >= 0 ? w.gather : 0),
      pouring: w.frost >= 0,
      dead: w.dead,
      colour: w.gather >= 0 ? '#ff4a1c' : w.frost >= 0 ? '#9fe6ff' : w.ward >= 0 ? WARD_COLOUR.foe : w.sparked > 0.25 ? SPARK_COLOUR.foe : GLOW.foe,
      power: 1 + (w.ward >= 0 ? 0.8 : 0) + 3.5 * Math.min(1, w.sparked / 0.45),
      dt,
      time: elapsed,
    };
  }

  /* ─────────────────────────── the rival ─────────────────────────── */

  private think(dt: number): [number, number] {
    const n = this.rival;
    const me = this.me;
    const i = n.wants;
    const m = this.mind;
    const v = this.rules;
    const skill = this.skill;
    i.up = false;
    if (this.phase !== 'fight' || n.dead) {
      i.ward = i.blast = i.bolt = i.frost = i.wall = false;
      m.holdFor = -1;
      return [0, 0];
    }

    const ax = me.feet.x - n.feet.x;
    const az = me.feet.z - n.feet.z;
    const s = Math.hypot(ax, az) || 1;
    const c = ax / s;
    const l = az / s;
    n.yaw = Math.atan2(ax, az);

    m.sideFor -= dt;
    if (m.sideFor <= 0) {
      m.side = Math.random() < 0.5 ? -1 : 1;
      m.sideFor = 0.6 + 1.2 * Math.random();
    }
    const closing = s > 15 ? 0.9 : s < 8.5 ? -0.9 : 0;
    let u = -l * m.side + c * closing;
    let d = c * m.side + l * closing;

    const blocked = !!this.wallCross(n.chest, me.chest);
    if (blocked) m.sideFor = Math.max(m.sideFor, 0.4);

    // Get out from under a gathering explosion.
    if (me.gather >= 0) {
      const ex = n.feet.x - me.circle.x;
      const ez = n.feet.z - me.circle.z;
      const ed = Math.hypot(ex, ez) || 1;
      if (ed < v.blast.radius + 1) {
        u = ex / ed;
        d = ez / ed;
        if (me.gather > lerp(0.75, 0.3, skill) && n.dashes > 0) {
          i.dash = true;
          i.way = [u, d];
          i.up = ed < v.blast.radius - 2.2 && Math.random() < 0.6;
        }
      }
    }
    // And out of the frost.
    if (me.frost >= 0) {
      const ex = n.feet.x - me.cold.x;
      const ez = n.feet.z - me.cold.z;
      const ed = Math.hypot(ex, ez) || 1;
      if (ed < v.frost.wide + 1) {
        u = ex / ed;
        d = ez / ed;
      }
    }

    // Read the fire balls in the air.
    for (const b of this.bolts) {
      if (b.by === n) continue;
      A.subVectors(n.chest, b.p);
      const t = A.dot(b.v) / b.v.lengthSq();
      if (t < 0 || t > 0.5) continue;
      if (A.addScaledVector(b.v, -t).length() > 0.6 + lerp(v.fire.wide[0], v.fire.wide[1], b.big) * 0.8) continue;
      if (!m.plans.has(b)) {
        const roll = Math.random();
        m.plans.set(b, roll < 0.5 * skill ? 'dash' : roll < 0.92 * skill ? 'ward' : 'take');
      }
      const plan = m.plans.get(b);
      if (plan === 'dash' && t < 0.3 && n.dashes > 0 && n.gather < 0) {
        i.dash = true;
        i.way = [-l * m.side, c * m.side];
      } else if (plan === 'ward' && t < 0.12 + 0.16 * (1 - skill) && n.wait.ward <= 0 && n.gather < 0) {
        m.wardFor = 0.35;
      }
    }
    for (const b of m.plans.keys()) if (!this.bolts.includes(b)) m.plans.delete(b);

    const ke = lerp(1.9, 1, skill);
    m.wardFor -= dt;
    i.ward = m.wardFor > 0;

    m.bolt -= dt;
    m.wall -= dt * (me.hold > v.fire.free + 0.3 ? 6 : 1);
    if (m.wall <= 0 && n.wait.wall <= 0 && !blocked && n.hold < 0 && n.gather < 0 && n.frost < 0 && n.ward < 0 && s > 6) {
      i.on.set(n.feet.x + c * 3.4, 0, n.feet.z + l * 3.4);
      i.wall = true;
      m.wall = (8 + 7 * Math.random()) * ke;
    }

    if (m.holdFor < 0 && m.bolt <= 0 && !blocked && n.wait.bolt <= 0 && n.ward < 0 && n.gather < 0 && n.frost < 0) {
      m.holdFor = Math.random() < 0.35 + 0.2 * skill ? v.fire.free + Math.random() * v.fire.full : 0.05;
    }
    if (m.holdFor >= 0) {
      const big = this.chargeOf(Math.max(0, n.hold));
      const flight = s / lerp(v.fire.speed[0], v.fire.speed[1], big);
      const err = ((1.5 - skill) * s) / 12;
      B.copy(me.feet).addScaledVector(me.vel, flight * (0.45 + 0.55 * skill));
      i.at.set(B.x + rnd(err), this.ground(B.x, B.z) + 0.1, B.z + rnd(err));
      if (v.spark.on && m.holdFor < v.fire.free) {
        i.at.set(me.chest.x + rnd(err * 0.6), me.chest.y + rnd(err * 0.4), me.chest.z + rnd(err * 0.6));
      }
      i.bolt = n.hold < m.holdFor || (blocked && n.hold >= v.fire.free);
      if (!i.bolt || (n.hold < 0 && n.wait.bolt > 0)) {
        m.holdFor = -1;
        m.bolt = lerp(2.8, 1, skill) * (0.7 + 0.6 * Math.random());
      }
    } else {
      i.bolt = false;
    }

    m.blast -= dt;
    if (n.gather < 0) i.blast = false;
    if (m.blast <= 0 && !i.wall && n.wait.blast <= 0 && n.gather < 0 && n.ward < 0 && n.frost < 0 && s < 26) {
      i.on.set(me.feet.x + me.vel.x * 0.6 * skill, 0, me.feet.z + me.vel.z * 0.6 * skill);
      i.blast = true;
      m.blast = (7 + 5 * Math.random()) * ke;
    }

    m.frost -= dt;
    if (n.frost >= 0) {
      i.on.set(me.feet.x + me.vel.x * 0.3 * skill, 0, me.feet.z + me.vel.z * 0.3 * skill);
      i.frost = n.frost < m.frostFor;
    } else {
      i.frost = false;
      if (m.frost <= 0 && n.wait.frost <= 0 && s < v.frost.reach - 1.5 && n.gather < 0 && n.hold < 0 && n.ward < 0 && m.holdFor < 0) {
        i.on.set(me.feet.x, 0, me.feet.z);
        i.frost = true;
        m.frostFor = 0.9 + 1.2 * Math.random();
        m.frost = (5 + 5 * Math.random()) * ke;
      }
    }

    // Slide along a wall it ran into.
    m.metFor -= dt;
    const met = m.met;
    if (m.metFor > 0 && met && met.solid) {
      const tx = (n.feet.x - met.x) * met.cos - (n.feet.z - met.z) * met.sin;
      const tz = (n.feet.x - met.x) * met.sin + (n.feet.z - met.z) * met.cos;
      const side = tx < 0 ? -1 : 1;
      const along = tz < 0 ? -0.35 : 0.35;
      u = met.cos * side + met.sin * along;
      d = -met.sin * side + met.cos * along;
    }
    return [u, d];
  }

  /* ─────────────────────────── aiming ─────────────────────────── */

  /** Distance along `dir` from `origin` to the world (ground or masonry), capped at `max`. */
  private aimPoint(origin: THREE.Vector3, dir: THREE.Vector3, max: number, out: THREE.Vector3): number {
    let best = max;
    const hit = this.rigid?.raycast(origin, dir, max);
    if (hit) best = hit.distance;
    const step = 0.6;
    let prev = 0;
    for (let t = step; t <= best + 1e-6; t += step) {
      const x = origin.x + dir.x * t;
      const z = origin.z + dir.z * t;
      if (origin.y + dir.y * t <= this.ground(x, z)) {
        let lo = prev;
        let hi = t;
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) * 0.5;
          if (origin.y + dir.y * mid <= this.ground(origin.x + dir.x * mid, origin.z + dir.z * mid)) hi = mid;
          else lo = mid;
        }
        best = Math.min(best, hi);
        break;
      }
      prev = t;
    }
    out.copy(origin).addScaledVector(dir, best);
    return best;
  }

  private coldTarget(w: Wizard, on: THREE.Vector3, reach: number, out: THREE.Vector3): THREE.Vector3 {
    const ax = on.x - w.feet.x;
    const az = on.z - w.feet.z;
    const k = Math.min(1, reach / (Math.hypot(ax, az) || 1));
    out.set(w.feet.x + ax * k, 0, w.feet.z + az * k);
    out.y = this.ground(out.x, out.z);
    return out;
  }
}

function makeWizard(who: Side): Wizard {
  return {
    who,
    hp: DUEL_RULES.health,
    feet: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    yaw: 0,
    grounded: true,
    vy: 0,
    airJumps: 1,
    asked: 0,
    hang: false,
    tip: new THREE.Vector3(),
    chest: new THREE.Vector3(),
    wait: { bolt: 0, blast: 0, dash: 0, ward: 0, frost: 0, wall: 0 },
    gather: -1,
    circle: new THREE.Vector3(),
    ward: -1,
    dash: 0,
    dashWay: [0, 0],
    dashUp: 0,
    dashFar: DUEL_RULES.dash.far,
    dashes: DUEL_RULES.dash.charges,
    kick: 0,
    sparked: 0,
    dead: false,
    hold: -1,
    frost: -1,
    cold: new THREE.Vector3(),
    chilled: 0,
    sealed: 0,
    mark: 0,
    wants: {
      bolt: false, ward: false, blast: false, frost: false, wall: false, dash: false, up: false,
      at: new THREE.Vector3(), on: new THREE.Vector3(), way: [0, 0],
    },
  };
}

function makeWall(scene: THREE.Scene, seed: number): Wall {
  const group = new THREE.Group();
  const slabs: Wall['slabs'] = [];
  const count = 5;
  const wide = DUEL_RULES.wall.wide;
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * 2 - 1;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(wide / count + 0.06, 1, DUEL_RULES.wall.thick),
      new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.92, metalness: 0.02 })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    slabs.push({ mesh, x: t * (wide / 2 - wide / count / 2), h: 1, delay: Math.abs(t) * 0.13 + 0.01 * ((seed + i) % 3) });
  }
  group.visible = false;
  scene.add(group);
  return {
    on: false, solid: false, x: 0, z: 0, yaw: 0, cos: 1, sin: 0,
    base: 0, top: 0, t: 0, hp: 0, state: 'up', ft: 0, from: 1, group, slabs,
  };
}

function makeShield(scene: THREE.Scene, colour: string): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 6),
    new THREE.MeshBasicMaterial({
      color: colour, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    })
  );
  mesh.visible = false;
  mesh.renderOrder = 9;
  scene.add(mesh);
  return mesh;
}

function makeChargeBall(scene: THREE.Scene): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshBasicMaterial({
      color: 0xff8a2c, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}
