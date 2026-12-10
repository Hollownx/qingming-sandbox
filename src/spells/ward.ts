import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';

/** 玄甲护盾 · Ward — the registry's colour for the spell. */
const COLOUR = '#8fe8ff';
const MAX_CELLS = 14;
/** How far the view turns before the next cell is drawn. */
const CELL_STEP = 0.17;
/** How far from the wizard's chest the cells stand. */
const WARD_RADIUS = 2.3;
const CELL_SIZE = 0.62;
/** The angle around its own direction that one cell covers. */
const COVER_ANGLE = 0.62;
/** How long a ward that has been set stands. */
const WARD_LIFE = 6;
const CHEST_HEIGHT = 1.25;
/** How thick the shell is, for something flying into it. */
const BAND = 0.55;
/** Debris bigger than this is not small, and the ward lets it through. */
const DEBRIS_RADIUS = 1.1;
const DEBRIS_SPEED = 1.6;

const Z_AXIS = new THREE.Vector3(0, 0, 1);

interface Cell {
  dir: THREE.Vector3;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

/**
 * 玄甲护盾 · Ward.
 *
 * Hold and draw: every stretch of the view adds a hexagonal cell, and the
 * cells stand on a shell around the wizard, where they were drawn. Let go and
 * the ward is set; it stands for a few seconds and moves with the wizard.
 *
 * A set ward stops what is small, and takes the blow of anything that would
 * reach the wizard through it. Each cell stops one thing and is spent:
 *
 * - `mitigate(dmg)` — the `Spell` hook the game calls before it hurts the
 *   wizard: `hurtPlayer(ward.mitigate(dmg), knock)`. The damage that gets
 *   through is `0` while the ward has a cell left. Pass `from` as well (the
 *   point the blow comes from) and the ward only stops it when a cell stands
 *   between the wizard and that point.
 * - `intercept(point, radius?)` — the game calls it for a projectile each
 *   frame; `true` means the ward stopped it, and it should be removed.
 * - Debris from the world needs no help: a block the ward catches is stopped
 *   and thrown back a little.
 *
 * Drawing a new ward replaces the one standing.
 */
export class WardSpell implements Spell {
  readonly key: SpellKey = 'ward';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly cells: Cell[] = [];
  private readonly free: Cell[] = [];
  /** Where the ward stands: the wizard's chest. */
  private readonly chest = new THREE.Vector3();
  private readonly facing = new THREE.Vector3(0, 0, -1);
  private drawing = false;
  private armed = false;
  private life = 0;
  /** The world as of the last frame, for the effects a stopped thing should leave. */
  private ctx: SpellContext | null = null;

  private readonly tmp = new THREE.Vector3();
  private readonly dirTmp = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {}

  /**
   * The damage that still reaches the wizard. The game calls it before it
   * hurts the wizard: `hurtPlayer(ward.mitigate(dmg), knock)`.
   *
   * With `from` — where the blow comes from — the ward only stops it if a cell
   * stands between the wizard and that point, and returns the damage unchanged
   * if none does. Without `from` it takes the blow on the cell nearest where
   * the wizard is looking. Either way a cell that stops something is spent, and
   * the damage that gets through is `0` while the ward has a cell left.
   */
  mitigate(dmg: number, from?: THREE.Vector3): number {
    if (!this.armed || this.cells.length === 0 || dmg <= 0) return dmg;
    if (!from) {
      this.burn(this.nearest(this.facing));
      return 0;
    }
    this.dirTmp.copy(from).sub(this.chest);
    const dist = this.dirTmp.length();
    if (dist < 1e-3) return dmg;
    const idx = this.cover(this.dirTmp.divideScalar(dist));
    if (idx < 0) return dmg;
    this.burn(idx);
    return 0;
  }

  /**
   * True when the ward stops a small thing at `point` — a projectile, a shard.
   * The thing has to be at the shell and coming in through a cell.
   */
  intercept(point: THREE.Vector3, radius = 0.35): boolean {
    if (!this.armed || this.cells.length === 0) return false;
    this.tmp.copy(point).sub(this.chest);
    const dist = this.tmp.length();
    if (dist < 1e-3 || Math.abs(dist - WARD_RADIUS) > BAND + radius) return false;
    const idx = this.cover(this.tmp.divideScalar(dist));
    if (idx < 0) return false;
    this.burn(idx);
    return true;
  }

  step(ctx: SpellContext, _realDt: number, _worldDt: number, inp: CastInput): void {
    this.ctx = ctx;
    if (inp.pressed) {
      ctx.sound.wake();
      this.drawing = true;
      this.clear(); // a new drawing takes the place of whatever was standing
      this.addCell(ctx, inp.aimDir);
    }
    if (this.drawing && inp.held && this.cells.length < MAX_CELLS) {
      const last = this.cells[this.cells.length - 1];
      if (last && last.dir.angleTo(inp.aimDir) >= CELL_STEP) this.addCell(ctx, inp.aimDir);
    }
    if (inp.released && this.drawing) {
      this.drawing = false;
      if (this.cells.length > 0) this.set(ctx);
    }
    this.charge = this.armed ? this.life / WARD_LIFE : this.cells.length / MAX_CELLS;
  }

