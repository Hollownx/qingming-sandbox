import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SwordForm } from '../types';
import { RigidWorld } from '../physics/rigid';
import { CultivationTerrain } from '../world/terrain';
import { VfxSystem } from '../vfx/particles';

function buildHanSwordGeometry(): THREE.BufferGeometry {
  const blade = new THREE.ConeGeometry(0.11, 2.35, 4);
  blade.scale(0.38, 1, 1);
  blade.rotateX(Math.PI / 2);
  blade.translate(0, 0, 1.0);

  const guard = new THREE.BoxGeometry(0.46, 0.08, 0.14);
  guard.translate(0, 0, -0.2);

  const hilt = new THREE.CylinderGeometry(0.045, 0.055, 0.65, 6);
  hilt.rotateX(Math.PI / 2);
  hilt.translate(0, 0, -0.58);

  return mergeGeometries([blade, guard, hilt]) ?? blade;
}

/**
 * 青竹蜂云剑阵引擎（融合 NicoleZ-code/TheSwordArray 与 Brando-2077/sword-array-3d 算法并重写为纯 Three.js）：
 * - 修复 F01：使用独立 Float32Array 存储每口飞剑缩放，确保第 0 号镇派主剑真正放大至 5.5 倍；
 * - 修复 F02：全部物理积分使用真实 dt（并服从 timeScale 时停/慢放倍率）；
 * - 新增实景破坏交互：游龙与大庚坠斩直接向刚体建筑施加冲量并引爆碎石火花。
 */
export class SwordArrayController {
  readonly maxSwords: number;
  activeCount: number;
  form: SwordForm = 'LOTUS';

  private swordMesh: THREE.InstancedMesh;
  private auraMesh: THREE.InstancedMesh;
  private shieldSphere: THREE.Mesh;
  private skyCircle: THREE.Mesh;
  private skyCircleMat: THREE.ShaderMaterial;
  private lightningLines: THREE.LineSegments;

  private pos: THREE.Vector3[] = [];
  private vel: THREE.Vector3[] = [];
  private scales: Float32Array;
  private pathHistory: THREE.Vector3[] = [];
  private lastDir = new THREE.Vector3(0, 0, -1);

  private dummy = new THREE.Object3D();
  private tmpTarget = new THREE.Vector3();
  private tmpDesired = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();
  private dagengIntensity = 0;
  private hitCooldown = 0;

