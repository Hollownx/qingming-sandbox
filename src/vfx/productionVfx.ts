import * as THREE from 'three';

const SPARK_COUNT = 260;

interface SparkParticle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
  maxLife: number;
}

interface ForwardWave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

let holoTexCache: THREE.CanvasTexture | null = null;

function getHoloReticleTexture(): THREE.CanvasTexture {
  if (holoTexCache) return holoTexCache;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const mid = S * 0.5;

  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';

  // Segmented outer target arcs (ProductionCrate Sci-Fi HUD style)
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI * 0.5 + 0.18;
    const a1 = (i + 1) * Math.PI * 0.5 - 0.18;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(mid, mid, 430, a0, a1);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(mid, mid, 392, a0 + 0.08, a1 - 0.08);
    ctx.stroke();
  }

  // Degree sweep ticks & radial crosshair ticks
  ctx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 316 : 332;
    ctx.beginPath();
    ctx.moveTo(mid + Math.cos(a) * r0, mid + Math.sin(a) * r0);
    ctx.lineTo(mid + Math.cos(a) * 348, mid + Math.sin(a) * 348);
    ctx.stroke();
  }

  // Corner lock brackets
  const B = 240;
  ctx.lineWidth = 5;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(mid + sx * B, mid + sy * (B - 48));
    ctx.lineTo(mid + sx * B, mid + sy * B);
    ctx.lineTo(mid + sx * (B - 48), mid + sy * B);
    ctx.stroke();
  }

  // Crisp reticle center ticks (leave center clear)
  ctx.lineWidth = 3;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.beginPath();
    ctx.moveTo(mid + dx * 42, mid + dy * 42);
    ctx.lineTo(mid + dx * 106, mid + dy * 106);
    ctx.stroke();
  }

  // Telemetry readout label & gauge bar
  ctx.font = 'bold 26px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LOCK // PIONEER-01', mid, mid - 304);
  ctx.font = '600 18px ui-monospace, Consolas, monospace';
  ctx.fillText('TARGET ACQUIRED · CORE SCAN', mid, mid + 324);
  for (let k = 0; k < 8; k++) {
    ctx.fillRect(mid - 110 + k * 28, mid + 342, 20, 8);
  }

  holoTexCache = new THREE.CanvasTexture(c);
  holoTexCache.colorSpace = THREE.NoColorSpace;
  holoTexCache.needsUpdate = true;
  return holoTexCache;
}

/**
 * ProductionCrate Visual-Graphics Inspired Real-Time WebGL VFX Suite:
 * 1. World-Tracked Sci-Fi Hologram Lock-On Reticle over Pioneer-01
 * 2. Procedural GLSL Hexagonal Honeycomb Force Field Dome
 * 3. Tangential Spark-Spitting Eldritch Portal Emitter
 * 4. Recursive Midpoint-Displaced Super Lightning Hand Arcs
 * 5. Forward-Facing Shockwave Rings launched along attack vectors
 */
export class ProductionVfx {
  private readonly holoGroup = new THREE.Group();
  private readonly holoMesh: THREE.Mesh;
  private readonly holoMat: THREE.ShaderMaterial;

  private readonly forceField: THREE.Mesh;
  private readonly forceMat: THREE.ShaderMaterial;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: SparkParticle[] = [];
  private readonly sparkDummy = new THREE.Object3D();

  private readonly arcLines: THREE.LineSegments;
  private readonly arcPos = new Float32Array(256 * 3);
  private arcTimer = 0;

