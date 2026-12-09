import * as THREE from 'three';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
  size0: number;
  size1: number;
  grav: number;
  color: THREE.Color;
}

/**
 * 统一 GPU 粒子与地面符文光环管理器
 */
export class VfxSystem {
  private particles: Particle[] = [];
  private instMesh: THREE.InstancedMesh;
  private maxCount: number;
  private dummy = new THREE.Object3D();

  // 地面八卦光环
  readonly sigilRing: THREE.Mesh;
  private sigilMat: THREE.ShaderMaterial;

  // 空间斩高亮剑痕线
  private cleaveLineMesh: THREE.Mesh;

  constructor(scene: THREE.Scene, maxParticles = 900) {
    this.maxCount = maxParticles;
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.instMesh = new THREE.InstancedMesh(geo, mat, this.maxCount);
    this.instMesh.frustumCulled = false;
    this.instMesh.count = 0;
    scene.add(this.instMesh);

    // 地面法阵
    this.sigilMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#34f5a5') },
        uAlpha: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uAlpha;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x);
          float ring1 = 1.0 - smoothstep(0.01, 0.03, abs(r - 0.92));
          float ring2 = 1.0 - smoothstep(0.01, 0.025, abs(r - 0.68));
          float ring3 = 1.0 - smoothstep(0.01, 0.02, abs(r - 0.35));
          float ticks = step(0.68, r) * step(r, 0.92) * smoothstep(0.55, 0.9, sin(a * 8.0 + uTime * 1.4));
          float poly = 1.0 - smoothstep(0.01, 0.03, abs(r - 0.52 / max(0.35, cos(mod(a - uTime * 0.7, 1.5708) - 0.7854))));
          float glow = (ring1 + ring2 * 0.8 + ring3 * 0.7 + ticks * 0.6 + poly * 0.65);
          gl_FragColor = vec4(uColor * 1.6, min(1.0, glow) * uAlpha);
        }
      `,
    });
    const ringGeo = new THREE.PlaneGeometry(1, 1);
    ringGeo.rotateX(-Math.PI / 2);
    this.sigilRing = new THREE.Mesh(ringGeo, this.sigilMat);
    this.sigilRing.visible = false;
    scene.add(this.sigilRing);

    // 一剑断山空间光带
    const slashGeo = new THREE.PlaneGeometry(40, 0.28);
    const slashMat = new THREE.MeshBasicMaterial({
      color: 0xfff3cf,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.cleaveLineMesh = new THREE.Mesh(slashGeo, slashMat);
    this.cleaveLineMesh.visible = false;
    scene.add(this.cleaveLineMesh);
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    colorHex: string | number,
    life = 0.8,
    size0 = 0.25,
    size1 = 0.04,
    grav = -4
  ): void {
    if (this.particles.length >= this.maxCount) return;
    this.particles.push({
      x, y, z, vx, vy, vz,
      life: 0, maxLife: life,
      size0, size1, grav,
      color: new THREE.Color(colorHex),
    });
  }

  burst(pos: THREE.Vector3, colorHex: string | number, count: number, speed = 9, size = 0.35): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 0.9 + 0.1;
      const sp = (0.35 + Math.random() * 0.85) * speed;
      this.spawn(
        pos.x + (Math.random() - 0.5) * 0.4,
        pos.y + Math.random() * 0.4,
        pos.z + (Math.random() - 0.5) * 0.4,
        Math.cos(a) * sp * (1 - up * 0.5),
        up * sp,
        Math.sin(a) * sp * (1 - up * 0.5),
        colorHex,
        0.45 + Math.random() * 0.6,
        size,
        0.02,
        -9.5
      );
    }
  }

  showSigil(pos: THREE.Vector3, radius: number, colorHex: string, alpha: number): void {
    if (alpha <= 0.02) {
      this.sigilRing.visible = false;
      return;
    }
    this.sigilRing.visible = true;
    this.sigilRing.position.set(pos.x, pos.y + 0.14, pos.z);
    this.sigilRing.scale.set(radius * 2, 1, radius * 2);
    this.sigilMat.uniforms.uColor.value.set(colorHex);
    this.sigilMat.uniforms.uAlpha.value = alpha;
  }

  flashCleavePlane(center: THREE.Vector3, normal: THREE.Vector3): void {
    this.cleaveLineMesh.visible = true;
    this.cleaveLineMesh.position.copy(center);
    const target = center.clone().add(normal);
    this.cleaveLineMesh.lookAt(target);
    this.cleaveLineMesh.rotateX(Math.PI / 2);
    (this.cleaveLineMesh.material as THREE.MeshBasicMaterial).opacity = 1.0;
  }

  update(dt: number, elapsed: number): void {
    this.sigilMat.uniforms.uTime.value = elapsed;

    const cMat = this.cleaveLineMesh.material as THREE.MeshBasicMaterial;
    if (cMat.opacity > 0.01) {
      cMat.opacity = Math.max(0, cMat.opacity - dt * 1.4);
      if (cMat.opacity <= 0.01) this.cleaveLineMesh.visible = false;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    const n = this.particles.length;
    this.instMesh.count = n;
    for (let i = 0; i < n; i++) {
      const p = this.particles[i];
      const t = p.life / p.maxLife;
      const sz = p.size0 + (p.size1 - p.size0) * t;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.setScalar(sz);
      this.dummy.rotation.set(t * 4, t * 3, 0);
      this.dummy.updateMatrix();
      this.instMesh.setMatrixAt(i, this.dummy.matrix);
      this.instMesh.setColorAt(i, p.color);
    }
    this.instMesh.instanceMatrix.needsUpdate = true;
    if (this.instMesh.instanceColor) this.instMesh.instanceColor.needsUpdate = true;
  }
}
