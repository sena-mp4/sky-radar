/**
 * Pure double-precision (Float64) universe math, Floating Origin helpers,
 * and continuous 4-scale director (zero Three.js / DOM dependencies).
 *
 * World coordinate unit: kilometers (km) in Float64.
 * - Solar System origin: Sun at (0, 0, 0).
 * - Right-handed Y-up ecliptic-aligned frame.
 * - Galactic distances sit strictly beyond the entire Solar System (>= 100× Pluto's
 *   orbital radius) with smooth logarithmic compression out to the observable rim.
 */

export const KM_PER_AU = 149_597_870.7;
export const KM_PER_LIGHT_YEAR = 9.4607304725808e12;
export const EARTH_RADIUS_KM = 6_371.0;
export const PLUTO_ORBIT_KM = 39.48 * KM_PER_AU; // ~5.906e9 km

/**
 * Galactic inner Gulf sits >= 100× Pluto's orbital radius (including aphelion ~6.996e9 km)
 * so the Milky Way spiral, stars, exoplanets, and nebulae never intersect planetary orbits.
 */
export const GALAXY_BASE_KM = 7.5e11; // ~127× Pluto semi-major / ~107× aphelion
export const GALAXY_LOG_SCALE_KM = 1.1e12; // smooth stretch for 0..120k ly
export const GALAXY_SUN_DISTANCE_LY = 26_670;
export const GALAXY_RADIUS_LY = 52_850;
export const OBSERVABLE_UNIVERSE_RADIUS_LY = 120_000;

export interface Vec3D {
  x: number;
  y: number;
  z: number;
}

/** Float32-safe camera-relative vector passed to GPU/renderer. */
export interface Vec3F {
  x: number;
  y: number;
  z: number;
}

export type ScalePlane = 'atmosphere' | 'planet' | 'solar' | 'galaxy';

export interface ScaleWeights {
  atmosphere: number;
  planet: number;
  solar: number;
  galaxy: number;
  dominant: ScalePlane;
  /** Smooth 0..1 logarithmic altitude factor (0 = surface, 1 = galactic rim). */
  normalizedLogAlt: number;
}

export function vec3(x = 0, y = 0, z = 0): Vec3D {
  return { x, y, z };
}

