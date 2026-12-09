import * as THREE from 'three';
import { HALF_WORLD, WATER_LEVEL, WORLD_SIZE } from './terrain';

const FLOWER_PALETTE = [
  new THREE.Color('#3b6cf6'), // cobalt cornflower
  new THREE.Color('#3b6cf6'),
  new THREE.Color('#f8fafc'), // white daisy
  new THREE.Color('#a78bfa'), // lavender
  new THREE.Color('#e5484d'), // scarlet poppy
];

/**
 * Sunlit Ghibli Meadow Grass & Clustered Wildflower Patches:
 * - Dense wind-rippling blades clearing the winding dirt footpath
 * - 2,600 clustered wildflowers (cobalt blue, daisy white, lavender, scarlet poppy)
 */
export class GrassField {
  readonly mesh: THREE.Mesh;
  private readonly flowers: THREE.InstancedMesh;
  private uniforms: {
    uTime: { value: number };
    uPlayer: { value: THREE.Vector3 };
    uState: { value: THREE.DataTexture };
    uHalf: { value: number };
    uInvSize: { value: number };
  };

  constructor(
    scene: THREE.Scene,
    count: number,
    heightAt: (x: number, z: number) => number,
    stateTex: THREE.DataTexture
  ) {
    const pos = [
      -0.048, 0, 0,
      0.048, 0, 0,
      -0.032, 0.36, 0,
      0.032, 0.36, 0,
      0, 0.76, 0,
    ];
    const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4];

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);

    const offsets = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < count * 4) {
      tries++;
      const x = (Math.random() - 0.5) * 125;
      const z = (Math.random() - 0.5) * 125;
      const y = heightAt(x, z);
      if (y < WATER_LEVEL + 0.15) continue;
      const pathD = Math.abs(x - Math.sin(z * 0.08) * 3.0);
      const pathW = 1.65 + Math.sin(z * 0.23) * 0.30;
      if (pathD < pathW * 1.05 && z > -30 && z < 28) continue;
      offsets[placed * 3] = x;
      offsets[placed * 3 + 1] = y - 0.02;
      offsets[placed * 3 + 2] = z;
      seeds[placed * 3] = Math.random() * Math.PI * 2;
      seeds[placed * 3 + 1] = 0.65 + Math.random() * 0.85;
      seeds[placed * 3 + 2] = Math.random();
      placed++;
    }
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geo.instanceCount = placed;

    this.uniforms = {
      uTime: { value: 0 },
      uPlayer: { value: new THREE.Vector3() },
      uState: { value: stateTex },
      uHalf: { value: HALF_WORLD },
      uInvSize: { value: 1 / WORLD_SIZE },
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
        varying float vH;
        varying vec4 vSt;
        varying float vTint;

        void main() {
          float h = position.y;
          vH = h / 0.76;
          vTint = aSeed.z;
          vec2 uv = (aOffset.xz + uHalf) * uInvSize;
          vSt = texture2D(uState, clamp(uv, 0.001, 0.999));

          float ang = aSeed.x;
          float ca = cos(ang), sa = sin(ang);
          vec3 p = position;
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

          vec3 world = aOffset + p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vH;
        varying vec4 vSt;
        varying float vTint;

        void main() {
          vec3 root = vec3(0.09, 0.30, 0.11);
          vec3 tip = mix(vec3(0.32, 0.72, 0.20), vec3(0.58, 0.84, 0.26), vTint);
          vec3 col = mix(root, tip, vH);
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

    // Clustered Meadow Wildflowers (2,600 blossoms grouped naturally in meadow beds)
    const fMax = 2600;
    const flowerGeo = new THREE.CircleGeometry(0.14, 5);
    flowerGeo.rotateX(-Math.PI * 0.42);
    const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, fMax);
    this.flowers.frustumCulled = false;

    const dummy = new THREE.Object3D();
    let fCount = 0;
    const beds = 72;
    for (let b = 0; b < beds && fCount < fMax; b++) {
      const bx = (Math.random() - 0.5) * 76;
      const bz = -24 + Math.random() * 62;
      const col = FLOWER_PALETTE[b % FLOWER_PALETTE.length];
      const perBed = 24 + Math.floor(Math.random() * 24);
      for (let k = 0; k < perBed && fCount < fMax; k++) {
        const x = bx + (Math.random() - 0.5) * 6.5;
        const z = bz + (Math.random() - 0.5) * 6.5;
        const y = heightAt(x, z);
        if (y < WATER_LEVEL + 0.22) continue;
        const pathD = Math.abs(x - Math.sin(z * 0.08) * 3.0);
        if (pathD < 1.9 && z > -28 && z < 27) continue;

        dummy.position.set(x, y + 0.28 + Math.random() * 0.16, z);
        dummy.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.35);
        dummy.scale.setScalar(0.75 + Math.random() * 0.65);
        dummy.updateMatrix();
        this.flowers.setMatrixAt(fCount, dummy.matrix);
        this.flowers.setColorAt(fCount, col);
        fCount++;
      }
    }
    this.flowers.count = fCount;
    this.flowers.instanceMatrix.needsUpdate = true;
    if (this.flowers.instanceColor) this.flowers.instanceColor.needsUpdate = true;
    scene.add(this.flowers);
  }

  setCount(count: number): void {
    const geo = this.mesh.geometry as THREE.InstancedBufferGeometry;
    const attr = geo.getAttribute('aOffset');
    if (attr) geo.instanceCount = Math.min(count, attr.count);
  }

  update(time: number, playerPos: THREE.Vector3): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uPlayer.value.copy(playerPos);
  }
}
