import * as THREE from 'three';
import type { BlockSpec, WeldSpec } from '../types';
import type { RigidWorld } from '../physics/rigid';
import { BUILDING_SITES, type BuildingSite } from './terrain';

/**
 * The five buildings of the shipped world — keep, cottage, mill, abbey, tower —
 * each laid stone by stone, beam by beam, tile by tile and welded together, so
 * spells can knock them apart. Nothing here is random: a reset rebuilds exactly
 * the same world.
 */

const STONE = '#8d9299';
const STONE_LIGHT = '#a9aeb4';
const STONE_DARK = '#6b7280';
const PLASTER = '#e5dfd3';
const WOOD = '#8a5a33';
const WOOD_DARK = '#6e4526';
const CANVAS = '#d9cdb4';
const TILE = '#27434f';
const TILE_LIGHT = '#34596a';
const GOLD = '#eab308';
const JADE = '#3fae8f';

const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

type HeightFn = (x: number, z: number) => number;

class Mason {
  readonly blocks: BlockSpec[] = [];
  readonly welds: WeldSpec[] = [];

  add(b: BlockSpec): number {
    this.blocks.push(b);
    return this.blocks.length - 1;
  }

  link(a: number, b: number, strength: number): void {
    this.welds.push({ a, b, strength });
  }
}

/** Quaternion for a turn of `angle` about a unit axis, the way `BlockSpec` wants it. */
function quat(x: number, y: number, z: number, angle: number): [number, number, number, number] {
  const s = Math.sin(angle / 2);
  return [x * s, y * s, z * s, Math.cos(angle / 2)];
}

function site(key: BuildingSite['key']): BuildingSite {
  const found = BUILDING_SITES.find((s) => s.key === key);
  if (!found) throw new Error(`unknown building site: ${key}`);
  return found;
}

/**
 * One course of masonry: four walls around a hollow rectangle, each wall cut into
 * blocks, welded into a ring and to whatever carries them. `below` is the course
 * underneath (same layout); without one every block hangs off `support`.
 * Returns the blocks in row order: front (+z), back (-z), left (-x), right (+x).
 */
function course(
  m: Mason,
  cx: number,
  y: number,
  cz: number,
  hw: number,
  hd: number,
  t: number,
  h: number,
  perX: number,
  perZ: number,
  color: string,
  below: number[] | null,
  support: number,
  strength = 16
): number[] {
  const hy = h / 2;
  const segX = (2 * hw) / perX;
  const segZ = (2 * (hd - t)) / perZ;
  const ids: number[] = [];

  for (let i = 0; i < perX; i++) {
    ids.push(m.add({ pos: [cx - hw + (i + 0.5) * segX, y + hy, cz + hd - t / 2], half: [segX / 2, hy, t / 2], color, kind: 'stone' }));
  }
  for (let i = 0; i < perX; i++) {
    ids.push(m.add({ pos: [cx - hw + (i + 0.5) * segX, y + hy, cz - hd + t / 2], half: [segX / 2, hy, t / 2], color, kind: 'stone' }));
  }
  for (let i = 0; i < perZ; i++) {
    ids.push(m.add({ pos: [cx - hw + t / 2, y + hy, cz - (hd - t) + (i + 0.5) * segZ], half: [t / 2, hy, segZ / 2], color, kind: 'stone' }));
  }
  for (let i = 0; i < perZ; i++) {
    ids.push(m.add({ pos: [cx + hw - t / 2, y + hy, cz - (hd - t) + (i + 0.5) * segZ], half: [t / 2, hy, segZ / 2], color, kind: 'stone' }));
  }

  const f0 = 0;
  const b0 = perX;
  const l0 = 2 * perX;
  const r0 = 2 * perX + perZ;
  for (let i = 0; i + 1 < perX; i++) {
    m.link(f0 + i, f0 + i + 1, strength - 2);
    m.link(b0 + i, b0 + i + 1, strength - 2);
  }
  for (let i = 0; i + 1 < perZ; i++) {
    m.link(l0 + i, l0 + i + 1, strength - 2);
    m.link(r0 + i, r0 + i + 1, strength - 2);
  }
  m.link(f0, l0 + perZ - 1, strength - 2);
  m.link(f0 + perX - 1, r0 + perZ - 1, strength - 2);
  m.link(b0, l0, strength - 2);
  m.link(b0 + perX - 1, r0, strength - 2);

  const under = below && below.length === ids.length ? below : null;
  for (let i = 0; i < ids.length; i++) m.link(under ? under[i] : support, ids[i], strength);
  return ids;
}

