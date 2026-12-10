import * as THREE from 'three';
import type { RigidBody } from '../physics/rigid';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';

/** 地脉石柱 · Earth — the registry's colour for the spell. */
const COLOUR = '#d9933f';
const MAX_CIRCLES = 6;
/** Two circles this close are the same spot. */
const SPACING = 3.4;
const CIRCLE_RADIUS = 1.5;
/** How far over the ground the eye reaches. */
const RAY_REACH = 70;
/** How long a pillar takes to come up out of its circle. */
const RISE_TIME = 0.45;
const CHASE_SPEED = 13;
const HIT_RADIUS = 1.9;
const PILLAR_DAMAGE = 26;
/** How long a pillar stands before it crumbles. */
const PILLAR_LIFE = 7;
/** Velocity a pillar was never asked for: something else has broken it. */
const BREAK_SPEED = 5;
/** Spin (squared) a pillar was never asked for: something else has broken it. */
const BREAK_SPIN = 9;
const CRUMBLE_TIME = 0.7;
const PILLAR_HALF = new THREE.Vector3(0.62, 1.7, 0.62);
const PILLAR_HEIGHT = PILLAR_HALF.y * 2;
const PILLAR_MASS = Math.max(0.4, PILLAR_HALF.x * PILLAR_HALF.y * PILLAR_HALF.z * 8 * 2.4);

interface Circle {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
}

interface Pillar {
  body: RigidBody;
  mesh: THREE.Mesh;
  age: number;
  rise: number;
  /** It has hit, or been broken: it only crumbles now. */
  spent: boolean;
  crumble: number;
  /** The velocity the spell last gave it, to tell a blow from the outside. */
  lastVel: THREE.Vector3;
}

/**
 * 地脉石柱 · Earth.
 *
 * Hold and look over the ground: every distinct spot the eye crosses drops a
 * circle. Let go and a pillar of rock comes up out of each circle, then goes
 * after the target; with no target it stands where it rose. A pillar that
 * reaches the target bursts on it.
 *
 * The game hands the live target in once with `setTarget` (the boss, or the
 * duel foe). Without one, the pillars stay where they rose.
 *
 * Pillars are real rigid bodies, appended to `ctx.rigid.bodies`, so anything
 * that blasts, cleaves or crushes the world breaks them too: a pillar that is
 * thrown or spun by something the spell never asked for crumbles where it is.
 * The spell draws its own rock mesh for each one, because the structure
 * renderer's instance count is fixed when the world is built.
 */
export class EarthSpell implements Spell {
  readonly key: SpellKey = 'earth';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly circlePool: THREE.Mesh[] = [];
  private readonly circles: Circle[] = [];
  private readonly preview: THREE.Mesh;
  private readonly pillarPool: THREE.Mesh[] = [];
  private readonly pillars: Pillar[] = [];
  /** Pillar bodies that are done, waiting to be raised again. */
  private readonly spare: RigidBody[] = [];
  private drawing = false;
  private target: (() => THREE.Vector3 | null) | null = null;

