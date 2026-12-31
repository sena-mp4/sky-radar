/**
 * Pure camera kinematics rig (zero Three.js / DOM dependencies):
 *  1. Google-Earth Orbit with smooth inertia, manual tilt, and auto horizon tilt.
 *  2. Horizon View Mode for sweeping low-altitude atmospheric limb glides.
 *  3. Free Flight (WASD + Q/E + Shift boost) with speed gears and elastic
 *     observable-universe boundary around Galactic Center (never escapes to NaN/void).
 *  4. Cinematic curved-arc Spline Fly-To with instant cancellation on user input.
 */

import {
  GALAXY_BASE_KM,
  OBSERVABLE_UNIVERSE_RADIUS_KM,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  Vec3D,
  addVec3,
  clamp,
  computeAdaptiveFlightSpeed,
  computeAdaptiveZoomSpeed,
  crossVec3,
  distanceVec3,
  dotVec3,
  lerpVec3,
  normalizeVec3,
  scaleVec3,
  smoothstep,
  subVec3,
  worldKmToGalacticLy,
} from './universeScale';

export type CameraControlMode = 'orbit' | 'free';
export type ViewMode = 'orbit' | 'horizon' | 'free';
export type FlightSpeedGear = 'precision' | 'cruise' | 'warp';

export const FLIGHT_GEAR_MULTIPLIERS: Readonly<Record<FlightSpeedGear, number>> = {
  precision: 0.25,
  cruise: 1.0,
  warp: 4.0,
};

export interface FlightInput {
  forward: number; // -1..1 (S/W)
  right: number; // -1..1 (A/D)
  up: number; // -1..1 (Q/E)
  boost: boolean;
}

export interface CameraPose {
  position: Vec3D;
  forward: Vec3D;
  up: Vec3D;
  right: Vec3D;
  mode: CameraControlMode;
  viewMode: ViewMode;
  flightGear: FlightSpeedGear;
  focusId: string;
  distanceKm: number;
  altitudeKm: number;
  yawRad: number;
  pitchRad: number;
  tiltDeg: number;
  isFlyingTo: boolean;
  nearBoundary: boolean;
}

export interface FlyToState {
  targetId: string;
  startPos: Vec3D;
  controlPos: Vec3D;
  targetOffsetDir: Vec3D;
  targetDistanceKm: number;
  targetRadiusKm: number;
  elapsedSec: number;
  durationSec: number;
}

export interface CameraRigOptions {
  focusId?: string;
  focusRadiusKm?: number;
  initialDistanceKm?: number;
  sensitivity?: number;
  invertY?: boolean;
  autoTilt?: boolean;
  maxDistanceKm?: number;
  boundaryCenter?: Vec3D;
  boundaryRadiusKm?: number;
}

const MAX_PITCH_RAD = (85 * Math.PI) / 180;
const MAX_TILT_RAD = (64 * Math.PI) / 180;
const HORIZON_LOCK_TILT_RAD = (48 * Math.PI) / 180;
const DEFAULT_MAX_DISTANCE_KM = 3.1e12;
const BOUNDARY_SOFT_RATIO = 0.94;
const BOUNDARY_ALERT_RATIO = 0.88;
const BOUNDARY_HARD_RATIO = 0.995;

