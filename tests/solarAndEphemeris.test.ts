import { describe, expect, it } from 'vitest';
import { DEEP_SKY_OBJECTS } from '../src/astronomy/deepSkyCatalog';
import {
  computeBodyEphemeris,
  computeQuickJumpEvents,
  computeSkyTwilightSummary,
} from '../src/astronomy/ephemerisMath';
import type { CameraMode } from '../src/astronomy/globeMath';
import {
  computeMajorMoonOffsets,
  computeOrbitEllipsePoints,
  computeSmoothCameraLerp,
  computeSolarSystemOrbits,
} from '../src/astronomy/solarSystemMath';
import {
  DEFAULT_LOCATION,
  PLANET_PHYSICAL_FACTS,
  PRESET_CITIES,
} from '../src/config/constants';
import {
  detectRecommendedQuality,
  getGraphicsProfile,
  GRAPHICS_PROFILES,
  nextGraphicsTier,
} from '../src/config/graphicsQuality';
import {
  isDeviceOrientationSupported,
  requestSkyCompassPermission,
  SkyCompassController,
} from '../src/platform/device';

describe('graphicsQuality', () => {
  it('defines low, medium, and high profiles with expected budgets', () => {
    expect(GRAPHICS_PROFILES.low.dirtyOnly).toBe(true);
    expect(GRAPHICS_PROFILES.low.targetFps).toBe(0);
    expect(GRAPHICS_PROFILES.low.maxDpr).toBe(1.25);
    expect(GRAPHICS_PROFILES.low.textureSize).toBe(256);
    expect(GRAPHICS_PROFILES.low.earthTextureWidth).toBe(512);
    expect(GRAPHICS_PROFILES.low.milkyWayCount).toBe(400);

    expect(GRAPHICS_PROFILES.medium.targetFps).toBe(30);
    expect(GRAPHICS_PROFILES.medium.textureSize).toBe(512);
    expect(GRAPHICS_PROFILES.medium.earthTextureWidth).toBe(1024);
    expect(GRAPHICS_PROFILES.medium.milkyWayCount).toBe(1100);

    expect(GRAPHICS_PROFILES.high.targetFps).toBe(60);
    expect(GRAPHICS_PROFILES.high.textureSize).toBe(1024);
    expect(GRAPHICS_PROFILES.high.earthTextureWidth).toBe(2048);
    expect(GRAPHICS_PROFILES.high.milkyWayCount).toBe(2200);
    expect(GRAPHICS_PROFILES.high.enableSunPlasma).toBe(true);
    expect(GRAPHICS_PROFILES.high.enableRingShadows).toBe(true);
  });

  it('cycles tiers and resolves getGraphicsProfile cleanly', () => {
    expect(nextGraphicsTier('low')).toBe('medium');
    expect(nextGraphicsTier('medium')).toBe('high');
    expect(nextGraphicsTier('high')).toBe('low');
    expect(getGraphicsProfile('medium').shortLabel).toBe('MED');
  });

  it('detects recommended tier from environment hints', () => {
    expect(
      detectRecommendedQuality({
        prefersReducedMotion: true,
        hardwareConcurrency: 16,
        deviceMemory: 32,
      }),
    ).toBe('low');
    expect(
      detectRecommendedQuality({
        hardwareConcurrency: 2,
        deviceMemory: 2,
        viewportWidth: 1440,
      }),
    ).toBe('low');
    expect(
      detectRecommendedQuality({
        hardwareConcurrency: 4,
        deviceMemory: 4,
        isCoarsePointer: true,
        viewportWidth: 390,
      }),
    ).toBe('low');
    expect(
      detectRecommendedQuality({
        hardwareConcurrency: 4,
        deviceMemory: 4,
        isCoarsePointer: false,
        viewportWidth: 1280,
      }),
    ).toBe('medium');
    expect(
      detectRecommendedQuality({
        hardwareConcurrency: 12,
        deviceMemory: 16,
        isCoarsePointer: false,
        viewportWidth: 1920,
      }),
    ).toBe('high');
  });
});

describe('constants & deepSkyCatalog', () => {
  it('keeps Teresina first and appends international observatory presets', () => {
    expect(PRESET_CITIES[0].name).toBe(DEFAULT_LOCATION.name);
    const names = PRESET_CITIES.map((c) => c.name);
    expect(names).toContain('Paranal / Atacama, CL');
    expect(names).toContain('Mauna Kea, HI');
    expect(names).toContain('Cape Canaveral, FL');
    expect(names).toContain('Tóquio, JP');
    expect(names).toContain('Londres, UK');
    expect(names).toContain('Sydney, AU');
  });

  it('includes physical facts for Sun, Earth, Moon, and all 7 other planets', () => {
    const required = [
      'Sun',
      'Earth',
      'Moon',
      'Mercury',
      'Venus',
      'Mars',
      'Jupiter',
      'Saturn',
      'Uranus',
      'Neptune',
    ];
    for (const id of required) {
      const fact = PLANET_PHYSICAL_FACTS[id];
      expect(fact).toBeDefined();
      expect(fact.radiusKm).toBeGreaterThan(0);
      expect(fact.gravityMs2).toBeGreaterThan(0);
      expect(fact.classification.length).toBeGreaterThan(0);
    }
  });

  it('widens CameraMode to include solar', () => {
    const modes: CameraMode[] = ['orbit', 'solar', 'surface'];
    expect(modes).toHaveLength(3);
  });

  it('expands DEEP_SKY_OBJECTS with 10 additional real Messier/NGC objects', () => {
    expect(DEEP_SKY_OBJECTS.length).toBeGreaterThanOrEqual(16);
    const ids = DEEP_SKY_OBJECTS.map((o) => o.id);
    for (const id of ['m1', 'm42', 'm31', 'm45', 'm13', 'm51', 'm57', 'm8', 'm20', 'm81', 'm104', 'ngc5139', 'lmc']) {
      expect(ids).toContain(id);
    }
    for (const obj of DEEP_SKY_OBJECTS) {
      expect(obj.raHours).toBeGreaterThanOrEqual(0);
      expect(obj.raHours).toBeLessThan(24);
      expect(obj.decDeg).toBeGreaterThanOrEqual(-90);
      expect(obj.decDeg).toBeLessThanOrEqual(90);
      expect(obj.distanceLy).toBeGreaterThan(0);
    }
  });
});

