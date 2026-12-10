import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';
import type { RigidWorld } from '../physics/rigid';
import { SPELL_MAP } from './registry';

const FIRE_COLOUR = SPELL_MAP.fire.colour;
const FROST_COLOUR = SPELL_MAP.frost.colour;
const SMITE_COLOUR = SPELL_MAP.smite.colour;
const GATHER_COLOUR = SPELL_MAP.gather.colour;
const GAZE_COLOUR = SPELL_MAP.gaze.colour;

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();

/** The aim point pulled back along the line from the staff, so a poured spell has a reach. */
function reachPoint(
  out: THREE.Vector3,
  origin: THREE.Vector3,
  aim: THREE.Vector3,
  reach: number
): THREE.Vector3 {
  out.copy(aim).sub(origin);
  const d = out.length();
  if (d > reach) out.multiplyScalar(reach / d);
  return out.add(origin);
}

/** The launch velocity that lands a projectile on `target` under a constant downward pull. */
function launchVelocity(
  out: THREE.Vector3,
  origin: THREE.Vector3,
  target: THREE.Vector3,
  speed: number,
  gravity: number
): THREE.Vector3 {
  const t = Math.max(2, origin.distanceTo(target)) / speed;
  out.copy(target).sub(origin).multiplyScalar(1 / t);
  out.y += 0.5 * gravity * t;
  return out;
}

/** A random offset in ±`spread`. */
function jitter(spread: number): number {
  return (Math.random() - 0.5) * spread;
}

// ───────────────────────────── Fire · 离火符 ─────────────────────────────

interface Bolt {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  charge: number;
  age: number;
}

const FIRE_GRAVITY = 9.5;
const FIRE_CHARGE_RATE = 0.65;
const FIRE_MAX_AGE = 8;

/**
 * Fire: hold to gather a ball at the staff tip, let go to throw it. The bolt
 * flies a real arc, bursts where it lands, sets light to the ground and
 * throws the masonry about. Landing on ice is a thermal shock.
 */
