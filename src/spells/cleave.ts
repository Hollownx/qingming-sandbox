import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';

/** 虚空断山 · Cleave — the registry's colour for the spell. */
const COLOUR = '#fff1c9';
const MAX_LINES = 3;
/** The world crawls at this pace from the first click until the cut comes down. */
const SLOW_PACE = 0.08;
/** The aim has to travel this far for a press to be a drag rather than a tap. */
const DRAG_MIN = 1.4;
/** How far from the middle of a line the cut reaches. */
const CUT_REACH = 26;
/** The trench the same plane leaves across the meadow. */
const RAVINE_WIDTH = 1.7;
const RAVINE_DEPTH = 1.5;
const RAVINE_HALF_MIN = 7;
const RAVINE_HALF_MAX = 14;
const CUT_DAMAGE = 60;
const ORB_CUT_RADIUS = 15;

const X_AXIS = new THREE.Vector3(1, 0, 0);

interface CutLine {
  a: THREE.Vector3;
  b: THREE.Vector3;
}

/**
 * 虚空断山 · Cleave.
 *
 * Click to stop time (the world drops to `SLOW_PACE`), drag up to three lines
 * across the view, tap to cut. A line runs from the aim point at the press to
 * the aim point when the press ends; a tap is a press that never moved.
 *
 * Every cut is one plane through the drawn segment and the eye:
 * `rigid.cleavePlane` severs the welds it crosses and throws the upper side up
 * — with the world still crawling, the top hangs, and it comes down once the
 * cut lets time run again — and `terrain.digRavine` trenches the land where
 * that same plane meets the ground.
 *
 * The secondary button puts the spell away: queued lines go, time runs again.
 */
export class CleaveSpell implements Spell {
  readonly key: SpellKey = 'cleave';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  /** One bar per queued line, plus the line being dragged. */
  private readonly bars: THREE.Mesh[] = [];
  private readonly barMats: THREE.MeshBasicMaterial[] = [];
  private readonly queued: CutLine[] = [];
  private anchor: THREE.Vector3 | null = null;
  private dragged = false;
  private clock = 0;