function computeBasisFromAngles(yawRad: number, pitchRad: number): {
  forward: Vec3D;
  right: Vec3D;
  up: Vec3D;
} {
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  const forward = normalizeVec3({
    x: cosP * Math.sin(yawRad),
    y: sinP,
    z: cosP * Math.cos(yawRad),
  });
  const worldUp = { x: 0, y: 1, z: 0 };
  const right = normalizeVec3(crossVec3(forward, worldUp), {
    x: -cosY,
    y: 0,
    z: sinY,
  });
  const up = normalizeVec3(crossVec3(right, forward), worldUp);
  return { forward, right, up };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class CameraRig {
  private mode: CameraControlMode = 'orbit';
  private viewMode: ViewMode = 'orbit';
  private flightGear: FlightSpeedGear = 'cruise';
  private focusId: string;
  private focusPos: Vec3D = { x: 0, y: 0, z: 0 };
  private focusRadiusKm: number;
  private sensitivity: number;
  private zoomSensitivity = 1.0;
  private dampingScale = 1.0;
  private invertY: boolean;
  private autoTilt: boolean;
  private maxDistanceKm: number;
  private boundaryCenter: Vec3D;
  private boundaryRadiusKm: number;

  // Orbit spherical state (camera direction from focus center)
  private orbitYaw = 0.65;
  private orbitPitch = 0.35;
  private orbitDistanceKm: number;
  private orbitTilt = 0;

  private targetYaw = 0.65;
  private targetPitch = 0.35;
  private targetDistanceKm: number;
  private targetTilt = 0;

  // Free flight state
  private freePos: Vec3D = { x: 0, y: 0, z: 0 };
  private freeYaw = 0;
  private freePitch = 0;
  private freeVel: Vec3D = { x: 0, y: 0, z: 0 };

  // Cached current pose
  private currentPos: Vec3D = { x: 0, y: 0, z: 0 };
  private currentForward: Vec3D = { x: 0, y: 0, z: -1 };
  private currentUp: Vec3D = { x: 0, y: 1, z: 0 };
  private currentRight: Vec3D = { x: 1, y: 0, z: 0 };
  private nearBoundary = false;

  // Spline transition state
  private flyToState: FlyToState | null = null;

  constructor(options: CameraRigOptions = {}) {
    this.focusId = options.focusId ?? 'earth';
    this.focusRadiusKm = Math.max(0.05, options.focusRadiusKm ?? 6_371);
    const startDist = options.initialDistanceKm ?? this.focusRadiusKm * 3.8;
    this.orbitDistanceKm = startDist;
    this.targetDistanceKm = startDist;
    this.sensitivity = options.sensitivity ?? 1.0;
    this.invertY = options.invertY ?? false;
    this.autoTilt = options.autoTilt ?? true;
    this.maxDistanceKm = options.maxDistanceKm ?? DEFAULT_MAX_DISTANCE_KM;
    this.boundaryCenter = options.boundaryCenter
      ? { ...options.boundaryCenter }
      : { x: 0, y: 0, z: 0 };
    this.boundaryRadiusKm = options.boundaryRadiusKm ?? OBSERVABLE_UNIVERSE_RADIUS_KM;
    this.syncOrbitPose(this.focusPos);
  }

  public getMode(): CameraControlMode {
    return this.mode;
  }

  public getViewMode(): ViewMode {
    return this.viewMode;
  }

  public getFlightGear(): FlightSpeedGear {
    return this.flightGear;
  }

  public setFlightGear(gear: FlightSpeedGear): void {
    this.flightGear = gear;
  }

  public cycleFlightGear(): FlightSpeedGear {
    const order: FlightSpeedGear[] = ['precision', 'cruise', 'warp'];
    const idx = order.indexOf(this.flightGear);
    this.flightGear = order[(idx + 1) % order.length];
    return this.flightGear;
  }

  public getFocusId(): string {
    return this.focusId;
  }

  public setBoundary(center: Vec3D, radiusKm: number): void {
    if (
      Number.isFinite(center.x) &&
      Number.isFinite(center.y) &&
      Number.isFinite(center.z)
    ) {
      this.boundaryCenter = { ...center };
    }
    if (Number.isFinite(radiusKm) && radiusKm > 1e6) {
      this.boundaryRadiusKm = radiusKm;
    }
  }

  public setPreferences(prefs: {
    sensitivity?: number;
    zoomSensitivity?: number;
    damping?: number;
    invertY?: boolean;
    autoTilt?: boolean;
  }): void {
    if (prefs.sensitivity !== undefined && Number.isFinite(prefs.sensitivity)) {
      this.sensitivity = clamp(prefs.sensitivity, 0.2, 3.0);
    }
    if (prefs.zoomSensitivity !== undefined && Number.isFinite(prefs.zoomSensitivity)) {
      this.zoomSensitivity = clamp(prefs.zoomSensitivity, 0.2, 3.0);
    }
    if (prefs.damping !== undefined && Number.isFinite(prefs.damping)) {
      this.dampingScale = clamp(prefs.damping, 0.25, 2.0);
    }
    if (prefs.invertY !== undefined) {
      this.invertY = prefs.invertY;
    }
    if (prefs.autoTilt !== undefined) {
      this.autoTilt = prefs.autoTilt;
    }
  }

  public setMode(nextMode: CameraControlMode): void {
    if (this.mode === nextMode) return;
    this.cancelFlyTo();

    if (nextMode === 'free') {
      this.freePos = { ...this.currentPos };
      const f = this.currentForward;
      this.freeYaw = Math.atan2(f.x, f.z);
      this.freePitch = Math.asin(clamp(f.y, -0.999, 0.999));
      this.freeVel = { x: 0, y: 0, z: 0 };
      this.mode = 'free';
      this.viewMode = 'free';
    } else {
      const offset = subVec3(this.currentPos, this.focusPos);
      const dist = Math.max(this.getMinDistanceKm(), Math.hypot(offset.x, offset.y, offset.z));
      const dir = normalizeVec3(offset, { x: 0, y: 0.3, z: 1 });
      this.orbitYaw = Math.atan2(dir.x, dir.z);
      this.orbitPitch = Math.asin(clamp(dir.y, -0.99, 0.99));
      this.orbitDistanceKm = clamp(dist, this.getMinDistanceKm(), this.maxDistanceKm);
      this.targetYaw = this.orbitYaw;
      this.targetPitch = clamp(this.orbitPitch, -MAX_PITCH_RAD, MAX_PITCH_RAD);
      this.targetDistanceKm = this.orbitDistanceKm;
      this.orbitTilt = 0;
      this.targetTilt = 0;
      this.mode = 'orbit';
      this.viewMode = 'orbit';
    }
  }

  public setViewMode(nextView: ViewMode): void {
    if (nextView === 'free') {
      this.setMode('free');
      return;
    }
    if (this.mode !== 'orbit') {
      this.setMode('orbit');
    }
    this.viewMode = nextView;
    if (nextView === 'horizon') {
      this.targetTilt = HORIZON_LOCK_TILT_RAD;
    } else {
      this.targetTilt = 0;
    }
  }

  public cycleViewMode(): ViewMode {
    const order: ViewMode[] = ['orbit', 'horizon', 'free'];
    const idx = order.indexOf(this.viewMode);
    const next = order[(idx + 1) % order.length];
    this.setViewMode(next);
    return this.viewMode;
  }

  public toggleMode(): CameraControlMode {
    this.setMode(this.mode === 'orbit' ? 'free' : 'orbit');
    return this.mode;
  }

  /** Applies pointer drag delta (in CSS pixels) for orbiting or free-looking. */
  public orbitDrag(dx: number, dy: number): void {
    this.cancelFlyTo();
    const ySign = this.invertY ? -1 : 1;
    const radPerPx = 0.0045 * this.sensitivity;

    if (this.mode === 'free') {
      this.freeYaw -= dx * radPerPx;
      this.freePitch = clamp(this.freePitch - dy * radPerPx * ySign, -MAX_PITCH_RAD, MAX_PITCH_RAD);
      return;
    }

    this.targetYaw -= dx * radPerPx;
    this.targetPitch = clamp(
      this.targetPitch + dy * radPerPx * ySign,
      -MAX_PITCH_RAD,
      MAX_PITCH_RAD,
    );
  }

  /** Applies vertical pointer drag for horizon tilt (Google-Earth style). */
  public tiltDrag(dy: number): void {
    this.cancelFlyTo();
    if (this.mode !== 'orbit') return;
    const ySign = this.invertY ? -1 : 1;
    this.targetTilt = clamp(
      this.targetTilt + dy * 0.004 * this.sensitivity * ySign,
      0,
      MAX_TILT_RAD,
    );
  }

  /** Altitude-adaptive mouse wheel / pinch zoom. */
  public zoomWheel(deltaY: number): void {
    this.cancelFlyTo();
    const gearMult = FLIGHT_GEAR_MULTIPLIERS[this.flightGear];
    if (this.mode === 'free') {
      const dist = Math.max(20, distanceVec3(this.freePos, this.focusPos) - this.focusRadiusKm);
      const step =
        -deltaY *
        computeAdaptiveFlightSpeed(dist, false) *
        gearMult *
        0.0012 *
        this.zoomSensitivity;
      const candidate = addVec3(this.freePos, scaleVec3(this.currentForward, step));
      this.freePos = this.enforceBoundaryPosition(candidate);
      return;
    }

    const rate = computeAdaptiveZoomSpeed(this.targetDistanceKm, 0.00125 * this.zoomSensitivity);
    const scale = Math.exp(clamp(deltaY, -600, 600) * rate);
    this.targetDistanceKm = clamp(
      this.targetDistanceKm * scale,
      this.getMinDistanceKm(),
      this.maxDistanceKm,
    );
  }

  /** Begins a curved spline fly-to transition to the given target body. */
  public flyTo(
    targetId: string,
    targetWorldPos: Vec3D,
    altitudeKm: number,
    radiusKm: number,
    durationSec = 1.6,
  ): void {
    this.mode = 'orbit';
    if (this.viewMode === 'free') this.viewMode = 'orbit';
    this.focusId = targetId;
    this.focusRadiusKm = Math.max(0.05, radiusKm);
    this.focusPos = { ...targetWorldPos };

    const safeAlt = Math.max(this.getMinAltitudeKm(), altitudeKm);
    const targetDist = clamp(
      this.focusRadiusKm + safeAlt,
      this.getMinDistanceKm(),
      this.maxDistanceKm,
    );

    const startOffset = subVec3(this.currentPos, targetWorldPos);
    const startDist = Math.hypot(startOffset.x, startOffset.y, startOffset.z);
    const targetOffsetDir = normalizeVec3(startOffset, { x: 0.55, y: 0.35, z: 0.75 });
    const endPos = addVec3(targetWorldPos, scaleVec3(targetOffsetDir, targetDist));

    const mid = lerpVec3(this.currentPos, endPos, 0.5);
    const chord = Math.max(startDist, distanceVec3(this.currentPos, endPos));
    const lift = Math.min(chord * 0.25, Math.max(radiusKm * 2.5, targetDist * 0.6));
    const controlPos = addVec3(mid, { x: 0, y: lift, z: 0 });

    this.flyToState = {
      targetId,
      startPos: { ...this.currentPos },
      controlPos,
      targetOffsetDir,
      targetDistanceKm: targetDist,
      targetRadiusKm: this.focusRadiusKm,
      elapsedSec: 0,
      durationSec: clamp(durationSec, 0.3, 6.0),
    };
  }

  /** Flies smoothly to a specific outward unit direction from target center (used by landmarks & view links). */
  public flyToDirection(
    targetId: string,
    targetWorldPos: Vec3D,
    outwardUnitDir: Vec3D,
    altitudeKm: number,
    radiusKm: number,
    durationSec = 1.8,
  ): void {
    this.mode = 'orbit';
    if (this.viewMode === 'free') this.viewMode = 'orbit';
    this.focusId = targetId;
    this.focusRadiusKm = Math.max(0.05, radiusKm);
    this.focusPos = { ...targetWorldPos };

    const safeAlt = Math.max(this.getMinAltitudeKm(), altitudeKm);
    const targetDist = clamp(
      this.focusRadiusKm + safeAlt,
      this.getMinDistanceKm(),
      this.maxDistanceKm,
    );
    const targetOffsetDir = normalizeVec3(outwardUnitDir, { x: 0.55, y: 0.35, z: 0.75 });
    const endPos = addVec3(targetWorldPos, scaleVec3(targetOffsetDir, targetDist));
    const startDist = distanceVec3(this.currentPos, targetWorldPos);
    const mid = lerpVec3(this.currentPos, endPos, 0.5);
    const chord = Math.max(startDist, distanceVec3(this.currentPos, endPos));
    const lift = Math.min(chord * 0.28, Math.max(radiusKm * 2.2, targetDist * 0.65));
    const controlPos = addVec3(mid, { x: 0, y: lift, z: 0 });

    this.flyToState = {
      targetId,
      startPos: { ...this.currentPos },
      controlPos,
      targetOffsetDir,
      targetDistanceKm: targetDist,
      targetRadiusKm: this.focusRadiusKm,
      elapsedSec: 0,
      durationSec: clamp(durationSec, 0.3, 6.0),
    };
  }

  /** Snaps immediately to focus body at exact yaw/pitch/altitude (used by shareable view links). */
  public snapToOrbitAngles(
    targetId: string,
    targetWorldPos: Vec3D,
    altitudeKm: number,
    radiusKm: number,
    yawRad: number,
    pitchRad: number,
  ): void {
    this.cancelFlyTo();
    this.mode = 'orbit';
    this.viewMode = 'orbit';
    this.focusId = targetId;
    this.focusRadiusKm = Math.max(0.05, radiusKm);
    this.focusPos = { ...targetWorldPos };
    const dist = clamp(
      this.focusRadiusKm + Math.max(this.getMinAltitudeKm(), altitudeKm),
      this.getMinDistanceKm(),
      this.maxDistanceKm,
    );
    this.orbitYaw = Number.isFinite(yawRad) ? yawRad : 0.65;
    this.orbitPitch = clamp(Number.isFinite(pitchRad) ? pitchRad : 0.35, -MAX_PITCH_RAD, MAX_PITCH_RAD);
    this.orbitDistanceKm = dist;
    this.targetYaw = this.orbitYaw;
    this.targetPitch = this.orbitPitch;
    this.targetDistanceKm = dist;
    this.orbitTilt = 0;
    this.targetTilt = 0;
    this.syncOrbitPose(targetWorldPos);
  }

  /** Snaps immediately to focus body (used for reset / initial frame). */
  public snapToFocus(
    targetId: string,
    targetWorldPos: Vec3D,
    altitudeKm: number,
    radiusKm: number,
  ): void {
    this.cancelFlyTo();
    this.mode = 'orbit';
    this.viewMode = 'orbit';
    this.focusId = targetId;
    this.focusRadiusKm = Math.max(0.05, radiusKm);
    this.focusPos = { ...targetWorldPos };
    const dist = clamp(
      this.focusRadiusKm + Math.max(this.getMinAltitudeKm(), altitudeKm),
      this.getMinDistanceKm(),
      this.maxDistanceKm,
    );
    this.orbitDistanceKm = dist;
    this.targetDistanceKm = dist;
    this.orbitTilt = 0;
    this.targetTilt = 0;
    this.syncOrbitPose(targetWorldPos);
  }

  public cancelFlyTo(): void {
    if (!this.flyToState) return;
    const offset = subVec3(this.currentPos, this.focusPos);
    const dist = Math.max(this.getMinDistanceKm(), Math.hypot(offset.x, offset.y, offset.z));
    const dir = normalizeVec3(offset, { x: 0, y: 0.3, z: 1 });
    this.orbitYaw = Math.atan2(dir.x, dir.z);
    this.orbitPitch = Math.asin(clamp(dir.y, -0.99, 0.99));
    this.orbitDistanceKm = clamp(dist, this.getMinDistanceKm(), this.maxDistanceKm);
    this.targetYaw = this.orbitYaw;
    this.targetPitch = clamp(this.orbitPitch, -MAX_PITCH_RAD, MAX_PITCH_RAD);
    this.targetDistanceKm = this.orbitDistanceKm;
    this.flyToState = null;
  }

  /**
   * Advances camera kinematics by dtSec (clamped for stability) against
   * the current world position of the focused body.
   */
  public step(
    dtSec: number,
    focusWorldPos: Vec3D,
    focusRadiusKm: number,
    flightInput?: FlightInput,
  ): CameraPose {
    const dt = clamp(dtSec, 0, 0.1);
    this.focusPos = { ...focusWorldPos };
    this.focusRadiusKm = Math.max(0.05, focusRadiusKm);

    const hasFlightInput =
      flightInput !== undefined &&
      (Math.abs(flightInput.forward) > 1e-4 ||
        Math.abs(flightInput.right) > 1e-4 ||
        Math.abs(flightInput.up) > 1e-4);

    if (hasFlightInput) {
      if (this.mode !== 'free') {
        this.setMode('free');
      }
      this.cancelFlyTo();
    }

    if (this.flyToState) {
      this.stepFlyTo(dt, focusWorldPos);
    } else if (this.mode === 'free') {
      this.stepFreeFlight(dt, focusWorldPos, flightInput);
    } else {
      this.stepOrbit(dt, focusWorldPos);
    }

    // Clamp & update elastic observable-universe boundary flag
    this.currentPos = this.enforceBoundaryPosition(this.currentPos);
    if (this.mode === 'free') {
      this.freePos = { ...this.currentPos };
    }
    const distFromCenter = distanceVec3(this.currentPos, this.boundaryCenter);
    // For galactic-scale boundaries, measure in true light-years from Galactic Center
    // so Earth/ISS/Saturn/Pluto (~26.7k ly) never falsely trigger the outer rim badge.
    if (this.boundaryRadiusKm >= GALAXY_BASE_KM) {
      const distLy = worldKmToGalacticLy(distFromCenter);
      this.nearBoundary = distLy >= OBSERVABLE_UNIVERSE_RADIUS_LY * BOUNDARY_ALERT_RATIO;
    } else {
      this.nearBoundary = distFromCenter >= this.boundaryRadiusKm * BOUNDARY_ALERT_RATIO;
    }

    return this.buildPose(focusWorldPos);
  }

  public getPose(): CameraPose {
    return this.buildPose(this.focusPos);
  }

  private buildPose(focusWorldPos: Vec3D): CameraPose {
    const dist = distanceVec3(this.currentPos, focusWorldPos);
    return {
      position: { ...this.currentPos },
      forward: { ...this.currentForward },
      up: { ...this.currentUp },
      right: { ...this.currentRight },
      mode: this.mode,
      viewMode: this.viewMode,
      flightGear: this.flightGear,
      focusId: this.focusId,
      distanceKm: dist,
      altitudeKm: Math.max(0, dist - this.focusRadiusKm),
      yawRad: this.mode === 'free' ? this.freeYaw : this.orbitYaw,
      pitchRad: this.mode === 'free' ? this.freePitch : this.orbitPitch,
      tiltDeg: (this.orbitTilt * 180) / Math.PI,
      isFlyingTo: this.flyToState !== null,
      nearBoundary: this.nearBoundary,
    };
  }

  private getMinAltitudeKm(): number {
    // Allow atmospheric / surface dive on every planet, dwarf, moon, exoplanet, and asteroid
    if (this.focusId === 'earth') return 18;
    if (this.focusRadiusKm < 50) return Math.max(0.8, this.focusRadiusKm * 0.25);
    return Math.max(8, this.focusRadiusKm * 0.045);
  }

  private getMinDistanceKm(): number {
    return this.focusRadiusKm + this.getMinAltitudeKm();
  }

  private enforceBoundaryPosition(pos: Vec3D): Vec3D {
    const safePos = {
      x: Number.isFinite(pos.x) ? pos.x : this.boundaryCenter.x,
      y: Number.isFinite(pos.y) ? pos.y : this.boundaryCenter.y,
      z: Number.isFinite(pos.z) ? pos.z : this.boundaryCenter.z,
    };
    const offset = subVec3(safePos, this.boundaryCenter);
    const dist = Math.hypot(offset.x, offset.y, offset.z);
    const maxR = this.boundaryRadiusKm * BOUNDARY_HARD_RATIO;
    if (dist > maxR && Number.isFinite(dist)) {
      return addVec3(this.boundaryCenter, scaleVec3(offset, maxR / dist));
    }
    return safePos;
  }

  private stepFlyTo(dt: number, focusWorldPos: Vec3D): void {
    const st = this.flyToState!;
    st.elapsedSec += dt;
    const rawT = clamp(st.elapsedSec / st.durationSec, 0, 1);
    const t = easeInOutCubic(rawT);

    const endPos = addVec3(focusWorldPos, scaleVec3(st.targetOffsetDir, st.targetDistanceKm));
    const a = lerpVec3(st.startPos, st.controlPos, t);
    const b = lerpVec3(st.controlPos, endPos, t);
    this.currentPos = lerpVec3(a, b, t);

    const lookDir = normalizeVec3(subVec3(focusWorldPos, this.currentPos), { x: 0, y: 0, z: -1 });
    const worldUp = { x: 0, y: 1, z: 0 };
    const right = normalizeVec3(crossVec3(lookDir, worldUp), { x: 1, y: 0, z: 0 });
    const up = normalizeVec3(crossVec3(right, lookDir), worldUp);
    this.currentForward = lookDir;
    this.currentRight = right;
    this.currentUp = up;

    if (rawT >= 1) {
      this.orbitYaw = Math.atan2(st.targetOffsetDir.x, st.targetOffsetDir.z);
      this.orbitPitch = Math.asin(clamp(st.targetOffsetDir.y, -0.99, 0.99));
      this.orbitDistanceKm = st.targetDistanceKm;
      this.targetYaw = this.orbitYaw;
      this.targetPitch = clamp(this.orbitPitch, -MAX_PITCH_RAD, MAX_PITCH_RAD);
      this.targetDistanceKm = st.targetDistanceKm;
      this.flyToState = null;
    }
  }

  private stepOrbit(dt: number, focusWorldPos: Vec3D): void {
    const smooth = 1 - Math.exp(-9.5 * this.dampingScale * dt);
    const zoomSmooth = 1 - Math.exp(-10.5 * this.dampingScale * dt);

    this.orbitYaw += (this.targetYaw - this.orbitYaw) * smooth;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * smooth;
    this.orbitDistanceKm += (this.targetDistanceKm - this.orbitDistanceKm) * zoomSmooth;

    const altRatio = (this.orbitDistanceKm - this.focusRadiusKm) / this.focusRadiusKm;
    const autoTiltRad = this.autoTilt
      ? (1 - smoothstep(0.08, 1.85, altRatio)) * (40 * Math.PI) / 180
      : 0;
    const horizonBase = this.viewMode === 'horizon' ? HORIZON_LOCK_TILT_RAD : 0;
    const desiredTilt = clamp(Math.max(this.targetTilt, autoTiltRad, horizonBase), 0, MAX_TILT_RAD);
    this.orbitTilt += (desiredTilt - this.orbitTilt) * smooth;

    this.syncOrbitPose(focusWorldPos);
  }

  private syncOrbitPose(focusWorldPos: Vec3D): void {
    const cosP = Math.cos(this.orbitPitch);
    const offset = {
      x: Math.sin(this.orbitYaw) * cosP * this.orbitDistanceKm,
      y: Math.sin(this.orbitPitch) * this.orbitDistanceKm,
      z: Math.cos(this.orbitYaw) * cosP * this.orbitDistanceKm,
    };
    this.currentPos = addVec3(focusWorldPos, offset);

    const toCenter = normalizeVec3(scaleVec3(offset, -1), { x: 0, y: 0, z: -1 });
    const worldUp = { x: 0, y: 1, z: 0 };
    const right = normalizeVec3(crossVec3(toCenter, worldUp), { x: 1, y: 0, z: 0 });
    const baseUp = normalizeVec3(crossVec3(right, toCenter), worldUp);

    if (this.orbitTilt > 1e-4) {
      const cosT = Math.cos(this.orbitTilt);
      const sinT = Math.sin(this.orbitTilt);
      this.currentForward = normalizeVec3(
        addVec3(scaleVec3(toCenter, cosT), scaleVec3(baseUp, sinT)),
        toCenter,
      );
      this.currentRight = right;
      this.currentUp = normalizeVec3(crossVec3(right, this.currentForward), baseUp);
    } else {
      this.currentForward = toCenter;
      this.currentRight = right;
      this.currentUp = baseUp;
    }
  }

  private stepFreeFlight(dt: number, focusWorldPos: Vec3D, input?: FlightInput): void {
    const basis = computeBasisFromAngles(this.freeYaw, this.freePitch);
    this.currentForward = basis.forward;
    this.currentRight = basis.right;
    this.currentUp = basis.up;

    const alt = Math.max(10, distanceVec3(this.freePos, focusWorldPos) - this.focusRadiusKm);
    const gearMult = FLIGHT_GEAR_MULTIPLIERS[this.flightGear];
    const speed = computeAdaptiveFlightSpeed(alt, input?.boost ?? false) * gearMult;

    const desiredDir = input
      ? addVec3(
          addVec3(scaleVec3(basis.forward, input.forward), scaleVec3(basis.right, input.right)),
          scaleVec3(basis.up, input.up),
        )
      : { x: 0, y: 0, z: 0 };

    const dirLen = Math.hypot(desiredDir.x, desiredDir.y, desiredDir.z);
    const targetVel =
      dirLen > 1e-4 ? scaleVec3(desiredDir, speed / Math.max(1, dirLen)) : { x: 0, y: 0, z: 0 };

    const damping = 1 - Math.exp(-7.5 * dt);
    this.freeVel = lerpVec3(this.freeVel, targetVel, damping);

    // Smooth elastic outward velocity damping near the observable-universe boundary
    const toRim = subVec3(this.freePos, this.boundaryCenter);
    const distFromCenter = Math.hypot(toRim.x, toRim.y, toRim.z);
    const softStart = this.boundaryRadiusKm * BOUNDARY_SOFT_RATIO;
    const hardRim = this.boundaryRadiusKm * BOUNDARY_HARD_RATIO;
    if (distFromCenter > softStart && distFromCenter > 1e-6) {
      const outwardDir = scaleVec3(toRim, 1 / distFromCenter);
      const vOut = dotVec3(this.freeVel, outwardDir);
      if (vOut > 0) {
        const rimFactor = 1 - smoothstep(softStart, hardRim, distFromCenter);
        const removeOut = scaleVec3(outwardDir, vOut * (1 - rimFactor));
        this.freeVel = subVec3(this.freeVel, removeOut);
      }
    }

    this.freePos = this.enforceBoundaryPosition(addVec3(this.freePos, scaleVec3(this.freeVel, dt)));
    this.currentPos = { ...this.freePos };
  }
}