export class FireSpell implements Spell {
  readonly key: SpellKey = 'fire';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly scene: THREE.Scene;
  private readonly ball: THREE.Mesh;
  private readonly boltGeo = new THREE.SphereGeometry(1, 14, 10);
  private readonly boltMat = new THREE.MeshBasicMaterial({ color: FIRE_COLOUR });
  private readonly bolts: Bolt[] = [];
  private trail = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0xffc46b,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.ball.visible = false;
    scene.add(this.ball);
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.held || inp.pressed) {
      this.charge = Math.min(1, this.charge + realDt * FIRE_CHARGE_RATE);
      this.ball.visible = true;
      this.ball.position.copy(inp.origin);
      this.ball.scale.setScalar(0.16 + this.charge * 0.42 + Math.random() * 0.03);
      if (Math.random() < realDt * 40) {
        ctx.vfx.spawn(
          inp.origin.x + jitter(0.5),
          inp.origin.y + jitter(0.5),
          inp.origin.z + jitter(0.5),
          jitter(1.6),
          1 + Math.random() * 1.6,
          jitter(1.6),
          FIRE_COLOUR,
          0.5,
          0.18 + this.charge * 0.16,
          0.03,
          -1.5
        );
      }
      return;
    }
    if (this.charge > 0 || inp.released) {
      this.throwBolt(ctx, inp, this.charge);
      this.charge = 0;
      this.ball.visible = false;
    }
  }

  update(ctx: SpellContext, worldDt: number, _realDt: number): void {
    if (worldDt <= 0) return;
    this.trail += worldDt;
    const leaveTrail = this.trail >= 0.03;
    if (leaveTrail) this.trail = 0;

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += worldDt;
      if (b.age > FIRE_MAX_AGE) {
        this.dropBolt(i);
        continue;
      }
      b.vel.y -= FIRE_GRAVITY * worldDt;
      b.pos.addScaledVector(b.vel, worldDt);
      b.mesh.position.copy(b.pos);

      if (leaveTrail) {
        ctx.vfx.spawn(b.pos.x, b.pos.y, b.pos.z, jitter(0.6), 0.6, jitter(0.6), FIRE_COLOUR, 0.38, 0.2 + b.charge * 0.2, 0.03, 1.2);
      }

      const gy = ctx.terrain.heightAt(b.pos.x, b.pos.z);
      const hit = ctx.rigid.raycast(b.pos, tmpC.copy(b.vel).normalize(), 1.2);
      if (b.pos.y <= gy + 0.25 || hit) {
        this.burst(ctx, b.pos, b.charge);
        this.dropBolt(i);
      }
    }
  }

  reset(): void {
    this.charge = 0;
    this.ball.visible = false;
  }

  private throwBolt(ctx: SpellContext, inp: CastInput, charge: number): void {
    const vel = launchVelocity(tmpB, inp.origin, inp.aim, 34 - 8 * charge, FIRE_GRAVITY);
    const mesh = new THREE.Mesh(this.boltGeo, this.boltMat);
    mesh.position.copy(inp.origin);
    mesh.scale.setScalar(0.26 + 0.35 * charge);
    this.scene.add(mesh);
    this.bolts.push({
      mesh,
      pos: inp.origin.clone(),
      vel: vel.clone(),
      charge,
      age: 0,
    });
    ctx.prodVfx.spawnForwardWave(inp.origin, inp.aim, FIRE_COLOUR);
    ctx.sound.playSwordHum(420);
  }

  /** The bolt goes off where it lands: fire on the ground, force on the stones. */
  private burst(ctx: SpellContext, pos: THREE.Vector3, charge: number): void {
    const radius = 4.5 + charge * 5.5;
    const onIce = ctx.terrain.isFrozenAt(pos.x, pos.z);
    ctx.rigid.blast(pos, radius, 10 + charge * 16, 0.55);
    ctx.terrain.ignite(pos.x, pos.z, radius * 0.85, true);
    ctx.vfx.burst(pos, FIRE_COLOUR, 36, 13, 0.42);
    ctx.combatFx.spawnImpact(pos, FIRE_COLOUR, 1.2 + charge);
    ctx.magicArrays.spawnBurst(pos, radius * 0.8, FIRE_COLOUR, 1.1);
    ctx.sound.playExplosion(charge > 0.5);
    ctx.hitBoss(pos, 60 + charge * 110);
    if (onIce) ctx.callout('🔥❄️ 热冲击 · 冰火相激！', '#fb923c');
  }

  private dropBolt(index: number): void {
    this.scene.remove(this.bolts[index].mesh);
    this.bolts.splice(index, 1);
  }
}

// ─────────────────────────── Frost · 玄冥霜息 ───────────────────────────

const FROST_REACH = 34;
const FROST_RADIUS = 4.6;
const FROST_TICK = 0.25;
const FROST_DAMAGE = 9;

/**
 * Frost: poured for as long as the button is down. It whitens the ground,
 * puts out whatever was burning there and ices the water over. Nothing is
 * gathered, so `charge` stays at zero.
 */
export class FrostSpell implements Spell {
  readonly key: SpellKey = 'frost';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly point = new THREE.Vector3();
  private pouring = false;
  private hideSigil = false;
  private tick = 0;
  private wave = 0;

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (!inp.held) {
      if (this.pouring) {
        this.pouring = false;
        this.hideSigil = true;
      }
      return;
    }
    this.pouring = true;

    const p = reachPoint(this.point, inp.origin, inp.aim, FROST_REACH);
    ctx.terrain.freeze(p.x, p.z, FROST_RADIUS);
    ctx.vfx.showSigil(p, FROST_RADIUS, FROST_COLOUR, 0.65);

    // the breath itself: motes from the staff out to where it lands
    const motes = Math.min(4, Math.max(1, Math.round(realDt * 60)));
    for (let i = 0; i < motes; i++) {
      tmpA.copy(inp.origin).lerp(p, Math.random());
      ctx.vfx.spawn(
        tmpA.x + jitter(0.8),
        tmpA.y + jitter(0.5),
        tmpA.z + jitter(0.8),
        jitter(1.4),
        0.4 + Math.random(),
        jitter(1.4),
        FROST_COLOUR,
        0.6,
        0.24,
        0.04,
        -0.6
      );
    }

