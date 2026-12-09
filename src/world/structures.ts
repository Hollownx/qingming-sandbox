import * as THREE from 'three';
import type { BlockSpec, WeldSpec } from '../types';
import { RigidWorld } from '../physics/rigid';

/**
 * 构建可破坏的中式宗门建筑群：
 * 1. 青石镇岳塔（五层八角/方塔，-18, -12）
 * 2. 歇山飞檐亭（16, -8）
 * 3. 宗门石牌坊（0, -26）
 * 4. 论剑台石柱群（0, 8）
 */
export function buildSectStructures(
  heightAt: (x: number, z: number) => number
): { blocks: BlockSpec[]; welds: WeldSpec[] } {
  const blocks: BlockSpec[] = [];
  const welds: WeldSpec[] = [];

  const addBlock = (b: BlockSpec): number => {
    const idx = blocks.length;
    blocks.push(b);
    return idx;
  };

  const link = (a: number, b: number, strength = 14): void => {
    welds.push({ a, b, strength });
  };

  // --- 1. 青石镇岳塔（五层古塔，可逐层打穿或整体斩断） ---
  {
    const cx = -18, cz = -12;
    const baseY = heightAt(cx, cz);
    const tierHeights = [2.4, 2.1, 1.85, 1.6, 1.4];
    let prevPillars: number[] = [];
    let curY = baseY;

    // 基座石台
    const baseId = addBlock({
      pos: [cx, curY + 0.45, cz],
      half: [3.4, 0.45, 3.4],
      color: '#6b6f75',
      kind: 'stone',
      fixed: true,
      label: 'pagoda-base',
    });
    curY += 0.9;

    for (let t = 0; t < tierHeights.length; t++) {
      const th = tierHeights[t];
      const r = 2.4 - t * 0.34;
      const pillars: number[] = [];
      const offsets: [number, number][] = [
        [-r, -r], [r, -r], [r, r], [-r, r],
      ];
      for (const [ox, oz] of offsets) {
        const pid = addBlock({
          pos: [cx + ox, curY + th * 0.5, cz + oz],
          half: [0.34, th * 0.5, 0.34],
          color: t % 2 === 0 ? '#a84132' : '#7f848c',
          kind: t % 2 === 0 ? 'wood' : 'stone',
        });
        pillars.push(pid);
        if (t === 0) link(baseId, pid, 18);
      }
      // 链接上一层飞檐或柱子
      if (prevPillars.length === 4) {
        for (let k = 0; k < 4; k++) link(prevPillars[k], pillars[k], 14);
      }

      // 该层挑檐青瓦顶
      const roofY = curY + th + 0.22;
      const roof = addBlock({
        pos: [cx, roofY, cz],
        half: [r + 0.95, 0.22, r + 0.95],
        color: '#2a454d',
        kind: 'tile',
      });
      for (const pid of pillars) link(pid, roof, 15);

      prevPillars = pillars;
      curY = roofY + 0.22;
    }

    // 塔顶金色宝珠刹
    const spire = addBlock({
      pos: [cx, curY + 0.85, cz],
      half: [0.38, 0.85, 0.38],
      color: '#f2c14e',
      kind: 'gold',
    });
    if (prevPillars.length) link(prevPillars[0], spire, 12);
  }

  // --- 2. 歇山飞檐凉亭（东侧，16, -8） ---
  {
    const cx = 16, cz = -8;
    const baseY = heightAt(cx, cz);
    const plat = addBlock({
      pos: [cx, baseY + 0.3, cz],
      half: [3.2, 0.3, 3.2],
      color: '#888a8f',
      kind: 'stone',
      fixed: true,
    });
    const py = baseY + 0.6;
    const pillars: number[] = [];
    for (const [ox, oz] of [[-2.1, -2.1], [2.1, -2.1], [2.1, 2.1], [-2.1, 2.1]]) {
      const p = addBlock({
        pos: [cx + ox, py + 1.6, cz + oz],
        half: [0.24, 1.6, 0.24],
        color: '#9e3326',
        kind: 'wood',
      });
      link(plat, p, 12);
      pillars.push(p);
    }
    const eave = addBlock({
      pos: [cx, py + 3.45, cz],
      half: [3.2, 0.25, 3.2],
      color: '#27434a',
      kind: 'tile',
    });
    const cap = addBlock({
      pos: [cx, py + 4.05, cz],
      half: [1.8, 0.35, 1.8],
      color: '#345861',
      kind: 'tile',
    });
    for (const p of pillars) link(p, eave, 12);
    link(eave, cap, 10);
  }

  // --- 3. 宗门石牌坊（北侧主道，0, -26） ---
  {
    const cx = 0, cz = -26;
    const baseY = heightAt(cx, cz);
    const colOffsets = [-4.4, -1.8, 1.8, 4.4];
    const cols: number[] = [];
    for (let i = 0; i < colOffsets.length; i++) {
      const h = i === 1 || i === 2 ? 3.4 : 2.6;
      const base = addBlock({
        pos: [cx + colOffsets[i], baseY + 0.35, cz],
        half: [0.55, 0.35, 0.55],
        color: '#73767d',
        kind: 'stone',
        fixed: true,
      });
      const col = addBlock({
        pos: [cx + colOffsets[i], baseY + 0.7 + h, cz],
        half: [0.36, h, 0.36],
        color: '#cfd4d8',
        kind: 'stone',
      });
      link(base, col, 16);
      cols.push(col);
    }
    // 三道横梁与匾额
    const midBeam = addBlock({
      pos: [cx, baseY + 7.2, cz],
      half: [2.4, 0.45, 0.42],
      color: '#b83c2a',
      kind: 'wood',
    });
    link(cols[1], midBeam, 14);
    link(cols[2], midBeam, 14);

    const topRoof = addBlock({
      pos: [cx, baseY + 8.05, cz],
      half: [2.9, 0.35, 0.85],
      color: '#254249',
      kind: 'tile',
    });
    link(midBeam, topRoof, 12);

    const sideL = addBlock({
      pos: [cx - 3.1, baseY + 5.7, cz],
      half: [1.7, 0.32, 0.6],
      color: '#254249',
      kind: 'tile',
    });
    link(cols[0], sideL, 12);
    link(cols[1], sideL, 12);

    const sideR = addBlock({
      pos: [cx + 3.1, baseY + 5.7, cz],
      half: [1.7, 0.32, 0.6],
      color: '#254249',
      kind: 'tile',
    });
    link(cols[2], sideR, 12);
    link(cols[3], sideR, 12);
  }

  // --- 4. 论剑台外圈灵石碑柱（环绕 0, 8） ---
  {
    const cx = 0, cz = 8;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.35;
      const px = cx + Math.cos(a) * 8.5;
      const pz = cz + Math.sin(a) * 8.5;
      const py = heightAt(px, pz);
      const b1 = addBlock({
        pos: [px, py + 0.9, pz],
        half: [0.48, 0.9, 0.48],
        color: '#8f969c',
        kind: 'stone',
      });
      const b2 = addBlock({
        pos: [px, py + 2.4, pz],
        half: [0.42, 0.6, 0.42],
        color: '#7aa698',
        kind: 'jade',
      });
      link(b1, b2, 10);
    }
  }

  return { blocks, welds };
}

/** 将刚体列表同步到单个 Three.js InstancedMesh，零额外 DrawCall */
export class StructureRenderer {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, world: RigidWorld) {
    const count = Math.max(1, world.bodies.length);
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.48,
      roughness: 0.28,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;

    for (let i = 0; i < world.bodies.length; i++) {
      this.mesh.setColorAt(i, world.bodies[i].color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.sync(world);
    scene.add(this.mesh);
  }

  sync(world: RigidWorld): void {
    const n = Math.min(world.bodies.length, this.mesh.count);
    for (let i = 0; i < n; i++) {
      const b = world.bodies[i];
      this.dummy.position.copy(b.pos);
      this.dummy.quaternion.copy(b.rot);
      this.dummy.scale.copy(b.half);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
