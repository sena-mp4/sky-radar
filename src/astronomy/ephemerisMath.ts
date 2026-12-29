import {
  Body,
  Equator,
  Horizon,
  Observer,
  SearchAltitude,
  SearchMoonPhase,
  SearchRiseSet,
} from 'astronomy-engine';
import type { ObserverLocation } from './skyMath';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export interface BodyEphemerisSummary {
  riseTime: Date | null;
  setTime: Date | null;
  isCircumpolar: boolean;
  neverRises: boolean;
  maxAltitudeDeg: number;
  altitudeCurve24h: number[];
}

export interface SkyTwilightSummary {
  sunAltitudeDeg: number;
  phaseLabel:
    | 'Dia'
    | 'Hora Dourada'
    | 'Crepúsculo Civil'
    | 'Crepúsculo Náutico'
    | 'Crepúsculo Astronômico'
    | 'Noite Plena';
  sunrise: Date | null;
  sunset: Date | null;
  nextFullMoon: Date | null;
  nextNewMoon: Date | null;
}

export interface QuickJumpEvent {
  id: 'sunset' | 'astronomical-night' | 'local-midnight' | 'sunrise' | 'next-full-moon';
  label: string;
  time: Date;
}

const BODY_MAP: Record<string, Body> = {
  Sun: Body.Sun,
  Moon: Body.Moon,
  Mercury: Body.Mercury,
  Venus: Body.Venus,
  Mars: Body.Mars,
  Jupiter: Body.Jupiter,
  Saturn: Body.Saturn,
  Uranus: Body.Uranus,
  Neptune: Body.Neptune,
};

function makeObserver(loc: ObserverLocation): Observer {
  return new Observer(loc.lat, loc.lon, loc.elevation ?? 0);
}

function getBodyAltDeg(body: Body, date: Date, observer: Observer): number {
  const eq = Equator(body, date, observer, true, true);
  const hor = Horizon(date, observer, eq.ra, eq.dec, 'normal');
  return hor.altitude;
}

/**
 * Computes rise/set times, circumpolarity, peak altitude, and a 24-hour altitude curve
 * (25 hourly samples from t=0h to t=24h) for a solar system body.
 */
export function computeBodyEphemeris(
  bodyId: string,
  date: Date,
  loc: ObserverLocation,
): BodyEphemerisSummary {
  const body = BODY_MAP[bodyId];
  if (!body) {
    return {
      riseTime: null,
      setTime: null,
      isCircumpolar: false,
      neverRises: false,
      maxAltitudeDeg: 0,
      altitudeCurve24h: new Array<number>(25).fill(0),
    };
  }

  const observer = makeObserver(loc);
  const riseResult = SearchRiseSet(body, observer, +1, date, 1);
  const setResult = SearchRiseSet(body, observer, -1, date, 1);

  const altitudeCurve24h: number[] = [];
  let minAlt = Infinity;
  let maxAlt = -Infinity;
  const startMs = date.getTime();
  for (let h = 0; h <= 24; h++) {
    const alt = getBodyAltDeg(body, new Date(startMs + h * MS_PER_HOUR), observer);
    altitudeCurve24h.push(alt);
    if (alt < minAlt) minAlt = alt;
    if (alt > maxAlt) maxAlt = alt;
  }

  const riseTime = riseResult ? riseResult.date : null;
  const setTime = setResult ? setResult.date : null;
  const isCircumpolar = riseTime === null && setTime === null && minAlt >= 0;
  const neverRises = riseTime === null && setTime === null && maxAlt < 0;

  return {
    riseTime,
    setTime,
    isCircumpolar,
    neverRises,
    maxAltitudeDeg: maxAlt,
    altitudeCurve24h,
  };
}

function classifyTwilightPhase(
  sunAltDeg: number,
): SkyTwilightSummary['phaseLabel'] {
  if (sunAltDeg > 6) return 'Dia';
  if (sunAltDeg > 0) return 'Hora Dourada';
  if (sunAltDeg > -6) return 'Crepúsculo Civil';
  if (sunAltDeg > -12) return 'Crepúsculo Náutico';
  if (sunAltDeg > -18) return 'Crepúsculo Astronômico';
  return 'Noite Plena';
}

/**
 * Computes current twilight phase in Portuguese, next sunrise/sunset,
 * and upcoming Full/New Moon dates.
 */
export function computeSkyTwilightSummary(
  date: Date,
  loc: ObserverLocation,
): SkyTwilightSummary {
  const observer = makeObserver(loc);
  const sunAltitudeDeg = getBodyAltDeg(Body.Sun, date, observer);
  const sunriseRes = SearchRiseSet(Body.Sun, observer, +1, date, 1);
  const sunsetRes = SearchRiseSet(Body.Sun, observer, -1, date, 1);
  const nextFullRes = SearchMoonPhase(180, date, 32);
  const nextNewRes = SearchMoonPhase(0, date, 32);

  return {
    sunAltitudeDeg,
    phaseLabel: classifyTwilightPhase(sunAltitudeDeg),
    sunrise: sunriseRes ? sunriseRes.date : null,
    sunset: sunsetRes ? sunsetRes.date : null,
    nextFullMoon: nextFullRes ? nextFullRes.date : null,
    nextNewMoon: nextNewRes ? nextNewRes.date : null,
  };
}

/**
 * Computes the next solar local midnight (when UTC offset is approximated from longitude).
 */
function estimateNextLocalMidnight(date: Date, lonDeg: number): Date {
  const offsetHours = Math.round(lonDeg / 15);
  const localMs = date.getTime() + offsetHours * MS_PER_HOUR;
  const localDate = new Date(localMs);
  localDate.setUTCHours(24, 0, 0, 0);
  return new Date(localDate.getTime() - offsetHours * MS_PER_HOUR);
}

/**
 * Returns upcoming quick-jump astronomical milestones for the observer location:
 * Pôr do Sol, Noite Astronômica, Meia-Noite Local, Nascer do Sol, Próxima Lua Cheia.
 */
export function computeQuickJumpEvents(
  date: Date,
  loc: ObserverLocation,
): QuickJumpEvent[] {
  const observer = makeObserver(loc);
  const events: QuickJumpEvent[] = [];

  const sunsetRes = SearchRiseSet(Body.Sun, observer, -1, date, 1.5);
  if (sunsetRes) {
    events.push({
      id: 'sunset',
      label: 'Pôr do Sol',
      time: sunsetRes.date,
    });
  }

  const astroNightRes = SearchAltitude(Body.Sun, observer, -1, date, 1.5, -18);
  if (astroNightRes) {
    events.push({
      id: 'astronomical-night',
      label: 'Noite Astronômica',
      time: astroNightRes.date,
    });
  }

  const midnight = estimateNextLocalMidnight(date, loc.lon);
  if (midnight.getTime() <= date.getTime()) {
    events.push({
      id: 'local-midnight',
      label: 'Meia-Noite Local',
      time: new Date(midnight.getTime() + MS_PER_DAY),
    });
  } else {
    events.push({
      id: 'local-midnight',
      label: 'Meia-Noite Local',
      time: midnight,
    });
  }

  const sunriseRes = SearchRiseSet(Body.Sun, observer, +1, date, 1.5);
  if (sunriseRes) {
    events.push({
      id: 'sunrise',
      label: 'Nascer do Sol',
      time: sunriseRes.date,
    });
  }

  const fullMoonRes = SearchMoonPhase(180, date, 32);
  if (fullMoonRes) {
    events.push({
      id: 'next-full-moon',
      label: 'Próxima Lua Cheia',
      time: fullMoonRes.date,
    });
  }

  return events;
}
