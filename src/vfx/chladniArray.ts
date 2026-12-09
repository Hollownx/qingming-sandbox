import * as THREE from 'three';
import type { SwordForm } from '../types';

const COUNT = 1400;

const MODES: Record<SwordForm, [number, number, number, string, number]> = {
  LOTUS: [3, 5, 2, '#34f5a5', 2.0],
  DRAGON: [2, 6, 3, '#38bdf8', 2.3],
  SHIELD: [4, 4, 4, '#f59e0b', 2.1],
  DAGENG: [6, 2, 5, '#fde047', 3.6],
  BEAM: [2, 7, 3, '#34f5a5', 1.85],
  CLEAVE: [5, 3, 2, '#e2e8f0', 2.6],
};

function chladniVal(x: number, y: number, z: number, n: number, m: number, l: number): number {
  const pi = Math.PI;
  const a = Math.cos(n * pi * x) * Math.cos(m * pi * y) * Math.cos(l * pi * z);
  const b = Math.cos(m * pi * x) * Math.cos(l * pi * y) * Math.cos(n * pi * z);
  return a - b;
}

/**
 * 3D Chladni Resonance Field (inspired by vibe-motion/3D-Chladni):
 * 1,400 GPU points migrate along the negative nodal gradient of a 3D standing wave
 * around the player/target, morphing organically across cultivation SwordForms.
 */
export class ChladniArray {
  private readonly points: THREE.Points;
  private readonly mat: THREE.ShaderMaterial;
  private readonly localPos = new Float32Array(COUNT * 3);
  private readonly worldPos = new Float32Array(COUNT * 3);
  private readonly vel = new Float32Array(COUNT * 3);
  private readonly posAttr: THREE.BufferAttribute;
  private curRadius = 4.6;
  private curColor = new THREE.Color('#34f5a5');
  private targetColor = new THREE.Color('#34f5a5');

  private curAlpha = 0;

  constructor(scene: THREE.Scene) {
    for (let i = 0; i < COUNT; i++) {
      this.localPos[i * 3 + 0] = (Math.random() - 0.5) * 1.6;
      this.localPos[i * 3 + 1] = (Math.random() - 0.5) * 1.6;
      this.localPos[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
    }

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.worldPos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);

    const phases = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) phases[i] = Math.random();
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: this.curColor },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        varying float vPhase;
        void main() {
          vPhase = aPhase;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(11.0 / max(1.0, -mv.z), 1.4, 4.2);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uAlpha;
        varying float vPhase;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(c, c);
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 5.2);
          float pulse = 0.72 + 0.28 * sin(uTime * 3.5 + vPhase * 18.0);
          vec3 col = mix(uColor, vec3(1.12), core * 0.6) * pulse;
          gl_FragColor = vec4(col, (1.0 - r2) * uAlpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(dt: number, elapsed: number, centerPos: THREE.Vector3, form: SwordForm): void {
    const wantAlpha = form === 'LOTUS' ? 0.0 : 0.56;
    this.curAlpha = THREE.MathUtils.lerp(this.curAlpha, wantAlpha, Math.min(1, dt * 6));
    this.mat.uniforms.uAlpha.value = this.curAlpha;
    this.points.visible = this.curAlpha > 0.015;
    if (!this.points.visible) return;

    const [n, m, l, hex, targetRad] = MODES[form];
    this.curRadius = THREE.MathUtils.lerp(this.curRadius, targetRad, Math.min(1, dt * 4));
    this.targetColor.set(hex);
    this.curColor.lerp(this.targetColor, Math.min(1, dt * 5));
    this.mat.uniforms.uTime.value = elapsed;

    const stepDt = Math.min(0.033, dt);
    const eps = 0.025;
    const rotA = elapsed * (form === 'DRAGON' ? 0.9 : 0.32);
    const cs = Math.cos(rotA);
    const sn = Math.sin(rotA);

    for (let i = 0; i < COUNT; i++) {
      const i3 = i * 3;
      let x = this.localPos[i3 + 0];
      let y = this.localPos[i3 + 1];
      let z = this.localPos[i3 + 2];

      const f0 = chladniVal(x, y, z, n, m, l);
      const dfdx = (chladniVal(x + eps, y, z, n, m, l) - f0) / eps;
      const dfdy = (chladniVal(x, y + eps, z, n, m, l) - f0) / eps;
      const dfdz = (chladniVal(x, y, z + eps, n, m, l) - f0) / eps;

      // Move toward nodal surface f = 0 with mild tangential swirl
      const forceScale = -f0 * 1.45;
      this.vel[i3 + 0] = this.vel[i3 + 0] * 0.88 + (dfdx * forceScale - z * 0.25) * stepDt;
      this.vel[i3 + 1] = this.vel[i3 + 1] * 0.88 + dfdy * forceScale * stepDt;
      this.vel[i3 + 2] = this.vel[i3 + 2] * 0.88 + (dfdz * forceScale + x * 0.25) * stepDt;

      x += this.vel[i3 + 0];
      y += this.vel[i3 + 1];
      z += this.vel[i3 + 2];

      // Respawn if drifted out of normalized [-1, 1] box
      if (Math.abs(x) > 1 || Math.abs(y) > 0.72 || Math.abs(z) > 1) {
        x = (Math.random() - 0.5) * 1.7;
        y = (Math.random() - 0.5) * 1.1;
        z = (Math.random() - 0.5) * 1.7;
        this.vel[i3 + 0] = 0;
        this.vel[i3 + 1] = 0;
        this.vel[i3 + 2] = 0;
      }

      this.localPos[i3 + 0] = x;
      this.localPos[i3 + 1] = y;
      this.localPos[i3 + 2] = z;

      const rx = x * cs - z * sn;
      const rz = x * sn + z * cs;
      this.worldPos[i3 + 0] = centerPos.x + rx * this.curRadius;
      this.worldPos[i3 + 1] = centerPos.y + 1.5 + y * (this.curRadius * 0.6);
      this.worldPos[i3 + 2] = centerPos.z + rz * this.curRadius;
    }

    this.posAttr.needsUpdate = true;
  }
}
