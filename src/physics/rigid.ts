import * as THREE from 'three';
import type { BlockSpec, WeldSpec } from '../types';

export interface RigidBody {
  id: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Quaternion;
  angVel: THREE.Vector3;
  half: THREE.Vector3;
  radius: number;
  mass: number;
  invMass: number;
  fixed: boolean;
  asleep: boolean;
  sleepTimer: number;
  color: THREE.Color;
  kind: BlockSpec['kind'];
  captured: boolean; // held by Gather orb
  label?: string;
}

export interface WeldJoint {
  a: number;
  b: number;
  localOffset: THREE.Vector3;
  relRot: THREE.Quaternion;
  strength: number;
  broken: boolean;
}

/**
 * 轻量级 3D 刚体与可断裂焊接物理引擎：
 * - 独立于图形接口，纯 TS 运行在 60Hz 子步，兼容任意桌面与移动浏览器；
 * - 支持建筑砌筑焊接、应力/爆炸断焊、一剑断山视平面切割及 30Hz 时间倒流恢复。
 */
export class RigidWorld {
  readonly bodies: RigidBody[] = [];
  readonly welds: WeldJoint[] = [];
  readonly breakOrder: number[] = [];
  private groundHeightFn: (x: number, z: number) => number;
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler();

  constructor(groundHeightFn: (x: number, z: number) => number) {
    this.groundHeightFn = groundHeightFn;
  }

  clear(): void {
    this.bodies.length = 0;
    this.welds.length = 0;
    this.breakOrder.length = 0;
  }

  loadStructure(blocks: BlockSpec[], weldSpecs: WeldSpec[]): void {
    this.clear();
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const hx = b.half[0], hy = b.half[1], hz = b.half[2];
      const vol = hx * hy * hz * 8;
      const density = b.kind === 'stone' || b.kind === 'jade' ? 2.4 : b.kind === 'gold' ? 3.2 : 1.1;
      const mass = b.fixed ? 0 : Math.max(0.4, vol * density);
      const rot = b.rot ? new THREE.Quaternion(...b.rot) : new THREE.Quaternion();
      this.bodies.push({
        id: i,
        pos: new THREE.Vector3(...b.pos),
        vel: new THREE.Vector3(),
        rot,
        angVel: new THREE.Vector3(),
        half: new THREE.Vector3(hx, hy, hz),
        radius: Math.hypot(hx, hy, hz),
        mass,
        invMass: b.fixed ? 0 : 1 / mass,
        fixed: Boolean(b.fixed),
        asleep: !b.fixed,
        sleepTimer: 0,
        color: new THREE.Color(b.color),
        kind: b.kind,
        captured: false,
        label: b.label,
      });
    }

