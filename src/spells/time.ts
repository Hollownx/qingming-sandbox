import * as THREE from 'three';
import type { SnapshotEntry, SpellKey, TimeMode } from '../types';
import type { CastInput, Spell, SpellContext } from './spell';
import { SPELL_MAP } from './registry';

const TIME_COLOUR = SPELL_MAP.time.colour;
const STOP_COLOUR = '#a7d6ff';

const MAX_SNAPSHOTS = 300; // 30 Hz × ten seconds
const SNAPSHOT_HZ = 30;
/** Snapshots unwound a second: four times the recording rate. */
const REWIND_RATE = 120;
/** How long the button must stay down on a stopped world before it starts winding back. */
const REWIND_HOLD = 0.3;

/**
 * Time: press to stop the world, hold to wind it back, press again to let it
 * go. The spell owns the snapshot history — 30 Hz of every moving body, the
 * broken welds, the burnt/frozen/heat field and the crater count — and keeps
 * it running from `update`, so the history carries on being written (and
 * unwound) whichever spell the wizard has in hand.
 */
export class TimeSpell implements Spell {
  readonly key: SpellKey = 'time';
  charge = 0;
  worldPace = 1;
  timeMode: TimeMode = 'run';

  private readonly log: SnapshotEntry[] = [];
  private readonly dial: THREE.Mesh;
  private readonly dialMat: THREE.ShaderMaterial;
  private readonly dialColour = new THREE.Color(TIME_COLOUR);
  private recordAcc = 0;
  private rewindAcc = 0;
  private worldTime = 0;
  private holdTime = 0;
  /** The history ran out while the button was still down. */
  private spent = false;
  private clock = 0;
  private alpha = 0;

