import * as THREE from 'three';
import type { BlockSpec, WeldSpec } from '../types';
import { RigidWorld } from '../physics/rigid';

/**
 * Destructible Xianxia Sect Architecture (sightline-cleared courtyard):
 * 1. 青冥镇岳五层古塔 (-20, -10) with stepped upturned eaves & golden spire
 * 2. 飞檐望月凉亭 (18, -8) with vermilion columns & tiered slate-tile roof
 * 3. 青冥山门牌坊 (0, -19) framing the northern sacred Boss arena
 * (Removed foreground blocks around (0, 8) that obscured the 3rd-person view!)
 */
export function buildSectStructures(
  heightAt: (x: number, z: number) => number
): { blocks: BlockSpec[]; welds: WeldSpec[] } {
  const blocks: BlockSpec[] = [];
  const welds: WeldSpec[] = [];

  const addBlock = (b: BlockSpec): number => {
    blocks.push(b);
    return blocks.length - 1;
  };
  const link = (a: number, b: number, strength = 14): void => {
    welds.push({ a, b, strength });
  };

  // Helper: 2-step upturned Xianxia eave crown (main deck + flared upper ridge)
  const addUpturnedRoof = (cx: number, y: number, cz: number, r: number, supportIds: number[]): number => {
    const lower = addBlock({ pos: [cx, y + 0.18, cz], half: [r + 0.9, 0.18, r + 0.9], color: '#1e3a44', kind: 'tile' });
    const upper = addBlock({ pos: [cx, y + 0.48, cz], half: [r + 0.25, 0.14, r + 0.25], color: '#2b4f5c', kind: 'tile' });
    for (const s of supportIds) link(s, lower, 15);
    link(lower, upper, 14);
    return upper;
  };

  // --- 1. 青冥镇岳塔 (-20, -10) ---
  {
    const cx = -20, cz = -10;
    let curY = heightAt(cx, cz);
    const baseId = addBlock({ pos: [cx, curY + 0.45, cz], half: [3.6, 0.45, 3.6], color: '#6b7280', kind: 'stone', fixed: true });
    curY += 0.9;
    let prevPillars: number[] = [];

    const tierHeights = [2.4, 2.05, 1.8, 1.55, 1.35];
    for (let t = 0; t < tierHeights.length; t++) {
      const th = tierHeights[t];
      const r = 2.45 - t * 0.34;
      const coreWall = addBlock({ pos: [cx, curY + th * 0.5, cz], half: [r * 0.68, th * 0.48, r * 0.68], color: '#e5dfd3', kind: 'stone' });
      const pillars: number[] = [];
      for (const [ox, oz] of [[-r, -r], [r, -r], [r, r], [-r, r]]) {
        const pid = addBlock({ pos: [cx + ox, curY + th * 0.5, cz + oz], half: [0.30, th * 0.5, 0.30], color: '#9f2a22', kind: 'wood' });
        pillars.push(pid);
        link(t === 0 ? baseId : coreWall, pid, 16);
      }
      if (prevPillars.length === 4) {
        for (let k = 0; k < 4; k++) link(prevPillars[k], pillars[k], 14);
      }
      const upperRoof = addUpturnedRoof(cx, curY + th, cz, r, [...pillars, coreWall]);
      prevPillars = pillars;
      curY += th + 0.62;
      if (t === tierHeights.length - 1) {
        const spire = addBlock({ pos: [cx, curY + 0.8, cz], half: [0.34, 0.8, 0.34], color: '#eab308', kind: 'gold' });
        link(upperRoof, spire, 12);
      }
    }
  }

  // --- 2. 飞檐望月凉亭 (18, -8) ---
  {
    const cx = 18, cz = -8;
    const baseY = heightAt(cx, cz);
    const plat = addBlock({ pos: [cx, baseY + 0.32, cz], half: [3.4, 0.32, 3.4], color: '#7b8088', kind: 'stone', fixed: true });
    const py = baseY + 0.64;
    const pillars: number[] = [];
    for (const [ox, oz] of [[-2.1, -2.1], [2.1, -2.1], [2.1, 2.1], [-2.1, 2.1]]) {
      const p = addBlock({ pos: [cx + ox, py + 1.65, cz + oz], half: [0.22, 1.65, 0.22], color: '#a32820', kind: 'wood' });
      link(plat, p, 12);
      pillars.push(p);
    }
    const upper = addUpturnedRoof(cx, py + 3.3, cz, 2.5, pillars);
    const finial = addBlock({ pos: [cx, py + 4.15, cz], half: [0.38, 0.42, 0.38], color: '#eab308', kind: 'gold' });
    link(upper, finial, 10);
  }

  // --- 3. 青冥山门牌坊 (0, -19) ---
  {
    const cx = 0, cz = -19;
    const baseY = heightAt(cx, cz);
    const colOffsets = [-4.6, -2.0, 2.0, 4.6];
    const cols: number[] = [];
    for (let i = 0; i < colOffsets.length; i++) {
      const h = i === 1 || i === 2 ? 3.5 : 2.6;
      const base = addBlock({ pos: [cx + colOffsets[i], baseY + 0.35, cz], half: [0.52, 0.35, 0.52], color: '#6b7280', kind: 'stone', fixed: true });
      const col = addBlock({ pos: [cx + colOffsets[i], baseY + 0.7 + h, cz], half: [0.32, h, 0.32], color: '#a82c24', kind: 'wood' });
      link(base, col, 16);
      cols.push(col);
    }
    const midBeam = addBlock({ pos: [cx, baseY + 7.25, cz], half: [2.6, 0.42, 0.40], color: '#d49a2a', kind: 'gold' });
    link(cols[1], midBeam, 14);
    link(cols[2], midBeam, 14);

    const topRoof = addBlock({ pos: [cx, baseY + 8.05, cz], half: [3.2, 0.30, 0.85], color: '#1e3a44', kind: 'tile' });
    link(midBeam, topRoof, 12);

    const sideL = addBlock({ pos: [cx - 3.3, baseY + 5.75, cz], half: [1.75, 0.28, 0.62], color: '#1e3a44', kind: 'tile' });
    link(cols[0], sideL, 12);
    link(cols[1], sideL, 12);

    const sideR = addBlock({ pos: [cx + 3.3, baseY + 5.75, cz], half: [1.75, 0.28, 0.62], color: '#1e3a44', kind: 'tile' });
    link(cols[2], sideR, 12);
    link(cols[3], sideR, 12);
  }

  return { blocks, welds };
}

/** Sync all rigid bodies onto a single InstancedMesh */
export class StructureRenderer {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, world: RigidWorld) {
    const count = Math.max(1, world.bodies.length);
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.35, roughness: 0.38 });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < world.bodies.length; i++) this.mesh.setColorAt(i, world.bodies[i].color);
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
