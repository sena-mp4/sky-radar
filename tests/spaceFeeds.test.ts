import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeSatelliteLookAngles } from '../src/astronomy/satelliteMath';
import { DEFAULT_LOCATION } from '../src/config/constants';
import { parseAsteroidsFeed, parseIssTelemetry } from '../src/services/spaceFeeds';

describe('spaceFeeds & satelliteMath', () => {
  it('computes zenith look angle when ISS is directly overhead observer', () => {
    const look = computeSatelliteLookAngles(
      DEFAULT_LOCATION,
      DEFAULT_LOCATION.lat,
      DEFAULT_LOCATION.lon,
      420,
    );
    expect(look.visibleAboveHorizon).toBe(true);
    expect(look.altitude).toBeGreaterThan(89);
    expect(look.slantRangeKm).toBeCloseTo(420, 0);
    expect(look.groundDistanceKm).toBeLessThan(1);
  });

  it('places ISS below horizon at Earth antipode', () => {
    const look = computeSatelliteLookAngles(
      DEFAULT_LOCATION,
      -DEFAULT_LOCATION.lat,
      DEFAULT_LOCATION.lon + 180,
      420,
    );
    expect(look.visibleAboveHorizon).toBe(false);
    expect(look.altitude).toBeLessThan(-70);
  });

  it('places an equatorial satellite east of observer near azimuth 90 deg', () => {
    const eqObs = { name: 'Equador', lat: 0, lon: 0, elevation: 0 };
    const look = computeSatelliteLookAngles(eqObs, 0, 5, 420);
    expect(look.visibleAboveHorizon).toBe(true);
    expect(look.azimuth).toBeCloseTo(90, 0);
  });

  it('handles non-finite coordinates without returning NaN', () => {
    const look = computeSatelliteLookAngles(
      DEFAULT_LOCATION,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      420,
    );
    expect(Number.isFinite(look.altitude)).toBe(true);
    expect(Number.isFinite(look.azimuth)).toBe(true);
    expect(look.visibleAboveHorizon).toBe(false);
  });

  it('validates and sorts asteroids feed and handles malformed input safely', () => {
    const parsed = parseAsteroidsFeed({
      source: 'nasa-neows',
      updatedAt: '2026-12-15T06:00:00Z',
      items: [
        {
          id: 'b',
          name: 'Far Rock',
          closeApproachDate: '2026-12-16',
          missDistanceKm: 900_000,
          missDistanceLunar: 2.34,
          velocityKmh: 30_000,
          diameterMinM: 10,
          diameterMaxM: 25,
          hazardous: false,
        },
        {
          id: 'a',
          name: 'Close Rock',
          closeApproachDate: '2026-12-15',
          missDistanceKm: 120_000,
          missDistanceLunar: 0.31,
          velocityKmh: 45_000,
          diameterMinM: 50,
          diameterMaxM: 110,
          hazardous: true,
        },
        { bad: true },
      ],
    });

    expect(parsed.source).toBe('nasa-neows');
    expect(parsed.count).toBe(2);
    expect(parsed.items[0].id).toBe('a');
    expect(parsed.items[1].id).toBe('b');

    const fallback = parseAsteroidsFeed(null);
    expect(fallback.count).toBe(0);
    expect(fallback.items).toEqual([]);
  });

  it('verifies public/data/asteroids.json exists and parses cleanly', () => {
    const astPath = path.resolve('public/data/asteroids.json');
    expect(fs.existsSync(astPath)).toBe(true);
    const raw = JSON.parse(fs.readFileSync(astPath, 'utf8')) as unknown;
    const feed = parseAsteroidsFeed(raw);
    expect(feed.count).toBeGreaterThan(0);
  });

  it('validates physical orbital bounds for ISS telemetry', () => {
    const valid = parseIssTelemetry({
      latitude: -5.1,
      longitude: -42.8,
      altitude: 418.5,
      velocity: 27580,
      visibility: 'daylight',
      timestamp: 1700000000,
    });
    expect(valid.altitudeKm).toBeCloseTo(418.5, 2);

    expect(() =>
      parseIssTelemetry({
        latitude: 999,
        longitude: 0,
        altitude: 420,
        velocity: 27600,
      }),
    ).toThrow();
  });
});
