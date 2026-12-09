import * as THREE from 'three';

const MOTE_COUNT = 260;

/**
 * Painterly Ghibli × Xianxia Sky Dome, Layered Alpine/Karst Ranges,
 * 5 Floating Sky Islands & Golden-Jade Spirit Motes.
 */
export class CyberSkyAtmosphere {
  readonly group = new THREE.Group();
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly haloGroup = new THREE.Group();
  private readonly islands: { group: THREE.Group; baseY: number; phase: number }[] = [];
  private readonly motes: THREE.InstancedMesh;
  private readonly moteData: Float32Array;
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(-0.68, 0.28, -0.68).normalize() },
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
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                     mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.04; a *= 0.5; }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);

          vec3 zenith = vec3(0.15, 0.38, 0.74);
          vec3 mid = vec3(0.40, 0.64, 0.90);
          vec3 horizon = vec3(0.76, 0.85, 0.94);
          vec3 sky = mix(horizon, mid, pow(h, 0.50));
          sky = mix(sky, zenith, pow(h, 1.28));

          float sunDot = max(dot(dir, uSunDir), 0.0);
          sky += vec3(0.32, 0.22, 0.10) * pow(sunDot, 4.0) * smoothstep(0.65, 0.0, h);
          sky += vec3(0.42, 0.35, 0.20) * pow(sunDot, 64.0);

          if (dir.y > 0.03) {
            vec2 uv = dir.xz / (dir.y + 0.22) * 0.92 + vec2(uTime * 0.004, uTime * 0.002);
            float c = fbm(uv * 2.0);
            float cloud = smoothstep(0.49, 0.79, c) * smoothstep(0.03, 0.22, dir.y);
            vec3 cloudCol = mix(vec3(0.90, 0.93, 0.97), vec3(0.98, 0.91, 0.80), pow(sunDot, 2.5));
            sky = mix(sky, cloudCol, cloud * 0.72);
          }

          // Multi-layered fBM Karst & Alpine Ranges (replaces rigid flat triangle)
          float az = atan(dir.x, -dir.z);
          float farPeak = 0.14 + 0.11 * fbm(vec2(az * 3.8 + 2.1, 1.3)) + 0.045 * sin(az * 6.0 + 0.4);
          float midPeak = 0.08 + 0.075 * fbm(vec2(az * 5.6 + 9.4, 3.7)) + 0.028 * cos(az * 8.0);
          float nearHill = 0.045 + 0.04 * fbm(vec2(az * 7.2 + 15.0, 6.2));

          if (dir.y < farPeak && dir.y > -0.05) {
            float elev = clamp((dir.y - 0.04) / max(0.02, farPeak - 0.04), 0.0, 1.0);
            vec3 ridgeCol = mix(vec3(0.50, 0.62, 0.78), vec3(0.84, 0.88, 0.94), smoothstep(0.58, 0.96, elev));
            sky = mix(ridgeCol, sky, smoothstep(0.22, 0.01, dir.y) * 0.45);
          }
          if (dir.y < midPeak && dir.y > -0.05) {
            float elev = clamp(dir.y / max(0.02, midPeak), 0.0, 1.0);
            vec3 midCol = mix(vec3(0.32, 0.47, 0.62), vec3(0.46, 0.60, 0.74), elev);
            sky = mix(midCol, sky, smoothstep(0.14, 0.0, dir.y) * 0.40);
          }
          if (dir.y < nearHill && dir.y > -0.05) {
            vec3 hillCol = mix(vec3(0.24, 0.44, 0.40), vec3(0.36, 0.56, 0.48), clamp(dir.y * 8.0, 0.0, 1.0));
            sky = mix(hillCol, sky, 0.25);
          }

          sky = min(sky, vec3(0.93));
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(265, 36, 22), this.skyMat));

    // Faint Celestial Bagua Sky Halo
    this.haloGroup.position.set(0, 68, -68);
    this.haloGroup.rotation.x = Math.PI * 0.36;
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(26, 0.16, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.28 })
    );
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(19, 0.11, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.24 })
    );
    this.haloGroup.add(outerRing, innerRing);
    this.group.add(this.haloGroup);

    // 5 Sculpted Floating Xianxia Sky Islands in the distance
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, flatShading: true });
    const turfMat = new THREE.MeshStandardMaterial({ color: 0x3b8c47, roughness: 0.78 });
    const mistMat = new THREE.MeshBasicMaterial({ color: 0x99f6e4, transparent: true, opacity: 0.26, side: THREE.DoubleSide });
    const spots: [number, number, number, number][] = [
      [-58, 38, -72, 1.2],
      [62, 42, -78, 1.35],
      [-86, 48, -32, 0.95],
      [82, 36, -24, 0.9],
      [0, 54, -96, 1.55],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [ix, iy, iz, sc] = spots[i];
      const ig = new THREE.Group();
      ig.position.set(ix, iy, iz);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(8.2 * sc, 13 * sc, 7), rockMat);
      cone.rotation.x = Math.PI;
      cone.position.y = -6.5 * sc;
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(8.4 * sc, 7.8 * sc, 1.4 * sc, 9), turfMat);
      const mist = new THREE.Mesh(new THREE.RingGeometry(9.2 * sc, 10.1 * sc, 32), mistMat);
      mist.rotation.x = -Math.PI / 2;
      mist.position.y = 0.6 * sc;
      ig.add(cone, topCap, mist);
      this.group.add(ig);
      this.islands.push({ group: ig, baseY: iy, phase: i * 1.4 });
    }

    // Spirit Fireflies
    this.motes = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.06, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.88 }),
      MOTE_COUNT
    );
    this.motes.frustumCulled = false;
    this.moteData = new Float32Array(MOTE_COUNT * 4);
    for (let i = 0; i < MOTE_COUNT; i++) {
      this.moteData[i * 4 + 0] = (Math.random() - 0.5) * 90;
      this.moteData[i * 4 + 1] = 0.6 + Math.random() * 9.0;
      this.moteData[i * 4 + 2] = (Math.random() - 0.5) * 90;
      this.moteData[i * 4 + 3] = Math.random() * Math.PI * 2;
    }
    this.group.add(this.motes);
    scene.add(this.group);
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.skyMat.uniforms.uTime.value = elapsed;
    this.haloGroup.rotation.z = elapsed * 0.05;
    for (const isl of this.islands) {
      isl.group.position.y = isl.baseY + Math.sin(elapsed * 0.45 + isl.phase) * 1.4;
      isl.group.rotation.y += dt * 0.03;
    }

    for (let i = 0; i < MOTE_COUNT; i++) {
      const idx = i * 4;
      const phase = this.moteData[idx + 3];
      let px = this.moteData[idx + 0] + Math.sin(elapsed * 0.55 + phase) * dt * 0.9;
      let py = this.moteData[idx + 1] + Math.cos(elapsed * 0.85 + phase * 1.3) * dt * 0.45;
      let pz = this.moteData[idx + 2] + Math.cos(elapsed * 0.48 + phase) * dt * 0.9;
      if (Math.abs(px - playerPos.x) > 50 || Math.abs(pz - playerPos.z) > 50) {
        px = playerPos.x + (Math.random() - 0.5) * 80;
        py = 0.8 + Math.random() * 8.0;
        pz = playerPos.z + (Math.random() - 0.5) * 80;
      }
      this.moteData[idx + 0] = px;
      this.moteData[idx + 1] = py;
      this.moteData[idx + 2] = pz;
      const pulse = 0.55 + 0.55 * Math.sin(elapsed * 2.4 + phase * 3.0);
      this.dummy.position.set(px, py, pz);
      this.dummy.rotation.set(elapsed + phase, elapsed * 0.7, 0);
      this.dummy.scale.setScalar(pulse);
      this.dummy.updateMatrix();
      this.motes.setMatrixAt(i, this.dummy.matrix);
    }
    this.motes.instanceMatrix.needsUpdate = true;
  }
}
