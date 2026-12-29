import { describe, expect, it } from 'vitest';
import {
  EARTH_LANDMARKS,
  filterVisibleEarthLandmarks,
} from '../src/astronomy/earthLandmarks';
import {
  computeGalacticOmega,
  computeGalaxyCameraPosition,
  DEFAULT_GALAXY_CAMERA,
  GALAXY_DISK_RADIUS,
  GALAXY_LANDMARKS,
  generateGalaxyNebulaClouds,
  generateLivingGalaxyBuffers,
} from '../src/astronomy/galaxyMath';
import type { CameraMode } from '../src/astronomy/globeMath';
import {
  EARTH_LANDMARK_TIERS,
  GALAXY_LY_PER_UNIT,
  GALAXY_SCALE_RINGS_LY,
} from '../src/config/constants';
import {
  getGraphicsProfile,
  GRAPHICS_PROFILES,
} from '../src/config/graphicsQuality';

const REQUIRED_GALAXY_IDS = [
  'sgr-a',
  'sol',
  'orion-nebula',
  'carina-nebula',
  'eagle-nebula',
  'crab-pulsar',
  'cygnus-x1',
  'pleiades',
  'lagoon-nebula',
  'omega-centauri',
  'westerlund-1',
  'lmc',
  'smc',
  'andromeda',
] as const;

const REQUIRED_EARTH_IDS = [
  'teresina',
  'brasilia',
  'sao-paulo',
  'rio-de-janeiro',
  'manaus',
  'paranal',
  'alma',
  'mauna-kea',
  'kennedy',
  'alcantara',
  'kourou',
  'baikonur',
  'greenwich',
  'roque-muchachos',
  'gsfc',
  'houston-jsc',
  'paris',
  'lisboa',
  'cairo-gize',
  'tokyo',
  'sydney',
  'cape-town',
  'new-york',
  'mexico-city',
  'reykjavik',
  'svalbard',
  'everest',
  'south-pole',
] as const;