  private readonly waves: ForwardWave[] = [];
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpHand = new THREE.Vector3();
  private readonly tmpSeal = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    // 1. Sci-Fi Hologram Lock-On Reticle
    this.holoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMap: { value: getHoloReticleTexture() },
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#38bdf8') },
        uAlpha: { value: 0.72 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float m = texture2D(uMap, vUv).r;
          if (m < 0.04) discard;
          float scan = 0.78 + 0.22 * sin(vUv.y * 140.0 - uTime * 9.0);
          gl_FragColor = vec4(uColor * 1.25 * scan, m * uAlpha);
        }
      `,
    });
    this.holoMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), this.holoMat);
    this.holoGroup.add(this.holoMesh);
    this.holoGroup.visible = false;
    scene.add(this.holoGroup);

    // 2. Hexagonal Honeycomb Energy Force Field Dome
    this.forceMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uColor: { value: new THREE.Color('#f59e0b') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNorm;
        varying vec3 vView;
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNorm = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uColor;
        varying vec3 vNorm;
        varying vec3 vView;
        varying vec3 vLocal;

        float hexDist(vec2 p) {
          p = abs(p);
          return max(dot(p, normalize(vec2(1.0, 1.73205))), p.x);
        }
        float hexGrid(vec2 uv) {
          vec2 r = vec2(1.0, 1.73205);
          vec2 h = r * 0.5;
          vec2 a = mod(uv, r) - h;
          vec2 b = mod(uv - h, r) - h;
          vec2 gv = dot(a, a) < dot(b, b) ? a : b;
          return smoothstep(0.38, 0.48, hexDist(gv));
        }

        void main() {
          float fresnel = pow(1.0 - abs(dot(normalize(vNorm), normalize(vView))), 2.2);
          float phi = atan(vLocal.z, vLocal.x);
          float hex = hexGrid(vec2(phi * 3.8, vLocal.y * 4.4));
          float scan = smoothstep(0.65, 1.0, sin(vLocal.y * 5.0 - uTime * 6.0));
          float intensity = clamp(fresnel * 0.9 + hex * (0.45 + scan * 0.55), 0.0, 1.0);
          gl_FragColor = vec4(mix(uColor, vec3(1.25), hex * 0.35), intensity * uAlpha);
        }
      `,
    });
    this.forceField = new THREE.Mesh(new THREE.SphereGeometry(1.42, 32, 24), this.forceMat);
    this.forceField.visible = false;
    scene.add(this.forceField);

    // 3. Tangential Spark-Spitting Portal Streak Emitter
    const sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.42);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_COUNT);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.count = 0;
    scene.add(this.sparkMesh);

    // 4. Super Lightning Jagged Hand Arcs
    const arcGeo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.arcPos, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    arcGeo.setAttribute('position', attr);
    this.arcLines = new THREE.LineSegments(
      arcGeo,
      new THREE.LineBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending })
    );
    this.arcLines.frustumCulled = false;
    this.arcLines.visible = false;
    scene.add(this.arcLines);
  }

  /** Forward-facing shockwave rings launched perpendicular to beam/attack trajectory */
  spawnForwardWave(origin: THREE.Vector3, target: THREE.Vector3, colorHex: string): void {
    const dir = target.clone().sub(origin);
    if (dir.lengthSq() < 0.01) dir.set(0, 0, -1);
    dir.normalize();

    for (let i = 0; i < 2; i++) {
      if (this.waves.length >= 16) break;
      const ringGeo = new THREE.RingGeometry(0.45, 0.72, 28);
      const mat = new THREE.MeshBasicMaterial({
        color: i === 0 ? '#ffffff' : colorHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.copy(origin).addScaledVector(dir, 0.9 + i * 0.75);
      mesh.lookAt(target);
      this.scene.add(mesh);
      this.waves.push({
        mesh,
        mat,
        vel: dir.clone().multiplyScalar(28 + i * 8),
        age: 0,
        maxAge: 0.42 + i * 0.08,
      });
    }
  }

  private emitPortalSpark(cx: number, cy: number, cz: number, vx: number, vy: number, vz: number): void {
    if (this.sparks.length >= SPARK_COUNT) return;
    this.sparks.push({ x: cx, y: cy, z: cz, vx, vy, vz, life: 0, maxLife: 0.32 + Math.random() * 0.35 });
  }

  private rebuildLightningArcs(): void {
    let ptr = 0;
    const addBolt = (a: THREE.Vector3, b: THREE.Vector3, jitter: number, segs: number) => {
      const prev = a.clone();
      for (let s = 1; s <= segs && ptr + 6 <= this.arcPos.length; s++) {
        const t = s / segs;
        const next = a.clone().lerp(b, t);
        if (s < segs) {
          next.x += (Math.random() - 0.5) * jitter;
          next.y += (Math.random() - 0.5) * jitter;
          next.z += (Math.random() - 0.5) * jitter;
        }
        this.arcPos[ptr++] = prev.x; this.arcPos[ptr++] = prev.y; this.arcPos[ptr++] = prev.z;
        this.arcPos[ptr++] = next.x; this.arcPos[ptr++] = next.y; this.arcPos[ptr++] = next.z;
        prev.copy(next);
      }
    };

    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + Math.random() * 0.8;
      const rim = this.tmpSeal.clone().addScaledVector(this.tmpSide, Math.cos(ang) * 1.1).addScaledVector(this.tmpUp, Math.sin(ang) * 1.1);
      addBolt(this.tmpHand, rim, 0.32, 6);
    }
    while (ptr < this.arcPos.length) this.arcPos[ptr++] = 0;
    (this.arcLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    aimPoint: THREE.Vector3,
    isCasting: boolean,
    isShielding: boolean,
    accentHex: string,
    bossPos: THREE.Vector3 | null
  ): void {
    // 1. Update Sci-Fi Hologram Lock-On Reticle over Pioneer-01
    if (bossPos) {
      this.holoGroup.visible = true;
      this.holoGroup.position.set(bossPos.x, bossPos.y + 6.9, bossPos.z);
      this.holoGroup.lookAt(camera.position);
      this.holoMesh.rotation.z = Math.sin(elapsed * 0.7) * 0.16;
      this.holoMat.uniforms.uTime.value = elapsed;
    } else {
      this.holoGroup.visible = false;
    }

    // 2. Update Hexagonal Force Field Dome
    const wantShield = isShielding ? 0.88 : 0;
    const curShield = THREE.MathUtils.lerp(this.forceMat.uniforms.uAlpha.value, wantShield, Math.min(1, dt * 10));
    this.forceMat.uniforms.uAlpha.value = curShield;
    this.forceMat.uniforms.uTime.value = elapsed;
    this.forceMat.uniforms.uColor.value.set(isShielding ? '#f59e0b' : accentHex);
    this.forceField.visible = curShield > 0.02;
    if (this.forceField.visible) {
      this.forceField.position.set(playerPos.x, playerPos.y + 1.12, playerPos.z);
    }

    // Compute hand & vertical Cast-Seal centers
    this.tmpDir.copy(aimPoint).sub(playerPos).setY(0);
    if (this.tmpDir.lengthSq() < 1e-4) this.tmpDir.set(0, 0, -1);
    this.tmpDir.normalize();
    this.tmpSide.crossVectors(this.tmpDir, this.tmpUp).normalize();
    this.tmpHand.copy(playerPos).add(new THREE.Vector3(0, 1.32, 0)).addScaledVector(this.tmpSide, 0.35);
    this.tmpSeal.copy(playerPos).add(new THREE.Vector3(0, 1.48, 0)).addScaledVector(this.tmpDir, 1.45);

    // 3. Emit tangential portal sparks along Cast-Seal (when casting) and gentle rim sparks on foot array
    if (isCasting) {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        const rad = 1.45 + Math.random() * 0.25;
        const p = this.tmpSeal.clone().addScaledVector(this.tmpSide, Math.cos(a) * rad).addScaledVector(this.tmpUp, Math.sin(a) * rad);
        const tangent = this.tmpSide.clone().multiplyScalar(-Math.sin(a)).addScaledVector(this.tmpUp, Math.cos(a));
        const sp = 5.5 + Math.random() * 4.5;
        this.emitPortalSpark(p.x, p.y, p.z, tangent.x * sp + this.tmpDir.x * 2, tangent.y * sp + 1.5, tangent.z * sp + this.tmpDir.z * 2);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sparks[i] = this.sparks[this.sparks.length - 1];
        this.sparks.pop();
        continue;
      }
      s.vy -= 9.8 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
    }
    this.sparkMesh.count = this.sparks.length;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      const fade = 1 - s.life / s.maxLife;
      this.sparkDummy.position.set(s.x, s.y, s.z);
      this.sparkDummy.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz);
      this.sparkDummy.scale.set(fade, fade, 0.6 + fade * 1.4);
      this.sparkDummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.sparkDummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 4. Super Lightning crackling hand-to-seal arcs when casting
    this.arcLines.visible = isCasting;
    if (isCasting) {
      this.arcTimer -= dt;
      if (this.arcTimer <= 0) {
        this.arcTimer = 0.045;
        this.rebuildLightningArcs();
      }
    }

    // 5. Forward-facing Shockwave Rings
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const t = w.age / w.maxAge;
      if (t >= 1) {
        this.scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        w.mat.dispose();
        this.waves.splice(i, 1);
        continue;
      }
      w.mesh.position.addScaledVector(w.vel, dt);
      w.mesh.scale.setScalar(1 + t * 5.2);
      w.mat.opacity = (1 - t) * 0.85;
    }
  }
}
