import * as THREE from 'three';
import type { BossId } from '../types';
import type { PioneerMechaRig } from './pioneerMesh';

export interface BossModelKits {
  pioneerSolarHalo: THREE.Group;
  mahoragaMask: THREE.Group;
  mahoragaStole: THREE.Group;
  mahoragaBlade: THREE.Group;
  ashCrown: THREE.Group;
  ashMantle: THREE.Group;
  ashSword: THREE.Group;
  ashMantlePanels: THREE.Mesh[];
}

function extrudeSym(pts: [number, number][], depth: number, bevel = 0.05): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: bevel, bevelThickness: bevel });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds distinct archetype silhouette kits for each of the 3 Bosses:
 * 1. Pioneer-01: Dual counter-rotating Golden Solar Astrolabe Halo Rings
 * 2. Mahoraga: 4-Winged Ivory Face Mask, Priestly Stole & Executioner Sword of Extermination
 * 3. Ash King (Orvane): 7-Spire Black Horned Crown, Tattered Ember Mantle & Molten Cinder Greatsword
 */
export function buildBossModelKits(rig: PioneerMechaRig): BossModelKits {
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.92, roughness: 0.18, emissive: 0x713f12, emissiveIntensity: 0.4 });
  const ivoryMat = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.45, metalness: 0.25 });
  const crimsonCloth = new THREE.MeshStandardMaterial({ color: 0x9f1239, roughness: 0.72, metalness: 0.1, side: THREE.DoubleSide });
  const blackHornMat = new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.48, metalness: 0.65 });
  const emberGlowMat = new THREE.MeshStandardMaterial({ color: 0xff7a1c, emissive: 0xff4500, emissiveIntensity: 1.65 });
  const mantleMat = new THREE.MeshStandardMaterial({ color: 0x1f1918, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide });

  // 1. Pioneer Solar Astrolabe Halo
  const pioneerSolarHalo = new THREE.Group();
  pioneerSolarHalo.position.set(0, 7.6, -1.7);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.11, 8, 48), goldMat);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.08, 8, 40), goldMat);
  pioneerSolarHalo.add(ring1, ring2);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.35, 4), goldMat);
    spike.position.set(Math.cos(a) * 5.05, Math.sin(a) * 5.05, 0);
    spike.rotation.z = a - Math.PI * 0.5;
    pioneerSolarHalo.add(spike);
  }
  rig.root.add(pioneerSolarHalo);

  // 2. Mahoraga 4-Winged Face Mask + Priestly Stole + Sword of Extermination
  const mahoragaMask = new THREE.Group();
  for (const [sy, yOff, rotZ] of [[1, 0.45, 0.38], [-1, 0.45, -0.38], [1, -0.05, 0.18], [-1, -0.05, -0.18]]) {
    const wing = new THREE.Mesh(extrudeSym([[0, 0], [sy * 1.45, 0.45], [sy * 1.85, 0.12], [sy * 0.45, -0.24]], 0.12, 0.03), ivoryMat);
    wing.position.set(sy * 0.35, yOff, 0.45);
    wing.rotation.z = rotZ;
    mahoragaMask.add(wing);
  }
  rig.headGroup.add(mahoragaMask);

  const mahoragaStole = new THREE.Group();
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.32, 10, 28, Math.PI * 1.25), crimsonCloth);
  collarRing.position.set(0, 7.45, -0.35);
  collarRing.rotation.set(0.55, 0, Math.PI * 0.88);
  mahoragaStole.add(collarRing);
  rig.root.add(mahoragaStole);

  const mahoragaBlade = new THREE.Group();
  const exBlade = new THREE.Mesh(
    extrudeSym([[0, 0], [0.42, -1.6], [0.22, -5.8], [0, -6.7], [-0.18, -5.2], [-0.15, 0]], 0.18, 0.03),
    goldMat
  );
  exBlade.position.set(0.65, -2.5, 0.45);
  exBlade.rotation.x = 0.28;
  mahoragaBlade.add(exBlade);
  rig.armR.add(mahoragaBlade);

  // 3. Ash King (Orvane): Horned Royal Crown + Tattered Mantle + Molten Cinder Greatsword
  const ashCrown = new THREE.Group();
  ashCrown.position.set(0, 0.72, 0.15);
  for (let i = -3; i <= 3; i++) {
    const h = 1.65 - Math.abs(i) * 0.22;
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.18, h, 5), blackHornMat);
    horn.position.set(i * 0.24, h * 0.45, Math.abs(i) * 0.08);
    horn.rotation.z = -i * 0.18;
    horn.rotation.x = -0.15;
    ashCrown.add(horn);
  }
  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.09, 6, 20), emberGlowMat);
  crownBand.rotation.x = Math.PI * 0.5;
  ashCrown.add(crownBand);
  rig.headGroup.add(ashCrown);

  const ashMantle = new THREE.Group();
  ashMantle.position.set(0, 7.75, -1.05);
  const ashMantlePanels: THREE.Mesh[] = [];
  for (let i = -2; i <= 2; i++) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 5.8 - Math.abs(i) * 0.45, 2, 6), i === 0 ? mantleMat : crimsonCloth);
    panel.position.set(i * 0.78, -2.7, -Math.abs(i) * 0.15);
    panel.rotation.x = 0.22;
    panel.rotation.y = i * 0.12;
    ashMantle.add(panel);
    ashMantlePanels.push(panel);
  }
  rig.root.add(ashMantle);

  const ashSword = new THREE.Group();
  const gsBody = new THREE.Mesh(
    extrudeSym([[0, 0], [0.46, -1.4], [0.34, -6.2], [0, -7.8], [-0.34, -6.2], [-0.46, -1.4]], 0.22, 0.04),
    blackHornMat
  );
  const gsCore = new THREE.Mesh(extrudeSym([[0, -0.5], [0.12, -5.8], [0, -7.2], [-0.12, -5.8]], 0.26, 0.02), emberGlowMat);
  const gsGuard = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.28, 0.48), goldMat);
  gsBody.position.set(0.25, -4.1, 1.35);
  gsCore.position.copy(gsBody.position);
  gsGuard.position.set(0.25, -4.1, 1.35);
  gsBody.rotation.x = -Math.PI * 0.38;
  gsCore.rotation.x = -Math.PI * 0.38;
  ashSword.add(gsGuard, gsBody, gsCore);
  rig.armR.add(ashSword);

  return { pioneerSolarHalo, mahoragaMask, mahoragaStole, mahoragaBlade, ashCrown, ashMantle, ashSword, ashMantlePanels };
}

