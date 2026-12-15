import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  azimuthToCardinal,
  getSolarSystemBodies,
  raDecToAltAz,
} from '../src/astronomy/skyMath';
import { DEFAULT_LOCATION } from '../src/config/constants';

describe('skyMath', () => {
  it('places the Sun above the horizon at local noon and below at local midnight in Teresina', () => {
    // Teresina is at lon -42.80° (UTC-3), so local solar noon ~ 15:00 UTC
    const noonUtc = new Date('2026-06-21T15:00:00Z');
    const midnightUtc = new Date('2026-06-21T03:00:00Z');

    const noonBodies = getSolarSystemBodies(noonUtc, DEFAULT_LOCATION);
    const midnightBodies = getSolarSystemBodies(midnightUtc, DEFAULT_LOCATION);

    const noonSun = noonBodies.find((b) => b.id === 'Sun');
    const midnightSun = midnightBodies.find((b) => b.id === 'Sun');

    expect(noonSun).toBeDefined();
    expect(midnightSun).toBeDefined();
    expect(noonSun!.altitude).toBeGreaterThan(40);
    expect(midnightSun!.altitude).toBeLessThan(-40);
  });

  it('computes all 9 solar system bodies with finite coordinates and Moon phase', () => {
    const date = new Date('2026-09-15T22:00:00Z');
    const bodies = getSolarSystemBodies(date, DEFAULT_LOCATION);

    expect(bodies).toHaveLength(9);
    for (const body of bodies) {
      expect(Number.isFinite(body.altitude)).toBe(true);
      expect(Number.isFinite(body.azimuth)).toBe(true);
      expect(Number.isFinite(body.magnitude)).toBe(true);
      expect(Number.isFinite(body.distanceAu)).toBe(true);
    }

    const moon = bodies.find((b) => b.id === 'Moon');
    expect(moon?.phaseName).toBeTruthy();
    expect(moon?.distanceKm).toBeGreaterThan(300_000);
  });

  it('converts RA/Dec to finite Alt/Az without NaN or Infinity', () => {
    const date = new Date('2026-06-21T23:00:00Z');
    const sirius = raDecToAltAz(date, DEFAULT_LOCATION, 6.7525, -16.716);
    expect(Number.isFinite(sirius.altitude)).toBe(true);
    expect(Number.isFinite(sirius.azimuth)).toBe(true);
    expect(sirius.azimuth).toBeGreaterThanOrEqual(0);
    expect(sirius.azimuth).toBeLessThan(360);
    expect(azimuthToCardinal(90)).toBe('L');
    expect(azimuthToCardinal(270)).toBe('O');
  });

  it('validates public/data/stars.json size (< 200 KB) and catalog integrity', () => {
    const starsPath = path.resolve('public/data/stars.json');
    const constPath = path.resolve('public/data/constellations.json');

    expect(fs.existsSync(starsPath)).toBe(true);
    expect(fs.existsSync(constPath)).toBe(true);

    const sizeBytes = fs.statSync(starsPath).size;
    expect(sizeBytes).toBeGreaterThan(1000);
    expect(sizeBytes).toBeLessThan(200 * 1024);

    const stars = JSON.parse(fs.readFileSync(starsPath, 'utf8')) as unknown[];
    expect(Array.isArray(stars)).toBe(true);
    expect(stars.length).toBeGreaterThan(50);

    for (const item of stars) {
      expect(Array.isArray(item)).toBe(true);
      const arr = item as [number, number, number, number, string?];
      expect(Number.isFinite(arr[0])).toBe(true);
      expect(arr[0]).toBeGreaterThanOrEqual(0);
      expect(arr[0]).toBeLessThan(24);
      expect(Number.isFinite(arr[1])).toBe(true);
      expect(arr[1]).toBeGreaterThanOrEqual(-90);
      expect(arr[1]).toBeLessThanOrEqual(90);
      expect(Number.isFinite(arr[2])).toBe(true);
      expect(arr[2]).toBeLessThanOrEqual(6.0);
    }

    const constellations = JSON.parse(fs.readFileSync(constPath, 'utf8')) as unknown[];
    expect(Array.isArray(constellations)).toBe(true);
    expect(constellations.length).toBeGreaterThan(5);
  });
});