    // water ices over: a skin of white on the surface
    if (ctx.terrain.isWaterAt(p.x, p.z) && Math.random() < realDt * 24) {
      ctx.vfx.spawn(
        p.x + jitter(FROST_RADIUS * 1.6),
        p.y + 0.08,
        p.z + jitter(FROST_RADIUS * 1.6),
        0,
        0.15,
        0,
        '#ffffff',
        0.9,
        0.3,
        0.05,
        -0.15
      );
    }

    this.tick += realDt;
    if (this.tick >= FROST_TICK) {
      this.tick = 0;
      ctx.hitBoss(p, FROST_DAMAGE);
    }

    this.wave += realDt;
    if (this.wave >= 0.45) {
      this.wave = 0;
      ctx.prodVfx.spawnForwardWave(inp.origin, p, FROST_COLOUR);
    }
  }

  update(ctx: SpellContext, _worldDt: number, _realDt: number): void {
    if (this.hideSigil && !this.pouring) {
      ctx.vfx.showSigil(this.point, 1, FROST_COLOUR, 0);
      this.hideSigil = false;
    }
  }

  reset(): void {
    this.charge = 0;
    this.pouring = false;
    this.hideSigil = true;
    this.tick = 0;
    this.wave = 0;
  }
}

// ─────────────────────── Zeus's Spear · 九霄雷枪 ───────────────────────

interface Spear {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  charge: number;
  age: number;
  planted: boolean;
  fuse: number;
}

const SPEAR_GRAVITY = 6;
const SPEAR_SPEED = 48;
const SPEAR_CHARGE_RATE = 0.65;
const SPEAR_FUSE = 0.55;
const SPEAR_MAX_AGE = 8;
const SPEAR_HEAD = 3.1;
const PILLAR_HEIGHT = 45;
const PILLAR_LIFE = 0.19;

/**
 * Zeus's Spear: a spear of lightning grows over the wizard's head for as long
 * as the button is down, then is thrown where the wizard looks. It plants
 * where it lands, and the sky comes down it — harder the longer it was held.
 */
export class SmiteSpell implements Spell {
  readonly key: SpellKey = 'smite';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly scene: THREE.Scene;
  private readonly spearGeo: THREE.CylinderGeometry;
  private readonly spearMat = new THREE.MeshBasicMaterial({ color: 0x58c4ff });
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly pillarMat = new THREE.MeshBasicMaterial({
    color: 0xbfe8ff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly held: THREE.Mesh;
  private readonly spears: Spear[] = [];
  private readonly pillars: { mesh: THREE.Mesh; life: number }[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // unit length along +Z, so `lookAt` points the spear and scale.z is its length
    this.spearGeo = new THREE.CylinderGeometry(0.08, 0.14, 1, 8);
    this.spearGeo.rotateX(Math.PI / 2);

    // unit radius, standing on its base, so scale.y is the pillar's height
    this.pillarGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    this.pillarGeo.translate(0, 0.5, 0);

    this.held = new THREE.Mesh(this.spearGeo, this.spearMat);
    this.held.visible = false;
    scene.add(this.held);
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.held || inp.pressed) {
      this.charge = Math.min(1, this.charge + realDt * SPEAR_CHARGE_RATE);
      const length = 3.4 + this.charge * 2.5;
      const head = tmpA.copy(ctx.rig.playerPos);
      head.y += SPEAR_HEAD;
      this.held.visible = true;
      this.held.position.copy(head);
      this.held.scale.set(1, 1, length);
      this.held.lookAt(inp.aim);

      if (Math.random() < realDt * 45) {
        tmpB.copy(inp.aimDir).multiplyScalar(jitter(length)).add(head);
        ctx.vfx.spawn(
          tmpB.x + jitter(0.4),
          tmpB.y + jitter(0.4),
          tmpB.z + jitter(0.4),
          jitter(3),
          jitter(3),
          jitter(3),
          '#bfe8ff',
          0.25,
          0.16 + this.charge * 0.1,
          0.02,
          0
        );
      }
      return;
    }
    if (this.charge > 0 || inp.released) {
      this.throwSpear(ctx, inp, this.charge);
      this.charge = 0;
      this.held.visible = false;
    }
  }

  update(ctx: SpellContext, worldDt: number, _realDt: number): void {
    if (worldDt <= 0) return;

    for (let i = this.spears.length - 1; i >= 0; i--) {
      const s = this.spears[i];
      s.age += worldDt;
      if (s.age > SPEAR_MAX_AGE) {
        this.dropSpear(i);
        continue;
      }

      if (!s.planted) {
        s.vel.y -= SPEAR_GRAVITY * worldDt;
        s.pos.addScaledVector(s.vel, worldDt);
        s.mesh.position.copy(s.pos);
        s.mesh.lookAt(tmpA.copy(s.pos).add(s.vel));

        const gy = ctx.terrain.heightAt(s.pos.x, s.pos.z);
        const hit = ctx.rigid.raycast(s.pos, tmpB.copy(s.vel).normalize(), 1.4);
        if (s.pos.y <= gy + 0.3 || hit) {
          s.planted = true;
          s.pos.y = Math.max(gy + 0.8, s.pos.y);
          s.mesh.position.copy(s.pos);
          s.mesh.rotation.set(-Math.PI / 2, 0, 0); // stand it in the ground
          ctx.vfx.burst(s.pos, '#58c4ff', 14, 8, 0.22);
        }
      } else {
        s.fuse -= worldDt;
        if (s.fuse <= 0) {
          this.strike(ctx, s);
          this.dropSpear(i);
        }
      }
    }

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const pillar = this.pillars[i];
      pillar.life -= worldDt;
      if (pillar.life <= 0) {
        this.scene.remove(pillar.mesh);
        this.pillars.splice(i, 1);
      }
    }
  }

