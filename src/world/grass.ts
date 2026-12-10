import * as THREE from 'three';
import type { QualityProfile } from '../types';
import { HALF_WORLD, WATER_LEVEL, WORLD_SIZE } from './terrain';

const FLOWER_PALETTE = [
  new THREE.Color('#60a5fa'), // sky cornflower
  new THREE.Color('#f472b6'), // sakura rose
  new THREE.Color('#fef08a'), // marigold gold
  new THREE.Color('#f8fafc'), // daisy cream
  new THREE.Color('#c084fc'), // violet aster
];

/** Blades and blossoms at `grass: 1`; a profile's `grass` thins them. */
const BASE_BLADES = 60000;
const BASE_BLOOMS = 1800;
const MEADOW = 125;

/** Small seeded generator so the meadow is the same meadow every load. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sunlit meadow grass and 3D wildflower blossoms. The field is always built at
 * full density; `setQuality` thins the instances and widens the blades.
 */
export class GrassField {
  readonly mesh: THREE.Mesh;
  private readonly flowers: THREE.InstancedMesh;
  private readonly blades: number;
  private readonly blooms: number;
  private readonly uniforms: {
    uTime: { value: number };
    uPlayer: { value: THREE.Vector3 };
    uState: { value: THREE.Texture };
    uHalf: { value: number };
    uInvSize: { value: number };
    uWide: { value: number };
  };

