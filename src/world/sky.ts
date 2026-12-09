import * as THREE from 'three';

const PETAL_COUNT = 220;

export class CyberSkyAtmosphere {
  readonly group = new THREE.Group();
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly haloGroup = new THREE.Group();
  private readonly petals: THREE.InstancedMesh;
  private readonly petalData: Float32Array;
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    // Sunlit azure sky dome with crisp clouds & sun glare (for Bloom + Cyber Mecha mood)
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 zenith = vec3(0.03, 0.08, 0.19);
          vec3 mid = vec3(0.09, 0.20, 0.36);
          vec3 horizon = vec3(0.24, 0.38, 0.52);
          vec3 sky = mix(horizon, mid, pow(h, 0.55));
          sky = mix(sky, zenith, pow(h, 1.35));

          // Controlled twilight clouds (capped below Bloom threshold)
          if (dir.y > 0.03) {
            vec2 uv = dir.xz / (dir.y + 0.18) * 1.15 + vec2(uTime * 0.008, uTime * 0.004);
            float c = fbm(uv * 2.1);
            float cloud = smoothstep(0.50, 0.78, c) * smoothstep(0.03, 0.22, dir.y);
            sky = mix(sky, vec3(0.46, 0.56, 0.68), cloud * 0.55);
          }

          // Subtle sunset horizon rim & crisp non-blooming corona
          float sunDot = max(dot(dir, uSunDir), 0.0);
          sky += vec3(0.24, 0.36, 0.52) * pow(sunDot, 10.0) * 0.42;
          sky += vec3(0.55, 0.46, 0.35) * pow(sunDot, 160.0) * 0.75;
          sky = min(sky, vec3(0.86));

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 20), this.skyMat);
    this.group.add(skyDome);

    // Floating cyber-bagua halo high in the sky
    this.haloGroup.position.set(0, 56, -42);
    this.haloGroup.rotation.x = Math.PI * 0.36;
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(26, 0.22, 10, 64),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.9,
        roughness: 0.15,
        emissive: 0x2ee59d,
        emissiveIntensity: 0.55,
      })
    );
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(19, 0.14, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })
    );
    this.haloGroup.add(outerRing, innerRing);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const pylon = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 3.6, 0.35),
        new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          metalness: 0.85,
          roughness: 0.2,
          emissive: i % 2 === 0 ? 0xf59e0b : 0x2ee59d,
          emissiveIntensity: 0.7,
        })
      );
      pylon.position.set(Math.cos(angle) * 22.5, Math.sin(angle) * 22.5, 0);
      pylon.rotation.z = angle + Math.PI * 0.5;
      this.haloGroup.add(pylon);
    }
    this.group.add(this.haloGroup);

    // Distant Gothic / Cyber-Immortal silhouette spires along the horizon
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.6,
      roughness: 0.35,
    });
    const spireCount = 14;
    for (let i = 0; i < spireCount; i++) {
      const a = (i / spireCount) * Math.PI * 2 + 0.17;
      const r = 104 + (i % 3) * 14;
      const h = 24 + (i % 4) * 9;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6 + (i % 2), h, 4), spireMat);
      spire.position.set(Math.cos(a) * r, h * 0.45 - 2, Math.sin(a) * r);
      spire.rotation.y = a;
      this.group.add(spire);
    }

    // Drifting white petals / luminous feathers across the battlefield
    const petalGeo = new THREE.PlaneGeometry(0.24, 0.12);
    const petalMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    this.petals = new THREE.InstancedMesh(petalGeo, petalMat, PETAL_COUNT);
    this.petals.frustumCulled = false;
    this.petalData = new Float32Array(PETAL_COUNT * 4);
    for (let i = 0; i < PETAL_COUNT; i++) {
      this.petalData[i * 4 + 0] = (Math.random() - 0.5) * 90;
      this.petalData[i * 4 + 1] = 1 + Math.random() * 26;
      this.petalData[i * 4 + 2] = (Math.random() - 0.5) * 90;
      this.petalData[i * 4 + 3] = Math.random() * Math.PI * 2;
    }
    this.group.add(this.petals);

    scene.add(this.group);
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.skyMat.uniforms.uTime.value = elapsed;
    this.haloGroup.rotation.z = elapsed * 0.08;

    for (let i = 0; i < PETAL_COUNT; i++) {
      const idx = i * 4;
      let px = this.petalData[idx + 0] + Math.sin(elapsed * 0.9 + this.petalData[idx + 3]) * dt * 1.4 + dt * 1.2;
      let py = this.petalData[idx + 1] - dt * (0.75 + (i % 5) * 0.12);
      let pz = this.petalData[idx + 2] + Math.cos(elapsed * 0.7 + this.petalData[idx + 3]) * dt * 1.1;

      if (py < 0.3 || Math.abs(px - playerPos.x) > 55 || Math.abs(pz - playerPos.z) > 55) {
        px = playerPos.x + (Math.random() - 0.5) * 75;
        py = 14 + Math.random() * 18;
        pz = playerPos.z + (Math.random() - 0.5) * 75;
      }
      this.petalData[idx + 0] = px;
      this.petalData[idx + 1] = py;
      this.petalData[idx + 2] = pz;

      this.dummy.position.set(px, py, pz);
      this.dummy.rotation.set(
        elapsed * 1.8 + this.petalData[idx + 3],
        elapsed * 1.3 + i,
        elapsed * 0.9
      );
      this.dummy.scale.setScalar(0.8 + (i % 3) * 0.35);
      this.dummy.updateMatrix();
      this.petals.setMatrixAt(i, this.dummy.matrix);
    }
    this.petals.instanceMatrix.needsUpdate = true;
  }
}
