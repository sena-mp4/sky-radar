import { describe, expect, it } from 'vitest';
import { CelestialRegistry, CosmicClock } from '../src/core/celestialRegistry';
import { KM_PER_AU, distanceVec3 } from '../src/core/universeScale';

describe('CelestialRegistry & CosmicClock', () => {
  it('places Earth near 1 AU and Moon near 384,400 km from Earth', () => {
    const registry = new CelestialRegistry();
    registry.update(new Date('2026-12-30T12:00:00Z'));

    const earth = registry.getBody('earth');
    const moon = registry.getBody('moon');
    const sun = registry.getBody('sun');
    const sgr = registry.getBody('sgr-a');

    expect(earth).toBeDefined();
    expect(moon).toBeDefined();
    expect(sun).toBeDefined();
    expect(sgr).toBeDefined();

    const earthDistAu = earth!.distanceFromSunKm / KM_PER_AU;
    expect(earthDistAu).toBeGreaterThan(0.95);
    expect(earthDistAu).toBeLessThan(1.05);

    const moonDistKm = distanceVec3(earth!.worldPos, moon!.worldPos);
    expect(moonDistKm).toBeGreaterThan(350_000);
    expect(moonDistKm).toBeLessThan(410_000);
  });

  it('registers live asteroids and ISS telemetry overrides', () => {
    const registry = new CelestialRegistry();
    registry.setAsteroids([
      {
        id: 'test-1',
        name: '2026 XY',
        closeApproachDate: '2026-12-31',
        missDistanceKm: 250_000,
        missDistanceLunar: 0.65,
        velocityKmh: 40_000,
        diameterMinM: 40,
        diameterMaxM: 90,
        hazardous: true,
      },
    ]);
    registry.update(new Date('2026-12-30T12:00:00Z'), {
      latitude: 0,
      longitude: 0,
      altitudeKm: 420,
      velocityKmh: 27_600,
      visibility: 'daylight',
      timestamp: 1_700_000_000,
    });

    const earth = registry.getBody('earth')!;
    const iss = registry.getBody('iss')!;
    expect(distanceVec3(earth.worldPos, iss.worldPos)).toBeCloseTo(6_371 + 420, 0);
    expect(registry.getAsteroids()).toHaveLength(1);
    expect(registry.getAsteroids()[0].meta?.hazardous).toBe(true);
  });

  it('steps CosmicClock speed presets and respects pause', () => {
    const t0 = Date.UTC(2026, 11, 30, 0, 0, 0);
    const clock = new CosmicClock(t0);
    expect(clock.getPreset().id).toBe('live');

    clock.advance(0.2);
    expect(clock.getTimeMs() - t0).toBeCloseTo(200, 0);

    clock.stepPreset(1); // 1m/s
    clock.stepPreset(1); // 1h/s
    expect(clock.getPreset().id).toBe('1h');
    const before = clock.getTimeMs();
    clock.advance(0.1);
    expect(clock.getTimeMs() - before).toBeCloseTo(360_000, 0);

    clock.togglePause();
    const pausedAt = clock.getTimeMs();
    clock.advance(0.2);
    expect(clock.getTimeMs()).toBe(pausedAt);
  });

  it('registers full v1.0 catalog (8 planets, 7 dwarfs, 17 moons, 3 comets, 22+ stars, 14 exoplanets, 17 deep-sky incl. 6 galaxies) beyond 100x Pluto', () => {
    const registry = new CelestialRegistry();
    registry.update(new Date('2026-12-30T12:00:00Z'));

    expect(registry.getMajorBodies().length).toBeGreaterThanOrEqual(88);
    expect(registry.getByKind('planet')).toHaveLength(8);
    expect(registry.getByKind('dwarf')).toHaveLength(7);
    expect(registry.getByKind('moon')).toHaveLength(17);
    expect(registry.getComets()).toHaveLength(3);
    expect(registry.getByKind('star').length).toBeGreaterThanOrEqual(22);
    expect(registry.getByKind('exoplanet')).toHaveLength(14);
    expect(registry.getNebulae()).toHaveLength(17);
    expect(registry.getGalaxies()).toHaveLength(6);

    expect(registry.getBody('cygnus-x1')?.def.blackHoleKind).toBe('stellar');
    expect(registry.getBody('crab-pulsar')?.def.isPulsar).toBe(true);
    expect(registry.getBody('trappist-1')).toBeDefined();
    expect(registry.getBody('kepler-186')).toBeDefined();
    expect(registry.getBody('55-cancri')).toBeDefined();
    expect(registry.getBody('hd-189733')).toBeDefined();
    expect(registry.getBody('k2-18')).toBeDefined();
    expect(registry.getBody('51-pegasi')).toBeDefined();
    expect(registry.getBody('tau-ceti')).toBeDefined();
    expect(registry.getBody('andromeda-m31')?.def.deepSkyKind).toBe('galaxy');
    expect(registry.getBody('triangulum-m33')?.def.deepSkyKind).toBe('galaxy');
    expect(registry.getBody('lmc')?.def.deepSkyKind).toBe('galaxy');
    expect(registry.getBody('smc')?.def.deepSkyKind).toBe('galaxy');
    expect(registry.getBody('sombrero-m104')?.def.deepSkyKind).toBe('galaxy');
    expect(registry.getBody('whirlpool-m51')?.def.deepSkyKind).toBe('galaxy');
    expect(registry.getBody('comet-halley')?.def.kind).toBe('comet');
    expect(registry.getBody('comet-hale-bopp')?.def.kind).toBe('comet');
    expect(registry.getBody('comet-neowise')?.def.kind).toBe('comet');
    expect(registry.getBody('vesta')).toBeDefined();
    expect(registry.getBody('sedna')).toBeDefined();

    // Every single registered body must have finite non-zero radius and valid fly-to factor
    for (const body of registry.getMajorBodies()) {
      expect(Number.isFinite(body.def.radiusKm)).toBe(true);
      expect(body.def.radiusKm).toBeGreaterThan(0);
      expect(body.def.defaultAltitudeFactor).toBeGreaterThan(0);
      expect(Number.isFinite(body.worldPos.x)).toBe(true);
      expect(Number.isFinite(body.worldPos.y)).toBe(true);
      expect(Number.isFinite(body.worldPos.z)).toBe(true);
    }

    // Verify exoplanets in hosted systems orbit their real host stars tightly
    const t1 = registry.getBody('trappist-1')!;
    const t1e = registry.getBody('trappist-1e')!;
    expect(distanceVec3(t1.worldPos, t1e.worldPos)).toBeGreaterThan(t1.def.radiusKm * 3);
    expect(distanceVec3(t1.worldPos, t1e.worldPos)).toBeLessThan(1.2e10);

    const pluto = registry.getBody('pluto')!;
    const plutoOrbit = Math.max(pluto.distanceFromSunKm, 39.48 * KM_PER_AU);
    const sgrA = registry.getBody('sgr-a')!;
    expect(sgrA.distanceFromSunKm).toBeGreaterThan(plutoOrbit * 100);

    for (const neb of registry.getNebulae()) {
      expect(neb.distanceFromSunKm).toBeGreaterThan(plutoOrbit * 100);
    }
    for (const exo of registry.getByKind('exoplanet')) {
      expect(exo.distanceFromSunKm).toBeGreaterThan(plutoOrbit * 100);
      expect(exo.def.archetype).toBeDefined();
    }

    // Verify NASA NEOs receive sane navigable visual radii well above CAMERA_NEAR
    registry.setAsteroids([
      {
        id: '3400310',
        name: '(2008 BX2)',
        closeApproachDate: '2027-01-01',
        missDistanceKm: 16_596_667,
        missDistanceLunar: 43.16,
        velocityKmh: 45_686,
        diameterMinM: 51,
        diameterMaxM: 113,
        hazardous: false,
      },
    ]);
    registry.update(new Date('2026-12-30T12:00:00Z'));
    const bx2 = registry.getBody('neo-3400310')!;
    expect(bx2.def.radiusKm).toBeGreaterThanOrEqual(12);
    expect(bx2.meta?.diameterMaxM).toBe(113);
  });
});
