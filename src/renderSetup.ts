import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { QualityProfile } from './types';
import type { GrassField } from './world/grass';
import type { FoliageWorld } from './world/foliage';
import type { StructureRenderer } from './world/structures';

export interface RenderRig {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  camera: THREE.PerspectiveCamera;
}

export interface QualityTargets {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  grass: GrassField;
  foliage: FoliageWorld;
  structures: StructureRenderer;
  scene: THREE.Scene;
}

interface RigState {
  container: HTMLElement;
  sun: THREE.DirectionalLight;
  /** What was last applied, so re-applying an unchanged profile costs nothing. */
  applied: { w: number; h: number; ratio: number; samples: number; shadow: number } | null;
  /** Whether this driver can multisample the target format; probed once. */
  msaa: boolean | null;
  floatTargets: boolean;
}

/** A drawing buffer past this is where GPUs start dropping the WebGL context. */
const MAX_PIXELS = 2560 * 1440;

/**
 * Some drivers advertise float colour buffers but cannot multisample them. An
 * incomplete framebuffer draws nothing at all — a black canvas with no error —
 * so ask the driver for one and see whether it comes back complete.
 */
function multisampledTargetWorks(renderer: THREE.WebGLRenderer, samples: number, float: boolean): boolean {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  if (typeof gl.renderbufferStorageMultisample !== 'function' || samples < 2) return samples < 2;
  const buffer = gl.createRenderbuffer();
  const frame = gl.createFramebuffer();
  if (!buffer || !frame) return false;
  gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, float ? gl.RGBA16F : gl.RGBA8, 4, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, buffer);
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  gl.deleteFramebuffer(frame);
  gl.deleteRenderbuffer(buffer);
  renderer.resetState();
  return complete;
}

/** How often the shadow map is redrawn, counted in scene renders. */
interface ShadowTick {
  every: number;
  frame: number;
}

const rigStates = new WeakMap<THREE.WebGLRenderer, RigState>();
const shadowTicks = new WeakMap<THREE.Scene, ShadowTick>();

function findShadowLight(scene: THREE.Scene): THREE.DirectionalLight | null {
  const lights: THREE.DirectionalLight[] = [];
  scene.traverse((o) => {
    if ((o as THREE.DirectionalLight).isDirectionalLight === true && o.castShadow) lights.push(o as THREE.DirectionalLight);
  });
  return lights[0] ?? null;
}

/**
 * Shadows are expensive, so a profile can ask for them every Nth frame. The
 * renderer only redraws them when told to, and the scene tells it — chained
 * onto whatever `onBeforeRender` the scene already had.
 */
function installShadowTick(scene: THREE.Scene): ShadowTick {
  const existing = shadowTicks.get(scene);
  if (existing) return existing;

  const tick: ShadowTick = { every: 1, frame: 0 };
  const prev = scene.onBeforeRender;
  scene.onBeforeRender = (...args: Parameters<THREE.Object3D['onBeforeRender']>): void => {
    prev.apply(scene, args);
    tick.frame += 1;
    if (tick.every > 1 && tick.frame % tick.every === 0) args[0].shadowMap.needsUpdate = true;
  };
  shadowTicks.set(scene, tick);
  return tick;
}

