import { latLonToGlobeVec3, Vec3 } from './globeMath';

const DEG2RAD = Math.PI / 180;
const MAX_PITCH_RAD = 82 * DEG2RAD;
const BASE_ACCEL = 34;
const DAMPING_RATE = 6.2;
const MAX_BANK_RAD = 0.42; // ~24 deg banking roll under lateral input
const BANK_RESPONSE_RATE = 7.5;
const THRUST_RESPONSE_RATE = 8.0;
const CHASE_DAMPING_RATE = 8.5;
const AUTOPILOT_TURN_RATE = 5.2;

export type FlightViewMode = 'third-person' | 'cockpit' | 'orbit-ship';

export interface FlightCameraState {
  pos: Vec3;
  yawRad: number;
  pitchRad: number;
  vel: Vec3;
  freeFlight: boolean;
  speedMultiplier: number;
  rollRad?: number;
  thrustLevel?: number;
  boostActive?: boolean;
  viewMode?: FlightViewMode;
  autopilotTarget?: Vec3 | null;
  autopilotStandoff?: number;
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

function wrapAngleDiff(targetRad: number, currentRad: number): number {
  const diff = targetRad - currentRad;
  return Math.atan2(Math.sin(diff), Math.cos(diff));
}

function preserveFlightExtras(state: FlightCameraState): Pick<
  FlightCameraState,
  'viewMode' | 'autopilotTarget' | 'autopilotStandoff'
> {
  const extras: Pick<FlightCameraState, 'viewMode' | 'autopilotTarget' | 'autopilotStandoff'> = {};
  if (state.viewMode !== undefined) extras.viewMode = state.viewMode;
  if (state.autopilotTarget !== undefined) extras.autopilotTarget = state.autopilotTarget;
  if (state.autopilotStandoff !== undefined) extras.autopilotStandoff = state.autopilotStandoff;
  return extras;
}

/**
 * Integrates spacecraft thruster input & inertial damping for one frame,
 * keeping the ship safely outside Earth's surface (when `earthMinRadius > 0`)
 * and within outer scene bounds.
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

  const minR = Math.max(0, safeNum(earthMinRadius, 11.4));
  const maxR = Math.max(minR + 1, safeNum(maxRadius, 355));
  const rAfter = Math.hypot(px, py, pz);
  if (minR > 0 && rAfter < minR) {
    const scale = minR / Math.max(1e-4, rAfter);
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
  } else if (rAfter > maxR) {
    const scale = maxR / rAfter;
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

  // Smooth banking roll proportional to lateral input, damping back to 0 when released
  const prevRoll = safeNum(state.rollRad ?? 0, 0);
  const targetRoll = rIn * MAX_BANK_RAD;
  const bankBlend = 1 - Math.exp(-BANK_RESPONSE_RATE * dt);
  let rollRad = prevRoll + (targetRoll - prevRoll) * bankBlend;
  if (Math.abs(rIn) <= 0.01 && Math.abs(rollRad) < 1e-4) {
    rollRad = 0;
  }

  // Smooth thruster level (0..1 normally, up to 1.8 while boosting)
  const rawThrust = clamp(Math.max(Math.abs(fIn), Math.abs(rIn) * 0.55, Math.abs(uIn) * 0.45), 0, 1);
  const boostActive = Boolean(input.boost && rawThrust > 0.01);
  const targetThrust = boostActive ? rawThrust * 1.8 : rawThrust;
  const prevThrust = clamp(safeNum(state.thrustLevel ?? 0, 0), 0, 1.8);
  const thrustBlend = 1 - Math.exp(-THRUST_RESPONSE_RATE * dt);
  let thrustLevel = prevThrust + (targetThrust - prevThrust) * thrustBlend;
  if (!inputActive && thrustLevel < 1e-3) {
    thrustLevel = 0;
  }

  return {
    state: {
      ...preserveFlightExtras(state),
      pos: { x: px, y: py, z: pz },
      yawRad: safeNum(state.yawRad, 0),
      pitchRad: clampFlightPitch(state.pitchRad),
      vel: { x: vx, y: vy, z: vz },
      freeFlight: true,
      speedMultiplier: safeNum(state.speedMultiplier, 1),
      rollRad,
      thrustLevel: clamp(thrustLevel, 0, 1.8),
      boostActive,
    },
    isMoving,
  };
}

/**
 * Computes a spring-arm damped 3rd-person chase camera trailing behind the starship
 * with smooth look-ahead along the forward vector and gentle roll tilt.
 */
export function computeThirdPersonChaseCamera(
  state: FlightCameraState,
  prevCamPos: Vec3 | null,
  dtSec: number,
  chaseDistance = 5.4,
  chaseHeight = 1.65,
): { cameraPos: Vec3; lookAt: Vec3; cameraUp: Vec3 } {
  const dt = clamp(safeNum(dtSec, 0.016), 0.001, 0.1);
  const safeDist = Math.max(0.5, safeNum(chaseDistance, 5.4));
  const safeHeight = safeNum(chaseHeight, 1.65);

  const sx = safeNum(state.pos.x, 0);
  const sy = safeNum(state.pos.y, 0);
  const sz = safeNum(state.pos.z, 29);

  const { forward, right, up } = getFlightBasis(state.yawRad, state.pitchRad);

  const desiredX = sx - forward.x * safeDist + up.x * safeHeight;
  const desiredY = sy - forward.y * safeDist + up.y * safeHeight;
  const desiredZ = sz - forward.z * safeDist + up.z * safeHeight;

  let cameraPos: Vec3;
  if (
    prevCamPos &&
    Number.isFinite(prevCamPos.x) &&
    Number.isFinite(prevCamPos.y) &&
    Number.isFinite(prevCamPos.z)
  ) {
    const blend = 1 - Math.exp(-CHASE_DAMPING_RATE * dt);
    cameraPos = {
      x: prevCamPos.x + (desiredX - prevCamPos.x) * blend,
      y: prevCamPos.y + (desiredY - prevCamPos.y) * blend,
      z: prevCamPos.z + (desiredZ - prevCamPos.z) * blend,
    };
  } else {
    cameraPos = { x: desiredX, y: desiredY, z: desiredZ };
  }

  const lookAhead = safeDist * 1.45;
  const lookAt: Vec3 = {
    x: sx + forward.x * lookAhead + up.x * 0.28,
    y: sy + forward.y * lookAhead + up.y * 0.28,
    z: sz + forward.z * lookAhead + up.z * 0.28,
  };

  const bankTilt = clamp(safeNum(state.rollRad ?? 0, 0), -0.6, 0.6) * 0.25;
  const cosB = Math.cos(bankTilt);
  const sinB = Math.sin(bankTilt);
  const ux = up.x * cosB + right.x * sinB;
  const uy = up.y * cosB + right.y * sinB;
  const uz = up.z * cosB + right.z * sinB;
  const uLen = Math.hypot(ux, uy, uz) || 1;

  return {
    cameraPos,
    lookAt,
    cameraUp: { x: ux / uLen, y: uy / uLen, z: uz / uLen },
  };
}

/**
 * Smoothly steers yaw/pitch toward `targetPos`, accelerates, and eases cleanly
 * to the desired `standoff` distance.
 */
export function stepAutopilotFlight(
  state: FlightCameraState,
  targetPos: Vec3,
  standoff: number,
  dtSec: number,
  minRadius = 11.4,
  maxRadius = 900,
): { state: FlightCameraState; arrived: boolean } {
  const dt = clamp(safeNum(dtSec, 0.016), 0.001, 0.06);
  const sx = safeNum(state.pos.x, 0);
  const sy = safeNum(state.pos.y, 0);
  const sz = safeNum(state.pos.z, 29);

  const tx = safeNum(targetPos.x, 0);
  const ty = safeNum(targetPos.y, 0);
  const tz = safeNum(targetPos.z, 0);

  const minR = Math.max(0, safeNum(minRadius, 11.4));
  const maxR = Math.max(minR + 1, safeNum(maxRadius, 900));
  const safeStandoff = clamp(safeNum(standoff, 4.0), 0.5, 160);

  let dx = tx - sx;
  let dy = ty - sy;
  let dz = tz - sz;
  let dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) {
    dx = 0;
    dy = 0;
    dz = -1;
    dist = 1;
  }
  const dirX = dx / dist;
  const dirY = dy / dist;
  const dirZ = dz / dist;

