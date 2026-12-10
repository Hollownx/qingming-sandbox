import * as THREE from 'three';
import type { SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';
import type { CultivationTerrain } from '../world/terrain';
import { CELL_SIZE, GRID_N, HALF_WORLD, WATER_LEVEL } from '../world/terrain';

const UP = new THREE.Vector3(0, 1, 0);

const SING = '#a06bff';
const TORNADO = '#8fe0e4';
const BLAST = '#ff4a1c';
const SUN = '#ffb42a';
const DOOM = '#e8262a';
const SHRINE = '#ff3b3b';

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

interface RuneCircle {
  group: THREE.Group;
  mats: THREE.MeshBasicMaterial[];
  bases: number[];
}

/** A flat rune circle: two rings and six spokes, lying in the XZ plane. */
function makeRuneCircle(radius: number, hex: number): RuneCircle {
  const mats: THREE.MeshBasicMaterial[] = [];
  const bases: number[] = [];
  const group = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, base: number): THREE.Mesh => {
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    mats.push(mat);
    bases.push(base);
    return new THREE.Mesh(geo, mat);
  };

  const outer = new THREE.RingGeometry(radius * 0.9, radius, 56);
  outer.rotateX(-Math.PI / 2);
  group.add(add(outer, 0.95));
  const inner = new THREE.RingGeometry(radius * 0.5, radius * 0.54, 40);
  inner.rotateX(-Math.PI / 2);
  group.add(add(inner, 0.6));
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.PlaneGeometry(radius * 0.05, radius * 0.34);
    spoke.rotateX(-Math.PI / 2);
    spoke.translate(0, 0, radius * 0.72);
    const mesh = add(spoke, 0.7);
    mesh.rotation.y = (i / 6) * Math.PI * 2;
    group.add(mesh);
  }
  group.visible = false;
  return { group, mats, bases };
}

function setCircleAlpha(c: RuneCircle, alpha: number): void {
  c.group.visible = alpha > 0.015;
  if (!c.group.visible) return;
  for (let i = 0; i < c.mats.length; i++) c.mats[i].opacity = c.bases[i] * alpha;
}

/** An expanding ground shockwave ring. */
function makeShockRing(hex: number): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
  const geo = new THREE.RingGeometry(0.82, 1, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: hex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  return { mesh, mat };
}

/* ------------------------------------------------------------------ *
 * Singularity — 太初奇点 · "Hold it open, let go to shut it"
 * ------------------------------------------------------------------ */

const HOLE_HEIGHT = 4.2;
const FULL_OPEN = 1.6;
const SHOCK_TIME = 0.7;

export class SingularitySpell implements Spell {
  readonly key: SpellKey = 'singularity';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly hole = new THREE.Group();
  private readonly disk: THREE.Mesh;
  private readonly shock: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly pos = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private open = false;
  private age = 0;
  private hum = 0;
  private shockAge = -1;

  constructor(scene: THREE.Scene) {
    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(1.45, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x05030a, fog: false }),
    );
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.08, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }),
    );
    this.disk = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 4.2, 40),
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    this.disk.rotation.x = Math.PI * 0.42;
    this.hole.add(horizon, rim, this.disk);
    this.hole.visible = false;
    scene.add(this.hole);

    const shock = makeShockRing(0xfb923c);
    this.shock = shock.mesh;
    this.shockMat = shock.mat;
    scene.add(this.shock);
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (!inp.held) {
      if (this.open) this.shut(ctx);
      return;
    }

    this.anchor.set(inp.aim.x, floorAt(ctx.terrain, inp.aim.x, inp.aim.z) + HOLE_HEIGHT, inp.aim.z);
    if (!this.open) {
      this.pos.copy(this.anchor);
      this.open = true;
      this.age = 0;
      this.hum = 0;
      ctx.sound.wake();
      ctx.callout('太初奇点 · Singularity', SING);
    } else {
      this.pos.lerp(this.anchor, Math.min(1, realDt * 7));
    }

    this.age += realDt;
    this.charge = Math.min(1, this.age / FULL_OPEN);
    this.hole.visible = true;
    this.hole.position.copy(this.pos);
    this.hole.scale.setScalar((0.55 + this.charge * 0.75) * (1 + Math.sin(this.age * 12) * 0.05));
    this.disk.rotation.z = this.age * 4.2;

    this.pull(ctx, realDt);

    // matter streaming in
    const a = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * 5;
    ctx.vfx.spawn(
      this.pos.x + Math.cos(a) * r,
      this.pos.y + (Math.random() - 0.5) * 2.4,
      this.pos.z + Math.sin(a) * r,
      -Math.cos(a) * r * 1.8 - Math.sin(a) * 7,
      0,
      -Math.sin(a) * r * 1.8 + Math.cos(a) * 7,
      SING,
      0.55,
      0.24,
      0.03,
      0,
    );
    ctx.vfx.showSigil(this.tmp.set(this.pos.x, this.pos.y - HOLE_HEIGHT, this.pos.z), 5 + this.charge * 4, SING, 0.35 + this.charge * 0.4);

    this.hum -= realDt;
    if (this.hum <= 0) {
      this.hum = 0.55;
      ctx.sound.playSwordHum(210 + this.charge * 240);
    }
    ctx.hitBoss(this.pos.clone(), 26 * realDt);
  }

  update(_ctx: SpellContext, worldDt: number, realDt: number): void {
    if (this.open) this.disk.rotation.z += worldDt * 4.2;
    if (this.shockAge < 0) return;
    this.shockAge += realDt;
    const t = this.shockAge / SHOCK_TIME;
    if (t >= 1) {
      this.shock.visible = false;
      this.shockAge = -1;
      return;
    }
    this.shock.scale.setScalar(2 + t * 26);
    this.shockMat.opacity = (1 - t) * 0.85;
  }

  reset(): void {
    this.open = false;
    this.charge = 0;
    this.age = 0;
    this.hole.visible = false;
    this.shock.visible = false;
    this.shockAge = -1;
  }

  /** Everything loose within reach is drawn in and made to circle. */
  private pull(ctx: SpellContext, dt: number): void {
    const reach = 16 + this.charge * 12;
    const grip = 30 + this.charge * 28;
    for (const b of ctx.rigid.bodies) {
      if (b.fixed || b.captured) continue;
      this.tmp.copy(this.pos).sub(b.pos);
      const d = this.tmp.length();
      if (d > reach || d < 0.6) continue;
      const k = 1 - d / reach;
      this.tmp.multiplyScalar(1 / d);
      b.asleep = false;
      b.sleepTimer = 0;
      b.vel.addScaledVector(this.tmp, k * grip * dt);
      b.vel.x += -this.tmp.z * 12 * k * dt;
      b.vel.z += this.tmp.x * 12 * k * dt;
      b.vel.multiplyScalar(Math.max(0, 1 - 0.9 * dt));
    }
  }

  /** It shuts: a crater, and everything it took thrown back out. */
  private shut(ctx: SpellContext): void {
    const k = this.charge;
    const p = this.pos.clone();
    const ground = floorAt(ctx.terrain, p.x, p.z);
    ctx.terrain.digCrater(p.x, p.z, 7.5 + k * 4.5, 1.9 + k * 1.5);
    ctx.rigid.blast(p, 20 + k * 10, 620 + k * 320, 1.1);
    ctx.vfx.burst(p, '#fb923c', 65, 22, 0.45);
    ctx.vfx.burst(p, SING, 40, 16, 0.4);
    ctx.combatFx.spawnImpact(p, SING, 2.6);
    ctx.magicArrays.spawnBurst(new THREE.Vector3(p.x, ground, p.z), 9 + k * 4, SING, 1.4);
    ctx.sound.playExplosion(true);
    ctx.hitBoss(p, 240 + k * 180);
    ctx.callout('奇点闭合 · It shuts', SING);
    ctx.vfx.showSigil(this.tmp.set(p.x, ground, p.z), 1, SING, 0);

    this.open = false;
    this.charge = 0;
    this.age = 0;
    this.hole.visible = false;
    this.shock.position.set(p.x, ground + 0.25, p.z);
    this.shock.visible = true;
    this.shockAge = 0;
  }
}