function applyRenderQuality(
  profile: QualityProfile,
  renderer: THREE.WebGLRenderer,
  composer: EffectComposer,
  sun: THREE.DirectionalLight | null,
  container: HTMLElement,
  opts?: { multisampling?: boolean },
): void {
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;

  let ratio = Math.min(window.devicePixelRatio || 1, profile.ratio) * profile.scale;
  const pixels = w * h * ratio * ratio;
  if (pixels > MAX_PIXELS) ratio *= Math.sqrt(MAX_PIXELS / pixels);
  const state = rigStates.get(renderer);
  if (state && state.msaa === null) {
    state.msaa = multisampledTargetWorks(renderer, Math.min(profile.samples, renderer.capabilities.maxSamples), state.floatTargets);
  }
  const wanted = Math.min(profile.samples, renderer.capabilities.maxSamples);
  const samples = opts?.multisampling === false || (state && state.msaa === false) ? 0 : wanted;
  const same =
    state?.applied !== null &&
    state?.applied !== undefined &&
    state.applied.w === w &&
    state.applied.h === h &&
    state.applied.ratio === ratio &&
    state.applied.samples === samples &&
    state.applied.shadow === profile.shadow;
  if (state) state.applied = { w, h, ratio, samples, shadow: profile.shadow };
  // Re-allocating the targets and the shadow map on every call is how a mode
  // change or a reset ends up churning GPU memory; only do it when something moved.
  if (same) return;

  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h);
  composer.setPixelRatio(ratio);
  composer.setSize(w, h);

  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    if (target.samples !== samples) {
      target.samples = samples;
      target.dispose(); // re-allocated with the new sample count on the next frame
    }
  }

  if (sun && sun.shadow.mapSize.x !== profile.shadow) {
    sun.shadow.mapSize.set(profile.shadow, profile.shadow);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
}

export function createGoldenHourRenderRig(
  container: HTMLElement,
  scene: THREE.Scene,
  profile: QualityProfile,
  opts?: { multisampling?: boolean }
): RenderRig {
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setSize(w, h);
  // Half-float colour buffers are what the tone-mapped pipeline wants; a GPU that
  // cannot render to them would give a black frame, so fall back to 8-bit targets.
  const floatTargets =
    renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  container.appendChild(renderer.domElement);

  if (floatTargets) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.22;
    pmrem.dispose();
  }

  scene.background = new THREE.Color('#86b4dc');
  scene.fog = new THREE.FogExp2('#9ebfe0', 0.0046);

  const camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 320);
  scene.add(new THREE.HemisphereLight(0x98c2f0, 0x3b6324, 0.78));

  const sunLight = new THREE.DirectionalLight(0xffe2a8, 1.85);
  sunLight.position.set(-55, 34, -38);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(profile.shadow, profile.shadow);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 185;
  const d = 58;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  scene.add(sunLight);

  const wantedSamples = Math.min(profile.samples, renderer.capabilities.maxSamples);
  const msaa = opts?.multisampling === false ? false : multisampledTargetWorks(renderer, wantedSamples, floatTargets);
  const target = new THREE.WebGLRenderTarget(w, h, {
    type: floatTargets ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: msaa ? wantedSamples : 0,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.26, 0.25, 1.15);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  rigStates.set(renderer, { container, sun: sunLight, applied: null, msaa, floatTargets });
  installShadowTick(scene);
  applyRenderQuality(profile, renderer, composer, sunLight, container);

  window.addEventListener('resize', () => {
    const rw = container.clientWidth || window.innerWidth;
    const rh = container.clientHeight || window.innerHeight;
    camera.aspect = rw / rh;
    camera.updateProjectionMatrix();
    renderer.setSize(rw, rh);
    composer.setSize(rw, rh);
  });

  return { renderer, composer, bloomPass, camera };
}

/** Apply a profile to a live scene (called on boot and whenever Settings changes quality). */
export function applyQualityProfile(
  profile: QualityProfile,
  t: QualityTargets,
  opts?: { multisampling?: boolean },
): void {
  const state = rigStates.get(t.renderer);
  const sun = state?.sun ?? findShadowLight(t.scene);
  const container = state?.container ?? t.renderer.domElement.parentElement ?? document.body;
  applyRenderQuality(profile, t.renderer, t.composer, sun, container, opts);

  const tick = installShadowTick(t.scene);
  tick.every = Math.max(1, Math.round(profile.shadowEvery));
  t.renderer.shadowMap.autoUpdate = tick.every <= 1;
  t.renderer.shadowMap.needsUpdate = true;

  t.grass.setQuality(profile);
  t.foliage.setQuality(profile);
  t.structures.setVisible(profile.buildings > 0);
}