  constructor(scene: THREE.Scene, maxSwords = 300) {
    this.maxSwords = maxSwords;
    this.activeCount = maxSwords;
    this.scales = new Float32Array(maxSwords);
    for (let i = 0; i < maxSwords; i++) {
      this.scales[i] = i < 12 ? 0.34 : 0;
      this.pos.push(new THREE.Vector3(0, 2.2, 22.5));
      this.vel.push(new THREE.Vector3());
    }
    for (let i = 0; i < 240; i++) {
      this.pathHistory.push(new THREE.Vector3(0, 4, 0));
    }

    const swordGeo = buildHanSwordGeometry();
    const swordMat = new THREE.MeshStandardMaterial({
      color: 0xd1fae5,
      emissive: 0x10b981,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.22,
      transparent: true,
      opacity: 0.96,
    });
    this.swordMesh = new THREE.InstancedMesh(swordGeo, swordMat, maxSwords);
    this.swordMesh.frustumCulled = false;
    scene.add(this.swordMesh);

    const auraGeo = new THREE.ConeGeometry(0.14, 2.45, 4);
    auraGeo.scale(0.45, 1, 1);
    auraGeo.rotateX(Math.PI / 2);
    auraGeo.translate(0, 0, 1.0);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.auraMesh = new THREE.InstancedMesh(auraGeo, auraMat, maxSwords);
    this.auraMesh.frustumCulled = false;
    scene.add(this.auraMesh);

    // 青莲护体球罩
    this.shieldSphere = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 24, 18),
      new THREE.MeshBasicMaterial({
        color: 0x4ef5bc,
        transparent: true,
        opacity: 0,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(this.shieldSphere);

    // 大庚天空金色法阵
    this.skyCircleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;
        void main() {
          float d = distance(vUv, vec2(0.5));
          float r1 = smoothstep(0.47, 0.478, d) - smoothstep(0.49, 0.495, d);
          float r2 = smoothstep(0.39, 0.396, d) - smoothstep(0.405, 0.41, d);
          float ang = atan(vUv.y - 0.5, vUv.x - 0.5);
          float runes = smoothstep(0.55, 0.9, sin(ang * 16.0 + uTime * 1.8));
          float band = runes * step(0.405, d) * step(d, 0.47);
          vec3 col = vec3(1.0, 0.86, 0.32);
          gl_FragColor = vec4(col, (r1 + r2 + band * 0.55) * uOpacity);
        }
      `,
    });
    this.skyCircle = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), this.skyCircleMat);
    this.skyCircle.rotation.x = -Math.PI / 2;
    this.skyCircle.visible = false;
    scene.add(this.skyCircle);

    // 辟邪神雷连线（100段）
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(100 * 6), 3));
    const lMat = new THREE.LineBasicMaterial({
      color: 0xffdf4d,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    this.lightningLines = new THREE.LineSegments(lGeo, lMat);
    this.lightningLines.frustumCulled = false;
    this.lightningLines.visible = false;
    scene.add(this.lightningLines);
  }

  setCount(count: number): void {
    this.activeCount = Math.min(this.maxSwords, Math.max(12, count));
    this.swordMesh.count = this.activeCount;
    this.auraMesh.count = this.activeCount;
  }

  pushPath(target: THREE.Vector3): void {
    const last = this.pathHistory[0];
    const diff = this.tmpDesired.copy(target).sub(last);
    if (diff.lengthSq() > 0.04) {
      this.lastDir.copy(diff.normalize());
      this.pathHistory.pop();
      this.pathHistory.unshift(target.clone());
    }
  }

  /** 大庚剑阵蓄力释放：百剑贯落砸击地面与建筑 */
  unleashDagengStrike(
    center: THREE.Vector3,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    rigid.blast(center, 15, 22, 0.7);
    terrain.ignite(center.x, center.z, 7, true);
    vfx.burst(center, '#ffe066', 45, 16, 0.45);
    onBossHit?.(center, 220);
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    aimPoint: THREE.Vector3,
    form: SwordForm,
    rigid: RigidWorld,
    vfx: VfxSystem,
    onBossHit?: (pos: THREE.Vector3, dmg: number) => void
  ): void {
    this.form = form;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);

    const targetCenter =
      form === 'LOTUS'
        ? playerPos.clone().add(new THREE.Vector3(0, 4.4, -0.4))
        : form === 'SHIELD'
          ? playerPos.clone().add(new THREE.Vector3(0, 1.4, 0))
          : aimPoint;

    if (form === 'DRAGON') {
      this.pushPath(aimPoint);
    }

    const n = this.activeCount;
    const isDageng = form === 'DAGENG';
    this.dagengIntensity = THREE.MathUtils.lerp(this.dagengIntensity, isDageng ? 1 : 0, Math.min(1, dt * 2.5));

    for (let i = 0; i < n; i++) {
      const p = this.pos[i];
      const v = this.vel[i];
      let wantScale = 1.0;

      if (form === 'SHIELD') {
        const phi = Math.acos(1 - (2 * (i + 0.5)) / n);
        const th = Math.PI * (1 + Math.sqrt(5)) * i + elapsed * 2.6;
        const r = 4.1;
        this.tmpTarget.set(
          targetCenter.x + r * Math.sin(phi) * Math.cos(th),
          targetCenter.y + r * Math.cos(phi),
          targetCenter.z + r * Math.sin(phi) * Math.sin(th)
        );
      } else if (form === 'LOTUS') {
        if (i < 12) {
          wantScale = 0.34;
          const span = (i / 11 - 0.5) * 2.1;
          const r = 0.92 + (i % 2) * 0.24;
          this.tmpTarget.set(
            playerPos.x + Math.sin(span) * r,
            playerPos.y + 1.48 + Math.cos(span) * r * 0.55 + Math.sin(elapsed * 2.2 + i) * 0.06,
            playerPos.z + 0.55
          );
        } else {
          wantScale = 0;
          this.tmpTarget.set(playerPos.x, playerPos.y + 1.5, playerPos.z + 0.5);
        }
      } else if (form === 'DAGENG') {
        if (i === 0) {
          wantScale = 5.5;
          this.tmpTarget.set(targetCenter.x, targetCenter.y + 14, targetCenter.z);
        } else {
          wantScale = 1.45;
          const eff = i - 1;
          const layers = 10;
          const per = Math.max(1, Math.floor((n - 1) / layers));
          const layer = Math.min(layers - 1, Math.floor(eff / per));
          const inLayer = eff % per;
          const rad = 8.5 + layer * 1.35;
          const dir = layer % 2 === 0 ? 1 : -1;
          const th = (inLayer / per) * Math.PI * 2 + elapsed * 0.7 * dir;
          const hJitter = (Math.sin(eff * 13.1) * 0.5 + 0.5 - 0.5) * 14;
          this.tmpTarget.set(
            targetCenter.x + Math.cos(th) * rad,
            targetCenter.y + 11 + hJitter,
            targetCenter.z + Math.sin(th) * rad
          );
        }
      } else {
        // DRAGON
        if (i < 5) {
          this.tmpTarget.set(
            targetCenter.x + Math.sin(elapsed * 8 + i) * 0.45,
            targetCenter.y + Math.cos(elapsed * 8 + i) * 0.45,
            targetCenter.z + Math.sin(elapsed * 6 + i) * 0.45
          );
        } else {
          const idxA = Math.min(this.pathHistory.length - 1, Math.floor(i * 0.75));
          const ph = this.pathHistory[idxA];
          this.tmpTarget.set(
            ph.x + Math.sin(elapsed * 9 + i * 0.45) * 0.7,
            ph.y + Math.cos(elapsed * 8 + i * 0.45) * 0.7,
            ph.z + Math.sin(elapsed * 7 + i * 0.35) * 0.7
          );
        }
      }

      // 帧率无关的转向力积分
      this.tmpDesired.copy(this.tmpTarget).sub(p);
      const dist = this.tmpDesired.length();
      if (dist > 1e-4) {
        this.tmpDesired.divideScalar(dist);
        const topSpd = form === 'SHIELD' || dist > 5 ? 52 : 28;
        const spd = dist < 4 ? topSpd * (dist / 4) : topSpd;
        this.tmpDesired.multiplyScalar(spd).sub(v);
        v.addScaledVector(this.tmpDesired, Math.min(1, dt * 8.5));
      }
      p.addScaledVector(v, dt);

      // F01 修复：每口剑拥有独立缩放通道
      this.scales[i] = THREE.MathUtils.lerp(this.scales[i], wantScale, Math.min(1, dt * 4.5));
      const sc = this.scales[i];

      this.dummy.position.copy(p);
      if (form === 'DAGENG') {
        this.dummy.lookAt(p.x, p.y - 10, p.z);
      } else if (form === 'SHIELD') {
        this.tmpLook.copy(p).sub(targetCenter).add(p);
        this.dummy.lookAt(this.tmpLook);
      } else if (v.lengthSq() > 0.6) {
        this.tmpLook.copy(p).add(v);
        this.dummy.lookAt(this.tmpLook);
      } else {
        this.dummy.lookAt(targetCenter);
      }
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.swordMesh.setMatrixAt(i, this.dummy.matrix);

      this.dummy.scale.setScalar(sc * 1.12);
      this.dummy.updateMatrix();
      this.auraMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.swordMesh.instanceMatrix.needsUpdate = true;
    this.auraMesh.visible = form === 'DRAGON' || form === 'DAGENG';
    if (this.auraMesh.visible) this.auraMesh.instanceMatrix.needsUpdate = true;

    // 游龙形态下对接触刚体的飞剑施加撞击破坏
    if (form === 'DRAGON' && this.hitCooldown <= 0) {
      this.hitCooldown = 0.14;
      const head = this.pos[0];
      rigid.blast(head, 2.8, 7.5, 0.35);
      vfx.spawn(head.x, head.y, head.z, (Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 4, '#34f5a5', 0.4, 0.2, 0.02);
      onBossHit?.(head, 16);
    }

    // 护盾可视化
    const shMat = this.shieldSphere.material as THREE.MeshBasicMaterial;
    shMat.opacity = THREE.MathUtils.lerp(shMat.opacity, form === 'SHIELD' ? 0.25 : 0, Math.min(1, dt * 8));
    this.shieldSphere.visible = shMat.opacity > 0.01;
    if (this.shieldSphere.visible) {
      this.shieldSphere.position.copy(targetCenter);
      this.shieldSphere.rotation.y += dt * 1.4;
    }

    // 大庚法阵与金雷电弧
    this.skyCircleMat.uniforms.uTime.value = elapsed;
    this.skyCircleMat.uniforms.uOpacity.value = this.dagengIntensity;
    this.skyCircle.visible = this.dagengIntensity > 0.02;
    if (this.skyCircle.visible) {
      this.skyCircle.position.set(targetCenter.x, targetCenter.y + 22, targetCenter.z);
      this.skyCircle.rotation.z = elapsed * 0.22;
    }

    const flash = Math.sin(elapsed * 22) > 0.25 && this.dagengIntensity > 0.2;
    this.lightningLines.visible = flash;
    if (flash) {
      const attr = this.lightningLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      let ptr = 0;
      const count = Math.floor(30 + this.dagengIntensity * 65);
      for (let k = 0; k < count && ptr + 6 <= arr.length; k++) {
        const a = this.pos[(Math.random() * n) | 0];
        const b = this.pos[(Math.random() * n) | 0];
        if (a.distanceTo(b) < 16) {
          arr[ptr++] = a.x; arr[ptr++] = a.y; arr[ptr++] = a.z;
          arr[ptr++] = b.x; arr[ptr++] = b.y; arr[ptr++] = b.z;
        }
      }
      while (ptr < arr.length) arr[ptr++] = 0;
      attr.needsUpdate = true;
    }
  }

  getLeadPositions(out: THREE.Vector3[], max = 12): void {
    const count = Math.min(max, this.activeCount);
    const step = Math.max(1, Math.floor(this.activeCount / Math.max(1, count)));
    out.length = 0;
    for (let i = 0; i < count; i++) {
      out.push(this.pos[(i * step) % this.activeCount]);
    }
  }
}
