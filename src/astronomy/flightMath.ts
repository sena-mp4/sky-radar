import { latLonToGlobeVec3, Vec3 } from './globeMath';

const DEG2RAD = Math.PI / 180;
const MAX_PITCH_RAD = 82 * DEG2RAD;
const BASE_ACCEL = 34;
const DAMPING_RATE = 6.2;

export interface FlightCameraState {
  pos: Vec3;
  yawRad: number;
  pitchRad: number;
  vel: Vec3;
  freeFlight: boolean;
  speedMultiplier: number;
}

export interface FlightInputState {
  forward: number;
  right: number;
  up: number;
  boost: boolean;
}

export interface FlightBasis {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function safeNum(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

export function clampFlightPitch(pitchRad: number): number {
  if (!Number.isFinite(pitchRad)) return 0;
  return clamp(pitchRad, -MAX_PITCH_RAD, MAX_PITCH_RAD);
}

/** Computes orthonormal camera basis vectors from yaw and pitch radians (+Y world up). */
export function getFlightBasis(yawRad: number, pitchRad: number): FlightBasis {
  const y = safeNum(yawRad, 0);
  const p = clampFlightPitch(pitchRad);

  const cosY = Math.cos(y);
  const sinY = Math.sin(y);
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);

  const forward: Vec3 = {
    x: cosY * cosP,
    y: sinP,
    z: sinY * cosP,
  };
  const right: Vec3 = {
    x: -sinY,
    y: 0,
    z: cosY,
  };
  const up: Vec3 = {
    x: -cosY * sinP,
    y: cosP,
    z: -sinY * sinP,
  };

  return { forward, right, up };
}

/** Creates an initial free-flight spacecraft state matching the current Orbit camera pose. */
export function createFlightStateFromOrbit(
  latDeg: number,
  lonDeg: number,
  distance: number,
): FlightCameraState {
  const safeDist = clamp(safeNum(distance, 29), 11.8, 340);
  const pos = latLonToGlobeVec3(
    clamp(safeNum(latDeg, 0), -85, 85),
    safeNum(lonDeg, 0),
    safeDist,
  );
  const len = Math.hypot(pos.x, pos.y, pos.z) || 1;
  const dx = -pos.x / len;
  const dy = -pos.y / len;
  const dz = -pos.z / len;

  return {
    pos,
    yawRad: Math.atan2(dz, dx),
    pitchRad: clampFlightPitch(Math.asin(clamp(dy, -1, 1))),
    vel: { x: 0, y: 0, z: 0 },
    freeFlight: true,
    speedMultiplier: 1,
  };
}

/**
 * Integrates spacecraft thruster input & inertial damping for one frame,
 * keeping the ship safely outside Earth's surface and within outer solar bounds.
 */
export function stepFlightCamera(
  state: FlightCameraState,
  input: FlightInputState,
  dtSec: number,
  earthMinRadius = 11.4,
  maxRadius = 355,
): { state: FlightCameraState; isMoving: boolean } {
  const dt = clamp(safeNum(dtSec, 0.016), 0.001, 0.06);
  const { forward, right, up } = getFlightBasis(state.yawRad, state.pitchRad);

  const fIn = clamp(safeNum(input.forward, 0), -1, 1);
  const rIn = clamp(safeNum(input.right, 0), -1, 1);
  const uIn = clamp(safeNum(input.up, 0), -1, 1);

  const distFromCenter = Math.hypot(
    safeNum(state.pos.x, 0),
    safeNum(state.pos.y, 0),
    safeNum(state.pos.z, 29),
  );
  // Adaptive cruise speed: gentle near Earth/asteroids, faster out toward outer planets
  const rangeScale = clamp(distFromCenter / 28, 0.65, 5.2);
  const boostScale = input.boost ? 2.6 : 1.0;
  const accel = BASE_ACCEL * rangeScale * boostScale * clamp(safeNum(state.speedMultiplier, 1), 0.2, 4);

  let vx = safeNum(state.vel.x, 0) + (forward.x * fIn + right.x * rIn + up.x * uIn) * accel * dt;
  let vy = safeNum(state.vel.y, 0) + (forward.y * fIn + right.y * rIn + up.y * uIn) * accel * dt;
  let vz = safeNum(state.vel.z, 0) + (forward.z * fIn + right.z * rIn + up.z * uIn) * accel * dt;

  const damp = Math.exp(-DAMPING_RATE * dt);
  vx *= damp;
  vy *= damp;
  vz *= damp;

  let px = safeNum(state.pos.x, 0) + vx * dt;
  let py = safeNum(state.pos.y, 0) + vy * dt;
  let pz = safeNum(state.pos.z, 29) + vz * dt;

  const rAfter = Math.hypot(px, py, pz);
  if (rAfter < earthMinRadius) {
    const scale = earthMinRadius / Math.max(1e-4, rAfter);
    const nx = px / Math.max(1e-4, rAfter);
    const ny = py / Math.max(1e-4, rAfter);
    const nz = pz / Math.max(1e-4, rAfter);
    px *= scale;
    py *= scale;
    pz *= scale;
    const radialVel = vx * nx + vy * ny + vz * nz;
    if (radialVel < 0) {
      vx -= radialVel * nx;
      vy -= radialVel * ny;
      vz -= radialVel * nz;
    }
  } else if (rAfter > maxRadius) {
    const scale = maxRadius / rAfter;
    px *= scale;
    py *= scale;
    pz *= scale;
  }

  const speed = Math.hypot(vx, vy, vz);
  const inputActive = Math.abs(fIn) > 0.01 || Math.abs(rIn) > 0.01 || Math.abs(uIn) > 0.01;
  const isMoving = inputActive || speed > 0.06;

  if (!isMoving) {
    vx = 0;
    vy = 0;
    vz = 0;
  }

  return {
    state: {
      pos: { x: px, y: py, z: pz },
      yawRad: safeNum(state.yawRad, 0),
      pitchRad: clampFlightPitch(state.pitchRad),
      vel: { x: vx, y: vy, z: vz },
      freeFlight: true,
      speedMultiplier: safeNum(state.speedMultiplier, 1),
    },
    isMoving,
  };
}

/** Computes a clean spacecraft fly-to approach camera aimed directly at a 3D target. */
export function computeApproachCameraState(
  targetWorldPos: Vec3,
  currentPos: Vec3,
  standoffDistance: number,
  earthMinRadius = 11.8,
): FlightCameraState {
  const tx = safeNum(targetWorldPos.x, 0);
  const ty = safeNum(targetWorldPos.y, 0);
  const tz = safeNum(targetWorldPos.z, 0);

  let dx = safeNum(currentPos.x, 0) - tx;
  let dy = safeNum(currentPos.y, 0) - ty;
  let dz = safeNum(currentPos.z, 29) - tz;
  let len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) {
    dx = 0;
    dy = 0.3;
    dz = 1;
    len = Math.hypot(dx, dy, dz);
  }

  const safeStandoff = clamp(safeNum(standoffDistance, 3.0), 1.5, 80);
  let cx = tx + (dx / len) * safeStandoff;
  let cy = ty + (dy / len) * safeStandoff;
  let cz = tz + (dz / len) * safeStandoff;

  const rCam = Math.hypot(cx, cy, cz);
  if (rCam < earthMinRadius) {
    const scale = (earthMinRadius + 0.6) / Math.max(1e-4, rCam);
    cx *= scale;
    cy *= scale;
    cz *= scale;
  }

  const lookX = tx - cx;
  const lookY = ty - cy;
  const lookZ = tz - cz;
  const lookLen = Math.hypot(lookX, lookY, lookZ) || 1;

  return {
    pos: { x: cx, y: cy, z: cz },
    yawRad: Math.atan2(lookZ, lookX),
    pitchRad: clampFlightPitch(Math.asin(clamp(lookY / lookLen, -1, 1))),
    vel: { x: 0, y: 0, z: 0 },
    freeFlight: true,
    speedMultiplier: 1,
  };
}
