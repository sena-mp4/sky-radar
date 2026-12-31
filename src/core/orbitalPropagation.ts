/**
 * Pure SGP4 orbital propagation using `satellite.js` OMM JSON records
 * (zero Three.js or DOM imports).
 * Propagates live Earth-centered positions in kilometers aligned with Earth's
 * Three.js equirectangular sphere orientation and axial tilt.
 */

import {
  eciToGeodetic,
  gstime,
  json2satrec,
  propagate,
  type OMMJsonObject,
  type SatRec,
} from 'satellite.js';
import { latLonToSphereUnitVec } from './earthTiles';
import { EARTH_RADIUS_KM, addVec3, type Vec3D } from './universeScale';

export const MAX_ACTIVE_SATELLITES = 80;
export const EARTH_ROTATION_PERIOD_HOURS = 23.934;
export const EARTH_AXIAL_TILT_RAD = (23.44 * Math.PI) / 180;
const RAD2DEG = 180 / Math.PI;

/** Computes Earth's exact Y axial spin matching SolarLayer so tiles and satellites stay locked. */
export function getEarthRotationYRad(simDate: Date): number {
  const simHours = simDate.getTime() / 3_600_000;
  return ((simHours / EARTH_ROTATION_PERIOD_HOURS) * Math.PI * 2) % (Math.PI * 2);
}

export type SatelliteCategory = 'station' | 'science' | 'other';

export interface SatelliteOmmRecord {
  OBJECT_NAME: string;
  OBJECT_ID: string;
  EPOCH: string;
  MEAN_MOTION: number;
  ECCENTRICITY: number;
  INCLINATION: number;
  RA_OF_ASC_NODE: number;
  ARG_OF_PERICENTER: number;
  MEAN_ANOMALY: number;
  EPHEMERIS_TYPE: number;
  CLASSIFICATION_TYPE: string;
  NORAD_CAT_ID: number;
  ELEMENT_SET_NO: number;
  REV_AT_EPOCH: number;
  BSTAR: number;
  MEAN_MOTION_DOT: number;
  MEAN_MOTION_DDOT: number;
}

export interface CompiledSatellite {
  readonly id: string;
  readonly noradId: number;
  readonly name: string;
  readonly category: SatelliteCategory;
  readonly periodMinutes: number;
  readonly satrec: SatRec;
}

export interface OrbitalBodyState {
  readonly id: string;
  readonly noradId: number;
  readonly name: string;
  readonly category: SatelliteCategory;
  /** Earth-centered rotated world position (km offset relative to Earth center). */
  readonly relPosKm: Vec3D;
  /** Full universe Float64 world position (km from Sun). */
  readonly worldPosKm: Vec3D;
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly altitudeKm: number;
  readonly velocityKms: number;
}

export function classifySatellite(name: string, noradId: number): SatelliteCategory {
  const upper = name.toUpperCase();
  if (
    noradId === 25544 ||
    noradId === 48274 ||
    upper.includes('ISS') ||
    upper.includes('ZARYA') ||
    upper.includes('TIANGONG') ||
    upper.includes('CSS')
  ) {
    return 'station';
  }
  if (
    noradId === 20580 ||
    upper.includes('HST') ||
    upper.includes('HUBBLE') ||
    upper.includes('SENTINEL') ||
    upper.includes('AQUA') ||
    upper.includes('TERRA') ||
    upper.includes('LANDSAT') ||
    upper.includes('NOAA') ||
    upper.includes('ICESAT') ||
    upper.includes('SWOT') ||
    upper.includes('AURA') ||
    upper.includes('CALIPSO')
  ) {
    return 'science';
  }
  return 'other';
}

export function makeSatelliteId(name: string, noradId: number): string {
  if (noradId === 25544) return 'iss';
  if (noradId === 20580) return 'sat-hubble';
  if (noradId === 48274) return 'sat-tiangong';
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  return `sat-${slug || noradId}`;
}