/** 城堡：三层石墙、四角塔楼、城门与中央主楼。 */
function buildKeep(m: Mason, heightAt: HeightFn): void {
  const { x: cx, z: cz } = site('keep');
  const ground = heightAt(cx, cz);
  const hw = 4.2;
  const t = 0.9;

  const foot = m.add({ pos: [cx, ground + 0.45, cz], half: [4.7, 0.45, 4.7], color: STONE_DARK, kind: 'stone', fixed: true, label: 'keep' });
  let y = ground + 0.9;

  const a = course(m, cx, y, cz, hw, hw, t, 1.4, 2, 2, STONE, null, foot);
  y += 1.4;
  const b = course(m, cx, y, cz, hw, hw, t, 1.4, 2, 2, STONE_LIGHT, a, foot);
  y += 1.4;
  const c = course(m, cx, y, cz, hw, hw, t, 1.2, 2, 2, STONE, b, foot);
  y += 1.2;

  // 城门：木门 + 门楣，挂在正面两层石墙上
  const door = m.add({ pos: [cx, ground + 0.9 + 1.1, cz + hw + 0.12], half: [0.85, 1.1, 0.12], color: WOOD, kind: 'wood' });
  m.link(a[0], door, 12);
  m.link(a[1], door, 12);
  const lintel = m.add({ pos: [cx, ground + 0.9 + 2.36, cz + hw + 0.14], half: [1.2, 0.16, 0.16], color: WOOD_DARK, kind: 'wood' });
  m.link(door, lintel, 12);
  m.link(b[0], lintel, 12);
  m.link(b[1], lintel, 12);

  // 四角塔楼
  for (const [sx, sz] of CORNERS) {
    const tx = cx + sx * (hw + 0.1);
    const tz = cz + sz * (hw + 0.1);
    const shaft = m.add({ pos: [tx, ground + 0.9 + 2.3, tz], half: [0.95, 2.3, 0.95], color: STONE_DARK, kind: 'stone' });
    m.link(foot, shaft, 16);
    // 就近挂在顶层墙角的石块上
    m.link(c[(sz > 0 ? 0 : 2) + (sx < 0 ? 0 : 1)], shaft, 14);
    const cap = m.add({ pos: [tx, ground + 0.9 + 4.6 + 0.22, tz], half: [1.15, 0.22, 1.15], color: TILE, kind: 'tile' });
    m.link(shaft, cap, 12);
  }

  // 墙顶走道 + 垛口
  const deck = m.add({ pos: [cx, y + 0.14, cz], half: [hw + 0.1, 0.14, hw + 0.1], color: WOOD, kind: 'wood' });
  for (const id of c) m.link(id, deck, 14);
  y += 0.28;

  const edge = hw - t / 2;
  const merlons: [number, number][] = [
    [-2.6, edge], [0, edge], [2.6, edge],
    [-2.6, -edge], [0, -edge], [2.6, -edge],
    [edge, 0], [-edge, 0],
  ];
  for (const [ox, oz] of merlons) {
    const merlon = m.add({ pos: [cx + ox, y + 0.35, cz + oz], half: [0.55, 0.35, 0.45], color: STONE_LIGHT, kind: 'stone' });
    m.link(deck, merlon, 12);
  }

  // 中央主楼
  const donjon = m.add({ pos: [cx, y + 1.5, cz], half: [1.9, 1.5, 1.9], color: STONE, kind: 'stone' });
  m.link(deck, donjon, 16);
  const roof = m.add({ pos: [cx, y + 3.2, cz], half: [2.2, 0.2, 2.2], color: TILE, kind: 'tile' });
  m.link(donjon, roof, 14);
  const finial = m.add({ pos: [cx, y + 3.8, cz], half: [0.16, 0.4, 0.16], color: GOLD, kind: 'gold' });
  m.link(roof, finial, 10);
}