/* ------------------------------------------------------------------ *
 * Tornado — 扶摇龙卷 · called down in a stroke of lightning, led by the staff
 * ------------------------------------------------------------------ */

interface Twister {
  group: THREE.Group;
  rings: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
  bases: number[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  led: boolean;
  fire: boolean;
  frost: boolean;
  water: boolean;
  sample: number;
}

const MAX_TWISTERS = 2;
const RING_COUNT = 12;
const LEAD_SPEED = 11;
const TWISTER_LIFE = 6;
const TOSS_RADIUS = 13;

export class TornadoSpell implements Spell {
  readonly key: SpellKey = 'tornado';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly twisters: Twister[] = [];
  private readonly tmp = new THREE.Vector3();
  private readonly want = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {}

  step(ctx: SpellContext, _realDt: number, worldDt: number, inp: CastInput): void {
    if (inp.pressed && this.twisters.length < MAX_TWISTERS) this.callDown(ctx, inp);

    const lead = this.twisters.length ? this.twisters[this.twisters.length - 1] : null;
    if (!lead) {
      this.charge = 0;
      return;
    }
    if (inp.held && lead.led) {
      this.want.copy(inp.aim).sub(lead.pos).setY(0);
      const d = this.want.length();
      if (d > 1.2) this.want.multiplyScalar(LEAD_SPEED / d);
      else this.want.set(0, 0, 0);
      lead.vel.lerp(this.want, Math.min(1, worldDt * 4));
      this.charge = Math.min(1, lead.age / 0.6);
    } else if (lead.led) {
      lead.led = false;
      this.charge = 0;
    }
  }

  update(ctx: SpellContext, worldDt: number, _realDt: number): void {
    for (let i = this.twisters.length - 1; i >= 0; i--) {
      const t = this.twisters[i];
      t.age += worldDt;
      if (t.age >= t.life) {
        this.dispose(t);
        this.twisters.splice(i, 1);
        continue;
      }

      t.pos.addScaledVector(t.vel, worldDt);
      t.pos.y = floorAt(ctx.terrain, t.pos.x, t.pos.z);
      t.group.position.copy(t.pos);

      const fade = Math.min(1, (t.life - t.age) / 0.8);
      for (let r = 0; r < t.rings.length; r++) {
        t.rings[r].position.x = Math.sin(t.age * 5 + r * 0.6) * (0.4 + r * 0.14);
        t.rings[r].rotation.z = t.age * 8 * (r % 2 === 0 ? 1 : -1);
        t.mats[r].opacity = t.bases[r] * fade;
      }

      this.toss(ctx, t, worldDt);
      t.sample -= worldDt;
      if (t.sample <= 0) {
        t.sample = 0.12;
        this.carry(ctx, t);
      }
      ctx.hitBoss(this.tmp.copy(t.pos).setY(t.pos.y + 4).clone(), 55 * worldDt);

      // dust and debris drawn up the funnel
      const a = Math.random() * Math.PI * 2;
      const r = 1 + Math.random() * 6;
      ctx.vfx.spawn(
        t.pos.x + Math.cos(a) * r,
        t.pos.y + Math.random() * 2,
        t.pos.z + Math.sin(a) * r,
        -Math.sin(a) * 9,
        10 + Math.random() * 8,
        Math.cos(a) * 9,
        t.fire ? '#ff8a3c' : t.frost ? '#dff3ff' : t.water ? '#7dd3fc' : TORNADO,
        0.7,
        0.3,
        0.04,
        0,
      );
    }
  }

  reset(): void {
    for (const t of this.twisters) this.dispose(t);
    this.twisters.length = 0;
    this.charge = 0;
  }