  reset(): void {
    this.charge = 0;
    this.held.visible = false;
  }

  private throwSpear(ctx: SpellContext, inp: CastInput, charge: number): void {
    const start = tmpA.copy(ctx.rig.playerPos);
    start.y += SPEAR_HEAD;
    const vel = launchVelocity(tmpB, start, inp.aim, SPEAR_SPEED, SPEAR_GRAVITY);

    const mesh = new THREE.Mesh(this.spearGeo, this.spearMat);
    mesh.position.copy(start);
    mesh.scale.set(1, 1, 3.4 + charge * 2.5);
    mesh.lookAt(inp.aim);
    this.scene.add(mesh);
    this.spears.push({
      mesh,
      pos: start.clone(),
      vel: vel.clone(),
      charge,
      age: 0,
      planted: false,
      fuse: SPEAR_FUSE,
    });

    ctx.prodVfx.spawnForwardWave(start, inp.aim, SMITE_COLOUR);
    ctx.sound.playThunder();
  }

  /** The sky comes down the planted spear, with far more than was called for. */
  private strike(ctx: SpellContext, s: Spear): void {
    const pillar = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    const girth = 1.5 + s.charge * 1.4;
    pillar.position.copy(s.pos);
    pillar.scale.set(girth, PILLAR_HEIGHT, girth);
    this.scene.add(pillar);
    this.pillars.push({ mesh: pillar, life: PILLAR_LIFE });

    const radius = 9 + s.charge * 8;
    ctx.terrain.digCrater(s.pos.x, s.pos.z, 3.8 + s.charge * 3.2, 0.9 + s.charge);
    ctx.rigid.blast(s.pos, radius, 18 + s.charge * 18, 0.75);
    ctx.vfx.burst(s.pos, '#4eb3ff', 52, 18, 0.45);
    ctx.combatFx.spawnImpact(s.pos, '#38bdf8', 1.7 + s.charge);
    ctx.magicArrays.spawnBurst(s.pos, radius * 0.75, SMITE_COLOUR, 1.3);
    ctx.sound.playThunder();
    ctx.sound.playExplosion(true);
    ctx.hitBoss(s.pos, 150 + s.charge * 150);
  }

  private dropSpear(index: number): void {
    this.scene.remove(this.spears[index].mesh);
    this.spears.splice(index, 1);
  }
}

// ───────────────────────── Gather · 聚岳吞日 ─────────────────────────

const GATHER_CHARGE_RATE = 0.35;
const GATHER_REACH = 60;
const GATHER_MAX = 48;
const GATHER_FALL_TIME = 0.45;

