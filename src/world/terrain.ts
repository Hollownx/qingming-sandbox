import * as THREE from 'three';

export const WORLD_SIZE = 220;
export const GRID_N = 160;
export const CELL_SIZE = WORLD_SIZE / GRID_N;
export const HALF_WORLD = WORLD_SIZE / 2;
export const WATER_LEVEL = -0.35;

interface Crater {
  x: number;
  z: number;
  r: number;
  depth: number;
  /** Set when the crater is a trench dug along a segment. */
  seg?: { ax: number; az: number; bx: number; bz: number };
}

/** Where the world's five buildings stand; the ground is flattened under each. */
export interface BuildingSite {
  key: 'keep' | 'cottage' | 'mill' | 'abbey' | 'tower';
  x: number;
  z: number;
  /** Radius of the flattened pad. */
  r: number;
  /** Height the pad is flattened to. */
  h: number;
}

export const BUILDING_SITES: readonly BuildingSite[] = [
  { key: 'keep', x: -24, z: -14, r: 10, h: 1.3 },
  { key: 'tower', x: 23, z: -12, r: 7.5, h: 1.2 },
  { key: 'cottage', x: -20, z: 14, r: 7, h: 1.0 },
  { key: 'mill', x: 12, z: 26, r: 7.5, h: 1.0 },
  { key: 'abbey', x: -33, z: -33, r: 12, h: 1.5 },
];

const NEAR = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function vnoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

/** Distance from a point to a trench's centre line, clamped to the segment. */
function distToSegment(x: number, z: number, s: { ax: number; az: number; bx: number; bz: number }): number {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / len2)) : 0;
  return Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t));
}

/**
 * 国风青绿山水与四通道元素状态场（tState）：
 * - R: 焦黑灰烬 (burnt)
 * - G: 寒冰霜冻 (frozen)
 * - B: 正在燃烧 (burning)
 * - A: 生机茂密 (lush)
 */
export class CultivationTerrain {
  readonly mesh: THREE.Mesh;
  readonly waterMesh: THREE.Mesh;
  readonly stateTex: THREE.DataTexture;
  readonly stateData = new Uint8Array(GRID_N * GRID_N * 4);
  readonly heat = new Float32Array(GRID_N * GRID_N);
  readonly fuel = new Float32Array(GRID_N * GRID_N);
  readonly fullFuel = new Float32Array(GRID_N * GRID_N);
  readonly reach = new Float32Array(GRID_N * GRID_N);
  readonly activeFire = new Set<number>();
  readonly craters: Crater[] = [];

  private geo: THREE.PlaneGeometry;
  private posAttr: THREE.BufferAttribute;
  private windDir = new THREE.Vector2(0.75, 0.45).normalize();
  private fireAcc = 0;

  // 平坦区：五座建筑的地基 + 北侧 Boss 擂台 + 中央论剑台
  private pads = [
    ...BUILDING_SITES.map((s) => ({ x: s.x, z: s.z, r: s.r, h: s.h })),
    { x: 0, z: -26, r: 10.0, h: 1.5 },
    { x: 0, z: 8, r: 9.0, h: 0.6 },
  ];