  /** The stroke of lightning that calls it down, and the funnel itself. */
  private callDown(ctx: SpellContext, inp: CastInput): void {
    const x = inp.aim.x;
    const z = inp.aim.z;
    const y = floorAt(ctx.terrain, x, z);

    const group = new THREE.Group();
    const rings: THREE.Mesh[] = [];
    const mats: THREE.MeshBasicMaterial[] = [];
    const bases: number[] = [];
    for (let i = 0; i < RING_COUNT; i++) {
      const t = i / (RING_COUNT - 1);
      const base = 0.36 + (1 - t) * 0.22;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x67e8f9 : 0xe0f2fe,
        transparent: true,
        opacity: base,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2 + Math.pow(t, 1.35) * 6.8, 0.16 + t * 0.12, 6, 24), mat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = i * 2.15 + 0.8;
      group.add(ring);
      rings.push(ring);
      mats.push(mat);
      bases.push(base);
    }
    group.position.set(x, y, z);
    this.scene.add(group);

    const vel = new THREE.Vector3(inp.aimDir.x, 0, inp.aimDir.z);
    if (vel.lengthSq() < 1e-4) vel.set(0, 0, -1);
    vel.normalize().multiplyScalar(6);
    this.twisters.push({
      group,
      rings,
      mats,
      bases,
      pos: new THREE.Vector3(x, y, z),
      vel,
      age: 0,
      life: TWISTER_LIFE,
      led: true,
      fire: false,
      frost: false,
      water: false,
      sample: 0,
    });

    const strike = new THREE.Vector3(x, y, z);
    ctx.sound.wake();
    ctx.sound.playThunder();
    ctx.vfx.burst(strike, '#e0f2fe', 28, 16, 0.4);
    ctx.combatFx.spawnImpact(strike, TORNADO, 1.5);
    ctx.rigid.blast(strike, 6.5, 190, 0.6);
    ctx.callout('扶摇龙卷 · Tornado', TORNADO);
  }

  /** Loose bodies are lifted and spun around the funnel. */
  private toss(ctx: SpellContext, t: Twister, dt: number): void {
    for (const b of ctx.rigid.bodies) {
      if (b.fixed || b.captured) continue;
      const dx = b.pos.x - t.pos.x;
      const dz = b.pos.z - t.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > TOSS_RADIUS) continue;
      const k = 1 - d / TOSS_RADIUS;
      b.asleep = false;
      b.sleepTimer = 0;
      b.vel.y += 30 * k * dt;
      b.vel.x += (-dz / Math.max(0.5, d)) * 24 * k * dt;
      b.vel.z += (dx / Math.max(0.5, d)) * 24 * k * dt;
    }
  }

  /** It picks up fire, frost and water where it passes, and carries them on. */
  private carry(ctx: SpellContext, t: Twister): void {
    const terrain = ctx.terrain;
    const reach = 1.8;
    let fire = t.fire;
    let frost = t.frost;
    for (let i = 0; i < 5; i++) {
      const ox = i === 1 ? reach : i === 2 ? -reach : 0;
      const oz = i === 3 ? reach : i === 4 ? -reach : 0;
      const x = t.pos.x + ox;
      const z = t.pos.z + oz;
      if (!fire && heatAt(terrain, x, z) > 0.2) fire = true;
      if (!frost && terrain.isFrozenAt(x, z)) frost = true;
    }
    const water = t.water || terrain.isWaterAt(t.pos.x, t.pos.z);

    if (fire !== t.fire || frost !== t.frost || water !== t.water) {
      t.fire = fire;
      t.frost = frost;
      t.water = water;
      const a = fire ? 0xff8a3c : frost ? 0xbfe9ff : water ? 0x3b82c4 : 0x67e8f9;
      const b = fire ? 0xffd08a : frost ? 0xffffff : water ? 0x93c5fd : 0xe0f2fe;
      for (let i = 0; i < t.mats.length; i++) t.mats[i].color.setHex(i % 2 === 0 ? a : b);
    }

    const at = this.tmp.copy(t.pos).setY(t.pos.y + 1);
    if (t.fire) {
      terrain.ignite(t.pos.x, t.pos.z, 2.6);
      ctx.vfx.burst(at, '#ff8a3c', 3, 6, 0.3);
    }
    if (t.frost) {
      terrain.freeze(t.pos.x, t.pos.z, 2.4);
      ctx.vfx.burst(at, '#dff3ff', 3, 6, 0.3);
    }
    if (t.water && !t.frost) {
      // a wet funnel douses what it passes over
      terrain.restoreGrowth(t.pos.x, t.pos.z, 1.8, false);
      ctx.vfx.burst(at, '#7dd3fc', 3, 5, 0.3);
    }
  }

  private dispose(t: Twister): void {
    this.scene.remove(t.group);
    for (let i = 0; i < t.rings.length; i++) {
      t.rings[i].geometry.dispose();
      t.mats[i].dispose();
    }
  }
}

/* ------------------------------------------------------------------ *
 * Explosion — 聚岳爆阵 · circles gather in the sky over a place
 * ------------------------------------------------------------------ */

const STACK = 5;
const STACK_TIME = 2.6;
const STACK_GAP = 2.1;

