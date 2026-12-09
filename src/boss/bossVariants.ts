import * as THREE from 'three';
import type { BossId } from '../types';
import type { PioneerMechaRig } from './pioneerMesh';

export interface BossProfile {
  id: BossId;
  name: string;
  titlePhase: string;
  maxHp: number;
  maxPosture: number;
  coreHex: string;
  visorHex: string;
  beamHex: string;
  speedMult: number;
}

export const BOSS_ROSTER: Record<BossId, BossProfile> = {
  pioneer: {
    id: 'pioneer',
    name: '先驱零式 · PIONEER-01',
    titlePhase: '高天巡航 · PIONEER-01',
    maxHp: 2000,
    maxPosture: 600,
    coreHex: '#34f5a5',
    visorHex: '#ff2a4b',
    beamHex: '#10b981',
    speedMult: 1.0,
  },
  mahoraga: {
    id: 'mahoraga',
    name: '天劫神将 · 摩合罗迦型',
    titlePhase: '法轮自在 · 八方适应',
    maxHp: 2400,
    maxPosture: 750,
    coreHex: '#fde047',
    visorHex: '#38bdf8',
    beamHex: '#f59e0b',
    speedMult: 1.15,
  },
  ashking: {
    id: 'ashking',
    name: '灰烬之王 · 奥凡零式',
    titlePhase: '灰烬王座 · 炽焰焚天',
    maxHp: 2600,
    maxPosture: 800,
    coreHex: '#ff7a1c',
    visorHex: '#fff3b0',
    beamHex: '#ef4444',
    speedMult: 1.1,
  },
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

export function applyBossTheme(rig: PioneerMechaRig, dharmaWheel: THREE.Group, bossId: BossId): void {
  const p = BOSS_ROSTER[bossId];
  rig.coreMat.color.set(p.coreHex);
  rig.coreMat.emissive.set(p.coreHex);
  rig.visorMat.color.set(p.visorHex);
  rig.visorMat.emissive.set(p.visorHex);
  dharmaWheel.visible = bossId === 'mahoraga';
}
