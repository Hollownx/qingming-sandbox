import * as THREE from 'three';

const TEX_SIZE = 1024;
const SEAL_GLYPHS = ['乾', '坤', '震', '巽', '坎', '离', '艮', '兑', '剑', '雷', '炎', '霜'];
const TRIGRAMS: [number, number, number][] = [
  [1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1],
  [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0],
];

let outerBaguaTex: THREE.CanvasTexture | null = null;
let innerHexTex: THREE.CanvasTexture | null = null;

function makeRuneTex(draw: (ctx: CanvasRenderingContext2D, c: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx, TEX_SIZE * 0.5);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getOuterBaguaTexture(): THREE.CanvasTexture {
  if (outerBaguaTex) return outerBaguaTex;
  outerBaguaTex = makeRuneTex((ctx, c) => {
    const rings: [number, number, number[]][] = [
      [482, 5, []],
      [462, 2.5, [14, 10]],
      [406, 4.5, []],
      [338, 3.2, []],
      [284, 2.2, [8, 8]],
    ];
    for (const [r, lw, dash] of rings) {
      ctx.lineWidth = lw;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 48 degree ticks around outer circumference
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r0 = i % 4 === 0 ? 446 : 454;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
      ctx.lineTo(c + Math.cos(a) * 462, c + Math.sin(a) * 462);
      ctx.stroke();
    }

    // 12-petal sacred lotus rim
    ctx.lineWidth = 2.8;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -406);
      ctx.quadraticCurveTo(32, -438, 0, -458);
      ctx.quadraticCurveTo(-32, -438, 0, -406);
      ctx.stroke();
      ctx.restore();
    }

    // 8 Bagua Trigrams at 45° intervals
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bars = TRIGRAMS[i];
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a);
      ctx.lineWidth = 5.5;
      for (let b = 0; b < 3; b++) {
        const y = -384 + b * 14;
        if (bars[b] === 1) {
          ctx.beginPath();
          ctx.moveTo(-26, y);
          ctx.lineTo(26, y);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(-26, y);
          ctx.lineTo(-6, y);
          ctx.moveTo(6, y);
          ctx.lineTo(26, y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 12 ancient cultivation seal glyphs
    ctx.font = 'bold 34px "KaiTi", "STKaiti", "Songti SC", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      ctx.save();
      ctx.translate(c + Math.cos(a) * 310, c + Math.sin(a) * 310);
      ctx.rotate(a + Math.PI * 0.5);
      ctx.fillText(SEAL_GLYPHS[i], 0, 0);
      ctx.restore();
    }
  });
  return outerBaguaTex;
}

