import * as THREE from 'three';

const MOTE_COUNT = 180;

/**
 * Golden-Hour Painted Sky Dome + Misty Sacred Peak + Subtle Golden Spirit Motes
 * (Inspired by Small Magic's painted meadow atmospheric depth, zero bloom blowout)
 */
export class CyberSkyAtmosphere {
  readonly group = new THREE.Group();
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly haloGroup = new THREE.Group();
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

          // Ghibli golden-hour azure-to-cream horizon gradient
          vec3 zenith = vec3(0.18, 0.40, 0.72);
          vec3 mid = vec3(0.42, 0.62, 0.87);
          vec3 horizon = vec3(0.73, 0.83, 0.92);
          vec3 sky = mix(horizon, mid, pow(h, 0.52));
          sky = mix(sky, zenith, pow(h, 1.32));

          // Low golden-hour sun warmth along western horizon
          float sunDot = max(dot(dir, uSunDir), 0.0);
          sky += vec3(0.28, 0.21, 0.10) * pow(sunDot, 4.0) * smoothstep(0.6, 0.0, h);
          sky += vec3(0.45, 0.38, 0.24) * pow(sunDot, 80.0);

          // Soft sunlit cumulus clouds
          if (dir.y > 0.04) {
            vec2 uv = dir.xz / (dir.y + 0.22) * 0.95 + vec2(uTime * 0.004, uTime * 0.002);
            float c = fbm(uv * 1.9);
            float cloud = smoothstep(0.52, 0.80, c) * smoothstep(0.04, 0.24, dir.y);
            vec3 cloudCol = mix(vec3(0.86, 0.89, 0.94), vec3(0.95, 0.91, 0.84), pow(sunDot, 3.0));
            sky = mix(sky, cloudCol, cloud * 0.62);
          }

          // Painterly distant Sacred Peak + layered atmospheric mountain ridges (north horizon -Z)
          float az = atan(dir.x, -dir.z);
          float ridge1 = 0.075 + 0.035 * sin(az * 3.0 + 0.6) + 0.018 * sin(az * 9.0);
          // Towering sacred peak rising gently at azimuth ~ 0.22 (just right of center)
          float peakDist = abs(az - 0.20);
          float sacredPeak = max(0.0, 0.34 - peakDist * 0.72) + 0.014 * fbm(vec2(az * 18.0, h * 12.0));
          float mHeight = max(ridge1, sacredPeak);
          if (dir.y < mHeight && dir.y > -0.05) {
            float elev = clamp((dir.y - 0.02) / max(0.01, mHeight - 0.02), 0.0, 1.0);
            float sunSide = smoothstep(-0.15, 0.35, sin(az * 14.0) * 0.2 + (dir.x - 0.15) * -1.2);
            vec3 mtnBase = mix(vec3(0.44, 0.56, 0.70), vec3(0.60, 0.70, 0.81), sunSide * 0.65);
            // Soft snow/mist crown near summit
            vec3 mtnCol = mix(mtnBase, vec3(0.76, 0.83, 0.91), smoothstep(0.55, 0.98, elev));
            // Atmospheric horizon haze blend
            float haze = smoothstep(0.28, 0.01, dir.y);
            sky = mix(mtnCol, sky * 0.96 + vec3(0.03), haze * 0.55);
          }

          // Strictly capped luminance so sky never triggers Bloom
          sky = min(sky, vec3(0.92));
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(265, 36, 22), this.skyMat);
    this.group.add(skyDome);

    // Subtle faint high-altitude cyber-bagua ring (adds Xianxia silhouette without cluttering)
    this.haloGroup.position.set(0, 62, -54);
    this.haloGroup.rotation.x = Math.PI * 0.38;
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(24, 0.16, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.26 })
    );
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(17.5, 0.10, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.22 })
    );
    this.haloGroup.add(outerRing, innerRing);
    this.group.add(this.haloGroup);

    // Warm golden floating spirit motes / fireflies across the meadow
    const moteGeo = new THREE.OctahedronGeometry(0.065, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.85,
    });
    this.motes = new THREE.InstancedMesh(moteGeo, moteMat, MOTE_COUNT);
    this.motes.frustumCulled = false;
    this.moteData = new Float32Array(MOTE_COUNT * 4);
    for (let i = 0; i < MOTE_COUNT; i++) {
      this.moteData[i * 4 + 0] = (Math.random() - 0.5) * 85;
      this.moteData[i * 4 + 1] = 0.6 + Math.random() * 8.5;
      this.moteData[i * 4 + 2] = (Math.random() - 0.5) * 85;
      this.moteData[i * 4 + 3] = Math.random() * Math.PI * 2;
    }
    this.group.add(this.motes);

    scene.add(this.group);
  }

  update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    this.skyMat.uniforms.uTime.value = elapsed;
    this.haloGroup.rotation.z = elapsed * 0.05;

    for (let i = 0; i < MOTE_COUNT; i++) {
      const idx = i * 4;
      const phase = this.moteData[idx + 3];
      let px = this.moteData[idx + 0] + Math.sin(elapsed * 0.55 + phase) * dt * 0.9;
      let py = this.moteData[idx + 1] + Math.cos(elapsed * 0.85 + phase * 1.3) * dt * 0.45;
      let pz = this.moteData[idx + 2] + Math.cos(elapsed * 0.48 + phase) * dt * 0.9;

      if (Math.abs(px - playerPos.x) > 48 || Math.abs(pz - playerPos.z) > 48) {
        px = playerPos.x + (Math.random() - 0.5) * 76;
        py = 0.8 + Math.random() * 7.5;
        pz = playerPos.z + (Math.random() - 0.5) * 76;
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
