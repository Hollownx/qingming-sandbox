import * as THREE from 'three';

/** Smooth LatheGeometry anatomical female torso from pelvis (0) to collarbone (0.48) */
export function buildTorsoGeometry(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.01, -0.02),
    new THREE.Vector2(0.145, 0.02),
    new THREE.Vector2(0.155, 0.08), // pelvis flare
    new THREE.Vector2(0.108, 0.19), // slim waist
    new THREE.Vector2(0.142, 0.30), // ribcage
    new THREE.Vector2(0.152, 0.36), // chest contour
    new THREE.Vector2(0.125, 0.43), // upper torso
    new THREE.Vector2(0.056, 0.47), // neck base
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.scale(1.12, 1.0, 0.78);
  geo.computeVertexNormals();
  return geo;
}

/** Organic tapered limb profile rotated 360° around Y */
export function buildLimbLathe(profile: [number, number][], radialSegs = 16): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted anime head with tapered chin & jawline, U=0.5 aligned to -Z forward */
export function buildAnimeHeadGeometry(): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(0.148, 28, 22);
  geo.rotateY(Math.PI * 0.5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Slight cranial elongation & tapered lower jaw/chin facing -Z
    if (y < 0) {
      const t = Math.min(1, -y / 0.148);
      x *= 1 - 0.32 * t * t;
      z *= 1 - 0.16 * t;
      if (z < 0) z -= 0.016 * Math.sin(t * Math.PI);
    }
    y *= 1.08;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted chest armor plate + midriff corset using beveled ExtrudeGeometry */
export function buildArmorCorsetGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.14, 0.0);
  shape.quadraticCurveTo(-0.16, 0.14, -0.17, 0.28);
  shape.lineTo(-0.07, 0.34);
  shape.lineTo(0.0, 0.29);
  shape.lineTo(0.07, 0.34);
  shape.lineTo(0.17, 0.28);
  shape.quadraticCurveTo(0.16, 0.14, 0.14, 0.0);
  shape.quadraticCurveTo(0.0, 0.04, -0.14, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.014,
    bevelThickness: 0.014,
  });
  geo.translate(0, 0, -0.09);
  geo.computeVertexNormals();
  return geo;
}

/** Pleated asymmetrical battle skirt with sinusoidal fabric folds & scalloped hem */
export function buildPleatedSkirtGeometry(): THREE.BufferGeometry {
  const radialSegs = 48;
  const heightSegs = 10;
  const geo = new THREE.CylinderGeometry(0.145, 0.38, 0.48, radialSegs, heightSegs, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const v = 1 - (y + 0.24) / 0.48; // 0 top, 1 bottom
    const ang = Math.atan2(z, x);
    // Crisp vertical pleat ripples widening near hem
    const pleat = Math.sin(ang * 14) * 0.026 * v;
    // Asymmetric long rear coat-tail sweep toward +Z
    const tailDrop = Math.max(0, Math.sin(ang)) * 0.16 * v;
    const r = Math.hypot(x, z) || 0.001;
    const scale = (r + pleat) / r;
    x *= scale * 1.05;
    z *= scale * 0.92;
    y -= tailDrop;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Tapered S-curve hair lock along 3D spline */
export function buildHairStrandGeometry(
  curvePts: THREE.Vector3[],
  rStart = 0.036,
  rEnd = 0.005
): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const segs = 14;
  const radSegs = 7;
  const geo = new THREE.TubeGeometry(curve, segs, rStart, radSegs, false);
  const pos = geo.attributes.position;
  const ringStride = radSegs + 1;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const center = curve.getPointAt(t);
    const k = THREE.MathUtils.lerp(1, rEnd / rStart, Math.pow(t, 0.8));
    for (let j = 0; j < ringStride; j++) {
      const idx = s * ringStride + j;
      const vx = center.x + (pos.getX(idx) - center.x) * k;
      const vy = center.y + (pos.getY(idx) - center.y) * k;
      const vz = center.z + (pos.getZ(idx) - center.z) * k;
      pos.setXYZ(idx, vx, vy, vz);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Swept aerodynamic feather/wing foil using beveled ExtrudeGeometry */
export function buildWingFoilGeometry(length: number, chord: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(length * 0.45, chord * 0.8, length, chord * 0.15);
  shape.lineTo(length * 0.86, -chord * 0.25);
  shape.quadraticCurveTo(length * 0.35, -chord * 0.15, 0, -chord * 0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.006,
    bevelThickness: 0.006,
  });
  geo.translate(0, 0, -0.008);
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted gauntlet forearm shell + sleek cyber heeled boot */
export function buildGauntletShellGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.075, 0);
  shape.lineTo(-0.09, -0.18);
  shape.lineTo(-0.055, -0.34);
  shape.lineTo(0.055, -0.34);
  shape.lineTo(0.09, -0.18);
  shape.lineTo(0.075, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.012,
    bevelThickness: 0.012,
  });
  geo.translate(0, 0, -0.065);
  geo.computeVertexNormals();
  return geo;
}

/** Sleek faceted crown tiara blade */
export function buildTiaraBladeGeometry(height: number, width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width * 0.5, 0);
  shape.lineTo(-width * 0.18, height * 0.65);
  shape.lineTo(0, height);
  shape.lineTo(width * 0.18, height * 0.65);
  shape.lineTo(width * 0.5, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 1,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });
  geo.translate(0, 0, -0.006);
  geo.computeVertexNormals();
  return geo;
}
