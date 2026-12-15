import { ObserverLocation } from './skyMath';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const WGS84_A_KM = 6378.137;
const WGS84_E2 = 0.00669437999014;
const EARTH_MEAN_RADIUS_KM = 6371.0;

export interface IssTelemetry {
  latitude: number;
  longitude: number;
  altitudeKm: number;
  velocityKmh: number;
  visibility: string;
  timestamp: number;
}

export interface SatelliteLookAngles {
  altitude: number;
  azimuth: number;
  slantRangeKm: number;
  groundDistanceKm: number;
  visibleAboveHorizon: boolean;
}

function geodeticToEcefKm(
  latRad: number,
  lonRad: number,
  altKm: number,
): [number, number, number] {
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);

  const primeVertical = WGS84_A_KM / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const x = (primeVertical + altKm) * cosLat * cosLon;
  const y = (primeVertical + altKm) * cosLat * sinLon;
  const z = (primeVertical * (1 - WGS84_E2) + altKm) * sinLat;
  return [x, y, z];
}

function computeHaversineKm(
  lat1Rad: number,
  lon1Rad: number,
  lat2Rad: number,
  lon2Rad: number,
): number {
  const dLat = lat2Rad - lat1Rad;
  const dLon = lon2Rad - lon1Rad;
  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLon = Math.sin(dLon / 2);
  const a =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1Rad) * Math.cos(lat2Rad) * sinHalfLon * sinHalfLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_MEAN_RADIUS_KM * c;
}

/**
 * Computes topocentric look angles (altitude, azimuth, slant range, and surface distance)
 * from a ground observer to a satellite using WGS-84 ECEF -> ENU transformation.
 */
export function computeSatelliteLookAngles(
  obs: ObserverLocation,
  satLatDeg: number,
  satLonDeg: number,
  satAltKm: number,
): SatelliteLookAngles {
  if (
    !Number.isFinite(obs.lat) ||
    !Number.isFinite(obs.lon) ||
    !Number.isFinite(satLatDeg) ||
    !Number.isFinite(satLonDeg) ||
    !Number.isFinite(satAltKm)
  ) {
    return {
      altitude: -90,
      azimuth: 0,
      slantRangeKm: 0,
      groundDistanceKm: 0,
      visibleAboveHorizon: false,
    };
  }

  const obsLatRad = obs.lat * DEG2RAD;
  const obsLonRad = obs.lon * DEG2RAD;
  const obsAltKm = Number.isFinite(obs.elevation) ? obs.elevation / 1000 : 0;

  const satLatRad = satLatDeg * DEG2RAD;
  const satLonRad = satLonDeg * DEG2RAD;

  const [ox, oy, oz] = geodeticToEcefKm(obsLatRad, obsLonRad, obsAltKm);
  const [sx, sy, sz] = geodeticToEcefKm(satLatRad, satLonRad, satAltKm);

  const dx = sx - ox;
  const dy = sy - oy;
  const dz = sz - oz;
  const slantRangeKm = Math.hypot(dx, dy, dz);

  const sinLat = Math.sin(obsLatRad);
  const cosLat = Math.cos(obsLatRad);
  const sinLon = Math.sin(obsLonRad);
  const cosLon = Math.cos(obsLonRad);

  // Rotate ECEF vector into local East-North-Up (ENU)
  const east = -sinLon * dx + cosLon * dy;
  const north = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const up = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;

  const horiz = Math.hypot(east, north);
  const altitude = Math.atan2(up, horiz) * RAD2DEG;
  const azimuth = ((Math.atan2(east, north) * RAD2DEG) % 360 + 360) % 360;
  const groundDistanceKm = computeHaversineKm(obsLatRad, obsLonRad, satLatRad, satLonRad);

  return {
    altitude,
    azimuth,
    slantRangeKm,
    groundDistanceKm,
    visibleAboveHorizon: altitude >= 0,
  };
}