function getInnerHexagramTexture(): THREE.CanvasTexture {
  if (innerHexTex) return innerHexTex;
  innerHexTex = makeRuneTex((ctx, c) => {
    const drawTriangle = (radius: number, rotOffset: number, lw: number) => {
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = rotOffset + (i / 3) * Math.PI * 2;
        const x = c + Math.cos(a) * radius;
        const y = c + Math.sin(a) * radius;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    };

    // Double-stroke Sacred Hexagram (六芒星)
    const R = 360;
    drawTriangle(R, -Math.PI * 0.5, 6.5);
    drawTriangle(R, Math.PI * 0.5, 6.5);
    drawTriangle(R - 22, -Math.PI * 0.5, 2.5);
    drawTriangle(R - 22, Math.PI * 0.5, 2.5);

    // Circumscribed & inner hexagram rings
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(c, c, R * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // 6 orbital vertex star-nodes with ringed mini-circles
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * 0.5 + (i / 6) * Math.PI * 2;
      const vx = c + Math.cos(a) * R;
      const vy = c + Math.sin(a) * R;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(vx, vy, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(vx, vy, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center sacred core star
    ctx.lineWidth = 2.6;
    drawTriangle(88, -Math.PI * 0.5, 2.6);
    drawTriangle(88, Math.PI * 0.5, 2.6);
    ctx.beginPath();
    ctx.arc(c, c, 24, 0, Math.PI * 2);
    ctx.stroke();
  });
  return innerHexTex;
}

function makeArrayMaterial(tex: THREE.CanvasTexture, hex: string, boost = 1.38): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uMap: { value: tex },
      uColor: { value: new THREE.Color(hex) },
      uAlpha: { value: 0 },
      uTime: { value: 0 },
      uBoost: { value: boost },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uTime;
      uniform float uBoost;
      varying vec2 vUv;

      void main() {
        float mask = texture2D(uMap, vUv).r;
        if (mask < 0.03) discard;
        float r = length(vUv - 0.5) * 2.0;
        float pulse = 0.82 + 0.25 * sin(r * 18.0 - uTime * 4.2);
        vec3 col = mix(uColor, vec3(1.25), mask * 0.35) * uBoost * pulse;
        gl_FragColor = vec4(col, mask * uAlpha);
      }
    `,
  });
}

class FormationPair {
  readonly group = new THREE.Group();
  readonly outerMat: THREE.ShaderMaterial;
  readonly innerMat: THREE.ShaderMaterial;
  private readonly outerMesh: THREE.Mesh;
  private readonly innerMesh: THREE.Mesh;

  constructor(outerHex: string, innerHex: string, horizontal: boolean) {
    const plane = new THREE.PlaneGeometry(2, 2);
    this.outerMat = makeArrayMaterial(getOuterBaguaTexture(), outerHex);
    this.innerMat = makeArrayMaterial(getInnerHexagramTexture(), innerHex, 1.48);

    this.outerMesh = new THREE.Mesh(plane, this.outerMat);
    this.innerMesh = new THREE.Mesh(plane, this.innerMat);
    if (horizontal) {
      this.outerMesh.rotation.x = -Math.PI * 0.5;
      this.innerMesh.rotation.x = -Math.PI * 0.5;
      this.innerMesh.position.y = 0.025;
    } else {
      this.innerMesh.position.z = 0.04;
    }
    this.group.add(this.outerMesh, this.innerMesh);
  }

  updateLook(elapsed: number, rotSpeed: number, alpha: number, radius: number, outerHex?: string, innerHex?: string): void {
    this.group.visible = alpha > 0.015;
    if (!this.group.visible) return;
    this.group.scale.setScalar(radius);
    this.outerMat.uniforms.uTime.value = elapsed;
    this.innerMat.uniforms.uTime.value = elapsed;
    this.outerMat.uniforms.uAlpha.value = alpha;
    this.innerMat.uniforms.uAlpha.value = alpha;
    if (outerHex) this.outerMat.uniforms.uColor.value.set(outerHex);
    if (innerHex) this.innerMat.uniforms.uColor.value.set(innerHex);

    const aOut = elapsed * rotSpeed;
    const aIn = -elapsed * rotSpeed * 1.45;
    if (this.outerMesh.rotation.x < -0.5) {
      this.outerMesh.rotation.z = aOut;
      this.innerMesh.rotation.z = aIn;
    } else {
      this.outerMesh.rotation.z = aOut;
      this.innerMesh.rotation.z = aIn;
    }
  }
}

interface BurstFormation {
  pair: FormationPair;
  age: number;
  maxAge: number;
  targetRadius: number;
}

/**
 * Multi-layer Xianxia Hexagram (六芒星) + Bagua (八卦篆文) Formation System:
 * - footArray: luminous maiden ground seal + rising vertical rune light veil
 * - castArray: vertical floating front Hexagram seal facing aimPoint during casts/gestures
 * - bossArray: Pioneer-01 crimson-gold sanctuary formation
 * - burstArrays: pooled impact ground seals spawned on beams, cleaves, lightning & explosions
 */
export class MagicArraySystem {
  private readonly footArray: FormationPair;
  private readonly castArray: FormationPair;
  private readonly bossArray: FormationPair;
  private readonly veilMesh: THREE.Mesh;
  private readonly veilMat: THREE.ShaderMaterial;
  private readonly bursts: BurstFormation[] = [];

  private footRadius = 2.35;
  private footAlpha = 0.62;
  private castScale = 0;
  private castAlpha = 0;
  private readonly tmpDir = new THREE.Vector3();

  constructor(private scene: THREE.Scene) {
    this.footArray = new FormationPair('#34f5a5', '#67e8f9', true);
    this.castArray = new FormationPair('#67e8f9', '#fde047', false);
    this.bossArray = new FormationPair('#ff3b5c', '#fbbf24', true);

    this.veilMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color('#34f5a5') },
        uAlpha: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uAlpha; uniform float uTime; varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.12, vUv.y);
          float pillars = 0.45 + 0.55 * sin(vUv.x * 37.699 + uTime * 2.5);
          gl_FragColor = vec4(uColor * 1.2, fade * pillars * uAlpha * 0.42);
        }
      `,
    });
    const veilGeo = new THREE.CylinderGeometry(1, 1, 2.8, 32, 1, true);
    veilGeo.translate(0, 1.4, 0);
    this.veilMesh = new THREE.Mesh(veilGeo, this.veilMat);
    this.veilMesh.visible = false;

    scene.add(this.footArray.group, this.castArray.group, this.bossArray.group, this.veilMesh);
  }

  spawnBurst(pos: THREE.Vector3, radius: number, colorHex: string, duration = 1.35): void {
    if (this.bursts.length > 10) return;
    const pair = new FormationPair(colorHex, '#fde68a', true);
    pair.group.position.set(pos.x, pos.y + 0.12, pos.z);
    this.scene.add(pair.group);
    this.bursts.push({ pair, age: 0, maxAge: duration, targetRadius: radius });
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    aimPoint: THREE.Vector3,
    isCasting: boolean,
    accentHex: string,
    bossPos: THREE.Vector3 | null
  ): void {
    // 1. Foot ground formation + rising rune veil
    this.footRadius = THREE.MathUtils.lerp(this.footRadius, isCasting ? 3.7 : 2.35, Math.min(1, dt * 6));
    this.footAlpha = THREE.MathUtils.lerp(this.footAlpha, isCasting ? 0.94 : 0.64, Math.min(1, dt * 6));
    this.footArray.group.position.set(playerPos.x, playerPos.y + 0.09, playerPos.z);
    this.footArray.updateLook(elapsed, isCasting ? 0.85 : 0.35, this.footAlpha, this.footRadius, accentHex, '#a5f3fc');

    const wantVeil = isCasting ? 1 : 0;
    const curVeil = THREE.MathUtils.lerp(this.veilMat.uniforms.uAlpha.value, wantVeil, Math.min(1, dt * 7));
    this.veilMat.uniforms.uAlpha.value = curVeil;
    this.veilMat.uniforms.uTime.value = elapsed;
    this.veilMat.uniforms.uColor.value.set(accentHex);
    this.veilMesh.visible = curVeil > 0.02;
    if (this.veilMesh.visible) {
      this.veilMesh.position.set(playerPos.x, playerPos.y + 0.08, playerPos.z);
      this.veilMesh.scale.set(this.footRadius * 0.82, 1, this.footRadius * 0.82);
    }

    // 2. Vertical floating front Cast-Seal Hexagram
    this.castScale = THREE.MathUtils.lerp(this.castScale, isCasting ? 1.95 : 0.05, Math.min(1, dt * 10));
    this.castAlpha = THREE.MathUtils.lerp(this.castAlpha, isCasting ? 0.94 : 0, Math.min(1, dt * 10));
    this.tmpDir.copy(aimPoint).sub(playerPos).setY(0);
    if (this.tmpDir.lengthSq() < 1e-4) this.tmpDir.set(0, 0, -1);
    this.tmpDir.normalize();
    this.castArray.group.position
      .copy(playerPos)
      .add(new THREE.Vector3(0, 1.48, 0))
      .addScaledVector(this.tmpDir, 1.45);
    this.castArray.group.lookAt(aimPoint);
    this.castArray.updateLook(elapsed, 1.25, this.castAlpha, this.castScale, accentHex, '#fde68a');

    // 3. Pioneer-01 Crimson-Gold Sanctuary Hexagram
    if (bossPos) {
      this.bossArray.group.position.set(bossPos.x, bossPos.y + 0.14, bossPos.z);
      this.bossArray.updateLook(elapsed, 0.28, 0.78, 7.8, '#ff3b5c', '#fbbf24');
    } else {
      this.bossArray.group.visible = false;
    }

    // 4. Pooled burst formations
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const t = b.age / b.maxAge;
      if (t >= 1) {
        this.scene.remove(b.pair.group);
        this.bursts.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - Math.min(1, t * 2.4), 3);
      const fade = t < 0.65 ? 0.95 : (1 - t) / 0.35;
      b.pair.updateLook(elapsed, 1.6, fade * 0.92, THREE.MathUtils.lerp(0.6, b.targetRadius, easeOut));
    }
  }
}
