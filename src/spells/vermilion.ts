import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';

/** 朱砂追魂 · Vermilion — the registry's colour for the spell. */
const COLOUR = '#ff3b2f';
/** Eleven lights before the short wait. */
const MAX_LIGHTS = 11;
/** The wait that follows the eleventh press. */
const WAIT = 0.55;
const DART_SPEED = 30;
/** How hard a light turns after its target, in blend per second. */
const DART_TURN = 9;
const DART_LIFE = 5;
const DART_DAMAGE = 9;
const HIT_RADIUS = 1.1;
/** How far the gathered lights circle the staff tip. */
const ORBIT_RADIUS = 0.85;

interface Dart {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Where it was aimed, when nothing is being fought. */
  aim: THREE.Vector3;
  age: number;
  mesh: THREE.Mesh;
}

/**
 * 朱砂追魂 · Vermilion.
 *
 * Every press adds one small red light over the staff. The eleventh starts a
 * short wait — presses during it are ignored — and then they all go after the
 * target at once, each turning after it and bursting on contact.
 *
 * The game hands the live target in once with `setTarget` (the boss, or the
 * duel foe). Without one, they go after the point they were aimed at.
 *
 * The lights are the wizard's own magic, so they fly on real time and keep
 * going after the spell is put away.
 */
export class VermilionSpell implements Spell {
  readonly key: SpellKey = 'vermilion';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly free: THREE.Mesh[] = [];
  /** Gathered lights, circling the staff until the wait runs out. */
  private readonly lights: THREE.Mesh[] = [];
  private readonly darts: Dart[] = [];
  private waiting = 0;
  private spin = 0;
  private target: (() => THREE.Vector3 | null) | null = null;

  private readonly tmp = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {}

  /** The boss, or whatever the current mode is fighting; `null` when nothing is. */
  setTarget(provider: (() => THREE.Vector3 | null) | null): void {
    this.target = provider;
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    this.spin += realDt * 2.4;
    this.orbit(inp.origin);
    if (this.waiting > 0) {
      // The short wait before they go: presses are ignored.
      this.waiting -= realDt;
      if (this.waiting <= 0) this.launch(ctx, inp);
      this.charge = 1;
      return;
    }
    if (inp.pressed) this.addLight(ctx, inp.origin);
    this.charge = this.lights.length / MAX_LIGHTS;
  }

  update(ctx: SpellContext, _worldDt: number, realDt: number): void {
    if (this.darts.length === 0) return;
    const live = this.target?.() ?? null;
    for (let i = this.darts.length - 1; i >= 0; i--) {
      const dart = this.darts[i];
      dart.age += realDt;
      this.tmp.copy(live ?? dart.aim).sub(dart.pos);
      const dist = this.tmp.length();
      if (dist < HIT_RADIUS) {
        ctx.hitBoss(dart.pos.clone(), DART_DAMAGE);
        ctx.vfx.burst(dart.pos, COLOUR, 9, 7, 0.26);
        ctx.combatFx.spawnImpact(dart.pos, COLOUR, 0.5);
        this.retire(i);
        continue;
      }
      if (dart.age > DART_LIFE || dart.pos.y < ctx.terrain.heightAt(dart.pos.x, dart.pos.z)) {
        ctx.vfx.burst(dart.pos, COLOUR, 4, 3.5, 0.16);
        this.retire(i);
        continue;
      }
      this.tmp.divideScalar(dist);
      dart.vel.normalize().lerp(this.tmp, Math.min(1, DART_TURN * realDt));
      if (dart.vel.lengthSq() < 1e-6) dart.vel.copy(this.tmp);
      dart.vel.normalize().multiplyScalar(DART_SPEED);
      dart.pos.addScaledVector(dart.vel, realDt);
      dart.mesh.position.copy(dart.pos);
      ctx.vfx.spawn(dart.pos.x, dart.pos.y, dart.pos.z, 0, 0, 0, COLOUR, 0.28, 0.18, 0.02, 0);
    }
  }

  /** Deselected, or the world was reset: lights not yet launched are put away; lights in the air go on. */
  reset(): void {
    this.waiting = 0;
    for (const mesh of this.lights) {
      mesh.visible = false;
      this.free.push(mesh);
    }
    this.lights.length = 0;
    this.charge = 0;
    this.worldPace = 1;
    this.timeMode = 'run';
  }

  private addLight(ctx: SpellContext, tip: THREE.Vector3): void {
    const mesh = this.free.pop() ?? this.makeLight();
    mesh.visible = true;
    mesh.position.copy(tip);
    this.lights.push(mesh);
    ctx.sound.wake();
    ctx.sound.playSwordHum(900 - this.lights.length * 22);
    ctx.vfx.burst(tip, COLOUR, 5, 3.5, 0.2);
    if (this.lights.length >= MAX_LIGHTS) this.waiting = WAIT;
  }

  private orbit(tip: THREE.Vector3): void {
    const n = this.lights.length;
    for (let i = 0; i < n; i++) {
      const a = this.spin + (i / n) * Math.PI * 2;
      this.lights[i].position.set(
        tip.x + Math.cos(a) * ORBIT_RADIUS,
        tip.y + 0.12 + Math.sin(a * 2) * 0.22,
        tip.z + Math.sin(a) * ORBIT_RADIUS
      );
    }
  }

  private launch(ctx: SpellContext, inp: CastInput): void {
    this.waiting = 0;
    for (const mesh of this.lights) {
      // Each one leaves the staff the way it was circling.
      this.tmp.copy(mesh.position).sub(inp.origin);
      if (this.tmp.lengthSq() < 1e-4) this.tmp.set(0, 1, 0);
      this.tmp.normalize();
      this.darts.push({
        pos: mesh.position.clone(),
        vel: this.tmp.clone().multiplyScalar(DART_SPEED),
        aim: inp.aim.clone(),
        age: 0,
        mesh,
      });
    }
    this.lights.length = 0;
    ctx.prodVfx.spawnForwardWave(inp.origin, inp.aim, COLOUR);
    ctx.sound.playSwordHum(360);
    ctx.callout('朱砂追魂 · Vermilion', COLOUR);
  }

  private retire(i: number): void {
    const dart = this.darts[i];
    dart.mesh.visible = false;
    this.free.push(dart.mesh);
    this.darts.splice(i, 1);
  }

  private makeLight(): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.13, 1),
      new THREE.MeshBasicMaterial({ color: COLOUR })
    );
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }
}