  constructor(scene: THREE.Scene) {
    this.dialMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uColor: { value: this.dialColour },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uColor;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);
          float outer = 1.0 - smoothstep(0.01, 0.025, abs(r - 0.94));
          float inner = 1.0 - smoothstep(0.01, 0.02, abs(r - 0.56));
          float ticks = step(0.84, r) * step(r, 0.94) * smoothstep(0.6, 0.95, sin(a * 24.0 + uTime * 2.0));
          float bagua = step(0.56, r) * step(r, 0.72) * smoothstep(0.4, 0.9, sin(a * 8.0 - uTime * 1.1));
          float hand = step(r, 0.88) * (1.0 - smoothstep(0.02, 0.05, abs(sin(a - uTime * 1.8))));
          float g = outer + inner * 0.8 + ticks * 0.7 + bagua * 0.5 + hand * 0.75;
          gl_FragColor = vec4(uColor * 1.4, min(1.0, g) * uAlpha);
        }
      `,
    });
    this.dial = new THREE.Mesh(new THREE.PlaneGeometry(75, 75), this.dialMat);
    this.dial.rotation.x = Math.PI / 2;
    this.dial.visible = false;
    scene.add(this.dial);
  }

  step(ctx: SpellContext, realDt: number, _worldDt: number, inp: CastInput): void {
    if (inp.pressed) {
      // press stops it; pressing again lets it go
      this.timeMode = this.timeMode === 'run' ? 'stop' : 'run';
      this.holdTime = 0;
      this.spent = false;
      ctx.sound.playSwordHum(this.timeMode === 'run' ? 520 : 780);
      return;
    }
    if (this.timeMode === 'run') return;

    if (inp.held) {
      this.holdTime += realDt;
      if (this.timeMode === 'stop' && !this.spent && this.holdTime >= REWIND_HOLD) {
        this.timeMode = 'rewind';
        ctx.sound.playSwordHum(360);
      }
    } else {
      this.holdTime = 0;
      this.spent = false;
      if (this.timeMode === 'rewind') this.timeMode = 'stop';
    }
  }

  update(ctx: SpellContext, worldDt: number, realDt: number): void {
    this.clock += realDt;
    this.showDial(ctx, realDt);
    if (this.timeMode === 'run') this.record(ctx, worldDt);
    else if (this.timeMode === 'rewind') this.rewind(ctx, realDt);
  }

  reset(): void {
    this.log.length = 0;
    this.timeMode = 'run';
    this.recordAcc = 0;
    this.rewindAcc = 0;
    this.worldTime = 0;
    this.holdTime = 0;
    this.spent = false;
    this.alpha = 0;
    this.dialMat.uniforms.uAlpha.value = 0;
    this.dial.visible = false;
  }

  /** While the world runs, write down what moved and what the ground has become. */
  private record(ctx: SpellContext, dt: number): void {
    if (dt <= 0) return;
    this.worldTime += dt;
    this.recordAcc += dt;
    if (this.recordAcc < 1 / SNAPSHOT_HZ) return;
    this.recordAcc -= 1 / SNAPSHOT_HZ;

    const bodies = ctx.rigid.bodies;
    let moving = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.fixed && !b.asleep) moving++;
    }

    const movedIdx = new Uint16Array(moving);
    const pos = new Float32Array(moving * 3);
    const vel = new Float32Array(moving * 3);
    const rot = new Float32Array(moving * 4);
    let k = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.fixed || b.asleep) continue;
      movedIdx[k] = i;
      pos[k * 3] = b.pos.x;
      pos[k * 3 + 1] = b.pos.y;
      pos[k * 3 + 2] = b.pos.z;
      vel[k * 3] = b.vel.x;
      vel[k * 3 + 1] = b.vel.y;
      vel[k * 3 + 2] = b.vel.z;
      rot[k * 4] = b.rot.x;
      rot[k * 4 + 1] = b.rot.y;
      rot[k * 4 + 2] = b.rot.z;
      rot[k * 4 + 3] = b.rot.w;
      k++;
    }

    const terrain = ctx.terrain;
    const cells = terrain.heat.length;
    const burnt = new Uint8Array(cells);
    const frozen = new Uint8Array(cells);
    for (let i = 0; i < cells; i++) {
      burnt[i] = terrain.stateData[i * 4];
      frozen[i] = terrain.stateData[i * 4 + 1];
    }

    this.log.push({
      t: this.worldTime,
      movedIdx,
      pos,
      vel,
      rot,
      brokenWelds: ctx.rigid.breakOrder.length,
      burnt,
      frozen,
      heat: terrain.heat.slice(),
      craterCount: terrain.craters.length,
    });
    if (this.log.length > MAX_SNAPSHOTS) this.log.shift();
  }

  /** While it winds back, hand the world its own past back, newest first. */
  private rewind(ctx: SpellContext, realDt: number): void {
    this.rewindAcc += realDt * REWIND_RATE;
    let frames = Math.floor(this.rewindAcc);
    if (frames <= 0) return;
    this.rewindAcc -= frames;

    while (frames-- > 0 && this.log.length > 0) {
      const snap = this.log.pop();
      if (snap) this.apply(ctx, snap);
    }
    if (this.log.length === 0) {
      this.timeMode = 'stop';
      this.spent = true;
    }
  }

  private apply(ctx: SpellContext, snap: SnapshotEntry): void {
    const bodies = ctx.rigid.bodies;
    for (let i = 0; i < snap.movedIdx.length; i++) {
      const b = bodies[snap.movedIdx[i]];
      if (!b) continue;
      b.pos.set(snap.pos[i * 3], snap.pos[i * 3 + 1], snap.pos[i * 3 + 2]);
      b.vel.set(snap.vel[i * 3], snap.vel[i * 3 + 1], snap.vel[i * 3 + 2]);
      b.rot.set(snap.rot[i * 4], snap.rot[i * 4 + 1], snap.rot[i * 4 + 2], snap.rot[i * 4 + 3]);
      b.asleep = false;
      b.sleepTimer = 0;
    }
    ctx.rigid.restoreWeldsTo(snap.brokenWelds);

    const terrain = ctx.terrain;
    terrain.popCratersTo(snap.craterCount);
    terrain.heat.set(snap.heat);
    terrain.activeFire.clear();
    const state = terrain.stateData;
    for (let i = 0; i < snap.burnt.length; i++) {
      state[i * 4] = snap.burnt[i];
      state[i * 4 + 1] = snap.frozen[i];
      state[i * 4 + 2] = Math.min(255, (snap.heat[i] * 255) | 0);
      if (snap.heat[i] > 0.02) terrain.activeFire.add(i);
    }
    terrain.stateTex.needsUpdate = true;

    this.worldTime = snap.t;
  }

  /** The great dial overhead: blue while the world is held, gold while it winds back. */
  private showDial(ctx: SpellContext, dt: number): void {
    const winding = this.timeMode === 'rewind';
    this.dialMat.uniforms.uTime.value = winding ? -this.clock * 2.8 : this.clock * 0.15;
    this.dialColour.set(winding ? TIME_COLOUR : STOP_COLOUR);
    this.alpha += ((this.timeMode === 'run' ? 0 : 0.55) - this.alpha) * Math.min(1, dt * 6);
    this.dialMat.uniforms.uAlpha.value = this.alpha;
    this.dial.visible = this.alpha > 0.02;

    if (this.dial.visible) {
      const p = ctx.rig.playerPos;
      const follow = Math.min(1, dt * 4);
      this.dial.position.x += (p.x - this.dial.position.x) * follow;
      this.dial.position.z += (p.z - this.dial.position.z) * follow;
      this.dial.position.y = p.y + 40;
    }
  }
}
