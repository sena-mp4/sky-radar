import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AsteroidCatalogRecord,
  computeAsteroidRealtimePosition,
  computeAsteroidRealtimePositions,
  formatLightTime,
} from '../src/astronomy/asteroidMath';
import { DEFAULT_LOCATION } from '../src/config/constants';
import { parseAsteroidsFeed } from '../src/services/spaceFeeds';

describe('asteroidMath & NASA-Punk compliance', () => {
  it('computes finite real-time orbital and horizontal coordinates for all static catalog asteroids', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('public/data/asteroids.json'), 'utf8'),
    ) as unknown;
    const feed = parseAsteroidsFeed(raw);
    expect(feed.items.length).toBeGreaterThan(0);

    const date = new Date('2026-12-18T12:00:00Z');
    const positions = computeAsteroidRealtimePositions(
      feed.items,
      date,
      DEFAULT_LOCATION,
    );

    expect(positions).toHaveLength(feed.items.length);

    for (const pos of positions) {
      expect(Number.isFinite(pos.raHours)).toBe(true);
      expect(pos.raHours).toBeGreaterThanOrEqual(0);
      expect(pos.raHours).toBeLessThan(24);

      expect(Number.isFinite(pos.decDeg)).toBe(true);
      expect(pos.decDeg).toBeGreaterThanOrEqual(-90);
      expect(pos.decDeg).toBeLessThanOrEqual(90);

      expect(Number.isFinite(pos.altitude)).toBe(true);
      expect(pos.altitude).toBeGreaterThanOrEqual(-90);
      expect(pos.altitude).toBeLessThanOrEqual(90);

      expect(Number.isFinite(pos.azimuth)).toBe(true);
      expect(pos.azimuth).toBeGreaterThanOrEqual(0);
      expect(pos.azimuth).toBeLessThan(360);

      expect(Number.isFinite(pos.subLatDeg)).toBe(true);
      expect(Number.isFinite(pos.subLonDeg)).toBe(true);
      expect(pos.visualOrbitRadius).toBeGreaterThan(10.5);
      expect(pos.visualOrbitRadius).toBeLessThan(35);
      expect(pos.currentDistanceKm).toBeGreaterThanOrEqual(pos.item.missDistanceKm);

      expect(pos.trailOrbitPoints.length).toBeGreaterThanOrEqual(5);
      for (const pt of pos.trailOrbitPoints) {
        expect(Number.isFinite(pt.x)).toBe(true);
        expect(Number.isFinite(pt.y)).toBe(true);
        expect(Number.isFinite(pt.z)).toBe(true);
      }
    }
  });

  it('is deterministic for identical timestamps and advances smoothly over time', () => {
    const sample: AsteroidCatalogRecord = {
      id: '99942',
      name: '99942 Apophis',
      closeApproachDate: '2029-04-13',
      missDistanceKm: 38012,
      missDistanceLunar: 0.1,
      velocityKmh: 26710,
      diameterMinM: 310,
      diameterMaxM: 370,
      hazardous: true,
    };

    const t1 = new Date('2026-12-15T02:00:00Z');
    const t2 = new Date('2026-12-15T08:00:00Z');

    const a1 = computeAsteroidRealtimePosition(sample, t1, DEFAULT_LOCATION);
    const a1Repeat = computeAsteroidRealtimePosition(sample, t1, DEFAULT_LOCATION);
    const a2 = computeAsteroidRealtimePosition(sample, t2, DEFAULT_LOCATION);

    expect(a1.orbitPos).toEqual(a1Repeat.orbitPos);
    expect(a1.raHours).toBe(a1Repeat.raHours);
    expect(a1.orbitPos).not.toEqual(a2.orbitPos);
  });

  it('handles malformed dates and non-finite inputs safely without NaN', () => {
    const weird: AsteroidCatalogRecord = {
      id: 'bad-neo',
      name: 'Weird NEO',
      closeApproachDate: 'not-a-date',
      missDistanceKm: Number.NaN,
      missDistanceLunar: Number.POSITIVE_INFINITY,
      velocityKmh: -100,
      diameterMinM: Number.NaN,
      diameterMaxM: -10,
      hazardous: false,
    };

    const pos = computeAsteroidRealtimePosition(
      weird,
      new Date('invalid-date'),
      DEFAULT_LOCATION,
    );

    expect(Number.isFinite(pos.raHours)).toBe(true);
    expect(Number.isFinite(pos.decDeg)).toBe(true);
    expect(Number.isFinite(pos.altitude)).toBe(true);
    expect(Number.isFinite(pos.azimuth)).toBe(true);
    expect(Number.isFinite(pos.orbitPos.x)).toBe(true);
    expect(Number.isFinite(pos.currentDistanceKm)).toBe(true);
  });

  it('formats one-way light travel time accurately across scales', () => {
    expect(formatLightTime(1000)).toBe('< 0,01 s');
    expect(formatLightTime(384_400)).toBe('1.28 s');
    expect(formatLightTime(149_597_870.7)).toBe('8m 19s');
    expect(formatLightTime(1_500_000_000)).toBe('1h 23m');
    expect(formatLightTime(-1)).toBe('--');
  });

  it('enforces dark observatory CSS, safe minimalHud, and strict CSP constraints', () => {
    const cssContent = fs.readFileSync(path.resolve('src/style.css'), 'utf8');
    expect(cssContent).toContain('#030508');
    expect(cssContent).toContain('#sky-canvas');
    expect(cssContent).toContain('.hud-pill');

    const uiFiles = fs
      .readdirSync(path.resolve('src/ui'))
      .filter((f) => f.endsWith('.ts'));
    expect(uiFiles.length).toBeGreaterThanOrEqual(3);
    for (const file of uiFiles) {
      const uiContent = fs.readFileSync(path.resolve('src/ui', file), 'utf8');
      expect(uiContent, file).not.toMatch(/\sstyle="/i);
      expect(uiContent, file).not.toMatch(/\.innerHTML\s*=/i);
      expect(uiContent, file).not.toMatch(/\beval\s*\(/);
    }

    const viteContent = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
    expect(viteContent).toContain('https://fonts.googleapis.com');
    expect(viteContent).toContain('https://fonts.gstatic.com');
    expect(viteContent).toContain("script-src 'self'");
    expect(viteContent).toContain("object-src 'none'");
    expect(viteContent).toContain("base-uri 'none'");
  });
});