  const targetYaw = Math.atan2(dirZ, dirX);
  const targetPitch = clampFlightPitch(Math.asin(clamp(dirY, -1, 1)));
  const yawDiff = wrapAngleDiff(targetYaw, safeNum(state.yawRad, 0));
  const pitchDiff = targetPitch - clampFlightPitch(state.pitchRad);

  const turnBlend = 1 - Math.exp(-AUTOPILOT_TURN_RATE * dt);
  const yawRad = safeNum(state.yawRad, 0) + yawDiff * turnBlend;
  const pitchRad = clampFlightPitch(clampFlightPitch(state.pitchRad) + pitchDiff * turnBlend);

  const remaining = dist - safeStandoff;
  const arrivalEps = Math.max(0.18, safeStandoff * 0.04);

  if (Math.abs(remaining) <= arrivalEps) {
    let fx = tx - dirX * safeStandoff;
    let fy = ty - dirY * safeStandoff;
    let fz = tz - dirZ * safeStandoff;
    const rFinal = Math.hypot(fx, fy, fz);
    if (minR > 0 && rFinal < minR) {
      const s = minR / Math.max(1e-4, rFinal);
      fx *= s;
      fy *= s;
      fz *= s;
    } else if (rFinal > maxR) {
      const s = maxR / rFinal;
      fx *= s;
      fy *= s;
      fz *= s;
    }

    const lookDx = tx - fx;
    const lookDy = ty - fy;
    const lookDz = tz - fz;
    const lookLen = Math.hypot(lookDx, lookDy, lookDz) || 1;
    const prevRoll = safeNum(state.rollRad ?? 0, 0);
    const dampedRoll = prevRoll * Math.exp(-BANK_RESPONSE_RATE * dt);

    return {
      state: {
        ...preserveFlightExtras(state),
        pos: { x: fx, y: fy, z: fz },
        yawRad: Math.atan2(lookDz, lookDx),
        pitchRad: clampFlightPitch(Math.asin(clamp(lookDy / lookLen, -1, 1))),
        vel: { x: 0, y: 0, z: 0 },
        freeFlight: true,
        speedMultiplier: safeNum(state.speedMultiplier, 1),
        rollRad: Math.abs(dampedRoll) < 1e-3 ? 0 : dampedRoll,
        thrustLevel: 0,
        boostActive: false,
        autopilotTarget: null,
        autopilotStandoff: safeStandoff,
      },
      arrived: true,
    };
  }

