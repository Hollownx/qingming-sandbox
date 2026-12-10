import * as THREE from 'three';
import type { FrameInput } from '../input/controller';
import type { CameraMode } from '../types';
import { HALF_WORLD, WATER_LEVEL } from '../world/terrain';
import type { CultivationTerrain } from '../world/terrain';

/** Movement numbers the mode hands to the rig. */
export interface MoveConfig {
  walk: number;
  sprint: number;
  jump: number;
  airJump: number;
  gravity: number;
  dashFar: number;
  dashUp: number;
  dashCharges: number;
  dashEvery: number;
  dashFill: number;
  /** Boss: jumping again in the air dashes upward. */
  airDashUp: boolean;
  canSprint: boolean;
}

export interface PlayerRigState {
  playerPos: THREE.Vector3;
  playerVel: THREE.Vector3;
  camCurrent: THREE.Vector3;
  yaw: number;
  pitch: number;
  grounded: boolean;
  airJumps: number;
  shake: number;
  dashes: number;
  dashFill: number;
}

/** Optional feedback hooks; every one may be left out. */
export interface MoveHooks {
  /** A jump left the ground (`air` is true for the second jump). */
  onJump?: (pos: THREE.Vector3, air: boolean) => void;
  /** A dash started; `dir` is the burst direction (straight up for an air dash). */
  onDash?: (pos: THREE.Vector3, dir: THREE.Vector3) => void;
  /** The wizard came down at `impact` m/s. */
  onLand?: (pos: THREE.Vector3, impact: number) => void;
}

/**
 * The duel numbers `MoveConfig` does not carry: how long a dash lasts, the speed
 * it hands back, the hop a ground dash takes, terminal fall speed and air jumps.
 */
export const MOVE_TUNING = {
  dashTakes: 0.5,
  dashCarry: 6,
  dashHop: 0.32,
  maxFall: 24,
  airJumps: 1,
} as const;

/** How far from the world centre the wizard may walk. */
const EDGE = HALF_WORLD - 15;

interface DashState {
  cooldown: number;
  time: number;
  dir: THREE.Vector3;
  up: boolean;
}

/**
 * `PlayerRigState` is the shape every other system reads, so the dash's own
 * bookkeeping (cooldown, burst timer, direction) lives beside it instead of in it.
 */
const dashStates = new WeakMap<PlayerRigState, DashState>();

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _look = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function stepPlayerRigMotion(
  realDt: number,
  inp: FrameInput,
  rig: PlayerRigState,
  cfg: MoveConfig,
  terrain: CultivationTerrain,
  hooks: MoveHooks
): void {
  rig.yaw -= inp.lookX;
  rig.pitch = Math.max(-1.15, Math.min(0.85, rig.pitch - inp.lookY));

  let st = dashStates.get(rig);
  if (!st) {
    st = { cooldown: 0, time: 0, dir: new THREE.Vector3(), up: false };
    dashStates.set(rig, st);
  }
  st.cooldown = Math.max(0, st.cooldown - realDt);

  if (rig.dashes < cfg.dashCharges) {
    rig.dashFill += realDt / Math.max(0.05, cfg.dashFill);
    if (rig.dashFill >= 1) {
      rig.dashes += 1;
      rig.dashFill = rig.dashes < cfg.dashCharges ? rig.dashFill - 1 : 0;
    }
  } else {
    rig.dashFill = 0;
  }

  _fwd.set(-Math.sin(rig.yaw), 0, -Math.cos(rig.yaw));
  _right.set(Math.cos(rig.yaw), 0, -Math.sin(rig.yaw));
  _move.copy(_fwd).multiplyScalar(inp.moveZ).addScaledVector(_right, inp.moveX);
  if (_move.lengthSq() > 0) _move.normalize();

  const canDash = rig.dashes > 0 && st.cooldown <= 0 && st.time <= 0;
  let dashed = false;
  if (inp.dashPressed && canDash) {
    st.dir.copy(_move.lengthSq() > 0.01 ? _move : _fwd);
    st.up = false;
    st.time = MOVE_TUNING.dashTakes;
    st.cooldown = cfg.dashEvery;
    rig.dashes -= 1;
    rig.playerVel.y = rig.grounded ? MOVE_TUNING.dashHop : Math.max(rig.playerVel.y, cfg.dashUp);
    hooks.onDash?.(rig.playerPos, st.dir);
    dashed = true;
  }

  if (inp.jumpPressed && !dashed) {
    if (rig.grounded) {
      rig.playerVel.y = cfg.jump;
      rig.grounded = false;
      hooks.onJump?.(rig.playerPos, false);
    } else if (cfg.airDashUp && canDash) {
      st.dir.copy(UP);
      st.up = true;
      st.time = MOVE_TUNING.dashTakes;
      st.cooldown = cfg.dashEvery;
      rig.dashes -= 1;
      rig.playerVel.y = cfg.dashUp;
      hooks.onDash?.(rig.playerPos, st.dir);
    } else if (rig.airJumps > 0) {
      rig.playerVel.y = cfg.airJump;
      rig.airJumps -= 1;
      hooks.onJump?.(rig.playerPos, true);
    }
  }

  if (st.time > 0) {
    st.time -= realDt;
    if (st.up) {
      const bleed = Math.min(1, realDt * 8);
      rig.playerVel.x = THREE.MathUtils.lerp(rig.playerVel.x, 0, bleed);
      rig.playerVel.z = THREE.MathUtils.lerp(rig.playerVel.z, 0, bleed);
      rig.playerVel.y = cfg.dashUp;
    } else {
      const burst = cfg.dashFar / MOVE_TUNING.dashTakes;
      rig.playerVel.x = st.dir.x * burst;
      rig.playerVel.z = st.dir.z * burst;
      if (st.time <= 0) {
        rig.playerVel.x = st.dir.x * MOVE_TUNING.dashCarry;
        rig.playerVel.z = st.dir.z * MOVE_TUNING.dashCarry;
      }
    }
  } else {
    const spd = cfg.canSprint && inp.sprintHeld ? cfg.sprint : cfg.walk;
    const rate = Math.min(1, realDt * (rig.grounded ? 10 : 6));
    rig.playerVel.x = THREE.MathUtils.lerp(rig.playerVel.x, _move.x * spd, rate);
    rig.playerVel.z = THREE.MathUtils.lerp(rig.playerVel.z, _move.z * spd, rate);
    rig.playerVel.y -= cfg.gravity * realDt;
    if (rig.playerVel.y < -MOVE_TUNING.maxFall) rig.playerVel.y = -MOVE_TUNING.maxFall;
  }

  rig.playerPos.addScaledVector(rig.playerVel, realDt);
  rig.playerPos.x = Math.max(-EDGE, Math.min(EDGE, rig.playerPos.x));
  rig.playerPos.z = Math.max(-EDGE, Math.min(EDGE, rig.playerPos.z));

  const terrainY = terrain.heightAt(rig.playerPos.x, rig.playerPos.z);
  const frozen = terrain.isFrozenAt(rig.playerPos.x, rig.playerPos.z);
  const floorY = frozen ? Math.max(terrainY, WATER_LEVEL + 0.05) : Math.max(terrainY, WATER_LEVEL - 0.15);

  if (rig.playerPos.y <= floorY) {
    const impact = -rig.playerVel.y;
    rig.playerPos.y = floorY;
    rig.playerVel.y = 0;
    if (!rig.grounded && impact > 4) hooks.onLand?.(rig.playerPos, impact);
    rig.grounded = true;
    rig.airJumps = MOVE_TUNING.airJumps;
  } else {
    rig.grounded = false;
  }
}

