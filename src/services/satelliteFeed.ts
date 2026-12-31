/**
 * Read-only live orbital traffic feed from CelesTrak OMM JSON endpoints
 * with strict timeout, deduplication, `<= 80` cap, and guaranteed offline
 * fallback to `./data/satellites-fallback.json`.
 */

import {
  MAX_ACTIVE_SATELLITES,
  sanitizeOmmRecords,
  type SatelliteOmmRecord,
} from '../core/orbitalPropagation';

const CELESTRAK_STATIONS_URL =
  'https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json';
const CELESTRAK_VISUAL_URL =
  'https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=json';
const FALLBACK_CATALOG_URL = './data/satellites-fallback.json';
const FETCH_TIMEOUT_MS = 6_500;

export type SatelliteFeedSource = 'celestrak-live' | 'fallback-bundled';

export interface SatelliteFeedResult {
  readonly source: SatelliteFeedSource;
  readonly records: SatelliteOmmRecord[];
  readonly count: number;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadBundledSatellitesFallback(): Promise<SatelliteFeedResult> {
  try {
    const raw = await fetchJsonWithTimeout(FALLBACK_CATALOG_URL, 4_000);
    const records = sanitizeOmmRecords(raw, MAX_ACTIVE_SATELLITES);
    return {
      source: 'fallback-bundled',
      records,
      count: records.length,
    };
  } catch {
    return {
      source: 'fallback-bundled',
      records: [],
      count: 0,
    };
  }
}

/**
 * Fetches live station + bright visual satellites from CelesTrak (merging iconic
 * science observatories from the bundled fallback so Hubble & Sentinel-2 remain
 * discoverable even if omitted by the `visual` group).
 * Falls back cleanly to `./data/satellites-fallback.json` on any network/CORS error.
 */
export async function fetchSatelliteCatalog(
  maxCount = MAX_ACTIVE_SATELLITES,
): Promise<SatelliteFeedResult> {
  const fallbackPromise = loadBundledSatellitesFallback();

  try {
    const [stationsRaw, visualRaw] = await Promise.all([
      fetchJsonWithTimeout(CELESTRAK_STATIONS_URL),
      fetchJsonWithTimeout(CELESTRAK_VISUAL_URL).catch(() => [] as unknown[]),
    ]);

    const fallback = await fallbackPromise;
    const mergedRaw: unknown[] = [];
    if (Array.isArray(stationsRaw)) mergedRaw.push(...stationsRaw);
    if (Array.isArray(visualRaw)) mergedRaw.push(...visualRaw);
    // Keep iconic fallback science satellites (Hubble, Sentinel-2, Landsat-9, etc.) if absent
    mergedRaw.push(...fallback.records);

    const records = sanitizeOmmRecords(mergedRaw, maxCount);
    if (records.length === 0) {
      return fallback;
    }
    return {
      source: 'celestrak-live',
      records,
      count: records.length,
    };
  } catch {
    return fallbackPromise;
  }
}