function toFinite(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** Validates, deduplicates by NORAD_CAT_ID, and caps raw OMM JSON arrays. */
export function sanitizeOmmRecords(
  raw: unknown,
  maxCount = MAX_ACTIVE_SATELLITES,
): SatelliteOmmRecord[] {
  if (!Array.isArray(raw)) return [];
  const cap = Math.max(1, Math.min(MAX_ACTIVE_SATELLITES, Math.floor(maxCount)));
  const seen = new Set<number>();
  const out: SatelliteOmmRecord[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const name = typeof r.OBJECT_NAME === 'string' ? r.OBJECT_NAME.trim() : '';
    const noradId = Math.floor(toFinite(r.NORAD_CAT_ID, -1));
    const epoch = typeof r.EPOCH === 'string' ? r.EPOCH.trim() : '';
    const meanMotion = toFinite(r.MEAN_MOTION, Number.NaN);
    const ecc = toFinite(r.ECCENTRICITY, Number.NaN);
    const incl = toFinite(r.INCLINATION, Number.NaN);

    if (!name || noradId <= 0 || !epoch) continue;
    if (!Number.isFinite(meanMotion) || meanMotion <= 0.5 || meanMotion > 20) continue;
    if (!Number.isFinite(ecc) || ecc < 0 || ecc >= 0.99) continue;
    if (!Number.isFinite(incl) || incl < 0 || incl > 180) continue;
    if (seen.has(noradId)) continue;
    seen.add(noradId);

    out.push({
      OBJECT_NAME: name.slice(0, 48),
      OBJECT_ID: typeof r.OBJECT_ID === 'string' ? r.OBJECT_ID.trim().slice(0, 24) : '',
      EPOCH: epoch,
      MEAN_MOTION: meanMotion,
      ECCENTRICITY: ecc,
      INCLINATION: incl,
      RA_OF_ASC_NODE: toFinite(r.RA_OF_ASC_NODE),
      ARG_OF_PERICENTER: toFinite(r.ARG_OF_PERICENTER),
      MEAN_ANOMALY: toFinite(r.MEAN_ANOMALY),
      EPHEMERIS_TYPE: Math.floor(toFinite(r.EPHEMERIS_TYPE, 0)),
      CLASSIFICATION_TYPE:
        typeof r.CLASSIFICATION_TYPE === 'string' && r.CLASSIFICATION_TYPE.length > 0
          ? r.CLASSIFICATION_TYPE[0]
          : 'U',
      NORAD_CAT_ID: noradId,
      ELEMENT_SET_NO: Math.floor(toFinite(r.ELEMENT_SET_NO, 999)),
      REV_AT_EPOCH: Math.floor(toFinite(r.REV_AT_EPOCH, 0)),
      BSTAR: toFinite(r.BSTAR),
      MEAN_MOTION_DOT: toFinite(r.MEAN_MOTION_DOT),
      MEAN_MOTION_DDOT: toFinite(r.MEAN_MOTION_DDOT),
    });

    if (out.length >= cap) break;
  }

  return out;
}

/** Compiles validated OMM records into SGP4 SatRec handles, dropping bad/decayed entries. */
export function compileSatelliteCatalog(records: readonly SatelliteOmmRecord[]): CompiledSatellite[] {
  const compiled: CompiledSatellite[] = [];
  for (const rec of records) {
    try {
      const satrec = json2satrec(rec as unknown as OMMJsonObject);
      if (satrec.error !== 0) continue;
      const periodMinutes = 1440 / Math.max(0.5, rec.MEAN_MOTION);
      if (!Number.isFinite(periodMinutes) || periodMinutes < 70 || periodMinutes > 2_000) {
        continue;
      }
      compiled.push({
        id: makeSatelliteId(rec.OBJECT_NAME, rec.NORAD_CAT_ID),
        noradId: rec.NORAD_CAT_ID,
        name: rec.OBJECT_NAME,
        category: classifySatellite(rec.OBJECT_NAME, rec.NORAD_CAT_ID),
        periodMinutes,
        satrec,
      });
    } catch {
      // Skip malformed OMM element sets safely
    }
  }
  return compiled;
}

/**
 * Rotates an Earth-local vector (x, y, z) by Earth's axial spin (Y) and obliquity (Z)
 * to match Three.js `mesh.rotation.y = rotY; mesh.rotation.z = 23.44°` (default XYZ Euler).
 */
export function rotateEarthLocalToWorldOffset(
  local: Vec3D,
  earthRotationYRad: number,
  axialTiltRad = EARTH_AXIAL_TILT_RAD,
): Vec3D {
  // Three.js default Euler order 'XYZ': apply X (0), then Y (spin), then Z (tilt)
  const cosY = Math.cos(earthRotationYRad);
  const sinY = Math.sin(earthRotationYRad);
  const rx = local.x * cosY + local.z * sinY;
  const ry = local.y;
  const rz = -local.x * sinY + local.z * cosY;

  const cosZ = Math.cos(axialTiltRad);
  const sinZ = Math.sin(axialTiltRad);
  return {
    x: rx * cosZ - ry * sinZ,
    y: rx * sinZ + ry * cosZ,
    z: rz,
  };
}

/**
 * Propagates a single compiled satellite at `date` into Earth-relative and universe world coordinates.
 * Returns null if SGP4 reports a propagation error or decayed orbit.
 */
export function propagateSingleSatellite(
  sat: CompiledSatellite,
  date: Date,
  earthWorldPos: Vec3D,
  earthRotationYRad: number,
): OrbitalBodyState | null {
  try {
    const pv = propagate(sat.satrec, date);
    if (!pv || !pv.position || !pv.velocity) return null;
    const posEci = pv.position;
    const velEci = pv.velocity;
    if (
      !Number.isFinite(posEci.x) ||
      !Number.isFinite(posEci.y) ||
      !Number.isFinite(posEci.z)
    ) {
      return null;
    }

    const gmst = gstime(date);
    const geo = eciToGeodetic(posEci, gmst);
    const latDeg = geo.latitude * RAD2DEG;
    const lonDeg = geo.longitude * RAD2DEG;
    const altitudeKm = geo.height;
    if (
      !Number.isFinite(latDeg) ||
      !Number.isFinite(lonDeg) ||
      !Number.isFinite(altitudeKm) ||
      altitudeKm < 80 ||
      altitudeKm > 60_000
    ) {
      return null;
    }

    const unit = latLonToSphereUnitVec(latDeg, lonDeg);
    const radius = EARTH_RADIUS_KM + altitudeKm;
    const localKm: Vec3D = { x: unit.x * radius, y: unit.y * radius, z: unit.z * radius };
    const relPosKm = rotateEarthLocalToWorldOffset(localKm, earthRotationYRad);
    const velocityKms = Math.hypot(velEci.x, velEci.y, velEci.z);

    return {
      id: sat.id,
      noradId: sat.noradId,
      name: sat.name,
      category: sat.category,
      relPosKm,
      worldPosKm: addVec3(earthWorldPos, relPosKm),
      latDeg,
      lonDeg,
      altitudeKm,
      velocityKms: Number.isFinite(velocityKms) ? velocityKms : 7.66,
    };
  } catch {
    return null;
  }
}

export function propagateSatellites(
  catalog: readonly CompiledSatellite[],
  date: Date,
  earthWorldPos: Vec3D,
  earthRotationYRad: number,
): OrbitalBodyState[] {
  const states: OrbitalBodyState[] = [];
  for (const sat of catalog) {
    const st = propagateSingleSatellite(sat, date, earthWorldPos, earthRotationYRad);
    if (st) states.push(st);
  }
  return states;
}

/** Samples one full orbital track around `centerDate` for the focused satellite. */
export function sampleSatelliteOrbitRing(
  sat: CompiledSatellite,
  centerDate: Date,
  earthRotationYRad: number,
  segments = 96,
): Vec3D[] {
  const pts: Vec3D[] = [];
  const centerMs = centerDate.getTime();
  const periodMs = sat.periodMinutes * 60_000;
  const zeroEarth: Vec3D = { x: 0, y: 0, z: 0 };

  for (let i = 0; i <= segments; i++) {
    const t = new Date(centerMs + (i / segments) * periodMs);
    const st = propagateSingleSatellite(sat, t, zeroEarth, earthRotationYRad);
    if (st) pts.push(st.relPosKm);
  }
  return pts;
}