export function updateCameraRig(
  realDt: number,
  inp: FrameInput,
  cameraMode: CameraMode,
  rig: PlayerRigState,
  camera: THREE.PerspectiveCamera,
  terrain: CultivationTerrain,
  fovKick = 0,
  shakeKick = 0
): void {
  const wantFov = 62 + (inp.sprintHeld ? 4 : 0) + fovKick;
  if (Math.abs(camera.fov - wantFov) > 0.05) {
    camera.fov = THREE.MathUtils.lerp(camera.fov, wantFov, Math.min(1, realDt * 5));
    camera.updateProjectionMatrix();
  }

  rig.shake = Math.max(0, rig.shake - realDt * 1.8);
  const totalShake = Math.max(rig.shake, shakeKick);

  if (cameraMode === 'first') {
    _desired.copy(rig.playerPos);
    _desired.y += 1.72;
    if (totalShake > 0) {
      _desired.x += (Math.random() - 0.5) * totalShake * 0.4;
      _desired.y += (Math.random() - 0.5) * totalShake * 0.4;
    }
    camera.position.copy(_desired);
    camera.rotation.set(rig.pitch, rig.yaw, 0, 'YXZ');
    return;
  }

  const baseDist = cameraMode === 'shoulder' ? 3.1 : inp.sprintHeld ? 6.6 : 5.4;
  const height = cameraMode === 'shoulder' ? 1.85 : 2.25;
  const shoulderOffset = cameraMode === 'shoulder' ? 0.85 : 0.62;

  _fwd.set(
    -Math.sin(rig.yaw) * Math.cos(rig.pitch),
    Math.sin(rig.pitch),
    -Math.cos(rig.yaw) * Math.cos(rig.pitch)
  );
  _right.set(Math.cos(rig.yaw), 0, -Math.sin(rig.yaw));
  _pivot.copy(rig.playerPos);
  _pivot.y += height;
  _pivot.addScaledVector(_right, shoulderOffset);
  _desired.copy(_pivot).addScaledVector(_fwd, -baseDist);

  const groundAtCam = terrain.heightAt(_desired.x, _desired.z) + 0.65;
  if (_desired.y < groundAtCam) _desired.y = groundAtCam;

  rig.camCurrent.lerp(_desired, 1 - Math.exp(-14 * realDt));
  camera.position.copy(rig.camCurrent);
  if (totalShake > 0) {
    camera.position.x += (Math.random() - 0.5) * totalShake * 0.42;
    camera.position.y += (Math.random() - 0.5) * totalShake * 0.42;
  }
  _look.copy(_pivot).addScaledVector(_fwd, 12);
  camera.lookAt(_look);
}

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
