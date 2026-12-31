/**
 * Pure NOAA SWPC space weather models and parsers (zero Three.js / DOM imports).
 * Maps planetary Kp index (0..9) -> geomagnetic storm scale (G0..G5) + aurora intensity,
 * and latest GOES X-ray flare class (A/B/C/M/X) -> solar corona flare agitation.
 */

export type GeomagneticScale = 'G0' | 'G1' | 'G2' | 'G3' | 'G4' | 'G5';

export interface SpaceWeatherState {
  kpIndex: number; // 0..9
  geomagneticScale: GeomagneticScale;
  auroraIntensity: number; // 0.15..1.0
  flareClass: string; // e.g. 'B2.4', 'C4.1', 'M1.8', 'X1.2'
  flareActivity: number; // 0..1
  updatedAtIso: string;
  source: 'live' | 'fallback';
}

export const FALLBACK_SPACE_WEATHER: SpaceWeatherState = {
  kpIndex: 2.33,
  geomagneticScale: 'G0',
  auroraIntensity: 0.34,
  flareClass: 'C1.2',
  flareActivity: 0.22,
  updatedAtIso: 'offline',
  source: 'fallback',
};

export function kpToGeomagneticScale(kp: number): GeomagneticScale {
  if (kp >= 9) return 'G5';
  if (kp >= 8) return 'G4';
  if (kp >= 7) return 'G3';
  if (kp >= 6) return 'G2';
  if (kp >= 5) return 'G1';
  return 'G0';
}

export function kpToAuroraIntensity(kp: number): number {
  const safe = Number.isFinite(kp) ? Math.max(0, Math.min(9, kp)) : 2.0;
  // Keep subtle nocturnal polar aurora visible even at calm G0, soaring at G3–G5 storms
  return Math.max(0.18, Math.min(1.0, 0.2 + (safe / 9) * 0.8));
}

export function flareClassToActivity(flareClass: string): number {
  if (typeof flareClass !== 'string' || flareClass.trim().length === 0) return 0.15;
  const match = flareClass.trim().toUpperCase().match(/^([ABCMX])\s*(\d+(?:\.\d+)?)?/);
  if (!match) return 0.15;
  const band = match[1];
  const mag = Math.max(0.1, Math.min(9.9, Number(match[2] ?? '1') || 1));
  const base =
    band === 'X' ? 0.82 : band === 'M' ? 0.56 : band === 'C' ? 0.32 : band === 'B' ? 0.14 : 0.06;
  const span = band === 'X' ? 0.18 : band === 'M' ? 0.24 : band === 'C' ? 0.22 : 0.12;
  return Math.max(0.05, Math.min(1.0, base + (mag / 10) * span));
}

/**
 * Parses NOAA `planetary_k_index_1m.json` (array of objects) OR
 * `noaa-planetary-k-index.json` (table with header row + `[time, kp, ...]`).
 */
export function parseNoaaKpJson(raw: unknown): { kpIndex: number; timeTag: string } | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;

  for (let i = raw.length - 1; i >= 0; i--) {
    const entry = raw[i];
    if (Array.isArray(entry) && entry.length >= 2) {
      const kp = Number(entry[1]);
      if (Number.isFinite(kp) && kp >= 0 && kp <= 9.5) {
        return {
          kpIndex: Math.max(0, Math.min(9, kp)),
          timeTag: typeof entry[0] === 'string' ? entry[0] : new Date().toISOString(),
        };
      }
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const val = rec.kp_index ?? rec.estimated_kp ?? rec.kp;
      const kp = Number(val);
      if (Number.isFinite(kp) && kp >= 0 && kp <= 9.5) {
        return {
          kpIndex: Math.max(0, Math.min(9, kp)),
          timeTag:
            typeof rec.time_tag === 'string' ? rec.time_tag : new Date().toISOString(),
        };
      }
    }
  }
  return null;
}

/** Parses NOAA `json/goes/primary/xray-flares-latest.json`. */
export function parseNoaaFlareJson(raw: unknown): string | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  for (let i = raw.length - 1; i >= 0; i--) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const candidate = rec.max_class ?? rec.current_class ?? rec.class_type ?? rec.begin_class;
    if (typeof candidate === 'string' && /^[ABCMX]\d/i.test(candidate.trim())) {
      return candidate.trim().toUpperCase();
    }
  }
  return null;
}

export function buildSpaceWeatherState(
  kpRaw: unknown,
  flareRaw: unknown,
  fallback: SpaceWeatherState = FALLBACK_SPACE_WEATHER,
): SpaceWeatherState {
  const kpParsed = parseNoaaKpJson(kpRaw);
  const flareParsed = parseNoaaFlareJson(flareRaw);

  if (!kpParsed && !flareParsed) {
    return { ...fallback };
  }

  const kpIndex = kpParsed ? kpParsed.kpIndex : fallback.kpIndex;
  const flareClass = flareParsed ?? fallback.flareClass;
  return {
    kpIndex,
    geomagneticScale: kpToGeomagneticScale(kpIndex),
    auroraIntensity: kpToAuroraIntensity(kpIndex),
    flareClass,
    flareActivity: flareClassToActivity(flareClass),
    updatedAtIso: kpParsed?.timeTag ?? new Date().toISOString(),
    source: 'live',
  };
}
