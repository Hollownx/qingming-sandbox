import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { QualityProfile } from './types';

export interface RenderRig {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  camera: THREE.PerspectiveCamera;
  sunLight: THREE.DirectionalLight;
}

export function createGoldenHourRenderRig(
  container: HTMLElement,
  scene: THREE.Scene,
  profile: QualityProfile
): RenderRig {
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.pixelRatio));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  container.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();

  scene.background = new THREE.Color('#86b4dc');
  scene.fog = new THREE.FogExp2('#9ebfe0', 0.0046);

  const camera = new THREE.PerspectiveCamera(62, w / h, 0.15, 320);
  scene.add(new THREE.HemisphereLight(0x98c2f0, 0x3b6324, 0.78));

  const sunLight = new THREE.DirectionalLight(0xffe2a8, 1.85);
  sunLight.position.set(-55, 34, -38);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 185;
  const d = 58;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  scene.add(sunLight);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.26, 0.25, 1.15);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  window.addEventListener('resize', () => {
    const rw = container.clientWidth || window.innerWidth;
    const rh = container.clientHeight || window.innerHeight;
    camera.aspect = rw / rh;
    camera.updateProjectionMatrix();
    renderer.setSize(rw, rh);
    composer.setSize(rw, rh);
    bloomPass.setSize(rw, rh);
  });

  return { renderer, composer, bloomPass, camera, sunLight };
}
