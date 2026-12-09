import * as THREE from 'three';
import type { SnapshotEntry } from '../types';
import { RigidWorld } from '../physics/rigid';
import { CultivationTerrain, GRID_N } from '../world/terrain';

const MAX_SNAPSHOTS = 300; // 30Hz × 10 秒

/**
 * 太初因果 · 30Hz 增量时间倒流系统：
 * - 正向运行时记录运动刚体位姿、断焊数、地表火冰格子与弹坑数；
 * - 倒流期间逆向回放并插入八卦光阴盘，松手后将状态完美交还刚体物理。
 */
export class TimeKarmaSystem {
  mode: 'run' | 'stop' | 'rewind' = 'run';
  private log: SnapshotEntry[] = [];
  private acc = 0;
  private worldTime = 0;
  private dialMesh: THREE.Mesh;
  private dialMat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    this.dialMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uColor: { value: new THREE.Color('#ffd98a') },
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
    this.dialMesh = new THREE.Mesh(new THREE.PlaneGeometry(75, 75), this.dialMat);
    this.dialMesh.rotation.x = Math.PI / 2;
    this.dialMesh.position.set(0, 44, -10);
    this.dialMesh.visible = false;
    scene.add(this.dialMesh);
  }

  toggleStop(): void {
    this.mode = this.mode === 'run' ? 'stop' : 'run';
  }

  setRewind(on: boolean): void {
    if (on) this.mode = 'rewind';
    else if (this.mode === 'rewind') this.mode = 'stop';
  }

  clearHistory(): void {
    this.log.length = 0;
    this.mode = 'run';
  }

  record(dt: number, rigid: RigidWorld, terrain: CultivationTerrain): void {
    if (this.mode !== 'run') return;
    this.worldTime += dt;
    this.acc += dt;
    if (this.acc < 1 / 30) return;
    this.acc = 0;

    const activeIdx: number[] = [];
    for (let i = 0; i < rigid.bodies.length; i++) {
      if (!rigid.bodies[i].fixed && !rigid.bodies[i].asleep) activeIdx.push(i);
    }

    const n = activeIdx.length;
    const movedIdx = Uint16Array.from(activeIdx);
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const rot = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const b = rigid.bodies[activeIdx[i]];
      pos[i * 3] = b.pos.x; pos[i * 3 + 1] = b.pos.y; pos[i * 3 + 2] = b.pos.z;
      vel[i * 3] = b.vel.x; vel[i * 3 + 1] = b.vel.y; vel[i * 3 + 2] = b.vel.z;
      rot[i * 4] = b.rot.x; rot[i * 4 + 1] = b.rot.y; rot[i * 4 + 2] = b.rot.z; rot[i * 4 + 3] = b.rot.w;
    }

    const cells = GRID_N * GRID_N;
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
      brokenWelds: rigid.breakOrder.length,
      burnt,
      frozen,
      heat: terrain.heat.slice(),
      craterCount: terrain.craters.length,
    });
    if (this.log.length > MAX_SNAPSHOTS) this.log.shift();
  }

  stepRewind(dt: number, elapsed: number, rigid: RigidWorld, terrain: CultivationTerrain): void {
    const showDial = this.mode !== 'run';
    this.dialMat.uniforms.uTime.value = this.mode === 'rewind' ? -elapsed * 2.8 : elapsed * 0.15;
    this.dialMat.uniforms.uColor.value.set(this.mode === 'rewind' ? '#ffd98a' : '#a7d6ff');
    this.dialMat.uniforms.uAlpha.value = THREE.MathUtils.lerp(
      this.dialMat.uniforms.uAlpha.value,
      showDial ? 0.55 : 0,
      Math.min(1, dt * 6)
    );
    this.dialMesh.visible = this.dialMat.uniforms.uAlpha.value > 0.02;

    if (this.mode !== 'rewind' || this.log.length === 0) return;

    // 每次逆转弹出 2 条快照（约 2 倍速倒流）
    const steps = Math.min(this.log.length, 2);
    let snap: SnapshotEntry | undefined;
    for (let s = 0; s < steps; s++) snap = this.log.pop();
    if (!snap) return;

    this.worldTime = snap.t;
    for (let i = 0; i < snap.movedIdx.length; i++) {
      const b = rigid.bodies[snap.movedIdx[i]];
      if (!b) continue;
      b.pos.set(snap.pos[i * 3], snap.pos[i * 3 + 1], snap.pos[i * 3 + 2]);
      b.vel.set(snap.vel[i * 3], snap.vel[i * 3 + 1], snap.vel[i * 3 + 2]);
      b.rot.set(snap.rot[i * 4], snap.rot[i * 4 + 1], snap.rot[i * 4 + 2], snap.rot[i * 4 + 3]);
      b.asleep = false;
    }
    rigid.restoreWeldsTo(snap.brokenWelds);

    terrain.popCratersTo(snap.craterCount);
    terrain.heat.set(snap.heat);
    terrain.activeFire.clear();
    for (let i = 0; i < snap.burnt.length; i++) {
      terrain.stateData[i * 4] = snap.burnt[i];
      terrain.stateData[i * 4 + 1] = snap.frozen[i];
      terrain.stateData[i * 4 + 2] = Math.min(255, (snap.heat[i] * 255) | 0);
      if (snap.heat[i] > 0.02) terrain.activeFire.add(i);
    }
    terrain.stateTex.needsUpdate = true;
  }
}
