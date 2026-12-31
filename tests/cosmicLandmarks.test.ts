import { describe, expect, it } from 'vitest';
import { CelestialRegistry, GALACTIC_CENTER_WORLD_POS } from '../src/core/celestialRegistry';
import { SURFACE_LANDMARKS, findSurfaceLandmark } from '../src/core/cosmicTours';
import {
  OBSERVABLE_UNIVERSE_RADIUS_KM,
  OBSERVABLE_UNIVERSE_RADIUS_LY,
  distanceVec3,
  isWithinRenderSafeRange,
} from '../src/core/universeScale';

describe('v1.0 Surface Landmarks & Local Group Scale', () => {
  it('resolves Mars, Moon, and Earth landmarks with valid geodetic coordinates', () => {
    const olympus = findSurfaceLandmark('lm-olympus-mons');
    const valles = findSurfaceLandmark('lm-valles-marineris');
    const gale = findSurfaceLandmark('lm-gale-crater');
    const tycho = findSurfaceLandmark('lm-tycho-crater');
    const tranquility = findSurfaceLandmark('lm-tranquility');

    expect(olympus?.bodyId).toBe('mars');
    expect(olympus?.latDeg).toBeCloseTo(18.65, 2);
    expect(olympus?.lonDeg).toBeCloseTo(-133.8, 1);

    expect(valles?.bodyId).toBe('mars');
    expect(gale?.bodyId).toBe('mars');
    expect(tycho?.bodyId).toBe('moon');
    expect(tranquility?.bodyId).toBe('moon');

    for (const lm of SURFACE_LANDMARKS) {
      expect(lm.latDeg).toBeGreaterThanOrEqual(-90);
      expect(lm.latDeg).toBeLessThanOrEqual(90);
      expect(lm.lonDeg).toBeGreaterThanOrEqual(-180);
      expect(lm.lonDeg).toBeLessThanOrEqual(180);
      expect(lm.altitudeKm).toBeGreaterThan(0);
    }
  });

  it('accommodates all 6 Local Group galaxies with safe orbital room inside render bounds', () => {
    expect(OBSERVABLE_UNIVERSE_RADIUS_LY).toBeGreaterThanOrEqual(3_200_000);
    const registry = new CelestialRegistry();
    registry.update(new Date('2026-12-30T12:00:00Z'));

    const galaxies = registry.getGalaxies();
    expect(galaxies).toHaveLength(6);

    for (const g of galaxies) {
      const distFromGc = distanceVec3(g.worldPos, GALACTIC_CENTER_WORLD_POS);
      const orbitPadding = g.def.radiusKm * g.def.defaultAltitudeFactor;
      expect(distFromGc + orbitPadding).toBeLessThan(OBSERVABLE_UNIVERSE_RADIUS_KM);
      expect(isWithinRenderSafeRange(g.worldPos)).toBe(true);
    }
  });
});
