import * as THREE from 'three';
import { createMechaArmorTextures } from '../assets/proceduralTextures';

const TRAIL_SEGS = 18;

function extrudeSym(pts: [number, number][], depth: number, bevel = 0.015): THREE.ExtrudeGeometry {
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

/**
 * 3.2m Sculpted Cyber-Jade Immortal Flying Sword Mount (御剑飞行本命仙剑):
 * - Beveled broadsword blade + white-hot emerald core ridge + swept gold crossguard + under-blade rune ring
 * - Dual continuous 18-segment additive slipstream contrail ribbons trailing from wingtips
 */
export class FlightSwordMount {
  readonly root = new THREE.Group();
  private readonly swordGroup = new THREE.Group();
  private readonly haloRing: THREE.Mesh;
  private readonly coreMat: THREE.MeshStandardMaterial;
  private readonly ribbons: {
    mesh: THREE.Mesh;
    posAttr: THREE.BufferAttribute;
    history: THREE.Vector3[];
    emitter: THREE.Vector3;
  }[] = [];

  private appear = 0;
  private readonly tmpWorld = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene) {
    const tex = createMechaArmorTextures('#34f5a5', 'QM-01');
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.02,
      emissive: 0x10b981,
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.72,
      metalness: 0.88,
      roughness: 0.22,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe5b12e,
      metalness: 0.90,
      roughness: 0.20,
    });
    this.coreMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x2ee59d,
      emissiveIntensity: 1.05,
      metalness: 0.3,
      roughness: 0.16,
    });

    // Main 3.2m broadsword blade oriented along -Z (pointing forward)
    const blade = new THREE.Mesh(
      extrudeSym([[0, -2.0], [0.22, -1.25], [0.28, 0.95], [0.16, 1.15], [-0.16, 1.15], [-0.28, 0.95], [-0.22, -1.25]], 0.05, 0.015),
      bladeMat
    );
    blade.rotation.x = Math.PI * 0.5;
    blade.castShadow = true;

    const spineCore = new THREE.Mesh(
      extrudeSym([[0, -1.75], [0.075, -0.8], [0.09, 0.95], [-0.09, 0.95], [-0.075, -0.8]], 0.08, 0.008),
      this.coreMat
    );
    spineCore.rotation.x = Math.PI * 0.5;

    // Swept gold crossguard wings & cyber hilt
    const crossguard = new THREE.Mesh(
      extrudeSym([[0, 0.22], [0.68, -0.18], [0.78, -0.04], [0.28, 0.38], [-0.28, 0.38], [-0.78, -0.04], [-0.68, -0.18]], 0.09, 0.02),
      goldMat
    );
    crossguard.rotation.x = Math.PI * 0.5;
    crossguard.position.z = 0.92;

    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.55, 8), goldMat);
    hilt.rotation.x = Math.PI * 0.5;
    hilt.position.z = 1.25;
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), this.coreMat);
    pommel.position.z = 1.56;

    // Under-blade spinning propulsion halo
    this.haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.02, 8, 28), this.coreMat);
    this.haloRing.rotation.x = Math.PI * 0.5;
    this.haloRing.position.set(0, -0.08, 0.15);

    this.swordGroup.add(blade, spineCore, crossguard, hilt, pommel, this.haloRing);
    this.root.add(this.swordGroup);
    this.root.visible = false;
    scene.add(this.root);

    // Dual wingtip slipstream contrail ribbons
    for (const sx of [-0.72, 0.72]) {
      const verts = new Float32Array(TRAIL_SEGS * 2 * 3);
      const idx: number[] = [];
      for (let s = 0; s < TRAIL_SEGS - 1; s++) {
        const i0 = s * 2;
        idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(verts, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
      this.ribbons.push({
        mesh,
        posAttr,
        history: Array.from({ length: TRAIL_SEGS }, () => new THREE.Vector3()),
        emitter: new THREE.Vector3(sx, 0, 0.96),
      });
    }
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    yaw: number,
    vel: THREE.Vector3,
    isFlying: boolean,
    bank: number,
    accentHex: string
  ): void {
    const prevAppear = this.appear;
    this.appear = THREE.MathUtils.lerp(this.appear, isFlying ? 1 : 0, Math.min(1, dt * 10));
    const show = this.appear > 0.02;
    this.root.visible = show;

    if (!show) {
      for (const r of this.ribbons) r.mesh.visible = false;
      return;
    }

    this.coreMat.color.set(accentHex);
    this.coreMat.emissive.set(accentHex);

    const climbPitch = THREE.MathUtils.clamp(vel.y * 0.022, -0.35, 0.35);
    const hoverBob = Math.sin(elapsed * 2.8) * 0.05;
    this.root.position.set(playerPos.x, playerPos.y + 0.06 + hoverBob, playerPos.z);
    this.root.rotation.set(climbPitch, yaw, bank, 'YXZ');
    this.swordGroup.scale.setScalar(this.appear);
    this.haloRing.rotation.z = elapsed * 4.5;

    // Update contrail ribbons from crossguard tips in world space
    const justAppeared = prevAppear <= 0.05;
    for (const r of this.ribbons) {
      r.mesh.visible = isFlying || this.appear > 0.25;
      (r.mesh.material as THREE.MeshBasicMaterial).color.set(accentHex);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * this.appear;

      this.tmpWorld.copy(r.emitter).applyMatrix4(this.root.matrixWorld);
      if (justAppeared || r.history[0].distanceTo(this.tmpWorld) > 4.5) {
        for (const h of r.history) h.copy(this.tmpWorld);
      } else {
        r.history.pop();
        r.history.unshift(this.tmpWorld.clone());
      }

      const arr = r.posAttr.array as Float32Array;
      for (let s = 0; s < TRAIL_SEGS; s++) {
        const cur = r.history[s];
        const next = r.history[Math.min(TRAIL_SEGS - 1, s + 1)];
        this.tangent.copy(cur).sub(next);
        if (this.tangent.lengthSq() < 1e-6) this.tangent.set(0, 0, 1);
        this.side.crossVectors(this.tangent, this.upVec).normalize();
        const w = (1 - s / TRAIL_SEGS) * 0.075 * this.appear;
        const base = s * 6;
        arr[base + 0] = cur.x + this.side.x * w;
        arr[base + 1] = cur.y + this.side.y * w;
        arr[base + 2] = cur.z + this.side.z * w;
        arr[base + 3] = cur.x - this.side.x * w;
        arr[base + 4] = cur.y - this.side.y * w;
        arr[base + 5] = cur.z - this.side.z * w;
      }
      r.posAttr.needsUpdate = true;
    }
  }
}