export class ExplosionSpell implements Spell {
  readonly key: SpellKey = 'explosion';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly circles: RuneCircle[] = [];
  private readonly shock: THREE.Mesh;
  private readonly shockMat: THREE.MeshBasicMaterial;
  private readonly anchor = new THREE.Vector3();
  private gathering = false;
  private spent = false;
  private fade = 0;
  private spin = 0;
  private shockAge = -1;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < STACK; i++) {
      const c = makeRuneCircle(4.2 - i * 0.25, 0xff5a2a);
      this.circles.push(c);
      scene.add(c.group);
    }
    const shock = makeShockRing(0xff4a1c);
    this.shock = shock.mesh;
    this.shockMat = shock.mat;
    scene.add(this.shock);
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (!inp.held) {
      this.spent = false;
      if (this.gathering) {
        // let go sooner and it comes to nothing
        this.gathering = false;
        this.charge = 0;
        this.fade = 0.5;
        ctx.vfx.showSigil(this.anchor, 1, BLAST, 0);
      }
      return;
    }
    if (this.spent) return;

    this.anchor.set(inp.aim.x, floorAt(ctx.terrain, inp.aim.x, inp.aim.z), inp.aim.z);
    if (!this.gathering) {
      this.gathering = true;
      this.fade = 0;
      this.charge = 0;
      ctx.sound.wake();
      ctx.magicArrays.spawnBurst(this.anchor, 7, BLAST, 1.2);
    }
    this.charge = Math.min(1, this.charge + realDt / STACK_TIME);
    ctx.vfx.showSigil(this.anchor, 7 + this.charge * 5, BLAST, 0.4 + this.charge * 0.5);
    if (this.charge >= 1) this.detonate(ctx);
  }

  update(_ctx: SpellContext, _worldDt: number, realDt: number): void {
    this.spin += realDt;
    if (this.fade > 0) this.fade = Math.max(0, this.fade - realDt);

    const level = this.gathering ? this.charge * STACK : 0;
    for (let k = 0; k < STACK; k++) {
      const c = this.circles[k];
      const lit = Math.min(1, Math.max(0, level - k));
      const alpha = this.gathering ? lit : this.fade > 0 ? Math.min(1, this.fade / 0.5) : 0;
      setCircleAlpha(c, alpha);
      if (!c.group.visible) continue;
      c.group.position.set(this.anchor.x, this.anchor.y + 2.2 + k * STACK_GAP, this.anchor.z);
      c.group.scale.setScalar(this.gathering ? 0.45 + 0.55 * lit : 1);
      c.group.rotation.y = this.spin * (k % 2 === 0 ? 1.1 : -1.4);
    }

    if (this.shockAge >= 0) {
      this.shockAge += realDt;
      const t = this.shockAge / SHOCK_TIME;
      if (t >= 1) {
        this.shock.visible = false;
        this.shockAge = -1;
      } else {
        this.shock.scale.setScalar(3 + t * 30);
        this.shockMat.opacity = (1 - t) * 0.9;
      }
    }
  }

  reset(): void {
    this.gathering = false;
    this.spent = false;
    this.charge = 0;
    this.fade = 0;
    this.shockAge = -1;
    this.shock.visible = false;
    for (const c of this.circles) c.group.visible = false;
  }

  /** The stack is complete: nothing is left standing there. */
  private detonate(ctx: SpellContext): void {
    const c = this.anchor.clone();
    ctx.terrain.digCrater(c.x, c.z, 11.5, 3.2);
    ctx.terrain.ignite(c.x, c.z, 14, true);
    ctx.rigid.blast(c, 20, 780, 0.95);
    ctx.vfx.burst(c, BLAST, 90, 30, 0.7);
    ctx.vfx.burst(c, '#ffe89e', 45, 20, 0.55);
    ctx.combatFx.spawnImpact(c, BLAST, 3.4);
    ctx.magicArrays.spawnBurst(c, 13, BLAST, 1.7);
    ctx.sound.playExplosion(true);
    ctx.hitBoss(c, 360);
    ctx.callout('聚岳爆阵 · Explosion', BLAST);
    ctx.vfx.showSigil(c, 1, BLAST, 0);

    this.gathering = false;
    this.spent = true;
    this.charge = 0;
    this.fade = 0.6;
    this.shock.position.set(c.x, c.y + 0.3, c.z);
    this.shock.visible = true;
    this.shockAge = 0;
  }
}

/* ------------------------------------------------------------------ *
 * Zenith — 蚀日天顶 · a small sun over the staff that carries you up
 * ------------------------------------------------------------------ */

const GROW_TIME = 2.6;
const LIFT = 30;
const THROW_SPEED = 60;
const CRATER_R = 9;
const CRATER_DEPTH = 3.8;

interface SunShot {
  core: THREE.Mesh;
  halo: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  goal: THREE.Vector3;
  age: number;
  live: boolean;
}

