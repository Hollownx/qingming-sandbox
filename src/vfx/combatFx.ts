import * as THREE from 'three';

interface ImpactRing {
  core: THREE.Mesh;
  ring: THREE.Mesh;
  smoke: THREE.Mesh;
  age: number;
  maxAge: number;
  scale: number;
}

/**
 * Impact flashes: a white-hot core that peaks in 0.12 s, a horizontal shockwave ring
 * in the caster's colour, and a dust veil that rises and fades.
 */
export class CombatFx {
  private readonly impacts: ImpactRing[] = [];

  constructor(private scene: THREE.Scene) {}

  spawnImpact(pos: THREE.Vector3, factionHex: string, scale = 1.0): void {
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.85 * scale, 14, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    core.position.copy(pos);

    const ringGeo = new THREE.RingGeometry(0.45 * scale, 0.92 * scale, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: factionHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    ring.position.copy(pos).add(new THREE.Vector3(0, 0.16, 0));

    const smoke = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.1 * scale, 1),
      new THREE.MeshBasicMaterial({
        color: 0xd6cbb5,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    smoke.position.copy(pos);

    this.scene.add(core, ring, smoke);
    this.impacts.push({ core, ring, smoke, age: 0, maxAge: 0.58, scale });
  }

  update(dt: number): void {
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
