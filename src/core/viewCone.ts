/**
 * Pure Float64 padded View-Cone Culler & angular-size LOD helpers (zero Three.js or DOM).
 * Keeps objects entering a +24° pre-warm margin beyond the viewport corners awake so fast
 * camera pans never pop-in, while sleeping everything strictly behind the camera or sub-pixel.
 */

export const DEFAULT_CONE_PAD_DEG = 24;

export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ViewConeState {
  readonly enabled: boolean;
  readonly forwardX: number;
  readonly forwardY: number;
  readonly forwardZ: number;
  readonly halfAngleRad: number;
  readonly cosHalfAngle: number;
  readonly sinHalfAngle: number;
  readonly nearSafetyRadius: number;
}

export interface CullStats {
  visibleCount: number;
  culledCount: number;
}

const DEG2RAD = Math.PI / 180;

export function createCullStats(): CullStats {
  return { visibleCount: 0, culledCount: 0 };
}

export function resetCullStats(stats: CullStats): void {
  stats.visibleCount = 0;
  stats.culledCount = 0;
}

export function buildViewCone(
  forward: Vec3Like,
  fovDeg: number,
  aspect: number,
  padDeg = DEFAULT_CONE_PAD_DEG,
  nearSafetyRadius = 150,
  enabled = true,
): ViewConeState {
  const fLen = Math.hypot(forward.x, forward.y, forward.z);
  const fx = fLen > 1e-12 ? forward.x / fLen : 0;
  const fy = fLen > 1e-12 ? forward.y / fLen : 0;
  const fz = fLen > 1e-12 ? forward.z / fLen : -1;

  const safeFov = Math.max(10, Math.min(140, Number.isFinite(fovDeg) ? fovDeg : 52));
  const safeAspect = Math.max(0.4, Math.min(5.0, Number.isFinite(aspect) ? aspect : 16 / 9));
  const safePad = Math.max(0, Math.min(90, Number.isFinite(padDeg) ? padDeg : DEFAULT_CONE_PAD_DEG));

  // Diagonal corner half-FOV guarantees zero clipping near viewport corners + generous pre-warm margin
  const tanHalfV = Math.tan(safeFov * 0.5 * DEG2RAD);
  const tanHalfH = tanHalfV * safeAspect;
  const diagHalfRad = Math.atan(Math.hypot(tanHalfH, tanHalfV));
  const halfAngleRad = Math.min(Math.PI * 0.99, Math.max(0.05, diagHalfRad + safePad * DEG2RAD));

  return {
    enabled,
    forwardX: fx,
    forwardY: fy,
    forwardZ: fz,
    halfAngleRad,
    cosHalfAngle: Math.cos(halfAngleRad),
    sinHalfAngle: Math.sin(halfAngleRad),
    nearSafetyRadius: Math.max(0, Number.isFinite(nearSafetyRadius) ? nearSafetyRadius : 0),
  };
}

/**
 * Exact sphere vs. padded view-cone visibility test in camera-relative coordinates.
 * Always returns true when disabled or when the sphere touches the near-field safety bubble.
 */
export function isSphereInViewCone(
  relX: number,
  relY: number,
  relZ: number,
  radius: number,
  cone: ViewConeState,
): boolean {
  if (!cone.enabled) return true;
  if (!Number.isFinite(relX) || !Number.isFinite(relY) || !Number.isFinite(relZ)) return false;

  const r = Math.max(0, Number.isFinite(radius) ? radius : 0);
  const safeR = r + cone.nearSafetyRadius;
  const distSq = relX * relX + relY * relY + relZ * relZ;
  if (distSq <= safeR * safeR) return true;
  if (cone.halfAngleRad >= Math.PI - 1e-4) return true;

  const dist = Math.sqrt(distSq);
  const proj = relX * cone.forwardX + relY * cone.forwardY + relZ * cone.forwardZ;
  const cosCenter = Math.max(-1, Math.min(1, proj / dist));

  // Fast reject-free accept when sphere center itself lies inside the cone
  if (cosCenter >= cone.cosHalfAngle) return true;

  const angCenter = Math.acos(cosCenter);
  const angRadius = Math.asin(Math.min(1, r / dist));
  return angCenter - angRadius <= cone.halfAngleRad;
}

/** Computes apparent angular diameter in radians (used for black hole & shell LOD). */
export function computeAngularSizeRad(dist: number, radius: number): number {
  const r = Math.max(0, Number.isFinite(radius) ? radius : 0);
  if (!Number.isFinite(dist) || dist <= 0) return Math.PI * 2;
  return 2 * Math.atan(r / dist);
}

export function recordCullDecision(stats: CullStats, visible: boolean): boolean {
  if (visible) stats.visibleCount += 1;
  else stats.culledCount += 1;
  return visible;
}