describe('solarSystemMath', () => {
  const epoch = new Date('2026-06-21T00:00:00Z');

  it('computes heliocentric orbits for Earth and all 7 planets in increasing scenic radii', () => {
    const poses = computeSolarSystemOrbits(epoch);
    expect(poses.map((p) => p.id)).toEqual([
      'Mercury',
      'Venus',
      'Earth',
      'Mars',
      'Jupiter',
      'Saturn',
      'Uranus',
      'Neptune',
    ]);

    for (let i = 1; i < poses.length; i++) {
      expect(poses[i].orbitalRadiusScene).toBeGreaterThan(poses[i - 1].orbitalRadiusScene);
    }

    const earth = poses.find((p) => p.id === 'Earth')!;
    expect(earth.distanceSunAu).toBeCloseTo(1.016, 1);
    expect(earth.speedKmS).toBeGreaterThan(28);
    expect(earth.speedKmS).toBeLessThan(31);
  });

  it('computes offsets for Moon, 4 Galilean moons, and Titan', () => {
    const moons = computeMajorMoonOffsets(epoch);
    expect(moons.map((m) => m.id)).toEqual([
      'Moon',
      'Io',
      'Europa',
      'Ganymede',
      'Callisto',
      'Titan',
    ]);
    for (const m of moons) {
      expect(Number.isFinite(m.offset.x)).toBe(true);
      expect(Number.isFinite(m.offset.y)).toBe(true);
      expect(Number.isFinite(m.offset.z)).toBe(true);
    }
  });

  it('generates closed orbit ellipse points and clamps camera lerp', () => {
    const pts = computeOrbitEllipsePoints(25, 64);
    expect(pts).toHaveLength(65);
    expect(pts[0].x).toBeCloseTo(pts[64].x, 6);
    expect(pts[0].z).toBeCloseTo(pts[64].z, 6);

    const mid = computeSmoothCameraLerp({ x: 0, y: 0, z: 0 }, { x: 10, y: 20, z: 30 }, 0.5);
    expect(mid).toEqual({ x: 5, y: 10, z: 15 });
    const clamped = computeSmoothCameraLerp({ x: 0, y: 0, z: 0 }, { x: 10, y: 10, z: 10 }, 2);
    expect(clamped).toEqual({ x: 10, y: 10, z: 10 });
  });
});

describe('ephemerisMath', () => {
  const date = new Date('2026-06-21T15:00:00Z');

  it('computes Sun ephemeris and 24h curve for Teresina', () => {
    const eph = computeBodyEphemeris('Sun', date, DEFAULT_LOCATION);
    expect(eph.altitudeCurve24h).toHaveLength(25);
    expect(eph.riseTime).toBeInstanceOf(Date);
    expect(eph.setTime).toBeInstanceOf(Date);
    expect(eph.isCircumpolar).toBe(false);
    expect(eph.neverRises).toBe(false);
    expect(eph.maxAltitudeDeg).toBeGreaterThan(50);
  });

  it('computes twilight summary in Portuguese and lunar phase dates', () => {
    const summary = computeSkyTwilightSummary(date, DEFAULT_LOCATION);
    expect(summary.phaseLabel).toBe('Dia');
    expect(summary.sunrise).toBeInstanceOf(Date);
    expect(summary.sunset).toBeInstanceOf(Date);
    expect(summary.nextFullMoon).toBeInstanceOf(Date);
    expect(summary.nextNewMoon).toBeInstanceOf(Date);
  });

  it('computes quick-jump events including sunset, night, midnight, sunrise, and full moon', () => {
    const events = computeQuickJumpEvents(date, DEFAULT_LOCATION);
    const ids = events.map((e) => e.id);
    expect(ids).toContain('sunset');
    expect(ids).toContain('astronomical-night');
    expect(ids).toContain('local-midnight');
    expect(ids).toContain('sunrise');
    expect(ids).toContain('next-full-moon');
    for (const ev of events) {
      expect(ev.time.getTime()).toBeGreaterThanOrEqual(date.getTime());
    }
  });
});

describe('device compass helpers (Node environment)', () => {
  it('handles missing window gracefully', async () => {
    expect(isDeviceOrientationSupported()).toBe(false);
    expect(await requestSkyCompassPermission()).toBe(false);
    const ctrl = new SkyCompassController({ onUpdate: () => {} });
    expect(ctrl.start()).toBe(false);
    expect(ctrl.isRunning).toBe(false);
    ctrl.stop();
  });
});