  constructor(
    scene: THREE.Scene,
    profile: QualityProfile,
    heightAt: (x: number, z: number) => number,
    stateTex: THREE.Texture
  ) {
    const pos = [-0.048, 0, 0, 0.048, 0, 0, -0.032, 0.38, 0, 0.032, 0.38, 0, 0, 0.8, 0];
    const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4];

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);

    const rand = seeded(0x5eed);
    const offsets = new Float32Array(BASE_BLADES * 3);
    const seeds = new Float32Array(BASE_BLADES * 3);
    let placed = 0;
    let tries = 0;
    while (placed < BASE_BLADES && tries < BASE_BLADES * 4) {
      tries++;
      const x = (rand() - 0.5) * MEADOW;
      const z = (rand() - 0.5) * MEADOW;
      const y = heightAt(x, z);
      if (y < WATER_LEVEL + 0.15) continue;
      const pathD = Math.abs(x - Math.sin(z * 0.08) * 3.0);
      const pathW = 1.65 + Math.sin(z * 0.23) * 0.3;
      if (pathD < pathW * 1.05 && z > -30 && z < 28) continue;
      offsets[placed * 3] = x;
      offsets[placed * 3 + 1] = y - 0.02;
      offsets[placed * 3 + 2] = z;
      seeds[placed * 3] = rand() * Math.PI * 2;
      seeds[placed * 3 + 1] = 0.65 + rand() * 0.85;
      seeds[placed * 3 + 2] = rand();
      placed++;
    }
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geo.instanceCount = placed;
    this.blades = placed;

    this.uniforms = {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uState: { value: stateTex },
      uHalf: { value: HALF_WORLD },
      uInvSize: { value: 1 / WORLD_SIZE },
      uWide: { value: 1 },
    };

    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aOffset;
        attribute vec3 aSeed;
        uniform float uTime;
        uniform vec3 uPlayer;
        uniform sampler2D uState;
        uniform float uHalf;
        uniform float uInvSize;
        uniform float uWide;
        varying float vH;
        varying vec4 vSt;
        varying float vTint;

        void main() {
          float h = position.y;
          vH = h / 0.80;
          vTint = aSeed.z;
          vec2 uv = (aOffset.xz + uHalf) * uInvSize;
          vSt = texture2D(uState, clamp(uv, 0.001, 0.999));

          float ang = aSeed.x;
          float ca = cos(ang), sa = sin(ang);
          vec3 p = position;
          p.x *= uWide;
          p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
          p.y *= aSeed.y * (1.0 - 0.78 * vSt.r);

          float gust = sin(uTime * 2.1 + aOffset.x * 0.14 + aOffset.z * 0.1) * 0.18 + 0.12;
          p.x += gust * vH * vH * (1.0 - 0.7 * vSt.g);
          p.z += cos(uTime * 1.6 + aOffset.z * 0.17) * 0.09 * vH * vH;

          vec2 toPlayer = aOffset.xz - uPlayer.xz;
          float dp = length(toPlayer);
          if (dp < 2.2) {
            float push = (1.0 - dp / 2.2) * 0.55 * vH;
            vec2 dir = normalize(toPlayer + vec2(0.001));
            p.xz += dir * push;
            p.y *= 1.0 - 0.35 * (1.0 - dp / 2.2);
          }

          gl_Position = projectionMatrix * modelViewMatrix * vec4(aOffset + p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vH;
        varying vec4 vSt;
        varying float vTint;

        void main() {
          vec3 root = vec3(0.08, 0.28, 0.12);
          vec3 tip = mix(vec3(0.30, 0.70, 0.22), vec3(0.64, 0.86, 0.28), vTint);
          vec3 col = mix(root, tip, pow(vH, 0.85));
          col = mix(col, vec3(0.08, 0.07, 0.06), vSt.r);
          col = mix(col, vec3(0.75, 0.92, 1.0), vSt.g * 0.85);
          col += vec3(1.4, 0.42, 0.05) * vSt.b * vH;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // 3D sculpted 5-petal cupped wildflower blossoms
    const flowerGeo = new THREE.ConeGeometry(0.09, 0.075, 5, 1, true);
    flowerGeo.rotateX(Math.PI);
    flowerGeo.translate(0, 0.04, 0);
    const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, BASE_BLOOMS);
    this.flowers.frustumCulled = false;

    const dummy = new THREE.Object3D();
    let fCount = 0;
    const beds = 64;
    for (let b = 0; b < beds && fCount < BASE_BLOOMS; b++) {
      const bx = (rand() - 0.5) * 78;
      const bz = -24 + rand() * 64;
      const col = FLOWER_PALETTE[b % FLOWER_PALETTE.length];
      const perBed = 18 + Math.floor(rand() * 18);
      for (let k = 0; k < perBed && fCount < BASE_BLOOMS; k++) {
        const x = bx + (rand() - 0.5) * 5.8;
        const z = bz + (rand() - 0.5) * 5.8;
        const y = heightAt(x, z);
        if (y < WATER_LEVEL + 0.22) continue;
        const pathD = Math.abs(x - Math.sin(z * 0.08) * 3.0);
        if (pathD < 2.2 && z > -28 && z < 28) continue;

        dummy.position.set(x, y + 0.34 + rand() * 0.16, z);
        dummy.rotation.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);
        dummy.scale.setScalar(0.68 + rand() * 0.5);
        dummy.updateMatrix();
        this.flowers.setMatrixAt(fCount, dummy.matrix);
        this.flowers.setColorAt(fCount, col);
        fCount++;
      }
    }
    this.flowers.count = fCount;
    this.blooms = fCount;
    this.flowers.instanceMatrix.needsUpdate = true;
    if (this.flowers.instanceColor) this.flowers.instanceColor.needsUpdate = true;
    scene.add(this.flowers);

    this.setQuality(profile);
  }

  /** Thin the meadow to `profile.grass` and widen the blades to `profile.grassWide`. */
  setQuality(profile: QualityProfile): void {
    const density = Math.min(1, Math.max(0, profile.grass));
    const geo = this.mesh.geometry as THREE.InstancedBufferGeometry;
    geo.instanceCount = Math.floor(this.blades * density);
    this.flowers.count = Math.floor(this.blooms * density);
    this.uniforms.uWide.value = profile.grassWide;
  }

  update(time: number, playerPos: THREE.Vector3): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uPlayer.value.copy(playerPos);
  }
}