  constructor(scene: THREE.Scene) {
    this.geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID_N - 1, GRID_N - 1);
    this.geo.rotateX(-Math.PI / 2);
    this.posAttr = this.geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < this.posAttr.count; i++) {
      const x = this.posAttr.getX(i);
      const z = this.posAttr.getZ(i);
      this.posAttr.setY(i, this.computeBaseHeight(x, z));
    }
    this.geo.computeVertexNormals();

    this.stateTex = new THREE.DataTexture(
      this.stateData,
      GRID_N,
      GRID_N,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.stateTex.magFilter = THREE.LinearFilter;
    this.stateTex.minFilter = THREE.LinearFilter;
    this.stateTex.needsUpdate = true;

    for (let i = 0; i < GRID_N * GRID_N; i++) {
      const gx = -HALF_WORLD + ((i % GRID_N) + 0.5) * CELL_SIZE;
      const gz = -HALF_WORLD + (Math.floor(i / GRID_N) + 0.5) * CELL_SIZE;
      const h = this.heightAt(gx, gz);
      const isWater = h < WATER_LEVEL + 0.15;
      this.fullFuel[i] = this.fuel[i] = isWater ? 0 : 0.7 + 0.3 * vnoise(gx * 0.08, gz * 0.08);
      this.stateData[i * 4 + 3] = 90;
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.08,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.tState = { value: this.stateTex };
      shader.uniforms.uHalf = { value: HALF_WORLD };
      shader.uniforms.uInvSize = { value: 1 / WORLD_SIZE };
      shader.vertexShader =
        `varying vec3 vWorldPos;\n` +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader =
        `uniform sampler2D tState; uniform float uHalf; uniform float uInvSize; varying vec3 vWorldPos;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          vec2 mUv = (vWorldPos.xz + uHalf) * uInvSize;
          vec4 st = texture2D(tState, clamp(mUv, 0.001, 0.999));
          float h = vWorldPos.y;
          vec3 fresh = mix(vec3(0.16, 0.44, 0.14), vec3(0.34, 0.64, 0.20), smoothstep(0.0, 5.0, h));
          vec3 peakRock = vec3(0.36, 0.40, 0.36);
          vec3 shore = vec3(0.50, 0.40, 0.28);
          vec3 col = mix(shore, fresh, smoothstep(-0.35, 0.35, h));
          col = mix(col, peakRock, smoothstep(5.5, 16.0, h));
          // 蜿蜒暖赭泥土古道 + 边缘灵苔过渡
          float pathCenter = sin(vWorldPos.z * 0.08) * 3.0;
          float pathW = 1.65 + sin(vWorldPos.z * 0.23) * 0.30;
          float pathD = abs(vWorldPos.x - pathCenter);
          float onRoad = (1.0 - smoothstep(pathW * 0.55, pathW * 1.35, pathD)) * step(-30.0, vWorldPos.z) * step(vWorldPos.z, 28.0);
          vec3 dirtCol = mix(vec3(0.50, 0.38, 0.25), vec3(0.60, 0.47, 0.32), smoothstep(-28.0, 26.0, vWorldPos.z) * 0.5);
          col = mix(col, dirtCol, onRoad);
          // 焦黑、寒冰、余烬
          col = mix(col, vec3(0.11, 0.09, 0.08), st.r);
          col = mix(col, vec3(0.75, 0.92, 1.00), st.g * 0.88);
          col += vec3(1.2, 0.42, 0.06) * st.b * 1.5;
          diffuseColor.rgb *= col;
          `
        );
    };

    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);

    // 灵溪水镜（清澈晴空倒映池塘）
    const wGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshStandardMaterial({
      color: 0x2a768a,
      metalness: 0.65,
      roughness: 0.18,
      transparent: true,
      opacity: 0.84,
    });
    this.waterMesh = new THREE.Mesh(wGeo, wMat);
    this.waterMesh.position.y = WATER_LEVEL;
    this.waterMesh.receiveShadow = true;
    scene.add(this.waterMesh);
  }

  private computeBaseHeight(x: number, z: number): number {
    const r = Math.hypot(x, z);
    // 中央山门盆地 + 外围起伏山峦 + 西南侧灵溪洼地
    let h = 0.6 + vnoise(x * 0.025 + 3, z * 0.025 + 7) * 2.1 + vnoise(x * 0.08, z * 0.08) * 0.55;
    h += Math.max(0, (r - 48) * 0.24) * (0.65 + 0.6 * vnoise(x * 0.03, z * 0.03));
    // 北侧主峰（可被一剑断山）
    const hillD = Math.hypot(x - 4, z + 52);
    if (hillD < 26) h += 12 * Math.pow(1 - hillD / 26, 1.7);
    // 东侧灵溪池塘：a real lake, deep enough that the water plane shows through
    const streamD = Math.hypot(x - 26, z - 12);
    if (streamD < 22) {
      const k = 1 - streamD / 22;
      const mask = k * k * (3 - 2 * k);
      h = h * (1 - mask) + (WATER_LEVEL - 2.4) * mask;
    }

    for (const p of this.pads) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r) {
        const t = Math.max(0, Math.min(1, (d - p.r * 0.6) / (p.r * 0.4)));
        const blend = 1 - t * t * (3 - 2 * t);
        h = h * (1 - blend) + p.h * blend;
      }
    }
    return h;
  }

  heightAt(x: number, z: number): number {
    let h = this.computeBaseHeight(x, z);
    for (const c of this.craters) {
      const d = c.seg ? distToSegment(x, z, c.seg) : Math.hypot(x - c.x, z - c.z);
      if (d < c.r) {
        const k = 1 - d / c.r;
        h -= c.depth * k * k;
      }
    }
    return h;
  }

  /** True where the ground lies under the water surface. */
  isWaterAt(x: number, z: number): boolean {
    return this.heightAt(x, z) < WATER_LEVEL;
  }

  private gridIndex(x: number, z: number): number {
    const i = Math.floor((x + HALF_WORLD) / CELL_SIZE);
    const j = Math.floor((z + HALF_WORLD) / CELL_SIZE);
    if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) return -1;
    return j * GRID_N + i;
  }

  digCrater(x: number, z: number, radius: number, depth: number): void {
    this.craters.push({ x, z, r: radius, depth });
    this.rebuildHeights();
  }

  /**
   * A trench along a segment. It is one more entry on the crater list, so
   * `popCratersTo` (rewind) undoes it exactly like a crater.
   */
  digRavine(ax: number, az: number, bx: number, bz: number, width: number, depth: number): void {
    this.craters.push({
      x: (ax + bx) / 2,
      z: (az + bz) / 2,
      r: width,
      depth,
      seg: { ax, az, bx, bz },
    });
    this.rebuildHeights();
  }

  /** Fill in every crater or trench that reaches into the radius. */
  fillCraters(x: number, z: number, radius: number): void {
    let removed = 0;
    for (let i = this.craters.length - 1; i >= 0; i--) {
      const c = this.craters[i];
      const d = c.seg ? distToSegment(x, z, c.seg) : Math.hypot(x - c.x, z - c.z);
      if (d < radius + c.r) {
        this.craters.splice(i, 1);
        removed++;
      }
    }
    if (removed > 0) this.rebuildHeights();
  }

  popCratersTo(count: number): void {
    if (this.craters.length <= count) return;
    this.craters.length = count;
    this.rebuildHeights();
  }

  private rebuildHeights(): void {
    for (let i = 0; i < this.posAttr.count; i++) {
      const x = this.posAttr.getX(i);
      const z = this.posAttr.getZ(i);
      this.posAttr.setY(i, this.heightAt(x, z));
    }
    this.posAttr.needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  ignite(x: number, z: number, radius: number, scorchImmediate = false): void {
    const steps = Math.ceil(radius / CELL_SIZE);
    const ci = Math.floor((x + HALF_WORLD) / CELL_SIZE);
    const cj = Math.floor((z + HALF_WORLD) / CELL_SIZE);
    for (let dj = -steps; dj <= steps; dj++) {
      for (let di = -steps; di <= steps; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) continue;
        const gx = -HALF_WORLD + (i + 0.5) * CELL_SIZE;
        const gz = -HALF_WORLD + (j + 0.5) * CELL_SIZE;
        const d = Math.hypot(gx - x, gz - z);
        if (d > radius) continue;
        const idx = j * GRID_N + i;
        if (scorchImmediate) {
          this.stateData[idx * 4] = Math.max(this.stateData[idx * 4], 210);
        }
        this.stateData[idx * 4 + 1] = Math.max(0, this.stateData[idx * 4 + 1] - 120);
        if (this.fuel[idx] > 0.05 && this.stateData[idx * 4 + 1] < 80) {
          this.heat[idx] = Math.max(this.heat[idx], 0.85 * (1 - 0.5 * (d / radius)));
          this.reach[idx] = 1;
          this.activeFire.add(idx);
        }
      }
    }
    this.stateTex.needsUpdate = true;
  }

  freeze(x: number, z: number, radius: number): void {
    const steps = Math.ceil(radius / CELL_SIZE);
    const ci = Math.floor((x + HALF_WORLD) / CELL_SIZE);
    const cj = Math.floor((z + HALF_WORLD) / CELL_SIZE);
    for (let dj = -steps; dj <= steps; dj++) {
      for (let di = -steps; di <= steps; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) continue;
        const gx = -HALF_WORLD + (i + 0.5) * CELL_SIZE;
        const gz = -HALF_WORLD + (j + 0.5) * CELL_SIZE;
        if (Math.hypot(gx - x, gz - z) > radius) continue;
        const idx = j * GRID_N + i;
        this.heat[idx] = 0;
        this.stateData[idx * 4 + 2] = 0;
        this.stateData[idx * 4 + 1] = Math.min(255, this.stateData[idx * 4 + 1] + 180);
        this.activeFire.delete(idx);
      }
    }
    this.stateTex.needsUpdate = true;
  }

  isFrozenAt(x: number, z: number): boolean {
    const idx = this.gridIndex(x, z);
    return idx >= 0 && this.stateData[idx * 4 + 1] > 90;
  }

  restoreGrowth(x: number, z: number, radius: number, regrow = true): void {
    const steps = Math.ceil(radius / CELL_SIZE);
    const ci = Math.floor((x + HALF_WORLD) / CELL_SIZE);
    const cj = Math.floor((z + HALF_WORLD) / CELL_SIZE);
    for (let dj = -steps; dj <= steps; dj++) {
      for (let di = -steps; di <= steps; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= GRID_N || j >= GRID_N) continue;
        const gx = -HALF_WORLD + (i + 0.5) * CELL_SIZE;
        const gz = -HALF_WORLD + (j + 0.5) * CELL_SIZE;
        if (Math.hypot(gx - x, gz - z) > radius) continue;
        const idx = j * GRID_N + i;
        this.heat[idx] = 0;
        this.activeFire.delete(idx);
        this.stateData[idx * 4 + 2] = 0;
        this.stateData[idx * 4 + 1] = Math.max(0, this.stateData[idx * 4 + 1] - 160);
        if (regrow) {
          this.stateData[idx * 4] = Math.max(0, this.stateData[idx * 4] - 180);
          this.fuel[idx] = this.fullFuel[idx];
        }
      }
    }
    this.stateTex.needsUpdate = true;
  }

  resetAll(): void {
    this.craters.length = 0;
    this.rebuildHeights();
    this.heat.fill(0);
    this.reach.fill(0);
    this.fuel.set(this.fullFuel);
    this.activeFire.clear();
    this.fireAcc = 0;
    for (let i = 0; i < GRID_N * GRID_N; i++) {
      this.stateData[i * 4] = 0;
      this.stateData[i * 4 + 1] = 0;
      this.stateData[i * 4 + 2] = 0;
      this.stateData[i * 4 + 3] = 90;
    }
    this.stateTex.needsUpdate = true;
  }

  stepFire(dt: number): void {
    this.fireAcc += dt;
    if (this.fireAcc < 0.08) return;
    const stepDt = 0.08;
    this.fireAcc = 0;
    if (this.activeFire.size === 0) return;

    const list = Array.from(this.activeFire);
    let dirty = false;
    for (const idx of list) {
      const k = idx * 4;
      if (this.fuel[idx] > 0) {
        this.heat[idx] = Math.min(1, this.heat[idx] + stepDt * 0.8);
        this.fuel[idx] = Math.max(0, this.fuel[idx] - stepDt * 0.16);
        const char = Math.min(255, ((1 - this.fuel[idx] / Math.max(0.05, this.fullFuel[idx])) * 255) | 0);
        this.stateData[k] = Math.max(this.stateData[k], char);

        if (this.heat[idx] > 0.45 && this.reach[idx] > 0.05) {
          const ci = idx % GRID_N;
          const cj = Math.floor(idx / GRID_N);
          for (const [dx, dz] of NEAR) {
            const ni = ci + dx, nj = cj + dz;
            if (ni < 0 || nj < 0 || ni >= GRID_N || nj >= GRID_N) continue;
            const nIdx = nj * GRID_N + ni;
            if (this.heat[nIdx] > 0 || this.fuel[nIdx] <= 0.05 || this.stateData[nIdx * 4 + 1] > 80) continue;
            const along = (dx * this.windDir.x + dz * this.windDir.y) / Math.hypot(dx, dz);
            const prob = stepDt * 0.35 * (along > 0 ? 1 + 2.0 * along : 1 + 0.5 * along);
            if (Math.random() < prob) {
              this.heat[nIdx] = 0.06;
              this.reach[nIdx] = Math.max(0, this.reach[idx] - (along > 0.3 ? 0.1 : 0.25));
              this.activeFire.add(nIdx);
            }
          }
        }
      } else {
        this.heat[idx] = Math.max(0, this.heat[idx] - stepDt * 0.85);
        if (this.heat[idx] <= 0) this.activeFire.delete(idx);
      }
      this.stateData[k + 2] = Math.min(255, (this.heat[idx] * 255) | 0);
      dirty = true;
    }
    if (dirty) this.stateTex.needsUpdate = true;
  }
}