/** 农舍：抹灰墙、木门、双坡瓦顶与烟囱。 */
function buildCottage(m: Mason, heightAt: HeightFn): void {
  const { x: cx, z: cz } = site('cottage');
  const ground = heightAt(cx, cz);
  const hw = 3.0;
  const hd = 2.4;
  const t = 0.5;

  const foot = m.add({ pos: [cx, ground + 0.3, cz], half: [3.5, 0.3, 2.9], color: STONE_DARK, kind: 'stone', fixed: true, label: 'cottage' });
  let y = ground + 0.6;

  const a = course(m, cx, y, cz, hw, hd, t, 1.2, 2, 2, PLASTER, null, foot);
  y += 1.2;
  const b = course(m, cx, y, cz, hw, hd, t, 1.2, 2, 2, PLASTER, a, foot);
  y += 1.2;

  const door = m.add({ pos: [cx, ground + 0.6 + 1.0, cz + hd + 0.1], half: [0.6, 1.0, 0.1], color: WOOD, kind: 'wood' });
  m.link(a[0], door, 12);
  m.link(a[1], door, 12);

  // 双坡屋顶：两块斜瓦板在屋脊相接，屋脊沿 x 轴
  const slope = 0.62;
  const span = 2.9; // 屋脊到檐口的水平距离
  const halfLen = span / Math.cos(slope) / 2;
  const rise = (span * Math.tan(slope)) / 2;
  const front = m.add({ pos: [cx, y + rise, cz + span / 2], half: [3.5, 0.14, halfLen], color: TILE, kind: 'tile', rot: quat(1, 0, 0, slope) });
  const back = m.add({ pos: [cx, y + rise, cz - span / 2], half: [3.5, 0.14, halfLen], color: TILE, kind: 'tile', rot: quat(1, 0, 0, -slope) });
  // 前后墙各托一块瓦板，两侧山墙各挂一块
  for (let i = 0; i < b.length; i++) m.link(b[i], i < 2 || (i >= 4 && i < 6) ? front : back, 14);
  const ridge = m.add({ pos: [cx, y + rise * 2, cz], half: [3.6, 0.12, 0.14], color: WOOD_DARK, kind: 'wood' });
  m.link(front, ridge, 12);
  m.link(back, ridge, 12);

  const chimneyY = y + rise * 2 * (1 - 1.0 / span) + 0.4;
  const chimney = m.add({ pos: [cx + 2.0, chimneyY, cz - 1.0], half: [0.35, 1.0, 0.35], color: STONE, kind: 'stone' });
  m.link(back, chimney, 12);
}

/** 风车：收分石塔、木帽、轮毂与四片风叶。 */
function buildMill(m: Mason, heightAt: HeightFn): void {
  const { x: cx, z: cz } = site('mill');
  const ground = heightAt(cx, cz);

  const foot = m.add({ pos: [cx, ground + 0.35, cz], half: [2.7, 0.35, 2.7], color: STONE_DARK, kind: 'stone', fixed: true, label: 'mill' });
  let y = ground + 0.7;

  const tiers: [number, number][] = [
    [2.0, 0.95],
    [1.75, 0.95],
    [1.5, 0.9],
    [1.25, 0.8],
  ];
  let prev = foot;
  let lowest = -1;
  for (const [r, hh] of tiers) {
    const tier = m.add({ pos: [cx, y + hh, cz], half: [r, hh, r], color: r > 1.6 ? STONE : STONE_LIGHT, kind: 'stone' });
    m.link(prev, tier, 16);
    prev = tier;
    if (lowest < 0) lowest = tier;
    y += hh * 2;
  }

  const door = m.add({ pos: [cx, ground + 0.7 + 0.9, cz - 2.1], half: [0.6, 0.9, 0.1], color: WOOD, kind: 'wood' });
  m.link(lowest, door, 12);

  const cap = m.add({ pos: [cx, y + 0.3, cz], half: [1.45, 0.3, 1.45], color: TILE, kind: 'tile' });
  m.link(prev, cap, 16);

  // 轮毂与风叶朝世界中心（-z）展开
  const hubY = y + 0.3;
  const hubZ = cz - 1.45 - 0.25;
  const hub = m.add({ pos: [cx, hubY, hubZ], half: [0.22, 0.22, 0.25], color: GOLD, kind: 'gold' });
  m.link(cap, hub, 14);

  for (let k = 0; k < 4; k++) {
    const ang = Math.PI / 4 + (k * Math.PI) / 2;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const turn = quat(0, 0, 1, ang - Math.PI / 2);
    const spar = m.add({
      pos: [cx + dx * 1.7, hubY + dy * 1.7, hubZ - 0.12],
      half: [0.09, 1.7, 0.07],
      color: WOOD_DARK,
      kind: 'wood',
      rot: turn,
    });
    m.link(hub, spar, 12);
    const blade = m.add({
      pos: [cx + dx * 1.95 - dy * 0.45, hubY + dy * 1.95 + dx * 0.45, hubZ - 0.18],
      half: [0.42, 1.25, 0.05],
      color: CANVAS,
      kind: 'wood',
      rot: turn,
    });
    m.link(spar, blade, 10);
  }
}

