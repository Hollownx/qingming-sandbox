import * as THREE from 'three';
import { RigidWorld } from '../physics/rigid';
import type { SectId } from '../types';
import { VfxSystem } from '../vfx/particles';
import { CultivationTerrain } from '../world/terrain';

interface VoidPurpleShot {
  group: THREE.Group;
  blueOrb: THREE.Mesh;
  redOrb: THREE.Mesh;
  purpleCore: THREE.Mesh;
  origin: THREE.Vector3;
  vel: THREE.Vector3;
  pos: THREE.Vector3;
  age: number;
  blastCooldown: number;
}

interface SingularityHole {
  group: THREE.Group;
  accretion: THREE.Mesh;
  pos: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface DomainZone {
  dome: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  center: THREE.Vector3;
  age: number;
  maxAge: number;
  strikeTimer: number;
}

interface CycloneTornado {
  group: THREE.Group;
  rings: THREE.Mesh[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * Eclipse Ultimate Cultivation Arts (inspired by Small Magic: Eclipse):
 * - Void Purple (虚式茈): dual blue/crimson orbs fuse into a piercing violet-white obliteration sphere
 * - Singularity (太初奇点): black hole + glowing accretion disk pulling & detonating rigid structures
 * - Domain Expansion (青冥领域): starry 36m dome raining space cleaves & cyan lightning
 * - Skyrim Cyclone (扶摇龙卷): 26m multi-ring whirlwind tossing debris skyward
 */
export class EclipseArts {
  private readonly purples: VoidPurpleShot[] = [];
  private readonly holes: SingularityHole[] = [];
  private domain: DomainZone | null = null;
  private readonly tornados: CycloneTornado[] = [];

  constructor(private scene: THREE.Scene) {}

  castVoidPurple(origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    const group = new THREE.Group();
    const blueOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    const redOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xff2a4b })
    );
    const purpleCore = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 22, 16),
      new THREE.MeshBasicMaterial({ color: 0xd8b4fe, transparent: true, opacity: 0.92 })
    );
    const innerHot = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    purpleCore.add(innerHot);
    purpleCore.visible = false;
    group.add(blueOrb, redOrb, purpleCore);

    const dir = aimPoint.clone().sub(origin).normalize();
    const start = origin.clone().addScaledVector(dir, 2.2);
    group.position.copy(start);
    this.scene.add(group);

    this.purples.push({
      group,
      blueOrb,
      redOrb,
      purpleCore,
      origin: start.clone(),
      vel: dir.multiplyScalar(42),
      pos: start,
      age: 0,
      blastCooldown: 0,
    });
  }

  castSingularity(target: THREE.Vector3): void {
    const group = new THREE.Group();
    const pos = target.clone().add(new THREE.Vector3(0, 4.2, 0));
    group.position.copy(pos);

    const horizon = new THREE.Mesh(
      new THREE.SphereGeometry(1.45, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x05030a })
    );
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.08, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const accretion = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 4.2, 40),
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    accretion.rotation.x = Math.PI * 0.42;
    group.add(horizon, rim, accretion);
    this.scene.add(group);

    this.holes.push({ group, accretion, pos, age: 0, maxAge: 3.6 });
  }

  toggleDomain(center: THREE.Vector3): boolean {
    if (this.domain) {
      this.scene.remove(this.domain.dome);
      this.domain.dome.geometry.dispose();
      this.domain.mat.dispose();
      this.domain = null;
      return false;
    }

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0.72 } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec2 grid = floor(vDir.xz * 48.0 + vDir.y * 24.0);
          float star = step(0.975, hash(grid)) * (0.6 + 0.4 * sin(uTime * 5.0 + vDir.x * 20.0));
          float ring = smoothstep(0.94, 0.99, sin(vDir.y * 42.0 - uTime * 2.0));
          vec3 col = vec3(0.05, 0.08, 0.22) + vec3(0.45, 0.72, 1.2) * (star + ring * 0.28);
          float horizonFade = smoothstep(-0.08, 0.16, vDir.y);
          gl_FragColor = vec4(col, uAlpha * horizonFade);
        }
      `,
    });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(36, 36, 24), mat);
    dome.position.set(center.x, center.y - 1.5, center.z);
    this.scene.add(dome);
    this.domain = { dome, mat, center: center.clone(), age: 0, maxAge: 9.0, strikeTimer: 0.3 };
    return true;
  }

  castTornado(origin: THREE.Vector3, aimPoint: THREE.Vector3): void {
    const group = new THREE.Group();
    const pos = origin.clone();
    pos.y = aimPoint.y;
    const dir = aimPoint.clone().sub(origin).setY(0).normalize();
    if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
    group.position.copy(pos);

    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const rad = 1.2 + Math.pow(t, 1.35) * 6.8;
      const rMesh = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.16 + t * 0.12, 6, 24),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x67e8f9 : 0xe0f2fe,
          transparent: true,
          opacity: 0.36 + (1 - t) * 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      rMesh.rotation.x = Math.PI * 0.5;
      rMesh.position.y = i * 2.15 + 0.8;
      group.add(rMesh);
      rings.push(rMesh);
    }
    this.scene.add(group);
    this.tornados.push({ group, rings, pos, vel: dir.multiplyScalar(11), age: 0, maxAge: 6.0 });
  }

  update(
    dt: number,
    elapsed: number,
    rigid: RigidWorld,
    terrain: CultivationTerrain,
    vfx: VfxSystem,
    onImpact: (pos: THREE.Vector3, colorHex: string, scale: number) => void,
    onBossHit?: (pos: THREE.Vector3, dmg: number, sect: SectId) => void,
    bossPos?: THREE.Vector3 | null
  ): void {
    // 1. Hollow Void Purple progression (0..0.38s orb fusion -> 0.38..2.6s piercing blast)
    for (let i = this.purples.length - 1; i >= 0; i--) {
      const p = this.purples[i];
      p.age += dt;
      if (p.age < 0.38) {
        const sep = (1 - p.age / 0.38) * 1.9;
        const spin = p.age * 16;
        p.blueOrb.position.set(Math.cos(spin) * sep, Math.sin(spin) * sep, 0);
        p.redOrb.position.set(-Math.cos(spin) * sep, -Math.sin(spin) * sep, 0);
      } else {
        if (!p.purpleCore.visible) {
          p.blueOrb.visible = false;
          p.redOrb.visible = false;
          p.purpleCore.visible = true;
          onImpact(p.pos, '#c084fc', 1.8);
        }
        p.pos.addScaledVector(p.vel, dt);
        p.group.position.copy(p.pos);
        p.blastCooldown -= dt;
        if (p.blastCooldown <= 0) {
          p.blastCooldown = 0.08;
          rigid.blast(p.pos, 7.5, 420, 0.75);
          terrain.digCrater(p.pos.x, p.pos.z, 3.2, 0.75);
          vfx.burst(p.pos, '#c084fc', 10, 12, 0.25);
          onBossHit?.(p.pos, 95, 'karma');
        }
      }
      if (p.age > 2.6) {
        this.scene.remove(p.group);
        this.purples.splice(i, 1);
      }
    }

    // 2. Singularity Black Hole gravitational pull + collapse blast
    for (let i = this.holes.length - 1; i >= 0; i--) {
      const h = this.holes[i];
      h.age += dt;
      h.accretion.rotation.z = elapsed * 4.2;
      h.group.scale.setScalar(1 + Math.sin(elapsed * 12) * 0.06);

      for (const b of rigid.bodies) {
        if (b.fixed) continue;
        const toHole = h.pos.clone().sub(b.pos);
        const d = toHole.length();
        if (d < 24 && d > 0.4) {
          b.asleep = false;
          const pull = (1 - d / 24) * 34 * dt;
          const dir = toHole.normalize();
          b.vel.addScaledVector(dir, pull);
          b.vel.x += -dir.z * 14 * dt;
          b.vel.z += dir.x * 14 * dt;
        }
      }

      if (h.age >= h.maxAge) {
        terrain.digCrater(h.pos.x, h.pos.z, 7.5, 1.8);
        rigid.blast(h.pos, 22, 650, 1.1);
        vfx.burst(h.pos, '#fb923c', 65, 22, 0.45);
        onImpact(h.pos, '#fb923c', 2.8);
        onBossHit?.(h.pos, 320, 'karma');
        this.scene.remove(h.group);
        this.holes.splice(i, 1);
      }
    }

    // 3. Domain Expansion automated rapid slashes & lightning
    if (this.domain) {
      const d = this.domain;
      d.age += dt;
      d.mat.uniforms.uTime.value = elapsed;
      const frac = d.age > d.maxAge - 1 ? Math.max(0, d.maxAge - d.age) : Math.min(1, d.age * 3);
      d.mat.uniforms.uAlpha.value = 0.68 * frac;
      d.strikeTimer -= dt;
      if (d.strikeTimer <= 0) {
        d.strikeTimer = 0.42;
        const target =
          bossPos && bossPos.distanceTo(d.center) < 34
            ? bossPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 4, (Math.random() - 0.5) * 3))
            : d.center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 24, 1.2, (Math.random() - 0.5) * 24));
        const n = new THREE.Vector3(Math.random() - 0.5, 0.6, Math.random() - 0.5).normalize();
        rigid.cleavePlane(target, n, 12);
        vfx.flashCleavePlane(target, n);
        onImpact(target, '#818cf8', 1.15);
        onBossHit?.(target, 75, 'sword');
      }
      if (d.age >= d.maxAge) {
        this.scene.remove(d.dome);
        d.dome.geometry.dispose();
        d.mat.dispose();
        this.domain = null;
      }
    }

    // 4. Skyrim Cyclone tornados tossing rigid debris
    for (let i = this.tornados.length - 1; i >= 0; i--) {
      const cy = this.tornados[i];
      cy.age += dt;
      cy.pos.addScaledVector(cy.vel, dt);
      cy.pos.y = terrain.heightAt(cy.pos.x, cy.pos.z);
      cy.group.position.copy(cy.pos);
      for (let r = 0; r < cy.rings.length; r++) {
        cy.rings[r].position.x = Math.sin(elapsed * 5 + r * 0.6) * (0.4 + r * 0.14);
        cy.rings[r].rotation.z = elapsed * 8 * (r % 2 === 0 ? 1 : -1);
      }

      for (const b of rigid.bodies) {
        if (b.fixed) continue;
        const dx = b.pos.x - cy.pos.x;
        const dz = b.pos.z - cy.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 13) {
          b.asleep = false;
          const k = 1 - d / 13;
          b.vel.y += 28 * k * dt;
          b.vel.x += (-dz / Math.max(0.5, d)) * 22 * k * dt;
          b.vel.z += (dx / Math.max(0.5, d)) * 22 * k * dt;
        }
      }
      onBossHit?.(cy.pos.clone().add(new THREE.Vector3(0, 5, 0)), 40 * dt, 'elements');
      if (cy.age >= cy.maxAge) {
        this.scene.remove(cy.group);
        this.tornados.splice(i, 1);
      }
    }
  }
}
