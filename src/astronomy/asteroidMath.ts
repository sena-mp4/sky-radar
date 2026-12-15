import {
  getGmstHours,
  normalizeAzimuthDeg,
  normalizeLongitudeDeg,
  raDecToEcefVec3,
  Vec3,
} from './globeMath';
import {
  computeSkyContext,
  fastRaDecToAltAz,
  ObserverLocation,
  SkyContext,
} from './skyMath';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const SPEED_OF_LIGHT_KM_S = 299_792.458;
const FALLBACK_EPOCH_MS = Date.UTC(2026, 11, 15, 0, 0, 0);

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export interface AsteroidCatalogRecord {
  id: string;
  name: string;
  closeApproachDate: string;
  closeApproachFull?: string;
  missDistanceKm: number;
  missDistanceLunar: number;
  velocityKmh: number;
  diameterMinM: number;
  diameterMaxM: number;
  hazardous: boolean;
  nasaUrl?: string;
}

export interface AsteroidRealtimePosition {
  item: AsteroidCatalogRecord;
  raHours: number;
  decDeg: number;
  altitude: number;
  azimuth: number;
  ecefDir: Vec3;
  visualOrbitRadius: number;
  orbitPos: Vec3;
  trailOrbitPoints: Vec3[];
  currentDistanceKm: number;
  hoursFromClosestApproach: number;
  subLatDeg: number;
  subLonDeg: number;
  meanDiameterM: number;
  visualScale: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function parseApproachEpochMs(item: AsteroidCatalogRecord): number {
  const full = item.closeApproachFull?.trim();
  if (full) {
    const m = /^(\d{4})-([A-Za-z]{3})-(\d{2})\s+(\d{2}):(\d{2})$/.exec(full);
    if (m) {
      const month = MONTH_MAP[m[2].toLowerCase()];
      if (month !== undefined) {
        return Date.UTC(
          Number(m[1]),
          month,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          0,
        );
      }
    }
    const parsedFull = Date.parse(full);
    if (Number.isFinite(parsedFull)) return parsedFull;
  }

  const dateOnly = item.closeApproachDate?.trim();
  if (dateOnly) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOnly);
    if (m) {
      return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    }
    const parsed = Date.parse(dateOnly);
    if (Number.isFinite(parsed)) return parsed;
  }

  return FALLBACK_EPOCH_MS;
}

function orbitalAngleToEquatorialDir(
  thetaDeg: number,
  inclinationDeg: number,
  ascendingNodeDeg: number,
): Vec3 {
  const theta = thetaDeg * DEG2RAD;
  const inc = inclinationDeg * DEG2RAD;
  const node = ascendingNodeDeg * DEG2RAD;

  const ox = Math.cos(theta);
  const oz = -Math.sin(theta);

  const cosInc = Math.cos(inc);
  const sinInc = Math.sin(inc);
  const x1 = ox;
  const y1 = -oz * sinInc;
  const z1 = oz * cosInc;

  const cosNode = Math.cos(node);
  const sinNode = Math.sin(node);
  return {
    x: x1 * cosNode + z1 * sinNode,
    y: y1,
    z: -x1 * sinNode + z1 * cosNode,
  };
}

function equatorialDirToRaDec(dir: Vec3): { raHours: number; decDeg: number } {
  const raDeg = normalizeAzimuthDeg(Math.atan2(-dir.z, dir.x) * RAD2DEG);
  const decDeg = Math.asin(clamp(dir.y, -1, 1)) * RAD2DEG;
  return {
    raHours: raDeg / 15,
    decDeg,
  };
}

/**
 * Computes deterministic real-time kinematic state for a near-Earth asteroid
 * from static NEO catalog parameters (no external API calls).
 */