function makeSun(): { core: THREE.Mesh; halo: THREE.Mesh } {
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }),
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14),
    new THREE.MeshBasicMaterial({
      color: 0xffb42a,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  core.visible = false;
  halo.visible = false;
  return { core, halo };
}

export class ZenithSpell implements Spell {
  readonly key: SpellKey = 'zenith';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly handCore: THREE.Mesh;
  private readonly handHalo: THREE.Mesh;
  private readonly shots: SunShot[] = [];
  private readonly hand = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private pool: { x: number; z: number; r: number } | null = null;
  private holding = false;
  private grown = 0;
  private hum = 0;

  constructor(scene: THREE.Scene) {
    const hand = makeSun();
    this.handCore = hand.core;
    this.handHalo = hand.halo;
    scene.add(hand.core, hand.halo);

    for (let i = 0; i < 3; i++) {
      const sun = makeSun();
      scene.add(sun.core, sun.halo);
      this.shots.push({
        core: sun.core,
        halo: sun.halo,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        goal: new THREE.Vector3(),
        age: 0,
        live: false,
      });
    }
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (!inp.held) {
      if (this.holding) this.throwSun(ctx, inp);
      return;
    }

    const rig = ctx.rig;
    if (!this.holding) {
      this.holding = true;
      this.grown = 0;
      this.hum = 0;
      ctx.sound.wake();
      ctx.callout('蚀日天顶 · Zenith', SUN);
    }
    this.grown = Math.min(1, this.grown + realDt / GROW_TIME);
    this.charge = this.grown;

    // the sun swells above the staff
    this.hand.copy(inp.origin).addScaledVector(UP, 1.3 + this.grown * 1.7);
    const s = 0.35 + this.grown * 1.5;
    this.handCore.visible = true;
    this.handHalo.visible = true;
    this.handCore.position.copy(this.hand);
    this.handHalo.position.copy(this.hand);
    this.handCore.scale.setScalar(s);
    this.handHalo.scale.setScalar(s * 1.9);

    // and carries the wizard up under it
    const floor = floorAt(ctx.terrain, rig.playerPos.x, rig.playerPos.z);
    const wantY = floor + 2 + this.grown * LIFT;
    rig.playerPos.y += (wantY - rig.playerPos.y) * Math.min(1, realDt * 2.4);
    rig.playerVel.y = 0;

    this.hum -= realDt;
    if (this.hum <= 0) {
      this.hum = 0.45;
      ctx.sound.playSwordHum(320 + this.grown * 420);
    }
    ctx.vfx.spawn(
      this.hand.x + (Math.random() - 0.5) * s * 2,
      this.hand.y + (Math.random() - 0.5) * s * 2,
      this.hand.z + (Math.random() - 0.5) * s * 2,
      0,
      2 + Math.random() * 3,
      0,
      SUN,
      0.6,
      0.28,
      0.03,
      0,
    );
  }

  update(ctx: SpellContext, worldDt: number, _realDt: number): void {
    for (const s of this.shots) {
      if (!s.live) continue;
      s.age += worldDt;
      const step = THROW_SPEED * worldDt;
      if (s.pos.distanceTo(s.goal) <= step || s.age > 5 || s.pos.y <= floorAt(ctx.terrain, s.pos.x, s.pos.z) + 0.3) {
        this.land(ctx, s);
        continue;
      }
      s.pos.addScaledVector(s.vel, worldDt);
      const pulse = 1 + Math.sin(s.age * 30) * 0.08;
      s.core.position.copy(s.pos);
      s.halo.position.copy(s.pos);
      s.core.scale.setScalar(1.5 * pulse);
      s.halo.scale.setScalar(2.9 * pulse);
      ctx.vfx.spawn(s.pos.x, s.pos.y, s.pos.z, (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, SUN, 0.5, 0.4, 0.05, 0);
    }
  }

  reset(): void {
    this.holding = false;
    this.grown = 0;
    this.charge = 0;
    this.pool = null;
    this.handCore.visible = false;
    this.handHalo.visible = false;
    for (const s of this.shots) {
      s.live = false;
      s.core.visible = false;
      s.halo.visible = false;
    }
  }

  private throwSun(ctx: SpellContext, inp: CastInput): void {
    this.holding = false;
    this.charge = 0;
    this.handCore.visible = false;
    this.handHalo.visible = false;

    const shot = this.shots.find((s) => !s.live) ?? this.shots[0];
    shot.pos.copy(this.hand);
    shot.goal.copy(inp.aim);
    this.tmp.copy(inp.aim).sub(this.hand);
    if (this.tmp.lengthSq() < 0.25) this.tmp.copy(inp.aimDir);
    shot.vel.copy(this.tmp).normalize().multiplyScalar(THROW_SPEED);
    shot.age = 0;
    shot.live = true;
    shot.core.visible = true;
    shot.halo.visible = true;
    ctx.sound.playCleave();
  }

  /** It lands: a crater that fills with water, or a pool boiled away to steam. */
  private land(ctx: SpellContext, s: SunShot): void {
    s.live = false;
    s.core.visible = false;
    s.halo.visible = false;

    const terrain = ctx.terrain;
    const x = s.pos.x;
    const z = s.pos.z;
    const p = new THREE.Vector3(x, floorAt(terrain, x, z), z);

    if (terrain.isWaterAt(x, z)) {
      const pool = this.pool && Math.hypot(x - this.pool.x, z - this.pool.z) <= this.pool.r + 3 ? this.pool : null;
      terrain.fillCraters(x, z, pool ? pool.r + 3 : 13);
      this.pool = null;
      ctx.vfx.burst(p, '#ffffff', 110, 18, 0.95);
      ctx.vfx.burst(p, '#dff3ff', 60, 12, 0.7);
      ctx.combatFx.spawnImpact(p, '#dff3ff', 2.4);
      ctx.rigid.blast(p, 14, 520, 0.9);
      ctx.sound.playExplosion(true);
      ctx.hitBoss(p, 260);
      ctx.callout('一池沸汽 · Boiled away', '#dff3ff');
      return;
    }

    terrain.digCrater(x, z, CRATER_R, CRATER_DEPTH);
    if (terrain.heightAt(x, z) < WATER_LEVEL) {
      this.pool = { x, z, r: CRATER_R };
      ctx.callout('焦坑成池 · A pool where it fell', '#7dd3fc');
    }
    terrain.ignite(x, z, 12, true);
    ctx.rigid.blast(p, 16, 640, 0.85);
    ctx.vfx.burst(p, SUN, 80, 26, 0.7);
    ctx.vfx.burst(p, '#fff3c4', 40, 18, 0.5);
    ctx.combatFx.spawnImpact(p, SUN, 2.8);
    ctx.magicArrays.spawnBurst(p, 11, SUN, 1.5);
    ctx.sound.playExplosion(true);
    ctx.hitBoss(p, 320);
  }
}

/* ------------------------------------------------------------------ *
 * Doom — 终焉天劫 · one word, then the sky opens and takes everything
 * ------------------------------------------------------------------ */

type DoomPhase = 'idle' | 'word' | 'red' | 'open' | 'take' | 'dark' | 'back';

interface BodySnapshot {
  pos: THREE.Vector3;
  rot: THREE.Quaternion;
  asleep: boolean;
}

const WORD_TIME = 0.9;
const RED_TIME = 1.4;
const OPEN_TIME = 2.5;
const TAKE_TIME = 0.7;
const DARK_TIME = 0.9;
const BACK_TIME = 1.1;
const HOLE_ALTITUDE = 34;

export class DoomSpell implements Spell {
  readonly key: SpellKey = 'doom';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly sky: THREE.Mesh;
  private readonly skyMat: THREE.MeshBasicMaterial;
  private readonly hole = new THREE.Group();
  private readonly column: THREE.Mesh;
  private readonly center = new THREE.Vector3();
  private readonly holePos = new THREE.Vector3();
  private readonly seat = new THREE.Vector3();
  private snap: BodySnapshot[] = [];
  private broken = 0;
  private phase: DoomPhase = 'idle';
  private t = 0;
  private dig = 0;
  private digs = 0;

  constructor(scene: THREE.Scene) {
    this.skyMat = new THREE.MeshBasicMaterial({
      color: 0x7a0a10,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), this.skyMat);
    this.sky.visible = false;
    scene.add(this.sky);

    const maw = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x030103, fog: false }),
    );
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(1.08, 0.05, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, fog: false }),
    );
    lip.rotation.x = Math.PI * 0.5;
    this.hole.add(maw, lip);
    this.hole.visible = false;
    scene.add(this.hole);

    const beam = new THREE.CylinderGeometry(1.4, 2.2, 72, 16, 1, true);
    beam.translate(0, 36, 0);
    this.column = new THREE.Mesh(
      beam,
      new THREE.MeshBasicMaterial({
        color: 0xe8262a,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    this.column.visible = false;
    scene.add(this.column);
  }

  step(ctx: SpellContext, _realDt: number, _worldDt: number, inp: CastInput): void {
    // press once; after that nothing the hands do can stop it
    if (this.phase !== 'idle' || !inp.pressed) return;
    this.begin(ctx, inp);
  }

  update(ctx: SpellContext, _worldDt: number, realDt: number): void {
    if (this.phase === 'idle') return;
    this.t += realDt;

    switch (this.phase) {
      case 'word':
        ctx.vfx.showSigil(this.center, 12 + this.t * 4, DOOM, 0.9);
        if (this.t >= WORD_TIME) this.enter('red', ctx);
        break;

      case 'red': {
        const k = Math.min(1, this.t / RED_TIME);
        this.skyMat.opacity = k * 0.82;
        this.column.visible = true;
        this.column.scale.set(0.35 + k * 0.9, 1, 0.35 + k * 0.9);
        ctx.vfx.showSigil(this.center, 16 + k * 10, DOOM, 0.9);
        if (this.t >= RED_TIME) this.enter('open', ctx);
        break;
      }

      case 'open': {
        const k = Math.min(1, this.t / OPEN_TIME);
        this.skyMat.opacity = 0.82 + k * 0.16;
        this.hole.visible = true;
        this.hole.scale.setScalar(1 + k * 15);
        this.takeEverything(ctx, k, realDt);
        if (this.t >= OPEN_TIME) this.enter('take', ctx);
        break;
      }

      case 'take':
        for (const b of ctx.rigid.bodies) {
          if (b.fixed) continue;
          b.pos.copy(this.holePos);
          b.vel.set(0, 0, 0);
          b.angVel.set(0, 0, 0);
          b.asleep = true;
        }
        if (this.t >= TAKE_TIME) this.enter('dark', ctx);
        break;

      case 'dark':
        if (this.t >= DARK_TIME) {
          this.restore(ctx);
          this.enter('back', ctx);
        }
        break;

      case 'back': {
        const k = Math.min(1, this.t / BACK_TIME);
        this.skyMat.opacity = (1 - k) * 0.98;
        this.hole.scale.setScalar(Math.max(0.01, 16 * (1 - k)));
        this.column.scale.set(1.25 * (1 - k), 1, 1.25 * (1 - k));
        if (this.t >= BACK_TIME) {
          this.phase = 'idle';
          this.hide();
        }
        break;
      }
    }

    this.sky.position.copy(ctx.camera.position);
    this.hole.position.copy(this.holePos);
    this.column.position.copy(this.center);
    this.column.rotation.y += realDt * 4.5;
  }

  reset(): void {
    this.phase = 'idle';
    this.t = 0;
    this.snap = [];
    this.charge = 0;
    this.hide();
  }

  private begin(ctx: SpellContext, inp: CastInput): void {
    this.phase = 'word';
    this.t = 0;
    this.dig = 0;
    this.digs = 0;
    this.charge = 0;
    this.center.set(inp.aim.x, floorAt(ctx.terrain, inp.aim.x, inp.aim.z), inp.aim.z);
    this.holePos.set(this.center.x, this.center.y + HOLE_ALTITUDE, this.center.z);
    this.seat.copy(ctx.rig.playerPos);
    this.snap = ctx.rigid.bodies.map((b) => ({ pos: b.pos.clone(), rot: b.rot.clone(), asleep: b.asleep }));
    this.broken = ctx.rigid.breakOrder.length;

    this.sky.visible = true;
    this.skyMat.opacity = 0;
    this.sky.position.copy(ctx.camera.position);
    this.hole.position.copy(this.holePos);
    this.hole.scale.setScalar(0.01);
    this.column.position.copy(this.center);

    ctx.sound.wake();
    ctx.sound.playSwordHum(180);
    ctx.magicArrays.spawnBurst(this.center, 16, DOOM, 2.4);
    ctx.callout('「终」', DOOM);
  }

  private enter(next: DoomPhase, ctx: SpellContext): void {
    this.phase = next;
    this.t = 0;
    if (next === 'red') {
      ctx.callout('终焉天劫 · Doom', DOOM);
      ctx.sound.playSwordHum(140);
    } else if (next === 'open') {
      ctx.sound.playThunder();
      ctx.rigid.wakeAllNear(this.center, 400);
    } else if (next === 'take') {
      const p = this.holePos.clone();
      ctx.vfx.burst(p, DOOM, 120, 42, 0.9);
      ctx.vfx.burst(p, '#ffd9d9', 60, 26, 0.6);
      ctx.combatFx.spawnImpact(p, DOOM, 5);
      ctx.sound.playExplosion(true);
      ctx.hitBoss(p, 900);
      ctx.vfx.showSigil(this.center, 1, DOOM, 0);
    } else if (next === 'back') {
      ctx.callout('万象归初 · The world is as it was', '#ffd9d9');
    }
  }

  /** The meadow, the foe and the wizard all go up into the hole. */
  private takeEverything(ctx: SpellContext, k: number, dt: number): void {
    const hole = this.holePos;
    const reach = 30 + k * 90;
    for (const b of ctx.rigid.bodies) {
      if (b.fixed) continue;
      if (b.pos.distanceTo(hole) > reach) continue;
      b.asleep = false;
      b.sleepTimer = 0;
      b.pos.lerp(hole, Math.min(1, dt * (0.5 + k * 2.2)));
      b.vel.set(0, 0, 0);
    }

    this.dig -= dt;
    if (this.dig <= 0) {
      this.dig = 0.4;
      this.digs++;
      const r = 8 + this.digs * 5;
      ctx.terrain.digCrater(this.center.x, this.center.z, r, 1.4 + this.digs * 1.3);
      ctx.terrain.ignite(this.center.x, this.center.z, r * 1.25, true);
      ctx.vfx.burst(this.center, DOOM, 30, 26, 0.6);
    }

    const rig = ctx.rig;
    rig.playerPos.lerp(hole, Math.min(1, dt * (0.35 + k * 1.1)));
    rig.playerVel.set(0, 0, 0);
    ctx.hitBoss(hole.clone(), 140 * dt);

    for (let i = 0; i < 4; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * (10 + k * 40);
      ctx.vfx.spawn(
        this.center.x + Math.cos(a) * r,
        this.center.y + Math.random() * 3,
        this.center.z + Math.sin(a) * r,
        0,
        18 + k * 30,
        0,
        DOOM,
        0.9,
        0.4,
        0.05,
        0,
      );
    }
  }

  /** Afterwards the world is as it was: ground, structures and wizard alike. */
  private restore(ctx: SpellContext): void {
    ctx.terrain.resetAll();
    const bodies = ctx.rigid.bodies;
    for (let i = 0; i < bodies.length && i < this.snap.length; i++) {
      const b = bodies[i];
      const s = this.snap[i];
      b.pos.copy(s.pos);
      b.rot.copy(s.rot);
      b.vel.set(0, 0, 0);
      b.angVel.set(0, 0, 0);
      b.asleep = s.asleep;
      b.sleepTimer = 0;
    }
    ctx.rigid.restoreWeldsTo(this.broken);
    const rig = ctx.rig;
    rig.playerPos.set(this.seat.x, floorAt(ctx.terrain, this.seat.x, this.seat.z), this.seat.z);
    rig.playerVel.set(0, 0, 0);
    this.snap = [];
  }

  private hide(): void {
    this.sky.visible = false;
    this.skyMat.opacity = 0;
    this.hole.visible = false;
    this.column.visible = false;
  }
}

/* ------------------------------------------------------------------ *
 * Shrine — 伏魔剑狱 · a dome of dark red over everything near
 * ------------------------------------------------------------------ */

type ShrineState = 'off' | 'gather' | 'live' | 'break';

const DOME_R = 24;
const GATHER_TIME = 0.8;
const SHRINE_LIFE = 8.5;
const BREAK_TIME = 0.7;
const SLOW_EVERY = 1.15;
const FAST_EVERY = 0.16;

export class DomainSpell implements Spell {
  readonly key: SpellKey = 'domain';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly group = new THREE.Group();
  private readonly domeUniforms = { uTime: { value: 0 }, uAlpha: { value: 0 } };
  private readonly veilMat: THREE.MeshBasicMaterial;
  private readonly floorMat: THREE.MeshBasicMaterial;
  private readonly center = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private state: ShrineState = 'off';
  private alpha = 0;
  private radius = 1;
  private age = 0;
  private breakAge = 0;
  private strike = 0;
  private cuts = 0;
  private grow = 0;
  private fast = false;

  constructor(scene: THREE.Scene) {
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: this.domeUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 grid = floor(vDir.xz * 40.0 + vDir.y * 20.0);
          float star = step(0.972, hash(grid)) * (0.55 + 0.45 * sin(uTime * 4.0 + vDir.x * 18.0));
          float band = smoothstep(0.9, 0.99, sin(vDir.y * 34.0 - uTime * 1.6));
          vec3 col = vec3(0.16, 0.015, 0.03) + vec3(0.85, 0.12, 0.14) * (star * 0.6 + band * 0.22);
          float fade = smoothstep(-0.1, 0.18, vDir.y);
          gl_FragColor = vec4(col, uAlpha * fade);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), domeMat);
    dome.renderOrder = 11;

    // the day going out: a veil drawn over everything inside the dome
    this.veilMat = new THREE.MeshBasicMaterial({
      color: 0x1a0206,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const veil = new THREE.Mesh(new THREE.SphereGeometry(0.97, 32, 20), this.veilMat);
    veil.renderOrder = 10;

    // a floor of black water
    this.floorMat = new THREE.MeshBasicMaterial({
      color: 0x040406,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    const floorGeo = new THREE.CircleGeometry(1, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeo, this.floorMat);
    floor.position.y = 0.004;

    // torii pillars standing in the water
    const pillarGeo = new THREE.BoxGeometry(0.03, 0.46, 0.03);
    const pillarMat = new THREE.MeshBasicMaterial({ color: 0xff453a, transparent: true, opacity: 0.85, fog: false });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(Math.cos(a) * 0.92, 0.23, Math.sin(a) * 0.92);
      this.group.add(pillar);
    }

    this.group.add(dome, veil, floor);
    this.group.visible = false;
    scene.add(this.group);
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (this.state === 'live' || this.state === 'break') {
      this.charge = 0;
      return;
    }
    if (!inp.held) {
      if (this.state === 'gather') {
        this.state = 'off';
        this.charge = 0;
        ctx.vfx.showSigil(this.center, 1, SHRINE, 0);
      }
      return;
    }

    const rig = ctx.rig;
    if (this.state === 'off') {
      this.state = 'gather';
      this.age = 0;
      this.grow = 0;
      ctx.sound.wake();
      ctx.callout('伏魔剑狱 · Shrine', SHRINE);
    }
    // the dome closes over everything near the wizard
    this.center.set(rig.playerPos.x, floorAt(ctx.terrain, rig.playerPos.x, rig.playerPos.z), rig.playerPos.z);
    this.grow = Math.min(1, this.grow + realDt / GATHER_TIME);
    this.charge = this.grow;
    ctx.vfx.showSigil(this.center, 4 + this.grow * 6, SHRINE, 0.5 + this.grow * 0.4);

    if (inp.pick === 1) this.commit(ctx, false);
    else if (inp.pick === 2) this.commit(ctx, true);
  }

  update(ctx: SpellContext, worldDt: number, realDt: number): void {
    if (this.state === 'off' && this.alpha <= 0.01) {
      this.group.visible = false;
      return;
    }

    const wantAlpha = this.state === 'gather' ? 0.3 * this.grow : this.state === 'live' ? 1 : 0;
    const wantRadius = this.state === 'gather' ? DOME_R * (0.12 + 0.18 * this.grow) : DOME_R;
    this.alpha += (wantAlpha - this.alpha) * Math.min(1, realDt * (this.state === 'break' ? 5 : 6));
    this.radius += (wantRadius - this.radius) * Math.min(1, realDt * 5);

    this.group.visible = this.alpha > 0.01;
    this.group.position.copy(this.center);
    this.group.scale.setScalar(this.radius);
    this.group.rotation.y += realDt * 0.25;
    this.domeUniforms.uTime.value += realDt;
    this.domeUniforms.uAlpha.value = this.alpha * 0.92;
    this.veilMat.opacity = this.alpha * 0.46;
    this.floorMat.opacity = this.alpha * 0.9;

    if (this.state === 'live') {
      this.age += worldDt;
      this.strike -= worldDt;
      if (this.strike <= 0) {
        this.strike = this.fast ? FAST_EVERY : SLOW_EVERY;
        if (this.fast) this.stormCut(ctx);
        else this.greatCut(ctx);
      }
      if (this.age >= SHRINE_LIFE) {
        this.state = 'break';
        this.breakAge = 0;
        ctx.vfx.burst(this.tmp.copy(this.center).setY(this.center.y + 6), SHRINE, 70, 26, 0.6);
        ctx.sound.playExplosion(false);
        ctx.callout('剑狱破碎 · The day comes back', '#ffd0c0');
      }
    } else if (this.state === 'break') {
      this.breakAge += realDt;
      if (this.breakAge >= BREAK_TIME) {
        this.state = 'off';
        this.alpha = 0;
        this.group.visible = false;
      }
    }
  }

  reset(): void {
    this.state = 'off';
    this.alpha = 0;
    this.charge = 0;
    this.age = 0;
    this.breakAge = 0;
    this.group.visible = false;
  }

  private commit(ctx: SpellContext, fast: boolean): void {
    this.state = 'live';
    this.fast = fast;
    this.age = 0;
    this.strike = fast ? 0.1 : 0.45;
    this.cuts = 0;
    this.charge = 0;
    ctx.vfx.showSigil(this.center, 1, SHRINE, 0);
    ctx.sound.playSwordHum(fast ? 980 : 620);
    ctx.sound.playCleave();
    ctx.magicArrays.spawnBurst(this.center, DOME_R * 0.75, SHRINE, 1.8);
    ctx.vfx.burst(this.center, SHRINE, 40, 18, 0.5);
    ctx.callout(fast ? '快斩 · A storm of cleaves' : '慢斩 · One great cleave at a time', SHRINE);
  }

  /** The slow form: one great Cleave where the wizard looks. */
  private greatCut(ctx: SpellContext): void {
    const p = this.lookPoint(ctx);
    ctx.camera.getWorldDirection(this.tmpDir);
    this.right.set(-this.tmpDir.z, 0, this.tmpDir.x);
    if (this.right.lengthSq() < 1e-4) this.right.set(1, 0, 0);
    this.right.normalize();
    const n = this.right.clone().multiplyScalar(0.85).addScaledVector(UP, 0.4).normalize();

    ctx.rigid.cleavePlane(p, n, DOME_R);
    ctx.vfx.flashCleavePlane(p, n);
    ctx.terrain.digRavine(
      p.x - this.tmpDir.x * 9,
      p.z - this.tmpDir.z * 9,
      p.x + this.tmpDir.x * 9,
      p.z + this.tmpDir.z * 9,
      1.5,
      0.8,
    );
    ctx.prodVfx.spawnForwardWave(ctx.rig.playerPos, p, SHRINE);
    ctx.combatFx.spawnImpact(p, SHRINE, 1.7);
    ctx.vfx.burst(p, SHRINE, 16, 14, 0.35);
    ctx.sound.playCleave();
    ctx.hitBoss(p, 95);
  }

  /** The fast form: a storm of them through everything that stands. */
  private stormCut(ctx: SpellContext): void {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * DOME_R * 0.9;
    const p = new THREE.Vector3(this.center.x + Math.cos(a) * r, 0, this.center.z + Math.sin(a) * r);
    p.y = Math.max(floorAt(ctx.terrain, p.x, p.z) + 0.8, this.center.y + 1 + Math.random() * 5);
    const n = new THREE.Vector3(Math.random() - 0.5, 0.6 + Math.random() * 0.4, Math.random() - 0.5).normalize();

    ctx.rigid.cleavePlane(p, n, 14);
    ctx.vfx.flashCleavePlane(p, n);
    ctx.vfx.burst(p, SHRINE, 8, 12, 0.25);
    ctx.combatFx.spawnImpact(p, SHRINE, 0.85);
    ctx.hitBoss(p, 24);
    this.cuts++;
    if (this.cuts % 4 === 1) ctx.sound.playCleave();
  }

  /** The ground where the camera looks, kept inside the dome. */
  private lookPoint(ctx: SpellContext): THREE.Vector3 {
    const out = new THREE.Vector3();
    const dir = ctx.camera.getWorldDirection(this.tmpDir);
    const o = ctx.camera.position;
    for (let d = 3; d <= 70; d += 1.5) {
      out.copy(o).addScaledVector(dir, d);
      if (out.y <= floorAt(ctx.terrain, out.x, out.z) + 0.3) break;
    }
    this.tmp.copy(out).sub(this.center).setY(0);
    const dist = this.tmp.length();
    if (dist > DOME_R * 0.92) {
      this.tmp.multiplyScalar((DOME_R * 0.92) / dist);
      out.set(this.center.x + this.tmp.x, out.y, this.center.z + this.tmp.z);
    }
    out.y = floorAt(ctx.terrain, out.x, out.z) + 0.6;
    return out;
  }
}
