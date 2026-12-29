import { SiderealTime } from 'astronomy-engine';
import { ObserverLocation } from './skyMath';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export type CameraMode = 'orbit' | 'solar' | 'galaxy' | 'surface';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LocalEnuBasis {
  east: Vec3;
  up: Vec3;
  south: Vec3;
  north: Vec3;
}

export interface MatrixRows {
  rowX: Vec3;
  rowY: Vec3;
  rowZ: Vec3;
}

export const BRAZIL_CAPITAL: ObserverLocation = {
  name: 'Brasília, DF',
  lat: -15.79,
  lon: -47.88,
  elevation: 1172,
};

/** Returns Greenwich Mean Sidereal Time in hours [0, 24) for a given Date. */
export function getGmstHours(date: Date): number {
  return SiderealTime(date);
}

/** Normalizes azimuth degrees to [0, 360). */
export function normalizeAzimuthDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const mod = ((deg % 360) + 360) % 360;
  return mod === 360 ? 0 : mod;
}

/** Normalizes longitude degrees to (-180, 180]. */
export function normalizeLongitudeDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let norm = ((deg % 360) + 360) % 360;
  if (norm > 180) norm -= 360;
  if (norm === -180) norm = 180;
  return norm === 0 ? 0 : norm;
}

/**
 * Converts local horizontal coordinates (Alt, Az in degrees) into a 3D vector
 * matching AGENTS.md Rule 3:
 * +Y = zenith, -Z = North (0°), +X = East (90°), +Z = South (180°), -X = West (270°).
 */
export function altAzToLocalVec3(
  altDeg: number,
  azDeg: number,
  radius = 1,
): Vec3 {
  const safeRadius = Number.isFinite(radius) ? radius : 1;
  if (!Number.isFinite(altDeg) || !Number.isFinite(azDeg)) {
    return { x: 0, y: 0, z: -safeRadius };
  }
  const altRad = altDeg * DEG2RAD;
  const azRad = azDeg * DEG2RAD;
  const cosAlt = Math.cos(altRad);
  return {
    x: safeRadius * cosAlt * Math.sin(azRad),
    y: safeRadius * Math.sin(altRad),
    z: -safeRadius * cosAlt * Math.cos(azRad),
  };
}

/**
 * Converts geodetic latitude/longitude (degrees) into a right-handed Earth-fixed 3D vector:
 * +Y = North Pole, +X = (0°, 0°), -Z = (0°, +90°E), +Z = (0°, -90°W).
 */
export function latLonToGlobeVec3(
  latDeg: number,
  lonDeg: number,
  radius = 1,
): Vec3 {
  const safeRadius = Number.isFinite(radius) ? radius : 1;
  if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) {
    return { x: safeRadius, y: 0, z: 0 };
  }
  const latRad = latDeg * DEG2RAD;
  const lonRad = lonDeg * DEG2RAD;
  const cosLat = Math.cos(latRad);
  return {
    x: safeRadius * cosLat * Math.cos(lonRad),
    y: safeRadius * Math.sin(latRad),
    z: -safeRadius * cosLat * Math.sin(lonRad),
  };
}

/** Converts J2000 equatorial coordinates (RA in hours, Dec in degrees) to a 3D unit/scaled vector. */
export function raDecToEquatorialVec3(
  raHours: number,
  decDeg: number,
  radius = 1,
): Vec3 {
  const safeRadius = Number.isFinite(radius) ? radius : 1;
  if (!Number.isFinite(raHours) || !Number.isFinite(decDeg)) {
    return { x: safeRadius, y: 0, z: 0 };
  }
  return latLonToGlobeVec3(decDeg, raHours * 15, safeRadius);
}

/** Computes right-handed local tangent basis (east = +X, up = +Y, south = +Z) at (lat, lon). */
export function getLocalEnuBasis(
  latDeg: number,
  lonDeg: number,
): LocalEnuBasis {
  const safeLat = Number.isFinite(latDeg) ? latDeg : 0;
  const safeLon = Number.isFinite(lonDeg) ? lonDeg : 0;
  const latRad = safeLat * DEG2RAD;
  const lonRad = safeLon * DEG2RAD;
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);

  const east: Vec3 = {
    x: -sinLon,
    y: 0,
    z: -cosLon,
  };
  const up: Vec3 = {
    x: cosLat * cosLon,
    y: sinLat,
    z: -cosLat * sinLon,
  };
  const south: Vec3 = {
    x: sinLat * cosLon,
    y: -cosLat,
    z: -sinLat * sinLon,
  };
  const north: Vec3 = {
    x: -south.x,
    y: -south.y,
    z: -south.z,
  };

  return { east, up, south, north };
}

