/**
 * Read-only keyless NOAA SWPC live Space Weather feed with strict 6s timeout
 * and graceful offline/CORS fallback to `FALLBACK_SPACE_WEATHER`.
 */

import {
  FALLBACK_SPACE_WEATHER,
  buildSpaceWeatherState,
  type SpaceWeatherState,
} from '../core/spaceWeather';

const NOAA_KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';
const NOAA_FLARE_URL = 'https://services.swpc.noaa.gov/json/goes/primary/xray-flares-latest.json';
const FETCH_TIMEOUT_MS = 6_000;
const REFRESH_INTERVAL_MS = 10 * 60_000; // 10 minutes

async function fetchJsonWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchSpaceWeather(): Promise<SpaceWeatherState> {
  const [kpRaw, flareRaw] = await Promise.all([
    fetchJsonWithTimeout(NOAA_KP_URL),
    fetchJsonWithTimeout(NOAA_FLARE_URL),
  ]);
  return buildSpaceWeatherState(kpRaw, flareRaw, FALLBACK_SPACE_WEATHER);
}

export class SpaceWeatherPoller {
  private readonly onUpdate: (state: SpaceWeatherState) => void;
  private timerId: number | null = null;
  private active = false;

  constructor(onUpdate: (state: SpaceWeatherState) => void) {
    this.onUpdate = onUpdate;
  }

  public start(): void {
    if (this.active) return;
    this.active = true;
    void this.poll();
    this.timerId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void this.poll();
      }
    }, REFRESH_INTERVAL_MS);
  }

  public stop(): void {
    this.active = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private async poll(): Promise<void> {
    const next = await fetchSpaceWeather();
    if (this.active) {
      this.onUpdate(next);
    }
  }
}