    for (const w of weldSpecs) {
      const A = this.bodies[w.a];
      const B = this.bodies[w.b];
      if (!A || !B) continue;
      const offset = B.pos.clone().sub(A.pos).applyQuaternion(A.rot.clone().invert());
      const relRot = A.rot.clone().invert().multiply(B.rot);
      this.welds.push({
        a: w.a,
        b: w.b,
        localOffset: offset,
        relRot,
        strength: w.strength,
        broken: false,
      });
    }
  }

  wakeAllNear(center: THREE.Vector3, radius: number): void {
    const r2 = radius * radius;
    for (const b of this.bodies) {
      if (b.fixed) continue;
      if (b.pos.distanceToSquared(center) <= r2) {
        b.asleep = false;
        b.sleepTimer = 0;
      }
    }
  }

  /** 对指定球域施加爆炸冲击并撕裂超负荷焊点 */
  blast(center: THREE.Vector3, radius: number, power: number, upwardBoost = 0.55): number {
    let brokenNow = 0;
    const r2 = radius * radius;

    for (let i = 0; i < this.welds.length; i++) {
      const w = this.welds[i];
      if (w.broken) continue;
      const A = this.bodies[w.a];
      const B = this.bodies[w.b];
      const midX = (A.pos.x + B.pos.x) * 0.5 - center.x;
      const midY = (A.pos.y + B.pos.y) * 0.5 - center.y;
      const midZ = (A.pos.z + B.pos.z) * 0.5 - center.z;
      const d = Math.hypot(midX, midY, midZ);
      if (d < radius) {
        const falloff = 1 - d / radius;
        if (power * falloff > w.strength * 0.35) {
          w.broken = true;
          this.breakOrder.push(i);
          brokenNow++;
          A.asleep = false;
          B.asleep = false;
        }
      }
    }

    for (const b of this.bodies) {
      if (b.fixed || b.captured) continue;
      const dx = b.pos.x - center.x;
      const dy = b.pos.y - center.y;
      const dz = b.pos.z - center.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) || 0.1;
      const falloff = 1 - d / radius;
      b.asleep = false;
      b.sleepTimer = 0;
      const imp = (power * falloff * 1.45) / Math.max(0.6, Math.sqrt(b.mass));
      b.vel.x += (dx / d) * imp;
      b.vel.y += (dy / d + upwardBoost) * imp;
      b.vel.z += (dz / d) * imp;
      b.angVel.x += (Math.random() - 0.5) * imp * 1.4;
      b.angVel.y += (Math.random() - 0.5) * imp * 1.4;
      b.angVel.z += (Math.random() - 0.5) * imp * 1.4;
    }

    return brokenNow;
  }

  /** 沿「一剑断山」平面法线切开交叉焊点并将上侧砖石抛起 */
  cleavePlane(planePoint: THREE.Vector3, planeNormal: THREE.Vector3, maxDist: number): number {
    let severed = 0;
    const n = planeNormal.clone().normalize();
    if (n.y < 0) n.negate();

    for (let i = 0; i < this.welds.length; i++) {
      const w = this.welds[i];
      if (w.broken) continue;
      const A = this.bodies[w.a];
      const B = this.bodies[w.b];
      const mid = this.tmpV.copy(A.pos).add(B.pos).multiplyScalar(0.5);
      if (mid.distanceTo(planePoint) > maxDist) continue;
      const dA = this.tmpV2.copy(A.pos).sub(planePoint).dot(n);
      const dB = B.pos.clone().sub(planePoint).dot(n);
      const distPlane = Math.abs(mid.sub(planePoint).dot(n));
      if (dA * dB <= 0.12 || distPlane < 1.35) {
        w.broken = true;
        this.breakOrder.push(i);
        severed++;
        A.asleep = false;
        B.asleep = false;
      }
    }

    for (const b of this.bodies) {
      if (b.fixed) continue;
      if (b.pos.distanceTo(planePoint) > maxDist) continue;
      const side = this.tmpV.copy(b.pos).sub(planePoint).dot(n);
      if (Math.abs(side) < 3.6) {
        b.asleep = false;
        b.sleepTimer = 0;
        const kick = side >= 0 ? 7.5 : -2.2;
        b.vel.addScaledVector(n, kick);
        b.vel.y += side >= 0 ? 4.5 : 0;
        b.angVel.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
      }
    }
    return severed;
  }

  /** 千钧重压：对领域内施加高倍重力并压断下层焊点 */
  crushRegion(center: THREE.Vector3, radius: number, strength: number, dt: number): void {
    const r2 = radius * radius;
    for (let i = 0; i < this.welds.length; i++) {
      const w = this.welds[i];
      if (w.broken) continue;
      const A = this.bodies[w.a];
      const B = this.bodies[w.b];
      const dx = (A.pos.x + B.pos.x) * 0.5 - center.x;
      const dz = (A.pos.z + B.pos.z) * 0.5 - center.z;
      if (dx * dx + dz * dz < r2 && Math.random() < dt * strength * 2.2) {
        w.broken = true;
        this.breakOrder.push(i);
        A.asleep = false;
        B.asleep = false;
      }
    }
    for (const b of this.bodies) {
      if (b.fixed || b.captured) continue;
      const dx = b.pos.x - center.x;
      const dz = b.pos.z - center.z;
      if (dx * dx + dz * dz < r2) {
        b.asleep = false;
        b.sleepTimer = 0;
        b.vel.y -= 28 * strength * dt;
      }
    }
  }

  step(dt: number): void {
    if (dt <= 0) return;
    const subDt = Math.min(dt, 1 / 45);
    const gravity = -18.5;

    // 1. 积分未休眠刚体
    for (const b of this.bodies) {
      if (b.fixed || b.asleep || b.captured) continue;
      b.vel.y += gravity * subDt;
      b.vel.multiplyScalar(Math.max(0, 1 - 0.15 * subDt));
      b.angVel.multiplyScalar(Math.max(0, 1 - 0.55 * subDt));

      b.pos.addScaledVector(b.vel, subDt);

      const angSpeed = b.angVel.length();
      if (angSpeed > 1e-4) {
        this.tmpV.copy(b.angVel).divideScalar(angSpeed);
        this.tmpQ.setFromAxisAngle(this.tmpV, angSpeed * subDt);
        b.rot.premultiply(this.tmpQ).normalize();
      }
    }

    // 2. 焊接约束（若拉扯过大则原地断裂，产生连锁坍塌）
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < this.welds.length; i++) {
        const w = this.welds[i];
        if (w.broken) continue;
        const A = this.bodies[w.a];
        const B = this.bodies[w.b];
        if ((A.fixed || A.asleep) && (B.fixed || B.asleep)) continue;

        const targetPos = this.tmpV.copy(w.localOffset).applyQuaternion(A.rot).add(A.pos);
        const err = this.tmpV2.copy(targetPos).sub(B.pos);
        const errLen = err.length();

        if (errLen > 0.28 + w.strength * 0.04) {
          w.broken = true;
          this.breakOrder.push(i);
          A.asleep = false;
          B.asleep = false;
          continue;
        }

        const totInv = A.invMass + B.invMass;
        if (totInv <= 0) continue;
        const stiff = 0.65;
        if (!A.fixed) A.pos.addScaledVector(err, -stiff * (A.invMass / totInv));
        if (!B.fixed) B.pos.addScaledVector(err, stiff * (B.invMass / totInv));

        // 旋转对齐
        this.tmpQ.copy(A.rot).multiply(w.relRot);
        if (!B.fixed) B.rot.slerp(this.tmpQ, 0.45);
        // 速度阻尼同步
        if (!A.fixed && !B.fixed) {
          const avgVx = (A.vel.x + B.vel.x) * 0.5;
          const avgVy = (A.vel.y + B.vel.y) * 0.5;
          const avgVz = (A.vel.z + B.vel.z) * 0.5;
          A.vel.lerp(this.tmpV.set(avgVx, avgVy, avgVz), 0.35);
          B.vel.lerp(this.tmpV, 0.35);
        }
      }
    }

    // 3. 地面与基座碰撞 + 休眠判断
    for (const b of this.bodies) {
      if (b.fixed || b.asleep || b.captured) continue;
      // 估计旋转后的最低高度偏移
      this.tmpE.setFromQuaternion(b.rot);
      const effHalfY =
        Math.abs(Math.cos(this.tmpE.x) * Math.cos(this.tmpE.z)) * b.half.y +
        Math.abs(Math.sin(this.tmpE.z)) * b.half.x +
        Math.abs(Math.sin(this.tmpE.x)) * b.half.z;
      const gy = this.groundHeightFn(b.pos.x, b.pos.z);
      const floorY = gy + Math.min(b.radius * 0.85, effHalfY);

      if (b.pos.y < floorY) {
        b.pos.y = floorY;
        if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.18;
        b.vel.x *= 0.84;
        b.vel.z *= 0.84;
        b.angVel.multiplyScalar(0.82);
      }

      if (b.pos.y <= floorY + 0.04 && b.vel.lengthSq() < 0.08 && b.angVel.lengthSq() < 0.1) {
        b.sleepTimer += subDt;
        if (b.sleepTimer > 0.45) {
          b.asleep = true;
          b.vel.set(0, 0, 0);
          b.angVel.set(0, 0, 0);
        }
      } else {
        b.sleepTimer = 0;
      }
    }

    // 4. 唤醒刚体之间的简易球体防穿插（控制成本仅扫活跃刚体）
    const active: RigidBody[] = [];
    for (const b of this.bodies) if (!b.fixed && !b.asleep && !b.captured) active.push(b);
    for (let i = 0; i < active.length; i++) {
      const A = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const B = active[j];
        const minDist = (A.half.x + A.half.y + A.half.z + B.half.x + B.half.y + B.half.z) * 0.34;
        const dx = B.pos.x - A.pos.x;
        const dy = B.pos.y - A.pos.y;
        const dz = B.pos.z - A.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 1e-5 && d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          const push = (minDist - d) * 0.35;
          const nx = dx / d, ny = dy / d, nz = dz / d;
          A.pos.x -= nx * push; A.pos.y -= ny * push; A.pos.z -= nz * push;
          B.pos.x += nx * push; B.pos.y += ny * push; B.pos.z += nz * push;
        }
      }
    }
  }

  /** 将已断焊点回退至目标计数（用于 Time 光阴逆转） */
  restoreWeldsTo(targetBrokenCount: number): void {
    while (this.breakOrder.length > targetBrokenCount) {
      const idx = this.breakOrder.pop()!;
      if (this.welds[idx]) this.welds[idx].broken = false;
    }
  }

  /** 简易射线命中检测，用于法术定位与瞬发雷电打击 */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { index: number; distance: number; point: THREE.Vector3 } | null {
    let bestIdx = -1;
    let bestT = maxDist;
    const oc = this.tmpV;
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      if (b.captured) continue;
      oc.copy(b.pos).sub(origin);
      const proj = oc.dot(dir);
      if (proj < 0 || proj > bestT) continue;
      const d2 = oc.lengthSq() - proj * proj;
      const r = b.radius * 0.88;
      if (d2 <= r * r) {
        const hitT = Math.max(0, proj - Math.sqrt(r * r - d2));
        if (hitT < bestT) {
          bestT = hitT;
          bestIdx = i;
        }
      }
    }
    if (bestIdx < 0) return null;
    return {
      index: bestIdx,
      distance: bestT,
      point: origin.clone().addScaledVector(dir, bestT),
    };
  }
}