  private readonly span = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly camDir = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i <= MAX_LINES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: COLOUR,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const bar = new THREE.Mesh(geo, mat);
      bar.visible = false;
      bar.frustumCulled = false;
      scene.add(bar);
      this.bars.push(bar);
      this.barMats.push(mat);
    }
  }

  step(ctx: SpellContext, _realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.secondaryPressed) {
      this.reset();
      return;
    }
    if (inp.pressed) {
      ctx.sound.wake();
      this.anchor = inp.aim.clone();
      this.dragged = false;
    }
    if (this.anchor && inp.held && inp.aim.distanceTo(this.anchor) > DRAG_MIN) this.dragged = true;
    if (inp.released && this.anchor) {
      if (this.dragged) this.queue(ctx, this.anchor, inp.aim);
      else if (this.queued.length > 0) this.cut(ctx, inp.origin);
      this.anchor = null;
      this.dragged = false;
    }
    this.charge = this.queued.length / MAX_LINES;
    this.worldPace = this.anchor !== null || this.queued.length > 0 ? SLOW_PACE : 1;
    this.draw(inp);
  }

  update(_ctx: SpellContext, _worldDt: number, realDt: number): void {
    this.clock += realDt;
    const glow = 0.62 + 0.3 * Math.sin(this.clock * 9);
    for (let i = 0; i < MAX_LINES; i++) this.barMats[i].opacity = glow;
    this.barMats[MAX_LINES].opacity = 0.55;
  }

  /** Deselected, put away, or the world was reset: nothing stays drawn and time runs again. */
  reset(): void {
    this.queued.length = 0;
    this.anchor = null;
    this.dragged = false;
    this.charge = 0;
    this.worldPace = 1;
    this.timeMode = 'run';
    for (const bar of this.bars) bar.visible = false;
  }

  private queue(ctx: SpellContext, from: THREE.Vector3, to: THREE.Vector3): void {
    if (this.queued.length >= MAX_LINES) {
      ctx.callout('三线已满 · 点按斩下 / Three lines drawn, tap to cut', COLOUR);
      return;
    }
    this.queued.push({ a: from.clone(), b: to.clone() });
    ctx.sound.playSwordHum(520 + this.queued.length * 90);
  }

  private cut(ctx: SpellContext, staffTip: THREE.Vector3): void {
    this.camDir.set(0, 0, -1).applyQuaternion(ctx.camera.quaternion);
    let cut = false;
    for (const line of this.queued) {
      this.mid.copy(line.a).add(line.b).multiplyScalar(0.5);
      this.span.copy(line.b).sub(line.a);
      this.normal.copy(this.span).cross(this.camDir);
      // A line drawn straight down the eye has no plane to cut along.
      if (this.normal.lengthSq() < 1e-6) continue;
      this.normal.normalize();

      ctx.rigid.cleavePlane(this.mid, this.normal, CUT_REACH);
      this.trench(ctx, this.mid, this.normal, this.span.length());
      ctx.vfx.flashCleavePlane(this.mid, this.normal);
      ctx.vfx.burst(this.mid, COLOUR, 30, 13, 0.34);
      ctx.combatFx.spawnImpact(this.mid, '#38bdf8', 1.35);
      ctx.magicArrays.spawnBurst(this.mid, 6.2, '#38bdf8', 1.3);
      ctx.hitBoss(this.mid.clone(), CUT_DAMAGE);
      if ((ctx.cutOrbs?.(this.mid, ORB_CUT_RADIUS) ?? 0) > 0) {
        ctx.callout('一剑斩断日轮 · His sun is cut', '#fde047');
      }
      cut = true;
    }
    if (cut) {
      ctx.prodVfx.spawnForwardWave(staffTip, this.mid, '#38bdf8');
      ctx.sound.playCleave();
      ctx.callout('虚空断山 · Cleave', COLOUR);
    }
    this.queued.length = 0;
  }

  /** The plane's trace on the ground, from where it lands under the line out along the cut. */
  private trench(ctx: SpellContext, mid: THREE.Vector3, normal: THREE.Vector3, spanLength: number): void {
    const flat = normal.x * normal.x + normal.z * normal.z;
    // A plane lying level with the land has no trace to trench.
    if (flat < 1e-4) return;
    const ground = ctx.terrain.heightAt(mid.x, mid.z);
    // Slide along the horizontal part of the normal until the plane meets the ground.
    const k = (normal.y * (mid.y - ground)) / flat;
    const offset = Math.sqrt(flat) * Math.abs(k);
    const clamp = offset > CUT_REACH ? CUT_REACH / offset : 1;
    const cx = mid.x + normal.x * k * clamp;
    const cz = mid.z + normal.z * k * clamp;
    const inv = 1 / Math.sqrt(flat);
    const dx = -normal.z * inv;
    const dz = normal.x * inv;
    const half = THREE.MathUtils.clamp(spanLength * 0.5 + 6, RAVINE_HALF_MIN, RAVINE_HALF_MAX);
    ctx.terrain.digRavine(cx - dx * half, cz - dz * half, cx + dx * half, cz + dz * half, RAVINE_WIDTH, RAVINE_DEPTH);
  }

  private draw(inp: CastInput): void {
    for (let i = 0; i < MAX_LINES; i++) {
      const line = this.queued[i];
      if (line) this.placeBar(this.bars[i], line.a, line.b);
      else this.bars[i].visible = false;
    }
    const live = this.bars[MAX_LINES];
    if (this.anchor && this.dragged) this.placeBar(live, this.anchor, inp.aim);
    else live.visible = false;
  }

  private placeBar(bar: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    const length = a.distanceTo(b);
    if (length < 0.05) {
      bar.visible = false;
      return;
    }
    bar.visible = true;
    bar.position.copy(a).add(b).multiplyScalar(0.5);
    bar.scale.set(length, 0.09, 0.09);
    this.span.copy(b).sub(a).divideScalar(length);
    bar.quaternion.setFromUnitVectors(X_AXIS, this.span);
  }
}