  update(ctx: SpellContext, _worldDt: number, realDt: number): void {
    this.ctx = ctx;
    this.chest.copy(ctx.rig.playerPos);
    this.chest.y += CHEST_HEIGHT;
    this.facing.set(0, 0, -1).applyQuaternion(ctx.camera.quaternion);
    if (this.cells.length === 0) {
      this.charge = 0;
      return;
    }
    for (const cell of this.cells) {
      cell.mesh.position.copy(this.chest).addScaledVector(cell.dir, WARD_RADIUS);
      cell.mesh.quaternion.setFromUnitVectors(Z_AXIS, cell.dir);
    }
    if (!this.armed) return;
    this.life -= realDt;
    this.charge = Math.max(0, this.life / WARD_LIFE);
    if (this.life <= 0) {
      this.expire(ctx);
      return;
    }
    this.stopDebris(ctx);
  }

  /** Deselected, or the world was reset: a drawing that was never set is put away; a ward that was set stands on. */
  reset(): void {
    this.drawing = false;
    if (!this.armed) this.clear();
    this.charge = this.armed ? this.life / WARD_LIFE : 0;
    this.worldPace = 1;
    this.timeMode = 'run';
  }

  private addCell(ctx: SpellContext, dir: THREE.Vector3): void {
    const cell = this.free.pop() ?? this.makeCell();
    cell.dir.copy(dir).normalize();
    cell.mesh.visible = true;
    cell.mat.opacity = 0.32;
    cell.mesh.position.copy(this.chest).addScaledVector(cell.dir, WARD_RADIUS);
    cell.mesh.quaternion.setFromUnitVectors(Z_AXIS, cell.dir);
    this.cells.push(cell);
    ctx.sound.playSwordHum(980 - this.cells.length * 30);
  }

  private set(ctx: SpellContext): void {
    this.armed = true;
    this.life = WARD_LIFE;
    for (const cell of this.cells) cell.mat.opacity = 0.5;
    ctx.magicArrays.spawnBurst(this.chest, WARD_RADIUS * 1.4, COLOUR, 1.1);
    ctx.sound.playSwordHum(520);
    ctx.callout('玄甲护盾 · Ward', COLOUR);
  }

  /** The cell that covers `dir`, or -1 when the ward has none there. */
  private cover(dir: THREE.Vector3): number {
    let best = -1;
    let bestDot = Math.cos(COVER_ANGLE);
    for (let i = 0; i < this.cells.length; i++) {
      const dot = this.cells[i].dir.dot(dir);
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    }
    return best;
  }

  /** The cell nearest `dir`, wherever it stands. */
  private nearest(dir: THREE.Vector3): number {
    let best = 0;
    let bestDot = -Infinity;
    for (let i = 0; i < this.cells.length; i++) {
      const dot = this.cells[i].dir.dot(dir);
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    }
    return best;
  }

  /** A cell stops one thing and is spent. */
  private burn(idx: number): void {
    const cell = this.cells[idx];
    this.cells.splice(idx, 1);
    cell.mesh.visible = false;
    this.free.push(cell);
    this.ctx?.vfx.burst(cell.mesh.position, COLOUR, 10, 6, 0.26);
    if (this.cells.length === 0) {
      this.armed = false;
      this.life = 0;
      this.charge = 0;
    }
  }

  private stopDebris(ctx: SpellContext): void {
    for (const body of ctx.rigid.bodies) {
      if (body.fixed || body.asleep || body.captured || body.radius > DEBRIS_RADIUS) continue;
      if (body.vel.lengthSq() < DEBRIS_SPEED * DEBRIS_SPEED) continue;
      this.tmp.copy(this.chest).sub(body.pos);
      const dist = this.tmp.length();
      if (dist < WARD_RADIUS * 0.5 || dist > WARD_RADIUS + BAND + body.radius) continue;
      // It has to be arriving, not leaving.
      if (body.vel.dot(this.tmp) <= 0) continue;
      if (!this.intercept(body.pos, body.radius)) continue;
      body.vel.multiplyScalar(-0.3);
      body.angVel.multiplyScalar(0.3);
      if (!this.armed) return;
    }
  }

  private expire(ctx: SpellContext): void {
    for (const cell of this.cells) ctx.vfx.burst(cell.mesh.position, COLOUR, 3, 3, 0.18);
    this.clear();
    this.armed = false;
    this.life = 0;
    this.charge = 0;
  }

  private clear(): void {
    for (const cell of this.cells) {
      cell.mesh.visible = false;
      this.free.push(cell);
    }
    this.cells.length = 0;
    this.armed = false;
    this.life = 0;
  }

  private makeCell(): Cell {
    const mat = new THREE.MeshBasicMaterial({
      color: COLOUR,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(CELL_SIZE, 6), mat);
    mesh.visible = false;
    this.scene.add(mesh);
    return { dir: new THREE.Vector3(), mesh, mat };
  }
}
