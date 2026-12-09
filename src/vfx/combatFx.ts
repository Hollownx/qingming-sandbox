import * as THREE from 'three';

const RIBBON_COUNT = 12;
const RIBBON_SEGS = 14;

interface ImpactRing {
  core: THREE.Mesh;
  ring: THREE.Mesh;
  smoke: THREE.Mesh;
  age: number;
  maxAge: number;
  scale: number;
}

/**
 * High-contrast Xianxia Combat VFX (inspired by xianxia-fight-seedance & threejs-boids):
 * 1. 12 tapered sword energy ribbons with white-hot core spine & fading tail
 * 2. 4-layer impact flashes: 0.1s HDR white-hot sphere + radial shockwave ring + expanding smoke veil
 */
export class CombatFx {
  private readonly ribbons: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    history: THREE.Vector3[];
    posAttr: THREE.BufferAttribute;
  }[] = [];
  private readonly impacts: ImpactRing[] = [];
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly tangent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    for (let r = 0; r < RIBBON_COUNT; r++) {
      const verts = new Float32Array(RIBBON_SEGS * 2 * 3);
      const uvs = new Float32Array(RIBBON_SEGS * 2 * 2);
      const indices: number[] = [];
      for (let s = 0; s < RIBBON_SEGS; s++) {
        const u = s / (RIBBON_SEGS - 1);
        uvs[s * 4 + 0] = u;
        uvs[s * 4 + 1] = 0;
        uvs[s * 4 + 2] = u;
        uvs[s * 4 + 3] = 1;
        if (s < RIBBON_SEGS - 1) {
          const i0 = s * 2;
          indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
        }
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(verts, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);

      const mat = new THREE.MeshBasicMaterial({
        color: r % 4 === 0 ? 0xe0f2fe : 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);

      const history = Array.from({ length: RIBBON_SEGS }, () => new THREE.Vector3());
      this.ribbons.push({ mesh, mat, history, posAttr });
    }
  }

  /**
   * 4-layer impact explosion:
   * Layer 1: HDR white-hot core flash sphere (0.12s crisp peak)
   * Layer 2: Horizontal expanding faction-colored shockwave ring
   * Layer 3: Expanding translucent dust/smoke veil
   */
  spawnImpact(pos: THREE.Vector3, factionHex: string, scale = 1.0): void {
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.85 * scale, 14, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
      })
    );
    core.position.copy(pos);

    const ringGeo = new THREE.RingGeometry(0.45 * scale, 0.92 * scale, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: factionHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.copy(pos).add(new THREE.Vector3(0, 0.16, 0));

    const smoke = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.1 * scale, 1),
      new THREE.MeshBasicMaterial({
        color: 0x1e293b,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    smoke.position.copy(pos);

    this.scene.add(core, ring, smoke);
    this.impacts.push({ core, ring, smoke, age: 0, maxAge: 0.58, scale });
  }

  update(dt: number, leadPositions: THREE.Vector3[], ribbonHex: string, showRibbons = true): void {
    const count = Math.min(RIBBON_COUNT, leadPositions.length);
    for (let r = 0; r < count; r++) {
      const rb = this.ribbons[r];
      const lead = leadPositions[r];
      rb.mesh.visible = showRibbons;
      rb.mat.color.set(r % 4 === 0 ? '#bae6fd' : ribbonHex);
      if (rb.history[0].distanceTo(lead) > 1.8 || !showRibbons) {
        for (const h of rb.history) h.copy(lead);
      } else {
        rb.history.pop();
        rb.history.unshift(lead.clone());
      }
      if (!showRibbons) continue;

      const arr = rb.posAttr.array as Float32Array;
      for (let s = 0; s < RIBBON_SEGS; s++) {
        const cur = rb.history[s];
        const next = rb.history[Math.min(RIBBON_SEGS - 1, s + 1)];
        this.tangent.copy(cur).sub(next);
        if (this.tangent.lengthSq() < 1e-6) this.tangent.set(0, 0, 1);
        this.side.crossVectors(this.tangent, this.upVec).normalize();
        const width = (1 - s / RIBBON_SEGS) * 0.085;

        const base = s * 6;
        arr[base + 0] = cur.x + this.side.x * width;
        arr[base + 1] = cur.y + this.side.y * width;
        arr[base + 2] = cur.z + this.side.z * width;
        arr[base + 3] = cur.x - this.side.x * width;
        arr[base + 4] = cur.y - this.side.y * width;
        arr[base + 5] = cur.z - this.side.z * width;
      }
      rb.posAttr.needsUpdate = true;
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const im = this.impacts[i];
      im.age += dt;
      const t = im.age / im.maxAge;
      if (t >= 1) {
        this.scene.remove(im.core, im.ring, im.smoke);
        im.core.geometry.dispose();
        im.ring.geometry.dispose();
        im.smoke.geometry.dispose();
        this.impacts.splice(i, 1);
        continue;
      }

      // 0.12s white-hot peak then quick fade
      const coreFade = Math.max(0, 1 - im.age / 0.16);
      im.core.scale.setScalar(1 + im.age * 7);
      (im.core.material as THREE.MeshBasicMaterial).opacity = coreFade;

      im.ring.scale.setScalar(1 + t * 8.5 * im.scale);
      (im.ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;

      im.smoke.scale.setScalar(1 + t * 3.4);
      im.smoke.position.y += dt * 1.6;
      (im.smoke.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.42;
    }
  }
}