  private readonly spot = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    this.preview = this.makeCircle(0.45);
    this.preview.visible = false;
  }

  /** The boss, or whatever the current mode is fighting; `null` when nothing is. */
  setTarget(provider: (() => THREE.Vector3 | null) | null): void {
    this.target = provider;
  }

  step(ctx: SpellContext, _realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.pressed) {
      ctx.sound.wake();
      this.drawing = true;
    }
    if (this.drawing && inp.held) this.mark(ctx, inp);
    if (inp.released && this.drawing) {
      this.drawing = false;
      this.preview.visible = false;
      if (this.circles.length > 0) this.raiseAll(ctx);
    }
    this.charge = this.circles.length / MAX_CIRCLES;
  }

  update(ctx: SpellContext, _worldDt: number, realDt: number): void {
    if (this.pillars.length === 0) return;
    const live = this.target?.() ?? null;
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const pillar = this.pillars[i];
      // The world was rebuilt under it: the body is gone.
      if (ctx.rigid.bodies[pillar.body.id] !== pillar.body) {
        this.drop(i);
        continue;
      }
      pillar.age += realDt;

      if (pillar.rise < 1) {
        pillar.rise = Math.min(1, pillar.rise + realDt / RISE_TIME);
        const foot = pillar.body.pos.y - PILLAR_HALF.y;
        ctx.vfx.spawn(
          pillar.body.pos.x + (Math.random() - 0.5) * 1.3,
          foot + 0.1,
          pillar.body.pos.z + (Math.random() - 0.5) * 1.3,
          0, 2.2, 0, COLOUR, 0.5, 0.3, 0.05, -3
        );
      }

      if (!pillar.spent) {
        const struck =
          pillar.body.captured ||
          pillar.body.angVel.lengthSq() > BREAK_SPIN ||
          pillar.body.vel.distanceTo(pillar.lastVel) > BREAK_SPEED;
        if (struck || pillar.age > PILLAR_LIFE) {
          this.breakPillar(ctx, pillar);
        } else if (pillar.rise >= 1) {
          if (live) this.chase(ctx, pillar, live);
          else {
            // No target: it stands where it rose.
            pillar.body.vel.x = 0;
            pillar.body.vel.z = 0;
            pillar.lastVel.copy(pillar.body.vel);
          }
        }
      } else {
        pillar.crumble -= realDt;
        if (pillar.crumble <= 0) {
          this.retire(ctx, i);
          continue;
        }
      }

      pillar.mesh.position.copy(pillar.body.pos);
      pillar.mesh.quaternion.copy(pillar.body.rot);
      if (pillar.rise < 1) pillar.mesh.position.y -= (1 - pillar.rise) * PILLAR_HEIGHT;
    }
  }

  /** Deselected, or the world was reset: circles not yet raised are put away; pillars already up go on. */
  reset(): void {
    this.drawing = false;
    this.preview.visible = false;
    for (const circle of this.circles) {
      circle.mesh.visible = false;
      this.circlePool.push(circle.mesh);
    }
    this.circles.length = 0;
    this.charge = 0;
    this.worldPace = 1;
    this.timeMode = 'run';
  }

  private mark(ctx: SpellContext, inp: CastInput): void {
    const found = this.groundSpot(ctx, ctx.camera.position, inp.aimDir, this.spot);
    const full = this.circles.length >= MAX_CIRCLES;
    this.preview.visible = found && !full;
    if (!found) return;
    this.preview.position.set(this.spot.x, this.spot.y + 0.07, this.spot.z);
    if (full) return;
    for (const circle of this.circles) {
      if (circle.pos.distanceToSquared(this.spot) < SPACING * SPACING) return;
    }
    const mesh = this.circlePool.pop() ?? this.makeCircle(0.85);
    mesh.visible = true;
    mesh.position.set(this.spot.x, this.spot.y + 0.07, this.spot.z);
    this.circles.push({ pos: this.spot.clone(), mesh });
    ctx.vfx.burst(this.spot, COLOUR, 6, 4, 0.2);
    ctx.sound.playSwordHum(300 + this.circles.length * 45);
  }

  /** Walk the eye's ray down to the land. */
  private groundSpot(ctx: SpellContext, origin: THREE.Vector3, dir: THREE.Vector3, out: THREE.Vector3): boolean {
    if (origin.y < ctx.terrain.heightAt(origin.x, origin.z)) return false;
    const step = 1.2;
    let before = 0;
    for (let t = step; t <= RAY_REACH; t += step) {
      const above = origin.y + dir.y * t - ctx.terrain.heightAt(origin.x + dir.x * t, origin.z + dir.z * t);
      if (above < 0) {
        let lo = before;
        let hi = t;
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) * 0.5;
          const h = origin.y + dir.y * mid - ctx.terrain.heightAt(origin.x + dir.x * mid, origin.z + dir.z * mid);
          if (h < 0) hi = mid;
          else lo = mid;
        }
        out.set(origin.x + dir.x * hi, 0, origin.z + dir.z * hi);
        out.y = ctx.terrain.heightAt(out.x, out.z);
        return true;
      }
      before = t;
    }
    return false;
  }

  private raiseAll(ctx: SpellContext): void {
    for (const circle of this.circles) {
      circle.mesh.visible = false;
      this.circlePool.push(circle.mesh);
      this.raise(ctx, circle.pos);
    }
    this.circles.length = 0;
    ctx.callout('地脉石柱 · Earth', COLOUR);
  }

  private raise(ctx: SpellContext, at: THREE.Vector3): void {
    const ground = ctx.terrain.heightAt(at.x, at.z);
    const body = this.takeBody(ctx);
    body.pos.set(at.x, ground + PILLAR_HALF.y, at.z);
    body.rot.identity();
    body.vel.set(0, 0, 0);
    body.angVel.set(0, 0, 0);
    body.fixed = false;
    body.asleep = false;
    body.sleepTimer = 0;
    body.captured = false;

    const mesh = this.pillarPool.pop() ?? this.makePillar();
    mesh.visible = true;
    mesh.position.set(at.x, ground, at.z);
    this.pillars.push({ body, mesh, age: 0, rise: 0, spent: false, crumble: 0, lastVel: new THREE.Vector3() });
    ctx.vfx.burst(at, COLOUR, 14, 7, 0.3);
  }

  private chase(ctx: SpellContext, pillar: Pillar, at: THREE.Vector3): void {
    this.tmp.copy(at).sub(pillar.body.pos);
    const dist = this.tmp.length();
    if (dist < HIT_RADIUS) {
      this.strike(ctx, pillar);
      return;
    }
    this.tmp.multiplyScalar(CHASE_SPEED / dist);
    pillar.body.asleep = false;
    pillar.body.sleepTimer = 0;
    pillar.body.vel.copy(this.tmp);
    pillar.lastVel.copy(this.tmp);
  }

  private strike(ctx: SpellContext, pillar: Pillar): void {
    const at = pillar.body.pos.clone();
    ctx.hitBoss(at, PILLAR_DAMAGE);
    ctx.rigid.blast(at, 3.4, 9);
    ctx.vfx.burst(at, COLOUR, 24, 11, 0.4);
    ctx.combatFx.spawnImpact(at, COLOUR, 1.1);
    ctx.sound.playExplosion(false);
    pillar.spent = true;
    pillar.crumble = 0.25;
    pillar.body.vel.multiplyScalar(0.2);
    pillar.lastVel.copy(pillar.body.vel);
  }

  private breakPillar(ctx: SpellContext, pillar: Pillar): void {
    pillar.spent = true;
    pillar.crumble = CRUMBLE_TIME;
    ctx.vfx.burst(pillar.body.pos, COLOUR, 12, 6, 0.3);
  }

  private retire(ctx: SpellContext, i: number): void {
    const pillar = this.pillars[i];
    ctx.vfx.burst(pillar.body.pos, COLOUR, 16, 6, 0.34);
    // A body something else is holding (Gather) is left to it, not taken back.
    if (!pillar.body.captured) {
      pillar.body.fixed = true;
      pillar.body.asleep = true;
      pillar.body.vel.set(0, 0, 0);
      pillar.body.angVel.set(0, 0, 0);
      pillar.body.pos.set(0, -500, 0);
      this.spare.push(pillar.body);
    }
    this.drop(i);
  }

  private drop(i: number): void {
    const pillar = this.pillars[i];
    pillar.mesh.visible = false;
    this.pillarPool.push(pillar.mesh);
    this.pillars.splice(i, 1);
  }

  private takeBody(ctx: SpellContext): RigidBody {
    while (this.spare.length > 0) {
      const body = this.spare.pop();
      if (body && ctx.rigid.bodies[body.id] === body) return body;
    }
    const body: RigidBody = {
      id: ctx.rigid.bodies.length,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Quaternion(),
      angVel: new THREE.Vector3(),
      half: PILLAR_HALF.clone(),
      radius: PILLAR_HALF.length(),
      mass: PILLAR_MASS,
      invMass: 1 / PILLAR_MASS,
      fixed: false,
      asleep: false,
      sleepTimer: 0,
      color: new THREE.Color(COLOUR),
      kind: 'stone',
      captured: false,
      label: 'earth-pillar',
    };
    ctx.rigid.bodies.push(body);
    return body;
  }

  private makeCircle(opacity: number): THREE.Mesh {
    const geo = new THREE.RingGeometry(CIRCLE_RADIUS * 0.82, CIRCLE_RADIUS, 40);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: COLOUR,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(mesh);
    return mesh;
  }

  private makePillar(): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(PILLAR_HALF.x * 0.78, PILLAR_HALF.x * 1.15, PILLAR_HEIGHT, 6),
      new THREE.MeshStandardMaterial({ color: '#8f7254', roughness: 0.92, metalness: 0.05, flatShading: true })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }
}
