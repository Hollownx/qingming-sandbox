import * as THREE from 'three';
import type { BossId, Difficulty } from '../types';
import type { PioneerMechaRig } from './pioneerMesh';
import { applyBossKitVisibility, type BossModelKits } from './bossModels';

export interface BossProfile {
  id: BossId;
  name: string;
  subtitle: string;
  titlePhase: string;
  epithets: [string, string, string];
  introLine: string;
  phaseLines: [string, string];
  fallenText: string;
  maxHp: number;
  maxPosture: number;
  coreHex: string;
  visorHex: string;
  beamHex: string;
  rimHex: string;
  speedMult: number;
}

export const BOSS_ROSTER: Record<BossId, BossProfile> = {
  pioneer: {
    id: 'pioneer',
    name: '先驱零式 · 许珀里翁型',
    subtitle: '巡日机甲巨像 · Hyperion Protocol',
    titlePhase: '高天巡航 · 第一律动',
    epithets: ['高天巡航 · 第一律动', '轨道炽阳 · 光轮过载', '日蚀终焉 · 全功率暴走'],
    introLine: '「轨道光束已完成校准，区区凡胎岂敢直视大日？」',
    phaseLines: ['「不错……星核过载，第二轨道阵列解锁！」', '「不可能……既如此，便以万丈日蚀埋葬宗门！」'],
    fallenText: '大日熄灭 · 先驱零式陨落',
    maxHp: 2000,
    maxPosture: 600,
    coreHex: '#34f5a5',
    visorHex: '#ff2a4b',
    beamHex: '#10b981',
    rimHex: '#ffd166',
    speedMult: 1.0,
  },
  mahoraga: {
    id: 'mahoraga',
    name: '天劫神将 · 摩合罗迦型',
    subtitle: '八握剑异戒神将 · 八方适应',
    titlePhase: '法轮初现 · 调伏之仪',
    epithets: ['法轮初现 · 调伏之仪', '八握剑转 · 诸法皆破', '天劫降魔 · 无尽适配'],
    introLine: '「布瑠部，由良由良……八握剑轮，启！」',
    phaseLines: ['「此等术式，法轮已悉数记下！」', '「纵千般变化，皆难逃神将一击！」'],
    fallenText: '法轮停转 · 摩合罗迦归顺',
    maxHp: 2400,
    maxPosture: 750,
    coreHex: '#fde047',
    visorHex: '#38bdf8',
    beamHex: '#f59e0b',
    rimHex: '#fff1b8',
    speedMult: 1.15,
  },
  ashking: {
    id: 'ashking',
    name: '灰烬之王 · 奥凡零式',
    subtitle: '余烬王座 · 焚城之主',
    titlePhase: '王座俯瞰 · 漫不经心',
    epithets: ['王座俯瞰 · 审视', '余烬复燃 · 兴起', '苍穹裁决 · 动真格'],
    introLine: '「能令灰烬重燃到这种地步……倒也值得一看。」',
    phaseLines: ['「有几分意思。且看你接不接得住这灰烬一剑！」', '「够了，余烬已尽数苏醒——迎接王庭的裁决吧！」'],
    fallenText: '王冠碎裂 · 灰烬之王归寂',
    maxHp: 2600,
    maxPosture: 800,
    coreHex: '#ff7a1c',
    visorHex: '#fff3b0',
    beamHex: '#ef4444',
    rimHex: '#ff9e44',
    speedMult: 1.12,
  },
};

export const DIFFICULTY_SCALE: Record<Difficulty, { hp: number; dmg: number; spd: number; label: string }> = {
  easy: { hp: 0.78, dmg: 0.72, spd: 0.88, label: '简单' },
  normal: { hp: 1.0, dmg: 1.0, spd: 1.0, label: '普通' },
  hard: { hp: 1.32, dmg: 1.35, spd: 1.18, label: '困难' },
};

/** 8-spoke sacred golden Dharma Adaptation Wheel behind Mahoraga's shoulders */
export function buildDharmaWheelMesh(): THREE.Group {
  const wheel = new THREE.Group();
  wheel.position.set(0, 9.6, -2.15);

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.75,
    metalness: 0.92,
    roughness: 0.18,
  });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.16, 10, 40), goldMat);
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.12, 8, 28), goldMat);
  wheel.add(rim, innerRim);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.85, 8), goldMat);
    spoke.position.set(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0);
    spoke.rotation.z = a - Math.PI * 0.5;
    const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), goldMat);
    node.position.set(Math.cos(a) * 3.85, Math.sin(a) * 3.85, 0);
    wheel.add(spoke, node);
  }
  wheel.visible = false;
  return wheel;
}

export function applyBossTheme(rig: PioneerMechaRig, dharmaWheel: THREE.Group, bossId: BossId, kits?: BossModelKits): void {
  const p = BOSS_ROSTER[bossId];
  rig.coreMat.color.set(p.coreHex);
  rig.coreMat.emissive.set(p.coreHex);
  rig.whitePlate.emissive.set(p.coreHex);
  rig.visorMat.color.set(p.visorHex);
  rig.visorMat.emissive.set(p.visorHex);
  dharmaWheel.visible = bossId === 'mahoraga';
  if (kits) applyBossKitVisibility(rig, kits, bossId);
}

export function createBossOrbMesh(): THREE.Group {
  const orb = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.12, 1),
    new THREE.MeshBasicMaterial({ color: 0xff2a4b, transparent: true, opacity: 0.72, wireframe: true })
  );
  orb.add(core, shell);
  return orb;
}

export function createBossBeamMeshes(): {
  group: THREE.Group;
  core: THREE.Mesh;
  glow: THREE.Mesh;
  warning: THREE.Mesh;
  shockRing: THREE.Mesh;
} {
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
  unitCyl.translate(0, 0.5, 0);
  unitCyl.rotateX(Math.PI / 2);
  const core = new THREE.Mesh(unitCyl, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98 }));
  const glow = new THREE.Mesh(
    unitCyl,
    new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  const warning = new THREE.Mesh(unitCyl, new THREE.MeshBasicMaterial({ color: 0xff2a4b, transparent: true, opacity: 0.55, depthWrite: false }));
  const group = new THREE.Group();
  group.add(glow, core, warning);
  group.visible = false;

  const ringGeo = new THREE.RingGeometry(0.8, 1.4, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const shockRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x34f5a5, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
  shockRing.visible = false;
  return { group, core, glow, warning, shockRing };
}