export function computeAsteroidRealtimePosition(
  item: AsteroidCatalogRecord,
  date: Date,
  location: ObserverLocation,
  skyCtx?: SkyContext,
  gmstHours?: number,
): AsteroidRealtimePosition {
  const safeDateMs = Number.isFinite(date.getTime())
    ? date.getTime()
    : FALLBACK_EPOCH_MS;
  const safeDate = new Date(safeDateMs);
  const ctx = skyCtx ?? computeSkyContext(safeDate, location);
  const gmst =
    gmstHours !== undefined && Number.isFinite(gmstHours)
      ? gmstHours
      : getGmstHours(safeDate);

  const h1 = fnv1aHash(item.id || item.name || 'neo');
  const h2 = fnv1aHash(`${item.id}:plane`);
  const h3 = fnv1aHash(`${item.id}:phase`);

  const incSign = (h1 & 1) === 0 ? 1 : -1;
  const inclinationDeg = incSign * (11 + (h1 % 28));
  const ascendingNodeDeg = h2 % 360;
  const epochAngleDeg = h3 % 360;
  const prograde = h3 % 5 !== 0;

  const safeVel =
    Number.isFinite(item.velocityKmh) && item.velocityKmh >= 0
      ? item.velocityKmh
      : 28_000;
  const safeMissKm =
    Number.isFinite(item.missDistanceKm) && item.missDistanceKm >= 0
      ? item.missDistanceKm
      : 384_400;
  const safeMissLunar =
    Number.isFinite(item.missDistanceLunar) && item.missDistanceLunar >= 0
      ? item.missDistanceLunar
      : safeMissKm / 384_400;

  const approachMs = parseApproachEpochMs(item);
  const hoursFromClosestApproach = (safeDateMs - approachMs) / 3_600_000;
  const angularRateDegPerHour =
    (prograde ? 1 : -1) * clamp((safeVel / 22_000) * 2.4, 1.3, 5.0);

  const baseOrbitRadius = clamp(
    13.4 + 4.8 * Math.log10(1 + Math.max(0.05, safeMissLunar) * 2.4),
    13.2,
    29.5,
  );

  const sampleOrbitPoint = (offsetHours: number): {
    raHours: number;
    decDeg: number;
    ecefDir: Vec3;
    radius: number;
    pos: Vec3;
  } => {
    const dtHours = hoursFromClosestApproach + offsetHours;
    const thetaDeg = epochAngleDeg + dtHours * angularRateDegPerHour;
    const eqDir = orbitalAngleToEquatorialDir(
      thetaDeg,
      inclinationDeg,
      ascendingNodeDeg,
    );
    const { raHours, decDeg } = equatorialDirToRaDec(eqDir);
    const sampleGmst = (((gmst + offsetHours * 1.0027379) % 24) + 24) % 24;
    const ecefDir = raDecToEcefVec3(raHours, decDeg, sampleGmst, 1);
    const eccentricityMod = (1 - Math.cos(thetaDeg * DEG2RAD)) * 0.55;
    const radius = clamp(baseOrbitRadius + eccentricityMod, 13.0, 31.0);
    return {
      raHours,
      decDeg,
      ecefDir,
      radius,
      pos: {
        x: ecefDir.x * radius,
        y: ecefDir.y * radius,
        z: ecefDir.z * radius,
      },
    };
  };

  const current = sampleOrbitPoint(0);
  const hor = fastRaDecToAltAz(ctx, current.raHours, current.decDeg);
  const subLatDeg = Math.asin(clamp(current.ecefDir.y, -1, 1)) * RAD2DEG;
  const subLonDeg = normalizeLongitudeDeg(
    Math.atan2(-current.ecefDir.z, current.ecefDir.x) * RAD2DEG,
  );

  const trailOrbitPoints: Vec3[] = [];
  for (let offset = -10; offset <= 4; offset += 1) {
    trailOrbitPoints.push(sampleOrbitPoint(offset).pos);
  }

  const clampedFlybyHours = Math.min(Math.abs(hoursFromClosestApproach), 720);
  const currentDistanceKm = Math.hypot(safeMissKm, clampedFlybyHours * safeVel);

  const dMin =
    Number.isFinite(item.diameterMinM) && item.diameterMinM >= 0
      ? item.diameterMinM
      : 40;
  const dMax =
    Number.isFinite(item.diameterMaxM) && item.diameterMaxM >= 0
      ? item.diameterMaxM
      : dMin;
  const meanDiameterM = Math.max(1, (dMin + dMax) / 2);
  const visualScale = clamp(0.78 + Math.log10(meanDiameterM) * 0.22, 0.78, 1.85);

  return {
    item,
    raHours: current.raHours,
    decDeg: current.decDeg,
    altitude: hor.altitude,
    azimuth: normalizeAzimuthDeg(hor.azimuth),
    ecefDir: current.ecefDir,
    visualOrbitRadius: current.radius,
    orbitPos: current.pos,
    trailOrbitPoints,
    currentDistanceKm,
    hoursFromClosestApproach,
    subLatDeg,
    subLonDeg,
    meanDiameterM,
    visualScale,
  };
}

/** Batch-computes real-time kinematic states for all cataloged asteroids. */
export function computeAsteroidRealtimePositions(
  items: AsteroidCatalogRecord[],
  date: Date,
  location: ObserverLocation,
): AsteroidRealtimePosition[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const safeDate = Number.isFinite(date.getTime())
    ? date
    : new Date(FALLBACK_EPOCH_MS);
  const ctx = computeSkyContext(safeDate, location);
  const gmst = getGmstHours(safeDate);
  return items.map((item) =>
    computeAsteroidRealtimePosition(item, safeDate, location, ctx, gmst),
  );
}

/** Formats one-way light travel time for spacecraft navigation telemetry. */
export function formatLightTime(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return '--';
  const seconds = distanceKm / SPEED_OF_LIGHT_KM_S;
  if (seconds < 0.01) return '< 0,01 s';
  if (seconds < 60) return `${seconds.toFixed(2)} s`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const remS = Math.round(seconds % 60);
    return `${mins}m ${String(remS).padStart(2, '0')}s`;
  }
  const hours = Math.floor(seconds / 3600);
  const remM = Math.round((seconds % 3600) / 60);
  return `${hours}h ${String(remM).padStart(2, '0')}m`;
}