export function applyBossKitVisibility(rig: PioneerMechaRig, kits: BossModelKits, bossId: BossId): void {
  const isPioneer = bossId === 'pioneer';
  const isMahoraga = bossId === 'mahoraga';
  const isAsh = bossId === 'ashking';

  rig.pioneerCrest.visible = isPioneer;
  rig.wingL.visible = isPioneer;
  rig.wingR.visible = isPioneer;
  for (const rg of rig.pioneerRailguns) rg.visible = isPioneer;

  kits.pioneerSolarHalo.visible = isPioneer;
  kits.mahoragaMask.visible = isMahoraga;
  kits.mahoragaStole.visible = isMahoraga;
  kits.mahoragaBlade.visible = isMahoraga;
  kits.ashCrown.visible = isAsh;
  kits.ashMantle.visible = isAsh;
  kits.ashSword.visible = isAsh;

  if (isPioneer) {
    rig.whitePlate.color.set(0xdce4ee);
    rig.darkFrame.color.set(0x182230);
    rig.goldTrim.color.set(0xe5b12e);
    rig.whitePlate.emissiveIntensity = 0.55;
  } else if (isMahoraga) {
    rig.whitePlate.color.set(0xefe6d2); // Celestial Ivory War-God Marble
    rig.darkFrame.color.set(0x211c19);
    rig.goldTrim.color.set(0xf59e0b);
    rig.whitePlate.emissiveIntensity = 0.35;
  } else {
    rig.whitePlate.color.set(0x27201e); // Volcanic Charred Obsidian Hull
    rig.darkFrame.color.set(0x110d0c);
    rig.goldTrim.color.set(0xb45309);
    rig.whitePlate.emissiveIntensity = 0.95; // Ember veins glow through obsidian armor!
  }
}

export function animateBossKit(kits: BossModelKits, bossId: BossId, elapsed: number): void {
  if (bossId === 'pioneer') {
    kits.pioneerSolarHalo.rotation.z = elapsed * 0.45;
  } else if (bossId === 'ashking') {
    for (let i = 0; i < kits.ashMantlePanels.length; i++) {
      kits.ashMantlePanels[i].rotation.x = 0.24 + Math.sin(elapsed * 3.2 + i * 0.7) * 0.14;
    }
  } else if (bossId === 'mahoraga') {
    kits.mahoragaStole.position.y = Math.sin(elapsed * 2.4) * 0.12;
  }
}
