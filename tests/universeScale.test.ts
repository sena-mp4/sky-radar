import { describe, expect, it } from 'vitest';
import {
  GALAXY_BASE_KM,
  GALAXY_SUN_DISTANCE_LY,
  KM_PER_AU,
  computeAdaptiveFlightSpeed,
  computeAdaptiveZoomSpeed,
  computeScaleWeights,
  formatDistance,
  galacticLyToWorldKm,
  isWithinRenderSafeRange,
  worldKmToGalacticLy,
  worldToCameraRelative,
} from '../src/core/universeScale';

describe('universeScale', () => {
  it('computes precise Float32-safe Floating Origin offsets at 1 AU', () => {
    const earth = { x: KM_PER_AU, y: 0, z: 0 };
    const cam = { x: KM_PER_AU + 420.5, y: 0, z: 0 };
    const rel = worldToCameraRelative(earth, cam);
    expect(rel.x).toBeCloseTo(-420.5, 3);
    expect(rel.y).toBe(0);
    expect(rel.z).toBe(0);
    expect(isWithinRenderSafeRange(rel)).toBe(true);
  });

  it('compresses and inverts galactic light-year distances accurately', () => {
    const worldKm = galacticLyToWorldKm(GALAXY_SUN_DISTANCE_LY);
    expect(worldKm).toBeGreaterThan(GALAXY_BASE_KM * 2.5);
    expect(worldKm).toBeLessThan(5e12);
    const backLy = worldKmToGalacticLy(worldKm);
    expect(backLy).toBeCloseTo(GALAXY_SUN_DISTANCE_LY, 1);
  });

  it('blends smoothly across atmosphere, planet, solar, and galaxy planes', () => {
    const atmo = computeScaleWeights(60, KM_PER_AU);
    expect(atmo.dominant).toBe('atmosphere');
    expect(atmo.atmosphere).toBeGreaterThan(0.9);

    const planet = computeScaleWeights(18_000, KM_PER_AU);
    expect(planet.dominant).toBe('planet');
    expect(planet.planet).toBeGreaterThan(0.9);

    const solar = computeScaleWeights(80_000_000, 1.5e8);
    expect(solar.dominant).toBe('solar');
    expect(solar.solar).toBeGreaterThan(0.9);

    const galaxy = computeScaleWeights(1e12, GALAXY_BASE_KM * 1.1);
    expect(galaxy.dominant).toBe('galaxy');
    expect(galaxy.galaxy).toBeGreaterThan(0.9);
  });

  it('scales zoom and flight speeds adaptively with distance', () => {
    const nearZoom = computeAdaptiveZoomSpeed(500);
    const farZoom = computeAdaptiveZoomSpeed(1e9);
    expect(farZoom).toBeGreaterThan(nearZoom);

    const slowFlight = computeAdaptiveFlightSpeed(200, false);
    const fastFlight = computeAdaptiveFlightSpeed(200_000, false);
    const boosted = computeAdaptiveFlightSpeed(200_000, true);
    expect(fastFlight).toBeGreaterThan(slowFlight);
    expect(boosted).toBeCloseTo(fastFlight * 4, 3);
  });

  it('formats distances across meters, km, AU, and light-years', () => {
    expect(formatDistance(0.42)).toBe('420 m');
    expect(formatDistance(420)).toContain('km');
    expect(formatDistance(KM_PER_AU)).toBe('1.00 AU');
    expect(formatDistance(galacticLyToWorldKm(26_670))).toContain('ly');
  });
});