/** 修道院：长殿、扶壁、双坡瓦顶、玫瑰窗与钟楼。 */
function buildAbbey(m: Mason, heightAt: HeightFn): void {
  const { x: cx, z: cz } = site('abbey');
  const ground = heightAt(cx, cz);
  const hw = 3.2;
  const hd = 6.4;
  const t = 0.7;

  const foot = m.add({ pos: [cx, ground + 0.4, cz - 1.0], half: [4.3, 0.4, 8.7], color: STONE_DARK, kind: 'stone', fixed: true, label: 'abbey' });
  let y = ground + 0.8;

  const a = course(m, cx, y, cz, hw, hd, t, 1.7, 2, 3, STONE_LIGHT, null, foot);
  y += 1.7;
  const b = course(m, cx, y, cz, hw, hd, t, 1.7, 2, 3, STONE_LIGHT, a, foot);
  y += 1.7;

  // 扶壁：挂在左右墙最外侧的砌块上
  const segZ = (2 * (hd - t)) / 3;
  const buttressZ = [cz - (hd - t) + segZ / 2, cz - (hd - t) + segZ * 2.5];
  const leftIds = [a[4], a[6]];
  const rightIds = [a[7], a[9]];
  for (let i = 0; i < 2; i++) {
    const left = m.add({ pos: [cx - hw - 0.45, ground + 0.8 + 1.5, buttressZ[i]], half: [0.45, 1.5, 0.5], color: STONE, kind: 'stone' });
    m.link(foot, left, 16);
    m.link(leftIds[i], left, 14);
    const right = m.add({ pos: [cx + hw + 0.45, ground + 0.8 + 1.5, buttressZ[i]], half: [0.45, 1.5, 0.5], color: STONE, kind: 'stone' });
    m.link(foot, right, 16);
    m.link(rightIds[i], right, 14);
  }

  // 双坡屋顶：屋脊沿 z 轴
  const slope = 0.62;
  const span = hw + 0.4; // 屋脊到檐口的水平距离
  const halfLen = span / Math.cos(slope) / 2;
  const rise = (span * Math.tan(slope)) / 2;
  const east = m.add({ pos: [cx + span / 2, y + rise, cz], half: [halfLen, 0.16, 7.0], color: TILE, kind: 'tile', rot: quat(0, 0, 1, -slope) });
  const west = m.add({ pos: [cx - span / 2, y + rise, cz], half: [halfLen, 0.16, 7.0], color: TILE, kind: 'tile', rot: quat(0, 0, 1, slope) });
  // 左右墙各托一块瓦板，前后山墙各挂一块
  for (let i = 0; i < b.length; i++) m.link(b[i], i >= 7 || i < 2 ? east : west, 14);
  const ridge = m.add({ pos: [cx, y + rise * 2, cz], half: [0.16, 0.14, 7.0], color: WOOD_DARK, kind: 'wood' });
  m.link(east, ridge, 12);
  m.link(west, ridge, 12);

  // 钟楼立在北端
  const sz = cz - hd - 1.3;
  const s1 = m.add({ pos: [cx, ground + 0.8 + 2.0, sz], half: [1.2, 2.0, 1.2], color: STONE, kind: 'stone' });
  m.link(foot, s1, 16);
  m.link(b[2], s1, 14);
  m.link(b[3], s1, 14);
  const s2 = m.add({ pos: [cx, ground + 0.8 + 4.0 + 1.6, sz], half: [1.05, 1.6, 1.05], color: STONE_LIGHT, kind: 'stone' });
  m.link(s1, s2, 16);
  const s3 = m.add({ pos: [cx, ground + 0.8 + 7.2 + 1.4, sz], half: [0.9, 1.4, 0.9], color: STONE, kind: 'stone' });
  m.link(s2, s3, 16);
  const spire = m.add({ pos: [cx, ground + 0.8 + 10.0 + 0.28, sz], half: [1.15, 0.28, 1.15], color: TILE_LIGHT, kind: 'tile' });
  m.link(s3, spire, 14);
  const finial = m.add({ pos: [cx, ground + 0.8 + 10.56 + 0.55, sz], half: [0.14, 0.55, 0.14], color: GOLD, kind: 'gold' });
  m.link(spire, finial, 10);

  // 正立面：木门与玫瑰窗
  const door = m.add({ pos: [cx, ground + 0.8 + 1.0, cz + hd + 0.1], half: [0.7, 1.0, 0.1], color: WOOD, kind: 'wood' });
  m.link(a[0], door, 12);
  m.link(a[1], door, 12);
  const rose = m.add({ pos: [cx, ground + 0.8 + 2.5, cz + hd + 0.08], half: [0.85, 0.85, 0.1], color: JADE, kind: 'jade' });
  m.link(b[0], rose, 12);
  m.link(b[1], rose, 12);
}

