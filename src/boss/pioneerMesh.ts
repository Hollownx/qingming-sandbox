import * as THREE from 'three';
import { createMechaArmorTextures } from '../assets/proceduralTextures';

export interface PioneerMechaRig {
  root: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  wingL: THREE.Group;
  wingR: THREE.Group;
  pioneerCrest: THREE.Group;
  pioneerRailguns: THREE.Group[];
  whitePlate: THREE.MeshStandardMaterial;
  darkFrame: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
}

function extrudeSym(pts: [number, number][], depth: number, bevel = 0.08): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildRailgunBarrel(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.38, 0.3),
    new THREE.Vector2(0.36, 0.9),
    new THREE.Vector2(0.28, 1.0),
    new THREE.Vector2(0.28, 1.9),
    new THREE.Vector2(0.35, 2.05),
    new THREE.Vector2(0.24, 2.25),
    new THREE.Vector2(0.22, 3.0),
    new THREE.Vector2(0.29, 3.15),
    new THREE.Vector2(0.18, 3.35),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.rotateX(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

function buildPistonTube(p1: THREE.Vector3, p2: THREE.Vector3, r = 0.10): THREE.TubeGeometry {
  const mid = p1.clone().add(p2).multiplyScalar(0.5);
  mid.z += 0.25;
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p1, mid, p2]), 10, r, 8, false);
}

/**
 * Builds sculpted PIONEER-01 colossal cyber mecha rig:
 * - Angular beveled chest cockpit + louvered emerald turbine core
 * - Faceted Gundam/Armored-Core helmet + curved swept gold V-fin + sharp visor slit
 * - Layered curved shoulder shrouds + stepped Lathe railguns + beveled energy wrist blades
 * - Digitigrade knee-shielded legs + rear hydraulic pistons + split-toe articulated feet
 * - 5-tier chamfered airfoil wing binders
 */
