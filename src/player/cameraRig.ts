import * as THREE from 'three';
import type { FrameInput } from '../input/controller';
import type { CameraMode } from '../types';
import { CultivationTerrain, WATER_LEVEL } from '../world/terrain';

export interface PlayerRigState {
  playerPos: THREE.Vector3;
  playerVel: THREE.Vector3;
  camCurrent: THREE.Vector3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  airJumps: number;
  nadirPhase: 'idle' | 'rise' | 'fall';
  nadirTarget: THREE.Vector3;
  shake: number;
}

export function stepPlayerRigMotion(
  dt: number,
  inp: FrameInput,
  rig: PlayerRigState,
  modalOpen: boolean,
  terrain: CultivationTerrain,
  onNadirLand: (pos: THREE.Vector3) => void,
  onJumpSpark: (pos: THREE.Vector3) => void,
  onDashSound: () => void
): void {
  if (!modalOpen) {
    rig.yaw -= inp.lookX;
    rig.pitch = Math.max(-1.15, Math.min(0.85, rig.pitch - inp.lookY));
  }

  if (rig.nadirPhase === 'rise') {
    rig.playerPos.y += 42 * dt;
    return;
  }
  if (rig.nadirPhase === 'fall') {
    rig.playerPos.lerp(rig.nadirTarget, Math.min(1, dt * 8));
    const gy = terrain.heightAt(rig.playerPos.x, rig.playerPos.z);
    if (rig.playerPos.y <= gy + 1.2 || rig.playerPos.distanceTo(rig.nadirTarget) < 2.2) {
      rig.nadirPhase = 'idle';
      rig.playerPos.y = gy;
      rig.shake = 0.9;
      onNadirLand(rig.playerPos);
    }
    return;
  }

  const fwd = new THREE.Vector3(-Math.sin(rig.yaw), 0, -Math.cos(rig.yaw));
  const right = new THREE.Vector3(Math.cos(rig.yaw), 0, -Math.sin(rig.yaw));
  const moveDir = fwd.multiplyScalar(inp.moveZ).addScaledVector(right, inp.moveX);
  if (moveDir.lengthSq() > 0) moveDir.normalize();

  const spd = inp.sprint ? 16 : 9.5;
  rig.playerVel.x = THREE.MathUtils.lerp(rig.playerVel.x, moveDir.x * spd, Math.min(1, dt * 10));
  rig.playerVel.z = THREE.MathUtils.lerp(rig.playerVel.z, moveDir.z * spd, Math.min(1, dt * 10));

  if (inp.dash) {
    const dashDir = moveDir.lengthSq() > 0.1 ? moveDir : new THREE.Vector3(-Math.sin(rig.yaw), 0, -Math.cos(rig.yaw));
    rig.playerVel.addScaledVector(dashDir, 18);
    if (!rig.grounded) rig.playerVel.y += 6;
    onDashSound();
  }

  if (inp.jump) {
    if (rig.grounded) {
      rig.playerVel.y = 9.5;
      rig.grounded = false;
    } else if (rig.airJumps > 0) {
      rig.playerVel.y = 9.0;
      rig.airJumps--;
      onJumpSpark(rig.playerPos);
    }
  }

  rig.playerVel.y -= 22 * dt;
  rig.playerPos.addScaledVector(rig.playerVel, dt);
  rig.playerPos.x = Math.max(-95, Math.min(95, rig.playerPos.x));
  rig.playerPos.z = Math.max(-95, Math.min(95, rig.playerPos.z));

  const terrainY = terrain.heightAt(rig.playerPos.x, rig.playerPos.z);
  const frozen = terrain.isFrozenAt(rig.playerPos.x, rig.playerPos.z);
  const floorY = frozen ? Math.max(terrainY, WATER_LEVEL + 0.05) : Math.max(terrainY, WATER_LEVEL - 0.15);

  if (rig.playerPos.y <= floorY) {
    rig.playerPos.y = floorY;
    rig.playerVel.y = 0;
    rig.grounded = true;
    rig.airJumps = 1;
  } else {
    rig.grounded = false;
  }
}

export function updateCameraRig(
  realDt: number,
  inp: FrameInput,
  mode: CameraMode,
  rig: PlayerRigState,
  camera: THREE.PerspectiveCamera,
  terrain: CultivationTerrain
): void {
  rig.shake = Math.max(0, rig.shake - realDt * 1.8);
  if (mode === 'first') {
    const eye = rig.playerPos.clone().add(new THREE.Vector3(0, 1.72, 0));
    if (rig.shake > 0) {
      eye.add(new THREE.Vector3((Math.random() - 0.5) * rig.shake * 0.4, (Math.random() - 0.5) * rig.shake * 0.4, 0));
    }
    camera.position.copy(eye);
    camera.rotation.set(rig.pitch, rig.yaw, 0, 'YXZ');
    return;
  }

  const baseDist = mode === 'shoulder' ? 3.1 : inp.sprint ? 6.6 : 5.4;
  const height = mode === 'shoulder' ? 1.85 : 2.25;
  const shoulderOffset = mode === 'shoulder' ? 0.85 : 0.62;

  const fwd = new THREE.Vector3(
    -Math.sin(rig.yaw) * Math.cos(rig.pitch),
    Math.sin(rig.pitch),
    -Math.cos(rig.yaw) * Math.cos(rig.pitch)
  );
  const right = new THREE.Vector3(Math.cos(rig.yaw), 0, -Math.sin(rig.yaw));
  const pivot = rig.playerPos.clone().add(new THREE.Vector3(0, height, 0)).addScaledVector(right, shoulderOffset);
  const desired = pivot.clone().addScaledVector(fwd, -baseDist);

  const groundAtCam = terrain.heightAt(desired.x, desired.z) + 0.65;
  if (desired.y < groundAtCam) desired.y = groundAtCam;

  rig.camCurrent.lerp(desired, 1 - Math.exp(-14 * realDt));
  const finalPos = rig.camCurrent.clone();
  if (rig.shake > 0) {
    finalPos.x += (Math.random() - 0.5) * rig.shake * 0.42;
    finalPos.y += (Math.random() - 0.5) * rig.shake * 0.42;
  }
  camera.position.copy(finalPos);
  camera.lookAt(pivot.clone().addScaledVector(fwd, 12));
}

/** Iconic low-angle meadow vista for live-3D title screen (maiden right, path & peak ahead) */
export function updateTitleCamera(
  elapsed: number,
  playerPos: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  terrain: CultivationTerrain
): void {
  const swayX = Math.sin(elapsed * 0.25) * 0.45;
  const swayY = Math.cos(elapsed * 0.32) * 0.12;
  const cx = playerPos.x - 3.6 + swayX;
  const cz = playerPos.z + 4.8;
  const gy = terrain.heightAt(cx, cz);
  camera.position.set(cx, gy + 1.75 + swayY, cz);
  const lookY = terrain.heightAt(0, -6) + 2.8;
  camera.lookAt(-1.2 + swayX * 0.25, lookY, -6.5);
}
