import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';
import type { CultivationTerrain } from '../world/terrain';
import { CELL_SIZE, GRID_N, HALF_WORLD, WATER_LEVEL } from '../world/terrain';

const WIND = '#dffff0';
const GROWTH = '#7dff5a';
const POUR_RADIUS = 6.5;
const CHARGE_TIME = 1.1;

/** Standing height of the ground (or of the water over it) at a point. */
function floorAt(terrain: CultivationTerrain, x: number, z: number): number {
  return Math.max(terrain.heightAt(x, z), WATER_LEVEL);
}

/** Heat of the ground cell under (x, z); 0 where nothing is burning. */
function heatAt(terrain: CultivationTerrain, x: number, z: number): number {
  const i = Math.floor((x + HALF_WORLD) / CELL_SIZE);
  const j = Math.floor((z + HALF_WORLD) / CELL_SIZE);
  if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) return 0;
  return terrain.heat[j * GRID_N + i];
}

/* ------------------------------------------------------------------ *
 * Wind — 扶摇风 · hold for a wider gust, let go to throw it
 * ------------------------------------------------------------------ */

export class WindSpell implements Spell {
  readonly key: SpellKey = 'wind';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private holding = false;
  private readonly tmp = new THREE.Vector3();

  constructor(_scene: THREE.Scene) {}

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.held) {
      if (!this.holding) {
        this.holding = true;
        this.charge = 0;
        ctx.sound.wake();
      }
      this.charge = Math.min(1, this.charge + realDt / CHARGE_TIME);
      // air gathering at the staff
      const a = Math.random() * Math.PI * 2;
      ctx.vfx.spawn(
        inp.origin.x + Math.cos(a) * 1.5,
        inp.origin.y + (Math.random() - 0.5) * 1.2,
        inp.origin.z + Math.sin(a) * 1.5,
        -Math.cos(a) * 5,
        0,
        -Math.sin(a) * 5,
        WIND,
        0.35,
        0.22,
        0.03,
        0,
      );
      return;
    }
    if (!this.holding) return;
    this.holding = false;
    this.gust(ctx, inp, this.charge);
    this.charge = 0;
  }

  update(_ctx: SpellContext, _worldDt: number, _realDt: number): void {
    // the gust is spent the moment it is thrown
  }

  reset(): void {
    this.holding = false;
    this.charge = 0;
  }

  /** One gust down the line of sight: it fells what it hits and drives fire on. */
  private gust(ctx: SpellContext, inp: CastInput, k: number): void {
    const dir = this.tmp.copy(inp.aimDir);
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    dir.normalize();

    const reach = 16 + k * 18;
    const width = 4.5 + k * 5;
    const origin = inp.origin.clone();
    const points: THREE.Vector3[] = [];
    let burning = false;

    for (let i = 1; i <= 5; i++) {
      const p = origin.clone().addScaledVector(dir, (i / 5) * reach);
      p.y = floorAt(ctx.terrain, p.x, p.z) + 1.1;
      points.push(p);

      ctx.rigid.blast(p, width, 240 + k * 220, 0.45);
      ctx.vfx.burst(p, WIND, 12, 16, 0.36);
      for (let n = 0; n < 3; n++) {
        ctx.vfx.spawn(p.x, p.y + (n - 1) * 0.5, p.z, dir.x * 24, dir.y * 24, dir.z * 24, WIND, 0.45, 0.22, 0.03, 0);
      }

      if (burning) continue;
      for (let s = 0; s < 5 && !burning; s++) {
        const ox = s === 1 ? 2 : s === 2 ? -2 : 0;
        const oz = s === 3 ? 2 : s === 4 ? -2 : 0;
        if (heatAt(ctx.terrain, p.x + ox, p.z + oz) > 0.2) burning = true;
      }
    }

    if (burning) {
      // it fans whatever is already alight along the whole line
      for (const p of points) ctx.terrain.ignite(p.x, p.z, width * 0.6);
    }

    const strike = origin.clone().addScaledVector(dir, Math.min(reach * 0.75, origin.distanceTo(inp.aim)));
    ctx.prodVfx.spawnForwardWave(origin, strike, WIND);
    ctx.sound.playSwordHum(520 + k * 300);
    ctx.hitBoss(strike, 65 + k * 75);
    ctx.callout('扶摇风 · Wind', WIND);
  }
}

/* ------------------------------------------------------------------ *
 * Growth — 乙木春生 · poured while held
 * ------------------------------------------------------------------ */

export class GrowthSpell implements Spell {
  readonly key: SpellKey = 'growth';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private pouring = false;
  private tick = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(_scene: THREE.Scene) {}

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (!inp.held) {
      if (this.pouring) ctx.vfx.showSigil(this.tmp.set(inp.aim.x, floorAt(ctx.terrain, inp.aim.x, inp.aim.z), inp.aim.z), 1, GROWTH, 0);
      this.pouring = false;
      this.charge = 0;
      this.tick = 0;
      return;
    }

    if (!this.pouring) {
      this.pouring = true;
      this.tick = 0;
      ctx.sound.wake();
      ctx.callout('乙木春生 · Growth', GROWTH);
    }
    this.charge = Math.min(1, this.charge + realDt * 2.5);

    const p = this.tmp.set(inp.aim.x, floorAt(ctx.terrain, inp.aim.x, inp.aim.z), inp.aim.z);
    ctx.vfx.showSigil(p, POUR_RADIUS, GROWTH, 0.55);

    this.tick -= realDt;
    if (this.tick > 0) return;
    this.tick = 0.14;

    // what was burnt or frozen comes back, and more
    ctx.terrain.restoreGrowth(p.x, p.z, POUR_RADIUS, true);
    ctx.vfx.burst(p, GROWTH, 10, 7, 0.4);
    ctx.vfx.burst(p, '#ffe27a', 4, 5, 0.3);
    ctx.vfx.burst(p, '#ff9ecb', 3, 4, 0.28);
    ctx.healPlayer(1.1);
    ctx.sound.playSwordHum(880);
  }

  update(_ctx: SpellContext, _worldDt: number, _realDt: number): void {
    // poured, not thrown: nothing outlives the hand
  }

  reset(): void {
    this.pouring = false;
    this.charge = 0;
    this.tick = 0;
  }
}