export function buildPioneerMechaRig(): PioneerMechaRig {
  const root = new THREE.Group();
  const tex = createMechaArmorTextures('#34f5a5', 'P-01');

  const whitePlate = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    map: tex.map,
    bumpMap: tex.bumpMap,
    bumpScale: 0.04,
    emissive: 0x34f5a5,
    emissiveMap: tex.emissiveMap,
    emissiveIntensity: 0.85,
    metalness: 0.72,
    roughness: 0.28,
  });
  const darkFrame = new THREE.MeshStandardMaterial({
    color: 0x182230,
    bumpMap: tex.bumpMap,
    bumpScale: 0.025,
    metalness: 0.88,
    roughness: 0.30,
  });
  const goldTrim = new THREE.MeshStandardMaterial({
    color: 0xd9a432,
    metalness: 0.90,
    roughness: 0.22,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0xff2a4b,
    emissive: 0xff1e42,
    emissiveIntensity: 2.3,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x34f5a5,
    emissive: 0x10b981,
    emissiveIntensity: 2.0,
  });

  // --- Sculpted Cockpit Torso & Waist Pistons ---
  const waistCore = new THREE.Mesh(
    extrudeSym([[-0.9, 0], [-1.15, 1.3], [1.15, 1.3], [0.9, 0]], 1.4, 0.08),
    darkFrame
  );
  waistCore.position.y = 4.55;
  root.add(waistCore);

  // Hydraulic waist hoses
  for (const sx of [-0.95, 0.95]) {
    const hose = new THREE.Mesh(
      buildPistonTube(new THREE.Vector3(sx, 4.6, 0.55), new THREE.Vector3(sx * 1.2, 5.9, 0.7), 0.11),
      goldTrim
    );
    root.add(hose);
  }

  // Sloped angular breastplate & shoulder collar armor
  const chestHull = new THREE.Mesh(
    extrudeSym([[-1.35, 0], [-1.95, 1.4], [-1.55, 2.75], [1.55, 2.75], [1.95, 1.4], [1.35, 0]], 1.9, 0.12),
    whitePlate
  );
  chestHull.position.y = 5.75;
  chestHull.castShadow = true;
  root.add(chestHull);

  const cockpitBeak = new THREE.Mesh(
    extrudeSym([[0, -0.3], [-0.95, 0.6], [-0.65, 1.65], [0.65, 1.65], [0.95, 0.6]], 0.9, 0.09),
    darkFrame
  );
  cockpitBeak.position.set(0, 6.25, 0.85);
  root.add(cockpitBeak);

  // Louvered chest emerald core (energy behind titanium ribs)
  const coreSphere = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 2), coreMat);
  coreSphere.position.set(0, 7.0, 1.25);
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.09, 8, 24), goldTrim);
  coreRing.position.set(0, 7.0, 1.28);
  root.add(coreSphere, coreRing);

  // Articulated beveled hip skirt binders
  for (const sx of [-1.25, 1.25]) {
    const skirt = new THREE.Mesh(
      extrudeSym([[-0.55, 0], [-0.75, -1.55], [0.55, -1.75], [0.55, 0]], 1.2, 0.06),
      whitePlate
    );
    skirt.position.set(sx, 4.85, 0);
    skirt.rotation.z = sx * -0.18;
    root.add(skirt);
  }

  // --- Sculpted Faceted Mecha Head + Curved V-Fin ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 8.9, 0.15);

  const helm = new THREE.Mesh(
    extrudeSym([[-0.58, -0.45], [-0.78, 0.25], [-0.52, 0.85], [0.52, 0.85], [0.78, 0.25], [0.58, -0.45]], 1.25, 0.08),
    whitePlate
  );
  const faceMask = new THREE.Mesh(
    extrudeSym([[-0.38, -0.48], [-0.46, 0.12], [0.46, 0.12], [0.38, -0.48]], 0.45, 0.04),
    darkFrame
  );
  faceMask.position.z = 0.56;
  const visor = new THREE.Mesh(
    extrudeSym([[-0.42, 0], [-0.14, 0.12], [0.14, 0.12], [0.42, 0], [0.16, -0.07], [-0.16, -0.07]], 0.22, 0.01),
    visorMat
  );
  visor.position.set(0, 0.16, 0.72);

  // Swept curved gold V-Fin crest (modular so Mahoraga & Ash King swap to Mask / Horned Crown)
  const pioneerCrest = new THREE.Group();
  for (const side of [-1, 1]) {
    const vfin = new THREE.Mesh(
      extrudeSym([[0, 0], [side * 1.45, 0.82], [side * 1.55, 1.02], [side * 0.12, 0.22]], 0.08, 0.02),
      goldTrim
    );
    vfin.position.set(0, 0.62, 0.72);
    vfin.rotation.y = side * -0.22;
    pioneerCrest.add(vfin);
  }
  const sensorDome = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), coreMat);
  sensorDome.position.set(0, 0.92, 0.42);
  pioneerCrest.add(sensorDome);
  headGroup.add(helm, faceMask, visor, pioneerCrest);
  root.add(headGroup);

  // --- Sculpted Shoulder Binders, Twin Railguns & Mechanical Arms ---
  const pioneerRailguns: THREE.Group[] = [];
  const armL = buildArmUnit(-2.35, -1, whitePlate, darkFrame, goldTrim, coreMat, pioneerRailguns);
  const armR = buildArmUnit(2.35, 1, whitePlate, darkFrame, goldTrim, coreMat, pioneerRailguns);
  root.add(armL, armR);

  // --- Digitigrade Armored Legs + Hydraulic Pistons + Split-Toe Feet ---
  const legL = buildLegUnit(-1.18, whitePlate, darkFrame, goldTrim);
  const legR = buildLegUnit(1.18, whitePlate, darkFrame, goldTrim);
  root.add(legL, legR);

  // --- 5-Tier Swept Airfoil Wing Binders ---
  const wingL = buildWingUnit(-1, whitePlate, goldTrim, coreMat);
  const wingR = buildWingUnit(1, whitePlate, goldTrim, coreMat);
  root.add(wingL, wingR);

  return {
    root, headGroup, armL, armR, legL, legR, wingL, wingR,
    pioneerCrest, pioneerRailguns, whitePlate, darkFrame, goldTrim, visorMat, coreMat,
  };
}