  // Ease speed cleanly proportional to remaining distance (boost when far away)
  const dirSign = remaining > 0 ? 1 : -1;
  const absRem = Math.abs(remaining);
  const cruiseSpeed = clamp(absRem * 2.4, 2.5, 110 * clamp(safeNum(state.speedMultiplier, 1), 0.2, 4));
  const boostActive = absRem > Math.max(18, safeStandoff * 3.5);
  const maxStep = absRem;
  const moveStep = Math.min(maxStep, cruiseSpeed * dt);

  let px = sx + dirX * dirSign * moveStep;
  let py = sy + dirY * dirSign * moveStep;
  let pz = sz + dirZ * dirSign * moveStep;

  const rAfter = Math.hypot(px, py, pz);
  if (minR > 0 && rAfter < minR) {
    const s = minR / Math.max(1e-4, rAfter);
    px *= s;
    py *= s;
    pz *= s;
  } else if (rAfter > maxR) {
    const s = maxR / rAfter;
    px *= s;
    py *= s;
    pz *= s;
  }

  const vx = (px - sx) / dt;
  const vy = (py - sy) / dt;
  const vz = (pz - sz) / dt;

  // Bank gently into autopilot turns
  const targetRoll = clamp(yawDiff * 0.65, -MAX_BANK_RAD, MAX_BANK_RAD);
  const prevRoll = safeNum(state.rollRad ?? 0, 0);
  const rollRad = prevRoll + (targetRoll - prevRoll) * (1 - Math.exp(-BANK_RESPONSE_RATE * dt));

  const targetThrust = boostActive ? 1.65 : clamp(absRem / 12, 0.25, 1.0);
  const prevThrust = clamp(safeNum(state.thrustLevel ?? 0, 0), 0, 1.8);
  const thrustLevel = prevThrust + (targetThrust - prevThrust) * (1 - Math.exp(-THRUST_RESPONSE_RATE * dt));

  return {
    state: {
      ...preserveFlightExtras(state),
      pos: { x: px, y: py, z: pz },
      yawRad,
      pitchRad,
      vel: { x: vx, y: vy, z: vz },
      freeFlight: true,
      speedMultiplier: safeNum(state.speedMultiplier, 1),
      rollRad,
      thrustLevel: clamp(thrustLevel, 0, 1.8),
      boostActive,
      autopilotTarget: { x: tx, y: ty, z: tz },
      autopilotStandoff: safeStandoff,
    },
    arrived: false,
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