export function addVec3(a: Vec3D, b: Vec3D): Vec3D {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3D, b: Vec3D): Vec3D {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(a: Vec3D, s: number): Vec3D {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dotVec3(a: Vec3D, b: Vec3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3D, b: Vec3D): Vec3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function lengthVec3(a: Vec3D): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function distanceVec3(a: Vec3D, b: Vec3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function normalizeVec3(a: Vec3D, fallback: Vec3D = { x: 0, y: 1, z: 0 }): Vec3D {
  const len = Math.hypot(a.x, a.y, a.z);
  if (!Number.isFinite(len) || len < 1e-12) {
    return { x: fallback.x, y: fallback.y, z: fallback.z };
  }
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}

export function lerpVec3(a: Vec3D, b: Vec3D, t: number): Vec3D {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Floating Origin transform: computes worldPos - cameraWorldPos in Float64
 * so the render camera remains pinned at (0, 0, 0) without Float32 vertex jitter.
 */
export function worldToCameraRelative(worldPos: Vec3D, cameraWorldPos: Vec3D): Vec3F {
  return {
    x: Math.fround(worldPos.x - cameraWorldPos.x),
    y: Math.fround(worldPos.y - cameraWorldPos.y),
    z: Math.fround(worldPos.z - cameraWorldPos.z),
  };
}

/** Checks whether a camera-relative offset fits safely inside GPU Float32 precision bounds. */
export function isWithinRenderSafeRange(offset: Vec3F, maxMagnitude = 2.5e13): boolean {
  const m = Math.hypot(offset.x, offset.y, offset.z);
  return Number.isFinite(m) && m <= maxMagnitude;
}

/**
 * Logarithmically compresses galactic distances (light-years) into continuous
 * world-km coordinates strictly beyond the outer Solar System (>= GALAXY_BASE_KM).
 */
export function galacticLyToWorldKm(ly: number): number {
  const safeLy = Math.max(0, Number.isFinite(ly) ? ly : 0);
  if (safeLy === 0) return 0;
  return GALAXY_BASE_KM + GALAXY_LOG_SCALE_KM * Math.log10(1 + safeLy / 1_500);
}

/** Inverse approximation of galacticLyToWorldKm for HUD telemetry readouts. */
export function worldKmToGalacticLy(worldKm: number): number {
  const safeKm = Math.max(0, Number.isFinite(worldKm) ? worldKm : 0);
  if (safeKm <= GALAXY_BASE_KM) return 0;
  return (Math.pow(10, (safeKm - GALAXY_BASE_KM) / GALAXY_LOG_SCALE_KM) - 1) * 1_500;
}

/** Maximum world-km radius of the navigable observable universe around Galactic Center. */
export const OBSERVABLE_UNIVERSE_RADIUS_KM =
  GALAXY_LOG_SCALE_KM * Math.log10(1 + OBSERVABLE_UNIVERSE_RADIUS_LY / 1_500) + GALAXY_BASE_KM * 0.4;

/**
 * Computes smooth [0..1] blend weights across the 4 continuous scale planes:
 * atmosphere -> planet -> solar -> galaxy.
 */
export function computeScaleWeights(
  altitudeToFocusKm: number,
  heliocentricDistanceKm: number,
): ScaleWeights {
  const alt = Math.max(0, Number.isFinite(altitudeToFocusKm) ? altitudeToFocusKm : 0);
  const helio = Math.max(0, Number.isFinite(heliocentricDistanceKm) ? heliocentricDistanceKm : 0);

  // Smooth atmosphere band (strong below 250 km, gone by 4,500 km)
  const atmosphere = 1 - smoothstep(180, 4_500, alt);

  // Planet band (ramps in above 150 km, fades between 140k and 2.5M km)
  const planetIn = smoothstep(150, 2_200, alt);
  const planetOut = 1 - smoothstep(140_000, 2_500_000, alt);
  const planet = planetIn * planetOut;

  // Solar band (ramps in from 600k km alt or >1M km helio, holds cleanly past Pluto/Eris)
  const solarIn = Math.max(
    smoothstep(180_000, 2_800_000, alt),
    smoothstep(500_000, 5_000_000, helio),
  );
  const galaxy = smoothstep(GALAXY_BASE_KM * 0.14, GALAXY_BASE_KM * 0.92, helio);
  const solar = clamp(solarIn * (1 - galaxy * 0.92), 0, 1);

  let dominant: ScalePlane = 'planet';
  let maxWeight = planet;
  if (atmosphere >= maxWeight && atmosphere >= 0.45) {
    dominant = 'atmosphere';
    maxWeight = atmosphere;
  }
  if (solar > maxWeight) {
    dominant = 'solar';
    maxWeight = solar;
  }
  if (galaxy >= maxWeight && galaxy >= 0.35) {
    dominant = 'galaxy';
  }

  // Log10 altitude normalized over [1 km .. 3.5e12 km]
  const refDist = Math.max(1, Math.max(alt, helio > GALAXY_BASE_KM * 0.2 ? helio : 0));
  const normalizedLogAlt = clamp(Math.log10(refDist) / Math.log10(3.5e12), 0, 1);

  return {
    atmosphere: clamp(atmosphere, 0, 1),
    planet: clamp(planet, 0, 1),
    solar: clamp(solar, 0, 1),
    galaxy: clamp(galaxy, 0, 1),
    dominant,
    normalizedLogAlt,
  };
}

/**
 * Returns adaptive wheel-zoom delta factor scaled to distance so movement
 * feels silky near planetary atmospheres and effortless across light-years.
 */
export function computeAdaptiveZoomSpeed(distanceKm: number, baseRate = 0.0012): number {
  const safeDist = Math.max(1, Number.isFinite(distanceKm) ? distanceKm : 1);
  const boost = 1 + 0.14 * Math.max(0, Math.log10(safeDist) - 4);
  return baseRate * boost;
}

/**
 * Returns free-flight speed (km/s) scaled proportionally to distance from
 * the nearest reference body or origin.
 */
export function computeAdaptiveFlightSpeed(distanceKm: number, boost = false): number {
  const safeDist = Math.max(20, Number.isFinite(distanceKm) ? distanceKm : 20);
  const baseSpeed = Math.max(20, safeDist * 0.55);
  return boost ? baseSpeed * 4.0 : baseSpeed;
}

/** Formats physical world distances cleanly across meters, km, AU, and light-years. */
export function formatDistance(km: number): string {
  const abs = Math.abs(Number.isFinite(km) ? km : 0);
  if (abs < 1) {
    return `${Math.round(abs * 1000)} m`;
  }
  if (abs < 10_000) {
    return `${abs.toFixed(abs < 100 ? 1 : 0)} km`;
  }
  if (abs < 5_000_000) {
    return `${(abs / 1_000).toFixed(1)}k km`;
  }
  if (abs < GALAXY_BASE_KM * 0.9) {
    return `${(abs / KM_PER_AU).toFixed(2)} AU`;
  }
  const ly = worldKmToGalacticLy(abs);
  if (ly < 1_000) {
    return `${ly.toFixed(1)} ly`;
  }
  return `${(ly / 1_000).toFixed(1)}k ly`;
}