function buildArmUnit(
  x: number,
  side: -1 | 1,
  whiteMat: THREE.Material,
  darkMat: THREE.Material,
  goldMat: THREE.Material,
  coreMat: THREE.Material,
  railgunOut: THREE.Group[]
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 7.65, 0);

  // Layered swept shoulder shroud
  const shroud = new THREE.Mesh(
    extrudeSym([[0, 0.45], [side * 1.35, 0.85], [side * 1.65, -0.35], [side * 0.65, -0.95], [0, -0.55]], 1.75, 0.08),
    whiteMat
  );
  shroud.castShadow = true;

  // Modular shoulder mounted railgun group
  const railGroup = new THREE.Group();
  const barrel = new THREE.Mesh(buildRailgunBarrel(), darkMat);
  barrel.position.set(side * 0.45, 0.95, -0.8);
  const muzzleGlow = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 6, 16), coreMat);
  muzzleGlow.position.set(side * 0.45, 0.95, 2.5);
  railGroup.add(barrel, muzzleGlow);
  railgunOut.push(railGroup);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.40, 1.9, 10), darkMat);
  upper.position.y = -1.45;
  const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.7, 10), goldMat);
  elbow.rotation.z = Math.PI * 0.5;
  elbow.position.y = -2.45;
  const forearm = new THREE.Mesh(
    extrudeSym([[-0.48, 0], [-0.62, -1.6], [-0.40, -2.35], [0.40, -2.35], [0.62, -1.6], [0.48, 0]], 1.05, 0.07),
    whiteMat
  );
  forearm.position.y = -2.6;
  forearm.castShadow = true;
  const blade = new THREE.Mesh(
    extrudeSym([[0, 0], [side * 0.35, -0.9], [side * 0.14, -2.45], [0, -1.9]], 0.08, 0.02),
    coreMat
  );
  blade.position.set(side * 0.55, -3.1, 0.2);

  group.add(shroud, railGroup, upper, elbow, forearm, blade);
  return group;
}

function buildLegUnit(
  x: number,
  whiteMat: THREE.Material,
  darkMat: THREE.Material,
  goldMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 4.45, 0);

  const thigh = new THREE.Mesh(
    extrudeSym([[-0.56, 0], [-0.66, -1.2], [-0.46, -2.0], [0.46, -2.0], [0.66, -1.2], [0.56, 0]], 1.15, 0.08),
    whiteMat
  );
  thigh.castShadow = true;

  const kneeShield = new THREE.Mesh(
    extrudeSym([[0, 0.65], [-0.48, 0], [-0.36, -0.75], [0.36, -0.75], [0.48, 0]], 0.55, 0.06),
    goldMat
  );
  kneeShield.position.set(0, -1.95, 0.72);

  const greave = new THREE.Mesh(
    extrudeSym([[-0.48, 0], [-0.72, -1.35], [-0.52, -2.15], [0.52, -2.15], [0.72, -1.35], [0.48, 0]], 1.25, 0.08),
    whiteMat
  );
  greave.position.set(0, -2.05, -0.08);
  greave.castShadow = true;

  const rearPiston = new THREE.Mesh(
    buildPistonTube(new THREE.Vector3(0, -1.6, -0.62), new THREE.Vector3(0, -3.85, -0.72), 0.12),
    darkMat
  );

  // Split-toe articulated armored foot + heel spur
  const foot = new THREE.Mesh(
    extrudeSym([[-0.65, 0], [-0.78, -0.52], [0.78, -0.52], [0.65, 0]], 2.15, 0.06),
    darkMat
  );
  foot.position.set(0, -3.92, 0.36);

  group.add(thigh, kneeShield, greave, rearPiston, foot);
  return group;
}

function buildWingUnit(
  side: -1 | 1,
  whiteMat: THREE.Material,
  goldMat: THREE.Material,
  coreMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(side * 1.25, 7.15, -1.05);

  for (let i = 0; i < 5; i++) {
    const len = 5.2 - i * 0.68;
    const foil = new THREE.Mesh(
      extrudeSym([[0, 0.32], [side * len * 0.65, 0.52], [side * len, 0.06], [side * len * 0.8, -0.22], [0, -0.26]], 0.18, 0.03),
      i === 0 ? goldMat : whiteMat
    );
    foil.position.set(side * 0.45, 1.3 - i * 0.85, -0.22 * i);
    foil.rotation.z = side * (0.44 - i * 0.21);
    foil.rotation.y = side * 0.26;
    foil.castShadow = true;

    const strip = new THREE.Mesh(
      extrudeSym([[side * 0.3, 0.04], [side * (len * 0.82), 0.06], [side * (len * 0.78), -0.02], [side * 0.3, -0.02]], 0.21, 0.01),
      coreMat
    );
    strip.position.copy(foil.position);
    strip.rotation.copy(foil.rotation);
    group.add(foil, strip);
  }
  return group;
}
