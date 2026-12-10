import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';

/** 星宿剑阵 · Constellation — the registry's colour for the spell. */
const COLOUR = '#c9a8ff';
const MAX_SHOTS = 12;
/** How many shots may be in the air at once; the oldest goes when a volley overflows. */
const SHOT_POOL = 24;
const SHOT_SPEED = 26;
/** How hard a shot turns after its target, in blend per second. */
const SHOT_TURN = 7;
const SHOT_LIFE = 5.5;
const SHOT_DAMAGE = 10;
const HIT_RADIUS = 1.2;
/** How far in front of the eye a circle is written. */
const GLYPH_REACH = 3.4;
/** The pen only moves when the view turns at least this far (radians). */
const SEG_MIN = 0.012;
/** A kink sharper than this is a wobble, not the pen turning. */
const TURN_NOISE = 0.9;
/** A circle has to span at least this much of the view to count. */
const MIN_EXTENT = 0.07;
const FULL_TURN = Math.PI * 2;
/** Near the zenith and the nadir the view's yaw is meaningless; the pen rests there. */
const POLE = 1.35;

const Z_AXIS = new THREE.Vector3(0, 0, 1);

interface Glyph {
  dir: THREE.Vector3;
  mesh: THREE.Mesh;
}

interface Shot {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Where it was aimed, when nothing is being fought. */
  aim: THREE.Vector3;
  age: number;
  mesh: THREE.Mesh;
}

/**
 * 星宿剑阵 · Constellation.
 *
 * Hold and draw circles in the air: the pen is the view, and a circle closes
 * when the view has turned all the way round once. Every closed circle is
 * written in the air where it was drawn and queues one shot. Let go and they
 * all fire at once; each shot turns after the current target and bursts on
 * contact.
 *
 * The game hands the live target in once with `setTarget` (the boss, or the
 * duel foe). Without one, shots turn after the point they were aimed at.
 *
 * Shots are the wizard's own magic, so they fly on real time and keep going
 * after the spell is put away.
 */
export class ConstellationSpell implements Spell {
  readonly key: SpellKey = 'constellation';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly freeGlyphs: THREE.Mesh[] = [];
  private readonly freeShots: THREE.Mesh[] = [];
  private readonly glyphs: Glyph[] = [];
  private readonly shots: Shot[] = [];
  private target: (() => THREE.Vector3 | null) | null = null;

  // The pen: where the view has been since the last circle closed.
  private drawing = false;
  private hasPen = false;
  private hasHeading = false;
  private rawYaw = 0;
  private penYaw = 0;
  private penPitch = 0;
  private heading = 0;
  private turn = 0;
  private sumX = 0;
  private sumY = 0;
  private samples = 0;
  private minX = 0;
  private maxX = 0;
  private minY = 0;
  private maxY = 0;

  private readonly tmp = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {}

  /** The boss, or whatever the current mode is fighting; `null` when nothing is. */
  setTarget(provider: (() => THREE.Vector3 | null) | null): void {
    this.target = provider;
  }