/** 瞭望塔：五层收分石墙、木质瞭望台与三层瓦顶。 */
function buildTower(m: Mason, heightAt: HeightFn): void {
  const { x: cx, z: cz } = site('tower');
  const ground = heightAt(cx, cz);

  const foot = m.add({ pos: [cx, ground + 0.4, cz], half: [2.6, 0.4, 2.6], color: STONE_DARK, kind: 'stone', fixed: true, label: 'tower' });
  let y = ground + 0.8;

  let top: number[] = [];
  for (let i = 0; i < 5; i++) {
    const hw = 2.0 - i * 0.07;
    top = course(m, cx, y, cz, hw, hw, 0.55, 1.5, 1, 1, i % 2 === 0 ? STONE : STONE_LIGHT, i === 0 ? null : top, foot);
    y += 1.5;
  }

  const deck = m.add({ pos: [cx, y + 0.12, cz], half: [2.35, 0.12, 2.35], color: WOOD, kind: 'wood' });
  for (const id of top) m.link(id, deck, 14);
  y += 0.24;

  const posts: number[] = [];
  for (const [sx, sz] of CORNERS) {
    const post = m.add({ pos: [cx + sx * 1.85, y + 0.7, cz + sz * 1.85], half: [0.13, 0.7, 0.13], color: WOOD_DARK, kind: 'wood' });
    m.link(deck, post, 12);
    posts.push(post);
  }
  y += 1.4;

  const eave = m.add({ pos: [cx, y + 0.2, cz], half: [2.6, 0.2, 2.6], color: TILE, kind: 'tile' });
  for (const post of posts) m.link(post, eave, 12);
  const mid = m.add({ pos: [cx, y + 0.6, cz], half: [1.8, 0.2, 1.8], color: TILE_LIGHT, kind: 'tile' });
  m.link(eave, mid, 14);
  const peak = m.add({ pos: [cx, y + 1.02, cz], half: [1.0, 0.22, 1.0], color: TILE, kind: 'tile' });
  m.link(mid, peak, 14);
  const finial = m.add({ pos: [cx, y + 1.69, cz], half: [0.14, 0.45, 0.14], color: GOLD, kind: 'gold' });
  m.link(peak, finial, 10);
}

export function buildSectStructures(heightAt: HeightFn): { blocks: BlockSpec[]; welds: WeldSpec[] } {
  const m = new Mason();
  buildKeep(m, heightAt);
  buildCottage(m, heightAt);
  buildMill(m, heightAt);
  buildAbbey(m, heightAt);
  buildTower(m, heightAt);
  return { blocks: m.blocks, welds: m.welds };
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

  /** `buildings: 0` hides the world's architecture. */
  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