describe('galaxyMath', () => {
  it('widens CameraMode to include galaxy', () => {
    const modes: CameraMode[] = ['orbit', 'solar', 'galaxy', 'surface'];
    expect(modes).toHaveLength(4);
  });

  it('defines 14 curated Milky Way landmarks with accurate anchors', () => {
    expect(GALAXY_DISK_RADIUS).toBe(180);
    expect(GALAXY_LANDMARKS).toHaveLength(14);

    const ids = GALAXY_LANDMARKS.map((lm) => lm.id);
    expect(new Set(ids).size).toBe(14);
    for (const id of REQUIRED_GALAXY_IDS) {
      expect(ids).toContain(id);
    }

    const byId = new Map(GALAXY_LANDMARKS.map((lm) => [lm.id, lm]));
    const sgrA = byId.get('sgr-a')!;
    expect(sgrA.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(sgrA.kind).toBe('core');

    const sol = byId.get('sol')!;
    expect(sol.position).toEqual({ x: -88, y: 2.2, z: 16 });
    expect(sol.diveMode).toBe('solar');
    expect(sol.distanceLy).toBe(0);

    for (const satId of ['lmc', 'smc', 'andromeda']) {
      const sat = byId.get(satId)!;
      expect(sat.kind).toBe('satellite');
      const dist = Math.hypot(sat.position.x, sat.position.y, sat.position.z);
      expect(dist).toBeGreaterThan(GALAXY_DISK_RADIUS);
    }

    for (const lm of GALAXY_LANDMARKS) {
      expect(lm.colorHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(lm.radiusScene).toBeGreaterThan(0);
      expect(lm.distanceLy).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(lm.position.x)).toBe(true);
      expect(Number.isFinite(lm.position.y)).toBe(true);
      expect(Number.isFinite(lm.position.z)).toBe(true);
    }
  });

  it('computes monotonically decreasing differential rotation omega(r)', () => {
    const radii = [0, 5, 25, 89.5, 140, 180, 300];
    for (let i = 1; i < radii.length; i++) {
      expect(computeGalacticOmega(radii[i - 1])).toBeGreaterThan(
        computeGalacticOmega(radii[i]),
      );
    }
    expect(computeGalacticOmega(300)).toBeGreaterThan(0);
    expect(computeGalacticOmega(Number.NaN)).toBe(computeGalacticOmega(0));
  });

  it('generates deterministic, spectrally diverse barred spiral star buffers', () => {
    const a = generateLivingGalaxyBuffers(2500, 20261229);
    const b = generateLivingGalaxyBuffers(2500, 20261229);
    const c = generateLivingGalaxyBuffers(2500, 42);

    expect(a.count).toBe(2500);
    expect(a.positions).toHaveLength(2500 * 3);
    expect(a.colors).toHaveLength(2500 * 3);
    expect(a.sizes).toHaveLength(2500);
    expect(a.omegas).toHaveLength(2500);
    expect(a.phases).toHaveLength(2500);

    expect(a.positions).toEqual(b.positions);
    expect(a.colors).toEqual(b.colors);
    expect(a.omegas).toEqual(b.omegas);
    expect(a.positions[0]).not.toBe(c.positions[0]);

    let hasWarmBulge = false;
    let hasBlueArm = false;
    let hasRoseHii = false;
    let innerOmegaSum = 0;
    let innerCount = 0;
    let outerOmegaSum = 0;
    let outerCount = 0;

    for (let i = 0; i < a.count; i++) {
      const i3 = i * 3;
      const x = a.positions[i3];
      const y = a.positions[i3 + 1];
      const z = a.positions[i3 + 2];
      const r = a.colors[i3];
      const g = a.colors[i3 + 1];
      const bl = a.colors[i3 + 2];

      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(Number.isFinite(z)).toBe(true);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(1);
      expect(bl).toBeGreaterThanOrEqual(0);
      expect(bl).toBeLessThanOrEqual(1);
      expect(a.sizes[i]).toBeGreaterThan(0);

      const planarR = Math.hypot(x, z);
      expect(a.omegas[i]).toBeCloseTo(computeGalacticOmega(planarR), 6);

      if (planarR < 25) {
        innerOmegaSum += a.omegas[i];
        innerCount++;
        if (r > bl + 0.1) hasWarmBulge = true;
      } else if (planarR > 120) {
        outerOmegaSum += a.omegas[i];
        outerCount++;
      }

      if (bl > r + 0.1) hasBlueArm = true;
      if (r > g + 0.25 && bl > g + 0.15) hasRoseHii = true;
    }

    expect(hasWarmBulge).toBe(true);
    expect(hasBlueArm).toBe(true);
    expect(hasRoseHii).toBe(true);
    expect(innerCount).toBeGreaterThan(0);
    expect(outerCount).toBeGreaterThan(0);
    expect(innerOmegaSum / innerCount).toBeGreaterThan(
      outerOmegaSum / outerCount,
    );

    const empty = generateLivingGalaxyBuffers(0);
    expect(empty.count).toBe(0);
    expect(empty.positions).toHaveLength(0);
    expect(generateLivingGalaxyBuffers(-10).count).toBe(0);
    expect(generateLivingGalaxyBuffers(Number.NaN).count).toBe(0);
  });

  it('generates volumetric nebula clouds across emission, reflection, and dust kinds', () => {
    const clouds = generateGalaxyNebulaClouds(90, 20261230);
    const repeat = generateGalaxyNebulaClouds(90, 20261230);

    expect(clouds).toHaveLength(90);
    expect(clouds).toEqual(repeat);

    const kinds = new Set(clouds.map((cl) => cl.kind));
    expect(kinds.has('emission')).toBe(true);
    expect(kinds.has('reflection')).toBe(true);
    expect(kinds.has('dust')).toBe(true);

    for (const cl of clouds) {
      expect(cl.colorHex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(cl.size).toBeGreaterThan(0);
      expect(cl.alpha).toBeGreaterThan(0);
      expect(cl.alpha).toBeLessThanOrEqual(1);
      expect(cl.omega).toBeCloseTo(
        computeGalacticOmega(Math.hypot(cl.position.x, cl.position.z)),
        6,
      );
      expect(Number.isFinite(cl.phase)).toBe(true);
    }

    expect(generateGalaxyNebulaClouds(0)).toEqual([]);
    expect(generateGalaxyNebulaClouds(Number.NaN)).toEqual([]);
  });

  it('frames Sgr A*, Sol foreground, and Andromeda background from DEFAULT_GALAXY_CAMERA', () => {
    const camPos = computeGalaxyCameraPosition(DEFAULT_GALAXY_CAMERA);
    const target = DEFAULT_GALAXY_CAMERA.target;
    const fwd = {
      x: target.x - camPos.x,
      y: target.y - camPos.y,
      z: target.z - camPos.z,
    };

    const sgrA = GALAXY_LANDMARKS.find((l) => l.id === 'sgr-a')!.position;
    const sol = GALAXY_LANDMARKS.find((l) => l.id === 'sol')!.position;
    const m31 = GALAXY_LANDMARKS.find((l) => l.id === 'andromeda')!.position;

    const dotWithFwd = (p: { x: number; y: number; z: number }) =>
      (p.x - camPos.x) * fwd.x +
      (p.y - camPos.y) * fwd.y +
      (p.z - camPos.z) * fwd.z;
    const distFromCam = (p: { x: number; y: number; z: number }) =>
      Math.hypot(p.x - camPos.x, p.y - camPos.y, p.z - camPos.z);

    expect(dotWithFwd(sgrA)).toBeGreaterThan(0);
    expect(dotWithFwd(sol)).toBeGreaterThan(0);
    expect(dotWithFwd(m31)).toBeGreaterThan(0);
    expect(distFromCam(sol)).toBeLessThan(distFromCam(m31));

    const clamped = computeGalaxyCameraPosition({
      yawDeg: 0,
      pitchDeg: 120,
      distance: 2,
      target: { x: Number.NaN, y: 0, z: 0 },
    });
    expect(Number.isFinite(clamped.x)).toBe(true);
    expect(clamped.y).toBeCloseTo(20 * Math.sin((85 * Math.PI) / 180), 4);
  });
});

describe('earthLandmarks', () => {
  it('defines 28 valid global sites across 3 progressive zoom tiers', () => {
    expect(EARTH_LANDMARKS).toHaveLength(28);
    const ids = EARTH_LANDMARKS.map((lm) => lm.id);
    expect(new Set(ids).size).toBe(28);
    for (const id of REQUIRED_EARTH_IDS) {
      expect(ids).toContain(id);
    }

    const tier1 = EARTH_LANDMARKS.filter((lm) => lm.minOrbitDistToShow > 42);
    const tier2 = EARTH_LANDMARKS.filter(
      (lm) => lm.minOrbitDistToShow > 26 && lm.minOrbitDistToShow <= 42,
    );
    const tier3 = EARTH_LANDMARKS.filter((lm) => lm.minOrbitDistToShow <= 26);

    expect(tier1.length).toBeGreaterThan(0);
    expect(tier2.length).toBeGreaterThan(0);
    expect(tier3.length).toBeGreaterThan(0);
    expect(tier1.length + tier2.length + tier3.length).toBe(28);

    for (const lm of tier1) {
      expect(lm.minOrbitDistToShow).toBeLessThanOrEqual(
        EARTH_LANDMARK_TIERS.majorMaxDist,
      );
    }

    for (const lm of EARTH_LANDMARKS) {
      expect(lm.name.length).toBeGreaterThan(0);
      expect(lm.country.length).toBeGreaterThan(0);
      expect(lm.description.length).toBeGreaterThan(0);
      expect(lm.lat).toBeGreaterThanOrEqual(-90);
      expect(lm.lat).toBeLessThanOrEqual(90);
      expect(lm.lon).toBeGreaterThanOrEqual(-180);
      expect(lm.lon).toBeLessThanOrEqual(180);
      expect(Number.isFinite(lm.elevation)).toBe(true);
    }
  });

  it('progressively reveals landmarks as orbital camera zooms closer', () => {
    expect(filterVisibleEarthLandmarks(90)).toEqual([]);

    const at72 = filterVisibleEarthLandmarks(72);
    expect(at72.length).toBe(10);
    expect(at72.every((lm) => lm.minOrbitDistToShow >= 72)).toBe(true);

    const at42 = filterVisibleEarthLandmarks(42);
    expect(at42.length).toBe(18);
    expect(at42.some((lm) => lm.id === 'paranal')).toBe(true);
    expect(at42.some((lm) => lm.id === 'alcantara')).toBe(true);
    expect(at42.some((lm) => lm.id === 'svalbard')).toBe(false);

    const at40 = filterVisibleEarthLandmarks(40);
    expect(at40.length).toBe(19);
    expect(at40.some((lm) => lm.id === 'svalbard')).toBe(true);

    const at26 = filterVisibleEarthLandmarks(26);
    expect(at26).toHaveLength(28);

    const capped = filterVisibleEarthLandmarks(20, 4);
    expect(capped).toHaveLength(4);
    expect(capped.every((lm) => lm.minOrbitDistToShow >= 78)).toBe(true);

    expect(filterVisibleEarthLandmarks(Number.NaN)).toEqual([]);
    expect(filterVisibleEarthLandmarks(-5)).toEqual([]);
    expect(filterVisibleEarthLandmarks(20, 0)).toEqual([]);
  });
});

describe('tiered galaxy graphics profiles & constants', () => {
  it('adds tiered galaxy and texture budgets while preserving existing invariants', () => {
    expect(GRAPHICS_PROFILES.low.dirtyOnly).toBe(true);
    expect(GRAPHICS_PROFILES.low.targetFps).toBe(0);
    expect(GRAPHICS_PROFILES.low.antialias).toBe(false);
    expect(GRAPHICS_PROFILES.low.maxDpr).toBe(1.25);
    expect(GRAPHICS_PROFILES.low.enableBackdropGlass).toBe(false);
    expect(GRAPHICS_PROFILES.low.galaxyStarCount).toBe(4500);
    expect(GRAPHICS_PROFILES.low.galaxyNebulaCount).toBe(24);
    expect(GRAPHICS_PROFILES.low.enableNormalMaps).toBe(false);
    expect(GRAPHICS_PROFILES.low.enableWarpStreaks).toBe(false);
    expect(GRAPHICS_PROFILES.low.enableRealPlanetTextures).toBe(true);
    expect(GRAPHICS_PROFILES.low.maxAnisotropy).toBe(1);

    expect(GRAPHICS_PROFILES.medium.maxDpr).toBe(1.5);
    expect(GRAPHICS_PROFILES.medium.targetFps).toBe(30);
    expect(GRAPHICS_PROFILES.medium.enableBackdropGlass).toBe(true);
    expect(GRAPHICS_PROFILES.medium.galaxyStarCount).toBe(18000);
    expect(GRAPHICS_PROFILES.medium.galaxyNebulaCount).toBe(72);
    expect(GRAPHICS_PROFILES.medium.enableNormalMaps).toBe(true);
    expect(GRAPHICS_PROFILES.medium.enableWarpStreaks).toBe(true);
    expect(GRAPHICS_PROFILES.medium.enableRealPlanetTextures).toBe(true);
    expect(GRAPHICS_PROFILES.medium.maxAnisotropy).toBe(4);

    expect(GRAPHICS_PROFILES.high.maxDpr).toBe(2.0);
    expect(GRAPHICS_PROFILES.high.targetFps).toBe(60);
    expect(GRAPHICS_PROFILES.high.enableBackdropGlass).toBe(true);
    expect(GRAPHICS_PROFILES.high.galaxyStarCount).toBe(42000);
    expect(GRAPHICS_PROFILES.high.galaxyNebulaCount).toBe(140);
    expect(GRAPHICS_PROFILES.high.enableNormalMaps).toBe(true);
    expect(GRAPHICS_PROFILES.high.enableWarpStreaks).toBe(true);
    expect(GRAPHICS_PROFILES.high.enableRealPlanetTextures).toBe(true);
    expect(getGraphicsProfile('high').maxAnisotropy).toBe(8);
  });

  it('exports galaxy scale ring constants', () => {
    expect(GALAXY_SCALE_RINGS_LY).toEqual([15_000, 30_000, 50_000]);
    expect(GALAXY_LY_PER_UNIT).toBe(300);
  });
});