  step(ctx: SpellContext, _realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.pressed) {
      ctx.sound.wake();
      this.drawing = true;
      this.hasPen = false;
    }
    if (this.drawing && inp.held) this.draw(ctx, inp);
    if (inp.released && this.drawing) {
      this.drawing = false;
      this.hasPen = false;
      if (this.glyphs.length > 0) this.fire(ctx, inp);
    }
    this.charge = this.glyphs.length / MAX_SHOTS;
  }

  update(ctx: SpellContext, _worldDt: number, realDt: number): void {
    if (this.shots.length === 0) return;
    const live = this.target?.() ?? null;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      shot.age += realDt;
      this.tmp.copy(live ?? shot.aim).sub(shot.pos);
      const dist = this.tmp.length();
      if (dist < HIT_RADIUS) {
        ctx.hitBoss(shot.pos.clone(), SHOT_DAMAGE);
        ctx.vfx.burst(shot.pos, COLOUR, 10, 8, 0.28);
        ctx.combatFx.spawnImpact(shot.pos, COLOUR, 0.55);
        this.retire(i);
        continue;
      }
      if (shot.age > SHOT_LIFE || shot.pos.y < ctx.terrain.heightAt(shot.pos.x, shot.pos.z)) {
        ctx.vfx.burst(shot.pos, COLOUR, 5, 4, 0.18);
        this.retire(i);
        continue;
      }
      this.tmp.divideScalar(dist);
      shot.vel.normalize().lerp(this.tmp, Math.min(1, SHOT_TURN * realDt));
      if (shot.vel.lengthSq() < 1e-6) shot.vel.copy(this.tmp);
      shot.vel.normalize().multiplyScalar(SHOT_SPEED);
      shot.pos.addScaledVector(shot.vel, realDt);
      shot.mesh.position.copy(shot.pos);
      ctx.vfx.spawn(shot.pos.x, shot.pos.y, shot.pos.z, 0, 0, 0, COLOUR, 0.3, 0.2, 0.02, 0);
    }
  }

  /** Deselected, or the world was reset: circles not yet fired are put away; shots in the air fly on. */
  reset(): void {
    this.drawing = false;
    this.hasPen = false;
    for (const glyph of this.glyphs) {
      glyph.mesh.visible = false;
      this.freeGlyphs.push(glyph.mesh);
    }
    this.glyphs.length = 0;
    this.charge = 0;
    this.worldPace = 1;
    this.timeMode = 'run';
  }

  private draw(ctx: SpellContext, inp: CastInput): void {
    const pitch = Math.asin(THREE.MathUtils.clamp(inp.aimDir.y, -1, 1));
    if (Math.abs(pitch) > POLE) return;
    const raw = Math.atan2(inp.aimDir.x, inp.aimDir.z);
    if (!this.hasPen) {
      this.rawYaw = raw;
      this.penYaw = raw;
      this.penPitch = pitch;
      this.hasPen = true;
      this.hasHeading = false;
      this.turn = 0;
      this.sumX = 0;
      this.sumY = 0;
      this.samples = 0;
      this.minX = this.maxX = raw;
      this.minY = this.maxY = pitch;
      return;
    }

    // The yaw wraps; the pen keeps walking the short way round.
    let dYaw = raw - this.rawYaw;
    if (dYaw > Math.PI) dYaw -= FULL_TURN;
    else if (dYaw < -Math.PI) dYaw += FULL_TURN;
    const nextYaw = this.penYaw + dYaw;
    const dx = nextYaw - this.penYaw;
    const dy = pitch - this.penPitch;
    if (Math.hypot(dx, dy) < SEG_MIN) return;

    this.rawYaw = raw;
    this.penYaw = nextYaw;
    this.penPitch = pitch;

    // A closed loop turns its heading through a full circle.
    const heading = Math.atan2(dy, dx);
    if (this.hasHeading) {
      let turned = heading - this.heading;
      if (turned > Math.PI) turned -= FULL_TURN;
      else if (turned < -Math.PI) turned += FULL_TURN;
      if (Math.abs(turned) < TURN_NOISE) this.turn += turned;
    }
    this.heading = heading;
    this.hasHeading = true;

    this.sumX += nextYaw;
    this.sumY += pitch;
    this.samples++;
    if (nextYaw < this.minX) this.minX = nextYaw;
    if (nextYaw > this.maxX) this.maxX = nextYaw;
    if (pitch < this.minY) this.minY = pitch;
    if (pitch > this.maxY) this.maxY = pitch;

    const extent = Math.max(this.maxX - this.minX, this.maxY - this.minY);
    if (Math.abs(this.turn) >= FULL_TURN && extent >= MIN_EXTENT) this.closeCircle(ctx, inp);
  }

  private closeCircle(ctx: SpellContext, inp: CastInput): void {
    const yaw = this.sumX / this.samples;
    const pitch = this.sumY / this.samples;
    const dir = new THREE.Vector3(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch)
    );
    // The next circle starts a fresh stroke.
    this.hasPen = false;
    if (this.glyphs.length >= MAX_SHOTS) return;

    const mesh = this.freeGlyphs.pop() ?? this.makeGlyph();
    mesh.visible = true;
    this.eye.copy(ctx.camera.position);
    mesh.position.copy(this.eye).addScaledVector(dir, GLYPH_REACH);
    mesh.quaternion.setFromUnitVectors(Z_AXIS, dir);
    this.glyphs.push({ dir, mesh });
    ctx.vfx.burst(mesh.position, COLOUR, 8, 5, 0.22);
    ctx.vfx.spawn(inp.origin.x, inp.origin.y, inp.origin.z, 0, 1.5, 0, COLOUR, 0.4, 0.3, 0.02, 0);
    ctx.sound.playSwordHum(640 + this.glyphs.length * 40);
  }

  private fire(ctx: SpellContext, inp: CastInput): void {
    for (const glyph of this.glyphs) {
      if (this.shots.length >= SHOT_POOL) this.retire(0);
      const mesh = this.freeShots.pop() ?? this.makeShot();
      mesh.visible = true;
      mesh.position.copy(glyph.mesh.position);
      this.shots.push({
        pos: glyph.mesh.position.clone(),
        vel: glyph.dir.clone().multiplyScalar(SHOT_SPEED),
        aim: inp.aim.clone(),
        age: 0,
        mesh,
      });
      glyph.mesh.visible = false;
      this.freeGlyphs.push(glyph.mesh);
    }
    this.glyphs.length = 0;
    ctx.prodVfx.spawnForwardWave(inp.origin, inp.aim, COLOUR);
    ctx.sound.playSwordHum(420);
    ctx.callout('星宿剑阵 · Constellation', COLOUR);
  }

  private retire(i: number): void {
    const shot = this.shots[i];
    shot.mesh.visible = false;
    this.freeShots.push(shot.mesh);
    this.shots.splice(i, 1);
  }

  private makeGlyph(): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.5, 40),
      new THREE.MeshBasicMaterial({
        color: COLOUR,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(mesh);
    return mesh;
  }

  private makeShot(): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: '#f3e9ff' })
    );
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }
}
