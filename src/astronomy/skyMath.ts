import {
  Body,
  Equator,
  Horizon,
  Illumination,
  MoonPhase,
  Observer,
  SiderealTime,
} from 'astronomy-engine';
import { SOLAR_BODY_META } from '../config/constants';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const AU_TO_KM = 149597870.7;

export interface ObserverLocation {
  name: string;
  lat: number;
  lon: number;
  elevation: number;
}

export interface HorizontalCoords {
  altitude: number;
  azimuth: number;
}

/** [raHours, decDeg, mag, bv, name?] */
export type StarRecord = [number, number, number, number, string?];

export interface Constellation {
  id: string;
  name: string;
  /** Each segment: [ra1Hours, dec1Deg, ra2Hours, dec2Deg] */
  lines: [number, number, number, number][];
}

export interface SkyContext {
  lstHours: number;
  latRad: number;
  sinLat: number;
  cosLat: number;
}

export interface SolarSystemBodyInfo {
  id: string;
  name: string;
  kind: 'star' | 'moon' | 'planet';
  color: string;
  radius: number;
  altitude: number;
  azimuth: number;
  magnitude: number;
  distanceAu: number;
  distanceKm?: number;
  phaseFraction?: number;
  phaseAngleDeg?: number;
  phaseName?: string;
}

/** Precomputes local sidereal time and observer trig values for fast batch star transforms. */
export function computeSkyContext(date: Date, loc: ObserverLocation): SkyContext {
  const gmstHours = SiderealTime(date);
  const lstHours = (((gmstHours + loc.lon / 15) % 24) + 24) % 24;
  const latRad = loc.lat * DEG2RAD;
  return {
    lstHours,
    latRad,
    sinLat: Math.sin(latRad),
    cosLat: Math.cos(latRad),
  };
}

/** Converts equatorial J2000 (RA hours, Dec deg) to local horizontal (Alt, Az in deg). */
export function fastRaDecToAltAz(
  ctx: SkyContext,
  raHours: number,
  decDeg: number,
): HorizontalCoords {
  const haRad = (ctx.lstHours - raHours) * 15 * DEG2RAD;
  const decRad = decDeg * DEG2RAD;

  const sinDec = Math.sin(decRad);
  const cosDec = Math.cos(decRad);
  const sinHa = Math.sin(haRad);
  const cosHa = Math.cos(haRad);

  const sinAlt = Math.max(-1, Math.min(1, sinDec * ctx.sinLat + cosDec * ctx.cosLat * cosHa));
  const altitude = Math.asin(sinAlt) * RAD2DEG;

  const y = -cosDec * sinHa;
  const x = sinDec * ctx.cosLat - cosDec * ctx.sinLat * cosHa;
  let azimuth = Math.atan2(y, x) * RAD2DEG;
  if (azimuth < 0) azimuth += 360;

  return { altitude, azimuth };
}

/** Convenience single-star conversion from RA/Dec to Alt/Az. */
export function raDecToAltAz(
  date: Date,
  loc: ObserverLocation,
  raHours: number,
  decDeg: number,
): HorizontalCoords {
  return fastRaDecToAltAz(computeSkyContext(date, loc), raHours, decDeg);
}

/** Returns Portuguese description of Moon phase from ecliptic elongation angle [0, 360). */
export function getMoonPhaseName(phaseAngleDeg: number): string {
  const angle = ((phaseAngleDeg % 360) + 360) % 360;
  if (angle < 22.5 || angle >= 337.5) return 'Lua Nova';
  if (angle < 67.5) return 'Lua Crescente';
  if (angle < 112.5) return 'Quarto Crescente';
  if (angle < 157.5) return 'Gibosa Crescente';
  if (angle < 202.5) return 'Lua Cheia';
  if (angle < 247.5) return 'Gibosa Minguante';
  if (angle < 292.5) return 'Quarto Minguante';
  return 'Lua Minguante';
}

const PLANET_BODIES: { key: string; body: Body }[] = [
  { key: 'Sun', body: Body.Sun },
  { key: 'Moon', body: Body.Moon },
  { key: 'Mercury', body: Body.Mercury },
  { key: 'Venus', body: Body.Venus },
  { key: 'Mars', body: Body.Mars },
  { key: 'Jupiter', body: Body.Jupiter },
  { key: 'Saturn', body: Body.Saturn },
  { key: 'Uranus', body: Body.Uranus },
  { key: 'Neptune', body: Body.Neptune },
];

/** Computes local horizontal positions and visual info for Sun, Moon, and planets. */
export function getSolarSystemBodies(
  date: Date,
  loc: ObserverLocation,
): SolarSystemBodyInfo[] {
  const observer = new Observer(loc.lat, loc.lon, loc.elevation);
  const results: SolarSystemBodyInfo[] = [];

  for (const { key, body } of PLANET_BODIES) {
    const meta = SOLAR_BODY_META[key];
    const eq = Equator(body, date, observer, true, true);
    const hor = Horizon(date, observer, eq.ra, eq.dec, 'normal');

    let magnitude = -26.74;
    let phaseFraction: number | undefined;
    let phaseAngleDeg: number | undefined;
    let phaseName: string | undefined;

    if (body === Body.Moon) {
      const illum = Illumination(body, date);
      magnitude = illum.mag;
      phaseFraction = illum.phase_fraction;
      phaseAngleDeg = MoonPhase(date);
      phaseName = getMoonPhaseName(phaseAngleDeg);
    } else if (body !== Body.Sun) {
      const illum = Illumination(body, date);
      magnitude = illum.mag;
      phaseFraction = illum.phase_fraction;
    }

    results.push({
      id: meta.id,
      name: meta.name,
      kind: meta.kind,
      color: meta.color,
      radius: meta.radius,
      altitude: hor.altitude,
      azimuth: hor.azimuth,
      magnitude,
      distanceAu: eq.dist,
      distanceKm: body === Body.Moon ? eq.dist * AU_TO_KM : undefined,
      phaseFraction,
      phaseAngleDeg,
      phaseName,
    });
  }

  return results;
}

/** Maps B-V color index to a subtle realistic star tint. */
export function bvToColor(bv: number): string {
  if (!Number.isFinite(bv)) return '#f4f7ff';
  if (bv < -0.1) return '#9dbdff';
  if (bv < 0.15) return '#cad8ff';
  if (bv < 0.45) return '#f2f5ff';
  if (bv < 0.8) return '#fff3d6';
  if (bv < 1.2) return '#ffd2a1';
  return '#ffae73';
}

/** Formats azimuth degrees into 8-wind Portuguese cardinal direction. */
export function azimuthToCardinal(azDeg: number): string {
  const dirs = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  const norm = ((azDeg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}