/** Converts observer horizontal (Alt, Az) direction at (obsLat, obsLon) into Earth-fixed 3D coordinates. */
export function altAzToEcefVec3(
  altDeg: number,
  azDeg: number,
  obsLatDeg: number,
  obsLonDeg: number,
  radius = 1,
): Vec3 {
  const v = altAzToLocalVec3(altDeg, azDeg, radius);
  const { east, up, south } = getLocalEnuBasis(obsLatDeg, obsLonDeg);
  return {
    x: v.x * east.x + v.y * up.x + v.z * south.x,
    y: v.x * east.y + v.y * up.y + v.z * south.y,
    z: v.x * east.z + v.y * up.z + v.z * south.z,
  };
}

/** Converts J2000 (RA hours, Dec deg) at GMST (hours) into Earth-fixed 3D coordinates. */
export function raDecToEcefVec3(
  raHours: number,
  decDeg: number,
  gmstHours: number,
  radius = 1,
): Vec3 {
  const safeRadius = Number.isFinite(radius) ? radius : 1;
  if (
    !Number.isFinite(raHours) ||
    !Number.isFinite(decDeg) ||
    !Number.isFinite(gmstHours)
  ) {
    return { x: safeRadius, y: 0, z: 0 };
  }
  return latLonToGlobeVec3(decDeg, (raHours - gmstHours) * 15, safeRadius);
}

/**
 * Returns the 3x3 rotation matrix rows transforming a J2000 equatorial vector
 * into local horizontal coordinates (+X East, +Y Zenith, +Z South) for observer latitude & LST.
 */
export function getEquatorialToLocalBasisRows(
  latDeg: number,
  lstHours: number,
): MatrixRows {
  const safeLst = Number.isFinite(lstHours) ? lstHours : 0;
  const { east, up, south } = getLocalEnuBasis(latDeg, safeLst * 15);
  return { rowX: east, rowY: up, rowZ: south };
}

/** Returns true if a point on a sphere centered at origin faces the camera. */
export function isPointOnVisibleHemisphere(
  point: Vec3,
  cameraPos: Vec3,
): boolean {
  const r2 = point.x * point.x + point.y * point.y + point.z * point.z;
  if (!Number.isFinite(r2) || r2 <= 0) return false;
  const dot =
    point.x * (cameraPos.x - point.x) +
    point.y * (cameraPos.y - point.y) +
    point.z * (cameraPos.z - point.z);
  return Number.isFinite(dot) && dot > 0;
}

/** Returns true if the line segment from origin to target intersects the interior of a sphere at (0,0,0). */
export function isRayBlockedBySphere(
  origin: Vec3,
  target: Vec3,
  sphereRadius: number,
): boolean {
  if (!Number.isFinite(sphereRadius) || sphereRadius <= 0) return false;
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dz = target.z - origin.z;
  const lenSq = dx * dx + dy * dy + dz * dz;
  if (!Number.isFinite(lenSq) || lenSq <= 1e-12) return false;

  const rawT = -(origin.x * dx + origin.y * dy + origin.z * dz) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const cx = origin.x + t * dx;
  const cy = origin.y + t * dy;
  const cz = origin.z + t * dz;
  return cx * cx + cy * cy + cz * cz < sphereRadius * sphereRadius;
}

/** Computes initial great-circle bearing in degrees [0, 360) from (lat1, lon1) to (lat2, lon2). */
export function computeInitialBearingDeg(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
): number {
  if (
    !Number.isFinite(lat1Deg) ||
    !Number.isFinite(lon1Deg) ||
    !Number.isFinite(lat2Deg) ||
    !Number.isFinite(lon2Deg)
  ) {
    return 0;
  }
  const lat1 = lat1Deg * DEG2RAD;
  const lat2 = lat2Deg * DEG2RAD;
  const dLon = (lon2Deg - lon1Deg) * DEG2RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return normalizeAzimuthDeg(Math.atan2(y, x) * RAD2DEG);
}

/** Computes spherical central angular distance in degrees between two lat/lon points. */
export function computeAngularDistanceDeg(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
): number {
  if (
    !Number.isFinite(lat1Deg) ||
    !Number.isFinite(lon1Deg) ||
    !Number.isFinite(lat2Deg) ||
    !Number.isFinite(lon2Deg)
  ) {
    return 0;
  }
  const lat1 = lat1Deg * DEG2RAD;
  const lat2 = lat2Deg * DEG2RAD;
  const dLat = lat2 - lat1;
  const dLon = (lon2Deg - lon1Deg) * DEG2RAD;
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLon = Math.sin(dLon / 2);
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLon * sinHalfLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return c * RAD2DEG;
}