/**
 * Gather: a dark bead rises before the sun and the meadow goes up to it —
 * stones are torn off their welds and set orbiting the bead. Let go and the
 * bead falls burning: crater, fire, and everything it took thrown out.
 */
export class GatherSpell implements Spell {
  readonly key: SpellKey = 'gather';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly bead: THREE.Group;
  private readonly centre = new THREE.Vector3();
  private readonly ground = new THREE.Vector3();
  private readonly fallFrom = new THREE.Vector3();
  private readonly captured: number[] = [];
  /** The world last seen, kept so `reset()` can let go of what it holds. */
  private rigid: RigidWorld | null = null;
  private holding = false;
  private falling = false;
  private fall = 0;
  private fallCharge = 0;
  private spin = 0;

  constructor(scene: THREE.Scene) {
    this.bead = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.2, 2),
      new THREE.MeshBasicMaterial({ color: 0x120a1e })
    );
    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.32, 2),
      new THREE.MeshBasicMaterial({
        color: 0x4b3a6b,
        wireframe: true,
        transparent: true,
        opacity: 0.7,
      })
    );
    this.bead.add(core, shell);
    this.bead.visible = false;
    scene.add(this.bead);
  }

  step(ctx: SpellContext, realDt: number, worldDt: number, inp: CastInput): void {
    this.rigid = ctx.rigid;
    if (!(inp.held || inp.pressed)) {
      if (this.holding) this.release();
      return;
    }

    if (!this.holding) {
      this.holding = true;
      this.charge = 0;
      this.captured.length = 0;
    }
    this.charge = Math.min(1, this.charge + realDt * GATHER_CHARGE_RATE);

    reachPoint(this.ground, inp.origin, inp.aim, GATHER_REACH);
    this.ground.y = ctx.terrain.heightAt(this.ground.x, this.ground.z);
    this.centre.set(this.ground.x, this.ground.y + 6 + this.charge * 10, this.ground.z);

    this.bead.visible = true;
    this.bead.position.copy(this.centre);
    this.bead.scale.setScalar(1 + this.charge * 2.5);
    this.spin += realDt * 2.2;
    this.bead.rotation.y = this.spin;

    const pullRadius = 24 + this.charge * 22;
    this.drawIn(ctx, pullRadius, worldDt);

    // the meadow itself goes up to it
    if (Math.random() < realDt * 30) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * pullRadius * 0.7;
      const x = this.ground.x + Math.cos(a) * r;
      const z = this.ground.z + Math.sin(a) * r;
      const y = ctx.terrain.heightAt(x, z) + 0.2;
      const dx = this.centre.x - x;
      const dy = this.centre.y - y;
      const dz = this.centre.z - z;
      const d = Math.hypot(dx, dy, dz) || 1;
      ctx.vfx.spawn(x, y, z, (dx / d) * 9, (dy / d) * 9, (dz / d) * 9, GATHER_COLOUR, 0.9, 0.22, 0.04, 0);
    }
  }

  update(ctx: SpellContext, worldDt: number, _realDt: number): void {
    this.rigid = ctx.rigid;
    if (!this.falling || worldDt <= 0) return;

    this.fall += worldDt;
    const t = Math.min(1, this.fall / GATHER_FALL_TIME);
    const floor = ctx.terrain.heightAt(this.fallFrom.x, this.fallFrom.z);
    const y = this.fallFrom.y + (floor - this.fallFrom.y) * t * t;
    this.bead.position.set(this.fallFrom.x, y, this.fallFrom.z);
    this.spin += worldDt * 9;
    this.bead.rotation.y = this.spin;

    // it falls burning
    ctx.vfx.spawn(
      this.fallFrom.x + jitter(1.4),
      y + jitter(1.4),
      this.fallFrom.z + jitter(1.4),
      jitter(2),
      3 + Math.random() * 3,
      jitter(2),
      '#ff7a1c',
      0.5,
      0.5 + this.fallCharge * 0.4,
      0.05,
      1
    );

    this.orbit(worldDt);
    if (t >= 1) this.impact(ctx);
  }

  reset(): void {
    this.letGo();
    this.holding = false;
    this.falling = false;
    this.charge = 0;
    this.bead.visible = false;
  }

  /** Capture what stands near, tear it off its welds and set it circling the bead. */
  private drawIn(ctx: SpellContext, pullRadius: number, dt: number): void {
    const rigid = ctx.rigid;
    for (let i = 0; i < rigid.bodies.length; i++) {
      const b = rigid.bodies[i];
      if (b.fixed || b.captured) continue;
      if (this.captured.length >= GATHER_MAX) break;
      if (b.pos.distanceTo(this.ground) > pullRadius) continue;
      if (Math.random() < dt * 4.5) this.capture(rigid, i);
    }
    this.orbit(dt);
  }

  private capture(rigid: RigidWorld, index: number): void {
    const b = rigid.bodies[index];
    b.captured = true;
    b.asleep = false;
    b.sleepTimer = 0;
    this.captured.push(index);
    for (let w = 0; w < rigid.welds.length; w++) {
      const weld = rigid.welds[w];
      if (weld.broken || (weld.a !== index && weld.b !== index)) continue;
      weld.broken = true;
      rigid.breakOrder.push(w); // so Time can mend it again
    }
  }

  private orbit(dt: number): void {
    const rigid = this.rigid;
    if (!rigid || dt <= 0) return;
    for (const id of this.captured) {
      const b = rigid.bodies[id];
      if (!b) continue;
      const a = id * 0.9 + this.charge * 6 + this.spin * 0.4;
      const r = 1.6 + (id % 5) * 0.45;
      tmpA.set(
        this.bead.position.x + Math.cos(a) * r,
        this.bead.position.y + Math.sin(a * 0.7) * 1.4,
        this.bead.position.z + Math.sin(a) * r
      );
      b.pos.lerp(tmpA, Math.min(1, dt * 4));
      b.vel.set(0, 0, 0);
      b.asleep = false;
    }
  }

  private release(): void {
    this.holding = false;
    this.falling = true;
    this.fall = 0;
    this.fallCharge = this.charge;
    this.fallFrom.copy(this.centre);
    this.charge = 0;
  }

  private impact(ctx: SpellContext): void {
    this.falling = false;
    this.bead.visible = false;
    const charge = this.fallCharge;
    const p = tmpB.set(
      this.fallFrom.x,
      ctx.terrain.heightAt(this.fallFrom.x, this.fallFrom.z),
      this.fallFrom.z
    );

    const rigid = ctx.rigid;
    for (const id of this.captured) {
      const b = rigid.bodies[id];
      if (!b) continue;
      b.captured = false;
      b.asleep = false;
      b.sleepTimer = 0;
      b.pos.set(p.x + jitter(4), p.y + 2 + Math.random() * 4, p.z + jitter(4));
      b.vel.set(jitter(18), 8 + Math.random() * 12, jitter(18));
      b.angVel.set(jitter(6), jitter(6), jitter(6));
    }
    this.captured.length = 0;

    const radius = 5 + charge * 4.5;
    ctx.terrain.digCrater(p.x, p.z, radius, 1.4 + charge * 1.8);
    ctx.terrain.ignite(p.x, p.z, radius * 0.8, true);
    ctx.rigid.blast(p, 12 + charge * 10, 14 + charge * 22, 0.65);
    ctx.vfx.burst(p, GATHER_COLOUR, 50, 16, 0.5);
    ctx.combatFx.spawnImpact(p, '#f1d698', 1.8 + charge);
    ctx.magicArrays.spawnBurst(p, 12 + charge * 10, GATHER_COLOUR, 1.6);
    ctx.sound.playExplosion(true);
    ctx.hitBoss(p, 180 + charge * 160);
  }

  /** Let go of everything still held, wherever it has got to. */
  private letGo(): void {
    const rigid = this.rigid;
    if (rigid) {
      for (const id of this.captured) {
        const b = rigid.bodies[id];
        if (!b) continue;
        b.captured = false;
        b.asleep = false;
        b.sleepTimer = 0;
      }
    }
    this.captured.length = 0;
  }
}

