import * as THREE from 'three';
import type { QualityProfile } from '../types';
import { BUILDING_SITES, WATER_LEVEL } from './terrain';

/** Build organic ruffled foliage tuft (banishes smooth sphere balls!) */
function buildLeafTuftGeo(radius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n =
      0.86 +
      0.17 * Math.sin(x * 2.9 + seed) * Math.cos(z * 2.7 - seed) +
      0.11 * Math.sin((x + y) * 5.2 + seed * 1.7);
    pos.setXYZ(i, x * n, y * n * 0.82, z * n);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

interface Leaf {
  mesh: THREE.Mesh;
  /** Scale at `leafSize: 1`. */
  base: THREE.Vector3;
  /** 0..1, spread evenly so `leaves` thins every canopy alike. */
  rank: number;
}

/** True when a tree would stand on one of the five buildings' pads. */
function onBuilding(x: number, z: number): boolean {
  for (const s of BUILDING_SITES) {
    if (Math.hypot(x - s.x, z - s.z) < s.r + 2.5) return true;
  }
  return false;
}

/**
 * Painterly courtyard foliage: gnarled branching trunks with faceted sunlit
 * leaf tufts, blossoms, tiered cloud pines, mossy boulders and stone lanterns.
 * Every leaf tuft is built; `setQuality` thins, resizes and un-shadows them.
 */
export class FoliageWorld {
  readonly group = new THREE.Group();
  private readonly canopyUniforms = { uTime: { value: 0 } };
  private readonly tufts: THREE.BufferGeometry[];
  private readonly leaves: Leaf[] = [];

  constructor(scene: THREE.Scene, profile: QualityProfile, heightAt: (x: number, z: number) => number) {
    this.tufts = [0, 1.3, 2.7, 4.1].map((s) => buildLeafTuftGeo(1.0, s));

    const barkMat = new THREE.MeshStandardMaterial({ color: 0x543828, roughness: 0.92, metalness: 0.02 });
    const sakuraBarkMat = new THREE.MeshStandardMaterial({ color: 0x4a2f32, roughness: 0.9, metalness: 0.02 });
    const oakLeafMat = this.makeFoliageMat(0x4a9e30, 0x9de044, 0x1a4d34, 0.16);
    const blossomMat = this.makeFoliageMat(0xf48fb1, 0xffdde6, 0x881337, 0.22);
    const pineLeafMat = this.makeFoliageMat(0x2f6850, 0x569668, 0x153430, 0.08);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6b7780, roughness: 0.88, metalness: 0.05 });
    const lanternGlow = new THREE.MeshStandardMaterial({ color: 0xffedd5, emissive: 0xffa62b, emissiveIntensity: 1.55 });

    // 1. Spirit oaks along the meadow hills, clear of the central sightline
    const oakSpots: [number, number, number][] = [
      [-10.5, 11.5, 1.28], [11.5, 15.0, 1.1], [-18.0, 1.5, 1.2], [17.5, -1.0, 1.22],
      [-13.5, -17.0, 1.14], [14.5, -18.5, 1.15], [-30.0, 20.0, 1.25], [27.0, 7.0, 1.18],
      [-36.0, -8.0, 1.28], [29.0, -26.0, 1.26], [-40.0, 6.0, 1.3], [38.0, -14.0, 1.2],
    ];
    for (let i = 0; i < oakSpots.length; i++) {
      const [x, z, sc] = oakSpots[i];
      const y = heightAt(x, z);
      if (y >= WATER_LEVEL + 0.25 && !onBuilding(x, z)) this.addBranchingTree(x, y, z, sc, barkMat, oakLeafMat, i);
    }

    // 2. Spirit peach / sakura blossoms framing the courtyard and the pond
    const blossomSpots: [number, number, number][] = [
      [-6.8, 17.5, 1.05], [7.8, 7.5, 1.12], [-9.2, -5.5, 1.18], [9.8, -11.5, 1.08],
      [-26.0, 2.0, 1.1], [21.5, 16.5, 1.15], [-16.0, -29.0, 1.2], [16.5, -30.5, 1.18],
    ];
    for (let i = 0; i < blossomSpots.length; i++) {
      const [x, z, sc] = blossomSpots[i];
      const y = heightAt(x, z);
      if (y >= WATER_LEVEL + 0.25 && !onBuilding(x, z)) this.addBranchingTree(x, y, z, sc, sakuraBarkMat, blossomMat, i + 7);
    }

    // 3. Tiered cloud pines on the outer ridges
    const pineSpots: [number, number, number][] = [
      [-20, -44, 1.35], [-10, -44, 1.15], [9, -45, 1.25], [22, -41, 1.3], [33, -34, 1.2],
      [-44, -18, 1.3], [43, -20, 1.25], [-42, 24, 1.1], [40, 26, 1.15], [-20, -40, 1.2],
    ];
    for (const [x, z, sc] of pineSpots) {
      const y = heightAt(x, z);
      if (y >= WATER_LEVEL + 0.25 && !onBuilding(x, z)) this.addLayeredPine(x, y, z, sc, barkMat, pineLeafMat);
    }

    // 4. Warm glowing stone lanterns lining the footpath (z = 16 -> -16)
    for (let i = 0; i < 8; i++) {
      const z = 16 - i * 4.6;
      const side = i % 2 === 0 ? -1 : 1;
      const x = Math.sin(z * 0.08) * 3.0 + side * 3.1;
      const y = heightAt(x, z);
      if (y >= WATER_LEVEL + 0.2) this.addStoneLantern(x, y, z, stoneMat, lanternGlow);
    }

    // 5. Mossy trailside boulders
    for (const [bx, bz, bs] of [[6.2, 1.5, 1.0], [-6.8, -8.5, 0.95], [11.5, -13.0, 1.25], [-13.0, 19.0, 1.3]]) {
      const by = heightAt(bx, bz);
      const rock = new THREE.Mesh(this.tufts[1], stoneMat);
      rock.scale.set(1.3 * bs, 0.65 * bs, 1.05 * bs);
      rock.position.set(bx, by + 0.25 * bs, bz);
      rock.rotation.y = bx * 0.7;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }

    scene.add(this.group);
    this.setQuality(profile);
  }

  /** Thin the canopies to `profile.leaves`, grow them by `leafSize`, shade by `leafShadow`. */
  setQuality(profile: QualityProfile): void {
    const density = Math.min(1, Math.max(0, profile.leaves));
    const castShadow = profile.leafShadow > 0;
    for (const leaf of this.leaves) {
      leaf.mesh.visible = leaf.rank < density;
      leaf.mesh.scale.copy(leaf.base).multiplyScalar(profile.leafSize);
      leaf.mesh.castShadow = castShadow;
    }
  }

  update(elapsed: number): void {
    this.canopyUniforms.uTime.value = elapsed;
  }

  private addLeaf(mesh: THREE.Mesh): void {
    const rank = (this.leaves.length * 0.6180339887) % 1;
    this.leaves.push({ mesh, base: mesh.scale.clone(), rank });
  }

  private makeFoliageMat(midHex: number, sunHex: number, shadeHex: number, windAmp: number): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ color: midHex, roughness: 0.76, metalness: 0.02, flatShading: true });
    const sunCol = new THREE.Color(sunHex);
    const shadeCol = new THREE.Color(shadeHex);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.canopyUniforms.uTime;
      shader.uniforms.uSunCol = { value: sunCol };
      shader.uniforms.uShadeCol = { value: shadeCol };
      shader.vertexShader = `uniform float uTime;\nvarying vec3 vLocalN;\n` + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvLocalN = normalize(objectNormal);\nfloat w = sin(uTime * 1.45 + position.x * 0.7 + position.z * 0.6) * ${windAmp.toFixed(2)};\ntransformed.x += w * max(0.0, normal.y + 0.4);\n`
      );
      shader.fragmentShader = `uniform vec3 uSunCol;\nuniform vec3 uShadeCol;\nvarying vec3 vLocalN;\n` + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>\nfloat up = clamp(vLocalN.y * 0.5 + 0.5, 0.0, 1.0);\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSunCol, smoothstep(0.46, 0.95, up) * 0.78);\ndiffuseColor.rgb = mix(diffuseColor.rgb, uShadeCol, smoothstep(0.42, 0.05, up) * 0.44);\n`
      );
    };
    return mat;
  }

  private addBranchingTree(x: number, y: number, z: number, sc: number, barkMat: THREE.Material, leafMat: THREE.Material, seed: number): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.15, z);
    const bendX = ((seed % 3) - 1) * 0.55 * sc;
    const bendZ = (((seed * 7) % 3) - 1) * 0.45 * sc;

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(bendX * 0.35, 1.8 * sc, bendZ * 0.35),
      new THREE.Vector3(bendX, 3.8 * sc, bendZ),
    ]);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 7, 0.36 * sc, 7, false), barkMat);
    trunk.castShadow = true;
    g.add(trunk);

    const branchEnds: [number, number, number, number][] = [
      [bendX + 1.55 * sc, 4.5 * sc, bendZ + 0.55 * sc, 1.85 * sc],
      [bendX - 1.45 * sc, 4.2 * sc, bendZ - 0.75 * sc, 1.75 * sc],
      [bendX + 0.25 * sc, 5.4 * sc, bendZ + 0.25 * sc, 2.35 * sc],
      [bendX - 0.4 * sc, 4.7 * sc, bendZ + 1.45 * sc, 1.65 * sc],
    ];
    for (let i = 0; i < branchEnds.length; i++) {
      const [bx, by, bz, r] = branchEnds[i];
      const limb = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(bendX * 0.7, 2.7 * sc, bendZ * 0.7), new THREE.Vector3(bx, by, bz)]), 4, 0.14 * sc, 6, false),
        barkMat
      );
      const canopy = new THREE.Mesh(this.tufts[(seed + i) % this.tufts.length], leafMat);
      canopy.position.set(bx, by + 0.45 * sc, bz);
      canopy.scale.set(r, r * 0.85, r * 0.95);
      canopy.rotation.y = i * 1.4 + seed;
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      g.add(limb, canopy);
      this.addLeaf(canopy);
    }
    this.group.add(g);
  }

  private addLayeredPine(x: number, y: number, z: number, sc: number, barkMat: THREE.Material, leafMat: THREE.Material): void {
    const g = new THREE.Group();
    g.position.set(x, y - 0.15, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * sc, 0.38 * sc, 5.4 * sc, 7), barkMat);
    trunk.position.y = 2.7 * sc;
    trunk.castShadow = true;
    g.add(trunk);
    for (const [ox, oy, oz, rx, ry] of [[0, 3.3, 0, 2.3, 0.78], [0.45, 4.5, -0.3, 1.75, 0.68], [-0.25, 5.6, 0.2, 1.15, 0.6]]) {
      const puff = new THREE.Mesh(this.tufts[2], leafMat);
      puff.scale.set(rx * sc, ry * sc, rx * sc);
      puff.position.set(ox * sc, oy * sc, oz * sc);
      puff.castShadow = true;
      g.add(puff);
      this.addLeaf(puff);
    }
    this.group.add(g);
  }

  private addStoneLantern(x: number, y: number, z: number, stoneMat: THREE.Material, glowMat: THREE.Material): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.15, 6), stoneMat);
    post.position.y = 0.58;
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), glowMat);
    box.position.y = 1.32;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.34, 4), stoneMat);
    cap.position.y = 1.68;
    cap.rotation.y = Math.PI * 0.25;
    g.add(post, box, cap);
    this.group.add(g);
  }
}
