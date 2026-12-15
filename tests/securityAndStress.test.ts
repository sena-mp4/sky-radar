import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { projectAltAz, Viewport } from '../src/astronomy/projection';
import { computeSatelliteLookAngles } from '../src/astronomy/satelliteMath';
import {
  computeSkyContext,
  fastRaDecToAltAz,
  getSolarSystemBodies,
} from '../src/astronomy/skyMath';
import { DEFAULT_LOCATION } from '../src/config/constants';
import {
  IssPoller,
  MAX_ASTEROID_ITEMS,
  parseAsteroidsFeed,
  sanitizeHttpsUrl,
  sanitizeLabel,
} from '../src/services/spaceFeeds';

function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full));
    } else {
      out.push(full);
    }
  }
  return out;
}

describe('Security Hardening & Static Audit', () => {
  it('guarantees zero secrets, tracking storage, or forbidden Canvas/DOM patterns in src/', () => {
    const srcFiles = collectFiles(path.resolve('src'));
    expect(srcFiles.length).toBeGreaterThan(5);

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/NASA_API_KEY/i);
      expect(content).not.toMatch(/VITE_NASA/i);
      expect(content).not.toMatch(/\.shadowBlur\b/);
      expect(content).not.toMatch(/\beval\s*\(/);
      expect(content).not.toMatch(/new\s+Function\s*\(/);
      expect(content).not.toMatch(/document\.write\s*\(/);
      expect(content).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
    }
  });

  it('neutralizes XSS payloads, control characters, unsafe URLs, and prototype pollution', () => {
    expect(sanitizeHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeHttpsUrl('http://insecure.example.com')).toBeUndefined();
    expect(sanitizeHttpsUrl('https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html')).toBe(
      'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html',
    );

    const cleaned = sanitizeLabel('Test\u0000\u0007\u001FName', 50);
    expect(cleaned).toBe('TestName');

    const maliciousJson = JSON.parse(`{
      "source": "nasa-neows",
      "__proto__": { "polluted": true },
      "items": [
        {
          "id": "1",
          "name": "<img src=x onerror=alert(1)>",
          "closeApproachDate": "2026-12-15",
          "missDistanceKm": 10000,
          "missDistanceLunar": 0.03,
          "velocityKmh": 30000,
          "diameterMinM": 10,
          "diameterMaxM": 20,
          "hazardous": true,
          "nasaUrl": "javascript:alert(1)"
        },
        {
          "id": "2",
          "name": "Negative Distance Attack",
          "closeApproachDate": "2026-12-15",
          "missDistanceKm": -50,
          "missDistanceLunar": 1,
          "velocityKmh": 1000,
          "diameterMinM": 10,
          "diameterMaxM": 20,
          "hazardous": false
        }
      ]
    }`) as unknown;

    const feed = parseAsteroidsFeed(maliciousJson);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(feed.count).toBe(1);
    expect(feed.items[0].nasaUrl).toBeUndefined();
  });
});

describe('Stress & Resilience Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('transforms and projects 10,000 stars rapidly with 100% finite output', () => {
    const vp: Viewport = {
      width: 1440,
      height: 900,
      zoom: 1.75,
      panX: 0.1,
      panY: -0.05,
      rotationDeg: 0,
    };
    const ctx = computeSkyContext(new Date('2026-12-15T03:00:00Z'), DEFAULT_LOCATION);

    const start = performance.now();
    let allFinite = true;
    for (let i = 0; i < 10_000; i++) {
      const ra = (i * 0.00239) % 24;
      const dec = -90 + ((i * 0.018) % 180);
      const hor = fastRaDecToAltAz(ctx, ra, dec);
      const pt = projectAltAz(hor.altitude, hor.azimuth, vp);
      if (
        !Number.isFinite(hor.altitude) ||
        !Number.isFinite(hor.azimuth) ||
        !Number.isFinite(pt.x) ||
        !Number.isFinite(pt.y)
      ) {
        allFinite = false;
      }
    }
    const elapsedMs = performance.now() - start;
    expect(allFinite).toBe(true);
    expect(elapsedMs).toBeLessThan(200);
  });

  it('survives 2,000 extreme location, date, and satellite permutations without NaN or exceptions', () => {
    const vp: Viewport = {
      width: 390,
      height: 844,
      zoom: 2.5,
      panX: 0,
      panY: 0,
      rotationDeg: 0,
    };
    const dates = [
      new Date('1950-01-01T00:00:00Z'),
      new Date('2026-12-15T15:00:00Z'),
      new Date('2099-12-31T23:59:59Z'),
    ];

    for (let i = 0; i < 2_000; i++) {
      const lat = -90 + (i % 181);
      const lon = -180 + ((i * 7) % 361);
      const loc = { name: 'Test', lat, lon, elevation: (i % 5) * 1000 };

      const look = computeSatelliteLookAngles(
        loc,
        ((i * 13) % 180) - 90,
        ((i * 29) % 360) - 180,
        408 + (i % 30),
      );
      expect(Number.isFinite(look.altitude)).toBe(true);
      expect(Number.isFinite(look.azimuth)).toBe(true);
      expect(Number.isFinite(look.slantRangeKm)).toBe(true);

      const pt = projectAltAz(look.altitude, look.azimuth, vp);
      expect(Number.isFinite(pt.x)).toBe(true);
      expect(Number.isFinite(pt.y)).toBe(true);

      if (i < 30) {
        const bodies = getSolarSystemBodies(dates[i % dates.length], loc);
        expect(bodies).toHaveLength(9);
      }
    }
  });

  it('caps oversized asteroid feeds (5,000 rows) cleanly without memory bloat', () => {
    const hugeItems = Array.from({ length: 5_000 }, (_, i) => ({
      id: `ast-${i}`,
      name: `Asteroid ${i}`,
      closeApproachDate: '2026-12-20',
      missDistanceKm: (5_000 - i) * 1000,
      missDistanceLunar: (5_000 - i) * 0.01,
      velocityKmh: 35_000,
      diameterMinM: 20,
      diameterMaxM: 50,
      hazardous: i % 10 === 0,
    }));

    const parsed = parseAsteroidsFeed({ source: 'nasa-neows', items: hugeItems });
    expect(parsed.count).toBe(MAX_ASTEROID_ITEMS);
    expect(parsed.items.length).toBe(MAX_ASTEROID_ITEMS);
    expect(parsed.items[0].missDistanceKm).toBeLessThanOrEqual(
      parsed.items[1].missDistanceKm,
    );
  });

  it('enforces IssPoller rate-limiting and preserves last valid telemetry during network failure bursts', async () => {
    vi.useFakeTimers();

    // Minimal global document/window mocks for Node test environment
    let hidden = false;
    const listeners = new Map<string, Set<() => void>>();
    vi.stubGlobal('document', {
      get hidden() {
        return hidden;
      },
      addEventListener: (ev: string, fn: () => void) => {
        if (!listeners.has(ev)) listeners.set(ev, new Set());
        listeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        listeners.get(ev)?.delete(fn);
      },
    });
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { onLine: true });

    let callCount = 0;
    vi.stubGlobal('fetch', async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            latitude: -5.1,
            longitude: -42.8,
            altitude: 420,
            velocity: 27600,
            visibility: 'daylight',
            timestamp: 1700000000,
          }),
          { status: 200 },
        );
      }
      return new Response('Server error', { status: 500 });
    });

    const states: { status: string; hasData: boolean }[] = [];
    const poller = new IssPoller((s) => {
      states.push({ status: s.status, hasData: s.data !== null });
    }, 15_000);

    poller.start();
    await vi.advanceTimersByTimeAsync(100);
    expect(callCount).toBe(1);
    expect(states.at(-1)).toEqual({ status: 'live', hasData: true });

    // Burst 10 rapid refreshNow() clicks within cooldown -> all ignored!
    for (let i = 0; i < 10; i++) {
      poller.refreshNow();
    }
    expect(callCount).toBe(1);

    // Advance 15s -> triggers scheduled poll which fails with HTTP 500, preserving last valid data
    await vi.advanceTimersByTimeAsync(15_100);
    expect(callCount).toBe(2);
    expect(states.at(-1)).toEqual({ status: 'error', hasData: true });

    poller.stop();
  });
});
