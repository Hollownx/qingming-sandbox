import * as THREE from 'three';
import { HALF_WORLD, WATER_LEVEL, WORLD_SIZE } from './terrain';

/**
 * 程序化草叶与竹林/松木：
 * - 草叶采用 InstancedBufferGeometry 围绕玩家平铺，顶点着色器直接读取地形高度与 tState 纹理，
 *   实现风吹浪涌、玩家脚步分开、烈火烧焦、寒冰结晶效果。
 */
export class GrassField {
  readonly mesh: THREE.Mesh;
  readonly treeGroup = new THREE.Group();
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
    // 三段锥形草叶几何
    const pos = [
      -0.045, 0, 0,
      0.045, 0, 0,
      -0.03, 0.35, 0,
      0.03, 0.35, 0,
      0, 0.72, 0,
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
      // 避开中间青石道
      const pathD = Math.abs(x - Math.sin(z * 0.08) * 3.0);
      if (pathD < 1.5 && z > -28 && z < 26) continue;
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
      vertexShader: `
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
          vH = h / 0.72;
          vTint = aSeed.z;
          vec2 uv = (aOffset.xz + uHalf) * uInvSize;
          vSt = texture2D(uState, clamp(uv, 0.001, 0.999));

          float ang = aSeed.x;
          float ca = cos(ang), sa = sin(ang);
          vec3 p = position;
          p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
          p.y *= aSeed.y * (1.0 - 0.78 * vSt.r);

          // 风摆 + 玩家踩踏排开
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
      fragmentShader: `
        varying float vH;
        varying vec4 vSt;
        varying float vTint;

        void main() {
          vec3 root = vec3(0.05, 0.16, 0.11);
          vec3 tip = mix(vec3(0.14, 0.38, 0.25), vec3(0.26, 0.48, 0.30), vTint);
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

    this.buildGrove(scene, heightAt);
  }

  private buildGrove(scene: THREE.Scene, heightAt: (x: number, z: number) => number): void {
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x3b2c20 });
    const pineMat = new THREE.MeshLambertMaterial({ color: 0x1e4d34 });
    const bambooMat = new THREE.MeshLambertMaterial({ color: 0x3a8c50 });

    // 古松与翠竹簇，环绕宗门外围形成国风意境
    const spots: [number, number, 'pine' | 'bamboo'][] = [
      [-32, -28, 'pine'], [-36, -6, 'pine'], [-29, 20, 'bamboo'],
      [30, -24, 'pine'], [35, -4, 'bamboo'], [38, 18, 'bamboo'],
      [-14, -44, 'pine'], [18, -42, 'pine'], [-42, -38, 'pine'],
      [42, -32, 'pine'], [-26, 32, 'bamboo'], [24, 34, 'bamboo'],
    ];

    for (const [x, z, kind] of spots) {
      const y = heightAt(x, z);
      if (y < WATER_LEVEL + 0.2) continue;
      if (kind === 'pine') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.48, 5.2, 7), trunkMat);
        trunk.position.set(x, y + 2.5, z);
        trunk.castShadow = true;
        this.treeGroup.add(trunk);

        for (let tier = 0; tier < 3; tier++) {
          const crown = new THREE.Mesh(new THREE.ConeGeometry(2.8 - tier * 0.55, 2.2, 8), pineMat);
          crown.position.set(x, y + 4.4 + tier * 1.4, z);
          crown.castShadow = true;
          this.treeGroup.add(crown);
        }
      } else {
        for (let b = 0; b < 5; b++) {
          const bx = x + (Math.random() - 0.5) * 3.5;
          const bz = z + (Math.random() - 0.5) * 3.5;
          const by = heightAt(bx, bz);
          const bh = 6 + Math.random() * 3.5;
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, bh, 6), bambooMat);
          stalk.position.set(bx, by + bh * 0.5, bz);
          stalk.rotation.z = (Math.random() - 0.5) * 0.08;
          stalk.castShadow = true;
          this.treeGroup.add(stalk);
        }
      }
    }
    scene.add(this.treeGroup);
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