// ───────────────────────── Gaze · 千钧天眼 ─────────────────────────

const GAZE_HEIGHT = 15;
const GAZE_POWER_RATE = 0.45;
const GAZE_FIRST_BEAT = 0.42;
const GAZE_BEAT = 0.72;

/**
 * Gaze: a pair of great eyes opens over the aim point. On every beat what
 * stands under them is pressed down a storey and the ground goes with it.
 * Let go and they shut; a press too quick for the first beat is one blow.
 */
export class GazeSpell implements Spell {
  readonly key: SpellKey = 'gaze';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly eyes = new THREE.Group();
  private readonly centre = new THREE.Vector3();
  private open = false;
  private opening = 0;
  private beat = 0;
  private struck = false;
  private hideSigil = false;

  constructor(scene: THREE.Scene) {
    const irisGeo = new THREE.RingGeometry(1.4, 3.6, 32);
    const irisMat = new THREE.MeshBasicMaterial({
      color: GAZE_COLOUR,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pupilGeo = new THREE.CircleGeometry(1.35, 24);
    const pupilMat = new THREE.MeshBasicMaterial({
      color: 0x2a0505,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });

    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.z = 0.02;
      eye.add(new THREE.Mesh(irisGeo, irisMat), pupil);
      eye.position.x = side * 4.2;
      eye.scale.set(1.25, 0.72, 1); // almond
      this.eyes.add(eye);
    }
    this.eyes.visible = false;
    scene.add(this.eyes);
  }

  step(ctx: SpellContext, realDt: number, worldDt: number, inp: CastInput): void {
    if (!(inp.held || inp.pressed)) {
      if (this.open) {
        if (!this.struck) this.blow(ctx, 8); // a quick press is one blow
        this.open = false;
        this.charge = 0;
        this.hideSigil = true;
      }
      return;
    }

    if (!this.open) {
      this.open = true;
      this.struck = false;
      this.beat = 0;
      this.charge = 0;
    }
    this.charge = Math.min(1, this.charge + realDt * GAZE_POWER_RATE);

    this.centre.copy(inp.aim);
    const floor = ctx.terrain.heightAt(this.centre.x, this.centre.z);
    if (this.centre.y < floor) this.centre.y = floor;

    this.eyes.position.set(this.centre.x, this.centre.y + GAZE_HEIGHT, this.centre.z);
    this.eyes.lookAt(this.centre);

    const radius = 8 + this.charge * 10;
    ctx.vfx.showSigil(this.centre, radius, GAZE_COLOUR, 0.85);

    this.beat += worldDt;
    if (this.beat >= (this.struck ? GAZE_BEAT : GAZE_FIRST_BEAT)) {
      this.beat = 0;
      this.struck = true;
      this.blow(ctx, radius);
    }
  }

  update(ctx: SpellContext, _worldDt: number, realDt: number): void {
    this.opening += ((this.open ? 1 : 0) - this.opening) * Math.min(1, realDt * 14);
    if (this.opening < 0.02 && !this.open) {
      this.eyes.visible = false;
    } else {
      this.eyes.visible = true;
      this.eyes.scale.y = Math.max(0.03, this.opening); // the lids
    }

    if (this.hideSigil && !this.open) {
      ctx.vfx.showSigil(this.centre, 1, GAZE_COLOUR, 0);
      this.hideSigil = false;
    }
  }

  reset(): void {
    this.open = false;
    this.charge = 0;
    this.beat = 0;
    this.struck = false;
    this.hideSigil = true;
  }

  /** One beat: a storey of pressure on the stones, and the ground goes down with them. */
  private blow(ctx: SpellContext, radius: number): void {
    const p = this.centre;
    ctx.rigid.crushRegion(p, radius, 1 + this.charge * 2.5, GAZE_BEAT);
    ctx.terrain.digCrater(p.x, p.z, radius * 0.5, 0.55 + this.charge * 0.5);
    ctx.vfx.burst(p, GAZE_COLOUR, 26, 12, 0.4);
    ctx.combatFx.spawnImpact(p, GAZE_COLOUR, 1.2 + this.charge);
    ctx.magicArrays.spawnBurst(p, radius * 0.6, GAZE_COLOUR, 0.9);
    ctx.sound.playExplosion(this.charge > 0.6);
    ctx.hitBoss(p, 70 + this.charge * 70);
  }
}
