import * as THREE from 'three';
import { WATER_LEVEL } from './terrain';

/**
 * Painterly Ghibli Meadow Foliage & Landmarks (inspired by Small Magic's painted meadow):
 * - Lush deciduous Spirit Oaks with golden-chartreuse sunlit tops & wind sway
 * - Soft misty background pines (multi-cluster canopies, no sharp black cones)
 * - Mossy rounded meadow boulders & hilltop Ancient Standing Stones
 */
export class FoliageWorld {
  readonly group = new THREE.Group();
  private readonly canopyUniforms = { uTime: { value: 0 } };

  constructor(scene: THREE.Scene, heightAt: (x: number, z: number) => number) {
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0x5c4030,
      roughness: 0.92,
      metalness: 0.02,
    });

    const oakLeafMat = this.makeFoliageMat(0x52a634, 0x98dc42, 0x1e523a, 0.18);
    const pineLeafMat = this.makeFoliageMat(0x3a6d56, 0x5f9c6e, 0x1d3b38, 0.08);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x6b7780,
      roughness: 0.88,
      metalness: 0.06,
    });

    // Iconic foreground & mid-field Spirit Oaks casting golden-hour shadows across the dirt path
    const oakSpots: [number, number, number][] = [
      [-6.8, 12.0, 1.35],
      [9.5, 16.5, 1.05],
      [-15.5, 2.5, 1.15],
      [14.2, -2.5, 1.22],
      [-8.5, -14.0, 1.08],
      [11.0, -18.0, 1.12],
      [-23.0, 14.0, 1.25],
      [25.0, 6.0, 1.18],
      [-27.0, -22.0, 1.30],
      [27.0, -26.0, 1.26],
      [-14.0, -34.0, 1.10],
      [16.0, -35.0, 1.15],
      [-35.0, -4.0, 1.28],
      [36.0, -14.0, 1.20],
    ];

    for (const [x, z, sc] of oakSpots) {
      const y = heightAt(x, z);
      if (y < WATER_LEVEL + 0.25) continue;
      this.addSpiritOak(x, y, z, sc, barkMat, oakLeafMat);
    }

    // Distant multi-cluster conifer pines framing the meadow ridge
    const pineSpots: [number, number, number][] = [
      [-32, -32, 1.2], [-22, -40, 1.35], [-10, -42, 1.15],
      [9, -43, 1.25], [22, -39, 1.3], [33, -34, 1.2],
      [-40, -18, 1.3], [41, -20, 1.25], [-38, 22, 1.1], [38, 24, 1.15],
    ];
    for (const [x, z, sc] of pineSpots) {
      const y = heightAt(x, z);
      if (y < WATER_LEVEL + 0.25) continue;
      this.addLayeredPine(x, y, z, sc, barkMat, pineLeafMat);
    }

    // Hilltop Ancient Standing Stones framing Pioneer-01 at the path summit (around 0, -26)
    const cx = 0;
    const cz = -26;
    const ringCount = 7;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 1.35 + Math.PI * 0.82;
      const rx = cx + Math.cos(a) * 11.5;
      const rz = cz + Math.sin(a) * 10.5;
      const ry = heightAt(rx, rz);
      const h = 3.2 + (i % 3) * 0.85;
      const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), stoneMat);
      stone.scale.set(0.75, h * 0.55, 0.55);
      stone.position.set(rx, ry + h * 0.42, rz);
      stone.rotation.set((i % 2 - 0.5) * 0.08, a, (i % 3 - 1) * 0.06);
      stone.castShadow = true;
      stone.receiveShadow = true;
      this.group.add(stone);
    }

    // Scattered mossy boulders along the meadow trail
    const boulderSpots: [number, number, number][] = [
      [5.8, 3.2, 1.1], [-5.2, -5.0, 0.9], [7.2, -11.5, 1.25], [-11.0, 18.0, 1.35],
    ];
    for (const [bx, bz, bs] of boulderSpots) {
      const by = heightAt(bx, bz);
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95 * bs, 1), stoneMat);
      rock.scale.set(1.25, 0.72, 1.05);
      rock.position.set(bx, by + 0.3 * bs, bz);
      rock.rotation.y = bx * 0.7;
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }

    scene.add(this.group);
  }

  private makeFoliageMat(
    midHex: number,
    sunHex: number,
    shadeHex: number,
    windAmp: number
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: midHex,
      roughness: 0.78,
      metalness: 0.02,
    });
    const sunCol = new THREE.Color(sunHex);
    const shadeCol = new THREE.Color(shadeHex);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.canopyUniforms.uTime;
      shader.uniforms.uSunCol = { value: sunCol };
      shader.uniforms.uShadeCol = { value: shadeCol };
      shader.vertexShader =
        `uniform float uTime;\nvarying vec3 vLocalN;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vLocalN = normalize(normal);
          float sway = sin(uTime * 1.7 + position.x * 1.4 + position.z * 1.2) * ${windAmp.toFixed(3)};
          transformed.x += sway * max(0.0, normal.y + 0.3);
          `
        );
      shader.fragmentShader =
        `uniform vec3 uSunCol; uniform vec3 uShadeCol; varying vec3 vLocalN;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float topMask = smoothstep(-0.25, 0.75, vLocalN.y);
          float botMask = smoothstep(0.15, -0.75, vLocalN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSunCol, topMask * 0.65);
          diffuseColor.rgb = mix(diffuseColor.rgb, uShadeCol, botMask * 0.55);
          `
        );
    };
    return mat;
  }

  private addSpiritOak(
    x: number,
    y: number,
    z: number,
    sc: number,
    barkMat: THREE.Material,
    leafMat: THREE.Material
  ): void {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    tree.rotation.y = x * 0.5 + z * 0.3;

    const trunkH = 3.8 * sc;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28 * sc, 0.48 * sc, trunkH, 8),
      barkMat
    );
    trunk.position.y = trunkH * 0.5 - 0.15;
    trunk.rotation.z = 0.04;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    // Forked boughs
    for (const [bx, bz, rz, rx] of [
      [-0.55, 0.25, 0.45, 0.15],
      [0.6, -0.3, -0.48, -0.18],
    ]) {
      const bough = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14 * sc, 0.24 * sc, 2.2 * sc, 7),
        barkMat
      );
      bough.position.set(bx * sc, trunkH * 0.85, bz * sc);
      bough.rotation.set(rx, 0, rz);
      bough.castShadow = true;
      tree.add(bough);
    }

    // 7 overlapping irregular leaf canopy clusters for painterly silhouette
    const blobs: [number, number, number, number][] = [
      [0, 4.9, 0, 1.95],
      [-1.4, 4.3, 0.5, 1.45],
      [1.45, 4.4, -0.45, 1.5],
      [0.2, 5.85, 0.2, 1.35],
      [-0.75, 4.7, -1.15, 1.35],
      [0.95, 4.5, 1.1, 1.3],
      [0, 3.85, 0.7, 1.15],
    ];
    for (const [lx, ly, lz, lr] of blobs) {
      const canopy = new THREE.Mesh(new THREE.IcosahedronGeometry(lr * sc, 2), leafMat);
      canopy.scale.set(1.12, 0.82, 1.08);
      canopy.position.set(lx * sc, ly * sc, lz * sc);
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      tree.add(canopy);
    }
    this.group.add(tree);
  }

  private addLayeredPine(
    x: number,
    y: number,
    z: number,
    sc: number,
    barkMat: THREE.Material,
    pineMat: THREE.Material
  ): void {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * sc, 0.36 * sc, 5.0 * sc, 7), barkMat);
    trunk.position.y = 2.4 * sc;
    trunk.castShadow = true;
    tree.add(trunk);

    for (let tier = 0; tier < 4; tier++) {
      const r = (2.2 - tier * 0.42) * sc;
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), pineMat);
      puff.scale.set(1.15, 0.58, 1.15);
      puff.position.y = (3.4 + tier * 1.45) * sc;
      puff.rotation.y = tier * 0.7;
      puff.castShadow = true;
      tree.add(puff);
    }
    this.group.add(tree);
  }

  update(elapsed: number): void {
    this.canopyUniforms.uTime.value = elapsed;
  }
}
